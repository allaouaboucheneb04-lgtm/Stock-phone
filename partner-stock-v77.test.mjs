import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {partnerData,exchangeRates,partnerStockValuation,assignmentPlan,mayAssignPhone,summarizePartner} from './partnerships.mjs?v=80';
import {estimatedSalesMarginOverview} from './core.mjs?v=80';
const p=(id,mode='manual',initialRate=173)=>({id,type:'partner',name:id,storeName:'Magasin',initialRate,partnerShare:50,transferMode:mode});
const phone=(id,extra={})=>({id,status:'stock',route:'CA_DZ',purchasePrice:500,shipmentCostCAD:10,shipmentCostDZD:3000,imei:'35000000000000'+id,...extra});
const assignment=(phoneId,partnerId)=>({type:'assignment',phoneId,partnerId});
const transfer=(id,partnerId,cad,dzd)=>({id,type:'entry',kind:'transfer',partnerId,cad,dzd,note:'Transfert'});
test('unassigned old sales become linked to partner rate and statistics only after explicit assignment',()=>{
 const partner=p('x'),sales=Array.from({length:14},(_,i)=>phone('s'+i,{status:'sold',salePrice:141500}));
 const rows=[partner];
 assert.equal(estimatedSalesMarginOverview(sales,exchangeRates(sales,rows).forPhone).estimated,0);
 const ids=sales.map(p=>p.id),plan=assignmentPlan(sales,rows,'x',ids);
 assert.equal(plan.length,14);
 const linked=[...rows,...plan.map(a=>assignment(a.phoneId,a.partnerId))],index=partnerData(linked);
 assert.equal(index.assignments.size,14);
 const estimate=estimatedSalesMarginOverview(sales,exchangeRates(sales,linked).forPhone);
 assert.equal(estimate.estimated,14);assert.equal(estimate.initial,14);assert.equal(summarizePartner(partner,linked,sales).sold,14);
 const actual=[...linked,transfer('t','x',5000,890000),transfer('u','x',2000,340000)];
 assert.equal(exchangeRates(sales,actual).forPhone(sales[0]).rate,1230000/7000);
 assert.notEqual(estimatedSalesMarginOverview(sales,exchangeRates(sales,actual).forPhone).totalDisplay.CAD,estimate.totalDisplay.CAD);
});
test('stock valuation matches partner totals including original currency fees, and does not guess missing rates',()=>{
 const x=p('x'),records=[x,assignment('1','x'),assignment('2','x'),transfer('t','x',1000,178000)];
 const phones=[phone('1'),phone('2',{route:'DZ_DZ',purchasePrice:60000,shipmentCostCAD:0,shipmentCostDZD:2000}),phone('3',{status:'sold',salePrice:100000})];
 const rates=exchangeRates(phones,records),v=partnerStockValuation(phones,rates.forPhone),partner=summarizePartner(x,records,phones);
 assert.equal(v.valued,2);assert.equal(v.count,2);
 assert.ok(Math.abs(v.CAD-partner.stockCAD)<1e-8);assert.ok(Math.abs(v.DZD-partner.stockDZD)<1e-8);
 const unknown=partnerStockValuation([phone('4')],()=>null);assert.equal(unknown.valued,0);assert.equal(unknown.missing,1);
});
test('existing sold owner stays locked but first allocation of old sale is permitted',()=>{
 const sold=phone('1',{status:'sold'}),stock=phone('2'),records=[p('x'),p('y'),assignment('1','x'),assignment('2','x')];
 assert.equal(mayAssignPhone(sold,'x'),false);assert.equal(mayAssignPhone(sold,''),true);
 assert.equal(mayAssignPhone(stock,'x'),true);
 assert.throws(()=>assignmentPlan([sold,stock],records,'y',['1']),/assignment-sold/);
 assert.deepEqual(assignmentPlan([sold,stock],records,'y',['2']),[{phoneId:'2',previous:'x',partnerId:'y'}]);
});
test('new phone and assignment/audit are written together with no changes on invalid partner',async()=>{
 const src=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
 const body=src.slice(src.indexOf('export async function commitChange('),src.indexOf('export async function restoreData(')).replace('export async function','async function');
 const docs=new Map([['partners/x',{type:'partner',id:'x'}]]),access={role:'admin',uid:'u',email:'u@example.test'};
 let auto=0,fail=false;
 const sdk={doc:(collection,id)=>collection+'/'+(id||'new'+(++auto))};
 const ctxt=vm.createContext({sdk,version:{dataset:'initial',revision:1},access,group:(_,kind)=>kind,partnerCollection:()=>'partners',requirePartnerAdmin:()=>{if(access.role!=='admin')throw Error('denied');},catalog:p=>({status:p.status}),change:async(expected,dataset,fn)=>{
   const writes=[],snapshot=path=>({exists:()=>docs.has(path),data:()=>docs.get(path)});let wrote=false;
   await fn({get:async path=>{assert.equal(wrote,false,'Firestore reads must precede writes');return snapshot(path);},set:(path,v)=>{wrote=true;writes.push(['set',path,v]);},delete:path=>{wrote=true;writes.push(['delete',path]);}});
   if(fail)throw Error('offline');
   for(const [op,path,v] of writes)op==='set'?docs.set(path,v):docs.delete(path);
 }});
 vm.runInContext(body,ctxt);
 const invoke=(id,partnerId)=>{ctxt.record=phone(id);ctxt.event={id:'event-'+id};ctxt.options={newPartnerId:partnerId};return vm.runInContext('commitChange(record,event,false,options)',ctxt);};
 await invoke('1','x');
 assert.equal(docs.get('phones/1').id,'1');assert.equal(docs.get('partners/assignment-1').partnerId,'x');assert.equal([...docs.values()].filter(v=>v.type==='assignmentAudit').length,1);
 await assert.rejects(invoke('2','missing'),/assignment-invalid/);assert.equal(docs.has('phones/2'),false);
 fail=true;await assert.rejects(invoke('3','x'),/offline/);assert.equal(docs.has('phones/3'),false);assert.equal(docs.has('partners/assignment-3'),false);
});
test('same registry and assignment entry points in stock/details, no automatic write on read',()=>{
 const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8'),html=readFileSync(new URL('./index.html',import.meta.url),'utf8'),store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
 assert.ok(html.indexOf('id="stock-partner-filter"')<html.indexOf('id="stock-filter-details"'));
 assert.match(app,/state\.partnerAssignments=partnerIndex\.assignments/);
 assert.match(app,/savePartnership\('assign',\{partnerId:destination,ids,before\}\)/);
 assert.match(app,/state\.openStockAssignment\?\.\(phone\.id\)/);
 assert.match(app,/stockRateLabel\(p\)/);
 assert.match(app,/partnerStockValuation\(scoped\.filter/);
 assert.match(store,/if\(kind==='phones'\)phones.push\(\{\.\.\.data,id\}\)/);
 assert.match(store,/const id=recordId\(path\)/);
 assert.match(html,/id="form-partner"/);
});

