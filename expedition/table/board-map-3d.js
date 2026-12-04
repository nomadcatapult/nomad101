import * as THREE from '../card-3d/vendor/three.module.min.js';

export function createMapPaper(renderer, rect, {print, ink, closeInk, lettering, tiles, note, amedWorld}, invalidate) {
  const group = new THREE.Group();
  const texture = new THREE.Texture(print);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  let ready = false;
  let disposed = false;
  function prepareTexture() {
    if (disposed) return;
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    ready = true;
    invalidate();
  }
  print.decode().then(prepareTexture).catch(() => {});
  const side = new THREE.MeshBasicMaterial({color:0xc4ad83, toneMapped:false});
  const face = new THREE.MeshBasicMaterial({map:texture, alphaTest:.42, toneMapped:false});
  const thickness = rect.elevation - rect.bottom;
  const mapGeometry = new THREE.PlaneGeometry(rect.width, rect.height);
  const top = new THREE.Mesh(mapGeometry, face);
  top.position.z = rect.elevation;
  // Set the stock inside the few transparent pixels around the scanned cut.
  const stockGeometry = new THREE.BoxGeometry(rect.width - rect.stockInset * 2, rect.height - rect.stockInset * 2, thickness);
  const topSide = stockGeometry.groups[4];
  const indices = stockGeometry.index.array;
  stockGeometry.setIndex([...indices.slice(0, topSide.start), ...indices.slice(topSide.start + topSide.count)]);
  stockGeometry.clearGroups();
  const stock = new THREE.Mesh(stockGeometry, side);
  stock.position.z = rect.bottom + thickness / 2;
  group.add(top, stock);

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

  function inkPlane(canvas, offset, order) {
    const mesh = new THREE.Mesh(mapGeometry,
      new THREE.MeshBasicMaterial({map:createInkTexture(canvas), transparent:true, depthWrite:false, toneMapped:false}));
    mesh.position.z = rect.elevation + offset;
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  }
  const overview = inkPlane(ink, .019, 1);
  const detail = inkPlane(closeInk, .024, 2);
  const captions = createMapLettering(rect, lettering);
  group.add(captions);

  const pinTexture = new THREE.CanvasTexture(note.canvas);
  pinTexture.colorSpace = THREE.SRGBColorSpace;
  pinTexture.anisotropy = 4;
  const pin = new THREE.Group();
  pin.position.set(amedWorld.x - rect.x - rect.width / 2, rect.y + rect.height / 2 - amedWorld.y, rect.elevation + .032);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(note.width, note.height),
    new THREE.MeshBasicMaterial({map:pinTexture, transparent:true, depthWrite:false, toneMapped:false}));
  label.position.set(note.x + note.width / 2, -note.y - note.height / 2, 0);
  label.renderOrder = 3;
  pin.add(label);
  pin.visible = false;
  group.add(pin);

  const shadow = new THREE.Mesh(mapGeometry, new THREE.ShadowMaterial({opacity:.47, depthWrite:false}));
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

  function removeTile(key, mesh) {
    group.remove(mesh);
    mesh.material.map.dispose();
    mesh.material.dispose();
    tileMeshes.delete(key);
  }

  function syncTiles() {
    if (tileRevision === tiles.revision && !tileUploadPending) return false;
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
      if (!record.ready || !record.active || tileMeshes.has(key)) continue;
      if (uploaded) {
        tileUploadPending = true;
        break;
      }
      const map = new THREE.Texture(record.image);
      map.colorSpace = THREE.SRGBColorSpace;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      map.offset.set(gutter / (width + 2 * gutter), gutter / (height + 2 * gutter));
      map.repeat.set(width / (width + 2 * gutter), height / (height + 2 * gutter));
      map.needsUpdate = true;
      const mesh = new THREE.Mesh(tileGeometry, new THREE.MeshBasicMaterial({map, alphaTest:.42, toneMapped:false}));
      mesh.position.set((record.column + .5 - columns / 2) * tileWidth,
        (rows / 2 - record.row - .5) * tileHeight, rect.elevation + .011);
      tileMeshes.set(key, mesh);
      group.add(mesh);
      uploaded = true;
    }
    return tileUploadPending;
  }

  return {
    group,
    get ready() { return ready; },
    update({visible, groundVisible, detailed, overviewRevision, closeRevision, blend, shadows, noteScale}) {
      group.visible = visible && ready;
      contactShade.visible = groundVisible;
      overview.visible = blend < 1;
      detail.visible = blend > 0;
      overview.material.opacity = 1 - blend;
      detail.material.opacity = blend;
      pin.visible = detailed;
      pin.scale.setScalar(noteScale);
      shadow.visible = shadows;
      if (overviewRevision !== currentOverview) {
        currentOverview = overviewRevision;
        overview.material.map.needsUpdate = true;
      }
      if (closeRevision !== currentClose) {
        currentClose = closeRevision;
        detail.material.map.needsUpdate = true;
      }
      return syncTiles();
    },
    dispose() {
      disposed = true;
      stockGeometry.dispose();
      mapGeometry.dispose();
      tileGeometry.dispose();
      label.geometry.dispose();
      label.material.dispose();
      contactShade.geometry.dispose();
      contactShade.material.map.dispose();
      contactShade.material.dispose();
      pinTexture.dispose();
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
  context.fillStyle = '#4a321e36';
  context.fillRect(margin, margin, width, height);
  context.fillStyle = '#4a321e30';
  context.fillRect(margin + offset.x, margin + offset.y, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(fullWidth, fullHeight),
    new THREE.MeshBasicMaterial({map, transparent:true, depthWrite:false, toneMapped:false}));
  mesh.position.z = bottom - .04;
  return mesh;
}
