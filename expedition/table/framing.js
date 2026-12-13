'use strict';

window.NomadFraming = function ({camera, toolbox, frame, language, go}) {
  const labels = {
    ru:['Потяните стол к себе','Показать ареал','Вернуться','Закрыть'],
    en:['Drag the table · zoom in','Show range','Go back','Close'],
    id:['Geser meja · perbesar','Lihat sebaran','Kembali','Tutup'],
    es:['Arrastra la mesa · amplía','Ver distribución','Volver','Cerrar']
  };
  const word = i => (labels[language()] || labels.en)[i];
  const make = (tag, name) => {
    const el = document.createElement(tag);
    el.className = 'camera-note camera-' + name;
    el.hidden = true;
    document.body.append(el);
    return el;
  };
  const hint = make('div','hint');
  const action = make('button','range');
  const fact = make('aside','fact');
  const close = document.createElement('button');
  close.textContent = '×';
  close.onclick = () => { fact.hidden = true; };
  const place = () => {
    const f = frame();
    for (const el of [action,fact]) {
      el.style.left = f.x + f.width/2 + 'px';
      el.style.maxWidth = f.width + 'px';
      el.style.bottom = Math.max(8,innerHeight - (f.y + f.height)) + 'px';
    }
  };
  new ResizeObserver(place).observe(toolbox);
  addEventListener('resize',place);
  const dismiss = () => { hint.hidden = fact.hidden = true; };
  for (const type of ['pointerdown','wheel','keydown']) {
    addEventListener(type, event => {
      if (!fact.contains(event.target)) dismiss();
    }, {capture:true, passive:true});
  }

  // Store the world point below the usable frame centre relative to the object.
  const poses = new Map();
  let active, returning;
  const center = key => {
    // Station controls can change height between enter and leave. Anchor
    // memory to the viewport, independent of the dock's current layout.
    if (key === 'book' || key.startsWith('map:') || key.startsWith('periodic:')) {
      const {cx,cy} = camera.optics;
      return {x:cx,y:cy};
    }
    const f = frame();
    return {x:f.x+f.width/2,y:f.y+f.height/2};
  };
  // Split the viewport at visible controls only. A folded dock occupies its
  // handle, and a folded ruler no longer consumes the entire right edge.
  function readingFrames() {
    const pad = 7;
    let areas = [{left:pad,top:pad,right:innerWidth-pad,bottom:innerHeight-pad}];
    const controls = [toolbox,toolbox.querySelector('.dock-handle'),action,
      document.querySelector('.zoom-handle'),document.querySelector('.zoom-ruler:not(.is-panel-collapsed)')];
    for (const control of controls) {
      // Startup hides the whole scene until WebGL paints. The panels already
      // occupy their final boxes then, even though visibility is inherited.
      if (!control?.offsetWidth) continue;
      const box = control.getBoundingClientRect();
      const left=box.left-pad, right=box.right+pad, top=box.top-pad, bottom=box.bottom+pad;
      areas = areas.flatMap(a=>{
        if (left>=a.right || right<=a.left || top>=a.bottom || bottom<=a.top) return [a];
        return [{...a,right:left},{...a,left:right},{...a,bottom:top},{...a,top:bottom}];
      }).filter(a=>a.right-a.left>=80 && a.bottom-a.top>=80);
    }
    return areas.map(a=>({x:a.left,y:a.top,width:a.right-a.left,height:a.bottom-a.top}));
  }

  function paperPose(panel, pose) {
    const {sheetBounds,elevation} = panel.layout();
    return camera.reveal({...sheetBounds,elevation},readingFrames(),pose);
  }

  function leave() {
    dismiss();
    if (active && !camera.flying) {
      const {key,origin} = active;
      const point = camera.toWorld(center(key));
      poses.set(key,{pose:{...camera.pose},dx:point.x-origin.x,dy:point.y-origin.y});
    }
    active = undefined;
  }
  function enter(key, origin) {
    active = {key,origin:{x:origin.x,y:origin.y}};
    const saved = poses.get(key);
    if (!saved) return;
    const {pose,dx,dy} = saved;
    return camera.anchored({x:origin.x+dx,y:origin.y+dy},center(key),pose.zoom,pose);
  }
  function range(id) {
    const before = {...camera.pose};
    const written = go(id);
    returning = written ? () => history.back() : () => {
      returning = undefined;
      go(id,true);
      camera.fly(before,340,false);
    };
    update(id);
  }
  function update(id) {
    if (!returning && !id && action.hidden) return;
    if (id && !returning && !action.hidden && action.dataset.id === id && action.textContent === word(1)) return;
    action.dataset.id = id || '';
    action.hidden = !id && !returning;
    action.textContent = word(returning ? 2 : 1);
    action.onclick = returning || (() => range(id));
    if (!action.hidden) place();
  }
  return {
    enter, leave, range, update, paperPose,
    resume(id, origin) { active = {key:id,origin:{x:origin.x,y:origin.y}}; },
    reset() { leave(); returning = undefined; action.hidden = true; },
    intro(label,card) {
      const f = frame();
      const bottom = 305;
      const near = card && card.y === -835 && Math.abs(card.x) <= 530;
      const scene = near ? {x:Math.min(-215,card.x-135),y:label.y-35,
        width:Math.max(215,card.x+135)-Math.min(-215,card.x-135),height:1140} : {x:-410,y:label.y-45,width:820,height:bottom-label.y+45};
      camera.fly(camera.fit(scene,{...f,height:f.height-44},1,{side:0,manualPitch:0,roll:0}),0);
      const touch = matchMedia('(pointer: coarse)').matches;
      hint.textContent = near ? ({
        ru:touch ? 'Коснись карточки, чтобы начать' : 'Нажми на карточку, чтобы начать',
        en:touch ? 'Tap the card to start' : 'Click the card to start',
        id:touch ? 'Ketuk kartu untuk mulai' : 'Klik kartu untuk mulai',
        es:touch ? 'Toca la ficha para empezar' : 'Haz clic en la ficha para empezar'
      })[language()] : word(0);
      const plate = camera.toScreen({x:label.x+label.width/2,y:label.y+label.height});
      hint.style.left = plate.x+'px';
      hint.style.top = plate.y+16+'px';
      hint.style.maxWidth = f.width+'px';
      hint.hidden = false;
    },
    cell(selected,title,body) {
      dismiss();
      const box = selected.getBoundingClientRect();
      const point = camera.toWorld({x:box.x+box.width/2,y:box.y+box.height/2});
      const heading = document.createElement('strong');
      heading.textContent = title.textContent;
      close.setAttribute('aria-label',word(3));
      fact.replaceChildren(close,heading,document.createTextNode(body.querySelector('p')?.textContent || body.textContent));
      fact.hidden = false;
      place();
      const f = frame();
      const target = {x:f.x+f.width/2,y:f.y+Math.max(40,(f.height-fact.offsetHeight)/2)};
      camera.fly(camera.anchored(point,target,Math.max(camera.pose.zoom,.93)),340,false);
    }
  };
};
