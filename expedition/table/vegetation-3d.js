import { makePaperPalm } from '../card-3d/palm-model.js';

const fullTurn = Math.PI * 2;
const grassPalette = [0x74854f, 0x8e9a61, 0x65794a, 0x536b47, 0x95a569];
const maxGrowthStep = 60;

function hash(value) {
  let state = 2166136261;
  for (const character of String(value)) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return state >>> 0;
}

function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function foldedGrass(THREE, variation) {
  const random = randomFrom(hash(`paper-grass/${variation}`));
  const positions = [];
  const colors = [];
  const bearing = random() * fullTurn;

  function triangle(tone, a, b, c) {
    for (const point of [a, b, c]) {
      positions.push(...point);
      colors.push(tone.r, tone.g, tone.b);
    }
  }

  for (let index = 0; index < 8; index += 1) {
    const angle = bearing + index * fullTurn / 8 + (random() - .5) * .49;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const upright = index % 3 === 0;
    const reach = (upright ? 4 : 9) + random() * (upright ? 6 : 10);
    const height = (upright ? 18 : 11) + random() * 8;
    const spread = 1.7 + random() * 1.45;
    const base = .35 + random() * 3;
    const color = new THREE.Color(grassPalette[(variation + index) % grassPalette.length]);
    const bright = color.clone().offsetHSL(.003, -.02, .047);
    const dark = color.clone().offsetHSL(-.003, .015, -.032);
    const sections = [0, .27, .56, .81, 1].map(t => {
      const along = base + reach * t ** 1.52;
      const z = .06 + height * Math.sin(t * (upright ? 1.31 : 1.59));
      const width = t === 1 ? 0 : spread * (1 - t) ** .64 * (.8 + .3 * Math.sin(Math.PI * t));
      const cx = dx * along;
      const cy = dy * along;
      return {
        left: [cx - dy * width, cy + dx * width, z],
        fold: [cx, cy, z + width * .46],
        right: [cx + dy * width, cy - dx * width, z],
      };
    });
    for (let segment = 1; segment < sections.length; segment += 1) {
      const a = sections[segment - 1];
      const b = sections[segment];
      triangle(bright, a.left, a.fold, b.fold);
      triangle(dark, a.fold, a.right, b.fold);
      if (segment !== sections.length - 1) {
        triangle(bright, a.left, b.fold, b.left);
        triangle(dark, a.right, b.right, b.fold);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createVegetation3D(THREE, {motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'),linearScale = 1} = {}) {
  const group = new THREE.Group();
  group.name = 'Table paper vegetation';
  const variants = new Map();
  const pieces = new Map();
  const grassMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .95, metalness: 0,
  });
  let animating = false;

  function makePiece(id, type) {
    const seed = hash(id);
    let model;
    if (type === 'palm') {
      model = makePaperPalm(THREE, {seed: id, scale: .70 + (seed % 17) / 100});
    } else {
      const variation = seed % 11;
      if (!variants.has(variation)) variants.set(variation, foldedGrass(THREE, variation));
      model = new THREE.Mesh(variants.get(variation), grassMaterial);
      model.castShadow = model.receiveShadow = true;
      model.scale.setScalar(.86 + (seed % 19) / 100);
    }
    model.name = `Paper ${type} ${id}`;
    model.userData = {type, id};
    model.visible = false;
    group.add(model);
    return model;
  }

  function disposePalm(palm) {
    const materials = new Set();
    palm.traverse(mesh => {
      mesh.geometry?.dispose();
      if (mesh.material) materials.add(mesh.material);
    });
    for (const material of materials) material.dispose();
  }

  function rootAt(piece, spot) {
    if (piece.type !== spot.type) {
      if (piece.model) {
        piece.model.removeFromParent();
        if (piece.type === 'palm') disposePalm(piece.model);
      }
      piece.model = makePiece(spot.id, spot.type);
      piece.restScale = piece.model.scale.x * linearScale;
      piece.type = spot.type;
    }
    piece.root = spot;
  }

  function aim(piece, to, now) {
    if (motion?.matches) {
      piece.level = to;
      piece.phase = undefined;
    } else if (piece.phase?.to !== to) {
      const duration = to ? (piece.type === 'palm' ? 310 : 236) : 184;
      piece.phase = to === piece.level ? undefined : {
        from: piece.level, to, last: now, elapsed: 0, duration: duration * Math.max(.35, Math.abs(to - piece.level)),
      };
    }
  }

  function advance(piece, now) {
    const phase = piece.phase;
    if (!phase) return;
    // Slow frames still show growth and retreat instead of skipping to the endpoint.
    phase.elapsed += Math.min(maxGrowthStep, Math.max(0, now - phase.last));
    phase.last = now;
    const {from, to, duration} = phase;
    const t = motion?.matches ? 1 : Math.min(1, phase.elapsed / duration);
    piece.level = t === 1 ? to : from + (to - from) * t * t * (3 - 2 * t);
    if (t === 1) piece.phase = undefined;
  }

  function paint(piece) {
    const {model, root, restScale, level} = piece;
    const visible = level > 0;
    let changed = model.visible !== visible;
    model.visible = visible;
    if (!visible) return changed;

    const width = restScale * (.2 + .8 * level);
    const height = restScale * level;
    const z = .025 - (1 - level) * (piece.type === 'palm' ? 2.6 : 1.4);
    changed ||= model.position.x !== root.x || model.position.y !== -root.y || model.position.z !== z ||
      model.scale.z !== height || model.rotation.z !== root.turn;
    model.position.set(root.x, -root.y, z);
    // A soft blade unfolds from its root. The palm trunk stays rigid.
    model.rotation.x = piece.type==='grass' && !motion?.matches ? .24*level*(1-level)*4 : 0;
    model.scale.set(width, width, height);
    model.rotation.z = root.turn;
    return changed;
  }

  function update(layout, now = performance.now()) {
    const targets = new Map();
    for (const {id, type, x, y, angle} of layout) {
      if ((type !== 'grass' && type !== 'palm') || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      const turn = Number.isFinite(angle) ? -THREE.MathUtils.degToRad(angle) : hash(`${id}/turn`) / 4294967296 * fullTurn;
      const spot = {id, type, x, y, turn};
      targets.set(id, spot);
      if (!pieces.has(id)) {
        const piece = {level: 0};
        rootAt(piece, spot);
        pieces.set(id, piece);
      }
    }

    let changed = false;
    animating = false;
    for (const [id, piece] of pieces) {
      advance(piece, now);
      const target = targets.get(id);
      const current = piece.root;
      const stays = target && target.type === current.type && target.x === current.x && target.y === current.y && target.turn === current.turn;
      if (!stays) aim(piece, 0, now);
      if (target && !piece.level && !stays) rootAt(piece, target);
      if (target && (stays || !piece.level)) aim(piece, 1, now);
      if (paint(piece)) changed = true;
      animating ||= Boolean(piece.phase);
    }
    return changed;
  }

  function dispose() {
    for (const {model, type} of pieces.values()) if (type === 'palm') disposePalm(model);
    for (const geometry of variants.values()) geometry.dispose();
    grassMaterial.dispose();
    group.clear();
    pieces.clear();
    variants.clear();
    animating = false;
  }

  return {group, update, dispose, get animating() { return animating; }};
}
