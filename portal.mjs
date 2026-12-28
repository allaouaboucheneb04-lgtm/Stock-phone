import {memberInvitationUrl,partnerInvitationUrl,partnerTarget,invitationState,partnerInvitationStatus,displayPartnerCode,normalizePartnerCode} from './accounts.mjs?v=80';
import { mountGlobalPartnershipReport, mountPartnerAccount } from './partnerships-ui.mjs?v=82';
import { t, locale, languagePicker, language } from './language.mjs';
import { openLabel } from './labels.mjs';
import {access,callShop,roster,removeEmployee,invitations,cancelInvitation,loadGlobalPartnerships,listPartnerLinks,loadPartnerAccount,logout,listStores,loadStockPartners,acceptPartnerInvitation,loginGoogle,sendPartnerVerification,refreshPartnerIdentity} from './store.mjs?v=84';
import {money,canAccess} from './core.mjs?v=80';
import {isQuotaError} from './sync.mjs?v=84';

const bilingual=(fr,ar)=>language==='ar'?ar:fr;
function element(tag,text,parent) {
  const node=document.createElement(tag);
  node.textContent=text;
  if(parent) parent.append(node);
  return node;
}
function field(parent,label,type='text'){
  const wrap=element('label',label,parent);
  wrap.className='form-field';
  const input=element('input','',wrap);
  input.type=type;if(type==='number'){input.inputMode='decimal';input.autocomplete='off';}input.required=true;
  return input;
}
const countryName=code=>({CA:bilingual('Canada','كندا'),DZ:bilingual('Algérie','الجزائر'),transit:bilingual('En transit','قيد الشحن')})[code]||bilingual('Non défini','غير محدد');
function countryPicker(parent,current=''){
  const wrap=element('label',bilingual('Pays de travail','بلد العمل'),parent);wrap.className='form-field';
  const select=element('select','',wrap);select.required=true;
  for(const code of ['','CA','DZ'])element('option',code?countryName(code):bilingual('Choisir un pays','اختر البلد'),select).value=code;
  select.value=['CA','DZ'].includes(current)?current:'';return select;
}
function button(parent,label,action){
  const b=element('button',label,parent);
  b.type='button';b.className='btn btn-outline';
  b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){message(parent,e.message,{error:true});}finally{b.disabled=false;}};
  return b;
}
function message(parent,text,{error=false}={}){
  let out=parent.querySelector('[role=status]');
  if(!out){out=element('p','',parent);out.setAttribute('role','status');}
  out.textContent=text;out.dataset.kind=error?'error':'success';
}
function countrySaveFeedback(parent,error){
  const out=element('div','',parent);out.className='country-save-error';out.setAttribute('role','alert');
  if(error.code==='permission-denied'){
    element('p',bilingual('Firebase refuse de modifier le pays. Publie les règles Firestore à jour, puis réessaie.','رفض Firebase تعديل البلد. انشر قواعد Firestore المحدثة ثم حاول مجددًا.'),out);
    const rules=element('a',bilingual('Copier les règles à jour','نسخ القواعد المحدثة'),out);rules.href='https://raw.githubusercontent.com/allaouaboucheneb04-lgtm/Stock-phone/main/firestore.rules';rules.target='_blank';rules.rel='noopener noreferrer';
    const consoleLink=element('a',bilingual('Ouvrir Firebase','فتح Firebase'),out);consoleLink.href='https://console.firebase.google.com/project/stock-phone-8179e/firestore/rules';consoleLink.target='_blank';consoleLink.rel='noopener noreferrer';
  }else element('p',error.message,out);
}
async function saveMemberCountry(parent,uid,country){
  parent.querySelectorAll('.country-save-error').forEach(n=>n.remove());
  if(!country){message(parent,bilingual('Choisis un pays.','اختر البلد.'));return false;}
  try{
    const result=await callShop('setWorkCountry',{uid,workCountry:country});
    message(parent,bilingual('Pays enregistré : ','تم حفظ البلد: ')+countryName(result.workCountry));
    return true;
  }catch(e){countrySaveFeedback(parent,e);return false;}
}
function form(parent,submit,build){
  const f=element('form','',parent);f.className='portal-form';
  const action=build(f);
  const b=element('button',submit,f);b.className='btn btn-dark';b.type='submit';
  f.onsubmit=async e=>{e.preventDefault();if(b.disabled)return;b.disabled=true;try{await action();}catch(err){message(parent,err.message,{error:true});}finally{b.disabled=false;}};
  return f;
}
// The same settings form is available to every authenticated account, including
// a partner with no store membership and an existing administrator or employee.
function partnerInviteSettings(parent,{expanded=false}={}){
  const card=element('details','',parent);card.className='panel settings-panel partner-code-settings';card.open=expanded;
  element('summary',bilingual('Réglages · Accepter une invitation partenaire','الإعدادات · قبول دعوة شريك'),card);
  const verified=access.partnerVerified===true;
  element('p',bilingual('Utilise le code reçu du responsable. Aucun nouveau magasin à créer.','استخدم الرمز الذي أرسله المسؤول. لا حاجة إلى إنشاء متجر جديد.'),card);
  const identity=element('p',bilingual('Compte connecté : ','الحساب المتصل: ')+access.email,card);
  identity.className='partner-invite-identity';
  if(!verified){
    const status=element('p',bilingual('Confirme cette adresse courriel pour accepter l’invitation. Cette méthode fonctionne sans fenêtre Google, notamment sur iPhone.','أكد هذا البريد الإلكتروني لقبول الدعوة. تعمل هذه الطريقة دون نافذة Google، خصوصًا على iPhone.'),card);
    status.className='partner-invite-auth-note';
    const supported=['google.com','password'].includes(access.signInProvider);
    const authError=e=>({
      'auth/too-many-requests':bilingual('Trop de demandes. Attends quelques minutes avant de renvoyer le courriel.','طلبات كثيرة. انتظر بضع دقائق قبل إعادة إرسال البريد.'),
      'auth/network-request-failed':bilingual('Connexion réseau indisponible. Réessaie.','الاتصال بالشبكة غير متاح. حاول مجددًا.'),
      'partner-email-required':bilingual('Connecte-toi avec Google ou avec ton courriel et ton mot de passe.','سجل الدخول باستخدام Google أو البريد وكلمة المرور.')
    })[e.code||e.message]||e.message;
    if(supported){
      const send=button(card,bilingual('Envoyer le courriel de vérification','إرسال رسالة التحقق'),async()=>{
        try{
          const result=await sendPartnerVerification();
          if(result.alreadyVerified){location.reload();return;}
          message(card,bilingual('Courriel envoyé. Ouvre le lien de vérification dans ta messagerie (vérifie aussi les indésirables), reviens ici puis appuie sur « J’ai confirmé mon courriel ».','تم إرسال البريد. افتح رابط التحقق في بريدك (تحقق من البريد غير المرغوب فيه)، ثم عد واضغط « أكدت بريدي ».'));
        }catch(e){throw Error(authError(e));}
      });
      send.className='btn btn-dark partner-google-action';send.dataset.action='partner-send-verification';
      const check=button(card,bilingual('J’ai confirmé mon courriel','أكدت بريدي الإلكتروني'),async()=>{
        try{
          if(!await refreshPartnerIdentity())throw Error(bilingual('L’adresse n’est pas encore confirmée. Ouvre le lien reçu, puis réessaie.','لم يتم تأكيد العنوان بعد. افتح الرابط المستلم ثم حاول مجددًا.'));
          location.reload();
        }catch(e){throw Error(authError(e));}
      });
      check.className='btn btn-outline partner-google-action';check.dataset.action='partner-check-verification';
    }
    const google=button(card,bilingual('Autre option : continuer avec Google','خيار آخر: المتابعة باستخدام Google'),async()=>{
      try{
        await loginGoogle();
        if(!access.partnerVerified)throw Error(bilingual('L’adresse n’a pas été confirmée. Vérifie ton courriel.','لم يتم تأكيد البريد. تحقق من بريدك.'));
        location.reload();
      }catch(e){
        const errors={
          'auth/popup-closed-by-user':bilingual('Connexion Google annulée. Tu peux confirmer ton courriel à la place.','تم إلغاء تسجيل الدخول باستخدام Google. يمكنك تأكيد بريدك بدلاً من ذلك.'),
          'auth/cancelled-popup-request':bilingual('Connexion Google interrompue. Utilise la vérification par courriel.','تم قطع الاتصال بـ Google. استخدم التحقق بالبريد.'),
          'auth/account-exists-with-different-credential':bilingual('Ce compte utilise une autre méthode de connexion. Utilise la vérification par courriel.','يستخدم الحساب طريقة دخول أخرى. استخدم التحقق بالبريد.'),
          'auth/popup-blocked':bilingual('La fenêtre Google est bloquée. Utilise la vérification par courriel.','نافذة Google محظورة. استخدم التحقق بالبريد.')
        };
        throw Error(errors[e.code]||e.message);
      }
    });
    google.className='btn btn-outline partner-google-action';google.dataset.action='partner-google-login';
  }else{
    const status=element('p',bilingual('Adresse courriel vérifiée','تم التحقق من البريد الإلكتروني'),card);status.className='partner-invite-auth-ok';
  }
  const inviteForm=form(card,bilingual('Accepter l’invitation','قبول الدعوة'),f=>{
    const code=field(f,bilingual('Code d’invitation (12 caractères)','رمز الدعوة (12 حرفًا)'));
    code.placeholder='XXXX-XXXX-XXXX';code.maxLength=20;code.autocomplete='off';code.autocapitalize='characters';code.spellcheck=false;code.dir='ltr';code.disabled=!verified;
    return async()=>{
      try{
        if(!access.partnerVerified)throw Error('partner-email-required');
        message(card,bilingual('Vérification du code en cours…','جارٍ التحقق من الرمز…'));
        const result=await acceptPartnerInvitation(normalizePartnerCode(code.value));
        message(card,bilingual('Invitation acceptée. Ouverture de ton espace partenaire…','تم قبول الدعوة. جارٍ فتح مساحة الشريك…'));
        location.href=partnerInvitationUrl(result.shop,result.partnerId,location.href);
      }catch(e){
        const errors={'partner-code-invalid':bilingual('Code invalide, expiré ou associé à une autre adresse courriel. Vérifie le code et ton adresse.','رمز غير صالح أو منتهي أو مرتبط بعنوان بريد إلكتروني آخر. تحقق من الرمز والعنوان.'),'partner-invite-unavailable':bilingual('Invitation expirée, annulée ou déjà utilisée sans accès actif. Demande un nouveau code.','الدعوة منتهية أو ملغاة أو مستعملة دون وصول فعال. اطلب رمزًا جديدًا.'),'partner-email-required':bilingual('Confirme ton adresse courriel.','أكد بريدك الإلكتروني.')};
        const quota=bilingual('Limite de lectures Firebase atteinte. Réessaie après la réinitialisation quotidienne (vers 3 h, heure de Montréal). Conserve ton code ; aucune acceptation n’a été confirmée.','تم بلوغ حد قراءات Firebase. حاول بعد إعادة تعيين الحصة اليومية. احتفظ بالرمز؛ لم يتم تأكيد قبول الدعوة.');
        throw Error(e.message==='partner-quota'||isQuotaError(e)?quota:errors[e.message]||e.message);
      }
    };
  });
  inviteForm.querySelector('button[type=submit]').disabled=!verified;
  if(!verified)element('p',bilingual('Le champ du code sera activé après la vérification de ton adresse.','سيتم تفعيل حقل الرمز بعد التحقق من بريدك.'),card).className='partner-invite-auth-note';
}
function shareLink(panel,title,url){
  const output=field(panel,title);
  output.readOnly=true;output.value=url;
  if(navigator.share)button(panel,t('Partager'),async()=>{await navigator.share({title:'Stock Phone',url});});
  button(panel,t('Copier le lien'),async()=>{
    try{await navigator.clipboard.writeText(url);message(panel,t('Lien copié.'));}
    catch{output.focus();output.select();message(panel,bilingual('Sélectionne le lien puis copie-le.','حدد الرابط ثم انسخه.'));}
  });
}
async function applicationForm(panel){
  const status=element('section','',panel);
  const editor=element('section','',panel);
  async function refresh(){
    const {application}=await callShop('myApplication',{});
    status.replaceChildren();editor.replaceChildren();
    if(application?.status==='pending'){
      element('h2',t('Activation en attente'),status);
      element('p',application.name+' · '+(application.scope==='existing'?bilingual('Un administrateur du magasin doit approuver ton accès.','يجب على مسؤول المتجر الموافقة على وصولك.'):application.role==='admin'?t('Le super admin doit approuver ton magasin.'):t('Le responsable du magasin doit approuver ton accès employé.')),status);
      button(status,t('Actualiser'),refresh);
      button(status,bilingual('Se déconnecter pour changer de compte','تسجيل الخروج لتغيير الحساب'),async()=>{await logout();location.reload();});
      return;
    }
    if(application?.status==='rejected')element('p',t('Ta demande pour ')+application.name+t(' a été refusée. Tu peux soumettre une nouvelle demande.'),status);
    if(application?.status==='approved')element('p',t('Vérifie ton accès ou dépose une nouvelle demande si ton rattachement a été retiré.'),status);
    const chosen=new URLSearchParams(location.search).get('magasin');
    element('h2',t('Demander un accès'),editor);
    const picker=element('label',t('Type de compte'),editor);picker.className='form-field';
    const select=element('select','',picker);
    for(const [value,label] of [['admin',t('Responsable d’un nouveau magasin')],['employee',t('Employé d’un magasin')]]){
      element('option',label,select).value=value;
    }
    if(chosen) select.value='employee';
    const details=element('div','',editor);
    function draw(){
      details.replaceChildren();
      const employee=select.value==='employee';
      form(details,t('Envoyer ma demande'),f=>{
        const input=field(f,employee?t('Code fourni par le magasin'):t('Nom du magasin'));
        input.maxLength=employee?20:120;
        if(employee && chosen)input.value=chosen;
        const workCountry=countryPicker(f);
        return async()=>{
          const value=input.value.trim();
          await callShop('requestAccess',employee?{role:'employee',shop:value,workCountry:workCountry.value}:{role:'admin',name:value,workCountry:workCountry.value});
          await refresh();
        };
      });
    }
    select.onchange=draw;draw();
  }
  await refresh();
}
async function approvals(panel){
  const box=element('section','',panel);
  const list=element('div','',box);
  async function refresh(){
    const data=await callShop('reviewApplications',{});
    list.replaceChildren();
    element('h2',t('Inscriptions à valider'),list);
    if(!data.applications.length)element('p',t('Aucune demande en attente.'),list);
    for(const a of data.applications){
      const row=element('article','',list);row.className='approval-card';
      element('strong',a.name,row);
      element('p',a.email+' · '+(a.scope==='existing'?bilingual('Coadministrateur','مسؤول مشارك'):a.role==='admin'?t('Responsable du magasin'):t('Employé')),row);
      const country=countryPicker(row,a.workCountry);
      for(const [approve,label] of [[true,t('Activer')],[false,t('Refuser')]]){
        button(row,label,async()=>{
          if(approve&&!country.value){message(row,bilingual('Sélectionne le pays de travail.','اختر بلد العمل.'));return;}
          if(!confirm(label+t(' le compte de ')+a.email+t(' pour ')+a.name+' ?'))return;
          await callShop('decideAccess',{uid:a.uid,approve,workCountry:country.value});await refresh();
        });
      }
    }
  }
  button(box,t('Actualiser les demandes'),refresh);
  box.addEventListener('invitations-changed',()=>void refresh().catch(e=>message(box,e.message)));
  try{await refresh();}catch(e){message(box,e.message);}
}
async function team(panel){
  const full=access.role==='admin'&&!Object.hasOwn(access,'permissions'),manages=access.superAdmin||full;
  const storeSection=element('section','',panel);storeSection.className='account-management-section';
  element('h2',bilingual('Magasins','المتاجر'),storeSection);
  if(access.role==='admin'){
    element('strong',access.name||t('Magasin'),storeSection);
    element('p',bilingual('Ton magasin actif · ','متجرك النشط · ')+countryName(access.workCountry),storeSection);
    if(full){element('p',bilingual('Responsable : stock, finances, partenaires et équipe de ce magasin.','مسؤول عن المخزون والمالية والشركاء والفريق لهذا المتجر.'),storeSection);}
  }
  const dashboard=element('div','',storeSection);
  let shops=[];
  if(access.superAdmin){
    const refreshStores=async()=>{
      shops=await listStores();dashboard.replaceChildren();
      element('p',shops.length+' '+bilingual('magasin(s) enregistré(s)','متجر مسجل'),dashboard);
      for(const shop of shops){
        const row=element('article','',dashboard);row.className='approval-card';
        element('strong',shop.name||shop.id,row);
        element('p',shop.id===access.shop?bilingual('Mon magasin actif','متجري النشط'):bilingual('Magasin indépendant · gestion par son responsable','متجر مستقل · يديره مسؤوله'),row);
      }
      if(!shops.length)element('p',bilingual('Aucun magasin enregistré.','لا يوجد متجر مسجل.'),dashboard);
    };
    button(storeSection,bilingual('Actualiser les magasins','تحديث المتاجر'),refreshStores);
    try{await refreshStores();}catch(e){message(storeSection,e.message);}
  }
  if(access.superAdmin&&!access.role){
    form(storeSection,t('Créer et ouvrir mon magasin'),f=>{
      const name=field(f,t('Nom de mon magasin'));name.maxLength=120;
      const workCountry=countryPicker(f);
      return async()=>{await callShop('createOwnStore',{name:name.value.trim(),workCountry:workCountry.value});location.reload();};
    });
  }
  const reviews=element('section','',panel);
  if(full){
    const enrollment=element('section','',panel);enrollment.className='account-management-section';
    element('h2',t('Inscription des employés'),enrollment);
    element('p',t('Code magasin · ')+access.shop,enrollment);
    const url=new URL(location.pathname,location.origin);url.searchParams.set('magasin',access.shop);
    shareLink(enrollment,t('Lien d’inscription employé'),url.href);
    element('p',bilingual('Une inscription ne donne pas accès au stock avant ta validation.','لن يسمح التسجيل بالوصول إلى المخزون قبل موافقتك.'),enrollment);
  }
  const listing=element('section','',panel);listing.className='account-management-section';
  let selectedShop='',selectedStatus='active';
  async function refresh(){
    const invites=await invitations();
    const members=access.role==='admin'?await roster():[];
    listing.replaceChildren();
    element('h2',bilingual('Suivi des invitations','متابعة الدعوات'),listing);
    const filter=element('label',bilingual('État','الحالة'),listing);filter.className='form-field';
    const statusPicker=element('select','',filter);
    for(const [id,label] of [['active',bilingual('En attente / à valider','قيد الانتظار / للموافقة')],['all',bilingual('Tous les états','كل الحالات')],['accepted',t('Acceptée')],['cancelled',t('Annulée')],['rejected',t('Refusée')],['expired',t('Expirée')]])element('option',label,statusPicker).value=id;
    statusPicker.value=selectedStatus;
    const shopNames=new Map(shops.map(s=>[s.id,s.name]));
    if(access.shop)shopNames.set(access.shop,access.name);
    let shopPicker=null;
    if(access.superAdmin){
      const field=element('label',bilingual('Filtrer par magasin','تصفية حسب المتجر'),listing);field.className='form-field';
      shopPicker=element('select','',field);
      element('option',bilingual('Tous les magasins','كل المتاجر'),shopPicker).value='';
      for(const i of invites)if(!shopNames.has(i.shop))shopNames.set(i.shop,i.name||i.shop);
      for(const [id,name] of shopNames)element('option',name,shopPicker).value=id;
      shopPicker.value=selectedShop;
    }
    const rows=element('div','',listing);
    const renderInvites=()=>{
      rows.replaceChildren();
      const filtered=invites.filter(i=>{
        const state=invitationState(i);
        return (!selectedShop||i.shop===selectedShop)&&(selectedStatus==='all'||(selectedStatus==='active'?['pending','submitted'].includes(state):selectedStatus===state));
      });
      if(!filtered.length)element('p',bilingual('Aucune invitation pour ce filtre.','لا توجد دعوات تطابق هذا المرشح.'),rows);
      for(const i of filtered){
        const state=invitationState(i);
        const status=({accepted:t('Acceptée'),submitted:t('Inscription à valider'),rejected:t('Refusée'),cancelled:t('Annulée'),expired:t('Expirée'),pending:t('En attente')})[state]||state;
        const row=element('article','',rows);row.className='approval-card invitation-card';
        element('strong',i.email,row);
        element('p',(shopNames.get(i.shop)||i.name||i.shop)+' · '+(i.scope==='existing'?bilingual('Coadministrateur','مسؤول مشارك'):i.role==='admin'?t('Responsable du magasin'):t('Employé'))+' · '+countryName(i.workCountry),row);
        const badge=element('span',status,row);badge.className='invitation-status '+state;
        const canManage=(full&&i.shop===access.shop)||(access.superAdmin&&i.role==='admin');
        if(state==='pending'&&canManage){
          const url=memberInvitationUrl(i.id,location.href);
          button(row,t('Copier l’invitation'),async()=>{try{await navigator.clipboard.writeText(url);message(row,t('Lien copié.'));}catch{prompt(bilingual('Copie le lien :','انسخ الرابط:'),url);}});
          if(navigator.share)button(row,t('Partager'),async()=>{try{await navigator.share({title:'Stock Phone',url});}catch(e){if(e.name!=='AbortError')throw e;}});
        }
        if(['pending','submitted'].includes(state)&&canManage)button(row,bilingual('Annuler l’invitation','إلغاء الدعوة'),async()=>{
          if(!confirm(bilingual('Annuler cette invitation et sa demande éventuelle ?','إلغاء الدعوة والطلب المرتبط بها؟')))return;
          await cancelInvitation(i.id);await refresh();reviews.querySelector('section')?.dispatchEvent(new Event('invitations-changed'));
        });
      }
    };
    statusPicker.onchange=()=>{selectedStatus=statusPicker.value;renderInvites();};
    if(shopPicker)shopPicker.onchange=()=>{selectedShop=shopPicker.value;renderInvites();};
    renderInvites();
    if(access.role==='admin'){
      element('h3',t('Équipe'),listing);
      for(const m of members){
        const row=element('article','',listing);row.className='approval-card';element('strong',m.email+' · '+(m.role==='admin'?t('Administrateur'):t('Employé'))+' · '+countryName(m.workCountry),row);
        if(full||m.uid===access.uid){
          const country=countryPicker(row,m.workCountry);
          button(row,bilingual('Enregistrer le pays','حفظ البلد'),async()=>{
            if(!await saveMemberCountry(row,m.uid,country.value))return;
            if(m.uid===access.uid)location.reload();else await refresh();
          });
        }
        if(full&&m.uid!==access.uid){
          const details=element('details','',row);details.className='permission-editor';element('summary',bilingual('Permissions par fonction','الصلاحيات حسب الوظيفة'),details);
          const fullWrap=element('label','',details),full=element('input','',fullWrap);full.type='checkbox';full.checked=!Array.isArray(m.permissions);fullWrap.append(document.createTextNode(bilingual('Accès par défaut (complet pour son rôle)','الوصول الافتراضي الكامل حسب الدور')));
          const options=m.role==='employee'?[['sales','Enregistrer des ventes','تسجيل المبيعات']]:[['suppliers','Gérer les fournisseurs','إدارة الموردين'],['cash','Enregistrer les mouvements de caisse','تسجيل حركات الصندوق'],['closing','Clôturer la caisse','إغلاق الصندوق'],['transfers','Envoyer / confirmer les transferts d’argent','إرسال وتأكيد التحويلات']];
          const checks=options.map(([id,fr,ar])=>{const label=element('label','',details),input=element('input','',label);input.type='checkbox';input.value=id;input.checked=!Array.isArray(m.permissions)||m.permissions.includes(id);label.append(document.createTextNode(bilingual(fr,ar)));return input;});
          const refreshChecks=()=>checks.forEach(c=>c.disabled=full.checked);full.onchange=refreshChecks;refreshChecks();
          element('p',bilingual('Les administrateurs conservent la lecture de toutes les données et les fonctions de stock, ventes et logistique. Les permissions ci-dessus contrôlent les écritures des quatre modules.','يحتفظ المسؤولون بقراءة البيانات ووظائف المخزون والمبيعات واللوجستيات. تتحكم الصلاحيات أعلاه في الكتابة في الوحدات الأربع.'),details);
          button(details,bilingual('Enregistrer les permissions','حفظ الصلاحيات'),async()=>{await callShop('setPermissions',{uid:m.uid,full:full.checked,permissions:checks.filter(x=>x.checked).map(x=>x.value)});message(details,bilingual('Permissions enregistrées.','تم حفظ الصلاحيات.'));await refresh();});
        }
        if(full&&m.role==='employee')button(row,t('Retirer'),async()=>{
          if(confirm(t('Retirer l’accès de ')+m.email+' ?')){await removeEmployee(m.uid);await refresh();}
        });
      }
    }
  }
  function invite(role,title,scope='new'){
    element('h2',title,panel);
    form(panel,t('Créer le lien d’invitation'),f=>{
      const name=role==='admin'&&scope!=='existing'?field(f,t('Nom du magasin')):null;
      const email=field(f,t('Courriel'),'email');const workCountry=countryPicker(f);
      return async()=>{
        const result=await callShop('inviteMember',{email:email.value,name:name?.value || '',role,scope,workCountry:workCountry.value});
        f.reset();message(panel,t('Lien prêt à partager.'));
        if(result.url)shareLink(panel,t('Lien de l’invitation'),result.url);await refresh();
      };
    });
  }
  if(access.superAdmin) invite('admin',t('Inviter un magasin'));
  if(full){
    const invitationSection=element('section','',panel);
    invitationSection.className='team-invitations';
    element('h2',bilingual('Inviter un membre de l’équipe','دعوة عضو في الفريق'),invitationSection);
    const links=element('div','',invitationSection);
    form(invitationSection,t('Créer le lien d’invitation'),f=>{
      const picker=element('label',bilingual('Rôle du compte','دور الحساب'),f);
      picker.className='form-field';
      const select=element('select','',picker);
      select.required=true;
      element('option',bilingual('Employé','موظف'),select).value='employee';
      element('option',bilingual('Administrateur du magasin','مسؤول المتجر'),select).value='admin';
      const hint=element('p','',f);
      hint.style.cssText='font-size:13px;color:#536a73;margin:0 0 14px';
      const updateHint=()=>{hint.textContent=select.value==='admin'?bilingual('Accès complet à ce magasin : stock, prix, bénéfices, invitations et transferts. Activation après approbation.','وصول كامل لهذا المتجر: المخزون والأسعار والأرباح والدعوات والتحويلات. التفعيل بعد الموافقة.'):bilingual('Accès aux ventes et à sa propre recette.','الوصول إلى المبيعات وإيراداته الخاصة.');};
      select.onchange=updateHint;updateHint();
      const email=field(f,t('Courriel'),'email');const workCountry=countryPicker(f);
      return async()=>{
        const role=select.value;
        if(role==='admin'&&!confirm(bilingual('Confirmer l’invitation d’un administrateur avec accès complet à ce magasin ?','تأكيد دعوة مسؤول بصلاحيات كاملة لهذا المتجر؟')))return;
        links.replaceChildren();
        try{
          const result=await callShop('inviteMember',{email:email.value.trim(),name:'',role,scope:role==='admin'?'existing':'new',workCountry:workCountry.value});
          if(result.url)shareLink(links,t('Lien de l’invitation'),result.url);
          message(links,t('Lien prêt à partager.'));
          f.reset();updateHint();
          try{await refresh();}catch(e){message(invitationSection,e.message);}
        }catch(e){
          if(role==='admin'&&e.code==='permission-denied')throw Error(bilingual('Invitation administrateur refusée par Firebase. Publie les nouvelles règles de sécurité du projet, puis réessaie.','رفض Firebase دعوة المسؤول. انشر قواعد الأمان الجديدة ثم أعد المحاولة.'));
          throw e;
        }
      };
    });
    invitationSection.append(links);
    
  }
  if(full){
    const partners=element('section','',panel);partners.className='account-management-section';
    element('h2',bilingual('Accès des partenaires','دخول الشركاء'),partners);
    element('p',bilingual('Lecture du partenariat uniquement. Une adresse autorisée peut accéder à plusieurs partenariats. Les invitations sont partagées par le magasin, pas envoyées automatiquement.','قراءة الشراكة فقط. يمكن لحساب مصرح له الوصول إلى عدة شراكات. يشارك المتجر الدعوات ولا ترسل تلقائيًا.'),partners);
    const manage=element('button',bilingual('Gérer les partenaires et leurs accès','إدارة الشركاء وصلاحياتهم'),partners);manage.type='button';manage.className='btn btn-dark';manage.dataset.workNav='partnerships';
    const pl=element('div','',partners);
    const refreshPartners=async()=>{
      const records=await loadStockPartners();pl.replaceChildren();
      for(const p of records.filter(x=>x.type==='partner')){
        const row=element('article','',pl);row.className='approval-card invitation-card';
        element('strong',p.name+' · '+p.storeName,row);
        const state=partnerInvitationStatus(p);
        const labels={active:bilingual('Accès actif','وصول نشط'),pending:bilingual('En attente d’acceptation','بانتظار القبول'),expired:bilingual('Invitation expirée','دعوة منتهية'),cancelled:bilingual('Accès retiré / invitation annulée','وصول ملغى / دعوة ملغاة'),none:bilingual('Aucun compte autorisé','لا يوجد حساب مصرح به')};
        element('p',labels[state]+((p.partnerEmail||p.partnerInviteEmail)?' · '+(p.partnerEmail||p.partnerInviteEmail):''),row);
        if(state==='pending'){
          const visible=displayPartnerCode(p.partnerInviteCode);const url=partnerInvitationUrl(access.shop,p.id,location.href);
          element('strong',visible,row).dir='ltr';
          const instruction=bilingual('Code d’invitation Stock Phone : ','رمز دعوة Stock Phone: ')+visible+' · '+bilingual('Compte vérifié → Réglages → Accepter une invitation : ','حساب مؤكد ← الإعدادات ← قبول الدعوة: ')+url;
          button(row,bilingual('Copier le code','نسخ الرمز'),async()=>{try{await navigator.clipboard.writeText(visible);message(row,t('Lien copié.'));}catch{prompt(bilingual('Copie le code :','انسخ الرمز:'),visible);}});
          button(row,bilingual('Copier l’invitation','نسخ الدعوة'),async()=>{try{await navigator.clipboard.writeText(instruction);message(row,bilingual('Invitation copiée.','تم نسخ الدعوة.'));}catch{prompt(bilingual('Copie l’invitation :','انسخ الدعوة:'),instruction);}});
          if(navigator.share)button(row,t('Partager'),async()=>{try{await navigator.share({title:'Stock Phone',text:instruction});}catch(e){if(e.name!=='AbortError')throw e;}});
        }
      }
      if(!records.some(x=>x.type==='partner'))element('p',bilingual('Aucun partenaire créé.','لم يتم إنشاء شركاء.'),pl);
    };
    button(partners,t('Actualiser'),refreshPartners);try{await refreshPartners();}catch(e){message(partners,e.message);}
  }
  panel.append(listing);await Promise.all([manages?approvals(reviews):Promise.resolve(),refresh()]);
}
async function employee(panel,scan){
  element('p',bilingual('Pays de travail : ','بلد العمل: ')+countryName(access.workCountry),panel);
  element('h2',t('Enregistrer une vente'),panel);
  const sale=element('section','',panel);
  const confirmSale=element('section','',panel);
  const report=element('section','',panel);
  async function receipts(){
    const {receipts:rows}=await callShop('staffDesk',{action:'receipts'});
    report.replaceChildren();element('h2',t('Ma recette'),report);
    const totals={};
    rows.sort((a,b)=>b.at.localeCompare(a.at));
    for(const r of rows)totals[r.currency]=(totals[r.currency] || 0)+Math.round(r.amount*100);
    const today={};const date=new Date().toLocaleDateString('en-CA');for(const r of rows.filter(r=>new Date(r.at).toLocaleDateString('en-CA')===date))today[r.currency]=(today[r.currency]||0)+Math.round(r.amount*100);element('h3',bilingual('Recette du jour','إيرادات اليوم'),report);element('strong',Object.entries(today).map(([c,v])=>money(v/100,c)).join(' · ')||'0',report);element('h3',bilingual('Total de mes ventes','إجمالي مبيعاتي'),report);element('strong',Object.entries(totals).map(([c,v])=>money(v/100,c)).join(' · ') || t('Aucune vente.'),report);
    for(const r of rows)element('p',new Date(r.at).toLocaleDateString(locale)+' · '+r.model+' · '+money(r.amount,r.currency),report);
  }
  if(!canAccess(access,'sales'))element('p',bilingual('Enregistrement des ventes désactivé. Contactez votre administrateur.','تم تعطيل تسجيل المبيعات. اتصل بالمسؤول.'),sale);
  else form(sale,t('Rechercher le téléphone'),f=>{
    const imei=field(f,t('IMEI du téléphone'));imei.inputMode='numeric';imei.pattern='[0-9]{15}';
    imei.oninput=()=>confirmSale.replaceChildren();
    if(scan)button(f,bilingual('Scanner un IMEI','مسح IMEI'),async()=>{await scan(code=>{imei.value=code;f.requestSubmit();});});
    return async()=>{
      const code=imei.value;
      confirmSale.replaceChildren();
      const phone=await callShop('staffDesk',{action:'lookup',imei:code});
      if(imei.value!==code)return;
      element('h3',phone.model,confirmSale);
      element('p',bilingual('Pays du téléphone : ','بلد الهاتف: ')+countryName(phone.physicalCountry),confirmSale);
      if(!phone.canSell){element('p',bilingual('Vente indisponible : vérifie le pays de travail, le pays du téléphone et son statut.','البيع غير متاح: تحقق من بلد العمل وبلد الهاتف وحالته.'),confirmSale);return;}
      form(confirmSale,t('Confirmer la vente'),g=>{
        const amount=field(g,t('Montant encaissé (')+phone.currency+')','number');amount.min='0.01';amount.step='0.01';
        return async()=>{
          await callShop('staffDesk',{action:'sell',imei:code,amount:Number(amount.value),currency:phone.currency});
          confirmSale.replaceChildren();f.reset();message(sale,t('Vente enregistrée.'));await receipts();
        };
      });
    };
  });
  await receipts();
}
export async function openPortal(scan){
  const target=partnerTarget(location.search);
  const admin=access.role==='admin'&&!target;
  let partnerLinks=[],partnerLoadError=false;
  try{partnerLinks=await listPartnerLinks();}catch{partnerLoadError=true;}
  const parent=admin?document.querySelector('#view-team'):document.body;
  const panel=element('section','',parent);panel.className='panel settings-panel account-portal'+(admin?'':' standalone-portal');
  if(!admin){
    panel.append(languagePicker());
    panel.style.cssText='max-width:46rem;margin:2rem auto;padding:1.5rem';
    element('h1',target?bilingual('Espace partenaire','مساحة الشريك'):access.name || (access.superAdmin?t('Administration des magasins'):partnerLinks.length?bilingual('Espace partenaire','مساحة الشريك'):bilingual('Bienvenue dans Stock Phone','مرحبًا بك في Stock Phone')),panel);
    element('p',access.email,panel);
    if(access.superAdmin || access.role==='employee') button(panel,t('Créer un code-barres'),()=>openLabel());
    button(panel,t('Se déconnecter'),async()=>{await logout();location.reload();});
    if(target)button(panel,bilingual('Retour à mon compte (sans le lien)','العودة إلى حسابي بدون الرابط'),()=>{const url=new URL(location.href);url.searchParams.delete('partenaire');url.hash='';location.href=url.href;});

  }
  try{
    if(admin)partnerInviteSettings(document.querySelector('#view-settings .settings-grid'),{expanded:true});
    else partnerInviteSettings(panel,{expanded:!!target||!partnerLinks.length});
    if(target){
      const direct=mountPartnerAccount(panel,{initialLinks:partnerLinks,list:listPartnerLinks,load:loadPartnerAccount,target});
      if(partnerLoadError)void direct.refresh();
      return false;
    }
    if(admin){element('h2',bilingual('Mon pays de travail','بلد عملي'),panel);form(panel,bilingual('Enregistrer mon pays','حفظ بلدي'),f=>{const country=countryPicker(f,access.workCountry);return async()=>{if(await saveMemberCountry(f,access.uid,country.value))location.reload();};});}
    if(admin || access.superAdmin){
      const management=element('div','',panel);
      team(management).catch(error=>message(management,error.message));
    }
    if(access.superAdmin)mountGlobalPartnershipReport(panel,loadGlobalPartnerships);
    if(access.role==='employee')await employee(panel,scan);
    if(partnerLinks.length||partnerLoadError){
      const partnerPortal=mountPartnerAccount(panel,{initialLinks:partnerLinks,list:listPartnerLinks,load:loadPartnerAccount});
      if(partnerLoadError)void partnerPortal.refresh();
      // An existing personal partner account can also be waiting for a team invitation.
      if(!access.role&&!access.superAdmin){
        try{const {application}=await callShop('myApplication',{});if(application?.status==='pending')await applicationForm(panel);}catch(e){message(panel,e.message);}
      }
    }else if(!access.role && !access.superAdmin){
      await applicationForm(panel);
    }
  }catch(e){message(panel,e.message);}
  return admin;
}


