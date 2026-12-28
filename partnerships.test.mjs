import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePartner,validateEntry,summarizePartner,assignmentPlan,phoneCost} from './partnerships.mjs';
const partner={id:'p',type:'partner',name:'X',storeName:'Magasin',initialRate:173,partnerShare:50,transferMode:'manual'};
const records=[partner,
 {id:'c1',type:'entry',partnerId:'p',kind:'capital',note:'Initial',side:'partner',initial:true,currency:'CAD',amount:13000,rate:1},
 {id:'c2',type:'entry',partnerId:'p',kind:'capital',note:'Initial',side:'store',initial:true,currency:'DZD',amount:2595000,rate:173},
 {id:'t1',type:'entry',partnerId:'p',kind:'transfer',note:'T1',cad:5000,dzd:890000},
 {id:'t2',type:'entry',partnerId:'p',kind:'transfer',note:'T2',cad:2000,dzd:340000}];
const phones=Array.from({length:50},(_,i)=>({id:'phone'+i,imei:String(i),status:i<20?'sold':'stock',cashPaymentConfirmed:i<20,route:'CA_DZ',purchasePrice:520,salePrice:i<20?60000:0}));
const all=[...records,...phones.map(p=>({type:'assignment',phoneId:p.id,partnerId:'p'}))];
test('weighted rate uses actual cash in both currencies, independent of initial rate',()=>{
 const s=summarizePartner(partner,all,phones);
 assert.equal(s.averageRate,1230000/7000);
 assert.equal(s.invested,28000);
 assert.equal(s.stockCount,30);assert.equal(s.sold,20);
 assert.equal(s.stockCAD,15600);assert.equal(s.stockDZD,15600*(1230000/7000));
 assert.equal(s.cash.CAD,-6000);assert.equal(s.cash.DZD,2565000);
 assert.equal(s.partnerProfit+s.storeProfit,s.retainedProfit);
 assert.equal(Math.round((s.partnerCurrent+s.storeCurrent)*100),Math.round(s.equity*100));
});
test('reversal preserves history and removes transfer from weighted calculation',()=>{
 const s=summarizePartner(partner,[...all,{type:'reversal',entryId:'t2'}],phones);
 assert.equal(s.averageRate,178);assert.equal(s.transferredCAD,5000);
});
test('manual mode never counts per-IMEI transfers a second time',()=>{
 const p={...phones[0],remittanceId:'r',receivedCAD:350};
 assert.equal(summarizePartner(partner,all,[p]).transferredCAD,7000);
 const auto={...partner,transferMode:'phone'};
 assert.equal(summarizePartner(auto,[auto,...all.filter(e=>e.type==='assignment')],[p]).transferredCAD,350);
});
test('assignment isolates partner and locks already assigned sold phones',()=>{
 assert.throws(()=>assignmentPlan(phones,all,'',['phone0']));
 assert.equal(assignmentPlan(phones,all,'',['phone30']).length,1);
 assert.throws(()=>assignmentPlan(phones,all,'p',['phone30','phone30']));
 assert.equal(summarizePartner(partner,all,phones.concat({id:'other',purchasePrice:100,status:'stock'})).stockCount,30);
});
test('reject invalid inputs and handle actual currency fees',()=>{
 assert.throws(()=>validatePartner({...partner,partnerShare:101}));
 assert.throws(()=>validateEntry({kind:'transfer',note:'bad',cad:0,dzd:30},partner));
 assert.deepEqual(phoneCost({route:'CA_DZ',purchasePrice:500,shipmentCostCAD:15,shipping:300,priorCostDZD:20}),{CAD:515,DZD:320});
});
