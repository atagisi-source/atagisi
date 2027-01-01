import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'www');
const files = [
  'index.html',
  'manifest.webmanifest',
  'icons/app-icon.svg',
  'icons/app-icon-180.png',
  'icons/app-icon-192.png',
  'icons/app-icon-512.png',
  'src/api-base.js',
  'src/app.js',
  'src/attribution-core.js',
  'src/performance-core.js',
  'src/barcode-camera.bundle.js',
  'src/cloud-sync.js',
  'src/invoice-core.js',
  'src/invoice-funding-core.js',
  'src/cash-transfer-core.js',
  'src/department-ledger-core.js',
  'src/cash-ledger-core.js',
  'src/partner-repayment-core.js',
  'src/recovery-intent.js',
  'src/scan-payload.js',
  'src/pwa-register.js',
  'src/supplier-ledger.js',
  'src/varta-catalog.js',
  'src/styles.css',
  'src/supabase-client.bundle.js'
];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of files) {
  const target = resolve(output, file);
  await mkdir(dirname(target), { recursive: true });
  await cp(resolve(root, file), target);
}
console.log(`iOS için ${files.length} web dosyası hazırlandı.`);
