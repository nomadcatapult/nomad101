import {articleTethers} from './article-tethers.js?v=190';
import {createObjectGrips,createLeafHandles} from './scene-handles.js?v=216a';
import {createKinship} from './scene-kinship.js?v=149c';
import {createSpaceRenderer} from './space-tools-render.js?v=216a';
import {createToolPicker} from './scene-pick.js';
import {makeBoard} from '../card-3d/card-geometry.js';
import {loadStudioStock} from '../card-3d/card-face.js?v=2037';
import {createSceneTools} from './scene-tools.js?v=175';
import { createCanopy } from './table-canopy.js?v=141e';
import { crownContact } from './plant-contact.js?v=94';
import { createTextureBudget } from './texture-budget.js?v=2037';
import {Vector3} from '../card-3d/vendor/three.core.js';
import {createBackend} from './table-backend.js?v=127';
import { createBoardMaterials } from '../card-3d/board-materials.js?v=172';
import { makeStudioPaper, makeStudioOverviewPaper } from '../card-3d/studio-paper.js?v=58';
import { createVegetation3D } from './vegetation-3d.js?v=plant-scale4';
import { createWorldPaper, paperContactHeight } from './paper-world-3d.js?v=191';
import { createNaclWorld } from './nacl-world.js?v=149b';
import { createSaltScene } from './salt-scene.js?v=2037';
import {createDeckFloor, createDeckMachine} from './deck-machine.js?v=195';
import {createDeckDrive} from './deck-drive.js?v=195';
import { makeWoodBoard } from './wood-board.js?v=216a';
import { createPaperLinks } from './paper-links.js?v=170a';
import { createMapPaper } from './board-map-3d.js?v=144';
import { createStationProps } from './station-props.js?v=171';
import { createBuildLabel } from './build-label-3d.js?v=plaque1';
import { createElementSpecimen } from './element-specimen-3d.js';
import { createCollectionBookShadow } from './collection-book-shadow.js?v=166a';
import './surface-orientation.js';
import { boardHeight, createCardLayer } from './render-split-cards.js?v=193';
import { setupLighting, resetShadowTarget, createShadowFitter } from './render-split-shadows.js?v=2037';
import { createRenderLayout } from './table-render-layout.js?v=149b';

const {cardSurfaceAngles, cardSurfacePoint} = globalThis.NomadTableSurface;
const floorSize = 131072;
const floorStep = floorSize / 4;
const {x:lightX, y:lightY, z:lightHeight} = globalThis.NomadTableLight.key;
const keyOffset = new Vector3(lightX, lightY, lightHeight);
import { makePeriodicCrystal } from './periodic-crystal.js?v=2037';

// Fade only inside the overview. Use the same map-space bounds as mapFraming
// so a rotated map and a reversed pan reach the same intensity at the edge.
export function overviewShadowWeight(bounds, rect, zoom) {
  const overlap = Math.min(bounds.right - rect.x, rect.x + rect.width - bounds.left,
    bounds.bottom - rect.y, rect.y + rect.height - bounds.top);
  const t = Math.max(0, Math.min(1, overlap * zoom / 96, (.31 - zoom) / .04));
  return 1 - t * t * (3 - 2 * t);
}

// Keep the lit WebGPU pipelines when zooming beyond the last caster.
// Unlike compact views, a desktop landscape starts without a shadow target.
// Only reuse an existing map there, never allocate one for an empty view.
export function setKeyShadow(key, gpu, compact, shadows, intensity) {
  key.castShadow = shadows || compact || (gpu && Boolean(key.shadow.map));
  key.shadow.intensity = shadows ? intensity : 0;
}

// Three's WebGPU ShadowNode reads the light's flags, not renderer.shadowMap.
// Keep the first allocation and explicit refreshes, then reuse the map while
// its contribution is zero. A visible shadow updates on the very next draw.
export function scheduleKeyShadow(renderer, key, gpu) {
  const shadow = key.shadow;
  if (gpu) {
    shadow.autoUpdate = shadow.intensity !== 0 || !shadow.map;
    return Number(key.castShadow && (shadow.autoUpdate || shadow.needsUpdate));
  }
  if (key.castShadow && !shadow.map) renderer.shadowMap.needsUpdate = true;
  return Number(key.castShadow && renderer.shadowMap.needsUpdate);
}

// Measures JS notification latency, including event loop stalls. This is
// neither GPU execution time nor a count of frames waiting for presentation.
function createQueueProbe() {
  let pending, frames = 0, next = 0, stopped = false;
  let queueCallbackMs, queueCallbackFrames, queueProbeFailed;
  function complete(failed) {
    if (stopped) return;
    if (failed) {
      queueProbeFailed = true;
    } else {
      queueCallbackMs = Math.round(performance.now() - pending);
      queueCallbackFrames = frames;
      if (queueCallbackMs > 250) globalThis.NomadDiagnostics?.queueSlow?.(queueCallbackMs, frames);
    }
    pending = undefined;
  }
  function sample(queue) {
    if (stopped || queueProbeFailed) return;
    if (pending !== undefined) { frames++; return; }
    const now = performance.now();
    if (now < next) return;
    next = now + 500;
    frames = 0;
    pending = now;
    try {
      queue.onSubmittedWorkDone().then(() => complete(false), () => complete(true));
    } catch { complete(true); }
  }
  function snapshot() {
    return {queueCallbackMs, queueCallbackFrames, queueProbeFailed,
      queuePendingMs:pending === undefined ? undefined : Math.round(performance.now() - pending),
      queuePendingFrames:pending === undefined ? undefined : frames};
  }
  return {sample, snapshot, stop() { stopped = true; }};
}

function disposeMesh(root) {
  root.traverse(object => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material?.dispose();
  });
}

export async function makeTableRenderer({
  space, propSupports, canDragProp, toolPhysics, toolSupports, syncInk, resumeToolTouch, deskDice,
  storage, allowGPU = true, backendAttempt, deskGesture = () => false, cameraGesture = () => false, viewport, camera, tabs, woodRect, woodFrame, map, mapRect, mapPose, getMapPose, periodicRect, periodicPose, packageLabel, onFirstFrame, onCardReady, onCardEvicted, onCardError, onCardPrintChanged, onPocketFrame,
  onCollectionBookReady, onCollectionBookFrame, onCollectionBookError, onStartupBookFrame, onSceneGripFrame, onUnavailable,
}) {
  // Keep print density on iOS, but avoid a second multisampled colour/depth
  // buffer alongside WebKit's presentation canvas.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const {THREE, canvas, renderer, gpu, isLost, adapt} = await createBackend(ios, allowGPU, backendAttempt);
  // Keep the phone allocation budget across rotation, independent of the UI layout.
  const phone = (ios || navigator.maxTouchPoints > 0) &&
    Math.min(viewport.clientWidth,viewport.clientHeight) <= 660;
  const mobile = phone || viewport.clientWidth <= 660;
  const budget = createTextureBudget({renderer,gpu,mobile});
  const queueProbe = gpu && ios ? createQueueProbe() : undefined;
  let nextLocalSample = 0, coverReported = false;
  function graphicsSample() {
    return {api:gpu?'webgpu':'webgl2',width:canvas.width,height:canvas.height,
      textures:renderer.info.memory.textures,
      textureMiB:budget.signal.tracked ? Math.round(budget.signal.bytes/104857.6)/10 : undefined,
      peakMiB:budget.signal.tracked ? Math.round(budget.signal.peakBytes/104857.6)/10 : undefined,
      bookVisible:Boolean(bookLoaded?.root.visible),bookCompiling,
      ...queueProbe?.snapshot()};
  }
  const scene = new THREE.Scene();
  const deckDrive = createDeckDrive(invalidate);
  scene.background = new THREE.Color(0xe8dbc0);
  const view = new THREE.PerspectiveCamera();
  const key = setupLighting(renderer, scene, mobile, THREE, keyOffset);
  backendAttempt?.ready?.('light');
  // The timeout may expire with a texture still decoding. Release the
  // partial scene now and retire late results before attaching any canvas.
  const staged=[];
  let abandoned=false;
  function abandon() {
    if(abandoned)return;
    abandoned=true;
    for(const dispose of staged) dispose();
    staged.length=0;
    key.shadow.dispose();
    budget.dispose();
    renderer.dispose();
    canvas.width=canvas.height=0;
  }
  async function track(key, resource) {
    const value = await resource;
    const dispose=()=>{
      if(key==='paper'){
        const {material}=value;
        material.map.dispose();
        if(material.bumpMap!==material.map) material.bumpMap?.dispose();
        material.dispose();
      }else value?.dispose?.();
    };
    if(abandoned){dispose();return;}
    staged.push(dispose);
    backendAttempt?.ready?.(key);
    return value;
  }
  const normalShadowIntensity = key.shadow.intensity;
  const floorStock = {width: floorSize, height: floorSize, grid: boardHeight / .66};
  let paper;
  let boards;
  let worldPaper;
  try {
    backendAttempt?.check?.();
    backendAttempt?.signal?.addEventListener('abort',abandon,{once:true});
    [paper, boards, worldPaper] = await Promise.all([
      track('paper', makeStudioPaper(THREE, {...floorStock, persistent: true})),
      track('wood', createBoardMaterials(THREE, renderer, {compact: mobile})),
      track('sheets', createWorldPaper(THREE, renderer, {scene,view,viewport,camera,invalidate,
        get reduced(){return reduceMotion;},get boards(){return boards;}})),
      viewport.dataset.view === 'map' ? track('map', map.print.decode()) : undefined,
    ]);
    backendAttempt?.check?.();
  } catch (error) {
    abandon();
    throw error;
  } finally {
    backendAttempt?.signal?.removeEventListener('abort',abandon);
    staged.length=0;
  }

  const floorSurface = createDeckFloor(THREE, floorSize);
  const floor = new THREE.Mesh(floorSurface.geometry, paper.material);
  let bookShadow;
  const bookCasters = [];
  let useBookCasters;
  floor.receiveShadow = true;
  scene.add(floor);
  const deckMachine = createDeckMachine(THREE,scene);
  const versionLabel = createBuildLabel(THREE,packageLabel);
  if (versionLabel) scene.add(versionLabel.mesh);
  const overviewStock = makeStudioOverviewPaper(THREE, paper.material.map, floorStock);
  const mapPaper = createMapPaper(renderer, mapRect, map, invalidate, mobile);
  let foldingMap;
  let pendingMap;
  let lastMapPose;
  let mapGripHighlighted = false;
  let strapPull = 0, closingGrip = 0;

  function prepareMapFold() {
    pendingMap ??= import('./webgl-fold-map.js?v=144').then(async ({createFoldMap}) => {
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

  function sceneGripPoint(id,folded=false) {
    if (id === 'map') {
      positionMap();
      if (folded) {
        const grip=foldingMap?.packetGripPoint();
        return grip && !mapCornerCovered(grip) ? grip : null;
      }
      return mapPaper.cornerGripPoint();
    }
    const point = bookLoaded?.strapGripPoint();
    const grip=point && {x:point.x,y:-point.y,z:point.z};
    const center = folded && grip && bookLoaded.strapGripPoint(true);
    if (center) grip.claspCenter = {x:center.x,y:-center.y,z:center.z};
    return grip && (folded || !mapCornerCovered(grip)) ? grip : undefined;
  }

  function setSceneGrip(id,state) {
    if (id === 'map') {
      mapGripHighlighted = state.highlighted;
      mapPaper.setCornerGrip(state);
      foldingMap?.setCornerGrip(state);
    } else {
      if(collectionBook?.animating)return;
      strapPull = state.progress;
      bookLoaded?.setStrapGrip(state);
    }
    shadowsDirty = true;
    invalidate();
  }

  function bookClaspCovered(point,z) {
    return mapCornerCovered({...camera.toWorld(point,z),z});
  }
  scene.add(mapPaper.group);
  const props = createStationProps(THREE, {mapRect, periodicRect, viewport, camera, view, invalidate, canDragProp, toolPhysics,
    supports:()=>[...propSupports(), ...Array.from(cards.values(),({snapshot:s})=>{
      const width=190*(s.scale??1),height=304*(s.scale??1);
      return {x:s.x-width/2,y:s.y-height/2,width,height,angle:s.angle,elevation:s.elevation,bounce:.16};
    })]});
  scene.add(props.group);
  let periodicCrystal, periodicExpanded;

  function setPeriodicCrystal({point,z,turn,yaw,radius,expanded}) {
    periodicExpanded=expanded;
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
  const canopy = createCanopy(THREE, renderer, canvas, viewport, scene);
  let plantRenderer;
  let plantRendererPromise;
  let planting = {plants:[], preview:null};
  const salt = createSaltScene();
  const wood = woodRect && makeWoodBoard(THREE, woodRect, invalidate);
  let visibleWoodBounds = woodFrame;
  scene.add(vegetation.group, worldPaper.group, salt.group);
  if (wood) scene.add(wood.mesh);
  let plants = [];
  let activePapers = [];
  const tethers = articleTethers(THREE,scene);
  const objectGrips=createObjectGrips(THREE,{scene,view,viewport,camera,invalidate});
  const paperLinks = createPaperLinks(THREE,scene,{storage,view,viewport});
  let activeSalt;
  let activeNacl;
  let terrain;
  let terrainPending;
  let activeSpecimen;
  let nacl;
  let collectionBook;
  let renderedBook;
  let bookLowDetail = false;
  let bookLoaded;
  // A lighting variant is needed only once per context.
  const preparedViews = new Set();
  let mapWarmTimer;
  // WebGPU compilation uses shared renderer state across awaits. Serialize
  // requests, including the mobile book's single group of material samples.
  let compilation = Promise.resolve();
  function compileOne(sample, camera = view, lighting = scene, temporary = true) {
    const task = compilation.then(async () => {
      try {
        if (dead || lost || isLost()) return;
        adapt(sample);
        await renderer.compileAsync(sample, camera, lighting);
      } finally {
        // The geometry and material still belong to the original scene.
        if (temporary) sample.dispose();
      }
    });
    compilation = task.catch(() => {});
    return task;
  }
  async function prepareGPU(root, includeHidden = false, batchSize = 1) {
    const meshes = [];
    const seen = new Set();
    root[includeHidden ? 'traverse' : 'traverseVisible'](mesh => {
      if (!mesh.isMesh || mesh.isInstancedMesh || (includeHidden && mesh.userData.skipWarmup) || seen.has(mesh.material)) return;
      seen.add(mesh.material);
      meshes.push(mesh);
    });
    function sampleOf(mesh) {
      const sample = new THREE.Mesh(mesh.geometry, mesh.material);
      sample.receiveShadow = mesh.receiveShadow;
      sample.frustumCulled = false;
      return sample;
    }
    // Bound startup batches on large saved desks. The book uses one group.
    while (batchSize > 1 && meshes.length && !dead && !lost && !isLost()) {
      const batch = new THREE.Group();
      try {
        for (const mesh of meshes.splice(0, batchSize)) batch.add(sampleOf(mesh));
        await compileOne(batch, view, scene, false);
      } finally {
        for (const sample of batch.children) sample.dispose();
      }
    }
    while (meshes.length && !dead && !lost && !isLost()) {
      await compileOne(sampleOf(meshes.pop()));
    }
  }
  function queueGPUPrograms() {
    // Prepare the map before the first zoom-out. Its hidden parent would
    // otherwise exclude the print and ink from the initial compilation.
    const expires = performance.now() + 10000;
    function prepare() {
      if (dead || lost || performance.now() >= expires) return;
      if (document.hidden || !mapPaper.ready || cameraGesture() || camera.flying || collectionBook?.animating) {
        mapWarmTimer = setTimeout(prepare, 240);
        return;
      }
      const batch = new THREE.Group();
      if (versionLabel?.mesh) batch.children.push(versionLabel.mesh);
      if (!mapPaper.group.visible) batch.children.push(mapPaper.group);
      if (phone || viewport.clientWidth <= 660) {
        const stock = new THREE.Mesh(floor.geometry, floor.material === overviewStock ? paper.material : overviewStock);
        stock.receiveShadow = floor.receiveShadow;
        batch.add(stock);
      }
      prepareGPU(batch, true).catch(error => {
        if (!dead && !lost) console.warn('WebGPU warmup skipped', error);
      });
    }
    mapWarmTimer = setTimeout(prepare, 80);
  }
  function queueMapPrograms() {
    clearTimeout(mapWarmTimer);
    if (gpu) return queueGPUPrograms();
    if (!mobile || dead || lost || mapPaper.group.visible) return;
    mapWarmTimer = setTimeout(() => {
      if (dead || lost || document.hidden || mapPaper.group.visible) return;
      if (camera.flying || performance.now() < detailAfter) {
        queueMapPrograms();
        return;
      }
      // Link the map materials before crossing its visibility boundary.
      // Do not upload offscreen tiles or issue a second draw.
      const batch = new THREE.Group();
      for (const group of [mapPaper.group, props.group]) {
        group.traverse(mesh => {
          if (mesh.isMesh && !mesh.children.length) batch.children.push(mesh);
        });
      }
      renderer.compile(batch,view,scene);
    }, 360);
  }
  let bookPending = false;
  let bookCompiling = false;
  let bookWarming = false;
  let bookPrepared = false;
  let bookWarmTimer;
  let bookAnnounced = false;

  const cards = new Map();
  let tabFrame;
  const {paperTabs, layoutTabs, clearGlint, pickTab, pickPlant, pickSalt, mapCornerCovered, mapFraming,disposeTabHover} = createRenderLayout({
    viewport,invalidate,
    pullStock:worldPaper.pullStock,
    THREE, scene, view, camera, cards, boards, tabs, salt, cardSurfaceAngles,
    mapRect, mapPose, getMapPose,
    frame: {
      get renderWidth() { return renderWidth; },
      get renderHeight() { return renderHeight; },
      get tabFrame() { return tabFrame; },
      get plantRenderer() { return plantRenderer; },
      get foldingMap() { return foldingMap; },
    },
    markShadowsDirty() { shadowsDirty = true; },
  });
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const target = new THREE.Vector3();
  let frame = 0, requestedAt;
  let dead = false;
  let lost = false;
  let lastLoss = -Infinity;
  let recoveryTimer;
  const stats = new URLSearchParams(location.search).get('renderStats') === '1'
    ? (window.nomadRenderStats = {frames:0, loads:0, upgrades:0, cancelled:0, evictions:0, losses:0, restores:0})
    : null;
  if (stats) stats.budget = budget.signal;
  let hasLayout = false;
  let presented = false;
  let shadowsDirty = true;
  let renderWidth = 0;
  let renderHeight = 0;
  let renderRatio = 0;
  let lastBufferChange;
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
    if (!frame && !dead && !lost && !document.hidden) {
      requestedAt=window.NomadLocalJournal?.active ? performance.now() : undefined;
      window.NomadSceneFPS?.request();
      frame = requestAnimationFrame(render);
    }
  }

  function ensurePlantRenderer() {
    plantRendererPromise ??= import('./planted-plants-3d.js?v=94').then(({createPlantedPlants3D}) => {
      if (dead) throw new Error('Table renderer is unavailable');
      plantRenderer = createPlantedPlants3D(THREE, invalidate);
      scene.add(plantRenderer.group);
      invalidate();
      return plantRenderer;
    });
    return plantRendererPromise;
  }

  const warmedPlants = new WeakSet();
  async function preparePlant(id) {
    const plants = await ensurePlantRenderer();
    await plants.load(id);
    const mesh = plants.batches.get(id)?.mesh;
    if (!gpu || !mesh || dead || lost || warmedPlants.has(mesh)) return;
    // The placement preview has a different material from the solid tree.
    // Compile the instanced variant during placement, without delaying input.
    warmedPlants.add(mesh);
    const sample = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1);
    sample.frustumCulled = false;
    compileOne(sample).catch(() => {
      warmedPlants.delete(mesh);
    });
  }

  function setPlanting(next) {
    if (planting.plants === next.plants && planting.preview === next.preview) return;
    planting = next;
    if (next.plants.length && !plantRenderer) ensurePlantRenderer().catch(() => {});
    invalidate();
  }

  let printDensityUntil = 0;
  function frameRatio(width, height, pose, now) {
    const compact = phone || width <= 660;
    if (compact && !fixedCompactDensity && collectionBook?.animating) return Math.min(devicePixelRatio, 1.08);
    const zoomShowsPrint = pose.zoom >= .6 && pose.zoom <= 1.55;
    const closeBookPrint = pose.zoom >= 1.55 && bookLoaded?.root.visible && collectionBook?.open >= .999;
    const usable = compact && !fixedCompactDensity && devicePixelRatio > 1.3 && (zoomShowsPrint || closeBookPrint);
    // A local gesture need not resample every stationary label. Keep the
    // camera budget independent of deferred card and book refinements.
    const cameraMoving = cameraGesture() || pose !== previousPose || camera.flying || collectionBook?.animating;
    const moving = cameraMoving || activePapers.some(({progress}) => progress > .001 && progress < .999)
      || [...cards.values()].some(entry => entry.snapshot.dynamic);

    previousPose = pose;
    if (moving) detailAfter = now + 220;
    const pending = (mobile || budget.signal.pressure === 'critical' || pose.zoom >= .6) && now < detailAfter;
    if (pending && !detailTimer) {
      detailTimer = setTimeout(() => { detailTimer = undefined; invalidate(); }, Math.ceil(detailAfter - now + 5));
    }
    const sharpen = usable && now >= printDensityUntil && (closeBookPrint || [...cards.values()].some(entry => entry.inView));
    // Keep one stable allocation on mobile WebKit, including during a pinch.
    // Supersample thin edges without allocating multisampled depth targets.
    if (compact && fixedCompactDensity && gpu && devicePixelRatio>1.3)
      return Math.min(devicePixelRatio,1.8,Math.sqrt(1200000/(width*height)));
    const limit = compact ? sharpen ? 1.72 : 1.3 : 1.65;
    const pixels = sharpen ? 980000 : 2700000;
    return Math.min(limit, Math.max(compact ? 1.15 : 1.2, devicePixelRatio), Math.sqrt(pixels / (width * height)));
  }

  function anchorFloor() {
    const x = Math.round(target.x / floorStep) * floorStep;
    const y = Math.round(target.y / floorStep) * floorStep;
    floor.position.set(x, y, 0);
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
    paperLinks.update(activePapers,woodRect);
    props.markDirty();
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
    // Capture before clearing pointer feedback. The moving mesh and its
    // ground shadow use the same continuation, even on a skipped first frame.
    if(snapshot?.animating&&!snapshot.target){
      if(!collectionBook?.animating||collectionBook.target)closingGrip=strapPull;
      strapPull=globalThis.NomadCollectionBookLayout.closingTonguePull(snapshot.open,closingGrip);
    }else if(snapshot?.animating||!snapshot?.target||collectionBook?.animating){
      closingGrip=strapPull=0;
    }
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
    // On phones the printed cover stays interactive until the first opening.
    // target can already be true while progress is zero and waiting for a mesh.
    const wantsBook = collectionBook.target || collectionBook.open > 0 || collectionBook.animating;
    // The lightweight closed cover is in front of the whole WebGL canvas.
    // A sheet resting on that cover needs the journal in the same depth
    // buffer, even if the user has never opened the book.
    const carriesPaper = mobile && !bookLoaded && visible && activePapers.some(sheet => {
      if(!sheet.sheetBounds || sheet.elevation < elevation)return false;
      const {x:left,y:top,width:w,height:h}=sheet.sheetBounds;
      const radius=Math.hypot(w/2,h/2+48);
      return left+w/2+radius>=x && left+w/2-radius<=x+wide &&
        top+h/2+radius>=y && top+h/2-radius<=y+tall;
    });
    if (mobile && !wantsBook && !bookLoaded && !carriesPaper && !previewCover) {
      if (visible && !coverReported && window.NomadLocalJournal?.active) {
        coverReported = true;
        window.NomadLocalJournal.mark('book-cover',graphicsSample());
      }
      if (!visible) return false;
    }
    if ((collectionBook.animating || presented && (visible || nearby)) && !bookLoaded && !bookPending) {
      // Keep the printed cover during camera motion. Wake up even at 10%,
      // where the normal detail pass sleeps. Explicit opening takes priority.
      const remaining = printDensityUntil - performance.now();
      if (remaining > 0 && !collectionBook.animating && !collectionBook.open && viewport.dataset.view !== 'book') {
        if (!detailTimer) detailTimer = setTimeout(() => {
          detailTimer = undefined;
          invalidate();
        }, Math.ceil(remaining + 5));
        return visible;
      }
      bookPending = true;
      window.NomadDiagnostics?.mark('book-import');
      import('./collection-book-3d.js?v=168a').then(({createCollectionBook3D}) => {
        if (!dead) window.NomadDiagnostics?.mark('book-create');
        if (!dead) return createCollectionBook3D(THREE, renderer, scene, invalidate, phone,
          gpu ? (root, camera, lighting) => compileOne(root, camera, lighting, false) : undefined);
      }).then(model => {
        if (dead) { model?.dispose(); return; }
        bookLoaded = model;
        model?.root.traverse(object => { if (object.castShadow) bookCasters.push(object); });
        useBookCasters = undefined;
        if (gpu && model && collectionBook) {
          bookCompiling = true;
          if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('book-compile',graphicsSample());
          model.set({...collectionBook, visible:true});
          prepareGPU(model.root, false, phone ? Infinity : 1).catch(error => {
            if (!dead && !lost) console.warn('Journal warmup skipped', error);
          }).finally(() => {
            bookCompiling = false;
            invalidate();
          });
        }
        bookLoaded?.set({...collectionBook, visible:false});
        invalidate();
      }).catch(() => { if (!dead) onCollectionBookError?.(); });
    }
    if (!bookLoaded || bookCompiling) return visible;
    const show = visible && collectionBook.mesh;
    const screenWidth = Math.max(...points.map(point=>point.x))-Math.min(...points.map(point=>point.x));
    const lowDetail = (phone || width <= 660) && screenWidth < (bookLowDetail ? 600 : 530);
    if (bookLoaded.root.visible !== show || show && (renderedBook !== collectionBook || bookLowDetail !== lowDetail)) {
      bookLoaded.set({...collectionBook, visible:show, lowDetail, strapPull});
      renderedBook = show ? collectionBook : undefined;
      bookLowDetail = lowDetail;
      shadowsDirty = true;
      onSceneGripFrame?.();
    }
    // Leaving the book view can keep the journal open on the desk. Only
    // release hidden prints once the physical cover is fully folded.
    const foldedPhone = phone && !wantsBook;
    if (foldedPhone && (!bookWarming || bookPrepared)) bookLoaded.releaseFoldedPrints();
    if (show && !foldedPhone && !collectionBook.animating && !bookWarming && !bookPrepared) {
      bookWarming = true;
      bookWarmTimer = setTimeout(async () => {
        if (dead || collectionBook.animating || (phone && !collectionBook.target && !collectionBook.open)) {
          bookWarming = false;
          if (!dead) invalidate();
          return;
        }
        window.NomadDiagnostics?.mark('book-warmup');
        try { await bookLoaded.prewarm?.(view, scene); }
        catch { /* The normal draw can still compile a context-specific program. */ }
        if (dead) return;
        bookPrepared = true;
        invalidate();
      }, 0);
    }
    return visible;
  }

  function setSalt(snapshot) {
    if (activeSalt?.x !== snapshot.x || activeSalt?.y !== snapshot.y || activeSalt?.amount !== snapshot.amount
      || activeSalt?.dom !== snapshot.dom) shadowsDirty = true;
    activeSalt = snapshot;
    salt.place(snapshot);
    if (snapshot.dom) salt.group.visible = false;
    invalidate();
  }

  const {syncCards, classifyCards, scheduleCards, updateCard, removeCard, setTravelCard, cardPrint} = createCardLayer({
    THREE, cards, camera, scene, boards, mobile, viewport, reduceMotion, stats, budget,
    cardSurfaceAngles, cardSurfacePoint, invalidate, unavailable,
    onCardError, onCardEvicted, onCardPrintChanged,
    markShadowsDirty() { shadowsDirty = true; },
    frame: {
      get dead() { return dead; },
      get presented() { return presented; },
      get detailAfter() { return detailAfter; },
      get renderWidth() { return renderWidth; },
      get renderHeight() { return renderHeight; },
    },
  });

  const fitShadows = createShadowFitter({
    THREE, key, keyOffset, camera, cards, renderer, mapRect, mapPose, getMapPose,
    mapPaper, props, versionLabel, packageLabel, paperContactHeight,
    dirty: {
      get value() { return shadowsDirty; },
      set value(next) { shadowsDirty = next; },
    },
  });

  function updateShadows(width, height, zoom) {
    return fitShadows(width, height, zoom, {
      foldingMap, activeNacl, activeSpecimen, bookLoaded, collectionBook,
      visibleWoodBounds, woodRect, activePapers, activeSalt,
    });
  }

  function update(snapshots, plantLayout = [], nextTabs) {
    plants = plantLayout;
    tabFrame = nextTabs;
    if (dead) return;
    hasLayout = true;
    syncCards(snapshots);
    props.markDirty();
    invalidate();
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

  const personal=window.NomadPersonal?.scene({createLeafHandles,THREE,scene,view,camera,viewport,boards,invalidateInk:invalidate,
    createPersonalStrap:args=>window.NomadPersonalCard.createPersonalStrap({...args,boards}),
    invalidate:()=>{shadowsDirty=true;invalidate();if(activePapers.length)syncInk?.();},createToolPicker,makeBoard,loadStudioStock});
  const tools=createSceneTools({THREE,scene,view,camera,viewport,cards,toolSupports,sheetMesh:worldPaper.sheetMesh,
    invalidate:()=>{shadowsDirty=true;invalidate();},nextFrame:invalidate,getPapers:()=>activePapers,syncInk,resumeToolTouch});
  let initialGPU = gpu ? 'cold' : 'ready';
  const previewMode=globalThis.NOMAD_CONTENT?.mode==='preview' && document.documentElement.dataset.deskPreview;
  const previewCover=previewMode==='kitchen'||previewMode==='diary';
  let dice;
  if (deskDice) {
    import('./dice-experiment.js?v=172').then(({mountDiceExperiment}) => {
      if (dead || lost) return;
      dice = mountDiceExperiment({THREE, scene, view, camera, viewport, motion: reduceMotion,
        invalidate:()=>{shadowsDirty=true;invalidate();}, deckDrive, periodicRect, canDragProp, boards});
    }).catch(error => console.warn('Dice tray unavailable', error));
  }
  let timeline;
  if(previewMode==='timeline'){
    try {
      const {mount}=await import('./preview-timeline.js?v=163a');
      timeline=await mount({T:THREE,view,camera,scene,viewport,mapPaper,mapRect,
        makeBoard,loadStudioStock,createToolPicker,invalidate,getMapPose});
    } catch(error) { console.warn('Timeline unavailable',error); }
  }
  function render(now) {
    if (!dead && !lost) camera.flushWheel?.();
    frame = 0;
    if (initialGPU === 'preparing') return;
    if (dead || !hasLayout) return;
    const requested=requestedAt;
    const profileStart=window.NomadLocalJournal?.active ? performance.now() : undefined;
    const localStart = now>=nextLocalSample ? profileStart : undefined;
    const trace=window.NomadSceneFPS?.journal;
    trace?.begin();
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    const pose = camera.pose;
    const optics = camera.optics;
    if (!optics || !pose.zoom) return;
    if (lost || isLost()) { suspend(); return; }
    const compact = phone || width <= 660;
    const destination = viewport.dataset.view;
    const compactStationFlight = compact && camera.flying && (destination === 'map' || destination === 'periodic');
    trace?.stage('book');
    if (cameraGesture() || pose !== previousPose || camera.flying || collectionBook?.animating) printDensityUntil = performance.now() + 220;
    const bookInFrame = updateCollectionBook(width, height);
    trace?.stage('objects');
    classifyCards(width, height, now, pose);
    const ratio = frameRatio(width, height, pose, now);
    trace?.stage('textures');
    if (scheduleCards(now)) return;
    trace?.stage('objects');
    if (width !== renderWidth || height !== renderHeight || ratio !== renderRatio) {
      renderWidth = width;
      renderHeight = height;
      renderRatio = ratio;
      lastBufferChange = performance.now();
      renderer.setDrawingBufferSize(width,height,ratio);
      // Keep WebGPU on its native swap chain even when Safari's bars change
      // the viewport height. Only WebGL needs the 2D presentation workaround.
      if (!gpu && presented && fixedCompactDensity) resizePresentation();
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
    if (plantRenderer?.react(view,cards,now)) invalidate();
    if (worldPaper.layout(activePapers,now)) {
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
    if (layoutTabs(now)) invalidate();
    tools.update(now);
    if (dice?.update(now)) shadowsDirty = true;
    trace?.stage('map');
    const bounds = mapFraming(width, height);
    if(spaceRender?.update(bounds)) shadowsDirty=true;
    if(personal?.update?.(bounds)) shadowsDirty=true;
    objectGrips.update();
    if (tethers.update(activePapers,cards,personal,woodRect,paperTabs,worldPaper.toolRoots)) invalidate();
    const {visible, coversView} = bounds;
    const mapState = foldingMap?.state;
    trace?.stage('objects');
    if (props.update(bounds.world,mapState?.progress ?? (getMapPose().folded ? 0 : 1),now,periodicExpanded)) {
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
    const continuousPaper = gpu && !compactStationFlight;
    const shadowWeight = !mapOverview ? 1 : continuousPaper ? overviewShadowWeight(bounds, mapRect, pose.zoom) : 0;
    const shadows = !compactStationFlight && shadowWeight > 0 &&
      (reuseShadow ? Boolean(key.shadow.map) : updateShadows(width, height, pose.zoom));
    setKeyShadow(key, gpu, compact, shadows, normalShadowIntensity * shadowWeight);
    const depthPass = scheduleKeyShadow(renderer, key, gpu);
    deckMachine.update(deckDrive.state);
    floorSurface.update(floor.position.x, floor.position.y, deckDrive.state.home);
    floor.visible = folded || !coversView || !mapPaper.ready;
    // The book has its own animated contact shadow. Keep the lit floor and
    // the world shadow contribution while the cover moves.
    floor.material = mapOverview && !continuousPaper ? overviewStock : paper.material;
    trace?.stage('book');
    const liveBookShadow = Boolean(compact && bookLoaded?.root.visible && floor.visible);
    if (liveBookShadow) bookShadow ??= createCollectionBookShadow(THREE, scene, keyOffset);
    bookShadow?.update(collectionBook, liveBookShadow, strapPull);
    trace?.stage('map');
    if (map.wantsTiles) map.tiles.update(visible && !folded ? bounds : undefined);
    const inkReveal = map.inkReveal(now, visible && !folded && mapPaper.ready);
    if (mapPaper.update({camera:ios ? camera : null, compact, projectedWidth:mapRect.width * pose.zoom * ratio,
      settled:!camera.flying && now >= detailAfter && now >= printDensityUntil, visible:visible && !folded, groundVisible:floor.visible, overviewRevision:map.overviewRevision,
      closeRevision:map.closeRevision, blend:map.blend, shadows:shadows && !mapOverview, inkReveal}) || inkReveal < 1) invalidate();
    const variant = Number(key.castShadow) + (bookLoaded?.root.visible ? 2 : 0);
    const programsBefore = (renderer.info.programs?.length ?? 0);
    let canopyPass;
    trace?.stage('draw');
    try {
      // Submit links together before Three starts querying program status.
      // Limit this to the first visible pass of each lighting / binding state.
      // A temporary list avoids reparenting meshes or visiting the closed pages.
      if (!gpu && !preparedViews.has(variant)) {
        trace?.stage('compile');
        const batch = new THREE.Group();
        scene.traverseVisible(object => {
          if (object.isMesh && !object.children.length) batch.children.push(object);
        });
        if (compact) {
          const otherStock = floor.material === overviewStock ? paper.material : overviewStock;
          batch.children.push(new THREE.Mesh(floor.geometry, otherStock));
        }
        renderer.compile(batch,view,scene);
        preparedViews.add(variant);
        trace?.stage('draw');
      }
      adapt?.(scene);
      // Build the first visible pipelines off the input handler. Re-read the
      // camera and layout on completion instead of drawing an obsolete pose.
      if (initialGPU === 'cold') {
        initialGPU = 'preparing';
        prepareGPU(scene, false, 12).catch(error => {
          if (!dead && !lost) console.warn('Initial WebGPU compilation skipped', error);
        }).finally(() => {
          initialGPU = 'ready';
          invalidate();
        });
        return;
      }
      trace?.stage('canopy');
      canopyPass = canopy.update(view, plantRenderer, activePapers, cards, width, height);
      trace?.stage('draw');
      paintInspection(now);
      renderer.render(scene, view);
      if (queueProbe && (window.NomadDiagnostics?.active || localStart!==undefined)) {
        queueProbe.sample(renderer.backend.device.queue);
      }
      if (budget.commit()) invalidate();
      if (presentation) {
        trace?.stage('copy');
        presentation.drawImage(canvas,0,0);
      }
      trace?.stage('callbacks');
      if (stats) {
        stats.frames++;
        stats.textures = renderer.info.memory.textures;
        stats.calls = (renderer.info.render.drawCalls ?? renderer.info.render.calls) + (canopyPass?.calls ?? 0);
      }
    } catch (error) {
      if (gpu) console.error(error);
      if (isLost()) { suspend(); return; }
      unavailable();
      return;
    }
    if (lost || isLost()) { suspend(); return; }
    if (bookLoaded?.root.visible && !bookAnnounced) {
      bookAnnounced = true;
      onCollectionBookReady?.();
      // WebKit can retain the pre-book frame when the startup overlay lifts.
      // Present once more after the DOM cover has been replaced by the mesh.
      if (!gpu && mobile) requestAnimationFrame(resumePresentation);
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
      if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('gpu-ready',graphicsSample());
      queueMapPrograms();
      onFirstFrame?.(gpu ? 'webgpu' : 'webgl2');
      // Start the remaining artwork after the first scene has been presented.
      if (collectionBook || [...cards.values()].some(entry => !entry.model)) invalidate();
    }
    if(profileStart!==undefined)window.NomadLocalJournal.presented?.(
      requested,profileStart,performance.now(),Boolean(cameraGesture() || deskGesture()),graphicsSample);
    if (localStart!==undefined && window.NomadLocalJournal?.active) {
      nextLocalSample = now+2000;
      let cardsInFrame=0;
      for (const entry of cards.values()) if (entry.inView && entry.pivot?.visible) cardsInFrame++;
      window.NomadLocalJournal.frame({...graphicsSample(),gesture:Boolean(cameraGesture() || deskGesture()),view:destination,zoomPct:Math.round(pose.zoom*100),
        cards:cardsInFrame,durationMs:Math.round(performance.now()-localStart)});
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
        cards:visibleCards,sheets,width:canvas.width,height:canvas.height,textures:renderer.info.memory.textures,
        textureMiB:budget.signal.tracked ? Math.round(budget.signal.bytes/104857.6)/10 : undefined,
        peakMiB:budget.signal.tracked ? Math.round(budget.signal.peakBytes/104857.6)/10 : undefined,
        variant,depthPass,overview:Number(mapOverview),calls:(renderer.info.render.drawCalls ?? renderer.info.render.calls) + (canopyPass?.calls ?? 0),
        triangles:renderer.info.render.triangles + (canopyPass?.triangles ?? 0),programs:(renderer.info.programs?.length ?? 0),
        programDelta:(renderer.info.programs?.length ?? 0)-programsBefore});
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

  function resumePresentation() {
    if (!document.hidden && !dead && !lost) {
      if (isLost()) suspend();
      else invalidate();
    }
  }

  function suspend() {
    if (lost || dead) return;
    lost = true;
    if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('gpu-lost',graphicsSample());
    mapPaper.stopProbe?.();
    queueProbe?.stop();
    window.NomadDiagnostics?.mark('graphics-interrupted',{
      ...queueProbe?.snapshot(),
      api:gpu?'webgpu':'webgl2',width:renderWidth,height:renderHeight,ratio:renderRatio,
      resizeAgoMs:lastBufferChange===undefined?undefined:Math.round(performance.now()-lastBufferChange),
      gesture:cameraGesture(),bookVisible:Boolean(bookLoaded?.root.visible),bookCompiling
    });
    budget.reset();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    window.NomadSceneFPS?.context(true);
    if (stats) stats.losses++;
    for (const entry of cards.values()) entry.job?.abort();
    // A second loss during recovery should not keep rebuilding GPU resources.
    const now = performance.now();
    const repeated = now - lastLoss < 30000;
    lastLoss = now;
    recoveryTimer = setTimeout(unavailable, gpu || repeated ? 0 : 1500);
  }

  // Three restores its internal state first. Reuse the latest snapshots,
  // camera and scene, including any updates received during the outage.
  function restored() {
    if (!lost || dead) return;
    clearTimeout(recoveryTimer);
    lost = false;
    try {
      resetShadowTarget(renderer,key,mobile,THREE);
      bookLoaded?.restoreContext?.();
      bookShadow?.restoreContext?.();
      renderedBook = undefined;
    } catch {
      lost = true;
      unavailable();
      return;
    }
    preparedViews.clear();
    queueMapPrograms();
    window.NomadSceneFPS?.context(false);
    if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('gpu-resume',graphicsSample());
    if (stats) stats.restores++;
    renderWidth = 0;
    shadowsDirty = true;
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }

  function unavailable() {
    if (dead) return;
    destroy();
    onUnavailable?.(lost?'context-lost':'draw',gpu);
  }

  function destroy() {
    if (dead) return;
    dead = true;
    dice?.dispose();
    timeline?.dispose();
    personal?.destroy();
    objectGrips.dispose();
    tethers.dispose();
    paperLinks.dispose();
    kinship.dispose();
    queueProbe?.stop();
    tools.dispose();
    detachProbe?.();
    terrain?.dispose();
    spaceRender?.dispose();
    camera.useSharedFrame(false);
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(recoveryTimer);
    if (gpu) canvas.removeEventListener('nomaddevicelost', suspend);
    canvas.removeEventListener('webglcontextrestored', restored);
    document.removeEventListener('visibilitychange', resumePresentation);
    window.removeEventListener('pageshow', resumePresentation);
    clearTimeout(detailTimer);
    clearTimeout(bookWarmTimer);
    clearTimeout(mapWarmTimer);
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
    clearGlint();
    disposeTabHover();
    paperTabs?.clear();
    boards.dispose();
    paper.material.map.dispose();
    if (paper.material.bumpMap !== paper.material.map) paper.material.bumpMap?.dispose();
    floor.geometry.dispose();
    if(lens){lens.mesh.removeFromParent();lens.alpha.dispose();lens.print.dispose();lens.skip.dispose();}
    deckMachine.dispose();
    bookShadow?.dispose();
    paper.material.dispose();
    overviewStock.dispose();
    mapPaper.dispose();
    foldingMap?.dispose();
    props.dispose();
    if (periodicCrystal) disposeMesh(periodicCrystal);
    specimen.dispose();
    vegetation.dispose();
    canopy.dispose();
    plantRenderer?.dispose();
    salt.dispose();
    wood?.dispose();
    worldPaper.dispose();
    versionLabel?.dispose();
    nacl?.dispose();
    bookLoaded?.dispose();
    key.shadow.dispose();
    budget.dispose();
    renderer.dispose();
    canvas.width = canvas.height = 0;
  }

  // At first contact use the drawn meshes, including rounded corners, tilt
  // and the actual camera projection. No ray casts while dragging the lens.
  let inspectionRay;
  function inspectionHits(point,nodesOnDesk){
    inspectionRay ??= new THREE.Raycaster();
    inspectionRay.setFromCamera({x:2*point.x/viewport.clientWidth-1,y:1-2*point.y/viewport.clientHeight},view);
    const hits=[];
    for(const [id,entry] of cards){
      if(!entry.pivot?.visible || !entry.model?.board.visible || entry.snapshot.pocketTransfer ||
         entry.snapshot.deckShaft || entry.snapshot.deckBase || !nodesOnDesk(id))continue;
      const [hit]=inspectionRay.intersectObject(entry.model.board,false);
      if(hit)hits.push({id,distance:hit.distance});
    }
    return hits.sort((a,b)=>a.distance-b.distance).map(hit=>hit.id);
  }

  // Repaint only the target's printed triangles through the depth buffer.
  // Its transform and UVs stay identical, including under opaque props.
  let inspection, lens, fadeStart;
  function inspectCard(target) {
    if(!inspection && !target)return;
    if(target)inspection=target;
    fadeStart=target ? undefined : performance.now();
    invalidate();
  }
  function paintInspection(now){
    const opacity=fadeStart===undefined ? 1 : Math.max(0,1-Math.max(0,now-fadeStart)/120);
    if(!opacity){inspection=fadeStart=undefined;}
    else if(fadeStart!==undefined)invalidate();
    const board=cards.get(inspection?.current)?.model?.board;
    if(!board || !board.parent?.parent?.visible){
      lens?.mesh.removeFromParent();
      return;
    }
    const w=120,h=192;
    const face=board.material[0];
    if(!lens){
      const pixels=new Uint8Array(w*h*4);
      const alpha=new THREE.DataTexture(pixels,w,h);
      alpha.minFilter=alpha.magFilter=THREE.LinearFilter;
      // Use the original paper, varnish and ink shading. Strict depth rejection
      // leaves already exposed pixels (and their real shadows) untouched.
      const print=face.clone();
      print.onBeforeCompile=face.onBeforeCompile;
      print.customProgramCacheKey=face.customProgramCacheKey;
      if(face.isNodeMaterial)print.outputNode=face.outputNode;
      Object.assign(print,{alphaMap:alpha,transparent:true,depthWrite:false,depthTest:true,depthFunc:THREE.GreaterDepth});
      const skip=new THREE.MeshBasicMaterial({visible:false});
      const mesh=new THREE.Mesh(board.geometry,[print,skip]);
      mesh.renderOrder=30000;
      mesh.name='inspection-print';
      const grain=Float32Array.from({length:w*h},(_,i)=>Math.sin(i%w*.43)*3+Math.cos(Math.floor(i/w)*.51)*3+Math.random()*7-3.5);
      lens={mesh,pixels,alpha,print,skip,grain,matrix:new THREE.Matrix4()};
    }
    const {mesh,pixels,alpha,print,grain,matrix}=lens;
    mesh.geometry=board.geometry;
    if(mesh.parent!==board)board.add(mesh);
    print.opacity=opacity;
    print.map=face.map;
    print.color.copy(face.color);
    board.updateWorldMatrix(true,false);
    view.updateMatrixWorld();
    matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse).multiply(board.matrixWorld);
    const m=matrix.elements,hw=viewport.clientWidth/2,hh=viewport.clientHeight/2;
    // A stationary lens needs neither a new CPU raster nor another GPU upload.
    if(lens.x===inspection.x && lens.y===inspection.y && lens.hw===hw && lens.hh===hh &&
        lens.previous?.equals(matrix))return;
    lens.previous ??= new THREE.Matrix4();
    lens.previous.copy(matrix);
    Object.assign(lens,{x:inspection.x,y:inspection.y,hw,hh});
    const radius=Math.min(182,hw*.62,hh*.62);
    for(let j=0,i=0;j<h;j++){
      const y=((j+.5)/h-.5)*304;
      for(let k=0;k<w;k++,i++){
        const x=((k+.5)/w-.5)*190;
        const z=m[3]*x+m[7]*y+m[11]*.5+m[15];
        const dx=hw*(1+(m[0]*x+m[4]*y+m[8]*.5+m[12])/z)-inspection.x;
        const dy=hh*(1-(m[1]*x+m[5]*y+m[9]*.5+m[13])/z)-inspection.y;
        const t=Math.min(1,Math.max(0,(radius+grain[i]-Math.sqrt(dx*dx+dy*dy))/(radius*.25)));
        const a=Math.round(255*t*t*(3-2*t));
        // Keep alpha and green identical across the GPU backends.
        pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=pixels[4*i+3]=a;
      }
    }
    alpha.needsUpdate=true;
  }

  const kinship=createKinship({THREE,scene,view,viewport,mobile,invalidate});
  const spaceRender=space && createSpaceRenderer({THREE,scene,view,viewport,camera,space,
    invalidate:()=>{shadowsDirty=true;invalidate();}});
  const detachProbe = queueProbe && window.NomadDiagnostics?.queueSample?.(queueProbe.snapshot);
  if (gpu) canvas.addEventListener('nomaddevicelost', suspend);
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', restored);
  document.addEventListener('visibilitychange', resumePresentation);
  window.addEventListener('pageshow', resumePresentation);
  function setWoodPose(rect,bounds) {
    woodRect = rect;
    wood?.set(rect);
    paperLinks.update(activePapers,woodRect);
    visibleWoodBounds = bounds;
    shadowsDirty = true;
    invalidate();
  }
  async function openTerrain(key) {
    if (dead || lost) return;
    if (!terrain) {
      terrainPending ??= import('./terrain-patch.js?v=121b').then(({createTerrainPatch}) => {
        if (!dead && !lost) terrain = createTerrainPatch({THREE,scene,view,camera,viewport,invalidate,storage});
      }).finally(() => { terrainPending = undefined; });
      await terrainPending;
    }
    if (key && !dead && !lost) terrain?.open(key);
  }
  if (new URLSearchParams(location.search).get('terrain')==='1') openTerrain().catch(error=>console.warn('Terrain',error));
  function brushYaw(card,elevation,dx,dy,elapsed) {
    if (!plantRenderer || !planting.plants.length || !(dx || dy)) return 0;
    let strongest=0;
    for (const plant of planting.plants) {
      if (!['coconut','palmyra-palm','foxtail-palm'].includes(plant.cardId)) continue;
      const hit=crownContact(plant,{x:card.x,y:card.y,angle:card.angle,elevation},view.position);
      if (!hit) continue;
      const cross=(dx*hit.y+dy*hit.x)/Math.max(1,elapsed);
      const yaw=2.8*Math.tanh(cross)*4*hit.depth*(1-hit.depth);
      if (Math.abs(yaw)>Math.abs(strongest)) strongest=yaw;
    }
    return strongest;
  }
  return {objectGrips, inspectCard, inspectionHits, deckDrive, brushYaw, update, invalidate, openTerrain, setTravelCard, cardPrint, pocketPrint:id => bookLoaded?.pocketPrint(id), setPapers, setNaclLattice, setElementSpecimen, setPeriodicPose, setPeriodicCrystal, setCollectionBook, setMapOpen, prepareMapFold, mapSurface,
    pickReadingTool:worldPaper.pickTool,pickPersonalSheet:worldPaper.pickPersonalSheet,pickPaperLink:paperLinks.pick,setPaperLinkBend(id,bend,save){
      paperLinks.setBend(id,bend,save);
      invalidate();
    },
    personalCovers:()=>personal?.covers?.()??[],pickSpacePanel:point=>spaceRender?.pick(point),
    setKinship:kinship.set,moveKinship:kinship.move,pickKinship:kinship.pick,pickKinshipElevation:kinship.elevation,
    toolSolids:props.solids, sceneGripPoint, setSceneGrip, bookClaspCovered, setWoodPose, preparePlant, setPlanting, pickPlant, pickTab, setSalt, pickSalt, destroy};
}
