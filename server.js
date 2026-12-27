/** Minimal static server: no dependencies are required for the local MVP. */
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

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
  '/src/api-base.js',
  '/src/barcode-camera.bundle.js',
  '/src/cloud-sync.js',
  '/src/invoice-core.js',
  '/src/styles.css',
  '/src/supabase-client.bundle.js',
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

const requestHandler = (req, res) => {
  const requestPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const origin = req.headers.origin;
  if (origin && allowedBrowserOrigin(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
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
    const validKey = /^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(publishableKey);
    const configured = validUrl && validKey;
    return res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify({configured,url:configured?url:'',publishableKey:configured?publishableKey:''}));
  }
  if (requestPath === '/api/invoice-ocr' && req.method === 'POST') {
    if (rejectUntrustedOrigin(req, res)) return;
    const chunks=[];let size=0;
    req.on('data',chunk=>{size+=chunk.length;if(size<=12*1024*1024)chunks.push(chunk);});
    req.on('end',()=>{
      if(!size||size>12*1024*1024)return res.writeHead(413).end('Fatura dosyası en fazla 12 MB olabilir.');
      const child=spawn(process.execPath,[path.join(root,'src','invoice-ocr.cjs')]);
      let output='',errorMessage='';const timer=setTimeout(()=>{child.kill('SIGKILL');if(!res.headersSent)res.writeHead(504).end('Fatura okuma zaman aşımına uğradı. Satırları elle girebilirsiniz.');},90000);
      child.stdout.on('data',chunk=>{output+=chunk;if(output.length>4*1024*1024)child.kill();});
      child.stderr.on('data',chunk=>{errorMessage+=chunk.toString();});
      child.on('error',()=>{clearTimeout(timer);if(!res.headersSent)res.writeHead(500).end('Fatura okuyucu başlatılamadı.');});
      child.on('close',code=>{clearTimeout(timer);if(res.headersSent)return;if(code!==0)return res.writeHead(422).end(errorMessage.trim()||'Fatura okunamadı; bilgileri elle girebilirsiniz.');try{JSON.parse(output);}catch{return res.writeHead(422).end('Fatura okunamadı.');}res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(output);});
      res.on('close',()=>{if(!res.writableEnded)child.kill('SIGKILL');});
      child.stdin.on('error',()=>{});child.stdin.end(Buffer.concat(chunks));
    });
    return;
  }
  if (requestPath === '/api/plate-ocr' && req.method === 'POST') {
    if (rejectUntrustedOrigin(req, res)) return;
    const chunks = []; let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size <= 8 * 1024 * 1024) chunks.push(chunk); });
    req.on('end', () => {
      if (!size || size > 8 * 1024 * 1024) return res.writeHead(413).end('Fotoğraf en fazla 8 MB olabilir.');
      const command = process.platform === 'darwin' ? '/usr/bin/swift' : process.execPath;
      const script = process.platform === 'darwin' ? 'plate-ocr.swift' : 'plate-ocr.cjs';
      const child = spawn(command, [path.join(root, 'src', script)]);
      let output = ''; let error = '';
      const timer = setTimeout(() => { child.kill(); if (!res.headersSent) res.writeHead(504).end('Plaka okuma zaman aşımına uğradı. Plakayı elle yazabilirsiniz.'); }, 60000);
      child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { error += chunk; });
      child.on('error', () => { clearTimeout(timer); if (!res.headersSent) res.writeHead(500).end('Plaka okuyucu başlatılamadı.'); });
      child.on('close', code => { clearTimeout(timer); if (res.headersSent) return; if (code !== 0) return res.writeHead(422).end('Fotoğraftan plaka okunamadı. Yakından, net çekip tekrar deneyin.'); try { JSON.parse(output); } catch { return res.writeHead(422).end('Plaka okuma sonucu doğrulanamadı.'); } res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(output); });
      child.stdin.on('error', () => {}); child.stdin.end(Buffer.concat(chunks));
    });
    return;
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
    res.writeHead(200, {
      'Content-Type': types[path.extname(filePath)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      'Cache-Control': ['/index.html', '/sw.js', '/manifest.webmanifest'].includes(safePath) ? 'no-cache' : 'public, max-age=300'
    });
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
