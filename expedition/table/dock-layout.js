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

  const words = {
    ru: ['К карте', 'Ест.', 'Зан.', 'Ареал'],
    en: ['Return to map', 'Native', 'Introduced', 'Range'],
    id: ['Kembali ke peta', 'Asli', 'Introduksi', 'Sebaran'],
    es: ['Volver al mapa', 'Nativo', 'Introduc.', 'Área'],
  };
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
  const cardMap = makeMapLink();
  centerMap.className = 'dock-center-map';
  cardMap.className = 'dock-card-map';
  dock.insertBefore(mapRow, mapTools);
  mapRow.append(mapCommands, mapLayers);
  mapCommands.append(centerMap, mapActions);
  mapLayers.append(range, mapTools);
  selection.append(cardMap);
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

  function measureRail() {
    if (!rail.clientWidth) return;
    const end = rail.scrollWidth - rail.clientWidth;
    navigation.toggleAttribute('data-dock-overflow', end > 1);
    rail.toggleAttribute('data-dock-more-before', rail.scrollLeft > 1);
    rail.toggleAttribute('data-dock-more-after', end - rail.scrollLeft > 1);

  }

  rail.addEventListener('scroll',measureRail,{passive:true});
  new ResizeObserver(measureRail).observe(rail);

  const tooltipScope = '#dock-navigation button, #selection-bar button, .dock-map-row button';
  function updateHint(button) {
    if (button === mine) {
      const mineLabel = `${mineCaption.textContent.trim()} (${mineCount.textContent.trim()})`;
      if (mine.getAttribute('aria-label') !== mineLabel) mine.setAttribute('aria-label', mineLabel);
    }
    const label = button.getAttribute('aria-label') || button.querySelector('.tool-caption, [data-l10n], span:not(.tool-icon)')?.textContent.trim()
      || button.textContent.trim() || button.getAttribute('title');
    if (label && button.dataset.dockHint !== label) button.dataset.dockHint = label;
  }

  function refreshCopy() {
    const locale = window.NomadLocale;
    const language = locale?.current().primary ?? document.documentElement.lang;
    const [returnToMap, native, introduced, modeled] = words[language] ?? words.ru;
    if (locale) settings.setAttribute('aria-label',locale.t('settings.title'));
    for (const button of [centerMap, cardMap]) button.setAttribute('aria-label', returnToMap);
    for (const [selector, caption] of [['[data-layer="native"]', native], ['[data-layer="introduced"]', introduced], ['[data-modeled-toggle]', modeled]]) {
      const button = range.querySelector(selector);
      if (button) button.dataset.dockShort = caption;
    }
    for (const button of dock.querySelectorAll(tooltipScope)) updateHint(button);
  }

  new MutationObserver(records => {
    for (const record of records) {
      const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      const button = element?.closest(tooltipScope);
      if (button) updateHint(button);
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
  const salt = document.getElementById('salt-context');
  const memory = document.getElementById('table-memory');
  const status = document.getElementById('table-dock-status');
  const originalMapLabel = () => mapLink.querySelector('.tool-caption').textContent.trim();
  const group = document.createElement('div');
  group.className = 'dock-paper-actions';
  bar.insertBefore(group,bar.querySelector('[data-collapse]'));
  const reference = document.createElement('a');
  const depth = document.createElement('select');
  group.append(depth,reference);
  let currentDepth;
  depth.onchange = () => currentDepth?.run(depth.value);
  dock.bindPaper = sheet => {
    const actions = sheet?.actions || [];
    const ref = actions.find(a => a.key === 'reference');
    const href = ref?.href || sheet?.element.querySelector('[data-paper-control="reference"]')?.href;
    reference.hidden = !href || Boolean(sheet?.element.querySelector('.paper-bookmark'));
    if (href && (reference.href !== href || reference.lang !== document.documentElement.lang)) {
      reference.lang = document.documentElement.lang;
      reference.href = href;
      reference.textContent = window.NomadLocale.t('reader.print') + ' ↗';
      reference.setAttribute('aria-label',ref?.label || window.NomadLocale.t('reader.reference'));
    }
    currentDepth = actions.find(a => a.key === 'depth' && a.options.length);
    depth.hidden = !currentDepth;
    if (currentDepth) {
      const options = currentDepth.options;
      const signature = JSON.stringify(options);
      if (signature !== depth.dataset.options) {
        depth.replaceChildren(...options.map(o => new Option(o.label,o.value)));
        depth.dataset.options = signature;
      }
      depth.setAttribute('aria-label',currentDepth.label || options[0].label);
      depth.value = currentDepth.value;
      depth.disabled = currentDepth.disabled;
    }
    group.hidden = !href && !currentDepth;
  };
  dock.bindPaper();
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
    const contexts = [
      ['plant',plant,!plant.hidden],
      ['book',book,book && !book.hidden],
      ['salt',salt,!salt.hidden && (!reading || scene === 'salt')],
      ['map',mapRow,!mapTools.hidden],
      [reading ? 'paper' : 'card',bar,!bar.hidden && !['periodic','map'].includes(scene)]
    ];
    const [name,active] = contexts.find(c => c[2]) || [scene === 'periodic' ? 'periodic' : 'idle'];
    if (dock.dataset.context !== name) {
      dock.dataset.context = name;
      overflowHint.textContent = '';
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
    returnCard.hidden = originalReturn.hidden || bar.hidden;
    setLabel(returnCard,originalReturn.getAttribute('aria-label'));
    const target = active === bar ? (reading ? bar : selection) : mapCommands;
    rangeAction.hidden = !cameraAction || cameraAction.hidden || ![bar,mapRow].includes(active);
    if (target !== rangeAction.parentElement) target.append(rangeAction);
    rangeAction.classList.toggle('is-return',target === mapCommands);
    setLabel(rangeAction,cameraAction?.textContent);
    if (closed) overflowHint.textContent = '';
    for (const child of dock.children) {
      if (child === handle) continue;
      const terrain = dock.hasAttribute('data-terrain-dock');
      const blocked = child.id === 'terrain-dock' ? !terrain : terrain || closed || child.hasAttribute('data-dock-away');
      if (blocked && child.contains(document.activeElement)) {
        (terrain ? dock.querySelector('#terrain-dock button:not([hidden])') || handle : closed ? handle : navigation.querySelector('[aria-pressed="true"]') || settings).focus({preventScroll:true});
      }
      if (child.inert !== blocked) child.inert = blocked;
    }
    dock.toggleAttribute('data-notice',Boolean(status.textContent || memory.textContent));
  }
  const changes = new MutationObserver(records => {
    if (records.some(r => r.type !== 'attributes' || r.oldValue !== r.target.getAttribute(r.attributeName))) reconcile();
  });
  changes.observe(dock,{attributes:true,attributeFilter:['class','data-book-selected','data-terrain-dock'],attributeOldValue:true});
  changes.observe(viewport,{attributes:true,attributeFilter:['data-view']});
  for (const el of [bar,plant,salt,mapTools,originalReturn,bar.querySelector('[data-collapse]'),mapActions]) {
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
  rangeAction.querySelector('svg').insertAdjacentHTML('beforeend','<path class="dock-return-arrow" d="M9 4 2 11l7 7M3 11h12q6 0 6 8"/>');
  const hintTarget = event => event.target.closest('button[data-dock-hint]');
  function show(event) {
    const button = hintTarget(event);
    if (!button || button.disabled) return;
    if (event.type === 'focusin') {
      if (!button.matches(':focus-visible')) return;
      button.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    overflowHint.textContent = button.dataset.dockHint;
  }
  dock.addEventListener('focusin',show);
  dock.addEventListener('pointerover',event => {
    if (event.pointerType === 'mouse' && !hintTarget(event)?.contains(event.relatedTarget)) show(event);
  });
  dock.addEventListener('pointerdown',show);
  function clearHint(event) {
    const button = hintTarget(event);
    if (button && !button.contains(event.relatedTarget)) overflowHint.textContent = '';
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
