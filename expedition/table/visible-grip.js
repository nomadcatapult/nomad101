// Clip a projected edge to a rectangle. Negative padding expands an obstruction.
function clip(p, dx, dy, box, pad) {
  let lo=0, hi=1;
  for(const [start,delta,min,max] of [
    [p.x,dx,box.left+pad,box.right-pad],
    [p.y,dy,box.top+pad,box.bottom-pad],
  ]) {
    if(min>max)return;
    if(!delta) {
      if(start<min || start>max)return;
      continue;
    }
    const a=(min-start)/delta, b=(max-start)/delta;
    lo=Math.max(lo,Math.min(a,b));
    hi=Math.min(hi,Math.max(a,b));
    if(lo>hi)return;
  }
  return [lo,hi];
}

const screen=(project,run,at)=>project({[run.a]:at,[run.n]:run.fixed},run.row.rect.elevation);

// Use only outsideRuns, preserving their seam and collision exclusions.
// Attach in sheet coordinates. Use a smaller margin for retention than for
// acquiring a new position so tiny camera changes cannot flip the handle.
function attached(run,at,owner) {
  return {run,at,owner,offset:at-run.row.rect[run.a]};
}
export function visibleGrip(runs, preferred, project, viewport, obstacles=[], previous) {
  if(!preferred)return;
  const middle=(preferred.lo+preferred.hi)/2;
  const owner=preferred.row.id;
  const blocked=obstacles.filter(b=>b.right>b.left && b.bottom>b.top);
  if(previous?.owner===owner) {
    for(const run of runs) {
      if(run.row.id!==previous.run.row.id || run.side!==previous.run.side)continue;
      const at=previous.offset===undefined ? previous.at : run.row.rect[run.a]+previous.offset;
      if(at<run.lo+24 || at>run.hi-24)continue;
      if(!project || !viewport)return attached(run,at,owner);
      const point=screen(project,run,at);
      if(clip(point,0,0,viewport,12) && !blocked.some(b=>clip(point,0,0,b,-12)))
        return attached(run,at,owner);
    }
  }
  if(!project || !viewport)return attached(preferred,middle,owner);
  const target={x:viewport.cx??(viewport.left+viewport.right)/2,y:viewport.cy??(viewport.top+viewport.bottom)/2};
  let best, distance=Infinity;
  for(const run of runs) {
    // Keep the exposed leather clear of the folding corner even at low zoom.
    const start=screen(project,run,run.lo),end=screen(project,run,run.hi);
    const span=run.hi-run.lo;
    const inset=Math.max(24,Math.min(span*.28,24*span/Math.max(1,Math.hypot(end.x-start.x,end.y-start.y))));
    const lo=run.lo+inset, hi=run.hi-inset;
    if(hi<lo)continue;
    const p=screen(project,run,lo), q=screen(project,run,hi);
    const dx=q.x-p.x, dy=q.y-p.y, length2=dx*dx+dy*dy;
    if(!Number.isFinite(length2))continue;
    const range=clip(p,dx,dy,viewport,22);
    if(!range)continue;
    let parts=[range];
    for(const obstacle of blocked) {
      const cut=clip(p,dx,dy,obstacle,-22);
      if(cut)parts=parts.flatMap(([a,b])=>[
        ...(a<cut[0]?[[a,Math.min(b,cut[0])]]:[]),
        ...(b>cut[1]?[[Math.max(a,cut[1]),b]]:[]),
      ]);
    }
    const along=point=>((point.x-p.x)*dx+(point.y-p.y)*dy)/length2;
    // The perspective image of the midpoint determines the fractional linear
    // map along the entire edge. Reject segments crossing the camera plane.
    const mid=length2 ? along(screen(project,run,(lo+hi)/2)) : .5;
    if(!(mid>0 && mid<1))continue;
    for(const [a,b] of parts) {
      const t=length2 ? Math.max(a,Math.min(b,along(target))) : 0;
      // Prefer room for the first 96 screen pixels of the outward pull.
      const point={x:p.x+t*dx,y:p.y+t*dy};
      const travel=run.sign*96;
      const vx=run.n==='x'?travel:0,vy=run.n==='y'?travel:0;
      let free=clip(point,vx,vy,viewport,12)?.[1]??0;
      for(const box of blocked)free=Math.min(free,clip(point,vx,vy,box,-12)?.[0]??1);
      const d=Math.hypot(point.x-target.x,point.y-target.y)+96*(1-free)
        -(run.row.id===owner?10:0)-(run.side==='down' && p.y+t*dy<=target.y+10 ? 30 : run.side==='down'?6:0);
      if(d>=distance)continue;
      const fraction=t*(1-mid)/(mid*(1-t)+t*(1-mid));
      best=attached(run,lo+(hi-lo)*fraction,owner);
      distance=d;
    }
  }
  return best;
}
