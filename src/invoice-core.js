(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.InvoiceCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function cents(value, label) {
    if (value === '' || value == null || !Number.isFinite(Number(value)) || Number(value) < 0 || Math.abs(Number(value) * 100 - Math.round(Number(value) * 100)) > 0.00001) throw Error(`${label}: geçerli, en fazla iki ondalıklı tutar girin.`);
    return Math.round(Number(value) * 100);
  }
  function rate(value, label) {
    if (value === '' || value == null || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100) throw Error(`${label}: 0–100 arası oran girin.`);
    return Number(value);
  }
  function split(total, count) {
    const part = Math.floor(total / count), remainder = total % count;
    return Array.from({ length: count }, (_, i) => part + (i < remainder ? 1 : 0));
  }
  function calculate(lines) {
    if (!Array.isArray(lines) || !lines.length) throw Error('En az bir fatura satırı girin.');
    const totals = { gross: 0, discount: 0, net: 0, vat: 0, total: 0 };
    const calculated = lines.map((line, index) => {
      const label = `${index + 1}. satır`, quantity = Number(line.quantity);
      if (!line.modelId) throw Error(`${label}: model seçin.`);
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) throw Error(`${label}: geçerli adet girin.`);
      const unit = cents(line.unitPrice, `${label} birim fiyat`), gross = cents(line.gross, `${label} satır tutarı`);
      const discountRate = rate(line.discountRate, `${label} iskonto`), discount = cents(line.discount, `${label} iskonto tutarı`);
      const vatRate = rate(line.vatRate, `${label} KDV`), vat = cents(line.vat, `${label} KDV tutarı`);
      if (Math.abs(gross - unit * quantity) > quantity) throw Error(`${label}: satır tutarı birim fiyat ve adetle uyuşmuyor.`);
      if (discount > gross || (discountRate === 100 && discount !== gross) || Math.abs(discount - Math.round(gross * discountRate / 100)) > 10) throw Error(`${label}: iskonto oranı ve tutarını kontrol edin.`);
      const net = gross - discount;
      if (Math.abs(vat - Math.round(net * vatRate / 100)) > 1) throw Error(`${label}: KDV oranı ve tutarını kontrol edin.`);
      for (const [key, value] of Object.entries({ gross, discount, net, vat, total: net + vat })) totals[key] += value;
      return { ...line, quantity, unit, gross, discount, net, vat, discountRate, vatRate, free: discountRate === 100 };
    });
    return { lines: calculated, totals };
  }
  function prepare(data, state) {
    const invoiceNo = String(data.invoiceNo || '').trim();
    if (!invoiceNo || !data.supplierId || !/^\d{4}-\d{2}-\d{2}$/.test(data.date || '') || !['credit', 'paid'].includes(data.payment)) throw Error('Tedarikçi, fatura numarası, tarih ve ödeme durumunu girin.');
    if (!(state.suppliers || []).some(s => s.id === data.supplierId)) throw Error('Tedarikçi bulunamadı.');
    const normalized = invoiceNo.toLocaleUpperCase('tr-TR');
    if ((state.purchaseInvoices || []).some(i => i.supplierId === data.supplierId && String(i.invoiceNo).trim().toLocaleUpperCase('tr-TR') === normalized) || (state.items || []).some(i => i.supplierId === data.supplierId && String(i.purchaseInvoice || '').trim().toLocaleUpperCase('tr-TR') === normalized)) throw Error('Bu tedarikçi ve fatura numarası daha önce kaydedilmiş.');
    const calculated = calculate(data.lines);
    for (const key of ['gross', 'discount', 'net', 'vat', 'total']) if (cents(data.expected?.[key], `Fatura ${key}`) !== calculated.totals[key]) throw Error('Fatura toplamları satırlarla uyuşmuyor. Faturadaki tüm toplamları kontrol edin.');
    const known = new Set((state.items || []).map(i => String(i.serial || '').trim().toLocaleUpperCase('tr-TR')));
    const allocated = [];
    for (const line of calculated.lines) {
      if (!(state.models || []).some(m => m.id === line.modelId)) throw Error('Fatura satırındaki model bulunamadı.');
      const serials = Array.isArray(line.serials) ? line.serials : String(line.serials || '').split(/[\n,;]+/);
      const cleaned = serials.map(x => String(x).trim().toLocaleUpperCase('tr-TR')).filter(Boolean);
      if (cleaned.length !== line.quantity) throw Error(`${line.modelId}: her akü için bir seri numarası girin.`);
      const bases = split(line.gross, line.quantity), discounts = split(line.discount, line.quantity), vats = split(line.vat, line.quantity);
      cleaned.forEach((serial, i) => {
        if (known.has(serial)) throw Error(`${serial} seri numarası zaten kayıtlı veya faturada tekrarlanmış.`);
        known.add(serial);
        const net = bases[i] - discounts[i];
        if (net < 0) throw Error('Seri bazında iskonto tutarı alış tutarını aşıyor.');
        allocated.push({ serial, modelId: line.modelId, gross: bases[i], discount: discounts[i], net, vat: vats[i], vatRate: line.vatRate, discountRate: line.discountRate, free: line.free });
      });
    }
    const supplier = (state.suppliers || []).find(item => item.id === data.supplierId);
    const supplierName = String(supplier?.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('tr-TR');
    const karatSupplier = supplier?.invoiceLayout === 'karat' || supplierName.includes('KARAT');
    let costAllocationApplied = false;
    if (karatSupplier) {
      const groups = new Map();
      for (const item of allocated) { if (!groups.has(item.modelId)) groups.set(item.modelId, []); groups.get(item.modelId).push(item); }
      for (const group of groups.values()) {
        if (!group.some(item => item.free)) continue;
        const hasPaidInStock = (state.items || []).some(item => item.modelId === group[0].modelId && item.status === 'stock' && !item.freeOfCharge);
        const hasPaidInInvoice = group.some(item => !item.free);
        if (!hasPaidInStock && !hasPaidInInvoice) continue;
        if (hasPaidInInvoice) {
          const averageNetCents = group.reduce((sum, item) => sum + item.net, 0) / group.length;
          group.forEach(item => { item.managementNet = averageNetCents; });
        }
        costAllocationApplied = true;
      }
    }
    return { invoiceNo, ...calculated, allocated, costAllocationApplied };
  }
  function proportionalAllocation(total, weights) {
    const denominator = weights.reduce((sum, value) => sum + value, 0);
    if (!denominator || !Number.isSafeInteger(total) || total < 0) throw Error('Fiyat farkı dağıtımı için geçerli maliyet tabanı bulunamadı.');
    const parts = weights.map((weight, index) => {
      const exact = total * weight / denominator;
      return { index, amount: Math.floor(exact), remainder: exact - Math.floor(exact) };
    });
    let left = total - parts.reduce((sum, part) => sum + part.amount, 0);
    for (const part of [...parts].sort((a, b) => b.remainder - a.remainder || a.index - b.index).slice(0, left)) part.amount++;
    return parts.map(part => part.amount);
  }
  function preparePriceDifference(data, state) {
    const invoice = (state.purchaseInvoices || []).find(row => row.id === data.invoiceId);
    const invoiceNo = String(data.invoiceNo || '').trim();
    if (!invoice) throw Error('İlişkili alış faturası bulunamadı.');
    if (!invoiceNo || !/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')) throw Error('Fiyat farkı fatura numarası ve tarihi gereklidir.');
    if (data.supplierId && data.supplierId !== invoice.supplierId) throw Error('Fiyat farkı faturası alış faturasıyla aynı tedarikçiye ait olmalıdır.');
    const normalized = invoiceNo.toLocaleUpperCase('tr-TR');
    const duplicates = (state.purchaseInvoices || []).some(row => (row.priceDifferences || []).some(diff => diff.supplierId === invoice.supplierId && String(diff.invoiceNo || '').trim().toLocaleUpperCase('tr-TR') === normalized));
    if (duplicates) throw Error('Bu tedarikçi ve fiyat farkı fatura numarası daha önce kaydedilmiş.');
    const net = cents(data.netAmount, 'KDV hariç fiyat farkı');
    const vatRate = rate(data.vatRate, 'Fiyat farkı KDV oranı');
    const vat = Math.round(net * vatRate / 100), total = net + vat;
    const previous = (invoice.priceDifferences || []).filter(row => row.status !== 'reversed').reduce((sum, row) => {
      const existing = Number.isSafeInteger(row.netCents) ? row.netCents : cents(row.netAmount, 'Önceki fiyat farkı');
      if (!Number.isSafeInteger(existing)) throw Error('Önceki fiyat farkı kaydı doğrulanamadı.');
      return sum + existing;
    }, 0);
    if (!Number.isSafeInteger(invoice.totals?.net) || net <= 0 || previous + net > invoice.totals.net) throw Error('Fiyat farkı, faturanın kalan KDV hariç alış maliyetini aşamaz.');
    const lines = invoice.lines || [], positive = lines.map(line => Number(line.net || 0));
    if (positive.some(value => !Number.isSafeInteger(value) || value < 0) || positive.reduce((sum, value) => sum + value, 0) !== invoice.totals.net) throw Error('Alış faturası satır maliyetleri doğrulanamadı.');
    const lineNet = proportionalAllocation(net, positive), lineVat = proportionalAllocation(vat, lineNet);
    const modelGroups = new Map();
    lines.forEach((line, lineIndex) => {
      const group = modelGroups.get(line.modelId) || { modelId: line.modelId, quantity: 0, netReduction: 0, lineIndexes: [] };
      group.quantity += Number(line.quantity); group.netReduction += lineNet[lineIndex]; group.lineIndexes.push(lineIndex); modelGroups.set(line.modelId, group);
    });
    const itemBySerial = new Map((state.items || []).filter(item => item.purchaseInvoiceId === invoice.id).map(item => [String(item.serial || '').trim().toLocaleUpperCase('tr-TR'), item]));
    const itemChanges = [];
    for (const group of modelGroups.values()) {
      if (!Number.isSafeInteger(group.quantity) || group.quantity < 1) throw Error('Fatura model miktarı doğrulanamadı.');
      const managementPerUnit = group.netReduction / group.quantity / 100;
      for (const lineIndex of group.lineIndexes) {
        const line = lines[lineIndex], quantity = Number(line.quantity);
        const serials = Array.isArray(line.serials)
          ? line.serials
          : String(line.serials || '').split(/[\n,;]+/).map(value => value.trim()).filter(Boolean);
        if (!Number.isSafeInteger(quantity) || quantity < 1 || serials.length !== quantity) throw Error(`${line.modelId}: seri numaraları fatura miktarıyla uyuşmuyor.`);
        const netParts = proportionalAllocation(lineNet[lineIndex], Array.from({ length: quantity }, () => 1));
        const vatParts = proportionalAllocation(lineVat[lineIndex], Array.from({ length: quantity }, () => 1));
        serials.forEach((serial, index) => {
          const item = itemBySerial.get(String(serial || '').trim().toLocaleUpperCase('tr-TR'));
          if (!item || item.modelId !== line.modelId) throw Error(`${serial || line.modelId}: faturaya bağlı seri kaydı eksik veya modeli farklı.`);
          itemChanges.push({ itemId: item.id, serial: item.serial, modelId: line.modelId, lineIndex, invoiceNetReduction: netParts[index] / 100, vatReduction: vatParts[index] / 100, managementNetReduction: managementPerUnit });
        });
      }
    }
    if (itemChanges.length !== invoice.itemIds?.length) throw Error('Faturadaki seri numarası adedi doğrulanamadı.');
    return { invoiceId: invoice.id, supplierId: invoice.supplierId, invoiceNo, date: data.date, vatRate, netAmount: net / 100, vatAmount: vat / 100, totalAmount: total / 100, netCents: net, vatCents: vat, totalCents: total, lineAllocations: lines.map((line, index) => ({ lineIndex: index, modelId: line.modelId, netReduction: lineNet[index] / 100, vatReduction: lineVat[index] / 100 })), modelAllocations: [...modelGroups.values()].map(group => ({ modelId: group.modelId, quantity: group.quantity, netReduction: group.netReduction / 100, unitReduction: group.netReduction / group.quantity / 100 })), itemChanges };
  }
  function balanceRoundedModelTotals(rows, totalCents) {
    if (!Array.isArray(rows) || !rows.length || !Number.isSafeInteger(totalCents)) throw Error('Model maliyet toplamı dengelenemedi.');
    const balanced = rows.map(row => {
      const quantity = Number(row.quantity), unitCost = Number(row.unitCost);
      if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(unitCost) || unitCost < 0) throw Error('Model adet veya maliyet bilgisi geçersiz.');
      const displayUnitCents = Math.round(unitCost * 100);
      return { ...row, displayUnitCents, displayTotalCents: displayUnitCents * quantity, balanceCents: 0 };
    });
    const difference = totalCents - balanced.reduce((sum, row) => sum + row.displayTotalCents, 0), last = balanced.at(-1);
    last.displayTotalCents += difference; last.balanceCents = difference;
    return balanced;
  }
  function productDraft(label, defaultBrand = '') {
    const name=String(label||'').trim().replace(/\s+/g,' ');
    const code=name.match(/^([A-Za-z0-9][A-Za-z0-9-]{1,19})(?:\s|$)/)?.[1]||'';
    const capacity=name.match(/(\d{2,3})\s*AH\b/i)?.[1]||'';
    const voltage=name.match(/\b(\d{1,2})\s*V(?=\d|\s|$)/i)?.[1]||'';
    const technology=name.match(/\b(AGM|EFB|SLI)\b/i)?.[1]?.toUpperCase()||'';
    return {brand:String(defaultBrand||'').trim(),code,name,capacity:capacity?`${capacity}Ah`:'',voltage,technology};
  }
  function extractSupplierInfo(blocks) {
    const groups=[];
    for(const block of (Array.isArray(blocks)?blocks:[]).filter(item=>item&&typeof item.text==='string'&&Number.isFinite(Number(item.x))&&Number.isFinite(Number(item.y))).sort((a,b)=>Number(a.page||0)-Number(b.page||0)||Number(b.y)-Number(a.y))){
      const page=Number(block.page||0),y=Number(block.y);let group=groups.find(item=>item.page===page&&Math.abs(item.y-y)<0.004);
      if(!group){group={page,y,blocks:[]};groups.push(group);}group.blocks.push(block);
    }
    const rows=groups.map(group=>group.blocks.sort((a,b)=>Number(a.x)-Number(b.x)).map(item=>item.text.trim()).filter(Boolean).join(' ')).filter(Boolean);
    const company=/\b(?:A\.?\s*[ŞS]\.?|LTD\.?\s*(?:[ŞS]Tİ?\.?|STI\.?)?|LİMİTED\s+ŞİRKETİ|LIMITED\s+COMPANY)(?![A-Z0-9])/i;
    const firstVkn=rows.findIndex(row=>/\bVKN\s*[:：]?\s*\d[\d\s]{8,14}\b/i.test(row));
    const supplierBlockEnd=firstVkn>=0?firstVkn:rows.length;
    const nameIndex=rows.findIndex((row,index)=>index<supplierBlockEnd&&company.test(row));
    if(nameIndex<0)return null;
    const name=rows[nameIndex].trim();
    const details=[];
    for(const row of rows.slice(nameIndex+1)){
      if(/\b(?:TEL|TELEFON|FAX|WEB\s*S[Iİ]TES[Iİ]|E-?POSTA|VERG[Iİ]\s*DA[Iİ]RES[Iİ]|MERS[Iİ]S|VKN|T\.C\.|ETTN|E-FATURA)\s*[:：]/i.test(row))break;
      if(/Çıkış\s+Depo\s+Adresi/i.test(row))break;
      if(details.length<4)details.push(row.trim());
    }
    const metadata=rows.slice(nameIndex,firstVkn>=0?firstVkn+1:undefined).join(' ');
    const findValue=(regex,source=metadata)=>source.match(regex)?.[1]?.trim()||'';
    const taxNo=findValue(/\bVKN\s*[:：]?\s*(\d[\d\s]{8,14})\b/i).replace(/\D/g,'');
    const taxOffice=findValue(/Vergi\s*Dairesi\s*[:：]?\s*(.+?)(?=\s+MERS[Iİ]S|$)/i);
    const phoneRow=rows.slice(nameIndex,firstVkn>=0?firstVkn+1:undefined).find(row=>/\bTel\s*:/i.test(row))||'';
    const phone=findValue(/\bTel\s*:\s*(.+?)(?=\s+Fax\s*:|$)/i,phoneRow);
    const email=findValue(/\bE-?Posta\s*:\s*([^\s]+)/i);
    const normalized=name.toLocaleUpperCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const brandText=rows.slice(nameIndex,firstVkn>=0?firstVkn+1:undefined).join(' ');
    const brand=['VARTA','MUTLU','BOSCH','YUASA','İNCİ','EXIDE','AKO'].find(value=>brandText.toLocaleUpperCase('tr-TR').includes(value.toLocaleUpperCase('tr-TR'))) || '';
    return {name,taxNo,phone,email,taxOffice,address:details.join(', '),defaultBrand:brand,invoiceLayout:normalized.includes('KARAT')?'karat':'generic'};
  }
  function parseOCR(blocks, models, tableRows = [], profile = {}) {
    const groups=[];
    for (const block of (Array.isArray(blocks)?blocks:[]).filter(b=>b&&typeof b.text==='string'&&Number.isFinite(Number(b.x))&&Number.isFinite(Number(b.y))).sort((a,b)=>Number(a.page||0)-Number(b.page||0)||Number(b.y)-Number(a.y))) {
      const y=Number(block.y), page=Number(block.page||0);
      let group=groups.find(g=>g.page===page&&Math.abs(g.y-y)<0.004);
      if(!group){group={page,y,blocks:[]};groups.push(group);}group.blocks.push(block);
    }
    const textRows=groups.map(g=>g.blocks.sort((a,b)=>Number(a.x)-Number(b.x)).map(b=>b.text).join(' '));
    const number=s=>Number(s.replace(/\./g,'').replace(',','.'));
    const amounts=s=>Array.from(s.matchAll(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g),m=>number(m[0]));
    const norm=s=>String(s||'').toLocaleUpperCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const codeMatches=(text,m)=>{const code=norm(m.code).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return code&&new RegExp(`(?:^|[^A-Z0-9])${code}(?:[^A-Z0-9]|$)`).test(norm(text));};
    // Some invoices place discount amounts above the rest of their row and
    // percentages below it. Group around product labels, not text baselines.
    const anchors=(Array.isArray(blocks)?blocks:[]).filter(b=>b&&typeof b.text==='string'&&Number.isFinite(Number(b.y))&&((models||[]).some(m=>codeMatches(b.text,m))||(profile.layout==='karat'&&/\b\d{1,2}\s*V\s*\d{2,3}\s*AH\b/i.test(b.text))))
      .sort((a,b)=>Number(a.page||0)-Number(b.page||0)||Number(b.y)-Number(a.y));
    const anchorRows=anchors.map((anchor,index)=>{
      const page=Number(anchor.page||0),y=Number(anchor.y),same=anchors.filter((a,i)=>i!==index&&Number(a.page||0)===page);
      const nearest=same.reduce((best,a)=>Math.min(best,Math.abs(Number(a.y)-y)),Infinity);
      const radius=Math.min(0.012,Math.max(0.006,Number(anchor.height||0)*1.3),Number.isFinite(nearest)?Math.max(0.001,nearest/2-0.00001):0.012);
      return (blocks||[]).filter(b=>b&&Number(b.page||0)===page&&Number.isFinite(Number(b.y))&&Math.abs(Number(b.y)-y)<=radius)
        .sort((a,b)=>Number(a.x)-Number(b.x)).map(b=>b.text).join(' ');
    });
    const lines=[];
    for(const row of (anchorRows.length?anchorRows:textRows)){
      // E-invoices can place the quantity on one text baseline and "Adet" on
      // another. PDF text order then becomes "Adet 10" when blocks are sorted
      // by x-coordinate, which used to drop that whole product row.
      const qty=row.match(/(?:^|\s)(\d+)\s*(?:ADET\b|AD\b)|(?:^|\s)ADET\s*(\d+)\b/i);if(!qty)continue;
      const quantity=Number(qty[1]||qty[2]);
      const head=norm(row.slice(0,qty.index));
      const productCode=head.match(/\b[A-Z][A-Z0-9-]{7,}\b/)?.[0]||'';
      const label=row.slice(0,qty.index).replace(/^\s*\d+\s+/,'').replace(productCode,'').trim();
      let matching=(models||[]).filter(m=>codeMatches(label,m));
      if(profile.layout==='karat')matching=matching.filter(m=>m.brand&&norm(label).includes(norm(m.brand)));
      const mapped=profile.productMappings?.[productCode];
      if(mapped)matching=(models||[]).filter(m=>m.id===mapped);
      if(matching.length!==1&&profile.defaultBrand&&norm(label).includes(norm(profile.defaultBrand)))matching=(models||[]).filter(m=>norm(m.brand)===norm(profile.defaultBrand)&&codeMatches(label,m));
      if(matching.length!==1&&profile.layout!=='karat')continue;
      const values=amounts(row.slice(qty.index+qty[0].length));if(values.length<6)continue;
      const [unitPrice,discountRate,discount,vatRate,vat,gross]=values;
      if(discountRate>100||vatRate>100)continue;
      lines.push({modelId:matching.length===1?matching[0].id:'',quantity,unitPrice,gross,discountRate,discount,vatRate,vat,serials:[],ocrLabel:label,supplierProductCode:productCode});
    }
    const expected={};
    for(const row of textRows){const text=norm(row);const values=amounts(row);if(!values.length)continue;const amount=values.at(-1);
      if(text.includes('MAL HIZMET TOPLAM'))expected.gross=amount;
      else if(text.includes('TOPLAM ISKONTO'))expected.discount=amount;
      else if(text.includes('ARA TOPLAM'))expected.net=amount;
      else if(text.includes('HESAPLANAN KDV'))expected.vat=amount;
      else if(text.includes('ODENECEK TUTAR'))expected.total=amount;
    }
    const invoiceRow=textRows.find(row=>/fatura\s*(?:no|numaras[ıi])/i.test(row))||'';
    const invoiceNo=invoiceRow.match(/fatura\s*(?:no|numaras[ıi])\s*[:：]?\s*([A-Z0-9-]{6,})/i)?.[1]||'';
    const dateRow=textRows.find(row=>/fatura\s*tarihi/i.test(row))||'';
    const m=dateRow.match(/(\d{2})[.\-/](\d{2})[.\-/](\d{4})/);
    const invoiceDate=m?`${m[3]}-${m[2]}-${m[1]}`:'';
    if(Array.isArray(tableRows)&&tableRows.length>lines.length){
      const lowConfidenceCells=new Set();
      const decimalCell=(cell,fieldName)=>{
        if(!cell)return '';
        if(Number.isFinite(Number(cell.confidence))&&Number(cell.confidence)<70){lowConfidenceCells.add(fieldName);return '';}
        const text=String(cell.text||'').replace(/\s+/g,'');
        const match=text.match(/\d[\d.,]*[.,]\d{2}(?!\d)/);
        if(!match)return '';
        const raw=match[0],decimal=Math.max(raw.lastIndexOf(','),raw.lastIndexOf('.'));
        const value=Number(raw.slice(0,decimal).replace(/\D/g,'')+'.'+raw.slice(decimal+1));
        return Number.isFinite(value)?value:'';
      };
      const drafts=tableRows.map(row=>{
        const cells=row.cells||{};let matches=(models||[]).filter(m=>codeMatches(row.label,m));
        if(profile.defaultBrand)matches=matches.filter(m=>m.brand&&norm(row.label).includes(norm(m.brand)));
        if(matches.length!==1){
          const label=norm(row.label),capacity=label.match(/(\d{2,3})\s*AH\b/)?.[1],technology=label.match(/\b(AGM|EFB|SLI)\b/)?.[1];
          if(capacity)matches=(models||[]).filter(m=>{const brand=norm(m.brand),spec=norm(`${m.capacity||''} ${m.name||''}`),type=norm(`${m.technology||''} ${m.name||''}`);return brand&&label.includes(brand)&&new RegExp(`(?:^|[^0-9])${capacity}\\s*AH(?:[^A-Z0-9]|$)`).test(spec)&&(!technology||type.includes(technology));});
        }
        const qty=String(cells.quantity?.text||'').match(/^\s*(\d{1,3})\s*(?:adet|ade|ad\b)?/i);
        const draft={modelId:matches.length===1?matches[0].id:'',quantity:qty?Number(qty[1]):'',unitPrice:decimalCell(cells.unitPrice,'unitPrice'),gross:decimalCell(cells.gross,'gross'),discountRate:decimalCell(cells.discountRate,'discountRate'),discount:decimalCell(cells.discount,'discount'),vatRate:decimalCell(cells.vatRate,'vatRate'),vat:decimalCell(cells.vat,'vat'),serials:[],ocrLabel:String(row.label||'')};
        let discountEstimated=draft.discount==='';
        if(draft.discountRate!==''&&draft.discountRate>100)draft.discountRate='';
        if(draft.vatRate!==''&&draft.vatRate>100)draft.vatRate='';
        if(draft.gross!==''&&draft.unitPrice!==''&&draft.quantity===''&&draft.unitPrice>0){const inferred=Math.round(draft.gross/draft.unitPrice);if(inferred>0&&inferred<=999&&Math.abs(draft.gross-draft.unitPrice*inferred)<=Math.max(.1,draft.unitPrice*.01))draft.quantity=inferred;}
        if(draft.gross===''&&draft.unitPrice!==''&&draft.quantity!==''&&!lowConfidenceCells.has('gross'))draft.gross=Math.round(draft.unitPrice*draft.quantity*100)/100;
        if(draft.discount===''&&draft.discountRate!==''&&draft.gross!==''&&!lowConfidenceCells.has('discount'))draft.discount=Math.round(draft.gross*draft.discountRate)/100;
        if(draft.discountRate===''&&draft.discount!==''&&draft.gross>0){const inferred=Math.round(draft.discount/draft.gross*10000)/100;if(inferred>=0&&inferred<=100)draft.discountRate=inferred;}
        if(draft.vatRate===''&&draft.vat!==''&&draft.gross!==''&&draft.discount!==''){const base=draft.gross-draft.discount;if(base>0){const inferred=Math.round(draft.vat/base*10000)/100;if(inferred>=0&&inferred<=100)draft.vatRate=inferred;}}
        if(draft.vat===''&&draft.vatRate!==''&&draft.gross!==''&&draft.discount!==''&&!lowConfidenceCells.has('vat'))draft.vat=Math.round((draft.gross-draft.discount)*draft.vatRate)/100;
        if(profile.layout==='karat'&&draft.gross!==''&&draft.quantity!==''&&draft.unitPrice!==''&&Math.abs(draft.gross-draft.unitPrice*draft.quantity)>draft.quantity){const inferred=Math.round(draft.gross/draft.quantity*100)/100;if(Math.abs(inferred-draft.unitPrice)<=inferred*.15)draft.unitPrice=inferred;}
        if(draft.gross!==''&&draft.unitPrice!==''&&draft.quantity!==''&&Math.abs(Math.round(draft.gross*100)-Math.round(draft.unitPrice*100)*draft.quantity)>draft.quantity)draft.gross='';
        if(draft.gross!==''&&draft.discount!==''&&draft.discountRate!==''&&Math.abs(Math.round(draft.discount*100)-Math.round(draft.gross*100*draft.discountRate/100))>10){draft.discount='';discountEstimated=true;}
        if(draft.gross!==''&&draft.discount!==''&&draft.vat!==''&&draft.vatRate!==''&&Math.abs(Math.round(draft.vat*100)-Math.round((draft.gross-draft.discount)*draft.vatRate))>1)draft.vat='';
        if(draft.gross!==''&&draft.discountRate!==''&&draft.discountRate<=100&&!lowConfidenceCells.has('discount')){const calculated=Math.round(draft.gross*draft.discountRate)/100;if(draft.discount===''||Math.abs(draft.discount-calculated)>.05){draft.discount=calculated;discountEstimated=true;}}
        if(draft.gross!==''&&draft.discount!==''&&draft.vatRate!==''&&draft.vatRate<=100&&!lowConfidenceCells.has('vat')){const calculated=Math.round((draft.gross-draft.discount)*draft.vatRate)/100;if(draft.vat===''||Math.abs(draft.vat-calculated)>.03)draft.vat=calculated;}
        draft.ocrDiscountEstimated=discountEstimated;
        return draft;
      });
      lines.splice(0,lines.length,...drafts);
    }
    const summary=(Array.isArray(profile.summaryValues)?profile.summaryValues:[]).map(value=>{
      const raw=String(value||'').replace(/\s+/g,'').match(/\d[\d.,]*[.,]\d{2}(?!\d)/)?.[0];
      if(!raw)return '';
      const decimal=Math.max(raw.lastIndexOf(','),raw.lastIndexOf('.'));
      const parsed=Number(raw.slice(0,decimal).replace(/\D/g,'')+'.'+raw.slice(decimal+1));
      return Number.isFinite(parsed)?parsed:'';
    }).filter(value=>value!=='');
    if(summary.length>=4){
      const gross=summary[0],discount=summary[1],net=Math.round((gross-discount)*100)/100,total=summary.at(-1);
      const candidates=summary.slice(2,-1).filter(value=>value!==gross&&value!==discount&&value!==total);
      const vat=candidates.length?candidates.reduce((best,value)=>Math.abs(net+value-total)<Math.abs(net+best-total)?value:best,candidates[0]):'';
      expected.gross=gross;expected.discount=discount;expected.net=net;if(vat!=='')expected.vat=vat;expected.total=total;
    }
    if(expected.discount!=null&&lines.length){
      const estimated=lines.filter(line=>line.ocrDiscountEstimated&&line.discountRate<100&&line.discount!==''&&line.quantity>1);
      const groups=new Map();for(const line of estimated){const key=String(line.discountRate);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(line);}
      const repeated=[...groups.values()].filter(group=>group.length>1).sort((a,b)=>b.reduce((s,x)=>s+x.gross,0)-a.reduce((s,x)=>s+x.gross,0));
      const adjustable=repeated[0]||estimated;
      const difference=Math.round((expected.discount-lines.reduce((sum,line)=>sum+(Number(line.discount)||0),0))*100);
      if(adjustable.length&&Math.abs(difference)<=adjustable.length*10){let remaining=difference,weight=adjustable.reduce((sum,line)=>sum+line.quantity,0);for(const line of adjustable){const share=line===adjustable.at(-1)?remaining:Math.round(remaining*line.quantity/weight);if(Math.abs(share)<=10){line.discount=Math.round((line.discount+share/100)*100)/100;remaining-=share;}weight-=line.quantity;}}
    }
    // Keep the printed invoice VAT total when OCR has read it. Replacing it
    // with the sum of only recognized lines concealed missing product rows.
    if(expected.vat==null&&lines.length&&lines.every(line=>typeof line.vat==='number'&&Number.isFinite(line.vat)))expected.vat=Math.round(lines.reduce((sum,line)=>sum+line.vat,0)*100)/100;
    return {lines,expected,textRows,invoiceNo,invoiceDate};
  }
  return { calculate, prepare, preparePriceDifference, balanceRoundedModelTotals, parseOCR, productDraft, extractSupplierInfo };
});
