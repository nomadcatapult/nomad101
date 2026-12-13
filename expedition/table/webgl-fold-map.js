import { createFoldLeaf, mapCornerSpan, mapCornerRestAngle as cornerRestAngle,
  mapCornerPullAngle as cornerPullAngle } from './webgl-fold-mesh.js';

const printWidth = 2400;
const printHeight = 1069;
const mainFolds = 3;
const halfFoldStage = mainFolds + 1;
const stages = halfFoldStage + 1;
const stepDuration = 340;
const halfTurn = Math.PI;
const paperThickness = .55;
const interleafGap = 2;
const contactStart = .8;

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = value => value * value * (3 - 2 * value);

export function mapFoldLayout(width, height) {
  // These axes register with the folds baked into the accepted map print.
  const west = width * .331;
  const east = width * .667;
  const middle = height * .506;
  const lower = height - middle;
  const eastWidth = width - east;
  const centreWidth = east - west;
  // Each axis is above the original plane by half its stack rise. Reflection
  // through that axis puts a folded print above the other faces, not in them.
  const lowerAxis = 1;
  const eastAxis = 3.3;
  const westAxis = 5.6;
  return [
    { id: 'north-centre', x: west, y: 0, width: centreWidth, height: middle, pivot: 'left', hinge: [west, 0, 0] },
    { id: 'north-west', x: 0, y: 0, width: west, height: middle, pivot: 'right', hinge: [west, 0, westAxis],
      direction: 1, step: 0 },
    { id: 'north-east', x: east, y: 0, width: eastWidth, height: middle, pivot: 'left', hinge: [east, 0, eastAxis],
      direction: -1, step: 1 },
    { id: 'south-west', x: 0, y: middle, width: west, height: lower, pivot: 'top', hinge: [0, middle, lowerAxis],
      parent: 'north-west', direction: -1, step: 2, flex: .15 },
    { id: 'south-centre', x: west, y: middle, width: centreWidth, height: lower, pivot: 'top', hinge: [west, middle, lowerAxis],
      direction: -1, step: 2, flex: .15 },
    { id: 'south-east', x: east, y: middle, width: eastWidth, height: lower, pivot: 'top', hinge: [east, middle, lowerAxis],
      parent: 'north-east', direction: -1, step: 2, flex: .15 },
  ];
}

function sectionPrintPoint(THREE, section, matrix, x, y) {
  const [hingeX, hingeY, hingeZ] = section.hinge;
  return new THREE.Vector3(x - hingeX, hingeY - y, -hingeZ).applyMatrix4(matrix);
}

function createPacketStock(THREE, regions, materials, shift) {
  const positions = [];
  const uvs = [];
  const indices = materials.map(() => []);
  function quad(points, material, uv = [[0, 0], [0, 0], [0, 0], [0, 0]]) {
    const index = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const p = points[i].clone().sub(shift);
      positions.push(p.x, p.y, p.z);
      uvs.push(...uv[i]);
    }
    indices[material].push(index, index + 1, index + 2, index, index + 2, index + 3);
  }

  for (const { front, uv, normal, creaseEdges = [] } of regions) {
    const back = front.map(p => p.clone().addScaledVector(normal, -paperThickness));
    quad(front, 0, uv);
    quad([...back].reverse(), 1);
    for (let i = 0; i < 4; i++) {
      if (creaseEdges.includes(i)) continue;
      const next = (i + 1) % 4;
      quad([front[i], back[i], back[next], front[next]], 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices.flat());
  let first = 0;
  indices.forEach((group, i) => {
    geometry.addGroup(first, group.length, i);
    first += group.length;
  });
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, materials);
  // The narrow pack gaps are smaller than the main desk shadow's resolution.
  // Cast onto the table without sampling a hard self-shadow on the print.
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

function createPacketHinge(THREE, bindings, material, pivot, axis, shift = new THREE.Vector3()) {
  const strips = 8;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(bindings.length * (strips + 1) * 6), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const indices = [];
  bindings.forEach((binding, index) => {
    const start = index * (strips + 1) * 2;
    for (let i = 0; i < strips; i++) {
      const vertex = start + i * 2;
      indices.push(vertex, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3);
    }
  });
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'map-packet-spine';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  // This tiny mesh remains in the packet footprint. Its vertices change each frame.
  mesh.frustumCulled = false;
  return {
    mesh,
    setAngle(angle) {
      mesh.visible = Math.abs(angle) > 1e-5;
      if (!mesh.visible) return;
      for (const [index, { start, end, middleZ }] of bindings.entries()) {
        const radius = pivot.z - middleZ;
        for (let i = 0; i <= strips; i++) {
          const t = angle * i / strips;
          const finger = (index * (strips + 1) + i) * 2;
          const offset = radius * Math.sin(t);
          const z = pivot.z - radius * Math.cos(t) - shift.z;
          if (axis === 'x') {
            const y = pivot.y + offset - shift.y;
            positions.setXYZ(finger, start - shift.x, y, z);
            positions.setXYZ(finger + 1, end - shift.x, y, z);
          } else {
            const x = pivot.x - offset - shift.x;
            positions.setXYZ(finger, x, start - shift.y, z);
            positions.setXYZ(finger + 1, x, end - shift.y, z);
          }
        }
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

function createHalfFold(THREE, nodes, mapRect, texture, group) {
  // This materializes the already-closed six panels as two half-packets.
  // Their original transforms are used for both coordinates and UV origins.
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  const splitY = nodes.get('north-centre').section.height / 2;
  const parts = [[], []];
  const bindings = [];
  let lowest = Infinity;
  let highest = -Infinity;

  for (const { section, leaf } of nodes.values()) {
    const matrix = inverse.clone().multiply(leaf.mesh.matrixWorld);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(matrix);
    const top = sectionPrintPoint(THREE, section, matrix, section.x, section.y);
    const bottom = sectionPrintPoint(THREE, section, matrix, section.x, section.y + section.height);
    const split = section.y + section.height * (-splitY - top.y) / (bottom.y - top.y);
    const crease = sectionPrintPoint(THREE, section, matrix, section.x, split);
    const other = sectionPrintPoint(THREE, section, matrix, section.x + section.width, split);
    bindings.push({
      start: Math.min(crease.x, other.x), end: Math.max(crease.x, other.x),
      middleZ: crease.z - normal.z * paperThickness / 2,
    });
    lowest = Math.min(lowest, crease.z, crease.z - normal.z * paperThickness);
    highest = Math.max(highest, crease.z, crease.z - normal.z * paperThickness);
    for (const [y0, y1] of [[section.y, split], [split, section.y + section.height]]) {
      const x0 = section.x;
      const x1 = section.x + section.width;
      const corners = [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
      const front = corners.map(([x, y]) => sectionPrintPoint(THREE, section, matrix, x, y));
      const uv = corners.map(([x, y]) => [x / mapRect.width, 1 - y / mapRect.height]);
      const moving = (front[0].y + front[1].y) / 2 < -splitY;
      parts[Number(moving)].push({ front, uv, normal, creaseEdges: [y0 === split ? 3 : 1] });
    }
  }

  const axisZ = highest + interleafGap / 2;
  const materials = [
    new THREE.MeshStandardMaterial({ map: texture, alphaTest: .42, roughness: .88 }),
    new THREE.MeshStandardMaterial({ color: 0xd6c298, roughness: .91 }),
    new THREE.MeshStandardMaterial({ color: 0xc5a97f, roughness: .94 }),
  ];
  const hingeMaterial = new THREE.MeshStandardMaterial({ color: 0xd2bc93, side: THREE.DoubleSide, roughness: .94 });
  for (const material of [...materials, hingeMaterial]) material.shadowSide = THREE.DoubleSide;
  const fixed = createPacketStock(THREE, parts[0], materials, new THREE.Vector3());
  const movingPivot = new THREE.Group();
  movingPivot.position.set(0, -splitY, axisZ);
  movingPivot.add(createPacketStock(THREE, parts[1], materials, movingPivot.position));
  fixed.name = 'map-packet-fixed';
  movingPivot.name = 'map-final-fold-axis';
  const hinge = createPacketHinge(THREE, bindings, hingeMaterial, movingPivot.position, 'x');
  const packet = new THREE.Group();
  packet.name = 'map-packet';
  packet.add(fixed, movingPivot, hinge.mesh);
  group.add(packet);
  const closedRegions = [...parts[0], ...parts[1].map(region => ({
    ...region,
    front: region.front.map(p => new THREE.Vector3(p.x, -2 * splitY - p.y, 2 * axisZ - p.z)),
    normal: new THREE.Vector3(region.normal.x, -region.normal.y, -region.normal.z),
  }))];
  return {
    group: packet, splitY, oldElevation: highest, foldedElevation: 2 * axisZ - lowest,
    closedRegions, lowest, materials, hingeMaterial, bindings, pivot: movingPivot.position,
    setStage(value) {
      const angle = -halfTurn * smooth(value);
      movingPivot.rotation.x = angle;
      hinge.setAngle(angle);
    },
    dispose() {
      packet.traverse(object => object.geometry?.dispose());
      for (const material of [...materials, hingeMaterial]) material.dispose();
      packet.removeFromParent();
    },
  };
}

function createCrossFold(THREE, packet, centre, group) {
  const splitX = centre.x + centre.width / 2;
  const axisZ = packet.foldedElevation + interleafGap / 2;
  const landing = -(group.position.z + packet.lowest);
  const axis = new THREE.Group();
  axis.name = 'map-perpendicular-axis';
  axis.position.set(splitX, 0, axisZ);
  const stationary = new THREE.Group();
  const pack = new THREE.Group();
  pack.name = 'map-perpendicular-packet';
  const parts = [[], []];
  const bindings = [];

  for (const { front, uv, normal, creaseEdges } of packet.closedRegions) {
    const [a, b, c, d] = front;
    const t = (splitX - a.x) / (d.x - a.x);
    const upper = a.clone().lerp(d, t);
    const lower = b.clone().lerp(c, t);
    const u = THREE.MathUtils.lerp(uv[0][0], uv[3][0], t);
    const upperUV = [u, uv[0][1]];
    const lowerUV = [u, uv[1][1]];
    const left = Number(a.x > splitX);
    parts[left].push({ front: [a, b, lower, upper], uv: [uv[0], uv[1], lowerUV, upperUV], normal,
      creaseEdges: [...creaseEdges, 2] });
    parts[1 - left].push({ front: [upper, lower, c, d], uv: [upperUV, lowerUV, uv[2], uv[3]], normal,
      creaseEdges: [...creaseEdges, 0] });
    bindings.push({
      start: Math.min(upper.y, lower.y), end: Math.max(upper.y, lower.y),
      middleZ: upper.z - normal.z * paperThickness / 2,
    });
  }

  for (const [index, side] of [stationary, axis].entries()) {
    const stock = createPacketStock(THREE, parts[index], packet.materials, side.position);
    stock.name = index ? 'map-perpendicular-moving' : 'map-perpendicular-fixed';
    const priorBindings = packet.bindings.map(binding => index ?
      { ...binding, start: splitX } : { ...binding, end: splitX });
    const priorSpine = createPacketHinge(THREE, priorBindings, packet.hingeMaterial, packet.pivot, 'x', side.position);
    priorSpine.mesh.name = 'map-inherited-spine';
    priorSpine.setAngle(-halfTurn);
    side.add(stock, priorSpine.mesh);
  }
  const hinge = createPacketHinge(THREE, bindings, packet.hingeMaterial, axis.position, 'y');
  pack.add(stationary, axis, hinge.mesh);
  group.add(pack);
  return {
    group: pack, foldedElevation: 2 * axisZ - packet.lowest + landing,
    foldedBottom: group.position.z + packet.lowest + landing,
    setStage(value) {
      const angle = -halfTurn * smooth(value);
      axis.rotation.y = angle;
      hinge.setAngle(angle);
      // The final stack settles as a unit. Use fold depth so reversing the
      // movement retraces the same clearance while the scene anchor stays put.
      pack.position.z = landing * smooth(clamp((value - contactStart) / (1 - contactStart)));
    },
    dispose() {
      pack.traverse(object => object.geometry?.dispose());
      pack.removeFromParent();
    },
  };
}

const compactTitles = { ru: 'Карта', en: 'Map', id: 'Peta', es: 'Mapa' };

function createCompactTrim(THREE, surface) {
  const group = new THREE.Group();
  group.name = 'map-compact-trim';
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const labelWidth = surface.width * .57;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(labelWidth, labelWidth / 4),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  label.name = 'map-compact-title';
  label.position.set(surface.width * .48, -surface.height * .51, .28);
  group.add(label);

  // In the packet's local coordinates the cord leaves the right edge along +X.
  const loopWidth = surface.height * .31;
  const edge = surface.width;
  const center = -surface.height * .5;
  const point = (x, y, z) => new THREE.Vector3(edge + x * loopWidth, center + y * loopWidth, z * loopWidth);
  const anchor = point(.80, 0, .09);
  const curve = new THREE.CatmullRomCurve3([
    point(-.17, .04, .035), point(.11, .20, .09), point(.54, .29, .08),
    point(.84, .04, .09), point(.71, -.21, .02), point(.33, -.18, -.045), point(-.10, -.03, .025),
  ]);
  const material = new THREE.MeshStandardMaterial({ color: 0x876045, roughness: .91 });
  const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, loopWidth * .044, 6), material);
  cord.name = 'map-compact-cord';
  cord.castShadow = true;
  group.add(cord);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(loopWidth * .063, 8, 5), material);
  knot.name = 'map-compact-cord-knot';
  knot.position.copy(point(-.13, .015, .055));
  knot.scale.set(1.35, 1, .76);
  knot.castShadow = true;
  group.add(knot);

  let title;
  let highlighted = false;
  return {
    group, cord, anchor,
    setLanguage(language) {
      const next = Object.hasOwn(compactTitles, language) ? compactTitles[language] : compactTitles.ru;
      if (title === next) return false;
      title = next;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = '600 84px Georgia, serif';
      context.fillStyle = '#544237';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(title, canvas.width / 2, canvas.height / 2 + 2);
      texture.needsUpdate = true;
      return true;
    },
    highlight(enabled) {
      if (highlighted === enabled) return false;
      highlighted = enabled;
      material.color.setHex(enabled ? 0xc79a5e : 0x876045);
      material.emissive.setHex(enabled ? 0x65421d : 0x000000);
      material.emissiveIntensity = enabled ? .38 : 0;
      return true;
    },
    pull(progress) {
      const scale = 1 + progress * .22;
      if (cord.scale.x === scale) return false;
      cord.scale.x = scale;
      cord.position.x = edge * (1 - scale);
      return true;
    },
    dispose() {
      group.traverse(object => object.geometry?.dispose());
      label.material.dispose();
      material.dispose();
      texture.dispose();
      group.removeFromParent();
    },
  };
}

export async function createFoldMap(THREE, {
  mapRect, map, invalidate = () => {}, initialOpen = true,
  motion = matchMedia('(prefers-reduced-motion: reduce)'),
  mobile = matchMedia('(max-width: 660px)').matches, language = 'ru',
}) {
  await map.print.decode();
  const canvas = document.createElement('canvas');
  canvas.width = mobile ? 1536 : printWidth;
  canvas.height = Math.round(canvas.width * printHeight / printWidth);
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('Canvas 2D required to register the map print and range');
  context.imageSmoothingQuality = 'high';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;

  let printRevision;
  function inkMap() {
    const revision = `${map.overviewRevision}/${map.markerVisible}`;
    if (printRevision === revision) return;
    printRevision = revision;
    const { width, height } = canvas;
    context.clearRect(0, 0, width, height);
    context.drawImage(map.print, 0, 0, width, height);
    context.drawImage(map.ink, 0, 0, width, height);
    context.drawImage(map.lettering.canvas, 0, 0, width, height);
    if (map.markerVisible) {
      const sx = width / mapRect.width;
      const sy = height / mapRect.height;
      const note = map.note;
      context.drawImage(note.canvas, (map.amedWorld.x - mapRect.x + note.x)*sx,
        (map.amedWorld.y - mapRect.y + note.y)*sy, note.width*sx, note.height*sy);
    }
    texture.needsUpdate = true;
  }
  inkMap();

  const group = new THREE.Group();
  group.name = 'foldable-world-map';
  group.position.set(mapRect.x, -mapRect.y, mapRect.elevation);
  const leaves = new THREE.Group();
  leaves.name = 'map-leaves';
  group.add(leaves);
  const layout = mapFoldLayout(mapRect.width, mapRect.height);
  const nodes = new Map();
  for (const section of layout) {
    const { id, width, height, x, y, parent, pivot, hinge, direction, flex } = section;
    const up = nodes.get(parent);
    const aboveHinge = up?.section.hinge ?? [0, 0, 0];
    const leaf = createFoldLeaf(THREE, {
      width, height, pivot, texture, backColor: 0xd6c298, planeOffset: -hinge[2],
      uv: { x: x / mapRect.width, y: y / mapRect.height, w: width / mapRect.width, h: height / mapRect.height },
      segments: flex ? (mobile ? 12 : 18) : (direction ? 4 : 1),
      cornerSpan: id === 'south-east' ? mapCornerSpan(mapRect.height) : 0,
    });
    leaf.mesh.material.alphaTest = .42;
    leaf.group.name = id;
    leaf.group.position.set(hinge[0] - aboveHinge[0], aboveHinge[1] - hinge[1], hinge[2] - aboveHinge[2]);
    (up?.leaf.group ?? leaves).add(leaf.group);
    nodes.set(id, { section, leaf });
  }

  let depth = initialOpen ? 0 : stages;
  let targetStage = depth;
  let settledStage = depth;
  let moving = false;
  let frame = 0;
  let finish;
  let dead = false;
  let cornerProgress = 0;
  let cornerHighlighted = false;
  let departingCornerAngle = cornerRestAngle;
  const cornerLeaf = nodes.get('south-east').leaf;

  function applyLeaves(value) {
    for (const { section, leaf } of nodes.values()) {
      const deployed = section.direction ? smooth(clamp(mainFolds - value - section.step)) : 1;
      const angle = (section.direction ?? 0) * halfTurn * (1 - deployed);
      // Fold the double-layer side packets as a unit. The loose lower row
      // carries the visible curl because its free edge can bend independently.
      const pose = { angle, bend: section.flex ?? 0 };
      if (leaf === cornerLeaf) {
        pose.curl = value === 0 ? cornerRestAngle + cornerProgress * cornerPullAngle :
          departingCornerAngle * (1 - smooth(clamp(value * 2.5)));
        pose.highlighted = value === 0 && cornerHighlighted;
      }
      leaf.set(pose);
    }
  }

  applyLeaves(mainFolds);
  const packet = createHalfFold(THREE, nodes, mapRect, texture, group);
  const crossFold = createCrossFold(THREE, packet, layout[0], group);
  const compactSurface = getSurface(stages);
  const trim = createCompactTrim(THREE, compactSurface);
  trim.group.position.set(compactSurface.x - mapRect.x, mapRect.y - compactSurface.y,
    compactSurface.elevation - mapRect.elevation);
  trim.setLanguage(language);
  group.add(trim.group);

  function applyPose(value) {
    depth = value;
    leaves.visible = value < mainFolds;
    packet.group.visible = value >= mainFolds && value < halfFoldStage;
    crossFold.group.visible = value >= halfFoldStage;
    trim.group.visible = value === stages;
    if (leaves.visible) applyLeaves(value);
    else if (packet.group.visible) packet.setStage(value - mainFolds);
    else crossFold.setStage(value - halfFoldStage);
  }
  applyPose(depth);

  function end(complete) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    moving = false;
    const callback = finish;
    finish = undefined;
    callback?.(complete);
  }

  function setStage(stage, { animate = true } = {}) {
    if (dead) return Promise.resolve(false);
    if (!Number.isInteger(stage) || stage < 0 || stage > stages) throw new RangeError('Unknown map fold stage');
    end(false);
    if (depth === 0) departingCornerAngle = cornerRestAngle + cornerProgress * cornerPullAngle;
    cornerProgress = 0;
    cornerHighlighted = false;
    targetStage = stage;
    trim.highlight(false);
    trim.pull(0);
    if (!animate || motion.matches || depth === stage) {
      applyPose(stage);
      settledStage = stage;
      invalidate();
      return Promise.resolve(true);
    }
    moving = true;
    trim.group.visible = false;
    const from = depth;
    const started = performance.now();
    const duration = Math.abs(stage - from) * stepDuration;
    invalidate();
    return new Promise(resolve => {
      finish = resolve;
      function advance(now) {
        frame = 0;
        const time = clamp((now - started) / duration);
        applyPose(time === 1 ? stage : from + (stage - from) * time);
        if (time === 1) {
          settledStage = stage;
          departingCornerAngle = cornerRestAngle;
          end(true);
        }
        else frame = requestAnimationFrame(advance);
        invalidate();
      }
      frame = requestAnimationFrame(advance);
    });
  }

  const setOpen = (open, options) => setStage(open ? 0 : stages, options);

  function getState() {
    return {
      open: depth === 0, targetOpen: targetStage === 0, moving,
      progress: 1 - depth / stages, depth, stage: settledStage, targetStage,
      phase: moving ? 'moving' : depth === 0 ? 'open' : depth === stages ? 'closed' : 'stacked',
    };
  }

  function getSurface(pose = settledStage) {
    const stage = typeof pose === 'boolean' ? (pose ? 0 : stages) : pose;
    if (stage === 0) return mapRect;
    const base = layout[0];
    const east = layout[2];
    const packed = stage >= mainFolds;
    return {
      ...mapRect,
      x: mapRect.x + (packed ? base.x : 0),
      width: stage === stages ? base.width / 2 : packed ? base.width : stage === 2 ? east.x : mapRect.width,
      height: stage >= halfFoldStage ? packet.splitY : base.height,
      ...(packed && { bottom: stage === stages ? crossFold.foldedBottom : mapRect.elevation + packet.lowest }),
      elevation: mapRect.elevation + (stage === stages ? crossFold.foldedElevation :
        stage === halfFoldStage ? packet.foldedElevation : packed ? packet.oldElevation :
          2 * layout[stage === 2 ? 2 : 4].hinge[2]),
    };
  }

  function getCordAnchor() {
    if (dead || moving || !trim.group.visible) return null;
    const anchor = trim.group.localToWorld(trim.anchor.clone());
    const direction = new THREE.Vector3(1, 0, 0).transformDirection(trim.group.matrixWorld);
    const length = Math.hypot(direction.x, direction.y);
    return { x: anchor.x, y: -anchor.y, z: anchor.z,
      direction: length ? { x: direction.x / length, y: -direction.y / length } : { x: 1, y: 0 } };
  }

  function getCordBounds() {
    if (dead || moving || !trim.group.visible) return null;
    trim.group.updateWorldMatrix(true, false);
    const { min, max } = new THREE.Box3().setFromObject(trim.cord, true);
    return { minX: min.x, minY: -max.y, minZ: min.z, maxX: max.x, maxY: -min.y, maxZ: max.z };
  }

  function cornerGripPoint() {
    if (dead || moving || depth !== 0) return null;
    const anchor = cornerLeaf.cornerPoint(new THREE.Vector3());
    cornerLeaf.group.updateWorldMatrix(true, false);
    const worldPoint = anchor.applyMatrix4(cornerLeaf.group.matrixWorld);
    const direction = new THREE.Vector3(-1, 1, 0).transformDirection(group.matrixWorld);
    const length = Math.hypot(direction.x, direction.y);
    return { x: worldPoint.x, y: -worldPoint.y, z: worldPoint.z,
      direction: length ? { x: direction.x / length, y: -direction.y / length } : { x: -Math.SQRT1_2, y: -Math.SQRT1_2 } };
  }

  function setCornerGrip({ progress = 0, highlighted = false } = {}) {
    if (dead || moving || depth !== 0) return;
    // The crease resists the first part of the pull, retaining the resting curl.
    const strain = !motion.matches && Number.isFinite(progress) ? clamp(progress) : 0;
    const pull = strain*(.61+.39*strain);
    const light = Boolean(highlighted);
    if (cornerProgress === pull && cornerHighlighted === light) return;
    cornerProgress = pull;
    cornerHighlighted = light;
    cornerLeaf.set({ angle: 0, curl: cornerRestAngle + pull * cornerPullAngle, highlighted: light });
    invalidate();
  }

  function reduceIfRequested() {
    if (motion.matches && moving) {
      applyPose(targetStage);
      settledStage = targetStage;
      end(true);
      invalidate();
    } else if (motion.matches && cornerProgress) setCornerGrip({ highlighted: cornerHighlighted });
  }
  motion.addEventListener('change', reduceIfRequested);

  function geometryBudget(subject) {
    let faces = 0;
    let triangles = 0;
    subject.traverse(object => {
      if (!object.isMesh) return;
      faces++;
      triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
    });
    return { faces, triangles };
  }
  const looseBudget = geometryBudget(leaves);
  const packetBudget = geometryBudget(packet.group);
  const crossBudget = geometryBudget(crossFold.group);
  const trimBudget = geometryBudget(trim.group);
  const metrics = Object.freeze({
    sections: layout.length, stages,
    faceMeshes: looseBudget.faces + packetBudget.faces + crossBudget.faces + trimBudget.faces,
    triangles: looseBudget.triangles + packetBudget.triangles + crossBudget.triangles + trimBudget.triangles,
    visibleTriangles: Math.max(looseBudget.triangles, packetBudget.triangles, crossBudget.triangles + trimBudget.triangles),
    texture: [canvas.width, canvas.height],
    textureBytes: canvas.width * canvas.height * 4,
    stepDuration,
  });

  return {
    group, setOpen, setStage, getState, getSurface, getCordAnchor, getCordBounds,
    cornerGripPoint, setCornerGrip, refreshPrint: inkMap, metrics,
    setLanguage(language) { if (!dead && trim.setLanguage(language)) invalidate(); },
    setCordHighlight(enabled) { if (!dead && trim.highlight(Boolean(enabled && !moving && trim.group.visible))) invalidate(); },
    setCordPull(progress) {
      const pull = !motion.matches && !moving && trim.group.visible && Number.isFinite(progress) ? clamp(progress) : 0;
      if (!dead && trim.pull(pull)) invalidate();
    },
    toggle: options => setOpen(targetStage !== 0, options),
    get state() { return getState(); },
    dispose() {
      if (dead) return;
      dead = true;
      motion.removeEventListener('change', reduceIfRequested);
      end(false);
      trim.dispose();
      for (const { leaf } of nodes.values()) leaf.dispose();
      crossFold.dispose();
      packet.dispose();
      texture.dispose();
      group.removeFromParent();
    },
  };
}
