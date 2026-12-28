const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cloud = fs.readFileSync(path.join(root, 'src/cloud-sync.js'), 'utf8');

function bootstrapContext({ fetchImpl, getSession }) {
  const events = [];
  const source = fs.readFileSync(path.join(root, 'src/supabase-client.js'), 'utf8')
    .replace(/^import .*;\s*/m, '')
    .replaceAll('12000', '5')
    .replaceAll('5000', '5');
  const window = {
    rehberApiUrl: pathName => pathName,
    dispatchEvent: event => events.push(event)
  };
  const context = {
    window,
    location: { protocol: 'https:', hostname: 'app.example' },
    fetch: fetchImpl,
    createClient: () => ({ auth: { getSession } }),
    AbortController,
    CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
    setTimeout,
    clearTimeout,
    Promise,
    Error,
    Object,
    String
  };
  vm.runInNewContext(source, context);
  return { context, events };
}

test('Supabase başlangıç oturum kontrolü zaman aşımında hata durumuna geçer ve yeniden denenebilir', async () => {
  const { context, events } = bootstrapContext({
    fetchImpl: async () => ({ ok: true, json: async () => ({ configured: true, url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test' }) }),
    getSession: () => new Promise(() => {})
  });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(context.window.rehberSupabaseConnection.state, 'error');
  assert.match(context.window.rehberSupabaseConnection.message, /Oturum kontrolü zaman aşımına uğradı/);
  assert.ok(events.some(event => event.type === 'rehber-supabase-error'));
  assert.equal(typeof context.window.rehberSupabaseRetry, 'function');
});

test('Supabase yapılandırma isteği zaman aşımında iptal edilir ve kullanıcıya tekrar deneme yolu verilir', async () => {
  let signal;
  const { context, events } = bootstrapContext({
    fetchImpl: (_url, options) => { signal = options.signal; return new Promise(() => {}); },
    getSession: () => Promise.resolve({ data: { session: null }, error: null })
  });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(signal.aborted, true);
  assert.equal(context.window.rehberSupabaseConnection.state, 'error');
  assert.match(context.window.rehberSupabaseConnection.message, /Bulut bağlantısı zaman aşımına uğradı/);
  assert.ok(events.some(event => event.type === 'rehber-supabase-error'));
});

test('bulut çalışma alanı isteği beklemede kalınca giriş akışı süre sınırına ulaşır', async () => {
  const timeoutMatch = cloud.match(/function withTimeout\(operation, timeoutMs, message\) \{[\s\S]*?\n  \}/);
  const readMatch = cloud.match(/async function readWorkspace\(\) \{[\s\S]*?\n  \}/);
  assert.ok(timeoutMatch);assert.ok(readMatch);
  const withTimeout = vm.runInNewContext(`(${timeoutMatch[0].replace('function withTimeout', 'function')})`, { Promise, setTimeout, clearTimeout });
  const state = { client: { rpc: () => new Promise(() => {}) } };
  const readSource = readMatch[0].replace('async function readWorkspace', 'async function').replace('15000', '5');
  const readWorkspace = vm.runInNewContext(`(${readSource})`, { state, withTimeout });
  await assert.rejects(readWorkspace(), /15 saniyede yanıt vermedi/);
});

test('giriş isteği de beklemede kalınca düğmeyi serbest bırakacak bir süre sınırı vardır', () => {
  assert.match(cloud, /signInWithPassword\([\s\S]*?20000[\s\S]*?Giriş isteği zaman aşımına uğradı/);
  assert.match(cloud, /Oturum açıldı ancak işletme bağlantısı zaman aşımına uğradı/);
  assert.match(cloud, /state\.authTasks\.get\(session\.user\.id\)/);
});

test('iPhone API origin CSP içinde, iOS origin de API CORS izin listesinde bulunur', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(index, /connect-src[^;]*https:\/\/rehber-oto-aku-takip\.onrender\.com/);
  assert.match(server, /connect-src[^;]*https:\/\/rehber-oto-aku-takip\.onrender\.com/);
  assert.match(server, /origin === 'capacitor:\/\/localhost'/);
});
