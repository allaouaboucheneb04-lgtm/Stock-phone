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
module.exports={providerRequest,normalizeServices,getServices};
