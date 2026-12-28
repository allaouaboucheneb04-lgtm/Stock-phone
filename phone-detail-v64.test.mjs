import assert from 'node:assert/strict';
import {phonePayment} from './customers.mjs';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {trade,saleMargin,estimatedSaleMargin,physicalCountry,routes,money,canAccess,bulkPriceEligible} from './core.mjs';
const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('./styles.css',import.meta.url),'utf8');
const parent=(id)=>html.indexOf('id="'+id+'"');
for(const id of ['phone-dialog','phone-form','phone-editor-scroll','phone-section-identity','phone-section-pricing','phone-section-location','phone-section-costs','phone-section-notes','form-correction-section','phone-submit','form-error','detail-dialog','detail-feedback','detail-actions','detail-content']){
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
}
for(const id of ['imei','imei2','brand','model','capacity','color','condition','serial','cost','price','supplier','location','notes','route','rate','transfer','shipping','prior-cad','prior-dzd','prior-dzd-rate','shipment-cad','shipment-dzd','correction-reason'])assert.equal((html.match(new RegExp('id="form-'+id+'"','g'))||[]).length,1,id);
assert.ok(parent('phone-section-identity')<parent('phone-section-pricing')&&parent('phone-section-pricing')<parent('phone-section-location'));
assert.ok(parent('phone-editor-scroll')<parent('form-correction-section')&&parent('form-correction-section')<parent('phone-submit'));
assert.match(css,/#detail-dialog\[open\],#phone-dialog\[open\]\{display:flex/);
assert.match(css,/#phone-editor-scroll\{[^}]*overflow:auto/);
assert.match(css,/#detail-dialog #detail-content\{[^}]*overflow:auto/);
assert.match(css,/\.fiche-imei-actions .btn\{[^}]*min-height:44px/);
assert.match(app,/state\.editReturnDetail=detailSection\?phone\.id:''/);
assert.match(app,/if\(saved\)\{openDetail\(saved\);detailFeedback/);
assert.match(app,/addEventListener\('close',\(\)=>\{const id=state\.editReturnDetail/);
assert.match(app,/state\.phoneSaving=true/);
assert.ok(Number(app.match(/\?v=(\d+)/)[1])>=64);

const sample={id:'phone-1',brand:'Apple',model:'iPhone 16 Pro Max <test>',capacity:'256 Go',color:'Titane naturel',condition:'neuf',imei:'356938035643809',imei2:'490154203237518',route:'CA_DZ',physicalCountry:'DZ',status:'stock',purchasePrice:450,listPrice:130000,notes:'Écran <script>alert(1)</script>',supplier:'Hakim',location:'Vitrine A',serial:'SN123',createdAt:'2026-12-20',invoiceRef:'F-21',shipping:30};
let country='DZ',lang='fr',opened=[],moves=[],calls=[];
const state={phones:[sample],events:[{phoneId:sample.id,at:'2026-12-20',summary:'Entrée'}]};
const access={role:'admin'};
const nodes=new Map();
function $(key){
  if(!nodes.has(key))nodes.set(key,{innerHTML:'',textContent:'',hidden:false,open:false,value:'',scrollTop:10,disabled:false,classList:{toggle(){},remove(){}},reset(){},close(){this.open=false;},dispatchEvent(e){calls.push(['input-event',key,e.type]);}});
  return nodes.get(key);
}
const esc=x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const tr=(fr,ar)=>lang==='fr'?fr:ar;
const context=vm.createContext({phonePayment,fullManager:()=>false,stockPartnerId:()=>'',stockPartnerName:()=>'',stockCustomerName:()=>'',paymentLabel:()=>'', $, $$:()=>[],state,access,trade,saleMargin,estimatedSaleMargin,locale:'fr-CA',routes,money,canAccess,bulkPriceEligible,physicalCountry,workCountry:()=>country,
  editablePhone:p=>access.role==='admin'&&(!(p.remittanceId||p.remittanceBatchId)||canAccess(access,'transfers')),boxMessage:tr,t:x=>x,esc,stockConditionText:x=>x,stockModel:p=>p.brand+' '+p.model,stockPrice:(v,c)=>Number(v)>0?money(v,c):'Non renseigné',
  countryLabel:p=>physicalCountry(p)==='DZ'?'Algérie':physicalCountry(p),statusText:p=>p,phoneAvatar:()=>'<span class="phone-avatar"></span>',phoneLabel:p=>p.brand+' '+p.model,costLabel:p=>money(trade(p).cost,trade(p).costCurrency),shipmentFeeLabel:()=> '25 CAD',dateText:x=>x||'—',eventSummary:x=>x,dialogOpen:id=>{opened.push(id);$('#'+id).open=true;},dialogClose:id=>{$('#'+id).open=false;},openEdit:(...a)=>calls.push(['edit',...a]),openLabel:(...a)=>calls.push(['label',...a]),setView:id=>calls.push(['view',id]),Event:class {constructor(type){this.type=type}},phoneSectionIds:{identity:'id',pricing:'price',location:'location',costs:'costs',notes:'notes',correction:'correction'},updateStatus:async(...a)=>moves.push(a),cancelRecordedSale:async p=>moves.push(['cancel-sale',p]),showToast:(...a)=>calls.push(['toast',...a]),language:'fr'});
const slice=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
vm.runInContext(slice('function marginReason','function marginStatus')+slice('function rateForPhone','function totals')+slice('function phoneDetailPermissions','async function updateStatus')+slice('async function detailAction','async function saveSale'),context);
const render=p=>{state.phones=[p];context.record=p;vm.runInContext('openDetail(record)',context);return [$('#detail-content').innerHTML,$('#detail-actions').innerHTML]};
let [body,footer]=render(sample);
assert.match(body,/CAD/);assert.match(body,/DZD/);assert.match(footer,/Prix à afficher/);assert.match(body,/data-copy-imei="356938035643809"/);assert.match(body,/data-copy-imei="490154203237518"/);assert.match(body,/data-detail-action="label2"/);assert.match(body,/data-detail-action="verify2"/);assert.match(body,/&lt;script&gt;/);assert.doesNotMatch(body,/<script>/);
assert.match(footer,/data-detail-action="sell"/);assert.match(body,/data-detail-action="reserve"/);assert.doesNotMatch(footer,/data-detail-action="reserve"/);assert.match(body,/data-detail-action="delete"/);assert.doesNotMatch(footer,/data-detail-action="delete"/);
assert.equal($('#detail-content').scrollTop,0);
await vm.runInContext("detailAction('edit-pricing')",context);
assert.equal(calls.at(-1)[0],'edit');assert.equal(calls.at(-1)[3],'pricing');
render(sample);await vm.runInContext("detailAction('label2')",context);assert.deepEqual(calls.at(-1).slice(0,2),['label',sample.imei2]);
await vm.runInContext("detailAction('verify2')",context);assert.equal($('#check-imei').value,sample.imei2);assert.equal(calls.at(-2)[1],'checks');
render(sample);await vm.runInContext("detailAction('reserve')",context);assert.equal(moves.at(-1)[1],'reserve');assert.equal(state.detailBusy,false);
render(sample);await vm.runInContext("detailAction('sell')",context);assert.equal(state.saleId,sample.id);assert.equal($('#sale-price').value,130000);
country='CA';[,footer]=render(sample);assert.doesNotMatch(footer,/data-detail-action="sell"/);const count=moves.length;await vm.runInContext("detailAction('sell')",context);assert.equal(moves.length,count);
country='DZ';const transit={...sample,status:'transit',shipmentId:'lot-1',carrier:'Transport A'};
[body,footer]=render(transit);assert.match(footer,/Confirme la réception/);assert.doesNotMatch(footer,/data-detail-action="(sell|reserve|return)"/);assert.doesNotMatch(body,/data-detail-action="delete"/);assert.match(body,/Transport A/);
await vm.runInContext("detailAction('reserve')",context);assert.equal(moves.length,count);
const reserve={...sample,status:'reserve'};[body,footer]=render(reserve);assert.match(body,/Remettre en stock/);
const sold={...sample,status:'sold',salePrice:125000,soldAt:'2026-12-21'};
[body,footer]=render(sold);assert.match(body,/Vendu à/);assert.match(body,/Prix initialement prévu/);assert.match(body,/Annuler la vente/);assert.match(body,/Transfert non confirmé/);
await vm.runInContext("detailAction('return')",context);assert.equal(moves.at(-1)[0],'cancel-sale');
const locked={...sold,remittanceId:'r-1',receivedCAD:650,remittanceRate:200};access.permissions=[];
[body,footer]=render(locked);assert.doesNotMatch(footer,/data-detail-action="(edit|return|sell)"/);assert.doesNotMatch(body,/data-detail-action="delete"/);assert.match(footer,/annulation verrouillée/);
access.permissions=undefined;access.role='employee';[body,footer]=render(sample);assert.doesNotMatch(body,/data-detail-action="(edit|delete)/);assert.doesNotMatch(footer,/data-detail-action="(edit|sell|reserve)"/);
access.role='admin';lang='ar';[body,footer]=render(sample);assert.match(footer,/سعر العرض/);assert.match(footer,/بيع/);
console.log('OK — nouvelle fiche, affichage CAD/DZD, IMEI 1/2, QR, vérification, accès direct aux prix, actions par statut et pays, transfert verrouillé, droits, arabe et structure mobile.');

const clipboardCalls=[];context.navigator={clipboard:{writeText:async value=>clipboardCalls.push(value)}};
context.setTimeout=()=>1;context.clearTimeout=()=>{};context.copyButton={dataset:{copyImei:sample.imei2},textContent:'Copier',classList:{toggle(){},remove(){}},setAttribute(){}};
lang='fr';
vm.runInContext(slice('async function copyPhoneImei','function wire()'),context);
await vm.runInContext('copyPhoneImei(copyButton)',context);
assert.deepEqual(clipboardCalls,[sample.imei2]);assert.equal(context.copyButton.textContent,'Copié ✓');
console.log('OK — copie asynchrone de l’IMEI sélectionné et retour visuel.');

