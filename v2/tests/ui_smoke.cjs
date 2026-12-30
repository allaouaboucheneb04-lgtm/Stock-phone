// Browser contract smoke test. Network is deliberately mocked; database tests
// are separate SQL integration tests. Run with Playwright and a local static server.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage();const errors=[],calls=[];let remindersUnavailable=false;
 const navTo=async(name,{all=true}={})=>{if(name==='Accueil'){await page.locator('#mobile-bar [data-item=Accueil]').click();}else{const group=['Stock','Achats','Ventes','Lots'].includes(name)?'Commerce':['Partenariats','Caisses','Confirmations','Rapports'].includes(name)?'Finance':'Plus';await page.locator('#mobile-bar [data-item='+group+']').click();await page.locator('#nav .nav-section:not(.favorites) [data-page="'+name+'"]').click();}await page.waitForFunction(()=>document.querySelector('main').getAttribute('aria-busy')==='false');if(all&&await page.locator('[data-section-tab=all]').count())await page.locator('[data-section-tab=all]').click();};

 page.on('pageerror',e=>errors.push(e.message));
 const E='11111111-1111-4111-8111-111111111111', P='22222222-2222-4222-8222-222222222222', ST='33333333-3333-4333-8333-333333333333', E2='44444444-4444-4444-8444-444444444444', L='55555555-5555-4555-8555-555555555555', I='66666666-6666-4666-8666-666666666666', W='77777777-7777-4777-8777-777777777777', C='88888888-8888-4888-8888-888888888888';
 const P2='99999999-9999-4999-8999-999999999999';
 const lot={id:L,reference:'LOT-TEST',status:'received',items:1,sold:0,source_enterprise_id:E,destination_enterprise_id:E,contract_version:1};
 const item={id:I,name:'iPhone Test',imei:'100000000000001',imei2:'310000000000001',category:'Téléphone',commercial_country:'DZ',tracking:'serial',status:'available',remaining:1,store_id:ST,purchase_cost_minor:'100000',purchase_currency:'CAD',transport_cost_minor:'800000',transport_currency:'DZD',current_dzd_cost_minor:'18550000'};
 const wallet={id:W,name:'Caisse DZD',currency:'DZD',enterprise_id:E,balance:'25000000'};
 const values={'account.profile':{email:'test@example.invalid',first_name:'Test',last_name:'Client',owner_allowed:true,preferences:{language:'fr',theme:'auto',density:'normal'}},home:{account_id:E,enterprises:[{id:E,name:'Magasin test',role:'owner',store_count:1}],partnerships:[{id:P,name:'Canada – Algérie',currency:'CAD',status:'active',parties:[{id:E,name:'Magasin test'},{id:E2,name:'Canada test'}],acting_enterprise_ids:[E]},{id:P2,name:'Second test',currency:'DZD',status:'active',acting_enterprise_ids:[E]}]},stores:[{id:ST,name:'Alger centre',country:'DZ'}],partnership:{id:P,name:'Canada – Algérie',status:'active',currency:'CAD',active_version:1,can_invite:true,stock:{total:1,available:1,sold:0,transit:0},sales:[],supplier_debts:[],parties:[{id:E,name:'Magasin test'},{id:E2,name:'Canada test'}],contracts:[{version:1,terms:{approval_count:2,stock_policy:'keep',commercial_notes:'Transport selon accord'},shares:[{enterprise_id:E,profit_bps:5000,loss_bps:5000,approved:true},{enterprise_id:E2,profit_bps:5000,loss_bps:5000,approved:true}]}],fx:{rate:177.5}},lots:[lot],lot_detail:{lot,inventory:[item]},inventory:[item],sales:[{id:C,customer:'Client test',currency:'DZD',created_at:'2026-12-28T12:00:00Z',total_minor:'180000',paid_minor:'80000',written_off_minor:'0'}],customers:[{id:C,name:'Client test'}],'finance.overview':{parties:[{party_id:E,currency:'DZD',paid_capital_minor:'15000000',goods_minor:'0',reinvested_minor:'0',withdrawn_capital_minor:'0',capital_minor:'15000000',advance_due_minor:'360000',profit_minor:'0'},{party_id:E2,currency:'CAD',paid_capital_minor:'1290000',goods_minor:'0',reinvested_minor:'0',withdrawn_capital_minor:'0',capital_minor:'1290000',advance_due_minor:'7000'}],wallets:[{...wallet,ledger_balance:wallet.balance}],pending:1},wallets:[wallet],sale_wallets:[wallet],approvals:[{id:I,operation:'capital',payload:{wallet_id:W,party_id:E,amount_minor:'100000'},status:'pending',votes:[],created_at:'2026-12-28T12:00:00Z'}],team:[],audit:[],invitations:[], 'fx.history':{historical_recovery_rate:'177',current_recovery_rate:'185',current_cad_minor:'1000000',rows:[{id:I,purpose:'recover_cost',cad_minor:'500000',dzd_minor:'86500000',rate:'173',applied_at:'2026-12-28T12:00:00Z'}]},'finance.details':{goods:[],debts:[],deferred:[],reinvestments:[]}, 'reports.monthly':{cash:[]},'reports.summary':{cash:[],sales:[],paid:[],party_results:[],closed_lots:0,lot_profit_minor:'0',general_expense_minor:'0',closed:null},'finance.liquidation':{current:{wallets:[wallet],rights:[]},settled:null},catalog:[],'purchase.imports':[],'notifications.get':{show_reminders:true,show_approvals:true,show_customers:true,show_suppliers:true},'receive.lots':[],'receive.items':[],reminders:{approvals:0,customer_due:[],supplier_due:[]}, 'credit.schedule':[], 'stock.alerts':[], 'reservation.deposits':[], 'supplier.history':[], 'sale.corrections':[], 'lot.cash_profit':{cost_minor:'100000',paid_minor:'150000',due_minor:'50000',recovered_profit_minor:'50000',eligible:true,reason:'eligible',shares:[{party_id:E,share_minor:'25000',advanced_minor:'0',available_minor:'25000',adjustment_minor:null}]}};
 await page.route('https://jeobjmenhpctigjpzbod.supabase.co/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.includes('/auth/v1/token'))return route.fulfill({json:{access_token:'mock',refresh_token:'mock',expires_at:Math.floor(Date.now()/1000)+3600}});
  if(path.includes('/auth/v1/logout'))return route.fulfill({json:{}});
  const body=route.request().postDataJSON();calls.push(body);
  if(body.op==='client.search')return route.fulfill({json:values.customers});
  if(body.op==='client.rules')return route.fulfill({json:{phone:true}});
  if(body.op==='client.save')return route.fulfill({json:{id:E2,name:body.d.name,suffix:'0123'}});
  if(body.op==='device.price.set'){values.testPrice={...body.d,revision:'test'};return route.fulfill({json:values.testPrice});}
  if(body.op==='device.commerce')return route.fulfill({json:{price:values.testPrice,status:item.status,wallets:[wallet,{id:'cad',currency:'CAD',name:'Canada'}],reservation:values.testReservation,sale:values.testSale}});
  if(body.op==='reservation.create'){
   item.status='reserved';values.testReservation={customer_id:C,customer:'Test',wallet_id:W,deposit_minor:body.d.deposit_minor,currency:'DZD',expires_at:body.d.expires_at};
   return route.fulfill({json:{id:I}});
  }
  if(body.op==='sale.create'&&values.testReservation){
   item.status='sold';values.testSale={id:C,customer:'Test',currency:'DZD',total_minor:body.d.amount_minor,written_off_minor:'0',payments:[{minor:'2000000'},{minor:body.d.paid_minor}]};
   return route.fulfill({json:{id:C}});
  }
  if(body.op==='payment.add'){values.testSale.payments.push({minor:body.d.amount_minor});return route.fulfill({json:{id:C}});}
  if(body.op==='invite.create'){const code='12345678-1234-4234-8234-123456789abc';values['invitations.sent']=[{email:body.d.email,status:'pending',expires_at:'2027-01-05T12:00:00Z',code}];return route.fulfill({json:{code}});}
  if(body.op==='sale.batch')return route.fulfill({json:{id:I,total_minor:'150000',paid_minor:'150000',currency:'DZD',due_minor:'0',sales:[]}});
  if(body.op==='invitations.sent')return route.fulfill({json:values['invitations.sent']||[]});
  if(remindersUnavailable&&body.op==='reminders')return route.fulfill({status:400,json:{message:'column reference "id" is ambiguous',code:'42702'}});
  return route.fulfill({json:values[body.op==='approvals.inbox'?'approvals':body.op==='partnership.center'?'partnership':body.op]??{id:I,status:'pending'}});
 });
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:8765/');
 if(process.env.DESIGN_AUDIT){
  const fs=require('node:fs'),out=process.env.DESIGN_OUT||'/tmp/sp-design/after';fs.mkdirSync(out,{recursive:true});
  for(const scheme of ['light','dark']){
   await page.emulateMedia({colorScheme:scheme,reducedMotion:'reduce'});
   for(const width of [320,375,768,1440]){
    await page.setViewportSize({width,height:812});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'login overflow '+width);
    if(width===375||width===1440)await page.screenshot({path:out+'/Connexion-'+scheme+'-'+width+'.png'});
   }
  }
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});await page.setViewportSize({width:390,height:844});
 }
 await page.locator('[name=email]').fill('test@example.invalid');await page.locator('[name=password]').fill('testpassword123');await page.locator('#signin').click();
 await page.getByRole('heading',{name:'Accueil'}).waitFor();
 await page.locator('#scope-summary').click();await page.locator('#scope select[name=p]').selectOption(P);
 await page.waitForFunction(()=>document.querySelector('main').textContent.includes('177.50'));
 if(process.env.DESIGN_AUDIT){
 const fs=require('node:fs'),out=process.env.DESIGN_OUT||'/tmp/sp-design/after';fs.mkdirSync(out,{recursive:true});
 // A previous language pass may already have the same lot open. Wait for
 // the clicked control to be replaced before measuring the new layout.
 const openDetail=async(selector,key)=>{
  const control=page.locator(selector).first();
  const previous=await control.elementHandle();
  await control.click();
  await page.waitForFunction(el=>!el.isConnected&&document.querySelector('main').getAttribute('aria-busy')==='false',previous);
  await page.locator('section[data-section-key="'+key+'"]').waitFor({state:'visible'});
 };
 const allPages=['Accueil','Entreprises','Partenariats','Lots','Stock','Achats','Ventes','Caisses','Rapports','Confirmations','Outils','Historique','Réglages'];
 const check=async(name,size,mode)=>{
   const issues=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,unlabelled:[...document.querySelectorAll('main input,main select,main textarea')].filter(e=>e.offsetWidth&&(!e.labels?.length&&!e.getAttribute('aria-label'))).map(e=>e.id||e.name),small:[...document.querySelectorAll('main button')].filter(e=>e.offsetWidth&&(e.getBoundingClientRect().height<43||e.getBoundingClientRect().width<43)).map(e=>e.textContent.slice(0,30)),top:document.querySelector('main').getBoundingClientRect().top}));
   assert(issues.overflow<=1,name+' '+mode+' '+size.width+' overflow '+JSON.stringify(issues));assert(!issues.unlabelled.length,name+' unlabeled '+JSON.stringify(issues));assert(!issues.small.length,name+' small targets '+JSON.stringify(issues));
   if(size.width<=760){
    const actions=await page.evaluate(()=>{
     const problems=[];
     for(const block of document.querySelectorAll('.hub-actions')){
      const buttons=[...block.querySelectorAll('.hub-action')].filter(b=>b.offsetWidth);
      const container=block.getBoundingClientRect();
      for(const b of buttons){
       const box=b.getBoundingClientRect();
       if(box.width<(container.width-12)/2-1)problems.push('narrow button: '+b.textContent);
       const walker=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);
       while(walker.nextNode()){
        const node=walker.currentNode;
        for(const word of node.textContent.matchAll(/[^\s]+/gu)){
         const range=document.createRange();
         range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
         const rects=[...range.getClientRects()].filter(r=>r.width>0);
         if(rects.some(r=>r.left<box.left-1||r.right>box.right+1)||new Set(rects.map(r=>Math.round(r.top))).size>1)
          problems.push('broken word: '+word[0]+' in '+b.textContent);
        }
       }
      }
     }
     return problems;
    });
    assert.deepEqual(actions,[],name+' '+mode+' '+size.width+' quick actions: '+JSON.stringify(actions));
   }
   if(size.width>=768)assert(issues.top<130,name+' vertical alignment '+JSON.stringify(issues));
 };
 for(const mode of ['light-fr','dark-ar']){
  await page.emulateMedia({colorScheme:mode==='light-fr'?'light':'dark',reducedMotion:'reduce'});
  await page.setViewportSize({width:375,height:812});
  if(mode==='dark-ar'){await page.locator('#language').click();await page.waitForFunction(()=>document.documentElement.dir==='rtl'&&document.querySelector('main').getAttribute('aria-busy')==='false');}
  for(const name of allPages){
   await page.setViewportSize({width:375,height:812});await navTo(name,{all:false});
   if(await page.locator('#scope-panel').getAttribute('open')!==null)await page.locator('#scope-summary').click();
   if(await page.locator('[data-section-tab=all]').count()){const before=calls.length;const count=await page.locator('main > section').count();await page.locator('[data-section-tab=all]').click();assert.equal(await page.locator('main > section:not([hidden])').count(),count);assert.equal(calls.length,before);await page.locator('[data-section-tab]').first().click();}
   for(const size of [{width:320,height:640},{width:375,height:812},{width:768,height:1024},{width:844,height:390},{width:1440,height:900}]){
    await page.setViewportSize(size);await check(name,size,mode);
    if(size.width===375||size.width===1440)await page.screenshot({path:out+'/'+name+'-'+mode+'-'+size.width+'.png'});
   }
   await page.setViewportSize({width:375,height:812});await page.evaluate(()=>document.documentElement.style.fontSize='20px');await check(name,{width:375},mode+'-125pct');await page.evaluate(()=>document.documentElement.style.fontSize='');
  }
  await page.setViewportSize({width:375,height:812});
  await navTo('Lots',{all:false});await openDetail('section[data-section-key="Lots"] button','LOT-TEST');
  for(const width of [375,1440]){await page.setViewportSize({width,height:812});await check('Lot détaillé',{width},mode);await page.locator('section[data-section-key="LOT-TEST"]').scrollIntoViewIfNeeded();await page.screenshot({path:out+'/Lot-detail-'+mode+'-'+width+'.png'});}
  await page.setViewportSize({width:375,height:812});
  await navTo('Stock',{all:false});await openDetail('[data-device]','Fiche produit');
  for(const width of [375,1440]){await page.setViewportSize({width,height:812});await check('Fiche produit',{width},mode);await page.screenshot({path:out+'/Fiche-produit-'+mode+'-'+width+'.png'});}
  await page.setViewportSize({width:375,height:812});await page.locator('#mobile-bar [data-item=Scanner]').click();await page.locator('dialog[open]').waitFor();await page.screenshot({path:out+'/Scanner-'+mode+'-375.png'});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.keyboard.press('Escape');
 }
 assert.equal(errors.length,0,errors.join('\n'));console.log('PASS design: 13 screens x 2 themes/languages x 5 widths + 125% text; all section tabs reveal their content without RPC.');
 await browser.close();return;
 }
 remindersUnavailable=true;await page.getByRole('button',{name:'Actualiser',exact:true}).click();await page.getByText('Rappels temporairement indisponibles. Actualise pour réessayer.').waitFor();assert(await page.getByRole('heading',{name:'Accueil',exact:true}).isVisible());assert(await page.getByRole('button',{name:'Voir le stock',exact:true}).first().isVisible());remindersUnavailable=false;await page.getByRole('button',{name:'Actualiser',exact:true}).click();await page.getByText('Confirmations en attente',{exact:true}).waitFor();
 const initialPartner=values.partnership;
 values.partnership={...initialPartner,status:'draft',contracts:[]};
 await navTo('Partenariats',{all:false});await page.locator('[data-section-tab=Invitations]').click();await page.getByRole('heading',{name:'Inviter un partenaire',exact:true}).waitFor();
 const invitation=page.locator('section[data-section-key="Inviter un partenaire"]');
 await invitation.locator('[name=email]').fill('partner@example.invalid');
 await invitation.getByRole('button',{name:'Générer le code'}).click();
 await page.locator('.invitation-code').waitFor();assert.equal(await page.locator('.invitation-code').inputValue(),'12345678-1234-4234-8234-123456789abc');
 await navTo('Stock',{all:false});await navTo('Partenariats',{all:false});await page.locator('[data-section-tab=Invitations]').click();assert(await page.locator('.invitation-code').isVisible());
 values.partnership=initialPartner;values['invitations.sent']=[];await navTo('Partenariats',{all:false});await page.locator('[data-section-tab=Contrats]').click();await page.getByText('Transport selon accord',{exact:true}).first().waitFor();await page.getByText('Proposer une modification',{exact:true}).click();assert.equal(await page.locator('[name=profit0]').inputValue(),'50');assert.equal(await page.locator('[name=profit1]').inputValue(),'50');assert.equal(await page.locator('[name=commercial_notes]').inputValue(),'Transport selon accord');
 await navTo('Achats',{all:false});await page.locator('[data-section-tab="Achat unitaire"]').click();
 const newProduct=page.locator('section[data-section-key="Ajouter un produit"]');await newProduct.waitFor();
 await newProduct.locator('input[name=name]').fill('Brouillon test');
 const tabCalls=calls.length;await page.locator('[data-section-tab=Factures]').click();assert(!await newProduct.isVisible());
 await page.locator('[data-section-tab="Achat unitaire"]').click();assert.equal(await newProduct.locator('input[name=name]').inputValue(),'Brouillon test');assert.equal(calls.length,tabCalls);
  const pages=['Entreprises','Partenariats','Lots','Stock','Achats','Ventes','Caisses','Rapports','Confirmations','Outils','Historique','Réglages'];
 for(const name of pages){await navTo(name);await page.getByRole('heading',{name,exact:true,level:1}).waitFor();assert.equal(await page.locator('#retry').count(),0,name+' returned an error');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),name+' overflows mobile viewport');}
 await navTo('Lots');await page.getByRole('button',{name:'Choisir',exact:true}).click();await page.getByRole('heading',{name:'LOT-TEST',exact:true}).waitFor();assert(await page.getByText('iPhone Test',{exact:true}).count()>0);
 const adv=page.locator('section').filter({has:page.getByRole('heading',{name:'Avance sur bénéfice',exact:true})}).locator('form');
 await adv.locator('[name=wallet_id]').selectOption(W);await adv.locator('[name=amount]').fill('20');
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='profit_advance'),adv.getByRole('button',{name:'Demander confirmation'}).click()]);
 assert(calls.some(x=>x.op==='approval.request'&&x.d.operation==='profit_advance'&&x.d.payload.lot_id===L&&x.d.payload.amount_minor==='2000'));
 // FIFO uses the existing lot cash-profit request; no extra status request.
 values['lot.cash_profit']={...values['lot.cash_profit'],fifo_mode:true,closure_ready:false,costs_recovered:true,blockers:['stock_remaining'],remaining_quantity:'1',allocated_cad_minor:'100000',unallocated_receipts_dzd_minor:'50000',result_dzd_minor:'50000',rate:'180.5',eligible:false,reason:'fifo_distribution_pending',shares:[{party_id:E,share_minor:'25000',advanced_minor:'0',available_minor:'0'}]};
 await navTo('Stock');await page.getByRole('heading',{name:'Stock',level:1,exact:true}).waitFor();
 await navTo('Lots');await page.getByRole('heading',{name:'Récupération et clôture',exact:true}).waitFor();
 assert(await page.getByText('Coûts récupérés',{exact:true}).isVisible());assert(await page.getByText('Stock restant',{exact:true}).isVisible());assert.equal(await page.getByRole('heading',{name:'Clôturer le lot',exact:true}).count(),0);assert.equal(await page.getByRole('heading',{name:'Avance sur bénéfice',exact:true}).count(),0);
 assert(!calls.some(x=>x.op==='recovery.settlement'));
 values['lot.cash_profit']={...values['lot.cash_profit'],closure_ready:true,blockers:[],remaining_quantity:'0'};
 await navTo('Stock');await page.getByRole('heading',{name:'Stock',level:1,exact:true}).waitFor();
 await navTo('Lots');await page.getByRole('heading',{name:'Clôturer le lot',exact:true}).waitFor();
 assert(await page.getByText('Clôture possible',{exact:true}).isVisible());
 const closeForm=page.locator('section').filter({has:page.getByRole('heading',{name:'Clôturer le lot',exact:true})});
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='close_lot'),closeForm.getByRole('button',{name:'Demander confirmation'}).click()]);
 assert(calls.some(x=>x.op==='approval.request'&&x.d.operation==='close_lot'&&x.d.payload.lot_id===L));
 await navTo('Caisses');assert(await page.getByText('Mise de fonds versée').first().isVisible());assert(await page.getByText('Avances à rembourser').first().isVisible());await page.getByRole('heading',{name:'Historique de change',exact:true}).waitFor();assert(await page.getByText('177.00 DA/CAD',{exact:true}).isVisible());await page.locator('form').filter({has:page.locator('[name=operation]')}).locator('[name=operation]').selectOption('capital');const f=page.locator('form').filter({has:page.locator('[name=operation]')});await f.locator('[name=wallet_id]').selectOption(W);await f.locator('[name=amount]').fill('100.25');await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='capital'),f.getByRole('button',{name:'Demander confirmation'}).click()]);await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Statut'));
 assert(calls.some(x=>x.op==='approval.request'&&x.d.payload.amount_minor==='10025'&&x.k));
 await navTo('Stock');
 const search=page.locator('form').filter({has:page.locator('[name=search]')});const previousSearchForm=await search.elementHandle();await search.locator('[name=search]').fill('310000000000001');await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='inventory'&&r.request().postDataJSON().d.search==='310000000000001'),search.getByRole('button',{name:'Rechercher'}).click()]);
 assert(calls.some(x=>x.op==='inventory'&&x.d.search==='310000000000001'));
 await page.waitForFunction(el=>!el.isConnected,previousSearchForm);
 await page.locator('[data-device]').first().click();await page.getByRole('heading',{name:'Fiche produit',exact:true}).waitFor();
 assert(await page.getByText('310000000000001',{exact:true}).count()>0);
 const devicePanel=label=>page.locator('details.device-action').filter({has:page.locator('summary').getByText(label,{exact:true})});
 const openDevicePanel=async label=>{const p=devicePanel(label);await p.locator('summary').click();return p.locator('form');};
 const submitDevice=async f=>{const old=await f.elementHandle();await f.locator('[type=submit]').click();await page.waitForFunction(el=>!el.isConnected,old,{timeout:5000});};
 const edit=await openDevicePanel('Modifier la fiche');
 await edit.locator('[name=color]').fill('Bleu');await edit.locator('[name=reason]').fill('Test');await submitDevice(edit);
 assert(calls.some(x=>x.op==='device.specs'&&x.d.inventory_id===I&&x.d.color==='Bleu'&&!x.d.purchase_cost_minor));
 await page.locator('#buy-again').click();
 const unit=page.locator('section[data-section-key="Ajouter un produit"] form');
 await unit.waitFor();
 assert.equal(await unit.locator('[name=name]').inputValue(),item.name);
 for(const key of ['imei','imei2','purchase'])assert.equal(await unit.locator('[name='+key+']').inputValue(),'');
 await unit.locator('[data-buy-scan=imei]').click();
 await page.locator('.scanner-dialog input[name=code]').fill('300000000000009');
 await page.locator('.scanner-dialog button[type=submit]').click();
 await unit.locator('[name=lot_id]').selectOption(L);
 await unit.locator('[name=purchase]').fill('435.25');
 await unit.locator('[name=commercial_country]').fill('DZ');
 await submitDevice(unit);
 assert(calls.some(x=>x.op==='inventory.add'&&x.d.imei==='300000000000009'&&x.d.purchase_cost_minor==='43525'&&x.d.lot_id===L&&x.k));
 await page.locator('.device-head').waitFor();
 assert(calls.some(x=>x.op==='inventory'&&x.d.search===I));
 const priceEditor=await openDevicePanel('Fixer le prix');
 await priceEditor.locator('[name=suggested]').fill('155000');await submitDevice(priceEditor);
 assert(calls.some(x=>x.op==='device.price.set'&&x.d.amount_minor==='15500000'&&x.d.currency==='DZD'));
 const reserve=await openDevicePanel('Réserver');
 await reserve.locator('[name=deposit]').fill('20000');
 await reserve.locator('.client-open').click();
 const picker=page.locator('dialog.client-dialog');
 await picker.locator('[name=query]').fill('Client test');
 await picker.locator('[data-find] button').click();
 await picker.locator('[data-matches] button').first().click();
 assert.equal(await reserve.locator('[name=customer_id]').inputValue(),C);
 await reserve.locator('.client-open').click();
 await picker.locator('[name=query]').fill('Nouvelle personne');
 await picker.locator('[data-new]').click();
 assert.equal(await picker.locator('[name=name]').inputValue(),'Nouvelle personne');
 await picker.locator('[name=phone]').fill('0555000123');
 await picker.locator('[data-save] button').click();
 await picker.waitFor({state:'detached'});
 assert.equal(await reserve.locator('[name=customer_id]').inputValue(),E2);
 assert.equal(await reserve.locator('[name=deposit]').inputValue(),'20000');

 await reserve.locator('[name=customer_id]').selectOption(C);await reserve.locator('[name=expires]').fill('2099-12-31T14:00');
 await reserve.locator('[name=deposit]').fill('20000');await submitDevice(reserve);
 assert(calls.some(x=>x.op==='reservation.create'&&x.d.id===I&&x.d.deposit_minor==='2000000'&&x.k));
 const credit=await openDevicePanel('Vendre par tranches');
 assert.equal(await credit.locator("[name=amount]").inputValue(),"155000.00");
 assert.equal(await credit.locator('option[value=cad]').count(),0);
 await credit.locator('[name=amount]').fill('150000');await credit.locator('[name=paid]').fill('50000');await credit.locator('[name=due_date]').fill('2099-12-31');await submitDevice(credit);
 assert(calls.some(x=>x.op==='sale.create'&&x.d.customer_id===C&&x.d.inventory_id===I&&x.d.paid_minor==='5000000'&&x.d.wallet_id===W&&x.k));
 for(let n=0;n<2;n++){
  const pay=await openDevicePanel('Enregistrer un versement');
  await pay.locator('[name=amount]').fill('40000');await submitDevice(pay);
 }
 assert.equal(calls.filter(x=>x.op==='payment.add'&&x.d.sale_id===C&&x.d.amount_minor==='4000000'&&x.k).length,2);
 assert.equal(await devicePanel('Enregistrer un versement').count(),0);
 item.status='available';delete values.testReservation;delete values.testSale;delete values.testPrice;
 await page.locator('#stock-group').click();await page.locator('.stock-group').first().waitFor();
 await navTo('Achats');await page.getByRole('heading',{name:'Achats',exact:true,level:1}).waitFor();
 const invoice=page.locator('form').filter({has:page.locator('[name=invoice_reference]')});
 await invoice.locator('[name=supplier]').fill('Fournisseur PDF');await invoice.locator('[name=invoice_reference]').fill('INV-TEST');await invoice.locator('[name=lot_id]').selectOption(L);await invoice.locator('[name=lines]').fill('iPhone Test;Téléphone;100000000000010;;1;435.25;CAD;0;DZD;310000000000010');await invoice.locator('[name=verified]').check();await invoice.locator('[name=commercial_country]').fill('DZ');
 const oldInvoice=await invoice.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='purchase.import'),invoice.getByRole('button',{name:'Importer les lignes vérifiées'}).click()]);
 assert(calls.some(x=>x.op==='purchase.import'&&x.d.items[0].purchase_cost_minor==='43525'&&x.d.items[0].imei==='100000000000010'&&x.d.items[0].attributes.commercial_country==='DZ'&&x.d.items[0].attributes.imei2==='310000000000010'));
 await page.waitForFunction(el=>!el.isConnected,oldInvoice);

 await navTo('Stock');await page.getByRole('heading',{name:'Stock',exact:true,level:1}).waitFor();
 const tr=page.locator('section').filter({has:page.getByRole('heading',{name:'Transfert entre partenariats',exact:true})});
 await tr.locator('[name=target]').selectOption(P2);await tr.getByRole('button',{name:'Choisir destination'}).click();
 const tf=tr.locator('form').filter({has:page.locator('[name=target_lot_id]')});
 await tf.locator('[name=inventory_id]').selectOption(I);await tf.locator('[name=wallet_id]').selectOption(W);await tf.locator('[name=target_lot_id]').selectOption(L);await tf.locator('[name=target_wallet_id]').selectOption(W);await tf.locator('[name=amount]').fill('1500');
 const previousTransferForm=await tf.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='transfer.create'),tf.getByRole('button',{name:'Demander transfert'}).click()]);
 assert(calls.some(x=>x.op==='transfer.create'&&x.d.target_partnership_id===P2&&x.d.amount_minor==='150000'));
 await page.waitForFunction(el=>!el.isConnected,previousTransferForm);
 await navTo('Achats');await page.getByRole('heading',{name:'Achats',exact:true,level:1}).waitFor();
 const replacement=page.locator('section').filter({has:page.getByRole('heading',{name:'Remplacement fournisseur',exact:true})}).locator('form');
 await replacement.locator('[name=inventory_id]').selectOption(I);await replacement.locator('[name=supplier]').fill('Fournisseur test');await replacement.locator('[name=reason]').fill('Garantie');await replacement.locator('[name=new_imei]').fill('100000000000015');await replacement.locator('[name=new_imei2]').fill('310000000000015');
 const oldReplacement=await replacement.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='supplier_resolve'),replacement.getByRole('button',{name:'Demander remplacement'}).click()]);
 assert(calls.some(x=>x.d.operation==='supplier_resolve'&&x.d.payload.new_imei==='100000000000015'&&x.d.payload.new_imei2==='310000000000015'));
 await page.waitForFunction(el=>!el.isConnected,oldReplacement);
 values.inventory.push({...item,id:E2,imei:'100000000000008',imei2:null});
 await navTo('Ventes');await page.getByRole('heading',{name:'Ventes',level:1,exact:true}).waitFor();
 const cart=page.locator('#sale-cart');await cart.waitFor();
 await cart.locator('[data-cart-choice]').selectOption(I);await cart.locator('[data-cart-action=add]').click();
 await cart.locator('[data-cart-choice]').selectOption(I);await cart.locator('[data-cart-action=add]').click();
 assert.equal(await cart.locator('.cart-line').count(),1);
 await cart.locator('[data-line-field=price]').fill('1500');
 await cart.locator('[data-cart-field=wallet]').selectOption(W);
 assert.equal(await cart.locator('[data-cart-field=paid]').inputValue(),'1500.00');
 await cart.locator('[data-cart-choice]').selectOption(E2);await cart.locator('[data-cart-action=add]').click();
 await cart.locator('[data-line-field=price]').last().fill('750');
 assert(await cart.locator('[data-cart-action=commit]').isDisabled());
 await cart.locator('[data-cart-field=customer]').selectOption(C);
 assert(await cart.locator('[data-cart-action=commit]').isEnabled());
 await cart.locator('[data-cart-action=remove]').last().click();
 await cart.locator('[data-cart-field=customer]').selectOption('');
 assert(await cart.locator('[data-cart-action=commit]').isEnabled());
 values.inventory.pop();
 page.once('dialog',d=>d.accept());
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='sale.batch'),cart.locator('[data-cart-action=commit]').click()]);
 assert(calls.some(x=>x.op==='sale.batch'&&x.d.lines.length===1&&x.d.lines[0].paid_minor==='150000'));
 await page.waitForFunction(()=>document.querySelector('main').getAttribute('aria-busy')==='false');await page.locator('[data-section-tab=all]').click();
 const cash=page.locator('section').filter({has:page.getByRole('heading',{name:'Vendre',exact:true})}).locator('form');
 const storeSelect=page.locator('#scope select[name=s]');if(await storeSelect.inputValue()!==ST){const old=await cash.elementHandle();await storeSelect.selectOption(ST);await page.waitForFunction(el=>!el.isConnected,old);}
 await cash.locator('[name=inventory_id]').selectOption(I);
 await cash.locator('[name=wallet_id]').selectOption(W);
 await cash.locator('[name=amount]').fill('1500');await cash.locator('[name=paid]').fill('1000');
 const beforeAnonymousCredit=calls.length;
 await cash.getByRole('button',{name:'Enregistrer la vente'}).click();
 await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('client identifié'));
 assert(!calls.slice(beforeAnonymousCredit).some(x=>x.op==='sale.create'));
 await cash.locator('[name=paid]').fill('1500');
 const oldCash=await cash.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='sale.create'),cash.getByRole('button',{name:'Enregistrer la vente'}).click()]);
 assert(calls.some(x=>x.op==='sale.create'&&!x.d.customer_id&&x.d.paid_minor==='150000'));await page.waitForFunction(el=>!el.isConnected,oldCash);
 const corr=page.locator('section').filter({has:page.getByRole('heading',{name:'Correction de vente',exact:true})}).locator('form').filter({has:page.locator('[name=new_amount]')});
 await corr.locator('[name=sale_id]').selectOption(C);await corr.locator('[name=new_amount]').fill('1600');await corr.locator('[name=due_date]').fill('2027-01-15');await corr.locator('[name=reason]').fill('Prix convenu');
 const oldCorrection=await corr.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().d.operation==='correct_sale'),corr.getByRole('button',{name:'Demander correction'}).click()]);
 assert(calls.some(x=>x.d.operation==='correct_sale'&&x.d.payload.new_amount_minor==='160000'));
 await page.waitForFunction(el=>!el.isConnected,oldCorrection);


 await navTo('Caisses');
 const goods=page.locator('section').filter({has:page.getByRole('heading',{name:'Apport marchandises',exact:true})}).locator('form');
 await goods.locator('[name=inventory_id]').selectOption(I);
 await goods.locator('[name=party_id]').selectOption(E);
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='approval.request'&&r.request().postDataJSON().d.operation==='goods_capital'),goods.getByRole('button',{name:'Demander confirmation'}).click()]);
 assert(calls.some(x=>x.op==='approval.request'&&x.d.operation==='goods_capital'&&x.d.payload.inventory_id===I));
 await navTo('Réglages');
 const migration=page.locator('section').filter({has:page.getByRole('heading',{name:'Code de migration ou invitation',exact:true})}).locator('form');
 await migration.locator('[name=code]').fill('77777777-7777-4777-8777-777777777777');
 const previousClaim=await migration.elementHandle();
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='invite.accept'),migration.getByRole('button',{name:'Accepter',exact:true}).click()]);
 assert(calls.some(x=>x.op==='invite.accept'&&x.d.code==='77777777-7777-4777-8777-777777777777'));
 await page.waitForFunction(el=>!el.isConnected,previousClaim);
 const profile=page.locator('section').filter({has:page.getByRole('heading',{name:'Compte',exact:true})}).locator('form');
 await profile.locator('[name=theme]').selectOption('dark');
 await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/')&&r.request().postDataJSON().op==='account.profile.set'),profile.getByRole('button',{name:'Enregistrer le profil'}).click()]);
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
 assert(calls.some(x=>x.op==='account.profile.set'&&x.d.preferences.theme==='dark'));
 assert(await page.locator('#mobile-bar [data-item=Scanner]').isVisible());
 await page.locator('#language').click();await page.waitForFunction(()=>document.documentElement.dir==='rtl');
 await page.locator('#language').click();await navTo('Accueil');await page.getByRole('heading',{name:'Accueil',exact:true,level:1}).waitFor();
 await page.locator('details.layout-settings summary').click();
 await page.locator('[data-widget=monthly]').uncheck();
 await page.waitForFunction(()=>!document.querySelector('main').textContent.includes('Rapport mensuel')||!document.querySelector('main section h2')?.textContent.includes('Rapport mensuel'));
 await navTo('Outils');await page.locator('#imei-input').fill('490154203237518');await page.locator('#imei-tool button').click();assert((await page.locator('#imei-result').textContent()).includes('valide (Luhn)'));
 await page.locator('#fx-cad').fill('100');await page.locator('#fx-rate').fill('175');await page.locator('#fx-tool button').click();assert((await page.locator('#fx-result').textContent()).replace(/\s/g,'').includes('17500'));
 await navTo('Rapports');await page.getByRole('heading',{name:'Rapport mensuel',exact:true}).waitFor();
 await page.evaluate(()=>{if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{throw Error('Mock camera unavailable');};});
 await page.locator('#mobile-bar [data-item=Scanner]').click();await page.locator('.scanner-dialog').waitFor();
 await page.locator('.scanner-dialog input[name=code]').fill('310000000000001');await page.locator('.scanner-dialog button[type=submit]').click();
 await page.getByRole('heading',{name:'Stock',level:1,exact:true}).waitFor();assert(calls.some(x=>x.op==='inventory'&&x.d.search==='310000000000001'));

 await navTo('Accueil');await page.getByRole('heading',{name:'Accueil',level:1,exact:true}).waitFor();
 assert.equal(await page.locator('#mobile-bar button').count(),5);
 await page.locator('#mobile-bar [data-item=Commerce]').click();
 await page.locator('#nav-search').fill('Stock');
 assert(await page.locator('#nav').getByRole('button',{name:'Stock',exact:true}).isVisible());
 assert(!(await page.locator('#nav').getByRole('button',{name:'Ventes',exact:true}).isVisible()));
 await page.locator('#menu-close').click();
 for(const width of [375,768,1024,1440]){
   await page.setViewportSize({width,height:900});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow at '+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('#favorite-current').click();assert(await page.locator('#nav .favorites [data-page=Accueil]').count()===1);await page.locator('#favorite-current').click();
 await page.screenshot({path:'/tmp/stock-phone-v2-mobile.png',fullPage:true});
 assert.equal(errors.length,0,errors.join('\n'));
 await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 // Verify the owner-only menus and price presentation do not leak in an employee session.
 values.home={account_id:E2,enterprises:[{id:E,name:'Employé test',role:'employee'}],partnerships:[{id:P,name:'Canada – Algérie',currency:'CAD',status:'active'}]};
 values['account.profile']={...values['account.profile'],owner_allowed:false};
 const beforeEmployee=calls.length;
 await page.locator('[name=email]').fill('employee@example.invalid');await page.locator('[name=password]').fill('testpassword123');await page.locator('#signin').click();
 await page.getByRole('heading',{name:'Accueil',exact:true,level:1}).waitFor();
 await navTo('Stock');await page.locator('.inventory-card').first().waitFor();
 assert.equal(await page.locator('.inventory-end strong').count(),0);
 assert.equal(await page.locator('#nav [data-page=Caisses],#nav [data-page=Rapports],#nav [data-page=Achats]').count(),0);
 assert(!calls.slice(beforeEmployee).some(c=>['wallets','reports.summary','finance.details'].includes(c.op)));
 await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 values.home={account_id:P2,enterprises:[],partnerships:[]};
 await page.locator('[name=email]').fill('new@example.invalid');await page.locator('[name=password]').fill('testpassword123');await page.locator('#signin').click();
 await page.getByRole('heading',{name:'Activer les accès',exact:true}).waitFor();
 assert(await page.locator('main input[name=code]').isVisible());
 await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 console.log('PASS: login, 12 navigation pages plus accueil, lot detail, FIFO cost recovery and closure gating/approval, currency conversion, approval request, secondary IMEI stock lookup, dual IMEI invoice import, FX history, goods capital request, progressive profit advance, transfer request, supplier replacement, sale correction, anonymous cash sale and rejected anonymous credit, commercial destination on import, migration invitation submission, profile preferences, theme, central scanner, RTL, mobile width, logout; no JS runtime errors.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
