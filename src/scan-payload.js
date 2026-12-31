(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RehberScanPayload = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const JSON_KEYS = ['serial', 'serialNumber', 'seri', 'barcode', 'code'];
  const URL_KEYS = ['serial', 'serialNumber', 'seri', 'sn', 'barcode', 'code'];
  const clean = value => (typeof value === 'string' || typeof value === 'number') ? String(value).trim() : '';
  const serialKey = value => String(value || '').trim().toUpperCase();
  const barcodeKey = value => String(value || '').trim().replace(/\s+/g, '');
  const gtinEquivalent = (left, right) => left === right || /^\d{12}$/.test(left) && right === `0${left}` || /^0\d{12}$/.test(left) && right === left.slice(1);

  function firstUnambiguous(values, source) {
    const candidates = values.map(clean).filter(Boolean);
    const unique = [...new Set(candidates)];
    if (unique.length > 1) return { value: '', source, ambiguous: true };
    return { value: unique[0] || '', source, ambiguous: false };
  }

  function extract(value) {
    const raw = clean(value);
    if (!raw) return { value: '', source: 'empty', ambiguous: false };
    if (raw.length > 512) return { value: '', source: 'oversize', ambiguous: false };
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const entries = Object.entries(parsed);
        const values = [];
        for (const key of JSON_KEYS) {
          values.push(...entries.filter(([name]) => name.toLowerCase() === key.toLowerCase()).map(([, candidate]) => candidate));
        }
        if (values.length) return firstUnambiguous(values, 'json');
      }
    } catch {}
    try {
      const url = new URL(raw);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        const values = [];
        for (const key of URL_KEYS) values.push(...url.searchParams.getAll(key));
        if (values.length) return firstUnambiguous(values, 'url');
      }
    } catch {}
    return { value: raw, source: 'plain', ambiguous: false };
  }

  function resolveSaleCode(payload, items = [], products = [], models = []) {
    const decoded = extract(payload);
    if (decoded.ambiguous) return { kind: 'ambiguous_payload', ...decoded };
    const code = decoded.value;
    if (!code) return { kind: 'unknown', ...decoded };
    const key = serialKey(code);
    if ((models || []).some(model => serialKey(model?.code) === key && key)) return { kind: 'model_code', ...decoded };

    const serialMatches = (items || []).filter(item => serialKey(item?.serial) === key && key);
    const barcodeMatches = (products || []).filter(product => gtinEquivalent(barcodeKey(code), barcodeKey(product?.barcode)) && barcodeKey(product?.barcode));
    if (serialMatches.length > 1) return { kind: 'ambiguous_serial', ...decoded };
    if (serialMatches.length === 1 && barcodeMatches.length) return { kind: 'ambiguous_code', ...decoded };
    if (serialMatches.length === 1) return { kind: 'serial', item: serialMatches[0], ...decoded };
    if (barcodeMatches.length > 1) return { kind: 'ambiguous_product', ...decoded };
    if (barcodeMatches.length === 1) return { kind: 'product', product: barcodeMatches[0], ...decoded };
    if ((products || []).some(product => [product?.sku, product?.code].some(candidate => serialKey(candidate) === key && key))) return { kind: 'product_code', ...decoded };
    return { kind: 'unknown', ...decoded };
  }

  function createScanDeduper({ now = () => Date.now(), interval = 1400 } = {}) {
    let lastText = '';
    let lastAt = 0;
    return text => {
      const value = String(text || '').trim();
      const at = now();
      if (!value || value === lastText && at - lastAt < interval) return false;
      lastText = value;
      lastAt = at;
      return true;
    };
  }

  return { extract, resolveSaleCode, createScanDeduper };
});
