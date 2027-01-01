const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const attribution = require('../src/attribution-core.js');
const performance = require('../src/performance-core.js');
const root = path.join(__dirname, '..');

const ids = ['staff-a', 'staff-b', 'staff-c'];

test('attribution rejects duplicate, inactive or cross-organization employee IDs and invalid percentages', () => {
  assert.throws(() => attribution.normalize({ responsibleStaffId: 'outside-org' }, ids), /etkin şirket personeli/);
  assert.throws(() => attribution.normalize({ soldByStaffId: 'outside-org' }, ids), /etkin şirket personeli/);
  assert.equal(attribution.validateShares([{ staffId: 'staff-a', percent: 60 }, { staffId: 'staff-a', percent: 40 }], ids).ok, false);
  assert.equal(attribution.validateShares([{ staffId: 'staff-a', percent: 40 }], ids).ok, false);
  assert.equal(attribution.validateShares([{ staffId: 'staff-a', percent: 100 }], ids).ok, true);
  assert.equal(attribution.validateShares([{ staffId: 'staff-c', percent: 100 }], ids).ok, true);
});

test('team contribution allocation reconciles positive and negative currency cents without implicit splitting', () => {
  const shares = [{ staffId: 'staff-a', percent: 33.33 }, { staffId: 'staff-b', percent: 33.33 }, { staffId: 'staff-c', percent: 33.34 }];
  const positive = attribution.allocateCents(10001, shares);
  const negative = attribution.allocateCents(-10001, shares);
  assert.equal(positive.reduce((sum, row) => sum + row.amountCents, 0), 10001);
  assert.equal(negative.reduce((sum, row) => sum + row.amountCents, 0), -10001);
  assert.deepEqual(attribution.allocateCents(10001, []), [], 'boş pay listesi tutarı personele dağıtmaz');
});

test('attribution keeps legacy creator unknown, preserves known creator and appends the editor to assignment history', () => {
  const legacy = { id: 'old-sale', price: 100 };
  assert.equal(legacy.attribution, undefined);
  const value = attribution.normalize({ customerSource: 'reference', soldByStaffId: 'staff-b', leadStaffId: 'staff-a', responsibleStaffId: '', performedStaffIds: [], contributionShares: [], workMinutes: '' }, ids);
  const saved = attribution.apply(legacy, value, { actorId: 'auth-uid', at: '2027-01-01T10:00:00.000Z' });
  assert.equal(saved.createdByUserId, undefined, 'atama düzenleyen eski kaydın oluşturucusu yapılmaz');
  assert.equal(saved.createdAt, undefined, 'eski kayda tahmini oluşturma zamanı eklenmez');
  assert.equal(saved.updatedByUserId, 'auth-uid');
  assert.equal(saved.attribution.soldByStaffId, 'staff-b');
  assert.equal(saved.attributionHistory.at(-1).actorId, 'auth-uid');
  assert.equal(saved.attributionHistory.at(-1).at, '2027-01-01T10:00:00.000Z');
  assert.equal(saved.attribution.workMinutes, null);
  const known = attribution.apply({ ...legacy, createdByUserId: 'original-creator', createdAt: '2026-12-01T10:00:00Z' }, value, { actorId: 'different-editor', at: '2027-01-01T10:00:00.000Z' });
  assert.equal(known.createdByUserId, 'original-creator');assert.equal(known.createdAt, '2026-12-01T10:00:00Z');assert.equal(known.updatedByUserId, 'different-editor');
});

test('seller, linked return and warranty creator stay separate without adding income', () => {
  const attributionData={soldByStaffId:'staff-a',leadStaffId:'staff-b',contributionShares:[{staffId:'staff-b',percent:100}]};
  const rows=attribution.performance([
    {id:'sale-1',kind:'sale',date:'2027-01-01',stage:'completed',revenue:100,profitCents:5000,attribution:attributionData},
    {id:'return-1',kind:'return',date:'2027-01-02',stage:'completed',revenue:-100,profitCents:-5000,attribution:attributionData},
    {id:'warranty-case-1',kind:'warranty',date:'2027-01-03',status:'closed',revenue:0,createdByUserId:'staff-c',attribution:attributionData}
  ],{from:'2027-01-01',to:'2027-01-31',staffIds:ids});
  const seller=rows.find(row=>row.staffId==='staff-a'&&row.role==='seller');
  const caseCreator=rows.find(row=>row.staffId==='staff-c'&&row.role==='warranty_creator');
  assert.equal(seller.count,1);assert.equal(seller.returns,1);assert.equal(seller.revenueCents,0);assert.equal(seller.warrantyCasesSold,1);
  assert.equal(caseCreator.warrantyCasesCreated,1);assert.equal(caseCreator.count,0);assert.equal(caseCreator.revenueCents,0);
  assert.equal(rows.filter(row=>row.role==='seller').reduce((sum,row)=>sum+row.count,0),1,'bağlı garanti/iade yeni satış sayılmaz');
});

test('performance separates lead, responsible, performed and contribution roles; returns require a linked sale', () => {
  const rows = attribution.performance([
    { id: 'sale', date: '2027-01-01', kind: 'sale', stage: 'completed', revenue: 150, profitCents: 10001, attribution: { leadStaffId: 'staff-a', responsibleStaffId: 'staff-b', performedStaffIds: ['staff-c'], contributionShares: [{ staffId: 'staff-a', percent: 50 }, { staffId: 'staff-b', percent: 50 }] } },
    { id: 'return', date: '2027-01-02', kind: 'return', revenue: -20, attribution: { leadStaffId: 'staff-a' } },
    { id: 'unassigned', date: '2027-01-02', revenue: 50, attribution: {} }
  ], { from: '2027-01-01', to: '2027-01-31', staffIds: ids });
  const lead = rows.find(row => row.staffId === 'staff-a' && row.role === 'lead');
  const contribution = rows.find(row => row.staffId === 'staff-a' && row.role === 'contribution');
  assert.equal(lead.count, 1);
  assert.equal(lead.returns, 1);
  assert.equal(lead.revenueCents, 13000);
  assert.equal(contribution.profitCents, 5001);
  assert.equal(contribution.revenueCents, 7500);
  assert.equal(rows.some(row => row.staffId === 'staff-b' && row.role === 'lead'), false);
});

test('linked return changes contribution profit on the return date without counting a second job or work duration', () => {
  const attributionData = { leadStaffId:'staff-a', performedStaffIds:['staff-a'], contributionShares:[{staffId:'staff-a',percent:100}], workMinutes:45 };
  const rows = attribution.performance([
    { id:'sold', date:'2027-01-01', kind:'sale', stage:'completed', revenue:100, profitCents:5000, attribution:attributionData },
    { id:'return:r1', date:'2027-01-03', kind:'return', revenue:-100, profitCents:-5000, attribution:attributionData }
  ], { from:'2027-01-01', to:'2027-01-31', staffIds:ids });
  const contribution=rows.find(row=>row.role==='contribution');
  assert.equal(contribution.count,1);
  assert.equal(contribution.returns,1);
  assert.equal(contribution.profitCents,0);
  assert.equal(contribution.knownWorkMinutes,0,'katkı payı, kayıtlı çalışma süresini personele otomatik dağıtmaz');
  const lead=rows.find(row=>row.role==='lead');
  assert.equal(lead.count,1);assert.equal(lead.returns,1);assert.equal(lead.knownWorkMinutes,0);
  const performed=rows.find(row=>row.role==='performed');assert.equal(performed.knownWorkMinutes,1);assert.equal(performed.workMinutes,45);
});

test('period helpers use stable calendar boundaries and never invent percent change from a zero baseline', () => {
  assert.deepEqual(performance.rangeFor('week', '2027-01-06'), { from: '2027-01-04', to: '2027-01-06', label: 'Bu hafta' });
  assert.deepEqual(performance.previousRange({ from: '2027-01-01', to: '2027-01-15' }, 'month'), { from: '2026-12-01', to: '2026-12-15' });
  assert.deepEqual(performance.previousRange({ from: '2027-01-01', to: '2027-01-31' }, 'month'), { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(performance.compare(500, 0).percent, null);
  assert.equal(performance.compare(0, 0).label, 'Değişim yok');
  assert.equal(performance.inRange('2027-02-01', { from: '2027-01-01', to: '2027-01-31' }), false);
});

test('V117 UI, read projection and migration enforce opt-in attribution without historical backfill', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202701010008_staff_attribution_performance.sql'), 'utf8');
  assert.match(app, /staff\.attribution\.manage/);
  assert.match(app, /report-section-panel/);
  assert.match(app, /\[data-report-section-tab\]/);assert.match(app, /data-report-section-tab=\"\$\{id\}\"/);assert.match(app, /ArrowLeft.*ArrowRight/);
  assert.match(app, /employeePerformanceMarkup\(range\)/);
  assert.match(app, /if\(!canOpenReportSection\(activeReportSection\)\)activeReportSection='finance'/);
  assert.match(app, /soldByStaffId/);
  assert.match(app, /warrantyCasesSold/);
  assert.match(app, /data-action=\"global-scan\"/);
  assert.match(migration, /rehber_v117_attribution_valid/);
  assert.match(migration, /createdByUserId.*v_uid/);
  assert.match(migration, /updatedByUserId.*v_uid/);
  assert.match(migration, /actorId',v_uid/);
  assert.match(migration, /staff\.attribution\.view/);
  assert.match(migration, /reports\.performance\.view/);
  assert.match(migration, /CREATE TRIGGER trg_rehber_attribution_invariants/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.list_rehber_attribution_staff\(\) FROM public,anon/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.update_rehber_employee_permissions_v116\(uuid,jsonb\) FROM public,anon,authenticated/);
  assert.match(migration, /IF TG_OP='UPDATE' AND NOT v_can_view THEN/);
  assert.match(migration, /jsonb_object_keys\(p_attribution\)/);
  assert.match(migration, /soldByStaffId/);
  assert.match(migration, /'warrantyCases'/);
  assert.doesNotMatch(migration, /coalesce\(v_old_row->'createdByUserId',to_jsonb\(v_uid::text\)\)/);
  assert.equal((migration.match(/^BEGIN;$/gmi) || []).length, 1);
  assert.equal((migration.match(/^COMMIT;$/gmi) || []).length, 1);
  assert.doesNotMatch(migration, /\b(drop table|truncate|delete from)\b/i);
});

test('V117 core assets are included in web, service worker, local server and iOS asset manifest', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const mobile = fs.readFileSync(path.join(root, 'scripts/build-mobile-assets.mjs'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  for (const asset of ['attribution-core.js', 'performance-core.js']) {
    assert.match(index, new RegExp(`src/${asset.replace('.', '\\.')}\\?v=2`));
    assert.match(worker, new RegExp(`/src/${asset.replace('.', '\\.')}\\?v=2`));
    assert.ok(mobile.includes(`'src/${asset}'`));
    assert.ok(server.includes(`'/src/${asset}'`));
  }
  assert.match(index, /src\/app\.js\?v=125/);
  assert.match(worker, /rehber-oto-shell-v125/);
  assert.match(styles, /dashboard-performance/);
  assert.match(styles, /\.dashboard-overview > :not\(\.mobile-home-panel\):not\(\.dashboard-attention\):not\(\.dashboard-performance\)/);
});
