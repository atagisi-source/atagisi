const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scanPayload = require('../src/scan-payload.js');
const { startBarcodeCameraSession } = require('../src/barcode-camera-session.js');

const root = path.join(__dirname, '..');

test('QR verisi düz seri, desteklenen JSON alanı ve URL sorgu parametresinden ayrıştırılır; bağlantı açılmaz', () => {
  assert.deepEqual(scanPayload.extract('VRT-72B-88401'), { value: 'VRT-72B-88401', source: 'plain', ambiguous: false });
  for (const key of ['serial', 'serialNumber', 'seri', 'barcode', 'code']) {
    assert.equal(scanPayload.extract(JSON.stringify({ [key]: 'SYN-QR-001' })).value, 'SYN-QR-001', key);
  }
  for (const key of ['serial', 'serialNumber', 'seri', 'sn', 'barcode', 'code']) {
    assert.equal(scanPayload.extract(`https://labels.invalid/scan?${key}=SYN-URL-001`).value, 'SYN-URL-001', key);
  }
  assert.equal(scanPayload.extract('https://labels.invalid/scan/without-serial').value, 'https://labels.invalid/scan/without-serial');
  assert.equal(scanPayload.extract('{"serial":"A","code":"B"}').ambiguous, true);
  assert.equal(scanPayload.extract(`x${'x'.repeat(513)}`).source, 'oversize');
});

test('yalnız benzersiz tam seri fiziksel akü seçer; model, ürün kodu ve GTIN fiziksel üniteyi seçmez', () => {
  const item = { id: 'item-1', serial: 'SYN-SERIAL-001', modelId: 'model-a5', status: 'stock' };
  const product = { id: 'product-1', barcode: '0123456789012', sku: 'SKU-1' };
  const models = [{ id: 'model-a5', code: 'A5' }];
  assert.equal(scanPayload.resolveSaleCode('{"serialNumber":"SYN-SERIAL-001"}', [item], [product], models).kind, 'serial');
  assert.equal(scanPayload.resolveSaleCode('A5', [item], [product], models).kind, 'model_code');
  assert.equal(scanPayload.resolveSaleCode('SKU-1', [item], [product], models).kind, 'product_code');
  const gtin = scanPayload.resolveSaleCode('123456789012', [item], [product], models);
  assert.equal(gtin.kind, 'product');assert.equal(gtin.product.id, 'product-1');
  assert.equal(scanPayload.resolveSaleCode('SYN-SERIAL-001', [item, { ...item, id: 'item-duplicate' }], [product], models).kind, 'ambiguous_serial');
  assert.equal(scanPayload.resolveSaleCode('{"serial":"SYN-SERIAL-001","code":"OTHER"}', [item], [product], models).kind, 'ambiguous_payload');
  assert.equal(scanPayload.resolveSaleCode('not-in-stock', [item], [product], models).kind, 'unknown');
});

test('aynı karekodun tekrar çözülmesi kısa süre içinde ikinci kez yayılmaz', () => {
  let now = 1000;
  const shouldEmit = scanPayload.createScanDeduper({ now: () => now, interval: 1400 });
  assert.equal(shouldEmit('SYN-QR-001'), true);
  now += 500;assert.equal(shouldEmit('SYN-QR-001'), false);
  now += 1500;assert.equal(shouldEmit('SYN-QR-001'), true);
  assert.equal(shouldEmit(''), false);
});

function fakeCamera() {
  const tracks = [{ stopCount: 0, stop() { this.stopCount++; } }];
  const stream = { getTracks: () => tracks };
  const video = { srcObject: null, playCount: 0, pauseCount: 0, async play() { this.playCount++; }, pause() { this.pauseCount++; } };
  return { tracks, stream, video };
}

test('kamera izni reddedilince kullanıcıya hata ulaşır ve yeniden başlatılabilir', async () => {
  let attempts = 0, errors = 0;
  const denied = await startBarcodeCameraSession({ video: fakeCamera().video, getUserMedia: async () => { attempts++; throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); }, decode: async () => ({}), onError: error => { assert.equal(error.name, 'NotAllowedError');errors++; } });
  assert.equal(denied.isActive(), false);assert.equal(errors, 1);
  const next = fakeCamera();
  const restarted = await startBarcodeCameraSession({ video: next.video, getUserMedia: async () => { attempts++;return next.stream; }, decode: async () => ({ stop() {} }) });
  assert.equal(attempts, 2);assert.equal(restarted.isActive(), true);restarted.stop();assert.equal(next.tracks[0].stopCount, 1);
});

test('modal kapanınca stream ve decoder durur; izin beklerken kapanma geç gelen streami de temizler', async () => {
  const current = fakeCamera();let decodeStops = 0;
  const session = await startBarcodeCameraSession({ video: current.video, getUserMedia: async () => current.stream, decode: async () => ({ stop() { decodeStops++; } }) });
  session.stop();session.stop();
  assert.equal(current.tracks[0].stopCount, 1);assert.equal(decodeStops, 1);assert.equal(current.video.srcObject, null);assert.equal(current.video.pauseCount, 1);

  const delayed = fakeCamera();let resolveMedia;
  const controller = new AbortController();
  const pending = startBarcodeCameraSession({ video: delayed.video, signal: controller.signal, getUserMedia: () => new Promise(resolve => { resolveMedia = resolve; }), decode: async () => ({ stop() { throw new Error('decode must not begin after abort'); } }) });
  controller.abort();resolveMedia(delayed.stream);
  const closed = await pending;
  assert.equal(closed.isActive(), false);assert.equal(delayed.tracks[0].stopCount, 1);assert.equal(delayed.video.srcObject, null);
});

test('kamera okuyucusu QR ve mevcut barkod türlerini birlikte korur; app QR seçim sınırını gösterir', () => {
  const camera = fs.readFileSync(path.join(root, 'src/barcode-camera.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const mobile = fs.readFileSync(path.join(root, 'scripts/build-mobile-assets.mjs'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(camera, /BarcodeFormat\.QR_CODE/);assert.match(camera, /BarcodeFormat\.EAN_13/);assert.match(camera, /BarcodeFormat\.EAN_8/);assert.match(camera, /BarcodeFormat\.UPC_A/);assert.match(camera, /BarcodeFormat\.CODE_128/);
  assert.match(app, /Barkod \/ karekod okut/);assert.match(app, /Akü seri no, barkod veya karekod/);assert.match(app, /model kodu fiziksel akü seri numarası değildir/i);assert.match(app, /birden fazla stok kaydında var/);
  assert.match(index, /src\/scan-payload\.js\?v=1/);assert.match(worker, /\/src\/scan-payload\.js\?v=1/);assert.match(mobile, /'src\/scan-payload\.js'/);assert.match(server, /'\/src\/scan-payload\.js'/);assert.match(index, /src\/barcode-camera\.bundle\.js\?v=3/);assert.match(worker, /\/src\/barcode-camera\.bundle\.js\?v=3/);assert.match(index, /src\/app\.js\?v=127/);assert.match(worker, /rehber-oto-shell-v127/);
  const payloadSource = fs.readFileSync(path.join(root, 'src/scan-payload.js'), 'utf8');assert.doesNotMatch(payloadSource, /\bfetch\s*\(|location\.href|window\.open/);
});
