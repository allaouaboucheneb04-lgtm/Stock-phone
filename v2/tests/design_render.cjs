// Render contract for the new screens without a browser or live database.
// Uses the exact fixtures shared by the browser smoke test.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const smoke=fs.readFileSync(path.join(__dirname,'ui_smoke.cjs'),'utf8');
const fixtureSource=smoke.slice(smoke.indexOf(" const E="),smoke.indexOf('\n',smoke.indexOf("const values=")));
const fixture=vm.runInNewContext(fixtureSource+';({values,E,P,ST,L,I})');
const local={getItem:()=>null,setItem:()=>{}};
const elem={addEventListener(){},querySelector(){return this},querySelectorAll(){return []},classList:{add(){},remove(){},contains(){return false}}};
const sandbox={fixture,assert,normalizePreferences:()=>({}),window:{addEventListener(){}},document:{addEventListener(){},getElementById(){return elem}},matchMedia:()=>elem,localStorage:local,console,crypto:require('node:crypto').webcrypto};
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
 })()`,sandbox);
})().catch(e=>{console.error(e);process.exitCode=1;});
