import { makeMeasure } from './paper-measure.js?v=140b';
import { moduleChoices } from './module-paper-content.js?v=91';
import { moduleSeam, outsideRuns } from './module-paper-grid.js?v=compact-release1';

// The same rule runs for preview, pointer release and saved sheet recovery.
export const hardObstacle=box=>!box.paperSupport;
export const sameRect=(a,b)=>['x','y','width','height'].every(key=>Math.abs(a[key]-b[key])<.02);
export const overlaps=(a,b)=>a.x+.02<b.x+b.width && b.x+.02<a.x+a.width && a.y+.02<b.y+b.height && b.y+.02<a.y+a.height;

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
  function rootTopic(range,stage,gap){
    const anchor={id:'root',rect:root};
    const probe=makeMeasure(layer,locale,model,stockUnit,layoutById);
    let variants;
    try{
      variants=moduleChoices({anchor,side:'down',rows:[anchor],sections,locale,stage,
        available:available(),bundle:[range],unit:stockUnit,measure:probe.measureModule});
    }finally{probe.remove();}
    const page=variants.find(v=>v.page.width>=10*stockUnit-4 && v.page.width<=13*stockUnit)?.page
      ??variants[0]?.page;
    if(!page)return;
    const obstacles=[card,...activeRows().map(row=>row.rect),...(readOccupied?.()||[]).filter(hardObstacle)].filter(Boolean);
    const start={...natural(page),x:root.x+(root.width-page.width)/2,y:root.y+root.height+gap};
    const near=[start.x,...obstacles.flatMap(o=>[o.x-page.width-16,o.x+o.width+16])]
      .sort((a,b)=>Math.abs(a-start.x)-Math.abs(b-start.x));
    const ys=[start.y,...obstacles.map(o=>o.y+o.height+16).filter(y=>y>start.y)].sort((a,b)=>a-b);
    for(const y of new Set(ys))for(const x of new Set(near)){
      if(Math.abs(x-start.x)>1850 || y-start.y>3000)continue;
      const sheet={...start,x,y};
      if(obstacles.some(o=>overlaps(o,sheet)))continue;
      const support=a08.place(sheet,'growth/'+articleId+'/'+page.id,root);
      if(!support.blocked)return {page,placement:{...support,docked:false,parent:'root',side:'down',
        sourceParent:'root',reserves:[],reserveOrigin:{parent:root,sheet}}};
    }
  }

  return {restoreLanding, proposeModule, slideProposal, rootTopic};
}
