(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RehberPerformanceCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
  const key = date => date.toISOString().slice(0, 10);
  const shift = (date, days) => { const value = new Date(`${date}T00:00:00Z`); value.setUTCDate(value.getUTCDate() + days); return key(value); };

  function rangeFor(period, today, custom = {}) {
    if (!valid(today)) throw new Error('Geçerli bir tarih gerekli.');
    if (period === 'all') return { from: '', to: '', label: 'Tüm dönem' };
    if (period === 'custom') {
      if (custom.from && !valid(custom.from) || custom.to && !valid(custom.to) || custom.from && custom.to && custom.to < custom.from) throw new Error('Özel tarih aralığını kontrol edin.');
      return { from: custom.from || '', to: custom.to || '', label: 'Özel dönem' };
    }
    if (period === 'today') return { from: today, to: today, label: 'Bugün' };
    if (period === 'week') {
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
      const mondayOffset = (weekday + 6) % 7;
      return { from: shift(today, -mondayOffset), to: today, label: 'Bu hafta' };
    }
    const [year, month] = today.split('-').map(Number);
    const from = `${year}-${String(month).padStart(2, '0')}-01`;
    return { from, to: today, label: 'Bu ay' };
  }

  function previousRange(range, period = '') {
    if (!range?.from || !range?.to) return null;
    if (period === 'today') { const previous = shift(range.from, -1); return { from: previous, to: previous }; }
    if (period === 'week') { const from = shift(range.from, -7); return { from, to: shift(range.to, -7) }; }
    if (period === 'month') {
      const [year, month] = range.from.split('-').map(Number), previousLast = new Date(Date.UTC(year, month - 1, 0));
      const sameDay = Number(String(range.to).slice(-2));
      return { from: key(new Date(Date.UTC(previousLast.getUTCFullYear(), previousLast.getUTCMonth(), 1))), to: key(new Date(Date.UTC(previousLast.getUTCFullYear(), previousLast.getUTCMonth(), Math.min(sameDay, previousLast.getUTCDate())))) };
    }
    const length = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86400000) + 1;
    return { from: shift(range.from, -length), to: shift(range.from, -1) };
  }

  function compare(current, previous) {
    const a = Number(current), b = Number(previous);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { delta: null, percent: null, label: 'Karşılaştırma yok' };
    const delta = Math.round((a - b) * 100) / 100;
    return { delta, percent: b === 0 ? null : Math.round(delta / Math.abs(b) * 1000) / 10, label: b === 0 ? (a === 0 ? 'Değişim yok' : 'Önceki dönem sıfır') : `${delta >= 0 ? '+' : ''}${Math.round(delta / Math.abs(b) * 1000) / 10}%` };
  }

  function inRange(date, range) { const value = String(date || '').slice(0, 10); return valid(value) && (!range?.from || value >= range.from) && (!range?.to || value <= range.to); }
  function chartBuckets(records, range, count = 6, dateOf = row => row.date, amountOf = row => row.amount) {
    if (!range?.from || !range?.to || !valid(range.from) || !valid(range.to)) return [];
    const span = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86400000) + 1;
    const bucketCount = Math.max(1, Math.min(count, span));
    const buckets = Array.from({ length: bucketCount }, (_, index) => {
      const start = Math.floor(index * span / bucketCount), end = Math.floor((index + 1) * span / bucketCount) - 1;
      return { from: shift(range.from, start), to: shift(range.from, Math.max(start, end)), total: 0, count: 0 };
    });
    for (const row of records || []) {
      const date = String(dateOf(row) || '').slice(0, 10); if (!inRange(date, range)) continue;
      const index = Math.min(bucketCount - 1, Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86400000 / span * bucketCount));
      const amount = Number(amountOf(row)); if (Number.isFinite(amount)) { buckets[index].total = Math.round((buckets[index].total + amount) * 100) / 100; buckets[index].count++; }
    }
    return buckets;
  }
  return { rangeFor, previousRange, compare, inRange, chartBuckets };
});
