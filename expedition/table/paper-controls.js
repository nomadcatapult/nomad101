(() => {
  'use strict';
  const edges = {
    left:{dx:-1,dy:0,along:'y'}, right:{dx:1,dy:0,along:'y'},
    top:{dx:0,dy:-1,along:'x'}, down:{dx:0,dy:1,along:'x'},
  };
  const strings = {
    ru:['Передвинуть лист','Вытащить следующий лист','слева','справа','сверху','снизу'],
    en:['Move sheet','Pull out the next sheet','from the left','from the right','from the top','from the bottom'],
    id:['Pindahkan lembar','Tarik lembar berikutnya','dari kiri','dari kanan','dari atas','dari bawah'],
    es:['Mover hoja','Sacar la siguiente hoja','por la izquierda','por la derecha','por arriba','por abajo'],
  };
  const sides=Object.keys(edges);
  const gap=4;
  const gridStep=20;
  const fitGrid=(value,origin,grid)=>grid ? origin+Math.round((value-origin)/grid)*grid : value;
  const depth=1.7;
  const body=({x,y,width,height})=>({x:x+width/2,y:y+height/2,halfX:width/2,halfY:height/2,angle:0,depth});

  function nextTo(anchor,sheet,side,overshoot=0,grid) {
    const {dx,dy}=edges[side];
    const x=anchor.x+(anchor.width-sheet.width)/2+dx*((anchor.width+sheet.width)/2+gap+overshoot);
    const y=anchor.y+(anchor.height-sheet.height)/2+dy*((anchor.height+sheet.height)/2+gap+overshoot);
    return {...sheet,x:dy ? fitGrid(x,anchor.x,grid) : x,y:dx ? fitGrid(y,anchor.y,grid) : y};
  }

  function snap(rect,anchors,grid) {
    let best;
    for(const anchor of anchors) for(const side of sides) {
      const edge=edges[side];
      const pose=nextTo(anchor.rect,rect,side);
      const along=edge.along, span=along==='x'?'width':'height';
      const normal=along==='x'?'y':'x';
      const across=Math.abs(rect[normal]-pose[normal]);
      // Snap the opposing boundaries. Keep the user's position along the edge.
      const tangent=fitGrid(rect[along],anchor.rect[along],grid);
      const shared=Math.min(tangent+rect[span],anchor.rect[along]+anchor.rect[span])-Math.max(tangent,anchor.rect[along]);
      if(across>20 || shared<Math.min(64,.45*Math.min(rect[span],anchor.rect[span]))) continue;
      if(Math.abs((rect.elevation??0)-(anchor.rect.elevation??0))>10 || best && across>=best.distance) continue;
      best={pose:{...rect,[normal]:pose[normal],[along]:tangent},parent:anchor.id,side,distance:across};
    }
    return best;
  }

  function rail(leaf,locale,{pull,axis,enabled,covered,preview,choose,moduleGrid=false}) {
    const labels=strings[locale]??strings.ru;
    const controls=sides.map((side,index)=>{
      const tab=document.createElement('button');
      tab.type='button';
      tab.dataset.a08Edge=side;
      tab.dataset.boardInteractive='';
      tab.classList.toggle('a08-leather',moduleGrid);
      tab.setAttribute('aria-label',`${labels[1]} ${labels[index+2]}`);
      const paper=document.createElement('span');
      paper.setAttribute('aria-hidden','true');
      tab.append(paper);
      leaf.append(tab);
      const threshold=moduleGrid ? 27 : 9;
      let start;
      function reset(event) {
        if (event && event.pointerId!==start?.id) return;
        const active=Boolean(start);
        start=undefined;
        delete tab.dataset.pulling;
        tab.style.removeProperty('--tab-pull');
        tab.style.removeProperty('--leather-held-peek');
        if(active) {
          leaf.closest('#table-viewport')?.removeEventListener('pointerdown',cancelSecond,true);
          preview?.(side,false);
          choose?.end();
        }
      }
      function cancel() {
        const pointerId=start?.id;
        reset();
        if (pointerId!==undefined && tab.hasPointerCapture(pointerId)) tab.releasePointerCapture(pointerId);
      }
      function cancelSecond(event) {
        if (start && event.pointerId!==start.id) cancel();
      }
      function reach(event) {
        const dx=event.clientX-start.x,dy=event.clientY-start.y;
        const {x,y,tangent}=start.axis;
        if (choose && tangent) {
          const determinant=x*tangent.y-y*tangent.x;
          if (Math.abs(determinant)>.15) {
            return [(dx*tangent.y-dy*tangent.x)/determinant,(dy*x-dx*y)/determinant];
          }
          const sign=side==='right' || side==='top' ? 1 : -1;
          return [dx*x+dy*y,sign*(dy*x-dx*y)];
        }
        return [dx*start.axis.x+dy*start.axis.y,Math.abs(dx*start.axis.y-dy*start.axis.x)];
      }
      tab.addEventListener('pointerdown',event=>{
        if(event.button!==0 || start || !enabled(side) || covered?.(event)
          || (moduleGrid && event.pointerType==='touch' && !event.isPrimary)) return;
        if (event.pointerType !== 'touch') event.stopPropagation();
        event.preventDefault();
        start={id:event.pointerId,x:event.clientX,y:event.clientY,axis:axis(side)};
        if (choose) {
          leaf.closest('#table-viewport')?.addEventListener('pointerdown',cancelSecond,true);
          choose.begin(side,start,tab);
        }
        if (moduleGrid) {
          const peek=getComputedStyle(tab).getPropertyValue('--leather-peek');
          tab.style.setProperty('--leather-held-peek',peek || '0px');
          tab.dataset.pulling='';
          tab.focus({preventScroll:true});
        }
        tab.setPointerCapture(event.pointerId);
      });
      tab.addEventListener('pointermove',event=>{
        if(event.pointerId!==start?.id) return;
        const [forward,cross]=reach(event);
        const distance=moduleGrid ? Math.min(72,forward/Math.max(.25,start.axis.scale || 1)) : Math.min(9,forward*.45);
        tab.style.setProperty('--tab-pull',`${Math.max(0,distance)}px`);
        if (choose) choose.move(side,forward,cross,event);
        else preview?.(side,forward>=8 && forward>cross);
      });
      tab.addEventListener('pointerup',event=>{
        if(event.pointerId!==start?.id) return;
        const [forward,cross]=reach(event);
        const worldTravel=forward/Math.max(.25,start.axis.scale || 1);
        const proposal=choose && enabled(side) ? choose.finish(side,forward,cross,event) : undefined;
        reset();
        if (choose ? proposal : forward>=threshold && forward>cross && enabled(side)) {
          pull(proposal?.placement.side ?? side,false,{travel:forward,worldTravel,proposal});
        }
      });
      tab.addEventListener('pointercancel',reset);
      tab.addEventListener('lostpointercapture',reset);
      if (moduleGrid) tab.addEventListener('keydown',event=>{
        if (event.key!=='Escape' || !start) return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      });
      tab.addEventListener('click',event=>{
        if(event.detail===0 && !tab.hidden && enabled(side)) pull(side,true);
      });
      return {tab,cancel};
    });
    function showSides(visible) {
      const primary=['right','down','left','top'].find(side=>visible.includes(side));
      const available=new Set(moduleGrid ? [primary] : visible);
      for (const {tab,cancel} of controls) {
        const hidden=!available.has(tab.dataset.a08Edge);
        if (hidden && !tab.hidden) cancel();
        tab.hidden=hidden;
      }
    }
    function cancelPull() { for(const {cancel} of controls) cancel(); }
    return {
      showSides,
      cancelPull,
      hide(hidden){showSides(hidden ? [] : sides);},
      focus(side){
        const visible=controls.filter(({tab})=>!tab.hidden);
        (visible.find(({tab})=>tab.dataset.a08Edge===side) ?? visible[0])?.tab.focus({preventScroll:true});
      },
      dispose(){cancelPull();for(const {tab} of controls) tab.remove();},
    };
  }

  globalThis.NomadA08={edges,sides,strings,nextTo,snap,rail,body,depth,gridStep};
})();

// P15. Work in card-centre coordinates. Removing buried intervals from each
// inflated rectangle preserves re-entrant corners and disconnected components.
(() => {
  const eps = 1e-5;
  const clamp = (n,a,b) => Math.max(a,Math.min(n,b));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const mix = (a,b,t) => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  function extent(angle=0) {
    const a=angle*Math.PI/180, c=Math.abs(Math.cos(a)), s=Math.abs(Math.sin(a));
    return {x:95*c+152*s,y:152*c+95*s};
  }
  function inflate(r,half,gapX,gapY) {
    const x=half.x+gapX, y=half.y+gapY;
    return {x:r.x-x,y:r.y-y,X:r.x+r.width+x,Y:r.y+r.height+y};
  }
  function perimeter(sheets,obstacles,half) {
    const edges=[];
    const boxes=sheets.map(sheet=>{
      // Leave the card's side tabs outside the text. Reserve the visible
      // paper grip on its exposed side, including its pointer target.
      const b=inflate(sheet,half,39,10);
      const side=sheet.grip;
      if(side==='left') b.x-=48;
      if(side==='right') b.X+=48;
      if(side==='top') b.y-=48;
      if(side==='down') b.Y+=48;
      return b;
    });
    const all=[...boxes,...obstacles.map(r=>inflate(r,half,3,3))];
    for(const box of boxes) for(const [axis,n,sign] of [['x','y',-1],['x','y',1],['y','x',-1],['y','x',1]]) {
      const fixed=box[sign<0?n:n.toUpperCase()];
      const outside=fixed+sign*eps;
      let spans=[[box[axis],box[axis.toUpperCase()]]];
      for(const b of all) {
        if(b===box || outside<=b[n] || outside>=b[n.toUpperCase()]) continue;
        const lo=b[axis], hi=b[axis.toUpperCase()];
        spans=spans.flatMap(([a,z])=>[[a,Math.min(z,lo)],[Math.max(a,hi),z]].filter(([l,h])=>h-l>eps));
      }
      for(const [lo,hi] of spans) edges.push({axis,n,sign,fixed,lo,hi});
    }
    return edges;
  }
  const project=(e,p)=>({[e.axis]:clamp(p[e.axis],e.lo,e.hi),[e.n]:e.fixed});
  // Slab intersection, including a swept test for a single large pointer event.
  // Starting inside a pre-existing obstruction permits moving out, never deeper.
  function safe(a,b,blocks) {
    let limit=1;
    for(const box of blocks) {
      let enter=-Infinity,exit=Infinity;
      for(const axis of ['x','y']) {
        const lo=box[axis]+eps,hi=box[axis.toUpperCase()]-eps;
        const d=b[axis]-a[axis];
        if(Math.abs(d)<eps) {
          if(a[axis]<=lo || a[axis]>=hi) {exit=-Infinity;break;}
        } else {
          const l=(lo-a[axis])/d,h=(hi-a[axis])/d;
          enter=Math.max(enter,Math.min(l,h));
          exit=Math.min(exit,Math.max(l,h));
        }
      }
      if(exit<=Math.max(enter,0) || enter>=limit) continue;
      if(enter<0) {
        const depth=p=>Math.min(p.x-box.x,box.X-p.x,p.y-box.y,box.Y-p.y);
        if(depth(mix(a,b,.001))<=depth(a)+eps) continue;
      }
      limit=Math.max(0,enter);
    }
    return mix(a,b,limit);
  }
  function begin(card,sheets,obstacles) {
    const half=extent(card.angle);
    const edges=perimeter(sheets,obstacles,half);
    const blocks=[...sheets,...obstacles].map(r=>inflate(r,half,1,1));
    const start={x:card.x,y:card.y};
    let point=start, last=start, rest=start;
    const near=edges.map(edge=>({edge,p:project(edge,start)})).sort((a,b)=>dist(a.p,start)-dist(b.p,start));
    const first=near.find(({p})=>dist(safe(start,p,blocks),p)<eps);
    if(!first) return {move:()=>start,settle:()=>start};
    let {edge,p:anchor}=first;
    const offset={x:start.x-anchor.x,y:start.y-anchor.y};
    const lead=dist(start,anchor);
    let travel=0;
    function move(target) {
      let budget=dist(last,target);
      last=target;
      travel+=budget;
      // Old saves can have a non-standard initial gap. Ease into the rail
      // without snapping the card centre to the pointer on first movement.
      const blend=lead ? Math.max(0,1-travel/Math.max(50,lead*2)) : 0;
      const aim={x:target.x-offset.x*blend,y:target.y-offset.y*blend};
      for(let turn=0;turn<=edges.length && budget>eps;turn++) {
        let best,score=eps;
        for(const candidate of edges) {
          const q=project(candidate,anchor);
          if(dist(q,anchor)>eps) continue;
          const end=project(candidate,aim),length=dist(anchor,end);
          if(length<eps) continue;
          const gain=dist(anchor,aim)-dist(end,aim);
          if(gain>score){best={candidate,end,length};score=gain;}
        }
        if(!best) break;
        edge=best.candidate;
        const next=mix(anchor,best.end,Math.min(1,budget/best.length));
        const nextPoint={x:next.x+offset.x*blend,y:next.y+offset.y*blend};
        const reached=safe(point,nextPoint,blocks);
        if(dist(reached,nextPoint)>eps) {point=reached;break;}
        point=nextPoint;
        anchor=next;
        budget-=best.length;
      }
      const pull=Math.max(0,(aim[edge.n]-anchor[edge.n])*edge.sign);
      const normal=edge.sign*18*-Math.expm1(-pull/24);
      const wanted={x:anchor.x+offset.x*blend,y:anchor.y+offset.y*blend};
      wanted[edge.n]+=normal;
      point=safe(point,wanted,blocks);
      // A previously detached or moved leaf can strand a card far from the
      // next component. Never hide a long teleport in the release animation.
      const settleDistance=dist(point,anchor);
      rest=safe(point,settleDistance>28 ? mix(point,anchor,28/settleDistance) : anchor,blocks);
      return point;
    }
    return {move,settle:()=>rest};
  }
  window.NomadJournalPath={begin,extent,perimeter};
})();
