import { makeBoard } from '../card-3d/card-geometry.js';

const rings = 34;

// A single texture for the moving print, made once when a corner leaves the desk.
// A minimum sheet with a protected warning can cross the stock tile boundary.
function printTexture(THREE, grain, ink, width, height) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(3, 1024 / Math.max(width, height));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  if (grain) {
    const tile = grain.image;
    const pitch=490, origin=height-pitch/2;
    for(let row=Math.floor(-origin/pitch);origin+row*pitch<height;row++){
      for(let col=0;col*pitch<width;col++){
        ctx.save();
        ctx.translate((col+(col&1))*pitch,origin+(row+(row&1))*pitch);
        ctx.scale(col&1?-1:1,row&1?-1:1);
        ctx.drawImage(tile,0,0,pitch,pitch);
        ctx.restore();
      }
    }
  }
  ctx.textBaseline = 'middle';
  const blocks=ink.querySelectorAll('.habitat-leaf > :not([hidden]),.reader-category,[data-paper-heading],.reader-heading h2,.reader-names,.reader-summary,.root-detail,.nacl-formula,.module-content-block h3,.module-prose p,.module-content-block .world-growth-eyebrow,.module-citations');
  for (const block of blocks) {
    if (!block.offsetHeight || !block.clientWidth) continue;
    const style = getComputedStyle(block);
    ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    ctx.fillStyle = style.color;
    const leading = parseFloat(style.lineHeight)||1.2*parseFloat(style.fontSize);
    let x=0, top=0;
    for(let parent=block;parent && parent!==ink && ink.contains(parent);parent=parent.offsetParent){
      x+=parent.offsetLeft; top+=parent.offsetTop;
    }
    ctx.save();
    ctx.beginPath();ctx.rect(x,top,block.clientWidth,block.offsetHeight);ctx.clip();
    let line = '', y = top + leading / 2;
    for (const word of block.textContent.trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > block.clientWidth) {
        ctx.fillText(line, x, y);
        y += leading;
        line = word;
      } else line = next;
    }
    ctx.fillText(line, x, y);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = grain?.anisotropy ?? 1;
  return texture;
}

function beginCurl(THREE, {grain, face, edge}, entry, snapshot) {
  const {width, height} = entry;
  const {ink} = snapshot;
  const geometry = makeBoard(THREE, {width, height, seed:snapshot.id + '/' + snapshot.mode,
    radius:6, irregularity:.8, rings});
  const cap = geometry.groups[0].count, count = geometry.index.count;
  geometry.clearGroups();
  geometry.addGroup(0, cap, 0);
  geometry.addGroup(cap, count - cap * 2, 1);
  geometry.addGroup(count - cap, cap, 2);
  const {position, normal} = geometry.attributes;
  const color = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  geometry.setAttribute('color', color);
  for (const buffer of [position, normal, color]) buffer.setUsage(THREE.DynamicDrawUsage);
  const front = face.clone(), back = face.clone(), rim = edge.clone();
  front.map = printTexture(THREE, grain, ink, width, height);
  front.vertexColors = true;
  front.bumpMap = null;
  back.color.setHex(0xf2dfbf);
  const mesh = new THREE.Mesh(geometry, [front, rim, back]);
  mesh.name = 'habitat-curl';
  mesh.castShadow = mesh.receiveShadow = true;
  entry.spread.add(mesh);
  entry.sheet.visible = false;
  const opacity = ink.style.opacity;
  ink.style.opacity = '0';
  return {mesh, original:position.array.slice(), normals:normal.array.slice(), ink, dispose() {
    ink.style.opacity = opacity;
    mesh.removeFromParent();
    geometry.dispose();
    front.map.dispose();
    front.dispose();
    rim.dispose();
    back.dispose();
    entry.sheet.visible = true;
  }};
}

// Bend a strip around a cylinder tangent to the untouched sheet, then continue
// along its tangent. The two faces keep their spacing and their original UVs.
function deform(entry, {curl, sheetBounds, rotation=0}, depth) {
  const {width, height, activeCurl:{mesh, original, normals}} = entry;
  const {position, normal, color} = mesh.geometry.attributes;
  const {corner, dx=0, dy=0, amount, close=0, toX, toY} = curl;
  const sx = corner.endsWith('w') ? 1 : -1, sy = corner.startsWith('n') ? -1 : 1;
  const ratio = Math.atan2(Math.abs(dy) + 12, Math.abs(dx) + 12);
  const angle = Math.PI / 4 + (ratio - Math.PI / 4) * .30;
  const nx = sx * Math.cos(angle), ny = sy * Math.sin(angle);
  const span = width * Math.abs(nx) + height * Math.abs(ny);
  const extent = Math.min(width, height) * .44 * amount;
  const bend = extent + (span * .51 - extent) * close;
  const radius = 7 + 5 * amount * (1 - close);
  const turn = 2.93 + close * .18;
  // Carry the release cue around the paper, visible even under a fingertip.
  const ready = curl.ready && !close;
  // Use the complete outer cap ring, including rounded and irregular edges.
  // A distance threshold would catch parts of the second ring on short sides.
  const stride = mesh.geometry.groups[0].count / (3 * (2*rings - 1));
  const rimEnd = 1 + stride * rings;
  mesh.material[1].color.setHex(close ? 0xd4bfa0 : ready ? 0xa61913 : 0xd44138);
  for (let i = 0, j = 0; i < position.count; i++, j += 3) {
    const x = original[j], y = original[j+1], z = (original[j+2] - .5) * depth;
    const distance = bend - (x * nx + y * ny + span / 2);
    const theta = Math.min(turn, Math.max(0, distance / radius));
    const extra = distance - radius * theta;
    const sin = Math.sin(theta), cos = Math.cos(theta);
    const delta = distance - radius * sin - extra * cos + z * sin;
    position.setXYZ(i, x + nx * delta, y + ny * delta, radius * (1-cos) + extra * sin + z * cos);
    const a = normals[j], b = normals[j+1], c = normals[j+2], along = nx * a + ny * b;
    const rotate = along * (cos - 1) + c * sin;
    normal.setXYZ(i, a + nx * rotate, b + ny * rotate, c * cos - along * sin);
    // Contact under the overhang is also visible when shadow maps are off.
    const shade = 1 - .32 * amount * Math.exp(-Math.abs(distance) / (5 + .24 * bend));
    const rim = !close && i>=rimEnd-stride && i<rimEnd;
    if (rim) color.setXYZ(i, shade, shade*(ready ? .025 : .14), shade*(ready ? .035 : .12));
    else color.setXYZ(i, shade, shade, shade);
  }
  position.needsUpdate = normal.needsUpdate = color.needsUpdate = true;
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
  const fly = close * close * (3 - 2 * close);
  const x = width / 2, y = height / 2;
  const u = Number.isFinite(toX) ? toX - sheetBounds.x - x : 0;
  const v = Number.isFinite(toY) ? toY - sheetBounds.y - y : 0;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  mesh.position.set(x + (u*c+v*s) * fly, -y + (u*s-v*c) * fly, 32 * Math.sin(fly * Math.PI));
  mesh.rotation.z = .17 * sx * sy * Math.sin(fly * Math.PI);
  mesh.scale.setScalar(Math.max(.001, 1 - fly * fly));
}

export function createHabitatCurl(THREE, stock) {
  function update(entry, snapshot) {
    const {curl, ink, progress} = snapshot;
    entry.sheet.name = 'habitat-paper';
    const bending = progress >= .999 && ink && (curl?.amount > 0 || curl?.close > 0);
    if (entry.activeCurl && (!bending || entry.activeCurl.ink !== ink)) {
      entry.activeCurl.dispose();
      entry.activeCurl = undefined;
    }
    if (!bending) return false;
    entry.activeCurl ??= beginCurl(THREE, stock, entry, snapshot);
    deform(entry, snapshot, stock.stockDepth);
    return true;
  }
  function drop(entry) {
    entry.activeCurl?.dispose();
  }
  return {update, drop};
}
