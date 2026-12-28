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
  if(!Number.isInteger(count)||count<1||count>150||!Number.isFinite(Number(amount))||Number(amount)<0||!Number.isSafeInteger(cents))throw Error(t("Frais ou quantité invalides"));
  return Array.from({length:count},(_,i)=>(Math.floor(cents/count)+(i<cents%count?1:0))/100);
}
export function shipmentFees(p){
  return {CAD:Number(p.shipmentCostCAD||0),DZD:Number(p.shipmentCostDZD||0)};
}
export function shipmentCostAtRate(p,rate){
  const fees=shipmentFees(p);
  const r=Number(rate);
  return {cad:fees.CAD+(r>0&&Number.isFinite(r)?fees.DZD/r:0),pendingDZD:r>0&&Number.isFinite(r)?0:fees.DZD};
}
export function trade(p) {
  const [,buy,sell] = routes[p.route || 'CA_CA'];
  const priorDZD=Number(p.priorCostDZD||0),priorRate=Number(p.priorCostDZDRate||0);
  const feeReview=Object.keys(p.legacyFeeReview||{}).length>0;
  const fixedPriorCAD=priorRate>0?priorDZD/priorRate:0;
  if(p.route==='CA_DZ'){
    const settled=p.status==='sold'&&!!p.remittanceId&&Number.isFinite(p.receivedCAD)&&p.receivedCAD>0&&Number(p.remittanceRate)>0;
    const shipment=shipmentCostAtRate(p,settled?p.remittanceRate:0);
    const cost=Number(p.purchasePrice||0)+shipment.cad+Number(p.priorCostCAD||0)+(settled?Number(p.shipping||0)/p.remittanceRate:0)+fixedPriorCAD+(settled&&!priorRate?priorDZD/p.remittanceRate:0);
    return {buy,sell,transfer:0,cost,costCurrency:'CAD',profit:settled&&!feeReview?p.receivedCAD-cost:null,profitCurrency:'CAD',settled:settled&&!feeReview,feeReview,pendingShipmentDZD:shipment.pendingDZD+(!settled&&!priorRate?priorDZD:0)+(!settled?Number(p.shipping||0):0)};
  }
  const converted=Number(p.purchasePrice||0);
  const transfer=converted*Number(p.transferPct||0)/100;
  const pending= sell==='CAD'&&!priorRate?priorDZD:0;
  const cost=converted+transfer+Number(p.shipping||0)+(sell==='CAD'?fixedPriorCAD+Number(p.priorCostCAD||0):priorDZD);
  return {buy,sell,transfer,cost,costCurrency:sell,profit:pending||feeReview?null:Number(p.salePrice||0)-cost,profitCurrency:sell,settled:p.status==='sold'&&!pending&&!feeReview,feeReview,pendingShipmentDZD:pending};
}
export function allocateTransfer(phones,amount){
  const total=phones.reduce((n,p)=>n+Number(p.salePrice),0),cents=Math.round(amount*100);
  if(!phones.length||!Number.isFinite(total)||total<=0||!Number.isSafeInteger(cents)||cents<phones.length||phones.some(p=>!Number.isFinite(Number(p.salePrice))||Number(p.salePrice)<=0))throw Error(t("Montants invalides"));
  let used=0,weight=0;
  const shares=phones.map((p,i)=>{weight+=Number(p.salePrice);const next=i===phones.length-1?cents:Math.round(cents*weight/total);const receivedCAD=(next-used)/100;used=next;return {receivedCAD,remittanceRate:total/(cents/100)};});
  if(shares.some(p=>p.receivedCAD<=0))throw Error(t("Montants invalides"));
  return shares;
}
export function tradeError(p) {
  if (!Object.hasOwn(routes, p.route ?? 'CA_CA')) return t('Trajet inconnu.');
  if ([p.purchasePrice,p.salePrice,p.listPrice,p.transferPct,p.shipping,p.shipmentCostCAD,p.shipmentCostDZD,p.priorCostCAD,p.priorCostDZD,p.priorCostDZDRate].some(v => !Number.isFinite(Number(v ?? 0)) || Number(v)<0)) return t('Montant ou frais invalide.');
  return '';
}
// A missing margin is not a zero profit. Keep invoiced sales in their original currency.
export function saleMargin(p){
  if(p.status!=='sold')return null;
  const t=trade(p),sale=Number(p.salePrice),purchase=Number(p.purchasePrice);
  const saleKnown=Number.isFinite(sale)&&sale>0;
  let reason='';
  if(!saleKnown)reason='sale-price';
  else if(!Number.isFinite(purchase)||purchase<=0)reason='purchase-price';
  else if(t.feeReview)reason='fee-review';
  else if(p.route==='CA_DZ'&&!t.settled)reason='remittance';
  else if(t.profit===null)reason='conversion';
  else if(!Number.isFinite(t.profit))reason='invalid';
  return {currency:t.profitCurrency,saleCurrency:t.sell,sale:saleKnown?sale:null,profit:reason?null:t.profit,reason};
}
export function salesMarginOverview(phones){
  const bucket=()=>({CAD:0,DZD:0});
  const out={sold:0,calculated:0,pending:0,profit:bucket(),calculatedByCurrency:bucket(),pendingByCurrency:bucket(),pendingSales:bucket(),reasons:{},display:{CAD:null,DZD:null}};
  for(const p of phones){
    const m=saleMargin(p);if(!m)continue;out.sold++;
    if(m.profit!==null){out.calculated++;out.calculatedByCurrency[m.currency]++;out.profit[m.currency]+=m.profit;}
    else{out.pending++;out.pendingByCurrency[m.currency]++;out.reasons[m.reason]=(out.reasons[m.reason]||0)+1;if(m.sale!==null)out.pendingSales[m.saleCurrency]+=m.sale;}
  }
  for(const c of ['CAD','DZD'])if(out.calculatedByCurrency[c])out.display[c]=out.profit[c];
  return out;
}
// Estimate a not-yet-remitted export using the current weighted FX.
// This is a valuation ONLY: never create a receipt, transfer or payment.
export function estimatedSaleMargin(p,quote){
  const m=saleMargin(p);
  if(m?.reason!=='remittance'||p.remittanceId||!quote||!Number.isFinite(quote.rate)||quote.rate<=0||quote.rate>10000)return null;
  const t=trade(p),cost=t.cost+t.pendingShipmentDZD/quote.rate;
  const estimate=m.sale/quote.rate-cost;
  if(!Number.isFinite(estimate)||!Number.isFinite(cost)||cost<=0)return null;
  return {profit:estimate,currency:'CAD',cost,rate:quote.rate,source:quote.source,partnerId:quote.partnerId||''};
}
// Native margins stay unchanged; equivalent totals are a separate presentation.
export function estimatedSalesMarginOverview(phones,rateFor=()=>null){
  const actual=salesMarginOverview(phones),projected={CAD:0,DZD:0},counts={CAD:0,DZD:0},rates=new Map();let estimated=0,initial=0,noRate=0;
  const equivalent={CAD:0,DZD:0},equivalentCounts={CAD:0,DZD:0};
  const validRate=r=>Number.isFinite(r)&&r>0&&r<=10000;
  function addEquivalent(m,r){
    const other=m.currency==='CAD'?'DZD':'CAD';
    equivalent[m.currency]+=m.profit;equivalentCounts[m.currency]++;
    if(validRate(r)){
      const amount=m.currency==='CAD'?m.profit*r:m.profit/r;
      if(Number.isFinite(amount)){equivalent[other]+=amount;equivalentCounts[other]++;}
    }
  }
  for(const p of phones){
    const m=saleMargin(p);if(!m)continue;
    if(m.profit!==null){
      // Never revalue a confirmed export's realised CAD profit with a new rate.
      const historical=Number(p.remittanceRate);
      addEquivalent(m,p.route==='CA_DZ'&&p.remittanceId?(validRate(historical)?historical:null):rateFor(p)?.rate);
      continue;
    }
    const quote=m.reason==='remittance'&&!p.remittanceId?rateFor(p):null;
    if(m.reason==='remittance'&&!p.remittanceId&&!quote)noRate++;
    const e=estimatedSaleMargin(p,quote);if(!e)continue;
    estimated++;projected[e.currency]+=e.profit;counts[e.currency]++;addEquivalent(e,e.rate);
    if(e.source==='partner-initial')initial++;
    const key=e.source+':'+e.partnerId;
    const group=rates.get(key)||{...e,count:0};group.count++;rates.set(key,group);
  }
  const totalDisplay={CAD:null,DZD:null},pendingDisplay={CAD:null,DZD:null},equivalentDisplay={CAD:null,DZD:null};
  for(const c of ['CAD','DZD']){
    if(counts[c])pendingDisplay[c]=projected[c];
    if(counts[c]||actual.calculatedByCurrency[c])totalDisplay[c]=actual.profit[c]+projected[c];
    if(equivalentCounts[c])equivalentDisplay[c]=equivalent[c];
  }
  return {actual,estimated,initial,noRate,unavailable:actual.pending-estimated,totalDisplay,pendingDisplay,equivalentDisplay,equivalentCounts,rates:[...rates.values()]};
}
export function inventorySummary(phones) {
  const margins=salesMarginOverview(phones);
  const costs = {CAD:0, DZD:0}, profits = margins.profit, asking = {CAD:0, DZD:0};
  for (const p of phones) {
    const t = trade(p);
    if (p.status !== 'sold') { costs[t.costCurrency] += t.cost; if(t.pendingShipmentDZD)costs.DZD+=t.pendingShipmentDZD; asking[t.sell] += Number(p.listPrice || 0); }
  }
  return {
    stock: phones.filter(p => p.status === 'stock').length,
    reserved: phones.filter(p => p.status === 'reserve').length,
    sold: phones.filter(p => p.status === 'sold').length,
    all: phones.length,
    costs, profits, asking, margins,
    costValue: costs.CAD, potentialValue: asking.CAD, realizedProfit: profits.CAD,
  };
}
/** Stock overview: purchases and asking prices stay in their own currencies. */
export function stockOverview(scoped, transitOnly=false){
  const result={count:0,available:0,reserved:0,buy:{CAD:0,DZD:0},sell:{CAD:0,DZD:0},buyCurrencies:[],sellCurrencies:[],missingBuy:0,missingSell:0};
  for(const p of scoped){
    if(transitOnly?p.status!=='transit':!['stock','reserve'].includes(p.status))continue;
    result.count++;if(p.status==='stock')result.available++;if(p.status==='reserve')result.reserved++;
    const [,buy,sell]=routes[p.route||'CA_CA'];
    for(const [key,cur,field,missing] of [['buy',buy,'purchasePrice','missingBuy'],['sell',sell,'listPrice','missingSell']]){
      const currencies=result[key+'Currencies'];if(!currencies.includes(cur))currencies.push(cur);
      const value=Number(key==='sell'&&p.status==='reserve'&&p.customerOrderId&&Number.isSafeInteger(p.customerTotalCents)?p.customerTotalCents/100:p[field]);if(Number.isFinite(value)&&value>0)result[key][cur]+=value;else result[missing]++;
    }
  }
  return result;
}
const stockSearchText=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();
export const stockModel=p=>[p.brand,p.model].filter(Boolean).join(' ');
export function filterStock(scoped, filters={}){
  const {routeFilter='',filter='all',brand='',stockModelFilter='',stockCapacity='',stockCondition='',query='',stockSort='recent'}=filters;
  const terms=stockSearchText(query).split(/\s+/).filter(Boolean);
  const out=scoped.filter(p=>{
    if((routeFilter&&(p.route||'CA_CA')!==routeFilter)||(filter!=='all'&&p.status!==filter)||(brand&&p.brand!==brand)||(stockModelFilter&&stockModel(p)!==stockModelFilter)||(stockCapacity&&p.capacity!==stockCapacity)||(stockCondition&&p.condition!==stockCondition))return false;
    const full=stockSearchText([p.imei,p.imei2,p.brand,p.model,p.capacity,p.color,p.serial,p.supplier,p.location,p.clientSearchName,p.partnerSearchName].join(' '));
    return terms.every(term=>full.includes(term))||(/^\d[\d\s.-]+$/.test(query.trim())&&[p.imei,p.imei2].some(v=>String(v||'').includes(normalizeImei(query))));
  });
  const byDate=(a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''));
  return out.sort(stockSort==='model'?(a,b)=>stockModel(a).localeCompare(stockModel(b),'fr',{numeric:true,sensitivity:'base'})||byDate(a,b):stockSort==='oldest'?(a,b)=>byDate(b,a):byDate);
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

export function cashDay(at,country){
  const d=new Date(at);if(!Number.isFinite(d.getTime()))return '';
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:country==='DZ'?'Africa/Algiers':'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
  const fields=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return fields.year+'-'+fields.month+'-'+fields.day;
}
export function cashFigures(events,country,day){
  const rows=events.filter(e=>e.type==='cash'&&e.cashCountry===country&&['in','out'].includes(e.cashDirection)&&Number.isFinite(e.cashAmount)&&(e.cashDay||cashDay(e.at,country))<=day);
  const sum=(items,direction)=>items.filter(e=>e.cashDirection===direction).reduce((n,e)=>n+Math.round(e.cashAmount*100),0)/100;
  const today=rows.filter(e=>(e.cashDay||cashDay(e.at,country))===day);
  const old=rows.filter(e=>(e.cashDay||cashDay(e.at,country))<day);
  const opening=sum(old,'in')-sum(old,'out'),income=sum(today,'in'),expense=sum(today,'out');
  return {opening,income,expense,expected:Math.round((opening+income-expense)*100)/100,count:today.length};
}
export function canAccess(member,key){
  if(!member)return false;
  if(member.role==='employee')return key==='sales'&&(!Array.isArray(member.permissions)||member.permissions.includes('sales'));
  if(member.role!=='admin')return false;
  return !Array.isArray(member.permissions)||member.permissions.includes(key);
}
export function supplierDirectory(events,phones){
  const map=new Map();
  for(const e of events.filter(e=>e.type==='supplier'&&e.supplierId).sort((a,b)=>String(a.at).localeCompare(String(b.at))))map.set(e.supplierId,e);
  const norm=name=>String(name||'').trim().toLocaleLowerCase('fr');
  const known=new Set([...map.values()].flatMap(e=>[e.supplierName,...(e.supplierAliases||[])]).map(norm));
  const names=new Map();
  for(const p of phones)if(p.supplier&&norm(p.supplier)&&!known.has(norm(p.supplier)))names.set(norm(p.supplier),p.supplier.trim());
  return [...map.values(),...[...names].map(([key,name])=>({supplierId:'',supplierName:name,supplierAliases:[],legacy:true,legacyKey:key}))].sort((a,b)=>a.supplierName.localeCompare(b.supplierName,'fr'));
}

export function shipmentRecords(events){
  const groups=new Map(), corrections=new Map(), cancelled=new Set();
  for(const e of events){
    if(!e.shipmentId||!e.phoneId)continue;
    if(e.shipmentPhase==='sent'){
      const g=groups.get(e.shipmentId)||{id:e.shipmentId,carrier:e.carrier,at:e.at,sent:new Map()};
      g.sent.set(e.phoneId,e);groups.set(g.id,g);
    }else if(e.shipmentPhase==='cancelled'){
      cancelled.add(e.shipmentId+'|'+e.phoneId);
    }else if(e.shipmentPhase==='fee_corrected'){
      const k=e.shipmentId+'|'+e.phoneId,prev=corrections.get(k);
      if(!prev||String(e.at)>String(prev.at)||(e.at===prev.at&&String(e.id)>String(prev.id)))corrections.set(k,e);
    }
  }
  return [...groups.values()].map(g=>{
    const sent=[...g.sent.values()].filter(e=>!cancelled.has(g.id+'|'+e.phoneId)).sort((a,b)=>String(a.phoneId).localeCompare(String(b.phoneId)));
    const fees=sent.map(e=>corrections.get(g.id+'|'+e.phoneId)||e);
    const cad=fees.reduce((n,e)=>n+Math.round(Number(e.shipmentCostCAD||0)*100),0)/100;
    const dzd=fees.reduce((n,e)=>n+Math.round(Number(e.shipmentCostDZD||0)*100),0)/100;
    return {id:g.id,carrier:g.carrier,at:g.at,phoneIds:sent.map(e=>e.phoneId),imeis:sent.map(e=>e.imei),count:sent.length,cancelledCount:g.sent.size-sent.length,originalCount:g.sent.size,shipmentCostCAD:cad,shipmentCostDZD:dzd,shipmentCurrency:fees[0]?.shipmentCurrency||(dzd?'DZD':'CAD'),correctedAt:fees.filter(e=>e.shipmentPhase==='fee_corrected').map(e=>e.at).sort().pop()||''};
  }).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
}
export function feeCorrectionPlan(phones,group,amount,currency){
  if(!group||!['CAD','DZD'].includes(currency)||!group.phoneIds?.length||String(amount).trim()===''||!Number.isFinite(Number(amount))||Number(amount)<0)throw Error(t("Montant ou devise invalide."));
  const byId=new Map(phones.map(p=>[p.id,p]));
  const members=group.phoneIds.map(id=>byId.get(id));
  if(members.some(p=>!p||p.shipmentId!==group.id||p.route!=='CA_DZ'))throw Error(t("Lot incomplet : au moins une fiche a été supprimée ou déplacée."));
  const shares=shippingShares(members.length,amount);
  return members.map((p,i)=>({phone:p,shipmentCostCAD:currency==='CAD'?shares[i]:0,shipmentCostDZD:currency==='DZD'?shares[i]:0,shipmentCurrency:currency}));
}

export function correctionRoute(phone,choice){
  if(!phone||!choice)return {route:phone?.route||'CA_CA',country:phone?.physicalCountry||'',changed:false};
  if(phone.shipmentId||!['stock','reserve'].includes(phone.status)||phone.remittanceId||phone.remittanceBatchId)throw Error('Location locked');
  const route=choice;
  if(!['CA_CA','CA_DZ','DZ_DZ'].includes(route))throw Error('Invalid route');
  const old=phone.route||'CA_CA',country=route.endsWith('_DZ')?'DZ':'CA';
  if(old.slice(0,2)!==route.slice(0,2)&&Number(phone.priorCostCAD||0))throw Error('Prior fees');
  if(old.slice(-2)!==route.slice(-2)&&Number(phone.shipping||0))throw Error('Prior fees');
  return {route,country,changed:old!==route||phone.physicalCountry!==country,changeBuy:old.slice(0,2)!==route.slice(0,2),changeSell:old.slice(-2)!==route.slice(-2)};
}

// Accept amounts saved as numbers or older formatted text; never discard an uncertain value.
export function legacyFeeAmount(value){
  if(value==null||value==='')return 0;
  if(typeof value==='number')return Number.isFinite(value)&&value>=0?value:null;
  if(typeof value!=='string')return null;
  const text=value.trim().replace(/[\s\u00a0\u202f]/g,'').replace(/(?:CAD|DZD|DA|\$CA|\$)$/i,'');
  if(!text)return null;
  if(!/^\d+(?:[.,]\d{1,2})?$/.test(text))return null;
  const n=Number(text.replace(',','.'));return Number.isFinite(n)&&n>=0?n:null;
}
export function transitCorrection(phone,lotId,target,actorCountry,now,note,verifiedImei=''){
  if(!phone||phone.status!=='transit'||phone.shipmentId!==lotId||phone.remittanceId||phone.remittanceBatchId||!['CA','DZ'].includes(target)||target!==actorCountry||!note.trim())throw Error('invalid');
  if(target==='DZ'){
    if(![phone.imei,phone.imei2].filter(Boolean).includes(verifiedImei))throw Error('imei');
    return {...phone,status:'stock',physicalCountry:'DZ',arrivedAt:now,receiptCheckedAt:now,receiptScannedImei:verifiedImei,receiptIssue:'',receiptNote:note,updatedAt:now};
  }
  if(phone.route!=='CA_DZ')throw Error('invalid');
  const oldShipping=legacyFeeAmount(phone.shipping),oldCAD=legacyFeeAmount(phone.priorCostCAD),oldDZD=legacyFeeAmount(phone.priorCostDZD);
  const review={...(phone.legacyFeeReview||{})};
  for(const [key,value] of [['shipping',oldShipping],['priorCostCAD',oldCAD],['priorCostDZD',oldDZD]])if(value===null)review[key]=String(phone[key]);
  const priorRate=oldShipping===0?legacyFeeAmount(phone.priorCostDZDRate)||0:0;
  const result={...phone,status:'stock',physicalCountry:'CA',route:'CA_CA',rate:1,shipping:oldCAD??0,priorCostCAD:0,priorCostDZD:(oldShipping??0)+(oldDZD??0),priorCostDZDRate:priorRate,legacyFeeReview:review,transferPct:0,listPrice:0,shipmentCostCAD:0,shipmentCostDZD:0,updatedAt:now};
  for(const key of ['shipmentId','shipmentCurrency','carrier','shippedAt','arrivedAt','receiptCheckedAt','receiptCheckedBy','receiptCheckedEmail','receiptScannedImei','receiptIssue','receiptNote'])delete result[key];
  return result;
}

export function bulkTransitPlan(phones,selection,lotId,target,actorCountry,now,note){
  if(!Array.isArray(selection)||!selection.length||selection.length>150||new Set(selection.map(s=>s.id)).size!==selection.length)throw Error('selection');
  const byId=new Map(phones.map(p=>[p.id,p]));
  return selection.map(s=>{
    const p=byId.get(s.id);
    if(!p||p.updatedAt!==s.updatedAt||p.imei!==s.imei||p.imei2!==s.imei2)throw Error('changed');
    return {previous:p,phone:transitCorrection(p,lotId,target,actorCountry,now,note,s.verifiedImei||'')};
  });
}

export function cashReversal(original,country,at,note,actorUid,actorEmail){
  if(!original||original.source==='customer'||original.type!=='cash'||original.cashCountry!==country||!['in','out'].includes(original.cashDirection)||!Number.isFinite(original.cashAmount)||original.cashAmount<=0||original.reversesCashId||!String(note||'').trim())throw Error('invalid-cash-reversal');
  return {id:'cash-reverse-'+original.id,type:'cash',at,cashCountry:country,cashDay:cashDay(at,country),cashDirection:original.cashDirection==='in'?'out':'in',cashAmount:original.cashAmount,summary:String(note).trim(),reversesCashId:original.id,originalCashSummary:original.summary||'',actorUid,actorEmail,brand:'',model:'',imei:''};
}
export function reverseTransfer(phone,stage,now){
  if(phone.status!=='sold'||phone.route!=='CA_DZ'||(stage==='received'?!phone.remittanceId:!phone.remittanceBatchId||phone.remittanceId))throw Error('invalid-transfer');
  const next={...phone,updatedAt:now};
  for(const key of ['remittanceId','remittanceAt','remittanceReceivedBy','receivedCAD','remittanceRate'])delete next[key];
  if(stage==='sent')for(const key of ['remittanceBatchId','remittanceSentAt','remittanceSentBy','remittanceReference'])delete next[key];
  return next;
}

export function expectedPurchaseRows(rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>150)throw Error('invalid-list');
  const seen=new Set();
  return rows.map(row=>{
    const imei=normalizeImei(row.imei),imei2=normalizeImei(row.imei2||'');
    for(const id of [imei,imei2].filter(Boolean)){if(!isValidImei(id))throw Error('invalid-imei');if(seen.has(id))throw Error('duplicate-imei');seen.add(id);}
    if(!isValidImei(imei))throw Error('invalid-imei');
    return {imei,imei2,brand:String(row.brand||'').trim().slice(0,80),model:String(row.model||'').trim().slice(0,120),capacity:String(row.capacity||'').trim().slice(0,40),color:String(row.color||'').trim().slice(0,60)};
  });
}
export function purchaseCheckResult(batch,events,scanned){
  const ids=[...new Set(scanned.map(normalizeImei).filter(isValidImei))];
  const matches=batch.expectedPhones.filter(p=>[p.imei,p.imei2].some(id=>id&&ids.includes(id)));
  if(!matches.length)return {status:'unknown'};
  if(matches.length!==1)return {status:'ambiguous'};
  const phone=matches[0],previous=events.filter(e=>e.type==='purchase_check'&&e.purchaseBatchId===batch.id&&e.expectedImei===phone.imei).sort((a,b)=>String(b.at).localeCompare(String(a.at))||String(b.id).localeCompare(String(a.id)))[0];
  return {status:previous?.checkOutcome==='ok'?'duplicate':'matched',phone,previous};
}
export function purchaseProgress(batch,events){
  const last=new Map();
  for(const e of events.filter(e=>e.type==='purchase_check'&&e.purchaseBatchId===batch.id&&e.expectedImei).sort((a,b)=>String(a.at).localeCompare(String(b.at))||String(a.id).localeCompare(String(b.id))))last.set(e.expectedImei,e);
  return batch.expectedPhones.map(phone=>({phone,check:last.get(phone.imei),status:last.get(phone.imei)?.checkOutcome||'pending'}));
}

export function handoffEligible(p){
  return !!p&&p.status==='stock'&&physicalCountry(p)==='CA'&&['CA_CA','CA_DZ'].includes(p.route||'CA_CA')&&!p.remittanceId&&!p.remittanceBatchId;
}
export function handoffMatch(phones,selected,checked,imeis){
  const valid=[...new Set(imeis.map(normalizeImei).filter(isValidImei))];
  const matches=phones.filter(p=>[p.imei,p.imei2].some(v=>v&&valid.includes(v)));
  if(matches.length!==1)return {status:matches.length?'ambiguous':'unknown'};
  const phone=matches[0];
  if(!selected.includes(phone.id))return {status:'other',phone};
  if(!handoffEligible(phone))return {status:'unavailable',phone};
  if(checked.some(c=>c.id===phone.id))return {status:'duplicate',phone};
  return {status:'matched',phone,imei:valid.find(v=>v===phone.imei||v===phone.imei2)};
}
export function validateHandoff(phones,ids,checked){
  if(!ids.length||ids.length>150||new Set(ids).size!==ids.length)throw Error('selection');
  const map=new Map(phones.map(p=>[p.id,p])),checks=new Map(checked.map(c=>[c.id,c]));
  return ids.map(id=>{
    const p=map.get(id),check=checks.get(id);
    if(!handoffEligible(p))throw Error('unavailable');
    if(!check||!isValidImei(check.imei)||![p.imei,p.imei2].includes(check.imei))throw Error('unchecked');
    if(check.updatedAt!==(p.updatedAt||'')||check.expectedImei!==p.imei||check.expectedImei2!==(p.imei2||''))throw Error('changed');
    if(!check.at||!Number.isFinite(Date.parse(check.at)))throw Error('unchecked');
    return {phone:p,check};
  });
}

/** A human confirmation of receipt is not an IMEI scan. */
export function manualReceiptSnapshot(p){
  return {id:p.id,shipmentId:p.shipmentId,status:p.status,imei:p.imei,imei2:p.imei2||'',updatedAt:p.updatedAt||'',receiptIssue:p.receiptIssue||''};
}
export function planManualReceipt(phone,request,actor,now,eventId){
  if(actor?.role!=='admin'||actor.workCountry!=='DZ'||!actor.uid)throw Error('receipt-manual-access');
  if(!phone?.id||!request?.lotId||!request.snapshot||phone.status!=='transit'||phone.shipmentId!==request.lotId||phone.remittanceId||phone.remittanceBatchId)throw Error('receipt-manual-changed');
  const actual=manualReceiptSnapshot(phone);
  if(Object.keys(actual).some(key=>actual[key]!==request.snapshot[key]))throw Error('receipt-manual-changed');
  if(!eventId||!Number.isFinite(Date.parse(now)))throw Error('receipt-manual-invalid');
  const note=String(request.note||'').trim().slice(0,500);
  if(phone.receiptIssue&&!note)throw Error('receipt-manual-issue');
  const receiptNote='Réception déclarée manuellement, sans scan IMEI / استلام مؤكد يدويًا دون مسح IMEI'+(note?' · '+note:'');
  const details={receiptCheckMode:'manual_selection',receiptCheckedAt:now,receiptCheckedBy:actor.uid,receiptCheckedEmail:actor.email||'',receiptScannedImei:'',receiptIssue:'',receiptNote};
  return {phone:{...phone,...details,status:'stock',physicalCountry:'DZ',arrivedAt:now,updatedAt:now},event:{
    id:eventId,phoneId:phone.id,type:'modification',at:now,brand:phone.brand||'',model:phone.model||'',imei:phone.imei||'',shipmentId:request.lotId,shipmentPhase:'received',
    summary:'Réception manuelle confirmée en Algérie (sans scan) / تم تأكيد الاستلام يدويًا في الجزائر دون مسح',...details,actorUid:actor.uid,actorEmail:actor.email||'',
    ...(phone.receiptIssue?{previousReceiptIssue:phone.receiptIssue,correctionReason:note}:{})
  }};
}

export function planLocalScanBatch(origin,scopeId,jobs,fresh,actor,confirmedAt,batchId){
  if(!['purchase-check','shipment-receipt'].includes(origin)||!scopeId||!Array.isArray(jobs)||!jobs.length||jobs.length>150)throw Error('invalid-batch');
  const purchase=origin==='purchase-check';
  if(actor.role!=='admin'||actor.workCountry!==(purchase?'CA':'DZ'))throw Error('access');
  const batch=purchase?fresh.events.find(e=>e.id===scopeId&&e.type==='purchase_checklist'):null;
  if(purchase&&!batch||!purchase&&!fresh.phones.some(p=>p.shipmentId===scopeId)&&!fresh.events.some(e=>e.shipmentId===scopeId&&e.shipmentPhase==='sent'))throw Error('missing-batch');
  const changes=[],events=[],seen=new Set();
  const actorInfo={actorUid:actor.uid,actorEmail:actor.email||''};
  const issueNote='Correspondance IMEI automatique ; état physique non contrôlé / مطابقة IMEI تلقائية؛ الحالة المادية غير مفحوصة';
  for(const [i,job] of jobs.entries()){
    const ids=[...new Set((job.ids||[]).map(normalizeImei).filter(isValidImei))].slice(0,2);
    if(!ids.length||!['ok','error'].includes(job.kind)||!Number.isFinite(Date.parse(job.at)))throw Error('invalid-batch');
    const match=purchase?purchaseCheckResult(batch,fresh.events,ids):resolveReceipt(fresh.phones,scopeId,ids);
    const p=match.phone,reason=purchase?match.status:match.error||(p.receiptIssue?'physical_issue':'matched');
    const identity=purchase?p?.imei||'':p?.id||'';
    if(reason!==job.status||identity!==(job.identity||'')||(job.kind==='ok')!==(reason==='matched'))throw Error('scan-changed');
    if(!purchase&&job.kind==='ok'&&(p.updatedAt||'')!==job.updatedAt)throw Error('scan-changed');
    if(purchase&&job.kind==='ok'&&job.expectedFingerprint!==JSON.stringify(p))throw Error('scan-changed');
    const key=job.kind==='ok'?'phone:'+identity:'issue:'+ids.slice().sort().join('/');
    if(seen.has(key))throw Error('duplicate');seen.add(key);
    const base={id:batchId+'-'+i,at:confirmedAt,scanAt:job.at,scanBatchId:batchId,imei:ids[0],scannedImeis:ids,brand:p?.brand||'',model:p?.model||'',...actorInfo};
    if(purchase){
      events.push({...base,type:'purchase_check',purchaseBatchId:scopeId,expectedImei:p?.imei||'',checkOutcome:job.kind==='ok'?'ok':'issue',checkMode:'imei_only',matchStatus:reason,checkNote:job.kind==='ok'?issueNote:'IMEI non conforme / IMEI غير مطابق · '+reason,summary:job.kind==='ok'?'Achat : IMEI conforme / شراء: IMEI مطابق':'Anomalie achat / مشكلة شراء · '+reason});
    }else if(job.kind==='ok'){
      const scanned=ids.find(v=>[p.imei,p.imei2].includes(v));
      const details={receiptCheckedAt:job.at,receiptCheckedBy:actor.uid,receiptCheckedEmail:actor.email||'',receiptScannedImei:scanned,receiptIssue:'',receiptNote:issueNote,receiptCheckMode:'imei_only'};
      changes.push({phone:{...p,...details,status:'stock',physicalCountry:'DZ',arrivedAt:confirmedAt,updatedAt:confirmedAt},event:{...base,type:'modification',phoneId:p.id,imei:p.imei,shipmentId:scopeId,shipmentPhase:'received',summary:'Réception IMEI confirmée / تأكيد استلام IMEI',...details}});
    }else{
      events.push({...base,type:'delivery_check',shipmentId:scopeId,checkOutcome:'issue',matchStatus:reason,summary:'Anomalie livraison / مشكلة التسليم · '+reason});
    }
  }
  return {changes,events,marker:{id:batchId,type:'scan_batch',at:confirmedAt,summary:'Contrôle groupé confirmé / تأكيد الفحص الجماعي',origin,scopeId,count:jobs.length,accepted:changes.length+(purchase?events.filter(e=>e.checkOutcome==='ok').length:0),imei:'',brand:'',model:'',...actorInfo}};
}

export function editableCostFields(old,values,route){
  old=old||{};const out={};
  for(const key of ['shipping','transferPct','priorCostCAD','priorCostDZD','priorCostDZDRate','shipmentCostCAD','shipmentCostDZD']){
    if(!Object.hasOwn(values,key)){if(Object.hasOwn(old,key))out[key]=old[key];continue;}
    const raw=String(values[key]??'').trim(),n=Number(raw||0);
    if(!raw&&key!=='priorCostDZDRate'||!Number.isFinite(n)||n<0||key!=='priorCostDZDRate'&&Math.abs(n*100-Math.round(n*100))>1e-6)throw Error('cost-invalid');
    if(key.startsWith('shipmentCost')&&!old.shipmentId)throw Error('shipment');
    out[key]=key==='priorCostDZDRate'?n:Math.round(n*100)/100;
  }
  if(route==='CA_DZ')out.transferPct=0;
  if(old.shipmentId){const cad=Number(out.shipmentCostCAD||0),dzd=Number(out.shipmentCostDZD||0);out.shipmentCurrency=dzd&&!cad?'DZD':cad&&!dzd?'CAD':old.shipmentCurrency||'CAD';}
  if(Number(out.priorCostDZD)===0)out.priorCostDZDRate=0;
  return out;
}

const providerKeys={
 brand:['brand','manufacturer','make'],model:['model','devicemodel','modelname','productname','productdescription','devicename','modeldescription','device','productmodel','modelnumber'],
 capacity:['capacity','storage','memory','storagecapacity','memorycapacity','devicestorage','devicecapacity'],color:['color','colour','devicecolor','devicecolour'],serial:['serial','serialnumber','sn'],imei:['imei','imei1','imeinumber'],imei2:['imei2','secondaryimei','imei2number','digitalimei'],
 icloud:['findmyiphone','findmy','fmi','fmip','icloud','icloudstatus','activationlock','activationlockstatus','fmionoff','fmistatus','findmyiphonestatus','findmystatus','icloudlock','icloudlockstatus'],blacklist:['blacklist','blackliststatus','blacklisted','gsma','gsmablackliststatus','blacklistcheck','gsmablacklist','loststolenstatus'],sim:['simlock','simlockstatus','carrierlock','networklock','simlocked','networklockstatus','carrierlockstatus'],carrier:['carrier','originalcarrier','lockedcarrier','network','soldby','carriername'],mdm:['mdm','mdmstatus','mdmlock','mdmlockstatus'],activation:['activationstatus','activated','activation'],warranty:['warranty','warrantystatus','warrantyexpiry','warrantyexpiration','coverage','servicecoverage','warrantycoverage'],purchaseDate:['purchasedate','estimatedpurchasedate'],purchaseCountry:['purchasecountry','countryofpurchase'],replacement:['replacedstatus','replacementstatus','replaced'],refurbished:['refurbished','refurbishedstatus']
};
export function parseProviderDetails(object,report=''){
 const result={},keys=new Map(Object.entries(providerKeys).flatMap(([field,aliases])=>aliases.map(alias=>[alias,field])));
 function add(key,value){
  const field=keys.get(String(key).toLowerCase().replace(/[^a-z0-9]/g,''));
  if(!field||typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')return;
  const v=String(value).trim().slice(0,300);
  if(!v||/^(unknown|n\/a|null|undefined|not available|non vérifié|not checked|no data|-)$/i.test(v))return;
  if(field==='imei'||field==='imei2'){if(!isValidImei(normalizeImei(v)))return;result[field]=normalizeImei(v);return;}
  if(!Object.hasOwn(result,field))result[field]=v;
 }
 function walk(value,depth=0){if(!value||typeof value!=='object'||depth>5)return;for(const [key,v] of Object.entries(value).slice(0,100)){if(v&&typeof v==='object')walk(v,depth+1);else add(key,v);}}
 walk(object);
 const raw=String(report||'').slice(0,16000).replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ');try{walk(JSON.parse(raw));}catch{}
 for(const line of raw.split(/\r?\n/)){const m=line.match(/^\s*([^:]{1,65}):\s*(.+)$/);if(m)add(m[1],m[2]);}
 // Certains rapports incluent la capacité et la couleur dans la description
 // commerciale. Ne les extraire que si elles figurent dans le texte reçu.
 if(result.model){
  const model=result.model;
  if(!result.brand&&/\b(?:iPhone|iPad|iPod|Apple Watch)\b/i.test(model))result.brand='Apple';
  const capacity=model.match(/(?<!\d)(\d{1,4})\s*(GB|TB|GO|TO)\b/i);
  if(!result.capacity&&capacity)result.capacity=capacity[1]+' '+capacity[2].toUpperCase();
  const color=model.match(/\b(?:deep purple|space black|space gray|space grey|midnight green|pacific blue|sierra blue|alpine green|natural titanium|black titanium|white titanium|blue titanium|desert titanium|rose gold|jet black|product red|midnight|starlight|silver|gold|black|white|blue|green|pink|purple|yellow|red|orange|teal)\b/i);
  if(!result.color&&color)result.color=color[0];
 }
 return result;
}

// Bulk pricing is deliberately limited to physical, unsold, untransferred stock.
export const BULK_PRICE_LIMIT=150;
export function bulkPriceEligible(p,scope=''){
  if(!p||!['stock','reserve'].includes(p.status)||p.remittanceId||p.remittanceBatchId||!Object.hasOwn(routes,p.route||'CA_CA'))return false;
  const country=physicalCountry(p);
  return ['CA','DZ'].includes(country)&&(!scope||country===scope);
}
export function bulkPriceCurrency(p,field){
  if(!['purchasePrice','listPrice'].includes(field)||!p||!Object.hasOwn(routes,p.route||'CA_CA'))throw Error('bulk-price-field');
  return routes[p.route||'CA_CA'][field==='purchasePrice'?1:2];
}
export function bulkPriceAmount(raw){
  const text=String(raw??'').trim().replace(',','.');
  if(!/^\d{1,11}(\.\d{1,2})?$/.test(text))throw Error('bulk-price-amount');
  const cents=Math.round(Number(text)*100);
  if(!Number.isSafeInteger(cents)||cents<0||cents>1000000000000)throw Error('bulk-price-amount');
  return cents/100;
}
export function bulkPriceSnapshot(p,field){
  if(!['purchasePrice','listPrice'].includes(field))throw Error('bulk-price-field');
  return {id:p.id,imei:p.imei,imei2:p.imei2||'',updatedAt:p.updatedAt||'',status:p.status,route:p.route||'CA_CA',country:physicalCountry(p),value:Number(p[field]||0)};
}
export function planBulkPrices(phones,request,actor){
  if(actor?.role!=='admin')throw Error('bulk-price-access');
  const {field,currency,scope='',snapshots,amount,reason=''}=request||{};
  if(!['purchasePrice','listPrice'].includes(field)||!['CAD','DZD'].includes(currency)||!['','CA','DZ'].includes(scope))throw Error('bulk-price-field');
  if(!Array.isArray(snapshots)||!snapshots.length||snapshots.length>BULK_PRICE_LIMIT||new Set(snapshots.map(p=>p?.id)).size!==snapshots.length)throw Error('bulk-price-selection');
  const value=bulkPriceAmount(amount),byId=new Map(phones.map(p=>[p.id,p]));
  const changes=[];
  for(const snapshot of snapshots){
    const p=byId.get(snapshot?.id);
    if(!bulkPriceEligible(p,scope))throw Error('bulk-price-changed');
    if(bulkPriceCurrency(p,field)!==currency)throw Error('bulk-price-currency');
    const current=bulkPriceSnapshot(p,field);
    if(Object.keys(current).some(key=>current[key]!==snapshot[key])||!Number.isFinite(current.value)||current.value<0)throw Error('bulk-price-changed');
    if(current.value!==value)changes.push({phone:p,before:current.value,after:value});
  }
  return {field,currency,amount:value,count:snapshots.length,reason:String(reason||'').trim().slice(0,160),changes};
}

