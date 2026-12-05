import { planGrowth } from './webgl-growth-plan.js?v=narrow-hinge1';
export { articleGrowthSections, maizeFromReader } from './article-growth-adapter.js';

const labels = {
  ru: ['Развернуть дальше', 'Сложить последнюю створку', 'Нет места для следующего листа'],
  en: ['Unfold next', 'Fold the last leaf', 'There is no room for the next sheet'],
  id: ['Buka lipatan berikutnya', 'Lipat lembar terakhir', 'Tidak ada ruang untuk lembar berikutnya'],
  es: ['Desplegar otra hoja', 'Plegar la última hoja', 'No hay sitio para la próxima hoja'],
};
const arrow = {left:'←', right:'→', down:'↓', top:'↑'};
const opposite = {left:'right', right:'left', down:'top'};

function contentFor(spec, legendTag = 'h3') {
  const content = document.createElement('div');
  content.className = 'world-growth-content';
  if (spec.eyebrow) append('p', spec.eyebrow, 'world-growth-eyebrow');
  append(legendTag, spec.title);
  for (const paragraph of spec.paragraphs) append('p', paragraph);
  return content;

  function append(tag, text, className) {
    const child = document.createElement(tag);
    if (className) child.className = className;
    child.textContent = text;
    content.append(child);
  }
}

function makeMeasure(layer, locale,variant) {
  const probe = document.createElement('div');
  probe.className = 'world-growth-measure';
  if (variant) probe.dataset.a07=variant;
  probe.lang = locale;
  probe.inert = true;
  probe.setAttribute('aria-hidden', 'true');
  layer.append(probe);
  return {
    measure(spec, width) {
      probe.style.width = `${width}px`;
      probe.replaceChildren(contentFor(spec));
      return probe.offsetHeight;
    },
    remove: () => probe.remove(),
  };
}

/** Continue an existing live paper without cloning its controls or rebuilding the reading tree. */
export function createWorldGrowth({
  layer, articleId, sectionSet, root, card, occupied = [], canPlace, onLayout, onFocus, onBlocked, onCursor, onRequestOpen, onCancelOpen,
  frameOverview = false,variant,onPoint,
  motion = matchMedia('(prefers-reduced-motion: reduce)'),
}) {
  if (sectionSet?.sections?.length < 2 || !sectionSet || !root?.height || !layer?.isConnected) return null;
  const { sections, locale } = sectionSet;
  const design = variant && window.NomadA07;
  const loose = variant === 'loose' && onPoint;
  const probe = makeMeasure(layer, locale,variant);
  let plan;
  try {
    plan = planGrowth(sections, probe.measure, locale, {
      root, card: card && { ...card, x: card.x - root.x, y: card.y - root.y },
      occupied: occupied.map(rect => ({...rect,x:rect.x-root.x,y:rect.y-root.y})),
    });
  } finally { probe.remove(); }

  const [nextLabel, previousLabel, blockedLabel] = labels[locale] ?? labels.ru;
  function makeMarker(action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'world-growth-edge';
    element.dataset.boardInteractive = '';
    element.dataset.growthStep = action;
    if (variant) element.dataset.a07=variant;
    element.dataset.growthArticle = articleId;
    element.lang = locale;
    const stamp = document.createElement('span');
    stamp.className = 'world-growth-stamp';
    stamp.setAttribute('aria-hidden', 'true');
    element.append(stamp);
    layer.append(element);
    return {element,stamp};
  }
  const forward = makeMarker('next');
  const back = makeMarker('previous');

  const entries = new Map();
  let cursor = 0;
  let rootReady = true;
  let controlsReady = true;
  let graphics = false;
  let frame = 0;
  let animating = false;
  let movingStage;
  let disposed = false;
  let snapshots = [];

  const natural = panel => ({x: root.x + panel.x, y: root.y + panel.y,
    width: panel.width, height: panel.height, elevation: root.elevation});
  const worldBounds = panel => ({...natural(panel),...entries.get(panel.id)?.position});
  const panelsFor = stage => plan.panels.filter(panel => panel.stage === stage);

  function mount(panel) {
    const element = document.createElement('section');
    element.className = 'table-paper world-growth-page';
    if (variant) element.dataset.a07=variant;
    element.dataset.paperCard = articleId;
    element.dataset.growthStage = String(panel.stage);
    element.lang = locale;
    const surface = document.createElement('div');
    surface.className = 'table-paper-surface';
    surface.append(contentFor(panel.spec));
    const heading = surface.querySelector('h3');
    heading.id = `growth-${articleId}-${panel.id}`;
    element.setAttribute('aria-labelledby', heading.id);
    heading.tabIndex = -1;
    element.append(surface);
    layer.insertBefore(element, forward.element);
    const entry = { panel, element, heading, progress: 0 };
    element.classList.toggle('has-webgl-paper', graphics);
    entries.set(panel.id, entry);
    if (loose) entry.loose = design.attach({element,layer,root,locale,
      natural:()=>natural(panel), read:()=>worldBounds(panel),
      place:(x,y)=>{entry.position={x,y};refresh();}, project:onPoint,
      clear:rect=>!canPlace || canPlace([rect],`growth/${articleId}/${panel.id}`), focus:onFocus});
    return entry;
  }

  function positionMarker() {
    const next = panelsFor(cursor + 1)[0];
    const current = cursor && panelsFor(cursor).at(-1);
    const hidden = !rootReady || !controlsReady || animating;
    forward.element.hidden = hidden || !next;
    back.element.hidden = hidden || !current;
    if (hidden) return;
    if (next) {
      const rect = worldBounds(next);
      const horizontal = next.direction !== 'down';
      placeMarker(forward, next.direction,
        horizontal ? rect.x + (next.direction === 'left' ? rect.width : 0) :
          (next.hingeX === undefined ? rect.x + rect.width/2 : root.x + next.hingeX),
        horizontal ? (next.hingeY === undefined ? rect.y + 63 : root.y + next.hingeY) : rect.y,
        arrow[next.direction], `${nextLabel}. ${next.spec.title}`);
    }
    if (current) {
      // The return tab stays on an exposed edge of the last laid leaf.
      const rect = worldBounds(current);
      const edges = [
        {side:'left',x:rect.x,y:rect.y+rect.height-42,dx:-14,dy:0},
        {side:'right',x:rect.x+rect.width,y:rect.y+rect.height-42,dx:14,dy:0},
        {side:'down',x:rect.x+rect.width*.74,y:rect.y+rect.height,dx:0,dy:14},
        {side:'left',x:rect.x,y:rect.y+42,dx:-14,dy:0},
        {side:'right',x:rect.x+rect.width,y:rect.y+42,dx:14,dy:0},
        {side:'down',x:rect.x+rect.width*.26,y:rect.y+rect.height,dx:0,dy:14},
      ];
      const otherSections = plan.panels.filter(panel => panel !== current && panel.stage <= cursor).map(worldBounds);
      const exposed = edges.filter(({x,y,dx,dy}) => !otherSections.some(box =>
        x+dx > box.x && x+dx < box.x+box.width && y+dy > box.y && y+dy < box.y+box.height));
      const forwardX = Number.parseFloat(forward.element.style.left);
      const forwardY = Number.parseFloat(forward.element.style.top);
      const edge = exposed.find(({x,y}) => !next || Math.max(Math.abs(x-forwardX),Math.abs(y-forwardY)) >= 125)
        ?? exposed[0] ?? edges[2];
      placeMarker(back, edge.side, edge.x, edge.y,
        arrow[opposite[current.direction]], `${previousLabel}. ${current.spec.title}`);
    }
  }

  function placeMarker({element,stamp}, side, x, y, glyph, label) {
    element.dataset.growthSide = side;
    Object.assign(element.style, {left:`${x}px`, top:`${y}px`});
    element.style.setProperty('--growth-elevation', `${root.elevation}px`);
    stamp.textContent = design ? (element.dataset.growthStep === 'next'
      ? `${design.labels[locale][1]} ${glyph}` : `↩ ${design.labels[locale][2]}`) : glyph;
    element.setAttribute('aria-label', label);
  }

  function paint(entry) {
    const { panel, element, progress } = entry;
    const { x, y, width, height, elevation } = worldBounds(panel);
    Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height:`${height}px` });
    element.style.setProperty('--paper-elevation', `${elevation}px`);
    element.style.setProperty('--paper-progress', String(progress));
    const moving = panel.stage === movingStage;
    element.dataset.unfolding = String(moving || progress < .999);
    element.dataset.growthDirection = panel.direction;
    element.classList.toggle('table-paper--compact', panel.direction === 'down');
    element.hidden = !rootReady;
    element.inert = moving || progress < .999;
    entry.loose?.paint({x,y,width,height,elevation},rootReady && !moving && progress>=.999);
    const sheetBounds = { x, y, width, height };
    return {id:`growth/${articleId}/${panel.id}`, mode:'article-growth', compact:panel.direction === 'down',
      growthDirection:panel.direction, sheetBounds, entryBounds:sheetBounds, elevation, progress, moving, controls:[], paint() {}};
  }

  function refresh() {
    snapshots = [...entries.values()].map(paint).filter(() => rootReady);
    positionMarker();
    onLayout?.();
  }

  function focusEntry(entry) {
    entry?.heading.focus({preventScroll:true});
    onFocus?.(entry ? worldBounds(entry.panel) : root);
  }

  function change(delta, { focus = false, animate = true, keyboard = false, persist = true, confirmed = false } = {}) {
    if (disposed || animating || !rootReady || !controlsReady) return false;
    const opening = delta > 0;
    const target = cursor + delta;
    if (target < 0 || target > plan.stages) return false;
    const stage = panelsFor(opening ? target : cursor);
    const rects = opening ? stage.map(worldBounds) : [];
    if (opening && onRequestOpen && persist && !confirmed) {
      const valid = () => !disposed && rootReady && controlsReady && !animating && cursor + 1 === target;
      onRequestOpen({rects,valid,clear:() => !canPlace || canPlace(rects),
        open:() => { if (valid()) change(delta,{focus,animate,keyboard,persist,confirmed:true}); }});
      return true;
    }
    if (!opening) onCancelOpen?.();
    if (opening && canPlace && !canPlace(rects)) {
      onBlocked?.(blockedLabel);
      return false;
    }
    const moving = opening ? stage.map(mount) : stage.map(panel => entries.get(panel.id)).reverse();
    animating = true;
    movingStage = opening ? target : cursor;
    function finish() {
      frame = 0;
      if (!opening) for (const entry of moving) {
        entry.loose?.dispose();
        entry.element.remove();
        entries.delete(entry.panel.id);
      }
      cursor = target;
      animating = false;
      movingStage = undefined;
      refresh();
      if (persist) onCursor?.(cursorSource());
      if (focus) onFocus?.(frameForStage(cursor));
      if (keyboard) {
        const control = opening ? (forward.element.hidden ? back : forward) : forward;
        control.element.focus({preventScroll:true});
      }
    }
    if (!animate || motion.matches || loose) {
      for (const entry of moving) entry.progress = Number(opening);
      finish();
      return true;
    }
    const start = performance.now();
    function step(time) {
      const progress = motion.matches ? 1 : Math.min(1, (time - start) / (moving.length * 245));
      moving.forEach((entry, index) => {
        const fraction = Math.max(0, Math.min(1, progress * moving.length - index));
        const eased = fraction * fraction * (3 - 2 * fraction);
        entry.progress = opening ? eased : 1-eased;
      });
      if (progress === 1) finish();
      else {
        refresh();
        frame = requestAnimationFrame(step);
      }
    }
    positionMarker();
    frame = requestAnimationFrame(step);
    return true;
  }

  function markerBounds(element) {
    const {left,top} = element.style;
    const x=Number.parseFloat(left), y=Number.parseFloat(top);
    return Number.isFinite(x) && Number.isFinite(y) ? {x:x-40,y:y-40,width:80,height:80} : undefined;
  }

  const cursorSource = () => panelsFor(cursor).at(-1)?.sourceId;

  function frameForStage(at) {
    const bounds = at ? panelsFor(at).map(worldBounds) : [root];
    if (at === 1 && frameOverview) bounds.push(root);
    for (const {element} of [forward,back]) {
      const edge = !element.hidden && markerBounds(element);
      if (edge) bounds.push(edge);
    }
    const x=Math.min(...bounds.map(rect=>rect.x)), y=Math.min(...bounds.map(rect=>rect.y));
    return {x,y,width:Math.max(...bounds.map(rect=>rect.x+rect.width))-x,
      height:Math.max(...bounds.map(rect=>rect.y+rect.height))-y};
  }

  const next = settings => change(1, settings);
  const previous = settings => change(-1, settings);
  for (const [{element}, action] of [[forward,next],[back,previous]]) {
    element.addEventListener('click', event => {
      if (!event.detail) action({focus:true,keyboard:true});
    });
    element.addEventListener('nomad-paper-pull', () => action({focus:true}));
  }
  positionMarker();
  return {
    next,
    previous,
    focusCurrent() {
      const entry = [...entries.values()].at(-1);
      if (rootReady && !animating && entry) focusEntry(entry);
    },
    restore(position) {
      const sourceId = typeof position === 'string' ? position : position?.sourceId;
      const steps = [...new Set(plan.panels.filter(panel => panel.sourceId === sourceId).map(panel => panel.stage))];
      const index = Number.isInteger(position?.part) ? Math.max(0, Math.min(position.part,steps.length-1)) : steps.length-1;
      const stage = steps[index];
      let restored = stage !== undefined;
      while (restored && cursor < stage) restored = next({animate:false,persist:false});
      return restored;
    },
    snapshots: () => snapshots,
    footprints: () => snapshots.filter(sheet => !sheet.moving && sheet.progress >= .999)
      .map(sheet => ({ ...sheet.sheetBounds, elevation:sheet.elevation,growthOwner:loose?sheet.id:undefined,comparison:Boolean(variant) })),
    get firstEdgeBounds() {
      return markerBounds(forward.element);
    },
    get animating() { return animating; },
    get cursor() { return cursorSource(); },
    get position() {
      const sourceId = this.cursor;
      const steps = [...new Set(plan.panels.filter(panel => panel.sourceId === sourceId).map(panel => panel.stage))];
      return {sourceId, part:steps.indexOf(cursor)};
    },
    setControlsReady(ready) {
      if (controlsReady === Boolean(ready)) return;
      controlsReady = Boolean(ready);
      positionMarker();
    },
    setWebGL(enabled) {
      graphics = Boolean(enabled);
      for (const entry of entries.values()) entry.element.classList.toggle('has-webgl-paper', graphics);
    },
    setRootReady(ready) {
      if (rootReady === Boolean(ready)) return;
      rootReady = Boolean(ready);
      refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      onCancelOpen?.();
      if (frame) cancelAnimationFrame(frame);
      forward.element.remove();
      back.element.remove();
      for (const entry of entries.values()) {entry.loose?.dispose();entry.element.remove();}
      entries.clear();
      snapshots = [];
    },
  };
}
