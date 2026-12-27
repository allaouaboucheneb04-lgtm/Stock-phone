// Customer receivables use integer cents in the original sale currency.
export const CLIENT_BATCH_LIMIT=3; // bounded atomic writes/rules lookups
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
  if(!p?.customerOrderId)return {tracked:false,total:0,paid:0,due:0,status:p?.status==='sold'?'legacy':p?.status==='reserve'?'reserve':'none'};
  const total=p.customerTotalCents,paid=p.customerPaidCents;
  if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(paid)||paid<0||paid>total)return {tracked:true,invalid:true,total:0,paid:0,due:0,status:'review'};
  return {tracked:true,total:total/100,paid:paid/100,due:(total-paid)/100,status:p.status==='reserve'?'reserve':paid===total?'paid':paid>0?'partial':'credit'};
}
export const fullyCollected=p=>{const amount=phonePayment(p);return !amount.tracked||(!amount.invalid&&amount.due===0);};
export function clientRecords(records){
  const clients=records.filter(r=>r.type==='customer');
  const orders=records.filter(validOrder);
  const payments=records.filter(r=>r.type==='payment');
  return {clients,orders,payments,active:orders.filter(o=>o.status!=='cancelled')};
}
export function clientSummary(records,customerId){
  const {active,payments}=clientRecords(records),orders=active.filter(o=>!customerId||o.customerId===customerId);
  const bucket=()=>({CAD:0,DZD:0}),out={debt:bucket(),reserved:bucket(),paid:bucket(),deposit:bucket(),sales:bucket(),orders,transactions:payments.filter(p=>!customerId||p.customerId===customerId)};
  for(const o of orders){const c=o.currency;if(o.status==='delivered'){out.debt[c]+=orderBalance(o);out.sales[c]+=o.totalCents;out.paid[c]+=o.paidCents;}else{out.reserved[c]+=orderBalance(o);out.deposit[c]+=o.paidCents;}}
  return out;
}
export function allocateInstallment(orders,amountCents,{refund=false}={}){
  if(!Array.isArray(orders)||!orders.length||orders.length>CLIENT_BATCH_LIMIT||new Set(orders.map(o=>o.phoneId)).size!==orders.length||!orders.every(o=>validOrder(o)&&o.status!=='cancelled'&&o.customerId===orders[0].customerId&&o.currency===orders[0].currency)||!Number.isSafeInteger(amountCents)||amountCents<=0)throw Error('client-selection');
  const limit=orders.reduce((n,o)=>n+(refund?o.paidCents:orderBalance(o)),0);
  if(amountCents>limit)throw Error('client-overpayment');
  let left=amountCents;
  return [...orders].sort((a,b)=>String(a.at).localeCompare(String(b.at))||a.phoneId.localeCompare(b.phoneId)).flatMap(o=>{
    const applied=Math.min(left,refund?o.paidCents:orderBalance(o));left-=applied;
    return applied?[{order:o,cents:refund?-applied:applied}]:[];
  });
}
export function clientPhoneFields(order,phone,now){
  if(order.status==='cancelled'){
    const {customerOrderId,customerTotalCents,customerPaidCents,...rest}=phone;
    return {...rest,status:'stock',salePrice:null,soldAt:null,sellerUid:null,saleCustomer:'',updatedAt:now};
  }
  const delivered=order.status==='delivered';
  return {...phone,customerOrderId:order.orderId,customerTotalCents:order.totalCents,customerPaidCents:order.paidCents,status:delivered?'sold':'reserve',...(delivered?{salePrice:order.totalCents/100,soldAt:phone.status==='sold'&&phone.soldAt?phone.soldAt:now}:{salePrice:null,soldAt:null}),updatedAt:now};
}
