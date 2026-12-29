// No floating-point accounting. Each displayed line price is a total in the
// selected wallet currency. Partial cash is allocated proportionally, with
// remaining cents assigned by largest remainder, then stable inventory ID.
export function minor(value){
 const m=String(value??'').trim().match(/^(\d+)(?:[.,](\d{1,2}))?$/);
 if(!m)throw Error('Montant invalide (deux décimales maximum).');
 const n=BigInt(m[1])*100n+BigInt((m[2]||'').padEnd(2,'0'));
 if(n>9223372036854775807n)throw Error('Montant trop élevé.');
 return n;
}
export function planCart(lines,received){
 if(!Array.isArray(lines)||lines.length<1||lines.length>100)throw Error('Panier de 1 à 100 articles.');
 const ids=new Set();
 const draft=lines.map(x=>{
  const q=String(x.quantity);
  if(!x.id||ids.has(x.id)||!/^\d+(?:\.\d{1,3})?$/.test(q)||Number(q)<=0||Number(q)>Number(x.remaining)||x.tracking==='serial'&&Number(q)!==1)throw Error('Quantité ou article invalide, ou doublon.');
  ids.add(x.id);
  const price=minor(x.price);if(price<=0n)throw Error('Chaque prix doit être supérieur à zéro.');
  return {inventory_id:x.id,quantity:q,amount_minor:price,warranty:x.warranty||''};
 });
 const total=draft.reduce((sum,x)=>sum+x.amount_minor,0n),paid=minor(received);
 if(paid>total)throw Error('Encaissement supérieur au total.');
 let allocated=0n;
 const parts=draft.map((x,i)=>{const numerator=x.amount_minor*paid;const base=numerator/total;allocated+=base;return {i,base,remainder:numerator%total,id:x.inventory_id};});
 let rem=paid-allocated;
 const sorted=[...parts].sort((a,b)=>a.remainder===b.remainder?a.id.localeCompare(b.id):a.remainder>b.remainder?-1:1);
 for(const x of sorted){if(rem===0n)break;x.base++;rem--;}
 return {total,paid,due:total-paid,lines:draft.map((x,i)=>({...x,amount_minor:x.amount_minor.toString(),paid_minor:parts[i].base.toString()}))};
}
