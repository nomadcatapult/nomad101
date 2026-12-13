'use strict';

(() => {
  const key = 'nomad101.table.fps.v1';
  const text = {
    ru:['Диагностика FPS','Сбросить','Копировать','Простой','Потеря WebGL','Запуск','Кадры сцены за 1 с. Интервалы за 10 активных секунд, мс. DOM ≈ обновления плоского стола.','Худший','Паузы','Потери WebGL','Скопировано','Скопируй текст ниже','Сброшено','Кадров','мс'],
    en:['FPS diagnostics','Reset','Copy','Idle','WebGL lost','Starting','Scene frames per second. Intervals over 10 active seconds, in ms. DOM ≈ flat table updates.','Worst','Pauses','WebGL losses','Copied','Copy the text below','Reset complete','Frames','ms'],
    es:['Diagnóstico de FPS','Reiniciar','Copiar','Inactivo','WebGL perdido','Inicio','Fotogramas por segundo. Intervalos de 10 segundos activos en ms. DOM ≈ cambios de la mesa plana.','Peor','Pausas','Pérdidas de WebGL','Copiado','Copia el texto de abajo','Reiniciado','Fotogramas','ms'],
    id:['Diagnostik FPS','Atur ulang','Salin','Diam','WebGL hilang','Memulai','Bingkai per detik. Interval selama 10 detik aktif dalam ms. DOM ≈ pembaruan meja datar.','Terburuk','Jeda','Kehilangan WebGL','Disalin','Salin teks di bawah','Diatur ulang','Bingkai','ms'],
  };
  const $ = id => document.getElementById(id);
  const toggle = $('fps-toggle'), panel = $('fps-settings'), hud = $('scene-fps');
  const local = $('fps-local'), feedback = $('fps-feedback');
  const language = () => text[window.NomadLocale.current().primary] ?? text.en;
  const startup = () => document.documentElement.dataset.tableStartup || 'flat';
  const quiet = 200;
  // Active time is the sum of intervals between adjacent presentations.
  // A requested frame is still work even if it takes longer than quiet.
  function createMeter() {
    let last, requested, timer, flatFrame, lost = false, losses = 0, frames = 0;
    let elapsed = 0, head = 0, refreshed = -Infinity;
    const intervals = [];
    function summary() {
      const values = intervals.slice(head);
      let span = 0, count = 0, over50 = 0, over100 = 0;
      for (let i=values.length-1;i>=0;i--) {
        const ms = values[i];
        if (ms > 50) over50++;
        if (ms > 100) over100++;
        if (span < 1000) {
          const part = Math.min(ms,1000-span);
          span += part;
          count += part/ms;
        }
      }
      values.sort((a,b)=>a-b);
      const round = n => n === undefined ? '–' : Math.round(n*10)/10;
      return {fps:round(span ? count*1000/span : undefined),
        p95:round(values[Math.ceil(values.length*.95)-1]), worst:round(values.at(-1)),over50,over100};
    }
    function paint() {
      const t = language(), {fps,p95,worst,over50,over100} = summary();
      const mode = lost ? t[4] : startup()==='flat' ? 'DOM≈' : startup()==='pending' ? t[5] : 'WebGL2';
      const idle = last === undefined && !lost && startup()!=='pending' ? t[3]+' · ' : '';
      hud.textContent = idle+fps+' FPS · p95 '+p95+' · ↑'+worst+' '+t[14]+' · '+over50+'/'+over100+' · '+mode+' ×'+losses;
      const report = 'Nomad101 '+(window.NOMAD_BUILD?.version ?? window.NOMAD_CONTENT.version)+' · '+mode+' · '+idle+fps+' FPS\n'+
        'p95 '+p95+' '+t[14]+' · '+t[7]+' '+worst+' '+t[14]+'\n'+t[8]+' >50 / >100 '+t[14]+' — '+over50+' / '+over100+
        '\n'+t[9]+' — '+losses+' · '+t[13]+' — '+frames;
      $('fps-details').textContent = report;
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
      else { stop(); paint(); }
    }
    function request() {
      if (!document.hidden && requested === undefined) requested=performance.now();
    }
    function present(queued) {
      if (document.hidden || lost || startup()==='pending') { stop(); return; }
      const now=performance.now();
      if (last!==undefined && (requested ?? now)-last<=quiet && now>last) {
        const ms=now-last;
        intervals.push(ms);
        elapsed+=ms;
        // Retain the interval straddling the left boundary, including long stalls.
        while (elapsed-intervals[head]>=10000) elapsed-=intervals[head++];
        if (head>=512) { intervals.splice(0,head); head=0; }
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
      if (value && !lost) losses++;
      lost=value;
      stop();
      paint();
    }
    function reset() {
      stop();
      intervals.length=head=elapsed=losses=frames=0;
      paint();
    }
    function transition() {
      stop();
      if (startup()!=='webgl') lost=false;
      paint();
    }
    return {request,present,flat,context,reset,stop,paint,transition};
  }
  function translate() {
    const t=language();
    toggle.nextElementSibling.textContent=t[0];
    $('fps-reset').textContent=t[1];
    $('fps-copy').textContent=t[2];
    $('fps-description').textContent=t[6];
    local.setAttribute('aria-label',t[0]);
    window.NomadSceneFPS?.paint();
  }
  const observer=new MutationObserver(()=>window.NomadSceneFPS?.transition());
  function enable(on) {
    window.NomadSceneFPS?.stop();
    observer.disconnect();
    toggle.checked=on;
    hud.hidden=panel.querySelector('div').hidden=!on;
    feedback.textContent='';
    local.hidden=true;
    window.NomadSceneFPS=on ? createMeter() : undefined;
    if(on) {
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
  $('fps-copy').addEventListener('click',async()=>{
    const report=window.NomadSceneFPS?.paint();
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
  });
  document.addEventListener('nomad-languages-apply',translate);
  document.addEventListener('visibilitychange',()=>window.NomadSceneFPS?.transition());
  window.addEventListener('pagehide',()=>window.NomadSceneFPS?.stop());
  window.addEventListener('storage',event=>{if(event.key==='nomad101.locale.v1')translate();});
  translate();
  let active=new URLSearchParams(location.search).get('fps');
  if (active===null) try { active=localStorage.getItem(key); } catch {}
  enable(active==='1');
})();
