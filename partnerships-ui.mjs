import {language,locale} from './language.mjs';
import {partnerData,summarizePartner} from './partnerships.mjs';
const tr=(fr,ar)=>language==='ar'?ar:fr;
const el=(parent,tag,text='',className='')=>{const n=document.createElement(tag);if(className)n.className=className;if(text)n.textContent=text;parent.append(n);return n;};
const fmt=(n,c='CAD')=>Number.isFinite(n)?new Intl.NumberFormat(locale,{style:'currency',currency:c,currencyDisplay:'code',maximumFractionDigits:2}).format(n):'—';
const number=(n,d=4)=>Number.isFinite(n)?new Intl.NumberFormat(locale,{maximumFractionDigits:d}).format(n):'—';
const kindLabel=k=>({capital:tr('Apport de capital','مساهمة في رأس المال'),expense:tr('Dépense','مصروف'),transfer:tr('Transfert reçu','تحويل مستلم')})[k]||k;
const sideLabel=s=>s==='partner'?tr('Partenaire','الشريك'):tr('Magasin','المتجر');
const errors={
 'partner-email-invalid':()=>tr('Adresse Google invalide. Vérifie le courriel.','عنوان Google غير صالح. تحقق من البريد الإلكتروني.'),
 'partner-link-limit':()=>tr('Limite de partenariats pour ce compte atteinte.','تم بلوغ الحد الأقصى للشراكات لهذا الحساب.'),
 'partner-invalid':()=>tr('Vérifie le nom, le taux et le pourcentage.','تحقق من الاسم والسعر والنسبة.'),
 'partner-duplicate':()=>tr('Ce partenariat existe déjà.','هذا الشريك موجود بالفعل.'),
 'entry-invalid':()=>tr('Vérifie les montants, la devise, le taux et le motif.','تحقق من المبلغ والعملة والسعر والسبب.'),
 'assignment-invalid':()=>tr('Sélectionne de 1 à 100 téléphones différents.','اختر من 1 إلى 100 هاتف مختلف.'),
 'assignment-sold':()=>tr('Une vente déjà affectée ne peut pas être déplacée.','لا يمكن نقل بيع مخصص بالفعل.'),
 'partner-access':()=>tr('Réservé aux administrateurs ayant tous les droits.','خاص بالمسؤولين ذوي الصلاحيات الكاملة.')
};
function field(parent,label,type='text',defaultValue=''){
 const wrap=el(parent,'label',label,'form-field');const input=el(wrap,'input');
 input.type=type;input.required=true;input.value=defaultValue;
 if(type==='number'){input.inputMode='decimal';input.step='0.01';input.min='0';input.autocomplete='off';}
 else{input.maxLength=120;input.autocomplete='off';}
 return input;
}
function choose(parent,label,options,value){
 const wrap=el(parent,'label',label,'form-field');const select=el(wrap,'select');
 for(const [v,t] of options){const o=el(select,'option',t);o.value=v;}
 if(value!==undefined)select.value=value;return select;
}
function button(parent,label,fn,primary=false){
 const b=el(parent,'button',label,'btn '+(primary?'btn-dark':'btn-outline'));b.type='button';b.onclick=fn;return b;
}
function card(parent,title){const c=el(parent,'section','','panel partnership-card');el(c,'h2',title);return c;}
function details(parent,title){const d=el(parent,'details','','panel partnership-card');el(d,'summary',title);return d;}
function metric(parent,label,value,sub=''){
 const x=el(parent,'div','','partnership-metric');el(x,'small',label);el(x,'strong',value);if(sub)el(x,'small',sub);
}
function metrics(parent){return el(parent,'div','','partnership-metrics');}
function submit(form,label,fn){
 const b=el(form,'button',label,'btn btn-dark');b.type='submit';
 form.onsubmit=e=>{e.preventDefault();void fn();};return b;
}
function reportError(e){return errors[e.message]?.()||(e.code==='permission-denied'?tr('Firebase refuse l’accès. Publie les nouvelles règles Firestore puis actualise.','رفض Firebase الوصول. انشر قواعد Firestore الجديدة ثم حدّث الصفحة.'):e.message);}
const cashText=v=>fmt(v.CAD)+' · '+fmt(v.DZD,'DZD');
const when=raw=>{try{return new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(raw));}catch{return '';}};
export function createPartnershipPage(host,{load,save,storeName=''}){
 let data=null,selected='',busy=false,seq=0,message='',failed=false;
 const checked=new Set();let search='',filter='unassigned';
 async function refresh(){
   const token=++seq;
   if(!data){host.replaceChildren();el(host,'p',tr('Chargement des partenariats…','جارٍ تحميل الشراكات…'));}
   try{const next=await load();if(token!==seq)return;data=next;failed=false;render();}
   catch(e){if(token!==seq)return;data=null;host.replaceChildren();
     const panel=card(host,tr('Partenariats indisponibles','الشراكات غير متاحة'));el(panel,'p',reportError(e),'partnership-warning');
     if(e.code==='permission-denied'){const a=el(panel,'a',tr('Ouvrir les règles Firestore','فتح قواعد Firestore'));a.href='https://console.firebase.google.com/project/stock-phone-8179e/firestore/rules';a.target='_blank';a.rel='noopener noreferrer';}
     button(panel,tr('Réessayer','إعادة المحاولة'),refresh);
   }
 }
 async function act(action,payload,onSuccess){
   if(busy)return;busy=true;failed=false;message='';
   const controls=[...host.querySelectorAll('button,input,select')].map(n=>[n,n.disabled]);
   for(const [n] of controls)n.disabled=true;
   try{
     const result=await save(action,payload);onSuccess?.(result);
     message=tr('Enregistré dans Firebase.','تم الحفظ في Firebase.');
     await refresh();
   }catch(e){failed=true;message=reportError(e);const status=host.querySelector('.partnership-status');if(status){status.textContent=message;status.classList.add('partnership-warning');}}
   finally{busy=false;for(const [n,was] of controls)n.disabled=was;}
 }
 function render(){
   if(!data)return;
   const {records,phones}=data,{partners,entries,reversed,assignments}=partnerData(records);
   const summaries=partners.map(p=>summarizePartner(p,records,phones));
   host.replaceChildren();
   const status=el(host,'p',message,'partnership-status'+(failed?' partnership-warning':''));status.setAttribute('role','status');
   const tools=el(host,'div','','partnership-actions');
   button(tools,tr('Actualiser','تحديث'),refresh);
   button(tools,tr('Exporter le registre JSON','تصدير سجل JSON'),()=>{
     const blob=new Blob([JSON.stringify({schemaVersion:1,shop:storeName,exportedAt:new Date().toISOString(),records},null,2)],{type:'application/json'});
     const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='stock-phone-partenariats-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
   });
   const total=card(host,tr('Vue globale du magasin','نظرة عامة على المتجر'));
   const all=metrics(total),sum=key=>summaries.some(s=>s[key]===null)?null:summaries.reduce((n,s)=>n+s[key],0);
   metric(all,tr('Partenariats','الشراكات'),String(partners.length));
   metric(all,tr('Capital investi','رأس المال المستثمر'),fmt(sum('invested')));
   metric(all,tr('Stock affecté (coût)','المخزون المخصص (التكلفة)'),fmt(sum('stockCAD')));
   metric(all,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(sum('equity')));
   metric(all,tr('Bénéfice conservé estimé','الأرباح المحتجزة التقديرية'),fmt(sum('retainedProfit')));
   metric(all,tr('Téléphones non affectés','هواتف غير مخصصة'),String(phones.filter(p=>!assignments.has(p.id)).length));
   const creation=details(host,tr('Créer un partenariat','إنشاء شراكة'));creation.open=partners.length===0;
   const createForm=el(creation,'form','','partnership-form');
   const name=field(createForm,tr('Nom du partenaire (Canada)','اسم الشريك (كندا)'));
   const store=field(createForm,tr('Nom du magasin associé (Algérie)','اسم المتجر الشريك (الجزائر)'),'text',storeName);
   const share=field(createForm,tr('Part du partenaire (%)','حصة الشريك (%)'),'number','50');share.max=100;
   const fallback=field(createForm,tr('Taux initial (DZD pour 1 CAD)','السعر الأولي (DZD لكل CAD)'),'number','');fallback.min='0.01';fallback.max='10000';
   const mode=choose(createForm,tr('Source des transferts','مصدر التحويلات'),[
      ['manual',tr('Transferts partiels saisis ici (recommandé)','تحويلات جزئية مسجلة هنا (موصى به)')],
      ['phone',tr('Transferts déjà confirmés par téléphone','التحويلات المؤكدة حسب الهاتف')]
   ]);
   el(createForm,'p',tr('La part du magasin est le complément à 100 %. Le mode de transfert évite tout double comptage. Ces paramètres sont fixés à la création.','حصة المتجر هي الباقي إلى 100%. وضع التحويل يمنع الحساب المزدوج. تحدد الإعدادات عند الإنشاء.'),'partnership-hint');
   submit(createForm,tr('Créer','إنشاء'),()=>act('create',{name:name.value,storeName:store.value,partnerShare:Number(share.value),initialRate:Number(fallback.value),transferMode:mode.value},id=>{selected=id;checked.clear();}));
   if(!partners.length)return;
   if(!partners.some(p=>p.id===selected))selected=partners[0].id;
   const selection=card(host,tr('Choisir un partenariat','اختيار شراكة'));
   const select=choose(selection,tr('Partenaire / magasin','الشريك / المتجر'),partners.map(p=>[p.id,p.name+' · '+p.storeName]),selected);
   select.onchange=()=>{selected=select.value;checked.clear();message='';render();};
   const partner=partners.find(p=>p.id===selected),s=summaries.find(x=>x.partner.id===selected);
   const account=card(host,tr('Accès Google du partenaire','دخول الشريك عبر Google'));
   const linked=partner.partnerEmail||'';
   el(account,'p',linked?tr('Adresse autorisée : ','العنوان المصرح به: ')+linked:tr('Aucun compte Google autorisé pour ce partenariat.','لا يوجد حساب Google مصرح له بهذه الشراكة.'),linked?'partnership-linked':'partnership-hint');
   el(account,'p',tr('Le partenaire se connecte avec cette adresse Google et consulte uniquement ce partenariat. La même adresse peut être autorisée dans plusieurs magasins.','يسجل الشريك الدخول بهذا العنوان ويطلع فقط على هذه الشراكة. يمكن اعتماد نفس العنوان في عدة متاجر.'),'partnership-hint');
   const inviteForm=el(account,'form','','partnership-form');
   const email=field(inviteForm,tr('Adresse du compte Google','عنوان حساب Google'),'email',linked);
   email.maxLength=254;email.autocomplete='email';email.dir='ltr';
   submit(inviteForm,linked?tr('Modifier le compte autorisé','تغيير الحساب المصرح به'):tr('Autoriser le partenaire','السماح للشريك'),()=>{
     const next=email.value.trim().toLowerCase();
     if(next===linked)return;
     if(!confirm(linked?tr('Remplacer l’adresse ? L’ancien compte perdra son accès à ce partenariat.','هل تريد تغيير العنوان؟ سيفقد الحساب القديم الوصول إلى هذه الشراكة.'):tr('Autoriser cette adresse Google à lire les données de ce partenariat ?','السماح لهذا العنوان بقراءة بيانات هذه الشراكة؟')))return;
     return act('link',{partnerId:selected,email:next,before:linked});
   });
   if(linked){
     const inviteActions=el(account,'div','','partnership-actions');
     const url=new URL(location.href);url.hash='';url.search='';
     const invitationText=tr('Ton accès Stock Phone est autorisé pour ','تم السماح لك بدخول Stock Phone لشراكة ')+partner.storeName+'. '+tr('Ouvre ce lien et choisis Se connecter avec Google, avec ton compte ','افتح هذا الرابط وسجل الدخول بحساب Google ')+linked+' : '+url.href;
     const mail=el(inviteActions,'a',tr('Préparer le courriel d’invitation','إعداد رسالة الدعوة'),'btn btn-outline');
     mail.href='mailto:'+encodeURIComponent(linked)+'?subject='+encodeURIComponent('Stock Phone – '+tr('Invitation partenaire','دعوة شريك'))+'&body='+encodeURIComponent(invitationText);
     button(inviteActions,tr('Copier l’invitation','نسخ الدعوة'),async()=>{
       try{await navigator.clipboard.writeText(invitationText);status.textContent=tr('Invitation copiée. Envoie-la au partenaire.','تم نسخ الدعوة. أرسلها للشريك.');}catch{prompt(tr('Copie cette invitation :','انسخ هذه الدعوة:'),invitationText);}
     });
     button(inviteActions,tr('Retirer l’accès','إلغاء الوصول'),()=>{
       if(confirm(tr('Retirer cet accès Google ? Les données financières seront conservées.','إلغاء وصول Google؟ ستبقى البيانات المالية محفوظة.')))void act('link',{partnerId:selected,email:'',before:linked});
     });
     el(account,'small',tr('L’autorisation est enregistrée dans Firebase. L’envoi du courriel reste à faire.','تم تسجيل التصريح في Firebase. يجب إرسال الدعوة.'),'partnership-hint');
   }
   const overview=card(host,partner.name+' · '+partner.storeName);
   const grid=metrics(overview);
   metric(grid,tr('Taux moyen DZD / CAD','متوسط السعر DZD / CAD'),number(s.averageRate),s.hasActualRate?tr('Pondéré (transferts reçus)','مرجح (التحويلات المستلمة)'):tr('Taux initial provisoire','السعر الأولي المؤقت'));
   metric(grid,tr('Capital total investi','إجمالي رأس المال المستثمر'),fmt(s.invested));
   metric(grid,tr('Stock au coût','المخزون بالتكلفة'),fmt(s.stockCAD),fmt(s.stockDZD,'DZD')+' · '+s.stockCount+' '+tr('téléphones','هاتف'));
   metric(grid,tr('Ventes','المبيعات'),fmt(s.sales.DZD,'DZD'),fmt(s.sales.CAD)+' · '+s.sold+' '+tr('vendus','مباع'));
   metric(grid,tr('Cash Canada (théorique)','نقد كندا (نظري)'),fmt(s.cash.CAD));
   metric(grid,tr('Cash Algérie (théorique)','نقد الجزائر (نظري)'),fmt(s.cash.DZD,'DZD'));
   metric(grid,tr('Reçu au Canada','المستلم في كندا'),fmt(s.transferredCAD),fmt(s.transferredDZD,'DZD'));
   metric(grid,tr('Dépenses hors téléphone','المصاريف خارج تكلفة الهاتف'),cashText(s.expenses));
   metric(grid,tr('Marge sur ventes estimée','هامش المبيعات التقديري'),fmt(s.commercialProfit));
   metric(grid,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(s.equity));
   metric(grid,tr('Bénéfice conservé (ou perte)','الأرباح المحتجزة (أو الخسارة)'),fmt(s.retainedProfit));
   el(overview,'p',tr('Capital actuel = caisse CAD + caisse DZD convertie + stock au coût. Le bénéfice conservé inclut la variation de change ; ce n’est pas un solde bancaire vérifié.','رأس المال الحالي = نقد CAD + نقد DZD محول + المخزون بالتكلفة. تشمل الأرباح المحتجزة تغير سعر الصرف، وليست رصيدًا مصرفيًا مؤكدا.'),'partnership-hint');
   if(s.cash.CAD<-.005||s.cash.DZD<-.005)el(overview,'p',tr('Caisse théorique négative : vérifie les apports, achats et transferts manquants.','رصيد نقدي نظري سلبي: راجع المساهمات والمشتريات والتحويلات الناقصة.'),'partnership-warning');
   if(s.missing.length||s.review.length)el(overview,'p',tr('Attention : données incomplètes ou à vérifier. Les totaux sont provisoires.','تنبيه: بيانات ناقصة أو تحتاج مراجعة. الإجماليات مؤقتة.')+' '+(s.missing.length+s.review.length),'partnership-warning');
   const split=card(host,tr('Répartition et capital de chacun','توزيع الأرباح ورأس مال كل طرف'));
   for(const [side,label,percent,profit,current] of [['partner',partner.name,partner.partnerShare,s.partnerProfit,s.partnerCurrent],['store',partner.storeName,100-partner.partnerShare,s.storeProfit,s.storeCurrent]]){
     const row=el(split,'div','','partnership-side');el(row,'h3',label+' · '+number(percent,2)+' %');
     const g=metrics(row);metric(g,tr('Mise initiale','المساهمة الأولية'),fmt(s.initial[side]));metric(g,tr('Apports cumulés','إجمالي المساهمات'),fmt(s.capital[side]));metric(g,tr('Part du résultat','حصة النتيجة'),fmt(profit));metric(g,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(current));
   }
   const ledger=card(host,tr('Enregistrer une opération','تسجيل عملية'));
   el(ledger,'p',partner.transferMode==='manual'?tr('Saisis chaque transfert reçu partiellement ici. Les remises confirmées par IMEI ne sont pas comptées dans ce partenariat.','سجل كل تحويل مستلم جزئيا هنا. لا تحسب التحويلات المؤكدة حسب IMEI في هذه الشراكة.'):tr('Les transferts sont calculés automatiquement à partir des ventes affectées et confirmées dans Transferts d’argent.','تحسب التحويلات تلقائيًا من المبيعات المخصصة والمؤكدة في صفحة التحويلات.'),'partnership-hint');
   const f=el(ledger,'form','','partnership-form');
   const kind=choose(f,tr('Type','النوع'),[['capital',kindLabel('capital')],...(partner.transferMode==='manual'?[['transfer',kindLabel('transfer')]]:[]),['expense',kindLabel('expense')]]);
   const dynamic=el(f,'div');let collect;
   function fields(){
     dynamic.replaceChildren();
     if(kind.value==='transfer'){
       const cad=field(dynamic,tr('CAD réellement reçus','CAD المستلم فعليا'),'number');
       const dzd=field(dynamic,tr('DZD réellement envoyés / débités','DZD المرسل / المخصوم فعليا'),'number');
       const preview=el(dynamic,'p','—','partnership-hint');
       const update=()=>{preview.textContent=Number(cad.value)>0&&Number(dzd.value)>0?tr('Taux de ce transfert : ','سعر هذا التحويل: ')+number(Number(dzd.value)/Number(cad.value))+' DZD / CAD':'—';};
       cad.oninput=dzd.oninput=update;
       collect=()=>({cad:Number(cad.value),dzd:Number(dzd.value)});
     }else{
       const currency=choose(dynamic,tr('Devise','العملة'),[['CAD','CAD'],['DZD','DZD']]);
       const am=field(dynamic,tr('Montant','المبلغ'),'number');
       if(kind.value==='capital'){
         const side=choose(dynamic,tr('Apport de','مساهمة من'),[['partner',partner.name],['store',partner.storeName]]);
         const initial=choose(dynamic,tr('Nature de l’apport','نوع المساهمة'),[['yes',tr('Mise de fonds initiale','مساهمة أولية')],['no',tr('Apport supplémentaire','مساهمة إضافية')]]);
         const fx=field(dynamic,tr('Taux de cet apport (DZD / CAD)','سعر هذه المساهمة (DZD / CAD)'),'number',String(partner.initialRate));fx.min='0.01';fx.step='0.0001';
         function rateField(){fx.disabled=currency.value==='CAD';fx.parentElement.hidden=fx.disabled;}currency.onchange=rateField;rateField();
         collect=()=>({currency:currency.value,amount:Number(am.value),side:side.value,initial:initial.value==='yes',rate:currency.value==='CAD'?1:Number(fx.value)});
       }else{el(dynamic,'p',tr('Ne ressaisis pas les frais déjà compris dans le coût d’un téléphone.','لا تعاود تسجيل المصاريف المدرجة في تكلفة الهاتف.'),'partnership-hint');collect=()=>({currency:currency.value,amount:Number(am.value)});}
     }
   }
   kind.onchange=fields;fields();
   const note=field(f,tr('Motif / référence','السبب / المرجع'));
   submit(f,tr('Enregistrer l’opération','حفظ العملية'),()=>act('entry',{partnerId:selected,kind:kind.value,note:note.value,...collect()}));
   const assign=card(host,tr('Affecter des téléphones','تخصيص الهواتف'));
   el(assign,'p',tr('Sélectionne plusieurs téléphones, puis affecte-les au partenariat choisi. Une vente déjà affectée reste liée à son partenaire.','اختر عدة هواتف ثم خصصها للشراكة المحددة. يبقى البيع المخصص مرتبطًا بشريكه.'),'partnership-hint');
   const q=field(assign,tr('Rechercher IMEI ou modèle','البحث عن IMEI أو موديل'),'search',search);q.required=false;
   const filterSelect=choose(assign,tr('Afficher','عرض'),[['unassigned',tr('Non affectés','غير مخصصة')],['selected',tr('Ce partenaire','هذا الشريك')],['all',tr('Tous les téléphones','جميع الهواتف')]],filter);
   const selectionCount=el(assign,'p');
   const assignButtons=el(assign,'div','','partnership-actions');
   const set=button(assignButtons,tr('Affecter la sélection','تخصيص المحدد'),()=>confirmAssignment(selected),true);
   const unset=button(assignButtons,tr('Retirer l’affectation','إلغاء التخصيص'),()=>confirmAssignment(''));
   const mark=button(assignButtons,tr('Tout sélectionner (max. 100)','تحديد الكل (100 كحد أقصى)'),()=>{for(const p of visiblePhones().filter(eligible)){if(checked.size>=100)break;checked.add(p.id);}phoneList();});
   button(assignButtons,tr('Tout désélectionner','إلغاء تحديد الكل'),()=>{checked.clear();phoneList();});
   const list=el(assign,'div','','partnership-phone-list');
   function eligible(p){return p.status!=='sold'||!assignments.has(p.id);}
   function visiblePhones(){
     const key=search.trim().toLocaleLowerCase();
     return phones.filter(p=>(filter==='all'||filter==='selected'&&assignments.get(p.id)===selected||filter==='unassigned'&&!assignments.has(p.id))&&(!key||[p.imei,p.imei2,p.brand,p.model,p.capacity].some(v=>String(v||'').toLocaleLowerCase().includes(key))));
   }
   function phoneList(){
     list.replaceChildren();
     selectionCount.textContent=checked.size+' / 100 '+tr('sélectionnés','محدد');
     set.disabled=unset.disabled=checked.size===0;
     const visible=visiblePhones();mark.disabled=!visible.some(eligible);
     if(!visible.length)el(list,'p',tr('Aucun téléphone correspondant','لا توجد هواتف مطابقة'));
     for(const p of visible){
       const label=el(list,'label','','partnership-phone');
       const input=el(label,'input');input.type='checkbox';input.checked=checked.has(p.id);input.disabled=!eligible(p);
       const info=el(label,'span');el(info,'strong',[p.brand,p.model,p.capacity].filter(Boolean).join(' '));
       const who=partners.find(x=>x.id===assignments.get(p.id));el(info,'small',[p.imei,who?who.name+' · '+who.storeName:tr('Non affecté','غير مخصص'),p.status==='sold'?tr('Vendu','مباع'):p.status==='transit'?tr('En transit','قيد الشحن'):tr('En stock','في المخزون')].join(' · '));
       input.onchange=()=>{if(input.checked){if(checked.size>=100){input.checked=false;return;}checked.add(p.id);}else checked.delete(p.id);selectionCount.textContent=checked.size+' / 100 '+tr('sélectionnés','محدد');set.disabled=unset.disabled=!checked.size;};
     }
   }
   function confirmAssignment(id){
     if(!checked.size)return;
     if(!confirm(tr('Confirmer l’affectation de ','تأكيد تخصيص ')+checked.size+tr(' téléphone(s) ? Les totaux seront recalculés.',' هاتف؟ ستعاد حساب الإجماليات.')))return;
     const ids=[...checked],before=Object.fromEntries(ids.map(i=>[i,assignments.get(i)||'']));
     act('assign',{partnerId:id,ids,before},()=>checked.clear());
   }
   q.oninput=()=>{search=q.value;phoneList();};filterSelect.onchange=()=>{filter=filterSelect.value;checked.clear();phoneList();};phoneList();
   const history=details(host,tr('Historique des opérations','سجل العمليات'));history.open=true;
   const related=entries.filter(e=>e.partnerId===selected).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
   if(!related.length)el(history,'p',tr('Aucune opération enregistrée.','لا توجد عمليات مسجلة.'));
   for(const e of related){
     const item=el(history,'article','','partnership-history-row');
     el(item,'strong',kindLabel(e.kind)+(reversed.has(e.id)?' · '+tr('Annulé','ملغى'):''));
     el(item,'p',e.kind==='transfer'?fmt(e.cad)+' ← '+fmt(e.dzd,'DZD')+' · '+number(e.dzd/e.cad)+' DZD/CAD':fmt(e.amount,e.currency)+(e.kind==='capital'?' · '+sideLabel(e.side):''));
     el(item,'small',[when(e.at),e.note,e.actorEmail].filter(Boolean).join(' · '));
     if(!reversed.has(e.id))button(item,tr('Annuler cette opération','إلغاء هذه العملية'),()=>{
       const reason=prompt(tr('Motif de l’annulation (max. 120 caractères)','سبب الإلغاء (120 حرفًا كحد أقصى)'));if(reason?.trim())act('reverse',{partnerId:selected,entryId:e.id,note:reason.trim()});
     });
     else{const rev=records.find(r=>r.type==='reversal'&&r.entryId===e.id);if(rev)el(item,'small',tr('Annulation : ','الإلغاء: ')+rev.note+' · '+when(rev.at));}
   }
   const audit=details(host,tr('Historique des affectations','سجل التخصيص'));
   for(const r of records.filter(r=>r.type==='assignmentAudit'&&r.changes?.some(c=>c.partnerId===selected||c.previous===selected)).sort((a,b)=>String(b.at).localeCompare(String(a.at)))){
     el(audit,'p',when(r.at)+' · '+r.changes.length+' '+tr('téléphone(s)','هاتف')+' · '+r.actorEmail);
   }
 }
 return {refresh};
}

export function mountGlobalPartnershipReport(parent,load){
 const panel=details(parent,tr('Vue financière de tous les magasins','الملخص المالي لجميع المتاجر'));
 const body=el(panel,'div','','partnership-global');
 let busy=false;
 button(panel,tr('Charger / actualiser les magasins','تحميل / تحديث المتاجر'),async()=>{
   if(busy)return;busy=true;body.replaceChildren();el(body,'p',tr('Chargement…','جارٍ التحميل…'));
   try{
     const stores=await load();body.replaceChildren();
     const incomplete=stores.filter(x=>x.error);
     if(incomplete.length)el(body,'p',tr('Certains magasins ne sont pas accessibles ou ont été modifiés pendant la lecture. Les totaux globaux ne sont pas affichés.','بعض المتاجر غير متاحة أو تغيرت أثناء القراءة. لا تظهر الإجماليات العامة.'),'partnership-warning');
     const groups=stores.filter(x=>!x.error).map(x=>({...x,summaries:partnerData(x.records).partners.map(p=>summarizePartner(p,x.records,x.phones))}));
     const all=groups.flatMap(x=>x.summaries);
     if(!incomplete.length){
       const g=metrics(body),sum=k=>all.some(x=>x[k]===null)?null:all.reduce((n,x)=>n+x[k],0);
       metric(g,tr('Magasins','المتاجر'),String(stores.length));metric(g,tr('Partenariats','الشراكات'),String(all.length));metric(g,tr('Capital investi','رأس المال المستثمر'),fmt(sum('invested')));metric(g,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(sum('equity')));metric(g,tr('Résultat conservé estimé','النتيجة المحتجزة التقديرية'),fmt(sum('retainedProfit')));
     }
     for(const shop of groups){
       const section=el(body,'section','','partnership-side');el(section,'h3',shop.name);
       if(!shop.summaries.length)el(section,'p',tr('Aucun partenariat','لا توجد شراكات'));
       for(const s of shop.summaries){
         const g=metrics(section);metric(g,s.partner.name+' · '+s.partner.storeName,fmt(s.invested),tr('Capital investi','رأس المال المستثمر'));metric(g,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(s.equity));metric(g,tr('Bénéfice conservé estimé','الأرباح المحتجزة التقديرية'),fmt(s.retainedProfit));metric(g,tr('Taux moyen DZD/CAD','متوسط سعر الصرف DZD/CAD'),number(s.averageRate));
         if(s.missing.length||s.review.length||s.cash.CAD<-.005||s.cash.DZD<-.005)el(section,'p',tr('Données à vérifier ; estimation provisoire.','بيانات للمراجعة؛ تقدير مؤقت.'),'partnership-warning');
       }
     }
     for(const s of incomplete)el(body,'p',s.name+' · '+tr('Lecture impossible','تعذرت القراءة'));
   }catch(e){body.replaceChildren();el(body,'p',reportError(e),'partnership-warning');}
   finally{busy=false;}
 });
}


// This portal deliberately contains no financial or inventory mutation controls.
export function mountPartnerAccount(parent,{list,load,initialLinks=[]}){
  const panel=card(parent,tr('Mon espace partenaire','مساحة الشريك'));
  panel.classList.add('partner-account');
  el(panel,'p',tr('Vue personnelle · lecture seule','عرض شخصي · للقراءة فقط'),'partnership-hint');
  const status=el(panel,'p','','partnership-status');status.setAttribute('role','status');
  const body=el(panel,'div','','partner-account-body');
  let busy=false,selection='',items=[];
  const reload=button(panel,tr('Actualiser mes partenariats','تحديث شراكاتي'),refresh);
  function display(){
    body.replaceChildren();
    if(!items.length){el(body,'p',tr('Aucun partenariat accessible. Vérifie le compte Google avec le magasin.','لا توجد شراكات متاحة. تحقق من حساب Google مع المتجر.'));return;}
    const complete=items.filter(i=>!i.error);
    if(complete.length===items.length){
      const all=complete.map(i=>summarizePartner(i.records[0],i.records,i.phones));
      const g=metrics(body),sum=k=>all.some(x=>x[k]===null)?null:all.reduce((n,x)=>n+x[k],0);
      metric(g,tr('Mes partenariats','شراكاتي'),String(items.length));
      metric(g,tr('Mes mises initiales','مساهماتي الأولية'),fmt(all.reduce((n,x)=>n+x.initial.partner,0)));
      metric(g,tr('Mes apports cumulés','إجمالي مساهماتي'),fmt(all.reduce((n,x)=>n+x.capital.partner,0)));
      metric(g,tr('Mon bénéfice conservé estimé','أرباحي المحتجزة التقديرية'),fmt(sum('partnerProfit')));
      metric(g,tr('Mon capital actuel estimé','رأس مالي الحالي التقديري'),fmt(sum('partnerCurrent')));
      if(all.some(s=>s.missing.length||s.review.length||s.cash.CAD<-.005||s.cash.DZD<-.005))el(body,'p',tr('Certaines données sont à vérifier : les estimations sont provisoires.','بعض البيانات تحتاج مراجعة: التقديرات مؤقتة.'),'partnership-warning');
    }else el(body,'p',tr('Certains partenariats ne sont pas accessibles. Aucun total global incomplet n’est affiché.','بعض الشراكات غير متاحة. لن يظهر إجمالي ناقص.'),'partnership-warning');
    if(!items.some(i=>i.id===selection))selection=items[0].id;
    const picker=choose(body,tr('Magasin / partenariat','المتجر / الشراكة'),items.map(i=>[i.id,i.error?tr('Partenariat indisponible','شراكة غير متاحة'):i.storeName+' · '+i.records[0].name+' / '+i.records[0].storeName]),selection);
    picker.onchange=()=>{selection=picker.value;display();};
    const item=items.find(i=>i.id===selection);
    if(item.error){el(body,'p',tr('Impossible de lire ce partenariat. Actualise ou contacte le magasin.','تعذرت قراءة هذه الشراكة. حدّث الصفحة أو اتصل بالمتجر.'),'partnership-warning');return;}
    const partner=item.records[0],s=summarizePartner(partner,item.records,item.phones);
    const detail=card(body,item.storeName+' · '+partner.name+' / '+partner.storeName);
    const g=metrics(detail);
    metric(g,tr('Ma part du résultat','حصتي من النتيجة'),number(partner.partnerShare,2)+' %');
    metric(g,tr('Ma mise initiale','مساهمتي الأولية'),fmt(s.initial.partner));
    metric(g,tr('Mes apports','مساهماتي'),fmt(s.capital.partner));
    metric(g,tr('Mon bénéfice estimé','أرباحي التقديرية'),fmt(s.partnerProfit));
    metric(g,tr('Mon capital actuel estimé','رأس مالي الحالي التقديري'),fmt(s.partnerCurrent));
    metric(g,tr('Capital total du partenariat','إجمالي رأس مال الشراكة'),fmt(s.invested));
    metric(g,tr('Taux moyen DZD / CAD','متوسط سعر الصرف DZD / CAD'),number(s.averageRate),s.hasActualRate?tr('Pondéré','مرجح'):tr('Taux initial','السعر الأولي'));
    metric(g,tr('Stock au coût','المخزون بالتكلفة'),fmt(s.stockCAD),fmt(s.stockDZD,'DZD')+' · '+s.stockCount+' '+tr('téléphones','هاتف'));
    metric(g,tr('Ventes','المبيعات'),cashText(s.sales),s.sold+' '+tr('vendus','مباع'));
    metric(g,tr('Transferts reçus','التحويلات المستلمة'),fmt(s.transferredCAD),fmt(s.transferredDZD,'DZD'));
    metric(g,tr('Dépenses','المصروفات'),cashText(s.expenses));
    if(s.missing.length||s.review.length||s.cash.CAD<-.005||s.cash.DZD<-.005)el(detail,'p',tr('Données à vérifier ; estimations provisoires.','بيانات للمراجعة؛ التقديرات مؤقتة.'),'partnership-warning');
    const stock=details(body,tr('Mes téléphones affectés','هواتفي المخصصة')+' ('+s.assigned.length+')');stock.open=true;
    const q=field(stock,tr('Rechercher modèle ou IMEI','البحث بالطراز أو IMEI'),'search','');q.required=false;
    const list=el(stock,'div','','partnership-phone-list');
    function renderPhones(){
      list.replaceChildren();
      const terms=q.value.trim().toLowerCase();
      const matching=s.assigned.filter(p=>[p.brand,p.model,p.imei,p.storage,p.color].filter(Boolean).join(' ').toLowerCase().includes(terms));
      if(!matching.length)el(list,'p',tr('Aucun téléphone.','لا توجد هواتف.'));
      const labels={sold:tr('Vendu','مباع'),transit:tr('En transit','قيد الشحن'),reserve:tr('Réservé','محجوز')};
      for(const p of matching){
        const row=el(list,'article','','partner-phone-readonly');const info=el(row,'div');
        el(info,'strong',[p.brand,p.model,p.storage,p.color].filter(Boolean).join(' ')||'—');
        el(info,'small',[p.imei,labels[p.status]||tr('En stock','في المخزون'),p.route].filter(Boolean).join(' · '));
        const buy=p.route==='DZ_DZ'?'DZD':'CAD',sell=['CA_DZ','DZ_DZ'].includes(p.route)?'DZD':'CAD';
        el(row,'small',tr('Achat','الشراء')+' : '+fmt(Number(p.purchasePrice||0),buy)+(p.status==='sold'?' · '+tr('Vente','البيع')+' : '+fmt(Number(p.salePrice||0),sell):''));
      }
    }
    q.oninput=renderPhones;renderPhones();
    const history=details(body,tr('Historique des opérations','سجل العمليات'));history.open=true;
    const {entries,reversed}=partnerData(item.records);
    if(!entries.length)el(history,'p',tr('Aucune opération enregistrée.','لا توجد عمليات مسجلة.'));
    for(const e of entries.filter(e=>e.partnerId===partner.id).sort((a,b)=>String(b.at).localeCompare(String(a.at)))){
      const row=el(history,'article','','partnership-history-row');
      el(row,'strong',kindLabel(e.kind)+(reversed.has(e.id)?' · '+tr('Annulé','ملغى'):''));
      el(row,'p',e.kind==='transfer'?fmt(e.cad)+' ← '+fmt(e.dzd,'DZD')+' · '+number(e.dzd/e.cad)+' DZD/CAD':fmt(e.amount,e.currency)+(e.kind==='capital'?' · '+sideLabel(e.side):''));
      el(row,'small',[when(e.at),e.note].filter(Boolean).join(' · '));
    }
  }
  async function refresh(){
    if(busy)return;
    busy=true;reload.disabled=true;items=[];body.replaceChildren();status.textContent=tr('Chargement…','جارٍ التحميل…');
    try{
      const links=await list();
      items=await Promise.all(links.map(async link=>{try{return {...await load(link),id:link.id};}catch(e){return {id:link.id,error:e.code||e.message};}}));
      status.textContent='';display();
    }catch{status.textContent=tr('Lecture impossible. Réessaie.','تعذرت القراءة. حاول مجددًا.');}
    finally{busy=false;reload.disabled=false;}
  }
  if(initialLinks.length)void refresh();
  return {refresh};
}
