// Browser contract smoke test. Network is deliberately mocked; database tests
// are separate SQL integration tests. Run with Playwright and a local static server.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage();const errors=[],calls=[];
 page.on('pageerror',e=>errors.push(e.message));
 const E='11111111-1111-4111-8111-111111111111', P='22222222-2222-4222-8222-222222222222', ST='33333333-3333-4333-8333-333333333333', E2='44444444-4444-4444-8444-444444444444', L='55555555-5555-4555-8555-555555555555', I='66666666-6666-4666-8666-666666666666', W='77777777-7777-4777-8777-777777777777', C='88888888-8888-4888-8888-888888888888';
 const P2='99999999-9999-4999-8999-999999999999';
 const lot={id:L,reference:'LOT-TEST',status:'received',items:1,sold:0,source_enterprise_id:E,destination_enterprise_id:E,contract_version:1};
 const item={id:I,name:'iPhone Test',imei:'100000000000001',category:'Téléphone',tracking:'serial',status:'available',remaining:1,store_id:ST,purchase_cost_minor:'100000',purchase_currency:'CAD',transport_cost_minor:'800000',transport_currency:'DZD',current_dzd_cost_minor:'18550000'};
 const wallet={id:W,name:'Caisse DZD',currency:'DZD',enterprise_id:E,balance:'25000000'};
 const values={home:{account_id:E,enterprises:[{id:E,name:'Magasin test',role:'owner'}],partnerships:[{id:P,name:'Canada – Algérie',currency:'CAD',status:'active'},{id:P2,name:'Second test',currency:'DZD',status:'active'}]},stores:[{id:ST,name:'Alger centre',country:'DZ'}],partnership:{id:P,name:'Canada – Algérie',status:'active',currency:'CAD',active_version:1,parties:[{id:E,name:'Magasin test'},{id:E2,name:'Canada test'}],contracts:[{version:1,terms:{approval_count:2},shares:[{enterprise_id:E,profit_bps:5000,loss_bps:5000,approved:true},{enterprise_id:E2,profit_bps:5000,loss_bps:5000,approved:true}]}],fx:{rate:177.5}},lots:[lot],lot_detail:{lot,inventory:[item]},inventory:[item],sales:[{id:C,customer:'Client test',currency:'DZD',created_at:'2026-12-28T12:00:00Z',total_minor:'180000',paid_minor:'80000',written_off_minor:'0'}],customers:[{id:C,name:'Client test'}],wallets:[wallet],sale_wallets:[wallet],approvals:[{id:I,operation:'capital',payload:{wallet_id:W,party_id:E,amount_minor:'100000'},status:'pending',votes:[],created_at:'2026-12-28T12:00:00Z'}],team:[],audit:[],invitations:[], 'finance.details':{goods:[],debts:[],deferred:[],reinvestments:[]}, 'reports.monthly':{cash:[]},'reports.summary':{cash:[],sales:[],paid:[],party_results:[],closed_lots:0,lot_profit_minor:'0',general_expense_minor:'0',closed:null},'finance.liquidation':{current:{wallets:[wallet],rights:[]},settled:null},catalog:[],'purchase.imports':[],'notifications.get':{show_reminders:true,show_approvals:true,show_customers:true,show_suppliers:true},'receive.lots':[],'receive.items':[],reminders:{approvals:0,customer_due:[],supplier_due:[]}, 'credit.schedule':[], 'stock.alerts':[], 'reservation.deposits':[], 'supplier.history':[], 'sale.corrections':[], 'lot.cash_profit':{cost_minor:'100000',paid_minor:'150000',due_minor:'50000',recovered_profit_minor:'50000',eligible:true,reason:'eligible',shares:[{party_id:E,share_minor:'25000',advanced_minor:'0',available_minor:'25000',adjustment_minor:null}]}};
 await page.route('https://jeobjmenhpctigjpzbod.supabase.co/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.includes('/auth/v1/token'))return route.fulfill({json:{access_token:'mock',refresh_token:'mock',expires_at:Math.floor(Date.now()/1000)+3600}});
  if(path.includes('/auth/v1/logout'))return route.fulfill({json:{}});
  const body=route.request().postDataJSON();calls.push(body);
  return route.fulfill({json:values[body.op]??{id:I,status:'pending'}});
 });
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:8765/');
 await page.locator('[name=email]').fill('test@example.invalid');await page.locator('[name=password]').fill('testpassword123');await page.locator('#signin').click();
 await page.getByRole('heading',{name:'Accueil'}).waitFor();
 await page.locator('#scope select[name=p]').selectOption(P);
 await page.waitForFunction(()=>document.querySelector('main').textContent.includes('177.50'));
 const pages=['Entreprises','Partenariats','Lots','Stock','Ventes','Caisses','Confirmations','Historique','Réglages'];
 for(const name of pages){await page.locator('nav').getByRole('button',{name,exact:true}).click();await page.getByRole('heading',{name,exact:true,level:1}).waitFor();assert.equal(await page.locator('#retry').count(),0,name+' returned an error');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),name+' overflows mobile viewport');}
 await page.locator('nav').getByRole('button',{name:'Lots',exact:true}).click();await page.getByRole('button',{name:'Choisir',exact:true}).click();await page.getByRole('heading',{name:'LOT-TEST',exact:true}).waitFor();assert(await page.getByText('iPhone Test',{exact:true}).count()>0);
 const adv=page.locator('section').filter({has:page.getByRole('heading',{name:'Avance sur bénéfice',exact:true})}).locator('form');
 await adv.locator('[name=wallet_id]').selectOption(W);await adv.locator('[name=amount]').fill('20');
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='profit_advance'),adv.getByRole('button',{name:'Demander confirmation'}).click()]);
 assert(calls.some(x=>x.op==='approval.request'&&x.d.operation==='profit_advance'&&x.d.payload.lot_id===L&&x.d.payload.amount_minor==='2000'));
 await page.locator('nav').getByRole('button',{name:'Caisses',exact:true}).click();await page.locator('form').filter({has:page.locator('[name=operation]')}).locator('[name=operation]').selectOption('capital');const f=page.locator('form').filter({has:page.locator('[name=operation]')});await f.locator('[name=wallet_id]').selectOption(W);await f.locator('[name=amount]').fill('100.25');await f.getByRole('button',{name:'Demander confirmation'}).click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Statut'));
 assert(calls.some(x=>x.op==='approval.request'&&x.d.payload.amount_minor==='10025'&&x.k));
 await page.locator('nav').getByRole('button',{name:'Stock',exact:true}).click();
 const search=page.locator('form').filter({has:page.locator('[name=search]')});const previousSearchForm=await search.elementHandle();await search.locator('[name=search]').fill('100000000000001');await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='inventory'&&r.request().postDataJSON().d.search==='100000000000001'),search.getByRole('button',{name:'Rechercher'}).click()]);
 assert(calls.some(x=>x.op==='inventory'&&x.d.search==='100000000000001'));
 await page.waitForFunction(el=>!el.isConnected,previousSearchForm);
 const invoice=page.locator('form').filter({has:page.locator('[name=invoice_reference]')});
 await invoice.locator('[name=supplier]').fill('Fournisseur PDF');await invoice.locator('[name=invoice_reference]').fill('INV-TEST');await invoice.locator('[name=lot_id]').selectOption(L);await invoice.locator('[name=lines]').fill('iPhone Test;Téléphone;100000000000010;;1;435.25;CAD;0;DZD');await invoice.locator('[name=verified]').check();
 const oldInvoice=await invoice.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='purchase.import'),invoice.getByRole('button',{name:'Importer les lignes vérifiées'}).click()]);
 assert(calls.some(x=>x.op==='purchase.import'&&x.d.items[0].purchase_cost_minor==='43525'&&x.d.items[0].imei==='100000000000010'));
 await page.waitForFunction(el=>!el.isConnected,oldInvoice);

 const tr=page.locator('section').filter({has:page.getByRole('heading',{name:'Transfert entre partenariats',exact:true})});
 await tr.locator('[name=target]').selectOption(P2);await tr.getByRole('button',{name:'Choisir destination'}).click();
 const tf=tr.locator('form').filter({has:page.locator('[name=target_lot_id]')});
 await tf.locator('[name=inventory_id]').selectOption(I);await tf.locator('[name=wallet_id]').selectOption(W);await tf.locator('[name=target_lot_id]').selectOption(L);await tf.locator('[name=target_wallet_id]').selectOption(W);await tf.locator('[name=amount]').fill('1500');
 const previousTransferForm=await tf.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='transfer.create'),tf.getByRole('button',{name:'Demander transfert'}).click()]);
 assert(calls.some(x=>x.op==='transfer.create'&&x.d.target_partnership_id===P2&&x.d.amount_minor==='150000'));
 await page.waitForFunction(el=>!el.isConnected,previousTransferForm);
 const replacement=page.locator('section').filter({has:page.getByRole('heading',{name:'Remplacement fournisseur',exact:true})}).locator('form');
 await replacement.locator('[name=inventory_id]').selectOption(I);await replacement.locator('[name=supplier]').fill('Fournisseur test');await replacement.locator('[name=reason]').fill('Garantie');await replacement.locator('[name=new_imei]').fill('100000000000015');
 const oldReplacement=await replacement.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='supplier_resolve'),replacement.getByRole('button',{name:'Demander remplacement'}).click()]);
 assert(calls.some(x=>x.d.operation==='supplier_resolve'&&x.d.payload.new_imei==='100000000000015'));
 await page.waitForFunction(el=>!el.isConnected,oldReplacement);
 await page.locator('nav').getByRole('button',{name:'Ventes',exact:true}).click();await page.getByRole('heading',{name:'Ventes',level:1,exact:true}).waitFor();
 const corr=page.locator('section').filter({has:page.getByRole('heading',{name:'Correction de vente',exact:true})}).locator('form').filter({has:page.locator('[name=new_amount]')});
 await corr.locator('[name=sale_id]').selectOption(C);await corr.locator('[name=new_amount]').fill('1600');await corr.locator('[name=due_date]').fill('2027-01-15');await corr.locator('[name=reason]').fill('Prix convenu');
 const oldCorrection=await corr.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='correct_sale'),corr.getByRole('button',{name:'Demander correction'}).click()]);
 assert(calls.some(x=>x.d.operation==='correct_sale'&&x.d.payload.new_amount_minor==='160000'));
 await page.waitForFunction(el=>!el.isConnected,oldCorrection);


 await page.locator('nav').getByRole('button',{name:'Caisses',exact:true}).click();
 const goods=page.locator('section').filter({has:page.getByRole('heading',{name:'Apport marchandises',exact:true})}).locator('form');
 await goods.locator('[name=inventory_id]').selectOption(I);
 await goods.locator('[name=party_id]').selectOption(E);
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='approval.request'&&r.request().postDataJSON().d.operation==='goods_capital'),goods.getByRole('button',{name:'Demander confirmation'}).click()]);
 assert(calls.some(x=>x.op==='approval.request'&&x.d.operation==='goods_capital'&&x.d.payload.inventory_id===I));
 await page.locator('#language').click();await page.waitForFunction(()=>document.documentElement.dir==='rtl');
 await page.locator('#language').click();await page.locator('nav').getByRole('button',{name:'Accueil',exact:true}).click();await page.getByRole('heading',{name:'Accueil',exact:true,level:1}).waitFor();
 await page.screenshot({path:'/tmp/stock-phone-v2-mobile.png',fullPage:true});
 assert.equal(errors.length,0,errors.join('\n'));
 await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 console.log('PASS: login, 9 navigation pages, lot detail, currency conversion, approval request, stock lookup, invoice import, goods capital request, progressive profit advance, transfer request, supplier replacement, sale correction, RTL, mobile width, logout; no JS runtime errors.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
