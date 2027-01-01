const test = require('node:test');
const assert = require('node:assert/strict');
const CashTransferCore = require('../src/cash-transfer-core.js');

function fixture() {
  return { cashAccounts: [
    { id: 'eray-company-cash', name: 'Eray şirket kasası · sentetik', kind: 'Kasa', openingBalance: 12000, active: true },
    { id: 'huseyin-company-bank', name: 'Hüseyin şirket bankası · sentetik', kind: 'Banka', openingBalance: 2000, active: true },
    { id: 'inactive-bank', name: 'Kapalı hesap · sentetik', kind: 'Banka', openingBalance: 10000, active: false }
  ], cashMovements: [], reversals: [] };
}

test('şirket hesapları arası devir iki eş hareket üretir, toplam bakiyeyi ve diğer finansları değiştirmez', () => {
  const state = fixture(), beforeTotal = state.cashAccounts.reduce((sum, row) => sum + CashTransferCore.balanceCents(state, row.id), 0);
  const result = CashTransferCore.record(state, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '5000.00', reference: 'VIRMAN-SYN-1', requestKey: 'transfer-syn-1', note: 'Bölümler arası şirket fonu' }, { id: 'transfer-syn-1', actor: 'Test' });
  assert.equal(result.transfer.amountCents, 500000); assert.equal(state.cashMovements.length, 2);
  const sourceRow=state.cashMovements.find(row=>row.transferSide==='source'),destinationRow=state.cashMovements.find(row=>row.transferSide==='destination');
  assert.equal(sourceRow.toAccountId,'huseyin-company-bank'); assert.equal(destinationRow.fromAccountId,'eray-company-cash');
  assert.equal(destinationRow.toAccountId,undefined,'destination row stores the opposite endpoint as fromAccountId');
  assert.equal(CashTransferCore.balanceCents(state, 'eray-company-cash'), 700000);
  assert.equal(CashTransferCore.balanceCents(state, 'huseyin-company-bank'), 700000);
  assert.equal(state.cashAccounts.reduce((sum, row) => sum + CashTransferCore.balanceCents(state, row.id), 0), beforeTotal);
  assert.equal(CashTransferCore.list(state).length, 1); assert.doesNotThrow(() => CashTransferCore.validateState(state));
  assert.equal(CashTransferCore.record(state, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '5000.00', reference: 'VIRMAN-SYN-1', requestKey: 'transfer-syn-1', note: 'Bölümler arası şirket fonu' }).duplicate, true);
  assert.equal(state.cashMovements.length, 2, 'aynı isteğin tekrarı ikinci çift hareket üretmez');
});

test('devir aynı/pasif hesap, yetersiz bakiye, hatalı kuruş/tarih ve yinelenen referansta atomik reddedilir', () => {
  const state = fixture(), base = structuredClone(state), invalid = [
    [{ fromAccountId: 'eray-company-cash', toAccountId: 'eray-company-cash', date: '2026-12-31', amount: '1', reference: 'R1', requestKey: 'K1' }, /farklı/],
    [{ fromAccountId: 'inactive-bank', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '1', reference: 'R2', requestKey: 'K2' }, /aktif/],
    [{ fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '12000.01', reference: 'R3', requestKey: 'K3' }, /yetersiz/],
    [{ fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-02-30', amount: '1', reference: 'R4', requestKey: 'K4' }, /tarihi/],
    [{ fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2099-01-01', amount: '1', reference: 'R5', requestKey: 'K5' }, /gelecekte olamaz/],
    [{ fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '0', reference: 'R6', requestKey: 'K6' }, /sıfırdan büyük/]
  ];
  for (const [fields, error] of invalid) { assert.throws(() => CashTransferCore.record(state, fields), error); assert.deepEqual(state, base); }
  CashTransferCore.record(state, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '100.00', reference: 'DUP-SYN', requestKey: 'DUP-SYN-1' });
  assert.throws(() => CashTransferCore.record(state, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '100.00', reference: 'dup-syn', requestKey: 'DUP-SYN-2' }), /daha önce kullanılmış/);
});

test('devir geri alımı denetlenebilir karşı çift üretir ve ikinci kez uygulanmaz', () => {
  const state = fixture(), transfer = CashTransferCore.record(state, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '5000.00', reference: 'REV-SYN', requestKey: 'REV-SYN-1' }, { id: 'rev-transfer' }).transfer;
  CashTransferCore.reverse(state, transfer.id, { date: '2026-12-31', reason: 'Sentetik düzeltme', requestKey: 'REV-SYN-UNDO-1' }, { actor: 'Test' });
  assert.equal(CashTransferCore.balanceCents(state, 'eray-company-cash'), 1200000);
  assert.equal(CashTransferCore.balanceCents(state, 'huseyin-company-bank'), 200000);
  assert.equal(state.cashMovements.length, 4); assert.equal(CashTransferCore.list(state)[0].status, 'reversed');
  assert.equal(CashTransferCore.reverse(state, transfer.id, { date: '2026-12-31', reason: 'Sentetik düzeltme', requestKey: 'REV-SYN-UNDO-1' }).duplicate, true);
  assert.equal(state.cashMovements.length, 4); assert.doesNotThrow(() => CashTransferCore.validateState(state));
});

test('devir geri alımı hedef hesapta kalan tutar yoksa reddedilir ve hareket eklemez', () => {
  const state = fixture(), transfer = CashTransferCore.record(state, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2026-12-31', amount: '5000.00', reference: 'LOW-SYN', requestKey: 'LOW-SYN-1' }, { id: 'low-transfer' }).transfer;
  state.cashMovements.push({ id: 'spend-syn', accountId: 'huseyin-company-bank', date: '2026-12-31', direction: 'out', amount: 3000, sourceType: 'synthetic_spend' });
  const before = structuredClone(state); assert.throws(() => CashTransferCore.reverse(state, transfer.id, { date: '2026-12-31', reason: 'Düzeltme', requestKey: 'LOW-UNDO-1' }), /bakiyesi/); assert.deepEqual(state, before);
});
