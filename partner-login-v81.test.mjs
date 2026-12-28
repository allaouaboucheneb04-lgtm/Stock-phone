import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {isQuotaError} from './sync.mjs?v=83';
import {readFileSync} from 'node:fs';
import {normalizePartnerCode,partnerInvitationUrl} from './accounts.mjs?v=80';
const portal=readFileSync(new URL('./portal.mjs',import.meta.url),'utf8');
const store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
const shop='A'.repeat(20),partnerId='B'.repeat(20);
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.disabled=false;this.textContent='';}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(k,v){this.attributes[k]=v;}
 querySelector(selector){return this.walk().find(n=>selector==='[role=status]'?n.attributes.role==='status':selector==='button[type=submit]'?n.tagName==='button'&&n.type==='submit':n.tagName===selector);}
 walk(){return this.children.flatMap(n=>[n,...n.walk()]);}
}
function fixture({verified=false,provider='password',error=null,loginVerified=true,acceptError=null,checkVerified=false,alreadyVerified=false}={}){
 const access={email:'partner@gmail.com',uid:'partner',googleVerified:verified&&provider==='google.com',partnerVerified:verified,signInProvider:provider};
 const parent=new Element('div'),calls=[];
 const location={href:'https://example.test/app/',reload(){calls.push('reload');}};
 const ctx=vm.createContext({isQuotaError,access,location,language:'fr',document:{createElement:tag=>new Element(tag)},normalizePartnerCode,partnerInvitationUrl,
  loginGoogle:async()=>{calls.push('google');if(error)throw Object.assign(Error('popup error'),{code:error});access.googleVerified=loginVerified;access.partnerVerified=loginVerified;},
  sendPartnerVerification:async()=>{calls.push('send-email');return {alreadyVerified};},refreshPartnerIdentity:async()=>{calls.push('check-email');access.partnerVerified=checkVerified;return checkVerified;},
  acceptPartnerInvitation:async code=>{calls.push(['accept',code]);if(acceptError)throw Error(acceptError);return {shop,partnerId};}});
 vm.runInContext(portal.slice(portal.indexOf('const bilingual='),portal.indexOf('function shareLink'))+'\nthis.mount=partnerInviteSettings;',ctx);
 ctx.mount(parent,{expanded:true});
 const card=parent.children[0],form=card.querySelector('form');
 return {access,calls,location,card,form,code:form.querySelector('input'),submit:form.querySelector('button[type=submit]'),google:card.walk().find(n=>n.dataset.action==='partner-google-login'),send:card.walk().find(n=>n.dataset.action==='partner-send-verification'),check:card.walk().find(n=>n.dataset.action==='partner-check-verification'),status:()=>card.querySelector('[role=status]')?.textContent};
}
test('password account sees the code, has a direct Google action, cannot submit before verifying',async()=>{
 const h=fixture();
 assert.equal(h.card.open,true);
 assert.equal(h.code.placeholder,'XXXX-XXXX-XXXX');
 assert.equal(h.code.disabled,true);assert.equal(h.submit.disabled,true);
 assert.equal(h.google.textContent,'Autre option : continuer avec Google');
 await h.form.onsubmit({preventDefault(){}});
 assert.deepEqual(h.calls,[]);
 await h.google.onclick();
 assert.deepEqual(h.calls,['google','reload']); // never accepts automatically
});
test('cancelled and unverified Google sign-ins keep the account blocked with a visible error',async()=>{
 const h=fixture({error:'auth/popup-closed-by-user'});
 await h.google.onclick();
 assert.match(h.status(),/annulée/);assert.equal(h.google.disabled,false);assert.equal(h.code.disabled,true);
 assert.deepEqual(h.calls,['google']);
 const unverified=fixture({loginVerified:false});
 await unverified.google.onclick();assert.match(unverified.status(),/n’a pas été confirmée/);assert.deepEqual(unverified.calls,['google']);
});
test('verified Google account can enter a code and redirect only after server acceptance',async()=>{
 const h=fixture({verified:true,provider:'google.com'});
 assert.equal(h.google,undefined);assert.equal(h.code.disabled,false);assert.equal(h.submit.disabled,false);
 h.code.value='abcd-efgh-jklm';await h.form.onsubmit({preventDefault(){}});
 assert.deepEqual(h.calls,[['accept','ABCDEFGHJKLM']]);
 assert.equal(new URL(h.location.href).searchParams.get('partenaire'),shop+'_'+partnerId);
 const wrong=fixture({verified:true,provider:'google.com',acceptError:'partner-code-invalid'});
 wrong.code.value='abcd-efgh-jklm';await wrong.form.onsubmit({preventDefault(){}});
 assert.match(wrong.status(),/Code invalide/);assert.equal(wrong.submit.disabled,false);assert.equal(wrong.location.href,'https://example.test/app/');
});
test('authorization refreshes stale Google claims but never treats a Gmail password login as Google',async()=>{
 const source=store.slice(store.indexOf('async function authorize('),store.indexOf('export async function resumeSession')).replace(/export async function/g,'async function');
 async function run(tokenList,forceToken=false){
  const calls=[],user={uid:'guest',email:'partner@gmail.com'};
  const ctx=vm.createContext({auth:{currentUser:user},authSdk:{getIdTokenResult:async(u,force)=>{assert.equal(u,user);calls.push(force);return tokenList.shift();}},sdk:{doc:()=>{},getDocFromServer:async()=>({data:()=>undefined})},db:{},t:s=>s,invitation:null,access:null,version:undefined,revisionCache:{clear(){}}});
  vm.runInContext(source+'\nthis.run=authorize;',ctx);
  await ctx.run(async()=>{},{forceToken});
  return {calls,access:ctx.access};
 }
 const google=verified=>({signInProvider:'google.com',claims:{email_verified:verified}});
 const stale=await run([google(false),google(true)]);
 assert.deepEqual(stale.calls,[false,true]);assert.equal(stale.access.googleVerified,true);
 const password=await run([{signInProvider:'password',claims:{email_verified:true}}]);
 assert.deepEqual(password.calls,[false]);assert.equal(password.access.googleVerified,false);assert.equal(password.access.partnerVerified,true);
 const fresh=await run([google(true)],true);assert.deepEqual(fresh.calls,[true]);assert.equal(fresh.access.googleVerified,true);
 const blocked=await run([google(false),google(false)]);assert.equal(blocked.access.googleVerified,false);assert.equal(blocked.access.partnerVerified,false);
 const unverifiedPassword=await run([{signInProvider:'password',claims:{email_verified:false}},{signInProvider:'password',claims:{email_verified:false}}]);assert.equal(unverifiedPassword.access.partnerVerified,false);
 const unsupported=await run([{signInProvider:'anonymous',claims:{email_verified:true}}]);assert.equal(unsupported.access.partnerVerified,false);
});

test('iPhone password account can verify its email without a Google popup',async()=>{
 const h=fixture({checkVerified:true});
 assert.ok(h.send&&h.check);assert.equal(h.code.disabled,true);
 await h.send.onclick();assert.match(h.status(),/Courriel envoyé/);
 await h.check.onclick();assert.deepEqual(h.calls,['send-email','check-email','reload']);
 const blocked=fixture();await blocked.check.onclick();assert.match(blocked.status(),/pas encore confirmée/);assert.equal(blocked.code.disabled,true);
 const existing=fixture({alreadyVerified:true});await existing.send.onclick();assert.deepEqual(existing.calls,['send-email','reload']);
});
test('already verified password account can accept code without Google',async()=>{
 const h=fixture({verified:true,provider:'password'});assert.equal(h.google,undefined);assert.equal(h.code.disabled,false);
 h.code.value='abcd-efgh-jklm';await h.form.onsubmit({preventDefault(){}});assert.deepEqual(h.calls,[['accept','ABCDEFGHJKLM']]);
 assert.equal(new URL(h.location.href).searchParams.get('partenaire'),shop+'_'+partnerId);
});
test('verification is sent only to the current account and refreshes verified claims from Firebase',async()=>{
 const source=store.slice(store.indexOf('function setPartnerIdentity('),store.indexOf('export async function resumeSession')).replace(/export async function/g,'async function');
 const user={uid:'guest',email:'invited@example.com'},calls=[],access={uid:'guest',signInProvider:'password'};
 let verified=false;
 const ctx=vm.createContext({auth:{currentUser:user},access,language:'fr',authSdk:{reload:async u=>{assert.equal(u,user);calls.push('reload-user');},getIdTokenResult:async(u,force)=>{assert.equal(u,user);assert.equal(force,true);return {signInProvider:'password',claims:{email_verified:verified}};},sendEmailVerification:async u=>{assert.equal(u,user);calls.push('send');}}});
 vm.runInContext(source+'\nthis.api={refreshPartnerIdentity,sendPartnerVerification};',ctx);
 const sent=await ctx.api.sendPartnerVerification();assert.equal(sent.alreadyVerified,false);assert.deepEqual(calls,['reload-user','send']);
 verified=true;assert.equal(await ctx.api.refreshPartnerIdentity(),true);assert.equal(access.partnerVerified,true);assert.equal(access.googleVerified,false);
 assert.equal((await ctx.api.sendPartnerVerification()).alreadyVerified,true);assert.equal(calls.filter(c=>c==='send').length,1);
 ctx.auth.currentUser={uid:'other',email:'other@example.com'};await assert.rejects(ctx.api.sendPartnerVerification(),/partner-access/);
});

test('quota error is clearly indicated and keeps the code for retry',async()=>{
 const h=fixture({verified:true,provider:'password',acceptError:'partner-quota'});
 h.code.value='abcd-efgh-jklm';await h.form.onsubmit({preventDefault(){}});
 assert.match(h.status(),/Limite de lectures Firebase atteinte/);
 assert.equal(h.card.querySelector('[role=status]').dataset.kind,'error');
 assert.equal(h.code.value,'abcd-efgh-jklm');assert.equal(h.submit.disabled,false);
 assert.equal(h.location.href,'https://example.test/app/');
});

