const radius = 2.2;
const sides = 12;
const pitch = 10.8;
const spacing = 0.6;
const capIndexCount = 6 * (sides - 2);
const shadowAcross = [-1, -0.5, 0, 0.5, 1];
const shadowOpacity = [0, 0.3, 1, 0.3, 0];

// The scale and rotation grips in scene-handles.js use the same three
// strands, groove depth, pitch, palette and rough cloth finish.
const palette = [0x14534c, 0x257864, 0x1e6c5b, 0x382c1b];

export function createTetherMesh(THREE, scene) {
  const group = new THREE.Group();
  group.name = 'article-tether';
  const cloth = new THREE.MeshStandardMaterial({roughness: 0.96, vertexColors: true});
  const shade = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide,
  });
  const cord = new THREE.Mesh(new THREE.BufferGeometry(), cloth);
  const shadow = new THREE.Mesh(new THREE.BufferGeometry(), shade);
  cord.receiveShadow = true;
  for (const mesh of [cord, shadow]) {
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    group.add(mesh);
  }
  group.visible = false;
  scene.add(group);

  const binding = [0x694124,0xc39759,0xab7339].map(value=>new THREE.Color(value));
  const tones = palette.map(value => new THREE.Color(value));
  let capacity = 0;
  let previousIndexCount = 0;
  const steps = [];
  const tangent = new THREE.Vector3();
  const across = new THREE.Vector3();
  const up = new THREE.Vector3();

  function makeGeometry(columns, colorSize, indexCount) {
    const geometry = new THREE.BufferGeometry();
    const attribute = (itemSize) => new THREE.BufferAttribute(
      new Float32Array(capacity * columns * itemSize), itemSize,
    ).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attribute(3));
    geometry.setAttribute('color', attribute(colorSize));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indexCount), 1));
    return geometry;
  }

  function allocate(rings) {
    if (capacity >= rings) return;
    capacity = Math.max(64, rings, capacity * 2);
    const segments = capacity - 1;
    cord.geometry.dispose();
    shadow.geometry.dispose();
    cord.geometry = makeGeometry(sides, 3, capIndexCount + segments * sides * 6);
    const columns = shadowAcross.length;
    shadow.geometry = makeGeometry(columns, 4, segments * (columns - 1) * 6);
    const indices = shadow.geometry.index.array;
    let cursor = 0;
    for (let row = 1; row < capacity; row++) {
      for (let column = 0; column < columns - 1; column++) {
        const end = row * columns + column;
        const start = end - columns;
        indices[cursor++] = start;
        indices[cursor++] = start + 1;
        indices[cursor++] = end + 1;
        indices[cursor++] = start;
        indices[cursor++] = end + 1;
        indices[cursor++] = end;
      }
    }
    previousIndexCount = 0;
  }

  function update(points) {
    // Bound mesh density when the card travels several screens away.
    const span=points.reduce((sum,b,i)=>i?sum+Math.hypot(b.x-points[i-1].x,b.y-points[i-1].y):0,0);
    const stride=Math.max(spacing,span/5500);
    let rings = 1;
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const distance = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      steps[i] = Math.ceil(distance / stride);
      rings += steps[i];
      length += distance;
    }
    group.visible = rings > 1;
    if (!group.visible) return;

    allocate(rings);
    const geometry = cord.geometry;
    const indices = geometry.index.array;
    const surface = geometry.attributes;
    const projection = shadow.geometry.attributes;
    let cursor = 0;
    const last = (rings - 1) * sides;
    for (let face = 1; face < sides - 1; face++) {
      indices[cursor++] = 0;
      indices[cursor++] = face + 1;
      indices[cursor++] = face;
      indices[cursor++] = last;
      indices[cursor++] = last + face;
      indices[cursor++] = last + face + 1;
    }

    let ring = 0;
    let travelled = 0;
    across.set(0, 1, 0);
    for (let i = 1; i < points.length; i++) {
      const count = steps[i];
      if (!count) continue;
      const a = points[i - 1], b = points[i];
      tangent.set(b.x - a.x, a.y - b.y, b.z - a.z);
      const distance = tangent.length();
      tangent.divideScalar(distance);

      // Average the incoming and outgoing directions at the endpoint.
      // Smooth sampled curves retain a continuous frame through each join.
      for (let j = (ring === 0 ? 0 : 1); j <= count; j++) {
        const fraction = j / count;
        const x = a.x + (b.x - a.x) * fraction;
        const y = -a.y + (a.y - b.y) * fraction;
        const z = a.z + (b.z - a.z) * fraction;
        const floor = a.floor + (b.floor - a.floor) * fraction;
        const startRadius = a.radius ?? radius, endRadius = b.radius ?? radius;
        const localRadius = startRadius + (endRadius - startRadius) * fraction;
        const s = travelled + distance * fraction;
        const next = j === count ? points[i + 1] : null;
        up.copy(tangent);
        if (next && steps[i + 1] !== 0) {
          const nextDistance = Math.hypot(next.x - b.x, b.y - next.y, next.z - b.z);
          up.x += (next.x - b.x) / nextDistance;
          up.y += (b.y - next.y) / nextDistance;
          up.z += (next.z - b.z) / nextDistance;
        }
        if (up.lengthSq() < 1e-8) up.copy(tangent);
        up.normalize();
        if (Math.hypot(up.x, up.y) > 1e-6) {
          across.set(-up.y, up.x, 0).normalize();
        }
        up.cross(across).normalize();

        const base = ring * sides;
        for (let side = 0; side < sides; side++) {
          const angle = 2 * Math.PI * (side / sides + s / pitch);
          const groove = side % 4 === 0;
          const bindingDistance=Math.min(s,length-s);
          const wrap = bindingDistance>2 && bindingDistance<9 && length>18;
          const r = localRadius * (wrap ? 1.29+.11*Math.sin(3.1*bindingDistance) : groove ? 0.76 : 1)
            * (Math.min(s, length - s) < 0.45 ? 0.75 : 1);
          const n = r * Math.cos(angle), h = r * Math.sin(angle);
          surface.position.setXYZ(base + side, x + n * across.x + h * up.x,
            y + n * across.y + h * up.y, z + h * up.z);
          const tone = wrap ? binding[Math.floor(bindingDistance*1.5)%3] : tones[groove ? 3 : Math.floor(side / 4)];
          surface.color.setXYZ(base + side, tone.r, tone.g, tone.b);
          if (!ring) continue;
          const p = base + side, q = base + (side + 1) % sides;
          indices[cursor++] = p - sides;
          indices[cursor++] = q - sides;
          indices[cursor++] = q;
          indices[cursor++] = p - sides;
          indices[cursor++] = q;
          indices[cursor++] = p;
        }
        const lift = Math.max(0, z - floor - localRadius);
        const width = localRadius * 2.1 + Math.min(lift, 24) * 0.22;
        const endFade = Math.min(1, Math.min(s, length - s) / Math.min(radius * 1.5, length / 2));
        const opacity = 0.46 * Math.exp(-lift / 12) * Math.max(0, endFade);
        for (let column = 0; column < shadowAcross.length; column++) {
          const index = ring * shadowAcross.length + column;
          const offset = shadowAcross[column] * width;
          projection.position.setXYZ(index, x + across.x * offset + .75, y + across.y * offset - .95, floor + 0.1);
          projection.color.setXYZW(index, 0.09, 0.05, 0.023, opacity * shadowOpacity[column]);
        }
        ring++;
      }
      travelled += distance;
    }

    indices.fill(0, cursor, previousIndexCount);
    previousIndexCount = cursor;
    geometry.index.needsUpdate = true;
    geometry.setDrawRange(0, cursor);
    geometry.computeVertexNormals();
    shadow.geometry.setDrawRange(0, (rings - 1) * (shadowAcross.length - 1) * 6);
    for (const attributes of [surface, projection]) {
      attributes.position.needsUpdate = true;
      attributes.color.needsUpdate = true;
    }
  }

  return {group, update, dispose() {
    group.removeFromParent();
    for (const mesh of [cord, shadow]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }};
}
