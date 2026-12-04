'use strict';

(() => {
  const geometry = window.NomadCollectionBookLayout;

  function create({world, dock, origin, entries, placements, articleFor, thumb, titleFor, levelFor,
    onToggle, onPocketPointerDown, place, withdraw, locate, paint, unproject}) {
    const slotsPerSpread = geometry.slotCount;
    const pageCount = Math.max(1, Math.ceil(entries / slotsPerSpread));
    const scale = origin.scale ?? geometry.scale;
    const pages = {...geometry.pageBounds(origin), elevation: 13.35 * scale};
    const cover = {...geometry.closedBounds(origin), elevation: 33.04 * scale};
    const openBounds = geometry.openBounds(origin);
    const inMotion = {...geometry.movingBounds(origin), elevation:cover.elevation};
    const pockets = geometry.pocketRects(origin);
    const relative = rect => ({...rect, x: rect.x - pages.x, y: rect.y - pages.y});
    let opened = false;
    let progress = 0;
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
    let animating = false;
    let cardEligibility = {};
    let uiKey;
    let contentsKey;
    let content;
    let snapshot;

    const view = window.NomadCollectionBook.mount({
      world, dock, rect: pages, closedRect: relative({...cover, elevation:geometry.closedCaseElevation * scale}), slots: pockets.map(relative),
      articleFor, thumb, titleFor,
      onToggle,
      onWithdraw: withdraw,
      onPlace: place,
      onLocate: locate,
      onPocketPointerDown,
      onPocketSelect: select,
      onPage: delta => setPage(page + delta),
    });

    function refresh(eligibility = cardEligibility) {
      cardEligibility = eligibility;
      const {pockets:ids, slots = ids} = placements.snapshot();
      if (selected !== null && !slots[selected]) selected = null;
      const domState = {open:opened, ids, homes:slots, page, pageCount, hovered, selected, webgl, carrying, carrySlot,
        extracting, ...eligibility};
      const nextUIKey = JSON.stringify(domState);
      if (uiKey !== nextUIKey) {
        uiKey = nextUIKey;
        view.render(domState);
      }
      const first = page * slotsPerSpread;
      const visible = slots.slice(first, first + slotsPerSpread).map((id, index) => {
        const slot = first + index;
        if (!id || slot === extracting) return null;
        return [id, !ids[slot], levelFor(id)];
      });
      const key = JSON.stringify(visible);
      if (key !== contentsKey) {
        contentsKey = key;
        content = visible.map(item => {
          if (!item) return null;
          const [id, away, level] = item;
          return {id, away, level, title:titleFor(articleFor(id)), image:away ? undefined : thumb(id)};
        });
      }
      publish();
    }

    function publish() {
      const mesh = webgl || transition?.clock !== 'flat';
      if (snapshot?.open === progress && snapshot.target === opened && snapshot.animating === animating
        && snapshot.mesh === mesh && snapshot.slots === content) return;
      snapshot = {...origin, open:progress, target:opened, animating, mesh, slots:content, bounds:animating || progress > .002 ? inMotion : cover};
      view.setPose(progress, animating);
      paint(snapshot);
    }

    function select(slot) {
      if (!Number.isInteger(slot)) return;
      const {pockets, slots = pockets} = placements.snapshot();
      if (!slots[slot]) return;
      page = Math.floor(slot / slotsPerSpread);
      selected = slot;
      refresh();
    }

    function setPage(value) {
      if (!Number.isInteger(value)) return;
      const next = Math.max(0, Math.min(pageCount - 1, value));
      if (page === next) return;
      page = next;
      selected = hovered = null;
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
      publish();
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

    function setOpen(value, {immediate = false, onSettled} = {}) {
      if (opened === value) return;
      opened = value;
      if (!opened) focusAfterTurn = undefined;
      hovered = selected = extracting = carrySlot = null;
      carrying = false;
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
      else if (clock === 'waiting') waitTimer = setTimeout(useFlatClock, 3000);
    }

    function inside(point, rect) {
      return point.x >= rect.x && point.x <= rect.x + rect.width
        && point.y >= rect.y && point.y <= rect.y + rect.height;
    }

    refresh();
    return {
      get open() { return opened; },
      get page() { return page; },
      get snapshot() { return snapshot; },
      get surface() { return progress >= 1 ? pages : cover; },
      get frame() { return openBounds; },
      refresh, select, setOpen, setPage,
      pocketRect(slot) { return Number.isInteger(slot) && slot >= 0 ? pockets[slot % slotsPerSpread] : null; },
      setExtracting(slot) {
        const next = Number.isInteger(slot) ? slot : null;
        if (extracting === next) return;
        extracting = next;
        refresh();
      },
      setWebGL(value) {
        if (webgl === value) return;
        webgl = value;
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
      afterWebGLFrame(now) { advance(now, 'webgl'); },
      tapSlot(slot) { if (opened && !animating) view.tapSlot(slot); },
      hit(point) {
        if (!opened || animating) return null;
        if (unproject) {
          const worldPoint = unproject(point, pages.elevation);
          const index = pockets.findIndex(rect => inside(worldPoint, rect));
          return index < 0 ? null : page * slotsPerSpread + index;
        }
        const slot = view.slotAt(point.x, point.y);
        return Number.isInteger(slot) && slot >= 0 ? slot : null;
      },
      contains(point) {
        if (!unproject) return view.containsPoint(point.x, point.y);
        const box = opened ? pages : cover;
        return inside(unproject(point, box.elevation), box);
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
        if (!animating) view.focusSlot(slot);
        else {
          focusAfterTurn = slot;
          view.focusOpen();
        }
      },
    };
  }

  window.NomadCollectionBookController = {create};
})();
