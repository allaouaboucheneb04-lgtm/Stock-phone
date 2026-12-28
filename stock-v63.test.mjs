import assert from 'node:assert/strict';
import {phonePayment,matchesPayment} from './customers.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stockOverview, filterStock, stockModel, physicalCountry, routes, money} from './core.mjs';

const phone=(id,extra={})=>({id,imei:'35600000000000'+id,brand:'Apple',model:'iPhone 15 Pro',capacity:'256 Go',color:'Titane naturel',condition:'occasion',status:'stock',route:'CA_CA',physicalCountry:'CA',purchasePrice:400,listPrice:550,createdAt:'2026-12-0'+id,...extra});
const phones=[
  phone('1'),
  phone('2',{route:'CA_DZ',physicalCountry:'DZ',status:'reserve',purchasePrice:500,listPrice:110000,model:'iPhone 16 Pro Max',capacity:'512 Go',condition:'neuf',color:'Doré',imei2:'351111111111111'}),
  phone('3',{route:'DZ_DZ',physicalCountry:'DZ',purchasePrice:70000,listPrice:85000,model:'iPhone 14',capacity:'128 Go'}),
  phone('4',{status:'sold',salePrice:600,purchasePrice:350}),
  phone('5',{route:'CA_DZ',status:'transit',purchasePrice:450,listPrice:100000}),
  phone('6',{route:'CA_DZ',physicalCountry:'DZ',purchasePrice:0,listPrice:0,brand:'Samsung',model:'Galaxy S24',color:'Noir',condition:'reconditionne'})
];
assert.deepEqual(stockOverview(phones),{count:4,available:3,reserved:1,buy:{CAD:900,DZD:70000},sell:{CAD:550,DZD:195000},buyCurrencies:['CAD','DZD'],sellCurrencies:['CAD','DZD'],missingBuy:1,missingSell:1});
assert.equal(stockOverview(phones,true).count,1);
assert.deepEqual(stockOverview(phones,true).sell,{CAD:0,DZD:100000});
assert.deepEqual(stockOverview(phones.filter(p=>physicalCountry(p)==='DZ')).buy,{CAD:500,DZD:70000});
assert.equal(stockOverview([],false).count,0);
const ids=(filters,records=phones)=>filterStock(records,filters).map(p=>p.id);
assert.deepEqual(ids({filter:'stock',stockSort:'oldest'}),['1','3','6']);
assert.deepEqual(ids({stockModelFilter:'Apple iPhone 16 Pro Max',stockCapacity:'512 Go',stockCondition:'neuf'}),['2']);
assert.deepEqual(ids({query:'16 pro max dore'}),['2']);
assert.deepEqual(ids({query:'351 111 111 111 111'}),['2']);
assert.deepEqual(ids({query:'Apple iPhone 14 128'}),['3']);
assert.deepEqual(ids({brand:'Samsung',filter:'stock'}),['6']);
assert.deepEqual(ids({routeFilter:'CA_DZ',filter:'transit'}),['5']);
assert.deepEqual(ids({stockSort:'recent'}),['6','5','4','3','2','1']);
assert.deepEqual(ids({stockSort:'model'}),['3','5','4','1','2','6']);
assert.deepEqual(ids({query:'nonexistent'}),[]);
assert.equal(phones[0].id,'1','Sorting must not mutate source');

// Exercise real stock renderer and reset in a minimal DOM simulation.
const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('./styles.css',import.meta.url),'utf8');
const nodes=new Map();
const $=selector=>{if(!nodes.has(selector))nodes.set(selector,{value:'',innerHTML:'',hidden:false,textContent:''});return nodes.get(selector)};
const chips=['all','stock','reserve','sold','transit'].map(filter=>({dataset:{filter},classList:{toggle:(key,value)=>{assert.equal(key,'active');}},setAttribute(k,v){this[k]=v}}));
const state={phones,view:'algerie',countryFilter:'DZ',filter:'stock',brand:'',query:'',stockSort:'recent'};
const context=vm.createContext({phonePayment,matchesPayment,fullManager:()=>false,stockPartnerId:()=>'',stockPartnerName:()=>'',stockCustomerName:()=>'',paymentLabel:()=>'', $, $$:()=>chips,state,access:{role:'admin'},stockOverview,filterStock,stockModel,physicalCountry,routes,money,boxMessage:(fr,ar)=>fr,esc:v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),countryLabel:p=>physicalCountry(p),statusText:v=>v,phoneAvatar:()=>'<span class="phone-avatar"></span>',emptyHTML:(a,b)=>a+' '+b,inventoryPages:{inventory:'',canada:'CA',algerie:'DZ',transit:'transit'},workCountry:()=> 'DZ'});
vm.runInContext(app.slice(app.indexOf('function stockConditionText('),app.indexOf('function wireBulkPrices(')),context);
const run=()=>vm.runInContext('renderInventory()',context);
run();
assert.equal($('#count-all').textContent,3);
assert.equal($('#count-stock').textContent,2);
assert.equal($('#count-reserve').textContent,1);
assert.match($('#stock-overview').innerHTML,/CAD/);
assert.match($('#stock-overview').innerHTML,/DZD/);
assert.match($('#inventory-list').innerHTML,/data-phone-id="3"/);
assert.doesNotMatch($('#inventory-list').innerHTML,/data-phone-id="2"/);
assert.match($('#inventory-list').innerHTML,/Non renseigné/);
assert.equal(chips[1]['aria-pressed'],'true');
state.stockCapacity='512 Go';state.filter='all';run();
assert.match($('#inventory-list').innerHTML,/data-phone-id="2"/);
assert.doesNotMatch($('#inventory-list').innerHTML,/data-phone-id="3"/);
assert.equal($('#stock-reset').hidden,false);
vm.runInContext('resetStockFilters(true);renderInventory()',context);
assert.equal(state.stockCapacity,'');assert.equal(state.countryFilter,'DZ');assert.equal(state.filter,'stock');assert.equal($('#stock-reset').hidden,true);
state.view='inventory';state.countryFilter='';state.filter='sold';run();
assert.match($('#inventory-list').innerHTML,/Vendu à/);
assert.match($('#inventory-list').innerHTML,/data-phone-id="4"/);
assert.doesNotMatch($('#inventory-list').innerHTML,/data-phone-id="1"/);
vm.runInContext('resetStockFilters(true);renderInventory()',context);
assert.equal(state.countryFilter,'');assert.equal(state.filter,'stock');assert.equal($('#stock-reset').hidden,true);
assert.match($('#inventory-list').innerHTML,/data-phone-id="1"/);
assert.doesNotMatch($('#inventory-list').innerHTML,/data-phone-id="(2|4|5)"/);
assert.match(html,/class="filter-chip active" data-filter="stock" aria-pressed="true"/);
state.view='transit';state.countryFilter='transit';state.filter='transit';run();
assert.equal($('#bulk-price-open').hidden,true);
assert.match($('#stock-overview').innerHTML,/Téléphones en transit/);
assert.match($('#inventory-list').innerHTML,/data-phone-id="5"/);
context.access.role='employee';state.view='canada';state.countryFilter='CA';state.filter='stock';run();
assert.equal($('#bulk-price-open').hidden,true);
assert.doesNotMatch($('#inventory-list').innerHTML,/data-phone-id="3"/);
for(const id of ['inventory-module','stock-overview','stock-sort','stock-model-filter','stock-capacity-filter','stock-condition-filter','stock-reset','inventory-scan','bulk-price-open','stock-country-field','inventory-list'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
assert.match(css,/\.stock-card-list\{grid-template-columns:minmax\(0,1fr\)/);
assert.match(css,/\.stock-phone-card:focus-visible/);
assert.match(app,/data-stock-ar/);
const cacheVersion=readFileSync(new URL('./sw.js',import.meta.url),'utf8').match(/stock-imei-app-v(\d+)-/)[1];
assert.ok(Number(cacheVersion)>=63);assert.ok(html.includes('app.mjs?v='+cacheVersion));
console.log('OK — stock par pays, devises distinctes, prix manquants, statuts, recherche multi-mots et IMEI secondaire, filtres, tri, réinitialisation et rendu simulé.');

