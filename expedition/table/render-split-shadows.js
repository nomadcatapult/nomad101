// Each renderer has its own fitted shadow camera and last snapped bounds.
export function setupLighting(renderer, scene, mobile, THREE, keyOffset) {
  scene.add(new THREE.HemisphereLight(0xfffaf1, 0xc9c6c3, 1.29));
  const key = new THREE.DirectionalLight(0xfff3e3, 2.02);
  key.position.copy(keyOffset);
  key.castShadow = false;
  // The mobile GPU backend allocates colour and depth for its shadow pass.
  const size = !mobile ? 2048 : renderer.backend?.isWebGPUBackend ? 768 : 1024;
  key.shadow.mapSize.set(size, size);
  resetShadowTarget(renderer, key, mobile, THREE);
  Object.assign(key.shadow.camera, {near: 10, far: 1850});
  key.shadow.bias = -.00016;
  key.shadow.normalBias = .09;
  key.shadow.radius = 2.3;
  key.shadow.intensity = .59;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xf2f6ff, .55);
  fill.position.set(-270, -185, 305);
  scene.add(fill);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.14;
  return key;
}

// Use at setup and after context loss only. Disposing the old target after
// restore would try to delete WebGL objects from the lost context.
export function resetShadowTarget(renderer, key, mobile, THREE) {
  key.shadow.map = null;
  key.shadow.nomadDepthOnly = mobile && !!renderer.backend?.isWebGPUBackend;
  if (mobile && renderer.isWebGLRenderer) {
    // Three r187 PCF samples the depth texture only. Keep its precision and
    // filtering, but use R8 for the unused colour attachment (1 vs 4 MiB).
    const {x, y} = key.shadow.mapSize;
    const depth = new THREE.DepthTexture(x, y, THREE.UnsignedIntType);
    depth.compareFunction = renderer.capabilities.reverseDepthBuffer
      ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    key.shadow.map = new THREE.WebGLRenderTarget(x, y, {
      format: THREE.RedFormat, depthTexture: depth,
    });
    // A preconfigured target skips the table's first-frame null-map check.
    renderer.shadowMap.needsUpdate = true;
  }
}

export function createShadowFitter({
  THREE, key, keyOffset, camera, cards, renderer, mapRect, mapPose, getMapPose,
  mapPaper, props, versionLabel, packageLabel, paperContactHeight, dirty,
}) {
  const receiver = new THREE.Vector3();
  let shadowKey = '';
  return function updateShadows(width, height, zoom, {
    foldingMap, activeNacl, activeSpecimen, bookLoaded, collectionBook,
    visibleWoodBounds, woodRect, activePapers, activeSalt,
  }) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const margin = 185 * zoom;
    for (const {pivot, snapshot} of cards.values()) {
      if (!pivot?.visible) continue;
      const screen = camera.toScreen(snapshot, snapshot.elevation);
      if (screen.x < -margin || screen.y < -margin || screen.x > width + margin || screen.y > height + margin) continue;
      minX = Math.min(minX, pivot.position.x);
      minY = Math.min(minY, pivot.position.y);
      maxX = Math.max(maxX, pivot.position.x);
      maxY = Math.max(maxY, pivot.position.y);
    }
    function includeRect({ x, y, width: wide, height: tall }, elevation, shadowTile = 0) {
      const region = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: 0, y: height }, { x: width, y: height }]
        .map(point => camera.toWorld(point, elevation));
      const left = Math.max(x, Math.min(...region.map(point => point.x)));
      const right = Math.min(x + wide, Math.max(...region.map(point => point.x)));
      const top = Math.max(y, Math.min(...region.map(point => point.y)));
      const bottom = Math.min(y + tall, Math.max(...region.map(point => point.y)));
      if (left < right && top < bottom) {
        const start = (value, edge) => shadowTile ? Math.max(edge, Math.floor(value / shadowTile) * shadowTile) : value;
        const end = (value, edge) => shadowTile ? Math.min(edge, Math.ceil(value / shadowTile) * shadowTile) : value;
        minX = Math.min(minX, start(left, x)); maxX = Math.max(maxX, end(right, x + wide));
        minY = Math.min(minY, -end(bottom, y + tall)); maxY = Math.max(maxY, -start(top, y));
      }
    }
    const packet = foldingMap?.state;
    if (packet && (packet.moving || !packet.open)) {
      const footprint = packet.moving ? mapRect : foldingMap.getSurface();
      includeRect(mapPose.bounds(footprint, getMapPose()), footprint.elevation);
    } else if (mapPaper.ready) {
      const corner = mapPaper.cornerGripPoint();
      if (corner) includeRect({x:corner.x-120,y:corner.y-120,width:240,height:240},corner.z);
    }
    if (activeNacl) includeRect(activeNacl, activeNacl.elevation);
    if (activeSpecimen) includeRect({x:activeSpecimen.x - 92,y:activeSpecimen.y - 70,width:184,height:140}, 60);
    for (const object of props.group.children) {
      if (object.visible) includeRect(object.userData.worldBounds, object.userData.worldBounds.elevation);
    }
    if (bookLoaded?.root.visible) {
      const {x,y,width:wide,height:tall,elevation} = collectionBook.bounds;
      if (width <= 660) {
        // Use the whole bound so a camera pan does not refit the same stock edge on each frame.
        minX = Math.min(minX,x); maxX = Math.max(maxX,x+wide);
        minY = Math.min(minY,-y-tall); maxY = Math.max(maxY,-y);
      } else includeRect(collectionBook.bounds,elevation);
    }
    // Keep the long worktop inside stable world-space shadow tiles while panning.
    if (visibleWoodBounds) includeRect(visibleWoodBounds,woodRect.elevation,woodRect.width > 1000 ? 384 : 0);
    if (versionLabel) includeRect(packageLabel,packageLabel.elevation);
    for (const sheet of activePapers) if (sheet.progress > .005) {
      const elevation = sheet.elevation ?? paperContactHeight;
      includeRect(sheet.sheetBounds, elevation);
    }
    if (!activeSalt?.dom && activeSalt?.amount > .005) {
      const {x, y, scale} = activeSalt;
      const point = camera.toScreen(activeSalt);
      const radius = scale * 7 * zoom;
      if (point.x >= -radius && point.y >= -radius && point.x <= width + radius && point.y <= height + radius) {
        minX = Math.min(minX, x - scale * 6); maxX = Math.max(maxX, x + scale * 5);
        minY = Math.min(minY, -y - scale * 3); maxY = Math.max(maxY, -y + scale * 3);
      }
    }
    if (minX === Infinity) return false;
    receiver.set((minX + maxX) * .5, (minY + maxY) * .5, 0);
    const span = Math.max(800, Math.hypot(maxX - minX, maxY - minY) + 500);
    const snap = span / key.shadow.mapSize.x;
    receiver.x = Math.round(receiver.x / snap) * snap;
    receiver.y = Math.round(receiver.y / snap) * snap;
    const next = `${receiver.x},${receiver.y},${span}`;
    if (next !== shadowKey) {
      shadowKey = next;
      key.target.position.copy(receiver);
      key.position.copy(receiver).add(keyOffset);
      const half = span * .5;
      Object.assign(key.shadow.camera, {left: -half, right: half, top: half, bottom: -half});
      key.shadow.camera.updateProjectionMatrix();
      dirty.value = true;
    }
    if (dirty.value) {
      renderer.shadowMap.needsUpdate = true;
      dirty.value = false;
    }
    return true;
  };
}
