(() => {
  'use strict';
  if (globalThis.NomadCollectionBookLayout) return;
  const scale = 190 / 55;
  const bounds = {
    open: [-151, -145, 214, 100.5],
    pages: [-151, -100.5, 142, 100.5],
    closed: [-14.5, -100.5, 142.25, 100.5],
    moving: [-151, -126, 214, 100.5],
  };
  const miniatureScale = .425;
  const miniatureWidth = 44 * miniatureScale;
  const miniatureHeight = 70.4 * miniatureScale;
  const bookLift = 1.95;
  const hingeHeight = 13.4;
  const seatHeight = 11.40;
  const miniatureFace = seatHeight + .62 * miniatureScale;
  const sleeveCrown = 12.54;
  const closedCaseElevation = 27.95;
  const pivots = [-10, 0];
  const rows = [-54, -12, 30, 72];
  const columns = [[-124, -99, -74, -49, -24], [24, 49, 74, 99, 124]];
  const pocketHitHalfWidth = 12.3;
  const pocketHitHalfHeight = 19.5;
  const columnsPerPage = columns[0].length;
  const rowsPerPage = rows.length;
  const slotsPerPage = columnsPerPage * rowsPerPage;
  const pockets = columns.flatMap((page, side) => rows.flatMap(y =>
    page.map(x => ({x, y, side, spreadX:x + pivots[side]}))));
  // The marks sit on the outer part of each leaf. Each hit plane can extend
  // into the adjacent air while its paper and adhesive stay on their own leaf.
  const mounts = [
    ['all',        0, -137,   -139.7, 1, '#b7a888', '#c5b793'],
    ['resource',   0,  -94.5,  -88.1, 3, '#9ea571', '#acb47d'],
    ['bird',       0,  -52,    -36.5, 5, '#94a0a2', '#a4afb0'],
    ['personal',   1,   15,     11.5, 3, '#d39563', '#efb875'],
    ['animal',     1,   42,     26.5, 2, '#b09b85', '#c0aa92'],
    ['technology', 1,   84.5,   78.1, 4, '#c8a171', '#d6b07c'],
    ['substance',  1,  127,    129.7, 1, '#ad9098', '#bfa1a7'],
  ];
  const indexTabs = mounts.map(([id, side, x, hitCenter, foldsBelowTop, color, activeColor]) => ({
    id, side, x, y:-96.5, edge:'top', hitCenter, foldsBelowTop, width:id==='personal' ? 25 : 50.6, color, activeColor,
  }));

  // Shared 24-unit stamp outlines for the canvas texture and the SVG face.
  // Both renderers use the even-odd fill rule to preserve the cutouts.
  const tabIconPaths = Object.freeze({
    personal:'M12 1.5a4.7 4.7 0 1 1 0 9.4a4.7 4.7 0 1 1 0-9.4z M2 22c0-6 4-9.5 10-9.5S22 16 22 22z',
    all: 'M2 2.4h13.6v2H4v12.2H2z M5.2 5.8h13.4v2H7.3v12.1H5.2z M9.2 9.3h11.7q.8 0 .8.8v11.4q0 .8-.8.8H9.2q-.8 0-.8-.8V10.1q0-.8.8-.8z M11.3 12v1.7h7.4V12z',
    resource: 'M21.7 1.7c.5 6.8-1.3 12.7-5.7 15.7-2.9 2-6.2 2.1-8.8.7l-3.4 4-1.8-1.5 3.8-4.1C3.8 12.9 4.7 9.3 7 6.8c3-3.2 8.7-3.9 14.7-5.1z M7.8 15.9c3.5-1.8 7.5-6 10-9.8-4.5 3.2-7.7 5.6-10 9.8z',
    bird: 'M1 12.6l5.7 1.2c2.9-1.6 3.6-6.2 7.4-8.5 2.9-1.7 5.8-.8 6.5 1.9l3.1 1.3-3.4 1.4c-1.2 4.8-4.4 7.3-9.3 7.7l-3.4 3.3-1.5-1 2.2-2.6-3.1.6z M8.4 14.6c3.2-.3 6.3-2.2 7.8-5-2.8 1.3-5.6 3.2-7.8 5z',
    animal: 'M4.2 6.7c1.4-.5 3.2 1 3.7 3.3.5 1.9-.1 3.4-1.5 3.7-1.5.3-3.1-1.1-3.7-3.2-.5-1.8.1-3.4 1.5-3.8z M9.1 2.5c1.6-.2 2.9 1.4 3 3.6.2 2-.6 3.6-2.2 3.7C8.4 10 7 8.5 6.8 6.3c-.2-2.1.7-3.6 2.3-3.8z M16.7 2.8c1.6.3 2.2 2 1.6 4.1-.6 2-2 3.2-3.4 2.8-1.6-.4-2-2.2-1.5-4.1.5-2 1.8-3.2 3.3-2.8z M21 7.5c1.4.7 1.4 2.4.4 4.2-1.1 1.8-2.6 2.6-3.8 1.9-1.3-.7-1.3-2.5-.3-4.2 1-1.6 2.5-2.6 3.7-1.9z M12 11.2c2.4 0 3.1 2.1 4.8 3.7 1.9 1.6 3 3.1 2.3 5-.7 1.9-2.5 2.2-4.6 1.4-1.8-.7-3.2-.7-5.1.1-2.2.8-4 .2-4.5-1.5-.6-2.2 1-3.7 2.7-5.1 1.5-1.4 2.1-3.6 4.4-3.6z',
    technology: 'M9.6 1.7l3.9 2.8-.5 1.5 2.1 1.5c3.9 0 6.2 2.4 6.6 6.1-1.8-1.8-3.7-2.5-5.7-2.2l-2.1-1.5-8.3 11.9c-.4.5-1 .6-1.5.3l-1.5-1.1c-.5-.4-.6-1-.2-1.5l8.7-11.6-1.1-.8-1.4.6-2.2-1.6z',
    substance: 'M15.3 1.1l5.9 4.8-4.5 2.1-4.6-2.1z M10.8 7.1l4.7 2.2-2.8 12.9-5.1-4.6z M17.1 9.3l4.4-2-2.1 10.9-5.1 4.2z M3 8.7l3.7-2.1 2.5 3-2.1 6.6-3-2.1z',
  });

  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const bell = x => Math.exp(-x * x);
  function random(seed) {
    const s = Math.sin(seed * 128.975 + 237.21) * 34487.535;
    return s - Math.floor(s);
  }
  function roundedInset(y, halfHeight, radius) {
    const d = Math.max(0, Math.abs(y) - (halfHeight - radius));
    return radius - Math.sqrt(Math.max(0, radius * radius - d * d));
  }

  // The fore-edge and the two end cuts follow the same perimeter as the face.
  // Each folded section shares a slight trim offset. The leaves inside it have
  // finer, independent variations. Groove depth is well below one millimetre.
  function pagePoint(hand, u, v, height, leaf, bevel = 0) {
    const y0 = (v - 0.5) * 192;
    const near = 2.85 + roundedInset(y0, 96, 1.5);
    const far = 137.15 - roundedInset(y0, 96, 4.4);
    const packet = Math.floor(leaf / 5);
    const k = leaf + (hand > 0 ? 71 : 7);
    const swell = Math.sin(height * Math.PI);
    const trim = (random(packet + hand * 18) - 0.45) * 0.62 + (random(k) - 0.5) * 0.48;
    const wavex = 0.14 * Math.sin(y0 * 0.08 + k * 0.11) + 0.16 * Math.cos(y0 * 0.032 + packet);
    const x0 = near + (far - near) * u;
    const x = x0 + (trim + wavex + swell * 0.4) * u + bevel * (2 * u - 1);
    const endTrim = (random(k + 55) - 0.45) * 0.32 + (random(packet * 7) - 0.5) * 0.68;
    const rag = 0.22 * Math.sin(x0 * 0.13 + packet * 0.65) + 0.16 * Math.sin(x0 * 0.37 + k * 0.15);
    const y = y0 + (endTrim + rag + bevel) * (2 * v - 1);
    const lift = -0.75 * Math.exp(-(x0 - 2.8) / 2.6)
      + 0.47 * bell((x0 - 9) / 5.0)
      + 0.13 * Math.sin(v * 5.3 + hand) * (0.25 + u * u)
      + 0.11 * Math.cos(u * 9 + v * 4) * u;
    const cornerCurl = smooth(.62, 1, u) * smooth(.3, .5, Math.abs(v - .5));
    const deckleWave = 0.46 * Math.sin(x0 * 0.073 + v * 5.1) + 0.28 * Math.sin(x0 * 0.182 + 1.7 * v)
      + 0.14 * Math.cos(x0 * 0.31 + y0 * .12) + cornerCurl * 0.51 * Math.sin(x0 * .11 + hand);
    const z = 4.32 + height * (6.66 + lift) + Math.sin(height * Math.PI) * deckleWave;
    return [hand * x, y, z];
  }

  const foldWeights = Array.from({length:13}, (_,i) => .68 + .65 * random(i + 4));
  const totalWeight = foldWeights.reduce((sum,weight) => sum + weight,0);
  let foldBase = 0;
  const folds = foldWeights.map(weight => {
    const thickness = weight / totalWeight;
    const bottom = foldBase;
    foldBase += thickness;
    return {bottom, top:foldBase, thickness};
  });

  // The mesh, its physical tabs and their pointer targets sample the same
  // stock in millimetres, before applying the model lift and the book pose.
  function paperHeightAt(hand,x,y,fraction = 1) {
    const u = Math.max(0, Math.min(1, (Math.abs(x) - 2.85) / 134.3));
    const v = Math.max(0, Math.min(1, y / 192 + .5));
    return pagePoint(hand,u,v,fraction,25,.035)[2];
  }
  const paperStock = Object.freeze({point:pagePoint, heightAt:paperHeightAt, roundedInset, folds, random});

  // The icon coordinates use the top left of the coloured stock as their
  // origin. The physical tape overlaps the join and ends below the stamp.
  function stickerProfile(spec, active) {
    const width = 17.5;
    const reach = active ? 14 : 12.45;
    const inset = active ? .8 : 2.5;
    const size = 10;
    const icon = {x:(width - size) / 2, y:.95, size, color:'#252a23'};
    const paperFraction = active ? 1 : folds[folds.length - spec.foldsBelowTop].bottom;
    const faceClearance = active ? .36 : .05;
    const localX = spec.x - pivots[spec.side];
    const hand = spec.side ? 1 : -1;
    const inkDepth = reach - icon.y - size / 2;
    const faceZ = paperHeightAt(hand,localX,-spec.y - inset,paperFraction) + faceClearance;
    const inkY = -spec.y + inkDepth;
    const inkZ = paperHeightAt(hand,localX,inkY,paperFraction) + faceClearance;
    const topZ = paperHeightAt(hand,localX,inkY);
    return {
      width, reach, inset, across:0, icon, inkDepth, paperFraction, faceZ, inkZ,
      color:active ? spec.activeColor : spec.color,
      flatOffset:inkZ - topZ,
      glue:active ? {width:14.5, inset:6, reach:1.65, across:0} : null,
    };
  }

  const tabStockHeight = 7.45;
  const selectedTabLift = 0;

  const strapSegments = [20, 5.22, 21.6, 5.61, 21.3, 22.4];
  const strapLength = strapSegments.reduce((total, segment) => total + segment, 0);
  const bendLength = strapSegments[2] + strapSegments[3] + strapSegments[4];
  const studT = .877;
  const capProfile = [
    [.05,.5],[4.7,.5],[5.87,.63],[6.15,.82],[6.3,1.04],[6.23,1.27],[5.99,1.42],
    [5.77,1.44],[5.61,1.36],[5.46,1.41],[5.34,1.64],[4.88,1.91],[4.17,2.18],[3.37,2.39],
    [2.38,2.55],[1.17,2.66],[.01,2.7],
  ];
  const socketProfile = [
    [1.35,-.66],[1.68,-.81],[1.96,-1.10],[2.22,-1.20],[3.25,-1.18],
    [3.72,-.97],[3.91,-.63],[3.62,-.44],[1.35,-.44],
  ];
  const clamp = v => Math.max(0, Math.min(1, v));
  const ease = v => v * v * (3 - 2 * v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const tonguePly = t => .54 * ease(clamp((t - .5) / .18));
  const tongueRelease = progress => ease(clamp(progress / .29));

  // Start at the hand's exact curvature. Keep winding the loose end as
  // the cover swings, then let the wrap around the spine take up the bend.
  function closingTonguePull(progress,grip) {
    return clamp(grip)*(1+.18*(1-progress))*tongueRelease(progress);
  }

  function frontCasePose(progress) {
    const opening = clamp((progress - .12) / .88);
    return {opening, angle:Math.PI * (1 - opening), shift:-10 * ease(opening)};
  }

  function tonguePath(t, release, pull = 0) {
    const lower = lerp(Math.PI / 2, .232, release);
    const upper = lerp(Math.PI, -.042, release);
    // Bend the loose tongue at constant arc length, leaving the snap on
    // a straight section so its two metal pieces move as one rigid fitting.
    const load = Math.max(0,Math.min(1.18,pull));
    const bend = 1.02 * load * (.76 + .24 * load);
    const tangents = [0, 0, lower, lower + bend * strapSegments[2] / bendLength,
      upper + bend * (strapSegments[2] + strapSegments[3]) / bendLength, upper + bend, upper + bend];
    let x = 118.1, z = -.64, remaining = t * strapLength, angle = 0;
    for (const [index, length] of strapSegments.entries()) {
      const distance = Math.min(remaining, length);
      const start = tangents[index], sweep = tangents[index + 1] - start;
      angle = start + sweep * distance / length;
      if (Math.abs(sweep) < .000001) {
        x += distance * Math.cos(angle);
        z += distance * Math.sin(angle);
      } else {
        x += length * (Math.sin(angle) - Math.sin(start)) / sweep;
        z += length * (Math.cos(start) - Math.cos(angle)) / sweep;
      }
      remaining -= distance;
      if (remaining < .0001) break;
    }
    const taper = clamp((t - .62) / .36);
    const round = t > .974 ? 2.05 * (1 - Math.sqrt(Math.max(0, 1 - ((t - .974) / .026) ** 2))) : 0;
    return {x, z, nx:Math.sin(angle), nz:-Math.cos(angle), y:-6.15 - .42 * Math.sin(t * 2.6),
      width:16.95 + 2.45 * ease(taper) - round * 2};
  }

  function bindingPath(t, pose) {
    const rear = .427, round = .151;
    const bandZ = x => .17 - .46 * (1 - ease(clamp((x - 14.8) / 3)));
    let x, z, nx, nz;
    if (t < rear) {
      x = 117 * (1 - t / rear);
      z = bandZ(x);
      nx = 0;
      nz = -1;
    } else if (t <= rear + round) {
      const span = (t - rear) / round;
      const angle = pose.angle * span;
      const radius = hingeHeight - bandZ(0);
      nx = -Math.sin(angle);
      nz = -Math.cos(angle);
      x = radius * nx + pose.shift * span;
      z = hingeHeight + radius * nz;
    } else {
      const distance = 113 * (t - rear - round) / (1 - rear - round);
      const arm = bandZ(distance) - hingeHeight;
      nx = -Math.sin(pose.angle);
      nz = -Math.cos(pose.angle);
      x = pose.shift + distance * nz - arm * nx;
      z = hingeHeight - distance * nx - arm * nz;
    }
    return {x, z, nx, nz, y:-6.3 + .39 * Math.sin(Math.PI * t) + .33 * Math.sin(2 * Math.PI * t),
      width:17.1 + .19 * Math.cos(t * 19)};
  }

  function rectangle({x, y, scale: unit = scale}, [left, top, right, bottom]) {
    return {x:x + left * unit, y:y + top * unit, width:(right - left) * unit, height:(bottom - top) * unit};
  }

  function pocketRects(layout) {
    const unit = layout.scale ?? scale;
    return pockets.map(({spreadX:x, y}, index) => ({
      ...rectangle(layout, [x - miniatureWidth / 2, y - miniatureHeight / 2,
        x + miniatureWidth / 2, y + miniatureHeight / 2]),
      hit:rectangle(layout,[x - pocketHitHalfWidth, y - pocketHitHalfHeight,
        x + pocketHitHalfWidth, y + pocketHitHalfHeight]),
      index, elevation:(layout.elevation ?? 0) + (bookLift + seatHeight) * unit,
      cardElevation:(layout.elevation ?? 0) + (bookLift + miniatureFace) * unit,
      carryElevation:(layout.elevation ?? 0) + (bookLift + seatHeight + (sleeveCrown - seatHeight) * miniatureScale) * unit + .35,
    }));
  }

  function tapeSample(p, high) {
    const low = -.53;
    return {left:p.x + Math.min(low * p.nx, high * p.nx), right:p.x + Math.max(low * p.nx, high * p.nx),
      bottom:p.z + Math.min(low * p.nz, high * p.nz) + bookLift, top:p.z + Math.max(low * p.nz, high * p.nz) + bookLift,
      first:-p.y - p.width * .5025, last:-p.y + p.width * .5025};
  }

  function strapSurfaces(layout, progress = 0, pull = 0) {
    const release = tongueRelease(progress);
    const samples = Array.from({length:81}, (_, i) => {
      const t = i / 80;
      return tapeSample(tonguePath(t, release, pull), .72 + tonguePly(t));
    });
    const stud = tonguePath(studT, release, pull);
    const capOffset = tonguePly(studT);
    const studExtent = [...capProfile.map(([radius, z]) => [radius, z + capOffset]), ...socketProfile];
    const axialBound = (axis, radial, side) => Math[side > 0 ? 'max' : 'min'](
      ...studExtent.map(([radius, z]) => z * axis + side * radius * Math.abs(radial)));
    const hardware = {left:stud.x + axialBound(stud.nx, stud.nz, -1), right:stud.x + axialBound(stud.nx, stud.nz, 1),
      top:stud.z + axialBound(stud.nz, stud.nx, 1) + bookLift,
      bottom:stud.z + axialBound(stud.nz, stud.nx, -1) + bookLift,
      first:-stud.y - 6.3, last:-stud.y + 6.3};
    return tapeSurfaces(layout, 'strap', [...ribbonSegments(samples), hardware]);
  }

  function ribbonSegments(samples) {
    return samples.slice(0,-1).map((p, i) => {
      const q = samples[i + 1];
      return {left:Math.min(p.left,q.left), right:Math.max(p.right,q.right), top:Math.max(p.top,q.top),
        bottom:Math.min(p.bottom,q.bottom), first:Math.min(p.first,q.first), last:Math.max(p.last,q.last)};
    });
  }

  function tapeSurfaces(layout, id, samples) {
    if (!samples.length) return [];
    const unit = layout.scale ?? scale;
    const surfaces = [];
    const start = Math.floor(Math.min(...samples.map(p => p.left)) / 8) * 8;
    const limit = Math.max(...samples.map(p => p.right));
    const offset=layout.binding?.offset ?? globalThis.NomadBookBinding?.current()?.offset ?? 0;
    for (let left = start; left < limit; left += 8) {
      const right = Math.min(left + 8, limit);
      const across = samples.filter(p => p.right >= left - .7 && p.left <= right + .7);
      if (!across.length) continue;
      const first = Math.min(...across.map(p => p.first))-offset;
      const last = Math.max(...across.map(p => p.last))-offset;
      const top = Math.max(...across.map(p => p.top));
      const bottom = Math.min(...across.map(p => p.bottom));
      const begin = Math.max(left, Math.min(...across.map(p => p.left)));
      const end = Math.min(right, Math.max(...across.map(p => p.right)));
      if (end <= begin) continue;
      surfaces.push({...rectangle(layout, [begin, first, end, last]), id:`${id}-${left}`,
        elevation:(layout.elevation ?? 0) + top * unit, bottom:(layout.elevation ?? 0) + bottom * unit, slopeX:0});
    }
    return surfaces;
  }

  function elevationAt(corners, x) {
    const hits = [];
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      if (x + 1e-6 < Math.min(a.x, b.x) || x - 1e-6 > Math.max(a.x, b.x)) continue;
      if (Math.abs(a.x - b.x) < 1e-6) hits.push(a.z, b.z);
      else hits.push(lerp(a.z, b.z, clamp((x - a.x) / (b.x - a.x))));
    }
    return {top:Math.max(...hits), bottom:Math.min(...hits)};
  }

  // The cloth board and its leaf block rotate together. The upper envelope of
  // their XZ cross-sections is a short chain of planar support strips.
  function supportPart(layout, id, extent, pose) {
    const [left, right, yMin, yMax, zMin, zMax] = extent;
    const unit = layout.scale ?? scale;
    const base = layout.elevation ?? 0;
    const sin = Math.sin(pose?.angle ?? 0), cos = Math.cos(pose?.angle ?? 0);
    const corners = [[left, zMin], [left, zMax], [right, zMax], [right, zMin]].map(([x, z]) => {
      if (!pose) return {x, z:z + bookLift};
      const arm = z - hingeHeight;
      return {x:pose.shift + x * cos + arm * sin, z:hingeHeight + bookLift - x * sin + arm * cos};
    });
    const cuts = corners.map(point => point.x).sort((a, b) => a - b)
      .filter((x, index, sorted) => index === 0 || x - sorted[index - 1] >= 1e-6);
    return cuts.slice(0, -1).map((start, index) => {
      const end = cuts[index + 1];
      const first = elevationAt(corners, start), last = elevationAt(corners, end);
      return {...rectangle(layout, [start, yMin, end, yMax]), id:cuts.length > 2 ? `${id}-${index}` : id,
        elevation:base + first.top * unit, bottom:base + Math.min(first.bottom, last.bottom) * unit,
        slopeX:(last.top - first.top) / (end - start)};
    });
  }

  function supportSurfaces(layout, progress = 0, strapPull = 0) {
    const pose = frontCasePose(progress);
    const edge = 1.3 * (1 - ease(clamp(pose.opening / .35)));
    const tape = Array.from({length:85}, (_, i) => tapeSample(bindingPath(i / 84, pose), .72));
    return [
      ...supportPart(layout, 'back-cover', [0, 141, -100, 100, .8, 4.18]),
      ...supportPart(layout, 'back-leaves', [2.85, 137.15, -96, 96, 4.32, 11.4 + edge]),
      ...supportPart(layout, 'back-sleeves', [12, 135, -69, 86, 11.4, 12.42]),
      ...supportPart(layout, 'front-cover', [-141, 0, -100, 100, .8, 4.18], pose),
      // The raised cloth and its stitch sit proud of the front cover when
      // closed. Carry their support with the hinge, including the turn-ins.
      ...supportPart(layout, 'front-shoulder', [-15.5, 0, -100.4, 100.4, -.20, 4.7], pose),
      ...supportPart(layout, 'front-leaves', [-137.15, -2.85, -96, 96, 4.32, 11.4 + edge], pose),
      ...supportPart(layout, 'front-sleeves', [-135, -12, -69, 86, 11.4, 12.42], pose),
      ...tapeSurfaces(layout, 'binding', ribbonSegments(tape).filter(p => p.top > bookLift + .8)),
      ...strapSurfaces(layout, progress, strapPull),
    ];
  }

  globalThis.NomadCollectionBookLayout = Object.freeze({
    scale, columnsPerPage, rowsPerPage, slotsPerPage, slotCount:pockets.length, pocketRects,
    miniatureScale, miniatureWidth, miniatureHeight, closedCaseElevation,
    seatHeight, bookLift, paperStock, pockets, indexTabs, stickerProfile, tabIconPaths, tabStockHeight, selectedTabLift, pageExtent:bounds.pages, pivots,
    strapLength, studT, capProfile, socketProfile, tonguePath, tongueRelease, closingTonguePull, tonguePly, strapSurfaces,
    supportSurfaces, frontCasePose, bindingPath,
    motionFootprint:layout => rectangle(layout, [-154, -126, 216, 101]),
    openBounds:layout => rectangle(layout, bounds.open),
    pageBounds:layout => rectangle(layout, bounds.pages),
    closedBounds:layout => rectangle(layout, bounds.closed),
    movingBounds:layout => rectangle(layout, bounds.moving),
  });
})();
