'use strict';

(() => {
  const dock = document.getElementById('table-toolbox');
  const navigation = document.getElementById('dock-navigation');
  const mapTools = document.getElementById('map-tools');
  const mapActions = document.getElementById('map-object-actions');
  const range = document.getElementById('range-options');
  const selection = document.getElementById('selection-actions');
  const mapLink = navigation?.querySelector('[data-flight="map"]');
  if (!dock || !mapLink || !mapTools || !mapActions || !range || !selection) return;

  const words = {ru:'К карте', en:'Return to map', id:'Kembali ke peta', es:'Volver al mapa'};
  function makeMapLink() {
    const button = document.createElement('button');
    button.type = 'button';
    button.append(mapLink.querySelector('.tool-icon').cloneNode(true));
    button.addEventListener('click', () => mapLink.click());
    return button;
  }

  const mapRow = document.createElement('div');
  mapRow.className = 'dock-map-row';
  const mapCommands = document.createElement('div');
  mapCommands.className = 'dock-map-commands';
  const mapLayers = document.createElement('div');
  mapLayers.className = 'dock-map-layers';
  const centerMap = makeMapLink();
  centerMap.className = 'dock-center-map';
  dock.insertBefore(mapRow, mapTools);
  mapRow.append(mapCommands, mapLayers);
  mapCommands.append(centerMap, mapActions);
  mapLayers.append(range, mapTools);
  dock.querySelector('[data-panel-toggle="dock"]')?.setAttribute('aria-controls',
    'book-context salt-context plant-context selection-bar map-object-actions range-options map-tools dock-navigation');

  const mine = navigation.querySelector('[data-catalog="mine"]');
  const mineCaption = mine.querySelector('.tool-caption');
  const mineCount = mine.querySelector('#my-count');
  const settings = navigation.querySelector('[data-table-settings-open]');
  const rail = navigation.querySelector('.dock-d03-rail');
  const overflowHint = document.createElement('span');
  overflowHint.className = 'dock-d03-hint';
  overflowHint.setAttribute('aria-hidden','true');
  dock.append(overflowHint);
  const deckHintText = document.createElement('span');
  deckHintText.className = 'dock-deck-hint-text';
  const hintHidden = () => dock.classList.contains('is-panel-collapsed')
    || dock.hasAttribute('data-terrain-dock') || dock.hasAttribute('data-model-dock');

  function measureRail() {
    if (!rail.clientWidth) return;
    const end = rail.scrollWidth - rail.clientWidth;
    navigation.toggleAttribute('data-dock-overflow', end > 1);
    rail.toggleAttribute('data-dock-more-before', rail.scrollLeft > 1);
    rail.toggleAttribute('data-dock-more-after', end - rail.scrollLeft > 1);

  }

  rail.addEventListener('scroll',measureRail,{passive:true});
  new ResizeObserver(measureRail).observe(rail);

  const tooltipScope = 'button';
  const inferredHints = new WeakMap();
  let hintedButton;
  function updateHint(button) {
    if (button === mine) {
      const mineLabel = `${mineCaption.textContent.trim()} (${mineCount.textContent.trim()})`;
      if (mine.getAttribute('aria-label') !== mineLabel) mine.setAttribute('aria-label', mineLabel);
    }
    const label = button.getAttribute('aria-label') || button.querySelector('.tool-caption, [data-l10n], span:not(.tool-icon)')?.textContent.trim()
      || button.textContent.trim() || button.getAttribute('title');
    const current = button.dataset.dockHint;
    // A short visible label ("Next") can have a more useful authored hint
    // ("Write on paper"). Only keep inferring hints for uncustomized buttons.
    if (current && current !== label && current !== inferredHints.get(button)) {
      if (hintedButton === button) overflowHint.textContent = current;
      return;
    }
    if (label) inferredHints.set(button,label);
    if (label && current !== label) {
      // The current action can change while the pointer stays on one button.
      if (hintedButton === button && overflowHint.textContent === button.dataset.dockHint)
        overflowHint.textContent = label;
      button.dataset.dockHint = label;
    }
  }

  function refreshCopy() {
    const locale = window.NomadLocale;
    const language = locale?.current().primary ?? document.documentElement.lang;
    const returnToMap = words[language] ?? words.ru;
    if (locale) settings.setAttribute('aria-label',locale.t('settings.title'));
    centerMap.setAttribute('aria-label', returnToMap);
    for (const button of dock.querySelectorAll(tooltipScope)) updateHint(button);
  }

  new MutationObserver(records => {
    for (const record of records) {
      const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      const button = element?.closest(tooltipScope);
      if (button) updateHint(button);
      for(const child of record.addedNodes) {
        if(child.nodeType!==Node.ELEMENT_NODE)continue;
        if(child.matches(tooltipScope))updateHint(child);
        for(const added of child.querySelectorAll(tooltipScope))updateHint(added);
      }
    }
  }).observe(dock, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['aria-label', 'title']});
  refreshCopy();
  window.NomadLocale?.subscribe(refreshCopy);
  // One owner for each action. Context selection never closes a scene object.
  const viewport = document.getElementById('table-viewport');
  const bar = selection.parentElement;
  const handle = dock.querySelector('.dock-handle');
  const fold = mapActions.querySelector('[data-map-fold]');
  const originalReturn = selection.querySelector('[data-map-return]');
  const undo = document.getElementById('undo-placement');
  const plant = document.getElementById('plant-context');
  const finish = plant.querySelector('[data-plant-finish]');
  const plantHint = plant.querySelector('[data-plant-hint]');
  const finishLabel = document.createElement('span');
  finishLabel.className='tool-caption';
  finishLabel.dataset.l10n=finish.dataset.l10n;
  finishLabel.textContent=finish.textContent;
  delete finish.dataset.l10n;
  finish.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  finish.append(finishLabel);
  finish.hidden=true;
  bar.append(finish);
  updateHint(finish);
  const salt = document.getElementById('salt-context');
  const memory = document.getElementById('table-memory');
  // Storage and recovery messages belong to the desk, independently of the selected tool.
  const desk=document.getElementById('desk-switcher');
  if(desk && memory){
    const notice=document.createElement('aside');
    notice.className='desk-notice';
    const toggle=document.createElement('button'),dismiss=document.createElement('button');
    toggle.type=dismiss.type='button';
    toggle.textContent='!';
    toggle.setAttribute('aria-controls',memory.id);
    dismiss.textContent='×';
    notice.append(toggle,memory,dismiss);
    desk.append(notice);
    memory.className='desk-notice-body';
    let timer,last;
    const show=expanded=>{
      clearTimeout(timer);
      const labels=({
        ru:['Развернуть уведомление','Свернуть уведомление','Скрыть уведомление'],
        es:['Mostrar aviso','Contraer aviso','Descartar aviso'],
        id:['Buka pemberitahuan','Ciutkan pemberitahuan','Tutup pemberitahuan']
      })[document.documentElement.lang]||['Expand notification','Collapse notification','Dismiss notification'];
      toggle.title=labels[+expanded];
      toggle.setAttribute('aria-label',toggle.title);
      toggle.setAttribute('aria-expanded',String(expanded));
      dismiss.title=labels[2];dismiss.setAttribute('aria-label',dismiss.title);
      memory.hidden=!expanded;
      dismiss.hidden=!expanded;
    };
    toggle.onclick=()=>show(memory.hidden);
    dismiss.onclick=()=>{
      clearTimeout(timer);notice.hidden=true;
      document.getElementById('desk-trigger')?.focus({preventScroll:true});
    };
    notice.addEventListener('keydown',event=>{
      if(event.key==='Escape'){show(false);toggle.focus({preventScroll:true});event.stopPropagation();}
    });
    const refresh=()=>{
      const text=memory.textContent.trim();
      if(text===last)return;
      last=text;notice.hidden=!text;
      show(!!text);
      if(text)timer=setTimeout(()=>{
        if(!notice.matches(':hover,:focus-within'))show(false);
      },8000);
    };
    new MutationObserver(refresh).observe(memory,{childList:true,characterData:true,subtree:true});
    refresh();
  }
  const status = document.getElementById('table-dock-status');
  const originalMapLabel = () => mapLink.querySelector('.tool-caption').textContent.trim();
  const returnCard = originalReturn.cloneNode(true);
  returnCard.removeAttribute('data-map-return');
  returnCard.onclick = () => originalReturn.click();
  mapCommands.append(returnCard);
  const rangeAction = document.createElement('button');
  rangeAction.type = 'button';
  rangeAction.className = 'dock-range';
  rangeAction.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3Q3 12 12 21Q21 12 12 3"/></svg>';
  let cameraAction;
  rangeAction.onclick = () => cameraAction?.click();
  const setLabel = (button,text) => {
    if (!text || button.getAttribute('aria-label') === text) return;
    button.setAttribute('aria-label',text);
    button.title = text;
    updateHint(button);
  };
  function reconcile() {
    const book = document.getElementById('book-context');
    const closed = dock.classList.contains('is-panel-collapsed');
    const scene = viewport.dataset.view;
    const packed = mapActions.dataset.state === 'folded';
    const reading = !bar.hidden && !bar.querySelector('[data-collapse]').hidden;
    // The camera may still be over the map after deselection or a reload.
    // Centering alone belongs in Places, not in a second toolbar row.
    const canReturn = !originalReturn.hidden && !bar.hidden;
    const hasMapAction = !range.hidden || !mapActions.hidden || canReturn ||
      (cameraAction && !cameraAction.hidden && !bar.querySelector('[data-kinship-back][aria-description]:not([hidden])'));
    const contexts = [
      ['book',book,book && !book.hidden],
      ['salt',salt,!salt.hidden && (!reading || scene === 'salt')],
      ['map',mapRow,!mapTools.hidden && hasMapAction],
      [reading ? 'paper' : 'card',bar,!bar.hidden && !['periodic','map'].includes(scene)]
    ];
    const planting=!plant.hidden;
    if(finish.hidden===planting)finish.hidden=!planting;
    const [name,active] = planting ? ['plant',bar] : contexts.find(c => c[2]) || [scene === 'periodic' ? 'periodic' : 'idle'];
    if (dock.dataset.context !== name) {
      dock.dataset.context = name;
      showDefaultHint();
    }
    for (const [,node] of contexts) {
      if (!node) continue;
      node.toggleAttribute('data-dock-active',node === active);
      node.toggleAttribute('data-dock-away',node !== active);
    }
    // Keep the live handler and its eligibility managed by the book.
    const store = dock.querySelector('[data-collection-store]');
    const owner = name === 'book' ? book.querySelector('.collection-book-row') : selection;
    if (store && owner && store.parentElement !== owner) owner.append(store);
    // Returning to the ponds remains available while reading the salt sheet.
    const back = dock.querySelector('[data-salt-action="back"]');
    if (name === 'paper' && back && !back.hidden && back.parentElement !== bar) bar.append(back);
    if (name !== 'paper' && back?.parentElement === bar) salt.append(back);
    setLabel(mapLink,packed && scene === 'map' ? fold.textContent : originalMapLabel());
    returnCard.hidden = !canReturn;
    setLabel(returnCard,originalReturn.getAttribute('aria-label'));
    const target = active === bar ? (reading ? bar : selection) : mapCommands;
    rangeAction.hidden = planting || Boolean(bar.querySelector('[data-kinship-back][aria-description]:not([hidden])')) || !cameraAction || cameraAction.hidden || ![bar,mapRow].includes(active) ||
      (target === mapCommands && !returnCard.hidden);
    if (target !== rangeAction.parentElement) target.append(rangeAction);
    rangeAction.classList.toggle('is-return',target === mapCommands);
    setLabel(rangeAction,cameraAction?.textContent);
    if (hintHidden() && overflowHint.firstChild) overflowHint.textContent = '';
    for (const child of dock.children) {
      if (child === handle) continue;
      const terrain = dock.hasAttribute('data-terrain-dock');
      const typing = closed && child.matches?.('#personal-editor[data-inline]:not([hidden]),#personal-builder:not([hidden])');
      const blocked = !typing && (child.id === 'terrain-dock' ? !terrain : terrain || closed || child.hasAttribute('data-dock-away'));
      if (blocked && child.contains(document.activeElement)) {
        (terrain ? dock.querySelector('#terrain-dock button:not([hidden])') || handle : closed ? handle : navigation.querySelector('[aria-pressed="true"]') || settings).focus({preventScroll:true});
      }
      if (child.inert !== blocked) child.inert = blocked;
    }
    dock.toggleAttribute('data-notice',Boolean(status.textContent || (!desk && memory.textContent)));
  }
  const changes = new MutationObserver(records => {
    if (records.some(r => r.type !== 'attributes' || r.oldValue !== r.target.getAttribute(r.attributeName))) reconcile();
  });
  changes.observe(dock,{attributes:true,attributeFilter:['class','data-book-selected','data-terrain-dock','data-model-dock'],attributeOldValue:true});
  changes.observe(viewport,{attributes:true,attributeFilter:['data-view']});
  for (const el of [bar,plant,salt,mapTools,range,originalReturn,bar.querySelector('[data-collapse]'),mapActions]) {
    changes.observe(el,{attributes:true,attributeOldValue:true,attributeFilter:['hidden','data-state']});
  }
  for (const el of [status,memory]) changes.observe(el,{childList:true,characterData:true,subtree:true});
  function connect() {
    cameraAction = document.querySelector('.camera-range');
    if (cameraAction) {
      cameraAction.setAttribute('data-dock-source','');
      cameraAction.inert = true;
      changes.observe(cameraAction,{attributes:true,attributeFilter:['hidden'],childList:true});
    }
    reconcile();
    measureRail();
  }
  if (document.readyState === 'complete') connect();
  else document.addEventListener('DOMContentLoaded',connect,{once:true});
  window.NomadLocale?.subscribe(reconcile);
  navigation.before(overflowHint);
  function showDefaultHint(){
    const deckText = !hintHidden() && plant.hidden && dock.dataset.deckHint;
    if (deckText) {
      if (deckHintText.textContent !== deckText) deckHintText.textContent = deckText;
      if (deckHintText.parentElement !== overflowHint) overflowHint.replaceChildren(deckHintText);
      return;
    }
    const text = hintHidden() ? '' : plant.hidden ? dock.dataset.kinshipHint || '' : plantHint.textContent;
    if (overflowHint.textContent !== text || deckHintText.parentElement === overflowHint)
      overflowHint.textContent = text;
  }
  // A personal pocket can share its title with several recipes. The same
  // serving information as the list is readable before extracting the card.
  let pocketHint;
  function describePocket(event){
    if(event.type==='pointerover' && event.pointerType==='touch')return;
    const slot=event.target.closest('.collection-book-pocket[data-personal-id]');
    if(!slot||slot.disabled||slot.contains(event.relatedTarget)||hintHidden())return;
    const row=window.NomadPersonal?.bookCards?.().find(item=>item.id===slot.dataset.personalId);
    if(!row)return;
    const lang=window.NomadLocale?.current().primary;
    const title=window.NomadDeskFile?.personalTitle?.(row,lang) || row.title;
    const subtitle=window.NomadPersonalCard?.subtitle?.(row);
    const pocket=window.NomadCollectionBook.labelsFor(lang).full;
    const selected=slot.getAttribute('aria-pressed')==='true';
    const number=[...slot.parentElement.querySelectorAll('.collection-book-pocket')].indexOf(slot)+1;
    const label=[pocket+' '+number,subtitle,(!subtitle||!selected)&&title].filter(Boolean).join(' · ');
    if(!label)return;
    pocketHint={slot,label};
    overflowHint.textContent=label;
  }
  function clearPocket(event){
    if(!pocketHint || pocketHint.slot.contains(event.relatedTarget))return;
    if(overflowHint.textContent===pocketHint.label)showDefaultHint();
    pocketHint=undefined;
  }
  for(const type of ['pointerover','focusin'])viewport.addEventListener(type,describePocket,true);
  for(const type of ['pointerout','focusout','pointerdown','pointercancel'])viewport.addEventListener(type,clearPocket,true);
  const contextualHint=new MutationObserver(records=>{
    if (!dock.dataset.deckHint && records.every(record => record.attributeName === 'data-deck-hint')
        && deckHintText.parentElement !== overflowHint) return;
    if(![...dock.querySelectorAll('button[data-dock-hint]:hover, button[data-dock-hint]:focus-visible')].some(button=>button.offsetWidth))
      showDefaultHint();
  });
  contextualHint.observe(plantHint,{childList:true});
  contextualHint.observe(dock,{attributes:true,attributeFilter:['data-kinship-hint','data-deck-hint']});
  rangeAction.querySelector('svg').insertAdjacentHTML('beforeend','<path class="dock-return-arrow" d="M9 4 2 11l7 7M3 11h12q6 0 6 8"/>');
  const hintTarget = event => event.target.closest('button[data-dock-hint]');
  function show(event) {
    const button = hintTarget(event);
    if (!button || hintHidden()) return;
    if (event.type === 'focusin') {
      if (!button.matches(':focus-visible')) return;
      button.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    hintedButton = button;
    overflowHint.textContent = button.dataset.dockHint;
  }
  dock.addEventListener('focusin',show);
  dock.addEventListener('pointerover',event => {
    if (event.pointerType === 'mouse' && !hintTarget(event)?.contains(event.relatedTarget)) show(event);
  });
  dock.addEventListener('pointerdown',show);
  function clearHint(event) {
    const button = hintTarget(event);
    if (button && !button.contains(event.relatedTarget)) {
      hintedButton = undefined;
      showDefaultHint();
    }
  }
  for (const type of ['pointerout','focusout','pointercancel']) dock.addEventListener(type,clearHint);
  dock.addEventListener('pointerup',event => {
    if (event.pointerType !== 'mouse') clearHint(event);
  });
  // Fixed icon order even when history becomes available.
  if (undo) settings.before(undo);
  reconcile();
  measureRail();


})();
