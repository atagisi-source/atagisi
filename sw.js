const CACHE_PREFIX = 'rehber-oto-shell-';
const CACHE_NAME = 'rehber-oto-shell-v132';
const SHELL_FILES = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/app-icon.svg',
  '/icons/app-icon-180.png',
  '/icons/app-icon-192.png',
  '/icons/app-icon-512.png',
  '/src/styles.css?v=20270102-v131-1',
  '/src/api-base.js?v=1',
  '/src/invoice-core.js?v=5',
  '/src/invoice-funding-core.js?v=1',
  '/src/cash-transfer-core.js?v=1',
  '/src/department-ledger-core.js?v=1',
  '/src/cash-ledger-core.js?v=1',
  '/src/partner-repayment-core.js?v=1',
  '/src/supplier-ledger.js?v=2',
  '/src/supabase-client.bundle.js?v=4',
  '/src/barcode-camera.bundle.js?v=3',
  '/src/varta-catalog.js?v=1',
  '/src/attribution-core.js?v=2',
  '/src/performance-core.js?v=2',
  '/src/app.js?v=132',
  '/src/scan-payload.js?v=1',
  '/src/recovery-intent.js?v=1',
  '/src/cloud-sync.js?v=27',
  '/src/pwa-register.js?v=1'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(async cache => {
    await Promise.all(SHELL_FILES.map(async url => {
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok) throw new Error(`Uygulama dosyası yüklenemedi: ${url}`);
      await cache.put(url, response);
    }));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-cache' }).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put('/index.html', response.clone()));
      return response;
    }).catch(() => caches.match('/index.html')));
    return;
  }
  if (!SHELL_FILES.includes(url.pathname + url.search) && url.pathname !== '/') return;
  event.respondWith(fetch(request, { cache: 'no-cache' }).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw new Error('Uygulama çevrimdışı ve dosya önbellekte yok.');
  }));
});
