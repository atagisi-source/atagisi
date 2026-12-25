'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createWorker } = require('tesseract.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const execFileAsync = promisify(execFile);

function isHeif(data) {
  if (!Buffer.isBuffer(data) || data.length < 12 || data.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
  const brands = data.subarray(8, Math.min(data.length, 64)).toString('ascii');
  return /(?:heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)/.test(brands);
}

async function decodeHeif(data) {
  if (process.platform !== 'darwin') throw Error('HEIC desteği bu bilgisayarda kullanılamıyor. Görseli JPG veya PNG olarak dışa aktarıp seçin.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rehber-invoice-heic-'));
  const input = path.join(dir, 'invoice.heic');
  const output = path.join(dir, 'invoice.jpg');
  try {
    fs.writeFileSync(input, data, { mode: 0o600, flag: 'wx' });
    const converters = [
      ['heif-convert', [input, output]],
      ['/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '92', '-Z', '3000', input, '--out', output]]
    ];
    for (const [command, args] of converters) {
      try {
        await execFileAsync(command, args, { timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
        const jpeg = fs.readFileSync(output);
        if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) continue;
        const image = await loadImage(jpeg), sample = createCanvas(16, 16), sampleContext = sample.getContext('2d');
        sampleContext.drawImage(image, 0, 0, 16, 16);
        const pixels = sampleContext.getImageData(0, 0, 16, 16).data;
        let maximum = 0;
        for (let i = 0; i < pixels.length; i += 4) maximum = Math.max(maximum, pixels[i], pixels[i + 1], pixels[i + 2]);
        if (maximum < 8) continue;
        return jpeg;
      } catch {}
    }
    throw Error('HEIC çözümleyici bulunamadı.');
  } catch {
    throw Error('HEIC görseli dönüştürülemedi. Fotoğrafı JPG veya PNG olarak dışa aktarıp yeniden seçin.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function localWorker() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rehber-ocr-lang-'));
  try {
    for (const lang of ['tur', 'eng']) {
      const source = path.join(path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`)), '4.0.0_best_int', `${lang}.traineddata.gz`);
      fs.copyFileSync(source, path.join(dir, `${lang}.traineddata.gz`));
    }
    const worker = await createWorker(['tur', 'eng'], 1, { langPath: dir, cacheMethod: 'none' });
    return { worker, async close() { await worker.terminate(); fs.rmSync(dir, { recursive: true, force: true }); } };
  } catch (error) { fs.rmSync(dir, { recursive: true, force: true }); throw error; }
}
function flattenLines(data) { return (data.blocks || []).flatMap(b => b.paragraphs || []).flatMap(p => p.lines || []); }
function wordBlocks(data, page, width, height, left = 0, top = 0) {
  return flattenLines(data).flatMap(l => l.words || []).filter(w => w.text?.trim()).map(w => ({page,text:w.text.trim(),x:(left+w.bbox.x0)/width,y:1-(top+(w.bbox.y0+w.bbox.y1)/2)/height,height:(w.bbox.y1-w.bbox.y0)/height,confidence:w.confidence/100}));
}
function cleanTable(canvas) {
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,img=ctx.getImageData(0,0,w,h),p=img.data,I=new Uint32Array((w+1)*(h+1));
  for(let y=1;y<=h;y++){let sum=0;for(let x=1;x<=w;x++){const k=((y-1)*w+x-1)*4;sum+=(p[k]*0.299+p[k+1]*0.587+p[k+2]*0.114)<145?1:0;I[y*(w+1)+x]=I[(y-1)*(w+1)+x]+sum;}}
  const count=(x0,y0,x1,y1)=>{x0=Math.max(x0,0);y0=Math.max(y0,0);x1=Math.min(x1,w);y1=Math.min(y1,h);return I[y1*(w+1)+x1]-I[y0*(w+1)+x1]-I[y1*(w+1)+x0]+I[y0*(w+1)+x0];};
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){const k=(y*w+x)*4;if(p[k]>170)continue;if(count(x-40,y-3,x+41,y+4)>270||count(x-3,y-40,x+4,y+41)>270)p[k]=p[k+1]=p[k+2]=255;}
  ctx.putImageData(img,0,0);return canvas;
}
function verticalRules(canvas) {
  const w=canvas.width,h=canvas.height,p=canvas.getContext('2d').getImageData(0,0,w,h).data,points=[];
  const start=Math.floor(h*.14),end=Math.floor(h*.84),sampleCount=Math.ceil((end-start)/2);
  for(let x=8;x<w-8;x++){let count=0;for(let y=start;y<end;y+=2){for(let dx=-5;dx<=5;dx++)if(p[(y*w+x+dx)*4]<110){count++;break;}}if(count>sampleCount*.82)points.push({x,count});}
  const groups=[];for(const pt of points){const g=groups.at(-1);if(!g||pt.x>g.end+2)groups.push({start:pt.x,end:pt.x,max:pt.count});else{g.end=pt.x;g.max=Math.max(g.max,pt.count);}}
  return groups.map(g=>Math.round((g.start+g.end)/2));
}
function enhanceForRecognition(canvas) {
  const ctx = canvas.getContext('2d'), image = ctx.getImageData(0, 0, canvas.width, canvas.height), pixels = image.data, histogram = new Uint32Array(256);
  const luminance = new Uint8Array(pixels.length / 4);
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    const value = Math.round(pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114);
    luminance[p] = value; histogram[value]++;
  }
  const total = luminance.length, percentile = (fraction) => {
    const target = Math.floor(total * fraction); let count = 0;
    for (let i = 0; i < histogram.length; i++) { count += histogram[i]; if (count > target) return i; }
    return 255;
  };
  const low = percentile(0.02), high = percentile(0.98);
  if (high - low < 24) return canvas;
  const scale = 255 / (high - low);
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    const value = Math.max(0, Math.min(255, Math.round((luminance[p] - low) * scale)));
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
async function tableCandidates(worker,image,pageLines) {
  const width=image.width,height=image.height;
  const header=pageLines.find(l=>/mal[iıjrz]*z?eme\s*\/\s*hizmet|malzeme\s*\/\s*hizmet/i.test(l.text||'')&&l.bbox.y0>height*.1&&l.bbox.y0<height*.7);
  // Phone photos can be dark or skewed enough that the header is missed even
  // when the item rows are readable. KARAT's standard portrait invoice places
  // its table in this central band, so still run table extraction there.
  const fallback=!header&&height>width;
  if(!header&&!fallback)return [];
  const left=header?Math.max(0,header.bbox.x0-45):Math.round(width*.08);
  const firstItem=pageLines.find(l=>/\b\d{1,2}\s*v\s*\d{2,3}/i.test(l.text||'')&&l.bbox.y0>height*.28&&l.bbox.y0<height*.65);
  const top=header?Math.max(0,header.bbox.y0-40):firstItem?Math.max(0,firstItem.bbox.y0-Math.round(height*.10)):Math.round(height*.33);
  const w=Math.min(width-left,Math.round(width*(fallback?.85:.9)));
  const h=Math.min(height-top,Math.round(height*(fallback?0.30:0.225)));
  if(w<500||h<250)return [];
  const original=createCanvas(w,h);original.getContext('2d').drawImage(image,left,top,w,h,0,0,w,h);
  const rules=verticalRules(original);if(rules.length<8)return [];
  const cleaned=createCanvas(w,h);cleaned.getContext('2d').drawImage(original,0,0);cleanTable(cleaned);
  await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1',tessedit_char_whitelist:''});
  const result=await worker.recognize(cleaned.toBuffer('image/png'),{},{blocks:true});
  const lines=flattenLines(result.data),qty=lines.flatMap(l=>l.words||[]).filter(w=>/\d+\s*a[dcl][e9]?[tfl]?/i.test(w.text||''));
  if(!qty.length)return [];
  const typical=qty.map(x=>x.bbox.x0).sort((a,b)=>a-b)[Math.floor(qty.length/2)];
  const idx=rules.findLastIndex(x=>x<typical);if(idx<0||rules.length-idx<8)return [];
  const r=rules.slice(idx,idx+8);if(r.some((x,i)=>i&&x-r[i-1]<35))return [];
  const descLeft=rules[idx-1]??Math.max(0,r[0]-w*.2),right=Math.min(w,r[7]+Math.max(100,r[7]-r[6]));
  const candidates=[];
  for(const line of lines){
    const desc=(line.words||[]).filter(x=>x.bbox.x0>descLeft&&x.bbox.x0<r[0]-20&&/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(x.text||''));
    const other=(line.words||[]).some(x=>x.bbox.x0>r[0]&&/\d/.test(x.text||''));
    const anchor=desc.find(x=>/[A-Za-zÇĞİÖŞÜçğıöşü]{3,}/.test(x.text||''));
    if(!anchor||!other||!desc.some(x=>/\d/.test(x.text||'')))continue;
    const y=anchor.bbox.y0+Math.min(24,anchor.bbox.y1-anchor.bbox.y0)/2;
    if(candidates.some(c=>Math.abs(c.y-y)<12))continue;
    candidates.push({y,label:desc.map(x=>x.text).join(' '),line});
  }
  if(height>width)for(let i=candidates.length-1;i>=0;i--)if(!/\b\d{1,2}\s*v\s*\d{2,3}/i.test(candidates[i].label))candidates.splice(i,1);
  candidates.sort((a,b)=>a.y-b.y);
  if(!candidates.length||candidates.length>80)return [];
  const pageRows=pageLines.map(line=>({line,values:String(line.text||'').match(/\d[\d.,]*[.,]\d{2}(?!\d)/g)||[]}))
    .filter(x=>x.values.length>=3&&x.line.bbox.y0>top&&x.line.bbox.y0<top+h)
    .sort((a,b)=>a.line.bbox.y0-b.line.bbox.y0);
  for(let i=1;i<candidates.length-1;i++){
    const before=candidates[i].y-candidates[i-1].y,after=candidates[i+1].y-candidates[i].y;
    if(before>0&&after>before*1.4)candidates[i].y=(candidates[i-1].y+candidates[i+1].y)/2;
  }
  const specs=[['quantity',r[0]+7,r[1]-3,0],['unitPrice',r[1]+20,r[2]-3,3],['discountRate',r[2]+12,r[3]-3,5],['discount',r[3]+15,r[4]-3,-11],['vatRate',r[4]+36,r[5]-3,7],['vat',r[5]+14,r[6]-3,10],['gross',r[7]+13,right,10]];
  await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
  const rows=[];
  for(const [candidateIndex,candidate] of candidates.entries()){
    const cells={};
    for(const [name,a,b,dy] of specs){if(b-a<15)continue;const c=createCanvas(Math.round((b-a)*3),102),ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(original,a,Math.round(candidate.y+dy-15),b-a,30,6,6,c.width-12,90);const result=await worker.recognize(c.toBuffer('image/png'));cells[name]={text:result.data.text.trim(),confidence:result.data.confidence};}
    for(const [name,a,b] of specs){
      const words=(candidate.line?.words||[]).filter(word=>{const x=(word.bbox.x0+word.bbox.x1)/2;return x>=a&&x<=b;});
      const text=words.map(word=>word.text).join(' ').trim(),confidence=words.length?words.reduce((sum,word)=>sum+Number(word.confidence||0),0)/words.length:0;
      const valid=name==='quantity'?/^\s*\d{1,3}\s*(?:adet|ade|ad\b)/i.test(text):/\d[\d.,]*[.,]\d{2}(?!\d)/.test(text);
      const alreadyValid=name==='quantity'?/^\s*\d{1,3}\s*(?:adet|ade|ad\b)/i.test(String(cells[name]?.text||'')):/\d[\d.,]*[.,]\d{2}(?!\d)/.test(String(cells[name]?.text||''));
      if(valid&&confidence>=65&&!alreadyValid)cells[name]={text,confidence};
    }
    // The full page OCR often reads right-side cells more clearly than narrow
    // crops. Match its row lines in top-to-bottom order to the table rows.
    const pageRow=pageRows[candidateIndex];
    if(pageRow){
      const confidence=Math.max(75,pageRow.line.confidence||0);
      if(!/\d[\d.,]*[.,]\d{2}(?!\d)/.test(String(cells.unitPrice?.text||'')))cells.unitPrice={text:pageRow.values[0],confidence};
      cells.gross={text:pageRow.values.at(-1),confidence};
      cells.vat={text:pageRow.values.at(-2),confidence};
      const quantity=String(pageRow.line.text||'').match(/(?:^|\s)(\d{1,3})\s*ad(?:et)?\b/i);
      if(quantity)cells.quantity={text:quantity[1],confidence};
    }
    rows.push({label:candidate.label,cells,y:candidate.y});
  }
  return rows;
}
async function invoiceSummary(worker,image,pageLines=[]) {
  if(image.height<=image.width)return [];
  const firstItem=pageLines.find(l=>/\b\d{1,2}\s*v\s*\d{2,3}/i.test(l.text||'')&&l.bbox.y0>image.height*.28&&l.bbox.y0<image.height*.65);
  const shifted=Boolean(firstItem&&firstItem.bbox.y0/image.height>.43),left=Math.round(image.width*.73),width=Math.round(image.width*.20),height=Math.round(image.height*(shifted?0.13:0.11));
  if(left+width>image.width)return [];
  const top=Math.round(image.height*Math.max(.58,Math.min(.68,firstItem?firstItem.bbox.y0/image.height+(shifted?0.22:0.20):0.61)));
  if(top+height>image.height)return [];
  await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1',tessedit_char_whitelist:''});
  const crop=createCanvas(width*3,height*3);crop.getContext('2d').drawImage(image,left,top,width,height,0,0,crop.width,crop.height);
  const result=await worker.recognize(crop.toBuffer('image/png'));
  return String(result.data.text||'').match(/\d[\d.,]*[.,]\d{2}(?!\d)/g)||[];
}
async function recognizeImage(image, page, worker) {
  if(!image.width||!image.height||image.width*image.height>60000000)throw Error('Görsel boyutu desteklenmiyor.');
  await worker.setParameters({tessedit_pageseg_mode:'3',preserve_interword_spaces:'1',tessedit_char_whitelist:''});
  const full=createCanvas(image.width,image.height);full.getContext('2d').drawImage(image,0,0);enhanceForRecognition(full);
  const result=await worker.recognize(full.toBuffer('image/png'),{},{blocks:true});
  const lines=flattenLines(result.data),blocks=wordBlocks(result.data,page,full.width,full.height);
  const tableRows=await tableCandidates(worker,full,lines);
  const summaryValues=await invoiceSummary(worker,image,lines);
  return {blocks,tableRows,summaryValues};
}
async function readInvoice(data) {
  if (isHeif(data)) data = await decodeHeif(data);
  const isPdf=data.subarray(0,4).toString()==='%PDF',blocks=[],tableRows=[],summaryValues=[];let handle;
  try {
    if(isPdf){
      const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');const document=await pdfjs.getDocument({data:new Uint8Array(data),useSystemFonts:true}).promise;
      if(!document.numPages||document.numPages>10)throw Error('PDF en fazla 10 sayfa olabilir.');
      for(let i=1;i<=document.numPages;i++){
        const page=await document.getPage(i),view=page.getViewport({scale:1}),content=await page.getTextContent();
        const texts=content.items.filter(x=>typeof x.str==='string'&&x.str.trim());
        if(texts.map(x=>x.str).join('').trim().length>=80){for(const x of texts)blocks.push({page:i-1,text:x.str,x:x.transform[4]/view.width,y:x.transform[5]/view.height,height:Math.abs(x.height)/view.height,confidence:1});}
        else {handle??=await localWorker();const scale=Math.min(5,4000/Math.max(view.width,view.height)),scaled=page.getViewport({scale});if(scaled.width*scaled.height>60000000)throw Error('PDF sayfası çok büyük.');const canvas=createCanvas(Math.ceil(scaled.width),Math.ceil(scaled.height));await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport:scaled}).promise;const result=await recognizeImage(canvas,i-1,handle.worker);blocks.push(...result.blocks);tableRows.push(...result.tableRows);summaryValues.push(...result.summaryValues);}
      }
      document.cleanup();
    }else{
      const image=await loadImage(data);handle=await localWorker();const result=await recognizeImage(image,0,handle.worker);blocks.push(...result.blocks);tableRows.push(...result.tableRows);summaryValues.push(...result.summaryValues);
    }
    return {blocks,tableRows,summaryValues,source:isPdf?'pdf':'image'};
  } finally { if(handle)await handle.close(); }
}
if(require.main===module){const chunks=[];process.stdin.on('data',c=>chunks.push(c));process.stdin.on('end',()=>readInvoice(Buffer.concat(chunks)).then(out=>process.stdout.write(JSON.stringify(out))).catch(error=>{process.stderr.write(error.message);process.exitCode=1;}));}
module.exports={readInvoice};
