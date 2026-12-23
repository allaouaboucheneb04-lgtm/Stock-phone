import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { bulkPriceAmount, bulkPriceCurrency, bulkPriceEligible, bulkPriceSnapshot, planBulkPrices } from './core.mjs';
const t='2026-12-23T10:00:00.000Z';
const base={brand:'Apple',model:'iPhone 16 Pro Max',imei2:'',capacity:'256 Go',status:'stock',purchasePrice:500,listPrice:700,updatedAt:t,physicalCountry:'CA',route:'CA_CA'};
const ca={...base,id:'ca',imei:'490154203237518'};
const reserved={...base,id:'reserve',imei:'356938035643809',status:'reserve',listPrice:800};
const imported={...base,id:'imported',imei:'352099001761481',route:'CA_DZ',physicalCountry:'DZ',listPrice:160000};
const local={...base,id:'local',imei:'353918052261128',route:'DZ_DZ',physicalCountry:'DZ',purchasePrice:100000,listPrice:160000};
const sold={...ca,id:'sold',status:'sold',salePrice:900};
const transit={...ca,id:'transit',status:'transit',route:'CA_DZ'};
const transferred={...ca,id:'transferred',remittanceId:'old'};
const phones=[ca,reserved,imported,local,sold,transit,transferred];
const admin={uid:'u',shop:'s',role:'admin',workCountry:'CA',email:'test@example.test'};
assert.deepEqual(phones.filter(p=>bulkPriceEligible(p,'CA')).map(p=>p.id),['ca','reserve']);
assert.deepEqual(phones.filter(p=>bulkPriceEligible(p,'DZ')).map(p=>p.id),['imported','local']);
assert.equal(bulkPriceCurrency(imported,'purchasePrice'),'CAD');assert.equal(bulkPriceCurrency(imported,'listPrice'),'DZD');
assert.equal(bulkPriceCurrency(local,'purchasePrice'),'DZD');assert.equal(bulkPriceCurrency(ca,'listPrice'),'CAD');
assert.equal(bulkPriceAmount('735,40'),735.4);assert.equal(bulkPriceAmount('0'),0);
for(const value of ['',' ','-1','1e3','1.234','abc','10000000001','Infinity'])assert.throws(()=>bulkPriceAmount(value),/bulk-price-amount/);
const request=(ps,field,currency,amount,scope='')=>({field,currency,scope,amount,reason:'Test',snapshots:ps.map(p=>bulkPriceSnapshot(p,field))});
const sale=request([ca,reserved],'listPrice','CAD','750,50','CA');
const salePlan=planBulkPrices(phones,sale,admin);
assert.deepEqual(salePlan.changes.map(x=>[x.before,x.after]),[[700,750.5],[800,750.5]]);
assert.equal(ca.listPrice,700,'plan is read-only');
const dz=planBulkPrices(phones,request([imported,local],'listPrice','DZD',180000,'DZ'),admin);
assert.equal(dz.changes.length,2);
assert.throws(()=>planBulkPrices(phones,request([imported,local],'purchasePrice','CAD',600,'DZ'),admin),/bulk-price-currency/);
assert.throws(()=>planBulkPrices(phones,request([sold],'listPrice','CAD',600),admin),/bulk-price-changed/);
assert.throws(()=>planBulkPrices(phones,request([transit],'purchasePrice','CAD',600),admin),/bulk-price-changed/);
assert.throws(()=>planBulkPrices(phones,request([transferred],'listPrice','CAD',600),admin),/bulk-price-changed/);
assert.throws(()=>planBulkPrices(phones,request([ca],'listPrice','CAD',600,'DZ'),admin),/bulk-price-changed/);
assert.throws(()=>planBulkPrices(phones,sale,{...admin,role:'employee'}),/bulk-price-access/);
assert.throws(()=>planBulkPrices([{...ca,status:'sold'},...phones.slice(1)],sale,admin),/bulk-price-changed/);
assert.throws(()=>planBulkPrices([{...ca,listPrice:999},...phones.slice(1)],sale,admin),/bulk-price-changed/);
assert.throws(()=>planBulkPrices(phones,{...sale,snapshots:[sale.snapshots[0],sale.snapshots[0]]},admin),/bulk-price-selection/);
assert.throws(()=>planBulkPrices(phones,{...sale,snapshots:Array.from({length:151},(_,i)=>({...sale.snapshots[0],id:String(i)}))},admin),/bulk-price-selection/);
assert.equal(planBulkPrices(phones,request([ca],'listPrice','CAD',700),admin).changes.length,0);
// Run the actual persistence function against a transaction stub: only the chosen
// price and updatedAt are written, plus independent auditable history records.
const store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
const fn=store.slice(store.indexOf('export async function commitBulkPrices('),store.indexOf('\nexport async function commitCashEvent')).replace('export async function','async function');
let writes=[],transactions=0,freshPhones=phones;
const env={access:admin,version:{dataset:'test',revision:8},listData:async()=>({phones:freshPhones,events:[]}),planBulkPrices,crypto:{randomUUID:()=> 'batch'},group:(d,c)=>d+'/'+c,sdk:{doc:(path,id)=>path+'/'+id},change:async (expected,dataset,write)=>{transactions++;assert.equal(expected.revision,8);await write({update:(path,data)=>writes.push({op:'update',path,data}),set:(path,data)=>writes.push({op:'set',path,data})});}};
vm.runInNewContext(fn+'\nthis.commitBulkPrices=commitBulkPrices;',env);
const result=await env.commitBulkPrices(sale);
assert.equal(result.count,2);assert.equal(transactions,1);assert.equal(writes.length,4);
const updates=writes.filter(w=>w.op==='update');
assert.deepEqual(updates.map(w=>w.path),['test/phones/ca','test/phones/reserve']);
for(const u of updates){assert.deepEqual(Object.keys(u.data).sort(),['listPrice','updatedAt']);assert.equal(u.data.listPrice,750.5);}
const audit=writes.filter(w=>w.op==='set');
assert.ok(audit.every(w=>w.path.startsWith('test/events/')&&w.data.bulkPriceBatchId==='batch'&&w.data.actorUid==='u'));
assert.equal(audit[0].data.correctionFields.listPrice.before,700);assert.equal(audit[0].data.correctionFields.listPrice.after,750.5);
assert.ok(!writes.some(w=>/\/sales\/|\/catalog\//.test(w.path)));
writes=[];freshPhones=[{...ca,status:'sold'},...phones.slice(1)];
await assert.rejects(()=>env.commitBulkPrices(sale),/bulk-price-changed/);assert.equal(writes.length,0);assert.equal(transactions,1);
freshPhones=phones;const buy=await env.commitBulkPrices(request([ca],'purchasePrice','CAD','650.75','CA'));assert.equal(buy.count,1);
assert.deepEqual(Object.keys(writes.find(w=>w.op==='update').data).sort(),['purchasePrice','updatedAt']);
console.log('OK — prix groupés, CAD/DZD, achat/vente prévue, protections, concurrence, transaction et historique.');

// Execute the real UI controller with a small DOM stand-in. Browser rendering is
// tested separately when Chromium is installed; this verifies the interactions.
const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const ui=app.slice(app.indexOf('function wireBulkPrices(){'),app.indexOf('function eventSummary(value,event)'));
class NodeStub{
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.attrs={};this.scrollTop=0;this.nodes={};}
  replaceChildren(...nodes){this.children=[];if(this.tag==='select')this.value='';this.append(...nodes);}
  append(...nodes){for(const n of nodes){if(this.tag==='select'&&!this.children.length)this.value=n.value;this.children.push(n);}}
  insertAdjacentHTML(){}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  addEventListener(){}
  get options(){return this.children;}
  set innerHTML(value){this.markup=value;for(const m of value.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*>/g))this.nodes['#'+m[2]]=new NodeStub(m[1]);}
  querySelector(selector){return this.nodes[selector]||null;}
  querySelectorAll(){return Object.values(this.nodes).filter(n=>['button','input','select'].includes(n.tag));}
}
const trigger=new NodeStub('button');let dialog,requests=[],confirmations=0,closed=false;
const uiEnv={
  $:s=>s==='#bulk-price-open'?trigger:null,
  document:{createElement:tag=>new NodeStub(tag),createTextNode:text=>text,body:{append:d=>dialog=d}},
  boxMessage:fr=>fr,esc:s=>String(s),money:(value,unit)=>Number(value||0).toFixed(2)+' '+unit,
  phoneLabel:p=>p.brand+' '+p.model,countryLabel:p=>p.physicalCountry,
  state:{phones,query:'',countryFilter:'DZ'},access:admin,BULK_PRICE_LIMIT:150,bulkPriceEligible,bulkPriceCurrency,bulkPriceSnapshot,bulkPriceAmount,planBulkPrices,
  confirm:()=>{confirmations++;return true;},commitBulkPrices:async req=>{requests.push(req);return {count:req.snapshots.length};},
  reload:async()=>{},dialogOpen:()=>{dialog.open=true;},dialogClose:()=>{closed=true;dialog.open=false;},showToast:()=>{}
};
vm.runInNewContext(ui+'\nwireBulkPrices();',uiEnv);
const get=id=>dialog.querySelector('#'+id);
trigger.onclick();
assert.equal(get('bp-field').value,'listPrice');assert.equal(get('bp-currency').value,'DZD');
assert.equal(get('bp-list').children.length,2);
get('bp-select-all').onclick();assert.match(get('bp-count').textContent,/2 sélectionné/);
get('bp-amount').value='180000';get('bp-amount').oninput();assert.equal(get('bp-new-total').textContent,'360000.00 DZD');assert.equal(requests.length,0);assert.equal(get('bp-save').disabled,false);
get('bp-field').value='purchasePrice';get('bp-field').onchange();assert.equal(get('bp-currency').value,'DZD');assert.match(get('bp-count').textContent,/0 sélectionné/);assert.equal(get('bp-amount').value,'');
get('bp-currency').value='CAD';get('bp-currency').onchange();assert.equal(get('bp-list').children.length,1);
get('bp-select-all').onclick();get('bp-amount').value='550';get('bp-amount').oninput();assert.equal(get('bp-new-total').textContent,'550.00 CAD');
await get('bp-form').onsubmit({preventDefault(){}});
assert.equal(confirmations,1);assert.equal(requests.length,1);assert.equal(requests[0].field,'purchasePrice');assert.equal(requests[0].currency,'CAD');assert.equal(requests[0].snapshots.length,1);assert.equal(requests[0].snapshots[0].id,'imported');assert.equal(closed,true);
console.log('OK — interface simulée : choix du type, sélection des résultats, changement de devise, aperçu et confirmation.');
