(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CashLedgerCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const cents = value => {
    const amount = Number(value || 0), result = Math.round(amount * 100);
    if (!Number.isFinite(amount) || !Number.isSafeInteger(result)) throw new Error('Tutar kuruş hassasiyetinde olmalı.');
    return result;
  };
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const compare = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) ||
    String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id || '').localeCompare(String(b.id || ''));
  const isTransfer = row => ['cash_transfer', 'cash_transfer_reversal'].includes(String(row.sourceType || ''));

  function statement(account, movements, range = {}) {
    if (!account?.id) throw new Error('Hesap seçin.');
    if (range.from && !validDate(range.from) || range.to && !validDate(range.to) || range.from && range.to && range.to < range.from) throw new Error('Ekstre tarih aralığı geçersiz.');
    const rows = (movements || []).filter(row => row.accountId === account.id).slice().sort(compare);
    let running = cents(account.openingBalance);
    if (range.from) for (const row of rows) if (String(row.date || '') < range.from) running += row.direction === 'in' ? cents(row.amount) : row.direction === 'out' ? -cents(row.amount) : 0;
    const openingCents = running;
    const visible = [];
    for (const row of rows) {
      const date = String(row.date || '');
      if (!range.from || date >= range.from) {
        running += row.direction === 'in' ? cents(row.amount) : row.direction === 'out' ? -cents(row.amount) : 0;
        if ((!range.to || date <= range.to) && date) visible.push({ ...row, runningBalanceCents: running });
      }
    }
    const closingCents = visible.length ? visible.at(-1).runningBalanceCents : openingCents;
    return { openingCents, closingCents, rows: visible, inflowCents: visible.filter(row => row.direction === 'in').reduce((sum, row) => sum + cents(row.amount), 0), outflowCents: visible.filter(row => row.direction === 'out').reduce((sum, row) => sum + cents(row.amount), 0) };
  }

  function calendar({ month, planned = [], movements = [], today, currentBalance = 0 }) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) || !validDate(today)) throw new Error('Takvim ayı veya bugünün tarihi geçersiz.');
    const [year, monthNumber] = month.split('-').map(Number), count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const start = `${month}-01`, end = `${month}-${String(count).padStart(2, '0')}`;
    const validPlanned = (planned || []).map(row => ({ ...row, amountCents: Number.isSafeInteger(row.amountCents) ? row.amountCents : cents(row.amount) }))
      .filter(row => Number.isSafeInteger(row.amountCents) && row.amountCents > 0);
    const dated = validPlanned.filter(row => validDate(row.dueDate));
    const undated = validPlanned.filter(row => !validDate(row.dueDate));
    const overdue = dated.filter(row => row.dueDate < today && row.amountCents > 0);
    const days = [];
    const openingAtTodayCents = Math.round(Number(currentBalance) * 100) - (movements || []).filter(row => String(row.date || '') > today).reduce((sum, row) => sum + (row.direction === 'in' ? cents(row.amount) : row.direction === 'out' ? -cents(row.amount) : 0), 0);
    let projected = openingAtTodayCents;
    for (let index = 1; index <= count; index++) {
      const date = `${month}-${String(index).padStart(2, '0')}`;
      const actual = (movements || []).filter(row => row.date === date && !isTransfer(row));
      const scheduled = dated.filter(row => row.dueDate === date);
      const actualInCents = actual.filter(row => row.direction === 'in').reduce((sum, row) => sum + cents(row.amount), 0);
      const actualOutCents = actual.filter(row => row.direction === 'out').reduce((sum, row) => sum + cents(row.amount), 0);
      const plannedInCents = scheduled.filter(row => row.direction !== 'out').reduce((sum, row) => sum + row.amountCents, 0);
      const plannedOutCents = scheduled.filter(row => row.direction === 'out').reduce((sum, row) => sum + row.amountCents, 0);
      if (date > today) {
        const futureActual = actualInCents - actualOutCents;
        projected += futureActual + plannedInCents - plannedOutCents;
      }
      const projectedCents = date >= today ? projected + (date === today ? plannedInCents - plannedOutCents : 0) : null;
      days.push({ date, actual, planned: scheduled, actualInCents, actualOutCents, plannedInCents, plannedOutCents, projectedCents });
    }
    return { month, start, end, days, overdue, undated, plannedInCents: dated.filter(row => row.direction !== 'out' && row.dueDate >= start && row.dueDate <= end).reduce((sum, row) => sum + row.amountCents, 0), plannedOutCents: dated.filter(row => row.direction === 'out' && row.dueDate >= start && row.dueDate <= end).reduce((sum, row) => sum + row.amountCents, 0) };
  }

  function outflowBreakdown(movements) {
    const groups = new Map([['supplier', 0], ['partner', 0], ['card', 0], ['expense', 0], ['asset', 0], ['refundOut', 0], ['reversalOut', 0], ['other', 0], ['reversalIn', 0]]);
    for (const row of movements || []) {
      if (isTransfer(row)) continue;
      if (row.direction === 'in' && /reversal|reversed|undo/i.test(String(row.sourceType || ''))) { groups.set('reversalIn', groups.get('reversalIn') + cents(row.amount)); continue; }
      if (row.direction !== 'out') continue;
      const type = String(row.sourceType || '');
      if (/reversal|reversed|undo/i.test(type) || /ters kaydı|geri alma/i.test(String(row.category || ''))) { groups.set('reversalOut', groups.get('reversalOut') + cents(row.amount)); continue; }
      if (/iade|refund/i.test(String(row.category || ''))) { groups.set('refundOut', groups.get('refundOut') + cents(row.amount)); continue; }
      const key = type === 'supplier_payment' ? 'supplier' : type === 'personal_payment' ? 'partner' : type === 'company_card_payment' ? 'card' : type === 'expense_payment' ? 'expense' : type === 'asset_payment' ? 'asset' : 'other';
      groups.set(key, groups.get(key) + cents(row.amount));
    }
    return Object.fromEntries([...groups].map(([key, value]) => [key, value]));
  }

  return { cents, validDate, statement, calendar, outflowBreakdown, isTransfer };
});
