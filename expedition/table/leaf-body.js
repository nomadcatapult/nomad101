(() => {
  'use strict';
  const a08=globalThis.NomadA08;
  const activeFlight={stop:null};
  const arrow={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};

  function attach({element,layer,id,locale,read,update,anchors,world,onGrip,dock,grid,findJoin,onFree,
    snapGuides,panelId,canAlign,onMoveStart,motion,repaint,canGrab}) {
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
        place({...rect,x:x-rect.width/2,y:y-rect.height/2,elevation:bottom+a08.depth},true);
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
      if(cancelled || !current.moved){magnet=current.magnet;place(current.before);return;}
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
    function begin(event,fromSheet=false) {
      if(event.button!==0 || drag || (canGrab && !canGrab()) || world.covered(event)) return;
      if (event.pointerType !== 'touch') event.stopPropagation();
      event.preventDefault();
      world.stopCamera();
      onGrip();
      activeFlight.stop?.();
      if(fallFrame!==undefined){stopFall();repaint();}
      const before=read(), time=performance.now(), elevation=before.elevation;
      const scale=world.axis?.(before,'right').scale || 1;
      const capture=Math.max(grid*.35,Math.min(grid*.85,(event.pointerType==='touch'?9:6)/scale));
      drag={pointer:event.pointerId,before,elevation,magnet,scale,capture,start:world.toWorld(event,elevation),trail:[{...world.point(event),time}]};
      grip.dataset.dragging='';
      world.motion(true);
      if(fromSheet)element.dataset.sheetHeld='';
      else {
        grip.focus({preventScroll:true});
        grip.setPointerCapture(event.pointerId);
      }
    }
    grip.addEventListener('pointerdown',event=>begin(event));
    function move(event) {
      if(drag?.pointer!==event.pointerId) return;
      const time=performance.now();
      drag.trail=drag.trail.filter(sample=>time-sample.time<100);
      const point=world.point(event);
      const original=world.toWorld(event,drag.elevation);
      if (!drag.moved && Math.hypot(original.x-drag.start.x,original.y-drag.start.y)<2) return;
      if(!drag.moved) onMoveStart?.();
      drag.moved=true;
      drag.trail.push({...point,time});
      const at=z=>{const next=world.toWorld(event,z);return {...drag.before,x:drag.before.x+next.x-drag.start.x,y:drag.before.y+next.y-drag.start.y};};
      const tentative=at(drag.elevation);
      const ground=world.rest(physical(tentative),id);
      const pose=at(ground+3);
      magnet=undefined;
      const candidate={...pose,elevation:ground};
      const relatives=anchors();
      const snap=snapGuides?.resolve(candidate,relatives,grid,canAlign,drag.capture,findJoin);
      drag.candidate=candidate;
      drag.alignment=snap?.alignment;
      if(snap) drag.preview=snap.preview;
      else if(findJoin) drag.preview=findJoin(candidate,relatives);
      else {
        const nearby=a08.snap(candidate,relatives,grid);
        drag.preview=nearby && world.canDock(nearby.pose,id) ? nearby : undefined;
      }
      const alignment=drag.alignment ?? snap?.gridGuide;
      snapGuides?.show(panelId,relatives,alignment,drag.scale);
      preview.hidden=!drag.preview;
      if (drag.preview) {
        const {x,y,width,height,elevation}=drag.preview.pose;
        Object.assign(preview.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`,transform:`translateZ(${elevation+.3}px)`});
      }
      place({...(alignment?.pose ?? pose),elevation:ground+3},true);
    }
    grip.addEventListener('pointermove',move);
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
      if(pending?.pointerId===event.pointerId) {
        const distance=Math.hypot(event.clientX-pending.clientX,event.clientY-pending.clientY);
        if(distance<(event.pointerType==='touch'?8:4))return;
        const down=pending;
        pending=undefined;
        if(!(event.buttons&1))return;
        begin(down,true);
      }
      if(element.dataset.sheetHeld!==undefined)move(event);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture']) {
      element.addEventListener(type,event=>{
        if(event.target!==element)return;
        if(pending?.pointerId===event.pointerId)pending=undefined;
        if(element.dataset.sheetHeld!==undefined)release(event,type!=='pointerup');
      });
    }
    grip.addEventListener('pointerup',event=>release(event,false));
    grip.addEventListener('pointercancel',event=>release(event,true));
    grip.addEventListener('lostpointercapture',event=>release(event,true));
    grip.addEventListener('keydown',event=>{
      if(event.key==='Escape' && drag){event.stopPropagation();release({pointerId:drag.pointer},true);return;}
      if(!arrow[event.key] || (canGrab && !canGrab())) return;
      event.preventDefault();
      event.stopPropagation();
      onGrip();
      activeFlight.stop?.();
      onMoveStart?.();
      const [dx,dy]=arrow[event.key], rect=read();
      const next={...rect,x:rect.x+(findJoin ? Math.sign(dx)*grid : dx),y:rect.y+(findJoin ? Math.sign(dy)*grid : dy)};
      if(findJoin) {
        const relatives=anchors();
        const snap=snapGuides?.resolve(next,relatives,grid,canAlign,undefined,findJoin);
        if(snap?.alignment) {magnet=undefined;onFree?.();settle(snap.alignment.pose);return;}
        const join=snap ? snap.preview : findJoin(next,relatives);
        if(join) {magnet=join;place(join.pose);world.save();return;}
      }
      magnet=undefined;
      onFree?.();
      settle(next);
    });

    function paint(rect,visible) {
      grip.hidden=!visible;
    }
    return {paint,
      get displayElevation(){return displayElevation;},
      get movable(){return !magnet && !drag && !flight;},
      setDock(join) { if (!drag && !flight) magnet=join; },
      detachFrom(parent) {
        if(magnet?.parent===parent) magnet=undefined;
        if(drag?.magnet?.parent===parent) drag.magnet=undefined;
      },
      freeze() {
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
        place({...rect,x:next.x-rect.width/2,y:next.y-rect.height/2});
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
