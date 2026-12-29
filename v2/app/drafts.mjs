// Only non-financial drafts are persisted, encrypted with the account password.
// No access tokens, customer identities or financial caches are written to disk.
const enc=new TextEncoder(),dec=new TextDecoder();
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');
const bytes=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
const safe=x=>x&&['lot.receive','inventory.move'].includes(x.op)&&typeof x.k==='string'&&x.d&&typeof x.d==='object';
export async function openDraftVault(account,password,storage=localStorage){
 if(!globalThis.crypto?.subtle)throw Error('Chiffrement local indisponible.');
 const name='stock-phone-v2-drafts:'+account, saltName=name+':salt';
 let salt=storage.getItem(saltName);
 if(!salt){salt=hex(crypto.getRandomValues(new Uint8Array(16)));storage.setItem(saltName,salt);}
 const raw=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:250000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 return {
  async load(){let v=storage.getItem(name);if(!v)return [];let x=JSON.parse(v);let plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(x.iv),additionalData:enc.encode(account)},key,bytes(x.data));let list=JSON.parse(dec.decode(plain));if(!Array.isArray(list)||!list.every(safe))throw Error('Brouillons non valides.');return list;},
  async save(list){if(!list.every(safe))throw Error('Opération interdite hors ligne.');if(!list.length){storage.removeItem(name);return;}const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(account)},key,enc.encode(JSON.stringify(list)));storage.setItem(name,JSON.stringify({iv:hex(iv),data:hex(data)}));}
 };
}
