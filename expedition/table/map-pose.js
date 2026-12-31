'use strict';

(() => {
  const storageKey = 'nomad101.table.world-map.pose.v1';
  const radians = Math.PI / 180;

  function heading(value) {
    // CSS/world coordinates count clockwise. WebGL uses the opposite sign.
    return ((value % 360 + 540) % 360) - 180;
  }

  function offset(x, y, yaw) {
    const angle = yaw * radians;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {x:x * cos - y * sin, y:x * sin + y * cos};
  }

  function centre(rect) {
    return {x:rect.x + rect.width / 2, y:rect.y + rect.height / 2};
  }

  function create(base, storage) {
    // State always describes the upper-left corner of the unfolded print.
    // Folding changes the footprint, not the registration of the geography.
    const origin = {x:base.x, y:base.y};
    const defaults = {...origin, yaw:0, folded:false};
    let saved;
    try {
      storage ??= window.localStorage;
      saved = JSON.parse(storage?.getItem(storageKey) ?? 'null');
    } catch {}
    let pose = normalize(saved?.version === 1 ? saved : {}, defaults);

    function normalize(next, previous) {
      let tools=previous.tools;
      if (next.tools && next.tools!==tools) {
        const valid={};
        for (const name of ['compass','ruler']) {
          const p=next.tools[name];
          if (Array.isArray(p) && (p.length===2 || p.length===3 && Math.abs(p[2])<=180) && p.every(Number.isFinite)
            && Math.hypot(p[0]-base.width/2,p[1]-base.height/2)<=(name==='ruler'?3600.001:1750.001)) valid[name]=Object.freeze([...p]);
        }
        if (Object.keys(valid).length) tools=Object.freeze(valid);
      }
      return Object.freeze({
        ...(tools && {tools}),
        x:Number.isFinite(next.x) ? next.x : previous.x,
        y:Number.isFinite(next.y) ? next.y : previous.y,
        yaw:Number.isFinite(next.yaw) ? heading(next.yaw) : previous.yaw,
        folded:typeof next.folded === 'boolean' ? next.folded : previous.folded,
      });
    }

    function update(patch = {}) {
      const next = normalize(patch, pose);
      if (Object.keys(next).every(key => next[key] === pose[key])) return pose;
      pose = next;
      try { storage?.setItem(storageKey, JSON.stringify({version:1, ...pose})); }
      catch {}
      return pose;
    }

    function fromBase(point, target = pose) {
      const delta = offset(point.x - origin.x, point.y - origin.y, target.yaw);
      return {...point, x:target.x + delta.x, y:target.y + delta.y};
    }

    function toBase(point, target = pose) {
      const delta = offset(point.x - target.x, point.y - target.y, -target.yaw);
      return {...point, x:origin.x + delta.x, y:origin.y + delta.y};
    }

    function around(basePoint, worldPoint = fromBase(basePoint), yaw = pose.yaw) {
      const angle = Number.isFinite(yaw) ? heading(yaw) : pose.yaw;
      const delta = offset(basePoint.x - origin.x, basePoint.y - origin.y, angle);
      return normalize({...pose, x:worldPoint.x - delta.x, y:worldPoint.y - delta.y, yaw:angle}, pose);
    }

    function support(rect = base, target = pose) {
      const point = fromBase(centre(rect), target);
      return {...rect, x:point.x - rect.width / 2, y:point.y - rect.height / 2,
        angle:heading((rect.angle ?? 0) + target.yaw)};
    }

    function bounds(rect = base, target = pose) {
      const shape = support(rect, target);
      const point = centre(shape);
      const angle = shape.angle * radians;
      const cos = Math.abs(Math.cos(angle));
      const sin = Math.abs(Math.sin(angle));
      const width = shape.width * cos + shape.height * sin;
      const height = shape.width * sin + shape.height * cos;
      return {x:point.x - width / 2, y:point.y - height / 2, width, height};
    }

    function hit(point, rect = base, target = pose) {
      const local = toBase(point, target);
      const middle = centre(rect);
      const delta = offset(local.x - middle.x, local.y - middle.y, -(rect.angle ?? 0));
      return Math.abs(delta.x) <= rect.width / 2 + 1e-7 && Math.abs(delta.y) <= rect.height / 2 + 1e-7;
    }

    return {get pose() { return pose; }, update, around, fromBase, toBase, support, bounds, hit};
  }

  window.NomadTableMapPose = { create, storageKey };
})();
