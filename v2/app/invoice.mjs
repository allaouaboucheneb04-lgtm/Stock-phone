// Client-only invoice parsing. Never upload PDF contents to the database.
let pdfWorkerURL;
export async function extractPDF(file){
 if(!file||file.size>10*1024*1024)throw Error('PDF limité à 10 Mo.');
 const pdfjs=await import('./vendor/pdf.min.mjs');
 if(!pdfWorkerURL){
  const res=await fetch(new URL('./vendor/pdf.worker.min.mjs.gz',import.meta.url));
  if(!res.ok||!res.body||!globalThis.DecompressionStream)throw Error('Lecteur PDF indisponible sur cet appareil.');
  const stream=res.body.pipeThrough(new DecompressionStream('gzip'));
  pdfWorkerURL=URL.createObjectURL(await new Response(stream,{headers:{'Content-Type':'text/javascript'}}).blob());
 }
 pdfjs.GlobalWorkerOptions.workerSrc=pdfWorkerURL;
 const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true,disableFontFace:true}).promise;
 try{
  if(doc.numPages>30)throw Error('PDF limité à 30 pages.');
  const lines=[];
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n), content=await page.getTextContent();let y=null,line=[];
   for(const item of content.items){if(!('str' in item))continue;const nextY=item.transform[5];if(y!==null&&Math.abs(nextY-y)>2&&line.length){lines.push(line.join(' '));line=[];}line.push(item.str);y=nextY;if(item.hasEOL){lines.push(line.join(' '));line=[];y=null;}}
   if(line.length)lines.push(line.join(' '));
  }
  return lines.join('\n');
 }finally{await doc.destroy();}
}
// Only suggest rows with an explicit IMEI and a plausible written price.
// The user must review all fields; no currency or missing price is inferred.
export function suggestRows(text,currency=''){
 return text.split(/\n/).flatMap(line=>{
  const imei=line.match(/(?:^|\D)(\d{15})(?!\d)/),price=line.trim().match(/(?:^|\s)(\d+(?:[.,]\d{1,2})?)\s*(?:CAD|DZD|USD|EUR|\$|DA)?\s*$/i);
  if(!imei||!price||price[1]===imei[1])return [];
  const name=line.slice(0,imei.index).trim().replace(/[;\r\n]/g,' ')||'Téléphone';
  const secondary=line.match(/\bIMEI\s*2\s*[:#-]?\s*(\d{15})(?!\d)/i)?.[1];
  return [[name,'Téléphone',imei[1],'','1',price[1],currency,'0','DZD',...(secondary&&secondary!==imei[1]?[secondary]:[])].join(';')];
 }).join('\n');
}
const minor=v=>{if(!/^\d+(?:[.,]\d{1,2})?$/.test(v))throw Error('Montant invalide : '+v);const [n,f='']=v.replace(',','.').split('.');return (BigInt(n)*100n+BigInt((f+'00').slice(0,2))).toString();};
export function parseInvoiceRows(text){
 const lines=text.split(/\r?\n/).filter(x=>x.trim()&&!x.trim().startsWith('#'));
 if(!lines.length||lines.length>100)throw Error('Entre 1 et 100 lignes à vérifier.');
 const serials=new Set();
 return lines.map((line,index)=>{
  const cols=line.split(';').map(x=>x.trim());if(![9,10].includes(cols.length))throw Error('Ligne '+(index+1)+' : 9 champs, plus IMEI2 facultatif, séparés par ; requis.');
  const [name,category,imei,serial,quantity,cost,currency,transport,transportCurrency,imei2='']=cols;
  if(!name||!category||!/^\d+(?:\.\d{1,3})?$/.test(quantity)||Number(quantity)<=0||!/^[A-Z]{3}$/.test(currency)||!/^[A-Z]{3}$/.test(transportCurrency))throw Error('Ligne '+(index+1)+' : produit, quantité ou devise invalide.');
  if(imei&&!/^\d{15}$/.test(imei)||(imei||serial)&&Number(quantity)!==1)throw Error('Ligne '+(index+1)+' : IMEI/série invalide.');
  if(imei2&&(!imei||!/^\d{15}$/.test(imei2)||imei2===imei||Number(quantity)!==1))throw Error('Ligne '+(index+1)+' : IMEI2 distinct et IMEI1 requis.');
  for(const id of [imei,imei2,serial].filter(Boolean)){if(serials.has(id))throw Error('Identifiant en double : '+id);serials.add(id);}
  return {name,category,imei,serial,quantity,tracking:imei||serial?'serial':'quantity',purchase_currency:currency,purchase_cost_minor:minor(cost),transport_currency:transportCurrency,transport_cost_minor:minor(transport),attributes:imei2?{imei2}:{}};
 });
}
