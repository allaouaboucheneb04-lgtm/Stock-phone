const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
 const url=process.env.TEST_URL||'http://127.0.0.1:8765/';
 let enabled=false,challenge='',exchanged=false;
 await page.route('https://jeobjmenhpctigjpzbod.supabase.co/**',async r=>{
 const u=new URL(r.request().url());
 if(u.pathname==='/auth/v1/settings')return r.fulfill({json:{external:{google:enabled}}});
 if(u.pathname==='/auth/v1/authorize'){
  assert.equal(u.searchParams.get('provider'),'google');assert.equal(u.searchParams.get('code_challenge_method'),'s256');assert.equal(u.searchParams.get('redirect_to'),url);
  challenge=u.searchParams.get('code_challenge');return r.fulfill({status:302,headers:{location:url+'?code=mock_code'}});
 }
 if(u.pathname==='/auth/v1/token'){
  assert.equal(u.searchParams.get('grant_type'),'pkce');const d=r.request().postDataJSON();assert.equal(d.auth_code,'mock_code');assert.equal(createHash('sha256').update(d.code_verifier).digest('base64url'),challenge);exchanged=true;
  return r.fulfill({json:{access_token:'mock',refresh_token:'mock',expires_at:Math.floor(Date.now()/1000)+3600}});
 }
 if(u.pathname==='/auth/v1/logout')return r.fulfill({json:{}});
 const d=r.request().postDataJSON();
 return r.fulfill({json:d.op==='home'?{account_id:'mock-google',enterprises:[],partnerships:[]}:d.op==='account.profile'?{email:'test@example.invalid',preferences:{}}:d.op==='reminders'?{approvals:0,customer_due:[],supplier_due:[]}:[]});
 });
 await page.goto(url);
 await page.locator('#google-signin').click();await page.getByText('Connexion Google pas encore activée sur le serveur.',{exact:false}).waitFor();
 enabled=true;await page.locator('#google-signin').click();await page.getByRole('heading',{name:'Accueil',exact:true}).waitFor();assert(!await page.locator('#vault-panel').isVisible());
 assert(exchanged);assert.equal(page.url(),url);
 // Reconnect with an old encrypted draft and journal. Only this one-time recovery may prompt.
 await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 await page.evaluate(async()=>{const {openDraftVault}=await import('./drafts.mjs');const v=await openDraftVault('mock-google','phrase locale test 12345');const d={ids:['fixture-id']},k=await v.reserve('lot.receive',d,crypto.randomUUID());await v.save([{op:'lot.receive',d,k}]);});
 await page.locator('#google-signin').click();await page.locator('#vault-panel').waitFor({state:'visible'});
 await page.locator('#vault-password').fill('phrase locale test 12345');await page.locator('#vault-submit').click();await page.locator('#vault-panel').waitFor({state:'hidden'});
 assert(await page.evaluate(()=>localStorage.getItem('stock-phone-v2-drafts:mock-google')===null));
 page.on('dialog',d=>d.accept());await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 await page.locator('#google-signin').click();await page.getByRole('heading',{name:'Accueil',exact:true}).waitFor();assert(!await page.locator('#vault-panel').isVisible());assert(await page.getByRole('button',{name:'Synchroniser (1)'}).count()===1);
 
 await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});
 await page.goto(url+'?code=unrequested');await page.getByText('Connexion Google non terminée.',{exact:false}).waitFor();assert.equal(page.url(),url);
 console.log('PASS Google: disabled provider, PKCE challenge/exchange, automatic local protection, one-time legacy recovery and repeat login, logout, unsolicited callback rejected (mock provider)');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
