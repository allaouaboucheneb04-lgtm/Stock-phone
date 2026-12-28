import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activityReport,periodBounds,validateReportRange,localReportDay,summarizeGroups,reportCsv} from './partnership-reports.mjs';
import {summarizePartner} from './partnerships.mjs?v=80';
import {mountActivityReport,mountGlobalPartnershipReport,createPartnershipPage,mountPartnerAccount} from './partnerships-ui.mjs?v=82';

const partner={id:'p',type:'partner',name:'X',storeName:'Alger',partnerEmail:'x@gmail.com',initialRate:173,partnerShare:50,transferMode:'manual'};
const dt=date=>date+'T12:00:00';
const entry=(id,kind,day,data)=>({id,type:'entry',partnerId:'p',kind,at:dt(day),note:id,...data});
const records=[partner,
  entry('capital1','capital','2026-12-01',{side:'partner',initial:true,currency:'CAD',amount:13000,rate:1}),
  entry('capital2','capital','2026-12-02',{side:'store',initial:true,currency:'DZD',amount:2595000,rate:173}),
  entry('transfer1','transfer','2026-12-03',{cad:5000,dzd:890000}),
  entry('transfer2','transfer','2026-12-18',{cad:2000,dzd:340000}),
  entry('cancelled','expense','2026-12-05',{currency:'CAD',amount:50}),
  {id:'rev-cancelled',type:'reversal',partnerId:'p',entryId:'cancelled',at:dt('2026-12-19'),note:'Correction'},
  entry('other-month','expense','2026-11-30',{currency:'DZD',amount:500}),
  {...entry('other-private','capital','2026-12-05',{side:'partner',initial:true,currency:'CAD',amount:99999,rate:1}),partnerId:'other'},
  {type:'assignment',phoneId:'own',partnerId:'p'},
  {type:'assignment',phoneId:'old',partnerId:'p'},
  {type:'assignment',phoneId:'private',partnerId:'other'}
];
const phones=[
  {id:'own',imei:'012345678901234',brand:'Apple',model:'iPhone 16',capacity:'256 Go',status:'sold',route:'CA_DZ',purchasePrice:520,salePrice:95000,soldAt:dt('2026-12-04'),remittanceId:'r1',remittanceAt:dt('2026-12-20'),receivedCAD:540,saleCustomer:'SECRET CUSTOMER'},
  {id:'old',imei:'123456789012345',brand:'Apple',model:'iPhone 15',status:'sold',route:'CA_CA',purchasePrice:400,salePrice:600,soldAt:dt('2026-11-30')},
  {id:'private',imei:'999999999999999',status:'sold',route:'CA_DZ',purchasePrice:50,salePrice:99999,soldAt:dt('2026-12-04'),saleCustomer:'OTHER SECRET'}
];

test('date bounds are inclusive, validated, and based on the user device calendar',()=>{
  const now=new Date(2026,11,23,12);
  assert.deepEqual(periodBounds('month',now),{from:'2026-12-01',to:'2026-12-23'});
  assert.deepEqual(periodBounds('week',now),{from:'2026-12-21',to:'2026-12-23'});
  assert.deepEqual(periodBounds('today',now),{from:'2026-12-23',to:'2026-12-23'});
  assert.deepEqual(periodBounds('all',now),{from:'',to:''});
  assert.throws(()=>validateReportRange({from:'2026-02-30'}));
  assert.throws(()=>validateReportRange({from:'2026-12-31',to:'2026-12-01'}));
  assert.equal(localReportDay('2026-02-30T12:00:00Z'),'');
  assert.equal(localReportDay('2026-12-03'),'2026-12-03');
});
test('period totals use original currencies and weighted actual transfers, not per-phone duplicates',()=>{
  const report=activityReport(partner,records,phones,{from:'2026-12-01',to:'2026-12-31'});
  assert.deepEqual(report.sales,{CAD:0,DZD:95000});
  assert.equal(report.saleCount,1);
  assert.deepEqual(report.capital.partner,{CAD:13000,DZD:0});
  assert.deepEqual(report.capital.store,{CAD:0,DZD:2595000});
  assert.deepEqual(report.transfer,{CAD:7000,DZD:1230000});
  assert.equal(report.transferRate,1230000/7000);
  assert.deepEqual(report.expenses,{CAD:0,DZD:0});
  assert.equal(report.rows.filter(r=>r.kind==='transfer').length,2);
  assert.equal(report.rows.find(r=>r.key==='entry:cancelled').state,'cancelled');
  assert.equal(report.rows.find(r=>r.kind==='reversal').state,'audit');
  const serialized=JSON.stringify(report);
  assert.ok(!serialized.includes('SECRET CUSTOMER')&&!serialized.includes('OTHER SECRET')&&!serialized.includes('other-private')&&!serialized.includes('999999999999999'));
});
test('phone remittances are dated at receipt, separately from the sale',()=>{
  const auto={...partner,transferMode:'phone'};
  const source=[auto,...records.filter(r=>!(r.type==='partner'||r.kind==='transfer'))];
  const sales=activityReport(auto,source,phones,{from:'2026-12-04',to:'2026-12-04'});
  assert.equal(sales.sales.DZD,95000);
  assert.equal(sales.transfer.CAD,0);
  const receipt=activityReport(auto,source,phones,{from:'2026-12-20',to:'2026-12-20'});
  assert.deepEqual(receipt.sales,{CAD:0,DZD:0});
  assert.deepEqual(receipt.transfer,{CAD:540,DZD:95000});
  assert.equal(receipt.rows.length,1);
});
test('invalid and undated data do not silently enter date-filtered totals',()=>{
  const source=[...records,entry('invalid','expense','2026-12-08',{currency:'CAD',amount:-12}),{...entry('no-date','expense','2026-12-10',{currency:'CAD',amount:100}),at:''}];
  const filtered=activityReport(partner,source,phones,{from:'2026-12-01'});
  assert.equal(filtered.undated,1);assert.equal(filtered.invalid,1);assert.equal(filtered.expenses.CAD,0);
  assert.equal(activityReport(partner,source,phones).expenses.CAD,100);
});
test('Google account groups sum independent shop results; unlinked people with same name stay distinct',()=>{
  const second={...partner,partnerEmail:'X@GMAIL.COM',initialRate:200,partnerShare:30};
  const third={...partner,partnerEmail:''};
  const fixtures=[
    {id:'a',name:'A',records,phones},
    {id:'b',name:'B',records:[second,...records.slice(1)],phones},
    {id:'c',name:'C',records:[third,...records.slice(1)],phones},
    {id:'d',name:'D',records:[third,...records.slice(1)],phones},
    {id:'error',error:'permission-denied'}
  ];
  const groups=summarizeGroups(fixtures),linked=groups.find(x=>x.email);
  assert.equal(groups.length,3);assert.equal(linked.storeCount,2);
  assert.equal(linked.contributions,26000);
  const a=summarizePartner(partner,records,phones),b=summarizePartner(second,[second,...records.slice(1)],phones);
  assert.ok(Math.abs(linked.current-a.partnerCurrent-b.partnerCurrent)<.011);
  assert.equal(linked.transfer.CAD,14000);assert.equal(linked.sales.DZD,190000);
  assert.equal(groups.filter(g=>!g.email).length,2);
});
test('CSV escapes formulas, delimiters, multiline names, and preserves IMEI text',()=>{
  const csv=reportCsv([['=BAD()','  @SUM(1;2)','-cmd','012345678901234','note "x";\nligne',-2.5]]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv,/"'=BAD\(\)"/);assert.match(csv,/"'  @SUM\(1;2\)"/);
  assert.match(csv,/"'-cmd"/);assert.match(csv,/"'012345678901234"/);
  assert.match(csv,/"note ""x"";\nligne"/);assert.match(csv,/"-2.5"/);
});

// Exercise the real UI functions in a lightweight DOM. This confirms event
// wiring/authorization scope, not visual browser layout or live Firebase.
class FakeNode{
  constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.hidden=false;this.disabled=false;this.classes=new Set();this.classList={add:(...x)=>x.forEach(v=>this.classes.add(v)),remove:(...x)=>x.forEach(v=>this.classes.delete(v))};}
  append(...nodes){for(const n of nodes){n.parentElement=this;this.children.push(n);}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  setAttribute(name,value){this[name]=value;}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);}
  click(){return this.onclick?.();}
}
function walk(root){return [root,...root.children.flatMap(walk)];}
function nodes(root,tag){return walk(root).filter(n=>n.tagName===tag);}
function fieldWithLabel(root,tag,label){return nodes(root,tag).find(n=>n.parentElement?.textContent===label);}
function findButton(root,label){return nodes(root,'button').find(n=>n.textContent===label);}
function text(root){return walk(root).map(n=>n.textContent).join('\n');}
function fakeDom(){
  const doc={createElement:tag=>new FakeNode(tag),body:new FakeNode('body'),head:new FakeNode('head'),documentElement:new FakeNode('html')};
  globalThis.document=doc;return doc;
}
test('activity panel connects filters to totals, export and printable preview',async()=>{
  const doc=fakeDom(),root=new FakeNode('main');
  let blob,printed=false;
  const original=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalTimer=globalThis.setTimeout;
  URL.createObjectURL=b=>{blob=b;return 'blob:test';};URL.revokeObjectURL=()=>{};globalThis.setTimeout=fn=>{fn();return 1;};
  const preview={document:{createElement:tag=>new FakeNode(tag),body:new FakeNode('body'),head:new FakeNode('head'),documentElement:new FakeNode('html')},focus(){},close(){},print(){printed=true;}};
  globalThis.window={open:()=>preview};
  try{
    mountActivityReport(root,{partner,records,phones,storeName:'Montréal',open:true});
    assert.ok(text(root).includes('Rapport d’activité'));
    const period=fieldWithLabel(root,'select','Période'),from=fieldWithLabel(root,'input','Du'),to=fieldWithLabel(root,'input','Au');
    period.value='custom';period.onchange();from.value='2026-12-03';to.value='2026-12-04';to.onchange();
    assert.ok(text(root).includes('Résultats : 2'));
    const kind=fieldWithLabel(root,'select','Type d’opération');kind.value='sale';kind.onchange();
    assert.ok(text(root).includes('Résultats : 1'));
    findButton(root,'Exporter CSV').click();const csv=await blob.text();
    assert.match(csv,/012345678901234/);assert.doesNotMatch(csv,/SECRET|other-private|transfer1/);
    findButton(root,'Imprimer / PDF').click();
    assert.ok(text(preview.document.body).includes('Stock Phone · Rapport d’activité'));
    assert.ok(!text(preview.document.body).includes('SECRET'));
    findButton(preview.document.body,'Imprimer / enregistrer en PDF').click();assert.equal(printed,true);
    from.value='2026-12-05';from.onchange();assert.equal(findButton(root,'Exporter CSV').disabled,true);
    assert.ok(text(root).includes('Vérifie les dates'));
  }finally{URL.createObjectURL=original;URL.revokeObjectURL=originalRevoke;globalThis.setTimeout=originalTimer;delete globalThis.window;delete globalThis.document;}
});
test('super-admin switches to Google consolidation; incomplete shops never yield consolidated export',async()=>{
  fakeDom();const root=new FakeNode('main');
  const stores=[{id:'a',name:'A',records,phones},{id:'b',name:'B',records,phones}];
  try{
    mountGlobalPartnershipReport(root,async()=>stores);
    await findButton(root,'Charger / actualiser les magasins').click();
    const view=fieldWithLabel(root,'select','Regrouper par');view.value='account';view.onchange();
    assert.ok(text(root).includes('x@gmail.com'));
    assert.ok(text(root).includes('Détail des magasins'));
    const broken=new FakeNode('main');
    mountGlobalPartnershipReport(broken,async()=>[stores[0],{id:'b',name:'B',error:'permission-denied'}]);
    await findButton(broken,'Charger / actualiser les magasins').click();
    assert.equal(fieldWithLabel(broken,'select','Regrouper par').disabled,true);
    assert.equal(findButton(broken,'Exporter le détail consolidé CSV'),undefined);
  }finally{delete globalThis.document;}
});
test('version references match and no database access rules were changed by this reporting feature',()=>{
  const read=name=>readFileSync(new URL('./'+name,import.meta.url),'utf8');
  const app=read('app.mjs'),portal=read('portal.mjs'),sw=read('sw.js'),html=read('index.html');
  assert.ok(app.includes('partnerships-ui.mjs?v=82')&&portal.includes('partnerships-ui.mjs?v=82'));
  assert.ok(app.includes('portal.mjs?v=84')&&sw.includes('portal.mjs?v=84'));
  assert.ok(sw.includes('partnership-reports.mjs?v=80')&&html.includes('app.mjs?v=84'));
  assert.match(read('partnerships-ui.mjs'),/collected|mountActivityReport\(body/);
  assert.doesNotMatch(read('partnership-reports.mjs'),/firebase|writeBatch|updateDoc/);
});

test('partner portal filters assigned inventory by country/status and does not expose other records',async()=>{
  fakeDom();const root=new FakeNode('main');
  const ownInventory=[...phones.slice(0,2),{id:'stock',imei:'234567890123456',imei2:'345678901234567',brand:'Apple',model:'iPhone 14',capacity:'128 Go',physicalCountry:'DZ',route:'CA_DZ',status:'stock',purchasePrice:220}];
  const ownRecords=[...records.filter(r=>r.partnerId!=='other'),{type:'assignment',phoneId:'stock',partnerId:'p'}];
  try{
    const portal=mountPartnerAccount(root,{list:async()=>[{id:'shop-p'}],load:async()=>({id:'shop-p',storeName:'Montréal',records:ownRecords,phones:ownInventory})});
    await portal.refresh();
    assert.ok(text(root).includes('128 Go'));assert.ok(text(root).includes('345678901234567'));
    const country=fieldWithLabel(root,'select','Localisation');country.value='DZ';country.onchange();
    assert.ok(text(root).includes('2 / 3 téléphones'));
    const status=fieldWithLabel(root,'select','Statut');status.value='stock';status.onchange();
    assert.ok(text(root).includes('1 / 3 téléphones'));assert.ok(text(root).includes('iPhone 14'));
    assert.doesNotMatch(text(root),/OTHER SECRET|999999999999999/);
    assert.equal(findButton(root,'Enregistrer l’opération'),undefined);
    assert.equal(findButton(root,'Affecter la sélection'),undefined);
  }finally{delete globalThis.document;}
});
test('admin selection filters show explicitly when selected phones are outside the active filter',async()=>{
  fakeDom();const root=new FakeNode('main');
  globalThis.location={href:'https://example.test/stock/'};
  const demoPhones=[
    {id:'ca',model:'iPhone 16',imei:'111111111111111',status:'stock',physicalCountry:'CA'},
    {id:'dz',model:'iPhone 15',imei:'222222222222222',status:'stock',physicalCountry:'DZ'},
    {id:'sold',model:'iPhone 13',imei:'333333333333333',status:'sold',physicalCountry:'DZ',purchasePrice:100,salePrice:150}
  ];
  const source=[partner,{type:'assignment',phoneId:'sold',partnerId:partner.id}];
  try{
    const page=createPartnershipPage(root,{load:async()=>({records:source,phones:demoPhones}),save:async()=>{},storeName:'Montréal'});
    await page.refresh();
    const country=fieldWithLabel(root,'select','Localisation');country.value='CA';country.onchange();
    const all=findButton(root,'Tout sélectionner (max. 100)');all.click();
    assert.ok(text(root).includes('1 / 100 sélectionnés'));
    country.value='DZ';country.onchange();
    assert.ok(text(root).includes('1 hors filtres'));
    all.click();assert.ok(text(root).includes('2 / 100 sélectionnés'));
    findButton(root,'Tout désélectionner').click();assert.ok(text(root).includes('0 / 100 sélectionnés'));
  }finally{delete globalThis.document;delete globalThis.location;}
});

