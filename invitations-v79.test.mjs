import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {isDocumentId,validCountry,normalizeEmail,memberInvitationUrl,partnerInvitationUrl,partnerTarget,invitationState,invitationMatchesApplication,invitationRecipient} from './accounts.mjs?v=80';
const shop='S'.repeat(20),other='T'.repeat(20),pid='P'.repeat(20),adminUid='admin',guestUid='guest',guestEmail='guest@example.com';
const source=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
function fixture(){
 const docs=new Map([['members/admin',{email:'admin@example.com',role:'admin',shop,workCountry:'CA'}],['stores/'+shop,{name:'Abdellah magasin'}],['stores/'+other,{name:'Autre magasin'}]]);
 const access={uid:adminUid,email:'admin@example.com',role:'admin',shop,name:'Abdellah magasin'},auth={currentUser:{uid:adminUid,email:'admin@example.com',emailVerified:true}};
 let sequence=0;
 const ref=(c,id)=>c+'/'+id,autoId=()=>('I'+String(++sequence).padStart(19,'0'));
 const snapshot=path=>({data:()=>docs.get(path),exists:()=>docs.has(path)});
 const sdk={setDoc:async(path,data)=>docs.set(path,{...data}),runTransaction:async(db,fn)=>{
   const writes=[];let written=false;
   await fn({get:async p=>{assert.equal(written,false,'all Firestore reads precede writes');return snapshot(p);},set:(p,d)=>{written=true;writes.push([p,d]);},update:(p,d)=>{written=true;assert.ok(docs.has(p));writes.push([p,{...docs.get(p),...d}]);}});
   for(const [path,data] of writes)docs.set(path,{...data});
 }};
 const invitations=async()=>[...docs.entries()].filter(([p,v])=>p.startsWith('invitations/')&&(access.superAdmin||v.shop===access.shop)).map(([k,v])=>({...v,id:k.split('/')[1]}));
 const roster=async()=>[...docs.entries()].filter(([p,v])=>p.startsWith('members/')&&v.shop===access.shop).map(([k,v])=>({...v,uid:k.split('/')[1]}));
 const context=vm.createContext({access,auth,sdk,db:{},ref,autoId,rows:()=>[],value:async p=>docs.get(p),roster,invitations,t:s=>s,location:{href:'https://example.test/app/?magasin=x#page=team'},isDocumentId,validCountry,normalizeEmail,memberInvitationUrl,invitationState,invitationMatchesApplication,invitationRecipient});
 vm.runInContext(source.slice(source.indexOf('export async function callShop'),source.indexOf('function catalog(')).replace('export async function','async function')+'\n'+source.slice(source.indexOf('export async function cancelInvitation('),source.indexOf('export async function listStores(')).replace('export async function','async function')+'\nthis.api={callShop,cancelInvitation};',context);
 const asGuest=()=>{auth.currentUser={uid:guestUid,email:guestEmail,emailVerified:true};};
 const asAdmin=()=>{auth.currentUser={uid:adminUid,email:access.email,emailVerified:true};};
 const invite=async(extra={})=>{asAdmin();const result=await context.api.callShop('inviteMember',{role:'employee',email:guestEmail,workCountry:'DZ',...extra});return new URLSearchParams(new URL(result.url).hash.slice(1)).get('invitation');};
 return {docs,access,auth,asGuest,asAdmin,invite,...context.api};
}
test('links target exact records without carrying an email or giving an authorization',()=>{
 const base='https://example.test/app/?magasin=secret#page=home';
 const url=partnerInvitationUrl(shop,pid,base);
 assert.equal(partnerTarget(new URL(url).search),shop+'_'+pid);
 assert.equal(new URL(url).hash,'');assert.equal(new URL(url).searchParams.has('magasin'),false);
 assert.equal(partnerTarget('?partenaire=corrupted'),'invalid');
 assert.equal(new URL(memberInvitationUrl(pid,base)).hash,'#invitation='+pid);
 assert.equal(new URL(memberInvitationUrl(pid,base)).search,'');
 assert.equal(invitationState({status:'pending',expires:5},10),'expired');
 assert.equal(invitationRecipient({status:'pending',email:guestEmail,expires:9},'wrong@example.com','wrong',1),'wrong-account');
});
test('employee invitation stores actual shop, reuses pending link and verifies the country',async()=>{
 const h=fixture();
 const id=await h.invite({email:'  GUEST@EXAMPLE.COM  '});
 const i=h.docs.get('invitations/'+id);
 assert.equal(i.shop,shop);assert.equal(i.name,'Abdellah magasin');assert.equal(i.email,guestEmail);assert.equal(i.status,'pending');
 assert.equal(await h.invite(),id);
 await assert.rejects(h.invite({workCountry:'CA'}),/Annule l’invitation précédente/);
 await assert.rejects(h.invite({email:'not an email'}),/courriel/);
 await assert.rejects(h.invite({email:'admin@example.com'}),/toi-même/);
});
test('wrong account, expired invitation and other-store member cannot submit; correct account can',async()=>{
 const h=fixture(),id=await h.invite();
 await assert.rejects(h.callShop('acceptInvite',{id}),/compte courriel invité/);
 h.asGuest();
 h.docs.set('members/'+guestUid,{role:'employee',shop:other});
 await assert.rejects(h.callShop('acceptInvite',{id}),/autre magasin/);
 h.docs.delete('members/'+guestUid);
 const i=h.docs.get('invitations/'+id);h.docs.set('invitations/'+id,{...i,expires:1});
 await assert.rejects(h.callShop('acceptInvite',{id}),/expirée/);
 h.docs.set('invitations/'+id,i);
 await h.callShop('acceptInvite',{id});await h.callShop('acceptInvite',{id});
 assert.equal(h.docs.get('invitations/'+id).status,'submitted');assert.equal(h.docs.get('applications/'+guestUid).inviteId,id);
 assert.equal(h.docs.has('members/'+guestUid),false);
 h.asAdmin();await h.callShop('decideAccess',{uid:guestUid,approve:true,workCountry:'DZ'});
 assert.equal(h.docs.get('members/'+guestUid).shop,shop);assert.equal(h.docs.get('invitations/'+id).status,'accepted');
});
test('cancel submitted invitation atomically rejects application and prevents approval; new valid invite can retry',async()=>{
 const h=fixture(),id=await h.invite();h.asGuest();await h.callShop('acceptInvite',{id});h.asAdmin();
 await h.cancelInvitation(id);
 assert.equal(h.docs.get('invitations/'+id).status,'cancelled');assert.equal(h.docs.get('applications/'+guestUid).status,'rejected');
 await assert.rejects(h.callShop('decideAccess',{uid:guestUid,approve:true,workCountry:'DZ'}),/traitée/);
 const second=await h.invite();assert.notEqual(second,id);
 h.asGuest();await h.callShop('acceptInvite',{id:second});
 h.asAdmin();await h.callShop('decideAccess',{uid:guestUid,approve:true,workCountry:'DZ'});
 assert.equal(h.docs.get('members/'+guestUid).shop,shop);
});
test('approval refuses cancelled and mismatched legacy invitations, never creates membership',async()=>{
 const h=fixture(),id=await h.invite();h.asGuest();await h.callShop('acceptInvite',{id});h.asAdmin();
 const i=h.docs.get('invitations/'+id);h.docs.set('invitations/'+id,{...i,status:'cancelled'});
 await assert.rejects(h.callShop('decideAccess',{uid:guestUid,approve:true,workCountry:'DZ'}),/annulée/);
 assert.equal(h.docs.has('members/'+guestUid),false);
 await h.callShop('decideAccess',{uid:guestUid,approve:false,workCountry:'DZ'});
 assert.equal(h.docs.get('applications/'+guestUid).status,'rejected');
 assert.equal(h.docs.get('invitations/'+id).status,'cancelled');
});
test('restricted admin cannot invite and only super admin can invite a new shop',async()=>{
 const h=fixture();
 await assert.rejects(h.invite({role:'admin',scope:'new',name:'Nouveau'}),/refusé/);
 h.access.permissions=['cash'];await assert.rejects(h.invite(),/refusé/);
 delete h.access.permissions;h.access.superAdmin=true;
 const id=await h.invite({role:'admin',scope:'new',name:'Nouveau'});
 assert.notEqual(h.docs.get('invitations/'+id).shop,shop);
 assert.equal(h.docs.get('invitations/'+id).name,'Nouveau');
});
test('client and rules independently bind invitations; partner portal remains read-only',()=>{
 const read=n=>readFileSync(new URL('./'+n,import.meta.url),'utf8');
 const rules=read('firestore.rules'),portal=read('portal.mjs'),app=read('app.mjs'),ui=read('partnerships-ui.mjs');
 assert.match(rules,/sameInvitation\(i,a\)/);assert.match(rules,/after.uid==uid\(\) && after.status=='submitted'/);
 assert.match(rules,/inviteDecision\(resource.data\)/);assert.match(rules,/linkedDecision\(\)/);
 assert.match(rules,/submitsApplication\(\)/);assert.match(rules,/verifiedPartnerEmail\(email\)/);
 assert.match(portal,/listStores\(\)/);assert.match(portal,/partnerInvitationUrl\(access.shop,p.id/);
 assert.match(portal,/if\(target\)\{[\s\S]*mountPartnerAccount/);
 assert.match(app,/dismissInvitation\(\)/);assert.match(source,/prompt:'select_account'/);
 assert.doesNotMatch(ui.slice(ui.indexOf('export function mountPartnerAccount')),/act\('(?:entry|assign|reverse|link)'/);
});
