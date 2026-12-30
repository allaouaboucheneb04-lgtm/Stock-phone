let loading,reader;
export async function loadZXing(){
 if(globalThis.ZXing)return globalThis.ZXing;
 if(!loading)loading=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=new URL('./vendor/zxing.min.js',import.meta.url).href;s.onload=()=>globalThis.ZXing?resolve(globalThis.ZXing):reject(Error('Décodeur absent'));s.onerror=()=>reject(Error('Décodeur indisponible'));document.head.append(s);}).catch(e=>{loading=null;throw e;});
 return loading;
}
export async function decodeCanvas(canvas){
 const z=await loadZXing();
 if(!reader){reader=new z.MultiFormatReader();if(z.DecodeHintType){const hints=new Map([[z.DecodeHintType.TRY_HARDER,true]]);reader.setHints?.(hints);}}
 try{return (reader.decodeWithState||reader.decode).call(reader,new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas)))).getText();}
 finally{reader.reset?.();}
}
export function validIMEI(value){
 if(!/^\d{15}$/.test(value))return false;
 return [...value].reduce((sum,c,i)=>{const n=Number(c)*(i%2?2:1);return sum+(n>9?n-9:n);},0)%10===0;
}
const clean=value=>String(value??'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g,'').trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
export function scanCandidates(raw){
 const value=clean(raw);if(!value||value.length>4096)return [];
 const found=[];
 const add=(v,kind)=>{v=clean(v);if(kind==='imei'){v=v.replace(/[\s-]/g,'');if(!/^\d{15}$/.test(v))return;}else if(!/^[a-z0-9][a-z0-9-]{5,39}$/i.test(v)||(/^\d+$/.test(v)))return;
 if(!found.some(x=>x.code.toUpperCase()===v.toUpperCase()))found.push({code:v,kind,valid:kind==='imei'?validIMEI(v):null});};
 const keyKind=k=>/^(imei(?:[ _-]?[12])?)$/i.test(k)?'imei':/^(serial(?:[ _-]?(?:number|no))?|s\/n|sn)$/i.test(k)?'serial':null;
 const visit=(obj,depth=0)=>{if(!obj||typeof obj!=='object'||depth>4)return;for(const [k,v] of Object.entries(obj)){const kind=keyKind(k);if(kind&&(typeof v==='string'||Number.isSafeInteger(v)))add(v,kind);else if(v&&typeof v==='object')visit(v,depth+1);}};
 if(/^[{\[]/.test(value)){try{visit(JSON.parse(value));}catch{}}
 if(/^https?:\/\//i.test(value)){try{for(const [k,v] of new URL(value).searchParams){const kind=keyKind(k);if(kind)add(v,kind);}}catch{}return found;}
 for(const m of value.matchAll(/\bIMEI(?:[ _-]?[12](?!\d))?\s*[:=#-]?\s*((?:\d[ -]?){14}\d)(?![ -]?\d)/gi))add(m[1],'imei');
 for(const m of value.matchAll(/(?:\bserial(?:[ _-]?(?:number|no))?|\bS\/N|\bSN)\s*[:=#]\s*([a-z0-9-]{6,40})\b/gi))add(m[1],'serial');
 if(found.length)return found;
 if(/^(?:\d[ -]?){14}\d$/.test(value))add(value,'imei');
 else if(/^[a-z0-9][a-z0-9-]{5,39}$/i.test(value)&&!/^\d+$/.test(value))add(value,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)?'id':'serial');
 return found;
}
export function identityMatches(item,code){
 const c=clean(code).toUpperCase();if(!c)return false;
 return [item.id,item.imei,item.imei2,item.serial,item.attributes?.imei2].some(v=>v!=null&&clean(v).toUpperCase()===c);
}
export async function decodeFrame(video,canvas,detector,iteration=0){
 if(detector){try{const codes=await detector.detect(video);const values=codes.flatMap(c=>scanWithDetails(c.rawValue));if(values.length)return values;}catch{}}
 const w=video.videoWidth||video.naturalWidth||video.width,h=video.videoHeight||video.naturalHeight||video.height;if(!w||!h)return [];
 // Alternate full frame and central crop for small, dense phone-box codes.
 const crop=iteration%3===1?.72:1,sw=Math.round(w*crop),sh=Math.round(h*crop);
 canvas.width=Math.min(sw,iteration%3===2?1920:1440);canvas.height=Math.round(sh*canvas.width/sw);
 canvas.getContext('2d',{willReadFrequently:true}).drawImage(video,(w-sw)/2,(h-sh)/2,sw,sh,0,0,canvas.width,canvas.height);
 try{return scanWithDetails(await decodeCanvas(canvas));}catch{return [];}
}
export async function nativeDetector(){
 if(!('BarcodeDetector' in globalThis))return null;
 try{const formats=['qr_code','code_128','code_39','code_93','ean_13','ean_8','data_matrix','pdf417','aztec','itf','upc_a','upc_e'];const supported=typeof BarcodeDetector.getSupportedFormats==='function'?await BarcodeDetector.getSupportedFormats():formats;const use=formats.filter(x=>supported.includes(x));return use.length?new BarcodeDetector({formats:use}):null;}catch{return null;}
}

// Only explicitly supplied characteristics; never infer battery health or grade from IMEI.
const specAliases={
 name:['name','model','modelname','devicemodel','productname','productdescription','modele','produit','device','modeldescription'],
 storage:['storage','capacity','capacite','stockage','memory','storagecapacity','devicecapacity'],
 color:['color','colour','couleur','devicecolor','devicecolour'],
 battery:['battery','batteryhealth','batterycapacity','batterypercentage','maxcapacity','maximumcapacity','batterie','etatbatterie','santebatterie','capacitemaximale','bh'],
 grade:['grade','cosmeticgrade','devicegrade','conditiongrade','qualitygrade'],
 cycles:['cycles','cyclecount','batterycycles','nombredecycles','batterycyclecount'],
 box:['box','packaging','boite'],condition:['condition','devicecondition','etat','etatdutelephone'],
 replacement:['batteryreplaced','batteryreplacement','replacement','batterieremplacee'],
 serial:['serial','serialnumber','sn','numerodeserie']
};
const normKey=v=>String(v).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const specKeys=new Map(Object.entries(specAliases).flatMap(([k,a])=>a.map(v=>[v,k])));
export function normalizeDeviceSpecs(input){
 const out={}, conflicts=new Set();
 const add=(key,value)=>{
  const k=specKeys.get(normKey(key));if(!k||!['string','number','boolean'].includes(typeof value))return;
  let v=clean(value);if(!v||/^(unknown|n\/a|null|undefined|non vérifié|inconnu|not available|-)$/i.test(v))return;
  if(k==='battery'){const m=v.match(/^(\d{1,3})\s*%?$/);if(!m||+m[1]>100)return;v=String(+m[1]);}
  if(k==='cycles'){if(!/^\d{1,6}$/.test(v))return;v=String(+v);}
  if(k==='grade'){v=v.toUpperCase();if(!/^(A\+|A|B|C)$/.test(v))return;}
  if(k==='box'){v=({sealed:'sealed',scellee:'sealed',open:'open',ouverte:'open',none:'none',sansboite:'none',nobox:'none'})[normKey(v)];if(!v)return;}
  if(k==='condition'){v=({new:'Neuf',neuf:'Neuf',used:'Occasion',occasion:'Occasion',refurbished:'Reconditionné',reconditionne:'Reconditionné',areparer:'À réparer',repair:'À réparer'})[normKey(v)];if(!v)return;}
  if(k==='replacement'){v=({yes:'yes',oui:'yes',true:'yes',no:'no',non:'no',false:'no'})[normKey(v)];if(!v)return;}
  if(v.length>(k==='name'?150:60)||/[;\r\n]/.test(v))return;
  if(out[k]!==undefined&&out[k]!==v)conflicts.add(k);else out[k]=v;
 };
 const walk=(obj,depth=0)=>{if(!obj||typeof obj!=='object'||depth>4||Array.isArray(obj))return;for(const [k,v] of Object.entries(obj)){if(v&&typeof v==='object')walk(v,depth+1);else add(k,v);}};
 if(typeof input==='object')walk(input);
 else {
  const raw=clean(input);if(raw.length>4096)return {};
  if(/^\{/.test(raw)){try{walk(JSON.parse(raw));}catch{}}
  else if(/^https?:\/\//i.test(raw)){try{for(const [k,v] of new URL(raw).searchParams)add(k,v);}catch{}}
  else for(const line of raw.split(/[\r\n;|]+/)){const m=line.match(/^\s*([^:=]{1,65})\s*[:=]\s*(.+)$/);if(m)add(m[1],m[2]);}
 }
 for(const k of conflicts)delete out[k];
 if(out.box==='sealed'){delete out.battery;delete out.cycles;delete out.replacement;}
 return out;
}
export function scanWithDetails(raw){
 const candidates=scanCandidates(raw),specs=normalizeDeviceSpecs(raw);
 // Do not attach shared specifications to QR lists of unrelated devices.
 if(candidates.filter(x=>x.kind==='imei').length>2||candidates.filter(x=>x.kind==='serial').length>1||/^\s*\[/.test(String(raw)))return candidates;
 const labelledPair=/imei[ _-]?2|secondaryimei/i.test(String(raw));
 if(candidates.filter(x=>x.kind==='imei').length>1&&!labelledPair)return candidates;
 if(!Object.keys(specs).length&&candidates.length<2)return candidates;
 return candidates.map(x=>({...x,details:{...specs,...(x.kind==='imei'?{imei2:candidates.find(y=>y.kind==='imei'&&y.code!==x.code&&y.valid)?.code}:{}),serial:candidates.find(y=>y.kind==='serial')?.code||specs.serial}}));
}
