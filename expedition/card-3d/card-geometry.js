const quarterTurn = Math.PI / 2;

function seedNumber(value) {
  let hash = 2166136261;
  for (const character of String(value)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296;
}

function boardOutline(width, height, radius, seed, irregularity, fineEdge) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const cornerX = halfWidth - radius;
  const cornerY = halfHeight - radius;
  const arcLength = radius * quarterTurn;
  const perimeter = 4 * (cornerX + cornerY + arcLength);
  const outline = [];
  const frequencies = fineEdge ? [[9, .18], [23, .27], [79, .23], [127, .11], [199, .09]]
    : [[5, .51], [11, .27], [19, .15], [31, .07]];
  const waves = frequencies.map(([frequency, strength]) => ({
    frequency, strength, phase: seedNumber(`${seed}/${frequency}`) * Math.PI * 2
  }));
  let covered = 0;

  function add(x, y, normalX, normalY, distance) {
    const fraction = (covered + distance) / perimeter;
    const sweep = fraction * Math.PI * 2;
    const deviation = irregularity * waves.reduce((result, wave) =>
      result + wave.strength * Math.sin(sweep * wave.frequency + wave.phase), 0);
    outline.push({ x: x + normalX * deviation, y: y + normalY * deviation, normalX, normalY, fraction });
  }

  function line(x, y, dx, dy, normalX, normalY) {
    const length = Math.hypot(dx, dy);
    const steps = fineEdge ? Math.max(1, Math.ceil(length / 1.6)) : Math.max(1, Math.min(32, Math.ceil(length / 11)));
    for (let step = 0; step < steps; step++) {
      const fraction = step / steps;
      add(x + dx * fraction, y + dy * fraction, normalX, normalY, length * fraction);
    }
    covered += length;
  }

  function corner(x, y, start) {
    const steps = fineEdge ? 14 : 5;
    for (let step = 0; step < steps; step++) {
      const fraction = step / steps;
      const angle = start + quarterTurn * fraction;
      const normalX = Math.cos(angle);
      const normalY = Math.sin(angle);
      add(x + radius * normalX, y + radius * normalY, normalX, normalY, arcLength * fraction);
    }
    covered += arcLength;
  }

  line(cornerX, halfHeight, -2 * cornerX, 0, 0, 1);
  corner(-cornerX, cornerY, quarterTurn);
  line(-halfWidth, cornerY, 0, -2 * cornerY, -1, 0);
  corner(-cornerX, -cornerY, 2 * quarterTurn);
  line(-cornerX, -halfHeight, 2 * cornerX, 0, 0, -1);
  corner(cornerX, -cornerY, 3 * quarterTurn);
  line(halfWidth, -cornerY, 0, 2 * cornerY, 1, 0);
  corner(cornerX, cornerY, 0);

  // Keep dimensional and hit-test bounds centered even when opposite edges have different profiles.
  const xs = outline.map(point => point.x);
  const ys = outline.map(point => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  for (const point of outline) {
    point.x = (point.x - minX) / spanX * width - halfWidth;
    point.y = (point.y - minY) / spanY * height - halfHeight;
  }

  return outline;
}

// Same indexed area-weighted normals as Three, for our packed Float32
// boards only. Accumulate in triangle order, rounding after each write.
export function updateBoardNormals(geometry) {
  const p = geometry.attributes.position.array;
  const indices = geometry.index.array;
  const normal = geometry.attributes.normal;
  const n = normal.array;
  n.fill(0);
  for (let i=0; i<indices.length; i+=3) {
    const a = indices[i]*3, b = indices[i+1]*3, c = indices[i+2]*3;
    const ux = p[c]-p[b], uy = p[c+1]-p[b+1], uz = p[c+2]-p[b+2];
    const vx = p[a]-p[b], vy = p[a+1]-p[b+1], vz = p[a+2]-p[b+2];
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx;
    n[a]+=x; n[a+1]+=y; n[a+2]+=z;
    n[b]+=x; n[b+1]+=y; n[b+2]+=z;
    n[c]+=x; n[c+1]+=y; n[c+2]+=z;
  }
  for (let i=0; i<n.length; i+=3) {
    const x = n[i], y = n[i+1], z = n[i+2];
    const inv = 1 / (Math.sqrt(x*x+y*y+z*z) || 1);
    n[i]=x*inv; n[i+1]=y*inv; n[i+2]=z*inv;
  }
  normal.needsUpdate = true;
}

export function makeBoard(THREE, { width = 190, height = 304, radius = 7, seed = 'card', irregularity = 0.7, fineEdge = false, rings = 1 } = {}) {
  const minimumEdge = Math.min(width, height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || minimumEdge <= 0) {
    throw new RangeError('Board dimensions must be finite and positive.');
  }

  const cornerRadius = Math.min(Math.max(Number.isFinite(radius) ? radius : 7, minimumEdge * 0.012), minimumEdge * 0.46);
  const roughness = Number.isFinite(irregularity) ? Math.min(Math.max(irregularity, 0), cornerRadius * 0.28) : 0;
  const outline = boardOutline(width, height, cornerRadius, seed, roughness, fineEdge);
  const count = outline.length;
  const bevel = Math.min(1.2, cornerRadius * 0.34, minimumEdge * 0.028);
  const positions = [];
  const uvs = [];
  const indices = [];

  function vertex(x, y, z, sideU) {
    positions.push(x, y, z);
    if (sideU === undefined) uvs.push(x / width + 0.5, y / height + 0.5);
    else uvs.push(sideU, z + .5);
  }

  function ring(inset, z, side = false) {
    const start = positions.length / 3;
    for (const point of outline) {
      vertex(point.x - point.normalX * inset, point.y - point.normalY * inset, z, side ? point.fraction : undefined);
    }
    if (side) {
      const point = outline[0];
      vertex(point.x - point.normalX * inset, point.y - point.normalY * inset, z, 1);
    }
    return start;
  }

  function cap(inset, z, top) {
    const center = positions.length / 3;
    vertex(0, 0, z);
    let start;
    for (let step = 1; step <= rings; step++) {
      const previous = start;
      start = positions.length / 3;
      for (const p of outline) vertex((p.x-p.normalX*inset)*step/rings, (p.y-p.normalY*inset)*step/rings, z);
      if (step === 1) continue;
      for (let i=0; i<count; i++) {
        const j = (i+1)%count;
        const a=previous+i, b=previous+j, c=start+i, d=start+j;
        if (top) indices.push(a,c,d, a,d,b);
        else indices.push(a,d,c, a,b,d);
      }
    }
    start = center+1;
    for (let side = 0; side < count; side++) {
      const current = start + side;
      const next = start + (side + 1) % count;
      if (top) indices.push(center, current, next);
      else indices.push(center, next, current);
    }
  }

  // Duplicate the cap rim so edge smoothing does not bend the printed face normals.
  cap(bevel, 0.5, true);
  const faceCount = indices.length;
  const rims = [[bevel, .5], [bevel * .3, .43], [0, .28], [0, -.3], [bevel * .22, -.44], [bevel * .71, -.5]]
    .map(([inset, z]) => ring(inset, z, fineEdge));
  for (let index = 1; index < rims.length; index++) {
    const upper = rims[index - 1];
    const lower = rims[index];
    for (let side = 0; side < count; side++) {
      const next = fineEdge ? side + 1 : (side + 1) % count;
      indices.push(upper + side, lower + side, upper + next, upper + next, lower + side, lower + next);
    }
  }
  cap(bevel * 0.71, -0.5, false);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.addGroup(0, faceCount, 0);
  geometry.addGroup(faceCount, indices.length - faceCount, 1);
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(positions.length),3));
  updateBoardNormals(geometry);
  if (fineEdge) {
    const normals = geometry.getAttribute('normal');
    const normal = new THREE.Vector3();
    const adjacent = new THREE.Vector3();
    for (const start of rims) {
      normal.fromBufferAttribute(normals, start).add(adjacent.fromBufferAttribute(normals, start + count)).normalize();
      normals.setXYZ(start, normal.x, normal.y, normal.z);
      normals.setXYZ(start + count, normal.x, normal.y, normal.z);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
