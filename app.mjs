import { t, locale, language, localizePage } from './language.mjs';
import { openLabel } from './labels.mjs';
import { normalizeImei, isValidImei, extractImeis, money, inventorySummary, csvEncode, trade, tradeError, routes, validatePhoneDraft } from './core.mjs';
import { openPortal } from './portal.mjs';
import { access, resumeSession, watchAccess, loginGoogle, register, verifyAccount, invited, listData, commitChange, restoreData, login, logout as endSession, shared } from './store.mjs';
import { lookupDeviceByImei } from './tac.mjs';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const state = { phones: [], events: [], view: 'home', filter: 'all', query: '', brand: '', eventFilter: 'all', eventQuery: '', photo: '', editingId: null, detailId: null, saleId: null, scanner: null, scanning: false, scanningStart: false, scanOrigin: 'general', scanLocked: false, lookupSeq: 0, toastTimer: null };

function esc(input = '') { return String(input ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function dateText(raw) { if (!raw) return '—'; const d = new Date(raw); return Number.isNaN(d.valueOf()) ? '—' : new Intl.DateTimeFormat(locale, { dateStyle:'medium', timeStyle:'short' }).format(d); }
function todayDateText() { return new Intl.DateTimeFormat(locale, {day:'numeric',month:'long',year:'numeric'}).format(new Date()); }
function uuid() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function statusText(status) { return ({stock:t('En stock'),reserve:t('Réservé'),sold:t('Vendu')})[status] || status; }
function phoneLabel(phone) { return `${phone.brand} ${phone.model}${phone.capacity ? ` · ${phone.capacity}` : ''}`; }
function phoneAvatar(phone) { const src = typeof phone.photo === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(phone.photo) ? `<img src="${phone.photo}" alt="Photo du téléphone">` : '<svg><use href="#i-phone"/></svg>'; return `<span class="phone-avatar">${src}</span>`; }
function showToast(message, error = false) { const node=$('#toast'); node.textContent=message; node.classList.toggle('error',error); node.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer=setTimeout(()=>node.classList.remove('show'),3400); }
function dialogOpen(name) { const dialog=$(`#${name}`); if (!dialog.open) dialog.showModal(); }
function dialogClose(name) { const dialog=$(`#${name}`); if (dialog?.open) dialog.close(); }

async function reload() {
  const result = await listData();
  state.phones=result.phones.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  state.events=result.events.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  render();
}
function render() { renderDashboard(); renderInventory(); renderHistory(); }
function totals(values) {
  const parts = Object.entries(values).filter(([,v])=>v !== 0);
  return parts.length ? parts.map(([currency,v])=>money(v,currency)).join(' · ') : '0';
}
function updateRoute() {
  const [,buy,sell] = routes[$('#form-route').value];
  $('#buy-label').textContent = t("Prix d’achat") + ' (' + buy + ')';
  $('#ask-label').textContent = t("Prix affiché") + ' (' + sell + ')';
  $('#ship-label').textContent = t("Frais d’envoi par téléphone") + ' (' + sell + ')';
  $('#rate-field').hidden = buy === sell;
  $('#form-rate').disabled = buy === sell;
  $('#form-rate').required = buy !== sell;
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
  const profit = {CAD:0,DZD:0};
  let count = 0;
  for (const phone of state.phones) {
    if (phone.status !== 'sold') continue;
    if (mode !== 'all') {
      const date = new Date(phone.soldAt);
      if (!phone.soldAt || Number.isNaN(date.getTime())) continue;
      const key = localDay(date);
      if (key < start || key > end) continue;
    }
    const t = trade(phone);
    revenue[t.sell] += Number(phone.salePrice || 0);
    profit[t.sell] += t.profit;
    count++;
  }
  result.textContent = caption + count + (count === 1 ? t(' vente') : t(' ventes')) + t(' · Recettes ') + totals(revenue) + t(' · Marge ') + totals(profit);
}
function renderDashboard() {
  renderSalesReport();
  const summary=inventorySummary(state.phones);
  $('#stat-stock').textContent=summary.stock;
  $('#stat-reserved').textContent=summary.reserved;
  $('#stat-sold').textContent=summary.sold;
  $('#stat-value').textContent=totals(summary.costs);
  $('#stat-profit').textContent=totals(summary.profits);
  $('#today-label').textContent=todayDateText();
  const latest=state.phones.slice(0,5);
  $('#recent-phones').innerHTML=latest.length ? latest.map(phone=>`<button class="recent-item" type="button" data-phone-id="${esc(phone.id)}">${phoneAvatar(phone)}<span class="recent-info"><strong>${esc(phoneLabel(phone))}</strong><small>IMEI : ${esc(phone.imei)}</small></span><span class="recent-trail"><b>${money(phone.listPrice,trade(phone).sell)}</b><span class="status-badge ${esc(phone.status)}">${esc(statusText(phone.status))}</span></span></button>`).join('') : emptyHTML(t('Aucun téléphone enregistré'),t('Commence par scanner l’IMEI de ton premier appareil.'), true);
}
function emptyHTML(title, subtitle, addButton=false) { return `<div class="empty-state"><span class="empty-icon"><svg><use href="#i-package"/></svg></span><h3>${esc(title)}</h3><p>${esc(subtitle)}</p>${addButton ? `<button type="button" class="btn btn-dark" data-action="create"><svg><use href="#i-plus"/></svg>${t("Ajouter un téléphone")}</button>` : ''}</div>`; }
function renderInventory() {
  const summary=inventorySummary(state.phones);
  for (const [name,count] of Object.entries({all:summary.all,stock:summary.stock,reserve:summary.reserved,sold:summary.sold})) $(`#count-${name}`).textContent=count;
  const brandNode=$('#brand-filter'); const oldBrand=state.brand;
  const brands=[...new Set(state.phones.map(p=>p.brand).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  brandNode.innerHTML=`<option value="">${t("Toutes les marques")}</option>`+brands.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('');
  if (brands.includes(oldBrand)) brandNode.value=oldBrand; else state.brand='';
  const query=state.query.trim().toLocaleLowerCase('fr');
  const list=state.phones.filter(p => (!state.routeFilter || (p.route || 'CA_CA') === state.routeFilter) && (state.filter==='all'||p.status===state.filter) && (!state.brand||p.brand===state.brand) && (!query||[p.imei,p.imei2,p.brand,p.model,p.capacity,p.color,p.serial,p.supplier,p.location].some(v=>String(v||'').toLocaleLowerCase('fr').includes(query))));
  $('#inventory-count').textContent=language==='ar' ? 'عدد الهواتف المطابقة: '+list.length : `${list.length} téléphone${list.length===1?'':'s'} trouvé${list.length===1?'':'s'}`;
  $('#inventory-list').innerHTML=list.length ? list.map(p=>`<button class="inventory-item" type="button" data-phone-id="${esc(p.id)}">${phoneAvatar(p)}<span class="inventory-info"><strong>${esc(phoneLabel(p))}</strong><small>IMEI : ${esc(p.imei)}${p.color?' · '+esc(p.color):''}</small></span><span class="status-badge ${esc(p.status)}">${esc(statusText(p.status))}</span><span class="inventory-price"><strong>${money(p.status==='sold' ? p.salePrice : p.listPrice,trade(p).sell)}</strong><small>${p.status==='sold'?t('Vendu à'):t('Prix affiché')}</small></span><svg class="inventory-chevron"><use href="#i-chevron"/></svg></button>`).join('') : emptyHTML(t('Aucun résultat'),state.phones.length ? t('Essaie un autre filtre ou une autre recherche.') : t('Ton stock est vide pour le moment.'),!state.phones.length);
}
function eventSummary(value) {
  if (language === 'ar' && value.startsWith('Vendu ')) return 'تم البيع بمبلغ ' + value.slice(6);
  return t(value);
}
function renderHistory() {
  const titles={entree:t('Entrée en stock'),vente:t('Vente enregistrée'),reservation:'Téléphone réservé',retour:t('Retour en stock'),modification:t('Fiche modifiée'),suppression:'Fiche supprimée'};
  const query=state.eventQuery.toLocaleLowerCase('fr').trim();
  const events=state.events.filter(e=>(state.eventFilter==='all'||e.type===state.eventFilter)&&(!query||[e.brand,e.model,e.imei,e.summary].some(v=>String(v||'').toLocaleLowerCase('fr').includes(query))));
  $('#history-list').innerHTML=events.length ? events.map(e=>`<div class="history-entry"><span class="event-icon ${esc(e.type)}"><svg><use href="#i-${e.type==='vente'?'check':e.type==='suppression'?'trash':e.type==='modification'?'edit':e.type==='entree'?'plus':'history'}"/></svg></span><div class="history-info"><strong>${esc(t(titles[e.type] || e.type))} — ${esc(`${e.brand} ${e.model}`)}</strong><small>IMEI ${esc(e.imei)}${e.summary?' · '+esc(eventSummary(e.summary)):''}</small></div><span class="event-at">${esc(dateText(e.at))}</span></div>`).join('') : emptyHTML(t('Aucun mouvement'),t('Les entrées, réservations et ventes apparaîtront ici.'));
}
function setView(name) {
  state.view=name;
  $$('.view').forEach(node => node.hidden=node.id!==`view-${name}`);
  $$('[data-nav]').forEach(node=>{node.classList.toggle('active',node.dataset.nav===name); if (node.dataset.nav===name) node.setAttribute('aria-current','page'); else node.removeAttribute('aria-current');});
  const breadcrumbs={home:t('Vue d’ensemble'),inventory:t('Inventaire'),history:t('Mouvements'),settings:t('Paramètres')};
  $('#breadcrumb').innerHTML=`Stock IMEI <span> / </span> ${breadcrumbs[name]}`;
  window.scrollTo({top:0,behavior:'instant'});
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

function openCreate(imei='', imei2='') {
  state.editingId=null; state.photo=''; state.lookupSeq++;
  $('#tac-lookup-status').hidden=true;
  $('#phone-form').reset();$('#form-id').value='';$('#form-route').disabled=false;updateRoute();
  $('#phone-dialog-title').textContent=t('Ajouter un téléphone');$('#phone-submit').textContent=t('Enregistrer le téléphone');
  $('#form-imei').readOnly=false;
  $('#form-imei').value=imei;$('#form-imei2').value=imei2;
  $('#photo-preview').hidden=true;$('#photo-label').textContent=t('Ajouter une photo du téléphone');
  clearFormError(); dialogOpen('phone-dialog');
  if (imei) void identifyByImei(imei);
  else setTimeout(()=>$('#form-imei').focus(),50);
}
function openEdit(phone) {
  state.editingId=phone.id;state.photo=phone.photo||'';state.lookupSeq++;
  $('#tac-lookup-status').hidden=true;
  $('#phone-form').reset();
  for(const [id,key] of Object.entries({imei:'imei',imei2:'imei2',brand:'brand',model:'model',capacity:'capacity',color:'color',condition:'condition',serial:'serial',cost:'purchasePrice',price:'listPrice',supplier:'supplier',location:'location',notes:'notes'})) $(`#form-${id}`).value=phone[key]??'';
  $('#form-route').value=phone.route || 'CA_CA';
  $('#form-route').disabled=phone.status==='sold';
  $('#form-rate').value=phone.rate ?? '';
  $('#form-transfer').value=phone.transferPct ?? '';
  $('#form-shipping').value=phone.shipping ?? '';
  updateRoute();
  $('#form-id').value=phone.id;
  $('#phone-dialog-title').textContent=t('Modifier la fiche');$('#phone-submit').textContent=t('Enregistrer les modifications');
  // IMEI can be corrected on edit, with global duplicate validation.
  $('#form-imei').readOnly=false;
  $('#photo-preview').hidden=!state.photo;
  if (state.photo) $('#photo-preview').src=state.photo;
  $('#photo-label').textContent=state.photo?t('Modifier la photo'):t('Ajouter une photo du téléphone');
  clearFormError();dialogOpen('phone-dialog');
}
async function saveForm(event) {
  event.preventDefault();
  const draft={route:formValue('route'),rate:formValue('route')==='CA_DZ'?Number(formValue('rate')):1,transferPct:Number(formValue('transfer')),shipping:Number(formValue('shipping')),imei:normalizeImei(formValue('imei')),imei2:normalizeImei(formValue('imei2')),brand:formValue('brand'),model:formValue('model'),capacity:formValue('capacity'),color:formValue('color'),condition:formValue('condition'),serial:formValue('serial'),purchasePrice:Number(formValue('cost')||0),listPrice:Number(formValue('price')||0),supplier:formValue('supplier'),location:formValue('location'),notes:formValue('notes'),photo:state.photo};
  const error=validatePhoneDraft(draft,state.phones,state.editingId);
  if(error){$('#form-error').hidden=false;$('#form-error').textContent=error;$('#form-error').scrollIntoView({block:'nearest'});return;}
  const old=state.phones.find(p=>p.id===state.editingId);
  const now=new Date().toISOString();
  const phone={...(old||{}),...draft,id:old?.id||uuid(),status:old?.status||'stock',createdAt:old?.createdAt||now,updatedAt:now};
  const evt={id:uuid(),phoneId:phone.id,type:old?'modification':'entree',at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary:old?'Données de la fiche mises à jour':'Ajout au stock'};
  const button=$('#phone-submit');button.disabled=true;
  try{await commitChange(phone,evt);dialogClose('phone-dialog');await reload();showToast(old?t('Téléphone modifié.'):t('Téléphone ajouté au stock.'));}
  catch(e){$('#form-error').hidden=false;$('#form-error').textContent=e?.name==='ConstraintError'?t('Cet IMEI est déjà enregistré.'):`${t("Erreur de sauvegarde : ")}${e.message}`;}
  finally{button.disabled=false;}
}
function openDetail(phone) {
  state.detailId=phone.id;
  $('#detail-title').textContent=t('Détails du téléphone');
  const fields=[[t('IMEI principal'),`<span class="detail-imei">${esc(phone.imei)}<button class="copy-imei" data-copy-imei="${esc(phone.imei)}" type="button">${t("Copier")}</button></span>`],[t('IMEI secondaire'),esc(phone.imei2||'—')],[t('Numéro de série'),esc(phone.serial||'—')],[t('Capacité'),esc(phone.capacity||'—')],[t('Couleur'),esc(phone.color||'—')],[t('État'),esc(({neuf:t('Neuf'),occasion:t('Occasion'),reconditionne:t('Reconditionné')})[phone.condition]||'—')],[t('Trajet'),routes[phone.route || 'CA_CA'][0]],[t('Prix d’achat'),money(phone.purchasePrice,trade(phone).buy)],...(phone.route==='CA_DZ'?[[t('Change'),esc(phone.rate)+' DZD / CAD']]:[]),[t('Commission de transfert'),money(trade(phone).transfer,trade(phone).sell)],[t('Frais d’envoi'),money(phone.shipping,trade(phone).sell)],[t('Coût de revient'),money(trade(phone).cost,trade(phone).sell)],...(phone.status==='sold'?[[t('Marge'),money(trade(phone).profit,trade(phone).sell)]]:[]),[t('Prix affiché'),money(phone.listPrice,trade(phone).sell)],[t('Prix de vente réel'),phone.status==='sold'?money(phone.salePrice,trade(phone).sell):'—'],[t('Fournisseur'),esc(phone.supplier||'—')],[t('Emplacement'),esc(phone.location||'—')],[t('Ajouté le'),esc(dateText(phone.createdAt))]];
  const timeline=state.events.filter(e=>e.phoneId===phone.id).slice(0,5);
  $('#detail-content').innerHTML=`<div class="detail-hero"><span class="detail-image">${phone.photo && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(phone.photo)?`<img alt="${t("Téléphone")}" src="${phone.photo}">`:'<svg><use href="#i-phone"/></svg>'}</span><div><h3>${esc(phoneLabel(phone))}</h3><span class="status-badge ${esc(phone.status)}">${esc(statusText(phone.status))}</span><br><small>${esc(phone.color||'')} ${phone.condition?'· '+esc(phone.condition):''}</small></div></div><div class="detail-grid">${fields.map(([label,value])=>`<div class="detail-cell"><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>${phone.notes?`<div class="detail-cell" style="margin-top:23px"><small>${t("Notes")}</small><strong class="detail-notes">${esc(phone.notes)}</strong></div>`:''}${timeline.length?`<div class="detail-cell" style="margin-top:23px"><small>${t("Derniers mouvements")}</small>${timeline.map(e=>`<p style="font-size:11px;margin:6px 0;color:#52646b">${esc(dateText(e.at))} · ${esc(eventSummary(e.summary||e.type))}</p>`).join('')}</div>`:''}`;
  $('#detail-actions').innerHTML=`<button type="button" class="btn btn-outline" data-detail-action="edit"><svg><use href="#i-edit"/></svg>${t("Modifier")}</button>${phone.status==='stock'?`<button type="button" class="btn btn-outline" data-detail-action="reserve">${t("Réserver")}</button>`:''}${phone.status==='reserve'||phone.status==='sold'?`<button type="button" class="btn btn-outline" data-detail-action="return">${t("Remettre en stock")}</button>`:''}${phone.status!=='sold'?`<button type="button" class="btn btn-dark" data-detail-action="sell">${t("Vendre")}</button>`:''}<button type="button" class="btn btn-danger" data-detail-action="delete" title="${t("Supprimer cette fiche")}"><svg><use href="#i-trash"/></svg></button>`;
  const actions = document.createElement('div');
  actions.className = 'label-actions';
  for (const [index, imei] of [phone.imei, phone.imei2].entries()) {
    if (!imei) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline';
    button.textContent = t('Code-barres / QR · IMEI ') + (index+1);
    button.onclick = () => openLabel(imei, phoneLabel(phone));
    actions.append(button);
  }
  $('#detail-content .detail-hero').after(actions);
  dialogOpen('detail-dialog');
}
async function updateStatus(phone,newStatus,type,summary,extra={}) {
  const now=new Date().toISOString();const updated={...phone,...extra,status:newStatus,updatedAt:now};
  const evt={id:uuid(),phoneId:phone.id,type,at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary};
  await commitChange(updated,evt);dialogClose('detail-dialog');await reload();showToast(eventSummary(summary));
}
async function detailAction(action) {
  const phone=state.phones.find(p=>p.id===state.detailId);if(!phone)return;
  try{
    if(action==='edit'){dialogClose('detail-dialog');openEdit(phone);}
    if(action==='reserve'){await updateStatus(phone,'reserve','reservation','Téléphone réservé');}
    if(action==='return'){
      if(phone.status==='sold'&&!window.confirm(t('Confirmer le retour en stock ? La vente précédente restera dans l’historique.')))return;
      await updateStatus(phone,'stock','retour','Remis en stock',{salePrice:null,saleCustomer:'',sellerUid:null,soldAt:null});
    }
    if(action==='sell'){
      $('#actual-label').textContent=t("Prix de vente réel") + ' ('+trade(phone).sell+')';state.saleId=phone.id;$('#sale-form').reset();$('#sale-phone-label').textContent=`${phoneLabel(phone)} · IMEI ${phone.imei}`;$('#sale-price').value=phone.listPrice||'';$('#sale-error').hidden=true;dialogClose('detail-dialog');dialogOpen('sale-dialog');
    }
    if(action==='delete'){
      if(!window.confirm(language==='ar' ? `حذف بطاقة ${phone.brand} ${phone.model} (IMEI ${phone.imei}) نهائيًا؟ ستُسجّل العملية في السجل.` : `Supprimer définitivement la fiche ${phone.brand} ${phone.model} (IMEI ${phone.imei}) ? Cette suppression restera inscrite dans l’historique.`))return;
      const now=new Date().toISOString();await commitChange(phone,{id:uuid(),phoneId:phone.id,type:'suppression',at:now,brand:phone.brand,model:phone.model,imei:phone.imei,summary:'Fiche supprimée'},true);
      dialogClose('detail-dialog');await reload();showToast(t('Fiche supprimée.'));
    }
  } catch(error){showToast(error?.message||t('Une erreur est survenue.'),true);}
}
async function saveSale(event) {
  event.preventDefault();
  const phone=state.phones.find(p=>p.id===state.saleId);if(!phone)return;
  const price=Number($('#sale-price').value);
  if(!Number.isFinite(price)||price<0){$('#sale-error').textContent=t('Indique un prix de vente valide.');$('#sale-error').hidden=false;return;}
  const button=$('#sale-form button[type="submit"]');button.disabled=true;
  try{
    await updateStatus(phone,'sold','vente',`Vendu ${money(price,trade(phone).sell)}`,{salePrice:price,sellerUid:null,saleCustomer:$('#sale-customer').value.trim(),soldAt:new Date().toISOString()});
    dialogClose('sale-dialog');
  }catch(error){$('#sale-error').textContent=error.message;$('#sale-error').hidden=false;}
  finally{button.disabled=false;}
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
function exportJSON() {
  const payload={schemaVersion:1,app:'Stock IMEI',exportedAt:new Date().toISOString(),phones:state.phones,events:state.events};
  download(JSON.stringify(payload,null,2),'application/json',`sauvegarde-stock-imei-${new Date().toISOString().slice(0,10)}.json`);
  showToast(t('Sauvegarde créée. Conserve-la en lieu sûr.'));
}
function exportCSV() {
  const header=['IMEI','IMEI 2',t('Marque'),t('Modèle'),t('Capacité'),t('Couleur'),t('État'),t('Statut'),t('Trajet'),t('Devise achat'),t('Devise vente'),t('Taux DZD/CAD'),t('Commission %'),t('Envoi (devise vente)'),t('Coût de revient'),t('Marge réalisée'),t('Prix achat'),t('Prix affiché'),t('Prix vendu'),t('Série'),t('Fournisseur'),t('Emplacement'),t('Notes'),t('Date ajout'),t('Date vente')];
  const rows=state.phones.map(p=>[p.imei,p.imei2,p.brand,p.model,p.capacity,p.color,p.condition,statusText(p.status),routes[p.route || 'CA_CA'][0],trade(p).buy,trade(p).sell,p.route==='CA_DZ'?p.rate:'',p.transferPct||0,p.shipping||0,trade(p).cost.toFixed(2),p.status==='sold'?trade(p).profit.toFixed(2):'',p.purchasePrice,p.listPrice,p.salePrice,p.serial,p.supplier,p.location,p.notes,p.createdAt,p.soldAt]);
  download('\ufeff'+csvEncode([header,...rows]),'text/csv;charset=utf-8',`inventaire-imei-${new Date().toISOString().slice(0,10)}.csv`);showToast(t('Inventaire CSV exporté.'));
}
async function importJSON(file) {
  if(!file)return;
  try {
    if(file.size>75*1024*1024)throw Error(t('Le fichier est trop volumineux.'));
    const raw=JSON.parse(await file.text());
    if(raw?.schemaVersion!==1||!Array.isArray(raw.phones)||!Array.isArray(raw.events))throw Error(t('Format de sauvegarde non reconnu.'));
    const imeis=new Set(),ids=new Set(),eventIds=new Set();
    for(const p of raw.phones) {
      if(!p||typeof p!=='object'||!p.id||!isValidImei(p.imei)||!['stock','reserve','sold'].includes(p.status)||typeof p.brand!=='string'||typeof p.model!=='string')throw Error(t('La sauvegarde contient un téléphone invalide.'));
      if(tradeError(p))throw Error(tradeError(p));
      if(ids.has(p.id))throw Error(t('Identifiants dupliqués dans la sauvegarde.'));ids.add(p.id);
      for(const value of [p.imei,p.imei2].filter(Boolean)) {if(!isValidImei(value)||imeis.has(value))throw Error(t('IMEI invalide ou dupliqué dans la sauvegarde.'));imeis.add(value);}
      if(p.photo && (typeof p.photo !=='string'||!/^data:image\/(jpeg|jpg|png|webp);base64,/.test(p.photo)))throw Error(t('Photo invalide.'));
    }
    for(const e of raw.events){if(!e||typeof e!=='object'||!e.id||typeof e.at!=='string'||eventIds.has(e.id))throw Error(t('Historique invalide.'));eventIds.add(e.id);}
    if(!window.confirm(language==='ar' ? `استعادة ${raw.phones.length} هاتف و${raw.events.length} حركة؟ سيتم استبدال بيانات المخزون الحالي.` : `Restaurer ${raw.phones.length} téléphones et ${raw.events.length} mouvements ? Toutes les données du stock ouvert seront remplacées.`))return;
    await restoreData(raw.phones,raw.events);await reload();setView('inventory');showToast(t('Sauvegarde restaurée avec succès.'));
  }catch(error){showToast(`${t("Importation impossible : ")}${error.message}`,true);}
  finally{$('#restore-file-input').value='';}
}

function scanStatus(text, error=false) { const msg=$('#scan-message');msg.textContent=text;msg.style.color=error?'#c85f52':'#78919a'; }
let scannerLibPromise;
function tryScript(url) {return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=url;script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error(t('Chargement impossible')))};document.head.appendChild(script);});}
async function loadScannerLib() {
  if(globalThis.Html5Qrcode)return;
  if(!scannerLibPromise)scannerLibPromise=(async()=>{
    const urls=['https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js','https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'];
    for(const url of urls){try{await tryScript(url);if(globalThis.Html5Qrcode)return;}catch{ /* Try second source. */ }}
    throw Error(t('Le module de scan n’est pas accessible. Vérifie ta connexion Internet.'));
  })();
  try{await scannerLibPromise;}catch(e){scannerLibPromise=null;throw e;}
}
function makeScanner() {
  const formats=globalThis.Html5QrcodeSupportedFormats;
  return new globalThis.Html5Qrcode('scanner-viewport', {formatsToSupport:[formats.QR_CODE,formats.DATA_MATRIX,formats.CODE_128,formats.CODE_39,formats.PDF_417,formats.EAN_13]},false);
}
async function stopScanner() {
  state.scanLocked=true;
  const instance=state.scanner;
  state.scanner=null;state.scanning=false;state.scanningStart=false;
  if(!instance)return;
  try{if(instance.isScanning)await instance.stop();}catch{/* Already stopped */}
  try{instance.clear();}catch{/* Element may have been detached. */}
}
async function openScanner(origin='general') {
  state.scanOrigin=origin;state.scanLocked=false;$('#manual-imei').value='';dialogOpen('scan-dialog');
  await startScanner();
}
async function startScanner() {
  if(state.scanning||state.scanningStart)return;
  state.scanLocked=false;state.scanningStart=true;
  scanStatus(t('Initialisation de la caméra…'));
  try{
    if(!globalThis.isSecureContext)throw Error(t('Le scanner nécessite une adresse HTTPS.'));
    if(!navigator.mediaDevices?.getUserMedia)throw Error(t('La caméra n’est pas accessible dans ce navigateur. Essaie Safari.'));
    await loadScannerLib();
    if(!$('#scan-dialog').open){state.scanningStart=false;return;}
    // Ensure previous instance has released the camera.
    if(state.scanner)await stopScanner();
    state.scanLocked=false;
    const scanner=makeScanner();state.scanner=scanner;
    const config={fps:10,qrbox:(w,h)=>({width:Math.max(160,Math.min(290,Math.round(w*.85))),height:Math.max(100,Math.min(185,Math.round(h*.7)))}),disableFlip:true};
    try{await scanner.start({facingMode:'environment'},config,onCodeFound,()=>{});}
    catch(error){
      const cameras=await globalThis.Html5Qrcode.getCameras();
      if(!cameras?.length)throw error;
      const rear=cameras.find(c=>/back|rear|arrière|environment/i.test(c.label))||cameras[cameras.length-1];
      await scanner.start(rear.id,config,onCodeFound,()=>{});
    }
    state.scanning=true;scanStatus(t('Cadre le code IMEI sur la boîte du téléphone.'));
  }catch(error){scanStatus(`${error.message||t('Impossible de lancer le scanner.')}${t(" Tu peux entrer l’IMEI manuellement ou scanner une photo.")}`,true);}
  finally{state.scanningStart=false;}
}
async function onCodeFound(raw) {
  if(state.scanLocked)return;
  const found=extractImeis(raw);
  if(!found.length){scanStatus(t('Code détecté, mais aucun IMEI de 15 chiffres valide trouvé. Essaie le code marqué « IMEI ».'),true);return;}
  state.scanLocked=true;
  await stopScanner();dialogClose('scan-dialog');
  resolveScan(found[0],found[1]||'');
}
function resolveScan(imei,imei2='') {
  if(!isValidImei(imei)){scanStatus(t('IMEI invalide. Vérifie les 15 chiffres.'),true);showToast(t('IMEI invalide. Vérifie les 15 chiffres.'),true);return;}
  if(state.scanOrigin==='form') {
    $('#form-imei').value=imei;if(imei2)$('#form-imei2').value=imei2;
    void identifyByImei(imei);
    showToast(t('IMEI ajouté dans la fiche.'));return;
  }
  const scanned=[imei,imei2].filter(Boolean);
  const existing=state.phones.find(p=>[p.imei,p.imei2].some(v=>v&&scanned.includes(v)));
  if(existing){openDetail(existing);showToast(t('Téléphone déjà présent dans le stock.'));}
  else{openCreate(imei,imei2);showToast(t('Nouvel IMEI détecté : complète sa fiche.'));}
}
async function scanImage(file) {
  if(!file)return;
  try{
    scanStatus(t('Analyse de la photo…'));
    await loadScannerLib();
    await stopScanner();
    const scanner=makeScanner();state.scanner=scanner;
    const result=await scanner.scanFile(file,true);
    const found=extractImeis(result);
    if(found.length){await stopScanner();dialogClose('scan-dialog');resolveScan(found[0],found[1]||'');}
    else{scanStatus(t('Aucun IMEI valide sur cette photo. Prends une photo plus nette du code IMEI.'),true);}
  }catch(error){scanStatus(`${t("Impossible de lire le code sur cette photo : ")}${error?.message||t('réessaie')}.`,true);}
  finally{$('#scan-image-input').value='';}
}
function wire() {
  $$('[data-nav]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.nav)));
  for(const sel of ['#top-add','#home-add','#quick-add','#inventory-add']) $(sel).addEventListener('click',()=>openCreate());
  for(const sel of ['#home-scan','#quick-scan','#bottom-scan']) $(sel).addEventListener('click',()=>openScanner());
  $('#see-inventory').addEventListener('click',()=>setView('inventory'));
  $('#quick-export').addEventListener('click',exportJSON);
  $('#export-json').addEventListener('click',exportJSON);
  $('#export-csv').addEventListener('click',exportCSV);
  $('#import-json').addEventListener('click',()=>$('#restore-file-input').click());
  $('#restore-file-input').addEventListener('change',e=>importJSON(e.target.files?.[0]));
  $('#form-photo').addEventListener('change',e=>processPhoto(e.target.files?.[0]));
  $('#phone-form').addEventListener('submit',saveForm);
  $('#sale-form').addEventListener('submit',saveSale);
  $('#form-scan').addEventListener('click',()=>openScanner('form'));
  $('#form-imei').addEventListener('input',e=>{
    const imei=normalizeImei(e.target.value);
    if (isValidImei(imei)) void identifyByImei(imei);
    else {state.lookupSeq++;$('#tac-lookup-status').hidden=true;}
  });
  $('#scan-retry').addEventListener('click',async()=>{await stopScanner();await startScanner();});
  $('#scan-photo').addEventListener('click',()=>$('#scan-image-input').click());
  $('#scan-image-input').addEventListener('change',e=>scanImage(e.target.files?.[0]));
  $('#scan-manual-form').addEventListener('submit',async e=>{e.preventDefault();const imei=normalizeImei($('#manual-imei').value);if(!isValidImei(imei)){scanStatus(t('IMEI invalide : 15 chiffres avec clé de contrôle correcte.'),true);return;}await stopScanner();dialogClose('scan-dialog');resolveScan(imei);});
  $('#scan-dialog').addEventListener('close',stopScanner);
  $$('[data-close]').forEach(b=>b.addEventListener('click',()=>dialogClose(b.dataset.close)));
  $$('.modal').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)dialogClose(d.id)}));
  $('#search-input').addEventListener('input',e=>{state.query=e.target.value;renderInventory();});
  const today = localDay(new Date());
  for (const id of ['day','start','end']) $('#report-' + id).value = today;
  $('#report-month').value = today.slice(0,7);
  $('#report-controls').addEventListener('input', renderSalesReport);
  $('#report-controls').addEventListener('change', renderSalesReport);
  $('#route-filter').addEventListener('change', e => { state.routeFilter=e.target.value; renderInventory(); });
  $('#brand-filter').addEventListener('change',e=>{state.brand=e.target.value;renderInventory();});
  $$('.filter-chip').forEach(b=>b.addEventListener('click',()=>{state.filter=b.dataset.filter;$$('.filter-chip').forEach(n=>n.classList.toggle('active',n===b));renderInventory();}));
  $('#event-filter').addEventListener('change',e=>{state.eventFilter=e.target.value;renderHistory();});
  $('#event-search').addEventListener('input',e=>{state.eventQuery=e.target.value;renderHistory();});
  document.addEventListener('click',e=>{
    const create=e.target.closest('[data-action="create"]');if(create){openCreate();return;}
    const phone=e.target.closest('[data-phone-id]');if(phone){const record=state.phones.find(p=>p.id===phone.dataset.phoneId);if(record)openDetail(record);return;}
    const action=e.target.closest('[data-detail-action]');if(action){detailAction(action.dataset.detailAction);return;}
    const copy=e.target.closest('[data-copy-imei]');if(copy){navigator.clipboard?.writeText(copy.dataset.copyImei).then(()=>showToast(t('IMEI copié.'))).catch(()=>showToast(t('Copie impossible.'),true));}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden && $('#scan-dialog').open)stopScanner();});
}
async function init() {
  localizePage();
  if('serviceWorker' in navigator && globalThis.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service worker indisponible :',err));
  $('#form-route').addEventListener('change',updateRoute);
  if(shared) {
    $('.app-shell').hidden=true;
    $('.app-shell').style.display='none';
    $('#login').addEventListener('cancel',e=>e.preventDefault());
    dialogOpen('login');
    {
      $('#login h1').textContent=invited?t('Accepter mon invitation'):t('Connexion ou inscription');
      for(const [label,action] of [[t('Créer mon compte'),register],[t('Renvoyer le courriel de vérification'),verifyAccount]]){
        const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=label;
        $('#login-form').append(b);
        b.onclick=async()=>{
          if(!$('#login-form').reportValidity())return;
          b.disabled=true;
          try{await action($('#login-email').value,$('#login-password').value);$('#login-error').textContent=t('Confirmez votre adresse dans le courriel reçu, puis reconnectez-vous ici.');}
          catch(e){$('#login-error').textContent=e.message;}finally{b.disabled=false;}
        };
      }
    }
    await new Promise(resolve=>{
      const form=$('#login-form');
      const google=document.createElement('button');
      google.type='button';google.className='btn btn-outline';
      google.textContent=t('Continuer avec Google');google.disabled=true;
      form.append(google);
      const fields=[...form.querySelectorAll('button,input')];
      fields.forEach(node=>node.disabled=true);
      resumeSession().then(restored=>{if(restored)resolve();})
        .catch(e=>{$('#login-error').textContent=e.message;})
        .finally(()=>fields.forEach(node=>node.disabled=false));
      async function attempt(signIn){
        const buttons=[...form.querySelectorAll('button')];
        buttons.forEach(b=>b.disabled=true);
        try{await signIn();$('#login-password').value='';resolve();}
        catch(e){$('#login-error').textContent=e.message;}
        finally{buttons.forEach(b=>b.disabled=false);}
      }
      google.onclick=()=>attempt(loginGoogle);
      form.onsubmit=e=>{e.preventDefault();attempt(()=>login($('#login-email').value,$('#login-password').value));};
    });
    dialogClose('login');
    watchAccess();
    if(!await openPortal())return;
    $('.app-shell').style.removeProperty('display');
    $('.app-shell').hidden=false;
    $('.privacy-chip').textContent=access.name || t('Magasin partagé');
    $('.sidebar-bottom').textContent=access.name || t('Session administrateur');
    const logout=document.createElement('button');
    logout.className='btn btn-outline';
    logout.textContent=t('Se déconnecter');
    logout.onclick=async()=>{ await endSession(); location.reload(); };
    $('#view-settings .page-heading').after(logout);
  }
  for (const button of $$('[data-create-label]')) button.onclick=()=>openLabel();
  wire();setView('home');
  try{await reload();}catch(error){showToast(`${t("Stockage indisponible : ")}${error.message}`,true);console.error(error);}

}
init();