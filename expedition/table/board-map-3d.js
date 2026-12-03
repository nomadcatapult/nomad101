import * as THREE from '../card-3d/vendor/three.module.min.js';

export function createMapPaper(renderer, rect, {print, ink, closeInk, tiles, note, amedWorld}, invalidate) {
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
  const side = new THREE.MeshBasicMaterial({color:0xbbaa81});
  const face = new THREE.MeshBasicMaterial({map:texture, alphaTest:.42, toneMapped:false});
  const paper = new THREE.Mesh(new THREE.BoxGeometry(rect.width, rect.height, rect.elevation),
    [side, side, side, side, face, side]);
  paper.position.z = rect.elevation / 2;
  group.add(paper);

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

  const mapGeometry = new THREE.PlaneGeometry(rect.width, rect.height);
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
    update({visible, detailed, overviewRevision, closeRevision, blend, shadows, noteScale}) {
      group.visible = visible && ready;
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
      paper.geometry.dispose();
      mapGeometry.dispose();
      tileGeometry.dispose();
      label.geometry.dispose();
      label.material.dispose();
      pinTexture.dispose();
      for (const [key, mesh] of tileMeshes) removeTile(key, mesh);
      face.dispose();
      side.dispose();
      detail.material.dispose();
      overview.material.dispose();
      shadow.material.dispose();
      texture.dispose();
      overview.material.map.dispose();
      detail.material.map.dispose();
    },
  };
}
