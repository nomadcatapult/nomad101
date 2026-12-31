'use strict';

(() => {
  const geometry = window.NomadCollectionBookLayout;
  const catalogueRoot = new URL('../../',document.currentScript.src);

  function create({world, dock, origin, placements, articleFor, thumb, titleFor, printFor, personalBook, initialBinding, onBindingChange,
    onOpen, onClose, onActivate, onPocketPointerDown, onSelect, place, withdraw, locate, paint, unproject, station}) {
    const slotsPerSpread = geometry.slotCount;
    const languageFor = () => window.NomadLocale?.current().primary || 'ru';
    const language = languageFor();
    let category = 'all', revision = 0;
    let pageCount = 1, categories = [], activeSlots = [], visibleSlots = [];
    let catalogKey, navigation, navigationKey;
    const members = new Map();
    const scale = origin.scale ?? geometry.scale;
    const pages = {...geometry.pageBounds(origin), elevation: 13.35 * scale};
    const cover = {...geometry.closedBounds(origin), elevation: 33.04 * scale};
    const openBounds = geometry.openBounds(origin);
    const inMotion = {...geometry.movingBounds(origin), elevation:cover.elevation};
    const pockets = geometry.pocketRects(origin);
    let worldPose = station?.pose;
    const worldPoint = point => station ? station.point(point,worldPose) : point;
    const localPoint = point => station ? station.local(point,worldPose) : point;
    const surface = rect => station ? station.support(rect,worldPose) : rect;
    const footprint = rect => station ? {...rect,...station.bounds(rect,worldPose)} : rect;
    const relative = rect => ({...rect, x: rect.x - pages.x, y: rect.y - pages.y});
    let opened = false;
    let active = false;
    let progress = 0;
    let binding=initialBinding ?? window.NomadBookBinding?.current();
    let claspFrame=0;
    let turn = 0;
    let waitTimer = 0;
    let transition;
    let rendererExpected = false;
    let focusAfterTurn;
    let page = 0;
    let selected = null;
    let hovered = null;
    let carrying = false;
    let carrySlot = null;
    let webgl = false;
    let extracting = null;
    let batchFlight = null;
    let animating = false;
    let cardEligibility = {};
    let uiKey;
    let contentsKey;
    let content;
    let snapshot;
    const prints = new Map();
    const printing = [];
    let activePrints = 0;

    // Small displays need the same budget even when WebKit reports no touch points.
    const shortSide = Math.min(innerWidth,innerHeight);
    const compactPrints = shortSide <= 540 || (shortSide <= 1024 &&
      (navigator.maxTouchPoints > 0 || /iPhone|iPad|iPod/.test(navigator.userAgent)));
    const sparePrints = compactPrints ? 1 : 4;
    let visiblePrints = new Set();
    const transferPrints = new Set();
    let warmKey;
    let idleTicket;
    let afterPrints;
    let printVersion = 0;
    // Addresses beyond the last catalogue spread exist only in the view.
    // The editor remains the sole owner of the record and its placement.
    const personal = new Map();
    const personalKey = id => 'personal:' + id;
    const isPersonal = id => typeof id === 'string' && id.startsWith('personal:');
    let personalVersion = 0;
    function bookSnapshot() {
      const {pockets, slots = pockets} = (personalBook?.id ?? 'atlas') !== 'atlas'
        ? {pockets:[]} : placements.snapshot({includeDeck:false});
      if (!personalBook || batchFlight) return {pockets, slots};
      const rows = personalBook.rows() ?? [];
      if (!rows.length && !personal.size) return {pockets, slots};
      const homes = slots.slice(), ids = pockets.slice(), present = new Set();
      const language = languageFor();
      for (const row of rows) {
        if (!row?.id) continue;
        const key = personalKey(row.id);
        if (present.has(key)) continue;
        present.add(key);
        const slot = homes.length;
        const old = personal.get(key);
        const subtitle = window.NomadPersonalCard?.subtitle?.(row) || '';
        const printKey = window.NomadPersonalCard?.printKey?.(row,language) ?? row.body;
        const changed = !old || old.language !== language || old.subtitle !== subtitle || old.printKey !== printKey || ['title','color','pattern','image','cover']
          .some(field => old.row[field] !== row[field]);
        if (changed || old.slot !== slot) {
          if (changed) prints.delete(key);
          personal.set(key,{slot, language, subtitle, printKey, row:{...row}});
          personalVersion++;
        }
        homes.push(key);
        ids[slot] = key;
      }
      for (const key of personal.keys()) if (!present.has(key)) {
        prints.delete(key);
        personal.delete(key);
        personalVersion++;
      }
      return {slots:homes,pockets:ids};
    }

    function personalFace(id) {
      const item = personal.get(id);
      if (!item) return;
      const cached = prints.get(id);
      if (cached) return cached;
      const entry = {key:String(++printVersion)};
      prints.set(id,entry);
      trimPrints();
      entry.ready = queuePrint(id,0,async () => {
        if (prints.get(id) !== entry) return;
        const picture = await personalBook.face(item.row);
        if (prints.get(id) === entry) return entry.canvas = picture;
      }).then(canvas => {
        if (!canvas && prints.get(id) === entry) {
          prints.delete(id);
          uiKey = undefined;
        }
        return canvas;
      });
      return entry;
    }
    const idle = window.requestIdleCallback?.bind(window) ?? (fn => setTimeout(fn, 240));
    const cancelIdle = window.cancelIdleCallback?.bind(window) ?? clearTimeout;

    function runPrints() {
      while (activePrints < 2 && printing.length) {
        const job = printing.shift();
        activePrints++;
        Promise.resolve().then(job.paint).then(job.resolve, () => job.resolve(undefined)).finally(() => {
          activePrints--;
          runPrints();
        });
      }
      if (!activePrints && afterPrints) {
        idleTicket = idle(afterPrints);
        afterPrints = undefined;
      }
    }

    // Foreground thumbnails first, then detail tiles, then speculative thumbnails.
    function queuePrint(id, priority, paint) {
      return new Promise(resolve => {
        const at = printing.findIndex(job => job.priority > priority);
        printing.splice(at < 0 ? printing.length : at, 0, {id, priority, paint, resolve});
        runPrints();
      });
    }

    function trimPrints() {
      // Offscreen canvases stay reusable. Drop references without clearing a
      // canvas that may still be drawn by the outgoing edition or a desk card.
      const spare = [...prints.keys()].filter(id => !visiblePrints.has(id) && !transferPrints.has(id));
      const limit = opened || compactPrints ? sparePrints : slotsPerSpread + sparePrints;
      for (const id of spare.slice(0, Math.max(0, spare.length - limit))) prints.delete(id);
    }

    // Pocket thumbnails are shared by the DOM and 3D book. A full page of
    // 40 half-scale prints alone retains 55 MiB before GPU copies.
    const renderPrint = (data, detail=false) => window.NomadCardPrint.render({
      ...data, printScale:compactPrints && !detail ? (shortSide <= 540 ? .125 : .25) : .5, strongPrint:true
    });

    function officialFace(id, priority = 0) {
      if (isPersonal(id)) return personalFace(id);
      const data = printFor(id);
      const illustration = thumb(id) || data.illustration;
      const key = JSON.stringify({...data, illustration});
      const cached = prints.get(id);
      if (cached?.sourceKey === key) {
        const queued = printing.find(job => job.id === id && job.priority > priority && job.priority === 2);
        if (queued) {
          queued.priority = priority;
          printing.sort((a, b) => a.priority - b.priority);
        }
        prints.delete(id);
        prints.set(id, cached);
        return cached;
      }
      const entry = {sourceKey:key, key:String(++printVersion), detail:isCurrent => queuePrint(id, 1, async () => {
        if (!isCurrent()) return;
        const article = await window.NomadExpeditionArticle?.load(id);
        const source = article?.images?.[0];
        if (!isCurrent()) return;
        const full = source ? new URL(source, catalogueRoot).href : printFor(id).illustration;
        if (!full || (illustration && full === new URL(illustration, location.href).href)) return;
        return renderPrint({...data, illustration:full, requireArtwork:true}, true);
      })};
      prints.set(id, entry);
      trimPrints();
      entry.ready = queuePrint(id, priority, async () => {
        if (prints.get(id) !== entry) return;
        try {
          entry.canvas = await renderPrint({...data, illustration, requireArtwork:Boolean(illustration)});
        } catch (error) {
          if (!data.illustration || data.illustration === illustration || prints.get(id) !== entry) throw error;
          entry.canvas = await renderPrint({...data, requireArtwork:true});
        }
        return entry.canvas;
      }).then(canvas => {
        if (!canvas && prints.get(id) === entry) {
          prints.delete(id);
          uiKey = undefined;
        }
        return canvas;
      });
      return entry;
    }

    const tableReady = () => document.readyState !== 'loading' &&
      ['flat','webgl'].includes(document.documentElement.dataset.tableStartup);
    let quietTimer;
    function prewarmVisible() {
      if (idleTicket !== undefined || document.hidden || !tableReady()) return;
      const {slots, pockets} = placements.snapshot();
      const homes = slots || pockets;
      const indices = opened
        ? activeSlots.slice((page + 1) * slotsPerSpread, (page + 2) * slotsPerSpread)
        : visibleSlots;
      const ids = indices.map(slot => homes[slot]).filter(Boolean).slice(0, sparePrints);
      if (!ids.length) return;
      const nextKey = JSON.stringify([languageFor(), ids]);
      if (warmKey === nextKey) return;
      warmKey = nextKey;
      let lastCamera = world.style.transform;
      function next() {
        idleTicket = undefined;
        if (nextKey !== warmKey || !ids.length) return;
        if (document.hidden || !tableReady()) { warmKey = undefined; return; }
        const camera = world.style.transform;
        if (camera !== lastCamera || document.querySelector('#table-viewport:is(:active,.is-panning)')) {
          lastCamera = camera;
          quietTimer = setTimeout(() => { if (nextKey === warmKey) idleTicket = idle(next); }, 200);
          return;
        }
        if (activePrints || printing.length) {
          afterPrints = next;
          return;
        }
        officialFace(ids.shift(), 2).ready.then(() => {
          if (ids.length && nextKey === warmKey && idleTicket === undefined) idleTicket = idle(next);
        });
      }
      idleTicket = idle(next);
    }

    function updatePrintDemand(slots) {
      const wanted = new Set(opened ? visibleSlots.map(slot => slots[slot]).filter(Boolean) : []);
      if (wanted.size === visiblePrints.size && [...wanted].every(id => visiblePrints.has(id))) return;
      visiblePrints = wanted;
      warmKey = undefined;
      clearTimeout(quietTimer);
      afterPrints = undefined;
      if (idleTicket !== undefined) cancelIdle(idleTicket);
      idleTicket = undefined;
      for (let i = printing.length - 1; i >= 0; i--) {
        const job = printing[i];
        if (wanted.has(job.id) || transferPrints.has(job.id)) continue;
        printing.splice(i, 1);
        job.resolve(undefined);
        if (job.priority !== 1) prints.delete(job.id);
      }
      trimPrints();
    }

    // Table transfers can request the following page before the folios turn.
    function transferFace(id) {
      if (!visiblePrints.has(id)) {
        transferPrints.delete(id);
        transferPrints.add(id);
        if (transferPrints.size > slotsPerSpread) transferPrints.delete(transferPrints.values().next().value);
      }
      return officialFace(id);
    }

    let lockedEdition = null, focusAfterEdition = null, lastWebGLEdition = -1;

    function finishEdition(number, fromWebGL) {
      if (fromWebGL) lastWebGLEdition = number;
      if (number !== lockedEdition || fromWebGL !== webgl) return;
      lockedEdition = null;
      refresh();
      if (focusAfterEdition !== null && visibleSlots.includes(focusAfterEdition)) view.focusSlot(focusAfterEdition);
      focusAfterEdition = null;
    }
    window.addEventListener('nomad-book-edition-ready', event => finishEdition(event.detail?.revision,true));

    const view = window.NomadCollectionBook.mount({
      world, dock, rect: pages, closedRect: relative({...cover, elevation:geometry.closedCaseElevation * scale}),
      slots: pockets.map(rect => ({...relative(rect), hit:relative(rect.hit)})),
      articleFor, thumb, titleFor, officialFace, language,
      personalFor:id => personal.get(id)?.row,
      personalSubtitle:id => personal.get(id)?.subtitle,
      onOpen, onClose,
      onWithdraw:(id,slot) => isPersonal(id) ? takePersonal(id,slot) : withdraw?.(id,slot),
      onPlace(slot) {
        if (place?.(slot)) onActivate?.();
      },
      onLocate: locate,
      onPocketPointerDown(event, slot, id) {
        onActivate?.();
        onPocketPointerDown?.(event, slot, id);
      },
      onPocketSelect(slot,id) {
        onActivate?.();
        select(slot);
      },
      onPage(delta) {
        onActivate?.();
        setPage(page + delta);
      },
      onCategory(id) {
        onActivate?.();
        setCategory(id);
      },
      onEditionReady:number => finishEdition(number,false),
    });
    const warmCover = () => { if (!opened) prewarmVisible(); };
    for (const control of [view.element.querySelector('[data-collection-cover]'), dock.querySelector('#dock-navigation [data-flight="book"]')]) {
      if (!control) continue;
      control.addEventListener('focusin', warmCover);
      control.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') warmCover(); });
      control.addEventListener('pointerdown', warmCover, {passive:true});
    }
    const startup = new MutationObserver(readyToWarm);
    function readyToWarm() {
      if (!tableReady()) return;
      startup.disconnect();
      setTimeout(warmCover, 550);
    }
    startup.observe(document.documentElement, {attributes:true, attributeFilter:['data-table-startup']});
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', readyToWarm, {once:true});
    readyToWarm();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) prewarmVisible(); });

    // The physical shelf contains permanent home addresses. Only the printed
    // edition is paginated and filtered, including homes whose card is on the desk.
    function indexCatalog(homes) {
      const key = JSON.stringify([languageFor(),homes]);
      if (key === catalogKey) return;
      catalogKey = key;
      const labels = window.NomadCollectionBook.labelsFor(languageFor());
      members.clear();
      const all = [];
      let count = 0;
      homes.forEach((id, slot) => {
        all.push(id ? slot : null);
        if (!id) return;
        count++;
        const type = isPersonal(id) ? 'personal' : articleFor(id)?.type;
        if (type) {
          if (!members.has(type)) members.set(type, []);
          members.get(type).push(slot);
        }
      });
      while (all.length && all[all.length-1] === null) all.pop();
      const types = [...new Set([...Object.keys(labels.categories), ...members.keys()])];
      categories = [{id:'all', label:labels.all, count}, ...types.filter(type => members.has(type))
        .map(id => ({id, label:labels.categories[id] || id, count:members.get(id).length}))];
      members.set('all', all);
      if (!members.has(category)) category = 'all';
      navigationKey = undefined;
    }

    function refresh(eligibility = cardEligibility) {
      cardEligibility = eligibility;
      const {pockets:ids, slots} = bookSnapshot();
      indexCatalog(slots);
      activeSlots = members.get(category);
      pageCount = Math.max(1, Math.ceil(activeSlots.length / slotsPerSpread));
      page = Math.min(page, pageCount-1);
      visibleSlots = Array.from({length:slotsPerSpread}, (_, index) => activeSlots[page*slotsPerSpread+index] ?? null);
      updatePrintDemand(slots);
      const batchMask = batchFlight && visibleSlots.map(slot =>
        Number.isInteger(slot) && batchFlight.ids.has(slots[slot]));
      const keyNavigation = [category, page, revision, Boolean(batchFlight)].join('/');
      if (navigationKey !== keyNavigation) {
        navigationKey = keyNavigation;
        if (navigation && navigation.revision !== revision) {
          lockedEdition = opened && !animating
            && !matchMedia('(prefers-reduced-motion: reduce)').matches ? revision : null;
          focusAfterEdition = null;
        }
        const section = categories.find(item => item.id === category);
        navigation = {category, categories, title:binding?.title || (category === 'all' ? window.NomadCollectionBook.labelsFor(languageFor()).allTitle : section.label),
          count:section.count, page, pageCount, revision, instant:Boolean(batchFlight)};
      }
      if (selected !== null && !visibleSlots.includes(selected)) selected = null;
      const domState = {open:opened, active, ids, homes:slots, personalVersion, page, pageCount, visibleSlots, navigation, hovered, selected, webgl, carrying, carrySlot,
        awaitingMesh:transition?.clock === 'waiting', extracting, batchMask, editionChanging:lockedEdition !== null, ...eligibility};
      const nextUIKey = JSON.stringify(domState);
      if (uiKey !== nextUIKey) {
        uiKey = nextUIKey;
        view.render(domState);
      }
      const visible = visibleSlots.map((slot, index) => {
        const id = slots[slot];
        if (!id || slot === extracting || batchMask?.[index]) return null;
        return {id, away:!ids[slot], face:opened ? officialFace(id) : progress > .002 ? prints.get(id) : undefined};
      });
      const key = JSON.stringify(visible.map(item => item && [item.id,item.away,item.face?.key]));
      if (key !== contentsKey) {
        contentsKey = key;
        content = visible;
      }
      publish();
      if (opened) prewarmVisible();
    }

    function publish() {
      const mesh = webgl || transition?.clock !== 'flat';
      if (snapshot?.open === progress && snapshot.target === opened && snapshot.animating === animating
        && snapshot.mesh === mesh && snapshot.slots === content && snapshot.navigation === navigation) return;
      snapshot = {...origin,...worldPose, binding, open:progress, target:opened, animating, mesh, slots:content, navigation,
        bounds:footprint(animating || progress > .002 ? inMotion : cover)};
      view.setWorldPose?.(worldPoint(pages),worldPose?.yaw ?? 0);
      view.setCover?.(binding?.cover,binding?.title,binding?.offset);
      view.setPose(progress, animating);
      paint(snapshot);
    }

    function bindingState() {
      return {open:opened, category, page, slot:selected};
    }

    function bindingChanged() {
      onBindingChange?.(bindingState());
    }

    function changeBook(state, nextBinding) {
      binding = nextBinding;
      category = state.category;
      page = state.page;
      selected = state.slot;
      hovered = carrySlot = null;
      catalogKey = snapshot = undefined;
      revision++;
      refresh();
    }

    function takePersonal(key,slot) {
      const item = personal.get(key);
      if (!opened || animating || batchFlight || lockedEdition !== null || extracting !== null ||
          !item || item.slot !== slot || !visibleSlots.includes(slot)) return false;
      if (!personalBook.take(item.row.id)) return false;
      selected = null;
      refresh();
      bindingChanged();
      return true;
    }

    function showPersonal(id) {
      if (!personalBook || batchFlight || extracting !== null) return false;
      refresh();
      const item = personal.get(personalKey(id));
      if (!item) return false;
      const next = Math.floor(members.get('personal').indexOf(item.slot) / slotsPerSpread);
      if (category !== 'personal' || page !== next) revision++;
      category = 'personal';
      page = next;
      hovered = carrySlot = null;
      selected = item.slot;
      refresh();
      bindingChanged();
      if (opened) {
        if (lockedEdition !== null) focusAfterEdition = selected;
        else if (animating) focusAfterTurn = selected;
        else view.focusSlot(selected);
      }
      return true;
    }

    function select(slot) {
      const personalItem=[...personal.values()].find(item=>item.slot===slot);
      if(personalItem && !batchFlight){
        selected=slot;bindingChanged();onSelect?.(slot);refresh();return;
      }
      if (batchFlight || (personalBook?.id ?? 'atlas') !== 'atlas' || !Number.isInteger(slot)) return;
      const {pockets, slots = pockets} = placements.snapshot();
      if (!slots[slot]) return;
      const type = articleFor(slots[slot])?.type;
      const nextCategory = activeSlots.includes(slot) ? category : members.has(type) ? type : 'all';
      const nextPage = Math.floor(members.get(nextCategory).indexOf(slot) / slotsPerSpread);
      if (nextCategory !== category || nextPage !== page) {
        category = nextCategory;
        page = nextPage;
        revision++;
        hovered = carrySlot = null;
      }
      selected = slot;
      bindingChanged();
      onSelect?.(slot);
      refresh();
    }

    function clearSelection() {
      if (selected === null) return;
      selected = null;
      bindingChanged();
      refresh();
    }

    function setActive(value) {
      if (active === value) return;
      active = value;
      if (!active) {
        focusAfterTurn = undefined;
        focusAfterEdition = null;
      }
      refresh();
    }

    function setPage(value) {
      if (batchFlight || !Number.isInteger(value) || extracting !== null) return;
      const next = Math.max(0, Math.min(pageCount - 1, value));
      if (page === next) return;
      page = next;
      revision++;
      selected = hovered = carrySlot = null;
      bindingChanged();
      refresh();
    }

    function setCategory(value) {
      if (batchFlight || !members.has(value) || category === value || extracting !== null) return;
      category = value;
      page = 0;
      revision++;
      selected = hovered = carrySlot = null;
      bindingChanged();
      refresh();
    }

    // A flight borrows the permanent shelf addresses without turning a user
    // page or changing placements. Only the first portion saves the selection.
    function setBatchFlight(pageNumber, idsArray = []) {
      transferPrints.clear();
      if (pageNumber === null) {
        if (!batchFlight) { trimPrints(); return; }
        ({category, page, selected} = batchFlight.previous);
        if (!members.has(category)) category = 'all';
        batchFlight = null;
      } else {
        if (!Number.isInteger(pageNumber) || pageNumber < 0) return;
        const previous = batchFlight?.previous ?? {category, page, selected};
        batchFlight = {previous, ids:new Set(idsArray)};
        category = 'all';
        page = pageNumber;
        selected = null;
      }
      hovered = carrySlot = lockedEdition = focusAfterEdition = null;
      carrying = false;
      refresh();
    }

    function clearClock() {
      if (turn) cancelAnimationFrame(turn);
      clearTimeout(waitTimer);
      turn = waitTimer = 0;
    }

    function flatStep(now) {
      turn = 0;
      advance(now, 'flat');
      if (transition?.clock === 'flat') turn = requestAnimationFrame(flatStep);
    }

    function useFlatClock() {
      if (!transition || transition.clock === 'flat') return;
      clearClock();
      transition.clock = 'flat';
      transition.last = undefined;
      refresh();
      turn = requestAnimationFrame(flatStep);
    }

    function advance(now, clock) {
      if (transition?.clock !== clock) return;
      const step = transition;
      const duration = (step.target ? 470 : 390) * Math.abs(step.target - step.from);
      const lateFirstFrame = step.target && step.waitStarted !== undefined && now - step.waitStarted > 250;
      const elapsed = step.last === undefined ? lateFirstFrame ? duration * .18 : 16.7 : Math.max(1, now - step.last);
      step.last = now;
      // Keep intermediate cover poses when several compositor frames are missed.
      // On a responsive device the clock still follows elapsed wall time.
      step.fraction = Math.min(1, step.fraction + Math.min(.23, elapsed / duration));
      const eased = step.fraction * step.fraction * (3 - 2 * step.fraction);
      progress = step.from + (step.target - step.from) * eased;
      if (step.fraction === 1) {
        if (clock === 'waiting') clearClock();
        transition = undefined;
        animating = false;
        progress = step.target;
        publish();
        if (opened && Number.isInteger(focusAfterTurn)) view.focusSlot(focusAfterTurn);
        focusAfterTurn = undefined;
        step.onSettled?.();
        return;
      }
      publish();
    }

    // The hinge is stationary up to .12. Spend only this first part of the
    // existing motion on the tongue. A successful pull continues from here.
    function previewClasp({progress:pull=0,highlighted,pulling}) {
      if(opened || animating)return;
      if(claspFrame)cancelAnimationFrame(claspFrame);
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const target=reduced ? 0 : pulling ? .026+.09*pull : highlighted ? .026 : 0;
      const start=progress;
      if(start===target)return;
      if(pulling || reduced){progress=target;publish();return;}
      const clock=performance.now(), ms=target>start?160:start>.026?310:190;
      function frame(now) {
        const t=Math.max(0,Math.min(1,(now-clock)/ms));
        progress=t===1?target:start+(target-start)*t*t*(3-2*t);
        publish();
        if(t<1)claspFrame=requestAnimationFrame(frame);
      }
      claspFrame=requestAnimationFrame(frame);
    }
    function setOpen(value, {immediate = false, onSettled} = {}) {
      if (opened === value) return;
      if(claspFrame)cancelAnimationFrame(claspFrame);
      opened = value;
      if (!opened) {
        focusAfterTurn = undefined;
        lockedEdition = focusAfterEdition = null;
      }
      hovered = selected = extracting = carrySlot = null;
      carrying = false;
      bindingChanged();
      clearClock();
      const from = progress;
      const target = value ? 1 : 0;
      if (immediate || from === target || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        transition = undefined;
        animating = false;
        progress = target;
        refresh();
        onSettled?.();
        return;
      }
      animating = true;
      const clock = webgl ? 'webgl' : rendererExpected ? 'waiting' : 'flat';
      transition = {from, target, fraction:0, last:undefined, clock, onSettled,
        waitStarted:clock === 'waiting' ? performance.now() : undefined};
      refresh();
      if (clock === 'flat') turn = requestAnimationFrame(flatStep);
      else if (clock === 'waiting') waitTimer = setTimeout(useFlatClock, 12000);
    }

    function restoreBinding(binding) {
      if (personalBook) refresh();
      setCategory(binding.category);
      setPage(binding.page);
      if (!binding.open) return;
      setOpen(true, {immediate:true});
      if (Number.isInteger(binding.slot) && visibleSlots.includes(binding.slot)) {
        selected = binding.slot;
        refresh();
      }
    }

    function inside(point, rect) {
      return point.x >= rect.x && point.x <= rect.x + rect.width
        && point.y >= rect.y && point.y <= rect.y + rect.height;
    }

    refresh();
    return {
      get open() { return opened; },
      get active() { return active; },
      get page() { return page; },
      get selectedSlot() { return selected; },
      get editionChanging() { return lockedEdition !== null; },
      get snapshot() { return snapshot; },
      get surface() { return surface(progress >= 1 ? pages : cover); },
      get frame() { return footprint(openBounds); },
      refresh, select, showPersonal, clearSelection, setOpen, restoreBinding, bindingState, changeBook, setActive, setPage, setCategory, setBatchFlight,
      officialFace:transferFace, prewarmVisible, previewClasp,
      pocketId:slot=>bookSnapshot().pockets[slot],
      setBinding(next) {binding=next;snapshot=undefined;publish();},
      setWorldPose(next) {
        if (!next || next === worldPose) return;
        worldPose = next;
        snapshot = undefined;
        publish();
      },
      pocketRect(slot) {
        const rect = Number.isInteger(slot) && pockets[visibleSlots.indexOf(slot)];
        return rect ? surface(rect) : null;
      },
      setExtracting(slot) {
        const next = Number.isInteger(slot) ? slot : null;
        if (extracting === next) return;
        extracting = next;
        refresh();
      },
      setWebGL(value) {
        if (webgl === value) return;
        webgl = value;
        if (!value || lastWebGLEdition === lockedEdition) lockedEdition = null;
        if (value && transition?.clock === 'waiting') {
          clearClock();
          transition.clock = 'webgl';
        }
        refresh();
      },
      expectRenderer(value) {
        rendererExpected = value;
        if (!value) {
          useFlatClock();
          this.setWebGL(false);
        }
      },
      afterWebGLFrame(now, inFrame = true) {
        // Visible opening frames wait for the mesh. An offscreen hinge can already move.
        const clock = !inFrame && transition?.clock === 'waiting' ? 'waiting' : 'webgl';
        advance(now, clock);
      },
      tapSlot(slot) { if (!batchFlight && opened && !animating && lockedEdition === null) view.tapSlot(slot); },
      hit(point) {
        if (batchFlight || !opened || animating || lockedEdition !== null) return null;
        if (unproject) {
          const local = localPoint(unproject(point, pages.elevation));
          const index = pockets.findIndex(rect => inside(local, rect.hit));
          return visibleSlots[index] ?? null;
        }
        const slot = view.slotAt(point.x, point.y);
        return Number.isInteger(slot) && slot >= 0 ? slot : null;
      },
      contains(point) {
        if (!unproject) return view.containsPoint(point.x, point.y);
        const box = opened ? pages : cover;
        return inside(localPoint(unproject(point, box.elevation)), box);
      },
      showCarry(slot, active, eligibleSlot = null) {
        const target = active && Number.isInteger(eligibleSlot) ? eligibleSlot : null;
        const over = slot === target ? target : null;
        if (hovered === over && carrying === active && carrySlot === target) return;
        hovered = over;
        carrying = active;
        carrySlot = target;
        refresh();
      },
      focusCover: view.focusCover,
      focusOpen: view.focusOpen,
      focusSlot(slot) {
        if (lockedEdition !== null) focusAfterEdition = slot;
        else if (!animating) view.focusSlot(slot);
        else {
          focusAfterTurn = slot;
          view.focusOpen();
        }
      },
    };
  }

  window.NomadCollectionBookController = {create};
})();
