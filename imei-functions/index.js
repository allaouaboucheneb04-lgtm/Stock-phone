const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {defineSecret,defineString}=require('firebase-functions/params');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
initializeApp();
const db=getFirestore(),secret=defineSecret('IFREEICLOUD_API_KEY');
const shopParam=defineString('IMEI_CHECK_SHOP',{default:''}),servicesParam=defineString('IMEI_CHECK_SERVICES',{default:'[]'});
function validImei(v){return /^\d{15}$/.test(v)&&[...v].reduce((s,x,i)=>{const n=Number(x)*(i%2?2:1);return s+(n>9?n-9:n);},0)%10===0;}
exports.imeiProviderCheck=onCall({region:'us-central1',secrets:[secret],timeoutSeconds:85,maxInstances:2},async r=>{
  if(!r.auth)throw new HttpsError('unauthenticated','Sign in');
  const m=(await db.collection('members').doc(r.auth.uid).get()).data();
  if(!shopParam.value()||m?.role!=='admin'||m.shop!==shopParam.value())throw new HttpsError('permission-denied','IMEI service not enabled for this shop');
  let services;try{services=JSON.parse(servicesParam.value());if(!Array.isArray(services))throw Error();services=services.filter(s=>Number.isInteger(s.id)&&s.id>=0&&typeof s.label==='string'&&typeof s.price==='string').map(s=>({id:s.id,label:s.label.slice(0,100),price:s.price.slice(0,40)}));}catch{throw new HttpsError('failed-precondition','Service configuration invalid');}
  if(r.data.action==='list')return {services};
  const imei=String(r.data.imei||''),id=r.data.service,requestId=String(r.data.requestId||'');
  if(r.data.action!=='check'||!validImei(imei)||!services.some(s=>s.id===id)||! /^[a-f0-9-]{36}$/i.test(requestId))throw new HttpsError('invalid-argument','Invalid IMEI or service');
  const shop=db.collection('stores').doc(m.shop),day=new Date().toISOString().slice(0,10),quota=shop.collection('imeiQuota').doc(day),order=shop.collection('imeiOrders').doc(requestId);
  const existing=await db.runTransaction(async tx=>{const [o,q]=await Promise.all([tx.get(order),tx.get(quota)]);if(o.exists){const prev=o.data();if(prev.imei!==imei||prev.service!==id||prev.uid!==r.auth.uid)throw new HttpsError('permission-denied','Request mismatch');return prev;}
    const n=q.data()?.count||0;if(n>=30)throw new HttpsError('resource-exhausted','Daily limit reached');
    tx.set(quota,{count:n+1});tx.create(order,{imei,service:id,uid:r.auth.uid,status:'submitted',at:new Date().toISOString()});return null;});
  if(existing){if(existing.status==='complete')return {report:existing.report,details:existing.details||null,at:existing.at};throw new HttpsError('failed-precondition','Order already submitted; verify provider account before repeating');}
  try{
    const res=await fetch('https://api.ifreeicloud.co.uk',{method:'POST',body:new URLSearchParams({key:secret.value(),service:String(id),imei}),signal:AbortSignal.timeout(65000),redirect:'error'});
    if(!res.ok)throw Error('provider HTTP error');
    const result=await res.json();if(result.success!==true)throw Error('Provider did not confirm check');
    const report=(typeof result.response==='string'?result.response.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,''):JSON.stringify(result.object||{},null,2)).replaceAll(secret.value(),'[redacted]').slice(0,16000);
    if(!report.trim())throw Error('Empty response');
    let details=null;try{const serialized=JSON.stringify(result.object||null).replaceAll(secret.value(),'[redacted]');if(serialized.length<=16000)details=JSON.parse(serialized);}catch{}
    const at=new Date().toISOString();await order.update({status:'complete',report,details,at});return {report,details,at};
  }catch(e){await order.update({status:'uncertain'});throw new HttpsError('unavailable','Check not confirmed; review provider order history before retrying');}
});