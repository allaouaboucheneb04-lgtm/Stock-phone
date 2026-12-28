// In-memory, account-scoped cache of server-confirmed Firestore documents.
// Never infer other clients' changes from a revision number alone.
export const sameRevision=(a,b)=>!!a&&!!b&&a.dataset===b.dataset&&a.revision===b.revision;
const revisionKey=v=>JSON.stringify([v.dataset,v.revision]);
const validVersion=v=>v&&typeof v.dataset==='string'&&Number.isSafeInteger(v.revision)&&v.revision>=0;
const copy=v=>Array.isArray(v)?v.map(copy):v&&Object.getPrototypeOf(v)===Object.prototype?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,copy(x)])):v;
const copyMap=map=>new Map([...map].map(([key,val])=>[key,copy(val)]));

export function accessScope(a){
  return a?.uid&&a?.shop&&a?.role==='admin'
    ?JSON.stringify([a.uid,a.shop,a.role,a.workCountry||'',Object.hasOwn(a,'permissions'),Array.isArray(a.permissions)?[...a.permissions].sort():a.permissions??null])
    :null;
}
export function ownsAdminScope(a,member,uid){
  return !!member&&uid===a?.uid&&accessScope(a)!==null&&accessScope(a)===accessScope({...member,uid});
}

// The transaction is still executed by Firebase. Observe only document paths,
// never assume the submitted values are the final values on the server.
export function trackWrites(tx){
  const paths=new Set();let known=true;
  const record=ref=>{if(typeof ref?.path==='string'&&ref.path)paths.add(ref.path);else known=false;};
  const tracked={get:(...args)=>tx.get(...args)};
  for(const method of ['set','update','delete']){
    tracked[method]=(ref,...args)=>{tx[method](ref,...args);record(ref);return tracked;};
  }
  return {tx:tracked,paths:()=>known?[...paths]:null};
}

export function createRevisionCache({maxTransitions=64,maxDeltaDocuments=80,maxAgeMs=300000,now=Date.now}={}){
  let scope=null,generation=0;
  const views=new Map(),transitions=new Map(),inFlight=new Map();
  function reset(){generation++;views.clear();transitions.clear();inFlight.clear();}
  function clear(){scope=null;reset();}
  function activate(next){if(next!==scope){reset();scope=next;}return generation;}
  function remember(owner,from,to,paths){
    if(!owner||owner!==scope||!validVersion(from)||!validVersion(to))return;
    if(from.dataset!==to.dataset){reset();return;}
    if(to.revision!==from.revision+1||!Array.isArray(paths)||paths.some(p=>typeof p!=='string'||!p)){transitions.delete(revisionKey(from));return;}
    // Only a complete, committed, contiguous chain is usable. Older clients,
    // remote changes and missing journals must take the full-read fallback.
    transitions.set(revisionKey(from),{to:{...to},paths:[...new Set(paths)]});
    while(transitions.size>maxTransitions)transitions.delete(transitions.keys().next().value);
  }
  function changed(from,to,belongs){
    if(!validVersion(from)||!validVersion(to)||from.dataset!==to.dataset||from.revision>to.revision)return null;
    const paths=new Set();
    let point=from,steps=0;
    while(!sameRevision(point,to)){
      if(++steps>maxTransitions)return null;
      const step=transitions.get(revisionKey(point));
      if(!step||step.to.dataset!==to.dataset||step.to.revision!==point.revision+1)return null;
      for(const p of step.paths)if(belongs(p))paths.add(p);
      if(paths.size>maxDeltaDocuments)return null;
      point=step.to;
    }
    return [...paths];
  }
  // Stage a view; the caller must recheck the server revision and permission
  // before publishing. Failed/partial reads never update the stored cache.
  async function prepare({owner,key,revision,force=false,belongs,loadAll,loadOne}){
    if(!owner||owner!==scope||!validVersion(revision))throw Error('cache-scope');
    const stamp=generation,id=JSON.stringify([stamp,key,revisionKey(revision),force]);
    const cached=views.get(key);
    const current=async()=>{
      const paths=!force&&cached&&now()-cached.baselineAt<maxAgeMs?changed(cached.revision,revision,belongs):null;
      if(paths===null){const result=await loadAll();return {records:result.records,mode:'full',reads:result.reads,baselineAt:now()};}
      if(!paths.length)return {records:cached.records,mode:'cache',reads:0,baselineAt:cached.baselineAt};
      const records=new Map(cached.records);
      // Fetch authoritative server state including deleted/missing documents.
      for(let i=0;i<paths.length;i+=20){
        const part=paths.slice(i,i+20);
        const values=await Promise.all(part.map(loadOne));
        for(let j=0;j<part.length;j++)if(values[j]===undefined)records.delete(part[j]);else records.set(part[j],values[j]);
      }
      return {records,mode:'delta',reads:paths.length,baselineAt:cached.baselineAt};
    };
    let pending=inFlight.get(id);
    if(!pending){pending=current();inFlight.set(id,pending);}
    try{
      const value=await pending;
      if(stamp!==generation||owner!==scope)throw Error('cache-scope');
      return {owner,key,stamp,revision:{...revision},mode:value.mode,reads:value.reads,baselineAt:value.baselineAt,records:copyMap(value.records)};
    }finally{if(inFlight.get(id)===pending)inFlight.delete(id);}
  }
  function publish(candidate){
    if(candidate.stamp!==generation||candidate.owner!==scope)return false;
    const previous=views.get(candidate.key);
    if(previous&&previous.revision.dataset===candidate.revision.dataset&&previous.revision.revision>candidate.revision.revision)return false;
    views.set(candidate.key,{revision:{...candidate.revision},records:copyMap(candidate.records),baselineAt:candidate.baselineAt});
    return true;
  }
  return {activate,clear,remember,prepare,publish};
}
