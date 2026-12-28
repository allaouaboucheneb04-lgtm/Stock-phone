import {partnerTarget} from './accounts.mjs?v=80';
import {createRevisionRefresh,isQuotaError} from './sync.mjs?v=84';
import { exchangeRates, partnerData, partnerStockValuation, mayAssignPhone } from './partnerships.mjs?v=80';
import { mountCustomers } from './customers-ui.mjs?v=80';
import { clientRecords,phonePayment,fullyCollected,matchesPayment } from './customers.mjs?v=80';
import { createPartnershipPage } from './partnerships-ui.mjs?v=82';
import { readCode128Image, boxScanPlan } from './box-code128.mjs?v=69';
import { t, locale, language, localizePage } from './language.mjs';
import { openLabel } from './labels.mjs';
import { normalizeImei, isValidImei, extractImeis, money, inventorySummary, saleMargin, salesMarginOverview, estimatedSaleMargin, estimatedSalesMarginOverview, csvEncode, allocateTransfer, reverseTransfer, canAccess, cashDay, cashFigures, supplierDirectory, physicalCountry, shipmentFees, correctionRoute, transitCorrection, bulkTransitPlan, shipmentRecords, feeCorrectionPlan, shippingShares, resolveReceipt, handoffEligible, handoffMatch, validateHandoff, expectedPurchaseRows, purchaseCheckResult, purchaseProgress, trade, tradeError, routes, validatePhoneDraft, editableCostFields, legacyFeeAmount, parseProviderDetails, BULK_PRICE_LIMIT, bulkPriceEligible, bulkPriceCurrency, bulkPriceSnapshot, bulkPriceAmount, planBulkPrices, manualReceiptSnapshot, stockOverview, stockModel, filterStock } from './core.mjs?v=80';
import { openPortal } from './portal.mjs?v=84';
import { access, resumeSession, watchAccess, watchInventoryRevision, loginGoogle, register, verifyAccount, resetPassword, invited, dismissInvitation, listData, commitChange, commitInvoiceChanges, commitBulkPrices, commitCashEvent, commitDeviceCheck, createPurchaseChecklist, recordPurchaseCheck, recordDeliveryMismatch, commitRapidReceipt, commitManualReceipt, confirmLocalScanBatch, providerCheck, reverseCashEvent, commitSupplier, commitCashClose, restoreData, syncCatalogCountries, loadPartnerships, savePartnership, loadStockPartners, loadCustomerRecords, commitCustomerAction, commitCustomerOrders, commitGlobalPayment, completeStoreBackup, loadStockDisplay, login, logout as endSession, shared } from './store.mjs?v=84';
import { lookupDeviceByImei } from './tac.mjs?v=69';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const state = { phones: [], events: [], partnerNames:new Map(), partnerAssignments:new Map(), partnerConfigs:new Map(), clientRecords:[], clientNames:new Map(), clientOrders:new Map(), view: 'home', filter: 'stock', query: '', brand: '', eventFilter: 'all', eventQuery: '', photo: '', editingId: null, detailId: null, saleId: null, scanner: null, scanning: false, scanningStart: false, scanOrigin: 'general', scanLocked: false, lookupSeq: 0, toastTimer: null };

function esc(input = '') { return String(input ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function dateText(raw) { if (!raw) return '—'; const d = new Date(raw); return Number.isNaN(d.valueOf()) ? '—' : new Intl.DateTimeFormat(locale, { dateStyle:'medium', timeStyle:'short' }).format(d); }
function todayDateText() { return new Intl.DateTimeFormat(locale, {day:'numeric',month:'long',year:'numeric'}).format(new Date()); }
function uuid() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function statusText(status) { return ({stock:t('En stock'),reserve:t('Réservé'),sold:t('Vendu'),transit:boxMessage('En transit','قيد الشحن')})[status] || status; }
function workCountry(){return ['CA','DZ'].includes(access?.workCountry)?access.workCountry:'';}
function requireWorkCountry(){if(workCountry())return true;showToast(boxMessage('Définis ton pays de travail dans Équipe.','حدد بلد عملك في الإعدادات.'),true);return false;}
function shipmentFeeLabel(p){const f=shipmentFees(p);return [f.CAD?money(f.CAD,'CAD'):'',f.DZD?money(f.DZD,'DZD'):''].filter(Boolean).join(' + ')||money(0,p.shipmentCurrency==='DZD'?'DZD':'CAD');}
function costLabel(p){const v=trade(p);return money(v.cost,v.costCurrency)+(v.pendingShipmentDZD?' + '+money(v.pendingShipmentDZD,'DZD'):'')+(v.feeReview?' · '+boxMessage('Frais à vérifier','تكاليف للمراجعة'):'');}
function countryLabel(p){return ({CA:boxMessage('Canada','كندا'),DZ:boxMessage('Algérie','الجزائر'),transit:boxMessage('En transit','قيد الشحن'),unknown:boxMessage('À localiser','غير محدد')})[physicalCountry(p)];}
function phoneLabel(phone) { return `${phone.brand} ${phone.model}${phone.capacity ? ` · ${phone.capacity}` : ''}`; }
function phoneAvatar(phone) { const src = typeof phone.photo === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(phone.photo) ? `<img src="${phone.photo}" alt="Photo du téléphone">` : '<svg><use href="#i-phone"/></svg>'; return `<span class="phone-avatar">${src}</span>`; }
function showToast(message, error = false) { const node=$('#toast'); node.textContent=message; node.classList.toggle('error',error); node.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer=setTimeout(()=>node.classList.remove('show'),3400); }
function dialogOpen(name) { const dialog=$(`#${name}`); if (!dialog.open) dialog.showModal(); }
function dialogClose(name) { const dialog=$(`#${name}`); if (dialog?.open){if(name==='bulk-price-dialog'&&state.bulkPriceSaving)return;if(name==='quick-price-dialog'&&state.quickPriceSaving)return;if(name==='phone-dialog'&&state.phoneSaving)return;if(name==='sale-dialog'&&state.saleSaving)return;if(name==='detail-dialog'&&state.detailBusy)return;if(name==='scan-dialog'&&!rapidCloseAllowed())return;dialog.close();} }

function fullManager(){return access?.role==='admin'&&!Object.hasOwn(access,'permissions');}
function stockPartnerId(p){return state.partnerAssignments?.get(p.id)||'';}
function stockPartnerName(p){const id=stockPartnerId(p);return id?(state.partnerNames?.get(id)||boxMessage('Partenaire à vérifier','شريك للمراجعة')):'';}
function stockPartnerDisplay(p){
  return state.partnerError?boxMessage('Affectation indisponible','التخصيص غير متاح'):stockPartnerName(p)||boxMessage('Non affecté','غير مخصص');
}
function stockRateLabel(p){
  const q=rateForPhone(p);
  return q?exchangeLabel(q,false):boxMessage('Aucun taux applicable','لا يوجد سعر قابل للتطبيق');
}
function partnerOptions({remove=false,placeholder=false}={}){
  const tr=boxMessage;
  return (placeholder?'<option value="__choose">'+esc(tr('Choisir un partenaire…','اختر شريكًا…'))+'</option>':'')+
    '<option value="">'+esc(remove?tr('Sans partenaire / retirer','بدون شريك / إزالة'):tr('Non affecté','غير مخصص'))+'</option>'+
    [...(state.partnerNames||new Map())].map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('');
}
function setupNewPartnerField(phone=null){
  const wrap=$('#form-partner-wrap'),select=$('#form-partner');
  if(!wrap||!select)return;
  wrap.hidden=!!phone||!fullManager()||!!state.partnerError;
  select.disabled=wrap.hidden;select.innerHTML=partnerOptions();select.value='';
  $('#form-partner-label').textContent=boxMessage('Partenaire / magasin associé','الشريك / المتجر المرتبط');
  const note=()=>{const quote=state.fxRates?.byPartner.get(select.value);$('#form-partner-rate').textContent=quote?exchangeLabel(quote,false):select.value?boxMessage('Taux indisponible','السعر غير متاح'):boxMessage('Facultatif · affectation possible plus tard','اختياري · يمكن التخصيص لاحقًا');};
  select.onchange=note;note();
}
function stockCustomerName(p){
  const order=fullManager()?state.clientOrders?.get(p.id):null;
  return order&&order.orderId===p.customerOrderId?(state.clientNames?.get(order.customerId)||''):p.saleCustomer||'';
}
function paymentLabel(p){
  const tr=boxMessage,info=phonePayment(p);
  return ({paid:tr('Payé','مدفوع'),confirmed:tr('Encaissement confirmé','قبض مؤكد'),partial:tr('Paiement partiel','مدفوع جزئيًا'),credit:tr('Remis non payé','تم التسليم دون دفع'),reserve:tr('Réservé','محجوز'),legacy:tr('Paiement à vérifier','الدفع للمراجعة'),review:tr('À vérifier','للمراجعة'),none:tr('Disponible','متاح')})[info.status]||'';
}
function customerPagePhone(id,intent=''){
  if(!fullManager())return;
  dialogClose('detail-dialog');setView('clients');state.clientsPage?.focusPhone(id,intent);
}
async function reload({force=false}={}) {
  state.reloadActive=(state.reloadActive||0)+1;state.updateSyncStatus?.();
  try{
  const seq=(state.reloadSeq||0)+1;state.reloadSeq=seq;const actor=access?.uid,shop=access?.shop;
  const manager=fullManager(),full=state.view==='clients';
  const result = manager?await loadStockDisplay({full,force}):await listData({force});
  if(seq!==state.reloadSeq||actor!==access?.uid||shop!==access?.shop)return;
  state.phones=result.phones.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  state.events=result.events.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  if(fullManager()){
    const partnerResult=result.partners,clientResult=result.clients;
    if(!partnerResult||!clientResult)return;
    state.partnerError=partnerResult.status==='rejected'?partnerResult.reason:null;
    const partners=partnerResult.status==='fulfilled'?partnerResult.value:[];
    const partnerIndex=partnerData(partners);
    state.partnerConfigs=new Map(partnerIndex.partners.map(r=>[r.id,r]));
    state.partnerNames=new Map(partnerIndex.partners.map(r=>[r.id,r.name+' · '+r.storeName]));
    state.partnerAssignments=partnerIndex.assignments;
    state.fxRates=state.partnerError?null:exchangeRates(state.phones,partners);
    state.clientError=clientResult.status==='rejected'?clientResult.reason:null;
    state.clientRecords=clientResult.status==='fulfilled'?clientResult.value:[];
    state.clientFull=result.full&&clientResult.status==='fulfilled';
    const clients=clientRecords(state.clientRecords);state.clientNames=new Map(clients.clients.map(c=>[c.id,c.name]));state.clientOrders=new Map(clients.active.map(o=>[o.phoneId,o]));
  }else{state.partnerError=null;state.fxRates=null;state.partnerConfigs.clear();state.partnerNames.clear();state.partnerAssignments.clear();state.clientNames.clear();state.clientOrders.clear();state.clientRecords=[];state.clientFull=false;state.clientError=null;state.clientsPage=null;$('#clients-host')?.replaceChildren();}
  state.inventoryVersion=result.inventoryVersion;
  state.syncInfo=result.syncInfo;
  state.lastSyncAt=Date.now();
  state.syncError=state.partnerError||state.clientError||null;
  render();
  }catch(error){state.syncError=error;if(error.code==='stock-access-changed')location.reload();throw error;}
  finally{state.reloadActive--;state.updateSyncStatus?.();state.scheduleRevisionRefresh?.();}
}
function render() { renderDashboard(); renderInventory(); renderHistory(); if(state.view==='cash')renderCashSummary(); if(state.view==='suppliers')renderSupplierList(); if(state.view==='checks')refreshDeviceCheckHistory(); if(state.view==='purchasecheck')refreshPurchaseList(); syncSupplierOptions(); if(state.view==='clients'&&!state.clientsSaving)state.clientsPage?.render(); }
function renderCurrencyTotals(id,values){
  const node=document.getElementById(id);if(!node)return;
  node.replaceChildren();
  const format=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2});
  for(const code of ['CAD','DZD']){
    const row=document.createElement('div');row.className='currency-total';
    const tag=document.createElement('span');tag.className='currency-tag';tag.dir='ltr';tag.textContent=code;
    const amount=document.createElement('strong');amount.className='currency-amount';amount.dir='ltr';amount.textContent=values[code]===null?'—':format.format(Number(values[code])||0);
    row.append(tag,amount);node.append(row);
  }
}
function marginReason(reason){
  const tr=boxMessage;
  return ({
    'sale-price':tr('Prix de vente manquant','سعر البيع غير موجود'),
    'purchase-price':tr('Prix d’achat à vérifier','سعر الشراء للمراجعة'),
    'fee-review':tr('Frais à vérifier','تكاليف للمراجعة'),
    'remittance':tr('Transfert non confirmé','التحويل غير مؤكد'),
    'conversion':tr('Conversion des frais en attente','بانتظار تحويل التكاليف'),
    'invalid':tr('Montants à vérifier','مبالغ للمراجعة')
  })[reason]||'';
}
function marginStatus(summary){
  const tr=boxMessage;
  if(!summary.sold)return tr('Aucune vente enregistrée.','لا توجد مبيعات مسجلة.');
  const head=summary.calculated+'/'+summary.sold+' '+tr('marges calculées','أرباح محسوبة');
  return head+(summary.pending?' · '+summary.pending+' '+tr('en attente','قيد الانتظار')+' : '+Object.entries(summary.reasons).map(([reason,n])=>n+' '+marginReason(reason)).join(' · '):'');
}
function marginTotals(summary){
  return ['CAD','DZD'].map(c=>summary.display[c]===null?'— '+c:money(summary.display[c],c)).join(' · ');
}
function marginPendingSales(summary){
  return Object.entries(summary.pendingSales).filter(([,v])=>v>0).map(([c,v])=>money(v,c)).join(' · ');
}
function rateForPhone(p){return state.fxRates?.forPhone(p)||null;}
function exchangeLabel(q,includeName=true){
  const tr=boxMessage,number=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:4});
  const source=q.source==='partner-initial'?tr('taux initial provisoire','السعر الأولي المؤقت'):q.source==='partner-actual'?tr('moyenne du partenaire','متوسط الشريك'):tr('moyenne du magasin','متوسط المتجر');
  const name=includeName&&q.partnerId?state.partnerNames?.get(q.partnerId):'';
  return (name?name+' : ':'')+number.format(q.rate)+' DZD/CAD · '+source;
}
function estimatedMarginStatus(m){
  const tr=boxMessage;
  let result=m.estimated+' '+tr('marge(s) estimée(s) au taux actuel','أرباح تقديرية بالسعر الحالي');
  if(m.initial)result+=' · '+m.initial+' '+tr('au taux initial provisoire','بالسعر الأولي المؤقت');
  if(m.unavailable)result+=' · '+m.unavailable+' '+tr('non calculables (total partiel)','غير قابلة للحساب (إجمالي جزئي)');
  if(m.noRate)result+=' ('+m.noRate+' '+tr('sans taux disponible','دون سعر متاح')+')';
  if(!m.estimated&&m.noRate&&!state.fxRates)result+=' · '+tr('Taux partenaires non accessibles ou non chargés','أسعار الشركاء غير متاحة أو غير محملة');
  const known=m.actual.calculated+m.estimated;
  if(known){
    result+=' · '+tr('Équivalents non cumulables','قيم متكافئة لا تجمع');
    if(m.equivalentCounts.CAD!==known||m.equivalentCounts.DZD!==known)result+=' · '+tr('Conversion partielle : ','تحويل جزئي: ')+'CAD '+m.equivalentCounts.CAD+'/'+known+' · DZD '+m.equivalentCounts.DZD+'/'+known;
  }
  return result;
}
function projectedTotals(m){return ['CAD','DZD'].map(c=>m.equivalentDisplay[c]===null?'— '+c:money(m.equivalentDisplay[c],c)).join(' · ');}
function currentStockValuation(phones){
  return fullManager()&&!state.partnerError?partnerStockValuation(phones,rateForPhone):null;
}
function stockValueDisplay(v){
  return v.count&&!v.valued?{CAD:null,DZD:null}:{CAD:v.CAD,DZD:v.DZD};
}
function stockValueTitle(v){
  const tr=boxMessage;
  return v?(v.missing?tr('Valeur du stock au taux actuel (partielle)','قيمة المخزون بسعر الصرف الحالي (جزئية)'):tr('Valeur du stock au taux actuel','قيمة المخزون بسعر الصرف الحالي')):tr('Valeur du stock','قيمة المخزون');
}
function stockValuationNote(v){
  const tr=boxMessage;
  let note=v.valued+'/'+v.count+' '+tr('téléphone(s) valorisé(s) · équivalents non cumulables','هاتف مقيم · قيم متكافئة لا تجمع');
  if(v.initial)note+=' · '+v.initial+' '+tr('au taux initial provisoire','بالسعر الأولي المؤقت');
  if(v.noRate)note+=' · '+v.noRate+' '+tr('sans taux disponible','دون سعر متاح');
  if(v.invalid)note+=' · '+v.invalid+' '+tr('coût(s) à vérifier','تكاليف للمراجعة');
  if(v.rates.length===1)note+=' · '+exchangeLabel(v.rates[0]);
  if(v.rates.length>1)note+=' · '+tr('Taux propres aux partenariats','أسعار خاصة بالشراكات');
  return note;
}
function stockNativeLabel(v){
  return boxMessage('Coûts enregistrés avant conversion : ','التكاليف المسجلة قبل التحويل: ')+money(v.native.CAD,'CAD')+' + '+money(v.native.DZD,'DZD');
}
function projectedQuote(p){return estimatedSaleMargin(p,rateForPhone(p));}
function projectionLine(p){
  const e=projectedQuote(p);
  return e?money(e.profit,e.currency)+' · '+exchangeLabel(e):'';
}
function totals(values) {
  const parts = Object.entries(values).filter(([,v])=>v !== 0);
  return parts.length ? parts.map(([currency,v])=>money(v,currency)).join(' · ') : '0';
}
function editablePhone(p){return access?.role==='admin'&&(!(p.remittanceId||p.remittanceBatchId)||canAccess(access,'transfers'));}
function currentCorrection(old){const select=$('#country-correction-select');return correctionRoute(old,select?.value||'');}
function correctionError(e){return ({'Location locked':boxMessage('La localisation est liée à une expédition ou une vente.','الموقع مرتبط بشحنة أو بعملية بيع.'),'Invalid route':boxMessage('Trajet invalide.','مسار غير صالح.'),'Prior fees':boxMessage('Des frais antérieurs existent dans une autre devise. Corrige-les avant de changer le trajet.','توجد تكاليف سابقة بعملة أخرى. صححها قبل تغيير المسار.')})[e.message]||e.message;}

const costFieldIds={shipping:'form-shipping',transferPct:'form-transfer',priorCostCAD:'form-prior-cad',priorCostDZD:'form-prior-dzd',priorCostDZDRate:'form-prior-dzd-rate',shipmentCostCAD:'form-shipment-cad',shipmentCostDZD:'form-shipment-dzd'};
function costInputValues(){const out={};for(const [key,id] of Object.entries(costFieldIds)){const input=$('#'+id);if(!input.disabled)out[key]=input.value;}return out;}
function updateCostEditor(old,route,correction){
  const tr=boxMessage,editing=!!old&&editablePhone(old),locked=!!correction?.changed;
  $('#form-cost-editor').hidden=!editing;
  $('#form-shipment-cost-editor').hidden=!old?.shipmentId;
  $('#form-cost-warning').textContent=locked?tr('Enregistre le changement de pays avant de modifier les frais.','احفظ تغيير البلد قبل تعديل التكاليف.'):tr('Montants par téléphone. Mets 0 pour supprimer un frais en double. Le total du lot sera recalculé sans modifier les autres téléphones.','المبالغ لكل هاتف. ضع 0 لحذف تكلفة مكررة. يعاد حساب إجمالي الشحنة دون تعديل الهواتف الأخرى.');
  $('#form-shipping-label').textContent=tr('Autres frais / anciens frais d’envoi','تكاليف أخرى / تكاليف إرسال سابقة')+' ('+routes[route][2]+')';
  $('#form-transfer-label').textContent=tr('Commission historique (%)','العمولة السابقة (%)');
  $('#form-prior-cad-label').textContent=tr('Frais antérieurs (CAD)','تكاليف سابقة (CAD)');
  $('#form-prior-dzd-label').textContent=tr('Frais antérieurs (DZD)','تكاليف سابقة (DZD)');
  $('#form-shipment-cad-label').textContent=tr('Transport de ce téléphone (CAD)','نقل هذا الهاتف (CAD)');
  $('#form-shipment-dzd-label').textContent=tr('Transport de ce téléphone (DZD)','نقل هذا الهاتف (DZD)');
  $('#form-transfer-wrap').hidden=route==='CA_DZ';$('#form-prior-cad-wrap').hidden=route==='DZ_DZ';
  for(const [key,id] of Object.entries(costFieldIds))$('#'+id).disabled=!editing||locked||key==='transferPct'&&route==='CA_DZ'||key==='priorCostCAD'&&route==='DZ_DZ'||key.startsWith('shipmentCost')&&!old?.shipmentId;
  updateCostPreview(old,route);
}
function updateCostPreview(old,route){
  if(!old||!editablePhone(old))return;
  try{const draft={...old,...editableCostFields(old,costInputValues(),route),route,purchasePrice:Number($('#form-cost').value||0),listPrice:Number($('#form-price').value||0)};$('#form-cost-preview').textContent=boxMessage('Nouveau coût de revient : ','التكلفة الجديدة: ')+costLabel(draft);}
  catch{$('#form-cost-preview').textContent=boxMessage('Vérifie les montants saisis.','تحقق من المبالغ المدخلة.');}
}
function editSnapshot(value){if(value===null||typeof value!=='object')return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(editSnapshot).join(',')+']';return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+editSnapshot(value[k])).join(',')+'}';}

function setupCorrection(phone){
  const tr=boxMessage,select=$('#country-correction-select');
  const enabled=!!phone&&editablePhone(phone)&&!phone.shipmentId&&['stock','reserve'].includes(phone.status)&&!phone.remittanceId&&!phone.remittanceBatchId;
  $('#form-country-correction').hidden=!enabled;select.disabled=!enabled;select.value='';
  $('#country-correction-label').textContent=tr('Corriger le pays / trajet','تصحيح البلد / المسار');
  for(const [i,label] of [[0,tr('Conserver la localisation actuelle','الاحتفاظ بالموقع الحالي')],[1,tr('Canada — Achat CAD / Vente CAD','كندا — شراء CAD / بيع CAD')],[2,tr('Algérie — Achat CAD / Vente DZD','الجزائر — شراء CAD / بيع DZD')],[3,tr('Algérie — Achat DZD / Vente DZD','الجزائر — شراء DZD / بيع DZD')]])select.options[i].textContent=label;
  $('#country-correction-warning').textContent=tr('Uniquement pour corriger une erreur de saisie, pas pour expédier un appareil.','لتصحيح خطأ إدخال فقط وليس لشحن جهاز.');
  $('#form-correction-section').hidden=!phone;$('#form-correction-reason').required=false;$('#form-correction-reason').disabled=!phone;
  $('#form-correction-heading').textContent=tr('Correction de la fiche','تصحيح بطاقة الهاتف');$('#form-correction-label').textContent=tr('Motif (facultatif sauf correction sensible)','السبب (اختياري إلا للتصحيح الحساس)');
  $('#form-correction-info').textContent=phone?.shipmentId?tr('La réception et le transporteur restent inchangés. Tu peux corriger les frais individuels ici ou les frais du lot dans le suivi des expéditions.','تبقى معلومات الاستلام والناقل كما هي. يمكنك تعديل تكاليف الهاتف هنا أو تكاليف الشحنة في متابعة الشحنات.'):tr('Les anciennes valeurs et le motif seront enregistrés dans l’historique.','سيتم حفظ القيم السابقة والسبب في السجل.');
  $('#form-cost').required=false;$('#form-price').required=false;
  state.correctionChoice='';state.editSnapshot=phone?editSnapshot(phone):'';
}
function updateRoute() {
  const old=state.phones.find(p=>p.id===state.editingId);
  let correction=null;try{if(old)correction=currentCorrection(old);}catch(e){$('#country-correction-warning').textContent=correctionError(e);}
  const route=correction?.route||old?.route||$('#form-route').value||'CA_CA';
  const [,buy,sell]=routes[route];
  const country=correction?.changed?correction.country:old?physicalCountry(old):workCountry();
  const named=code=>({CA:boxMessage('Canada','كندا'),DZ:boxMessage('Algérie','الجزائر'),transit:boxMessage('En transit','قيد الشحن'),unknown:boxMessage('À localiser','غير محدد')})[code]||'—';
  $('#form-current-country').textContent=named(country);
  $('#form-purchase-country').textContent=named(buy==='CAD'?'CA':'DZ');
  $('#form-sale-country').textContent=named(sell==='CAD'?'CA':'DZ');
  $('#form-country-status').textContent=statusText(old?.status||'stock');
  $('#form-country-hint').textContent=old?boxMessage('La localisation d’un lot expédié reste liée à la réception. Pour une fiche non expédiée, corrige une erreur de pays ci-dessous.','يبقى موقع الشحنة مرتبطًا بالاستلام. للبطاقات غير المشحونة يمكن تصحيح البلد أدناه.'):boxMessage('Le pays est renseigné automatiquement depuis ton compte.','يتم تحديد البلد تلقائيًا من حسابك.');
  $('#buy-label').textContent=t('Prix d’achat')+' ('+buy+')';
  $('#ask-label').textContent=boxMessage('Prix de vente prévu','سعر البيع المتوقع')+' ('+sell+')';
  $('#form-price-hint').textContent=buy!==sell?boxMessage('Achat en CAD, prix de vente en DZD. Le taux réel sera calculé lors du transfert d’argent.','الشراء بالدولار الكندي والبيع بالدينار. يحسب سعر الصرف عند تحويل الأموال.'):boxMessage('Les prix sont exprimés dans la devise du marché de vente.','الأسعار بعملة سوق البيع.');
  const summary=$('#form-shipping-summary');
  summary.textContent=old?.shipmentId?boxMessage('Transporteur : ','الناقل: ')+(old.carrier||'—')+' · '+boxMessage('Transport par téléphone : ','تكلفة شحن الهاتف: ')+shipmentFeeLabel(old):boxMessage('Aucune expédition enregistrée pour ce téléphone.','لا توجد شحنة مسجلة لهذا الهاتف.');
  const legacy=$('#form-legacy-fees');
  legacy.hidden=!old||!Object.keys(old.legacyFeeReview||{}).length;
  const priorRate=$('#form-prior-dzd-rate');
  $('#prior-dzd-rate-wrap').hidden=false;
  $('#prior-dzd-rate-label').textContent=boxMessage('Taux réel des anciens frais (DZD/CAD)','سعر الصرف الفعلي للتكاليف السابقة (DZD/CAD)');
  $('#prior-dzd-rate-hint').textContent=boxMessage('Laisse vide si le taux est inconnu. Les frais restent séparés en DZD.','اتركه فارغًا إذا كان السعر غير معروف. تبقى التكاليف منفصلة بالدينار.');
  legacy.open=false;
  $('#form-legacy-summary').textContent=[Object.keys(old?.legacyFeeReview||{}).length?boxMessage('Anciens frais à vérifier : ','تكاليف سابقة للمراجعة: ')+Object.entries(old.legacyFeeReview).map(([k,v])=>k+' = '+v).join(' · '):'',Number(old?.shipping||0)?boxMessage('Anciens frais : ','تكاليف سابقة: ')+money(old.shipping,sell):'',Number(old?.transferPct||0)?boxMessage('Ancienne commission : ','عمولة سابقة: ')+old.transferPct+' %':'',Number(old?.priorCostCAD||0)?boxMessage('Frais antérieurs CAD : ','تكاليف سابقة بالدولار الكندي: ')+money(old.priorCostCAD,'CAD'):'',Number(old?.priorCostDZD||0)?boxMessage('Frais antérieurs DZD : ','تكاليف سابقة بالدينار: ')+money(old.priorCostDZD,'DZD'):''].filter(Boolean).join(' · ');
  updateCostEditor(old,route,correction);
}
function localDay(date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}
function renderSalesReport() {
  const mode = $('#report-mode').value;
  const result = $('#report-result');
  for (const label of $$('[data-period]')) label.hidden = !label.dataset.period.split(' ').includes(mode);
  $('#report-day-label').textContent = mode === 'week' ? t('Date dans la semaine') : t('Date');
  let start, end, caption = '';
  if (mode === 'day' || mode === 'week') {
    start = end = $('#report-day').value;
    if (start && mode === 'week') {
      const monday = new Date(start + 'T12:00:00');
      monday.setDate(monday.getDate() - (monday.getDay()+6)%7);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate()+6);
      start = localDay(monday);
      end = localDay(sunday);
      caption = t('Du ') + monday.toLocaleDateString(locale) + t(' au ') + sunday.toLocaleDateString(locale) + ' · ';
    }
  } else if (mode === 'month') {
    const month = $('#report-month').value;
    if (month) { start = month + '-01'; end = month + '-31'; }
  } else if (mode === 'custom') {
    start = $('#report-start').value;
    end = $('#report-end').value;
  }
  if (mode !== 'all' && (!start || !end || end < start)) {
    result.textContent = start && end ? t('La fin doit être le même jour ou après le début.') : t('Choisis les dates de la période.');
    return;
  }
  const revenue = {CAD:0,DZD:0};
  const reportPhones=[];
  let count = 0; const collected={CAD:0,DZD:0},debts={CAD:0,DZD:0};let legacy=0;
  for (const phone of state.phones) {
    if (phone.status !== 'sold') continue;
    if (mode !== 'all') {
      const date = new Date(phone.soldAt);
      if (!phone.soldAt || Number.isNaN(date.getTime())) continue;
      const key = localDay(date);
      if (key < start || key > end) continue;
    }
    const t = trade(phone);
    revenue[t.sell] += Number(phone.salePrice || 0); const pm=phonePayment(phone);if(pm.known&&!pm.invalid){collected[t.sell]+=pm.paid;debts[t.sell]+=pm.due;}else legacy++;
    reportPhones.push(phone);
    count++;
  }
  const margins=salesMarginOverview(reportPhones),unpriced=marginPendingSales(margins),estimate=estimatedSalesMarginOverview(reportPhones,rateForPhone);
  result.textContent = caption + count + (count === 1 ? t(' vente') : t(' ventes')) + boxMessage(' · Ventes facturées ',' · المبيعات المسجلة ') + totals(revenue) + boxMessage(' · Encaissé suivi à ce jour ',' · المقبوض المتابع حتى اليوم ') + totals(collected) + boxMessage(' · Créances restantes ',' · المستحقات المتبقية ') + totals(debts) + (legacy?' · '+legacy+' '+boxMessage('vente(s) sans suivi de paiement','مبيعات دون متابعة الدفع'):'') + boxMessage(' · Marge calculable : ',' · الربح القابل للحساب: ') + marginTotals(margins) + ' · '+marginStatus(margins)+(unpriced?' · '+boxMessage('Valeur des ventes en attente de marge : ','قيمة المبيعات بربح غير محسوب: ')+unpriced:'') + boxMessage(' · Marge totale estimée (au taux actuel) : ',' · الربح الإجمالي التقديري بالسعر الحالي: ')+projectedTotals(estimate)+' · '+estimatedMarginStatus(estimate);
}
let financialDetailKind='',editReturnFinance='';
function showFinancialDetail(kind){
  financialDetailKind=kind;const tr=boxMessage,host=$('#finance-detail-content');
  const titles={stock:tr('Téléphones disponibles','الهواتف المتاحة'),reserve:tr('Téléphones réservés','الهواتف المحجوزة'),sold:tr('Ventes enregistrées','المبيعات المسجلة'),value:tr('Détail de la valeur du stock','تفاصيل قيمة المخزون'),profit:tr('Détail des marges','تفاصيل الأرباح')};
  $('#finance-detail-title').textContent=titles[kind]||'Stock Phone';host.replaceChildren();
  const node=(parent,tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;parent.append(e);return e;};
  const button=(parent,label,fn,cls='btn btn-outline')=>{const b=node(parent,'button',label,cls);b.type='button';b.onclick=fn;return b;};
  const phones=state.phones.filter(p=>kind==='value'?p.status!=='sold':kind==='profit'||kind==='sold'?p.status==='sold':kind==='stock'?p.status==='stock'&&['CA','DZ'].includes(physicalCountry(p)):p.status==='reserve');
  const summary=inventorySummary(phones);
  node(host,'p',phones.length+' '+tr('téléphone(s)','هاتف'));
  if(kind==='value'||kind==='profit'||kind==='sold'){
    const revenue={CAD:0,DZD:0};for(const p of phones)revenue[trade(p).sell]+=Number(p.salePrice||0);
    const valuation=kind==='value'?currentStockValuation(phones):null;
    if(valuation)node(host,'h3',stockValueTitle(valuation));
    const values=kind==='value'?(valuation?stockValueDisplay(valuation):summary.costs):kind==='profit'?summary.margins.display:revenue;
    const total=node(host,'div','','finance-detail-total');
    for(const c of ['CAD','DZD'])node(total,'strong',values[c]===null?'— '+c:money(values[c],c));
    if(valuation){node(host,'p',stockValuationNote(valuation));node(host,'p',stockNativeLabel(valuation));for(const q of valuation.rates)node(host,'p',exchangeLabel(q)+' · '+q.count+' '+tr('téléphone(s)','هاتف'));}
    if(kind!=='value'){
      const m=summary.margins;node(host,'p',marginStatus(m));const pending=marginPendingSales(m);if(pending)node(host,'p',tr('Valeur des ventes en attente de marge : ','قيمة المبيعات بربح غير محسوب: ')+pending);
      const estimate=estimatedSalesMarginOverview(phones,rateForPhone);
      node(host,'h3',tr('Marge totale estimée (réelle + estimations)','الربح الإجمالي التقديري (الفعلي + التقديري)'));
      const projected=node(host,'div','','finance-detail-total');for(const c of ['CAD','DZD'])node(projected,'strong',estimate.equivalentDisplay[c]===null?'— '+c:money(estimate.equivalentDisplay[c],c));
      node(host,'p',estimatedMarginStatus(estimate));
      if(estimate.estimated)node(host,'p',tr('Dont marge estimée non transférée : ','منها ربح تقديري لم يحول: ')+money(estimate.pendingDisplay.CAD,'CAD'));
      for(const q of estimate.rates)node(host,'p',exchangeLabel(q)+' · '+q.count+' '+tr('vente(s)','مبيعات'));
      node(host,'p',tr('Les estimations ne sont ni des encaissements ni des transferts confirmés.','التقديرات ليست مبالغ مقبوضة أو تحويلات مؤكدة.'));
    }
  }
  const links=node(host,'div','','finance-detail-links');
  button(links,tr('Caisse et paiements','الصندوق والمدفوعات'),()=>{dialogClose('finance-detail-dialog');setView('cash');});
  button(links,tr('Transferts d’argent','تحويل الأموال'),()=>{dialogClose('finance-detail-dialog');setView('finance');});
  if(fullManager()){button(links,tr('Affecter des téléphones','تخصيص الهواتف'),()=>{dialogClose('finance-detail-dialog');state.openStockAssignment?.('',kind==='profit'||kind==='sold'?'sold':'all');},'btn btn-dark');button(links,tr('Partenariats et taux','الشراكات وأسعار الصرف'),()=>{dialogClose('finance-detail-dialog');setView('partnerships');});}
  const searchLabel=node(host,'label',tr('Rechercher modèle ou IMEI','البحث عن الطراز أو IMEI'),'form-field');const search=document.createElement('input');search.type='search';searchLabel.append(search);
  const list=node(host,'div','','finance-detail-list');
  for(const p of phones){
    const row=node(list,'article','','shipment-device-row');
    node(row,'strong',phoneLabel(p));node(row,'p','IMEI : '+p.imei);node(row,'p',statusText(p.status)+' · '+countryLabel(p));if(fullManager()){node(row,'p',tr('Partenaire : ','الشريك: ')+stockPartnerDisplay(p));node(row,'p',tr('Taux : ','السعر: ')+stockRateLabel(p));}
    node(row,'p',tr('Achat : ','الشراء: ')+money(p.purchasePrice,trade(p).buy));
    node(row,'p',tr('Transport du lot : ','نقل الشحنة: ')+shipmentFeeLabel(p));
    if(Number(p.shipping||0))node(row,'p',tr('Autres frais : ','تكاليف أخرى: ')+money(p.shipping,trade(p).sell));
    if(Number(p.priorCostCAD||0))node(row,'p',tr('Frais antérieurs CAD : ','تكاليف سابقة CAD: ')+money(p.priorCostCAD,'CAD'));
    if(Number(p.priorCostDZD||0))node(row,'p',tr('Frais antérieurs DZD : ','تكاليف سابقة DZD: ')+money(p.priorCostDZD,'DZD'));
    if(trade(p).feeReview)node(row,'p',tr('Frais à vérifier : ','تكاليف للمراجعة: ')+Object.entries(p.legacyFeeReview||{}).map(([k,v])=>k+' = '+v).join(' · '));
    node(row,'p',tr('Coût de revient : ','التكلفة: ')+costLabel(p));
    if(kind==='value'){const v=currentStockValuation([p]);if(v?.valued)node(row,'p',tr('Valeur au taux actuel : ','القيمة بالسعر الحالي: ')+money(v.CAD,'CAD')+' / '+money(v.DZD,'DZD'));}
    if(p.status==='sold'){
      node(row,'p',tr('Vente : ','البيع: ')+money(p.salePrice,trade(p).sell));
      const m=saleMargin(p);node(row,'p',tr('Marge réelle : ','الربح الفعلي: ')+(m.profit===null?marginReason(m.reason):money(m.profit,m.currency)));const projection=projectionLine(p);if(projection)node(row,'p',tr('Marge estimée : ','الربح التقديري: ')+projection);
      if(p.remittanceId)node(row,'p',tr('Montant reçu : ','المبلغ المستلم: ')+money(p.receivedCAD,'CAD'));
    }
    const actions=node(row,'div','','finance-detail-links');
    button(actions,tr('Détails du téléphone','تفاصيل الهاتف'),()=>{dialogClose('finance-detail-dialog');openDetail(p);});
    if(editablePhone(p))button(actions,tr('Modifier la fiche et les frais','تعديل البطاقة والتكاليف'),()=>{dialogClose('finance-detail-dialog');openEdit(p,kind);},'btn btn-dark');
    if(p.status==='sold'&&!p.customerOrderId&&!p.remittanceId&&!p.remittanceBatchId&&access.role==='admin')button(actions,tr('Annuler la vente','إلغاء البيع'),async()=>{await cancelRecordedSale(p);if($('#finance-detail-dialog').open)showFinancialDetail(kind);});
  }
  if(!phones.length)node(list,'p',tr('Aucune opération.','لا توجد عمليات.'));
  search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const row of list.children)row.hidden=!row.textContent.toLowerCase().includes(q);};
  dialogOpen('finance-detail-dialog');
}
async function cancelRecordedSale(snapshot){
  const tr=boxMessage;if(access.role!=='admin')return;
  const reason=prompt(tr('Motif de l’annulation de la vente :','سبب إلغاء البيع:'));if(!reason?.trim())return;
  if(!confirm(tr('Annuler cette vente et remettre le téléphone en stock ?','إلغاء البيع وإعادة الهاتف إلى المخزون؟')))return;
  try{await reload();const p=state.phones.find(x=>x.id===snapshot.id);
    if(!p||p.customerOrderId||p.status!=='sold'||p.soldAt!==snapshot.soldAt||p.salePrice!==snapshot.salePrice||p.remittanceId||p.remittanceBatchId)throw Error(tr('Vente modifiée ou liée à un transfert. Annule le transfert avant la vente.','تم تعديل البيع أو ربطه بتحويل. ألغ التحويل أولًا.'));
    const now=new Date().toISOString(),phone={...p,status:'stock',salePrice:null,soldAt:null,sellerUid:null,saleCustomer:'',updatedAt:now};
    await commitChange(phone,{id:uuid(),type:'retour',phoneId:p.id,at:now,brand:p.brand,model:p.model,imei:p.imei,summary:tr('Vente annulée : ','تم إلغاء البيع: ')+reason.trim(),cancelledSaleAmount:p.salePrice,cancelledSaleCurrency:trade(p).sell,cancelledSaleAt:p.soldAt||'',cancelledSellerUid:p.sellerUid||'',actorUid:access.uid,actorEmail:access.email||''});await reload();if($('#detail-dialog').open)$('#detail-dialog').close();showToast(tr('Vente annulée.','تم إلغاء البيع.'));
  }catch(e){if($('#detail-dialog').open)detailFeedback(e.message,true);else showToast(e.message,true);}
}
function renderDashboard() {
  renderSalesReport();
  for(const el of $$('.stat-details-link'))el.textContent=boxMessage('Détails ›','التفاصيل ›');
  const summary=inventorySummary(state.phones);
  $('#stat-stock').textContent=state.phones.filter(p=>p.status==='stock'&&['CA','DZ'].includes(physicalCountry(p))).length;
  for(const country of ['CA','DZ','transit','unknown']){const count=state.phones.filter(p=>physicalCountry(p)===country&&(country==='transit'?p.status==='transit':country==='unknown'?['stock','reserve'].includes(p.status):p.status==='stock')).length;const el=$('#country-'+country);if(el)el.textContent=count;}
  $('#stat-reserved').textContent=summary.reserved;
  $('#stat-sold').textContent=summary.sold;
  const valuation=currentStockValuation(state.phones);
  $('#stock-value-title').textContent=stockValueTitle(valuation);
  renderCurrencyTotals('stat-value',valuation?stockValueDisplay(valuation):summary.costs);
  $('#stock-value-note').textContent=boxMessage('Coût de revient total, réservés et transit inclus.','إجمالي تكلفة المخزون بما فيه المحجوز وقيد الشحن.')+(valuation?' '+stockValuationNote(valuation):'');
  const nativeLabel=$('#stock-value-native');nativeLabel.hidden=!valuation;nativeLabel.textContent=valuation?stockNativeLabel(valuation):'';
  renderCurrencyTotals('stat-profit',summary.margins.display);
  $('#stock-profit-note').textContent=marginStatus(summary.margins);
  const pendingSales=marginPendingSales(summary.margins),pendingLabel=$('#stock-profit-pending');
  pendingLabel.hidden=!pendingSales;pendingLabel.textContent=pendingSales?boxMessage('Ventes en attente de marge définitive : ','مبيعات بربح نهائي غير محسوب: ')+pendingSales:'';
  const estimated=estimatedSalesMarginOverview(state.phones,rateForPhone);
  $('#stock-profit-estimate-title').textContent=(estimated.unavailable||['CAD','DZD'].some(c=>estimated.equivalentCounts[c]!==estimated.actual.calculated+estimated.estimated))?boxMessage('Marge totale estimée (partielle)','الربح الإجمالي التقديري (جزئي)'):boxMessage('Marge totale estimée','الربح الإجمالي التقديري');
  $('#stock-profit-real-title').textContent=boxMessage('Marge réelle calculée','الربح الفعلي المحسوب');
  renderCurrencyTotals('stat-profit-estimate',estimated.equivalentDisplay);
  $('#stock-profit-estimate-note').textContent=estimatedMarginStatus(estimated);
  const ratesLabel=$('#stock-profit-estimate-rate');
  ratesLabel.hidden=!estimated.rates.length;
  ratesLabel.textContent=estimated.rates.length===1?exchangeLabel(estimated.rates[0]):estimated.rates.length>1?boxMessage('Taux propres aux partenariats · Voir détails','أسعار خاصة بالشراكات · التفاصيل'):'';
  const estimatePending=$('#stock-profit-estimate-part');
  estimatePending.hidden=!estimated.estimated;
  estimatePending.textContent=estimated.estimated?boxMessage('Dont estimation non transférée : ','منها تقدير لم يحول: ')+money(estimated.pendingDisplay.CAD,'CAD'):'';
  const coverage=$('#home-partner-coverage'),unassigned=state.phones.filter(p=>!stockPartnerId(p));
  coverage.hidden=!fullManager()||(!state.partnerError&&!unassigned.length);
  coverage.textContent=state.partnerError?boxMessage('Affectations non chargées.','لم يتم تحميل التخصيصات.'):unassigned.length+' '+boxMessage('téléphone(s) sans partenaire, dont ','هاتف بدون شريك، منها ')+unassigned.filter(p=>p.status==='sold').length+' '+boxMessage('vendu(s). Affecte-les dans Stock ou Détails.','مباع. خصصها في المخزون أو التفاصيل.');

  $('#today-label').textContent=todayDateText();
  renderWorkDashboard();
  renderBusinessLists();
  const latest=state.phones.slice(0,5);
  $('#recent-phones').innerHTML=latest.length ? latest.map(phone=>`<button class="recent-item" type="button" data-phone-id="${esc(phone.id)}">${phoneAvatar(phone)}<span class="recent-info"><strong>${esc(phoneLabel(phone))}</strong><small>IMEI : ${esc(phone.imei)}</small>${fullManager()?'<small class="stock-partner-label">'+esc(stockPartnerDisplay(phone))+'</small>':''}</span><span class="recent-trail"><b>${money(phone.listPrice,trade(phone).sell)}</b><span class="status-badge ${esc(phone.status)}">${esc(statusText(phone.status))}</span></span></button>`).join('') : emptyHTML(t('Aucun téléphone enregistré'),t('Commence par scanner l’IMEI de ton premier appareil.'), true);
}

function renderWorkDashboard(){
  const host=$('#work-dashboard'),tasks=$('#home-task-list');if(!host||!tasks)return;
  const tr=boxMessage,c=workCountry(),phones=state.phones;
  const local=phones.filter(p=>physicalCountry(p)===c&&p.status==='stock');
  const transit=phones.filter(p=>p.status==='transit');
  const pending=phones.filter(p=>p.route==='CA_DZ'&&p.status==='sold'&&!p.remittanceId&&fullyCollected(p));
  const sending=pending.filter(p=>p.remittanceBatchId),waiting=pending.filter(p=>!p.remittanceBatchId);
  const sum=items=>items.reduce((n,p)=>n+Number(p.salePrice||0),0);
  const today=phones.filter(p=>p.status==='sold'&&physicalCountry(p)===c&&p.soldAt&&localDay(new Date(p.soldAt))===localDay(new Date()));
  const receipts=phones.filter(p=>p.remittanceId&&p.status==='sold').reduce((n,p)=>n+Number(p.receivedCAD||0),0);
  const anomalies=transit.filter(p=>p.receiptIssue).length;
  const unknown=phones.filter(p=>['stock','reserve'].includes(p.status)&&physicalCountry(p)==='unknown').length;
  const tiles=c==='CA'?[
    [tr('Stock Canada','مخزون كندا'),local.length,'canada'],[tr('Valeur du stock Canada','قيمة مخزون كندا'),money(local.reduce((n,p)=>n+trade(p).cost,0),'CAD'),'canada'],
    [tr('En transit','قيد الشحن'),transit.length,'shipmenthistory'],[tr('Transferts envoyés à confirmer','تحويلات مرسلة للتأكيد'),money(sum(sending),'DZD'),'finance']
  ]:c==='DZ'?[
    [tr('Stock Algérie','مخزون الجزائر'),local.length,'algerie'],[tr('À réceptionner','بانتظار الاستلام'),transit.length,'receipts'],
    [tr('Ventes du jour','مبيعات اليوم'),money(sum(today),'DZD'),'sales'],[tr('À transférer','بانتظار التحويل'),money(sum(waiting),'DZD'),'finance']
  ]:[ [tr('Stock total','المخزون الإجمالي'),phones.filter(p=>p.status==='stock').length,'inventory'],[tr('Pays à configurer','حدد البلد'),tr('Équipe','الفريق'),'team'] ];
  host.innerHTML='<div class="work-heading"><span>'+esc(tr('ESPACE DE TRAVAIL','مساحة العمل'))+'</span><h2>'+esc(c==='CA'?'🇨🇦 '+tr('Canada','كندا'):c==='DZ'?'🇩🇿 '+tr('Algérie','الجزائر'):tr('Pays non défini','البلد غير محدد'))+'</h2></div><div class="work-kpis">'+tiles.map(([name,value,page])=>'<button type="button" data-work-nav="'+page+'"><small>'+esc(name)+'</small><strong>'+esc(value)+'</strong></button>').join('')+'</div>';
  const actions=c==='CA'?[[tr('Vérifier avant achat','التحقق قبل الشراء'),'purchasecheck','scan'],[tr('Importer une facture','استيراد فاتورة'),'invoices','upload'],[tr('Vérifier avant remise au transporteur','التحقق قبل التسليم للناقل'),'shipments','package'],[tr('Confirmer un transfert reçu','تأكيد تحويل مستلم'),'finance','arrow']]:c==='DZ'?[[tr('Vérifier à la livraison','التحقق عند التسليم'),'receipts','scan'],[tr('Vendre un téléphone','بيع هاتف'),'scan','phone'],[tr('Envoyer un transfert','إرسال تحويل'),'finance','arrow']]:[[tr('Définir mon pays de travail','تحديد بلد العمل'),'team','settings']];
  tasks.innerHTML='<h2>'+tr('Actions principales','الإجراءات الرئيسية')+'</h2>'+actions.map(([label,page,icon])=>'<button type="button" class="work-action" data-work-nav="'+page+'"><svg><use href="#i-'+icon+'"/></svg><span>'+esc(label)+'</span><svg><use href="#i-chevron"/></svg></button>').join('')+(anomalies?'<button type="button" class="work-alert" data-work-nav="shipmenthistory">'+esc(anomalies+' '+tr('téléphone(s) avec anomalie','هاتف به مشكلة'))+'</button>':'')+(unknown?'<button type="button" class="work-alert" data-work-nav="classify">'+esc(unknown+' '+tr('téléphone(s) à localiser','هاتف لتحديد البلد'))+'</button>':'');
  const heading=$('#view-home .welcome-content');if(heading){heading.querySelector('h1').textContent=tr('Tableau de bord','لوحة التحكم');heading.querySelector('p').textContent=c?tr('Gérez les opérations de votre pays. Le stock global reste accessible.','أدر عمليات بلدك مع إمكانية الوصول إلى المخزون العام.'):tr('Choisissez votre pays de travail pour commencer.','اختر بلد العمل للبدء.');}
}
function wireManagementMenu(){
  const tr=boxMessage;
  const sections=[
    [tr('Stock','المخزون'),['inventory','canada','algerie','transit','classify','checks']],
    [tr('Achats','المشتريات'),['purchasecheck','invoices','suppliers']],
    [tr('Logistique','اللوجستيات'),workCountry()==='DZ'?['receipts','shipmenthistory','shipments']:['shipments','shipmenthistory','receipts']],
    [tr('Finances','المالية'),['sales','finance','cash',...(access?.role==='admin'&&!Object.hasOwn(access,'permissions')?['partnerships','clients']:[])]],
    [tr('Administration','الإدارة'),['team','history','settings']]
  ];
  const menu=$('#view-menu');menu.querySelectorAll('.menu-section-title,.module-grid').forEach(n=>n.remove());
  for(const [title,pages] of sections){const group=document.createElement('section');group.className='management-group';const heading=document.createElement('h2');heading.textContent=title;group.append(heading);for(const id of pages){const b=document.createElement('button');b.type='button';b.dataset.workNav=id;b.className='management-link';b.textContent=pageName(id);const arrow=document.createElement('span');arrow.textContent='›';arrow.setAttribute('aria-hidden','true');b.append(arrow);group.append(b);}menu.append(group);}
  const side=$('.side-nav');side.querySelectorAll('.nav-group-label,.nav-item:not([data-nav=home])').forEach(n=>n.remove());
  for(const [title,pages] of sections){const g=document.createElement('details');g.className='management-side-group';const summary=document.createElement('summary');summary.textContent=title;g.append(summary);for(const id of pages){const b=document.createElement('button');b.type='button';b.className='nav-item';b.dataset.nav=id;b.textContent=pageName(id);g.append(b);}side.append(g);}
  const operations=$('#view-operations');for(const b of operations.querySelectorAll('[data-nav]')){if((workCountry()==='CA'&&b.dataset.nav==='receipts')||(workCountry()==='DZ'&&['shipments','invoices','purchasecheck'].includes(b.dataset.nav)))b.hidden=true;}
  document.addEventListener('click',e=>{const b=e.target.closest('[data-work-nav]');if(!b)return;const target=b.dataset.workNav;if(target==='scan')openScanner();else setView(target);});
}
function renderCashSummary(){
  const host=$('#cash-summary');if(!host)return;
  const entries=state.events.filter(e=>e.type==='cash'&&['CA','DZ'].includes(e.cashCountry)&&['in','out'].includes(e.cashDirection)&&Number.isFinite(e.cashAmount));
  const sum=(country,direction)=>entries.filter(e=>e.cashCountry===country&&e.cashDirection===direction).reduce((n,e)=>n+Math.round(e.cashAmount*100),0)/100;
  host.innerHTML=['CA','DZ'].map(c=>'<div class="cash-card"><small>'+esc(c==='CA'?'🇨🇦 Canada':'🇩🇿 '+boxMessage('Algérie','الجزائر'))+'</small><strong>'+esc(money(sum(c,'in')-sum(c,'out'),c==='CA'?'CAD':'DZD'))+'</strong><p>'+esc(boxMessage('Entrées : ','الإيرادات: ')+money(sum(c,'in'),c==='CA'?'CAD':'DZD')+' · '+boxMessage('Sorties : ','المصروفات: ')+money(sum(c,'out'),c==='CA'?'CAD':'DZD'))+'</p></div>').join('');
  renderClosingSummary();
  const list=$('#cash-list');list.replaceChildren();
  const reversed=new Set(entries.filter(e=>e.reversesCashId).map(e=>e.reversesCashId)),tr=boxMessage;
  for(const e of entries.sort((a,b)=>b.at.localeCompare(a.at))){
    const row=document.createElement('article');row.className='cash-entry';const left=document.createElement('div');const title=document.createElement('strong');title.textContent=(e.reversesCashId?tr('Contrepassation : ','قيد عكسي: '):'')+e.summary;const sub=document.createElement('small');sub.textContent=dateText(e.at)+' · '+e.cashCountry+' · '+(e.actorEmail||'');left.append(title,sub);
    if(reversed.has(e.id)){const label=document.createElement('small');label.textContent=tr('Annulé — contrepassation enregistrée','ملغى — تم تسجيل القيد العكسي');left.append(label);}
    const amount=document.createElement('strong');amount.textContent=(e.cashDirection==='in'?'+':'−')+money(e.cashAmount,e.cashCountry==='CA'?'CAD':'DZD');row.append(left,amount);
    if(e.source!=='customer'&&!e.reversesCashId&&!reversed.has(e.id)&&e.cashCountry===workCountry()&&canAccess(access,'cash')){
      const cancel=document.createElement('button');cancel.type='button';cancel.className='btn btn-outline cash-reverse-btn';cancel.textContent=tr('Annuler le mouvement','إلغاء الحركة');row.append(cancel);
      cancel.onclick=async()=>{if(cancel.disabled)return;const reason=prompt(tr('Motif de l’annulation :','سبب الإلغاء:'));if(!reason?.trim()||!confirm(tr('Créer un mouvement inverse à la date du jour ? Aucun paiement bancaire ne sera annulé.','إنشاء قيد عكسي بتاريخ اليوم؟ لن يتم إلغاء أي دفعة مصرفية.')))return;cancel.disabled=true;try{await reverseCashEvent(e.id,reason.trim());await reload();showToast(tr('Mouvement contrepassé.','تم تسجيل القيد العكسي.'));}catch(err){showToast(({ 'already-reversed':tr('Mouvement déjà annulé.','الحركة ملغاة بالفعل.'),'closed-cash-day':tr('La caisse du jour est déjà clôturée.','صندوق اليوم مغلق بالفعل.'),'invalid-cash-reversal':tr('Annulation non autorisée.','الإلغاء غير مسموح.')})[err.message]||err.message,true);}finally{cancel.disabled=false;}};
    }
    list.append(row);
  }
}
function renderCash(){
  const host=$('#cash-host'),tr=boxMessage;if(!host||host.children.length){renderCashSummary();return;}
  host.innerHTML='<p class="cash-note">'+esc(tr('Registre manuel : saisissez le solde initial, les encaissements et les paiements réels. Les ventes, achats et transferts ne sont pas comptabilisés automatiquement dans cette caisse afin d’éviter les doubles comptes.','سجل يدوي: أدخل الرصيد الأولي والمبالغ المقبوضة والمدفوعة فعليًا. لا تُضاف المبيعات والمشتريات والتحويلات تلقائيًا لتجنب التكرار.'))+'</p><div id="cash-summary" class="work-kpis"></div><section class="panel module-panel"><h2>'+tr('Nouveau mouvement','حركة جديدة')+'</h2><form id="cash-form"><label class="form-field">'+tr('Sens','النوع')+'<select id="cash-direction"><option value="in">'+tr('Entrée / solde initial','إيراد / رصيد أولي')+'</option><option value="out">'+tr('Sortie / dépense','مصروف')+'</option></select></label><label class="form-field">'+tr('Montant','المبلغ')+'<input type="number" inputmode="decimal" autocomplete="off" min="0.01" step="0.01" id="cash-amount" required></label><label class="form-field">'+tr('Motif','السبب')+'<input id="cash-note" maxlength="160" required></label><button type="submit" class="btn btn-dark">'+tr('Enregistrer le mouvement','حفظ الحركة')+'</button></form></section><section class="panel module-panel"><h2>'+tr('Historique de caisse','سجل الصندوق')+'</h2><div id="cash-list"></div></section>';
  const form=$('#cash-form');form.hidden=!canAccess(access,'cash');form.onsubmit=async e=>{e.preventDefault();if(!requireWorkCountry()||!canAccess(access,'cash'))return;const amount=Number($('#cash-amount').value),summary=$('#cash-note').value.trim();if(!Number.isFinite(amount)||amount<=0||!summary)return;const b=form.querySelector('button');if(b.disabled)return;b.disabled=true;try{await reload();await commitCashEvent({id:uuid(),type:'cash',at:new Date().toISOString(),cashCountry:workCountry(),cashDirection:$('#cash-direction').value,cashAmount:Math.round(amount*100)/100,summary,actorEmail:access.email||'',brand:'',model:'',imei:''});form.reset();await reload();showToast(tr('Mouvement enregistré.','تم حفظ الحركة.'));}catch(e){showToast(e.message,true);}finally{b.disabled=false;}};
  renderCashSummary();
  wireCashClosing(host);
}


function syncSupplierOptions(){
  const node=$('#supplier-options');if(!node)return;
  node.replaceChildren();for(const s of supplierDirectory(state.events,state.phones).filter(s=>!s.supplierArchived)){const option=document.createElement('option');option.value=s.supplierName;node.append(option);}
}
function renderSupplierList(){
  const list=$('#suppliers-list');if(!list)return;
  const tr=boxMessage,search=($('#supplier-search')?.value||'').trim().toLowerCase();
  const norm=x=>String(x||'').trim().toLocaleLowerCase('fr');
  const all=supplierDirectory(state.events,state.phones).filter(s=>!search||[s.supplierName,s.supplierEmail,s.supplierPhone,s.supplierContact].some(v=>norm(v).includes(search)));
  list.replaceChildren();
  for(const s of all){
    const names=new Set([s.supplierName,...(s.supplierAliases||[])].map(norm));const phones=state.phones.filter(p=>names.has(norm(p.supplier)));
    const card=document.createElement('article');card.className='supplier-card';list.append(card);
    const heading=document.createElement('h3');heading.textContent=s.supplierName+(s.supplierArchived?' · '+tr('Archivé','مؤرشف'):'');card.append(heading);
    const details=document.createElement('p');details.textContent=[s.supplierContact,s.supplierEmail,s.supplierPhone,s.supplierCountry,s.supplierNotes].filter(Boolean).join(' · ')||tr('Coordonnées non renseignées','لم يتم إدخال بيانات الاتصال');card.append(details);
    const amounts={CAD:0,DZD:0};for(const p of phones)amounts[trade(p).buy]+=Number(p.purchasePrice||0);
    const summary=document.createElement('p');summary.textContent=phones.length+' '+tr('téléphone(s) lié(s) · Achats liés : ','هاتف مرتبط · مشتريات مرتبطة: ')+totals(amounts);card.append(summary);
    const groups=new Map();for(const p of phones){const key=p.invoiceRef||tr('Sans numéro de facture','دون رقم فاتورة');const g=groups.get(key)||[];g.push(p);groups.set(key,g);}
    const toggle=document.createElement('details'),label=document.createElement('summary');label.textContent=tr('Factures et appareils','الفواتير والأجهزة')+' ('+groups.size+')';toggle.append(label);
    for(const [ref,rows] of groups){const title=document.createElement('strong');title.textContent=ref+' · '+rows.length;toggle.append(title);for(const p of rows){const b=document.createElement('button');b.type='button';b.className='management-link';b.dataset.phoneId=p.id;b.textContent=phoneLabel(p)+' · '+p.imei+' · '+money(p.purchasePrice,trade(p).buy);toggle.append(b);}}
    card.append(toggle);
    if(canAccess(access,'suppliers')){const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=s.legacy?tr('Compléter le fournisseur','إكمال بيانات المورد'):tr('Modifier le fournisseur','تعديل المورد');b.onclick=()=>editSupplier(s);card.append(b);}
  }
  if(!all.length)list.textContent=tr('Aucun fournisseur correspondant.','لا يوجد مورد مطابق.');
}
let selectedSupplier=null;
function editSupplier(s=null){
  selectedSupplier=s;const form=$('#supplier-form');if(!form)return;form.reset();form.hidden=false;
  for(const [id,key] of Object.entries({name:'supplierName',contact:'supplierContact',email:'supplierEmail',phone:'supplierPhone',country:'supplierCountry',notes:'supplierNotes'}))$('#supplier-'+id).value=s?.[key]||'';
  $('#supplier-archived').checked=!!s?.supplierArchived;form.scrollIntoView({block:'nearest'});
}
function renderSuppliers(){
  const tr=boxMessage,host=$('#suppliers-host');if(host.children.length){renderSupplierList();return;}
  host.innerHTML='<section class="panel module-panel"><button type="button" class="btn btn-dark" id="supplier-new">'+tr('Ajouter un fournisseur','إضافة مورد')+'</button><form id="supplier-form" hidden><label class="form-field">'+tr('Nom de l’entreprise','اسم الشركة')+'<input id="supplier-name" required maxlength="120"></label><label class="form-field">'+tr('Contact','جهة الاتصال')+'<input id="supplier-contact" maxlength="120"></label><label class="form-field">'+tr('Courriel','البريد الإلكتروني')+'<input type="email" id="supplier-email" maxlength="160"></label><label class="form-field">'+tr('Téléphone','الهاتف')+'<input type="tel" id="supplier-phone" maxlength="50"></label><label class="form-field">'+tr('Pays','البلد')+'<select id="supplier-country"><option value="">—</option><option value="CA">Canada</option><option value="DZ">'+tr('Algérie','الجزائر')+'</option><option value="other">'+tr('Autre','أخرى')+'</option></select></label><label class="form-field">'+tr('Notes','ملاحظات')+'<textarea id="supplier-notes" maxlength="500"></textarea></label><label class="supplier-check"><input type="checkbox" id="supplier-archived">'+tr('Archiver (conserve l’historique)','أرشفة مع حفظ السجل')+'</label><div class="modal-footer"><button type="button" class="btn btn-outline" id="supplier-cancel">'+tr('Annuler','إلغاء')+'</button><button type="submit" class="btn btn-dark">'+tr('Enregistrer','حفظ')+'</button></div></form></section><p class="cash-note">'+tr('Les montants ci-dessous correspondent aux fiches actuellement liées, et non aux soldes dus aux fournisseurs.','المبالغ أدناه تخص الهواتف المرتبطة حاليًا وليست الديون المستحقة للموردين.')+'</p><section class="panel module-panel"><label class="form-field">'+tr('Rechercher un fournisseur','البحث عن مورد')+'<input type="search" id="supplier-search"></label><div id="suppliers-list"></div></section>';
  $('#supplier-new').hidden=!canAccess(access,'suppliers');
  $('#supplier-new').onclick=()=>editSupplier();$('#supplier-cancel').onclick=()=>{$('#supplier-form').hidden=true;selectedSupplier=null;};$('#supplier-search').oninput=renderSupplierList;
  $('#supplier-form').onsubmit=async e=>{e.preventDefault();if(!canAccess(access,'suppliers'))return;const form=e.currentTarget,b=form.querySelector('[type=submit]');if(b.disabled)return;b.disabled=true;
    const original=selectedSupplier,name=$('#supplier-name').value.trim(),data={id:uuid(),type:'supplier',at:new Date().toISOString(),supplierId:original?.supplierId||uuid(),supplierName:name,supplierAliases:[...new Set([...(original?.supplierAliases||[]),...(original?.supplierName&&original.supplierName!==name?[original.supplierName]:[])])],supplierContact:$('#supplier-contact').value.trim(),supplierEmail:$('#supplier-email').value.trim(),supplierPhone:$('#supplier-phone').value.trim(),supplierCountry:$('#supplier-country').value,supplierNotes:$('#supplier-notes').value.trim(),supplierArchived:$('#supplier-archived').checked,summary:name,brand:'',model:'',imei:'',actorEmail:access.email||''};
    try{await reload();const norm=s=>String(s||'').trim().toLowerCase();const duplicate=supplierDirectory(state.events,state.phones).some(s=>s.supplierId!==data.supplierId&&s!==original&&!(s.legacy&&original?.legacy&&norm(s.supplierName)===norm(original.supplierName))&&[s.supplierName,...(s.supplierAliases||[])].some(n=>norm(n)===norm(name)));if(!name||duplicate)throw Error(tr('Nom vide ou déjà utilisé.','الاسم فارغ أو مستخدم بالفعل.'));await commitSupplier(data);form.hidden=true;selectedSupplier=null;await reload();showToast(tr('Fournisseur enregistré.','تم حفظ المورد.'));}catch(err){showToast(err.message,true);}finally{b.disabled=false;}
  };
  renderSupplierList();
}
function renderClosingSummary(){
  const host=$('#closing-summary'),list=$('#closing-history');if(!host||!list)return;
  const tr=boxMessage,c=workCountry(),day=c?cashDay(new Date(),c):'',currency=c==='DZ'?'DZD':'CAD';
  const close=state.events.find(e=>e.type==='cash_close'&&e.cashCountry===c&&e.cashDay===day);
  const figures=cashFigures(state.events,c,day);
  host.textContent=c?day+' · '+tr('Solde initial : ','الرصيد الأولي: ')+money(figures.opening,currency)+' · '+tr('Entrées : ','الإيرادات: ')+money(figures.income,currency)+' · '+tr('Sorties : ','المصروفات: ')+money(figures.expense,currency)+' · '+tr('Solde théorique : ','الرصيد النظري: ')+money(figures.expected,currency)+(close?' · '+tr('Clôturée','مغلقة'):''):tr('Définis ton pays de travail.','حدد بلد العمل.');
  $('#closing-form').hidden=!c||!!close||!canAccess(access,'closing');
  if($('#cash-form'))$('#cash-form').hidden=!canAccess(access,'cash')||!!close;
  list.replaceChildren();for(const e of state.events.filter(e=>e.type==='cash_close').sort((a,b)=>b.cashDay.localeCompare(a.cashDay))){const row=document.createElement('article');row.className='supplier-card';const cur=e.cashCountry==='DZ'?'DZD':'CAD';const h=document.createElement('strong');h.textContent=e.cashDay+' · '+e.cashCountry;const p=document.createElement('p');p.textContent=tr('Théorique : ','نظري: ')+money(e.expected,cur)+' · '+tr('Compté : ','محسوب: ')+money(e.counted,cur)+' · '+tr('Écart : ','الفرق: ')+money(e.difference,cur);const note=document.createElement('small');note.textContent=[e.summary,e.actorEmail].filter(Boolean).join(' · ');row.append(h,p,note);list.append(row);}
}
function wireCashClosing(host){
  const tr=boxMessage;const section=document.createElement('section');section.className='panel module-panel';section.innerHTML='<h2>'+tr('Clôture journalière','الإغلاق اليومي')+'</h2><p class="cash-note">'+tr('Le solde théorique vient uniquement du registre manuel. Un écart n’est pas une correction automatique. Une fois clôturée, la journée ne peut plus recevoir de nouveaux mouvements dans ce registre.','الرصيد النظري من السجل اليدوي فقط. لا يصحح الفرق تلقائيًا. بعد الإغلاق لا يمكن إضافة حركات جديدة لهذا اليوم.')+'</p><p id="closing-summary"></p><form id="closing-form"><label class="form-field">'+tr('Montant réellement compté','المبلغ المحسوب فعليًا')+'<input type="number" inputmode="decimal" autocomplete="off" min="0" step="0.01" required id="closing-counted"></label><label class="form-field">'+tr('Commentaire / justification de l’écart','ملاحظة / تبرير الفرق')+'<textarea id="closing-note" maxlength="500"></textarea></label><button type="submit" class="btn btn-dark">'+tr('Clôturer la caisse du jour','إغلاق صندوق اليوم')+'</button></form><h3>'+tr('Clôtures précédentes','الإغلاقات السابقة')+'</h3><div id="closing-history"></div>';
  host.append(section);$('#closing-form').onsubmit=async e=>{e.preventDefault();if(!canAccess(access,'closing')||!requireWorkCountry())return;const form=e.currentTarget,b=form.querySelector('button');if(b.disabled)return;const counted=Number($('#closing-counted').value),note=$('#closing-note').value.trim();if(!Number.isFinite(counted)||counted<0)return;if(!confirm(tr('Clôturer définitivement la journée du registre ?','إغلاق سجل اليوم نهائيًا؟')))return;b.disabled=true;try{await commitCashClose(workCountry(),counted,note);form.reset();await reload();showToast(tr('Caisse clôturée.','تم إغلاق الصندوق.'));}catch(err){showToast(err.message,true);}finally{b.disabled=false;}};renderClosingSummary();
}


const checkFields=[['blacklist','Blacklist — perdu / volé','القائمة السوداء — مفقود / مسروق'],['icloud','iCloud / verrouillage d’activation','قفل التنشيط / iCloud'],['sim','Verrouillage opérateur (SIM)','قفل شبكة SIM'],['mdm','Gestion à distance MDM','إدارة الجهاز عن بعد MDM'],['identity','Modèle, capacité et couleur conformes','مطابقة الطراز والسعة واللون'],['physical','État physique et fonctionnement','الحالة المادية والتشغيل']];
function checkOutcome(values){return values.includes('issue')?'issue':values.every(v=>v==='ok'||v==='na')&&values.includes('ok')?'complete':'unknown';}
function checkOutcomeLabel(status){return ({issue:boxMessage('Problème signalé','تم الإبلاغ عن مشكلة'),complete:boxMessage('Contrôles déclarés sans problème','الفحوصات المعلنة دون مشكلة'),unknown:boxMessage('Vérification incomplète','التحقق غير مكتمل')})[status]||boxMessage('Non vérifié','غير متحقق');}
function refreshDeviceCheckHistory(){
  const list=$('#check-history');if(!list)return;
  const tr=boxMessage,imei=normalizeImei($('#check-imei').value);list.replaceChildren();
  const reports=state.events.filter(e=>e.type==='device_check'&&(!isValidImei(imei)||e.imei===imei));
  for(const e of reports){const row=document.createElement('article');row.className='shipment-device-row';const title=document.createElement('strong');title.textContent=e.imei+' · '+checkOutcomeLabel(e.checkOutcome);row.append(title);
    const info=document.createElement('p');info.textContent=dateText(e.at)+' · '+(e.actorEmail||'')+' · '+(e.checkSource==='provider'?tr('Résultat API joint / interprétation manuelle','نتيجة API مرفقة / تفسير يدوي'):e.providerReport?tr('Rapport externe collé / non authentifié','تقرير خارجي ملصق / غير موثق'):tr('Contrôle manuel','فحص يدوي'));row.append(info);
    const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=tr('Voir le rapport','عرض التقرير');details.append(summary);
    for(const [key,fr,ar] of checkFields){const p=document.createElement('p');p.textContent=tr(fr,ar)+' : '+({ok:tr('Sans problème constaté','لا مشكلة ملحوظة'),issue:tr('Problème','مشكلة'),na:tr('Non applicable','غير منطبق'),unknown:tr('Non vérifié','غير متحقق')})[e.checkValues?.[key]||'unknown'];details.append(p);}
    for(const value of [e.checkNote,e.providerReport])if(value){const p=document.createElement('pre');p.className='check-report';p.textContent=value;details.append(p);}
    row.append(details);list.append(row);}
  if(!reports.length)list.textContent=tr('Aucun rapport enregistré.','لا توجد تقارير محفوظة.');
}

let purchaseBatchId='',purchaseBusy=false,purchaseCandidate=null;
function purchaseError(e){const tr=boxMessage;return ({'invalid-list':tr('Liste de 1 à 150 téléphones requise.','يلزم قائمة من 1 إلى 150 هاتفًا.'),'invalid-imei':tr('IMEI invalide dans la liste.','رقم IMEI غير صالح في القائمة.'),'duplicate-imei':tr('IMEI répété dans la liste attendue.','رقم IMEI مكرر في القائمة المتوقعة.'),duplicate:tr('Ce téléphone est déjà vérifié.','تم التحقق من هذا الهاتف مسبقًا.'),reference:tr('Indique la référence de commande.','أدخل مرجع الطلب.'),access:tr('Compte administrateur Canada requis.','يلزم حساب مسؤول كندا.'),'invalid-outcome':tr('Résultat invalide ou motif manquant.','نتيجة غير صالحة أو سبب مفقود.'),'missing-batch':tr('Liste introuvable.','القائمة غير موجودة.')})[e.message]||e.message;}
function refreshPurchaseList(){
  const sel=$('#purchase-batch-select'),list=$('#purchase-results');if(!sel||!list)return;
  const tr=boxMessage,batches=state.events.filter(e=>e.type==='purchase_checklist').sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  sel.replaceChildren();for(const b of batches){const o=document.createElement('option');o.value=b.id;o.textContent=b.reference+(b.supplier?' · '+b.supplier:'')+' · '+b.expectedPhones.length;sel.append(o);}
  if(!batches.some(b=>b.id===purchaseBatchId))purchaseBatchId=batches[0]?.id||'';
  sel.value=purchaseBatchId;const batch=batches.find(b=>b.id===purchaseBatchId);
  list.replaceChildren();$('#purchase-scan-btn').disabled=!batch||purchaseBusy;$('#purchase-manual-btn').disabled=!batch||purchaseBusy;
  if(!batch){list.textContent=tr('Crée une liste attendue pour commencer.','أنشئ قائمة متوقعة للبدء.');return;}
  const rows=purchaseProgress(batch,state.events),ok=rows.filter(r=>r.status==='ok').length,issues=rows.filter(r=>r.status==='issue').length;
  const title=document.createElement('strong');title.textContent=ok+'/'+rows.length+' '+tr('conformes','مطابقة')+' · '+issues+' '+tr('anomalies','مشكلات')+' · '+(rows.length-ok-issues)+' '+tr('non vérifiés','غير متحققة');list.append(title);
  const bar=document.createElement('progress');bar.max=rows.length;bar.value=ok;list.append(bar);
  for(const {phone,check,status} of rows){const item=document.createElement('article');item.className='shipment-device-row';const title=document.createElement('strong');title.textContent=[phone.brand,phone.model,phone.capacity,phone.color].filter(Boolean).join(' ')||tr('Téléphone attendu','هاتف متوقع');item.append(title);const p=document.createElement('p');p.textContent=phone.imei+(phone.imei2?' · '+phone.imei2:'');p.dir='ltr';item.append(p);const s=document.createElement('p');s.className='verify-'+status;s.textContent=status==='ok'?tr('Conforme','مطابق'):status==='issue'?tr('Anomalie : ','مشكلة: ')+(check.checkNote||''):tr('À vérifier','للتحقق');item.append(s);list.append(item);}
  const unmatched=state.events.filter(e=>e.type==='purchase_check'&&e.purchaseBatchId===batch.id&&!e.expectedImei);if(unmatched.length){const heading=document.createElement('h3');heading.textContent=tr('IMEI non attendus / ambigus','أرقام غير متوقعة أو ملتبسة');list.append(heading);for(const e of unmatched){const row=document.createElement('p');row.textContent=e.scannedImeis.join(' / ')+' · '+e.checkNote;list.append(row);}}
}
function renderPurchaseVerification(){
  const host=$('#purchase-check-host'),tr=boxMessage;if(host.children.length){refreshPurchaseList();return;}
  $('#purchase-check-title').textContent=tr('Vérification avant achat','التحقق قبل الشراء');$('#purchase-check-subtitle').textContent=tr('Contrôler les appareils avant de payer le fournisseur.','تحقق من الأجهزة قبل دفع المورد.');
  if(access.role!=='admin'||workCountry()!=='CA'){host.textContent=tr('Réservé aux administrateurs Canada.','مخصص لمسؤولي كندا.');return;}
  const el=(parent,tag,txt='',cls='')=>{const x=document.createElement(tag);x.textContent=txt;if(cls)x.className=cls;parent.append(x);return x;};
  const btn=(parent,label,fn,cls='btn btn-outline')=>{const b=el(parent,'button',label,cls);b.type='button';b.onclick=fn;return b;};
  const field=(parent,label,tag='input')=>{const l=el(parent,'label',label,'form-field');return el(l,tag);};
  const create=el(host,'details','','panel module-panel');create.open=true;el(create,'summary',tr('1. Préparer une liste attendue','١. إعداد قائمة متوقعة'));
  el(create,'p',tr('Importe une facture PDF compatible ou colle les IMEI fournis par le vendeur. Cette liste ne crée aucune fiche de stock et ne déclenche aucun paiement.','استورد فاتورة PDF متوافقة أو ألصق أرقام IMEI من البائع. لا تضيف هذه القائمة أجهزة للمخزون ولا تنفذ دفعًا.'),'cash-note');
  const ref=field(create,tr('Référence facture / commande','مرجع الفاتورة / الطلب')),supplier=field(create,tr('Fournisseur','المورد'));
  const rows=field(create,tr('IMEI ; modèle ; capacité ; couleur ; IMEI2 (un téléphone par ligne)','IMEI ؛ الطراز ؛ السعة ؛ اللون ؛ IMEI2 (هاتف في كل سطر)'),'textarea');rows.rows=5;rows.placeholder='490154203237518 ; iPhone 15 ; 128 Go';
  let imported=null;
  const file=el(create,'input');file.type='file';file.accept='.pdf,application/pdf';file.hidden=true;
  const feedback=el(create,'p','','cash-note');feedback.setAttribute('role','status');
  btn(create,tr('Importer la liste d’une facture PDF','استيراد قائمة من فاتورة PDF'),()=>{if(!purchaseBusy)file.click();});
  file.onchange=async()=>{const picked=file.files?.[0];file.value='';if(!picked||purchaseBusy)return;purchaseBusy=true;feedback.textContent=tr('Lecture PDF…','قراءة PDF…');try{const parsed=await readInvoicePDF(picked);imported=expectedPurchaseRows(parsed.devices);ref.value=parsed.ref;rows.value=imported.map(p=>[p.imei,[p.brand,p.model].filter(Boolean).join(' '),p.capacity,p.color,p.imei2].join(' ; ')).join('\n');feedback.textContent=imported.length+' '+tr('téléphones trouvés. Vérifie la liste avant de sauvegarder.','هاتف تم العثور عليه. تحقق من القائمة قبل الحفظ.');}catch(e){imported=null;feedback.textContent=tr('PDF non reconnu. Utilise la liste manuelle. ','PDF غير معروف. استخدم القائمة اليدوية. ')+e.message;}finally{purchaseBusy=false;}};
  rows.oninput=()=>{imported=null;};
  btn(create,tr('Enregistrer la liste à vérifier','حفظ قائمة التحقق'),async()=>{if(purchaseBusy)return;purchaseBusy=true;try{const expected=imported||rows.value.split(/\r?\n/).filter(x=>x.trim()).map(line=>{const [imei,model='',capacity='',color='',imei2='']=line.split(';').map(x=>x.trim());return {imei,model,capacity,color,imei2};});purchaseBatchId=await createPurchaseChecklist({reference:ref.value,supplier:supplier.value,rows:expected});purchaseCandidate=null;await reload();create.open=false;ref.value=supplier.value=rows.value='';imported=null;feedback.textContent='';refreshPurchaseList();drawCandidate();}catch(e){feedback.textContent=purchaseError(e);}finally{purchaseBusy=false;refreshPurchaseList();}},'btn btn-dark');
  const scan=el(host,'section','','panel module-panel');el(scan,'h2',tr('2. Scanner et comparer','٢. المسح والمقارنة'));const sel=field(scan,tr('Liste à contrôler','القائمة المراد التحقق منها'),'select');sel.id='purchase-batch-select';sel.onchange=()=>{if(purchaseBusy)return;purchaseBatchId=sel.value;purchaseCandidate=null;refreshPurchaseList();drawCandidate();};
  const scanBtn=btn(scan,tr('Scanner les boîtes en continu','مسح العلب بشكل متواصل'),()=>{if(!purchaseBusy&&purchaseBatchId)openScanner('purchase-check');},'btn btn-dark');scanBtn.id='purchase-scan-btn';
  const manual=field(scan,tr('Ou IMEI saisi manuellement','أو إدخال IMEI يدويًا'));manual.inputMode='numeric';manual.maxLength=25;
  const mb=btn(scan,tr('Comparer cet IMEI','مقارنة IMEI'),()=>{const id=normalizeImei(manual.value);if(isValidImei(id))void state.onPurchaseScan([id]);else{purchaseCandidate=null;drawCandidate(tr('IMEI invalide.','IMEI غير صالح.'));}});mb.id='purchase-manual-btn';
  const candidate=el(scan,'div');
  function drawCandidate(message=''){
    candidate.replaceChildren();if(message)el(candidate,'p',message,'cash-note');if(!purchaseCandidate)return;
    const {result,imeis,batchId}=purchaseCandidate,p=result.phone;
    el(candidate,'strong',result.status==='matched'?tr('IMEI attendu reconnu','تم التعرف على IMEI المتوقع'):result.status==='duplicate'?tr('Déjà vérifié — doublon','تم التحقق مسبقًا — مكرر'):tr('IMEI non attendu ou ambigu','IMEI غير متوقع أو ملتبس'),result.status==='matched'?'verify-ok':'verify-issue');
    el(candidate,'p',imeis.join(' / '));if(p)el(candidate,'p',[p.brand,p.model,p.capacity,p.color].filter(Boolean).join(' ')||tr('Modèle non précisé : compare à la commande.','الطراز غير محدد: قارن بالطلب.'));
    if(result.status==='duplicate')return;
    el(candidate,'p',tr('Compare aussi le modèle, la capacité, la couleur et l’état indiqués sur la boîte. Un code-barres seul ne garantit pas le contenu de la boîte.','قارن أيضًا الطراز والسعة واللون والحالة على العلبة. الرمز وحده لا يضمن محتوى العلبة.'),'cash-note');
    const note=field(candidate,tr('Anomalie / observation','مشكلة / ملاحظة'),'textarea');note.maxLength=500;
    const msg=el(candidate,'p','','verify-issue');msg.setAttribute('role','alert');
    async function save(outcome){if(purchaseBusy)return;if(outcome==='issue'&&!note.value.trim()){msg.textContent=tr('Décris le problème.','صف المشكلة.');return;}purchaseBusy=true;try{await recordPurchaseCheck({batchId,imeis,outcome,note:note.value});purchaseCandidate=null;manual.value='';await reload();drawCandidate(tr('Contrôle enregistré. Scanne le suivant.','تم حفظ التحقق. امسح الهاتف التالي.'));}catch(e){msg.textContent=purchaseError(e);}finally{purchaseBusy=false;refreshPurchaseList();}}
    if(result.status==='matched')btn(candidate,tr('Confirmer conforme après comparaison','تأكيد المطابقة بعد المقارنة'),()=>save('ok'),'btn btn-dark');btn(candidate,tr('Signaler une anomalie','الإبلاغ عن مشكلة'),()=>save('issue'));
  }
  state.purchaseRapidScope=snapshot=>{const batch=snapshot.events.find(e=>e.id===purchaseBatchId&&e.type==='purchase_checklist');if(!batch)return null;return {id:batch.id,expected:purchaseProgress(batch,snapshot.events).filter(x=>x.status!=='ok').length};};
  state.previewRapidPurchase=(imeis,snapshot,scopeId)=>{
    const batch=snapshot.events.find(e=>e.id===scopeId&&e.type==='purchase_checklist');if(!batch||state.view!=='purchasecheck'||access.role!=='admin'||workCountry()!=='CA')throw Error(tr('Liste non disponible.','القائمة غير متاحة.'));
    const r=purchaseCheckResult(batch,snapshot.events,imeis),p=r.phone,aliases=p?[p.imei,p.imei2]:imeis;
    if(r.status==='duplicate')return {kind:'duplicate',message:tr('Téléphone déjà vérifié.','تم التحقق من الهاتف مسبقًا.'),aliases};
    if(r.status!=='matched')return {kind:'error',persist:true,status:r.status,identity:p?.imei||'',message:tr('IMEI absent de la liste ou ambigu.','IMEI غير موجود في القائمة أو ملتبس.'),detail:imeis.join(' / '),aliases};
    return {kind:'ok',persist:true,status:r.status,identity:p.imei,expectedFingerprint:JSON.stringify(p),message:tr('IMEI conforme — vérifié localement','IMEI مطابق — تم التحقق محليًا'),detail:[p.brand,p.model,p.capacity,p.imei].filter(Boolean).join(' · '),aliases};
  };
  state.onPurchaseScan=async imeis=>{if(purchaseBusy||state.view!=='purchasecheck'||!purchaseBatchId)return;purchaseBusy=true;const batchId=purchaseBatchId;try{await reload();if(batchId!==purchaseBatchId||state.view!=='purchasecheck')return;const batch=state.events.find(e=>e.id===batchId&&e.type==='purchase_checklist');if(!batch)throw Error('missing-batch');purchaseCandidate={batchId,imeis,result:purchaseCheckResult(batch,state.events,imeis)};drawCandidate();}catch(e){purchaseCandidate=null;drawCandidate(purchaseError(e));}finally{purchaseBusy=false;refreshPurchaseList();}};
  const results=el(host,'section','','panel module-panel');el(results,'h2',tr('3. Résultat de la vérification','٣. نتيجة التحقق'));el(results,'div').id='purchase-results';refreshPurchaseList();
}

function renderImeiSettings(){
  const grid=$('#view-settings .settings-grid'),tr=boxMessage;
  if(!grid||access?.role!=='admin'||Object.hasOwn(access,'permissions'))return;
  const existing=$('#imei-settings-panel');if(existing){state.refreshImeiSettings?.();return;}
  const el=(parent,tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;};
  const panel=el(grid,'section','','panel settings-panel imei-settings-panel');panel.id='imei-settings-panel';grid.prepend(panel);
  el(panel,'h2',tr('Vérification IMEI — iFreeiCloud','التحقق من IMEI — iFreeiCloud'));
  el(panel,'p',tr('Connecte ton compte iFreeiCloud pour obtenir les détails réels des téléphones.','اربط حساب iFreeiCloud للحصول على تفاصيل الهواتف الحقيقية.'),'cash-note');
  const status=el(panel,'p',tr('Chargement de la connexion…','جارٍ تحميل الاتصال…'),'imei-settings-status');status.setAttribute('role','status');
  const form=el(panel,'form');
  const field=el(form,'label',tr('Clé API PHP iFreeiCloud','مفتاح PHP API لـ iFreeiCloud'),'form-field');
  const key=el(field,'input');key.type='password';key.autocomplete='off';key.spellcheck=false;key.maxLength=512;key.required=true;key.placeholder=tr('Coller la clé API','ألصق مفتاح API');key.dir='ltr';
  el(field,'small',tr('La clé est envoyée au serveur Firebase et n’est jamais réaffichée.','يتم إرسال المفتاح إلى خادم Firebase ولا يتم عرضه مجددًا.'));
  const save=el(form,'button',tr('Enregistrer et tester la connexion','حفظ واختبار الاتصال'),'btn btn-dark');save.type='submit';
  const clear=el(panel,'button',tr('Déconnecter iFreeiCloud','قطع الاتصال بـ iFreeiCloud'),'btn btn-outline');clear.type='button';clear.hidden=true;
  const retry=el(panel,'button',tr('Actualiser le statut','تحديث الحالة'),'btn btn-outline');retry.type='button';
  const link=el(panel,'a',tr('Obtenir ma clé API','الحصول على مفتاح API'),'btn btn-outline');link.href='https://api.ifreeicloud.co.uk/setup/services';link.target='_blank';link.rel='noopener noreferrer';
  el(panel,'p',tr('Le test de connexion ne lance aucun contrôle d’IMEI. Les vérifications payantes nécessitent ton accord sur le tarif.','اختبار الاتصال لا يرسل IMEI. تحتاج الفحوصات المدفوعة موافقتك على السعر.'),'cash-note');
  let busy=false;
  function lock(value){busy=value;save.disabled=clear.disabled=retry.disabled=key.disabled=value;}
  function show(r){
    status.textContent=r.configured?tr('Clé enregistrée · services détectés : ','تم حفظ المفتاح · الخدمات المكتشفة: ')+(r.serviceCount||0):tr('Aucune clé API enregistrée.','لم يتم حفظ مفتاح API.');
    status.className='imei-settings-status '+(r.configured?'verify-ok':'');
    clear.hidden=!r.configured;
    key.placeholder=r.configured?tr('Coller une nouvelle clé pour remplacer','ألصق مفتاحًا جديدًا للاستبدال'):tr('Coller la clé API','ألصق مفتاح API');
  }
  async function refresh(){
    if(busy)return;lock(true);
    try{show(await providerCheck({action:'status'}));}
    catch{status.className='imei-settings-status verify-issue';status.textContent=tr('Serveur Firebase indisponible. La fonction IMEI doit être déployée.','خادم Firebase غير متاح. يجب نشر وظيفة IMEI.');}
    finally{lock(false);}
  }
  state.refreshImeiSettings=refresh;
  retry.onclick=refresh;
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;const apiKey=key.value.trim();if(!apiKey)return;
    lock(true);status.className='imei-settings-status';status.textContent=tr('Vérification de la clé…','جارٍ التحقق من المفتاح…');key.value='';
    try{const r=await providerCheck({action:'configure',apiKey});show(r);state.imeiConfigurationChanged=true;}
    catch(e){status.className='imei-settings-status verify-issue';status.textContent=e.code==='functions/failed-precondition'?tr('Clé refusée ou catalogue indisponible. Vérifie que PHP API est activée chez iFreeiCloud.','المفتاح مرفوض أو القائمة غير متاحة. تحقق من تفعيل PHP API.'):tr('Impossible d’enregistrer cette clé. Vérifie la connexion Firebase et réessaie.','تعذر حفظ المفتاح. تحقق من الاتصال بـ Firebase وحاول مجددًا.');}
    finally{lock(false);}
  };
  clear.onclick=async()=>{
    if(busy||!confirm(tr('Retirer la clé enregistrée de Stock Phone ?','إزالة المفتاح المحفوظ من Stock Phone؟')))return;
    lock(true);key.value='';
    try{show(await providerCheck({action:'disconnect'}));state.imeiConfigurationChanged=true;}
    catch{status.textContent=tr('Déconnexion non confirmée. Réessaie.','لم يتم تأكيد قطع الاتصال. حاول مجددًا.');}
    finally{lock(false);}
  };
  void refresh();
}

function renderDeviceChecks(){
  const host=$('#checks-host'),tr=boxMessage;if(host.children.length){refreshDeviceCheckHistory();if(state.imeiConfigurationChanged)void state.refreshImeiServices?.();return;}
  $('#check-page-title').textContent=tr('Vérification IMEI','التحقق من IMEI');$('#check-page-subtitle').textContent=tr('Avant achat, expédition ou réception.','قبل الشراء أو الشحن أو الاستلام.');
  const el=(parent,tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;parent.append(n);return n;};
  const btn=(parent,txt,fn,cls='btn btn-outline')=>{const n=el(parent,'button',txt,cls);n.type='button';n.onclick=fn;return n;};
  const field=(parent,label,type='text')=>{const wrap=el(parent,'label',label,'form-field');const n=document.createElement('input');n.type=type;if(type==='number'){n.inputMode='decimal';n.autocomplete='off';}wrap.append(n);return n;};
  const first=el(host,'section','','panel module-panel');el(first,'h2',tr('Identifier le téléphone','تحديد الهاتف'));
  const imei=field(first,tr('IMEI (15 chiffres)','IMEI (15 رقمًا)'));imei.id='check-imei';imei.inputMode='numeric';imei.maxLength=25;imei.autocomplete='off';imei.placeholder='15 chiffres';imei.dir='ltr';
  const identity=el(first,'p','','cash-note');identity.setAttribute('role','status');
  const profile=el(first,'div','','imei-profile');profile.hidden=true;
  identity.textContent=tr('Saisis ou scanne les 15 chiffres de l’IMEI.','أدخل أو امسح 15 رقمًا من IMEI.');
  let localDevice=null,externalDetails={},lookupTicket=0,detailSources={};
  const unknown=()=>tr('Non disponible','غير متوفر');
  const profileFields=[['brand','Marque','العلامة'],['model','Modèle','الطراز'],['capacity','Capacité','السعة'],['color','Couleur','اللون'],['serial','Numéro de série','الرقم التسلسلي'],['imei','IMEI','IMEI'],['imei2','IMEI secondaire','IMEI الثاني'],['icloud','iCloud / Localiser','iCloud / تحديد الموقع'],['blacklist','Liste noire','القائمة السوداء'],['sim','Verrouillage SIM','قفل SIM'],['carrier','Opérateur','شركة الاتصالات'],['mdm','MDM','MDM'],['activation','Activation','التفعيل'],['warranty','Garantie','الضمان'],['purchaseDate','Date d’achat','تاريخ الشراء'],['purchaseCountry','Pays d’achat','بلد الشراء'],['replacement','Remplacement','الاستبدال'],['refurbished','Reconditionné','مجدد']];
  function drawProfile(id){
    profile.replaceChildren();profile.hidden=!isValidImei(id);if(profile.hidden)return;
    const p=state.phones.find(p=>p.imei===id||p.imei2===id);const stock=p?{brand:p.brand,model:p.model,capacity:p.capacity,color:p.color,serial:p.serial,imei:p.imei,imei2:p.imei2}:{};
    el(profile,'h3',tr('Fiche du téléphone','بطاقة الهاتف'));
    const grid=el(profile,'div','','imei-profile-grid');
    for(const [key,fr,ar] of profileFields){const row=el(grid,'div','','imei-profile-row'),label=el(row,'small',tr(fr,ar));let value,source;
      if(externalDetails[key]){value=externalDetails[key];source=detailSources[key]||tr('iFreeiCloud · résultat reçu','iFreeiCloud · نتيجة مستلمة');}
      else if(stock[key]){value=stock[key];source=tr('Stock · renseigné','المخزون · مسجل');}
      else if(key==='imei'){value=id;source=tr('Saisi / scanné','مدخل / ممسوح');}
      else if((key==='brand'||key==='model')&&localDevice?.[key]){value=localDevice[key];source=tr('Base TAC · indication','قاعدة TAC · معلومة تقريبية');}
      else{value=unknown();source=tr('Non vérifié','غير متحقق');}
      el(row,'strong',String(value));el(row,'small',source,'imei-source');
    }
    if(p)btn(profile,tr('Ouvrir la fiche du stock','فتح بطاقة المخزون'),()=>openDetail(p));
    el(profile,'p',tr('La base TAC identifie le modèle, pas la capacité exacte, la couleur ni les verrouillages. Les données du stock ne constituent pas un contrôle indépendant.','تحدد قاعدة TAC الطراز ولا تحدد السعة أو اللون أو الأقفال بدقة. بيانات المخزون ليست فحصًا مستقلاً.'),'cash-note');
  }
  async function lookupProfile(){const id=normalizeImei(imei.value),ticket=++lookupTicket;localDevice=null;drawProfile(id);if(!isValidImei(id))return;
    identity.textContent=tr('Recherche du modèle par IMEI…','جارٍ البحث عن الطراز بواسطة IMEI…');
    try{const d=await lookupDeviceByImei(id);if(ticket!==lookupTicket||normalizeImei(imei.value)!==id)return;localDevice=d;const p=state.phones.find(p=>p.imei===id||p.imei2===id);identity.textContent=(p?tr('Présent dans le stock : ','موجود في المخزون: ')+countryLabel(p)+' · ':'')+(d?tr('Modèle identifié par TAC.','تم تحديد الطراز بواسطة TAC.'):tr('Modèle absent de la base TAC.','الطراز غير موجود في قاعدة TAC.'));drawProfile(id);}
    catch{if(ticket===lookupTicket){identity.textContent=tr('Base de modèles indisponible. Les données enregistrées et le contrôle externe restent accessibles.','قاعدة الطرازات غير متاحة. تبقى البيانات المسجلة والفحص الخارجي متاحين.');drawProfile(id);}}
  }
  btn(first,tr('Scanner IMEI','مسح IMEI'),()=>{if(!busy&&!saving)openScanner('device-check');},'btn btn-dark');
  btn(first,tr('Copier IMEI','نسخ IMEI'),async()=>{const id=normalizeImei(imei.value);if(!isValidImei(id)){identity.textContent=tr('IMEI invalide','IMEI غير صالح');return;}try{await navigator.clipboard.writeText(id);showToast(tr('IMEI copié.','تم نسخ IMEI.'));}catch(e){showToast(e.message,true);}});
  const external=el(first,'a',tr('Ouvrir iFreeiCloud (vérification externe)','فتح iFreeiCloud (فحص خارجي)'),'btn btn-outline');external.href='https://www.ifreeicloud.co.uk/free-check';external.target='_blank';external.rel='noopener noreferrer';
  el(first,'p',tr('Un IMEI valide ne prouve pas que le téléphone est débloqué, authentique ou non volé.','رقم IMEI صالح لا يثبت أن الهاتف غير مقفل أو أصلي أو غير مسروق.'),'cash-note');
  const api=el(host,'section','','panel module-panel');el(api,'h2',tr('Contrôle automatique iFreeiCloud','الفحص التلقائي iFreeiCloud'));
  const apiStatus=el(api,'p',tr('Connexion au service de vérification…','جارٍ الاتصال بخدمة التحقق…'),'cash-note');apiStatus.setAttribute('role','status');
  const apiLink=el(api,'a',tr('Configurer mon compte API iFreeiCloud','إعداد حساب API الخاص بي'),'btn btn-outline');apiLink.href='https://api.ifreeicloud.co.uk/dashboard';apiLink.target='_blank';apiLink.rel='noopener noreferrer';
  const select=document.createElement('select');select.hidden=true;select.setAttribute('aria-label',tr('Service de vérification','خدمة التحقق'));api.append(select);
  const autoWrap=el(api,'label','','imei-auto-option');autoWrap.hidden=true;
  const auto=el(autoWrap,'input');auto.type='checkbox';
  el(autoWrap,'span',tr('Vérifier automatiquement à chaque IMEI valide','تحقق تلقائيًا عند إدخال IMEI صالح'));
  let options=[],providerReports=[],busy=false,loading=false,autoService=null,hasApiReport=false;
  const requests=new Map(),completed=new Map();
  const raw=el(api,'pre','','check-report');raw.hidden=true;
  function selectedService(){return options.find(s=>String(s.id)===select.value);}
  function updateRun(){run.disabled=busy||loading||!isValidImei(normalizeImei(imei.value))||!selectedService();auto.disabled=busy;select.disabled=busy;}
  function showProviderResult(r,service,id){
    const report=service.label+' · '+r.at+'\n'+r.report;
    const parsed=parseProviderDetails(r.details||null,r.report);
    if(parsed.imei&&![parsed.imei,parsed.imei2].includes(id))throw Error(tr('IMEI du rapport différent de celui demandé.','IMEI التقرير مختلف عن المطلوب.'));
    if(!providerReports.includes(report))providerReports.push(report);
    for(const field of Object.keys(parsed))detailSources[field]=tr('iFreeiCloud · résultat reçu','iFreeiCloud · نتيجة مستلمة');
    externalDetails={...externalDetails,...parsed};hasApiReport=true;drawProfile(id);
    raw.textContent=providerReports.join('\n\n');raw.hidden=false;
    apiStatus.textContent=tr('Vérification reçue. Les informations disponibles sont affichées dans la fiche.','تم استلام التحقق. المعلومات المتاحة معروضة في البطاقة.');
  }
  async function runCheck(automatic=false){
    if(busy||saving||loading||state.imeiConfigurationChanged)return;
    const id=normalizeImei(imei.value),service=selectedService();if(!isValidImei(id)||!service)return;
    if(automatic&&(!auto.checked||autoService!==service.id))return;
    const key=id+'|'+service.id;
    if(completed.has(key)){showProviderResult(completed.get(key),service,id);return;}
    if(requests.has(key)){apiStatus.textContent=tr('Une demande a déjà été envoyée pour cet IMEI. Vérifie le compte iFreeiCloud avant toute nouvelle tentative.','تم إرسال طلب لهذا IMEI. تحقق من حساب iFreeiCloud قبل المحاولة مجددًا.');return;}
    if(!automatic&&!confirm(tr('Envoyer cet IMEI à iFreeiCloud ? Tarif configuré : ','إرسال IMEI إلى iFreeiCloud؟ السعر المحدد: ')+service.price))return;
    const requestId=uuid();requests.set(key,requestId);
    busy=true;imei.disabled=true;updateRun();apiStatus.textContent=tr('Vérification en cours…','جارٍ التحقق…');
    try{
      const r=await providerCheck({action:'check',imei:id,service:service.id,expectedPrice:service.price,requestId});
      if(!r||typeof r.report!=='string'||!r.report.trim())throw Error('Rapport vide');
      if(normalizeImei(imei.value)===id)showProviderResult(r,service,id);
      completed.set(key,r);
    }catch(e){apiStatus.textContent=tr('Contrôle non confirmé. Vérifie le compte fournisseur avant de réessayer. ','لم يتم تأكيد الفحص. تحقق من حساب المزود قبل إعادة المحاولة. ')+e.message;}
    finally{busy=false;imei.disabled=false;updateRun();if(state.imeiConfigurationChanged)void loadServices();else if(normalizeImei(imei.value)!==id)void runCheck(true);}
  }
  const run=btn(api,tr('Vérifier maintenant','تحقق الآن'),()=>runCheck(false),'btn btn-dark');run.hidden=true;
  function resetAuto(){auto.checked=false;autoService=null;}
  select.onchange=()=>{resetAuto();updateRun();};
  auto.onchange=()=>{
    if(!auto.checked){resetAuto();return;}
    const service=selectedService();if(!service){resetAuto();return;}
    if(!confirm(tr('Activer la vérification automatique pour cette session ? Chaque nouvel IMEI valide sera envoyé à iFreeiCloud au tarif configuré : ','تفعيل التحقق التلقائي لهذه الجلسة؟ سيتم إرسال كل IMEI صالح إلى iFreeiCloud بالسعر المحدد: ')+service.price+tr('. Vérifie le tarif réel sur ton compte avant de confirmer.','. تحقق من السعر الفعلي في حسابك قبل التأكيد.'))){resetAuto();return;}
    autoService=service.id;void runCheck(true);
  };
  async function loadServices(){
    if(loading||busy)return;loading=true;updateRun();if(state.imeiConfigurationChanged){requests.clear();completed.clear();}state.imeiConfigurationChanged=false;resetAuto();apiStatus.textContent=tr('Connexion au service de vérification…','جارٍ الاتصال بخدمة التحقق…');
    try{
      const r=await providerCheck({action:'list'});options=Array.isArray(r.services)?r.services:[];
      select.replaceChildren();for(const s of options){const o=document.createElement('option');o.value=s.id;o.textContent=s.label+' · '+s.price;select.append(o);}
      select.hidden=run.hidden=autoWrap.hidden=!options.length;updateRun();
      apiStatus.textContent=options.length?tr('Service connecté. Active la vérification automatique pour les prochains IMEI.','الخدمة متصلة. فعّل التحقق التلقائي للأرقام التالية.'):tr('Aucun service API configuré pour ce magasin.','لا توجد خدمة API معدة لهذا المتجر.');
    }catch(e){
      options=[];select.hidden=run.hidden=autoWrap.hidden=true;updateRun();
      apiStatus.textContent=tr('Le service est indisponible ou non configuré. Renseigne ta clé API dans les Réglages de Stock Phone.','الخدمة غير متاحة أو غير معدة. أدخل مفتاح API في إعدادات Stock Phone.');
    }finally{loading=false;updateRun();}
  }
  btn(api,tr('Réessayer la connexion API','إعادة محاولة الاتصال'),loadServices);
  btn(api,tr('Paramètres de la clé API','إعدادات مفتاح API'),()=>setView('settings'));
  const fallback=el(api,'details');el(fallback,'summary',tr('Importer un résultat du site iFreeiCloud','استيراد نتيجة من موقع iFreeiCloud'));
  const link=el(fallback,'a',tr('Ouvrir le site de vérification','فتح موقع التحقق'),'btn btn-outline');link.href=external.href;link.target='_blank';link.rel='noopener noreferrer';
  el(fallback,'p',tr('Copie le résultat complet du site, incluant l’IMEI, puis colle-le ici.','انسخ نتيجة الموقع كاملة مع IMEI ثم ألصقها هنا.'),'cash-note');
  const pasted=el(fallback,'textarea');pasted.rows=5;pasted.maxLength=16000;pasted.setAttribute('aria-label',tr('Rapport du site','تقرير الموقع'));
  const pasteStatus=el(fallback,'p','','cash-note');pasteStatus.setAttribute('role','status');
  btn(fallback,tr('Importer dans la fiche','استيراد إلى البطاقة'),()=>{
    const id=normalizeImei(imei.value),details=parseProviderDetails(null,pasted.value);
    if(!isValidImei(id)||!([details.imei,details.imei2].includes(id))){pasteStatus.textContent=tr('Le rapport doit contenir le même IMEI que celui saisi.','يجب أن يتضمن التقرير نفس IMEI المدخل.');return;}
    for(const [field,value] of Object.entries(details)){if(!Object.hasOwn(externalDetails,field)){externalDetails[field]=value;detailSources[field]=tr('Rapport externe collé · non authentifié','تقرير خارجي ملصق · غير موثق');}}
    providerReports.push(tr('Rapport externe copié (non authentifié)','تقرير خارجي منسوخ (غير موثق)')+'\n'+pasted.value);
    raw.textContent=providerReports.join('\n\n');raw.hidden=false;drawProfile(id);pasteStatus.textContent=tr('Rapport importé dans la fiche.','تم استيراد التقرير إلى البطاقة.');
  });
  state.refreshImeiServices=loadServices;void loadServices();
  const form=el(host,'section','','panel module-panel');el(form,'h2',tr('Rapport de vérification','تقرير التحقق'));
  el(form,'p',tr('Renseigne uniquement les résultats réellement vérifiés. Les résultats non connus restent non vérifiés.','أدخل النتائج المتحقق منها فعليًا فقط. تبقى النتائج المجهولة غير متحققة.'),'cash-note');
  const controls={};for(const [key,fr,ar] of checkFields){const wrap=el(form,'label',tr(fr,ar),'form-field');const s=document.createElement('select');for(const [v,txt] of [['unknown',tr('Non vérifié','غير متحقق')],['ok',tr('Sans problème constaté','لا مشكلة ملحوظة')],['issue',tr('Problème détecté','تم اكتشاف مشكلة')],['na',tr('Non applicable','غير منطبق')]]){const o=document.createElement('option');o.value=v;o.textContent=txt;s.append(o);}wrap.append(s);controls[key]=s;}
  const label=el(form,'label',tr('Observations / référence du contrôle','ملاحظات / مرجع الفحص'),'form-field');const note=document.createElement('textarea');note.maxLength=2000;label.append(note);
  const result=el(form,'p',checkOutcomeLabel('unknown'),'cash-note');for(const s of Object.values(controls))s.onchange=()=>{result.textContent=checkOutcomeLabel(checkOutcome(Object.values(controls).map(s=>s.value)));};
  let saving=false;
  const save=btn(form,tr('Enregistrer le rapport','حفظ التقرير'),async()=>{
    if(saving||busy)return;const id=normalizeImei(imei.value);if(!isValidImei(id)){result.textContent=tr('IMEI invalide.','IMEI غير صالح.');return;}
    const values=Object.fromEntries(Object.entries(controls).map(([k,s])=>[k,s.value]));if(Object.values(values).includes('issue')&&!note.value.trim()){result.textContent=tr('Décris le problème constaté.','صف المشكلة الملحوظة.');return;}
    saving=true;save.disabled=true;imei.disabled=true;
    try{await commitDeviceCheck({imei:id,checkValues:values,checkNote:note.value.trim(),providerReport:providerReports.join('\n\n').slice(0,16000),providerReportSource:hasApiReport?'provider':'manual'});await reload();result.textContent=tr('Rapport enregistré : ','تم حفظ التقرير: ')+checkOutcomeLabel(checkOutcome(Object.values(values)));}catch(e){result.textContent=e.message;}finally{saving=false;save.disabled=false;imei.disabled=false;}
  },'btn btn-dark');
  const history=el(host,'section','','panel module-panel');el(history,'h2',tr('Historique des vérifications','سجل التحقق'));const list=el(history,'div','');list.id='check-history';
  let previous='';imei.addEventListener('input',()=>{const id=normalizeImei(imei.value);if(id!==previous){previous=id;if(options.length&&!busy)apiStatus.textContent=auto.checked?tr('Vérification automatique activée.','تم تفعيل التحقق التلقائي.'):tr('Service connecté.','الخدمة متصلة.');providerReports=[];externalDetails={};detailSources={};hasApiReport=false;raw.hidden=true;raw.textContent='';pasted.value='';pasteStatus.textContent='';note.value='';for(const s of Object.values(controls))s.value='unknown';result.textContent=checkOutcomeLabel('unknown');}const p=state.phones.find(p=>p.imei===id||p.imei2===id);identity.textContent=isValidImei(id)?(p?phoneLabel(p)+' · '+countryLabel(p):tr('IMEI valide — recherche…','IMEI صالح — البحث…')):tr('IMEI non vérifié ou invalide','IMEI غير متحقق أو غير صالح');void lookupProfile();updateRun();void runCheck(true);refreshDeviceCheckHistory();});refreshDeviceCheckHistory();
}

function renderBusinessLists(){
  const purchase=$('#purchase-list'),sales=$('#sales-list');
  const card=(p,value,currency,subtitle)=>'<button class="inventory-item" type="button" data-phone-id="'+esc(p.id)+'">'+phoneAvatar(p)+'<span class="inventory-info"><strong>'+esc(phoneLabel(p))+'</strong><small>'+esc(subtitle)+' · '+esc(p.imei)+'</small>'+(fullManager()?'<small class="stock-partner-label">'+esc(stockPartnerDisplay(p))+'</small>':'')+'</span><span class="inventory-price"><strong>'+money(value,currency)+'</strong></span></button>';
  if(purchase)purchase.innerHTML=state.phones.length?state.phones.slice().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(p=>card(p,p.purchasePrice,trade(p).buy,[p.supplier||countryLabel(p),p.invoiceRef?boxMessage('Facture ','فاتورة ')+p.invoiceRef:''].filter(Boolean).join(' · '))).join(''):emptyHTML(boxMessage('Aucun achat enregistré','لا توجد مشتريات'),boxMessage('Ajoute un téléphone ou importe une facture.','أضف هاتفًا أو استورد فاتورة.'));
  if(sales){const sold=state.phones.filter(p=>p.status==='sold').sort((a,b)=>String(b.soldAt).localeCompare(String(a.soldAt)));sales.innerHTML=sold.length?sold.map(p=>card(p,p.salePrice,trade(p).sell,countryLabel(p)+' · '+dateText(p.soldAt))).join(''):emptyHTML(boxMessage('Aucune vente','لا توجد مبيعات'),boxMessage('Les ventes apparaîtront ici.','ستظهر المبيعات هنا.'));}
}
function emptyHTML(title, subtitle, addButton=false) { return `<div class="empty-state"><span class="empty-icon"><svg><use href="#i-package"/></svg></span><h3>${esc(title)}</h3><p>${esc(subtitle)}</p>${addButton ? `<button type="button" class="btn btn-dark" data-action="create"><svg><use href="#i-plus"/></svg>${t("Ajouter un téléphone")}</button>` : ''}</div>`; }
function stockConditionText(value){
  return ({neuf:boxMessage('Neuf','جديد'),occasion:boxMessage('Occasion','مستعمل'),reconditionne:boxMessage('Reconditionné','مجدد')})[value]||value||boxMessage('Non renseigné','غير محدد');
}
function stockSelect(id,key,scope,getValue,allLabel,format=v=>v){
  const select=$('#'+id),values=[...new Set(scope.map(getValue).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true,sensitivity:'base'}));
  if(!values.includes(state[key]))state[key]='';
  select.innerHTML='<option value="">'+esc(allLabel)+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(format(v))+'</option>').join('');
  select.value=state[key]||'';
}
function resetStockFilters(resetStatus=false){
  Object.assign(state,{routeFilter:'',brand:'',query:'',stockModelFilter:'',stockCapacity:'',stockCondition:'',stockSort:'recent',stockPartner:'',stockPayment:''});
  if(resetStatus){state.countryFilter=inventoryPages[state.view]||'';state.filter=state.view==='transit'?'transit':'stock';}
  for(const [id,value] of [['country-filter',state.countryFilter||''],['route-filter',''],['brand-filter',''],['search-input',''],['stock-model-filter',''],['stock-capacity-filter',''],['stock-condition-filter',''],['stock-sort','recent'],['stock-partner-filter',''],['stock-payment-filter','']]){const n=$('#'+id);if(n)n.value=value;}
}
function stockPrice(value,currency){
  return Number.isFinite(Number(value))&&Number(value)>0?money(value,currency):boxMessage('Non renseigné','غير محدد');
}
function renderInventory() {
  const tr=boxMessage,pricing=$('#bulk-price-open');if(pricing)pricing.hidden=access?.role!=='admin'||!['','CA','DZ'].includes(state.countryFilter||'');
  const countryScoped=state.phones.filter(p=>!state.countryFilter||physicalCountry(p)===state.countryFilter);
  const partnerSelect=$('#stock-partner-filter'),paymentSelect=$('#stock-payment-filter');
  if(partnerSelect){
    const manage=fullManager(),failed=!!state.partnerError;
    $('#stock-partner-toolbar').hidden=!manage;
    $('#stock-partner-field').hidden=!manage;
    partnerSelect.disabled=!manage||failed;
    if(!manage||failed)state.stockPartner='';
    else{
      const ids=new Set(['__none',...[...(state.partnerNames||new Map()).keys()],...countryScoped.map(stockPartnerId).filter(Boolean)]);
      if(state.stockPartner&&!ids.has(state.stockPartner))state.stockPartner='';
      partnerSelect.innerHTML='<option value="">'+esc(tr('Tous les partenaires','كل الشركاء'))+'</option>'+[...ids].map(id=>'<option value="'+esc(id)+'">'+esc(id==='__none'?tr('Non affectés','غير مخصصة'):state.partnerNames.get(id)||tr('Partenaire à vérifier','شريك للمراجعة'))+'</option>').join('');
      partnerSelect.value=state.stockPartner||'';
    }
    if(manage){
      const assigned=countryScoped.filter(p=>!!stockPartnerId(p)).length;
      $('#stock-partner-summary').textContent=failed?tr('Affectations non chargées. Réessaie avant de modifier.','لم يتم تحميل التخصيصات. أعد المحاولة قبل التعديل.'):assigned+'/'+countryScoped.length+' '+tr('téléphones affectés','هواتف مخصصة')+' · '+(countryScoped.length-assigned)+' '+tr('sans partenaire','بدون شريك');
      $('#stock-assign-open').textContent=failed?tr('Réessayer / affecter','إعادة المحاولة / التخصيص'):tr('Affecter des téléphones','تخصيص الهواتف');
    }
  }
  if(paymentSelect){
    const choices=[['',tr('Tous les paiements','كل المدفوعات')],['paid',tr('Payé','مدفوع')],['partial',tr('Paiement partiel','مدفوع جزئيًا')],['credit',tr('Remis non payé','تم التسليم دون دفع')],['reserve',tr('Réservé','محجوز')],['legacy',tr('Paiement à vérifier','الدفع للمراجعة')],['review',tr('Dossier à vérifier','ملف للمراجعة')]];
    paymentSelect.innerHTML=choices.map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join('');paymentSelect.value=state.stockPayment||'';
  }
  const scoped=countryScoped.filter(p=>(!state.stockPartner||(stockPartnerId(p)||'__none')===state.stockPartner)&&matchesPayment(p,state.stockPayment));
  const counts={all:scoped.length,stock:0,reserve:0,sold:0,transit:0};
  for(const p of scoped)if(Object.hasOwn(counts,p.status)&&p.status!=='all')counts[p.status]++;
  for (const [name,count] of Object.entries(counts)) $('#count-'+name).textContent=count;
  for(const chip of $$('#inventory-module .filter-chip')){const active=chip.dataset.filter===state.filter;chip.classList.toggle('active',active);chip.setAttribute('aria-pressed',String(active));}
  const transitOnly=state.countryFilter==='transit',overview=stockOverview(scoped,transitOnly);
  const valuation=fullManager()&&!state.partnerError?partnerStockValuation(scoped.filter(p=>transitOnly?p.status==='transit':['stock','reserve'].includes(p.status)),rateForPhone):null;
  const saleTotals={CAD:0,DZD:0},receivedTotals={CAD:0,DZD:0},dueTotals={CAD:0,DZD:0},unknownTotals={CAD:0,DZD:0};
  for(const p of scoped){if(p.status!=='sold')continue;const currency=routes[p.route||'CA_CA'][2],v=Number(p.salePrice||0),pm=phonePayment(p);saleTotals[currency]+=v;if(pm.known&&!pm.invalid){receivedTotals[currency]+=pm.paid;dueTotals[currency]+=pm.due;}else unknownTotals[currency]+=v;}
  const totals=(data,currencies)=>currencies.length?['CAD','DZD'].filter(c=>currencies.includes(c)).map(c=>'<strong dir="ltr">'+esc(money(data[c],c))+'</strong>').join(''):'<strong>—</strong>';
  const missing=n=>n?'<small>'+esc(n+' '+tr('prix non renseigné(s)','سعر غير محدد'))+'</small>':'';
  $('#stock-overview').innerHTML=
    '<div class="stock-metric stock-metric-primary"><span>'+esc(transitOnly?tr('Téléphones en transit','الهواتف قيد الشحن'):tr('Stock disponible + réservé','المخزون المتوفر والمحجوز'))+'</span><strong>'+overview.count+'</strong>'+(!transitOnly?'<small>'+overview.available+' '+esc(tr('disponibles','متاح'))+' · '+overview.reserved+' '+esc(tr('réservés','محجوز'))+'</small>':'')+'</div>'+
    '<div class="stock-metric"><span>'+esc(tr('Valeur d’achat','قيمة الشراء'))+'</span>'+totals(overview.buy,overview.buyCurrencies)+missing(overview.missingBuy)+'</div>'+
    '<div class="stock-metric stock-metric-sale"><span>'+esc(tr('Vente prévue','البيع المتوقع'))+'</span>'+totals(overview.sell,overview.sellCurrencies)+missing(overview.missingSell)+'</div>'+
    (valuation&&valuation.count?'<div class="stock-metric stock-fx-metric"><span>'+esc(tr('Valeur au taux moyen','القيمة حسب متوسط الصرف'))+'</span>'+(valuation.valued?totals(valuation,['CAD','DZD']):'<strong>—</strong>')+'<small>'+esc(stockValuationNote(valuation))+'</small></div>':'')+
    (!transitOnly&&scoped.some(p=>p.status==='sold')?'<div class="stock-metric"><span>'+esc(tr('Ventes enregistrées','المبيعات المسجلة'))+'</span>'+totals(saleTotals,['CAD','DZD'])+'</div><div class="stock-metric"><span>'+esc(tr('Encaissé confirmé','المقبوض المؤكد'))+'</span>'+totals(receivedTotals,['CAD','DZD'])+'</div><div class="stock-metric"><span>'+esc(tr('Créances connues','المستحقات المعروفة'))+'</span>'+totals(dueTotals,['CAD','DZD'])+'</div><div class="stock-metric"><span>'+esc(tr('Paiement à vérifier','الدفع للمراجعة'))+'</span>'+totals(unknownTotals,['CAD','DZD'])+'</div>':'');
  stockSelect('brand-filter','brand',scoped,p=>p.brand,tr('Toutes les marques','كل العلامات'));
  stockSelect('stock-model-filter','stockModelFilter',scoped.filter(p=>!state.brand||p.brand===state.brand),stockModel,tr('Tous les modèles','كل الطرازات'));
  stockSelect('stock-capacity-filter','stockCapacity',scoped,p=>p.capacity,tr('Toutes les capacités','كل السعات'));
  stockSelect('stock-condition-filter','stockCondition',scoped,p=>p.condition,tr('Tous les états','كل الحالات'),stockConditionText);
  const activeFilters=[state.routeFilter,state.brand,state.stockModelFilter,state.stockCapacity,state.stockCondition,state.stockPartner,state.stockPayment,state.view==='inventory'&&state.countryFilter].filter(Boolean).length;
  $('#stock-active-filters').textContent=activeFilters;$('#stock-active-filters').hidden=!activeFilters;
  const defaultStatus=state.view==='transit'?'transit':'stock';
  $('#stock-reset').hidden=!activeFilters&&!state.query&&(state.stockSort||'recent')==='recent'&&state.filter===defaultStatus;
  const list=filterStock(scoped.map(p=>({...p,clientSearchName:stockCustomerName(p),partnerSearchName:stockPartnerName(p)})),state);
  $('#inventory-count').textContent=tr(list.length+' sur '+scoped.length+' téléphone'+(scoped.length===1?'':'s'),list.length+' من '+scoped.length+' هاتف');
  $('#inventory-list').innerHTML=list.length ? list.map(p=>{
    const [,buy,sell]=routes[p.route||'CA_CA'];
    const sold=p.status==='sold',payment=phonePayment(p),client=stockCustomerName(p),partner=stockPartnerName(p);
    const details=[p.capacity,p.color,p.condition&&stockConditionText(p.condition),countryLabel(p)].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('');
    return '<button class="stock-phone-card" type="button" data-phone-id="'+esc(p.id)+'">'+
      '<span class="stock-card-top">'+phoneAvatar(p)+'<span class="stock-card-title"><strong>'+esc(stockModel(p)||tr('Téléphone','هاتف'))+'</strong><span class="stock-card-meta">'+details+'</span></span><span class="status-badge '+esc(p.status)+'">'+esc(statusText(p.status))+'</span></span>'+
      '<span class="stock-card-imei"><span>IMEI</span><b dir="ltr">'+esc(p.imei||'—')+'</b><svg aria-hidden="true"><use href="#i-chevron"/></svg></span>'+
      '<span class="stock-client-meta">'+(fullManager()?'<span class="stock-partner-label'+(!partner?' stock-partner-missing':'')+'">'+esc(tr('Partenaire : ','الشريك: ')+stockPartnerDisplay(p))+'</span><span class="stock-partner-rate">'+esc(stockRateLabel(p))+'</span>':'')+((payment.tracked||p.status==='sold'||p.status==='reserve')?'<span class="stock-payment-label '+esc(payment.status)+'">'+esc(paymentLabel(p))+'</span>':'')+(client?'<span class="stock-client-name">'+esc(tr('Client : ','العميل: ')+client)+'</span>':'')+(payment.known&&!payment.invalid?'<span class="stock-client-name">'+esc(tr('Payé : ','المدفوع: ')+money(payment.paid,sell)+' · '+tr('Reste : ','المتبقي: ')+money(payment.due,sell))+'</span>':'')+'</span>'+
      '<span class="stock-card-prices"><span><small>'+esc(tr('Prix d’achat','سعر الشراء'))+'</small><strong dir="ltr">'+esc(stockPrice(p.purchasePrice,buy))+'</strong></span><span class="stock-card-sale"><small>'+esc(sold?tr('Vendu à','بيع بسعر'):tr('Vente prévue','البيع المتوقع'))+'</small><strong dir="ltr">'+esc(stockPrice(payment.tracked&&!payment.invalid?payment.total:sold?p.salePrice:p.listPrice,sell))+'</strong></span></span></button>';
  }).join('') : emptyHTML(tr('Aucun téléphone','لا توجد هواتف'),scoped.length?tr('Essaie un autre filtre ou efface les filtres.','جرّب فلترًا آخر أو امسح الفلاتر.'):tr('Aucun téléphone dans ce stock pour le moment.','لا توجد هواتف في هذا المخزون حاليًا.'),!scoped.length&&!$('#inventory-add').hidden&&!!workCountry());
}
function wireStockAssignments(){
  const tr=boxMessage,dialog=document.createElement('dialog');dialog.id='stock-assign-dialog';dialog.className='modal stock-assignment-modal';dialog.setAttribute('aria-labelledby','stock-assign-title');
  dialog.innerHTML='<div class="modal-head"><h2 id="stock-assign-title">'+esc(tr('Affecter des téléphones','تخصيص الهواتف'))+'</h2><button id="sa-close" type="button" class="icon-btn" aria-label="'+esc(tr('Fermer','إغلاق'))+'"><svg><use href="#i-close"/></svg></button></div><div class="modal-body stock-assignment-body"><p id="sa-notice" role="status"></p><label class="form-field">'+esc(tr('Partenaire / magasin de destination','الشريك / المتجر المستهدف'))+'<select id="sa-target"></select></label><p id="sa-rate" class="cash-note"></p><button id="sa-partners" type="button" class="btn btn-outline">'+esc(tr('Gérer les partenaires et taux','إدارة الشركاء وأسعار الصرف'))+'</button><label class="form-field">'+esc(tr('Recherche IMEI / modèle','البحث عن IMEI / طراز'))+'<input id="sa-search" type="search" autocomplete="off"></label><div class="stock-assignment-filters"><label class="form-field">'+esc(tr('Statut','الحالة'))+'<select id="sa-status"><option value="all">'+esc(tr('Tous','الكل'))+'</option><option value="stock">'+esc(tr('Disponible','متاح'))+'</option><option value="reserve">'+esc(tr('Réservé','محجوز'))+'</option><option value="sold">'+esc(tr('Vendu','مباع'))+'</option><option value="transit">'+esc(tr('Transit','قيد الشحن'))+'</option></select></label><label class="form-field">'+esc(tr('Pays','البلد'))+'<select id="sa-country"><option value="">'+esc(tr('Tous les pays','كل البلدان'))+'</option><option value="CA">Canada</option><option value="DZ">'+esc(tr('Algérie','الجزائر'))+'</option><option value="transit">'+esc(tr('En transit','قيد الشحن'))+'</option></select></label><label class="form-field">'+esc(tr('Affectation','التخصيص'))+'<select id="sa-existing"></select></label></div><div class="stock-assignment-selection"><p id="sa-count" aria-live="polite"></p><button id="sa-all" type="button" class="btn btn-outline">'+esc(tr('Sélectionner les résultats (max. 100)','تحديد النتائج (100 كحد أقصى)'))+'</button><button id="sa-none" type="button" class="btn btn-outline">'+esc(tr('Tout désélectionner','إلغاء تحديد الكل'))+'</button></div><div id="sa-list" class="partnership-phone-list stock-assignment-list"></div><p id="sa-error" class="bp-error" role="alert"></p><div class="modal-footer"><button id="sa-cancel" type="button" class="btn btn-outline">'+esc(tr('Annuler','إلغاء'))+'</button><button id="sa-save" type="button" class="btn btn-dark">'+esc(tr('Enregistrer l’affectation','حفظ التخصيص'))+'</button></div></div>';
  document.body.append(dialog);
  const q=id=>dialog.querySelector('#'+id),target=q('sa-target'),search=q('sa-search'),status=q('sa-status'),country=q('sa-country'),existing=q('sa-existing'),notice=q('sa-notice'),list=q('sa-list'),error=q('sa-error'),save=q('sa-save');
  let snapshot=[],previous=new Map(),selected=new Set(),busy=false,singleId='',generation=0;
  const close=()=>{if(busy)return;generation++;dialog.close();};
  q('sa-close').onclick=q('sa-cancel').onclick=close;
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();else generation++;});
  q('sa-partners').onclick=()=>{if(busy)return;close();setView('partnerships');};
  function visible(){
    const scope=snapshot.filter(p=>(!country.value||physicalCountry(p)===country.value)&&(existing.value==='__all'||(previous.get(p.id)||'')===existing.value));
    return filterStock(scope,{filter:status.value,query:search.value,stockSort:'recent'});
  }
  const eligible=p=>mayAssignPhone(p,previous.get(p.id)||'');
  function update(){
    const rows=visible(),ids=new Set(rows.map(p=>p.id)),hidden=[...selected].filter(id=>!ids.has(id)).length;
    q('sa-count').textContent=selected.size+'/100 '+tr('sélectionnés','محدد')+' · '+rows.length+' '+tr('résultats','نتائج')+(hidden?' · '+hidden+' '+tr('hors filtres','خارج المرشحات'):'');
    const quote=state.fxRates?.byPartner.get(target.value);
    q('sa-rate').textContent=quote?exchangeLabel(quote,false):target.value==='__choose'?'':target.value?tr('Aucun taux applicable','لا يوجد سعر قابل للتطبيق'):tr('Les téléphones ne seront plus rattachés à un partenaire.','لن تبقى الهواتف مرتبطة بشريك.');
    const unavailable=busy||!!state.partnerError;
    for(const id of ['sa-target','sa-search','sa-status','sa-country','sa-existing','sa-none','sa-partners'])q(id).disabled=busy;
    q('sa-all').disabled=unavailable||selected.size>=100||!rows.some(p=>eligible(p)&&!selected.has(p.id));
    save.disabled=unavailable||!selected.size||target.value==='__choose'||!snapshot.some(p=>selected.has(p.id)&&(previous.get(p.id)||'')!==target.value);
  }
  function draw(){
    const rows=visible();list.replaceChildren();
    for(const p of rows){
      const old=previous.get(p.id)||'',label=document.createElement('label');label.className='partnership-phone';
      const input=document.createElement('input');input.type='checkbox';input.checked=selected.has(p.id);input.disabled=busy||!eligible(p)||!!state.partnerError;
      const info=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('small');
      name.textContent=phoneLabel(p);detail.textContent=[p.imei,statusText(p.status),countryLabel(p),old?(state.partnerNames.get(old)||tr('Partenaire à vérifier','شريك للمراجعة')):tr('Non affecté','غير مخصص'),!eligible(p)?tr('Vente déjà affectée – verrouillée','بيع مخصص بالفعل – مقفل'):''].filter(Boolean).join(' · ');
      info.append(name,detail);label.append(input,info);list.append(label);
      input.onchange=()=>{if(input.checked&&selected.size<100)selected.add(p.id);else if(!input.checked)selected.delete(p.id);else input.checked=false;update();};
    }
    if(!rows.length){const p=document.createElement('p');p.textContent=tr('Aucun téléphone correspondant.','لا يوجد هاتف مطابق.');list.append(p);}
    update();
  }
  for(const el of [search,status,country,existing])el.addEventListener(el===search?'input':'change',draw);
  target.onchange=update;q('sa-all').onclick=()=>{for(const p of visible().filter(eligible)){if(selected.size>=100)break;selected.add(p.id);}draw();};q('sa-none').onclick=()=>{selected.clear();draw();};
  save.onclick=async()=>{
    if(save.disabled||busy)return;
    const destination=target.value,ids=[...selected],before=Object.fromEntries(ids.map(id=>[id,previous.get(id)||'']));
    const name=destination?state.partnerNames.get(destination):tr('Sans partenaire','بدون شريك');
    if(!confirm(tr('Affecter ','تخصيص ')+ids.length+' '+tr('téléphone(s) à ','هاتف إلى ')+name+' ? '+tr('Les comptes et taux seront recalculés.','ستتم إعادة حساب الحسابات والأسعار.')))return;
    busy=true;error.textContent='';draw();
    let saved=false;
    try{
      await savePartnership('assign',{partnerId:destination,ids,before});saved=true;
      await reload();
      showToast(tr('Affectation enregistrée. Les taux et comptes ont été actualisés.','تم حفظ التخصيص وتحديث الأسعار والحسابات.'));
    }catch(e){
      if(saved)showToast(tr('Affectation enregistrée. Actualise pour voir le résultat.','تم حفظ التخصيص. حدّث لرؤية النتيجة.'));
      else error.textContent=e.message==='assignment-sold'?tr('Une vente déjà affectée est verrouillée.','بيع مخصص بالفعل مقفل.'):e.message;
    }finally{busy=false;}
    if(saved){const id=singleId;dialog.close();if(id){const p=state.phones.find(p=>p.id===id);if(p)openDetail(p);}}
    else draw();
  };
  state.openStockAssignment=async(id='',requestedStatus='all')=>{
    if(!fullManager()||busy)return;const seq=++generation;singleId=id;selected=new Set();snapshot=[];previous=new Map();busy=true;
    notice.textContent=tr('Chargement des affectations…','جارٍ تحميل التخصيصات…');error.textContent='';list.replaceChildren();target.innerHTML=partnerOptions({placeholder:true,remove:true});target.value='__choose';dialogOpen(dialog.id);update();
    try{
      await reload();
      if(seq!==generation||!dialog.open)return;
      if(state.partnerError)throw state.partnerError;
      snapshot=state.phones.slice();previous=new Map(state.partnerAssignments);
      const phone=id?snapshot.find(p=>p.id===id):null;
      search.value=phone?.imei||'';country.value=id?'':(Object.hasOwn(inventoryPages,state.view)?state.countryFilter||'':'');status.value=phone?'all':requestedStatus;
      existing.innerHTML='<option value="__all">'+esc(tr('Toutes les affectations','كل التخصيصات'))+'</option>'+partnerOptions();existing.value='__all';
      target.innerHTML=partnerOptions({placeholder:true,remove:true});target.value=phone&&previous.has(id)?previous.get(id):'__choose';
      if(phone&&eligible(phone))selected.add(id);
      notice.textContent=tr('Magasin : ','المتجر: ')+(access.name||'')+' · '+(!state.partnerNames.size?tr('Aucun partenaire créé. Ouvre Partenariats pour créer le premier et définir son taux initial.','لا يوجد شريك. افتح الشراكات لإنشاء الأول وتحديد سعره الأولي.'):phone&&!eligible(phone)?tr('La vente est déjà liée à son partenaire ; elle ne peut pas être déplacée.','البيع مرتبط بالفعل بشريكه ولا يمكن نقله.'):tr('Sélectionne les téléphones et le partenaire. Le taux de ce partenaire sera utilisé automatiquement.','حدد الهواتف والشريك. سيتم استخدام سعر هذا الشريك تلقائيًا.'));
    }catch(e){notice.textContent=tr('Impossible de charger les affectations. Ferme et réessaie.','تعذر تحميل التخصيصات. أغلق وأعد المحاولة.');error.textContent=e.message||'';}
    finally{if(seq===generation){busy=false;draw();}}
  };
  $('#stock-assign-open').onclick=()=>state.openStockAssignment('',state.filter||'all');
}
function wireBulkPrices(){
  const tr=boxMessage,trigger=$('#bulk-price-open');
  trigger.replaceChildren();
  trigger.insertAdjacentHTML('beforeend','<svg aria-hidden="true"><use href="#i-edit"/></svg>');
  trigger.append(document.createTextNode(tr('Modifier les prix en groupe','تعديل الأسعار جماعيًا')));
  const dialog=document.createElement('dialog');dialog.id='bulk-price-dialog';dialog.className='modal bulk-price-modal';dialog.setAttribute('aria-labelledby','bulk-price-title');
  const words={
    title:tr('Modifier les prix en groupe','تعديل الأسعار جماعيًا'),close:tr('Fermer','إغلاق'),field:tr('Prix à modifier','السعر المراد تعديله'),currency:tr('Devise','العملة'),purchase:tr('Prix d’achat','سعر الشراء'),sale:tr('Prix de vente prévu','سعر البيع المتوقع'),
    amount:tr('Nouveau prix unitaire','السعر الجديد للهاتف'),search:tr('Rechercher un modèle ou IMEI','البحث عن الطراز أو IMEI'),model:tr('Modèle','الطراز'),capacity:tr('Capacité','السعة'),condition:tr('État','الحالة'),
    filters:tr('Filtres détaillés','فلاتر تفصيلية'),selectAll:tr('Tout sélectionner (résultats)','تحديد كل النتائج'),clear:tr('Désélectionner','إلغاء التحديد'),more:tr('Afficher plus','عرض المزيد'),reason:tr('Motif (facultatif)','السبب (اختياري)'),old:tr('Ancien total','المجموع السابق'),new:tr('Nouveau total','المجموع الجديد'),cancel:tr('Annuler','إلغاء'),save:tr('Appliquer les prix','تطبيق الأسعار')
  };
  dialog.innerHTML=`<div class="modal-head"><h2 id="bulk-price-title">${esc(words.title)}</h2><button type="button" class="icon-btn" data-close="bulk-price-dialog" aria-label="${esc(words.close)}"><svg aria-hidden="true"><use href="#i-close"/></svg></button></div><form id="bp-form" class="modal-body" novalidate><p id="bp-scope" class="bp-scope"></p><div class="bp-fields"><label class="form-field"><span>${esc(words.field)}</span><select id="bp-field"><option value="listPrice">${esc(words.sale)}</option><option value="purchasePrice">${esc(words.purchase)}</option></select></label><label class="form-field"><span>${esc(words.currency)}</span><select id="bp-currency"></select></label></div><p id="bp-hint" class="bp-hint"></p><label class="form-field"><span id="bp-price-label">${esc(words.amount)}</span><input id="bp-amount" type="text" inputmode="decimal" autocomplete="off" maxlength="16" placeholder="0,00" aria-describedby="bp-amount-error"><span id="bp-amount-error" class="bp-error" role="alert"></span></label><label class="form-field"><span>${esc(words.search)}</span><input id="bp-search" type="search" autocomplete="off"></label><details class="bp-filters"><summary>${esc(words.filters)}</summary><div class="bp-fields bp-filter-grid"><label class="form-field"><span>${esc(words.model)}</span><select id="bp-model"></select></label><label class="form-field"><span>${esc(words.capacity)}</span><select id="bp-capacity"></select></label><label class="form-field"><span>${esc(words.condition)}</span><select id="bp-condition"></select></label></div></details><div class="bp-selection-bar"><p id="bp-count" aria-live="polite"></p><div class="bp-selection-actions"><button id="bp-select-all" type="button" class="btn btn-outline">${esc(words.selectAll)}</button><button id="bp-clear" type="button" class="btn btn-outline">${esc(words.clear)}</button></div><p id="bp-selection-error" class="bp-error" role="alert"></p></div><div id="bp-list" class="bp-list"></div><button id="bp-more" type="button" class="btn btn-outline" hidden>${esc(words.more)}</button><label class="form-field bp-reason"><span>${esc(words.reason)}</span><input id="bp-reason" maxlength="160" autocomplete="off"></label><div class="bp-totals"><div><span>${esc(words.old)}</span><strong id="bp-old-total">—</strong></div><div><span>${esc(words.new)}</span><strong id="bp-new-total">—</strong></div></div><p id="bp-preview" role="status"></p><p id="bp-error" role="alert" class="bp-error"></p><div class="modal-footer"><button type="button" class="btn btn-outline" data-close="bulk-price-dialog">${esc(words.cancel)}</button><button id="bp-save" type="submit" class="btn btn-dark" disabled>${esc(words.save)}</button></div></form>`;
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s),field=q('#bp-field'),currency=q('#bp-currency'),amount=q('#bp-amount'),search=q('#bp-search'),model=q('#bp-model'),capacity=q('#bp-capacity'),condition=q('#bp-condition'),list=q('#bp-list'),reason=q('#bp-reason'),save=q('#bp-save'),error=q('#bp-error'),amountError=q('#bp-amount-error'),selectionError=q('#bp-selection-error');
  const selected=new Set();let scope='',records=[],filtered=[],limit=80,saving=false;
  function messageError(code){
    return ({'bulk-price-access':tr('Modification réservée aux administrateurs.','التعديل مخصص للمسؤولين.'),'bulk-price-field':tr('Type de prix ou devise inconnue.','نوع السعر أو العملة غير معروف.'),'bulk-price-amount':tr('Saisis un montant positif ou zéro, avec au maximum deux décimales.','أدخل مبلغًا موجبًا أو صفرًا، وبحد أقصى منزلتين عشريتين.'),'bulk-price-currency':tr('Les appareils sélectionnés n’ont pas la même devise.','الأجهزة المحددة ليست بنفس العملة.'),'bulk-price-selection':tr('Sélectionne de 1 à 150 téléphones.','حدد من 1 إلى 150 هاتفًا.'),'bulk-price-changed':tr('Un téléphone a changé ou a été vendu depuis la sélection. Ferme puis rouvre la modification pour actualiser. Aucun prix n’a été modifié.','تم تعديل هاتف أو بيعه بعد التحديد. أغلق العملية وافتحها مجددًا. لم يتم تعديل أي سعر.')})[code]||code;
  }
  function options(node,values,label){
    const old=node.value;node.replaceChildren();
    if(label){const all=document.createElement('option');all.value='';all.textContent=label;node.append(all);}
    for(const val of values){const o=document.createElement('option');o.value=val;o.textContent=val;node.append(o);}
    if([...node.options].some(o=>o.value===old))node.value=old;
  }
  function eligible(){return records.filter(p=>bulkPriceCurrency(p,field.value)===currency.value);}
  function refreshCurrencies(){
    const units=[...new Set(records.map(p=>bulkPriceCurrency(p,field.value)))].sort();
    options(currency,units.length?units:[scope==='DZ'?'DZD':'CAD']);
    const preferred=scope==='DZ'?'DZD':'CAD';if(units.includes(preferred))currency.value=preferred;
    refreshChoices();
  }
  function refreshChoices(){
    const candidates=eligible(),all=tr('Tous','الكل');
    for(const [select,key] of [[model,'model'],[capacity,'capacity'],[condition,'condition']])options(select,[...new Set(candidates.map(p=>p[key]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b))),all);
    q('#bp-price-label').textContent=words.amount+' ('+currency.value+')';
    q('#bp-hint').textContent=field.value==='purchasePrice'?tr('Le prix d’achat modifie le coût de revient. Les factures et les ventes enregistrées ne sont pas modifiées.','سعر الشراء يغير تكلفة الهاتف. لا يتم تعديل الفواتير أو المبيعات المسجلة.'):tr('Seul le prix de vente prévu est modifié, jamais le prix d’une vente effectuée.','يتم تعديل سعر البيع المتوقع فقط، وليس سعر البيع المنجز.');
  }
  function requestData(){
    return {field:field.value,currency:currency.value,scope,amount:amount.value,reason:reason.value.trim()||tr('Mise à jour groupée des prix','تحديث الأسعار جماعيًا'),snapshots:records.filter(p=>selected.has(p.id)).map(p=>bulkPriceSnapshot(p,field.value))};
  }
  function preview(){
    const chosen=records.filter(p=>selected.has(p.id)),shown=filtered.filter(p=>selected.has(p.id)).length,hidden=chosen.length-shown;
    q('#bp-count').textContent=chosen.length+' '+tr('sélectionné(s)','محدد')+' / '+filtered.length+' '+tr('résultat(s)','نتيجة')+(hidden?' · '+hidden+' '+tr('hors filtre','خارج الفلتر'):'');
    q('#bp-select-all').disabled=saving||!filtered.length||filtered.every(p=>selected.has(p.id));
    q('#bp-clear').disabled=saving||!chosen.length;
    const oldTotal=chosen.reduce((n,p)=>n+Math.round(Number(p[field.value]||0)*100),0)/100;
    q('#bp-old-total').textContent=chosen.length?money(oldTotal,currency.value):'—';
    let value;try{value=bulkPriceAmount(amount.value);}catch{}
    q('#bp-new-total').textContent=chosen.length&&value!==undefined?money(Math.round(value*100)*chosen.length/100,currency.value):'—';
    const changes=value===undefined?0:chosen.filter(p=>Number(p[field.value]||0)!==value).length;
    q('#bp-preview').textContent=chosen.length&&value!==undefined?(changes===0?tr('Tous ces téléphones ont déjà ce prix.','كل الهواتف لديها السعر نفسه.'):changes+' '+tr('téléphone(s) seront modifiés.','هاتف سيتم تعديله.')):'';
    save.disabled=saving||!changes||value===undefined||!chosen.length||chosen.length>BULK_PRICE_LIMIT;
  }
  function renderList(reset=true){
    const scroll=reset?0:list.scrollTop;if(reset)limit=80;
    const query=search.value.trim().toLocaleLowerCase();
    filtered=eligible().filter(p=>(!model.value||p.model===model.value)&&(!capacity.value||p.capacity===capacity.value)&&(!condition.value||p.condition===condition.value)&&(!query||[p.brand,p.model,p.capacity,p.imei,p.imei2,p.color,p.supplier].some(v=>String(v||'').toLocaleLowerCase().includes(query))));
    list.replaceChildren();
    for(const p of filtered.slice(0,limit)){
      const row=document.createElement('label');row.className='bp-row';
      const check=document.createElement('input');check.type='checkbox';check.checked=selected.has(p.id);check.disabled=saving;check.setAttribute('aria-label',phoneLabel(p)+' · '+p.imei);
      const info=document.createElement('div');info.className='bp-row-info';const name=document.createElement('strong'),detail=document.createElement('small'),meta=document.createElement('small');name.textContent=phoneLabel(p);detail.textContent=p.imei;detail.dir='ltr';meta.textContent=[p.color,p.condition,countryLabel(p)].filter(Boolean).join(' · ');info.append(name,detail,meta);
      const price=document.createElement('strong');price.className='bp-row-price';price.textContent=money(p[field.value],currency.value);
      row.append(check,info,price);list.append(row);
      check.onchange=()=>{
        selectionError.textContent='';
        if(check.checked){if(selected.size>=BULK_PRICE_LIMIT){check.checked=false;selectionError.textContent=tr('Maximum 150 téléphones par modification.','الحد 150 هاتفًا لكل عملية تعديل.');}else selected.add(p.id);}
        else selected.delete(p.id);preview();
      };
    }
    if(!filtered.length){const empty=document.createElement('p');empty.className='bp-empty';empty.textContent=tr('Aucun téléphone en stock ou réservé ne correspond aux filtres.','لا يوجد هاتف في المخزون أو محجوز يطابق الفلاتر.');list.append(empty);}
    list.scrollTop=scroll;q('#bp-more').hidden=filtered.length<=limit;q('#bp-more').textContent=words.more+' ('+Math.min(limit,filtered.length)+' / '+filtered.length+')';preview();
  }
  function invalidateSelection(){selected.clear();amount.value='';error.textContent=amountError.textContent=selectionError.textContent='';amount.removeAttribute('aria-invalid');model.value=capacity.value=condition.value='';}
  field.onchange=()=>{invalidateSelection();refreshCurrencies();renderList();};
  currency.onchange=()=>{invalidateSelection();refreshChoices();renderList();};
  for(const node of [model,capacity,condition])node.onchange=()=>{error.textContent=selectionError.textContent='';renderList();};
  search.oninput=()=>{error.textContent=selectionError.textContent='';renderList();};
  amount.oninput=()=>{amount.removeAttribute('aria-invalid');error.textContent=amountError.textContent='';preview();};
  amount.onblur=()=>{if(amount.value.trim())try{bulkPriceAmount(amount.value);}catch(e){amount.setAttribute('aria-invalid','true');amountError.textContent=messageError(e.message);}};
  q('#bp-select-all').onclick=()=>{
    const union=new Set([...selected,...filtered.map(p=>p.id)]);
    if(union.size>BULK_PRICE_LIMIT){selectionError.textContent=tr('Plus de 150 téléphones : affine les filtres ou sélectionne les appareils par groupes de 150.','أكثر من 150 هاتفًا: ضيق الفلاتر أو حدد الأجهزة في مجموعات من 150.');return;}
    for(const id of union)selected.add(id);selectionError.textContent='';renderList(false);
  };
  q('#bp-clear').onclick=()=>{selected.clear();selectionError.textContent='';renderList(false);};
  q('#bp-more').onclick=()=>{limit+=80;renderList(false);};
  function setSaving(value){saving=value;state.bulkPriceSaving=value;for(const control of dialog.querySelectorAll('button,input,select'))control.disabled=value;save.textContent=value?tr('Enregistrement…','جارٍ الحفظ…'):words.save;preview();}
  q('#bp-form').onsubmit=async event=>{
    event.preventDefault();if(saving)return;
    let request,plan;
    try{request=requestData();plan=planBulkPrices(records,request,access);if(!plan.changes.length)return;}
    catch(e){error.textContent=messageError(e.message);return;}
    if(!confirm(tr('Appliquer ','تطبيق ')+money(plan.amount,plan.currency)+' · '+plan.changes.length+' '+tr('téléphone(s) — ','هاتف — ')+(plan.field==='purchasePrice'?words.purchase:words.sale)+' ?'))return;
    error.textContent='';setSaving(true);let committed=false;
    try{
      const result=await commitBulkPrices(request);committed=true;
      await reload();setSaving(false);dialogClose('bulk-price-dialog');
      showToast(result.count+' '+tr('prix modifié(s) avec succès.','سعر تم تعديله بنجاح.'));
    }catch(e){if(committed){setSaving(false);dialogClose('bulk-price-dialog');showToast(tr('Prix enregistrés. Actualise le stock pour voir les changements.','تم حفظ الأسعار. حدث المخزون لرؤية التغييرات.'),true);}else error.textContent=messageError(e.message);}
    finally{setSaving(false);}
  };
  dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  trigger.onclick=()=>{
    if(access?.role!=='admin'||saving||!['','CA','DZ'].includes(state.countryFilter||''))return;
    scope=state.countryFilter||'';records=state.phones.filter(p=>bulkPriceEligible(p,scope));
    selected.clear();field.value='listPrice';amount.value=reason.value='';search.value=state.query||'';model.value=capacity.value=condition.value='';error.textContent=amountError.textContent=selectionError.textContent='';amount.removeAttribute('aria-invalid');
    q('#bp-scope').textContent=(scope==='CA'?tr('Stock Canada','مخزون كندا'):scope==='DZ'?tr('Stock Algérie','مخزون الجزائر'):tr('Tous les stocks','كل المخزون'))+' · '+tr('Appareils en stock ou réservés uniquement','الأجهزة المتوفرة أو المحجوزة فقط');
    refreshCurrencies();renderList();dialogOpen('bulk-price-dialog');
  };
}
function eventSummary(value,event) {
  if(event?.bulkPriceBatchId){const field=Object.hasOwn(event.correctionFields||{},'purchasePrice')?'purchasePrice':'listPrice',change=event.correctionFields?.[field];if(change)return (field==='purchasePrice'?boxMessage('Prix d’achat','سعر الشراء'):boxMessage('Prix de vente prévu','سعر البيع المتوقع'))+' : '+money(change.before,event.priceCurrency)+' → '+money(change.after,event.priceCurrency)+(event.correctionReason?' · '+event.correctionReason:'');}

  if(event?.shipmentPhase==='fee_corrected')return boxMessage('Correction frais expédition : ','تصحيح تكاليف الشحن: ')+shipmentFeeLabel({shipmentCostCAD:event.previousShipmentCostCAD,shipmentCostDZD:event.previousShipmentCostDZD})+' → '+shipmentFeeLabel(event)+(event.reason?' · '+event.reason:'');
  if(event?.shipmentPhase==='sent')return boxMessage('Expédition vers l’Algérie : ','شحنة إلى الجزائر: ')+(event.carrier||'—')+' · '+shipmentFeeLabel(event);
  if (language === 'ar' && value.startsWith('Vendu ')) return 'تم البيع بمبلغ ' + value.slice(6);
  return t(value);
}
function renderHistory() {
  const titles={purchase_checklist:boxMessage('Liste avant achat','قائمة قبل الشراء'),purchase_check:boxMessage('Vérification avant achat','التحقق قبل الشراء'),delivery_check:boxMessage('Anomalie de livraison','مشكلة التسليم'),cash:boxMessage('Mouvement de caisse','حركة الصندوق'),cash_close:boxMessage('Clôture de caisse','إغلاق الصندوق'),supplier:boxMessage('Fournisseur','المورد'),entree:t('Entrée en stock'),vente:t('Vente enregistrée'),reservation:'Téléphone réservé',retour:t('Retour en stock'),modification:t('Fiche modifiée'),suppression:'Fiche supprimée'};
  const query=state.eventQuery.toLocaleLowerCase('fr').trim();
  const events=state.events.filter(e=>(state.eventFilter==='all'||e.type===state.eventFilter)&&(!query||[e.brand,e.model,e.imei,e.summary].some(v=>String(v||'').toLocaleLowerCase('fr').includes(query))));
  $('#history-list').innerHTML=events.length ? events.map(e=>`<div class="history-entry"><span class="event-icon ${esc(e.type)}"><svg><use href="#i-${e.type==='vente'?'check':e.type==='suppression'?'trash':e.type==='modification'?'edit':e.type==='entree'?'plus':'history'}"/></svg></span><div class="history-info"><strong>${esc(t(titles[e.type] || e.type))} — ${esc(`${e.brand} ${e.model}`)}</strong><small>IMEI ${esc(e.imei)}${e.summary?' · '+esc(eventSummary(e.summary,e)):''}</small></div><span class="event-at">${esc(dateText(e.at))}</span></div>`).join('') : emptyHTML(t('Aucun mouvement'),t('Les entrées, réservations et ventes apparaîtront ici.'));
}
const pageNames={"clients":["Clients & paiements","العملاء والمدفوعات"],"partnerships":["Partenaires & capital","الشركاء ورأس المال"],"purchasecheck":["Vérification avant achat","التحقق قبل الشراء"],"checks":["Vérification IMEI","التحقق من IMEI"],"suppliers":["Fournisseurs","الموردون"],"cash":["Caisse & dépenses","الصندوق والمصاريف"],"home":["Accueil","الرئيسية"],"inventory":["Tous les téléphones","جميع الهواتف"],"canada":["Stock Canada","مخزون كندا"],"algerie":["Stock Algérie","مخزون الجزائر"],"transit":["En transit","قيد الشحن"],"invoices":["Achats & factures","المشتريات والفواتير"],"shipments":["Vérification avant remise au transporteur","التحقق قبل التسليم للناقل"],"receipts":["Réception des téléphones","استلام الهواتف"],"shipmenthistory":["Suivi des expéditions","متابعة الشحنات"],"classify":["Stock à localiser","تحديد المخزون"],"sales":["Ventes & bénéfices","المبيعات والأرباح"],"finance":["Transferts d’argent","تحويل الأموال"],"team":["Magasins & invitations","المتاجر والدعوات"],"history":["Historique","السجل"],"settings":["Réglages","الإعدادات"],"operations":["Opérations","العمليات"],"menu":["Menu","القائمة"]};
const inventoryPages={inventory:'',canada:'CA',algerie:'DZ',transit:'transit'};
const shipmentPages={shipments:'send',receipts:'receive',shipmenthistory:'history',classify:'classify'};
function pageName(id){const pair=pageNames[id];return pair?boxMessage(pair[0],pair[1]):id;}
function setView(name,historyMode='push') {
  if(rapidOutstanding()&&$('#scan-dialog').open&&name!==state.view){scanStatus(boxMessage('Attends la fin des enregistrements.','انتظر انتهاء الحفظ.'),true);return;}
  if(!Object.hasOwn(pageNames,name)||['partnerships','clients'].includes(name)&&(access?.role!=='admin'||Object.hasOwn(access,'permissions')))name='home';
  const old=state.view;
  state.view=name;
  if(Object.hasOwn(inventoryPages,name)){
    $('#inventory-host-'+name).append($('#inventory-module'));
    if(old!==name){
      resetStockFilters(true);
      $('#stock-filter-details').open=false;
    }
    $('#inventory-page-title').textContent=pageName(name);
    $('#inventory-page-description').textContent=name==='canada'?boxMessage('Appareils physiquement au Canada.','الأجهزة الموجودة في كندا.'):name==='algerie'?boxMessage('Appareils physiquement en Algérie.','الأجهزة الموجودة في الجزائر.'):name==='transit'?boxMessage('Appareils en attente de réception.','الأجهزة في انتظار الاستلام.'):boxMessage('Retrouvez chaque téléphone et son statut.','اعثر على كل هاتف وحالته.');
    $('#stock-country-field').hidden=name!=='inventory';
    $('#inventory-add').hidden=name==='transit'||(name==='canada'&&workCountry()!=='CA')||(name==='algerie'&&workCountry()!=='DZ');
    renderInventory();
  }
  $$('.view').forEach(node=>node.hidden=node.id!=='view-'+name);
  $$('[data-nav]').forEach(node=>{
    const active=node.dataset.nav===name||(node.closest('.bottom-nav')&&((node.dataset.nav==='inventory'&&Object.hasOwn(inventoryPages,name))||(node.dataset.nav==='operations'&&['purchasecheck','invoices','checks',...Object.keys(shipmentPages)].includes(name))||(node.dataset.nav==='menu'&&['sales','finance','cash','partnerships','clients','team','history','settings'].includes(name))));
    node.classList.toggle('active',active);if(active)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');
  });
  $('#breadcrumb').innerHTML='Stock IMEI <span> / </span> '+esc(pageName(name));
  if(historyMode!=='none'&&!location.hash.startsWith('#invitation=')){
    const hash='#page='+name;
    if(location.hash!==hash)history[historyMode==='replace'?'replaceState':'pushState'](null,'',hash);
  }
  if(Object.hasOwn(shipmentPages,name))state.showShipmentPage?.(name,shipmentPages[name],old!==name);
  if(name==='finance')state.showFinancePage?.(old!==name);
  if(name==='partnerships') {
    if(!state.partnershipPage)state.partnershipPage=createPartnershipPage($('#partnerships-host'),{load:loadPartnerships,save:async(action,data)=>{const result=await savePartnership(action,data);try{await reload();}catch{showToast(boxMessage('Opération enregistrée. Actualise pour recalculer les taux.','تم حفظ العملية. حدّث لإعادة حساب الأسعار.'));}return result;},storeName:access.name||'',shopId:access.shop});
    void state.partnershipPage.refresh();
  }
  if(name==='clients'){
    if(!state.clientsPage)state.clientsPage=mountCustomers($('#clients-host'),{getData:()=>({records:state.clientRecords,phones:state.phones,error:state.clientError||(!state.clientFull?Error('client-loading'):null),workCountry:workCountry()}),save:async(action,data)=>{state.clientsSaving=true;try{return await (['payGroup','refundGroup','resumeGroup','stopGroup'].includes(action)?commitGlobalPayment(({payGroup:'pay',refundGroup:'refund',resumeGroup:'resume',stopGroup:'stop'})[action],data):action==='orders'?commitCustomerOrders(data):commitCustomerAction(action,data));}finally{state.clientsSaving=false;}},refresh:async()=>{state.clientsSaving=true;try{await reload();}finally{state.clientsSaving=false;}},openPhone:id=>{const p=state.phones.find(x=>x.id===id);if(p)openDetail(p);}});
    state.clientsPage.render();
    if(!state.clientFull&&!state.clientsSaving){void reload().catch(e=>{state.clientError=e;state.clientsPage?.render();});}
  }
  if(name==='cash')renderCash();
  if(name==='suppliers')renderSuppliers();
  if(name==='checks')renderDeviceChecks();
  if(name==='settings')renderImeiSettings();
  if(name==='purchasecheck')renderPurchaseVerification();
  window.scrollTo({top:0,behavior:'instant'});
  state.scheduleRevisionRefresh?.();
}
function formValue(id) { return $(`#form-${id}`).value.trim(); }
function clearFormError() { $('#form-error').hidden=true; }

async function identifyByImei(value) {
  const imei = normalizeImei(value);
  const ticket = ++state.lookupSeq;
  const status = $('#tac-lookup-status');
  if (!isValidImei(imei) || !$('#phone-dialog').open) { status.hidden = true; return; }
  status.hidden = false;
  status.textContent = t('Identification du téléphone… La première recherche télécharge la base TAC.');
  try {
    const device = await lookupDeviceByImei(imei);
    if (ticket !== state.lookupSeq || !$('#phone-dialog').open || normalizeImei(formValue('imei')) !== imei) return;
    if (!device) {
      status.textContent = t('Aucune correspondance trouvée. Renseigne la marque et le modèle manuellement.');
      return;
    }
    if (!formValue('brand')) $('#form-brand').value = device.brand;
    if (!formValue('model')) $('#form-model').value = device.model;
    status.textContent = t('Suggestion : ') + device.brand + ' ' + device.model + ' (TAC ' + device.tac + t('). Vérifie le modèle sur la boîte avant d’enregistrer.');
  } catch {
    if (ticket !== state.lookupSeq || !$('#phone-dialog').open) return;
    status.textContent = t('Recherche automatique indisponible. Vérifie Internet ou saisis les informations manuellement.');
  }
}


const phoneSectionIds={identity:'phone-section-identity',pricing:'phone-section-pricing',location:'phone-section-location',costs:'phone-section-costs',notes:'phone-section-notes',correction:'form-correction-section'};
function jumpPhoneSection(section){
  const target=$('#'+phoneSectionIds[section]);if(!target||target.hidden)return;
  const more=target.closest('#phone-editor-more');if(more)more.open=true;
  target.scrollIntoView({block:'start',behavior:'instant'});
}
function setupPhoneEditor(phone,section='identity'){
  $('#phone-editor-caption').hidden=!phone;
  $('#phone-editor-caption').textContent=phone?phoneLabel(phone)+' · '+countryLabel(phone):'';
  $('#phone-editor-more').open=false;
  $('#phone-editor-scroll').scrollTop=0;
  // Jump after showModal lays out the scrollable form, without opening the keyboard.
  if(section!=='identity')requestAnimationFrame(()=>{if($('#phone-dialog').open)jumpPhoneSection(section);});

}
function openCreate(imei='', imei2='') {
  if(!requireWorkCountry())return;
  editReturnFinance='';state.editReturnDetail='';state.editingId=null; state.photo=''; state.lookupSeq++;
  $('#tac-lookup-status').hidden=true;
  $('#phone-form').reset();setupNewPartnerField();setupCorrection(null);$('#form-id').value='';$('#form-route').disabled=true;$('#form-route').value=workCountry()==='DZ'?'DZ_DZ':'CA_CA';updateRoute();
  $('#phone-dialog-title').textContent=t('Ajouter un téléphone');$('#phone-submit').textContent=t('Enregistrer le téléphone');
  $('#form-imei').readOnly=false;
  $('#form-imei').value=imei;$('#form-imei2').value=imei2;
  $('#photo-preview').hidden=true;$('#photo-label').textContent=t('Ajouter une photo du téléphone');
  clearFormError(); dialogOpen('phone-dialog');setupPhoneEditor(null);
  if (imei) void identifyByImei(imei);
  else setTimeout(()=>$('#form-imei').focus(),50);
}
function openEdit(phone,returnFinance='',detailSection='') {
  if(!editablePhone(phone)){showToast(boxMessage('Permission de correction requise.','صلاحية التصحيح مطلوبة.'),true);return;}
  editReturnFinance=returnFinance;state.editReturnDetail=detailSection?phone.id:'';state.editingId=phone.id;state.photo=phone.photo||'';state.lookupSeq++;
  $('#tac-lookup-status').hidden=true;
  $('#phone-form').reset();setupNewPartnerField(phone);setupCorrection(phone);
  for(const [id,key] of Object.entries({imei:'imei',imei2:'imei2',brand:'brand',model:'model',capacity:'capacity',color:'color',condition:'condition',serial:'serial',cost:'purchasePrice',price:'listPrice',supplier:'supplier',location:'location',notes:'notes'})) $(`#form-${id}`).value=phone[key]??'';
  $('#form-route').value=phone.route || 'CA_CA';
  $('#form-route').disabled=true;
  $('#form-rate').value=phone.rate ?? '';
  $('#form-transfer').value=phone.transferPct ?? '';
  $('#form-shipping').value=phone.shipping ?? '';
  for(const [key,id] of Object.entries(costFieldIds)){const v=legacyFeeAmount(phone[key]);$('#'+id).value=v===null?'':String(v);}
  updateRoute();
  $('#form-id').value=phone.id;
  $('#phone-dialog-title').textContent=t('Modifier la fiche');$('#phone-submit').textContent=t('Enregistrer les modifications');
  // IMEI can be corrected on edit, with global duplicate validation.
  $('#form-imei').readOnly=false;
  $('#photo-preview').hidden=!state.photo;
  if (state.photo) $('#photo-preview').src=state.photo;
  $('#photo-label').textContent=state.photo?t('Modifier la photo'):t('Ajouter une photo du téléphone');
  clearFormError();dialogOpen('phone-dialog');setupPhoneEditor(phone,detailSection||'identity');
}
function phoneEditNeedsReason(previous,draft,correction){
  if(!previous)return false;
  // Ordinary descriptive and price edits remain audited. Require explicit justification
  // when changing a financial settlement, correcting location, or altering historical fees.
  return !!correction?.changed||previous.status==='sold'||!!previous.remittanceId||!!previous.remittanceBatchId||
    Object.keys(costFieldIds).some(key=>Number(previous[key]||0)!==Number(draft[key]||0));
}
async function saveForm(event) {
  event.preventDefault();if(state.phoneSaving)return;
  const previous=state.phones.find(p=>p.id===state.editingId);
  if(state.editingId&&(!previous||!editablePhone(previous))){showToast(boxMessage('Fiche indisponible ou accès refusé.','البطاقة غير متاحة أو الوصول مرفوض.'),true);return;}
  let correction;try{correction=previous?currentCorrection(previous):null;}catch(e){showToast(correctionError(e),true);return;}
  const enteredReason=$('#form-correction-reason').value.trim();
  const route=correction?.route||previous?.route||(workCountry()==='DZ'?'DZ_DZ':'CA_CA');
  let costs;try{costs=editableCostFields(previous,costInputValues(),route);}catch(e){$('#form-error').hidden=false;$('#form-error').textContent=boxMessage('Montants invalides : saisis un montant positif ou 0 pour chaque frais modifiable.','مبالغ غير صالحة: أدخل مبلغًا موجبًا أو صفرًا لكل تكلفة قابلة للتعديل.');jumpPhoneSection('costs');return;}
  const draft={route,rate:correction?.changed?(route==='CA_DZ'?0:1):previous?.rate??(route==='CA_DZ'?0:1),...costs,imei:normalizeImei(formValue('imei')),imei2:normalizeImei(formValue('imei2')),brand:formValue('brand'),model:formValue('model'),capacity:formValue('capacity'),color:formValue('color'),condition:formValue('condition'),serial:formValue('serial'),purchasePrice:Number(formValue('cost')||0),listPrice:Number(formValue('price')||0),supplier:formValue('supplier'),location:formValue('location'),notes:formValue('notes'),photo:state.photo};
  const error=validatePhoneDraft(draft,state.phones,state.editingId);
  if(error){$('#form-error').hidden=false;$('#form-error').textContent=error;if(draft.imei2&&(!isValidImei(draft.imei2)||draft.imei2===draft.imei||state.phones.some(p=>p.id!==state.editingId&&[p.imei,p.imei2].includes(draft.imei2))))$('#phone-editor-more').open=true;$('#form-error').scrollIntoView({block:'nearest'});return;}
  if(phoneEditNeedsReason(previous,draft,correction)&&!enteredReason){$('#form-error').hidden=false;$('#form-error').textContent=boxMessage('Indique le motif de cette correction.','أدخل سبب هذا التصحيح.');jumpPhoneSection('correction');$('#form-correction-reason').focus();return;}
  const reason=enteredReason||boxMessage('Modification standard, sans commentaire saisi','تعديل عادي دون تعليق مدخل');
  const old=previous;
  const now=new Date().toISOString();
  const country=correction?.changed?correction.country:old?physicalCountry(old):workCountry();
  if(!old&&(!requireWorkCountry()||(country==='DZ'?draft.route!=='DZ_DZ':draft.route==='DZ_DZ'))){showToast(boxMessage('Le trajet doit correspondre au pays de travail pour un nouvel appareil.','يجب أن يتوافق المسار مع بلد العمل للهاتف الجديد.'),true);return;}
  if(old&&correction?.changed&&((country==='CA'&&draft.route==='DZ_DZ')||(country==='DZ'&&draft.route==='CA_CA')||(old.shipmentId&&draft.route!==old.route))){showToast(boxMessage('Utilise la rubrique expéditions pour changer de pays.','استخدم قسم الشحن لتغيير البلد.'),true);return;}
  const phone={...(old||{}),...draft,physicalCountry:correction?.changed?country:old?.physicalCountry||(old?.status==='transit'?'CA':country),id:old?.id||uuid(),status:old?.status||'stock',createdAt:old?.createdAt||now,updatedAt:now};
  const feeChanged=!!old?.shipmentId&&['shipmentCostCAD','shipmentCostDZD'].some(key=>Number(old[key]||0)!==Number(phone[key]||0));
  const changes={};if(old)for(const key of ['imei','imei2','brand','model','capacity','color','condition','serial','purchasePrice','listPrice','supplier','location','notes','route','physicalCountry','rate','transferPct','shipping','priorCostCAD','priorCostDZD','priorCostDZDRate','shipmentCostCAD','shipmentCostDZD','shipmentCurrency'])if((old[key]??null)!==(phone[key]??null))changes[key]={before:old[key]??null,after:phone[key]??null};
  const evt={id:uuid(),phoneId:phone.id,type:old?'modification':'entree',at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary:old?boxMessage('Correction de la fiche : ','تصحيح البطاقة: ')+reason:'Ajout au stock',...(old?{correctionReason:reason,correctionFields:changes,actorUid:access.uid,actorEmail:access.email||''}:{}) ,...(feeChanged?{shipmentId:old.shipmentId,shipmentPhase:'fee_corrected',shipmentCostCAD:phone.shipmentCostCAD||0,shipmentCostDZD:phone.shipmentCostDZD||0,shipmentCurrency:phone.shipmentCurrency,previousShipmentCostCAD:Number(old.shipmentCostCAD||0),previousShipmentCostDZD:Number(old.shipmentCostDZD||0),reason}: {})};
  const button=$('#phone-submit');button.disabled=true;state.phoneSaving=true;
  try{if(old){await reload();const fresh=state.phones.find(p=>p.id===old.id);if(!fresh||editSnapshot(fresh)!==state.editSnapshot)throw Error(boxMessage('La fiche a changé ailleurs. Ferme-la et rouvre-la avant de corriger.','تم تغيير البطاقة من مكان آخر. أغلقها وافتحها قبل التصحيح.'));const newError=validatePhoneDraft(draft,state.phones,old.id);if(newError)throw Error(newError);}await commitChange(phone,evt,false,{newPartnerId:!old&&fullManager()&&!$('#form-partner').disabled?$('#form-partner').value:''});const detailBack=state.editReturnDetail;state.editReturnDetail='';const back=editReturnFinance;editReturnFinance='';$('#phone-dialog').close();try{await reload();if(old?.shipmentId&&['shipmenthistory','receipts'].includes(state.view))await state.showShipmentPage?.(state.view,shipmentPages[state.view],false);if(back)showFinancialDetail(back);else if(detailBack){const saved=state.phones.find(p=>p.id===detailBack);if(saved){openDetail(saved);detailFeedback(boxMessage('Modifications enregistrées.','تم حفظ التعديلات.'));}}showToast(old?t('Téléphone modifié.'):t('Téléphone ajouté au stock.'));}catch{showToast(boxMessage('Modifications enregistrées. Actualise la page pour voir les nouveaux totaux.','تم حفظ التعديلات. حدّث الصفحة لرؤية الإجماليات الجديدة.'));}}
  catch(e){$('#form-error').hidden=false;$('#form-error').textContent=e?.name==='ConstraintError'?t('Cet IMEI est déjà enregistré.'):`${t("Erreur de sauvegarde : ")}${e.message}`;}
  finally{state.phoneSaving=false;button.disabled=false;}
}
function phoneDetailPermissions(phone){
  const admin=access?.role==='admin',locked=!!(phone.remittanceId||phone.remittanceBatchId),available=['stock','reserve'].includes(phone.status);
  return {edit:editablePhone(phone),price:admin&&bulkPriceEligible(phone),reserve:admin&&!locked&&!phone.customerOrderId&&phone.status==='stock',return:admin&&!locked&&!phone.customerOrderId&&['reserve','sold'].includes(phone.status),
    sell:admin&&!locked&&!phone.customerOrderId&&available&&physicalCountry(phone)===workCountry()&&physicalCountry(phone)===(phone.route?.endsWith('_DZ')?'DZ':'CA'),
    delete:admin&&!locked&&!phone.customerOrderId&&!phone.shipmentId&&phone.status!=='transit'};
}
function detailButton(action,label,kind='btn-outline',icon=''){
  return '<button type="button" class="btn '+kind+'" data-detail-action="'+esc(action)+'">'+(icon?'<svg aria-hidden="true"><use href="#'+esc(icon)+'"/></svg>':'')+esc(label)+'</button>';
}
function detailCells(fields){
  return '<dl class="fiche-data-grid">'+fields.map(([label,value,dir])=>'<div><dt>'+esc(label)+'</dt><dd'+(dir?' dir="ltr"':'')+'>'+esc(value===null||value===undefined||value===''?'—':value)+'</dd></div>').join('')+'</dl>';
}
function detailSection(title,body,edit='',permissions={},collapsed=false,open=false){
  const tr=boxMessage,editButton=edit&&permissions.edit?detailButton('edit-'+edit,tr('Modifier','تعديل'),'btn-outline fiche-inline-edit','i-edit'):'';
  if(collapsed)return '<details class="fiche-section fiche-expand"'+(open?' open':'')+'><summary><span>'+esc(title)+'</span><svg aria-hidden="true"><use href="#i-chevron"/></svg></summary><div class="fiche-expanded">'+(editButton?'<div class="fiche-section-tools">'+editButton+'</div>':'')+body+'</div></details>';
  return '<section class="fiche-section"><div class="fiche-section-head"><h3>'+esc(title)+'</h3>'+editButton+'</div>'+body+'</section>';
}
function detailFeedback(message,error=false){
  const node=$('#detail-feedback');node.textContent=message||'';node.hidden=!message;node.classList.toggle('error',error);
}
function openDetail(phone) {
  detailFeedback('');
  const tr=boxMessage,permissions=phoneDetailPermissions(phone),values=trade(phone),sold=phone.status==='sold',locked=!!(phone.remittanceId||phone.remittanceBatchId);
  state.detailId=phone.id;
  $('#detail-title').textContent=tr('Fiche du téléphone','بطاقة الهاتف');
  const condition=phone.condition?stockConditionText(phone.condition):'';
  const subtitle=[phone.capacity,phone.color,condition].filter(Boolean).join(' · ');
  const price=(label,value,kind='')=>'<div class="fiche-price '+kind+'"><small>'+esc(label)+'</small><strong dir="ltr">'+esc(value)+'</strong></div>';
  const actual=sold&&phone.salePrice!==null&&phone.salePrice!==undefined?money(phone.salePrice,values.sell):tr('Non renseigné','غير محدد');
  const copyButton=imei=>'<button type="button" class="btn btn-outline" data-copy-imei="'+esc(imei)+'">'+esc(tr('Copier','نسخ'))+'</button>';
  const hero='<section class="fiche-hero simple-fiche-hero"><div class="fiche-hero-device">'+phoneAvatar(phone)+'<div class="fiche-device-name"><h3>'+esc(stockModel(phone)||tr('Téléphone','هاتف'))+'</h3>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'<div class="fiche-status-row"><span class="status-badge '+esc(phone.status)+'">'+esc(statusText(phone.status))+'</span><span class="fiche-country">'+esc(countryLabel(phone))+'</span></div></div></div><div class="simple-imei"><div><small>IMEI</small><strong dir="ltr">'+esc(phone.imei||'—')+'</strong></div>'+(phone.imei?copyButton(phone.imei):'')+'</div><div class="fiche-price-grid">'+price(tr('Prix d’achat','سعر الشراء'),stockPrice(phone.purchasePrice,values.buy))+price(sold?tr('Vendu à','بيع بسعر'):tr('Vente prévue','البيع المتوقع'),sold?actual:stockPrice(phone.status==='reserve'&&phone.customerOrderId?phone.customerTotalCents/100:phone.listPrice,values.sell),'fiche-price-sale')+'</div></section>';
  const imeiActions=(index)=>detailButton('label'+index,tr('Code-barres / QR','الباركود / QR'),'btn-outline','i-package')+detailButton('verify'+index,tr('Vérifier IMEI','تحقق من IMEI'),'btn-outline','i-check');
  const identity=detailSection(tr('IMEI et numéro de série','IMEI والرقم التسلسلي'),
    (phone.imei?'<div class="simple-imei-tools">'+imeiActions(1)+'</div>':'')+
    (phone.imei2?'<div class="fiche-imei"><small>IMEI 2</small><strong dir="ltr">'+esc(phone.imei2)+'</strong><div class="fiche-imei-actions">'+copyButton(phone.imei2)+imeiActions(2)+'</div></div>':'')+
    detailCells([[tr('Numéro de série','الرقم التسلسلي'),phone.serial,true]]));
  const location=detailSection(tr('Stock et localisation','المخزون والموقع'),detailCells([[tr('Trajet','المسار'),routes[phone.route||'CA_CA'][0]],[tr('Emplacement','الموقع'),phone.location],[tr('Fournisseur','المورد'),phone.supplier],[tr('Ajouté le','تاريخ الإضافة'),dateText(phone.createdAt)],...(phone.invoiceRef?[[tr('Facture','الفاتورة'),phone.invoiceRef]]:[])]));
  const charges=detailCells([
    ...(phone.shipmentId?[[tr('Transporteur','الناقل'),phone.carrier],[tr('Transport par téléphone','تكلفة النقل للهاتف'),shipmentFeeLabel(phone),true],[tr('Expédié le','تاريخ الشحن'),dateText(phone.shippedAt)],[tr('Reçu le','تاريخ الاستلام'),dateText(phone.arrivedAt)],...(phone.receiptCheckMode==='manual_selection'?[[tr('Mode de réception','طريقة الاستلام'),tr('Manuelle (sans scan)','يدوي (دون مسح)')]]:[]),[tr('Contrôlé par','تم التحقق بواسطة'),phone.receiptCheckedEmail],[tr('Observation de réception','ملاحظات الاستلام'),phone.receiptIssue||phone.receiptNote]]:[]),
    [tr('Prix d’achat','سعر الشراء'),money(phone.purchasePrice,values.buy),true],[tr('Autres frais','تكاليف أخرى'),money(phone.shipping,values.sell),true],
    [tr('Frais antérieurs CAD','تكاليف سابقة CAD'),money(phone.priorCostCAD,'CAD'),true],[tr('Frais antérieurs DZD','تكاليف سابقة DZD'),money(phone.priorCostDZD,'DZD'),true],
    ...(phone.route==='CA_DZ'?[[tr('Taux réel du transfert','سعر التحويل الفعلي'),phone.remittanceId?Number(phone.remittanceRate||0).toFixed(2)+' DZD / CAD':tr('En attente','في الانتظار'),true],[tr('Montant net reçu','المبلغ الصافي المستلم'),phone.remittanceId?money(phone.receivedCAD,'CAD'):'—',true]]:[[tr('Commission de transfert','عمولة التحويل'),money(values.transfer,values.sell),true]]),
    [tr('Coût de revient','التكلفة الإجمالية'),costLabel(phone)],
    ...(sold?[[tr('Prix initialement prévu','سعر البيع المتوقع سابقًا'),stockPrice(phone.listPrice,values.sell),true],[tr('Marge','الربح'),saleMargin(phone).profit===null?marginReason(saleMargin(phone).reason):money(saleMargin(phone).profit,saleMargin(phone).currency)],...(projectionLine(phone)?[[tr('Marge estimée','الربح التقديري'),projectionLine(phone)]]:[]),[tr('Vendu le','تاريخ البيع'),dateText(phone.soldAt)],[tr('Client / référence','العميل / المرجع'),phone.saleCustomer]]:[])
  ]);
  const timeline=state.events.filter(e=>e.phoneId===phone.id).slice(0,5);
  const history=timeline.length?'<ol class="fiche-timeline">'+timeline.map(e=>'<li><small>'+esc(dateText(e.at))+'</small><span>'+esc(eventSummary(e.summary||e.type,e))+'</span></li>').join('')+'</ol>':'<p class="fiche-note">'+esc(tr('Aucun mouvement enregistré.','لا توجد حركات مسجلة.'))+'</p>';
  const extraActions=[];
  if(permissions.reserve)extraActions.push(detailButton('reserve',tr('Réserver','حجز'),'btn-outline'));
  if(permissions.return)extraActions.push(detailButton('return',sold?tr('Annuler la vente','إلغاء البيع'):tr('Remettre en stock','إعادة للمخزون'),'btn-outline'));
  if(permissions.edit&&!permissions.price)extraActions.push(detailButton('edit-pricing',tr('Modifier les prix','تعديل الأسعار'),'btn-outline'));
  if(permissions.delete)extraActions.push(detailButton('delete',tr('Supprimer le téléphone','حذف الهاتف'),'btn-danger','i-trash'));
  const extra=identity+location+detailSection(tr('Transport, frais et bénéfice','النقل والتكاليف والأرباح'),charges)+
    detailSection(tr('Notes et historique','الملاحظات والسجل'),'<p class="fiche-notes">'+esc(phone.notes||tr('Aucune note.','لا توجد ملاحظات.'))+'</p><h4>'+esc(tr('Derniers mouvements','آخر الحركات'))+'</h4>'+history)+
    (extraActions.length?detailSection(tr('Autres actions','إجراءات أخرى'),'<div class="simple-extra-actions">'+extraActions.join('')+'</div>'):'');
  const customerPayment=phonePayment(phone),customerName=stockCustomerName(phone),partnerName=stockPartnerName(phone);
  const clientBlock=detailSection(tr('Partenaire et règlement client','الشريك وتسوية العميل'),detailCells([
    [tr('Partenaire / magasin associé','الشريك / المتجر المرتبط'),fullManager()?stockPartnerDisplay(phone):'—'],
    ...(fullManager()?[[tr('Taux de valorisation','سعر التقييم'),stockRateLabel(phone)]]:[]),
    [tr('Client','العميل'),customerName||'—'],[tr('Statut du paiement','حالة الدفع'),paymentLabel(phone)],
    ...(customerPayment.known&&!customerPayment.invalid?[[tr('Prix convenu','السعر المتفق عليه'),money(customerPayment.total,values.sell),true],[tr('Payé','المدفوع'),money(customerPayment.paid,values.sell),true],[tr('Reste à recevoir','المتبقي'),money(customerPayment.due,values.sell),true]]:[])
  ])+(fullManager()?'<div class="finance-detail-links">'+detailButton('assign-partner',partnerName&&sold?tr('Voir l’affectation verrouillée','عرض التخصيص المقفل'):partnerName?tr('Modifier l’affectation','تعديل التخصيص'):tr('Affecter à un partenaire','تخصيص لشريك'),'btn-outline')+'</div>':''));
  $('#detail-content').innerHTML=hero+clientBlock+'<details id="fiche-more" class="fiche-section fiche-expand simple-fiche-more"><summary><span>'+esc(tr('Plus de détails','معلومات إضافية'))+'</span><svg aria-hidden="true"><use href="#i-chevron"/></svg></summary><div class="fiche-expanded simple-fiche-expanded">'+extra+'</div></details>';
  const footer=[];
  if(permissions.edit)footer.push(detailButton('edit',tr('Modifier','تعديل'),permissions.sell?'btn-outline':'btn-dark','i-edit'));
  if(fullManager()&&phone.status!=='transit'&&(phone.customerOrderId||!locked&&['stock','reserve','sold'].includes(phone.status)))footer.push(detailButton('customer',phone.customerOrderId?tr('Client / paiements','العميل / المدفوعات'):tr('Vendre / réserver au client','بيع / حجز للعميل'),'btn-dark'));
  if(permissions.sell&&!fullManager())footer.push(detailButton('sell',tr('Vendre comptant','بيع نقدي'),'btn-dark'));
  if(permissions.price)footer.push(detailButton('price',tr('Prix à afficher','سعر العرض'),'btn-outline'));
  if(phone.status==='transit')footer.push('<p class="fiche-note">'+esc(tr('Confirme la réception dans Réceptions.','أكد الاستلام في قسم الاستلام.'))+'</p>');
  if(sold&&locked)footer.push('<p class="fiche-note">'+esc(tr('Vente liée à un transfert — annulation verrouillée.','البيع مرتبط بتحويل — الإلغاء مقفل.'))+'</p>');
  $('#detail-actions').innerHTML=footer.join('');
  $('#detail-actions').hidden=!footer.length;
  dialogOpen('detail-dialog');
  $('#detail-content').scrollTop=0;
}
async function updateStatus(phone,newStatus,type,summary,extra={}) {
  const now=new Date().toISOString();const updated={...phone,...extra,status:newStatus,updatedAt:now};
  const evt={id:uuid(),phoneId:phone.id,type,at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary};
  await commitChange(updated,evt);if($('#detail-dialog').open)$('#detail-dialog').close();try{await reload();showToast(eventSummary(summary));}catch{showToast(boxMessage('Opération enregistrée. Actualise le stock pour voir le résultat.','تم تسجيل العملية. حدّث المخزون لرؤية النتيجة.'));}
}
async function detailAction(action) {
  const phone=state.phones.find(p=>p.id===state.detailId);if(!phone||state.detailBusy)return;
  const permissions=phoneDetailPermissions(phone);let busy=false;
  try{
    if(action==='edit'||action.startsWith('edit-')){
      const section=action==='edit'?'identity':action.slice(5);if(!permissions.edit||!Object.hasOwn(phoneSectionIds,section))throw Error(boxMessage('Permission de correction requise.','صلاحية التصحيح مطلوبة.'));
      dialogClose('detail-dialog');openEdit(phone,'',section);return;
    }
    if(/^(label|verify)[12]$/.test(action)){
      const imei=action.endsWith('2')?phone.imei2:phone.imei;if(!imei)return;
      if(action.startsWith('label'))openLabel(imei,phoneLabel(phone));
      else{dialogClose('detail-dialog');setView('checks');$('#check-imei').value=imei;$('#check-imei').dispatchEvent(new Event('input'));}
      return;
    }
    if(action==='assign-partner'&&fullManager()){dialogClose('detail-dialog');state.openStockAssignment?.(phone.id);return;}
    if(action==='customer'&&fullManager()){customerPagePhone(phone.id);return;}
    if(!Object.hasOwn(permissions,action)||!permissions[action])return;
    if(action==='price'){openQuickPrice(phone);return;}
    if(action!=='sell'){busy=true;state.detailBusy=true;for(const b of $$('#detail-dialog [data-detail-action]'))b.disabled=true;}
    if(phone.status==='transit')return;
    if(phone.shipmentId&&action==='delete')throw Error(boxMessage('Une fiche expédiée ne peut pas être supprimée sans rompre l’historique.','لا يمكن حذف بطاقة مشحونة مع الحفاظ على السجل.'));
    if((phone.remittanceId||phone.remittanceBatchId)&&['return','delete'].includes(action)){showToast(boxMessage('Transfert enregistré : fiche verrouillée pour préserver les comptes.','تم تسجيل التحويل: البطاقة مقفلة لحماية الحسابات.'),true);return;}
    if(action==='reserve'&&fullManager()){state.detailBusy=false;customerPagePhone(phone.id,'reserve');return;}
    if(action==='reserve'){await updateStatus(phone,'reserve','reservation','Téléphone réservé');}
    if(action==='return'){
      if(phone.status==='sold'){await cancelRecordedSale(phone);return;}
      await updateStatus(phone,'stock','retour','Remis en stock',{salePrice:null,saleCustomer:'',sellerUid:null,soldAt:null});
    }
    if(action==='sell'&&fullManager()){customerPagePhone(phone.id);return;}
    if(action==='sell'){
      $('#actual-label').textContent=t("Prix de vente réel") + ' ('+trade(phone).sell+')';state.saleId=phone.id;$('#sale-form').reset();$('#sale-phone-label').textContent=`${phoneLabel(phone)} · IMEI ${phone.imei}`;$('#sale-price').value=phone.listPrice||'';$('#sale-error').hidden=true;dialogClose('detail-dialog');dialogOpen('sale-dialog');
    }
    if(action==='delete'){
      if(!window.confirm(language==='ar' ? `حذف بطاقة ${phone.brand} ${phone.model} (IMEI ${phone.imei}) نهائيًا؟ ستُسجّل العملية في السجل.` : `Supprimer définitivement la fiche ${phone.brand} ${phone.model} (IMEI ${phone.imei}) ? Cette suppression restera inscrite dans l’historique.`))return;
      const now=new Date().toISOString();await commitChange(phone,{id:uuid(),phoneId:phone.id,type:'suppression',at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary:'Fiche supprimée'},true);
      $('#detail-dialog').close();await reload();showToast(t('Fiche supprimée.'));
    }
  } catch(error){const message=error?.message||t('Une erreur est survenue.');if($('#detail-dialog').open)detailFeedback(message,true);else showToast(message,true);}finally{if(busy){state.detailBusy=false;for(const b of $$('#detail-dialog [data-detail-action]'))b.disabled=false;}}
}
function quickPriceError(message){
  const node=$('#quick-price-error');node.textContent=message||'';node.hidden=!message;
}
function openQuickPrice(phone){
  if(!phoneDetailPermissions(phone).price||state.quickPriceSaving)return;
  const tr=boxMessage,field='listPrice',currency=bulkPriceCurrency(phone,field),snapshot=bulkPriceSnapshot(phone,field);
  state.quickPrice={id:phone.id,field,currency,scope:physicalCountry(phone),snapshot,blocked:false};
  $('#quick-price-phone').textContent=phoneLabel(phone);
  $('#quick-price-label').textContent=tr('Prix de vente prévu','سعر البيع المتوقع');
  $('#quick-price-currency').textContent=currency;
  const input=$('#quick-price-amount');input.value=Number.isFinite(snapshot.value)?String(snapshot.value):'';input.disabled=false;
  $('#quick-price-save').disabled=false;quickPriceError('');
  dialogOpen('quick-price-dialog');
  input.focus();input.select();
}
async function saveQuickPrice(event){
  event.preventDefault();
  const request=state.quickPrice;if(!request||request.blocked||state.quickPriceSaving)return;
  const input=$('#quick-price-amount'),button=$('#quick-price-save'),tr=boxMessage;
  let amount;try{amount=bulkPriceAmount(input.value);}catch{quickPriceError(tr('Entre un montant valide (positif ou zéro).','أدخل مبلغًا صالحًا (موجب أو صفر).'));input.focus();return;}
  if(amount===request.snapshot.value){dialogClose('quick-price-dialog');return;}
  const phone=state.phones.find(p=>p.id===request.id);
  if(!phone||!phoneDetailPermissions(phone).price){quickPriceError(tr('Ce téléphone ne peut plus être modifié.','لم يعد بالإمكان تعديل هذا الهاتف.'));return;}
  state.quickPriceSaving=true;input.disabled=true;button.disabled=true;quickPriceError('');
  try{
    await commitBulkPrices({field:request.field,currency:request.currency,scope:request.scope,amount,snapshots:[request.snapshot],reason:tr('Modification du prix affiché','تعديل سعر العرض')});
    state.quickPrice=null;$('#quick-price-dialog').close();
    try{await reload();const saved=state.phones.find(p=>p.id===request.id);if(saved){openDetail(saved);detailFeedback(tr('Prix à afficher enregistré.','تم حفظ سعر العرض.'));}else if($('#detail-dialog').open)$('#detail-dialog').close();}
    catch{if($('#detail-dialog').open)$('#detail-dialog').close();showToast(tr('Prix enregistré. Actualise le stock pour voir le nouveau prix.','تم حفظ السعر. حدّث المخزون لرؤية السعر الجديد.'));}
  }catch(e){
    const changed=['bulk-price-changed','bulk-price-currency'].includes(e.message);
    if(changed){
      request.blocked=true;
      quickPriceError(tr('La fiche a changé. Ferme cette fenêtre et ouvre de nouveau le prix.','تغيرت البطاقة. أغلق هذه النافذة وافتح السعر مرة أخرى.'));
      try{await reload();const fresh=state.phones.find(p=>p.id===request.id);if(fresh)openDetail(fresh);else if($('#detail-dialog').open)$('#detail-dialog').close();}catch{}
    }else quickPriceError(e.message==='bulk-price-access'?tr('Modification réservée aux administrateurs.','التعديل مخصص للمسؤولين.'):e.message||tr('Enregistrement impossible. Réessaie.','تعذر الحفظ. حاول مرة أخرى.'));
  }finally{state.quickPriceSaving=false;input.disabled=!!request.blocked;button.disabled=!!request.blocked;}
}
async function saveSale(event) {
  event.preventDefault();if(state.saleSaving)return;
  const phone=state.phones.find(p=>p.id===state.saleId);if(!phone)return;
  if(fullManager()){dialogClose('sale-dialog');customerPagePhone(phone.id);return;}
  if(phone.customerOrderId||!requireWorkCountry()||!['stock','reserve'].includes(phone.status)||physicalCountry(phone)!==workCountry()||physicalCountry(phone)!==(phone.route?.endsWith('_DZ')?'DZ':'CA')){showToast(boxMessage('Téléphone non disponible dans le pays de vente.','الهاتف غير متاح في بلد البيع.'),true);return;}
  const price=Number($('#sale-price').value);
  if(!Number.isFinite(price)||price<=0){$('#sale-error').textContent=t('Indique un prix de vente valide.');$('#sale-error').hidden=false;return;}
  const button=$('#sale-form button[type="submit"]');button.disabled=true;state.saleSaving=true;
  try{
    await updateStatus(phone,'sold','vente',`Vendu ${money(price,trade(phone).sell)}`,{salePrice:price,sellerUid:null,saleCustomer:'',cashPaymentConfirmed:true,soldAt:new Date().toISOString()});
    state.saleId=null;$('#sale-dialog').close();
  }catch(error){$('#sale-error').textContent=error.message;$('#sale-error').hidden=false;}
  finally{state.saleSaving=false;button.disabled=false;}
}
async function processPhoto(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {showToast(t('Choisis une image.'),true);return;}
  if (file.size>15*1024*1024) {showToast(t('Image trop volumineuse (max 15 Mo).'),true);return;}
  try {
    const uri=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file)});
    const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error(t('Impossible de lire cette image.')));img.src=uri;});
    const scale=Math.min(1,650/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);
    state.photo=canvas.toDataURL('image/jpeg',.75);
    $('#photo-preview').src=state.photo;$('#photo-preview').hidden=false;$('#photo-label').textContent=t('Photo ajoutée — toucher pour remplacer');
  }catch(e){showToast(t('Impossible de traiter la photo.'),true);}
}
function download(text,mime,filename) {
  const blob=new Blob([text],{type:mime});const href=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=href;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(href),5000);
}
async function exportJSON() {
  try{
    if(!fullManager())throw Error(boxMessage('Sauvegarde complète réservée à un administrateur complet.','النسخ الاحتياطي الكامل للمسؤول الكامل فقط.'));
    const payload=await completeStoreBackup();
    download(JSON.stringify(payload,null,2),'application/json','stock-phone-sauvegarde-complete-'+new Date().toISOString().slice(0,10)+'.json');
    showToast(boxMessage('Sauvegarde complète créée. Elle contient des données clients privées : conserve-la en lieu sûr.','تم إنشاء نسخة احتياطية كاملة تحتوي بيانات خاصة؛ احفظها بأمان.'));
  }catch(e){showToast(boxMessage('Sauvegarde impossible : ','تعذر النسخ الاحتياطي: ')+e.message,true);}
}
function exportCSV() {
  const header=['IMEI','IMEI 2',t('Marque'),t('Modèle'),t('Capacité'),t('Couleur'),t('État'),t('Statut'),t('Trajet'),t('Devise achat'),t('Devise vente'),t('Taux DZD/CAD'),t('Commission %'),t('Envoi (devise vente)'),t('Coût de revient'),t('Marge réalisée'),t('Prix achat'),t('Prix affiché'),t('Prix vendu'),t('Série'),t('Fournisseur'),t('Emplacement'),t('Notes'),t('Date ajout'),t('Date vente'),'Devise coût / marge','Montant net reçu CAD','ID transfert','Date transfert','Pays actuel','ID expédition','Transporteur',t('Transport CAD'),t('Transport DZD'),t('Devise transport'),t('Transport DZD non converti'),t('Date expédition'),t('Date réception')];
  const rows=state.phones.map(p=>[p.imei,p.imei2,p.brand,p.model,p.capacity,p.color,p.condition,statusText(p.status),routes[p.route || 'CA_CA'][0],trade(p).buy,trade(p).sell,p.route==='CA_DZ'?(p.remittanceRate||''):'',p.transferPct||0,p.shipping||0,trade(p).cost.toFixed(2),p.status==='sold'&&saleMargin(p).profit!==null?saleMargin(p).profit.toFixed(2):'',p.purchasePrice,p.listPrice,p.salePrice,p.serial,p.supplier,p.location,p.notes,p.createdAt,p.soldAt,trade(p).costCurrency,p.receivedCAD??'',p.remittanceId||'',p.remittanceAt||'',physicalCountry(p),p.shipmentId||'',p.carrier||'',p.shipmentCostCAD??'',p.shipmentCostDZD??'',p.shipmentCurrency||(p.shipmentId?'CAD':''),trade(p).pendingShipmentDZD||'',p.shippedAt||'',p.arrivedAt||'']);
  if(fullManager()){header.push('Partenaire','Client','Statut paiement','Montant payé','Reste connu');for(let i=0;i<rows.length;i++){const p=state.phones[i],pm=phonePayment(p);rows[i].push(stockPartnerName(p),stockCustomerName(p),paymentLabel(p),pm.known?pm.paid:'',pm.tracked&&!pm.invalid?pm.due:'');}}
  const safe=cell=>typeof cell==='string'&&/^[\s\uFEFF]*[=+\-@]/.test(cell)?"'"+cell:cell;
  download('\ufeff'+csvEncode([header,...rows].map(r=>r.map(safe))),'text/csv;charset=utf-8',`inventaire-imei-${new Date().toISOString().slice(0,10)}.csv`);showToast(t('Inventaire CSV exporté.'));
}
async function importJSON(file) {
  if(!file)return;
  try {
    if(file.size>75*1024*1024)throw Error(t('Le fichier est trop volumineux.'));
    const raw=JSON.parse(await file.text());
    if(raw?.schemaVersion===2)throw Error(boxMessage('La sauvegarde complète nécessite une restauration contrôlée du registre financier ; aucun import partiel autorisé.','النسخة الكاملة تتطلب استعادة مالية مراقبة؛ لا يسمح بالاستيراد الجزئي.'));
    if(raw?.schemaVersion!==1||!Array.isArray(raw.phones)||!Array.isArray(raw.events))throw Error(t('Format de sauvegarde non reconnu.'));
    const imeis=new Set(),ids=new Set(),eventIds=new Set();
    for(const p of raw.phones) {
      if(!p||typeof p!=='object'||!p.id||!isValidImei(p.imei)||!['stock','reserve','sold','transit'].includes(p.status)||typeof p.brand!=='string'||typeof p.model!=='string')throw Error(t('La sauvegarde contient un téléphone invalide.'));
      if(tradeError(p))throw Error(tradeError(p));
      if(ids.has(p.id))throw Error(t('Identifiants dupliqués dans la sauvegarde.'));ids.add(p.id);
      for(const value of [p.imei,p.imei2].filter(Boolean)) {if(!isValidImei(value)||imeis.has(value))throw Error(t('IMEI invalide ou dupliqué dans la sauvegarde.'));imeis.add(value);}
      if(p.photo && (typeof p.photo !=='string'||!/^data:image\/(jpeg|jpg|png|webp);base64,/.test(p.photo)))throw Error(t('Photo invalide.'));
    }
    for(const e of raw.events){if(!e||typeof e!=='object'||!e.id||typeof e.at!=='string'||eventIds.has(e.id))throw Error(t('Historique invalide.'));eventIds.add(e.id);}
    if(!window.confirm(language==='ar' ? `استعادة ${raw.phones.length} هاتف و${raw.events.length} حركة؟ سيتم استبدال بيانات المخزون الحالي.` : `Restaurer ${raw.phones.length} téléphones et ${raw.events.length} mouvements ? Toutes les données du stock ouvert seront remplacées.`))return;
    await restoreData(raw.phones,raw.events);await reload();setView('inventory');showToast(t('Sauvegarde restaurée avec succès.'));
  }catch(error){showToast(`${t("Importation impossible : ")}${(error.message==='client-restore-locked'?boxMessage('La restauration du stock est verrouillée pour préserver les comptes clients.','استعادة المخزون مقفلة لحماية حسابات العملاء.'):error.message)}`,true);}
  finally{$('#restore-file-input').value='';}
}

function scanStatus(text, error=false) { const msg=$('#scan-message');msg.textContent=text;msg.style.color=error?'#c85f52':'#78919a'; }
let scannerLibPromise;
function tryScript(url,timeout=6000) {
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=url;
    let settled=false,timer;
    const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;if(ok)resolve();else{script.remove();reject(new Error(t('Chargement impossible')));}};
    script.onload=()=>finish(true);script.onerror=()=>finish(false);
    timer=setTimeout(()=>finish(false),timeout);document.head.appendChild(script);
  });
}
async function loadScannerLib() {
  if(globalThis.Html5Qrcode)return;
  if(!scannerLibPromise)scannerLibPromise=(async()=>{
    const urls=['https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js','https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'];
    for(const url of urls){try{await tryScript(url);if(globalThis.Html5Qrcode)return;}catch{ /* Try second source. */ }}
    throw Error(t('Le module de scan n’est pas accessible. Vérifie ta connexion Internet.'));
  })();
  try{await scannerLibPromise;}catch(e){scannerLibPromise=null;throw e;}
}

let boxDecoderPromise,boxScanTimer=null,boxScanGeneration=0,nativeScanStream=null,scannerStartup=null;
async function loadBoxDecoder(){
  if(globalThis.ZXing?.MultiFormatReader)return globalThis.ZXing;
  if(!boxDecoderPromise)boxDecoderPromise=(async()=>{
    for(const url of ['https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js','https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js']){
      try{await tryScript(url);if(globalThis.ZXing?.MultiFormatReader)return globalThis.ZXing;}catch{}
    }
    throw Error('Enhanced barcode decoder unavailable');
  })();
  try{return await boxDecoderPromise;}catch(e){boxDecoderPromise=null;throw e;}
}
function boxCanvas(source,region,maxSize=1600,rotation=0){
  const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;
  if(!w||!h)return null;
  const [x,y,rw,rh]=region;
  const sw=Math.max(1,Math.round(w*rw)),sh=Math.max(1,Math.round(h*rh)),scale=Math.min(1,maxSize/Math.max(sw,sh));
  const dw=Math.max(1,Math.round(sw*scale)),dh=Math.max(1,Math.round(sh*scale));
  const canvas=document.createElement('canvas');canvas.width=rotation?dh:dw;canvas.height=rotation?dw:dh;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return null;
  if(rotation){ctx.translate(dh,0);ctx.rotate(Math.PI/2);}
  ctx.drawImage(source,Math.round(w*x),Math.round(h*y),sw,sh,0,0,dw,dh);
  return canvas;
}
function boxGray(canvas,contrast=false){
  const rgba=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height).data;
  const gray=new Uint8ClampedArray(canvas.width*canvas.height),hist=new Uint32Array(256);
  for(let i=0,j=0;i<rgba.length;i+=4,j++){const n=(rgba[i]*77+rgba[i+1]*150+rgba[i+2]*29)>>8;gray[j]=n;hist[n]++;}
  if(contrast){const limit=Math.floor(gray.length*.02);let lo=0,hi=255,total=0;while(lo<255&&(total+=hist[lo])<limit)lo++;total=0;while(hi>0&&(total+=hist[hi])<limit)hi--;if(hi-lo>=20)for(let i=0;i<gray.length;i++)gray[i]=Math.max(0,Math.min(255,Math.round((gray[i]-lo)*255/(hi-lo))));}
  return gray;
}
function decodeBoxCanvas(Z,canvas,harder=false,{skipCode128=false}={}){
  if(!canvas||canvas.width<40||canvas.height<20)return [];
  const hints=new Map();if(Z){hints.set(Z.DecodeHintType.TRY_HARDER,true);
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.CODE_128,Z.BarcodeFormat.CODE_39,Z.BarcodeFormat.ITF,Z.BarcodeFormat.QR_CODE,Z.BarcodeFormat.DATA_MATRIX,Z.BarcodeFormat.PDF_417].filter(v=>v!==undefined));}
  const found=new Set();
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return [];
  // Multi-angle scan on the camera pixels before ZXing's more costly image pass.
  if(!skipCode128){
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    for(const raw of readCode128Image(rgba,canvas.width,canvas.height,{maxMs:harder?160:45,maxResults:harder?2:1,accept:raw=>extractImeis(raw).length>0}))for(const n of extractImeis(raw))found.add(n);
  }
  if(found.size>=2||(!harder&&found.size)||!Z)return [...found];
  for(const contrast of harder?[false,true]:[false]){
    const gray=boxGray(canvas,contrast);
    const source=new Z.RGBLuminanceSource(gray,canvas.width,canvas.height);
    for(const lum of [source,source.invert()]){
      try{const reader=new Z.MultiFormatReader();const result=reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(lum)),hints);for(const n of extractImeis(result.getText()))found.add(n);}catch{}
      if(found.size>=2||(!harder&&found.size))return [...found];
    }
  }
  return [...found];
}
function stopBoxAssist(){boxScanGeneration++;if(boxScanTimer!==null){clearInterval(boxScanTimer);boxScanTimer=null;}}
function sampleBarcodeFrame(video,canvas,turn){
  const w=video.videoWidth,h=video.videoHeight;if(!w||!h)return [];
  // Preserve up to 1080p camera detail; decode the real frame, not the small UI preview.
  const scale=Math.min(1,1920/Math.max(w,h));
  const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return [];
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(video,0,0,width,height);
  const rgba=ctx.getImageData(0,0,width,height).data;
  const raw=readCode128Image(rgba,width,height,{...boxScanPlan(turn),maxMs:40,maxResults:1,accept:value=>extractImeis(value).length>0});
  return [...new Set(raw.flatMap(extractImeis))];
}
function startBoxAssist(){
  stopBoxAssist();const generation=boxScanGeneration;
  let Z=globalThis.ZXing||null;void loadBoxDecoder().then(lib=>{Z=lib;}).catch(()=>{});
  let turn=0,heavyTurn=0,lastHeavy=0,lastVideoTime=-1;
  const frame=document.createElement('canvas');
  boxScanTimer=setInterval(()=>{
    if(generation!==boxScanGeneration||state.scanLocked||!state.scanning||document.hidden||rapidSession?.busy||rapidSession?.saving||rapidSession?.loading||rapidSession?.confirmed)return;
    const video=$('#scanner-viewport video');if(!video||video.readyState<2||video.currentTime===lastVideoTime)return;
    lastVideoTime=video.currentTime;
    try{
      const found=sampleBarcodeFrame(video,frame,turn++);
      if(found.length){void onCodeFound(found.join('\n'));return;}
      const now=Date.now();
      // The full-frame HTML scanner handles other formats. This independent
      // fallback also covers the native-camera case on browsers without it.
      if(Z&&now-lastHeavy>1200){
        lastHeavy=now;
        const rotation=heavyTurn++%2===0?0:90;
        const ids=decodeBoxCanvas(Z,boxCanvas(video,[0,0,1,1],1280,rotation),false,{skipCode128:true});
        if(ids.length)void onCodeFound(ids.join('\n'));
      }
    }catch{}
  },220);
}
async function decodeBoxPhoto(file,alive){
  const url=URL.createObjectURL(file);
  // Do not snapshot a null decoder before the script resolves; use it as soon
  // as it arrives, with a bounded wait on the first photo.
  let Z=globalThis.ZXing||null;
  const ready=loadBoxDecoder().then(lib=>{Z=lib;}).catch(()=>{});
  try{
    const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});
    const regions=[[0,0,1,1],[.05,.45,.9,.53],[.1,.55,.8,.35],[.08,.12,.84,.76],[0,.45,.56,.55],[.44,.45,.56,.55],[.03,.02,.94,.52],[0,.62,.65,.35],[.35,.62,.65,.35]];
    const found=new Set();
    for(const [i,region] of regions.entries()){
      if(!alive())return [];
      const canvas=boxCanvas(image,region,2400);
      for(const n of decodeBoxCanvas(Z,canvas,true))found.add(n);
      if(found.size>=2)return [...found];
      // A full-frame rotated ZXing pass once the module becomes available.
      if(i===0){
        if(!Z)await Promise.race([ready,new Promise(resolve=>setTimeout(resolve,2500))]);
        if(!alive())return [];
        if(Z){
          for(const n of decodeBoxCanvas(Z,boxCanvas(image,region,2400,90),true,{skipCode128:true}))found.add(n);
          if(found.size>=2)return [...found];
        }
      }
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    return [...found];
  }finally{URL.revokeObjectURL(url);}
}
function showPhotoCandidates(found,origin,ocr=false){
  const target=$('#scan-photo-results');target.replaceChildren();target.hidden=false;
  const text=document.createElement('p');text.textContent=ocr?boxMessage('Chiffres lus sur la photo. Compare-les à l’IMEI imprimé sur la boîte avant de confirmer.','تمت قراءة الأرقام من الصورة. قارنها بالرقم المطبوع قبل التأكيد.'):boxMessage('Plusieurs IMEI lus. Choisis celui indiqué IMEI (et non IMEI2) sur la boîte.','تمت قراءة عدة أرقام IMEI. اختر رقم IMEI وليس IMEI2 على العلبة.');target.append(text);
  for(const imei of found){const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=imei;b.dir='ltr';b.onclick=async()=>{if(!$('#scan-dialog').open)return;if(ocr&&!confirm(boxMessage('Confirmer que ce numéro correspond exactement à la boîte ?','هل تؤكد مطابقة هذا الرقم للعلبة؟')))return;if(rapidEnabled()){target.hidden=true;target.replaceChildren();await processRapid([imei],{force:true});if($('#scan-dialog').open&&!document.hidden)await startScanner();return;}void scanBeep('ok');await stopScanner();dialogClose('scan-dialog');state.scanOrigin=origin;resolveScan(imei);};target.append(b);}
}


let scanDeviceId='',scanCameras=[],cameraControlBusy=false,cameraControlGeneration=0;
function scanTrack(){return $('#scanner-viewport video')?.srcObject?.getVideoTracks?.()[0]||null;}
function cameraCapabilities(track){try{return track?.getCapabilities?.()||{};}catch{return {};}}
function cameraSettings(track){try{return track?.getSettings?.()||{};}catch{return {};}}
function cameraLabelIsClose(label){return /macro|ultra[\s-]*(wide|grand)|ultra[\s-]*large|0[.,]5\s*[x×]/i.test(label||'');}
function closeCamera(devices){return devices.find(d=>cameraLabelIsClose(d.label)&&!/front|avant|selfie/i.test(d.label||''));}
function cameraControlsReset(){cameraControlGeneration++;const panel=$('#scan-camera-controls');if(panel)panel.hidden=true;}
async function applyScanSetting(track,key,value){
  if(!track||track!==scanTrack()||track.readyState==='ended')return false;
  try{
    const base=track.getConstraints?.()||{};
    // Keep previously requested focus/zoom/torch settings.
    const advanced=[...(base.advanced||[]).map(v=>{const copy={...v};delete copy[key];return copy;}).filter(v=>Object.keys(v).length),{[key]:value}];
    await track.applyConstraints({...base,advanced});
    const actual=cameraSettings(track)[key];
    return actual===undefined||actual===value||typeof value==='number'&&Math.abs(actual-value)<.15;
  }catch{return false;}
}
async function configureScanCamera(){
  const generation=++cameraControlGeneration,track=scanTrack(),panel=$('#scan-camera-controls');
  if(!track||!panel||!state.scanning)return;
  const caps=cameraCapabilities(track);
  if(caps.focusMode?.includes?.('continuous'))await applyScanSetting(track,'focusMode','continuous');
  if(generation===cameraControlGeneration&&caps.exposureMode?.includes?.('continuous'))await applyScanSetting(track,'exposureMode','continuous');
  if(generation!==cameraControlGeneration||track!==scanTrack()||!state.scanning)return;
  const select=$('#scan-camera-select'),zoom=$('#scan-zoom'),zoomWrap=$('#scan-zoom-wrap'),torch=$('#scan-torch'),macro=$('#scan-macro'),notice=$('#scan-camera-hint');
  let devices=[];try{devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId);}catch{}
  if(generation!==cameraControlGeneration||track!==scanTrack()||!state.scanning)return;
  scanCameras=devices;
  select.replaceChildren();
  const auto=document.createElement('option');auto.value='';auto.textContent=boxMessage('Caméra arrière automatique','الكاميرا الخلفية التلقائية');select.append(auto);
  for(const [i,d] of devices.entries()){
    const o=document.createElement('option');o.value=d.deviceId;o.textContent=d.label||boxMessage('Caméra ','كاميرا ')+(i+1);select.append(o);
  }
  select.value=devices.some(d=>d.deviceId===scanDeviceId)?scanDeviceId:'';
  $('#scan-camera-select-wrap').hidden=devices.length<2;
  const close=closeCamera(devices);
  macro.hidden=!close;
  macro.textContent=boxMessage('Objectif rapproché / macro','عدسة قريبة / ماكرو');
  const z=caps.zoom,settings=cameraSettings(track);
  const hasZoom=!!z&&Number.isFinite(z.min)&&Number.isFinite(z.max)&&z.max>z.min;
  zoomWrap.hidden=!hasZoom;
  if(hasZoom){zoom.min=z.min;zoom.max=z.max;zoom.step=Number(z.step)>0?z.step:.1;zoom.value=Number.isFinite(settings.zoom)?settings.zoom:Math.min(z.max,Math.max(z.min,1));$('#scan-zoom-value').textContent=Number(zoom.value).toFixed(1)+'×';}
  torch.hidden=!(caps.torch===true||Array.isArray(caps.torch)&&caps.torch.includes(true));
  torch.setAttribute('aria-pressed',String(settings.torch===true));
  torch.textContent=settings.torch===true?boxMessage('Éteindre la lampe','إطفاء المصباح'):boxMessage('Allumer la lampe','تشغيل المصباح');
  notice.textContent=boxMessage('Éloigne la boîte à 20–30 cm, garde les barres nettes et utilise le zoom si disponible.','أبعد العلبة 20–30 سم وحافظ على وضوح الرمز واستخدم التقريب إذا توفر.');
  panel.hidden=false;
}
async function restartWithCamera(id){
  if(scannerStartup||cameraControlBusy||!$('#scan-dialog').open)return;
  cameraControlBusy=true;
  const old=scanDeviceId;scanDeviceId=id;
  try{await stopScanner();await startScanner();if(!state.scanning&&id&&$('#scan-dialog').open){scanDeviceId=old;await startScanner();}}
  finally{cameraControlBusy=false;}
}
function wireCameraControls(){
  const select=$('#scan-camera-select'),zoom=$('#scan-zoom'),torch=$('#scan-torch');
  $('#scan-camera-label').textContent=boxMessage('Objectif / caméra','العدسة / الكاميرا');
  $('#scan-zoom-label').textContent=boxMessage('Zoom','التقريب');
  select.onchange=()=>void restartWithCamera(select.value);
  $('#scan-macro').onclick=()=>{const d=closeCamera(scanCameras);if(d)void restartWithCamera(d.deviceId);};
  zoom.oninput=()=>{$('#scan-zoom-value').textContent=Number(zoom.value).toFixed(1)+'×';};
  zoom.onchange=async()=>{if(cameraControlBusy)return;const track=scanTrack();cameraControlBusy=true;try{const ok=await applyScanSetting(track,'zoom',Number(zoom.value));if(!ok)$('#scan-camera-hint').textContent=boxMessage('Zoom non accepté par cet objectif. Essaie un autre objectif.','التقريب غير مدعوم بهذه العدسة. جرّب عدسة أخرى.');}finally{cameraControlBusy=false;}};
  torch.onclick=async()=>{if(cameraControlBusy)return;const track=scanTrack(),value=torch.getAttribute('aria-pressed')!=='true';cameraControlBusy=true;try{if(await applyScanSetting(track,'torch',value)){torch.setAttribute('aria-pressed',String(value));torch.textContent=value?boxMessage('Éteindre la lampe','إطفاء المصباح'):boxMessage('Allumer la lampe','تشغيل المصباح');}else $('#scan-camera-hint').textContent=boxMessage('Lampe non disponible sur cet objectif.','المصباح غير متاح بهذه العدسة.');}finally{cameraControlBusy=false;}};
}

function makeScanner() {
  const formats=globalThis.Html5QrcodeSupportedFormats;
  return new globalThis.Html5Qrcode('scanner-viewport', {formatsToSupport:[formats.QR_CODE,formats.DATA_MATRIX,formats.CODE_128,formats.CODE_39,formats.ITF,formats.PDF_417,formats.EAN_13].filter(v=>v!==undefined)},false);
}
async function stopScanner() {
  stopBoxAssist();cameraControlsReset();
  state.scanLocked=true;
  if(nativeScanStream){nativeScanStream.getTracks().forEach(track=>track.stop());nativeScanStream=null;const video=$('#scanner-viewport video[data-native-scan]');if(video){video.srcObject=null;video.remove();}}
  const instance=state.scanner;
  state.scanner=null;state.scanning=false;state.scanningStart=false;
  if(!instance)return;
  try{if(instance.isScanning)await instance.stop();}catch{/* Already stopped */}
  try{instance.clear();}catch{/* Element may have been detached. */}
}

const rapidOrigins=new Set(['purchase-check','shipment-handoff','shipment-receipt']);
let rapidSession=null,scanAudio=null,lastInvalidScanAt=0,rapidNeedsRender=false;
function rapidOutstanding(){return !!rapidSession&&(rapidSession.loading||rapidSession.saving||rapidSession.queue.length>0);}
function rapidEnabled(){return !!rapidSession&&rapidSession.origin===state.scanOrigin&&$('#scan-dialog').open&&$('#scan-fast-mode').checked;}
let audioActivation=null;
function unlockScanAudio(){
  try{
    if(navigator.audioSession){try{navigator.audioSession.type='playback';}catch{}}
    const C=globalThis.AudioContext||globalThis.webkitAudioContext;if(!C)return Promise.resolve(false);
    if(!scanAudio||scanAudio.state==='closed')scanAudio=new C();
    const c=scanAudio;
    // A short silent buffer inside the user gesture unlocks playback on iOS.
    const source=c.createBufferSource();source.buffer=c.createBuffer(1,1,c.sampleRate);source.connect(c.destination);source.start(0);
    audioActivation=Promise.resolve(c.resume()).then(()=>c.state==='running').catch(()=>false);
    return audioActivation;
  }catch{return Promise.resolve(false);}
}
function scanTones(kind){
  return kind==='ok'?[[1800,0,.16]]:kind==='duplicate'?[[900,0,.105],[900,.17,.105]]:[[440,0,.24],[280,.28,.27]];
}
async function scanBeep(kind){
  let played=false;
  try{
    const c=scanAudio;
    if(c){
      if(c.state!=='running'&&audioActivation)await Promise.race([audioActivation,new Promise(r=>setTimeout(r,200))]);
      if(c.state==='running'){
        for(const [hz,offset,duration] of scanTones(kind)){
          const osc=c.createOscillator(),gain=c.createGain(),at=c.currentTime+.012+offset;
          osc.type=kind==='error'?'triangle':'sine';osc.frequency.value=hz;
          gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.55,at+.008);gain.gain.setValueAtTime(.55,at+duration-.035);gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
          osc.connect(gain);gain.connect(c.destination);osc.onended=()=>{osc.disconnect();gain.disconnect();};osc.start(at);osc.stop(at+duration+.02);
        }played=true;
      }
    }
  }catch{}
  try{navigator.vibrate?.(kind==='ok'?70:kind==='duplicate'?[70,60,70]:[180,80,180]);}catch{}
  if(!played&&$('#scan-dialog')?.open){const notice=$('#scan-audio-status');if(notice)notice.textContent=boxMessage('Son indisponible : appuie sur Activer / tester le bip.','الصوت غير متاح: اضغط لتفعيل / اختبار الصوت.');}
  return played;
}
function drawRapidCounts(s){
  $('#scan-fast-count').textContent=boxMessage('Conformes : ','مطابقة: ')+s.ok+' · '+boxMessage('Anomalies : ','مشكلات: ')+s.error+' · '+boxMessage('Doublons : ','مكررة: ')+s.duplicate;
}
function setupRapid(origin){
  rapidSession=rapidOrigins.has(origin)?{origin,ok:0,error:0,duplicate:0,busy:false,lastIds:[],lastAt:0,queue:[],loading:true,saving:false,saved:0,failures:[],pendingAliases:new Set(),scope:null,snapshot:null,batchId:uuid(),confirmed:false}:null;
  const panel=$('#scan-fast-panel');panel.hidden=!rapidSession;
  $('#scan-fast-mode').checked=true;$('#scan-fast-mode').disabled=false;
  $('#scan-fast-label').textContent=boxMessage(manualScanOnly?'Saisie en lot (confirmation finale)':'Scan continu automatique',manualScanOnly?'إدخال جماعي (تأكيد نهائي)':'مسح متواصل تلقائي');
  $('#scan-fast-help').textContent=boxMessage(manualScanOnly?'Saisie locale : confirme le lot à la fin. Décoche le mode lot pour vérifier l’état physique d’un appareil.':'Scan 100 % local. Aucune écriture Firebase avant la confirmation finale.',manualScanOnly?'إدخال محلي: أكد الشحنة في النهاية. ألغِ تحديد الوضع الجماعي للتحقق من الحالة المادية للهاتف.':'مسح محلي بالكامل. لا حفظ في Firebase قبل التأكيد النهائي.');
  $('#scan-test-sound').textContent=boxMessage('Tester le son','اختبار الصوت');
  $('#scan-fast-result').textContent='';$('#scan-fast-result').className='';
  if(rapidSession){drawRapidCounts(rapidSession);updateRapidSync(rapidSession);}
}
function rapidRepeat(s,ids,now){
  const same=ids.some(id=>s.lastIds.includes(id));
  if(same&&now-s.lastAt<1000){s.lastAt=now;return true;}
  if(s.busy)return true;
  s.lastIds=ids;s.lastAt=now;return false;
}
function updateRapidSync(s){
  if(rapidSession!==s)return;
  const sync=$('#scan-sync-status'),confirmBtn=$('#scan-confirm-batch'),handoff=s.origin==='shipment-handoff';
  const checked=handoff?(s.scope?.checked?.()||0):s.ok;
  const expected=s.scope?.expected||0;
  sync.textContent=s.loading?boxMessage('Chargement du stock au début du scan…','تحميل المخزون في بداية المسح…'):s.saving?boxMessage('Confirmation du lot en cours…','جارٍ تأكيد الشحنة…'):s.confirmed?boxMessage('Lot enregistré dans Firebase.','تم حفظ الشحنة في Firebase.'):boxMessage('Contrôlés : ','تم التحقق: ')+checked+' / '+expected+' · '+boxMessage('Restants : ','متبقٍ: ')+Math.max(0,expected-checked)+' · '+boxMessage('Non enregistrés','لم يتم الحفظ');
  sync.className=s.failures.length?'rapid-error':s.confirmed?'rapid-ok':'rapid-pending';
  const errors=$('#scan-sync-errors');errors.replaceChildren();
  for(const job of s.queue.filter(j=>j.kind==='error')){const p=document.createElement('p');p.textContent=job.ids.join(' / ')+' — '+job.message;errors.append(p);}
  for(const failure of s.failures){const p=document.createElement('p');p.textContent=failure.message;errors.append(p);}
  confirmBtn.textContent=handoff?boxMessage('Terminer le scan','إنهاء المسح'):boxMessage('Confirmer et enregistrer','تأكيد وحفظ');
  confirmBtn.disabled=s.loading||s.saving||s.confirmed||(!handoff&&!s.queue.length);
  $('#scan-fast-mode').disabled=s.loading||s.saving||s.queue.length>0;
}
function rapidDisplay(s,r,kind){
  const result=$('#scan-fast-result');result.className='rapid-'+kind;result.textContent=r.message+(r.detail?' · '+r.detail:'');
  drawRapidCounts(s);updateRapidSync(s);void scanBeep(kind);
}
function rapidAliasPending(s,ids){return ids.some(id=>s.pendingAliases.has(id));}
async function processRapid(ids,{force=false}={}){
  const s=rapidSession;if(!rapidEnabled()||!s||s.busy||s.loading||s.saving||s.confirmed||!s.snapshot)return;
  ids=[...new Set(ids.filter(isValidImei))];if(!ids.length)return;
  if(!force&&rapidRepeat(s,ids,Date.now()))return;
  if(force){s.lastIds=ids;s.lastAt=Date.now();}
  if(s.queue.length>=150){scanStatus(boxMessage('Limite de 150 contrôles. Confirme ce lot avant de poursuivre.','الحد 150 تحققًا. أكد الشحنة قبل المتابعة.'),true);return;}
  try{
    let r;
    if(s.origin==='shipment-handoff'){s.busy=true;try{r=await state.onRapidHandoff(ids,s.snapshot);}finally{s.busy=false;}}
    else{const preview=s.origin==='purchase-check'?state.previewRapidPurchase:state.previewRapidReceipt;r=preview?.(ids,s.snapshot,s.scope.id);}
    if(!r)throw Error(boxMessage('Contrôle interrompu.','تم إيقاف التحقق.'));
    if(rapidSession!==s||!$('#scan-dialog').open)return;
    const aliases=[...new Set([...ids,...(r.aliases||[]).filter(Boolean)])];
    s.lastIds=aliases;s.lastAt=Date.now();
    if(s.origin!=='shipment-handoff'&&rapidAliasPending(s,aliases))r={kind:'duplicate',message:boxMessage('Déjà scanné dans cette session.','تم المسح بالفعل في هذه الجلسة.')};
    const kind=['ok','duplicate'].includes(r.kind)?r.kind:'error';s[kind]++;
    if(s.origin!=='shipment-handoff'&&r.persist&&kind!=='duplicate'){
      s.queue.push({ids,aliases,kind,at:new Date().toISOString(),status:r.status,identity:r.identity||'',updatedAt:r.updatedAt||'',expectedFingerprint:r.expectedFingerprint||'',message:r.message});
      for(const id of aliases)s.pendingAliases.add(id);
    }
    rapidDisplay(s,r,kind);
  }catch(e){s.error++;rapidDisplay(s,{message:e.message},'error');}
}
async function confirmRapidBatch(){
  const s=rapidSession;if(!s||s.loading||s.saving||s.confirmed)return;
  if(s.origin==='shipment-handoff'){dialogClose('scan-dialog');return;}
  if(!s.queue.length)return;
  const remaining=Math.max(0,(s.scope?.expected||0)-s.ok);
  if((remaining||s.error)&&!confirm(boxMessage('Des appareils restent non vérifiés ou présentent une anomalie. Confirmer uniquement les IMEI conformes et conserver les anomalies ?','توجد أجهزة غير متحققة أو بها مشاكل. هل تؤكد الأرقام المطابقة فقط وتحفظ المشاكل؟')))return;
  s.saving=true;s.failures=[];updateRapidSync(s);await stopScanner();
  try{
    await confirmLocalScanBatch({origin:s.origin,scopeId:s.scope.id,jobs:s.queue,batchId:s.batchId});
    s.saved=s.queue.length;s.queue=[];s.pendingAliases.clear();s.confirmed=true;updateRapidSync(s);
    try{await reload();state.refreshHandoffOrReceipt?.();}catch{}
    const result=$('#scan-fast-result');result.className='rapid-ok';result.textContent=boxMessage('Confirmation enregistrée avec succès.','تم حفظ التأكيد بنجاح.');void scanBeep('ok');
    s.saving=false;dialogClose('scan-dialog');
  }catch(e){
    s.failures=[{message:boxMessage('Aucun nouveau résultat confirmé. Réessaie ; si le stock a changé, il faut refaire le contrôle. ','لم يتم تأكيد نتائج جديدة. أعد المحاولة؛ إذا تغير المخزون يجب إعادة التحقق. ')+String(e.message||e)}];void scanBeep('error');
  }finally{s.saving=false;updateRapidSync(s);}
}
function rapidCloseAllowed(){
  const s=rapidSession;if(!s)return true;
  if(s.loading||s.saving){scanStatus(boxMessage('Opération en cours.','العملية جارية.'),true);return false;}
  if(s.queue.length&&!confirm(boxMessage('Fermer sans enregistrer ? Les contrôles de cette session seront perdus.','إغلاق دون حفظ؟ ستفقد تحققات هذه الجلسة.')))return false;
  if(s.queue.length){s.queue=[];s.pendingAliases.clear();}
  return true;
}
function flushRapidRender(){if(!rapidNeedsRender)return;rapidNeedsRender=false;try{render();state.refreshHandoffOrReceipt?.();}catch(e){console.warn('Actualisation contrôles :',e.message);}}
function wireRapidScanner(){
  const testSound=async()=>{await unlockScanAudio();const ok=await scanBeep('ok');$('#scan-audio-status').textContent=ok?boxMessage('Bip activé. Vérifie le volume de ton iPhone.','تم تفعيل الصوت. تحقق من مستوى صوت الهاتف.'):boxMessage('Son bloqué par le navigateur. Vérifie le volume puis réessaie.','الصوت محظور من المتصفح. تحقق من الصوت ثم حاول مجددًا.');};
  $('#scan-test-sound').onclick=testSound;$('#scan-enable-audio').onclick=testSound;$('#scan-enable-audio').textContent=boxMessage('Activer / tester le bip','تفعيل / اختبار الصوت');
  $('#scan-confirm-batch').onclick=()=>void confirmRapidBatch();
  $('#scan-fast-mode').onchange=()=>{unlockScanAudio();flushRapidRender();if(rapidSession){rapidSession.lastIds=[];rapidSession.lastAt=0;}$('#scan-fast-result').textContent='';};
}

let manualScanOnly=false;
function setScanPresentation(manualOnly){
  manualScanOnly=manualOnly;
  const dialog=$('#scan-dialog'),area=$('#scan-manual-area'),body=dialog.querySelector('.modal-body');
  dialog.classList.toggle('manual-only',manualOnly);
  const heading=dialog.querySelector('h2'),description=dialog.querySelector('.scan-description');
  heading.textContent=manualOnly?boxMessage('Réception manuelle','الاستلام اليدوي'):boxMessage('Scanner un IMEI','مسح IMEI');
  dialog.querySelector('.eyebrow').textContent=manualOnly?boxMessage('SAISIE MANUELLE · v69','إدخال يدوي · v69'):boxMessage('SCAN DIRECT · v69','مسح مباشر · v69');
  description.textContent=manualOnly?boxMessage('Saisis l’IMEI ou l’IMEI 2 de chaque boîte, puis confirme le lot à la fin.','أدخل IMEI أو IMEI 2 لكل علبة، ثم أكد الشحنة في النهاية.'):boxMessage('Place le code-barres IMEI ou le QR code de la boîte devant l’appareil photo.','وجّه رمز IMEI أو رمز QR الموجود على العلبة إلى الكاميرا.');
  $('#scan-manual-label').textContent=boxMessage('IMEI ou IMEI 2 (15 chiffres)','IMEI أو IMEI 2 (15 رقمًا)');
  $('#manual-imei').placeholder=boxMessage('Saisir les 15 chiffres','أدخل 15 رقمًا');
  $('#scan-manual-form button').textContent=manualOnly?boxMessage('Vérifier','تحقق'):boxMessage('Valider','تأكيد');
  $('#manual-imei').removeAttribute('aria-invalid');$('#scan-manual-feedback').textContent='';
  if(manualOnly)body.insertBefore(area,$('#scan-fast-panel'));else body.append(area);
}
async function openScanner(origin='general',{manualOnly=false}={}) {
  if(rapidOutstanding())return;
  void unlockScanAudio();state.scanOrigin=origin;setScanPresentation(manualOnly);setupRapid(origin);$('#scan-audio-status').textContent='';state.scanLocked=false;$('#manual-imei').value='';$('#scan-photo-results').hidden=true;$('#scan-photo-results').replaceChildren();dialogOpen('scan-dialog');
  if(manualOnly)$('#manual-imei').focus({preventScroll:true});
  const session=rapidSession;
  if(session){
    scanStatus(boxMessage('Chargement unique des données…','تحميل البيانات مرة واحدة…'));
    try{await reload();if(rapidSession!==session||!$('#scan-dialog').open)return;session.snapshot={phones:state.phones.slice(),events:state.events.slice()};session.scope=state.getRapidScope?.(origin,session.snapshot);if(!session.scope)throw Error(boxMessage('Liste ou lot indisponible.','القائمة أو الشحنة غير متاحة.'));}
    catch(e){session.loading=false;session.failures=[{message:e.message}];updateRapidSync(session);scanStatus(e.message,true);return;}
    session.loading=false;updateRapidSync(session);
  }
  if(manualOnly){scanStatus(boxMessage('Prêt : saisis les IMEI sans utiliser la caméra.','جاهز: أدخل أرقام IMEI دون استخدام الكاميرا.'));return;}
  await startScanner();
}
function scanVideoConstraints(deviceId=scanDeviceId){
  return {...(deviceId?{deviceId:{exact:deviceId}}:{facingMode:{ideal:'environment'}}),width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:24,max:30}};
}
function scannerError(error){
  return String(error?.message||error?.name||error||'Erreur inconnue').slice(0,350);
}
async function startNativeCamera(){
  // Independent fallback: camera directly in Safari, then ZXing on captured frames.
  if(!$('#scan-dialog').open||document.hidden)return false;
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:scanVideoConstraints()});}
  catch(error){
    if(!['OverconstrainedError','ConstraintNotSatisfiedError'].includes(error?.name)||!$('#scan-dialog').open||document.hidden)throw error;
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:scanDeviceId?{deviceId:{exact:scanDeviceId}}:{facingMode:{ideal:'environment'}}});
  }
  if(!$('#scan-dialog').open||document.hidden){stream.getTracks().forEach(t=>t.stop());return false;}
  nativeScanStream=stream;
  const host=$('#scanner-viewport');host.replaceChildren();
  const video=document.createElement('video');video.dataset.nativeScan='1';video.autoplay=true;video.muted=true;video.playsInline=true;video.setAttribute('playsinline','');video.srcObject=stream;host.append(video);
  try{await video.play();}catch(e){stream.getTracks().forEach(t=>t.stop());nativeScanStream=null;video.remove();throw e;}
  if(!$('#scan-dialog').open||nativeScanStream!==stream){stream.getTracks().forEach(t=>t.stop());return false;}
  state.scanLocked=false;state.scanning=true;
  scanStatus(boxMessage('Caméra prête · v69 — mode de secours. Cadre le code IMEI.','الكاميرا جاهزة · v69 — وضع احتياطي. وجّهها إلى رمز IMEI.'));
  startBoxAssist();void configureScanCamera().catch(()=>{});return true;
}
async function startScanner() {
  if(manualScanOnly)return;
  if(scannerStartup)return scannerStartup;
  if(state.scanning)return;
  scannerStartup=(async()=>{
    state.scanLocked=false;state.scanningStart=true;
    scanStatus(t('Initialisation de la caméra…'));
    try{
      if(!globalThis.isSecureContext)throw Error(t('Le scanner nécessite une adresse HTTPS.'));
      if(!navigator.mediaDevices?.getUserMedia)throw Error(t('La caméra n’est pas accessible dans ce navigateur. Essaie Safari.'));
      if(state.scanner||nativeScanStream)await stopScanner();
      state.scanningStart=true;
      let error;
      try{
        await loadScannerLib();
        if(!$('#scan-dialog').open||document.hidden)return;
        state.scanLocked=false;
        const config={fps:5,disableFlip:true}; // Full image: no small QR-shaped crop.
        let scanner=makeScanner();state.scanner=scanner;
        try{
          const camera=scanDeviceId||{facingMode:'environment'};
          const high={...config,videoConstraints:scanVideoConstraints()};
          await scanner.start(camera,high,onCodeFound,()=>{});
        }
        catch(first){
          error=first;await stopScanner();
          if(!$('#scan-dialog').open||document.hidden)return;
          const cameras=await globalThis.Html5Qrcode.getCameras();
          if(!cameras?.length)throw first;
          const rear=cameras.find(c=>c.id===scanDeviceId)||cameras.find(c=>/back|rear|arrière|environment/i.test(c.label))||cameras[cameras.length-1];
          scanner=makeScanner();state.scanner=scanner;state.scanLocked=false;state.scanningStart=true;
          // Full-frame fallback avoids an invalid qrbox on short iPhone viewports.
          await scanner.start(rear.id,{...config,videoConstraints:{deviceId:{exact:rear.id},width:{ideal:1280},height:{ideal:720}}},onCodeFound,()=>{});
        }
        if(!$('#scan-dialog').open||state.scanner!==scanner||document.hidden){try{await scanner.stop();}catch{}return;}
        state.scanning=true;
        scanStatus(boxMessage('Caméra prête · v69. Cadre le code IMEI.','الكاميرا جاهزة · v69. وجّهها إلى رمز IMEI.'));
        // Optional enhanced reader cannot interrupt camera startup.
        try{startBoxAssist();void configureScanCamera().catch(()=>{});}catch{}
      }catch(e){
        error=e;await stopScanner();
        if(!$('#scan-dialog').open||document.hidden)return;
        try{if(await startNativeCamera())return;}catch(fallback){throw Error(scannerError(error)+' / '+scannerError(fallback));}
        throw error;
      }
    }catch(error){
      await stopScanner();
      if($('#scan-dialog').open)scanStatus(boxMessage('Caméra indisponible · v69 : ','الكاميرا غير متاحة · v69: ')+scannerError(error)+boxMessage(' — Relance la caméra ou utilise une photo.',' — أعد تشغيل الكاميرا أو استخدم صورة.'),true);
    }finally{state.scanningStart=false;}
  })();
  try{await scannerStartup;}finally{scannerStartup=null;}
}
async function onCodeFound(raw) {
  if(!$('#scan-dialog').open||state.scanLocked||rapidSession?.busy||rapidSession?.loading||rapidSession?.saving||rapidSession?.confirmed)return;
  const found=extractImeis(raw);
  if(!found.length){if(Date.now()-lastInvalidScanAt>2000){lastInvalidScanAt=Date.now();scanStatus(t('Code détecté, mais aucun IMEI de 15 chiffres valide trouvé. Essaie le code marqué « IMEI ».'),true);}return;}
  if(rapidEnabled()){scanStatus(boxMessage('IMEI lu. Présente la boîte suivante.','تمت قراءة IMEI. وجّه الكاميرا إلى العلبة التالية.'));void processRapid(found);return;}
  state.scanLocked=true;
  void scanBeep('ok');
  await stopScanner();dialogClose('scan-dialog');
  resolveScan(found[0],found[1]||'');
}
function resolveScan(imei,imei2='') {
  if(!isValidImei(imei)){scanStatus(t('IMEI invalide. Vérifie les 15 chiffres.'),true);showToast(t('IMEI invalide. Vérifie les 15 chiffres.'),true);return;}
  if(state.scanOrigin==='purchase-check'){void state.onPurchaseScan?.([imei,imei2].filter(Boolean));return;}
  if(state.scanOrigin==='device-check'){setView('checks');$('#check-imei').value=imei;$('#check-imei').dispatchEvent(new Event('input'));return;}
  if(state.scanOrigin==='employee'){state.onStaffScan?.(imei);return;}
  if(state.scanOrigin==='shipment-handoff'){void state.onHandoffScan?.([imei,imei2].filter(Boolean));return;}
  if(state.scanOrigin==='shipment-receipt') {void state.onReceiptScan?.([imei,imei2].filter(Boolean));return;}
  if(state.scanOrigin==='form') {
    $('#form-imei').value=imei;if(imei2)$('#form-imei2').value=imei2;
    void identifyByImei(imei);
    showToast(t('IMEI ajouté dans la fiche.'));return;
  }
  const scanned=[imei,imei2].filter(Boolean);
  const existing=state.phones.find(p=>[p.imei,p.imei2].some(v=>v&&scanned.includes(v)));
  if(existing){openDetail(existing);const country=physicalCountry(existing);showToast(boxMessage('Pays enregistré : ','البلد المسجل: ')+countryLabel(existing)+(workCountry()&&country!==workCountry()?boxMessage(' — différent de ton pays de travail.',' — مختلف عن بلد عملك.'):''),!!workCountry()&&country!==workCountry());}
  else{openCreate(imei,imei2);showToast(t('Nouvel IMEI détecté : complète sa fiche.'));}
}
let photoScanBusy=false;
async function scanImage(file) {
  if(!file||photoScanBusy)return;
  photoScanBusy=true;
  const origin=state.scanOrigin;
  const alive=()=>$('#scan-dialog').open&&state.scanOrigin===origin;
  $('#scan-photo-results').hidden=true;$('#scan-photo-results').replaceChildren();
  try{
    await stopScanner();if(!alive())return;
    scanStatus(boxMessage('Analyse de la photo : codes-barres normaux et inversés…','تحليل الصورة: الرموز العادية والمعكوسة…'));
    let found=[];
    try{found=await decodeBoxPhoto(file,alive);}catch{}
    if(!alive())return;
    if(!found.length){
      try{await loadScannerLib();if(!alive())return;const scanner=makeScanner();state.scanner=scanner;const result=await scanner.scanFile(file,true);found=extractImeis(result);}catch{}
    }
    if(!alive())return;
    if(found.length>1){scanStatus(boxMessage('Plusieurs IMEI détectés. Choisis le bon numéro.','تم اكتشاف عدة أرقام IMEI. اختر الرقم الصحيح.'));showPhotoCandidates(found,origin);return;}
    if(found.length===1){if(rapidEnabled()){await processRapid(found,{force:true});if(alive()&&!document.hidden)await startScanner();return;}void scanBeep('ok');await stopScanner();dialogClose('scan-dialog');state.scanOrigin=origin;resolveScan(found[0]);return;}
    if(alive()){try{scanStatus(boxMessage('Lecture de secours des chiffres imprimés…','قراءة احتياطية للأرقام المطبوعة…'));const data=await recognizeBox(file,n=>{if(alive())scanStatus(boxMessage('Lecture du texte : ','قراءة النص: ')+n+' %');});if(!alive())return;if(data.imei&&!data.ambiguousImei){const values=[data.imei,data.imei2].filter(Boolean);showPhotoCandidates(values,origin,true);return;}}catch{}}
    if(!alive())return;
    scanStatus(boxMessage('Aucun IMEI lisible. Prends une photo rapprochée, nette, sans reflet, uniquement de la zone des codes-barres.','لم يتم قراءة IMEI. التقط صورة قريبة وواضحة دون انعكاس لمنطقة الرموز فقط.'),true);
  }catch(error){if(alive())scanStatus(boxMessage('Impossible de lire cette photo. Réessaie.','تعذرت قراءة الصورة. حاول مجددًا.'),true);}
  finally{photoScanBusy=false;$('#scan-image-input').value='';}
}

function parseBoxText(raw) {
  const text=String(raw||'').normalize('NFKC').replace(/[ \t]+/g,' ').replace(/[\u2010-\u2015]/g,'-');
  const imeis=extractImeis(text);
  const modelMatches=[...text.matchAll(/\biPhone\s+(?:(?:\d{1,2})(?:\s*(?:Pro\s*Max|Pro|Plus|mini|e|s))?|Air|SE|XS(?:\s*Max)?|XR|X)\b/gi)].map(m=>m[0].replace(/\s+/g,' ').replace(/^iphone/i,'iPhone').replace(/\bpro\s*max\b/gi,'Pro Max').replace(/\bpro\b/gi,'Pro').replace(/\bplus\b/gi,'Plus').replace(/\bair\b/gi,'Air').replace(/\bse\b/gi,'SE').replace(/\b(?:xs|xr|x)\b/gi,s=>s.toUpperCase()));
  const models=[...new Set(modelMatches)];
  const capacities=[...new Set([...text.matchAll(/\b(16|32|64|128|256|512|1024|2048|1|2)\s*(GB|GO|TB|TO)\b/gi)].map(m=>{const n=Number(m[1]);return /t/i.test(m[2])?([1,2].includes(n)?n+' To':''):([1,2].includes(n)?'':n>=1024?n/1024+' To':n+' Go');}).filter(Boolean))];
  const colors=[
    ['Desert Titanium','Titane désert','desert titanium|titane d[ée]sert'],
    ['Natural Titanium','Titane naturel','natural titanium|titane naturel'],
    ['Black Titanium','Titane noir','black titanium|titane noir'],
    ['White Titanium','Titane blanc','white titanium|titane blanc'],
    ['Blue Titanium','Titane bleu','blue titanium|titane bleu'],
    ['Sierra Blue','Bleu alpin','sierra blue|bleu alpin'],
    ['Alpine Green','Vert alpin','alpine green|vert alpin'],
    ['Midnight Green','Vert nuit','midnight green|vert nuit'],
    ['Pacific Blue','Bleu pacifique','pacific blue|bleu pacifique'],
    ['Deep Purple','Violet intense','deep purple|violet intense'],
    ['Space Black','Noir sidéral','space black|noir sid[ée]ral'],
    ['Space Gray','Gris sidéral','space gr[ae]y|gris sid[ée]ral'],
    ['Cosmic Orange','Orange cosmique','cosmic orange|orange cosmique'],
    ['Deep Blue','Bleu profond','deep blue|bleu profond'],
    ['Sky Blue','Bleu ciel','sky blue|bleu ciel'],
    ['Sage','Sauge','sage|sauge'],['Lavender','Lavande','lavender|lavande'],
    ['Ultramarine','Outremer','ultramarine|outremer'],['Teal','Sarcelle','teal|sarcelle'],
    ['Midnight','Minuit','midnight|minuit'],['Starlight','Lumière stellaire','starlight|lumi[èe]re stellaire'],
    ['Black','Noir','black|noir'],['White','Blanc','white|blanc'],['Silver','Argent','silver|argent'],
    ['Gold','Or','gold|dor[ée]|or'],['Pink','Rose','pink|rose'],['Blue','Bleu','blue|bleu'],
    ['Green','Vert','green|vert'],['Purple','Violet','purple|violet'],['Yellow','Jaune','yellow|jaune'],
    ['Red','Rouge','red|rouge'],['Orange','Orange','orange']
  ];
  // Look only around an iPhone description or an explicit colour label, not regulatory prose.
  const lines=text.split(/\r?\n/);
  const description=lines.flatMap((line,i)=>/\biPhone\b/i.test(line)||/\b(?:colou?r|couleur)\s*[:=]/i.test(line)||/\b(?:GB|GO|TB|TO)\b/i.test(line)?[line,lines[i+1]||'']:[]).join('\n');
  let remaining=description;const colorMatches=[];
  for(const [en,fr,pattern] of colors){
    const re=new RegExp('\\b(?:'+pattern+')\\b','gi');
    if(re.test(remaining)){colorMatches.push(fr);remaining=remaining.replace(re,' ');}
  }
  const serials=[...new Set([...text.matchAll(/(?:^|\n)\s*(?:serial(?:\s*(?:no\.?|number))?|s\/n|num[ée]ro\s+de\s+s[ée]rie)\s*[:#]?\s*([A-Z0-9]{8,12})\b/gi)].map(m=>m[1].toUpperCase()).filter(s=>/[A-Z]/.test(s)&&/\d/.test(s)))];
  return {imei:imeis[0]||'',imei2:imeis[1]||'',ambiguousImei:imeis.length>2,brand:models.length?'Apple':'',model:models.length===1?models[0]:'',capacity:capacities.length===1?capacities[0]:'',color:colorMatches.length===1?colorMatches[0]:'',serial:serials.length===1?serials[0]:''};
}
const boxMessage=(fr,ar)=>language==='ar'?ar:fr;
let ocrLoading;
async function recognizeBox(file,progress){
  if(!globalThis.Tesseract){
    if(!ocrLoading)ocrLoading=tryScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',20000).catch(e=>{ocrLoading=null;throw e;});
    await ocrLoading;
  }
  let worker;
  try{
    worker=await globalThis.Tesseract.createWorker('eng+fra',1,{logger:m=>{if(m.status==='recognizing text')progress(Math.round(m.progress*100));}});
    const result=await worker.recognize(file);
    return parseBoxText(result.data.text);
  }finally{if(worker)await worker.terminate();}
}
function wireBoxScan(){
  let busy=false;
  const file=document.createElement('input');
  file.type='file';file.accept='image/*';file.setAttribute('capture','environment');file.hidden=true;document.body.append(file);
  const formButton=document.createElement('button'), scanButton=document.createElement('button');
  for(const b of [formButton,scanButton]){
    b.type='button';b.className='btn btn-outline';
    b.textContent=boxMessage('Lire l’étiquette complète (gratuit)','قراءة ملصق العلبة بالكامل (مجانًا)');
    b.onclick=()=>{if(!busy){file.dataset.origin=b===formButton?'form':'scan';file.click();}};
  }
  $('#tac-lookup-status').before(formButton);
  $('#scan-photo').after(scanButton);
  file.onchange=async()=>{
    const photo=file.files?.[0];file.value='';if(!photo||busy)return;
    busy=true;formButton.disabled=true;scanButton.disabled=true;
    const fromForm=file.dataset.origin==='form';
    const origin=state.scanOrigin;
    const initialImei=fromForm?normalizeImei(formValue('imei')):'';
    const initialTicket=state.lookupSeq;
    const alive=()=>fromForm?$('#phone-dialog').open&&normalizeImei(formValue('imei'))===initialImei&&state.lookupSeq===initialTicket:$('#scan-dialog').open;
    const status=(msg)=>{if(!alive())return;if(fromForm){const el=$('#tac-lookup-status');el.hidden=false;el.textContent=msg;}else scanStatus(msg);};
    try{
      if(!fromForm)await stopScanner();
      status(boxMessage('Lecture du texte de la boîte…','جارٍ قراءة نص العلبة…'));
      const data=await recognizeBox(photo,n=>status(boxMessage('Lecture de l’étiquette : ','قراءة الملصق: ')+n+' %'));
      if(!alive())return;
      if(data.ambiguousImei){status(boxMessage('Plusieurs IMEI détectés. Photographie une seule boîte.','تم اكتشاف عدة أرقام IMEI. صوّر علبة واحدة فقط.'));return;}
      const current=fromForm?initialImei:(origin==='form'?normalizeImei(formValue('imei')):'');
      const validCurrent=isValidImei(current);
      if(validCurrent&&data.imei&&![data.imei,data.imei2].includes(current)){
        status(boxMessage('IMEI différent de la fiche. Vérifie la boîte.','رقم IMEI مختلف عن البطاقة. تحقق من العلبة.'));return;
      }
      const primary=validCurrent?current:data.imei;
      if(!primary){status(boxMessage('IMEI non lisible. Scanne le code IMEI puis reprends la photo de l’étiquette.','رقم IMEI غير مقروء. امسح الرمز ثم أعد تصوير الملصق.'));return;}
      if(!data.imei&&!window.confirm(boxMessage('IMEI non lu sur la photo. Confirme que cette boîte correspond au téléphone de la fiche.','لم تتم قراءة IMEI من الصورة. أكد أن العلبة تخص الهاتف في البطاقة.')))return;
      const secondary=[data.imei,data.imei2].find(v=>v&&v!==primary)||'';
      if(!fromForm){
        if(rapidEnabled()){if(!confirm(boxMessage('Confirme que les chiffres lus correspondent à la boîte.','أكد مطابقة الأرقام المقروءة للعلبة.')))return;await processRapid([primary,secondary].filter(Boolean),{force:true});return;}
        void scanBeep('ok');dialogClose('scan-dialog');state.scanOrigin=origin;
        resolveScan(primary,secondary);
        if(!$('#phone-dialog').open||normalizeImei(formValue('imei'))!==primary)return;
      }else{
        $('#form-imei').value=primary;
        if(secondary&&!formValue('imei2'))$('#form-imei2').value=secondary;
      }
      for(const key of ['brand','model','capacity','color','serial']){
        if(data[key]&&!formValue(key))$('#form-'+key).value=data[key];
      }
      const el=$('#tac-lookup-status');el.hidden=false;
      const message=boxMessage('Informations lues sur la boîte. Vérifie les champs avant d’enregistrer ; les données absentes restent à compléter.','تمت قراءة المعلومات من العلبة. تحقق من الحقول قبل الحفظ وأكمل البيانات الناقصة.');
      if(!formValue('brand')||!formValue('model'))await identifyByImei(primary);
      if($('#phone-dialog').open&&normalizeImei(formValue('imei'))===primary){el.hidden=false;el.textContent=message;showToast(message);}
    }catch(e){status(boxMessage('Lecture impossible. Essaie une photo nette ou saisis les données manuellement.','تعذرت القراءة. جرّب صورة واضحة أو أدخل البيانات يدويًا.'));}
    finally{busy=false;formButton.disabled=false;scanButton.disabled=false;}
  };
}


function parseInvoice(text) {
  const rows=String(text).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const devices=[],groups=[],seen=new Set();
  const cents=s=>Math.round(Number(s.replace(/[$,\s]/g,''))*100);
  let group=null, total=null, ref='';
  function finish(){
    if(!group)return;
    if(group.imeis.length!==group.qty||group.qty*group.price!==group.amount)throw Error('Quantité ou montant incohérent : '+group.description);
    for(const imei of group.imeis)devices.push({imei,brand:'Apple',model:group.model,capacity:group.capacity,grade:group.grade,purchasePrice:group.price/100});
    groups.push(group);group=null;
  }
  for(let i=0;i<rows.length;i++){
    const line=rows[i];
    if(/^INVOICE\s*#/i.test(line)){ref=(rows[i+1]||'').match(/^\d{3,20}\b/)?.[0]||'';}
    const totalMatch=line.match(/(?:^|\s)TOTAL\s+\$?([\d,]+\.\d{2})\s*$/i);
    if(totalMatch&&!/\bSUBTOTAL\b/i.test(line)&&!/\bDUE\b/i.test(line)){total=cents(totalMatch[1]);}
    if(/^Used\s+Cellphones\b/i.test(line)){
      finish();
      const m=line.match(/^Used\s+Cellphones\s+(.+?)\s+[A-Z]\s+(\d+)\s+\$?([\d,]+\.\d{2})\s+\$?([\d,]+\.\d{2})$/i);
      if(!m)throw Error('Ligne de prix non reconnue : '+line);
      const desc=m[1],model=desc.match(/^(?:iph[o]?ne\s+)?(\d{1,2})(?:\s+(pro\s+max|pro|plus|mini|air|e))?\b/i);
      const cap=desc.match(/\b(\d{1,4})\s*(GB|GO|TB|TO)\b/i);
      if(!model||!cap)throw Error('Modèle ou capacité non reconnu : '+desc);
      const variant=model[2]?.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase())||'';
      const grade=desc.slice(model[0].length).replace(cap[0],'').trim();
      const price=cents(m[3]),qty=Number(m[2]),amount=cents(m[4]);
      if(!Number.isSafeInteger(price)||price<=0||qty<1||qty>150||!Number.isSafeInteger(amount))throw Error(t("Prix ou quantité invalide."));
      group={description:desc,model:'iPhone '+model[1]+(variant?' '+variant:''),capacity:cap[1]+(/T/i.test(cap[2])?' To':' Go'),grade,qty,price,amount,imeis:[]};
      continue;
    }
    if(/^\d{15}$/.test(line)){
      if(!group||!isValidImei(line)||seen.has(line))throw Error('IMEI invalide, dupliqué ou sans prix associé : '+line);
      seen.add(line);group.imeis.push(line);
    }
  }
  finish();
  const sum=groups.reduce((n,g)=>n+g.amount,0);
  if(!devices.length||!ref||total===null||sum!==total||devices.length>150)throw Error(t("Facture non reconnue, total incohérent ou plus de 150 appareils."));
  return {ref,devices,total:sum/100};
}
async function readInvoicePDF(file){
  if(file.size>20*1024*1024)throw Error(t("PDF > 20 Mo"));
  const base='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/';
  const pdf=await import(base+'pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc=base+'pdf.worker.mjs';
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
  try{
    if(doc.numPages>30)throw Error(t("PDF > 30 pages"));
    const lines=[];
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n), content=await page.getTextContent();
      const items=content.items.filter(it=>it.str?.trim()).map(it=>({x:it.transform[4],y:it.transform[5],str:it.str}));
      items.sort((a,b)=>b.y-a.y||a.x-b.x);
      const groups=[];
      for(const item of items){let row=groups.find(r=>Math.abs(r.y-item.y)<2.5);if(!row){row={y:item.y,items:[]};groups.push(row);}row.items.push(item);}
      for(const row of groups)lines.push(row.items.sort((a,b)=>a.x-b.x).map(it=>it.str).join(' '));
      page.cleanup();
    }
    return parseInvoice(lines.join('\n'));
  }finally{await doc.destroy();}
}
function wireInvoiceImport(){
  const fr=(f,a)=>language==='ar'?a:f;
  const buttons=[$('#home-invoice-import'),$('#inventory-invoice-import')].filter(Boolean);
  if(!buttons.length){const fallback=document.createElement('button');fallback.type='button';fallback.className='btn btn-dark';$('#inventory-add').after(fallback);buttons.push(fallback);}
  const button=buttons[0];
  const setDisabled=value=>buttons.forEach(b=>b.disabled=value);
  for(const b of buttons){(b.querySelector('[data-action-label]')||b).textContent=fr('Importer une facture PDF','استيراد فاتورة PDF');const hint=b.querySelector('[data-action-hint]');if(hint)hint.textContent=fr('Ajouter par IMEI','إضافة حسب IMEI');}
  const file=document.createElement('input');file.type='file';file.accept='.pdf,application/pdf';file.hidden=true;document.body.append(file);
  const dialog=document.createElement('dialog');dialog.className='modal invoice-modal';dialog.id='invoice-import-dialog';dialog.setAttribute('aria-labelledby','invoice-title');
  dialog.innerHTML='<div class="modal-head"><h2></h2></div><div class="modal-body"><p data-summary role="status"></p><label class="form-field"><span data-supplier-label></span><input data-supplier></label><label class="form-field"><span data-route-label></span><select data-route><option value="CA_CA">Canada → Canada</option><option value="CA_DZ">Canada → Algérie</option></select></label><label class="form-field" data-rate-wrap hidden><span data-rate-label></span><input type="number" inputmode="decimal" autocomplete="off" min="0.000001" step="any" data-rate></label><label><input type="checkbox" data-update> <span data-update-label></span></label><div data-preview style="max-height:36vh;overflow:auto"></div><div class="modal-footer"><button type="button" class="btn btn-outline" data-cancel></button><button type="button" class="btn btn-dark" data-confirm></button></div></div>';
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s);
  q('[data-supplier]').setAttribute('list','supplier-options');
  q('h2').id='invoice-title';q('h2').textContent=fr('Importer une facture PDF','استيراد فاتورة PDF');
  q('[data-supplier-label]').textContent=fr('Fournisseur','المورد');
  q('[data-route-label]').textContent=fr('Trajet des nouveaux téléphones (achat CAD)','مسار الهواتف الجديدة (الشراء بالدولار الكندي)');
  q('[data-rate-label]').textContent=fr('Taux : DZD pour 1 CAD','سعر الصرف: دينار لكل دولار كندي');
  q('[data-update-label]').textContent=fr('Autoriser aussi la modification des prix existants non nuls','السماح أيضًا بتعديل الأسعار الحالية غير الصفرية');
  q('[data-cancel]').textContent=fr('Annuler','إلغاء');
  q('[data-confirm]').textContent=fr('Confirmer l’importation','تأكيد الاستيراد');
  q('[data-route]').onchange=()=>q('[data-rate-wrap]').hidden=true;
  let parsed=null,busy=false,saving=false;
  const msg=q('[data-summary]'),confirm=q('[data-confirm]');
  function plan(){
    const seen=new Set();
    return parsed.devices.map(d=>{
      const old=state.phones.find(p=>p.imei===d.imei||p.imei2===d.imei);
      let reason='',action=old?'update':'new';
      if(old){
        if(seen.has(old.id)){action='skip';reason=fr('Deux IMEI de la même fiche','رقمان لنفس الهاتف');}
        else if(old.route==='DZ_DZ'||old.status==='sold'||old.status==='transit'){action='skip';reason=fr('Vendu ou achat en DZD','مباع أو شراء بالدينار');}
        else if(old.purchasePrice===d.purchasePrice){action='skip';reason=fr('Prix déjà identique','السعر مطابق');}
        else if(Number(old.purchasePrice||0)!==0&&!q('[data-update]').checked){action='skip';reason=fr('Prix existant conservé','تم الاحتفاظ بالسعر الحالي');}
        seen.add(old.id);
      }
      return {d,old,action,reason};
    });
  }
  function preview(){
    const entries=plan(),n=entries.filter(x=>x.action==='new').length,u=entries.filter(x=>x.action==='update').length;
    msg.textContent=fr('Facture ','فاتورة ')+parsed.ref+' · '+parsed.devices.length+' · '+money(parsed.total,'CAD')+' | '+n+' '+fr('nouveaux','جديد')+' · '+u+' '+fr('à mettre à jour','تحديث')+' · '+(entries.length-n-u)+' '+fr('ignorés','متجاهل');
    q('[data-preview]').innerHTML=entries.map(({d,old,action,reason})=>'<p style="padding:8px 0;border-bottom:1px solid #ddd"><strong>'+esc(d.model+' · '+d.capacity+' · '+d.grade)+'</strong><br>'+esc(d.imei)+' · '+esc(money(d.purchasePrice,'CAD'))+'<br>'+esc(action==='new'?fr('Nouvelle fiche','بطاقة جديدة'):action==='update'?fr('Ancien prix : ','السعر السابق: ')+money(old.purchasePrice||0,'CAD'):reason)+'</p>').join('');
    confirm.disabled=!n&&!u;
  }
  q('[data-update]').onchange=()=>{if(parsed&&!saving)preview();};
  q('[data-cancel]').onclick=()=>{if(!saving)dialog.close();};
  dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  for(const b of buttons)b.onclick=()=>{if(workCountry()!=='CA'){showToast(boxMessage('Import de factures CAD réservé au Canada.','استيراد فواتير الدولار الكندي مخصص لكندا.'),true);return;}if(!busy&&!saving)file.click();};
  file.onchange=async()=>{
    const picked=file.files?.[0];file.value='';if(!picked||busy)return;
    busy=true;setDisabled(true);
    try{
      showToast(fr('Analyse de la facture PDF…','جارٍ تحليل الفاتورة…'));
      parsed=await readInvoicePDF(picked);
      await reload();
      q('[data-supplier]').value=(picked.name.match(/_from_(.+)\.pdf$/i)?.[1]||'').replace(/_/g,' ').trim();
      q('[data-update]').checked=false;
      q('[data-route]').value='CA_CA';q('[data-route]').onchange();
      q('[data-rate]').value='';
      preview();dialog.showModal();
    }catch(e){parsed=null;showToast(fr('Import refusé : ','تعذر الاستيراد: ')+e.message,true);}
    finally{busy=false;setDisabled(false);}
  };
  confirm.onclick=async()=>{
    if(saving||!parsed)return;
    const route=q('[data-route]').value,rate=route==='CA_DZ'?0:1;
    const supplier=q('[data-supplier]').value.trim(),now=new Date().toISOString();
    const changes=[];
    for(const {d,old,action} of plan()){
      if(action==='skip')continue;
      const note=fr('Facture ','فاتورة ')+parsed.ref+(d.grade?' · Grade '+d.grade:'');
      const phone=old?{...old,purchasePrice:d.purchasePrice,invoiceRef:parsed.ref,supplier:old.supplier||supplier,notes:[old.notes,note].filter(Boolean).join('\n'),updatedAt:now}:{id:uuid(),imei:d.imei,imei2:'',brand:d.brand,model:d.model,capacity:d.capacity,color:'',serial:'',condition:'occasion',purchasePrice:d.purchasePrice,invoiceRef:parsed.ref,listPrice:0,supplier,location:'',notes:note,photo:'',route,physicalCountry:'CA',rate,transferPct:0,shipping:0,status:'stock',createdAt:now,updatedAt:now};
      const error=validatePhoneDraft(phone,state.phones,old?.id);
      if(error){showToast(error,true);return;}
      changes.push({phone,event:{id:uuid(),phoneId:phone.id,type:old?'modification':'entree',at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary:note}});
    }
    if(!changes.length)return;
    saving=true;for(const el of dialog.querySelectorAll('button,input,select'))el.disabled=true;
    try{
      await commitInvoiceChanges(changes);
      dialog.close();parsed=null;
      try{await reload();setView('inventory');showToast(fr('Facture importée : ','تم استيراد الفاتورة: ')+changes.length);}
      catch{showToast(fr('Import enregistré. Actualise le stock.','تم الحفظ. حدّث المخزون.'));}
    }catch(e){msg.textContent=fr('Aucun changement enregistré. Réimporte la facture : ','لم يتم حفظ أي تغيير. أعد استيراد الفاتورة: ')+e.message;}
    finally{saving=false;for(const el of dialog.querySelectorAll('button,input,select'))el.disabled=false;if(parsed)confirm.disabled=true;}
  };
}



function wireRemittance(){
  const tr=boxMessage,host=$('#finance-host');
  const panel=document.createElement('section');panel.className='panel module-panel';host.append(panel);
  let saving=false;
  const sum=ps=>ps.reduce((n,p)=>n+Number(p.salePrice||0),0);
  const pending=()=>state.phones.filter(p=>p.status==='sold'&&p.route==='CA_DZ'&&!p.remittanceId&&fullyCollected(p)&&Number(p.salePrice)>0);
  const text=(parent,tag,value)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
  const btn=(parent,label,fn)=>{const b=text(parent,'button',label);b.type='button';b.className='btn btn-dark';b.onclick=fn;return b;};
  const field=(parent,label,type)=>{const wrap=text(parent,'label',label);wrap.className='form-field';const el=document.createElement('input');el.type=type;if(type==='number'){el.inputMode='decimal';el.autocomplete='off';}wrap.append(el);return el;};
  const event=(p,now,summary)=>({id:uuid(),phoneId:p.id,type:'modification',at:now,brand:p.brand,model:p.model,imei:p.imei,summary});
  async function commit(changes){
    if(saving||!canAccess(access,'transfers'))return;saving=true;panel.querySelectorAll('button,input').forEach(x=>x.disabled=true);
    try{await commitInvoiceChanges(changes);await reload();showToast(tr('Transfert enregistré.','تم حفظ التحويل.'));}catch(e){showToast(e.message,true);}finally{saving=false;draw();}
  }
  async function cancelTransfer(stage,id,original){
    if(saving||!canAccess(access,'transfers')||workCountry()!==(stage==='received'?'CA':'DZ'))return;
    const reason=prompt(tr('Motif de l’annulation :','سبب الإلغاء:'));if(!reason?.trim())return;
    if(!confirm(stage==='received'?tr('Annuler la confirmation du montant reçu ? Les ventes restent enregistrées.','إلغاء تأكيد المبلغ المستلم؟ تبقى المبيعات مسجلة.'):tr('Annuler la déclaration d’envoi ? Les ventes redeviennent à transférer.','إلغاء تصريح الإرسال؟ تعود المبيعات إلى قائمة التحويل.')))return;
    saving=true;
    try{await reload();const phones=state.phones.filter(p=>p.status==='sold'&&(stage==='received'?p.remittanceId===id:p.remittanceBatchId===id&&!p.remittanceId));if(phones.length!==original.length||!phones.every(p=>original.some(x=>x.id===p.id&&x.updatedAt===p.updatedAt)))throw Error(tr('Le transfert a changé. Actualise et réessaie.','تم تعديل التحويل. حدّث وحاول مجددًا.'));
      const now=new Date().toISOString();await commitInvoiceChanges(phones.map(p=>({phone:reverseTransfer(p,stage,now),event:{...event(p,now,tr('Annulation du transfert : ','إلغاء التحويل: ')+reason.trim()),cancelledTransferId:id,cancelledTransferStage:stage,previousReceivedCAD:p.receivedCAD??null,previousSaleDZD:p.salePrice,previousTransferRate:p.remittanceRate??null,actorUid:access.uid,actorEmail:access.email||''}})));await reload();showToast(tr('Annulation enregistrée.','تم تسجيل الإلغاء.'));
    }catch(e){showToast(e.message,true);}finally{saving=false;draw();}
  }
  function draw(){
    if(saving)return;panel.replaceChildren();
    const records=pending(),unsent=records.filter(p=>!p.remittanceBatchId);
    if(!canAccess(access,'transfers'))text(panel,'p',tr('Consultation uniquement : permission de transfert désactivée.','للقراءة فقط: صلاحية التحويل معطلة.'));
    text(panel,'h2',tr('Transferts Algérie → Canada','التحويلات من الجزائر إلى كندا'));
    text(panel,'p',tr('À envoyer : ','بانتظار الإرسال: ')+money(sum(unsent),'DZD'));
    text(panel,'p',tr('Envoyé, à confirmer : ','مرسل بانتظار التأكيد: ')+money(sum(records.filter(p=>p.remittanceBatchId)),'DZD'));
    if(workCountry()==='DZ'&&canAccess(access,'transfers')){
      text(panel,'h3',tr('Préparer un envoi','إعداد تحويل'));
      const list=document.createElement('div');list.className='shipment-list';panel.append(list);
      for(const p of unsent){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=p.id;label.append(input,document.createTextNode(phoneLabel(p)+' · '+p.imei+' · '+money(p.salePrice,'DZD')));list.append(label);}
      const selectAll=btn(panel,tr('Tout sélectionner','تحديد الكل'),()=>list.querySelectorAll('input').forEach(x=>x.checked=true));selectAll.className='btn btn-outline';
      const carrier=field(panel,tr('Intermédiaire / référence du transfert','الوسيط / مرجع التحويل'),'text');carrier.maxLength=160;
      const send=btn(panel,tr('Déclarer le transfert envoyé','تسجيل التحويل المرسل'),async()=>{
        const ids=new Set([...list.querySelectorAll('input:checked')].map(x=>x.value)),phones=unsent.filter(p=>ids.has(p.id));
        if(!phones.length||phones.length>150||!carrier.value.trim()){showToast(tr('Sélectionne 1 à 150 ventes et indique la référence.','حدد من 1 إلى 150 عملية بيع وأدخل المرجع.'),true);return;}
        if(!confirm(tr('Confirmer l’envoi de la totalité des ventes sélectionnées ?','تأكيد إرسال كامل مبالغ المبيعات المحددة؟')))return;
        const now=new Date().toISOString(),id=uuid();
        await commit(phones.map(p=>({phone:{...p,remittanceBatchId:id,remittanceSentAt:now,remittanceSentBy:access.email||'',remittanceReference:carrier.value.trim(),updatedAt:now},event:event(p,now,tr('Transfert envoyé : ','تم إرسال التحويل: ')+id)})));
      });send.disabled=!unsent.length;
    }
    const groups=new Map();
    for(const p of records.filter(p=>p.remittanceBatchId)){const group=groups.get(p.remittanceBatchId)||[];group.push(p);groups.set(p.remittanceBatchId,group);}
    text(panel,'h3',tr('En attente de réception au Canada','بانتظار الاستلام في كندا'));
    if(!groups.size)text(panel,'p',tr('Aucun transfert envoyé en attente.','لا توجد تحويلات مرسلة معلقة.'));
    for(const [id,phones] of groups){
      const card=document.createElement('article');card.className='shipment-card';panel.append(card);
      text(card,'h3',phones[0].remittanceReference||id);
      text(card,'p',dateText(phones[0].remittanceSentAt)+' · '+phones.length+' · '+money(sum(phones),'DZD'));
      if(workCountry()==='DZ'&&canAccess(access,'transfers'))btn(card,tr('Annuler la déclaration d’envoi','إلغاء تصريح الإرسال'),()=>cancelTransfer('sent',id,phones)).className='btn btn-outline';
      if(workCountry()==='CA'&&canAccess(access,'transfers')){
        const amount=field(card,tr('Montant net reçu (CAD)','المبلغ الصافي المستلم بالدولار الكندي'),'number');amount.min='0.01';amount.step='0.01';
        const rate=text(card,'p','');amount.oninput=()=>{rate.textContent=Number(amount.value)>0?tr('Taux net : ','سعر الصرف: ')+(sum(phones)/Number(amount.value)).toFixed(2)+' DZD/CAD':'';};
        btn(card,tr('Confirmer la réception de l’argent','تأكيد استلام الأموال'),async()=>{try{const shares=allocateTransfer(phones,Number(amount.value));if(!confirm(tr('Confirmer le montant réellement reçu ?','تأكيد المبلغ المستلم فعليًا؟')))return;const now=new Date().toISOString();await commit(phones.map((p,i)=>({phone:{...p,...shares[i],remittanceId:id,remittanceAt:now,remittanceReceivedBy:access.email||'',updatedAt:now},event:event(p,now,tr('Transfert reçu : ','تم استلام التحويل: ')+money(shares[i].receivedCAD,'CAD'))})));}catch(e){showToast(e.message,true);}});
      }
    }
    text(panel,'h3',tr('Historique des montants reçus','سجل المبالغ المستلمة'));
    const done=new Map();for(const p of state.phones.filter(p=>p.status==='sold'&&p.remittanceId)){const g=done.get(p.remittanceId)||[];g.push(p);done.set(p.remittanceId,g);}
    for(const phones of [...done.values()].sort((a,b)=>String(b[0].remittanceAt).localeCompare(String(a[0].remittanceAt)))){const card=document.createElement('article');card.className='shipment-card';panel.append(card);text(card,'p',dateText(phones[0].remittanceAt)+' · '+money(sum(phones),'DZD')+' → '+money(phones.reduce((n,p)=>n+Number(p.receivedCAD||0),0),'CAD'));const details=document.createElement('details');text(details,'summary',tr('Détails des ventes','تفاصيل المبيعات'));for(const p of phones)text(details,'p',phoneLabel(p)+' · '+p.imei+' · '+money(p.salePrice,'DZD')+' → '+money(p.receivedCAD,'CAD'));card.append(details);if(workCountry()==='CA'&&canAccess(access,'transfers'))btn(card,tr('Annuler la confirmation du paiement','إلغاء تأكيد الدفع'),()=>cancelTransfer('received',phones[0].remittanceId,phones)).className='btn btn-outline';}
    if(!done.size)text(panel,'p',tr('Aucun transfert confirmé.','لا توجد تحويلات مؤكدة.'));
    const cancelled=state.events.filter(e=>e.cancelledTransferId);if(cancelled.length){const audit=document.createElement('details');text(audit,'summary',tr('Annulations enregistrées','الإلغاءات المسجلة'));for(const e of cancelled)text(audit,'p',dateText(e.at)+' · '+e.imei+' · '+e.summary);panel.append(audit);}
    btn(panel,tr('Actualiser','تحديث'),()=>state.showFinancePage(true)).className='btn btn-outline';
  }
  state.showFinancePage=async(refresh=true)=>{if(saving)return;draw();if(refresh)try{await reload();if(state.view==='finance')draw();}catch(e){showToast(e.message,true);}};
}
function wireShipments(){
  const tr=boxMessage,button=$('#shipment-open');
  const d=document.createElement('section');d.className='panel transfer-modal shipment-modal module-panel';d.id='shipment-module';
  d.innerHTML='<div class="modal-head"><h2 id="shipment-title"></h2></div><div class="modal-body"><div class="shipment-tabs"><button type="button" class="btn btn-outline" data-tab="send"></button><button type="button" class="btn btn-outline" data-tab="receive"></button><button type="button" class="btn btn-outline" data-tab="classify"></button><button type="button" class="btn btn-outline" data-tab="history"></button></div><section data-content></section><p data-message role="status"></p><div class="modal-footer"><button type="button" class="btn btn-outline" data-close-ship></button></div></div>';
  d.setAttribute('aria-labelledby','shipment-title');$('#shipment-host-shipments').append(d);
  const q=s=>d.querySelector(s),content=q('[data-content]'),msg=q('[data-message]');
  $('#view-receipts .page-heading h1').textContent=tr('Réception des téléphones','استلام الهواتف');
  $('#view-receipts .page-heading p').textContent=tr('Contrôler et confirmer les arrivages en Algérie','التحقق من الشحنات الواردة وتأكيدها في الجزائر');
  const labels={send:tr('Expédier','إرسال'),receive:tr('Réception','استلام'),classify:tr('Localiser','تحديد البلد'),history:tr('Historique','السجل')};
  q('h2').textContent=tr('Expéditions Canada → Algérie','شحنات من كندا إلى الجزائر');
  (button.querySelector('[data-action-label]')||button).textContent=q('h2').textContent;
  q('[data-close-ship]').textContent=tr('Actualiser','تحديث');
  let busy=false,tab='send',receiptLot='',candidate=null,editingFeeLot='',receiptFilter='pending',receiptQuery='';
  const expandedLots=new Set(),receiptCollapsed=new Set();
  const newHandoff=()=>({selected:new Set(),checks:new Map(),carrier:'',currency:'CAD',amount:'',candidate:null,anomalies:[],notice:'',noticeError:false});
  let handoff=newHandoff(),handoffDraw=null;
  const field=(parent,label,type='text')=>{const wrap=document.createElement('label');wrap.className='form-field';wrap.textContent=label;const input=document.createElement('input');input.type=type;if(type==='number'){input.inputMode='decimal';input.autocomplete='off';}wrap.append(input);parent.append(wrap);return input;};
  const btn=(parent,label,fn,cls='btn btn-outline')=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.onclick=fn;parent.append(b);return b;};
  const line=(parent,text)=>{const p=document.createElement('p');p.textContent=text;parent.append(p);return p;};
  function eventFor(p,now,summary,extra={}){return {id:uuid(),phoneId:p.id,type:'modification',at:now,brand:p.brand,model:p.model,imei:p.imei,summary,...extra};}
  async function save(changes,feedback=null){
    if(busy||!changes.length||changes.length>150)return;
    busy=true;for(const el of d.querySelectorAll('input,button,select'))el.disabled=true;
    let committed=false;
    try{await commitInvoiceChanges(changes);committed=true;await reload();msg.textContent=tr('Enregistrement réussi.','تم الحفظ.');candidate=null;draw();return true;}
    catch(e){const message=committed?tr('Enregistré, mais actualisation impossible.','تم الحفظ لكن تعذر التحديث.'):tr('Échec Firebase : ','فشل Firebase: ')+(e.code?'['+e.code+'] ':'')+e.message;msg.textContent=message;if(feedback)feedback.textContent=message;if(committed)content.replaceChildren();}
    finally{busy=false;for(const el of d.querySelectorAll('input,button,select'))el.disabled=false;}
  }
  async function receiveManually(lotId,p,button){
    if(busy||state.view!=='receipts'||tab!=='receive'||access.role!=='admin'||workCountry()!=='DZ'||p.status!=='transit'||p.shipmentId!==lotId)return;
    if(rapidOutstanding()){showToast(tr('Termine la session de scan avant la réception manuelle.','أنه جلسة المسح قبل الاستلام اليدوي.'),true);return;}
    let note='';
    if(p.receiptIssue){
      const explanation=window.prompt(tr('Anomalie enregistrée : ','مشكلة مسجلة: ')+p.receiptIssue+'\n'+tr('Indique comment elle a été résolue avant de confirmer.','وضح كيف تم حلها قبل التأكيد.'));
      if(!explanation?.trim())return;note=explanation.trim().slice(0,500);
    }
    if(!window.confirm(tr('Confirmer que tu as reçu physiquement ce téléphone, sans scanner son IMEI ?','هل تؤكد أنك استلمت هذا الهاتف فعليًا دون مسح IMEI؟')+'\n'+phoneLabel(p)+' · IMEI '+p.imei))return;
    busy=true;button.textContent=tr('Confirmation…','جارٍ التأكيد…');
    const controls=[...d.querySelectorAll('input,button,select,textarea')].map(el=>[el,el.disabled]);
    for(const [el] of controls)el.disabled=true;
    let committed=false,redraw=false;
    try{
      const result=await commitManualReceipt({lotId,snapshot:manualReceiptSnapshot(p),note});committed=true;
      candidate=null;
      try{await reload();}catch{
        // We already have the exact committed record and event; show those, not a stale transit row.
        state.phones=state.phones.map(phone=>phone.id===result.phone.id?result.phone:phone);
        state.events=[result.event,...state.events.filter(e=>e.id!==result.event.id)];render();
      }
      const success=tr('Réception confirmée manuellement.','تم تأكيد الاستلام يدويًا.');
      msg.textContent=success;showToast(success);redraw=true;
    }catch(e){
      const messages={'receipt-manual-access':tr('Réception réservée aux administrateurs en Algérie.','الاستلام مخصص لمسؤولي الجزائر.'),'receipt-manual-changed':tr('Le téléphone a changé ou a déjà été reçu. Actualise la liste.','تم تغيير الهاتف أو استلامه سابقًا. حدّث القائمة.'),'receipt-manual-issue':tr('Indique comment l’anomalie a été résolue.','وضح كيف تم حل المشكلة.')};
      const message=committed?tr('Réception enregistrée. Actualise la liste.','تم تسجيل الاستلام. حدّث القائمة.'):messages[e.message]||tr('Confirmation impossible : ','تعذر التأكيد: ')+e.message;
      msg.textContent=message;showToast(message,!committed);
      if(e.message==='receipt-manual-changed'){try{await reload();redraw=true;}catch{}}
    }finally{
      busy=false;
      for(const [el,wasDisabled] of controls)el.disabled=wasDisabled;
      button.textContent=tr('Confirmer manuellement','تأكيد يدوي');
      if(redraw&&state.view==='receipts'&&tab==='receive')draw();
      else if(committed)button.disabled=true;
      if(state.view!=='receipts'&&Object.hasOwn(shipmentPages,state.view))state.showShipmentPage?.(state.view,shipmentPages[state.view],false);
    }
  }
  function pick(records,options={}){
    const list=document.createElement('div');list.className='shipment-list';
    const search=field(content,tr('Rechercher modèle ou IMEI','البحث عن الطراز أو IMEI'),'search');
    const count=line(content,'');count.className='shipment-summary';
    const selected=options.selected||new Set();
    function update(){count.textContent=selected.size+' '+tr('téléphone(s) sélectionné(s)','هاتف محدد');options.onChange?.();}
    btn(content,tr('Sélectionner les résultats visibles','تحديد النتائج الظاهرة'),()=>{for(const el of list.querySelectorAll('label:not([hidden]) input')){el.checked=true;selected.add(el.value);}update();});
    btn(content,tr('Tout désélectionner','إلغاء التحديد'),()=>{selected.clear();for(const el of list.querySelectorAll('input'))el.checked=false;update();});
    for(const p of records){
      const label=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');
      input.type='checkbox';input.value=p.id;input.checked=selected.has(p.id);span.textContent=phoneLabel(p)+' · '+p.imei;label.append(input,span);list.append(label);
      input.onchange=()=>{if(input.checked)selected.add(p.id);else selected.delete(p.id);update();};
    }
    search.oninput=()=>{const key=search.value.trim().toLowerCase();for(const label of list.children)label.hidden=!label.textContent.toLowerCase().includes(key);};
    content.append(list);update();if(!records.length)line(content,tr('Aucun téléphone disponible.','لا توجد هواتف متاحة.'));
    return ()=>records.filter(p=>selected.has(p.id));
  }
  function drawTransitEditor(row,p,g){
    if(p.status!=='transit'||!['CA','DZ'].includes(workCountry())||!editablePhone(p))return;
    const target=workCountry();
    const edit=btn(row,tr('Corriger le statut','تصحيح الحالة'),()=>{
      if(busy||row.querySelector('.transit-editor'))return;
      const editor=document.createElement('div');editor.className='transit-editor';row.append(editor);edit.hidden=true;
      const label=target==='CA'?tr('Retour au stock Canada — expédition saisie par erreur','إرجاع إلى مخزون كندا — شحنة مسجلة بالخطأ'):tr('Stock Algérie — réception confirmée','مخزون الجزائر — تأكيد الاستلام');
      line(editor,label);
      if(target==='CA')line(editor,tr('Le téléphone sera retiré du lot, ses frais de transport seront retirés du total du lot et son prix de vente prévu sera remis à zéro. Les frais réels restants peuvent être corrigés ensuite.','سيتم إخراج الهاتف من الشحنة وطرح تكلفة نقله وإعادة سعر البيع المتوقع إلى الصفر. يمكن تصحيح تكلفة الشحنة المتبقية بعد ذلك.'));
      else line(editor,tr('Vérifie physiquement le téléphone avant de confirmer son arrivée.','تحقق فعليًا من الهاتف قبل تأكيد وصوله.'));
      const imei=target==='DZ'?field(editor,tr('IMEI vérifié sur le téléphone','رقم IMEI الذي تم التحقق منه')):null;if(imei){imei.inputMode='numeric';imei.maxLength=15;}
      const reason=field(editor,tr('Motif de la correction','سبب التصحيح'));reason.maxLength=300;
      const feedback=line(editor,'');feedback.setAttribute('role','alert');
      btn(editor,tr('Annuler','إلغاء'),()=>{if(!busy){editor.remove();edit.hidden=false;}});
      btn(editor,tr('Confirmer le nouveau statut','تأكيد الحالة الجديدة'),async()=>{
        if(busy)return;
        const note=reason.value.trim(),verified=imei?normalizeImei(imei.value):'';
        if(!note){feedback.textContent=tr('Indique le motif.','أدخل السبب.');return;}
        if(imei&&![p.imei,p.imei2].filter(Boolean).includes(verified)){feedback.textContent=tr('IMEI non correspondant.','رقم IMEI غير مطابق.');return;}
        if(!confirm(label+' ?'))return;
        busy=true;
        try{
          await reload();
          const fresh=state.phones.find(x=>x.id===p.id);
          const now=new Date().toISOString();
          if(workCountry()!==target||!fresh||fresh.imei!==p.imei||fresh.imei2!==p.imei2||fresh.updatedAt!==p.updatedAt)throw Error('changed');
          let phone=transitCorrection(fresh,g.id,target,workCountry(),now,note,verified);
          if(target==='DZ')phone={...phone,receiptCheckedBy:access.uid,receiptCheckedEmail:access.email||''};
          const event=eventFor(fresh,now,(target==='CA'?tr('Correction : retour au stock Canada — ','تصحيح: إرجاع إلى مخزون كندا — '):tr('Réception manuelle confirmée en Algérie — ','تأكيد استلام يدوي في الجزائر — '))+note,{shipmentId:g.id,shipmentPhase:target==='CA'?'cancelled':'received',correctionReason:note,previousStatus:'transit',newStatus:'stock',newCountry:target,previousShipmentCostCAD:Number(fresh.shipmentCostCAD||0),previousShipmentCostDZD:Number(fresh.shipmentCostDZD||0),previousLegacyShipping:String(fresh.shipping??''),...(imei?{receiptScannedImei:verified}:{}),actorUid:access.uid,actorEmail:access.email||''});
          busy=false;await save([{phone,event}],feedback);
        }catch(e){feedback.textContent=({invalid:tr('Statut ou pays incompatible.','الحالة أو البلد غير متوافق.'),imei:tr('IMEI non correspondant.','رقم IMEI غير مطابق.'),legacy:tr('Frais anciens à vérifier avant ce retour.','يجب التحقق من التكاليف السابقة قبل الإرجاع.'),changed:tr('La fiche a changé ailleurs. Actualise puis réessaie.','تم تعديل البطاقة من مكان آخر. حدّث ثم حاول مجددًا.')})[e.message]||e.message;}
        finally{busy=false;}
      },'btn btn-dark');
    },'btn btn-dark');
  }
  function drawLotPhones(section,g){
    const details=document.createElement('details');details.className='shipment-devices';details.open=expandedLots.has(g.id);
    const summary=document.createElement('summary');summary.textContent=tr('Voir les téléphones / corriger le transit','عرض الهواتف / تصحيح الشحن')+' ('+g.count+')';details.append(summary);
    details.ontoggle=()=>{if(details.open)expandedLots.add(g.id);else expandedLots.delete(g.id);};
    const search=field(details,tr('Rechercher modèle ou IMEI','البحث عن الطراز أو IMEI'),'search');
    const canBulk=access.role==='admin'&&['CA','DZ'].includes(workCountry());
    const selected=new Set(),checks=new Map(), snapshots=new Map();
    const toolbar=document.createElement('div');toolbar.className='bulk-transit-toolbar';toolbar.hidden=!canBulk;details.append(toolbar);
    const count=line(toolbar,'');count.className='bulk-transit-count';count.setAttribute('aria-live','polite');
    const selectActions=document.createElement('div');selectActions.className='bulk-transit-select-actions';toolbar.append(selectActions);
    const all=btn(selectActions,tr('Tout sélectionner (visibles)','تحديد الكل (الظاهر)'),()=>{if(busy)return;for(const [id,item] of checks)if(!item.row.hidden){selected.add(id);item.check.checked=true;}updateSelection();});
    const none=btn(selectActions,tr('Tout désélectionner','إلغاء تحديد الكل'),()=>{if(busy)return;selected.clear();for(const item of checks.values())item.check.checked=false;updateSelection();});
    const changeButton=btn(toolbar,tr('Changer le statut des sélectionnés','تغيير حالة الهواتف المحددة'),()=>openBulk(),'btn btn-dark');
    const editorHost=document.createElement('div');details.append(editorHost);
    function updateSelection(){
      count.textContent=selected.size+' / '+checks.size+' '+tr('en transit sélectionné(s)','هاتف قيد الشحن محدد');
      changeButton.disabled=!selected.size||busy;none.disabled=!selected.size;all.disabled=!checks.size;
      editorHost.replaceChildren();
    }
    function openBulk(){
      if(busy||!selected.size)return;
      editorHost.replaceChildren();
      const editor=document.createElement('div');editor.className='transit-editor bulk-transit-editor';editorHost.append(editor);
      const target=workCountry(),items=[...selected].map(id=>snapshots.get(id));
      const label=target==='CA'?tr('Retour au stock Canada','إرجاع إلى مخزون كندا'):tr('Réception confirmée en Algérie','تأكيد الاستلام في الجزائر');
      line(editor,items.length+' · '+label+' · v44');
      if(target==='CA')line(editor,tr('Les frais du lot seront annulés pour ces appareils. Les anciens frais restent dans leur devise d’origine. Les prix de vente prévus seront remis à zéro.','ستلغى رسوم الشحنة لهذه الأجهزة. تبقى التكاليف السابقة بعملتها الأصلية. ستعاد أسعار البيع المتوقعة إلى الصفر.'));
      else line(editor,tr('Vérifie physiquement chaque appareil. Saisis ou colle son IMEI vérifié ci-dessous, un numéro par appareil.','تحقق فعليًا من كل هاتف. أدخل أو الصق رقم IMEI المتحقق منه أدناه، رقم واحد لكل هاتف.'));
      const imeiInputs=new Map();
      if(target==='DZ'){
        const verification=document.createElement('div');verification.className='bulk-imei-verification';editor.append(verification);
        for(const p of items){const input=field(verification,phoneLabel(p)+' · '+p.imei);input.placeholder=tr('IMEI vérifié','رقم IMEI المتحقق منه');input.inputMode='numeric';input.maxLength=15;imeiInputs.set(p.id,input);}
      }
      const note=field(editor,tr('Motif commun de la correction','سبب التصحيح المشترك'));note.maxLength=300;
      const feedback=line(editor,'');feedback.setAttribute('role','alert');
      btn(editor,tr('Annuler','إلغاء'),()=>{if(!busy)editorHost.replaceChildren();});
      btn(editor,tr('Confirmer pour ','تأكيد لـ ')+items.length+' '+tr('téléphones','هاتف'),async()=>{
        if(busy)return;
        const reason=note.value.trim();
        if(!reason){feedback.textContent=tr('Indique le motif.','أدخل السبب.');return;}
        const selection=items.map(p=>({id:p.id,imei:p.imei,imei2:p.imei2,updatedAt:p.updatedAt,verifiedImei:imeiInputs.has(p.id)?normalizeImei(imeiInputs.get(p.id).value):''}));
        for(const item of selection)if(target==='DZ'&&![item.imei,item.imei2].filter(Boolean).includes(item.verifiedImei)){feedback.textContent=tr('IMEI non correspondant : ','رقم IMEI غير مطابق: ')+item.imei;imeiInputs.get(item.id).focus();return;}
        if(!confirm(label+' · '+items.length+' '+tr('téléphones','هاتف')+' ?'))return;
        busy=true;
        try{
          await reload();
          if(workCountry()!==target||access.role!=='admin')throw Error('invalid');
          const now=new Date().toISOString(),batchId=uuid(),plan=bulkTransitPlan(state.phones,selection,g.id,target,workCountry(),now,reason);
          const changes=plan.map(({previous:p,phone})=>{
            if(!editablePhone(p))throw Error('invalid');
            if(target==='DZ')phone={...phone,receiptCheckedBy:access.uid,receiptCheckedEmail:access.email||''};
            return {phone,event:eventFor(p,now,(target==='CA'?tr('Correction groupée : retour au stock Canada — ','تصحيح جماعي: إرجاع إلى مخزون كندا — '):tr('Réception groupée confirmée en Algérie — ','تأكيد استلام جماعي في الجزائر — '))+reason,{shipmentId:g.id,shipmentPhase:target==='CA'?'cancelled':'received',correctionBatchId:batchId,correctionReason:reason,previousStatus:'transit',newStatus:'stock',newCountry:target,previousShipmentCostCAD:Number(p.shipmentCostCAD||0),previousShipmentCostDZD:Number(p.shipmentCostDZD||0),previousLegacyShipping:String(p.shipping??''),...(target==='DZ'?{receiptScannedImei:phone.receiptScannedImei}:{}),actorUid:access.uid,actorEmail:access.email||''})};
          });
          busy=false;await save(changes,feedback);
        }catch(e){feedback.textContent=({selection:tr('Sélection invalide.','تحديد غير صالح.'),invalid:tr('Statut ou pays incompatible.','الحالة أو البلد غير متوافق.'),imei:tr('IMEI non correspondant.','رقم IMEI غير مطابق.'),legacy:tr('Certains frais anciens doivent être vérifiés avant le retour.','يجب التحقق من بعض التكاليف السابقة قبل الإرجاع.'),changed:tr('Une fiche a changé ailleurs. Actualise puis réessaie. Aucun téléphone modifié.','تم تعديل بطاقة من مكان آخر. حدّث ثم حاول مجددًا. لم يتم تعديل أي هاتف.')})[e.message]||e.message;}
        finally{busy=false;}
      },'btn btn-dark');
    }
    const list=document.createElement('div');list.className='shipment-device-list';details.append(list);
    const results=g.phoneIds.map((id,i)=>({id,phone:state.phones.find(p=>p.id===id&&p.shipmentId===g.id),originalImei:g.imeis[i]}));
    for(const {phone:p,originalImei} of results){
      const row=document.createElement('article');row.className='shipment-device-row';list.append(row);
      const heading=document.createElement('strong');heading.textContent=p?phoneLabel(p):tr('Fiche indisponible','البطاقة غير متاحة');row.append(heading);
      const imei=line(row,'IMEI : '+(p?.imei||originalImei||'—'));imei.dir='ltr';imei.className='shipment-imei';
      if(p?.imei2){const second=line(row,'IMEI 2 : '+p.imei2);second.dir='ltr';second.className='shipment-imei';}
      if(!p)continue;
      if(canBulk&&p.status==='transit'&&editablePhone(p)){const label=document.createElement('label');label.className='bulk-phone-check';const input=document.createElement('input');input.type='checkbox';label.append(input,document.createTextNode(tr('Sélectionner','تحديد')));row.prepend(label);checks.set(p.id,{row,check:input});snapshots.set(p.id,p);input.onchange=()=>{if(busy){input.checked=selected.has(p.id);return;}if(input.checked)selected.add(p.id);else selected.delete(p.id);updateSelection();};}
      if(p.handoffCheckedAt)line(row,tr('Remise contrôlée : ','تسليم متحقق: ')+dateText(p.handoffCheckedAt)+' · '+(p.handoffCheckedImei||'')+' · '+(p.handoffCheckedEmail||''));
      const status=line(row,statusText(p.status)+' · '+countryLabel(p)+(p.receiptIssue?' · '+tr('Anomalie','مشكلة')+': '+p.receiptIssue:''));status.className='shipment-device-status';
      const moneyLine=line(row,tr('Achat : ','الشراء: ')+money(p.purchasePrice,trade(p).buy)+' · '+tr('Transport : ','النقل: ')+shipmentFeeLabel(p));moneyLine.className='shipment-device-cost';
      const actions=document.createElement('div');actions.className='shipment-device-actions';row.append(actions);
      btn(actions,tr('Détails','التفاصيل'),()=>{if(!busy)openDetail(p);});
      drawTransitEditor(actions,p,g);
    }
    search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const row of list.children)row.hidden=!row.textContent.toLowerCase().includes(q);};
    toolbar.hidden=!canBulk||!checks.size;updateSelection();
    section.append(details);
  }
  function drawFeeEditor(section,g){
    if(access.role!=='admin'||!workCountry()||!g.count)return;
    const members=state.phones.filter(p=>p.shipmentId===g.id);
    const complete=members.length===g.count&&g.phoneIds.every(id=>members.some(p=>p.id===id));
    const locked=members.some(p=>p.remittanceId||p.remittanceBatchId)&&!canAccess(access,'transfers');
    if(!complete||locked){line(section,complete?tr('Correction réservée à un administrateur autorisé aux transferts.','التعديل محجوز لمسؤول مخول بالتحويلات.'):tr('Correction indisponible : certaines fiches du lot sont manquantes.','التعديل غير متاح: بعض بطاقات الشحنة مفقودة.'));return;}
    if(editingFeeLot!==g.id){btn(section,tr('Modifier les frais','تعديل تكاليف الشحن'),()=>{if(busy)return;editingFeeLot=g.id;draw();});return;}
    const editor=document.createElement('div');editor.className='shipment-fee-editor';section.append(editor);
    line(editor,tr('Ancien montant : ','المبلغ السابق: ')+shipmentFeeLabel(g));
    const wrap=document.createElement('label');wrap.className='form-field';wrap.textContent=tr('Devise du transport','عملة النقل');
    const currency=document.createElement('select');
    for(const [id,label] of [['CAD',t('CAD — Dollar canadien')],['DZD',t('DZD — Dinar algérien (DA)')]]){const opt=document.createElement('option');opt.value=id;opt.textContent=label;currency.append(opt);}
    currency.value=g.shipmentCurrency==='DZD'?'DZD':'CAD';wrap.append(currency);editor.append(wrap);
    const amount=field(editor,tr('Nouveau coût total','التكلفة الإجمالية الجديدة'),'number');amount.min='0';amount.step='0.01';amount.inputMode='decimal';amount.value=String(currency.value==='DZD'?g.shipmentCostDZD:g.shipmentCostCAD);
    const note=field(editor,tr('Motif de la correction','سبب التصحيح'));note.maxLength=160;note.required=true;
    const preview=line(editor,'');const update=()=>{preview.textContent=amount.value!==''&&Number(amount.value)>=0?tr('Environ par téléphone : ','تقريبًا لكل هاتف: ')+money(Number(amount.value)/g.count,currency.value):'';};amount.oninput=update;currency.onchange=update;update();
    if(members.some(p=>p.remittanceId))line(editor,tr('Des ventes sont déjà réglées. Cette correction recalculera leurs bénéfices sans modifier les montants reçus.','تم تسوية بعض المبيعات. سيعيد التصحيح حساب الأرباح دون تعديل الأموال المستلمة.'));
    btn(editor,tr('Annuler','إلغاء'),()=>{if(!busy){editingFeeLot='';draw();}});
    btn(editor,tr('Enregistrer les nouveaux frais','حفظ التكاليف الجديدة'),async()=>{
      if(busy)return;
      const total=amount.value,unit=currency.value,reason=note.value.trim();
      if(!reason){msg.textContent=tr('Indique le motif de la correction.','أدخل سبب التصحيح.');return;}
      try{
        // Refresh all phone records, then use the same inventory revision for the atomic update.
        // Do not overwrite received status or employee sales with stale copies.
        busy=true;await reload();
        const fresh=shipmentRecords(state.events).find(x=>x.id===g.id);
        if(!fresh||fresh.shipmentCostCAD!==g.shipmentCostCAD||fresh.shipmentCostDZD!==g.shipmentCostDZD||fresh.correctedAt!==g.correctedAt){editingFeeLot='';draw();throw Error(tr('Les frais ont changé ailleurs. Ouvre de nouveau la correction.','تم تغيير التكاليف من مكان آخر. افتح التصحيح مجددًا.'));}
        const plan=feeCorrectionPlan(state.phones,fresh,total,unit);
        if(plan.some(x=>x.phone.remittanceId||x.phone.remittanceBatchId)&&!canAccess(access,'transfers'))throw Error(tr('Autorisation de transfert nécessaire.','صلاحية التحويل مطلوبة.'));
        if(!confirm(tr('Remplacer les frais du lot : ','استبدال تكلفة الشحنة: ')+shipmentFeeLabel(fresh)+' → '+money(Number(total),unit)+' ?'))return;
        const now=new Date().toISOString(),correctionId=uuid();
        const changes=plan.map(({phone:p,shipmentCostCAD,shipmentCostDZD,shipmentCurrency})=>{
          const phone={...p,shipmentCostCAD,shipmentCostDZD,shipmentCurrency,updatedAt:now};
          const event=eventFor(p,now,tr('Correction frais expédition : ','تصحيح تكلفة الشحنة: ')+shipmentFeeLabel(p)+' → '+shipmentFeeLabel(phone)+' · '+reason,{shipmentId:g.id,shipmentPhase:'fee_corrected',correctionId,shipmentCostCAD,shipmentCostDZD,shipmentCurrency,previousShipmentCostCAD:Number(p.shipmentCostCAD||0),previousShipmentCostDZD:Number(p.shipmentCostDZD||0),reason,actorUid:access.uid,actorEmail:access.email||''});
          return {phone,event};
        });
        busy=false;
        const saved=await save(changes);
        if(saved){editingFeeLot='';draw();}
      }catch(e){msg.textContent=e.message;}
      finally{busy=false;}
    },'btn btn-dark');
  }
  function draw(){
    content.replaceChildren();d.classList.toggle('receipts-module',tab==='receive');
    for(const b of d.querySelectorAll('[data-tab]')){b.textContent=labels[b.dataset.tab];b.classList.toggle('btn-dark',tab===b.dataset.tab);b.classList.toggle('btn-outline',tab!==b.dataset.tab);}

    if(tab==='send'){
      if(workCountry()!=='CA'||access.role!=='admin'){line(content,tr('Expédition réservée aux administrateurs Canada.','الشحن مخصص لمسؤولي كندا.'));return;}
      line(content,tr('Prépare le lot, vérifie chaque boîte au moment de la remise, puis confirme le départ. Aucun téléphone ne passe en transit avant la confirmation finale.','جهز الشحنة وتحقق من كل علبة عند التسليم ثم أكد الإرسال. لا ينتقل أي هاتف إلى حالة الشحن قبل التأكيد النهائي.'));
      const heading=document.createElement('h3');heading.textContent=tr('1. Préparer le lot','١. إعداد الشحنة');content.append(heading);
      const carrier=field(content,tr('Nom du transporteur','اسم الناقل'));carrier.maxLength=120;carrier.value=handoff.carrier;carrier.oninput=()=>handoff.carrier=carrier.value;
      const currencyLabel=document.createElement('label');currencyLabel.className='form-field';currencyLabel.textContent=tr('Devise du transport','عملة النقل');const currency=document.createElement('select');
      for(const [value,label] of [['CAD',tr('CAD — Dollar canadien','CAD — دولار كندي')],['DZD',tr('DZD — Dinar algérien (DA)','DZD — دينار جزائري')]]){const option=document.createElement('option');option.value=value;option.textContent=label;currency.append(option);}
      currency.value=handoff.currency;currencyLabel.append(currency);content.append(currencyLabel);
      const amount=field(content,tr('Coût total du transport','إجمالي تكلفة النقل'),'number');amount.min='0';amount.step='0.01';amount.inputMode='decimal';amount.value=handoff.amount;amount.oninput=()=>handoff.amount=amount.value;
      const feeHint=line(content,'');feeHint.className='cash-note';
      function currencyHint(){handoff.currency=currency.value;feeHint.textContent=currency.value==='DZD'?tr('Les frais restent en DZD jusqu’au transfert d’argent. Déclare-les séparément pour éviter de les déduire deux fois.','تبقى التكاليف بالدينار حتى تحويل الأموال. سجلها بشكل منفصل لتجنب خصمها مرتين.'):tr('Les frais CAD sont intégrés au coût de revient.','تضاف تكاليف الدولار الكندي إلى التكلفة.');}currency.onchange=currencyHint;currencyHint();
      let updateControls=()=>{};
      pick(state.phones.filter(handoffEligible),{selected:handoff.selected,onChange:()=>{
        for(const id of handoff.checks.keys())if(!handoff.selected.has(id))handoff.checks.delete(id);
        if(handoff.candidate&&!handoff.selected.has(handoff.candidate.phone?.id))handoff.candidate=null;
        updateControls();
      }});
      const verify=document.createElement('section');verify.className='handoff-panel';content.append(verify);
      const title=document.createElement('h3');title.textContent=tr('2. Contrôler la remise au transporteur','٢. التحقق من التسليم للناقل');verify.append(title);
      const tally=line(verify,'');tally.className='handoff-count';tally.setAttribute('aria-live','polite');
      const progress=document.createElement('progress');progress.max=1;progress.value=0;verify.append(progress);
      const scan=btn(verify,tr('Scanner le lot en continu','مسح الشحنة بشكل متواصل'),()=>{if(!busy&&handoff.selected.size){handoff.candidate=null;updateControls();void openScanner('shipment-handoff');}},'btn btn-dark');
      const result=document.createElement('div');result.setAttribute('role','status');verify.append(result);
      const list=document.createElement('div');list.className='handoff-list';verify.append(list);
      const finish=document.createElement('section');finish.className='handoff-panel';content.append(finish);
      const endTitle=document.createElement('h3');endTitle.textContent=tr('3. Confirmer la remise et le départ','٣. تأكيد التسليم والإرسال');finish.append(endTitle);
      const attestation=line(finish,tr('Confirme uniquement quand les appareils vérifiés ont réellement été remis à la personne chargée du transport.','أكد فقط عند تسليم الأجهزة التي تم التحقق منها فعليًا للشخص المكلف بالنقل.'));attestation.className='cash-note';
      const submit=btn(finish,tr('Confirmer la remise et mettre en transit','تأكيد التسليم وبدء الشحن'),async()=>{
        if(busy)return;
        const ids=[...handoff.selected],checks=[...handoff.checks.values()],who=handoff.carrier.trim(),unit=handoff.currency,raw=handoff.amount;
        if(!who||!raw.trim()||!['CAD','DZD'].includes(unit)){handoff.notice=tr('Indique le transporteur et le coût total.','أدخل الناقل والتكلفة الإجمالية.');handoff.noticeError=true;updateControls();return;}
        let fees;try{fees=shippingShares(ids.length,Number(raw));validateHandoff(state.phones,ids,checks);}catch(e){handoff.notice=handoffError(e);handoff.noticeError=true;updateControls();return;}
        if(!confirm(tr('Confirmer la remise physique à ','تأكيد التسليم الفعلي إلى ')+who+' · '+ids.length+' · '+money(Number(raw),unit)+' ?'))return;
        busy=true;updateControls();let committed=false;
        try{
          await reload();
          if(workCountry()!=='CA'||access.role!=='admin'||state.view!=='shipments')throw Error('unavailable');
          const verified=validateHandoff(state.phones,ids,checks),now=new Date().toISOString(),shipmentId=uuid();
          const changes=verified.map(({phone:p,check},i)=>{
            const wasLocal=(p.route||'CA_CA')==='CA_CA';
            const prior=Number(p.priorCostCAD||0)+(wasLocal?Number(p.shipping||0)+Number(p.purchasePrice||0)*Number(p.transferPct||0)/100:0);
            const audit={handoffCheckedAt:check.at,handoffCheckedImei:check.imei,handoffCheckMode:check.mode||'detailed',handoffCheckedBy:access.uid,handoffCheckedEmail:access.email||'',handoffConfirmedAt:now,handoffCarrier:who};
            const phone={...p,route:'CA_DZ',rate:0,physicalCountry:'CA',status:'transit',shipmentId,carrier:who,shipmentCostCAD:unit==='CAD'?fees[i]:0,shipmentCostDZD:unit==='DZD'?fees[i]:0,shipmentCurrency:unit,priorCostCAD:prior,shippedAt:now,arrivedAt:null,shipping:wasLocal?0:Number(p.shipping||0),transferPct:0,listPrice:wasLocal?0:Number(p.listPrice||0),updatedAt:now,...audit};
            return {phone,event:eventFor(p,now,tr('Remise contrôlée au transporteur : ','تسليم متحقق للناقل: ')+who+' · '+money(fees[i],unit),{shipmentId,shipmentPhase:'sent',carrier:who,shipmentCostCAD:phone.shipmentCostCAD,shipmentCostDZD:phone.shipmentCostDZD,shipmentCurrency:unit,...audit,...(i===0?{handoffAnomalies:handoff.anomalies.slice(-100)}:{})})};
          });
          await commitInvoiceChanges(changes);committed=true;handoff=newHandoff();msg.textContent=tr('Remise enregistrée : tous les téléphones du lot sont maintenant en transit.','تم تسجيل التسليم: جميع هواتف الشحنة الآن قيد الشحن.');await reload();draw();
        }catch(e){if(committed){msg.textContent=tr('Remise enregistrée, mais actualisation impossible. Actualise la page.','تم تسجيل التسليم لكن تعذر التحديث. حدّث الصفحة.');draw();}else{handoff.notice=handoffError(e);handoff.noticeError=true;updateControls();}}
        finally{busy=false;if(tab==='send')handoffDraw?.();}
      },'btn btn-dark');
      btn(finish,tr('Vider la préparation','مسح الإعداد'),()=>{if(!busy&&confirm(tr('Effacer la préparation non enregistrée ?','مسح الإعداد غير المحفوظ؟'))){handoff=newHandoff();draw();}});
      function handoffError(e){return ({selection:tr('Sélectionne de 1 à 150 téléphones.','حدد من 1 إلى 150 هاتفًا.'),unchecked:tr('Chaque téléphone sélectionné doit être vérifié.','يجب التحقق من كل هاتف محدد.'),changed:tr('Une fiche a été modifiée : retire puis sélectionne à nouveau le téléphone et rescane-le.','تم تعديل بطاقة: ألغ تحديد الهاتف ثم حدده وامسحه مجددًا.'),unavailable:tr('Un téléphone n’est plus disponible au Canada. Vérifie la sélection.','هاتف لم يعد متاحًا في كندا. تحقق من التحديد.')})[e.message]||e.message;}
      updateControls=()=>{
        const ids=[...handoff.selected],checks=handoff.checks;
        const valid=ids.filter(id=>{try{validateHandoff(state.phones,[id],[...checks.values()]);return true;}catch{return false;}});
        tally.textContent=valid.length+' / '+ids.length+' '+tr('vérifiés · ','تم التحقق · ')+(ids.length-valid.length)+' '+tr('restants','متبقٍ');
        progress.max=Math.max(1,ids.length);progress.value=valid.length;scan.disabled=busy||!ids.length;submit.disabled=busy||!ids.length||valid.length!==ids.length||ids.length>150;
        result.replaceChildren();
        if(handoff.notice){const p=line(result,handoff.notice);p.className=handoff.noticeError?'verify-issue':'verify-ok';}
        if(handoff.candidate){
          const c=handoff.candidate,p=c.phone;
          line(result,tr('IMEI reconnu : ','تم التعرف على IMEI: ')+c.imei).className='verify-ok';
          line(result,phoneLabel(p)+' · '+(p.color||tr('Couleur non renseignée','اللون غير محدد'))+' · '+(p.condition||'—'));
          line(result,tr('Compare le modèle, la capacité, la couleur et l’état avec la boîte.','قارن الطراز والسعة واللون والحالة مع العلبة.'));
          btn(result,tr('Confirmer ce téléphone conforme','تأكيد مطابقة هذا الهاتف'),()=>{
            if(busy||!handoff.selected.has(p.id))return;
            const fresh=state.phones.find(x=>x.id===p.id);
            if(!handoffEligible(fresh)||fresh.imei!==p.imei||(fresh.imei2||'')!==(p.imei2||'')||(fresh.updatedAt||'')!==(p.updatedAt||'')){handoff.notice=handoffError(Error('changed'));handoff.noticeError=true;handoff.candidate=null;updateControls();return;}
            checks.set(p.id,{id:p.id,imei:c.imei,expectedImei:p.imei,expectedImei2:p.imei2||'',updatedAt:p.updatedAt||'',at:new Date().toISOString()});handoff.candidate=null;handoff.notice=tr('Téléphone vérifié. Scanne le suivant.','تم التحقق من الهاتف. امسح التالي.');handoff.noticeError=false;updateControls();
          },'btn btn-dark');
          btn(result,tr('Signaler une anomalie','الإبلاغ عن مشكلة'),()=>{
            const reason=prompt(tr('Décris la différence constatée :','صف الاختلاف الملحوظ:'));if(!reason?.trim())return;
            handoff.anomalies.push({at:new Date().toISOString(),imeis:[c.imei],status:'issue',note:reason.trim().slice(0,300)});handoff.candidate=null;handoff.notice=tr('Anomalie signalée. Ce téléphone reste non vérifié.','تم تسجيل مشكلة. يبقى الهاتف غير متحقق.');handoff.noticeError=true;updateControls();
          });
        }
        list.replaceChildren();
        for(const id of ids){const p=state.phones.find(x=>x.id===id),row=document.createElement('article');row.className='shipment-device-row';list.append(row);line(row,p?phoneLabel(p)+' · '+p.imei:id);line(row,valid.includes(id)?tr('Conforme — vérifié','مطابق — تم التحقق'):tr('À vérifier','للتحقق')).className=valid.includes(id)?'verify-ok':'verify-pending';if(checks.has(id))btn(row,tr('Recontrôler','إعادة التحقق'),()=>{if(!busy){checks.delete(id);updateControls();}});}
        if(handoff.anomalies.length)line(list,handoff.anomalies.length+' '+tr('anomalie(s) de contrôle — conservées lors de la confirmation du lot','مشكلة تحقق — تحفظ عند تأكيد الشحنة')).className='verify-issue';
      };
      handoffDraw=updateControls;updateControls();
    }else if(tab==='classify'){
      line(content,tr('Anciennes fiches Canada → Algérie : indique le pays réel sans créer de frais ni d’expédition fictive.','البطاقات القديمة: حدد البلد الفعلي دون إنشاء تكاليف أو شحنات وهمية.'));
      const chosen=pick(state.phones.filter(p=>['stock','reserve'].includes(p.status)&&physicalCountry(p)==='unknown'));
      for(const country of ['CA','DZ'])btn(content,country==='CA'?tr('Confirmer Canada','تأكيد كندا'):tr('Confirmer Algérie','تأكيد الجزائر'),async()=>{
        const phones=chosen();if(!phones.length||phones.length>150){msg.textContent=tr('Sélectionne de 1 à 150 téléphones.','حدد من 1 إلى 150 هاتفًا.');return;}
        if(!confirm(tr('Confirmer le pays de ces téléphones ?','تأكيد بلد هذه الهواتف؟')))return;
        const now=new Date().toISOString();await save(phones.map(p=>({phone:{...p,physicalCountry:country,updatedAt:now},event:eventFor(p,now,tr('Pays confirmé : ','تم تأكيد البلد: ')+country)})));
      });
    }else{
      const records=shipmentRecords(state.events);
      const groups=new Map(records.map(g=>[g.id,g]));
      const received=new Set(state.events.filter(e=>e.shipmentPhase==='received').map(e=>e.shipmentId+'|'+e.phoneId));

      if(tab==='receive'){
        if(workCountry()!=='DZ'){line(content,tr('Réception réservée aux comptes affectés en Algérie.','الاستلام مخصص لحسابات الجزائر.'));return;}
        const byLot=new Map();
        for(const p of state.phones.filter(p=>p.shipmentId)){if(!byLot.has(p.shipmentId))byLot.set(p.shipmentId,[]);byLot.get(p.shipmentId).push(p);}
        const mismatches=new Map();
        for(const e of state.events.filter(e=>e.type==='delivery_check'&&e.shipmentId)){if(!mismatches.has(e.shipmentId))mismatches.set(e.shipmentId,[]);mismatches.get(e.shipmentId).push(e);}
        const ids=new Set([...byLot.entries()].filter(([id,list])=>list.some(p=>p.status==='transit')||!groups.has(id)).map(([id])=>id));
        for(const g of records.filter(g=>g.count>0))ids.add(g.id);
        const lots=[...ids].map(id=>{
          const g=groups.get(id),allPhones=byLot.get(id)||[],fallback=allPhones[0],phones=allPhones.filter(p=>p.status==='transit');
          const total=g?.count||allPhones.length;
          const done=Math.min(total,g?g.phoneIds.filter(pid=>received.has(id+'|'+pid)||allPhones.some(p=>p.id===pid&&p.arrivedAt)).length:allPhones.filter(p=>p.arrivedAt||received.has(id+'|'+p.id)).length);
          const issueCount=phones.filter(p=>p.receiptIssue).length,badScans=mismatches.get(id)||[];
          return {id,g,allPhones,fallback,phones,total,done,issueCount,badScans,complete:total>0&&done>=total&&!phones.length,carrier:g?.carrier||fallback?.carrier||'—',at:g?.at||fallback?.shippedAt};
        }).filter(l=>l.total>0).sort((a,b)=>Number(b.phones.length>0)-Number(a.phones.length>0)||String(b.at||'').localeCompare(String(a.at||'')));
        const overview=document.createElement('section');overview.className='receipt-overview';overview.setAttribute('aria-label',tr('Résumé des réceptions','ملخص الاستلام'));content.append(overview);
        const kpis=[[tr('Lots en attente','شحنات منتظرة'),lots.filter(l=>l.phones.length).length,'pending'],[tr('En transit','قيد الشحن'),lots.reduce((n,l)=>n+l.phones.length,0),'transit'],[tr('Reçus','تم الاستلام'),lots.reduce((n,l)=>n+l.done,0),'received'],[tr('Anomalies ouvertes','مشكلات مفتوحة'),lots.reduce((n,l)=>n+l.issueCount,0),'issue']];
        for(const [label,value,kind] of kpis){const tile=document.createElement('div');tile.className='receipt-kpi '+kind;const small=document.createElement('span'),strong=document.createElement('strong');small.textContent=label;strong.textContent=String(value);tile.append(small,strong);overview.append(tile);}
        const controls=document.createElement('section');controls.className='receipt-toolbar';content.append(controls);
        const filters=document.createElement('div');filters.className='receipt-filters';filters.setAttribute('role','group');filters.setAttribute('aria-label',tr('Filtrer les lots','تصفية الشحنات'));controls.append(filters);
        const filterButtons=[];
        const search=field(controls,tr('Rechercher un lot','البحث عن شحنة'),'search');search.placeholder=tr('Transporteur, modèle ou IMEI','الناقل أو الطراز أو IMEI');search.value=receiptQuery;search.autocomplete='off';
        const count=line(controls,'');count.className='receipt-list-count';count.setAttribute('aria-live','polite');
        const lotList=document.createElement('div');lotList.className='receipt-lots';content.append(lotList);
        const empty=line(content,'');empty.className='receipt-empty';empty.hidden=true;
        const cards=[];
        function applyReceiptFilter(){
          let visible=0;const query=receiptQuery.trim().toLocaleLowerCase();
          for(const card of cards){const {lot,element,haystack}=card;const show=(receiptFilter==='all'||receiptFilter==='pending'&&lot.phones.length>0||receiptFilter==='complete'&&lot.complete)&&(!query||haystack.includes(query));element.hidden=!show;if(show)visible++;}
          for(const [key,b] of filterButtons)b.setAttribute('aria-pressed',String(receiptFilter===key));
          count.textContent=visible+' '+tr('lot(s) affiché(s)','شحنة معروضة');
          empty.hidden=visible!==0;empty.textContent=tr('Aucun lot correspondant.','لا توجد شحنة مطابقة.');
        }
        for(const [key,label] of [['pending',tr('À recevoir','للاستلام')],['complete',tr('Terminés','مكتملة')],['all',tr('Tous','الكل')]])filterButtons.push([key,btn(filters,label,()=>{receiptFilter=key;applyReceiptFilter();},'receipt-filter')]);
        search.oninput=()=>{receiptQuery=search.value;applyReceiptFilter();};
        for(const lot of lots){
          const {id,g,allPhones,fallback,phones,total,done,issueCount,badScans}=lot;
          const section=document.createElement('article');section.className='shipment-card receipt-lot'+(receiptLot===id?' receipt-lot-active':'');lotList.append(section);
          const haystack=[lot.carrier,dateText(lot.at),...allPhones.flatMap(p=>[phoneLabel(p),p.imei,p.imei2,p.color])].filter(Boolean).join(' ').toLocaleLowerCase();
          cards.push({lot,element:section,haystack});
          const head=document.createElement('div');head.className='receipt-lot-head';section.append(head);
          const identity=document.createElement('div');identity.className='receipt-lot-identity';head.append(identity);
          const title=document.createElement('h3');title.textContent=lot.carrier;identity.append(title);
          line(identity,dateText(lot.at)).className='receipt-lot-date';
          const badge=document.createElement('span');badge.className='receipt-status '+(lot.complete?'complete':phones.length?'pending':'neutral');badge.textContent=lot.complete?tr('Terminé','مكتملة'):phones.length?tr('En attente','بانتظار الاستلام'):tr('À vérifier','للتحقق');head.append(badge);
          const tally=document.createElement('div');tally.className='receipt-lot-tally';section.append(tally);
          const amount=document.createElement('strong');amount.textContent=done+' / '+total;const remaining=document.createElement('span');remaining.textContent=phones.length+' '+tr('restants','متبقي');tally.append(amount,document.createTextNode(' '+tr('reçus','مستلمة')),remaining);
          const progress=document.createElement('progress');progress.max=Math.max(total,1);progress.value=done;progress.setAttribute('aria-label',tr('Progression de la réception','تقدم الاستلام'));section.append(progress);
          const feeTotal=g||{shipmentCostCAD:allPhones.reduce((n,p)=>n+Number(p.shipmentCostCAD||0),0),shipmentCostDZD:allPhones.reduce((n,p)=>n+Number(p.shipmentCostDZD||0),0),shipmentCurrency:fallback?.shipmentCurrency};
          line(section,tr('Frais du lot : ','تكلفة الشحنة: ')+shipmentFeeLabel(feeTotal)).className='receipt-lot-fee';
          if(issueCount||badScans.length){const warning=line(section,issueCount+' '+tr('appareil(s) avec anomalie','هاتف به مشكلة')+' · '+badScans.length+' '+tr('contrôle(s) non conforme(s)','فحص غير مطابق'));warning.className='receipt-lot-warning';}
          if(badScans.length){const log=document.createElement('details');const heading=document.createElement('summary');heading.textContent=tr('Voir les contrôles non conformes','عرض الفحوصات غير المطابقة');log.append(heading);for(const e of badScans)line(log,dateText(e.at)+' · '+(e.scannedImeis||[]).join(' / ')+' · '+e.matchStatus);section.append(log);}
          if(phones.length&&access.role==='admin'){
            const actions=document.createElement('div');actions.className='receipt-actions';section.append(actions);
            const launch=async manualOnly=>{
              if(busy||rapidOutstanding())return;receiptLot=id;candidate=null;msg.textContent='';draw();
              await openScanner('shipment-receipt',{manualOnly});
            };
            const scan=btn(actions,tr('Scanner les boîtes','مسح العلب'),()=>launch(false),'btn btn-dark');
            scan.insertAdjacentHTML('afterbegin','<svg aria-hidden="true"><use href="#i-scan"/></svg>');
            const manual=btn(actions,tr('Saisir IMEI','إدخال IMEI'),()=>launch(true),'btn btn-outline');
            manual.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/></svg>');
          }
          if(receiptLot===id&&candidate){
            const p=state.phones.find(x=>x.id===candidate.phoneId&&x.status==='transit'&&x.shipmentId===id);
            if(p){
              const check=document.createElement('div');check.className='receipt-check';section.append(check);
              line(check,tr('IMEI reconnu — vérification physique requise','تم التعرف على IMEI — تحقق من الجهاز'));
              line(check,phoneLabel(p)+' · '+p.imei);
              line(check,tr('IMEI scanné : ','IMEI الممسوح: ')+candidate.scannedImei);
              if(p.handoffCheckedAt)line(check,tr('Contrôlé au Canada : ','تم التحقق في كندا: ')+dateText(p.handoffCheckedAt)+' · '+(p.handoffCheckedEmail||'')+' · '+(p.handoffCheckedImei||''));
              else line(check,tr('Aucun contrôle de remise enregistré (ancien lot).','لا يوجد تحقق من التسليم (شحنة قديمة).'));
              line(check,tr('Couleur attendue : ','اللون المتوقع: ')+(p.color||tr('Non renseignée','غير محدد')));
              line(check,tr('État attendu : ','الحالة المتوقعة: ')+(p.condition||tr('Non renseigné','غير محدد')));
              const condition=document.createElement('label');condition.className='form-field';condition.textContent=tr('État à la réception','حالة الهاتف عند الاستلام');
              const select=document.createElement('select');for(const [value,label] of [['',tr('Choisir après vérification','اختر بعد التحقق')],['ok',tr('IMEI, modèle, capacité, couleur et état conformes','IMEI والطراز والسعة واللون والحالة مطابقة')],['issue',tr('Anomalie constatée','مشكلة في الجهاز')]]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.append(opt);}condition.append(select);check.append(condition);
              const note=field(check,tr('Commentaire (obligatoire en cas d’anomalie)','ملاحظة (إلزامية عند وجود مشكلة)'));note.maxLength=500;note.value=p.receiptIssue||'';
              const confirmButton=btn(check,tr('Confirmer ce téléphone','تأكيد هذا الهاتف'),async()=>{
                if(busy||!select.value||!candidate)return;
                if(select.value==='issue'&&!note.value.trim()){msg.textContent=tr('Décris l’anomalie.','صف المشكلة.');return;}
                const scanned=candidate.scannedImei,ok=select.value==='ok';busy=true;
                try{await reload();const fresh=resolveReceipt(state.phones,id,[scanned]);if(fresh.error||fresh.phone.id!==p.id||fresh.phone.updatedAt!==p.updatedAt)throw Error(tr('La fiche a changé. Scanne de nouveau.','تم تعديل البطاقة. امسح من جديد.'));}catch(e){msg.textContent=e.message;busy=false;return;}busy=false;
                const now=new Date().toISOString();
                const details={receiptCheckedAt:now,receiptCheckedBy:access.uid,receiptCheckedEmail:access.email||'',receiptScannedImei:scanned,receiptIssue:ok?'':note.value.trim(),receiptNote:note.value.trim()};
                const phone={...p,...details,...(ok?{status:'stock',physicalCountry:'DZ',arrivedAt:now}:{}),updatedAt:now};
                const event=eventFor(p,now,ok?tr('Réception conforme en Algérie','استلام مطابق في الجزائر'):tr('Anomalie à la réception : ','مشكلة عند الاستلام: ')+details.receiptIssue,{shipmentId:id,shipmentPhase:ok?'received':'issue',...details});
                await save([{phone,event}]);
              },'btn btn-dark');
              confirmButton.disabled=true;select.onchange=()=>confirmButton.disabled=!select.value;
              btn(check,tr('Annuler la vérification','إلغاء التحقق'),()=>{candidate=null;draw();});
            }
          }
          if(phones.length){
            const details=document.createElement('details'),summary=document.createElement('summary');
            summary.textContent=phones.length+' '+tr('téléphone(s) en attente','هاتف بانتظار الاستلام');details.append(summary);
            details.open=!receiptCollapsed.has(id);
            details.ontoggle=()=>{if(!details.isConnected)return;if(details.open)receiptCollapsed.delete(id);else receiptCollapsed.add(id);};
            for(const p of phones){
              const row=document.createElement('div');row.className='shipment-device-row receipt-device-pending';details.append(row);
              const info=document.createElement('div');info.className='receipt-device-info';row.append(info);
              const name=document.createElement('strong');name.textContent=(p.receiptIssue?'⚠ ':'')+phoneLabel(p);info.append(name);
              const imei=line(info,'IMEI '+p.imei);imei.className='receipt-device-imei';imei.dir='ltr';
              if(p.receiptIssue)line(info,p.receiptIssue).className='receipt-lot-warning';
              const actions=document.createElement('div');actions.className='shipment-device-actions';row.append(actions);
              if(access.role==='admin'&&workCountry()==='DZ'&&!p.remittanceId&&!p.remittanceBatchId){const manual=btn(actions,tr('Confirmer manuellement','تأكيد يدوي'),()=>receiveManually(id,p,manual),'btn btn-dark receipt-manual-confirm');manual.setAttribute('aria-label',tr('Confirmer manuellement ','تأكيد يدوي ')+phoneLabel(p)+' · IMEI '+p.imei);}
              btn(actions,tr('Détails','التفاصيل'),()=>openDetail(p));
              if(editablePhone(p))btn(actions,tr('Modifier','تعديل'),()=>openEdit(p));
            }
            section.append(details);
          }else if(lot.complete)line(section,tr('Réception complète','تم استلام الشحنة كاملة')).className='receipt-complete-note';
          const completed=allPhones.filter(p=>p.status!=='transit'&&(p.arrivedAt||received.has(id+'|'+p.id)));
          if(completed.length){
            const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=completed.length+' '+tr('téléphone(s) reçu(s)','هاتف تم استلامه');details.append(summary);
            for(const p of completed){const row=document.createElement('div');row.className='shipment-device-row';line(row,phoneLabel(p)+' · '+p.imei);line(row,dateText(p.arrivedAt)+(p.receiptCheckMode==='manual_selection'?' · '+tr('Reçu manuellement','استلام يدوي'):'' )).className='receipt-lot-date';btn(row,tr('Détails','التفاصيل'),()=>openDetail(p));details.append(row);}section.append(details);
          }
        }
        applyReceiptFilter();
      }else{
        if(!records.length)line(content,tr('Aucune expédition enregistrée.','لا توجد شحنات مسجلة.'));
        for(const g of records){
          const section=document.createElement('article');section.className='shipment-card';content.append(section);
          const n=g.phoneIds.filter(id=>received.has(g.id+'|'+id)).length;
          const title=document.createElement('h3');title.textContent=g.carrier||'—';section.append(title);
          const date=line(section,dateText(g.at));date.className='shipment-card-date';
          const stats=document.createElement('div');stats.className='shipment-card-kpis';section.append(stats);
          for(const [label,value] of [[tr('Téléphones','الهواتف'),String(g.count)],[tr('Frais du lot','تكلفة الشحنة'),shipmentFeeLabel(g)],[tr('Réception','الاستلام'),n+'/'+g.count]]){const tile=document.createElement('div');const l=document.createElement('small');l.textContent=label;const v=document.createElement('strong');v.textContent=value;tile.append(l,v);stats.append(tile);}
          const progress=document.createElement('progress');progress.max=Math.max(g.count,1);progress.value=n;progress.setAttribute('aria-label',tr('Progression de réception','تقدم الاستلام'));section.append(progress);
          if(g.cancelledCount)line(section,g.cancelledCount+' '+tr('téléphone(s) retiré(s) du lot','هاتف تم إخراجه من الشحنة'));
          if(!g.count)line(section,tr('Expédition annulée — historique conservé.','شحنة ملغاة — تم حفظ السجل.'));
          if(g.correctedAt)line(section,tr('Frais corrigés le ','تم تعديل الرسوم في ')+dateText(g.correctedAt));
          drawFeeEditor(section,g);
          const audit=state.events.filter(e=>e.shipmentId===g.id&&e.shipmentPhase==='sent'&&e.handoffCheckedAt);
          if(audit.length){line(section,audit.length+' '+tr('appareil(s) contrôlé(s) à la remise au transporteur','هاتف تم التحقق منه عند التسليم للناقل'));const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=tr('Contrôles de remise et anomalies','فحوصات التسليم والمشكلات');details.append(summary);for(const e of audit){line(details,e.handoffCheckedImei+' · '+dateText(e.handoffCheckedAt)+' · '+(e.handoffCheckedEmail||''));for(const issue of e.handoffAnomalies||[])line(details,tr('Anomalie : ','مشكلة: ')+issue.imeis.join(' / ')+' · '+issue.status+(issue.note?' · '+issue.note:''));}section.append(details);}
          if(g.count)drawLotPhones(section,g);
        }
      }
    }
  }
  state.refreshHandoffOrReceipt=()=>{if(state.view==='shipments'&&tab==='send')handoffDraw?.();else if(state.view==='receipts'&&tab==='receive')draw();};
  state.getRapidScope=(origin,snapshot)=>{if(origin==='purchase-check')return state.purchaseRapidScope?.(snapshot);if(origin==='shipment-handoff')return {id:'handoff',expected:handoff.selected.size,checked:()=>handoff.checks.size};if(origin==='shipment-receipt'&&receiptLot)return {id:receiptLot,expected:snapshot.phones.filter(p=>p.shipmentId===receiptLot&&p.status==='transit').length};return null;};
  state.onRapidHandoff=async (imeis,snapshot)=>{
    if(state.view!=='shipments'||tab!=='send'||busy||workCountry()!=='CA'||access.role!=='admin')throw Error(tr('Lot non disponible.','الشحنة غير متاحة.'));
    busy=true;handoff.candidate=null;
    try{
      // Validate the physical stock again at final departure; the current list is sufficient for the preliminary scan.
      const r=handoffMatch(snapshot?.phones||state.phones,[...handoff.selected],[...handoff.checks.values()],imeis),p=r.phone,aliases=p?[p.imei,p.imei2]:imeis;
      if(r.status==='matched'){
        handoff.checks.set(p.id,{id:p.id,imei:r.imei,expectedImei:p.imei,expectedImei2:p.imei2||'',updatedAt:p.updatedAt||'',at:new Date().toISOString(),mode:'imei_only'});
        handoff.notice=tr('IMEI conforme.','IMEI مطابق.');handoff.noticeError=false;
        return {kind:'ok',message:handoff.notice,detail:phoneLabel(p)+' · '+handoff.checks.size+'/'+handoff.selected.size,aliases};
      }
      const labels={unknown:tr('IMEI absent du stock.','IMEI غير موجود في المخزون.'),ambiguous:tr('Plusieurs appareils détectés.','تم اكتشاف عدة أجهزة.'),other:tr('Téléphone absent du lot prévu.','الهاتف غير موجود في الشحنة المتوقعة.'),unavailable:tr('Téléphone indisponible au Canada.','الهاتف غير متاح في كندا.'),duplicate:tr('Téléphone déjà vérifié.','تم التحقق من الهاتف مسبقًا.')};
      handoff.notice=labels[r.status];handoff.noticeError=true;
      if(r.status!=='duplicate')handoff.anomalies.push({at:new Date().toISOString(),imeis:imeis.slice(0,2),status:r.status});
      return {kind:r.status==='duplicate'?'duplicate':'error',message:handoff.notice,detail:imeis.join(' / '),aliases};
    }finally{busy=false;rapidNeedsRender=true;}
  };
  state.previewRapidReceipt=(imeis,snapshot,scopeId)=>{
    if(!receiptLot||receiptLot!==scopeId||state.view!=='receipts'||tab!=='receive'||access.role!=='admin'||workCountry()!=='DZ')throw Error(tr('Lot non disponible.','الشحنة غير متاحة.'));
    const r=resolveReceipt(snapshot.phones,scopeId,imeis),p=r.phone;
    if(r.error){const labels={unknown:tr('IMEI absent du stock.','IMEI غير موجود في المخزون.'),ambiguous:tr('Plusieurs appareils détectés.','تم اكتشاف عدة أجهزة.'),other:tr('Téléphone absent du lot.','الهاتف ليس ضمن الشحنة.'),received:tr('Téléphone déjà réceptionné.','تم استلام الهاتف مسبقًا.'),unavailable:tr('Téléphone hors transit.','الهاتف ليس قيد الشحن.')};return {kind:r.error==='received'?'duplicate':'error',persist:r.error!=='received',status:r.error,identity:'',message:labels[r.error],detail:imeis.join(' / '),aliases:imeis};}
    if(p.receiptIssue)return {kind:'error',persist:true,status:'physical_issue',identity:p.id,message:tr('Anomalie existante : contrôle détaillé requis.','توجد مشكلة سابقة: يلزم الفحص التفصيلي.'),aliases:[p.imei,p.imei2]};
    return {kind:'ok',persist:true,status:'matched',identity:p.id,updatedAt:p.updatedAt||'',message:tr('IMEI conforme — réception non confirmée','IMEI مطابق — الاستلام غير مؤكد'),detail:phoneLabel(p),aliases:[p.imei,p.imei2]};
  };
  state.onHandoffScan=async imeis=>{
    if(state.view!=='shipments'||tab!=='send'||busy||workCountry()!=='CA'||access.role!=='admin')return;
    busy=true;handoff.candidate=null;handoffDraw?.();
    try{
      await reload();
      if(state.view!=='shipments'||tab!=='send')return;
      const result=handoffMatch(state.phones,[...handoff.selected],[...handoff.checks.values()],imeis);
      const labels={unknown:tr('IMEI inconnu : téléphone absent du stock.','IMEI غير معروف: الهاتف غير موجود في المخزون.'),ambiguous:tr('Plusieurs appareils détectés. Scanne une seule boîte.','تم اكتشاف عدة أجهزة. امسح علبة واحدة.'),other:tr('Ce téléphone ne fait pas partie du lot prévu.','الهاتف ليس ضمن الشحنة المتوقعة.'),unavailable:tr('Ce téléphone n’est plus disponible au Canada.','الهاتف غير متاح في كندا.'),duplicate:tr('Ce téléphone a déjà été vérifié.','تم التحقق من الهاتف مسبقًا.')};
      if(result.status==='matched'){handoff.candidate=result;handoff.notice='';handoff.noticeError=false;}
      else{handoff.notice=labels[result.status];handoff.noticeError=true;if(result.status!=='duplicate')handoff.anomalies.push({at:new Date().toISOString(),imeis:imeis.slice(0,2),status:result.status});}
    }catch(e){handoff.notice=e.message;handoff.noticeError=true;}finally{busy=false;handoffDraw?.();}
  };
  state.onReceiptScan=async imeis=>{
    if(state.view!=='receipts'||tab!=='receive'||!receiptLot||busy||workCountry()!=='DZ'||access.role!=='admin')return;
    busy=true;candidate=null;const lotAtStart=receiptLot;
    try{
      await reload();
      if(state.view!=='receipts'||tab!=='receive'||receiptLot!==lotAtStart)return;
      const result=resolveReceipt(state.phones,lotAtStart,imeis);
      if(result.error){
        const errors={unknown:tr('IMEI inconnu : aucun téléphone correspondant.','رقم IMEI غير معروف.'),ambiguous:tr('Plusieurs téléphones détectés : scanne un seul appareil.','تم اكتشاف عدة أجهزة: امسح جهازًا واحدًا.'),other:tr('Ce téléphone ne fait pas partie de cette expédition.','هذا الهاتف ليس ضمن هذه الشحنة.'),received:tr('Ce téléphone a déjà été réceptionné.','تم استلام هذا الهاتف مسبقًا.'),unavailable:tr('Ce téléphone n’est plus en transit.','هذا الهاتف ليس قيد الشحن.')};
        msg.textContent=errors[result.error];if(result.error!=='received'){try{await recordDeliveryMismatch(receiptLot,imeis);await reload();}catch(e){msg.textContent+=' · '+e.message;}}draw();return;
      }
      candidate={phoneId:result.phone.id,scannedImei:imeis.find(i=>[result.phone.imei,result.phone.imei2].includes(i))};
      msg.textContent=tr('Téléphone reconnu. Vérifie son état avant de confirmer.','تم التعرف على الهاتف. تحقق من حالته قبل التأكيد.');draw();
    }catch(e){msg.textContent=e.message;}finally{busy=false;}
  };
  d.querySelector('.shipment-tabs').hidden=true;
  q('[data-close-ship]').onclick=()=>state.showShipmentPage(state.view,tab,true);
  state.showShipmentPage=async(name,target,refresh=true)=>{
    if(!Object.hasOwn(shipmentPages,name))return;
    $('#shipment-host-'+name).append(d);
    if(busy)return;
    if(tab!==target){receiptLot='';candidate=null;editingFeeLot='';receiptFilter='pending';receiptQuery='';msg.textContent='';}
    tab=target;q('h2').textContent=pageName(name);
    draw();
    if(refresh)try{await reload();if(state.view===name&&!busy)draw();}catch(e){msg.textContent=e.message;}
  };
}

async function copyPhoneImei(button){
  const value=button.dataset.copyImei;if(!value)return;
  let copied=false;
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);copied=true;}}catch{}
  if(!copied){
    const field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');field.className='fiche-copy-helper';
    (button.closest('dialog')||document.body).append(field);field.select();field.setSelectionRange(0,value.length);
    try{copied=document.execCommand('copy');}catch{}finally{field.remove();}
  }
  const original=button.dataset.copyLabel||button.textContent;button.dataset.copyLabel=original;
  button.textContent=copied?boxMessage('Copié ✓','تم النسخ ✓'):boxMessage('À copier manuellement','انسخ يدويًا');
  button.classList.toggle('copy-success',copied);button.setAttribute('aria-live','polite');
  clearTimeout(button.copyTimer);button.copyTimer=setTimeout(()=>{button.textContent=original;button.classList.remove('copy-success');},1800);
}
function wire() {
  if(language==='ar'){
    for(const node of $$('[data-stock-ar]'))node.textContent=node.dataset.stockAr;
    for(const node of $$('[data-fiche-ar]'))node.textContent=node.dataset.ficheAr;
    const names={CA:'مخزون كندا',DZ:'مخزون الجزائر',transit:'قيد الشحن',unknown:'غير محدد'};
    for(const b of $$('[data-country-jump]'))b.querySelector('span').textContent=names[b.dataset.countryJump];
    for(const o of $('#country-filter').options)o.textContent=o.value?names[o.value]:'جميع البلدان';
    const chip=$('[data-filter="transit"]');chip.firstChild.textContent='قيد الشحن ';
    $('#shipment-open small').textContent='النقل والاستلام';
  }
  wireShipments();
  wireBulkPrices();
  wireStockAssignments();
  wireRemittance();
  wireManagementMenu();
  $('#check-nav-title').textContent=boxMessage('Vérification IMEI','التحقق من IMEI');$('#check-nav-subtitle').textContent=boxMessage('Contrôles et rapports','الفحوصات والتقارير');
  wireInvoiceImport();
  wireBoxScan();
  $$('[data-nav]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.nav)));
  $$('[data-finance-detail]').forEach(el=>{el.addEventListener('click',()=>showFinancialDetail(el.dataset.financeDetail));el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showFinancialDetail(el.dataset.financeDetail);}});});
  window.addEventListener('popstate',()=>setView(new URLSearchParams(location.hash.slice(1)).get('page')||'home','none'));
  for(const sel of ['#top-add','#home-add','#quick-add','#inventory-add']) $(sel).addEventListener('click',()=>openCreate());
  for(const sel of ['#home-scan','#quick-scan','#bottom-scan','#inventory-scan']) $(sel).addEventListener('click',()=>openScanner());
  $('#see-inventory').addEventListener('click',()=>setView('inventory'));
  $('#quick-export').addEventListener('click',exportJSON);
  $('#export-json').addEventListener('click',exportJSON);
  $('#export-csv').addEventListener('click',exportCSV);
  $('#import-json').addEventListener('click',()=>$('#restore-file-input').click());
  $('#restore-file-input').addEventListener('change',e=>importJSON(e.target.files?.[0]));
  $('#form-photo').addEventListener('change',e=>processPhoto(e.target.files?.[0]));
  $('#phone-form').addEventListener('submit',saveForm);
  $('#phone-form').addEventListener('invalid',event=>{const more=event.target.closest('#phone-editor-more');if(more)more.open=true;},true);
  $('#phone-dialog').addEventListener('cancel',e=>{if(state.phoneSaving)e.preventDefault();});
  $('#detail-dialog').addEventListener('cancel',e=>{if(state.detailBusy)e.preventDefault();});
  $('#phone-dialog').addEventListener('close',()=>{const id=state.editReturnDetail;state.editReturnDetail='';if(id){const p=state.phones.find(p=>p.id===id);if(p)openDetail(p);}});
  $('#sale-dialog').addEventListener('cancel',e=>{if(state.saleSaving)e.preventDefault();});
  $('#sale-dialog').addEventListener('close',()=>{const id=state.saleId;state.saleId=null;if(id){const p=state.phones.find(p=>p.id===id);if(p)openDetail(p);}});
  for(const id of [...Object.values(costFieldIds),'form-cost','form-price'])$('#'+id).addEventListener('input',()=>{const old=state.phones.find(p=>p.id===state.editingId);if(old)updateCostPreview(old,currentCorrection(old).route);});
  $('#sale-form').addEventListener('submit',saveSale);
  $('#quick-price-form').addEventListener('submit',saveQuickPrice);
  $('#quick-price-dialog').addEventListener('cancel',e=>{if(state.quickPriceSaving)e.preventDefault();});
  $('#quick-price-dialog').addEventListener('close',()=>{state.quickPrice=null;});
  $('#form-scan').addEventListener('click',()=>openScanner('form'));
  $('#form-imei').addEventListener('input',e=>{
    const imei=normalizeImei(e.target.value);
    if (isValidImei(imei)) void identifyByImei(imei);
    else {state.lookupSeq++;$('#tac-lookup-status').hidden=true;}
  });
  $$('[data-close]:not([data-close="scan-dialog"])').forEach(b=>b.addEventListener('click',()=>dialogClose(b.dataset.close)));
  $$('.modal').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)dialogClose(d.id)}));
  $('#search-input').addEventListener('input',e=>{state.query=e.target.value;renderInventory();});
  const today = localDay(new Date());
  for (const id of ['day','start','end']) $('#report-' + id).value = today;
  $('#report-month').value = today.slice(0,7);
  $('#report-controls').addEventListener('input', renderSalesReport);
  $('#report-controls').addEventListener('change', renderSalesReport);
  $('#country-filter').addEventListener('change',e=>{const previous=state.countryFilter;state.countryFilter=e.target.value;if(state.countryFilter==='transit')state.filter='transit';else if(previous==='transit'&&state.filter==='transit')state.filter='stock';renderInventory();});
  $$('[data-country-jump]').forEach(b=>b.addEventListener('click',()=>setView(({CA:'canada',DZ:'algerie',transit:'transit',unknown:'classify'})[b.dataset.countryJump]||'inventory')));
  $('#route-filter').addEventListener('change', e => { state.routeFilter=e.target.value; renderInventory(); });
  $('#brand-filter').addEventListener('change',e=>{state.brand=e.target.value;state.stockModelFilter='';renderInventory();});
  for(const [id,key] of [['stock-model-filter','stockModelFilter'],['stock-capacity-filter','stockCapacity'],['stock-condition-filter','stockCondition'],['stock-sort','stockSort'],['stock-partner-filter','stockPartner'],['stock-payment-filter','stockPayment']])$('#'+id).addEventListener('change',e=>{state[key]=e.target.value;if(key==='stockPayment'&&state.stockPayment&&state.countryFilter!=='transit')state.filter=state.stockPayment==='reserve'?'reserve':state.stockPayment==='credit'||state.stockPayment==='legacy'?'sold':'all';renderInventory();});
  $('#stock-reset').addEventListener('click',()=>{resetStockFilters(true);renderInventory();});
  $$('.filter-chip').forEach(b=>b.addEventListener('click',()=>{state.filter=b.dataset.filter;$$('.filter-chip').forEach(n=>n.classList.toggle('active',n===b));renderInventory();}));
  $('#event-filter').addEventListener('change',e=>{state.eventFilter=e.target.value;renderHistory();});
  $('#event-search').addEventListener('input',e=>{state.eventQuery=e.target.value;renderHistory();});
  document.addEventListener('click',e=>{
    const create=e.target.closest('[data-action="create"]');if(create){openCreate();return;}
    const phone=e.target.closest('[data-phone-id]');if(phone){const record=state.phones.find(p=>p.id===phone.dataset.phoneId);if(record)openDetail(record);return;}
    const action=e.target.closest('[data-detail-action]');if(action){detailAction(action.dataset.detailAction);return;}
    const copy=e.target.closest('[data-copy-imei]');if(copy){void copyPhoneImei(copy);}
  });

}

function loginScreen(){
  const target=partnerTarget(location.search),tr=boxMessage,form=$('#login-form'),email=$('#login-email'),password=$('#login-password'),google=$('#login-google'),submit=$('#login-submit'),toggle=$('#login-toggle-password'),feedback=$('#login-error'),session=$('#login-session');
  let mode='login',busy=false,finished=false;
  const actions=$$('#login-form button,#login-form input,#login-language select');
  function notice(text,kind='error'){feedback.textContent=text||'';feedback.hidden=!text;feedback.dataset.kind=kind;}
  function setBusy(value,text=''){
    busy=value;actions.forEach(el=>el.disabled=value);
    session.hidden=!value;session.querySelector('span:last-child').textContent=text||tr('Connexion en cours…','جارٍ تسجيل الدخول…');
    form.setAttribute('aria-busy',String(value));
  }
  function setMode(next,clear=true){
    mode=next;const creating=mode==='register';
    $('#login-title').textContent=target?tr('Invitation partenaire','دعوة شريك'):invited?tr('Accepter mon invitation','قبول الدعوة'):creating?tr('Créer un compte','إنشاء حساب'):tr('Bienvenue','مرحبًا');
    $('#login-description').textContent=target?tr('Connecte-toi avec l’adresse invitée (Google ou courriel et mot de passe). Tu pourras saisir ton code dans Réglages.','سجل الدخول بالبريد المدعو (Google أو البريد وكلمة المرور). يمكنك إدخال الرمز في الإعدادات.'):creating?tr('Inscrivez-vous puis confirmez votre adresse courriel.','أنشئ حسابًا ثم أكد بريدك الإلكتروني.'):tr('Connectez-vous pour gérer votre magasin.','سجل الدخول لإدارة متجرك.');
    $('#login-invitation').hidden=!invited&&!target;$('#login-dismiss-invite').hidden=!invited;$('#login-dismiss-invite').textContent=tr('Continuer sans cette invitation','المتابعة بدون هذه الدعوة');
    submit.textContent=creating?tr('Créer mon compte','إنشاء حسابي'):tr('Se connecter','تسجيل الدخول');
    $('#login-switch-label').textContent=creating?tr('Déjà un compte ?','لديك حساب بالفعل؟'):tr('Pas encore de compte ?','ليس لديك حساب؟');
    $('#login-switch').textContent=creating?tr('Se connecter','تسجيل الدخول'):tr('Créer mon compte','إنشاء حسابي');
    $('#login-password-hint').hidden=!creating;$('#login-reset').hidden=creating;password.autocomplete=creating?'new-password':'current-password';
    if(creating)password.minLength=6;else password.removeAttribute('minlength');
    password.type='password';toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-label',tr('Afficher le mot de passe','إظهار كلمة المرور'));$('#login-eye-slash').hidden=true;
    if(clear)notice('');
  }
  function errorText(error){
    if(isQuotaError(error))return syncFailureText(error);
    const texts={
      'auth/email-already-in-use':tr('Ce courriel est déjà associé à un compte. Connecte-toi ou réinitialise ton mot de passe.','هذا البريد مرتبط بحساب بالفعل. سجل الدخول أو أعد تعيين كلمة المرور.'),
      'auth/weak-password':tr('Le mot de passe doit contenir au moins 6 caractères.','يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.'),
      'auth/invalid-email':tr('Vérifie ton adresse courriel.','تحقق من بريدك الإلكتروني.'),
      'auth/network-request-failed':tr('Connexion Internet indisponible. Réessaie.','الاتصال بالإنترنت غير متاح. حاول مجددًا.'),
      'auth/popup-closed-by-user':tr('Connexion Google annulée. Tu peux réessayer.','تم إلغاء تسجيل الدخول باستخدام Google. يمكنك المحاولة مجددًا.'),
      'auth/too-many-requests':tr('Trop de tentatives. Réessaie plus tard.','محاولات كثيرة. حاول لاحقًا.')
    };return texts[error?.code]||error?.message||tr('Connexion impossible. Réessaie.','تعذر تسجيل الدخول. حاول مجددًا.');
  }
  function validate(needPassword=true){
    email.value=email.value.trim();
    if(!email.reportValidity())return false;
    return !needPassword||password.reportValidity();
  }
  setMode('login');
  toggle.onclick=()=>{if(busy)return;const show=password.type==='password';password.type=show?'text':'password';toggle.setAttribute('aria-pressed',String(show));toggle.setAttribute('aria-label',show?tr('Masquer le mot de passe','إخفاء كلمة المرور'):tr('Afficher le mot de passe','إظهار كلمة المرور'));$('#login-eye-slash').hidden=!show;};
  $('#login-switch').onclick=()=>{if(!busy)setMode(mode==='login'?'register':'login');};
  return new Promise(resolve=>{
    function complete(){finished=true;password.value='';resolve();}
    async function run(action,loading,after){
      if(busy||finished)return;
      notice('');setBusy(true,loading);
      try{await action();after();}
      catch(e){notice(errorText(e));}
      finally{if(!finished)setBusy(false);}
    }
    google.onclick=()=>run(loginGoogle,tr('Connexion Google…','تسجيل الدخول باستخدام Google…'),complete);
    $('#login-dismiss-invite').onclick=()=>{
      if(busy)return;
      dismissInvitation();setMode('login');
      run(resumeSession,tr('Vérification de la session…','جارٍ التحقق من الجلسة…'),()=>{if(access?.uid)complete();});
    };
    form.onsubmit=e=>{
      e.preventDefault();if(busy||finished||!validate())return;
      if(mode==='register')run(()=>register(email.value,password.value),tr('Création du compte…','جارٍ إنشاء الحساب…'),()=>{password.value='';setMode('login',false);notice(tr('Compte créé. Confirme ton adresse dans le courriel reçu, puis reconnecte-toi.','تم إنشاء الحساب. أكد بريدك الإلكتروني من الرسالة ثم سجل الدخول.'),'success');});
      else run(()=>login(email.value,password.value),tr('Connexion en cours…','جارٍ تسجيل الدخول…'),complete);
    };
    $('#login-reset').onclick=()=>{if(busy||!validate(false))return;run(()=>resetPassword(email.value),tr('Envoi du courriel…','جارٍ إرسال الرسالة…'),()=>notice(tr('Si un compte correspond à ce courriel, tu recevras un lien de réinitialisation.','إذا كان هناك حساب مرتبط بهذا البريد فستتلقى رابط إعادة تعيين كلمة المرور.'),'success'));};
    $('#login-verify').onclick=()=>{if(busy||!validate())return;run(()=>verifyAccount(email.value,password.value),tr('Envoi du courriel…','جارٍ إرسال الرسالة…'),()=>{password.value='';notice(tr('Courriel de vérification envoyé. Consulte aussi les indésirables.','تم إرسال رسالة التحقق. تحقق أيضًا من البريد غير المرغوب فيه.'),'success');});};
    setBusy(true,tr('Vérification de la session…','جارٍ التحقق من الجلسة…'));
    resumeSession().then(restored=>{if(restored)complete();}).catch(e=>notice(errorText(e))).finally(()=>{if(!finished)setBusy(false);});
  });
}

function syncFailureText(error){
  return isQuotaError(error)
    ?boxMessage('Quota Firebase atteint. Les données ne peuvent pas être actualisées avant la remise à zéro quotidienne.','تم بلوغ حصة Firebase. لا يمكن تحديث البيانات قبل إعادة التعيين اليومية.')
    :boxMessage('Synchronisation indisponible. Actualise manuellement lorsque la connexion revient.','المزامنة غير متاحة. حدّث يدويًا عند استعادة الاتصال.');
}
function installInventorySync(){
  const safeViews=new Set(['home','menu','operations','inventory','canada','algerie','transit','history']);
  const bar=$('#inventory-sync-bar'),status=$('#inventory-sync-status'),manual=$('#inventory-sync-retry');
  let unsubscribe=null,watchError=null;
  const allowed=()=>!document.hidden&&!document.querySelector('dialog[open]')&&!state.reloadActive&&safeViews.has(state.view);
  function update(){
    const error=state.syncError||watchError;
    bar.hidden=!safeViews.has(state.view)&&!error;
    status.textContent=state.reloadActive
      ?boxMessage('Actualisation du stock…','جارٍ تحديث المخزون…')
      :error?syncFailureText(error)
      :state.lastSyncAt?boxMessage('Actualisé à ','تم التحديث في ')+new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(state.lastSyncAt)
      :boxMessage('Stock en attente de synchronisation','المخزون بانتظار المزامنة');
    const info=state.syncInfo,reads=info?Object.values(info).reduce((sum,item)=>sum+(item.documents||0),0):null;
    if(!error&&!state.reloadActive&&reads!==null){
      status.textContent+=' · '+reads+boxMessage(' doc. lus',' وثيقة مقروءة');
      status.title=boxMessage('Lectures estimées de données pendant cette actualisation, hors règles, index, métadonnées, vérifications et autres requêtes Firebase.','تقدير قراءات البيانات أثناء هذا التحديث، باستثناء القواعد والفهارس والبيانات الوصفية وعمليات التحقق والاستعلامات الأخرى.');
    }else status.removeAttribute('title');
    bar.dataset.kind=error?'warning':'ok';
    manual.disabled=!!state.reloadActive||!!document.querySelector('dialog[open]')||!safeViews.has(state.view);
  }
  const controller=createRevisionRefresh({
    current:()=>state.inventoryVersion,allowed,
    refresh:reload,onError:error=>{state.syncError=error;update();}
  });
  function startWatch(){
    if(unsubscribe)return;
    watchError=null;
    try{
      unsubscribe=watchInventoryRevision(v=>{controller.notify(v);update();},error=>{
        unsubscribe=null;watchError=error;if(isQuotaError(error))controller.pause();update();
      });
    }catch(error){watchError=error;update();}
  }
  state.startInventoryWatch=startWatch;
  state.updateSyncStatus=update;
  state.scheduleRevisionRefresh=()=>{if(isQuotaError(state.syncError))controller.pause();update();controller.schedule();};
  manual.textContent=boxMessage('Actualiser','تحديث');
  manual.onclick=async()=>{
    if(!allowed())return;
    try{
      await reload({force:true});
      if(isQuotaError(state.syncError)){controller.pause();return;}
      startWatch();controller.resume();
    }catch(error){if(isQuotaError(error))controller.pause();update();}
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)state.scheduleRevisionRefresh?.();});
  document.addEventListener('close',()=>state.scheduleRevisionRefresh?.(),true);
  window.addEventListener('pagehide',event=>{if(!event.persisted){unsubscribe?.();controller.dispose();}});
  update();
}
async function init() {
  localizePage();
  wireCameraControls();wireRapidScanner();
  $('#scan-retry').addEventListener('click',async e=>{if(scannerStartup||rapidSession?.busy||rapidSession?.saving||rapidSession?.loading||rapidSession&&!rapidSession.snapshot)return;unlockScanAudio();const b=e.currentTarget;b.disabled=true;try{await stopScanner();await startScanner();}finally{b.disabled=false;}});
  $('#scan-photo').addEventListener('click',()=>$('#scan-image-input').click());
  $('#scan-capture-box').textContent=boxMessage('Photographier le code sur la boîte','تصوير رمز العلبة');
  $('#scan-capture-box').addEventListener('click',()=>$('#scan-box-image-input').click());
  $('#scan-box-image-input').addEventListener('change',e=>{const file=e.target.files?.[0];e.target.value='';if(file)void scanImage(file);});
  $('#scan-image-input').addEventListener('change',e=>scanImage(e.target.files?.[0]));
  const manualInput=$('#manual-imei'),manualFeedback=$('#scan-manual-feedback');
  let manualSubmitting=false;
  manualInput.addEventListener('input',()=>{manualInput.removeAttribute('aria-invalid');manualFeedback.textContent='';});
  manualInput.addEventListener('blur',()=>{if(manualInput.value&&!isValidImei(normalizeImei(manualInput.value))){manualInput.setAttribute('aria-invalid','true');manualFeedback.textContent=boxMessage('Vérifie les 15 chiffres de l’IMEI.','تحقق من أرقام IMEI الـ15.');}});
  $('#scan-manual-form').addEventListener('submit',async e=>{
    e.preventDefault();if(manualSubmitting)return;
    const imei=normalizeImei(manualInput.value),session=rapidSession;
    if(!isValidImei(imei)){manualInput.setAttribute('aria-invalid','true');manualFeedback.textContent=boxMessage('IMEI invalide : vérifie les 15 chiffres.','IMEI غير صالح: تحقق من الأرقام الـ15.');manualInput.focus();return;}
    if(session&&(session.loading||session.saving||session.busy||session.confirmed||!session.snapshot)){
      manualFeedback.textContent=boxMessage('Le lot n’est pas prêt. Attends le chargement ou réessaie.','الشحنة غير جاهزة. انتظر التحميل أو أعد المحاولة.');return;
    }
    manualSubmitting=true;const submit=e.currentTarget.querySelector('button');submit.disabled=true;
    try{
      manualInput.removeAttribute('aria-invalid');manualFeedback.textContent='';
      void unlockScanAudio();
      if(rapidEnabled()){
        if(session.queue.length>=150){manualFeedback.textContent=boxMessage('Confirme ce lot de 150 contrôles avant de poursuivre.','أكد دفعة 150 تحققًا قبل المتابعة.');return;}
        await processRapid([imei],{force:true});
        if($('#scan-dialog').open&&rapidSession===session){manualInput.value='';manualInput.focus({preventScroll:true});}
        return;
      }
      void scanBeep('ok');await stopScanner();dialogClose('scan-dialog');resolveScan(imei);
    }finally{manualSubmitting=false;submit.disabled=false;}
  });
  $('#scan-dialog').addEventListener('cancel',e=>{if(!rapidCloseAllowed())e.preventDefault();});
  $('#scan-dialog').addEventListener('close',()=>{void stopScanner();if(!rapidOutstanding())flushRapidRender();});
  window.addEventListener('beforeunload',e=>{if(rapidOutstanding()){e.preventDefault();e.returnValue='';}});
  $$('[data-close="scan-dialog"]').forEach(b=>b.addEventListener('click',()=>dialogClose('scan-dialog')));
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&$('#scan-dialog').open)stopScanner();});
  if('serviceWorker' in navigator && globalThis.isSecureContext)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>reg.update()).catch(err=>console.warn('Service worker indisponible :',err));
  $('#form-route').addEventListener('change',updateRoute);
  $('#country-correction-select').addEventListener('change',()=>{const old=state.phones.find(p=>p.id===state.editingId);const select=$('#country-correction-select');if(!old)return;try{const plan=currentCorrection(old);const oldChoice=state.correctionChoice||'';const previous=correctionRoute(old,oldChoice);if(previous.route.slice(0,2)!==plan.route.slice(0,2))$('#form-cost').value='';if(previous.route.slice(-2)!==plan.route.slice(-2))$('#form-price').value='';$('#form-cost').required=!!plan.changeBuy;$('#form-price').required=!!plan.changeSell;state.correctionChoice=select.value;$('#country-correction-warning').textContent=plan.changeBuy||plan.changeSell?boxMessage('Devise modifiée : renseigne à nouveau les montants concernés dans la bonne devise.','تم تغيير العملة: أدخل المبالغ المعنية مجددًا بالعملة الصحيحة.'):boxMessage('Correction de localisation uniquement.','تصحيح الموقع فقط.');updateRoute();}catch(e){select.value=state.correctionChoice||'';showToast(correctionError(e),true);}});
  if(shared) {
    $('.app-shell').hidden=true;
    $('.app-shell').style.display='none';
    $('#login').addEventListener('cancel',e=>e.preventDefault());
    dialogOpen('login');
    await loginScreen();
    dialogClose('login');
    watchAccess();
    if(!await openPortal(async callback=>{state.onStaffScan=callback;await openScanner('employee');}))return;
    $('.app-shell').style.removeProperty('display');
    $('.app-shell').hidden=false;
    $('.privacy-chip').setAttribute('role','button');$('.privacy-chip').tabIndex=0;$('.privacy-chip').onclick=()=>setView('team');$('.privacy-chip').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();setView('team');}};
    $('.privacy-chip').textContent=(access.name || t('Magasin partagé'))+' · '+(workCountry()==='CA'?'🇨🇦 Canada':workCountry()==='DZ'?'🇩🇿 '+boxMessage('Algérie','الجزائر'):boxMessage('Pays à définir','حدد البلد'));
    $('.sidebar-bottom').textContent=access.name || t('Session administrateur');
    const logout=document.createElement('button');
    logout.className='btn btn-outline';
    logout.textContent=t('Se déconnecter');
    logout.onclick=async()=>{ await endSession(); location.reload(); };
    $('#view-settings .page-heading').after(logout);
    if(Array.isArray(access.permissions))$('#import-json').disabled=true;
    const sync=document.createElement('button');sync.className='btn btn-outline';sync.textContent=boxMessage('Actualiser les pays pour les scans employés','تحديث البلدان لمسح الموظفين');sync.onclick=async()=>{sync.disabled=true;try{await reload();await syncCatalogCountries(state.phones);await reload();showToast(boxMessage('Catalogue actualisé.','تم تحديث الكتالوج.'));}catch(e){showToast(e.message,true);}finally{sync.disabled=false;}};logout.after(sync);
  }
  for (const button of $$('[data-create-label]')) button.onclick=()=>openLabel();
  wire();setView(new URLSearchParams(location.hash.slice(1)).get('page')||'home','replace');
  installInventorySync();
  try{await reload();if(!isQuotaError(state.syncError))state.startInventoryWatch?.();}catch(error){
    showToast(syncFailureText(error),true);
    // No automatic retry loop if the server's daily quota is exhausted.
    if(!isQuotaError(error))state.startInventoryWatch?.();
  }

}
init();

