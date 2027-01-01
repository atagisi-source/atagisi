const test = require('node:test');
const assert = require('node:assert/strict');
const CashLedgerCore = require('../src/cash-ledger-core.js');

test('hesap ekstresi filtre öncesindeki hareketleri devir bakiyesine katar ve eşit günleri sabit sıralar', () => {
  const account = { id: 'bank', openingBalance: 1000 };
  const rows = [
    { id: 'b', accountId: 'bank', date: '2026-12-10', createdAt: '2026-12-10T10:00:00Z', direction: 'out', amount: 30, sourceType: 'cash_transfer' },
    { id: 'a', accountId: 'bank', date: '2026-12-10', createdAt: '2026-12-10T09:00:00Z', direction: 'in', amount: 50, sourceType: 'cash_transfer' },
    { id: 'prior', accountId: 'bank', date: '2026-12-01', direction: 'in', amount: 200 },
    { id: 'late', accountId: 'bank', date: '2026-12-20', direction: 'out', amount: 10 },
    { id: 'other', accountId: 'cash', date: '2026-12-15', direction: 'out', amount: 999 }
  ];
  const result = CashLedgerCore.statement(account, rows, { from: '2026-12-10', to: '2026-12-10' });
  assert.equal(result.openingCents, 120000);
  assert.deepEqual(result.rows.map(row => row.id), ['a', 'b']);
  assert.deepEqual(result.rows.map(row => row.runningBalanceCents), [125000, 122000]);
  assert.equal(result.inflowCents, 5000);
  assert.equal(result.outflowCents, 3000);
  assert.equal(result.closingCents, 122000);
});

test('nakit takvimi fiilî, planlı, geçmiş vade ve vadesiz kalemleri ayırır; iç devir dış akışa girmez', () => {
  const result = CashLedgerCore.calendar({
    month: '2027-01', today: '2027-01-10', currentBalance: 1040,
    movements: [
      { id: 'cash-in', date: '2027-01-15', direction: 'in', amount: 40, sourceType: 'payment' },
      { id: 'transfer-out', date: '2027-01-15', direction: 'out', amount: 500, sourceType: 'cash_transfer' },
      { id: 'transfer-in', date: '2027-01-15', direction: 'in', amount: 500, sourceType: 'cash_transfer' }
    ],
    planned: [
      { id: 'customer', dueDate: '2027-01-15', direction: 'in', amountCents: 12000 },
      { id: 'card', dueDate: '2027-01-15', direction: 'out', amountCents: 25000 },
      { id: 'overdue', dueDate: '2027-01-05', direction: 'out', amountCents: 3000 },
      { id: 'unknown', dueDate: '', direction: 'out', amountCents: 7000 }
    ]
  });
  const day = result.days.find(row => row.date === '2027-01-15');
  assert.equal(day.actualInCents, 4000);
  assert.equal(day.actualOutCents, 0);
  assert.equal(day.plannedInCents, 12000);
  assert.equal(day.plannedOutCents, 25000);
  assert.equal(day.projectedCents, 91000);
  assert.deepEqual(result.overdue.map(row => row.id), ['overdue']);
  assert.deepEqual(result.undated.map(row => row.id), ['unknown']);
});

test('fiilî kasa çıkışları kaynak türüne ayrılır, transfer ve geri alınmış tahsilat ikinci ödeme olmaz', () => {
  const result = CashLedgerCore.outflowBreakdown([
    { sourceType: 'supplier_payment', direction: 'out', amount: 100 },
    { sourceType: 'personal_payment', direction: 'out', amount: 40 },
    { sourceType: 'company_card_payment', direction: 'out', amount: 60 },
    { sourceType: 'expense_payment', direction: 'out', amount: 30 },
    { sourceType: 'asset_payment', direction: 'out', amount: 20 },
    { sourceType: 'cash_transfer', direction: 'out', amount: 900 },
    { sourceType: 'payment', category: 'Müşteriye iade', direction: 'out', amount: 15 },
    { sourceType: 'supplier_credit_receipt_reversal', category: 'Tedarikçi tahsilatı ters kaydı', direction: 'out', amount: 25 },
    { sourceType: 'payment_reversal', direction: 'in', amount: 10 },
    { sourceType: 'customer_payment', direction: 'in', amount: 500 }
  ]);
  assert.deepEqual(result, { supplier: 10000, partner: 4000, card: 6000, expense: 3000, asset: 2000, refundOut: 1500, reversalOut: 2500, other: 0, reversalIn: 1000 });
});

test('geçersiz ekstre aralığı ve takvim tarihi kabul edilmez', () => {
  assert.throws(() => CashLedgerCore.statement({ id: 'bank' }, [], { from: '2027-02-02', to: '2027-02-01' }), /geçersiz/);
  assert.throws(() => CashLedgerCore.calendar({ month: '2027-13', today: '2027-01-01' }), /geçersiz/);
});
