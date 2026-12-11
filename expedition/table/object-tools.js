'use strict';

(() => {
  const labels = {
    move: ['Переместить','Move','Pindahkan','Mover'],
    rotate: ['Повернуть','Rotate','Putar','Girar'],
    moveHint: ['Стрелки перемещают предмет. Enter сохраняет, Escape отменяет.','Arrow keys move the object. Enter saves, Escape cancels.','Tombol panah menggeser objek. Enter menyimpan, Escape membatalkan.','Las flechas mueven el objeto. Enter guarda, Escape cancela.'],
    rotateHint: ['Стрелки поворачивают предмет. Enter сохраняет, Escape отменяет.','Arrow keys turn the object. Enter saves, Escape cancels.','Tombol panah memutar objek. Enter menyimpan, Escape membatalkan.','Las flechas giran el objeto. Enter guarda, Escape cancela.'],
    blocked: ['Здесь нет свободного места.','There is no free space here.','Tidak ada ruang kosong di sini.','No hay espacio libre aquí.'],
    occupied: ['Сначала освободи поверхность.','Clear the surface first.','Kosongkan permukaannya dahulu.','Despeja primero la superficie.'],
    closeBook: ['Сначала закрой журнал за ремешок.','Close the journal by its strap first.','Tutup jurnal dengan talinya dahulu.','Cierra primero el diario con su correa.'],
    foldMap: ['Сначала сложи карту за уголок.','Fold the map by its corner first.','Lipat peta dari sudutnya dahulu.','Pliega primero el mapa por la esquina.'],
    notSaved: ['Положение изменилось только в этом сеансе.','The position changed for this session only.','Posisi hanya berubah untuk sesi ini.','La posición cambió solo para esta sesión.'],
  };
  const arrows = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  const languages = ['ru','en','id','es'];
  const bearing = (a,b) => Math.atan2(a.y-b.y,a.x-b.x)*180/Math.PI;
  const glyphs = {
    move:'M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3',
    rotate:'M19 11a7 7 0 1 0-2 6m2-11v5h-5',
  };
  const outlineNS = 'http://www.w3.org/2000/svg';
  const holdPreviewDelay = 300;
  const holdDuration = 460;

  function create({viewport,world,camera,adapter,motion,language,notice,onChange,onContour}) {
    const tr = key => labels[key][languages.indexOf(language())] ?? labels[key][0];
    const contour = document.createElement('div');
    contour.className = 'world-object-contour';
    contour.hidden = true;
    contour.innerHTML = '<svg aria-hidden="true"><path class="world-object-track"/><path class="world-object-progress" pathLength="1"/></svg>';
    const svg = contour.querySelector('svg');
    const paths = [...svg.querySelectorAll('path')];
    const controls = document.createElement('div');
    controls.className = 'world-object-handles';
    controls.hidden = true;
    const handles = new Map();
    for (const [mode,shape] of Object.entries(glyphs)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.objectHandle = mode;
      button.dataset.boardInteractive = '';
      const icon = document.createElementNS(outlineNS,'svg');
      icon.setAttribute('viewBox','0 0 24 24');
      icon.setAttribute('aria-hidden','true');
      const path = document.createElementNS(outlineNS,'path');
      path.setAttribute('d',shape);
      icon.append(path);
      button.append(icon);
      button.addEventListener('click',event => {
        if (event.detail === 0) start(mode,false);
      });
      controls.append(button);
      handles.set(mode,button);
    }
    world.append(contour);
    viewport.append(controls);
    viewport.setAttribute('aria-keyshortcuts','O');

    let selected;
    let edit;
    let held;
    let blocked = false;
    let armed = false;

    function current() {
      return selected && (adapter.objects().find(item => item.id === selected) ?? adapter.retainedObject(selected));
    }

    function footprint(pose) { return adapter.footprint(pose); }

    function paint(enabled = !blocked) {
      blocked = !enabled;
      if (blocked) cancelHold();
      const root = !blocked && current();
      if (!root) { selected = undefined; edit = undefined; armed = false; }
      const visibleHold = held?.visible;
      const display = visibleHold && held.at || edit?.target || root;
      contour.hidden = !display;
      controls.hidden = !root || visibleHold || armed || Boolean(root && adapter.blockReason(root));
      viewport.toggleAttribute('data-object-editing',Boolean(edit));
      if (!display) { onContour(); return; }
      const shape = footprint(display);
      const unit = Math.max(.10,camera.pose.zoom);
      const radius = (shape.round ? Math.max(shape.width,shape.height) : Math.hypot(shape.width,shape.height))/2 + 12;
      const width = radius*2, height = width;
      const outline = `M${radius} 0A${radius} ${radius} 0 1 1 ${radius} ${height}A${radius} ${radius} 0 1 1 ${radius} 0Z`;
      contour.dataset.object = display.id;
      contour.dataset.phase = visibleHold ? 'hold' : edit ? edit.mode : 'selected';
      contour.toggleAttribute('data-invalid',Boolean(edit?.invalid));
      Object.assign(contour.style,{left:`${shape.x}px`,top:`${shape.y}px`,width:`${width}px`,height:`${height}px`,
        transform:`translate3d(-50%,-50%,${shape.z ?? .2}px)`});
      contour.style.setProperty('--object-stroke',`${1.5/unit}px`);
      contour.style.setProperty('--object-progress',visibleHold ? held.progress : 1);
      svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
      for (const path of paths) path.setAttribute('d',outline);
      onContour(visibleHold ? undefined : {...shape,yaw:0,width,height,radius,invalid:Boolean(edit?.invalid)});
      if (!controls.hidden) {
        const center = camera.toScreen(shape,shape.z ?? .2);
        controls.style.left = `${center.x}px`;
        controls.style.top = `${center.y + 48}px`;
        controls.toggleAttribute('data-invalid',Boolean(edit?.invalid));
      }
      for (const [mode,button] of handles) {
        button.disabled = Boolean(edit && edit.mode !== mode);
        button.setAttribute('aria-label',`${tr(mode)} · ${root ? adapter.title(root) : ''}`);
      }
    }

    function changed() { paint(); onChange(); }

    function choose(object) {
      selected = object.id;
      edit = undefined;
      adapter.onSelect?.(object);
      changed();
      const limit = adapter.blockReason(object);
      notice(limit ? tr(limit) : adapter.title(object));
    }

    function clear() {
      cancelHold();
      if (!selected && !edit) return false;
      selected = undefined;
      edit = undefined;
      armed = false;
      changed();
      return true;
    }

    function clearOutside(screen) {
      if (selected && adapter.pick(screen)?.id !== selected) return clear();
      return false;
    }

    function beginHold(gesture) {
      if (blocked || edit) return false;
      const object = adapter.pick(gesture.start);
      if (!object || !adapter.objects().some(item=>item.id===object.id)) return false;
      cancelHold();
      const start = performance.now();
      held = {gesture,at:object,visible:false,progress:0,frame:0};
      function tick(now) {
        if (held?.gesture !== gesture) return;
        const elapsed = now - start;
        if (elapsed >= holdDuration) {
          cancelHold();
          gesture.mode = 'object-held';
          armed = true;
          choose(object);
          return;
        }
        if (elapsed >= holdPreviewDelay) {
          held.visible = true;
          held.progress = motion.matches ? 0 : (elapsed-holdPreviewDelay)/(holdDuration-holdPreviewDelay);
          paint();
        }
        held.frame = requestAnimationFrame(tick);
      }
      held.frame = requestAnimationFrame(tick);
      return true;
    }

    function cancelHold(gesture) {
      if (!held || gesture && gesture !== held.gesture) return;
      cancelAnimationFrame(held.frame);
      held = undefined;
      if (!blocked) paint();
    }

    function start(mode, direct) {
      const object = current();
      if (!object || edit) return false;
      const limit = adapter.blockReason(object,mode) ?? adapter.prepare?.(object,mode);
      if (limit) { notice(tr(limit)); return false; }
      armed = false;
      edit = {mode,base:object,target:object,direct};
      changed();
      if (!direct) {
        notice(tr(mode==='move' ? 'moveHint' : 'rotateHint'));
        viewport.focus({preventScroll:true});
      }
      return true;
    }

    function beginPointer(point, fromObject = false) {
      const base = edit.base;
      const z = fromObject ? base.z : footprint(base).z ?? .2;
      const at = camera.toWorld(point,z);
      return {mode:'object-placement',base,z,start:point,moved:false,bearing:bearing(at,base),
        offset:{x:at.x-base.x,y:at.y-base.y}};
    }

    function beginHandle(button,point) {
      const mode = button.dataset.objectHandle;
      if (handles.get(mode) !== button || button.disabled || !start(mode,true)) return undefined;
      return beginPointer(point);
    }

    function dragHeld(gesture,screen) {
      if (gesture.dragRefused || Math.hypot(screen.x-gesture.start.x,screen.y-gesture.start.y)<6) return;
      if (!start('move',true)) { gesture.dragRefused = true; return; }
      Object.assign(gesture,beginPointer(gesture.start,true));
      updatePointer(gesture,screen);
    }

    function releaseHeld(released) {
      if (!armed) return;
      armed = false;
      if (released) paint();
      else clear();
    }

    function updatePointer(gesture,screen) {
      if (!edit?.direct || !screen || !gesture.moved && Math.hypot(screen.x-gesture.start.x,screen.y-gesture.start.y)<3) return;
      gesture.moved = true;
      let target;
      if (edit.mode === 'move') target = adapter.site(screen,edit.base,gesture);
      else {
        const at = camera.toWorld(screen,gesture.z);
        if (Math.hypot(at.x-gesture.base.x,at.y-gesture.base.y)<4) return;
        const next = {...gesture.base,yaw:gesture.base.yaw + bearing(at,gesture.base)-gesture.bearing};
        if (adapter.valid(next)) target = next;
      }
      edit.invalid = !target;
      if (target) edit.target = target;
      changed();
    }

    function finish(commit) {
      if (!edit) return;
      const {mode,direct,target,base,invalid} = edit;
      if (commit && invalid) notice(tr('blocked'));
      if (commit && !invalid && target !== base) {
        const result = adapter.commit(target);
        if (!result) notice(tr('blocked'));
        else if (!result.saved) notice(tr('notSaved'));
      }
      edit = undefined;
      changed();
      if (!direct) handles.get(mode).focus({preventScroll:true});
    }

    function endPointer(gesture,screen) {
      if (!edit?.direct) return;
      if (screen) updatePointer(gesture,screen);
      finish(Boolean(screen));
    }

    function onScreen(object) {
      const {x,y,z,width,height} = footprint(object);
      const corners = [-1,1].flatMap(dx=>[-1,1].map(dy=>camera.toScreen({x:x+dx*width/2,y:y+dy*height/2},z)));
      return corners.some(point=>point.x>=0) && corners.some(point=>point.x<=viewport.clientWidth) &&
        corners.some(point=>point.y>=0) && corners.some(point=>point.y<=viewport.clientHeight);
    }

    function key(event) {
      if (!blocked && !edit && viewport.contains(event.target) && !event.target.closest('input,textarea,select,[contenteditable]') &&
        (event.code === 'KeyO' || event.key.toLowerCase() === 'o')) {
        const records = adapter.objects().filter(onScreen);
        if (!records.length) return false;
        choose(records[(records.findIndex(item=>item.id===selected)+1)%records.length]);
      } else if (event.key === 'Escape' && selected) {
        if (edit) finish(false);
        else { clear(); viewport.focus({preventScroll:true}); }
      } else if (edit && !edit.direct && event.target === viewport) {
        if (event.key === 'Enter') finish(true);
        else if (Object.hasOwn(arrows,event.key)) {
          const [dx,dy] = arrows[event.key];
          const object = edit.target;
          let target;
          if (edit.mode === 'rotate') {
            const next = {...object,yaw:object.yaw+15*(dx+dy)};
            if (adapter.valid(next)) target = next;
          } else {
            const z = footprint(object).z ?? .2;
            target = adapter.site(camera.toScreen({x:object.x+24*dx,y:object.y+24*dy},z),edit.base,{z});
          }
          if (target) { edit.target = target; edit.invalid = false; }
          else notice(tr('blocked'));
          changed();
        } else return false;
      } else return false;
      event.preventDefault();
      return true;
    }

    return { get active() { return Boolean(selected); },get editing() { return Boolean(edit); },
      get preview() { return edit?.target !== edit?.base ? edit?.target : undefined; },
      paint,clear,clearOutside,beginHold,cancelHold,beginHandle,dragHeld,releaseHeld,updatePointer,endPointer,key };
  }

  window.NomadWorldObjectTools = {create};
})();
