const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createOcrAuthorizer, OcrRequestLimiter } = require('../src/ocr-security.cjs');

const root = path.join(__dirname, '..');
const response = (ok, value) => ({ ok, json: async () => value });

test('OCR erişimi geçerli oturum, kuruluş üyeliği ve izinle sınırlandırılır', async () => {
  const calls = [];
  const authorize = createOcrAuthorizer({
    getConfig: () => ({ url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test' }),
    isOriginAllowed: origin => origin === 'https://app.example',
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/auth/v1/user')) return response(true, { id: 'staff-1' });
      return response(true, [{ organization_id: 'org-1', member_role: 'sales', member_permissions: { 'inventory.manage': true } }]);
    }
  });
  assert.deepEqual(await authorize({ origin: 'https://evil.example', authorization: 'Bearer abcdefghijklmnopqrstuvwxyz', permission: 'inventory.manage' }), { ok: false, status: 403 });
  assert.deepEqual(await authorize({ origin: 'https://app.example', authorization: '', permission: 'inventory.manage' }), { ok: false, status: 401 });
  assert.deepEqual(await authorize({ origin: 'https://app.example', authorization: 'Bearer abcdefghijklmnopqrstuvwxyz', permission: 'vehicles.manage' }), { ok: false, status: 403 });
  const allowed = await authorize({ origin: 'https://app.example', authorization: 'Bearer abcdefghijklmnopqrstuvwxyz', permission: ['inventory.manage', 'scrap.manage'] });
  assert.deepEqual(allowed, { ok: true, userId: 'staff-1' });
  assert.equal(calls.length, 4);
  assert.equal(calls[0].options.headers.apikey, 'sb_publishable_test');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer abcdefghijklmnopqrstuvwxyz');
});

test('OCR hata veya oturum doğrulama sorunu kullanıcı/veri ayrıntısı sızdırmaz', async () => {
  const authorize = createOcrAuthorizer({
    getConfig: () => ({ url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test' }),
    isOriginAllowed: () => true,
    fetchImpl: async url => url.endsWith('/auth/v1/user') ? response(false, { message: 'private detail' }) : response(false, {})
  });
  assert.deepEqual(await authorize({ origin: 'https://app.example', authorization: 'Bearer abcdefghijklmnopqrstuvwxyz', permission: 'vehicles.manage' }), { ok: false, status: 401 });
});

test('OCR yapılandırması legacy anahtarda yalnız anon rolünü kabul eder', async () => {
  const encode = role => `eyJ.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
  const authorize = createOcrAuthorizer({ getConfig: () => ({ url: 'https://example.supabase.co', publishableKey: encode('service_role') }), isOriginAllowed: () => true, fetchImpl: async () => response(true, {}) });
  assert.deepEqual(await authorize({ origin: 'https://app.example', authorization: 'Bearer abcdefghijklmnopqrstuvwxyz', permission: 'inventory.manage' }), { ok: false, status: 503 });
});

test('OCR eşzamanlılık ve dakika başı limitleri çalışır', () => {
  let now = 0;
  const limiter = new OcrRequestLimiter({ maxActive: 2, maxPerUser: 1, maxPerMinute: 2, now: () => now });
  const releaseA = limiter.acquire('a');
  assert.equal(typeof releaseA, 'function');
  assert.equal(limiter.acquire('a'), null);
  const releaseB = limiter.acquire('b');
  assert.equal(typeof releaseB, 'function');
  assert.equal(limiter.acquire('c'), null);
  releaseA(); releaseB();
  const secondWindowAttempt = limiter.acquire('a');
  assert.equal(typeof secondWindowAttempt, 'function');
  assert.equal(limiter.acquire('a'), null);
  secondWindowAttempt();
  now = 60_001;
  const releaseAfterWindow = limiter.acquire('a');
  assert.equal(typeof releaseAfterWindow, 'function');
  releaseAfterWindow();
});

test('supplier-ledger web/PWA/iPhone/static-server asset listeleri uyumlu', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const mobile = fs.readFileSync(path.join(root, 'scripts/build-mobile-assets.mjs'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(index, /src\/supplier-ledger\.js/);
  assert.match(worker, /\/src\/supplier-ledger\.js/);
  assert.match(mobile, /'src\/supplier-ledger\.js'/);
  assert.match(server, /'\/src\/supplier-ledger\.js'/);
  for (const pathName of ['src/app.js', 'src/cloud-sync.js', 'src/supplier-ledger.js', 'src/styles.css']) {
    assert.ok(fs.existsSync(path.join(root, pathName)), `${pathName} exists`);
  }
});

test('OCR sunucusu dosya boyutu ve süre sınırlarını uygular; ham hata ayrıntısını döndürmez', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /readBoundedBody\(req, maxBytes\)/);
  assert.match(server, /timeoutMs: 90_000/);
  assert.match(server, /timeoutMs: 60_000/);
  assert.match(server, /permission: \['inventory\.manage', 'scrap\.manage'\]/);
  assert.match(server, /permission: 'vehicles\.manage'/);
  assert.doesNotMatch(server, /end\(errorMessage\.trim\(\)/);
});

test('ileri migration kişisel finansı cash iznine bağlar ve seri satış yarışını sunucuda reddeder', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261228_permissions_and_sale_invariants.sql'), 'utf8');
  for (const field of ['partnerAccounts', 'partnerExpenses', 'partnerPayments']) {
    assert.match(migration, new RegExp(`\\{${field}\\}.*\\[\\]`));
  }
  assert.match(migration, /marketReports.*\[\]/);
  assert.match(migration, /upper\(pg_catalog\.btrim\(coalesce\(other_item->>'serial'/);
  assert.match(migration, /before insert or update of state/i);
  assert.match(migration, /v_sale_count<>1/);
  assert.match(migration, /rehber_workspace_sale_invariants/);
  assert.match(migration, /Duplicate|23505/);
  assert.match(migration, /Satışın seri numarası değiştirilemez/);
  assert.match(migration, /Satış geri alındığında seri stoğa dönerken satış kaydı da aynı işlemde kaldırılmalı/);
  assert.match(migration, /salePaymentAmount/);
  assert.match(migration, /cashMovements/);
  assert.match(migration, /scrapMode/);
  assert.match(migration, /operationType/);
  assert.match(migration, /inventoryMovements/);
});

test('personel veri görünümü izinlerle kısıtlanır ve yeni bilinmeyen alanlar varsayılan olarak gizlenir', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261228_permissions_and_sale_invariants.sql'), 'utf8');
  assert.match(migration, /'partnerAccounts','partnerExpenses','partnerPayments'/);
  assert.match(migration, /'marketReports'/);
  assert.match(migration, /v_known_fields text\[\]/);
  assert.match(migration, /if not \(v_key = any\(v_known_fields\)\) then v_state:=v_state-v_key/);
  assert.match(migration, /if not coalesce\(\(p_permissions->>'cash\.view'\)::boolean,false\)/);
  assert.match(migration, /if not coalesce\(\(p_permissions->>'reports\.view'\)::boolean,false\)/);
});

test('bulut RPC oluşturma, düzenleme, silme ve geri alma izinlerini işlem türüne göre denetler', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202612290003_server_operation_permissions.sql'), 'utf8');
  const saveStart = migration.indexOf('create or replace function public.save_rehber_workspace_state');
  const saveEnd = migration.indexOf('\nrevoke all on function public.rehber_can_write_operation', saveStart);
  const saveRpc = migration.slice(saveStart, saveEnd);
  assert.match(migration, /p_permissions->\(p_module\|\|'.'\|\|p_operation\)/);
  assert.match(migration, /rehber_collection_operation_allowed\(p_key,'edit'/);
  assert.match(migration, /v_operation:='delete'/);
  assert.match(migration, /rehber_collection_operation_allowed\(p_key,'undo'/);
  assert.match(migration, /rehber_new_reversal_authorized/);
  assert.match(migration, /rehber_merge_hidden_collection/);
  assert.match(migration, /Geri alma kaydı mevcut bir işlem ve geri alma izniyle eşleşmiyor/);
  assert.match(saveRpc, /rehber_workspace_collection_authorized/);
  assert.doesNotMatch(saveRpc, /v_permissions->\(v_module\|\|'.manage'\)/);
  assert.match(saveRpc, /Kayıtlar değiştirilmedi/);
  assert.match(migration, /inventory','undo'/);
  assert.match(migration, /workorders','undo'/);
});

test('bulut eşitleme durumu son başarı/başarısızlık ve bekleyen değişiklik bilgisini saklar', () => {
  const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(cloud, /lastSuccessfulAt/);assert.match(cloud, /lastFailedAt/);assert.match(cloud, /localChangesPending/);assert.match(cloud, /remoteUpdatesPending/);
  assert.match(app, /Son başarılı eşitleme/);assert.match(app, /Son başarısız eşitleme/);assert.match(app, /bağımsız günlük veritabanı yedeği anlamına gelmez/);
});

test('parola yenileme isteği süresiz yüklenmez ve belirsiz sonucu güvenle açıklar', () => {
  const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(cloud, /Promise\.race\(\[updatePromise,timeoutPromise\]\)/);
  assert.match(cloud, /30000/);
  assert.match(cloud, /Parola değişikliği tamamlanmış olabilir/);
  assert.match(cloud, /Bir dakika bekleyin, sonra yeni parolanızla giriş yapın/);
  assert.match(cloud, /finish\.textContent='Giriş ekranına dön'/);
  assert.match(index, /src\/cloud-sync\.js\?v=24/);
  assert.match(worker, /rehber-oto-shell-v67/);
  assert.match(worker, /\/src\/cloud-sync\.js\?v=24/);
  assert.match(cloud, /code==='same_password'/);
  assert.match(cloud, /mevcut parolanızla aynı\. Farklı bir parola seçin/);
  assert.match(cloud, /Parolalar eşleşmiyor\. İki alanı aynı girin/);
  assert.match(cloud, /aria-invalid/);
  assert.match(index, /styles\.css\?v=20261229-auth-feedback-6/);
  assert.match(worker, /\/src\/styles\.css\?v=20261229-auth-feedback-6/);
  assert.match(cloud, /recoverySubmit\.addEventListener\('pointerup',activateRecoverySubmit\)/);
  assert.match(cloud, /recoverySubmit\.addEventListener\('click',activateRecoverySubmit\)/);
  assert.match(cloud, /recoverySubmitting=true;button\.disabled=true/);
});

test('masaüstü ve mobil gezinti ile boş tablo düzenleri responsive kalır', () => {
  const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(styles, /\.mobile-tabbar\s*\{\s*display:\s*none\s*;/);
  assert.match(styles, /@media\s*\(max-width:\s*980px\)[\s\S]*?\.mobile-tabbar\s*\{[\s\S]*?display:\s*grid/);
  assert.match(styles, /@media\s*\(max-width:\s*620px\)[\s\S]*?table:has\(> tbody > tr:only-child > td\[colspan\]\)[\s\S]*?min-width:\s*0/);
  assert.match(styles, /\.dashboard-page \.dashboard-overview > :not\(\.mobile-home-panel\):not\(\.dashboard-attention\)/);
  assert.match(styles, /@media\s*\(max-width:\s*620px\)[\s\S]*?\.mobile-home-panel\s*\{\s*display:\s*contents\s*;\s*\}[\s\S]*?\.dashboard-attention\s*\{\s*order:\s*2\s*;\s*\}/);
  assert.match(styles, /table:has\(> tbody > tr:only-child > td\[colspan\]\) > thead\s*\{\s*display:\s*none/);
  assert.match(styles, /tbody > tr > td\[colspan\]\s*\{[\s\S]*?overflow-wrap:\s*anywhere/);
  assert.match(styles, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.topbar\s*\{\s*display:\s*grid/);
  assert.match(app, /appointment-calendar-grid/);
  assert.match(app, /appointment-month-prev/);
  assert.match(app, /appointment-new-on-day/);
  assert.match(app, /setAppointmentCalendarDate\(record\.startAt\)/);
  assert.match(app, /İş emri kapandı · saat boş/);
  assert.match(styles, /\.appointment-calendar-grid\s*\{[\s\S]*?repeat\(7/);
  assert.match(styles, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.appointment-calendar-day/);
  assert.match(styles, /\.appointment-agenda-card\s*\{[\s\S]*?grid-template-columns/);
  assert.match(app, /Müşteri kabulü/);
  assert.match(app, /Müşteri gelişini onaylar; henüz cari kartı oluşturmaz/);
  assert.match(app, /Servis · iş emri aç/);
  assert.match(app, /Satış · cari aç/);
  assert.match(app, /openSale\(undefined,false,appointment\.customerId,appointment\.id\)/);
  assert.match(app, /capacityReleaseReason='sale'/);
  const acceptanceStart = app.indexOf('function markAppointmentArrived(');
  const acceptanceEnd = app.indexOf('\n  function openAppointment', acceptanceStart);
  const acceptance = app.slice(acceptanceStart, acceptanceEnd);
  assert.match(acceptance, /appointment\.status='Kabul edildi'/);
  assert.doesNotMatch(acceptance, /linkArrivedAppointmentCustomer|appointmentWhatsAppChoices/);
});
