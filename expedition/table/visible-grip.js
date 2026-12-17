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
// Follow the last attachment while panning, reset when a new sheet takes over.
export function visibleGrip(runs, preferred, project, viewport, obstacles=[], previous) {
  if(!preferred)return;
  const middle=(preferred.lo+preferred.hi)/2;
  if(!project || !viewport)return {run:preferred,at:middle};
  const owner=preferred.row.id;
  const prior=previous?.owner===owner && runs.find(r=>r.row.id===previous.run.row.id &&
    r.side===previous.run.side && previous.at>=r.lo && previous.at<=r.hi);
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
    for(const obstacle of obstacles) {
      if(obstacle.right<=obstacle.left || obstacle.bottom<=obstacle.top)continue;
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
      // A small bias avoids flipping at corners when the camera drifts.
      const d=Math.hypot(p.x+t*dx-target.x,p.y+t*dy-target.y)
        -(run===prior?18:0)-(run.row.id===owner?10:0)-(run.side==='down' && p.y+t*dy<=target.y+10 ? 30 : run.side==='down'?6:0);
      if(d>=distance)continue;
      const fraction=t*(1-mid)/(mid*(1-t)+t*(1-mid));
      best={run,at:lo+(hi-lo)*fraction,owner};
      distance=d;
    }
  }
  return best;
}
