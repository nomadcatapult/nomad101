(() => {
  'use strict';
  const layout = globalThis.NomadCollectionBookLayout;
  const svgNS = 'http://www.w3.org/2000/svg';
  const meshTabs = new Map();
  const desktopPrint = matchMedia('(min-width: 661px) and (pointer: fine)');
  let projectHits, projectionRevision = 0;
  let sections = new Map(), currentId, currentLocale = 'ru';
  const languageCopy = {
    ru: {sections:'Разделы журнала', one:'карточка', few:'карточки', other:'карточек'},
    en: {sections:'Journal sections', one:'card', other:'cards'},
    id: {sections:'Bagian jurnal', other:'kartu'},
    es: {sections:'Secciones del diario', one:'tarjeta', other:'tarjetas'},
  };
  function cardFormatter(locale) {
    const copy = languageCopy[locale] || languageCopy.ru;
    const number = new Intl.NumberFormat(locale);
    const plurals = new Intl.PluralRules(locale);
    return n => number.format(n) + ' ' + (copy[plurals.select(n)] || copy.other);
  }
  function updateMesh(spec, node) {
    const section = sections.get(spec.id);
    node.visible = Boolean(section);
    if (section) node.userData.setStickerState({
      active: spec.id === currentId, label: section.label,
      language: currentLocale, compact: !desktopPrint.matches,
    });
  }
  function bindMesh(spec, node) {
    // A renderer restored after context loss can replace its old collection.
    const ink = node.getObjectByName('sticker-ink-center');
    meshTabs.set(spec.id, {spec, ref:new WeakRef(node), ink:new WeakRef(ink)});
    projectionRevision++;
    updateMesh(spec, node);
  }
  function syncMeshes() {
    for (const {spec, ref} of meshTabs.values()) {
      const node = ref.deref();
      if (node) updateMesh(spec, node);
    }
  }
  function element(tag, className) {
    const result = document.createElement(tag);
    result.className = className;
    return result;
  }

  const tabSurfaces = new WeakMap();

  function coveringCardAt(event) {
    const button = event.target.closest?.('button[data-book-category]');
    const surface = tabSurfaces.get(button);
    if (!surface || button.hidden) return;
    const {clientX:x, clientY:y} = event;
    const card = document.elementsFromPoint(x,y).find(node => node.matches('button.board-card'));
    if (!card) return;
    // The enlarged target is air outside the stock. Within the printed
    // footprint a higher card can still lie on top of the book.
    const z = Number(card.dataset.elevation);
    if (z <= surface.pageZ && surface.hit(surface.page,x,y)) return;
    const tabZ = surface.root.dataset.webgl === 'true' ? surface.meshZ : surface.flatZ;
    if (z <= tabZ && (surface.hit(surface.paper,x,y) ||
      (button.getAttribute('aria-pressed') === 'true' && surface.hit(surface.tape,x,y)))) return;
    return card;
  }

  function attachHints(holder) {
    const tip = element('div', 'collection-book-category-tooltip');
    tip.id = 'collection-book-category-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.append(tip);
    let anchor, press, dismissTimer;
    const blockedClicks = new WeakSet();
    const buttonAt = event => event.target.closest?.('button[data-book-category]');
    function hide() {
      clearTimeout(dismissTimer);
      anchor = undefined;
      tip.hidden = true;
    }
    function position() {
      if (!anchor) return;
      const r = anchor.querySelector('.collection-book-index-ink').getBoundingClientRect();
      const w = tip.offsetWidth, h = tip.offsetHeight;
      const x = Math.min(innerWidth-w-6, Math.max(6,r.left+(r.width-w)/2));
      const y = r.top >= h+12 ? r.top-h-6 : Math.min(innerHeight-h-6,r.bottom+6);
      tip.style.left = Math.round(x)+'px';
      tip.style.top = Math.round(Math.max(6,y))+'px';
    }
    function show(button) {
      if (button.hidden || holder.hidden || !sections.has(button.dataset.bookCategory)) return;
      clearTimeout(dismissTimer);
      anchor = button;
      tip.lang = holder.lang;
      tip.textContent = sections.get(button.dataset.bookCategory).label;
      tip.hidden = false;
      position();
    }
    function endPress(block) {
      if (!press) return;
      clearTimeout(press.timer);
      if (block) blockedClicks.add(press.button);
      press = undefined;
    }
    function reset() {
      endPress(true);
      hide();
    }
    document.addEventListener('pointerdown', event => {
      if (!holder.contains(event.target) || (press && press.id !== event.pointerId)) reset();
    }, true);
    holder.addEventListener('pointerdown', event => {
      const button = buttonAt(event);
      if (!button || event.button !== 0) return;
      blockedClicks.delete(button);
      if (coveringCardAt(event)) { blockedClicks.add(button); hide(); return; }
      if (event.pointerType !== 'touch') return;
      hide();
      if (!event.isPrimary) { blockedClicks.add(button); return; }
      press = {id:event.pointerId, x:event.clientX, y:event.clientY, button};
      press.timer = setTimeout(() => {
        press.held = true;
        blockedClicks.add(button);
        show(button);
      },450);
    });
    holder.addEventListener('pointermove', event => {
      if (press?.id === event.pointerId && Math.hypot(event.clientX-press.x,event.clientY-press.y)>8) reset();
    });
    holder.addEventListener('pointerup', event => {
      if (press?.id !== event.pointerId) return;
      const release = document.elementFromPoint(event.clientX,event.clientY);
      const outside = !press.button.contains(release) || Math.hypot(event.clientX-press.x,event.clientY-press.y)>8;
      if (press.held && !outside) dismissTimer = setTimeout(hide,1400);
      if (outside) hide();
      endPress(outside || press.held);
    });
    holder.addEventListener('pointercancel', reset);
    holder.addEventListener('contextmenu', event => event.preventDefault());
    holder.addEventListener('pointerover', event => {
      const button = buttonAt(event);
      if (event.pointerType === 'mouse' && button && !coveringCardAt(event)) show(button);
    });
    holder.addEventListener('pointerout', event => {
      if (event.pointerType === 'mouse' && anchor && !anchor.contains(event.relatedTarget) && !anchor.matches(':focus-visible')) hide();
    });
    holder.addEventListener('focusin', event => {
      const button = buttonAt(event);
      if (button?.matches(':focus-visible')) show(button);
    });
    holder.addEventListener('focusout', hide);
    holder.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
    window.addEventListener('resize',position);
    window.addEventListener('blur',reset);
    return {
      reset,
      refresh() { if (anchor) anchor.hidden ? hide() : position(); },
      allowClick(button,event) {
        if (event.detail === 0 || (!blockedClicks.has(button) && !coveringCardAt(event))) return true;
        blockedClicks.delete(button);
        event.preventDefault();
        return false;
      },
    };
  }

  // Undo the browser's actual projective mapping of the spread. Four samples
  // cover its full plane and include CSS zoom, perspective and scroll offsets.
  function screenToSpread([origin, right, bottom, corner]) {
    const ax = right.x - corner.x, ay = right.y - corner.y;
    const bx = bottom.x - corner.x, by = bottom.y - corner.y;
    const cx = origin.x - right.x - bottom.x + corner.x;
    const cy = origin.y - right.y - bottom.y + corner.y;
    const det = ax * by - bx * ay;
    if (Math.abs(det) < 1e-8) return;
    const g = (cx * by - bx * cy) / det;
    const h = (ax * cy - cx * ay) / det;
    return (x, y) => {
      const a = right.x * (g + 1) - origin.x - g * x;
      const b = bottom.x * (h + 1) - origin.x - h * x;
      const c = right.y * (g + 1) - origin.y - g * y;
      const d = bottom.y * (h + 1) - origin.y - h * y;
      const dx = x - origin.x, dy = y - origin.y, determinant = a * d - b * c;
      return {u:(dx * d - b * dy) / determinant, v:(a * dy - dx * c) / determinant};
    };
  }

  function mount({root, spread, rect, language, onCategory, corners:markCorners, hit, spreadMarkers}) {
    const [left, top, right] = layout.pageExtent;
    const unit = rect.width / (right - left);
    const spreadLevel = (rect.elevation ?? 20) / unit;
    const px = mm => mm * unit + 'px';
    const holder = element('div', 'collection-book-index');
    const heading = element('div', 'collection-book-folio-heading');
    const title = element('span', 'collection-book-folio-title');
    heading.append(title);
    const count = element('div', 'collection-book-folio-count');
    const rule = element('i', 'collection-book-folio-rule');
    rule.setAttribute('aria-hidden', 'true');
    holder.setAttribute('role', 'group');
    root.style.setProperty('--book-mm', unit + 'px');
    spread.append(holder, heading, count, rule);
    const hints = attachHints(holder);
    const measure = document.createElement('canvas').getContext('2d');
    const ordered = [];
    for (const spec of layout.indexTabs) {
      const button = element('button', 'collection-book-index-tab');
      button.type = 'button';
      button.dataset.bookCategory = spec.id;
      button.dataset.boardInteractive = '';
      button.dataset.edge = spec.edge;
      button.style.setProperty('--tab-width', px(spec.width));
      button.style.left = px(spec.hitCenter - left);
      button.style.top = px(spec.y - top);
      const paper = element('i', 'collection-book-index-paper');
      paper.setAttribute('aria-hidden', 'true');
      const tape = element('i', 'collection-book-index-tape');
      tape.setAttribute('aria-hidden', 'true');
      const ink = document.createElementNS(svgNS, 'svg');
      ink.classList.add('collection-book-index-ink');
      ink.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('d',layout.tabIconPaths[spec.id]);
      ink.append(path);
      button.append(paper, tape, ink);
      if (markCorners && hit && spreadMarkers) {
        tabSurfaces.set(button, {root, hit, page:spreadMarkers, pageZ:rect.elevation ?? 20,
          paper:markCorners(paper), tape:markCorners(tape)});
      }
      button.addEventListener('click', event => {
        if (hints.allowClick(button,event)) onCategory?.(spec.id);
      });
      button.addEventListener('keydown', event => {
        const available = ordered.filter(item => !item.button.hidden);
        const i = available.findIndex(item => item.button === button);
        const next = {ArrowRight:(i + 1) % available.length, ArrowDown:(i + 1) % available.length,
          ArrowLeft:(i + available.length - 1) % available.length, ArrowUp:(i + available.length - 1) % available.length,
          Home:0, End:available.length - 1}[event.key];
        if (next === undefined || !available[next]) return;
        event.preventDefault();
        event.stopPropagation();
        available[next].button.focus({preventScroll:true});
        onCategory?.(available[next].spec.id);
      });
      holder.append(button);
      ordered.push({button, spec, path, ink});
    }
    const corners = [[0,0],[100,0],[0,100],[100,100]].map(([x,y]) => {
      const corner = element('i','collection-book-index-corner');
      corner.setAttribute('aria-hidden','true');
      corner.style.left = x + '%';
      corner.style.top = y + '%';
      holder.append(corner);
      return corner;
    });
    let lastProjection;
    projectHits = (camera, canvas, pose, book, width, height) => {
      if (holder.hidden || root.dataset.webgl !== 'true') return;
      const {x,y,z} = book.position;
      const key = [camera,pose,x,y,z,book.rotation.z,width,height,projectionRevision];
      if (lastProjection && key.every((value,i) => value === lastProjection[i])) return;
      const frame = canvas.getBoundingClientRect();
      const inverse = screenToSpread(corners.map(corner => corner.getBoundingClientRect()));
      if (!inverse || !frame.width || !frame.height) return;
      lastProjection = key;
      const point = camera.position.clone();
      for (const {spec,button} of ordered) {
        if (button.hidden) continue;
        const mark = meshTabs.get(spec.id)?.ink.deref();
        if (!mark) continue;
        mark.getWorldPosition(point).project(camera);
        const at = inverse(frame.left + (.5 + point.x / 2) * frame.width,
          frame.top + (.5 - point.y / 2) * frame.height);
        const profile = layout.stickerProfile(spec,spec.id === currentId);
        const dx = at.u * rect.width - (spec.x - left) * unit;
        const dy = at.v * rect.height - (spec.y - profile.inkDepth - top) * unit;
        button.style.setProperty('--tab-correction-x', dx.toFixed(3) + 'px');
        button.style.setProperty('--tab-correction-y', dy.toFixed(3) + 'px');
      }
      holder.dataset.projected = '';
    };
    function fitHeading() {
      measure.font = '650 100px Georgia, serif';
      const titleWidth = measure.measureText(title.textContent).width * .161;
      const titleRoom = (right - left) * .41 - 3;
      title.style.setProperty('--book-title-span', String(Math.min(1, titleRoom / Math.max(1, titleWidth))));
    }
    let lastNav, lastOpen, lastLocale;
    function refreshType() {
      if (lastNav) render(lastNav, lastOpen, true);
    }
    desktopPrint.addEventListener('change', refreshType);
    document.fonts?.ready.then(refreshType);
    function render(nav, open, force = false) {
      const locale = globalThis.NomadLocale?.current().primary || language || 'ru';
      if (!force && nav === lastNav && open === lastOpen && locale === lastLocale) return;
      if (!open || locale !== lastLocale) hints.reset();
      lastNav = nav;
      lastOpen = open;
      lastLocale = locale;
      projectionRevision++;
      if (!open) delete holder.dataset.projected;
      const visible = Boolean(open && nav);
      holder.hidden = heading.hidden = count.hidden = rule.hidden = !visible;
      const copy = languageCopy[locale] || languageCopy.ru;
      holder.setAttribute('aria-label', copy.sections);
      holder.lang = heading.lang = count.lang = locale;
      currentId = nav?.category;
      currentLocale = locale;
      sections = new Map(visible ? nav.categories.map(item => [item.id, item]) : []);
      syncMeshes();
      if (!visible) return;
      const cards = cardFormatter(locale);
      title.textContent = nav.title;
      count.textContent = cards(nav.count);
      for (const {button, spec, path, ink} of ordered) {
        const category = nav.categories.find(item => item.id === spec.id);
        button.hidden = !category;
        if (!category) continue;
        // Split the existing inner hit area only when the seventh slip is visible.
        const narrow = spec.id === 'animal' && sections.has('personal');
        const hitCenter = narrow ? 38 : spec.hitCenter;
        button.style.left = px(hitCenter - left);
        button.style.setProperty('--tab-width',px(narrow ? 26 : spec.width));
        const active = category.id === nav.category;
        const profile = layout.stickerProfile(spec, active);
        const length = profile.reach + profile.inset;
        const surface = tabSurfaces.get(button);
        if (surface) {
          surface.flatZ = surface.pageZ + profile.flatOffset * unit;
          surface.meshZ = (layout.bookLift + profile.inkZ) * unit;
        }
        button.style.setProperty('--paper-shift', px(spec.x - hitCenter));
        // The flat stock is at the root's reference elevation. The WebGL
        // folio has its own base above the table and a curved upper sheet.
        button.style.setProperty('--tab-flat-level', px(profile.flatOffset));
        button.style.setProperty('--tab-mesh-level', px(layout.bookLift + profile.inkZ - spreadLevel));
        button.style.setProperty('--tab-paper', profile.color);
        button.style.setProperty('--color-inset', px(profile.inset));
        button.style.setProperty('--color-length', px(length));
        button.style.setProperty('--color-width', px(profile.width));
        if (profile.glue) {
          button.style.setProperty('--tape-width', px(profile.glue.width));
          button.style.setProperty('--tape-length', px(profile.glue.inset + profile.glue.reach));
          button.style.setProperty('--tape-inset', px(profile.glue.inset));
          button.style.setProperty('--tape-across', px(profile.glue.across));
        }
        ink.setAttribute('viewBox', `0 0 ${profile.width} ${length}`);
        const icon = profile.icon;
        path.setAttribute('transform', `translate(${icon.x} ${icon.y}) scale(${icon.size/24})`);
        path.setAttribute('fill', icon.color);
        const label = category.label + ' · ' + cards(category.count);
        button.setAttribute('aria-label', label);

        button.setAttribute('aria-pressed', String(active));
        button.tabIndex = active ? 0 : -1;
      }
      fitHeading();
      hints.refresh();
    }
    render(undefined, false);
    return {render};
  }
  globalThis.NomadCollectionBookTabs = Object.freeze({mount, bindMesh, coveringCardAt, cardFormatter, project:(...args) => projectHits?.(...args)});
})();
