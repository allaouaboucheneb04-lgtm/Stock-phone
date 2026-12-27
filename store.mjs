import { CLIENT_BATCH_LIMIT,cents,customerProfile,validDueDate,validOrder,clientRecords,allocateInstallment,clientPhoneFields,currencyOf,fullyCollected } from './customers.mjs?v=73';
import { validatePartner, validateEntry, partnerData, assignmentPlan, normalizePartnerEmail, partnerLinkId, partnerViewerIds } from './partnerships.mjs?v=73';
import { t } from './language.mjs';
import { physicalCountry, canAccess, cashDay, cashFigures, cashReversal, isValidImei, normalizeImei, expectedPurchaseRows, purchaseCheckResult, resolveReceipt, planLocalScanBatch, planBulkPrices, planManualReceipt } from './core.mjs?v=73';
import { firebaseConfig } from './config.mjs';

export const shared = true;
export let access;

let invitation = new URLSearchParams(location.hash.slice(1)).get('invitation');
export const invited = Boolean(invitation);
let sdk, authSdk, db, auth, version;
export async function connect() {
  if (db) return;
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [appSdk, authentication, firestore] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')
  ]);
  const app = appSdk.getApps()[0] || appSdk.initializeApp(firebaseConfig);
  authSdk = authentication;
  sdk = firestore;
  auth = authSdk.getAuth(app);
  await authSdk.setPersistence(auth, authSdk.browserLocalPersistence);
  await auth.authStateReady();
  db = sdk.getFirestore(app);

}
export async function login(email, password) {
  await connect();
  return authorize(() => authSdk.signInWithEmailAndPassword(auth,email,password));
}
export async function loginGoogle() {
  if(!db)await connect();
  return authorize(() => authSdk.signInWithPopup(auth,new authSdk.GoogleAuthProvider()));
}
async function authorize(signIn) {
  try {
    await signIn();
    if(invitation) {
      await callShop('acceptInvite',{id:invitation});
      invitation=null;
      history.replaceState(null,'',location.pathname+location.search);
    }
    const uid=auth.currentUser.uid;
    const [superDoc,memberDoc]=await Promise.all(['superAdmins','members'].map(collection=>sdk.getDocFromServer(sdk.doc(db,collection,uid))));
    access=memberDoc.data() || {};
    access.superAdmin=superDoc.data()?.active===true;
    access.email=auth.currentUser.email;
    const token=await authSdk.getIdTokenResult(auth.currentUser);
    access.googleVerified=token.signInProvider==='google.com'&&token.claims.email_verified===true;
    access.uid=uid;
    if(access.shop) access.name=(await sdk.getDocFromServer(sdk.doc(db,'stores',access.shop))).data()?.name || t('Magasin');
  } catch (error) {
    if (error.code === 'auth/unauthorized-domain') throw Error(t('Ajoutez le domaine du site aux domaines autorisés de Firebase Authentication.'));
    if (error.code === 'auth/popup-blocked') throw Error(t('Ouvrez Stock Phone dans Safari et autorisez la fenêtre Google.'));
    if (error.code === 'permission-denied') throw Error(t('Accès refusé. Vérifiez les règles et le compte administrateur du magasin.'));
    if (['auth/invalid-credential','auth/user-not-found','auth/wrong-password'].includes(error.code)) throw Error(t('Courriel ou mot de passe incorrect.'));
    throw error;
  }
}
export async function resumeSession(){
  await connect();
  if(!auth.currentUser)return false;
  await authorize(async()=>{});
  return true;
}
export function watchAccess(){
  const uid=access.uid;
  const refresh=()=>location.reload();
  authSdk.onAuthStateChanged(auth,user=>{if(user?.uid!==uid)refresh();});
  sdk.onSnapshot(sdk.doc(db,'members',uid),snap=>{
    if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
    const member=snap.data();
    if(member?.role!==access.role || member?.shop!==access.shop || member?.workCountry!==access.workCountry||JSON.stringify(member?.permissions??null)!==JSON.stringify(access.permissions??null))refresh();
  });
  sdk.onSnapshot(sdk.doc(db,'superAdmins',uid),snap=>{
    if(!snap.metadata.fromCache && (snap.data()?.active===true)!==access.superAdmin)refresh();
  });
  // Newly authorized or revoked partner links take effect in an already-open session.
  if(access.googleVerified&&access.email){
    try{
      const email=normalizePartnerEmail(access.email);
      let before=null;
      sdk.onSnapshot(sdk.collection(db,'partnerAccounts',email,'links'),snap=>{
        if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
        const current=snap.docs.map(d=>d.id).sort().join('|');
        if(before!==null&&before!==current)refresh();
        before=current;
      },()=>{/* Older rules deny the optional index; existing role access still works. */});
    }catch{}
  }
}
export async function logout() { await authSdk.signOut(auth); }
export async function register(email,password) {
  await connect();
  await authSdk.createUserWithEmailAndPassword(auth,email,password);
  try { await authSdk.sendEmailVerification(auth.currentUser); } finally { await authSdk.signOut(auth); }
}
export async function resetPassword(email) {
  await connect();
  try{await authSdk.sendPasswordResetEmail(auth,email);}
  catch(e){if(e.code!=='auth/user-not-found')throw e;}
}
export async function verifyAccount(email,password) {
  await connect(); await authSdk.signInWithEmailAndPassword(auth,email,password);
  try { await authSdk.sendEmailVerification(auth.currentUser); } finally { await authSdk.signOut(auth); }
}
const ref=(collection,id)=>sdk.doc(db,collection,id);
const autoId=collection=>sdk.doc(sdk.collection(db,collection)).id;
const value=async record=>(await sdk.getDocFromServer(record)).data();
async function rows(collection,...constraints){
  return (await sdk.getDocsFromServer(sdk.query(collection,...constraints))).docs.map(d=>({...d.data(),id:d.id}));
}
export async function callShop(action,data){
  const uid=auth.currentUser.uid,email=auth.currentUser.email;
  const own=ref('members',uid), app=ref('applications',uid);
  const validCountry=country=>['CA','DZ'].includes(country);
  if(['createOwnStore','inviteMember','setWorkCountry'].includes(action)&&!validCountry(data.workCountry))throw Error(t("Pays de travail requis / بلد العمل مطلوب"));
  if(action==='setPermissions'){
    if(!(access.superAdmin||(access.role==='admin'&&!Array.isArray(access.permissions)))||data.uid===uid)throw Error(t('Accès refusé.'));
    const target=(await roster()).find(m=>m.uid===data.uid);
    if(!target)throw Error(t('Accès refusé.'));
    const allowed=target.role==='employee'?['sales']:['suppliers','cash','closing','transfers'];
    if(!Array.isArray(data.permissions)||data.permissions.some(p=>!allowed.includes(p)))throw Error(t("Permissions invalides"));
    const member=ref('members',data.uid);await sdk.updateDoc(member,{permissions:data.full?sdk.deleteField():[...new Set(data.permissions)]});
    const saved=(await roster()).find(m=>m.uid===data.uid);if(!saved||(data.full?Array.isArray(saved.permissions):JSON.stringify(saved.permissions)!==JSON.stringify([...new Set(data.permissions)])))throw Error(t("Permissions non confirmées"));return;
  }
  if(action==='setWorkCountry'){
    if(access?.role!=='admin')throw Error(t('Accès refusé.'));
    const target=ref('members',data.uid);
    await sdk.updateDoc(target,{workCountry:data.workCountry});
    // Only report success once the server confirms the persisted country.
    const saved=data.uid===uid?await value(target):(await roster()).find(m=>m.uid===data.uid);
    if(saved?.workCountry!==data.workCountry)throw Error(t("Pays non confirmé par le serveur / لم يؤكد الخادم البلد"));
    return {workCountry:saved.workCountry};
  }
  if(action==='createOwnStore'){
    const shop=autoId('stores');
    await sdk.runTransaction(db,async tx=>{
      if((await tx.get(own)).exists())return;
      tx.set(ref('stores',shop),{name:data.name});
      tx.set(own,{shop,role:'admin',email,workCountry:data.workCountry});
    });
    return;
  }
  if(action==='myApplication')return {application:await value(app)};
  if(action==='inviteMember'){
    const existing=data.role==='admin'&&data.scope==='existing';
    if(existing&&access.role!=='admin')throw Error(t('Accès refusé.'));
    const id=autoId('invitations'),shop=data.role==='admin'&&!existing?autoId('stores'):access.shop;
    await sdk.setDoc(ref('invitations',id),{email:data.email.trim().toLowerCase(),shop,role:data.role,name:existing?access.name:data.name,status:'pending',expires:Date.now()+604800000,workCountry:data.workCountry,...(existing?{scope:'existing'}:{})});
    const url=new URL(location.pathname,location.origin);url.hash='invitation='+id;
    return {url:url.href};
  }
  if(action==='acceptInvite'||action==='requestAccess'){
    if(!auth.currentUser.emailVerified)throw Error(t('Confirme ton courriel puis reconnecte-toi.'));
    const batch=sdk.writeBatch(db);
    let role=data.role,shop=data.shop,name=data.name,scope,workCountry=data.workCountry;
    if(action==='acceptInvite'){
      const record=ref('invitations',data.id),i=await value(record);
      if(!i || i.email!==email.toLowerCase())throw Error(t('Utilise le compte invité.'));
      if(i.uid===uid && ['submitted','accepted'].includes(i.status))return;
      if(i.status!=='pending'||i.expires<Date.now())throw Error(t('Invitation indisponible.'));
      ({role,shop,name,scope,workCountry}=i);batch.update(record,{status:'submitted',uid});
    }else if(role==='admin')shop=autoId('stores');
    if(role==='employee'||scope==='existing')name=(await value(ref('stores',shop)))?.name;
    if(!name?.trim())throw Error(t('Vérifie le magasin.'));
    batch.set(app,{uid,email,role,shop,name,status:'pending',inviteId:data.id||null,...(validCountry(workCountry)?{workCountry}:{}),...(scope==='existing'?{scope}:{})});
    await batch.commit();return;
  }
  if(action==='reviewApplications'){
    const collection=sdk.collection(db,'applications');
    const where=(key,v)=>sdk.where(key,'==',v);
    const all=[];
    if(access.superAdmin)all.push(...await rows(collection,where('role','admin')));
    if(access.role==='admin'){
      all.push(...await rows(collection,where('shop',access.shop),where('role','employee')));
      try{all.push(...await rows(collection,where('shop',access.shop),where('role','admin')));}
      catch(e){if(e.code!=='permission-denied')throw e;}
    }
    return {applications:[...new Map(all.filter(a=>a.status==='pending').map(a=>[a.uid,a])).values()]};
  }
  if(action==='decideAccess'){
    await sdk.runTransaction(db,async tx=>{
      const record=ref('applications',data.uid),a=(await tx.get(record)).data();
      if(a?.status!=='pending')throw Error(t('Demande déjà traitée.'));
      if(data.approve){
        if(!validCountry(data.workCountry))throw Error(t("Pays de travail requis / بلد العمل مطلوب"));
        if(a.role==='admin'&&a.scope!=='existing')tx.set(ref('stores',a.shop),{name:a.name});
        tx.set(ref('members',a.uid),{role:a.role,shop:a.shop,email:a.email,workCountry:data.workCountry});
      }
      tx.update(record,{status:data.approve?'approved':'rejected'});
      if(a.inviteId)tx.update(ref('invitations',a.inviteId),{status:data.approve?'accepted':'rejected'});
    });return;
  }
  if(action==='staffDesk')return staffDesk(data,uid);
  throw Error(t('Opération inconnue.'));
}
function catalog(p){
  return {model:p.brand+' '+p.model,imeis:[p.imei,p.imei2].filter(Boolean),currency:p.route?.endsWith('_DZ')?'DZD':'CAD',physicalCountry:physicalCountry(p),...(p.customerOrderId?{customerLocked:true}:{}),status:['stock','reserve'].includes(p.status)&&physicalCountry(p)!==(p.route?.endsWith('_DZ')?'DZ':'CA')?'transit':p.status};
}
async function staffDesk(data,uid){
  const current=getVersion(await sdk.getDocFromServer(meta()));
  const sales=group(current.dataset,'sales');
  if(data.action==='receipts' && current.revision===0)return {receipts:[]};
  if(data.action==='receipts')return {receipts:await rows(sales,sdk.where('sellerUid','==',uid))};
  const devices=await rows(group(current.dataset,'catalog'),sdk.where('imeis','array-contains',data.imei));
  const phone=devices[0];
  if(!phone)throw Error(t('Appareil indisponible.'));
  const physical=phone.physicalCountry||'unknown';
  const canSell=!phone.customerLocked&&canAccess(access,'sales')&&['CA','DZ'].includes(access.workCountry)&&physical===access.workCountry&&['stock','reserve'].includes(phone.status);
  if(data.action==='lookup')return {...phone,physicalCountry:physical,canSell};
  if(!canSell)throw Error(t("Pays ou statut incompatible / البلد أو الحالة غير متوافقين"));
  if(data.currency!==phone.currency || !(data.amount>0))throw Error(t('Vérifie le montant et la devise.'));
  const at=new Date().toISOString(),device=sdk.doc(group(current.dataset,'catalog'),phone.id);
  await change(current,current.dataset,tx=>{
    tx.update(device,{status:'sold'});
    tx.set(sdk.doc(sales,phone.id),{sellerUid:uid,model:phone.model,currency:phone.currency,amount:data.amount,at});
  },phone.id);
  return {sold:true};
}
export async function syncCatalogCountries(phones){
  if(access.role!=='admin')throw Error(t("Admin requis"));
  const ids=phones.map(p=>p.id);for(let i=0;i<ids.length;i+=150){const fresh=await listData(),expected=version,selected=new Set(ids.slice(i,i+150));const batch=fresh.phones.filter(p=>selected.has(p.id));if(batch.length)await change(expected,expected?.dataset,tx=>{for(const p of batch)tx.set(sdk.doc(group(expected.dataset,'catalog'),p.id),catalog(p));});}
}
export async function roster(){
  const snap=await sdk.getDocsFromServer(sdk.query(sdk.collection(db,'members'),sdk.where('shop','==',access.shop)));
  return snap.docs.map(d=>({...d.data(),uid:d.id}));
}
export const removeEmployee=uid=>sdk.deleteDoc(sdk.doc(db,'members',uid));
export async function invitations(){
  const source=sdk.collection(db,'invitations');
  const query=access.superAdmin ? source : sdk.query(source,sdk.where('shop','==',access.shop));
  return (await sdk.getDocsFromServer(query)).docs.map(d=>({...d.data(),id:d.id}));
}
export const cancelInvitation=id=>sdk.updateDoc(sdk.doc(db,'invitations',id),{status:'cancelled'});
const meta = () => sdk.doc(db,'stores',access.shop,'shop','inventory');
const group = (dataset, name) => sdk.collection(meta(),'datasets',dataset,name);
const getVersion = snap => snap.exists() ? snap.data() : {dataset:'initial', revision:0};
const same = (a,b) => a && a.dataset === b.dataset && a.revision === b.revision;
const conflict = () => Error(t('Stock modifié ailleurs. Actualisez la page avant de réessayer.'));
export async function listData() {
  for (let attempt=0; attempt<3; attempt++) {
    const current = getVersion(await sdk.getDocFromServer(meta()));
    const [phones,events,sales] = await Promise.all(['phones','events','sales'].map(name=>sdk.getDocsFromServer(group(current.dataset,name))));
    if (same(current,getVersion(await sdk.getDocFromServer(meta())))) {
      version=current;
      const sold=new Map(sales.docs.map(d=>[d.id,d.data()]));
      const inventory=phones.docs.map(d=>{
        const p=d.data(),sale=sold.get(d.id);
        return sale?{...p,status:'sold',salePrice:sale.amount,soldAt:sale.at,sellerUid:sale.sellerUid}:p;
      });
      const history=events.docs.map(d=>d.data());
      for(const p of inventory){
        const sale=sold.get(p.id);
        if(sale && !history.some(e=>e.id===p.id+'-'+sale.at))history.push({id:p.id+'-'+sale.at,phoneId:p.id,imei:p.imei,brand:p.brand,model:p.model,type:'vente',at:sale.at,summary:'Vendu '+sale.amount+' '+sale.currency});
      }
      return {phones:inventory,events:history};
    }
  }
  throw conflict();
}
async function change(expected, dataset, write,lastSale=null) {
  if (!expected) throw Error(t('Rechargez le stock avant la modification.'));
  await sdk.runTransaction(db, async tx=>{
    if (!same(expected,getVersion(await tx.get(meta())))) throw conflict();
    await write(tx);
    tx.set(meta(),{dataset,revision:expected.revision+1,...(lastSale?{lastSale}:{})});
  });
}
export async function commitChange(phone,event,remove=false) {
  const expected=version;
  await change(expected,expected?.dataset,async tx=>{
    const receipt=sdk.doc(group(expected.dataset,'sales'),phone.id);
    const sale=(await tx.get(receipt)).data();
    if(sale){
      const id=phone.id+'-'+sale.at;
      tx.set(sdk.doc(group(expected.dataset,'events'),id),{id,phoneId:phone.id,imei:phone.imei,brand:phone.brand,model:phone.model,type:'vente',at:sale.at,summary:'Vendu '+sale.amount+' '+sale.currency});
    }
    const record=sdk.doc(group(expected.dataset,'phones'),phone.id);
    if(remove) tx.delete(record); else tx.set(record,phone);
    const publicDoc=sdk.doc(group(expected.dataset,'catalog'),phone.id);
    if(remove)tx.delete(publicDoc);else tx.set(publicDoc,catalog(phone));
    if(remove || phone.status!=='sold')tx.delete(sdk.doc(group(expected.dataset,'sales'),phone.id));
    tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event);
  });
}
export async function restoreData(phones,events) {
  if(access?.role==='admin'&&!Object.hasOwn(access,'permissions')){
    try{if((await sdk.getDocFromServer(sdk.doc(db,'stores',access.shop,'customerLedger','lock'))).exists())throw Error('client-restore-locked');}
    catch(e){if(e.code!=='permission-denied')throw e;}
    if(phones.some(p=>p.customerOrderId))throw Error('client-restore-locked');
  }
  if(Array.isArray(access.permissions))throw Error(t("Restauration réservée à un administrateur complet."));
  const expected=version;
  if (!expected) throw Error(t('Rechargez le stock avant la restauration.'));
  const dataset=crypto.randomUUID();
  // Préparer la restauration à part puis basculer tout le magasin en une transaction.
  for (const [name,records] of [['phones',phones],['events',events]]) {
    let batch=sdk.writeBatch(db), bytes=0, count=0;
    for (const record of records) {
      const size=new Blob([JSON.stringify(record)]).size;
      if (count && (count>=150 || bytes+size>6000000)) {
        await batch.commit(); batch=sdk.writeBatch(db); count=0; bytes=0;
      }
      batch.set(sdk.doc(group(dataset,name),record.id),record);
      if(name==='phones'){
        batch.set(sdk.doc(group(dataset,'catalog'),record.id),catalog(record));
        if(record.status==='sold' && record.sellerUid)batch.set(sdk.doc(group(dataset,'sales'),record.id),{sellerUid:record.sellerUid,model:catalog(record).model,currency:catalog(record).currency,amount:record.salePrice,at:record.soldAt});
      }
      bytes+=size; count++;
    }
    if (count) await batch.commit();
  }
  await change(expected,dataset,()=>{});
}

export async function commitInvoiceChanges(changes) {
  if(!Array.isArray(changes)||!changes.length||changes.length>150)throw Error(t("Import invalide."));
  const expected=version;
  await change(expected,expected?.dataset,tx=>{
    for(const {phone,event} of changes){
      tx.set(sdk.doc(group(expected.dataset,'phones'),phone.id),phone);
      tx.set(sdk.doc(group(expected.dataset,'catalog'),phone.id),catalog(phone));
      tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event);
    }
  });
}

// Re-read the stock (including employee sales) and validate the exact preview
// before a single atomic write. Do not rewrite catalog, sales, or other fields.
export async function commitBulkPrices(request){
  if(access?.role!=='admin')throw Error('bulk-price-access');
  const actor={...access},fresh=await listData(),expected=version;
  if(access?.uid!==actor.uid||access?.shop!==actor.shop||access?.role!=='admin')throw Error('bulk-price-access');
  const plan=planBulkPrices(fresh.phones,request,actor);
  if(!plan.changes.length)return {count:0};
  const now=new Date().toISOString(),batchId=crypto.randomUUID(),reason=plan.reason||'Mise à jour groupée des prix';
  await change(expected,expected?.dataset,tx=>{
    for(const [i,{phone,before,after}] of plan.changes.entries()){
      const id=batchId+'-'+i;
      tx.update(sdk.doc(group(expected.dataset,'phones'),phone.id),{[plan.field]:after,updatedAt:now});
      tx.set(sdk.doc(group(expected.dataset,'events'),id),{
        id,phoneId:phone.id,imei:phone.imei,brand:phone.brand,model:phone.model,type:'modification',at:now,
        summary:(plan.field==='purchasePrice'?'Prix d’achat':'Prix de vente prévu')+' : '+before+' → '+after+' '+plan.currency,
        correctionReason:reason,correctionFields:{[plan.field]:{before,after}},bulkPriceBatchId:batchId,priceCurrency:plan.currency,actorUid:actor.uid,actorEmail:actor.email||''
      });
    }
  });
  return {count:plan.changes.length,batchId};
}

export async function commitCashEvent(event){
  if(!canAccess(access,'cash')||!['CA','DZ'].includes(event.cashCountry)||event.cashCountry!==access.workCountry||!['in','out'].includes(event.cashDirection)||!Number.isFinite(event.cashAmount)||event.cashAmount<=0||!event.id)throw Error(t("Mouvement de caisse invalide"));
  const expected=version;await change(expected,expected?.dataset,async tx=>{const day=cashDay(event.at,event.cashCountry);const close=sdk.doc(group(expected.dataset,'events'),'cash-close-'+event.cashCountry+'-'+day);if((await tx.get(close)).exists())throw Error(t("Cette journée de caisse est déjà clôturée."));tx.set(sdk.doc(group(expected.dataset,'events'),event.id),{...event,cashDay:day,actorUid:access.uid});});
}

export async function commitSupplier(event){
  if(!canAccess(access,'suppliers')||event.type!=='supplier'||!event.supplierId||!event.supplierName?.trim())throw Error(t("Fournisseur invalide ou accès refusé."));
  const expected=version;await change(expected,expected?.dataset,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),{...event,actorUid:access.uid}));
}
export async function commitCashClose(country,counted,note){
  if(!canAccess(access,'closing')||country!==access.workCountry||!['CA','DZ'].includes(country)||!Number.isFinite(counted)||counted<0)throw Error(t("Clôture invalide ou accès refusé."));
  const fresh=await listData(),expected=version,at=new Date().toISOString(),day=cashDay(at,country),id='cash-close-'+country+'-'+day;
  const figures=cashFigures(fresh.events,country,day);
  const event={id,type:'cash_close',at,cashCountry:country,cashDay:day,...figures,counted:Math.round(counted*100)/100,difference:Math.round((counted-figures.expected)*100)/100,summary:note||'Clôture de caisse',actorUid:access.uid,actorEmail:access.email||'',brand:'',model:'',imei:''};
  if(Math.abs(event.difference)>=0.01&&!note.trim())throw Error(t("Un commentaire est obligatoire en cas d’écart."));
  await change(expected,expected?.dataset,async tx=>{const doc=sdk.doc(group(expected.dataset,'events'),id);if((await tx.get(doc)).exists())throw Error(t("Caisse déjà clôturée pour cette journée."));tx.set(doc,event);});
  return event;
}

export async function reverseCashEvent(id,note){
  if(!canAccess(access,'cash')||!['CA','DZ'].includes(access.workCountry)||!String(note||'').trim())throw Error('invalid-cash-reversal');
  const data=await listData(),expected=version,original=data.events.find(e=>e.id===id);
  const event=cashReversal(original,access.workCountry,new Date().toISOString(),note,access.uid,access.email||'');
  await change(expected,expected?.dataset,async tx=>{
    const source=sdk.doc(group(expected.dataset,'events'),id),dest=sdk.doc(group(expected.dataset,'events'),event.id),close=sdk.doc(group(expected.dataset,'events'),'cash-close-'+event.cashCountry+'-'+event.cashDay);
    const [existing,reversal,closed]=await Promise.all([tx.get(source),tx.get(dest),tx.get(close)]);
    if(!existing.exists()||reversal.exists())throw Error('already-reversed');
    if(closed.exists())throw Error('closed-cash-day');
    tx.set(dest,event);
  });
  return event;
}

export async function providerCheck(data){
  if(access?.role!=='admin'||Object.hasOwn(access,'permissions'))throw Error('Admin requis');
  await connect();
  const fs=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js');
  const fn=fs.httpsCallable(fs.getFunctions(undefined,'us-central1'),'imeiProviderCheck',{timeout:105000});
  return (await fn(data)).data;
}
export async function commitDeviceCheck(data){
  if(access?.role!=='admin'||!isValidImei(data.imei))throw Error('IMEI invalide ou accès refusé');
  const keys=['blacklist','icloud','sim','mdm','identity','physical'];
  if(!keys.every(k=>['ok','issue','unknown','na'].includes(data.checkValues?.[k])))throw Error('Rapport invalide');
  const fresh=await listData(),expected=version,phone=fresh.phones.find(p=>p.imei===data.imei||p.imei2===data.imei),values=keys.map(k=>data.checkValues[k]),note=String(data.checkNote||'').slice(0,2000);
  if(values.includes('issue')&&!note.trim())throw Error('Observation obligatoire');
  const event={id:crypto.randomUUID(),type:'device_check',phoneId:phone?.id||'',imei:data.imei,brand:phone?.brand||'',model:phone?.model||'',at:new Date().toISOString(),summary:'Vérification IMEI / التحقق من IMEI',checkValues:Object.fromEntries(keys.map(k=>[k,data.checkValues[k]])),checkOutcome:values.includes('issue')?'issue':values.every(v=>v==='ok'||v==='na')&&values.includes('ok')?'complete':'unknown',checkNote:note,checkSource:data.providerReport&&data.providerReportSource==='provider'?'provider':'manual',providerReport:String(data.providerReport||'').slice(0,16000),actorUid:access.uid,actorEmail:access.email||''};
  await change(expected,expected.dataset,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event));
}

export async function createPurchaseChecklist(data){
  if(access?.role!=='admin'||access.workCountry!=='CA')throw Error('access');
  const expectedPhones=expectedPurchaseRows(data.rows),reference=String(data.reference||'').trim().slice(0,160),supplier=String(data.supplier||'').trim().slice(0,160);
  if(!reference)throw Error('reference');
  await listData();const expected=version;
  const event={id:crypto.randomUUID(),type:'purchase_checklist',at:new Date().toISOString(),summary:reference,reference,supplier,expectedPhones,actorUid:access.uid,actorEmail:access.email||'',brand:'',model:'',imei:''};
  await change(expected,expected.dataset,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event));
  return event.id;
}
export async function recordPurchaseCheck(data,snapshot=null){
  if(access?.role!=='admin'||access.workCountry!=='CA')throw Error('access');
  const fresh=snapshot||await listData(),expected=version,batch=fresh.events.find(e=>e.type==='purchase_checklist'&&e.id===data.batchId);
  if(!batch)throw Error('missing-batch');
  const scanned=[...new Set((data.imeis||[]).map(normalizeImei).filter(isValidImei))].slice(0,2);
  if(!scanned.length)throw Error('invalid-imei');
  const result=purchaseCheckResult(batch,fresh.events,scanned),note=String(data.note||'').trim().slice(0,500);
  if(result.status==='duplicate')throw Error('duplicate');
  if(!['ok','issue'].includes(data.outcome)||data.outcome==='ok'&&result.status!=='matched'||data.outcome==='issue'&&!note)throw Error('invalid-outcome');
  const p=result.phone,event={id:crypto.randomUUID(),type:'purchase_check',at:new Date().toISOString(),purchaseBatchId:batch.id,expectedImei:p?.imei||'',scannedImeis:scanned,imei:scanned[0],brand:p?.brand||'',model:p?.model||'',checkOutcome:data.outcome,checkMode:data.checkMode==='imei_only'?'imei_only':'detailed',matchStatus:result.status,summary:(data.outcome==='ok'?'Achat conforme / شراء مطابق':'Anomalie achat / مشكلة شراء')+(note?' · '+note:''),checkNote:note,actorUid:access.uid,actorEmail:access.email||''};
  if(snapshot)await rapidWrite(expected,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event));else await change(expected,expected.dataset,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event));
  return event;
}
export async function recordDeliveryMismatch(lotId,imeis,snapshot=null){
  if(access?.role!=='admin'||access.workCountry!=='DZ')throw Error('access');
  const fresh=snapshot||await listData(),expected=version,ids=[...new Set(imeis.map(normalizeImei).filter(isValidImei))].slice(0,2);
  if(!ids.length||!fresh.phones.some(p=>p.shipmentId===lotId)&&!fresh.events.some(e=>e.shipmentId===lotId&&e.shipmentPhase==='sent'))throw Error('invalid-lot');
  const result=resolveReceipt(fresh.phones,lotId,ids);if(!result.error||result.error==='received')return;
  const event={id:crypto.randomUUID(),type:'delivery_check',at:new Date().toISOString(),shipmentId:lotId,imei:ids[0],scannedImeis:ids,checkOutcome:'issue',matchStatus:result.error,summary:'IMEI non conforme à la livraison / IMEI غير مطابق عند التسليم · '+result.error,brand:'',model:'',actorUid:access.uid,actorEmail:access.email||''};
  if(snapshot)await rapidWrite(expected,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event));else await change(expected,expected.dataset,tx=>tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event));
  return event;
}

async function rapidWrite(expected,write){
  if(!expected)throw conflict();
  await change(expected,expected.dataset,write);
  // Advance only our own snapshot; a concurrent refresh must not be overwritten.
  if(same(version,expected))version={dataset:expected.dataset,revision:expected.revision+1};
}
export async function commitRapidReceipt(phone,event){
  if(access?.role!=='admin'||access.workCountry!=='DZ'||phone.status!=='stock'||phone.physicalCountry!=='DZ'||event.shipmentPhase!=='received')throw Error('access');
  const expected=version;
  await rapidWrite(expected,async tx=>{
    const record=sdk.doc(group(expected.dataset,'phones'),phone.id),sale=sdk.doc(group(expected.dataset,'sales'),phone.id);
    const [p,sold]=await Promise.all([tx.get(record),tx.get(sale)]),old=p.data();
    if(sold.exists()||!old||old.status!=='transit'||old.shipmentId!==phone.shipmentId||old.receiptIssue||old.updatedAt!==phone.receiptPreviousUpdatedAt||![old.imei,old.imei2].includes(event.receiptScannedImei))throw conflict();
    const {receiptPreviousUpdatedAt,...saved}=phone;
    tx.set(record,saved);tx.set(sdk.doc(group(expected.dataset,'catalog'),phone.id),catalog(saved));tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event);
  });
}

export async function commitManualReceipt(request){
  if(access?.role!=='admin'||access.workCountry!=='DZ')throw Error('receipt-manual-access');
  const actor={...access},fresh=await listData(),expected=version,now=new Date().toISOString(),eventId=crypto.randomUUID();
  if(access?.uid!==actor.uid||access?.shop!==actor.shop||access?.role!=='admin'||access.workCountry!=='DZ')throw Error('receipt-manual-access');
  const selected=fresh.phones.find(p=>p.id===request?.snapshot?.id);
  planManualReceipt(selected,request,actor,now,eventId);
  let result;
  await rapidWrite(expected,async tx=>{
    const record=sdk.doc(group(expected.dataset,'phones'),selected.id),sale=sdk.doc(group(expected.dataset,'sales'),selected.id);
    const [doc,sold]=await Promise.all([tx.get(record),tx.get(sale)]);
    if(sold.exists())throw Error('receipt-manual-changed');
    result=planManualReceipt(doc.data(),request,actor,now,eventId);
    tx.set(record,result.phone);tx.set(sdk.doc(group(expected.dataset,'catalog'),selected.id),catalog(result.phone));
    tx.set(sdk.doc(group(expected.dataset,'events'),result.event.id),result.event);
  });
  return result;
}

export async function confirmLocalScanBatch(data){
  if(access?.role!=='admin'||!data.batchId||!['purchase-check','shipment-receipt'].includes(data.origin)||access.workCountry!==(data.origin==='purchase-check'?'CA':'DZ'))throw Error('access');
  const fresh=await listData(),expected=version;
  const existing=fresh.events.find(e=>e.id===data.batchId&&e.type==='scan_batch'&&e.actorUid===access.uid&&e.scopeId===data.scopeId&&e.origin===data.origin);
  if(existing)return {alreadySaved:true};
  const result=planLocalScanBatch(data.origin,data.scopeId,data.jobs,fresh,access,new Date().toISOString(),data.batchId);
  await rapidWrite(expected,tx=>{
    for(const {phone,event} of result.changes){tx.set(sdk.doc(group(expected.dataset,'phones'),phone.id),phone);tx.set(sdk.doc(group(expected.dataset,'catalog'),phone.id),catalog(phone));tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event);}
    for(const event of [...result.events,result.marker])tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event);
  });
  return {alreadySaved:false};
}


// Independent financial ledger: restoring a stock backup cannot erase it.
// Only full administrators of the current shop can access this collection.
const partnerCollection=()=>sdk.collection(db,'stores',access.shop,'partnershipFinance');
function requirePartnerAdmin(){
  if(access?.role!=='admin'||Object.hasOwn(access,'permissions')||!access.shop)throw Error('partner-access');
}
export async function loadPartnerships(){
  requirePartnerAdmin();
  const actor=access.uid,shop=access.shop;
  const inventory=await listData(),expected=version;
  const records=await rows(partnerCollection());
  if(actor!==access.uid||shop!==access.shop)throw Error('partner-access');
  if(!same(expected,getVersion(await sdk.getDocFromServer(meta()))))throw conflict();
  return {records,phones:inventory.phones,expected};
}
export async function savePartnership(action,data){
  requirePartnerAdmin();
  const actor=access.uid,shop=access.shop;
  const {records,phones,expected}=await loadPartnerships();
  if(actor!==access.uid||shop!==access.shop)throw Error('partner-access');
  const collection=partnerCollection();
  const current=partnerData(records);
  const record=(id)=>sdk.doc(collection,id);
  const newId=()=>sdk.doc(collection).id;
  const stamp={at:new Date().toISOString(),actorUid:actor,actorEmail:access.email||''};
  if(action==='create'){
    const clean=validatePartner(data);
    if(current.partners.some(p=>p.name.toLocaleLowerCase()===clean.name.toLocaleLowerCase()&&p.storeName.toLocaleLowerCase()===clean.storeName.toLocaleLowerCase()))throw Error('partner-duplicate');
    const id=newId();
    await change(expected,expected.dataset,tx=>tx.set(record(id),{type:'partner',...clean,...stamp}));
    return id;
  }
  if(action==='assign'){
    const plan=assignmentPlan(phones,records,data.partnerId,data.ids);
    if(!plan.length)return;
    if(!data.before||plan.some(p=>data.before[p.phoneId]!==p.previous))throw conflict();
    await change(expected,expected.dataset,async tx=>{
      const refs=plan.map(p=>record('assignment-'+p.phoneId));
      const snapshots=await Promise.all(refs.map(r=>tx.get(r)));
      if(snapshots.some((s,i)=>(s.data()?.partnerId||'')!==plan[i].previous))throw conflict();
      for(const [i,p] of plan.entries())tx.set(refs[i],{type:'assignment',phoneId:p.phoneId,partnerId:p.partnerId,previous:p.previous,...stamp});
      tx.set(record(newId()),{type:'assignmentAudit',partnerId:data.partnerId,changes:plan,...stamp});
    });
    return;
  }
  const partner=current.partners.find(p=>p.id===data.partnerId);
  if(!partner)throw Error('partner-invalid');
  if(action==='link'){
    const email=data.email===''?'':normalizePartnerEmail(data.email);
    const previous=partner.partnerEmail||'';
    if(email===previous)return;
    // Compare the original email selected in the UI to prevent overwriting a concurrent invitation.
    if((data.before||'')!==previous)throw conflict();
    const key=partnerLinkId(shop,partner.id);
    const link=e=>sdk.doc(db,'partnerAccounts',e,'links',key);
    const viewer=e=>sdk.doc(db,'stores',shop,'partnerViewers',e);
    await change(expected,expected.dataset,async tx=>{
      const latest=(await tx.get(record(partner.id))).data();
      if(latest?.type!=='partner'||(latest.partnerEmail||'')!==previous)throw conflict();
      const oldView=previous?(await tx.get(viewer(previous))).data():null;
      const newView=email?(await tx.get(viewer(email))).data():null;
      if(previous){
        const ids=partnerViewerIds(oldView?.partnerIds,partner.id,false);
        tx.delete(link(previous));
        if(ids.length)tx.set(viewer(previous),{partnerIds:ids});else tx.delete(viewer(previous));
      }
      if(email){
        const ids=partnerViewerIds(newView?.partnerIds,partner.id,true);
        tx.set(viewer(email),{partnerIds:ids});
        tx.set(link(email),{shop,partnerId:partner.id});
      }
      tx.update(record(partner.id),{partnerEmail:email,linkedAt:stamp.at,linkedBy:actor});
    });
    return;
  }
  if(action==='entry'){
    const clean=validateEntry(data,partner);
    const id=newId();
    await change(expected,expected.dataset,tx=>tx.set(record(id),{type:'entry',partnerId:partner.id,...clean,...stamp}));
    return id;
  }
  if(action==='reverse'){
    const entry=current.entries.find(e=>e.id===data.entryId&&e.partnerId===partner.id);
    if(!entry||current.reversed.has(entry.id)||typeof data.note!=='string'||!data.note.trim()||data.note.trim().length>120)throw Error('entry-invalid');
    const rev=record('rev-'+entry.id);
    await change(expected,expected.dataset,async tx=>{
      if((await tx.get(rev)).exists())throw conflict();
      tx.set(rev,{type:'reversal',entryId:entry.id,partnerId:partner.id,note:data.note.trim(),...stamp});
    });
    return;
  }
  throw Error('partner-invalid');
}

// Super-administrator report: read-only, across existing Firebase stores.
// It reads only the finance register and active inventory/sales needed for totals.
export async function loadGlobalPartnerships(){
  if(!access?.superAdmin)throw Error('partner-access');
  const stores=await rows(sdk.collection(db,'stores'));
  const out=[];
  for(const shop of stores){
    try{
      const inventory=sdk.doc(db,'stores',shop.id,'shop','inventory');
      const first=getVersion(await sdk.getDocFromServer(inventory));
      const records=await rows(sdk.collection(db,'stores',shop.id,'partnershipFinance'));
      let phones=[];
      if(records.some(r=>r.type==='partner')){
        const read=name=>rows(sdk.collection(inventory,'datasets',first.dataset,name));
        const [stock,sales]=await Promise.all([read('phones'),read('sales')]);
        const receipts=new Map(sales.map(s=>[s.id,s]));
        phones=stock.map(p=>{const sale=receipts.get(p.id);return sale?{...p,status:'sold',salePrice:sale.amount,soldAt:sale.at}:p;});
      }
      if(!same(first,getVersion(await sdk.getDocFromServer(inventory))))throw conflict();
      out.push({id:shop.id,name:shop.name||shop.id,records,phones});
    }catch(e){out.push({id:shop.id,name:shop.name||shop.id,error:e.code||e.message});}
  }
  return out;
}


// Read-only portal: identity and permissions are enforced by Firestore, not by UI filters.
export async function listPartnerLinks(){
  if(!access?.googleVerified||!access.email)return [];
  let email;
  try{email=normalizePartnerEmail(access.email);}catch{return [];}
  const actor=access.uid;
  let links;
  try{links=await rows(sdk.collection(db,'partnerAccounts',email,'links'));}
  catch(error){
    // Backward compatibility while the new Firestore rules are awaiting deployment.
    if(error.code==='permission-denied')return [];
    throw error;
  }
  if(actor!==access.uid)throw Error('partner-access');
  return links.filter(l=>{
    try{return partnerLinkId(l.shop,l.partnerId)===l.id;}catch{return false;}
  });
}
export async function loadPartnerAccount(link){
  if(!access?.googleVerified||!access.email)throw Error('partner-access');
  const email=normalizePartnerEmail(access.email),actor=access.uid;
  const {shop,partnerId}=link,key=partnerLinkId(shop,partnerId);
  const permission=sdk.doc(db,'partnerAccounts',email,'links',key);
  const config=sdk.doc(db,'stores',shop,'partnershipFinance',partnerId);
  const inventory=sdk.doc(db,'stores',shop,'shop','inventory');
  const finance=sdk.collection(db,'stores',shop,'partnershipFinance');
  for(let attempt=0;attempt<3;attempt++){
    const allowed=await value(permission);
    if(!allowed||allowed.shop!==shop||allowed.partnerId!==partnerId)throw Error('partner-access');
    const [partner,firstSnap,shopInfo]=await Promise.all([value(config),sdk.getDocFromServer(inventory),value(sdk.doc(db,'stores',shop))]);
    if(partner?.type!=='partner'||partner.partnerEmail!==email)throw Error('partner-access');
    const first=getVersion(firstSnap);
    // Separate equality queries limit every requested record to this partnership;
    // matching authorization is independently enforced on the server.
    const types=['entry','reversal','assignment'];
    const records=[{...partner,id:partnerId},...(await Promise.all(types.map(type=>rows(finance,sdk.where('type','==',type),sdk.where('partnerId','==',partnerId))))).flat()];
    const ids=[...partnerData(records).assignments].filter(([,pid])=>pid===partnerId).map(([id])=>id);
    const phones=[];
    // No broad stock query: each assigned phone and sale are individually authorized.
    for(let pos=0;pos<ids.length;pos+=20){
      const subset=await Promise.all(ids.slice(pos,pos+20).map(async id=>{
        const get=name=>value(sdk.doc(inventory,'datasets',first.dataset,name,id));
        const [p,sale]=await Promise.all([get('phones'),get('sales')]);
        if(!p)return null;
        return sale?{...p,id,status:'sold',salePrice:sale.amount,soldAt:sale.at}: {...p,id};
      }));
      phones.push(...subset.filter(Boolean));
    }
    const [lastSnap,finalConfig,finalLink]=await Promise.all([sdk.getDocFromServer(inventory),value(config),value(permission)]);
    if(actor!==access.uid||!finalLink||finalConfig?.partnerEmail!==email)throw Error('partner-access');
    if(same(first,getVersion(lastSnap)))return {shop,storeName:shopInfo?.name||shop,partnerId,records,phones};
  }
  throw conflict();
}


// Read-only assignment names in stock, scoped to the full manager's shop.
export async function loadStockPartners(){
  if(access?.role!=='admin'||Object.hasOwn(access,'permissions'))return [];
  const uid=access.uid,shop=access.shop,docs=await rows(partnerCollection());
  if(uid!==access.uid||shop!==access.shop)throw Error('partner-access');
  return docs.filter(r=>r.type==='partner'||r.type==='assignment');
}
const clientCollection=()=>sdk.collection(db,'stores',access.shop,'customerLedger');
export async function loadCustomerRecords(){
  requirePartnerAdmin();
  const uid=access.uid,shop=access.shop,result=await rows(clientCollection());
  if(uid!==access.uid||shop!==access.shop)throw Error('partner-access');
  return result;
}
export async function commitCustomerAction(action,data){
  requirePartnerAdmin();
  const actor=access.uid,shop=access.shop,collection=clientCollection(),ref=id=>sdk.doc(collection,id);
  const stamp={at:new Date().toISOString(),actorUid:actor};
  const request=String(data.requestId||crypto.randomUUID());if(!/^[a-zA-Z0-9-]{16,80}$/.test(request))throw Error('client-selection');
  const op=ref('op-'+request);
  const existing=await value(op);if(existing)return {id:existing.resultId||'',alreadySaved:true};
  const {phones}=await listData(),expected=version;
  const records=await loadCustomerRecords(),{clients,orders}=clientRecords(records);
  if(actor!==access.uid||shop!==access.shop)throw Error('partner-access');
  const clientId=data.customerId,client=clients.find(c=>c.id===clientId);
  if(action==='create'){
    const clean=customerProfile(data),id=sdk.doc(collection).id;
    await change(expected,expected.dataset,async tx=>{
      if((await tx.get(op)).exists())throw conflict();
      tx.set(ref(id),{type:'customer',...clean,...stamp});
      tx.set(op,{type:'operation',resultId:id,...stamp});
    });return {id};
  }
  if(!client)throw Error('client-name');
  const method=['cash','card','transfer','other'].includes(data.method)?data.method:'other';
  const next=[],payments=[];
  const phoneFor=id=>phones.find(p=>p.id===id);
  const oldFor=id=>orders.find(o=>o.phoneId===id);
  const requireReady=p=>p&&['CA','DZ'].includes(physicalCountry(p))&&physicalCountry(p)===(currencyOf(p)==='DZD'?'DZ':'CA')&&physicalCountry(p)===access.workCountry&&!p.remittanceId&&!p.remittanceBatchId;
  const addPayment=(o,amount)=>{
    if(!amount)return;
    const id='pay-'+request+'-'+o.phoneId;
    payments.push({id,type:'payment',orderId:o.orderId,phoneId:o.phoneId,customerId:o.customerId,currency:o.currency,cents:amount,method,reason:String(data.reason||'').trim().slice(0,120),batchId:request,...stamp});
    o.lastPaymentId=id;
  };
  if(action==='orders'){
    const items=data.items;
    if(!Array.isArray(items)||!items.length||items.length>CLIENT_BATCH_LIMIT||new Set(items.map(i=>i.id)).size!==items.length||!['reserve','deliver','existing'].includes(data.mode))throw Error('client-selection');
    for(const item of items){
      const p=phoneFor(item.id),old=oldFor(item.id);
      if(!requireReady(p)||p.customerOrderId||old&&old.status!=='cancelled'||item.status!==p.status||!(data.mode==='existing'?p.status==='sold'&&p.soldAt===item.soldAt:['stock','reserve'].includes(p.status)))throw Error('client-phone');
      const total=cents(data.mode==='existing'?p.salePrice:item.price);
      const order={type:'order',orderId:crypto.randomUUID(),phoneId:p.id,customerId:clientId,currency:currencyOf(p),status:data.mode==='reserve'?'reserved':'delivered',totalCents:total,paidCents:0,dueDate:validDueDate(data.dueDate),lastPaymentId:'',...stamp,updatedAt:stamp.at};
      next.push({p,old,order});
    }
    if(new Set(next.map(x=>x.order.currency)).size!==1)throw Error('client-currency');
    const amount=cents(data.amount??0,{zero:true});
    if(amount)for(const p of allocateInstallment(next.map(x=>x.order),amount)){const o=p.order;o.paidCents=p.cents;addPayment(o,p.cents);}
  }else{
    const ids=data.ids;
    if(!Array.isArray(ids)||!ids.length||ids.length>CLIENT_BATCH_LIMIT||new Set(ids).size!==ids.length)throw Error('client-selection');
    for(const id of ids){
      const p=phoneFor(id),old=oldFor(id);
      if(!p||!validOrder(old)||old.status==='cancelled'||old.customerId!==clientId||p.customerOrderId!==old.orderId||p.customerPaidCents!==old.paidCents||p.customerTotalCents!==old.totalCents)throw Error('client-phone');
      next.push({p,old,order:{...old,updatedAt:stamp.at,actorUid:actor}});delete next.at(-1).order.id;
    }
    if(next.some(x=>x.p.remittanceId||x.p.remittanceBatchId)&&['refund','cancel'].includes(action))throw Error('client-transfer');
    if(action==='pay'||action==='refund'){
      if(action==='refund'&&!String(data.reason||'').trim())throw Error('client-reason');
      const plan=allocateInstallment(next.map(x=>x.order),cents(data.amount),{refund:action==='refund'});
      const applied=new Map(plan.map(x=>[x.order.phoneId,x.cents]));
      for(let i=next.length-1;i>=0;i--){const x=next[i],amount=applied.get(x.order.phoneId);if(!amount){next.splice(i,1);continue;}x.order.paidCents+=amount;addPayment(x.order,amount);}
    }else if(action==='deliver'){
      if(next.some(x=>x.order.status!=='reserved'||!requireReady(x.p)))throw Error('client-phone');
      for(const x of next)x.order.status='delivered';
    }else if(action==='cancel'){
      if(next.some(x=>x.order.paidCents!==0||x.p.remittanceId||x.p.remittanceBatchId))throw Error('client-refund-first');
      for(const x of next)x.order.status='cancelled';
    }else if(action==='due'){
      for(const x of next)x.order.dueDate=validDueDate(data.dueDate);
    }else throw Error('client-selection');
  }
  // Each order and payment has a private identity; only numeric order totals
  // are projected onto the shared phone. All writes commit together.
  await change(expected,expected.dataset,async tx=>{
    const lock=ref('lock'),[opSnap,lockSnap,clientSnap,...orderSnaps]=await Promise.all([tx.get(op),tx.get(lock),tx.get(ref(clientId)),...next.map(x=>tx.get(ref('order-'+x.p.id)))]);
    if(opSnap.exists()||clientSnap.data()?.type!=='customer')throw conflict();
    for(let i=0;i<next.length;i++){
      const old=orderSnaps[i].data(),before=next[i].old;
      if((old?.orderId||'')!==(before?.orderId||'')||(old?.paidCents||0)!==(before?.paidCents||0)||(old?.status||'')!==(before?.status||''))throw conflict();
    }
    if(!lockSnap.exists())tx.set(lock,{type:'lock',...stamp});
    for(const {p,order} of next){
      const current=clientPhoneFields(order,p,stamp.at);
      tx.set(ref('order-'+p.id),order);
      tx.set(sdk.doc(group(expected.dataset,'phones'),p.id),current);
      tx.set(sdk.doc(group(expected.dataset,'catalog'),p.id),catalog(current));
      if(order.status==='cancelled')tx.delete(sdk.doc(group(expected.dataset,'sales'),p.id));
      const eventId='customer-'+request+'-'+p.id;
      tx.set(sdk.doc(group(expected.dataset,'events'),eventId),{id:eventId,phoneId:p.id,type:order.status==='cancelled'?'retour':p.status!=='sold'&&order.status==='delivered'?'vente':action==='orders'&&order.status==='reserved'?'reservation':'customer_activity',at:stamp.at,brand:p.brand,model:p.model,imei:p.imei,summary:'Client : '+action,actorUid:actor});
    }
    for(const {id,...payment} of payments)tx.set(ref(id),payment);
    tx.set(op,{type:'operation',resultId:clientId,...stamp});
  });
  return {id:clientId};
}
