const test = require('node:test');
const assert = require('node:assert/strict');
const InvoiceFundingCore = require('../src/invoice-funding-core.js');

function fixture() {
  const date = '2026-12-31';
  return { purchaseInvoices: [{ id: 'invoice-92327', supplierId: 'karat-syn', invoiceNo: 'SYN-92327', date, payment: 'paid', totals: { total: 9232700 }, priceDifferences: [] }],
    payments: ['receipt-a', 'receipt-b', 'receipt-c'].map(id => ({ id, customerId: 'customer-syn', date, type: 'collection', amount: 20000, method: 'card' })),
    customers: [{ id: 'customer-syn', name: 'Müşteri · sentetik' }], suppliers: [{ id: 'karat-syn', name: 'Karat · sentetik' }],
    purchaseInvoiceFunding: [], supplierPayments: [], partnerAccounts: [], partnerPayments: [], cashAccounts: [{ id: 'company-bank-syn', name: 'Şirket bankası · sentetik', kind: 'Banka', openingBalance: 100000, active: true }], cashMovements: [], audit: [] };
}
function batchFields(date = '2026-12-31') { return { invoiceId: 'invoice-92327', date, reference: 'POS-GROUP-SYN-65K', totalAmount: '65000.00', requestKey: 'pos-group-syn-1', allocations: [
  { sourceType: 'customer_payment', paymentId: 'receipt-a', amount: '20000.00', verifiedSupplierSettlement: true },
  { sourceType: 'customer_payment', paymentId: 'receipt-b', amount: '20000.00', verifiedSupplierSettlement: true },
  { sourceType: 'customer_payment', paymentId: 'receipt-c', amount: '20000.00', verifiedSupplierSettlement: true },
  { sourceType: 'department_pending', department: 'Detailing', amount: '5000.00' }
] }; }

test('65.000 TL tek işlem 60.000 TL mevcut tahsilat ve 5.000 TL Detailing iç payına bağlanır; yeni finans hareketi açmaz', () => {
  const state = fixture(), beforePayments = structuredClone(state.payments), beforeCash = structuredClone(state.cashMovements), beforeSupplier = structuredClone(state.supplierPayments);
  const result = InvoiceFundingCore.addBatch(state, batchFields(), { id: 'batch-syn-65k', at: '2026-12-31T10:00:00.000Z' });
  assert.equal(result.batch.totalCents, 6500000); assert.equal(result.batch.allocatedCents, 6500000); assert.equal(result.batch.unallocatedCents, 0); assert.equal(result.batch.rows.length, 4);
  const summary = InvoiceFundingCore.summary(state, 'invoice-92327');
  assert.equal(summary.sourceCents, 6500000); assert.equal(summary.pendingCents, 500000); assert.equal(summary.departmentClosedCents, 0);
  assert.deepEqual(state.payments, beforePayments); assert.deepEqual(state.cashMovements, beforeCash); assert.deepEqual(state.supplierPayments, beforeSupplier);
});

test('Detaling iç bölüm payı belge teyidinden sonra bekleyen listeden çıkar, gelir/cari/kasa yazılmaz', () => {
  const state = fixture(), result = InvoiceFundingCore.addBatch(state, batchFields(), { id: 'batch-close-syn' });
  const department = result.batch.rows.find(row => row.sourceType === 'department_pending');
  InvoiceFundingCore.confirmDepartment(state, result.batch.id, department.id, { reference: 'DET-IC-MUTABAKAT-SYN', date: '2026-12-31', actor: 'sentetik' });
  const summary = InvoiceFundingCore.summary(state, 'invoice-92327');
  assert.equal(summary.pendingCents, 0); assert.equal(summary.departmentClosedCents, 500000);
  assert.equal(state.cashMovements.length, 0); assert.equal(state.supplierPayments.length, 0); assert.equal(state.payments.length, 3);
  assert.throws(() => InvoiceFundingCore.confirmDepartment(state, result.batch.id, department.id, { reference: 'SECOND', date: '2026-12-31', actor: 'sentetik' }), /daha önce kapatılmış/);
});

test('kısmi dağıtım kalan tutarı açık gösterir; aşan, yinelenen ve bozuk dağılım state değiştirmeden reddedilir', () => {
  const state = fixture(), partial = batchFields(); partial.totalAmount = '65000.00'; partial.allocations = [{ sourceType: 'customer_payment', paymentId: 'receipt-a', amount: '20000.00' }];
  const result = InvoiceFundingCore.addBatch(state, partial, { id: 'partial-batch' }); assert.equal(result.batch.unallocatedCents, 4500000);
  const before = structuredClone(state), over = batchFields(); over.reference = 'OVER-SYN'; over.requestKey = 'OVER-SYN'; over.totalAmount = '1000.00';
  assert.throws(() => InvoiceFundingCore.addBatch(state, over), /aşamaz/); assert.deepEqual(state, before);
  assert.throws(() => InvoiceFundingCore.addBatch(state, { ...partial, reference: 'INVALID-DUP', requestKey: 'INVALID-DUP', allocations: [{ sourceType: 'customer_payment', paymentId: 'receipt-b', amount: '100.00' }, { sourceType: 'customer_payment', paymentId: 'receipt-b', amount: '100.00' }] }), /iki kez/);
  assert.deepEqual(state, before);
});

test('tek işlem anahtarı ve referansı idempotenttir; ters kayıt kaynak ödeme ve tahsilatları silmeden grubu kapatır', () => {
  const state = fixture(), fields = batchFields(), first = InvoiceFundingCore.addBatch(state, fields, { id: 'batch-reverse-syn' });
  assert.equal(InvoiceFundingCore.addBatch(state, fields).duplicate, true);
  assert.throws(() => InvoiceFundingCore.addBatch(state, { ...fields, totalAmount: '65000.01' }), /daha önce kullanılmış/);
  const payments = structuredClone(state.payments), closed = InvoiceFundingCore.reverseBatch(state, first.batch.id, 'Sentetik mutabakat düzeltmesi', { actor: 'sentetik' });
  assert.equal(closed.status, 'reversed'); assert.deepEqual(state.payments, payments); assert.equal(state.supplierPayments.length, 0); assert.equal(state.cashMovements.length, 0);
  assert.throws(() => InvoiceFundingCore.reverseBatch(state, first.batch.id, 'İkinci ters kayıt'), /bulunamadı/);
});
