'use strict';

(() => {
  const key = 'nomad101.table.fps.v1';
  const text = {
    ru:['Диагностика FPS','Сбросить','Копировать','Простой','Потеря WebGL','Запуск','Кадры сцены за 1 с. Паузы за 10 активных секунд без покоя до запроса, мс. DOM ≈ обновления плоского стола.','Худший','Паузы','Потери WebGL','Скопировано','Скопируй текст ниже','Сброшено','Кадров','мс'],
    en:['FPS diagnostics','Reset','Copy','Idle','WebGL lost','Starting','Scene frames per second. Pauses over 10 active seconds excluding idle time before requests, in ms. DOM ≈ flat table updates.','Worst','Pauses','WebGL losses','Copied','Copy the text below','Reset complete','Frames','ms'],
    es:['Diagnóstico de FPS','Reiniciar','Copiar','Inactivo','WebGL perdido','Inicio','Fotogramas por segundo. Intervalos de 10 segundos activos en ms. DOM ≈ cambios de la mesa plana.','Peor','Pausas','Pérdidas de WebGL','Copiado','Copia el texto de abajo','Reiniciado','Fotogramas','ms'],
    id:['Diagnostik FPS','Atur ulang','Salin','Diam','WebGL hilang','Memulai','Bingkai per detik. Jeda selama 10 detik aktif tanpa waktu diam sebelum permintaan, dalam ms. DOM ≈ pembaruan meja datar.','Terburuk','Jeda','Kehilangan WebGL','Disalin','Salin teks di bawah','Diatur ulang','Bingkai','ms'],
  };
  const $ = id => document.getElementById(id);
  const toggle = $('fps-toggle'), panel = $('fps-settings'), hud = $('scene-fps');
  const local = $('fps-local'), feedback = $('fps-feedback');
  const language = () => text[window.NomadLocale.current().primary] ?? text.en;
  const startup = () => document.documentElement.dataset.tableStartup || 'flat';
  const quiet = 200;
  // Only a continuing gesture can charge the interval before a new request.
  // A requested frame is still work even if it takes longer than quiet.
  const labels = {
    ru:['Зависания','Интервал / до запроса / ожидание / рендер / очередь ввода / жест, мс','До перезагрузки','Копировать JSON','Карты / листы · буфер · текстуры / загрузки / обновления'],
    en:['Stalls','Raw gap / before request / wait / render / input queue / handler, ms','Before reload','Copy JSON','Cards / sheets · buffer · textures / loads / upgrades'],
    es:['Bloqueos','Intervalo / antes de solicitar / espera / render / cola de entrada / gesto, ms','Antes de recargar','Copiar JSON','Tarjetas / hojas · búfer · texturas / cargas / mejoras'],
    id:['Macet','Jarak / sebelum permintaan / tunggu / render / antrean input / gestur, ms','Sebelum muat ulang','Salin JSON','Kartu / lembar · buffer · tekstur / pemuatan / peningkatan'],
  };
  const words = () => labels[window.NomadLocale.current().primary] ?? labels.en;
  const version = () => window.NOMAD_BUILD?.version ?? window.NOMAD_CONTENT.version;
  const journalKey = key+'.stall.1';
  // The most recent slow frame can predate a GPU reset by minutes. Keep
  // lifecycle evidence separately, even when no >100 ms frame was recorded.
  const lifecycleKey = key+'.lifecycle.1';
  // Startup can finish before the user enables FPS. Keep only the first
  // reason in this document, including after a successful manual retry.
  let firstFallback, firstPhase;
  window.nomadRecordFallback = (reason, phase) => {
    if (firstFallback || !['requested','interrupted-3d','bootstrap-timeout','startup-timeout',
      'book-timeout','book-mesh','module','renderer','scene','context','context-lost','draw'].includes(reason) ||
      !['bootstrap','module','renderer','scene','book'].includes(phase)) return;
    firstFallback = reason;
    firstPhase = phase;
    updateBootReason();
  };
  function updateBootReason() {
    if(!firstFallback || firstFallback==='requested' || !hud?.dataset)return;
    const translate=window.NomadLocale?.t;
    const previous=startup()==='webgl' && firstFallback!=='book-mesh';
    hud.dataset.bootError=[previous && translate?.('boot.previous'),translate?.('boot.'+firstFallback),
      firstFallback,firstPhase!==firstFallback&&firstPhase].filter(Boolean).join(' · ');
  }
  const graphicsMode = () => startup() === 'webgl' && document.getElementById('table-viewport')?.dataset.renderer === 'webgpu' ? 'webgpu' : startup();
  const exportInfo = () => ({
    packageId:window.NOMAD_BUILD?.packageId,
    channel:window.NOMAD_BUILD?.channel,
    api:graphicsMode(), firstFallback, firstPhase
  });
  const transitions = ['map-checked','map-repaired','map-check-failed','forced-gl','no-gpu','gpu-init-failed','try-gpu','try-gl','gpu-timeout','gpu-failed','start','hidden','visible','pagehide','pageshow','lost','restored','flat','webgl','webgpu','error','rejection'];
  let lifecycle = [];
  function lifecycleEvent(kind) {
    if (!window.NomadSceneFPS || !transitions.includes(kind)) return;
    const item = {kind,ms:Math.round(performance.now())};
    if (kind==='start') {
      const type=performance.getEntriesByType('navigation')[0]?.type;
      item.navigation=['navigate','reload','back_forward'].includes(type)?type:'unknown';
    }
    if (lifecycle.at(-1)?.kind===kind && kind!=='start') return;
    lifecycle.push(item);
    window.NomadDiagnostics?.mark(kind);
    lifecycle=lifecycle.slice(-16);
    try { sessionStorage.setItem(lifecycleKey,JSON.stringify({version:version(),lifecycle})); } catch {}
  }
  function loadLifecycle() {
    try {
      const raw=sessionStorage.getItem(lifecycleKey);
      if (!raw || raw.length>4096) return;
      const data=JSON.parse(raw);
      if (data.version===version() && Array.isArray(data.lifecycle))
        lifecycle=data.lifecycle.slice(-16).filter(e=>transitions.includes(e?.kind) && Number.isFinite(e.ms))
          .map(({kind,ms,navigation})=>({kind,ms,navigation:['navigate','reload','back_forward'].includes(navigation)?navigation:undefined}));
    } catch {}
  }
  const codes = new Set(('frame input idle hidden resume start lost restored reset flat webgl webgpu pending unknown wheel pointerdown pointermove pointerup pointercancel touch mouse pen pan orbit pinch card drag pending journal-path map-cord growth-step scene-fold plant-place object-move object-resize tab desk free map book paper article periodic tree pocket intro collection salt touch-camera wait-release mouse-roll map-cord-done book-extract book-press grid-article card-drag plant-drag move resize rotate lostpointercapture').split(' '));
  const code = value => codes.has(value) ? value : 'unknown';
  const stages=['objects','map','book','textures','compile','canopy','draw','copy','callbacks'];
  const objects=['map','book','cards','sheets','plants'];
  const counts={
    ru:['События','Инциденты'], en:['Events','Incidents'],
    es:['Eventos','Incidentes'], id:['Peristiwa','Insiden'],
  };
  function createJournal() {
    let incidents=0, anchor, phase, tick, times, first, copied;
    const seen=new Set();
    function begin() {
      start=tick=performance.now();
      phase='objects';
      times={objects:0,map:0,book:0,textures:0,compile:0,canopy:0,draw:0,copy:0,callbacks:0};
    }
    // A single monotonic cursor assigns each interval to exactly one stage.
    function stage(next,now=performance.now()) {
      if (!times) return;
      times[phase]+=now-tick;
      tick=now;
      phase=next;
    }
    function visible(map,book,cards,sheets,plants,copy) {
      copied=copy;
      const flags=[map,book,cards,sheets,plants];
      for (let i=0;i<flags.length;i++) if (flags[i] && !seen.has(objects[i])) {
        seen.add(objects[i]);
        (first??=[]).push(objects[i]);
      }
    }
    function countText() {
      const t=counts[window.NomadLocale.current().primary]??counts.en;
      return t[0]+' >100 ms ×'+total+' · '+t[1]+' ×'+incidents;
    }
    const history = new Array(48), worst = [];
    let cursor=0, pending=[], saveTimer, latest, previous, total=0;
    let lastPresented, lastGap, moving=false, continued=false, moved=false;
    let start, inputAt, inputMode, pointer, loads=0, upgrades=0, state, boundary='start';
    const round = n => Math.round(n*10)/10;
    // Only accept the scalar fields produced here, even after storage was edited.
    const fields = 'n ms gap rawGap beforeRequest work wait render queue handler zoom cards sheets width height textures textureMiB peakMiB loads upgrades incident related variant depthPass overview calls triangles programs programDelta'.split(' ');
    const tokens = 'kind mode scene gesture pointer boundary'.split(' ');
    function clean(row) {
      const result = {};
      for (const k of fields) if (Number.isFinite(row?.[k])) result[k]=row[k];
      for (const k of tokens) if (row?.[k]) result[k]=code(row[k]);
      if (row?.stages) result.stages=Object.fromEntries(stages.map(k=>[k,Number.isFinite(row.stages[k])?row.stages[k]:0]));
      if (Array.isArray(row?.first)) result.first=objects.filter(k=>row.first.includes(k));
      if (typeof row?.active==='boolean') result.active=row.active;
      for (const k of ['gestureActive','continuous']) if (typeof row?.[k]==='boolean') result[k]=row[k];
      if (typeof row?.copied==='boolean') result.copied=row.copied;
      return result;
    }
    try {
      const raw=sessionStorage.getItem(journalKey);
      if (raw && raw.length<8192) {
        const data=JSON.parse(raw);
        if (data.version===version() && data.event?.ms>100 && Array.isArray(data.before) && Array.isArray(data.after))
          previous={event:clean(data.event),before:data.before.slice(-2).map(clean),after:data.after.slice(0,2).map(clean)};
      }
    } catch {}
    function scheduleSave() {
      if (saveTimer || !latest) return;
      saveTimer=setTimeout(()=>{
        saveTimer=undefined;
        try { sessionStorage.setItem(journalKey,JSON.stringify({version:version(),...latest})); } catch {}
      },500);
    }
    function cancelSave() {
      clearTimeout(saveTimer);
      saveTimer=undefined;
    }
    function recent(count) {
      const result=[];
      for(let i=Math.min(count,cursor);i>0;i--) result.push(history[(cursor-i)%history.length]);
      return result;
    }
    function record(event, duration=0, parent) {
      event.n=cursor+1;
      if (pending.length) {
        for (const incident of pending) incident.after.push(event);
        pending=pending.filter(item=>item.after.length<2);
        scheduleSave();
      }
      if (duration>100) {
        event.ms=round(duration);
        total++;
        if (parent) {
          event.incident=parent.n;
          parent.related=(parent.related||0)+1;
          scheduleSave();
          history[cursor++%history.length]=event;
          return;
        }
        incidents++;
        event.incident=event.n;
        latest={before:recent(2),event,after:[]};
        pending.push(latest);
        worst.push(latest);
        worst.sort((a,b)=>b.event.ms-a.event.ms);
        worst.length=Math.min(3,worst.length);
        scheduleSave();
      }
      history[cursor++%history.length]=event;
    }
    function mark(kind) {
      // A late idle timer can run after input but before its invalidation.
      const pendingMove=kind==='idle' && moved && performance.now()-inputAt<=quiet;
      start=state=anchor=times=first=copied=undefined;
      if (!pendingMove) inputAt=undefined;
      loads=upgrades=0;
      if (kind!=='idle') lastPresented=undefined;
      continued=false;
      if (!pendingMove) moving=moved=false;
      boundary=kind;
      record({kind,mode:code(graphicsMode())});
    }
    function input(event, mode, began, scene, zoom) {
      if(document.hidden) return;
      const now=performance.now(), stamp=event.timeStamp;
      const queue=stamp>0 && stamp<=began ? began-stamp : 0;
      inputAt=now;
      pointer=code(event.pointerType||event.type);
      inputMode=code(mode||event.type);
      if (inputMode==='pinch' || event.type==='wheel')
        window.NomadDiagnostics?.gesture(inputMode,zoom);
      // timedInput also passes the previous mode on release. The event
      // type takes precedence so a stale pan label cannot charge idle time.
      if (['pointerup','pointercancel','lostpointercapture','pointerdown'].includes(event.type)) {
        moving=continued=moved=false;
      }
      if (event.type==='wheel' || event.type==='pointermove') {
        moving=event.type==='wheel' || Boolean(mode && mode!=='pending');
        moved=moving;
        if (!moving) continued=false;
      }
      // Merge only queued input created inside the preceding slow frame.
      // Never suppress a slow handler or a delay spanning another presentation.
      const parent=anchor && stamp>=anchor.from && stamp<=anchor.end &&
        began>=anchor.end && began-anchor.end<=quiet && now-began<=100 ? anchor.event : undefined;
      record({...state,kind:'input',active:!boundary,gestureActive:moving,mode:code(graphicsMode()),scene:code(scene),zoom:round(zoom*100),
        gesture:inputMode,pointer,queue:round(queue),handler:round(now-began),boundary},Math.max(queue,now-began),parent);
    }
    function frame(now,last,requested,details) {
      const began=start??now;
      const wait=Math.max(0,began-(requested??began)), render=now-began;
      const gap=last===undefined ? 0 : now-last;
      if (state && details && (state.width!==details.width || state.height!==details.height))
        record({kind:'resize',width:details.width,height:details.height});
      const fresh=inputAt!==undefined && (requested??began)-inputAt<250;
      state=details ? {...details,scene:code(details.scene),zoom:round(details.zoom*100),loads,upgrades} : undefined;
      const rawGap=lastPresented===undefined ? undefined : now-lastPresented;
      const beforeRequest=lastPresented===undefined || requested===undefined ? undefined
        : Math.max(0,requested-lastPresented);
      const work=wait+render;
      const gestureActive=moving && fresh && moved;
      const continuous=gestureActive && continued && last!==undefined;
      const duration=continuous ? Math.max(gap,work) : work;
      continued=gestureActive;
      moved=false;
      lastPresented=now;
      if (times) {
        stage('callbacks',now);
        // Round cumulative endpoints so displayed stages still sum to render.
        let sum=0;
        for (const k of stages) {
          const before=round(sum);
          sum+=times[k];
          times[k]=round(round(sum)-before);
        }
      }
      const event={...state,kind:'frame',mode:code(graphicsMode()),active:last!==undefined,
        rawGap:rawGap===undefined ? undefined : round(rawGap),
        beforeRequest:beforeRequest===undefined ? undefined : round(beforeRequest),
        work:round(work),gestureActive,continuous,
        stages:times,first,copied,gap:round(gap),wait:round(wait),render:round(render),
        gesture:fresh?inputMode:undefined,pointer:fresh?pointer:undefined,boundary};
      record(event,duration);
      if (details) window.NomadDiagnostics?.frame(event,duration);
      // Keep the last long, uncharged in-session gap for diagnosis even
      // after it leaves the short ring. Do not persist it as an incident.
      if (gap>100 && duration<=100) lastGap=event;
      anchor=work>100 ? {from:now-work,end:now,event} : undefined;
      times=first=copied=undefined;
      boundary=start=undefined;
      loads=upgrades=0;
      return duration;
    }
    function reset() {
      clearTimeout(saveTimer);
      saveTimer=latest=previous=lastGap=undefined;
      pending=[];
      cursor=total=incidents=worst.length=0;
      seen.clear();
      history.fill(undefined);
      mark('reset');
      try {sessionStorage.removeItem(journalKey);} catch {}
    }
    function textReport() {
      if (!total && !previous) return '';
      const t=words();
      const line=({event:e,before,after})=>{
        const metrics=[e.rawGap??e.gap,e.beforeRequest,e.wait,e.render,e.queue,e.handler].map(v=>v??'-').join('/');
        const scene=[e.mode,e.scene,e.gesture,e.pointer,e.boundary==='idle'?undefined:e.boundary].filter(Boolean).join(' ');
        const sizes=[...before,e,...after].filter(r=>r.width).map(r=>r.width+'×'+r.height);
        const size=sizes.filter((v,i)=>v!==sizes[i-1]).join('→');
        const split=e.stages ? ' '+stages.map(k=>k+'='+e.stages[k]).join(' ') : '';
        return '#'+e.n+(e.related?' (+'+e.related+')':'')+' '+metrics+' '+scene+' '+(e.zoom??'-')+'% '+
          (e.cards??'-')+'/'+(e.sheets??'-')+' '+(size||'-')+' '+
          (e.textures??'-')+'/'+(e.loads??'-')+'/'+(e.upgrades??'-')+
          (e.active?' active':' idle')+(e.gestureActive?' gesture':'')+(e.continuous?' continuous':'')+(e.copied?' 2D':'')+split+(e.first?' first='+e.first.join(','):'');
      };
      return ['Nomad101 '+version()+' · '+countText(),t[1],t[4],...worst.map(line),
        ...(previous?[t[2]+' '+line(previous)]:[])].join('\n');
    }
    return {input,frame,mark,reset,textReport,cancelSave,summary:()=>total || previous ? countText()+(previous?" · "+words()[2]:"") : "",begin,stage,visible,
      texture(upgrade){if(upgrade) upgrades++;else loads++;},
      json:()=>JSON.stringify({version:version(),...exportInfo(),lifecycle,fallback:document.documentElement.dataset.fallbackReason,total,incidents,worst,latest,previous,lastGap,events:recent(48)})};
  }

  function createMeter() {
    updateBootReason();
    const journal=createJournal();
    const cells=Array.from({length:6},()=>document.createElement('span'));
    hud.replaceChildren(...cells);
    let last, requested, timer, flatFrame, lost = false, losses = 0, frames = 0;
    let elapsed = 0, head = 0, refreshed = -Infinity;
    const intervals = [], cadence = [];
    function summary() {
      const values = intervals.slice(head);
      let span = 0, count = 0, over50 = 0, over100 = 0;
      for (let i=values.length-1;i>=0;i--) {
        const ms = values[i];
        if (ms > 50) over50++;
        if (ms > 100) over100++;
        if (span < 1000) {
          const gap = cadence[head+i];
          const part = Math.min(gap,1000-span);
          span += part;
          count += part/gap;
        }
      }
      values.sort((a,b)=>a-b);
      const round = n => n === undefined ? '–' : Math.round(n*10)/10;
      return {fps:round(span ? count*1000/span : undefined),
        p95:round(values[Math.ceil(values.length*.95)-1]), worst:round(values.at(-1)),over50,over100};
    }
    function paint() {
      const t = language(), {fps,p95,worst,over50,over100} = summary();
      const mode = lost ? t[4] : startup()==='flat' ? 'DOM≈' : startup()==='pending' ? t[5] :
        graphicsMode() === 'webgpu' ? 'WebGPU' : 'WebGL2';
      const state = lost ? t[4] : startup()==='pending' ? t[5] : last===undefined ? t[3] : '';
      const idle = state===t[3] ? state+' · ' : '';
      // Bound only the overlay. Keep the original precision in reports and JSON.
      const metric = n => String(String(n).length<=6 ? n : n<999999 ? Math.round(n) : '999k+').padStart(6);
      const tally = n => n>9999 ? '10k+' : String(n).padStart(4);
      const values = ['FPS '+metric(fps), 'p95 '+metric(p95), '↑'+metric(worst)+' '+t[14],
        tally(over50)+'/'+tally(over100), (lost?'WebGL':startup()==='pending'?'':mode)+' ×'+(losses>99?'99+':losses), state];
      values.forEach((value,i)=>{ if(cells[i].textContent!==value) cells[i].textContent=value; });
      const report = 'Nomad101 '+(window.NOMAD_BUILD?.version ?? window.NOMAD_CONTENT.version)+' · '+mode+' · '+idle+fps+' FPS\n'+
        'p95 '+p95+' '+t[14]+' · '+t[7]+' '+worst+' '+t[14]+'\n'+t[8]+' >50 / >100 '+t[14]+' — '+over50+' / '+over100+
        '\n'+t[9]+' — '+losses+' · '+t[13]+' — '+frames;
      $('fps-details').textContent = report+(hud.dataset?.bootError?'\n'+hud.dataset.bootError:'');
      $('fps-incidents').textContent = journal.summary();
      refreshed = performance.now();
      return report;
    }
    function stop() {
      clearTimeout(timer);
      if (flatFrame) cancelAnimationFrame(flatFrame);
      last = requested = timer = flatFrame = undefined;
    }
    function idle() {
      timer = undefined;
      if (requested !== undefined || last === undefined) return;
      const left = quiet-(performance.now()-last);
      if (left>0) timer=setTimeout(idle,Math.ceil(left));
      else { stop(); journal.mark('idle'); paint(); }
    }
    function request() {
      if (!document.hidden && requested === undefined) {
        requested=performance.now();
        if (last!==undefined && requested-last>quiet) {
          last=undefined;
          journal.mark('idle');
        }
      }
    }
    function present(queued,details) {
      if (document.hidden || lost || startup()==='pending') { stop(); return; }
      const now=performance.now();
      const active=last!==undefined && (requested??now)-last<=quiet;
      const ms=journal.frame(now,active?last:undefined,requested,details);
      if (ms>0 && (active || ms>100)) {
        // FPS uses actual presentation cadence. The stall distribution
        // excludes unscheduled rest, even inside the 200 ms quiet window.
        const gap=active ? now-last : ms;
        intervals.push(ms);
        cadence.push(gap);
        elapsed+=gap;
        // Retain the interval straddling the left boundary, including long stalls.
        while (elapsed-cadence[head]>=10000) elapsed-=cadence[head++];
        if (head>=512) { intervals.splice(0,head); cadence.splice(0,head); head=0; }
      }

      frames++;
      last=now;
      requested=queued ? now : undefined;
      if (!timer) timer=setTimeout(idle,quiet);
      if (now-refreshed>=250 || frames===1) paint();
    }
    function flat() {
      if (startup()!=='flat' || flatFrame || document.hidden) return;
      request();
      flatFrame=requestAnimationFrame(()=>{
        flatFrame=undefined;
        if (startup()==='flat') present(false);
      });
    }
    function context(value) {
      lifecycleEvent(value?'lost':'restored');
      if (value && !lost) losses++;
      journal.mark(value?'lost':'restored');
      lost=value;
      stop();
      paint();
    }
    function reset() {
      lifecycle=[];
      try {sessionStorage.removeItem(lifecycleKey);} catch {}
      stop();
      journal.reset();
      intervals.length=cadence.length=head=elapsed=losses=frames=0;
      paint();
    }
    function transition() {
      updateBootReason();
      journal.mark(document.hidden?'hidden':'resume');
      stop();
      if (startup()!=='webgl') lost=false;
      paint();
    }
    return {graphicsEvent:lifecycleEvent,journal,request,present,flat,context,reset,stop,paint,transition};
  }
  function translate() {
    updateBootReason();
    const t=language();
    toggle.nextElementSibling.textContent=t[0];
    const historyLink=$('fps-history');
    if (historyLink) historyLink.textContent=({ru:'Журнал запусков',es:'Registro de sesiones',id:'Riwayat sesi'})[window.NomadLocale.current().primary] || 'Session log';
    $('fps-reset').textContent=t[1];
    $('fps-copy').textContent=t[2];
    $('fps-description').textContent=t[6];
    local.setAttribute('aria-label',t[0]);
    window.NomadSceneFPS?.paint();
  }
  const observer=new MutationObserver(()=>{
    lifecycleEvent(graphicsMode());
    window.NomadSceneFPS?.transition();
  });
  function enable(on) {
    window.NomadDiagnostics?.enable(on);
    window.NomadSceneFPS?.stop();
    window.NomadSceneFPS?.journal.cancelSave();
    observer.disconnect();
    toggle.checked=on;
    hud.hidden=panel.querySelector('div').hidden=!on;
    feedback.textContent='';
    local.hidden=true;
    window.NomadSceneFPS=on ? createMeter() : undefined;
    if(on) {
      loadLifecycle();
      lifecycleEvent('start');
      observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-table-startup']});
      window.NomadSceneFPS.paint();
    }
  }
  toggle.addEventListener('change',()=>{
    enable(toggle.checked);
    try { localStorage.setItem(key,toggle.checked?'1':'0'); } catch {}
    const url=new URL(location.href);
    if (url.searchParams.has('fps')) {
      url.searchParams.delete('fps');
      try { history.replaceState(history.state,'',url); } catch {}
    }
  });
  $('fps-reset').addEventListener('click',()=>{
    window.NomadSceneFPS?.reset();
    local.hidden=true;
    feedback.textContent=language()[12];
  });
  $('fps-copy').addEventListener('click',()=>copy(false));
  async function copy(json) {
    const meter=window.NomadSceneFPS;
    if (!meter) return;
    const metadata=Object.entries(exportInfo()).filter(([,value])=>value).map(([key,value])=>key+'='+value).join(' · ');
    const report=json ? meter.journal.json() : [meter.paint(),metadata,meter.journal.textReport()].filter(Boolean).join('\n');
    if (!report) return;
    local.hidden=true;
    try {
      await navigator.clipboard.writeText(report);
      feedback.textContent=language()[10];
    } catch {
      local.value=report;
      local.hidden=false;
      local.focus();
      local.select();
      feedback.textContent=language()[11];
    }
  }
  document.addEventListener('nomad-languages-apply',translate);
  document.addEventListener('visibilitychange',()=>{
    lifecycleEvent(document.hidden?'hidden':'visible');
    window.NomadSceneFPS?.transition();
  });
  window.addEventListener('pagehide',()=>{lifecycleEvent('pagehide');window.NomadSceneFPS?.stop();});
  window.addEventListener('pageshow',()=>lifecycleEvent('pageshow'));
  window.addEventListener('error',()=>lifecycleEvent('error'));
  window.addEventListener('unhandledrejection',()=>lifecycleEvent('rejection'));
  window.addEventListener('storage',event=>{if(event.key==='nomad101.locale.v1')translate();});
  translate();
  let active=new URLSearchParams(location.search).get('fps');
  if (active===null) try { active=localStorage.getItem(key); } catch {}
  enable(active==='1');
})();
