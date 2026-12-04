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
  const miniatureScale = .475;
  const miniatureWidth = 44 * miniatureScale;
  const miniatureHeight = 70.4 * miniatureScale;
  const bookLift = 1.95;
  const hingeHeight = 13.4;
  const seatHeight = 11.40;
  const miniatureFace = seatHeight + .62 * miniatureScale;
  const sleeveCrown = 12.54;
  const closedCaseElevation = 27.95;
  const pivots = [-10, 0];
  const rows = [-50.5, -11, 28.5, 68];
  const columns = [[-124,-91,-58,-25], [24,57,90,123]];
  const pockets = columns.flatMap((page, side) => rows.flatMap(y =>
    page.map(x => ({x, y, side, spreadX:x + pivots[side]}))));
  // Mounts stay in the original positions. Paper and tape are measured from
  // the leaf edge in millimetres, independently of the full touch targets.
  const indexTabs = [
    {id:'all', edge:'right', side:1, x:137, y:-80, width:34, reach:47, color:'#b6a584', activeColor:'#efd291'},
    {id:'resource', edge:'top', side:0, x:-113, y:-96.5, width:61, reach:27, color:'#849b75', activeColor:'#accc90'},
    {id:'bird', edge:'top', side:0, x:-46, y:-96.5, width:61, reach:27, color:'#91a5a9', activeColor:'#bcdbd5'},
    {id:'animal', edge:'right', side:1, x:137, y:88, width:34, reach:47, color:'#b4a08e', activeColor:'#e4c4a4'},
    {id:'technology', edge:'top', side:1, x:35, y:-96.5, width:62, reach:27, color:'#baa189', activeColor:'#ecc09b'},
    {id:'substance', edge:'top', side:1, x:103, y:-96.5, width:62, reach:27, color:'#aa9da8', activeColor:'#ddc6d4'},
  ];
  const tabTypeface = {family:'Oswald', weight:520, desktopSize:11.4, compactSize:13.0};
  const tabMeasurements = new Map();
  let typeContext;

  function measureTabWord(label, language) {
    const text = String(label || '').trim().replace(/\s+/gu,' ').toLocaleLowerCase(language || 'ru');
    const {family, weight} = tabTypeface;
    const fontLoaded = document.fonts?.check(weight + ' 16px ' + family, text || 'a') ?? false;
    const key = JSON.stringify([text, fontLoaded]);
    if (tabMeasurements.has(key)) return tabMeasurements.get(key);
    typeContext ??= document.createElement('canvas').getContext('2d');
    const em = 256;
    typeContext.font = weight + ' ' + em + 'px ' + family + ', "Arial Narrow", sans-serif';
    typeContext.textAlign = 'left';
    typeContext.textBaseline = 'alphabetic';
    const m = typeContext.measureText(text);
    const word = {
      text, fontLoaded, advance:m.width/em,
      left:(m.actualBoundingBoxLeft ?? 0)/em, right:(m.actualBoundingBoxRight ?? m.width)/em,
      ascent:(m.actualBoundingBoxAscent ?? em*.72)/em, descent:(m.actualBoundingBoxDescent ?? em*.12)/em,
    };
    tabMeasurements.set(key,word);
    return word;
  }

  // Canvas and SVG use the same alphabetic baseline and natural advance.
  // The tighter inactive profile sets the common type size for both states.
  function stickerProfile(spec, active, {label='', language='ru', compact=false} = {}) {
    const word = measureTabWord(label,language);
    const side = spec.edge === 'right';
    const target = compact ? tabTypeface.compactSize : tabTypeface.desktopSize;
    const padX = 2.9, padY = 1.5;
    const inkSpan = word.left + word.right;
    const measure = Math.max(.01, word.advance, inkSpan);

    // The upper sheet can mask the buried part of a tab at a 44-degree orbit.
    const seat = tabStockHeight + (side ? 0 : 1.5) + .27;
    const hidden = Math.max(0, seatHeight - seat) * Math.tan(44 * Math.PI / 180) + .25;
    // The limit runs along the line of type. Descenders and accents get
    // extra stock across the line, so they never reduce the type size.
    const lengthLimit = side ? spec.reach - .7 : spec.width - 1.2;
    const horizontalMargins = 2 * padX + (side ? hidden : 0);
    const size = Math.min(target, (lengthLimit - horizontalMargins) / measure);
    const stockLength = Math.min(lengthLimit,
      Math.max(side ? 18.5 : 23, target * measure + horizontalMargins));
    const glyphHeight = word.ascent + word.descent;
    const requiredHeight = size * glyphHeight + 2 * padY;
    const standardReach = Math.min(16.4, Math.max(13.4, target * glyphHeight + 2 * padY + hidden));
    const idleReach = side ? stockLength : Math.max(standardReach, requiredHeight + hidden);
    const width = side
      ? Math.max(active ? 21.5 : 16.5, requiredHeight)
      : stockLength;
    const inset = side ? 2.2 : (active ? 2.9 : .9);
    // Leave a little more exposed stock above the idle label. The printed
    // baseline stays in the same place relative to the edge of the book.
    const outerMargin = !active && !side ? 1.15 : 0;
    const glue = side
      ? {width:spec.id === 'animal' ? 8 : 13, inset:7.5, reach:1.2, across:spec.id === 'animal' ? -2.5 : 0}
      : {width:width * .66, inset:8, reach:1.3, across:0};

    const activeReach = side
      ? Math.min(lengthLimit, idleReach + 2)
      : Math.max(Math.min(19.5, idleReach + 4), requiredHeight + glue.reach);
    const reach = active ? activeReach : idleReach + outerMargin;
    const faceWidth = side ? reach + inset : width;
    const faceHeight = side ? width : reach + inset;
    const near = active ? glue.reach : hidden;
    const safeLeft = side ? inset + near + padX : padX;
    const safeRight = faceWidth - padX;
    const safeTop = padY + outerMargin;
    const safeBottom = side ? faceHeight - padY : reach - near - padY;
    const ascent = word.ascent * size, descent = word.descent * size;
    const inkLeft = (safeLeft + safeRight - inkSpan * size) / 2;
    const inkRight = inkLeft + inkSpan * size;
    const inkTop = (safeTop + safeBottom - ascent - descent) / 2;
    const inkBottom = inkTop + ascent + descent;
    const inkDepth = side ? (inkLeft + inkRight) / 2 - inset : reach - (inkTop + inkBottom) / 2;
    return {
      width, inset, reach, inkDepth, color: active ? spec.activeColor : spec.color, glue: active ? glue : null,
      type: {
        text:word.text, family:tabTypeface.family, weight:tabTypeface.weight, fontLoaded:word.fontLoaded,
        size, x:inkLeft + word.left * size, baseline:inkTop + ascent, ascent, descent,
        width:faceWidth, height:faceHeight, inkLeft, inkRight, inkTop, inkBottom,
        paddingX:padX, paddingY:padY, maskedDepth:near,
      },
    };
  }
  const tabStockHeight = 7.45;
  const selectedTabLift = 0;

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

  function frontCasePose(progress) {
    const opening = clamp((progress - .12) / .88);
    return {opening, angle:Math.PI * (1 - opening), shift:-10 * ease(opening)};
  }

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

  function strapSurfaces(layout, progress = 0) {
    const release = tongueRelease(progress);
    const samples = Array.from({length:81}, (_, i) => {
      const t = i / 80;
      return tapeSample(tonguePath(t, release), .72 + tonguePly(t));
    });
    const stud = tonguePath(studT, release);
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
    for (let left = start; left < limit; left += 8) {
      const right = Math.min(left + 8, limit);
      const across = samples.filter(p => p.right >= left - .7 && p.left <= right + .7);
      if (!across.length) continue;
      const first = Math.min(...across.map(p => p.first));
      const last = Math.max(...across.map(p => p.last));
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

  function supportSurfaces(layout, progress = 0) {
    const pose = frontCasePose(progress);
    const edge = 1.3 * (1 - ease(clamp(pose.opening / .35)));
    const tape = Array.from({length:85}, (_, i) => tapeSample(bindingPath(i / 84, pose), .72));
    return [
      ...supportPart(layout, 'back-cover', [0, 141, -100, 100, .8, 4.18]),
      ...supportPart(layout, 'back-leaves', [2.85, 137.15, -96, 96, 4.32, 11.4 + edge]),
      ...supportPart(layout, 'back-sleeves', [12, 135, -69, 86, 11.4, 12.42]),
      ...supportPart(layout, 'front-cover', [-141, 0, -100, 100, .8, 4.18], pose),
      ...supportPart(layout, 'front-leaves', [-137.15, -2.85, -96, 96, 4.32, 11.4 + edge], pose),
      ...supportPart(layout, 'front-sleeves', [-135, -12, -69, 86, 11.4, 12.42], pose),
      ...tapeSurfaces(layout, 'binding', ribbonSegments(tape).filter(p => p.top > bookLift + .8)),
      ...strapSurfaces(layout, progress),
    ];
  }

  globalThis.NomadCollectionBookLayout = Object.freeze({
    scale, slotCount:pockets.length, pocketRects, miniatureScale, miniatureWidth, miniatureHeight, closedCaseElevation,
    seatHeight, pockets, indexTabs, stickerProfile, tabStockHeight, selectedTabLift, pageExtent:bounds.pages, pivots,
    strapLength, studT, capProfile, socketProfile, tonguePath, tongueRelease, tonguePly, strapSurfaces,
    supportSurfaces, frontCasePose, bindingPath,
    motionFootprint:layout => rectangle(layout, [-154, -126, 216, 101]),
    openBounds:layout => rectangle(layout, bounds.open),
    pageBounds:layout => rectangle(layout, bounds.pages),
    closedBounds:layout => rectangle(layout, bounds.closed),
    movingBounds:layout => rectangle(layout, bounds.moving),
  });
})();
