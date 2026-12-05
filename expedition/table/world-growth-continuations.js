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

function makeMeasure(layer, locale,variant,a08) {
  const probe = document.createElement('div');
  probe.className = 'world-growth-measure';
  if (variant) probe.dataset.a07=variant;
  if (a08) probe.dataset.a08='';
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
  frameOverview = false,variant,a08,rootElement,
  motion = matchMedia('(prefers-reduced-motion: reduce)'),
}) {
  if (sectionSet?.sections?.length < 2 || !sectionSet || !root?.height || !layer?.isConnected) return null;
  const { sections, locale } = sectionSet;
  const design = variant && window.NomadA07;
  const model=a08 && window.NomadA08;
  const probe = makeMeasure(layer, locale,variant,model);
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
  function worldBounds(panel) {
    const entry=entries.get(panel.id);
    const rect={...natural(panel),...entry?.position};
    if(entry?.offset){rect.x+=entry.offset.x;rect.y+=entry.offset.y;}
    return rect;
  }
  const panelsFor = stage => plan.panels.filter(panel => panel.stage === stage);

  let rootRail;
  function openingFrom(anchor,side,next) {
    let start=anchor;
    return new Map(next.map(panel=>{
      const parent=start.id;
      const rect=model.nextTo(start.rect,natural(panel),side);
      start={id:panel.id,rect};
      return [panel.id,{parent,side,rect,docked:true}];
    }));
  }

  function currentAnchor() {
    const panel=cursor && panelsFor(cursor).at(-1);
    return panel ? {id:panel.id,rect:worldBounds(panel)} : {id:'root',rect:root};
  }

  function rail(element,read,which) {
    const enabled=()=>!disposed && rootReady && controlsReady && !animating &&
      !entries.get(which)?.dynamic && currentAnchor().id===which && cursor<plan.stages;
    return model.rail(element,locale,{enabled,covered:a08.covered,axis:side=>a08.axis(read(),side),pull(side,keyboard){
      onCancelOpen?.();
      const placement=openingFrom(currentAnchor(),side,panelsFor(cursor+1));
      change(1,{focus:true,placement,keyboard,anchor:read()});
    }});
  }

  function mount(panel,initial) {
    const element = document.createElement('section');
    element.className = 'table-paper world-growth-page';
    if (variant) element.dataset.a07=variant;
    if (model) element.dataset.a08='';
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
    const entry = { panel, element, heading, surface, progress: 0 };
    element.classList.toggle('has-webgl-paper', graphics);
    if(initial) Object.assign(entry,{position:initial.rect,parent:initial.parent,side:initial.side});
    entries.set(panel.id, entry);
    if (model) {
      const read=()=>worldBounds(panel);
      entry.rail=rail(element,read,panel.id);
      const dock=initial?.docked===false ? undefined : {parent:initial?.parent ?? 'root',side:initial?.side ?? panel.direction};
      entry.loose=model.attach({element,layer,id:`growth/${articleId}/${panel.id}`,locale,read,world:a08,dock,onGrip:onCancelOpen??(()=>{}),
        update:(rect,dynamic)=>{entry.position=rect;entry.dynamic=dynamic;refresh();},
        anchors:()=>{
          const nodes=[{id:'root',rect:root},...[...entries.values()].filter(other=>other!==entry && !other.dynamic)
            .map(other=>({id:other.panel.id,rect:worldBounds(other.panel)}))];
          const primary=nodes.findIndex(item=>item.id===entry.parent);
          if(primary>0) nodes.unshift(...nodes.splice(primary,1));
          return nodes;
        }});
    }
    return entry;
  }

  function positionMarker() {
    const next = panelsFor(cursor + 1)[0];
    const current = cursor && panelsFor(cursor).at(-1);
    const hidden = !rootReady || !controlsReady || animating;
    forward.element.hidden = Boolean(model) || hidden || !next;
    back.element.hidden = hidden || !current;
    if(model){
      const selected=current?.id;
      rootRail?.hide(hidden || !next || Boolean(selected));
      for(const entry of entries.values()) entry.rail?.hide(hidden || !next || entry.dynamic || selected!==entry.panel.id);
    }
    if (hidden) return;
    if (next && !model) {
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
      if(model && entries.get(current.id)?.dynamic){back.element.hidden=true;return;}
      const forwardX = Number.parseFloat(forward.element.style.left);
      const forwardY = Number.parseFloat(forward.element.style.top);
      const edge = exposed.find(({x,y}) => model ? Math.max(Math.abs(x-(rect.x+rect.width/2)),Math.abs(y-(rect.y+rect.height/2))) >= 88 :
        !next || Math.max(Math.abs(x-forwardX),Math.abs(y-forwardY)) >= 125)
        ?? exposed[0] ?? edges[2];
      placeMarker(back, edge.side, edge.x, edge.y,
        model ? '↩' : arrow[opposite[current.direction]], `${previousLabel}. ${current.spec.title}`);
    }
  }

  function placeMarker({element,stamp}, side, x, y, glyph, label) {
    element.dataset.growthSide = side;
    Object.assign(element.style, {left:`${x}px`, top:`${y}px`});
    const z=model && cursor ? worldBounds(panelsFor(cursor).at(-1)).elevation : root.elevation;
    element.style.setProperty('--growth-elevation', `${z}px`);
    stamp.textContent = design && !model ? (element.dataset.growthStep === 'next'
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
    if(model) element.dataset.a08Dock=entry.loose?.dock?.side??'';
    element.dataset.unfolding = String(moving || progress < .999);
    element.dataset.growthDirection = panel.direction;
    element.classList.toggle('table-paper--compact', panel.direction === 'down');
    element.hidden = !rootReady;
    element.inert = moving || progress < .999;
    entry.loose?.paint({x,y,width,height,elevation},rootReady && !moving && progress>=.999);
    const sheetBounds = { x, y, width, height };
    return {id:`growth/${articleId}/${panel.id}`, mode:'article-growth', compact:panel.direction === 'down',
      growthDirection:model ? undefined : panel.direction, sheetBounds, entryBounds:sheetBounds, elevation, progress, moving, dynamic:entry.dynamic,
      beneath:entry.position?.beneath, looseLeaf:Boolean(model), leafBody:entry.loose, ink:entry.surface, controls:[], paint() {}};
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

  function change(delta, { focus = false, animate = true, keyboard = false, persist = true, confirmed = false, placement, anchor, restored = false } = {}) {
    if (disposed || animating || !rootReady || !controlsReady) return false;
    const opening = delta > 0;
    const target = cursor + delta;
    if (target < 0 || target > plan.stages) return false;
    const stage = panelsFor(opening ? target : cursor);
    const rects = opening ? stage.map(panel=>placement?.get(panel.id)?.rect??worldBounds(panel)) : [];
    if (opening && onRequestOpen && persist && !confirmed) {
      const valid = () => {
        const rect=currentAnchor().rect;
        return !disposed && rootReady && controlsReady && !animating && cursor + 1 === target &&
          (!anchor || (rect.x===anchor.x && rect.y===anchor.y && rect.elevation===anchor.elevation));
      };
      onRequestOpen({rects,valid,clear:() => !canPlace || canPlace(rects),
        open:() => { if (valid()) change(delta,{focus,animate,keyboard,persist,confirmed:true,placement,anchor}); }});
      return true;
    }
    if (!opening) onCancelOpen?.();
    if (opening && !restored && canPlace && !canPlace(rects)) {
      onBlocked?.(blockedLabel);
      return false;
    }
    const moving = opening ? stage.map(panel=>mount(panel,placement?.get(panel.id))) : stage.map(panel => entries.get(panel.id)).reverse();
    animating = true;
    movingStage = opening ? target : cursor;
    function finish() {
      frame = 0;
      if (!opening) for (const entry of moving) {
        entry.rail?.dispose();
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
        if(model && cursor<plan.stages){
          const nextRail=entries.get(currentAnchor().id)?.rail??rootRail;
          nextRail?.focus(moving[0]?.side??'right');
        } else {
          const control = opening ? (forward.element.hidden ? back : forward) : forward;
          control.element.focus({preventScroll:true});
        }
      }
    }
    if(model && placement && animate && !motion.matches){
      const start=performance.now();
      const {dx,dy}=model.edges[moving[0].side];
      for(const entry of moving){entry.progress=1;entry.offset={x:-28*dx,y:-28*dy};}
      refresh();
      function slide(now){
        const t=Math.min(1,(now-start)/155);
        const travel=-28*(1-t)**2;
        for(const entry of moving) entry.offset=t===1?undefined:{x:travel*dx,y:travel*dy};
        if(t===1) finish();
        else {refresh();frame=requestAnimationFrame(slide);}
      }
      frame=requestAnimationFrame(slide);
      return true;
    }
    if (!animate || motion.matches || model) {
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
    if (model) {
      const rect=currentAnchor().rect;
      bounds.push({x:rect.x-45,y:rect.y-45,width:rect.width+90,height:rect.height+90});
    }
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
  if(model) rootRail=rail(rootElement,()=>root,'root');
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
      while (restored && cursor < stage) {
        const panels=panelsFor(cursor+1);
        const recorded=model && panels.map(panel=>position?.sheets?.[panel.id]);
        const safe=recorded && recorded.every(row=>row && [row.x,row.y,row.elevation].every(Number.isFinite) &&
          Math.max(Math.abs(row.x-root.x),Math.abs(row.y-root.y))<20000 && row.elevation>=0 && row.elevation<300);
        const placement=safe ? new Map(panels.map((panel,index)=>{
          const {x,y,elevation,beneath,parent,side,docked}=recorded[index];
          const rect={...natural(panel),x,y,elevation,beneath};
          const prior=entries.get(parent)?.panel;
          const anchor=parent==='root' ? root : prior && worldBounds(prior);
          const join=anchor && model.snap(rect,[{id:parent,rect:anchor}]);
          return [panel.id,{parent,side,rect,docked:docked ?? Boolean(join?.side===side && join?.distance<.3)}];
        })) : undefined;
        restored = next({animate:false,persist:false,placement,restored:Boolean(safe)});
      }
      return restored;
    },
    refreshSupports() {
      if (model && rootReady && !animating) for(const entry of entries.values()) entry.loose.refreshSupport();
    },
    snapshots: () => snapshots,
    footprints: () => snapshots.filter(sheet => !sheet.moving && !sheet.dynamic && sheet.progress >= .999)
      .map(sheet => ({ ...sheet.sheetBounds, elevation:sheet.elevation,growthOwner:model?sheet.id:undefined,comparison:Boolean(variant),
        ...(model?{depth:model.depth,bottom:sheet.elevation-model.depth,beneath:sheet.beneath,leafBody:sheet.leafBody}:{}) })),
    get firstEdgeBounds() {
      return model ? {x:root.x-45,y:root.y-45,width:root.width+90,height:root.height+90} : markerBounds(forward.element);
    },
    get animating() { return animating; },
    get cursor() { return cursorSource(); },
    get position() {
      const sourceId = this.cursor;
      const steps = [...new Set(plan.panels.filter(panel => panel.sourceId === sourceId).map(panel => panel.stage))];
      const result={sourceId,part:steps.indexOf(cursor)};
      if (model) result.sheets=Object.fromEntries([...entries.values()].filter(entry=>!entry.dynamic && entry.panel.stage<=cursor)
        .map(entry=>{
          const {x,y,elevation,beneath}=worldBounds(entry.panel);
          const dock=entry.loose.dock;
          return [entry.panel.id,{x,y,elevation,beneath,parent:dock?.parent ?? entry.parent,side:dock?.side ?? entry.side,docked:Boolean(dock)}];
        }));
      return result;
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
      rootRail?.dispose();
      forward.element.remove();
      back.element.remove();
      for (const entry of entries.values()) {entry.rail?.dispose();entry.loose?.dispose();entry.element.remove();}
      entries.clear();
      snapshots = [];
    },
  };
}
