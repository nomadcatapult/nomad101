import { makeBoard } from '../card-3d/card-geometry.js';
import { curlLimit } from './habitat-resize.js?v=161b';

import {printTexture} from './scene-curl-print.js?v=151a';

// Cut the actual bevel and both caps at the same cylinder generators.
// Radial board rings alone let long triangles bridge the curved edge.
const arcSteps = 16, cutCount = arcSteps + 3;

function curlSurface(THREE, width, height, seed) {
  const board = makeBoard(THREE, {width, height, seed, radius:6, irregularity:.8, rings:2});
  const original = board.attributes.position.array, normals = board.attributes.normal.array;
  const source = board.index.array, cap = board.groups[0].count, stride = cap / 9;
  // Keep one narrow ring for the red release cue. UVs follow the stock,
  // including new vertices created by cuts through this ring.
  for (let i=1; i<=stride; i++) {
    const k = 3 * (i+stride);
    original[3*i] = original[k] * (1-6/width);
    original[3*i+1] = original[k+1] * (1-6/height);
  }
  const count = original.length / 3;
  const geometry = new THREE.BufferGeometry();
  // Each cut splits an edge at most once and adds at most two triangles
  // per source triangle. The two duplicated cap boundaries add four rims.
  const maxVertices = count + (source.length/2 + 2*stride) * cutCount;
  function dynamic(array, size) {
    return new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
  }
  for (const name of ['position','normal','uv','color']) {
    const size = name==='uv' ? 2 : 3;
    geometry.setAttribute(name, dynamic(new Float32Array(maxVertices*size),size));
  }
  const Index = maxVertices>65535 ? Uint32Array : Uint16Array;
  geometry.setIndex(dynamic(new Index(source.length * (1+2*cutCount)),1));
  for (let i=0; i<3; i++) geometry.addGroup(0,0,i);
  geometry.boundingBox = new THREE.Box3();
  geometry.boundingSphere = new THREE.Sphere();
  board.dispose();
  return {geometry, original, normals, source, cap, stride, distances:new Float64Array(count),
    cuts:new Float64Array(cutCount), intersections:new Map(), previousCount:0};
}

function sliceSurface(surface, radius, falloff, vertex) {
  const {geometry, source, cap, distances, cuts, intersections} = surface;
  cuts[0] = -falloff*4;
  cuts[1] = -falloff*1.35;
  for (let i=0;i<=arcSteps;i++) cuts[2+i] = Math.PI * radius * i / arcSteps;
  intersections.clear();
  let vertices = distances.length, cursor = 0;
  const indices = geometry.index.array;
  function cross(a,b,k) {
    const d = cuts[k];
    if (d===distances[a]) return a;
    if (d===distances[b]) return b;
    const key = (a*distances.length+b)*cutCount+k;
    let i = intersections.get(key);
    if (i===undefined) {
      i = vertices++;
      intersections.set(key,i);
      vertex(i,a,b,(d-distances[a])/(distances[b]-distances[a]),d);
    }
    return i;
  }
  let reversed;
  function triangle(a,b,c) {
    if (a===b || b===c || a===c) return;
    indices[cursor++] = a;
    indices[cursor++] = reversed ? c : b;
    indices[cursor++] = reversed ? b : c;
  }
  // Walk a→b→c and a→c in order of increasing distance. The strip
  // containing b gets one extra triangle, without a T-junction at b.
  for (let j=0; j<source.length; j+=3) {
    if (j===cap || j===source.length-cap) geometry.groups[j===cap?1:2].start = cursor;
    let a=source[j], b=source[j+1], c=source[j+2];
    reversed=false;
    if (distances[a]>distances[b]) { const t=a; a=b; b=t; reversed=true; }
    if (distances[b]>distances[c]) { const t=b; b=c; c=t; reversed=!reversed; }
    if (distances[a]>distances[b]) { const t=a; a=b; b=t; reversed=!reversed; }
    let p=a, q=a, past=false;
    if (distances[c]>cuts[0] && distances[a]<cuts[cutCount-1]) {
      for (let k=0; k<cutCount && cuts[k]<distances[c]; k++) {
        if (cuts[k]<=distances[a]) continue;
        if (!past && cuts[k]>=distances[b]) {
          triangle(q,p,b);
          p=b;
          past=true;
        }
        const left=past ? cross(b,c,k) : cross(a,b,k), right=cross(a,c,k);
        triangle(q,p,left);
        triangle(q,left,right);
        p=left; q=right;
      }
    }
    if (!past) { triangle(q,p,b); p=b; }
    triangle(q,p,c);
  }
  for (let i=0;i<3;i++) {
    const group=geometry.groups[i];
    group.count=(geometry.groups[i+1]?.start??cursor)-group.start;
  }
  geometry.setDrawRange(0,cursor);
  const {position,normal,color,uv} = geometry.attributes;
  if (vertices<surface.previousCount) color.array.fill(0,vertices*3,surface.previousCount*3);
  surface.previousCount=vertices;
  for (const attr of [position,normal,color,uv,geometry.index]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0,attr===geometry.index ? cursor : vertices*attr.itemSize);
    attr.needsUpdate=true;
  }
  geometry.boundingBox.makeEmpty();
  const {min,max} = geometry.boundingBox;
  for(let i=0;i<vertices;i++) {
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    min.x=Math.min(min.x,x);min.y=Math.min(min.y,y);min.z=Math.min(min.z,z);
    max.x=Math.max(max.x,x);max.y=Math.max(max.y,y);max.z=Math.max(max.z,z);
  }
  geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
}

function beginCurl(THREE, {grain, face, edge}, entry, snapshot) {
  const {width, height} = entry;
  const {ink} = snapshot;
  const surface = curlSurface(THREE,width,height,snapshot.id + '/' + snapshot.mode);
  const {geometry} = surface;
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
  return {mesh, ...surface, rimColor:rim.color.clone(), ink, dispose() {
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
  const {position, normal, color, uv} = mesh.geometry.attributes;
  const {corner, dx=0, dy=0, amount, close=0, toX, toY} = curl;
  const sx = corner.endsWith('w') ? 1 : -1, sy = corner.startsWith('n') ? -1 : 1;
  // Limit the held corner independently of its direction. Only the release
  // animation (close) may carry the fold across the entire sheet.
  const limit = curlLimit(entry), travel = Math.min(Math.hypot(dx,dy),limit);
  // Keep the crease local when steering an already raised corner along
  // an edge. Continuous projection onto this cone cannot switch corners
  // or let the cylinder run parallel to (and lift) a whole side.
  const uAxis = Math.max(Math.abs(dx),.48*Math.abs(dy));
  const vAxis = Math.max(Math.abs(dy),.48*Math.abs(dx));
  const length = Math.hypot(uAxis,vAxis);
  const nx = length ? sx*uAxis/length : sx*Math.SQRT1_2;
  const ny = length ? sy*vAxis/length : sy*Math.SQRT1_2;
  const span = width * Math.abs(nx) + height * Math.abs(ny);
  // At a half-turn the tip advances by 2d - pi*r and rises by 2r.
  // Solve for the cylinder's tangent from the requested displacement.
  // The rim is rounded, so its tracked vertex is inset from the ideal corner.
  const r = Math.max(.001,Math.min(curl.radius??7,7,travel*.30,limit*.13));
  const tip=entry.activeCurl.tip;
  const inset=tip ? tip.x*nx+tip.y*ny+span/2 : 0;
  // On a bevel the vertex nearest the square corner need not be the
  // outermost one along a skewed stroke. Bound the latter as well.
  let outer=inset;
  for(let i=0;i<original.length;i+=3)
    outer=Math.min(outer,original[i]*nx+original[i+1]*ny+span/2);
  const extent = Math.min(inset+travel/2,outer+limit/2)+Math.PI*r/2;
  const bend = extent + (span * .51 - extent) * close;
  const radius = r+(7-r)*close;
  const turn = Math.PI;
  // Carry the release cue around the paper, visible even under a fingertip.
  const ready = curl.ready && !close && !curl.closing;
  // Use the complete outer cap ring, including rounded and irregular edges.
  // A distance threshold would catch parts of the second ring on short sides.
  const {stride, distances} = entry.activeCurl;
  const falloff=5 + .24*bend;
  function red(i) { return ready && i>stride && i<=2*stride ? 1 : 0; }
  if(ready)mesh.material[1].color.setHex(0xa61913);
  else mesh.material[1].color.copy(entry.activeCurl.rimColor);
  function vertex(i,from,to,t,distance) {
    const j=from*3,k=to*3,u=1-t;
    const x=original[j]*u+original[k]*t, y=original[j+1]*u+original[k+1]*t;
    const z=(original[j+2]*u+original[k+2]*t-.5)*depth;
    uv.setXY(i, x/width+.5, y/height+.5);
    const theta = Math.min(turn, Math.max(0, distance / radius));
    const extra = distance - radius * theta;
    const sin = Math.sin(theta), cos = Math.cos(theta);
    const delta = distance - radius * sin - extra * cos + z * sin;
    position.setXYZ(i, x + nx * delta, y + ny * delta, radius * (1-cos) + extra * sin + z * cos);
    const a=normals[j]*u+normals[k]*t,b=normals[j+1]*u+normals[k+1]*t,c=normals[j+2]*u+normals[k+2]*t;
    const along = nx * a + ny * b;
    const rotate = along * (cos - 1) + c * sin;
    normal.setXYZ(i, a + nx * rotate, b + ny * rotate, c * cos - along * sin);
    // Contact under the overhang is also visible when shadow maps are off.
    const shade = 1 - .32 * amount * Math.exp(-Math.abs(distance) / falloff);
    const cue=red(from)*u+red(to)*t;
    color.setXYZ(i, shade, shade*(1-.975*cue), shade*(1-.965*cue));
  }
  for(let i=0;i<distances.length;i++) {
    distances[i]=bend-(original[i*3]*nx+original[i*3+1]*ny+span/2);
    vertex(i,i,i,0,distances[i]);
  }
  sliceSurface(entry.activeCurl,radius,falloff,vertex);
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
    const bending = (progress >= .999 || curl?.closing) && ink && (curl?.amount > 0 || curl?.close > 0);
    if (entry.activeCurl && (!bending || entry.activeCurl.ink !== ink)) {
      entry.activeCurl.dispose();
      entry.activeCurl = undefined;
    }
    if (!bending) return false;
    entry.activeCurl ??= beginCurl(THREE, stock, entry, snapshot);
    if(!entry.activeCurl.tip){
      const {corner}=curl;
      const x=(corner.endsWith('w')?-1:1)*entry.width/2;
      const y=(corner.startsWith('n')?1:-1)*entry.height/2;
      const {original}=entry.activeCurl;
      let best=Infinity;
      for(let i=0;i<original.length;i+=3){
        if(original[i+2]<.49)continue;
        const d=(original[i]-x)**2+(original[i+1]-y)**2;
        if(d<best){
          entry.activeCurl.tip={x:original[i],y:original[i+1],index:i/3};
          best=d;
        }
      }
    }
    // A root's normal return to the card already owns the animation clock.
    // Keep its bent mesh until landing instead of showing a flat first frame.
    deform(entry,curl.closing?{...snapshot,curl:{...curl,close:1-progress}}:snapshot,stock.stockDepth);
    return true;
  }
  function drop(entry) {
    entry.activeCurl?.dispose();
  }
  return {update, drop};
}
