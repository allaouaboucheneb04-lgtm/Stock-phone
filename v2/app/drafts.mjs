// Non-financial payloads and a request-ID journal are encrypted per account.
// The journal stores a fingerprint + ID only, never financial payloads or tokens.
const enc=new TextEncoder(),dec=new TextDecoder();
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');
const bytes=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
const safe=x=>x&&['lot.receive','inventory.move'].includes(x.op)&&typeof x.k==='string'&&x.d&&typeof x.d==='object';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export async function openDraftVault(account,password,storage=localStorage){
 if(!globalThis.crypto?.subtle)throw Error('Chiffrement local indisponible.');
 const name='stock-phone-v2-drafts:'+account, saltName=name+':salt';
 let salt=storage.getItem(saltName);
 if(!salt){salt=hex(crypto.getRandomValues(new Uint8Array(16)));storage.setItem(saltName,salt);}
 const raw=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:250000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 return vaultWithKey(account,name,key,storage);
}

// A browser-held non-extractable key permits encryption without asking for a
// second password. Never store the key as plaintext in localStorage.
export function hasLegacyPending(account,storage=localStorage){
 const n='stock-phone-v2-drafts:'+account;
 return storage.getItem(n)!==null||storage.getItem(n+':requests')!==null;
}
async function deviceKey(name,storage){
 const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('stock-phone-v2-device-keys',1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('keys'))req.result.createObjectStore('keys');};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Stockage local bloqué.'));
 });
 try{return await new Promise((resolve,reject)=>{
  // IndexedDB serializes the read/write transaction across concurrent tabs.
  const tx=db.transaction('keys','readwrite'),store=tx.objectStore('keys'),req=store.get(name);
  let key,problem;
  req.onsuccess=()=>{
   key=req.result;
   if(!key){
    // Do not replace a lost key when there is still encrypted data to recover.
    if(storage.getItem(name)!==null||storage.getItem(name+':requests')!==null){problem=Error('Clé de protection locale introuvable.');tx.abort();return;}
    key=candidate;store.add(key,name);
   }
  };
  tx.oncomplete=()=>resolve(key);tx.onabort=tx.onerror=()=>reject(problem||tx.error||Error('Stockage local indisponible.'));
 });}finally{db.close();}
}
export async function openDeviceVault(account,storage=localStorage){
 if(!globalThis.crypto?.subtle||!globalThis.indexedDB)throw Error('Protection automatique indisponible.');
 const name='stock-phone-v2-device-drafts:'+account;
 const key=await deviceKey(name,storage);
 return vaultWithKey(account,name,key,storage);
}
// Import old encrypted work once, preserving request IDs. Verify the copy
// before removing the originals; a retry after interruption is idempotent.
export async function migrateLegacyVault(account,password,storage=localStorage){
 const n='stock-phone-v2-drafts:'+account;
 const original=[storage.getItem(n),storage.getItem(n+':requests')];
 const old=await openDraftVault(account,password,storage);
 const snapshot=await old.snapshot();
 const device=await openDeviceVault(account,storage);
 await device.merge(snapshot);
 const copied=await device.snapshot();
 if(!snapshot.drafts.every(x=>copied.drafts.some(y=>JSON.stringify(canonical(x))===JSON.stringify(canonical(y))))||
    !snapshot.requests.every(x=>copied.requests.some(y=>x.key===y.key&&x.id===y.id)))throw Error('Copie locale incomplète.');
 if(original[0]!==storage.getItem(n)||original[1]!==storage.getItem(n+':requests'))throw Error('Anciennes opérations modifiées ailleurs. Réessaie.');
 storage.removeItem(n);storage.removeItem(n+':requests'); // encrypted originals removed only after verified copy
 return device;
}
function vaultWithKey(account,name,key,storage){
 const journalName=name+':requests';
 async function loadAt(storageKey,additional){
  const v=storage.getItem(storageKey);if(!v)return [];
  const x=JSON.parse(v);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(x.iv),additionalData:enc.encode(additional)},key,bytes(x.data));
  const list=JSON.parse(dec.decode(plain));if(!Array.isArray(list))throw Error('Journal local invalide.');return list;
 }
 async function saveAt(storageKey,additional,list){
  if(!list.length){storage.removeItem(storageKey);return;}
  const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(additional)},key,enc.encode(JSON.stringify(list)));
  storage.setItem(storageKey,JSON.stringify({iv:hex(iv),data:hex(data)}));
 }
 // Serialize operations in this tab; Web Locks also serializes other tabs where supported.
 let queue=Promise.resolve();
 function atomic(fn){
  if(globalThis.navigator?.locks?.request)return navigator.locks.request(journalName,fn);
  const next=queue.then(fn,fn);queue=next.catch(()=>{});return next;
 }
 async function journal(){const rows=await loadAt(journalName,account+':requests');if(!rows.every(x=>typeof x.key==='string'&&typeof x.id==='string'))throw Error('Journal de requêtes invalide.');return rows;}
 async function drafts(){const list=await loadAt(name,account);if(!list.every(safe))throw Error('Brouillons non valides.');return list;}
 return {
  async snapshot(){return atomic(async()=>({drafts:await drafts(),requests:await journal()}));},
  async merge(snapshot){return atomic(async()=>{
   const currentDrafts=await drafts(),rows=await journal();
   for(const d of snapshot.drafts){
    const existing=currentDrafts.find(x=>x.k===d.k);
    if(existing&&JSON.stringify(canonical(existing))!==JSON.stringify(canonical(d)))throw Error('Conflit de brouillon.');
    if(!existing)currentDrafts.push(d);
   }
   for(const row of snapshot.requests){
    const prior=rows.find(x=>x.key===row.key||x.id===row.id);
    if(prior&&(prior.key!==row.key||prior.id!==row.id))throw Error('Conflit de journal.');
    if(!prior)rows.push(row);
   }
   await saveAt(journalName,account+':requests',rows);
   await saveAt(name,account,currentDrafts);
  });},
  async verify(){await journal();},
  async load(){return drafts();},
  async save(list){if(!list.every(safe))throw Error('Opération interdite hors ligne.');await saveAt(name,account,list);},
  async reserve(op,payload,proposedId){
   const fingerprint=hex(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify([op,canonical(payload)]))));
   return atomic(async()=>{const rows=await journal();const prior=rows.find(x=>x.key===fingerprint);if(prior)return prior.id;
    if(rows.length>=200)throw Error('Trop de requêtes non confirmées. Rapproche les opérations avant de continuer.');
    const id=proposedId||crypto.randomUUID();rows.push({key:fingerprint,id});await saveAt(journalName,account+':requests',rows);return id;
   });
  },
  async complete(id){return atomic(async()=>{const rows=await journal();await saveAt(journalName,account+':requests',rows.filter(x=>x.id!==id));});}
 };
}
