import { firebaseConfig } from './config.mjs';

export const shared = true;
let sdk, authSdk, db, auth, version;
async function connect() {
  if (db) return;
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [appSdk, authentication, firestore] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')
  ]);
  const app = appSdk.getApps()[0] || appSdk.initializeApp(firebaseConfig);
  authSdk = authentication;
  sdk = firestore;
  auth = authSdk.getAuth(app);
  await authSdk.setPersistence(auth, authSdk.inMemoryPersistence);
  db = sdk.getFirestore(app);
}
export async function login(email, password) {
  await connect();
  try {
    await authSdk.signInWithEmailAndPassword(auth, email, password);
    await sdk.getDocFromServer(meta());
  } catch (error) {
    await authSdk.signOut(auth);
    if (error.code === 'permission-denied') throw Error('Accès refusé. Vérifiez les règles et le compte administrateur du magasin.');
    if (['auth/invalid-credential','auth/user-not-found','auth/wrong-password'].includes(error.code)) throw Error('Courriel ou mot de passe incorrect.');
    throw error;
  }
}
export async function logout() { await authSdk.signOut(auth); }
const meta = () => sdk.doc(db,'shop','inventory');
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
