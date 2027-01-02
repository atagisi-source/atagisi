const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const PartnerRepaymentCore = require('../src/partner-repayment-core.js');
const DepartmentLedgerCore = require('../src/department-ledger-core.js');
const CashTransferCore = require('../src/cash-transfer-core.js');
const RehberPerformanceCore = require('../src/performance-core.js');
const RehberAttributionCore = require('../src/attribution-core.js');

function app() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  let instrumented = source.replace('  bindImport(); render();', '  bindImport(); render = () => {}; toast = () => {}; printDocument = (title,body) => printedReports.push({title,body}); globalThis.testApi = { db, currentUser, layout, nav, dashboardView, reportsView, suppliersView, workOrdersView, customersView, settingsView, paymentMethodTotals, reportScrapForecast, physicalStockGrossValue, exportReportCsv, printReportSummary, getDb: () => db, setWorkspaceView: (kind,value) => { if(kind===\'inventory\') inventoryWorkspaceView=value; if(kind===\'sales\') salesWorkspaceView=value; if(kind===\'operations\') operationsWorkspaceView=value; }, setActiveView: value => { activeView=value; }, setReportSection: value => { activeReportSection=value; }, selectReportSection: setReportSection, getReportSection: () => activeReportSection, setRole: (role,permissions=null) => { currentUser.role=role; currentUser.permissions=permissions; }, hasPermission, canPerform, canViewFeature, canPerformFeature, permissionsForRole, permissionEditorMarkup, permissionValuesFromEditor, syncPermissionEditor, setWorkOrderMobileFilter: value => { workOrderMobileFilter=value; }, setWarrantyFilter: value => { warrantyQueueFilter=value; }, setWarrantySearch: value => { warrantyQueueSearch=value; }, save, normalize, validateBackupCandidate, importBackupData, modelFields, modelDuplicate, balance, agingBuckets, customerAging, supplierAging, recordCustomerCollection, submitQuickCustomerCollection, openCustomerCollection, customerDetail, partnerBalance, partnerFixedAssetPaymentTotal, financialPaid, financialRemaining, recordFinancialPayment, openFinancialPayment, openFinancialEntry, partnerPaidTotal, invoiceFundingSummary, invoiceFundingReconciliation, recordPurchaseInvoiceFunding, recordPurchaseInvoiceFundingBatch, reversePurchaseInvoiceFundingBatch, confirmDepartmentFunding, openPurchaseInvoiceFundingBatch, openDepartmentFundingClose, reversePurchaseInvoiceFunding, supplierBalance, supplierPaidBreakdown, supplierPaidTotal, pendingRemaining, pendingReceiptEstimate, updatePendingEstimate, recordPendingReceipt, undoPendingReceipt, recordPurchaseInvoice, purchaseInvoiceDetail, openPurchaseInvoiceFunding, markPurchaseInvoicePaid, recordPriceDifference, recordPriceDifferenceReceipt, reversePriceDifferenceReceipt, reversePriceDifference, priceDifferenceSettlement, currentItemGrossCost, currentSaleCost, supplierOpenDebts, undoPurchaseInvoice, recordSale, recordSaleBatch, recordQuickWorkOrder, appendInventoryConsumption, applyTransactionReversal, batteryForSerial, productForBarcode, businessProductStock, financeIncomeTotals, financeSupplierReconciliation, financeExpenseTotals, financeExpenseCategoryRows, receiveOldBattery, disposeScrap, undoScrapDisposal, undoScrapReceipt, reverseTransaction, serviceBillable, calculateTotals, calculateSaleTotals, saleTaxAfterOldBattery, recordedSaleTaxAfterOldBattery, netPurchaseCost, calculateWeightedStockAverage, stockPlanning, suggestedSalePriceForMargin, findVartaStockModel, netProfitReport, partnerExpenseBreakdown, updateWorkOrderExpenseLinks, showWorkOrder, openWorkOrderExpenseLink, setAppearance: setAppearancePreference, getAppearance: () => appearancePreference, workOrderTotals, appointmentCapacityState, activeServiceWorkOrders, appointmentDaySummary, appointmentMonthDates, setAppointmentCalendarDate, appointmentsView, setAppointmentDate: day => { appointmentSelectedDate = day; appointmentCalendarMonth = day.slice(0,7); }, addMonths, customerFigures, warrantyIsActive, warrantyStatuses, warrantyTransitions, warrantyCaseStatus, warrantyCaseIsOpen, warrantyCaseForReplacement, warrantyCaseForHeldItem, itemSaleAvailable, itemPhysicalStock, warrantyCoverageAt, validWarrantyDate, warrantyCaseAge, warrantyQueueRows, warrantyCaseFinancialSummary, createWarrantyCase, updateWarrantyCaseDetails, transitionWarrantyCase, warrantyView, openWarrantyCase, openWarrantyTransition, showWarrantyCase, today, matchesInventory, inventoryView, quickView, salesHistoryView, salesView, servicesView, operationsView, customerIdentityMatches, cashView, cashAccountBalance, cashStatementData, cashPlannedRows, cashFlowData, financeOverviewTotals, financeOverviewMarkup, recordCashTransfer, reverseCashTransfer, openCashTransfer, undoCashTransfer, cashTransferPanelMarkup, departmentLedgerPanelMarkup, departmentLedgerCashSummaryMarkup, departmentLedgerReportMarkup, recordDepartmentLedgerEntry, settleDepartmentLedgerEntry, payDepartmentLedgerEntry, reversePaidDepartmentLedgerSettlement, linkDepartmentLedgerFunding, unlinkDepartmentLedgerFunding, reverseDepartmentLedgerEntry, reverseDepartmentLedgerSettlement, companyCardPanelMarkup, partnerPlans, partnerRepaymentPlanSummary, createPartnerRepaymentPlan, updatePartnerRepaymentPlan, recordPartnerRepayment, reversePartnerRepaymentPlan, openPartnerRepaymentPlan, openPartnerRepaymentPlanDates, openPartnerRepayment, undoPartnerPayment, companyCardPaymentSummary, companyInvoiceRemainingCents, companyCardInstallmentRemainingCents, registerCompanyCard, recordCompanyCardCharge, updateCompanyCardInstallments, recordCompanyCardPayment, reverseCompanyCardPayment, setReportPeriod: (from,to) => { reportFrom=from; reportTo=to; }, setQuery: value => { query = value; } };');
  assert.notEqual(instrumented, source);
  instrumented = instrumented.replace('customersView, settingsView', 'customersView, customerCorrectionMarkup, settingsView');
  instrumented = instrumented.replace('dashboardView, reportsView', 'dashboardView, performanceDashboardMarkup, employeePerformanceMarkup, reportsView');
  instrumented = instrumented.replace('setQuery: value => { query = value; }', 'setQuery: value => { query = value; }, setCashFlowMonth: value => { cashFlowMonth=value; cashFlowSelectedDate=`${value}-15`; }, setAttributionStaff: rows => { attributionStaffCache=rows; attributionStaffCacheAt=Date.now(); }');
  instrumented = instrumented.replace('recordFinancialPayment, openFinancialPayment, openFinancialEntry', 'recordFinancialPayment, openFinancialPayment, undoFinancialPayment, openFinancialEntry');
  instrumented = instrumented.replace('cashStatementData, cashPlannedRows, cashFlowData, financeOverviewTotals', 'cashStatementData, cashPlannedRows, cashFlowData, cashFlowMarkup, financeOverviewTotals');
  const values = new Map();
  const savedEvents = [];
  const documentListeners = [];
  const documentElement = { dataset: {}, style: {} };
  const systemColorScheme = { matches: false, listeners: [], addEventListener(type, callback) { if (type === 'change') this.listeners.push(callback); }, addListener(callback) { this.listeners.push(callback); } };
  const printedReports = [], downloadBlobs = [], downloads = [];
  const modalNodes = [];
  class TestBlob { constructor(parts, options) { this.parts = parts; this.type = options?.type || ''; } async text() { return this.parts.join(''); } }
  const makeElement = () => { const element = { href: '', download: '', className: '', innerHTML: '', handlers: {}, classList: { add() {} }, addEventListener(type, callback) { this.handlers[type] = callback; }, get firstElementChild() { return this.innerHTML ? { innerHTML: this.innerHTML } : null; }, querySelector(selector) { if (selector === '.form-actions') { this.footer ||= { before: node => { this.fundingPanel = node; } }; return this.footer; } if (selector === '#workorder-expense-link-form') { this.form ||= { submitHandler: null, inputs: [], addEventListener(type, callback) { if (type === 'submit') this.submitHandler = callback; }, querySelectorAll() { return this.inputs; } }; return this.form; } if (selector === '[data-action="workorder-expense-link"]') { this.expenseLink ||= makeElement(); return this.expenseLink; } return null; }, querySelectorAll() { return []; }, remove() { this.removed = true; }, click() { this.handlers.click?.({ target: this, currentTarget: this, preventDefault() {} }); downloads.push({ href: this.href, download: this.download }); } }; return element; };
  const context = { document: { documentElement, addEventListener: (type, callback, options) => documentListeners.push({ type, callback, options }), createElement: makeElement, body: { append: node => modalNodes.push(node) } }, systemColorScheme, URL: { createObjectURL: blob => { downloadBlobs.push(blob); return `blob:test-${downloadBlobs.length}`; }, revokeObjectURL: () => {} }, Blob: TestBlob, setTimeout: () => 0, printedReports, window: { isSecureContext: true, matchMedia: () => systemColorScheme, dispatchEvent: event => savedEvents.push(event), addEventListener: () => {}, print: () => {} }, CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail; } }, InvoiceCore: require('../src/invoice-core.js'), InvoiceFundingCore: require('../src/invoice-funding-core.js'), CashTransferCore: require('../src/cash-transfer-core.js'), DepartmentLedgerCore, CashLedgerCore: require('../src/cash-ledger-core.js'), PartnerRepaymentCore: require('../src/partner-repayment-core.js'), RehberPerformanceCore, RehberAttributionCore, localStorage: { getItem: key => values.get(key) ?? null, setItem: (key,value) => values.set(key,String(value)), removeItem: key => values.delete(key) }, confirm: () => true, prompt: () => 'Yanlış teslim', structuredClone, Intl, Date, Math, Number, String, Array, Object, JSON };
  vm.createContext(context);
  vm.runInContext(instrumented, context);
  context.testApi.getEffectiveAppearance = () => documentElement.dataset.themeEffective;
  context.testApi.setSystemAppearance = dark => { systemColorScheme.matches = Boolean(dark); systemColorScheme.listeners.forEach(listener => listener({ matches: Boolean(dark) })); };
  context.testApi.storage = values;
  context.testApi.savedEvents = savedEvents;
  context.testApi.documentListeners = documentListeners;
  context.testApi.printedReports = printedReports;
  context.testApi.downloadBlobs = downloadBlobs;
  context.testApi.downloads = downloads;
  context.testApi.modalNodes = modalNodes;
  return context.testApi;
}

function cardFixture() {
  const a=app();a.setRole('admin');const db=a.getDb(),today=a.today(),[year,month,day]=today.split('-').map(Number),dueMonth=month===12?1:month+1,dueYear=month===12?year+1:year,firstDueDate=`${dueYear}-${String(dueMonth).padStart(2,'0')}-${String(Math.min(day,28)).padStart(2,'0')}`;
  db.suppliers=[{id:'karat',name:'Karat · sentetik'}];db.purchaseInvoices=[{id:'paid-4878',supplierId:'karat',invoiceNo:'DKE2026000004878',date:today,payment:'paid',totals:{total:11801758},priceDifferences:[]},{id:'paid-5005',supplierId:'karat',invoiceNo:'DKE2026000005005',date:today,payment:'paid',totals:{total:1016377},priceDifferences:[]}];db.items=[];db.sales=[];db.payments=[];db.cashAccounts=[{id:'bank-main',name:'Banka · test',kind:'Banka',openingBalance:300000,active:true}];db.cashMovements=[];db.supplierPayments=[];db.companyCards=[];db.companyCardCharges=[];db.companyCardPayments=[];
  const card=a.registerCompanyCard({name:'Şirket kartı · sentetik',bank:'Banka · sentetik',last4:'1234',creditLimit:'200000',statementDay:'20',paymentDay:'10'});
  return {a,db,card,today,firstDueDate};
}

test('şirket kartı iki ödenmiş alış faturasını 5 eşit taksitle bağlar; alış, kâr ve banka bakiyesi değişmez',()=>{
  const {a,db,card,today,firstDueDate}=cardFixture(),incomeBefore=JSON.stringify(a.financeIncomeTotals({from:today,to:today})),profitBefore=JSON.stringify(a.netProfitReport()),cashBefore=a.getDb().cashAccounts[0].openingBalance;
  const charge=a.recordCompanyCardCharge({cardId:card.id,reference:'EXTRE-TEST-001',date:today,amount:'128181.35',installmentCount:'5',firstDueDate,invoiceIds:['paid-4878','paid-5005'],feeAmount:'0',interestAmount:'0'});
  assert.equal(charge.amount,128181.35);assert.equal(charge.invoiceAllocations.reduce((sum,row)=>sum+row.amount,0),128181.35);assert.equal(charge.installments.length,5);assert.deepEqual(charge.installments.map(row=>row.amount),Array(5).fill(25636.27));assert.equal(charge.installments.reduce((sum,row)=>sum+Math.round(row.amount*100),0),12818135);
  assert.equal(db.supplierPayments.length,2);assert.deepEqual(db.supplierPayments.map(row=>row.amount).sort((x,y)=>x-y),[10163.77,118017.58]);assert.ok(db.supplierPayments.every(row=>row.paymentMethod==='company_card'&&row.companyCardChargeId===charge.id));assert.equal(db.cashMovements.length,0);assert.equal(a.getDb().cashAccounts[0].openingBalance,cashBefore);assert.equal(a.supplierBalance('karat'),0);assert.equal(JSON.stringify(a.financeIncomeTotals({from:today,to:today})),incomeBefore);assert.equal(JSON.stringify(a.netProfitReport()),profitBefore);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).outstanding,128181.35);
  assert.throws(()=>a.recordCompanyCardCharge({cardId:card.id,reference:'EXTRE-TEST-001',date:today,amount:'128181.35',installmentCount:'5',firstDueDate,invoiceIds:['paid-4878','paid-5005']}),/referansı/);assert.throws(()=>a.recordCompanyCardCharge({cardId:card.id,reference:'EXTRE-TEST-002',date:today,amount:'128181.35',installmentCount:'5',firstDueDate,invoiceIds:['paid-4878','paid-5005']}),/daha önce şirket kartına/);
});

test('V108: bilinmeyen taksit vadeleri açık kalır, sonradan eklenir ve gerçek ödeme tarihiyle ödenebilir',async()=>{
  const {a,db,card,today}=cardFixture(),cashBefore=a.cashAccountBalance('bank-main'),chargeDate='2026-12-15';db.purchaseInvoices[0].date='2026-12-19';db.purchaseInvoices[1].date='2026-12-24';
  const charge=a.recordCompanyCardCharge({cardId:card.id,reference:'VADE-BEKLIYOR-001',date:chargeDate,amount:'128181.35',installmentCount:5,firstDueDate:'',invoiceIds:['paid-4878','paid-5005']});
  assert.equal(charge.date,chargeDate);assert.equal(db.purchaseInvoices[0].date,'2026-12-19');assert.equal(db.purchaseInvoices[1].date,'2026-12-24');assert.deepEqual(db.supplierPayments.map(row=>row.date),[chargeDate,chargeDate]);assert.equal(db.supplierPayments.length,2);assert.equal(db.cashMovements.length,0);assert.equal(charge.firstDueDate,null);assert.equal(charge.installments.length,5);assert.deepEqual(charge.installments.map(row=>row.dueDate),Array(5).fill(null));assert.deepEqual(charge.installments.map(row=>row.amount),Array(5).fill(25636.27));assert.equal(charge.installments.reduce((sum,row)=>sum+Math.round(row.amount*100),0),12818135);
  assert.equal(a.companyCardPaymentSummary({from:today,to:today}).overdue,0);assert.match(a.companyCardPanelMarkup(false),/Vade bilgisi bekleniyor/);
  const backup=structuredClone(db);backup.expenseCategories=[];backup.assetCategories=[];assert.doesNotThrow(()=>a.validateBackupCandidate(backup));
  const payment=a.recordCompanyCardPayment({cardId:card.id,accountId:'bank-main',date:chargeDate,requestKey:'unknown-due-payment-1',allocations:[{installmentId:charge.installments[0].id,amount:'5000.00'}]});assert.equal(payment.date,chargeDate);assert.equal(payment.amount,5000);assert.equal(db.cashMovements.length,1);assert.equal(a.cashAccountBalance('bank-main'),cashBefore-5000);assert.equal(a.companyCardPaymentSummary().overdue,0);
  const edited=charge.installments.map((row,index)=>({...row,dueDate:index===0?today:''}));a.updateCompanyCardInstallments(charge.id,edited);assert.equal(charge.firstDueDate,today);assert.equal(charge.installments[0].dueDate,today);assert.deepEqual(charge.installments.slice(1).map(row=>row.dueDate),Array(4).fill(null));assert.equal(a.companyCardInstallmentRemainingCents(charge.installments[0]),2563627-500000);
  assert.throws(()=>a.updateCompanyCardInstallments(charge.id,charge.installments.map((row,index)=>({...row,dueDate:index===0?'2026-02-30':''}))),/bilinen taksit tarihi geçerli olmalı/);
  a.setReportSection('suppliers');const report=a.reportsView();assert.match(report,/Vade bilgisi bekleniyor/);assert.match(report,/Vade bilgisi bekleyen taksit/);assert.doesNotMatch(report,/Vadesi geçti/);a.setReportPeriod(chargeDate,chargeDate);a.exportReportCsv();const csv=await a.downloadBlobs.at(-1).text();assert.match(csv,/128181\.35/);assert.match(csv,/Vade bilgisi bekleniyor/);assert.match(csv,/Vade bilgisi bekleyen taksit/);assert.match(csv,/Vade bilgisi bekleyen taksit adedi/);a.printReportSummary();assert.match(a.printedReports.at(-1)?.body||'',/Vade bilgisi bekleniyor/);assert.match(a.printedReports.at(-1)?.body||'',/128\.181,35/);assert.match(a.printedReports.at(-1)?.body||'',/5\.000,00/);
  const legacy=cardFixture();legacy.a.recordCompanyCardCharge({cardId:legacy.card.id,reference:'V107-LEGACY-001',date:legacy.today,amount:'100.00',installmentCount:2,firstDueDate:legacy.firstDueDate});const legacyBackup=structuredClone(legacy.db);legacyBackup.expenseCategories=[];legacyBackup.assetCategories=[];assert.doesNotThrow(()=>legacy.a.validateBackupCandidate(legacyBackup));
});

test('şirket kartı taksit ödemesi yalnız seçili bankadan çıkar, kısmi ödeme/idempotency ve geri alma denetlenir',()=>{
  const {a,db,card,today,firstDueDate}=cardFixture(),charge=a.recordCompanyCardCharge({cardId:card.id,reference:'BANKA-TEST-01',date:today,amount:'128181.35',installmentCount:'5',firstDueDate,invoiceIds:['paid-4878','paid-5005']}),cashBefore=a.cashAccountBalance('bank-main'),profitBefore=JSON.stringify(a.netProfitReport()),incomeBefore=JSON.stringify(a.financeIncomeTotals({from:today,to:today}));
  const payment=a.recordCompanyCardPayment({cardId:card.id,accountId:'bank-main',date:today,requestKey:'synthetic-request-1',allocations:[{installmentId:charge.installments[0].id,amount:'5000.00'},{installmentId:charge.installments[1].id,amount:'10636.27'}]});assert.equal(payment.amount,15636.27);assert.equal(a.cashAccountBalance('bank-main'),cashBefore-15636.27);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).outstanding,112545.08);assert.equal(db.cashMovements.length,1);assert.equal(db.cashMovements[0].direction,'out');assert.equal(db.cashMovements[0].sourceType,'company_card_payment');assert.equal(a.supplierBalance('karat'),0);assert.equal(JSON.stringify(a.financeIncomeTotals({from:today,to:today})),incomeBefore);assert.equal(JSON.stringify(a.netProfitReport()),profitBefore);
  assert.equal(a.recordCompanyCardPayment({cardId:card.id,accountId:'bank-main',date:today,requestKey:'synthetic-request-1',allocations:[{installmentId:charge.installments[0].id,amount:'5000.00'}]}).id,payment.id);assert.equal(db.companyCardPayments.length,1);assert.equal(db.cashMovements.length,1);
  assert.throws(()=>a.recordCompanyCardPayment({cardId:card.id,accountId:'bank-main',date:today,requestKey:'too-much',allocations:[{installmentId:charge.installments[0].id,amount:'30000.00'}]}),/kalan tutarı aşamaz/);assert.throws(()=>a.recordCompanyCardPayment({cardId:card.id,accountId:'no-account',date:today,requestKey:'bad-account',allocations:[{installmentId:charge.installments[0].id,amount:'1.00'}]}),/banka hesabı seçin/);
  a.reverseCompanyCardPayment(payment.id,{reason:'Sentetik geri alma denemesi',date:today});assert.equal(a.cashAccountBalance('bank-main'),cashBefore);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).outstanding,128181.35);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).bankPayments,15636.27);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).bankReversals,15636.27);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).bankNet,0);assert.equal(db.cashMovements.length,2);assert.equal(db.cashMovements[1].direction,'in');assert.throws(()=>a.reverseCompanyCardPayment(payment.id,{reason:'ikinci kez',date:today}),/daha önce geri alınmış/);
});

test('vadeli faturanın kartla kapanması tedarikçi borcunu azaltır; masraf/faiz takside ayrı kalır ve farklı kart bağımsızdır',()=>{
  const {a,db,card,today,firstDueDate}=cardFixture();db.purchaseInvoices.push({id:'credit-1',supplierId:'karat',invoiceNo:'CREDIT-SYN-01',date:today,payment:'credit',totals:{total:9718681},priceDifferences:[]});db.items.push({id:'credit-item-1',serial:'SYN-CREDIT-1',supplierId:'karat',purchaseInvoiceId:'credit-1',purchasePayment:'credit',costPrice:97186.81,status:'stock'});assert.equal(a.supplierBalance('karat'),97186.81);
  const second=a.registerCompanyCard({name:'Yedek · sentetik',bank:'Başka banka · sentetik'}),charge=a.recordCompanyCardCharge({cardId:second.id,reference:'CREDIT-CHARGE-1',date:today,amount:'97186.81',installmentCount:'3',firstDueDate,invoiceIds:['credit-1'],feeAmount:'12.50',interestAmount:'8.00'});assert.equal(a.supplierBalance('karat'),0);assert.equal(db.supplierPayments.length,1);assert.equal(db.cashMovements.length,0);assert.equal(charge.installments.reduce((sum,row)=>sum+Math.round(row.amount*100),0),9718681+1250+800);assert.equal(charge.invoiceIds[0],'credit-1');
  const adjusted=charge.installments.map((row,index)=>({...row,amount:index===0?row.amount+0.01:index===1?row.amount-0.01:row.amount}));a.updateCompanyCardInstallments(charge.id,adjusted);assert.equal(charge.installments.reduce((sum,row)=>sum+Math.round(row.amount*100),0),9718681+1250+800);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).outstanding,97186.81+12.50+8);assert.throws(()=>a.updateCompanyCardInstallments(charge.id,charge.installments.map(row=>({...row,dueDate:'2020-01-01'}))),/alış tarihinden önce olamaz/);
});

test('şirket kartında rol, geçmiş ödeme eşleştirmesi, tutar ve yedek güvenlik doğrulanır',()=>{
  const {a,db,card,today,firstDueDate}=cardFixture();a.setRole('viewer');assert.throws(()=>a.registerCompanyCard({name:'Engelli',bank:'Banka'}),/yetkiniz yok/);assert.throws(()=>a.recordCompanyCardCharge({cardId:card.id,reference:'NOPE',date:today,amount:'1',installmentCount:1,firstDueDate}),/yetki/);a.setRole('admin');
  assert.throws(()=>a.recordCompanyCardCharge({cardId:card.id,reference:'FUTURE',date:'2999-01-01',amount:'1',installmentCount:1,firstDueDate:'2999-01-01'}),/bugünden ileri/);
  db.supplierPayments.push({id:'legacy-unlinked',supplierId:'karat',date:today,amount:118017.58,note:'Belgesiz eşleşmeyen önceki ödeme'});assert.throws(()=>a.recordCompanyCardCharge({cardId:card.id,reference:'LEGACY-MATCH',date:today,amount:'118017.58',installmentCount:1,firstDueDate,invoiceIds:['paid-4878']}),/eşleşmemiş ödeme/);assert.equal(db.companyCardCharges.length,0);
  const backup=structuredClone(db);backup.expenseCategories=[];backup.assetCategories=[];backup.companyCards[0].cardNumber='4111111111111111';assert.throws(()=>a.validateBackupCandidate(backup),/kart numarası/);
  db.supplierPayments=[];a.recordCompanyCardCharge({cardId:card.id,reference:'SAFE-PAN',date:today,amount:'118017.58',installmentCount:1,firstDueDate,invoiceIds:['paid-4878']});
  a.setReportSection('suppliers');const cashHtml=a.cashView(),reportHtml=a.reportsView();assert.match(cashHtml,/Şirket kredi kartları \/ taksitler/);assert.match(cashHtml,/Kartlı alış ekle/);assert.match(cashHtml,/Taksit öde/);assert.match(reportHtml,/Açık kart borcu · bugün/);assert.match(reportHtml,/Fiili banka çıkışı · dönem/);assert.match(reportHtml,/Taksit ödeme planı/);
  a.setRole('viewer');assert.doesNotMatch(a.companyCardPanelMarkup(false),/Kartlı alış ekle/);assert.doesNotMatch(a.companyCardPanelMarkup(false),/>Taksit öde<\/button>/);assert.equal(a.companyCardPanelMarkup(true),'');a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.companyCards.view':true});assert.match(a.companyCardPanelMarkup(true),/Açık kart borcu/);
});

test('şirket kartı yükümlülüğü CSV ve yazdırma raporunda satış ve kârdan ayrı görünür',async()=>{
  const {a,db,card,today,firstDueDate}=cardFixture();a.setRole('admin');
  a.recordCompanyCardCharge({cardId:card.id,reference:'EXPORT-TEST-01',date:today,amount:'128181.35',installmentCount:5,firstDueDate,invoiceIds:['paid-4878','paid-5005']});
  a.setReportPeriod(today,today);a.exportReportCsv();
  const csv=await a.downloadBlobs.at(-1).text();
  assert.match(csv,/Şirket kredi kartı yükümlülüğü ve banka ödemesi/);assert.match(csv,/Kartlı alış \/ taksit yükümlülüğü · dönem · masraflar ayrı/);assert.match(csv,/128181\.35/);assert.match(csv,/Açık kredi kartı borcu · bugün · dönem dışı/);assert.match(csv,/DKE2026000004878, DKE2026000005005/);assert.doesNotMatch(csv,/Fatura bağlı değil/);
  a.printReportSummary();const printed=a.printedReports.at(-1)?.body||'';
  assert.match(printed,/Kart alışları banka bakiyesinden düşmez/);assert.match(printed,/KDV veya kârı yeniden saymaz/);assert.match(printed,/Açık kart borcu · bugün · dönem dışı/);assert.match(printed,/25\.636,27/);
  assert.equal(db.cashMovements.length,0);assert.equal(a.companyCardPaymentSummary({from:today,to:today}).bankNet,0);
});

test('garanti ay sonunu ve artık yılı taşırmadan hesaplar', () => {
  const { addMonths } = app();
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
  assert.equal(addMonths('2025-12-31', 2), '2026-02-28');
});

test('iskonto ve KDV kuruş bazında yuvarlanır', () => {
  const t = app().calculateTotals(1000, 10, 20);
  assert.equal(t.discountAmount, 100);
  assert.equal(t.vatAmount, 180);
  assert.equal(t.totalAmount, 1080);
  assert.equal(app().calculateTotals(19.99, 10, 20).totalAmount, 21.59);
});

test('hızlı iş emri müşteriyi, aracı ve iş emrini aynı kayıtta bağlar; tekrar isteğini tek kayda indirir',()=>{
  const a=app();
  const fields={customerName:'  Örnek   Müşteri ',customerPhone:'0532 111 22 33',customerType:'individual',newVehiclePlate:'34 abc 123',newVehicleBrand:'Fiat',newVehicleModel:'Egea',module:'battery',complaint:'Akü değişimi'};
  const first=a.recordQuickWorkOrder(fields,{requestId:'quick-1'});
  const second=a.recordQuickWorkOrder(fields,{requestId:'quick-1'});
  assert.equal(second.id,first.id);assert.equal(a.db.customers.length,1);assert.equal(a.db.vehicles.length,1);assert.equal(a.db.workOrders.length,1);
  assert.equal(a.db.vehicles[0].plate,'34ABC123');assert.equal(a.db.vehicles[0].customerId,a.db.customers[0].id);assert.equal(first.customerId,a.db.customers[0].id);assert.equal(first.vehicleId,a.db.vehicles[0].id);assert.equal(first.module,'battery');
});

test('müşteri ve plaka araması kayıtlı cari/araçla güvenle eşleşir; aynı adlı farklı kişi ayrı kalır',()=>{
  const a=app();a.db.customers=[{id:'same-name-a',name:'Deniz Örnek',phone:'0532 111 22 33'}];a.db.vehicles=[{id:'vehicle-a',customerId:'same-name-a',plate:'34ABC123',brand:'Mercedes-Benz',model:'E Serisi'}];
  const normalized=a.customerIdentityMatches({name:'  deniz   örnek ',phone:'+90 (532) 111-22-33'});
  assert.deepEqual(normalized.byName.map(row=>row.id),['same-name-a']);assert.deepEqual(normalized.byPhone.map(row=>row.id),['same-name-a']);
  const reused=a.recordQuickWorkOrder({customerName:'Deniz Örnek',customerPhone:'+90 (532) 111-22-33',newVehiclePlate:'34 abc 123',module:'lighting'},{requestId:'known-client'});
  assert.equal(reused.customerId,'same-name-a');assert.equal(reused.vehicleId,'vehicle-a');assert.equal(a.db.customers.length,1);assert.equal(a.db.vehicles.length,1);
  const distinct=a.recordQuickWorkOrder({customerName:'Deniz Örnek',customerPhone:'0532 999 00 00',module:'lighting'},{requestId:'different-client'});
  assert.notEqual(distinct.customerId,'same-name-a');assert.equal(a.db.customers.length,2,'aynı isim ve farklı telefon ayrı cari olarak kalır');
  assert.throws(()=>a.recordQuickWorkOrder({customerName:'Deniz Örnek',module:'lighting'},{requestId:'ambiguous-client'}),/mevcut cariyi listeden seçin/);
  assert.throws(()=>a.recordQuickWorkOrder({customerName:'Başka Ad',customerPhone:'0532 111 22 33',module:'lighting'},{requestId:'phone-collision'}),/telefon.*adına kayıtlı/);
  assert.equal(a.db.customers.length,2);assert.equal(a.db.vehicles.length,1);
});

test('birleşik menüler tek çalışma alanı sunar, eski yetki anahtarlarını korur ve görünüm hesapları değiştirmez',()=>{
  const a=app(),db=a.getDb();db.products.push({id:'catalog-part',name:'Sentetik ampul',kind:'product',unit:'adet',stock:2,salePrice:50,unitCost:20});db.purchaseInvoices.push({id:'invoice-1',invoiceNo:'SYN-001',date:'2026-12-24',payment:'paid',totals:{total:12000},lines:[],priceDifferences:[]});db.services.push({id:'field-1',customerId:'customer-1',date:'2026-12-30',stage:'completed',serviceFee:300,roadFee:0});db.workOrders.push({id:'shop-1',number:'SYN-WO-1',customerId:'customer-1',date:'2026-12-30',stage:'completed',title:'Sentetik atölye işi',laborPrice:250,lines:[]});
  const shell=a.layout('<main>fixture</main>');
  assert.match(shell,/data-view="inventory"[^>]*>[\s\S]*?Stok \/ Katalog/);assert.match(shell,/data-view="sales"[^>]*>[\s\S]*?Satış/);assert.match(shell,/data-view="workorders"[^>]*>[\s\S]*?İş Emirleri/);
  assert.doesNotMatch(shell,/data-view="(?:quick|products|services)"/,'eski çalışma alanları menüde ayrı hedef olarak gösterilmez');
  assert.match(a.nav('quick','Eski satış adresi'),/data-view="quick"/,'eski çağrı noktası hâlâ yetkiyle çözülebilir');
  assert.match(a.nav('products','Eski katalog adresi'),/data-view="products"/);assert.match(a.nav('services','Eski saha adresi'),/data-view="services"/);
  const before={income:structuredClone(a.financeIncomeTotals()),expenses:structuredClone(a.financeExpenseTotals()),stock:a.physicalStockGrossValue(),supplier:a.supplierBalance('supplier-1'),state:JSON.stringify(db)};
  a.setWorkspaceView('inventory','stock');assert.match(a.inventoryView(),/data-workspace-view="stock"/);assert.match(a.inventoryView(),/Seri numaralı aküler/);
  a.setWorkspaceView('inventory','invoices');const invoices=a.inventoryView();assert.match(invoices,/data-workspace-view="invoices"/);assert.match(invoices,/SYN-001/);
  a.setWorkspaceView('inventory','catalog');const catalog=a.inventoryView();assert.match(catalog,/data-workspace-view="catalog"/);assert.match(catalog,/Sentetik ampul/);assert.match(catalog,/Ürün \/ hizmet kataloğu/);assert.match(catalog,/catalog-mobile-cards inventory-catalog-mobile-cards/);
  const styles=fs.readFileSync(path.join(__dirname,'..','src','styles.css'),'utf8');assert.match(styles,/\[data-workspace-view="invoices"\] \.inventory-mobile-cards/,'fatura sekmesinde seri akü kartları mobilde de gizli kalmalı');
  a.setWorkspaceView('sales','new');const sale=a.salesView();assert.match(sale,/data-sales-workspace-tab="new"/);assert.match(sale,/data-action="sale-scan"/);assert.match(sale,/data-action="open-sale"/);assert.match(sale,/Ürün veya seri numarası ara/);
  a.setWorkspaceView('sales','history');const history=a.salesView();assert.match(history,/data-sales-workspace-tab="history"/);assert.match(history,/Satış cirosu/);
  a.setWorkspaceView('operations','workshop');const workshop=a.operationsView();assert.match(workshop,/data-operations-workspace-tab="workshop"/);assert.match(workshop,/Sentetik atölye işi/);
  a.setWorkspaceView('operations','field');const field=a.operationsView();assert.match(field,/data-operations-workspace-tab="field"/);assert.match(field,/Yerinde Hizmet/);
  assert.equal(JSON.stringify(a.financeIncomeTotals()),JSON.stringify(before.income));assert.equal(JSON.stringify(a.financeExpenseTotals()),JSON.stringify(before.expenses));assert.equal(a.physicalStockGrossValue(),before.stock);assert.equal(a.supplierBalance('supplier-1'),before.supplier);assert.equal(JSON.stringify(a.getDb()),before.state,'yalnız görünüm değiştirmek iş verisine dokunmaz');
  a.setRole('service');assert.equal(a.nav('sales','Satış'),'','birleşik satış menüsü satış izni olmayan servis hesabına açılmaz');assert.match(a.nav('inventory','Stok / Katalog'),/data-view="inventory"/,'ürün kataloğu izni birleşik hedefe taşınır');
});

test('ana ekranda barkod kartı yerine arama yanındaki tarama ve dört dengeli hızlı işlem kullanılır',()=>{
  const a=app(),db=a.getDb(),home=a.dashboardView();
  assert.match(home,/data-action="open-sale"/);assert.match(home,/data-action="workorder-quick"/);assert.match(home,/data-action="open-payment"/);assert.match(home,/data-view="appointments"/);
  assert.match(home,/Barkod \/ QR/);assert.match(home,/>Tara</);assert.doesNotMatch(home,/data-mobile-scan/);
  assert.match(home,/\+ Yeni satış · QR \/ plaka/);assert.doesNotMatch(home,/\+ Hızlı satış/);
  const start=home.indexOf('class="mobile-home-actions"'),end=home.indexOf('class="mobile-home-shortcuts"',start),quick=home.slice(start,end);
  assert.doesNotMatch(quick,/Barkod \/ karekod oku/,'tarama için ana ekranda yinelenen büyük kart gösterilmez');
  assert.ok(quick.indexOf('Yeni satış')<quick.indexOf('İş emri'));assert.ok(quick.indexOf('İş emri')<quick.indexOf('Randevular'));assert.ok(quick.indexOf('Randevular')<quick.indexOf('Tahsilat'));
  assert.doesNotMatch(home.slice(end,home.indexOf('</section>',end)),/Randevular/,'randevu kısayolu hızlı işlemlere taşındı');
  db.appointments=[{id:'today-test',startAt:`${a.today()}T14:00:00`,status:'Planlandı'}];assert.match(a.dashboardView(),/1 bugün/);
  db.appointments=[];assert.match(a.dashboardView(),/Bugün randevu yok/);
});

test('ana ekrandaki garanti takibi kısayolu açık dosya sayısını gösterir ve garanti yetkisi olmayanlara gizlenir',()=>{
  const a=app();a.setRole('admin');const db=a.getDb();
  db.warrantyCases=[{id:'open-case',status:'open'},{id:'closed-case',status:'closed'},{id:'cancelled-case',status:'cancelled'}];
  const home=a.dashboardView();
  assert.match(home,/class="mobile-home-shortcut-warranty" data-view="warranty"/);
  assert.match(home,/<strong>Garanti takibi<\/strong><small>1 açık dosya<\/small>/);
  a.setRole('custom',{__manualPermissions:true,'dashboard.view':true,'inventory.view':true});
  const restrictedHome=a.dashboardView();
  assert.doesNotMatch(restrictedHome,/mobile-home-shortcut-warranty|<strong>Garanti takibi<\/strong>/,'garanti görüntüleme yetkisi olmayan personele kısayol ve vaka sayısı sızmaz');
});

test('Rapor değerlendirmeleri ana ekrandan ayrıdır; işletme ve personel performansı Raporlar sekmelerinde yetkiye göre açılır',()=>{
  const a=app();a.setRole('admin');
  const home=a.dashboardView();
  assert.doesNotMatch(home,/dashboard-performance|dashboard-employee-performance/,'ana ekran operasyonel özet olarak kalır');
  const overview=a.performanceDashboardMarkup();
  for(const label of ['Toplam ciro · KDV dahil','KDV hariç:','Hesaplanabilen kâr · KDV hariç','Kullanılabilir para · fiilî hesap bakiyesi','Yaklaşan net ödemeler','Satış / hizmet gelir-maliyet farkı · KDV dahil','fiziksel maliyet karşılaştırmasıdır; muhasebe kârı değildir','Tahmini hurda geliri'])assert.match(overview,new RegExp(label,'i'));
  assert.match(overview,/Aylık hedef \(isteğe bağlı\)/);assert.match(overview,/Sıfır çizgisinin altı negatif/i);assert.doesNotMatch(overview,/dashboard-employee-performance/);
  a.setReportSection('finance');const financeTab=a.reportsView();assert.match(financeTab,/Genel finans tablosu/);assert.match(financeTab,/Dönem finans özeti/);assert.doesNotMatch(financeTab,/Akü satışları ve iadeler/);assert.equal((financeTab.match(/data-report-section-tab=/g)||[]).length,7,'bölüm içi cari ayrı rapor sekmesi olarak görünür');assert.match(financeTab,/data-report-section-tab="balances">Cari \/ Tedarikçi/);assert.match(financeTab,/data-report-section-tab="stock">Stok \/ Hurda/);assert.match(financeTab,/data-report-section-tab="performance">Performans/);
  a.setReportSection('suppliers');const supplierTab=a.reportsView();assert.match(supplierTab,/Alış ve tedarikçi ödemeleri/);assert.match(supplierTab,/data-report-section-tab="balances"/);assert.match(supplierTab,/data-report-subsection-tab="suppliers">Tedarikçi \/ Ödemeler/);assert.doesNotMatch(supplierTab,/Genel finans tablosu|Dönem finans özeti/);
  a.setReportSection('inventory');const inventoryTab=a.reportsView();assert.match(inventoryTab,/Satılabilir stok değeri/);assert.match(inventoryTab,/data-report-section-tab="stock"/);assert.match(inventoryTab,/data-report-subsection-tab="inventory">Stok/);assert.doesNotMatch(inventoryTab,/Alış ve tedarikçi ödemeleri|Dönem finans özeti/);
  a.setReportSection('scrap');const scrapTab=a.reportsView();assert.match(scrapTab,/Tahmini hurda geliri/);assert.match(scrapTab,/data-report-subsection-tab="scrap">Hurda/);assert.doesNotMatch(scrapTab,/Genel finans tablosu|Dönem finans özeti/);
  a.setReportSection('sales');const salesTab=a.reportsView();assert.match(salesTab,/Akü satışları ve iadeler/);assert.doesNotMatch(salesTab,/Alış ve tedarikçi ödemeleri|Dönem finans özeti/);
  a.setReportSection('services');const servicesTab=a.reportsView();assert.match(servicesTab,/aria-label="Hizmet \/ İş Emirleri"/);assert.match(servicesTab,/Seçili dönemde yerinde hizmet kaydı yok/);assert.match(servicesTab,/Seçili dönemde servis iş emri kaydı yok/);assert.doesNotMatch(servicesTab,/Genel finans tablosu|Dönem finans özeti/);
  a.setReportSection('business');const businessTab=a.reportsView();assert.match(businessTab,/data-report-section-tab="performance">Performans/);assert.match(businessTab,/data-report-subsection-tab="business">İşletme/);assert.match(businessTab,/İşletme performansı/);assert.match(businessTab,/Toplam ciro · KDV dahil/);assert.doesNotMatch(businessTab,/dashboard-employee-performance|Dönem finans özeti/);
  a.setReportSection('staff');const staffTab=a.reportsView();assert.match(staffTab,/Personel performansı/);assert.match(staffTab,/data-report-section-tab="performance"/);assert.match(staffTab,/data-report-subsection-tab="staff">Personel/);assert.doesNotMatch(staffTab,/Akü satışları ve iadeler|Dönem finans özeti/);assert.match(staffTab,/dashboard-employee-performance/);
  a.setRole('viewer',{__manualPermissions:true,'reports.view':true,'reports.revenue.view':true});assert.equal(a.selectReportSection('staff'),false,'personel performans izni olmayan kişi doğrudan sekme geçişi yapamaz');
  a.setReportSection('business');const revenueOnly=a.reportsView();assert.match(revenueOnly,/Toplam ciro · KDV dahil/);assert.doesNotMatch(revenueOnly,/Hesaplanabilen kâr · KDV hariç/);assert.doesNotMatch(revenueOnly,/Personel performansı/);assert.doesNotMatch(revenueOnly,/dashboard-employee-performance/);
  a.setReportSection('staff');const unauthorized=a.reportsView();assert.doesNotMatch(unauthorized,/data-report-subsection-tab="staff"/);assert.doesNotMatch(unauthorized,/dashboard-employee-performance/,'rapor personel yetkisi olmayan kişiye açılmaz');
  a.setRole('viewer',{__manualPermissions:true});assert.equal(a.performanceDashboardMarkup(),'','hiçbir finans göstergesi izni olmayan personele işletme paneli açılmaz');
});

test('V117 performans özeti iadeyi bağlı satışın personelinde iade dönemine yazar ve katkı kârını tersler',()=>{
  const a=app(),db=a.getDb(),attribution={leadStaffId:'staff-a',performedStaffIds:['staff-a'],contributionShares:[{staffId:'staff-a',percent:100}],workMinutes:45};
  db.models=[];db.items=[{id:'perf-item',status:'sold',costPrice:60,purchaseVatRate:20}];
  db.sales=[{id:'perf-sale',itemId:'perf-item',date:'2027-01-01',price:120,vatRate:20,costSnapshot:60,purchaseVatRateSnapshot:20,weightedAverageCostSnapshot:50,attribution}];
  db.returns=[{id:'perf-return',saleId:'perf-sale',date:'2027-01-03',amount:120}];
  a.setAttributionStaff([{id:'staff-a',name:'Ali Sentetik'}]);
  const html=a.employeePerformanceMarkup({from:'2027-01-01',to:'2027-01-31'});
  assert.match(html,/Ali Sentetik/);assert.match(html,/1 iade/);assert.match(html,/0,00/);assert.match(html,/45 dk · 1 kayıt/);
});

test('telefon iş emri ekranı açık/tamamlandı/tümü filtrelerini ve aramayı uygular',()=>{
  const a=app(),db=a.getDb();
  db.customers.push({id:'preview-customer',name:'Örnek Müşteri',type:'individual'});
  db.vehicles.push({id:'preview-vehicle',customerId:'preview-customer',plate:'34ORNEK01',brand:'Mercedes-Benz',model:'E Serisi'});
  db.workOrders=[
    {id:'mobile-open',number:'IS-001',customerId:'preview-customer',vehicleId:'preview-vehicle',date:'2026-12-30',stage:'in_progress',module:'lighting',title:'Far mercek dönüşümü',complaint:'Örnek açıklama',lines:[]},
    {id:'mobile-done',number:'IS-002',customerId:'preview-customer',vehicleId:'preview-vehicle',date:'2026-12-29',stage:'completed',module:'battery',title:'Akü kontrolü',lines:[]}
  ];
  const mobileSection=markup=>markup.match(/<section class="mobile-workorders"[\s\S]*?<\/section>/)?.[0]||'';
  const open=mobileSection(a.workOrdersView());assert.match(open,/data-workorder-filter="open"/);assert.match(open,/Far mercek dönüşümü/);assert.doesNotMatch(open,/Akü kontrolü/);
  a.setWorkOrderMobileFilter('completed');const completed=mobileSection(a.workOrdersView());assert.match(completed,/Akü kontrolü/);assert.doesNotMatch(completed,/Far mercek dönüşümü/);
  a.setWorkOrderMobileFilter('all');const all=mobileSection(a.workOrdersView());assert.match(all,/Far mercek dönüşümü/);assert.match(all,/Akü kontrolü/);assert.match(all,/34ORNEK01/);
});

test('müşteri mobil kartları aynı cari özet ve yetkili hareket/düzenle eylemlerini içerir',()=>{
  const a=app(),db=a.getDb();db.customers.push({id:'mobile-customer',name:'Örnek Cari',type:'company',phone:'02125550101',paymentTermDays:30,creditLimit:25000});
  const view=a.customersView();assert.match(view,/mobile-customer-list/);assert.match(view,/Örnek Cari/);assert.match(view,/data-action="customer-detail" data-id="mobile-customer"/);assert.match(view,/data-action="edit-customer" data-id="mobile-customer"/);
});

test('cari işlem düzeltme aracı kapalı başlar ve yalnız geri alma yetkisi olan kişiye görünür',()=>{
  const a=app();a.getDb().customers.push({id:'correction-customer',name:'Sentetik Cari',type:'individual'});
  const markup=a.customerCorrectionMarkup();assert.match(markup,/<details class="panel customer-correction-panel">/);assert.doesNotMatch(markup,/<details[^>]*\bopen\b/);assert.match(markup,/id="correction-customer"/);assert.match(markup,/id="open-correction"[^>]*>Hareketleri incele/);
  a.setRole('viewer');assert.equal(a.customerCorrectionMarkup(),'');
  a.setRole('admin');a.getDb().customers=[];assert.equal(a.customerCorrectionMarkup(),'');
});

function customerCollectionFixture() {
  const a=app();
  a.db.customers=[{id:'cust-1',name:'Sentetik Cari',type:'company',paymentTermDays:0,creditLimit:0}];
  a.db.sales=[{id:'sale-1',customerId:'cust-1',date:'2026-12-29',price:1000,catalogTotal:0}];
  a.db.services=[{id:'service-1',customerId:'cust-1',date:'2026-12-29',roadFee:100,serviceFee:200,billingMode:'on_completion',stage:'completed'}];
  a.db.workOrders=[{id:'done-1',customerId:'cust-1',date:'2026-12-29',stage:'completed',laborPrice:250,lines:[]},{id:'open-1',customerId:'cust-1',date:'2026-12-29',stage:'in_progress',laborPrice:900,lines:[]}];
  a.db.payments=[{id:'prior-1',customerId:'cust-1',date:'2026-12-29',amount:300,type:'collection',method:'cash'}];
  a.db.returns=[{id:'return-1',customerId:'cust-1',date:'2026-12-29',amount:50}];
  a.db.scrapBatteries=[];a.db.scrapDeposits=[{id:'deposit-1',customerId:'cust-1',date:'2026-12-29',amount:100,status:'pending'}];
  a.db.cashAccounts=[{id:'bank-1',name:'Sentetik banka',kind:'bank',active:true},{id:'inactive-1',name:'Kapalı hesap',kind:'bank',active:false}];a.db.cashMovements=[];
  return a;
}

test('cari listesi yalnız açık borç ve tahsilat yetkisi olan müşteriye hızlı tahsilat gösterir',()=>{
  const a=customerCollectionFixture();a.db.customers.push({id:'settled-1',name:'Bakiyesi kapanmış cari',type:'individual'});a.db.sales.push({id:'settled-sale',customerId:'settled-1',date:'2026-12-29',price:100,catalogTotal:0});a.db.payments.push({id:'settled-payment',customerId:'settled-1',date:'2026-12-29',amount:100,type:'collection'});
  const html=a.customersView();assert.equal([...html.matchAll(/data-action="customer-collect" data-id="cust-1"/g)].length,2);assert.doesNotMatch(html,/data-action="customer-collect" data-id="settled-1"/);
  a.currentUser.role='service';assert.doesNotMatch(a.customersView(),/data-action="customer-collect"/);
});

test('hızlı tahsilat bakiyesi satış, hizmet, tamamlanan iş emri ve önceki hareketlerden alır; tahsilat ciroyu değiştirmez',()=>{
  const a=customerCollectionFixture();assert.equal(a.balance('cust-1'),1300,'tamamlanmamış 900 TL iş emri cari bakiyeye eklenmez');
  const original={sales:structuredClone(a.db.sales),services:structuredClone(a.db.services),workOrders:structuredClone(a.db.workOrders),returns:structuredClone(a.db.returns),inventory:structuredClone(a.db.inventoryMovements)};
  const result=a.recordCustomerCollection({customerId:'cust-1',type:'collection',amount:'320.00',date:'2026-12-30',method:'transfer',accountId:'bank-1',note:'IS-20261229-001'});
  assert.equal(result.payment.type,'collection');assert.equal(result.payment.method,'transfer');assert.equal(result.payment.amount,320);assert.equal(result.balance,980);
  assert.equal(a.db.payments.length,2);assert.equal(a.db.cashMovements.length,1);assert.equal(a.db.cashMovements[0].direction,'in');assert.equal(a.db.cashMovements[0].amount,320);assert.equal(a.db.cashMovements[0].sourceId,result.payment.id);
  assert.equal(JSON.stringify(a.db.sales),JSON.stringify(original.sales));assert.equal(JSON.stringify(a.db.services),JSON.stringify(original.services));assert.equal(JSON.stringify(a.db.workOrders),JSON.stringify(original.workOrders));assert.equal(JSON.stringify(a.db.returns),JSON.stringify(original.returns));assert.equal(JSON.stringify(a.db.inventoryMovements),JSON.stringify(original.inventory));
});

test('hızlı tahsilatta hesap seçilmezse yalnız cari hareketi yazılır; tam tahsilat sıfır bakiye bırakır',()=>{
  const partial=customerCollectionFixture(),result=partial.recordCustomerCollection({customerId:'cust-1',type:'collection',amount:200,date:'2026-12-30',method:'card',accountId:''});
  assert.equal(result.balance,1100);assert.equal(partial.db.payments.length,2);assert.equal(partial.db.cashMovements.length,0);assert.equal(partial.db.payments.at(-1).accountId,undefined);
  const full=customerCollectionFixture(),paid=full.recordCustomerCollection({customerId:'cust-1',type:'collection',amount:1300,date:'2026-12-30',method:'cash',accountId:'bank-1'});
  assert.equal(paid.balance,0);assert.equal(full.db.payments.length,2);assert.equal(full.db.cashMovements.length,1);
});

test('hızlı tahsilat sıfır, negatif, fazla, geçersiz yöntem/tarih, yanlış cari ve pasif hesapta değişiklik yapmaz',()=>{
  const invalid=[
    {customerId:'missing',type:'collection',amount:1,date:'2026-12-30',method:'cash'},
    {customerId:'cust-1',type:'collection',amount:0,date:'2026-12-30',method:'cash'},
    {customerId:'cust-1',type:'collection',amount:-1,date:'2026-12-30',method:'cash'},
    {customerId:'cust-1',type:'collection',amount:0.001,date:'2026-12-30',method:'cash'},
    {customerId:'cust-1',type:'collection',amount:1300.01,date:'2026-12-30',method:'cash'},
    {customerId:'cust-1',type:'collection',amount:100,date:'2026-12-30',method:'',accountId:''},
    {customerId:'cust-1',type:'collection',amount:100,date:'2026-02-30',method:'cash'},
    {customerId:'cust-1',type:'refund',amount:100,date:'2026-12-30',method:'cash'},
    {customerId:'cust-1',type:'collection',amount:100,date:'2026-12-30',method:'cash',accountId:'missing'},
    {customerId:'cust-1',type:'collection',amount:100,date:'2026-12-30',method:'cash',accountId:'inactive-1'}
  ];
  for(const fields of invalid){const a=customerCollectionFixture();assert.throws(()=>a.recordCustomerCollection(fields));assert.equal(a.db.payments.length,1);assert.equal(a.db.cashMovements.length,0);}
  const stale=customerCollectionFixture();stale.db.payments.push({id:'concurrent',customerId:'cust-1',date:'2026-12-30',amount:1299,type:'collection'});
  assert.throws(()=>stale.recordCustomerCollection({customerId:'cust-1',type:'collection',amount:1300,date:'2026-12-30',method:'cash'}),/güncel açık borcu aşamaz/);assert.equal(stale.db.payments.length,2);assert.equal(stale.db.cashMovements.length,0);
});

test('tahsilat kaydetme yetkisi tekrar denetlenir ve çift gönderim tek ödeme üretir',()=>{
  const denied=customerCollectionFixture();denied.currentUser.role='service';assert.throws(()=>denied.recordCustomerCollection({customerId:'cust-1',type:'collection',amount:100,date:'2026-12-30',method:'cash'}),/yetkiniz yok/);assert.equal(denied.db.payments.length,1);
  const a=customerCollectionFixture();a.save();const form={dataset:{}};const fields={customerId:'cust-1',type:'collection',amount:100,date:'2026-12-30',method:'cash',accountId:'bank-1'};
  const first=a.submitQuickCustomerCollection(form,fields),second=a.submitQuickCustomerCollection(form,fields),saved=a.getDb();
  assert.equal(first.payment.amount,100);assert.equal(second,null);assert.equal(saved.payments.length,2);assert.equal(saved.cashMovements.length,1);
  const retry={dataset:{}};assert.throws(()=>a.submitQuickCustomerCollection(retry,{...fields,amount:0}));assert.equal(retry.dataset.quickSubmitting,'false');
});

test('görünüm tercihi açık/koyu/sistem olarak kalıcı seçilir',()=>{
  const a=app();assert.equal(a.getAppearance(),'system');a.setAppearance('dark');assert.equal(a.getAppearance(),'dark');assert.equal(a.storage.get('rehberOtoTheme.v1'),'dark');a.setAppearance('light');assert.equal(a.storage.get('rehberOtoTheme.v1'),'light');a.setAppearance('system');assert.equal(a.getAppearance(),'system');assert.equal(a.storage.get('rehberOtoTheme.v1'),'system');
});

test('sistem teması cihaz değişimini izler; açık ve koyu seçim sistem değişimini geçersiz kılar',()=>{
  const a=app();assert.equal(a.getEffectiveAppearance(),'light');
  a.setSystemAppearance(true);assert.equal(a.getEffectiveAppearance(),'dark');
  a.setAppearance('light');a.setSystemAppearance(false);a.setSystemAppearance(true);assert.equal(a.getEffectiveAppearance(),'light');
  a.setAppearance('dark');a.setSystemAppearance(false);assert.equal(a.getEffectiveAppearance(),'dark');
  a.setAppearance('system');assert.equal(a.getEffectiveAppearance(),'light');a.setSystemAppearance(true);assert.equal(a.getEffectiveAppearance(),'dark');
});

test('plakası başka müşteriye ait hızlı iş emri reddedilince kısmi müşteri kaydı bırakılmaz',()=>{
  const a=app();a.db.customers.push({id:'owner',name:'Kayıtlı müşteri',phone:'05320000000'});a.db.vehicles.push({id:'vehicle-1',customerId:'owner',plate:'34ABC123'});
  const auditBefore=a.db.audit.length;
  assert.throws(()=>a.recordQuickWorkOrder({customerName:'Yeni müşteri',customerPhone:'05321112233',newVehiclePlate:'34 abc 123',module:'battery'},{requestId:'quick-conflict'}),/başka bir müşteriye kayıtlı/);
  assert.equal(a.db.customers.length,1);assert.equal(a.db.vehicles.length,1);assert.equal(a.db.workOrders.length,0);assert.equal(a.db.audit.length,auditBefore);
});

test('randevudan açılan hızlı iş emri müşteriyi randevudaki kayıtla sınırlar',()=>{
  const a=app();a.db.customers.push({id:'owner',name:'Randevu müşterisi'});a.db.appointments.push({id:'appointment-1',customerId:'owner',vehicleId:'',startAt:'2026-12-26T09:00'});
  assert.throws(()=>a.recordQuickWorkOrder({customerName:'Başka müşteri',module:'battery'},{appointmentId:'appointment-1',requestId:'appointment-quick'}),/Randevu başka bir müşteriye bağlı/);
  assert.equal(a.db.customers.length,1);assert.equal(a.db.workOrders.length,0);assert.equal(a.db.appointments[0].workOrderId,undefined);
});

test('aylık randevu takvimi Pazartesi başlangıçlı 42 hücre üretir ve iş emri kapanınca randevu saati boşa çıkar',()=>{
  const a=app();
  assert.equal(a.appointmentMonthDates('2026-12').length,42);
  assert.equal(a.appointmentMonthDates('2026-12')[0],'2026-11-30');
  a.db.appointments.push({id:'appointment-calendar',startAt:'2026-12-28T09:00',status:'İş emri açıldı',workOrderId:'order-calendar'});
  a.db.workOrders.push({id:'order-calendar',date:'2026-12-28',stage:'in_progress'});
  assert.equal(a.appointmentCapacityState(a.db.appointments[0]).state,'in-service');
  assert.deepEqual({...a.appointmentDaySummary('2026-12-28'),appointments:undefined},{reserved:0,inService:1,released:0,active:1,appointments:undefined});
  a.db.workOrders[0].stage='completed';
  assert.equal(a.appointmentCapacityState(a.db.appointments[0]).state,'available');
  assert.equal(a.appointmentCapacityState(a.db.appointments[0]).label,'İş emri kapandı · saat boş');
  assert.equal(a.activeServiceWorkOrders().length,0);
});

test('iptal edilen ve satışa yönlendirilen randevular servis kapasitesini tutmaz',()=>{
  const a=app();
  assert.equal(a.appointmentCapacityState({status:'İptal'}).state,'available');
  assert.equal(a.appointmentCapacityState({status:'Satışa yönlendirildi',capacityReleaseReason:'sale'}).state,'available');
  a.db.workOrders.push({id:'open-1',stage:'received'},{id:'done-1',stage:'completed'},{id:'cancel-1',stage:'cancelled'});
  assert.deepEqual([...a.activeServiceWorkOrders()].map(order=>order.id),['open-1']);
});

test('randevu ekranı aylık takvimi, seçili gün planını ve kapanınca boşalan saati gösterir',()=>{
  const a=app();
  assert.equal(a.setAppointmentCalendarDate('2027-01-03T10:30'),true);
  assert.match(a.appointmentsView(),/Ocak 2027/);
  assert.equal(a.setAppointmentCalendarDate('geçersiz'),false);
  a.db.customers.push({id:'calendar-customer',name:'Takvim müşterisi'});
  a.db.appointments.push({id:'calendar-appointment',customerId:'calendar-customer',customerName:'Takvim müşterisi',startAt:'2026-12-28T09:00',status:'İş emri açıldı',workOrderId:'calendar-order'});
  a.db.workOrders.push({id:'calendar-order',number:'IS-2026-009',customerId:'calendar-customer',title:'Akü montajı',stage:'in_progress'});
  a.setAppointmentDate('2026-12-28');
  const active=a.appointmentsView();
  assert.match(active,/appointment-calendar-grid/);assert.match(active,/Aralık 2026/);assert.match(active,/1 serviste/);assert.match(active,/Serviste · iş emri açık/);assert.match(active,/IS-2026-009/);
  a.db.workOrders[0].stage='completed';
  const closed=a.appointmentsView();
  assert.match(closed,/İş emri kapandı · saat boş/);assert.match(closed,/1 saati serbest/);
});

test('yedek içe aktarma doğrulanmış veriyi yükler ve önceki yerel verinin geri alma kopyasını tutar',()=>{
  const a=app(),candidate={models:[{id:'model-new',brand:'VARTA',code:'A8'}],suppliers:[{id:'supplier-new',name:'Örnek Tedarikçi'}],customers:[{id:'customer-new',name:'Örnek Müşteri'}],items:[{id:'item-new',modelId:'model-new',supplierId:'supplier-new',serial:'QA-SERIAL-001',status:'stock',purchaseDate:'2026-12-28'}],sales:[],payments:[],vehicles:[],appointments:[],workOrders:[],purchaseInvoices:[],supplierPayments:[],pendingPurchases:[]};
  const before=JSON.stringify(a.getDb());
  assert.equal(a.importBackupData(candidate),true);
  assert.equal(a.getDb().items[0].serial,'QA-SERIAL-001');
  assert.equal(a.savedEvents.filter(event=>event.type==='rehber-local-state-saved').length,1);
  const rollback=[...a.storage.entries()].find(([key])=>key.startsWith('rehberOtoAkuTakip.v1.beforeImport.'));
  assert.ok(rollback,'önceki durum geri alma anahtarında saklanır');
  assert.equal(rollback[1],before);
});

test('bozuk yedek seri, tarih, referans veya tutar hatasında mevcut kayıt ve eşitleme olayı değişmez',()=>{
  const invalidCandidates=[
    {models:[{id:'m'}],customers:[{id:'c'}],items:[{id:'i1',modelId:'m',serial:'same'},{id:'i2',modelId:'m',serial:' SAME '}],sales:[]},
    {models:[{id:'m'}],customers:[{id:'c'}],items:[{id:'i',modelId:'m',serial:'unique',purchaseDate:'not-a-date'}],sales:[]},
    {models:[{id:'m'}],customers:[{id:'c'}],items:[{id:'i',modelId:'missing',serial:'unique'}],sales:[]},
    {models:[{id:'m'}],customers:[{id:'c'}],items:[{id:'i',modelId:'m',serial:'unique',costPrice:'NaN'}],sales:[]},
    {models:[{id:'m'}],customers:[{id:'c'}],items:[{id:'i',modelId:'m',serial:'unique'}],sales:[{id:'s1',itemId:'i',customerId:'c'},{id:'s2',itemId:'i',customerId:'c'}]}
  ];
  for(const invalid of invalidCandidates){
    const a=app(),before=JSON.stringify(a.getDb()),storageBefore=JSON.stringify([...a.storage.entries()]);
    assert.throws(()=>a.importBackupData(invalid));
    assert.equal(JSON.stringify(a.getDb()),before);
    assert.equal(JSON.stringify([...a.storage.entries()]),storageBefore);
    assert.equal(a.savedEvents.length,0);
  }
});

test('fiyat farkı faturası özgün alış tutarını korur, satış maliyetini düzeltir ve tahsilatı nakitten ayırır',()=>{
  const a=app(),db=a.getDb();db.suppliers.push({id:'karat',name:'KARAT Güç Sistemleri'});db.models.push({id:'E11',brand:'VARTA',code:'E11',name:'E11'});
  const invoice={id:'purchase-diff',supplierId:'karat',invoiceNo:'DKE2026000005004',date:'2026-12-24',payment:'paid',totals:{gross:72000,discount:0,net:60000,vat:12000,total:72000},itemIds:['paid-e11','free-e11'],lines:[{modelId:'E11',quantity:1,net:60000,vat:12000,discountRate:0,serials:['E11-PAID']},{modelId:'E11',quantity:1,net:0,vat:0,discountRate:100,serials:['E11-FREE']}],priceDifferences:[]};
  db.purchaseInvoices.push(invoice);db.items.push({id:'paid-e11',serial:'E11-PAID',modelId:'E11',purchaseInvoiceId:invoice.id,supplierId:'karat',purchasePayment:'paid',purchaseDate:invoice.date,status:'sold',costPrice:720,invoiceCostNet:600,weightedAverageCostNet:300,purchaseVatRate:20},{id:'free-e11',serial:'E11-FREE',modelId:'E11',purchaseInvoiceId:invoice.id,supplierId:'karat',purchasePayment:'paid',purchaseDate:invoice.date,status:'stock',freeOfCharge:true,costPrice:0,invoiceCostNet:0,managementCostNet:300,weightedAverageCostNet:300,purchaseVatRate:20});
  db.sales.push({id:'sale-e11',itemId:'paid-e11',date:'2026-12-25',customerId:'customer-1',price:900,vatRate:20,costSnapshot:720,invoiceCostSnapshot:600,weightedAverageCostSnapshot:300,managementCostSnapshot:300,purchaseVatRateSnapshot:20});
  const result=a.recordPriceDifference({invoiceId:invoice.id,invoiceNo:'REH2026000000023',date:'2026-12-26',netAmount:'100.00',vatRate:'20'}),saved=a.getDb(),sale=saved.sales[0],priceInvoice=saved.purchaseInvoices[0];
  assert.equal(result.totalAmount,120);assert.equal(priceInvoice.totals.total,72000);assert.equal(priceInvoice.priceDifferences[0].netAmount,100);assert.equal(saved.supplierCredits[0].amount,120);
  assert.equal(a.currentSaleCost(sale,'costSnapshot',0),600);assert.equal(a.currentSaleCost(sale,'invoiceCostSnapshot',0),500);assert.equal(a.currentSaleCost(sale,'weightedAverageCostSnapshot',0),250);assert.equal(a.currentItemGrossCost(saved.items[0]),600);assert.equal(a.netProfitReport().rows[0].managementCost,250);
  assert.equal(a.supplierBalance('karat'),-120);assert.equal(a.priceDifferenceSettlement(priceInvoice.priceDifferences[0]).open,120);
  a.recordPriceDifferenceReceipt(priceInvoice.priceDifferences[0].id,{amount:'40.00',date:'2026-12-27',method:'transfer'});
  assert.equal(a.supplierBalance('karat'),-80);assert.equal(a.getDb().cashMovements.length,0);assert.equal(a.getDb().purchaseInvoices[0].priceDifferences[0].receivedAmount,40);
  a.reversePriceDifferenceReceipt(priceInvoice.priceDifferences[0].id,a.getDb().purchaseInvoices[0].priceDifferences[0].receipts[0].id);assert.equal(a.supplierBalance('karat'),-120);a.reversePriceDifference(priceInvoice.priceDifferences[0].id);assert.equal(a.supplierBalance('karat'),0);assert.equal(a.currentSaleCost(a.getDb().sales[0],'weightedAverageCostSnapshot',0),300);
});

test('ödenen vadeli fatura düzeltilirken eski fiyat farkı alacağı ürün maliyetine alınır',()=>{
  const a=saleSetup();a.db.items=[];
  const invoice=a.recordPurchaseInvoice({supplierId:'s',invoiceNo:'CASH-DIFF-1',date:'2026-12-24',payment:'credit',allocate:false,expected:{gross:200,discount:0,net:200,vat:40,total:240},lines:[{modelId:'m',quantity:2,unitPrice:100,gross:200,discountRate:0,discount:0,vatRate:20,vat:40,serials:'CASH-1\nCASH-2'}]});
  const diff=a.recordPriceDifference({invoiceId:invoice.id,invoiceNo:'DIFF-1',date:'2026-12-25',netAmount:'20.00',vatRate:'20',settlementMode:'supplier_credit'});
  a.save();const before=a.getDb();assert.equal(a.supplierBalance('s'),216);assert.equal(before.supplierCredits.length,1);
  const beforeCosts=before.items.map(item=>a.currentItemGrossCost(item));a.markPurchaseInvoicePaid(invoice.id);
  const after=a.getDb(),updated=after.purchaseInvoices[0],updatedDiff=updated.priceDifferences[0];
  assert.equal(updated.payment,'paid');assert.ok(after.items.every(item=>item.purchasePayment==='paid'));
  assert.equal(updatedDiff.id,diff.id);assert.equal(updatedDiff.settlementMode,'invoice_cost_reduction');assert.equal(a.priceDifferenceSettlement(updatedDiff).status,'Maliyete işlendi');assert.equal(a.priceDifferenceSettlement(updatedDiff).open,0);
  assert.ok(after.supplierCredits[0].reversed);assert.equal(after.supplierCredits[0].reclassifiedToCost,true);assert.equal(a.supplierBalance('s'),0);
  assert.deepEqual(after.items.map(item=>a.currentItemGrossCost(item)),beforeCosts);assert.equal(after.items.reduce((sum,item)=>sum+a.currentItemGrossCost(item),0),216);assert.ok(after.items.every(item=>item.costAdjustments.some(row=>row.priceDifferenceId===diff.id)));
  assert.equal(after.cashMovements.length,0);assert.ok(after.audit.some(row=>row.type==='purchase_invoice_paid'));
});

test('yeni peşin fiyat farkı maliyete dağıtılır ve tedarikçi alacağı oluşturmaz',()=>{
  const a=saleSetup();a.db.items=[];
  const invoice=a.recordPurchaseInvoice({supplierId:'s',invoiceNo:'CASH-DIFF-2',date:'2026-12-24',payment:'credit',allocate:false,expected:{gross:100,discount:0,net:100,vat:20,total:120},lines:[{modelId:'m',quantity:1,unitPrice:100,gross:100,discountRate:0,discount:0,vatRate:20,vat:20,serials:'CASH-3'}]});
  const diff=a.recordPriceDifference({invoiceId:invoice.id,invoiceNo:'DIFF-2',date:'2026-12-25',netAmount:'10.00',vatRate:'20',settlementMode:'invoice_cost_reduction'});
  assert.equal(diff.settlementMode,'invoice_cost_reduction');assert.equal(a.getDb().supplierCredits.length,0);assert.equal(a.priceDifferenceSettlement(diff).status,'Maliyete işlendi');assert.equal(a.priceDifferenceSettlement(diff).open,0);
  assert.equal(a.supplierBalance('s'),108,'maliyete düşülen fiyat farkı açık tedarikçi borcunu azaltır');assert.equal(a.getDb().cashMovements.length,0);
});

test('tedarikçi mutabakatı faturada ödendi durumunu fiili tarihlenmiş ödemeden ayırır ve fiyat indirimini bir kez düşer',()=>{
  const a=app(),db=a.getDb();db.suppliers=[{id:'karat',name:'Karat'}];
  db.purchaseInvoices=[
    {id:'inv-1',supplierId:'karat',date:'2026-12-10',payment:'paid',totals:{total:11801758},priceDifferences:[]},
    {id:'inv-2',supplierId:'karat',date:'2026-12-11',payment:'paid',totals:{total:1016377},priceDifferences:[]},
    {id:'inv-3',supplierId:'karat',date:'2026-12-12',payment:'paid',totals:{total:9718681},priceDifferences:[{id:'diff',status:'active',settlementMode:'invoice_cost_reduction',totalAmount:4859.81}]},
    {id:'outside',supplierId:'karat',date:'2027-01-01',payment:'paid',totals:{total:999900},priceDifferences:[]}
  ];
  db.supplierPayments=[];db.expenses=[];db.fixedAssets=[];db.items=[];db.cashAccounts=[];db.cashMovements=[];
  const period=a.financeSupplierReconciliation({from:'2026-12-01',to:'2026-12-31'});
  assert.equal(period.invoiceGross,225368.16);assert.equal(period.costReductions,4859.81);assert.equal(period.adjustedPurchases,220508.35);
  assert.equal(period.paidInvoiceStatus,220508.35);assert.equal(period.paidInvoiceCount,3);assert.equal(period.actualPayments,0);
  a.setReportSection('suppliers');assert.match(a.reportsView(),/“Ödendi” işaretli faturalar · fatura tarihine göre · fiili ödeme tarihi bilinmiyor/);
});

test('tedarikçi fiili ödemesi ayrı tablolardan toplanır, aynı kasa hareketi iki kez sayılmaz ve tarihi bilinmeyen saklanır',()=>{
  const a=app(),db=a.getDb();db.suppliers=[{id:'s',name:'Tedarikçi'}];
  db.supplierPayments=[{id:'sp-1',supplierId:'s',date:'2026-12-10',amount:100}];
  db.expenses=[{id:'exp',supplierId:'s',date:'2026-12-01',amount:80,payments:[{id:'ep-1',date:'2026-12-12',amount:30},{id:'ep-2',amount:10}]}];
  db.fixedAssets=[{id:'asset',supplierId:'s',purchaseDate:'2026-12-01',amount:40,payments:[{id:'ap-1',date:'2026-12-13',amount:20}]}];
  db.cashMovements=[{id:'cm-1',sourceType:'supplier_payment',sourceId:'sp-1',direction:'out',date:'2026-12-10',amount:100}];
  const period=a.financeSupplierReconciliation({from:'2026-12-01',to:'2026-12-31'});
  assert.equal(period.actualPayments,150);assert.equal(period.datedPaymentCount,3);assert.equal(period.undatedPayments,10);assert.equal(period.undatedPaymentCount,1);
  assert.equal(a.financeExpenseTotals({from:'2026-12-01',to:'2026-12-31'}).supplierPayments,150);
  db.supplierPayments[0].date='';
  const noDate=a.financeSupplierReconciliation({from:'2026-12-01',to:'2026-12-31'});assert.equal(noDate.actualPayments,150,'bağlı gerçek kasa hareketi ödeme tarihini sağlar');
});

test('hurda alış bedeli akü cirosundan düşmez, belirsiz tedarikçi mahsubu gelir sayılmaz',()=>{
  const a=app(),db=a.getDb();db.items=[{id:'i',serial:'BAT-1',modelId:'m',status:'sold',costPrice:2000}];
  db.sales=[{id:'sale',itemId:'i',date:'2026-12-10',price:4500,vatRate:0,costSnapshot:2000,weightedAverageCostSnapshot:1000}];
  db.scrapBatteries=[{id:'old',saleId:'sale',date:'2026-12-10',customerCredit:500,creditTreatment:'scrap_purchase',creditVatRate:0,status:'stock'},{id:'ambiguous',saleId:'sale',date:'2026-12-10',customerCredit:40,creditTreatment:'',status:'stock'}];
  db.scrapMovements=[{id:'supplier-settlement',scrapId:'old',date:'2026-12-11',type:'supplier',amount:500,profitTreatment:''},{id:'confirmed-sale',scrapId:'old',date:'2026-12-12',type:'supplier',amount:200,profitTreatment:'sale',vatRate:0}];
  const income=a.financeIncomeTotals({from:'2026-12-01',to:'2026-12-31'});
  assert.equal(income.battery,4500);assert.equal(income.scrap,200);assert.equal(income.supplierOffsets,500);assert.equal(income.unresolvedCredits,40);
  assert.equal(income.total,4700);const profit=a.netProfitReport(null,{from:'2026-12-01',to:'2026-12-31'});
  assert.equal(profit.rows[0].excluded,true,'tanımsız eski akü işlemi net kârdan çıkarılır');assert.equal(profit.scrapRows.find(row=>row.movement.id==='supplier-settlement').excluded,true);
});

test('rapor kârı satış anındaki ağırlıklı ortalama maliyeti kullanır ve fiziksel stok değerini ayrı tutar',async()=>{
  const a=app(),db=a.getDb();db.models=[{id:'a5',brand:'VARTA',code:'A5',name:'A5'},{id:'e11',brand:'VARTA',code:'E11',name:'E11'}];
  db.items=[{id:'sold-a5',serial:'A5-1',modelId:'a5',status:'sold',costPrice:14330.99},{id:'sold-e11',serial:'E11-1',modelId:'e11',status:'sold',costPrice:0},...Array.from({length:39},(_,index)=>({id:`stock-${index}`,serial:`STOCK-${index}`,modelId:'a5',status:'stock',costPrice:index===0?206177.36:0}))];
  db.sales=[{id:'sale-a5',itemId:'sold-a5',customerId:'c',date:'2026-12-20',price:14500,vatRate:20,costSnapshot:14330.99,purchaseVatRateSnapshot:0,weightedAverageCostSnapshot:11942.46},{id:'sale-e11',itemId:'sold-e11',customerId:'c',date:'2026-12-21',price:5500,vatRate:20,costSnapshot:0,purchaseVatRateSnapshot:0,weightedAverageCostSnapshot:2963.99}];
  db.payments=[{id:'card',customerId:'c',date:'2026-12-21',type:'collection',method:'card',amount:20000}];
  db.scrapBatteries=[{id:'scrap-1',brand:'İnci',capacity:'105 Ah',voltage:'12 V',status:'stock',date:'2026-12-20',customerCredit:0},{id:'scrap-2',brand:'VARTA',capacity:'74 Ah',voltage:'12 V',status:'stock',date:'2026-12-20',customerCredit:0}];
  db.scrapPriceLists=[{id:'list',month:'2026-08',rates:[{capacityMin:100,capacityMax:110,unitPrice:1094},{capacityMin:70,capacityMax:80,unitPrice:758}]}];
  a.db.expenses=[{id:'expense',date:'2026-12-22',category:'İşletme',amount:120,vatRate:20}];
  const result=a.netProfitReport(null,{from:'2026-12-01',to:'2026-12-31'});
  assert.equal(a.financeIncomeTotals({from:'2026-12-01',to:'2026-12-31'}).battery,20000);
  assert.equal(a.financeIncomeTotals({from:'2026-12-01',to:'2026-12-31'}).scrap,0,'hurda tahmini gerçekleşmiş gelir değildir');
  assert.equal(a.paymentMethodTotals({from:'2026-12-01',to:'2026-12-31'}).find(row=>row.key==='card').collections,20000);
  assert.equal(result.rows[0].revenue,12083.33);assert.equal(result.rows[0].cost,11942.46);assert.equal(result.rows[0].profit,140.87);
  assert.equal(result.rows[1].revenue,4583.33);assert.equal(result.rows[1].cost,2963.99);assert.equal(result.rows[1].profit,1619.34);
  const productSegment=result.financeSegments.find(segment=>segment.id==='battery');assert.equal(productSegment.grossRevenue,20000);assert.equal(productSegment.grossCost,14330.99);assert.equal(productSegment.grossDifference,5669.01);assert.equal(productSegment.revenue,16666.66);assert.equal(productSegment.cost,14906.45);assert.equal(productSegment.profit,1760.21,'segment uses weighted-average margin rather than physical invoice cost');
  assert.equal(result.productProfit,1760.21);assert.equal(result.profit,1660.21,'KDV hariç 100 TL işletme gideri ürün kârından sonra ayrı düşer');assert.equal(a.physicalStockGrossValue(),206177.36);assert.equal(a.reportScrapForecast().total,1852);
  a.setReportSection('finance');const html=a.reportsView();assert.match(html,/Akü \+ katalog ürün kârı · KDV hariç/);assert.match(html,/KDV dahil doğrudan maliyet fiziksel alış maliyetini/);assert.match(html,/İşletme giderleri sonrası hesaplanabilen fark/);assert.match(html,/₺1\.760,21/);assert.match(html,/₺1\.660,21/);assert.doesNotMatch(html,/₺206\.177,36/);assert.doesNotMatch(html,/Tahmini hurda geliri/);a.setReportSection('inventory');assert.match(a.reportsView(),/₺206\.177,36/);a.setReportSection('scrap');assert.match(a.reportsView(),/Tahmini hurda geliri/);
  a.exportReportCsv();const csv=await a.downloadBlobs[0].text();assert.match(csv,/Akü \+ katalog ürün kârı · KDV hariç;1760\.21/);assert.match(csv,/İşletme giderleri sonrası hesaplanabilen fark · KDV hariç;1660\.21/);assert.match(csv,/Alış faturaları · KDV dahil · fatura tarihi/);assert.match(csv,/Hesap notu;"Akü satışında KDV dahil doğrudan maliyet fiziksel alış maliyetidir/);assert.match(csv,/Tahmini hurda geliri/);
  a.printReportSummary();assert.match(a.printedReports[0].body,/Akü \+ katalog ürün kârı · KDV hariç/);assert.match(a.printedReports[0].body,/KDV dahil doğrudan maliyet fiziksel alış maliyetidir/);assert.match(a.printedReports[0].body,/İşletme giderleri sonrası hesaplanabilen fark · KDV hariç[^<]*<\/td><td>₺1\.660,21/);assert.match(a.printedReports[0].body,/Tahmini hurda geliri/);
});

test('şahsi ödemeli mevcut giderler iş emrine ID ile bağlanır, kârda bir kez düşer ve cari/geri ödeme değişmez',async()=>{
  const a=app(),db=a.getDb(),range={from:'2026-12-29',to:'2026-12-29'};
  db.partnerAccounts=[{id:'staff',name:'Teknisyen',openingBalance:0}];db.partnerPayments=[{id:'repayment',partnerId:'staff',date:'2026-12-29',amount:5000}];
  db.workOrders=[{id:'wo',number:'IS-20261229-001',customerId:'customer',date:'2026-12-29',stage:'completed',module:'general',laborPrice:40000,laborVatRate:20,laborCost:0,lines:[]}];
  db.partnerExpenses=[{id:'pe-13150',partnerId:'staff',date:'2026-12-29',amount:13150,lines:[{quantity:1,unitAmount:13150,vatRate:20,category:'Parça'}]},{id:'pe-580',partnerId:'staff',date:'2026-12-29',amount:580,lines:[{quantity:1,unitAmount:580,vatRate:20,category:'Sarf'}]}];
  const balanceBefore=a.partnerBalance('staff'),paidBefore=a.partnerPaidTotal('staff'),linked=a.updateWorkOrderExpenseLinks('wo',['pe-13150','pe-580']);assert.equal(linked.changed,true);assert.equal(linked.count,2);
  assert.equal(a.workOrderTotals(db.workOrders[0]).revenue,40000);assert.equal(a.workOrderTotals(db.workOrders[0]).cost,13730);assert.equal(a.workOrderTotals(db.workOrders[0]).personalCost,13730);
  const report=a.netProfitReport(null,range),workOrder=report.workOrderRows[0],segment=report.financeSegments.find(row=>row.id==='work-orders');
  assert.deepEqual([workOrder.grossRevenue,workOrder.grossCost,workOrder.grossRevenue-workOrder.grossCost,workOrder.revenue,workOrder.cost,workOrder.profit],[40000,13730,26270,33333.33,11441.66,21891.67]);
  assert.deepEqual([segment.grossRevenue,segment.grossCost,segment.grossDifference,segment.revenue,segment.cost,segment.profit],[40000,13730,26270,33333.33,11441.66,21891.67]);
  assert.equal(report.partnerExpenseRows.length,0,'tamamlanmış iş emrine bağlanan gider genel gider bölümünde ikinci kez sayılmaz');
  assert.equal(a.financeExpenseTotals(range).workOrders,13730);assert.equal(a.financeExpenseTotals(range).operating,0);assert.equal(a.financeExpenseCategoryRows(range).length,0);
  assert.equal(a.partnerBalance('staff'),balanceBefore);assert.equal(a.partnerPaidTotal('staff'),paidBefore);assert.equal(balanceBefore,8730);
  a.setReportSection('services');const html=a.reportsView();assert.match(html,/Servis iş emirleri/);assert.match(html,/21\.891,67/);assert.doesNotMatch(html,/Dönem finans özeti/);a.setReportSection('finance');assert.match(a.reportsView(),/KDV dahil gelir/);assert.match(a.reportsView(),/Gelir-maliyet farkı/);
  a.exportReportCsv();const csv=await a.downloadBlobs[0].text();assert.match(csv,/Servis iş emirleri;40000;13730;26270;33333\.33;11441\.66;21891\.67/);
  a.printReportSummary();assert.match(a.printedReports[0].body,/Servis iş emirleri/);assert.match(a.printedReports[0].body,/₺26\.270,00/);assert.match(a.printedReports[0].body,/₺21\.891,67/);
});

test('iş emri bağlantısı dönem kârını izler, çözülünce gider kendi dönemine döner ve çift atama engellenir',()=>{
  const a=app(),db=a.getDb();db.partnerAccounts=[{id:'staff',name:'Teknisyen'}];db.partnerExpenses=[{id:'pe',partnerId:'staff',date:'2026-12-30',amount:1200,lines:[{quantity:1,unitAmount:1200,vatRate:20,category:'Parça'}]}];db.workOrders=[{id:'wo-a',number:'IS-A',customerId:'customer',date:'2026-12-29',stage:'completed',laborPrice:2400,laborVatRate:20,lines:[]},{id:'wo-b',number:'IS-B',customerId:'customer',date:'2026-12-29',stage:'completed',laborPrice:0,laborVatRate:20,lines:[]}];
  a.updateWorkOrderExpenseLinks('wo-a',['pe']);assert.equal(a.netProfitReport(null,{from:'2026-12-29',to:'2026-12-29'}).workOrderRows[0].cost,1000);assert.equal(a.netProfitReport(null,{from:'2026-12-30',to:'2026-12-30'}).partnerExpenseRows.length,0);
  assert.throws(()=>a.updateWorkOrderExpenseLinks('wo-b',['pe']),/başka iş emrine bağlı/);assert.equal(db.partnerExpenses[0].workOrderId,'wo-a');
  a.updateWorkOrderExpenseLinks('wo-a',[]);const unlinked=a.netProfitReport(null,{from:'2026-12-30',to:'2026-12-30'});assert.equal(unlinked.partnerExpenseRows[0].cost,1000);assert.equal(unlinked.workOrderRows.length,0);
  assert.throws(()=>a.updateWorkOrderExpenseLinks('wo-a',['pe','pe']),/birden fazla seçilemez/);assert.equal(db.partnerExpenses[0].workOrderId,undefined);
});

test('iş emri ayrıntı penceresi açılır ve arayüzden üç şahsi gider iki emre bağlanır',()=>{
  const a=app(),db=a.getDb(),range={from:'2026-12-29',to:'2026-12-29'};
  db.partnerAccounts=[{id:'staff',name:'Sentetik teknisyen',openingBalance:0}];
  db.partnerExpenses=[
    {id:'pe-13150',partnerId:'staff',date:'2026-12-29',amount:13150,lines:[{quantity:1,unitAmount:13150,vatRate:20,category:'Parça'}]},
    {id:'pe-580',partnerId:'staff',date:'2026-12-29',amount:580,lines:[{quantity:1,unitAmount:580,vatRate:20,category:'Sarf'}]},
    {id:'pe-2400',partnerId:'staff',date:'2026-12-29',amount:2400,lines:[{quantity:1,unitAmount:2400,vatRate:20,category:'Parça'}]}
  ];
  db.workOrders=[
    {id:'wo-a',number:'IS-20261229-001',customerId:'customer',date:'2026-12-29',stage:'completed',module:'general',title:'Sentetik servis A',laborPrice:40000,laborVatRate:20,laborCost:0,lines:[]},
    {id:'wo-b',number:'IS-20261229-002',customerId:'customer',date:'2026-12-29',stage:'completed',module:'general',title:'Sentetik servis B',laborPrice:12000,laborVatRate:20,laborCost:0,lines:[]}
  ];
  a.save();const partnerBalanceBefore=a.partnerBalance('staff'),partnerPaidBefore=a.partnerPaidTotal('staff');
  a.showWorkOrder('wo-a');
  const detail=a.modalNodes.at(-1);assert.match(detail.innerHTML,/IS-20261229-001 · ayrıntı/);assert.match(detail.innerHTML,/Sentetik servis A/);assert.match(detail.innerHTML,/Şahsi ödemeli giderler · 0/);assert.match(detail.innerHTML,/Mevcut şahsi giderleri bağla \/ düzenle/);
  const linkButton=detail.querySelector('[data-action="workorder-expense-link"]');assert.ok(linkButton,'detay penceresi bağlama düğmesi DOM içinde bulunmalı');assert.ok(linkButton.handlers.click,'detay penceresi bağlama düğmesi doğrudan click handler almalı');linkButton.click();const linkedFromDetail=a.modalNodes.at(-1);assert.notEqual(linkedFromDetail,detail,'ayrıntı düğmesi gider formunu açmalı');assert.match(linkedFromDetail.innerHTML,/mevcut giderleri bağla/);assert.ok(linkedFromDetail.querySelector('#workorder-expense-link-form').submitHandler,'açılan form kaydetme davranışına sahip olmalı');linkedFromDetail.remove();
  const submitLinks=(orderId,ids)=>{a.openWorkOrderExpenseLink(orderId);const modal=a.modalNodes.at(-1),form=modal.querySelector('#workorder-expense-link-form');assert.ok(form,'gider bağlantı formu DOM içinde oluşmalı');assert.ok(form.submitHandler,'gider bağlantı formu submit handler almalı');form.inputs=ids.map(value=>({value,checked:true}));form.submitHandler({preventDefault(){},currentTarget:form});assert.equal(modal.removed,true,'kaydet sonrası bağlantı penceresi kapanmalı');};
  submitLinks('wo-a',['pe-13150','pe-580']);
  a.openWorkOrderExpenseLink('wo-b');const secondModal=a.modalNodes.at(-1);assert.match(secondModal.innerHTML,/value="pe-13150"[^>]*disabled/);assert.match(secondModal.innerHTML,/value="pe-580"[^>]*disabled/);
  const secondForm=secondModal.querySelector('#workorder-expense-link-form');secondForm.inputs=[{value:'pe-2400',checked:true}];secondForm.submitHandler({preventDefault(){},currentTarget:secondForm});
  assert.deepEqual(a.getDb().partnerExpenses.map(expense=>expense.workOrderId),['wo-a','wo-a','wo-b']);
  assert.throws(()=>a.updateWorkOrderExpenseLinks('wo-b',['pe-13150']),/başka iş emrine bağlı/);
  const report=a.netProfitReport(null,range),first=report.workOrderRows.find(row=>row.workOrder.id==='wo-a'),second=report.workOrderRows.find(row=>row.workOrder.id==='wo-b');
  assert.deepEqual([first.grossRevenue,first.grossCost,first.revenue,first.cost,first.profit],[40000,13730,33333.33,11441.66,21891.67]);
  assert.deepEqual([second.grossRevenue,second.grossCost,second.revenue,second.cost,second.profit],[12000,2400,10000,2000,8000]);
  assert.equal(report.partnerExpenseRows.length,0,'üç gider tamamlanmış iki iş emrinde tek kez görünür');
  assert.equal(a.partnerBalance('staff'),partnerBalanceBefore,'bağlama kişi cari borcunu değiştirmez');assert.equal(a.partnerPaidTotal('staff'),partnerPaidBefore,'bağlama şahsi geri ödeme toplamını değiştirmez');
  a.showWorkOrder('wo-a');const refreshed=a.modalNodes.at(-1);assert.match(refreshed.innerHTML,/Şahsi ödemeli giderler · 2/);assert.match(refreshed.innerHTML,/₺13\.150,00/);assert.match(refreshed.innerHTML,/₺580,00/);
});

test('eksik KDV veya yetki iş emri giderini yanlış kâra katmaz',()=>{
  const a=app(),db=a.getDb();db.partnerAccounts=[{id:'staff',name:'Teknisyen'}];db.workOrders=[{id:'wo',number:'IS-20261229-001',date:'2026-12-29',stage:'completed',laborPrice:40000,laborVatRate:20,lines:[]}];db.partnerExpenses=[{id:'pe',partnerId:'staff',date:'2026-12-29',amount:13150,lines:[{quantity:1,unitAmount:13150,vatRate:''}]}];
  a.currentUser.role='service';assert.throws(()=>a.updateWorkOrderExpenseLinks('wo',['pe']),/yetkisi gerekir/);assert.equal(db.partnerExpenses[0].workOrderId,undefined);
  a.currentUser.role='admin';a.updateWorkOrderExpenseLinks('wo',['pe']);const result=a.netProfitReport(null,{from:'2026-12-29',to:'2026-12-29'}),segment=result.financeSegments.find(row=>row.id==='work-orders');assert.equal(result.workOrderRows[0].excluded,true);assert.match(result.workOrderRows[0].status,/KDV bilgisi eksik/);assert.deepEqual([segment.count,segment.unresolved,segment.profit],[0,1,0]);assert.equal(result.financeTotal.count,0);
  a.setReportSection('finance');assert.match(a.reportsView(),/Şahsi ödemeli giderde KDV bilgisi eksik/);
});

test('satış anındaki ağırlıklı maliyeti eksik satış kârda 0 varsayılmaz, inceleme bekler',()=>{
  const a=app();a.db.items=[{id:'i',serial:'BAT-1',modelId:'m',status:'sold',costPrice:1000}];a.db.sales=[{id:'sale',itemId:'i',date:'2026-12-10',price:1500,vatRate:20,costSnapshot:1000,purchaseVatRateSnapshot:20}];a.db.returns=[{saleId:'sale',date:'2026-12-11',amount:1500}];
  const report=a.netProfitReport(null,{from:'2026-12-01',to:'2026-12-31'});assert.equal(report.rows[0].excluded,true);assert.match(report.rows[0].status,/ağırlıklı ortalama maliyet eksik/);assert.equal(report.returnRows[0].excluded,true);assert.match(report.returnRows[0].status,/maliyet bilgisi eksik/);assert.equal(report.calculated.length,0);assert.equal(report.profit,0);
  a.setReportSection('finance');assert.match(a.reportsView(),/2 hareket inceleme bekliyor/);
});

test('tedarikçi fiili ödeme toplamı ödenmiş fatura durumundan ayrı hesaplanır',()=>{
  const a=app();a.db.suppliers=[{id:'s',name:'Tedarikçi'}];
  a.db.purchaseInvoices=[{id:'invoice',supplierId:'s',payment:'paid',totals:{total:9718681},priceDifferences:[{status:'active',settlementMode:'invoice_cost_reduction',totalAmount:4859.81},{status:'reversed',settlementMode:'invoice_cost_reduction',totalAmount:100}]}];
  a.db.supplierPayments=[{id:'payment',supplierId:'s',amount:100,roundingAdjustment:0.01}];
  a.db.expenses=[{id:'expense',supplierId:'s',amount:80,payments:[{amount:30},{amount:10}]}];a.db.fixedAssets=[{id:'asset',supplierId:'s',amount:30,payments:[{amount:20}]}];
  const paid=a.supplierPaidBreakdown('s');assert.equal(paid.invoices,92327);assert.equal(paid.actual,160);assert.equal(paid.other,160);assert.equal(paid.total,160);assert.equal(a.supplierPaidTotal('s'),160);
  const view=a.suppliersView();assert.match(view,/Faturada ödendi · durum/);assert.match(view,/Fiili ödeme kayıtları/);assert.doesNotMatch(view,/Toplam ödenen/);
});

test('demirbaşın şahsi ödemesi seçilen kişinin carisine eklenir; kasa, gider ve kârı tekrar saymaz',()=>{
  const a=app(),db=a.getDb(),today=a.today();a.setRole('admin');
  db.suppliers=[{id:'asset-supplier-syn',name:'Sentetik demirbaş tedarikçisi'}];
  db.partnerAccounts=[{id:'person-syn',name:'Sentetik ödeyen',openingBalance:25}];
  db.partnerExpenses=[{id:'personal-expense-syn',partnerId:'person-syn',date:today,amount:75,lines:[{category:'Diğer',description:'Sentetik gider',quantity:1,unitAmount:75,vatRate:20}]}];
  db.partnerPayments=[{id:'partner-repayment-syn',partnerId:'person-syn',date:today,amount:20}];
  db.fixedAssets=[{id:'asset-syn',name:'Sentetik test cihazı',category:'Ekipman / takım',supplierId:'asset-supplier-syn',purchaseDate:today,amount:1000,vatRate:20,payments:[]}];
  db.cashAccounts=[{id:'company-bank-syn',name:'Şirket banka hesabı · sentetik',kind:'Banka',openingBalance:500,active:true}];db.cashMovements=[];
  const before={balance:a.partnerBalance('person-syn'),cash:a.cashAccountBalance('company-bank-syn'),supplier:a.supplierBalance('asset-supplier-syn'),income:JSON.stringify(a.financeIncomeTotals({from:today,to:today})),profit:JSON.stringify(a.netProfitReport()),expenses:JSON.stringify(a.financeExpenseTotals({from:today,to:today}))};
  assert.throws(()=>a.recordFinancialPayment('asset','asset-syn',{amount:'1.00',date:'2026-02-30',payerType:'personal',partnerId:'person-syn'}),/tutarı, tarihi ve kalan borcu/);
  const payment=a.recordFinancialPayment('asset','asset-syn',{amount:'200.00',date:today,payerType:'personal',partnerId:'person-syn',note:'Kişisel banka hesabından',requestKey:'asset-personal-pay-syn'});
  assert.equal(payment.payerType,'personal');assert.equal(payment.partnerId,'person-syn');assert.equal(payment.accountId,'');
  assert.equal(a.partnerFixedAssetPaymentTotal('person-syn'),200);assert.equal(a.partnerBalance('person-syn'),before.balance+200);
  assert.equal(a.financialPaid(db.fixedAssets[0]),200);assert.equal(a.financialRemaining(db.fixedAssets[0]),800);assert.equal(a.supplierBalance('asset-supplier-syn'),before.supplier-200);
  assert.equal(a.cashAccountBalance('company-bank-syn'),before.cash);assert.equal(db.cashMovements.length,0);
  assert.equal(JSON.stringify(a.financeIncomeTotals({from:today,to:today})),before.income);assert.equal(JSON.stringify(a.netProfitReport()),before.profit);const expensesAfter=a.financeExpenseTotals({from:today,to:today}),expensesBefore=JSON.parse(before.expenses);for(const key of ['battery','products','service','workOrders','operating','fixedAssets'])assert.equal(expensesAfter[key],expensesBefore[key]);assert.equal(expensesAfter.supplierPayments,expensesBefore.supplierPayments+200,'tedarikçiye şahsen ödenen tutar tedarikçi ödeme mutabakatında görünmeli');
  assert.equal(a.recordFinancialPayment('asset','asset-syn',{amount:'200.00',date:today,payerType:'personal',partnerId:'person-syn',requestKey:'asset-personal-pay-syn'}),payment,'aynı request key yeniden ödeme yaratmamalı');assert.equal(db.fixedAssets[0].payments.length,1);assert.equal(a.partnerBalance('person-syn'),before.balance+200);
  const page=a.cashView();assert.match(page,/şahsi ödemeli demirbaş/);assert.match(page,/Şahsi ödeme carileri/);assert.match(page,/Sentetik test cihazı/);assert.match(page,/Şahsi cari · Sentetik ödeyen/);assert.match(page,/Şahsi gider \+ demirbaş ödemesi/);
  const legacy=a.normalize({models:[],items:[],customers:[],fixedAssets:[{id:'old-asset',name:'Eski demirbaş',amount:100,payments:[{id:'old-company-payment',amount:20,accountId:'company-bank-syn'}]}]});assert.equal(legacy.fixedAssets[0].payments[0].payerType,undefined,'eski şirket ödemesi uyumluluğu korunmalı');
  const companyPayment=a.recordFinancialPayment('asset','asset-syn',{amount:'100.00',date:today,payerType:'company',accountId:'company-bank-syn',requestKey:'asset-company-pay-syn'});assert.equal(companyPayment.payerType,'company');assert.equal(db.cashMovements.length,1);assert.equal(a.cashAccountBalance('company-bank-syn'),before.cash-100);assert.equal(a.partnerBalance('person-syn'),before.balance+200);
  const backup=structuredClone(db);backup.expenseCategories=[];backup.assetCategories=[];assert.doesNotThrow(()=>a.validateBackupCandidate(backup));
  const missingPartner=structuredClone(backup);missingPartner.fixedAssets[0].payments[0].partnerId='missing';assert.throws(()=>a.validateBackupCandidate(missingPartner),/şahsi cariye/);
  const companyAccountLeak=structuredClone(backup);companyAccountLeak.fixedAssets[0].payments[0].accountId='company-bank-syn';assert.throws(()=>a.validateBackupCandidate(companyAccountLeak),/şahsi cariye/);
  const personalExpense=structuredClone(backup);personalExpense.expenses=[{id:'expense-syn',amount:10,payments:[{id:'expense-personal-syn',date:today,amount:1,payerType:'personal',partnerId:'person-syn'}]}];assert.throws(()=>a.validateBackupCandidate(personalExpense),/yalnız demirbaş/);
  a.save();a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true,'cash.partners.view':true,'cash.partners.create':true});const noUndoView=a.cashView();assert.doesNotMatch(noUndoView,new RegExp(`data-action="financial-payment-undo" data-id="${payment.id}"`));a.undoFinancialPayment(payment.id);assert.equal(a.getDb().fixedAssets[0].payments.length,2,'kişisel ödeme için ayrı geri alma yetkisi gerekir');assert.equal(a.partnerBalance('person-syn'),before.balance+200);
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true});const hiddenPartnerView=a.cashView();assert.match(hiddenPartnerView,/Şahsi ödeme · kişi bilgisi gizli/);assert.doesNotMatch(hiddenPartnerView,/Şahsi cari · Sentetik ödeyen/);
  a.setRole('admin');a.undoFinancialPayment(payment.id);assert.equal(a.getDb().fixedAssets[0].payments.length,1);assert.equal(a.partnerBalance('person-syn'),before.balance);assert.equal(a.cashAccountBalance('company-bank-syn'),before.cash-100);assert.equal(a.getDb().reversals.at(-1).type,'financial_payment');
  a.getDb().expenses=[{id:'expense-syn',category:'Sentetik masraf',amount:10,payments:[]}];a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true});assert.throws(()=>a.recordFinancialPayment('asset','asset-syn',{amount:'1.00',date:today,payerType:'personal',partnerId:'person-syn'}),/Şahsi ödeme carisini bağlama yetkiniz yok/);assert.throws(()=>a.recordFinancialPayment('expense','expense-syn',{amount:'1.00',date:today,payerType:'personal',partnerId:'person-syn'}),/yalnız demirbaş/);
});

test('rapor, CSV ve yazdırma stok değerinde aktif fiyat farkını uygular; bedelsiz ürünü ve satılmış seriyi doğru ayırır',async()=>{
  const a=app(),db=a.getDb();db.models=[{id:'model',brand:'VARTA',code:'A8',name:'A8',reorderLevel:0}];
  db.purchaseInvoices=[{id:'invoice',priceDifferences:[{id:'diff-active',status:'active'}]}];
  db.items=[
    {id:'paid-stock',modelId:'model',status:'stock',costPrice:100,costAdjustments:[{priceDifferenceId:'diff-active',grossReduction:10}]},
    {id:'free-stock',modelId:'model',status:'stock',costPrice:0,freeOfCharge:true},
    {id:'sold-item',modelId:'model',status:'sold',costPrice:200,costAdjustments:[{priceDifferenceId:'diff-active',grossReduction:20}]}
  ];
  assert.equal(a.physicalStockGrossValue(),90);
  a.setReportSection('inventory');const html=a.reportsView();
  assert.match(html,/Satılabilir stok değeri/);assert.match(html,/₺90,00/);assert.match(html,/2 seri · fiyat farkı sonrası alış maliyeti · KDV dahil/);
  assert.equal(a.currentItemGrossCost(db.items[2]),180,'satılmış ürünün güncel maliyeti fiziksel stok toplamına katılmaz');
  a.exportReportCsv();const csv=await a.downloadBlobs[0].text();
  assert.match(csv,/Satılabilir stok değeri · fiyat farkı sonrası · KDV dahil;90/);
  assert.match(a.downloads[0].download,/^rehber-oto-finans-raporu-\d{4}-\d{2}-\d{2}\.csv$/);
  a.printReportSummary();assert.match(a.printedReports[0].body,/Satılabilir stok değeri · fiyat farkı sonrası · KDV dahil · güncel<\/td><td>₺90,00/);
});

test('rapor, CSV ve yazdırma güncel hurda tahminini ayrı gösterir; dönem, tahsilat ve satış kârını değiştirmez',async()=>{
  const a=app(),db=a.getDb();db.models=[{id:'model',brand:'VARTA',code:'A8',name:'A8',reorderLevel:0}];
  db.items=[{id:'sale-item-1',modelId:'model',serial:'S-1',status:'sold',costPrice:1000,purchaseVatRate:20},{id:'sale-item-2',modelId:'model',serial:'S-2',status:'sold',costPrice:1000,purchaseVatRate:20}];
  db.sales=[{id:'sale-1',itemId:'sale-item-1',customerId:'c',date:'2025-06-10',price:1500,vatRate:20,costSnapshot:1000,purchaseVatRateSnapshot:20},{id:'sale-2',itemId:'sale-item-2',customerId:'c',date:'2025-06-20',price:1600,vatRate:20,costSnapshot:1000,purchaseVatRateSnapshot:20}];
  db.scrapBatteries=[{id:'scrap-inci',brand:'İnci',capacity:'105 Ah',voltage:'12 V',date:'2026-07-01',status:'stock',customerCredit:0},{id:'scrap-varta',brand:'VARTA',capacity:'74 Ah',voltage:'12 V',date:'2026-07-02',status:'stock',customerCredit:0}];
  a.setReportPeriod('2025-06-01','2025-06-30');
  const range={from:'',to:''};
  const beforeIncome=JSON.parse(JSON.stringify(a.financeIncomeTotals(range)));
  const beforeProfit=JSON.parse(JSON.stringify(a.netProfitReport(null,range).rows.map(row=>({saleId:row.sale.id,profit:row.profit}))));
  const beforeAccounting={customerBalance:a.balance('c'),supplierBalance:a.supplierBalance('s'),cashMovements:db.cashMovements.length,invoices:db.purchaseInvoices.length,scrapMovements:db.scrapMovements.length};
  db.scrapPriceLists=[{id:'scrap-list-2026-08',month:'2026-08',sourceName:'Ağustos 2026',rates:[{label:'100–110 Ah',capacityMin:100,capacityMax:110,unitPrice:1094},{label:'70–80 Ah',capacityMin:70,capacityMax:80,unitPrice:758}]}];
  const estimate=a.reportScrapForecast();assert.equal(estimate.total,1852);assert.equal(estimate.summary.matched,2);assert.equal(estimate.summary.unmatched,0);
  assert.deepEqual(JSON.parse(JSON.stringify(a.financeIncomeTotals(range))),beforeIncome);assert.equal(beforeIncome.scrap,0);
  assert.deepEqual(JSON.parse(JSON.stringify(a.netProfitReport(null,range).rows.map(row=>({saleId:row.sale.id,profit:row.profit})))),beforeProfit);
  assert.deepEqual({customerBalance:a.balance('c'),supplierBalance:a.supplierBalance('s'),cashMovements:db.cashMovements.length,invoices:db.purchaseInvoices.length,scrapMovements:db.scrapMovements.length},beforeAccounting);
  a.setReportSection('scrap');const html=a.reportsView();assert.match(html,/Tahmini hurda geliri/);assert.match(html,/₺1\.852,00/);assert.match(html,/Ağustos 2026 listesi · güncel hurda stoğu/);assert.match(html,/2 eşleşti · 0 bekliyor/);assert.match(html,/dönem filtresinden bağımsız/);assert.match(html,/tahsil edilmiş gelir, cari, kasa, fatura veya KDV hariç kâr toplamına eklenmez/);
  a.setReportSection('finance');assert.doesNotMatch(a.reportsView(),/Tahmini hurda geliri/,'hurda tahmini finans sekmesine taşınmaz');a.setReportSection('scrap');const scrapTab=a.reportsView();assert.match(scrapTab,/Tahmini hurda geliri/);assert.match(scrapTab,/₺1\.852,00/);assert.match(scrapTab,/dönem filtresinden bağımsız/);
  a.exportReportCsv();const csv=await a.downloadBlobs[0].text();assert.match(csv,/Tahmini hurda geliri \(bilgi amaçlı, toplam dışı\) · Ağustos 2026 listesi · 2 eşleşti · 0 bekliyor · güncel stok · dönem filtresinden bağımsız;1852/);assert.ok(csv.indexOf('Tahmini hurda geliri (bilgi amaçlı, toplam dışı)')>csv.indexOf('İşletme giderleri sonrası hesaplanabilen fark'));
  a.printReportSummary();assert.match(a.printedReports[0].body,/İşletme giderleri sonrası hesaplanabilen fark · KDV hariç[\s\S]*?Tahmini hurda geliri \(bilgi amaçlı, toplam dışı\) · Ağustos 2026 listesi · 2 eşleşti · 0 bekliyor · güncel stok · dönem filtresinden bağımsız<\/td><td>₺1\.852,00/);
  a.disposeScrap('scrap-varta',{type:'unit',buyer:'Hurda alıcısı',amount:'758',date:'2026-08-20',vatRate:'20'});
  assert.equal(a.reportScrapForecast().total,1094);assert.equal(a.reportScrapForecast().summary.matched,1);assert.equal(a.financeIncomeTotals({from:'2026-08-01',to:'2026-08-31'}).scrap,758);
  assert.deepEqual(JSON.parse(JSON.stringify(a.netProfitReport(null,range).rows.map(row=>({saleId:row.sale.id,profit:row.profit})))),beforeProfit);
});

test('hurda raporu liste yok ve fiyat eşleşmesi yok durumlarını ayırır; hurda yetkisi olmayan personele tahmini göstermez',async()=>{
  const a=app(),db=a.getDb();db.scrapBatteries=[{id:'unknown-capacity',brand:'Bilinmeyen',capacity:'?',voltage:'12 V',status:'stock'}];
  let estimate=a.reportScrapForecast();assert.equal(estimate.total,null);assert.equal(estimate.summary.matched,0);assert.equal(estimate.summary.unmatched,1);
  a.setReportSection('scrap');let html=a.reportsView();assert.match(html,/Liste yok/);assert.match(html,/Güncel hurda stoğu · fiyat listesi yok/);assert.match(html,/0 eşleşti · 1 bekliyor/);
  db.scrapPriceLists=[{id:'no-match-list',month:'2026-08',rates:[{label:'70–80 Ah',capacityMin:70,capacityMax:80,unitPrice:758}]}];
  estimate=a.reportScrapForecast();assert.equal(estimate.total,0);assert.equal(estimate.summary.matched,0);assert.equal(estimate.summary.unmatched,1);
  html=a.reportsView();assert.match(html,/₺0,00/);assert.match(html,/0 eşleşti · 1 bekliyor/);
  a.setRole('custom',{__manualPermissions:true,'reports.view':true,'reports.revenue.view':true,'reports.profit.view':true});assert.equal(a.reportScrapForecast(),null);assert.doesNotMatch(a.reportsView(),/Tahmini hurda geliri/);
  a.exportReportCsv();const csv=await a.downloadBlobs[0].text();assert.doesNotMatch(csv,/Tahmini hurda geliri/);
  a.printReportSummary();assert.doesNotMatch(a.printedReports[0].body,/Tahmini hurda geliri/);
});

test('iş emri ürünleri tamamlanırken stoktan bir kez düşer ve maliyet anlık görüntüsü saklanır',()=>{
  const a=app();a.db.products.push({id:'filter',name:'Yağ filtresi',kind:'product',unit:'adet',openingQty:5,unitCost:425,purchaseVatRate:20});
  const order={id:'work-1',number:'IS-TEST-001',date:'2026-12-26',lines:[{productId:'filter',quantity:2,unitPrice:700}]};
  assert.equal(a.appendInventoryConsumption(order),true);assert.equal(a.businessProductStock('filter'),3);assert.equal(order.lines[0].unitCost,425);assert.equal(order.lines[0].purchaseVatRate,20);
  assert.equal(a.appendInventoryConsumption(order),false);assert.equal(a.businessProductStock('filter'),3);assert.equal(a.db.inventoryMovements.length,1);
});

test('iş emrinde stok yetersizse hiçbir stok hareketi veya maliyet kopyası yazılmaz',()=>{
  const a=app();a.db.products.push({id:'filter',name:'Yağ filtresi',kind:'product',openingQty:2,unitCost:425,purchaseVatRate:20});
  const order={id:'work-2',number:'IS-TEST-002',date:'2026-12-26',lines:[{productId:'filter',quantity:3,unitPrice:700}]};
  assert.throws(()=>a.appendInventoryConsumption(order),/stokta yetersiz/);assert.equal(a.businessProductStock('filter'),2);assert.equal(a.db.inventoryMovements.length,0);assert.equal(order.lines[0].unitCost,undefined);
});

test('KARAT bedelsiz ürün maliyeti yalnız aynı modelin ücretli adetlerine dağıtılır',()=>{
  const a=app();a.db.suppliers=[{id:'karat',name:'KARAT Güç Sistemleri'}];
  a.db.items=[...Array.from({length:3},(_,i)=>({id:`paid-${i}`,modelId:'N70',supplierId:'karat',status:'stock',weightedAverageCostNet:6193.01})),...Array.from({length:3},(_,i)=>({id:`free-${i}`,modelId:'N70',supplierId:'karat',status:'stock',freeOfCharge:true,weightedAverageCostNet:0})),{id:'other-model',modelId:'N60',supplierId:'karat',status:'stock',weightedAverageCostNet:5000}];
  assert.equal(a.calculateWeightedStockAverage('N70'),3096.505);assert.equal(a.calculateWeightedStockAverage('N60'),5000);
  a.db.items.push({id:'other-supplier-free',modelId:'N70',supplierId:'other',status:'stock',freeOfCharge:true,weightedAverageCostNet:0});
  assert.equal(a.calculateWeightedStockAverage('N70'),3096.505);
});

test('KDV hariç kâr yalnız verisi yeterli satışlardan hesaplanır ve bedelsiz ürün sıfır maliyetlidir',()=>{
  const a=app();a.db.items=[{id:'i1',costPrice:0,purchaseVatRate:'',freeOfCharge:true},{id:'i2',costPrice:6000,purchaseVatRate:20},{id:'i3',costPrice:1200,purchaseVatRate:''},{id:'i4',costPrice:1200,purchaseVatRate:20}];
  a.db.sales=[{id:'free',itemId:'i1',customerId:'c',price:9289.51,vatRate:20,costSnapshot:0,weightedAverageCostSnapshot:0},{id:'paid',itemId:'i2',customerId:'c',price:7500,vatRate:20,costSnapshot:6000,purchaseVatRateSnapshot:20,weightedAverageCostSnapshot:5000},{id:'missing',itemId:'i3',customerId:'c',price:2400,vatRate:20,costSnapshot:1200},{id:'scrap',itemId:'i4',customerId:'c',price:2400,vatRate:20,costSnapshot:1200},{id:'returned',itemId:'i4',customerId:'c',price:2400,vatRate:20,costSnapshot:1200,weightedAverageCostSnapshot:1000}];
  a.db.scrapBatteries=[{saleId:'scrap',customerCredit:500}];a.db.returns=[{saleId:'returned',amount:2400}];a.db.services=[{customerId:'c',stage:'completed',roadFee:100}];
  const r=a.netProfitReport();assert.equal(r.included.length,3);assert.equal(r.pending.length,2);assert.equal(r.serviceCount,1);assert.equal(r.revenue,13991.26);assert.equal(r.cost,5000);assert.equal(r.profit,8991.26);assert.equal(r.rows[0].cost,0);assert.equal(r.rows[0].profit,7741.26);
  a.db.items[1].purchaseVatRate=10;assert.equal(a.netProfitReport().rows[1].cost,5000,'satış anındaki ağırlıklı maliyet mevcut stok kartındaki KDV değişiminden etkilenmez');
  a.db.sales[1].purchaseVatRateSnapshot='';a.db.items[1].costPrice=7000;assert.equal(a.netProfitReport().rows[1].cost,5000,'satış anında saklanan maliyet güvenilir kaynaktır');
});

test('eksik KDV oranı sıfır olarak varsayılmaz',()=>{
  const a=app();const normalized=a.normalize({models:[],items:[{id:'i',costPrice:100}],sales:[{itemId:'i',price:120}],customers:[]});assert.equal(normalized.sales[0].vatRate,'');
});

test('eski akü indirimi, hurda satışı ve hizmet KDV hariç birlikte hesaplanır',()=>{
  const a=app();a.db.items=[{id:'i',costPrice:3000,purchaseVatRate:20}];a.db.sales=[{id:'s',itemId:'i',customerId:'c',date:'2026-12-20',price:4500,vatRate:20,costSnapshot:3000,weightedAverageCostSnapshot:2500}];
  a.db.scrapBatteries=[{id:'h',saleId:'s',customerId:'c',customerCredit:500,creditTreatment:'discount'}];a.db.scrapMovements=[{id:'h1',scrapId:'h',type:'unit',date:'2026-12-21',amount:1200,vatRate:20}];
  a.db.services=[{id:'j',customerId:'c',stage:'completed',roadFee:200,serviceFee:100,fuelCost:60,otherCost:100,revenueVatRate:20,fuelVatRate:20,otherVatRate:0}];
  const r=a.netProfitReport();assert.equal(r.rows[0].revenue,3333.33);assert.equal(r.rows[0].cost,2500);assert.equal(r.scrapRows[0].profit,1000);assert.equal(r.serviceRows[0].profit,100);assert.equal(r.profit,1933.33);assert.equal(r.calculated.length,3);
  a.db.scrapBatteries[0].creditTreatment='scrap_purchase';a.db.scrapBatteries[0].creditVatRate=0;const purchase=a.netProfitReport();assert.equal(purchase.rows[0].profit,1250);assert.equal(purchase.scrapRows[0].cost,500);assert.equal(purchase.scrapRows[0].profit,500);assert.equal(purchase.profit,1850);
  a.db.scrapBatteries[0].creditVatRate='';assert.equal(a.netProfitReport().scrapRows[0].excluded,true);a.db.services[0].fuelVatRate='';assert.equal(a.netProfitReport().serviceRows[0].excluded,true);
  a.db.scrapMovements[0].type='supplier';a.db.scrapMovements[0].profitTreatment='';assert.match(a.netProfitReport().scrapRows[0].status,/mahsubu/);a.db.scrapMovements[0].profitTreatment='sale';a.db.scrapBatteries[0].creditVatRate=0;assert.equal(a.netProfitReport().scrapRows[0].profit,500);
  a.db.services[0].fuelVatRate=20;a.db.scrapBatteries[0].creditTreatment='discount';const segments=a.netProfitReport().financeSegments;assert.equal(segments.find(row=>row.id==='battery').grossRevenue,4000);assert.equal(segments.find(row=>row.id==='onsite').revenue,250);assert.equal(segments.find(row=>row.id==='onsite').cost,150);assert.equal(segments.find(row=>row.id==='scrap').grossRevenue,1200);assert.equal(segments.find(row=>row.id==='scrap').profit,1000,'gerçekleşmiş hurda geliri ayrı; tahmin kâr toplamına eklenmez');
});

test('iade alacağı ve fiili iade ödemesi cariyi birlikte dengeler', () => {
  const a = app();
  a.db.sales = [{ id: 's', itemId: 'i', customerId: 'c', price: 1000, costSnapshot: 600 }];
  a.db.items = [{ id: 'i', costPrice: 900 }];
  a.db.services = [];
  a.db.payments = [{ customerId: 'c', type: 'collection', amount: 1000 }];
  a.db.returns = [];
  assert.equal(a.balance('c'), 0);
  assert.equal(a.customerFigures('c').cost, 600);
  a.db.returns.push({ saleId: 's', customerId: 'c', amount: 1000 });
  assert.equal(a.balance('c'), -1000);
  assert.equal(a.customerFigures('c').revenue, 0);
  assert.equal(a.customerFigures('c').cost, 0);
  a.db.payments.push({ customerId: 'c', type: 'refund', amount: 1000 });
  assert.equal(a.balance('c'), 0);
});

test('yeni hizmet tamamlanmadan cariye yazılmaz; eski kayıt korunur', () => {
  const a = app(); a.db.sales = []; a.db.payments = []; a.db.returns = [];
  a.db.services = [{ customerId: 'c', stage: 'received', billingMode: 'on_completion', roadFee: 100, serviceFee: 200 }, { customerId: 'c', stage: 'received', roadFee: 50, serviceFee: 0 }];
  assert.equal(a.balance('c'), 50);
  a.db.services[0].stage = 'completed'; assert.equal(a.balance('c'), 350);
  a.db.services[0].stage = 'cancelled'; assert.equal(a.balance('c'), 50);
  a.db.services[1].stage = 'cancelled'; assert.equal(a.balance('c'), 0);
});

test('iade edilen satış garanti sorgusunda aktif sayılmaz', () => {
  const a = app(); const sale = { id: 's', warrantyStart: '2000-01-01', warrantyEnd: '2099-12-31' };
  a.db.returns = []; assert.equal(a.warrantyIsActive(sale), true);
  a.db.returns.push({ saleId: 's', amount: 1000 }); assert.equal(a.warrantyIsActive(sale), false);
});

function warrantySetup(){
  const a=app(),today=a.today(),yesterday=new Date(`${today}T00:00:00Z`);yesterday.setUTCDate(yesterday.getUTCDate()-1);const prior=yesterday.toISOString().slice(0,10),later=new Date(`${today}T00:00:00Z`);later.setUTCDate(later.getUTCDate()+365);const end=later.toISOString().slice(0,10);
  a.db.models=[{id:'m',brand:'VARTA',code:'D24',name:'D24',warrantyMonths:24}];
  a.db.items=[{id:'old',serial:'OLD-001',modelId:'m',status:'sold',costPrice:3200},{id:'replacement',serial:'NEW-001',modelId:'m',status:'stock',costPrice:2500},{id:'other',serial:'NEW-002',modelId:'m',status:'stock',costPrice:1800},{id:'old-2',serial:'OLD-002',modelId:'m',status:'sold',costPrice:3100}];
  a.db.customers=[{id:'customer',name:'Sentetik Müşteri'}];a.db.vehicles=[{id:'vehicle',customerId:'customer',plate:'34ABC123',brand:'Test',model:'Car'}];a.db.suppliers=[{id:'supplier',name:'Sentetik Tedarikçi'}];
  a.db.sales=[{id:'sale-old',itemId:'old',customerId:'customer',vehicleId:'vehicle',date:prior,invoiceNo:'TEST-FATURA-1',price:4200,warrantyStart:prior,warrantyEnd:end,weightedAverageCostSnapshot:2800},{id:'sale-old-2',itemId:'old-2',customerId:'customer',date:prior,invoiceNo:'TEST-FATURA-2',price:3100,warrantyStart:prior,warrantyEnd:end,weightedAverageCostSnapshot:2700}];
  a.db.payments=[{id:'payment',saleId:'sale-old',customerId:'customer',date:prior,amount:1000,type:'collection',method:'card'}];a.db.cashMovements=[{id:'cash',direction:'in',amount:1000,sourceType:'payment',sourceId:'payment'}];return a;
}
function warrantyFields(a,overrides={}){return {itemId:'old',acceptedDate:a.today(),complaint:'Akü marşta zorlanıyor',voltage:'12.2',cca:'510',internalResistance:'4.6',chargingVoltage:'14.1',testNotes:'Sentetik test ölçümü',documentReference:'RAPOR-TEST-01',...overrides};}

test('garanti başvurusu ilk satış, müşteri, araç, fatura ve başvuru tarihindeki kapsamı sabitler; finans hareketi yaratmaz',()=>{
  const a=warrantySetup(),before={sales:structuredClone(a.db.sales),payments:structuredClone(a.db.payments),cash:structuredClone(a.db.cashMovements),balance:a.balance('customer'),stock:a.physicalStockGrossValue()};
  const record=a.createWarrantyCase(warrantyFields(a));
  assert.match(record.caseNumber,/^GAR-\d{8}-001$/);assert.equal(record.saleId,'sale-old');assert.equal(record.customerId,'customer');assert.equal(record.vehicleId,'vehicle');assert.equal(record.invoiceNoSnapshot,'TEST-FATURA-1');assert.equal(record.saleDateSnapshot,a.db.sales[0].date);assert.equal(record.scopeSnapshot.code,'in_warranty');assert.equal(record.measurements.voltage,'12.2');assert.equal(record.documentReference,'RAPOR-TEST-01');
  assert.deepEqual(a.db.sales,before.sales);assert.deepEqual(a.db.payments,before.payments);assert.deepEqual(a.db.cashMovements,before.cash);assert.equal(a.balance('customer'),before.balance);assert.equal(a.physicalStockGrossValue(),before.stock);assert.equal(a.warrantyCaseFinancialSummary().postedCount,0);
});

test('garanti dışı veya stoksuz olmayan ürün gerekçeyle dosyalanır; kapsam otomatik ret vermez',()=>{
  const a=warrantySetup(),today=a.today();a.db.sales[0].warrantyEnd='2000-01-01';
  assert.throws(()=>a.createWarrantyCase(warrantyFields(a)),/inceleme gerekçesi/);
  const expired=a.createWarrantyCase(warrantyFields(a,{scopeReason:'Tedarikçi ön incelemesi isteniyor'}));assert.equal(expired.status,'open');assert.equal(expired.scopeSnapshot.code,'expired');
  assert.throws(()=>a.createWarrantyCase(warrantyFields(a,{itemId:'other',acceptedDate:'2999-01-01',scopeReason:'Test'})),/bugünden ileri/);
  assert.throws(()=>a.createWarrantyCase(warrantyFields(a,{itemId:'other',voltage:'-1',scopeReason:'Test'})),/Voltaj/);
  assert.throws(()=>a.createWarrantyCase(warrantyFields(a,{itemId:'other',scopeReason:'Test',customerId:'wrong'})),/Müşteri bulunamadı/);
  assert.ok(today);
});

test('stokta olmayan seri harici başvuru olarak gerekçeyle kaydedilir; satış ve finans üretmez',()=>{
  const a=warrantySetup(),before={sales:structuredClone(a.db.sales),payments:structuredClone(a.db.payments),cash:structuredClone(a.db.cashMovements)};
  assert.throws(()=>a.createWarrantyCase({itemSerial:'EXT-001',acceptedDate:a.today(),complaint:'Harici inceleme'}),/inceleme gerekçesi/);
  const record=a.createWarrantyCase({itemSerial:'EXT-001',modelSnapshot:'Dışarıdan getirilen ürün',acceptedDate:a.today(),complaint:'Harici inceleme',scopeReason:'Müşteri ürünü dışarıdan aldı; teknik inceleme talebi',customerId:'customer'});
  assert.equal(record.itemId,'');assert.equal(record.itemSerialSnapshot,'EXT-001');assert.equal(record.scopeSnapshot.code,'external');assert.equal(record.customerId,'customer');
  assert.throws(()=>a.createWarrantyCase({itemSerial:'ext-001',acceptedDate:a.today(),complaint:'İkinci dosya',scopeReason:'Tekrar'}),/açık bir garanti dosyası/);
  assert.deepEqual(a.db.sales,before.sales);assert.deepEqual(a.db.payments,before.payments);assert.deepEqual(a.db.cashMovements,before.cash);
});

test('birbirinden farklı harici seri başvuruları birbirini kilitlemez',()=>{
  const a=warrantySetup(),make=itemSerial=>a.createWarrantyCase({itemSerial,acceptedDate:a.today(),complaint:'Harici teknik inceleme',scopeReason:'Kapsam ayrıca doğrulanacak'});
  const first=make('EXT-1001'),second=make('EXT-1002');
  assert.equal(first.itemId,'');assert.equal(second.itemId,'');assert.notEqual(first.id,second.id);assert.equal(a.db.warrantyCases.length,2);
  assert.throws(()=>make('ext-1001'),/açık bir garanti dosyası/);
});

test('aynı seri için eşzamanlı açık vaka engellenir; legacy open/closed kayıtları tanınır',()=>{
  const a=warrantySetup();a.db.warrantyCases=[{id:'legacy-open',itemId:'old',date:'2026-12-01',status:'open',complaint:'Eski dosya'}];
  assert.equal(a.warrantyCaseStatus(a.db.warrantyCases[0]),'open');assert.equal(a.warrantyCaseIsOpen(a.db.warrantyCases[0]),true);assert.throws(()=>a.createWarrantyCase(warrantyFields(a)),/açık bir garanti dosyası/);
  a.db.warrantyCases[0].status='closed';assert.equal(a.warrantyCaseIsOpen(a.db.warrantyCases[0]),false);const next=a.createWarrantyCase(warrantyFields(a));assert.equal(a.db.warrantyCases.length,2);assert.notEqual(next.id,'legacy-open');
  assert.throws(()=>a.transitionWarrantyCase('legacy-open','open',{actionDate:a.today(),reason:'Yeniden inceleme'}),/başka bir açık garanti dosyası/,'eski kapalı dosyanın açılması aynı seri için ikinci açık dosya oluşturmaz');
  a.db.warrantyCases[0].status='cancelled';assert.equal(a.warrantyCaseIsOpen(a.db.warrantyCases[0]),false);
});

test('garanti aşamaları auditli ve sıralıdır; ikame seri bir kez ayrılır, teslimde satış stok ve maliyet raporundan çıkar ama gelir/cari/kasa değişmez',()=>{
  const a=warrantySetup(),before={sales:structuredClone(a.db.sales),payments:structuredClone(a.db.payments),cash:structuredClone(a.db.cashMovements),balance:a.balance('customer'),physical:a.physicalStockGrossValue(),profit:a.netProfitReport()};
  const record=a.createWarrantyCase(warrantyFields(a));const expected=record.updatedAt;
  a.updateWarrantyCaseDetails(record.id,{complaint:'Kontrol edildi',voltage:'12.1',documentedCost:'150',supplierCoverageAmount:'120',financialEvidenceReference:'BELGE-TEST'},expected);
  assert.equal(record.financialStatus,'documented_not_posted');assert.equal(a.warrantyCaseFinancialSummary().postedCount,0);assert.throws(()=>a.updateWarrantyCaseDetails(record.id,{complaint:'Gecikmiş form'},'stale-revision'),/başka bir kullanıcı/);
  assert.throws(()=>a.transitionWarrantyCase(record.id,'closed',{actionDate:a.today(),reason:'Kapat'},record.updatedAt),/aşamasından/);
  a.transitionWarrantyCase(record.id,'testing',{actionDate:a.today()},record.updatedAt);
  assert.throws(()=>a.transitionWarrantyCase(record.id,'sent_to_supplier',{actionDate:a.today(),supplierId:'supplier',shippingMethod:'cargo'},record.updatedAt),/takip numarası/);
  a.transitionWarrantyCase(record.id,'sent_to_supplier',{actionDate:a.today(),supplierId:'supplier',shippingMethod:'cargo',trackingNo:'KARGO-TEST-01'},record.updatedAt);
  assert.equal(record.supplierNameSnapshot,'Sentetik Tedarikçi');a.transitionWarrantyCase(record.id,'waiting_supplier',{actionDate:a.today()},record.updatedAt);
  a.transitionWarrantyCase(record.id,'approved',{actionDate:a.today(),resolution:'replace',replacementItemId:'replacement',reason:'Tedarikçi değişim onayı'},record.updatedAt);
  assert.equal(a.itemSaleAvailable(a.db.items[1]),false);assert.equal(a.itemPhysicalStock(a.db.items[1]),true);
  const second=a.createWarrantyCase(warrantyFields(a,{itemId:'old-2'}));a.transitionWarrantyCase(second.id,'testing',{actionDate:a.today()},second.updatedAt);
  assert.throws(()=>a.transitionWarrantyCase(second.id,'approved',{actionDate:a.today(),resolution:'replace',replacementItemId:'replacement',reason:'İkinci dosya'},second.updatedAt),/başka bir dosyaya ayrılmış/);
  assert.equal(second.status,'testing');assert.equal(second.replacementItemId,'');
  a.transitionWarrantyCase(record.id,'returned',{actionDate:a.today(),oldItemDisposition:'supplier',returnNote:'Tedarikçiden geldi'},record.updatedAt);
  a.transitionWarrantyCase(record.id,'delivered',{actionDate:a.today(),deliveredAt:a.today()},record.updatedAt);
  assert.equal(a.itemSaleAvailable(a.db.items[1]),false);assert.equal(a.itemPhysicalStock(a.db.items[1]),false);assert.equal(a.physicalStockGrossValue(),before.physical-2500);
  assert.throws(()=>a.recordSale(saleFields({itemId:'replacement'}),'m'),/garanti dosyası için ayrılmış/);
  assert.deepEqual(a.db.sales,before.sales);assert.deepEqual(a.db.payments,before.payments);assert.deepEqual(a.db.cashMovements,before.cash);assert.equal(a.balance('customer'),before.balance);assert.deepEqual(a.netProfitReport(),before.profit);
  a.transitionWarrantyCase(record.id,'closed',{actionDate:a.today(),reason:'Müşteriye teslim edildi'},record.updatedAt);assert.equal(record.history.length,8);assert.equal(record.status,'closed');
  assert.throws(()=>a.transitionWarrantyCase(record.id,'open',{actionDate:a.today()},record.updatedAt),/Yeniden açma gerekçesi/);a.transitionWarrantyCase(record.id,'open',{actionDate:a.today(),reason:'Yeni belge geldi'},record.updatedAt);assert.equal(record.reopenReason,'Yeni belge geldi');
});

test('iptal gerekçesi ve yetki gerekir; iptal ikame rezervasyonunu serbest bırakır',()=>{
  const a=warrantySetup(),record=a.createWarrantyCase(warrantyFields(a,{itemId:'other',scopeReason:'Stok ürünü özel inceleme'}));assert.equal(a.itemSaleAvailable(a.db.items[2]),false);
  assert.throws(()=>a.transitionWarrantyCase(record.id,'cancelled',{actionDate:a.today()},record.updatedAt),/İptal gerekçesi/);
  a.transitionWarrantyCase(record.id,'cancelled',{actionDate:a.today(),reason:'Yanlış seri başvurusu'},record.updatedAt);assert.equal(a.itemSaleAvailable(a.db.items[2]),true);
  a.currentUser.role='viewer';a.currentUser.permissions={__manualPermissions:true,'warranty.view':true,'warranty.create':false,'warranty.edit':false};
  assert.throws(()=>a.createWarrantyCase(warrantyFields(a,{itemId:'other',scopeReason:'Viewer test'})),/yetkiniz yok/);assert.throws(()=>a.transitionWarrantyCase(record.id,'open',{},record.updatedAt),/yetkiniz yok/);
});

test('onaylı dosyada ikame yeniden seçilebilir; kapalı dosyada eski seri yalnız kontrol onayıyla stoğa döner',()=>{
  const a=warrantySetup();a.db.items.push({id:'third',serial:'NEW-003',modelId:'m',status:'stock',costPrice:1600});const record=a.createWarrantyCase(warrantyFields(a,{itemId:'other',scopeReason:'Stok ürününe inceleme'}));
  a.transitionWarrantyCase(record.id,'testing',{actionDate:a.today()},record.updatedAt);
  a.transitionWarrantyCase(record.id,'approved',{actionDate:a.today(),resolution:'replace',replacementItemId:'replacement',reason:'İlk karar'},record.updatedAt);
  a.transitionWarrantyCase(record.id,'approved',{actionDate:a.today(),resolution:'replace',replacementItemId:'third',reason:'Tedarikçi seri değişimini onayladı'},record.updatedAt);
  assert.equal(a.itemSaleAvailable(a.db.items.find(row=>row.id==='replacement')),true);assert.equal(a.itemSaleAvailable(a.db.items.find(row=>row.id==='third')),false);
  assert.equal(a.db.warrantyCases[0].history.at(-1).from,'approved');assert.equal(a.db.warrantyCases[0].history.at(-1).to,'approved');
  const inspected=a.createWarrantyCase(warrantyFields(a,{itemId:'replacement',scopeReason:'Yeni seri başvurusu'}));
  a.transitionWarrantyCase(inspected.id,'testing',{actionDate:a.today()},inspected.updatedAt);
  a.transitionWarrantyCase(inspected.id,'approved',{actionDate:a.today(),resolution:'repair',reason:'Ürün incelendi'},inspected.updatedAt);
  a.transitionWarrantyCase(inspected.id,'returned',{actionDate:a.today(),returnedAt:a.today(),oldItemDisposition:'stock_after_inspection',reason:'Kontrol edildi'},inspected.updatedAt);
  a.transitionWarrantyCase(inspected.id,'delivered',{actionDate:a.today(),deliveredAt:a.today()},inspected.updatedAt);
  assert.equal(a.itemSaleAvailable(a.db.items.find(row=>row.id==='replacement')),false,'dosya kapanana kadar koruma sürer');
  a.transitionWarrantyCase(inspected.id,'closed',{actionDate:a.today(),reason:'Kontrol tamamlandı'},inspected.updatedAt);
  assert.equal(a.itemSaleAvailable(a.db.items.find(row=>row.id==='replacement')),true,'yalnız kontrol edilmiş ve stoğa iadesi seçilmiş seri serbest kalır');
});

test('garanti kuyruğu, arama ve eski kayıt görünümü mobil akışta açık aşamaları gösterir',()=>{
  const a=warrantySetup();a.db.warrantyCases=[{id:'legacy',itemId:'old',date:a.today(),status:'open',complaint:'Marş yavaş',itemSerialSnapshot:'OLD-001'},{id:'legacy-done',itemId:'old-2',date:a.today(),status:'closed',complaint:'Eski ret'}];
  const initial=a.warrantyView();assert.match(initial,/Garanti işlemleri/);assert.match(initial,/Seri numarası sorgula/);assert.match(initial,/Tedarikçide/);assert.equal(a.warrantyQueueRows().length,1);a.setWarrantyFilter('all');a.setWarrantySearch('Eski ret');assert.equal(a.warrantyQueueRows().length,1);assert.equal(a.warrantyQueueRows()[0].id,'legacy-done');assert.match(a.warrantyView(),/Eski ret/);
});

test('eski kartların açıkça yazılı teknik bilgileri korunur; belirsiz olanlar tahmin edilmez', () => {
  const a=app();const source={ models:[{id:'a',brand:'VARTA',code:'D24',name:'D24 Varta 12V60Ah Gri SLI',capacity:'60Ah',warrantyMonths:24,reorderLevel:1},{id:'b',brand:'VARTA',code:'A7',name:'A7 Varta 12V70Ah',capacity:'70Ah',warrantyMonths:24,reorderLevel:1}], items:[{id:'unit',modelId:'a',serial:'TEST-1'}], sales:[] };
  const normalized=a.normalize(source);
  assert.equal(normalized.models.length,2);assert.equal(normalized.models[0].id,'a');assert.equal(normalized.items[0].modelId,'a');
  assert.equal(normalized.models[0].name,source.models[0].name);assert.equal(normalized.models[0].technology,'SLI');assert.equal(normalized.models[0].voltage,'12');
  assert.equal(normalized.models[1].technology,'');assert.equal(normalized.models[1].capacity,'70Ah');assert.equal(normalized.models[1].warrantyMonths,24);
  assert.equal(a.modelFields({name:'12V AGM',technology:'',voltage:''}).technology,'');
});

test('model kodu marka içinde tekildir ve düzenlenen kart kendisiyle çakışmaz', () => {
  const {modelDuplicate}=app();const models=[{id:'one',brand:'VARTA',code:'D24'}];
  assert.equal(modelDuplicate(models,'varta',' d24 '),true);
  assert.equal(modelDuplicate(models,'Mutlu','D24'),false);
  assert.equal(modelDuplicate(models,'VARTA','D24','one'),false);
});

test('stok araması model özelliklerini ve seri numarasını bulur', () => {
  const a=app();a.db.models=[{id:'e',brand:'VARTA',code:'E11',name:'Blue Dynamic',capacity:'74Ah',technology:'SLI',warrantyMonths:24,reorderLevel:1},{id:'other',brand:'VARTA',code:'A7',name:'Silver',capacity:'70Ah',technology:'AGM',warrantyMonths:24,reorderLevel:1}];
  a.db.items=[{id:'i',modelId:'e',serial:'ABC-123',purchaseDate:'2026-01-01',status:'stock'}];
  assert.equal(a.matchesInventory('74Ah','74 Ah'),true);
  for(const term of ['e11','74 Ah','abc-123']){a.setQuery(term);const html=a.inventoryView();assert.match(html,/E11/);assert.doesNotMatch(html,/<h4>A7<\/h4>/);assert.ok(html.indexOf('Model kartları')<html.indexOf('Seri numaralı aküler'));}
  a.setQuery('agm');assert.match(a.inventoryView(),/<h4>A7<\/h4>/);
});

test('tedarikçiye fazla ödeme alacak olur, peşin alış yeniden borç yazılmaz', () => {
  const a=app();a.db.items=[{supplierId:'k',purchasePayment:'paid',costPrice:118017.54},{supplierId:'k',purchasePayment:'credit',costPrice:100}];a.db.supplierPayments=[{supplierId:'k',amount:10163.76}];
  assert.equal(a.supplierBalance('k'),-10063.76);
  const old=a.normalize({models:[],items:[],customers:[]});assert.equal(old.pendingPurchases.length,0);
});

test('bekleyen ürün teslimi stoğa girer ve mevcut avansı bir kez mahsup eder', () => {
  const a=app();a.db.models=[{id:'m',code:'A8'}];a.db.suppliers=[{id:'s',name:'Tedarikçi'}];a.db.items=[];a.db.supplierPayments=[{supplierId:'s',amount:10163.76}];a.db.pendingPurchases=[{id:'p',modelId:'m',supplierId:'s',quantity:1,amount:10163.77,status:'pending'}];
  const item=a.recordPendingReceipt('p',{serial:'abc-1',amount:'10163.77',date:'2026-12-23',invoice:'F1'});
  assert.equal(item.serial,'ABC-1');assert.equal(item.costPrice,10163.77);assert.equal(item.status,'stock');assert.equal(item.purchasePayment,'credit');
  assert.equal(a.supplierBalance('s'),0.01);assert.equal(a.pendingRemaining(a.db.pendingPurchases[0]),0);assert.equal(a.db.pendingPurchases[0].status,'received');assert.equal(a.db.supplierPayments[0].amount,10163.76);
  assert.throws(()=>a.recordPendingReceipt('p',{serial:'new',amount:'1',date:'2026-12-23'}));assert.equal(a.db.items.length,1);
});

test('kısmi teslim ve yinelenen seri numarası denetimi', () => {
  const a=app();a.db.models=[{id:'m',code:'A8'}];a.db.suppliers=[{id:'s',name:'Tedarikçi'}];a.db.items=[];a.db.supplierPayments=[];a.db.pendingPurchases=[{id:'p',modelId:'m',supplierId:'s',quantity:2,amount:200,status:'pending'}];
  a.recordPendingReceipt('p',{serial:'serial-1',amount:'100',date:'2026-12-23'});assert.equal(a.pendingRemaining(a.db.pendingPurchases[0]),1);assert.equal(a.db.pendingPurchases[0].status,'pending');
  assert.throws(()=>a.recordPendingReceipt('p',{serial:' SERIAL-1 ',amount:'100',date:'2026-12-23'}));assert.equal(a.db.items.length,1);assert.equal(a.supplierBalance('s'),100);
  assert.throws(()=>a.recordPendingReceipt('p',{serial:'serial-2',amount:'-1',date:'2026-12-23'}));assert.equal(a.pendingRemaining(a.db.pendingPurchases[0]),1);
  a.recordPendingReceipt('p',{serial:'serial-2',amount:'100',date:'2026-12-23'});assert.equal(a.pendingRemaining(a.db.pendingPurchases[0]),0);assert.equal(a.supplierBalance('s'),200);
});

test('teslimi geri almak stoğu ve tedarikçi alacağını geri getirir', () => {
  const a=app();a.db.models=[{id:'m',code:'A8'}];a.db.suppliers=[{id:'s',name:'Tedarikçi'}];a.db.items=[];a.db.supplierPayments=[{supplierId:'s',amount:100}];a.db.pendingPurchases=[{id:'p',modelId:'m',supplierId:'s',quantity:1,amount:100,status:'pending'}];
  const item=a.recordPendingReceipt('p',{serial:'abc-1',amount:'100',date:'2026-12-23'});a.save();a.undoPendingReceipt(item.id);
  assert.equal(a.getDb().items.length,0);assert.equal(a.supplierBalance('s'),-100);assert.equal(a.pendingRemaining(a.getDb().pendingPurchases[0]),1);assert.equal(a.getDb().reversals[0].type,'pending_receipt');
});

test('satılan teslim geri alınamaz', () => {
  const a=app();a.db.models=[{id:'m',code:'A8'}];a.db.suppliers=[{id:'s',name:'Tedarikçi'}];a.db.items=[];a.db.supplierPayments=[];a.db.pendingPurchases=[{id:'p',modelId:'m',supplierId:'s',quantity:1,amount:100,status:'pending'}];
  const item=a.recordPendingReceipt('p',{serial:'abc-1',amount:'100',date:'2026-12-23'});item.status='sold';a.db.sales.push({itemId:item.id});a.save();a.undoPendingReceipt(item.id);
  assert.equal(a.getDb().items.length,1);assert.equal(a.pendingRemaining(a.getDb().pendingPurchases[0]),0);assert.equal(a.supplierBalance('s'),100);
});

function saleSetup(){const a=app();a.db.models=[{id:'m',code:'D24',brand:'VARTA',name:'D24',capacity:'60Ah',warrantyMonths:24}];a.db.items=[{id:'i',serial:'BAT-001',modelId:'m',status:'stock',costPrice:3000}];a.db.customers=[{id:'c',name:'Müşteri'}];a.db.suppliers=[{id:'s',name:'Tedarikçi'}];return a;}
function saleFields(overrides={}){return {itemId:'i',customerId:'c',date:'2026-12-23',warrantyStart:'2026-12-23',warrantyEnd:'2028-12-23',basePrice:'3750',discountRate:'0',vatRate:'20',scrapMode:'received',scrapAmount:'500',operationType:'battery_change',...overrides};}

test('fatura stok, tedarikçi ve yönetim maliyetini doğru kaydeder ve tekrarını engeller',()=>{
  const a=saleSetup();a.db.suppliers[0].name='KARAT';a.db.items=[];const data={supplierId:'s',invoiceNo:'INV-01',date:'2026-12-23',payment:'credit',allocate:true,expected:{gross:200,discount:100,net:100,vat:20,total:120},lines:[{modelId:'m',quantity:1,unitPrice:100,gross:100,discountRate:0,discount:0,vatRate:20,vat:20,serials:'P-1'},{modelId:'m',quantity:1,unitPrice:100,gross:100,discountRate:100,discount:100,vatRate:20,vat:0,serials:'FREE-1'}]};
  const invoice=a.recordPurchaseInvoice(data);assert.equal(a.db.purchaseInvoices.length,1);assert.equal(a.supplierBalance('s'),120);assert.equal(a.db.items[1].costPrice,0);assert.equal(a.db.items[1].managementCostNet,50);assert.equal(a.db.items[0].managementCostNet,50);assert.equal(invoice.totals.total,12000);
  assert.throws(()=>a.recordPurchaseInvoice(data),/önce/);assert.equal(a.db.items.length,2);const free=a.db.items[1];a.recordSale(saleFields({itemId:free.id,basePrice:'100',scrapMode:'deposit',scrapAmount:'10'}),'m');const r=a.netProfitReport();assert.equal(r.rows[0].invoiceCost,0);assert.equal(r.rows[0].cost,50);assert.equal(r.rows[0].managementCost,50);assert.equal(r.rows[0].managementProfit,50);assert.equal(r.managementProfit,50);
});

test('fatura yalnız serileri hareket görmemişse gerekçeyle geri alınabilir',()=>{
  const make=()=>{const a=saleSetup();a.db.items=[];const data={supplierId:'s',invoiceNo:'UNDO',date:'2026-12-23',payment:'credit',allocate:false,expected:{gross:100,discount:0,net:100,vat:20,total:120},lines:[{modelId:'m',quantity:1,unitPrice:100,gross:100,discountRate:0,discount:0,vatRate:20,vat:20,serials:'P-1'}]};const inv=a.recordPurchaseInvoice(data);a.save();return {a,inv};};
  let {a,inv}=make();a.undoPurchaseInvoice(inv.id);assert.equal(a.getDb().items.length,0);assert.equal(a.supplierBalance('s'),0);assert.equal(a.getDb().reversals.at(-1).type,'purchase_invoice');
  ({a,inv}=make());a.db.items[0].status='sold';a.save();a.undoPurchaseInvoice(inv.id);assert.equal(a.getDb().items.length,1);assert.equal(a.getDb().purchaseInvoices.length,1);
});

test('işlem sırasında girilen KDV bilgileri satış, hurda ve hizmet raporuna otomatik yansır',()=>{
  const a=saleSetup();a.db.items[0].purchaseVatRate=20;
  a.recordSale(saleFields({creditTreatment:'scrap_purchase',creditVatRate:'0',operationType:'onsite',onsiteRoadFee:'200',onsiteServiceFee:'100',onsiteFuelCost:'60',onsiteOtherCost:'100',onsiteRevenueVatRate:'20',onsiteFuelVatRate:'20',onsiteOtherVatRate:'0'}),'m');
  const scrap=a.db.scrapBatteries[0],service=a.db.services[0];assert.equal(scrap.creditTreatment,'scrap_purchase');assert.equal(scrap.creditVatRate,0);assert.equal(service.revenueVatRate,20);assert.equal(service.otherVatRate,0);
  a.disposeScrap(scrap.id,{type:'unit',buyer:'Alıcı',amount:'1200',date:'2026-12-24',vatRate:'20'});
  const r=a.netProfitReport();assert.equal(r.rows[0].profit,1250);assert.equal(r.scrapRows[0].profit,500);assert.equal(r.serviceRows[0].profit,100);assert.equal(r.profit,1850);assert.equal(r.calculated.length,3);
  a.save();assert.equal(a.netProfitReport().profit,1850);
});

test('eksik ve geçersiz vergi bilgileri işlem sırasında ayırt edilir',()=>{
  const a=saleSetup();a.db.items[0].purchaseVatRate=20;assert.throws(()=>a.recordSale(saleFields({creditTreatment:'scrap_purchase',creditVatRate:'-1'}),'m'));assert.equal(a.db.sales.length,0);
  a.recordSale(saleFields({creditTreatment:'scrap_purchase',creditVatRate:''}),'m');const scrap=a.db.scrapBatteries[0];assert.equal(scrap.creditVatRate,'');assert.throws(()=>a.disposeScrap(scrap.id,{type:'unit',buyer:'Alıcı',amount:'1200',date:'2026-12-24',vatRate:'101'}));assert.equal(scrap.status,'stock');
  a.disposeScrap(scrap.id,{type:'unit',buyer:'Alıcı',amount:'1200',date:'2026-12-24',vatRate:'0'});assert.equal(a.db.scrapMovements[0].vatRate,0);assert.equal(a.netProfitReport().scrapRows[0].excluded,true);
});

test('hızlı satışta eski akü indirimi müşteri bakiyesi ve kâra yansır',()=>{
  const a=saleSetup();a.recordSale(saleFields(),'m');assert.equal(a.db.items[0].status,'sold');assert.equal(a.db.sales[0].price,4500);assert.equal(a.balance('c'),4000);assert.equal(a.customerFigures('c').revenue,4000);assert.equal(a.customerFigures('c').profit,1000);assert.equal(a.db.scrapBatteries[0].status,'stock');assert.equal(a.db.scrapBatteries[0].customerCredit,500);
  assert.throws(()=>a.recordSale(saleFields(),'m'));assert.equal(a.db.sales.length,1);
});

test('depozito satış geliri değildir; eski akü gelince cari alacak doğar',()=>{
  const a=saleSetup();a.recordSale(saleFields({scrapMode:'deposit'}),'m');assert.equal(a.balance('c'),5000);assert.equal(a.customerFigures('c').revenue,4500);a.db.payments.push({customerId:'c',type:'collection',amount:5000});assert.equal(a.balance('c'),0);
  const d=a.db.scrapDeposits[0];a.receiveOldBattery(d.id,{date:'2026-12-24',serial:'OLD-1'});assert.equal(a.balance('c'),-500);assert.equal(a.db.scrapBatteries.length,1);assert.throws(()=>a.receiveOldBattery(d.id,{date:'2026-12-24'}));a.db.payments.push({customerId:'c',type:'refund',amount:500});assert.equal(a.balance('c'),0);
});

test('hurda çıkışı tek kez yapılır ve tedarikçi iadesi ayrıca alacak oluşturur',()=>{
  const a=saleSetup();a.recordSale(saleFields(),'m');const scrap=a.db.scrapBatteries[0];a.disposeScrap(scrap.id,{type:'supplier',supplierId:'s',amount:'750',date:'2026-12-24'});assert.equal(a.supplierBalance('s'),-750);assert.equal(a.db.scrapMovements.length,1);assert.throws(()=>a.disposeScrap(scrap.id,{type:'unit',buyer:'Alıcı',amount:'750',date:'2026-12-24'}));assert.equal(a.db.scrapMovements.length,1);
});

test('yerinde hizmet satışla birlikte cariye ve maliyete eklenir',()=>{
  const a=saleSetup();a.recordSale(saleFields({operationType:'onsite',onsiteRoadFee:'200',onsiteServiceFee:'100',onsiteFuelCost:'40',onsiteOtherCost:'10'}),'m');assert.equal(a.balance('c'),4300);assert.equal(a.customerFigures('c').profit,1250);assert.equal(a.db.services[0].saleId,a.db.sales[0].id);
});

test('teslim alınmayan ve depozito seçilmeyen eski aküyle satış kaydedilmez',()=>{
  const a=saleSetup();assert.throws(()=>a.recordSale(saleFields({scrapMode:'stop'}),'m'));assert.equal(a.db.items[0].status,'stock');assert.equal(a.db.sales.length,0);
});

test('hızlı satış araması model ve seri numarasıyla stoktaki ürünü bulur',()=>{
  const a=saleSetup();a.setQuery('T60');assert.doesNotMatch(a.quickView(),/VARTA · D24/);
  a.setQuery('D24');assert.match(a.quickView(),/VARTA · D24/);a.setQuery('BAT-001');assert.match(a.quickView(),/VARTA · D24/);a.db.items[0].status='sold';assert.doesNotMatch(a.quickView(),/VARTA · D24/);
});

test('kiloyla hurda çıkışında ağırlık ve kg fiyatı tutarla uyuşmalıdır',()=>{
  const a=saleSetup();a.recordSale(saleFields(),'m');const scrap=a.db.scrapBatteries[0];assert.throws(()=>a.disposeScrap(scrap.id,{type:'kg',buyer:'Alıcı',weightKg:'10',kgPrice:'25',amount:'200',date:'2026-12-24'}));
  const m=a.disposeScrap(scrap.id,{type:'kg',buyer:'Alıcı',weightKg:'10',kgPrice:'25',amount:'250',date:'2026-12-24'});assert.equal(m.weightKg,10);assert.equal(m.kgPrice,25);assert.equal(m.amount,250);
});

test('hurda çıkışının geri alınması tedarikçi alacağını geri çevirir',()=>{
  const a=saleSetup();a.recordSale(saleFields(),'m');const scrap=a.db.scrapBatteries[0],move=a.disposeScrap(scrap.id,{type:'supplier',supplierId:'s',amount:'750',date:'2026-12-24'});a.save();a.undoScrapDisposal(move.id);assert.equal(a.supplierBalance('s'),0);assert.equal(a.getDb().scrapBatteries[0].status,'stock');assert.equal(a.getDb().scrapMovements.length,0);assert.equal(a.getDb().reversals.at(-1).type,'scrap_disposal');
});

test('depozito teslimi geri alınca müşteri bakiyesi ve eski akü durumu düzelir',()=>{
  const a=saleSetup();a.recordSale(saleFields({scrapMode:'deposit'}),'m');const d=a.db.scrapDeposits[0],scrap=a.receiveOldBattery(d.id,{date:'2026-12-24'});a.save();a.undoScrapReceipt(scrap.id);assert.equal(a.balance('c'),5000);assert.equal(a.getDb().scrapBatteries.length,0);assert.equal(a.getDb().scrapDeposits[0].status,'pending');
});

test('satışı geri almak bağlı hizmet, hurda ve cari etkilerini birlikte düzeltir',()=>{
  const a=saleSetup();const sale=a.recordSale(saleFields({operationType:'onsite',onsiteRoadFee:'200',onsiteServiceFee:'100',onsiteFuelCost:'40',onsiteOtherCost:'10'}),'m');a.save();a.applyTransactionReversal('sale',sale.id,'test');assert.equal(a.balance('c'),0);assert.equal(a.getDb().items[0].status,'stock');assert.equal(a.getDb().scrapBatteries.length,0);assert.equal(a.getDb().services.length,0);assert.equal(a.getDb().reversals.at(-1).services.length,1);
});

test('hurda çıkışı bulunan satış çıkış geri alınmadan geri çevrilmez',()=>{
  const a=saleSetup();const sale=a.recordSale(saleFields(),'m'),scrap=a.db.scrapBatteries[0];a.disposeScrap(scrap.id,{type:'unit',buyer:'Alıcı',amount:'600',date:'2026-12-24'});a.save();assert.throws(()=>a.applyTransactionReversal('sale',sale.id,'test'),/hareketi değişti/);assert.equal(a.getDb().sales.length,1);assert.equal(a.getDb().scrapBatteries[0].status,'disposed');assert.equal(a.getDb().items[0].status,'sold');
});


test('bekleyen ürün tahmini sipariş tutarını ve alacağı değiştirmeden düzeltilir',()=>{
  const a=app();a.db.models=[{id:'m',code:'A8'}];a.db.suppliers=[{id:'s',name:'KARAT'}];a.db.supplierPayments=[{supplierId:'s',amount:10163.76}];a.db.pendingPurchases=[{id:'p',modelId:'m',supplierId:'s',quantity:1,amount:10163.77,status:'pending'}];
  a.updatePendingEstimate('p','10163.76','Net ve KDV toplamı; fatura ile doğrulanacak.');const p=a.db.pendingPurchases[0];assert.equal(p.amount,10163.77);assert.equal(a.pendingReceiptEstimate(p),'10163.76');assert.equal(a.supplierBalance('s'),-10163.76);
  a.recordPendingReceipt('p',{serial:'A8-1',amount:'10163.76',date:'2026-12-23'});assert.equal(a.supplierBalance('s'),0);assert.throws(()=>a.updatePendingEstimate('p','10163.77','değişiklik'),/teslim alınmamış/);
});


test('bedelsiz adetlerin fatura maliyeti sıfır kalır; model ortalaması ayrı tutulur',()=>{
 const a=app();a.db.suppliers=[{id:'karat',name:'KARAT'}];a.db.items=[...Array.from({length:3},(_,i)=>({id:`p${i}`,modelId:'N70',supplierId:'karat',status:'stock',costPrice:7431.61,invoiceCostNet:6193.01,weightedAverageCostNet:6193.01})),...Array.from({length:3},(_,i)=>({id:`free${i}`,modelId:'N70',supplierId:'karat',status:'stock',freeOfCharge:true,costPrice:0,invoiceCostNet:0,weightedAverageCostNet:0}))];
 assert.equal(a.db.items[3].costPrice,0);assert.equal(a.db.items[3].invoiceCostNet,0);assert.equal(a.calculateWeightedStockAverage('N70'),3096.505);
});

test('aynı seri ikinci kez satılamaz ve ilk satışın cari hareketi bir kez oluşur',()=>{
 const a=saleSetup();const fields=saleFields({scrapMode:'received',scrapAmount:'0'});a.recordSale(fields,'m');
 assert.throws(()=>a.recordSale(fields,'m'),/artık satılabilir stokta değil/);assert.equal(a.db.sales.length,1);assert.equal(a.balance('c'),4500);
});


test('satış fiyatı KDV dahil veya hariç girildiğinde hesap ve kayıt tutarlıdır',()=>{
  const a=app();const inc=a.calculateSaleTotals('9300','included','0','20'),exc=a.calculateSaleTotals('7750','excluded','0','20');assert.equal(inc.baseAmount,7750);assert.equal(inc.vatAmount,1550);assert.equal(inc.totalAmount,9300);assert.equal(exc.totalAmount,9300);
  const discounted=a.calculateSaleTotals('9300','included','10','20');assert.equal(discounted.baseAmount,7750);assert.equal(discounted.discountAmount,775);assert.equal(discounted.netAmount,6975);assert.equal(discounted.vatAmount,1395);assert.equal(discounted.totalAmount,8370);
  const penny=a.calculateSaleTotals('0.03','included','0','20');assert.equal(penny.totalAmount,0.03);assert.equal(penny.netAmount+penny.vatAmount,0.03);assert.equal(a.calculateSaleTotals('100.001','included','0','20'),null);assert.equal(a.calculateSaleTotals('100','included','101','20'),null);assert.equal(a.calculateSaleTotals('100','included','0',''),null);assert.equal(a.calculateSaleTotals('100','included','','20'),null);assert.equal(a.calculateSaleTotals('100','included','0','0').totalAmount,100);assert.equal(a.calculateSaleTotals('100','included','100','20').totalAmount,0);
  const b=saleSetup();b.recordSale(saleFields({basePrice:'7750',priceBasis:'included',priceBasisAmount:'9300',discountRate:'10',scrapAmount:'500',creditTreatment:'discount'}),'m');const sale=b.db.sales[0];assert.equal(sale.price,8370);assert.equal(sale.basePrice,7750);assert.equal(sale.discountAmount,775);assert.equal(sale.vatAmount,1395);assert.equal(b.balance('c'),7870);
});


test('Eski akü satış indirimi KDV dökümüne ve cariye bir kez yansır', () => {
  for (const [basis, price] of [['included','9300'],['excluded','7750']]) {
    const a=saleSetup();a.db.items[0].purchaseVatRate=20;
    const sale=a.recordSale(saleFields({priceBasis:basis,priceBasisAmount:price,discountRate:'10',scrapAmount:'500',creditTreatment:'discount'}),'m');
    const tax=a.recordedSaleTaxAfterOldBattery(sale);
    assert.equal(sale.price,8370);assert.equal(sale.vatAmount,1395);
    assert.equal(tax.totalAmount,7870);assert.equal(tax.netAmount,6558.33);assert.equal(tax.vatAmount,1311.67);
    assert.equal(tax.discountNet,416.67);assert.equal(tax.discountVat,83.33);
    assert.equal(a.balance('c'),7870);assert.equal(a.netProfitReport().rows[0].revenue,6558.33);
    a.db.scrapBatteries[0].creditTreatment='scrap_purchase';assert.equal(a.recordedSaleTaxAfterOldBattery(sale),null);assert.equal(a.balance('c'),7870);
    a.db.scrapBatteries[0].creditTreatment='';assert.equal(a.recordedSaleTaxAfterOldBattery(sale),null);
    a.db.scrapBatteries[0].creditTreatment='discount';assert.equal(a.recordedSaleTaxAfterOldBattery(sale).vatAmount,1311.67);
  }
});

test('Eski akü indiriminde kuruş, sıfır KDV ve sınır değerleri', () => {
  const a=app(), total=a.calculateSaleTotals('0.03','included','0','20');
  const penny=a.saleTaxAfterOldBattery(total,'20','0.01');assert.equal(penny.totalAmount,0.02);assert.equal(penny.netAmount+penny.vatAmount,0.02);
  assert.equal(a.saleTaxAfterOldBattery(total,'20','0.04'),null);assert.equal(a.saleTaxAfterOldBattery(total,'20','0.001'),null);assert.equal(a.saleTaxAfterOldBattery(total,'20',''),null);
  const zero=a.calculateSaleTotals('100','included','0','0');assert.equal(a.saleTaxAfterOldBattery(zero,'0','30').vatAmount,0);assert.equal(a.saleTaxAfterOldBattery(zero,'0','100').totalAmount,0);
  const b=saleSetup();const s=b.recordSale(saleFields({scrapMode:'deposit',scrapAmount:'500'}),'m');assert.equal(b.recordedSaleTaxAfterOldBattery(s),null);assert.equal(b.balance('c'),5000);
});

test('satışla birlikte tahsilat cariyi bir kez azaltır ve satış geri alındığında ödeme korunur',()=>{
  const a=saleSetup();a.db.items[0].purchaseVatRate=20;
  a.db.sales.push({id:'prior',customerId:'c',price:1000});
  const sale=a.recordSale(saleFields({priceBasis:'included',priceBasisAmount:'9300',discountRate:'10',scrapAmount:'500',creditTreatment:'discount',salePaymentAmount:'3000',salePaymentMethod:'card'}),'m');
  assert.equal(a.db.payments.length,1);const p=a.db.payments[0];assert.equal(p.saleId,sale.id);assert.equal(p.customerId,'c');assert.equal(p.type,'collection');assert.equal(p.method,'card');assert.equal(p.amount,3000);assert.equal(a.balance('c'),5870);assert.equal(a.netProfitReport().rows.find(r=>r.sale.id===sale.id).revenue,6558.33);
  a.save();a.applyTransactionReversal('sale',sale.id,'test');assert.equal(a.getDb().payments.length,1);assert.equal(a.balance('c'),-2000);assert.equal(a.getDb().items[0].status,'stock');
});

test('satış tahsilatında sıfır, fazla ödeme ve geçersiz girişler',()=>{
  const invalid=saleSetup();for(const data of [{salePaymentAmount:'-1',salePaymentMethod:'cash'},{salePaymentAmount:'0.001',salePaymentMethod:'cash'},{salePaymentAmount:'100',salePaymentMethod:''},{salePaymentAmount:'100',salePaymentMethod:'invalid'}]){assert.throws(()=>invalid.recordSale(saleFields(data),'m'));assert.equal(invalid.db.items[0].status,'stock');assert.equal(invalid.db.sales.length,0);assert.equal(invalid.db.payments.length,0);}
  const noPayment=saleSetup();noPayment.recordSale(saleFields({salePaymentAmount:'0'}),'m');assert.equal(noPayment.db.payments.length,0);assert.equal(noPayment.balance('c'),4000);
  const overpaid=saleSetup();overpaid.recordSale(saleFields({salePaymentAmount:'4100',salePaymentMethod:'cash'}),'m');assert.equal(overpaid.balance('c'),-100);
  const deposit=saleSetup();deposit.recordSale(saleFields({scrapMode:'deposit',scrapAmount:'500',salePaymentAmount:'3000',salePaymentMethod:'transfer',operationType:'onsite',onsiteRoadFee:'200',onsiteServiceFee:'100',onsiteFuelCost:'0',onsiteOtherCost:'0'}),'m');assert.equal(deposit.balance('c'),2300);
});

test('ürün barkodu UPC-A ve EAN biçiminde eşleşir, satışta tek satır olur ve stok / cari / kâr güncellenir',()=>{
  const a=saleSetup();a.db.items[0].purchaseVatRate=20;a.db.products=[{id:'oil',name:'Motor yağı',barcode:'0123456789012',kind:'product',category:'yağ',openingQty:3,unitCost:20,salePrice:30,vatRate:20,purchaseVatRate:20,active:true}];
  assert.equal(a.productForBarcode('123456789012').id,'oil');assert.equal(a.productForBarcode('0123456789012').id,'oil');assert.equal(a.productForBarcode('000000000000'),null);
  const sale=a.recordSale(saleFields({scrapMode:'received',scrapAmount:'0'}),'m',[{productId:'oil',quantity:2}]);
  assert.equal(sale.productLines.length,1);assert.equal(sale.catalogTotal,60);assert.equal(a.businessProductStock('oil'),1);assert.equal(a.balance('c'),4560);
  const income=a.financeIncomeTotals();assert.equal(income.battery,4500);assert.equal(income.products,60);const cost=a.financeExpenseTotals();assert.equal(cost.products,40);
  const report=a.netProfitReport();assert.equal(report.productRows.length,1);assert.equal(report.productRows[0].revenue,50);assert.equal(report.productRows[0].cost,33.33);assert.equal(report.productRows[0].profit,16.67);
  a.save();a.applyTransactionReversal('sale',sale.id,'test');assert.equal(a.businessProductStock('oil'),3);assert.equal(a.balance('c'),0);
});

test('aynı katalog ürünü satış sepetine mükerrer eklenemez ve yetersiz stok satışı değiştirmez',()=>{
  const a=saleSetup();a.db.products=[{id:'filter',name:'Filtre',barcode:'12345670',kind:'product',openingQty:1,unitCost:10,salePrice:20,vatRate:20,purchaseVatRate:20,active:true}];
  assert.throws(()=>a.recordSale(saleFields({scrapMode:'received',scrapAmount:'0'}),'m',[{productId:'filter',quantity:1},{productId:'filter',quantity:1}]),/birden fazla satıra/);assert.equal(a.db.sales.length,0);assert.equal(a.db.items[0].status,'stock');
  assert.throws(()=>a.recordSale(saleFields({scrapMode:'received',scrapAmount:'0'}),'m',[{productId:'filter',quantity:2}]),/stokta yetersiz/);assert.equal(a.db.sales.length,0);assert.equal(a.db.items[0].status,'stock');assert.equal(a.businessProductStock('filter'),1);
});


test('toplu satış her aküyü ayrı seri ve garanti kaydıyla işler; ortak eski akü, tahsilat ve ürün tek kez işlenir',()=>{
  const a=saleSetup();
  a.db.items.push({id:'i2',serial:'BAT-002',modelId:'m',status:'stock',costPrice:4000});
  a.db.products.push({id:'oil',name:'Motor yağı',kind:'product',openingQty:2,unitCost:20,purchaseVatRate:20,salePrice:100,vatRate:20});
  const sales=a.recordSaleBatch(saleFields({salePaymentAmount:'300',salePaymentMethod:'cash'}),'m',[{itemId:'i',priceInput:'5000'},{itemId:'i2',priceInput:'6000'}],[{productId:'oil',quantity:1}]);
  const db=a.getDb();assert.equal(sales.length,2);assert.deepEqual(db.sales.map(s=>s.itemId),['i2','i']);
  assert.equal(db.items.every(item=>item.status==='sold'),true);
  assert.equal(db.sales[0].warrantyEnd,'2028-12-23');assert.equal(db.sales[1].warrantyEnd,'2028-12-23');
  assert.equal(db.scrapBatteries.length,1);assert.equal(db.payments.length,1);assert.equal(db.inventoryMovements.length,1);
  assert.equal(db.sales[0].productLines.length,1);assert.equal(db.sales[1].productLines.length,0);
  assert.equal(a.businessProductStock('oil'),1);assert.equal(a.balance('c'),10300);
  assert.throws(()=>a.recordSaleBatch(saleFields(),'m',[{itemId:'i',priceInput:'5000'},{itemId:'i',priceInput:'5000'}]),/yalnızca bir kez/);
  assert.equal(a.getDb().sales.length,2);
});

test('toplu satış fiyat veya stok doğrulamasında kayıtların hiçbirini kısmen satmaz',()=>{
  const a=saleSetup();a.db.items.push({id:'i2',serial:'BAT-002',modelId:'m',status:'stock',costPrice:4000});
  assert.throws(()=>a.recordSaleBatch(saleFields(),'m',[{itemId:'i',priceInput:'5000'},{itemId:'i2',priceInput:''}]),/satış fiyatı girin/);
  assert.equal(a.getDb().sales.length,0);assert.equal(a.getDb().items.every(item=>item.status==='stock'),true);
  a.getDb().items[1].status='sold';
  assert.throws(()=>a.recordSaleBatch(saleFields(),'m',[{itemId:'i',priceInput:'5000'},{itemId:'i2',priceInput:'5000'}]),/satılabilir stokta değil/);
  assert.equal(a.db.sales.length,0);assert.equal(a.db.items[0].status,'stock');
});

test('stok önerisi satış hızını, eldeki stoğu, açık siparişi ve yaşlanan stoğu birlikte hesaplar',()=>{
  const a=app();a.db.models=[{id:'m',code:'A8',reorderLevel:5,replenishmentLeadDays:30,replenishmentSafetyDays:15}];
  a.db.items=[{id:'old',modelId:'m',status:'stock',purchaseDate:'2026-08-01'},{id:'fresh',modelId:'m',status:'stock',purchaseDate:'2026-12-01'},{id:'sold1',modelId:'m',status:'sold'},{id:'sold2',modelId:'m',status:'sold'},{id:'sold3',modelId:'m',status:'sold'},{id:'sold4',modelId:'m',status:'sold'}];
  a.db.sales=[{id:'s1',itemId:'sold1',date:'2026-12-29'},{id:'s2',itemId:'sold2',date:'2026-12-05'},{id:'s3',itemId:'sold3',date:'2026-11-15'},{id:'s4',itemId:'sold4',date:'2026-10-20'}];
  a.db.returns=[{saleId:'s4'}];a.db.pendingPurchases=[{modelId:'m',quantity:3,receivedItemIds:['received'],status:'pending'}];
  assert.deepEqual(JSON.parse(JSON.stringify(a.stockPlanning('m','2026-12-30'))),{modelId:'m',onHand:2,pending:2,aged:1,sales30:2,sales60:3,sales90:3,leadDays:30,safetyDays:15,target:5,suggested:1});
  a.db.models[0].replenishmentLeadDays=0;a.db.models[0].replenishmentSafetyDays=0;assert.equal(a.stockPlanning('m','2026-12-30').leadDays,0);assert.equal(a.stockPlanning('m','2026-12-30').safetyDays,0);
});

test('hedef marj teklifi KDV ve iskonto öncesi fiyatı hesaplar, geçersiz oranı reddeder',()=>{
  const a=app(),quote=a.suggestedSalePriceForMargin(100,20,10,20);assert.ok(Math.abs(quote.listNet-138.8888888889)<1e-8);assert.ok(Math.abs(quote.listGross-166.6666666667)<1e-8);assert.equal(quote.saleNet,125);assert.equal(quote.profit,25);assert.equal(a.suggestedSalePriceForMargin(100,20,0,100),null);assert.equal(a.suggestedSalePriceForMargin(null,20,0,20),null);
});

test('Varta katalog eşleştirmesi başka markanın aynı N70 kodunu veya ETN değerini almaz',()=>{
  const a=app();a.db.models=[{id:'other',brand:'Yiğit',code:'N70',vartaEtn:'570500076'},{id:'varta',brand:'VARTA',code:'N70',vartaEtn:'570500076'}];
  assert.equal(a.findVartaStockModel({etn:'570500076',code:'N70'})?.id,'varta');
  a.db.models=[{id:'other',brand:'Yiğit',code:'N70',vartaEtn:'570500076'}];assert.equal(a.findVartaStockModel({etn:'570500076',code:'N70'}),undefined);
});

test('ana ekran finans ve stok detaylarını yalnız ilgili görüntüleme izni olan personele gösterir',()=>{
  const a=app();a.currentUser.role='viewer';a.currentUser.permissions=Object.fromEntries(['cash.view','customers.view','suppliers.view','inventory.view','scrap.view','workorders.view','appointments.view','warranty.view','reports.view'].map(key=>[key,false]));
  const html=a.dashboardView();
  assert.match(html,/Finans özeti için size verilmiş görüntüleme izni yok/);
  for(const label of ['Kasa / banka bakiyesi','Müşterilerden alacak','Tedarikçilere borç','Stoktaki akü maliyeti','Şahsi ödeme carilerine borç','Tahmini hurda geliri'])assert.equal(html.includes(label),false,label);
  assert.equal(html.includes('Açık iş emri'),false);
});

test('görüntüleyici rolü parola yenileme kontrollerini ve klavye ile form gönderimini engellemez',()=>{
  const a=app();a.currentUser.role='viewer';
  const click=a.documentListeners.filter(listener=>listener.type==='click'&&listener.options===true).at(-1).callback;
  const submit=a.documentListeners.filter(listener=>listener.type==='submit'&&listener.options===true).at(-1).callback;
  for(const selector of ['#cloud-recovery-cancel','#cloud-recovery-finish','[data-auth-control]']){
    let stopped=false,prevented=false;
    const target={closest:value=>value.includes(selector)?target:value==='button'?target:null};
    click({target,preventDefault:()=>{prevented=true;},stopImmediatePropagation:()=>{stopped=true;}});
    assert.equal(stopped,false,`${selector} auth control event akışında kalmalı`);assert.equal(prevented,false);
  }
  let recoverySubmitStopped=false;
  submit({target:{id:'cloud-password-recovery-form',dataset:{}},preventDefault:()=>{recoverySubmitStopped=true;},stopImmediatePropagation:()=>{recoverySubmitStopped=true;}});
  assert.equal(recoverySubmitStopped,false,'Enter/klavye submit olayı parola yenileme formuna ulaşmalı');
  let ordinaryWriteStopped=false;
  submit({target:{id:'supplier-form',dataset:{}},preventDefault:()=>{ordinaryWriteStopped=true;},stopImmediatePropagation:()=>{ordinaryWriteStopped=true;}});
  assert.equal(ordinaryWriteStopped,true,'kayıt düzenleme izni olmayan viewer engeli korunmalı');
  a.currentUser.role='admin';let adminStopped=false;
  click({target:{closest:()=>({})},preventDefault:()=>{adminStopped=true;},stopImmediatePropagation:()=>{adminStopped=true;}});
  assert.equal(adminStopped,false,'yönetici auth kontrolleri normal çalışmalı');
});

test('uygulama akışı tek 65.000 TL kart işlemini mevcut 60.000 TL tahsilat ve 5.000 TL Detailing payına dağıtır; 27.327 TL şahsi finansman ayrı kalır',()=>{
  const {a,db,today}=invoiceFundingFixture('paid'),payments=structuredClone(db.payments),cash=structuredClone(db.cashMovements),supplier=structuredClone(db.supplierPayments),income=JSON.stringify(a.financeIncomeTotals({from:today,to:today})),profit=JSON.stringify(a.netProfitReport()),balance=a.balance('customer-syn'),bank=a.cashAccountBalance('bank-syn');
  const result=a.recordPurchaseInvoiceFundingBatch({invoiceId:'invoice-syn',date:today,reference:'SYN-CARD-65000',requestKey:'SYN-CARD-65000-ONCE',totalAmount:'65000.00',allocations:[{sourceType:'customer_payment',paymentId:'receipt-1',amount:'20000.00',verifiedSupplierSettlement:true},{sourceType:'customer_payment',paymentId:'receipt-2',amount:'20000.00',verifiedSupplierSettlement:true},{sourceType:'customer_payment',paymentId:'receipt-3',amount:'20000.00',verifiedSupplierSettlement:true},{sourceType:'department_pending',department:'Detailing',amount:'5000.00',sourceReference:'SYN-DETAILING-65000'}]});
  assert.equal(result.batch.allocatedCents,6500000);assert.equal(result.batch.unallocatedCents,0);assert.equal(a.invoiceFundingSummary('invoice-syn').pendingCents,500000);assert.deepEqual(db.payments,payments);assert.deepEqual(db.cashMovements,cash);assert.deepEqual(db.supplierPayments,supplier);
  assert.equal(a.recordPurchaseInvoiceFundingBatch({invoiceId:'invoice-syn',date:today,reference:'SYN-CARD-65000',requestKey:'SYN-CARD-65000-ONCE',totalAmount:'65000.00',allocations:[{sourceType:'customer_payment',paymentId:'receipt-1',amount:'20000.00',verifiedSupplierSettlement:true},{sourceType:'customer_payment',paymentId:'receipt-2',amount:'20000.00',verifiedSupplierSettlement:true},{sourceType:'customer_payment',paymentId:'receipt-3',amount:'20000.00',verifiedSupplierSettlement:true},{sourceType:'department_pending',department:'Detailing',amount:'5000.00',sourceReference:'SYN-DETAILING-65000'}]}).duplicate,true);
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'personal_funding',partnerId:'partner-syn',sourceReference:'SYN-ERAY-27327',amount:'27327.00',date:today,verifiedSupplierSettlement:true});assert.equal(a.partnerBalance('partner-syn'),35877);assert.equal(a.invoiceFundingSummary('invoice-syn').sourceCents,9232700);assert.equal(a.balance('customer-syn'),balance);assert.equal(a.cashAccountBalance('bank-syn'),bank);assert.equal(JSON.stringify(a.financeIncomeTotals({from:today,to:today})),income);assert.equal(JSON.stringify(a.netProfitReport()),profit);
  const panel=a.purchaseInvoiceDetail('invoice-syn').fundingPanel.innerHTML;assert.match(panel,/Tek işlemle paylaştır/);assert.match(panel,/SYN-CARD-65000/);assert.match(panel,/₺5\.000,00/);assert.match(panel,/toplam dışı/);
  const batch=result.batch.id,department=result.batch.rows.find(row=>row.sourceType==='department_pending');a.confirmDepartmentFunding(batch,department.id,{reference:'SYN-DETAILING-CLOSURE',date:today});const reconciliation=a.invoiceFundingReconciliation({from:today,to:today});assert.equal(reconciliation.departmentPending,0);assert.equal(reconciliation.departmentClosed,5000);a.setReportSection('suppliers');assert.match(a.reportsView(),/İç bölüm payı · belgeyle teyit edildi · toplam dışı/);
  a.reversePurchaseInvoiceFundingBatch(batch,'Sentetik ters kayıt denemesi');assert.deepEqual(db.payments,payments);assert.equal(a.partnerBalance('partner-syn'),35877);assert.equal(a.invoiceFundingSummary('invoice-syn').pendingCents,0);
  a.setRole('viewer');assert.throws(()=>a.recordPurchaseInvoiceFundingBatch({invoiceId:'invoice-syn',date:today,reference:'VIEWER-SYN',requestKey:'VIEWER-SYN',totalAmount:'1.00',allocations:[{sourceType:'department_pending',department:'Detailing',amount:'1.00'}]}),/yetki/);
});

test('uygulamada şirket kasa devri ayrı panelde görünür; eş hareketler toplam bakiyeyi ve finans raporlarını değiştirmez',()=>{
  const a=app();a.setRole('admin');const db=a.getDb(),today=a.today();db.cashAccounts=[{id:'cash-eray-syn',name:'Eray şirket kasası · sentetik',kind:'Kasa',openingBalance:12000,active:true},{id:'cash-huseyin-syn',name:'Hüseyin şirket kasası · sentetik',kind:'Kasa',openingBalance:2000,active:true},{id:'cash-personal-syn',name:'Kişisel cari · sentetik',kind:'Şahsi',openingBalance:99999,active:false}];db.cashMovements=[];const totalBefore=db.cashAccounts.filter(row=>row.active).reduce((sum,row)=>sum+a.cashAccountBalance(row.id),0),income=JSON.stringify(a.financeIncomeTotals({})),profit=JSON.stringify(a.netProfitReport());
  const transfer=a.recordCashTransfer({fromAccountId:'cash-eray-syn',toAccountId:'cash-huseyin-syn',date:today,amount:'5000.00',reference:'SYN-VIRMAN-5000',requestKey:'SYN-VIRMAN-5000-ONCE',note:'Şirket kasaları arası'});assert.equal(transfer.transfer.amountCents,500000);assert.equal(db.cashMovements.length,2);assert.equal(a.cashAccountBalance('cash-eray-syn'),7000);assert.equal(a.cashAccountBalance('cash-huseyin-syn'),7000);assert.equal(db.cashAccounts.filter(row=>row.active).reduce((sum,row)=>sum+a.cashAccountBalance(row.id),0),totalBefore);assert.equal(JSON.stringify(a.financeIncomeTotals({})),income);assert.equal(JSON.stringify(a.netProfitReport()),profit);assert.match(a.cashView(),/Şirket hesapları arası devir/);assert.match(a.cashView(),/SYN-VIRMAN-5000/);
  assert.throws(()=>a.recordCashTransfer({fromAccountId:'cash-eray-syn',toAccountId:'cash-personal-syn',date:today,amount:'1.00',reference:'SYN-PERSONAL-REJECT',requestKey:'SYN-PERSONAL-REJECT'}),/aktif/);a.reverseCashTransfer(transfer.transfer.id,{date:today,reason:'Sentetik hata düzeltmesi',requestKey:'SYN-VIRMAN-UNDO'});assert.equal(db.cashMovements.length,4);assert.equal(a.cashAccountBalance('cash-eray-syn'),12000);assert.equal(a.cashAccountBalance('cash-huseyin-syn'),2000);
  a.setRole('viewer');assert.throws(()=>a.recordCashTransfer({fromAccountId:'cash-eray-syn',toAccountId:'cash-huseyin-syn',date:today,amount:'1.00',reference:'VIEWER-SYN',requestKey:'VIEWER-SYN'}),/yetki/);
});

function invoiceFundingFixture(payment='paid') {
  const a=app();a.setRole('admin');const db=a.getDb(),today=a.today();
  db.suppliers=[{id:'supplier-syn',name:'Tedarikçi · sentetik'}];db.models=[{id:'model-syn',brand:'Sentetik',name:'Model',code:'SYN'}];
  db.customers=[{id:'customer-syn',name:'Müşteri · sentetik'}];
  db.partnerAccounts=[{id:'partner-syn',name:'Personel · sentetik',openingBalance:8550}];
  db.purchaseInvoices=[{id:'invoice-syn',supplierId:'supplier-syn',invoiceNo:'SYN-INVOICE-92327',date:today,payment,totals:{gross:9232700,discount:0,net:7693917,vat:1538783,total:9232700},lines:[{modelId:'model-syn',quantity:1,net:7693917,discountRate:0}],itemIds:[],priceDifferences:[]}];
  db.items=payment==='credit'?[{id:'item-syn',serial:'SYN-INV-1',supplierId:'supplier-syn',purchaseInvoiceId:'invoice-syn',purchasePayment:'credit',costPrice:92327,status:'stock'}]:[];
  db.sales=[{id:'sale-existing',customerId:'customer-syn',price:66000,catalogTotal:0}];
  db.payments=['receipt-1','receipt-2','receipt-3'].map(id=>({id,customerId:'customer-syn',date:today,amount:20000,type:'collection',method:'transfer'}));
  db.supplierPayments=[];db.purchaseInvoiceFunding=[];db.partnerExpenses=[];db.partnerPayments=[];db.cashAccounts=[{id:'bank-syn',name:'Banka · sentetik',kind:'Banka',openingBalance:200000,active:true}];db.cashMovements=[];
  return {a,db,today};
}

test('karma alış kaynağı eşleştirmesi 60.000 TL mevcut tahsilatı yeniden yazmaz, 5.000 TL Detailing notunu bekletir ve 27.327 TL personel finansmanını cari borcuna ekler; rapor, CSV ve yazdırma toplamlarına eklemez',async()=>{
  const {a,db,today}=invoiceFundingFixture('paid'),incomeBefore=JSON.stringify(a.financeIncomeTotals({from:today,to:today})),profitBefore=JSON.stringify(a.netProfitReport()),cashBefore=a.cashAccountBalance('bank-syn'),stockBefore=JSON.stringify(db.items),customerBefore=a.balance('customer-syn'),supplierBefore=a.supplierBalance('supplier-syn');
  for(const id of ['receipt-1','receipt-2','receipt-3'])a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:id,amount:'20000.00',date:today,verifiedSupplierSettlement:true,requestKey:`req-${id}`});
  const department=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'department_pending',department:'Detailing',sourceReference:'SYN-DETAILING-REF',amount:'5000.00',date:today,note:'Detailing iç bölüm payı · belge sınıflandırması bekliyor'}).row;
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'personal_funding',partnerId:'partner-syn',sourceReference:'SYN-PERSONAL-27327',amount:'27327.00',date:today,verifiedSupplierSettlement:true});
  const info=a.invoiceFundingSummary('invoice-syn');
  assert.equal(info.sourceCents,9232700);assert.equal(info.remainingCents,0);assert.equal(info.pendingCents,500000);assert.equal(info.byType.customer_payment,6000000);assert.equal(info.byType.personal_funding,2732700);assert.equal(info.byType.department_pending,500000);
  assert.equal(a.balance('customer-syn'),customerBefore);assert.equal(a.supplierBalance('supplier-syn'),supplierBefore);assert.equal(a.partnerBalance('partner-syn'),35877);assert.equal(db.payments.length,3);assert.equal(db.supplierPayments.length,0);assert.equal(db.partnerExpenses.length,0);assert.equal(db.partnerPayments.length,0);assert.equal(db.cashMovements.length,0);assert.equal(a.cashAccountBalance('bank-syn'),cashBefore);assert.equal(JSON.stringify(db.items),stockBefore);assert.equal(JSON.stringify(a.financeIncomeTotals({from:today,to:today})),incomeBefore);assert.equal(JSON.stringify(a.netProfitReport()),profitBefore);
  assert.equal(department.classificationStatus,'pending');assert.equal(department.sourceReference,'SYN-DETAILING-REF');assert.match(department.note,/Detailing/);assert.match(a.purchaseInvoiceDetail('invoice-syn').fundingPanel.innerHTML,/SYN-DETAILING-REF/);assert.match(a.purchaseInvoiceDetail('invoice-syn').fundingPanel.innerHTML,/sınıflandırması bekliyor/i);assert.match(a.purchaseInvoiceDetail('invoice-syn').fundingPanel.innerHTML,/yeniden yazılmaz/);
  a.setReportPeriod(today,today);assert.equal(JSON.stringify(a.invoiceFundingReconciliation({from:today,to:today})),JSON.stringify({customerPayments:60000,supplierPayments:0,personalFunding:27327,departmentPending:5000,departmentClosed:0,total:92327,pending:5000,count:5}));a.setReportSection('suppliers');const report=a.reportsView();assert.match(report,/Kaynak eşleştirmeleri · bilgi amaçlı, ödeme\/gelir toplamına eklenmez/);assert.match(report,/İç bölüm payı · teyit bekliyor · toplam dışı/);a.exportReportCsv();const csv=await a.downloadBlobs.at(-1).text();assert.match(csv,/Kaynak eşleştirmeleri · bilgi amaçlı, ödeme\/gelir toplamına eklenmez/);a.printReportSummary();assert.match(a.printedReports.at(-1).body,/Personel şahsi finansmanı · kişi borcu, kasa çıkışı yok/);
  const duplicate=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-1',amount:'20000.00',date:today,requestKey:'req-receipt-1'});assert.equal(duplicate.duplicate,true);assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-2',amount:'20000.00',date:today,requestKey:'req-receipt-1'}),/farklı bir kaynakla daha önce kullanılmış/);assert.equal(db.purchaseInvoiceFunding.length,5);assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'department_pending',department:'Detailing',amount:'0.01',date:today}),/fatura toplamını aşamaz/);
  a.setRole('viewer');assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'department_pending',department:'Detailing',amount:'1.00',date:today}),/yetki/);
});

test('vadeli faturada belgeyle doğrulanmış tahsilat ve şahsi finansman borcu azaltır; belirsiz bölüm payı borca mahsup olmaz',()=>{
  const {a,db,today}=invoiceFundingFixture('credit');assert.equal(a.supplierBalance('supplier-syn'),92327);const profitBefore=JSON.stringify(a.netProfitReport()),cashBefore=a.cashAccountBalance('bank-syn');
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-1',amount:'20000.00',date:today,verifiedSupplierSettlement:true});
  assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-2',amount:'20000.00',date:today}),/fiili ödeme belgesi doğrulanmalı/);
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-2',amount:'20000.00',date:today,verifiedSupplierSettlement:true});
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-3',amount:'20000.00',date:today,verifiedSupplierSettlement:true});
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'department_pending',department:'Detailing',amount:'5000.00',date:today});
  a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'personal_funding',partnerId:'partner-syn',sourceReference:'SYN-CARD-27327',amount:'27327.00',date:today,verifiedSupplierSettlement:true});
  assert.equal(db.supplierPayments.length,4);assert.equal(db.supplierPayments.reduce((sum,row)=>sum+row.amount,0),87327);assert.equal(a.supplierBalance('supplier-syn'),5000);assert.equal(a.supplierOpenDebts('supplier-syn').find(row=>row.invoiceId==='invoice-syn').amount,5000);assert.equal(a.partnerBalance('partner-syn'),35877);assert.equal(db.cashMovements.length,0);assert.equal(a.cashAccountBalance('bank-syn'),cashBefore);assert.equal(JSON.stringify(a.netProfitReport()),profitBefore);assert.equal(a.balance('customer-syn'),6000);
  const original=db.purchaseInvoiceFunding.find(row=>row.sourceType==='personal_funding'),reversalCount=db.reversals.length;a.reversePurchaseInvoiceFunding(original.id,'Sentetik geri alma');assert.equal(a.partnerBalance('partner-syn'),8550);assert.equal(a.supplierBalance('supplier-syn'),32327);assert.equal(db.reversals.length,reversalCount);assert.throws(()=>a.reversePurchaseInvoiceFunding(original.id,'ikinci kez'),/bulunamadı/);
});

function partnerRepaymentFixture() {
  const {a,db}=invoiceFundingFixture('paid');
  db.partnerAccounts[0].name='Personel · sentetik';
  const funding=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'personal_funding',partnerId:'partner-syn',sourceReference:'SYN-ERAY-CARD-27327',amount:'27327.00',date:'2026-12-24',verifiedSupplierSettlement:true}).row;
  a.save();
  return {a,db,funding};
}

test('V109: kişi geri ödeme planı mevcut 27.327 TL finansmanı izler; 8.550 TL açılış carisi, kart borcu ve finans toplamları ayrı kalır',async()=>{
  const {a,db,funding}=partnerRepaymentFixture(),before={balance:a.partnerBalance('partner-syn'),paid:a.partnerPaidTotal('partner-syn'),cash:a.cashAccountBalance('bank-syn'),income:JSON.stringify(a.financeIncomeTotals()),profit:a.netProfitReport().profit,income:Object.fromEntries(Object.entries(a.financeIncomeTotals()).filter(([,value])=>typeof value==='number')),supplier:a.supplierBalance('supplier-syn'),stockCount:db.items.length,expenses:db.partnerExpenses.length,supplierPayments:db.supplierPayments.length};
  assert.equal(before.balance,35877);
  const dates=['2027-01-15','2027-02-15','2027-03-15','2027-04-15','2027-05-15'],plan=a.createPartnerRepaymentPlan(funding.id,dates,{id:'plan-eray-syn'});
  assert.equal(plan.amountCents,2732700);assert.equal(plan.installments.length,5);assert.deepEqual(plan.installments.map(row=>row.amountCents),Array(5).fill(546540));assert.deepEqual(plan.installments.map(row=>row.dueDate),dates);assert.equal(plan.installments.reduce((sum,row)=>sum+row.amountCents,0),2732700);
  assert.equal(a.partnerBalance('partner-syn'),before.balance,'plan mevcut borcu ikinci kez eklememeli');assert.equal(a.partnerPaidTotal('partner-syn'),0);assert.equal(a.getDb().partnerExpenses.length,before.expenses);assert.equal(a.getDb().supplierPayments.length,before.supplierPayments);assert.equal(a.getDb().cashMovements.length,0);assert.equal(a.cashAccountBalance('bank-syn'),before.cash);assert.equal(a.supplierBalance('supplier-syn'),before.supplier);assert.equal(a.getDb().items.length,before.stockCount);assert.deepEqual(Object.fromEntries(Object.entries(a.financeIncomeTotals()).filter(([,value])=>typeof value==='number')),before.income);assert.equal(a.netProfitReport().profit,before.profit);
  assert.equal(a.partnerRepaymentPlanSummary().totalCents,2732700);assert.equal(a.partnerRepaymentPlanSummary().remainingCents,2732700);
  assert.match(a.cashView(),/Finansman taksit planı/);assert.match(a.cashView(),/Vadeleri düzenle/);assert.doesNotMatch(a.cashView(),/5 taksit planı ekle/,'plan oluşturulduktan sonra aynı finansmana ikinci plan açma düğmesi görünmemeli');a.setReportSection('suppliers');assert.match(a.reportsView(),/Şahsi finansman geri ödeme planları/);assert.match(a.reportsView(),/şirket kredi kartından ayrı tutulur/);
  a.setReportPeriod('2027-01-15','2027-01-15');a.exportReportCsv();const csv=await a.downloadBlobs.at(-1).text();assert.match(csv,/Şahsi finansman taksit planı/);assert.match(csv,/Mevcut kişi finansmanı planı · borca eklenmez/);assert.match(csv,/27327/);a.printReportSummary();assert.match(a.printedReports.at(-1).body,/Şahsi finansman taksit planları/);assert.match(a.printedReports.at(-1).body,/borca ikinci kez eklenmez/);
  assert.throws(()=>a.createPartnerRepaymentPlan(funding.id,dates),/zaten aktif/);assert.throws(()=>a.createPartnerRepaymentPlan('missing-funding',dates),/bulunamadı/);
});

test('V109: bilinmeyen vadeler sonradan girilir; kısmi ve tam fiilî geri ödeme tek kasa çıkışıyla takside bağlanır',()=>{
  const {a,funding}=partnerRepaymentFixture(),cashBefore=a.cashAccountBalance('bank-syn'),supplierBefore=a.supplierBalance('supplier-syn'),incomeBefore=Object.fromEntries(Object.entries(a.financeIncomeTotals()).filter(([,value])=>typeof value==='number')),profitBefore=a.netProfitReport().profit,plan=a.createPartnerRepaymentPlan(funding.id,['','','','',''],{id:'plan-date-syn'}),planId=plan.id,currentPlan=()=>a.partnerPlans('partner-syn').find(row=>row.id===planId),state=()=>a.getDb();
  assert.deepEqual(currentPlan().installments.map(row=>row.dueDate),Array(5).fill(null));assert.equal(a.partnerRepaymentPlanSummary().undatedCount,5);assert.equal(a.partnerRepaymentPlanSummary().overdueCents,0);
  const dates=['2027-01-15','2027-02-15','2027-03-15','2027-04-15','2027-05-15'];a.updatePartnerRepaymentPlan(planId,dates);assert.deepEqual(currentPlan().installments.map(row=>row.dueDate),dates);
  const installmentId=currentPlan().installments[0].id,first=a.recordPartnerRepayment(planId,{installmentId,amount:'1000.00',date:'2027-01-15',accountId:'bank-syn',requestKey:'repay-part-1',note:'Sentetik kısmi'});
  assert.equal(first.amount,1000);assert.equal(PartnerRepaymentCore.paidCents(state(),planId,installmentId),100000);assert.equal(PartnerRepaymentCore.installmentRemainingCents(state(),currentPlan(),currentPlan().installments[0]),446540);assert.equal(state().cashMovements.length,1);assert.equal(a.cashAccountBalance('bank-syn'),cashBefore-1000);assert.equal(a.partnerBalance('partner-syn'),34877);assert.equal(a.partnerRepaymentPlanSummary({from:'2027-01-15',to:'2027-01-15'}).paidCents,100000);
  const duplicate=a.recordPartnerRepayment(planId,{installmentId:installmentId,amount:'1000.00',date:'2027-01-15',accountId:'bank-syn',requestKey:'repay-part-1',note:'Sentetik kısmi'});assert.equal(duplicate.id,first.id);assert.equal(state().partnerPayments.length,1);assert.equal(state().cashMovements.length,1);assert.throws(()=>a.recordPartnerRepayment(planId,{installmentId,amount:'1.00',date:'2027-01-15',accountId:'bank-syn',requestKey:'repay-part-1'}),/başka bir işlem/);
  assert.throws(()=>a.recordPartnerRepayment(planId,{installmentId,amount:'4465.41',date:'2027-01-15',accountId:'bank-syn',requestKey:'over-installment'}),/kalan tutarını aşamaz/);assert.throws(()=>a.recordPartnerRepayment(planId,{installmentId:currentPlan().installments[1].id,amount:'1.00',date:'2027-01-15',accountId:'missing',requestKey:'bad-account'}),/Aktif bir kasa veya banka hesabı/);assert.throws(()=>a.recordPartnerRepayment(planId,{installmentId:currentPlan().installments[1].id,amount:'1.00',date:'2026-02-30',accountId:'bank-syn',requestKey:'bad-date'}),/tarihi geçerli olmalı/);
  assert.throws(()=>a.updatePartnerRepaymentPlan(planId,dates.map((value,index)=>index===0?'2027-01-16':value)),/Ödeme yapılmış taksidin vadesi değiştirilemez/);assert.equal(currentPlan().installments[0].dueDate,dates[0],'ödemesi olan taksidin vadesi değişmemeli');
  a.recordPartnerRepayment(planId,{installmentId,amount:'4465.40',date:'2027-01-16',accountId:'bank-syn',requestKey:'repay-part-2'});assert.equal(PartnerRepaymentCore.installmentRemainingCents(state(),currentPlan(),currentPlan().installments[0]),0);assert.equal(state().cashMovements.length,2);assert.equal(a.cashAccountBalance('bank-syn'),cashBefore-5465.4);
  for(let index=1;index<currentPlan().installments.length;index++){const installment=currentPlan().installments[index];a.recordPartnerRepayment(planId,{installmentId:installment.id,amount:'5465.40',date:dates[index],accountId:'bank-syn',requestKey:`repay-full-${index}`});}
  assert.equal(a.partnerRepaymentPlanSummary().remainingCents,0);assert.equal(a.partnerBalance('partner-syn'),8550);assert.equal(a.partnerPaidTotal('partner-syn'),27327);assert.equal(state().partnerPayments.length,6);assert.equal(state().cashMovements.length,6);assert.equal(a.cashAccountBalance('bank-syn'),cashBefore-27327);assert.equal(a.supplierBalance('supplier-syn'),supplierBefore);assert.deepEqual(Object.fromEntries(Object.entries(a.financeIncomeTotals()).filter(([,value])=>typeof value==='number')),incomeBefore);assert.equal(a.netProfitReport().profit,profitBefore);
});

test('V109: eski genel kişi ödemeleri taksit planına atanmaz; plan ödemesini geri almak cari dağılımı düzeltir fakat gerçek kasa çıkışını korur',()=>{
  const {a,funding}=partnerRepaymentFixture(),plan=a.createPartnerRepaymentPlan(funding.id,['2027-01-15','','','',''],{id:'plan-reversal-syn'}),planId=plan.id,currentPlan=()=>a.partnerPlans('partner-syn').find(row=>row.id===planId),state=()=>a.getDb();
  state().partnerPayments.push({id:'legacy-general-payment',partnerId:'partner-syn',date:'2026-12-25',amount:8550,accountId:'bank-syn',note:'Eski, plana bağlanmamış ödeme'});a.save();
  assert.equal(PartnerRepaymentCore.paidCents(state(),planId,currentPlan().installments[0].id),0);assert.equal(a.partnerRepaymentPlanSummary().remainingCents,2732700);
  const payment=a.recordPartnerRepayment(planId,{installmentId:currentPlan().installments[0].id,amount:'500.00',date:'2027-01-15',accountId:'bank-syn',requestKey:'plan-reversal-payment'}),cashCount=state().cashMovements.length,balanceAfter=a.partnerBalance('partner-syn');
  a.undoPartnerPayment(payment.id);assert.equal(state().partnerPayments.some(row=>row.id===payment.id),false);assert.equal(state().cashMovements.length,cashCount,'gerçek banka/kasa çıkışı korunmalı');assert.equal(a.partnerBalance('partner-syn'),balanceAfter+500);assert.equal(PartnerRepaymentCore.paidCents(state(),planId,currentPlan().installments[0].id),0);
  assert.throws(()=>a.reversePartnerRepaymentPlan(planId,''),/gerekçesi gerekli/);a.reversePartnerRepaymentPlan(planId,'Sentetik plan iptali');assert.equal(currentPlan().status,'reversed');assert.equal(a.partnerBalance('partner-syn'),balanceAfter+500,'planı geri almak kaydedilmiş finansman borcunu değiştirmemeli');
  const backup=structuredClone(state());backup.expenseCategories=[];backup.assetCategories=[];assert.doesNotThrow(()=>a.validateBackupCandidate(backup));
});

test('V109: plan referansı, idempotency, yetki ve geri alınan kaynak finansman doğrulanır',()=>{
  const {a,funding}=partnerRepaymentFixture(),plan=a.createPartnerRepaymentPlan(funding.id,['','','','',''],{id:'plan-invariant-syn'}),planId=plan.id,state=()=>a.getDb(),backup=structuredClone(state());backup.expenseCategories=[];backup.assetCategories=[];assert.doesNotThrow(()=>a.validateBackupCandidate(backup));
  const badAmount=structuredClone(backup);badAmount.partnerAccounts[0].repaymentPlans[0].installments[0].amountCents++;assert.throws(()=>a.validateBackupCandidate(badAmount),/Taksit tutarları bağlı kişisel finansman toplamına eşit olmalı/);
  const wrongPartner=structuredClone(backup);wrongPartner.purchaseInvoiceFunding[0].partnerId='missing';assert.throws(()=>a.validateBackupCandidate(wrongPartner),/Kişisel fatura finansmanı bulunmayan şahsi ödeme carisine bağlı/);
  a.setRole('viewer');assert.throws(()=>a.createPartnerRepaymentPlan(funding.id,['','','','','']),/yetkiniz yok/);assert.throws(()=>a.updatePartnerRepaymentPlan(planId,['','','','','']),/yetkiniz yok/);assert.throws(()=>a.recordPartnerRepayment(planId,{installmentId:a.partnerPlans('partner-syn')[0].installments[0].id,amount:'1.00',date:'2027-01-15',accountId:'bank-syn',requestKey:'viewer-plan'}),/yetkiniz yok/);a.setRole('admin');
  const balanceBefore=a.partnerBalance('partner-syn');a.reversePurchaseInvoiceFunding(funding.id,'Sentetik kaynak geri alma');assert.equal(a.partnerBalance('partner-syn'),balanceBefore-27327);assert.equal(a.partnerPlans('partner-syn').find(row=>row.id===planId).status,'reversed');assert.equal(state().cashMovements.length,0);assert.throws(()=>PartnerRepaymentCore.createPlan(state(),funding.id,5,['','','','',''],{id:'plan-after-funding-reversal'}),/Aktif kişisel finansman kaydı bulunamadı/);
});

test('mevcut müşteri ve tedarikçi ödeme eşleşmesi kaynak hareketinin tarihini korur',()=>{
  const {a,db,today}=invoiceFundingFixture('credit'),sourceDate='2026-12-20';db.payments[0].date=sourceDate;
  assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-1',amount:'20.00',date:today,verifiedSupplierSettlement:true}),/tahsilatının kayıtlı tarihi kullanılmalı/);
  const customerRow=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'receipt-1',amount:'20.00',date:sourceDate,verifiedSupplierSettlement:true}).row;assert.equal(customerRow.date,sourceDate);
  db.supplierPayments.push({id:'supplier-date-syn',supplierId:'supplier-syn',date:sourceDate,amount:30,note:'Tarih fixture'});
  assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'supplier_payment',supplierPaymentId:'supplier-date-syn',amount:'10.00',date:today}),/tedarikçi ödemesinin kayıtlı tarihi kullanılmalı/);
  const supplierRow=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'supplier_payment',supplierPaymentId:'supplier-date-syn',amount:'10.00',date:sourceDate}).row;assert.equal(supplierRow.date,sourceDate);
});

test('mevcut tedarikçi ödemesi kısmi faturaya bağlanır ve ters kayıtta ödeme hareketi silinmez',()=>{
  const {a,db,today}=invoiceFundingFixture('credit');db.purchaseInvoices[0].totals.total=1000000;db.items[0].costPrice=10000;db.supplierPayments=[{id:'supplier-payment-syn',supplierId:'supplier-syn',date:today,amount:4000,note:'Önceden kaydedilmiş havale',invoiceAllocations:[{invoiceId:'invoice-syn',amount:1000}]}];assert.equal(a.supplierBalance('supplier-syn'),6000);assert.equal(a.invoiceFundingSummary('invoice-syn').sourceCents,100000);
  const linked=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'supplier_payment',supplierPaymentId:'supplier-payment-syn',amount:'2500.00',date:today});assert.equal(linked.row.linkedSupplierPaymentId,'supplier-payment-syn');assert.equal(db.supplierPayments.length,1);assert.equal(db.supplierPayments[0].amount,4000);assert.equal(db.cashMovements.length,0);assert.equal(a.invoiceFundingSummary('invoice-syn').sourceCents,350000);assert.equal(a.supplierBalance('supplier-syn'),6000);assert.equal(a.supplierOpenDebts('supplier-syn')[0].amount,6000);
  assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'supplier_payment',supplierPaymentId:'supplier-payment-syn',amount:'1500.01',date:today}),/kalan tutarını aşamaz/);a.reversePurchaseInvoiceFunding(linked.row.id,'Eşleştirme hatalıydı');assert.equal(db.supplierPayments.length,1);assert.deepEqual(db.supplierPayments[0].invoiceAllocations,[{invoiceId:'invoice-syn',amount:1000}]);assert.equal(a.invoiceFundingSummary('invoice-syn').sourceCents,100000);assert.equal(a.supplierBalance('supplier-syn'),6000);
});

test('kaynak kimliği, partner, tutar, ters kayıt ve yedek tutarlılığı denetlenir',()=>{
  const {a,db,today}=invoiceFundingFixture('paid');assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'customer_payment',paymentId:'missing',amount:'1.00',date:today}),/tahsilat kaydı/);assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'personal_funding',partnerId:'missing',amount:'1.00',date:today,verifiedSupplierSettlement:true}),/şahsi ödeme carisini seçin/);assert.throws(()=>a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'department_pending',department:'Detailing',amount:'1.001',date:today}),/kuruş hassasiyetinde/);
  const first=a.recordPurchaseInvoiceFunding({invoiceId:'invoice-syn',sourceType:'personal_funding',partnerId:'partner-syn',amount:'100.00',date:today,verifiedSupplierSettlement:true}).row;db.partnerPayments.push({id:'later-repayment',partnerId:'partner-syn',date:today,amount:20});assert.throws(()=>a.reversePurchaseInvoiceFunding(first.id,'Geri al'),/geri ödemeleri uzlaştırın/);
  const backup=structuredClone(db);backup.expenseCategories=[];backup.assetCategories=[];const row=backup.purchaseInvoiceFunding[0];row.sourceType='customer_payment';row.linkedPaymentId='missing-payment';assert.throws(()=>a.validateBackupCandidate(backup),/bulunmayan müşteri tahsilatına bağlı/);
});

test('kasa ekranındaki fiilî çıkışlar tek hareketten ayrılır ve rapor özeti rapor izni olmadan görünmez',()=>{
  const a=app(),db=a.getDb();
  db.cashAccounts=[{id:'bank-ledger',name:'Sentetik banka',kind:'Banka',openingBalance:1000,active:true}];
  db.cashMovements=[
    {id:'prior-in',accountId:'bank-ledger',date:'2026-12-01',direction:'in',amount:100,sourceType:'customer_payment'},
    {id:'supplier-out',accountId:'bank-ledger',date:'2026-12-10',direction:'out',amount:30,sourceType:'supplier_payment'},
    {id:'cash-card',accountId:'bank-ledger',date:'2026-12-10',direction:'out',amount:60,sourceType:'company_card_payment'},
    {id:'transfer-out',accountId:'bank-ledger',date:'2026-12-10',direction:'out',amount:500,sourceType:'cash_transfer'},
    {id:'transfer-in',accountId:'bank-ledger',date:'2026-12-10',direction:'in',amount:500,sourceType:'cash_transfer'},
    {id:'partner-out',accountId:'bank-ledger',date:'2026-12-10',direction:'out',amount:40,sourceType:'personal_payment'},
    {id:'expense-out',accountId:'bank-ledger',date:'2026-12-10',direction:'out',amount:20,sourceType:'expense_payment'},
    {id:'asset-out',accountId:'bank-ledger',date:'2026-12-10',direction:'out',amount:10,sourceType:'asset_payment'},
    {id:'refund-in',accountId:'bank-ledger',date:'2026-12-10',direction:'in',amount:5,sourceType:'company_card_payment_reversal'}
  ];
  const statement=a.cashStatementData('bank-ledger','2026-12-10','2026-12-10');
  assert.equal(statement.openingCents,110000);assert.equal(statement.inflowCents,50500);assert.equal(statement.outflowCents,66000);assert.equal(statement.closingCents,94500);
  const page=a.cashView();assert.match(page,/Fiilî şirket hesabı çıkışları/);assert.match(page,/Tedarikçi · fiilî şirket hesabı çıkışı/);assert.match(page,/Kredi kartı taksit ödemesi · fiilî çıkış/);assert.match(page,/Şahsi cari geri ödemesi · fiilî çıkış/);assert.match(page,/Geri alma \/ iade olarak hesaba dönen para/);assert.doesNotMatch(page,/₺500,00<\/td><\/tr><tr><td>Şahsi cari/);
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'reports.view':false});assert.doesNotMatch(a.cashView(),/Dönem finans özeti/);
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'reports.view':true,'reports.revenue.view':true});const authorizedCash=a.cashView();assert.match(authorizedCash,/Dönem finans özeti/);assert.match(authorizedCash,/cash-finance-period-form/);assert.match(authorizedCash,/data-view="reports"/);
});

test('nakit akış takvimi açık müşteri, tedarikçi, kart ve kişi taksitlerini doğru tarihte gösterir; ödenmiş ve iç devir satırlarını saymaz',()=>{
  const {a,funding}=partnerRepaymentFixture(),plan=a.createPartnerRepaymentPlan(funding.id,['2027-01-15','','','',''],{id:'calendar-partner-plan'}),db=a.getDb();
  db.customers=[{id:'calendar-customer',name:'Sentetik cari',paymentTermDays:30}];
  db.sales=[{id:'calendar-sale',customerId:'calendar-customer',date:'2026-12-20',price:10000,catalogTotal:0}];
  db.payments=[{id:'calendar-receipt',customerId:'calendar-customer',saleId:'calendar-sale',date:'2026-12-25',type:'collection',amount:1000}];
  db.suppliers=[{id:'calendar-supplier',name:'Sentetik tedarikçi'}];
  db.items=[{id:'calendar-debt',supplierId:'calendar-supplier',purchasePayment:'credit',purchaseDate:'2026-12-20',dueDate:'2027-01-15',costPrice:3000,purchaseInvoice:'SYN-1'},{id:'calendar-undated',supplierId:'calendar-supplier',purchasePayment:'credit',purchaseDate:'2026-12-20',costPrice:500,purchaseInvoice:'SYN-2'},{id:'calendar-card-debt',supplierId:'calendar-supplier',purchaseInvoiceId:'calendar-card-invoice',purchasePayment:'credit',purchaseDate:'2026-12-20',dueDate:'2027-01-15',costPrice:4000,purchaseInvoice:'SYN-CARD-INV'}];
  db.purchaseInvoices=[{id:'calendar-card-invoice',supplierId:'calendar-supplier',invoiceNo:'SYN-CARD-INV',payment:'credit'}];
  db.companyCards=[{id:'calendar-card',name:'Sentetik kart',bank:'Banka',active:true}];
  db.companyCardCharges=[{id:'calendar-charge',cardId:'calendar-card',reference:'SYN-CARD',status:'active',installmentCount:2,installments:[{id:'calendar-installment-paid',number:1,dueDate:'2027-01-15',amount:1000},{id:'calendar-installment-open',number:2,dueDate:'2027-01-15',amount:2000}]},{id:'calendar-invoice-charge',cardId:'calendar-card',invoiceId:'calendar-card-invoice',invoiceIds:['calendar-card-invoice'],supplierId:'calendar-supplier',reference:'SYN-CARD-INV',status:'active',installmentCount:1,installments:[{id:'calendar-invoice-installment',number:1,dueDate:'2027-01-15',amount:4000}]}];
  db.supplierPayments=[{id:'calendar-card-supplier-payment',supplierId:'calendar-supplier',invoiceId:'calendar-card-invoice',companyCardChargeId:'calendar-invoice-charge',amount:4000,date:'2026-12-20'}];
  db.companyCardPayments=[{id:'calendar-card-paid',cardId:'calendar-card',date:'2026-12-30',accountId:'bank-syn',amount:1000,status:'active',allocations:[{installmentId:'calendar-installment-paid',amount:1000}]}];
  db.cashAccounts=[{id:'bank-syn',name:'Sentetik banka',kind:'Banka',openingBalance:5000,active:true}];
  db.cashMovements=[{id:'calendar-transfer-out',accountId:'bank-syn',date:'2027-01-15',direction:'out',amount:900,sourceType:'cash_transfer'},{id:'calendar-transfer-in',accountId:'bank-syn',date:'2027-01-15',direction:'in',amount:900,sourceType:'cash_transfer'},{id:'calendar-actual-supplier-payment',accountId:'bank-syn',date:'2027-01-15',direction:'out',amount:300,sourceType:'supplier_payment',note:'Sentetik fiilî ödeme'}];
  const planned=a.cashPlannedRows(),calendar=a.cashFlowData('2027-01'),jan15=calendar.days.find(row=>row.date==='2027-01-15');
  const customerPlan=planned.find(row=>row.id==='customer:sale:calendar-sale');assert.ok(customerPlan,JSON.stringify(planned));assert.equal(customerPlan.amountCents,900000);
  assert.equal(planned.find(row=>row.id==='supplier:calendar-debt').amountCents,300000);
  assert.equal(planned.some(row=>row.id==='supplier:calendar-card-debt'),false,'kartla ödenmiş faturanın tedarikçi vadesi tekrar nakit planı olmaz');
  assert.equal(planned.find(row=>row.id==='card:calendar-invoice-installment').amountCents,400000,'kart taksiti tek planlanan nakit çıkışıdır');
  assert.equal(planned.find(row=>row.id==='card:calendar-installment-open').amountCents,200000);
  assert.equal(planned.find(row=>row.id===`partner:${plan.installments[0].id}`).amountCents,546540);
  assert.equal(calendar.undated.some(row=>row.id==='supplier:calendar-undated'),true);
  assert.equal(calendar.undated.filter(row=>String(row.id).startsWith('partner:')).length,4);
  assert.equal(jan15.actualInCents,0);assert.equal(jan15.actualOutCents,30000,'şirket içi devir hariç, gerçek kasa çıkışı fiilî ödeme olarak görünür');
  assert.equal(jan15.plannedOutCents,300000+200000+400000+546540);
  assert.equal(calendar.days.find(row=>row.date==='2027-01-19').plannedInCents,900000);
  a.setCashFlowMonth('2027-01');const calendarMarkup=a.cashFlowMarkup();
  assert.match(calendarMarkup,/class="cash-calendar-day[^\"]*has-payment[^\"]*has-actual-out[^\"]*" data-action="cash-flow-select-date" data-id="2027-01-15"/);
  assert.match(calendarMarkup,/class="cash-calendar-status payment">ÖDEME<\/span>/);
  assert.match(calendarMarkup,/aria-label="15\.01\.2027 · planlı ödeme/);
  assert.match(calendarMarkup,/class="cash-calendar-status actual-out">ÇIKIŞ<\/span>/);
});

test('cari yaşlandırma gerçek tarihi olmayan veya takvimde geçersiz vadeyi vadesiz tutar, tarih uydurmaz',()=>{
  const a=app();
  assert.deepEqual(JSON.parse(JSON.stringify(a.agingBuckets([{date:'2026-12-01',dueDate:'2027-02-30',amount:250},{date:'',dueDate:'',amount:75}],[],'2026-12-31'))),{current:0,d1_30:0,d31_60:0,d61_plus:0,undated:325});
  a.getDb().customers=[{id:'undated-customer',name:'Sentetik cari',paymentTermDays:''}];
  a.getDb().sales=[{id:'undated-sale',customerId:'undated-customer',date:'2026-12-20',price:900}];
  assert.equal(a.customerAging('undated-customer').undated,900,'vade süresi tanımlı değilse satış tarihinden vade türetme');
});

test('cari vadesi bilinmeyen, eski sıfır ve açıkça sıfır gün olarak ayırt edilir; kayıtlı vade korunur',()=>{
  const a=app();
  const normalized=a.normalize({models:[],customers:[
    {id:'term-missing',name:'Eski vadesiz alan'},
    {id:'term-legacy-zero',name:'Eski sıfır alan',paymentTermDays:0},
    {id:'term-explicit-zero',name:'Açıkça peşin',paymentTermDays:0,paymentTermDaysKnown:true},
    {id:'term-positive',name:'Otuz gün',paymentTermDays:30},
    {id:'term-explicit-date',name:'Belge vadeli',paymentTermDays:0,paymentTermDaysKnown:false}
  ]});
  const db=a.getDb();db.customers=normalized.customers;
  assert.equal(db.customers.find(row=>row.id==='term-missing').paymentTermDaysKnown,false);
  assert.equal(db.customers.find(row=>row.id==='term-legacy-zero').paymentTermDaysKnown,false,'eski varsayılan sıfırdan vade çıkarma');
  assert.equal(db.customers.find(row=>row.id==='term-explicit-zero').paymentTermDaysKnown,true);
  assert.equal(db.customers.find(row=>row.id==='term-positive').paymentTermDaysKnown,true,'eski pozitif gün değeri korunur');
  db.sales=[
    {id:'term-sale-missing',customerId:'term-missing',date:'2026-12-20',price:100},
    {id:'term-sale-zero',customerId:'term-legacy-zero',date:'2026-12-20',price:200},
    {id:'term-sale-explicit-zero',customerId:'term-explicit-zero',date:'2026-12-20',price:300},
    {id:'term-sale-positive',customerId:'term-positive',date:'2026-12-20',price:400},
    {id:'term-sale-explicit-date',customerId:'term-explicit-date',date:'2026-12-20',dueDate:'2026-12-31',price:500}
  ];
  const planned=a.cashPlannedRows();
  assert.equal(planned.find(row=>row.sourceId==='term-sale-missing').dueDate,'');
  assert.equal(planned.find(row=>row.sourceId==='term-sale-zero').dueDate,'');
  assert.equal(planned.find(row=>row.sourceId==='term-sale-explicit-zero').dueDate,'2026-12-20');
  assert.equal(planned.find(row=>row.sourceId==='term-sale-positive').dueDate,'2027-01-19');
  assert.equal(planned.find(row=>row.sourceId==='term-sale-explicit-date').dueDate,'2026-12-31','satırdaki gerçek vade müşteri varsayılanından bağımsız korunur');
  assert.equal(a.customerAging('term-missing').undated,100);
  assert.equal(a.customerAging('term-legacy-zero').undated,200);
  assert.equal(a.customerAging('term-explicit-zero').undated,0);
  const view=a.customersView();assert.match(view,/Vade bilinmiyor/);assert.match(view,/0 gün/);assert.match(view,/30 gün/);
});

test('müşteri düzenleme alanı bilinmeyen vadeyi boş, açık sıfır gün vadeyi 0 olarak gösterir',()=>{
  const appSource=fs.readFileSync(path.join(__dirname,'..','src','app.js'),'utf8');
  assert.match(appSource,/Vade \(gün; bilinmiyorsa boş bırakın\)/);
  assert.match(appSource,/value="\$\{customerPaymentTermDays\(existing\)\?\?''\}" placeholder="Vade bilinmiyor"/);
  assert.match(appSource,/f\.paymentTermDaysKnown=termRaw!=='';f\.paymentTermDays=termRaw===''\?0:Number\(termRaw\)/);
  assert.match(appSource,/Vade sıfır veya daha büyük tam gün olmalı/);
});

test('ortak finans özeti servis cirosunu kapsar, iade kârını düşer ve eksik katalog KDV satırını incelemeye taşır',async()=>{
  const a=app(),db=a.getDb(),range={from:'2026-12-01',to:'2026-12-31'};
  db.items=[{id:'summary-battery',costPrice:6000,purchaseVatRate:20}];
  db.sales=[{id:'summary-sale',itemId:'summary-battery',customerId:'summary-customer',date:'2026-12-10',price:12000,catalogTotal:2400,vatRate:20,costSnapshot:6000,purchaseVatRateSnapshot:20,weightedAverageCostSnapshot:5000,productLines:[{name:'Katalog testi',quantity:1,total:2400,costTotal:1200,vatRate:'',purchaseVatRate:20}]}];
  db.returns=[{id:'summary-return',saleId:'summary-sale',customerId:'summary-customer',date:'2026-12-20',amount:12000}];
  db.services=[{id:'summary-service',customerId:'summary-customer',date:'2026-12-15',stage:'completed',billingMode:'on_completion',roadFee:240,serviceFee:0,revenueVatRate:20,fuelCost:0,otherCost:0,fuelVatRate:20,otherVatRate:20}];
  db.workOrders=[{id:'summary-workorder',number:'SYN-IS',customerId:'summary-customer',date:'2026-12-16',stage:'completed',lines:[],laborPrice:1200,laborCost:600,laborVatRate:20}];
  const totals=a.financeOverviewTotals(range),html=a.financeOverviewMarkup(range),net=totals.net;
  assert.equal(totals.salesServiceGross,2400+240+1200);
  assert.equal(totals.salesServiceNet,1200,'KDV hariç toplam yalnız KDV oranı bilinen satış/hizmet satırlarını toplar');
  assert.equal(totals.battery.profit,0,'tam iade akü satış kârını sıfırlar');
  assert.equal(totals.workOrders.profit,400);assert.equal(totals.workOrders.grossDifference,null,'işçilik maliyeti KDV hariç; alış KDV oranı olmadan KDV dahil fark tahmin edilmez');assert.equal(totals.grossDifferenceUnresolved,2);assert.equal(totals.onsite.profit,200);
  assert.equal(totals.catalog.unresolved,1);assert.equal(totals.unresolved>=1,true);
  assert.match(html,/gelir-maliyet farkı · KDV dahil/);assert.match(html,/muhasebe kârı değildir/);assert.match(html,/1 finans satırı/);assert.match(html,/2 satırda gelir veya maliyet bilgisi eksik/);assert.match(html,/Bilgi eksik/);
  assert.equal(net.financeTotal.count,4,'ürün satırı belirsiz olsa da diğer hesaplanabilir hareketler ayrı tutulur');
  a.setReportPeriod(range.from,range.to);a.exportReportCsv();const csv=await a.downloadBlobs.at(-1).text();assert.match(csv,/Satış \+ hizmet cirosu · KDV dahil/);assert.match(csv,/Satış \+ hizmet cirosu · KDV hariç · KDV oranı bilinen satırlar;1200/);assert.match(csv,/KDV dahil fark için eksik gelir \/ maliyet bilgisi;2/);assert.match(csv,/İnceleme bekleyen finans satırı;1/);
  assert.match(csv,/Satış \+ hizmet cirosu · KDV dahil;3840(?:\r?\n|$)/);assert.match(csv,/Satış \+ hizmet cirosu · KDV hariç · KDV oranı bilinen satırlar;1200(?:\r?\n|$)/);
  a.printReportSummary();assert.match(a.printedReports.at(-1).body,/Satış \+ hizmet cirosu · KDV dahil/);assert.match(a.printedReports.at(-1).body,/Satış \+ hizmet cirosu · KDV hariç · KDV oranı bilinen satırlar/);assert.match(a.printedReports.at(-1).body,/Satış \/ hizmet gelir-maliyet farkı · KDV dahil · fiziksel maliyet/);assert.match(a.printedReports.at(-1).body,/Bilgi eksik/);assert.match(a.printedReports.at(-1).body,/₺3\.840,00/);assert.match(a.printedReports.at(-1).body,/₺1\.200,00/);
});

test('legacy katalog toplamı ürün satırı olmadan ciroda kalır ama kâr dışı inceleme olarak raporda görünür',async()=>{
  const a=app(),db=a.getDb(),range={from:'2026-12-01',to:'2026-12-31'};
  db.items=[{id:'legacy-catalog-battery',status:'sold',costPrice:0,purchaseVatRate:20}];
  db.sales=[{id:'legacy-catalog-sale',itemId:'legacy-catalog-battery',date:'2026-12-31',price:0,catalogTotal:6000,vatRate:20,costSnapshot:0,purchaseVatRateSnapshot:20,weightedAverageCostSnapshot:0}];
  const overview=a.financeOverviewTotals(range);
  assert.equal(overview.income.products,6000);assert.equal(overview.salesServiceGross,6000);
  assert.equal(overview.catalog.count,0);assert.equal(overview.catalog.unresolved,1);assert.equal(overview.unresolved,1);
  assert.equal(overview.salesServiceNet,0,'KDV ve maliyet satırları olmayan katalog toplamından net gelir türetilmez');assert.equal(overview.salesServiceGrossDifference,null,'eksik katalog maliyeti varken fiziksel gelir-maliyet farkı tamamlanmış gibi gösterilmez');assert.equal(overview.grossDifferenceUnresolved,1);
  assert.equal(overview.calculableProfit,0,'belgesiz katalog toplamı kâra katılmaz');
  a.setReportPeriod(range.from,range.to);a.setReportSection('finance');const finance=a.reportsView();
  assert.match(finance,/Katalog ürün satışları/);assert.match(finance,/1 inceleme bekliyor/);assert.match(finance,/Katalog satışında ürün, KDV veya maliyet satır ayrıntısı eksik/);
  a.setReportSection('sales');assert.match(a.reportsView(),/Katalog satışı · ürün satır ayrıntısı yok/);
  a.exportReportCsv();const csv=await a.downloadBlobs.at(-1).text();assert.match(csv,/Satış \+ hizmet cirosu · KDV dahil;6000(?:\r?\n|$)/);assert.match(csv,/Katalog satışında ürün, KDV veya maliyet satır ayrıntısı eksik/);
  a.printReportSummary();assert.match(a.printedReports.at(-1).body,/Satış \+ hizmet cirosu · KDV dahil/);assert.match(a.printedReports.at(-1).body,/₺6\.000,00/);assert.match(a.printedReports.at(-1).body,/Katalog ürün satışları · 0 hesaplandı · 1 inceleme/);
});

test('tamamlanan iş emri dönem raporuna gerçek tamamlanma tarihiyle girer; eski kayıtta yalnız kabul tarihi kullanılır',()=>{
  const a=app(),db=a.getDb();db.customers=[{id:'workorder-date-customer',name:'Sentetik servis carisi'}];db.workOrders=[{id:'completed-after-period',number:'SYN-DATE-1',customerId:'workorder-date-customer',date:'2026-12-20',completedAt:'2027-01-05T10:00:00.000Z',stage:'completed',lines:[],laborPrice:120,laborCost:0,laborVatRate:20},{id:'legacy-workorder',number:'SYN-DATE-2',customerId:'workorder-date-customer',date:'2026-12-22',stage:'completed',lines:[],laborPrice:240,laborCost:0,laborVatRate:20}];
  assert.equal(a.financeOverviewTotals({from:'2026-12-01',to:'2026-12-31'}).income.workOrders,240,'eski kayıtta bilinen kabul tarihi korunur');
  assert.equal(a.financeOverviewTotals({from:'2027-01-01',to:'2027-01-31'}).income.workOrders,120,'yeni kayıtta varsa gerçek completedAt kullanılır');
});

test('rapor dönemi 31 Aralık ve 1 Ocak sınırında satış, iade, hizmet, iş emri ve ödemeleri ayrı tutar',()=>{
  const a=app(),db=a.getDb();db.customers=[{id:'boundary-customer',name:'Sentetik sınır carisi'}];db.suppliers=[{id:'boundary-supplier',name:'Sentetik tedarikçi'}];
  db.items=[{id:'boundary-dec-item',costPrice:600,purchaseVatRate:0},{id:'boundary-jan-item',costPrice:1200,purchaseVatRate:0}];
  db.sales=[{id:'boundary-dec-sale',itemId:'boundary-dec-item',customerId:'boundary-customer',date:'2026-12-31',price:1200,vatRate:20,costSnapshot:600,purchaseVatRateSnapshot:0,weightedAverageCostSnapshot:500},{id:'boundary-jan-sale',itemId:'boundary-jan-item',customerId:'boundary-customer',date:'2027-01-01',price:2400,vatRate:20,costSnapshot:1200,purchaseVatRateSnapshot:0,weightedAverageCostSnapshot:1000}];
  db.returns=[{id:'boundary-jan-return',saleId:'boundary-dec-sale',customerId:'boundary-customer',date:'2027-01-01',amount:1200}];
  db.services=[{id:'boundary-dec-service',customerId:'boundary-customer',date:'2026-12-31',stage:'completed',billingMode:'on_completion',roadFee:120,serviceFee:0,revenueVatRate:20,fuelCost:0,otherCost:0,fuelVatRate:0,otherVatRate:0},{id:'boundary-jan-service',customerId:'boundary-customer',date:'2027-01-01',stage:'completed',billingMode:'on_completion',roadFee:240,serviceFee:0,revenueVatRate:20,fuelCost:0,otherCost:0,fuelVatRate:0,otherVatRate:0}];
  db.workOrders=[{id:'boundary-dec-order',customerId:'boundary-customer',date:'2026-12-30',completedAt:'2026-12-31T23:59:59.000Z',stage:'completed',lines:[],laborPrice:120,laborCost:0,laborVatRate:20},{id:'boundary-jan-order',customerId:'boundary-customer',date:'2026-12-31',completedAt:'2027-01-01T00:00:00.000Z',stage:'completed',lines:[],laborPrice:240,laborCost:0,laborVatRate:20}];
  db.payments=[{id:'boundary-dec-collection',customerId:'boundary-customer',date:'2026-12-31',type:'collection',method:'card',amount:600},{id:'boundary-jan-refund',customerId:'boundary-customer',date:'2027-01-01',type:'refund',method:'card',amount:100}];
  db.purchaseInvoices=[{id:'boundary-dec-invoice',supplierId:'boundary-supplier',date:'2026-12-31',payment:'paid',totals:{total:10000}},{id:'boundary-jan-invoice',supplierId:'boundary-supplier',date:'2027-01-01',payment:'credit',totals:{total:20000}}];
  db.supplierPayments=[{id:'boundary-dec-payment',supplierId:'boundary-supplier',date:'2026-12-31',amount:50},{id:'boundary-jan-payment',supplierId:'boundary-supplier',date:'2027-01-01',amount:75}];
  const dec={from:'2026-12-01',to:'2026-12-31'},jan={from:'2027-01-01',to:'2027-01-31'};
  assert.deepEqual({battery:a.financeIncomeTotals(dec).battery,onsite:a.financeIncomeTotals(dec).service,orders:a.financeIncomeTotals(dec).workOrders,receipts:a.paymentMethodTotals(dec).find(x=>x.key==='card').collections,refunds:a.paymentMethodTotals(dec).find(x=>x.key==='card').refunds,invoice:a.financeSupplierReconciliation(dec).invoiceGross,paid:a.financeSupplierReconciliation(dec).paidInvoiceStatus,payments:a.financeSupplierReconciliation(dec).actualPayments},{battery:1200,onsite:120,orders:120,receipts:600,refunds:0,invoice:100,paid:100,payments:50});
  assert.deepEqual({battery:a.financeIncomeTotals(jan).battery,onsite:a.financeIncomeTotals(jan).service,orders:a.financeIncomeTotals(jan).workOrders,receipts:a.paymentMethodTotals(jan).find(x=>x.key==='card').collections,refunds:a.paymentMethodTotals(jan).find(x=>x.key==='card').refunds,invoice:a.financeSupplierReconciliation(jan).invoiceGross,open:a.financeSupplierReconciliation(jan).openInvoiceStatus,payments:a.financeSupplierReconciliation(jan).actualPayments},{battery:1200,onsite:240,orders:240,receipts:0,refunds:100,invoice:200,open:200,payments:75});
  assert.equal(a.netProfitReport(null,dec).returnRows.length,0);assert.equal(a.netProfitReport(null,jan).returnRows.length,1,'iade tarihine göre Ocak dönemine girer; özgün satış Aralıkta kalır');
});


test('V116: granular finance grants are opt-in, independent, and the sales collection role stays outside private ledgers', () => {
  const a=app(),admin=a.permissionsForRole('admin',{}),sales=a.permissionsForRole('sales',{}),legacy=a.permissionsForRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'sales.view':true,'sales.create':true,'customers.view':true,'reports.view':true});
  for(const key of ['cash.statement.view','cash.calendar.view','cash.transfer.view','cash.transfer.create','cash.transfer.undo','cash.funding.view','cash.funding.create','cash.funding.edit','cash.funding.undo','cash.partners.view','cash.partners.create','cash.partners.edit','cash.partners.undo','cash.companyCards.view','cash.companyCards.create','cash.companyCards.edit','cash.companyCards.undo','reports.revenue.view','reports.profit.view']){
    assert.equal(admin[key],true,`admin keeps full access: ${key}`);assert.equal(sales[key],false,`legacy sales defaults stay opted out: ${key}`);assert.equal(legacy[key],false,`legacy custom role stays opted out: ${key}`);
  }
  const editor=a.permissionEditorMarkup('custom',{__manualPermissions:true,'cash.view':true});
  for(const key of ['cash.statement.view','cash.calendar.view','cash.transfer.create','cash.transfer.undo','cash.funding.create','cash.funding.edit','cash.funding.undo','cash.partners.create','cash.partners.edit','cash.partners.undo','cash.companyCards.create','cash.companyCards.edit','cash.companyCards.undo','reports.revenue.view','reports.profit.view'])assert.match(editor,new RegExp(`data-feature-permission="${key.replaceAll('.','\\.')}"`));

  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true,'sales.view':true,'sales.create':true,'customers.view':true,'reports.view':true,'reports.revenue.view':true,'cash.statement.view':true});
  const db=a.getDb();db.cashAccounts=[{id:'account-syn',name:'Şirket hesabı · sentetik',kind:'Banka',openingBalance:1000,active:true}];db.cashMovements=[{id:'movement-private-syn',accountId:'account-syn',date:a.today(),direction:'in',amount:100,category:'Gizli not',sourceType:'private_test',sourceId:'private-ref-syn',note:'private note'}];db.companyCards=[{id:'card-private-syn',bank:'PrivateBank-syn',name:'PrivateCard-syn',active:true}];db.companyCardCharges=[{id:'charge-private-syn',cardId:'card-private-syn',reference:'private-card-ref-syn',status:'active',amount:100,installmentCount:1,installments:[{id:'installment-private-syn',number:1,amount:100,dueDate:a.today()}]}];db.partnerAccounts=[{id:'partner-private-syn',name:'PrivatePerson-syn',openingBalance:500}];db.partnerExpenses=[{id:'partner-expense-private-syn',partnerId:'partner-private-syn',date:a.today(),amount:500,lines:[{category:'Gizli',description:'private-description-syn',quantity:1,unitAmount:500,vatRate:0}]}];db.partnerPayments=[];
  assert.equal(a.canPerform('sales','create'),true,'existing customer collection permissions remain available');assert.equal(a.canViewFeature('cash.statement.view'),true);assert.equal(a.canViewFeature('cash.calendar.view'),false);assert.equal(a.canViewFeature('cash.partners.view'),false);assert.equal(a.canViewFeature('cash.companyCards.view'),false);
  assert.throws(()=>a.cashFlowData(),/ayrı görüntüleme yetkisi/);assert.throws(()=>a.registerCompanyCard({name:'Denied',bank:'Denied'}),/ayrı yetkiniz/);assert.throws(()=>a.recordCashTransfer({}),/ayrı yetkiniz/);assert.equal(a.companyCardPanelMarkup(false),'');
  const cash=a.cashView();assert.doesNotMatch(cash,/PrivatePerson-syn|PrivateCard-syn|private-card-ref-syn|private-description-syn/);
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'sales.view':true,'sales.create':true,'customers.view':true,'reports.view':true,'reports.revenue.view':true,'cash.calendar.view':true});
  assert.throws(()=>a.cashStatementData(),/ayrı görüntüleme yetkisi/);assert.equal(a.canViewFeature('cash.calendar.view'),true);assert.equal(a.canViewFeature('cash.statement.view'),false);assert.equal(a.canViewFeature('reports.revenue.view'),true);assert.equal(a.canViewFeature('reports.profit.view'),false);
  const overview=a.financeOverviewMarkup({});assert.match(overview,/Satış \+ hizmet cirosu/);assert.doesNotMatch(overview,/Akü kârı|Hesaplanabilen toplam fark/);
  assert.equal(a.canViewFeature('cash.partners.view'),false);assert.equal(a.canViewFeature('cash.companyCards.view'),false);
  a.setRole('custom',{__manualPermissions:true,'reports.view':true,'reports.revenue.view':true,'reports.profit.view':true});
  const summaryOnly=a.reportsView();assert.match(summaryOnly,/Dönem finans özeti/);assert.doesNotMatch(summaryOnly,/Alış ve tedarikçi ödemeleri|Müşteri tahsilat ve iadeleri|Kart \/ fatura \/ referans/,'report grants alone must not open the full detail report without its source-page permissions');
});

function departmentLedgerFixture() {
  const a=app();a.setRole('admin');const db=a.getDb();
  db.suppliers=[{id:'supplier-inter-syn',name:'Tedarikçi · sentetik'}];
  db.customers=[{id:'customer-inter-syn',name:'Müşteri · sentetik'}];
  db.purchaseInvoices=[
    {id:'invoice-inter-5000-syn',invoiceNo:'SYN-DKE-5004',supplierId:'supplier-inter-syn',payment:'paid',totals:{total:92327},priceDifferences:[]},
    {id:'invoice-inter-other-syn',invoiceNo:'SYN-OTHER-5000',supplierId:'supplier-inter-syn',payment:'paid',totals:{total:5000},priceDifferences:[]}
  ];
  db.payments=[
    {id:'receipt-zeki-14500-syn',customerId:'customer-inter-syn',type:'collection',date:'2026-12-29',amount:14500,method:'Kart'},
    {id:'receipt-zeki-5500-syn',customerId:'customer-inter-syn',type:'collection',date:'2026-12-29',amount:5500,method:'Kart'},
    {id:'receipt-zeki-40000-syn',customerId:'customer-inter-syn',type:'collection',date:'2026-12-29',amount:40000,method:'Kart'}
  ];
  db.partnerAccounts=[{id:'partner-eray-syn',name:'Personel · sentetik',openingBalance:8550}];
  db.purchaseInvoiceFunding=[
    ...db.payments.map((payment,index)=>({id:`fund-customer-${index+1}-syn`,invoiceId:'invoice-inter-5000-syn',supplierId:'supplier-inter-syn',sourceType:'customer_payment',amountCents:Math.round(payment.amount*100),amount:payment.amount,date:payment.date,status:'active',linkedPaymentId:payment.id,customerId:payment.customerId})),
    {id:'fund-eray-27327-syn',invoiceId:'invoice-inter-5000-syn',supplierId:'supplier-inter-syn',sourceType:'personal_funding',partnerId:'partner-eray-syn',sourceReference:'SYN-ERAY-27327',amountCents:2732700,amount:27327,date:'2026-12-24',status:'active'},
    {id:'fund-detailing-5000-syn',invoiceId:'invoice-inter-5000-syn',supplierId:'supplier-inter-syn',sourceType:'department_pending',department:'Detailing',sourceReference:'SYN-65K-CHARGE-REFERENCE-PENDING',classificationStatus:'pending',amountCents:500000,amount:5000,date:null,status:'active'},
    {id:'fund-detailing-other-5000-syn',invoiceId:'invoice-inter-other-syn',supplierId:'supplier-inter-syn',sourceType:'department_pending',department:'Detailing',sourceReference:'SYN-OTHER-DETAILING-PENDING',classificationStatus:'pending',amountCents:500000,amount:5000,date:null,status:'active'}
  ];
  db.cashAccounts=[{id:'bank-eray-syn',name:'Şirket hesabı A · sentetik',kind:'Banka',openingBalance:10000,active:true},{id:'bank-huseyin-syn',name:'Şirket hesabı B · sentetik',kind:'Banka',openingBalance:10000,active:true}];db.cashMovements=[];db.supplierPayments=[];db.expenses=[];db.fixedAssets=[];db.partnerExpenses=[];db.partnerPayments=[];
  const transfer=a.recordCashTransfer({fromAccountId:'bank-eray-syn',toAccountId:'bank-huseyin-syn',date:a.today(),amount:'3000.00',reference:'SYN-TRANSFER-3000',requestKey:'SYN-TRANSFER-30-ONCE',note:'Daha önce kaydedilmiş sentetik devir'}).transfer;
  const baseline={receipts:structuredClone(db.payments),personalFunding:structuredClone(db.purchaseInvoiceFunding.find(row=>row.id==='fund-eray-27327-syn')),invoiceSummary:structuredClone(a.invoiceFundingSummary('invoice-inter-5000-syn')),cashMovements:structuredClone(db.cashMovements),cashBalances:db.cashAccounts.map(row=>a.cashAccountBalance(row.id)),income:JSON.stringify(a.financeIncomeTotals()),profit:JSON.stringify(a.netProfitReport())};
  return {a,db,transfer,baseline};
}

test('V129: iç cari 5.000 TL bilinmeyen tarihi ve 65.000 TL ödeme/27.327 TL kişisel finansmanı mükerrer yazmadan izler',()=>{
  const {a,db,transfer,baseline}=departmentLedgerFixture(),fields={fromDepartment:'Akü',toDepartment:'Detailing',amount:'5000.00',transactionDate:'',sourceReference:'SYN-DKE-5004-DETAILING',invoiceId:'invoice-inter-5000-syn',requestKey:'SYN-DETAILING-5000-ONCE',note:'Kaynağın iç bölüm payı · sentetik'},created=DepartmentLedgerCore.create(db,fields,{id:'dept-ledger-5000-syn',actor:'admin-syn',at:'2027-01-03T10:11:12.000Z'});
  assert.equal(created.duplicate,false);assert.equal(created.entry.transactionDate,null);assert.equal(created.entry.recordedAt,'2027-01-03T10:11:12.000Z');assert.equal(DepartmentLedgerCore.remainingCents(created.entry),500000);
  const retried=DepartmentLedgerCore.create(db,fields,{id:'ignored-second-id',actor:'admin-syn',at:'2027-01-03T10:12:00.000Z'});assert.equal(retried.duplicate,true);assert.equal(retried.entry.id,'dept-ledger-5000-syn');assert.equal(db.departmentLedgerEntries.length,1);
  assert.throws(()=>DepartmentLedgerCore.create(db,{...fields,sourceReference:'SYN-DKE-5004-DETAILING',requestKey:'SYN-DETAILING-DUP-REF'}, {id:'duplicate-ref-syn'}),/aynı fatura ve kaynak referansı/i);assert.throws(()=>DepartmentLedgerCore.create(db,{...fields,fundingId:'fund-detailing-5000-syn',requestKey:'SYN-INITIAL-FUNDING-LINK'}, {id:'dept-ledger-initial-link-syn'}),/sonradan ayrı yetkiyle bağlanmalı/i);
  const cashCountBefore=db.cashMovements.length;
  const offset=DepartmentLedgerCore.settle(db,created.entry.id,{kind:'offset',amount:'2000.00',transactionDate:'',sourceReference:'SYN-INTERNAL-OFFSET-2000',requestKey:'SYN-OFFSET-2000-ONCE',note:'Yalnız iç mahsup'},{id:'dept-offset-2000-syn',actor:'admin-syn',at:'2027-01-03T10:30:00.000Z'});assert.equal(offset.duplicate,false);assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),300000);assert.equal(db.cashMovements.length,cashCountBefore,'internal offset has no cash movement');
  const sourceProof=db.purchaseInvoiceFunding.find(row=>row.id==='fund-detailing-5000-syn');sourceProof.sourceReference='SYN-65K-CHARGE-DOCUMENT-REF';const fundingRowsBeforeLink=structuredClone(db.purchaseInvoiceFunding),invoiceSummaryBeforeLink=JSON.stringify(a.invoiceFundingSummary('invoice-inter-5000-syn'));
  const linked=DepartmentLedgerCore.linkFunding(db,'dept-ledger-5000-syn','fund-detailing-5000-syn',{actor:'admin-syn',at:'2027-01-03T10:15:00.000Z'});assert.equal(linked.duplicate,false);assert.equal(linked.entry.fundingId,'fund-detailing-5000-syn');assert.equal(DepartmentLedgerCore.remainingCents(linked.entry),300000,'later evidence attaches to the existing 3,000 TL balance without reopening the settled 2,000 TL');
  assert.equal(db.purchaseInvoiceFunding.find(row=>row.id==='fund-detailing-5000-syn').sourceReference,'SYN-65K-CHARGE-DOCUMENT-REF','later 65,000 TL source evidence stays on the same 5,000 TL pending row');assert.equal(db.purchaseInvoiceFunding.length,fundingRowsBeforeLink.length);assert.equal(db.purchaseInvoiceFunding.find(row=>row.id==='fund-detailing-5000-syn').amountCents,500000);assert.equal(db.purchaseInvoiceFunding.find(row=>row.id==='fund-detailing-5000-syn').date,null,'proof arrival does not invent the actual transaction date');
  assert.deepEqual(db.purchaseInvoiceFunding,fundingRowsBeforeLink,'linking evidence does not create or mutate an invoice-funding/payment row');
  const afterFunding=JSON.stringify(a.invoiceFundingSummary('invoice-inter-5000-syn'));assert.equal(afterFunding,invoiceSummaryBeforeLink,'linking existing department_pending is evidence only and cannot add invoice funding twice');
  assert.equal(DepartmentLedgerCore.linkFunding(db,'dept-ledger-5000-syn','fund-detailing-5000-syn',{actor:'admin-syn'}).duplicate,true,'same proof retry is idempotent');
  const separate=DepartmentLedgerCore.create(db,{fromDepartment:'Akü',toDepartment:'Detailing',amount:'5000.00',transactionDate:'',sourceReference:'SYN-OTHER-5000-REF',invoiceId:'invoice-inter-other-syn',requestKey:'SYN-OTHER-5000-ONCE'},{id:'dept-ledger-other-5000-syn',actor:'admin-syn',at:'2027-01-03T10:20:00.000Z'});assert.equal(separate.entry.id,'dept-ledger-other-5000-syn');assert.notEqual(separate.entry.id,created.entry.id,'equal amounts from separate source references stay distinct');
  const duplicateTarget=DepartmentLedgerCore.create(db,{fromDepartment:'Akü',toDepartment:'Detailing',amount:'5000.00',transactionDate:'',sourceReference:'SYN-DKE-5004-SECOND-REF',invoiceId:'invoice-inter-5000-syn',requestKey:'SYN-DKE-5004-SECOND-ENTRY'},{id:'dept-ledger-second-syn',actor:'admin-syn'});assert.throws(()=>DepartmentLedgerCore.linkFunding(db,duplicateTarget.entry.id,'fund-detailing-5000-syn'),/başka bir aktif iç cari kaydına zaten bağlanmış/i,'a proof ID cannot attach to a second matching ledger entry');
  const otherProof=DepartmentLedgerCore.linkFunding(db,separate.entry.id,'fund-detailing-other-5000-syn',{actor:'admin-syn'});assert.equal(otherProof.duplicate,false,'same amount is allowed with a distinct matching invoice/source ID');assert.equal(otherProof.entry.fundingId,'fund-detailing-other-5000-syn');
  const transferCount=db.cashMovements.length,transferBefore=CashTransferCore.list(db).find(row=>row.id===transfer.id);assert.equal(transferBefore.amountCents,300000);
  const cashSettlementFields={kind:'cash_transfer',amount:'3000.00',transactionDate:a.today(),cashTransferId:transfer.id,sourceReference:'SYN-TRANSFER-3000',requestKey:'SYN-LINK-TRANSFER-3000',note:'Mevcut transfer · yeni kasa hareketi yok'};
  const cleared=DepartmentLedgerCore.settle(db,created.entry.id,cashSettlementFields,{id:'dept-transfer-link-3000-syn',actor:'admin-syn',at:'2027-01-03T10:35:00.000Z'});assert.equal(cleared.duplicate,false);assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),0);assert.equal(db.cashMovements.length,transferCount,'linking existing transfer creates no second movement');
  const duplicate=DepartmentLedgerCore.settle(db,created.entry.id,cashSettlementFields,{id:'ignored-transfer-link-id',actor:'admin-syn',at:'2027-01-03T10:36:00.000Z'});assert.equal(duplicate.duplicate,true);assert.equal(db.cashMovements.length,transferCount);
  assert.throws(()=>DepartmentLedgerCore.settle(db,separate.entry.id,{...cashSettlementFields,amount:'0.01',requestKey:'SYN-SECOND-TRANSFER-LINK'}, {id:'second-transfer-link-syn'}),/henüz eşleştirilmemiş tutar/);
  assert.throws(()=>a.reverseCashTransfer(transfer.id,{date:a.today(),reason:'Önce mahsup ters alınmalı',requestKey:'SYN-TRANSFER-UNDO-BLOCKED'}),/Önce mahsup bağlantısını geri alın/);
  const reversal=DepartmentLedgerCore.reverseSettlement(db,created.entry.id,'dept-transfer-link-3000-syn','Sentetik bağlantı düzeltmesi',{actor:'admin-syn',at:'2027-01-03T11:00:00.000Z'});assert.equal(reversal.status,'reversed');assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),300000);assert.equal(db.cashMovements.length,transferCount,'reversing a ledger link does not reverse or duplicate cash movements');
  DepartmentLedgerCore.validateState(db);a.reverseCashTransfer(transfer.id,{date:a.today(),reason:'Sentetik transfer ters kaydı',requestKey:'SYN-TRANSFER-UNDO-ONCE'});DepartmentLedgerCore.validateState(db);assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),300000);assert.equal(CashTransferCore.list(db).find(row=>row.id===transfer.id).status,'reversed');
  const balanceBeforeUnlink=DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),invoiceBeforeUnlink=JSON.stringify(a.invoiceFundingSummary('invoice-inter-5000-syn'));DepartmentLedgerCore.unlinkFunding(db,'dept-ledger-5000-syn','fund-detailing-5000-syn',{actor:'admin-syn'});assert.equal(DepartmentLedgerCore.rows(db)[0].fundingId,null);assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),balanceBeforeUnlink,'removing evidence cannot reopen or change the ledger balance');assert.equal(JSON.stringify(a.invoiceFundingSummary('invoice-inter-5000-syn')),invoiceBeforeUnlink,'unlink only changes the cross-reference, not the existing funding amount');assert.throws(()=>DepartmentLedgerCore.unlinkFunding(db,'dept-ledger-5000-syn','fund-detailing-5000-syn'),/bağlı aktif fatura kanıtı bulunamadı/i);
  assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(db)[0]),300000,'reversing the linked transfer reopens only the 3,000 TL balance; proof detach does not alter it');assert.deepEqual(DepartmentLedgerCore.summary(db).find(row=>row.fromDepartment==='Akü'&&row.toDepartment==='Detailing'),{fromDepartment:'Akü',toDepartment:'Detailing',receivableCents:1500000,openCents:1300000,settledCents:200000,count:3},'separate same-sized source remains separate and internal offset is the only active settlement');
  assert.deepEqual(db.payments,baseline.receipts,'three existing Zeki receipt fixtures remain byte-for-byte unchanged');assert.deepEqual(db.purchaseInvoiceFunding.find(row=>row.id==='fund-eray-27327-syn'),baseline.personalFunding,'Eray 27,327 TL source remains unchanged');
  assert.equal(db.purchaseInvoiceFunding.filter(row=>row.sourceType==='customer_payment').reduce((sum,row)=>sum+row.amountCents,0),6000000);assert.equal(db.purchaseInvoiceFunding.find(row=>row.sourceType==='department_pending').amountCents,500000);assert.equal(db.purchaseInvoiceFunding.find(row=>row.sourceType==='personal_funding').amountCents,2732700);
  assert.equal(db.supplierPayments.length,0);assert.equal(db.partnerExpenses.length,0);assert.equal(db.partnerPayments.length,0);assert.equal(db.expenses.length,0);assert.equal(db.fixedAssets.length,0);assert.equal(JSON.stringify(a.financeIncomeTotals()),baseline.income);assert.equal(JSON.stringify(a.netProfitReport()),baseline.profit);
});

test('V129: bölüm içi cari ayrı yetkiyle görünür; eski personel varsayılanı kapalı ve doğrudan işlemler engellenir',()=>{
  const a=app(),admin=a.permissionsForRole('admin',{}),legacy=a.permissionsForRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true});
  for(const key of ['cash.departmentLedger.view','cash.departmentLedger.create','cash.departmentLedger.edit','cash.departmentLedger.undo']){assert.equal(admin[key],true);assert.equal(legacy[key],false);}
  const db=a.getDb();db.departmentLedgerEntries=[{id:'dept-hidden-syn',requestKey:'dept-hidden-request-syn',fingerprint:'syn',fromDepartment:'Akü',toDepartment:'Detailing',amountCents:500000,amount:5000,transactionDate:null,recordedAt:'2027-01-03T10:00:00.000Z',sourceReference:'SYN-PRIVATE-5000',note:'SYN-PRIVATE-NOTE',status:'active',settlements:[]}];
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true});assert.doesNotMatch(a.cashView(),/Bölümler arası cari|SYN-PRIVATE-5000|SYN-PRIVATE-NOTE/);assert.throws(()=>a.recordDepartmentLedgerEntry({}),/ayrı yetkiniz/);assert.throws(()=>a.settleDepartmentLedgerEntry('dept-hidden-syn',{}),/ayrı yetkiniz/);assert.throws(()=>a.linkDepartmentLedgerFunding('dept-hidden-syn','fund-syn'),/düzenleme yetkiniz/);assert.throws(()=>a.reverseDepartmentLedgerEntry('dept-hidden-syn','denied'),/yetkiniz/);
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true,'cash.departmentLedger.view':true});const viewOnly=a.departmentLedgerPanelMarkup();assert.match(viewOnly,/SYN-PRIVATE-5000/);assert.match(a.cashView(),/Açık bölüm borcu · ayrı takip/,'department ledger view works without the separate account statement permission');assert.doesNotMatch(viewOnly,/\+ İç cari kaydı|Mahsup ekle|geri al/);assert.throws(()=>a.recordDepartmentLedgerEntry({}),/ayrı yetkiniz/);assert.throws(()=>a.unlinkDepartmentLedgerFunding('dept-hidden-syn','fund-syn'),/düzenleme yetkiniz/);
  const editor=a.permissionEditorMarkup('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true});for(const key of ['cash.departmentLedger.view','cash.departmentLedger.create','cash.departmentLedger.edit','cash.departmentLedger.undo'])assert.match(editor,new RegExp(`data-feature-permission="${key.replaceAll('.','\\.')}`));
});


test('Bölüm içi ödeme görünümü yalnız izinliye açılır; rapor ve kasa açık borcu nakitten ayrı gösterir',()=>{
  const a=app(),db=a.getDb(),testDate=a.today();a.setRole('admin');db.cashAccounts=[{id:'dept-source-syn',name:'Akü gerçek takipli kasa · sentetik',kind:'Kasa',openingBalance:10000,active:true},{id:'dept-target-syn',name:'Detailing gerçek takipli banka · sentetik',kind:'Banka',openingBalance:1000,active:true}];db.cashMovements=[];db.departmentLedgerEntries=[];DepartmentLedgerCore.create(db,{fromDepartment:'Akü',toDepartment:'Detailing',amount:'5000.00',transactionDate:'',sourceReference:'SYN-DEPT-CASH-UI',requestKey:'SYN-DEPT-CASH-UI-ONCE'},{id:'dept-cash-ui-syn',actor:'admin-syn',at:`${testDate}T12:00:00.000Z`});a.save();
  assert.match(a.departmentLedgerCashSummaryMarkup(),/Akü → Detailing/);assert.match(a.departmentLedgerCashSummaryMarkup(),/₺5.000,00/);assert.match(a.departmentLedgerCashSummaryMarkup(),/gerçek kasa bakiyesine dahil değildir/);
  a.setReportPeriod(`${testDate.slice(0,7)}-01`,testDate);a.setReportSection('department-ledger');const report=a.reportsView();assert.match(report,/data-report-section-tab="department-ledger">Bölümler arası/);assert.match(report,/Açık iç cari ·/);assert.match(report,/Dönemde kasadan ödenen/);assert.match(report,/Dönemde mahsup edilen/);assert.match(report,/Fiilî tarih \/ kayıt zamanı/);assert.match(report,/Tarih bilinmiyor/);assert.match(report,/KDV toplamlarına dahil değildir/);
  assert.throws(()=>a.payDepartmentLedgerEntry('dept-cash-ui-syn',{fromAccountId:'dept-source-syn',toAccountId:'dept-target-syn',date:testDate,amount:'2000.00',reference:'SYN-DEPT-CASH-2K',requestKey:'SYN-DEPT-CASH-2K-ONCE'}),/hedef hesabın alacaklı bölümü gerçekten izlediğini doğrulayın/i);assert.equal(db.cashMovements.length,0,'uncertain department-to-account mapping cannot create a cash transfer');
  const paid=a.payDepartmentLedgerEntry('dept-cash-ui-syn',{fromAccountId:'dept-source-syn',toAccountId:'dept-target-syn',targetAccountConfirmed:'yes',date:testDate,amount:'2000.00',reference:'SYN-DEPT-CASH-2K',requestKey:'SYN-DEPT-CASH-2K-ONCE',note:'Sentetik kısmi ödeme'});assert.equal(paid.duplicate,false);assert.equal(DepartmentLedgerCore.remainingCents(DepartmentLedgerCore.rows(a.getDb())[0]),300000);assert.match(a.departmentLedgerCashSummaryMarkup(),/kasadan \/ mevcut devir ₺2\.000,00 · iç mahsup ₺0,00/);
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true,'cash.departmentLedger.view':true,'cash.departmentLedger.create':true});assert.doesNotMatch(a.departmentLedgerPanelMarkup(),/Kasadan öde ve borcu azalt/,'missing independent cash transfer permission hides cash-payment action');assert.throws(()=>a.payDepartmentLedgerEntry('dept-cash-ui-syn',{fromAccountId:'dept-source-syn',toAccountId:'dept-target-syn',date:testDate,amount:'3000.00',reference:'SYN-DENIED',requestKey:'SYN-DENIED-ONCE'}),/şirket devir oluşturma yetkileri gerekir/);assert.equal(a.selectReportSection('department-ledger'),true,'separate department ledger view permission still allows the isolated report');
  a.setRole('custom',{__manualPermissions:true,'cash.view':true,'cash.create':true,'cash.edit':true,'cash.undo':true});assert.equal(a.selectReportSection('department-ledger'),false);assert.doesNotMatch(a.cashView(),/SYN-DEPT-CASH-UI|Akü → Detailing/);assert.doesNotMatch(a.reportsView(),/data-report-section-tab="department-ledger"|SYN-DEPT-CASH-UI/);
});

test('Ocak bölüm cari raporu dönem başı devreden 5.000 TL ve 2.000 TL ödemeden sonra 3.000 TL açığı gösterir',()=>{
  const a=app(),db=a.getDb();a.setRole('admin');db.cashAccounts=[{id:'year-source-syn',name:'Akü şirket hesabı · sentetik',kind:'Kasa',openingBalance:10000,active:true},{id:'year-target-syn',name:'Detailing şirket hesabı · sentetik',kind:'Banka',openingBalance:0,active:true}];db.cashMovements=[];db.departmentLedgerEntries=[];
  const {entry}=DepartmentLedgerCore.create(db,{fromDepartment:'Akü',toDepartment:'Detailing',amount:'5000.00',transactionDate:'2026-12-31',sourceReference:'SYN-YEAR-CARRY-5K',requestKey:'SYN-YEAR-CARRY-5K-ONCE'},{id:'year-carry-5k-syn',actor:'admin-syn',at:'2026-12-31T20:00:00.000Z'});
  DepartmentLedgerCore.payAndSettle(db,entry.id,{fromAccountId:'year-source-syn',toAccountId:'year-target-syn',date:'2027-01-02',amount:'2000.00',reference:'SYN-YEAR-CARRY-PAY-2K',requestKey:'SYN-YEAR-CARRY-PAY-2K-ONCE'},{id:'year-carry-pay-2k-syn',actor:'admin-syn',at:'2027-01-02T12:00:00.000Z',today:'2027-01-02'});
  a.setReportPeriod('2027-01-01','2027-01-31');a.setReportSection('department-ledger');const report=a.reportsView();
  assert.match(report,/Dönem başında devreden iç borç/);assert.match(report,/Dönem başında devreden iç borç<\/div><div class="value">₺5\.000,00/);assert.match(report,/Dönemde kasadan ödenen<\/div><div class="value">₺2\.000,00/);assert.match(report,/Açık iç cari · 31\.01\.2027 itibarıyla<\/div><div class="value">₺3\.000,00/);
});
