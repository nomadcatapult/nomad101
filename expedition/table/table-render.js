import * as THREE from '../card-3d/vendor/three.module.min.js';
import { createBoardMaterials } from '../card-3d/board-materials.js?v=2.0.18';
import { makeStudioPaper, makeStudioOverviewPaper } from '../card-3d/studio-paper.js?v=floor-overview1';
import { createVegetation3D } from './vegetation-3d.js?v=plant-scale4';
import { createWorldPaper, paperContactHeight } from './paper-world-3d.js?v=2.0.22';
import { createNaclWorld } from './nacl-world.js';
import { createSaltScene } from './salt-scene.js';
import { makeWoodBoard } from './wood-board.js?v=2.0.18';
import { createMapPaper } from './board-map-3d.js?v=ink-reveal1';
import { createStationProps } from './station-props.js?v=2.0.18';
import { createBuildLabel } from './build-label-3d.js?v=plaque1';
import { createElementSpecimen } from './element-specimen-3d.js';
import { createCollectionBookShadow } from './collection-book-shadow.js?v=book-recovery1';
import './surface-orientation.js';

const {cardSurfaceAngles, cardSurfacePoint} = globalThis.NomadTableSurface;
const boardWidth = 190;
const boardHeight = 304;
const floorSize = 131072;
const floorStep = floorSize / 4;
const {x:lightX, y:lightY, z:lightHeight} = globalThis.NomadTableLight.key;
const keyOffset = new THREE.Vector3(lightX, lightY, lightHeight);
const tabTop = -.22;
const tabDepth = 2.41;
const foilRiseMs = 115;
const foilFallMs = 320;
const cardCorners = [
  {x: -boardWidth / 2, y: -boardHeight / 2}, {x: boardWidth / 2, y: -boardHeight / 2},
  {x: -boardWidth / 2, y: boardHeight / 2}, {x: boardWidth / 2, y: boardHeight / 2},
];

function makePeriodicCrystal(radius) {
  const shade = [0x435e55,0x688775,0xa7b89b,0x7c9b82,0x536f65,0x30483e];
  const ring = x => shade.map((_,i) => {
    const a = i * Math.PI / 3;
    return [x,-radius*Math.cos(a),radius*Math.sin(a)];
  });
  const left = ring(-22), right = ring(22);
  const positions = [], colors = [];
  const color = new THREE.Color();
  function face(a,b,c,tint,light = 1) {
    positions.push(...a,...b,...c);
    color.setHex(tint).multiplyScalar(light);
    for (let point = 0; point < 3; point++) colors.push(color.r,color.g,color.b);
  }
  for (const [i,tint] of shade.entries()) {
    const next = (i+1) % shade.length;
    face(left[i],right[i],right[next],tint);
    face(left[i],right[next],left[next],tint);
    face([-41,0,0],left[i],left[next],tint,.85);
    face([41,0,0],right[next],right[i],tint,1.12);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
}

function setupLighting(renderer, scene, mobile) {
  scene.add(new THREE.HemisphereLight(0xfffaf1, 0xc9c6c3, 1.29));
  const key = new THREE.DirectionalLight(0xfff3e3, 2.02);
  key.position.copy(keyOffset);
  key.castShadow = false;
  key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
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

function textureDetail(zoom) {
  // Even half a print is 475 px across for a 190 CSS px card.
  // Keep glyph sampling independent of transient floor / shadow quality.
  if (zoom >= 2.2) return 1.5;
  if (zoom >= 1.1) return 1;
  return .5;
}

function disposeMesh(root) {
  root.traverse(object => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material?.dispose();
  });
}

export async function makeTableRenderer({
  viewport, camera, tabs, woodRect, woodFrame, map, mapRect, mapPose, getMapPose, periodicRect, periodicPose, packageLabel, onFirstFrame, onCardReady, onCardEvicted, onCardError, onCardPrintChanged, onPocketFrame,
  onCollectionBookReady, onCollectionBookFrame, onCollectionBookError, onStartupBookFrame, onSceneGripFrame, onUnavailable,
}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'table-webgl';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none'});
  const attributes = {antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance'};
  const context = canvas.getContext('webgl2', attributes);
  if (!context) throw new Error('WebGL2 unavailable');

  const renderer = new THREE.WebGLRenderer({canvas, context, ...attributes});
  // The studio reflection uses a 256px equirectangular canvas. r184
  // compiles the GGX convolution only at its first draw. Submit its link
  // during setup without rendering, fetching a page or reading program status.
  let reflectionWarmup;
  function prepareReflection() {
    if (THREE.REVISION !== '184') return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    try {
      pmrem._setSize(64);
      pmrem._allocateTargets().dispose();
      // Match the linear output of the real prefilter, not the screen.
      const target = new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
      try {
        renderer.setRenderTarget(target);
        pmrem._compileMaterial(pmrem._ggxMaterial);
      } finally {
        renderer.setRenderTarget(null);
        target.dispose();
      }
      reflectionWarmup = pmrem;
    } catch { pmrem.dispose(); }
  }
  prepareReflection();
  const mobile = viewport.clientWidth <= 660;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe8dbc0);
  const view = new THREE.PerspectiveCamera();
  const key = setupLighting(renderer, scene, mobile);
  const floorStock = {width: floorSize, height: floorSize, grid: boardHeight / .66};
  let paper;
  let boards;
  let worldPaper;
  try {
    [paper, boards, worldPaper] = await Promise.all([
      makeStudioPaper(THREE, {...floorStock, persistent: true}),
      createBoardMaterials(THREE, renderer),
      createWorldPaper(THREE, renderer),
      viewport.dataset.view === 'map' ? map.print.decode() : undefined,
    ]);
  } catch (error) {
    reflectionWarmup?.dispose();
    renderer.dispose();
    throw error;
  }

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorSize, floorSize), paper.material);
  let bookShadow;
  const bookCasters = [];
  let useBookCasters;
  const floorUV = floor.geometry.getAttribute('uv');
  const originUV = floorUV.array.slice();
  floor.receiveShadow = true;
  scene.add(floor);
  const versionLabel = createBuildLabel(THREE,packageLabel);
  if (versionLabel) scene.add(versionLabel.mesh);
  const overviewStock = makeStudioOverviewPaper(THREE, paper.material.map, floorStock);
  const mapPaper = createMapPaper(renderer, mapRect, map, invalidate);
  let foldingMap;
  let pendingMap;
  let lastMapPose;
  let mapGripHighlighted = false;
  let strapPull = 0;

  function prepareMapFold() {
    pendingMap ??= import('./webgl-fold-map.js?v=curl-grip1').then(async ({createFoldMap}) => {
      const model = await createFoldMap(THREE, {
        mapRect, map, initialOpen:!getMapPose().folded,
        invalidate() { shadowsDirty = true; invalidate(); },
      });
      if (dead) { model.dispose(); return; }
      foldingMap = model;
      model.group.visible = false;
      scene.add(model.group);
      lastMapPose = undefined;
      invalidate();
      return model;
    }).catch(error => { pendingMap = undefined; throw error; });
    return pendingMap;
  }

  async function setMapOpen(open) {
    const model = await prepareMapFold();
    return model?.setOpen(open);
  }

  function mapSurface(folded) {
    return foldingMap?.getSurface(!folded);
  }

  function mapCordAt(point) {
    if (!foldingMap?.group.visible || !renderWidth || !renderHeight) return;
    const anchor = foldingMap.getCordAnchor();
    if (!anchor) return;
    const screen = camera.toScreen(anchor, anchor.z);
    if (Math.abs(screen.x - point.x) > 25 || Math.abs(screen.y - point.y) > 24) return;
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
    const blockers = [];
    for (const {pivot,model} of cards.values()) if (pivot?.visible) blockers.push(model.board);
    const occlusion = tabRay.intersectObjects(blockers,false)[0];
    const distance = tabRay.ray.origin.distanceTo(new THREE.Vector3(anchor.x,-anchor.y,anchor.z));
    if (occlusion && occlusion.distance < distance) return;
    const tip = camera.toScreen({x:anchor.x+60*anchor.direction.x,y:anchor.y+60*anchor.direction.y},anchor.z);
    const dx=tip.x-screen.x, dy=tip.y-screen.y;
    const length=Math.hypot(dx,dy);
    if (length > 1) return {x:dx/length,y:dy/length, distance:Math.max(28,length)};
  }

  function setMapCordFeedback(highlight, pull = 0) {
    foldingMap?.setCordHighlight(highlight);
    foldingMap?.setCordPull(pull);
  }

  function sceneGripPoint(id) {
    if (id === 'map') {
      positionMap();
      return mapPaper.cornerGripPoint();
    }
    const point = bookLoaded?.strapGripPoint();
    return point && {x:point.x,y:-point.y,z:point.z};
  }

  function setSceneGrip(id,state) {
    if (id === 'map') {
      mapGripHighlighted = state.highlighted;
      mapPaper.setCornerGrip(state);
      foldingMap?.setCornerGrip(state);
    } else {
      strapPull = state.progress;
      bookLoaded?.setStrapGrip(state);
    }
    shadowsDirty = true;
    invalidate();
  }
  scene.add(mapPaper.group);
  const props = createStationProps(THREE, {mapRect, periodicRect});
  scene.add(props.group);
  let periodicCrystal;

  function setPeriodicCrystal({point,z,turn,yaw,radius}) {
    if (!periodicCrystal) {
      periodicCrystal = makePeriodicCrystal(radius);
      periodicCrystal.name = 'Periodic crystal grip';
      scene.add(periodicCrystal);
    }
    periodicCrystal.position.set(point.x,-point.y,z);
    periodicCrystal.rotation.set(turn,0,-yaw*Math.PI/180,'ZYX');
    invalidate();
  }
  const specimen = createElementSpecimen(THREE);
  scene.add(specimen.group);
  const vegetation = createVegetation3D(THREE,{linearScale:window.NomadTablePlanting.linearScale});
  let plantRenderer;
  let plantRendererPromise;
  let planting = {plants:[], preview:null};
  const salt = createSaltScene();
  const wood = woodRect && makeWoodBoard(THREE, woodRect);
  let visibleWoodBounds = woodFrame;
  scene.add(vegetation.group, worldPaper.group, salt.group);
  if (wood) scene.add(wood.mesh);
  let plants = [];
  let activePapers = [];
  let activeSalt;
  let activeNacl;
  let activeSpecimen;
  let nacl;
  let collectionBook;
  let renderedBook;
  let bookLowDetail = false;
  let bookLoaded;
  // A lighting variant is needed only once per context.
  const preparedViews = new Set();
  let bookPending = false;
  let bookWarming = false;
  let bookPrepared = false;
  let bookWarmTimer;
  let bookAnnounced = false;

  const cards = new Map();
  const paperTabs = tabs ? new THREE.Group() : null;
  if (paperTabs) {
    paperTabs.visible = false;
    scene.add(paperTabs);
  }
  let tabStock = '';
  let tabFrame;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const target = new THREE.Vector3();
  const receiver = new THREE.Vector3();
  const tabRay = new THREE.Raycaster();
  const tabRayPoint = new THREE.Vector2();
  const alignPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -tabTop);
  const alignRay = new THREE.Ray();
  const alignInverse = new THREE.Matrix4();
  const alignPoint = new THREE.Vector3();
  let frame = 0;
  let dead = false;
  let lost = false;
  let recoveryTimer;
  const stats = new URLSearchParams(location.search).get('renderStats') === '1'
    ? (window.nomadRenderStats = {frames:0, loads:0, upgrades:0, cancelled:0, evictions:0, losses:0, restores:0})
    : null;
  let hasLayout = false;
  let presented = false;
  let shadowsDirty = true;
  let shadowKey = '';
  let renderWidth = 0;
  let renderHeight = 0;
  let renderRatio = 0;
  let previousPose;
  let detailAfter = 0;
  let detailTimer;
  // WebKit can stop presenting an otherwise valid WebGL frame after a density-only buffer resize.
  const fixedCompactDensity = /AppleWebKit\//.test(navigator.userAgent) && !/(?:Chrome|Chromium|Edg|OPR)\//.test(navigator.userAgent);

  // WebKit may keep drawing valid pixels but stop compositing the WebGL
  // layer after a backing-store resize. Copy only on that path, at 1:1,
  // in the same task as render (before the drawing buffer is cleared).
  let presentation;
  function resizePresentation() {
    if (!presentation) {
      const layer = document.createElement('canvas');
      layer.style.cssText = canvas.style.cssText;
      layer.setAttribute('aria-hidden','true');
      presentation = layer.getContext('2d');
      if (!presentation) return;
      canvas.after(layer);
    }
    if (presentation.canvas.width !== canvas.width) presentation.canvas.width = canvas.width;
    if (presentation.canvas.height !== canvas.height) presentation.canvas.height = canvas.height;
  }

  function invalidate() {
    if (!frame && !dead && !lost) {
      window.NomadSceneFPS?.request();
      frame = requestAnimationFrame(render);
    }
  }

  function ensurePlantRenderer() {
    plantRendererPromise ??= import('./planted-plants-3d.js?v=auto-growth1').then(({createPlantedPlants3D}) => {
      if (dead) throw new Error('Table renderer is unavailable');
      plantRenderer = createPlantedPlants3D(THREE, invalidate);
      scene.add(plantRenderer.group);
      invalidate();
      return plantRenderer;
    });
    return plantRendererPromise;
  }

  async function preparePlant(id) {
    const plants = await ensurePlantRenderer();
    return plants.load(id);
  }

  function setPlanting(next) {
    if (planting.plants === next.plants && planting.preview === next.preview) return;
    planting = next;
    if (next.plants.length && !plantRenderer) ensurePlantRenderer().catch(() => {});
    invalidate();
  }

  let printDensityUntil = 0;
  function frameRatio(width, height, pose, now) {
    const compact = width <= 660;
    if (compact && !fixedCompactDensity && collectionBook?.animating) return Math.min(devicePixelRatio, 1.08);
    const zoomShowsPrint = pose.zoom >= .6 && pose.zoom <= 1.55;
    const closeBookPrint = pose.zoom >= 1.55 && bookLoaded?.root.visible && collectionBook?.open >= .999;
    const usable = compact && !fixedCompactDensity && devicePixelRatio > 1.3 && (zoomShowsPrint || closeBookPrint);
    // A local gesture need not resample every stationary label. Keep the
    // camera budget independent of deferred card and book refinements.
    const cameraMoving = pose !== previousPose || camera.flying || collectionBook?.animating;
    const moving = cameraMoving || activePapers.some(({progress}) => progress > .001 && progress < .999)
      || [...cards.values()].some(entry => entry.snapshot.dynamic);
    if (cameraMoving) printDensityUntil = now + 220;
    previousPose = pose;
    if (moving) detailAfter = now + 220;
    const pending = pose.zoom >= .6 && now < detailAfter;
    if (pending && !detailTimer) {
      detailTimer = setTimeout(() => { detailTimer = undefined; invalidate(); }, Math.ceil(detailAfter - now + 5));
    }
    const sharpen = usable && now >= printDensityUntil && (closeBookPrint || [...cards.values()].some(entry => entry.inView));
    const limit = compact ? sharpen ? 1.72 : 1.3 : 1.65;
    const pixels = sharpen ? 980000 : 2700000;
    return Math.min(limit, Math.max(compact ? 1.15 : 1.2, devicePixelRatio), Math.sqrt(pixels / (width * height)));
  }

  function anchorFloor() {
    const x = Math.round(target.x / floorStep) * floorStep;
    const y = Math.round(target.y / floorStep) * floorStep;
    if (floor.position.x === x && floor.position.y === y) return;
    floor.position.set(x, y, 0);
    // Keep grain and impressions in fixed table coordinates when the floor mesh moves.
    for (let item = 0; item < floorUV.count; item += 1) {
      floorUV.setXY(item, originUV[item * 2] + x / floorSize, originUV[item * 2 + 1] + y / floorSize);
    }
    floorUV.needsUpdate = true;
  }

  function updateCamera(width, height, pose, optics) {
    const {cx, cy, down, normal, focal} = optics;
    const distance = focal / pose.zoom;
    view.fov = 2 * Math.atan(height / (2 * focal)) * 180 / Math.PI;
    view.aspect = width / height;
    view.near = Math.max(2, distance * .24);
    view.far = distance * 4;
    target.set((cx - pose.x) / pose.zoom, (pose.y - cy) / pose.zoom, 0);
    view.position.set(target.x + normal[0] * distance, target.y - normal[1] * distance, normal[2] * distance);
    view.up.set(-down[0], down[1], -down[2]);
    view.lookAt(target);
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    anchorFloor();
  }

  function setPapers(snapshots) {
    if (snapshots.length === activePapers.length && snapshots.every((item, i) => item === activePapers[i])) return;
    activePapers = snapshots;
    invalidate();
  }

  function setNaclLattice(snapshot) {
    if (snapshot === activeNacl) return;
    activeNacl = snapshot;
    if (snapshot && !nacl) {
      nacl = createNaclWorld(THREE);
      scene.add(nacl.group);
    }
    nacl?.set(snapshot);
    shadowsDirty = true;
    invalidate();
  }

  function setElementSpecimen(snapshot) {
    if (snapshot === activeSpecimen) return;
    activeSpecimen = snapshot;
    specimen.set(snapshot);
    shadowsDirty = true;
    invalidate();
  }

  function setPeriodicPose(pose) {
    props.setPeriodicPose(periodicPose,pose);
    shadowsDirty = true;
    invalidate();
  }

  function setCollectionBook(snapshot) {
    if (collectionBook === snapshot) return;
    collectionBook = snapshot;
    invalidate();
  }

  function updateCollectionBook(width, height) {
    if (!collectionBook) return;
    const {x, y, width:wide, height:tall, elevation} = collectionBook.bounds;
    const points = [[x,y], [x + wide,y], [x,y + tall], [x + wide,y + tall]]
      .flatMap(([x,y]) => [camera.toScreen({x,y}), camera.toScreen({x,y}, elevation)]);
    const visible = !(points.every(point => point.x < -22)
      || points.every(point => point.x > width + 22) || points.every(point => point.y < -22)
      || points.every(point => point.y > height + 22));
    // Offscreen bindings are loaded lazily. Only wait when the initial shot needs the mesh.
    if (onStartupBookFrame) {
      const approaching = camera.flying && viewport.dataset.view === 'book';
      if (onStartupBookFrame(visible || approaching)) onStartupBookFrame = undefined;
    }
    const nearby = !camera.flying && viewport.dataset.view !== 'map'
      && !(points.every(point => point.x < -340) || points.every(point => point.x > width + 340)
        || points.every(point => point.y < -340) || points.every(point => point.y > height + 340));
    if ((collectionBook.animating || presented && (visible || nearby)) && !bookLoaded && !bookPending) {
      bookPending = true;
      import('./collection-book-3d.js?v=2.0.20').then(({createCollectionBook3D}) => {
        if (!dead) return createCollectionBook3D(THREE, renderer, scene, invalidate);
      }).then(model => {
        if (dead) { model?.dispose(); return; }
        bookLoaded = model;
        model?.root.traverse(object => { if (object.castShadow) bookCasters.push(object); });
        useBookCasters = undefined;
        bookLoaded?.set({...collectionBook, visible:false});
        invalidate();
      }).catch(() => { if (!dead) onCollectionBookError?.(); });
    }
    if (!bookLoaded) return visible;
    const show = visible && collectionBook.mesh;
    const screenWidth = Math.max(...points.map(point=>point.x))-Math.min(...points.map(point=>point.x));
    const lowDetail = width <= 660 && screenWidth < (bookLowDetail ? 600 : 530);
    if (bookLoaded.root.visible !== show || show && (renderedBook !== collectionBook || bookLowDetail !== lowDetail)) {
      bookLoaded.set({...collectionBook, visible:show, lowDetail});
      renderedBook = show ? collectionBook : undefined;
      bookLowDetail = lowDetail;
      shadowsDirty = true;
      onSceneGripFrame?.();
    }
    if (show && !collectionBook.animating && !bookWarming && !bookPrepared) {
      bookWarming = true;
      bookWarmTimer = setTimeout(async () => {
        if (dead || collectionBook.animating) { bookWarming = false; return; }
        try { await bookLoaded.prewarm?.(view, scene); }
        catch { /* The normal draw can still compile a context-specific program. */ }
        if (dead) return;
        bookPrepared = true;
        invalidate();
      }, 0);
    }
    return visible;
  }

  function showTabs(visible) {
    if (paperTabs.visible !== visible) shadowsDirty = true;
    paperTabs.visible = visible;
    tabs.classList.toggle('has-webgl-tabs', visible);
  }

  function layoutTabs() {
    if (!paperTabs) return;
    const state = tabFrame;
    const entry = state && cards.get(state.id);
    if (!entry?.pivot?.visible || !state.amount) {
      showTabs(false);
      return;
    }

    const slots = state.slots;
    const kind = entry.snapshot.category;
    const shape = `${kind}/${slots.map(({action, disabled}) => `${action}:${disabled}`).join('|')}`;
    if (shape !== tabStock) {
      tabStock = '';
      paperTabs.clear();
      try {
        const newTabs = slots.map(({action, width, height, side, disabled}) => boards.makeTab(action,
          {width, height, disabled, leftSide:side === 'left', align:'center', kind}));
        paperTabs.add(...newTabs);
      } catch {
        showTabs(false);
        return;
      }
      shadowsDirty = true;
      tabStock = shape;
    }
    const {yaw, tiltX, tiltY} = cardSurfaceAngles(state);
    if (paperTabs.position.x !== state.x || paperTabs.position.y !== -state.y || paperTabs.position.z !== state.elevation
      || paperTabs.rotation.z !== -yaw || paperTabs.rotation.x !== -tiltX || paperTabs.rotation.y !== tiltY) shadowsDirty = true;
    paperTabs.position.set(state.x, -state.y, state.elevation);
    paperTabs.rotation.set(-tiltX, tiltY, -yaw, 'ZXY');
    slots.forEach(({x, y, width, height, side}, index) => {
      const tab = paperTabs.children[index];
      const slide = (width - 6) * (1 - state.amount);
      const localX = x + width * .5 + (side === 'left' ? slide : -slide);
      const localY = -y - height * .5;
      if (tab.position.x !== localX || tab.position.y !== localY) shadowsDirty = true;
      tab.position.set(localX, localY, tabTop - tabDepth * .5);
      tab.scale.z = tabDepth;
    });
    showTabs(true);
  }

  function pickTab(point) {
    if (!renderWidth || !renderHeight || !paperTabs?.visible || !tabFrame?.expanded || tabs.inert) return undefined;
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
    const hit = tabRay.intersectObjects(paperTabs.children, false).find(candidate => candidate.face?.materialIndex === 0);
    let distance = hit?.distance;
    let action = hit?.object.userData.action;
    const align = tabFrame.slots.find(slot => slot.action === 'align');
    if (!hit && align && !align.disabled) {
      alignRay.copy(tabRay.ray).applyMatrix4(alignInverse.copy(paperTabs.matrixWorld).invert());
      if (alignRay.intersectPlane(alignPlane, alignPoint) && alignPoint.x >= align.x - 12 && alignPoint.x <= align.x + align.width
          && -alignPoint.y >= align.y - 11 && -alignPoint.y <= align.y + align.height + 11) {
        distance = tabRay.ray.origin.distanceTo(paperTabs.localToWorld(alignPoint));
        action = 'align';
      }
    }
    if (!action || tabFrame.slots.find(slot => slot.action === action)?.disabled) return undefined;
    const blockers = [];
    for (const {pivot, model} of cards.values()) if (pivot?.visible) blockers.push(model.board);
    const front = tabRay.intersectObjects(blockers, false)[0];
    if (front && front.distance < distance) return undefined;
    return action;
  }

  function setSalt(snapshot) {
    if (activeSalt?.x !== snapshot.x || activeSalt?.y !== snapshot.y || activeSalt?.amount !== snapshot.amount
      || activeSalt?.dom !== snapshot.dom) shadowsDirty = true;
    activeSalt = snapshot;
    salt.place(snapshot);
    if (snapshot.dom) salt.group.visible = false;
    invalidate();
  }

  function pickPlant(point) {
    if (!renderWidth || !renderHeight || !plantRenderer) return undefined;
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
    const hit = plantRenderer.pick(tabRay);
    if (!hit) return undefined;
    const targets = [];
    for (const {pivot, model} of cards.values()) if (pivot?.visible) targets.push(model.board);
    const blocker = targets.length && tabRay.intersectObjects(targets,false)[0];
    return !blocker || blocker.distance >= hit.distance ? hit.plant : undefined;
  }

  function pickSalt(point) {
    if (!renderWidth || !renderHeight || !salt.group.visible) return undefined;
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
    return salt.hit(tabRay);
  }

  // Only completed prints owned by live models. The texture wrappers remain
  // independent so Three can release the shared Source after its last user.
  const faces = new Map();
  function faceKey(data, scale) {
    return JSON.stringify([data.title, data.latin, data.category, data.categoryLabel,
      data.nameLines, data.illustration, data.level ?? 0, scale]);
  }

  function forgetFace(entry) {
    const face = entry.face;
    if (face && --face.users === 0) faces.delete(face.key);
    entry.face = entry.domCopy = entry.painted = undefined;
  }

  function rememberFace(entry, key) {
    const map = entry.model.print.map;
    let face = faces.get(key);
    if (!face) {
      face = {key,source:map.source,users:0};
      faces.set(key,face);
    } else {
      map.source = face.source;
    }
    face.users++;
    entry.face = face;
  }

  function loadCard(entry, signal) {
    const data = entry.snapshot;
    entry.scale = data.pocketPrint ? .5 : entry.detail;
    entry.level = data.level ?? 0;
    entry.illustration = data.illustration;
    const key = data.pocketPrint ? null : faceKey(data,entry.scale);
    const cached = faces.get(key);
    return boards.card({signal,
      id: data.id, title: data.title, latin: data.latin, category: data.category, categoryLabel: data.categoryLabel, nameLines: data.nameLines,
      illustration: data.illustration, level: entry.level, printScale: entry.scale, strongPrint: true, requireArtwork: true,
      width: boardWidth, height: boardHeight, initialPrint:data.pocketPrint ?? cached?.source.data,
    }).then(model => {
      if (dead || signal.aborted || cards.get(data.id) !== entry) {
        model.dispose();
        return;
      }
      entry.model = model;
      if (key) rememberFace(entry,key);
      entry.pivot = new THREE.Group();
      entry.pivot.name = data.id;
      entry.surface = new THREE.Group();
      entry.surface.add(model.board, model.foil);
      entry.pivot.add(entry.surface);
      model.board.castShadow = model.board.receiveShadow = true;
      entry.printColor = model.print.color.clone();
      scene.add(entry.pivot);
      shadowsDirty = true;
      invalidate();
    });
  }

  function removeCard(entry) {
    entry.job?.abort();
    if (!entry.pivot) return;
    forgetFace(entry);
    entry.pivot.removeFromParent();
    entry.model.dispose();
    entry.model = entry.pivot = entry.surface = entry.printColor = undefined;
    entry.failedUpdate = undefined;
    entry.announced = false;
    shadowsDirty = true;
  }

  // Only cold faces count towards the standby budget. Never evict a hand,
  // transfer, paper canvas or visible face to satisfy a memory target.
  const coldBudget = (mobile ? 8 : 24) * 1024 * 1024;
  const slots = mobile ? 2 : 4;
  let previousCenter;
  let direction = {x:0,y:0};
  let directionUntil = 0;

  function classify(entry, width, height, now, pose) {
    const data = entry.snapshot;
    const grabbed = data.held || data.pocketTransfer || data.id === travelingCard?.id;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    const scale = data.scale ?? 1;
    if (!data.dom) for (const corner of cardCorners) {
      const world = cardSurfacePoint(data, {x:corner.x * scale, y:corner.y * scale});
      const {x,y} = camera.toScreen(world, world.z);
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
    }
    entry.inView = right > 0 && left < width && bottom > 0 && top < height;
    const dx = Math.max(0,left-width) - Math.max(0,-right);
    const dy = Math.max(0,top-height) - Math.max(0,-bottom);
    entry.distance = Math.hypot(dx,dy);
    const ahead = presented && now < directionUntil && entry.distance < Math.min(width,height)*.55
      && direction.x*dx + direction.y*dy > 0;
    entry.rank = grabbed ? 0 : entry.inView ? (data.selected ? 1 : 2) : ahead ? 3 : 4;
    entry.detail = textureDetail(pose.zoom * scale);
  }

  function startPrint(entry) {
    const controller = new AbortController();
    entry.job = controller;
    const {signal} = controller;
    const {id, level = 0, illustration} = entry.snapshot;
    const printScale = Math.max(entry.scale || 0,entry.detail);
    window.NomadSceneFPS?.journal.texture(Boolean(entry.model));
    if (stats) stats[entry.model ? 'upgrades' : 'loads']++;
    const work = entry.model
      ? entry.model.update({signal,level,illustration,printScale}).then(changed => {
          if (!changed || dead || signal.aborted) return;
          forgetFace(entry);
          Object.assign(entry,{level,illustration,scale:printScale});
          onCardPrintChanged?.(id);
        })
      : loadCard(entry,signal);
    work.catch(error => {
      if (signal.aborted || dead) return;
      if (entry.model) entry.failedUpdate = {level,illustration,printScale};
      else entry.failed = true;
      onCardError?.(id,error);
    }).finally(() => {
      if (entry.job === controller) entry.job = undefined;
      invalidate();
    });
  }

  function trackCamera(width,height,now) {
    const center = camera.toWorld({x:width/2,y:height/2});
    if (previousCenter) {
      const old = camera.toScreen(previousCenter);
      const x = width/2-old.x, y = height/2-old.y;
      if (Math.hypot(x,y) > .25) {
        direction = {x,y};
        directionUntil = now + 160;
      }
    }
    previousCenter = center;
  }

  function scheduleCards(now) {
    const queue = [], cold = [];
    let waiting = false, pendingReturn = false, bytes = 0;
    for (const entry of cards.values()) {
      const data = entry.snapshot;
      if (entry.rank < 3) entry.used = now;
      if (entry.model) {
        const image = entry.model.print.map.image;
        entry.bytes = image.width * image.height * 4;
        bytes += entry.bytes;
        if (entry.rank >= 3 && !data.dom && !data.dynamic) cold.push(entry);
      }
      if (entry.rank < 3 && !entry.model) {
        if (!presented && entry.failed) { unavailable(); return true; }
        waiting = true;
        // The controller masks all pockets on the returning page together.
        // Present that mask only with the corresponding cloned faces. Keep
        // normal slot limits and never wait for network or unrelated prints.
        if (data.batchReturn && data.pocketPrint && !entry.failed) pendingReturn = true;
      }
      if (entry.failed || entry.rank === 4) continue;
      const changed = entry.level !== (data.level ?? 0) || entry.illustration !== data.illustration;
      const sharper = entry.detail > entry.scale && !data.held && !camera.flying && now >= detailAfter;
      const failure = entry.failedUpdate;
      if (failure && failure.level === (data.level ?? 0) && failure.illustration === data.illustration
          && failure.printScale === Math.max(entry.scale,entry.detail)) continue;
      if (!entry.model || entry.job || (entry.rank < 3 && !data.pocketTransfer && (changed || sharper))) queue.push(entry);
    }
    cold.sort((a,b) => a.rank-b.rank || (b.used || 0)-(a.used || 0) || a.distance-b.distance);
    queue.sort((a,b) => a.rank-b.rank || Number(!!a.model)-Number(!!b.model)
      || Number(!!b.job)-Number(!!a.job) || a.distance-b.distance);
    const ahead = queue.find(entry => entry.rank === 3 && !entry.model);
    const reserve = !waiting && ahead ? 950*1520*4*ahead.detail**2 : 0;
    let cached = 0;
    for (const entry of cold) {
      const reserved = entry.rank === 4 && reserve <= coldBudget ? reserve : 0;
      if (cached + entry.bytes + reserved <= coldBudget) {
        cached += entry.bytes;
        continue;
      }
      bytes -= entry.bytes;
      removeCard(entry);
      onCardEvicted?.(entry.snapshot.id);
      if (stats) stats.evictions++;
    }
    const active = new Set();
    for (const entry of queue) {
      if (active.size >= slots) break;
      if (entry.rank === 3) {
        // A single speculative face, reserved at final resolution.
        if (waiting || entry.model || cached + reserve > coldBudget) break;
        active.add(entry);
        break;
      }
      active.add(entry);
    }
    for (const entry of cards.values()) if (entry.job && !active.has(entry) && !entry.job.signal.aborted) {
      entry.job.abort();
      if (stats) stats.cancelled++;
    }
    // A hit requires geometry only. During cold entry allow a short extra
    // slice without increasing concurrent decodes or speculative loads.
    const until = !presented ? performance.now() + 5 : 0;
    for (const entry of active) if (!entry.job) startPrint(entry);
    if (!presented && waiting && faces.size) {
      for (const entry of queue) {
        if (active.size >= slots + 6 || performance.now() >= until) break;
        if (active.has(entry) || entry.model || entry.job || entry.rank >= 3) continue;
        if (!faces.has(faceKey(entry.snapshot,entry.detail))) break;
        active.add(entry);
        startPrint(entry);
      }
    }
    if (stats) {
      for (const {users,source} of faces.values()) {
        bytes -= (users - 1) * source.data.width * source.data.height * 4;
      }
      Object.assign(stats,{bytes,cached,active:active.size,queued:queue.length-active.size});
    }
    return pendingReturn || (!presented && waiting);
  }

  function update(snapshots, plantLayout = [], nextTabs) {
    plants = plantLayout;
    tabFrame = nextTabs;
    if (dead) return;
    hasLayout = true;
    const current = new Set();
    for (const snapshot of snapshots) {
      current.add(snapshot.id);
      let entry = cards.get(snapshot.id);
      if (entry) entry.snapshot = snapshot;
      else {
        cards.set(snapshot.id, {snapshot, announced: false});
      }
    }
    for (const [id, entry] of cards) {
      if (!current.has(id)) {
        cards.delete(id);
        removeCard(entry);
      }
    }
    invalidate();
  }

  function updateFoil(entry, lit, optics, elevation, now) {
    const {snapshot: data, model: {foil}} = entry;
    const target = lit ? 1 : 0;
    let blend = entry.foilBlend ?? 0;
    if (reduceMotion.matches) {
      blend = target;
      entry.foilTransition = undefined;
    } else if (target !== (entry.foilTarget ?? 0)) {
      // Reverse from the last painted value, including a release before the rise completed.
      entry.foilTransition = blend === target ? undefined : {
        from: blend, start: now, duration: lit ? foilRiseMs : foilFallMs,
      };
    }
    const transition = entry.foilTransition;
    if (transition) {
      const t = Math.max(0, Math.min(1, (now - transition.start) / transition.duration));
      blend = transition.from + (target - transition.from) * (1 - (1 - t) ** 2);
      if (t === 1) entry.foilTransition = undefined;
    }
    entry.foilBlend = blend;
    entry.foilTarget = target;
    if (entry.foilTransition) invalidate();

    if (lit) {
      const pitch = data.tiltX ?? 0;
      const roll = data.tiltY ?? 0;
      const sheen = Math.min(1, Math.hypot(pitch, roll) / 8 + .35 * Math.abs(optics.sin));
      entry.foilStrength = .28 + .31 * sheen;
      const screen = camera.toScreen(data, elevation);
      foil.material.map.offset.set(.014 * roll + .38 * (screen.x / renderWidth - .5),
        -.012 * pitch - .22 * (screen.y / renderHeight - .5));
    }
    foil.material.opacity = blend * (entry.foilStrength ?? 0);
    foil.visible = foil.material.opacity > .003;
  }

  let travelingCard;
  function setTravelCard(id,pose) {
    if (!pose && travelingCard) shadowsDirty = true;
    travelingCard = pose && {id,pose};
    invalidate();
  }

  function updateCard(entry, optics, now) {
    const {snapshot, model, pivot, surface} = entry;
    const transit = travelingCard?.id === snapshot.id ? travelingCard.pose : undefined;
    const data = transit ? {...snapshot,...transit} : snapshot;
    const last = entry.painted;
    if (!transit && !data.dynamic && !data.held && !data.flex && !entry.foilTransition &&
        last && sameProjection(last,data) && last.dim === data.dim && last.lockTugX === data.lockTugX &&
        last.lockTugY === data.lockTugY && last.lockTugTurn === data.lockTugTurn) return;
    entry.painted = transit || data.held || data.flex || data.dynamic ? undefined : data;
    const visible = !data.dom;
    if (pivot.visible !== visible) shadowsDirty = true;
    pivot.visible = visible;
    if (!visible) {
      entry.foilBlend = 0;
      entry.foilTarget = 0;
      entry.foilTransition = undefined;
      model.foil.material.opacity = 0;
      model.foil.visible = false;
      return;
    }

    const depth = Math.max(.18, data.depth ?? 2.65);
    const elevation = data.elevation ?? (data.bottom ?? .04) + depth;
    const scale = data.scale ?? 1;
    const {yaw, tiltX, tiltY} = cardSurfaceAngles(data);
    const x = data.x + (data.lockTugX ?? 0);
    const y = -data.y - (data.lockTugY ?? 0);
    const rotation = -yaw - (data.lockTugTurn ?? 0) * Math.PI / 180;
    if (!transit && (pivot.position.x !== x || pivot.position.y !== y || pivot.position.z !== elevation ||
      pivot.rotation.z !== rotation || surface.rotation.x !== -tiltX || surface.rotation.y !== tiltY
      || model.board.scale.z !== depth || pivot.scale.x !== scale)) shadowsDirty = true;
    pivot.position.set(x, y, elevation);
    pivot.rotation.z = rotation;
    pivot.scale.set(scale, scale, 1);
    surface.rotation.set(-tiltX, tiltY, 0, 'XYZ');
    // Let depth testing reject fragments under the top of an opaque pile.
    model.board.renderOrder = -elevation;
    model.board.position.z = -depth / 2;
    model.board.scale.z = depth;
    if (model.flex(reduceMotion.matches ? null : data.flex, depth)) shadowsDirty = true;
    model.print.color.copy(entry.printColor).multiplyScalar(data.dim ? .71 : 1);
    model.foil.position.z = .04;
    updateFoil(entry, data.held && !data.inSleeve && !data.dim, optics, elevation, now);

  }

  function updateShadows(width, height, zoom) {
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
      shadowsDirty = true;
    }
    if (shadowsDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowsDirty = false;
    }
    return true;
  }

  function mapFraming(width, height) {
    const activePose = getMapPose();
    const world = [{x:0,y:0}, {x:width,y:0}, {x:0,y:height}, {x:width,y:height}]
      .map(point => camera.toWorld(point,mapRect.elevation));
    const footprint = world.map(point => mapPose.toBase(point,activePose));
    const left = Math.min(...footprint.map(point => point.x));
    const right = Math.max(...footprint.map(point => point.x));
    const top = Math.min(...footprint.map(point => point.y));
    const bottom = Math.max(...footprint.map(point => point.y));
    const east = mapRect.x + mapRect.width;
    const south = mapRect.y + mapRect.height;
    return {
      left, right, top, bottom, world:worldPaperFrame(world),
      visible: right > mapRect.x && left < east && bottom > mapRect.y && top < south,
      coversView: left > mapRect.x + 8 && right < east - 8 && top > mapRect.y + 8 && bottom < south - 8,
    };
  }

  function worldPaperFrame(points) {
    const x = Math.min(...points.map(point=>point.x)), y = Math.min(...points.map(point=>point.y));
    return {x,y,width:Math.max(...points.map(point=>point.x))-x,height:Math.max(...points.map(point=>point.y))-y};
  }

  function positionMap() {
    const active = getMapPose();
    if (active === lastMapPose) return;
    lastMapPose = active;
    const middle = mapPose.fromBase({x:mapRect.x+mapRect.width/2,y:mapRect.y+mapRect.height/2},active);
    const turn = -active.yaw * Math.PI / 180;
    mapPaper.group.position.set(middle.x,-middle.y,0);
    mapPaper.group.rotation.z = turn;
    props.setMapPose(mapPose,active);
    if (foldingMap) {
      foldingMap.group.position.set(active.x,-active.y,mapRect.elevation);
      foldingMap.group.rotation.z = turn;
    }
    shadowsDirty = true;
  }

  function sameProjection(a,b) {
    return a === b || a && a.x === b.x && a.y === b.y && a.angle === b.angle &&
      a.tiltX === b.tiltX && a.tiltY === b.tiltY && a.elevation === b.elevation &&
      a.scale === b.scale && a.dom === b.dom && a.held === b.held && a.selected === b.selected &&
      a.pocketTransfer === b.pocketTransfer && a.bottom === b.bottom && a.depth === b.depth;
  }

  function render(now) {
    frame = 0;
    if (dead || !hasLayout) return;
    const trace=window.NomadSceneFPS?.journal;
    trace?.begin();
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    const pose = camera.pose;
    const optics = camera.optics;
    if (!optics || !pose.zoom) return;
    if (lost || context.isContextLost()) { suspend(); return; }
    const compact = width <= 660;
    const destination = viewport.dataset.view;
    const compactStationFlight = compact && camera.flying && (destination === 'map' || destination === 'periodic');
    trace?.stage('book');
    const bookInFrame = updateCollectionBook(width, height);
    trace?.stage('objects');
    trackCamera(width,height,now);
    for (const entry of cards.values()) if (entry.lastPose !== pose || !sameProjection(entry.lastData,entry.snapshot)
        || width !== renderWidth || height !== renderHeight || entry.lastTravel !== travelingCard?.id
        || entry.rank >= 3) {
      entry.lastPose = pose;
      entry.lastData = entry.snapshot;
      entry.lastTravel = travelingCard?.id;
      classify(entry,width,height,now,pose);
    }
    const ratio = frameRatio(width, height, pose, now);
    trace?.stage('textures');
    if (scheduleCards(now)) return;
    trace?.stage('objects');
    if (width !== renderWidth || height !== renderHeight || ratio !== renderRatio) {
      renderWidth = width;
      renderHeight = height;
      renderRatio = ratio;
      renderer.setDrawingBufferSize(width,height,ratio);
      if (presented && fixedCompactDensity) resizePresentation();
    }
    camera.paintWorld();
    updateCamera(width, height, pose, optics);
    trace?.stage('book');
    bookLoaded?.refine(view, width, height, ratio, pose, now >= detailAfter);
    trace?.stage('map');
    positionMap();
    // Plant contact shadows render with their instances and do not enter the scene shadow map.
    trace?.stage('objects');
    plantRenderer?.update({...planting,camera:view,reduced:reduceMotion.matches});
    if (worldPaper.layout(activePapers)) {
      for (const sheet of activePapers) sheet.paint();
      shadowsDirty = true;
    }
    paper.setScale(pose.zoom);
    for (const entry of cards.values()) if (entry.model) updateCard(entry, optics, now);
    let visiblePlants = plants;
    for (const sheet of activePapers) if (sheet.progress > .002) {
      const { x, y, width: wide, height: tall } = sheet.sheetBounds;
      const left = x - 28, top = y - 28;
      const right = x + wide * (sheet.compact ? 1 : sheet.progress) + 28;
      const bottom = y + tall * (sheet.compact ? sheet.progress : 1) + 28;
      visiblePlants = visiblePlants.filter(plant => plant.x < left || plant.x > right || plant.y < top || plant.y > bottom);
    }
    if (!activeSalt?.dom && activeSalt?.amount > .01) {
      const {x, y, amount, scale} = activeSalt;
      visiblePlants = visiblePlants.filter(plant => Math.abs(plant.x - x) > 6.4 * scale * amount
        || Math.abs(plant.y - y) > 3.1 * scale * amount);
    }
    if (vegetation.update(visiblePlants, now)) shadowsDirty = true;
    if (vegetation.animating) invalidate();
    if (nacl?.animate(now, reduceMotion.matches)) shadowsDirty = true;
    if (nacl?.animating) invalidate();
    layoutTabs();
    trace?.stage('map');
    const bounds = mapFraming(width, height);
    const {visible, coversView} = bounds;
    const mapState = foldingMap?.state;
    trace?.stage('objects');
    if (props.update(bounds.world,mapState?.progress ?? (getMapPose().folded ? 0 : 1))) {
      shadowsDirty = true;
    }
    trace?.stage('map');
    const mapFlight = viewport.dataset.view === 'map' && camera.flying;
    const folded = mapState && (mapState.moving || !mapState.open);
    const visiblePacket = Boolean(folded && visible);
    const mapOverview = compact && !visiblePacket && !(mapGripHighlighted && pose.zoom > .22)
      && (visible && pose.zoom < .31 || mapFlight)
      && ![...cards.values()].some(({snapshot}) => snapshot.held);
    trace?.stage('book');
    const bookAnimating = collectionBook?.animating || viewport.dataset.view === 'book' && camera.flying;
    if (bookLoaded && useBookCasters !== !compact) {
      useBookCasters = !compact;
      for (const caster of bookCasters) caster.castShadow = useBookCasters;
      shadowsDirty = true;
    }
    trace?.stage('map');
    if (foldingMap) {
      if (foldingMap.group.visible !== visiblePacket) shadowsDirty = true;
      foldingMap.group.visible = visiblePacket;
      if (visiblePacket) {
        foldingMap.setLanguage(document.documentElement.lang);
        foldingMap.refreshPrint();
      }
    }
    trace?.stage('objects');
    const liveDesktopBook = !compact && collectionBook?.animating && bookLoaded?.root.visible;
    const reuseShadow = bookAnimating && !visiblePacket && !liveDesktopBook;
    const shadows = !compactStationFlight && !mapOverview &&
      (reuseShadow ? Boolean(key.shadow.map) : updateShadows(width, height, pose.zoom));
    // A book or map flight can precede the first depth pass.
    key.castShadow = shadows;
    if (shadows && !key.shadow.map) renderer.shadowMap.needsUpdate = true;
    floor.visible = folded || !coversView || !mapPaper.ready;
    floor.material = mapOverview || compact && bookAnimating ? overviewStock : paper.material;
    trace?.stage('book');
    const liveBookShadow = Boolean(compact && bookLoaded?.root.visible && floor.visible);
    if (liveBookShadow) bookShadow ??= createCollectionBookShadow(THREE, scene, keyOffset);
    bookShadow?.update(collectionBook, liveBookShadow, strapPull);
    trace?.stage('map');
    if (map.wantsTiles) map.tiles.update(visible && !folded ? bounds : undefined);
    const inkReveal = map.inkReveal(now, visible && !folded && mapPaper.ready);
    if (mapPaper.update({visible:visible && !folded, groundVisible:floor.visible, detailed:map.markerVisible, overviewRevision:map.overviewRevision,
      closeRevision:map.closeRevision, blend:map.blend, shadows, noteScale:map.noteScale, inkReveal}) || inkReveal < 1) invalidate();
    trace?.stage('draw');
    try {
      // Submit links together before Three starts querying program status.
      // Limit this to the first visible pass of each lighting / binding state.
      // A temporary list avoids reparenting meshes or visiting the closed pages.
      const variant = Number(shadows) + (bookLoaded?.root.visible ? 2 : 0);
      if (!preparedViews.has(variant)) {
        const batch = new THREE.Group();
        scene.traverseVisible(object => {
          if (object.isMesh && !object.children.length) batch.children.push(object);
        });
        renderer.compile(batch,view,scene);
        preparedViews.add(variant);
      }
      renderer.render(scene, view);
      if (presentation) {
        trace?.stage('copy');
        presentation.drawImage(canvas,0,0);
      }
      trace?.stage('callbacks');
      if (stats) {
        stats.frames++;
        stats.textures = renderer.info.memory.textures;
        stats.calls = renderer.info.render.calls;
      }
    } catch {
      if (context.isContextLost()) { suspend(); return; }
      unavailable();
      return;
    }
    if (lost || context.isContextLost()) { suspend(); return; }
    if (bookLoaded?.root.visible && !bookAnnounced) {
      bookAnnounced = true;
      onCollectionBookReady?.();
    }
    if (collectionBook?.animating && (bookAnnounced || !bookInFrame)) {
      onCollectionBookFrame?.(now, bookInFrame);
    }

    for (const [id, entry] of cards) {
      if (!entry.pivot?.visible || entry.rank >= 3 || entry.announced) continue;
      entry.announced = true;
      onCardReady?.(id);
    }
    for (const [id, entry] of cards) if (entry.model && entry.snapshot.pocketTransfer && !entry.pocketPresented) {
      entry.pocketPresented = true;
      onPocketFrame?.(id);
    }
    if (!presented) {
      camera.useSharedFrame(true);
      viewport.prepend(canvas);
      viewport.classList.add('has-table-webgl', 'has-webgl-plants');
      viewport.classList.toggle('has-webgl-build-label',Boolean(versionLabel));
      presented = true;
      onFirstFrame?.();
      // Start the remaining artwork after the first scene has been presented.
      if (collectionBook || [...cards.values()].some(entry => !entry.model)) invalidate();
    }
    if (window.NomadSceneFPS) {
      let visibleCards=0, sheets=0;
      for (const entry of cards.values()) if (entry.inView && entry.pivot?.visible) visibleCards++;
      const area=bounds.world;
      for (const sheet of activePapers) {
        const r=sheet.sheetBounds;
        if (sheet.progress>.002 && r && r.x+r.width>area.x && r.y+r.height>area.y &&
            r.x<area.x+area.width && r.y<area.y+area.height) sheets++;
      }
      trace?.visible(visible && (visiblePacket || mapPaper.ready),bookLoaded?.root.visible,
        visibleCards,sheets,visiblePlants.length,Boolean(presentation));
      window.NomadSceneFPS.present(Boolean(frame),{scene:destination,zoom:pose.zoom,
        cards:visibleCards,sheets,width:canvas.width,height:canvas.height,textures:renderer.info.memory.textures});
    }
  }

  const resize = new ResizeObserver(invalidate);
  resize.observe(viewport);
  window.addEventListener('resize', invalidate);
  reduceMotion.addEventListener('change', invalidate);

  function contextLost(event) {
    event.preventDefault();
    suspend();
  }

  function suspend() {
    if (lost || dead) return;
    lost = true;
    reflectionWarmup?.dispose();
    reflectionWarmup = undefined;
    window.NomadSceneFPS?.context(true);
    if (stats) stats.losses++;
    for (const entry of cards.values()) entry.job?.abort();
    recoveryTimer = setTimeout(unavailable, 750);
  }

  // Three restores its internal state first. Reuse the latest snapshots,
  // camera and scene, including any updates received during the outage.
  function restored() {
    if (!lost || dead) return;
    clearTimeout(recoveryTimer);
    lost = false;
    preparedViews.clear();
    prepareReflection();
    window.NomadSceneFPS?.context(false);
    if (stats) stats.restores++;
    renderWidth = 0;
    shadowsDirty = true;
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }

  function unavailable() {
    if (dead) return;
    destroy();
    onUnavailable?.();
  }

  function destroy() {
    if (dead) return;
    dead = true;
    camera.useSharedFrame(false);
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(recoveryTimer);
    canvas.removeEventListener('webglcontextrestored', restored);
    clearTimeout(detailTimer);
    clearTimeout(bookWarmTimer);
    resize.disconnect();
    window.removeEventListener('resize', invalidate);
    reduceMotion.removeEventListener('change', invalidate);
    canvas.removeEventListener('webglcontextlost', contextLost);
    viewport.classList.remove('has-table-webgl','has-webgl-build-label');
    viewport.classList.remove('has-webgl-plants');
    tabs?.classList.remove('has-webgl-tabs');
    if (presentation) {
      presentation.canvas.remove();
      presentation.canvas.width = presentation.canvas.height = 0;
      presentation = undefined;
    }
    canvas.remove();
    for (const entry of cards.values()) removeCard(entry);
    cards.clear();
    paperTabs?.clear();
    boards.dispose();
    paper.material.map.dispose();
    paper.material.bumpMap.dispose();
    floor.geometry.dispose();
    bookShadow?.dispose();
    paper.material.dispose();
    overviewStock.dispose();
    mapPaper.dispose();
    foldingMap?.dispose();
    props.dispose();
    if (periodicCrystal) disposeMesh(periodicCrystal);
    specimen.dispose();
    vegetation.dispose();
    plantRenderer?.dispose();
    salt.dispose();
    wood?.dispose();
    worldPaper.dispose();
    versionLabel?.dispose();
    nacl?.dispose();
    bookLoaded?.dispose();
    key.shadow.dispose();
    reflectionWarmup?.dispose();
    renderer.dispose();
  }

  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', restored);
  function cardPrint(id) {
    const entry = cards.get(id);
    const image = entry?.model?.print.map.image;
    if (!image || !entry.face) return image;
    // An HTML canvas has only one parent. A second overlay must not
    // steal the first face when two identical cards lie on paper.
    if (entry.domCopy?.isConnected) return entry.domCopy;
    entry.domCopy = undefined;
    if (!image.parentNode || image.closest('[data-card]')?.dataset.card === id) return image;
    if (!viewport.querySelector(`.board-card.is-on-paper[data-card="${CSS.escape(id)}"]`)) return image;
    const copy = document.createElement('canvas');
    copy.width = image.width;
    copy.height = image.height;
    copy.getContext('2d').drawImage(image,0,0);
    entry.domCopy = copy;
    return copy;
  }
  function setWoodPose(rect,bounds) {
    woodRect = rect;
    wood?.set(rect);
    visibleWoodBounds = bounds;
    shadowsDirty = true;
    invalidate();
  }
  return {update, invalidate, setTravelCard, cardPrint, pocketPrint:id => bookLoaded?.pocketPrint(id), setPapers, setNaclLattice, setElementSpecimen, setPeriodicPose, setPeriodicCrystal, setCollectionBook, setMapOpen, prepareMapFold, mapSurface,
    mapCordAt, setMapCordFeedback, sceneGripPoint, setSceneGrip, setWoodPose, preparePlant, setPlanting, pickPlant, pickTab, setSalt, pickSalt, destroy};
}
