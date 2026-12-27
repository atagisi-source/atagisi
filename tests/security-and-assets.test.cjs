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
});

test('bulut eşitleme durumu son başarı/başarısızlık ve bekleyen değişiklik bilgisini saklar', () => {
  const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(cloud, /lastSuccessfulAt/);assert.match(cloud, /lastFailedAt/);assert.match(cloud, /localChangesPending/);assert.match(cloud, /remoteUpdatesPending/);
  assert.match(app, /Son başarılı eşitleme/);assert.match(app, /Son başarısız eşitleme/);assert.match(app, /bağımsız günlük veritabanı yedeği anlamına gelmez/);
});
