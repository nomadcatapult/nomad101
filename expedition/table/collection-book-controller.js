'use strict';

(() => {
  const geometry = window.NomadCollectionBookLayout;

  function create({world, dock, origin, entries, placements, articleFor, thumb, titleFor, levelFor,
    onToggle, onPocketPointerDown, place, withdraw, paint, unproject}) {
    const slotsPerSpread = geometry.slotCount;
    const pageCount = Math.max(1, Math.ceil(entries / slotsPerSpread));
    const scale = origin.scale ?? geometry.scale;
    const pages = {...geometry.pageBounds(origin), elevation: 13.35 * scale};
    const cover = {...geometry.closedBounds(origin), elevation: 33.04 * scale};
    const closedSupport = {...cover, elevation:geometry.closedCaseElevation * scale};
    const openBounds = geometry.openBounds(origin);
    const inMotion = {...geometry.movingBounds(origin), elevation:cover.elevation};
    const pockets = geometry.pocketRects(origin);
    const relative = rect => ({...rect, x: rect.x - pages.x, y: rect.y - pages.y});
    let opened = false;
    let progress = 0;
    let turn = 0;
    let page = 0;
    let selected = null;
    let hovered = null;
    let carrying = false;
    let webgl = false;
    let extracting = null;
    let animating = false;
    let cardEligibility = {};
    let uiKey;
    let contentsKey;
    let content;
    let snapshot;

    const view = window.NomadCollectionBook.mount({
      world, dock, rect: pages, closedRect: relative(cover), slots: pockets.map(relative),
      articleFor, thumb, titleFor,
      onToggle,
      onWithdraw: withdraw,
      onPlace: place,
      onPocketPointerDown,
      onPocketSelect: select,
      onPage(delta) {
        const next = Math.max(0, Math.min(pageCount - 1, page + delta));
        if (page === next) return;
        page = next;
        selected = hovered = null;
        refresh();
      },
    });

    function refresh(eligibility = cardEligibility) {
      cardEligibility = eligibility;
      const {pockets: ids} = placements.snapshot();
      if (selected !== null && !ids[selected]) selected = null;
      const domState = {open:opened, ids, page, pageCount, hovered, selected, webgl, carrying, extracting, ...eligibility};
      const nextUIKey = JSON.stringify(domState);
      if (uiKey !== nextUIKey) {
        uiKey = nextUIKey;
        view.render(domState);
      }
      const first = page * slotsPerSpread;
      const visible = ids.slice(first, first + slotsPerSpread).map((id, i) => id && first + i !== extracting ? [id, levelFor(id)] : null);
      const key = JSON.stringify(visible);
      if (key === contentsKey && snapshot?.open === progress && snapshot.animating === animating) return;
      if (key !== contentsKey) {
        contentsKey = key;
        content = visible.map(item => item && ({id:item[0], title:titleFor(articleFor(item[0])), image:thumb(item[0]), level:item[1]}));
      }
      publish();
    }

    function publish() {
      snapshot = {...origin, open:progress, animating, slots:content, bounds:progress > .002 ? inMotion : cover};
      paint(snapshot);
    }

    function select(slot) {
      if (!Number.isInteger(slot)) return;
      page = Math.floor(slot / slotsPerSpread);
      selected = placements.snapshot().pockets[slot] ? slot : null;
      refresh();
    }

    function setOpen(value, immediate = false) {
      if (opened === value) return;
      opened = value;
      hovered = selected = extracting = null;
      carrying = false;
      if (turn) cancelAnimationFrame(turn);
      turn = 0;
      const from = progress;
      const target = value ? 1 : 0;
      if (immediate || from === target || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        animating = false;
        progress = target;
        refresh();
        return;
      }
      const start = performance.now();
      const duration = (value ? 460 : 370) * Math.abs(target - from);
      animating = true;
      function step(now) {
        const fraction = Math.min(1, (now - start) / duration);
        const eased = fraction * fraction * (3 - 2 * fraction);
        progress = from + (target - from) * eased;
        animating = fraction < 1;
        publish();
        turn = fraction < 1 ? requestAnimationFrame(step) : 0;
      }
      refresh();
      turn = requestAnimationFrame(step);
    }

    function inside(point, rect) {
      return point.x >= rect.x && point.x <= rect.x + rect.width
        && point.y >= rect.y && point.y <= rect.y + rect.height;
    }

    refresh();
    return {
      get open() { return opened; },
      get snapshot() { return snapshot; },
      get surface() { return opened ? pages : closedSupport; },
      get frame() { return openBounds; },
      refresh, select, setOpen,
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
        refresh();
      },
      hit(point) {
        if (!opened || progress < .75) return null;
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
      showCarry(slot, active) {
        if (hovered === slot && carrying === active) return;
        hovered = slot;
        carrying = active;
        refresh();
      },
      focusCover: view.focusCover,
      focusOpen: view.focusOpen,
      focusSlot: view.focusSlot,
    };
  }

  window.NomadCollectionBookController = {create};
})();
