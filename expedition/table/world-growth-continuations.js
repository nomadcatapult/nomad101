import { mountBlocks } from './paper-blocks.js';
export { mountBlocks, arrangeReader } from './paper-blocks.js';
import { leafGrid, planGrowth, planLooseGrowth } from './webgl-growth-plan.js?v=leaf-grid1';
export { articleGrowthSections, maizeFromReader } from './article-growth-adapter.js?v=elements1';
export { paperActions } from './paper-actions.js';
export { overviewFormat } from './module-paper-content.js?v=2.0.20';
import { sequentialRanges, availableModuleRanges, moduleChoices, layoutFor, modulePage } from './module-paper-content.js?v=2.0.20';
import { moduleSeam, moduleParents, nearestModuleJoin, outsideRuns, projectRun, stockFor, moduleUnit } from './module-paper-grid.js?v=compact-release1';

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
const topicLabels = {ru:'Темы листа',en:'Sheet topics',id:'Topik lembar',es:'Temas de la hoja'};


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

function moduleContent(blocks,flow,layoutById) {
  const grid=document.createElement('div');
  grid.className='world-growth-content module-sheet-content';
  grid.dataset.moduleFlow=flow;
  for(const block of blocks) {
    const section=document.createElement('section');
    section.className='module-content-block';
    section.dataset.moduleSection=block.id;
    section.dataset.articleBlock=block.id;
    const prose=document.createElement('div');
    prose.className='module-prose';
    for(const child of [...contentFor(block).children]) {
      (child.matches('.world-growth-eyebrow,h3') ? section : prose).append(child);
    }
    // Preserve the reader's inline links. Pictures use the same fixed
    // reservation and caption renderer as editor-supplied content.
    const lang=block.locale || 'ru';
    const descriptors=[];
    const add=(id,type,payload)=>descriptors.push({id,type,order:descriptors.length,minLevel:0,
      sourceIds:[],citationStatus:'unassigned',
      translations:{[lang]:{payload,status:'imported',basedOnRevision:1}}});
    for(const {src,alt} of block.illustrations || []) {
      const slug=src.toLowerCase().replace(/[^a-z0-9]+/g,'-');
      add(block.id+'-image-'+slug,'image',{src,alt});
    }
    const bodyId=block.id+'-body';
    const slot=document.createElement('div');
    slot.append(...prose.childNodes);
    add(bodyId,'text',{text:block.paragraphs.join('\n')});
    mountBlocks(prose,descriptors,{locale:lang,layoutById,slots:new Map([[bodyId,{element:slot,min:194}]])});
    section.append(prose);
    if(block.references?.length && block.to===block.referenceEnd) {
      const refs=document.createElement('div');
      refs.className='module-citations';
      for(const {label,url} of block.references) if(/^https?:\/\//i.test(url)) {
        const link=document.createElement('a');
        link.href=url;
        link.textContent=label;
        link.target='_blank';
        link.rel='noopener noreferrer';
        refs.append(link);
      }
      section.append(refs);
    }
    grid.append(section);
  }
  return grid;
}

function makeMeasure(layer, locale,a08,stockUnit,layoutById) {
  const probe = document.createElement('div');
  probe.toggleAttribute('data-compact-stock', stockUnit !== 38);
  probe.className = 'world-growth-measure';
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
    measureModule(blocks,width,flow) {
      probe.style.width=`${width}px`;
      probe.replaceChildren(moduleContent(blocks,flow,layoutById));
      return probe.firstElementChild.offsetHeight;
    },
    remove: () => probe.remove(),
  };
}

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
  const measuredModules = modules && new Map();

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
  const pullOutline = modules && document.createElement('div');
  if (pullOutline) {
    pullOutline.className='a08-snap-preview a08-pull-preview';
    pullOutline.hidden=true;
    pullOutline.setAttribute('role','status');
    layer.parentElement.append(pullOutline);
  }
  const topicStrip=modules && document.createElement('div');
  if(topicStrip) {
    topicStrip.className='topic-pull-strip';
    topicStrip.hidden=true;
    topicStrip.lang=locale;
    topicStrip.setAttribute('role','listbox');
    topicStrip.setAttribute('aria-label',topicLabels[locale] ?? topicLabels.ru);
    // The print and the outline share the board camera, including its perspective.
    layer.parentElement.append(topicStrip);
  }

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

  const sameRect=(a,b)=>['x','y','width','height'].every(key=>Math.abs(a[key]-b[key])<.02);
  const overlaps=(a,b)=>a.x+.02<b.x+b.width && b.x+.02<a.x+a.width && a.y+.02<b.y+b.height && b.y+.02<a.y+a.height;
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

  function currentReserves(rows) {
    return [...entries.values()].flatMap(entry=>{
      const source=anchorFor(entry.parent);
      if(!entry.reserveOrigin || !source || !sameRect(source.rect,entry.reserveOrigin.parent) ||
          !sameRect(worldBounds(entry.panel),entry.reserveOrigin.sheet)) return [];
      return entry.reserves.filter(slot=>!rows.some(row=>sameRect(row.rect,slot.rect)));
    });
  }

  // Exact edge contacts, including partially occupied sides. Only run the
  // search for a blocked automatic landing. Manual free bodies keep their pose.
  function vacantJoin(page,preferred,rows=activeRows(),obstacles=readOccupied?.()||[]){
    const blocked=[...rows.map(row=>row.rect),card,...obstacles].filter(Boolean);
    const runs=outsideRuns(rows,blocked);
    const id='growth/'+articleId+'/'+page.id;
    const options=[];
    for(const {row,side,a,n,span,lo,hi,fixed,sign} of runs){
      const size=page[span],depth=page[n==='x'?'width':'height'];
      const normal=fixed+(sign>0?moduleSeam:-depth-moduleSeam);
      const starts=new Set([lo,hi-size,(lo+hi-size)/2,preferred.rect[a]]);
      for(const box of blocked){
        if(box[n]>=normal+depth || box[n]+box[n==='x'?'width':'height']<=normal)continue;
        starts.add(box[a]-size-moduleSeam);
        starts.add(box[a]+box[span]+moduleSeam);
      }
      for(const at of starts){
        if(Math.min(hi,at+size)-Math.max(lo,at)<48)continue;
        const rect={...natural(page),[a]:at,[n]:normal};
        if(blocked.some(box=>overlaps(rect,box)))continue;
        const distance=Math.hypot(rect.x-preferred.rect.x,rect.y-preferred.rect.y);
        const cost=distance+(row.id===preferred.parent?0:stockUnit*3)+(side===preferred.side?0:stockUnit);
        options.push({rect,row,side,cost});
      }
    }
    for(const {rect,row,side} of options.sort((a,b)=>a.cost-b.cost)){
      const support=a08.place(rect,id,row.rect);
      if(support.blocked || !support.docked || blocked.some(box=>overlaps(support.rect,box)))continue;
      return {...support,side,parent:row.id,branchParent:row.id,reserves:[],
        reserveOrigin:{parent:row.rect,sheet:rect}};
    }
  }

  function restoreLanding(page,placement){
    const rows=activeRows();
    const own=rows.filter(row=>overlaps(row.rect,placement.rect));
    if(placement.manual){
      // Old loose leaves did not always record their support height. Preserve
      // an existing stack. Do not lift a lower leaf through its upper neighbour.
      for(const {rect,id} of own)if(id==='root' || Math.abs(rect.elevation-placement.rect.elevation)<.2){
        placement.rect.elevation=Math.max(placement.rect.elevation,rect.elevation+model.depth);
      }
      return placement;
    }
    // A previously raised manual page can be earlier in reading order
    // than the automatic page below it. Restore the two poses as a stack.
    const raised=new Set(own.filter(row=>entries.get(row.id)?.manual &&
      row.rect.elevation>placement.rect.elevation+.2).map(row=>'growth/'+articleId+'/'+row.id));
    const obstacles=(readOccupied?.()||[]).filter(r=>!raised.has(r.growthOwner));
    const blocked=own.length>raised.size || card && overlaps(card,placement.rect) ||
      obstacles.some(box=>overlaps(placement.rect,box));
    if(!blocked)return placement;
    const joined=vacantJoin(page,placement,rows,obstacles);
    if(joined)return joined;
    // A closed ring of obstacles has no dock. Keep the page accessible
    // outside that ring instead of dropping this and subsequent saved ranges.
    const solids=[card,...rows.map(row=>row.rect),...obstacles].filter(Boolean);
    const id='growth/'+articleId+'/'+page.id;
    const starts=solids.flatMap(r=>[r.x+r.width+moduleSeam,r.x-page.width-moduleSeam])
      .sort((a,b)=>Math.abs(a-placement.rect.x)-Math.abs(b-placement.rect.x));
    for(const x of starts){
      const rect={...natural(page),x,y:placement.rect.y};
      if(Math.abs(x-root.x)>20000 || solids.some(r=>overlaps(r,rect)))continue;
      const support=a08.place(rect,id,root);
      if(!support.blocked)return {...support,parent:'root',side:x>root.x?'right':'left',docked:false};
    }
  }

  function proposeModule(anchor,side,stage,topics=false,run,bundle) {
    const probe=makeMeasure(layer,locale,model,stockUnit,layoutById);
    try {
      const rows=activeRows();
      const reserves=currentReserves(rows);
      const obstacles=readOccupied?.();
      // The map and periodic table have decorative objects just outside their
      // reported footprints. Leave space for those when seeking a free landing.
      const margins=obstacles?.filter(box=>box.width>1000).map(box=>({
        x:box.x-12,y:box.y-154,width:box.width+312,height:box.height+380,
      })) ?? [];
      const clear=rect=>!rows.some(row=>overlaps(rect,row.rect)) &&
        (obstacles ? !obstacles.some(box=>overlaps(rect,box)) : !canPlace || canPlace([rect]));
      const measure=(blocks,width,flow)=>{
        const key=JSON.stringify([width,flow,blocks.map(({id,from,to})=>[id,from,to])]);
        if(!measuredModules.has(key)) measuredModules.set(key,probe.measureModule(blocks,width,flow));
        return measuredModules.get(key);
      };
      const input={bundle,anchor,side,rows,sections,available:available(),locale,stage,measure};
      if(run){
        // Place a whole topic against the chosen free portion. A neighbouring
        // sheet can occupy the rest of this same side. Test the two stops as
        // well as the preferred point, without searching across another leaf.
        const {a,span,lo,hi,at}=run;
        const found=new Map(),alternates=new Map();
        for(const {page,rect,options} of moduleChoices({...input,rows:[anchor],topics,unit:stockUnit})){
          const key=page.sourceId;
          if(found.has(key))continue;
          if(!alternates.has(key))alternates.set(key,{page,rect,options});
          const size=rect[span];
          const starts=[at-size/2,lo,hi-size,rect[a]];
          for(const pos of starts){
            if(pos>at || pos+size<at)continue;
            const sheet={...rect,[a]:pos};
            if(!clear(sheet) || card && overlaps(sheet,card))continue;
            const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,anchor.rect);
            if(support.blocked)continue;
            found.set(key,{page,options,placement:{parent:anchor.id,side,...support,reserves:[],
              reserveOrigin:{parent:anchor.rect,sheet}}});
            break;
          }
        }
        // Keep the requested topic available when this particular strip
        // is too shallow. The outline and commit use the same other edge.
        for(const [key,{page,rect,options}] of alternates){
          if(found.has(key))continue;
          const placement=vacantJoin(page,{rect,parent:anchor.id,side},rows,obstacles);
          if(placement)found.set(key,{page,placement,options});
        }
        return [...alternates.keys()].map(key=>found.get(key)).filter(Boolean);
      }
      const viable=({rect,reserves:future})=>reserves.every(slot=>{
          const fits=!overlaps(rect,slot.rect) || sameRect(rect,slot.rect);
          return fits && future.every(row=>!overlaps(row.rect,slot.rect) || sameRect(row.rect,slot.rect));
        });
      const reservedSlot = anchor.id==='root' && !plan.panels.length && a08.initialReserve;
      function reservePreference(a,b) {
        if(!reservedSlot) return 0;
        const score=rect=>Number(!overlaps(rect,reservedSlot));
        return score(a.rect)-score(b.rect);
      }
      let blocked;
      const formats=new Map();
      const overflow=new Map();
      {
        for(const {rect,page,format,options,reserves:reserved} of
          moduleChoices({...input,topics,unit:stockUnit}).filter(viable).sort(reservePreference)) {
          if(formats.has(format.id)) continue;
          if(!clear(rect) || card && overlaps(rect,card)) {
            blocked ??= rect;
            if(!overflow.has(format.id)) overflow.set(format.id,{page,options,rect});
            continue;
          }

          const support=a08.place(rect,`growth/${articleId}/${page.id}`,anchor.rect);
          if(!support.blocked) {
            const proposal={page,placement:{parent:anchor.id,side,...support,reserves:reserved,
              reserveOrigin:{parent:anchor.rect,sheet:rect}}};
            if(!topics) return proposal;
            formats.set(format.id,{...proposal,options});
          }
          blocked ??= support.rect;
        }
      }
      // A large subject can span more than the clear strip beside its parent.
      // Search a bounded neighbourhood in the pull direction, nearest first.
      // Free sheets already reconnect and fold through the normal branch model.
      for(const [id,{page,options,rect}] of overflow) {
        if(formats.has(id)) continue;
        const {dx,dy}=model.edges[side];
        // Slide along a free part of the requested edge before detaching.
        // This also preserves the lower-left join when the card sits above it.
        const axis=dx?'y':'x',span=dx?'height':'width';
        const start=anchor.rect[axis],end=start+anchor.rect[span];
        const stops=[card,...(obstacles??[]),...rows.map(r=>r.rect)].filter(Boolean)
          .flatMap(r=>[r[axis]+r[span]+moduleSeam,r[axis]-rect[span]-moduleSeam])
          .filter(a=>Math.min(end,a+rect[span])-Math.max(start,a)>=58)
          .sort((a,b)=>Math.abs(a-rect[axis])-Math.abs(b-rect[axis]));
        for(const at of stops) {
          const box={...rect,[axis]:at};
          if(!clear(box) || card && overlaps(box,card))continue;
          const support=a08.place(box,'growth/'+articleId+'/'+page.id,anchor.rect);
          if(support.blocked)continue;
          const proposal={page,placement:{parent:anchor.id,side,...support,reserves:[],
            reserveOrigin:{parent:anchor.rect,sheet:box}}};
          if(!topics)return proposal;
          formats.set(id,{...proposal,options});
          break;
        }
        if(formats.has(id))continue;
        const landing=vacantJoin(page,{rect,parent:anchor.id,side},rows,obstacles);
        if(landing){
          if(!topics)return {page,placement:landing};
          formats.set(id,{page,placement:landing,options});
          continue;
        }
        search: for(let radius=1;radius<=48;radius++) {
          for(let normal=0;normal<=radius;normal++) for(const sign of [-1,1]) {
            const tangent=(radius-normal)*sign;
            if(!tangent && sign<0) continue;
            const box={...rect,x:rect.x+(dx*normal+dy*tangent)*stockUnit,
              y:rect.y+(dy*normal+dx*tangent)*stockUnit};
            if(!clear(box) || margins.some(m=>overlaps(box,m)) || card && overlaps(box,card)) continue;
            const support=a08.place(box,`growth/${articleId}/${page.id}`,anchor.rect);
            if(support.blocked) continue;
            const proposal={page,placement:{parent:anchor.id,side,...support,docked:false,
              reserves:[],reserveOrigin:{parent:anchor.rect,sheet:box}}};
            if(!topics) return proposal;
            formats.set(id,{...proposal,options});
            break search;
          }
        }
      }
      if(topics) {
        return [...formats.values()].sort((a,b)=>sections.findIndex(s=>s.id===a.page.sourceId)-
          sections.findIndex(s=>s.id===b.page.sourceId));
      }
      if (!blocked) blocked=model.nextTo(anchor.rect,{width:anchor.rect.width,height:anchor.rect.height,elevation:anchor.rect.elevation},side);
      return {blocked};
    } finally { probe.remove(); }
  }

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

  function showOutline(pose,format) {
    const {x,y,width,height,elevation}=pose;
    Object.assign(pullOutline.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`,
      transform:`translateZ(calc(${elevation+.3}px + var(--topic-outline-lift, 0px)))`});
    if(format) pullOutline.dataset.topicFormat=format;
    pullOutline.hidden=false;
  }

  function topicGesture(which) {
    let session;
    function hide(){
      pullOutline.hidden=topicStrip.hidden=true;
      delete pullOutline.dataset.topicFormat;
      delete pullOutline.dataset.count;
      pullOutline.replaceChildren();
      topicStrip.replaceChildren();
    }
    function move(initial,forward,along,event){
      if(!session||!event)return;
      // Pointer capture keeps event.target on the first tab. Never use an
      // unrelated article under the pointer to commit a distant proposal.
      const foreign=document.elementsFromPoint(event.clientX,event.clientY)
        .find(n=>n.matches('.table-paper[data-paper-card]'));
      if(foreign && foreign.dataset.paperCard!==articleId){
        hide();
        session.rows=undefined;
        session.line.hidden=true;
        return;
      }
      session.line.hidden=false;
      const p=a08.toWorld(event,session.run.row.rect.elevation);
      const current=session.run;
      const distance=((p[current.n]-current.fixed)*current.sign-session.inset)*session.scale;
      const hit=session.rows && distance>18 ? {run:current,at:session.landing.at}
        : projectRun(session.runs,p,current,session.scale);
      const {run,at}=hit;
      const {row:anchor,side,a,n,fixed,sign,lo,hi}=run;
      const {rect}=anchor;
      const axis=a08.axis(rect,side);
      const vertical=a==='y',tangent=p[a];
      if(session.run!==run){
        hide();
        delete session.line.dataset.blocked;
        session.run=run;
        session.rows=undefined;
        session.inset=0;
        session.origin=tangent;
      }
      const depth=((p[n]-fixed)*sign-session.inset)*axis.scale;
      const {grip,line}=session;
      grip.dataset.side=side;
      const z=rect.elevation+2;
      const place=(element,across,along)=>{
        element.style.left=(vertical?across:along)+'px';
        element.style.top=(vertical?along:across)+'px';
        element.style.translate='-50% -50% '+z+'px';
      };
      place(grip,fixed+sign*21,at);
      place(line,fixed+sign*2,(lo+hi)/2);
      line.style.width=(vertical?4:hi-lo)+'px';
      line.style.height=(vertical?hi-lo:4)+'px';
      line.dataset.anchor=anchor.id;
      line.dataset.side=side;
      if(depth<(session.rows?2:7)){
        hide();session.rows=undefined;
        session.origin=tangent;
        return;
      }
      if(!session.rows){
        session.landing={...run,at};
        const choices=proposeModule(anchor,side,plan.stages+1,true,session.landing);
        if(!choices.length){line.dataset.blocked='';return;}
        delete line.dataset.blocked;
        session.choices=choices;
        const retained=choices.findIndex(c=>c.page.sourceId===session.topic);
        session.middle=retained<0?Math.floor(choices.length/2):retained;
        session.selected=-1;
        session.rows=printTopics(rect,side,choices,axis.scale,at,session.middle,anchor.id);
      }
      const {choices,middle}=session;
      const step=vertical?30:58;
      // Freeze the start while extending. Return to the shallow strip to
      // pick another subject without releasing the tab.
      const offset=(tangent-session.origin)*axis.scale/step;
      const settled=session.selected>=0 && (depth>=23 || Math.abs(middle+offset-session.selected)<.59);
      const selected=settled?session.selected:Math.max(0,Math.min(choices.length-1,middle+Math.round(offset)));
      if(session.selected!==selected){
        session.selected=selected;
        session.topic=choices[selected].page.sourceId;
        session.sequence=sequentialRanges(available(),choices[selected].page.ranges[0]);
        session.cache=new Map([[1,choices[selected]]]);
        session.count=1;
        session.rows.forEach((row,i)=>row.setAttribute('aria-selected',String(i===selected)));
      }
      const ready=depth>=(choices.length===1?12:23);
      topicStrip.hidden=ready || choices.length===1;
      if(!ready && choices.length>1){pullOutline.hidden=true;session.count=1;return;}
      const {sequence,cache,landing}=session;
      let count=session.count;
      // Screen pixels, independent of zoom. Hysteresis keeps a stationary
      // finger on the same page even at the boundary between two sizes.
      const stride=Math.min(36,Math.max(20,150/Math.max(1,sequence.length-1)));
      while(count<sequence.length && depth>=23+stride*count+3)count++;
      while(count>1 && depth<23+stride*(count-1)-3)count--;
      while(count>1){
        if(!cache.has(count)){
          const [next]=proposeModule(anchor,side,plan.stages+1,true,landing,sequence.slice(0,count));
          cache.set(count,next);
        }
        if(cache.get(count))break;
        count--;
      }
      session.count=count;
      const choice=cache.get(count);
      const {page,placement}=choice;
      if(session.preview!==choice || pullOutline.hidden){
        session.preview=choice;
        showOutline(placement.rect,page.format);
        pullOutline.dataset.count=count;
        const caption=document.createElement('div');
        const label=({ru:'Разделов',en:'Sections',id:'Bagian',es:'Secciones'})[locale] ?? 'Sections';
        caption.textContent=label+' · '+count+'\n'+page.blocks.map(b=>b.title).join('\n');
        Object.assign(caption.style,{position:'absolute',left:'6px',right:'6px',
          [placement.side==='top'?'bottom':'top']:'6px',whiteSpace:'pre-line',overflowWrap:'anywhere',
          background:'#fff8eae8',color:'#30271c',padding:'6px',borderRadius:'5px',
          font:'600 '+Math.min(30,Math.max(16,12/axis.scale))+'px/1.2 system-ui'});
        pullOutline.replaceChildren(caption);
        if(caption.offsetHeight>page.height-20)
          caption.style.fontSize=Math.max(13,parseFloat(caption.style.fontSize)*(page.height-20)/caption.offsetHeight)+'px';
        // A long leaf may reach far above the viewport. Keep its index
        // next to the joint, within the contour.
        if(placement.side==='left' || placement.side==='right'){
          const y=landing.at-placement.rect.y-caption.offsetHeight/2;
          caption.style.top=Math.max(6,Math.min(y,page.height-caption.offsetHeight-16))+'px';
        }
      }
      if(ready)return choice;
    }
    return {
      begin(side,start,tab){
        const rect=anchorFor(which).rect;
        const grab=a08.toWorld({clientX:start.x,clientY:start.y},rect.elevation);
        const runs=outline();
        const scale=a08.axis(rect,side).scale;
        const run=projectRun(runs.filter(r=>r.row.id===which && r.side===side),grab,null,scale)?.run;
        if(!run)return;
        const grip=document.createElement('i'),line=document.createElement('i');
        grip.className='article-perimeter-grip';
        line.className='article-edge-candidate';
        for(const node of [line,grip]){
          node.setAttribute('aria-hidden','true');
          layer.append(node);
        }
        tab.style.opacity='0';
        tab.style.pointerEvents='none';
        session={tab,runs,run,grip,line,scale,origin:grab[run.a],inset:(grab[run.n]-run.fixed)*run.sign};
        move(side,0,0,{clientX:start.x,clientY:start.y});
      },
      move,finish:move,
      end(){
        session?.tab.style.removeProperty('opacity');
        session?.tab.style.removeProperty('pointer-events');
        session?.grip.remove();
        session?.line.remove();
        session=undefined;
        hide();
      },
    };
  }

  function printTopics(rect,side,choices,scale,at,middle,anchorId) {
    const {dx,dy}=model.edges[side];
    const track=document.createElement('div');
    track.className='topic-pull-track';
    const horizontal = Boolean(dy);
    const compact = innerWidth <= 660;
    track.toggleAttribute('data-compact', compact || choices.length>5);
    const rows=choices.map(({page},index)=>{
      const row=makeTopicOption(page.blocks);
      const label=document.createElement('span');
      label.className='topic-pull-label';
      label.textContent=row.textContent.replace(/(^|\s)(\p{L}) (?=\p{L})/gu,'$1$2\u00a0');
      row.setAttribute('aria-label',row.textContent);
      row.setAttribute('aria-selected',String(index===middle));
      row.replaceChildren(label);
      track.append(row);
      return row;
    });
    const z=Math.max(rect.elevation,...choices.map(c=>c.placement.rect.elevation))+2;
    const factor=Math.max(.7,Math.min(2.4,.58/scale));
    const projected = Math.max(.25, factor * scale);
    const columns = horizontal ? Math.min(track.hasAttribute('data-compact') ? 3 : 5, rows.length) : 1;
    const available = horizontal ? Math.min(innerWidth - 24, compact ? 282 : 475) : Math.min(innerWidth - 24, compact ? 163 : 212);
    const width = Math.min(available / projected, columns * (horizontal ? 177 : 300));
    const labelWidth = width / columns;
    track.style.setProperty('--topic-width',width+'px');
    track.style.setProperty('--topic-font',Math.max(16,Math.min(22,(labelWidth-20)/7))+'px');
    topicStrip.dataset.side=side;
    Object.assign(topicStrip.style,{
      left:(dx?rect.x+rect.width*(dx+1)/2:at)+'px',top:(dy?rect.y+rect.height*(dy+1)/2:at)+'px',
      transform:'translateZ(calc('+z+'px + var(--topic-outline-lift, 0px))) scale('+factor+')',
    });
    topicStrip.replaceChildren(track);
    topicStrip.hidden=false;

    // Keep the visual strip inside the viewport without moving its gesture anchor.
    // Measure the projected local axes once, as perspective can skew both.
    const probes=Array.from({length:3},(_,i)=>{
      const probe=document.createElement('i');
      probe.style.cssText='position:absolute;width:0;height:0;left:'+(i===1?64:0)+'px;top:'+(i===2?64:0)+'px';
      topicStrip.append(probe);
      return probe;
    });
    const [o,x,y]=probes.map(node=>node.getBoundingClientRect());
    let box=track.getBoundingClientRect();
    probes.forEach(node=>node.remove());
    const margin=10;
    if(box.width>innerWidth-margin*2){
      track.style.setProperty('--topic-width',(width*(innerWidth-margin*2)/box.width-3)+'px');
      box=track.getBoundingClientRect();
    }
    const offset=(lo,hi,limit)=>Math.max(margin-lo,Math.min(0,limit-margin-hi));
    const screenX=offset(box.left,box.right,innerWidth);
    let screenY=offset(box.top,box.bottom,innerHeight);
    const paper=(anchorId==='root'?rootElement:entries.get(anchorId)?.element)?.getBoundingClientRect();
    if(!horizontal && paper && screenX &&
      box.left+screenX<paper.right && box.right+screenX>paper.left &&
      box.top<paper.bottom && box.bottom>paper.top){
      // With no space outside the side edge, keep the ink clear by using
      // the closest free space above or below the same sheet.
      const dockTop=document.getElementById('table-toolbox')?.getBoundingClientRect().top ?? innerHeight;
      const above=paper.top-margin-box.bottom;
      const below=paper.bottom+margin-box.top;
      const candidates=[above,below].filter(shift=>box.top+shift>=margin && box.bottom+shift<=dockTop-margin);
      candidates.sort((a,b)=>Math.abs(a)-Math.abs(b));
      screenY=candidates[0] ?? screenY;
    }
    const ax=(x.left-o.left)/64, ay=(x.top-o.top)/64;
    const bx=(y.left-o.left)/64, by=(y.top-o.top)/64;
    const determinant=ax*by-ay*bx;
    if(Math.abs(determinant)>.002 && (screenX || screenY)){
      const localX=(screenX*by-screenY*bx)/determinant;
      const localY=(screenY*ax-screenX*ay)/determinant;
      track.style.transform='translate('+localX+'px,'+localY+'px)';
    }
    return rows;
  }

  function makeTopicOption(blocks,disabled=false) {
    const row=document.createElement('div');
    row.dataset.topicOption=blocks.map(block=>block.id).join(',');
    row.setAttribute('role','option');
    row.setAttribute('aria-disabled',String(disabled));
    row.textContent=blocks.map(block=>block.title).join(' + ');
    return row;
  }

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
      marker.element.addEventListener('nomad-paper-pull',()=>foldModules(panel.id));
      marker.element.addEventListener('click',event=>{
        if (!animating && entries.has(panel.id)) foldModules(panel.id,{keyboard:!event.detail});
      });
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
        if(settled) placeModuleFold(entry,rows,nearby);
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
    entry.element.dataset.moduleReturnSide=element.dataset.growthSide=side;
    element.dataset.corner=dx<0?'left':'right';
    entry.element.dataset.turn=(dx<0?'l':'r')+(dy<0?'t':'b');
    element.dataset.vertical=dy<0?'top':'bottom';
    Object.assign(element.style,{left:dx<0?'0':'100%',top:dy<0?'0':'100%'});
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
    plan.panels.push(page);
    cursor=plan.stages=plan.panels.at(-1).stage;
    const entry=mount(page,placement);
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
      for (const entry of entries.values()) {entry.rail?.dispose();entry.loose?.dispose();entry.element.remove();}
      entries.clear();
      snapshots = [];
    },
  };
}
