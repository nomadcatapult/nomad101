const STEP = 5;
const EPSILON = 1e-6;

const add = (a, b, scale = 1) => ({x: a.x + b.x * scale, y: a.y + b.y * scale});
const delta = (a, b) => ({x: a.x - b.x, y: a.y - b.y});
const length = ({x, y}) => Math.hypot(x, y);
const distance = (a, b) => length(delta(a, b));
const mix = (a, b, t) => add(a, delta(b, a), t);

function frame({x, y, width, height, angle}) {
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const rotate = ({x, y}) => ({x: x * cos - y * sin, y: x * sin + y * cos});
  return {
    halfWidth: width / 2,
    halfHeight: height / 2,
    rotate,
    world: point => add({x, y}, rotate(point)),
    local: point => ({
      x: (point.x - x) * cos + (point.y - y) * sin,
      y: -(point.x - x) * sin + (point.y - y) * cos,
    }),
  };
}

// Clip a segment against the open interior, allowing tangency at a route vertex.
function crosses(a, b, box, padding = 0) {
  const from = box.local(a);
  const to = box.local(b);
  const axes = [
    [from.x, to.x - from.x, box.halfWidth + padding - EPSILON],
    [from.y, to.y - from.y, box.halfHeight + padding - EPSILON],
  ];
  let enter = 0;
  let exit = 1;
  for (const [start, travel, limit] of axes) {
    if (Math.abs(travel) < EPSILON) {
      if (Math.abs(start) >= limit) return false;
      continue;
    }
    const a = (-limit - start) / travel;
    const b = (limit - start) / travel;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter >= exit) return false;
  }
  return true;
}

function corners(box, padding) {
  const x = box.halfWidth + padding;
  const y = box.halfHeight + padding;
  return [box.world({x, y}), box.world({x: -x, y}), box.world({x: -x, y: -y}), box.world({x, y: -y})];
}

function detour(from, to, obstacles, padding) {
  const clear = (a, b) => !obstacles.some(box => crosses(a, b, box, padding));
  if (clear(from, to)) return [from, to];

  // With two rectangles, a shortest unobstructed route can only bend at their corners.
  const nodes = [from, to, ...obstacles.flatMap(box => corners(box, padding))];
  const costs = nodes.map((_, index) => index === 0 ? 0 : Infinity);
  const parent = [];
  const visited = new Set();
  while (!visited.has(1)) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited.has(i) && costs[i] < (costs[current] ?? Infinity)) current = i;
    }
    if (current < 0) return null;
    visited.add(current);
    for (let i = 0; i < nodes.length; i++) {
      if (visited.has(i)) continue;
      const estimate = costs[current] + distance(nodes[current], nodes[i]);
      if (estimate < costs[i] && clear(nodes[current], nodes[i])) {
        costs[i] = estimate;
        parent[i] = current;
      }
    }
  }
  const route = [to];
  for (let i = parent[1]; i !== undefined; i = parent[i]) route.push(nodes[i]);
  return route.reverse();
}

function roundCorners(route, radius) {
  const path = [route[0]];
  for (let i = 1; i < route.length - 1; i++) {
    const point = route[i];
    const before = route[i - 1];
    const after = route[i + 1];
    const incoming = distance(point, before);
    const outgoing = distance(point, after);
    const trim = Math.min(radius, incoming * (i===1 ? .72 : .48), outgoing * (i===route.length-2 ? .72 : .48));
    if (trim < EPSILON) {
      path.push(point);
      continue;
    }
    const a = mix(point, before, trim / incoming);
    const b = mix(point, after, trim / outgoing);
    const steps = Math.max(3, Math.ceil(trim/2));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      path.push(mix(mix(a, point, t), mix(point, b, t), t));
    }
  }
  path.push(route.at(-1));
  return path;
}

function seedPhase(seed) {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return (hash >>> 0) / 2 ** 32 * (2 * Math.PI);
}

function sample(path, phase, amplitude) {
  const arc = [0];
  for (let i = 1; i < path.length; i++) arc.push(arc.at(-1) + distance(path[i - 1], path[i]));
  const total = arc.at(-1);
  const first = Math.min(STEP, arc[1], total / 3);
  const last = total - Math.min(STEP, total - arc.at(-2), total / 3);
  const count = Math.max(1, Math.round((last - first) / STEP));
  const stations = Array.from({length: count + 1}, (_, j) => first + (last - first) * j / count);
  const points = [path[0]];
  let i = 1;
  for (const along of stations) {
    while (arc[i] < along) i++;
    const span = arc[i] - arc[i - 1];
    points.push(mix(path[i - 1], path[i], (along - arc[i - 1]) / span));
  }
  points.push(path.at(-1));
  const wavy = [...points];
  for (let j = 1; j < points.length - 1; j++) {
    const along = stations[j - 1];
    const direction = delta(points[j + 1], points[j - 1]);
    const span = length(direction);
    if (span < EPSILON) continue;
    const taper = Math.min(1, Math.max(0, (Math.min(along, total - along) - 7) / 30));
    const wave = Math.sin(along / 47 + phase) + 0.29 * Math.sin(along / 20 - 2 * phase);
    wavy[j] = add(points[j], {x: -direction.y, y: direction.x}, amplitude * taper ** 2 * wave / span);
  }
  // A wave shortens the inner arc of a bend. Re-space those chords by
  // travelled length while retaining both perpendicular end tangents.
  if (amplitude && wavy.some((point,i)=>i && Math.abs(distance(point,wavy[i-1])-STEP)>1))
    return sample(wavy,phase,0);
  return {points: wavy, distance: total};
}

function routeTo(start, direction, end, normal, obstacles, phase, approach=normal) {
  const [card, sheet] = obstacles;
  // The last unit of rope is inside the paper so that it meets the top surface.
  const edge = add(end, normal);
  if (crosses(edge, end, card)) return null;
  const isClear = (point, index, points) => {
    if (index === 0) return true;
    const prior = points[index - 1];
    if (crosses(prior, point, card)) return false;
    if (index < points.length - 1) return !crosses(prior, point, sheet);
    const approach = delta(prior, edge);
    return approach.x * normal.x + approach.y * normal.y >= -EPSILON;
  };
  for (const padding of [28, 14, 8, 3, 1, 0.25, 0.05]) {
    const lead = padding + Math.min(2, padding / 2);
    const departure = add(start, direction, padding>=8 ? lead+18 : lead);
    const arrival = add(edge, approach, lead);
    if (crosses(start, departure, sheet) || crosses(arrival, end, card)) continue;
    const middle = detour(departure, arrival, obstacles, padding);
    if (!middle) continue;
    const route = [start, ...middle, end];
    const path = roundCorners(route, padding<8 ? padding*1.2 : Math.min(48, padding * 3.4));
    for (const amplitude of [Math.min(10, padding * 0.54), 0]) {
      const result = sample(path, phase, amplitude);
      if (result.points.every(isClear)) return result;
    }
    if (padding <= 1) {
      // Keep the curve's knots in narrow gaps where a five-unit chord can cut a corner.
      const points = [path[0]];
      let arc = 0;
      for (let i = 1; i < path.length; i++) {
        const span = distance(path[i - 1], path[i]);
        const steps = Math.ceil(span / STEP);
        for (let j = 1; j <= steps; j++) points.push(mix(path[i - 1], path[i], j / steps));
        arc += span;
      }
      if (points.every(isClear)) return {points, distance: arc};
    }
  }
  return null;
}

// A single coordinate along the open U, clockwise from the lower left.
// The knot stays under the printed title. Only the exterior of the ray is visible.
export function titleExit(start, sheet, previous) {
  const box=frame(sheet), w=box.halfWidth, h=box.halfHeight;
  const knot=sheet.knot ?? {x:0,y:-h+Math.min(32,h)};
  const {x,y}=delta(box.local(start),knot);
  const top=y<0 ? (-h-knot.y)/y : Infinity;
  const side=x===0 ? Infinity : ((x<0 ? -w : w)-knot.x)/x;
  const bottom=y>0 ? (h-knot.y)/y : Infinity;
  if(top<=side && Number.isFinite(top)) return h*2+w+knot.x+top*x;
  if(bottom<side) {
    // While the card runs below the tabs, keep the same corner until
    // the line of sight clears the opposite side of the bottom edge.
    const left=previous==='left' || (previous!=='right' && x<0);
    return left ? 0 : 4*h+2*w;
  }
  const depth=h+knot.y+(Number.isFinite(side)?side*y:0);
  return x<0 ? 2*h-depth : 2*h+2*w+depth;
}

export function tetherPath({start,direction,card,sheet,seed='',previous,covered,exit}) {
  const cardFrame=frame(card), box=frame(sheet);
  const w=box.halfWidth,h=box.halfHeight;
  const cursor=exit ?? titleExit(start,sheet,previous);
  const phase=seedPhase(seed);
  const obstacles=[cardFrame,box];
  function at(position) {
    const u=position-2*h;
    const side=u<0?'left':u>2*w?'right':'top';
    const point=side==='top'?{x:Math.max(1-w,Math.min(w-1,u-w)),y:1-h}:
      {x:side==='left'?1-w:w-1,y:Math.max(1-h,Math.min(h-9,(u<0?-u:u-2*w)-h))};
    const normal=side==='top'?{x:0,y:-1}:{x:side==='left'?-1:1,y:0};
    // Swing the incoming tangent through the diagonal before the contact
    // crosses a corner. A hard normal change would flick the last bend.
    const cornerBlend=d=>Math.max(0,1-Math.abs(d)/Math.min(42,w,h))**2;
    const approach=side==='top'
      ? {x:cornerBlend(u-2*w)-cornerBlend(u),y:-1}
      : {x:normal.x,y:-cornerBlend(u<0?u:u-2*w)};
    const end=box.world(point);
    if(covered?.(end))return;
    const route=routeTo(start,direction,end,box.rotate(normal),obstacles,phase,box.rotate(approach));
    if(route)return {points:route.points,side};
  }
  if(crosses(start,start,box))return {points:[],side:null};
  const direct=at(cursor);
  if(direct)return direct;
  // A board or the card itself may mask the exact exit. Search outwards,
  // never using the bottom edge or drawing a chord across the page.
  const limit=4*h+2*w;
  for(let i=1;i<=24;i++)for(const sign of [-1,1]){
    const u=cursor+sign*i*limit/24;
    if(u<0 || u>limit)continue;
    const route=at(u);
    if(route)return route;
  }
  return {points:[],side:null};
}
