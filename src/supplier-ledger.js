(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SupplierLedger = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function cents(value, label = 'Tutar') {
    const amount = Number(value ?? 0);
    const rounded = Math.round((amount + Number.EPSILON) * 100);
    if (!Number.isFinite(amount) || Math.abs(amount * 100 - rounded) > 0.00001) {
      throw Error(`${label}: tutarı kuruş hassasiyetinde girin.`);
    }
    return rounded;
  }

  function roundingAdjustmentCents(value) {
    const amount = value === '' || value == null ? 0 : Number(value);
    const rounded = Math.round((amount + Number.EPSILON) * 100);
    if (!Number.isFinite(amount) || Math.abs(amount * 100 - rounded) > 0.00001 || Math.abs(rounded) > 1) {
      throw Error('Yuvarlama farkı -₺0,01 ile +₺0,01 arasında olmalı.');
    }
    return rounded;
  }

  function paymentCreditCents(payment) {
    return cents(payment?.amount, 'Fiili ödeme') + roundingAdjustmentCents(payment?.roundingAdjustment ?? 0);
  }

  function paymentCredit(payment) {
    return paymentCreditCents(payment) / 100;
  }

  function totalPaymentCredits(payments) {
    return (payments || []).reduce((sum, payment) => sum + paymentCreditCents(payment), 0) / 100;
  }

  return { cents, roundingAdjustmentCents, paymentCreditCents, paymentCredit, totalPaymentCredits };
});
