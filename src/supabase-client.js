/* Supabase browser client bootstrap. Public project settings only. */
import { createClient } from '../node_modules/@supabase/supabase-js/dist/index.mjs';

window.rehberSupabaseConnection = { state: 'initializing' };

let initializeRequest = null;
async function initializeSupabase() {
  if (window.rehberSupabase) return window.rehberSupabase;
  if (initializeRequest) return initializeRequest;
  initializeRequest = (async () => {
  try {
    if (location.protocol === 'file:') {
      throw new Error('Bulut bağlantısı için uygulamayı masaüstü kısa yolundan veya http://localhost:4173 adresinden açın. index.html dosyasını doğrudan açınca bulut bağlantısı çalışmaz.');
    }
    const response = await fetch(window.rehberApiUrl('/api/supabase-config'), { cache: 'no-store' });
    if (!response.ok) throw new Error('Supabase ayarı okunamadı.');
    const config = await response.json();
    if (!config.configured) {
      window.rehberSupabaseConnection = { state: 'not-configured' };
      window.dispatchEvent(new CustomEvent('rehber-supabase-not-configured'));
      return;
    }
    const client = createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { error } = await client.auth.getSession();
    if (error) throw error;
    window.rehberSupabase = client;
    window.rehberSupabaseConnection = { state: 'reachable', url: config.url };
    window.dispatchEvent(new CustomEvent('rehber-supabase-ready'));
    return client;
  } catch (error) {
    window.rehberSupabaseConnection = { state: 'error', message: error?.message || 'Supabase bağlantısı başlatılamadı.' };
    window.dispatchEvent(new CustomEvent('rehber-supabase-error'));
    return null;
  }
  })();
  try { return await initializeRequest; }
  finally { initializeRequest = null; }
}

window.rehberSupabaseRetry = initializeSupabase;
initializeSupabase();
