const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../src/invoice-core.js');

function karat() {
  return [
    ['A7',1,12945.83,12945.83,21.15,2738.04,2041.56], ['A6',1,13629.17,13629.17,21.15,2882.57,2149.32],
    ['A5',1,15145.83,15145.83,21.15,3203.34,2388.50], ['N50',1,5662.50,5662.50,21.15,1197.62,892.98],
    ['C22',1,4412.50,4412.50,21.15,933.25,695.85], ['D24',4,4700,18800,25.90,4869.18,2786.16],
    ['E11',2,6000,12000,25.90,3107.99,1778.40], ['N60',3,6808.33,20425,21.15,4319.89,3221.02],
    ['N70',3,7854.17,23562.50,21.15,4983.47,3715.81], ['N70',3,7854.17,23562.50,100,23562.50,0]
  ].map(([modelId, quantity, unitPrice, gross, discountRate, discount, vat], index) => ({ modelId, quantity, unitPrice, gross, discountRate, discount, vatRate:20, vat, serials:Array.from({length:quantity},(_,n)=>`TEST-${index}-${n}`) }));
}
function setup() {const lines=karat();return {data:{supplierId:'s',invoiceNo:'F-1',date:'2026-12-19',payment:'paid',allocate:true,lines,expected:{gross:150145.83,discount:51797.85,net:98347.98,vat:19669.60,total:118017.58}},state:{suppliers:[{id:'s',name:'KARAT'}],models:[...new Set(lines.map(l=>l.modelId))].map(id=>({id})),items:[],purchaseInvoices:[]}};}
test('KARAT örneğinde satır ve fatura toplamları kuruşlarıyla eşleşir',()=>{
  const {data,state}=setup(), result=invoice.prepare(data,state);assert.deepEqual(result.totals,{gross:15014583,discount:5179785,net:9834798,vat:1966960,total:11801758});
  const units=result.allocated.filter(x=>x.modelId==='N70');assert.equal(units.length,6);assert.equal(units.filter(x=>x.free).length,3);assert.equal(units.filter(x=>x.free).reduce((s,x)=>s+x.net+x.vat,0),0);assert.equal(units.reduce((s,x)=>s+x.net,0),1857903);assert.equal(units.reduce((s,x)=>s+x.managementNet,0),1857903);assert.deepEqual([...new Set(units.map(x=>x.managementNet))],[309650.5]);
});
test('seri tekrarı, fatura tekrarı ve yanlış toplam işlenmez',()=>{
  let {data,state}=setup();data.expected.total++;assert.throws(()=>invoice.prepare(data,state),/toplamları/);
  ({data,state}=setup());state.items=[{supplierId:'s',purchaseInvoice:'f-1',serial:'X'}];assert.throws(()=>invoice.prepare(data,state),/önce/);
  ({data,state}=setup());data.lines[1].serials=[data.lines[0].serials[0]];assert.throws(()=>invoice.prepare(data,state),/seri numarası/);
  ({data,state}=setup());data.lines.at(-1).discount=0;assert.throws(()=>invoice.prepare(data,state),/iskonto/);
});

function priceDifferenceSetup() {
  const lines=[
    {modelId:'D24',quantity:10,net:3670000,vat:734000,serials:Array.from({length:10},(_,i)=>`D24-${i}`),discountRate:20},
    {modelId:'E11',quantity:4,net:1960000,vat:392000,serials:Array.from({length:4},(_,i)=>`E11-P-${i}`),discountRate:20},
    {modelId:'E11',quantity:3,net:0,vat:0,serials:Array.from({length:3},(_,i)=>`E11-F-${i}`),discountRate:100},
    {modelId:'N70',quantity:2,net:1400000,vat:280000,serials:Array.from({length:2},(_,i)=>`N70-${i}`),discountRate:20},
    {modelId:'A5',quantity:1,net:1068901,vat:213780,serials:['A5-0'],discountRate:20}
  ];
  const invoice={id:'purchase-1',supplierId:'karat',invoiceNo:'DKE2026000005004',date:'2026-12-24',totals:{gross:11985416,discount:3886515,net:8098901,vat:1619780,total:9718681},itemIds:lines.flatMap(line=>line.serials.map(serial=>`id-${serial}`)),lines};
  const items=lines.flatMap(line=>line.serials.map((serial,index)=>({id:`id-${serial}`,serial,modelId:line.modelId,purchaseInvoiceId:invoice.id,status:'stock',supplierId:'karat',freeOfCharge:line.discountRate===100,costPrice:line.quantity?line.net/line.quantity/100*1.2:0,invoiceCostNet:line.quantity?line.net/line.quantity/100:0,weightedAverageCostNet:line.quantity?line.net/line.quantity/100:0,purchaseVatRate:20})));
  return {invoice,items,state:{suppliers:[{id:'karat',name:'Karat Güç Sistemleri'}],purchaseInvoices:[invoice],items}};
}
test('fiyat farkı örneği tam kuruşta maliyet ve KDV alacağını ayrı hesaplar',()=>{
  const {state,invoice}=priceDifferenceSetup(),result=invoiceCore().preparePriceDifference({invoiceId:invoice.id,invoiceNo:'REH2026000000023',date:'2026-12-25',netAmount:'4049.84',vatRate:'20'},state);
  assert.equal(result.netCents,404984);assert.equal(result.vatCents,80997);assert.equal(result.totalCents,485981);
  assert.equal(invoice.totals.net-result.netCents,7693917);
  assert.equal(result.lineAllocations.reduce((sum,row)=>sum+Math.round(row.netReduction*100),0),404984);
  assert.equal(result.modelAllocations.reduce((sum,row)=>sum+Math.round(row.netReduction*100),0),404984);
  assert.equal(result.modelAllocations.find(row=>row.modelId==='E11').quantity,7);
  assert.equal(result.itemChanges.filter(row=>row.modelId==='E11').length,7);
});
test('kaydedilmiş alış faturasındaki satır seri metinleri fiyat farkına bağlanır',()=>{
  const {state,invoice}=priceDifferenceSetup();
  invoice.lines.forEach(line=>{line.serials=line.serials.join('\n');});
  const result=invoiceCore().preparePriceDifference({invoiceId:invoice.id,invoiceNo:'REH2026000000023',date:'2026-12-24',netAmount:'4049.84',vatRate:'20'},state);
  assert.equal(result.itemChanges.length,20);
  assert.equal(result.totalCents,485981);
});
test('fiyat farkı başka tedarikçi faturasıyla bağlanamaz, tekrarlanamaz veya maliyeti aşamaz',()=>{
  const {state,invoice}=priceDifferenceSetup(),base={invoiceId:invoice.id,invoiceNo:'REH2026000000023',date:'2026-12-25',netAmount:'4049.84',vatRate:'20'};
  assert.throws(()=>invoiceCore().preparePriceDifference({...base,supplierId:'other'},state),/aynı tedarikçiye/);
  invoice.priceDifferences=[{supplierId:'karat',invoiceNo:base.invoiceNo,netAmount:1,status:'active'}];assert.throws(()=>invoiceCore().preparePriceDifference(base,state),/daha önce/);
  invoice.priceDifferences=[];assert.throws(()=>invoiceCore().preparePriceDifference({...base,netAmount:'80989.02'},state),/aşamaz/);
});
test('birikimli fiyat farkı tutarlarını kuruşla karşılaştırır ve geri alınanı saymaz',()=>{
  const invoice={id:'small-invoice',supplierId:'s',invoiceNo:'SMALL-1',totals:{net:10000},itemIds:['item-1'],lines:[{modelId:'m',quantity:1,net:10000,serials:['SERIAL-1']}]};
  const prior={id:'old-difference',netAmount:60,status:'active',settlementMode:'supplier_credit',netCents:6000};
  invoice.priceDifferences=[prior];const state={purchaseInvoices:[invoice],items:[{id:'item-1',serial:'SERIAL-1',modelId:'m',purchaseInvoiceId:invoice.id}]};
  const accepted=invoiceCore().preparePriceDifference({invoiceId:invoice.id,invoiceNo:'SMALL-2',date:'2026-12-25',netAmount:'40.00',vatRate:'0'},state);
  assert.equal(accepted.netCents,4000);assert.deepEqual(prior,{id:'old-difference',netAmount:60,status:'active',settlementMode:'supplier_credit',netCents:6000});
  assert.throws(()=>invoiceCore().preparePriceDifference({invoiceId:invoice.id,invoiceNo:'SMALL-3',date:'2026-12-26',netAmount:'40.01',vatRate:'0'},state),/kalan KDV hariç alış maliyetini aşamaz/);
  invoice.priceDifferences=[{id:'reversed-difference',netAmount:95,status:'reversed'}];
  const afterReversal=invoiceCore().preparePriceDifference({invoiceId:invoice.id,invoiceNo:'SMALL-4',date:'2026-12-27',netAmount:'100.00',vatRate:'0'},state);
  assert.equal(afterReversal.netCents,10000);
});
test('model maliyetleri ekranda yuvarlanırken son model toplamı faturanın kuruşuna dengelenir',()=>{
  const result=invoice.balanceRoundedModelTotals([{modelId:'D24',quantity:10,unitCost:3482.69},{modelId:'E11',quantity:7,unitCost:2540.56},{modelId:'N70',quantity:2,unitCost:6192.98},{modelId:'A5',quantity:1,unitCost:11942.43}],7693917);
  assert.equal(result.reduce((sum,row)=>sum+row.displayTotalCents,0),7693917);assert.equal(result.at(-1).balanceCents,-4);assert.equal(result.at(-1).displayTotalCents,1194239);
});

function invoiceCore() { return invoice; }
test('faturadan okunan satırlar kullanıcı doğrulaması için taslağa çıkarılır',()=>{
  const blocks=[{page:0,x:0.1,y:0.8,text:'A7 Varta 12V70Ah AGM 1 Adet 12.945,83 TL %21,15 2.738,04 TL %20,00 2.041,56 TL 12.945,83 TL'},{page:0,x:0.1,y:0.7,text:'N70 Varta 12V70Ah EFB 3 Adet 7.854,17 TL %100,00 23.562,50 TL %20,00 0,00 TL 23.562,50 TL'},{page:0,x:0.1,y:0.3,text:'Mal Hizmet Toplam Tutarı 150.145,83 TL'},{page:0,x:0.1,y:0.25,text:'Ödenecek Tutar 118.017,58 TL'}];
  const draft=invoice.parseOCR(blocks,[{id:'a',code:'A7'},{id:'n',code:'N70'}]);assert.equal(draft.lines.length,2);assert.equal(draft.lines[1].discountRate,100);assert.equal(draft.lines[1].gross,23562.50);assert.equal(draft.expected.gross,150145.83);assert.equal(draft.expected.total,118017.58);assert.equal(draft.lines[0].serials.length,0);
});

test('PDF satırlarında yukarı ve aşağı yazılan iskonto hücreleri doğru ürüne bağlanır',()=>{
  const blocks=[],rows=karat();for(const [i,r] of rows.entries()){
    const y=0.8-i*0.022,parts=[[0.1,0,`${r.modelId} Varta 12V70Ah`],[0.3,0,`${r.quantity} Adet`],[0.4,0,`${r.unitPrice.toLocaleString('tr-TR',{minimumFractionDigits:2})} TL`],[0.5,-0.004,`%${r.discountRate.toLocaleString('tr-TR',{minimumFractionDigits:2})}`],[0.6,0.005,`${r.discount.toLocaleString('tr-TR',{minimumFractionDigits:2})} TL`],[0.7,0,'%20,00'],[0.8,0,`${r.vat.toLocaleString('tr-TR',{minimumFractionDigits:2})} TL`],[0.9,0,`${r.gross.toLocaleString('tr-TR',{minimumFractionDigits:2})} TL`]];
    for(const [x,offset,text] of parts)blocks.push({page:0,x,y:y+offset,height:0.0084,text});
  }
  const models=[...new Set(rows.map(r=>r.modelId))].map(code=>({id:code,code})),result=invoice.parseOCR(blocks,models);assert.equal(result.lines.length,10);assert.deepEqual(invoice.calculate(result.lines).totals,{gross:15014583,discount:5179785,net:9834798,vat:1966960,total:11801758});assert.equal(result.lines[9].discountRate,100);assert.equal(result.lines[9].vat,0);
});

test('fotoğraftaki belirsiz veya satır hesabıyla uyuşmayan alanlar boş kalır',()=>{
  const models=[{id:'A5',code:'A5',brand:'VARTA',capacity:'95Ah',technology:'AGM'}],cell=(text,confidence=90)=>({text,confidence});
  const photos=[{label:'AS Varta 12V95Ah AGM',cells:{quantity:cell('1 Adet'),unitPrice:cell('15.145,83 TL'),gross:cell('12.045,83',60),discountRate:cell('%21,15'),discount:cell('3.203,34',55),vatRate:cell('%20,00'),vat:cell('2.388,50 TL')}}];
  const d=invoice.parseOCR([],models,photos).lines[0];assert.equal(d.modelId,'A5');assert.equal(d.unitPrice,15145.83);assert.equal(d.gross,'');assert.equal(d.discount,'');assert.equal(d.vat,2388.5);
  photos[0].cells.gross=cell('14.000,00');const changed=invoice.parseOCR([],models,photos).lines[0];assert.equal(changed.gross,'');
});

test('tedarikçi düzeni, henüz model kartı yokken ürünleri ve bedelsiz satırı taslak yapar',()=>{
  const blocks=[];
  for(const [index,rate,discount,vat] of [[0,'21,15','4.983,47','3.715,81'],[1,'100,00','23.562,50','0,00']]){
    const y=.7-index*.03;
    for(const [x,dy,text] of [[.1,0,'AVA21711711ESH000'],[.2,0,'N70 Varta 12V70Ah EFB'],[.4,0,'3 Adet'],[.45,0,'7.854,17 TL'],[.5,-.004,`%${rate}`],[.6,.005,discount],[.7,0,'%20,00'],[.8,0,vat],[.9,0,'23.562,50 TL']])blocks.push({x,y:y+dy,text,height:.008});
  }
  const draft=invoice.parseOCR(blocks,[],[],{layout:'karat',defaultBrand:'VARTA'});
  assert.equal(draft.lines.length,2);assert.equal(draft.lines[0].modelId,'');assert.equal(draft.lines[0].supplierProductCode,'AVA21711711ESH000');assert.equal(draft.lines[1].discountRate,100);
  assert.deepEqual(invoice.productDraft(draft.lines[0].ocrLabel,'VARTA'),{brand:'VARTA',code:'N70',name:'N70 Varta 12V70Ah EFB',capacity:'70Ah',voltage:'12',technology:'EFB'});
  const models=[{id:'correct',brand:'VARTA',code:'N70'},{id:'other',brand:'Başka',code:'N70'}];
  const mapped=invoice.parseOCR(blocks,models,[],{layout:'karat',productMappings:{AVA21711711ESH000:'correct'}});
  assert.deepEqual(mapped.lines.map(x=>x.modelId),['correct','correct']);
  const otherSupplier=invoice.parseOCR(blocks,models,[],{layout:'karat',productMappings:{AVA21711711ESH000:'other'}});
  assert.deepEqual(otherSupplier.lines.map(x=>x.modelId),['other','other']);
});
