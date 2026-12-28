// Customer receivables use integer cents in the original sale currency.
export const CLIENT_BATCH_LIMIT=3; // bounded atomic writes/rules lookups
export const GLOBAL_PAYMENT_LIMIT=100;
export const currencyOf=p=>p.route?.endsWith('_DZ')?'DZD':'CAD';
export function cents(value,{zero=false}={}){
  const n=Number(value),c=Math.round(n*100);
  if(value===null||value===''||!Number.isFinite(n)||!Number.isSafeInteger(c)||Math.abs(n*100-c)>.001||c<(zero?0:1)||c>1e12)throw Error('client-amount');
  return c;
}
export function customerProfile(data){
  const name=String(data.name||'').trim(),contact=String(data.contact||'').trim();
  if(!name||name.length>120||contact.length>80)throw Error('client-name');
  return {name,contact};
}
export function validDueDate(v){
  if(!v)return '';
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error('client-date');
  const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)throw Error('client-date');
  return v;
}
export function validOrder(o){
  return o?.type==='order'&&typeof o.orderId==='string'&&typeof o.customerId==='string'&&typeof o.phoneId==='string'&&['reserved','delivered','cancelled'].includes(o.status)&&['CAD','DZD'].includes(o.currency)&&Number.isSafeInteger(o.totalCents)&&o.totalCents>0&&Number.isSafeInteger(o.paidCents)&&o.paidCents>=0&&o.paidCents<=o.totalCents;
}
export const orderBalance=o=>validOrder(o)&&o.status!=='cancelled'?o.totalCents-o.paidCents:0;
export function phonePayment(p){
  if(!p?.customerOrderId){
    const sold=p?.status==='sold',total=sold?Number(p.salePrice||0):0;
    const known=sold&&Number.isFinite(total)&&total>0&&!!(p.cashPaymentConfirmed===true||p.employeeCashReceipt===true||p.remittanceId||p.remittanceBatchId);
    return {tracked:false,known,total,paid:known?total:0,due:0,status:sold?(known?'confirmed':'legacy'):p?.status==='reserve'?'reserve':'none'};
  }
  const total=p.customerTotalCents,paid=p.customerPaidCents;
  if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(paid)||paid<0||paid>total)return {tracked:true,invalid:true,total:0,paid:0,due:0,status:'review'};
  return {tracked:true,known:true,total:total/100,paid:paid/100,due:(total-paid)/100,status:paid===total?'paid':paid>0?'partial':p.status==='reserve'?'reserve':'credit'};
}
export const fullyCollected=p=>{const amount=phonePayment(p);return !!amount.known&&!amount.invalid&&amount.due===0;};
export function matchesPayment(p,filter){
  if(!filter)return true;
  const info=phonePayment(p);
  if(filter==='paid')return ['paid','confirmed'].includes(info.status);
  if(filter==='reserve')return p.status==='reserve';
  return info.status===filter;
}
export function clientRecords(records){
  const clients=records.filter(r=>r.type==='customer');
  const orders=records.filter(validOrder);
  const payments=records.filter(r=>r.type==='payment');
  const archives=records.filter(r=>r.type==='orderArchive');
  return {clients,orders,payments,archives,active:orders.filter(o=>o.status!=='cancelled')};
}
export function clientSummary(records,customerId){
  const {active,payments,orders:allOrders,archives}=clientRecords(records),orders=active.filter(o=>!customerId||o.customerId===customerId);
  const bucket=()=>({CAD:0,DZD:0}),out={debt:bucket(),reserved:bucket(),paid:bucket(),deposit:bucket(),sales:bucket(),orders,history:[...allOrders.filter(o=>o.status==='cancelled'),...archives].filter(o=>!customerId||o.customerId===customerId),transactions:payments.filter(p=>!customerId||p.customerId===customerId)};
  for(const o of orders){const c=o.currency;if(o.status==='delivered'){out.debt[c]+=orderBalance(o);out.sales[c]+=o.totalCents;out.paid[c]+=o.paidCents;}else{out.reserved[c]+=orderBalance(o);out.deposit[c]+=o.paidCents;}}
  return out;
}
export function allocateInstallment(orders,amountCents,{refund=false,global=false}={}){
  if(!Array.isArray(orders)||!orders.length||orders.length>(global?GLOBAL_PAYMENT_LIMIT:CLIENT_BATCH_LIMIT)||new Set(orders.map(o=>o.phoneId)).size!==orders.length||!orders.every(o=>validOrder(o)&&o.status!=='cancelled'&&o.customerId===orders[0].customerId&&o.currency===orders[0].currency)||!Number.isSafeInteger(amountCents)||amountCents<=0)throw Error('client-selection');
  const limit=orders.reduce((n,o)=>n+(refund?o.paidCents:orderBalance(o)),0);
  if(amountCents>limit)throw Error('client-overpayment');
  let left=amountCents;
  return [...orders].sort((a,b)=>String(a.at).localeCompare(String(b.at))).flatMap(o=>{
    const applied=Math.min(left,refund?o.paidCents:orderBalance(o));left-=applied;
    return applied?[{order:o,cents:refund?-applied:applied}]:[];
  });
}
export function clientPhoneFields(order,phone,now){
  if(order.status==='cancelled'){
    const {customerOrderId,customerTotalCents,customerPaidCents,...rest}=phone;
    return {...rest,status:'stock',salePrice:null,soldAt:null,sellerUid:null,saleCustomer:'',cashPaymentConfirmed:false,employeeCashReceipt:false,updatedAt:now};
  }
  const delivered=order.status==='delivered';
  return {...phone,saleCustomer:'',cashPaymentConfirmed:false,employeeCashReceipt:false,customerOrderId:order.orderId,customerTotalCents:order.totalCents,customerPaidCents:order.paidCents,status:delivered?'sold':'reserve',...(delivered?{salePrice:order.totalCents/100,soldAt:phone.status==='sold'&&phone.soldAt?phone.soldAt:now}:{salePrice:null,soldAt:null}),updatedAt:now};
}

// A persistent group records a deterministic, resumable allocation. Each
// child operation is atomic; a larger group may complete in several commits.
export function globalPaymentPlan(orders,amount,{refund=false}={}){
  return allocateInstallment(orders,amount,{refund,global:true}).map(({order,cents})=>({phoneId:order.phoneId,orderId:order.orderId,paidBefore:order.paidCents,totalBefore:order.totalCents,cents}));
}
export const groupStepId=(id,index)=>id+'-'+String(index+1).padStart(3,'0');
export function groupProgress(batch,records){
  const done=new Set(records.filter(r=>r.type==='operation').map(r=>r.id));
  const applied=batch.plan.reduce((sum,p,i)=>sum+(done.has('op-'+groupStepId(batch.requestId,i))?Math.abs(p.cents):0),0);
  return {applied,remaining:Math.abs(batch.amountCents)-applied,complete:applied===Math.abs(batch.amountCents)};
}
export function buildSchedule(balance,count,start,interval){
  if(!Number.isSafeInteger(balance)||balance<1||!Number.isInteger(count)||count<1||count>60||count>balance||!['weekly','monthly'].includes(interval)||!validDueDate(start))throw Error('client-schedule');
  const first=new Date(start+'T00:00:00Z'),day=first.getUTCDate(),base=Math.floor(balance/count),extra=balance%count;
  return Array.from({length:count},(_,i)=>{
    const d=new Date(first);
    if(interval==='weekly')d.setUTCDate(day+7*i);
    else {d.setUTCDate(1);d.setUTCMonth(first.getUTCMonth()+i);const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,end));}
    return {date:d.toISOString().slice(0,10),cents:base+(i<extra?1:0)};
  });
}
export function scheduleStatus(order,today){
  let applied=Math.max(0,order.paidCents-(order.scheduleBasePaidCents||0));
  const rows=(order.schedule||[]).map(r=>{const paid=Math.min(applied,r.cents);applied-=paid;return {...r,remaining:r.cents-paid,overdue:r.date<today&&r.cents>paid};});
  return {rows,overdue:rows.reduce((n,r)=>n+(r.overdue?r.remaining:0),0)};
}
