'use strict';

(() => {
  const $ = (query, root = document) => root.querySelector(query);
  const all = (query, root = document) => [...root.querySelectorAll(query)];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const locale = window.NomadLocale;
  const t = locale.t;
  const categoryKeys = { resource: 'category.plant', bird: 'category.bird', technology: 'category.technology', substance: 'category.substances' };
  const labelFor = type => t(categoryKeys[type]);
  const sodiumChloride = 'sodium-chloride';
  const displayTitle = article => locale.name(article)?.name ?? article.title;
  const secondaryName = article => article.formula || article.scientific || '';
  const articles = window.NOMAD_CONTENT.articles;
  const printedNames = new Map(articles.map(article => [article.id, locale.secondaryNames(article)]));
  const catalogueRoot = new URL('../../', document.currentScript.src);
  const byId = new Map(articles.map(article => [article.id, article]));
  const viewport = $('#table-viewport');
  const world = $('#table-world');
  const light = window.NomadTableLight;
  light.applyPaperDirection(world);
  const ground = $('.board-ground');
  const cardLayer = $('#card-layer');
  const paperLayer = $('#paper-layer');
  const occlusionOutline = $('.card-occlusion-outline');
  const outlineShape = $('polygon', occlusionOutline);
  const outlineCorners = [{x: -95, y: -152}, {x: 95, y: -152}, {x: 95, y: 152}, {x: -95, y: 152}];
  const plantLayer = $('#vegetation-layer');
  const tabs = $('#table-tabs');
  const journalSlider = $('[data-journal-slider]');
  const toolbox = $('#table-toolbox');
  const catalog = $('#table-catalog');
  const catalogGroup = $('#catalog-group');
  const collectionGroups = new Map(window.NOMAD_CONTENT.groups.map(group => [group.id, group]));
  const gestureHelp = $('#gesture-details');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mapRect = window.NomadMapLayout;
  const mapStation = { ...mapRect, y:mapRect.y - 145, height:mapRect.height + 360 };
  const periodicRect = {x:1440, y:1290, width:1620, height:920, bottom:.10, elevation:7.10, angle:-3};
  const periodicStation = {x:1384, y:periodicRect.y - 60, width:1996, height:1040};
  const originalDesk = { x: -535, y: -278, width: 1077, height: 544 };
  const phoneDesk = { x: -301, y: -212, width: 545, height: 440 };
  const contactsDemo = new URLSearchParams(location.search).get('layout') === 'contacts';
  const woodRect = contactsDemo ? { x: 155, y: 70, width: 392, height: 300, elevation: 24.1 } : undefined;
  const contactDesk = { x: -545, y: -368, width: 1130, height: 744 };
  const cards = [];
  const nodes = new Map();
  const pointers = new Map();
  const positionKey = contactsDemo ? 'nomad101.table.positions.contacts.v1' : 'nomad101.table.positions.v1';
  const bookOrigin = {x: -640, y: 460};
  const bookSlots = window.NomadCollectionBookLayout.slotCount;
  const placements = window.NomadCollectionPlacements.create({
    positionKey, ids:byId.keys(), slotCount:Math.ceil(articles.length / bookSlots) * bookSlots,
  });
  const progressKey = 'nomad101.collection.progress';
  const discoveryKey = 'nomad101.expedition.discovery';
  const layers = { native: true, introduced: true };
  const liftDelay = 150;
  const liftHeight = 38;
  const cardDepth = 2.8;
  const catchDelay = 100;
  const surfacePoint = window.NomadTableSurface.cardSurfacePoint;
  const cardRest = window.NomadCardRest;
  const readyMeshes = new Set();
  const fullArtwork = new Map();
  const requestedArtwork = new Set();
  const retryArtworkAfter = new Map();
  const { minZoom, maxZoom, pitchStart, orbitSide, orbitTilt, orbitRoll } = window.NomadTableCamera;
  const zoomSpan = Math.log(maxZoom / minZoom);
  const zoomRange = $('#table-zoom');
  const zoomLabel = $('#zoom-percent');
  const zoomMarks = $('.zoom-marks');
  const zoomTrack = $('.zoom-track');
  const zoomIn = $('[data-zoom-step="in"]');
  const zoomOut = $('[data-zoom-step="out"]');
  const zoomRuler = $('.zoom-ruler');
  const zoomHandle = $('.zoom-handle');
  const cameraMode = $('[data-camera-mode]');
  const touchOrbitButton = $('[data-touch-orbit]');
  const fullscreenButton = $('[data-fullscreen]');
  const mobileControls = matchMedia('(max-width: 660px), (any-pointer: coarse) and (max-height: 500px)');
  const seeds = contactsDemo ? [
    ['ornate-sunbird', -403, 26], ['sea-salt', -414, -212], ['palmyra-palm', -8, -181],
    ['coconut', 5, -156], ['foxtail-palm', 12, -138], ['papaya', 451, -169], ['butterfly-pea', -270, 267],
  ] : [
    ['ornate-sunbird', -410, 12], ['palmyra-palm', -197, 44],
    ['coconut', -114, -45], ['foxtail-palm', -21, 52],
    ['sea-salt', 186, -31], ['papaya', 386, -117], ['butterfly-pea', 388, 99],
    [sodiumChloride, 180, 294],
  ];
  const symbols = {
    desk: 'M9 5l8-2 4 15-8 2m-1-15L3 7l3 14 9-2z',
    map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
    search: 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
    random: 'M4 4h16v16H4zM8 8h.01M12 12h.01M16 16h.01',
    mine: 'M5 3h14v18l-7-4-7 4z',
    article: 'M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5',
    tree: 'M12 21V10m0 5c-5 0-8-3-8-7 5 0 8 2 8 7m0-4c0-5 3-8 8-8 0 5-3 8-8 8',
    align: 'M3 18h18M5 13l14-5M8 5h8m-3-2 3 2-3 2',
    'camera-grid': 'M4.5 4.5h15v15h-15zM12 4.5v15M4.5 12h15',
    'zoom-in': 'M15.8 15.8 21 21m-3-10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-10.5 0h6m-3-3v6',
    'zoom-out': 'M15.8 15.8 21 21m-3-10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-10.5 0h6',
    'glass-book': 'M12 6.8A9.5 9.5 0 0 0 2.6 5v13a9.5 9.5 0 0 1 9.4 1.8 9.5 9.5 0 0 1 9.4-1.8V5A9.5 9.5 0 0 0 12 6.8Zm0 0v13',
    'glass-branch': 'm6.9 17.1 4-5.8m2.9-3.8 2.6-3.2m-3.2 6 5.5 1.1M7.4 19.1a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 1 1 4.2 0Zm6.8-9.8a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 1 1 4.2 0ZM20 3a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm2 8.9a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    'glass-close': 'm10 7-5 5 5 5m-5-5h14m1-6.5v13',
    salt: 'm3 8 9-4 9 4-9 4-9-4zm0 4 9 4 9-4M3 16l9 4 9-4',
    orbit: 'M3 7h12v10H3zm12 3 6-3v10l-6-3M7 12h4m-2-2v4',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.6-11a2.6 2.6 0 1 1 4 2.2c-1 .6-1.4 1.1-1.4 2.1m0 3h.01',
    chevron: 'm9 5 7 7-7 7',
    fullscreen: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
    'fullscreen-exit': 'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5',
  };

  const tabSlotByAction = {
    article:{side:'right', row:0},
    branch:{side:'right', row:1},
    map:{side:'right', row:2},
    align:{side:'right', row:3},
  };
  const tabWidth = 42;
  const tabHeight = 32;
  function tabSlot(action) {
    const {side, row} = tabSlotByAction[action];
    return {action, side, width:tabWidth, height:tabHeight,
      x:side === 'right' ? 88 : -88 - tabWidth, y:-110 + row * 38};
  }

  let selected;
  let openPaper;
  let webglPaper;
  const journals = new Map();
  let journalHandleId;
  let foldingPaper;
  let paperFrame = 0;
  let view = 'desk';
  let gesture;
  let handledPointer;
  let stack;
  let pointer;
  let edgeFrame;
  let noticeTimer;
  let catalogMode = 'all';
  let highest = 0;
  let tableRenderer;
  let salt;
  let articleRun = 0;
  let pendingArticle;
  let returnToSalt = false;
  let bodyFrame = 0;
  let throwFlight;
  let carrySupports = [];
  let restCache;
  let artworkTimer;
  let artworkInFlight = 0;
  let tabContent = '';
  let flatView = false;
  let touchOrbit = false;
  let hideZoomForPaper = false;
  let hideZoomForMap = false;
  let hideZoomForBook = false;
  let bookCamera;
  let mappedArticle;
  let syncZoomPanel;
  let reflectionX = 26;
  let reflectionY = 28;
  let targetReflectionX = reflectionX;
  let targetReflectionY = reflectionY;
  let reflectionFrame = 0;
  let reflectionTime = 0;
  let reflectionIdle = 0;
  let previousZoom;

  function readStore(key) {
    try {
      const item = JSON.parse(localStorage.getItem(key));
      return item && typeof item === 'object' && !Array.isArray(item) ? item : {};
    } catch { return {}; }
  }

  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The desk remains usable in this session. */ }
  }

  const seen = readStore(progressKey);
  const discovery = readStore(discoveryKey);
  const camera = window.NomadTableCamera.create(world, ground, viewport, motion, showZoom);
  if (woodRect) {
    const wood = document.createElement('div');
    wood.className = 'table-wood';
    wood.setAttribute('aria-hidden', 'true');
    Object.assign(wood.style, {left: `${woodRect.x}px`, top: `${woodRect.y}px`, width: `${woodRect.width}px`,
      height: `${woodRect.height}px`, transform: `translateZ(${woodRect.elevation}px)`});
    ground.after(wood);
    $('.table-brand').removeAttribute('data-table-home');
  }
  const mapSheet = $('#map-sheet');
  const map = window.NomadTableMap.mount(mapSheet, {
    onAmed: () => navigation.open('amed'),
    onUpdate: () => tableRenderer?.invalidate(),
  });
  const mapSupport = { ...contactSurface(mapRect, 'map'), walkable: true };
  const periodicSupport = { ...contactSurface(periodicRect, 'periodic'), walkable:true };
  let activeSpecimen;
  const periodic = window.NomadPeriodicBoard.create({world, rect:periodicRect, t,
    specimens:window.NomadElementSpecimens.catalog(t), onSpecimen:showElementSpecimen,
    onBack:() => navigation.go({card:sodiumChloride})});
  light.applyPaperDirection(periodic.element, periodicRect.angle);
  let periodicVisible = false;
  let periodicData;
  periodic.element.inert = true;
  new IntersectionObserver(([entry]) => {
    periodicVisible = entry.isIntersecting;
    periodic.element.inert = !periodicVisible && view !== 'periodic';
    if (periodicVisible) loadPeriodicFacts();
  }, {root:viewport}).observe(periodic.element);
  const mapTools = $('#map-tools');
  const physics = window.NomadTablePhysics.create({ cards, fixed: card => hasOpenJournal(card.id),
    onChange: drawCards, onSettled: savePositions });
  const vegetation = window.NomadTableVegetation.mount(plantLayer);
  salt = window.NomadSaltTable?.mount({
    world, viewport, context: $('#salt-context'), camera, motion, mapRect,
    onRender: snapshot => tableRenderer?.setSalt(snapshot),
    onFocus: pin => { if (openPaper?.backToSalt && view === 'paper') foldPaper(false); openSalt(pin); },
    onArticle: () => {
      select(getCard(salt.id));
      returnToSalt = true;
      requestPaper('article');
    },
    onReturn: { carry: () => carrySalt(), attach: attachSalt, pack: () => packSalt() },
  });
  const amed = new Set(['coconut', 'sea-salt', ...window.NOMAD_CONTENT.groups
    .filter(group => group.id === 'amed' || group.id === 'amed-birds').flatMap(group => group.articleIds)]);
  const navigation = window.NomadTableNavigation.create({captureScene, showScene: showRouteScene, showOverlay: showCatalog});
  const bookMotionBounds = window.NomadCollectionBookLayout.motionFootprint(bookOrigin);
  let lastBookProgress = 0;
  let bookSlide;
  let bookSweep;
  const collectionBook = window.NomadCollectionBookController.create({
    world, dock:toolbox, origin:bookOrigin, entries:articles.length, placements,
    unproject:(point, z) => camera.toWorld(point, z),
    articleFor:id => byId.get(id), thumb, titleFor:displayTitle,
    levelFor:id => ['learned','verified'].includes(seen[id]) ? 1 : 0, t,
    onToggle:toggleCollectionBook,
    onPocketPointerDown:beginBookExtract,
    place:slot => selected && parkCard(selected, slot, 'accessible-action'),
    withdraw:id => returnFromBook(id),
    locate:id => navigation.go({card:id}),
    paint(snapshot) {
      tableRenderer?.setCollectionBook(snapshot);
      if (snapshot.open === lastBookProgress) return;
      lastBookProgress = snapshot.open;
      if (throwFlight || cards.some(card => touchesBookMotion(card))) drawCards();
    },
  });

  function applyLanguage() {
    savePositions();
    navigation.persist();
    location.reload();
  }
  document.addEventListener('nomad-languages-apply', applyLanguage);
  window.addEventListener('storage', event => { if (event.key === 'nomad101.locale.v1') applyLanguage(); });

  function thumb(id) { return `../../assets/thumbs/${id}.jpg`; }

  function scheduleArtwork() {
    clearTimeout(artworkTimer);
    if (camera.pose.zoom < 1 || !window.NomadExpeditionArticle) return;
    artworkTimer = setTimeout(promoteVisibleArtwork, 200);
  }

  function promoteVisibleArtwork() {
    if (camera.pose.zoom < 1 || artworkInFlight >= 2) return;
    const viewportRect = viewport.getBoundingClientRect();
    const centerX = (viewportRect.left + viewportRect.right) / 2;
    const centerY = (viewportRect.top + viewportRect.bottom) / 2;
    const now = performance.now();
    const visible = [];
    for (const {id} of cards) {
      if (requestedArtwork.has(id) || (retryArtworkAfter.get(id) ?? 0) > now) continue;
      const rect = nodes.get(id).getBoundingClientRect();
      if (rect.right <= viewportRect.left || rect.left >= viewportRect.right ||
          rect.bottom <= viewportRect.top || rect.top >= viewportRect.bottom) continue;
      visible.push({id, distance: Math.hypot((rect.left + rect.right) / 2 - centerX, (rect.top + rect.bottom) / 2 - centerY)});
    }
    visible.sort((a, b) => a.distance - b.distance);
    for (const {id} of visible.slice(0, 2 - artworkInFlight)) {
      requestedArtwork.add(id);
      artworkInFlight++;
      window.NomadExpeditionArticle.load(id).then(async article => {
        if (!article.images?.[0]) return;
        const url = new URL(article.images[0], catalogueRoot).href;
        if (url === new URL(thumb(id), location.href).href) return;
        const image = new Image();
        image.src = url;
        await image.decode();
        if (!nodes.has(id)) return;
        fullArtwork.set(id, url);
        $('.card-illustration img', nodes.get(id)).src = url;
        drawCards();
      }).catch(() => {
        requestedArtwork.delete(id);
        retryArtworkAfter.set(id, performance.now() + 3000);
      }).finally(() => {
        artworkInFlight--;
        scheduleArtwork();
      });
    }
  }
  function icon(name, engraved = false) {
    const path = symbols[name];
    const relief = engraved
      ? `<path d="${path}" transform="translate(0 -.55)" stroke="#443826" stroke-width="2.05" opacity=".72"/><path d="${path}" transform="translate(0 .55)" stroke="#fff8e1" opacity=".48"/>`
      : '';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${relief}<path d="${path}"/></svg>`;
  }

  function showZoom(zoom) {
    if (zoom !== previousZoom) {
      previousZoom = zoom;
      const text = `${Math.round(zoom * 100)}%`;
      const fraction = clamp(Math.log(zoom / minZoom) / zoomSpan, 0, 1);
      zoomLabel.value = text;
      zoomRange.value = Math.round(1000 * fraction);
      zoomRange.setAttribute('aria-valuetext', text);
      zoomTrack.style.setProperty('--zoom-thumb', `${(1 - fraction) * 100}%`);
      zoomIn.disabled = fraction >= 1 - 1e-8;
      zoomOut.disabled = fraction <= 1e-8;
    }
    map.setZoom(zoom);
    if (!tableRenderer && map.wantsTiles) map.tiles.update(mapFootprint());
    updateMapTools();
    if (selected) updateOcclusionOutline();
    salt?.place();
    tableRenderer?.invalidate();
    scheduleArtwork();
  }

  function setupZoomRuler() {
    const tip = t('table.autoPitch', {number: Math.round(pitchStart * 100)});
    $('#zoom-pitch-label').textContent = tip;
    for (const value of [maxZoom, 1.3, pitchStart, .24, minZoom]) {
      const tick = document.createElement('span');
      tick.style.top = `${100 * Math.log(maxZoom / value) / zoomSpan}%`;
      tick.classList.toggle('zoom-pitch-mark', value === pitchStart);
      zoomMarks.append(tick);
    }
  }

  function zoomCentered(zoom) {
    const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    camera.stop();
    camera.set(camera.anchored(camera.toWorld(center), center, zoom));
    if (!openPaper && view !== 'salt') setView('free');
  }

  function setTouchOrbit(active) {
    touchOrbit = active;
    touchOrbitButton.setAttribute('aria-pressed', String(active));
    if (!active && (gesture?.mode === 'touch-roll' || (gesture?.mode === 'orbit' && gesture.touch))) gesture = { mode: 'wait-release' };
  }

  function setupMobilePanels() {
    for (const [key, panel, label] of [[ 'zoom', zoomRuler, 'Zoom' ], [ 'dock', toolbox, 'Tools' ]]) {
      const handle = $(`[data-panel-toggle="${key}"]`, panel);
      const controls = handle.getAttribute('aria-controls').split(' ').map(id => document.getElementById(id));
      let collapsed = contactsDemo && key === 'zoom';
      const update = () => {
        const hidden = mobileControls.matches && (collapsed || (key === 'zoom' && (hideZoomForPaper || hideZoomForMap || hideZoomForBook)));
        panel.classList.toggle('is-panel-collapsed', hidden);
        handle.setAttribute('aria-expanded', String(!hidden));
        handle.setAttribute('aria-label', t(`table.${hidden ? 'expand' : 'collapse'}${label}`));
        handle.title = handle.getAttribute('aria-label');
        for (const control of controls) control.inert = hidden;
        if (hidden && key === 'zoom') setTouchOrbit(false);
      };
      handle.addEventListener('click', () => {
        collapsed = handle.getAttribute('aria-expanded') === 'true';
        if (key === 'zoom') hideZoomForPaper = hideZoomForMap = false;
        update();
      });
      if (key === 'zoom') syncZoomPanel = update;
      mobileControls.addEventListener('change', update);
      update();
    }
  }

  function setupFullscreen() {
    const root = document.documentElement;
    const enter = root.requestFullscreen || root.webkitRequestFullscreen;
    const leave = document.exitFullscreen || document.webkitExitFullscreen;
    const supported = Boolean(enter && leave && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
    const active = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const update = () => {
      const enabled = active();
      const label = t(!supported ? 'table.fullscreenUnavailable' : enabled ? 'table.exitFullscreen' : 'table.fullscreen');
      fullscreenButton.setAttribute('aria-label', label);
      fullscreenButton.setAttribute('aria-pressed', String(enabled));
      fullscreenButton.title = label;
      fullscreenButton.toggleAttribute('data-unavailable', !supported);
      fullscreenButton.firstElementChild.innerHTML = icon(enabled ? 'fullscreen-exit' : 'fullscreen', true);
    };
    fullscreenButton.addEventListener('click', async () => {
      if (!supported) { notice('Этот браузер оставляет свои панели на экране.'); return; }
      try {
        if (active()) await leave.call(document);
        else await enter.call(root);
      } catch { notice('Браузер не разрешил переключить полный экран.'); }
    });
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    update();
  }

  function setCameraMode(flat) {
    flatView = flat;
    cameraMode.dataset.cameraMode = flat ? 'flat' : 'auto';
    cameraMode.setAttribute('aria-pressed', String(flat));
    cameraMode.title = t(flat ? 'table.perspective' : 'table.topView');
    cameraMode.setAttribute('aria-label', cameraMode.title);
    setTouchOrbit(false);
    resetCameraAngle();
  }

  function dimGlass() {
    toolbox.classList.remove('is-glass-lit');
    zoomRuler.classList.remove('is-glass-lit');
  }

  function paintGlass(now) {
    reflectionFrame = 0;
    if (motion.matches) {
      reflectionTime = 0;
      dimGlass();
      return;
    }
    const settle = 1 - Math.exp(-(reflectionTime ? now - reflectionTime : 16) / 54);
    reflectionTime = now;
    const dx = targetReflectionX - reflectionX;
    const dy = targetReflectionY - reflectionY;
    reflectionX += Math.abs(dx) < .35 ? dx : dx * settle;
    reflectionY += Math.abs(dy) < .35 ? dy : dy * settle;
    toolbox.style.setProperty('--glass-light-x', `${reflectionX.toFixed(2)}%`);
    zoomRuler.style.setProperty('--glass-light-y', `${reflectionY.toFixed(2)}%`);
    if (Math.abs(dx) >= .35 || Math.abs(dy) >= .35) {
      reflectionFrame = requestAnimationFrame(paintGlass);
    } else {
      reflectionTime = 0;
      reflectionIdle = setTimeout(dimGlass, 430);
    }
  }

  function moveGlassLight(event) {
    if (!event.isPrimary || motion.matches || catalog.open || gestureHelp.open || (event.pointerType === 'touch' && event.type === 'pointermove')) return;
    targetReflectionX = clamp(event.clientX / viewport.clientWidth * 100, 0, 100);
    targetReflectionY = clamp(event.clientY / viewport.clientHeight * 100, 0, 100);
    if (!reflectionFrame) reflectionFrame = requestAnimationFrame(paintGlass);
    toolbox.classList.add('is-glass-lit');
    zoomRuler.classList.add('is-glass-lit');
    clearTimeout(reflectionIdle);
  }

  function resetCameraAngle() {
    const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    camera.stop();
    camera.set(camera.anchored(camera.toWorld(center), center, camera.pose.zoom,
      { zoomTilt: flatView ? 0 : 1, side: 0, manualPitch: 0, roll: 0 }));
  }

  function beginOrbit(id, start, touch = false) {
    const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    return { id, mode: 'orbit', start, center, origin: camera.toWorld(center), zoom: camera.pose.zoom,
      side: camera.pose.side, pitch: camera.optics.pitch, roll: camera.pose.roll, moved: false, touch };
  }

  function rollCamera(base, degrees) {
    camera.set(camera.anchored(base.origin, base.center, base.zoom, { roll: clamp(base.roll + degrees, -orbitRoll, orbitRoll) }));
    if (!openPaper && view !== 'salt') setView('free');
  }

  function orbitAngle(initial, delta, limit, snap) {
    const angle = clamp(initial + delta, -limit, limit);
    return delta && Math.abs(angle) < snap ? 0 : angle;
  }

  function turnOrbit(base, dx, dy) {
    const side = orbitAngle(base.side, -dx * .0035, orbitSide, Math.PI / 240);
    const manualPitch = orbitAngle(base.pitch, -dy * .13, orbitTilt, .75);
    camera.set(camera.anchored(base.origin, base.center, base.zoom, { side, manualPitch, zoomTilt: 0, roll: base.roll }));
    if (!openPaper && view !== 'salt') setView('free');
  }

  function toggleRange(layer) {
    if (!Object.hasOwn(layers, layer)) return;
    layers[layer] = !layers[layer];
    map.setLayer(layer, layers[layer]);
    updateDock();
  }

  function mine(id) {
    return Boolean(discovery[id] || ['seen', 'learned', 'verified'].includes(seen[id]) || placements.location(id)?.userStored);
  }
  function announceStatus() { $('#my-count').textContent = articles.filter(article => mine(article.id)).length; }

  function notice(message) {
    $('#table-status').textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $('#table-status').textContent = ''; }, 3300);
  }

  function savePositions() {
    placements.syncDesk(Object.fromEntries(cards.map(card => [card.id, [card.x, card.y, card.turn?.target.heading ?? card.angle, card.z]])));
  }

  function addCard(id, x, y, z = ++highest) {
    const article = byId.get(id);
    if (!article) return undefined;
    const card = { id, x, y, angle: 0, tiltX: 0, tiltY: 0, z, kind: article.type,
      vegetationKind: article.taxonomy?.family === 'Arecaceae' ? 'palm' : undefined };
    cards.push(card);
    highest = Math.max(highest, z);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'board-card';
    button.dataset.card = id;
    button.dataset.kind = article.type;
    button.setAttribute('aria-pressed', 'false');
    const title = displayTitle(article);
    const scientific = secondaryName(article);
    button.setAttribute('aria-label', [title, scientific].filter(Boolean).join(', '));
    button.innerHTML = `<span class="board-card-face"><span class="board-card-ribbon">${labelFor(article.type)}<span data-known aria-label="${escape(t('table.saved'))}"${mine(id) ? '' : ' hidden'}>◆</span></span>
      <span class="card-illustration"><img src="${thumb(id)}" alt="" draggable="false"></span><span class="board-card-identity">
      <span class="board-card-title" title="${escape(title)}">${escape(title)}</span>
      ${scientific ? `<small class="board-card-scientific" title="${escape(scientific)}">${escape(scientific)}</small>` : ''}</span></span>`;
    const identity = $('.board-card-title', button).parentElement;
    for (const {code, name} of printedNames.get(id)) {
      const line = document.createElement('small');
      line.className = 'board-card-subname';
      line.lang = code;
      line.textContent = name;
      identity.append(line);
    }
    button.style.setProperty('--card-ident-lines', printedNames.get(id).length + Number(Boolean(scientific)));
    cardLayer.append(button);
    nodes.set(id, button);
    return card;
  }

  function restoreCards() {
    const saved = placements.snapshot().desk;
    const loaded = new Set();
    for (const [id, point] of Object.entries(saved)) {
      if (byId.has(id) && Array.isArray(point) && point.length === 4 && point.every(Number.isFinite)) {
        addCard(id, point[0], point[1], point[3]).angle = point[2];
        loaded.add(id);
      }
    }
    for (const seed of seeds) {
      if (!loaded.has(seed[0]) && placements.location(seed[0])?.kind !== 'pocket') addCard(...seed);
    }
    savePositions();
    placements.completeCatalog();
    drawCards();
  }

  function animateBodies() {
    if (bodyFrame) return;
    bodyFrame = requestAnimationFrame(() => {
      bodyFrame = 0;
      drawCards();
    });
  }

  function settleAngles(now) {
    for (const card of cards) {
      const turn = card.turn;
      if (!turn || gesture?.caughtThrow && gesture.mode === 'pending' && gesture.card === card) continue;
      const elapsed = motion.matches ? turn.duration : Math.min(turn.duration, now - turn.start);
      applyAngles(card, turn.sample(elapsed));
      if (elapsed < turn.duration) animateBodies();
      else card.turn = undefined;
    }
  }

  function applyAngles(card, pose) {
    card.angle = pose.heading;
    card.tiltX = pose.tiltX;
    card.tiltY = pose.tiltY;
  }

  function paperFootprints() {
    const panels = [...journals.values(), openPaper?.mode === 'tree' ? openPaper : undefined, foldingPaper];
    return panels.filter(panel => panel && !panel.element.hidden).flatMap(panel => {
      const { sheetBounds, progress, compact, elevation, footprints } = panel.layout();
      if (footprints) return footprints;
      if (progress <= .001 || !sheetBounds.height) return [];
      return [{ ...sheetBounds, width: sheetBounds.width * (compact ? 1 : progress),
        height: sheetBounds.height * (compact ? progress : 1), elevation }];
    });
  }

  let stableBookSupports;
  let supportsForProgress;
  function touchesBookMotion(card) {
    return window.NomadTablePhysics.overlapsRect(card, bookMotionBounds);
  }

  function bookSupports() {
    const progress = collectionBook.snapshot.open;
    if (stableBookSupports && supportsForProgress === progress) return stableBookSupports;
    supportsForProgress = progress;
    // Fabric curvature can cross the simplified collision face by a fraction of a unit.
    stableBookSupports = window.NomadCollectionBookLayout.supportSurfaces(bookOrigin, progress)
      .map(surface => ({...surface, clearance:.52}));
    return stableBookSupports;
  }

  function tableSurfaces(sheets) {
    return [...(woodRect ? [woodRect] : []), mapRect, periodicRect, ...bookSupports(), ...sheets];
  }

  function settleStack(entries, terrain) {
    const key = JSON.stringify([terrain, entries.map(({ card, below, bearing, fixedPose }) =>
      [card.id, card.x, card.y, card.angle, bearing, fixedPose, below.map(other => other.id)])]);
    if (restCache?.key !== key) restCache = { key, result: cardRest.stack(entries, terrain.map(cardRest.rectangle)) };
    return restCache.result;
  }

  function restBlend(elapsed) {
    // Keep part of the descent visible even when an expensive frame arrives late.
    return -Math.expm1(-clamp(elapsed, 0, 32) / 53);
  }

  function easeRest(card, rest, supports, depth, now) {
    const previous = card.visualRest;
    let { tiltX, tiltY } = rest;
    const blend = restBlend(now - (previous?.now ?? now));
    if (!motion.matches && previous && Math.abs(previous.tiltX - tiltX) + Math.abs(previous.tiltY - tiltY) >= .055) {
      tiltX = previous.tiltX + (tiltX - previous.tiltX) * blend;
      tiltY = previous.tiltY + (tiltY - previous.tiltY) * blend;
      animateBodies();
    }
    const minimum = cardRest.minimum(card, supports, depth, tiltX, tiltY);
    const movingBook = collectionBook.snapshot.animating && touchesBookMotion(card)
      || bookSlide?.moves.some(move => move.card === card);
    const settling = !motion.matches && (previous?.settling || movingBook) && previous?.elevation - minimum > .05;
    const elevation = settling ? previous.elevation + (minimum - previous.elevation) * blend : minimum;
    if (settling) animateBodies();
    const pose = { tiltX, tiltY, elevation };
    card.visualRest = { ...pose, now, settling };
    return pose;
  }

  function heldPose(drag) {
    return { elevation: drag.elevation, tiltX: drag.card.tiltX, tiltY: drag.card.tiltY };
  }

  function coveringPull(drag, face) {
    if (drag.raised || !drag.coverPoses.size) return false;
    face ??= cardRest.face(drag.card, heldPose(drag));
    for (const [upper, pose] of drag.coverPoses) {
      if (cardRest.overlapRise(cardRest.underside(upper, pose, cardDepth), face) !== undefined) return true;
    }
    return false;
  }

  function coverResponse(card, original, lowerFaces, now, visual) {
    const base = cardRest.underside(card, original, cardDepth);
    const lift = Math.max(0, ...lowerFaces.map(face => cardRest.overlapRise(base, face) ?? 0));
    const minimum = original.elevation + lift;
    const previous = card.visualRest;
    if (!visual || motion.matches || !previous || previous.elevation - minimum <= .05) return { ...original, elevation: minimum };
    const blend = restBlend(now - previous.now);
    animateBodies();
    return { ...original, elevation: previous.elevation + (minimum - previous.elevation) * blend };
  }

  function arrangeBoards(order, now, visual = true) {
    const beneath = new Map();
    const covered = new Set();
    const sheets = paperFootprints();
    const terrain = tableSurfaces(sheets);
    const surfaces = terrain.map(cardRest.rectangle);
    const dragging = gesture?.mode === 'card' ? gesture.card : undefined;
    const airborne = gesture?.mode === 'card' && gesture.raised ? gesture.card : undefined;
    const heldFace = dragging && order.includes(dragging) && !gesture.raised && cardRest.face(dragging, heldPose(gesture));
    const shielding = heldFace && coveringPull(gesture, heldFace);
    for (const card of order) {
      const caught = gesture?.mode === 'pending' && gesture.card === card && gesture.caughtThrow;
      if (card.landing && card !== dragging && (motion.matches || !caught && now - card.landing.start >= 240)) card.landing = undefined;
    }
    const canBear = card => card !== airborne && card !== throwFlight?.card && (!card.landing || card.landing.supporting);
    for (const [index, card] of order.entries()) {
      const supporters = order.slice(0, index).filter(other => canBear(other) && window.NomadTablePhysics.overlaps(card, other));
      beneath.set(card, supporters);
      if (canBear(card)) for (const other of supporters) covered.add(other);
    }
    const entries = order.map(card => {
      const held = card === dragging;
      const tossing = throwFlight?.card === card;
      return { card, depth: cardDepth, below: beneath.get(card), held, tossing,
        fixedPose: shielding ? gesture.coverPoses.get(card) : undefined,
        bearing: canBear(card) && (!held || shielding) };
    });
    const lowerCards = new Set(entries.flatMap(entry => entry.below));
    const targets = settleStack(entries.filter(entry => entry.bearing || lowerCards.has(entry.card)), terrain);
    const arrangement = new Map();
    const raisedCovers = [];
    for (const { card, depth, held, tossing, below, fixedPose } of entries) {
      const supports = [...surfaces, ...below.map(other => arrangement.get(other).surface)];
      const rest = targets.get(card)?.pose ?? cardRest.rest(card, supports, depth);
      const periodicPaper = window.NomadTableContact.overlaps(card, periodicSupport);
      const papers = periodicPaper || sheets.some(sheet => window.NomadTablePhysics.overlapsRect(card, sheet));
      let pose = rest;
      if (card.landing && !held) {
        const caught = gesture?.mode === 'pending' && gesture.card === card && gesture.caughtThrow;
        const t = caught ? 0 : clamp((now - card.landing.start) / 240, 0, 1);
        const remaining = 1 - t * t;
        const tiltX = rest.tiltX + (card.landing.tiltX - rest.tiltX) * remaining;
        const tiltY = rest.tiltY + (card.landing.tiltY - rest.tiltY) * remaining;
        const elevation = rest.elevation + (card.landing.elevation - rest.elevation) * remaining;
        pose = { tiltX, tiltY, elevation: caught ? elevation : Math.max(elevation, cardRest.minimum(card, supports, depth, tiltX, tiltY)) };
        if (!caught) animateBodies();
      }
      if (tossing) {
        const elevation = throwFlight.simulation.body.bottom + depth;
        const tiltGain = clamp((elevation - rest.elevation) / 21, 0, 1);
        pose = { elevation, tiltX: card.tiltX * tiltGain, tiltY: card.tiltY * tiltGain };
      }
      if (held) pose = heldPose(gesture);
      if (fixedPose) pose = coverResponse(card, fixedPose, [heldFace, ...raisedCovers], now, visual);
      if (visual) {
        if (fixedPose) card.visualRest = { ...pose, now, settling: true };
        else if (!held && !tossing && !card.landing) pose = easeRest(card, rest, supports, depth, now);
        else card.visualRest = { ...pose, now };
      }
      const surface = cardRest.face(card, pose);
      if (fixedPose && pose.elevation > fixedPose.elevation) raisedCovers.push(surface);
      arrangement.set(card, { ...pose, depth, restingTop: rest.elevation, top: pose.elevation,
        surface, onPaper: papers, periodicPaper,
        covered: covered.has(card), landing: Boolean(card.landing) });
    }
    const peek = order.find(card => card.id === stack?.current);
    if (peek && gesture?.mode !== 'card') {
      const slot = arrangement.get(peek);
      const upper = order.filter(card => card !== peek && window.NomadTablePhysics.overlaps(peek, card));
      slot.top = Math.max(slot.top, ...upper.map(card => arrangement.get(card).top)) + 6;
    }
    return arrangement;
  }

  function contactSurface(rect, id, kind = 'paper') {
    return { id, kind, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, halfX: rect.width / 2,
      halfY: rect.height / 2, angle:rect.angle, bottom: rect.bottom ?? .10,
      top: rect.elevation + Math.max(0, (rect.slopeX ?? 0) * rect.width) + (rect.clearance ?? .10) };
  }

  function contactSolids(movingCard, now) {
    const order = cards.filter(card => card !== movingCard && !card.bookPull && !(gesture?.mode === 'card' && gesture.card === card))
      .sort((a, b) => a.z - b.z);
    const arrangement = arrangeBoards(order, now, false);
    const solids = paperFootprints().map((sheet, i) => contactSurface(sheet, `paper-${i}`));
    solids.push(mapSupport, periodicSupport);
    solids.push(...bookSupports().map(surface => contactSurface(surface, `collection-book-${surface.id}`, 'block')));
    if (woodRect) solids.push(contactSurface(woodRect, 'wood', 'block'));
    const cardSolids = [];
    for (const card of order) {
      const { depth, top, tiltX, tiltY, surface } = arrangement.get(card);
      // Flights use a flat collision envelope. The landing pose uses the actual paper faces.
      const bottom = Math.min(...[[-95, -152], [95, -152], [95, 152], [-95, 152]].map(([x, y]) =>
        surfacePoint({ ...card, elevation: top, tiltX, tiltY }, { x, y, z: -depth }).z));
      const solid = { id: card.id, x: card.x, y: card.y, angle: card.angle, bottom,
        top: Math.max(...surface.points.map(surface.heightAt)), kind: 'paper' };
      solid.under = solids.filter(support => Math.abs(solid.bottom - support.top) <= .12
        && window.NomadTableContact.overlaps(solid, support));
      solids.push(solid);
      cardSolids.push({card, solid});
    }
    for (const {card, solid} of cardSolids) {
      solid.movable = Boolean(!hasOpenJournal(card.id) && !(card.id === salt?.id && salt.state?.mode === 'pinned')
        && solid.under.length && !solids.some(other => other.under?.includes(solid)));
    }
    return solids;
  }

  function stopThrow(now = performance.now(), land = true) {
    if (!throwFlight) return;
    const { card, simulation, turn } = throwFlight;
    throwFlight = undefined;
    if (land) card.landing = { ...displayedPose(card), elevation: simulation.body.bottom + cardDepth, start: now };
    card.turn = turn && { ...turn, start: now };
    savePositions();
  }

  function startThrow(card, velocity, bottom, turn, now) {
    stopThrow(now);
    card.landing = undefined;
    const flight = { card, turn, time: now, solids: contactSolids(card, now) };
    flight.simulation = window.NomadTableContact.create({ x: card.x, y: card.y, angle: card.angle, bottom,
      friction: window.NomadTableSettings?.getFriction(),
      vx: velocity.x * 1000, vy: velocity.y * 1000, getSolids: () => flight.solids,
      moveCard(id, next) {
        const neighbor = cards.find(item => item.id === id);
        if (!neighbor) return;
        neighbor.x = next.x;
        neighbor.y = next.y;
        const solid = flight.solids.find(item => item.id === id);
        Object.assign(solid, {x: next.x, y: next.y});
      } });
    throwFlight = flight;
    animateBodies();
  }

  function advanceThrow(now) {
    if (!throwFlight || now === throwFlight.time) return;
    if (motion.matches) { stopThrow(now, false); return; }
    const { card, simulation } = throwFlight;
    throwFlight.solids = contactSolids(card, now);
    simulation.advance(Math.min(.075, (now - throwFlight.time) / 1000));
    throwFlight.time = now;
    card.x = simulation.body.x;
    card.y = simulation.body.y;
    if (simulation.moving) animateBodies();
    else stopThrow(now);
  }

  function displayedPose(card) {
    const node = nodes.get(card.id);
    return {
      elevation: Number(node.dataset.elevation),
      tiltX: Number.parseFloat(node.style.getPropertyValue('--card-pitch')) || 0,
      tiltY: Number.parseFloat(node.style.getPropertyValue('--card-roll')) || 0,
    };
  }

  function updateOcclusionOutline() {
    const card = gesture?.mode === 'card' ? gesture.card : selected;
    const node = card && nodes.get(card.id);
    const covered = node && (node.classList.contains('is-held-under')
      || gesture?.mode !== 'card' && node.dataset.contact === 'covered');
    occlusionOutline.toggleAttribute('hidden', !covered);
    if (!covered) return;
    const pose = {...card, ...displayedPose(card)};
    const corners = outlineCorners.map(corner => {
      const point = surfacePoint(pose, corner);
      const {x, y} = camera.toScreen(point, point.z);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    outlineShape.setAttribute('points', corners.join(' '));
  }

  function drawCards() {
    const now = performance.now();
    const pinned = salt?.state?.mode === 'pinned' && cards.find(card => card.id === salt.id);
    if (pinned && !(gesture?.mode === 'card' && gesture.card === pinned)) {
      pinned.x = salt.state.anchor.x;
      pinned.y = salt.state.anchor.y;
      pinned.vx = pinned.vy = 0;
    }
    settleAngles(now);
    advanceThrow(now);
    const order = [...cards].sort((a, b) => a.z - b.z);
    const physical = arrangeBoards(order.filter(card => !card.bookPull), now);
    if (gesture?.mode === 'card') {
      carrySupports = tableSurfaces(paperFootprints()).map(cardRest.rectangle);
      for (const [card, slot] of physical) if (gesture.card !== card) {
        carrySupports.push({ ...slot.surface, cardOrder: card.z });
      }
    } else carrySupports = [];
    const models = [];
    const actions = refreshTabs();
    const selectedSheet = selected && paperFor(selected.id);
    const paperFocusActive = Boolean(selectedSheet && view === 'paper');
    tabs.hidden = !selected || Boolean(selectedSheet) || throwFlight?.card === selected || ['map', 'periodic'].includes(view);
    const heldUnder = gesture?.mode === 'card' && coveringPull(gesture);
    order.forEach((card, index) => {
      const node = nodes.get(card.id);
      const active = selected?.id === card.id;
      const isPeek = stack?.current === card.id;
      node.style.left = `${card.x}px`;
      node.style.top = `${card.y}px`;
      node.style.setProperty('--card-angle', `${card.angle}deg`);
      node.style.zIndex = isPeek ? 150 : 10 + index;
      node.dataset.x = String(card.x);
      node.dataset.y = String(card.y);
      if (hasOpenJournal(card.id)) node.dataset.journal = 'open';
      else delete node.dataset.journal;
      node.classList.toggle('is-selected', active);
      node.classList.toggle('is-peek', isPeek);
      node.classList.toggle('in-stack', Boolean(stack?.ids.includes(card.id)));
      const pulled = card.bookPull;
      const held = Boolean(pulled || gesture?.mode === 'card' && gesture.card === card);
      const slot = physical.get(card) ?? {top:pulled.elevation, restingTop:pulled.elevation, depth:cardDepth, tiltX:0, tiltY:0};
      let visualScale = pulled?.scale ?? 1;
      if (card.bookGrow) {
        const elapsed = motion.matches ? 1 : clamp((now - card.bookGrow.start) / 145, 0, 1);
        visualScale = 1 - (1 - card.bookGrow.scale) * (1 - elapsed) ** 2;
        if (elapsed < 1) animateBodies();
        else card.bookGrow = undefined;
      }
      node.toggleAttribute('data-book-pull', Boolean(pulled));
      node.style.setProperty('--book-card-scale', visualScale);
      const { restingTop: resting, top: elevation, depth, tiltX, tiltY } = slot;
      if (!tableRenderer || !readyMeshes.has(card.id) || slot.periodicPaper) light.applyPaperDirection(node, card.angle);
      node.style.setProperty('--card-elevation', `${elevation}px`);
      node.style.setProperty('--card-pitch', `${tiltX}deg`);
      node.style.setProperty('--card-roll', `${tiltY}deg`);
      node.dataset.elevation = String(elevation);
      node.dataset.restElevation = String(resting);
      node.dataset.depth = String(depth);
      node.dataset.contact = held ? 'held' : throwFlight?.card === card ? 'flying' : slot.landing ? 'landing' : slot.covered ? 'covered' : 'resting';
      node.classList.toggle('is-lifted', Boolean(pulled) || held && gesture.liftStarted !== undefined);
      node.classList.toggle('is-raised', Boolean(pulled) || held && elevation > gesture.floor + liftHeight * .5);
      node.classList.toggle('is-held-under', held && heldUnder);
      node.classList.toggle('is-dim', paperFocusActive && !active);
      node.setAttribute('aria-pressed', String(active));
      node.classList.toggle('has-mesh', Boolean(tableRenderer && readyMeshes.has(card.id)));
      node.classList.toggle('is-on-paper', slot.onPaper);
      node.classList.toggle('is-on-periodic', Boolean(slot.periodicPaper));
      if (tableRenderer) {
        const article = byId.get(card.id);
        models.push({
          id: card.id, x: card.x, y: card.y, angle: card.angle, tiltX, tiltY, elevation, depth: slot.depth, bottom: elevation - slot.depth,
          scale:visualScale,
          selected: active, held, dynamic:held || Boolean(card.landing) || throwFlight?.card === card,
          dim: paperFocusActive && !active, category: article.type,
          level: ['learned', 'verified'].includes(seen[card.id]) ? 1 : 0,
          title: displayTitle(article), latin: secondaryName(article), categoryLabel: labelFor(article.type),
          nameLines: printedNames.get(card.id).map(({name}) => name),
          illustration: fullArtwork.get(card.id) || (article.images?.[0] ? new URL(article.images[0], catalogueRoot).href : thumb(card.id)),
          tabActions: active && !tabs.hidden ? actions : [],
        });
      }
    });
    const plants = vegetation.update(cards.filter(card => !card.bookPull));
    tableRenderer?.update(models, plants);
    tableRenderer?.setCollectionBook(collectionBook.snapshot);
    updateOcclusionOutline();
    placeTabs(physical);
    placeJournalSlider();
    syncPaper();
    scheduleArtwork();
  }

  function paperFor(id) {
    const panel = journals.get(id) || (openPaper?.id === id ? openPaper : undefined);
    return panel?.element.hidden ? undefined : panel;
  }

  function hasOpenJournal(id) {
    const journal = journals.get(id);
    return Boolean(journal && !journal.element.hidden);
  }

  function placeJournalSlider() {
    const card = selected?.id === journalHandleId && selected;
    journalSlider.hidden = !card || !journals.has(card.id) || gesture?.mode === 'card';
    if (journalSlider.hidden) return;
    const pose = displayedPose(card);
    const point = surfacePoint({ ...card, ...pose }, { x: 0, y: 0, z: .75 });
    journalSlider.style.left = `${point.x}px`;
    journalSlider.style.top = `${point.y}px`;
    journalSlider.style.transform = `translate3d(-50%, -50%, ${point.z}px) rotate(${card.angle}deg) rotateX(${pose.tiltX}deg) rotateY(${pose.tiltY}deg)`;
  }

  function placeTabs(physical) {
    if (tabs.hidden || !selected) return;
    const display = physical?.get(selected) ?? displayedPose(selected);
    const depth = display.top ?? display.elevation;
    const point = surfacePoint({...selected, ...display, elevation:depth}, {x:0,y:0,z:-.22});
    tabs.style.left = `${point.x}px`;
    tabs.style.top = `${point.y}px`;
    tabs.style.transform = `translateZ(${point.z}px) rotate(${selected.angle}deg) rotateX(${display.tiltX}deg) rotateY(${display.tiltY}deg)`;
  }

  function compact() { return mobileControls.matches; }

  function visibleFrame() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const margin = compact() ? 12 : 73;
    const top = compact() ? $('.table-header').getBoundingClientRect().bottom + 14 : 86;
    const bottom = height - toolbox.getBoundingClientRect().top + (compact() ? 27 : 14);
    return { x: margin, y: top, width: Math.max(100, width - margin * 2), height: Math.max(100, height - top - bottom) };
  }

  function aim(rect, cap, duration) { camera.fly(camera.fit(rect, visibleFrame(), cap), duration); }

  function moveCardsClearOfBook(done) {
    if (bookSlide) return true;
    const nearby = cards.filter(card => !card.bookPull && card !== throwFlight?.card && touchesBookMotion(card));
    if (!nearby.length) return false;
    const geometry = window.NomadCollectionBookLayout;
    bookSweep ??= [.16,.24,.34,.44,.54,.64,.74,.84,.94,1].flatMap(progress =>
      geometry.supportSurfaces(bookOrigin, progress).filter(rect => /^(front|strap|binding)-/.test(rect.id))
        .map(cardRest.rectangle));
    const blockers = nearby.filter(card => {
      const pose = displayedPose(card);
      const bottom = cardRest.underside(card, pose, cardDepth);
      // A card below a raised part of the sweep could become trapped when it
      // comes down. Clear that footprint before the moving piece can lift it.
      return bookSweep.some(face => cardRest.overlapRise(bottom, face) > 5);
    });
    if (!blockers.length) return false;
    const occupied = cards.filter(card => !blockers.includes(card));
    const moves = [];
    const area = bookMotionBounds;
    for (const card of blockers) {
      if (gesture?.card === card || hasOpenJournal(card.id) || card.id === salt?.id && salt.state?.mode === 'pinned') {
        notice(t('book.clearCover'));
        return true;
      }
      const angle = card.angle * Math.PI / 180;
      const halfX = 95 * Math.abs(Math.cos(angle)) + 152 * Math.abs(Math.sin(angle));
      const halfY = 95 * Math.abs(Math.sin(angle)) + 152 * Math.abs(Math.cos(angle));
      const edges = [
        {x:card.x,y:area.y - halfY - 9,parallel:'x'},
        {x:card.x,y:area.y + area.height + halfY + 9,parallel:'x'},
        {x:area.x - halfX - 9,y:card.y,parallel:'y'},
        {x:area.x + area.width + halfX + 9,y:card.y,parallel:'y'},
      ];
      const targets = edges.flatMap(({x,y,parallel}) => [0,-75,75,-150,150,-225,225].map(offset => ({
        x:x + (parallel === 'x' ? offset : 0), y:y + (parallel === 'y' ? offset : 0), angle:card.angle,
      })));
      const distance = point => Math.hypot(point.x - card.x, point.y - card.y);
      const next = targets.sort((a,b) => distance(a) - distance(b))
        .find(target => !occupied.some(other => window.NomadTablePhysics.overlaps(target, other, 8)));
      if (!next) {
        notice(t('book.clearCover'));
        return true;
      }
      occupied.push(next);
      moves.push({card, x:card.x, y:card.y, next});
    }
    bookSlide = {moves, done, fraction:0, last:undefined};
    advanceBookSlide(performance.now());
    return true;
  }

  function advanceBookSlide(now) {
    if (!bookSlide) return;
    const slide = bookSlide;
    const elapsed = slide.last === undefined ? 16.7 : Math.max(1, now - slide.last);
    slide.last = now;
    slide.fraction = motion.matches ? 1 : Math.min(1, slide.fraction + Math.min(.26, elapsed / 245));
    const fraction = 1 - (1 - slide.fraction) ** 2;
    for (const {card,x,y,next} of slide.moves) {
      card.x = x + (next.x - x) * fraction;
      card.y = y + (next.y - y) * fraction;
    }
    drawCards();
    if (slide.fraction < 1) requestAnimationFrame(advanceBookSlide);
    else {
      bookSlide = undefined;
      savePositions();
      slide.done();
    }
  }

  function openCollectionBook(slot, cleared = false) {
    if (!collectionBook.open && !cleared && moveCardsClearOfBook(() => openCollectionBook(slot, true))) return;
    if (!collectionBook.open) {
      const {clientWidth:width, clientHeight:height} = viewport;
      bookCamera ??= {pose:{...camera.pose}, width, height, view, hideZoomForMap, hideZoomForPaper,
        center:camera.toWorld({x:width / 2, y:height / 2})};
      camera.stop();
      setView('book');
      hideZoomForBook = compact();
      syncZoomPanel();
      collectionBook.setOpen(true);
      reflectBookOpen(true);
    }
    const spread = collectionBook.frame;
    const transferRoom = compact() ? 0 : 345;
    const frame = {...spread, y:spread.y - transferRoom, height:spread.height + transferRoom};
    camera.fly(camera.fit(frame, visibleFrame(), 1.05,
      {side:0, manualPitch:12, zoomTilt:0, roll:0}), 480);
    if (Number.isInteger(slot)) {
      collectionBook.select(slot);
      collectionBook.focusSlot(slot);
    } else collectionBook.focusOpen();
    drawCards();
  }

  function closeCollectionBook(restore = true, cleared = false) {
    if (!collectionBook.open) {
      if (!restore) {
        bookCamera = undefined;
        if (bookSlide) { bookSlide = undefined; savePositions(); }
      }
      return;
    }
    if (gesture?.mode === 'book-extract') {
      endMove();
      gesture = undefined;
      pointers.clear();
    }
    if (!cleared && moveCardsClearOfBook(() => closeCollectionBook(restore, true))) return;
    const previous = bookCamera;
    if (!restore) bookCamera = undefined;
    hideZoomForBook = false;
    reflectBookOpen(false);
    function returnToPreviousView() {
      if (!restore || !previous || bookCamera !== previous) return;
      bookCamera = undefined;
      hideZoomForMap = previous.hideZoomForMap;
      hideZoomForPaper = previous.hideZoomForPaper;
      setView(previous.view);
      const {clientWidth:width, clientHeight:height} = viewport;
      const pose = width === previous.width && height === previous.height ? previous.pose
        : camera.anchored(previous.center, {x:width / 2, y:height / 2}, previous.pose.zoom, previous.pose);
      camera.fly(pose, 420, false);
      $('[data-collection-book]').focus({preventScroll:true});
      syncZoomPanel();
    }
    collectionBook.setOpen(false, {onSettled:returnToPreviousView});
    syncZoomPanel();
    drawCards();
  }

  function toggleCollectionBook() {
    if (!collectionBook.open) navigation.go({view:'book'});
    else if (!navigation.closeBook()) closeCollectionBook();
  }

  function reflectBookOpen(open) {
    for (const button of all('[data-collection-book], [data-flight="book"]')) button.setAttribute('aria-expanded', String(open));
  }

  function bookBlock(card) {
    if (!card) return '';
    if (hasOpenJournal(card.id)) return 'book.foldArticle';
    if (card.id === salt?.id && salt.state && salt.state.mode !== 'free') return 'book.detachSalt';
    if (throwFlight?.card === card) return 'book.waitCard';
    return '';
  }

  function refreshBookEligibility() {
    const block = bookBlock(selected);
    collectionBook.refresh({canPlace:Boolean(selected && !block), articleOpen:block === 'book.foldArticle',
      eligibleSlot:selected && !block ? placements.slotFor(selected.id) : null});
  }

  function parkCard(card, slot, source, lastPoint) {
    const block = bookBlock(card);
    if (block) { notice(t(block)); return false; }
    if (!collectionBook.open || collectionBook.snapshot.animating || !cards.includes(card)) return false;
    const result = placements.park(card.id, slot, {source, lastPoint});
    if (!result.ok) {
      collectionBook.refresh();
      if (result.reason === 'wrong-slot') notice(t('book.ownSlot'));
      return false;
    }
    cards.splice(cards.indexOf(card), 1);
    nodes.get(card.id)?.remove();
    nodes.delete(card.id);
    readyMeshes.delete(card.id);
    savePositions();
    announceStatus();
    clearStack();
    if (selected === card) select(undefined);
    collectionBook.select(slot);
    collectionBook.focusSlot(slot);
    notice(t('book.stored'));
    drawCards();
    return true;
  }

  function returnFromBook(id, drag, pointer) {
    const saved = placements.location(id);
    if (!collectionBook.open || collectionBook.snapshot.animating || saved?.kind !== 'pocket') return false;
    const book = collectionBook.surface;
    const pocket = collectionBook.pocketRect(saved.slot);
    const preferred = drag?.card ?? {x:pocket ? pocket.x + pocket.width / 2 : bookOrigin.x, y:book.y - 164};
    const angle = drag?.card.angle ?? saved.lastPoint[2];
    const order = cards.filter(card => !card.bookPull && card !== throwFlight?.card).sort((a, b) => a.z - b.z);
    const arrangement = arrangeBoards(order, performance.now(), false);
    const support = [...tableSurfaces(paperFootprints()).map(cardRest.rectangle),
      ...[...arrangement.values()].map(item => item.surface)];
    const collides = target => order.some(card => hasOpenJournal(card.id)
      && window.NomadTablePhysics.overlaps({...target, angle}, card, 2));
    // Land below the held point while preserving its projected position when it can
    // rest on the paper at that point. Contacts with a sheet or strap are valid.
    const intended = {...preferred, angle};
    if (drag && pointer) {
      let previous = cardRest.minimum(intended, support, cardDepth, 0, 0);
      for (let step = 0; step < 2; step++) {
        const under = camera.toWorld(pointer, previous);
        const adjusted = {x:under.x - drag.grip.x * drag.scale, y:under.y - drag.grip.y * drag.scale, angle};
        const next = cardRest.minimum(adjusted, support, cardDepth, 0, 0);
        if (Math.abs(previous - next) > 2 || !Number.isFinite(adjusted.x + adjusted.y)) break;
        Object.assign(intended, adjusted);
        previous = next;
      }
    }
    const choices = [intended];
    if (collides(intended)) {
      for (let ring = 1; ring <= 8; ring++) for (let step = 0; step < 12; step++) {
        const direction = step * Math.PI / 6;
        choices.push({x:intended.x + Math.cos(direction) * ring * 25,
          y:intended.y + Math.sin(direction) * ring * 25});
      }
    }
    const free = choices.find(point => !collides(point));
    if (!free) { notice(t('book.noRoom')); return false; }
    const result = placements.take(id, [free.x, free.y, angle, highest + 1]);
    if (!result.ok) { collectionBook.refresh(); return false; }
    const [x, y, heading, z] = result.point;
    const card = drag?.card ?? addCard(id, x, y, z);
    const start = card.bookPull;
    Object.assign(card, {x, y, z, angle:heading, bookPull:undefined});
    highest = Math.max(highest, z);
    if (start) {
      card.landing = {elevation:start.elevation, tiltX:0, tiltY:0, start:performance.now(), supporting:false};
      card.bookGrow = {scale:start.scale, start:card.landing.start};
    }
    announceStatus();
    select(card);
    nodes.get(id).focus({preventScroll:true});
    notice(t('book.returned'));
    return true;
  }

  function beginBookExtract(event, slot, id) {
    if (event.button !== 0 || pointers.size || !collectionBook.open || collectionBook.snapshot.animating) return;
    const point = scenePoint(event);
    const extract = bookExtractGesture(event.pointerId, point, slot, id);
    if (!extract) return;
    event.stopPropagation();
    event.preventDefault();
    camera.stop();
    collectionBook.select(slot);
    pointers.set(event.pointerId, point);
    viewport.setPointerCapture(event.pointerId);
    gesture = extract;
  }

  function bookExtractGesture(id, point, slot, cardId) {
    const pocket = collectionBook.pocketRect(slot);
    if (!pocket) return undefined;
    const center = {x:pocket.x + pocket.width / 2, y:pocket.y + pocket.height / 2};
    const elevation = pocket.cardElevation ?? pocket.elevation;
    const local = camera.toWorld(point, elevation);
    const pocketScale = pocket.width / 190;
    const grip = {x:clamp((local.x - center.x) / pocketScale, -95, 95),
      y:clamp((local.y - center.y) / pocketScale, -152, 152)};
    return {id, mode:'book-extract', cardId, slot, start:point, point, center, elevation, pocketScale, grip};
  }

  function moveBookExtract(drag, point) {
    const distance = Math.hypot(point.x - drag.start.x, point.y - drag.start.y);
    if (!drag.card) {
      if (distance < 5) return;
      collectionBook.select(drag.slot);
      drag.card = addCard(drag.cardId, drag.center.x, drag.center.y);
      drag.pulledAt = distance;
      collectionBook.setExtracting(drag.slot);
    }
    const travel = clamp((distance - drag.pulledAt) / 65, 0, 1);
    const eased = travel * travel * (3 - 2 * travel);
    const scale = motion.matches ? 1 : drag.pocketScale + (1 - drag.pocketScale) * eased;
    const card = drag.card;
    const hold = h => {
      const world = camera.toWorld(point, h);
      card.x = world.x - drag.grip.x * scale;
      card.y = world.y - drag.grip.y * scale;
    };
    let elevation = drag.elevation + (motion.matches ? 10 : eased * 25);
    hold(elevation);
    if (travel > .3 || motion.matches) {
      const surfaces = tableSurfaces(paperFootprints()).map(cardRest.rectangle);
      elevation = Math.max(elevation, cardRest.minimum(card, surfaces, cardDepth, 0, 0) + 3);
      hold(elevation);
    }
    drag.scale = scale;
    card.bookPull = {elevation, scale};
    drawCards();
  }

  function endBookExtract(drag, released, point) {
    if (!drag.card) return;
    if (released && point) moveBookExtract(drag, point);
    const kept = released && point && collectionBook.hit(point) !== drag.slot && returnFromBook(drag.cardId, drag, point);
    if (!kept) {
      cards.splice(cards.indexOf(drag.card), 1);
      nodes.get(drag.cardId).remove();
      nodes.delete(drag.cardId);
      readyMeshes.delete(drag.cardId);
    }
    collectionBook.setExtracting(null);
  }

  function mapOverviewFrame() {
    const frame = visibleFrame();
    if (!compact()) return frame;
    const portrait = viewport.clientWidth <= viewport.clientHeight;
    const zoom = zoomHandle.getBoundingClientRect();
    const dock = $('.dock-handle', toolbox).getBoundingClientRect();
    const top = Math.max($('.table-header').getBoundingClientRect().bottom,
      mapTools.getBoundingClientRect().bottom, portrait ? zoom.bottom : 0);
    const bottom = Math.min(toolbox.getBoundingClientRect().top, dock.top);
    const gap = portrait ? 14 : 6;
    const margin = 11;
    const right = portrait ? viewport.clientWidth - margin : viewport.clientWidth - zoomHandle.offsetWidth - 16;
    return {x:margin, y:top + gap, width:right - margin, height:Math.max(100,bottom - top - gap * 2)};
  }

  function mapFootprint() {
    const {cx, cy} = camera.optics;
    const points = [{x:0,y:0}, {x:cx * 2,y:0}, {x:0,y:cy * 2}, {x:cx * 2,y:cy * 2}]
      .map(point => camera.toWorld(point,mapRect.elevation));
    return {left:Math.min(...points.map(point => point.x)), right:Math.max(...points.map(point => point.x)),
      top:Math.min(...points.map(point => point.y)), bottom:Math.max(...points.map(point => point.y))};
  }

  function setView(destination) {
    view = destination;
    viewport.dataset.view = view;
    periodic.element.inert = !periodicVisible && view !== 'periodic';
    if (view !== 'paper' && hideZoomForPaper) { hideZoomForPaper = false; syncZoomPanel?.(); }
    if (hideZoomForMap && ['desk','paper','salt'].includes(view)) {
      hideZoomForMap = false;
      syncZoomPanel?.();
    }
    for (const button of all('[data-flight]')) button.setAttribute('aria-pressed', String(button.dataset.flight === view));
    updateDock();
    salt?.show(view === 'salt', Boolean(openPaper?.backToSalt && view === 'paper'));
  }

  function onMap() {
    if (view === 'map') return true;
    const {cx, cy} = camera.optics;
    const center = camera.toWorld({x:cx, y:cy});
    return center.x >= mapRect.x && center.x <= mapRect.x + mapRect.width && center.y >= mapRect.y && center.y <= mapRect.y + mapRect.height;
  }

  function updateMapTools() {
    const visible = onMap();
    if (mapTools.hidden === visible) mapTools.hidden = !visible;
    const id = selected?.id || mappedArticle;
    const hidden = !visible || !id || Boolean(paperFor(id)) || !map.hasRange(id);
    const ranges = $('#range-options');
    if (ranges.hidden !== hidden) ranges.hidden = hidden;
  }

  function updateDock() {
    updateMapTools();
    refreshBookEligibility();
    const article = byId.get(selected?.id || mappedArticle);
    $('#selection-bar').hidden = !article;
    if (!article) { delete toolbox.dataset.kind; return; }
    toolbox.dataset.kind = article.type;
    $('#selected-image').src = thumb(article.id);
    $('#selected-name').textContent = displayTitle(article);
    $('#selected-species').textContent = secondaryName(article);
    const sheet = paperFor(article.id);
    $('#selection-actions').hidden = !selected || Boolean(sheet);
    $('[data-collapse]').hidden = !sheet;
    $('#selection-actions [data-paper="tree"]').hidden = !article.taxonomy?.family;
    $('[data-salt-open]').hidden = article.id !== salt?.id;
    const areas = window.NOMAD_PLANT_RANGES?.species?.[article.id]?.layers;
    for (const button of all('#range-options [data-layer]')) {
      const layer = button.dataset.layer;
      button.disabled = !areas?.[layer]?.length;
      button.setAttribute('aria-pressed', String(!button.disabled && layers[layer]));
    }
  }

  function flight(destination, duration) {
    closeCollectionBook(false);
    returnToSalt = false;
    if (openPaper?.mode === 'tree') foldPaper(false);
    journalHandleId = undefined;
    placeJournalSlider();
    clearStack();
    setView(destination);
    if (destination === 'map' || destination === 'periodic') {
      hideZoomForMap = compact();
      syncZoomPanel();
      const station = destination === 'map' ? mapStation : periodicStation;
      camera.fly(camera.fit(station, mapOverviewFrame(), 1.3, {side:0, manualPitch:0, roll:0}), duration);
      if (destination === 'periodic') {
        loadPeriodicFacts();
        if (duration !== 0) periodic.focus();
      }
    } else aim(contactsDemo ? contactDesk : compact() ? phoneDesk : originalDesk, compact() ? .88 : 1.15, duration);
  }

  function loadPeriodicFacts() {
    periodicData ??= window.NomadExpeditionArticle.load(sodiumChloride).then(article => {
      periodic.setElements(article.elements);
    }).catch(() => { periodicData = undefined; });
  }

  function showElementSpecimen(sample, anchor) {
    activeSpecimen = sample && anchor ? {model:sample.model, ...anchor} : undefined;
    tableRenderer?.setElementSpecimen(activeSpecimen);
    if (!activeSpecimen) return;
    const frame = visibleFrame();
    const point = camera.toScreen(anchor, anchor.z);
    const margin = Math.min(85, Math.ceil(103 * camera.pose.zoom), frame.width / 3, frame.height / 3);
    const x = clamp(point.x, frame.x + margin, frame.x + frame.width - margin);
    const y = clamp(point.y, frame.y + margin, frame.y + frame.height - margin);
    if (Math.hypot(x - point.x, y - point.y) > 2) {
      camera.fly(camera.anchored(camera.toWorld(point), {x,y}, camera.pose.zoom), 220, false);
    }
  }

  function select(card, focus = false) {
    if (selected !== card) {
      pendingArticle = undefined;
      returnToSalt = false;
      journalHandleId = undefined;
      if (view === 'paper') setView('free');
    }
    if (openPaper?.mode === 'tree' && selected !== card) foldPaper(false);
    selected = card;
    mappedArticle = undefined;
    const article = card && byId.get(card.id);
    map.select(article);
    updateDock();
    drawCards();
    if (focus && card) nodes.get(card.id).focus({ preventScroll: true });
  }

  function refreshTabs() {
    const article = selected && byId.get(selected.id);
    const showAlign = Boolean(selected && Math.abs(selected.turn?.target.heading ?? selected.angle) >= .2);
    $('#selection-actions [data-align]').hidden = !showAlign;
    const key = article ? `${article.id}/${showAlign}` : '';
    const actions = article ? ['article', ...(article.taxonomy?.family ? ['branch'] : []),
      ...(map.hasRange(article.id) ? ['map'] : []), ...(showAlign ? ['align'] : [])] : [];
    if (key !== tabContent) {
      tabContent = key;
      tabs.dataset.kind = article?.type ?? '';
      const definition = {
        article: [t('table.article'), 'article', 'data-paper="article"'],
        branch: [t('table.branch'), 'tree', 'data-paper="tree"'],
        map: [t('map.title'), 'map', 'data-flight="map"'],
        align: [t('table.align'), 'align', 'data-align'],
      };
      tabs.innerHTML = actions.map(action => {
        const [label, glyph, attributes] = definition[action];
        const {side,x,y,width,height} = tabSlot(action);
        return `<button type="button" data-tab="${action}" data-side="${side}" ${attributes} style="left:${x}px;top:${y}px;width:${width}px;height:${height}px" aria-label="${label}" title="${label}"><span class="tool-icon" aria-hidden="true">${icon(glyph)}</span></button>`;
      }).join('');
    }
    return actions.map(tabSlot);
  }

  function alignCard(card) {
    if (!card) return;
    const heading = card.angle;
    const duration = 240;
    const target = { heading: 0, tiltX: 0, tiltY: 0 };
    const tiltX = card.tiltX, tiltY = card.tiltY;
    card.turn = { start: performance.now(), duration, target, sample(elapsed) {
      const factor = (1 - Math.min(1, elapsed / duration)) ** 3;
      return { heading: heading * factor, tiltX: tiltX * factor, tiltY: tiltY * factor };
    } };
    savePositions();
    drawCards();
    nodes.get(card.id).focus({ preventScroll: true });
  }

  function getCard(id, nearby = false) {
    const existing = cards.find(card => card.id === id);
    if (existing) return existing;
    if (placements.location(id)?.kind === 'pocket') return undefined;
    const anchor = nearby && selected ? selected : { x: 65, y: 0 };
    const card = addCard(id, anchor.x + 157, anchor.y + (cards.length % 4 - 1) * 38);
    if (card) savePositions();
    return card;
  }

  function goToCard(id, duration = 460) {
    const card = getCard(id);
    if (!card) {
      const location = placements.location(id);
      if (location?.kind === 'pocket') openCollectionBook(location.slot);
      return;
    }
    closeCollectionBook(false);
    select(card, true);
    setView('free');
    aim({ x: card.x - 116, y: card.y - 165, width: 384, height: 330 }, compact() ? .92 : 1.12, duration);
  }

  function moveSaltCard(card, point) {
    card.x = point.x;
    card.y = point.y;
    card.angle = card.tiltX = card.tiltY = 0;
    card.turn = card.landing = undefined;
    card.z = ++highest;
    savePositions();
  }

  function openSalt(pin = false, duration = 460, focus = true) {
    const card = salt && getCard(salt.id);
    if (!card) {
      const location = placements.location(salt?.id);
      if (location?.kind === 'pocket') {
        openCollectionBook(location.slot);
        notice(t('book.returnForScene'));
      }
      return;
    }
    closeCollectionBook(false);
    returnToSalt = false;
    if (openPaper?.mode === 'tree') foldPaper(false);
    clearStack();
    select(card);
    if (pin && (!salt.state || salt.state.mode === 'free')) {
      salt.save('pinned', {x: card.x, y: card.y});
      notice('Карточка закреплена. Соляные пруды открыты.');
    }
    setView('salt');
    const frame = visibleFrame();
    camera.fly(camera.fit(salt.focusRect(card), frame, compact() ? .85 : 1.16), duration);
    if (focus) salt.focus(salt.state?.mode === 'pinned' ? 'carry' : salt.state?.mode === 'away' ? 'return' : 'pin');
  }

  function carrySalt(point) {
    const card = getCard(salt.id);
    const state = salt.state;
    if (hasOpenJournal(card.id)) { notice('Сначала сверни журнал карточки.'); return; }
    if (state?.mode !== 'pinned') return;
    moveSaltCard(card, point ?? {x: state.anchor.x + 230, y: state.anchor.y + 55});
    salt.save('away', state.anchor, state.selected);
    setView('salt');
    salt.focus('return');
    drawCards();
    notice('Карточка снята. Пруды и пустой слот остались на столе.');
  }

  function attachSalt() {
    const card = getCard(salt.id);
    const state = salt.state;
    if (hasOpenJournal(card.id)) { notice('Сначала сверни журнал карточки.'); return; }
    if (state?.mode !== 'away') return;
    moveSaltCard(card, state.anchor);
    salt.save('pinned', state.anchor, state.selected);
    openSalt();
    notice('Карточка вернулась в слот.');
  }

  function packSalt(point) {
    const card = getCard(salt.id);
    const state = salt.state;
    if (!state || state.mode === 'free') return;
    if (point) moveSaltCard(card, point);
    salt.save('free', state.anchor);
    setView('salt');
    salt.focus('pin');
    drawCards();
    notice('Пруды сложены. Карточка свободна.');
  }

  function dropSalt(card, start) {
    const state = salt?.state;
    if (card.id !== salt?.id || !state || state.mode === 'free') return;
    const dx = card.x - state.anchor.x, dy = card.y - state.anchor.y;
    if (state.mode === 'pinned' && dy < -76) packSalt({x: card.x, y: card.y});
    else if (state.mode === 'pinned' && Math.hypot(dx, dy) >= 105) carrySalt({x: card.x, y: card.y});
    else if (state.mode === 'pinned') moveSaltCard(card, state.anchor);
    else if (Math.abs(dx) < 90 && Math.abs(dy) < 126
      && Math.hypot(start.x - card.x, start.y - card.y) >= 5) attachSalt();
  }

  function markRead(id) {
    const isNew = !mine(id);
    Object.assign(seen, readStore(progressKey));
    if (!mine(id)) {
      seen[id] = 'seen';
      discovery[id] = Date.now();
      writeStore(progressKey, seen);
      writeStore(discoveryKey, { ...readStore(discoveryKey), ...discovery });
    }
    const mark = $('[data-known]', nodes.get(id));
    if (mark && mine(id)) mark.hidden = false;
    announceStatus();
    if (isNew) notice(`${byId.get(id).title} — в коллекции`);
  }

  function syncPaper() {
    const panel = (openPaper?.element.hidden ? undefined : openPaper) || foldingPaper;
    const layout = panel && !panel.element.hidden ? panel.layout() : undefined;
    const backed = tableRenderer && layout && !layout.foldout ? panel : undefined;
    if (webglPaper !== backed) {
      webglPaper?.setWebGL(false);
      webglPaper = backed;
      webglPaper?.setWebGL(true);
    }
    const nacl = journals.get(sodiumChloride);
    const latticeAvailable = Boolean(nacl && nacl === backed);
    nacl?.setLatticeAvailable(latticeAvailable);
    tableRenderer?.setPaper(backed ? layout : undefined);
    tableRenderer?.setNaclLattice(latticeAvailable ? layout?.lattice : undefined);
  }

  function discardPaper(panel) {
    if (!panel) return;
    panel.dispose();
    if (panel === foldingPaper) foldingPaper = undefined;
  }

  function animatePaper(panel, target) {
    if (paperFrame) cancelAnimationFrame(paperFrame);
    paperFrame = 0;
    const start = performance.now();
    const from = panel.layout().progress;
    function step(now) {
      const t = motion.matches ? 1 : clamp((now - start) / (target ? 560 : 290), 0, 1);
      const eased = t * t * (3 - 2 * t);
      panel.setProgress(t === 1 ? target : from + (target - from) * eased);
      if (t === 1 && target === 0) discardPaper(panel);
      drawCards();
      paperFrame = t < 1 ? requestAnimationFrame(step) : 0;
    }
    step(start);
  }

  function paperFocus(rect) {
    const frame = visibleFrame();
    const z = openPaper?.layout().elevation ?? 2.4;
    const corners = [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height],
      [rect.x + rect.width, rect.y + rect.height]].map(([x, y]) => camera.toScreen({ x, y }, z));
    function shift(axis, start, extent) {
      const values = corners.map(point => point[axis]);
      const low = Math.min(...values), high = Math.max(...values);
      return high - low > extent ? start - low : Math.min(0, start + extent - high) + Math.max(0, start - low);
    }
    const dx = shift('x', frame.x, frame.width);
    const dy = shift('y', frame.y, frame.height);
    if (dx || dy) {
      const pose = camera.pose;
      const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
      camera.fly(camera.anchored(camera.toWorld(center), { x: center.x + dx, y: center.y + dy }, pose.zoom), 270, false);
    }
  }

  function requestPaper(mode) {
    const card = selected;
    if (!card) return;
    const entry = byId.get(card.id);
    const source = window.NomadExpeditionArticle;
    const token = ++articleRun;
    if (mode !== 'article' || !source) {
      pendingArticle = undefined;
      paper(mode, entry);
      return;
    }
    pendingArticle = token;
    source.load(card.id).then(article => {
      if (pendingArticle !== token || selected !== card) return;
      pendingArticle = undefined;
      paper(mode, article ?? entry);
    }).catch(() => {
      if (pendingArticle !== token) return;
      pendingArticle = undefined;
      returnToSalt = false;
      notice('Статья пока недоступна. Попробуй открыть её ещё раз.');
    });
  }

  function mountSheet(mode, article, origin) {
    let panel;
    panel = window.NomadTablePapers.open(paperLayer, {
      article, mode, ...origin, compact: compact(), articles,
      onOpenArticle: id => {
        if (article.id === sodiumChloride && id === 'sea-salt') {
          navigation.go({card: id});
          if (nodes.get(id)?.dataset.contact === 'covered') {
            notice('Карточка технологии в стопке. Открой статью или пруды из нижней панели.');
          }
          return;
        }
        const card = getCard(id, true);
        if (!card) { goToCard(id); return; }
        select(card);
        requestPaper('article');
      },
      onShowMap: id => {
        navigation.go({view: 'map', card: id});
      },
      onShowPonds: () => navigation.go({scene:'sea-salt'}),
      onShowPeriodic: elements => {
        periodic.setElements(elements);
        navigation.go({view:'periodic'});
      },
      onInsertChange: () => navigation.persist(),
      onLowerChange: () => navigation.persist(),
      onClose: () => closeStudyPaper(panel),
      onLayout: () => {
        syncPaper();
        if (panel?.layout().foldout) animateBodies();
      },
      onFocus: paperFocus,
    });
    if (panel) Object.assign(panel, { mode, id: article.id, origin });
    return panel;
  }

  function findArticlePosition(article, mode, card) {
    const dimensions = window.NomadTablePapers.dimensions?.(article, mode);
    if (!dimensions || mode !== 'article' || article.id === sodiumChloride) return undefined;
    const {width, height} = dimensions;
    const preferBelow = compact() && viewport.clientHeight >= viewport.clientWidth;
    const directions = [
      {x:card.x + 112, y:card.y - 152, axis:'y'},
      {x:card.x - width / 2, y:card.y + 176, axis:'x'},
      {x:card.x - width - 112, y:card.y - 152, axis:'y'},
      {x:card.x - width / 2, y:card.y - height - 176, axis:'x'},
    ];
    if (preferBelow) directions.unshift(directions.splice(1, 1)[0]);
    const papers = tableSurfaces(paperFootprints());
    const occupied = [...papers, ...cards.filter(other => other !== card && !other.bookPull).map(other =>
      ({x:other.x - 100, y:other.y - 158, width:200, height:316}))];
    const overlap = rect => occupied.reduce((area, item) => area
      + Math.max(0, Math.min(rect.x + width, item.x + item.width) - Math.max(rect.x, item.x))
      * Math.max(0, Math.min(rect.y + height, item.y + item.height) - Math.max(rect.y, item.y)), 0);
    const candidates = [0, -90, 90, -180, 180, -270, 270].flatMap(shift => directions.map(({x, y, axis}) => ({
      x:x + (axis === 'x' ? shift : 0), y:y + (axis === 'y' ? shift : 0),
    })));
    return candidates.map(point => ({point, area:overlap(point)})).sort((a, b) => a.area - b.area)[0].point;
  }

  function paper(mode, article) {
    if (!selected || (mode === 'tree' && !byId.get(selected.id).taxonomy?.family)) return;
    closeCollectionBook(false);
    const existing = mode === 'article' && journals.get(article.id);
    if (mode === 'article') {
      physics.stop(selected);
      if (throwFlight?.card === selected) stopThrow();
    }
    if (openPaper?.mode === 'article') {
      openPaper.setProgress(1);
      openPaper.setWebGL(false);
    } else discardPaper(openPaper);
    discardPaper(foldingPaper);
    const below = mode === 'article' && (article.id === sodiumChloride || viewport.clientWidth <= 660 && viewport.clientWidth < viewport.clientHeight);
    const sheetPosition = findArticlePosition(article, mode, selected);
    const panel = existing || mountSheet(mode, article, { x: selected.x, y: selected.y, below, sheetPosition });
    if (!panel) return;
    openPaper = Object.assign(panel, { mode, id: article.id, backToSalt: returnToSalt });
    if (mode === 'article') journals.set(article.id, panel);
    journalHandleId = undefined;
    if (!existing) panel.setProgress(0);
    tabs.hidden = true;
    setView('paper');
    drawCards();
    hideZoomForPaper = mode === 'article' && viewport.clientWidth <= 660;
    syncZoomPanel();
    if (panel.layout().foldout) {
      aim(panel.bounds, compact() ? .9 : 1.05, 310);
    } else if (mode === 'article' && compact()) {
      const frame = visibleFrame();
      const top = frame.y;
      const right = $('.zoom-controls').getBoundingClientRect().left;
      const gap = right - frame.x;
      const railIsVisible = !zoomRuler.classList.contains('is-panel-collapsed');
      camera.fly(camera.fit(panel.bounds, { ...frame, y: top, height: Math.max(100, frame.height + frame.y - top),
        width: railIsVisible ? Math.min(frame.width, gap - 12) : frame.width }, .9), 270, false);
    } else {
      paperFocus(mode === 'article' ? panel.bounds : { ...panel.entryBounds, height: Math.min(panel.entryBounds.height, compact() ? 285 : 320) });
    }
    animatePaper(panel, 1);
    const heading = $('h2', panel.element);
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  function captureScene() {
    return {pose: {...(bookCamera?.pose || camera.pose)}, view:bookCamera?.view ?? view, flatView,
      hideZoomForMap:bookCamera?.hideZoomForMap ?? hideZoomForMap, mappedArticle, selected: selected?.id, active: openPaper?.id,
      bookPage:collectionBook.page,
      journals: [...journals.values()].filter(panel => !panel.element.hidden)
        .map(panel => ({id: panel.id, origin: panel.origin, backToSalt: panel.backToSalt,
          insertOpen:panel.insertOpen, lowerOpen:panel.lowerOpen}))};
  }

  function showRouteScene(route, saved, initial = false) {
    const openingBook = route.view === 'book';
    const bookSlot = openingBook && route.card ? placements.slotFor(route.card) : null;
    if (!openingBook && collectionBook.open) closeCollectionBook(false);
    if (saved && ['desk', 'free', 'map', 'salt', 'paper', 'periodic'].includes(saved.view)
      && ['x','y','zoom','zoomTilt','side','manualPitch','roll'].every(key => Number.isFinite(saved.pose?.[key]))
      && saved.pose.zoom >= minZoom && saved.pose.zoom <= maxZoom) {
      select(byId.has(saved.selected) ? getCard(saved.selected) : undefined);
      if (saved.mappedArticle && byId.has(saved.mappedArticle)) {
        mappedArticle = saved.mappedArticle;
        map.select(byId.get(mappedArticle));
      }
      if (flatView !== Boolean(saved.flatView)) setCameraMode(Boolean(saved.flatView));
      camera.stop();
      camera.set(saved.pose);
      hideZoomForMap = Boolean(saved.hideZoomForMap);
      syncZoomPanel();
      setView(saved.view);
      if (openingBook) {
        if (bookSlot === null && Number.isInteger(saved.bookPage)) collectionBook.setPage(saved.bookPage);
        openCollectionBook(bookSlot);
      }
      if (initial && Array.isArray(saved.journals)) {
        Promise.all(saved.journals.filter(item => byId.has(item.id) && [item.origin?.x, item.origin?.y].every(Number.isFinite))
          .map(item => window.NomadExpeditionArticle.load(item.id).then(article => ({item, article})).catch(() => null)))
          .then(entries => {
            for (const entry of entries) {
              if (!entry || journals.has(entry.item.id)) continue;
              const panel = mountSheet('article', entry.article, entry.item.origin);
              if (!panel) continue;
              panel.setInsertOpen?.(Boolean(entry.item.insertOpen), false);
              if (typeof entry.item.lowerOpen === 'boolean') panel.setLowerOpen?.(entry.item.lowerOpen, false);
              panel.backToSalt = Boolean(entry.item.backToSalt);
              journals.set(panel.id, panel);
              if (!openPaper && panel.id === saved.active) openPaper = panel;
            }
            drawCards();
            setView(view);
          });
      }
      return;
    }
    if (openingBook) {
      if (initial) flight('desk', 0);
      openCollectionBook(bookSlot);
    } else if (salt && route.scene === salt.id && byId.has(salt.id)) openSalt(initial && !salt.state, initial ? 0 : 460, !initial);
    else if (route.view === 'periodic') flight('periodic', initial ? 0 : undefined);
    else if (route.view === 'map') {
      if (byId.has(route.card)) {
        const card = getCard(route.card);
        select(card);
        if (!card) {
          mappedArticle = route.card;
          map.select(byId.get(mappedArticle));
        }
      }
      flight('map', initial ? 0 : undefined);
    } else if (byId.has(route.card)) {
      if (initial) flight('desk', 0);
      goToCard(route.card, initial && document.documentElement.dataset.tableStartup === 'pending' ? 0 : undefined);
      if (initial && selected?.id === sodiumChloride && route.card === sodiumChloride
        && new URLSearchParams(location.search).get('article') === '1') requestPaper('article');
    } else flight('desk', initial ? 0 : undefined);
  }

  function foldPaper(focusCard, panel = openPaper) {
    pendingArticle = undefined;
    if (!panel) return;
    if (journalHandleId === panel.id) journalHandleId = undefined;
    if (panel.mode === 'article') { journals.delete(panel.id); markRead(panel.id); }
    const wasActive = panel === openPaper;
    if (wasActive) openPaper = undefined;
    if (wasActive && hideZoomForPaper) {
      hideZoomForPaper = false;
      syncZoomPanel();
    }
    discardPaper(foldingPaper);
    panel.element.inert = true;
    if (panel.element.hidden) {
      if (wasActive && paperFrame) cancelAnimationFrame(paperFrame);
      if (wasActive) paperFrame = 0;
      discardPaper(panel);
    } else {
      foldingPaper = panel;
      animatePaper(panel, 0);
    }
    tabs.hidden = !selected;
    drawCards();
    updateDock();
    if (wasActive && view === 'paper') setView('free');
    if (focusCard) nodes.get(panel.id)?.focus({ preventScroll: true });
  }

  function closeStudyPaper(panel = paperFor(selected?.id) || openPaper) {
    const back = panel?.backToSalt && panel === openPaper && view === 'paper';
    foldPaper(!back, panel);
    if (back) openSalt();
  }

  function stackAt(point) {
    const worldPoint = camera.toWorld(point);
    return cards.filter(card => Math.abs(worldPoint.x - card.x) <= 95 && Math.abs(worldPoint.y - card.y) <= 152)
      .sort((a, b) => b.z - a.z);
  }

  function showStack(point, change = 0) {
    const candidates = stackAt(point);
    if (candidates.length < 2) { clearStack(); return false; }
    const ids = candidates.map(card => card.id);
    const previous = stack && stack.ids.join() === ids.join() ? stack.index : 0;
    const index = (previous + change + ids.length) % ids.length;
    stack = { ids, index, current: ids[index] };
    const inspector = $('#stack-inspector');
    inspector.hidden = false;
    inspector.innerHTML = `<span>Стопка · ${index + 1} из ${ids.length}</span><strong>${escape(byId.get(stack.current).title)}</strong>`;
    inspector.style.left = `${clamp(point.x + 18, 10, viewport.clientWidth - 214)}px`;
    inspector.style.top = `${clamp(point.y + 16, 8, viewport.clientHeight - 78)}px`;
    drawCards();
    return true;
  }

  function clearStack() {
    if (!stack) return;
    stack = undefined;
    $('#stack-inspector').hidden = true;
    drawCards();
  }

  function scenePoint(event) { return { x: event.clientX, y: event.clientY }; }

  viewport.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.shiftKey && scrollableSheet(event.target)) return;
    event.preventDefault();
    pointer = scenePoint(event);
    if (event.shiftKey && showStack(pointer, event.deltaY >= 0 ? 1 : -1)) return;
    clearStack();
    camera.stop();
    const amount = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
    camera.set(camera.anchored(camera.toWorld(pointer), pointer, camera.pose.zoom * Math.exp(-clamp(amount, -300, 300) * .0023)));
    if (!openPaper && view !== 'salt') setView('free');
  }, { passive: false });

  function touchPair() {
    const [a, b] = pointers.values();
    const dx = b.x - a.x, dy = b.y - a.y;
    return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(dx, dy)), bearing: Math.atan2(dy, dx) };
  }

  function beginTouchCamera(id, point) {
    const pair = touchPair();
    const base = beginOrbit(id, point, true);
    if (touchOrbit) return { ...base, mode: 'touch-roll', bearing: pair.bearing };
    return { ...base, mode: 'touch-camera', pair, startPoints: new Map(pointers),
      anchor: camera.toWorld(pair.middle), angles: { side: base.side, manualPitch: base.pitch, zoomTilt: 0, roll: base.roll } };
  }

  function twistCamera(base, bearing, current) {
    if (current.distance < 18) return;
    const delta = current.bearing - bearing;
    rollCamera(base, Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI);
  }

  function updateTouchCamera(base, current, parallel = true) {
    base.action ??= window.NomadTableCamera.classifyTouchGesture(base.pair, current, parallel);
    if (base.action === 'pinch') {
      if (current.distance < 18) return;
      camera.set(camera.anchored(base.anchor, base.pair.middle, base.zoom * current.distance / base.pair.distance, base.angles));
      if (!openPaper && view !== 'salt') setView('free');
    } else if (base.action === 'orbit') {
      turnOrbit(base, current.middle.x - base.pair.middle.x, current.middle.y - base.pair.middle.y);
    } else if (base.action === 'roll') twistCamera(base, base.pair.bearing, current);
  }

  function queueTouchCamera(base) {
    if (base.frame) return;
    base.firstMove ??= performance.now();
    base.frame = requestAnimationFrame(function update(now) {
      base.frame = 0;
      if (gesture !== base || pointers.size !== 2) return;
      // Group the two pointer events from the same touch sample before choosing a mode.
      const bothMoved = [...pointers].every(([id, point]) => {
        const start = base.startPoints.get(id);
        return Math.hypot(point.x - start.x, point.y - start.y) >= 1;
      });
      if (base.action || bothMoved || now - base.firstMove >= 55) updateTouchCamera(base, touchPair(), bothMoved);
      else base.frame = requestAnimationFrame(update);
    });
  }

  function scrollableSheet(target) {
    const reading = target.closest('.sheet-reading');
    return reading && reading.scrollHeight > reading.clientHeight;
  }

  function faceOffset(card, point) {
    return surfacePoint({ x: 0, y: 0, elevation: 0, angle: card.angle, tiltX: card.tiltX, tiltY: card.tiltY }, point);
  }

  function findGrip(card, point, height) {
    const side = faceOffset(card, { x: 1, y: 0 });
    const length = faceOffset(card, { x: 0, y: 1 });
    const normal = faceOffset(card, { x: 0, y: 0, z: 1 });
    const atTop = camera.toWorld(point, height);
    const above = camera.toWorld(point, height + 1);
    const deltaX = above.x - atTop.x, deltaY = above.y - atTop.y;
    const dz = -((atTop.x - card.x) * normal.x + (atTop.y - card.y) * normal.y)
      / (deltaX * normal.x + deltaY * normal.y + normal.z);
    const x = atTop.x + dz * deltaX - card.x, y = atTop.y + dz * deltaY - card.y;
    return { x: clamp(x * side.x + y * side.y + dz * side.z, -95, 95),
      y: clamp(x * length.x + y * length.y + dz * length.z, -152, 152) };
  }

  viewport.addEventListener('pointerdown', event => {
    if ((event.button < 0 || event.button > 2) || pointers.size >= 2) return;
    const point = scenePoint(event);
    const node = event.target.closest('[data-card]');
    const touch = event.pointerType === 'touch';
    const bookButton = touch && event.target.closest('[data-collection-cover], [data-collection-slot]');
    const slideJournal = event.button === 0 && event.target.closest('[data-journal-slider]') && journals.get(journalHandleId);
    if (touch) document.documentElement.dataset.touchInput = '';
    const control = event.target.closest('#table-tabs, [data-board-interactive], a, button:not(.board-card)');
    const wantsOrbit = event.button === 2 || (event.button === 0 && (event.altKey || (touch && touchOrbit && !control)));
    if (touch && !wantsOrbit && pointers.size === 0 && scrollableSheet(event.target)) return;
    const paintedTab = !wantsOrbit && event.button === 0 && !event.shiftKey && !tabs.hidden && !tabs.classList.contains('is-sliding')
      ? tableRenderer?.pickTab(point) : undefined;
    const nativeTab = event.target.closest('[data-tab]');
    if (!wantsOrbit && nativeTab && !tabs.classList.contains('has-webgl-tabs')) return;
    if (!wantsOrbit && !node && !paintedTab && !slideJournal && !bookButton &&
        event.target.closest('#table-tabs, [data-board-interactive], a, button')) return;
    viewport.dataset.focusInput = 'pointer';
    pointers.set(event.pointerId, point);
    viewport.setPointerCapture(event.pointerId);
    camera.stop();
    event.preventDefault();
    if (pointers.size > 1) {
      const cancelExtract = gesture?.mode === 'book-extract' && gesture.card;
      endMove();
      gesture = beginTouchCamera(event.pointerId, point);
      clearStack();
      if (cancelExtract) drawCards();
      return;
    }
    if (bookButton) {
      const slot = Number(bookButton.dataset.collectionSlot);
      const occupied = collectionBook.open && !collectionBook.snapshot.animating && Number.isInteger(slot)
        ? placements.snapshot().pockets[slot] : undefined;
      const extract = occupied && bookExtractGesture(event.pointerId, point, slot, occupied);
      gesture = extract ? {...extract, tapPocket:true} : {
        id:event.pointerId, mode:'book-press', start:point, point, slot, bookButton,
        origin:camera.toWorld(point), pose:{...camera.pose},
      };
      return;
    }
    if (slideJournal) {
      const width = journalSlider.getBoundingClientRect().width;
      gesture = { id: event.pointerId, mode: 'journal-slide', start: point, point, sheet: slideJournal,
        distance: clamp(Math.min(width * .54, viewport.clientWidth - point.x - 8), 31, 110) };
      return;
    }
    if (wantsOrbit) {
      gesture = beginOrbit(event.pointerId, point, touch);
      if (event.button === 2 && event.shiftKey) gesture.mode = 'mouse-roll';
      clearStack();
      return;
    }
    if (paintedTab) {
      gesture = { id: event.pointerId, mode: 'tab', action: paintedTab, start: point, moved: false };
      return;
    }
    const cardId = event.button === 0 && !event.altKey ? (event.shiftKey && stack?.current) || node?.dataset.card : undefined;
    const card = cards.find(candidate => candidate.id === cardId);
    if (card) physics.stop(card);
    const cardNode = card && nodes.get(card.id);
    const floor = cardNode ? Number(cardNode.dataset.elevation) : 0;
    const origin = camera.toWorld(point, floor);
    const sceneStage = !node && !event.target.closest('.table-paper') && !event.shiftKey && event.button === 0
      ? tableRenderer?.pickSalt(point) || salt?.pickFlat(point, Boolean(tableRenderer)) : undefined;
    const pendingThrow = Boolean(card && throwFlight?.card === card);
    const current = { id: event.pointerId, mode: 'pending', card, point, start: point, pose: { ...camera.pose }, sceneStage,
      origin, inPaper: Boolean(event.target.closest('.table-paper')),
      pendingThrow, time: performance.now(), inputTime: event.timeStamp };
    gesture = current;
    if (pendingThrow) current.catchTimer = setTimeout(() => {
      if (gesture === current && current.mode === 'pending' && atCard(current.card, current.point)) {
        catchThrow(current, current.point);
        drawCards();
      }
    }, catchDelay);
  });

  function atCard(card, point) {
    return document.elementFromPoint(point.x, point.y)?.closest('[data-card]') === nodes.get(card.id);
  }

  function catchThrow(current, point) {
    const {card} = current;
    if (throwFlight?.card !== card) return;
    current.caughtThrow = true;
    current.start = point;
    stopThrow();
  }

  function advanceLift(time) {
    if (coveringPull(gesture) || time - gesture.dragStarted < liftDelay) return false;
    if (gesture.liftStarted === undefined) {
      gesture.liftStarted = time;
      gesture.card.z = ++highest;
      gesture.raised = true;
    }
    const progress = motion.matches ? 1 : Math.min(1, (time - gesture.liftStarted) / 142);
    const rise = liftHeight * (1 - (1 - progress) ** 3);
    if (rise === gesture.liftRise) return false;
    gesture.liftRise = rise;
    return true;
  }

  function moveHeld(point, time, heightChanged = false) {
    const { card, grip, elevation } = gesture;
    const elapsed = Math.max(1, time - gesture.time);
    const world = camera.toWorld(point, elevation);
    const previous = camera.toWorld(gesture.lastPull || gesture.start, elevation);
    const underStack = gesture.startedCovered && !gesture.raised;
    const rise = gesture.liftRise;
    let poseChanged = false;
    if (!underStack && !motion.matches) {
      const lean = clamp((rise - 6) / (liftHeight - 6), 0, 1);
      const pose = gesture.swing.step({ dx: world.x - previous.x, dy: world.y - previous.y, elapsed, lift: lean });
      const initial = 1 - rise / liftHeight;
      const tiltX = pose.tiltX + gesture.grabTilt.x * initial;
      const tiltY = pose.tiltY + gesture.grabTilt.y * initial;
      poseChanged = Math.abs(card.angle - pose.heading) + Math.abs(card.tiltX - tiltX) + Math.abs(card.tiltY - tiltY) > .003;
      if (poseChanged) applyAngles(card, { heading: pose.heading, tiltX, tiltY });
    }
    const offset = faceOffset(card, grip);
    const anchor = z => {
      const at = camera.toWorld(point, z + offset.z);
      return { x: at.x - offset.x, y: at.y - offset.y };
    };
    const supports = underStack ? carrySupports.filter(surface => surface.cardOrder === undefined || surface.cardOrder < card.z)
      : carrySupports;
    const descent = underStack ? elevation : motion.matches ? -Infinity : elevation - Math.min(40, elapsed) * .34;
    const atHeight = underStack && anchor(elevation);
    const holdsPlane = atHeight && cardRest.minimum({ ...card, ...atHeight }, supports, cardDepth, card.tiltX, card.tiltY) <= elevation + .005;
    const placed = holdsPlane ? { ...atHeight, elevation }
      : cardRest.carried(card, supports, cardDepth, card.tiltX, card.tiltY, rise, anchor, descent);
    const { x, y } = placed;
    heightChanged ||= Math.abs(placed.elevation - elevation) > .003;
    gesture.elevation = placed.elevation;
    if (Math.hypot(x - card.x, y - card.y) > .005) physics.drag(card.id, x, y, Math.max(8, elapsed));
    else if (heightChanged || poseChanged) drawCards();
    const cardNode = nodes.get(card.id);
    cardNode.style.setProperty('--foil-x', `${clamp(point.x * 100 / viewport.clientWidth, 5, 95)}%`);
    cardNode.style.setProperty('--foil-y', `${clamp(point.y * 100 / viewport.clientHeight, 5, 95)}%`);
    gesture.lastPull = point;
    gesture.time = time;
  }

  function keepEdgeOpen() {
    if (edgeFrame) return;
    let previous = performance.now();
    function tick(time) {
      edgeFrame = 0;
      if (gesture?.mode !== 'card') return;
      const edge = 67;
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      const speed = (value, extent) => value < edge ? -(edge - value) / edge : value > extent - edge ? (value - extent + edge) / edge : 0;
      const pocketArea = collectionBook.open && collectionBook.contains(gesture.point);
      const x = pocketArea ? 0 : clamp(speed(gesture.point.x, width), -1.5, 1.5);
      const y = pocketArea ? 0 : clamp(speed(gesture.point.y, height), -1.5, 1.5);
      const dt = Math.min(32, time - previous);
      const lifting = advanceLift(time);
      if (x || y) {
        const pose = camera.pose;
        camera.set({ ...pose, x: pose.x - x * dt * .63, y: pose.y - y * dt * .63 });
      }
      moveHeld(gesture.point, time, lifting);
      previous = time;
      edgeFrame = requestAnimationFrame(tick);
    }
    edgeFrame = requestAnimationFrame(tick);
  }

  function beginCardDrag(current, point) {
    const card = current.card;
    clearTimeout(current.catchTimer);
    const pose = displayedPose(card);
    card.landing = undefined;
    card.turn = undefined;
    card.tiltX = pose.tiltX;
    card.tiltY = pose.tiltY;
    current.floor = current.elevation = pose.elevation;
    current.grip = findGrip({ ...card, ...pose }, point, pose.elevation);
    current.mode = 'card';
    current.dragStarted = performance.now();
    current.liftRise = 0;
    current.trail = [{ ...point, time: current.inputTime }];
    current.cardStart = {x:card.x, y:card.y, angle:card.angle, z:card.z, tiltX:card.tiltX, tiltY:card.tiltY};
    current.coverPoses = new Map();
    const startingFace = cardRest.face(card, heldPose(current));
    for (const upper of cards) {
      if (upper.z <= card.z) continue;
      const pose = displayedPose(upper);
      if (cardRest.overlapRise(cardRest.underside(upper, pose, cardDepth), startingFace) !== undefined) current.coverPoses.set(upper, pose);
    }
    current.startedCovered = current.coverPoses.size > 0;
    physics.begin(card.id, (sample, upper) => {
      const upperPose = current.coverPoses.get(upper);
      if (upperPose) return cardRest.overlapRise(cardRest.underside(upper, upperPose, cardDepth),
        cardRest.face({ ...card, ...sample }, heldPose(current)));
    });
    current.grabTilt = { x: card.tiltX, y: card.tiltY };
    current.swing = window.NomadTableDragPose.create({ grip: current.grip, heading: card.angle });
    select(card);
    keepEdgeOpen();
  }

  function handOffJournal(current, point, inputTime) {
    const card = getCard(current.sheet.id);
    current.sheet.element.hidden = true;
    current.sheet.setWebGL(false);
    current.sheet.element.inert = true;
    current.journalStart = {x: card.x, y: card.y, z: card.z, angle: card.angle, tiltX: card.tiltX, tiltY: card.tiltY};
    Object.assign(current, { card, start: point, point, time: performance.now(), inputTime, journalCarry: current.sheet });
    beginCardDrag(current, point);
  }

  function releaseVelocity(drag, now) {
    if (motion.matches || (drag.card.id === salt?.id && salt.state && salt.state.mode !== 'free')) return;
    const last = drag.trail.at(-1);
    if (now - last.time > 100) return;
    const first = drag.trail[0];
    const elapsed = Math.max(16, last.time - first.time);
    if (Math.hypot(last.x - first.x, last.y - first.y) / elapsed < .42) return;
    const a = camera.toWorld(first, drag.elevation);
    const b = camera.toWorld(last, drag.elevation);
    const dx = b.x - a.x, dy = b.y - a.y;
    const gain = Math.min(.62 / elapsed, 1.8 / Math.max(1, Math.hypot(dx, dy)));
    return { x: dx * gain, y: dy * gain };
  }

  viewport.addEventListener('pointermove', event => {
    pointer = scenePoint(event);
    if (!gesture || !pointers.has(event.pointerId)) {
      if (event.shiftKey) showStack(pointer);
      else clearStack();
      return;
    }
    pointers.set(event.pointerId, pointer);
    if (gesture.mode === 'wait-release') return;
    if (gesture.mode === 'touch-roll') {
      twistCamera(gesture, gesture.bearing, touchPair());
      return;
    }
    if (gesture.mode === 'touch-camera') {
      queueTouchCamera(gesture);
      return;
    }
    const dx = pointer.x - gesture.start.x;
    const dy = pointer.y - gesture.start.y;
    gesture.point = pointer;
    if (gesture.mode === 'book-extract') { moveBookExtract(gesture, pointer); return; }
    if (gesture.mode === 'book-press') {
      if (Math.hypot(dx,dy) < 9) return;
      gesture.mode = 'pan';
      viewport.classList.add('is-panning');
    }
    if (gesture.mode === 'journal-slide') {
      const progress = dx > 0 && dx > Math.abs(dy) * 1.15 ? clamp(dx / gesture.distance, 0, 1) : 0;
      journalSlider.style.setProperty('--journal-progress', String(progress));
      if (progress === 1) handOffJournal(gesture, pointer, event.timeStamp);
      return;
    }
    if (gesture.mode === 'tab') {
      if (Math.hypot(dx, dy) > 9) gesture.moved = true;
      return;
    }
    if (gesture.mode === 'mouse-roll') {
      rollCamera(gesture, dx * .16);
      return;
    }
    if (gesture.mode === 'orbit') {
      if (!gesture.moved && Math.hypot(dx, dy) < 2) return;
      gesture.moved = true;
      turnOrbit(gesture, dx, dy);
      return;
    }
    if (gesture.mode === 'pending') {
      if (Math.hypot(dx, dy) < (event.pointerType === 'touch' ? 9 : 5)) return;
      clearStack();
      if (gesture.pendingThrow && !gesture.caughtThrow && !atCard(gesture.card, pointer)) {
        clearTimeout(gesture.catchTimer);
        gesture.card = undefined;
      }
      if (gesture.card) {
        if (hasOpenJournal(gesture.card.id)) return;
        if (openPaper?.mode === 'tree') foldPaper(false);
        if (gesture.pendingThrow && !gesture.caughtThrow) {
          gesture.start = pointer;
          catchThrow(gesture, pointer);
        }
        beginCardDrag(gesture, gesture.start);
      } else {
        gesture.mode = 'pan';
        if (view === 'paper') setView('free');
        viewport.classList.add('is-panning');
      }
      if (!openPaper && view !== 'salt') setView('free');
    }
    if (gesture.mode === 'card') {
      if (gesture.journalCarry && Math.hypot(dx, dy) > 4) gesture.journalMoved = true;
      for (const sample of event.getCoalescedEvents?.() ?? []) {
        gesture.trail.push({ ...scenePoint(sample), time: sample.timeStamp });
      }
      gesture.trail.push({ ...pointer, time: event.timeStamp });
      gesture.trail = gesture.trail.filter(sample => event.timeStamp - sample.time <= 140);
      moveHeld(pointer, performance.now());
      if (collectionBook.open) {
        const slot = collectionBook.hit(pointer);
        const eligible = !gesture.journalCarry && !bookBlock(gesture.card) && !coveringPull(gesture);
        collectionBook.showCarry(eligible && slot !== null && placements.canPark(gesture.card.id, slot).ok ? slot : null,
          eligible && collectionBook.contains(pointer), eligible ? placements.slotFor(gesture.card.id) : null);
      }
    }
    else if (gesture.mode === 'pan') camera.set(camera.anchored(gesture.origin, pointer, gesture.pose.zoom));
  });

  function endMove(releaseTime, releasePoint) {
    const released = releaseTime !== undefined;
    clearTimeout(gesture?.catchTimer);
    journalSlider.style.removeProperty('--journal-progress');
    collectionBook.showCarry(null, false);
    if (gesture?.mode === 'book-extract') {
      endBookExtract(gesture, released, releasePoint);
      return;
    }
    if (gesture?.mode === 'pending' && gesture.caughtThrow) {
      const now = performance.now();
      if (gesture.card.landing) gesture.card.landing.start = now;
      if (gesture.card.turn) gesture.card.turn.start = now;
      gesture.caughtThrow = false;
    }
    if (gesture?.mode === 'card') {
      const { card } = gesture;
      const now = performance.now();
      const releasedClear = !coveringPull(gesture);
      const bookPoint = releasePoint || gesture.point;
      if (collectionBook.open && bookPoint && collectionBook.contains(bookPoint) && !gesture.journalCarry) {
        const drag = gesture;
        const slot = collectionBook.hit(bookPoint);
        const {x, y, angle, z} = drag.cardStart;
        physics.end(card.id);
        gesture = undefined;
        const parked = released && releasedClear && slot !== null && parkCard(card, slot, 'held-release', [x,y,angle,z]);
        if (!parked) {
          Object.assign(card, drag.cardStart);
          card.turn = card.landing = undefined;
          savePositions();
        }
        if (edgeFrame) cancelAnimationFrame(edgeFrame);
        edgeFrame = 0;
        return;
      }
      const coast = released && releasedClear && window.NomadTableSettings?.contactsEnabled() !== false
        && (!gesture.journalCarry || gesture.journalMoved) && releaseVelocity(gesture, releaseTime);
      if (!gesture.raised && releasedClear) card.z = ++highest;
      const turn = (releasedClear || gesture.raised) && !motion.matches ? gesture.swing.release() : undefined;
      card.turn = !coast && turn ? { ...turn, start: now } : undefined;
      card.landing = { ...displayedPose(card), start: now, supporting: !releasedClear };
      physics.end(card.id);
      if (released && (!gesture.journalCarry || gesture.journalMoved)) dropSalt(card, gesture.cardStart);
      else if (card.id === salt?.id && salt.state?.mode === 'pinned') moveSaltCard(card, salt.state.anchor);
      if (gesture.journalCarry) {
        const panel = gesture.journalCarry;
        if (!released || !gesture.journalMoved) {
          Object.assign(card, gesture.journalStart);
          card.landing = undefined;
          card.turn = undefined;
        }
        if (released) foldPaper(false, panel);
        else {
          panel.element.hidden = false;
          panel.element.inert = false;
        }
      }
      if (coast) startThrow(card, coast, Number(nodes.get(card.id).dataset.elevation) - cardDepth, turn, now);
      savePositions();
    }
    if (edgeFrame) cancelAnimationFrame(edgeFrame);
    edgeFrame = 0;
    viewport.classList.remove('is-panning');
  }

  function endPointer(event) {
    if (!pointers.has(event.pointerId) || !gesture) return;
    const previous = gesture;
    if (previous.frame) {
      cancelAnimationFrame(previous.frame);
      if (event.type === 'pointerup' && previous.action) updateTouchCamera(previous, touchPair());
    }
    pointers.delete(event.pointerId);
    if (pointers.size && (previous.mode === 'touch-camera' || previous.mode === 'touch-roll' || previous.mode === 'wait-release')) {
      const [[id, point]] = pointers;
      if (event.type !== 'pointerup' || previous.mode === 'wait-release') gesture = { mode: 'wait-release' };
      else if (previous.mode === 'touch-roll' && touchOrbit) gesture = beginOrbit(id, point, true);
      else gesture = { id, mode: 'pan', start: point, origin: camera.toWorld(point), pose: { ...camera.pose } };
      return;
    }
    endMove(event.type === 'pointerup' ? event.timeStamp : undefined, scenePoint(event));
    gesture = undefined;
    if (pointers.size === 1) {
      const [[id, point]] = pointers;
      gesture = touchOrbit ? beginOrbit(id, point, true)
        : { id, mode: 'pan', start: point, origin: camera.toWorld(point), pose: { ...camera.pose } };
      return;
    }
    if (event.type === 'pointerup' && (previous.card || previous.mode !== 'pending')) {
      handledPointer = { ...scenePoint(event), time: performance.now(), tab: previous.mode === 'tab' };
    }
    if (previous.mode === 'tab' && event.type === 'pointerup' && !previous.moved) {
      $(`[data-tab="${previous.action}"]`, tabs)?.click();
    }
    if (event.type === 'pointerup') {
      if (previous.mode === 'book-press') {
        if (previous.bookButton.hasAttribute('data-collection-cover')) toggleCollectionBook();
        else collectionBook.tapSlot(previous.slot);
      } else if (previous.mode === 'book-extract' && previous.tapPocket && !previous.card) {
        collectionBook.tapSlot(previous.slot);
      }
    }
    if (previous.mode === 'pending' && event.type === 'pointerup') {
      clearStack();
      if (previous.sceneStage) salt?.choose(previous.sceneStage);
      else if (previous.card) {
        select(previous.card, true);
        journalHandleId = journals.has(previous.card.id) ? previous.card.id : undefined;
      } else if (!previous.inPaper) select(undefined);
    }
    drawCards();
    updateDock();
  }

  viewport.addEventListener('pointerup', endPointer);
  viewport.addEventListener('contextmenu', event => { if (!event.target.closest('a, button:not(.board-card)')) event.preventDefault(); });
  viewport.addEventListener('pointercancel', endPointer);
  viewport.addEventListener('lostpointercapture', endPointer);

  function listCatalog() {
    const query = $('#catalog-query').value.trim().toLowerCase().replaceAll('ё', 'е');
    const category = $('#catalog-filter').value;
    const group = collectionGroups.get(catalogGroup.value);
    const results = articles.filter(article => {
      const text = [article.title, displayTitle(article), secondaryName(article), article.english, article.indonesian,
        ...(article.aliases ?? [])].join(' ').toLowerCase().replaceAll('ё', 'е');
      return (catalogMode !== 'mine' || mine(article.id)) && (catalogMode !== 'amed' || amed.has(article.id))
        && (!category || category === article.type) && (!group || group.articleIds.includes(article.id))
        && query.split(/\s+/).every(word => text.includes(word));
    });
    $('#catalog-status').textContent = results.length ? t('search.count', {number:results.length}) : catalogMode === 'mine' && !query
      ? t('search.emptyMine') : t('search.empty');
    $('#catalog-results').innerHTML = results.map(article => `<li><button type="button" data-find="${article.id}">
      <img src="${thumb(article.id)}" alt="" width="46" height="46" loading="lazy"><span><strong>${escape(displayTitle(article))}</strong>
      <small>${escape(secondaryName(article) || labelFor(article.type))}</small></span><span aria-hidden="true">↗</span></button></li>`).join('');
  }

  function showCatalog(route) {
    if (!route.panel) {
      if (catalog.open) {
        catalog.close();
        if (document.activeElement === document.body) viewport.focus({preventScroll: true});
      }
      return;
    }
    catalogMode = route.panel;
    const heading = $('#catalog-title');
    const query = $('#catalog-query');
    heading.textContent = t({ mine: 'search.mine', amed: 'search.amed', collection: 'table.collection', search: 'search.heading' }[route.panel]);
    query.value = route.q;
    $('#catalog-filter').value = route.kind;
    catalogGroup.value = route.group;
    listCatalog();
    if (!catalog.open) catalog.showModal();
    (route.panel === 'search' ? query : heading).focus({preventScroll: true});
  }

  function refineCatalog() {
    navigation.refine({q: $('#catalog-query').value, kind: $('#catalog-filter').value, group: catalogGroup.value});
    listCatalog();
  }

  document.addEventListener('click', event => {
    if (event.target.closest('[data-table-home]') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      navigation.go({view: 'desk'});
      return;
    }
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-collection-book')) { toggleCollectionBook(); return; }
    if (event.detail && button.dataset.tab && handledPointer?.tab && performance.now() - handledPointer.time < 450
      && Math.hypot(event.clientX - handledPointer.x, event.clientY - handledPointer.y) < 14) return;
    const { flight: next, paper: mode, layer, catalog: list, find, card } = button.dataset;
    if (next) navigation.go({view: next, card: next === 'map' ? selected?.id || mappedArticle : undefined});
    else if (mode) {
      if (mode === 'article' && selected?.id === salt?.id && view === 'salt') returnToSalt = true;
      requestPaper(mode);
    } else if (button.hasAttribute('data-collapse')) closeStudyPaper();
    else if (button.hasAttribute('data-salt-open')) navigation.go({scene: salt.id});
    else if (button.hasAttribute('data-align')) alignCard(selected);
    else if (layer) toggleRange(layer);
    else if (list) navigation.open(list);
    else if (find) navigation.go({card: find});
    else if (button.hasAttribute('data-catalog-close')) navigation.close();
    else if (button.hasAttribute('data-random')) {
      const pool = articles.filter(article => !mine(article.id));
      const choices = pool.length ? pool : articles;
      navigation.go({card: choices[Math.floor(Math.random() * choices.length)].id});
    } else if (card) {
      // Touch browsers can deliver a retargeted click without the expected capture sequence.
      const fromHandledPointer = event.detail && handledPointer && performance.now() - handledPointer.time < 450
        && Math.hypot(event.clientX - handledPointer.x, event.clientY - handledPointer.y) < 14;
      if (fromHandledPointer) return;
      if (selected?.id !== card) select(cards.find(item => item.id === card));
      if (event.detail) return;
      if (journals.has(card)) {
        journalHandleId = card;
        placeJournalSlider();
        journalSlider.focus({preventScroll: true});
        return;
      }
      const rect = button.getBoundingClientRect();
      if (rect.right < 0 || rect.bottom < 0 || rect.left > viewport.clientWidth || rect.top > viewport.clientHeight) goToCard(card);
    }
  });

  document.addEventListener('keydown', event => {
    viewport.dataset.focusInput = 'keyboard';
    if (event.key === 'Shift' && pointer && !gesture) showStack(pointer);
    if (catalog.open || gestureHelp.open || $('#table-settings').open) return;
    if (event.key === 'Escape') {
      if (gesture?.mode === 'book-extract' || (collectionBook.open && gesture?.mode === 'card')) {
        endMove();
        gesture = undefined;
        pointers.clear();
        drawCards();
      } else if (collectionBook.open) toggleCollectionBook();
      else if (pendingArticle) {
        pendingArticle = undefined;
        returnToSalt = false;
      } else if (openPaper) closeStudyPaper();
      else if (stack) clearStack();
      else if (selected) select(undefined);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input, select, textarea, [contenteditable]')) return;
    if (event.key === 'Home') {
      event.preventDefault();
      resetCameraAngle();
      return;
    }
    const step = { ArrowLeft: [56, 0], ArrowRight: [-56, 0], ArrowUp: [0, 56], ArrowDown: [0, -56] }[event.key];
    if (step) {
      if (scrollableSheet(event.target)) return;
      event.preventDefault();
      const card = cards.find(item => item.id === event.target.dataset.card);
      if (card && openPaper?.mode !== 'tree') {
        if (hasOpenJournal(card.id) || (card.id === salt?.id && salt.state?.mode === 'pinned')) return;
        if (throwFlight?.card === card) stopThrow();
        physics.begin(card.id);
        physics.drag(card.id, card.x - step[0] / 4, card.y - step[1] / 4);
        if (!physics.covering(card.id).length) card.z = ++highest;
        physics.end(card.id);
        select(card);
        savePositions();
      } else {
        camera.stop();
        camera.set({ ...camera.pose, x: camera.pose.x + step[0], y: camera.pose.y + step[1] });
        if (!openPaper && view !== 'salt') setView('free');
      }
    } else if (['+', '=', '-', '−'].includes(event.key)) {
      event.preventDefault();
      const factor = event.key === '+' || event.key === '=' ? 1.2 : 1 / 1.2;
      zoomCentered(camera.pose.zoom * factor);
    } else if (event.key === '0') navigation.go({view: 'desk'});
  });

  document.addEventListener('keyup', event => { if (event.key === 'Shift') clearStack(); });
  window.addEventListener('blur', clearStack);
  $('#catalog-query').addEventListener('input', refineCatalog);
  $('#catalog-filter').addEventListener('change', refineCatalog);
  catalogGroup.addEventListener('change', refineCatalog);
  for (const {id, title} of collectionGroups.values()) catalogGroup.append(new Option(title, id));
  catalog.addEventListener('cancel', event => { event.preventDefault(); navigation.close(); });
  $('#catalog-query').addEventListener('keydown', event => { if (event.key === 'Enter') $('#catalog-results button')?.click(); });
  zoomRange.addEventListener('input', () => zoomCentered(minZoom * Math.exp(Number(zoomRange.value) * zoomSpan / 1000)));
  zoomIn.addEventListener('click', () => zoomCentered(camera.pose.zoom * 1.2));
  zoomOut.addEventListener('click', () => zoomCentered(camera.pose.zoom / 1.2));
  cameraMode.addEventListener('click', () => setCameraMode(!flatView));
  touchOrbitButton.addEventListener('click', () => setTouchOrbit(!touchOrbit));
  $('[data-gesture-help]').addEventListener('click', () => gestureHelp.showModal());
  $('[data-gesture-close]').addEventListener('click', () => gestureHelp.close());
  journalSlider.addEventListener('click', event => {
    if (!event.detail) closeStudyPaper(journals.get(journalHandleId));
  });
  window.addEventListener('pointermove', moveGlassLight, { passive: true });
  window.addEventListener('pointerdown', moveGlassLight, { passive: true });
  window.addEventListener('blur', dimGlass);
  if (navigator.maxTouchPoints) document.documentElement.dataset.touchInput = '';
  for (const element of all('[data-icon]')) {
    element.innerHTML = icon(element.dataset.icon, Boolean(element.closest('.glass-panel')));
  }
  setupZoomRuler();
  setupMobilePanels();
  setupFullscreen();
  $('[data-map-amed]').addEventListener('click', () => {
    setView('map');
    const frame = visibleFrame();
    const railOpen = compact() && !zoomRuler.classList.contains('is-panel-collapsed');
    const clearWidth = railOpen ? Math.min(frame.width, zoomRuler.getBoundingClientRect().left - frame.x - 8) : frame.width;
    const x = railOpen ? frame.x + Math.min(clearWidth * .37, clearWidth - 167) : frame.x + clearWidth / 2;
    camera.fly(camera.anchored(map.amedWorld, {x, y:frame.y + frame.height / 2},
      1.12), 415, false);
  });
  restoreCards();
  announceStatus();
  navigation.start();
  new ResizeObserver(() => {
    if (camera.resize() && ['map', 'periodic'].includes(view) && camera.pose.zoom < .23 && !camera.flying) {
      camera.set(camera.fit(view === 'map' ? mapStation : periodicStation, mapOverviewFrame(), 1.3,
        {side:0, manualPitch:0, roll:0}));
    }
  }).observe(viewport);

  function restoreFlatTable() {
    startupPage.dataset.tableStartup = 'flat';
    const renderer = tableRenderer;
    tableRenderer = undefined;
    collectionBook.expectRenderer(false);
    readyMeshes.clear();
    delete viewport.dataset.renderer;
    viewport.classList.remove('has-table-webgl');
    renderer?.destroy();
    syncPaper();
    drawCards();
  }

  const startupPage = document.documentElement;
  const awaitingWebGL = () => startupPage.dataset.tableStartup === 'pending';
  if (awaitingWebGL()) {
    collectionBook.expectRenderer(true);
    window.addEventListener('nomad-table-startup-timeout', restoreFlatTable, {once: true});
    import('./table-render.js?v=collection-light1').then(async ({ makeTableRenderer }) => {
      if (!awaitingWebGL()) return;
      const renderer = await makeTableRenderer({
        viewport, camera, tabs, woodRect, map, mapRect, periodicRect, onUnavailable: restoreFlatTable,
        onCollectionBookReady() { collectionBook.setWebGL(true); },
        onCollectionBookFrame(now) { collectionBook.afterWebGLFrame(now); },
        onCollectionBookError() { collectionBook.expectRenderer(false); },
        onFirstFrame() {
          viewport.dataset.renderer = 'webgl2';
          startupPage.dataset.tableStartup = 'webgl';
        },
        onCardReady(id) {
          readyMeshes.add(id);
          const card = cards.find(item => item.id === id);
          if (tableRenderer && card) nodes.get(id).classList.add('has-mesh');
        },
      });
      if (!awaitingWebGL()) { renderer.destroy(); return; }
      tableRenderer = renderer;
      renderer.setElementSpecimen(activeSpecimen);
      salt?.render();
      drawCards();
      updateDock();
      syncPaper();
    }).catch(() => {
      if (awaitingWebGL() || tableRenderer) restoreFlatTable();
    });
  }
})();
