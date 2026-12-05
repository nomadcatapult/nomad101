const radiansEpsilon = 1e-5;
const fullImage = { x: 0, y: 0, w: 1, h: 1 };

export const mapCornerSpan = height => height * .145;
export const mapCornerRestAngle = 2.04;
export const mapCornerPullAngle = .64;
export const mapCornerSegments = 12;

// Roll the sheet along a diagonal. X increases right and Y increases up.
export function curlPaperCorner(target, x, y, z, cornerX, cornerY, span, angle) {
  const diagonal = Math.SQRT1_2 * (x - cornerX + cornerY - y + span);
  if (!angle || diagonal <= 0) return target.set(x, y, z);
  const radius = Math.SQRT1_2 * span / angle;
  const theta = diagonal / radius;
  const retreat = Math.SQRT1_2 * (diagonal - radius * Math.sin(theta));
  return target.set(x - retreat, y + retreat, z + radius * (1 - Math.cos(theta)));
}

// A leaf lives under its hinge. World +X points right, world +Y points up
// the table. The UV rectangle describes a top-left slice of the full image.
export function createFoldLeaf(THREE, {
  width, height, pivot = 'left', texture, uv = fullImage, backColor = 0xe9d5ad,
  segments = 12, planeOffset = 0, cornerSpan = 0,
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
  const curlSpan = pivot === 'top' ? Math.max(0, Math.min(cornerSpan, width / 2, height / 2)) : 0;
  const detail = mapCornerSegments;
  const across = curlSpan ? [0, ...Array.from({ length: detail + 1 }, (_, i) => 1 - (1 - i / detail) * curlSpan / width)] : [0, 1];
  const strips = Array.from({ length: segments + 1 }, (_, i) => (i / segments) * (1 - curlSpan / run));
  if (curlSpan) for (let i = 1; i <= detail; i++) strips.push(1 - (1 - i / detail) * curlSpan / run);
  const columns = across.length;
  const positions = new Float32Array(strips.length * columns * 3);
  const coordinates = new Float32Array(strips.length * columns * 2);
  const indices = [];
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);

  for (let strip = 0; strip < strips.length; strip++) {
    const along = strips[strip];
    const fraction = reversed ? 1 - along : along;
    for (let column = 0; column < columns; column++) {
      const u = horizontal ? fraction : across[column];
      const v = horizontal ? across[column] : fraction;
      const vertex = strip * columns + column;
      const index = vertex * 2;
      coordinates[index] = uv.x + uv.w * u;
      coordinates[index + 1] = 1 - uv.y - uv.h * v;
      if (strip === strips.length - 1 || column === columns - 1) continue;
      const next = vertex + columns;
      if (positiveWinding) indices.push(vertex, vertex + 1, next, vertex + 1, next + 1, next);
      else indices.push(vertex, next, vertex + 1, vertex + 1, next, next + 1);
    }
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

  // The exposed right and bottom parts of the curl share its existing border.
  const edgeVertices = [];
  let edge, borderGeometry, borderMaterial, borderPositions;
  if (curlSpan) {
    const lastStrip = strips.length - 1;
    for (let strip = lastStrip - detail; strip <= lastStrip; strip++) edgeVertices.push(strip * columns + columns - 1);
    for (let column = columns - 2; column >= 1; column--) edgeVertices.push(lastStrip * columns + column);
    borderGeometry = new THREE.BufferGeometry();
    borderPositions = new THREE.BufferAttribute(new Float32Array(3 * edgeVertices.length), 3).setUsage(THREE.DynamicDrawUsage);
    borderGeometry.setAttribute('position', borderPositions);
    borderMaterial = new THREE.LineBasicMaterial({ color: 0xffd58e, transparent: true, opacity: .86, depthWrite: false });
    edge = new THREE.Line(borderGeometry, borderMaterial);
    edge.visible = false;
    group.add(edge);
  }

  let previousCurve;
  let previousCurl;
  const cornerPoint = new THREE.Vector3();
  function set({ angle, bend = .18, curl = 0, highlighted = false }) {
    group.rotation[horizontal ? 'y' : 'x'] = angle;
    const curvature = Math.sin(angle) * bend;
    const curve = Math.abs(curvature) < radiansEpsilon ? 0 : curvature;
    if (edge) edge.visible = highlighted && curl > 0;
    if (curve === previousCurve && curl === previousCurl) return;
    previousCurve = curve;
    previousCurl = curl;

    // Arc length follows the undeformed sheet. The tangent at the hinge is
    // fixed. The free edge reaches the requested bend angle at mid-turn.
    const radius = curve === 0 ? 0 : run / curve;
    for (let strip = 0; strip < strips.length; strip++) {
      const fraction = strips[strip];
      const theta = fraction * curve;
      const distance = curve === 0 ? run * fraction : radius * Math.sin(theta);
      const lift = radius * (1 - Math.cos(theta)) * liftDirection + planeOffset;
      for (let column = 0; column < columns; column++) {
        const vertex = strip * columns + column;
        const x = horizontal ? direction * distance : across[column] * width;
        const y = horizontal ? -across[column] * height : direction * distance;
        if (curl && curlSpan) {
          curlPaperCorner(cornerPoint, x, -fraction * height, lift, width, -height, curlSpan, curl);
          position.setXYZ(vertex, cornerPoint.x, y + cornerPoint.y + fraction * height, cornerPoint.z);
        } else position.setXYZ(vertex, x, y, lift);
      }
    }

    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    if (edge) {
      for (const [index, vertex] of edgeVertices.entries()) {
        borderPositions.setXYZ(index, position.getX(vertex) + .25, position.getY(vertex) - .25, position.getZ(vertex) + .4);
      }
      borderPositions.needsUpdate = true;
      borderGeometry.computeBoundingSphere();
    }
  }

  set({ angle: 0 });
  return {
    group, mesh, set,
    cornerPoint: curlSpan ? target => target.fromBufferAttribute(position, position.count - 1) : undefined,
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      front.dispose();
      reverse.dispose();
      borderGeometry?.dispose();
      borderMaterial?.dispose();
    },
  };
}
