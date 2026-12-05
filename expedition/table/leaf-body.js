(() => {
  'use strict';
  const a08=globalThis.NomadA08;
  const activeFlight={stop:null};
  const arrow={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};

  function attach({element,layer,id,locale,read,update,anchors,world,onGrip,dock,grid,findJoin}) {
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
    const link=document.createElement('div');
    link.className='a07-link';
    link.setAttribute('aria-hidden','true');
    layer.insertBefore(link,element);
    const preview=document.createElement('div');
    preview.className='a08-snap-preview';
    preview.setAttribute('aria-hidden','true');
    preview.hidden=true;
    layer.insertBefore(preview,element);

    let drag, frame, flight;
    let magnet=dock;
    const pushed=new Set();
    const physical=a08.body;
    const place=(rect,dynamic=false)=>update(rect,dynamic);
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
      delete grip.dataset.dragging;
      if(document.activeElement===grip) grip.blur();
      preview.hidden=true;
      world.motion(false);
      if(cancelled || !current.moved){magnet=current.magnet;place(current.before);return;}
      const rect=read();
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
      if (velocity) throwLeaf(rect,velocity);
      else { place(grounded); world.save(); }
    }
    grip.addEventListener('pointerdown',event=>{
      if(event.button!==0 || drag || world.covered(event)) return;
      if (event.pointerType !== 'touch') event.stopPropagation();
      event.preventDefault();
      world.stopCamera();
      onGrip();
      activeFlight.stop?.();
      const before=read(), time=performance.now(), elevation=before.elevation;
      drag={pointer:event.pointerId,before,elevation,magnet,start:world.toWorld(event,elevation),trail:[{...world.point(event),time}]};
      grip.dataset.dragging='';
      world.motion(true);
      grip.focus({preventScroll:true});
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener('pointermove',event=>{
      if(drag?.pointer!==event.pointerId) return;
      const time=performance.now();
      drag.trail=drag.trail.filter(sample=>time-sample.time<100);
      const point=world.point(event);
      const original=world.toWorld(event,drag.elevation);
      if (!drag.moved && Math.hypot(original.x-drag.start.x,original.y-drag.start.y)<2) return;
      drag.moved=true;
      drag.trail.push({...point,time});
      const at=z=>{const next=world.toWorld(event,z);return {...drag.before,x:drag.before.x+next.x-drag.start.x,y:drag.before.y+next.y-drag.start.y};};
      const tentative=at(drag.elevation);
      const ground=world.rest(physical(tentative),id);
      const pose=at(ground+3);
      magnet=undefined;
      const candidate={...pose,elevation:ground};
      if (findJoin) drag.preview=findJoin(candidate,anchors());
      else {
        const nearby=a08.snap(candidate,anchors(),grid);
        drag.preview=nearby && world.canDock(nearby.pose,id) ? nearby : undefined;
      }
      preview.hidden=!drag.preview;
      if (drag.preview) {
        const {x,y,width,height,elevation}=drag.preview.pose;
        Object.assign(preview.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`,transform:`translateZ(${elevation+.3}px)`});
      }
      place({...pose,elevation:ground+3},true);
    });
    grip.addEventListener('pointerup',event=>release(event,false));
    grip.addEventListener('pointercancel',event=>release(event,true));
    grip.addEventListener('lostpointercapture',event=>release(event,true));
    grip.addEventListener('keydown',event=>{
      if(event.key==='Escape' && drag){event.stopPropagation();release({pointerId:drag.pointer},true);return;}
      if(!arrow[event.key]) return;
      event.preventDefault();
      event.stopPropagation();
      onGrip();
      activeFlight.stop?.();
      const [dx,dy]=arrow[event.key], rect=read();
      const next={...rect,x:rect.x+(findJoin ? Math.sign(dx)*grid : dx),y:rect.y+(findJoin ? Math.sign(dy)*grid : dy)};
      if(findJoin) {
        const join=findJoin(next,anchors());
        if(join) {magnet=join;place(join.pose);world.save();return;}
      }
      magnet=undefined;
      settle(next);
    });

    function paint(rect,visible) {
      grip.hidden=!visible;
      link.hidden=true;
      if(!visible) return;
      const parents=anchors();
      const anchor=(parents.find(row=>row.id===magnet?.parent)??parents[0])?.rect;
      if(!anchor) return;
      const ax=anchor.x+anchor.width/2, ay=anchor.y+anchor.height/2;
      const dx=rect.x+rect.width/2-ax,dy=rect.y+rect.height/2-ay;
      const a=Math.min(anchor.width/2/Math.abs(dx),anchor.height/2/Math.abs(dy));
      const b=Math.min(rect.width/2/Math.abs(dx),rect.height/2/Math.abs(dy));
      const room=1-a-b;
      if(!(room>.008)) return;
      link.hidden=false;
      Object.assign(link.style,{left:`${ax+dx*a}px`,top:`${ay+dy*a}px`,width:`${Math.hypot(dx,dy)*room}px`,
        transform:`translateZ(${Math.min(rect.elevation,anchor.elevation)-.5}px) rotate(${Math.atan2(dy,dx)}rad)`});
    }
    return {paint,
      get movable(){return !magnet && !drag && !flight;},
      detachFrom(parent) {
        if(magnet?.parent===parent) magnet=undefined;
        if(drag?.magnet?.parent===parent) drag.magnet=undefined;
      },
      freeze() {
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
      refreshSupport() {
        const rect=read();
        if (!drag && !flight && rect.beneath && world.supportChanged(rect.beneath)) {
          place({...rect,...world.rest(physical(rect),id,true,rect.beneath)});
          world.save();
        }
      },
      dispose(){if(drag)world.motion(false);stopFlight(false);link.remove();preview.remove();grip.remove();},get dock(){return magnet&&{parent:magnet.parent,side:magnet.side};}};
  }
  a08.attach=attach;
  a08.stopFlight=()=>activeFlight.stop?.();
})();
