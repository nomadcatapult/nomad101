(() => {
  'use strict';
  const a08=globalThis.NomadA08;
  const activeFlight={stop:null};
  const arrow={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};

  function attach({element,layer,id,locale,read,update,anchors,world,onGrip,dock,grid,findJoin,onFree,
    snapGuides,panelId,canAlign,onMoveStart}) {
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
      snapGuides?.clear(panelId);
      delete grip.dataset.dragging;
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
    grip.addEventListener('pointerdown',event=>{
      if(event.button!==0 || drag || world.covered(event)) return;
      if (event.pointerType !== 'touch') event.stopPropagation();
      event.preventDefault();
      world.stopCamera();
      onGrip();
      activeFlight.stop?.();
      const before=read(), time=performance.now(), elevation=before.elevation;
      const scale=world.axis?.(before,'right').scale || 1;
      const capture=Math.max(grid*.35,Math.min(grid*.85,(event.pointerType==='touch'?9:6)/scale));
      drag={pointer:event.pointerId,before,elevation,magnet,scale,capture,start:world.toWorld(event,elevation),trail:[{...world.point(event),time}]};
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
      // A flush edge can land anywhere along its length. The grid is a
      // fallback, so a nearby grid point cannot steal the visible alignment.
      drag.alignment=snapGuides?.align(candidate,relatives,grid,canAlign,drag.capture);
      if (drag.alignment) drag.preview=undefined;
      else if (findJoin) drag.preview=findJoin(candidate,relatives);
      else {
        const nearby=a08.snap(candidate,relatives,grid);
        drag.preview=nearby && world.canDock(nearby.pose,id) ? nearby : undefined;
      }
      drag.candidate=candidate;
      let alignment=drag.alignment;
      if(snapGuides && drag.preview) {
        const {pose,parent,side}=drag.preview;
        const other=relatives.find(row=>row.id===parent).rect;
        const vertical=side==='left' || side==='right';
        const edge=vertical ? other.x+(side==='right'?other.width:0) : other.y+(side==='down'?other.height:0);
        alignment={pose,guides:[{other,edge,axis:vertical?'x':'y',along:vertical?'y':'x',span:vertical?'height':'width'}]};
      }
      snapGuides?.show(panelId,relatives,alignment,drag.scale);
      preview.hidden=!drag.preview;
      if (drag.preview) {
        const {x,y,width,height,elevation}=drag.preview.pose;
        Object.assign(preview.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`,transform:`translateZ(${elevation+.3}px)`});
      }
      place({...(alignment?.pose ?? pose),elevation:ground+3},true);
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
      onMoveStart?.();
      const [dx,dy]=arrow[event.key], rect=read();
      const next={...rect,x:rect.x+(findJoin ? Math.sign(dx)*grid : dx),y:rect.y+(findJoin ? Math.sign(dy)*grid : dy)};
      if(findJoin) {
        const join=findJoin(next,anchors());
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
      get movable(){return !magnet && !drag && !flight;},
      setDock(join) { if (!drag && !flight) magnet=join; },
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
      dispose(){snapGuides?.clear(panelId);if(drag)world.motion(false);stopFlight(false);preview.remove();grip.remove();},get dock(){return magnet&&{parent:magnet.parent,side:magnet.side};}};
  }
  a08.attach=attach;
  a08.stopFlight=()=>activeFlight.stop?.();
})();
