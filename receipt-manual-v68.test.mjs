import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {manualReceiptSnapshot,planManualReceipt} from './core.mjs';

const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8'),store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
const actor={role:'admin',workCountry:'DZ',uid:'admin',email:'test@example.net',shop:'test'};
const now='2026-12-23T15:00:00.000Z';
const phone={id:'one',imei:'490154203237518',imei2:'356938035643809',brand:'Apple',model:'iPhone 16',capacity:'256 Go',color:'Noir',route:'CA_DZ',status:'transit',physicalCountry:'CA',shipmentId:'lot',carrier:'Carrier',purchasePrice:450,listPrice:120000,shipmentCostCAD:15,shipmentCostDZD:0,updatedAt:'2026-12-20'};
const req={lotId:'lot',snapshot:manualReceiptSnapshot(phone),note:''};
const result=planManualReceipt(phone,req,actor,now,'event');
assert.equal(result.phone.status,'stock');assert.equal(result.phone.physicalCountry,'DZ');assert.equal(result.phone.arrivedAt,now);
assert.equal(result.phone.receiptCheckMode,'manual_selection');assert.equal(result.phone.receiptScannedImei,'');assert.equal(result.phone.receiptCheckedBy,actor.uid);
assert.equal(result.event.shipmentPhase,'received');assert.equal(result.event.receiptCheckMode,'manual_selection');assert.match(result.event.summary,/sans scan/);assert.equal(result.event.receiptScannedImei,'');
for(const key of ['purchasePrice','listPrice','shipmentCostCAD','shipmentCostDZD','shipmentId','carrier','route','imei','imei2'])assert.equal(result.phone[key],phone[key],key);
assert.equal(phone.status,'transit');
for(const [old,request,err] of [[{...phone,status:'stock'},req,'changed'],[{...phone,shipmentId:'other'},req,'changed'],[{...phone,updatedAt:'new'},req,'changed'],[{...phone,imei2:'other'},req,'changed'],[{...phone,remittanceId:'locked'},req,'changed']])assert.throws(()=>planManualReceipt(old,request,actor,now,'event'),new RegExp(err));
assert.throws(()=>planManualReceipt(phone,req,{...actor,workCountry:'CA'},now,'event'),/access/);
assert.throws(()=>planManualReceipt(phone,req,{...actor,role:'employee'},now,'event'),/access/);
const issue={...phone,receiptIssue:'Boîte abîmée'};
const issueReq={lotId:'lot',snapshot:manualReceiptSnapshot(issue),note:''};
assert.throws(()=>planManualReceipt(issue,issueReq,actor,now,'event'),/issue/);
const resolved=planManualReceipt(issue,{...issueReq,note:'Emballage remplacé et appareil vérifié'},actor,now,'event');
assert.equal(resolved.event.previousReceiptIssue,'Boîte abîmée');assert.match(resolved.event.correctionReason,/Emballage remplacé/);assert.equal(resolved.phone.receiptIssue,'');

// Execute actual transaction function with isolated Firestore calls.
const writes=[];let raw=phone,saleExists=false,available=phone;
const sdk={doc:(parent,id)=>parent+'/'+id};
const tx={get:async path=>path.includes('/sales/')?{exists:()=>saleExists}:{data:()=>raw},set:(path,data)=>writes.push([path,data])};
const ctx=vm.createContext({access:actor,sdk,group:(ds,kind)=>ds+'/'+kind,version:{dataset:'ds',revision:1},listData:async()=>({phones:[available],events:[]}),crypto:{randomUUID:()=>'e1'},planManualReceipt,rapidWrite:async(expected,fn)=>fn(tx),catalog:p=>({status:p.status,physicalCountry:p.physicalCountry}),request:req});
vm.runInContext(store.slice(store.indexOf('export async function commitManualReceipt'),store.indexOf('export async function confirmLocalScanBatch')).replace('export async function','async function'),ctx);
await vm.runInContext('commitManualReceipt(request)',ctx);
assert.equal(writes.length,3);assert.equal(writes[0][0],'ds/phones/one');assert.equal(writes[0][1].status,'stock');assert.equal(writes[1][0],'ds/catalog/one');assert.equal(writes[2][0],'ds/events/e1');assert.equal(writes[2][1].receiptScannedImei,'');
writes.length=0;saleExists=true;
await assert.rejects(vm.runInContext('commitManualReceipt(request)',ctx),/changed/);assert.equal(writes.length,0);
saleExists=false;raw={...phone,updatedAt:'changed'};
await assert.rejects(vm.runInContext('commitManualReceipt(request)',ctx),/changed/);assert.equal(writes.length,0);

// Execute real per-row handler, confirm one device without invoking scanner.
let confirms=true,promptValue=null,rapid=false,commits=[],draws=0,toasts=[],reloading=true;
const btn={textContent:'Confirmer manuellement',disabled:false},other={disabled:true};
const state={view:'receipts',phones:[phone],events:[]};
const ui=vm.createContext({state,tab:'receive',busy:false,candidate:null,access:actor,workCountry:()=>actor.workCountry,rapidOutstanding:()=>rapid,
  window:{confirm:()=>confirms,prompt:()=>promptValue},tr:fr=>fr,phoneLabel:p=>p.brand+' '+p.model,msg:{textContent:''},d:{querySelectorAll:()=>[btn,other]},
  manualReceiptSnapshot,commitManualReceipt:async request=>{commits.push(request);return planManualReceipt(state.phones[0],request,actor,now,'saved');},
  reload:async()=>{if(!reloading)throw Error('offline');const saved=planManualReceipt(state.phones[0],commits.at(-1),actor,now,'saved');state.phones=[saved.phone];state.events=[saved.event];},
  render(){},showToast:(...x)=>toasts.push(x),draw:()=>draws++,shipmentPages:{},p:phone,button:btn});
vm.runInContext(app.slice(app.indexOf('  async function receiveManually('),app.indexOf('  function pick(records,options={})')),ui);
const trigger=()=>vm.runInContext("receiveManually('lot',p,button)",ui);
confirms=false;await trigger();assert.equal(commits.length,0);
confirms=true;rapid=true;await trigger();assert.equal(commits.length,0);assert.match(toasts.at(-1)[0],/session de scan/);
rapid=false;await trigger();assert.equal(commits.length,1);assert.equal(state.phones[0].status,'stock');assert.equal(draws,1);assert.equal(other.disabled,true);assert.equal(btn.disabled,false);
state.phones=[issue];ui.p=issue;await trigger();assert.equal(commits.length,1);promptValue='Appareil contrôlé, anomalie résolue';reloading=false;await trigger();assert.equal(commits.length,2);assert.equal(state.phones[0].status,'stock');assert.equal(state.events[0].receiptCheckMode,'manual_selection');assert.equal(draws,2);
assert.ok(app.includes("()=>receiveManually(id,p,manual)"));assert.ok(app.includes('details.open=!receiptCollapsed.has(id)'));assert.match(app,/Reçu manuellement/);assert.match(app,/Manuelle \(sans scan\)/);
console.log('OK — réception individuelle sans scanner, entrée stock Algérie, événement explicite, lot/état/permissions/concurrence, anomalies, transaction catalogue et confirmation utilisateur.');
