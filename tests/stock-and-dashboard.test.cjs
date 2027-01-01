const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const RehberPerformanceCore = require('../src/performance-core.js');
const RehberAttributionCore = require('../src/attribution-core.js');

function app() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  const instrumented = source.replace('  bindImport(); render();', '  render = () => {}; toast = () => {}; globalThis.testApi = { db, currentUser, dashboardView, stockPlanning, suggestedSalePriceForMargin, findVartaStockModel };');
  assert.notEqual(instrumented, source);
  const values = new Map();
  const context = {
    document: { addEventListener: () => {} },
    window: { isSecureContext: true, dispatchEvent: () => {}, addEventListener: () => {}, print: () => {} },
    CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    InvoiceCore: require('../src/invoice-core.js'),
    RehberPerformanceCore,
    RehberAttributionCore,
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) },
    confirm: () => true, prompt: () => '', structuredClone, Intl, Date, Math, Number, String, Array, Object, JSON
  };
  vm.createContext(context);
  vm.runInContext(instrumented, context);
  return context.testApi;
}

test('stok önerisi satış hızını, eldeki stoğu, açık siparişi ve yaşlanan stoğu birlikte hesaplar', () => {
  const a = app();
  a.db.models = [{ id: 'm', code: 'A8', reorderLevel: 5, replenishmentLeadDays: 30, replenishmentSafetyDays: 15 }];
  a.db.items = [
    { id: 'old', modelId: 'm', status: 'stock', purchaseDate: '2026-08-01' },
    { id: 'fresh', modelId: 'm', status: 'stock', purchaseDate: '2026-12-01' },
    { id: 'sold1', modelId: 'm', status: 'sold' }, { id: 'sold2', modelId: 'm', status: 'sold' },
    { id: 'sold3', modelId: 'm', status: 'sold' }, { id: 'sold4', modelId: 'm', status: 'sold' }
  ];
  a.db.sales = [
    { id: 's1', itemId: 'sold1', date: '2026-12-29' }, { id: 's2', itemId: 'sold2', date: '2026-12-05' },
    { id: 's3', itemId: 'sold3', date: '2026-11-15' }, { id: 's4', itemId: 'sold4', date: '2026-10-20' }
  ];
  a.db.returns = [{ saleId: 's4' }];
  a.db.pendingPurchases = [{ modelId: 'm', quantity: 3, receivedItemIds: ['received'], status: 'pending' }];
  assert.deepEqual(JSON.parse(JSON.stringify(a.stockPlanning('m', '2026-12-30'))), {
    modelId: 'm', onHand: 2, pending: 2, aged: 1, sales30: 2, sales60: 3, sales90: 3,
    leadDays: 30, safetyDays: 15, target: 5, suggested: 1
  });
});

test('hedef marj teklifi KDV ve iskontoyu ayırır; eksik maliyette hesap üretmez', () => {
  const a = app();
  const quote = a.suggestedSalePriceForMargin(100, 20, 10, 20);
  assert.ok(Math.abs(quote.listNet - 138.8888888889) < 1e-8);
  assert.ok(Math.abs(quote.listGross - 166.6666666667) < 1e-8);
  assert.equal(quote.saleNet, 125);
  assert.equal(quote.profit, 25);
  assert.equal(a.suggestedSalePriceForMargin(null, 20, 0, 20), null);
  assert.equal(a.suggestedSalePriceForMargin(100, 20, 0, 100), null);
  assert.equal(a.suggestedSalePriceForMargin(1000, 20, 0, ''), null, 'boş alan fiyat önerisini kapalı tutar');
  assert.equal(a.suggestedSalePriceForMargin(1000, 20, 0, null), null, 'boş değer bilinçli yüzde sıfır değildir');
  assert.equal(a.suggestedSalePriceForMargin(1000, 20, 0, 0).listGross, 1200, 'bilinçli %0 KDV dahil maliyet fiyatını önerir');
  assert.equal(a.suggestedSalePriceForMargin(1000, 20, 0, 20).listGross, 1500);
});

test('Varta eşleştirmesi başka markanın aynı N70 kodunu veya ETN değerini seçmez', () => {
  const a = app();
  a.db.models = [
    { id: 'other', brand: 'Yiğit', code: 'N70', vartaEtn: '570500076' },
    { id: 'varta', brand: 'VARTA', code: 'N70', vartaEtn: '570500076' }
  ];
  assert.equal(a.findVartaStockModel({ etn: '570500076', code: 'N70' })?.id, 'varta');
  a.db.models = [{ id: 'other', brand: 'Yiğit', code: 'N70', vartaEtn: '570500076' }];
  assert.equal(a.findVartaStockModel({ etn: '570500076', code: 'N70' }), undefined);
});

test('ana ekran finans ve stok detaylarını yalnız ilgili görüntüleme izni olan personele gösterir', () => {
  const a = app();
  a.currentUser.role = 'viewer';
  a.currentUser.permissions = Object.fromEntries(['cash.view', 'customers.view', 'suppliers.view', 'inventory.view', 'scrap.view', 'workorders.view', 'appointments.view', 'warranty.view', 'reports.view'].map(key => [key, false]));
  const html = a.dashboardView();
  assert.match(html, /Finans özeti için size verilmiş görüntüleme izni yok/);
  assert.match(html, /Randevu özeti bu hesaba açık değil/);
  for (const label of ['Kasa / banka bakiyesi', 'Müşterilerden alacak', 'Tedarikçilere borç', 'Stoktaki akü maliyeti', 'Şahsi ödeme carilerine borç', 'Tahmini hurda geliri']) assert.equal(html.includes(label), false, label);
  assert.equal(html.includes('Açık iş emri'), false);
});

test('bugün boşsa günlük takip sıradaki randevuyu gösterir; hiç randevu yoksa takvim bağlantısını korur', () => {
  const a = app();
  a.db.appointments.push({ id: 'next-appointment', startAt: '2099-01-02T09:30', status: 'Planlandı', customerName: 'Örnek müşteri', vehiclePlate: '34ABC123', module: 'general' });
  const upcoming = a.dashboardView();
  assert.match(upcoming, /Sıradaki randevu/);
  assert.match(upcoming, /Örnek müşteri/);
  assert.match(upcoming, /02\.01\.2099/);
  assert.match(upcoming, /Randevu takvimi/);
  a.db.appointments = [];
  const empty = a.dashboardView();
  assert.match(empty, /Randevular/);
  assert.match(empty, /Bugün ve sonrasında planlı randevu yok/);
  assert.match(empty, /Randevu takvimi/);
});
