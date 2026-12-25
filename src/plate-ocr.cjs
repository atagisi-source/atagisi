'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorker } = require('tesseract.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

async function createLocalWorker() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rehber-plate-lang-'));
  try {
    for (const lang of ['tur', 'eng']) {
      const source = path.join(path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`)), '4.0.0_best_int', `${lang}.traineddata.gz`);
      fs.copyFileSync(source, path.join(dir, `${lang}.traineddata.gz`));
    }
    const worker = await createWorker(['tur', 'eng'], 1, { langPath: dir, cacheMethod: 'none' });
    return { worker, async close() { await worker.terminate(); fs.rmSync(dir, { recursive: true, force: true }); } };
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

async function readPlate(data) {
  let handle;
  try {
    const image = await loadImage(data);
    if (!image.width || !image.height || image.width * image.height > 60000000) throw Error('Görsel boyutu desteklenmiyor.');
    const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
    const canvas = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    handle = await createLocalWorker();
    await handle.worker.setParameters({
      tessedit_pageseg_mode: '11',
      preserve_interword_spaces: '1',
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    });
    const result = await handle.worker.recognize(canvas.toBuffer('image/png'));
    const lines = String(result.data.text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return { lines };
  } finally {
    if (handle) await handle.close();
  }
}

if (require.main === module) {
  const chunks = [];
  process.stdin.on('data', chunk => chunks.push(chunk));
  process.stdin.on('end', () => readPlate(Buffer.concat(chunks))
    .then(result => process.stdout.write(JSON.stringify(result)))
    .catch(error => { process.stderr.write(error.message || 'Plaka okunamadı.'); process.exitCode = 1; }));
}

module.exports = { readPlate };
