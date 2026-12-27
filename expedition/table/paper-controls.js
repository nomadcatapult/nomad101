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
  const body=({x,y,width,height,rotation=0})=>({x:x+width/2,y:y+height/2,halfX:width/2,halfY:height/2,angle:rotation*180/Math.PI,depth});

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

  function rail(leaf,locale,{pull,axis,enabled,covered,preview,choose,moduleGrid=false,topics}) {
    const labels=strings[locale]??strings.ru;
    const controls=sides.map((side,index)=>{
      const tab=document.createElement('button');
      tab.type='button';
      tab.dataset.a08Edge=side;
      tab.dataset.boardInteractive='';
      tab.classList.toggle('a08-leather',moduleGrid);
      const action=topics ? ({ru:'Выбрать тему листа',en:'Choose a sheet topic',
        id:'Pilih topik lembar',es:'Elegir un tema de la hoja'}[locale] ?? 'Choose a topic') : labels[1];
      tab.setAttribute('aria-label',`${action} ${labels[index+2]}`);

      const paper=document.createElement('span');
      paper.setAttribute('aria-hidden','true');
      // Only the exposed tongue has a spine. The five faces share the same hide
      // and follow the paper elevation without a running physics simulation.
      if(moduleGrid){
        for(let i=0;i<5;i++){
          const face=document.createElement('i');
          face.style.setProperty('--fold-index',i);
          paper.append(face);
        }
      }
      tab.append(paper);
      leaf.append(tab);
      if(topics) {
        tab.setAttribute('aria-expanded','false');
        tab.addEventListener('click',event=>{
          if(tab.hidden || !enabled(side))return;
          event.stopPropagation();
          topics(tab);
        });
        return {tab,cancel(){}};
      }
      const threshold=moduleGrid ? 27 : 9;
      let start;
      let ignoreClick=false;
      function reset(event) {
        if (event && event.pointerId!==start?.id) return;
        const active=Boolean(start);
        start=undefined;
        delete tab.dataset.pulling;
        tab.style.removeProperty('--tab-pull');
        tab.style.removeProperty('--leather-held-peek');
        if(active) {
          auxiliary?.abort();
          auxiliary=undefined;
          preview?.(side,false);
          choose?.end();
        }
      }
      function cancel() {
        const pointerId=start?.id;
        reset();
        if (pointerId!==undefined && tab.hasPointerCapture(pointerId)) tab.releasePointerCapture(pointerId);
      }
      let auxiliary;
      function watchFormat(){
        auxiliary=new AbortController();
        const opts={capture:true,signal:auxiliary.signal,passive:false};
        const consume=e=>{e.preventDefault();e.stopImmediatePropagation();};
        let middle,refresh;
        window.addEventListener('wheel',()=>{
          if(refresh || !choose.visible())return;
          refresh=requestAnimationFrame(()=>{refresh=0;if(start)choose.reframe?.();});
        },{capture:true,passive:true,signal:auxiliary.signal});
        auxiliary.signal.addEventListener('abort',()=>cancelAnimationFrame(refresh),{once:true});
        let tap;
        window.addEventListener('pointerdown',e=>{
          if(!start || e.pointerId===start.id || e.pointerType!=='touch')return;
          if(!choose.visible()){cancel();return;}
          consume(e);
          tap={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
        },opts);
        for(const kind of ['pointermove','pointerup','pointercancel']){
          window.addEventListener(kind,e=>{
            if(e.pointerId!==tap?.id)return;
            consume(e);
            if(Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>12)tap.moved=true;
            if(kind==='pointerup' && !tap.moved && e.timeStamp-tap.time<450)choose.rotate();
            if(kind!=='pointermove')tap=undefined;
          },opts);
        }
        // Chorded buttons may arrive as pointermove, mousedown or contextmenu.
        let right=false;
        const turn=e=>{
          if(!right)right=choose.rotate();
          consume(e);
        };
        window.addEventListener('pointermove',e=>{
          if(e.pointerType==='mouse' && e.pointerId===start?.id && (e.buttons&4 || middle)){
            if(e.buttons&4){
              if(middle)choose.pan?.({clientX:e.clientX,clientY:e.clientY},e.clientX-middle.x,e.clientY-middle.y);
              middle={x:e.clientX,y:e.clientY};
            }else{middle=undefined;choose.resume?.();}
            consume(e);
            return;
          }
          if(e.pointerType!=='mouse' || e.button!==2)return;
          if(e.buttons&2)turn(e);
          else right=false;
        },opts);
        window.addEventListener('mousedown',e=>{if(e.button===2)turn(e);else if(e.button===0)e.preventDefault();},opts);
        window.addEventListener('mouseup',e=>{if(e.button===2)right=false;},opts);
        window.addEventListener('contextmenu',consume,opts);
        // Moving focus from the heading to the tab also fires blur on the
        // heading. Only a blur of the window itself cancels the gesture.
        window.addEventListener('blur',cancel,{signal:auxiliary.signal});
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
        if(event.button===0)ignoreClick=false;
        if(event.button!==0 || start || !enabled(side) || covered?.(event)
          || (moduleGrid && event.pointerType==='touch' && !event.isPrimary)) return;
        if (event.pointerType !== 'touch') event.stopPropagation();
        // Cancelling mouse pointerdown suppresses the secondary mousedown
        // while the primary button is held. Touch still needs native suppression.
        if(!choose || event.pointerType!=='mouse')event.preventDefault();
        start={touch:event.pointerType==='touch',id:event.pointerId,x:event.clientX,y:event.clientY,axis:axis(side)};
        if (choose) {
          watchFormat();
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
        if(Math.hypot(event.clientX-start.x,event.clientY-start.y)>(start.touch?9:5))start.moved=true;
        const [forward,cross]=reach(event);
        const distance=moduleGrid ? Math.min(72,forward/Math.max(.25,start.axis.scale || 1)) : Math.min(9,forward*.45);
        tab.style.setProperty('--tab-pull',`${Math.max(0,distance)}px`);
        if (choose) choose.move(side,forward,cross,event);
        else preview?.(side,forward>=8 && forward>cross);
      });
      tab.addEventListener('pointerup',event=>{
        if(event.pointerId!==start?.id) return;
        if(topics && !start.moved &&
          Math.hypot(event.clientX-start.x,event.clientY-start.y)<=(start.touch?9:5)){
          const touch=start.touch;
          reset();
          // WebKit can suppress click after the captured touch begins.
          // A following compatibility click must not toggle the tray twice.
          if(touch){ignoreClick=true;topics(tab);}
          return;
        }
        ignoreClick=true;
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
        if(tab.hidden)return;
        if(topics){
          if(!event.detail || !ignoreClick)topics(tab);
        }else if(event.detail===0 && enabled(side))pull(side,true);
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
      get pulling(){return controls.some(({tab})=>tab.dataset.pulling!==undefined);},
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
      return {...b,sheet};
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
      for(const [lo,hi] of spans) edges.push({axis,n,sign,fixed,lo,hi,sheet:box.sheet});
    }
    return edges;
  }
  const project=(e,p)=>({[e.axis]:clamp(p[e.axis],e.lo,e.hi),[e.n]:e.fixed});
  function begin(card,sheets,obstacles) {
    const half=extent(card.angle);
    const edges=perimeter(sheets,[],half);
    const free=perimeter(sheets,obstacles,half);
    const blocked=obstacles.map(r=>inflate(r,half,3,3));
    const start={x:card.x,y:card.y};
    let rest;
    function move(target) {
      let score=Infinity;
      rest=undefined;
      for(const e of edges) {
        const p=project(e,target), distance=dist(target,p);
        if(distance<score) {score=distance;rest=p;}
      }
      // Never jump across an occupied interval on release.
      if(rest && blocked.some(b=>rest.x>b.x+eps && rest.x<b.X-eps &&
        rest.y>b.y+eps && rest.y<b.Y-eps)) rest=undefined;
      return target;
    }
    return {move,free,preview:()=>rest,settle:()=>rest??start};
  }

  function guide(viewport,camera,card,path) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('aria-hidden','true');
    svg.classList.add('journal-dock-guide');
    const stroke=className=>{
      const el=document.createElementNS(ns,'path');
      el.setAttribute('class',className);
      svg.append(el);
      return el;
    };
    const rim=stroke('rim'),line=stroke('line'),ghost=stroke('ghost');
    viewport.append(svg);
    const screen=(point,z)=>{
      const {x,y}=camera.toScreen(point,z);
      return x+' '+y;
    };
    const a=card.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    function outline(){
      let d='';
      for(const e of path.free) {
        const r=e.sheet;
        const lo=Math.max(e.lo,r[e.axis]),hi=Math.min(e.hi,r[e.axis]+r[e.axis==='x'?'width':'height']);
        if(hi<=lo) continue;
        const edge=r[e.n]+(e.sign>0?r[e.n==='x'?'width':'height']:0)+e.sign*2;
        const at=t=>screen({[e.n]:edge,[e.axis]:t},r.elevation);
        d+='M'+at(lo)+'L'+at(hi);
      }
      rim.setAttribute('d',d);
      line.setAttribute('d',d);
    }
    let pose,width,height;
    function paint(){
      if(pose!==camera.pose || width!==innerWidth || height!==innerHeight) {
        pose=camera.pose;
        width=innerWidth;
        height=innerHeight;
        outline();
      }
      const p=path.preview();
      const box=p ? [[-95,-152],[95,-152],[95,152],[-95,152]].map(([x,y])=>
        screen({x:p.x+c*x-s*y,y:p.y+s*x+c*y},0)) : [];
      ghost.setAttribute('d',p?'M'+box.join('L')+'Z':'');
      svg.toggleAttribute('data-blocked',!p);
    }
    return {paint,remove:()=>svg.remove()};
  }
  window.NomadJournalPath={begin,extent,perimeter,guide};
})();

// One owner per corner. Leave the normal paper touch path available for pinch.
window.NomadPaperCorner = function(button, sheet, repaint, fold) {
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const rest=.1+.87*Math.random();
  const threshold=38;
  let drag,frame,timer,pending,settled=false,closing=false;
  delete button.dataset.growthStep;
  button.style.touchAction='none';
  function draw(value){
    const next=String(Math.round(value*100)/100);
    if(sheet.dataset.crease===next)return;
    sheet.dataset.crease=next;
    sheet.style.setProperty('--turn-size',(8*Math.min(1,10*next)+22*next)+'px');
    sheet.style.setProperty('--turn-shadow',String(.06+.34*Number(next)));
    if(sheet.isConnected && sheet.classList.contains('has-webgl-paper'))repaint?.();
  }
  function stop(){
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
  function ease(to,duration,done){
    stop();
    if(motion.matches){draw(to);done?.();return;}
    const start=performance.now(),from=Number(sheet.dataset.crease);
    function tick(now){
      if(!sheet.isConnected)return;
      const t=Math.min(1,Math.max(0,(now-start)/duration));
      draw(from+(to-from)*t*t*(3-2*t));
      if(t<1)frame=requestAnimationFrame(tick);
      else done?.();
    }
    frame=requestAnimationFrame(tick);
  }
  // Keep the old hit area until the tip lies flat. Coalesce layout updates.
  function relocate(target,apply){
    if(drag || closing)return;
    if(sheet.dataset.turn===target){
      if(pending){pending=null;ease(rest,125);}
      return;
    }
    if(!settled || !sheet.dataset.turn || motion.matches){apply();return;}
    if(pending){pending=apply;return;}
    pending=apply;
    ease(0,115,()=>{
      const move=pending;
      pending=null;
      move();
      repaint?.();
      ease(rest,180);
    });
  }
  function settle(){
    if(settled || !sheet.isConnected)return;
    settled=true;
    if(!drag && !closing)ease(rest,230);
  }
  function cancel(){
    if(!drag)return;
    const {id}=drag;
    drag=undefined;
    document.removeEventListener('pointerdown',second,true);
    window.removeEventListener('blur',cancel);
    if(button.hasPointerCapture(id))button.releasePointerCapture(id);
    ease(rest,155);
  }
  function second(e){if(e.pointerId!==drag?.id)cancel();}
  function commit(keyboard){
    if(closing || !sheet.isConnected || button.hidden)return;
    cancel();
    stop();
    closing=true;
    if(fold(keyboard)===false){closing=false;ease(rest,155);}
  }
  function distance(e){
    return (e.clientX-drag.x)*drag.dx+(e.clientY-drag.y)*drag.dy;
  }
  button.addEventListener('pointerdown',e=>{
    if(e.button!==0 || !e.isPrimary || e.altKey || drag || closing)return;
    pending=null;
    const rect=sheet.getBoundingClientRect(),corner=button.getBoundingClientRect();
    const dx=rect.left+rect.width/2-corner.left-corner.width/2;
    const dy=rect.top+rect.height/2-corner.top-corner.height/2;
    const length=Math.max(1,Math.hypot(dx,dy));
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:dx/length,dy:dy/length};
    button.setPointerCapture(e.pointerId);
    document.addEventListener('pointerdown',second,true);
    window.addEventListener('blur',cancel);
    if(!motion.matches)draw(rest+.16);
    ease(rest+.38,115);
  });
  button.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const delta=distance(e);
    if(!drag.moved && Math.abs(delta)<3)return;
    drag.moved=true;
    drag.target=rest+.38+.84*Math.min(1.2,Math.max(-.38,delta/threshold));
    if(!drag.pending){
      stop();
      drag.pending=true;
      frame=requestAnimationFrame(()=>{
        if(!drag)return;
        drag.pending=false;
        draw(drag.target);
      });
    }
  });
  button.addEventListener('pointerup',e=>{
    if(e.pointerId!==drag?.id)return;
    const inward=distance(e),tap=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7;
    if(inward>=threshold){commit(false);return;}
    cancel();
    if(tap){
      stop();
      draw(rest+.42);
      timer=setTimeout(()=>ease(rest,175),135);
    }
  });
  for(const name of ['pointercancel','lostpointercapture'])button.addEventListener(name,e=>{
    if(e.pointerId===drag?.id)cancel();
  });
  button.addEventListener('keydown',e=>{
    if(e.key==='Escape')cancel();
    if(e.repeat && ['Enter',' '].includes(e.key))e.preventDefault();
  });
  button.addEventListener('click',e=>{
    if(e.detail===0 && !e.pointerType)commit(true);
  });
  return {settle,cancel,relocate};
};
