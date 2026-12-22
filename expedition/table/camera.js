'use strict';

(() => {
  const minZoom = .10;
  const maxZoom = 2.8;
  const pitchStart = .65;
  const orbitSide = Math.PI;
  const orbitTilt = 67;
  const orbitRoll = 180;
  // At the worst corner (square, 45° roll), tan(67°)*sqrt(2)/4.6 < .75.
  // Every floor hit stays inside the renderer's 4x far plane on resize.
  // Legacy side tilt consumes some of that budget.
  const tiltLimit = side => Math.acos(Math.cos(orbitTilt*Math.PI/180) / Math.cos(side)) * 180/Math.PI;
  const wrap = (value,half) => Math.abs(value)<=half ? value : ((value+half)%(2*half)+2*half)%(2*half)-half;
  const limitZoom = zoom => Math.max(minZoom, Math.min(maxZoom, zoom));
  const smooth = value => value * value * (3 - 2 * value);
  const between = (value, lower, upper) => Math.max(0, Math.min(1, (value - lower) / (upper - lower)));
  const dot = (vector, x, y, z = 0) => vector[0] * x + vector[1] * y + vector[2] * z;

  function classifyTouchGesture(start, current, parallel = true) {
    if (Math.min(start.distance, current.distance) < 18) return;
    const pinch = Math.abs(current.distance - start.distance) / 2;
    const orbit = parallel ? Math.hypot(current.middle.x - start.middle.x, current.middle.y - start.middle.y) : 0;
    const angle = current.bearing - start.bearing;
    // Compare all three motions as the equivalent travel of one fingertip, in screen pixels.
    const roll = (start.distance + current.distance) / 2 * Math.abs(Math.sin(angle / 2));
    const deadZone = 8;
    // A centred two-finger spread is unambiguous sooner than an off-axis
    // gesture. Keep the larger guard for one-finger drift and mixed motion.
    const symmetric = parallel && pinch >= 2 * Math.max(orbit, roll);
    if (pinch >= (symmetric ? 3 : deadZone) && pinch >= Math.max(orbit, roll) * 1.15) return 'pinch';
    if (orbit >= deadZone && orbit >= Math.max(pinch, roll) * 1.32) return 'orbit';
    if (roll >= deadZone && roll >= Math.max(pinch, orbit) * 1.32) return 'roll';
  }

  function projection(pose, size) {
    const approach = smooth(between(pose.zoom, .26, pitchStart));
    const near = between(pose.zoom, pitchStart, maxZoom);
    const adaptivePitch = 22 * (approach + 1 - (1 - near) ** 1.55);
    const lateral = Math.max(-Math.PI/6,Math.min(Math.PI/6,pose.side || 0));
    const limit = tiltLimit(lateral);
    const pitch = Math.max(-limit,Math.min(limit,adaptivePitch * pose.zoomTilt + pose.manualPitch));
    const angle = pitch * Math.PI / 180;
    const focal = Math.max(size.width, size.height, 840) * 2.3;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const yaw = pose.azimuth || 0;
    const sy = Math.sin(lateral), cy = Math.cos(lateral);
    const sa = Math.sin(yaw), ca = Math.cos(yaw);
    const roll = pose.roll || 0;
    const right = [ca*cy, -sa*cy, -sy];
    const down = [-ca*sy*sin+sa*cos, sa*sy*sin+ca*cos, -cy*sin];
    const sr = Math.sin(roll * Math.PI / 180), cr = Math.cos(roll * Math.PI / 180);
    return {
      cx: size.width / 2, cy: size.height / 2, pitch, pitchRadians: angle, yaw, roll, focal, sin, cos,
      right: roll ? right.map((value, index) => cr * value - sr * down[index]) : right,
      down: roll ? down.map((value, index) => sr * right[index] + cr * value) : down,
      normal: [ca*sy*cos+sa*sin, -sa*sy*cos+ca*sin, cy*cos],
    };
  }

  function project(point, pose, size, elevation = 0) {
    const { cx, cy, right, down, normal, focal } = projection(pose, size);
    const x = pose.x + pose.zoom * point.x - cx;
    const y = pose.y + pose.zoom * point.y - cy;
    const z = pose.zoom * elevation;
    const w = 1 - dot(normal, x, y, z) / focal;
    return { x: cx + dot(right, x, y, z) / w, y: cy + dot(down, x, y, z) / w };
  }

  function planePosition(point, pose, size, elevation = 0) {
    const { cx, cy, right, down, normal, focal } = projection(pose, size);
    const sx = point.x - cx;
    const sy = point.y - cy;
    const z = pose.zoom * elevation;
    const a = right[0] + sx * normal[0] / focal, b = right[1] + sx * normal[1] / focal;
    const c = down[0] + sy * normal[0] / focal, d = down[1] + sy * normal[1] / focal;
    const u = sx - (right[2] + sx * normal[2] / focal) * z;
    const v = sy - (down[2] + sy * normal[2] / focal) * z;
    const determinant = a * d - b * c;
    return { x: cx + (u * d - v * b) / determinant, y: cy + (a * v - c * u) / determinant };
  }

  function unproject(point, pose, size, elevation) {
    const plane = planePosition(point, pose, size, elevation);
    return { x: (plane.x - pose.x) / pose.zoom, y: (plane.y - pose.y) / pose.zoom };
  }

  function corners(rect) {
    const right = rect.x + rect.width;
    const bottom = rect.y + rect.height;
    return [{ x: rect.x, y: rect.y }, { x: right, y: rect.y }, { x: rect.x, y: bottom }, { x: right, y: bottom }];
  }

  function create(world, ground, viewport, reducedMotion, onZoom) {
    const measure = () => ({ width: viewport.clientWidth, height: viewport.clientHeight });
    let size = measure();
    let pose = { x: 0, y: 0, zoom: 1, zoomTilt: 1, side: 0, manualPitch: 0, roll: 0 };
    let flight = 0;
    let groundBox = '';
    // Keep the flat floor at a bounded raster size even on Retina displays.
    // The projection stays on the world, so the grid follows tilt and rotation.
    let floorCanvas, stock, coverage;
    function paintFlatFloor(x0,y0,x1,y1,tile){
      const w=x1-x0,h=y1-y0;
      if(coverage && x0>=coverage.x && y0>=coverage.y && x1<=coverage.x+coverage.w &&
          y1<=coverage.y+coverage.h && Math.max(w,h)*2.5>=Math.max(coverage.w,coverage.h))return;
      if(!floorCanvas){
        floorCanvas=document.createElement('canvas');
        if(!floorCanvas.getContext('2d')){floorCanvas=null;return;}
        floorCanvas.setAttribute('aria-hidden','true');
        floorCanvas.style.cssText='display:block;pointer-events:none;transform-origin:0 0';
        ground.append(floorCanvas);
        stock=new Image();
        stock.onload=()=>{coverage=undefined;if(document.documentElement.dataset.tableStartup==='flat')render();};
        stock.src='../../assets/design/card-3d/studio-stock.webp';
      }
      const x=Math.floor((x0-w*.22)/tile)*tile,y=Math.floor((y0-h*.22)/tile)*tile;
      const width=Math.ceil((x1+w*.22-x)/tile)*tile,height=Math.ceil((y1+h*.22-y)/tile)*tile;
      const scale=Math.min(2,1536/Math.max(width,height));
      floorCanvas.width=Math.ceil(width*scale);
      floorCanvas.height=Math.ceil(height*scale);
      const c=floorCanvas.getContext('2d');
      c.setTransform(floorCanvas.width/width,0,0,floorCanvas.height/height,0,0);
      c.fillStyle='#fbf3df';
      c.fillRect(0,0,width,height);
      if(stock.naturalWidth && typeof DOMMatrix==='function'){
        const pattern=c.createPattern(stock,'repeat');
        if(pattern?.setTransform){
          pattern.setTransform(new DOMMatrix().translate(-x,-y).scale(2*tile/stock.naturalWidth,2*tile/stock.naturalHeight));
          c.globalCompositeOperation='multiply';
          c.fillStyle=pattern;
          c.fillRect(0,0,width,height);
          c.globalCompositeOperation='source-over';
        }
      }
      c.lineWidth=Math.max(1,.7/scale);
      c.strokeStyle='rgba(132,96,57,.2)';
      c.beginPath();
      for(let i=0;i<width;i+=tile){c.moveTo(i,0);c.lineTo(i,height);}
      for(let i=tile/2;i<height;i+=tile){c.moveTo(0,i);c.lineTo(width,i);}
      c.stroke();
      floorCanvas.style.transform='scale('+(width/floorCanvas.width)+','+(height/floorCanvas.height)+')';
      Object.assign(ground.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
      coverage={x,y,w:width,h:height};
      groundBox='';
    }
    let sharedFrame = false;
    let paintedPose;
    let paintedSize;
    // A fixed backing scale keeps the HTML print sharp without relayout at zoom thresholds.
    // Gecko offsets glyphs from their paper on restored perspective views with CSS zoom 2.
    const printScale = !CSS.supports('-moz-appearance', 'none') && CSS.supports('zoom', '2') ? 2 : 1;
    world.style.zoom = String(printScale);

    function anchored(worldPoint, screenPoint, zoom, angles = {}) {
      const { zoomTilt = pose.zoomTilt, side = pose.side, manualPitch = pose.manualPitch, roll = pose.roll,
        azimuth = angles.side === undefined ? pose.azimuth : 0 } = angles;
      const next = { zoom: limitZoom(zoom), zoomTilt, side, manualPitch, roll };
      if (azimuth) next.azimuth = wrap(azimuth,orbitSide);
      const target = planePosition(screenPoint, next, size, worldPoint.anchorZ ?? 0);
      return { ...next, x: target.x - next.zoom * worldPoint.x, y: target.y - next.zoom * worldPoint.y };
    }

    function fit(rect, frame, cap = maxZoom, angles, elevation = 0) {
      const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const target = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
      const points = corners(rect);
      let lower = minZoom;
      let upper = limitZoom(cap);
      for (let pass = 0; pass < 14; pass += 1) {
        const zoom = (lower + upper) / 2;
        const candidate = anchored(center, target, zoom, angles);
        const inside = points.every(point => {
          const screen = project(point, candidate, size, elevation);
          return screen.x >= frame.x && screen.x <= frame.x + frame.width
            && screen.y >= frame.y && screen.y <= frame.y + frame.height;
        });
        if (inside) lower = zoom;
        else upper = zoom;
      }
      return anchored(center, target, lower, angles);
    }

    // The same projection is used by the live paper and its WebGL surface.
    // Check the actual elevated corners before changing a remembered camera.
    function reveal(rect, frames, preferred = pose) {
      const points = corners(rect);
      const elevation = rect.elevation || 0;
      const center = {x:rect.x+rect.width/2, y:rect.y+rect.height/2};
      function nudge(frame) {
        let next = preferred;
        for (let pass=0; pass<5; pass++) {
          const screen = points.map(point=>project(point,next,size,elevation));
          function shift(axis,start,length) {
            const values = screen.map(point=>point[axis]);
            const min = Math.min(...values), max = Math.max(...values);
            if (max-min > length+.1) return NaN;
            return Math.max(start-min,Math.min(0,start+length-max));
          }
          const dx = shift('x',frame.x,frame.width), dy = shift('y',frame.y,frame.height);
          if (!Number.isFinite(dx+dy)) return;
          if (Math.abs(dx)+Math.abs(dy)<.2) return next;
          const at = project(center,next,size,elevation);
          const plane = planePosition({x:at.x+dx,y:at.y+dy},next,size,elevation);
          next = {...next,x:plane.x-center.x*next.zoom,y:plane.y-center.y*next.zoom};
        }
      }
      const distance = next=>Math.hypot(next.x-preferred.x,next.y-preferred.y);
      let closest;
      for (const frame of frames) {
        const candidate = nudge(frame);
        if (candidate === preferred) return preferred;
        if (candidate && (!closest || distance(candidate)<distance(closest))) closest = candidate;
      }
      if (closest) return closest;
      // Reduce zoom only if translation cannot clear the UI at the current scale.
      return frames.map(frame=>fit(rect,frame,preferred.zoom,preferred,elevation))
        .sort((a,b)=>b.zoom-a.zoom || distance(a)-distance(b))[0] || preferred;
    }

    function paintWorld() {
      if (paintedPose === pose && paintedSize === size) return;
      paintedPose = pose;
      paintedSize = size;
      const { cx, cy, right, down, normal, focal } = projection(pose, size);
      const { x, y, zoom } = pose;
      const offsetX = x - cx;
      const offsetY = y - cy;
      // Keep live print in one layout coordinate space at every distance.
      const scale = zoom / printScale;
      const stretch = 1 - dot(normal, offsetX, offsetY) / focal;
      const matrix = normal.flatMap((depth, index) => [
        (right[index] - cx * depth / focal) * scale, (down[index] - cy * depth / focal) * scale,
        depth * scale, -depth * zoom / focal,
      ]);
      matrix.push((cx * stretch + dot(right, offsetX, offsetY)) / printScale,
        (cy * stretch + dot(down, offsetX, offsetY)) / printScale, dot(normal, offsetX, offsetY) / printScale, stretch);
      world.style.transform = `matrix3d(${matrix.join(',')})`;
    }

    let wheelPending = false;
    // Integrate every pointer position and zoom limit in order, but refresh
    // article ink and controls only for the pose the renderer will display.
    function setWheel(next, invalidate) {
      if (!sharedFrame || !invalidate) return set(next);
      pose = next;
      wheelPending = true;
      invalidate();
    }

    function flushWheel() {
      if (wheelPending) render();
    }

    function useSharedFrame(enabled) {
      sharedFrame = enabled;
      if (!enabled) {
        flushWheel();
        paintWorld();
      }
    }

    function render() {
      wheelPending = false;
      const { pitch, yaw, roll } = projection(pose, size);
      const { zoom } = pose;
      if (!sharedFrame) paintWorld();
      world.dataset.zoom = String(zoom);
      world.dataset.pitch = String(pitch);
      world.dataset.yaw = String(yaw * 180 / Math.PI);
      world.dataset.roll = String(roll);
      onZoom?.(zoom);
      const visible = corners({ x: 0, y: 0, ...size }).map(point => unproject(point, pose, size));
      const edge = (axis, fn) => fn(...visible.map(point => point[axis]));
      const tile = 304 / .66;
      if(document.documentElement.dataset.tableStartup==='flat'){
        paintFlatFloor(edge('x',Math.min),edge('y',Math.min),edge('x',Math.max),edge('y',Math.max),tile);
        if(coverage)return;
      }else if(floorCanvas){floorCanvas.remove();floorCanvas=stock=coverage=undefined;}
      const left = Math.floor(edge('x', Math.min) / tile) * tile - tile;
      const top = Math.floor(edge('y', Math.min) / tile) * tile - tile;
      const east = Math.ceil(edge('x', Math.max) / tile) * tile + tile;
      const bottom = Math.ceil(edge('y', Math.max) / tile) * tile + tile;
      const nextBox = `${left},${top},${east},${bottom}`;
      if (nextBox === groundBox) return;
      groundBox = nextBox;
      Object.assign(ground.style, { left: `${left}px`, top: `${top}px`, width: `${east - left}px`, height: `${bottom - top}px` });
      ground.style.setProperty('--floor-grain-x', `${-left}px`);
      ground.style.setProperty('--floor-grain-y', `${-top}px`);
    }

    let flightObserver;
    function stop() {
      if (flight) cancelAnimationFrame(flight);
      flight = 0;
      const observer = flightObserver;
      flightObserver = undefined;
      observer?.(1,1,true);
    }

    function set(next) {
      pose = next;
      render();
    }

    function resize() {
      const next = measure();
      if (next.width === size.width && next.height === size.height) return false;
      const center = unproject({ x: size.width / 2, y: size.height / 2 }, pose, size);
      stop();
      size = next;
      set(anchored(center, { x: size.width / 2, y: size.height / 2 }, pose.zoom));
      return true;
    }

    function fly(next, duration = 620, zoomDip = true, observer, onSettled) {
      stop();
      if (reducedMotion.matches || !duration) {
        observer?.(1,1,false);
        set(next);
        onSettled?.();
        return;
      }
      flightObserver = observer;
      const start = pose;
      const started = performance.now();
      const longFlight = Math.hypot(next.x - start.x, next.y - start.y) > size.width * .75;
      const center = { x: size.width / 2, y: size.height / 2 };
      const first = unproject(center, start, size);
      const last = unproject(center, next, size);
      function tick(time) {
        const progress = Math.min(1, (time - started) / duration);
        const ease = smooth(progress);
        if (progress === 1) {
          flight = 0;
          flightObserver = undefined;
          observer?.(1,1,false);
          set(next);
          onSettled?.();
          return;
        }
        observer?.(progress,ease,false);
        const dip = longFlight && zoomDip ? Math.sin(Math.PI * progress) * .16 : 0;
        const zoom = limitZoom((start.zoom + (next.zoom - start.zoom) * ease) * (1 - dip));
        set(anchored({ x: first.x + (last.x - first.x) * ease, y: first.y + (last.y - first.y) * ease },
          center, zoom, {
            zoomTilt: start.zoomTilt + (next.zoomTilt - start.zoomTilt) * ease,
            side: start.side + (next.side - start.side) * ease,
            azimuth: (start.azimuth||0) + wrap((next.azimuth||0)-(start.azimuth||0),orbitSide) * ease,
            manualPitch: start.manualPitch + (next.manualPitch - start.manualPitch) * ease,
            roll: wrap(start.roll + wrap(next.roll - start.roll,orbitRoll) * ease,orbitRoll),
          }));
        flight = requestAnimationFrame(tick);
      }
      flight = requestAnimationFrame(tick);
    }

    return {
      get pose() { return pose; },
      get flying() { return Boolean(flight); },
      get optics() { return projection(pose, size); },
      set, setWheel, flushWheel, stop, fly, fit, reveal, anchored, resize, paintWorld, useSharedFrame, refreshFloor(){if(floorCanvas || document.documentElement.dataset.tableStartup==='flat')render();},
      toWorld: (point, elevation) => unproject(point, pose, size, elevation),
      toScreen: (point, elevation) => project(point, pose, size, elevation),
    };
  }

  window.NomadTableCamera = { create, classifyTouchGesture, minZoom, maxZoom, pitchStart, orbitSide, orbitTilt, orbitRoll, wrap, tiltLimit };
})();
