import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createRevisionRefresh,isQuotaError} from './sync.mjs?v=84';
const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('./sw.js',import.meta.url),'utf8');
function harness(){
 let now={dataset:'initial',revision:1},latest=now,allowed=true,error=null,stale=false,count=0,seq=0;
 const timers=new Map(),errors=[];
 const c=createRevisionRefresh({current:()=>now,allowed:()=>allowed,refresh:async()=>{count++;if(error)throw error;if(!stale)now=latest;},onError:e=>errors.push(e),scheduleTimer:fn=>{timers.set(++seq,fn);return seq;},cancelTimer:id=>timers.delete(id)});
 return {c,timers,errors,count:()=>count,notify:(revision,dataset='initial')=>{latest={dataset,revision};c.notify(latest);},allow:b=>{allowed=b;c.schedule();},error:e=>{error=e;},stale:b=>{stale=b;},
  async flush(){const jobs=[...timers.values()];timers.clear();for(const f of jobs)f();await new Promise(resolve=>setImmediate(resolve));}};
}
test('unchanged inventory triggers no full reads; bursts of real changes coalesce',async()=>{
 const h=harness();for(let i=0;i<100;i++)h.notify(1);
 await h.flush();assert.equal(h.count(),0);assert.equal(h.timers.size,0);
 h.notify(2);h.notify(3);h.notify(3);h.notify(4);assert.equal(h.timers.size,1);
 await h.flush();assert.equal(h.count(),1);assert.equal(h.timers.size,0);
 h.notify(4);await h.flush();assert.equal(h.count(),1);
 h.notify(1,'restored');await h.flush();assert.equal(h.count(),2);
});
test('hidden tab or open edit dialog defers refresh; latest revision is loaded once after returning',async()=>{
 const h=harness();h.allow(false);h.notify(2);h.notify(3);await h.flush();assert.equal(h.count(),0);
 h.allow(true);await h.flush();assert.equal(h.count(),1);h.notify(4);h.allow(false);await h.flush();assert.equal(h.count(),1);
 h.allow(true);await h.flush();assert.equal(h.count(),2);
});
test('quota pauses automatic reads until manually resumed; stale and network failures avoid retry loops',async()=>{
 const h=harness();h.error(Object.assign(Error('Quota exceeded.'),{code:'resource-exhausted'}));
 h.notify(2);await h.flush();assert.equal(h.count(),1);assert.equal(h.errors.length,1);
 h.notify(3);h.allow(true);await h.flush();assert.equal(h.count(),1);
 h.error(null);h.c.resume();await h.flush();assert.equal(h.count(),2);
 h.stale(true);h.notify(4);await h.flush();await h.flush();assert.equal(h.count(),3);
 h.notify(4);await h.flush();assert.equal(h.count(),3);
 h.stale(false);h.c.resume();await h.flush();assert.equal(h.count(),4);
 h.error(Error('network'));h.notify(5);await h.flush();h.notify(5);await h.flush();assert.equal(h.count(),5);
 h.error(null);h.notify(6);await h.flush();assert.equal(h.count(),6);
});
test('watch uses a single scoped metadata document, ignores cached and pending snapshots',()=>{
 const calls=[],access={uid:'admin',shop:'s',role:'admin'};let onNext,onError;
 const ctx=vm.createContext({access,meta:()=>'/stores/s/shop/inventory',getVersion:s=>s.data(),sdk:{onSnapshot:(ref,options,next,error)=>{calls.push(ref,options.includeMetadataChanges);onNext=next;onError=error;return ()=>calls.push('unsubscribe');}}});
 const source=store.slice(store.indexOf('export function watchInventoryRevision'),store.indexOf('async function change(expected')).replace('export function','function');
 vm.runInContext(source+'\nthis.watch=watchInventoryRevision;',ctx);
 const seen=[],errors=[],stop=ctx.watch(v=>seen.push(v.revision),e=>errors.push(e));
 const snapshot=(fromCache,hasPendingWrites,revision)=>({metadata:{fromCache,hasPendingWrites},data:()=>({dataset:'initial',revision})});
 onNext(snapshot(true,false,1));onNext(snapshot(false,true,2));onNext(snapshot(false,false,3));assert.deepEqual(seen,[3]);
 onError(Error('quota'));assert.equal(errors.length,1);access.shop='other';onNext(snapshot(false,false,4));assert.deepEqual(seen,[3]);stop();assert.deepEqual(calls,['/stores/s/shop/inventory',true,'unsubscribe']);
});
test('no inventory polling remains, revision source and manual sync are connected',()=>{
 assert.doesNotMatch(app,/setInterval\(refreshOverview/);
 assert.match(app,/watchInventoryRevision\(v=>\{controller.notify\(v\)/);
 assert.match(app,/inventoryVersion=result.inventoryVersion/);
 assert.match(app,/manual.onclick=async/);
 assert.match(html,/id="inventory-sync-retry"/);
 assert.match(sw,/sync.mjs\?v=84/);
 assert.ok(isQuotaError({code:'resource-exhausted'}));assert.ok(isQuotaError(Error('Quota exceeded.')));assert.ok(!isQuotaError(Error('permission-denied')));
});

