'use strict';
(() => {
  const prefix='nomad101.diagnostics.v1.';
  const keys=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort().reverse();
  const $=id=>document.getElementById(id);
  if (!document.currentScript.hasAttribute('data-recorder')) {
    const report=$('report'), status=$('status');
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
          status.textContent=ids.length?'Записи повреждены.':'Записей нет. Запусти стол с диагностикой FPS в этом браузере.';
          return;
        }
        report.value=JSON.stringify({schema:1,sessions},null,2);
        $('copy').disabled=false;
        status.textContent='Запусков в журнале — '+sessions.length+'. Последний запуск — '+new Date(sessions[0].started).toLocaleString('ru-RU')+'.';
      } catch { status.textContent='Браузер закрыл доступ к данным сайта.'; }
    }
    $('refresh').onclick=read;
    $('copy').onclick=async()=>{
      try { await navigator.clipboard.writeText(report.value); status.textContent='Отчёт скопирован.'; }
      catch { report.focus(); report.select(); status.textContent='Текст выделен. Выбери «Скопировать».'; }
    };
    $('clear').onclick=()=>{
      if (!confirm('Удалить журнал запусков на этом устройстве? Раскладки и заметки сохранятся.')) return;
      try { for (const id of keys()) localStorage.removeItem(id); read(); }
      catch { status.textContent='Не удалось удалить записи.'; }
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
