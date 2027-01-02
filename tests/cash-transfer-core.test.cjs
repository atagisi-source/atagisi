const test = require('node:test');
const assert = require('node:assert/strict');
const CashTransferCore = require('../src/cash-transfer-core.js');
const DepartmentLedgerCore = require('../src/department-ledger-core.js');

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

function departmentDebtFixture() {
  const state = fixture();
  const created = DepartmentLedgerCore.create(state, { fromDepartment: 'Akü', toDepartment: 'Detailing', amount: '5000.00', transactionDate: '', sourceReference: 'SYN-DEPT-DEBT-5000', requestKey: 'SYN-DEPT-DEBT-ONCE', note: 'Yalnız sentetik borç' }, { id: 'dept-debt-syn', actor: 'admin-syn', at: '2027-01-02T10:00:00.000Z' });
  return { state, entry: created.entry };
}

test('bölüm borcunu kasadan öde tek atomik transfer çifti ve mahsup üretir; kısmi ödeme kalan borcu doğru azaltır', () => {
  const { state, entry } = departmentDebtFixture(), beforeTotal = state.cashAccounts.reduce((sum, account) => sum + CashTransferCore.balanceCents(state, account.id), 0);
  const fields = { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2027-01-03', amount: '2000.00', reference: 'SYN-DEPT-PAY-2000', requestKey: 'SYN-DEPT-PAY-2000-ONCE', note: 'İlk kısmi ödeme' };
  const paid = DepartmentLedgerCore.payAndSettle(state, entry.id, fields, { id: 'dept-pay-2000-syn', actor: 'admin-syn', at: '2027-01-03T12:00:00.000Z', today: '2027-01-03' });
  assert.equal(paid.duplicate, false); assert.equal(paid.settlement.paymentMode, 'department_cash_payment');
  assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(state)[0]), 300000);
  assert.equal(state.cashMovements.length, 2); assert.equal(state.cashMovements.filter(row => row.transferSide === 'source' && row.direction === 'out').length, 1); assert.equal(state.cashMovements.filter(row => row.transferSide === 'destination' && row.direction === 'in').length, 1);
  assert.equal(CashTransferCore.balanceCents(state, 'eray-company-cash'), 1000000); assert.equal(CashTransferCore.balanceCents(state, 'huseyin-company-bank'), 400000);
  assert.equal(state.cashAccounts.reduce((sum, account) => sum + CashTransferCore.balanceCents(state, account.id), 0), beforeTotal, 'a tracked company-to-company payment moves cash between accounts without changing consolidated cash');
  assert.equal(DepartmentLedgerCore.payAndSettle(state, entry.id, fields, { id: 'ignored-second-pay', actor: 'admin-syn', at: '2027-01-03T12:01:00.000Z', today: '2027-01-03' }).duplicate, true);
  assert.equal(state.cashMovements.length, 2, 'retry does not create a second transfer or ledger settlement');
  const last = DepartmentLedgerCore.payAndSettle(state, entry.id, { ...fields, amount: '3000.00', reference: 'SYN-DEPT-PAY-3000', requestKey: 'SYN-DEPT-PAY-3000-ONCE', note: 'Kapanış ödemesi' }, { id: 'dept-pay-3000-syn', actor: 'admin-syn', at: '2027-01-04T12:00:00.000Z', today: '2027-01-04' });
  assert.equal(last.duplicate, false); assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(state)[0]), 0); assert.equal(state.cashMovements.length, 4);
  assert.equal(state.sales?.length || 0, 0); assert.equal(state.payments?.length || 0, 0); assert.equal(state.supplierPayments?.length || 0, 0); assert.equal(state.expenses?.length || 0, 0);
  assert.doesNotThrow(() => { CashTransferCore.validateState(state); DepartmentLedgerCore.validateState(state); });
});

test('kasadan bölüm borcu ödemesi yalnız aktif farklı şirket hesapları ve kalan tutarla kabul edilir; başarısız deneme atomik kalır', () => {
  const { state, entry } = departmentDebtFixture(); state.cashAccounts[0].openingBalance=50; const base = structuredClone(state), baseFields = { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2027-01-03', amount: '100.00', reference: 'SYN-DEPT-VALID', requestKey: 'SYN-DEPT-VALID-ONCE' };
  const invalid = [
    [{ ...baseFields, fromAccountId: 'eray-company-cash', toAccountId: 'eray-company-cash' }, /farklı/],
    [{ ...baseFields, fromAccountId: 'inactive-bank' }, /aktif/],
    [{ ...baseFields, amount: '5000.01' }, /kalan bakiyesini aşamaz/],
    [{ ...baseFields, amount: '100.00' }, /yetersiz/],
    [{ ...baseFields, date: '2027-02-30' }, /tarihi/],
    [{ ...baseFields, date: '2027-01-04' }, /gelecekte olamaz/],
    [{ ...baseFields, amount: '0.00' }, /sıfırdan büyük/]
  ];
  for (const [fields, error] of invalid) { assert.throws(() => DepartmentLedgerCore.payAndSettle(state, entry.id, fields, { today: '2027-01-03' }), error); assert.deepEqual(state, base); }
});

test('kasadan ödenen bölüm borcu ve iki hesap hareketi tek geri almada birlikte ters kayıt olur', () => {
  const { state, entry } = departmentDebtFixture(), fields = { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2027-01-03', amount: '5000.00', reference: 'SYN-DEPT-REV-PAY', requestKey: 'SYN-DEPT-REV-PAY-ONCE' };
  const paid = DepartmentLedgerCore.payAndSettle(state, entry.id, fields, { id: 'dept-pay-full-syn', actor: 'admin-syn', at: '2027-01-03T12:00:00.000Z', today: '2027-01-03' });
  assert.throws(() => DepartmentLedgerCore.reverseSettlement(state, entry.id, paid.settlement.id, 'Tek başına geri alma'), /birlikte geri alınmalı/);
  const undoFields = { date: '2027-01-04', reason: 'Sentetik çift hareket düzeltmesi', requestKey: 'SYN-DEPT-REV-PAY-UNDO' };
  const reversed = DepartmentLedgerCore.reversePaidSettlement(state, entry.id, paid.settlement.id, undoFields, { actor: 'admin-syn', at: '2027-01-04T13:00:00.000Z', today: '2027-01-04' });
  assert.equal(reversed.duplicate, false); assert.equal(reversed.settlement.status, 'reversed'); assert.equal(reversed.transfer.status, 'reversed');
  assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(state)[0]), 500000);
  assert.equal(CashTransferCore.balanceCents(state, 'eray-company-cash'), 1200000); assert.equal(CashTransferCore.balanceCents(state, 'huseyin-company-bank'), 200000); assert.equal(state.cashMovements.length, 4);
  assert.equal(DepartmentLedgerCore.reversePaidSettlement(state, entry.id, paid.settlement.id, undoFields, { actor: 'admin-syn', at: '2027-01-04T13:01:00.000Z', today: '2027-01-04' }).duplicate, true);
  assert.equal(state.cashMovements.length, 4, 'an idempotent reverse retry does not append another pair');
  assert.doesNotThrow(() => { CashTransferCore.validateState(state); DepartmentLedgerCore.validateState(state); });
});

test('bölüm cari raporu kasa ödemesi, nakitsiz mahsup ve ters kaydı dönem sonu bakiyesinden ayrı gösterir', () => {
  const { state, entry } = departmentDebtFixture();
  DepartmentLedgerCore.payAndSettle(state, entry.id, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2027-01-03', amount: '2000.00', reference: 'SYN-REPORT-CASH-2K', requestKey: 'SYN-REPORT-CASH-2K-ONCE' }, { id: 'report-pay-syn', actor: 'admin-syn', at: '2027-01-03T12:00:00.000Z', today: '2027-01-03' });
  DepartmentLedgerCore.settle(state, entry.id, { kind: 'offset', amount: '3000.00', transactionDate: '2027-01-04', sourceReference: 'SYN-REPORT-OFFSET-3K', requestKey: 'SYN-REPORT-OFFSET-3K-ONCE', note: 'Nakit yok' }, { id: 'report-offset-syn', actor: 'admin-syn', at: '2027-01-04T12:00:00.000Z' });
  let report = DepartmentLedgerCore.report(state, { from: '2027-01-01', to: '2027-01-03' });
  assert.equal(report.totals.newDebtCents, 500000); assert.equal(report.totals.cashPaidCents, 200000); assert.equal(report.totals.offsetCents, 0); assert.equal(report.totals.openCents, 300000); assert.equal(report.asOfDate, '2027-01-03');
  report = DepartmentLedgerCore.report(state, { from: '2027-01-04', to: '2027-01-04' });
  assert.equal(report.totals.openingCents, 300000); assert.equal(report.totals.newDebtCents, 0); assert.equal(report.totals.cashPaidCents, 0); assert.equal(report.totals.offsetCents, 300000); assert.equal(report.totals.openCents, 0);
  const reversal = DepartmentLedgerCore.reversePaidSettlement(state, entry.id, DepartmentLedgerCore.rows(state)[0].settlements[0].id, { date: '2027-01-05', reason: 'Raporda dönem örneği', requestKey: 'SYN-REPORT-UNDO' }, { actor: 'admin-syn', at: '2027-01-05T12:00:00.000Z', today: '2027-01-05' });
  assert.equal(reversal.duplicate, false);
  report = DepartmentLedgerCore.report(state, { from: '2027-01-05', to: '2027-01-05' });
  assert.equal(report.totals.openingCents, 0); assert.equal(report.totals.cashReversedCents, 200000); assert.equal(report.totals.openCents, 200000);
  assert.equal(report.totals.cashPaidCents, 0); assert.equal(report.totals.offsetCents, 0);
  const unknown = DepartmentLedgerCore.report(state, { to: '2027-01-05' });
  assert.equal(unknown.totals.unknownDateCount, 1, 'missing actual debt date is disclosed while period bookkeeping uses recordedAt');
  assert.throws(() => DepartmentLedgerCore.report(state, { from: '2027-02-01', to: '2027-01-01' }), /ters olamaz/);
});

test('Aralık sonundaki 5.000 TL bölüm borcu Ocak raporuna devreder; 2.000 TL ödeme ve kalan 3.000 TL kuruş bazında mutabık', () => {
  const state = fixture();
  const { entry } = DepartmentLedgerCore.create(state, { fromDepartment: 'Akü', toDepartment: 'Detailing', amount: '5000.00', transactionDate: '2026-12-31', sourceReference: 'SYN-YEAR-CARRY-5K', requestKey: 'SYN-YEAR-CARRY-5K-ONCE' }, { id: 'year-carry-5k-syn', actor: 'admin-syn', at: '2026-12-31T20:00:00.000Z' });
  const december = DepartmentLedgerCore.report(state, { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(december.totals.openingCents, 0); assert.equal(december.totals.newDebtCents, 500000); assert.equal(december.totals.openCents, 500000);
  DepartmentLedgerCore.payAndSettle(state, entry.id, { fromAccountId: 'eray-company-cash', toAccountId: 'huseyin-company-bank', date: '2027-01-02', amount: '2000.00', reference: 'SYN-YEAR-CARRY-PAY-2K', requestKey: 'SYN-YEAR-CARRY-PAY-2K-ONCE' }, { id: 'year-carry-pay-2k-syn', actor: 'admin-syn', at: '2027-01-02T12:00:00.000Z', today: '2027-01-02' });
  const january = DepartmentLedgerCore.report(state, { from: '2027-01-01', to: '2027-01-31' });
  assert.equal(january.totals.openingCents, 500000); assert.equal(january.totals.newDebtCents, 0); assert.equal(january.totals.cashPaidCents, 200000); assert.equal(january.totals.offsetCents, 0); assert.equal(january.totals.openCents, 300000);
  assert.equal(january.totals.openingCents + january.totals.newDebtCents - january.totals.cashPaidCents - january.totals.offsetCents + january.totals.cashReversedCents + january.totals.offsetReversedCents - january.totals.reversedDebtCents, january.totals.openCents, 'opening + period movements reconcile to as-of open debt');
});
