'use strict';

(() => {
  // The grip controller samples displacement in milliseconds. Its carried
  // neighbours retain a small impulse after they leave the stack.
  const frameMs = 1000 / 60;
  const restSpeed = .022;
  const retention = .79;

  function damping(ms) {
    return Math.pow(retention, ms / frameMs);
  }

  function coast(body, ms) {
    const factor = damping(ms);
    const travel = frameMs * (1-factor) / -Math.log(retention);
    body.x += body.vx * travel;
    body.y += body.vy * travel;
    body.vx *= factor;
    body.vy *= factor;
  }

  function tug(traveled, travel) {
    return .16 + .46 * Math.exp(-(traveled + travel / 2) / 25);
  }

  function transfer(body, depth, traction, speed, travel, ux, uy, reduced) {
    const friction = Math.min(depth / 24, 1) * (traction + Math.min(speed * .04, .1));
    const displacement = travel * friction;
    body.x += ux * displacement;
    body.y += uy * displacement;
    const drift = reduced ? 0 : Math.min(speed * friction, .42);
    body.vx = body.vx * .5 + ux * drift * .5;
    body.vy = body.vy * .5 + uy * drift * .5;
  }

  const stack = {frameMs, restSpeed, damping, coast, tug, transfer};
  const core=globalThis.NomadContactCore ??= {};
  (core.motion ??= {}).stack=stack;
})();

;
(function () {
  'use strict';

  const halfWidth = 95;
  const halfHeight = 152;
  const {stack} = globalThis.NomadContactCore.motion;
  const {frameMs, restSpeed} = stack;

  function axes(angle = 0) {
    const radians = angle * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return [{ x: cos, y: sin }, { x: -sin, y: cos }];
  }

  function dot(a, b) {
    return a.x * b.x + a.y * b.y;
  }

  function footprintOn(axis, cardAxes) {
    return halfWidth * Math.abs(dot(axis, cardAxes[0])) + halfHeight * Math.abs(dot(axis, cardAxes[1]));
  }

  function overlapDepth(a, b, aAxes, bAxes) {
    const offset = { x: b.x - a.x, y: b.y - a.y };
    if (Math.abs(offset.x) > 360 || Math.abs(offset.y) > 360) return 0;

    let depth = Infinity;
    for (const axis of [...aAxes, ...bAxes]) {
      const span = footprintOn(axis, aAxes) + footprintOn(axis, bAxes);
      depth = Math.min(depth, span - Math.abs(dot(offset, axis)));
      if (depth <= 0) return 0;
    }
    return depth;
  }

  function overlapsRect(card, rect) {
    const offset = { x: rect.x + rect.width / 2 - card.x, y: rect.y + rect.height / 2 - card.y };
    const cardAxes = axes(card.angle);
    return [{ x: 1, y: 0 }, { x: 0, y: 1 }, ...cardAxes].every(axis =>
      Math.abs(dot(offset, axis)) < footprintOn(axis, cardAxes)
        + (rect.width * Math.abs(axis.x) + rect.height * Math.abs(axis.y)) / 2);
  }

  function create({ cards, fixed = () => false, onChange = () => {}, onSettled = () => {} }) {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const moving = new Set();
    let held = null;
    let frame = null;
    let previousTime = null;
    let awaitingSettle = false;

    function schedule() {
      if (frame === null) frame = window.requestAnimationFrame(coast);
    }

    function finishIfStill() {
      if (!held && !moving.size && awaitingSettle) {
        awaitingSettle = false;
        onSettled();
      }
    }

    function coast(now) {
      frame = null;
      const ms = previousTime === null ? frameMs : Math.min(34, now - previousTime);
      previousTime = now;
      let changed = false;

      for (const card of moving) {
        if (reduced?.matches || !cards.includes(card) || fixed(card) || Math.hypot(card.vx, card.vy) < restSpeed) {
          card.vx = 0;
          card.vy = 0;
          moving.delete(card);
          continue;
        }
        stack.coast(card, ms);
        changed = true;
      }

      if (changed) onChange();
      if (moving.size) schedule();
      else previousTime = null;
      finishIfStill();
    }

    function begin(id, overlapRise) {
      const card = cards.find(candidate => candidate.id === id);
      if (!card || fixed(card)) return false;
      if (held) end(held.card.id);
      const occluders = new Map();
      const cardAxes = axes(card.angle);
      for (const neighbor of cards) {
        if (!(neighbor.z > card.z)) continue;
        const neighborAxes = axes(neighbor.angle);
        const overlaps = overlapRise ? overlapRise(card, neighbor) !== undefined : overlapDepth(card, neighbor, cardAxes, neighborAxes) > 0;
        if (!overlaps) continue;
        moving.delete(neighbor);
        neighbor.vx = 0;
        neighbor.vy = 0;
        occluders.set(neighbor, neighborAxes);
      }
      card.vx = 0;
      card.vy = 0;
      moving.delete(card);
      held = { card, occluders, traveled: 0, overlapRise };
      awaitingSettle = true;
      return true;
    }

    function covering(id) {
      if (held?.card.id !== id) return [];
      return Array.from(held.occluders.keys(), card => card.id);
    }

    function release(card) {
      if (!reduced?.matches && Math.hypot(card.vx, card.vy) >= restSpeed) moving.add(card);
      else {
        card.vx = 0;
        card.vy = 0;
      }
    }

    // Covered neighbours are constrained until release. Fade the stored
    // impulse during a pause without scheduling frames for a stationary grip.
    function dampCovered() {
      const now = performance.now();
      const idle = now - (held.lastMotion ?? now) - frameMs;
      held.lastMotion = now;
      if (idle <= 0) return;
      const factor = stack.damping(idle);
      for (const card of held.occluders.keys()) {
        card.vx *= factor;
        card.vy *= factor;
      }
    }

    function drag(id, x, y, elapsedMs = frameMs) {
      if (held?.card.id !== id || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      const { card, occluders } = held;
      const dx = x - card.x;
      const dy = y - card.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) return true;

      if (occluders.size) {
        dampCovered();
        const ms = Number.isFinite(elapsedMs) ? Math.max(8, elapsedMs) : frameMs;
        const speed = distance / ms;
        const cardAxes = axes(card.angle);
        // With at most 12 units per sample, even a jump across the desk starts with a short tug.
        const steps = Math.ceil(distance / 12);
        const travel = distance / steps;
        const orientationX = dx / distance;
        const orientationY = dy / distance;
        for (let step = 1; step <= steps && occluders.size; step++) {
          const sample = { x: card.x + orientationX * travel * step, y: card.y + orientationY * travel * step };
          const tug = stack.tug(held.traveled, travel);
          for (const [neighbor, neighborAxes] of occluders) {
            const depth = overlapDepth(sample, neighbor, cardAxes, neighborAxes);
            const rise = held.overlapRise?.(sample, neighbor);
            const overlaps = held.overlapRise ? rise !== undefined : depth > 0;
            if (!overlaps) {
              // Once an original upper card clears the moving card, a later crossing cannot catch it again.
              occluders.delete(neighbor);
              release(neighbor);
              continue;
            }

            if (rise < -.01 || fixed(neighbor)) continue;

            stack.transfer(neighbor, depth, tug, speed, travel, orientationX, orientationY, reduced?.matches);
          }
          held.traveled += travel;
        }
      }

      card.x = x;
      card.y = y;
      if (moving.size) schedule();
      onChange();
      return true;
    }

    function end(id) {
      if (held?.card.id !== id) return false;
      if (held.occluders.size) dampCovered();
      for (const neighbor of held.occluders.keys()) release(neighbor);
      held = null;
      if (moving.size) schedule();
      finishIfStill();
      return true;
    }

    function stop(card) {
      if (!moving.delete(card)) return;
      card.vx = card.vy = 0;
      finishIfStill();
    }

    function cancel() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      previousTime = null;
      for (const card of moving) {
        card.vx = 0;
        card.vy = 0;
      }
      if (held) {
        for (const card of held.occluders.keys()) {
          card.vx = 0;
          card.vy = 0;
        }
      }
      moving.clear();
      held = null;
      awaitingSettle = false;
    }

    return { begin, covering, drag, end, stop, cancel, destroy: cancel };
  }

  function overlaps(a, b) {
    // A shared edge after a swept push can round a few ulps into the next
    // card. It carries no load and must not turn the neighbour into a stack.
    return overlapDepth(a, b, axes(a.angle), axes(b.angle)) > 1e-7;
  }

  window.NomadTablePhysics = { create, overlaps, overlapsRect };
})();
