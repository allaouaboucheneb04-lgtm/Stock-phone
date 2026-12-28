import {partnerInvitationUrl,displayPartnerCode,partnerInvitationStatus} from './accounts.mjs?v=80';
import {language,locale} from './language.mjs';
import {partnerData,summarizePartner} from './partnerships.mjs?v=80';
import {activityReport,periodBounds,summarizeGroups,reportCsv,summaryNeedsReview} from './partnership-reports.mjs?v=80';
import {physicalCountry} from './core.mjs?v=80';
import {phonePayment} from './customers.mjs?v=80';
const tr=(fr,ar)=>language==='ar'?ar:fr;
const el=(parent,tag,text='',className='')=>{const n=document.createElement(tag);if(className)n.className=className;if(text)n.textContent=text;parent.append(n);return n;};
const fmt=(n,c='CAD')=>Number.isFinite(n)?new Intl.NumberFormat(locale,{style:'currency',currency:c,currencyDisplay:'code',maximumFractionDigits:2}).format(n):'—';
const number=(n,d=4)=>Number.isFinite(n)?new Intl.NumberFormat(locale,{maximumFractionDigits:d}).format(n):'—';
const kindLabel=k=>({capital:tr('Apport de capital','مساهمة في رأس المال'),expense:tr('Dépense','مصروف'),transfer:tr('Transfert reçu','تحويل مستلم')})[k]||k;
const sideLabel=s=>s==='partner'?tr('Partenaire','الشريك'):tr('Magasin','المتجر');
const stockStatuses=()=>[['all',tr('Tous','الكل')],['stock',tr('En stock','في المخزون')],['reserve',tr('Réservé','محجوز')],['transit',tr('En transit','قيد الشحن')],['sold',tr('Vendu','مباع')]];
const stockCountries=()=>[['all',tr('Tous','الكل')],['CA',tr('Canada','كندا')],['DZ',tr('Algérie','الجزائر')],['transit',tr('En transit','قيد الشحن')],['unknown',tr('À préciser','غير محدد')]];
const countryLabel=p=>stockCountries().find(x=>x[0]===physicalCountry(p))?.[1]||tr('À préciser','غير محدد');
const errors={
 'partner-code-required':()=>tr('Crée un code d’invitation au lieu d’autoriser directement le compte.','أنشئ رمز دعوة بدلاً من السماح بالحساب مباشرة.'),
 'partner-invite-unavailable':()=>tr('Cette invitation n’est plus disponible. Actualise la page.','هذه الدعوة لم تعد متاحة. حدّث الصفحة.'),
 'partner-email-invalid':()=>tr('Adresse courriel invalide.','عنوان البريد الإلكتروني غير صالح.'),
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
const reportKind=k=>({sale:tr('Vente','بيع'),reversal:tr('Annulation','إلغاء')})[k]||kindLabel(k);
const reportState=k=>({active:tr('Enregistré','مسجل'),cancelled:tr('Annulé','ملغى'),audit:tr('Historique','سجل')})[k]||k;
const reportDay=day=>day?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z')):tr('Date inconnue','تاريخ غير معروف');
function reportRowLabel(row){
  return reportKind(row.kind)+(row.originalKind?' · '+reportKind(row.originalKind):'')+(row.kind==='capital'?' · '+sideLabel(row.side)+(row.initial?' · '+tr('Initial','أولي'):''):'');
}
function reportRowMoney(row){
  const values=['CAD','DZD'].filter(c=>Number.isFinite(row[c])).map(c=>fmt(row[c],c));
  return values.join(' · ')||'—';
}
function downloadCsv(name,rows){
  const blob=new Blob([reportCsv(rows)],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'),url=URL.createObjectURL(blob);
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function reportPeriodText(range){
  return !range.from&&!range.to?tr('Toutes les dates','كل التواريخ'):[range.from?reportDay(range.from):tr('Sans date de début','بلا تاريخ بدء'),range.to?reportDay(range.to):tr('Sans date de fin','بلا تاريخ نهاية')].join(' → ');
}
function reportTotals(report){
  return [
    [tr('Ventes facturées','المبيعات المسجلة'),cashText(report.sales),report.saleCount+' '+tr('vendus','مباع')],
    [tr('Encaissé à ce jour sur ces ventes','المقبوض حتى اليوم'),cashText(report.collectedToDate)],
    [tr('Créances à ce jour sur ces ventes','المستحقات حتى اليوم'),cashText(report.receivables)],
    [tr('Paiements à vérifier','المدفوعات للمراجعة'),cashText(report.unverifiedSales)],
    [tr('Apports du partenaire','مساهمات الشريك'),cashText(report.capital.partner)],
    [tr('Apports du magasin','مساهمات المتجر'),cashText(report.capital.store)],
    [tr('Dépenses','المصروفات'),cashText(report.expenses)],
    [tr('Transferts reçus CAD / envoyés DZD','التحويلات المستلمة CAD / المرسلة DZD'),cashText(report.transfer)],
    [tr('Taux moyen des transferts de la période','متوسط سعر تحويلات الفترة'),number(report.transferRate),report.transferRate===null?tr('Aucun transfert valide','لا يوجد تحويل صالح'):'DZD / CAD']
  ];
}
function reportHeader(){
  return [tr('Magasin','المتجر'),tr('Partenaire','الشريك'),tr('Association','الشراكة'),tr('Date locale','التاريخ المحلي'),tr('Date enregistrée','التاريخ المسجل'),tr('Opération','العملية'),tr('État','الحالة'),tr('CAD','CAD'),tr('DZD','DZD'),tr('Taux DZD/CAD','سعر DZD/CAD'),tr('Référence IMEI','مرجع IMEI'),tr('Motif / modèle','السبب / الطراز')];
}
function reportCsvRows(storeName,partner,rows){
  return [reportHeader(),...rows.map(r=>[storeName,partner.name,partner.storeName,r.day,typeof r.at==='string'?r.at:'',reportRowLabel(r),reportState(r.state),r.CAD,r.DZD,r.rate,r.reference,r.note])];
}
function openReportPrint(storeName,partner,report,rows,filterDescription){
  const w=window.open('','_blank');
  if(!w||!w.document)throw Error(tr('Fenêtre bloquée. Autorise les fenêtres contextuelles ou utilise le CSV.','تم حظر النافذة. اسمح بالنوافذ المنبثقة أو استخدم CSV.'));
  try{
    const doc=w.document;
    doc.documentElement.lang=language==='ar'?'ar':'fr';
    doc.documentElement.dir=language==='ar'?'rtl':'ltr';
    doc.title='Stock Phone – '+tr('Rapport d’activité','تقرير النشاط');
    const node=(parent,tag,value='')=>{const n=doc.createElement(tag);n.textContent=value;parent.append(n);return n;};
    const css=node(doc.head,'style','body{font:15px/1.5 system-ui,sans-serif;color:#172b39;margin:24px auto;max-width:900px;padding:0 16px}h1{font-size:24px;margin:8px 0}h2{font-size:18px;margin-top:24px}p{overflow-wrap:anywhere}button{font:inherit;padding:12px 18px;border:1px solid #174c40;background:#12634e;color:white;border-radius:8px;cursor:pointer}dl{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px}dt{font-weight:700}dd{margin:0;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;font-size:12px;overflow-wrap:anywhere}td,th{border-bottom:1px solid #d6dedc;padding:8px;text-align:start;vertical-align:top}th{background:#eff5f3}tr{break-inside:avoid}@media(max-width:600px){dl{grid-template-columns:1fr}.table-scroll{overflow:auto}}@media print{button{display:none}body{margin:0;padding:0;max-width:none}thead{display:table-header-group}@page{margin:12mm}}');
    const body=doc.body;body.replaceChildren();
    const print=node(body,'button',tr('Imprimer / enregistrer en PDF','طباعة / حفظ PDF'));print.onclick=()=>w.print();
    node(body,'h1','Stock Phone · '+tr('Rapport d’activité','تقرير النشاط'));
    node(body,'p',[storeName,partner.name,partner.storeName].filter(Boolean).join(' · '));
    node(body,'p',reportPeriodText(report.range)+' · '+tr('Édité le','تاريخ الإصدار')+' '+when(new Date().toISOString()));
    node(body,'p',tr('Activité enregistrée actuellement, pas un bilan historique. Les opérations annulées sont exclues des totaux.','النشاط المسجل حاليًا، وليس ميزانية تاريخية. العمليات الملغاة مستبعدة من الإجماليات.'));
    if(report.undated||report.invalid||report.missing)node(body,'p',tr('Données à vérifier : dates absentes, opérations invalides ou téléphones manquants.','بيانات للمراجعة: تواريخ مفقودة أو عمليات غير صالحة أو هواتف مفقودة.')+' '+(report.undated+report.invalid+report.missing));
    node(body,'h2',tr('Totaux de la période (tous les types)','إجماليات الفترة (كل الأنواع)'));
    const dl=node(body,'dl');for(const [label,value,sub] of reportTotals(report)){node(dl,'dt',label);node(dl,'dd',value+(sub?' · '+sub:''));}
    node(body,'h2',tr('Opérations sélectionnées','العمليات المحددة')+' ('+rows.length+')');node(body,'p',filterDescription);
    const scroller=node(body,'div');scroller.className='table-scroll';
    const table=node(scroller,'table'),head=node(node(table,'thead'),'tr');
    for(const label of [tr('Date','التاريخ'),tr('Opération','العملية'),tr('Montants','المبالغ'),tr('Référence / motif','المرجع / السبب')])node(head,'th',label);
    const tbody=node(table,'tbody');
    for(const row of rows){const line=node(tbody,'tr');for(const value of [reportDay(row.day),reportRowLabel(row)+' · '+reportState(row.state),reportRowMoney(row)+(Number.isFinite(row.rate)?' · '+number(row.rate)+' DZD/CAD':''),[row.reference,row.note].filter(Boolean).join(' · ')])node(line,'td',value);}
    w.opener=null;w.focus();
  }catch(e){w.close();throw e;}
}
export function mountActivityReport(parent,{partner,records,phones,storeName='',open=false}){
  const panel=details(parent,tr('Rapport d’activité par période','تقرير النشاط حسب الفترة'));panel.classList.add('partner-report');panel.open=open;
  el(panel,'p',tr('Consulte les ventes, apports, dépenses et transferts. Les soldes de capital restent ceux d’aujourd’hui ; ce rapport ne reconstitue pas un bilan historique.','راجع المبيعات والمساهمات والمصاريف والتحويلات. يظل رأس المال هو الرصيد الحالي؛ هذا التقرير ليس ميزانية تاريخية.'),'partnership-hint');
  const fields=el(panel,'div','','partner-report-fields');
  const presets=[['all',tr('Toutes les dates','كل التواريخ')],['today',tr('Aujourd’hui','اليوم')],['week',tr('Cette semaine (lun.)','هذا الأسبوع (الاثنين)')],['month',tr('Ce mois','هذا الشهر')],['custom',tr('Personnalisée','فترة مخصصة')]];
  const period=choose(fields,tr('Période','الفترة'),presets,'all');
  const start=field(fields,tr('Du','من'),'date',''),end=field(fields,tr('Au','إلى'),'date','');start.required=end.required=false;
  const kinds=[['all',tr('Toutes les opérations','كل العمليات')],['sale',reportKind('sale')],['capital',reportKind('capital')],['expense',reportKind('expense')],['transfer',reportKind('transfer')],['reversal',reportKind('reversal')]];
  const kind=choose(fields,tr('Type d’opération','نوع العملية'),kinds,'all');
  const q=field(fields,tr('Recherche IMEI, modèle ou motif','بحث IMEI أو الطراز أو السبب'),'search','');q.required=false;
  const status=el(panel,'p','','partnership-status');status.setAttribute('role','status');
  const totals=el(panel,'div','','partner-report-totals'),results=el(panel,'div','','partner-report-results');
  const actions=el(panel,'div','','partnership-actions');
  let current=null,selected=[],limit=40;
  const csv=button(actions,tr('Exporter CSV','تصدير CSV'),()=>{
    if(!current||!selected.length)return;
    downloadCsv('stock-phone-activite-'+(current.range.from||'tout')+'-'+(current.range.to||'actuel')+'.csv',reportCsvRows(storeName,partner,selected));
  },true);
  const print=button(actions,tr('Imprimer / PDF','طباعة / PDF'),()=>{
    if(!current||!selected.length||selected.length>1000)return;
    try{openReportPrint(storeName,partner,current,selected,kinds.find(x=>x[0]===kind.value)[1]+(q.value?' · '+q.value:''));}
    catch(e){status.textContent=e.message;status.classList.add('partnership-warning');}
  });
  function showRows(){
    results.replaceChildren();
    const count=el(results,'p',tr('Résultats','النتائج')+' : '+selected.length,'partnership-count');count.setAttribute('aria-live','polite');
    if(!selected.length){el(results,'p',tr('Aucune opération pour ces filtres.','لا توجد عمليات لهذه المرشحات.'),'partnership-hint');return;}
    const list=el(results,'div','','partner-report-list');
    for(const r of selected.slice(0,limit)){
      const row=el(list,'article','','partner-report-row'+(r.state==='cancelled'?' report-cancelled':''));
      const info=el(row,'div','','partner-report-row-info');
      el(info,'strong',reportRowLabel(r));el(info,'small',reportDay(r.day)+' · '+reportState(r.state));
      if(r.reference||r.note)el(info,'small',[r.reference,r.note].filter(Boolean).join(' · '));
      const value=el(row,'div','','partner-report-row-money');el(value,'strong',reportRowMoney(r));
      if(Number.isFinite(r.rate))el(value,'small',number(r.rate)+' DZD/CAD');
    }
    if(selected.length>limit)button(results,tr('Afficher plus','عرض المزيد')+' ('+Math.min(40,selected.length-limit)+')',()=>{limit+=40;showRows();});
  }
  function render(reset=true){
    if(reset)limit=40;
    status.textContent='';status.classList.remove('partnership-warning');totals.replaceChildren();results.replaceChildren();current=null;selected=[];csv.disabled=print.disabled=true;
    const custom=period.value==='custom';start.parentElement.hidden=end.parentElement.hidden=!custom;
    if(!custom){const range=periodBounds(period.value);start.value=range.from;end.value=range.to;}
    try{current=activityReport(partner,records,phones,{from:start.value,to:end.value});}
    catch{status.textContent=tr('Vérifie les dates : le début doit précéder ou être égal à la fin.','تحقق من التواريخ: يجب ألا يتجاوز تاريخ البداية تاريخ النهاية.');status.classList.add('partnership-warning');return;}
    const heading=el(totals,'h3',tr('Totaux de la période','إجماليات الفترة'));
    el(totals,'small',reportPeriodText(current.range)+' · '+tr('Tous les types, hors opérations annulées','كل الأنواع، باستثناء العمليات الملغاة'),'partnership-hint');
    const g=metrics(totals);for(const [label,value,sub] of reportTotals(current))metric(g,label,value,sub);
    if(current.undated||current.invalid||current.missing)el(totals,'p',tr('À vérifier (ensemble du partenariat) : ','للمراجعة (الشراكة كاملة): ')+current.undated+' '+tr('lignes sans date valide, ','أسطر بدون تاريخ صالح، ')+current.invalid+' '+tr('lignes invalides, ','أسطر غير صالحة، ')+current.missing+' '+tr('téléphones manquants. Les filtres par date excluent les lignes sans date.','هواتف مفقودة. تستبعد مرشحات التاريخ الأسطر دون تاريخ.'),'partnership-warning');
    const words=q.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    selected=current.rows.filter(r=>(kind.value==='all'||r.kind===kind.value)&&words.every(word=>[r.reference,r.note,reportRowLabel(r),reportState(r.state)].join(' ').toLocaleLowerCase().includes(word)));
    csv.disabled=!selected.length;print.disabled=!selected.length||selected.length>1000;
    if(selected.length>1000)el(totals,'p',tr('Pour imprimer, réduis la période à 1 000 lignes maximum. Le CSV contient toutes les lignes filtrées.','للطباعة قلل الفترة إلى 1000 سطر كحد أقصى. يحتوي CSV على كل الأسطر المصفاة.'),'partnership-hint');
    showRows();
  }
  period.onchange=()=>render();start.onchange=end.onchange=kind.onchange=()=>render();q.oninput=()=>render();render();
  return panel;
}

export function createPartnershipPage(host,{load,save,storeName='',shopId=''}){
 let data=null,selected='',busy=false,seq=0,message='',failed=false;
 const checked=new Set();let search='',filter='unassigned',countryFilter='all',statusFilter='all';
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
     const blob=new Blob([JSON.stringify({schemaVersion:1,shop:storeName,exportedAt:new Date().toISOString(),records:records.map(({partnerInviteCode,...r})=>r)},null,2)],{type:'application/json'});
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
   const store=field(createForm,tr('Nom du magasin associé au partenaire','اسم المتجر المرتبط بالشريك'),'text',storeName);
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
   const account=card(host,tr('Invitation du partenaire','دعوة الشريك'));
   const linked=partner.partnerEmail||'',code=partner.partnerInviteCode||'',pendingEmail=partner.partnerInviteEmail||'',inviteState=partnerInvitationStatus(partner);
   const labels={active:tr('Accès actif','وصول نشط'),pending:tr('En attente d’acceptation','بانتظار القبول'),expired:tr('Invitation expirée','انتهت صلاحية الدعوة'),cancelled:tr('Invitation annulée / accès retiré','ألغيت الدعوة / الوصول'),none:tr('Aucun accès autorisé','لا يوجد وصول مصرح به')};
   el(account,'p',labels[inviteState]+((linked||pendingEmail)?' · '+(linked||pendingEmail):''),linked?'partnership-linked':'partnership-hint');
   el(account,'p',tr('Crée un code, partage-le au partenaire. Il se connecte avec l’adresse invitée vérifiée (Google ou courriel et mot de passe), puis saisit le code dans Réglages. Aucune donnée du partenariat n’est accessible avant son acceptation.','أنشئ رمزًا وشاركه مع الشريك. يسجل الدخول بالبريد المدعو المؤكد (Google أو البريد وكلمة المرور) ثم يدخل الرمز في الإعدادات. لا يمكن الاطلاع على بيانات الشراكة قبل القبول.'),'partnership-hint');
   if(inviteState==='pending'){
     const codeBox=el(account,'div','','partner-invite-code');el(codeBox,'small',tr('Code d’invitation (usage unique)','رمز الدعوة (استخدام واحد)'));
     const visible=el(codeBox,'strong',displayPartnerCode(code));visible.dir='ltr';
     el(codeBox,'small',tr('Expire le ','تنتهي في ')+when(partner.partnerInviteExpires));
     const actions=el(account,'div','','partnership-actions');
     const generic=new URL(location.href);generic.search='';generic.hash='';
     const url=shopId?partnerInvitationUrl(shopId,partner.id,location.href):generic.href;
     const instruction=tr('Invitation Stock Phone pour ','دعوة Stock Phone لـ ')+partner.storeName+' · '+tr('Code : ','الرمز: ')+displayPartnerCode(code)+' · '+tr('Connecte-toi avec cette adresse vérifiée (','سجل الدخول بهذا البريد المؤكد (')+pendingEmail+tr('), puis Réglages → Accepter une invitation : ',') ثم الإعدادات ← قبول الدعوة: ')+url;
     button(actions,tr('Copier le code','نسخ الرمز'),async()=>{try{await navigator.clipboard.writeText(displayPartnerCode(code));status.textContent=tr('Code copié.','تم نسخ الرمز.');}catch{prompt(tr('Copie ce code :','انسخ هذا الرمز:'),displayPartnerCode(code));}});
     if(navigator.share)button(actions,tr('Partager l’invitation','مشاركة الدعوة'),async()=>{try{await navigator.share({title:'Stock Phone',text:instruction});}catch(e){if(e.name!=='AbortError')throw e;}});
     const mail=el(actions,'a',tr('Préparer le courriel d’invitation','إعداد رسالة الدعوة'),'btn btn-outline');mail.href='mailto:'+encodeURIComponent(pendingEmail)+'?subject='+encodeURIComponent('Stock Phone – Invitation partenaire')+'&body='+encodeURIComponent(instruction);
     button(actions,tr('Copier l’invitation','نسخ الدعوة'),async()=>{try{await navigator.clipboard.writeText(instruction);status.textContent=tr('Invitation copiée.','تم نسخ الدعوة.');}catch{prompt(tr('Copie cette invitation :','انسخ هذه الدعوة:'),instruction);}});
   }
   const inviteForm=el(account,'form','','partnership-form');
   const email=field(inviteForm,tr('Adresse courriel du compte','عنوان البريد الإلكتروني للحساب'),'email',linked||pendingEmail);
   email.maxLength=254;email.autocomplete='email';email.dir='ltr';
   submit(inviteForm,inviteState==='pending'?tr('Générer un nouveau code','إنشاء رمز جديد'):linked?tr('Exiger une nouvelle acceptation','طلب قبول جديد'):tr('Créer un code d’invitation','إنشاء رمز دعوة'),()=>{
     const next=email.value.trim().toLowerCase();
     const promptText=linked?tr('L’accès en cours sera retiré, puis le partenaire devra accepter le nouveau code. Continuer ?','سيتم إلغاء الوصول الحالي حتى يقبل الشريك الرمز الجديد. متابعة؟'):inviteState==='pending'?tr('L’ancien code sera annulé. Créer le nouveau ?','سيتم إلغاء الرمز القديم. إنشاء رمز جديد؟'):tr('Créer une invitation pour cette adresse courriel ?','إنشاء دعوة لهذا البريد الإلكتروني؟');
     if(!confirm(promptText))return;
     return act('partner-invite',{partnerId:selected,email:next,before:linked,beforeCode:code});
   });
   if(inviteState==='pending'||inviteState==='expired')button(account,tr('Annuler l’invitation','إلغاء الدعوة'),()=>{if(confirm(tr('Annuler ce code ?','إلغاء هذا الرمز؟')))void act('partner-invite-cancel',{partnerId:selected,before:linked,beforeCode:code});});
   if(linked){
     button(account,tr('Retirer l’accès','إلغاء الوصول'),()=>{if(confirm(tr('Retirer cet accès partenaire ? Les données financières seront conservées.','إلغاء وصول الشريك؟ ستبقى البيانات المالية محفوظة.')))void act('link',{partnerId:selected,email:'',before:linked,beforeCode:code});});
   }
   const overview=card(host,partner.name+' · '+partner.storeName);
   const grid=metrics(overview);
   metric(grid,tr('Taux moyen DZD / CAD','متوسط السعر DZD / CAD'),number(s.averageRate),s.hasActualRate?tr('Pondéré (transferts reçus)','مرجح (التحويلات المستلمة)'):tr('Taux initial provisoire','السعر الأولي المؤقت'));
   metric(grid,tr('Capital total investi','إجمالي رأس المال المستثمر'),fmt(s.invested));
   metric(grid,tr('Stock au coût','المخزون بالتكلفة'),fmt(s.stockCAD),fmt(s.stockDZD,'DZD')+' · '+s.stockCount+' '+tr('téléphones','هاتف'));
   metric(grid,tr('Ventes','المبيعات'),fmt(s.sales.DZD,'DZD'),fmt(s.sales.CAD)+' · '+s.sold+' '+tr('vendus','مباع'));
   metric(grid,tr('Créances clients','مستحقات العملاء'),cashText(s.receivables));
   metric(grid,tr('Encaissements confirmés','مقبوضات مؤكدة'),cashText(s.collected));
   metric(grid,tr('Ventes à régulariser','مبيعات للتسوية'),cashText(s.unverifiedSales));
   metric(grid,tr('Acomptes sur réservations','دفعات الحجوزات'),cashText(s.deposits));
   metric(grid,tr('Cash Canada (théorique)','نقد كندا (نظري)'),fmt(s.cash.CAD));
   metric(grid,tr('Cash Algérie (théorique)','نقد الجزائر (نظري)'),fmt(s.cash.DZD,'DZD'));
   metric(grid,tr('Reçu au Canada','المستلم في كندا'),fmt(s.transferredCAD),fmt(s.transferredDZD,'DZD'));
   metric(grid,tr('Dépenses hors téléphone','المصاريف خارج تكلفة الهاتف'),cashText(s.expenses));
   metric(grid,tr('Marge sur ventes estimée','هامش المبيعات التقديري'),fmt(s.commercialProfit));
   metric(grid,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(s.equity));
   metric(grid,tr('Bénéfice conservé (ou perte)','الأرباح المحتجزة (أو الخسارة)'),fmt(s.retainedProfit));
   el(overview,'p',tr('Capital actuel = caisse convertie + stock au coût + créances clients − acomptes sur réservations. Les ventes sans preuve de paiement sont exclues de la caisse et des créances confirmées ; régularise-les avant de conclure sur le capital. Les créances ne sont pas de l’argent reçu.','رأس المال الحالي = النقد المحول + المخزون بالتكلفة + مستحقات العملاء − دفعات الحجوزات. تستبعد المبيعات دون إثبات دفع من الصندوق والمستحقات المؤكدة؛ سوّها قبل اعتماد رأس المال. المستحقات ليست نقدًا مستلمًا.'),'partnership-hint');
   if(s.cash.CAD<-.005||s.cash.DZD<-.005)el(overview,'p',tr('Caisse théorique négative : vérifie les apports, achats et transferts manquants.','رصيد نقدي نظري سلبي: راجع المساهمات والمشتريات والتحويلات الناقصة.'),'partnership-warning');
   if(s.missing.length||s.review.length)el(overview,'p',tr('Attention : données incomplètes ou à vérifier. Les totaux sont provisoires.','تنبيه: بيانات ناقصة أو تحتاج مراجعة. الإجماليات مؤقتة.')+' '+(s.missing.length+s.review.length),'partnership-warning');
   const split=card(host,tr('Répartition et capital de chacun','توزيع الأرباح ورأس مال كل طرف'));
   for(const [side,label,percent,profit,current] of [['partner',partner.name,partner.partnerShare,s.partnerProfit,s.partnerCurrent],['store',partner.storeName,100-partner.partnerShare,s.storeProfit,s.storeCurrent]]){
     const row=el(split,'div','','partnership-side');el(row,'h3',label+' · '+number(percent,2)+' %');
     const g=metrics(row);metric(g,tr('Mise initiale','المساهمة الأولية'),fmt(s.initial[side]));metric(g,tr('Apports cumulés','إجمالي المساهمات'),fmt(s.capital[side]));metric(g,tr('Part du résultat','حصة النتيجة'),fmt(profit));metric(g,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(current));
   }
   mountActivityReport(host,{partner,records,phones,storeName});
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
   const assignFilters=el(assign,'div','','partner-report-fields');
   const assignCountry=choose(assignFilters,tr('Localisation','الموقع'),stockCountries(),countryFilter);
   const assignStatus=choose(assignFilters,tr('Statut','الحالة'),stockStatuses(),statusFilter);
   const selectionCount=el(assign,'p','','partnership-count');selectionCount.setAttribute('aria-live','polite');
   const assignButtons=el(assign,'div','','partnership-actions');
   const set=button(assignButtons,tr('Affecter la sélection','تخصيص المحدد'),()=>confirmAssignment(selected),true);
   const unset=button(assignButtons,tr('Retirer l’affectation','إلغاء التخصيص'),()=>confirmAssignment(''));
   const mark=button(assignButtons,tr('Tout sélectionner (max. 100)','تحديد الكل (100 كحد أقصى)'),()=>{for(const p of visiblePhones().filter(eligible)){if(checked.size>=100)break;checked.add(p.id);}phoneList();});
   button(assignButtons,tr('Tout désélectionner','إلغاء تحديد الكل'),()=>{checked.clear();phoneList();});
   const list=el(assign,'div','','partnership-phone-list');
   function eligible(p){return p.status!=='sold'||!assignments.has(p.id);}
   function visiblePhones(){
     const words=search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
     return phones.filter(p=>(filter==='all'||filter==='selected'&&assignments.get(p.id)===selected||filter==='unassigned'&&!assignments.has(p.id))&&(countryFilter==='all'||physicalCountry(p)===countryFilter)&&(statusFilter==='all'||p.status===statusFilter)&&words.every(word=>[p.imei,p.imei2,p.brand,p.model,p.capacity,p.color].join(' ').toLocaleLowerCase().includes(word)));
   }
   function updateSelectionCount(visible=visiblePhones()){
     const visibleIds=new Set(visible.map(p=>p.id));
     const hidden=[...checked].filter(id=>!visibleIds.has(id)).length;
     selectionCount.textContent=checked.size+' / 100 '+tr('sélectionnés','محدد')+(hidden?' · '+hidden+' '+tr('hors filtres','خارج المرشحات'):'')+' · '+visible.length+' '+tr('résultats','نتائج');
     set.disabled=unset.disabled=checked.size===0;
     mark.disabled=checked.size>=100||!visible.some(p=>eligible(p)&&!checked.has(p.id));
   }
   function phoneList(){
     list.replaceChildren();
     const eligibleIds=new Set(phones.filter(eligible).map(p=>p.id));
     for(const id of checked)if(!eligibleIds.has(id))checked.delete(id);
     const visible=visiblePhones();updateSelectionCount(visible);
     if(!visible.length)el(list,'p',tr('Aucun téléphone correspondant','لا توجد هواتف مطابقة'));
     for(const p of visible){
       const label=el(list,'label','','partnership-phone');
       const input=el(label,'input');input.type='checkbox';input.checked=checked.has(p.id);input.disabled=!eligible(p);
       const info=el(label,'span');el(info,'strong',[p.brand,p.model,p.capacity].filter(Boolean).join(' '));
       const who=partners.find(x=>x.id===assignments.get(p.id));el(info,'small',[p.imei,p.imei2,countryLabel(p),who?who.name+' · '+who.storeName:tr('Non affecté','غير مخصص'),stockStatuses().find(x=>x[0]===p.status)?.[1]||p.status].join(' · '));
       input.onchange=()=>{if(input.checked){if(checked.size>=100){input.checked=false;return;}checked.add(p.id);}else checked.delete(p.id);updateSelectionCount();};
     }
   }
   function confirmAssignment(id){
     if(!checked.size)return;
     const visible=new Set(visiblePhones().map(p=>p.id)),hidden=[...checked].filter(i=>!visible.has(i)).length;
     const destination=id?partners.find(p=>p.id===id)?.name:tr('Sans partenariat','بدون شراكة');
     if(!confirm(tr('Confirmer l’affectation de ','تأكيد تخصيص ')+checked.size+tr(' téléphone(s) vers ',' هاتف إلى ')+destination+(hidden?' ('+hidden+' '+tr('hors filtres','خارج المرشحات')+')':'')+' ? '+tr('Les totaux seront recalculés.','ستعاد حساب الإجماليات.')))return;
     const ids=[...checked],before=Object.fromEntries(ids.map(i=>[i,assignments.get(i)||'']));
     act('assign',{partnerId:id,ids,before},()=>checked.clear());
   }
   q.oninput=()=>{search=q.value;phoneList();};filterSelect.onchange=()=>{filter=filterSelect.value;checked.clear();phoneList();};assignCountry.onchange=()=>{countryFilter=assignCountry.value;phoneList();};assignStatus.onchange=()=>{statusFilter=assignStatus.value;phoneList();};phoneList();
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
 const refresh=button(panel,tr('Charger / actualiser les magasins','تحميل / تحديث المتاجر'),async()=>{
   if(busy)return;busy=true;refresh.disabled=true;body.replaceChildren();el(body,'p',tr('Chargement…','جارٍ التحميل…'));
   try{
     const stores=await load();body.replaceChildren();
     const incomplete=stores.filter(x=>x.error);
     if(incomplete.length)el(body,'p',tr('Certains magasins ne sont pas accessibles. Les totaux consolidés et leur export sont désactivés pour éviter un résultat incomplet.','بعض المتاجر غير متاحة. تم تعطيل الإجماليات المجمعة وتصديرها لتجنب نتيجة ناقصة.'),'partnership-warning');
     const shopGroups=stores.filter(x=>!x.error).map(x=>({...x,summaries:partnerData(x.records).partners.map(p=>summarizePartner(p,x.records,x.phones))}));
     const all=shopGroups.flatMap(x=>x.summaries),accounts=summarizeGroups(stores);
     if(!incomplete.length){
       const g=metrics(body),sum=k=>all.every(x=>Number.isFinite(x[k]))?all.reduce((n,x)=>n+x[k],0):null;
       metric(g,tr('Magasins','المتاجر'),String(stores.length));
       metric(g,tr('Comptes partenaires liés','حسابات الشركاء المرتبطة'),String(accounts.filter(x=>x.email).length));
       metric(g,tr('Partenariats','الشراكات'),String(all.length));
       metric(g,tr('Capital investi','رأس المال المستثمر'),fmt(sum('invested')));
       metric(g,tr('Capital actuel estimé','رأس المال الحالي التقديري'),fmt(sum('equity')));
       metric(g,tr('Résultat conservé estimé','النتيجة المحتجزة التقديرية'),fmt(sum('retainedProfit')));
       const combined=key=>({CAD:all.reduce((n,s)=>n+s[key].CAD,0),DZD:all.reduce((n,s)=>n+s[key].DZD,0)});
       metric(g,tr('Encaissements confirmés','مقبوضات مؤكدة'),cashText(combined('collected')));
       metric(g,tr('Créances clients','مستحقات العملاء'),cashText(combined('receivables')));
       metric(g,tr('Ventes à régulariser','مبيعات للتسوية'),cashText(combined('unverifiedSales')));
       const warning=all.some(summaryNeedsReview);
       if(warning)el(body,'p',tr('Certains partenariats sont à vérifier. Les montants restent provisoires.','بعض الشراكات تحتاج إلى مراجعة. تبقى المبالغ تقديرية.'),'partnership-warning');
       button(body,tr('Exporter le détail consolidé CSV','تصدير التفاصيل المجمعة CSV'),()=>{
         const rows=[[tr('Magasin Firebase','متجر Firebase'),tr('Partenaire','الشريك'),tr('Magasin associé','المتجر الشريك'),tr('Compte vérifié','حساب مؤكد'),tr('Mise initiale partenaire CAD','مساهمة الشريك الأولية CAD'),tr('Apports partenaire CAD','مساهمات الشريك CAD'),tr('Part des profits %','حصة الأرباح %'),tr('Bénéfice partenaire CAD (estimé)','أرباح الشريك CAD (تقديرية)'),tr('Capital partenaire CAD (estimé)','رأس مال الشريك CAD (تقديري)'),tr('Capital total CAD (estimé)','رأس المال الإجمالي CAD (تقديري)'),tr('Stock CAD au coût','المخزون بالتكلفة CAD'),tr('Ventes CAD','المبيعات CAD'),tr('Ventes DZD','المبيعات DZD'),tr('Reçu CAD','المستلم CAD'),tr('Envoyé DZD','المرسل DZD'),tr('Taux DZD/CAD','سعر DZD/CAD'),tr('Source du taux','مصدر السعر'),tr('Données à vérifier','بيانات للمراجعة')]];
         for(const shop of shopGroups)for(const s of shop.summaries)rows.push([shop.name,s.partner.name,s.partner.storeName,s.partner.partnerEmail||'',s.initial.partner,s.capital.partner,s.partner.partnerShare,s.partnerProfit,s.partnerCurrent,s.equity,s.stockCAD,s.sales.CAD,s.sales.DZD,s.transferredCAD,s.transferredDZD,s.averageRate,s.hasActualRate?tr('Transferts','التحويلات'):tr('Initial','أولي'),summaryNeedsReview(s)?tr('Oui','نعم'):tr('Non','لا')]);
         downloadCsv('stock-phone-partenaires-magasins-'+periodBounds('today').to+'.csv',rows);
       },true);
     }
     const controls=el(body,'div','','partner-report-fields');
     const view=choose(controls,tr('Regrouper par','التجميع حسب'),[['store',tr('Magasin','المتجر')],['account',tr('Compte partenaire','حساب الشريك')]],'store');
     view.disabled=incomplete.length>0;
     const q=field(controls,tr('Rechercher un magasin, partenaire ou Gmail','البحث عن متجر أو شريك أو Gmail'),'search','');q.required=false;
     const list=el(body,'div','','partner-report-list');
     function showMember(parent,shopName,s){
       const section=el(parent,'section','','partner-consolidated-member');
       el(section,'h4',shopName+' · '+s.partner.name+' / '+s.partner.storeName);
       const g=metrics(section);
       metric(g,tr('Apports du partenaire','مساهمات الشريك'),fmt(s.capital.partner));
       metric(g,tr('Bénéfice du partenaire (estimé)','أرباح الشريك (تقديرية)'),fmt(s.partnerProfit));
       metric(g,tr('Capital du partenaire (estimé)','رأس مال الشريك (تقديري)'),fmt(s.partnerCurrent));
       metric(g,tr('Capital total (estimé)','رأس المال الإجمالي (تقديري)'),fmt(s.equity));
       metric(g,tr('Taux moyen DZD/CAD','متوسط السعر DZD/CAD'),number(s.averageRate),s.hasActualRate?tr('Pondéré','مرجح'):tr('Initial','أولي'));
       if(summaryNeedsReview(s))el(section,'p',tr('Données à vérifier ; estimation provisoire.','بيانات للمراجعة؛ تقدير مؤقت.'),'partnership-warning');
     }
     function render(){
       list.replaceChildren();
       const words=q.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
       const matches=values=>words.every(word=>values.filter(Boolean).join(' ').toLocaleLowerCase().includes(word));
       if(view.value==='account'&&!incomplete.length){
         const filtered=accounts.filter(group=>matches([group.email,group.name,...group.members.flatMap(m=>[m.shopName,m.summary.partner.name,m.summary.partner.storeName])]));
         for(const group of filtered){
           const section=card(list,group.name);section.classList.add('partner-consolidated');
           el(section,'p',group.email||tr('Sans compte lié · partenariat distinct','بدون حساب مؤكد مرتبط · شراكة منفصلة'),'partnership-hint');
           const g=metrics(section);
           metric(g,tr('Magasins','المتاجر'),String(group.storeCount),group.members.length+' '+tr('partenariats','شراكات'));
           metric(g,tr('Mises initiales personnelles','المساهمات الأولية الشخصية'),fmt(group.initial));
           metric(g,tr('Apports cumulés personnels','إجمالي المساهمات الشخصية'),fmt(group.contributions));
           metric(g,tr('Bénéfice personnel (estimé)','الأرباح الشخصية (تقديرية)'),fmt(group.profit));
           metric(g,tr('Capital personnel (estimé)','رأس المال الشخصي (تقديري)'),fmt(group.current));
           metric(g,tr('Stock affecté au coût','المخزون المخصص بالتكلفة'),fmt(group.stockCAD),group.stockCount+' '+tr('téléphones','هاتف'));
           metric(g,tr('Ventes','المبيعات'),cashText(group.sales),group.sold+' '+tr('vendus','مباع'));
           metric(g,tr('Encaissements confirmés','مقبوضات مؤكدة'),cashText(group.collected));
           metric(g,tr('Créances clients','مستحقات العملاء'),cashText(group.receivables));
           metric(g,tr('Ventes à régulariser','مبيعات للتسوية'),cashText(group.unverifiedSales));
           metric(g,tr('Transferts','التحويلات'),cashText(group.transfer));
           if(group.review)el(section,'p',tr('Données à vérifier ; estimation provisoire.','بيانات للمراجعة؛ تقدير مؤقت.'),'partnership-warning');
           const expand=details(section,tr('Détail des magasins','تفاصيل المتاجر'));
           for(const member of group.members)showMember(expand,member.shopName,member.summary);
         }
       }else{
         for(const shop of shopGroups){
           const matching=shop.summaries.filter(s=>matches([shop.name,s.partner.name,s.partner.storeName,s.partner.partnerEmail]));
           if(words.length&&!matching.length&&!matches([shop.name]))continue;
           const section=card(list,shop.name);
           if(!matching.length)el(section,'p',words.length?tr('Aucun partenariat correspondant','لا توجد شراكة مطابقة'):tr('Aucun partenariat','لا توجد شراكات'));
           for(const s of matching)showMember(section,shop.name,s);
         }
       }
       if(!list.children.length)el(list,'p',tr('Aucun résultat correspondant.','لا توجد نتائج مطابقة.'));
     }
     view.onchange=q.oninput=render;render();
     for(const s of incomplete)el(body,'p',s.name+' · '+tr('Lecture impossible','تعذرت القراءة'));
   }catch(e){body.replaceChildren();el(body,'p',reportError(e),'partnership-warning');}
   finally{busy=false;refresh.disabled=false;}
 });
}

// This portal deliberately contains no financial or inventory mutation controls.
export function mountPartnerAccount(parent,{list,load,initialLinks=[],target=''}){
  const panel=card(parent,tr('Mon espace partenaire','مساحة الشريك'));
  panel.classList.add('partner-account');
  el(panel,'p',tr('Vue personnelle · lecture seule','عرض شخصي · للقراءة فقط'),'partnership-hint');
  const status=el(panel,'p','','partnership-status');status.setAttribute('role','status');
  const body=el(panel,'div','','partner-account-body');
  let busy=false,selection=target||'',items=[];
  const reload=button(panel,tr('Actualiser mes partenariats','تحديث شراكاتي'),refresh);
  function display(){
    body.replaceChildren();
    if(target&&!items.some(i=>i.id===target))el(body,'p',tr('Ce partenariat n’est pas encore accessible. Accepte le code dans Réglages avec l’adresse invitée vérifiée.','لا يمكن الوصول إلى الشراكة بعد. اقبل الرمز في الإعدادات بحساب مؤكد المدعو.'),'partnership-warning');
    if(!items.length){el(body,'p',tr('Aucun partenariat accessible. Vérifie l’adresse de ton compte avec le magasin.','لا توجد شراكات متاحة. تحقق من حساب مؤكد مع المتجر.'));return;}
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
    metric(g,tr('Créances clients','مستحقات العملاء'),cashText(s.receivables));metric(g,tr('Encaissements confirmés','المقبوضات المؤكدة'),cashText(s.collected));metric(g,tr('Ventes à régulariser','مبيعات للتسوية'),cashText(s.unverifiedSales));metric(g,tr('Acomptes réservations','دفعات الحجوزات'),cashText(s.deposits));
    metric(g,tr('Transferts reçus','التحويلات المستلمة'),fmt(s.transferredCAD),fmt(s.transferredDZD,'DZD'));
    metric(g,tr('Dépenses','المصروفات'),cashText(s.expenses));
    if(s.missing.length||s.review.length||s.cash.CAD<-.005||s.cash.DZD<-.005)el(detail,'p',tr('Données à vérifier ; estimations provisoires.','بيانات للمراجعة؛ التقديرات مؤقتة.'),'partnership-warning');
    const stock=details(body,tr('Mes téléphones affectés','هواتفي المخصصة')+' ('+s.assigned.length+')');stock.open=true;
    const q=field(stock,tr('Rechercher modèle ou IMEI','البحث بالطراز أو IMEI'),'search','');q.required=false;
    const stockFilters=el(stock,'div','','partner-report-fields');
    const stockStatus=choose(stockFilters,tr('Statut','الحالة'),stockStatuses(),'all');
    const stockCountry=choose(stockFilters,tr('Localisation','الموقع'),stockCountries(),'all');
    const counts=el(stock,'p','','partnership-count');counts.setAttribute('aria-live','polite');
    const list=el(stock,'div','','partnership-phone-list');
    function renderPhones(){
      list.replaceChildren();
      const terms=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matching=s.assigned.filter(p=>(stockStatus.value==='all'||stockStatus.value===p.status)&&(stockCountry.value==='all'||stockCountry.value===physicalCountry(p))&&terms.every(term=>[p.brand,p.model,p.imei,p.imei2,p.capacity,p.storage,p.color].filter(Boolean).join(' ').toLowerCase().includes(term)));
      counts.textContent=matching.length+' / '+s.assigned.length+' '+tr('téléphones','هاتف');
      if(!matching.length)el(list,'p',tr('Aucun téléphone.','لا توجد هواتف.'));
      const labels={sold:tr('Vendu','مباع'),transit:tr('En transit','قيد الشحن'),reserve:tr('Réservé','محجوز')};
      for(const p of matching){
        const row=el(list,'article','','partner-phone-readonly');const info=el(row,'div');
        el(info,'strong',[p.brand,p.model,p.capacity||p.storage,p.color].filter(Boolean).join(' ')||'—');
        el(info,'small',[p.imei,p.imei2,labels[p.status]||tr('En stock','في المخزون'),countryLabel(p)].filter(Boolean).join(' · '));
        const buy=p.route==='DZ_DZ'?'DZD':'CAD',sell=['CA_DZ','DZ_DZ'].includes(p.route)?'DZD':'CAD';
        el(row,'small',tr('Achat','الشراء')+' : '+fmt(Number(p.purchasePrice||0),buy)+(p.status==='sold'?' · '+tr('Vente','البيع')+' : '+fmt(Number(p.salePrice||0),sell):''));
        const payment=phonePayment(p);if(payment.known&&!payment.invalid)el(row,'small',tr('Payé : ','المدفوع: ')+fmt(payment.paid,sell)+' · '+tr('Reste : ','المتبقي: ')+fmt(payment.due,sell));else if(payment.status==='legacy')el(row,'small',tr('Paiement à vérifier','الدفع للمراجعة'),'partnership-warning');
      }
    }
    q.oninput=stockStatus.onchange=stockCountry.onchange=renderPhones;renderPhones();
    mountActivityReport(body,{partner,records:item.records,phones:item.phones,storeName:item.storeName,open:true});
  }
  async function refresh(){
    if(busy)return;
    busy=true;reload.disabled=true;items=[];body.replaceChildren();status.textContent=tr('Chargement…','جارٍ التحميل…');
    try{
      const links=await list();
      for(let pos=0;pos<links.length;pos+=3){
        const subset=await Promise.all(links.slice(pos,pos+3).map(async link=>{try{return {...await load(link),id:link.id};}catch(e){return {id:link.id,error:e.code||e.message};}}));
        items.push(...subset);status.textContent=tr('Chargement des partenariats : ','تحميل الشراكات: ')+items.length+' / '+links.length;
      }
      status.textContent='';display();
    }catch{status.textContent=tr('Lecture impossible. Réessaie.','تعذرت القراءة. حاول مجددًا.');}
    finally{busy=false;reload.disabled=false;}
  }
  if(initialLinks.length||target)void refresh();
  return {refresh};
}
