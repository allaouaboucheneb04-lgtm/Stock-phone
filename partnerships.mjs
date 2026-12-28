import {phonePayment,fullyCollected} from './customers.mjs?v=80';
// Partnership accounting uses AUDITABLE cash movements, never duplicate phone sales.
// All rates are DZD for 1 CAD (e.g. 178, not 17.8).
const nonempty = v => typeof v==='string' && v.trim().length>0 && v.trim().length<=120;
const amount = v => typeof v==='number' && Number.isFinite(v) && v>=0 && v<=1e10 && Math.abs(v*100-Math.round(v*100))<0.001;
const positive = v => amount(v)&&v>0;
const rate = v => typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=10000;
const zero = () => ({CAD:0,DZD:0});
const round = n => Math.round((n+Math.sign(n)*Number.EPSILON)*100)/100;
const add = (a,b,m=1) => {for(const c of ['CAD','DZD'])a[c]+=m*b[c];return a;};
const convert = (a,r) => r ? a.CAD+a.DZD/r : a.DZD===0?a.CAD:null;
const inCurrency = (currency,number) => ({CAD:currency==='CAD'?number:0,DZD:currency==='DZD'?number:0});
// One Google identity may be linked to many partnership records, across shops.
export function normalizePartnerEmail(value){
  if(typeof value!=='string')throw Error('partner-email-invalid');
  const email=value.trim().toLowerCase();
  if(email.length>254||!(/^[a-z0-9._+%-]+@[a-z0-9.-]+[.][a-z]{2,}$/).test(email))throw Error('partner-email-invalid');
  return email;
}
export function partnerLinkId(shop,partnerId){
  if(!(/^[A-Za-z0-9]{20}$/).test(shop)||!(/^[A-Za-z0-9]{20}$/).test(partnerId))throw Error('partner-invalid');
  return shop+'_'+partnerId;
}
export function partnerViewerIds(current,partnerId,add){
  const ids=new Set(Array.isArray(current)?current:[]);
  if(add)ids.add(partnerId);else ids.delete(partnerId);
  if(ids.size>1000)throw Error('partner-link-limit');
  return [...ids].sort();
}
export function validatePartner(p){
  if(!nonempty(p.name)||!nonempty(p.storeName)||!rate(p.initialRate)||!['manual','phone'].includes(p.transferMode)||!amount(p.partnerShare)||p.partnerShare>100)throw Error('partner-invalid');
  return {name:p.name.trim(),storeName:p.storeName.trim(),initialRate:p.initialRate,partnerShare:p.partnerShare,transferMode:p.transferMode};
}
export function validateEntry(e,partner){
  if(!partner||!nonempty(e.note)||!['capital','transfer','expense'].includes(e.kind))throw Error('entry-invalid');
  const base={kind:e.kind,note:e.note.trim()};
  if(e.kind==='transfer'){
    if(partner.transferMode!=='manual'||!positive(e.cad)||!positive(e.dzd)||!rate(e.dzd/e.cad))throw Error('entry-invalid');
    return {...base,cad:e.cad,dzd:e.dzd};
  }
  if(!['CAD','DZD'].includes(e.currency)||!positive(e.amount))throw Error('entry-invalid');
  if(e.kind==='expense')return {...base,currency:e.currency,amount:e.amount};
  if(!['partner','store'].includes(e.side)||typeof e.initial!=='boolean'||(e.currency==='DZD'&&!rate(e.rate)))throw Error('entry-invalid');
  return {...base,currency:e.currency,amount:e.amount,side:e.side,initial:e.initial,rate:e.currency==='CAD'?1:e.rate};
}
export function phoneCost(p){
  const buy=p.route==='DZ_DZ'?'DZD':'CAD',sell=p.route==='CA_CA'||!p.route?'CAD':'DZD';
  const fields=['purchasePrice','shipmentCostCAD','shipmentCostDZD','priorCostCAD','priorCostDZD','shipping','transferPct'];
  if(fields.some(k=>p[k]!=null&&!amount(Number(p[k]))))throw Error('phone-cost-invalid');
  const out=inCurrency(buy,Number(p.purchasePrice||0));
  // Fees are recorded in their original currencies. Historical fee conversions
  // in the old per-IMEI module do not change these cash amounts.
  out.CAD+=Number(p.shipmentCostCAD||0)+Number(p.priorCostCAD||0);
  out.DZD+=Number(p.shipmentCostDZD||0)+Number(p.priorCostDZD||0);
  out[sell]+=Number(p.shipping||0);
  if(p.route!=='CA_DZ')out[buy]+=Number(p.purchasePrice||0)*Number(p.transferPct||0)/100;
  return out;
}
export function partnerData(records){
  const partners=records.filter(r=>r.type==='partner');
  const entries=records.filter(r=>r.type==='entry');
  const reversed=new Set(records.filter(r=>r.type==='reversal').map(r=>r.entryId));
  const assignments=new Map(records.filter(r=>r.type==='assignment'&&r.partnerId).map(r=>[r.phoneId,r.partnerId]));
  return {partners,entries,reversed,assignments};
}
// The same confirmed per-phone source used by the partnership ledger.
function confirmedPhoneTransfer(p){
  const cad=Number(p.receivedCAD),dzd=Number(p.salePrice);
  return p.route==='CA_DZ'&&p.status==='sold'&&fullyCollected(p)&&p.remittanceId&&
    positive(cad)&&positive(dzd)&&rate(dzd/cad)?{cad,dzd}:null;
}
// Current weighted FX, scoped to this shop. Manual and per-phone sources
// are mutually exclusive for each partner. Reversals and capital never enter FX.
export function exchangeRates(phones,records){
  const {partners,entries,reversed,assignments}=partnerData(records);
  const configurations=new Map(partners.map(p=>[p.id,p]));
  const amounts=new Map(partners.map(p=>[p.id,{cad:0,dzd:0}]));
  const unassigned={cad:0,dzd:0},seenEntries=new Set(),seenPhones=new Set();
  const addTransfer=(a,b)=>{a.cad+=b.cad;a.dzd+=b.dzd;};
  for(const e of entries){
    if(e.kind!=='transfer'||reversed.has(e.id)||seenEntries.has(e.id))continue;
    const partner=configurations.get(e.partnerId);
    if(!partner||partner.transferMode!=='manual')continue;
    try{const valid=validateEntry(e,partner);addTransfer(amounts.get(partner.id),valid);seenEntries.add(e.id);}catch{}
  }
  for(const p of phones){
    if(seenPhones.has(p.id))continue;seenPhones.add(p.id);
    const transfer=confirmedPhoneTransfer(p);if(!transfer)continue;
    const pid=assignments.get(p.id);
    if(!pid)addTransfer(unassigned,transfer);
    else if(configurations.get(pid)?.transferMode==='phone')addTransfer(amounts.get(pid),transfer);
  }
  const actual={...unassigned},byPartner=new Map();
  for(const partner of partners){
    const a=amounts.get(partner.id);addTransfer(actual,a);
    const actualRate=a.cad>0?a.dzd/a.cad:null;
    if(rate(actualRate))byPartner.set(partner.id,{rate:actualRate,source:'partner-actual',partnerId:partner.id,cad:a.cad,dzd:a.dzd});
    else if(rate(partner.initialRate))byPartner.set(partner.id,{rate:partner.initialRate,source:'partner-initial',partnerId:partner.id,cad:0,dzd:0});
  }
  const shopRate=actual.cad>0?actual.dzd/actual.cad:null;
  const shop=rate(shopRate)?{rate:shopRate,source:'shop-actual',partnerId:'',...actual}:null;
  return {byPartner,shop,assignments,forPhone:p=>{const id=assignments.get(p.id);return id?(byPartner.get(id)||null):shop;}};
}
export function summarizePartner(partner,records,phones){
  const {entries,reversed,assignments}=partnerData(records);
  const active=entries.filter(e=>e.partnerId===partner.id&&!reversed.has(e.id));
  const assigned=phones.filter(p=>assignments.get(p.id)===partner.id);
  const missing=[...assignments].filter(([id,pid])=>pid===partner.id&&!phones.some(p=>p.id===id)).map(([id])=>id);
  const capital={partner:0,store:0},initial={partner:0,store:0};
  const capitalCash=zero(),purchases=zero(),stock=zero(),soldCost=zero(),sales=zero(),expenses=zero(),collected=zero(),receivables=zero(),deposits=zero(),unverifiedSales=zero();
  let transferredCAD=0,transferredDZD=0,sold=0,stockCount=0,unsettled=0;
  const review=[];
  for(const e of active){
    try{validateEntry(e,partner);}catch{review.push(e.id);continue;}
    if(e.kind==='capital'){
      add(capitalCash,inCurrency(e.currency,e.amount));
      const cad=e.currency==='CAD'?e.amount:e.amount/e.rate;
      capital[e.side]+=cad;
      if(e.initial)initial[e.side]+=cad;
    }else if(e.kind==='expense')add(expenses,inCurrency(e.currency,e.amount));
    else {transferredCAD+=e.cad;transferredDZD+=e.dzd;}
  }
  for(const p of assigned){
    let cost;
    try{cost=phoneCost(p);}catch{review.push(p.imei||p.id);continue;}
    if(!positive(Number(p.purchasePrice))||Object.keys(p.legacyFeeReview||{}).length)review.push(p.imei||p.id);
    add(purchases,cost);
    const payment=phonePayment(p);if(payment.invalid)review.push(p.imei||p.id);
    if(p.status==='sold'){
      sold++;
      add(soldCost,cost);
      const currency=p.route==='CA_DZ'||p.route==='DZ_DZ'?'DZD':'CAD';
      const sale=Number(p.salePrice||0);
      if(!positive(sale)){review.push(p.imei||p.id);continue;}
      add(sales,inCurrency(currency,sale));
      // A sale without evidence is neither cash nor confirmed debt.
      const verified=payment.known&&!payment.invalid&&payment.total===sale;
      const paid=verified?payment.paid:0;
      if(payment.tracked&&!payment.invalid&&payment.total!==sale)review.push(p.imei||p.id);
      add(collected,inCurrency(currency,paid));
      if(verified)add(receivables,inCurrency(currency,sale-paid));
      else {add(unverifiedSales,inCurrency(currency,sale));review.push(p.imei||p.id);}
      if(p.route==='CA_DZ'){
        const transfer=confirmedPhoneTransfer(p);
        if(transfer){
          if(partner.transferMode==='phone'){transferredCAD+=transfer.cad;transferredDZD+=transfer.dzd;}
        }else unsettled++;
      }
    }else{
      stockCount++;add(stock,cost);
      if(p.status==='reserve'&&payment.tracked&&!payment.invalid){
        const currency=['CA_DZ','DZ_DZ'].includes(p.route)?'DZD':'CAD';
        add(collected,inCurrency(currency,payment.paid));add(deposits,inCurrency(currency,payment.paid));
      }
    }
  }
  // Only actual transfers enter the weighted rate, not capital or quoted rates.
  const averageRate=transferredCAD>0?transferredDZD/transferredCAD:partner.initialRate;
  const cash=add(add(add(add({...capitalCash},purchases,-1),collected),expenses,-1),{CAD:transferredCAD,DZD:-transferredDZD});
  const equity=convert(add(add(add({...cash},stock),receivables),deposits,-1),averageRate);
  const invested=capital.partner+capital.store;
  const retainedProfit=equity===null?null:round(equity-invested);
  const commercialProfit=convert(add(add({...sales},soldCost,-1),expenses,-1),averageRate);
  const partnerProfit=retainedProfit===null?null:round(retainedProfit*partner.partnerShare/100);
  const storeProfit=partnerProfit===null?null:round(retainedProfit-partnerProfit);
  // Unrecorded or foreign-currency cash deficits are shown rather than hidden.
  return {partner,assigned,entries:active,missing,review,initial,capital,invested:round(invested),averageRate,hasActualRate:transferredCAD>0,transferredCAD:round(transferredCAD),transferredDZD:round(transferredDZD),cash,stock,purchases,sales,collected,receivables,deposits,unverifiedSales,expenses,sold,stockCount,unsettled,stockCAD:convert(stock,averageRate),stockDZD:stock.CAD*averageRate+stock.DZD,commercialProfit:commercialProfit===null?null:round(commercialProfit),equity:equity===null?null:round(equity),retainedProfit,partnerProfit,storeProfit,partnerCurrent:partnerProfit===null?null:round(capital.partner+partnerProfit),storeCurrent:storeProfit===null?null:round(capital.store+storeProfit)};
}
// Same currency-native purchase and fee calculation as the partner balance.
export function partnerStockValuation(phones,rateFor){
  const out={count:0,valued:0,missing:0,noRate:0,invalid:0,initial:0,CAD:0,DZD:0,native:zero(),rates:[]};
  const sources=new Map();
  for(const p of phones){
    if(p.status==='sold')continue;out.count++;
    let c;
    try{c=phoneCost(p);add(out.native,c);}catch{out.invalid++;out.missing++;continue;}
    if(!positive(Number(p.purchasePrice))||Object.keys(p.legacyFeeReview||{}).length){out.invalid++;out.missing++;continue;}
    const q=rateFor(p);
    if(!q||!rate(q.rate)){out.noRate++;out.missing++;continue;}
    out.CAD+=c.CAD+c.DZD/q.rate;out.DZD+=c.DZD+c.CAD*q.rate;out.valued++;
    if(q.source==='partner-initial')out.initial++;
    const key=q.source+':'+q.partnerId;
    if(!sources.has(key))sources.set(key,{...q,count:0});
    sources.get(key).count++;
  }
  out.rates=[...sources.values()];
  return out;
}
export function mayAssignPhone(p,currentPartnerId){
  return !!p&&(p.status!=='sold'||!currentPartnerId);
}
export function assignmentPlan(phones,records,partnerId,ids){
  if(!Array.isArray(ids)||ids.length===0||ids.length>100||new Set(ids).size!==ids.length)throw Error('assignment-invalid');
  const {partners,assignments}=partnerData(records);
  if(partnerId&&!partners.some(p=>p.id===partnerId))throw Error('partner-invalid');
  return ids.map(id=>{
    const phone=phones.find(p=>p.id===id),previous=assignments.get(id)||'';
    if(!phone||(!mayAssignPhone(phone,previous)&&previous!==partnerId))throw Error('assignment-sold');
    return {phoneId:id,previous,partnerId};
  }).filter(p=>p.previous!==p.partnerId);
}
