const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { createOcrAuthorizer, OcrRequestLimiter } = require('../src/ocr-security.cjs');
const recoveryIntent = require('../src/recovery-intent.js');

const root = path.join(__dirname, '..');
const response = (ok, value) => ({ ok, json: async () => value });

test('toplu kayıt sıfırlama arayüzü ve eski bulut yolu kaldırılır; yedek geri yükleme kalır', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202701010009_disable_bulk_workspace_reset.sql'), 'utf8');
  assert.doesNotMatch(app, /data-action="(?:cloud-reset|reset-empty|restore-reset)"/);
  assert.doesNotMatch(app, /function resetEmpty|function restoreReset|RESET_BACKUP|reset-empty|restore-reset/);
  assert.match(app, /data-action="export"/);
  assert.match(app, /data-action="import"/);
  assert.match(app, /function importBackupData/);
  assert.doesNotMatch(cloud, /resetWorkspace|data-action="cloud-reset"|dataset\.action === 'cloud-reset'/);
  assert.match(migration, /CREATE TRIGGER trg_rehber_prevent_bulk_workspace_reset/);
  assert.match(migration, /BEFORE UPDATE OF state ON public\.rehber_workspace_state/);
  assert.match(migration, /Toplu kayıt sıfırlama kapalıdır\. Kayıtlar korunmuştur\./);
  assert.doesNotMatch(migration, /\b(delete from|truncate|drop table)\b/i);
});

test('yönetici yalnız kendi görünen adını güvenli RPC ile değiştirebilir', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202701010010_admin_self_display_name.sql'), 'utf8');
  assert.match(app, /person\.employee_role==='admin'[\s\S]*?String\(person\.user_id\)===String\(currentUser\.id\)[\s\S]*?data-staff-self-profile/);
  assert.match(app, /data-staff-self-profile[\s\S]*?Yalnızca personel listesinde görünen adınız değişir/);
  assert.match(app, /api\.updateOwnDisplayName\(displayName\)/);
  assert.match(cloud, /updateOwnDisplayName: displayName => staffRpc\('update_rehber_own_display_name', \{ p_display_name: displayName \}\)/);
  const body = migration.match(/CREATE FUNCTION public\.update_rehber_own_display_name\(p_display_name text\)[\s\S]*?\n\$\$;/)?.[0] || '';
  assert.ok(body, 'self-name RPC should exist');
  assert.match(body, /SECURITY DEFINER/);
  assert.match(body, /SET search_path = ''/);
  assert.match(body, /auth\.uid\(\)/);
  assert.match(body, /v_role IS DISTINCT FROM 'admin'::public\.member_role/);
  assert.match(body, /WHERE m\.organization_id = v_org_id\s+AND m\.user_id = v_user_id\s+AND m\.role = 'admin'::public\.member_role/);
  assert.match(body, /SET display_name = pg_catalog\.btrim\(p_display_name\)/);
  assert.doesNotMatch(body, /p_user_id|p_phone|SET\s+(?:email|phone|role|permissions)\s*=/i);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.update_rehber_own_display_name\(text\) FROM PUBLIC, anon/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.update_rehber_own_display_name\(text\) TO authenticated/);
  assert.equal((migration.match(/^BEGIN;$/gmi) || []).length, 1);
  assert.equal((migration.match(/^COMMIT;$/gmi) || []).length, 1);
});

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
  const pwa = fs.readFileSync(path.join(root, 'src/pwa-register.js'), 'utf8');
  assert.match(index, /src\/supplier-ledger\.js/);
  assert.match(worker, /\/src\/supplier-ledger\.js/);
  assert.match(mobile, /'src\/supplier-ledger\.js'/);
  assert.match(server, /'\/src\/supplier-ledger\.js'/);
  assert.match(index, /src\/pwa-register\.js\?v=1/);
  assert.match(worker, /\/src\/pwa-register\.js\?v=1/);
  assert.match(mobile, /'src\/pwa-register\.js'/);
  assert.match(server, /'\/src\/pwa-register\.js'/);
  assert.doesNotMatch(index, /<script>\s*if\s*\(/);
  assert.match(pwa, /navigator\.serviceWorker\.register/);
  assert.match(index, /src\/recovery-intent\.js\?v=1/);
  assert.match(worker, /\/src\/recovery-intent\.js\?v=1/);
  assert.match(mobile, /'src\/recovery-intent\.js'/);
  assert.match(server, /'\/src\/recovery-intent\.js'/);
  for (const pathName of ['src/app.js', 'src/cloud-sync.js', 'src/supplier-ledger.js', 'src/styles.css']) {
    assert.ok(fs.existsSync(path.join(root, pathName)), `${pathName} exists`);
  }
});

test('şirket hesap devir çekirdeği web/PWA/iOS ve sunucu giriş listelerinde sürümlü eşlenir', () => {
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),worker=fs.readFileSync(path.join(root,'sw.js'),'utf8'),mobile=fs.readFileSync(path.join(root,'scripts/build-mobile-assets.mjs'),'utf8'),server=fs.readFileSync(path.join(root,'server.js'),'utf8');
  assert.match(index,/src\/cash-transfer-core\.js\?v=1/);assert.match(worker,/\/src\/cash-transfer-core\.js\?v=1/);assert.match(mobile,/'src\/cash-transfer-core\.js'/);assert.match(server,/'\/src\/cash-transfer-core\.js'/);assert.match(index,/src\/app\.js\?v=132/);assert.match(worker,/rehber-oto-shell-v132/);assert.match(index,/src\/cash-ledger-core\.js\?v=1/);assert.match(worker,/\/src\/cash-ledger-core\.js\?v=1/);assert.match(mobile,/'src\/cash-ledger-core\.js'/);assert.match(server,/'\/src\/cash-ledger-core\.js'/);assert.match(worker,/src\/app\.js\?v=132/);
});

test('mobil üst çubukta bulut hesap düğmesi gizlenir, masaüstü hesabı ve ayarlardaki bağlantı korunur', () => {
  const styles=fs.readFileSync(path.join(root,'src/styles.css'),'utf8'),app=fs.readFileSync(path.join(root,'src/app.js'),'utf8');
  assert.match(styles,/@media \(max-width: 760px\), \(hover: none\) and \(pointer: coarse\)\s*\{\s*#app \.topbar-session \.topbar-session-account\.is-active\s*\{\s*display: none !important;/);
  assert.match(styles,/@media \(max-width: 620px\)[\s\S]*?\.topbar-session\s*\{[\s\S]*?grid-column: 2;[\s\S]*?grid-row: 1;/);
  assert.match(app,/class="topbar-session-account is-active"[^>]*data-action="cloud-account"/);
  assert.match(app,/Supabase bulut bağlantısı[\s\S]*?data-action="cloud-account"/);
});

test('V114 izin ve veri bütünlüğü migrationı devir çiftini ve iç bölüm teyidini korur', () => {
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202612310006_internal_funding_and_cash_transfers.sql'),'utf8');
  assert.match(migration,/rehber_collection_operation_allowed/);assert.match(migration,/departmentClosure/);assert.match(migration,/cash_transfer_reversal/);assert.match(migration,/rehber_validate_internal_funding_and_cash_transfers/);assert.match(migration,/cash','undo/);assert.match(migration,/BEFORE INSERT OR UPDATE OF state/);assert.match(migration,/COMMIT;/);
  assert.match(migration,/transferSide'='source' and p_new_row->>'direction'='out' and nullif\(p_new_row->>'toAccountId',''\) is not null/);
  assert.match(migration,/transferSide'='destination' and p_new_row->>'direction'='in' and nullif\(p_new_row->>'fromAccountId',''\) is not null/);
  assert.match(migration,/a\.value->>'id'=case when p_new_row->>'transferSide'='source' then p_new_row->>'toAccountId' else p_new_row->>'fromAccountId' end/);
});

test('karma fatura kaynak modülü web/PWA/iOS asset listelerinde ve forward-only server migrationında yer alır', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const mobile = fs.readFileSync(path.join(root, 'scripts/build-mobile-assets.mjs'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202612310003_invoice_payment_funding.sql'), 'utf8');
  const plan = fs.readFileSync(path.join(root, 'docs/invoice-payment-funding-staging-validation.md'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(index, /src\/invoice-funding-core\.js\?v=1/);
  assert.match(worker, /\/src\/invoice-funding-core\.js\?v=1/);
  assert.match(mobile, /'src\/invoice-funding-core\.js'/);
  assert.match(server, /'\/src\/invoice-funding-core\.js'/);
  assert.match(app,/type\.value==='personal_funding'\|\|\(type\.value==='customer_payment'&&invoice\.payment==='credit'\)/);
  assert.match(app,/row\.sourceReference\?` · Belge:/);
  assert.match(migration, /'purchaseInvoiceFunding','inventory,suppliers,cash'/);
  assert.match(migration, /rehber_validate_invoice_funding_invariants/);
  assert.match(migration, /workspace_conflict/);
  assert.match(migration, /customer_payment/);
  assert.match(migration, /personal_funding/);
  assert.match(migration, /department_pending/);
  assert.match(migration, /supplierPayments/);
  assert.match(migration, /cashMovements/);
  assert.match(migration, /Müşteri tahsilatına bağlı kaynaklar tahsilat tutarını aşıyor/);
  assert.match(migration, /Kişisel finansman mevcut şahsi ödeme carisine bağlı olmalı/);
  assert.match(migration, /Fatura kaynak tekil işlem anahtarı yineleniyor/);
  assert.match(migration, /No backfill/);
  assert.match(plan, /65\.000/);
  assert.match(plan, /27\.327/);
  assert.match(plan, /gerçek üretim migrationı uygulanmadı/);
  assert.doesNotMatch(migration, /\b(delete from|truncate|drop table)\b/i);
});

test('partner geri ödeme planı web/PWA/iOS/server assetlerinde bulunur ve staging rehearsal sentetik transaction içinde geri alınır', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const mobile = fs.readFileSync(path.join(root, 'scripts/build-mobile-assets.mjs'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const frame = fs.readFileSync(path.join(root, 'preview/app-frame.html'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202612310005_partner_repayment_plans.sql'), 'utf8');
  const rehearsal = fs.readFileSync(path.join(root, 'supabase/staging/20261231_v109_upgrade_rollback.sql'), 'utf8');
  assert.match(index, /src\/partner-repayment-core\.js\?v=1/);
  assert.match(worker, /\/src\/partner-repayment-core\.js\?v=1/);
  assert.match(mobile, /'src\/partner-repayment-core\.js'/);
  assert.match(server, /'\/src\/partner-repayment-core\.js'/);
  assert.match(frame, /src\/partner-repayment-core\.js\?v=1/);
  assert.match(index, /src\/app\.js\?v=132/);
  assert.match(worker, /\/src\/app\.js\?v=132/);
  assert.match(worker, /rehber-oto-shell-v132/);
  assert.match(migration, /rehber_validate_partner_repayment_plan_invariants/);
  assert.match(migration, /repaymentPlanId/);
  assert.match(migration, /planAllocations/);
  assert.match(migration, /cashMovements/);
  assert.match(migration, /existing personal funding/);
  assert.match(rehearsal, /syn-v109-plan/);
  assert.match(rehearsal, /2732700/);
  assert.match(rehearsal, /546540/);
  assert.match(rehearsal, /V109.*over-allocation|over-allocation.*V109/i);
  assert.equal((rehearsal.match(/^BEGIN;$/gmi) || []).length, 1);
  assert.equal((rehearsal.match(/^ROLLBACK;$/gmi) || []).length, 1);
  assert.equal((rehearsal.match(/^COMMIT;$/gmi) || []).length, 0);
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
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  assert.match(cloud, /Promise\.race\(\[updatePromise,timeoutPromise\]\)/);
  assert.match(cloud, /30000/);
  assert.match(cloud, /Parola değişikliği tamamlanmış olabilir/);
  assert.match(cloud, /Bir dakika bekleyin, sonra yeni parolanızla giriş yapın/);
  assert.match(cloud, /finish\.textContent='Giriş ekranına dön'/);
  assert.match(index, /src\/cloud-sync\.js\?v=27/);
  assert.match(worker, /rehber-oto-shell-v132/);
  assert.match(worker, /\/src\/invoice-core\.js\?v=5/);
  assert.match(index, /src\/invoice-core\.js\?v=5/);
  assert.match(worker, /\/src\/cloud-sync\.js\?v=27/);
  assert.match(index, /src\/cloud-sync\.js\?v=27/);
  assert.match(index, /src\/supabase-client\.bundle\.js\?v=4/);
  assert.match(worker, /\/src\/supabase-client\.bundle\.js\?v=4/);
  assert.match(index, /src\/app\.js\?v=132/);
  assert.match(worker, /\/src\/app\.js\?v=132/);
  assert.match(cloud, /code==='same_password'/);
  assert.match(cloud, /mevcut parolanızla aynı\. Farklı bir parola seçin/);
  assert.match(cloud, /Parolalar eşleşmiyor\. İki alanı aynı girin/);
  assert.match(cloud, /aria-invalid/);
  assert.match(index, /styles\.css\?v=20270102-v131-1/);
  assert.match(worker, /\/src\/styles\.css\?v=20270102-v131-1/);
  assert.match(styles, /\.workorder-expense-choices\s*\{[^}]*overflow:\s*auto/);
  assert.match(app, /data-action="workorder-expense-link"/);
  assert.match(app, /workorder-expense-link':'cash'/);
  assert.match(app, /function showWorkOrder\(id\)[\s\S]*?const root=modal\(/);
  assert.match(app, /function showWorkOrder\(id\)[\s\S]*?\$\('#workorder-undo',root\)/);
  assert.match(app, /\.\.\.\(current\?\.workOrderId\?\{workOrderId:current\.workOrderId\}:\{\}\)/);
  assert.match(styles, /@media \(min-width: 761px\) and \(max-width: 980px\)/);
  assert.match(styles, /@media \(max-width: 620px\)[\s\S]*?\.topbar-session\s*\{[^}]*grid-column: 2;[^}]*grid-row: 1;[^}]*display: flex;/);
  assert.match(cloud, /recoverySubmit\.addEventListener\('pointerup',activateRecoverySubmit\)/);
  assert.match(cloud, /recoverySubmit\.addEventListener\('click',activateRecoverySubmit\)/);
  assert.match(cloud, /if\(!recoverySubmitGate\.begin\(\)\)return/);
  assert.match(cloud, /recoveryIntent\.remember\(session\.user\.id\)/);
  assert.match(cloud, /recoveryIntent\.matches\(session\.user\.id\)/);
  assert.match(cloud, /cloud-recovery-cancel/);
  assert.match(cloud, /window\.rehberRecoveryIntent\.passwordErrorMessage\(error\)/);
  assert.match(cloud, /state\.client\.auth\.onAuthStateChange/);
  assert.match(cloud, /rehberSupabaseInitialSession/);
  assert.match(cloud, /withTimeout\(\(\) => state\.client\.auth\.getSession\(\), 12000/);
});

test('garanti ileri migration personel projeksiyonunu sınırlar ve sunucuda dosya geçmişi ile ikame bütünlüğünü korur',()=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202612310001_warranty_lifecycle.sql'),'utf8');
  const serviceStart=migration.indexOf('create or replace function public.rehber_service_view');
  const serviceEnd=migration.indexOf('create or replace function public.rehber_permission_view',serviceStart);
  const serviceView=migration.slice(serviceStart,serviceEnd);
  const permissionStart=serviceEnd;
  const permissionEnd=migration.indexOf('create or replace function public.save_rehber_workspace_state',permissionStart);
  const permissionView=migration.slice(permissionStart,permissionEnd);
  assert.match(serviceView,/'id', x->'id', 'type', x->'type', 'name', x->'name', 'phone', x->'phone', 'vehiclePlate', x->'vehiclePlate'/);
  assert.doesNotMatch(serviceView,/'email'|x->'vin'/,'garanti rolü için asgari müşteri/araç görünümü e-posta ve VIN içermez');
  assert.match(permissionView,/p_role='service' and coalesce\(\(p_permissions->>'warranty\.view'\)::boolean,false\).*?customers/s);
  assert.match(permissionView,/p_role='service' and coalesce\(\(p_permissions->>'warranty\.view'\)::boolean,false\).*?vehicles/s);
  assert.match(migration,/service_view[\s\S]*?'supplierId', x->'supplierId'[\s\S]*?'history', x->'history'/);
  assert.match(migration,/jsonb_build_object\('id', x->'id', 'name', x->'name'\)/,'service role tedarikçiler için yalnız ad ve ID alır');
  assert.doesNotMatch(migration,/jsonb_build_object\([\s\S]*?'documentedCost', x->'documentedCost'/,'garanti personel projeksiyonu mali tutarları sızdırmaz');
  assert.match(migration,/rehber_merge_service_array\(v_old_value,v_new_value,array\[/,'service kaydetmesi özel/gelecek alanları eski kayıttan korur');
  assert.match(migration,/rehber_validate_workspace_warranty_invariants/);
  assert.match(migration,/Garanti dosyası satış, tahsilat, stok veya muhasebe hareketiyle aynı anda değiştirilemez/);
  assert.match(migration,/Aşama değişikliği için tam bir yeni denetim geçmişi satırı gerekir/);
  assert.match(migration,/Garanti geçmişi yalnız onaylı ikamenin değiştirilmesi veya aşama değişikliğinde eklenebilir/);
  assert.match(migration,/İkame seri başka garanti dosyasına ayrılmış/);
  assert.match(migration,/Garanti dosyaları silinemez/);
  assert.match(migration,/\(v_item_id<>'' and other->>'itemId'=v_item_id\) or upper\(btrim\(coalesce\(other->>'itemSerialSnapshot',''\)\)\)=v_serial/,'farklı harici seri numaraları birbirini engellemez; aynı seri engellenir');
  assert.match(migration,/oldItemDisposition/);
  assert.match(migration,/v_old_state->'payments' is distinct from new\.state->'payments'/);
  assert.match(migration,/v_old_state->'cashMovements' is distinct from new\.state->'cashMovements'/);
  assert.match(migration,/v_old_state->'sales' is distinct from new\.state->'sales'/);
  assert.match(migration,/v_status not in \('closed','cancelled'\) and \(v_prior is null or coalesce\(v_prior->>'status','open'\)<>v_status\)/,'server ayrıca yeniden açılan dosyada aynı seri için ikinci açık dosyayı önler');
  assert.match(migration,/Garanti aşama geçmişi silinemez/);
  assert.match(migration,/Garanti dosyasının ilk satış bağlantısı doğrulanamadı/);
  assert.match(migration,/before insert or update of state/i);
  assert.match(migration,/scopeSnapshot.*external/);
  assert.match(migration,/workspace_conflict/);
});

test('şirket kartı ileri migration kasa rol sınırını ve ödeme invariantlarını korur',()=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202612310002_company_card_installments.sql'),'utf8');
  const staging=fs.readFileSync(path.join(root,'docs/company-card-staging-validation.md'),'utf8');
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert.match(migration,/202612310001_warranty_lifecycle/);
  assert.match(migration,/companyCards','companyCardCharges','companyCardPayments/);
  assert.match(migration,/'companyCards','cash','companyCardCharges','cash','companyCardPayments','cash'/);
  assert.match(migration,/companyCardPayments/);
  assert.match(migration,/rehber_validate_company_card_invariants/);
  assert.match(migration,/for update/);
  assert.match(migration,/Kart numarası, güvenlik kodu ve parola kaydedilemez/);
  assert.match(migration,/Her kart ödemesinde bir eş tutarlı banka çıkışı olmalı/);
  assert.match(migration,/Kartla ödenen faturaya banka çıkışı ayrıca yazılamaz/);
  assert.match(migration,/Taksit ödemeleri kalan taksit tutarını aşamaz/);
  assert.match(migration,/revoke all on function public\.rehber_validate_company_card_invariants\(\) from public,anon,authenticated/);
  assert.match(staging,/yalıtılmış staging ortamı/);assert.match(staging,/Üretim migrationı uygulamayın/);assert.match(staging,/128\.181,35/);assert.match(staging,/beş taksit/);assert.match(staging,/ters kayıt/);
  assert.match(index,/src\/app\.js\?v=132/);assert.match(worker,/rehber-oto-shell-v132/);
});

test('yerel mobil önizleme yalnız sentetik kayıt ve yerel dosyalar kullanır', { skip: !fs.existsSync(path.join(root, 'preview/mobile-preview.html')) }, () => {
  const preview = fs.readFileSync(path.join(root, 'preview/mobile-preview.html'), 'utf8');
  const previewFrame = fs.readFileSync(path.join(root, 'preview/app-frame.html'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'preview/server.mjs'), 'utf8');
  const seed = fs.readFileSync(path.join(root, 'preview/seed.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  assert.match(preview, /connect-src 'none'/);
  assert.doesNotMatch(preview, /supabase-client|cloud-sync|pwa-register|https?:\/\//);
  assert.match(preview, /width="393" height="852"/);
  assert.match(previewFrame, /connect-src 'none'/);
  assert.doesNotMatch(previewFrame, /supabase-client|cloud-sync|pwa-register/);
  assert.match(previewFrame, /src\/app\.js\?v=local-mobile-preview/);
  assert.match(server, /127\.0\.0\.1/);
  assert.match(server, /Cache-Control.*no-store/);
  assert.match(seed, /localStorage\.setItem\(key, JSON\.stringify\(state\)\)/);
  assert.match(seed, /PREVIEW-A5-001/);
  assert.match(seed, /Far mercek dönüşümü/);
  assert.match(app, /rehberOtoTheme\.v1/);
  assert.match(styles, /data-theme="dark"\] \.btn:not\(\.primary\):not\(\.danger\)/);
  assert.match(styles, /data-theme="dark"\] \.btn\.outline:not\(\.primary\):not\(\.danger\)/);
  assert.match(styles, /data-theme="dark"\] #app \.panel-header/);
  assert.match(styles, /data-theme="dark"\] #app \.inventory-group-chip/);
  assert.match(app, /dataset\.themeEffective = effectiveAppearance\(\)/);
  assert.match(app, /systemColorScheme\.addEventListener\('change', syncSystemAppearance\)/);
  assert.match(styles, /:root\[data-theme-effective="dark"\] #app \.topbar-session-account/);
  assert.match(styles, /:root\[data-theme-effective="dark"\] #app \.appointment-calendar-day\.outside-month/);
  assert.match(styles, /:root\[data-theme-effective="dark"\] \.auth-gate \.auth-password-control \{[^}]*background:var\(--theme-field\)/);
  assert.match(styles, /:root\[data-theme-effective="dark"\] \.auth-gate \.auth-password-control input \{[^}]*background:var\(--theme-field\)/);
  assert.match(styles, /:root\[data-theme-effective="dark"\] #app \.topbar-session-account\.is-active \{[^}]*background:var\(--theme-raised\)/);
});

test('koyu tema eski izin, iş türü ve katalog yüzeylerini de sistem tercihiyle boyar', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  for (const selector of [
    ':root[data-theme-effective="dark"] #app .permission-grid',
    ':root[data-theme-effective="dark"] #app .permission-grid-head',
    ':root[data-theme-effective="dark"] .modal .quick-workorder-form details',
    ':root[data-theme-effective="dark"] .modal .quick-work-category-tab',
    ':root[data-theme-effective="dark"] .modal .quick-work-type[aria-pressed="true"]',
    ':root[data-theme-effective="dark"] #app .varta-catalog-spec-grid > span',
    ':root[data-theme-effective="dark"] #app .model-sale-price',
    ':root[data-theme-effective="dark"] #app .model-card-photo',
    ':root[data-theme-effective="dark"] #app .model-tech-grid > span',
    ':root[data-theme-effective="dark"] #app .dashboard-appointment-status',
    ':root[data-theme-effective="dark"] #app .mobile-home-action:not(.primary):not(.scan) .mobile-home-action-icon'
  ]) assert.ok(styles.includes(selector), `dark surface rule missing: ${selector}`);
  assert.match(app, /dataset\.themeEffective = effectiveAppearance\(\)/);
  assert.match(app, /systemColorScheme\.addEventListener\('change', syncSystemAppearance\)/);
  assert.match(index, /styles\.css\?v=20270102-v131-1/);
  assert.match(index, /src\/app\.js\?v=132/);
  assert.match(worker, /rehber-oto-shell-v132/);
  assert.match(worker, /\/src\/styles\.css\?v=20270102-v131-1/);
  assert.match(worker, /\/src\/app\.js\?v=132/);
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*?\.topbar-session-account\.is-active\s*\{\s*display:\s*none;\s*\}/);
  assert.match(styles, /@media \(hover: none\) and \(pointer: coarse\)\s*\{\s*\.topbar-session-account\.is-active\s*\{\s*display:\s*none;\s*\}/);
  assert.match(styles, /\.topbar-session-account\s*\{\s*display:\s*inline-flex/);
  assert.match(app, /function settingsView\(\)[\s\S]*?data-action="cloud-account"/);
  assert.doesNotMatch(app, /data-action="cloud-account"[^`]*navIcon\('settings'\)/);
});

test('parola yenileme niyeti reload sonrasında aynı kullanıcıyla döner ve kısa sürede kendiliğinden silinir', () => {
  let now = 1000;
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
  const tab = recoveryIntent.create(storage, () => now);
  tab.remember('user-a');
  const afterReload = recoveryIntent.create(storage, () => now);
  assert.equal(afterReload.matches('user-a'), true, 'yeni sayfa yüklemesi sessionStorage bağlamıyla aynı kullanıcıyı tanır');
  assert.equal(tab.matches('user-b'), false, 'başka hesaba geçiş recovery bağlamını temizler');
  assert.equal(values.size, 0);
  tab.remember('user-a');
  const saved = JSON.parse(values.values().next().value);
  assert.deepEqual(Object.keys(saved).sort(), ['expiresAt', 'userId']);
  assert.equal(JSON.stringify(saved).includes('token'), false);
  now += recoveryIntent.lifetimeMs + 1;
  assert.equal(tab.matches('user-a'), false, '20 dakika sonra recovery bağlamı geçersizdir');
  assert.equal(values.size, 0);
});

test('parola yenileme eşleşme, uzunluk, mevcut parola ve yinelenen dokunma hatalarını açıkça ayırır', () => {
  assert.equal(recoveryIntent.validatePasswordPair('short7', 'short7'), 'short');
  assert.equal(recoveryIntent.validatePasswordPair('valid-123', 'valid-124'), 'mismatch');
  assert.equal(recoveryIntent.validatePasswordPair('valid-123', 'valid-123'), '');
  assert.match(recoveryIntent.passwordErrorMessage({ code: 'same_password' }), /Farklı bir parola seçin/);
  assert.match(recoveryIntent.passwordErrorMessage({ code: 'weak_password' }), /en az 8 karakter/);
  assert.match(recoveryIntent.passwordErrorMessage({ message: 'New password should be different from the old password' }), /Farklı bir parola seçin/);
  const gate = recoveryIntent.createSubmitGate();
  assert.equal(gate.begin(), true);
  assert.equal(gate.begin(), false, 'pointerup ve click aynı isteği ikinci kez başlatamaz');
  assert.equal(gate.isPending(), true);
  gate.finish();
  assert.equal(gate.begin(), true, 'reddedilen istekten sonra yeniden denenebilir');
});

test('yetki değişimindeki bekleyen yerel veriler personele sızmadan ve otomatik gönderilmeden korunur', () => {
  const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');
  const roleStart = cloud.indexOf('function applyRoleChange(row)');
  const roleEnd = cloud.indexOf('\n  function clearRevokedWorkspace()', roleStart);
  const roleChange = cloud.slice(roleStart, roleEnd);
  assert.match(roleChange, /if \(!localMatchesSyncedSnapshot\(\)\) unsyncedSnapshot = app\.snapshot\(\)/);
  assert.match(roleChange, /deferredRoleSnapshots\.set\(recoveryKey, \{ userId, organizationId, capturedAt:[\s\S]*?snapshot: unsyncedSnapshot \}\)/);
  assert.doesNotMatch(roleChange, /localStorage|sessionStorage/, 'bekleyen iş kayıtları tarayıcı depolamasına yazılmaz');
  assert.match(roleChange, /app\.replaceState\(row\.state\)/);
  assert.match(roleChange, /offerDeferredRoleSnapshot\(\)/);
  const recoveryStart = cloud.indexOf('function offerDeferredRoleSnapshot()');
  const recoveryEnd = cloud.indexOf('\n  function clearRevokedWorkspace()', recoveryStart);
  const recovery = cloud.slice(recoveryStart, recoveryEnd);
  assert.match(recovery, /state\.row\?\.member_role !== 'admin'/);
  assert.match(recovery, /state\.session\?\.user\?\.id !== pending\.userId/);
  assert.match(recovery, /Yönetici kurtarma dosyasını indir/);
  assert.doesNotMatch(recovery, /save_rehber_workspace_state|makeSnapshot/);
  assert.match(recovery, /deferredRoleSnapshots\.delete\(recoveryKey\)/);
  assert.match(cloud, /const deferredRoleSnapshots = new Map\(\)/);
  assert.doesNotMatch(cloud, /deferredRoleSnapshot = null/);
  assert.match(cloud, /deferredRoleSnapshots\.has\(`\$\{userId\}:\$\{state\.row\?\.organization_id \|\| ''\}`\)/);
  assert.match(cloud, /if \(!deferredRoleSnapshots\.size\) return/);
  const sessionStart = cloud.indexOf('async function handleSession(session)');
  const sessionEnd = cloud.indexOf('\n  async function initialize()', sessionStart);
  assert.doesNotMatch(cloud.slice(sessionStart, sessionEnd), /deferredRoleSnapshots\.(?:clear|delete)/, 'başka hesaba geçici geçiş, asıl hesabın bekleyen yedeğini silmez');
});

test('satış hedef marjı varsayılanı boş kalır ve eski yüzde otomatik yüklenmez', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const marginStart = app.indexOf('const marginPanel=document.createElement');
  const marginEnd = app.indexOf("const saleCustomer=", marginStart);
  const panel = app.slice(marginStart, marginEnd);
  assert.match(panel, /isteğe bağlı/);
  assert.match(panel, /placeholder="Örn\. 20"/);
  assert.doesNotMatch(panel, /value="20"|getItem\('rehber-sale-target-margin'\)/);
  assert.match(app, /targetMarginInput\.value\)\.trim\(\)===''/);
  assert.doesNotMatch(app, /setItem\('rehber-sale-target-margin'/);
});

test('sunucu gerçek HTTP yanıtında CSP gönderir ve HSTS yalnız HTTPS yönlendirmesinde eklenir', async t => {
  const listener = net.createServer();
  try { await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); }); }
  catch (error) { if (error?.code === 'EPERM') return t.skip('Bu çalışma ortamı localhost soketi açmaya izin vermiyor.'); throw error; }
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const child = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env: { ...process.env, PORT: String(port), REHBER_HOST: '127.0.0.1', RENDER: 'true' }, stdio: ['ignore', 'ignore', 'ignore'] });
  try {
    let response;
    for (let attempt = 0; attempt < 50; attempt++) {
      try { response = await fetch(`http://127.0.0.1:${port}/index.html`); break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    assert.ok(response, 'yerel HTTP sunucusu yanıt verdi');
    assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self' https:\/\/rehber-oto-aku-takip\.onrender\.com https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/);
    assert.equal(response.headers.get('strict-transport-security'), null, 'sıradan HTTP yanıtına HSTS eklenmez');
    const httpsForwarded = await fetch(`http://127.0.0.1:${port}/index.html`, { headers: { 'x-forwarded-proto': 'https' } });
    assert.equal(httpsForwarded.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  } finally { child.kill('SIGTERM'); }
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


test('V108 şirket kartı migrationı bilinmeyen vadeyi kabul eder; tarih ve toplam korumalarını sürdürür',()=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202612310004_company_card_optional_due_dates.sql'),'utf8');
  const app=fs.readFileSync(path.join(root,'src/app.js'),'utf8');
  assert.match(migration,/BEGIN;[\s\S]*REVOKE ALL ON FUNCTION public\.rehber_validate_company_card_invariants\(\) FROM public,anon,authenticated;[\s\S]*COMMIT;/i);
  assert.match(migration,/nullif\(v_charge->>'firstDueDate',''\) is not null/);
  assert.match(migration,/nullif\(v_installment->>'dueDate',''\) is not null/);
  assert.match(migration,/pg_input_is_valid\(v_installment->>'dueDate','date'\)/);
  assert.match(migration,/v_sum<>v_total/);
  assert.match(app,/Vade bilgisi bekleniyor/);
  assert.match(app,/dueUnknown\.addEventListener\('change',syncDue\)/);
});


test('V116 granular finance permissions are opt-in and enforced by projection, RPC collection guards, and employee permission RPCs', () => {
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202701010007_granular_finance_permissions.sql'),'utf8');
  const app=fs.readFileSync(path.join(root,'src/app.js'),'utf8');
  for(const key of ['cash.statement.view','cash.calendar.view','cash.transfer.view','cash.transfer.create','cash.transfer.undo','cash.funding.view','cash.funding.create','cash.funding.edit','cash.funding.undo','cash.partners.view','cash.partners.create','cash.partners.edit','cash.partners.undo','cash.companyCards.view','cash.companyCards.create','cash.companyCards.edit','cash.companyCards.undo','reports.revenue.view','reports.profit.view'])assert.match(migration,new RegExp(key.replaceAll('.','\\.')));
  assert.match(migration,/rehber_effective_permissions_v115/);assert.match(migration,/rehber_permission_view_v115/);assert.match(migration,/rehber_collection_operation_allowed_v115/);assert.match(migration,/rehber_new_reversal_authorized_v115/);
  assert.match(migration,/cash\.companyCards\.view/);assert.match(migration,/cash\.partners\.view/);assert.match(migration,/sourceType'<>'customer_payment/);assert.match(migration,/sourceType'<>'personal_funding/);
  assert.match(migration,/A calendar-only grant must not expose account names/);assert.match(migration,/WHEN 'personal_payment' THEN coalesce\(\(p_permissions->'cash\.partners\.view'\)/);assert.match(migration,/WHEN 'supplier_payment' THEN coalesce\(\(p_permissions->'suppliers\.view'\)/);assert.match(migration,/CASE WHEN coalesce\(\(p_permissions->'reports\.profit\.view'\)/);
  assert.match(migration,/create_rehber_employee_invite/);assert.match(migration,/update_rehber_employee_permissions/);assert.match(migration,/update_rehber_invite_permissions/);
  assert.match(migration,/Forward-only: no workspace data, employee assignments, payments or balances are backfilled/i);assert.match(migration,/reports\.profit\.view/);assert.match(migration,/jsonb_build_object\(\s*'workOrderId'/);assert.match(migration,/GROUP BY m\.value->>'date',m\.value->>'direction'/);assert.match(migration,/invoice_funding_personal/);assert.equal((migration.match(/^BEGIN;$/gmi)||[]).length,1);assert.equal((migration.match(/^COMMIT;$/gmi)||[]).length,1);assert.doesNotMatch(migration,/\b(drop table|truncate)\b/i);
  assert.match(app,/cash\.companyCards\.view/);assert.match(app,/cash\.partners\.view/);assert.match(app,/canPerformFeature\('cash\.partners\.edit'\).*workorders/);
  assert.match(app,/if\(canViewFeature\('cash\.companyCards\.view'\)\)/);assert.match(app,/canViewFeature\('cash\.partners\.view'\)\?`<tr><td>Şahsi ödeme carileri/);
});

test('V129 bölüm içi cari kaydı cache ve mobil varlıklarında bulunur; yetki ve sync sınırları sunucuda tanımlı',()=>{
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),worker=fs.readFileSync(path.join(root,'sw.js'),'utf8'),mobile=fs.readFileSync(path.join(root,'scripts/build-mobile-assets.mjs'),'utf8'),server=fs.readFileSync(path.join(root,'server.js'),'utf8'),app=fs.readFileSync(path.join(root,'src/app.js'),'utf8'),core=fs.readFileSync(path.join(root,'src/department-ledger-core.js'),'utf8'),migration=fs.readFileSync(path.join(root,'supabase/migrations/202701010011_department_intercompany_ledger.sql'),'utf8');
  assert.match(index,/src\/department-ledger-core\.js\?v=1/);assert.match(worker,/\/src\/department-ledger-core\.js\?v=1/);assert.match(mobile,/'src\/department-ledger-core\.js'/);assert.match(server,/'\/src\/department-ledger-core\.js'/);assert.match(index,/src\/app\.js\?v=132/);assert.match(worker,/rehber-oto-shell-v132/);
  assert.equal((app.match(/function departmentLedgerPanelMarkup\(/g)||[]).length,1,'the panel has one implementation');assert.match(app,/Kanıt bağlantısını kaldır/);assert.match(app,/department-ledger-unlink-funding/);assert.match(app,/cash\.departmentLedger\.view/);assert.match(app,/cash\.departmentLedger\.create/);assert.match(app,/cash\.departmentLedger\.edit/);assert.match(app,/cash\.departmentLedger\.undo/);
  assert.match(core,/Fatura payı kanıtı yeni kayda gömülmez/);assert.match(core,/function unlinkFunding/);assert.match(core,/Bağlanacak mevcut iç bölüm payı aynı fatura, bölüm ve tutarla eşleşmeli/);
  for(const key of ['cash.departmentLedger.view','cash.departmentLedger.create','cash.departmentLedger.edit','cash.departmentLedger.undo'])assert.match(migration,new RegExp(key.replaceAll('.','\\.')));
  assert.match(migration,/departmentLedgerEntries/);assert.match(migration,/rehber_permission_view_v129/);assert.match(migration,/rehber_collection_operation_allowed_v129/);assert.match(migration,/rehber_validate_department_ledger_invariants/);assert.match(migration,/OLD\.state/);assert.match(migration,/transactionTimestamp|transaction_timestamp/i);assert.match(migration,/FOR UPDATE|lock_timeout/);assert.match(migration,/authenticated/);assert.match(migration,/Bölüm cari kayıtları silinemez/);assert.match(migration,/Bağlı fatura payı mevcut, etkin ve aynı fatura/);assert.match(migration,/Yalnız eşlenmiş ve etkin mevcut kasa devri/);assert.match(migration,/önceki kayıtlarda bulunmalıdır/);assert.match(migration,/Yeni bölüm mahsupu ekleme yetkiniz yok/);assert.match(migration,/v_settlement_requests/);assert.match(migration,/cash\.departmentLedger\.view.*v_existing/s);assert.equal((migration.match(/^BEGIN;$/gmi)||[]).length,1);assert.equal((migration.match(/^COMMIT;$/gmi)||[]).length,1);assert.doesNotMatch(migration,/\b(drop table|truncate|delete from public\.rehber_workspace_state)\b/i);
});

test('şahsi demirbaş ödemesi RPC yetkisini ve kişi kimliği projeksiyonunu ayrı korur',()=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202701020012_fixed_asset_personal_payment_permissions.sql'),'utf8');
  assert.match(migration,/fixedAssets/);
  assert.match(migration,/cash\.partners\.create/);
  assert.match(migration,/cash\.partners\.undo/);
  assert.match(migration,/cash\.partners\.view/);
  assert.match(migration,/pg_input_is_valid/);
  assert.match(migration,/account\.value->>'id'=v_new_payment->>'partnerId'/);
  assert.match(migration,/v_paid>\(p_new_row->>'amount'\)::numeric/);
  assert.match(migration,/requestKey/);
  assert.match(migration,/Posted payment rows are immutable/);
  assert.match(migration,/partnerId/);
  assert.match(migration,/personal/);
  assert.match(migration,/rehber_collection_operation_allowed_v130/);
  assert.match(migration,/rehber_permission_view_v130/);
  assert.match(migration,/REVOKE ALL ON FUNCTION public\.rehber_collection_operation_allowed/);
  assert.match(migration,/REVOKE ALL ON FUNCTION public\.rehber_permission_view/);
  assert.equal((migration.match(/^BEGIN;$/gmi)||[]).length,1);
  assert.equal((migration.match(/^COMMIT;$/gmi)||[]).length,1);
  assert.doesNotMatch(migration,/\b(drop table|truncate|delete from public\.rehber_workspace_state)\b/i);
});

test('V132 bölüm borcunu kasadan ödeme taslağı yalnız aynı işlemdeki yetkili, eşleşen çift devri kabul eder',()=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/202701020013_department_cash_payment.sql'),'utf8');
  const app=fs.readFileSync(path.join(root,'src/app.js'),'utf8');
  const core=fs.readFileSync(path.join(root,'src/department-ledger-core.js'),'utf8');
  assert.equal((migration.match(/^BEGIN;$/gmi)||[]).length,1);
  assert.equal((migration.match(/^COMMIT;$/gmi)||[]).length,1);
  assert.match(migration,/SET LOCAL lock_timeout/);
  assert.match(migration,/rehber-oto:department-cash-payment:013/);
  assert.match(migration,/Yalnız önceki kayıtlardaki mevcut kasa devri bağlanabilir\./,'fails closed if the V129 function baseline differs');
  assert.match(migration,/v_role<>'admin'.*cash\.departmentLedger\.create.*cash\.transfer\.create.*cash\.transfer\.view.*cash\.statement\.view.*cash\.create.*cash\.edit/s);
  assert.match(migration,/aynı güncellemede oluşturulan yeni bir devir/);
  assert.match(migration,/transferSide'='source'.*transactionDate.*sourceReference/s);
  assert.match(migration,/transferSide'='destination'.*transactionDate.*sourceReference/s);
  assert.match(migration,/v_payment_mode<>'department_cash_payment'.*önceki kayıtlardaki mevcut kasa devri/s,'legacy pre-existing transfer linking remains available only for ordinary settlement');
  assert.match(migration,/v_owner IS DISTINCT FROM v_old_owner OR v_acl IS DISTINCT FROM v_old_acl/);
  assert.doesNotMatch(migration,/\b(drop table|truncate|delete from public\.rehber_workspace_state)\b/i);
  assert.match(core,/function payAndSettle/);
  assert.match(core,/function reversePaidSettlement/);
  assert.match(app,/function payDepartmentLedgerEntry/);
  assert.match(app,/function reversePaidDepartmentLedgerSettlement/);
  assert.match(app,/targetAccountConfirmed/);
  assert.match(app,/kasadan \/ mevcut devir/);
  assert.match(app,/Kasadan öde ve borcu azalt/);
});

test('V131 koyu tema portal, sekme ve eski kontrolleri okunur tutar; açık tema ve cache eşleşmesi korunur',()=>{
  const styles=fs.readFileSync(path.join(root,'src/styles.css'),'utf8');
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  for(const selector of [
    ':root[data-theme-effective="dark"] .partner-expense-line',
    ':root[data-theme-effective="dark"] .permission-grid',
    ':root[data-theme-effective="dark"] .permission-grid-head',
    ':root[data-theme-effective="dark"] .permission-row:hover',
    ':root[data-theme-effective="dark"] .permission-check input:focus-visible',
    ':root[data-theme-effective="dark"] #app .workspace-tabs button.active',
    ':root[data-theme-effective="dark"] #app .empty strong',
    ':root[data-theme-effective="dark"] #app .inventory-plan-settings summary',
    ':root[data-theme-effective="dark"] #app .inventory-plan-supplier-prices small',
    ':root[data-theme-effective="dark"] #app .global-search-icon',
    ':root[data-theme-effective="dark"] #app .dashboard-attention-arrow',
    ':root[data-theme-effective="dark"] .modal .btn.danger'
  ]) assert.ok(styles.includes(selector),`V131 dark selector missing: ${selector}`);

  const luminance=hex=>{
    const rgb=hex.match(/[0-9a-f]{2}/gi).map(part=>parseInt(part,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  };
  const ratio=(foreground,background)=>{const values=[luminance(foreground),luminance(background)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);};
  for(const [foreground,background] of [
    ['#e7eef5','#1c3444'],['#e7eef5','#10212d'],['#b6c7d5','#172936'],
    ['#071b2a','#86d1fa'],['#ffb0aa','#3b2227'],['#79cafa','#10212d']
  ]) assert.ok(ratio(foreground,background)>=4.5,`${foreground} on ${background} misses 4.5:1`);

  assert.match(index,/styles\.css\?v=20270102-v131-1/);
  assert.match(worker,/rehber-oto-shell-v132/);
  assert.match(worker,/\/src\/styles\.css\?v=20270102-v131-1/);
  assert.match(worker,/\/src\/app\.js\?v=132/);
  assert.match(styles,/^\.btn\.danger \{ background: #fffafa; \}/m,'light destructive buttons keep their original light styling');
});
