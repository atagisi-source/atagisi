/** Minimal static server: no dependencies are required for the local MVP. */
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createOcrAuthorizer, OcrRequestLimiter } = require('./src/ocr-security.cjs');

const root = __dirname;
function loadLocalEnv(filePath = path.join(root, '.env')) {
  try {
    for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
loadLocalEnv();

const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

// Only the files needed by the browser are public. In particular, do not
// expose .env, server source, database scripts, OCR workers, or dependencies.
const publicFiles = new Set([
  '/index.html',
  '/manifest.webmanifest',
  '/sw.js',
  '/icons/app-icon.svg',
  '/icons/app-icon-180.png',
  '/icons/app-icon-192.png',
  '/icons/app-icon-512.png',
  '/src/app.js',
  '/src/attribution-core.js',
  '/src/performance-core.js',
  '/src/api-base.js',
  '/src/barcode-camera.bundle.js',
  '/src/cloud-sync.js',
  '/src/invoice-core.js',
  '/src/invoice-funding-core.js',
  '/src/cash-transfer-core.js',
  '/src/department-ledger-core.js',
  '/src/cash-ledger-core.js',
  '/src/partner-repayment-core.js',
  '/src/pwa-register.js',
  '/src/recovery-intent.js',
  '/src/scan-payload.js',
  '/src/styles.css',
  '/src/supabase-client.bundle.js',
  '/src/supplier-ledger.js',
  '/src/varta-catalog.js'
]);

function allowedBrowserOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (origin === 'capacitor://localhost') return true;
  const cloudOrigins = [process.env.PUBLIC_APP_ORIGIN, process.env.RENDER_EXTERNAL_URL].filter(Boolean);
  for (const candidate of cloudOrigins) {
    try { if (new URL(candidate).origin === origin) return true; } catch {}
  }
  if (cloudOrigins.length) return false;
  const port = process.env.PORT || 4173;
  const localOrigins = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
  if (process.env.REHBER_PHONE_URL) {
    try { localOrigins.add(new URL(process.env.REHBER_PHONE_URL).origin); } catch {}
  }
  return localOrigins.has(origin);
}

function rejectUntrustedOrigin(req, res) {
  if (allowedBrowserOrigin(req)) return false;
  res.writeHead(403, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end('İstek kaynağı izinli değil.');
  return true;
}

const authorizeOcr = createOcrAuthorizer({
  getConfig: () => ({ url: process.env.SUPABASE_URL || '', publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || '' }),
  isOriginAllowed: origin => allowedBrowserOrigin({ headers: { origin } })
});
const ocrLimiter = new OcrRequestLimiter();
const ocrOriginLimiter = new OcrRequestLimiter({ maxActive: 10, maxPerUser: 4, maxPerMinute: 30 });
const ocrPublicMessages = {
  401: 'Oturum açın ve tekrar deneyin.',
  403: 'Bu işlem için işletme üyeliği ve ilgili modül yetkisi gerekiyor.',
  413: 'Dosya boyutu izin verilen sınırı aşıyor.',
  429: 'Çok fazla okuma isteği var. Biraz bekleyip tekrar deneyin.',
  503: 'Okuma hizmeti şu anda kullanılamıyor. Bilgileri elle girebilirsiniz.'
};

function readBoundedBody(req, limit) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length'] || 0) > limit) {
      req.resume();
      return reject(Object.assign(new Error('size'), { status: 413 }));
    }
    let size = 0, settled = false;
    const chunks = [];
    const timer = setTimeout(() => fail(408), 45_000);
    const fail = status => {
      if (settled) return;
      settled = true; clearTimeout(timer); req.resume(); reject(Object.assign(new Error('request'), { status }));
    };
    req.on('data', chunk => {
      if (size + chunk.length > limit) return fail(413);
      size += chunk.length; chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (!size) return reject(Object.assign(new Error('empty'), { status: 400 }));
      resolve(Buffer.concat(chunks, size));
    });
    req.on('aborted', () => fail(408));
    req.on('error', () => fail(400));
  });
}

function runOcr({ command, args, body, timeoutMs, maxOutputBytes = 4 * 1024 * 1024 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let output = '', settled = false, outputTooLarge = false;
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(Object.assign(new Error('timeout'), { status: 504 })); }, timeoutMs);
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    };
    child.on('error', () => finish(Object.assign(new Error('start'), { status: 503 })));
    child.stdout.on('data', chunk => {
      if (Buffer.byteLength(output) + chunk.length > maxOutputBytes) {
        outputTooLarge = true; child.kill('SIGKILL'); return finish(Object.assign(new Error('output'), { status: 502 }));
      }
      output += chunk.toString('utf8');
    });
    child.on('close', code => {
      if (settled) return;
      if (code !== 0 || outputTooLarge) return finish(Object.assign(new Error('ocr'), { status: 422 }));
      try { JSON.parse(output); } catch { return finish(Object.assign(new Error('invalid-result'), { status: 422 })); }
      finish(null, output);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(body);
  });
}

function handleOcr(req, res, { maxBytes, timeoutMs, permission, command, args }) {
  if (rejectUntrustedOrigin(req, res)) return;
  (async () => {
    const releaseOrigin = ocrOriginLimiter.acquire(String(req.socket.remoteAddress || 'unknown'));
    if (!releaseOrigin) return res.writeHead(429, { 'Retry-After': '60', 'Cache-Control': 'no-store' }).end(ocrPublicMessages[429]);
    try {
      const auth = await authorizeOcr({ origin: req.headers.origin, authorization: req.headers.authorization, permission });
      if (!auth.ok) {
        req.resume();
        return res.writeHead(auth.status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(ocrPublicMessages[auth.status] || 'İstek doğrulanamadı.');
      }
      const release = ocrLimiter.acquire(auth.userId);
      if (!release) return res.writeHead(429, { 'Retry-After': '60', 'Cache-Control': 'no-store' }).end(ocrPublicMessages[429]);
      try {
      const body = await readBoundedBody(req, maxBytes);
      const output = await runOcr({ command, args, body, timeoutMs });
      if (!res.destroyed) res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(output);
      } catch (error) {
        const status = [400, 408, 413, 422, 502, 503, 504].includes(error?.status) ? error.status : 503;
        const message = status === 413 ? ocrPublicMessages[413] : status === 400 ? 'Dosya okunamadı. Farklı bir dosya deneyin.' : status === 408 || status === 504 ? 'Okuma zaman aşımına uğradı. Bilgileri elle girebilirsiniz.' : 'Dosya okunamadı. Bilgileri elle girebilirsiniz.';
        if (!res.headersSent && !res.destroyed) res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(message);
      } finally { release(); }
    } finally {
      releaseOrigin();
    }
  })().catch(() => {
    if (!res.headersSent && !res.destroyed) res.writeHead(503, { 'Cache-Control': 'no-store' }).end(ocrPublicMessages[503]);
  });
}

const requestHandler = (req, res) => {
  const requestPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const origin = req.headers.origin;
  if (origin && allowedBrowserOrigin(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    if (!allowedBrowserOrigin(req)) return res.writeHead(403).end('İstek kaynağı izinli değil.');
    return res.writeHead(204).end();
  }
  if (requestPath === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.end(req.method === 'HEAD' ? undefined : 'ok');
  }
  if (requestPath === '/api/supabase-config' && req.method === 'GET') {
    const url = process.env.SUPABASE_URL || '';
    const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || '';
    let validUrl = false;
    try { const parsed = new URL(url); validUrl = parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co'); } catch {}
    let validKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey);
    if (!validKey && /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(publishableKey)) {
      try { validKey = JSON.parse(Buffer.from(publishableKey.split('.')[1], 'base64url').toString('utf8')).role === 'anon'; } catch {}
    }
    const configured = validUrl && validKey;
    return res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify({configured,url:configured?url:'',publishableKey:configured?publishableKey:''}));
  }
  if (requestPath === '/api/invoice-ocr' && req.method === 'POST') {
    return handleOcr(req, res, { maxBytes: 12 * 1024 * 1024, timeoutMs: 90_000, permission: ['inventory.manage', 'scrap.manage'], command: process.execPath, args: [path.join(root, 'src', 'invoice-ocr.cjs')] });
  }
  if (requestPath === '/api/plate-ocr' && req.method === 'POST') {
    const command = process.platform === 'darwin' ? '/usr/bin/swift' : process.execPath;
    const script = process.platform === 'darwin' ? 'plate-ocr.swift' : 'plate-ocr.cjs';
    return handleOcr(req, res, { maxBytes: 8 * 1024 * 1024, timeoutMs: 60_000, permission: 'vehicles.manage', command, args: [path.join(root, 'src', script)] });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  const safePath = requestPath === '/' ? '/index.html' : requestPath;
  if (!publicFiles.has(safePath)) return res.writeHead(404, { 'X-Content-Type-Options': 'nosniff' }).end('Not found');
  const filePath = path.join(root, safePath);
  fs.readFile(filePath, (error, file) => {
    if (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found');
      return;
    }
    const responseHeaders = {
      'Content-Type': types[path.extname(filePath)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://storage.data-varta-automotive.com; font-src 'self' data:; connect-src 'self' https://rehber-oto-aku-takip.onrender.com https://*.supabase.co wss://*.supabase.co; worker-src 'self' blob:; manifest-src 'self'; frame-src 'none'",
      'Cache-Control': ['/index.html', '/sw.js', '/manifest.webmanifest'].includes(safePath) ? 'no-cache' : 'public, max-age=300'
    };
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (req.socket.encrypted || (process.env.RENDER && forwardedProto === 'https')) responseHeaders['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    res.writeHead(200, responseHeaders);
    if (req.method === 'HEAD') return res.end();
    res.end(file);
  });
};

const tlsCertPath = process.env.REHBER_TLS_CERT || '';
const tlsKeyPath = process.env.REHBER_TLS_KEY || '';
const useHttps = Boolean(tlsCertPath && tlsKeyPath);
const host = process.env.REHBER_HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT || 4173);
const applicationServer = useHttps
  ? https.createServer({ cert: fs.readFileSync(tlsCertPath), key: fs.readFileSync(tlsKeyPath) }, requestHandler)
  : http.createServer(requestHandler);
applicationServer.requestTimeout = 130_000;
applicationServer.headersTimeout = 20_000;

applicationServer.listen(port, host, () => {
  const scheme = useHttps ? 'https' : 'http';
  console.log(`Rehber Oto Akü Takip: ${process.env.REHBER_PHONE_URL || `${scheme}://localhost:${port}`}`);
});

const phoneCaCertPath = process.env.REHBER_PHONE_CA_CERT || '';
if (useHttps && phoneCaCertPath) {
  const certificatePort = Number(process.env.REHBER_CERT_PORT || 4174);
  http.createServer((req, res) => {
    const requestPath = new URL(req.url, 'http://localhost').pathname;
    if (req.method !== 'GET' || requestPath !== '/__rehber-local-ca.cer') return res.writeHead(404).end('Not found');
    fs.readFile(phoneCaCertPath, (error, certificate) => {
      if (error) return res.writeHead(500).end('Certificate unavailable');
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="rehber-oto-local-test-ca.cer"',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }).end(certificate);
    });
  }).listen(certificatePort, host, () => {
    console.log(`iPhone sertifika indirme adresi: http://${host}:${certificatePort}/__rehber-local-ca.cer`);
  });
}
