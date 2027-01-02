(() => {
  'use strict';
  const a08=globalThis.NomadA08;
  const activeFlight={stop:null};
  const sheetHoldMs=300;
  // Only a confirmed tap or carry may expose the sheet controls.
  a08.touchSheet=e=>e.pointerType==='touch' && e.target.closest?.('.table-paper--article, .world-growth-page') &&
    !e.target.closest('a,input,select,textarea,[contenteditable],.a08-leather,[data-growth-step],.topic-strip');
  const sheetPanRequests=new WeakSet();
  a08.sheetPanRequested=event=>sheetPanRequests.has(event);
  const arrow={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};
  const travel=(distance,radius,soft)=>{
    const band=Math.min(radius,soft);
    if(!band)return Math.min(distance,radius);
    const free=radius-band;
    return distance<=free ? distance : free+band*Math.tanh((distance-free)/band);
  };
  a08.limitRadius=(point,center,radius,soft=0)=>{
    const dx=point.x-center.x,dy=point.y-center.y,d=Math.hypot(dx,dy);
    const t=d ? travel(d,radius,soft)/d : 0;
    return {x:center.x+dx*t,y:center.y+dy*t};
  };
  a08.sheetThreshold=event=>event.pointerType==='touch'?11:7;
  // Intersect the drag ray with every live tether. An old outlying
  // position may move inward but is never snapped home or pushed farther.
  function limiter(before,links) {
    if(!links?.length)return p=>p;
    const circles=links.map(({x,y,radius})=>{
      const a=before.x+before.width/2-x,b=before.y+before.height/2-y;
      return {a,b,spare:Math.max(0,radius*radius-a*a-b*b)};
    });
    return (p,soft=0)=>{
      const dx=p.x-before.x,dy=p.y-before.y,d=Math.hypot(dx,dy);
      if(!d)return p;
      let cap=Infinity;
      for(const {a,b,spare} of circles){
        const dot=(a*dx+b*dy)/d;
        cap=Math.min(cap,Math.sqrt(dot*dot+spare)-dot);
      }
      const t=travel(d,cap,soft)/d;
      return t>=1-1e-10?p:{...p,x:before.x+t*dx,y:before.y+t*dy};
    };
  }
  a08.sheetLimiter=limiter;
  // Distance between the nearest edges, including the corner-to-corner
  // case. Build connected components once per grab, without the moving leaf.
  const gap=(a,b)=>Math.hypot(Math.max(0,a.x-b.x-b.width,b.x-a.x-a.width),
    Math.max(0,a.y-b.y-b.height,b.y-a.y-a.height));
  function familyLimiter(before,others,reach=600) {
    const remaining=new Set(others),groups=[];
    while(remaining.size) {
      const members=new Set([remaining.values().next().value]);
      for(const a of members) {
        remaining.delete(a);
        for(const b of remaining)if(gap(a,b)<=reach+.01)members.add(b);
      }
      const distance=p=>Math.min(...Array.from(members,b=>gap(p,b)));
      groups.push({distance,start:distance(before)});
    }
    // Don't bind old isolated sheets to an unrelated distant cluster.
    const active=groups.filter(g=>g.start<=reach+.01);
    if(!active.length && groups.length)active.push(groups.sort((a,b)=>a.start-b.start)[0]);
    return (p,soft=0)=>{
      if(!active.length)return p;
      const margin=q=>Math.min(...active.map(g=>Math.max(reach,g.start)-g.distance(q)));
      const free=margin(p);
      if(free>=soft-.00001)return p;
      // Work on the input ray. The drag origin is always admissible, even
      // for restored sheets beyond the new reach. Never jump to another edge.
      const dx=p.x-before.x,dy=p.y-before.y,d=Math.hypot(dx,dy);
      if(!d)return p;
      const at=t=>({...p,x:before.x+dx*t,y:before.y+dy*t});
      const band=Math.min(soft,Math.max(0,margin(before)));
      let lo=0,hi=1;
      for(let i=0;i<20;i++){
        const t=(lo+hi)/2;
        if(margin(at(t))>=band)lo=t;else hi=t;
      }
      if(!band)return at(lo);
      const t=lo+band*Math.tanh((1-lo)*d/band)/d;
      return at(Math.min(1,t));
    };
  }
  a08.familyLimiter=familyLimiter;

  // Transient draw pose only. The anchor, support and saved rectangle stay
  // horizontal. Damp near alignment, and never oscillate under a still hand.
  a08.carryTilt=(r,grasp,point,aligned,reduced)=>{
    if(aligned||reduced)return {slopeX:0,slopeY:0,rise:0};
    const dx=point.x-grasp.x,dy=point.y-grasp.y;
    const gain=Math.min(1,Math.hypot(dx,dy)/52);
    const sx=(grasp.x-r.x-r.width/2)/r.width+Math.tanh(dx/120)*.21;
    const sy=(grasp.y-r.y-r.height/2)/r.height+Math.tanh(dy/120)*.21;
    const scale=gain*6/Math.max(.55,Math.abs(sx)+Math.abs(sy));
    const slopeX=sx*scale/r.width,slopeY=sy*scale/r.height;
    return {slopeX,slopeY,rise:gain*3.6-(slopeX*r.width+slopeY*r.height)/2};
  };
  // Only a short, automatically completed pull may need a camera correction.
  // A fully detached sheet stays at the chosen world coordinates.
  a08.dockClearance=(box,dock,handle,top)=>{
    const intersects=r=>r && r.width>0 && r.height>0 && box.right>r.left && box.left<r.right &&
      box.bottom>r.top && box.top<r.bottom;
    if(!intersects(dock)&&!intersects(handle))return 0;
    const limit=Math.min(dock.top,handle?.height?handle.top:Infinity)-10;
    return Math.min(0,Math.max(top-box.top,limit-box.bottom));
  };
  function attach({element,layer,id,locale,read,update,anchors,world,onGrip,dock,grid,findJoin,onFree,
    snapGuides,panelId,canAlign,onMoveStart,motion,repaint,canGrab,links}) {
    const constrain=rect=>links?familyLimiter(rect,links()):p=>p;
    const grip=document.createElement('button');
    const glyph=document.createElement('span');
    glyph.setAttribute('aria-hidden','true');
    glyph.textContent='✥';
    grip.append(glyph);
    grip.type='button';
    grip.className='a08-move';
    grip.dataset.boardInteractive='';
    grip.setAttribute('aria-label',(a08.strings[locale]??a08.strings.ru)[0]);
    element.append(grip);
    // Register with the desk's native paper path. A second touch can then
    // transfer capture to the camera and cancel our drag without a throw.
    element.dataset.boardInteractive='';
    const preview=document.createElement('div');
    preview.className='a08-snap-preview';
    preview.setAttribute('aria-hidden','true');
    preview.hidden=true;
    layer.insertBefore(preview,element);

    let drag, frame, flight, pending;
    const reduced=motion??globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    let magnet=dock;
    const pushed=new Set();
    const physical=a08.body;
    let fallFrame, displayElevation;
    function stopFall() {
      if(fallFrame!==undefined) cancelAnimationFrame(fallFrame);
      fallFrame=displayElevation=undefined;
    }
    function place(rect,dynamic=false) {
      stopFall();
      update(dynamic ? {...rect,slopeX:0,slopeY:0} : rect,dynamic);
    }
    // Commit the support immediately. Only the painted face follows gravity.
    function resettle(rect,next) {
      const from=displayElevation ?? rect.elevation;
      stopFall();
      const distance=from-next.elevation;
      if(repaint && !motion?.matches && !magnet && distance>.1) {
        // All riders released in one frame use the same time origin.
        const start=document.timeline?.currentTime ?? performance.now(), duration=Math.min(155,55*Math.sqrt(distance));
        displayElevation=from;
        function fall(time) {
          const t=Math.max(0,(time-start)/duration);
          if(motion?.matches || t>=1) fallFrame=displayElevation=undefined;
          else {
            displayElevation=from-distance*t*t;
            fallFrame=requestAnimationFrame(fall);
          }
          repaint();
        }
        fallFrame=requestAnimationFrame(fall);
      }
      update(next,false);
    }
    function settle(rect) {
      place({...rect,...world.rest(physical(rect),id,true)});
      world.save();
    }
    function stopFlight(land=true) {
      if(!flight) return;
      cancelAnimationFrame(frame);
      flight=undefined;
      if(activeFlight.stop===stopFlight) activeFlight.stop=null;
      const movedNeighbors=pushed.size>0;
      for (const finalize of pushed) finalize();
      pushed.clear();
      if(land) settle(read());
      else if(movedNeighbors) world.save();
      world.motion(false);
    }
    function throwLeaf(rect,velocity) {
      const bound=constrain(rect);
      activeFlight.stop?.();
      let previous=performance.now(), solids=world.solids(id,previous);
      const shot=window.NomadTableContact.create({...physical(rect),bottom:rect.elevation-a08.depth,
        mass:window.NomadContactCore.materials.mass('sheet',rect.width,rect.height),
        vx:velocity.x*1000,vy:velocity.y*1000,friction:world.friction(),getSolids:()=>solids,
        moveCard:(key,point)=>world.nudgeBody(key,point,solids,pushed)});
      flight=shot;
      activeFlight.stop=stopFlight;
      world.motion(true);
      function advance(now) {
        if(flight!==shot) return;
        solids=world.solids(id,now);
        shot.advance(Math.min(.075,(now-previous)/1000));
        previous=now;
        const {x,y,bottom}=shot.body;
        const target={...rect,x:x-rect.width/2,y:y-rect.height/2,elevation:bottom+a08.depth};
        const next=bound(target);
        place(next,true);
        if(next!==target){stopFlight();return;}
        if(shot.moving) frame=requestAnimationFrame(advance);
        else stopFlight();
      }
      frame=requestAnimationFrame(advance);
    }
    function release(event,cancelled) {
      if(drag?.pointer!==event.pointerId) return;
      const current=drag;
      drag=undefined;
      snapGuides?.clear(panelId);
      delete grip.dataset.dragging;
      delete element.dataset.sheetHeld;
      if(document.activeElement===grip) grip.blur();
      preview.hidden=true;
      world.motion(false);
      if(!current.moved)return;
      if(cancelled){magnet=current.magnet;place(current.before);return;}
      const rect=current.alignment ? current.candidate : read();
      const velocity=world.velocity(current.trail,current.elevation,performance.now());
      const grounded={...rect,...world.rest(physical(rect),id,true)};
      const join=current.preview;
      if(join && findJoin) {
        const resting=findJoin(join.pose,anchors());
        if(resting && resting.parent===join.parent && resting.side===join.side) {
          magnet=resting;place(resting.pose);world.save();return;
        }
      } else if(join) {
        // Proximity of the two faces is tested at the final support height.
        const support=world.rest(physical(join.pose),id,true);
        const parent=anchors().find(anchor=>anchor.id===join.parent);
        if (parent && Math.abs(support.elevation-parent.rect.elevation)<=2) {
          magnet=join;place({...join.pose,...support});world.save();return;
        }
      }
      magnet=undefined;
      onFree?.();
      if(current.alignment) {
        const {pose}=current.alignment;
        if(!canAlign || canAlign(pose)) { settle(pose); return; }
      }
      if (velocity) throwLeaf(rect,velocity);
      else { place(grounded); world.save(); }
    }
    function alignGrip(state,pose,ground){
      const candidate={...pose,elevation:ground};
      const relatives=candidate.rotation?[]:anchors().filter(row=>!row.rect.rotation);
      const snap=candidate.rotation ? {} : snapGuides?.resolve(candidate,relatives,grid,canAlign,state.capture,findJoin);
      state.candidate=candidate;
      state.alignment=snap?.alignment;
      if(snap) state.preview=snap.preview;
      else if(findJoin) state.preview=findJoin(candidate,relatives);
      else {
        const nearby=a08.snap(candidate,relatives,grid);
        state.preview=nearby && world.canDock(nearby.pose,id) ? nearby : undefined;
      }
      const valid=guide=>guide && state.limit(guide.pose)===guide.pose ? guide : undefined;
      state.preview=valid(state.preview);
      state.alignment=valid(state.alignment);
      const alignment=state.alignment ?? valid(snap?.gridGuide);
      snapGuides?.show(panelId,relatives,alignment,state.scale);
      preview.hidden=!state.preview;
      if (state.preview) {
        const {x,y,width,height,elevation}=state.preview.pose;
        Object.assign(preview.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`,transform:`translateZ(${elevation+.3}px)`});
      }
      return alignment;
    }
    function gripSettings(before,touch){
      const scale=world.axis?.(before,'right').scale || 1;
      const capture=Math.max(grid*.35,Math.min(grid*.85,(touch?9:6)/scale));
      return {scale,capture,limit:constrain(before)};
    }
    // A topic tab keeps pointer capture while the sheet takes over the grip.
    // Resolve joins, legal supports and guides exactly as on a later drag.
    function takeFromTab(before,touch){
      const state=gripSettings(before,touch);
      return {
        move(rect){
          const pose=state.limit(rect,110);
          const ground=world.rest(physical(pose),id);
          const aligned=alignGrip(state,pose,ground);
          return {...(aligned?.pose??pose),elevation:ground+3};
        },
        finish(rect){
          snapGuides?.clear(panelId);
          preview.hidden=true;
          if(rect)return {...rect,...world.rest(physical(rect),id,true)};
        }
      };
    }
    function chooseSheet(event){
      if(!a08.touchSheet(event))return;
      window.NomadTablePapers?.selectArticle(element);
      window.dispatchEvent(new CustomEvent('nomad:topics-grab',{detail:element}));
    }
    function finishPending(event){
      if(pending?.pointerId!==event.pointerId)return;
      const press=pending;
      pending=undefined;
      if(event.type==='pointerup' && Math.hypot(event.clientX-press.clientX,event.clientY-press.clientY)<a08.sheetThreshold(event))
        chooseSheet(press);
    }
    function begin(event,fromSheet=false) {
      if(event.button!==0 || drag || (canGrab && !canGrab()) || world.covered(event)) return;
      if (event.pointerType !== 'touch') event.stopPropagation();
      event.preventDefault();
      world.stopCamera();
      onGrip();
      activeFlight.stop?.();
      if(fallFrame!==undefined){stopFall();repaint();}
      const before=read(), time=performance.now(), elevation=before.elevation;
      drag={pointer:event.pointerId,before,elevation,magnet,...gripSettings(before,event.pointerType==='touch'),
        start:world.toWorld(event,elevation),trail:[{...world.point(event),time}]};
      drag.press=event;
      grip.dataset.dragging='';
      world.motion(true);
      if(fromSheet)element.dataset.sheetHeld='';
      else {
        grip.focus({preventScroll:true});
        grip.setPointerCapture(event.pointerId);
      }
    }
    grip.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='touch'){begin(event);return;}
      if(event.button!==0 || !event.isPrimary || drag || (canGrab && !canGrab()) || world.covered(event))return;
      pending=event;
      grip.setPointerCapture(event.pointerId);
    });
    function move(event) {
      if(drag?.pointer!==event.pointerId) return;
      if(!drag.moved && Math.hypot(event.clientX-drag.press.clientX,event.clientY-drag.press.clientY)<a08.sheetThreshold(event))return;
      const time=performance.now();
      drag.trail=drag.trail.filter(sample=>time-sample.time<100);
      const point=world.point(event);
      const original=world.toWorld(event,drag.elevation);
      if (!drag.moved && Math.hypot(original.x-drag.start.x,original.y-drag.start.y)<2) return;
      if(!drag.moved) onMoveStart?.();
      drag.moved=true;
      drag.trail.push({...point,time});
      const at=z=>{const next=world.toWorld(event,z);return {...drag.before,x:drag.before.x+next.x-drag.start.x,y:drag.before.y+next.y-drag.start.y};};
      const tentative=drag.limit(at(drag.elevation),110);
      const ground=world.rest(physical(tentative),id);
      const pose=drag.limit(at(ground+3),110);
      magnet=undefined;
      const alignment=alignGrip(drag,pose,ground);
      drag.carry=a08.carryTilt(drag.before,drag.start,original,alignment||drag.preview,reduced?.matches);
      place({...(alignment?.pose ?? pose),elevation:ground+3},true);
    }
    function movePending(event,fromSheet) {
      if(pending?.pointerId===event.pointerId) {
        const distance=Math.hypot(event.clientX-pending.clientX,event.clientY-pending.clientY);
        if(distance<a08.sheetThreshold(event))return;
        const down=pending;
        pending=undefined;
        if(!(event.buttons&1))return;
        // Resolve ownership once the pointer leaves tap slop. A quick
        // swipe stays with the desk even if it later pauses on the sheet.
        if(event.pointerType==='touch' && event.timeStamp-down.timeStamp<sheetHoldMs) {
          sheetPanRequests.add(event);
          return;
        }
        chooseSheet(down);
        begin(down,fromSheet);
      }
      move(event);
    }
    grip.addEventListener('pointermove',event=>movePending(event,false));
    element.addEventListener('pointerdown',event=>{
      if(event.button!==0 || !event.isPrimary || event.altKey || event.shiftKey || drag || grip.hidden ||
        (canGrab && !canGrab()) || element.hasAttribute('data-module-stowing') ||
        event.target.closest('a,button,input,select,textarea,[contenteditable],.a08-leather,[data-growth-step]') ||
        event.target.closest('[data-board-interactive]')!==element || world.covered(event))return;
      if(event.pointerType!=='touch')event.preventDefault();
      pending=event;
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove',event=>{
      if(event.target===grip)return;
      if(pending || element.dataset.sheetHeld!==undefined)movePending(event,true);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture']) {
      element.addEventListener(type,event=>{
        if(event.target!==element)return;
        finishPending(event);
        if(element.dataset.sheetHeld!==undefined)release(event,type!=='pointerup');
      });
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture']) {
      grip.addEventListener(type,event=>{
        finishPending(event);
        release(event,type!=='pointerup');
      });
    }
    grip.addEventListener('keydown',event=>{
      if(event.key==='Escape' && drag){event.stopPropagation();release({pointerId:drag.pointer},true);return;}
      if(!arrow[event.key] || (canGrab && !canGrab())) return;
      event.preventDefault();
      event.stopPropagation();
      onGrip();
      activeFlight.stop?.();
      onMoveStart?.();
      const [dx,dy]=arrow[event.key], rect=read();
      const bound=constrain(rect);
      const next=bound({...rect,x:rect.x+(findJoin ? Math.sign(dx)*grid : dx),y:rect.y+(findJoin ? Math.sign(dy)*grid : dy)});
      if(Math.hypot(next.x-rect.x,next.y-rect.y)<.001)return;
      if(findJoin) {
        const relatives=next.rotation?[]:anchors().filter(row=>!row.rect.rotation);
        const snap=snapGuides?.resolve(next,relatives,grid,canAlign,undefined,findJoin);
        if(snap?.alignment && bound(snap.alignment.pose)===snap.alignment.pose) {magnet=undefined;onFree?.();settle(snap.alignment.pose);return;}
        const join=snap ? snap.preview : findJoin(next,relatives);
        if(join && bound(join.pose)===join.pose) {magnet=join;place(join.pose);world.save();return;}
      }
      magnet=undefined;
      onFree?.();
      settle(next);
    });

    function paint(rect,visible) {
      grip.hidden=!visible;
    }
    return {paint,takeFromTab,
      get displayElevation(){return displayElevation;},
      get carry(){return drag?.carry;},
      get movable(){return !magnet && !drag && !flight;},
      setDock(join) { if (!drag && !flight) magnet=join; },
      detachFrom(parent) {
        if(magnet?.parent===parent) magnet=undefined;
        if(drag?.magnet?.parent===parent) drag.magnet=undefined;
      },
      freeze() {
        pending=undefined;
        stopFall();
        if(drag) {
          const {pointer}=drag;
          release({pointerId:pointer},true);
          if(grip.hasPointerCapture(pointer)) grip.releasePointerCapture(pointer);
        }
        stopFlight();
      },
      nudge(next) {
        const rect=read();
        place(constrain(rect)({...rect,x:next.x-rect.width/2,y:next.y-rect.height/2}));
      },
      landAfterNudge() {
        if (!element.isConnected || magnet || drag || flight) return;
        const rect=read();
        place({...rect,...world.rest(physical(rect),id,true,rect.beneath ?? {})});
      },
      refreshSupport(force=false,persist=true) {
        const rect=read();
        if (!drag && !flight && (force || rect.beneath && world.supportChanged(rect.beneath))) {
          const next={...rect,...world.rest(physical(rect),id,true,rect.beneath ?? {},rect.elevation)};
          if(force && next.elevation===rect.elevation && (next.slopeX??0)===(rect.slopeX??0) &&
            (next.slopeY??0)===(rect.slopeY??0) && JSON.stringify(next.beneath)===JSON.stringify(rect.beneath)) return false;
          resettle(rect,next);
          if(persist) world.save();
          return true;
        }
        return false;
      },
      dispose(){stopFall();snapGuides?.clear(panelId);if(drag)world.motion(false);stopFlight(false);preview.remove();grip.remove();},get dock(){return magnet&&{parent:magnet.parent,side:magnet.side};}};
  }
  a08.attach=attach;
  a08.stopFlight=()=>activeFlight.stop?.();
})();
