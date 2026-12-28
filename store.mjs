import {isDocumentId,normalizeEmail,validCountry,memberInvitationUrl,invitationState,invitationMatchesApplication,invitationRecipient,createPartnerCode,validPartnerCode,normalizePartnerCode} from './accounts.mjs?v=80';
import { CLIENT_BATCH_LIMIT,cents,customerProfile,validDueDate,validOrder,clientRecords,allocateInstallment,clientPhoneFields,currencyOf,fullyCollected,globalPaymentPlan,groupStepId,groupProgress,buildSchedule,orderBalance } from './customers.mjs?v=80';
import { validatePartner, validateEntry, partnerData, assignmentPlan, normalizePartnerEmail, partnerLinkId, partnerViewerIds } from './partnerships.mjs?v=80';
import { t, language } from './language.mjs';
import { physicalCountry, canAccess, cashDay, cashFigures, cashReversal, isValidImei, normalizeImei, expectedPurchaseRows, purchaseCheckResult, resolveReceipt, planLocalScanBatch, planBulkPrices, planManualReceipt } from './core.mjs?v=80';
import { firebaseConfig } from './config.mjs';
import { isQuotaError } from './sync.mjs?v=84';
import {accessScope,ownsAdminScope,createRevisionCache,trackWrites} from './revision-cache.mjs?v=84';

export const shared = true;
export let access;

let invitation = new URLSearchParams(location.hash.slice(1)).get('invitation');
export let invited = Boolean(invitation);
export function dismissInvitation(){invitation=null;invited=false;history.replaceState(null,'',location.pathname+location.search);}
let sdk, authSdk, db, auth, version;
const revisionCache=createRevisionCache();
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
  const provider=new authSdk.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
  return authorize(() => authSdk.signInWithPopup(auth,provider),{forceToken:true});
}
async function authorize(signIn,{forceToken=false}={}) {
  try {
    revisionCache.clear();version=undefined;
    await signIn();
    if(invitation) {
      await callShop('acceptInvite',{id:invitation});
      dismissInvitation();
    }
    const uid=auth.currentUser.uid;
    const [superDoc,memberDoc]=await Promise.all(['superAdmins','members'].map(collection=>sdk.getDocFromServer(sdk.doc(db,collection,uid))));
    access=memberDoc.data() || {};
    access.superAdmin=superDoc.data()?.active===true;
    const user=auth.currentUser;
    access.email=user.email;
    let token=await authSdk.getIdTokenResult(user,forceToken);
    // Recheck a restored session if its verification claim may be stale.
    if(!forceToken&&['google.com','password'].includes(token.signInProvider)&&token.claims.email_verified!==true){
      token=await authSdk.getIdTokenResult(user,true);
    }
    setPartnerIdentity(user,token);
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
function setPartnerIdentity(user,token){
  access.email=user.email;
  access.signInProvider=token.signInProvider;
  access.emailVerified=token.claims.email_verified===true;
  access.googleVerified=token.signInProvider==='google.com'&&token.claims.email_verified===true;
  access.partnerVerified=access.emailVerified&&['google.com','password'].includes(token.signInProvider)&&!!user.email;
}
function currentPartnerUser(){
  const user=auth?.currentUser;
  if(!user||!access?.uid||user.uid!==access.uid||!user.email)throw Error('partner-access');
  return user;
}
export async function refreshPartnerIdentity(){
  const user=currentPartnerUser();
  await authSdk.reload(user);
  const token=await authSdk.getIdTokenResult(user,true);
  if(currentPartnerUser().uid!==user.uid)throw Error('partner-access');
  setPartnerIdentity(user,token);
  return access.partnerVerified;
}
export async function sendPartnerVerification(){
  // The address comes only from the current Firebase account, never the form.
  if(await refreshPartnerIdentity())return {alreadyVerified:true};
  const user=currentPartnerUser();
  if(!['google.com','password'].includes(access.signInProvider))throw Error('partner-email-required');
  auth.languageCode=language==='ar'?'ar':'fr';
  await authSdk.sendEmailVerification(user);
  return {alreadyVerified:false};
}
export async function resumeSession(){
  await connect();
  if(!auth.currentUser)return false;
  await authorize(async()=>{});
  return true;
}
export function watchAccess(){
  const uid=access.uid;
  const refresh=()=>{revisionCache.clear();version=undefined;location.reload();};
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
  if(access.partnerVerified&&access.email){
    try{
      const email=normalizePartnerEmail(access.email);
      let before=null;
      sdk.onSnapshot(sdk.collection(db,'partnerAccounts',email,'links'),snap=>{
        if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
        const current=snap.docs.map(d=>d.id).sort().join('|');
        if(before!==null&&before!==current&&!partnerAcceptanceInFlight)refresh();
        before=current;
      },()=>{/* Older rules deny the optional index; existing role access still works. */});
    }catch{}
  }
}
export async function logout() { revisionCache.clear();version=undefined;await authSdk.signOut(auth); }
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
    if(!access?.superAdmin)throw Error(t('Accès refusé.'));
    const name=String(data.name||'').trim();if(!name||name.length>120)throw Error('Nom du magasin invalide.');
    const shop=autoId('stores');
    await sdk.runTransaction(db,async tx=>{
      if((await tx.get(own)).exists())throw Error('Ce compte est déjà rattaché à un magasin.');
      tx.set(ref('stores',shop),{name});
      tx.set(own,{shop,role:'admin',email,workCountry:data.workCountry});
    });
    return;
  }
  if(action==='myApplication')return {application:await value(app)};
  if(action==='inviteMember'){
    const role=data.role,existing=role==='admin'&&data.scope==='existing';
    const full=access?.role==='admin'&&!Object.hasOwn(access,'permissions');
    if(!['admin','employee'].includes(role)||(role==='employee'||existing?!full:!access?.superAdmin))throw Error(t('Accès refusé.'));
    let recipient;try{recipient=normalizeEmail(data.email);}catch{throw Error(t('Vérifie ton adresse courriel.'));}
    if(recipient===String(email||'').toLowerCase())throw Error('Tu ne peux pas t’inviter toi-même.');
    const current=role==='employee'||existing;
    const name=current?access.name:String(data.name||'').trim();
    if(!name||name.length>120||current&&!isDocumentId(access.shop))throw Error(t('Vérifie le magasin.'));
    // Prevent sending a second invite to an active member of this shop.
    if(current&&(await roster()).some(m=>String(m.email||'').toLowerCase()===recipient))throw Error('Ce compte fait déjà partie de ce magasin.');
    const invitationsForAccount=(await invitations()).filter(i=>i.email===recipient&&i.role===role&&(i.scope||'new')===(existing?'existing':'new')&&(current?i.shop===access.shop:i.name===name));
    if(invitationsForAccount.some(i=>i.status==='submitted'))throw Error('Ce compte a déjà une inscription à valider.');
    const previous=invitationsForAccount.find(i=>invitationState(i)==='pending'&&i.workCountry===data.workCountry);
    if(previous)return {url:memberInvitationUrl(previous.id,location.href),existing:true};
    if(invitationsForAccount.some(i=>invitationState(i)==='pending'))throw Error('Annule l’invitation précédente avant de modifier le pays.');
    const id=autoId('invitations'),shop=current?access.shop:autoId('stores');
    await sdk.setDoc(ref('invitations',id),{email:recipient,shop,role,name,status:'pending',expires:Date.now()+604800000,workCountry:data.workCountry,...(existing?{scope:'existing'}:{})});
    return {url:memberInvitationUrl(id,location.href)};
  }
  if(action==='acceptInvite'||action==='requestAccess'){
    if(!auth.currentUser.emailVerified)throw Error(t('Confirme ton courriel puis reconnecte-toi.'));
    const accepting=action==='acceptInvite';
    if(accepting&&!isDocumentId(data.id))throw Error('Lien d’invitation invalide.');
    if(!accepting&&(!['admin','employee'].includes(data.role)||!validCountry(data.workCountry)))throw Error('Type de compte ou pays invalide.');
    try{
      await sdk.runTransaction(db,async tx=>{
        const [memberSnap,appSnap]=await Promise.all([tx.get(own),tx.get(app)]);
        const member=memberSnap.data(),pending=appSnap.data();
        let role=data.role,shop=data.shop,name=data.name,scope,workCountry=data.workCountry,inviteRef=null;
        if(accepting){
          inviteRef=ref('invitations',data.id);
          const i=(await tx.get(inviteRef)).data(),state=invitationRecipient(i,email,uid);
          if(state==='wrong-account')throw Error('Invitation inaccessible : utilise le compte courriel invité.');
          if(state==='unavailable')throw Error('Invitation expirée, annulée ou déjà utilisée. Demande un nouveau lien.');
          ({role,shop,name,scope,workCountry}=i);
          if(member){
            if(member.shop===shop&&member.role===role)return; // already active, no duplicate write
            throw Error('Ce compte est déjà rattaché à un autre magasin ou rôle. Contacte son administrateur.');
          }
          if(state==='accepted')throw Error('Cet ancien accès a été retiré. Demande une nouvelle invitation.');
          if(state==='submitted'){
            if(pending?.inviteId===data.id&&pending.status==='pending')return;
            throw Error('Inscription déjà traitée. Demande une nouvelle invitation.');
          }
        }else{
          if(member)throw Error('Ce compte est déjà rattaché à un magasin.');
          if(role==='admin')shop=autoId('stores');
        }
        if(pending?.status==='pending')throw Error('Une demande est déjà en attente. Fais-la valider ou annuler avant de poursuivre.');
        if(!isDocumentId(shop))throw Error(t('Vérifie le magasin.'));
        if(role==='employee'||scope==='existing')name=(await tx.get(ref('stores',shop))).data()?.name;
        name=String(name||'').trim();
        if(!name||name.length>120)throw Error(t('Vérifie le magasin.'));
        if(inviteRef)tx.update(inviteRef,{status:'submitted',uid});
        tx.set(app,{uid,email,role,shop,name,status:'pending',inviteId:data.id||null,...(validCountry(workCountry)?{workCountry}:{}),...(scope==='existing'?{scope}:{})});
      });
    }catch(e){if(accepting&&e.code==='permission-denied')throw Error('Invitation inaccessible. Vérifie le compte connecté, la validité du lien et contacte le magasin.');throw e;}
    return;
  }
  if(action==='reviewApplications'){
    const collection=sdk.collection(db,'applications');
    const where=(key,v)=>sdk.where(key,'==',v);
    const all=[];
    if(access.superAdmin)all.push(...await rows(collection,where('role','admin')));
    if(access.role==='admin'&&!Object.hasOwn(access,'permissions')){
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
      let matchingInvite=false;
      if(a.inviteId){
        const inv=(await tx.get(ref('invitations',a.inviteId))).data();
        matchingInvite=inv?.status==='submitted'&&invitationMatchesApplication(inv,a,data.uid);
        if(data.approve&&!matchingInvite)throw Error('Cette invitation est annulée ou ne correspond plus à la demande.');
      }
      if(data.approve){
        if(!validCountry(data.workCountry))throw Error(t("Pays de travail requis / بلد العمل مطلوب"));
        if(a.role==='admin'&&a.scope!=='existing')tx.set(ref('stores',a.shop),{name:a.name});
        tx.set(ref('members',a.uid),{role:a.role,shop:a.shop,email:a.email,workCountry:data.workCountry});
      }
      tx.update(record,{status:data.approve?'approved':'rejected'});
      if(matchingInvite)tx.update(ref('invitations',a.inviteId),{status:data.approve?'accepted':'rejected'});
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
export async function cancelInvitation(id){
  if(!isDocumentId(id))throw Error('Invitation invalide.');
  await sdk.runTransaction(db,async tx=>{
    const record=ref('invitations',id),i=(await tx.get(record)).data();
    if(!i||!['pending','submitted'].includes(i.status))throw Error('Invitation déjà traitée.');
    if(i.status==='submitted'&&i.uid){
      const application=ref('applications',i.uid),a=(await tx.get(application)).data();
      if(a?.status==='pending'&&a.inviteId===id&&invitationMatchesApplication(i,a,i.uid))tx.update(application,{status:'rejected'});
    }
    tx.update(record,{status:'cancelled'});
  });
}
export async function listStores(){
  if(!access?.superAdmin)throw Error(t('Accès refusé.'));
  return (await rows(sdk.collection(db,'stores'))).sort((a,b)=>String(a.name||a.id).localeCompare(String(b.name||b.id)));
}
const meta = () => sdk.doc(db,'stores',access.shop,'shop','inventory');
const group = (dataset, name) => sdk.collection(meta(),'datasets',dataset,name);
const getVersion = snap => snap.exists() ? snap.data() : {dataset:'initial', revision:0};
const same = (a,b) => a && a.dataset === b.dataset && a.revision === b.revision;
const conflict = () => Error(t('Stock modifié ailleurs. Actualisez la page avant de réessayer.'));
// A read from memory must still verify the account's current admin authority:
// inventory metadata alone is also readable by employees/partners.
function invalidAdminScope(){
  revisionCache.clear();version=undefined;
  const error=Error('partner-access');error.code='stock-access-changed';throw error;
}
function assertAdminScope(owner){
  if(!owner||owner!==accessScope(access)||auth.currentUser?.uid!==access.uid)invalidAdminScope();
}
async function verifyAdminScope(){
  const owner=accessScope(access);
  assertAdminScope(owner);
  const uid=access.uid,member=await sdk.getDocFromServer(ref('members',uid));
  assertAdminScope(owner);
  if(!ownsAdminScope(access,member.data(),uid))invalidAdminScope();
  revisionCache.activate(owner);
  return owner;
}
const INVT_KINDS=['phones','events','sales'];
function pathBelongs(base,kinds,path){
  if(!path.startsWith(base+'/'))return false;
  const parts=path.slice(base.length+1).split('/');
  return parts.length===2&&kinds.includes(parts[0]);
}
const insideCollection=(base,path)=>path.startsWith(base+'/')&&!path.slice(base.length+1).includes('/');
async function readDocument(path,predicate=()=>true){
  const snap=await sdk.getDocFromServer(sdk.doc(db,path));
  const data=snap.data();
  return data!==undefined&&predicate(data)?data:undefined;
}
async function readCollections(collections){
  const results=await Promise.all(collections.map(async ({collection,constraints=[]})=>{
    const query=constraints.length?sdk.query(collection,...constraints):collection;
    const snap=await sdk.getDocsFromServer(query);
    return {records:snap.docs.map(d=>[collection.path+'/'+d.id,d.data()]),reads:Math.max(1,snap.docs.length)};
  }));
  return {records:new Map(results.flatMap(r=>r.records)),reads:results.reduce((n,r)=>n+r.reads,0)};
}
const recordId=path=>path.slice(path.lastIndexOf('/')+1);
const recordsAsRows=records=>[...records].map(([path,data])=>({...data,id:recordId(path)}));
function inventoryFromRecords(records,current){
  const phones=[],history=[],sold=new Map();
  for(const [path,data] of records){const id=recordId(path),kind=path.split('/').at(-2);
    if(kind==='phones')phones.push({...data,id});
    else if(kind==='events')history.push(data);
    else if(kind==='sales')sold.set(id,data);
  }
  const inventory=phones.map(p=>{const sale=sold.get(p.id);return sale&&!p.customerOrderId?{...p,status:'sold',salePrice:sale.amount,soldAt:sale.at,sellerUid:sale.sellerUid,employeeCashReceipt:true}:p;});
  const historyIds=new Set(history.map(e=>e.id));
  for(const p of inventory){
    const sale=sold.get(p.id),id=sale&&p.id+'-'+sale.at;
    if(sale&&(!p.customerOrderId||(p.status==='sold'&&p.salePrice===sale.amount&&p.soldAt===sale.at))&&!historyIds.has(id)){
      history.push({id,phoneId:p.id,imei:p.imei,brand:p.brand,model:p.model,type:'vente',at:sale.at,summary:'Vendu '+sale.amount+' '+sale.currency});historyIds.add(id);
    }
  }
  return {phones:inventory,events:history,inventoryVersion:{dataset:current.dataset,revision:current.revision}};
}
export async function listData({force=false}={}) {
  const owner=await verifyAdminScope();
  for (let attempt=0; attempt<3; attempt++) {
    assertAdminScope(owner);
    const current=getVersion(await sdk.getDocFromServer(meta()));
    assertAdminScope(owner);
    const base=meta().path+'/datasets/'+current.dataset;
    const candidate=await revisionCache.prepare({
      owner,key:'inventory',revision:current,force,
      belongs:path=>pathBelongs(base,INVT_KINDS,path),
      loadAll:()=>readCollections(INVT_KINDS.map(name=>({collection:group(current.dataset,name)}))),
      loadOne:path=>readDocument(path)
    });
    assertAdminScope(owner);
    if(same(current,getVersion(await sdk.getDocFromServer(meta())))){
      if(await verifyAdminScope()!==owner)invalidAdminScope();
      if(!revisionCache.publish(candidate))continue;
      version=current;
      return {...inventoryFromRecords(candidate.records,current),syncInfo:{inventory:{mode:candidate.mode,documents:candidate.reads}}};
    }
  }
  throw conflict();
}
// One small revision document replaces polling all inventory and ledgers.
export function watchInventoryRevision(onRevision,onError){
  if(access?.role!=='admin'||!access.shop)throw Error('partner-access');
  const uid=access.uid,shop=access.shop;
  return sdk.onSnapshot(meta(),{includeMetadataChanges:true},snap=>{
    if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||access?.uid!==uid||access?.shop!==shop)return;
    const v=getVersion(snap);
    onRevision({dataset:v.dataset,revision:v.revision});
  },error=>{if(access?.uid===uid&&access?.shop===shop)onError?.(error);});
}
async function change(expected, dataset, write,lastSale=null) {
  if (!expected) throw Error(t('Rechargez le stock avant la modification.'));
  const owner=accessScope(access),next={dataset,revision:expected.revision+1};
  const paths=await sdk.runTransaction(db, async tx=>{
    if (!same(expected,getVersion(await tx.get(meta())))) throw conflict();
    const tracked=trackWrites(tx);
    await write(tracked.tx);
    tx.set(meta(),{...next,...(lastSale?{lastSale}:{})});
    return tracked.paths();
  });
  // Record only the final successful transaction attempt. No additional write
  // is sent to Firebase, and legacy applications remain compatible.
  if(owner&&owner===accessScope(access)&&auth.currentUser?.uid===access.uid)revisionCache.remember(owner,expected,next,paths);
}
export async function commitChange(phone,event,remove=false,{newPartnerId=''}={}) {
  const expected=version;
  if(newPartnerId){requirePartnerAdmin();if(remove||phone.status!=='stock')throw Error('assignment-invalid');}
  await change(expected,expected?.dataset,async tx=>{
    const receipt=sdk.doc(group(expected.dataset,'sales'),phone.id);
    const sale=(await tx.get(receipt)).data();
    let assignmentWrite=null;
    if(newPartnerId){
      const collection=partnerCollection(),assignment=sdk.doc(collection,'assignment-'+phone.id),partner=sdk.doc(collection,newPartnerId),record=sdk.doc(group(expected.dataset,'phones'),phone.id);
      const [config,existing,existingPhone]=await Promise.all([tx.get(partner),tx.get(assignment),tx.get(record)]);
      if(config.data()?.type!=='partner'||existing.exists()||existingPhone.exists()||sale)throw Error('assignment-invalid');
      const stamp={at:new Date().toISOString(),actorUid:access.uid,actorEmail:access.email||''};
      assignmentWrite={assignment,audit:sdk.doc(collection),stamp};
    }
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
    if(assignmentWrite){
      const {assignment,audit,stamp}=assignmentWrite;
      tx.set(assignment,{type:'assignment',phoneId:phone.id,partnerId:newPartnerId,previous:'',...stamp});
      tx.set(audit,{type:'assignmentAudit',partnerId:newPartnerId,changes:[{phoneId:phone.id,partnerId:newPartnerId,previous:''}],...stamp});
    }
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
  if(['partner-invite','partner-invite-cancel','link'].includes(action)){
    // New access requires a one-time code. The legacy link action is revoke-only.
    const issuing=action==='partner-invite',cancelling=action==='partner-invite-cancel';
    if(action==='link'&&data.email!=='')throw Error('partner-code-required');
    const previous=partner.partnerEmail||'',previousCode=partner.partnerInviteCode||'',previousStatus=partner.partnerInviteStatus||'';
    if((data.before||'')!==previous||(data.beforeCode||'')!==previousCode)throw conflict();
    if(cancelling&&previousStatus!=='pending')throw Error('partner-invite-unavailable');
    if(action==='link'&&!previous)return;
    const email=issuing?normalizePartnerEmail(data.email):'';
    const code=issuing?createPartnerCode():'',expires=issuing?Date.now()+7*86400000:0;
    const key=partnerLinkId(shop,partner.id);
    const link=e=>sdk.doc(db,'partnerAccounts',e,'links',key);
    const viewer=e=>sdk.doc(db,'stores',shop,'partnerViewers',e);
    const invitation=c=>sdk.doc(db,'partnerInvitations',c);
    await change(expected,expected.dataset,async tx=>{
      const latest=(await tx.get(record(partner.id))).data();
      if(latest?.type!=='partner'||(latest.partnerEmail||'')!==previous||(latest.partnerInviteCode||'')!==previousCode||(latest.partnerInviteStatus||'')!==previousStatus)throw conflict();
      const oldView=previous?(await tx.get(viewer(previous))).data():null;
      const oldInvite=previousStatus==='pending'&&validPartnerCode(previousCode)?(await tx.get(invitation(previousCode))).data():null;
      if(previousStatus==='pending'&&(!oldInvite||oldInvite.status!=='pending'||oldInvite.shop!==shop||oldInvite.partnerId!==partner.id))throw conflict();
      if(previous){
        const ids=partnerViewerIds(oldView?.partnerIds,partner.id,false);
        tx.delete(link(previous));
        if(ids.length)tx.set(viewer(previous),{partnerIds:ids});else tx.delete(viewer(previous));
      }
      if(oldInvite)tx.update(invitation(previousCode),{status:'cancelled'});
      if(issuing){
        tx.set(invitation(code),{shop,partnerId:partner.id,email,status:'pending',expires,createdAt:stamp.at,createdBy:actor});
        tx.update(record(partner.id),{partnerEmail:'',partnerInviteCode:code,partnerInviteEmail:email,partnerInviteExpires:expires,partnerInviteStatus:'pending',linkedAt:stamp.at,linkedBy:actor});
      }else{
        // Preserve the ledger and the invitation audit. Removing access never deletes the partner.
        const update={partnerEmail:'',linkedAt:stamp.at,linkedBy:actor};
        if(previousCode)update.partnerInviteStatus='cancelled';
        tx.update(record(partner.id),update);
      }
    });
    return issuing?{code,expires}:undefined;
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

// Acceptance is scoped to the authenticated recipient. No ledger or stock reads/writes are needed.
let partnerAcceptanceInFlight=false;
export async function acceptPartnerInvitation(input){
  if(!access?.partnerVerified||!access.email)throw Error('partner-email-required');
  const code=normalizePartnerCode(input);if(!validPartnerCode(code))throw Error('partner-code-invalid');
  const email=normalizePartnerEmail(access.email),actor=access.uid;
  const invite=sdk.doc(db,'partnerInvitations',code);
  if(partnerAcceptanceInFlight)throw Error('partner-invite-busy');
  partnerAcceptanceInFlight=true;
  try{
    return await sdk.runTransaction(db,async tx=>{
      const i=(await tx.get(invite)).data();
      if(!i||i.email!==email)throw Error('partner-code-invalid');
      const key=partnerLinkId(i.shop,i.partnerId);
      const link=sdk.doc(db,'partnerAccounts',email,'links',key);
      if(i.status==='accepted'&&i.acceptedBy===actor){
        const current=(await tx.get(link)).data();
        if(current?.shop===i.shop&&current.partnerId===i.partnerId)return {shop:i.shop,partnerId:i.partnerId};
        throw Error('partner-invite-unavailable');
      }
      if(i.status!=='pending'||!Number.isFinite(i.expires)||i.expires<=Date.now())throw Error('partner-invite-unavailable');
      const viewer=sdk.doc(db,'stores',i.shop,'partnerViewers',email);
      const p=sdk.doc(db,'stores',i.shop,'partnershipFinance',i.partnerId);
      const existing=(await tx.get(viewer)).data();
      if(access?.uid!==actor||!access.partnerVerified||normalizePartnerEmail(access.email)!==email)throw Error('partner-access');
      const ids=partnerViewerIds(existing?.partnerIds,i.partnerId,true);
      const now=new Date().toISOString();
      tx.update(invite,{status:'accepted',acceptedBy:actor,acceptedAt:now});
      tx.update(p,{partnerEmail:email,partnerInviteStatus:'accepted',linkedBy:actor,linkedAt:now});
      tx.set(link,{shop:i.shop,partnerId:i.partnerId});
      tx.set(viewer,{partnerIds:ids,acceptedCode:code});
      return {shop:i.shop,partnerId:i.partnerId};
    },{maxAttempts:2});
  }catch(e){if(isQuotaError(e))throw Error('partner-quota');if(e.code==='permission-denied')throw Error('partner-code-invalid');throw e;}finally{partnerAcceptanceInFlight=false;}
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
        phones=stock.map(p=>{const sale=receipts.get(p.id);return sale&&!p.customerOrderId?{...p,status:'sold',salePrice:sale.amount,soldAt:sale.at,employeeCashReceipt:true}:p;});
      }
      if(!same(first,getVersion(await sdk.getDocFromServer(inventory))))throw conflict();
      out.push({id:shop.id,name:shop.name||shop.id,records,phones});
    }catch(e){out.push({id:shop.id,name:shop.name||shop.id,error:e.code||e.message});}
  }
  return out;
}


// Read-only portal: identity and permissions are enforced by Firestore, not by UI filters.
export async function listPartnerLinks(){
  if(!access?.partnerVerified||!access.email)return [];
  let email;
  try{email=normalizePartnerEmail(access.email);}catch{return [];}
  const actor=access.uid;
  let links;
  try{links=await rows(sdk.collection(db,'partnerAccounts',email,'links'));}
  catch(error){throw error;}
  if(actor!==access.uid)throw Error('partner-access');
  return links.filter(l=>{
    try{return partnerLinkId(l.shop,l.partnerId)===l.id;}catch{return false;}
  });
}
export async function loadPartnerAccount(link){
  if(!access?.partnerVerified||!access.email)throw Error('partner-access');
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
        return sale&&!p.customerOrderId?{...p,id,status:'sold',salePrice:sale.amount,soldAt:sale.at,employeeCashReceipt:true}: {...p,id};
      }));
      phones.push(...subset.filter(Boolean));
    }
    const [lastSnap,finalConfig,finalLink]=await Promise.all([sdk.getDocFromServer(inventory),value(config),value(permission)]);
    if(actor!==access.uid||!finalLink||finalConfig?.partnerEmail!==email)throw Error('partner-access');
    if(same(first,getVersion(lastSnap)))return {shop,storeName:shopInfo?.name||shop,partnerId,records,phones};
  }
  throw conflict();
}


// Assignment names and actual FX sources, scoped to the full manager's shop.
// Two simple indexed queries avoid reading unrelated contributions and expenses.
export async function loadStockPartners(){
  if(access?.role!=='admin'||Object.hasOwn(access,'permissions'))return [];
  const uid=access.uid,shop=access.shop,collection=partnerCollection();
  const [docs,transfers]=await Promise.all([
    rows(collection,sdk.where('type','in',['partner','assignment','reversal'])),
    rows(collection,sdk.where('kind','==','transfer'))
  ]);
  if(uid!==access.uid||shop!==access.shop)throw Error('partner-access');
  return [...docs.filter(r=>['partner','assignment','reversal'].includes(r.type)),...transfers.filter(r=>r.type==='entry'&&r.kind==='transfer')];
}
const clientCollection=()=>sdk.collection(db,'stores',access.shop,'customerLedger');
export async function loadCustomerRecords({summary=false}={}){
  requirePartnerAdmin();
  const uid=access.uid,shop=access.shop,result=await rows(clientCollection(),...(summary?[sdk.where('type','in',['customer','order'])]:[]));
  if(uid!==access.uid||shop!==access.shop)throw Error('partner-access');
  return result;
}
// The invitation acceptance flow can change a partner config without raising
// the stock revision. Always read the small config query from the server;
// cache only the financial/assignment projection that uses change().
async function prepareDisplayPartners(owner,current,force){
  const collection=partnerCollection(),base=collection.path;
  const include=data=>['assignment','reversal'].includes(data.type)||(data.type==='entry'&&data.kind==='transfer');
  const [configs,candidate]=await Promise.all([
    readCollections([{collection,constraints:[sdk.where('type','==','partner')]}]),
    revisionCache.prepare({owner,key:'partner-stock',revision:current,force,
      belongs:p=>insideCollection(base,p),
      loadAll:()=>readCollections([{collection,constraints:[sdk.where('type','in',['assignment','reversal'])]},
        {collection,constraints:[sdk.where('kind','==','transfer')]}]).then(result=>({...result,records:new Map([...result.records].filter(([,d])=>include(d)))})),
      loadOne:path=>readDocument(path,include)})
  ]);
  return {candidate,value:[...recordsAsRows(configs.records),...recordsAsRows(candidate.records)],info:{mode:candidate.mode,documents:configs.reads+candidate.reads}};
}
async function prepareDisplayClients(owner,current,full,force){
  const collection=clientCollection(),base=collection.path,include=data=>full||['customer','order'].includes(data.type);
  const candidate=await revisionCache.prepare({owner,key:full?'clients-all':'clients-summary',revision:current,force,
    belongs:p=>insideCollection(base,p),
    loadAll:()=>readCollections([{collection,constraints:full?[]:[sdk.where('type','in',['customer','order'])]}]),
    loadOne:path=>readDocument(path,include)});
  return {candidate,value:recordsAsRows(candidate.records),info:{mode:candidate.mode,documents:candidate.reads}};
}
export async function loadStockDisplay({full=false,force=false}={}){
  requirePartnerAdmin();
  const owner=accessScope(access);
  for(let attempt=0;attempt<3;attempt++){
    const inventory=await listData({force}),expected=inventory.inventoryVersion;
    assertAdminScope(owner);requirePartnerAdmin();
    const outcomes=await Promise.allSettled([prepareDisplayPartners(owner,expected,force),prepareDisplayClients(owner,expected,full,force)]);
    assertAdminScope(owner);requirePartnerAdmin();
    if(same(expected,getVersion(await sdk.getDocFromServer(meta())))){
      if(await verifyAdminScope()!==owner)invalidAdminScope();
      requirePartnerAdmin();
      const syncInfo={...inventory.syncInfo};
      let invalid=false;
      const results=outcomes.map((result,i)=>{
        if(result.status==='rejected')return result;
        if(!revisionCache.publish(result.value.candidate)){invalid=true;return result;}
        syncInfo[i?'clients':'partners']=result.value.info;
        return {status:'fulfilled',value:result.value.value};
      });
      if(invalid)continue;
      return {...inventory,partners:results[0],clients:results[1],full,syncInfo};
    }
  }
  throw conflict();
}
export async function completeStoreBackup(){
  requirePartnerAdmin();
  const actor=access.uid,shop=access.shop;
  const {syncInfo:ignoredSyncInfo,...inventory}=await listData({force:true}),expected=version;
  const [customerLedger,partnershipFinance]=await Promise.all([loadCustomerRecords(),rows(partnerCollection())]);
  if(actor!==access.uid||shop!==access.shop||!same(expected,getVersion(await sdk.getDocFromServer(meta()))))throw conflict();
  return {schemaVersion:2,app:'Stock Phone',shopId:shop,exportedAt:new Date().toISOString(),revision:expected.revision,...inventory,customerLedger,partnershipFinance};
}

export async function commitGlobalPayment(action,data){
  requirePartnerAdmin();
  const actor=access.uid,shop=access.shop,collection=clientCollection(),ref=id=>sdk.doc(collection,id);
  const request=String(data.batchRequestId||data.requestId||'');
  if(!/^[a-zA-Z0-9-]{16,64}$/.test(request))throw Error('client-selection');
  const key='batch-'+request,batchRef=ref(key);
  let batch=await value(batchRef);
  if(action==='stop'){
    if(!batch||batch.type!=='batch')throw Error('client-selection');
    const stop=ref('stop-'+request),state=await value(stop);if(state)return {id:batch.customerId};
    const inventory=await listData(),expected=version;
    await change(expected,expected.dataset,async tx=>{if((await tx.get(stop)).exists())throw conflict();tx.set(stop,{type:'batchStop',requestId:request,customerId:batch.customerId,at:new Date().toISOString(),actorUid:actor});});
    return {id:batch.customerId};
  }
  if(!batch){
    if(!['pay','refund'].includes(action))throw Error('client-selection');
    const {phones}=await listData(),expected=version,records=await loadCustomerRecords(),{active}=clientRecords(records);
    if(actor!==access.uid||shop!==access.shop)throw Error('partner-access');
    const ids=data.ids,orders=Array.isArray(ids)?ids.map(id=>active.find(o=>o.phoneId===id)):[];
    if(!orders.length||orders.some(o=>!o||o.customerId!==data.customerId||!phones.some(p=>p.id===o.phoneId&&p.customerOrderId===o.orderId&&p.customerPaidCents===o.paidCents&&p.customerTotalCents===o.totalCents&&(action!=='refund'||!p.remittanceId&&!p.remittanceBatchId))))throw Error('client-phone');
    const amount=cents(data.amount),plan=globalPaymentPlan(orders,amount,{refund:action==='refund'}),reason=String(data.reason||'').trim().slice(0,120),method=['cash','card','transfer','other'].includes(data.method)?data.method:'other';
    if(action==='refund'&&!reason)throw Error('client-reason');
    if(method==='cash'&&access.workCountry!==(orders[0].currency==='CAD'?'CA':'DZ'))throw Error('client-cash-country');
    // A pending group must be resumed/stopped before another movement on the same account.
    if(records.some(r=>r.type==='batch'&&r.customerId===data.customerId&&r.currency===orders[0].currency&&!records.some(x=>x.type==='batchStop'&&x.requestId===r.requestId)&&!groupProgress(r,records).complete))throw Error('client-group-pending');
    batch={type:'batch',requestId:request,customerId:data.customerId,currency:orders[0].currency,amountCents:action==='refund'?-amount:amount,method,reason,plan,at:new Date().toISOString(),actorUid:actor};
    await change(expected,expected.dataset,async tx=>{if((await tx.get(batchRef)).exists())throw conflict();tx.set(batchRef,batch);});
  }
  if(batch.type!=='batch'||batch.requestId!==request||!Array.isArray(batch.plan)||!batch.plan.length||batch.plan.length>100)throw Error('client-selection');
  if(await value(ref('stop-'+request)))throw Error('client-group-stopped');
  for(let i=0;i<batch.plan.length;i++){
    if(actor!==access.uid||shop!==access.shop)throw Error('partner-access');
    const line=batch.plan[i],step=groupStepId(request,i);
    if(await value(ref('op-'+step)))continue;
    if(await value(ref('stop-'+request)))throw Error('client-group-stopped');
    try{await commitCustomerAction(line.cents<0?'refund':'pay',{customerId:batch.customerId,ids:[line.phoneId],amount:Math.abs(line.cents)/100,method:batch.method,reason:batch.reason,requestId:step,expectedLine:line,groupId:request});}
    catch(e){const err=Error('client-group-incomplete');err.detail=e.message;throw err;}
  }
  return {id:batch.customerId,batchId:request};
}

export async function commitCustomerOrders(data){
  const amount=cents(data.amount??0,{zero:true});
  if(data.mode!=='existing'&&amount>0&&Array.isArray(data.items)&&data.items.length>1){
    const request=String(data.requestId||crypto.randomUUID());
    if(!/^[a-zA-Z0-9-]{16,55}$/.test(request))throw Error('client-selection');
    const result=await commitCustomerAction('orders',{...data,requestId:request,deferGroup:true});
    // The plan is created atomically with the phones. It remains resumable even
    // if the browser closes before the first individual payment is committed.
    await commitGlobalPayment('resume',{batchRequestId:request+'-initial'});
    return result;
  }
  return commitCustomerAction('orders',data);
}

export async function commitCustomerAction(action,data){
  requirePartnerAdmin();
  const actor=access.uid,shop=access.shop,collection=clientCollection(),ref=id=>sdk.doc(collection,id);
  const stamp={at:new Date().toISOString(),actorUid:actor};
  const request=String(data.requestId||crypto.randomUUID());if(!/^[a-zA-Z0-9-]{16,80}$/.test(request))throw Error('client-selection');
  const op=ref('op-'+request);
  const existing=await value(op);if(existing)return {id:existing.resultId||'',alreadySaved:true};
  let phones,expected,records;
  if(data.groupId&&data.expectedLine&&['pay','refund'].includes(action)){
    // Group continuation reads only the affected phone and its account.
    expected=getVersion(await sdk.getDocFromServer(meta()));
    const id=data.expectedLine.phoneId;
    const [phone,order,customer]=await Promise.all([value(sdk.doc(group(expected.dataset,'phones'),id)),value(ref('order-'+id)),value(ref(data.customerId))]);
    phones=phone?[{...phone,id}]:[];records=[...(order?[{...order,id:'order-'+id}]:[]),...(customer?[{...customer,id:data.customerId}]:[])];
  }else{const snapshot=await listData();phones=snapshot.phones;expected=version;records=await loadCustomerRecords();}
  const {clients,orders}=clientRecords(records);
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
  if(action==='editClient'){
    const clean=customerProfile(data),previous={name:client.name,contact:client.contact||''};
    await change(expected,expected.dataset,async tx=>{
      const [opSnap,doc]=await Promise.all([tx.get(op),tx.get(ref(clientId))]);if(opSnap.exists()||doc.data()?.name!==previous.name||doc.data()?.contact!==previous.contact)throw conflict();
      tx.update(ref(clientId),{...clean,updatedAt:stamp.at,actorUid:actor});
      tx.set(ref('profile-'+request),{type:'profileAudit',customerId:clientId,before:previous,after:clean,...stamp});
      tx.set(op,{type:'operation',resultId:clientId,...stamp});
    });return {id:clientId};
  }
  const method=['cash','card','transfer','other'].includes(data.method)?data.method:'other';
  const next=[],payments=[],audits=[];let deferredBatch=null;
  const phoneFor=id=>phones.find(p=>p.id===id);
  const oldFor=id=>orders.find(o=>o.phoneId===id);
  const requireReady=p=>p&&['CA','DZ'].includes(physicalCountry(p))&&physicalCountry(p)===(currencyOf(p)==='DZD'?'DZ':'CA')&&physicalCountry(p)===access.workCountry&&!p.remittanceId&&!p.remittanceBatchId;
  const addPayment=(o,amount)=>{
    if(!amount)return;
    const id='pay-'+request+'-'+o.phoneId;
    const historical=data.mode==='existing',cashIntegrated=method==='cash'&&!historical;
    if(cashIntegrated&&access.workCountry!==(o.currency==='CAD'?'CA':'DZ'))throw Error('client-cash-country');
    payments.push({id,type:'payment',orderId:o.orderId,phoneId:o.phoneId,customerId:o.customerId,currency:o.currency,cents:amount,method,reason:String(data.reason||'').trim().slice(0,120),batchId:request,...(data.groupId?{groupId:data.groupId}:{}),...(cashIntegrated?{cashIntegrated:true}:{}),...(historical?{historical:true}:{}),...stamp});
    o.lastPaymentId=id;
  };
  if(action==='orders'){
    const items=data.items;
    if(!Array.isArray(items)||!items.length||items.length>CLIENT_BATCH_LIMIT||new Set(items.map(i=>i.id)).size!==items.length||!['reserve','deliver','existing'].includes(data.mode))throw Error('client-selection');
    for(const item of items){
      const p=phoneFor(item.id),old=oldFor(item.id);
      if(!requireReady(p)||p.customerOrderId||old&&old.status!=='cancelled'||item.status!==p.status||!(data.mode==='existing'?p.status==='sold'&&p.soldAt===item.soldAt:['stock','reserve'].includes(p.status)))throw Error('client-phone');
      const total=cents(data.mode==='existing'?p.salePrice:item.price);
      const order={type:'order',orderId:crypto.randomUUID(),phoneId:p.id,customerId:clientId,currency:currencyOf(p),status:data.mode==='reserve'?'reserved':'delivered',totalCents:total,paidCents:0,dueDate:validDueDate(data.dueDate),lastPaymentId:'',...(p.saleCustomer?{legacyCustomer:String(p.saleCustomer).slice(0,120)}:{}),...stamp,updatedAt:stamp.at};
      next.push({p,old,order});
      if(old?.status==='cancelled'&&!records.some(r=>r.type==='orderArchive'&&r.orderId===old.orderId)){const {id,...prev}=old;audits.push({id:'archive-'+old.orderId,...prev,type:'orderArchive',archivedAt:stamp.at,actorUid:actor});}
    }
    if(new Set(next.map(x=>x.order.currency)).size!==1)throw Error('client-currency');
    const amount=cents(data.amount??0,{zero:true});
    if(amount&&data.deferGroup){
      if(data.mode==='existing'||request.length>55)throw Error('client-selection');
      const currency=next[0].order.currency,batchRequest=request+'-initial';
      if(method==='cash'&&access.workCountry!==(currency==='CAD'?'CA':'DZ'))throw Error('client-cash-country');
      if(records.some(r=>r.type==='batch'&&r.customerId===clientId&&r.currency===currency&&!records.some(x=>x.type==='batchStop'&&x.requestId===r.requestId)&&!groupProgress(r,records).complete))throw Error('client-group-pending');
      deferredBatch={type:'batch',requestId:batchRequest,customerId:clientId,currency,amountCents:amount,method,reason:'',plan:globalPaymentPlan(next.map(x=>x.order),amount),...stamp};
    }else if(amount)for(const p of allocateInstallment(next.map(x=>x.order),amount)){const o=p.order;o.paidCents=p.cents;addPayment(o,p.cents);}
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
      if(data.expectedLine&&(next.length!==1||next[0].old.orderId!==data.expectedLine.orderId||next[0].old.paidCents!==data.expectedLine.paidBefore||next[0].old.totalCents!==data.expectedLine.totalBefore))throw conflict();
      if(!data.groupId&&records.some(r=>r.type==='batch'&&r.customerId===clientId&&next.some(x=>x.order.currency===r.currency)&&!records.some(x=>x.type==='batchStop'&&x.requestId===r.requestId)&&!groupProgress(r,records).complete))throw Error('client-group-pending');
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
      for(const x of next){x.order.dueDate=validDueDate(data.dueDate);x.order.schedule=[];x.order.scheduleBasePaidCents=x.order.paidCents;}
    }else if(action==='schedule'){
      if(next.length!==1||!orderBalance(next[0].order))throw Error('client-selection');
      const o=next[0].order;o.schedule=buildSchedule(orderBalance(o),Number(data.count),data.start,data.interval);o.scheduleBasePaidCents=o.paidCents;o.dueDate=o.schedule.at(-1).date;
    }else if(action==='price'){
      if(next.length!==1||next.some(x=>x.p.remittanceId||x.p.remittanceBatchId)||!String(data.reason||'').trim())throw Error('client-reason');
      const o=next[0].order,total=cents(data.price);
      if(total<o.paidCents||total===o.totalCents)throw Error('client-amount');
      const auditId='price-'+request;
      audits.push({id:auditId,type:'priceAudit',customerId:o.customerId,phoneId:o.phoneId,orderId:o.orderId,before:o.totalCents,after:total,reason:String(data.reason).trim().slice(0,120),...stamp});
      o.totalCents=total;o.lastPriceChangeId=auditId;o.schedule=[];o.scheduleBasePaidCents=o.paidCents;
    }else throw Error('client-selection');
  }
  // Each order and payment has a private identity; only numeric order totals
  // are projected onto the shared phone. All writes commit together.
  await change(expected,expected.dataset,async tx=>{
    const lock=ref('lock'),[opSnap,lockSnap,clientSnap,...orderSnaps]=await Promise.all([tx.get(op),tx.get(lock),tx.get(ref(clientId)),...next.map(x=>tx.get(ref('order-'+x.p.id)))]);
    if(opSnap.exists()||clientSnap.data()?.type!=='customer')throw conflict();
    if(data.groupId&&(await tx.get(ref('stop-'+data.groupId))).exists())throw Error('client-group-stopped');
    if(deferredBatch?.method==='cash'){
      const country=deferredBatch.currency==='CAD'?'CA':'DZ',day=cashDay(stamp.at,country);
      if((await tx.get(sdk.doc(group(expected.dataset,'events'),'cash-close-'+country+'-'+day))).exists())throw Error('closed-cash-day');
    }
    for(const p of payments.filter(p=>p.cashIntegrated)){
      const country=p.currency==='CAD'?'CA':'DZ',day=cashDay(p.at,country);
      if((await tx.get(sdk.doc(group(expected.dataset,'events'),'cash-close-'+country+'-'+day))).exists())throw Error('closed-cash-day');
    }
    for(let i=0;i<next.length;i++){
      const old=orderSnaps[i].data(),before=next[i].old;
      if((old?.orderId||'')!==(before?.orderId||'')||(old?.paidCents||0)!==(before?.paidCents||0)||(old?.status||'')!==(before?.status||'')||(old?.totalCents||0)!==(before?.totalCents||0)||(old?.updatedAt||'')!==(before?.updatedAt||''))throw conflict();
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
    for(const {id,...payment} of payments){
      tx.set(ref(id),payment);
      if(payment.cashIntegrated){
        const country=payment.currency==='CAD'?'CA':'DZ',eventId='cash-client-'+id;
        tx.set(sdk.doc(group(expected.dataset,'events'),eventId),{id:eventId,type:'cash',at:payment.at,cashDay:cashDay(payment.at,country),cashCountry:country,cashDirection:payment.cents>0?'in':'out',cashAmount:Math.abs(payment.cents)/100,source:'customer',receiptId:id,summary:payment.cents>0?'Paiement client':'Remboursement client',actorUid:actor,brand:'',model:'',imei:''});
      }
    }
    for(const {id,...audit} of audits)tx.set(ref(id),audit);
    if(deferredBatch)tx.set(ref('batch-'+deferredBatch.requestId),deferredBatch);
    tx.set(op,{type:'operation',resultId:clientId,...stamp});
  });
  return {id:clientId};
}

