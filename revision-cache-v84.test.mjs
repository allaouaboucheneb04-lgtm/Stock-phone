import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {accessScope,ownsAdminScope,createRevisionCache,trackWrites} from './revision-cache.mjs?v=84';
const store=readFileSync(new URL('./store.mjs',import.meta.url),'utf8');
const shop='shop-a',uid='admin',owner={uid,shop,role:'admin',workCountry:'CA'};
const metaPath='stores/'+shop+'/shop/inventory',ledger='stores/'+shop+'/customerLedger',partners='stores/'+shop+'/partnershipFinance';
const inventory=(kind,id,dataset='initial')=>metaPath+'/datasets/'+dataset+'/'+kind+'/'+id;
const copy=x=>x===undefined?undefined:structuredClone(x);
function harness({size=500,maxDeltaDocuments=80}={}){
  const docs=new Map(),calls={full:[],single:[],writes:[]};
  let failNextCommit=false,failPath=null,afterQuery=null,retryCommit=false;
  const pathOf=(...args)=>args.map(a=>typeof a==='string'?a:a.path||'').filter(Boolean).join('/');
  const reference=(...args)=>({path:pathOf(...args)});
  const member={shop,role:'admin',workCountry:'CA'};
  docs.set('members/'+uid,member);docs.set(metaPath,{dataset:'initial',revision:1});
  for(let i=0;i<size;i++){
    docs.set(inventory('phones','p'+i),{imei:'i'+i,status:'stock',brand:'Apple',model:'iPhone',nested:{actual:10}});
    docs.set(inventory('events','e'+i),{id:'e'+i,type:'achat',phoneId:'p'+i});
    if(i<Math.floor(size/5))docs.set(inventory('sales','p'+i),{amount:50,at:'2026-12-28',currency:'CAD',sellerUid:'employee'});
    docs.set(partners+'/assignment-p'+i,{type:'assignment',phoneId:'p'+i,partnerId:'p'});
  }
  docs.set(partners+'/p',{type:'partner',name:'Partner',partnerEmail:''});
  docs.set(partners+'/t',{type:'entry',kind:'transfer',value:100,partnerId:'p'});
  docs.set(partners+'/expense',{type:'entry',kind:'expense',value:20,partnerId:'p'});
  docs.set(ledger+'/c',{type:'customer',name:'Client'});
  docs.set(ledger+'/order-p0',{type:'order',customerId:'c',phoneId:'p0'});
  docs.set(ledger+'/pay-1',{type:'payment',cents:1250});
  const snap=(path,table=docs)=>({id:path.split('/').at(-1),exists:()=>table.has(path),data:()=>copy(table.get(path))});
  const filter=(data,where)=>where.op==='=='?data[where.key]===where.value:where.op==='in'?where.value.includes(data[where.key]):false;
  const sdk={doc:reference,collection:reference,where:(key,op,value)=>({key,op,value}),query:(collection,...constraints)=>({...collection,constraints}),
    getDocFromServer:async ref=>{calls.single.push(ref.path);if(ref.path===failPath)throw Error('network');return snap(ref.path);},
    getDocsFromServer:async ref=>{calls.full.push(ref.path);const prefix=ref.path+'/';
      const rows=[...docs].filter(([path,data])=>path.startsWith(prefix)&&!path.slice(prefix.length).includes('/')&&(ref.constraints||[]).every(w=>filter(data,w))).map(([path])=>snap(path,new Map(docs)));
      const cb=afterQuery;if(cb){afterQuery=null;cb();}
      return {docs:rows};},
    runTransaction:async(_db,apply)=>{
      const execute=async(commit)=>{const draft=new Map(docs),writes=[];
        const tx={get:async r=>snap(r.path,draft),set:(r,v)=>{writes.push(r.path);draft.set(r.path,copy(v));return tx;},
          update:(r,v)=>{writes.push(r.path);draft.set(r.path,{...draft.get(r.path),...copy(v)});return tx;},
          delete:r=>{writes.push(r.path);draft.delete(r.path);return tx;}};
        const result=await apply(tx);
        if(commit){if(failNextCommit){failNextCommit=false;throw Error('commit rejected');}docs.clear();for(const item of draft)docs.set(...item);calls.writes.push(...writes);}
        return result;
      };
      if(retryCommit){retryCommit=false;await execute(false);}
      return execute(true);
    }
  };
  const access={...owner},ctx=vm.createContext({sdk,db:{},access,auth:{currentUser:{uid}},version:undefined,ref:(c,id)=>reference(c,id),t:x=>x,
    revisionCache:createRevisionCache({maxDeltaDocuments}),accessScope,ownsAdminScope,trackWrites});
  let source=store.slice(store.indexOf('const meta ='),store.indexOf('export async function commitChange'));
  source+=store.slice(store.indexOf('const partnerCollection='),store.indexOf('export async function loadPartnerships'));
  source+=store.slice(store.indexOf('const clientCollection='),store.indexOf('export async function loadCustomerRecords'));
  source+=store.slice(store.indexOf('async function prepareDisplayPartners('),store.indexOf('export async function completeStoreBackup'));
  vm.runInContext(source.replace(/export /g,'')+'\nthis.api={listData,loadStockDisplay,change,version:()=>version};',ctx);
  function remote(fn){fn(docs);const v=docs.get(metaPath);docs.set(metaPath,{...v,revision:v.revision+1});}
  return {docs,calls,access,ctx,api:ctx.api,remote,ref:reference,
    clearCalls(){calls.full.length=calls.single.length=calls.writes.length=0;},
    failNext(){failNextCommit=true;},failRead(path){failPath=path;},onQuery(fn){afterQuery=fn;},retryNext(){retryCommit=true;}};
}
test('first read is authoritative and second same revision reads no inventory documents',async()=>{
  const h=harness();const first=await h.api.listData();
  assert.equal(first.phones.length,500);assert.equal(first.syncInfo.inventory.documents,1100);assert.equal(first.events.length,600);
  // The UI must not be able to mutate the cache through a nested object.
  first.phones[0].nested.actual=999;first.events[0].type='corrupted';
  h.clearCalls();const cached=await h.api.listData();
  assert.equal(cached.syncInfo.inventory.mode,'cache');assert.equal(cached.syncInfo.inventory.documents,0);
  assert.equal(h.calls.full.length,0);assert.equal(h.calls.single.length,4);
  assert.equal(cached.phones[0].nested.actual,10);assert.equal(cached.events[0].type,'achat');
  assert.equal(cached.phones[0].salePrice,50);
});
test('local sale update, deleted sale receipt and new event read only their three server documents',async()=>{
  const h=harness();await h.api.listData();h.clearCalls();
  await h.api.change(h.api.version(),'initial',tx=>{
    tx.update(h.ref(inventory('phones','p0')),{status:'stock',nested:{actual:44}});
    tx.delete(h.ref(inventory('sales','p0')));
    tx.set(h.ref(inventory('events','return')),{id:'return',type:'retour',phoneId:'p0'});
  });
  h.clearCalls();const result=await h.api.listData();
  assert.equal(result.syncInfo.inventory.mode,'delta');assert.equal(result.syncInfo.inventory.documents,3);
  assert.equal(h.calls.full.length,0);
  assert.equal(result.phones.find(p=>p.id==='p0').status,'stock');
  assert.equal(result.phones.find(p=>p.id==='p0').nested.actual,44);
  assert.ok(!result.events.some(e=>e.id==='p0-2026-12-28'));
  assert.ok(result.events.some(e=>e.id==='return'));
});
test('same session may bridge multiple contiguous committed revisions; unknown remote update falls back',async()=>{
  const h=harness();await h.api.listData();let from=h.api.version();
  await h.api.change(from,'initial',tx=>tx.update(h.ref(inventory('phones','p1')),{model:'A'}));
  from={...from,revision:from.revision+1};
  await h.api.change(from,'initial',tx=>tx.update(h.ref(inventory('phones','p2')),{model:'B'}));
  h.clearCalls();const delta=await h.api.listData();assert.equal(delta.syncInfo.inventory.documents,2);assert.equal(h.calls.full.length,0);
  h.remote(d=>d.set(inventory('phones','p3'),{status:'sold',model:'remote'}));
  const fresh=await h.api.listData();assert.equal(fresh.syncInfo.inventory.mode,'full');assert.equal(fresh.phones.find(p=>p.id==='p3').model,'remote');
});
test('large batch, manual refresh and dataset restoration fall back to complete data',async()=>{
  const h=harness({size:10,maxDeltaDocuments:2});await h.api.listData();
  await h.api.change(h.api.version(),'initial',tx=>{for(let i=0;i<3;i++)tx.update(h.ref(inventory('phones','p'+i)),{model:'B'});});
  assert.equal((await h.api.listData()).syncInfo.inventory.mode,'full');
  assert.equal((await h.api.listData({force:true})).syncInfo.inventory.mode,'full');
  h.docs.set(inventory('phones','new','restored'),{status:'stock'});
  const old=h.api.version();await h.api.change(old,'restored',()=>{});
  assert.deepEqual(Array.from((await h.api.listData()).phones,p=>p.id),['new']);
});
test('failed and retried transactions never advance an uncommitted cache',async()=>{
  const h=harness();await h.api.listData();h.failNext();
  await assert.rejects(h.api.change(h.api.version(),'initial',tx=>tx.update(h.ref(inventory('phones','p0')),{model:'FAILED'})),/commit rejected/);
  assert.equal((await h.api.listData()).phones.find(p=>p.id==='p0').model,'iPhone');
  h.retryNext();let attempt=0;
  await h.api.change(h.api.version(),'initial',tx=>tx.update(h.ref(inventory('phones',++attempt===1?'p1':'p2')),{model:'RETRIED'}));
  h.clearCalls();const result=await h.api.listData();
  assert.equal(result.syncInfo.inventory.documents,1);
  assert.ok(!h.calls.single.includes(inventory('phones','p1')));
  assert.equal(result.phones.find(p=>p.id==='p2').model,'RETRIED');
});
test('failed delta read does not publish partial snapshot or hide quota/network errors',async()=>{
  const h=harness();await h.api.listData();
  await h.api.change(h.api.version(),'initial',tx=>tx.update(h.ref(inventory('phones','p1')),{model:'NEW'}));
  h.failRead(inventory('phones','p1'));await assert.rejects(h.api.listData(),/network/);
  h.failRead(null);assert.equal((await h.api.listData()).phones.find(p=>p.id==='p1').model,'NEW');
});
test('a concurrent server revision change during full read forces a consistent retry',async()=>{
  const h=harness();h.onQuery(()=>h.remote(d=>d.set(inventory('phones','p0'),{status:'stock',model:'new'})));
  const data=await h.api.listData();assert.equal(data.inventoryVersion.revision,2);assert.equal(data.phones.find(p=>p.id==='p0').model,'new');
  assert.equal(h.calls.full.length,6);
});
test('member authority is verified before returning cached data, including role, permissions and country',async()=>{
  const h=harness();await h.api.listData();h.clearCalls();
  h.docs.set('members/'+uid,{shop,role:'employee',workCountry:'CA'});
  await assert.rejects(h.api.listData(),/partner-access/);assert.equal(h.calls.full.length,0);
  assert.equal(h.calls.single.length,1);
  assert.equal(ownsAdminScope(owner,{shop,role:'admin',workCountry:'DZ'},uid),false);
  assert.equal(ownsAdminScope(owner,{shop,role:'admin',workCountry:'CA',permissions:[]},uid),false);
  h.docs.set('members/'+uid,{shop,role:'admin',workCountry:'CA'});
  assert.equal((await h.api.listData()).syncInfo.inventory.mode,'full');
});
test('display queries fetch partner configs fresh, reuse assignments and customers, and update changed rows',async()=>{
  const h=harness();let first=await h.api.loadStockDisplay();
  assert.equal(first.partners.status,'fulfilled');assert.equal(first.clients.status,'fulfilled');
  assert.equal(first.partners.value.length,502);assert.equal(first.clients.value.length,2);
  h.docs.set(partners+'/p',{type:'partner',name:'Partner',partnerEmail:'verified@example.com'}); // invitation acceptance does not raise revision
  h.clearCalls();let cached=await h.api.loadStockDisplay();
  assert.equal(h.calls.full.length,1);assert.equal(h.calls.full[0],partners);
  assert.equal(cached.partners.value.find(x=>x.id==='p').partnerEmail,'verified@example.com');
  assert.equal(cached.syncInfo.clients.documents,0);
  await h.api.change(h.api.version(),'initial',tx=>{
    tx.update(h.ref(partners+'/assignment-p0'),{partnerId:'second'});
    tx.update(h.ref(ledger+'/c'),{name:'Updated'});
  });
  h.clearCalls();const fresh=await h.api.loadStockDisplay();
  assert.equal(fresh.syncInfo.inventory.documents,0);assert.equal(fresh.syncInfo.partners.documents,2);
  assert.equal(fresh.syncInfo.clients.documents,1);assert.equal(h.calls.full.length,1);
  assert.equal(fresh.partners.value.find(x=>x.id==='assignment-p0').partnerId,'second');
  assert.equal(fresh.clients.value.find(x=>x.id==='c').name,'Updated');
  const full=await h.api.loadStockDisplay({full:true});
  assert.ok(full.clients.value.some(x=>x.id==='pay-1'));
  assert.ok(!fresh.clients.value.some(x=>x.id==='pay-1'));
});
test('cache is destroyed when a different account scope is activated; no stale staging may publish',async()=>{
  const c=createRevisionCache(),a=accessScope(owner),b=accessScope({...owner,uid:'other'});
  c.activate(a);const revision={dataset:'initial',revision:1};
  const request={owner:a,key:'test',revision,belongs:()=>true,loadAll:async()=>({records:new Map([['foo',{private:true}]]),reads:1}),loadOne:async()=>undefined};
  const staged=await c.prepare(request);c.activate(b);
  assert.equal(c.publish(staged),false);await assert.rejects(c.prepare(request),/cache-scope/);
  const empty=await c.prepare({...request,owner:b,loadAll:async()=>({records:new Map(),reads:0})});
  assert.equal(empty.records.size,0);
});
test('write tracking leaves Firebase mutation method semantics intact',()=>{
  const ops=[],tx={get:r=>r.path,set:(...a)=>ops.push(['set',...a]),update:(...a)=>ops.push(['update',...a]),delete:(...a)=>ops.push(['delete',...a])};
  const tracked=trackWrites(tx),r={path:'x/y'},other={path:'x/z'};
  assert.equal(tracked.tx.get(r),'x/y');assert.equal(tracked.tx.set(r,{a:1},{merge:true}),tracked.tx);
  tracked.tx.update(r,{a:2});tracked.tx.delete(other);
  assert.deepEqual(tracked.paths(),['x/y','x/z']);assert.equal(ops.length,3);
});

test('cache baseline expires only on the next requested read; no timer or hidden polling',async()=>{
  let clock=0,n=0;const c=createRevisionCache({maxAgeMs:300000,now:()=>clock}),a=accessScope(owner);
  c.activate(a);
  const request={owner:a,key:'stock',revision:{dataset:'a',revision:1},belongs:()=>true,
    loadAll:async()=>{n++;return {records:new Map(),reads:1};},loadOne:async()=>undefined};
  c.publish(await c.prepare(request));clock=299999;
  const cached=await c.prepare(request);assert.equal(cached.mode,'cache');c.publish(cached);
  clock=300000;assert.equal(n,1);
  assert.equal((await c.prepare(request)).mode,'full');assert.equal(n,2);
});
