const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {providerRequest,getServices}=require('./provider');
initializeApp();
const db=getFirestore();
function validImei(v){return /^\d{15}$/.test(v)&&[...v].reduce((s,x,i)=>{const n=Number(x)*(i%2?2:1);return s+(n>9?n-9:n);},0)%10===0;}
const fail=(code,message)=>{throw new HttpsError(code,message);};
async function ownerShop(r){
  if(!r.auth)fail('unauthenticated','Sign in');
  const m=(await db.collection('members').doc(r.auth.uid).get()).data();
  if(m?.role!=='admin'||Object.hasOwn(m,'permissions')||typeof m.shop!=='string'||!m.shop||m.shop.includes('/'))fail('permission-denied','Only the store administrator can manage IMEI checks');
  const shop=db.collection('stores').doc(m.shop),record=await shop.get();
  if(!record.exists||record.data()?.pending===true)fail('permission-denied','Store unavailable');
  return shop;
}
exports.imeiProviderCheck=onCall({region:'us-central1',timeoutSeconds:100,maxInstances:2},async r=>{
  const shop=await ownerShop(r),data=r.data||{},config=shop.collection('privateIntegrations').doc('ifreeicloud');
  const stored=(await config.get()).data();
  // Never return or log the key; only return metadata.
  if(data.action==='status')return {configured:typeof stored?.apiKey==='string',updatedAt:stored?.updatedAt||null,serviceCount:stored?.serviceCount||0};
  if(data.action==='configure'){
    const key=typeof data.apiKey==='string'?data.apiKey.trim():'';
    if(key.length<8||key.length>512||/\s|[\x00-\x1f\x7f]/.test(key))fail('invalid-argument','Invalid API key');
    let services;
    try{services=await getServices(key);}catch{fail('failed-precondition','API key rejected or provider catalog unavailable');}
    const updatedAt=new Date().toISOString();
    await config.set({apiKey:key,updatedAt,serviceCount:services.length,configuredBy:r.auth.uid});
    return {configured:true,updatedAt,serviceCount:services.length};
  }
  if(data.action==='disconnect'){await config.delete();return {configured:false};}
  const apiKey=stored?.apiKey;
  if(typeof apiKey!=='string'||!apiKey)fail('failed-precondition','Configure the iFreeiCloud API key in Settings first');
  if(data.action!=='list'&&data.action!=='check')fail('invalid-argument','Unknown action');
  let services;
  try{services=await getServices(apiKey);}catch{fail('unavailable','Unable to retrieve the provider service catalog');}
  if(data.action==='list')return {services};
  const imei=String(data.imei||''),id=data.service,requestId=String(data.requestId||''),service=services.find(s=>s.id===id);
  if(!validImei(imei)||!service||! /^[a-f0-9-]{36}$/i.test(requestId))fail('invalid-argument','Invalid IMEI or service');
  // Ensure a changed provider price cannot silently trigger a charge.
  if(data.expectedPrice!==service.price)fail('failed-precondition','Provider price changed; refresh the service list and confirm the new price');
  const day=new Date().toISOString().slice(0,10),quota=shop.collection('imeiQuota').doc(day),order=shop.collection('imeiOrders').doc(requestId);
  const existing=await db.runTransaction(async tx=>{const [o,q]=await Promise.all([tx.get(order),tx.get(quota)]);if(o.exists){const prev=o.data();if(prev.imei!==imei||prev.service!==id||prev.uid!==r.auth.uid)fail('permission-denied','Request mismatch');return prev;}
    const n=q.data()?.count||0;if(n>=30)fail('resource-exhausted','Daily limit reached');
    tx.set(quota,{count:n+1});tx.create(order,{imei,service:id,uid:r.auth.uid,status:'submitted',at:new Date().toISOString()});return null;});
  if(existing){if(existing.status==='complete')return {report:existing.report,details:existing.details||null,at:existing.at};fail('failed-precondition','Order already submitted; verify provider account before repeating');}
  try{
    const result=await providerRequest(apiKey,{service:String(id),imei},65000);
    const structured=result.object&&typeof result.object==='object'?result.object:result.response&&typeof result.response==='object'?result.response:null;
    const report=(typeof result.response==='string'?result.response.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,''):structured?JSON.stringify(structured,null,2):'').replaceAll(apiKey,'[redacted]').slice(0,16000);
    if(!report.trim())throw Error('Empty response');
    let details=null;try{const serialized=JSON.stringify(structured).replaceAll(apiKey,'[redacted]');if(serialized.length<=16000)details=JSON.parse(serialized);}catch{}
    const at=new Date().toISOString();await order.update({status:'complete',report,details,at});return {report,details,at};
  }catch{await order.update({status:'uncertain'});fail('unavailable','Check not confirmed; review provider order history before retrying');}
});
