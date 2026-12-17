'use strict';

(() => {
  const messages = {
    ru: ['Освободи место, чтобы развернуть', 'Отмена'],
    en: ['Clear space to unfold', 'Cancel'],
    id: ['Kosongkan ruang untuk membuka', 'Batal'],
    es: ['Libera espacio para desplegar', 'Cancelar'],
  };

  const blocked = {ru:'Не хватает места',en:'Not enough space',id:'Ruang tidak cukup',es:'No hay espacio'};

  function create({world, viewport, camera, language, busy, cards, visibleFrame}) {
    const waits = new Map();
    const flashes = new Map();
    let running = false;
    let scheduled = false;

    function paint() {
      if (!camera.optics) return;
      const zoom=Math.max(.1,camera.pose.zoom);
      for (const {outlines} of flashes.values()) for (const outline of outlines) {
        outline.style.setProperty('--flash-stroke',`${1.3/zoom}px`);
        outline.style.setProperty('--flash-size',`${Math.min(40,Math.max(21,12/zoom))}px`);
      }
      if (![...waits.values()].some(entry => entry.label)) return;
      const {clientHeight:height} = viewport;
      const avoid = cards();
      const frame = visibleFrame();
      const halfLabel = Math.min(112, frame.width/2);
      const placed = [];
      for (const {rects, label, outlines, marked} of waits.values()) {
        for (const {mark,node} of marked ?? []) Object.assign(mark.style,{
          left:node.style.left,top:node.style.top,
          transform:`translate3d(-50%,-50%,${Number(node.dataset.elevation || 0)+8}px) rotate(${node.style.getPropertyValue('--card-angle')})`,
        });
        if (!label) continue;
        const stroke = `${1.4 / Math.max(.1,camera.pose.zoom)}px`;
        for (const outline of outlines) if (outline.style.borderWidth !== stroke) outline.style.borderWidth = stroke;
        const points = rects.flatMap(rect => [0, rect.width].flatMap(x => [0, rect.height].map(y =>
          camera.toScreen(window.NomadTableStationPose.pointOnRect(rect,{x,y}),.6))));
        const left = Math.max(0,Math.min(...points.map(point => point.x)));
        const right = Math.min(frame.x+frame.width,Math.max(...points.map(point => point.x)));
        const top = Math.max(0,Math.min(...points.map(point => point.y)));
        const bottom = Math.min(height,Math.max(...points.map(point => point.y)));
        const focused = label.contains(document.activeElement);
        label.hidden = !focused && (left >= right || top >= bottom);
        if (!label.hidden) {
          const x = Math.max(frame.x+halfLabel,Math.min(frame.x+frame.width-halfLabel,(left+right)/2));
          const clampY = value => Math.max(frame.y+41,Math.min(frame.y+frame.height-48,value));
          const center = clampY(Math.min(top + 54,(top+bottom)/2));
          const offsets = [0,...Array.from({length:Math.ceil(height/76)},(_,i) => (i+1)*76).flatMap(y => [y,-y])];
          const safe = y => placed.every(other => Math.abs(x-other.x) >= 222 || Math.abs(y-other.y) >= 68) &&
            avoid.every(rect => rect.left >= x+35 || rect.right <= x-35 || rect.bottom <= y-2 || rect.top >= y+43);
          const y = offsets.map(offset => clampY(center+offset)).find(safe) ?? center;
          placed.push({x,y});
          const transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
          if (label.style.transform !== transform) label.style.transform = transform;
        }
      }
    }

    function show(entry) {
      if (entry.label) return;
      const [message,cancelLabel] = messages[language()] ?? messages.ru;
      entry.outlines = entry.rects.map(rect => {
        const outline = document.createElement('div');
        outline.className = 'unfold-wait-outline';
        outline.setAttribute('aria-hidden','true');
        Object.assign(outline.style,{left:`${rect.x}px`,top:`${rect.y}px`,
          width:`${rect.width}px`,height:`${rect.height}px`,transform:`translateZ(.6px) rotate(${rect.angle ?? 0}deg)`});
        world.append(outline);
        return outline;
      });
      const label = document.createElement('div');
      label.className = 'unfold-wait-label';
      label.dataset.unfoldWait = entry.id;
      const text = document.createElement('span');
      text.setAttribute('role','status');
      const cancelButton = document.createElement('button');
      cancelButton.type = 'button';
      cancelButton.dataset.boardInteractive = '';
      cancelButton.textContent = cancelLabel;
      cancelButton.addEventListener('click',() => cancel(entry.id));
      label.append(text,cancelButton);
      if (entry.resolve) {
        const action = cancelButton.cloneNode();
        action.textContent = entry.action;
        action.addEventListener('click',entry.resolve);
        label.insertBefore(action,cancelButton);
        entry.marked = entry.highlight().map(node => {
          const mark = document.createElement('div');
          mark.className = 'unfold-wait-outline';
          mark.dataset.blocker = node.dataset.card;
          Object.assign(mark.style,{width:'204px',height:'318px',border:'5px solid #ff982d',boxShadow:'0 0 14px #ff982d'});
          world.append(mark);
          return {mark,node};
        });
      }
      viewport.append(label);
      text.textContent = message;
      entry.label = label;
      paint();
    }

    function flash(id, rects) {
      cancel(id);
      const message=blocked[language()] ?? blocked.ru;
      const outlines=rects.map((rect,index)=>{
        const outline=document.createElement('div');
        outline.className='unfold-wait-outline unfold-space-flash';
        outline.dataset.unfoldFlash=id;
        Object.assign(outline.style,{left:`${rect.x}px`,top:`${rect.y}px`,width:`${rect.width}px`,height:`${rect.height}px`,
          transform:`translateZ(${(rect.elevation ?? 2)+.6}px) rotate(${rect.angle ?? 0}deg)`});
        if (!index) outline.setAttribute('role','status');
        else outline.setAttribute('aria-hidden','true');
        world.append(outline);
        if (!index) {
          const caption=document.createElement('span');
          caption.textContent=message;
          outline.append(caption);
        }
        return outline;
      });
      flashes.set(id,{outlines,timer:setTimeout(()=>cancel(id),1050)});
      paint();
    }

    function cancel(id) {
      const brief=flashes.get(id);
      if (brief) {
        flashes.delete(id);
        clearTimeout(brief.timer);
        brief.outlines.forEach(outline=>outline.remove());
      }
      const entry = waits.get(id);
      if (!entry) return Boolean(brief);
      waits.delete(id);
      if (entry.label?.contains(document.activeElement)) viewport.focus({preventScroll:true});
      entry.label?.remove();
      entry.marked?.forEach(({mark}) => mark.remove());
      entry.outlines?.forEach(outline => outline.remove());
      if (entry.label) paint();
      return true;
    }

    function reconsider() {
      if (scheduled || !waits.size) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        for (const entry of waits.values()) {
          if (!entry.valid()) cancel(entry.id);
          else if (!entry.label && !entry.clear()) {
            if (entry.prepare) {
              if (running || busy()) continue;
              if (entry.prepare()) continue;
            }
            show(entry);
          }
        }
        if (running || !waits.size || busy()) return;
        for (const entry of waits.values()) {
          if (!entry.clear()) continue;
          cancel(entry.id);
          running = true;
          // Keep the lock until any asynchronous opening has established its geometry.
          Promise.resolve().then(entry.open).catch(error => console.error(error)).finally(() => {
            running = false;
            reconsider();
          });
          break;
        }
      });
    }

    function request(entry) {
      if (!entry.valid()) return;
      if (waits.has(entry.id) && !waits.get(entry.id).valid()) cancel(entry.id);
      if (!waits.has(entry.id)) waits.set(entry.id,entry);
      reconsider();
    }

    function escape() {
      const id = [...waits.values()].find(entry => entry.label?.contains(document.activeElement))?.id;
      if (id) return cancel(id);
      const last = [...waits.keys(),...flashes.keys()].at(-1);
      return last !== undefined && cancel(last);
    }

    return {request,flash,reconsider,paint,cancel,escape};
  }

  window.NomadTableDeferredUnfold = {create};
})();
