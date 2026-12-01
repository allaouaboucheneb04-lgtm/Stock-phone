const {onCall,HttpsError} = require('firebase-functions/v2/https');
const {defineString} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {randomBytes} = require('node:crypto');
initializeApp();
const db=getFirestore();
const site=defineString('SHOP_SITE_URL',{default:'https://allaouaboucheneb04-lgtm.github.io/Stock-phone/'});
const fail=(code,message)=>{throw new HttpsError(code,message);};
const emailOf=r=>String(r.auth.token.email || '').trim().toLowerCase();
function requireUser(r) {
  if(!r.auth) fail('unauthenticated','Connectez-vous.');
  return db.collection('members').doc(r.auth.uid);
}
// Le propriétaire peut ouvrir son propre inventaire depuis le portail super admin.
exports.createOwnStore=onCall(async r=>{
  const member=requireUser(r);
  const name=String(r.data.name || '').trim();
  if(!name || name.length>120) fail('invalid-argument','Indiquez un nom de magasin de 1 à 120 caractères.');
  const store=db.collection('stores').doc();
  return db.runTransaction(async tx=>{
    const owner=(await tx.get(db.collection('superAdmins').doc(r.auth.uid))).data();
    if(owner?.active!==true) fail('permission-denied','Super admin requis.');
    const current=(await tx.get(member)).data();
    if(current){
      if(current.role==='admin') return {shop:current.shop};
      fail('failed-precondition','Ce compte est déjà employé dans un magasin.');
    }
    const application=applications.doc(r.auth.uid);
    const pending=(await tx.get(application)).data();
    if(pending?.status==='pending') tx.update(application,{status:'withdrawn',decidedAt:Date.now()});
    tx.create(store,{name,pending:false,createdAt:Date.now(),activatedAt:Date.now()});
    tx.create(member,{shop:store.id,role:'admin',email:emailOf(r)});
    return {shop:store.id};
  });
});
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
      tx.create(shop,{name,pending:true,createdAt:Date.now()});
    }else{
      const m=(await tx.get(me)).data();
      if(m?.role!=='admin') fail('permission-denied','Administrateur requis.');
      shop=db.collection('stores').doc(m.shop);
    }
    tx.create(invite,{shop:shop.id,name:role==='admin'?name:'',email,role,status:'pending',expires:Date.now()+7*86400000});
    tx.create(db.collection('mail').doc(invite.id),{to:[email],message:{subject:'Invitation Stock Phone',text:'Votre invitation au magasin est valable sept jours. Ouvrez ce lien avec cette adresse courriel : '+url.href}});
  });
  return {queued:true,url:url.href};
});
const applications=db.collection('applications');
function verified(r){
  const member=requireUser(r);
  if(!r.auth.token.email_verified || !emailOf(r)) fail('failed-precondition','Confirmez votre adresse courriel avant de demander un accès.');
  return member;
}
async function submitApplication(r,inviteId){
  const member=verified(r);
  const application=applications.doc(r.auth.uid);
  const newStore=db.collection('stores').doc();
  return db.runTransaction(async tx=>{
    const existing=(await tx.get(application)).data();
    const current=(await tx.get(member)).data();
    let role=r.data.role, shop=String(r.data.shop || '').trim(), name=String(r.data.name || '').trim();
    let invitation;
    if(inviteId){
      if(!/^[a-f0-9]{64}$/.test(inviteId)) fail('invalid-argument','Lien invalide.');
      invitation=db.collection('invitations').doc(inviteId);
      const i=(await tx.get(invitation)).data();
      if(!i || i.email!==emailOf(r)) fail('permission-denied','Utilisez l’adresse courriel invitée.');
      if(i.uid===r.auth.uid && (i.status==='accepted' || i.status==='submitted')) return {status:current?'approved':existing?.status || 'pending'};
      if(i.status!=='pending' || i.expires<Date.now()) fail('failed-precondition','Invitation expirée ou annulée.');
      ({role,shop,name}=i);
    }
    if(current) fail('already-exists','Ce compte appartient déjà à un magasin.');
    if(existing?.status==='pending') fail('already-exists','Une demande est déjà en attente pour ce compte.');
    if(role!=='admin' && role!=='employee') fail('invalid-argument','Type d’inscription inconnu.');
    if(role==='employee'){
      if(!/^[a-zA-Z0-9]{20}$/.test(shop)) fail('invalid-argument','Vérifiez le code fourni par le magasin.');
      const target=(await tx.get(db.collection('stores').doc(shop))).data();
      if(!target || target.pending===true) fail('not-found','Magasin indisponible.');
      name=target.name;
    } else {
      if(!name || name.length>120) fail('invalid-argument','Indiquez un nom de magasin de 1 à 120 caractères.');
      if(!invitation) shop=newStore.id;
    }
    tx.set(application,{uid:r.auth.uid,email:emailOf(r),role,shop,name,status:'pending',inviteId:inviteId || null,createdAt:Date.now()});
    if(invitation) tx.update(invitation,{uid:r.auth.uid,status:'submitted'});
    return {status:'pending'};
  });
}
exports.acceptInvite=onCall(r=>submitApplication(r,String(r.data.id || 'invalid')));
exports.requestAccess=onCall(r=>submitApplication(r,null));
exports.myApplication=onCall(async r=>{
  requireUser(r);
  const a=(await applications.doc(r.auth.uid).get()).data();
  return {application:a?{status:a.status,name:a.name,role:a.role}:null};
});
exports.reviewApplications=onCall(async r=>{
  const me=requireUser(r);
  const isSuper=(await db.collection('superAdmins').doc(r.auth.uid).get()).data()?.active===true;
  const member=(await me.get()).data();
  const queries=[];
  if(isSuper) queries.push(applications.where('role','==','admin'));
  if(member?.role==='admin') queries.push(applications.where('shop','==',member.shop));
  if(!queries.length) fail('permission-denied','Approbateur requis.');
  const result=new Map();
  for(const query of queries){
    for(const row of (await query.get()).docs){
      const a=row.data();
      if(a.status==='pending' && (a.role==='admin'?isSuper:member?.role==='admin' && member.shop===a.shop)) result.set(row.id,a);
    }
  }
  return {applications:[...result.values()].sort((a,b)=>a.createdAt-b.createdAt)};
});
exports.decideAccess=onCall(async r=>{
  const reviewer=requireUser(r);
  const id=String(r.data.uid || ''), accept=r.data.approve;
  if(!id || id.includes('/') || id.length>128 || typeof accept!=='boolean') fail('invalid-argument','Demande invalide.');
  if(r.auth.uid===id) fail('permission-denied','Un autre responsable doit approuver cette demande.');
  const ref=applications.doc(id), member=db.collection('members').doc(id);
  return db.runTransaction(async tx=>{
    const a=(await tx.get(ref)).data();
    if(!a) fail('not-found','Demande introuvable.');
    if(a.role==='admin'){
      if((await tx.get(db.collection('superAdmins').doc(r.auth.uid))).data()?.active!==true) fail('permission-denied','Super admin requis.');
    }else{
      const m=(await tx.get(reviewer)).data();
      if(m?.role!=='admin' || m.shop!==a.shop) fail('permission-denied','Admin de ce magasin requis.');
    }
    if(a.status!=='pending') fail('failed-precondition','Cette demande a déjà été traitée.');
    if(accept){
      if((await tx.get(member)).exists) fail('already-exists','Compte déjà actif.');
      if(a.role==='admin') tx.set(db.collection('stores').doc(a.shop),{name:a.name,pending:false,activatedAt:Date.now()},{merge:true});
      tx.create(member,{role:a.role,shop:a.shop,email:a.email});
    }
    if(a.inviteId)tx.update(db.collection('invitations').doc(a.inviteId),{status:accept?'accepted':'rejected'});
    tx.update(ref,{status:accept?'approved':'rejected',decidedBy:r.auth.uid,decidedAt:Date.now()});
    return {approved:accept};
  });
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
