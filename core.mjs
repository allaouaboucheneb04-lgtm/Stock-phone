import { t, locale } from './language.mjs';
/** Domain rules for IMEI Stock. No network dependencies. */
export function normalizeImei(value) {
  return String(value ?? '').replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/[\s.\-]/g, '');
}
export function isValidImei(value) {
  const digits = normalizeImei(value);
  if (!/^\d{15}$/.test(digits)) return false;
  // Luhn: double digits from the right starting at the second-to-last digit.
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[i]);
    if (i % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
  }
  return sum % 10 === 0;
}
export function extractImeis(raw) {
  const input = String(raw ?? '');
  const matches = [];
  for (const hit of input.matchAll(/(?<!\d)\d{15}(?!\d)/g)) {
    if (isValidImei(hit[0]) && !matches.includes(hit[0])) matches.push(hit[0]);
  }
  return matches;
}
export function money(value, currency = 'CAD') {
  const num = Number(value);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: 2 }).format(Number.isFinite(num) ? num : 0);
}
export const routes = {
  CA_CA: [t('Canada → Canada'), 'CAD', 'CAD'],
  CA_DZ: [t('Canada → Algérie'), 'CAD', 'DZD'],
  DZ_DZ: [t('Algérie → Algérie'), 'DZD', 'DZD']
};
export function physicalCountry(p){
  if(p.status==='transit')return 'transit';
  if(p.physicalCountry==='CA'||p.physicalCountry==='DZ')return p.physicalCountry;
  if(p.route==='DZ_DZ'||(p.route==='CA_DZ'&&p.status==='sold'))return 'DZ';
  if(p.route==='CA_DZ')return 'unknown';
  return 'CA';
}
export function shippingShares(count,amount){
  const cents=Math.round(Number(amount)*100);
  if(!Number.isInteger(count)||count<1||count>150||!Number.isFinite(Number(amount))||Number(amount)<0||!Number.isSafeInteger(cents))throw Error('Frais ou quantité invalides');
  return Array.from({length:count},(_,i)=>(Math.floor(cents/count)+(i<cents%count?1:0))/100);
}
export function trade(p) {
  const [,buy,sell] = routes[p.route || 'CA_CA'];
  if(p.route==='CA_DZ'){
    const settled=p.status==='sold'&&!!p.remittanceId&&Number.isFinite(p.receivedCAD)&&p.receivedCAD>0&&Number(p.remittanceRate)>0;
    const cost=Number(p.purchasePrice||0)+Number(p.shipmentCostCAD||0)+Number(p.priorCostCAD||0)+(settled?Number(p.shipping||0)/p.remittanceRate:0);
    return {buy,sell,transfer:0,cost,costCurrency:'CAD',profit:settled?p.receivedCAD-cost:null,profitCurrency:'CAD',settled};
  }
  const converted=Number(p.purchasePrice||0);
  const transfer=converted*Number(p.transferPct||0)/100;
  const cost=converted+transfer+Number(p.shipping||0);
  return {buy,sell,transfer,cost,costCurrency:sell,profit:Number(p.salePrice||0)-cost,profitCurrency:sell,settled:p.status==='sold'};
}
export function allocateTransfer(phones,amount){
  const total=phones.reduce((n,p)=>n+Number(p.salePrice),0),cents=Math.round(amount*100);
  if(!phones.length||!Number.isFinite(total)||total<=0||!Number.isSafeInteger(cents)||cents<phones.length||phones.some(p=>!Number.isFinite(Number(p.salePrice))||Number(p.salePrice)<=0))throw Error('Montants invalides');
  let used=0,weight=0;
  const shares=phones.map((p,i)=>{weight+=Number(p.salePrice);const next=i===phones.length-1?cents:Math.round(cents*weight/total);const receivedCAD=(next-used)/100;used=next;return {receivedCAD,remittanceRate:total/(cents/100)};});
  if(shares.some(p=>p.receivedCAD<=0))throw Error('Montants invalides');
  return shares;
}
export function tradeError(p) {
  if (!Object.hasOwn(routes, p.route ?? 'CA_CA')) return t('Trajet inconnu.');
  if ([p.purchasePrice,p.salePrice,p.listPrice,p.transferPct,p.shipping,p.shipmentCostCAD,p.priorCostCAD].some(v => !Number.isFinite(Number(v ?? 0)) || Number(v)<0)) return t('Montant ou frais invalide.');
  return '';
}
export function inventorySummary(phones) {
  const costs = {CAD:0, DZD:0}, profits = {CAD:0, DZD:0}, asking = {CAD:0, DZD:0};
  for (const p of phones) {
    const t = trade(p);
    if (p.status === 'sold') { if(t.profit!==null) profits[t.profitCurrency] += t.profit; }
    else { costs[t.costCurrency] += t.cost; asking[t.sell] += Number(p.listPrice || 0); }
  }
  return {
    stock: phones.filter(p => p.status === 'stock').length,
    reserved: phones.filter(p => p.status === 'reserve').length,
    sold: phones.filter(p => p.status === 'sold').length,
    all: phones.length,
    costs, profits, asking,
    costValue: costs.CAD, potentialValue: asking.CAD, realizedProfit: profits.CAD,
  };
}
export function csvEncode(rows) {
  return rows.map(row => row.map(value => {
    const s = String(value ?? '');
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
}
export function validatePhoneDraft(draft, phones, editingId = null) {
  const imei = normalizeImei(draft.imei);
  const imei2 = normalizeImei(draft.imei2);
  if (!isValidImei(imei)) return t('L’IMEI principal doit comporter 15 chiffres avec une clé de contrôle valide.');
  if (imei2 && !isValidImei(imei2)) return t('Le deuxième IMEI est invalide (15 chiffres requis).');
  if (imei2 && imei2 === imei) return t('IMEI 1 et IMEI 2 doivent être différents.');
  if (!String(draft.brand || '').trim() || !String(draft.model || '').trim()) return t('Indique la marque et le modèle.');
  if (Number(draft.purchasePrice) < 0 || Number(draft.listPrice) < 0) return t('Les montants ne peuvent pas être négatifs.');
  if (tradeError(draft)) return tradeError(draft);
  const conflict = phones.find(p => p.id !== editingId && [p.imei, p.imei2].some(existing => existing && [imei, imei2].includes(existing)));
  if (conflict) return t('Cet IMEI existe déjà : ') + ` ${conflict.brand} ${conflict.model} (${conflict.imei}).`;
  return '';
}
export function resolveReceipt(phones,shipmentId,imeis){
  const matches=phones.filter(p=>[p.imei,p.imei2].some(v=>v&&imeis.includes(v)));
  if(matches.length!==1)return {error:matches.length?'ambiguous':'unknown'};
  const phone=matches[0];
  if(phone.shipmentId!==shipmentId)return {error:'other'};
  if(phone.status!=='transit')return {error:phone.arrivedAt?'received':'unavailable'};
  return {phone};
}
