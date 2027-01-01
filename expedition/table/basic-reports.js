'use strict';
// Basic reporting is separate from the paired developer journal. No credentials,
// session IDs, raw messages, document addresses or identifiers of desk items.
(() => {
  const journal=window.NomadLocalJournal;
  const recorder=document.currentScript.hasAttribute('data-recorder');
  const build=window.NOMAD_BUILD;
  const allowed=location.origin==='https://nomadcatapult.com' && window.top===window &&
    build?.channel==='public' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(build.version);
  // HTTP previews have a separate, local-only grant. Never promote their data
  // into the HTTPS queue, even when releases share a browser profile.
  const localHost=/^(?:localhost|127\.0\.0\.1|\[::1\]|(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+)$/.test(location.hostname);
  const localOnly=window.top===window && build?.channel==='preview' && location.protocol==='http:' && localHost;
  const eligible=allowed||localOnly;
  const key=localOnly?'nomad101.basic-local.v1':'nomad101.basic.v1';
  const pendingKey=key+'.queue', snapshotKey=key+'.tab', traceKey=key+'.trace', previousKey=key+'.previous';
  const ownerKey='nomad101.journal-owner.v1';
  const endpoint='https://nomad101-diag.nomadcatapult.workers.dev/v1/basic';
  const platforms=['iphone','ipad','mac','windows','android','other'];
  const browsers=['edge','chrome','firefox','safari','other'];
  const ua=navigator.userAgent||'';
  const platform=/iPhone|iPod/.test(ua)?'iphone':/iPad/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)?'ipad':
    /Android/.test(ua)?'android':/Windows/.test(ua)?'windows':/Macintosh/.test(ua)?'mac':'other';
  const browser=/Edg/.test(ua)?'edge':/Chrome|CriOS/.test(ua)?'chrome':/Firefox|FxiOS/.test(ua)?'firefox':/Safari/.test(ua)?'safari':'other';
  const omitKinds=new Set(['article','page','terrain','flight','off']);
  const checkpoint=new Set(['boot','gpu-start','gpu-ready','settings-begin','desks-begin','book-import','book-create','book-compile','book-warmup','retry']);
  const ttl=7*86400000;
  let available=false,owner=false,paired=false,choice=null,epoch='',sent=false,pending=0;
  const linkKey='nomad101.journal-link.v1';
  function hasPair(){
    if(!allowed)return false;
    const id=localStorage.getItem(ownerKey);
    if (!/^[a-f0-9]{32}$/.test(id||''))return false;
    const link=read(localStorage,linkKey,8192);
    return link?.owner===id && link.origin+'/v1/basic'===endpoint && /^n101w_[A-Za-z0-9_-]{43}$/.test(link.token);
  }
  let ring=[],timer,request,retry=0,lastAlarm=-Infinity,alarms=0;
  function change(){window.dispatchEvent(new Event('nomad-basic-change'));}
  function accepted(){
    try{return !!epoch && localStorage.getItem(key)===epoch && !hasPair();}
    catch{return false;}
  }
  function sanitize(e){
    if(!e || !Number.isFinite(e.ms) || omitKinds.has(e.kind))return;
    const out=journal.event(e.kind,Math.floor(e.ms/100)*100,e);
    if(!out)return;
    for(const k of ['width','height','ratio','view','cards','zoomPct'])delete out[k];
    return out;
  }
  function encode(data,trace=false){
    if(!platforms.includes(data?.platform)||!browsers.includes(data.browser)||typeof data.version!=='string'||
       !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(data.version)||!Array.isArray(data.events))return;
    const events=data.events.slice(-20).map(sanitize).filter(Boolean);
    if(!events.length||(!trace&&!events.some(journal.incident)))return;
    if(localOnly)return JSON.stringify({version:data.version,platform:data.platform,browser:data.browser,events});
    const body=JSON.stringify({consent:1,version:data.version,platform:data.platform,browser:data.browser,events});
    if(body.length<=16384)return body;
  }
  function read(storage,k,max){
    try{const raw=storage.getItem(k); if(raw&&raw.length<=max)return JSON.parse(raw);}catch{}
  }
  function queue(){
    const saved=read(localStorage,pendingKey,56000);
    if(!epoch||saved?.epoch!==epoch||!Array.isArray(saved.items))return [];
    const now=Date.now();
    return saved.items.slice(-3).filter(x=>Number.isSafeInteger(x?.time)&&x.time<=now&&x.time>now-ttl&&encode(x.data));
  }
  function save(items){
    if(!accepted())return;
    if(items.length)localStorage.setItem(pendingKey,JSON.stringify({epoch,items}));
    else localStorage.removeItem(pendingKey);
    pending=items.length;
    change();
  }
  function schedule(delay=0){
    if(!allowed||!epoch||request||timer!==undefined||navigator.onLine===false||!pending)return;
    timer=setTimeout(()=>{timer=undefined;flush();},delay);
  }
  async function flush(){
    if(!allowed||request||!accepted()||navigator.onLine===false)return;
    const control=new AbortController(), timeout=setTimeout(()=>control.abort(),12000);
    const generation=epoch;
    request=control;
    let delay=5500;
    try{
      const first=queue()[0];
      if(!first){save([]);return;}
      const body=encode(first.data);
      const res=await fetch(endpoint,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
        referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body,signal:control.signal});
      if(generation!==epoch||!accepted()||control.signal.aborted)return;
      if(res.status!==204&&![400,401,403,413,415,422].includes(res.status))throw Error();
      if(res.status===204)sent=true;
      retry=0;
      save(queue().filter(x=>x.time!==first.time||encode(x.data)!==body));
    }catch{
      if(generation===epoch)delay=Math.min(900000,60000*2**Math.min(4,retry++));
    }finally{
      clearTimeout(timeout);
      if(request===control){request=null;schedule(delay);}
    }
  }
  function report(){
    if(!localOnly||!accepted())return [];
    return queue().map(item=>JSON.parse(encode(item.data)));
  }
  function trace(storageKey){
    if(!localOnly||!accepted())return null;
    const item=read(localStorage,storageKey,18000);
    if(item?.epoch!==epoch)return null;
    if(!Number.isSafeInteger(item.time)||item.time>Date.now()||item.time<Date.now()-ttl){
      try{localStorage.removeItem(storageKey);}catch{}
      return null;
    }
    const text=encode(item.data,true);
    return text?JSON.parse(text):null;
  }
  const lastTrace=()=>trace(traceKey), previousTrace=()=>trace(previousKey);
  // A new table boot may be the only signal after the browser terminated
  // the old tab. Keep its final checkpoint without diagnosing a crash.
  function startTrace(){
    if(!localOnly||!accepted())return;
    try{
      const prior=lastTrace();
      if(prior){
        const {time}=read(localStorage,traceKey,18000);
        localStorage.setItem(previousKey,JSON.stringify({epoch,time,data:prior}));
      }
    }catch{}
  }
  // The renderer samples at most once every two seconds. Save the latest
  // sanitised frame outside the draw callback even after a mid-session opt-in.
  let checkpointTimer;
  function cancelCheckpoint(){
    clearTimeout(checkpointTimer);
    checkpointTimer=undefined;
  }
  function snapshot(){
    cancelCheckpoint();
    if(!accepted())return;
    if(localOnly && ring.length)try{
      const data={version:build.version,platform,browser,events:ring.slice(-12)};
      localStorage.setItem(traceKey,JSON.stringify({epoch,time:Date.now(),data}));
    }catch{}
    try{sessionStorage.setItem(snapshotKey,JSON.stringify({epoch,events:ring.slice(-12)}));}catch{}
  }
  function forgetTab(){
    try{sessionStorage.removeItem(snapshotKey);}catch{}
  }
  function record(kind,metrics={}){
    if(!epoch||!recorder)return;
    const now=performance.now();
    const row=sanitize({ ...metrics,kind,ms:now });
    if(!row)return;
    if(kind==='pagehide'){cancelCheckpoint();forgetTab();return;}
    if(kind==='boot')startTrace();
    ring.push(row);
    if(ring.length>20)ring.shift();
    if(checkpoint.has(kind)||journal.incident(row))snapshot();
    else if(kind==='frame' && checkpointTimer===undefined){
      checkpointTimer=setTimeout(snapshot,0);
    }
    if(!journal.incident(row)||!accepted())return;
    // Coalesce repeated errors, keeping a real graphics fallback even after an earlier JS error.
    const drop=kind==='error' && row.phase==='renderer' && row.reason==='draw' && row.gapMs>0;
    if(drop && (alarms>=3 || queue().length>=2))return;
    if(alarms>=6||now-lastAlarm<3000&&!['gpu-fallback','device-lost','recovery'].includes(kind))return;
    if(!drop)lastAlarm=now;
    alarms++;
    try{
      const data={version:build.version,platform,browser,events:ring.slice()};
      if(!encode(data))return;
      const items=queue();
      items.push({time:Date.now(),data});
      save(items.slice(-3));
      schedule();
    }catch{}
  }
  function stop(){
    journal.resetPerformance?.();
    cancelCheckpoint();
    clearTimeout(timer);timer=undefined;
    request?.abort();request=null;
    epoch='';ring=[];sent=false;pending=retry=alarms=0;lastAlarm=-Infinity;
  }
  function sync(){
    try{
      owner=allowed&&/^[a-f0-9]{32}$/.test(localStorage.getItem(ownerKey)||'');
      paired=hasPair();
      available=eligible;
      if(allowed&&paired&&localStorage.getItem(key)){
        localStorage.removeItem(key);localStorage.removeItem(pendingKey);
      }
      const stored=eligible&&!paired?localStorage.getItem(key):null;
      const next=/^yes-[a-f0-9]{32}$/.test(stored||'')?stored:'';
      choice=next?'yes':stored==='no'?'no':null;
      if(next!==epoch){
        stop();
        epoch=next;
        if(!epoch)forgetTab();
      }
      if(epoch){
        const items=queue();
        pending=items.length;
        if(localOnly){
          lastTrace();previousTrace();
          const raw=read(localStorage,pendingKey,56000);
          if(pending && raw?.items?.length!==pending)localStorage.setItem(pendingKey,JSON.stringify({epoch,items}));
        }
        if(!pending&&localStorage.getItem(pendingKey))localStorage.removeItem(pendingKey);
        schedule();
      }
    }catch{stop();available=false;choice=null;}
    change();
  }
  function setEnabled(on){
    if(!eligible||paired||typeof on!=='boolean')return false;
    try{
      if(on&&accepted())return true;
      if(hasPair())return false;
      // Revocation must still remove the prior grant if writing the preference hits quota.
      if(!on){
        stop();
        localStorage.removeItem(key);
        localStorage.removeItem(pendingKey);
        if(localOnly){localStorage.removeItem(traceKey);localStorage.removeItem(previousKey);}
        forgetTab();
      }
      const value=on?'yes-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''):'no';
      localStorage.setItem(key,value);
      localStorage.removeItem(pendingKey);
      forgetTab();
      sync();
      if(on)record('boot');
      return on===!!epoch;
    }catch{stop();available=false;change();return false;}
  }
  window.NomadBasicReports={setEnabled,record,sync,localOnly,report,lastTrace,previousTrace,get active(){return !!epoch;},get owner(){return owner;},get paired(){return paired;},
    get available(){return available;},get pending(){return pending;},get sent(){return sent;},get choice(){return choice;}};
  window.addEventListener('storage',e=>{if(e.key===null||e.key===key||e.key===ownerKey||e.key===pendingKey||e.key===linkKey)sync();});
  window.addEventListener('online',()=>{clearTimeout(timer);timer=undefined;schedule();});
  window.addEventListener('pageshow',e=>{if(e.persisted){sync();if(recorder)snapshot();}});
  sync();
  if(!epoch||!recorder)return;
  const reason=document.documentElement.dataset.fallbackReason;
  if(reason==='interrupted-3d'&&!window.opener){
    try{
      const previous=read(sessionStorage,snapshotKey,16384);
      if(previous?.epoch===epoch&&Array.isArray(previous.events))ring=previous.events.slice(-12).map(sanitize).filter(Boolean);
    }catch{}
  }
  record('boot',{reason});
  if(reason==='interrupted-3d')record('recovery',{reason});
  else if(reason==='bootstrap-timeout')record('gpu-fallback',{reason,phase:'bootstrap'});
})();
