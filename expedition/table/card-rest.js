'use strict';

// Project local points from a body's top centre into world XYZ. Bodies may
// override the default footprint with halfX/halfY, including mixed stacks.
// All distances and tolerances use desk units. Angles are in degrees.
(globalThis.NomadContactCore ??= {}).support = {
  // Candidates are ordered by the caller. An edge closing a loop loses to
  // already established contacts. Nodes are object identities, not UI ids.
  graph(items, candidates) {
    const under = new Map(), above = new Map(), order = [], rejected = [];
    for (const item of items) {
      under.set(item, []);
      above.set(item, []);
    }
    const active = new Set(), done = new Set();
    function visit(item) {
      if (done.has(item)) return;
      active.add(item);
      for (const base of new Set(candidates(item))) {
        if (!under.has(base)) continue;
        if (active.has(base)) {
          rejected.push([item, base]);
          continue;
        }
        visit(base);
        under.get(item).push(base);
        above.get(base).push(item);
      }
      active.delete(item);
      done.add(item);
      order.push(item);
    }
    for (const item of under.keys()) visit(item);
    function propagate(changed, update) {
      const dirty = new Set();
      for (const item of order) {
        if ((dirty.has(item) && update(item) !== false) || changed.has(item)) {
          for (const next of above.get(item)) dirty.add(next);
        }
      }
    }
    return {under, above, order, rejected, propagate};
  },
  create({project, halfX, halfY, floor, clearance}) {
    const radians = Math.PI / 180;
    const localCorners = [{ x: -halfX, y: -halfY }, { x: halfX, y: -halfY },
      { x: halfX, y: halfY }, { x: -halfX, y: halfY }];
    const corners = ({halfX,halfY}) => halfX && halfY
      ? localCorners.map(point=>({x:Math.sign(point.x)*halfX,y:Math.sign(point.y)*halfY})) : localCorners;
    const slopeLimit = Math.tan(38 * radians);
    const allowedSlopes = Array.from({ length: 16 }, (_, i) => {
      const angle = i * Math.PI / 8;
      return { x: Math.cos(angle) * slopeLimit, y: Math.sin(angle) * slopeLimit };
    });

    function clip(polygon, signedDistance) {
      const result = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
        const da = signedDistance(a), db = signedDistance(b);
        if (da >= 0) result.push(a);
        if ((da >= 0) !== (db >= 0)) {
          const t = da / (da - db);
          result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      }
      return result;
    }

    function inset(polygon, boundary) {
      return boundary.reduce((inner, a, i) => {
        const b = boundary[(i + 1) % boundary.length];
        return clip(inner, p => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
      }, polygon);
    }

    function bounds(points) {
      return {
        left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
        top: Math.min(...points.map(p => p.y)), bottom: Math.max(...points.map(p => p.y)),
      };
    }

    function makeSurface(points, elevation, x = 0, y = 0, gx = 0, gy = 0) {
      return { points, bounds: bounds(points), heightAt: p => elevation + gx * (p.x - x) + gy * (p.y - y) };
    }

    function rectangle({ x, y, width, height, elevation, angle = 0, slopeX = 0, slopeY = 0, clearance: gap = clearance }) {
      const points = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
      if (!angle) return makeSurface(points, elevation + gap, x, y, slopeX, slopeY);
      const center = {x:x + width / 2, y:y + height / 2, elevation, angle};
      const corners = points.map(point => project(center, {x:point.x - center.x, y:point.y - center.y}));
      const cos = Math.cos(angle * radians), sin = Math.sin(angle * radians);
      return makeSurface(corners, elevation + gap, corners[0].x, corners[0].y,
        cos * slopeX - sin * slopeY, sin * slopeX + cos * slopeY);
    }

    function bodyPlane(card, pose, localZ, spacing) {
      const transform = { ...card, ...pose };
      const points = corners(card).map(p => project(transform, { ...p, z: localZ }));
      const center = project(transform, { x: 0, y: 0, z: localZ });
      const gy = Math.tan(pose.tiltX * radians);
      const gx = -Math.tan(pose.tiltY * radians) / Math.cos(pose.tiltX * radians);
      const sin = Math.sin(card.angle * radians), cos = Math.cos(card.angle * radians);
      return makeSurface(points, center.z + spacing, center.x, center.y, cos * gx - sin * gy, sin * gx + cos * gy);
    }

    function face(card, pose) {
      return bodyPlane(card, pose, 0, clearance);
    }

    function underside(card, pose, thickness) {
      return bodyPlane(card, pose, -thickness, 0);
    }

    // The distance between two planes is affine in XY, so its minimum on
    // their shared footprint is attained at one of the clipped vertices.
    function overlapRise(above, below) {
      const a = above.bounds, b = below.bounds;
      if (a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom) return undefined;
      const intersection = inset(below.points, above.points);
      if (intersection.length < 3) return undefined;
      const area = intersection.reduce((sum, p, i) => sum + cross(intersection[0], p, intersection[(i + 1) % intersection.length]), 0);
      if (area <= .02) return undefined;
      return Math.max(...intersection.map(p => below.heightAt(p) - above.heightAt(p)));
    }

    function underneath(card, supporting, thickness, tiltX, tiltY) {
      const footprint = corners(card).map(p => project({ ...card, elevation: 0, tiltX, tiltY }, { ...p, z: -thickness }));
      const box = bounds(footprint);
      const sin = Math.sin(card.angle * radians), cos = Math.cos(card.angle * radians);
      const inLocal = (p, height, surface) => ({
        x: cos * (p.x - card.x) + sin * (p.y - card.y), y: cos * (p.y - card.y) - sin * (p.x - card.x),
        height, surface, world: p,
      });
      const samples = footprint.map(p => inLocal(p, floor));
      for (const surface of supporting) {
        const b = surface.bounds;
        if (b.left >= box.right || b.right <= box.left || b.top >= box.bottom || b.bottom <= box.top) continue;
        const intersection = inset(footprint, surface.points);
        const area = intersection.reduce((total, a, i) => {
          const b = intersection[(i + 1) % intersection.length];
          return total + (a.x - card.x) * (b.y - card.y) - (a.y - card.y) * (b.x - card.x);
        }, 0);
        if (area > .02) for (const p of intersection) samples.push(inLocal(p, surface.heightAt(p), surface));
      }
      return samples;
    }

    function feasible(samples, height) {
      let polygon = allowedSlopes;
      for (const p of samples) {
        polygon = clip(polygon, slope => height + slope.x * p.x + slope.y * p.y - p.height);
        if (!polygon.length) break;
      }
      return polygon;
    }

    function closestToFlat(polygon) {
      let best = polygon[0];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
        const x = b.x - a.x, y = b.y - a.y;
        const t = Math.max(0, Math.min(1, -(a.x * x + a.y * y) / (x * x + y * y || 1)));
        const p = { x: a.x + x * t, y: a.y + y * t };
        if (p.x * p.x + p.y * p.y < best.x * best.x + best.y * best.y) best = p;
      }
      return best;
    }

    function solveSlope(samples, centre) {
      const highest = Math.max(...samples.map(p => p.height));
      if (highest <= floor + .001) return { x: 0, y: 0 };
      const balance = centre ?? { x: 0, y: 0 };
      const supportingTop = hull(samples.filter(p => highest - p.height <= .001));
      if (supportingTop.length >= 3
        && supportingTop.every((p, i) => cross(p, supportingTop[(i + 1) % supportingTop.length], balance) >= -1e-6)) {
        return { x: 0, y: 0 };
      }
      // Minimise the height under the combined centre of mass.
      if (centre) samples = samples.map(p => ({ ...p, x: p.x - centre.x, y: p.y - centre.y }));
      let low = floor, high = highest;
      let region;
      for (let i = 0; i < 17; i++) {
        const mid = (low + high) / 2;
        const allowed = feasible(samples, mid);
        if (!allowed.length) low = mid;
        else { high = mid; region = allowed; }
      }
      // If the highest patch carries the centre, a level pose already wins.
      return region && highest - high > .001 ? closestToFlat(region) : { x: 0, y: 0 };
    }

    // Leaves keep their printed XY footprint. Fit a height plane to that exact
    // footprint, with the same centre-of-mass test as a rigid card.
    function leafPlane(body, supporting) {
      const samples=underneath(body,supporting,body.depth,0,0);
      const {x:slopeX,y:slopeY}=solveSlope(samples);
      const elevation=body.depth+Math.max(...samples.map(p=>
        p.height-slopeX*(p.x+body.halfX)-slopeY*(p.y+body.halfY)));
      return {elevation,slopeX,slopeY};
    }

    function elevationFor(samples, thickness, tiltX, tiltY) {
      const p = tiltX * radians, r = tiltY * radians;
      const gx = -Math.tan(r) / Math.cos(p), gy = Math.tan(p);
      const elevation = Math.max(...samples.map(s => s.height - gx * s.x - gy * s.y)) + thickness / (Math.cos(p) * Math.cos(r));
      return { elevation, tiltX, tiltY };
    }

    function rest(card, supporting, thickness, load, sample = underneath) {
      let tiltX = 0, tiltY = 0;
      let centre;
      if (load) {
        const x = load.x - card.x, y = load.y - card.y;
        const sin = Math.sin(card.angle * radians), cos = Math.cos(card.angle * radians);
        centre = { x: cos * x + sin * y, y: cos * y - sin * x };
      }
      let samples = sample(card, supporting, thickness, tiltX, tiltY);
      // Rotation shifts both the horizontal projection and the height of the lower face.
      for (let i = 0; i < 5; i++) {
        const slope = solveSlope(samples, centre);
        const pitch = Math.atan(slope.y);
        const nextX = pitch / radians;
        const nextY = Math.atan(-slope.x * Math.cos(pitch)) / radians;
        if (Math.abs(nextX - tiltX) + Math.abs(nextY - tiltY) < .005) break;
        tiltX = nextX; tiltY = nextY;
        samples = sample(card, supporting, thickness, tiltX, tiltY);
      }
      return elevationFor(samples, thickness, tiltX, tiltY);
    }

    function minimum(card, supporting, thickness, tiltX, tiltY) {
      return elevationFor(underneath(card, supporting, thickness, tiltX, tiltY), thickness, tiltX, tiltY).elevation;
    }

    const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

    function hull(points) {
      const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
      if (sorted.length < 2) return sorted;
      function chain(vertices) {
        const edge = [];
        for (const p of vertices) {
          while (edge.length >= 2 && cross(edge.at(-2), edge.at(-1), p) <= 1e-7) edge.pop();
          edge.push(p);
        }
        return edge.slice(0, -1);
      }
      return [...chain(sorted), ...chain(sorted.reverse())];
    }

    function distribute(points, centre) {
      if (points.length < 2) return points.map(p => [p, 1]);
      const a = points[0];
      for (let i = 1; i + 1 < points.length; i++) {
        const b = points[i], c = points[i + 1];
        const total = cross(a, b, c);
        const weights = [cross(b, c, centre), cross(c, a, centre), cross(a, b, centre)].map(area => area / total);
        if (weights.every(weight => weight >= 0)) return [[a, weights[0]], [b, weights[1]], [c, weights[2]]];
      }
      // At a tipping point, put the reaction on the nearest edge of the remaining contacts.
      let best = Infinity, reaction = [];
      for (const [i, from] of points.entries()) {
        const to = points[(i + 1) % points.length];
        const dx = to.x - from.x, dy = to.y - from.y;
        const t = Math.max(0, Math.min(1, ((centre.x - from.x) * dx + (centre.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
        const error = Math.hypot(from.x + t * dx - centre.x, from.y + t * dy - centre.y);
        if (error < best) { best = error; reaction = [[from, 1 - t], [to, t]]; }
      }
      return reaction;
    }

    function reactions(card, pose, supports, depth, centre, sample) {
      const p = pose.tiltX * radians, r = pose.tiltY * radians;
      const base = pose.elevation - depth / (Math.cos(p) * Math.cos(r));
      const gx = -Math.tan(r) / Math.cos(p), gy = Math.tan(p);
      const samples = sample(card, supports, depth, pose.tiltX, pose.tiltY);
      const active = samples.filter(s => base + gx * s.x + gy * s.y - s.height <= .16);
      return distribute(hull(active.map(s => ({ ...s.world, card: s.surface?.card }))), centre);
    }

    // Entries are ordered bottom to top. Keep the original body references
    // in entry.card and entry.below for lookup and load propagation.
    function stack(entries, terrain, canSupport = () => true, payloads = [], extraSupports = () => []) {
      // One synchronous stack evaluation only. Reuse the last intersection
      // samples for identical supports, including the subsequent load pass.
      // New orientations or changed supporting surfaces miss the cache.
      const last = new Map();
      function sample(card, supports, depth, x, y) {
        const prior = last.get(card);
        if (prior && prior.x === x && prior.y === y && prior.depth === depth &&
            prior.supports.length === supports.length &&
            (prior.supports === supports || supports.every((s,i) => s === prior.supports[i]))) return prior.samples;
        const samples = underneath(card,supports,depth,x,y);
        last.set(card,{x,y,depth,supports,samples});
        return samples;
      }
      function solve(loads, previous) {
        const poses = new Map();
        for (const entry of entries) {
          const { card, depth, below, fixedPose, flat } = entry;
          const supports = [...terrain.filter(surface => canSupport(surface,card)), ...extraSupports(card),
            ...below.map(other => poses.get(other).surface)];
          const pose = fixedPose ?? (flat
            ? elevationFor(sample(card,supports,depth,0,0),depth,0,0)
            : rest(card, supports, depth, loads.get(card),sample));
          const old = previous?.get(card);
          const surface = old && old.pose.elevation === pose.elevation &&
            old.pose.tiltX === pose.tiltX && old.pose.tiltY === pose.tiltY
            ? old.surface : { ...face(card, pose), card };
          poses.set(card, { pose, supports, surface });
        }
        return poses;
      }

      let poses = solve(new Map());
      if (!payloads.length && !entries.some(entry => entry.bearing && entry.below.length)) return poses;
      // Sheets distribute their mass through the active contact patches.
      // Evaluate them against each candidate, never the previous frame's height.
      function pressure(solution) {
        let potential=0;
        const forces=[];
        for(const {body,mass,cardsBelow,bases,inclined} of payloads) {
          const faces=cardsBelow.map(card=>solution.get(card)?.surface).filter(Boolean);
          const points=underneath(body,[...bases,...faces],body.depth,0,0);
          const slope=inclined ? solveSlope(points) : {x:0,y:0};
          const atCentre=p=>p.height-slope.x*p.x-slope.y*p.y;
          const height=Math.max(...points.map(atCentre));
          potential+=mass*height;
          const contacts=points.filter(p=>height-atCentre(p)<=.16)
            .map(p=>({...p.world,card:p.surface?.card}));
          for(const [point,share] of distribute(hull(contacts),body)) {
            if(point.card && share>.0001) forces.push({point,mass:mass*share});
          }
        }
        return {potential,forces};
      }
      const energy = (solution,load) => entries.reduce((sum, { card, depth, bearing }) => {
        if (!bearing) return sum;
        const p = solution.get(card).pose;
        return sum + p.elevation - depth * .5 * Math.cos(p.tiltX * radians) * Math.cos(p.tiltY * radians);
      }, load.potential);
      let loadState=pressure(poses);
      let best = poses, lowestEnergy = energy(poses,loadState);
      for (let pass = 0; pass < 3; pass++) {
        const loads = new Map();
        function add(card, mass, x, y) {
          const previous = loads.get(card) ?? { mass: 1, x: card.x, y: card.y };
          const sum = previous.mass + mass;
          loads.set(card, { mass: sum, x: (previous.x * previous.mass + x * mass) / sum,
            y: (previous.y * previous.mass + y * mass) / sum });
        }
        for (const {point,mass} of loadState.forces) add(point.card,mass,point.x,point.y);
        for (let i = entries.length - 1; i >= 0; i--) {
          const { card, bearing, depth, below } = entries[i];
          if (!bearing || !below.length) continue;
          const load = loads.get(card) ?? { mass: 1, x: card.x, y: card.y };
          const { pose, supports } = poses.get(card);
          for (const [point, share] of reactions(card, pose, supports, depth, load, sample)) {
            if (point.card && share > .0001) add(point.card, load.mass * share, point.x, point.y);
          }
        }
        if (!loads.size) break;
        const next = solve(loads,poses);
        loadState=pressure(next);
        const nextEnergy = energy(next,loadState);
        if (nextEnergy < lowestEnergy - .015) {
          lowestEnergy = nextEnergy;
          best = next;
        }
        const stable = entries.every(({ card }) => {
          const a = poses.get(card).pose, b = next.get(card).pose;
          return Math.abs(a.elevation - b.elevation) + Math.abs(a.tiltX - b.tiltX) + Math.abs(a.tiltY - b.tiltY) < .04;
        });
        poses = next;
        if (stable) break;
      }
      return best;
    }

    function carried(card, supports, depth, tiltX, tiltY, clearance, anchor, descentLimit) {
      const floorHeight = minimum(card, [], depth, tiltX, tiltY) + clearance;
      let elevation = Math.max(descentLimit, floorHeight);
      // A change in Z also moves the point on the pointer ray. Probe both the lower
      // placement and the corrected one, retaining the higher safe result at a lip.
      const atFloor = anchor(floorHeight);
      elevation = Math.max(elevation, minimum({ ...card, ...atFloor }, supports, depth, tiltX, tiltY) + clearance);
      for (let i = 0; i < 5; i++) {
        const position = anchor(elevation);
        const safe = minimum({ ...card, ...position }, supports, depth, tiltX, tiltY) + clearance;
        if (safe <= elevation + .005) return { ...position, elevation };
        elevation = safe;
      }
      // Reaching the cap means the ray crossed several successive edges.
      const highest = Math.max(0, ...supports.flatMap(surface => surface.points.map(surface.heightAt)));
      elevation = Math.max(elevation, floorHeight + highest);
      return { ...anchor(elevation), elevation };
    }

    // A pushed card can slide on a raised platform up to the point where its
    // centre of mass would leave its supporting face. The surface is convex.
    function supportedTravel(card, direction, bottom, supports) {
      let reach = 0;
      for (const surface of supports) {
        if (surface.card && surface.card.z >= card.z) continue;
        if (Math.abs(surface.heightAt(card) - bottom) > .12) continue;
        const { points } = surface;
        let exit = Infinity;
        for (let i = 0; i < points.length; i++) {
          const a = points[i], b = points[(i + 1) % points.length];
          const inside = cross(a, b, card);
          if (inside < -1e-7) { exit = 0; break; }
          const outward = (b.y-a.y)*direction.x - (b.x-a.x)*direction.y;
          if (outward > 1e-7) exit = Math.min(exit, inside / outward);
        }
        reach = Math.max(reach, exit);
      }
      return reach;
    }

    function slideCovered(card, supports, depth, elevation, target) {
      const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
      const clears = position => minimum({...card,...position},supports,depth,card.tiltX,card.tiltY) <= elevation + .005;
      function advance(from,to) {
        const steps = Math.min(64,Math.ceil(distance(from,to)/8));
        const at = fraction => ({x:from.x+fraction*(to.x-from.x),y:from.y+fraction*(to.y-from.y)});
        let safe = 0;
        for (let step=1; step<=steps; step++) {
          const fraction = step/steps;
          if (clears(at(fraction))) {
            safe = fraction;
            continue;
          }
          // Stop at the first obstruction. Solving higher along the pointer ray can lift the whole stack.
          let blocked = fraction;
          for (let refinement=0; refinement<6; refinement++) {
            const middle = (safe+blocked)/2;
            if (clears(at(middle))) safe = middle;
            else blocked = middle;
          }
          break;
        }
        return at(safe);
      }
      let placed = advance(card,target);
      if (distance(placed,target) > .005) {
        const alongX = advance(placed,{x:target.x,y:placed.y});
        const alongY = advance(placed,{x:placed.x,y:target.y});
        placed = distance(alongX,target) < distance(alongY,target) ? alongX : alongY;
      }
      return {...placed,elevation};
    }

    return { rectangle, face, underside, overlapRise, rest, minimum, leafPlane, stack, carried, slideCovered, supportedTravel };
  }
};

;
'use strict';

// Default footprint for desk cards. Sheets pass their own half extents.
globalThis.NomadCardRest = globalThis.NomadContactCore.support.create({
  project: globalThis.NomadTableSurface.cardSurfacePoint,
  halfX: 95,
  halfY: 152,
  floor: .10,
  clearance: .10,
});
