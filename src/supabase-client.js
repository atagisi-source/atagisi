/* Supabase browser client bootstrap. Public project settings only. */
import { createClient } from '../node_modules/@supabase/supabase-js/dist/index.mjs';

window.rehberSupabaseConnection = { state: 'initializing' };

let initializeRequest = null;
function withTimeout(operation, timeoutMs, message, onTimeout = () => {}) {
  let timer;
  return Promise.race([
    Promise.resolve().then(operation),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        try { onTimeout(); } catch {}
        reject(new Error(message));
      }, timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

async function initializeSupabase() {
  if (window.rehberSupabase) return window.rehberSupabase;
  if (initializeRequest) return initializeRequest;
  initializeRequest = (async () => {
  try {
    if (location.protocol === 'file:') {
      throw new Error('Bulut bağlantısı için uygulamayı masaüstü kısa yolundan veya http://localhost:4173 adresinden açın. index.html dosyasını doğrudan açınca bulut bağlantısı çalışmaz.');
    }
    const controller = new AbortController();
    const response = await withTimeout(
      () => fetch(window.rehberApiUrl('/api/supabase-config'), { cache: 'no-store', signal: controller.signal }),
      12000,
      'Bulut bağlantısı zaman aşımına uğradı. İnternetinizi kontrol edip yeniden deneyin.',
      () => controller.abort()
    );
    if (!response.ok) throw new Error('Supabase ayarı okunamadı.');
    const config = await withTimeout(() => response.json(), 5000, 'Bulut ayarı okunamadı. Yeniden deneyin.');
    if (!config.configured) {
      window.rehberSupabaseConnection = { state: 'not-configured' };
      window.dispatchEvent(new CustomEvent('rehber-supabase-not-configured'));
      return;
    }
    const client = createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data, error } = await withTimeout(
      () => client.auth.getSession(),
      12000,
      'Oturum kontrolü zaman aşımına uğradı. Bağlantıyı kontrol edip yeniden deneyin.'
    );
    if (error) throw error;
    window.rehberSupabaseInitialSession = data?.session || null;
    window.rehberSupabase = client;
    window.rehberSupabaseConnection = { state: 'reachable', url: config.url };
    window.dispatchEvent(new CustomEvent('rehber-supabase-ready'));
    return client;
  } catch (error) {
    const message = /timed out|zaman aşımına uğradı/i.test(String(error?.message || ''))
      ? error.message
      : 'Bulut bağlantısı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';
    window.rehberSupabaseConnection = { state: 'error', message };
    window.dispatchEvent(new CustomEvent('rehber-supabase-error'));
    return null;
  }
  })();
  try { return await initializeRequest; }
  finally { initializeRequest = null; }
}

window.rehberSupabaseRetry = initializeSupabase;
initializeSupabase();
