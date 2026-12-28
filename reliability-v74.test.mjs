import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as clients from './customers.mjs';
import {stockOverview,cashFigures,cashDay,cashReversal,physicalCountry} from './core.mjs';
import {summarizePartner} from './partnerships.mjs';
import {activityReport} from './partnership-reports.mjs';

const partner={type:'partner',id:'partner',name:'X',storeName:'Y',initialRate:180,partnerShare:50,transferMode:'manual'};
const phone=(id,other={})=>({id,imei:'351111111111111',brand:'Apple',model:'iPhone',route:'CA_DZ',physicalCountry:'DZ',status:'stock',purchasePrice:400,listPrice:100000,...other});
const order=(id,other={})=>({type:'order',orderId:'uuid-'+id,phoneId:id,customerId:'client',status:'delivered',currency:'DZD',totalCents:8000000,paidCents:0,at:'2026-12-27',dueDate:'',lastPaymentId:'',actorUid:'admin',updatedAt:'2026-12-27',...other});

test('audited cases: agreed reservation price, payment filters independent from reservation, no invented cash',()=>{
 const reserved=clients.clientPhoneFields(order('1',{status:'reserved',paidCents:8000000}),phone('1'),'2026-12-27');
 assert.equal(stockOverview([reserved]).sell.DZD,80000);
 assert.equal(clients.matchesPayment(reserved,'reserve'),true);
 assert.equal(clients.matchesPayment(reserved,'paid'),true);
 const old=phone('1',{status:'sold',salePrice:80000,soldAt:'2026-12-27'});
 assert.equal(clients.fullyCollected(old),false);
 const r=[partner,{type:'assignment',phoneId:'1',partnerId:partner.id}];
 const s=summarizePartner(partner,r,[old]);
 assert.equal(s.cash.DZD,0);assert.equal(s.unverifiedSales.DZD,80000);assert.equal(s.receivables.DZD,0);assert.ok(s.review.length);
 const verified={...old,employeeCashReceipt:true};assert.equal(clients.fullyCollected(verified),true);assert.equal(summarizePartner(partner,r,[verified]).cash.DZD,80000);
 const credit=clients.clientPhoneFields(order('1',{paidCents:2000000}),phone('1'),'2026-12-27');
 const report=activityReport(partner,r,[credit]);
 assert.equal(report.sales.DZD,80000);assert.equal(report.collectedToDate.DZD,20000);assert.equal(report.receivables.DZD,60000);
});
test('payment allocation follows selected order for equal dates; 20 phones, no cent lost; monthly leap year',()=>{
 const orders=Array.from({length:20},(_,i)=>order('p'+String(20-i),{totalCents:12345}));
 const plan=clients.globalPaymentPlan(orders,20*12345);
 assert.equal(plan.length,20);assert.equal(plan[0].phoneId,'p20');assert.equal(plan.reduce((n,p)=>n+p.cents,0),246900);
 const sched=clients.buildSchedule(10001,3,'2028-01-31','monthly');
 assert.deepEqual(sched.map(x=>x.date),['2028-01-31','2028-02-29','2028-03-31']);
 assert.equal(sched.reduce((n,r)=>n+r.cents,0),10001);
 const scheduled=order('1',{paidCents:5000,scheduleBasePaidCents:2000,schedule:sched});
 const status=clients.scheduleStatus(scheduled,'2028-03-01');assert.equal(status.overdue,3668);
 assert.throws(()=>clients.buildSchedule(100,61,'2028-01-01','weekly'));
});

// Exercise the real exported store code using an isolated transactional map.
// No actual Firebase records are created. Simulates atomic commit and conflict.
function harness(){
 const docs=new Map(),meta='meta',ledger='ledger';
 docs.set(meta,{dataset:'initial',revision:1});
 docs.set('ledger/client',{type:'customer',name:'Karim',contact:'',at:'2026-12-27',actorUid:'admin'});
 const access={role:'admin',shop:'shop',uid:'admin',workCountry:'DZ'};
 const clone=v=>v===undefined?undefined:structuredClone(v);
 const snapshot=path=>({exists:()=>docs.has(path),data:()=>clone(docs.get(path))});
 const collection=(name)=>[...docs].filter(([k])=>k.startsWith(name+'/')).map(([k,v])=>({...clone(v),id:k.slice(name.length+1)}));
 let failStep=null;
 const sdk={collection:()=>ledger,doc:(col,id)=>col+'/'+(id||crypto.randomUUID()),getDocFromServer:async p=>snapshot(p),where:()=>null};
 const context=vm.createContext({...clients,physicalCountry,cashDay,crypto,access,sdk,db:{},meta:()=>meta,group:(_,name)=>name,
  value:async p=>clone(docs.get(p)),rows:async name=>collection(name),version:null,getVersion:s=>s.data(),same:(a,b)=>a.revision===b.revision,
  requirePartnerAdmin:()=>{},conflict:()=>Error('conflict'),catalog:p=>({status:p.status,customerLocked:!!p.customerOrderId}),
  listData:async()=>{context.version=clone(docs.get(meta));return {phones:collection('phones'),events:collection('events')};},
  change:async(expected,_,fn)=>{
    if(expected.revision!==docs.get(meta).revision)throw Error('conflict');
    const writes=[];
    await fn({get:async p=>snapshot(p),set:(p,v)=>writes.push(['set',p,clone(v)]),update:(p,v)=>writes.push(['set',p,{...docs.get(p),...clone(v)}]),delete:p=>writes.push(['delete',p])});
    if(failStep&&writes.some(([_,p])=>p===failStep)){failStep=null;throw Error('offline');}
    for(const [method,p,v] of writes){if(method==='set')docs.set(p,v);else docs.delete(p);}
    docs.set(meta,{dataset:'initial',revision:expected.revision+1});
  }});
 const src=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
 vm.runInContext(src.slice(src.indexOf('const clientCollection=')).replaceAll('export async function','async function'),context);
 return {docs,access,collection,fail:p=>failStep=p,run:(name,data)=>{context.args=data;return vm.runInContext(name+'(...args)',context);},add:id=>{const o=order(id);docs.set('ledger/order-'+id,o);docs.set('phones/'+id,clients.clientPhoneFields(o,phone(id),'2026-12-27'));}};
}
test('real store group: interrupted after first receipt, resumed, exact cash and no duplicate',async()=>{
 const h=harness(),id='payment-1234567890123456',ids=['1','2','3','4','5'];ids.forEach(h.add);
 h.fail('ledger/op-'+clients.groupStepId(id,1));
 await assert.rejects(h.run('commitGlobalPayment',['pay',{requestId:id,customerId:'client',ids,amount:400000,method:'cash'}]),/client-group-incomplete/);
 let rows=h.collection('ledger'),batch=rows.find(r=>r.type==='batch');
 assert.deepEqual(clients.groupProgress(batch,rows),{applied:8000000,remaining:32000000,complete:false});
 assert.equal(h.collection('events').filter(e=>e.type==='cash').length,1);
 await h.run('commitGlobalPayment',['resume',{batchRequestId:id}]);
 await h.run('commitGlobalPayment',['resume',{batchRequestId:id}]);
 rows=h.collection('ledger');
 assert.equal(clients.groupProgress(batch,rows).complete,true);
 assert.equal(rows.filter(r=>r.type==='payment').length,5);
 const cash=h.collection('events').filter(e=>e.type==='cash');
 assert.equal(cash.length,5);assert.equal(cash.reduce((n,e)=>n+e.cashAmount,0),400000);
 assert.equal(clients.clientSummary(rows,'client').debt.DZD,0);
 assert.throws(()=>cashReversal(cash[0],'DZ',new Date().toISOString(),'no','admin',''),/invalid-cash/);
});
test('real store multi-phone initial deposit creates durable plan, archive and correction preserve amounts',async()=>{
 const h=harness(),request='initial-1234567890123456';
 h.docs.set('phones/a',phone('a'));h.docs.set('phones/b',phone('b'));
 await h.run('commitCustomerOrders',[{requestId:request,customerId:'client',items:[{id:'a',price:80000,status:'stock'},{id:'b',price:90000,status:'stock'}],mode:'reserve',amount:30000,method:'cash'}]);
 let rows=h.collection('ledger'),s=clients.clientSummary(rows,'client');assert.equal(s.deposit.DZD,3000000);assert.equal(s.reserved.DZD,14000000);
 assert.equal(h.collection('events').filter(e=>e.type==='cash').length,1);
 await h.run('commitCustomerAction',['price',{requestId:'price-1234567890123456',customerId:'client',ids:['a'],price:85000,reason:'Correction'}]);
 assert.equal(h.docs.get('phones/a').customerTotalCents,8500000);
 await h.run('commitCustomerAction',['schedule',{requestId:'schedule-1234567890123456',customerId:'client',ids:['a'],count:3,start:'2027-01-01',interval:'monthly'}]);
 assert.equal(h.docs.get('ledger/order-a').schedule.reduce((n,r)=>n+r.cents,0),5500000);
 await h.run('commitCustomerAction',['editClient',{requestId:'profile-1234567890123456',customerId:'client',name:'Karim corrigé',contact:'123'}]);
 assert.equal(h.docs.get('ledger/client').name,'Karim corrigé');
 await h.run('commitCustomerAction',['cancel',{requestId:'cancel-1234567890123456',customerId:'client',ids:['b']}]);
 const cancelledId=h.docs.get('ledger/order-b').orderId;
 await h.run('commitCustomerOrders',[{requestId:'reorder-1234567890123456',customerId:'client',items:[{id:'b',price:91000,status:'stock'}],mode:'deliver',amount:0,method:'other'}]);
 assert.equal(h.docs.get('ledger/archive-'+cancelledId).type,'orderArchive');
 assert.equal(clients.clientSummary(h.collection('ledger'),'client').history.length,1);
});
test('closed cash day produces no receipt or partial balance; card remains separate',async()=>{
 const h=harness();h.add('1');
 const day=cashDay(new Date().toISOString(),'DZ');h.docs.set('events/cash-close-DZ-'+day,{type:'cash_close'});
 await assert.rejects(h.run('commitCustomerAction',['pay',{requestId:'cash-close-1234567890123456',customerId:'client',ids:['1'],amount:1000,method:'cash'}]),/closed-cash-day/);
 assert.equal(h.docs.get('ledger/order-1').paidCents,0);
 await h.run('commitCustomerAction',['pay',{requestId:'card-1234567890123456',customerId:'client',ids:['1'],amount:1000,method:'card'}]);
 assert.equal(h.docs.get('ledger/order-1').paidCents,100000);
 assert.equal(h.collection('events').filter(e=>e.type==='cash').length,0);
});
test('rules and read model: tracked order takes precedence, new rules link cash, stop and price audits',()=>{
 const rules=readFileSync(new URL('./firestore.rules',import.meta.url),'utf8'),store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
 assert.match(store,/sale&&!p.customerOrderId/);assert.match(rules,/kind=='sales' && saleWrite\(\)/);
 assert.match(rules,/!trackedBefore\(\)/);assert.match(rules,/function receiptCash\(/);assert.match(rules,/function clientCash\(/);assert.match(rules,/function priceDelta\(/);assert.match(rules,/archiveExists\(old\)/);assert.match(rules,/validStop\(\)/);
 assert.match(store,/customerLedger,partnershipFinance/);
});
