(() => {
  'use strict';

  const pullThreshold = 26;
  const minimumHitSize = 44;
  const maximumWorldHitSize = 440;
  const probeLength = 24;

  function projectedAxis(camera, {point, z, direction}) {
    const project = ({x, y}) => camera.toScreen({x:point.x + x * probeLength, y:point.y + y * probeLength}, z);
    const center = camera.toScreen(point, z);
    const along = project(direction);
    const across = project({x:-direction.y,y:direction.x});
    const dx = along.x - center.x, dy = along.y - center.y;
    const length = Math.hypot(dx,dy);
    const crossLength = Math.hypot(across.x-center.x, across.y-center.y);
    if (length < .01 || crossLength < .01 || !Number.isFinite(length + crossLength)) return;
    return {x:dx/length, y:dy/length, along:length/probeLength, across:crossLength/probeLength};
  }

  function create({world,camera,motion,onClose,onFeedback,ids = ['map', 'book']}) {
    const handles = new Map();
    for (const id of ids) {
      const button = document.createElement('button');
      button.type = 'button';
      button.hidden = true;
      button.className = 'scene-fold-handle';
      button.dataset.sceneFold = id;
      if (id === 'book') {
        button.tabIndex = -1;
        button.setAttribute('aria-hidden','true');
      }
      if (id === 'periodic') {
        button.dataset.periodicCrystal = '';
        button.setAttribute('aria-controls','periodic-board-grid');
      }
      button.dataset.boardInteractive = '';
      button.innerHTML = '<span class="scene-fold-anchor" aria-hidden="true"></span>';
      if(id==='map') {
        button.insertAdjacentHTML('beforeend','<svg aria-hidden="true" viewBox="0 0 40 40"><path d="M3 36V6Q3 3 6 3H36Z" fill="#ead1a0" stroke="#946637"/><path d="M3 36Q7 22 12 13Q22 7 36 3Z" fill="#fff1ca"/><path d="M8 19V8H19M8 8L20 20" fill="none" stroke="#245845" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      }
      const handle = {id,button,progress:0,hovered:false};
      button.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch') return;
        handle.hovered = true;
        feedback(handle);
      });
      button.addEventListener('pointerleave', () => { handle.hovered = false; feedback(handle); });
      button.addEventListener('focus', () => feedback(handle));
      button.addEventListener('blur', () => feedback(handle));
      button.addEventListener('click', event => {
        if (event.detail !== 0 || !handle.pose || button.disabled) return;
        event.preventDefault();
        event.stopPropagation();
        if (id !== 'book') onClose(id);
      });
      world.append(button);
      handles.set(id,handle);
    }

    function feedback(handle) {
      const {id,button,pose} = handle;
      const enabled = Boolean(pose && !button.disabled);
      const highlighted = enabled && (handle.hovered || handle.pulling || button.matches(':focus-visible'));
      const progress = enabled && !motion.matches ? handle.progress : 0;
      const key = `${Boolean(highlighted)}:${progress}`;
      if (key === handle.feedbackKey) return;
      handle.feedbackKey = key;
      onFeedback?.(id,{progress,highlighted:Boolean(highlighted)});
    }

    function reset(handle, relax = false) {
      cancelAnimationFrame(handle.frame);
      handle.pulling = false;
      handle.button.removeAttribute('data-fold-pulling');
      handle.button.removeAttribute('data-fold-ready');
      handle.button.style.removeProperty('--fold-progress');
      const from = handle.progress;
      if (!relax || motion.matches || from === 0 || !handle.pose) {
        handle.progress = 0;
        feedback(handle);
        return;
      }
      const start = performance.now();
      function animate(now) {
        const t = Math.min(1,(now-start)/150);
        handle.progress = from * (1-t)**3;
        feedback(handle);
        if (t < 1) handle.frame = requestAnimationFrame(animate);
      }
      handle.frame = requestAnimationFrame(animate);
    }

    function set(id, pose) {
      const handle = handles.get(id);
      if (!handle || !pose && !handle.pose) return;
      const {button} = handle;
      handle.pose = pose;
      button.hidden = !pose;
      if (!pose) { handle.hovered = false; reset(handle); return; }
      const {point,z,direction,label,disabled} = pose;
      const size = projectedAxis(camera,pose);
      const hit = scale => Math.min(maximumWorldHitSize, Math.max(34,minimumHitSize / scale));
      Object.assign(button.style,{
        left:`${point.x}px`, top:`${point.y}px`,
        width:`${hit(size?.along ?? 1)}px`, height:`${hit(size?.across ?? 1)}px`,
        transform:`translate3d(-50%,-50%,${z}px) rotate(${Math.atan2(direction.y,direction.x)}rad)`,
      });
      button.disabled = Boolean(disabled);
      if (button.getAttribute('aria-label') !== label) {
        button.setAttribute('aria-label',label);
      }
      if (pose.controls) {
        button.setAttribute('aria-controls',pose.controls);
        if (pose.controls !== 'periodic-board-grid') button.id = `${pose.controls}-crystal`;
      }
      if (typeof pose.expanded === 'boolean' && button.getAttribute('aria-expanded') !== String(pose.expanded)) {
        button.setAttribute('aria-expanded',String(pose.expanded));
      }
      if (button.disabled) reset(handle);
      if (handle.focusRequested && !button.disabled) {
        handle.focusRequested = false;
        button.focus({preventScroll:true});
      }
    }

    function focus(id) {
      const handle = handles.get(id);
      if (!handle) return;
      if (!handle.pose || handle.button.disabled) handle.focusRequested = true;
      else handle.button.focus({preventScroll:true});
    }

    function begin(button, point) {
      const handle = handles.get(button?.dataset.sceneFold);
      if (!handle?.pose || handle.button !== button || button.disabled) return;
      const axis = projectedAxis(camera,handle.pose);
      if (!axis) return;
      reset(handle);
      handle.pulling = true;
      button.setAttribute('data-fold-pulling','');
      feedback(handle);
      return {handle,axis,start:point,ready:false,tap:handle.id==='map'};
    }

    function move(drag, point) {
      const {handle,axis,start} = drag;
      if (!handle.pose || handle.button.disabled) return;
      const dx=point.x-start.x, dy=point.y-start.y;
      if (Math.hypot(dx,dy)>8) drag.tap=false;
      const travel=dx*axis.x+dy*axis.y, across=dx*axis.y-dy*axis.x;
      const along=handle.id==='map' && !handle.pose.expanded ? Math.abs(travel) : travel;
      const progress = along > Math.abs(across) ? Math.min(1,along/pullThreshold) : 0;
      drag.ready = progress === 1;
      handle.progress = progress;
      handle.button.style.setProperty('--fold-progress', progress);
      handle.button.toggleAttribute('data-fold-ready',drag.ready);
      feedback(handle);
    }

    function end(drag, released) {
      const {handle,ready} = drag;
      const completed = released && (ready || drag.tap) && handle.pose && !handle.button.disabled;
      const accepted = completed && onClose(handle.id) !== false;
      reset(handle,!accepted);
    }

    function clearFeedback(id) {
      const handle = handles.get(id);
      if (handle) reset(handle);
    }

    return {set,begin,move,end,focus,clearFeedback};
  }

  window.NomadSceneFoldHandles = {create};
})();
