'use strict';

(() => {
  const epsilon = 1e-7;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const byPosition = (a,b) => a.x-b.x || a.y-b.y || a.r-b.r;
  const clearance=(x,y,w,h,r)=>Math.hypot(Math.max(0,Math.abs(x)-w),Math.max(0,Math.abs(y)-h))-r;
  function intersects(body,root) {
    const a=(body.angle??0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const x=root.x-body.x,y=root.y-body.y;
    return clearance(c*x+s*y,c*y-s*x,body.halfX,body.halfY,root.radius)<-epsilon;
  }

  // Calculate the landing only. While held, the item follows the pointer.
  // In the item's local axes each circular obstacle excludes a rounded
  // rectangle of possible centres. The closest exposed boundary is either
  // a projection onto a face or arc, or where two boundaries intersect.
  function resolve(body, roots, previous) {
    const {x,y,halfX:w,halfY:h,angle=0} = body;
    const free = {x,y,adjusted:false};
    if (!roots.length) return free;
    const c = Math.cos(angle*Math.PI/180), s = Math.sin(angle*Math.PI/180);
    const local = (dx,dy,r) => ({x:c*dx+s*dy,y:c*dy-s*dx,r});
    const obstacles = [];
    function gap(a,px,py) {
      return clearance(px-a.x,py-a.y,w,h,a.r);
    }
    let blocked = false;
    for (const root of roots) {
      if (!(root.radius>0)) continue;
      const a = local(root.x-x,root.y-y,root.radius);
      if (gap(a,0,0)<-epsilon) blocked = true;
      obstacles.push(a);
    }
    if (!blocked) return free;

    // Prefer staying on the same side near a tie, never sticking to a
    // previous position. The closest point on that side follows the drag.
    const last = previous?.adjusted && local(previous.x-x,previous.y-y);
    const band = last ? Math.min(4,Math.min(w,h)*.1) : 0;
    const alignment = last && .9*Math.hypot(last.x,last.y);
    let best = Infinity, point, retained = Infinity, nearby;
    function offer(px,py) {
      const d = Math.hypot(px,py);
      if (d>best+band+epsilon) return;
      for (const a of obstacles) if (gap(a,px,py)<-epsilon) return;
      if (d<best-epsilon) {
        best = d;
        point = {x:px,y:py};
      }
      if (last && d<retained && px*last.x+py*last.y>alignment*d) {
        retained = d;
        nearby = {x:px,y:py};
      }
    }

    obstacles.sort(byPosition);
    const corners = [];
    for (const a of obstacles) {
      if (gap(a,0,0)>best+band) continue;
      const dx = Math.max(0,Math.abs(a.x)-w), dy = Math.max(0,Math.abs(a.y)-h);
      if (dx && dy) {
        const k = 1-a.r/Math.hypot(dx,dy);
        offer(Math.sign(a.x)*dx*k,Math.sign(a.y)*dy*k);
      }
      for (const sign of [-1,1]) {
        offer(a.x+sign*(w+a.r),clamp(0,a.y-h,a.y+h));
        offer(clamp(0,a.x-w,a.x+w),a.y+sign*(h+a.r));
        for (const side of [-1,1]) corners.push({x:a.x+sign*w,y:a.y+side*h,r:a.r,owner:a});
      }
    }

    // Straight edges against other edges and corner circles. The inward
    // portions of full circles are rejected by the common gap test.
    const close = obstacles.filter(a=>gap(a,0,0)<=best+band+epsilon);
    for (const a of close) for (const sign of [-1,1]) {
      const X = a.x+sign*(w+a.r), Y = a.y+sign*(h+a.r);
      for (const b of close) {
        if (a===b || Math.abs(X-b.x)>w) continue;
        for (const side of [-1,1]) {
          const py = b.y+side*(h+b.r);
          if (Math.abs(py-a.y)<=h) offer(X,py);
        }
      }
      for (const b of corners) {
        if (a===b.owner) continue;
        const dx = X-b.x, dy = Y-b.y;
        if (Math.abs(dx)<=b.r) {
          const t = Math.sqrt(Math.max(0,b.r*b.r-dx*dx));
          if (Math.abs(b.y+t-a.y)<=h) offer(X,b.y+t);
          if (Math.abs(b.y-t-a.y)<=h) offer(X,b.y-t);
        }
        if (Math.abs(dy)<=b.r) {
          const t = Math.sqrt(Math.max(0,b.r*b.r-dy*dy));
          if (Math.abs(b.x+t-a.x)<=w) offer(b.x+t,Y);
          if (Math.abs(b.x-t-a.x)<=w) offer(b.x-t,Y);
        }
      }
    }
    for (let i=0;i<corners.length;i++) {
      const a = corners[i];
      if (Math.hypot(a.x,a.y)>best+band+a.r+epsilon) continue;
      for (let j=0;j<i;j++) {
        const b = corners[j];
        if (a.owner===b.owner) continue;
        const dx=b.x-a.x, dy=b.y-a.y, d=Math.hypot(dx,dy);
        if (!d || d>a.r+b.r || d<Math.abs(a.r-b.r)) continue;
        const u=(d*d+a.r*a.r-b.r*b.r)/(2*d);
        const v=Math.sqrt(Math.max(0,a.r*a.r-u*u));
        for (const sign of [-1,1]) offer(a.x+(dx*u-sign*dy*v)/d,a.y+(dy*u+sign*dx*v)/d);
      }
    }
    const p = nearby && retained<=best+band ? nearby : point;
    return {x:x+c*p.x-s*p.y,y:y+s*p.x+c*p.y,adjusted:true};
  }

  // Relative to a printed 190 x 304 card. Areal density and drag are
  // independent: heavier paper transfers more momentum but need not slide less.
  const referenceArea=190*304;
  const density=Object.freeze({card:1,sheet:.32,note:.18});
  const drag=Object.freeze({table:1,paper:1,card:1,wood:.91,leather:1.42,sheet:1.09,map:1.24,note:1.05});
  const materials=Object.freeze({
    mass(kind,width=190,height=304) {
      const area=width*height;
      const scale=Number.isFinite(area) && width>0 && height>0 ? area/referenceArea : 1;
      return (Object.hasOwn(density,kind) ? density[kind] : 1)*scale;
    },
    friction(kind) { return Object.hasOwn(drag,kind) ? drag[kind] : 1; },
  });
  Object.assign(globalThis.NomadContactCore ??= {}, {resolve,intersects,materials});
})();
