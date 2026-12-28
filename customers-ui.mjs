import {language,locale} from './language.mjs';
import {CLIENT_BATCH_LIMIT,GLOBAL_PAYMENT_LIMIT,cents,clientRecords,clientSummary,orderBalance,allocateInstallment,currencyOf,phonePayment,groupProgress,buildSchedule,scheduleStatus} from './customers.mjs?v=74';
import {physicalCountry} from './core.mjs?v=74';
const tr=(fr,ar)=>language==='ar'?ar:fr;
const el=(p,tag,txt='',cls='')=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;p.append(n);return n;};
const money=(value,currency)=>new Intl.NumberFormat(locale,{style:'currency',currency,currencyDisplay:'code',maximumFractionDigits:2}).format(value/100);
const cash=v=>['CAD','DZD'].map(c=>money(v[c]||0,c)).join(' · ');
const label=p=>[p?.brand,p?.model,p?.capacity,p?.color].filter(Boolean).join(' ')||tr('Téléphone','هاتف');
const identify=p=>label(p)+(p?.imei?' · IMEI '+p.imei:'');
const date=v=>{try{return new Intl.DateTimeFormat(locale,{dateStyle:'medium'}).format(new Date(v.length===10?v+'T12:00:00':v));}catch{return '—';}};
const uid=()=>crypto.randomUUID();
function field(p,txt,type='text',v=''){
  const w=el(p,'label',txt,'form-field'),n=el(w,'input');n.type=type;n.value=v;
  if(type==='number'){n.min='0';n.step='0.01';n.inputMode='decimal';n.autocomplete='off';}
  return n;
}
function select(p,txt,choices,v){
  const w=el(p,'label',txt,'form-field'),n=el(w,'select');
  for(const [key,name] of choices){const o=el(n,'option',name);o.value=key;}
  if(v!==undefined)n.value=v;return n;
}
function button(p,txt,fn,primary=false){const n=el(p,'button',txt,'btn '+(primary?'btn-dark':'btn-outline'));n.type='button';n.onclick=fn;return n;}
function section(p,txt,cls=''){const n=el(p,'section','','panel client-panel '+cls);el(n,'h2',txt);return n;}
function metric(p,txt,v){const n=el(p,'div','','partnership-metric');el(n,'small',txt);el(n,'strong',v);}
function metrics(p){return el(p,'div','','partnership-metrics');}
function statusLabel(o){return o.status==='reserved'?(o.paidCents===o.totalCents?tr('Réservé · payé','محجوز · مدفوع'):o.paidCents?tr('Réservé · acompte','محجوز · دفعة'):tr('Réservé','محجوز')):o.paidCents===o.totalCents?tr('Payé','مدفوع'):o.paidCents?tr('Paiement partiel','مدفوع جزئيًا'):tr('Remis non payé','تم التسليم دون دفع');}
const methods=()=>[['cash',tr('Espèces','نقدًا')],['card',tr('Carte','بطاقة')],['transfer',tr('Virement','تحويل')],['other',tr('Autre','أخرى')]];
function errorText(e){return ({
  'client-amount':tr('Montant invalide (maximum deux décimales).','مبلغ غير صالح (رقمان عشريان كحد أقصى).'),
  'client-name':tr('Sélectionne un client ou renseigne son nom.','اختر العميل أو أدخل اسمه.'),
  'client-phone':tr('Téléphone modifié, non disponible ou hors du pays de travail. Actualise puis réessaie.','الهاتف تغير أو غير متاح أو خارج بلد العمل. حدّث ثم حاول.'),
  'client-currency':tr('Une opération ne peut pas mélanger CAD et DZD.','لا يمكن خلط CAD و DZD في عملية واحدة.'),
  'client-overpayment':tr('Le montant dépasse le solde sélectionné.','المبلغ يتجاوز الرصيد المحدد.'),
  'client-selection':tr('Sélectionne de 1 à '+CLIENT_BATCH_LIMIT+' téléphones du même client et de la même devise.','اختر من 1 إلى '+CLIENT_BATCH_LIMIT+' هواتف لنفس العميل والعملة.'),
  'client-refund-first':tr('Enregistre d’abord le remboursement des sommes déjà reçues.','سجل أولاً استرداد المبالغ المستلمة.'),
  'client-transfer':tr('Annule d’abord le transfert d’argent lié à cette vente.','ألغ أولاً تحويل الأموال المرتبط بهذا البيع.'),
  'client-reason':tr('Indique le motif du remboursement.','أدخل سبب الاسترداد.'),
  'client-loading':tr('Chargement du registre client…','تحميل سجل العملاء…'),
  'client-group-pending':tr('Un paiement groupé est en attente. Reprends-le ou arrête le reste avant un nouveau paiement.','دفعة جماعية معلقة. استأنفها أو أوقف الباقي أولاً.'),
  'client-group-incomplete':tr('Le paiement peut être partiellement enregistré. Actualise et utilise Reprendre le paiement groupé.','قد يكون الدفع مسجلاً جزئيًا. حدّث واستأنف الدفع الجماعي.'),
  'client-group-stopped':tr('Ce paiement groupé a été arrêté. Les versements déjà reçus restent enregistrés.','تم إيقاف هذا الدفع. تبقى الدفعات المقبوضة محفوظة.'),
  'client-schedule':tr('Échéancier invalide. Choisis de 1 à 60 versements, un montant suffisant et une date valide.','جدول غير صالح. اختر 1 إلى 60 دفعة وتاريخًا صالحًا.'),
  'client-cash-country':tr('Pour encaisser des espèces, sélectionne le pays de caisse correspondant à la devise.','لاستلام النقد اختر بلد الصندوق الموافق للعملة.'),
  'closed-cash-day':tr('La caisse du jour est clôturée. Aucun mouvement d’espèces ne peut y être ajouté.','صندوق اليوم مغلق ولا يمكن إضافة حركة نقدية.'),
  'client-date':tr('Date d’échéance invalide.','تاريخ الاستحقاق غير صالح.'),
  'permission-denied':tr('Les nouvelles règles Firebase doivent être publiées avant cette opération.','يجب نشر قواعد Firebase الجديدة قبل هذه العملية.')
})[e.code||e.message]||e.message||tr('Erreur d’enregistrement','خطأ في الحفظ');}

export function mountCustomers(host,{getData,save,refresh,openPhone}){
  let currentId='',pendingPhone='',pendingIntent='',retryKey='',retryRequest='',busy=false,notice='',failure=false,clientQuery='',onlyDebt=false,paymentIds=new Set(),paymentMode='pay',mode='deliver',pickQuery='',pickCurrency='',picks=new Map();
  const scrollTo=node=>node?.scrollIntoView?.({behavior:'smooth',block:'start'});
  function render(){
    const {records,phones,error,workCountry}=getData(),{clients,active,payments}=clientRecords(records);
    host.replaceChildren();
    const feedback=el(host,'p',notice,'partnership-status'+(failure?' partnership-warning':''));feedback.setAttribute('role','status');
    if(error){el(host,'p',errorText(error),'partnership-warning');button(host,tr('Actualiser','تحديث'),async()=>{await refresh();render();});return;}
    const summaries=new Map();
    for(const o of active){let s=summaries.get(o.customerId);if(!s){s={CAD:0,DZD:0};summaries.set(o.customerId,s);}if(o.status==='delivered')s[o.currency]+=orderBalance(o);}
    const total=clientSummary(records),overview=section(host,tr('Suivi des clients','متابعة العملاء')),grid=metrics(overview);
    metric(grid,tr('À recevoir · téléphones remis','مستحقات الهواتف المسلمة'),cash(total.debt));
    metric(grid,tr('Réservations · reste à payer','الحجوزات · المتبقي'),cash(total.reserved));
    metric(grid,tr('Ventes encaissées (suivies)','المبيعات المقبوضة (المتابعة)'),cash(total.paid));
    metric(grid,tr('Acomptes sur réservations','دفعات الحجز'),cash(total.deposit));
    el(overview,'p',tr('Les créances ne sont pas de l’argent encaissé. Les nouveaux paiements en espèces sont inscrits automatiquement à la caisse ; ne les saisis pas une deuxième fois.','المستحقات ليست أموالًا مقبوضة. تُسجل المدفوعات النقدية الجديدة تلقائيًا في الصندوق؛ لا تسجلها مرة أخرى.'),'partnership-hint');
    button(overview,tr('Actualiser','تحديث'),async()=>{await refresh();render();});
    const add=section(host,tr('Ajouter un client','إضافة عميل'));
    const name=field(add,tr('Nom du client','اسم العميل'));name.maxLength=120;
    const contact=field(add,tr('Téléphone / référence (facultatif)','هاتف / مرجع (اختياري)'),'tel');contact.maxLength=80;
    button(add,tr('Créer le client','إنشاء العميل'),()=>act('create',{name:name.value,contact:contact.value},r=>{currentId=r.id;}),true);
    const selector=section(host,tr('Mes clients','عملائي'));
    const search=field(selector,tr('Rechercher un client','البحث عن عميل'),'search',clientQuery);
    const debt=el(selector,'label','','client-toggle'),check=el(debt,'input');check.type='checkbox';check.checked=onlyDebt;el(debt,'span',tr('Clients avec créances','عملاء لديهم مستحقات'));
    const directory=el(selector,'div','','client-directory');
    function drawDirectory(){
      directory.replaceChildren();const words=clientQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const visible=clients.filter(c=>words.every(w=>(c.name+' '+(c.contact||'')).toLowerCase().includes(w))&&(!onlyDebt||Object.values(summaries.get(c.id)||{}).some(n=>n>0))).sort((a,b)=>a.name.localeCompare(b.name));
      if(!visible.length)el(directory,'p',tr('Aucun client correspondant.','لا يوجد عميل مطابق.'),'partnership-hint');
      for(const c of visible){const balance=summaries.get(c.id)||{},b=button(directory,c.name+' · '+tr('À recevoir : ','المستحق: ')+cash(balance),()=>{currentId=c.id;paymentIds.clear();picks.clear();render();},currentId===c.id);b.setAttribute('aria-pressed',String(currentId===c.id));}
    }
    search.oninput=()=>{clientQuery=search.value;drawDirectory();};check.onchange=()=>{onlyDebt=check.checked;drawDirectory();};
    if(pendingPhone){const existing=active.find(o=>o.phoneId===pendingPhone);if(existing){currentId=existing.customerId;pendingPhone='';}}
    if(currentId&&!clients.some(c=>c.id===currentId))currentId='';
    if(!currentId&&clients.length===1)currentId=clients[0].id;
    drawDirectory();
    const client=clients.find(c=>c.id===currentId);
    if(!client){if(pendingPhone)el(selector,'p',tr('Sélectionne ou crée le client pour le téléphone choisi.','اختر أو أنشئ العميل للهاتف المحدد.'),'partnership-hint');return;}
    const detail=section(host,client.name,'client-fiche'),mine=clientSummary(records,client.id),g=metrics(detail);
    if(client.contact)el(detail,'p',client.contact);
    const profile=el(detail,'details','','client-edit');el(profile,'summary',tr('Modifier les coordonnées','تعديل بيانات العميل'));
    const editName=field(profile,tr('Nom','الاسم'),'text',client.name),editContact=field(profile,tr('Téléphone / référence','هاتف / مرجع'),'tel',client.contact||'');
    editName.maxLength=120;editContact.maxLength=80;
    button(profile,tr('Enregistrer les coordonnées','حفظ البيانات'),()=>act('editClient',{customerId:client.id,name:editName.value,contact:editContact.value}));
    metric(g,tr('À recevoir','المستحق'),cash(mine.debt));metric(g,tr('Réservations restantes','الحجوزات المتبقية'),cash(mine.reserved));metric(g,tr('Payé sur ventes','المدفوع على المبيعات'),cash(mine.paid));metric(g,tr('Acomptes','الدفعات'),cash(mine.deposit));
    const orderList=el(detail,'div','','client-order-list');let paymentSection;
    function syncPayment(){drawPayment();}
    const today=new Date(),todayKey=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
    for(const o of mine.orders.sort((a,b)=>String(b.at).localeCompare(String(a.at)))){
      const p=phones.find(p=>p.id===o.phoneId&&p.customerOrderId===o.orderId),row=el(orderList,'article','','client-order');
      const title=el(row,'div','','client-order-title');el(title,'strong',label(p));el(title,'span',statusLabel(o),'client-status '+(o.status==='reserved'?'reserved':orderBalance(o)?'unpaid':'paid'));
      el(row,'small',[p?.imei||o.phoneId,tr('Total ','الإجمالي ')+money(o.totalCents,o.currency),tr('Payé ','المدفوع ')+money(o.paidCents,o.currency)].join(' · '));
      el(row,'strong',tr('Reste : ','المتبقي: ')+money(orderBalance(o),o.currency),'client-due');
      if(o.dueDate)el(row,'small',tr('Échéance : ','الاستحقاق: ')+date(o.dueDate)+(orderBalance(o)&&o.dueDate<todayKey?' · '+tr('En retard','متأخر'):''),orderBalance(o)&&o.dueDate<todayKey?'partnership-warning':'');
      if(!p){el(row,'p',tr('Téléphone absent ou dossier incohérent. Aucun mouvement autorisé.','الهاتف مفقود أو الملف غير متطابق. لا يسمح بأي حركة.'),'partnership-warning');continue;}
      const a=el(row,'div','','partnership-actions');
      const schedule=scheduleStatus(o,todayKey);
      if(schedule.rows.length){
        const dates=el(row,'details','','client-edit');dates.open=schedule.overdue>0;el(dates,'summary',tr('Échéancier','جدول الدفع')+' · '+tr('En retard : ','متأخر: ')+money(schedule.overdue,o.currency));
        for(const item of schedule.rows)el(dates,'p',date(item.date)+' · '+money(item.cents,o.currency)+' · '+(item.remaining?tr('Reste : ','المتبقي: ')+money(item.remaining,o.currency):tr('Payé','مدفوع')),item.overdue?'partnership-warning':'');
      }
      button(a,tr('Fiche','البطاقة'),()=>openPhone(p.id));
      if(orderBalance(o)||o.paidCents)button(a,tr('Paiement / remboursement','دفع / استرداد'),()=>{paymentIds=new Set([o.phoneId]);paymentMode=orderBalance(o)?'pay':'refund';syncPayment();scrollTo(paymentSection);});
      if(orderBalance(o)){
        const edit=el(row,'details','','client-edit');el(edit,'summary',tr('Échéance et plan de versements','الاستحقاق وجدول الدفع'));
        const due=field(edit,tr('Échéance simple','استحقاق بسيط'),'date',o.dueDate||'');button(edit,tr('Enregistrer l’échéance','حفظ الاستحقاق'),()=>act('due',{customerId:client.id,ids:[o.phoneId],dueDate:due.value}));
        const count=field(edit,tr('Nombre de versements','عدد الدفعات'),'number','4');count.min='1';count.max='60';count.step='1';
        const start=field(edit,tr('Premier versement','الدفعة الأولى'),'date',todayKey),interval=select(edit,tr('Fréquence','التكرار'),[['weekly',tr('Chaque semaine','أسبوعيًا')],['monthly',tr('Chaque mois','شهريًا')]],'monthly');
        button(edit,tr('Créer / remplacer l’échéancier','إنشاء / استبدال الجدول'),()=>{try{const plan=buildSchedule(orderBalance(o),Number(count.value),start.value,interval.value);if(confirm(tr('Créer un plan de ','إنشاء خطة من ')+plan.length+' × '+money(plan[0].cents,o.currency)+' '+tr('(solde total : ','المبلغ المتبقي: ')+money(orderBalance(o),o.currency)+') ?'))act('schedule',{customerId:client.id,ids:[o.phoneId],count:count.value,start:start.value,interval:interval.value});}catch(e){alert(errorText(e));}});
      }
      if(!p.remittanceId&&!p.remittanceBatchId){const edit=el(row,'details','','client-edit');el(edit,'summary',tr('Corriger le prix convenu','تصحيح السعر المتفق عليه'));const newPrice=field(edit,tr('Nouveau prix','السعر الجديد'),'number',String(o.totalCents/100)),reason=field(edit,tr('Motif obligatoire','السبب إلزامي'));reason.maxLength=120;button(edit,tr('Confirmer la correction','تأكيد التصحيح'),()=>{if(confirm(tr('Modifier le prix et réinitialiser l’échéancier ?','تعديل السعر وإعادة ضبط الجدول؟')))act('price',{customerId:client.id,ids:[o.phoneId],price:newPrice.value,reason:reason.value});});}
      if(o.status==='reserved')button(a,tr('Remettre au client','تسليم للعميل'),()=>{if(confirm(tr('Confirmer la remise du téléphone ? Le solde devient une créance.','تأكيد تسليم الهاتف؟ يصبح الرصيد مستحقًا.')))act('deliver',{customerId:client.id,ids:[o.phoneId]});},true);
      if(!o.paidCents&&!p.remittanceId&&!p.remittanceBatchId)button(a,tr('Annuler et remettre en stock','إلغاء وإعادة للمخزون'),()=>{if(confirm(tr('Annuler ce dossier sans paiement et remettre le téléphone en stock ?','إلغاء الملف دون دفع وإعادة الهاتف للمخزون؟')))act('cancel',{customerId:client.id,ids:[o.phoneId]});});
    }
    if(!mine.orders.length)el(orderList,'p',tr('Aucun téléphone affecté.','لا توجد هواتف مخصصة.'));
    paymentSection=section(host,tr('Paiements à tempérament','الدفع بالتقسيط'));
    const paymentContent=el(paymentSection,'div');
    const groups=records.filter(r=>r.type==='batch'&&r.customerId===client.id);
    for(const batch of groups){
      const progress=groupProgress(batch,records),stopped=records.some(r=>r.type==='batchStop'&&r.requestId===batch.requestId);
      if(progress.complete||stopped)continue;
      const block=el(paymentSection,'article','','client-order');el(block,'strong',tr('Paiement groupé en attente','دفعة جماعية معلقة'));
      el(block,'p',tr('Déjà enregistré : ','المسجل: ')+money(progress.applied,batch.currency)+' · '+tr('Reste à traiter : ','المتبقي للمعالجة: ')+money(progress.remaining,batch.currency));
      button(block,tr('Reprendre le paiement groupé','استئناف الدفع الجماعي'),()=>act('resumeGroup',{batchRequestId:batch.requestId}),true);
      button(block,tr('Arrêter le reste sans annuler les versements reçus','إيقاف الباقي دون إلغاء الدفعات'),()=>{if(confirm(tr('Les versements déjà enregistrés restent définitifs ; arrêter le reste ?','تبقى الدفعات المسجلة؛ هل توقف المتبقي؟')))act('stopGroup',{batchRequestId:batch.requestId});});
    }
    function drawPayment(){
      paymentContent.replaceChildren();
      const type=select(paymentContent,tr('Type','النوع'),[['pay',tr('Encaissement','قبض')],['refund',tr('Remboursement / correction','استرداد / تصحيح')]],paymentMode);
      const currency=select(paymentContent,tr('Devise','العملة'),[['CAD','CAD'],['DZD','DZD']],mine.orders.find(o=>paymentIds.has(o.phoneId))?.currency||mine.orders.find(o=>orderBalance(o)>0)?.currency||'DZD');
      const choices=el(paymentContent,'div','','client-pick-list'),amount=field(paymentContent,tr('Montant reçu ou remboursé','المبلغ المقبوض أو المسترد'),'number','');amount.min='0.01';
      const method=select(paymentContent,tr('Mode de paiement','طريقة الدفع'),methods(),'cash'),reason=field(paymentContent,tr('Motif (obligatoire pour remboursement)','السبب (إلزامي للاسترداد)'));reason.maxLength=120;
      button(paymentContent,tr('Sélectionner toute la dette des téléphones remis','تحديد كامل مستحقات الهواتف المسلمة'),()=>{const list=eligible().filter(o=>o.status==='delivered').slice(0,GLOBAL_PAYMENT_LIMIT);paymentIds=new Set(list.map(o=>o.phoneId));amount.value=String(list.reduce((n,o)=>n+(type.value==='refund'?o.paidCents:orderBalance(o)),0)/100);drawChoices();});
      const preview=el(paymentContent,'p','','partnership-hint');
      const submit=button(paymentContent,tr('Enregistrer le paiement','حفظ الدفع'),()=>{
        const orders=eligible().filter(o=>paymentIds.has(o.phoneId));
        try{const plan=allocateInstallment(orders,cents(amount.value),{refund:type.value==='refund',global:true});if(!confirm(tr('Confirmer ce mouvement de ','تأكيد هذه الحركة بقيمة ')+money(cents(amount.value),currency.value)+' · '+plan.length+' '+tr('téléphone(s) ?','هاتف؟')))return;
          act(type.value==='refund'?'refundGroup':'payGroup',{customerId:client.id,ids:orders.map(o=>o.phoneId),amount:amount.value,method:method.value,reason:reason.value},()=>paymentIds.clear());
        }catch(e){preview.textContent=errorText(e);}
      },true);
      function eligible(){return mine.orders.filter(o=>o.currency===currency.value&&phones.some(p=>p.id===o.phoneId&&p.customerOrderId===o.orderId&&(type.value!=='refund'||!p.remittanceId&&!p.remittanceBatchId))&&(type.value==='refund'?o.paidCents>0:orderBalance(o)>0));}
      function drawChoices(){choices.replaceChildren();const available=eligible(),valid=new Set(available.map(o=>o.phoneId));for(const id of paymentIds)if(!valid.has(id))paymentIds.delete(id);
        for(const o of available){const row=el(choices,'label','','client-toggle'),c=el(row,'input');c.type='checkbox';c.checked=paymentIds.has(o.phoneId);el(row,'span',identify(phones.find(p=>p.id===o.phoneId))+' · '+money(type.value==='refund'?o.paidCents:orderBalance(o),o.currency));c.onchange=()=>{if(c.checked&&paymentIds.size>=GLOBAL_PAYMENT_LIMIT){c.checked=false;return;}if(c.checked)paymentIds.add(o.phoneId);else paymentIds.delete(o.phoneId);update();};}
        if(!available.length)el(choices,'p',tr('Aucun montant disponible.','لا يوجد مبلغ متاح.'));update();
      }
      function update(){try{const selected=eligible().filter(o=>paymentIds.has(o.phoneId));const plan=allocateInstallment(selected,cents(amount.value),{refund:type.value==='refund',global:true});preview.textContent=plan.map(a=>identify(phones.find(p=>p.id===a.order.phoneId))+' : '+money(Math.abs(a.cents),a.order.currency)).join(' · ');submit.disabled=false;}catch{const total=eligible().filter(o=>paymentIds.has(o.phoneId)).reduce((n,o)=>n+(type.value==='refund'?o.paidCents:orderBalance(o)),0);preview.textContent=tr('Sélection : ','المحدد: ')+paymentIds.size+' / '+GLOBAL_PAYMENT_LIMIT+' · '+tr('Maximum : ','الحد الأقصى: ')+money(total,currency.value);submit.disabled=true;}}
      type.onchange=()=>{paymentMode=type.value;drawChoices();};currency.onchange=drawChoices;amount.oninput=update;drawChoices();
    }
    drawPayment();
    const create=section(host,tr('Associer des téléphones au client','ربط الهواتف بالعميل'));
    const orderType=select(create,tr('Opération','العملية'),[['deliver',tr('Remettre / vendre','تسليم / بيع')],['reserve',tr('Réserver','حجز')],['existing',tr('Régulariser une ancienne vente','تسوية بيع سابق')]],mode);
    if(pendingPhone&&!active.some(o=>o.phoneId===pendingPhone)){
      const p=phones.find(p=>p.id===pendingPhone);
      if(p){mode=p.status==='sold'?'existing':pendingIntent==='reserve'?'reserve':'deliver';orderType.value=mode;pickCurrency=currencyOf(p);picks.set(p.id,String((p.status==='sold'?p.salePrice:p.listPrice)||''));}
      pendingPhone='';pendingIntent='';queueMicrotask(()=>scrollTo(create));
    }
    const currencyPick=select(create,tr('Devise','العملة'),[['CAD','CAD'],['DZD','DZD']],pickCurrency||(workCountry==='DZ'?'DZD':'CAD'));
    const find=field(create,tr('Rechercher IMEI ou modèle','البحث عن IMEI أو الطراز'),'search',pickQuery);
    const candidateList=el(create,'div','','client-pick-list'),sum=el(create,'p','','partnership-count');
    const deposit=field(create,tr('Montant reçu (0 = non payé)','المبلغ المقبوض الآن (0 = غير مدفوع)'),'number','0');
    el(create,'p',tr('Pour une ancienne vente, indique le total déjà reçu dans le passé ; il ne sera pas ajouté à la caisse du jour.','للبيع السابق أدخل الإجمالي المقبوض سابقًا؛ لن يضاف إلى صندوق اليوم.'),'partnership-hint');
    const initialAllocation=el(create,'p','','partnership-hint');
    const dateInput=field(create,tr('Date d’échéance (facultative)','تاريخ الاستحقاق (اختياري)'),'date','');
    const method=select(create,tr('Mode de paiement','طريقة الدفع'),methods(),'cash');
    button(create,tr('Tout payer','دفع كامل المبلغ'),()=>{try{deposit.value=String([...picks.values()].reduce((n,v)=>n+cents(v),0)/100);update();}catch{}});
    const submit=button(create,tr('Enregistrer les téléphones','حفظ الهواتف'),()=>{
      const items=[...picks].map(([id,price])=>{const p=phones.find(p=>p.id===id);return {id,price,status:p.status,soldAt:p.soldAt||''};});
      if(!confirm(tr('Enregistrer ','حفظ ')+items.length+' '+tr('téléphone(s) pour ','هواتف للعميل ')+client.name+' ?'))return;
      act('orders',{customerId:client.id,items,mode:orderType.value,amount:deposit.value,dueDate:dateInput.value,method:method.value},()=>{picks.clear();pickQuery='';});
    },true);
    function eligible(){return phones.filter(p=>!p.customerOrderId&&!p.remittanceId&&!p.remittanceBatchId&&physicalCountry(p)===workCountry&&currencyOf(p)===(workCountry==='DZ'?'DZD':'CAD')&&currencyOf(p)===currencyPick.value&&(orderType.value==='existing'?p.status==='sold':['stock','reserve'].includes(p.status)));}
    function update(){try{const total=[...picks.values()].reduce((n,v)=>n+cents(v),0),paid=cents(deposit.value,{zero:true});sum.textContent=picks.size+' / '+CLIENT_BATCH_LIMIT+' · '+tr('Total : ','الإجمالي: ')+money(total,currencyPick.value)+' · '+tr('Reste : ','المتبقي: ')+money(total-paid,currencyPick.value);submit.disabled=!picks.size||paid>total;
        if(paid&&paid<=total){const orders=[...picks].map(([id,price])=>({type:'order',orderId:id,phoneId:id,customerId:client.id,currency:currencyPick.value,status:'delivered',totalCents:cents(price),paidCents:0,at:''}));initialAllocation.textContent=allocateInstallment(orders,paid).map(x=>identify(phones.find(p=>p.id===x.order.phoneId))+' : '+money(x.cents,currencyPick.value)).join(' · ');}else initialAllocation.textContent='';}catch{sum.textContent=tr('Renseigne les prix et montants valides.','أدخل أسعارًا ومبالغ صالحة.');submit.disabled=true;}}
    function drawCandidates(){
      candidateList.replaceChildren();const available=eligible(),ids=new Set(available.map(p=>p.id));for(const id of picks.keys())if(!ids.has(id))picks.delete(id);
      const words=find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);const list=available.filter(p=>words.every(w=>[label(p),p.imei,p.imei2].join(' ').toLowerCase().includes(w)));
      for(const p of list.slice(0,100)){
        const row=el(candidateList,'div','','client-candidate'),toggle=el(row,'label','','client-toggle'),c=el(toggle,'input');c.type='checkbox';c.checked=picks.has(p.id);el(toggle,'span',label(p)+' · '+p.imei);
        const price=field(row,tr('Prix de vente','سعر البيع'),'number',picks.get(p.id)||String((p.status==='sold'?p.salePrice:p.listPrice)||''));price.disabled=!c.checked||orderType.value==='existing';
        c.onchange=()=>{if(c.checked&&picks.size>=CLIENT_BATCH_LIMIT){c.checked=false;return;}if(c.checked)picks.set(p.id,price.value);else picks.delete(p.id);price.disabled=!c.checked||orderType.value==='existing';update();};
        price.oninput=()=>{if(c.checked)picks.set(p.id,price.value);update();};
      }
      if(list.length>100)el(candidateList,'p',tr('Affichage des 100 premiers résultats. Recherche un modèle ou IMEI.','عرض أول 100 نتيجة. ابحث عن طراز أو IMEI.'));if(!list.length)el(candidateList,'p',tr('Aucun téléphone disponible dans ton pays de travail.','لا يوجد هاتف متاح في بلد العمل.'));update();
    }
    orderType.onchange=()=>{mode=orderType.value;picks.clear();drawCandidates();};currencyPick.onchange=()=>{pickCurrency=currencyPick.value;picks.clear();drawCandidates();};find.oninput=()=>{pickQuery=find.value;drawCandidates();};deposit.oninput=update;drawCandidates();
    const history=section(host,tr('Historique des paiements','سجل المدفوعات'));
    button(history,tr('Exporter le relevé client CSV','تصدير كشف العميل CSV'),()=>exportClient(client,mine,phones));
    if(mine.history.length){
      const archive=el(history,'details','','client-edit');el(archive,'summary',tr('Dossiers annulés / historiques','الملفات الملغاة / السابقة'));
      for(const o of mine.history)el(archive,'p',identify(phones.find(p=>p.id===o.phoneId))+' · '+money(o.totalCents,o.currency)+' · '+tr('Annulé','ملغى'));
    }
    const tx=payments.filter(p=>p.customerId===client.id).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
    if(!tx.length)el(history,'p',tr('Aucun paiement enregistré.','لا توجد مدفوعات مسجلة.'));
    for(const r of tx){const row=el(history,'article','','partnership-history-row');el(row,'strong',(r.cents<0?'−':'+')+money(Math.abs(r.cents),r.currency)+' · '+(methods().find(x=>x[0]===r.method)?.[1]||r.method));el(row,'small',[date(r.at),identify(phones.find(p=>p.id===r.phoneId)),r.reason].filter(Boolean).join(' · '));button(row,tr('Imprimer le reçu','طباعة الإيصال'),()=>printReceipt(client,r,phones.find(p=>p.id===r.phoneId)));}
    if(pendingPhone)scrollTo(create);
  }
  async function act(action,data,onSuccess){
    if(busy)return;busy=true;notice='';failure=false;const controls=[...host.querySelectorAll('button,input,select')].map(n=>[n,n.disabled]);controls.forEach(([n])=>n.disabled=true);
    try{
      const key=JSON.stringify([action,data]);if(key!==retryKey){retryKey=key;retryRequest=uid();}
      const result=await save(action,{...data,requestId:retryRequest});retryKey=retryRequest='';onSuccess?.(result);
      notice=tr('Opération enregistrée dans Firebase.','تم حفظ العملية في Firebase.');
      try{await refresh();render();}catch{notice=tr('Enregistré, mais l’actualisation a échoué. Actualise avant une nouvelle opération.','تم الحفظ لكن فشل التحديث. حدّث قبل عملية جديدة.');const status=host.querySelector('[role=status]');if(status)status.textContent=notice;}
    }
    catch(e){failure=true;notice=errorText(e)+(e.detail?' · '+e.detail:'');if(['client-group-incomplete','client-group-pending'].includes(e.message))try{await refresh();render();}catch{}const status=host.querySelector('[role=status]');if(status){status.textContent=notice;status.classList.add('partnership-warning');}}
    finally{busy=false;controls.forEach(([n,was])=>n.disabled=was);}
  }
  return {render,focusPhone(id,intent=''){picks.clear();paymentIds.clear();pickQuery='';pendingPhone=id;pendingIntent=intent;const order=clientRecords(getData().records).active.find(o=>o.phoneId===id);if(order)currentId=order.customerId;render();}};
}

function exportClient(client,summary,phones){
  const header=['Client','Type','Date','Référence IMEI','Téléphone','Devise','Total','Payé / mouvement','Reste','Référence'];
  const rows=[header,...summary.orders.map(o=>{const p=phones.find(p=>p.id===o.phoneId);return [client.name,o.status,o.at,p?.imei||'',label(p),o.currency,o.totalCents/100,o.paidCents/100,orderBalance(o)/100,o.orderId];}),...summary.transactions.map(r=>{const p=phones.find(p=>p.id===r.phoneId);return [client.name,r.cents<0?'remboursement':'paiement',r.at,p?.imei||'',label(p),r.currency,'',r.cents/100,'',r.id];})];
  const csv=rows.map(row=>row.map(v=>'"'+(typeof v==='string'&&/^[\s\uFEFF]*[=+\-@]/.test(v)?"'"+v:String(v??'')).replace(/"/g,'""')+'"').join(';')).join('\r\n');
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='stock-phone-releve-client.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function printReceipt(client,r,p){
  const w=window.open('','_blank');if(!w){alert(tr('Autorise les fenêtres contextuelles pour imprimer le reçu.','اسمح بالنوافذ المنبثقة لطباعة الإيصال.'));return;}
  const d=w.document;d.title='Stock Phone – Reçu';d.documentElement.lang=language;const body=d.body;
  const add=(tag,value)=>{const n=d.createElement(tag);n.textContent=value;body.append(n);};
  add('h1','Stock Phone');add('h2',r.cents<0?tr('Reçu de remboursement','إيصال استرداد'):tr('Reçu de paiement','إيصال دفع'));add('p',client.name);add('p',identify(p));add('h2',money(Math.abs(r.cents),r.currency));add('p',date(r.at)+' · '+(methods().find(x=>x[0]===r.method)?.[1]||r.method));add('p',tr('Référence : ','المرجع: ')+(r.groupId||r.id));if(r.reason)add('p',r.reason);w.print();
}
