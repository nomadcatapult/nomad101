const paperTextures = new WeakMap();

function randomFrom(seed) {
  let state = 2166136261;
  for (const character of String(seed)) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function paperGrain(THREE) {
  if (typeof document === 'undefined') return null;
  if (paperTextures.has(THREE)) return paperTextures.get(THREE);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const grain = context.createImageData(64, 64);
  const rand = randomFrom('palm-paper-fiber');
  for (let index = 0; index < grain.data.length; index += 4) {
    const value = 224 + rand() * 29;
    grain.data.set([value, value, value, 255], index);
  }
  context.putImageData(grain, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  paperTextures.set(THREE, texture);
  return texture;
}

function frond(THREE, origin, angle, length, spread, arch, droop, tones) {
  const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
  const lateral = new THREE.Vector3(-direction.y, direction.x, 0);
  const sections = [0, .17, .34, .50, .66, .82, 1];
  const outline = sections.map((fraction, index) => {
    const profile = Math.sin(fraction * Math.PI) ** .85;
    const width = .32 + spread * profile * (index % 2 === 0 ? .81 : 1);
    const spine = origin.clone().addScaledVector(direction, length * fraction);
    spine.z += arch * Math.sin(Math.PI * fraction * .88) - droop * fraction ** 2;
    const side = spine.clone();
    side.z -= width * .49;
    return {
      spine, left: side.clone().addScaledVector(lateral, width),
      right: side.clone().addScaledVector(lateral, -width), fraction
    };
  });
  const positions = [];
  const colors = [];
  const uvs = [];
  function triangle(tone, ...vertices) {
    const color = tones[tone];
    for (const [vertex, u, v] of vertices) {
      positions.push(vertex.x, vertex.y, vertex.z);
      colors.push(color.r, color.g, color.b);
      uvs.push(u, v);
    }
  }
  for (let index = 1; index < outline.length; index++) {
    const a = outline[index - 1];
    const b = outline[index];
    const ca = [a.spine, .5, a.fraction];
    const cb = [b.spine, .5, b.fraction];
    const la = [a.left, 0, a.fraction];
    const lb = [b.left, 0, b.fraction];
    const ra = [a.right, 1, a.fraction];
    const rb = [b.right, 1, b.fraction];
    triangle(0, ca, cb, la);
    triangle(index % 3 === 0 ? 1 : 0, la, cb, lb);
    triangle(2, ca, ra, cb);
    triangle(index % 3 === 1 ? 3 : 2, ra, rb, cb);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shape.computeVertexNormals();
  return shape;
}

export function makePaperPalm(THREE, { seed = 'palm', scale = 1 } = {}) {
  const palm = new THREE.Group();
  palm.name = 'paper-palm';
  palm.scale.setScalar(scale);
  const random = randomFrom(seed);
  const grain = paperGrain(THREE);
  const paper = { roughness: .95, map: grain };
  const leafMaterial = new THREE.MeshStandardMaterial({ ...paper, side: THREE.DoubleSide, vertexColors: true });
  const trunkColors = [0x967450, 0xaf8e62, 0xa38157, 0xba9968, 0xa68a5c, 0xc19d6b];
  const trunkPoints = [[0,0,0], [0,0,8], [1.0,-.4,17], [2.8,-1,27], [4.1,-1.5,37], [4.8,-1.2,45], [4.15,-.8,51]];
  const radii = [4.15, 3.95, 3.55, 3.09, 2.75, 2.52, 2.15];
  function add(geometry, material) {
    const part = new THREE.Mesh(geometry, material);
    part.castShadow = true;
    part.receiveShadow = true;
    palm.add(part);
    return part;
  }

  const localUp = new THREE.Vector3(0, 1, 0);
  for (let index = 1; index < trunkPoints.length; index++) {
    const bottom = new THREE.Vector3(...trunkPoints[index - 1]);
    const top = new THREE.Vector3(...trunkPoints[index]);
    const axis = top.clone().sub(bottom);
    const shape = new THREE.CylinderGeometry(radii[index], radii[index - 1], axis.length() + .47, 6);
    const material = new THREE.MeshStandardMaterial({ ...paper, color: trunkColors[index - 1], flatShading: true });
    const part = add(shape, material);
    part.position.copy(bottom).lerp(top, .5);
    if (index === 1) part.position.z += .235;
    part.quaternion.setFromUnitVectors(localUp, axis.normalize());
  }

  const tip = new THREE.Vector3(...trunkPoints.at(-1));
  const bud = add(new THREE.IcosahedronGeometry(3.7, 0), new THREE.MeshStandardMaterial({ ...paper, color: 0x6e7847, flatShading: true }));
  bud.position.copy(tip);
  bud.scale.z = 1.17;
  const spin = random() * Math.PI * 2;
  for (let index = 0; index < 9; index++) {
    const upper = index >= 7;
    const phase = spin + index / 7 * Math.PI * 2 + (random() - .5) * .22 + (upper ? .48 : 0);
    const hue = (random() - .5) * .037;
    const tones = [0x789452, 0x859f5c, 0x4d703e, 0x63864b].map(color => new THREE.Color(color).offsetHSL(hue, 0, upper ? .075 : 0));
    const origin = tip.clone();
    origin.z += upper ? 1.4 : (index % 3 - 1) * 1.15;
    add(frond(THREE, origin, phase, upper ? 16 + random() * 3 : 30 + random() * 6,
      upper ? 3.8 : 5.5 + random() * 2, upper ? 12 : 8 + random() * 4, upper ? .8 : 12 + random() * 7, tones), leafMaterial);
  }
  return palm;
}
