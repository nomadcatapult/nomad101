import * as THREE from '../card-3d/vendor/three.module.min.js';
import { createBoardMaterials } from '../card-3d/board-materials.js?v=collection-light1';
import { makeStudioPaper, makeStudioOverviewPaper } from '../card-3d/studio-paper.js?v=floor-overview1';
import { createVegetation3D } from './vegetation-3d.js';
import { createWorldPaper, paperContactHeight } from './paper-world-3d.js';
import { createNaclWorld } from './nacl-world.js';
import { createSaltScene } from './salt-scene.js';
import { makeWoodBoard } from './wood-board.js';
import { createMapPaper } from './board-map-3d.js?v=collection-light1';
import { createStationProps } from './station-props.js';
import { createElementSpecimen } from './element-specimen-3d.js';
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

function setupLighting(renderer, scene, mobile) {
  scene.add(new THREE.HemisphereLight(0xfffaf1, 0xc9c6c3, 1.29));
  const key = new THREE.DirectionalLight(0xfff3e3, 2.02);
  key.position.copy(keyOffset);
  key.castShadow = true;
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
  if (zoom >= 1.55) return 1.5;
  if (zoom >= .66) return 1;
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
  viewport, camera, tabs, woodRect, map, mapRect, periodicRect, onFirstFrame, onCardReady, onCardError,
  onCollectionBookReady, onCollectionBookFrame, onCollectionBookError, onUnavailable,
}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'table-webgl';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none'});
  const attributes = {antialias: true, alpha: false, powerPreference: 'high-performance'};
  const context = canvas.getContext('webgl2', attributes);
  if (!context) throw new Error('WebGL2 unavailable');

  const renderer = new THREE.WebGLRenderer({canvas, context, ...attributes});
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
    renderer.dispose();
    throw error;
  }

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorSize, floorSize), paper.material);
  const floorUV = floor.geometry.getAttribute('uv');
  const originUV = floorUV.array.slice();
  floor.receiveShadow = true;
  scene.add(floor);
  const overviewStock = makeStudioOverviewPaper(THREE, paper.material.map, floorStock);
  const mapPaper = createMapPaper(renderer, mapRect, map, invalidate);
  scene.add(mapPaper.group);
  const props = createStationProps(THREE, {mapRect, periodicRect});
  scene.add(props.group);
  const specimen = createElementSpecimen(THREE);
  scene.add(specimen.group);
  const vegetation = createVegetation3D(THREE);
  const salt = createSaltScene();
  const wood = woodRect && makeWoodBoard(THREE, woodRect);
  scene.add(vegetation.group, worldPaper.group, salt.group);
  if (wood) scene.add(wood.mesh);
  let plants = [];
  let activePaper;
  let activeSalt;
  let activeNacl;
  let activeSpecimen;
  let nacl;
  let collectionBook;
  let renderedBook;
  let bookLoaded;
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
  let tabOwner;
  let tabStarted = 0;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const target = new THREE.Vector3();
  const receiver = new THREE.Vector3();
  const tabRay = new THREE.Raycaster();
  const tabRayPoint = new THREE.Vector2();
  let frame = 0;
  let dead = false;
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

  function invalidate() {
    if (!frame && !dead) frame = requestAnimationFrame(render);
  }

  function frameRatio(width, height, pose, now) {
    const compact = width <= 660;
    if (compact && collectionBook?.animating) return Math.min(devicePixelRatio, 1.08);
    const zoomShowsPrint = pose.zoom >= .6 && pose.zoom <= 1.55;
    const usable = compact && devicePixelRatio > 1.3 && zoomShowsPrint;
    const moving = pose !== previousPose || camera.flying || collectionBook?.animating
      || activePaper?.progress > .001 && activePaper.progress < .999
      || [...cards.values()].some(entry => entry.snapshot.dynamic);
    previousPose = pose;
    if (moving) detailAfter = now + 220;
    const pending = usable && now < detailAfter;
    if (pending && !detailTimer) {
      detailTimer = setTimeout(() => { detailTimer = undefined; invalidate(); }, Math.ceil(detailAfter - now + 5));
    }
    const sharpen = usable && !pending && [...cards.values()].some(entry => cardOnScreen(entry, width, height));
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

  function setPaper(snapshot) {
    if (snapshot === activePaper) return;
    activePaper = snapshot;
    if (snapshot) worldPaper.layout(snapshot);
    else worldPaper.hide();
    shadowsDirty = true;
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
    const nearby = !camera.flying && viewport.dataset.view !== 'map'
      && !(points.every(point => point.x < -340) || points.every(point => point.x > width + 340)
        || points.every(point => point.y < -340) || points.every(point => point.y > height + 340));
    if ((collectionBook.animating || presented && (visible || nearby)) && !bookLoaded && !bookPending) {
      bookPending = true;
      import('./collection-book-3d.js?v=collection-light1').then(({createCollectionBook3D}) => {
        if (!dead) return createCollectionBook3D(THREE, renderer, scene, invalidate);
      }).then(model => {
        if (dead) { model?.dispose(); return; }
        bookLoaded = model;
        bookLoaded?.set({...collectionBook, visible:false});
        invalidate();
      }).catch(() => { if (!dead) onCollectionBookError?.(); });
    }
    if (!bookLoaded) return;
    const show = visible && collectionBook.mesh;
    if (bookLoaded.root.visible !== show || show && renderedBook !== collectionBook) {
      bookLoaded.set({...collectionBook, visible:show});
      renderedBook = show ? collectionBook : undefined;
      shadowsDirty = true;
    }
    if ((show || nearby) && !collectionBook.animating && !bookWarming && !bookPrepared) {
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
  }

  function showTabs(visible) {
    if (paperTabs.visible !== visible) shadowsDirty = true;
    paperTabs.visible = visible;
    tabs.classList.toggle('has-webgl-tabs', visible);
    if (!visible) {
      tabOwner = undefined;
      tabs.classList.remove('is-sliding');
      tabs.style.removeProperty('--tab-slide');
    }
  }

  function layoutTabs(now) {
    if (!paperTabs) return;
    const entry = [...cards.values()].find(card => card.snapshot.selected);
    const state = entry?.snapshot;
    if (tabs.hidden || !entry?.pivot?.visible || !state.tabActions?.length ||
      ['map', 'paper'].includes(viewport.dataset.view)) {
      showTabs(false);
      return;
    }

    const slots = state.tabActions;
    const shape = `${state.category}/${slots.map(({action, width, height, side}) => `${action}:${width}×${height}:${side}`).join('|')}`;
    if (shape !== tabStock) {
      tabStock = '';
      paperTabs.clear();
      try {
        const newTabs = slots.map(({action, width, height, side}) => boards.makeTab(action,
          {width, height, leftSide:side === 'left', align:'center', kind:state.category}));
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
    if (tabOwner !== state.id) {
      tabOwner = state.id;
      tabStarted = now;
    }
    const fraction = reduceMotion.matches ? 1 : Math.min(1, (now - tabStarted) / 270);
    const slide = (slots[0].width - 6) * (1 - fraction) ** 3;
    tabs.style.setProperty('--tab-slide', `${slide.toFixed(3)}px`);
    tabs.classList.toggle('is-sliding', fraction < .79);
    slots.forEach(({x, y, width, height, side}, index) => {
      const tab = paperTabs.children[index];
      const localX = x + width * .5 + (side === 'left' ? slide : -slide);
      const localY = -y - height * .5;
      if (tab.position.x !== localX || tab.position.y !== localY) shadowsDirty = true;
      tab.position.set(localX, localY, tabTop - tabDepth * .5);
      tab.scale.z = tabDepth;
    });
    showTabs(true);
    if (fraction < 1) invalidate();
  }

  function pickTab(point) {
    if (!renderWidth || !renderHeight || !paperTabs?.visible || tabs.hidden || tabs.classList.contains('is-sliding')) return undefined;
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
    const hit = tabRay.intersectObjects(paperTabs.children, false).find(candidate => candidate.face?.materialIndex === 0);
    if (!hit) return undefined;
    const blockers = [];
    for (const {pivot, model} of cards.values()) if (pivot?.visible) blockers.push(model.board);
    const front = tabRay.intersectObjects(blockers, false)[0];
    if (front && front.distance < hit.distance) return undefined;
    return hit.object.userData.action;
  }

  function setSalt(snapshot) {
    if (activeSalt?.x !== snapshot.x || activeSalt?.y !== snapshot.y || activeSalt?.amount !== snapshot.amount
      || activeSalt?.dom !== snapshot.dom) shadowsDirty = true;
    activeSalt = snapshot;
    salt.place(snapshot);
    if (snapshot.dom) salt.group.visible = false;
    invalidate();
  }

  function pickSalt(point) {
    if (!renderWidth || !renderHeight || !salt.group.visible || activePaper?.progress > .002) return undefined;
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
    return salt.hit(tabRay);
  }

  function visibleDetail(snapshot, zoom) {
    const width = renderWidth || viewport.clientWidth;
    const height = renderHeight || viewport.clientHeight;
    return cardOnScreen({snapshot}, width, height) ? textureDetail(zoom) : .5;
  }

  function loadCard(entry, zoom) {
    if (entry.loading) return;
    entry.loading = true;
    const data = entry.snapshot;
    entry.scale = visibleDetail(data, zoom);
    entry.level = data.level ?? 0;
    entry.illustration = data.illustration;
    boards.card({
      id: data.id, title: data.title, latin: data.latin, category: data.category, categoryLabel: data.categoryLabel, nameLines: data.nameLines,
      illustration: data.illustration, level: entry.level, printScale: entry.scale, strongPrint: true, requireArtwork: true,
      width: boardWidth, height: boardHeight,
    }).then(model => {
      if (dead || cards.get(data.id) !== entry) {
        model.dispose();
        return;
      }
      entry.model = model;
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
    }).catch(error => {
      if (dead || cards.get(data.id) !== entry) return;
      entry.failed = true;
      onCardError?.(data.id, error);
      invalidate();
    });
  }

  function cardOnScreen({snapshot}, width, height) {
    if (snapshot.dom) return false;
    const points = cardCorners.map(corner => {
      const scale = snapshot.scale ?? 1;
      const point = cardSurfacePoint(snapshot, {x:corner.x * scale, y:corner.y * scale});
      return camera.toScreen(point, point.z);
    });
    return points.some(point => point.x > 0) && points.some(point => point.x < width)
      && points.some(point => point.y > 0) && points.some(point => point.y < height);
  }

  function removeCard(entry) {
    if (!entry.pivot) return;
    entry.pivot.removeFromParent();
    entry.model.dispose();
    shadowsDirty = true;
  }

  function update(snapshots, plantLayout = []) {
    plants = plantLayout;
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

  function updateCard(entry, zoom, optics, now) {
    const {snapshot: data, model, pivot, surface} = entry;
    if (!model) return;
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
    if (pivot.position.x !== data.x || pivot.position.y !== -data.y || pivot.position.z !== elevation ||
      pivot.rotation.z !== -yaw || surface.rotation.x !== -tiltX || surface.rotation.y !== tiltY
      || model.board.scale.z !== depth || pivot.scale.x !== scale) shadowsDirty = true;
    pivot.position.set(data.x, -data.y, elevation);
    pivot.rotation.z = -yaw;
    pivot.scale.set(scale, scale, 1);
    surface.rotation.set(-tiltX, tiltY, 0, 'XYZ');
    model.board.position.z = -depth / 2;
    model.board.scale.z = depth;
    model.print.color.copy(entry.printColor).multiplyScalar(data.dim ? .71 : 1);
    model.foil.position.z = .04;
    updateFoil(entry, data.held && !data.dim, optics, elevation, now);

    const level = data.level ?? 0;
    const detail = visibleDetail(data, zoom);
    if (detail <= entry.scale && level === entry.level && data.illustration === entry.illustration) return;
    entry.scale = Math.max(entry.scale, detail);
    entry.level = level;
    entry.illustration = data.illustration;
    model.update({level, printScale: entry.scale, illustration: entry.illustration}).then(invalidate).catch(error => onCardError?.(data.id, error));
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
    function includeRect({ x, y, width: wide, height: tall }, elevation) {
      const region = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: 0, y: height }, { x: width, y: height }]
        .map(point => camera.toWorld(point, elevation));
      const left = Math.max(x, Math.min(...region.map(point => point.x)));
      const right = Math.min(x + wide, Math.max(...region.map(point => point.x)));
      const top = Math.max(y, Math.min(...region.map(point => point.y)));
      const bottom = Math.min(y + tall, Math.max(...region.map(point => point.y)));
      if (left < right && top < bottom) {
        minX = Math.min(minX, left); maxX = Math.max(maxX, right);
        minY = Math.min(minY, -bottom); maxY = Math.max(maxY, -top);
      }
    }
    if (activeNacl) includeRect(activeNacl, activeNacl.elevation);
    if (activeSpecimen) includeRect({x:activeSpecimen.x - 92,y:activeSpecimen.y - 70,width:184,height:140}, 60);
    for (const object of props.group.children) {
      if (object.visible) includeRect(object.userData.worldBounds, object.userData.worldBounds.elevation);
    }
    if (bookLoaded?.root.visible) includeRect(collectionBook.bounds, collectionBook.bounds.elevation);
    if (woodRect) includeRect(woodRect, woodRect.elevation);
    if (activePaper?.progress > .005) {
      const elevation = activePaper.elevation ?? paperContactHeight;
      includeRect(activePaper.sheetBounds, elevation);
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
    const footprint = [{x:0,y:0}, {x:width,y:0}, {x:0,y:height}, {x:width,y:height}]
      .map(point => camera.toWorld(point, mapRect.elevation));
    const left = Math.min(...footprint.map(point => point.x));
    const right = Math.max(...footprint.map(point => point.x));
    const top = Math.min(...footprint.map(point => point.y));
    const bottom = Math.max(...footprint.map(point => point.y));
    const east = mapRect.x + mapRect.width;
    const south = mapRect.y + mapRect.height;
    return {
      left, right, top, bottom,
      visible: right > mapRect.x && left < east && bottom > mapRect.y && top < south,
      coversView: left > mapRect.x + 8 && right < east - 8 && top > mapRect.y + 8 && bottom < south - 8,
    };
  }

  function render(now) {
    frame = 0;
    if (dead || !hasLayout) return;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    const pose = camera.pose;
    const optics = camera.optics;
    if (!optics || !pose.zoom) return;
    if (context.isContextLost()) { unavailable(); return; }
    updateCollectionBook(width, height);
    let waiting = false;
    for (const entry of cards.values()) {
      if ((!presented || collectionBook?.animating && !entry.loading) && !cardOnScreen(entry, width, height)) continue;
      if (!presented && entry.failed) { unavailable(); return; }
      loadCard(entry, pose.zoom);
      if (!entry.model) waiting = true;
    }
    if (!presented && waiting) return;
    const compact = width <= 660;
    const ratio = frameRatio(width, height, pose, now);
    if (width !== renderWidth || height !== renderHeight || ratio !== renderRatio) {
      renderWidth = width;
      renderHeight = height;
      renderRatio = ratio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    }
    updateCamera(width, height, pose, optics);
    paper.setScale(pose.zoom);
    for (const entry of cards.values()) updateCard(entry, pose.zoom, optics, now);
    let visiblePlants = plants;
    if (activePaper?.progress > .002) {
      const { x, y, width: wide, height: tall } = activePaper.sheetBounds;
      const left = x - 28, top = y - 28;
      const right = x + wide * (activePaper.compact ? 1 : activePaper.progress) + 28;
      const bottom = y + tall * (activePaper.compact ? activePaper.progress : 1) + 28;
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
    layoutTabs(now);
    const bounds = mapFraming(width, height);
    const {visible, coversView} = bounds;
    if (props.update({x:bounds.left, y:bounds.top, width:bounds.right - bounds.left, height:bounds.bottom - bounds.top})) {
      shadowsDirty = true;
    }
    const mapFlight = viewport.dataset.view === 'map' && camera.flying;
    const mapOverview = compact && (visible && pose.zoom < .31 || mapFlight)
      && ![...cards.values()].some(({snapshot}) => snapshot.held);
    const bookAnimating = collectionBook?.animating || viewport.dataset.view === 'book' && camera.flying;
    const shadows = !mapOverview && (bookAnimating ? Boolean(key.shadow.map) : updateShadows(width, height, pose.zoom));
    floor.visible = !coversView || !mapPaper.ready;
    floor.material = mapOverview || compact && bookAnimating ? overviewStock : paper.material;
    if (map.wantsTiles) map.tiles.update(visible ? bounds : undefined);
    if (mapPaper.update({visible, groundVisible:floor.visible, detailed:map.detailed, overviewRevision:map.overviewRevision,
      closeRevision:map.closeRevision, blend:map.blend, shadows, noteScale:map.noteScale})) invalidate();
    try {
      renderer.render(scene, view);
    } catch {
      unavailable();
      return;
    }
    if (context.isContextLost()) { unavailable(); return; }
    if (bookLoaded?.root.visible && !bookAnnounced) {
      bookAnnounced = true;
      onCollectionBookReady?.();
    }
    if (bookAnnounced && collectionBook?.animating && (bookLoaded.root.visible || !collectionBook.target)) {
      onCollectionBookFrame?.(now);
    }

    for (const [id, entry] of cards) {
      if (!entry.pivot?.visible || entry.announced) continue;
      entry.announced = true;
      onCardReady?.(id);
    }
    if (!presented) {
      viewport.prepend(canvas);
      viewport.classList.add('has-table-webgl', 'has-webgl-plants');
      presented = true;
      onFirstFrame?.();
      // Start the remaining artwork after the first scene has been presented.
      if (collectionBook || [...cards.values()].some(entry => !entry.loading)) invalidate();
    }
  }

  const resize = new ResizeObserver(invalidate);
  resize.observe(viewport);
  window.addEventListener('resize', invalidate);
  reduceMotion.addEventListener('change', invalidate);

  function contextLost(event) {
    event.preventDefault();
    unavailable();
  }

  function unavailable() {
    destroy();
    onUnavailable?.();
  }

  function destroy() {
    if (dead) return;
    dead = true;
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(detailTimer);
    clearTimeout(bookWarmTimer);
    resize.disconnect();
    window.removeEventListener('resize', invalidate);
    reduceMotion.removeEventListener('change', invalidate);
    canvas.removeEventListener('webglcontextlost', contextLost);
    viewport.classList.remove('has-table-webgl');
    viewport.classList.remove('has-webgl-plants');
    tabs?.classList.remove('has-webgl-tabs');
    canvas.remove();
    for (const entry of cards.values()) removeCard(entry);
    cards.clear();
    paperTabs?.clear();
    boards.dispose();
    paper.material.map.dispose();
    paper.material.bumpMap.dispose();
    floor.geometry.dispose();
    paper.material.dispose();
    overviewStock.dispose();
    mapPaper.dispose();
    props.dispose();
    specimen.dispose();
    vegetation.dispose();
    salt.dispose();
    wood?.dispose();
    worldPaper.dispose();
    nacl?.dispose();
    bookLoaded?.dispose();
    key.shadow.dispose();
    renderer.dispose();
  }

  canvas.addEventListener('webglcontextlost', contextLost);
  return {update, invalidate, setPaper, setNaclLattice, setElementSpecimen, setCollectionBook, pickTab, setSalt, pickSalt, destroy};
}
