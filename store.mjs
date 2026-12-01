import { firebaseConfig } from './config.mjs';

export const shared = true;
export let access;
let rpc;
let invitation = new URLSearchParams(location.hash.slice(1)).get('invitation');
export const invited = Boolean(invitation);
let sdk, authSdk, db, auth, version;
export async function connect() {
  if (db) return;
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [appSdk, authentication, firestore, functions] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js'), import(base+'firebase-functions.js')
  ]);
  const app = appSdk.getApps()[0] || appSdk.initializeApp(firebaseConfig);
  authSdk = authentication;
  sdk = firestore;
  auth = authSdk.getAuth(app);
  await authSdk.setPersistence(auth, authSdk.browserLocalPersistence);
  await auth.authStateReady();
  db = sdk.getFirestore(app);
  rpc = name => functions.httpsCallable(functions.getFunctions(app),name);
}
export async function login(email, password) {
  await connect();
  return authorize(() => authSdk.signInWithEmailAndPassword(auth,email,password));
}
export function loginGoogle() {
  return authorize(() => authSdk.signInWithPopup(auth,new authSdk.GoogleAuthProvider()));
}
async function authorize(signIn) {
  try {
    await signIn();
    if(invitation) {
      await rpc('acceptInvite')({id:invitation});
      invitation=null;
      history.replaceState(null,'',location.pathname+location.search);
    }
    const uid=auth.currentUser.uid;
    const [superDoc,memberDoc]=await Promise.all(['superAdmins','members'].map(collection=>sdk.getDocFromServer(sdk.doc(db,collection,uid))));
    access=memberDoc.data() || {};
    access.superAdmin=superDoc.data()?.active===true;
    access.email=auth.currentUser.email;
    access.uid=uid;
    if(access.shop) access.name=(await sdk.getDocFromServer(sdk.doc(db,'stores',access.shop))).data()?.name || 'Magasin';
  } catch (error) {
    if (error.code === 'auth/unauthorized-domain') throw Error('Ajoutez le domaine du site aux domaines autorisés de Firebase Authentication.');
    if (error.code === 'auth/popup-blocked') throw Error('Ouvrez Stock Phone dans Safari et autorisez la fenêtre Google.');
    if (error.code === 'permission-denied') throw Error('Accès refusé. Vérifiez les règles et le compte administrateur du magasin.');
    if (['auth/invalid-credential','auth/user-not-found','auth/wrong-password'].includes(error.code)) throw Error('Courriel ou mot de passe incorrect.');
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
    if(snap.metadata.fromCache)return;
    const member=snap.data();
    if(member?.role!==access.role || member?.shop!==access.shop)refresh();
  });
  sdk.onSnapshot(sdk.doc(db,'superAdmins',uid),snap=>{
    if(!snap.metadata.fromCache && (snap.data()?.active===true)!==access.superAdmin)refresh();
  });
}
export async function logout() { await authSdk.signOut(auth); }
export async function register(email,password) {
  await connect();
  await authSdk.createUserWithEmailAndPassword(auth,email,password);
  try { await authSdk.sendEmailVerification(auth.currentUser); } finally { await authSdk.signOut(auth); }
}
export async function verifyAccount(email,password) {
  await connect(); await authSdk.signInWithEmailAndPassword(auth,email,password);
  try { await authSdk.sendEmailVerification(auth.currentUser); } finally { await authSdk.signOut(auth); }
}
export async function callShop(name,data){
  try{return (await rpc(name)(data)).data;}
  catch(error){
    if(['functions/internal','functions/unavailable'].includes(error.code)){
      throw Error('Service du magasin indisponible. Vérifiez la connexion et le déploiement Firebase, puis réessayez.');
    }
    throw error;
  }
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
const conflict = () => Error('Stock modifié ailleurs. Actualisez la page avant de réessayer.');
export async function listData() {
  for (let attempt=0; attempt<3; attempt++) {
    const current = getVersion(await sdk.getDocFromServer(meta()));
    const [phones,events] = await Promise.all(['phones','events'].map(name=>sdk.getDocsFromServer(group(current.dataset,name))));
    if (same(current,getVersion(await sdk.getDocFromServer(meta())))) {
      version=current;
      return {phones:phones.docs.map(doc=>doc.data()), events:events.docs.map(doc=>doc.data())};
    }
  }
  throw conflict();
}
async function change(expected, dataset, write) {
  if (!expected) throw Error('Rechargez le stock avant la modification.');
  await sdk.runTransaction(db, async tx=>{
    if (!same(expected,getVersion(await tx.get(meta())))) throw conflict();
    write(tx);
    tx.set(meta(),{dataset,revision:expected.revision+1});
  });
}
export async function commitChange(phone,event,remove=false) {
  const expected=version;
  await change(expected,expected?.dataset,tx=>{
    const record=sdk.doc(group(expected.dataset,'phones'),phone.id);
    if(remove) tx.delete(record); else tx.set(record,phone);
    tx.set(sdk.doc(group(expected.dataset,'events'),event.id),event);
  });
}
export async function restoreData(phones,events) {
  const expected=version;
  if (!expected) throw Error('Rechargez le stock avant la restauration.');
  const dataset=crypto.randomUUID();
  // Préparer la restauration à part puis basculer tout le magasin en une transaction.
  for (const [name,records] of [['phones',phones],['events',events]]) {
    let batch=sdk.writeBatch(db), bytes=0, count=0;
    for (const record of records) {
      const size=new Blob([JSON.stringify(record)]).size;
      if (count && (count>=400 || bytes+size>6000000)) {
        await batch.commit(); batch=sdk.writeBatch(db); count=0; bytes=0;
      }
      batch.set(sdk.doc(group(dataset,name),record.id),record);
      bytes+=size; count++;
    }
    if (count) await batch.commit();
  }
  await change(expected,dataset,()=>{});
}
