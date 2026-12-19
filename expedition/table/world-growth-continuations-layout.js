import {visibleGrip} from './visible-grip.js?v=62';
import { sameRect, overlaps } from './growth-split-placement.js?v=pull33';

const arrow = {left:'←', right:'→', down:'↓', top:'↑'};
const opposite = {left:'right', right:'left', down:'top'};

export function markerBounds(element) {
  const {left,top} = element.style;
  const x=Number.parseFloat(left), y=Number.parseFloat(top);
  return Number.isFinite(x) && Number.isFinite(y) ? {x:x-40,y:y-40,width:80,height:80} : undefined;
}

export function createGrowthLayout({
  root, rootElement, card, model, modules, a08, frameOverview, entries, forward, back, nextLabel, previousLabel,
  panelsFor, worldBounds, currentAnchor, anchorFor, activeRows, hasNext, outline, readOccupied, readPlan, state,
}) {
  let previous;
  function parkGrip(run,at) {
    previous={run,at,owner:previous?.owner,offset:at-run.row.rect[run.a]};
    positionMarker(true);
  }
  function positionMarker(cameraOnly=false) {
    const next = panelsFor(state.cursor + 1)[0];
    const current = state.cursor && panelsFor(state.cursor).at(-1);
    const hidden = state.hidden;
    forward.element.hidden = Boolean(model) || hidden || !next;
    back.element.hidden = hidden || !current;
    if(modules){
      back.element.hidden=true;
      if(state.stowingModules || state.rootRail?.pulling || [...entries.values()].some(e=>e.rail?.pulling)) return;
      const rows=activeRows();
      const show=!hidden && hasNext();
      const nearby=readOccupied?.() || [];
      const runs=show?outline(rows,nearby):[];
      const owner=rows.slice().reverse().sort((a,b)=>
        Number(entries.get(b.id)?.manual===true)-Number(entries.get(a.id)?.manual===true)
        || (Math.abs(b.rect.elevation-a.rect.elevation)>1 ? b.rect.elevation-a.rect.elevation : 0)).find(row=>runs.some(r=>r.row===row));
      const preferred=runs.filter(r=>r.row===owner).sort((a,b)=>
        ['right','down','left','top'].indexOf(a.side)-['right','down','left','top'].indexOf(b.side)
        || (b.hi-b.lo)-(a.hi-a.lo))[0];
      const grip=preferred && visibleGrip(runs,preferred,a08?.toScreen,a08?.gripFrame?.(),a08?.gripObstacles?.(),previous);
      // Keep the attachment through temporarily invisible frames.
      if(grip)previous=grip;
      const run=grip?.run;
      function handle(id,rail,element) {
        const active=run && id===run.row.id;
        rail?.showSides(active?[run.side]:[]);
        if(!active)return;
        const tab=element.querySelector(':scope > [data-a08-edge]:not([hidden])');
        tab.style.left=((run.a==='x'?grip.at:run.fixed)-run.row.rect.x)+'px';
        tab.style.top=((run.a==='y'?grip.at:run.fixed)-run.row.rect.y)+'px';
      }
      handle('root',state.rootRail,rootElement);
      for(const entry of entries.values()) {
        const settled=!hidden && !entry.dynamic && entry.progress>=.999;
        handle(entry.panel.id,entry.rail,entry.element);
        if(cameraOnly)continue;
        entry.fold.element.hidden=!settled;
        if(settled){placeModuleFold(entry,rows,nearby);entry.cornerControl?.settle();}
      }
      return;
    } else if(model){
      const selected=current?.id;
      state.rootRail?.hide(hidden || !next || Boolean(selected));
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
      const otherSections = readPlan().panels.filter(panel => panel !== current && panel.stage <= state.cursor).map(worldBounds);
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
    const z=model && state.cursor ? worldBounds(panelsFor(state.cursor).at(-1)).elevation : root.elevation;
    element.style.setProperty('--growth-elevation', `${z}px`);
    stamp.textContent = glyph;
    element.setAttribute('aria-label', label);
  }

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

  return { parkGrip, positionMarker, outerSide, frameForStage };
}
