const assert=require('node:assert/strict');
const {normalizeServices,getServices}=require('./provider');
const key='test-key-for-unit-test';
assert.deepEqual(normalizeServices({object:[{serviceID:'0',serviceName:'Apple check',servicePrice:0},{id:12,name:'Full check',price:'$0.05'},{id:13,name:key,price:'0.10'},{id:99,name:'Missing price'}]},key),[
{id:0,label:'Apple check',price:'0'},{id:12,label:'Full check',price:'$0.05'}]);
assert.deepEqual(normalizeServices({object:{services:{'25':{name:'Warranty',price:0.02}}}}),[{id:25,label:'Warranty',price:'0.02'}]);
(async()=>{
let called=0;
global.fetch=async(url,options)=>{called++;assert.equal(url,'https://api.ifreeicloud.co.uk');assert.equal(options.body.get('key'),key);assert.equal(options.body.get('accountinfo'),'servicelist');assert.equal(options.body.has('imei'),false);return {ok:true,json:async()=>({success:true,object:[{id:10,name:'Apple',price:'0.1'}]})};};
assert.equal((await getServices(key)).length,1);assert.equal(called,1);
global.fetch=async()=>({ok:true,json:async()=>({success:false,error:key})});
await assert.rejects(getServices(key),e=>!e.message.includes(key));
console.log('OK — catalogue fournisseur, clés masquées, refus des clés invalides et test sans IMEI.');
})().catch(e=>{console.error(e);process.exitCode=1;});
