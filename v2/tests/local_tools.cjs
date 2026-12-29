const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try {
 const page=await browser.newPage({serviceWorkers:'block'});
 await page.goto('http://127.0.0.1:8765/');
 const result=await page.evaluate(async()=>{
  const {extractPDF,suggestRows,parseInvoiceRows}=await import('./invoice.mjs');
  const {openDraftVault,openDeviceVault,hasLegacyPending,migrateLegacyVault}=await import('./drafts.mjs');
  const {decodeCanvas}=await import('./scanner.mjs');
  const {default:qrcode}=await import('./vendor/qrcode.mjs');
  const stream='BT /F1 12 Tf 20 700 Td (iPhone Test 100000000000001 435.25) Tj ET';
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
  let pdf='%PDF-1.4\n',offsets=[0];objs.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});const x=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n';
  const extracted=await extractPDF(new File([pdf],'invoice.pdf',{type:'application/pdf'}));
  const rows=parseInvoiceRows(suggestRows(extracted,'CAD'));
  const pair=parseInvoiceRows('Device;Téléphone;100000000000001;;1;100;CAD;0;DZD;310000000000001');
  let aliasCollision=false;try{parseInvoiceRows('Device;Téléphone;100000000000001;;1;100;CAD;0;DZD;310000000000001\nDevice;Téléphone;310000000000001;;1;100;CAD;0;DZD')}catch{aliasCollision=true;}
  const pairSafe=pair[0].attributes.imei2==='310000000000001'&&aliasCollision;
  let duplicate=false;try{const r=suggestRows(extracted,'CAD');parseInvoiceRows(r+'\n'+r)}catch{duplicate=true;}
  const qr=qrcode(0,'M');qr.addData('100000000000001');qr.make();const img=new Image();img.src=qr.createDataURL(8,32);await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;canvas.getContext('2d').drawImage(img,0,0);const decoded=await decodeCanvas(canvas);
  const account='test-'+crypto.randomUUID(),v=await openDraftVault(account,'testpassword'),draft={op:'lot.receive',d:{ids:['secret-fake-id']},k:'test-id'};
  await v.save([draft]);const ciphertext=localStorage.getItem('stock-phone-v2-drafts:'+account);const reopened=await openDraftVault(account,'testpassword');const restored=await reopened.load();
  let wrong=false,financial=false;try{await (await openDraftVault(account,'wrong-password')).load()}catch{wrong=true;}
  try{await v.save([{op:'approval.request',d:{},k:'wrong'}])}catch{financial=true;}
  const id=await v.reserve('sale.create',{currency:'CAD',amount:'123456789'},crypto.randomUUID());
  const again=await reopened.reserve('sale.create',{amount:'123456789',currency:'CAD'},crypto.randomUUID());
  const journalText=localStorage.getItem('stock-phone-v2-drafts:'+account+':requests');
  await reopened.complete(id);const next=await v.reserve('sale.create',{amount:'123456789',currency:'CAD'},crypto.randomUUID());await v.complete(next);
  const retrySafe=id===again&&next!==id&&!journalText.includes(id)&&!journalText.includes('123456789');
  const initial=await openDeviceVault(account+'-auto');await initial.save([draft]);const autoID=await initial.reserve('sale.create',{amount:'12345'},crypto.randomUUID());
  const same=await openDeviceVault(account+'-auto'),other=await openDeviceVault(account+'-other');
  const autoSafe=(await same.load())[0].k===draft.k&&(await same.reserve('sale.create',{amount:'12345'},crypto.randomUUID()))===autoID&&(await other.load()).length===0;
  const pending=await v.reserve('sale.create',{amount:'99999'},crypto.randomUUID());
  let migrationWrong=false;try{await migrateLegacyVault(account,'wrong-password')}catch{migrationWrong=hasLegacyPending(account);}
  const copy=await migrateLegacyVault(account,'testpassword');const migrationSafe=(await copy.load())[0].k===draft.k&&!hasLegacyPending(account)&&migrationWrong&&(await copy.reserve('sale.create',{amount:'99999'},crypto.randomUUID()))===pending;
  await copy.complete(pending);
  await copy.save([]);return {autoSafe,migrationSafe,extracted,rows,duplicate,pairSafe,decoded,restored,hidden:!ciphertext.includes('secret-fake-id'),wrong,financial,retrySafe,cleared:(await copy.load()).length===0};
 });
 assert.equal(result.rows.length,1);assert.equal(result.rows[0].purchase_cost_minor,'43525');assert.equal(result.rows[0].imei,'100000000000001');assert.equal(result.decoded,'100000000000001');assert.equal(result.restored[0].d.ids[0],'secret-fake-id');for(const k of ['duplicate','pairSafe','hidden','wrong','financial','retrySafe','cleared','autoSafe','migrationSafe'])assert.equal(result[k],true,k);
 console.log('PASS: synthetic PDF extraction, verified invoice parsing, duplicate rejection, real QR image decode, encrypted draft round-trip/wrong password/financial draft rejection, encrypted request ID reuse and cleanup, automatic per-account vault, legacy migration preserving pending IDs and wrong-password protection.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
