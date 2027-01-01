'use strict';
// The developer journal is independent of FPS. No query string, URL,
// entered text, exception message or identifier from the desk is recorded.
(() => {
  const schema={
  "kinds":["boot","recovery","frame","flight","terrain","retry","hidden","visible","pagehide","pageshow","error","rejection","book-cover","book-import","book-create","book-compile","book-mesh-ready","book-warmup","gpu-start","gpu-ready","gpu-lost","gpu-fallback","gpu-resume","settings-begin","settings-end","desks-begin","desks-end","device-lost","graphics-interrupted","gpu-error","startup-timeout","book-timeout","table-frame","map-checked","map-repaired","map-check-failed","try-gpu","try-gl","gpu-init-failed","gpu-failed","gpu-timeout","lost","restored","webgl","webgpu","flat","forced-gl","no-gpu","article","page","off"],
  "numbers":["width","height","ratio","zoomPct","cards","loads","textures","textureMiB","peakMiB","durationMs","drawMs","compileMs","queuePendingMs","queuePendingFrames","queueCallbackMs","queueCallbackFrames","resizeAgoMs","gapMs","waitMs"],
  "booleans":["bookVisible","bookCompiling","gesture","tableReady","bookReady","bookInStartupFrame","restoredSpread","waitingForBook","queueProbeFailed","persisted"],
  "enums":{
    "api":["webgpu","webgl2","webgl","flat","pending"],
    "view":["desk","free","map","book","paper","article","periodic","tree","pocket","intro","collection","salt","terrain","landscape","saltworks"],
    "reason":["requested","interrupted-3d","bootstrap-timeout","startup-timeout","book-timeout","book-mesh","module","renderer","scene","context","context-lost","draw","destroyed","unknown"],
    "phase":["bootstrap","module","renderer","scene","book"],
    "type":["GPUOutOfMemoryError","GPUValidationError","GPUInternalError","GPUError"],
    "navigation":["navigate","reload","back_forward","unknown"]
  }
};
  const ownerKey='nomad101.journal-owner.v1',enabledKey='nomad101.local-journal.v1.enabled';
  const prefix='nomad101.local-journal.v1.run.';
  const recorder=document.currentScript.hasAttribute('data-recorder');
  const alarms=new Set(['recovery','device-lost','graphics-interrupted','startup-timeout','book-timeout','gpu-error','gpu-lost',
    'gpu-fallback','gpu-failed','gpu-init-failed','gpu-timeout','lost','map-check-failed','error','rejection']);
  const incident=row=>alarms.has(row?.kind) && row.reason!=='requested';
  let enabled=false, owner, run, key, timer, pending;
  function allowedOwner(){
    if(globalThis.location?.protocol==='http:')return;
    const id=localStorage.getItem(ownerKey);
    return typeof id==='string' && /^[a-f0-9]{32}$/.test(id)?id:undefined;
  }
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
  const version=s=>typeof s==='string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s)?s:'0.0.0';
  const packageId=s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s)?s:undefined;
  function event(kind,ms,data){
    if(!schema.kinds.includes(kind)||!valid(ms))return;
    const row={kind,ms};
    for(const k of schema.numbers){
      const v=data?.[k];
      if(Number.isFinite(v)&&v>=0&&v<=2147483647)row[k]=Math.round(v*100)/100;
    }
    for(const k of schema.booleans)if(typeof data?.[k]==='boolean')row[k]=data[k];
    for(const [k,options] of Object.entries(schema.enums))if(options.includes(data?.[k]))row[k]=data[k];
    return row;
  }
  const keys=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort().reverse();
  // Rebuild from the allowlist on BOTH boundaries. Stored JSON isn't trusted.
  function report(){
    const sessions=[];
    try {
      const id=allowedOwner();
      if(id) for(const k of keys().slice(0,6)){
        try {
          const raw=localStorage.getItem(k);
          if(!raw||raw.length>15800)continue;
          const row=JSON.parse(raw);
          if(!Number.isSafeInteger(row?.started)||row.started<0||!valid(row.seq)||!row.seq||
            typeof row.id!=='string'||!/^[a-f0-9]{32}$/.test(row.id)||
            k!==prefix+row.started+'-'+id+'-'+row.id||!Array.isArray(row.events))continue;
          const events=row.events.slice(-20).map(e=>event(e?.kind,e?.ms,e)).filter(Boolean);
          if(events.length)sessions.push({id:row.id,seq:row.seq,started:row.started,version:version(row.version),packageId:packageId(row.packageId),events});
        } catch {}
      }
    } catch {}
    return {schema:1,sessions};
  }
  const tabKey='nomad101.local-journal.v1.tab';
  function detach(){
    try {
      if(run && sessionStorage.getItem(tabKey)===run.id) sessionStorage.removeItem(tabKey);
    } catch {}
  }
  function attach(reason){
    if (!run) return;
    try {
      const prior=sessionStorage.getItem(tabKey);
      sessionStorage.setItem(tabKey,run.id);
      // A new window with an opener may inherit a copy of sessionStorage.
      if(reason!=='interrupted-3d'||window.opener||!/^[a-f0-9]{32}$/.test(prior))return;
      const prev=report().sessions.find(s=>s.id===prior);
      if(!prev||prev.seq>=2147483647)return;
      const last=prev.events.at(-1);
      if(['pagehide','off','graphics-interrupted'].includes(last.kind) ||
          (last.kind==='hidden' && prev.events.at(-2)?.kind==='pagehide'))return;
      const saved=prefix+prev.started+'-'+owner+'-'+prior;
      if(!localStorage.getItem(saved)||localStorage.getItem(enabledKey)!==owner)return;
      prev.events.push({kind:'graphics-interrupted',ms:last.ms,reason});
      prev.seq++;
      while(prev.events.length>20||JSON.stringify(prev).length>15800)prev.events.splice(1,1);
      localStorage.setItem(saved,JSON.stringify(prev));
    } catch {}
  }
  // Measure presented scene updates, not monitor refresh or the optional FPS HUD.
  // A renderer error with reason draw and gapMs denotes sustained missed frames.
  let lastEnd, span=0, count=0, slow=0, worstDraw=0, worstWait=0, touched=false;
  let nextDrop=0, nextCritical=0, dropTimer;
  function resetWindow(){
    lastEnd=undefined;
    span=count=slow=worstDraw=worstWait=0;
    touched=false;
  }
  function resetPerformance(){
    resetWindow();
    if(dropTimer!==undefined)clearTimeout(dropTimer);
    dropTimer=undefined;
    nextDrop=nextCritical=0;
  }
  function presented(requested,start,end,gesture,sample){
    if(!recorder || document.hidden || !(run || window.NomadBasicReports?.active) ||
       !Number.isFinite(requested) || !(requested<=start && start<=end))return resetWindow();
    const previous=lastEnd;
    // Break the series on idle periods. A slow in-flight request counts even
    // when the next request was only queued at the preceding frame's end.
    if(previous===undefined || end<=previous || requested-previous>45 && end-requested<50){
      resetWindow();
      lastEnd=end;
      touched=gesture;
      return;
    }
    // Sparse input (including a held finger) does not imply a slow GPU.
    const gap=end-(requested-previous>45 ? requested : previous);
    lastEnd=end;
    span+=gap;
    count++;
    if(gap>=50)slow++;
    worstDraw=Math.max(worstDraw,end-start);
    worstWait=Math.max(worstWait,start-Math.max(previous,requested));
    touched ||= gesture;
    if(span<1000 || count<2)return;
    const mean=span/count, critical=mean>=180;
    if(mean>=1000/18 && slow*2>=count && end>=(critical?nextCritical:nextDrop) && dropTimer===undefined){
      const metrics={...sample(),phase:'renderer',reason:'draw',gesture:touched,
        gapMs:mean,durationMs:span,drawMs:worstDraw,waitMs:worstWait};
      nextDrop=end+60000;
      nextCritical=critical?nextDrop:end+3000;
      // Storage and network scheduling stay off the rendering path.
      dropTimer=setTimeout(()=>{
        dropTimer=undefined;
        mark('error',metrics);
      },0);
    }
    resetWindow();
    lastEnd=end;
  }
  function stop(){
    resetPerformance();
    detach();
    if(timer!==undefined)clearTimeout(timer);
    timer=pending=key=run=owner=undefined;
    enabled=false;
  }
  function ready(){
    setTimeout(()=>{if(enabled)window.dispatchEvent(new Event('nomad-journal-ready'));},0);
  }
  function write(row){
    try {
      if(!run||owner!==allowedOwner()||localStorage.getItem(enabledKey)!==owner||
        (run.seq && localStorage.getItem(key)===null))return stop();
      if(row)run.events.push(row);
      run.seq++;
      while(run.events.length>20 || (run.events.length>2&&JSON.stringify(run).length>15800))run.events.splice(1,1);
      localStorage.setItem(key,JSON.stringify(run));
      if(run.seq===1)for(const old of keys().slice(6))localStorage.removeItem(old);
      if(incident(row))ready();
    }catch{stop();}
  }
  function mark(kind,metrics){
    if(window.NomadBasicReports?.active) {
      window.NomadBasicReports.record(kind,metrics);
    }
    if(!run)return;
    const row=event(kind,Math.round(performance.now()),metrics);
    if(!row)return;
    if(pending){
      clearTimeout(timer);
      run.events.push(pending);
      timer=pending=undefined;
    }
    write(row);
  }
  // Rendering supplies a sparse snapshot. Never access storage on this path.
  function frame(data){
    if(window.NomadBasicReports?.active) {
      window.NomadBasicReports.record('frame',data);
    }
    if(!run)return;
    pending=event('frame',Math.round(performance.now()),data);
    if(timer===undefined)timer=setTimeout(()=>{
      const row=pending;
      pending=timer=undefined;
      if(row)write(row);
    },1400);
  }
  function start(id){
    if(enabled && owner===id)return;
    stop();
    enabled=true;
    owner=id;
    if(!recorder)return;
    const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    run={id:nonce,seq:0,started:Date.now(),version:version(window.NOMAD_BUILD?.version),
      packageId:packageId(window.NOMAD_BUILD?.packageId),events:[]};
    key=prefix+run.started+'-'+id+'-'+nonce;
    const reason=document.documentElement.dataset.fallbackReason;
    attach(reason);
    mark('boot',{width:innerWidth,height:innerHeight,ratio:devicePixelRatio,reason,
      navigation:performance.getEntriesByType?.('navigation')?.[0]?.type});
    if(reason==='interrupted-3d')mark('recovery',{reason});
    else if(reason==='bootstrap-timeout')mark('gpu-fallback',{reason,phase:'bootstrap'});
  }
  function sync(){
    try {
      const id=allowedOwner();
      if(id&&localStorage.getItem(enabledKey)===id)start(id);
      else stop();
    } catch{stop();}
  }
  function setEnabled(on){
    try {
      if(on===true){
        const id=allowedOwner();
        if(!id){stop();return false;}
        localStorage.setItem(enabledKey,id);
        start(id);
        return enabled;
      }
      mark('off');
      stop();
      localStorage.removeItem(enabledKey);
      return true;
    }catch{stop();return false;}
  }
  function clear(){
    stop();
    try {
      for(const k of keys())localStorage.removeItem(k);
      return true;
    }catch{return false;}
  }
  window.NomadLocalJournal={setEnabled,mark,frame,report,clear,incident,event,presented,resetPerformance,
    get ownerActive(){return enabled;},
    get active(){return enabled || !!window.NomadBasicReports?.active;}};
  window.addEventListener?.('storage',e=>{
    if(e.key===null||e.key===enabledKey||e.key===ownerKey)sync();
    else if(e.key===key&&e.newValue===null)stop();
  });
  sync();
  if(!recorder)return;
  window.addEventListener?.('pagehide',e=>{resetWindow();detach();mark('pagehide',{persisted:e.persisted});});
  window.addEventListener?.('pageshow',e=>{if(e.persisted){sync();attach();}mark('pageshow',{persisted:e.persisted});});
  window.addEventListener?.('error',()=>mark('error'));
  window.addEventListener?.('unhandledrejection',()=>mark('rejection'));
  document.addEventListener?.('visibilitychange',()=>{resetWindow();mark(document.hidden?'hidden':'visible');});
  function beforeAction(e){
    if(e.type==='click'&&e.detail!==0)return;
    if(!run&&!window.NomadBasicReports?.active)return;
    const button=e.target.closest?.('[data-flight],[data-terrain-action],[data-retry-webgl],[data-a08-edge],[data-growth-step],[data-book-prev],[data-book-next],[data-paper]');
    if(!button)return;
    if(button.dataset.flight)mark('flight',{view:button.dataset.flight});
    else if(button.hasAttribute('data-retry-webgl'))mark('retry');
    else if(button.hasAttribute('data-terrain-action'))mark('terrain',{view:button.dataset.terrainAction});
    else if(button.dataset.paper)mark('article',{view:button.dataset.paper});
    else mark('page');
  }
  document.addEventListener?.('pointerdown',beforeAction,true);
  document.addEventListener?.('click',beforeAction,true);
})();
(() => {
  const prefix='nomad101.diagnostics.v1.';
  const keys=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort().reverse();
  const $=id=>document.getElementById(id);
  if (!document.currentScript.hasAttribute('data-recorder')) {
    const report=$('report'), status=$('status');
    const lang=window.NomadLocale?.current()?.primary||'ru';
    const t=({
      en:['Saved runs are damaged.','No runs yet. Enable FPS logging in this browser.','Runs','Last','Browser storage is blocked.','Copied.','Text selected. Choose Copy.','Delete FPS logs on this device? Layouts and notes will be kept.','Could not delete logs.','Refresh','Delete FPS logs','Manual export','Copy FPS logs','Up to six runs with FPS logging are kept in this browser. Crash reports do not require FPS.'],
      es:['Los registros están dañados.','No hay registros. Activa el registro FPS en este navegador.','Sesiones','Última','El navegador bloquea el almacenamiento.','Copiado.','Texto seleccionado. Elige Copiar.','¿Eliminar registros FPS? Se conservarán las notas y la mesa.','No se pudieron eliminar los registros.','Actualizar','Eliminar registros FPS','Exportación manual','Copiar registros FPS','Este navegador guarda hasta seis sesiones con FPS. Los informes de fallos no requieren FPS.'],
      id:['Catatan rusak.','Belum ada catatan. Aktifkan FPS di peramban ini.','Sesi','Terakhir','Penyimpanan diblokir.','Disalin.','Teks dipilih. Pilih Salin.','Hapus log FPS? Catatan dan tata letak disimpan.','Tidak dapat menghapus log.','Segarkan','Hapus log FPS','Ekspor manual','Salin log FPS','Peramban ini menyimpan hingga enam sesi dengan FPS. Laporan gangguan tidak memerlukan FPS.']
    })[lang];
    if(t){
      $('refresh').textContent=t[9];$('clear').textContent=t[10];$('copy').textContent=t[12];
      report.setAttribute('aria-label',t[11]+' FPS');
      $('fps-archive').querySelector('details summary').textContent=t[11];
      $('fps-archive').querySelector('small').textContent=t[13];
    }
    function read() {
      report.value='';
      $('copy').disabled=$('clear').disabled=true;
      try {
        const ids=keys();
        $('clear').disabled=!ids.length;
        const sessions=[];
        for (const id of ids.slice(0,6)) {
          const raw=localStorage.getItem(id);
          if (!raw || raw.length>20000) continue;
          try {
            const run=JSON.parse(raw);
            if (Number.isFinite(run?.started) && Array.isArray(run.events)) sessions.push(run);
          } catch {}
        }
        if (!sessions.length) {
          status.textContent=t?(ids.length?t[0]:t[1]):ids.length?'Записи повреждены.':'Записей нет. Запусти стол с диагностикой FPS в этом браузере.';
          return;
        }
        report.value=JSON.stringify({schema:1,sessions},null,2);
        $('copy').disabled=false;
        status.textContent=t?t[2]+' · '+sessions.length+'. '+t[3]+' · '+new Date(sessions[0].started).toLocaleString(lang):'Запусков в журнале — '+sessions.length+'. Последний запуск — '+new Date(sessions[0].started).toLocaleString('ru-RU')+'.';
      } catch { status.textContent=t?.[4]??'Браузер закрыл доступ к данным сайта.'; }
    }
    $('refresh').onclick=read;
    $('copy').onclick=async()=>{
      try { await navigator.clipboard.writeText(report.value); status.textContent=t?.[5]??'Отчёт скопирован.'; }
      catch { report.focus(); report.select(); status.textContent=t?.[6]??'Текст выделен. Выбери «Скопировать».'; }
    };
    $('clear').onclick=()=>{
      if (!confirm(t?.[7]??'Удалить журнал запусков на этом устройстве? Раскладки и заметки сохранятся.')) return;
      try { for (const id of keys()) localStorage.removeItem(id); read(); }
      catch { status.textContent=t?.[8]??'Не удалось удалить записи.'; }
    };
    window.addEventListener('pageshow',read);
    read();
    return;
  }

  // One key per document. A retry never edits the interrupted run.
  let key,run,lastFrame,lastGesture,previousZoom;
  let queueGetter, slowMs, slowFrames;
  function queueSample(getter) {
    queueGetter=getter;
    slowMs=slowFrames=undefined;
    return () => {
      if (queueGetter!==getter) return;
      queueGetter=slowMs=slowFrames=undefined;
    };
  }
  // Retain the longest JS callback delay until the next recorded frame.
  // A fast completion between records must not erase the slow one.
  function queueSlow(ms,frames) {
    if (!run || !queueGetter || !Number.isFinite(ms) || ms<=250 || ms<=(slowMs??0)) return;
    slowMs=Math.round(ms);
    slowFrames=Number.isSafeInteger(frames) ? frames : undefined;
  }
  function mark(kind,metrics={}) {
    if (window.NomadLocalJournal.active && !['frame','boot','hidden','visible','pagehide','pageshow','error','rejection'].includes(kind))
      window.NomadLocalJournal.mark(kind,metrics);
    if (!run) return;
    try {
      // Respect deletion in a different tab and eviction by a newer session.
      if (run.events.length && localStorage.getItem(key)===null) { run=null; return; }
      run.events.push({ms:Math.round(performance.now()),kind,...metrics});
      if (run.events.length>25) run.events.splice(1,1);
      localStorage.setItem(key,JSON.stringify(run));
      if (run.events.length===1) for (const old of keys().slice(6)) localStorage.removeItem(old);
    } catch { run=null; }
  }
  function enable(on) {
    if (!on) { run=null; slowMs=slowFrames=undefined; return; }
    if (run) return;
    slowMs=slowFrames=undefined;
    const started=Date.now();
    key=prefix+started+'-'+Math.random().toString(36).slice(2,10);
    lastFrame=lastGesture=-Infinity;
    previousZoom=undefined;
    run={started,version:window.NOMAD_BUILD?.version,packageId:window.NOMAD_BUILD?.packageId,
      viewport:[innerWidth,innerHeight,devicePixelRatio],recovery:document.documentElement.dataset.fallbackReason==='interrupted-3d',events:[]};
    mark('boot');
  }
  function gesture(kind,zoom) {
    if (!run || performance.now()-lastGesture<250) return;
    lastGesture=performance.now();
    mark(kind,{zoomPct:Math.round(zoom*100)});
  }
  function frame(e,duration) {
    if (!run) return;
    const now=performance.now();
    if (now-lastFrame<250 && !e.first?.length && duration<150 &&
        Math.abs(e.zoom-previousZoom)<15) return;
    lastFrame=now;
    previousZoom=e.zoom;
    // Only numeric counters and internal enum values, never the scene or user data.
    const metrics={api:e.mode,view:e.scene,zoomPct:e.zoom,cards:e.cards,loads:e.loads,
      textures:e.textures,textureMiB:e.textureMiB,peakMiB:e.peakMiB,first:e.first,
      durationMs:Math.round(duration),drawMs:e.stages?.draw,compileMs:e.stages?.compile};
    if (Number.isFinite(e.gap) && e.gap>250) metrics.gapMs=Math.round(e.gap);
    if (Number.isFinite(e.wait) && e.wait>250) metrics.waitMs=Math.round(e.wait);
    if (queueGetter && e.mode==='webgpu') {
      if (slowMs!==undefined) {
        metrics.queueCallbackMs=slowMs;
        metrics.queueCallbackFrames=slowFrames;
        slowMs=slowFrames=undefined;
      }
      try {
        const q=queueGetter();
        if (Number.isFinite(q?.queuePendingMs) && q.queuePendingMs>250) {
          metrics.queuePendingMs=Math.round(q.queuePendingMs);
          if (Number.isSafeInteger(q.queuePendingFrames)) metrics.queuePendingFrames=q.queuePendingFrames;
        }
      } catch { /* A diagnostic probe must not interrupt presentation. */ }
    }
    mark('frame',metrics);
  }
  window.NomadDiagnostics={enable,mark,gesture,frame,queueSample,queueSlow,get active() { return Boolean(run); }};
  try {
    enable((new URLSearchParams(location.search).get('fps') ?? localStorage.getItem('nomad101.table.fps.v1'))==='1');
  } catch {}
})();
