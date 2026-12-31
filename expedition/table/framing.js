'use strict';

window.NomadFraming = function ({camera, toolbox, frame, language, go, invalidate}) {
  const labels = {
    ru:['Показать ареал','Вернуться'],
    en:['Show range','Go back'],
    id:['Lihat sebaran','Kembali'],
    es:['Ver distribución','Volver']
  };
  const word = i => (labels[language()] || labels.en)[i-1];
  const make = (tag, name) => {
    const el = document.createElement(tag);
    el.className = 'camera-note camera-' + name;
    el.hidden = true;
    document.body.append(el);
    return el;
  };
  let introFrame;
  let glintTimer;
  const action = make('button','range');
  const place = () => {
    const f = frame();
    action.style.left = f.x + f.width/2 + 'px';
    action.style.maxWidth = f.width + 'px';
    action.style.bottom = Math.max(8,innerHeight - (f.y + f.height)) + 'px';
  };
  new ResizeObserver(place).observe(toolbox);
  addEventListener('resize',place);
  const dismiss = () => {
    cancelAnimationFrame(introFrame);
    clearTimeout(glintTimer);
    const glint = document.querySelector('.intro-glint');
    if (glint) {
      glint.classList.remove('intro-glint');
      invalidate?.();
    }
  };
  for (const type of ['pointerdown','wheel','keydown']) {
    addEventListener(type,dismiss,{capture:true,passive:true});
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
    return camera.reveal({...sheetBounds,height:sheetBounds.height+(panel.growth?.tabDepth||0),elevation},readingFrames(),pose);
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
    reset() { dismiss(); leave(); returning = undefined; action.hidden = true; },
    intro(label,card,focus,deckHome) {
      const f = frame();
      const bottom = 305;
      const near = card && card.y === -835 && Math.abs(card.x) <= 530;
      const scene = near ? {x:Math.min(-215,card.x-135),y:label.y-35,
        width:Math.max(215,card.x+135)-Math.min(-215,card.x-135),height:1140} : {x:-410,y:label.y-45,width:820,height:bottom-label.y+45};
      if(deckHome && document.documentElement.dataset.tableStartup === 'pending') {
        const left=Math.min(scene.x,deckHome.x-394);
        scene.width+=scene.x-left;
        scene.x=left;
      }
      camera.fly(camera.fit(scene,{...f,height:f.height-44},1,{side:0,manualPitch:0,roll:0}),0);
      if(!card)return;
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      let ready;
      function approach(now){
        if(document.documentElement.dataset.tableStartup!=='pending' && document.readyState==='complete'){
          ready??=now;
          if(now-ready>320){
            focus();
            const target={x:card.x-155,y:card.y-205,width:310,height:410};
            if(deckHome && document.documentElement.dataset.tableStartup === 'webgl') {
              const left=Math.min(target.x,deckHome.x-394);
              const right=Math.max(target.x+target.width,deckHome.x+326);
              target.height=Math.max(target.height,deckHome.y+480-target.y);
              target.x=left;
              target.width=right-left;
            }
            camera.fly(camera.fit(target,frame(),1.24),
              reduced?0:780,false,undefined,()=>{
                if(reduced)return;
                const tab=document.querySelector('#table-tabs:not([hidden]) [data-tab="article"]');
                if(!tab)return;
                tab.classList.add('intro-glint');
                invalidate?.();
                glintTimer=setTimeout(dismiss,1900);
              });
            return;
          }
        }
        introFrame=requestAnimationFrame(approach);
      }
      introFrame=requestAnimationFrame(approach);
    }
  };
};
