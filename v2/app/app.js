import qrcode from './vendor/qrcode.mjs';
// Development client; no production Firebase writes, service keys or financial calculations.
const URL_BASE='https://jeobjmenhpctigjpzbod.supabase.co';
const KEY='sb_publishable_5hnDYlJ-DyTMSHo0u6H25w_XoP1VoXP';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const S={lang:'fr',session:null,home:null,e:'',p:'',s:'',page:'Accueil',lot:'',data:new Map(),drafts:[],renderId:0,pages:new Map(),stockSearch:''};
const AR={
'Environnement de test':'بيئة الاختبار','Connexion':'تسجيل الدخول','Courriel':'البريد الإلكتروني','Mot de passe':'كلمة المرور','Se connecter':'دخول','Créer un compte test':'إنشاء حساب اختبار','Déconnexion':'خروج',
'Accueil':'الرئيسية','Entreprises':'المؤسسات','Partenariats':'الشراكات','Lots':'الشحنات','Stock':'المخزون','Ventes':'المبيعات','Caisses':'الصناديق','Confirmations':'الموافقات','Historique':'السجل','Réglages':'الإعدادات',
'Entreprise':'المؤسسة','Magasin':'المتجر','Partenariat':'الشراكة','Stock personnel':'مخزون شخصي','Choisir':'اختر','Actualiser':'تحديث','Aucune donnée':'لا توجد بيانات','Nom':'الاسم','Pays':'البلد','Créer':'إنشاء','Ajouter':'إضافة','Inviter':'دعوة','Code':'الرمز','Accepter':'قبول','Équipe':'الفريق','Permission':'الصلاحية','Révoquer':'إلغاء الوصول',
'Invitations':'الدعوات','Contrats':'العقود','Parties':'الأطراف','Bénéfices %':'الأرباح %','Pertes %':'الخسائر %','Confirmations requises':'الموافقات المطلوبة','Proposer':'اقتراح','Approuver':'موافقة','Refuser':'رفض','Motif':'السبب','Devise':'العملة','Destination':'الوجهة','Référence':'المرجع','Statut':'الحالة','Lot':'الشحنة','Produit':'المنتج','Catégorie':'الفئة','Quantité':'الكمية','Suivi':'التتبع','Numéro de série':'الرقم التسلسلي','IMEI':'IMEI','Montant':'المبلغ','Achat':'الشراء','Transport':'النقل','Coût':'التكلفة','Coût actuel DZD':'التكلفة الحالية دج','Bénéfice clôturé':'الربح النهائي','Expédier':'إرسال','Réceptionner':'استلام','Réception complète':'استلام كامل','Réception sélectionnée':'استلام المحدد','Clôturer le lot':'إغلاق الشحنة','Financement':'التمويل','Caisse':'الصندوق','Source':'المصدر','Commun':'مشترك','Capital':'رأس المال','Avance':'سلفة','Réparation':'إصلاح','Perte':'خسارة','Incident':'حادث','Note':'ملاحظة','Client':'العميل','Coordonnées':'بيانات الاتصال','Prix de vente':'سعر البيع','Encaissé':'المبلغ المقبوض','Dette':'الدين','Échéance':'الاستحقاق','Garantie':'الضمان','Enregistrer la vente':'تسجيل البيع','Paiement':'دفع','Annulation':'إلغاء','Réservation':'حجز','Date expiration':'تاريخ الانتهاء','Annuler réservation':'إلغاء الحجز','Vendre':'بيع','Taux moyen':'متوسط الصرف','Solde':'الرصيد','Apport':'مساهمة','Retrait capital':'سحب رأس المال','Retrait bénéfices':'سحب الأرباح','Remboursement avance':'رد السلفة','Dépense':'مصروف','Transfert CAD/DZD':'تحويل CAD/DZD','Destination du transfert':'وجهة التحويل','Récupération coût':'استرداد التكلفة','Bénéfices':'الأرباح','Autre':'أخرى','Demander confirmation':'طلب الموافقة','Opération':'العملية','Date':'التاريخ','Résultat':'النتيجة','Imprimer reçu':'طباعة وصل','Plus':'المزيد','Fermer':'إغلاق','En ligne':'متصل','Hors ligne':'غير متصل','Synchroniser':'مزامنة','Brouillons':'مسودات','Transfert':'تحويل','Modifier les permissions':'تعديل الصلاحيات','Choisir un lot':'اختر شحنة','Ajouter un produit':'إضافة منتج','Montant CAD':'المبلغ CAD','Montant DZD':'المبلغ DZD','Caisse source':'الصندوق المصدر','Caisse destination':'الصندوق الوجهة','Remise en stock':'إعادة للمخزون','Saisie manuelle':'إدخال يدوي','Tout sélectionner':'تحديد الكل'
};
const t=x=>S.lang==='ar'?(AR[x]??x):x;
const fmt=(v,cur='')=>v==null?'—':new Intl.NumberFormat(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:2,minimumFractionDigits:2}).format(Number(v)/100)+(cur?' '+cur:'');
const date=v=>v?new Date(v).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA'):'—';
const str=v=>v??'';
function amount(v){if(!/^\d+(?:[.,]\d{1,2})?$/.test(String(v)))throw Error('Montant invalide (maximum deux décimales).');const [a,b='']=String(v).replace(',','.').split('.');return (BigInt(a)*100n+BigInt((b+'00').slice(0,2))).toString();}
const option=(v,label)=>({v,label});
const options=(arr,label='name')=>arr.map(x=>option(x.id,(x[label]??x.id)+(label==='name'&&(x.imei||x.serial)?' · '+(x.imei||x.serial):'')));
const statusMap={draft:'Brouillon',active:'Actif',transit:'En transit',received:'Reçu',available:'Disponible',reserved:'Réservé',sold:'Vendu',incident:'Incident',closed:'Clôturé',pending:'En attente',applied:'Appliqué',rejected:'Refusé',returned:'Retourné'};
const status=v=>'<span class="tag '+(['active','received','available','applied','closed'].includes(v)?'good':['pending','transit','draft','reserved'].includes(v)?'wait':v==='rejected'||v==='incident'?'stop':'')+'">'+esc(statusMap[v]||v)+'</span>';
const flowLabels={capital:'Apport',advance:'Avance',withdraw_capital:'Retrait capital',withdraw_profit:'Retrait bénéfices',advance_repay:'Remboursement avance',expense:'Dépense',fx:'Transfert CAD/DZD',fund_item:'Financement',close_lot:'Clôturer le lot',cancel_sale:'Annulation',resolve_incident:'Incident',goods_capital:'Apport marchandises',supplier_credit:'Dette fournisseur',supplier_payment:'Remboursement fournisseur',defer_withdrawal:'Retrait différé',deferred_pay:'Payer retrait différé',deferred_cancel:'Annuler retrait différé',reinvest_profit:'Réinvestir bénéfices',close_partnership:'Clôturer partenariat',deposit_refund:'Rembourser acompte',writeoff:'Créance irrécouvrable',profit_advance:'Avance sur bénéfice',profit_repay:'Régularisation avance bénéfice',transfer_out:'Transfert sortant de stock',transfer_in:'Transfert entrant de stock',supplier_resolve:'Retour fournisseur',supplier_refund:'Remboursement fournisseur reçu',correct_sale:'Correction de vente'};
const notify=(msg,error=false)=>{let n=$('notice');n.textContent=msg;n.hidden=false;n.className=error?'error':'';clearTimeout(notify.timer);notify.timer=setTimeout(()=>n.hidden=true,9000)};
function connection(){ $('connection').textContent=t(navigator.onLine?'En ligne':'Hors ligne'); }
window.addEventListener('online',()=>{connection();renderDrafts();});window.addEventListener('offline',connection);
async function fetchJson(path,body,token=null,method='POST'){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
 try{const res=await fetch(URL_BASE+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)}),signal:ctl.signal,cache:'no-store'});const data=await res.json().catch(()=>({}));if(!res.ok){let err=Error(data.message||data.msg||data.error_description||'Erreur '+res.status);err.status=res.status;throw err;}return data;}finally{clearTimeout(timer);}
}
async function auth(email,password,signup=false){
 let result=await fetchJson(signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password',{email,password});
 if(!result.access_token){notify('Confirme ton courriel, puis connecte-toi avec ce compte de test.');return;}
 S.session=result;await refreshHome();$('login').classList.add('hidden');$('shell').classList.remove('hidden');$('logout').classList.remove('hidden');await render();
}
async function token(force=false){
 if(!S.session)throw Error('Connexion requise.');
 if(force||(S.session.expires_at&&S.session.expires_at*1000<Date.now()+60000)){
   S.session=await fetchJson('/auth/v1/token?grant_type=refresh_token',{refresh_token:S.session.refresh_token});
 }
 return S.session.access_token;
}
async function rpc(op,d={},k=null){
 const req={op,d,k};let result;
 try{result=await fetchJson('/rest/v1/rpc/stock_phone_v2',req,await token());}
 catch(e){if(e.status!==401)throw e;result=await fetchJson('/rest/v1/rpc/stock_phone_v2',req,await token(true));}
 return result;
}
async function read(op,d={}){
 const key=JSON.stringify([op,d]);
 if(!navigator.onLine){if(S.data.has(key))return S.data.get(key);throw Error('Données non disponibles hors ligne.');}
 const v=await rpc(op,d);S.data.set(key,v);return v;
}
const nonfinancialDrafts=new Set(['lot.receive','inventory.move']);
async function write(op,d,requestId){
 if(!navigator.onLine){if(!nonfinancialDrafts.has(op))throw Error('Cette opération doit être validée en ligne.');S.drafts.push({op,d,k:requestId});renderDrafts();notify('Brouillon conservé dans cette session. Synchronise dès que tu es en ligne.');return null;}
 const r=await rpc(op,d,requestId);S.data.clear();return r;
}
async function refreshHome(){S.home=await read('home');if(!S.home.enterprises.some(x=>x.id===S.e))S.e=S.home.enterprises[0]?.id||'';if(!S.home.partnerships.some(x=>x.id===S.p)){S.p='';S.lot='';}}
const context=()=>({enterprise_id:S.e||null,partnership_id:S.p||null,store_id:S.s||null});
const owner=()=>S.home?.enterprises?.find(e=>e.id===S.e)?.role==='owner';
let stores=[],partner=null;
function selectMarkup(name,label,opts,value='',required=true){return '<label>'+esc(t(label))+'<select name="'+esc(name)+'" '+(required?'required':'')+'><option value="">'+esc(t('Choisir'))+'</option>'+opts.map(o=>'<option value="'+esc(o.v)+'" '+(String(o.v)===String(value)?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>'}
const field=(name,label,type='text',value='',required=true,extra='')=>'<label>'+esc(t(label))+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+(required?'required':'')+' '+extra+'></label>';
const note=(name,label,required=false)=>'<label class="full">'+esc(t(label))+'<textarea name="'+esc(name)+'" '+(required?'required':'')+'></textarea></label>';
function section(title,content){return '<section class="section"><h2>'+esc(t(title))+'</h2>'+content+'</section>'}
function table(headers,rows){if(!rows.length)return '<div class="empty">'+esc(t('Aucune donnée'))+'</div>';return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(t(h))+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function metric(label,value){return '<div class="metric"><small>'+esc(t(label))+'</small><strong>'+esc(value)+'</strong></div>';}
let forms=[],buttons=[],fseq=0;
function form(label,fields,handler){let id='f'+(++fseq);forms.push({id,handler});return '<form class="form-grid" id="'+id+'">'+fields+'<button type="submit">'+esc(t(label))+'</button></form>';}
function btn(label,handler,kind='secondary'){let id='b'+(++fseq);buttons.push({id,handler});return '<button id="'+id+'" type="button" class="'+kind+'">'+esc(t(label))+'</button>';}
function details(title,body){return '<details><summary>'+esc(t(title))+'</summary>'+body+'</details>';}
const clean=d=>Object.fromEntries(Object.entries(d).filter(([,v])=>v!==''&&v!=null));
function mutations(op,d,k){return write(op,clean(d),k);}
function scope(){
 let el=$('scope');
 el.innerHTML=selectMarkup('e','Entreprise',options(S.home.enterprises),S.e,false)+selectMarkup('p','Partenariat',[option('personal',t('Stock personnel')),...options(S.home.partnerships)],S.p||'personal',false)+selectMarkup('s','Magasin',options(stores),S.s,false);
 el.querySelector('[name=e]').onchange=async ev=>{S.e=ev.target.value;S.s='';S.p='';S.lot='';S.stockSearch='';S.transferTarget='';await render();};el.querySelector('[name=p]').onchange=async ev=>{S.p=ev.target.value==='personal'?'':ev.target.value;S.lot='';S.stockSearch='';S.transferTarget='';await render();};el.querySelector('[name=s]').onchange=async ev=>{S.s=ev.target.value;await render();};
}
function navigation(){let pages=['Accueil','Entreprises','Partenariats','Lots','Stock','Ventes','Caisses','Confirmations','Historique','Réglages'];$('nav').innerHTML=pages.map(p=>'<button data-page="'+p+'" class="'+(S.page===p?'active':'')+'">'+esc(t(p))+'</button>').join('');$('nav').querySelectorAll('button').forEach(b=>b.onclick=async()=>{S.page=b.dataset.page;await render();});}
function renderDrafts(){let el=$('drafts');el.replaceChildren();if(!S.drafts.length)return;const b=document.createElement('button');b.textContent=t('Synchroniser')+' ('+S.drafts.length+')';b.disabled=!navigator.onLine;b.onclick=async()=>{b.disabled=true;try{while(S.drafts.length){let d=S.drafts[0];await rpc(d.op,d.d,d.k);S.drafts.shift();}S.data.clear();await render();notify('Brouillons synchronisés.');}catch(e){notify(e.message,true);}finally{renderDrafts();}};el.append(b);}
function emptyScope(){return '<p>'+esc(t('Choisir'))+' · '+esc(t('Entreprise'))+'</p>'}
function needPartner(){return '<p>'+esc(t('Choisir'))+' · '+esc(t('Partenariat'))+'</p>'}
const list=(op,extra={})=>read(op,{...context(),...extra});
const pageKey=op=>JSON.stringify([op,S.e,S.p,S.s]);
function cursor(op){const history=S.pages.get(pageKey(op))||[null];return history.at(-1);}
const paged=(op,extra={})=>list(op,{after:cursor(op),...extra});
function pager(op,rows){
 const history=S.pages.get(pageKey(op))||[null];
 return '<div class="actions">'+(history.length>1?btn('Précédent',()=>{S.pages.set(pageKey(op),history.slice(0,-1));}):'')+(rows.length===50?btn('Plus',()=>{S.pages.set(pageKey(op),[...history,rows.at(-1).id]);}):'')+'</div>';
}
const curOpts=['CAD','DZD','EUR','USD'].map(c=>option(c,c));
const partnerParties=()=>options(partner?.parties||[]);
const walletOpts=w=>w.map(x=>option(x.id,x.name+' ('+x.currency+')'));
const coin=(name,label,value='0',required=true)=>field(name,label,'text',value,required,'inputmode="decimal"');
function pageTable(title,headers,rows,extra=''){return section(title,table(headers,rows)+extra);}
async function viewHome(){
 return '<div class="grid">'+metric('Entreprises',S.home.enterprises.length)+metric('Partenariats',S.home.partnerships.length)+metric('Taux moyen',partner?.fx?.rate?Number(partner.fx.rate).toFixed(2)+' DA/CAD':'—')+'</div>'+section('Entreprises',table(['Nom','Statut'],S.home.enterprises.map(e=>[esc(e.name),esc(e.role)])))+section('Partenariats',table(['Nom','Devise','Statut'],S.home.partnerships.map(p=>[esc(p.name),esc(p.currency),status(p.status)])));
}
async function viewEnterprises(){
 let html=section('Créer',form('Créer',field('name','Nom'),(d,k)=>mutations('enterprise.create',d,k)));
 if(!S.e)return html;
 html+=pageTable('Magasin',['Nom','Pays'],stores.map(s=>[esc(s.name),esc(s.country)]));
 if(owner()){
  html+=section('Magasin',form('Ajouter',field('name','Nom')+field('country','Pays','text','DZ',true,'maxlength="2"'),(d,k)=>mutations('store.create',{enterprise_id:S.e,...d},k)));
  html+=section('Inviter',form('Inviter',field('email','Courriel','email'),(d,k)=>mutations('invite.create',{enterprise_id:S.e,kind:'employee',...d},k)));
  const team=await read('team',{enterprise_id:S.e});
  html+=pageTable('Équipe',['Courriel','Statut','Permission'],team.map(x=>[esc(x.email),esc(x.revoked_at?'Révoqué':x.role),x.role==='employee'&&!x.revoked_at?btn('Révoquer',()=>mutations('employee.revoke',{enterprise_id:S.e,account_id:x.account_id},crypto.randomUUID()),'danger'):'—']));
  if(stores.length)html+=section('Modifier les permissions',form('Enregistrer',selectMarkup('account_id','Équipe',team.filter(x=>x.role==='employee'&&!x.revoked_at).map(x=>option(x.account_id,x.email)))+selectMarkup('store_id','Magasin',options(stores))+'<label class="full">Stock / Ventes / Réception / Clients<input name="perms" placeholder="stock,sale,receive,customers"></label>',(d,k)=>mutations('employee.permissions',{enterprise_id:S.e,account_id:d.account_id,store_id:d.store_id,permissions:d.perms.split(',').map(x=>x.trim()).filter(Boolean)},k)));
 }
 return html;
}
async function viewPartners(){
 let html=S.e&&owner()?section('Créer',form('Créer',field('name','Nom')+selectMarkup('currency','Devise',curOpts,'CAD'),(d,k)=>mutations('partnership.create',{enterprise_id:S.e,...d},k))):'';
 if(!partner)return html+needPartner();
 html+=section('Partenariat','<div class="toolbar"><h3>'+esc(partner.name)+'</h3>'+status(partner.status)+'</div>'+table(['Parties'],partner.parties.map(e=>[esc(e.name)])));
 if(partner.status==='draft'&&owner())html+=section('Inviter',form('Inviter',field('email','Courriel','email'),(d,k)=>mutations('invite.create',{enterprise_id:S.e,partnership_id:S.p,kind:'partner',...d},k)));
 if(partner.parties.length>=2&&owner()){
  const shares=partner.parties.map((p,i)=>'<div class="full"><strong>'+esc(p.name)+'</strong></div>'+field('profit'+i,'Bénéfices %','number',i===0&&partner.parties.length===2?'50':'',true,'min="0" max="100" step="0.01"')+field('loss'+i,'Pertes %','number',i===0&&partner.parties.length===2?'50':'',true,'min="0" max="100" step="0.01"')).join('');
  html+=section('Contrats',form('Proposer',shares+field('threshold','Confirmations requises','number',partner.parties.length,true,'min="2" max="'+partner.parties.length+'"')+selectMarkup('stock_policy','Stock', [option('keep','Conserver les contrats des lots existants'),option('apply_remaining','Appliquer aux lots non vendus')],'keep'),(d,k)=>mutations('contract.propose',{partnership_id:S.p,terms:{approval_count:Number(d.threshold),stock_policy:d.stock_policy},shares:partner.parties.map((x,i)=>({enterprise_id:x.id,profit_bps:Math.round(Number(d['profit'+i])*100),loss_bps:Math.round(Number(d['loss'+i])*100)}))},k)));
 }
 for(const c of partner.contracts||[])html+=section('Contrat '+c.version,table(['Parties','Bénéfices %','Pertes %','Statut'],c.shares.map(s=>[esc(partner.parties.find(x=>x.id===s.enterprise_id)?.name),esc(s.profit_bps/100),esc(s.loss_bps/100),s.approved?status('applied'):status('pending')]))+(c.version!==partner.active_version&&c.version===partner.contracts[0].version?btn('Approuver',()=>mutations('contract.approve',{partnership_id:S.p,enterprise_id:S.e,version:c.version},crypto.randomUUID())):''));
 return html;
}
async function viewLots(){
 if(!partner)return needPartner();
 let lots=await paged('lots'),html=section('Lot',form('Créer',selectMarkup('destination_enterprise_id','Destination',partnerParties())+field('reference','Référence','text','',false),(d,k)=>mutations('lot.create',{enterprise_id:S.e,partnership_id:S.p,...d},k)));
 html+=pageTable('Lots',['Référence','Statut','Quantité','Vendus','Bénéfice clôturé',''],lots.map(l=>[esc(l.reference),status(l.status),esc(l.items),esc(l.sold),fmt(l.closed_profit,'DZD'),btn('Choisir',()=>{S.lot=l.id;})]),pager('lots',lots));
 if(!S.lot)return html;let lot=await list('lot_detail',{lot_id:S.lot}),iv=lot.inventory||[],w=await list('wallets');
 html+=section(lot.lot.reference,'<div class="grid">'+metric('Statut',statusMap[lot.lot.status])+metric('Taux moyen',lot.closure?.rate??partner.fx?.rate??'—')+metric('Bénéfice clôturé',fmt(lot.closure?.profit_dzd_minor,'DZD'))+'</div>'+table(['Produit','IMEI','Statut','Achat original','Achat net','Transport','Coût actuel DZD','Bénéfice clôturé'],iv.map(i=>[esc(i.name),esc(i.imei||i.serial),status(i.status),fmt(i.purchase_cost_minor,i.purchase_currency),fmt(i.net_purchase_cost_minor??i.purchase_cost_minor,i.purchase_currency),fmt(i.transport_cost_minor,i.transport_currency),fmt(i.current_dzd_cost_minor),fmt(i.locked_profit_dzd_minor)])));
 const cp=await list('lot.cash_profit',{lot_id:S.lot});
 const profitReason={closed:'Taux définitif du lot',eligible:'Coût récupéré, avance possible',not_received:'Lot pas encore reçu',unfunded:'Financement à confirmer',insufficient_recovery:'Transferts de récupération insuffisants',cost_not_recovered:'Coût pas encore récupéré',missing_rate:'Taux manquant',unsupported_currency:'Conversion de devise à confirmer'};
 const shares=cp.shares||[], dzdWallets=w.filter(x=>x.currency==='DZD');
 html+=section('Bénéfice encaissé','<div class="grid">'+metric('Coût total',fmt(cp.cost_minor,'DZD'))+metric('Encaissé',fmt(cp.paid_minor,'DZD'))+metric('Créance restante',fmt(cp.due_minor,'DZD'))+metric('Bénéfice '+(cp.reason==='closed'?'définitif':'provisoire'),fmt(cp.recovered_profit_minor,'DZD'))+'</div><p class="muted">'+esc(profitReason[cp.reason]||'—')+'. Le calcul porte sur le coût complet du lot. Toute avance doit être approuvée par tous les propriétaires. Une variation du taux ou une annulation peut entraîner une somme à restituer.</p>'+table(['Parties','Part du bénéfice','Avance nette','Disponible pour avance','Solde après clôture'],shares.map(x=>[esc(partner.parties.find(y=>y.id===x.party_id)?.name||x.party_id),fmt(x.share_minor,'DZD'),fmt(x.advanced_minor,'DZD'),fmt(x.available_minor,'DZD'),fmt(x.adjustment_minor,'DZD')])));
 const advanceFields=selectMarkup('wallet_id','Caisse',walletOpts(dzdWallets))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant');
 if(cp.eligible&&dzdWallets.length&&shares.some(x=>BigInt(x.available_minor)>0n))html+=section('Avance sur bénéfice',form('Demander confirmation',advanceFields,(d,k)=>request('profit_advance',{...d,lot_id:S.lot,amount_minor:amount(d.amount)},k)));
 if(dzdWallets.length&&shares.some(x=>BigInt(x.advanced_minor)>0n))html+=section('Régularisation avance bénéfice',form('Demander confirmation',advanceFields,(d,k)=>request('profit_repay',{...d,lot_id:S.lot,amount_minor:amount(d.amount)},k)));
 if(lot.lot.status==='draft')html+=section('Expédier',btn('Expédier',()=>mutations('lot.ship',{partnership_id:S.p,lot_id:S.lot},crypto.randomUUID())));
 if(lot.lot.status==='transit'&&S.s){const candidates=iv.filter(x=>x.status==='transit');html+=section('Réceptionner',form('Réception sélectionnée','<div class="full checklist">'+candidates.map(x=>'<label><input type="checkbox" name="receive" value="'+esc(x.id)+'">'+esc(x.name+' · '+(x.imei||x.serial||x.id))+'</label>').join('')+'</div>',(d,k,fd)=>mutations('lot.receive',{partnership_id:S.p,lot_id:S.lot,store_id:S.s,ids:fd.getAll('receive')},k))+btn('Réception complète',()=>mutations('lot.receive',{partnership_id:S.p,lot_id:S.lot,store_id:S.s,all:true},crypto.randomUUID())));}
 if(lot.lot.status==='received')html+=section('Clôturer le lot',btn('Demander confirmation',()=>request('close_lot',{lot_id:S.lot},crypto.randomUUID())));
 if(lot.lot.status!=='closed')html+=section('Financement',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(iv))+selectMarkup('cost_kind','Coût',[option('purchase',t('Achat')),option('transport',t('Transport'))])+selectMarkup('wallet_id','Caisse',walletOpts(w))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+selectMarkup('payment_source','Source',[option('common',t('Commun')),option('capital',t('Capital')),option('advance',t('Avance'))],'common'),(d,k)=>request('fund_item',d,k)));
 return html;
}
function purchaseForm(lots,ws){
 return form('Ajouter',field('name','Produit')+field('category','Catégorie','text','Téléphone')+selectMarkup('tracking','Suivi',[option('serial','IMEI / série'),option('quantity','Quantité')],'serial')+field('imei','IMEI','text','',false,'inputmode="numeric" maxlength="15"')+field('serial','Numéro de série','text','',false)+field('quantity','Quantité','number','1',true,'min="0.001" step="0.001"')+selectMarkup('purchase_currency','Devise',curOpts,S.p?'CAD':'DZD')+coin('purchase','Achat')+(S.p?selectMarkup('lot_id','Lot',options(lots,'reference'),S.lot)+coin('transport','Transport')+selectMarkup('transport_currency','Devise transport',curOpts,'DZD'):selectMarkup('wallet_id','Caisse',walletOpts(ws)))+field('color','Couleur','text','',false)+field('storage','Stockage','text','',false),(d,k)=>mutations('inventory.add',{...context(),...d,purchase_cost_minor:amount(d.purchase),transport_cost_minor:amount(d.transport||'0'),quantity:Number(d.quantity),attributes:clean({color:d.color,storage:d.storage})},k));
}
async function scanCode(){
 if(!('BarcodeDetector' in globalThis)||!navigator.mediaDevices?.getUserMedia){const v=prompt('Scanner caméra non disponible sur cet appareil. Saisis les 15 chiffres IMEI ou un numéro de série.');return v?.trim()||null;}
 let stream,dialog=document.createElement('dialog'),video=document.createElement('video'),close=document.createElement('button');video.autoplay=true;video.playsInline=true;video.style.cssText='width:min(80vw,420px);display:block';close.textContent=t('Fermer');dialog.append(video,close);document.body.append(dialog);
 try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});video.srcObject=stream;dialog.showModal();let detector=new BarcodeDetector({formats:['qr_code','code_128','ean_13','data_matrix']});return await new Promise(resolve=>{let stopped=false,timer;const finish=x=>{if(stopped)return;stopped=true;clearTimeout(timer);resolve(x)};close.onclick=()=>finish(null);dialog.oncancel=()=>finish(null);const scan=async()=>{if(stopped)return;try{let codes=await detector.detect(video);if(codes.length){finish(codes[0].rawValue.trim());return;}}catch{}timer=setTimeout(scan,180);};scan();setTimeout(()=>finish(null),30000);});}
 finally{stream?.getTracks().forEach(t=>t.stop());dialog.remove();}
}
function printLabel(item){
 const code=String(item.imei||'');if(!/^\d{15}$/.test(code))throw Error('IMEI à 15 chiffres requis');
 const w=window.open('','_blank');if(!w){notify('Autorise les fenêtres pour imprimer.',true);return;}
 const qr=qrcode(0,'M');qr.addData(code,'Numeric');qr.make();const img=w.document.createElement('img');img.src=qr.createDataURL(4,8);img.style.cssText='width:20mm;height:20mm';
 const barcode=w.document.createElement('canvas');try{globalThis.JsBarcode(barcode,code,{format:'CODE128',height:48,width:2,margin:8,displayValue:true,fontSize:12});barcode.style.width='45mm';}catch{}
 const txt=w.document.createElement('div');txt.textContent=item.name+' · '+code;txt.style.font='11px monospace';const style=w.document.createElement('style');style.textContent='@page{size:50mm 45mm;margin:2mm}body{text-align:center;margin:0}canvas,img{display:block;margin:0 auto}';w.document.head.append(style);w.document.body.append(img,barcode,txt);
 img.onload=()=>w.print();
}

async function viewStock(){
 if(!S.e)return emptyScope();
 const items=await paged('inventory',{search:S.stockSearch}),ws=owner()?await list('wallets'):[],ls=partner?await list('lots'):[];
 let html=section('Recherche stock',form('Rechercher',field('search','IMEI / série / produit','text',S.stockSearch,false),(d)=>{S.stockSearch=d.search;S.pages.delete(pageKey('inventory'));return null;})+btn('Scanner',async()=>{const code=await scanCode();if(code){S.stockSearch=code;S.pages.delete(pageKey('inventory'));}}))+pageTable('Stock',['Produit','IMEI','Catégorie','Quantité','Statut','Achat',''],items.map(i=>[esc(i.name),esc(i.imei||i.serial),esc(i.category),esc(i.remaining),status(i.status),fmt(i.purchase_cost_minor,i.purchase_currency),i.imei?btn('Étiquette',()=>printLabel(i)):'—']),pager('inventory',items));
 if(owner()){
  if(S.s){const alerts=await list('stock.alerts');html+=section('Stock minimum',table(['Produit','Disponible','Minimum'],alerts.map(x=>[esc(x.product_name),esc(x.available),esc(x.minimum)]))+form('Enregistrer seuil',field('name','Produit')+field('category','Catégorie')+field('minimum','Minimum','number',1,true,'min="0.001" step="0.001"'),(d,k)=>mutations('stock.threshold',{...context(),...d,minimum:Number(d.minimum)},k)));}
  if(!S.p||partner)html+=section('Ajouter un produit',purchaseForm(ls,ws));
  if(stores.length)html+=section('Magasin',form('Ajouter',selectMarkup('id','Produit',options(items.filter(x=>x.status==='available'&&x.store_id)))+selectMarkup('store_id','Destination',options(stores)),(d,k)=>mutations('inventory.move',{...context(),...d},k)));
  if(partner){
   const targetOptions=S.home.partnerships.filter(x=>x.id!==S.p&&x.status==='active');
   if(targetOptions.length&&partner.parties.some(x=>x.id===S.e)){
    let transferUI=form('Choisir destination',selectMarkup('target','Partenariat destination',options(targetOptions),S.transferTarget),(d)=>{S.transferTarget=d.target;return null;});
    if(targetOptions.some(x=>x.id===S.transferTarget)){
     const targetScope={enterprise_id:S.e,partnership_id:S.transferTarget};
     const targetDeal=await read('partnership',targetScope);
     if(targetDeal.parties.some(x=>x.id===S.e)){
      const [targetLots,targetWallets]=await Promise.all([read('lots',targetScope),read('wallets',targetScope)]);
      const candidateLots=targetLots.filter(x=>x.status==='received'&&x.source_enterprise_id===S.e&&x.destination_enterprise_id===S.e&&x.contract_version===targetDeal.active_version);
      transferUI+=form('Demander transfert',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='available'&&x.store_id&&x.tracking==='serial'&&Number(x.remaining)===1)))+selectMarkup('wallet_id','Caisse source',walletOpts(ws.filter(w=>w.currency==='DZD'&&w.enterprise_id===S.e)))+selectMarkup('target_lot_id','Lot destination',options(candidateLots,'reference'))+selectMarkup('target_wallet_id','Caisse destination',walletOpts(targetWallets.filter(w=>w.currency==='DZD'&&w.enterprise_id===S.e)))+coin('amount','Prix convenu DZD'),(d,k)=>mutations('transfer.create',{enterprise_id:S.e,partnership_id:S.p,target_partnership_id:S.transferTarget,...d,amount_minor:amount(d.amount)},k));
     }else transferUI+='<p class="muted">Sélectionne une entreprise commune aux deux partenariats.</p>';
    }
    html+=section('Transfert entre partenariats','<p class="muted">Stock sérialisé en Algérie, même commerçant, vente et achat au prix convenu. Toutes les parties doivent confirmer.</p>'+transferUI);
   }
   const supplierItems=items.filter(x=>['available','incident'].includes(x.status)&&x.tracking==='serial'&&Number(x.remaining)===1);
   const supplierFields=selectMarkup('inventory_id','Produit',options(supplierItems))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+field('supplier','Fournisseur')+note('reason','Motif',true);
   const supplierHistory=await list('supplier.history');
   html+=section('Retour fournisseur','<p class="muted">Retour d’un produit non vendu. Indique uniquement le remboursement réellement reçu, dans la devise d’achat. Tous les propriétaires confirment.</p>'+form('Demander remboursement',supplierFields+selectMarkup('wallet_id','Caisse',walletOpts(ws))+coin('refund','Montant remboursé'),(d,k)=>request('supplier_resolve',{...d,decision:'refund',refund_minor:amount(d.refund)},k)));
   html+=section('Remplacement fournisseur',form('Demander remplacement',supplierFields+field('new_imei','Nouvel IMEI','text','',false,'inputmode="numeric" maxlength="15"')+field('new_serial','Nouvelle série','text','',false),(d,k)=>request('supplier_resolve',{...d,decision:'replacement'},k)));
   html+=section('Historique fournisseur',table(['Fournisseur','Opération','Ancien IMEI / série','Nouvel IMEI / série','Remboursement','Motif'],supplierHistory.map(x=>[esc(x.supplier),esc(x.decision==='refund'?'Retour':'Remplacement'),esc(x.old_imei||x.old_serial),esc(x.new_imei||x.new_serial),fmt(x.refund_minor,x.currency),esc(x.reason)])));
   html+=section('Incident',form('Ajouter',selectMarkup('id','Produit',options(items.filter(x=>x.status==='available'||x.status==='transit')))+note('note','Note',true),(d,k)=>mutations('incident.report',{...context(),...d},k)));
   html+=section('Perte',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='incident'&&!x.incident_resolution))),(d,k)=>request('resolve_incident',{...d,decision:'loss'},k)));
   html+=section('Réparation',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='incident'&&!x.incident_resolution)))+selectMarkup('wallet_id','Caisse',walletOpts(ws))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant')+selectMarkup('payment_source','Source',[option('common',t('Commun')),option('advance',t('Avance')),option('capital',t('Capital'))],'common'),(d,k)=>request('resolve_incident',{...d,decision:'repair',amount_minor:amount(d.amount)},k)));
  }
 }
 return html;
}
async function viewSales(){
 if(!S.e||!S.s)return emptyScope();
 const [sales,inventory,customers,ws]=await Promise.all([paged('sales'),list('inventory'),read('customers',{enterprise_id:S.e,store_id:S.s}),list('sale_wallets')]);
 const items=inventory.filter(x=>(x.status==='available'||x.status==='reserved')&&(!owner()||x.store_id===S.s));
 let html=pageTable('Ventes',['Client','Date','Prix de vente','Encaissé','Dette',''],sales.map(x=>[esc(x.customer),esc(date(x.created_at)),fmt(x.total_minor,x.currency),fmt(x.paid_minor,x.currency),x.cancelled_at?'Annulée':fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency),btn('Imprimer reçu',()=>printReceipt(x))]),pager('sales',sales));
 if(sales.length)html+=section('Échéancier',form('Consulter',selectMarkup('sale_id','Ventes',sales.map(x=>option(x.id,x.customer+' · '+fmt(x.total_minor,x.currency)))),async d=>{const rows=await list('credit.schedule',{sale_id:d.sale_id});notify(rows.length?rows.map(x=>x.due_date+' — '+fmt(BigInt(x.amount_minor)-BigInt(x.paid_minor))+(x.cancelled?' · annulée':x.due_date<new Date().toISOString().slice(0,10)&&BigInt(x.amount_minor)>BigInt(x.paid_minor)?' · en retard':'')).join('\n'):'Aucun échéancier détaillé');return null;}));
 html+=section('Client',form('Ajouter',field('name','Nom')+field('phone','Coordonnées','tel','',false),(d,k)=>mutations('customer.create',{enterprise_id:S.e,store_id:S.s,name:d.name,contact:clean({phone:d.phone})},k)));
 html+=section('Vendre',form('Enregistrer la vente',selectMarkup('inventory_id','Produit',options(items))+selectMarkup('customer_id','Client',options(customers))+selectMarkup('wallet_id','Caisse',walletOpts(ws))+field('quantity','Quantité','number',1,true,'min="0.001" step="0.001"')+coin('amount','Prix de vente')+coin('paid','Nouvel encaissement (hors acompte)')+field('due_date','Échéance','date','',false)+field('warranty','Garantie','text','',false)+note('schedule','Échéancier facultatif — une ligne YYYY-MM-DD;montant'),(d,k)=>{let schedule=d.schedule.trim()?d.schedule.trim().split(/\n/).map(line=>{const [due_date,v]=line.split(';').map(x=>x.trim());if(!/^\d{4}-\d{2}-\d{2}$/.test(due_date)||!v)throw Error('Format échéancier : YYYY-MM-DD;montant');return {due_date,amount_minor:amount(v)}}):null;delete d.schedule;return mutations('sale.create',{...context(),...d,quantity:Number(d.quantity),amount_minor:amount(d.amount),paid_minor:amount(d.paid),...(schedule?{schedule}:{})},k);}));
 html+=section('Paiement',form('Ajouter',selectMarkup('sale_id','Ventes',sales.filter(s=>!s.cancelled_at&&BigInt(s.total_minor)>BigInt(s.paid_minor)+BigInt(s.written_off_minor||0)).map(s=>option(s.id,s.customer+' · '+fmt(BigInt(s.total_minor)-BigInt(s.paid_minor)-BigInt(s.written_off_minor||0),s.currency))))+coin('amount','Montant'),(d,k)=>mutations('payment.add',{...context(),sale_id:d.sale_id,amount_minor:amount(d.amount)},k)));
 html+=section('Réservation',form('Ajouter',selectMarkup('id','Produit',options(items.filter(x=>x.status==='available')))+selectMarkup('customer_id','Client',options(customers))+field('expires','Date expiration','datetime-local')+coin('deposit','Acompte')+selectMarkup('wallet_id','Caisse acompte',walletOpts(ws),'',false),(d,k)=>mutations('reservation.create',{...context(),id:d.id,customer_id:d.customer_id,expires_at:new Date(d.expires).toISOString(),deposit_minor:amount(d.deposit),wallet_id:d.wallet_id||null},k))+form('Annuler réservation',selectMarkup('id','Produit',options(items.filter(x=>x.status==='reserved'))),(d,k)=>mutations('reservation.cancel',{...context(),id:d.id},k)));
 if(owner()){
  const privateWallets=await read('wallets',{enterprise_id:S.e});
  const deposits=await list('reservation.deposits');
  html+=section('Acomptes',table(['Client','Montant','Échéance','Statut',''],deposits.map(x=>[esc(x.customer),fmt(x.amount_minor,x.currency),esc(date(x.expires_at)),esc(({held:'Détenu',applied:'Appliqué',refunded:'Remboursé'})[x.status]||x.status),x.status==='held'&&x.refundable?btn('Rembourser',()=>S.p?request('deposit_refund',{reservation_id:x.reservation_id,party_id:x.enterprise_id},crypto.randomUUID()):mutations('reservation.refund_personal',{enterprise_id:S.e,reservation_id:x.reservation_id},crypto.randomUUID())):'—'])));
  html+=section('Reprise — stock privé',form('Enregistrer la vente et la reprise',selectMarkup('inventory_id','Produit vendu',options(items))+selectMarkup('customer_id','Client',options(customers))+selectMarkup('sale_wallet_id','Caisse vente',walletOpts(ws))+selectMarkup('personal_wallet_id','Caisse personnelle',walletOpts(privateWallets.filter(w=>w.currency==='DZD')))+coin('sale','Prix de vente')+coin('trade','Valeur reprise')+field('trade_name','Produit repris')+field('trade_category','Catégorie','text','Téléphone')+field('trade_imei','IMEI repris','text','',false,'inputmode="numeric" maxlength="15"')+field('trade_serial','Numéro de série','text','',false),(d,k)=>mutations('exchange.private',{...context(),...d,sale_minor:amount(d.sale),trade_minor:amount(d.trade)},k)));
 }
 if(owner()&&partner){
  const correctionOptions=sales.filter(x=>!x.cancelled_at&&BigInt(x.written_off_minor||0)===0n).map(x=>option(x.id,x.customer+' · '+fmt(x.total_minor,x.currency)+' · Encaissé '+fmt(x.paid_minor,x.currency)));
  html+=section('Correction de vente','<p class="muted">Nouveau prix dans la devise de la vente. Les paiements existants restent inchangés. Si un solde reste à payer, indique la nouvelle échéance ou un échéancier. Tous les propriétaires confirment.</p>'+form('Demander correction',selectMarkup('sale_id','Ventes',correctionOptions)+selectMarkup('party_id','Entreprise vendeuse',partnerParties(),S.e)+coin('new_amount','Nouveau prix de vente')+field('due_date','Nouvelle échéance','date','',false)+note('schedule','Nouvel échéancier facultatif — une ligne YYYY-MM-DD;montant')+note('reason','Motif',true),(d,k)=>{let schedule=d.schedule.trim()?d.schedule.trim().split(/\n/).map(line=>{const [due_date,v]=line.split(';').map(x=>x.trim());if(!/^\d{4}-\d{2}-\d{2}$/.test(due_date)||!v)throw Error('Format échéancier : YYYY-MM-DD;montant');return {due_date,amount_minor:amount(v)}}):[];return request('correct_sale',{sale_id:d.sale_id,party_id:d.party_id,new_amount_minor:amount(d.new_amount),due_date:d.due_date,schedule,reason:d.reason},k);})+form('Historique corrections',selectMarkup('sale_id','Ventes',sales.map(x=>option(x.id,x.customer+' · '+fmt(x.total_minor,x.currency)))),async d=>{const rows=await list('sale.corrections',{sale_id:d.sale_id});const cur=sales.find(x=>x.id===d.sale_id)?.currency;notify(rows.length?rows.map(x=>date(x.created_at)+' : '+fmt(x.old_amount_minor,cur)+' → '+fmt(x.new_amount_minor,cur)+' · '+x.reason).join('\n'):'Aucune correction');return null;}));
 }
 if(owner())html+=section('Créance irrécouvrable',form(S.p?'Demander confirmation':'Confirmer impayé',selectMarkup('sale_id','Ventes',sales.filter(x=>!x.cancelled_at&&BigInt(x.total_minor)>BigInt(x.paid_minor)+BigInt(x.written_off_minor||0)).map(x=>option(x.id,x.customer+' · '+fmt(BigInt(x.total_minor)-BigInt(x.paid_minor),x.currency))))+note('reason','Motif',true),(d,k)=>S.p?request('writeoff',{sale_id:d.sale_id,party_id:S.e,reason:d.reason},k):mutations('sale.writeoff_personal',{enterprise_id:S.e,sale_id:d.sale_id,reason:d.reason},k)));
 if(owner())html+=section('Annulation',form(S.p?'Demander confirmation':'Annulation',selectMarkup('sale_id','Ventes',sales.filter(s=>!s.cancelled_at).map(s=>option(s.id,s.customer+' · '+fmt(s.total_minor,s.currency)))),(d,k)=>S.p?request('cancel_sale',{sale_id:d.sale_id,party_id:S.e},k):mutations('sale.cancel_personal',{enterprise_id:S.e,sale_id:d.sale_id},k)));
 return html;
}
function printReceipt(s){const w=window.open('','_blank','width=500,height=700');if(!w){notify('Autorise les fenêtres contextuelles pour imprimer.',true);return;}w.document.title='Stock Phone — Reçu';const body=w.document.body;for(let val of ['Stock Phone — reçu',s.id,date(s.created_at),s.customer,'Total : '+fmt(s.total_minor,s.currency),'Payé : '+fmt(s.paid_minor,s.currency),'Impayé constaté : '+fmt(s.written_off_minor||0,s.currency),'Reste : '+fmt(BigInt(s.total_minor)-BigInt(s.paid_minor)-BigInt(s.written_off_minor||0),s.currency)]){const p=w.document.createElement('p');p.textContent=val;body.append(p);}w.print();}
function request(operation,payload,k){return mutations('approval.request',{partnership_id:S.p,operation,payload:clean(payload)},k);}
async function viewWallets(){
 if(!owner())return emptyScope();
 let ws=await list('wallets'),html=pageTable('Caisses',['Nom','Devise','Solde'],ws.map(x=>[esc(x.name),esc(x.currency),fmt(x.balance,x.currency)]));
 html+=section('Caisse',form('Créer',field('name','Nom')+selectMarkup('currency','Devise',curOpts,'DZD'),(d,k)=>mutations('wallet.create',{enterprise_id:S.e,partnership_id:S.p||null,...d},k)));
 if(!S.p)return html+section('Apport',form('Ajouter',selectMarkup('wallet_id','Caisse',walletOpts(ws))+coin('amount','Montant'),(d,k)=>mutations('wallet.personal_fund',{enterprise_id:S.e,wallet_id:d.wallet_id,amount_minor:amount(d.amount)},k)));
 if(!partner)return html;
 html+=section('Opération',form('Demander confirmation',selectMarkup('operation','Opération',['capital','advance','withdraw_capital','withdraw_profit','advance_repay'].map(k=>option(k,t(flowLabels[k]))))+selectMarkup('wallet_id','Caisse',walletOpts(ws))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant'),(d,k)=>request(d.operation,{wallet_id:d.wallet_id,party_id:d.party_id,amount_minor:amount(d.amount)},k)));
 html+=section('Transfert CAD/DZD',form('Demander confirmation',selectMarkup('wallet_id','Caisse source',walletOpts(ws.filter(w=>w.currency==='DZD')))+selectMarkup('destination_wallet_id','Caisse destination',walletOpts(ws.filter(w=>w.currency==='CAD')))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('dzd','Montant DZD')+coin('cad','Montant CAD')+selectMarkup('purpose','Destination du transfert',[option('recover_cost',t('Récupération coût')),option('capital',t('Capital')),option('profit',t('Bénéfices')),option('other',t('Autre'))]),(d,k)=>request('fx',{...d,cad_minor:amount(d.cad),dzd_minor:amount(d.dzd)},k)));
 const inv=await list('inventory');
 const finance=await list('finance.details');
 const partyName=id=>partner.parties.find(x=>x.id===id)?.name||id;
 html+=section('Apport marchandises',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(inv))+selectMarkup('party_id','Entreprise',partnerParties(),S.e),(d,k)=>request('goods_capital',d,k))+table(['Entreprise','Montant'],finance.goods.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,x.currency)])));
 html+=section('Dettes fournisseurs',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(inv))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+field('supplier','Fournisseur')+field('due_date','Échéance','date','',false),(d,k)=>request('supplier_credit',d,k))+table(['Fournisseur','Dette','Échéance'],finance.debts.map(x=>[esc(x.supplier),fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency),esc(x.due_date||'—')]))+form('Demander remboursement',selectMarkup('debt_id','Dette',finance.debts.filter(x=>BigInt(x.total_minor)>BigInt(x.paid_minor)).map(x=>option(x.id,x.supplier+' · '+fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency))))+selectMarkup('wallet_id','Caisse',walletOpts(ws))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant'),(d,k)=>request('supplier_payment',{...d,amount_minor:amount(d.amount)},k)));
 html+=section('Retraits différés',form('Demander confirmation',selectMarkup('withdrawal_kind','Nature',[option('withdraw_capital','Capital'),option('withdraw_profit','Bénéfices')])+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+selectMarkup('wallet_id','Caisse',walletOpts(ws))+coin('amount','Montant'),(d,k)=>request('defer_withdrawal',{...d,amount_minor:amount(d.amount)},k))+table(['Entreprise','Montant','Statut',''],finance.deferred.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,x.currency),status(x.status),x.status==='pending'?btn('Payer',()=>request('deferred_pay',{deferred_id:x.id,wallet_id:x.wallet_id,party_id:x.party_id},crypto.randomUUID()))+' '+btn('Annuler',()=>request('deferred_cancel',{deferred_id:x.id,wallet_id:x.wallet_id,party_id:x.party_id},crypto.randomUUID())):'—'])));
 html+=section('Réinvestir bénéfices',form('Demander confirmation',selectMarkup('party_id','Entreprise',partnerParties(),S.e)+selectMarkup('wallet_id','Caisse',walletOpts(ws.filter(w=>w.currency==='DZD')))+coin('amount','Montant'),(d,k)=>request('reinvest_profit',{...d,amount_minor:amount(d.amount)},k))+table(['Entreprise','Montant'],finance.reinvestments.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,'DZD')])));
 const month=new Date().toISOString().slice(0,7);
 const report=await list('reports.monthly',{month});
 html+=section('Mouvements de caisse · '+month,table(['Devise','Opération','Montant'],report.cash.map(x=>[esc(x.currency),esc(flowLabels[x.kind]||x.kind),fmt(x.amount_minor,x.currency)])));
 html+=section('Clôturer partenariat','<p>Uniquement une fois le stock, les dettes, les caisses et les droits de chacun réglés.</p>'+btn('Demander confirmation',()=>request('close_partnership',{},crypto.randomUUID())));
 html+=section('Dépense',form('Demander confirmation',selectMarkup('wallet_id','Caisse',walletOpts(ws))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+selectMarkup('inventory_id','Produit',options(inv))+coin('amount','Montant')+note('note','Note',true),(d,k)=>request('expense',{...d,amount_minor:amount(d.amount)},k)));
 return html;
}
async function viewApprovals(){
 if(!partner)return needPartner();let [rows,ws,iv,ls]=await Promise.all([list('approvals'),list('wallets'),list('inventory'),list('lots')]);const labels={wallet_id:'Caisse source',destination_wallet_id:'Caisse destination',party_id:'Entreprise',inventory_id:'Produit',lot_id:'Lot',amount_minor:'Montant',cad_minor:'Montant CAD',dzd_minor:'Montant DZD',purpose:'Destination du transfert',note:'Note',cost_kind:'Coût',payment_source:'Source',decision:'Incident',sale_id:'Ventes',supplier:'Fournisseur',due_date:'Échéance',debt_id:'Dette fournisseur',deferred_id:'Retrait différé',withdrawal_kind:'Nature du retrait',reservation_id:'Réservation',reason:'Motif',product_name:'Produit',imei:'IMEI',serial:'Numéro de série',old_imei:'Ancien IMEI',old_serial:'Ancienne série',new_imei:'Nouvel IMEI',new_serial:'Nouvelle série',refund_minor:'Montant remboursé',old_amount_minor:'Ancien prix',new_amount_minor:'Nouveau prix',base_paid_minor:'Encaissé avant correction',version:'Version',schedule:'Échéancier'};function approvalPayload(r){return table(['Opération','Résultat'],Object.entries(r.payload).filter(([k])=>labels[k]).map(([k,v])=>[esc(t(labels[k])),esc(k==='schedule'?JSON.stringify(v):k.endsWith('_minor')&&r.operation==='correct_sale'?fmt(v,'')+' (devise de vente)':k.endsWith('_minor')?fmt(v,k==='cad_minor'?'CAD':k==='dzd_minor'?'DZD':ws.find(w=>w.id===r.payload.wallet_id)?.currency):k.includes('wallet_id')?ws.find(w=>w.id===v)?.name||v:k==='party_id'?partner.parties.find(x=>x.id===v)?.name||v:k==='inventory_id'?iv.find(x=>x.id===v)?.name||v:k==='lot_id'?ls.find(x=>x.id===v)?.reference||v:v)]));}return rows.length?rows.map(r=>section(t(flowLabels[r.operation]||r.operation),'<div class="toolbar">'+status(r.status)+'<span class="muted">'+esc(date(r.created_at))+'</span></div>'+approvalPayload(r)+table(['Parties','Statut','Motif'],r.votes.map(v=>[esc(partner.parties.find(p=>p.id===v.enterprise_id)?.name||v.enterprise_id),v.approved?status('applied'):status('rejected'),esc(v.reason)]))+(r.status==='pending'&&!r.votes.some(v=>v.enterprise_id===S.e)?'<div class="actions">'+btn('Approuver',()=>mutations('approval.vote',{partnership_id:S.p,enterprise_id:S.e,id:r.id,approved:true},crypto.randomUUID()))+'</div>'+form('Refuser',field('reason','Motif'),(d,k)=>mutations('approval.vote',{partnership_id:S.p,enterprise_id:S.e,id:r.id,approved:false,reason:d.reason},k)):''))).join(''):'<div class="empty">'+esc(t('Aucune donnée'))+'</div>';
}
async function viewAudit(){if(!owner())return emptyScope();let rows=await list('audit');return pageTable('Historique',['Date','Opération','Résultat'],rows.map(r=>[esc(date(r.created_at)),esc(r.operation),esc(JSON.stringify(r.new_value))]));}
async function viewSettings(){
 let inv=await read('invitations');return pageTable('Invitations',['Entreprise','Partenariat','Date',''],inv.map(x=>[esc(x.from_enterprise),esc(x.partnership),esc(date(x.expires_at)),btn('Accepter',()=>mutations('invite.accept',{enterprise_id:S.e||null,code:x.id},crypto.randomUUID()))]))+section('Code',form('Accepter',field('code','Code'),(d,k)=>mutations('invite.accept',{enterprise_id:S.e||null,code:d.code},k)))+section('Réglages','<p>La version de test conserve les données consultées et les brouillons dans la session en cours. Les opérations financières exigent une connexion.</p>');
}
const views={'Accueil':viewHome,'Entreprises':viewEnterprises,'Partenariats':viewPartners,'Lots':viewLots,'Stock':viewStock,'Ventes':viewSales,'Caisses':viewWallets,'Confirmations':viewApprovals,'Historique':viewAudit,'Réglages':viewSettings};
let renderBusy=false,renderAgain=false;
async function render(){if(renderBusy){renderAgain=true;return;}renderBusy=true;try{do{renderAgain=false;await renderOnce();}while(renderAgain);}finally{renderBusy=false;}}
async function renderOnce(){
 if(!S.session)return;const generation=++S.renderId;forms=[];buttons=[];fseq=0;
 try{
  stores=S.e?await read('stores',{enterprise_id:S.e}):[];if(!stores.some(s=>s.id===S.s))S.s=stores[0]?.id||'';
  partner=S.p&&owner()?await read('partnership',{partnership_id:S.p}):null;
  if(generation!==S.renderId)return;
  scope();navigation();renderDrafts();
  const content=await views[S.page]();if(generation!==S.renderId)return;
  $('main').innerHTML='<div class="toolbar"><h1>'+esc(t(S.page))+'</h1>'+btn('Actualiser',()=>{})+'</div>'+content;
  for(const f of forms){const el=$(f.id);if(!el)continue;let lastKey=null,lastData=null;el.onsubmit=async ev=>{ev.preventDefault();const fd=new FormData(el),data=Object.fromEntries(fd),json=JSON.stringify(data);if(json!==lastData){lastKey=crypto.randomUUID();lastData=json;}const b=el.querySelector('button[type=submit]');b.disabled=true;try{const r=await f.handler(data,lastKey,fd);if(r){notify(r.code?'Code : '+r.code:r.status?'Statut : '+(statusMap[r.status]||r.status):'Enregistré.');lastKey=null;lastData=null;}if(navigator.onLine){await refreshHome();await render();}}catch(e){notify(e.message,true);}finally{b.disabled=false;}};}
  for(const b of buttons){const el=$(b.id);if(!el)continue;el.onclick=async()=>{el.disabled=true;try{const r=await b.handler();if(r&&typeof r==='object')notify(r.status?'Statut : '+(statusMap[r.status]||r.status):'Enregistré.');if(navigator.onLine){S.data.clear();await refreshHome();}await render();}catch(e){notify(e.message,true);}finally{el.disabled=false;}};}
 }catch(err){if(generation===S.renderId)$('main').innerHTML='<h1>'+esc(t(S.page))+'</h1><div class="section"><p>'+esc(err.message)+'</p><button id="retry">'+esc(t('Actualiser'))+'</button></div>';if($('retry'))$('retry').onclick=render;}
}
function lang(){document.documentElement.lang=S.lang;document.documentElement.dir=S.lang==='ar'?'rtl':'ltr';$('language').textContent=S.lang==='ar'?'Français':'العربية';$('environment').textContent=t('Environnement de test');$('login-title').textContent=t('Connexion');$('signin').textContent=t('Se connecter');$('signup').textContent=t('Créer un compte test');$('logout').textContent=t('Déconnexion');$('email-label').firstChild.textContent=t('Courriel');$('password-label').firstChild.textContent=t('Mot de passe');$('login-notice').textContent=S.lang==='ar'?'حساب Supabase تجريبي فقط. لا تستخدم بيانات الدخول للإنتاج.':"Compte de test Supabase uniquement. N'utilise pas les identifiants de production.";connection();if(S.session)render();}
$('language').onclick=()=>{S.lang=S.lang==='fr'?'ar':'fr';lang();};
$('auth-form').onsubmit=async e=>{e.preventDefault();let d=Object.fromEntries(new FormData(e.target));$('signin').disabled=true;try{await auth(d.email,d.password);}catch(err){notify(err.message,true);}finally{$('signin').disabled=false;}};
$('signup').onclick=async()=>{let f=$('auth-form');if(!f.reportValidity())return;let d=Object.fromEntries(new FormData(f));$('signup').disabled=true;try{await auth(d.email,d.password,true);}catch(e){notify(e.message,true);}finally{$('signup').disabled=false;}};
$('logout').onclick=async()=>{if(S.drafts.length&&!confirm('Les brouillons non synchronisés seront perdus. Continuer ?'))return;let session=S.session;S.session=null;S.home=null;S.transferTarget='';S.e=S.p=S.s=S.lot='';S.page='Accueil';S.data.clear();S.pages.clear();S.drafts=[];S.renderId++;$('main').replaceChildren();$('scope').replaceChildren();$('shell').classList.add('hidden');$('logout').classList.add('hidden');$('login').classList.remove('hidden');$('auth-form').reset();if(navigator.onLine&&session)try{await fetchJson('/auth/v1/logout',{},session.access_token);}catch(e){notify('Session locale fermée ; révocation distante non confirmée.',true);}};
lang();
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(console.warn);
