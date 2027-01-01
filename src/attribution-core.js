(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RehberAttributionCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SOURCES = ['google', 'reference', 'existing_customer', 'direct', 'other', 'unknown'];
  const cleanIds = value => [...new Set((Array.isArray(value) ? value : []).map(id => String(id || '').trim()).filter(Boolean))];
  const cents = value => Math.round((Number(value) || 0) * 100);
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

  function validateShares(rows, activeStaffIds = []) {
    const staff = new Set(cleanIds(activeStaffIds));
    const supplied = (Array.isArray(rows) ? rows : []).filter(row => String(row?.staffId || '').trim() || String(row?.percent ?? '').trim() !== '');
    if (!supplied.length) return { ok: true, shares: [], totalPercent: 0 };
    const seen = new Set();
    const shares = [];
    let total = 0;
    for (const row of supplied) {
      const staffId = String(row?.staffId || '').trim();
      const percent = Number(row?.percent);
      if (!staff.has(staffId)) return { ok: false, reason: 'Ekip payı yalnız etkin şirket personeline verilebilir.' };
      if (seen.has(staffId)) return { ok: false, reason: 'Aynı kişi ekip payında iki kez seçilemez.' };
      if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return { ok: false, reason: 'Ekip katkı yüzdesi 0 ile 100 arasında olmalı.' };
      seen.add(staffId); total = Math.round((total + percent) * 100) / 100; shares.push({ staffId, percent });
    }
    if (Math.abs(total - 100) > 0.0001) return { ok: false, reason: 'Ekip payı girildiyse yüzdelerin toplamı %100 olmalı.' };
    return { ok: true, shares, totalPercent: total };
  }

  function normalize(fields = {}, activeStaffIds = []) {
    const allowed = new Set(cleanIds(activeStaffIds));
    const picked = [...new Set([fields.soldByStaffId, fields.leadStaffId, fields.responsibleStaffId, ...(fields.performedStaffIds || [])].map(value => String(value || '').trim()).filter(Boolean))];
    if (picked.some(id => !allowed.has(id))) throw new Error('Atama yalnız etkin şirket personeline yapılabilir.');
    const source = SOURCES.includes(String(fields.customerSource || '')) ? String(fields.customerSource) : 'unknown';
    const shares = validateShares(fields.contributionShares || [], activeStaffIds);
    if (!shares.ok) throw new Error(shares.reason);
    const workMinutes = String(fields.workMinutes ?? '').trim() === '' ? null : Number(fields.workMinutes);
    if (workMinutes !== null && (!Number.isInteger(workMinutes) || workMinutes < 0 || workMinutes > 100000)) throw new Error('Gerçek çalışma dakikası 0 ile 100000 arasında tam sayı olmalı.');
    return {
      customerSource: source,
      soldByStaffId: String(fields.soldByStaffId || '').trim() || '',
      leadStaffId: String(fields.leadStaffId || '').trim() || '',
      responsibleStaffId: String(fields.responsibleStaffId || '').trim() || '',
      performedStaffIds: cleanIds(fields.performedStaffIds),
      contributionShares: shares.shares,
      workMinutes
    };
  }

  function apply(record, next, { actorId = '', at = new Date().toISOString(), reason = '' } = {}) {
    const before = record.attribution || { customerSource: 'unknown', leadStaffId: '', responsibleStaffId: '', performedStaffIds: [], contributionShares: [], workMinutes: null };
    const changed = JSON.stringify(before) !== JSON.stringify(next);
    const history = Array.isArray(record.attributionHistory) ? [...record.attributionHistory] : [];
    if (changed) history.push({ before, after: next, reason: String(reason || '').trim(), actorId: String(actorId || ''), at });
    const updated = {
      ...record,
      attribution: next,
      attributionHistory: history,
      updatedByUserId: String(actorId || ''),
      updatedAt: at
    };
    // Never infer the historical creator of a legacy record from the person editing its attribution.
    return updated;
  }

  function allocateCents(totalCents, shares) {
    const validated = validateShares(shares, (shares || []).map(row => row.staffId));
    if (!validated.ok) throw new Error(validated.reason);
    if (!validated.shares.length) return [];
    const total = Math.round(Number(totalCents));
    if (!Number.isSafeInteger(total)) throw new Error('Paylaştırılacak tutar kuruş olarak geçerli olmalı.');
    const sign = total < 0 ? -1 : 1, absolute = Math.abs(total);
    let used = 0;
    return validated.shares.map((row, index) => {
      const amountCents = index === validated.shares.length - 1 ? absolute - used : Math.round(absolute * row.percent / 100);
      used += amountCents;
      return { staffId: row.staffId, percent: row.percent, amountCents: amountCents * sign };
    });
  }

  function performance(records = [], { from = '', to = '', staffIds = [] } = {}) {
    const allowed = new Set(cleanIds(staffIds));
    const rows = records.filter(record => (!from || String(record.date || record.completedAt || '').slice(0, 10) >= from) && (!to || String(record.date || record.completedAt || '').slice(0, 10) <= to));
    const byStaff = new Map();
    const add = (staffId, role, record) => {
      if (!staffId || allowed.size && !allowed.has(staffId)) return;
      const key = `${staffId}:${role}`;
      const value = byStaff.get(key) || { staffId, role, count: 0, revenueCents: 0, profitCents: 0, completed: 0, open: 0, workMinutes: 0, knownWorkMinutes: 0 };
      if (record.kind === 'warranty') {
        if (role === 'seller') value.warrantyCasesSold = (value.warrantyCasesSold || 0) + 1;
        if (role === 'warranty_creator') value.warrantyCasesCreated = (value.warrantyCasesCreated || 0) + 1;
        byStaff.set(key, value);
        return;
      }
      if (record.kind === 'return') value.returns = (value.returns || 0) + 1;
      else { value.count++; if (record.stage === 'completed' || record.status === 'completed') value.completed++; else value.open++; }
      value.revenueCents += cents(record.revenue);
      byStaff.set(key, value);
    };
    for (const record of rows) {
      const attribution = record.attribution || {};
      if (record.kind === 'sale' || record.kind === 'return') add(attribution.soldByStaffId, 'seller', record);
      if (record.kind === 'warranty') {
        add(attribution.soldByStaffId, 'seller', record);
        add(record.createdByUserId, 'warranty_creator', record);
        continue;
      }
      add(attribution.leadStaffId, 'lead', record);
      add(attribution.responsibleStaffId, 'responsible', record);
      const performedIds=cleanIds(attribution.performedStaffIds);
      for (const id of performedIds) add(id, 'performed', record);
      // A record-level measured duration is person-specific only when exactly one worker is recorded.
      // Shared jobs are left unattributed until an explicit per-person duration model exists.
      if(record.kind!=='return'&&Number.isInteger(attribution.workMinutes)&&performedIds.length===1&&(!allowed.size||allowed.has(performedIds[0]))){
        const key=`${performedIds[0]}:performed`,value=byStaff.get(key)||{staffId:performedIds[0],role:'performed',count:0,revenueCents:0,profitCents:0,completed:0,open:0,workMinutes:0,knownWorkMinutes:0};
        value.workMinutes+=attribution.workMinutes;value.knownWorkMinutes++;byStaff.set(key,value);
      }
      if (Array.isArray(attribution.contributionShares) && attribution.contributionShares.length) {
        const revenueShares = Number.isFinite(Number(record.revenue)) ? allocateCents(cents(record.revenue), attribution.contributionShares) : [];
        const profitShares = Number.isSafeInteger(record.profitCents) ? new Map(allocateCents(record.profitCents, attribution.contributionShares).map(row => [row.staffId, row.amountCents])) : new Map();
        for (const share of attribution.contributionShares) {
          const key = `${share.staffId}:contribution`;
          const value = byStaff.get(key) || { staffId: share.staffId, role: 'contribution', count: 0, revenueCents: 0, profitCents: 0, completed: 0, open: 0, workMinutes: 0, knownWorkMinutes: 0 };
          if(record.kind==='return')value.returns=(value.returns||0)+1;else value.count++;
          value.profitCents += profitShares.get(share.staffId) || 0;
          value.revenueCents += revenueShares.find(row => row.staffId === share.staffId)?.amountCents || 0;
          byStaff.set(key, value);
        }
      }
    }
    return [...byStaff.values()].sort((a, b) => a.staffId.localeCompare(b.staffId) || a.role.localeCompare(b.role));
  }

  return { SOURCES, validDate, validateShares, normalize, apply, allocateCents, performance };
});
