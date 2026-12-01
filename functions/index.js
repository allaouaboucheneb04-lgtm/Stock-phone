const {onCall,HttpsError} = require('firebase-functions/v2/https');
const {defineString} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {randomBytes} = require('node:crypto');
initializeApp();
const db=getFirestore();
const site=defineString('SHOP_SITE_URL');
const fail=(code,message)=>{throw new HttpsError(code,message);};
const emailOf=r=>String(r.auth.token.email || '').trim().toLowerCase();
function requireUser(r) {
  if(!r.auth) fail('unauthenticated','Connectez-vous.');
  return db.collection('members').doc(r.auth.uid);
}
exports.inviteMember=onCall(async r=>{
  const me=requireUser(r);
  const {role}=r.data;
  const email=String(r.data.email || '').trim().toLowerCase();
  if(!['admin','employee'].includes(role) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) fail('invalid-argument','Adresse ou rôle invalide.');
  const name=String(r.data.name || '').trim().slice(0,120);
  if(role==='admin' && !name) fail('invalid-argument','Indiquez le nom du magasin.');
  const invite=db.collection('invitations').doc(randomBytes(32).toString('hex'));
  const url=new URL(site.value());
  url.hash='invitation='+invite.id;
  await db.runTransaction(async tx=>{
    let shop;
    if(role==='admin'){
      const s=await tx.get(db.collection('superAdmins').doc(r.auth.uid));
      if(s.data()?.active!==true) fail('permission-denied','Super administrateur requis.');
      shop=db.collection('stores').doc();
      tx.create(shop,{name,createdAt:Date.now()});
    }else{
      const m=(await tx.get(me)).data();
      if(m?.role!=='admin') fail('permission-denied','Administrateur requis.');
      shop=db.collection('stores').doc(m.shop);
    }
    tx.create(invite,{shop:shop.id,name:role==='admin'?name:'',email,role,status:'pending',expires:Date.now()+7*86400000});
    tx.create(db.collection('mail').doc(invite.id),{to:[email],message:{subject:'Invitation Stock Phone',text:'Votre invitation au magasin est valable sept jours. Ouvrez ce lien avec cette adresse courriel : '+url.href}});
  });
  return {queued:true};
});
exports.acceptInvite=onCall(async r=>{
  const me=requireUser(r);
  const id=String(r.data.id||'');
  if(!/^[a-f0-9]{64}$/.test(id)) fail('invalid-argument','Lien invalide.');
  if(!r.auth.token.email_verified) fail('failed-precondition','Confirmez votre courriel et reconnectez-vous.');
  await db.runTransaction(async tx=>{
    const ref=db.collection('invitations').doc(id);
    const invitation=(await tx.get(ref)).data();
    const member=(await tx.get(me)).data();
    if(!invitation || invitation.email!==emailOf(r)) fail('permission-denied','Invitation invalide pour ce compte.');
    if(invitation.status==='accepted' && invitation.uid===r.auth.uid && member?.shop===invitation.shop) return;
    if(invitation.status!=='pending' || invitation.expires<Date.now()) fail('failed-precondition','Invitation expirée ou utilisée.');
    if(member) fail('already-exists','Compte déjà rattaché à un magasin.');
    tx.create(me,{shop:invitation.shop,role:invitation.role,email:invitation.email});
    tx.update(ref,{status:'accepted',uid:r.auth.uid});
  });
  return {accepted:true};
});
exports.staffDesk=onCall(async r=>{
  const me=requireUser(r);
  return db.runTransaction(async tx=>{
    const member=(await tx.get(me)).data();
    if(member?.role!=='employee') fail('permission-denied','Accès employé requis.');
    const meta=db.doc('stores/'+member.shop+'/shop/inventory');
    const version=(await tx.get(meta)).data() || {dataset:'initial',revision:0};
    const group=meta.collection('datasets').doc(version.dataset);
    const phones=group.collection('phones');
    if(r.data.action==='receipts'){
      const rows=await tx.get(phones.where('sellerUid','==',r.auth.uid));
      return {receipts:rows.docs.map(d=>d.data()).filter(p=>p.status==='sold').map(p=>({model:p.brand+' '+p.model,at:p.soldAt,amount:p.salePrice,currency:p.route==='CA_DZ'||p.route==='DZ_DZ'?'DZD':'CAD'}))};
    }
    const imei=String(r.data.imei||'').trim();
    if(!/^\d{15}$/.test(imei)) fail('invalid-argument','Saisissez les 15 chiffres de l’IMEI.');
    let result=await tx.get(phones.where('imei','==',imei).limit(1));
    if(result.empty) result=await tx.get(phones.where('imei2','==',imei).limit(1));
    const device=result.docs[0], p=device?.data();
    if(!p || !['stock','reserve'].includes(p.status)) fail('not-found','Appareil indisponible.');
    const currency=['CA_DZ','DZ_DZ'].includes(p.route)?'DZD':'CAD';
    if(r.data.action==='lookup') return {model:p.brand+' '+p.model,currency};
    const amount=r.data.amount;
    if(r.data.action!=='sell' || typeof amount!=='number' || !Number.isFinite(amount) || amount<=0 || amount>1e10 || Math.abs(amount*100-Math.round(amount*100))>0.001 || r.data.currency!==currency) fail('invalid-argument','Vérifiez le montant et la devise.');
    const at=new Date().toISOString();
    tx.update(device.ref,{status:'sold',salePrice:amount,sellerUid:r.auth.uid,soldAt:at,updatedAt:at});
    const event=group.collection('events').doc();
    tx.create(event,{id:event.id,phoneId:device.id,imei:p.imei,brand:p.brand,model:p.model,at,type:'vente',sellerUid:r.auth.uid,summary:'Vendu '+amount+' '+currency+' · '+member.email});
    tx.set(meta,{dataset:version.dataset,revision:version.revision+1});
    return {sold:true};
  });
});
