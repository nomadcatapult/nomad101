'use strict';

(() => {
  const arrows = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const angle = (a,b) => Math.atan2(a.y-b.y,a.x-b.x);
  const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
  const mouseHold = {previewDelay:300,holdDuration:460};
  const board = object => object.id==='wood' || object.spacePanel;
  const touchHold = {previewDelay:90,holdDuration:300};

  // One interaction and one set of paths for model and paper corners. Model
  // controls use SVG, the paper renderer sweeps the same paths into solids.
  const paths={
    rotate:[['M',18,-16],['Q',32,0,18,16],['M',19,-9],['L',18,-16],['L',25,-14],
      ['M',19,9],['L',18,16],['L',25,14]],
    scale:[['M',8,0],['H',29],['M',14,-4],['L',8,0],['L',14,4],
      ['M',23,-4],['L',29,0],['L',23,4]],
  };
  const path=kind=>paths[kind].map(([cmd,...values])=>cmd+values.join(' ')).join('');
  function frame(width,height,point) {
    const center=point(0,0);
    const span=(x,y)=>Math.max(.001,distance(point(x,y),center));
    const ux=span(1,0),uy=span(0,1);
    const w=Math.max(width/2+9/ux,36/ux),h=Math.max(height/2+9/uy,36/uy);
    const dx=Math.min(w*.46,21/ux),dy=Math.min(h*.46,21/uy);
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
      const p=point(i*w,j*h);
      const x=point(i*(w-dx),j*h);
      const y=point(i*w,j*(h-dy));
      const heading=angle(p,center);
      const turn={x:p.x+31*Math.cos(heading),y:p.y+31*Math.sin(heading)};
      return {...p,heading,turn,lx:i*w,ly:j*h,dx:i*dx,dy:j*dy,
        d:'M'+x.x+' '+x.y+'L'+p.x+' '+p.y+'L'+y.x+' '+y.y};
    });
  }
  function nearestCorner(corners,point,outer) {
    let best=outer?23:26,index=-1;
    corners.forEach((p,i)=>{
      const d=distance(outer?p.turn:p,point);
      if(d<best) {best=d;index=i;}
    });
    return index;
  }
  function touchGuide(corners,viewport) {
    if (!document.documentElement?.hasAttribute('data-touch-input')) return -1;
    return corners.findIndex(({turn:p})=>p.x>=23 && p.y>=23 && p.x<viewport.clientWidth-23 && p.y<viewport.clientHeight-23);
  }
  function dragAxis(start,center,screen) {
    const dx=screen.x-start.x,dy=screen.y-start.y;
    const a=angle(start,center);
    const radial=Math.abs(dx*Math.cos(a)+dy*Math.sin(a));
    const tangent=Math.abs(dy*Math.cos(a)-dx*Math.sin(a));
    if (Math.max(radial,tangent)<8 || Math.abs(radial-tangent)<2 && distance(screen,start)<17) return;
    return radial>tangent?'scale':'rotate';
  }

  // World-axis extents of a rotated footprint. Round objects align by trunk.
  function bounds(p) {
    const a=(p.yaw||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const x=p.round?0:(c*p.width+s*p.height)/2;
    const y=p.round?0:(s*p.width+c*p.height)/2;
    return {x:[p.x-x,p.x+x],y:[p.y-y,p.y+y]};
  }
  function snapMove(target,adapter,camera,accept) {
    const shape=adapter.footprint(target), box=bounds(shape), z=shape.z;
    const origin=camera.toScreen(shape,z), choices=[];
    const others=adapter.objects().filter(o=>o.id!==target.id).map(o=>bounds(adapter.footprint(o)));
    for(const axis of ['x','y']) {
      const along=axis==='x'?'y':'x';
      const unit=distance(origin,camera.toScreen({...shape,[axis]:shape[axis]+1},z));
      const reach=distance(origin,camera.toScreen({...shape,[along]:shape[along]+1},z));
      let best;
      for(const b of others) {
        const gap=Math.max(box[along][0]-b[along][1],b[along][0]-box[along][1],0);
        if(gap*reach>120) continue;
        for(const edge of box[axis]) for(const line of b[axis]) {
          const delta=line-edge;
          if(Math.abs(delta)>Math.min(24,6/unit) || best && Math.abs(delta)>=Math.abs(best.delta)) continue;
          const point=v=>({[axis]:line,[along]:v});
          best={axis,delta,from:point(Math.min(box[along][0],b[along][0])-10),
            to:point(Math.max(box[along][1],b[along][1])+10)};
        }
      }
      if(best) choices.push(best);
    }
    choices.sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta));
    const attempts=choices.map(g=>[g]);
    if(choices.length===2) attempts.unshift(choices);
    for(const guides of attempts) {
      const next={...target};
      for(const g of guides) next[g.axis]+=g.delta;
      const pose=accept(next);
      if(pose) return {pose,guides};
    }
    return {pose:target,guides:[]};
  }

  function create({viewport,camera,adapter,motion,onChange,language}) {
    // Project each end from the support plane. The stroke and hit area stay
    // in CSS pixels even when the table is foreshortened.
    const contour = document.createElement('div');
    contour.className = 'world-object-contour';
    contour.hidden = true;
    contour.dataset.boardInteractive = '';
    contour.innerHTML = '<svg aria-hidden="true">'+
      '<g><path class="rim"/><path class="light" pathLength="1"/></g>'.repeat(4)+'<path class="axis"/></svg>';
    const cue=contour.querySelector('.axis');
    const lines=document.createElementNS('http://www.w3.org/2000/svg','path');
    lines.setAttribute('stroke','#356956');
    lines.setAttribute('stroke-width','2');
    lines.setAttribute('stroke-dasharray','6 5');
    cue.before(lines);
    // The flat view shows the same active rotation cue as the world grips.
    const turn=document.createElementNS('http://www.w3.org/2000/svg','path');
    turn.setAttribute('class','axis turn-guide');
    turn.setAttribute('d',path('rotate'));
    cue.after(turn);
    const groups = [...contour.querySelectorAll('g')];
    viewport.append(contour);
    viewport.setAttribute('aria-keyshortcuts','O');
    const status = document.createElement('span');
    status.className = 'object-key-status';
    status.setAttribute('role','status');
    viewport.append(status);
    let selected, edit, held, blocked=false, corners=[], invalid=false, active=-1, phase='selected';
    const current = () => selected && (adapter.objects().find(o=>o.id===selected) ?? adapter.retainedObject(selected));
    const item = () => edit?.movingPlant ?? edit?.target ?? current();
    const project = shape => {
      const a=(shape.yaw||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      const point = (x,y) => camera.toScreen({x:shape.x+x*c-y*s,y:shape.y+x*s+y*c},shape.z??.2);
      return frame(shape.width,shape.height,point);
    };
    function paint(enabled=!blocked) {
      blocked=!enabled;
      if (blocked || selected && !current()) {
        cancelAnimationFrame(held?.frame);
        held=selected=edit=undefined;
      }
      const display=held?.visible ? held.object : item();
      contour.hidden=!display;
      viewport.toggleAttribute('data-object-editing',Boolean(edit));
      if (!display) { adapter.grips?.()?.set(null); return; }
      contour.dataset.object=display.id;
      contour.dataset.phase=held?.visible?'hold':phase;
      contour.toggleAttribute('data-invalid',invalid);
      contour.style.setProperty('--progress',held?.visible ? held.progress : 1);
      const shape=adapter.footprint(display);
      lines.setAttribute('d',phase==='move' && !invalid ? (edit?.guides??[]).map(g=>{
        const a=camera.toScreen(g.from,shape.z),b=camera.toScreen(g.to,shape.z);
        return 'M'+a.x+' '+a.y+'L'+b.x+' '+b.y;
      }).join(' '):'');
      corners=project(shape);
      contour.toggleAttribute('data-scene-grips',Boolean(adapter.grips?.()));
      adapter.grips?.()?.set({shape,corners,phase,active,invalid,progress:held?.visible?held.progress:1});
      const scale=active>=0 && phase==='scale';
      cue.setAttribute('visibility',scale?'visible':'hidden');
      if (scale) {
        const p=corners[active],center=camera.toScreen(shape,shape.z);
        cue.setAttribute('transform','translate('+p.x+' '+p.y+') rotate('+angle(p,center)*180/Math.PI+')');
        cue.setAttribute('d',path('scale'));
      }
      showTurn(phase==='rotate'?active:-1);
      corners.forEach(({d},i)=>{
        groups[i].toggleAttribute('data-active',i===active);
        for (const path of groups[i].children) path.setAttribute('d',d);
      });
    }
    function showTurn(index) {
      if(index>=0) {
        const p=corners[index];
        turn.setAttribute('transform','translate('+p.x+' '+p.y+') rotate('+(p.heading*180/Math.PI)+')');
      }
      turn.setAttribute('visibility',index>=0?'visible':'hidden');
      turn.toggleAttribute('data-shown',index>=0);
    }
    function nearest(point,outer) {
      const i=nearestCorner(corners,point,outer);
      return i>=0 && adapter.grips?.()?.covered(i,outer) ? -1 : i;
    }
    function changed() { paint(); onChange(); }
    function choose(object) {
      selected=object.id;
      phase='selected'; invalid=false; active=-1;
      adapter.onSelect?.(object);
      status.textContent=adapter.title(object)+' · '+({
        ru:'Стрелки — сдвиг, Shift и стрелки — поворот, плюс и минус — размер растения. Enter сохраняет, Escape отменяет.',
        en:'Arrows move, Shift and arrows rotate, plus and minus resize plants. Enter saves, Escape cancels.',
        es:'Flechas para mover, Mayús y flechas para girar, +/− para plantas. Enter guarda, Escape cancela.',
        id:'Panah menggeser, Shift dan panah memutar, +/− mengubah ukuran tanaman. Enter menyimpan, Escape membatalkan.'
      }[language()]??'');
      if (board(object)) status.textContent+=({
        ru:' Плюс и минус меняют высоту.',en:' Plus and minus change the height.',
        es:' +/− cambian la altura.',id:' +/− mengubah tinggi.'
      }[language()]??'');
      changed();
    }
    function cancelHold(gesture) {
      if (!held || gesture && held.gesture!==gesture) return;
      cancelAnimationFrame(held.frame);
      held=undefined;
      paint();
    }
    function clear(commit=false) {
      cancelHold();
      if (!selected) return false;
      if (commit===true && edit && edit.target!==edit.base) {
        const result=adapter.commit(edit.target);
        if (!result) { invalid=true; paint(); return false; }
      }
      selected=edit=undefined;
      status.textContent='';
      phase='selected'; active=-1; invalid=false;
      changed();
      return true;
    }
    function beginHold(gesture) {
      if (blocked || selected) return false;
      const object=adapter.pick(gesture.start);
      if (!object || !adapter.objects().some(o=>o.id===object.id)) return false;
      cancelHold();
      const {previewDelay,holdDuration}=gesture.touch ? touchHold : mouseHold;
      const start=performance.now();
      held={gesture,object,visible:false,progress:0};
      function tick(now) {
        if (held?.gesture!==gesture) return;
        const elapsed=now-start;
        if (elapsed>=holdDuration) {
          held=undefined;
          gesture.mode='object-held';
          choose(object);
          return;
        }
        if (elapsed>=previewDelay) {
          held.visible=true;
          held.progress=motion.matches?1:(elapsed-previewDelay)/(holdDuration-previewDelay);
          paint();
        }
        held.frame=requestAnimationFrame(tick);
      }
      held.frame=requestAnimationFrame(tick);
      return true;
    }
    // One transaction spans all refinements. Only an outside tap or Enter
    // writes to the station and its cargo.
    function prepare(mode) {
      const base=current();
      if (!base || adapter.blockReason(base,mode) || !edit && adapter.prepare?.(base,mode)) {
        invalid=true; paint(); return false;
      }
      edit??={base,target:base};
      return true;
    }
    function beginHandle(element,start) {
      const base=item();
      if (!base || element!==contour) return;
      const shape=adapter.footprint(base);
      const center=camera.toScreen(shape,shape.z);
      const lift=board(base) && adapter.grips?.()?.heightAt(start);
      const outer=lift?-1:nearest(start,true);
      active=lift?-1:outer>=0?outer:nearest(start,false);
      const inBody=adapter.contains(base,start) || !base.spacePanel && distance(start,center)<21;
      let axis=lift?'height':outer>=0?'rotate':active>=0?'axis':inBody?'move':'outside';
      if (axis==='outside') return {mode:'pending',start,objectBackground:true};
      if (board(base) && axis==='axis') axis='trim';
      const z=axis==='move'?base.z:shape.z;
      const at=camera.toWorld(start,z);
      phase='selected';
      invalid=false;
      paint();
      return {mode:'object-placement',start,base,axis,z,center,at,offset:{x:at.x-base.x,y:at.y-base.y}};
    }
    function dragHeld(gesture,screen) {
      if (!selected || distance(screen,gesture.start)<6) return;
      const base=item(), z=base.z, at=camera.toWorld(gesture.start,z);
      Object.assign(gesture,{mode:'object-placement',axis:'move',base,z,at,offset:{x:at.x-base.x,y:at.y-base.y}});
      updatePointer(gesture,screen);
    }
    function dragFromBody(gesture,screen,id) {
      // Touch pickup goes through beginHold. Only the mouse may bypass it.
      if (gesture.touch || blocked || selected) return false;
      const object=adapter.pick(gesture.start);
      if (!object || object.id!==id) return false;
      cancelHold(gesture);
      choose(object);
      gesture.commitOnRelease=true;
      dragHeld(gesture,screen);
      return true;
    }
    // A secondary drag starts over the selected model, never over the
    // full-viewport SVG that also receives outside taps to finish an edit.
    function beginSecondary(start) {
      const base=item();
      if (!base || blocked || !adapter.contains(base,start)) return;
      return {mode:'object-placement',axis:'spin',secondary:true,base,start};
    }
    // Pointer Events report chording as a move with changed buttons. Freeze
    // the current draft for the turn, then pick up at the new grab offset.
    function changeButtons(g,screen,buttons) {
      if (!selected || g.secondary) return;
      if ((buttons&2) && (g.mode==='object-held' || g.axis==='move')) {
        const base=item();
        if (!base || base.blocked) return;
        Object.assign(g,{mode:'object-placement',axis:'spin',base,start:screen,chorded:true,ready:false,moved:false});
      } else if (g.axis==='spin' && (buttons&3)===1) {
        const base=item(),z=base.z,at=camera.toWorld(screen,z);
        Object.assign(g,{axis:'move',base,z,start:screen,at,offset:{x:at.x-base.x,y:at.y-base.y},ready:false,moved:false});
        phase='selected';
        paint();
      }
    }
    function setTarget(target) {
      invalid=!target;
      if (target) edit.target=target;
      changed();
    }
    function updatePointer(g,screen) {
      if (!selected || !screen || !g.moved && distance(g.start,screen)<6) return;
      g.moved=true;
      if (g.axis==='fixed') return;
      const {base,start,center,z}=g;
      if (g.axis==='axis') {
        const axis=dragAxis(start,center,screen);
        if (!axis) return;
        if (axis==='scale' && !base.cardId) {g.axis='fixed';invalid=true;paint();return;}
        g.axis=axis;
      }
      phase=g.axis==='spin'?'rotate':g.axis;
      if (!g.ready) {
        if (!prepare(phase)) return;
        g.ready=true;
      }
      if (g.axis==='spin') {
        const next={...base,yaw:base.yaw+(screen.x-start.x)*.45};
        if (!adapter.valid(next)) return setTarget();
        if (edit.movingPlant) edit.movingPlant=next;
        setTarget(next);
        return;
      }
      if (g.axis==='move') {
        g.guides=[];
        const candidate=adapter.site(screen,base,g);
        edit.guides=g.guides;
        if (!base.cardId) return setTarget(candidate);
        // Keep the last accepted draft intact until this gesture ends.
        edit.movingPlant=candidate;
        invalid=!candidate || candidate.blocked===true;
        changed();
        return;
      }
      if (g.axis==='trim') {
        const point=camera.toWorld(screen,z);
        const next=adapter.trim(base,active,{x:point.x-g.at.x,y:point.y-g.at.y});
        return setTarget(adapter.valid(next)?next:undefined);
      }
      if (g.axis==='height') {
        const steps=Math.trunc((start.y-screen.y)/12);
        const next=adapter.resizeHeight(base,steps);
        return setTarget(adapter.valid(next)?next:undefined);
      }
      if (distance(screen,center)<12) return;
      const at=camera.toWorld(screen,z);
      const next=g.axis==='rotate'
        ? {...base,yaw:base.yaw+(angle(at,base)-angle(g.at,base))*180/Math.PI}
        : resize(base,distance(at,base)/Math.max(1,distance(g.at,base)));
      setTarget(adapter.valid(next)?next:undefined);
    }
    function resize(base,factor) {
      const scale=clamp(base.scale*factor,.5,1.8);
      return {...base,scale,height:base.height*scale/base.scale};
    }
    function endPointer(g,screen) {
      if (!selected) return;
      if (!screen && !g.objectCameraHandoff) {clear();return;}
      if (screen) updatePointer(g,screen);
      if (screen && g.commitOnRelease) {
        if (!clear(true)) clear();
        return;
      }
      if (edit?.movingPlant) {
        if (!invalid) edit.target=edit.movingPlant;
        delete edit.movingPlant;
        active=-1;phase='selected';invalid=false;
        changed();
        return;
      }
      active=-1;phase='selected';invalid=false;
      paint();
    }
    function onScreen(object) {
      const corners=project(adapter.footprint(object));
      return corners.some(p=>p.x>=0) && corners.some(p=>p.x<=viewport.clientWidth) &&
        corners.some(p=>p.y>=0) && corners.some(p=>p.y<=viewport.clientHeight);
    }
    function key(e) {
      if (blocked || e.target.closest?.('input,textarea,select,[contenteditable]')) return false;
      if (e.key==='Escape' && (held||selected)) clear();
      else if ((e.code==='KeyO'||e.key.toLowerCase()==='o') && viewport.contains(e.target)) {
        const list=adapter.objects().filter(onScreen);
        if (!list.length) return false;
        const next=list[(list.findIndex(o=>o.id===selected)+1)%list.length];
        clear();choose(next);viewport.focus({preventScroll:true});
      } else if (!selected) return false;
      else if (e.key==='Enter') clear(true);
      else {
        const base=item();
        const step=arrows[e.key];
        const sizing=['+','=','-','_'].includes(e.key);
        const scale=base.cardId && sizing;
        const height=board(base) && sizing;
        if (!step && !scale && !height) return false;
        phase=height?'height':scale?'scale':e.shiftKey?'rotate':'move';
        if (prepare(phase)) {
          const [dx,dy]=step??[0,0];
          if (phase==='move') {
            const point=camera.toScreen({x:base.x+dx*16,y:base.y+dy*16},base.z);
            const candidate=adapter.site(point,base,{z:base.z});
            setTarget(candidate?.blocked ? undefined : candidate);
          } else if (height) {
            const next=adapter.resizeHeight(base,['-','_'].includes(e.key)?-1:1);
            setTarget(adapter.valid(next)?next:undefined);
          } else {
            const next=scale?resize(base,['-','_'].includes(e.key)?1/1.1:1.1):{...base,yaw:base.yaw+10*(dx+dy)};
            setTarget(adapter.valid(next)?next:undefined);
          }
        }
      }
      e.preventDefault();return true;
    }
    return {get active(){return Boolean(selected);},get selectedId(){return selected;},get editing(){return Boolean(edit);},
      get movingPlant(){return edit?.movingPlant;},
      get preview(){return edit?.target!==edit?.base?edit?.target:undefined;},
      get selection(){return selected ? [item()].filter(Boolean) : [];},
      paint,clear,choose,beginHold,cancelHold,beginHandle,beginSecondary,changeButtons,dragHeld,dragFromBody,updatePointer,endPointer,key,
      releaseHeld(released){if(!released)clear();},
      clearOutside(screen){if(selected&&!adapter.contains(item(),screen))return clear(true);return false;}};
  }
  window.NomadWorldObjectTools={create,snapMove,handles:{frame,nearestCorner,dragAxis,touchGuide,paths}};
})();
