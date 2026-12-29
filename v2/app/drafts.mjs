// Non-financial payloads and a request-ID journal are encrypted per account.
// The journal stores a fingerprint + ID only, never financial payloads or tokens.
const enc=new TextEncoder(),dec=new TextDecoder();
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');
const bytes=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
const safe=x=>x&&['lot.receive','inventory.move'].includes(x.op)&&typeof x.k==='string'&&x.d&&typeof x.d==='object';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export async function openDraftVault(account,password,storage=localStorage){
 if(!globalThis.crypto?.subtle)throw Error('Chiffrement local indisponible.');
 const name='stock-phone-v2-drafts:'+account, saltName=name+':salt', journalName=name+':requests';
 let salt=storage.getItem(saltName);
 if(!salt){salt=hex(crypto.getRandomValues(new Uint8Array(16)));storage.setItem(saltName,salt);}
 const raw=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:250000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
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
 return {
  async verify(){await journal();},
  async load(){const list=await loadAt(name,account);if(!list.every(safe))throw Error('Brouillons non valides.');return list;},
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
