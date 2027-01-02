'use strict';

// Motion is independent of meshes, input and the desk. The caller supplies
// the contact queries for its geometry and the current list of supports.
(() => {
  const tuning = { table: 19, paper: 10, block: 16, air: 3.7, gravity: 4900 };
  const stepTime = 1 / 240;
  const clearance = .06;
  // Drag belongs to the shared materials. The timber stop is rigid,
  // a bound cover absorbs the impact, a folded map catches a sliding edge.
  const response = {
    wood:{bounce:.23,along:.82}, leather:{bounce:.055,along:.54},
    sheet:{bounce:.06,along:.65}, map:{bounce:.075,along:.61}
  };
  const massOf = mass => Number.isFinite(mass) && mass > 0 ? mass : 1;
  const dragOf = (material,kind) => core.materials?.friction(material ?? kind) ?? 1;

  // Flight positions use table units and velocities use units per second.
  function createFlight({x,y,bottom,angle=0,halfX,halfY,depth:bodyDepth,vx,vy,mass,
    getSolids,friction={},moveBody=()=>{},emit=()=>{},restitution=0,tether,arc,travelLimit=187},
    {floor,tolerance,overlaps,support,intersect,validNudge}) {
    const body = { x, y, bottom, angle, halfX, halfY, depth:bodyDepth, vx, vy, vz: 0, phase: 'air', surface: '', settled: false };
    const dampingRate = { ...tuning, table: friction.table ?? tuning.table, paper: friction.paper ?? tuning.paper };
    const movingMass = massOf(mass);
    let accumulator = 0, age = 0, traveled = 0;
    const nudges = new Map();
    const hitCards = new Set();
    const initialSolids = getSolids();
    // The hand is kinematic and can release from within a solid. Resolve it as a placement.
    const initialTop = Math.max(floor, ...initialSolids.filter(s => overlaps(body, s)).map(s => s.top));
    if (body.bottom < initialTop - tolerance) {
      body.bottom = initialTop;
      if (!arc) body.vx = body.vy = 0;
    }
    const initialSupport = support(body, initialSolids);
    if (arc) body.vz=(arc.top-body.bottom)/arc.seconds+tuning.gravity*arc.seconds/2;
    else if (initialSupport) touch(initialSupport, false);

    function event(type, detail = {}) {
      emit({ type, time: age, x: body.x, y: body.y, bottom: body.bottom, vx: body.vx, vy: body.vy, ...detail });
    }

    function touch(solid, announce = true) {
      if (arc) {
        // Correct the sub-step interpolation residual only on the intended plane.
        if (Math.abs(solid.top-arc.top)<.12 && Math.abs(age-arc.seconds)<=stepTime+.000001) {
          body.x=x+vx*arc.seconds;
          body.y=y+vy*arc.seconds;
        }
        body.vx=body.vy=0;
        arc=undefined;
      }
      const rebound=-body.vz * (restitution ? solid.rebound ?? restitution : 0);
      if (rebound>48) {
        body.phase='air';
        body.bottom=solid.top+clearance;
        body.vz=rebound;
        body.vx*=.8;
        body.vy*=.8;
        event('bounce',{target:solid.id});
        return;
      }
      body.phase = 'slide';
      body.surface = solid.kind;
      body.material = solid.material;
      body.bottom = solid.top;
      body.vz = 0;
      if (announce) event('touch', { target: solid.id, surface: solid.kind });
    }

    function integrate(move, t) {
      body.x += move.x * t;
      body.y += move.y * t;
      body.bottom += move.z * t;
      traveled += Math.hypot(move.x, move.y) * t;
    }

    function side(hit) {
      arc=undefined;
      const { solid, normal } = hit;
      const closing = body.vx * normal.x + body.vy * normal.y;
      const approaching = { x: body.vx, y: body.vy };
      const bounce = response[solid.material]?.bounce ?? (solid.kind === 'block' ? .28 : .10);
      const along = response[solid.material]?.along ?? (solid.kind === 'block' ? .84 : .70);
      body.vx = (body.vx - closing * normal.x) * along - bounce * closing * normal.x;
      body.vy = (body.vy - closing * normal.y) * along - bounce * closing * normal.y;
      body.x += normal.x * clearance;
      body.y += normal.y * clearance;
      event('side', { target: solid.id, normal, approaching });
      if (!solid.movable || hitCards.has(solid.id) || hitCards.size >= 2 || -closing < 190) return;
      hitCards.add(solid.id);
      // Relative to the calibrated equal-mass hit, scale the target velocity
      // by the two-body normal impulse. Keep the 12-unit displacement limit.
      const transfer = 2 / (1 + massOf(solid.mass) / movingMass);
      const speed = Math.min(168, -closing * .27) * transfer;
      nudges.set(solid.id, { x: -normal.x, y: -normal.y, speed, travel: 0, age: 0 });
      event('nudge', { target: solid.id });
    }

    function advanceNudges(dt) {
      for (const [id, nudge] of nudges) {
        const solids = getSolids();
        const target = solids.find(solid => solid.id === id);
        const distance = Math.min(12 - nudge.travel, nudge.speed * dt);
        const next = target && { ...target, x: target.x + nudge.x * distance, y: target.y + nudge.y * distance };
        if (!next || !target.movable || distance <= 0 || !validNudge(target, next, solids)) {
          nudges.delete(id);
          continue;
        }
        moveBody(id, next);
        // The struck body slows on its own supports, not on the surface
        // below the projectile. Unspecified bodies retain the old damping.
        let drag = 1;
        if (mass !== undefined || target.mass !== undefined || target.under?.some(s=>s.material)) {
          const base = target.under?.find(s=>overlaps(next,s));
          const kind = base?.kind ?? 'table';
          drag = dragOf(base?.material,kind) * (tuning[kind] ? dampingRate[kind] / tuning[kind] : 1);
        }
        nudge.speed *= Math.exp(-21 * dt * drag);
        nudge.age += dt;
        nudge.travel += distance;
        if (nudge.speed < 12 || nudge.age > .20) nudges.delete(id);
      }
    }

    function advanceBody(dt) {
      const solids = getSolids();
      if (body.phase === 'slide') {
        const surface = support(body, solids);
        if (!surface) {
          body.phase = 'air';
          body.surface = '';
          event('leave');
        } else if (surface.kind !== body.surface || surface.material !== body.material) touch(surface);
      }
      let left = dt;
      for (let pass = 0; pass < 4 && left > 1e-6; pass++) {
        const gravity = body.phase === 'air' ? tuning.gravity : 0;
        const move = { x: body.vx * left, y: body.vy * left, z: body.vz * left - gravity * left ** 2 / 2 };
        let first = move.z < 0 && body.bottom + move.z <= floor
          ? { type: 'touch', time: Math.max(0, (floor - body.bottom) / move.z), solid: { id: 'table', kind: 'table', top: floor } }
          : undefined;
        for (const solid of solids) {
          const hit = intersect(body, move, solid);
          if (hit && (!first || hit.time < first.time - 1e-7 || hit.type === 'touch' && Math.abs(hit.time - first.time) < 1e-7)) first = hit;
        }
        const t = first?.time ?? 1;
        integrate(move, t);
        body.vz -= gravity * left * t;
        if (!first) break;
        if (first.type === 'touch') touch(first.solid);
        else if (first.type === 'step') {
          // Advance through the footprint tolerance before changing support.
          body.x -= first.normal.x * clearance;
          body.y -= first.normal.y * clearance;
          touch(first.solid);
        } else side(first);
        left *= 1 - t;
      }
      if (tether) {
        const dx=body.x-tether.x, dy=body.y-tether.y, distance=Math.hypot(dx,dy);
        if (distance>tether.radius) {
          const x=dx/distance, y=dy/distance;
          body.x=tether.x+x*tether.radius;
          body.y=tether.y+y*tether.radius;
          const outward=Math.max(0,body.vx*x+body.vy*y);
          body.vx-=1.24*outward*x;
          body.vy-=1.24*outward*y;
          event('tether');
        }
      }
      const damping = arc ? 1 : Math.exp(-dampingRate[body.surface || 'air'] * dt * (body.surface ? dragOf(body.material,body.surface) : 1));
      body.vx *= damping;
      body.vy *= damping;
      if (arc ? age>=arc.seconds : traveled >= travelLimit || age > .52) body.vx = body.vy = 0;
      if (body.phase === 'slide' && !support(body, solids)) {
        body.phase = 'air';
        body.surface = '';
        event('leave');
      }
      if (body.phase === 'slide' && Math.hypot(body.vx,body.vy) < 14) {
        body.vx = body.vy = 0;
        body.phase = 'rest';
        body.settled = true;
        event('rest', { distance: traveled, surface: body.surface });
      }
    }

    function advance(seconds) {
      accumulator += Math.max(0, Math.min(.7, seconds));
      while (accumulator + 1e-9 >= stepTime && (!body.settled || nudges.size)) {
        accumulator -= stepTime;
        age += stepTime;
        if (!body.settled) advanceBody(stepTime);
        advanceNudges(stepTime);
      }
    }

    return { body, advance, get moving() { return !body.settled || nudges.size > 0; } };
  }

  const core=globalThis.NomadContactCore ??= {};
  Object.assign(core.motion ??= {}, {tuning, createFlight});
})();

;
'use strict';

(() => {
  const floor = .10;
  const depth = 2.8;
  const tolerance = .025;
  const {tuning, createFlight} = globalThis.NomadContactCore.motion;
  const box = { halfX: 95, halfY: 152 };
  const block = { id: 'wood-stop', x: 228, y: -99, halfX: 39, halfY: 29, bottom: floor, top: 23.1, angle: 0, kind: 'block' };
  const demoCards = [
    ['ornate-sunbird', -356, -135], ['sea-salt', -485, 180], ['palmyra-palm', 165, 119],
    ['coconut', 165, 134], ['foxtail-palm', 165, 149], ['papaya', 479, -180], ['butterfly-pea', 495, 175],
  ];
  const shots = {
    table: { x: -235, y: 145, bottom: 31, vx: 620, vy: 0 },
    paper: { x: 75, y: 145, bottom: 31 + depth * 3, vx: 620, vy: 0 },
    side: { x: -36, y: 145, bottom: 7.4, vx: 960, vy: 0 },
    block: { x: block.x - 152, y: block.y - 154, bottom: 13, vx: 900, vy: -630 },
    above: { x: block.x - 152, y: block.y - 154, bottom: 53, vx: 900, vy: -630 },
  };
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const length = a => Math.hypot(a.x, a.y);

  function shape({ angle = 0, halfX = box.halfX, halfY = box.halfY }) {
    const r = angle * Math.PI / 180;
    const x = { x: Math.cos(r), y: Math.sin(r) };
    const y = { x: -x.y, y: x.x };
    return { x, y, halfX, halfY };
  }

  function reach(s, normal) {
    return Math.abs(dot(s.x, normal)) * s.halfX + Math.abs(dot(s.y, normal)) * s.halfY;
  }

  function outsideSweep(position, change, radius) {
    const end = position + change;
    return Math.min(position, end) > radius || Math.max(position, end) < -radius;
  }

  function footprint(a, b, move) {
    const first = shape(a), second = shape(b);
    const offset = { x: a.x - b.x, y: a.y - b.y };
    const worldX = { x: 1, y: 0 }, worldY = { x: 0, y: 1 };
    if (outsideSweep(offset.x, move?.x ?? 0, reach(first, worldX) + reach(second, worldX)) ||
      outsideSweep(offset.y, move?.y ?? 0, reach(first, worldY) + reach(second, worldY))) return;
    return [first.x, first.y, second.x, second.y].map(axis => ({
      axis, position: dot(offset, axis), radius: reach(first, axis) + reach(second, axis),
    }));
  }

  function overlaps(a, b) {
    return footprint(a, b)?.every(({ position, radius }) => Math.abs(position) < radius - tolerance) ?? false;
  }

  function interval(position, change, min, max) {
    if (Math.abs(change) < 1e-8) return position > min && position < max ? [-Infinity, Infinity] : null;
    const a = (min - position) / change, b = (max - position) / change;
    return a < b ? [a, b] : [b, a];
  }

  function slideStation(body, target, cards, obstacles, supportedTravel) {
    const delta = {x:target.x-body.x,y:target.y-body.y};
    const distance = length(delta);
    if (!distance) return {x:0,y:0,pushed:[]};
    const direction = {x:delta.x/distance,y:delta.y/distance};

    function reachContact(from, to, remaining) {
      const axes = footprint(from,to,{x:direction.x*remaining,y:direction.y*remaining});
      if (!axes) return Infinity;
      let entry = 0, exit = remaining;
      for (const {axis,position,radius} of axes) {
        const range = interval(position,dot(direction,axis),-radius,radius);
        if (!range) return Infinity;
        entry = Math.max(entry,range[0]);
        exit = Math.min(exit,range[1]);
        if (entry + 1e-7 >= exit) return Infinity;
      }
      return entry;
    }

    // Follow the shortest chain of contacts along the drag. Each card only
    // travels the remainder after it is reached, even across a fast pointer move.
    const pending = new Map([[body,0]]);
    const reached = new Map();
    let travel = distance;
    while (pending.size) {
      const [from, start] = [...pending].reduce((a,b) => a[1] <= b[1] ? a : b);
      if (start >= travel) break;
      pending.delete(from);
      reached.set(from,start);
      if (from !== body && supportedTravel) {
        travel = Math.min(travel, start + supportedTravel(from, direction));
      }
      for (const fixed of obstacles) {
        // A card can slide on an existing support. The journal can withdraw
        // from a legacy overlap with a stationary object.
        if (overlaps(from,fixed) && (from !== body || dot({x:from.x-fixed.x,y:from.y-fixed.y},direction) > 0)) continue;
        travel = Math.min(travel,start+reachContact(from,fixed,travel-start));
      }
      for (const card of cards) {
        if (reached.has(card) || from === body && overlaps(body,card)) continue;
        const contact = start+reachContact(from,card,travel-start);
        if (contact < travel && contact < (pending.get(card) ?? Infinity)) pending.set(card,contact);
      }
    }
    const push = amount => ({x:direction.x*amount,y:direction.y*amount});
    const pushed = [...reached].filter(([card,start]) => card !== body && start < travel)
      .map(([card,start]) => ({card,...push(travel-start)}));
    return {...push(travel),pushed};
  }

  function intersect(body, move, solid) {
    const axes = footprint(body, solid, move);
    if (!axes) return;
    let enter = -Infinity, leave = Infinity, normal;
    for (const { axis, position, radius } of axes) {
      const change = dot(move, axis);
      const extent = radius - (solid.walkable ? tolerance : 0);
      const plane = interval(position, change, -extent, extent);
      if (!plane) return;
      if (plane[0] > enter) {
        enter = plane[0];
        const sign = change < 0 ? 1 : -1;
        normal = { x: axis.x * sign, y: axis.y * sign };
      }
      leave = Math.min(leave, plane[1]);
    }
    const vertical = interval(body.bottom, move.z, solid.bottom - (body.depth ?? depth) + tolerance, solid.top);
    if (!vertical) return;
    const time = Math.max(0, enter, vertical[0]);
    if (time > 1 || time + 1e-7 >= Math.min(leave, vertical[1])) return;
    const fromAbove = move.z < 0 && body.bottom >= solid.top - tolerance;
    if (fromAbove && vertical[0] >= enter - 1e-7) return { type: 'touch', time, solid };
    if (!normal || enter < -1e-7 || vertical[0] > enter || body.vx * normal.x + body.vy * normal.y >= -1e-6) return;
    if (body.bottom + move.z * time >= solid.top - tolerance) return;
    if (solid.walkable && body.bottom + move.z * time >= solid.bottom - tolerance) return {type:'step', time, normal, solid};
    return { type: 'side', time, normal, solid };
  }

  function layout(cards, obstacles = []) {
    const solids = obstacles.map(item => ({ ...item }));
    for (const card of [...cards].sort((a, b) => a.order - b.order)) {
      const supports = solids.filter(other => overlaps(card, other));
      const bottom = Math.max(floor, ...supports.map(s => s.top));
      const under = supports.filter(s => Math.abs(s.top - bottom) < tolerance);
      solids.push({ ...card, kind: 'paper', bottom, top: bottom + depth, under, movable: false });
    }
    for (const solid of solids) {
      solid.movable = solid.kind === 'paper' && !solid.locked && Boolean(solid.under?.some(s => s.kind === 'paper'))
        && !solids.some(other => other.under?.includes(solid));
    }
    return solids;
  }

  function support(body, solids) {
    return solids.find(solid => Math.abs(body.bottom - solid.top) < tolerance && overlaps(body, solid))
      ?? (body.bottom <= floor + tolerance ? { id: 'table', kind: 'table', top: floor } : undefined);
  }

  function validNudge(target, next, solids) {
    return (target.onFloor || target.under.some(s => overlaps(next, s)))
      && !solids.some(s => s.id !== target.id && s.bottom < target.top - tolerance
        && s.top > target.bottom + tolerance && overlaps(next, s));
  }

  const geometry = {floor, tolerance, overlaps, support, intersect, validNudge};
  function create({halfX=box.halfX, halfY=box.halfY, depth:bodyDepth=depth, moveCard, ...options}) {
    return createFlight({...options, halfX, halfY, depth:bodyDepth, moveBody:moveCard}, geometry);
  }

  globalThis.NomadTableContact = { floor, depth, block, demoCards, shots, tuning, layout, overlaps, slideStation, create };
})();
