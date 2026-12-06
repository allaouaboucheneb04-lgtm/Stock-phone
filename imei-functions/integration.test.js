const assert=require('node:assert/strict');
const Module=require('node:module');
const data=new Map([
['members/owner',{role:'admin',shop:'one'}],
['members/employee',{role:'employee',shop:'one'}],
['members/limited',{role:'admin',shop:'one',permissions:[]}],
['members/other',{role:'admin',shop:'two'}],
['stores/one',{name:'One'}],['stores/two',{name:'Two'}]
]);
const ref=path=>({collection:name=>ref(path+'/'+name),doc:id=>ref(path?path+'/'+id:id),
 get:async()=>({exists:data.has(path),data:()=>data.get(path)}),
 set:async value=>{data.set(path,value)},delete:async()=>{data.delete(path)}});
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const orig=Module._load;
Module._load=function(name,...args){
 if(name==='firebase-functions/v2/https')return {onCall:(_,handler)=>handler,HttpsError};
 if(name==='firebase-admin/app')return {initializeApp(){}};
 if(name==='firebase-admin/firestore')return {getFirestore:()=>({collection:name=>ref(name)})};
 return orig.call(this,name,...args);
};
const {imeiProviderCheck:call}=require('./index');Module._load=orig;
const key='unit-test-secret-123';
let providerCalls=0;
global.fetch=async(_,opts)=>{providerCalls++;assert.equal(opts.body.has('imei'),false);return {ok:true,json:async()=>opts.body.get('key')===key?{success:true,object:[{id:3,name:'Details',price:0.02}]}:{success:false,error:key}}};
const run=(uid,action,fields={})=>call({auth:{uid},data:{action,...fields}});
(async()=>{
 await assert.rejects(call({data:{action:'status'}}),e=>e.code==='unauthenticated');
 await assert.rejects(run('employee','configure',{apiKey:key}),e=>e.code==='permission-denied');
 await assert.rejects(run('limited','configure',{apiKey:key}),e=>e.code==='permission-denied');
 assert.equal(providerCalls,0);
 assert.equal((await run('owner','status')).configured,false);
 const configured=await run('owner','configure',{apiKey:key});
 assert.ok(configured.configured);assert.ok(!JSON.stringify(configured).includes(key));
 assert.equal(data.get('stores/one/privateIntegrations/ifreeicloud').apiKey,key);
 assert.equal((await run('other','status')).configured,false);
 assert.ok(!JSON.stringify(await run('owner','status')).includes(key));
 assert.deepEqual((await run('owner','list')).services,[{id:3,label:'Details',price:'0.02'}]);
 await assert.rejects(run('owner','configure',{apiKey:'wrong-test-key'}),e=>e.code==='failed-precondition'&&!e.message.includes(key));
 assert.equal(data.get('stores/one/privateIntegrations/ifreeicloud').apiKey,key);
 await assert.rejects(run('owner','check',{imei:'490154203237518',service:3,requestId:'11111111-1111-1111-1111-111111111111',expectedPrice:'0.01'}),e=>e.code==='failed-precondition');
 await run('owner','disconnect');assert.equal((await run('owner','status')).configured,false);
 console.log('OK — accès réservés au propriétaire, isolation magasins, clé non renvoyée, remplacement invalide protégé, tarif modifié bloqué, déconnexion.');
})().catch(e=>{console.error(e);process.exitCode=1;});
