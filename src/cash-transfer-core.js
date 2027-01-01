(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CashTransferCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const cents = value => {
    const amount = Number(value), result = Math.round(amount * 100);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(result) || Math.abs(amount * 100 - result) > 1e-5) throw new Error('Devir tutarı kuruş hassasiyetinde ve sıfırdan büyük olmalı.');
    return result;
  };
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const account = (state, id, active = true) => (state.cashAccounts || []).find(row => row.id === String(id || '') && (!active || row.active !== false));
  const amountCents = row => Math.round(Number(row?.amount || 0) * 100);
  function balanceCents(state, accountId) {
    const row = account(state, accountId, false);
    if (!row) return null;
    return Math.round(Number(row.openingBalance || 0) * 100) + (state.cashMovements || []).filter(move => move.accountId === accountId).reduce((sum, move) => sum + (move.direction === 'in' ? amountCents(move) : move.direction === 'out' ? -amountCents(move) : 0), 0);
  }
  function list(state) {
    const sourceRows = (state.cashMovements || []).filter(row => row.sourceType === 'cash_transfer' && row.transferSide === 'source');
    return sourceRows.map(source => {
      const rows = (state.cashMovements || []).filter(row => row.sourceType === 'cash_transfer' && row.sourceId === source.sourceId);
      const target = rows.find(row => row.transferSide === 'destination');
      const reversals = (state.cashMovements || []).filter(row => row.sourceType === 'cash_transfer_reversal' && row.sourceId === source.sourceId);
      return { id: source.sourceId, reference: source.transferReference, requestKey: source.transferRequestKey, date: source.date,
        fromAccountId: source.accountId, toAccountId: target?.accountId || source.toAccountId, amountCents: amountCents(source), note: source.transferNote || '',
        status: reversals.length ? 'reversed' : 'active', sourceMovement: source, destinationMovement: target, reversalMovements: reversals };
    }).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.reference).localeCompare(String(a.reference)));
  }
  function replace(target, candidate) { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, candidate); }
  function record(state, fields, options = {}) {
    state.cashMovements ||= [];
    const fromId = String(fields.fromAccountId || ''), toId = String(fields.toAccountId || ''), reference = String(fields.reference || '').trim().slice(0, 100), requestKey = String(fields.requestKey || '').trim();
    const amount = cents(fields.amount), date = String(fields.date || ''), note = String(fields.note || '').trim().slice(0, 300);
    if (!fromId || !toId || fromId === toId) throw new Error('Kaynak ve hedef farklı şirket hesapları olmalı.');
    if (!account(state, fromId) || !account(state, toId)) throw new Error('Kaynak ve hedef aktif kasa/banka hesaplarını seçin.');
    if (!validDate(date) || date > String(options.today || new Date().toISOString().slice(0, 10))) throw new Error('Devir tarihi geçerli olmalı ve gelecekte olamaz.');
    if (!reference || !requestKey) throw new Error('Tekrarlı devri önlemek için işlem referansı gerekli.');
    const prior = list(state).find(row => row.requestKey === requestKey || row.reference.toLocaleLowerCase('tr-TR') === reference.toLocaleLowerCase('tr-TR'));
    if (prior) {
      if (prior.status === 'active' && prior.requestKey === requestKey && prior.reference === reference && prior.fromAccountId === fromId && prior.toAccountId === toId && prior.date === date && prior.amountCents === amount && prior.note === note) return { transfer: prior, duplicate: true };
      throw new Error('Bu devir referansı veya tekil anahtar daha önce kullanılmış.');
    }
    if (balanceCents(state, fromId) < amount) throw new Error('Kaynak hesabın güncel bakiyesi devir için yetersiz.');
    const id = String(options.id || `cash_transfer_${Date.now()}`), at = options.at || new Date().toISOString();
    const common = { sourceId: id, transferId: id, transferReference: reference, transferRequestKey: requestKey, transferNote: note,
      date, amount: amount / 100, category: 'Hesaplar arası devir', createdAt: at, createdBy: String(options.actor || '') };
    const sourceMovement = { ...common, id: options.sourceMovementId || `${id}_out`, accountId: fromId, direction: 'out', sourceType: 'cash_transfer', transferSide: 'source', toAccountId: toId };
    const destinationMovement = { ...common, id: options.destinationMovementId || `${id}_in`, accountId: toId, direction: 'in', sourceType: 'cash_transfer', transferSide: 'destination', fromAccountId: fromId };
    const candidate = structuredClone(state);
    candidate.cashMovements.push(sourceMovement, destinationMovement);
    validateState(candidate);
    replace(state, candidate);
    return { transfer: list(state).find(row => row.id === id), duplicate: false };
  }
  function reverse(state, transferId, fields, options = {}) {
    const transfer = list(state).find(row => row.id === String(transferId || ''));
    if (!transfer) throw new Error('Hesap devri bulunamadı.');
    const reason = String(fields?.reason || '').trim().slice(0, 250), date = String(fields?.date || '');
    if (!reason || !validDate(date) || date > String(options.today || new Date().toISOString().slice(0, 10))) throw new Error('Geri alma gerekçesi ve gelecekte olmayan tarih gerekli.');
    const requestKey = String(fields?.requestKey || '').trim();
    if (!requestKey) throw new Error('Devir geri alımı için tekil işlem anahtarı gerekli.');
    const priorReversal = transfer.reversalMovements?.find(move => move.transferRequestKey === requestKey);
    if (priorReversal) {
      if (priorReversal.reversalReason === reason && priorReversal.date === date) return { ...transfer, duplicate: true };
      throw new Error('Bu geri alma anahtarı farklı bir işlemde kullanılmış.');
    }
    if (transfer.status !== 'active') throw new Error('Aktif hesap devri bulunamadı.');
    if (balanceCents(state, transfer.toAccountId) < transfer.amountCents) throw new Error('Hedef hesabın güncel bakiyesi geri alınacak tutarı karşılamıyor.');
    const at = options.at || new Date().toISOString(), common = { sourceId: transfer.id, transferId: transfer.id, transferReference: transfer.reference,
      transferRequestKey: requestKey, transferNote: reason, date, amount: transfer.amountCents / 100, category: 'Hesaplar arası devir geri alma',
      createdAt: at, createdBy: String(options.actor || ''), reversalReason: reason };
    const rows = [
      { ...common, id: options.sourceMovementId || `${transfer.id}_reverse_in`, accountId: transfer.fromAccountId, direction: 'in', sourceType: 'cash_transfer_reversal', transferSide: 'source' },
      { ...common, id: options.destinationMovementId || `${transfer.id}_reverse_out`, accountId: transfer.toAccountId, direction: 'out', sourceType: 'cash_transfer_reversal', transferSide: 'destination' }
    ];
    const candidate = structuredClone(state); candidate.cashMovements.push(...rows); validateState(candidate); replace(state, candidate);
    return list(state).find(row => row.id === transfer.id);
  }
  function validateState(state) {
    const rows = state.cashMovements || [], originals = rows.filter(row => row.sourceType === 'cash_transfer'), reversalRows = rows.filter(row => row.sourceType === 'cash_transfer_reversal');
    const groups = new Map(), reversed = new Map();
    for (const row of originals) { const id = String(row.sourceId || ''); if (!id) throw new Error('Devir kimliği eksik.'); const group = groups.get(id) || []; group.push(row); groups.set(id, group); }
    for (const row of reversalRows) { const id = String(row.sourceId || ''); if (!id) throw new Error('Devir geri alma kimliği eksik.'); const group = reversed.get(id) || []; group.push(row); reversed.set(id, group); }
    const refs = new Set(), requests = new Set(), reversalRequests = new Set(), ids = new Set();
    for (const [id, pair] of groups) {
      const source = pair.find(row => row.transferSide === 'source'), destination = pair.find(row => row.transferSide === 'destination'), amount = amountCents(source);
      if (pair.length !== 2 || !source || !destination || !id || ids.has(id) || !Number.isSafeInteger(amount) || amount <= 0 || amountCents(destination) !== amount || source.direction !== 'out' || destination.direction !== 'in' || source.accountId === destination.accountId || !account(state, source.accountId, false) || !account(state, destination.accountId, false) || source.toAccountId !== destination.accountId || destination.fromAccountId !== source.accountId || source.date !== destination.date || !validDate(source.date) || source.transferReference !== destination.transferReference || !String(source.transferReference || '').trim() || source.transferRequestKey !== destination.transferRequestKey || !String(source.transferRequestKey || '').trim()) throw new Error('Devir kaynağı ve hedef hareketi eşleşmiyor.');
      const ref = source.transferReference.toLocaleLowerCase('tr-TR'), request = source.transferRequestKey;
      if (refs.has(ref) || requests.has(request)) throw new Error('Devir referansı veya işlem anahtarı yineleniyor.'); refs.add(ref); requests.add(request); ids.add(id);
      const reversal = reversed.get(id) || [];
      if (reversal.length) {
        const reverseSource = reversal.find(row => row.transferSide === 'source'), reverseDestination = reversal.find(row => row.transferSide === 'destination');
        const reverseKey = String(reverseSource?.transferRequestKey || ''), reverseDate = reverseSource?.date;
        if (reversal.length !== 2 || !reverseSource || !reverseDestination || !reverseKey || reversalRequests.has(reverseKey) || !reverseSource.reversalReason || reverseSource.reversalReason !== reverseDestination.reversalReason || reverseSource.accountId !== source.accountId || reverseDestination.accountId !== destination.accountId || reverseSource.direction !== 'in' || reverseDestination.direction !== 'out' || amountCents(reverseSource) !== amount || amountCents(reverseDestination) !== amount || !validDate(reverseDate) || reverseDestination.date !== reverseDate || reverseDestination.transferRequestKey !== reverseKey) throw new Error('Devir geri alma çifti eksik veya tutarsız.');
        reversalRequests.add(reverseKey);
      }
    }
    for (const id of reversed.keys()) if (!groups.has(id)) throw new Error('Geri alma kaydı olmayan devre bağlı değil.');
    return state;
  }
  return { cents, validDate, balanceCents, list, record, reverse, validateState };
});
