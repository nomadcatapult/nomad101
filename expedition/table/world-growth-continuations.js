import {contentFor,moduleContent,makeMeasure} from './paper-measure.js';
export { mountBlocks, arrangeReader } from './paper-blocks.js';
import { leafGrid, planGrowth, planLooseGrowth } from './webgl-growth-plan.js?v=leaf-grid1';
export { articleGrowthSections, maizeFromReader } from './article-growth-adapter.js?v=elements1';
export { paperActions } from './paper-actions.js';
export { overviewFormat } from './module-paper-content.js?v=2.0.21';
import { availableModuleRanges, layoutFor, modulePage } from './module-paper-content.js?v=2.0.21';
import { moduleSeam, moduleParents, nearestModuleJoin, outsideRuns, stockFor, moduleUnit } from './module-paper-grid.js?v=compact-release1';
import { createModulePlacement, sameRect, overlaps } from './growth-split-placement.js';
import { mountTopicPreview, createTopicGesture } from './growth-split-topics.js';

const labels = {
  ru: ['Развернуть дальше', 'Сложить последнюю створку', 'Нет места для следующего листа'],
  en: ['Unfold next', 'Fold the last leaf', 'There is no room for the next sheet'],
  id: ['Buka lipatan berikutnya', 'Lipat lembar terakhir', 'Tidak ada ruang untuk lembar berikutnya'],
  es: ['Desplegar otra hoja', 'Plegar la última hoja', 'No hay sitio para la próxima hoja'],
};
const arrow = {left:'←', right:'→', down:'↓', top:'↑'};
const opposite = {left:'right', right:'left', down:'top'};
const foldLabels = {ru:'Сложить лист',en:'Fold sheet',id:'Lipat lembar',es:'Plegar hoja'};
const stowTime = 125;

/** Continue an existing live paper without cloning its controls or rebuilding the reading tree. */
export function createWorldGrowth({
  layer, articleId, sectionSet, root, card, occupied = [], readOccupied, canPlace, onLayout, onFocus, onBlocked, onCursor, onRequestOpen, onCancelOpen,
  layoutById={},frameOverview = false,a08,rootElement,moduleFormat,stockUnit=moduleUnit,
  motion = matchMedia('(prefers-reduced-motion: reduce)'),
}) {
  if (sectionSet?.sections?.length < 2 || !sectionSet || !root?.height || !layer?.isConnected) return null;
  const { sections, locale } = sectionSet;
  const model=a08 && window.NomadA08;
  const modules=Boolean(model && moduleFormat);
  function preparePlan(layout) {
    const probe=makeMeasure(layer,locale,model,stockUnit,layoutById);
    try {
      return layout===leafGrid ? planLooseGrowth(sections,probe.measure,locale) : planGrowth(sections,probe.measure,locale,{
        root,card:card && {...card,x:card.x-root.x,y:card.y-root.y},
        occupied:occupied.map(rect=>({...rect,x:rect.x-root.x,y:rect.y-root.y})),
      });
    } finally { probe.remove(); }
  }
  const moduleLayout=layoutFor(stockUnit);
  let layoutVersion=modules ? moduleLayout : model ? leafGrid : 'legacy';
  let plan=modules ? {stages:0,panels:[]} : preparePlan(layoutVersion);
  const readPlan = () => plan;

  const [nextLabel, previousLabel, blockedLabel] = labels[locale] ?? labels.ru;
  function makeMarker(action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'world-growth-edge';
    element.dataset.boardInteractive = '';
    element.dataset.growthStep = action;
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
  const {pullOutline, topicStrip} = mountTopicPreview(layer, locale, modules);

  const entries = new Map();
  let cursor = 0;
  let rootReady = true;
  let controlsReady = true;
  let graphics = false;
  let frame = 0;
  let animating = false;
  let movingStage;
  let openingEntry, closingEntry, closingModules, stowingModules, afterBranch;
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

  const available=()=>availableModuleRanges(sections,plan.panels);
  const hasNext=()=>modules ? available().length>0 : cursor<plan.stages;
  const rootAnchor={id:'root',rect:root};
  const activeRows=()=>[rootAnchor,...[...entries.values()].map(({panel})=>({id:panel.id,rect:worldBounds(panel)}))];
  const anchorFor=id=>id==='root' ? rootAnchor : entries.has(id) && {id,rect:worldBounds(entries.get(id).panel)};
  function outline(rows=activeRows(),nearby=readOccupied?.() || []){
    return outsideRuns(rows,[card,...nearby].filter(Boolean))
      .filter(run=>!entries.get(run.row.id)?.dynamic);
  }
  function freeSides(id,rows=activeRows()){
    return [...new Set(outline(rows).filter(r=>r.row.id===id).map(r=>r.side))];
  }

  function reconnect() {
    if(!modules || closingModules) return;
    const rows=activeRows().filter(row=>!entries.get(row.id)?.dynamic);
    const parents=moduleParents(rows);
    for(const row of rows.slice(1)) {
      const entry=entries.get(row.id);
      const join=parents.get(row.id);
      if(join) {
        entry.manual=false;
        entry.parent=join.parent;
        entry.side=join.side;
        const anchor=anchorFor(join.parent);
        entry.loose.setDock(Math.abs(row.rect.elevation-anchor.rect.elevation)<=10 ? join : undefined);
      } else {
        // Free sheets retain physics. Link them logically to the nearest rooted
        // sheet without creating cycles through a detached branch.
        const distance=({rect})=>Math.hypot(
          Math.max(0,row.rect.x-rect.x-rect.width,rect.x-row.rect.x-row.rect.width),
          Math.max(0,row.rect.y-rect.y-rect.height,rect.y-row.rect.y-row.rect.height));
        const nearest=rows.filter(item=>item===rootAnchor || parents.has(item.id))
          .sort((a,b)=>distance(a)-distance(b))[0];
        entry.parent=nearest.id;
        entry.loose.setDock(undefined);
      }
      entry.element.dataset.moduleParent=entry.parent;
    }
  }

  // A level change or a folding insert changes the actual seam of the root.
  // Translate the lower branch as a unit before publishing any new footprints.
  function resizeSpread(height,elevation,previous=root.height) {
    const delta=height-previous;
    const shifted=new Set();
    const bottom=root.y+previous;
    rootRail.cancelPull();
    root.height=height;
    root.elevation=elevation;
    for(const entry of entries.values()) {
      entry.rail.cancelPull();
      const rect=worldBounds(entry.panel);
      if(!entry.dynamic && !entry.manual && ((entry.parent==='root' && entry.side==='down' && Math.abs(rect.y-bottom-moduleSeam)<1)
        || (delta>0 && rect.y>=bottom && overlaps(root,rect)))) shifted.add(entry);
    }
    // Include descendants and any sheets directly in the new path. Never
    // move a free leaf solely because it shares the article's reading order.
    for(const entry of shifted) {
      const next={...entry.position,y:entry.position.y+delta};
      for(const other of entries.values()) {
        if(shifted.has(other) || other.dynamic || other.manual) continue;
        if(other.loose.dock?.parent===entry.panel.id || overlaps(next,other.position)) shifted.add(other);
      }
    }
    for(const entry of shifted) {
      entry.position={...entry.position,y:entry.position.y+delta};
      entry.reserves=[];
      entry.reserveOrigin=undefined;
    }
    // Exclude the group's old locations while the rest solver samples the board.
    snapshots=snapshots.filter(sheet=>!shifted.has(entries.get(sheet.id.split('/').at(-1))));
    for(const entry of shifted) {
      const id='growth/'+articleId+'/'+entry.panel.id;
      Object.assign(entry.position,a08.rest(model.body(entry.position),id,true));
    }
    reconnect();
    refresh();
  }

  const {restoreLanding, proposeModule} = createModulePlacement({
    layer, locale, model, stockUnit, layoutById, sections, articleId, root, card, a08,
    entries, activeRows, anchorFor, natural, worldBounds, readOccupied, canPlace, available, readPlan,
  });

  let rootRail;
  function openingFrom(anchor,side,next) {
    let start=anchor;
    return new Map(next.map(panel=>{
      const parent=start.id;
      const rect=model.nextTo(start.rect,natural(panel),side,0,layoutVersion===leafGrid ? model.gridStep : undefined);
      start={id:panel.id,rect};
      return [panel.id,{parent,side,rect,docked:true}];
    }));
  }

  function currentAnchor() {
    const panel=modules ? plan.panels.findLast(panel=>entries.has(panel.id)) : cursor && panelsFor(cursor).at(-1);
    return panel ? {id:panel.id,rect:worldBounds(panel)} : rootAnchor;
  }

  const topicGesture = createTopicGesture({
    layer, locale, model, articleId, a08, pullOutline, topicStrip,
    anchorFor, outline, proposeModule, available, readPlan,
  });

  function rail(element,read,which) {
    const enabled=side=>!disposed && rootReady && controlsReady && !animating && hasNext() &&
      !entries.get(which)?.dynamic && (modules ? freeSides(which).includes(side) : currentAnchor().id===which);
    return model.rail(element,locale,{moduleGrid:modules,enabled,covered:a08.covered,axis:side=>a08.axis(read(),side),
      choose:modules ? topicGesture(which) : undefined,
      pull(side,keyboard,pullGesture){
      onCancelOpen?.();
      if(modules) {
        // Keyboard activation has no drag vector. Try the other free sides if obstructed.
        if(keyboard) {
          const anchor=anchorFor(which);
          for(const edge of [side,...freeSides(which).filter(s=>s!==side)]) {
            const proposal=proposeModule(anchor,edge,plan.stages+1);
            if(!proposal.blocked) return change(1,{focus:true,keyboard,which:proposal.placement.parent,side:proposal.placement.side,pullGesture:{proposal}});
          }
        }
        change(1,{focus:true,keyboard,which:pullGesture?.proposal?.placement.parent ?? which,side,pullGesture});
      }
      else {
        const placement=openingFrom(currentAnchor(),side,panelsFor(cursor+1));
        change(1,{focus:true,placement,keyboard,anchor:read()});
      }
    }});
  }

  function mount(panel,initial) {
    const element = document.createElement('section');
    element.className = 'table-paper world-growth-page';
    element.toggleAttribute('data-compact-stock', stockUnit !== 38);
    if (model) element.dataset.a08='';
    if (modules) element.setAttribute('data-module-grid','');
    if (panel.format) element.dataset.paperFormat=panel.format;
    element.dataset.paperCard = articleId;
    window.NomadTablePapers.crease(element,articleId,panel.id);
    element.dataset.growthStage = String(panel.stage);
    element.lang = locale;
    const surface = document.createElement('div');
    surface.className = 'table-paper-surface';
    surface.append(modules ? moduleContent(panel.blocks,panel.flow,layoutById) : contentFor(panel.spec));
    const headings=[...surface.querySelectorAll('h3')];
    const heading=headings[0];
    headings.forEach((title,index)=>{title.id=`growth-${articleId}-${panel.id}${index ? `-${index+1}` : ''}`;});
    element.setAttribute('aria-labelledby',headings.map(title=>title.id).join(' '));
    heading.tabIndex = -1;
    element.append(surface);
    layer.insertBefore(element, forward.element);
    const entry = { panel, element, heading, surface, progress: 0, manual:Boolean(initial?.manual) };
    element.classList.toggle('has-webgl-paper', graphics);
    if(initial) Object.assign(entry,{position:initial.rect,parent:initial.branchParent ?? initial.parent,side:initial.side,
      reserves:initial.reserves??[],reserveOrigin:initial.reserveOrigin});
    entries.set(panel.id, entry);
    if (modules) {
      const marker=entry.fold=makeMarker('previous');
      marker.element.classList.add('module-fold-tab');
      marker.element.dataset.moduleFold=panel.id;
      marker.element.setAttribute('aria-label',`${foldLabels[locale] ?? foldLabels.ru}. ${panel.blocks.map(block=>block.title).join(' · ')}`);
      marker.stamp.textContent='';
      marker.element.hidden=true;
      element.append(marker.element);
      // An older, still open table may load this module after a deployment.
      if(typeof window.NomadPaperCorner!=='function'){
        marker.element.addEventListener('nomad-paper-pull',()=>foldModules(panel.id));
        marker.element.addEventListener('click',event=>{
          if(!animating && entries.has(panel.id))foldModules(panel.id,{keyboard:!event.detail});
        });
      }else entry.cornerControl=window.NomadPaperCorner(marker.element,element,()=>{
        // Invalidate only this leaf. The renderer caches snapshots by identity.
        snapshots=snapshots.map(sheet=>sheet.ink===entry.surface ? {...sheet} : sheet);
        onLayout?.();
      },
        keyboard=>entries.has(panel.id) && foldModules(panel.id,{keyboard}));
    }
    if (model) {
      const read=()=>worldBounds(panel);
      entry.rail=rail(element,read,panel.id);
      const dock=initial?.docked===false ? undefined : {parent:initial?.parent ?? 'root',side:initial?.side ?? panel.direction};
      entry.loose=model.attach({element,layer,id:`growth/${articleId}/${panel.id}`,locale,read,world:a08,dock,
        grid:modules ? stockUnit : layoutVersion===leafGrid ? model.gridStep : undefined,onGrip:onCancelOpen??(()=>{}),
        onFree:()=>{entry.manual=true;},
        findJoin:modules ? (rect,anchors)=>nearestModuleJoin(rect,anchors,
          {...stockFor(stockUnit).find(format=>format.id===panel.format),height:panel.height,width:panel.width},(pose,parent)=>{
          if(card && overlaps(pose,card) || canPlace && !canPlace([pose],'growth/'+articleId+'/'+panel.id))return;
          const resting=a08.place(pose,`growth/${articleId}/${panel.id}`,parent);
          if(!resting.blocked && resting.docked) return resting.rect;
        },stockUnit) : undefined,
        update:(rect,dynamic)=>{entry.position=rect;entry.dynamic=dynamic;if(!dynamic) reconnect();refresh();},
        anchors:()=>{
          const nodes=[{id:'root',rect:root},...[...entries.values()].filter(other=>other!==entry && !other.dynamic)
            .map(other=>({id:other.panel.id,rect:worldBounds(other.panel)}))];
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
    if(modules){
      back.element.hidden=true;
      if(stowingModules) return;
      const rows=activeRows();
      const show=!hidden && hasNext();
      const nearby=readOccupied?.() || [];
      const runs=show?outline(rows,nearby):[];
      const owner=rows.slice().reverse().sort((a,b)=>
        Number(entries.get(b.id)?.manual===true)-Number(entries.get(a.id)?.manual===true)
        || (Math.abs(b.rect.elevation-a.rect.elevation)>1 ? b.rect.elevation-a.rect.elevation : 0)).find(row=>runs.some(r=>r.row===row));
      const run=runs.filter(r=>r.row===owner).sort((a,b)=>
        ['right','down','left','top'].indexOf(a.side)-['right','down','left','top'].indexOf(b.side)
        || (b.hi-b.lo)-(a.hi-a.lo))[0];
      function handle(id,rail,element) {
        const active=run && id===owner.id;
        rail?.showSides(active?[run.side]:[]);
        if(!active)return;
        const tab=element.querySelector(':scope > [data-a08-edge]:not([hidden])');
        tab.style.left=((run.a==='x'?(run.lo+run.hi)/2:run.fixed)-owner.rect.x)+'px';
        tab.style.top=((run.a==='y'?(run.lo+run.hi)/2:run.fixed)-owner.rect.y)+'px';
      }
      handle('root',rootRail,rootElement);
      for(const entry of entries.values()) {
        const settled=!hidden && !entry.dynamic && entry.progress>=.999;
        handle(entry.panel.id,entry.rail,entry.element);
        entry.fold.element.hidden=!settled;
        if(settled){placeModuleFold(entry,rows,nearby);entry.cornerControl?.settle();}
      }
      return;
    } else if(model){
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

  function outerSide(rect) {
    const x=(2*(rect.x-root.x)+rect.width-root.width)/(rect.width+root.width);
    const y=(2*(rect.y-root.y)+rect.height-root.height)/(rect.height+root.height);
    return model.sides.map(side=>{
      const {dx,dy}=model.edges[side];
      return {side,score:x*dx+y*dy};
    }).sort((a,b)=>b.score-a.score).map(({side})=>side);
  }

  function placeModuleFold(entry,rows,nearby) {
    const rect=worldBounds(entry.panel);
    const parent=anchorFor(entry.parent)?.rect || root;
    const px=parent.x+parent.width/2,py=parent.y+parent.height/2;
    const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([dx,dy])=>{
      const x=rect.x+(dx>0?rect.width:0),y=rect.y+(dy>0?rect.height:0);
      const corner={x:x-21,y:y-21,width:42,height:42};
      const blocked=Boolean(card && overlaps(corner,card)) || nearby.some(box=>!sameRect(box,rect) && overlaps(corner,box)) || rows.some(row=>row.id!==entry.panel.id && overlaps(row.rect,corner));
      return {dx,dy,blocked,distance:Math.hypot(x-px,y-py)};
    }).sort((a,b)=>Number(a.blocked)-Number(b.blocked)||b.distance-a.distance);
    const {dx,dy}=corners[0];
    const {element}=entry.fold;
    const side=entry.side==='top'||entry.side==='down'?(dy>0?'down':'top'):(dx>0?'right':'left');
    const target=(dx<0?'l':'r')+(dy<0?'t':'b');
    const place=()=>{
      entry.element.dataset.moduleReturnSide=element.dataset.growthSide=side;
      element.dataset.corner=dx<0?'left':'right';
      entry.element.dataset.turn=target;
      element.dataset.vertical=dy<0?'top':'bottom';
      Object.assign(element.style,{left:dx<0?'0':'100%',top:dy<0?'0':'100%'});
    };
    if(entry.cornerControl)entry.cornerControl.relocate(target,place);
    else place();
  }

  function placeMarker({element,stamp}, side, x, y, glyph, label) {
    element.dataset.growthSide = side;
    Object.assign(element.style, {left:`${x}px`, top:`${y}px`});
    const z=model && cursor ? worldBounds(panelsFor(cursor).at(-1)).elevation : root.elevation;
    element.style.setProperty('--growth-elevation', `${z}px`);
    stamp.textContent = glyph;
    element.setAttribute('aria-label', label);
  }

  function paint(entry) {
    const { panel, element, progress } = entry;
    const { x, y, width, height, elevation } = worldBounds(panel);
    Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height:`${height}px` });
    element.style.setProperty('--paper-elevation', `${elevation}px`);
    function publish() {
      element.style.setProperty('--paper-progress', String(progress));
      element.dataset.unfolding = String(moving || progress < 1);
    }
    const moving = panel.stage === movingStage;
    const compact = entry.foldSide ? entry.foldSide==='top' || entry.foldSide==='down' : panel.direction==='down';
    if(modules){
      element.toggleAttribute('data-manual-position',entry.manual);
      // Match the hit surface to the same elevation used by syncPaperInk.
      element.style.zIndex=String(5+Math.round(Math.max(0,elevation-root.elevation)*10));
    }
    if(model) element.dataset.a08Dock=entry.loose?.dock?.side??'';
    if(modules) element.toggleAttribute('data-module-folding',entry===closingEntry);
    if(!graphics || progress===0) publish();
    element.dataset.growthDirection = panel.direction;
    element.classList.toggle('table-paper--compact',compact);
    element.hidden = !rootReady;
    element.inert = closingModules || moving || progress < .999;
    entry.loose?.paint({x,y,width,height,elevation},rootReady && !closingModules && !moving && progress>=.999);
    const sheetBounds = { x, y, width, height };
    const feed=window.NomadLeafMotion.join(sheetBounds,anchorFor(entry.parent)?.rect ?? root,entry.side ?? panel.direction);
    return {id:`growth/${articleId}/${panel.id}`, mode:'article-growth', compact, feed,
      growthDirection:model ? undefined : panel.direction, sheetBounds, entryBounds:sheetBounds, elevation, progress, moving, dynamic:entry.dynamic,
      beneath:entry.position?.beneath, looseLeaf:Boolean(model), leafBody:entry.loose, ink:entry.surface, controls:[], paint:publish};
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

  function openModule({focus=false,animate=true,keyboard=false,persist=true,which,side,pullGesture,savedModule}) {
    if(!savedModule && !hasNext()) return false;
    const parent=anchorFor(which) || currentAnchor();
    const edge=side ?? freeSides(parent.id)[0];
    if(!savedModule && !edge) return false;
    if(!savedModule && !freeSides(parent.id).includes(edge)) return false;
    const chosen=pullGesture?.proposal;
    const proposal=savedModule ?? chosen ?? proposeModule(parent,edge,plan.stages+1);
    if(proposal.blocked) {
      if(persist) a08.blocked([proposal.blocked]);
      return false;
    }
    const {page,placement}=proposal;
    if(chosen) {
      // A second input may have printed one of these ranges since preview.
      if(!modulePage(sections,locale,page,plan.stages+1,available(),stockUnit))return false;
      const {sheet,parent:anchor}=placement.reserveOrigin;
      const support=a08.place(sheet,`growth/${articleId}/${page.id}`,parent.rect);
      if(!sameRect(parent.rect,anchor) || activeRows().some(row=>overlaps(sheet,row.rect)) ||
          support.blocked || canPlace && !canPlace([sheet]) || Math.abs(support.rect.elevation-placement.rect.elevation)>.1) {
        a08.blocked([sheet]);
        return false;
      }
      Object.assign(placement,support);
    }
    // Publish a new stage only after all its controllers have mounted.
    let entry;
    try {
      entry=mount(page,placement);
    } catch(error) {
      const partial=entries.get(page.id);
      entries.delete(page.id);
      partial?.cornerControl?.cancel();
      partial?.rail?.dispose();
      partial?.loose?.dispose();
      partial?.element.remove();
      refresh();
      console.error('Could not initialise article sheet',error);
      return false;
    }
    plan.panels.push(page);
    cursor=plan.stages=page.stage;
    entry.progress=0;
    function finish() {
      frame=0;
      entry.progress=1;
      entry.offset=undefined;
      openingEntry=undefined;
      if(!savedModule) reconnect();
      movingStage=undefined;
      animating=false;
      refresh();
      if(persist) onCursor?.(cursorSource());
      if(focus && (!animate || motion.matches)) onFocus?.(frameForStage(page.stage));
      if(keyboard) {
        if(hasNext()) entry.rail.focus(freeSides(page.id)[0]);
        else entry.fold.element.focus({preventScroll:true});
      }
    }
    if(!animate || motion.matches) finish();
    else {
      openingEntry=entry;
      movingStage=page.stage;
      animating=true;
      const feed=window.NomadLeafMotion.join(worldBounds(page),parent.rect,placement.side);
      const duration=window.NomadLeafMotion.duration(feed);
      if(focus) onFocus?.(frameForStage(page.stage),duration*.83);
      const start=performance.now();
      function slide(now) {
        const t=Math.max(0,Math.min(1,(now-start)/duration));
        if(t===1 || motion.matches) {finish();return;}
        entry.progress=t*t*(3-2*t);
        refresh();
        frame=requestAnimationFrame(slide);
      }
      slide(start);
    }
    return true;
  }

  function foldModules(id,{keyboard=false,animate=true,persist=true,complete}={}) {
    const selected=entries.get(id);
    if(disposed || animating || (id && (!rootReady || !controlsReady || !selected || selected.dynamic))) return false;
    reconnect();
    const branch=[...entries.values()].map(entry=>{
      const ancestors=new Set();
      for(let parent=entry.parent; entries.has(parent) && !ancestors.has(parent);parent=entries.get(parent).parent) {
        ancestors.add(parent);
      }
      const rect=worldBounds(entry.panel);
      const distance=Math.hypot(rect.x+rect.width/2-root.x-root.width/2,rect.y+rect.height/2-root.y-root.height/2);
      return {entry,ancestors,distance};
    }).filter(({entry,ancestors})=>!id || entry===selected || ancestors.has(id))
      .sort((a,b)=>b.ancestors.size-a.ancestors.size || b.distance-a.distance || b.entry.panel.stage-a.entry.panel.stage);
    if(!branch.length) return false;
    const focusParent=selected?.parent;
    let index=0;
    closingModules=true;
    animating=true;
    const stowSheets=[rootElement,...[...entries.values()].map(entry=>entry.element)];
    const stowDuration=animate && !motion.matches && branch.every(row=>row.entry.progress===1) ? stowTime : 0;
    stowingModules=stowDuration>0;
    if(stowingModules) for(const sheet of stowSheets) sheet.dataset.moduleStowing='';
    onCancelOpen?.();
    rootRail.cancelPull();
    for(const entry of entries.values()) entry.rail.cancelPull();
    pullOutline.hidden=true;
    for(const {entry} of branch) entry.loose.freeze();
    let elapsedEnd=0;
    for(const row of branch) {
      const {entry}=row;
      const feed=window.NomadLeafMotion.join(worldBounds(entry.panel),anchorFor(entry.parent)?.rect??root,entry.side);
      row.from=entry.progress;
      row.start=elapsedEnd;
      elapsedEnd+=row.from*Math.min(1450/branch.length,.84*window.NomadLeafMotion.duration(feed));
      row.end=elapsedEnd;
    }
    function remove(entry) {
      entry.cornerControl?.cancel();
      entry.rail.dispose();
      entry.loose.dispose();
      entry.element.remove();
      entries.delete(entry.panel.id);
      for(const remaining of entries.values()) remaining.loose.detachFrom(entry.panel.id);
    }
    function finish() {
      frame=0;
      closingEntry=undefined;
      movingStage=undefined;
      closingModules=false;
      animating=false;
      plan.panels=plan.panels.filter(panel=>entries.has(panel.id));
      cursor=plan.stages=plan.panels.at(-1)?.stage ?? 0;
      refresh();
      if(persist) onCursor?.(cursorSource());
      if(keyboard) {
        const parent=entries.get(focusParent);
        const button=parent?.fold.element ?? rootElement.querySelector('[data-paper-close]');
        button?.focus({preventScroll:true});
      }
      if(afterBranch) {
        const done=afterBranch;
        afterBranch=undefined;
        if(!foldAll(done)) done();
      }
      complete?.();
    }
    const start=performance.now();
    function step(now) {
      const elapsed=!animate || motion.matches ? Infinity : now-start-stowDuration;
      if(elapsed<0) {
        frame=requestAnimationFrame(step);
        return;
      }
      if(stowingModules) {
        stowingModules=false;
        for(const sheet of stowSheets) delete sheet.dataset.moduleStowing;
        positionMarker();
      }
      while(index<branch.length && elapsed >= branch[index].end) remove(branch[index++].entry);
      if(index===branch.length) {finish();return;}
      const entry=branch[index].entry;
      if(closingEntry!==entry) {
        closingEntry=entry;
        movingStage=entry.panel.stage;
        entry.foldSide=outerSide(worldBounds(entry.panel))[0];
      }
      const row=branch[index];
      const t=Math.max(0,(elapsed-row.start)/(row.end-row.start));
      entry.progress=row.from*(1-t*t*(3-2*t));
      refresh();
      frame=requestAnimationFrame(step);
    }
    refresh();
    step(start);
    return true;
  }

  function foldAll(complete) {
    if(!modules || disposed || !entries.size) return false;
    if(closingModules) {afterBranch=complete;return true;}
    if(openingEntry) {
      cancelAnimationFrame(frame);
      openingEntry.offset=undefined;
      openingEntry=undefined;
      movingStage=undefined;
      animating=false;
    }
    return foldModules(undefined,{persist:false,complete});
  }

  function change(delta, { focus = false, animate = true, keyboard = false, persist = true, confirmed = false, placement, anchor, restored = false, which, side, pullGesture, savedModule } = {}) {
    if (disposed || animating || !rootReady || !controlsReady) return false;
    const opening = delta > 0;
    if(modules) return opening ? openModule({focus,animate,keyboard,persist,which,side,pullGesture,savedModule}) :
      foldModules(which ?? currentAnchor().id,{keyboard,animate,persist});
    const target = cursor + delta;
    if(target<0 || target>plan.stages) return false;
    const stage = panelsFor(opening ? target : cursor);
    if (opening && model && !restored) {
      const parent=currentAnchor();
      placement ??= openingFrom(parent,stage[0].direction,stage);
      const proposed = stage.map(panel=>{
        const entry=placement.get(panel.id);
        const result=a08.place(entry.rect,`growth/${articleId}/${panel.id}`,parent.rect);
        return [panel.id,{...entry,...result}];
      });
      if (proposed.some(([,entry])=>entry.blocked)) {
        if (persist) a08.blocked(proposed.map(([,entry])=>entry.rect));
        return false;
      }
      placement=new Map(proposed);
    }
    const rects = opening ? stage.map(panel=>placement?.get(panel.id)?.rect??worldBounds(panel)) : [];
    if (opening && !model && onRequestOpen && persist && !confirmed) {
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
    if (opening && !model && !restored && canPlace && !canPlace(rects)) {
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
        if(model && hasNext()){
          const active=currentAnchor();
          const nextRail=entries.get(active.id)?.rail??rootRail;
          const preferred=moving[0]?.side ?? 'right';
          nextRail?.focus(preferred);
        } else {
          const control = opening ? (forward.element.hidden ? back : forward) : forward;
          control.element.focus({preventScroll:true});
        }
      }
    }
    if(model && placement && animate && !motion.matches){
      const start=performance.now();
      const {dx,dy}=model.edges[moving[0].side];
      const distance=28;
      for(const entry of moving){entry.progress=1;entry.offset={x:-distance*dx,y:-distance*dy};}
      refresh();
      function slide(now){
        const t=Math.min(1,(now-start)/155);
        const travel=-distance*(1-t)**3;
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
      const panel=modules && panelsFor(at).at(-1);
      const rect=panel ? worldBounds(panel) : currentAnchor().rect;
      bounds.push({x:rect.x-45,y:rect.y-45,width:rect.width+90,height:rect.height+90});
    }
    const entry=modules && at && entries.get(panelsFor(at)[0]?.id);
    // Framing a free sheet together with a distant root makes both unreadable.
    const free=entry && !entry.loose.dock;
    if (at === 1 && frameOverview && !free) bounds.push(root);
    if(entry && !free) {
      const parent=anchorFor(entry.parent);
      if(parent) bounds.push(parent.rect);
    }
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
    foldAll,
    focusCurrent() {
      const entry = [...entries.values()].at(-1);
      if (rootReady && !animating && entry) focusEntry(entry);
    },
    restore(position,offset) {
      if(modules) {
        if(!(position?.layout===moduleLayout || moduleLayout==='fibonacci-2' && position?.layout==='fibonacci-1') || position.locale!==locale || !Array.isArray(position.pages)) return false;
        const shifted=new Set(['root']);
        const drift=new Map(),verticalDrift=new Map();
        // Older saves store the join, but only the root height. Recover the
        // horizontal displacement from the child edge and carry its branch.
        for(let i=0;i<position.pages.length;i++) {
          for(const [id,row] of Object.entries(position.sheets ?? {})) {
            if(!row?.docked || drift.has(id)) continue;
            if(row.parent==='root') {
              const dx=root.x+root.width+moduleSeam-row.x-(offset?.x || 0);
              drift.set(id,row.side==='right' && Math.abs(dx)<1500 ? dx : 0);
            } else if(drift.has(row.parent)) drift.set(id,drift.get(row.parent));
          }
        }
        const align=offset && [offset.x,offset.y].every(Number.isFinite) && (offset.x || offset.y);
        if(align) {
          // Move the docked branch with its relocated root. Free sheets retain
          // their world positions and reconnect from the resulting geometry.
          for(let i=0;i<position.pages.length;i++){
            for(const [id,row] of Object.entries(position.sheets ?? {})){
              if(row?.docked && shifted.has(row.parent)) shifted.add(id);
            }
          }
        }
        for(const info of position.pages) {
          if(info?.closed===true) continue;
          const page=modulePage(sections,locale,info,cursor+1,available(),stockUnit);
          if(!page) return false;
          // Saved ranges are editorial boundaries. Keep the old width and
          // never shrink an existing leaf, even when a new caption is taller.
          const savedHeight=page.height;
          const probe=makeMeasure(layer,locale,model,stockUnit,layoutById);
          try {
            const ink=probe.measureModule(page.blocks,page.width,page.flow);
            if(ink>page.height)page.height=ink+8;
          } finally { probe.remove(); }
          const row=position.sheets?.[page.id];
          if(!row || ![row.x,row.y,row.elevation].every(Number.isFinite) || !model.sides.includes(row.side)
              || Math.max(Math.abs(row.x-root.x),Math.abs(row.y-root.y))>20000 || row.elevation<0 || row.elevation>300) return false;
          const placement={parent:anchorFor(row.parent)?.id ?? (Object.hasOwn(position.sheets,row.parent) ? row.parent : 'root'),
            branchParent:row.branchParent ?? row.parent ?? 'root',side:row.side,docked:Boolean(row.docked),
            rect:{...natural(page),x:row.x,y:row.y,elevation:row.elevation,beneath:row.beneath}};
          let dx=drift.get(page.id) || 0;
          let dy=row.docked ? (verticalDrift.get(row.parent) || 0)+(row.side==='top'?savedHeight-page.height:0) : 0;
          if(row.docked && row.parent==='root' && row.side==='down' && Number.isFinite(position.rootHeight)
              && Math.abs(row.y+ (offset?.y||0)-root.y-position.rootHeight-moduleSeam)<1)
            dy=root.height-position.rootHeight;
          // Retain a bottom-aligned join on the side of a shortened overview.
          if(row.docked && row.parent==='root' && ['left','right'].includes(row.side) &&
              Number.isFinite(position.rootHeight) && position.rootHeight>root.height) {
            const bottom=root.y-(offset?.y||0)+position.rootHeight;
            if(Math.abs(row.y+page.height-bottom)<5 || row.y>=root.y+root.height)
              dy=root.y+root.height-page.height-row.y-(offset?.y||0);
          }
          if(row.docked && (dy || dx || page.height!==savedHeight)) {
            // A shorter parent can drag a side leaf over its source card.
            // Slide only along the seam. Leave a free sheet at its saved
            // position if no clear landing remains alongside the new root.
            const box={...placement.rect,x:row.x+dx+(offset?.x||0),y:row.y+dy+(offset?.y||0)};
            const obstacles=[card,...(readOccupied?.() || []),...activeRows().map(row=>row.rect)].filter(Boolean);
            const clear=y=>!obstacles.some(r=>overlaps({...box,y},r));
            if(!clear(box.y)){
              const y=obstacles.flatMap(r=>[r.y+r.height+moduleSeam,r.y-box.height-moduleSeam])
                .filter(y=>y<root.y+root.height && y+box.height>root.y && clear(y))
                .sort((a,b)=>Math.abs(a-box.y)-Math.abs(b-box.y))[0];
              if(y!=null)dy+=y-box.y;
              else {dx=dy=0;placement.docked=false;}
            }
          }
          verticalDrift.set(page.id,dy);
          const moves=dx || dy || align && shifted.has(page.id);
          if(moves) {
            placement.rect.x+=dx+(offset?.x || 0);
            placement.rect.y+=dy+(offset?.y || 0);
            Object.assign(placement.rect,a08.rest(model.body(placement.rect),'growth/'+articleId+'/'+page.id,true));
          }
          const parent=anchorFor(placement.branchParent);
          if(!moves && parent && Array.isArray(row.reserves) && row.reserveOrigin){
            const finite=box=>box && ['x','y','width','height'].every(key=>Number.isFinite(box[key]));
            placement.reserves=row.reserves.filter(slot=>finite(slot?.rect));
            if(finite(row.reserveOrigin.parent) && finite(row.reserveOrigin.sheet)) placement.reserveOrigin=row.reserveOrigin;
          }
          // Before the manual flag, a raised undocked leaf was the persisted
          // representation of a deliberate overlap.
          placement.manual=!row.docked && (row.manual===true || row.manual==null && row.elevation>root.elevation+.2);
          const landing=restoreLanding(page,placement);
          if(!landing || !next({animate:false,persist:false,restored:true,savedModule:{page,placement:landing}}))return false;
        }
        reconnect();refresh();
        return true;
      }
      const sourceId = typeof position === 'string' ? position : position?.sourceId;
      if (!cursor && sourceId && model && (!position?.layout || position.layout==='legacy')) {
        layoutVersion='legacy';
        plan=preparePlan(layoutVersion);
      }
      const steps = [...new Set(plan.panels.filter(panel => panel.sourceId === sourceId).map(panel => panel.stage))];
      const index = Number.isInteger(position?.part) ? Math.max(0, Math.min(position.part,steps.length-1)) : steps.length-1;
      const stage = steps[index];
      let restored = stage !== undefined;
      while (restored && cursor < stage) {
        const panels=panelsFor(cursor+1);
        const recorded=model && panels.map(panel=>position?.sheets?.[panel.id]);
        const safe=recorded && recorded.every((row,index)=>row && (layoutVersion==='legacy' || row.format===panels[index].format) &&
          [row.x,row.y,row.elevation].every(Number.isFinite) &&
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
    resizeRoot(height,elevation) {
      if(!modules || !height || (root.height===height && root.elevation===elevation)) return;
      resizeSpread(height,elevation);
      onCursor?.(cursorSource());
    },
    refreshSupports() {
      if (model && rootReady && !animating) for(const entry of entries.values()) entry.loose.refreshSupport();
    },
    snapshots: () => snapshots,
    footprints: () => snapshots.filter(sheet => !sheet.moving && !sheet.dynamic && sheet.progress >= .999)
      .map(sheet => ({ ...sheet.sheetBounds, elevation:sheet.elevation,growthOwner:model?sheet.id:undefined,
        ...(model?{depth:model.depth,bottom:sheet.elevation-model.depth,beneath:sheet.beneath,leafBody:sheet.leafBody}:{}) })),
    get firstEdgeBounds() {
      return model ? {x:root.x-45,y:root.y-45,width:root.width+90,height:root.height+90} : markerBounds(forward.element);
    },
    get animating() { return animating; },
    get cursor() { return cursorSource(); },
    get position() {
      const sourceId = this.cursor;
      const steps = [...new Set(plan.panels.filter(panel => panel.sourceId === sourceId).map(panel => panel.stage))];
      const result={sourceId,part:steps.indexOf(cursor),layout:layoutVersion};
      if(modules){
        result.locale=locale;
        result.rootHeight=root.height;
        result.rootWidth=root.width;
        result.pages=plan.panels.filter(panel=>panel.stage<=cursor)
          .map(({ranges,flow,format,extraHeight})=>({ranges,flow,format,...(extraHeight&&{extraHeight})}));
      }
      if (model) result.sheets=Object.fromEntries([...entries.values()].filter(entry=>!entry.dynamic && entry.panel.stage<=cursor)
        .map(entry=>{
          const {x,y,elevation,beneath}={...natural(entry.panel),...entry.position};
          const dock=entry.loose.dock;
          return [entry.panel.id,{x,y,elevation,beneath,format:entry.panel.format,
            parent:dock?.parent ?? entry.parent,side:dock?.side ?? entry.side,docked:Boolean(dock),
            ...(modules && {branchParent:entry.parent,manual:entry.manual}),
            ...(entry.reserves?.length && {reserves:entry.reserves,reserveOrigin:entry.reserveOrigin})}];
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
      delete rootElement?.dataset.moduleStowing;
      rootRail?.dispose();
      if (pullOutline) pullOutline.remove();
      if (topicStrip) topicStrip.remove();
      forward.element.remove();
      back.element.remove();
      for (const entry of entries.values()) {entry.cornerControl?.cancel();entry.rail?.dispose();entry.loose?.dispose();entry.element.remove();}
      entries.clear();
      snapshots = [];
    },
  };
}
