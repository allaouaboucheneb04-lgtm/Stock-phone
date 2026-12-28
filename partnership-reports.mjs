// Read-only reporting. Financial balances remain in partnerships.mjs;
// a period report describes currently recorded activity, not a historical balance sheet.
import {phonePayment,fullyCollected} from './customers.mjs?v=80';
import {normalizePartnerEmail,partnerData,summarizePartner,validateEntry} from './partnerships.mjs?v=80';

const money = n => Math.round((n+Math.sign(n)*Number.EPSILON)*100)/100;
const positive = n => typeof n==='number' && Number.isFinite(n) && n>0 && n<=1e10 && Math.abs(n*100-Math.round(n*100))<0.001;
const blankCash=()=>({CAD:0,DZD:0});
const validDay=s=>{
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const d=new Date(s+'T00:00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
};
export function localReportDay(value){
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return validDay(value)?value:'';
  if(!(value instanceof Date)&&!(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&validDay(value.slice(0,10))))return '';
  const d=new Date(value);
  if(!Number.isFinite(+d))return '';
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
export function periodBounds(preset,now=new Date()){
  const date=new Date(now);
  if(!Number.isFinite(+date))throw Error('report-date-invalid');
  const today=localReportDay(date);
  if(preset==='all')return {from:'',to:''};
  if(preset==='today')return {from:today,to:today};
  if(preset==='week'){
    date.setDate(date.getDate()-(date.getDay()+6)%7);
    return {from:localReportDay(date),to:today};
  }
  if(preset==='month'){
    date.setDate(1);
    return {from:localReportDay(date),to:today};
  }
  throw Error('report-date-invalid');
}
export function validateReportRange({from='',to=''}={}){
  if((from!==''&&!validDay(from))||(to!==''&&!validDay(to))||(from&&to&&from>to))throw Error('report-date-invalid');
  return {from,to};
}
function inRange(day,{from,to}){return day?(!from||day>=from)&&(!to||day<=to):!from&&!to;}
function amountFields(currency,amount){return {CAD:currency==='CAD'?amount:null,DZD:currency==='DZD'?amount:null};}
function nativeAdd(target,row){for(const c of ['CAD','DZD'])target[c]+=row[c]??0;}
const text=v=>typeof v==='string'?v:'';

export function activityReport(partner,records,phones,bounds={}){
  const range=validateReportRange(bounds);
  const {entries,reversed,assignments}=partnerData(records);
  const found=new Set(phones.map(p=>p.id));
  const missing=[...assignments].filter(([id,owner])=>owner===partner.id&&!found.has(id)).length;
  const result={range,rows:[],missing,sales:blankCash(),collectedToDate:blankCash(),receivables:blankCash(),unverifiedSales:blankCash(),capital:{partner:blankCash(),store:blankCash()},expenses:blankCash(),transfer:blankCash(),saleCount:0,transferRate:null,undated:0,invalid:0};
  const unique=new Set();
  const scopedEntries=entries.filter(e=>e.partnerId===partner.id);
  const scopedById=new Map(scopedEntries.map(e=>[e.id,e]));
  function add(row){
    if(unique.has(row.key))return;
    unique.add(row.key);
    row.day=localReportDay(row.at);
    if(!row.day)result.undated++;
    if(!inRange(row.day,range))return;
    result.rows.push(row);
    if(row.state!=='active')return;
    if(row.kind==='sale'){nativeAdd(result.sales,row);result.saleCount++;const currency=row.CAD!==null?'CAD':'DZD';if(row.known){result.collectedToDate[currency]+=row.paid;result.receivables[currency]+=row.due;}else result.unverifiedSales[currency]+=row[currency];}
    else if(row.kind==='capital')nativeAdd(result.capital[row.side],row);
    else if(row.kind==='expense')nativeAdd(result.expenses,row);
    else if(row.kind==='transfer')nativeAdd(result.transfer,row);
  }
  for(const e of scopedEntries){
    try{validateEntry(e,partner);}catch{result.invalid++;continue;}
    const amounts=e.kind==='transfer'?{CAD:e.cad,DZD:e.dzd}:amountFields(e.currency,e.amount);
    add({key:'entry:'+e.id,kind:e.kind,at:e.at,state:reversed.has(e.id)?'cancelled':'active',side:e.kind==='capital'?e.side:'',initial:e.kind==='capital'&&e.initial,
      ...amounts,rate:e.kind==='transfer'?e.dzd/e.cad:e.kind==='capital'&&e.currency==='DZD'?e.rate:null,
      reference:'',note:text(e.note)});
  }
  // Reversals are audit rows only: the cancelled original no longer contributes
  // to current activity totals, even if cancellation occurred in a later period.
  for(const r of records.filter(r=>r.type==='reversal'&&r.partnerId===partner.id&&scopedById.has(r.entryId))){
    const original=scopedById.get(r.entryId);
    add({key:'reverse:'+r.id,kind:'reversal',at:r.at,state:'audit',side:'',CAD:null,DZD:null,rate:null,reference:'',note:text(r.note),originalKind:original.kind});
  }
  // Use the current explicit assignment, never a list of other partners' phones.
  for(const p of phones){
    if(assignments.get(p.id)!==partner.id||p.status!=='sold')continue;
    const sale=Number(p.salePrice);
    if(!['CA_CA','CA_DZ','DZ_DZ',undefined,null,''].includes(p.route)||!positive(sale)){result.invalid++;continue;}
    const currency=['CA_DZ','DZ_DZ'].includes(p.route)?'DZD':'CAD';
    const reference=text(p.imei);
    const description=[p.brand,p.model,p.capacity||p.storage].filter(x=>typeof x==='string'&&x).join(' ');
    const payment=phonePayment(p);
    add({known:!!payment.known&&!payment.invalid&&payment.total===sale,paid:payment.paid,due:payment.due,key:'sale:'+p.id,kind:'sale',at:p.soldAt,state:'active',side:'',...amountFields(currency,sale),rate:null,reference,note:description});
    // Manual and per-phone remittances must never be combined for a partnership.
    if(partner.transferMode==='phone'&&p.route==='CA_DZ'&&p.remittanceId&&fullyCollected(p)){
      const cad=Number(p.receivedCAD),rate=sale/cad;
      if(!positive(cad)||!Number.isFinite(rate)||rate<=0||rate>10000){result.invalid++;continue;}
      add({key:'transfer:'+p.id,kind:'transfer',at:p.remittanceAt,state:'active',side:'',CAD:cad,DZD:sale,rate,reference,note:description});
    }
  }
  for(const group of [result.sales,result.collectedToDate,result.receivables,result.unverifiedSales,result.capital.partner,result.capital.store,result.expenses,result.transfer])for(const c of ['CAD','DZD'])group[c]=money(group[c]);
  if(result.transfer.CAD>0)result.transferRate=result.transfer.DZD/result.transfer.CAD;
  result.rows.sort((a,b)=>b.day.localeCompare(a.day)||text(b.at).localeCompare(text(a.at))||a.key.localeCompare(b.key));
  return result;
}

export function summaryNeedsReview(s){
  return s.missing.length>0||s.review.length>0||s.cash.CAD<-.005||s.cash.DZD<-.005;
}
export function summarizeGroups(stores){
  // An unlinked record never merges merely because two people use the same name.
  // Linked records may share an identity across different shops.
  const groups=new Map();
  for(const shop of stores){
    if(shop.error)continue;
    for(const partner of partnerData(shop.records).partners){
      let email='';
      try{email=normalizePartnerEmail(partner.partnerEmail);}catch{}
      const key=email?'email:'+email:'unlinked:'+shop.id+'/'+partner.id;
      const group=groups.get(key)||{key,email,members:[]};
      group.members.push({shopId:shop.id,shopName:shop.name,summary:summarizePartner(partner,shop.records,shop.phones)});
      groups.set(key,group);
    }
  }
  const result=[];
  for(const group of groups.values()){
    const all=group.members.map(m=>m.summary);
    const sum=key=>all.every(s=>Number.isFinite(s[key]))?money(all.reduce((total,s)=>total+s[key],0)):null;
    const sumObject=(key,sub)=>money(all.reduce((total,s)=>total+s[key][sub],0));
    result.push({...group,name:all[0].partner.name,storeCount:new Set(group.members.map(m=>m.shopId)).size,
      initial:sumObject('initial','partner'),contributions:sumObject('capital','partner'),
      profit:sum('partnerProfit'),current:sum('partnerCurrent'),stockCAD:sum('stockCAD'),
      sold:sum('sold'),stockCount:sum('stockCount'),sales:{CAD:sumObject('sales','CAD'),DZD:sumObject('sales','DZD')},
      collected:{CAD:sumObject('collected','CAD'),DZD:sumObject('collected','DZD')},receivables:{CAD:sumObject('receivables','CAD'),DZD:sumObject('receivables','DZD')},unverifiedSales:{CAD:sumObject('unverifiedSales','CAD'),DZD:sumObject('unverifiedSales','DZD')},transfer:{CAD:sum('transferredCAD'),DZD:sum('transferredDZD')},review:all.some(summaryNeedsReview)});
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name)||a.key.localeCompare(b.key));
}

// Spreadsheet-safe CSV. Keep amounts numeric and prevent spreadsheet formulas
// in untrusted names, labels, notes or identifiers. Preserve long digit strings.
export function reportCsv(rows){
  const escape=v=>{
    let s=String(v??'');
    if(typeof v==='string'&&(/^[\s\uFEFF]*[=+\-@]/u.test(s)||/^[\t\r\n]/.test(s)||/^\d{12,}$/.test(s)))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  return '\uFEFF'+rows.map(row=>row.map(escape).join(';')).join('\r\n');
}
