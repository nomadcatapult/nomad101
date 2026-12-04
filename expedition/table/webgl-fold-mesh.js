const radiansEpsilon = 1e-5;
const fullImage = { x: 0, y: 0, w: 1, h: 1 };

// A leaf lives under its hinge. World +X points right, world +Y points up
// the table. The UV rectangle describes a top-left slice of the full image.
export function createFoldLeaf(THREE, {
  width, height, pivot = 'left', texture, uv = fullImage, backColor = 0xe9d5ad,
  segments = 12, planeOffset = 0,
}) {
  if (!['left', 'right', 'top', 'bottom'].includes(pivot)) throw new RangeError('Unknown paper hinge');
  if (!(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) {
    throw new RangeError('A leaf needs positive dimensions');
  }
  if (!Number.isInteger(segments) || segments < 1 || segments > 64) throw new RangeError('Invalid number of bend segments');

  const horizontal = pivot === 'left' || pivot === 'right';
  const reversed = pivot === 'right' || pivot === 'bottom';
  const positiveWinding = pivot === 'left' || pivot === 'bottom';
  const run = horizontal ? width : height;
  const direction = pivot === 'right' || pivot === 'top' ? -1 : 1;
  const liftDirection = horizontal ? -direction : direction;
  const positions = new Float32Array((segments + 1) * 6);
  const coordinates = new Float32Array((segments + 1) * 4);
  const indices = [];
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);

  for (let strip = 0; strip <= segments; strip++) {
    const along = strip / segments;
    const fraction = reversed ? 1 - along : along;
    for (let edge = 0; edge < 2; edge++) {
      const u = horizontal ? fraction : edge;
      const v = horizontal ? edge : fraction;
      const index = (strip * 2 + edge) * 2;
      coordinates[index] = uv.x + uv.w * u;
      coordinates[index + 1] = 1 - uv.y - uv.h * v;
    }
    if (strip === segments) break;
    const a = strip * 2;
    if (positiveWinding) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    else indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new THREE.BufferAttribute(coordinates, 2));
  geometry.setIndex(indices);
  const front = new THREE.MeshStandardMaterial({ map: texture ?? null, color: texture ? 0xffffff : 0xf2e0bc, roughness: .88 });
  front.shadowSide = THREE.DoubleSide;
  const reverse = new THREE.MeshStandardMaterial({ color: backColor, roughness: .91, side: THREE.BackSide });
  const mesh = new THREE.Mesh(geometry, front);
  const back = new THREE.Mesh(geometry, reverse);
  // The moving leaf casts onto the table. A thin sheet receiving the same hard
  // shadow produces a travelling dark overlay on its own print and back.
  mesh.castShadow = true;
  const group = new THREE.Group();
  group.add(mesh, back);

  let previousCurve;
  function set({ angle, bend = .18 }) {
    group.rotation[horizontal ? 'y' : 'x'] = angle;
    const curvature = Math.sin(angle) * bend;
    const curve = Math.abs(curvature) < radiansEpsilon ? 0 : curvature;
    if (curve === previousCurve) return;
    previousCurve = curve;

    // Arc length follows the undeformed sheet. The tangent at the hinge is
    // fixed. The free edge reaches the requested bend angle at mid-turn.
    const radius = curve === 0 ? 0 : run / curve;
    for (let strip = 0; strip <= segments; strip++) {
      const fraction = strip / segments;
      const theta = fraction * curve;
      const distance = curve === 0 ? run * fraction : radius * Math.sin(theta);
      const lift = radius * (1 - Math.cos(theta)) * liftDirection + planeOffset;
      for (let edge = 0; edge < 2; edge++) {
        const vertex = strip * 2 + edge;
        position.setXYZ(vertex, horizontal ? direction * distance : edge * width,
          horizontal ? -edge * height : direction * distance, lift);
      }
    }

    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }

  set({ angle: 0 });
  return {
    group, mesh, set,
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      front.dispose();
      reverse.dispose();
    },
  };
}
