/* Millimetres, XY spread, positive Z towards the reader. The front carries the left half. */

import './collection-book-layout.js?v=book-motion1';
import {makeSticker} from './collection-book-stickers.js';

export function create(THREE, materials, lowMemory = false) {
  const {pockets, miniatureScale, miniatureWidth, miniatureHeight, seatHeight} = globalThis.NomadCollectionBookLayout;
  const left = new THREE.Group();
  const right = new THREE.Group();
  left.name = 'left-folio-block';
  right.name = 'right-folio-block';
  const slots = [];
  const changingDetail = {rest:[], motion:[]};

  const tint = hex => new THREE.Color(hex);
  const thread = new THREE.MeshStandardMaterial({ color: 0xaf976d, roughness: 1 });
  const crease = new THREE.MeshStandardMaterial({ color: 0x766347, roughness: 1 });
  const frontPaper = materials.paper.clone();
  frontPaper.vertexColors = true;
  const gum = materials.liner.clone();
  gum.color.multiply(tint(0xece3cf));

  function mesh(group, name, geometry, material) {
    const object = new THREE.Mesh(geometry, material);
    object.name = name;
    object.castShadow = true;
    object.receiveShadow = true;
    group.add(object);
    return object;
  }

  // A sampled surface keeps grain, folds and cut edges in the same coordinates.
  function surface(columns, rows, sample, flip = false) {
    const positions = [], uvs = [], colors = [], indices = [];
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const [x, y, z, color] = sample(u, v);
        positions.push(x, y, z);
        uvs.push(u, v);
        if (color) colors.push(color.r, color.g, color.b);
        if (col === columns || row === rows) continue;
        const a = row * (columns + 1) + col;
        const b = a + 1, c = a + columns + 1, d = c + 1;
        if (flip) indices.push(a, d, b, a, c, d);
        else indices.push(a, b, d, a, d, c);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (colors.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const bell = x => Math.exp(-x * x);
  function random(seed) {
    const s = Math.sin(seed * 128.975 + 237.21) * 34487.535;
    return s - Math.floor(s);
  }
  // Move points towards the ends of a grid, where the page corners turn.
  const eased = t => (1 - Math.cos(Math.PI * t)) * 0.5;

  // A cut through the gatherings shows long fibre tears, like grain running
  // under a blade. The thin scores wander together locally, then lose their
  // tracks. Broader bands survive mipmapping when the book is seen on a table.
  function makeCutStock() {
    const width = 512, height = 128;
    const bytes = new Uint8Array(width * height * 4);
    let seed = 247947;
    function grit() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296 - 0.5;
    }
    for (let x = 0; x < width; x++) {
      const phase = x / width * Math.PI * 2;
      const broadWave = 0.12 * Math.sin(phase * 2 + 0.4) + 0.05 * Math.sin(phase * 7);
      const wrinkle = 0.045 * Math.sin(phase * 17) + 0.017 * Math.cos(phase * 31);
      for (let y = 0; y < height; y++) {
        const t = y / height;
        const bent = t * 9.1 + broadWave * Math.sin(t * 4 + 0.3) + wrinkle;
        const lamina = bent * 2.9 + 0.33 * Math.sin(bent * 2.1 + phase * 3) + 0.04 * Math.sin(phase * 29);
        const fraction = lamina - Math.floor(lamina);
        const cut = Math.exp(-Math.pow((fraction - 0.27) / 0.105, 2));
        const shaving = Math.exp(-Math.pow((fraction - 0.46) / 0.15, 2));
        const stripe = 0.75 + 0.25 * Math.cos(phase * 7 - bent);
        const band = 0.09 * Math.sin(bent * 4.1) + 0.045 * Math.cos(bent * 5.8 + .9);
        const pores = grit();
        const value = 1 + band + (0.12 * shaving - 0.25 * cut) * stripe
          + 0.028 * Math.sin(phase * 23 + lamina * 3) + 0.075 * pores;
        const offset = (y * width + x) * 4;
        bytes[offset] = Math.round(177 * value + 4 * pores);
        bytes[offset + 1] = Math.round(137 * value + 2 * pores);
        bytes[offset + 2] = Math.round(96 * value);
        bytes[offset + 3] = 255;
      }
    }
    const map = new THREE.DataTexture(bytes, width, height);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = 3;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return new THREE.MeshStandardMaterial({
      name: 'Срез собранных бумажных тетрадей', map, vertexColors: true,
      roughness: 0.97, side: THREE.DoubleSide
    });
  }
  const cutEdge = makeCutStock();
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

  const perimeter = [];
  const horizontal = lowMemory ? 20 : 34;
  const vertical = lowMemory ? 28 : 46;
  for (let i = 0; i < horizontal; i++) perimeter.push([eased(i / horizontal), 0]);
  for (let i = 0; i < vertical; i++) perimeter.push([1, eased(i / vertical)]);
  for (let i = horizontal; i > 0; i--) perimeter.push([eased(i / horizontal), 1]);
  for (let i = vertical; i > 0; i--) perimeter.push([0, eased(i / vertical)]);
  perimeter.push(perimeter[0]);

  function makePaperBlock(group, hand) {
    // Thirteen bifolia carry twenty-six leaves. Model their folded packets
    // at silhouette scale, leaving the individual leaf scores to the cut map.
    const folds = 13, lastLeaf = folds * 2 - 1, rings = [], weights = [];
    for (let i = 0; i < folds; i++) weights.push(0.68 + 0.65 * random(i + 4));
    const total = weights.reduce((a, b) => a + b, 0);
    let level = 0;
    const light = tint(0xfff3e1), shade = tint(0x917d66);
    for (let i = 0; i < folds; i++) {
      const thickness = weights[i] / total;
      const leaf = 2 * i + 1;
      rings.push([level, leaf, -0.04, 0.79]);
      rings.push([level + thickness * 0.34, leaf, 0.065, 1.0]);
      level += thickness;
      rings.push([level - (i === folds - 1 ? 0 : thickness * 0.05), leaf, 0.035, 0.98]);
    }
    const sampleEdge = (along, up, outline, layers) => {
      const [u, v] = outline[Math.round(along * (outline.length - 1))];
      const [z, leaf, bevel, shadow] = layers[Math.round(up * (layers.length - 1))];
      const foreCorner = smooth(0.72, 1, u) * smooth(.31, .5, Math.abs(v - .5));
      const patina = 0.26 + 0.085 * Math.sin(leaf * 0.72) + 0.10 * Math.sin(v * 7 + u * 5.5)
        + 0.32 * (random(Math.floor(leaf / 4) + hand) - 0.5)
        + foreCorner * (0.14 * Math.cos(leaf * .9) - 0.09);
      const color = light.clone().lerp(shade, patina).multiplyScalar(shadow);
      return [...pagePoint(hand, u, v, z, leaf, bevel), color];
    };
    const edge = surface(perimeter.length - 1, rings.length - 1, (u, v) => sampleEdge(u, v, perimeter, rings), hand < 0);
    changingDetail.rest.push(mesh(group, 'layered-cut-edges', edge, cutEdge));
    const corners = [horizontal,horizontal + vertical,2 * horizontal + vertical];
    const coarseOutline = perimeter.filter((_, index) => index % 4 === 0 || corners.includes(index));
    const coarseRings = rings.filter((_, index) => index % 5 === 0 || index === rings.length - 1);
    const movingEdge = surface(coarseOutline.length - 1, coarseRings.length - 1,
      (u,v) => sampleEdge(u, v, coarseOutline, coarseRings), hand < 0);
    changingDetail.motion.push(mesh(group, 'turning-cut-edges', movingEdge, cutEdge));

    const ivory = tint(0xffffff), bound = tint(0xaa8760);
    const samplePaper = (u, v) => {
      u = eased(u);
      v = eased(v);
      const [x, y, z] = pagePoint(hand, u, v, 1, lastLeaf, 0.035);
      const margin = Math.min(u * 134.3, (1 - u) * 134.3, v * 192, (1 - v) * 192);
      const edgeTint = 0.13 * (1 - smooth(0, 4.6, margin))
        + 0.65 * (1 - smooth(0, 0.82, margin));
      const gutterTint = 0.30 * Math.exp(-u * 24);
      const color = ivory.clone().lerp(bound, Math.min(1, edgeTint + gutterTint));
      return [x, y, z, color];
    };
    const page = surface(horizontal, vertical, samplePaper, hand < 0);
    changingDetail.rest.push(mesh(group, 'curved-ivory-endpaper', page, frontPaper));
    const movingPage = surface(16, 20, samplePaper, hand < 0);
    changingDetail.motion.push(mesh(group, 'turning-ivory-endpaper', movingPage, frontPaper));

    const foldedGuard = surface(10, 34, (u, v) => {
      const x = 2.85 + u * 3.8;
      const y = (v - 0.5) * 188.2;
      const point = pagePoint(hand, u * 3.8 / 134.3, 0.5 + y / 192, 1, lastLeaf, 0.035);
      return [hand * x, y, point[2] + 0.14 + 0.19 * bell((u - 0.26) / 0.18)];
    }, hand < 0);
    changingDetail.rest.push(mesh(group, 'pasted-spine-guard', foldedGuard, gum));
    for (const y of [-70, -23, 23, 70]) {
      const px = hand * 3.65;
      const z = 10.76;
      const points = [[px, y - 3.2, z], [px + hand * 0.17, y - 1.8, z + 0.25],
        [px + hand * 0.19, y + 1.2, z + 0.26], [px, y + 3.2, z]]
        .map(p => new THREE.Vector3(...p));
      changingDetail.rest.push(mesh(group, 'linen-sewing',
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 8, 0.18, 6, false), thread));
      for (const yy of [y - 3.18, y + 3.18]) {
        const hole = mesh(group, 'sewing-entry', new THREE.CircleGeometry(0.33, 8), crease);
        hole.scale.set(0.83, 1.25, 1);
        hole.position.set(px, yy, z + 0.03);
        changingDetail.rest.push(hole);
      }
    }
  }

  // Thin acetate uses layered alpha and reflection. The printed card stays
  // in the opaque pass, so both its artwork and its paper caption remain legible.
  const film = new THREE.MeshStandardMaterial({
    name: 'Прозрачная плёнка вкладыша', color: 0xd1dddc, roughness: 0.32,
    opacity: 0.12,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true
  });
  const backFilm = film.clone();
  backFilm.opacity = 0.065;
  const weldStock = film.clone();
  weldStock.color.set(0xa9b6b2);
  weldStock.opacity = 0.22;
  const cutPlastic = film.clone();
  cutPlastic.color.set(0xf5f7ef);
  cutPlastic.opacity = 0.47;
  const seamStock = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.68,
    depthWrite: false, forceSinglePass: true
  });
  // Opaque shadow maps would make the clear film cast a cardboard silhouette.
  function plastic(parent, name, geometry, material, order, matrices) {
    const object = new THREE.InstancedMesh(geometry, material, matrices.length);
    object.name = name;
    object.renderOrder = order;
    matrices.forEach((matrix, i) => object.setMatrixAt(i, matrix));
    parent.add(object);
    return object;
  }

  const halfWidth = 23.85, bottom = -37.1;
  const upper = x => 30.5 - 4.2 * (1 - smooth(0, 13.3, Math.abs(x)));
  function pocketZ(x, y) {
    const bead = smooth(0.12, 1.62, halfWidth - Math.abs(x)) * smooth(0.1, 1.8, y - bottom);
    return 11.49 + bead * (0.80 + 0.11 * Math.sin(x / 9.8 + y / 25) * smooth(10, 29, y));
  }
  function frontPoint(u, v) {
    const nominal = (2 * u - 1) * halfWidth;
    const y = bottom + v * (upper(nominal) - bottom);
    const inset = roundedInset(y - (bottom + 1.45), 1.45, 1.45);
    const x = nominal * (1 - (y < bottom + 1.45 ? inset / halfWidth : 0));
    return [x, y, pocketZ(x, y)];
  }
  const frontGeometry = surface(12, 7, (u, v) => frontPoint(u, eased(v)));
  const backingGeometry = surface(8, 8, (u, v) => {
    const y = bottom + eased(v) * 73.5;
    const inset = roundedInset(y - (bottom + 36.75), 36.75, 2.2);
    return [(u - 0.5) * (halfWidth * 2 - 2 * inset), y, 11.35];
  });

  function makeTurningRim() {
    const points = Array.from({length:13}, (_, i) => {
      const x = halfWidth * (i / 6 - 1);
      return [x, upper(x)];
    });
    points.push([halfWidth,bottom + 2], [halfWidth - 2,bottom], [2 - halfWidth,bottom], [-halfWidth,bottom + 2]);
    const positions = [], colors = [], indices = [];
    const tintEdge = tint(0xd4d3bc);
    for (const [i, [x,y]] of points.entries()) {
      const [ax,ay] = points[(i + points.length - 1) % points.length];
      const [bx,by] = points[(i + 1) % points.length];
      const length = Math.hypot(bx - ax, by - ay);
      const dx = .48 * (by - ay) / length, dy = .48 * (ax - bx) / length;
      positions.push(x-dx,y-dy,pocketZ(x,y)+.12, x+dx,y+dy,pocketZ(x,y)+.12);
      colors.push(tintEdge.r,tintEdge.g,tintEdge.b, tintEdge.r,tintEdge.g,tintEdge.b);
      const a = i * 2, b = (i + 1) % points.length * 2;
      indices.push(a,b,b+1,a,b+1,a+1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    return geometry;
  }
  const turningRim = makeTurningRim();

  // The perforated margin is a punched sheet. Each actual through-hole has a
  // light and a shaded rim; the paper beneath shows through its centre.
  function capsule(cx, cy, radius, between) {
    const outline = [];
    for (let i = 0; i <= 4; i++) {
      const a = Math.PI * i / 4;
      outline.push([cx + radius * Math.cos(a), cy + between / 2 + radius * Math.sin(a)]);
    }
    for (let i = 0; i <= 4; i++) {
      const a = Math.PI + Math.PI * i / 4;
      outline.push([cx + radius * Math.cos(a), cy - between / 2 + radius * Math.sin(a)]);
    }
    return outline;
  }

  function edgeGeometry(bindingSide) {
    const sx = bindingSide;
    const rimX = 25.17 * sx;
    const flange = new THREE.Shape();
    flange.moveTo(23.35 * sx, bottom);
    flange.lineTo(25.2 * sx, bottom);
    flange.quadraticCurveTo(27.05 * sx, bottom, 27.05 * sx, bottom + 1.85);
    flange.lineTo(27.05 * sx, 34.15);
    flange.quadraticCurveTo(27.05 * sx, 36.4, 24.8 * sx, 36.4);
    flange.lineTo(23.35 * sx, 36.4);
    flange.closePath();

    const positions = [], colors = [], indices = [];
    const shaded = tint(0x656c60), crest = tint(0xb6b9aa), bright = tint(0xfefcf2);
    function band(path, width, closed = false) {
      const start = positions.length / 3;
      const n = path.length;
      for (let i = 0; i < n; i++) {
        const p = path[i];
        const prev = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
        const next = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
        const dx = next[0] - prev[0], dy = next[1] - prev[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        for (const k of [-1, 0, 1]) {
          positions.push(p[0] + nx * width * k / 2, p[1] + ny * width * k / 2,
            p[2] + (k ? 0 : 0.055));
          const c = k < 0 ? shaded : k > 0 ? bright : crest;
          colors.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = start + 3 * i, b = start + 3 * ((i + 1) % n);
        indices.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
      }
    }
    for (let y = -30.5; y <= 31; y += 10.2) {
      const outline = capsule(rimX, y, 0.54, 0.82);
      const hole = new THREE.Path();
      const xy = sx < 0 ? outline.slice().reverse() : outline;
      hole.moveTo(...xy[0]);
      for (const p of xy.slice(1)) hole.lineTo(...p);
      hole.closePath();
      flange.holes.push(hole);
      band(outline.map(([x, yy]) => [x, yy, 11.55]), .44, true);
    }
    // Continuous heat seal with small compressed ribs, not a printed dash.
    for (const side of [-1, 1]) {
      const x = 23.0 * side;
      const point = y => [x, y, pocketZ(x, y) + 0.045];
      band([point(-35.2), point(29.7)], 0.74);
      for (let y = -32; y < 29.5; y += 7.2) {
        const xx = 23.55 * side;
        band([[xx, y, pocketZ(xx, y) + .05], [xx, y + 1.34, pocketZ(xx, y + 1.34) + .05]], .66);
      }
    }
    const footY = bottom + 0.72;
    const foot = [], lip = [];
    for (let i = 0; i <= 14; i++) {
      const x = (i / 14 * 2 - 1) * 23.0;
      foot.push([x, footY, pocketZ(x, footY) + 0.05]);
      lip.push([x, upper(x), pocketZ(x, upper(x)) + 0.035]);
    }
    band(foot, .72);
    band(lip, .67);
    const edge = new THREE.BufferGeometry();
    edge.setIndex(indices);
    edge.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    edge.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const punched = new THREE.ExtrudeGeometry(flange, { depth: 0.15, bevelEnabled: false, curveSegments: 4 });
    punched.translate(0, 0, 11.36);
    return { edge, punched };
  }

  function makePagePockets(group, side, bindingSide) {
    const { edge, punched } = edgeGeometry(bindingSide);
    const matrices = [];
    pockets.forEach(({x,y,side:page}, index) => {
      if (page !== side) return;
      const matrix = new THREE.Matrix4().makeScale(miniatureScale, miniatureScale, miniatureScale);
      matrix.setPosition(x, -y, seatHeight * (1 - miniatureScale));
      matrices.push(matrix);
      const slot = new THREE.Object3D();
      slot.name = 'slot-' + index;
      slot.position.set(x, -y, seatHeight);
      slot.userData = {slot:index, width:miniatureWidth, height:miniatureHeight, mouthWidth:46.2 * miniatureScale};
      group.add(slot);
      slots.push(slot);
    });
    plastic(group, 'clear-sleeve-back', backingGeometry, backFilm, 1, matrices).userData.pocketDetail = 2;
    plastic(group, 'punched-binding-flange', punched, [weldStock, cutPlastic], 2, matrices).userData.pocketDetail = 2;
    plastic(group, 'clear-sleeve-front', frontGeometry, film, 3, matrices).userData.pocketDetail = 2;
    plastic(group, 'embossed-weld-and-perforation-rims', edge, seamStock, 4, matrices).userData.pocketDetail = 2;
    plastic(group, 'sleeve-rim-during-motion', turningRim, seamStock, 4, matrices).userData.pocketDetail = 1;
  }
  function addIndexSlips() {
    const layout=globalThis.NomadCollectionBookLayout;
    for(const spec of layout.indexTabs) {
      const half=spec.side?right:left, hand=spec.side?1:-1;
      // Read the same resting sheet profile used for the printed endpaper.
      const surfaceHeight=(x,y)=>pagePoint(hand,
        Math.min(1,Math.max(0,(Math.abs(x)-2.85)/134.3)),
        Math.min(1,Math.max(0,y/192+.5)),1,25,.035)[2];
      const node=makeSticker(THREE,spec,materials.paper,surfaceHeight);
      half.add(node);
      globalThis.NomadCollectionBookTabs?.bindMesh(spec,node);
    }
  }
  makePaperBlock(left, -1);
  makePaperBlock(right, 1);
  makePagePockets(left, 0, 1);
  makePagePockets(right, 1, -1);
  addIndexSlips();
  return { left, right, slots, changingDetail };
}
