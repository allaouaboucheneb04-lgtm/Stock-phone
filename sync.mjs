// Revision-driven display synchronization: do not read an entire store on a timer.
export function isQuotaError(error){
  return /(^|\/)resource-exhausted$/.test(String(error?.code||'')) ||
    /\bquota\s+(?:exceeded|exhausted)\b/i.test(String(error?.message||error||''));
}
function revisionKey(v){return v&&typeof v.dataset==='string'&&Number.isInteger(v.revision)?v.dataset+':'+v.revision:null;}
function currentEnough(current,latest){
  return !!current&&!!latest&&current.dataset===latest.dataset&&current.revision>=latest.revision;
}
export function createRevisionRefresh({current,allowed,refresh,onError=()=>{},delay=650,scheduleTimer=setTimeout,cancelTimer=clearTimeout}){
  let latest=null,timer=null,running=false,failed=null,paused=false,disposed=false;
  const needed=()=>!disposed&&!paused&&!running&&revisionKey(latest)&&failed!==revisionKey(latest)&&!currentEnough(current(),latest)&&allowed();
  function schedule(){
    if(timer!==null||!needed())return;
    timer=scheduleTimer(()=>{timer=null;void run();},delay);
  }
  async function run(){
    if(!needed())return;
    const attempted=revisionKey(latest);
    running=true;
    try{
      await refresh();
      // A failed/stale response must not create an endless read loop for the same revision.
      failed=revisionKey(latest)===attempted&&!currentEnough(current(),latest)?attempted:null;
    }catch(error){
      failed=attempted;
      if(isQuotaError(error))paused=true;
      onError(error);
    }finally{running=false;schedule();}
  }
  function notify(v){
    if(disposed||!revisionKey(v))return;
    if(latest&&latest.dataset===v.dataset&&latest.revision>v.revision)return;
    latest={dataset:v.dataset,revision:v.revision};
    schedule();
  }
  function resume(){paused=false;failed=null;schedule();}
  function pause(){paused=true;if(timer!==null){cancelTimer(timer);timer=null;}}
  function dispose(){disposed=true;pause();}
  return {notify,schedule,resume,pause,dispose};
}
