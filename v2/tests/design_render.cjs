// Render contract for the new screens without a browser or live database.
// Uses the exact fixtures shared by the browser smoke test.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const smoke=fs.readFileSync(path.join(__dirname,'ui_smoke.cjs'),'utf8');
const fixtureSource=smoke.slice(smoke.indexOf(" const E="),smoke.indexOf('\n',smoke.indexOf("const values=")));
const fixture=vm.runInNewContext(fixtureSource+';({values,E,P,ST,L,I})');
const local={getItem:()=>null,setItem:()=>{}};
const elem={addEventListener(){},querySelector(){return this},querySelectorAll(){return []},classList:{add(){},remove(){},contains(){return false}}};
const sandbox={navigator:{onLine:true},fixture,assert,normalizePreferences:()=>({}),window:{addEventListener(){}},document:{addEventListener(){},getElementById(){return elem}},matchMedia:()=>elem,localStorage:local,console,crypto:require('node:crypto').webcrypto};
const source=fs.readFileSync(path.join(root,'app/app.js'),'utf8').replace(/^import .*;\n/gm,'').split('const views=')[0];
vm.createContext(sandbox);
vm.runInContext(source,sandbox);
(async()=>{
 await vm.runInContext(`(async()=>{
   const v=fixture.values;
   S.home=v.home;S.profile=v['account.profile'];S.e=fixture.E;S.p=fixture.P;S.s=fixture.ST;stores=v.stores;partner=v.partnership;
   const seen=[];
   read=async(op,d)=>{seen.push(op);return v[op==='approvals.inbox'?'approvals':op]??[];};
   const page=await viewPartners();assert(page.includes('Transport selon accord'));assert(page.includes('name="profit1" type="number" value="50"'));assert(page.includes('Historique des contrats'));assert(page.includes('Confirmations du partenariat'));const home=await viewHome();assert(home.includes('Magasin test ↔ Canada test'));assert(home.includes('data-acting-enterprise'));const finance=await viewWallets();assert(finance.includes('Mise de fonds versée'));assert(finance.includes('Avances à rembourser'));assert(home.includes('177.50'));assert(home.includes('Fiches disponibles'));assert(home.includes('Confirmations en attente'));assert(home.includes('Trésorerie DZD'));
   for(const [name,render] of [['Entreprises',viewEnterprises],['Partenariats',viewPartners],['Lots',viewLots],['Stock',()=>viewStock('stock')],['Achats',()=>viewStock('purchase')],['Ventes',viewSales],['Caisses',viewWallets],['Rapports',viewReports],['Confirmations',viewApprovals],['Outils',viewTools],['Historique',viewAudit],['Réglages',viewSettings]]){
      moduleSummary='';const html=await render();assert(typeof html==='string'&&html.length>0,name);
      if(['Entreprises','Partenariats','Lots','Stock','Achats','Ventes','Caisses','Rapports'].includes(name))assert(moduleSummary.includes('hub-tile'),name+' missing summary');
      console.log('OK',name);
   }
   S.stockDestination='CA';assert(!inventoryList(v.inventory).includes('iPhone Test'));S.stockDestination='DZ';assert(inventoryList(v.inventory).includes('iPhone Test'));
   v['notifications.get'].show_reminders=false;assert(!(await viewHome()).includes('Rappels temporairement indisponibles'));v['notifications.get'].show_reminders=true;
   v.home.enterprises[0].role='employee';seen.length=0;await viewHome();assert(!seen.some(op=>['wallets','reports.summary','audit','lots'].includes(op)));
   console.log('OK dashboard, destination, reminders, employee isolation');
   const i=v.inventory[0],w=v.sale_wallets[0],c=v.customers[0];
   S.device=i.id;
   const data=v['device.commerce']={status:'available',wallets:[w,{id:'foreign',currency:'CAD',name:'CAD'}]};
   const show=async()=>{forms=[];return deviceCommerce(i);};
   mutations=(op,d,k)=>({op,d,k});
   const html=await show();
   assert(html.includes('Vendre au comptant')&&html.includes('Vendre par tranches')&&html.includes('Réserver'));
   assert(!html.includes('foreign'));
   assert(!html.includes('Fixer le prix'));
   v.home.enterprises[0].role='owner';
   assert((await show()).includes('Fixer le prix'));
   const priceCommand=forms.find(f=>f.handler.toString().includes('device.price.set')).handler({suggested:'155000'},'offer');
   assert.equal(priceCommand.d.amount_minor,'15500000');assert.equal(priceCommand.d.currency,'DZD');assert.equal(priceCommand.d.inventory_id,i.id);
   data.price={currency:'DZD',amount_minor:'15500000',revision:'a'};
   const priced=await show();
   assert(priced.includes('Modifier le prix'));assert.equal(priced.split('value="155000.00"').length-1,3);
   v.home.enterprises[0].role='employee';
   const employee=await show();assert(!employee.includes('Modifier le prix'));assert(employee.includes('155000.00'));
   const cash=forms[0].handler({amount:'150000',wallet_id:w.id},'one');
   assert.equal(cash.d.paid_minor,'15000000');assert.equal(cash.d.inventory_id,i.id);
   const reserve=forms[2].handler({customer_id:c.id,deposit:'20000',expires:'2099-12-31T14:00',wallet_id:w.id},'two');
   assert.equal(reserve.d.deposit_minor,'2000000');assert.equal(reserve.d.id,i.id);
   i.status=data.status='reserved';
   data.reservation={customer:c.name,customer_id:c.id,wallet_id:w.id,deposit_minor:'2000000',currency:'DZD',expires_at:reserve.d.expires_at};
   assert((await show()).includes('Annuler réservation'));
   assert.equal(forms[0].handler({amount:'150000',wallet_id:w.id}).d.paid_minor,'13000000');
   const sale=forms[1].handler({amount:'150000',paid:'50000',wallet_id:w.id,due_date:'2099-12-31'},'three');
   assert.equal(sale.d.paid_minor,'5000000');assert.equal(sale.d.customer_id,c.id);
   assert.throws(()=>forms[1].handler({amount:'150000',paid:'140000'}));
   i.status=data.status='sold';data.reservation=null;
   const payments=[{minor:'2000000'},{minor:'5000000'}];
   data.sale={id:'exact-sale',customer:c.name,currency:'DZD',total_minor:'15000000',written_off_minor:'0',payments};
   for(const n of [1,2]){
    assert((await show()).includes('Enregistrer un versement'));
    assert.throws(()=>forms[0].handler({amount:'80001'}));
    const pay=forms[0].handler({amount:'40000'},'pay'+n);
    assert.equal(pay.d.sale_id,'exact-sale');assert.equal(pay.op,'payment.add');
    payments.push({minor:pay.d.amount_minor});
   }
   assert(!(await show()).includes('Enregistrer un versement'));assert.equal(forms.length,0);
   console.log('OK device cash, deposit, credit, instalments, overpayment, settlement');
   v.home.enterprises[0].role='owner';
   S.p='partnership';S.s=null;
   i.status=data.status='available';data.sale=null;data.price=null;
   i.commerce_scope={enterprise_id:'other-enterprise',store_id:'other-store',name:'Common shop',country:'DZ',price_allowed:true};
   const shared=await show();assert(shared.includes('Fixer le prix')&&shared.includes('Vendre au comptant'));
   const sharedPrice=forms.find(f=>f.handler.toString().includes('device.price.set')).handler({suggested:'150000'},'shared');
   assert.equal(sharedPrice.d.enterprise_id,'other-enterprise');assert.equal(sharedPrice.d.store_id,'other-store');assert.equal(sharedPrice.d.partnership_id,'partnership');
   const sharedSale=forms.find(f=>f.handler.toString().includes("mutations('sale.create'")).handler({amount:'150000',wallet_id:w.id},'cash');
   assert.equal(sharedSale.d.enterprise_id,'other-enterprise');assert.equal(sharedSale.d.store_id,'other-store');
   console.log('OK partner with no store uses exact shared store for price and sale');
 })()`,sandbox);
})().catch(e=>{console.error(e);process.exitCode=1;});
