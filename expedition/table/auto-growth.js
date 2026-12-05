// The caller supplies settled card poses in table coordinates. This module owns no saved data.
export const autoGrowthLimits = Object.freeze({delayMs:650, maxPlants:6, maxCombined:48, neighbourGap:46, clearance:14, sizeFactor:.82});

const offsets = [0, -.29, .29, -.43, .43];
const byId = (a, b) => a.id < b.id ? -1 : Number(a.id > b.id);

function tag(value) {
  let result = 2166136261;
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return result >>> 0;
}

export function worldRectangle({x, y, width, height, yaw = 0}) {
  const angle = yaw * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const extentX = Math.abs(cos) * halfWidth + Math.abs(sin) * halfHeight;
  const extentY = Math.abs(sin) * halfWidth + Math.abs(cos) * halfHeight;
  return {x, y, width, height, yaw, cos, sin, halfWidth, halfHeight,
    left:x - extentX, right:x + extentX, top:y - extentY, bottom:y + extentY};
}

function validRectangle(rect) {
  return rect && [rect.x, rect.y, rect.width, rect.height, rect.yaw ?? 0].every(Number.isFinite)
    && rect.width > 0 && rect.height > 0;
}

function projectionRadius(rect, x, y) {
  return Math.abs(x * rect.cos + y * rect.sin) * rect.halfWidth
    + Math.abs(y * rect.cos - x * rect.sin) * rect.halfHeight;
}

function neighbours(a, b) {
  const {neighbourGap:gap} = autoGrowthLimits;
  if (a.right + gap < b.left || b.right + gap < a.left || a.bottom + gap < b.top || b.bottom + gap < a.top) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const closeOn = (x, y) => Math.abs(dx * x + dy * y) <= projectionRadius(a, x, y) + projectionRadius(b, x, y) + gap;
  return closeOn(a.cos, a.sin) && closeOn(-a.sin, a.cos) && closeOn(b.cos, b.sin) && closeOn(-b.sin, b.cos);
}

function envelope(rectangles) {
  return rectangles.reduce((area, rect) => ({left:Math.min(area.left, rect.left), right:Math.max(area.right, rect.right),
    top:Math.min(area.top, rect.top), bottom:Math.max(area.bottom, rect.bottom)}));
}

function groupsOf(cards) {
  const plants = cards.filter(card => card.cardId && card.resting).sort(byId);
  const checked = new Set();
  const groups = [];
  for (const card of plants) {
    if (checked.has(card)) continue;
    const members = [card];
    checked.add(card);
    for (const member of members) for (const other of plants) {
      if (checked.has(other) || !neighbours(member, other)) continue;
      checked.add(other);
      members.push(other);
    }
    if (members.length > 1) {
      members.sort(byId);
      const key = JSON.stringify(members.map(item => item.id));
      groups.push({key, members, area:envelope(members)});
    }
  }
  return groups;
}

function rectangleDistance(point, rect) {
  const x = point.x - rect.x;
  const y = point.y - rect.y;
  const dx = Math.max(0, Math.abs(x * rect.cos + y * rect.sin) - rect.halfWidth);
  const dy = Math.max(0, Math.abs(y * rect.cos - x * rect.sin) - rect.halfHeight);
  return Math.hypot(dx, dy);
}

function envelopeDistance(point, area) {
  return Math.hypot(Math.max(0, area.left - point.x, point.x - area.right), Math.max(0, area.top - point.y, point.y - area.bottom));
}

// The maximum horizontal radius divided by height is 0.587 for the current GLBs.
function canopy(plant) {
  return .60 * plant.height + 4;
}

function duplicatesManual(area, species, manual) {
  return manual.some(plant => species.includes(plant.cardId) && envelopeDistance(plant, area) <= 100);
}

function safe(plant, rectangles, others) {
  const radius = canopy(plant) + autoGrowthLimits.clearance;
  return !rectangles.some(rect => rectangleDistance(plant, rect) < radius)
    && !others.some(other => Math.hypot(plant.x - other.x, plant.y - other.y) < radius + canopy(other));
}

function sites({left, right, top, bottom}, distance, rotation) {
  const width = right - left;
  const height = bottom - top;
  const midX = left + width / 2;
  const midY = top + height / 2;
  const sides = [
    t => ({x:midX + t * width, y:top - distance}),
    t => ({x:right + distance, y:midY + t * height}),
    t => ({x:midX - t * width, y:bottom + distance}),
    t => ({x:left - distance, y:midY - t * height}),
  ];
  return offsets.flatMap(offset => sides.map((_, i) => sides[(rotation + i) % sides.length](offset)));
}

function prepare({cards, obstacles = [], manual = [], busy = false}) {
  const rows = cards.filter(validRectangle).map(card => ({...worldRectangle(card), id:card.id, cardId:card.cardId,
    resting:card.resting === true})).sort(byId);
  const roots = manual.filter(plant => [plant.x, plant.y, plant.height].every(Number.isFinite) && plant.height > 0).sort(byId);
  const fixed = obstacles.filter(validRectangle).map(worldRectangle);
  return {cards:rows, manual:roots, rectangles:[...rows, ...fixed], busy};
}

function plan({cards, manual, rectangles}, pose) {
  const limit = Math.min(autoGrowthLimits.maxPlants, autoGrowthLimits.maxCombined - manual.length);
  if (limit <= 0) return [];
  const groups = groupsOf(cards);
  const result = [];
  for (const {key, members, area} of groups) {
    const seed = tag(key);
    const species = [...new Set(members.map(card => card.cardId))];
    if (duplicatesManual(area, species, manual)) continue;
    // Lowest instance ID is unique between groups. The hash varies the choice and height with group membership.
    const id = `auto-${members[0].id}-${seed.toString(36)}`;
    const cardId = species[seed % species.length];
    const base = pose({id, cardId, surfaceId:'table', x:0, y:0});
    if (!base || ![base.z, base.yaw, base.height].every(Number.isFinite) || base.height <= 0) continue;
    const height = base.height * autoGrowthLimits.sizeFactor;
    const radius = canopy({height});
    const clearance = radius + autoGrowthLimits.clearance;
    const nearby = groups.filter(group => group.key !== key);
    const occupied = [...manual, ...result.map(entry => entry.plant)];
    for (const location of sites(area, clearance + 11, seed % 4)) {
      const plant = {...base, ...location, id, cardId, height, origin:'auto'};
      if (nearby.some(group => envelopeDistance(plant, group.area) < clearance)
        || !safe(plant, rectangles, occupied)) continue;
      result.push({plant, area, species});
      break;
    }
    if (result.length === limit) break;
  }
  return result;
}

const layoutSignature = ({cards, manual, rectangles, busy}) => JSON.stringify([
  busy,
  cards.map(({id, cardId, resting}) => [id, cardId, resting]),
  rectangles.map(({x, y, width, height, yaw}) => [x, y, width, height, yaw]),
  manual.map(({id, cardId, x, y, height}) => [id, cardId, x, y, height]),
]);

function samePlacement(a, b) {
  return a.id === b.id && a.cardId === b.cardId && a.x === b.x && a.y === b.y && a.z === b.z
    && a.height === b.height && a.yaw === b.yaw;
}

export function createAutoGrowth({pose, onChange = () => {}, setTimer = setTimeout, clearTimer = clearTimeout}) {
  let pending;
  let priorSignature;
  let entries = [];
  let visible = [];
  let disposed = false;

  function emit(next) {
    if (visible.length === next.length && next.every((plant, i) => samePlacement(plant, visible[i]))) return;
    visible = next;
    onChange(visible);
  }

  function update(snapshot) {
    if (disposed) return;
    const latest = prepare(snapshot);
    const signature = layoutSignature(latest);
    if (signature === priorSignature) return;
    priorSignature = signature;
    if (pending !== undefined) clearTimer(pending);
    pending = undefined;
    const remaining = Math.max(0, autoGrowthLimits.maxCombined - latest.manual.length);
    const safeEntries = entries.filter(({plant, area, species}) => safe(plant, latest.rectangles, latest.manual)
      && !duplicatesManual(area, species, latest.manual)).slice(0, remaining);
    // Keep only the retained entries so they cannot reappear midway through a move.
    entries = safeEntries;
    emit(entries.map(({plant}) => plant));
    if (latest.busy) return;
    if (!remaining || latest.cards.filter(card => card.cardId && card.resting).length < 2) {
      entries = [];
      emit([]);
      return;
    }
    pending = setTimer(() => {
      pending = undefined;
      entries = plan(latest, pose);
      emit(entries.map(({plant}) => plant));
    }, autoGrowthLimits.delayMs);
  }

  function dispose() {
    if (pending !== undefined) clearTimer(pending);
    pending = undefined;
    disposed = true;
    entries = [];
    emit([]);
  }

  return {update, layout:() => visible, dispose};
}

// UI rectangles and projection are viewport CSS pixels. Culling here never changes the world layout.
export function autoPlantClearsUI(plant, toScreen, uiRects) {
  if (!uiRects.length) return true;
  const radius = canopy(plant);
  const points = [];
  for (const z of [plant.z, plant.z + plant.height]) for (const x of [plant.x - radius, plant.x + radius]) {
    for (const y of [plant.y - radius, plant.y + radius]) points.push(toScreen({x, y}, z));
  }
  if (points.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) return false;
  const left = Math.min(...points.map(p => p.x));
  const right = Math.max(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y));
  const bottom = Math.max(...points.map(p => p.y));
  return !uiRects.some(ui => left < ui.right + 6 && right > ui.left - 6 && top < ui.bottom + 6 && bottom > ui.top - 6);
}
