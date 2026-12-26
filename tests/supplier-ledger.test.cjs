const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../src/supplier-ledger.js');

test('yuvarlama farkı yalnızca artı veya eksi bir kuruş olabilir', () => {
  assert.equal(ledger.roundingAdjustmentCents('0'), 0);
  assert.equal(ledger.roundingAdjustmentCents('0.01'), 1);
  assert.equal(ledger.roundingAdjustmentCents('-0.01'), -1);
  assert.throws(() => ledger.roundingAdjustmentCents('0.02'), /Yuvarlama farkı/);
  assert.throws(() => ledger.roundingAdjustmentCents('0.005'), /Yuvarlama farkı/);
});

test('tedarikçi cari fiili ödemeyle kuruş düzeltmesini ayrı toplar', () => {
  const payment = { amount: 10163.76, roundingAdjustment: 0.01 };
  assert.equal(ledger.paymentCreditCents(payment), 1016377);
  assert.equal(ledger.totalPaymentCredits([payment]), 10163.77);
  assert.equal(Math.round((10163.77 - ledger.totalPaymentCredits([payment])) * 100), 0);
});

test('eski ödeme kayıtlarında yuvarlama alanı yoksa cari toplam değişmez', () => {
  assert.equal(ledger.paymentCredit({ amount: 118017.58 }), 118017.58);
});
