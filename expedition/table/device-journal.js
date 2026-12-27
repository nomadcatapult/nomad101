'use strict';
(() => {
  const ownerDigest = 'be83479a2b97fcbef502c767a86d4c4c20b7577523e8be105d032636ff25f011';
  // Set only to the reviewed production deployment in a new build.
  const service = 'https://nomad101-diag.nomadcatapult.workers.dev';
  const schema = {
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
  if (location.protocol==='http:' || window.top!==window) return;
  const panel = document.getElementById('device-journal');
  const journal = window.NomadLocalJournal;
  if (!panel || !journal) return;
  const standalone = !document.getElementById('table-settings');
  const ownerKey = 'nomad101.journal-owner.v1';
  const linkKey = 'nomad101.journal-link.v1';
  const allowed = location.origin === 'https://nomadcatapult.com' &&
    /^https:\/\/nomad101-diag\.[a-z0-9-]+\.workers\.dev$/.test(service);
  const tokenPattern = /^n101w_[A-Za-z0-9_-]{43}$/;
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const owner = () => /^[a-f0-9]{32}$/.test(get(ownerKey) || '') ? get(ownerKey) : null;
  function link() {
    if (!allowed || !owner()) return null;
    try {
      const value = JSON.parse(get(linkKey));
      return value?.owner === owner() && value.origin===service && tokenPattern.test(value.token) ? value : null;
    } catch { return null; }
  }
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
  const api = (path, token, body, signal) => fetch(service + '/v1/' + path, {
    method:'POST', credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer',
    headers:{...(token ? {Authorization:'Bearer '+token} : {}), ...(body ? {'Content-Type':'application/json'} : {})},
    body, signal
  });

  // Rebuild the envelope from allowed primitives. Never forward raw storage, DOM or errors.
  function encode(s) {
    if (!s || !/^[a-f0-9]{32}$/.test(s.id) || !Number.isInteger(s.seq) || s.seq<1 || s.seq>2147483647 ||
        !Number.isSafeInteger(s.started) || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s.version) || !Array.isArray(s.events)) return;
    const out={id:String(s.id),seq:s.seq,started:s.started,version:String(s.version),events:[]};
    if (/^[a-f0-9]{64}$/.test(s.packageId)) out.packageId=String(s.packageId);
    for (const e of s.events.slice(-20)) {
      if (!schema.kinds.includes(e?.kind) || !Number.isInteger(e.ms) || e.ms<0 || e.ms>2147483647) continue;
      const event={kind:e.kind,ms:e.ms};
      for (const k of schema.numbers) if (Number.isFinite(e[k])) event[k]=e[k];
      for (const k of schema.booleans) if (typeof e[k] === 'boolean') event[k]=e[k];
      for (const [k,values] of Object.entries(schema.enums)) if (values.includes(e[k])) event[k]=e[k];
      out.events.push(event);
    }
    const text=JSON.stringify(out);
    if (out.events.length && text.length<=16384) return text;
  }
  let sending, pairing, timer, retry=0;
  function stop() {
    clearTimeout(timer);
    sending?.abort();
    pairing?.abort();
    retry=0;
  }
  function schedule(delay=800) {
    clearTimeout(timer);
    if (journal.ownerActive && link() && navigator.onLine !== false) timer=setTimeout(flush,delay);
  }
  const incident = journal.incident;
  // Use the bounded on-device journal as a durable queue. Acknowledgements contain no event data.
  async function flush() {
    const client=link();
    if (!client || sending || !journal.ownerActive || navigator.onLine===false) return;
    const controller=new AbortController();
    sending=controller;
    const timeout=setTimeout(()=>controller.abort(),15000);
    let delay=0;
    try {
      const sessions=journal.report().sessions.slice(0,6);
      const pending=sessions.find(s=>{
        if (s.started < Date.now()-14*86400000 || client.sent?.[s.id]>=s.seq) return false;
        // A missing pagehide can be a healthy tab or a process evicted by the OS.
        // Only an explicit manual request or a recorded error authorizes upload.
        return (client.manual===s.id || s.events.some(incident)) && encode(s);
      });
      if (!pending) return;
      const response=await api('reports',client.token,encode(pending),controller.signal);
      const state=link();
      if (controller.signal.aborted || state?.token!==client.token || !journal.ownerActive) return;
      if ([401,403].includes(response.status)) {
        localStorage.removeItem(linkKey);
        window.NomadBasicReports?.sync();
        render('Передача отключена. Подключи устройство заново.');
        return;
      }
      if (response.status!==204 && ![400,413,415,422].includes(response.status)) throw Error();
      state.sent=Object.fromEntries(sessions.filter(s=>state.sent?.[s.id]).map(s=>[s.id,state.sent[s.id]]));
      state.sent[pending.id]=Math.max(state.sent[pending.id]||0,pending.seq);
      if (state.manual===pending.id) delete state.manual;
      localStorage.setItem(linkKey,JSON.stringify(state));
      feedback(response.status===204 ? 'Отчёт доставлен.' : 'Сервис отклонил отчёт. Копия осталась на устройстве.');
      retry=0;
      delay=5500;
    } catch {
      feedback('Передача отложена. Журнал остаётся в браузере.');
      delay=Math.min(900000,15000*2**Math.min(6,retry++));
    } finally {
      clearTimeout(timeout);
      sending=null;
      if (delay && link()?.token===client.token) schedule(delay);
    }
  }
  function sendLast() {
    const client=link();
    if (!standalone || !journal.ownerActive || !client) return;
    const last=journal.report().sessions[0];
    if (!last || !encode(last)) return feedback('Нет записей для отправки.');
    if (last.started<Date.now()-14*86400000) return feedback('Запуск старше 14 дней. Скопируй журнал вручную.');
    if (client.sent?.[last.id]>=last.seq) return feedback('Этот запуск уже обработан.');
    client.manual=last.id;
    localStorage.setItem(linkKey,JSON.stringify(client));
    feedback('Последний запуск в очереди. Для отправки нужна сеть.');
    schedule(0);
  }

  function feedback(text) {
    const status=panel.querySelector('[role=status]');
    if (status) status.textContent=text;
  }
  async function activate(code) {
    if (!standalone || owner() || !/^[a-f0-9]{48}$/.test(code)) return feedback('Проверь личный код.');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));
    if (hex(new Uint8Array(digest))!==ownerDigest) return feedback('Проверь личный код.');
    localStorage.setItem(ownerKey,hex(crypto.getRandomValues(new Uint8Array(16))));
    window.NomadBasicReports?.sync();
    render('Устройство добавлено. Включи запись, когда будешь готов.');
  }
  async function connect(code) {
    const id=owner();
    if (!allowed || !id || !journal.ownerActive || link() || pairing) return;
    if (!/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return feedback('Проверь одноразовый код.');
    const controller=new AbortController();
    pairing=controller;
    const timeout=setTimeout(()=>controller.abort(),15000);
    try {
      const response=await api('pair',null,JSON.stringify({code}),controller.signal);
      if (response.status!==200) return feedback('Проверь одноразовый код и подключение.');
      const {token}=await response.json();
      if (!tokenPattern.test(token) || controller.signal.aborted || id!==owner() || !journal.ownerActive || link()) return;
      localStorage.setItem(linkKey,JSON.stringify({owner:id,origin:service,token,sent:{}}));
      window.NomadBasicReports?.sync();
      render('Передача подключена.');
      schedule();
    } finally { clearTimeout(timeout); pairing=null; }
  }
  async function disconnect(forget) {
    const client=link();
    stop();
    localStorage.removeItem(linkKey);
    if (forget) {
      journal.setEnabled(false);
      journal.clear();
      localStorage.removeItem(ownerKey);
    }
    window.NomadBasicReports?.sync();
    render(forget?'Устройство отключено, локальный журнал удалён.':'Передача отключена.');
    if (!client) return;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    try {
      const res=await api('revoke',client.token,undefined,controller.signal);
      if (![204,401].includes(res.status)) throw Error();
    } catch { feedback('Передача выключена на устройстве. Отзыв ключа на сервере не подтверждён.'); }
    finally { clearTimeout(timeout); }
  }
  function render(message='') {
    const known=!!owner();
    panel.hidden=!standalone && !known;
    panel.replaceChildren();
    if (panel.hidden) return;
    function add(tag,text) {
      const el=document.createElement(tag);
      el.textContent=text;
      panel.append(el);
      return el;
    }
    function button(label,action) {
      const el=add('button',label);
      el.type='button';
      el.onclick=async()=>{
        el.disabled=true;
        try { await action(); } catch { feedback('Не удалось выполнить действие. Проверь доступ к данным сайта и сети.'); }
        finally { el.disabled=false; }
      };
    }
    function codeEntry(label,caption,action) {
      const input=add('input','');
      input.type='password';
      input.placeholder=label;
      input.setAttribute('aria-label',label);
      input.autocomplete='off';
      input.spellcheck=false;
      input.maxLength=96;
      button(caption,()=>{const value=input.value.trim(); input.value=''; return action(value);});
    }
    add('strong',known?'Журнал устройства':'Доступ разработчика');
    if (!known) {
      codeEntry('Личный код','Добавить это устройство',activate);
    } else {
      const active=journal.ownerActive;
      add('p',active?'Идёт запись последних шести запусков. Счётчик FPS не требуется.':'Запись выключена.');
      button(active?'Остановить запись':'Включить локальную запись',()=>{
        stop();
        journal.setEnabled(!active);
        render(journal.ownerActive===active?'Проверь доступ к локальным данным.':'');
        schedule();
      });
      if (link()) {
        add('p',active?'Отчёты о сбоях передаются в Cloudflare.':'Передача приостановлена до включения записи.');
        if (standalone && active) button('Отправить последний запуск',sendLast);
        button('Отключить передачу',()=>disconnect(false));
      } else if (allowed && active) {
        add('p','Отдельное подключение расширенного журнала заменит базовые отчёты. Сохранённые и новые отчёты с ошибками отправятся в Cloudflare. В них входят время, размер экрана, события и показатели графики. В активной базе они хранятся до 14 дней с запуска. Кнопка «Отключить передачу» прекратит отправку и запросит удаление записей устройства.');
        codeEntry('Одноразовый код','Разрешить передачу',connect);
      } else add('p','Расширенный журнал не передаётся.');
      if (standalone && active) {
        const summary=add('div','');
        const details=add('details','');
        const caption=document.createElement('summary');
        caption.textContent='Показать JSON';
        const report=document.createElement('textarea');
        details.append(caption,report);
        report.readOnly=true;
        report.spellcheck=false;
        report.setAttribute('aria-label','Журнал устройства JSON');
        const refresh=()=>{
          const data=journal.report();
          report.value=JSON.stringify(data,null,2);
          summary.replaceChildren();
          if (!data.sessions.length) summary.textContent='Открой стол в этом браузере для первой записи.';
          for (const s of data.sessions) {
            const line=document.createElement('article');
            const title=document.createElement('b');
            const last=s.events.at(-1);
            const issue=s.events.findLast(incident);
            const api=s.events.findLast(e=>e.api)?.api;
            const memory=s.events.findLast(e=>e.textureMiB!==undefined)?.textureMiB;
            title.textContent=new Date(s.started).toLocaleString('ru-RU')+' · '+s.version;
            const status=last.kind==='off'?'Запись остановлена':last.kind==='pagehide'||last.kind==='hidden'?'Уход со страницы':'Без отметки выхода';
            const measurements=[api,memory==null?'':'текстуры '+memory+' МиБ'].filter(Boolean);
            line.append(title,document.createElement('br'),[status,...measurements].join(' · '));
            if (issue) line.append(document.createElement('br'),'Событие '+issue.kind+' · '+issue.ms+' мс');
            line.append(document.createElement('br'),'Последнее событие '+last.kind+' · '+last.ms+' мс');
            summary.append(line);
          }
          if (data.sessions.length) summary.append('Без отметки выхода вкладка может оставаться открытой. Это не подтверждает сбой.');
        };
        refresh();
        button('Обновить записи',refresh);
        button('Скопировать журнал',async()=>{
          try { await navigator.clipboard.writeText(report.value); feedback('Журнал скопирован.'); }
          catch { details.open=true; report.focus(); report.select(); feedback('Текст выделен. Выбери «Скопировать».'); }
        });
      }
      if (!standalone) {
        const history=add('a','Открыть журнал');
        history.href='diagnostics.html';
        history.target='_blank';
        history.rel='noopener';
      }
      button('Отключить и очистить',()=>disconnect(true));
    }
    const status=add('p',message);
    status.setAttribute('role','status');
  }
  addEventListener('nomad-journal-ready',()=>schedule(0));
  addEventListener('online',()=>schedule());
  addEventListener('pageshow',()=>schedule());
  addEventListener('storage',e=>{
    if (e.key===ownerKey || e.key===linkKey || e.key==='nomad101.local-journal.v1.enabled' || e.key===null) {
      if (!link() || !journal.ownerActive) stop();
      render();
      schedule();
    }
  });
  render();
  schedule();
})();
