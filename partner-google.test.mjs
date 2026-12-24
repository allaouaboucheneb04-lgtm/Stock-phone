import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {normalizePartnerEmail,partnerLinkId,partnerViewerIds,partnerData,validatePartner,validateEntry,assignmentPlan} from './partnerships.mjs';
const store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
const ui=readFileSync(new URL('./partnerships-ui.mjs',import.meta.url),'utf8');
const portal=readFileSync(new URL('./portal.mjs',import.meta.url),'utf8');
const rules=readFileSync(new URL('./firestore.rules',import.meta.url),'utf8');
const shop='a'.repeat(20),shop2='b'.repeat(20),p1='c'.repeat(20),p2='d'.repeat(20),p3='e'.repeat(20);
const email='x@gmail.com',email2='y@gmail.com';
const config=(id,addr='')=>({id,type:'partner',name:id,storeName:'Store',partnerShare:50,initialRate:173,transferMode:'manual',partnerEmail:addr});
test('normalize verified accounts without merging distinct addresses or allowing paths',()=>{
 assert.equal(normalizePartnerEmail(' X+Stock@Gmail.com '),'x+stock@gmail.com');
 assert.notEqual(normalizePartnerEmail('x+stock@gmail.com'),normalizePartnerEmail('x@gmail.com'));
 for(const bad of ['','a@b','a/b@x.com','a@b.com/path',null])assert.throws(()=>normalizePartnerEmail(bad));
 assert.notEqual(partnerLinkId(shop,p1),partnerLinkId(shop2,p1));
 assert.notEqual(partnerLinkId(shop,p1),partnerLinkId(shop,p2));
 assert.throws(()=>partnerLinkId(shop,'invalid'));
 assert.deepEqual(partnerViewerIds([p1,p2],p1,false),[p2]);
});
function harness(){
 const docs=new Map(),writes=[],queries=[],reads=[];
 const full=(...parts)=>parts.join('/');
 const finance=id=>full('stores',shop,'partnershipFinance',id);
 const viewer=(s,e)=>full('stores',s,'partnerViewers',e);
 const link=(e,s,p)=>full('partnerAccounts',e,'links',partnerLinkId(s,p));
 const inventory=s=>full('stores',s,'shop','inventory');
 const access={uid:'admin',email:'admin@gmail.com',shop,role:'admin',googleVerified:true};
 const snap=path=>({data:()=>docs.get(path),exists:()=>docs.has(path)});
 const add=(path,data)=>docs.set(path,data);
 const sdk={
  doc:(...parts)=>full(...(parts[0]==='db'?parts.slice(1):parts)),
  collection:(...parts)=>full(...(parts[0]==='db'?parts.slice(1):parts)),
  where:(key,op,val)=>({key,op,val}),
  getDocFromServer:async path=>{reads.push(path);return snap(path);}
 };
 async function rows(path,...constraints){
  queries.push({path,constraints});
  return [...docs].filter(([key,v])=>key.startsWith(path+'/')&&key.slice(path.length+1).indexOf('/')===-1&&constraints.every(c=>v[c.key]===c.val)).map(([key,v])=>({...v,id:key.split('/').at(-1)}));
 }
 async function change(expected,dataset,apply){
  const draft=new Map(docs);let writing=false;
  const tx={get:async path=>{assert.equal(writing,false,'all transaction reads before writes');return snap(path);},
    set:(path,data)=>{writing=true;writes.push(['set',path]);draft.set(path,data);},
    update:(path,data)=>{writing=true;writes.push(['update',path]);draft.set(path,{...draft.get(path),...data});},
    delete:path=>{writing=true;writes.push(['delete',path]);draft.delete(path);}};
  await apply(tx);
  docs.clear();for(const [key,value] of draft)docs.set(key,value);
 }
 const source=store.slice(store.indexOf('const partnerCollection=')).replace(/export async function/g,'async function');
 const context=vm.createContext({access,db:'db',sdk,rows,change,partnerData,normalizePartnerEmail,partnerLinkId,partnerViewerIds,validatePartner,validateEntry,assignmentPlan,
  listData:async()=>({phones:[]}),version:{dataset:'initial',revision:0},meta:()=>inventory(shop),getVersion:s=>s.exists()?s.data():{dataset:'initial',revision:0},same:(a,b)=>a.revision===b.revision&&a.dataset===b.dataset,
  value:async path=>(await sdk.getDocFromServer(path)).data(),conflict:()=>Error('conflict')});
 vm.runInContext(source+'\nthis.api={savePartnership,listPartnerLinks,loadPartnerAccount};',context);
 add(finance(p1),config(p1));add(finance(p2),config(p2));add(finance(p3),config(p3));
 return {docs,writes,queries,reads,access,add,finance,viewer,link,inventory,api:context.api};
}
test('linking two partnerships to the same Google account and revoking one is atomic',async()=>{
 const h=harness();
 const save=(p,addr,before='')=>h.api.savePartnership('link',{partnerId:p,email:addr,before});
 await save(p1,email);await save(p2,email);
 assert.deepEqual(h.docs.get(h.viewer(shop,email)).partnerIds,[p1,p2]);
 assert.equal(h.docs.get(h.link(email,shop,p1)).partnerId,p1);
 await save(p1,email2,email);
 assert.equal(h.docs.has(h.link(email,shop,p1)),false);
 assert.deepEqual(h.docs.get(h.viewer(shop,email)).partnerIds,[p2]);
 assert.equal(h.docs.get(h.finance(p1)).partnerEmail,email2);
 await assert.rejects(()=>save(p1,'',email),/conflict/);
 await save(p1,'',email2);
 assert.equal(h.docs.has(h.viewer(shop,email2)),false);
 assert.equal(h.docs.get(h.finance(p1)).partnerEmail,'');
 assert.equal(h.docs.get(h.finance(p2)).partnerEmail,email);
 assert.ok(h.docs.has(h.finance(p1)),'revocation preserves financial config');
});
test('invitee discovers two shops, reads only explicitly assigned phones and own financial rows',async()=>{
 const h=harness();
 h.access.email=email;h.access.uid='partner';delete h.access.role;
 h.add(h.link(email,shop,p1),{shop,partnerId:p1});
 h.add(h.link(email,shop2,p2),{shop:shop2,partnerId:p2});
 h.add(h.link(email2,shop,p3),{shop,partnerId:p3});
 h.add(h.finance(p1),config(p1,email));
 h.add(h.finance('ownEntry'),{type:'entry',partnerId:p1,kind:'capital'});
 h.add(h.finance('otherEntry'),{type:'entry',partnerId:p3,kind:'capital'});
 h.add(h.finance('assignment-own'),{type:'assignment',partnerId:p1,phoneId:'own'});
 h.add(h.finance('assignment-other'),{type:'assignment',partnerId:p3,phoneId:'other'});
 h.add(h.finance('audit'),{type:'assignmentAudit',partnerId:p1});
 h.add(h.inventory(shop),{dataset:'active',revision:1});
 h.add(h.inventory(shop)+'/datasets/active/phones/own',{id:'own',model:'iPhone',status:'stock'});
 h.add(h.inventory(shop)+'/datasets/active/phones/other',{id:'other',model:'Private'});
 h.add(h.inventory(shop)+'/datasets/active/sales/own',{amount:220,at:'2026-12-23'});
 const links=await h.api.listPartnerLinks();
 assert.equal(links.length,2);
 const result=await h.api.loadPartnerAccount(links.find(l=>l.shop===shop));
 assert.equal(result.phones.length,1);
 assert.equal(result.phones[0].id,'own');assert.equal(result.phones[0].salePrice,220);assert.equal(result.phones[0].status,'sold');
 assert.equal(result.records.length,3);
 assert.ok(!h.reads.some(path=>path.endsWith('/other')));
 assert.ok(h.queries.filter(q=>q.path.endsWith('partnershipFinance')).every(q=>q.constraints.some(c=>c.key==='partnerId'&&c.val===p1)&&q.constraints.some(c=>c.key==='type')));
 h.docs.delete(h.link(email,shop,p1));
 await assert.rejects(()=>h.api.loadPartnerAccount(links.find(l=>l.shop===shop)),/partner-access/);
 h.access.googleVerified=false;
 assert.equal((await h.api.listPartnerLinks()).length,0);
});
test('rules and UI implement server-enforced Google-only and read-only behavior (static)',()=>{
 assert.match(rules,/email_verified==true/);assert.match(rules,/sign_in_provider=='google.com'/);
 assert.match(rules,/allow read: if resource\.data\.type in \['entry','reversal','assignment'\] && linkedPartner\(shop,resource\.data\.partnerId\)/);
 assert.match(rules,/allow get: if signed\(\) && kind in \['phones','sales'\] && adminActive\(\) && partnerPhoneReader\(shop,id\)/);
 assert.doesNotMatch(rules,/allow (?:read|list): if .*partnerPhoneReader/);
 assert.match(rules,/allow update: if manager\(shop\) && linkChange\(\)/);
 assert.match(rules,/!existsAfter\(oldLink\)/);
 assert.match(store,/token\.signInProvider==='google.com'&&token\.claims\.email_verified===true/);
 assert.match(portal,/mountPartnerAccount\(panel/);
 assert.match(ui,/mailto:/);
 assert.doesNotMatch(ui.slice(ui.indexOf('export function mountPartnerAccount')),/act\('(?:entry|assign|reverse|link)'/);
});
