(() => {
  'use strict';
  if (globalThis.NomadCollectionBookLayout) return;
  const scale = 190 / 55;
  const bounds = {
    open: [-151, -100.5, 214, 100.5],
    pages: [-151, -100.5, 142, 100.5],
    closed: [-14.5, -100.5, 142.25, 100.5],
    moving: [-151, -100.5, 214, 100.5],
  };
  const miniatureScale = .52;
  const miniatureWidth = 44 * miniatureScale;
  const miniatureHeight = 70.4 * miniatureScale;
  const seatHeight = 11.40;
  const miniatureFace = seatHeight + .62 * miniatureScale;
  const closedCaseElevation = 27.95;
  const pivots = [-10, 0];
  const rows = [-64.5, -21.5, 21.5, 64.5];
  const columns = [[-124,-91,-58,-25], [24,57,90,123]];
  const pockets = columns.flatMap((page, side) => rows.flatMap(y =>
    page.map(x => ({x, y, side, spreadX:x + pivots[side]}))));

  const strapSegments = [20, 5.22, 21.6, 5.61, 43.7];
  const strapLength = strapSegments.reduce((total, segment) => total + segment, 0);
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

  function tonguePath(t, release) {
    const lower = lerp(Math.PI / 2, .232, release);
    const upper = lerp(Math.PI, -.042, release);
    const tangents = [0, 0, lower, lower, upper, upper];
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

  function rectangle({x, y, scale: unit = scale}, [left, top, right, bottom]) {
    return {x:x + left * unit, y:y + top * unit, width:(right - left) * unit, height:(bottom - top) * unit};
  }

  function pocketRects(layout) {
    const unit = layout.scale ?? scale;
    return pockets.map(({spreadX:x, y}, index) => ({
      ...rectangle(layout, [x - miniatureWidth / 2, y - miniatureHeight / 2,
        x + miniatureWidth / 2, y + miniatureHeight / 2]),
      index, elevation:13.35 * unit, cardElevation:(layout.elevation ?? 0) + (1.95 + miniatureFace) * unit,
    }));
  }

  function strapSurfaces(layout, progress = 0) {
    const unit = layout.scale ?? scale;
    const release = tongueRelease(progress);
    const edge = progress === 0 ? 92 : bounds.pages[2];
    const sample = t => {
      const p = tonguePath(t, release);
      const h = .72 + tonguePly(t);
      const top = p.z + Math.max(-.53 * p.nz, h * p.nz);
      const bottom = p.z + Math.min(-.53 * p.nz, h * p.nz);
      return {left:p.x + Math.min(-.53 * p.nx, h * p.nx),
        right:p.x + Math.max(-.53 * p.nx, h * p.nx),
        bottom:bottom + 1.95, top:top + 1.95, first:-p.y - p.width / 2, last:-p.y + p.width / 2};
    };
    const samples = Array.from({length:81}, (_, i) => sample(i / 80));
    const stud = tonguePath(studT, release);
    const capOffset = tonguePly(studT);
    const studFacing = stud.nz >= 0 ? (2.7 + capOffset) * stud.nz : -1.20 * stud.nz;
    const studBottom = Math.min(
      ...capProfile.map(([radius, z]) => (z + capOffset) * stud.nz - radius * Math.abs(stud.nx)),
      ...socketProfile.map(([radius, z]) => z * stud.nz - radius * Math.abs(stud.nx)),
    );
    samples.push({left:stud.x - 6.3, right:stud.x + 6.3, top:stud.z + studFacing + 1.95,
      bottom:stud.z + studBottom + 1.95,
      first:-stud.y - 6.3, last:-stud.y + 6.3});
    const exposed = progress === 0 ? samples.filter(p => p.top > closedCaseElevation) : samples;
    const limit = Math.max(...exposed.map(p => p.right));
    const surfaces = [];
    for (let left = edge; left < limit; left += 8) {
      const right = Math.min(left + 8, limit);
      const across = exposed.filter(p => p.right >= left - .7 && p.left <= right + .7);
      if (!across.length) continue;
      const first = Math.min(...across.map(p => p.first));
      const last = Math.max(...across.map(p => p.last));
      const top = Math.max(...across.map(p => p.top));
      const bottom = Math.min(...across.map(p => p.bottom));
      surfaces.push({...rectangle(layout, [left, first, right, last]),
        elevation:(layout.elevation ?? 0) + top * unit, bottom:(layout.elevation ?? 0) + bottom * unit});
    }
    return surfaces;
  }

  globalThis.NomadCollectionBookLayout = Object.freeze({
    scale, slotCount:pockets.length, pocketRects, miniatureScale, miniatureWidth, miniatureHeight, closedCaseElevation,
    seatHeight, pockets, strapLength, studT, capProfile, socketProfile, tonguePath, tongueRelease, tonguePly, strapSurfaces,
    openBounds:layout => rectangle(layout, bounds.open),
    pageBounds:layout => rectangle(layout, bounds.pages),
    closedBounds:layout => rectangle(layout, bounds.closed),
    movingBounds:layout => rectangle(layout, bounds.moving),
  });
})();
