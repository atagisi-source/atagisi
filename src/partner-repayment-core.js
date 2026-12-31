(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PartnerRepaymentCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const round = value => Math.round(Number(value) || 0);
  const cents = (value, label = 'Tutar') => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) {
      throw new Error(`${label} kuruş hassasiyetinde ve sıfırdan büyük olmalı.`);
    }
    return Math.round(amount * 100);
  };
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  const activePlan = plan => plan && plan.status !== 'reversed';

  function fundingFor(state, fundingId) {
    return (state.purchaseInvoiceFunding || []).find(row => row.id === String(fundingId || '') && row.sourceType === 'personal_funding' && row.status !== 'reversed') || null;
  }
  function accountFor(state, partnerId) {
    return (state.partnerAccounts || []).find(row => row.id === String(partnerId || '')) || null;
  }
  function plansFor(state, partnerId) {
    return (state.partnerAccounts || []).filter(account => !partnerId || account.id === partnerId)
      .flatMap(account => (account.repaymentPlans || []).map(plan => ({ ...plan, partnerId: account.id })));
  }
  function paidCents(state, planId, installmentId) {
    return round((state.partnerPayments || []).filter(payment => payment.repaymentPlanId === planId && payment.status !== 'reversed')
      .reduce((sum, payment) => sum + (payment.planAllocations || []).filter(allocation => allocation.installmentId === installmentId)
        .reduce((value, allocation) => value + round(allocation.amountCents), 0), 0));
  }
  function installmentRemainingCents(state, plan, installment) {
    return Math.max(0, round(installment.amountCents) - paidCents(state, plan.id, installment.id));
  }
  function summary(state, plan) {
    const paid = (plan.installments || []).reduce((sum, row) => sum + paidCents(state, plan.id, row.id), 0);
    const remaining = Math.max(0, round(plan.amountCents) - paid);
    const outstanding = (plan.installments || []).filter(row => installmentRemainingCents(state, plan, row) > 0);
    return { totalCents: round(plan.amountCents), paidCents: paid, remainingCents: remaining,
      undatedCount: outstanding.filter(row => !row.dueDate).length,
      undatedCents: outstanding.filter(row => !row.dueDate).reduce((sum, row) => sum + installmentRemainingCents(state, plan, row), 0),
      overdueCents: outstanding.filter(row => row.dueDate && row.dueDate < new Date().toISOString().slice(0, 10)).reduce((sum, row) => sum + installmentRemainingCents(state, plan, row), 0) };
  }
  function makeSchedule(totalCents, count, dueDates = [], makeId = (kind, index) => `${kind}_${Date.now()}_${index}`) {
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || !Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > 36) throw new Error('Taksit tutarı veya sayısı geçersiz.');
    if (!Array.isArray(dueDates) || dueDates.length !== Number(count)) throw new Error('Her taksit için bir vade veya “vade bilgisi bekleniyor” seçeneği gerekli.');
    const base = Math.floor(totalCents / Number(count)), remainder = totalCents % Number(count);
    return Array.from({ length: Number(count) }, (_, index) => {
      const dueDate = String(dueDates[index] || '').trim() || null;
      if (dueDate && !validDate(dueDate)) throw new Error('Taksit vadesi geçerli bir tarih olmalı veya boş bırakılmalı.');
      return { id: makeId('partner_installment', index + 1), number: index + 1, dueDate, amountCents: base + (index < remainder ? 1 : 0) };
    });
  }
  function createPlan(state, fundingId, count, dueDates, options = {}) {
    const funding = fundingFor(state, fundingId);
    if (!funding) throw new Error('Aktif kişisel finansman kaydı bulunamadı.');
    const account = accountFor(state, funding.partnerId);
    if (!account) throw new Error('Finansman kaydının kişi carisi bulunamadı.');
    account.repaymentPlans ||= [];
    if (account.repaymentPlans.some(plan => plan.fundingId === funding.id && activePlan(plan))) throw new Error('Bu finansman kaydına zaten aktif bir geri ödeme planı bağlı.');
    const amountCents = round(funding.amountCents);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || round(Number(funding.amount || 0) * 100) !== amountCents) throw new Error('Finansman tutarı kuruş bazında doğrulanamadı.');
    const dueDatesForPlan = dueDates || [];
    const installments = makeSchedule(amountCents, Number(count), dueDatesForPlan, options.makeId);
    if (installments.some(row => row.dueDate && row.dueDate < funding.date)) throw new Error('Geri ödeme vadesi finansman tarihinden önce olamaz.');
    const plan = { id: options.id || `partner_plan_${Date.now()}`, fundingId: funding.id, partnerId: funding.partnerId,
      sourceDate: funding.date, amountCents, installmentCount: installments.length, status: 'active', installments,
      requestKey: String(options.requestKey || '').trim(), createdAt: options.at || new Date().toISOString(), history: [] };
    account.repaymentPlans.push(plan);
    return plan;
  }
  function updateDueDates(state, planId, dueDates) {
    const match = plansFor(state).find(row => row.id === planId && activePlan(row));
    if (!match) throw new Error('Aktif kişi geri ödeme planı bulunamadı.');
    const account = accountFor(state, match.partnerId), plan = account.repaymentPlans.find(row => row.id === planId);
    if (!Array.isArray(dueDates) || dueDates.length !== plan.installments.length) throw new Error('Taksit vade listesi değişmedi.');
    plan.installments.forEach((installment, index) => {
      const value = String(dueDates[index] || '').trim() || null;
      if (value && (!validDate(value) || value < plan.sourceDate)) throw new Error('Taksit vadesi finansman tarihinden sonra geçerli bir tarih olmalı.');
      if (value !== installment.dueDate && paidCents(state, plan.id, installment.id) > 0) throw new Error('Ödeme yapılmış taksidin vadesi değiştirilemez.');
      installment.dueDate = value;
    });
    plan.updatedAt = new Date().toISOString();
    return plan;
  }
  function recordRepayment(state, planId, fields, options = {}) {
    const match = plansFor(state).find(row => row.id === planId && activePlan(row));
    if (!match) throw new Error('Aktif kişi geri ödeme planı bulunamadı.');
    const account = accountFor(state, match.partnerId), plan = account.repaymentPlans.find(row => row.id === planId);
    const requestKey = String(fields.requestKey || '').trim();
    if (!requestKey) throw new Error('Tekil ödeme anahtarı gerekli.');
    const prior = (state.partnerPayments || []).find(payment => payment.requestKey === requestKey);
    if (prior) {
      const same = prior.repaymentPlanId === plan.id && prior.accountId === fields.accountId && prior.date === fields.date &&
        round(Number(prior.amount) * 100) === cents(fields.amount, 'Ödeme tutarı') &&
        (prior.planAllocations || []).length === (fields.allocations || []).length &&
        (prior.planAllocations || []).every((row, index) => row.installmentId === fields.allocations[index]?.installmentId && row.amountCents === fields.allocations[index]?.amountCents);
      if (!same) throw new Error('Bu tekil ödeme anahtarı başka bir işlemde kullanılmış.');
      return { payment: prior, duplicate: true };
    }
    const amountCents = cents(fields.amount, 'Ödeme tutarı');
    const date = String(fields.date || '');
    if (!validDate(date) || date < plan.sourceDate) throw new Error('Fiilî geri ödeme tarihi geçerli olmalı ve finansmandan önce olamaz.');
    const cashAccount = (state.cashAccounts || []).find(row => row.id === String(fields.accountId || '') && row.active !== false);
    if (!cashAccount) throw new Error('Aktif bir kasa veya banka hesabı seçin.');
    const allocationRows = Array.isArray(fields.allocations) ? fields.allocations : [];
    if (!allocationRows.length) throw new Error('Ödeme en az bir takside bağlanmalı.');
    const seen = new Set(); let allocatedCents = 0;
    const allocations = allocationRows.map(row => {
      const installment = plan.installments.find(item => item.id === String(row.installmentId || ''));
      const rowCents = Number(row.amountCents);
      if (!installment || seen.has(installment.id) || !Number.isSafeInteger(rowCents) || rowCents <= 0) throw new Error('Taksit dağılımı geçersiz veya yineleniyor.');
      seen.add(installment.id);
      const remaining = installmentRemainingCents(state, plan, installment);
      if (rowCents > remaining) throw new Error('Ödeme taksidin kalan tutarını aşamaz.');
      allocatedCents += rowCents;
      return { installmentId: installment.id, amountCents: rowCents };
    });
    if (allocatedCents !== amountCents) throw new Error('Taksit dağılımı gerçek ödeme tutarına eşit olmalı.');
    const payment = { id: options.id || `personal_payment_${Date.now()}`, partnerId: plan.partnerId, date, amount: amountCents / 100,
      accountId: cashAccount.id, note: String(fields.note || '').trim().slice(0, 250), requestKey, repaymentPlanId: plan.id,
      planAllocations: allocations, status: 'active' };
    state.partnerPayments ||= [];
    state.partnerPayments.push(payment);
    return { payment, duplicate: false };
  }
  function reversePlan(state, planId, reason, options = {}) {
    const match = plansFor(state).find(row => row.id === planId && activePlan(row));
    if (!match) throw new Error('Aktif geri ödeme planı bulunamadı.');
    if (!String(reason || '').trim()) throw new Error('Planı geri alma gerekçesi gerekli.');
    if ((state.partnerPayments || []).some(payment => payment.repaymentPlanId === planId && payment.status !== 'reversed')) throw new Error('Fiilî geri ödeme bağlantısı olan plan geri alınamaz; önce ödeme kayıtlarını uzlaştırın.');
    const account = accountFor(state, match.partnerId), plan = account.repaymentPlans.find(row => row.id === planId);
    plan.status = 'reversed'; plan.reversalReason = String(reason).trim().slice(0, 250); plan.reversedAt = options.at || new Date().toISOString();
    return plan;
  }
  function validateState(state) {
    const accounts = state.partnerAccounts || [], plans = plansFor(state), planIds = new Set(), fundingIds = new Set(), installmentIds = new Set();
    if (accounts.some(account => account.repaymentPlans != null && !Array.isArray(account.repaymentPlans))) throw new Error('Kişi geri ödeme planları liste olmalı.');
    for (const plan of plans) {
      if (!plan.id || planIds.has(String(plan.id))) throw new Error('Kişi geri ödeme planı kimliği boş veya yineleniyor.');
      planIds.add(String(plan.id));
      if (plan.status !== 'active' && plan.status !== 'reversed') throw new Error('Kişi geri ödeme planı durumu geçersiz.');
      const funding = (state.purchaseInvoiceFunding || []).find(row => row.id === plan.fundingId && row.sourceType === 'personal_funding');
      if (!funding || funding.partnerId !== plan.partnerId || round(plan.amountCents) <= 0 || round(plan.amountCents) !== round(funding.amountCents) || round(Number(funding.amount || 0) * 100) !== round(funding.amountCents)) throw new Error('Geri ödeme planı aynı kişiye ait finansman tutarına bağlı olmalı.');
      if (plan.status === 'active' && funding.status === 'reversed') throw new Error('Ters alınmış kişisel finansmana aktif geri ödeme planı bağlı olamaz.');
      if (plan.status === 'active') {
        if (fundingIds.has(String(plan.fundingId))) throw new Error('Bir finansman kaydına yalnız bir aktif geri ödeme planı bağlanabilir.');
        fundingIds.add(String(plan.fundingId));
      }
      if (!validDate(plan.sourceDate) || plan.sourceDate !== funding.date) throw new Error('Geri ödeme planının kaynak tarihi finansman kaydıyla uyuşmalı.');
      if (!Array.isArray(plan.installments) || plan.installments.length !== Number(plan.installmentCount) || plan.installments.length < 1 || plan.installments.length > 36) throw new Error('Geri ödeme planının taksit sayısı geçersiz.');
      let total = 0;
      for (const [index, installment] of plan.installments.entries()) {
        if (!installment.id || installmentIds.has(String(installment.id)) || Number(installment.number) !== index + 1 || !Number.isSafeInteger(Number(installment.amountCents)) || Number(installment.amountCents) <= 0 || installment.dueDate && (!validDate(installment.dueDate) || installment.dueDate < plan.sourceDate)) throw new Error('Geri ödeme taksit kimliği, sırası, tutarı veya vadesi geçersiz.');
        installmentIds.add(String(installment.id)); total += Number(installment.amountCents);
      }
      if (total !== Number(plan.amountCents)) throw new Error('Taksit tutarları bağlı kişisel finansman toplamına eşit olmalı.');
      if (plan.status === 'reversed' && String(plan.reversalReason || '').trim() === '') throw new Error('Ters alınmış geri ödeme planında gerekçe olmalı.');
    }
    const paymentIds = new Set(), requestKeys = new Set();
    for (const payment of state.partnerPayments || []) {
      if (!payment.repaymentPlanId) {
        if (payment.planAllocations) throw new Error('Genel geri ödeme kaydı taksit planı alanı taşımamalı.');
        continue;
      }
      if (!payment.id || paymentIds.has(String(payment.id))) throw new Error('Planlı geri ödeme kimliği yineleniyor.');
      paymentIds.add(String(payment.id));
      const plan = plans.find(item => item.id === payment.repaymentPlanId && activePlan(item));
      if (!plan || payment.partnerId !== plan.partnerId || !validDate(payment.date) || payment.date < plan.sourceDate || !validDate(payment.date) || !String(payment.requestKey || '').trim() || requestKeys.has(String(payment.requestKey))) throw new Error('Planlı fiilî geri ödeme kişi, tarih, plan veya tekil işlem anahtarı bakımından geçersiz.');
      requestKeys.add(String(payment.requestKey));
      const account = (state.cashAccounts || []).find(row => row.id === payment.accountId && row.active !== false);
      if (!account) throw new Error('Planlı geri ödeme aktif kasa veya banka hesabına bağlı olmalı.');
      const amountCents = cents(payment.amount, 'Fiilî geri ödeme');
      if (!Array.isArray(payment.planAllocations) || !payment.planAllocations.length) throw new Error('Planlı geri ödemenin taksit dağılımı eksik.');
      const seen = new Set(); let total = 0;
      for (const allocation of payment.planAllocations) {
        const installment = plan.installments.find(row => row.id === allocation.installmentId);
        const centsValue = Number(allocation.amountCents);
        if (!installment || seen.has(installment.id) || !Number.isSafeInteger(centsValue) || centsValue <= 0) throw new Error('Fiilî geri ödeme taksit dağılımı geçersiz.');
        seen.add(installment.id); total += centsValue;
      }
      if (total !== amountCents) throw new Error('Fiilî geri ödeme dağılımı kayıtlı ödeme tutarına eşit olmalı.');
      const movements = (state.cashMovements || []).filter(row => row.sourceType === 'personal_payment' && row.sourceId === payment.id);
      if (movements.length !== 1 || movements[0].direction !== 'out' || movements[0].accountId !== payment.accountId || movements[0].date !== payment.date || round(Number(movements[0].amount) * 100) !== amountCents) throw new Error('Her planlı geri ödeme için tek, eş tutarlı kasa/banka çıkışı olmalı.');
    }
    for (const plan of plans.filter(activePlan)) for (const installment of plan.installments) {
      const paid = paidCents(state, plan.id, installment.id);
      if (paid > Number(installment.amountCents)) throw new Error('Planlı geri ödeme taksit toplamı ilgili taksit tutarını aşıyor.');
    }
    return state;
  }
  return { cents, validDate, makeSchedule, createPlan, updateDueDates, recordRepayment, reversePlan, paidCents, installmentRemainingCents, summary, validateState, plansFor };
});
