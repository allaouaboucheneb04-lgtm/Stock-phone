// iFreeiCloud PHP API. Metadata requests do not submit an IMEI order.
const ENDPOINT='https://api.ifreeicloud.co.uk';
async function providerRequest(apiKey,params,timeout=15000){
  const res=await fetch(ENDPOINT,{method:'POST',body:new URLSearchParams({key:apiKey,...params}),signal:AbortSignal.timeout(timeout),redirect:'error'});
  if(!res.ok)throw Error('provider unavailable');
  const result=await res.json();
  if(result?.success!==true)throw Error('provider rejected request');
  return result;
}
function normalizeServices(result,key=''){
  const services=new Map();
  function clean(v,max){return (typeof v==='string'||typeof v==='number')?String(v).trim().slice(0,max):'';}
  function walk(node,depth=0,implicitId=''){
    if(!node||typeof node!=='object'||depth>4)return;
    if(Array.isArray(node)){for(const v of node)walk(v,depth+1);return;}
    const fields=Object.fromEntries(Object.entries(node).map(([k,v])=>[k.toLowerCase().replace(/[^a-z0-9]/g,''),v]));
    const idRaw=clean(fields.id??fields.serviceid??fields.service??implicitId,20);
    const label=clean(fields.name??fields.servicename??fields.label??fields.title,120);
    const price=clean(fields.price??fields.serviceprice??fields.cost??fields.credit,48);
    if(/^\d+$/.test(idRaw)&&Number.isSafeInteger(Number(idRaw))&&label&&price&&(!key||(!label.includes(key)&&!price.includes(key)))){
      const id=Number(idRaw);services.set(id,{id,label,price});return;
    }
    for(const [k,v] of Object.entries(node))if(v&&typeof v==='object')walk(v,depth+1,/^\d+$/.test(k)?k:'');
  }
  walk(result.object??(typeof result.response==='object'?result.response:null));
  return [...services.values()].slice(0,500);
}
async function getServices(apiKey){
  const result=await providerRequest(apiKey,{accountinfo:'servicelist'});
  const services=normalizeServices(result,apiKey);
  if(!services.length)throw Error('no usable services');
  return services;
}


const providerKeys={
 brand:['brand','manufacturer','make'],model:['model','devicemodel','modelname','productname','productdescription','devicename','modeldescription','device','productmodel','modelnumber'],
 capacity:['capacity','storage','memory','storagecapacity','memorycapacity','devicestorage','devicecapacity'],color:['color','colour','devicecolor','devicecolour'],serial:['serial','serialnumber','sn'],imei:['imei','imei1','imeinumber'],imei2:['imei2','secondaryimei','imei2number','digitalimei'],
 battery:['batteryhealth','batterypercentage','batteryhealthpercentage','maxcapacity','maximumcapacity'],grade:['grade','cosmeticgrade','devicegrade','conditiongrade'],cycles:['cycles','cyclecount','batterycycles','batterycyclecount'],batteryreplaced:['batteryreplaced','batteryreplacement'],
 icloud:['findmyiphone','findmy','fmi','fmip','icloud','icloudstatus','activationlock','activationlockstatus','fmionoff','fmistatus','findmyiphonestatus','findmystatus','icloudlock','icloudlockstatus'],blacklist:['blacklist','blackliststatus','blacklisted','gsma','gsmablackliststatus','blacklistcheck','gsmablacklist','loststolenstatus'],sim:['simlock','simlockstatus','carrierlock','networklock','simlocked','networklockstatus','carrierlockstatus'],carrier:['carrier','originalcarrier','lockedcarrier','network','soldby','carriername'],mdm:['mdm','mdmstatus','mdmlock','mdmlockstatus'],activation:['activationstatus','activated','activation'],warranty:['warranty','warrantystatus','warrantyexpiry','warrantyexpiration','coverage','servicecoverage','warrantycoverage'],purchaseDate:['purchasedate','estimatedpurchasedate'],purchaseCountry:['purchasecountry','countryofpurchase'],replacement:['replacedstatus','replacementstatus','replaced'],refurbished:['refurbished','refurbishedstatus']
};
function parseProviderDetails(object,report=''){
 const result={},keys=new Map(Object.entries(providerKeys).flatMap(([field,aliases])=>aliases.map(alias=>[alias,field])));
 function add(key,value){
  const field=keys.get(String(key).toLowerCase().replace(/[^a-z0-9]/g,''));
  if(!field||typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')return;
  const v=String(value).trim().slice(0,300);
  if(!v||/^(unknown|n\/a|null|undefined|not available|non vérifié|not checked|no data|-)$/i.test(v))return;
  if(field==='imei'||field==='imei2'){if(!isValidImei(normalizeImei(v)))return;result[field]=normalizeImei(v);return;}
  if(!Object.hasOwn(result,field))result[field]=v;
 }
 function walk(value,depth=0){if(!value||typeof value!=='object'||depth>5)return;for(const [key,v] of Object.entries(value).slice(0,100)){if(v&&typeof v==='object')walk(v,depth+1);else add(key,v);}}
 walk(object);
 const raw=String(report||'').slice(0,16000).replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ');try{walk(JSON.parse(raw));}catch{}
 for(const line of raw.split(/\r?\n/)){const m=line.match(/^\s*([^:]{1,65}):\s*(.+)$/);if(m)add(m[1],m[2]);}
 // Certains rapports incluent la capacité et la couleur dans la description
 // commerciale. Ne les extraire que si elles figurent dans le texte reçu.
 if(result.model){
  const model=result.model;
  if(!result.brand&&/\b(?:iPhone|iPad|iPod|Apple Watch)\b/i.test(model))result.brand='Apple';
  const capacity=model.match(/(?<!\d)(\d{1,4})\s*(GB|TB|GO|TO)\b/i);
  if(!result.capacity&&capacity)result.capacity=capacity[1]+' '+capacity[2].toUpperCase();
  const color=model.match(/\b(?:deep purple|space black|space gray|space grey|midnight green|pacific blue|sierra blue|alpine green|natural titanium|black titanium|white titanium|blue titanium|desert titanium|rose gold|jet black|product red|midnight|starlight|silver|gold|black|white|blue|green|pink|purple|yellow|red|orange|teal)\b/i);
  if(!result.color&&color)result.color=color[0];
 }
 return result;
}


const cors={'Access-Control-Allow-Origin':'https://allaouaboucheneb04-lgtm.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
const response=(status,data)=>new Response(JSON.stringify(data),{status,headers:cors});
const url=Deno.env.get('SUPABASE_URL')!, secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const normalizeImei=(v)=>String(v??'').replace(/\D/g,'');
const isValidImei=v=>/^\d{15}$/.test(v)&&[...v].reduce((s,x,i)=>{const n=Number(x)*(i%2?2:1);return s+(n>9?n-9:n)},0)%10===0;
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function cryptoKey(){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode('stock-phone-imei-v1:'+secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
async function encrypt(v,uid){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(uid)},await cryptoKey(),new TextEncoder().encode(v));return b64(iv)+'.'+b64(new Uint8Array(data));}
async function decrypt(v,uid){const [iv,data]=v.split('.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv),additionalData:new TextEncoder().encode(uid)},await cryptoKey(),un64(data)));}
async function db(path,method='GET',body=undefined,prefer='return=representation'){const r=await fetch(url+'/rest/v1/'+path,{method,headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error('db:'+r.status);return method==='GET'||prefer.includes('representation')?await r.json():null;}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return response(405,{error:'Méthode invalide'});
 try{
  const auth=req.headers.get('authorization'),apikey=req.headers.get('apikey');if(!auth||!apikey||!secret)return response(401,{error:'Connexion requise'});
  const headers={Authorization:auth,apikey,'Content-Type':'application/json'};
  const user=await fetch(url+'/auth/v1/user',{headers});if(!user.ok)return response(401,{error:'Connexion requise'});const uid=(await user.json()).id;
  const home=await fetch(url+'/rest/v1/rpc/stock_phone_v2',{method:'POST',headers,body:JSON.stringify({op:'home',d:{},k:null})});if(!home.ok)return response(403,{error:'Accès refusé'});
  const h=await home.json();if(!h.enterprises?.some(e=>e.role==='owner'))return response(403,{error:'Propriétaire requis'});
  const data=await req.json(),query='sp_imei_config?user_id=eq.'+uid;
  if(data.action==='configure'){
   const key=typeof data.apiKey==='string'?data.apiKey.trim():'';if(key.length<8||key.length>512||/\s|[\x00-\x1f\x7f]/.test(key))return response(400,{error:'Clé API invalide'});
   let services;try{services=await getServices(key)}catch{return response(422,{error:'Clé refusée ou catalogue indisponible'})}
   await db('sp_imei_config','POST',{user_id:uid,encrypted_key:await encrypt(key,uid),updated_at:new Date().toISOString()},'resolution=merge-duplicates,return=representation');
   return response(200,{services});
  }
  const config=(await db(query+'&select=encrypted_key'))[0];if(!config)return response(200,{configured:false,services:[]});
  if(data.action==='disconnect'){await db(query,'DELETE',undefined,'return=minimal');return response(200,{configured:false});}
  const key=await decrypt(config.encrypted_key,uid);
  if(data.action==='list')return response(200,{configured:true,services:await getServices(key)});
  const imei=String(data.imei||''),id=data.service;
  if(data.action!=='check'||!isValidImei(imei)||!Number.isSafeInteger(id))return response(400,{error:'IMEI ou service invalide'});
  const order='sp_imei_orders?user_id=eq.'+uid+'&imei=eq.'+imei+'&service=eq.'+id;
  const previous=(await db(order))[0];if(previous)return previous.status==='complete'?response(200,{details:previous.details,cached:true}):response(409,{error:'Vérification déjà envoyée. Consulte le fournisseur avant de réessayer.'});
  const service=(await getServices(key)).find(s=>s.id===id);if(!service||service.price!==data.expectedPrice)return response(409,{error:'Tarif modifié. Recharge la liste des services.'});
  const day=new Date().toISOString().slice(0,10);
  const slots=await db('sp_imei_orders?user_id=eq.'+uid+'&day=eq.'+day+'&select=slot');
  const slot=Array.from({length:30},(_,i)=>i+1).find(i=>!slots.some(s=>s.slot===i));if(!slot)return response(429,{error:'Limite de 30 vérifications par jour atteinte.'});
  try{await db('sp_imei_orders','POST',{user_id:uid,imei,service:id,day,slot,status:'submitted'});}catch{return response(409,{error:'Vérification concurrente ou déjà envoyée. Réessaie uniquement après vérification.'});}
  try{
   const r=await providerRequest(key,{service:String(id),imei},65000);
   const structured=r.object&&typeof r.object==='object'?r.object:r.response&&typeof r.response==='object'?r.response:null;
   const raw=typeof r.response==='string'?r.response:'';
   const parsed=parseProviderDetails(structured,raw);
   if((parsed.imei||parsed.imei2)&&![parsed.imei,parsed.imei2].includes(imei))throw Error('identity mismatch');
   const details=Object.fromEntries(Object.entries(parsed).filter(([k,v])=>['brand','model','capacity','color','serial','imei','imei2','battery','grade','cycles','batteryreplaced'].includes(k)&&!String(v).includes(key)));
   await db(order,'PATCH',{status:'complete',details},'return=minimal');return response(200,{details,cached:false});
  }catch{await db(order,'PATCH',{status:'uncertain'},'return=minimal');return response(502,{error:'Résultat non confirmé. Vérifie le compte iFreeiCloud avant une nouvelle commande.'});}
 }catch{return response(503,{error:'Service IMEI indisponible.'});}
});
