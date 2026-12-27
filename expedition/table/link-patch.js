'use strict';
// The normal path only creates a screen-reader link. The visible object and
// pointer picking belong to the 3D renderer. A flat table gets inline paper.
(() => {
  const surfaces = '.table-paper,.world-growth-page,.world-growth-content,.dock-paper-actions,.board-map-attribution,.periodic-board-sources,.nacl-sources,.salt-note,.module-citations,[data-paper-card]';
  const words = {
    ru: ['Открыть внешний источник?', 'Открыть страницу вне стола?', 'В новой вкладке', 'Отмена', 'На этом устройстве'],
    en: ['Open this external source?', 'Open a page outside the table?', 'Open in a new tab', 'Cancel', 'On this device'],
    es: ['¿Abrir esta fuente externa?', '¿Abrir una página fuera de la mesa?', 'Abrir en otra pestaña', 'Cancelar', 'En este dispositivo'],
    id: ['Buka sumber eksternal ini?', 'Buka halaman di luar meja?', 'Buka di tab baru', 'Batal', 'Di perangkat ini']
  };
  const table = new URL('./', location.href);
  const destinations = {
    ru:['Версия для чтения и печати','Источники по морской соли','Иллюстрация'],
    en:['Reading and print view','Sea salt sources','Illustration'],
    es:['Lectura e impresión','Fuentes sobre la sal marina','Ilustración'],
    id:['Tampilan baca dan cetak','Sumber garam laut','Ilustrasi']
  };
  const root = new URL('../../', table);
  let active;
  function dismiss() {
    const state = active;
    if (!state) return;
    active=undefined;
    state.patch?.hide();
    state.go.remove();
    if (state.source.isConnected) state.source.focus({preventScroll:true});
  }

  function show(source,url,event) {
    window.dispatchEvent(new Event('nomad:patch-open'));
    const lang=window.NomadLocale?.current().primary || document.documentElement.lang;
    const [external,local,action,cancel,offline]=words[lang] || words.en;
    const [reading,sources,image]=destinations[lang] || destinations.en;
    const same=url.origin===location.origin;
    const question=same ? local : external;
    const host=url.host || offline;
    const detail=!same ? '' : url.pathname.endsWith('/cards/sea-salt/sources.html') ? sources :
      url.pathname.endsWith('/index.html') ? reading : /\.(png|jpe?g|webp|svg)$/i.test(url.pathname) ? image :
      source.title || source.textContent.trim() || url.pathname.split('/').pop();
    const go=document.createElement('a');
    go.href=url.href;
    go.target='_blank';
    go.rel='noopener noreferrer';
    go.className='patch-access-link';
    go.lang=lang;
    go.dataset.boardInteractive='';
    go.textContent=[question,detail,host,action+' ↗'].filter(Boolean).join(' · ');
    go.setAttribute('aria-keyshortcuts','Enter Escape');
    go.setAttribute('aria-label',go.textContent+' · Esc — '+cancel);
    const patch=window.NomadSceneTools?.patch;
    active={source,go,patch};
    const point=event.detail ? {x:event.clientX,y:event.clientY} : null;
    if (patch && patch.show({source,point,question,host,detail,action,cancel,dismiss,
      confirm(){ if (active?.go===go) go.click(); }})) {
      document.body.append(go);
    } else {
      active.patch=undefined;
      go.className='patch-inline-link';
      const sheet=source.closest('.table-paper,.world-growth-page') || source.closest(surfaces);
      sheet.append(go);
      const r=source.getBoundingClientRect(), box=sheet.getBoundingClientRect();
      const x=(r.left+r.width/2-box.left)*sheet.offsetWidth/(box.width||1);
      const y=(r.top-box.top)*sheet.offsetHeight/(box.height||1);
      go.style.left=Math.max(0,Math.min(sheet.offsetWidth-go.offsetWidth,x-go.offsetWidth/2))+'px';
      go.style.top=Math.max(0,y-go.offsetHeight-6)+'px';
    }
    go.focus({preventScroll:true});
  }

  function intercept(event) {
    if(event.type==='auxclick') {
      if(event.button!==1)return;
      if(active){
        // Middle-button pan may finish on a link underneath the slip.
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    if (active) {
      event.stopImmediatePropagation();
      if (event.target!==active.go) event.preventDefault();
      // The trusted click or keyboard activation must complete before removal.
      const open=active;
      if(event.target===open.go) setTimeout(()=>{if (active===open)dismiss();},0);
      else dismiss();
      return;
    }
    const link = event.target.closest?.('a[href]');
    if (!link?.closest(surfaces)) return;
    let url;
    try { url = new URL(link.getAttribute('href'),document.baseURI); } catch {}
    const safe = url && !url.username && !url.password &&
      (['http:','https:'].includes(url.protocol) ||
       (location.protocol==='file:' && url.protocol==='file:' && !url.host &&
        url.pathname.startsWith(root.pathname) && !/%2f|%5c/i.test(url.pathname)));
    if (safe && url.origin === table.origin &&
        [table.pathname,table.pathname+'index.html'].includes(url.pathname)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (safe) show(link,url,event);
  }
  window.addEventListener('click',intercept,true);
  window.addEventListener('auxclick',intercept,true);
  window.addEventListener('nomad:topics-open',dismiss);
  window.addEventListener('pagehide',dismiss);
  window.addEventListener('keydown',event=>{
    if (!active) return;
    if (event.key==='Escape' || event.key==='Tab') {
      if(event.key==='Escape') event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    } else if ((event.key==='Enter' || event.key===' ') && !event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      active.go.click();
    }
  },true);
  for(const name of ['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend']) {
    window.addEventListener(name,event=>{
      if (!active || active.patch) return;
      event.stopImmediatePropagation();
    },{capture:true,passive:true});
  }
})();
