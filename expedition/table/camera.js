'use strict';

(() => {
  const minZoom = .10;
  const maxZoom = 2.8;
  const pitchStart = .65;
  const orbitSide = Math.PI / 6;
  const orbitTilt = 44;
  const orbitRoll = 12;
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
    if (pinch >= deadZone && pinch >= Math.max(orbit, roll) * 1.15) return 'pinch';
    if (orbit >= deadZone && orbit >= Math.max(pinch, roll) * 1.32) return 'orbit';
    if (roll >= deadZone && roll >= Math.max(pinch, orbit) * 1.32) return 'roll';
  }

  function projection(pose, size) {
    const approach = smooth(between(pose.zoom, .26, pitchStart));
    const near = between(pose.zoom, pitchStart, maxZoom);
    const adaptivePitch = orbitTilt * .5 * (approach + 1 - (1 - near) ** 1.55);
    const pitch = adaptivePitch * pose.zoomTilt + pose.manualPitch;
    const angle = pitch * Math.PI / 180;
    const focal = Math.max(size.width, size.height, 840) * 2.3;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const yaw = pose.side || 0;
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const roll = pose.roll || 0;
    const right = [cy, 0, -sy];
    const down = [-sy * sin, cos, -cy * sin];
    const sr = Math.sin(roll * Math.PI / 180), cr = Math.cos(roll * Math.PI / 180);
    return {
      cx: size.width / 2, cy: size.height / 2, pitch, pitchRadians: angle, yaw, roll, focal, sin, cos,
      right: roll ? right.map((value, index) => cr * value - sr * down[index]) : right,
      down: roll ? down.map((value, index) => sr * right[index] + cr * value) : down,
      normal: [sy * cos, sin, cy * cos],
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
    let sharedFrame = false;
    let paintedPose;
    let paintedSize;
    // A fixed backing scale keeps the HTML print sharp without relayout at zoom thresholds.
    // Gecko offsets glyphs from their paper on restored perspective views with CSS zoom 2.
    const printScale = !CSS.supports('-moz-appearance', 'none') && CSS.supports('zoom', '2') ? 2 : 1;
    world.style.zoom = String(printScale);

    function anchored(worldPoint, screenPoint, zoom, { zoomTilt = pose.zoomTilt, side = pose.side, manualPitch = pose.manualPitch, roll = pose.roll } = {}) {
      const next = { zoom: limitZoom(zoom), zoomTilt, side, manualPitch, roll };
      const target = planePosition(screenPoint, next, size);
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

    function useSharedFrame(enabled) {
      sharedFrame = enabled;
      if (!enabled) paintWorld();
    }

    function render() {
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
            manualPitch: start.manualPitch + (next.manualPitch - start.manualPitch) * ease,
            roll: start.roll + (next.roll - start.roll) * ease,
          }));
        flight = requestAnimationFrame(tick);
      }
      flight = requestAnimationFrame(tick);
    }

    return {
      get pose() { return pose; },
      get flying() { return Boolean(flight); },
      get optics() { return projection(pose, size); },
      set, stop, fly, fit, reveal, anchored, resize, paintWorld, useSharedFrame,
      toWorld: (point, elevation) => unproject(point, pose, size, elevation),
      toScreen: (point, elevation) => project(point, pose, size, elevation),
    };
  }

  window.NomadTableCamera = { create, classifyTouchGesture, minZoom, maxZoom, pitchStart, orbitSide, orbitTilt, orbitRoll };
})();
