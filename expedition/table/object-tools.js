'use strict';

(() => {
  const labels = {
    objects: ['Объекты стола','Table objects','Objek meja','Objetos de la mesa'],
    choose: ['Выбрать объект','Select an object','Pilih objek','Seleccionar un objeto'],
    move: ['Переместить','Move','Pindahkan','Mover'],
    rotate: ['Повернуть','Rotate','Putar','Girar'],
    done: ['Готово','Done','Selesai','Listo'],
    cancel: ['Отмена','Cancel','Batal','Cancelar'],
    moveHint: ['Выбери свободное место. Клавиши со стрелками двигают объект.','Pick a free spot. Arrow keys move the object.','Pilih tempat kosong. Gunakan tombol panah untuk menggeser objek.','Elige un espacio libre. Las flechas mueven el objeto.'],
    rotateHint: ['Проведи вокруг объекта. Стрелки поворачивают его.','Trace around the object. Arrow keys turn it.','Geser mengelilingi objek. Gunakan tombol panah untuk memutarnya.','Desliza alrededor del objeto. Las flechas lo giran.'],
    blocked: ['Здесь нет свободного места.','There is no free space here.','Tidak ada ruang kosong di sini.','No hay espacio libre aquí.'],
    notSaved: ['Положение изменилось только в этом сеансе.','The position changed for this session only.','Posisi hanya berubah untuk sesi ini.','La posición cambió solo para esta sesión.'],
  };
  const arrows = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  const bearing = (a,b) => Math.atan2(a.y-b.y,a.x-b.x)*180/Math.PI;
  const languages = ['ru','en','id','es'];

  function create({viewport,world,dock,camera,adapter,motion,language,notice,onChange}) {
    const tr = key => labels[key][languages.indexOf(language())] ?? labels[key][0];
    const panel = document.createElement('div');
    panel.className = 'world-object-dock';
    panel.id = 'world-object-dock';
    panel.setAttribute('role','group');
    panel.setAttribute('aria-label',tr('objects'));
    const chooser = document.createElement('select');
    chooser.setAttribute('aria-label',tr('choose'));
    chooser.addEventListener('change',() => choose(chooser.value));
    panel.append(chooser);
    dock.prepend(panel);

    const ring = document.createElement('span');
    ring.className = 'world-object-ring';
    ring.hidden = true;
    ring.setAttribute('aria-hidden','true');
    const actions = document.createElement('div');
    actions.className = 'world-object-actions';
    actions.hidden = true;
    actions.setAttribute('aria-hidden','true');
    actions.setAttribute('data-board-interactive','');
    world.append(ring,actions);

    const commands = {move:() => start('move'),rotate:() => start('rotate'),done:() => complete(),cancel:() => clear()};
    const buttons = new Map();
    for (const [key,run] of Object.entries(commands)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.objectAction = key;
      button.addEventListener('click',event => dispatch(event,run));
      panel.append(button);
      buttons.set(key,button);
      if (key === 'move' || key === 'rotate') {
        const duplicate = document.createElement('button');
        duplicate.type = 'button';
        duplicate.tabIndex = -1;
        duplicate.textContent = tr(key);
        duplicate.addEventListener('click',event => dispatch(event,run));
        actions.append(duplicate);
      }
    }

    let selected;
    let edit;
    let held;
    let blocked = false;
    let listStamp;
    let heldOrigin;

    function dispatch(event,run) {
      // The synthetic click from the hold may land on a newly revealed button.
      if (heldOrigin && event.detail && performance.now()-heldOrigin.at < 600 &&
        Math.hypot(event.clientX-heldOrigin.x,event.clientY-heldOrigin.y) < 22) return;
      run();
    }

    function paint(enabled = !blocked) {
      blocked = !enabled;
      if (blocked) cancelHold();
      const records = enabled ? adapter.objects() : [];
      const root = selected && records.find(item => item.id === selected);
      if (!root) { selected = undefined; edit = undefined; }
      const stamp = records.map(item => item.id).join('/');
      if (stamp !== listStamp) {
        const titles = new Map();
        chooser.replaceChildren(new Option(tr('choose'),''),
          ...records.map(item => {
            const title = adapter.title(item);
            const n = (titles.get(title) ?? 0)+1;
            titles.set(title,n);
            return new Option(n === 1 ? title : `${title} · ${n}`,item.id);
          }));
        listStamp = stamp;
      }
      chooser.value = selected ?? '';
      panel.hidden = !records.length;
      chooser.hidden = Boolean(edit);
      actions.hidden = !root || Boolean(edit);
      if (root) place(actions,root, Math.max(42,root.height*.45));
      panel.dataset.objectMode = edit?.mode ?? (root ? 'selected' : '');
      viewport.toggleAttribute('data-object-editing',Boolean(edit));
      for (const [key,button] of buttons) {
        button.hidden = (key === 'move' || key === 'rotate') ? !root || Boolean(edit) : !root || key === 'done' && !edit;
        button.textContent = tr(key);
        if (key === 'done') button.disabled = Boolean(edit?.invalid);
      }
    }

    function place(node,pose,offset=0) {
      node.style.left = `${pose.x}px`;
      node.style.top = `${pose.y+offset}px`;
      node.style.transform = `translate3d(-50%, -50%, ${pose.z + .12}px)`;
    }

    function changed() { paint(); onChange(); }

    function choose(id, focus = false) {
      if (blocked || !adapter.objects().some(item => item.id === id)) { clear(); return; }
      selected = id;
      edit = undefined;
      changed();
      if (focus) buttons.get('move').focus({preventScroll:true});
    }

    function clear() {
      cancelHold();
      if (!selected && !edit) return false;
      selected = undefined;
      edit = undefined;
      changed();
      return true;
    }

    function beginHold(current) {
      if (blocked || edit) return false;
      const object = adapter.pick(current.start);
      if (!object || !adapter.objects().some(item => item.id === object.id)) return false;
      cancelHold();
      const start = performance.now();
      held = {current,id:object.id,at:object,frame:0};
      function tick(now) {
        if (held?.current !== current) return;
        const progress = Math.max(0,Math.min(1,(now-start)/460));
        if (progress === 1) {
          const id = held.id;
          heldOrigin = {...current.start,at:performance.now()};
          cancelHold();
          current.mode = 'object-held';
          choose(id,true);
          return;
        }
        ring.hidden = motion.matches || progress < .12;
        place(ring,held.at);
        ring.style.setProperty('--hold',`${progress*100}%`);
        held.frame = requestAnimationFrame(tick);
      }
      held.frame = requestAnimationFrame(tick);
      return true;
    }

    function cancelHold(current) {
      if (!held || (current && current !== held.current)) return;
      cancelAnimationFrame(held.frame);
      held = undefined;
      ring.hidden = true;
    }

    function start(mode) {
      const object = adapter.objects().find(item => item.id === selected);
      if (!object) return;
      if (adapter.canStart && !adapter.canStart(object)) { notice(tr('blocked')); return; }
      edit = {mode,base:object, target:object};
      changed();
      notice(tr(mode === 'move' ? 'moveHint' : 'rotateHint'));
      viewport.focus({preventScroll:true});
    }

    function beginPointer(point) {
      if (!edit) return undefined;
      const base = edit.target;
      const at = camera.toWorld(point,base.z);
      return {mode:'object-placement',base,bearing:bearing(at,base),...adapter.grip?.(point,base)};
    }

    function updatePointer(gesture,screen) {
      if (!edit || !screen) return;
      if (edit.mode === 'move') {
        const site = adapter.site(screen,edit.base,gesture);
        edit.invalid = !site;
        if (site) edit.target = site;
      } else {
        const at = camera.toWorld(screen,gesture.base.z);
        if (Math.hypot(at.x-gesture.base.x,at.y-gesture.base.y) < 4) return;
        const target = {...gesture.base,yaw:gesture.base.yaw + bearing(at,gesture.base)-gesture.bearing};
        edit.invalid = adapter.valid?.(target) === false;
        if (!edit.invalid) edit.target = target;
      }
      changed();
    }

    function complete() {
      if (!edit) return;
      if (edit.invalid) { notice(tr('blocked')); return; }
      const result = adapter.commit(edit.target);
      if (!result) { notice(tr('blocked')); return; }
      edit = undefined;
      if (!result.saved) notice(tr('notSaved'));
      changed();
      buttons.get('move').focus({preventScroll:true});
    }

    function endPointer(gesture,screen) {
      if (!edit) return;
      if (screen) {
        updatePointer(gesture,screen);
        complete();
      } else {
        // A second finger returns control to the existing camera router.
        edit = undefined;
        changed();
      }
    }

    function key(event) {
      if (event.key === 'Escape' && selected) {
        if (edit) { edit = undefined; changed(); buttons.get('move').focus({preventScroll:true}); }
        else { clear(); chooser.focus({preventScroll:true}); }
      } else if (edit && event.target === viewport) {
        if (event.key === 'Enter') complete();
        else if (Object.hasOwn(arrows,event.key)) {
          const [dx,dy] = arrows[event.key];
          const object = edit.target;
          if (edit.mode === 'rotate') {
            const target = {...object,yaw:object.yaw+15*(dx+dy)};
            if (adapter.valid?.(target) !== false) { edit.target = target; edit.invalid = false; }
            else notice(tr('blocked'));
          }
          else {
            const target = adapter.site(camera.toScreen({x:object.x+24*dx,y:object.y+24*dy},object.z),edit.base);
            if (target) { edit.target = target; edit.invalid = false; }
            else notice(tr('blocked'));
          }
          changed();
        } else return false;
      } else return false;
      event.preventDefault();
      return true;
    }

    paint(false);
    return { get active() { return Boolean(selected); },get editing() { return Boolean(edit); },
      get preview() { return edit && (edit.target !== edit.base ? edit.target : undefined); },
      paint, clear, beginHold, cancelHold, beginPointer, updatePointer, endPointer, key };
  }

  window.NomadWorldObjectTools = {create};
})();
