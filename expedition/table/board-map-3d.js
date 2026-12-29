import {createMapColorGuard} from './board-map-color.js?v=116c';
import * as THREE from '../card-3d/vendor/three.core.js';
import { curlPaperCorner, mapCornerSpan, mapCornerSegments, mapCornerRestAngle, mapCornerPullAngle } from './webgl-fold-mesh.js';

// Wait for the camera to settle before allocating or uploading a different print.
// The small print still oversamples the viewport at the exit threshold.
export function useMapOverview(current, compact, projectedWidth, settled, visible = true) {
  if (!compact) return false;
  if (!settled) return current;
  return !visible || projectedWidth < (current ? 960 : 750);
}

// Screen pixels per full-resolution texel. Reserve headroom for panning.
// A tile can regain detail while moving, but only shrinks again at rest.
export function useSmallTile(size, previous, settled) {
  if (previous === false && !settled) return false;
  return size < (previous ? .47 : .38);
}

function halfSize(source) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(source.width / 2);
  canvas.height = Math.round(source.height / 2);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function createMapPaper(renderer, rect, {print, ink, closeInk, lettering, tiles, legend}, invalidate, compactStart = false) {
  const group = new THREE.Group();
  const colorGuard=createMapColorGuard(renderer,invalidate);
  let texture = new THREE.Texture(print);
  colorGuard?.watch(texture,true);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  let ready = false;
  let disposed = false;
  function prepareTexture() {
    if (disposed) return;
    // Choose the first level before allocating storage for the print.
    ready = true;
    if (compactStart) setPrintScale(true);
    if (!reduced) texture.needsUpdate = true;
    renderer.initTexture?.(texture);
    invalidate();
  }
  print.decode().then(prepareTexture).catch(() => {});
  const side = new THREE.MeshBasicMaterial({color:0xc4ad83, toneMapped:false, side:THREE.DoubleSide});
  const face = new THREE.MeshBasicMaterial({map:texture, alphaTest:.42, toneMapped:false});
  const thickness = rect.elevation - rect.bottom;
  const corner = { x: rect.width / 2, y: -rect.height / 2, span: mapCornerSpan(rect.height) };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let gripProgress = 0;
  const paper = makeCurlPlane(corner, rect.width, rect.height);
  const mapGeometry = paper.geometry;
  const top = new THREE.Mesh(mapGeometry, face);
  top.position.z = rect.elevation;
  const stock = makeCurlStock(corner, rect.stockInset, thickness);
  const stockMesh = new THREE.Mesh(stock.geometry, side);
  stockMesh.position.z = rect.elevation;
  const curlGeometry = new THREE.BufferGeometry();
  curlGeometry.setAttribute('position', mapGeometry.getAttribute('position'));
  curlGeometry.setAttribute('uv', mapGeometry.getAttribute('uv'));
  curlGeometry.setIndex(paper.cornerIndices);
  const depthMaterial = new THREE.MeshDepthMaterial({ depthPacking:THREE.RGBADepthPacking, map:texture,
    alphaTest:.42, side:THREE.DoubleSide });
  const caster = new THREE.Mesh(curlGeometry, new THREE.MeshBasicMaterial({map:texture, alphaTest:.42, colorWrite:false, depthWrite:false}));
  caster.name = 'map-corner-shadow';
  caster.material.shadowSide = THREE.DoubleSide;
  caster.customDepthMaterial = depthMaterial;
  caster.castShadow = true;
  // The front is already printed by `top`; only the depth pass should draw this mesh.
  caster.position.z = rect.elevation;
  const back = new THREE.Mesh(curlGeometry, new THREE.MeshStandardMaterial({color:0xd6c298, roughness:.91, side:THREE.BackSide}));
  back.name = 'map-corner-reverse';
  back.geometry.setAttribute('normal', mapGeometry.getAttribute('normal'));
  back.position.z = rect.elevation;
  const rim = makeCurlRim(corner);
  rim.mesh.position.z = rect.elevation;
  group.add(top, stockMesh, caster, back, rim.mesh);

  // The paper's contact shadow is a static decal. It needs no shadow-map pass.
  const contactShade = makeContactShade(rect);
  group.add(contactShade);

  const tileMeshes = new Map();
  const {columns, rows, width, height, gutter} = rect.tiles;
  const tileWidth = rect.width / columns;
  const tileHeight = rect.height / rows;
  const tileGeometry = new THREE.PlaneGeometry(tileWidth, tileHeight);

  function createInkTexture(canvas) {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    // This texture changes on each selection and already matches the display scale.
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    return map;
  }

  const revealPhase = {value:1};

  function inkPlane(canvas, offset, order) {
    const material = new THREE.MeshBasicMaterial({map:createInkTexture(canvas), transparent:true, depthWrite:false, toneMapped:false});
    material.tableEffect = {kind:'ink', revealPhase};
    material.customProgramCacheKey = () => 'nomad-map-ink-reveal';
    material.onBeforeCompile = shader => {
      shader.uniforms.inkRevealPhase = revealPhase;
      shader.fragmentShader = 'uniform float inkRevealPhase;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        if (inkRevealPhase < 1.0) {
          float start = inkRevealPhase * 1.42;
          float front = 1.0 - smoothstep(start - .42, start, vMapUv.x);
          float fade = inkRevealPhase * inkRevealPhase * (3.0 - 2.0 * inkRevealPhase);
          diffuseColor.a *= mix(fade, front, .55);
        }
      `);
    };
    const mesh = new THREE.Mesh(mapGeometry, material);
    mesh.position.z = rect.elevation + offset;
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  }
  const overview = inkPlane(ink, .019, 1);
  const detail = inkPlane(closeInk, .024, 2);
  // Same program as overview. Do not allocate the large ink texture just
  // to compile the shader while the map is offscreen.
  detail.userData.skipWarmup = true;
  const captions = createMapLettering(rect, lettering);
  group.add(captions);

  let reduced = false;
  let smallPrint, smallLettering;
  function setPrintScale(next) {
    if (next === reduced || !ready) return;
    if (next) {
      smallPrint ??= halfSize(print);
      smallLettering ??= halfSize(lettering.canvas);
      if (!smallPrint || !smallLettering) return;
    }
    // Immutable GPU storage requires new textures. All depth passes use the same
    // alpha silhouette as the front, including the lifted corner.
    function replace(previous, image) {
      const map = new THREE.Texture(image);
      map.colorSpace = previous.colorSpace;
      map.anisotropy = previous.anisotropy;
      map.needsUpdate = true;
      previous.dispose();
      return map;
    }
    texture = replace(texture, next ? smallPrint : print);
    if(!next)colorGuard?.watch(texture,true);
    face.map = caster.material.map = depthMaterial.map = texture;
    captions.material.map = replace(captions.material.map, next ? smallLettering : lettering.canvas);
    reduced = next;
  }

  const legendTexture = new THREE.CanvasTexture(legend.canvas);
  legendTexture.colorSpace = THREE.SRGBColorSpace;
  legendTexture.anisotropy = 4;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(legend.width, legend.height),
    new THREE.MeshBasicMaterial({map:legendTexture, transparent:true, depthWrite:false, toneMapped:false}));
  label.name = 'map-range-legend';
  label.position.set(legend.x + legend.width/2 - rect.width/2, rect.height/2 - legend.y - legend.height/2, rect.elevation + .032);
  label.renderOrder = 3;
  label.visible = false;
  group.add(label);
  let legendRevision = -1;

  const shadowGeometry = new THREE.BufferGeometry();
  shadowGeometry.setAttribute('position', mapGeometry.getAttribute('position'));
  shadowGeometry.setIndex(paper.flatIndices);
  const shadow = new THREE.Mesh(shadowGeometry, new THREE.ShadowMaterial({opacity:.47, depthWrite:false}));
  shadow.position.z = rect.elevation + .045;
  shadow.receiveShadow = true;
  shadow.renderOrder = 4;
  shadow.visible = false;
  group.add(shadow);
  group.position.set(rect.x + rect.width / 2, -rect.y - rect.height / 2, 0);

  let currentOverview = 0;
  let currentClose = 0;
  let tileRevision = -1;
  let tileUploadPending = false;
  const lastTile = makeCurlPlane(corner, tileWidth, tileHeight);

  function applyCurl() {
    const angle = mapCornerRestAngle + gripProgress * mapCornerPullAngle;
    paper.set(angle);
    lastTile.set(angle);
    stock.set(angle);
    rim.set(angle);
    curlGeometry.computeBoundingSphere();
    shadowGeometry.computeBoundingSphere();
  }
  applyCurl();

  function cornerGripPoint() {
    if (disposed) return null;
    const worldPoint = curlPaperCorner(new THREE.Vector3(), corner.x, corner.y, rect.elevation,
      corner.x, corner.y, corner.span, mapCornerRestAngle + gripProgress * mapCornerPullAngle);
    group.localToWorld(worldPoint);
    const direction = new THREE.Vector3(-1, 1, 0).transformDirection(group.matrixWorld);
    return { x: worldPoint.x, y: -worldPoint.y, z: worldPoint.z, direction: { x: direction.x, y: -direction.y } };
  }

  function releaseTileMap(mesh) {
    const map = mesh.material.map;
    map.dispose();
    if (mesh.userData.small) map.image.width = map.image.height = 0;
  }

  function removeTile(key, mesh) {
    group.remove(mesh);
    releaseTileMap(mesh);
    mesh.material.dispose();
    tileMeshes.delete(key);
  }

  // Perspective magnification is bounded by hypot(1, cx/f, cy/f) divided
  // by depth. Evaluate the nearest corner of the whole flat tile, with the
  // map rotation and the actual render-buffer density, not screen DPR.
  function tileScale(camera, projectedWidth) {
    const {normal:n, cx, cy, focal} = camera.optics;
    const {zoom, x, y} = camera.pose;
    const co = Math.cos(group.rotation.z), si = Math.sin(group.rotation.z);
    const sx = (n[0]*co-n[1]*si)*tileWidth*zoom/focal;
    const sy = (-n[0]*si-n[1]*co)*tileHeight*zoom/focal;
    const minDepth = 1 - (n[0]*(x+zoom*group.position.x-cx) + n[1]*(y-zoom*group.position.y-cy)
      + n[2]*(rect.elevation+.011)*zoom)/focal - (Math.abs(sx)+Math.abs(sy))/2;
    const pitch = projectedWidth/rect.width * Math.hypot(1,cx/focal,cy/focal) * Math.max(tileWidth/width,tileHeight/height);
    return (column,row) => pitch / Math.max(.001,minDepth-sx*(column+.5-columns/2)-sy*(rows/2-row-.5));
  }

  let allowSmall = true;
  function syncTiles(camera, projectedWidth, settled) {
    const scale = camera && tiles.records.size && allowSmall ? tileScale(camera,projectedWidth) : null;
    if (tileRevision === tiles.revision && !tileUploadPending && !camera) return false;
    if (tileRevision !== tiles.revision) {
      tileRevision = tiles.revision;
      for (const [key, mesh] of tileMeshes) {
        const record = tiles.records.get(key);
        if (!record) removeTile(key, mesh);
        else mesh.visible = record.active;
      }
    }
    tileUploadPending = false;
    let uploaded = false;
    for (const [key, record] of tiles.records) {
      if (!record.ready || !record.active) continue;
      const old = tileMeshes.get(key);
      const curled = record.column === columns - 1 && record.row === rows - 1;
      const size = scale && !curled ? scale(record.column,record.row) : 1;
      const reduce = useSmallTile(size, old?.userData.small, settled);
      if (old && old.userData.small === reduce) continue;
      if (uploaded) {
        tileUploadPending = true;
        break;
      }
      const small = reduce && halfSize(record.image);
      if (reduce && !small) allowSmall = false;
      const map = new THREE.Texture(small || record.image);
      colorGuard?.watch(map);
      map.colorSpace = THREE.SRGBColorSpace;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      map.offset.set(gutter / (width + 2 * gutter), gutter / (height + 2 * gutter));
      map.repeat.set(width / (width + 2 * gutter), height / (height + 2 * gutter));
      map.needsUpdate = true;
      if (old) {
        releaseTileMap(old);
        old.material.map = map;
        old.userData.small = Boolean(small);
        uploaded = true;
        continue;
      }
      const mesh = new THREE.Mesh(curled ? lastTile.geometry : tileGeometry,
        new THREE.MeshBasicMaterial({map, alphaTest:.42, toneMapped:false}));
      mesh.userData.small = Boolean(small);
      mesh.position.set(curled ? 0 : (record.column + .5 - columns / 2) * tileWidth,
        curled ? 0 : (rows / 2 - record.row - .5) * tileHeight, rect.elevation + .011);
      tileMeshes.set(key, mesh);
      group.add(mesh);
      uploaded = true;
    }
    return tileUploadPending;
  }

  return {
    group, cornerGripPoint, stopProbe:colorGuard?.stop,
    get ready() { return ready; },
    setCornerGrip({progress = 0, highlighted = false} = {}) {
      if (disposed) return;
      const next = !motion.matches && Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
      const light = Boolean(highlighted);
      if (next === gripProgress && light === rim.mesh.visible) return;
      rim.mesh.visible = light;
      if (next !== gripProgress) { gripProgress = next; applyCurl(); }
      invalidate();
    },
    update({visible, groundVisible, overviewRevision, closeRevision, blend, shadows, inkReveal,
      camera, compact, projectedWidth, settled}) {
      setPrintScale(useMapOverview(reduced, compact, projectedWidth, settled, visible));
      group.visible = visible && ready;
      revealPhase.value = inkReveal;
      contactShade.visible = groundVisible;
      overview.visible = blend < 1;
      detail.visible = blend > 0;
      overview.material.opacity = 1 - blend;
      detail.material.opacity = blend;
      label.visible = legend.visible;
      if (legendRevision !== legend.revision) {
        legendRevision = legend.revision;
        legendTexture.needsUpdate = true;
      }
      shadow.visible = shadows;
      if (overviewRevision !== currentOverview) {
        currentOverview = overviewRevision;
        overview.material.map.needsUpdate = true;
      }
      if (closeRevision !== currentClose) {
        currentClose = closeRevision;
        detail.material.map.needsUpdate = true;
      }
      return syncTiles(camera, projectedWidth, settled);
    },
    dispose() {
      disposed = true;
      colorGuard?.stop();
      stock.geometry.dispose();
      mapGeometry.dispose();
      curlGeometry.dispose();
      shadowGeometry.dispose();
      lastTile.geometry.dispose();
      caster.material.dispose();
      depthMaterial.dispose();
      back.material.dispose();
      rim.mesh.geometry.dispose();
      rim.mesh.material.dispose();
      tileGeometry.dispose();
      label.geometry.dispose();
      label.material.dispose();
      contactShade.geometry.dispose();
      contactShade.material.map.dispose();
      contactShade.material.dispose();
      legendTexture.dispose();
      for (const [key, mesh] of tileMeshes) removeTile(key, mesh);
      face.dispose();
      side.dispose();
      detail.material.dispose();
      overview.material.dispose();
      shadow.material.dispose();
      captions.geometry.dispose();
      captions.material.map.dispose();
      captions.material.dispose();
      texture.dispose();
      overview.material.map.dispose();
      detail.material.map.dispose();
    },
  };
}

// Use the same cuts for the full overview print and the last detail tile,
// so the projected surfaces stay coincident at every point of the curl.
function makeCurlPlane(corner, width, height) {
  const { x, y, span } = corner;
  const slices = Array.from({length:mapCornerSegments + 1}, (_, i) => span * (1 - i / mapCornerSegments));
  const columns = [x - width, ...slices.map(distance => x - distance)];
  const rows = [y + height, ...slices.map(distance => y + distance)];
  const print = [];
  const uv = [];
  const flatIndices = [];
  const cornerIndices = [];
  for (const [row, v] of rows.entries()) {
    for (const [column, u] of columns.entries()) {
      print.push([u, v]);
      uv.push(1 - (x - u) / width, (v - y) / height);
      if (row === rows.length - 1 || column === columns.length - 1) continue;
      const a = row * columns.length + column;
      const b = a + columns.length;
      // The diagonal that cuts off the corner connects the grid's upper-right
      // and lower-left vertices along the first row of curled triangles.
      const rest = row > 0 && column > 0 ? row + column - mapCornerSegments : 0;
      (rest >= 2 ? cornerIndices : flatIndices).push(a,b,a+1);
      (rest >= 1 ? cornerIndices : flatIndices).push(a+1,b,b+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(new Float32Array(print.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex([...flatIndices, ...cornerIndices]);
  const point = new THREE.Vector3();
  function set(angle) {
    for (const [index, [u,v]] of print.entries()) {
      curlPaperCorner(point, u, v, 0, x, y, span, angle);
      positions.setXYZ(index, point.x, point.y, point.z);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  set(0);
  return { geometry, flatIndices, cornerIndices, set };
}

function makeCurlStock({x,y,span}, inset, thickness) {
  const right = x - inset, top = -y - inset, left = -right, bottom = -top;
  const perimeter = [[left,top],[left,bottom]];
  for (let i = 0; i <= mapCornerSegments; i++) perimeter.push([right - span * (1 - i / mapCornerSegments), bottom]);
  for (let i = 1; i <= mapCornerSegments; i++) perimeter.push([right, bottom + span * i / mapCornerSegments]);
  perimeter.push([right,top]);
  const indices = [];
  for (let i = 0; i < perimeter.length; i++) {
    const a = 2 * i, b = 2 * ((i + 1) % perimeter.length);
    indices.push(a,a+1,b,b,a+1,b+1);
  }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(new Float32Array(perimeter.length * 6), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setIndex(indices);
  const point = new THREE.Vector3();
  return {geometry, set(angle) {
    for (const [i,[u,v]] of perimeter.entries()) {
      curlPaperCorner(point, u, v, 0, x, y, span, angle);
      position.setXYZ(2*i, point.x, point.y, point.z);
      position.setXYZ(2*i + 1, point.x, point.y, point.z - thickness);
    }
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
  }};
}

function makeCurlRim({x,y,span}) {
  const border = [];
  for (let i = mapCornerSegments; i >= 0; i--) border.push([x, y + span * i / mapCornerSegments]);
  for (let i = 1; i <= mapCornerSegments; i++) border.push([x - span * i / mapCornerSegments, y]);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(new Float32Array(border.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  const mesh = new THREE.Line(geometry, new THREE.LineBasicMaterial({color:0xffd58e, transparent:true, opacity:.86, depthWrite:false}));
  mesh.visible = false;
  const point = new THREE.Vector3();
  return {mesh, set(angle) {
    for (const [index,[u,v]] of border.entries()) {
      curlPaperCorner(point, u, v, .4, x, y, span, angle);
      position.setXYZ(index, point.x + .25, point.y - .25, point.z);
    }
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
  }};
}

function createMapLettering(rect, {canvas, patches}) {
  // Share one texture and draw call, with fragments only around the printed marks.
  const vertices = [], uvs = [], indices = [];
  for (const [left, top, right, bottom] of patches) {
    const first = vertices.length / 3;
    for (const [x,y] of [[left,top],[left,bottom],[right,bottom],[right,top]]) {
      const u = x / rect.printWidth;
      const v = 1 - y / rect.printHeight;
      vertices.push((u-.5)*rect.width, (v-.5)*rect.height, 0);
      uvs.push(u,v);
    }
    indices.push(first,first+1,first+2, first,first+2,first+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(geometry,
    new THREE.MeshBasicMaterial({map, transparent:true, depthWrite:false, toneMapped:false}));
  mesh.position.z = rect.elevation + .03;
  mesh.renderOrder = 3;
  return mesh;
}

function makeContactShade({width, height, elevation, bottom}) {
  const margin = 24;
  const fullWidth = width + margin * 2;
  const fullHeight = height + margin * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(fullWidth / 5);
  canvas.height = Math.ceil(fullHeight / 5);
  const context = canvas.getContext('2d');
  context.scale(canvas.width / fullWidth, canvas.height / fullHeight);
  context.filter = 'blur(1.6px)';
  const offset = globalThis.NomadTableLight.shadowOffset(elevation - bottom);
  // Keep the contact wash underneath the remaining flat stock. The lifted
  // corner receives its travelling shadow from the small physical caster.
  function wash(x, y, color) {
    const cut = mapCornerSpan(height) * .44;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + width, y);
    context.lineTo(x + width, y + height - cut);
    context.lineTo(x + width - cut, y + height);
    context.lineTo(x, y + height);
    context.closePath();
    context.fill();
  }
  wash(margin, margin, '#4a321e36');
  wash(margin + offset.x, margin + offset.y, '#4a321e30');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(fullWidth, fullHeight),
    new THREE.MeshBasicMaterial({map, transparent:true, depthWrite:false, toneMapped:false}));
  mesh.position.z = bottom - .04;
  return mesh;
}
