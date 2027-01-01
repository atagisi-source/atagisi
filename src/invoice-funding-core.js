(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.InvoiceFundingCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const cents = (value, label = 'Tutar') => {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0 || Math.abs(number * 100 - Math.round(number * 100)) > 0.00001) {
      throw new Error(`${label} kuruş hassasiyetinde ve sıfırdan büyük olmalı.`);
    }
    return Math.round(number * 100);
  };
  const roundCents = value => Math.round(Number(value) || 0);
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  const activeRows = (state, invoiceId) => (state.purchaseInvoiceFunding || []).filter(row => row.invoiceId === invoiceId && row.status !== 'reversed');
  const supplierPaymentCents = payment => roundCents(Number(payment?.amount || 0) * 100 + Number(payment?.roundingAdjustment || 0) * 100);

  function legacyInvoiceSourcesCents(state, invoiceId) {
    const allocations = activeRows(state, invoiceId);
    const representedAllocationIds = new Set(allocations.filter(row => row.sourceType === 'supplier_payment').map(row => row.id));
    let total = 0;
    for (const payment of state.supplierPayments || []) {
      const representedDirectPayment = allocations.some(row => row.linkedSupplierPaymentId === payment.id && row.postedSupplierPayment);
      if (payment.invoiceId === invoiceId && !representedDirectPayment) total += supplierPaymentCents(payment);
      for (const mapped of payment.invoiceAllocations || []) {
        if (mapped.invoiceId !== invoiceId) continue;
        if (mapped.fundingId && representedAllocationIds.has(mapped.fundingId)) continue;
        total += roundCents(Number(mapped.amount || 0) * 100);
      }
    }
    return total;
  }

  function summary(state, invoiceId) {
    const invoice = (state.purchaseInvoices || []).find(row => row.id === invoiceId);
    if (!invoice) return null;
    const rows = activeRows(state, invoiceId);
    const legacy = legacyInvoiceSourcesCents(state, invoiceId);
    const totalCents = Math.max(0, roundCents(invoice.totals?.total) - (invoice.priceDifferences || []).filter(row => row.status !== 'reversed' && row.settlementMode === 'invoice_cost_reduction').reduce((sum, row) => sum + roundCents(Number(row.totalAmount || 0) * 100), 0));
    const rowTotal = rows.reduce((sum, row) => sum + roundCents(row.amountCents), 0);
    const sourceCents = rowTotal + legacy;
    const byType = Object.fromEntries(['customer_payment', 'department_pending', 'personal_funding', 'supplier_payment'].map(type => [type, rows.filter(row => row.sourceType === type).reduce((sum, row) => sum + roundCents(row.amountCents), 0)]));
    const departmentPendingCents = rows.filter(row => row.sourceType === 'department_pending' && !row.departmentClosure?.reference).reduce((sum, row) => sum + roundCents(row.amountCents), 0);
    const departmentClosedCents = rows.filter(row => row.sourceType === 'department_pending' && Boolean(row.departmentClosure?.reference)).reduce((sum, row) => sum + roundCents(row.amountCents), 0);
    const batchUnallocatedCents = batchesFor(state, invoiceId).filter(batch => batch.status === 'active').reduce((sum, batch) => sum + batch.unallocatedCents, 0);
    return { invoice, rows, totalCents, sourceCents, legacyCents: legacy, rowCents: rowTotal, remainingCents: Math.max(0, totalCents - sourceCents), overCents: Math.max(0, sourceCents - totalCents), pendingCents: departmentPendingCents, departmentClosedCents, batchUnallocatedCents, byType };
  }

  function batchesFor(state, invoiceId = '') {
    const groups = new Map();
    for (const row of state.purchaseInvoiceFunding || []) if (row.batchId && (!invoiceId || row.invoiceId === invoiceId)) {
      const group = groups.get(row.batchId) || []; group.push(row); groups.set(row.batchId, group);
    }
    return [...groups.entries()].map(([id, rows]) => {
      const first = rows[0], activeRows = rows.filter(row => row.status !== 'reversed'), totalCents = roundCents(first.batchTotalCents);
      const allocatedCents = rows.reduce((sum, row) => sum + roundCents(row.amountCents), 0);
      return { id, reference: first.batchReference, requestKey: first.batchRequestKey, date: first.batchDate, totalCents, allocatedCents,
        unallocatedCents: Math.max(0, totalCents - allocatedCents), status: activeRows.length ? 'active' : 'reversed', rows };
    });
  }

  function validateBatches(state) {
    const ids = new Set(), requests = new Set(), references = new Set();
    for (const batch of batchesFor(state)) {
      const first = batch.rows[0], count = Number(first.batchCount), indexes = new Set(batch.rows.map(row => Number(row.batchIndex)));
      const ref = String(batch.reference || '').trim().toLocaleLowerCase('tr-TR'), request = String(batch.requestKey || '').trim();
      if (!batch.id || ids.has(batch.id) || !ref || references.has(ref) || !request || requests.has(request) || !validDate(batch.date) || !Number.isSafeInteger(batch.totalCents) || batch.totalCents <= 0 || batch.rows.length !== count || indexes.size !== count || [...indexes].some(index => !Number.isInteger(index) || index < 0 || index >= count) || batch.allocatedCents <= 0 || batch.allocatedCents > batch.totalCents) throw new Error('Toplu kaynak dağıtımı kimliği, referansı veya kuruş mutabakatı geçersiz.');
      if (batch.rows.some(row => row.batchReference !== batch.reference || row.batchRequestKey !== request || row.batchDate !== batch.date || Number(row.batchTotalCents) !== batch.totalCents || Number(row.batchCount) !== count || row.status !== first.status)) throw new Error('Toplu kaynak satırları aynı işlemle tutarlı değil.');
      if (first.batchFingerprint && batch.rows.some(row => row.batchFingerprint !== first.batchFingerprint)) throw new Error('Toplu kaynak işlem parmak izi satırlar arasında değişmiş.');
      for (const row of batch.rows) {
        if (row.departmentClosure && (row.sourceType !== 'department_pending' || !String(row.departmentClosure.reference || '').trim() || !validDate(row.departmentClosure.date) || !row.departmentClosure.actor)) throw new Error('İç bölüm kapatma kanıtı geçersiz.');
      }
      ids.add(batch.id); requests.add(request); references.add(ref);
    }
    return state;
  }

  function replaceState(target, candidate) { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, candidate); }

  function addBatch(state, fields, options = {}) {
    const invoiceId = String(fields.invoiceId || ''), reference = String(fields.reference || '').trim().slice(0, 100), requestKey = String(fields.requestKey || '').trim();
    const date = String(fields.date || ''), totalCents = cents(fields.totalAmount, 'Tek işlem toplamı'), allocations = Array.isArray(fields.allocations) ? fields.allocations : [];
    if (!invoiceId || !(state.purchaseInvoices || []).some(row => row.id === invoiceId)) throw new Error('Toplu işlem için alış faturası seçin.');
    if (!validDate(date) || !reference || !requestKey || allocations.length < 1 || allocations.length > 24) throw new Error('Toplu işlem tarihi, referansı ve 1–24 kaynak satırı gerekli.');
    const fingerprintData = allocations.map(row => ({ sourceType: String(row.sourceType || ''), amountCents: cents(row.amount, 'Kaynak payı'), paymentId: String(row.paymentId || ''), supplierPaymentId: String(row.supplierPaymentId || ''), partnerId: String(row.partnerId || ''), department: String(row.department || '').trim(), sourceReference: String(row.sourceReference || '').trim(), verifiedSupplierSettlement: row.verifiedSupplierSettlement === true }));
    const fingerprint = JSON.stringify({ invoiceId, date, reference, totalCents, allocations: fingerprintData });
    const prior = batchesFor(state).find(batch => batch.requestKey === requestKey || String(batch.reference).toLocaleLowerCase('tr-TR') === reference.toLocaleLowerCase('tr-TR'));
    if (prior) {
      if (prior.status === 'active' && prior.requestKey === requestKey && prior.rows[0].batchFingerprint === fingerprint) return { batch: prior, duplicate: true };
      throw new Error('Bu toplu işlem referansı veya anahtarı daha önce kullanılmış.');
    }
    const allocatedCents = fingerprintData.reduce((sum, row) => sum + row.amountCents, 0);
    if (allocatedCents > totalCents) throw new Error('Kaynak payları tek işlem toplamını aşamaz.');
    const seenSources = new Set();
    for (const row of fingerprintData) {
      if (!['customer_payment', 'department_pending', 'personal_funding', 'supplier_payment'].includes(row.sourceType)) throw new Error('Desteklenmeyen toplu kaynak türü.');
      const sourceId = row.sourceType === 'customer_payment' ? row.paymentId : row.sourceType === 'supplier_payment' ? row.supplierPaymentId : row.sourceType === 'personal_funding' ? `${row.partnerId}:${row.sourceReference}` : row.department;
      const key = `${row.sourceType}:${sourceId}`;
      if (!sourceId || seenSources.has(key)) throw new Error('Aynı kaynak aynı toplu işlemde iki kez seçilemez.');
      seenSources.add(key);
    }
    const candidate = structuredClone(state), batchId = String(options.id || `funding_batch_${Date.now()}`), at = options.at || new Date().toISOString(), rowIds = [];
    fingerprintData.forEach((allocation, index) => {
      const source = allocations[index], payment = allocation.sourceType === 'customer_payment' ? (candidate.payments || []).find(item => item.id === allocation.paymentId) : allocation.sourceType === 'supplier_payment' ? (candidate.supplierPayments || []).find(item => item.id === allocation.supplierPaymentId) : null;
      const sourceDate = payment && validDate(payment.date) ? payment.date : date;
      const result = add(candidate, { invoiceId, sourceType: allocation.sourceType, amount: allocation.amountCents / 100, date: sourceDate,
        note: source.note || `${reference} · toplu kaynak dağıtımı`, sourceReference: allocation.sourceReference || reference, paymentId: allocation.paymentId,
        supplierPaymentId: allocation.supplierPaymentId, partnerId: allocation.partnerId, department: allocation.department,
        verifiedSupplierSettlement: allocation.verifiedSupplierSettlement, requestKey: `${requestKey}:${index + 1}` },
      { id: options.makeId?.('funding', index + 1) || `${batchId}_funding_${index + 1}`, paymentId: options.makeId?.('supplier_payment', index + 1) || `${batchId}_supplier_${index + 1}`, actor: options.actor, at });
      if (result.duplicate) throw new Error('Toplu işlem kaynak satırı daha önce ayrı kaydedilmiş; otomatik birleştirmedim.');
      const row = result.row; row.batchId = batchId; row.batchReference = reference; row.batchRequestKey = requestKey; row.batchDate = date;
      row.batchTotalCents = totalCents; row.batchAllocatedCents = allocatedCents; row.batchCount = allocations.length; row.batchIndex = index; row.batchFingerprint = fingerprint;
      rowIds.push(row.id);
    });
    validateBatches(candidate); replaceState(state, candidate);
    return { batch: batchesFor(state).find(row => row.id === batchId), rowIds, duplicate: false };
  }

  function reverseBatch(state, batchId, reason, options = {}) {
    const batch = batchesFor(state).find(row => row.id === String(batchId || '') && row.status === 'active');
    if (!batch) throw new Error('Aktif toplu kaynak işlemi bulunamadı.');
    const why = String(reason || '').trim(); if (!why) throw new Error('Toplu işlem ters kaydı için gerekçe gerekli.');
    const candidate = structuredClone(state);
    for (const item of batch.rows) reverse(candidate, item.id, { reason: why }, { id: options.reversalId?.(item) || `reversal_${item.id}`, actor: options.actor, at: options.at });
    validateBatches(candidate); replaceState(state, candidate);
    return batchesFor(state).find(row => row.id === batch.id);
  }

  function confirmDepartment(state, batchId, fundingId, fields = {}) {
    const batch = batchesFor(state).find(row => row.id === String(batchId || '') && row.status === 'active');
    const row = batch?.rows.find(item => item.id === String(fundingId || ''));
    const reference = String(fields.reference || '').trim().slice(0, 100), date = String(fields.date || '');
    if (!row || row.sourceType !== 'department_pending' || row.status === 'reversed' || row.departmentClosure?.reference) throw new Error('Açık iç bölüm payı bulunamadı veya daha önce kapatılmış.');
    if (!reference || !validDate(date)) throw new Error('Kapanış belge referansı ve gerçek tarih gerekli.');
    row.departmentClosure = { reference, date, actor: String(fields.actor || ''), at: fields.at || new Date().toISOString() };
    validateBatches(state); return row;
  }

  function add(state, fields, options = {}) {
    state.purchaseInvoiceFunding ||= [];
    state.supplierPayments ||= [];
    state.payments ||= [];
    state.partnerAccounts ||= [];
    state.partnerPayments ||= [];
    const invoice = (state.purchaseInvoices || []).find(row => row.id === String(fields.invoiceId || ''));
    if (!invoice) throw new Error('Alış faturası bulunamadı; kaynak eklenmedi.');
    const type = String(fields.sourceType || ''), amountCents = cents(fields.amount, 'Kaynak tutarı'), date = String(fields.date || '');
    if (!validDate(date)) throw new Error('Kaynak tarihini kontrol edin.');
    if (!['customer_payment', 'department_pending', 'personal_funding', 'supplier_payment'].includes(type)) throw new Error('Ödeme kaynağı seçimi geçersiz.');
    const requestKey = String(fields.requestKey || '').trim();
    if (requestKey) {
      const prior = (state.purchaseInvoiceFunding || []).find(item => item.requestKey === requestKey);
      if (prior) {
        const sameSource = type === 'customer_payment' ? prior.linkedPaymentId === String(fields.paymentId || '')
          : type === 'supplier_payment' ? prior.linkedSupplierPaymentId === String(fields.supplierPaymentId || '')
            : type === 'personal_funding' ? prior.partnerId === String(fields.partnerId || '') && String(prior.sourceReference || '') === String(fields.sourceReference || '').trim()
              : prior.department === String(fields.department || '').trim();
        if (prior.invoiceId !== invoice.id || prior.sourceType !== type || roundCents(prior.amountCents) !== amountCents || !sameSource) throw new Error('Bu tekil işlem anahtarı farklı bir kaynakla daha önce kullanılmış.');
        return { row: prior, supplierPayment: prior.linkedSupplierPaymentId ? (state.supplierPayments || []).find(item => item.id === prior.linkedSupplierPaymentId) || null : null, summary: summary(state, invoice.id), duplicate: true };
      }
    }
    const existingSummary = summary(state, invoice.id);
    if (existingSummary.overCents || amountCents > existingSummary.remainingCents) throw new Error(`Kaynak dağılımı fatura toplamını aşamaz. Kalan eşleştirilecek tutar: ${(existingSummary.remainingCents / 100).toFixed(2)} TL.`);
    const note = String(fields.note || '').trim().slice(0, 300), at = options.at || new Date().toISOString();
    const row = { id: options.id || `invoice_funding_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, invoiceId: invoice.id, supplierId: invoice.supplierId, sourceType: type, amountCents, amount: amountCents / 100, date, note, status: 'active', classificationStatus: type === 'department_pending' ? 'pending' : 'confirmed', actor: String(options.actor || ''), createdAt: at, ...(String(fields.sourceReference || '').trim() ? { sourceReference: String(fields.sourceReference).trim().slice(0, 100) } : {}), ...(requestKey ? { requestKey } : {}) };
    let supplierPayment = null;

    if (type === 'department_pending') {
      row.department = String(fields.department || '').trim().slice(0, 80);
      if (!row.department) throw new Error('İç bölüm adını yazın.');
      row.note = note || `${row.department} bölüm payı · muhasebe sınıflandırması bekliyor`;
    } else if (type === 'customer_payment') {
      const payment = (state.payments || []).find(item => item.id === String(fields.paymentId || ''));
      if (!payment || payment.type !== 'collection') throw new Error('Yalnız mevcut tahsilat kaydı bağlanabilir.');
      if (validDate(payment.date) && date !== payment.date) throw new Error('Bağlı müşteri tahsilatının kayıtlı tarihi kullanılmalı.');
      const alreadyLinked = (state.purchaseInvoiceFunding || []).filter(item => item.sourceType === 'customer_payment' && item.linkedPaymentId === payment.id && item.status !== 'reversed').reduce((sum, item) => sum + roundCents(item.amountCents), 0);
      if (alreadyLinked + amountCents > cents(payment.amount, 'Mevcut tahsilat') ) throw new Error('Eşleştirilen tutar mevcut tahsilat kaydını aşamaz.');
      const samePayment = (state.purchaseInvoiceFunding || []).find(item => item.sourceType === 'customer_payment' && item.linkedPaymentId === payment.id && item.invoiceId === invoice.id && item.status !== 'reversed');
      if (samePayment) throw new Error('Bu tahsilat kimliği aynı faturaya zaten bağlanmış.');
      row.linkedPaymentId = payment.id;
      row.customerId = payment.customerId;
      row.paymentMethod = payment.method || '';
      if (invoice.payment === 'credit') {
        if (fields.verifiedSupplierSettlement !== true) throw new Error('Vadeli faturanın borcunu azaltmak için tedarikçiye fiili ödeme belgesi doğrulanmalı.');
        supplierPayment = { id: options.paymentId || `supplier_payment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, supplierId: invoice.supplierId, date, amount: amountCents / 100, roundingAdjustment: 0, note: `Mevcut tahsilat ${payment.id} · ${note}`.slice(0, 300), invoiceId: invoice.id, paymentMethod: 'invoice_funding_customer', createdAt: at };
      }
    } else if (type === 'personal_funding') {
      const partner = (state.partnerAccounts || []).find(item => item.id === String(fields.partnerId || ''));
      if (!partner) throw new Error('Mevcut şahsi ödeme carisini seçin.');
      if (fields.verifiedSupplierSettlement !== true) throw new Error('Kişisel finansmanı kaydetmek için kişinin tedarikçiye ödeme yaptığını belgeyle doğrulayın.');
      if ((state.purchaseInvoiceFunding || []).some(item => item.sourceType === 'personal_funding' && item.partnerId === partner.id && item.sourceReference === String(fields.sourceReference || '').trim() && item.status !== 'reversed' && String(fields.sourceReference || '').trim())) throw new Error('Bu kişi / belge referansı daha önce kaydedilmiş.');
      row.partnerId = partner.id;
      row.sourceReference = String(fields.sourceReference || '').trim().slice(0, 100);
      row.note = note || `Kişisel kart/hesapla tedarikçiye ödeme · ${partner.name}`;
      if (invoice.payment === 'credit') supplierPayment = { id: options.paymentId || `supplier_payment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, supplierId: invoice.supplierId, date, amount: amountCents / 100, roundingAdjustment: 0, note: `Kişisel finansman · ${partner.name} · ${row.note}`.slice(0, 300), invoiceId: invoice.id, paymentMethod: 'invoice_funding_personal', createdAt: at };
    } else {
      const payment = (state.supplierPayments || []).find(item => item.id === String(fields.supplierPaymentId || '') && item.supplierId === invoice.supplierId);
      if (!payment || payment.invoiceId) throw new Error('Aynı tedarikçiye ait, faturaya henüz eşleştirilmemiş mevcut ödeme seçin.');
      if (validDate(payment.date) && date !== payment.date) throw new Error('Bağlı tedarikçi ödemesinin kayıtlı tarihi kullanılmalı.');
      const linked = (state.purchaseInvoiceFunding || []).filter(item => item.sourceType === 'supplier_payment' && item.linkedSupplierPaymentId === payment.id && item.status !== 'reversed').reduce((sum, item) => sum + roundCents(item.amountCents), 0);
      const mappedFundingIds = new Set((state.purchaseInvoiceFunding || []).filter(item => item.sourceType === 'supplier_payment' && item.linkedSupplierPaymentId === payment.id && item.status !== 'reversed').map(item => item.id));
      const legacyAllocated = (payment.invoiceAllocations || []).filter(item => !mappedFundingIds.has(item.fundingId)).reduce((sum, item) => sum + roundCents(Number(item.amount || 0) * 100), 0);
      if (linked + legacyAllocated + amountCents > supplierPaymentCents(payment)) throw new Error('Eşleştirme bu mevcut tedarikçi ödeme kaydının kalan tutarını aşamaz.');
      row.linkedSupplierPaymentId = payment.id;
      row.note = note || `Mevcut tedarikçi ödeme kaydı ${payment.id}`;
      payment.invoiceAllocations = [...(payment.invoiceAllocations || []), { invoiceId: invoice.id, amount: amountCents / 100, fundingId: row.id }];
    }

    if (supplierPayment) {
      supplierPayment.fundingId = row.id;
      state.supplierPayments.push(supplierPayment);
      row.linkedSupplierPaymentId = supplierPayment.id;
      row.postedSupplierPayment = true;
    }
    state.purchaseInvoiceFunding.push(row);
    return { row, supplierPayment, summary: summary(state, invoice.id) };
  }

  function reverse(state, id, fields = {}, options = {}) {
    const row = (state.purchaseInvoiceFunding || []).find(item => item.id === String(id || ''));
    if (!row || row.status === 'reversed') throw new Error('Aktif fatura kaynak eşleştirmesi bulunamadı.');
    const reason = String(fields.reason || '').trim();
    if (!reason) throw new Error('Ters kayıt gerekçesi gereklidir.');
    if (row.sourceType === 'personal_funding') {
      const laterRepayment = (state.partnerPayments || []).some(payment => payment.partnerId === row.partnerId && String(payment.date || '') >= String(row.date || ''));
      if (laterRepayment) throw new Error('Bu tarihten sonra kişi geri ödemesi var; kişisel finansmanı ters almadan önce geri ödemeleri uzlaştırın.');
      const account = (state.partnerAccounts || []).find(item => item.id === row.partnerId);
      const plans = account?.repaymentPlans || [];
      const activePlan = plans.find(plan => plan.fundingId === row.id && plan.status !== 'reversed');
      if (activePlan && (state.partnerPayments || []).some(payment => payment.repaymentPlanId === activePlan.id && payment.status !== 'reversed')) {
        throw new Error('Bu finansmana bağlı fiilî plan geri ödemesi var; finansmanı ters almadan önce ödemeleri uzlaştırın.');
      }
      if (activePlan) {
        activePlan.status = 'reversed';
        activePlan.reversalReason = reason;
        activePlan.reversedAt = options.at || new Date().toISOString();
      }
    }
    if (row.sourceType === 'supplier_payment' && row.linkedSupplierPaymentId) {
      const payment = (state.supplierPayments || []).find(item => item.id === row.linkedSupplierPaymentId);
      if (!payment || !(payment.invoiceAllocations || []).some(item => item.fundingId === row.id)) throw new Error('Eşleştirilen mevcut tedarikçi ödeme kanıtı bulunamadı; ters kayıt yapılmadı.');
      payment.invoiceAllocations = (payment.invoiceAllocations || []).filter(item => item.fundingId !== row.id);
    } else if (row.postedSupplierPayment && row.linkedSupplierPaymentId) {
      const index = (state.supplierPayments || []).findIndex(item => item.id === row.linkedSupplierPaymentId && item.invoiceId === row.invoiceId);
      if (index < 0) throw new Error('Oluşturulmuş tedarikçi mahsup kaydı bulunamadı; ters kayıt yapılmadı.');
      const [payment] = state.supplierPayments.splice(index, 1);
      row.reversedSupplierPaymentSnapshot = structuredClone(payment);
    }
    row.status = 'reversed'; row.reversedAt = options.at || new Date().toISOString(); row.reversedBy = String(options.actor || ''); row.reversalReason = reason;
    // Keep the reversal evidence on the same immutable source row. This avoids
    // the shared generic `reversals` collection and its broader role policy.
    row.reversalId = options.reversalId || `reversal_${Date.now()}_funding`;
    return row;
  }

  function partnerFundingTotal(state, partnerId) {
    return Math.round((state.purchaseInvoiceFunding || []).filter(row => row.sourceType === 'personal_funding' && row.partnerId === partnerId && row.status !== 'reversed').reduce((sum, row) => sum + roundCents(row.amountCents), 0)) / 100;
  }

  return { cents, validDate, summary, add, reverse, addBatch, reverseBatch, confirmDepartment, batchesFor, validateBatches, partnerFundingTotal };
});
