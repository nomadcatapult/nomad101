import { makeMeasure } from './paper-measure.js?v=142f';
import { moduleChoices } from './module-paper-content.js?v=165a';
import { moduleSeam, outsideRuns } from './module-paper-grid.js?v=compact-release1';

// The same rule runs for preview, pointer release and saved sheet recovery.
export const hardObstacle=box=>!box.paperSupport;
export const sameRect=(a,b)=>['x','y','width','height'].every(key=>Math.abs(a[key]-b[key])<.02);
export const overlaps=(a,b)=>a.x+.02<b.x+b.width && b.x+.02<a.x+a.width && a.y+.02<b.y+b.height && b.y+.02<a.y+a.height;

function paperBounds(rect){
  const c=Math.abs(Math.cos(rect.rotation||0)),s=Math.abs(Math.sin(rect.rotation||0));
  const width=rect.width*c+rect.height*s,height=rect.height*c+rect.width*s;
  return {x:rect.x+(rect.width-width)/2,y:rect.y+(rect.height-height)/2,width,height};
}

export function coversOwner(rect,card){
  return Boolean(card && overlaps(paperBounds(rect),card));
}

export function besideOwner(rect,card,from){
  if(!coversOwner(rect,card))return rect;
  const box=paperBounds(rect);
  const gap=8;
  const options=[
    {x:card.x-box.x-box.width-gap,y:0},
    {x:card.x+card.width-box.x+gap,y:0},
    {x:0,y:card.y-box.y-box.height-gap},
    {x:0,y:card.y+card.height-box.y+gap}
  ];
  // While extracting, keep the paper on the side of the card where
  // its cover starts. A diagonal pull cannot flip to the far edge.
  const origin=from && paperBounds(from);
  const gaps=origin && [card.x-origin.x-origin.width,origin.x-card.x-card.width,
    card.y-origin.y-origin.height,origin.y-card.y-card.height];
  const side=gaps && Math.max(...gaps);
  const delta=side>=0 && gaps ? options[gaps.indexOf(side)] :
    options.sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y))[0];
  return {...rect,x:rect.x+delta.x,y:rect.y+delta.y};
}

// A section's stock is clipped while it is tucked under the cover.
export function clearExtractingOwner(final,slide,card,root){
  const {width,height}=final;
  const {x,y,rotation=0,cut=0,trim=0}=slide;
  const stock={x:final.x+x+trim-Math.sin(rotation)*cut/2,
    y:final.y+y+(1+Math.cos(rotation))*cut/2,width:width-2*trim,height:height-cut,rotation};
  if(stock.width<=0 || stock.height<=0)return slide;
  const free=besideOwner(stock,card,root);
  if(free===stock)return slide;
  return {...slide,x:x+free.x-stock.x,y:y+free.y-stock.y};
}

export function limitAtOwner(initial,rect,card){
  if(!coversOwner(rect,card))return rect;
  if(coversOwner(initial,card))return besideOwner(rect,card);
  let lo=0,hi=1,clear=initial;
  const angle=rect.rotation||0,startAngle=initial.rotation||0;
  const turn=Math.atan2(Math.sin(angle-startAngle),Math.cos(angle-startAngle));
  for(let i=0;i<14;i++){
    const t=(lo+hi)/2;
    const next={...initial,rotation:startAngle+turn*t};
    for(const key of ['x','y','width','height','elevation'])next[key]=initial[key]+(rect[key]-initial[key])*t;
    if(coversOwner(next,card))hi=t;
    else {lo=t;clear=next;}
  }
  return clear;
}

// Read live positions and occupancy for each proposal. Measurements belong to one paper.
export function createModulePlacement({
  layer, locale, model, stockUnit, layoutById, sections, articleId, root, card, a08,
  entries, activeRows, anchorFor, natural, worldBounds, readOccupied, canPlace, available, readPlan,
}) {
  const measuredModules = new Map();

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
      if(preferred.lockEdge && (side!==preferred.side || row.id!==preferred.parent))continue;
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
    const clear=besideOwner(placement.rect,card);
    if(clear!==placement.rect){
      const support=a08.place(clear,'growth/'+articleId+'/'+page.id,root,true);
      if(!support.blocked)return {...placement,...support,docked:false,reserves:[],reserveOrigin:undefined};
      placement={...placement,manual:false};
    }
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
    const obstacles=(readOccupied?.()||[]).filter(r=>hardObstacle(r) && !raised.has(r.growthOwner));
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

  function proposeModule(anchor,side,stage,topics=false,run,bundle,orientation) {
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
        const {a,span,at}=run;
        const found=new Map(),alternates=new Map(),stacked=new Map();
        const variants=moduleChoices({...input,rows:[anchor],topics,unit:stockUnit,orientation});
        if(orientation){
          const fits=({rect})=>orientation==='wide' ? rect.width>rect.height : rect.height>rect.width;
          variants.sort((a,b)=>Number(fits(b))-Number(fits(a)));
        }
        for(const {page,rect,options} of variants){
          const key=page.sourceId;
          if(found.has(key))continue;
          const sheet={...rect,[a]:at-rect[span]/2};
          if(!alternates.has(key))alternates.set(key,{page,rect:sheet,options});
          const choice={page,options,placement:{parent:anchor.id,side,reserves:[],
            reserveOrigin:{parent:anchor.rect,sheet}}};
          const result=slideProposal(choice,run,0,0,rows,obstacles);
          if(!result)continue;
          if(result.placement.stacked && !orientation){
            if(!stacked.has(key))stacked.set(key,result);
          }else found.set(key,result);
        }
        // A blocked slot may slide along the captured edge only.
        for(const [key,{page,rect,options}] of alternates){
          if(found.has(key))continue;
          if(stacked.has(key)){found.set(key,stacked.get(key));continue;}
          const placement=vacantJoin(page,{rect,parent:anchor.id,side,lockEdge:true},rows,obstacles);
          if(placement)found.set(key,{page,placement,options});
        }
        return [...alternates.keys()].map(key=>found.get(key)).filter(Boolean);
      }
      const viable=({rect,reserves:future})=>reserves.every(slot=>{
          const fits=!overlaps(rect,slot.rect) || sameRect(rect,slot.rect);
          return fits && future.every(row=>!overlaps(row.rect,slot.rect) || sameRect(row.rect,slot.rect));
        });
      const reservedSlot = anchor.id==='root' && !readPlan().panels.length && a08.initialReserve;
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

  // Shift an already measured leaf without reflowing its content on every move.
  function slideProposal(choice,run,along,outward,rows=activeRows(),obstacles=readOccupied?.()){
    const {placement,page}=choice;
    const {sheet,parent}=placement.reserveOrigin;
    const {a,n,sign}=run;
    const rect={...sheet,[a]:sheet[a]+along,[n]:sheet[n]+sign*outward};
    const solids=[card,...(obstacles||[]).filter(box=>hardObstacle(box) && !box.stackableSheet)].filter(Boolean);
    const soft=[...rows.map(row=>row.rect),...(obstacles||[]).filter(box=>box.stackableSheet || box.cardFace)];
    // Project onto the nearest free interval without jumping to a distant edge.
    // If both stops are too far, retain the pointer position on the upper layer.
    const stops=new Set([rect[a]]);
    const depth=n==='x'?'width':'height';
    for(const box of [...solids,...soft]){
      if(box[n]>=rect[n]+rect[depth] || box[n]+box[depth]<=rect[n])continue;
      stops.add(box[a]-rect[run.span]-moduleSeam);
      stops.add(box[a]+box[run.span]+moduleSeam);
    }
    const distance=at=>Math.abs(at-rect[a]);
    let fallback;
    for(const at of [...stops].filter(at=>distance(at)<=2*stockUnit).sort((x,y)=>distance(x)-distance(y))){
      const target={...rect,[a]:at};
      if(solids.some(box=>overlaps(target,box)) || (!obstacles && canPlace && !canPlace([target])))continue;
      const stacked=soft.some(box=>overlaps(target,box));
      if(stacked && fallback)continue;
      const support=a08.place(target,'growth/'+articleId+'/'+page.id,parent);
      if(support.blocked)continue;
      const contact=Math.min(run.hi,at+rect[run.span])-Math.max(run.lo,at);
      const docked=!stacked && outward===0 && contact>=48 && support.docked;
      const result={...choice,placement:{...placement,...support,docked,manual:!docked,stacked,
        reserveOrigin:{parent,sheet:target}}};
      if(!stacked)return result;
      fallback=result;
    }
    return fallback;
  }

  // A section is always measured at the primary sheet. The neighbours can
  // change its landing, never its source, reading range, or the tab order.
  function fitSection(page,makeLeaf,width,target,saved){
    const measure=makeLeaf(page,layoutById);
    const paper=document.createElement('section');
    paper.className='table-paper world-growth-page';
    paper.dataset.paperCard=articleId;
    paper.lang=locale;
    paper.toggleAttribute('data-compact-stock',stockUnit!==38);
    for(const key of ['a08','moduleGrid','habitat'])paper.dataset[key]='';
    const surface=document.createElement('div');
    surface.className='table-paper-surface';
    surface.append(measure.leaf);
    paper.append(surface);
    layer.append(paper);
    try{
      // A committed gesture may end just past the last paragraph after a
      // line reflows. Keep that margin while still fitting the current text.
        const height=Number.isInteger(saved?.level) && page.blocks.some(b=>b.authoredLevels) ?
          measure.authoredHeight(width,target,saved.level)
          :saved?.exact ? Math.max(measure.minHeight(width),Math.min(900,target))
        :measure.sectionHeight(width,target,!!saved);
      page.width=width;
      page.height=height;
      page.leafSize={w:width,h:height,...(saved?.rotation && {rotation:saved.rotation}),...(saved?.exact && {exact:true})};
      return measure.reachableHeight(width);
    }finally{paper.remove();}
  }

  function rootTopic(range,stage,gap,manual=false,bundle=[range],makeLeaf,remainingWidth=0){
    const anchor={id:'root',rect:root};
    const probe=makeMeasure(layer,locale,model,stockUnit,layoutById);
    let variants;
    try{
      variants=moduleChoices({anchor,side:'down',rows:[anchor],sections,locale,stage,
        available:available(),bundle,unit:stockUnit,measure:probe.measureModule});
    }finally{probe.remove();}
    const frame=!manual && a08.gripFrame?.();
    const narrow=frame && frame.cx<250 && frame.cy>frame.cx;
    // Portrait sheets share one column. Otherwise a wider third page may
    // collide with the book on the left and fall below the bottom tools.
    const column=10*stockUnit-4;
    const page=(narrow?variants.find(v=>v.page.width===column)?.page:undefined)
      ??variants.find(v=>v.page.width>=column && v.page.width<=13*stockUnit &&
        v.page.flow!=='pair')?.page
      ??variants[0]?.page;
    if(!page)return;
    const previous=bundle.map(r=>a08.readingSize?.(r.sourceId)).find(Boolean);
    // A stock rectangle budgets the initial reading, not the visible paper.
    // Never leave a second column empty when just the first thought is visible.
    page.flow=bundle.length>1?'stack':'one';
    const width=previous?.w??(narrow?column:page.height>620?16*stockUnit-4:page.width);
    const budget=page.blocks[0].introduction || page.blocks[0].startAtMinimum ? 0 :
      bundle.length>1 ? 620 : Math.min(620,page.height);
    const fullHeight=fitSection(page,makeLeaf,width,previous?.h??budget,previous);
    if(!manual && previous?.pose){
      const rect={...natural(page),...previous.pose,width,height:page.height};
      // Keep the chosen XY, but resolve supports again: a card may have
      // moved onto that part of the desk while the section was stowed.
      const support=a08.rest(model.body(rect),'growth/'+articleId+'/'+page.id,true,rect.beneath??{},rect.elevation);
      Object.assign(rect,support);
      const placement=restoreLanding(page,{rect,manual:true,docked:false,parent:'root',side:'down',
        sourceParent:'root',reserves:[],recalled:true});
      if(placement)return {page,placement};
    }
    const obstacles=[card,...activeRows().map(row=>row.rect),...(readOccupied?.()||[]).filter(hardObstacle)].filter(Boolean);
    const start={...natural(page),x:root.x+(root.width-page.width)/2,y:root.y+root.height+gap};
    // The remaining tabs slide towards the left once the selected one
    // detaches. Reserve their new footprint, including a rotated owner.
    let index;
    if(!manual && remainingWidth){
      const angle=root.rotation||0,c=Math.cos(angle),s=Math.sin(angle);
      const dx=(remainingWidth-root.width)/2,dy=root.height/2+16;
      const x=root.x+root.width/2+c*dx-s*dy,y=root.y+root.height/2+s*dx+c*dy;
      const w=Math.abs(c)*remainingWidth/2+Math.abs(s)*16+10;
      const h=Math.abs(s)*remainingWidth/2+Math.abs(c)*16+10;
      index={x:x-w,y:y-h,width:w*2,height:h*2};
      obstacles.push(index);
    }
    // A click has no release point. Prefer a fully visible page below the
    // index, then a free side or the space above. A pointer drag chooses
    // its own landing later and must not inherit this automatic direction.
    if(!manual && a08.gripFrame && window.NomadLeafMotion?.fitRelease){
      const fit=window.NomadLeafMotion.fitRelease(a08);
      const c=Math.abs(Math.cos(root.rotation||0)),s=Math.abs(Math.sin(root.rotation||0));
      const cx=root.x+root.width/2,cy=root.y+root.height/2;
      const w=(root.width*c+root.height*s)/2,h=(root.width*s+root.height*c)/2;
      const cover={x:cx-w,y:cy-h,width:2*w,height:2*h};
      const center=cy-page.height/2;
      const slots=[['down',start.x,cy+h+gap],['left',cx-w-page.width-16,center],
        ['right',cx+w+16,center],['top',start.x,cy-h-page.height-16]];
      // A raised owner can hide the heading or the last lines of its
      // neighbour in projection even if the world rectangles are clear.
      // On a phone prefer a free strip above it and reveal the whole page.
      if(narrow && !previous && root.elevation>30){
        const upper=cy-h-page.height-16-root.elevation;
        const x=fit({...start,y:upper,elevation:model.depth}).x;
        const candidates=[x,start.x,...obstacles.flatMap(o=>[o.x-page.width-12,o.x+o.width+12])];
        for(const left of [...new Set(candidates)].sort((a,b)=>Math.abs(a-x)-Math.abs(b-x)).slice(0,8)){
          if(Math.abs(left-x)>page.width*1.5)continue;
          const sheet={...start,x:left,y:upper};
          if(obstacles.some(o=>overlaps(o,sheet)))continue;
          const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
          if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side:'top',
            revealWhole:true,sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
        }
      }
      // A new short reading may grow several paragraphs downwards. Try the
      // whole footprint first, keeping the printed sheet at its real size.
      // No reservation is recorded or applied to an existing desk.
      if(!previous && page.blocks[0].startAtMinimum && fullHeight>page.height){
        for(const [side,x,y] of slots){
          const room=fit({...start,x,y:side==='top'?cy-h-fullHeight-16:y,height:fullHeight});
          if((side==='down' && room.y<cy+h+gap-1) || overlaps(room,cover) ||
            obstacles.some(o=>overlaps(o,room)))continue;
          const sheet={...room,height:page.height};
          const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
          if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side,
            sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
        }
      }
      for(const [side,x,y] of slots){
        const sheet=fit({...start,x,y});
        if((side==='down' && sheet.y<cy+h+gap-1) || overlaps(sheet,cover) ||
            obstacles.some(o=>overlaps(o,sheet)))continue;
        const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
        if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side,
          sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
      }
      // Search the free strips alongside the owner before stacking. A
      // bounded sample keeps a click cheap on a crowded table.
      const nearby=[];
      for(const [side,x,y] of slots){
        const horizontal=side==='down'||side==='top';
        const origin=horizontal?x:y;
        const edges=obstacles.flatMap(o=>horizontal?
          [o.x-page.width-12,o.x+o.width+12]:
          [o.y-page.height-12,o.y+o.height+12]);
        const offsets=[...new Set(edges)].sort((a,b)=>Math.abs(a-origin)-Math.abs(b-origin));
        for(const at of offsets.slice(0,4)){
          const sheet=fit({...start,x:horizontal?at:x,y:horizontal?y:at});
          const distance=Math.hypot(sheet.x-start.x,sheet.y-start.y);
          nearby.push({sheet,side,distance});
        }
      }
      for(const {sheet,side} of nearby.sort((a,b)=>a.distance-b.distance)){
        if(overlaps(sheet,cover)||obstacles.some(o=>overlaps(o,sheet)))continue;
        const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
        if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side,
          sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
      }
      // A second topic may have no vacant visible slot. Lay it on top of
      // existing paper rather than sending its final paragraphs off-screen.
      // Prefer the least overlap and leave access to the remaining tabs.
      const members=activeRows();
      const rows=members.map(r=>r.rect);
      // Stagger a stack by the title band so the previous leaf can still
      // be picked up. Never move that leaf, even if the user placed it.
      const headers=members.filter(r=>r.id!=='root').map(({rect})=>({...rect,height:Math.min(64,rect.height)}));
      const solid=(readOccupied?.()||[]).filter(o=>hardObstacle(o)&&!o.stackableSheet);
      const area=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*
        Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
      const choices=[];
      for(const [side,x,y] of [...slots,
        ...headers.slice().sort((a,b)=>Math.hypot(a.x-start.x,a.y-start.y)-Math.hypot(b.x-start.x,b.y-start.y))
          .slice(0,8).map(r=>['top',r.x,r.y+r.height+4]),
        ['top',cx-w-page.width-16,cy-h-page.height-16],
        ['top',cx+w+16,cy-h-page.height-16],
        ['left',cx-w-page.width-16,cy+h+gap],
        ['right',cx+w+16,cy+h+gap]]){
        const sheet=fit({...start,x,y});
        // Prefer keeping the whole page on screen. If the screen is too
        // small, move the paper just past the nearest edge of the tabs.
        const free=index && overlaps(sheet,index)?[
          {...sheet,x:index.x-sheet.width},{...sheet,x:index.x+index.width},
          {...sheet,y:index.y-sheet.height},{...sheet,y:index.y+index.height}
        ]:[sheet];
        for(const candidate of free){
          if(coversOwner(candidate,card) || solid.some(o=>overlaps(o,candidate)))continue;
          const drift=Math.abs(candidate.x-sheet.x)+Math.abs(candidate.y-sheet.y);
          const cost=rows.reduce((n,o)=>n+area(o,candidate),0)+
            headers.reduce((n,o)=>n+area(o,candidate)*7,0)+
            area(cover,candidate)+drift*1000;
          choices.push({sheet:candidate,side,cost,drift});
        }
      }
      for(const {sheet,side} of choices.sort((a,b)=>Number(!!a.drift)-Number(!!b.drift)||a.cost-b.cost)){
        const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
        if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side,
          stacked:true,manual:true,screenStack:true,sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
      }
    }
    const near=[start.x,...obstacles.flatMap(o=>[o.x-page.width-16,o.x+o.width+16])]
      .sort((a,b)=>Math.abs(a-start.x)-Math.abs(b-start.x));
    const ys=[start.y,...obstacles.map(o=>o.y+o.height+16).filter(y=>y>start.y)].sort((a,b)=>a-b);
    const columns=[...new Set(near)],lines=[...new Set(ys)];
    for(const y of (manual?lines:lines.slice(0,5)))for(const x of (manual?columns:columns.slice(0,7))){
      if(Math.abs(x-start.x)>1850 || y-start.y>3000)continue;
      const sheet={...start,x,y};
      if(obstacles.some(o=>overlaps(o,sheet)))continue;
      const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
      if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side:'down',
        sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
    }
  }

  return {restoreLanding, proposeModule, slideProposal, rootTopic, fitSection};
}
