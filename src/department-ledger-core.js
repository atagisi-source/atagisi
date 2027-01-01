(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DepartmentLedgerCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const departments = Object.freeze(['Akü', 'Detailing', 'Servis']);
  const cents = value => {
    const amount = Number(value), result = Math.round(amount * 100);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(result) || Math.abs(amount * 100 - result) > 1e-5) throw new Error('Tutar kuruş hassasiyetinde ve sıfırdan büyük olmalı.');
    return result;
  };
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const rows = state => Array.isArray(state?.departmentLedgerEntries) ? state.departmentLedgerEntries : [];
  const active = row => row?.status !== 'reversed';
  const activeSettlements = row => (row?.settlements || []).filter(settlement => settlement.status !== 'reversed');
  const settledCents = row => activeSettlements(row).reduce((sum, settlement) => sum + Number(settlement.amountCents || 0), 0);
  const remainingCents = row => Math.max(0, Number(row.amountCents || 0) - settledCents(row));
  const transferCore = () => {
    if (typeof globalThis.CashTransferCore !== 'undefined') return globalThis.CashTransferCore;
    if (typeof require === 'function') return require('./cash-transfer-core.js');
    return null;
  };
  const transferRows = state => transferCore() ? transferCore().list(state) : [];

  function findInvoice(state, id) { return (state.purchaseInvoices || []).find(invoice => invoice.id === String(id || '')) || null; }
  function validateSourceLink(state, entry, fundingId = entry.fundingId) {
    if (!fundingId) return true;
    const invoice = findInvoice(state, entry.invoiceId);
    const funding = (state.purchaseInvoiceFunding || []).find(row => row.id === String(fundingId));
    if (!invoice || !funding || funding.status === 'reversed' || funding.sourceType !== 'department_pending'
        || funding.invoiceId !== invoice.id || funding.department !== entry.toDepartment
        || Number(funding.amountCents) !== Number(entry.amountCents)
        || entry.invoiceReference !== String(invoice.invoiceNo || '')) {
      throw new Error('Bağlanacak mevcut iç bölüm payı aynı fatura, bölüm ve tutarla eşleşmeli. Yeni bir ödeme kaydı oluşturulmadı.');
    }
    const duplicate = rows(state).find(row => row.id !== entry.id && row.status !== 'reversed' && row.fundingId === String(fundingId));
    if (duplicate) throw new Error('Bu mevcut fatura bölüm payı başka bir aktif iç cari kaydına zaten bağlanmış.');
    return true;
  }
  function linkedTransferCents(state, transferId, exceptSettlementId = '') {
    return rows(state).filter(active).flatMap(row => activeSettlements(row))
      .filter(settlement => settlement.kind === 'cash_transfer' && settlement.cashTransferId === String(transferId) && settlement.id !== exceptSettlementId)
      .reduce((sum, settlement) => sum + Number(settlement.amountCents || 0), 0);
  }

  function create(state, fields, options = {}) {
    state.departmentLedgerEntries ||= [];
    const fromDepartment = String(fields.fromDepartment || '').trim(), toDepartment = String(fields.toDepartment || '').trim();
    const amountCents = cents(fields.amount, 'Bölüm alacağı');
    const requestKey = String(fields.requestKey || '').trim();
    const sourceReference = String(fields.sourceReference || '').trim().slice(0, 120);
    const note = String(fields.note || '').trim().slice(0, 300);
    const dateRaw = String(fields.transactionDate || '').trim();
    const transactionDate = dateRaw || null;
    const invoiceId = String(fields.invoiceId || '').trim() || null;
    if (String(fields.fundingId || '').trim()) throw new Error('Fatura payı kanıtı yeni kayda gömülmez; mevcut kayıt sonradan ayrı yetkiyle bağlanmalı.');
    const invoice = invoiceId ? findInvoice(state, invoiceId) : null;
    if (!departments.includes(fromDepartment) || !departments.includes(toDepartment) || fromDepartment === toDepartment) throw new Error('Borçlu ve alacaklı farklı, tanımlı şirket bölümleri olmalı.');
    if (!requestKey) throw new Error('Tekrarlı kaydı önlemek için tekil işlem anahtarı gerekli.');
    if (transactionDate && !validDate(transactionDate)) throw new Error('Fiilî işlem tarihi geçerli olmalı; bilinmiyorsa boş bırakın.');
    if (invoiceId && !invoice) throw new Error('Yalnız mevcut alış faturası bağlanabilir.');
    const invoiceReference = invoice ? String(invoice.invoiceNo || '') : '';
    if (invoice && !invoiceReference) throw new Error('Bağlı faturanın belge numarası eksik.');
    const fingerprint = JSON.stringify({ fromDepartment, toDepartment, amountCents, transactionDate, sourceReference, note, invoiceId, invoiceReference, fundingId: String(fields.fundingId || '') });
    const prior = rows(state).find(row => row.requestKey === requestKey);
    if (prior) {
      if (prior.status !== 'reversed' && prior.fingerprint === fingerprint) return { entry: prior, duplicate: true };
      throw new Error('Bu tekil işlem anahtarı farklı veya ters kayıtlı bir işlemde kullanılmış.');
    }
    if (sourceReference && invoiceId && rows(state).some(row => active(row) && row.invoiceId === invoiceId
        && row.fromDepartment === fromDepartment && row.toDepartment === toDepartment
        && row.sourceReference.toLocaleLowerCase('tr-TR') === sourceReference.toLocaleLowerCase('tr-TR'))) {
      throw new Error('Aynı fatura ve kaynak referansı bu bölüm çifti için zaten kaydedilmiş. Farklı meşru kaynak için farklı belge referansı kullanın.');
    }
    const entry = {
      id: String(options.id || `department_ledger_${Date.now()}`), requestKey, fingerprint,
      fromDepartment, toDepartment, amountCents, amount: amountCents / 100,
      transactionDate, recordedAt: String(options.at || new Date().toISOString()),
      sourceReference, note, invoiceId, invoiceReference,
      fundingId: null,
      status: 'active', settlements: [],
      createdByUserId: String(options.actor || ''), updatedByUserId: String(options.actor || ''), updatedAt: String(options.at || new Date().toISOString())
    };
    if (rows(state).some(row => row.id === entry.id)) throw new Error('İç cari işlem kimliği yineleniyor.');
    validateSourceLink(state, entry, entry.fundingId);
    const candidate = structuredClone(state); candidate.departmentLedgerEntries.push(entry); validateState(candidate); replace(state, candidate);
    return { entry: rows(state).find(row => row.id === entry.id), duplicate: false };
  }

  function linkFunding(state, entryId, fundingId, options = {}) {
    const entry = rows(state).find(row => row.id === String(entryId || '') && active(row));
    if (!entry) throw new Error('Aktif iç cari kaydı bulunamadı.');
    const id = String(fundingId || ''), funding = (state.purchaseInvoiceFunding || []).find(row => row.id === id);
    if (!id || !funding) throw new Error('Yalnız mevcut fatura kaynak satırı bağlanabilir.');
    if (entry.fundingId === id) return { entry, duplicate: true };
    if (entry.fundingId) throw new Error('Bu iç cari kaydına zaten bir fatura kaynak kanıtı bağlanmış.');
    validateSourceLink(state, entry, id);
    const candidate = structuredClone(state), target = candidate.departmentLedgerEntries.find(row => row.id === entry.id);
    target.fundingId = id; target.updatedAt = String(options.at || new Date().toISOString()); target.updatedByUserId = String(options.actor || '');
    validateState(candidate); replace(state, candidate);
    return { entry: rows(state).find(row => row.id === entry.id), duplicate: false };
  }
  function unlinkFunding(state, entryId, fundingId, options = {}) {
    const entry = rows(state).find(row => row.id === String(entryId || '') && active(row));
    if (!entry || !entry.fundingId || entry.fundingId !== String(fundingId || '')) throw new Error('Bu iç cari kaydına bağlı aktif fatura kanıtı bulunamadı.');
    const candidate = structuredClone(state), target = candidate.departmentLedgerEntries.find(row => row.id === entry.id);
    target.fundingId = null; target.updatedAt = String(options.at || new Date().toISOString()); target.updatedByUserId = String(options.actor || '');
    validateState(candidate); replace(state, candidate); return rows(state).find(row => row.id === entry.id);
  }

  function settle(state, entryId, fields, options = {}) {
    const entry = rows(state).find(row => row.id === String(entryId || '') && active(row));
    if (!entry) throw new Error('Aktif iç cari kaydı bulunamadı.');
    const kind = String(fields.kind || ''), amountCents = cents(fields.amount, 'Mahsup tutarı');
    const requestKey = String(fields.requestKey || '').trim(), transferId = String(fields.cashTransferId || '').trim();
    const transactionDateRaw = String(fields.transactionDate || '').trim(), transactionDate = transactionDateRaw || null;
    if (!['offset', 'cash_transfer'].includes(kind)) throw new Error('Mahsup veya mevcut kasa devri türünü seçin.');
    if (!requestKey) throw new Error('Tekrarlı mahsupu önlemek için tekil anahtar gerekli.');
    if (transactionDate && !validDate(transactionDate)) throw new Error('Fiilî mahsup/devrin tarihi geçerli olmalı; bilinmiyorsa boş bırakın.');
    const fingerprint = JSON.stringify({ entryId: entry.id, kind, amountCents, transactionDate, cashTransferId: transferId, sourceReference: String(fields.sourceReference || '').trim(), note: String(fields.note || '').trim() });
    const prior = rows(state).flatMap(row => (row.settlements || []).map(settlement => ({ row, settlement }))).find(item => item.settlement.requestKey === requestKey);
    if (prior) {
      if (prior.row.id === entry.id && prior.settlement.fingerprint === fingerprint && prior.settlement.status !== 'reversed') return { settlement: prior.settlement, duplicate: true };
      throw new Error('Bu mahsup anahtarı farklı veya ters kayıtlı bir işlemde kullanılmış.');
    }
    if (amountCents > remainingCents(entry)) throw new Error('Mahsup tutarı iç cari kalan bakiyesini aşamaz.');
    if (kind === 'cash_transfer') {
      const transfer = transferRows(state).find(row => row.id === transferId && row.status === 'active');
      if (!transfer) throw new Error('Yalnız mevcut ve aktif şirket kasa devri bağlanabilir; yeni kasa hareketi oluşturulmaz.');
      if (amountCents > transfer.amountCents - linkedTransferCents(state, transfer.id)) throw new Error('Bağlanacak tutar mevcut devrin henüz eşleştirilmemiş tutarını aşamaz.');
    } else if (transferId) throw new Error('İç mahsup bir kasa devri kimliği taşıyamaz.');
    const settlement = { id: String(options.id || `department_settlement_${Date.now()}`), requestKey, fingerprint, kind,
      amountCents, amount: amountCents / 100, transactionDate,
      cashTransferId: kind === 'cash_transfer' ? transferId : null,
      sourceReference: String(fields.sourceReference || '').trim().slice(0, 120), note: String(fields.note || '').trim().slice(0, 300),
      status: 'active', recordedAt: String(options.at || new Date().toISOString()), createdByUserId: String(options.actor || '') };
    const candidate = structuredClone(state), target = candidate.departmentLedgerEntries.find(row => row.id === entry.id);
    if (target.settlements.some(row => row.id === settlement.id)) throw new Error('Mahsup kimliği yineleniyor.');
    target.settlements.push(settlement); target.updatedAt = settlement.recordedAt; target.updatedByUserId = settlement.createdByUserId;
    validateState(candidate); replace(state, candidate);
    return { settlement: rows(state).find(row => row.id === entry.id).settlements.find(row => row.id === settlement.id), duplicate: false };
  }

  function reverseSettlement(state, entryId, settlementId, reason, options = {}) {
    const entry = rows(state).find(row => row.id === String(entryId || '') && active(row));
    const settlement = entry?.settlements.find(row => row.id === String(settlementId || ''));
    const text = String(reason || '').trim().slice(0, 250);
    if (!entry || !settlement || settlement.status === 'reversed') throw new Error('Aktif mahsup kaydı bulunamadı.');
    if (!text) throw new Error('Ters kayıt gerekçesi gerekli.');
    const candidate = structuredClone(state), target = candidate.departmentLedgerEntries.find(row => row.id === entry.id), item = target.settlements.find(row => row.id === settlement.id);
    item.status = 'reversed'; item.reversedAt = String(options.at || new Date().toISOString()); item.reversedByUserId = String(options.actor || ''); item.reversalReason = text;
    target.updatedAt = item.reversedAt; target.updatedByUserId = item.reversedByUserId;
    validateState(candidate); replace(state, candidate); return rows(state).find(row => row.id === entry.id).settlements.find(row => row.id === settlement.id);
  }

  function reverseEntry(state, entryId, reason, options = {}) {
    const entry = rows(state).find(row => row.id === String(entryId || '') && active(row));
    const text = String(reason || '').trim().slice(0, 250);
    if (!entry) throw new Error('Aktif iç cari kaydı bulunamadı.');
    if (!text) throw new Error('Ters kayıt gerekçesi gerekli.');
    if (remainingCents(entry) !== Number(entry.amountCents)) throw new Error('Önce aktif mahsupları iz bırakarak geri alın; bakiyesi kapanmış kaydı doğrudan ters alamazsınız.');
    const candidate = structuredClone(state), target = candidate.departmentLedgerEntries.find(row => row.id === entry.id), at = String(options.at || new Date().toISOString());
    target.status = 'reversed'; target.reversedAt = at; target.reversedByUserId = String(options.actor || ''); target.reversalReason = text; target.updatedAt = at; target.updatedByUserId = String(options.actor || '');
    validateState(candidate); replace(state, candidate); return rows(state).find(row => row.id === entry.id);
  }

  function validateState(state) {
    const entries = rows(state), ids = new Set(), requests = new Set(), fundingIds = new Set(), settlementIds = new Set(), settlementRequests = new Set();
    const allowedStatus = new Set(['active', 'reversed']);
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || !entry.id || ids.has(String(entry.id)) || !String(entry.requestKey || '') || requests.has(String(entry.requestKey))) throw new Error('İç cari kimliği veya tekil işlem anahtarı yineleniyor/eksik.');
      ids.add(String(entry.id)); requests.add(String(entry.requestKey));
      if (!departments.includes(entry.fromDepartment) || !departments.includes(entry.toDepartment) || entry.fromDepartment === entry.toDepartment) throw new Error('İç cari bölümleri geçersiz.');
      if (!Number.isSafeInteger(Number(entry.amountCents)) || Number(entry.amountCents) <= 0 || Math.round(Number(entry.amount) * 100) !== Number(entry.amountCents)) throw new Error('İç cari tutarı kuruş hassasiyetinde olmalı.');
      if (entry.transactionDate != null && !validDate(entry.transactionDate)) throw new Error('Fiilî işlem tarihi geçersiz; bilinmeyen tarih boş kalmalı.');
      if (!entry.recordedAt || !Number.isFinite(Date.parse(entry.recordedAt))) throw new Error('Kayıt/teyit zamanı ayrı tutulmalı.');
      if (!allowedStatus.has(entry.status) || !Array.isArray(entry.settlements)) throw new Error('İç cari durumu veya mahsup listesi geçersiz.');
      if (entry.status === 'reversed' && (!entry.reversalReason || !entry.reversedAt)) throw new Error('İç cari ters kayıt gerekçesi eksik.');
      if (entry.fundingId && entry.status !== 'reversed') {
        if (fundingIds.has(String(entry.fundingId))) throw new Error('Mevcut bölüm finansman kaydı birden fazla iç cariye bağlanmış.');
        validateSourceLink(state, entry, entry.fundingId); fundingIds.add(String(entry.fundingId));
      }
      if (entry.invoiceId) {
        const invoice = findInvoice(state, entry.invoiceId);
        if (!invoice || String(invoice.invoiceNo || '') !== String(entry.invoiceReference || '')) throw new Error('İç cari kaynak faturası bulunamadı veya referansı değişmiş.');
      } else if (entry.invoiceReference) throw new Error('Fatura numarası fatura kimliği olmadan tutulamaz.');
      let activeTotal = 0;
      for (const settlement of entry.settlements) {
        if (!settlement?.id || settlementIds.has(String(settlement.id)) || !settlement.requestKey || settlementRequests.has(String(settlement.requestKey))) throw new Error('Mahsup kimliği veya tekil anahtarı yineleniyor/eksik.');
        settlementIds.add(String(settlement.id)); settlementRequests.add(String(settlement.requestKey));
        if (!['offset', 'cash_transfer'].includes(settlement.kind) || !allowedStatus.has(settlement.status) || !Number.isSafeInteger(Number(settlement.amountCents)) || Number(settlement.amountCents) <= 0 || Math.round(Number(settlement.amount) * 100) !== Number(settlement.amountCents)) throw new Error('Mahsup türü, durumu veya kuruş tutarı geçersiz.');
        if (settlement.transactionDate != null && !validDate(settlement.transactionDate)) throw new Error('Mahsup tarihi geçersiz; bilinmiyorsa boş kalmalı.');
        if (!settlement.recordedAt || !Number.isFinite(Date.parse(settlement.recordedAt))) throw new Error('Mahsup kayıt zamanı eksik.');
        if (settlement.status === 'reversed' && (!settlement.reversalReason || !settlement.reversedAt)) throw new Error('Mahsup ters kayıt gerekçesi eksik.');
        if (settlement.kind === 'cash_transfer') {
          const transfer = transferRows(state).find(row => row.id === settlement.cashTransferId);
          if (!transfer) throw new Error('Bağlı mevcut şirket devri bulunamadı.');
          if (transfer.status === 'reversed' && settlement.status !== 'reversed') throw new Error('Önce mevcut devre bağlı mahsupu ters alın; ardından devri geri alabilirsiniz.');
          if (!settlement.cashTransferId) throw new Error('Mevcut şirket devri kimliği eksik.');
        } else if (settlement.cashTransferId) throw new Error('İç mahsup kasa hareketi/devri oluşturmamalı.');
        if (settlement.status !== 'reversed') activeTotal += Number(settlement.amountCents);
      }
      if (activeTotal > Number(entry.amountCents)) throw new Error('Aktif mahsuplar iç cari tutarını aşamaz.');
    }
    const transfers = transferRows(state);
    for (const transfer of transfers) if (transfer.status === 'active' && linkedTransferCents(state, transfer.id) > transfer.amountCents) throw new Error('Mevcut kasa devrine bağlanan tutarlar devir toplamını aşamaz.');
    return state;
  }

  function summary(state) {
    const totals = new Map();
    for (const entry of rows(state).filter(active)) {
      const key = `${entry.fromDepartment}\u0000${entry.toDepartment}`, value = totals.get(key) || { fromDepartment: entry.fromDepartment, toDepartment: entry.toDepartment, receivableCents: 0, openCents: 0, settledCents: 0, count: 0 };
      value.receivableCents += Number(entry.amountCents); value.settledCents += settledCents(entry); value.openCents += remainingCents(entry); value.count += 1; totals.set(key, value);
    }
    return [...totals.values()].sort((a, b) => a.fromDepartment.localeCompare(b.fromDepartment, 'tr') || a.toDepartment.localeCompare(b.toDepartment, 'tr'));
  }
  function isTransferLinked(state, transferId) { return linkedTransferCents(state, String(transferId || '')) > 0; }
  function transferRemainingCents(state, transferId) { const transfer = transferRows(state).find(row => row.id === String(transferId || '') && row.status === 'active'); return transfer ? Math.max(0, transfer.amountCents - linkedTransferCents(state, transfer.id)) : 0; }
  function replace(target, candidate) { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, candidate); }

  return { departments, cents, validDate, rows, activeSettlements, settledCents, remainingCents, summary, create, linkFunding, unlinkFunding, settle, reverseSettlement, reverseEntry, validateState, isTransferLinked, transferRemainingCents };
});
