import { create as createBook } from './collection-book-model.js?v=168a';
import { createBookMaterials } from './collection-book-materials.js?v=168c';

const {scale:unitsPerMillimetre, miniatureScale, columnsPerPage, rowsPerPage} = globalThis.NomadCollectionBookLayout;
const standardTile = {tileWidth:160, tileHeight:256};
const phoneTile = {tileWidth:120, tileHeight:192};
const compactDetail = {width:320, height:512, limit:12};
const phoneDetail = {...compactDetail, limit:6};
const wideDetail = {width:475, height:760, limit:8};

// Print on each moving endpaper, in the same millimetres as the sleeve seats.
// A sheet covering the journal must hide both the letters and the fine rule.
function createFolioInk(THREE, parent, side, anisotropy, phone) {
  const {paperStock, pageExtent:[left,,,top], pivots} = globalThis.NomadCollectionBookLayout;
  const start = side ? 5 : -128, span = side ? 127 : 123;
  const bottom = 70, height = 23;
  const geometry = new THREE.PlaneGeometry(span,height,32,5);
  const {position,uv} = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = start + span * uv.getX(i), y = bottom + height * uv.getY(i);
    position.setXYZ(i,x,y,paperStock.heightAt(side ? 1 : -1,x,y) + .14);
  }
  geometry.computeVertexNormals();
  const canvas = document.createElement('canvas');
  canvas.width = phone ? 768 : 1024;
  canvas.height = phone ? 144 : 192;
  const context = canvas.getContext('2d');
  context.scale(canvas.width/span,canvas.height/height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  const material = new THREE.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.96});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = side ? 'folio-count' : 'folio-heading';
  mesh.receiveShadow = true;
  parent.add(mesh);
  let previous, locale, formatter;
  const width = globalThis.NomadCollectionBookLayout.pageExtent[2] - left;
  const at = fraction => left + fraction * width - pivots[side] - start;
  function update(navigation, force = false) {
    const language = globalThis.NomadLocale?.current().primary || 'ru';
    const value = side ? navigation?.count : navigation?.title;
    if (!force && value === previous && language === locale) return;
    if (side && locale !== language) formatter = globalThis.NomadCollectionBookTabs.cardFormatter(language);
    previous = value;
    locale = language;
    context.clearRect(0,0,span,height);
    if (value != null) {
      context.fillStyle = '#342f25';
      context.textAlign = side ? 'right' : 'left';
      context.textBaseline = 'middle';
      context.font = side ? '550 13.6px Oswald, "Arial Narrow", sans-serif' : '650 16.1px Georgia, serif';
      context.letterSpacing = side ? '0px' : '-0.4px';
      const printed = side ? formatter(value) : value;
      context.fillText(printed,at(side ? .937 : .055),bottom+height-top*.803,width*.4);
      context.fillStyle = '#8b7658aa';
      context.fillRect(at(side ? .551 : .055),bottom+height-top*.712,width*.406,.48);
      mesh.userData.printed = printed;
    }
    map.needsUpdate = true;
  }
  return {mesh, update};
}

function drawPrint(context, picture, x, y, width, height, away) {
  context.save();
  context.clearRect(x,y,width,height);
  context.imageSmoothingQuality = 'high';
  const filter = 'filter' in context;
  if (away && filter) context.filter = 'grayscale(1) contrast(.82)';
  context.drawImage(picture,x,y,width,height);
  context.restore();
  if (!away || filter) return;
  const tile = context.getImageData(x,y,width,height);
  for (let i = 0; i < tile.data.length; i += 4) {
    const gray = .2126 * tile.data[i] + .7152 * tile.data[i+1] + .0722 * tile.data[i+2];
    tile.data[i] = tile.data[i+1] = tile.data[i+2] = 128 + (gray-128)*.82;
  }
  context.putImageData(tile,x,y);
}

function createPagePrints(THREE, seats, anisotropy, invalidate, {tileWidth,tileHeight}) {
  const canvas = document.createElement('canvas');
  canvas.width = columnsPerPage * tileWidth;
  canvas.height = rowsPerPage * tileHeight;
  const context = canvas.getContext('2d', {willReadFrequently:true});
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const geometry = new THREE.BufferGeometry();
  const positions = [], uvs = [];
  const indices = new THREE.BufferAttribute(new Uint16Array(seats.length * 6), 1).setUsage(THREE.DynamicDrawUsage);
  seats.forEach((seat, index) => {
    const x = index % columnsPerPage, y = Math.floor(index / columnsPerPage);
    const {width, height} = seat.userData;
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      positions.push(seat.position.x + (u - .5) * width, seat.position.y + (v - .5) * height,
        seat.position.z + .62 * miniatureScale);
      uvs.push((x * tileWidth + .5 + u * (tileWidth - 1)) / canvas.width,
        1 - (y * tileHeight + .5 + (1 - v) * (tileHeight - 1)) / canvas.height);
    }
  });
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  geometry.computeBoundingSphere();
  const material = new THREE.MeshBasicMaterial({map:texture});
  const prints = new THREE.Mesh(geometry, material);
  prints.name = 'Collection journal page prints';
  prints.visible = false;
  seats[0].parent.add(prints);
  const entries = Array(seats.length).fill('');
  const painted = Array(seats.length).fill(null);
  const detailed = new Set();
  let open = false;
  let disposed = false;
  let paused = false;
  let dirty = false;

  function upload() {
    if (paused || !dirty) return;
    dirty = false;
    texture.needsUpdate = true;
    invalidate?.();
  }

  const waiting = new Map();
  const staged = new Map();

  let firstEdition = true;
  function commitPrints() {
    if (disposed || !staged.size) return;
    // On a cold spread expose the first finished card, then groups of six.
    // Subsequent edition changes still exchange all faces atomically.
    if (waiting.size && (!firstEdition || (painted.some(Boolean) && staged.size < 6))) return;
    if (!waiting.size) firstEdition = false;
    for (const [index, print] of staged) painted[index] = print;
    staged.clear();
    refreshIndices();
    dirty = true;
    upload();
  }

  function set(edition, first) {
    let changed = false;
    for (let index = 0; index < seats.length; index++) {
      const entry = edition?.[first + index];
      const key = entry?.face ? JSON.stringify([entry.id,entry.face.key,entry.away]) : '';
      if (entries[index] === key) continue;
      entries[index] = key;
      painted[index] = null;
      waiting.delete(index);
      staged.delete(index);
      changed = true;
      if (!key) continue;
      const paint = picture => {
        if (!picture || disposed) return;
        const x = index % columnsPerPage * tileWidth;
        const y = Math.floor(index / columnsPerPage) * tileHeight;
        drawPrint(context,picture,x,y,tileWidth,tileHeight,entry.away);
        staged.set(index,{id:entry.id,seat:seats[index],picture,key,away:entry.away,detail:entry.face.detail});
      };
      if (entry.face.canvas) paint(entry.face.canvas);
      else {
        const face = entry.face;
        waiting.set(index,face);
        const finish = picture => {
          if (disposed || waiting.get(index) !== face || entries[index] !== key) return;
          waiting.delete(index);
          paint(picture);
          commitPrints();
        };
        face.ready.then(finish,() => finish(null));
      }
    }
    if (changed) {
      if (waiting.size || !staged.size) refreshIndices();
      commitPrints();
    }
  }

  function refreshIndices() {
    let offset = 0;
    painted.forEach((visible, index) => {
      if (!visible || detailed.has(visible.seat)) return;
      const start = index * 4;
      indices.array.set([start, start + 1, start + 2, start, start + 2, start + 3], offset);
      offset += 6;
    });
    indices.needsUpdate = true;
    geometry.setDrawRange(0, offset);
    prints.visible = open && offset > 0;
  }
  return {
    set,
    painted,
    restoreContext() {
      // The edition keys survive GPU loss, but a composited canvas may not.
      // Repaint committed and pending faces without restarting their promises.
      canvas.width = columnsPerPage * tileWidth;
      painted.forEach((print,index) => {
        const face = staged.get(index) ?? print;
        if (face) drawPrint(context,face.picture,index % columnsPerPage * tileWidth,
          Math.floor(index / columnsPerPage) * tileHeight,tileWidth,tileHeight,face.away);
      });
      texture.needsUpdate = true;
    },
    showDetails(seats) {
      const next = painted.flatMap(print => print && seats.has(print.seat) ? [print.seat] : []);
      if (next.length === detailed.size && next.every(seat => detailed.has(seat))) return;
      detailed.clear();
      for (const seat of next) detailed.add(seat);
      refreshIndices();
    },
    pauseUploads(value) {
      paused = value;
      upload();
    },
    show(value) {
      open = value;
      prints.visible = open && geometry.drawRange.count > 0;
    },
    releaseGPU() {
      // Keep the painted canvas and any pending faces. Rebuild the material's
      // bindings and upload that same atlas on the first draw after reopening.
      prints.visible = false;
      open = false;
      material.dispose();
      texture.dispose();
      texture.needsUpdate = true;
    },
    opacity(value) {
      const transparent = value < 1;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.opacity = value;
    },
    retire() { disposed = true; },
  };
}

function createDetailTile(THREE, geometry, anisotropy, profile) {
  const {width,height} = profile;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (profile === wideDetail) {
    // At close range the native print is only modestly minified. Keep its ink off the half-size mip level.
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
  } else texture.anisotropy = anisotropy;
  const material = new THREE.MeshBasicMaterial({map:texture});
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Collection journal close-up print';
  let key;
  let pending;
  const tile = {
    mesh,
    canvas,
    get cachedKey() { return key; },
    place(print) {
      const {seat} = print;
      // Leave the atlas under this seat until its final detail texture is ready.
      mesh.visible = key === print.key;
      tile.print = print;
      mesh.scale.set(seat.userData.width,seat.userData.height,1);
      mesh.position.copy(seat.position);
      mesh.position.z += .62 * miniatureScale;
      seat.parent.add(mesh);
    },
    refine(allowed, onReady) {
      const print = tile.print;
      if (!print || key === print.key || pending || !allowed()) return;
      const job = pending = {};
      const current = () => pending === job && tile.print === print && allowed();
      function finish(picture) {
        if (pending !== job) return;
        const accepted = current();
        pending = undefined;
        if (!accepted) return;
        drawPrint(context,picture || print.picture,0,0,width,height,print.away);
        key = print.key;
        texture.needsUpdate = true;
        mesh.visible = true;
        onReady();
      }
      if (print.detail) print.detail(current).then(finish,() => finish(null));
      else finish(print.picture);
    },
    detach() {
      pending = undefined;
      tile.print = null;
      mesh.removeFromParent();
    },
    dispose() {
      tile.detach();
      mesh.dispose?.();
      material.dispose();
      texture.dispose();
      canvas.width = canvas.height = 0;
    },
  };
  return tile;
}

function screenArea(seat, camera, width, height, ratio, point, wasDetailed, {tileWidth,tileHeight}) {
  const size = seat.userData;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const x of [-.5,.5]) for (const y of [-.5,.5]) {
    point.set(x*size.width,y*size.height,.62*miniatureScale).applyMatrix4(seat.matrixWorld).project(camera);
    const sx = (point.x+1)*width/2, sy = (1-point.y)*height/2;
    left = Math.min(left,sx);
    right = Math.max(right,sx);
    top = Math.min(top,sy);
    bottom = Math.max(bottom,sy);
  }
  if (Math.max((right-left)*ratio/tileWidth,(bottom-top)*ratio/tileHeight) < (wasDetailed ? .82 : .96)) return 0;
  return Math.max(0,Math.min(right,width)-Math.max(left,0)) * Math.max(0,Math.min(bottom,height)-Math.max(top,0));
}

export async function createCollectionBook3D(THREE, renderer, scene, invalidate, phone=false,
  compile = (root, camera, lighting) => renderer.compileAsync(root, camera, lighting)) {
  const {materials, textures, anisotropy, brassEnvironment} = await createBookMaterials(THREE, renderer, phone);
  const tile = phone ? phoneTile : standardTile;
  const model = createBook(THREE, materials, brassEnvironment);
  let binding;
  const root = new THREE.Group();
  root.name = 'Collection journal on the table';
  root.visible = false;
  root.add(model.root);
  scene.add(root);
  const middle = model.slots.length / 2;
  const ink = [0,1].map(side => createFolioInk(THREE,model.slots[side * middle].parent,side,anisotropy,phone));
  let currentNavigation;
  function printFolio(navigation,force) {
    currentNavigation = navigation;
    for (const part of ink) part.update(navigation,force);
  }
  document.fonts?.ready.then(() => {
    if (!disposed && currentNavigation) {
      printFolio(currentNavigation,true);
      invalidate?.();
    }
  });
  const pagePrints = [model.slots.slice(0, middle), model.slots.slice(middle)]
    .map(seats => createPagePrints(THREE, seats, anisotropy, invalidate, tile));
  let currentEdition;
  let open = 0;
  let animating = false;
  let reducedGeometry;
  let prepared;
  let firstShaderPass;
  let shadersReady = false;
  let presented = false;
  let openingRequested = false;
  let disposed = false;
  let editionRevision;
  let editionRequest;
  let editionFrame = 0;
  const detailTiles = [];
  const detailGeometry = new THREE.PlaneGeometry(1,1);
  const point = new THREE.Vector3();
  let requested = [];
  let detailFrame = 0;
  let lastView;
  let detailProfile;
  let canPromoteDetail = false;
  let printsResident = false;
  const allowPromotion = () => canPromoteDetail && !disposed && !editionRequest;

  function publishDetails() {
    const visible = new Set(detailTiles.filter(tile => tile.print && tile.mesh.visible).map(tile => tile.print.seat));
    for (const page of pagePrints) page.showDetails(visible);
  }

  function detailReady() {
    publishDetails();
    invalidate?.();
  }

  function clearDetails() {
    if (!requested.length && !detailTiles.some(tile => tile.print)) return;
    cancelAnimationFrame(detailFrame);
    detailFrame = 0;
    requested = [];
    for (const tile of detailTiles) tile.detach();
    publishDetails();
  }

  function releaseDetailTiles() {
    clearDetails();
    for (const tile of detailTiles) tile.dispose();
    detailTiles.length = 0;
  }

  function refine(camera, width, height, ratio, pose, idle) {
    // The table supplies its live camera here before drawing the next frame.
    // Start linking on demand. The existing flat binding remains available
    // until Three can draw the mesh without waiting on its first program.
    if (root.visible && !presented && openingRequested && !shadersReady) {
      root.visible = false;
      firstShaderPass ??= Promise.resolve().then(() => {
        if (!disposed) return compile(root,camera,scene);
      }).catch(() => {
        // A normal draw can still compile with the current context.
      }).then(() => {
        shadersReady = true;
        if (!disposed) invalidate?.();
      });
    }
    if (root.visible) presented = true;
    if (root.visible && open >= .999 && !animating) {
      globalThis.NomadCollectionBookTabs?.project(camera,renderer.domElement,pose,root,width,height);
    }
    canPromoteDetail = root.visible && open >= .999 && !animating && pose.zoom >= 1.55 && idle;
    if (!root.visible || open < .999 || animating || pose.zoom < 1.55) {
      if (phone && (!root.visible || pose.zoom < 1.4)) releaseDetailTiles();
      else clearDetails();
      lastView = undefined;
      return;
    }
    if (!idle || editionRequest) {
      cancelAnimationFrame(detailFrame);
      detailFrame = 0;
      lastView = undefined;
      return;
    }
    const profile = phone || width <= 660 ? phoneDetail : devicePixelRatio >= 1.75 ? wideDetail : compactDetail;
    if (profile !== detailProfile) {
      releaseDetailTiles();
      detailProfile = profile;
      lastView = undefined;
    }
    const prints = pagePrints.flatMap(page => page.painted.filter(Boolean));
    const visible = detailTiles.filter(tile => tile.print).map(tile => tile.print);
    if (lastView?.pose === pose && lastView.ratio === ratio && lastView.width === width && lastView.height === height
      && lastView.prints.length === prints.length && lastView.prints.every((print,index) => print === prints[index])) return;
    lastView = {pose,ratio,width,height,prints};
    root.updateMatrixWorld(true);
    requested = prints.map(print => ({print, area:screenArea(print.seat,camera,width,height,ratio,point,visible.includes(print),tile)}))
      .filter(item => item.area > 0).sort((a,b) => b.area-a.area).slice(0,profile.limit).map(item => item.print);
    for (const tile of detailTiles) if (tile.print && !requested.includes(tile.print)) {
      tile.detach();
    }
    for (const tile of detailTiles) tile.refine(allowPromotion,detailReady);
    publishDetails();
    function fill() {
      detailFrame = 0;
      const next = requested.find(print => !detailTiles.some(tile => tile.print === print));
      if (!next) return;
      const tile = detailTiles.find(item => !item.print && item.cachedKey === next.key)
        || detailTiles.find(item => !item.print) || createDetailTile(THREE,detailGeometry,anisotropy,profile);
      if (!detailTiles.includes(tile)) detailTiles.push(tile);
      tile.place(next);
      tile.refine(allowPromotion,detailReady);
      publishDetails();
      invalidate?.();
      detailFrame = requestAnimationFrame(fill);
    }
    if (!detailFrame) detailFrame = requestAnimationFrame(fill);
  }

  function applyEdition(edition) {
    if (currentEdition && currentEdition !== edition) {
      // Filter/page turns fade both resolutions together; other changes only retire changed seats.
      const kept = new Set();
      for (const tile of detailTiles) if (tile.print) {
        const index = tile.print.seat.userData.slot;
        const before = currentEdition[index], after = edition[index];
        if (before && after && before.id === after.id && before.away === after.away && before.face === after.face) {
          kept.add(tile.print);
        } else {
          tile.detach();
        }
      }
      requested = requested.filter(print => kept.has(print));
    }
    currentEdition = edition;
    pagePrints.forEach((page, side) => page.set(edition, side * middle));
    publishDetails();
  }

  function changeEdition(layout, keepCurrent) {
    const revision = layout.navigation?.revision;
    const transition = !keepCurrent && !layout.navigation?.instant && editionRevision !== undefined && revision !== editionRevision
      && open >= .999 && layout.open >= .999 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (transition && editionRequest?.revision === revision) {
      editionRequest.layout = layout;
      return;
    }
    if (editionRequest) {
      cancelAnimationFrame(editionFrame);
      editionRequest = undefined;
      for (const page of pagePrints) page.opacity(1);
      for (const part of ink) part.mesh.material.opacity = 1;
      for (const tile of detailTiles) {
        tile.mesh.material.transparent = false;
        tile.mesh.material.opacity = 1;
        tile.mesh.material.needsUpdate = true;
      }
    }
    if (keepCurrent) return;
    if (!transition) {
      editionRevision = revision;
      printFolio(layout.navigation);
      if (currentEdition !== layout.slots) applyEdition(layout.slots);
      return;
    }
    const request = { revision, layout };
    editionRequest = request;
    Promise.allSettled(layout.slots.map(entry => entry?.face?.ready)).then(() => {
      if (disposed || editionRequest !== request) return;
      const start = performance.now();
      let swapped = false;
      function fade(now) {
        if (disposed || editionRequest !== request) return;
        const progress = Math.min(1,(now-start)/240);
        if (progress >= .5 && !swapped) {
          swapped = true;
          printFolio(request.layout.navigation);
          applyEdition(request.layout.slots);
        }
        const opacity = Math.abs(1-2*progress);
        for (const page of pagePrints) page.opacity(opacity);
        for (const part of ink) part.mesh.material.opacity = opacity;
        for (const {mesh} of detailTiles) {
          const material = mesh.material;
          if (material.transparent !== (opacity < 1)) {
            material.transparent = opacity < 1;
            material.needsUpdate = true;
          }
          material.opacity = opacity;
        }
        invalidate?.();
        if (progress < 1) editionFrame = requestAnimationFrame(fade);
        else {
          editionRequest = undefined;
          editionRevision = revision;
          window.dispatchEvent(new CustomEvent('nomad-book-edition-ready',{detail:{revision}}));
        }
      }
      editionFrame = requestAnimationFrame(fade);
    });
  }

  function set(layout) {
    if (!layout) {
      root.visible = false;
      clearDetails();
      return;
    }
    openingRequested = Boolean(layout.target);
    root.visible = layout.visible !== false;
    const progress = layout.open ?? 0;
    const moving = Boolean(layout.animating) && progress > .0001 && progress < .9999;
    const reduceGeometry = moving || Boolean(layout.lowDetail);
    if (animating !== moving) {
      for (const page of pagePrints) page.pauseUploads(moving && progress < open);
    }
    // The controller drops its print cache as soon as closing starts.
    // The visible sheets keep their last edition until the cover hides them.
    const showPages = progress > .10;
    const keepCurrent = !openingRequested && showPages;
    if (keepCurrent || !moving || (openingRequested && (editionRevision === undefined || editionRevision === layout.navigation?.revision))) {
      changeEdition(layout, keepCurrent);
    }
    if (!root.visible) return;
    if(layout.binding && layout.binding!==binding){
      binding=layout.binding;
      model.setBinding(binding);
    }
    root.position.set(layout.x, -layout.y, layout.elevation ?? 0);
    root.rotation.z = -(layout.yaw ?? 0) * Math.PI / 180;
    root.scale.setScalar(layout.scale ?? unitsPerMillimetre);
    if (open !== progress || animating !== moving || reducedGeometry !== reduceGeometry) {
      open = progress;
      animating = moving;
      reducedGeometry = reduceGeometry;
      model.setOpen(open, reducedGeometry, layout.strapPull);
    }
    if (showPages) printsResident = true;
    for (const page of pagePrints) page.show(showPages);
    for (const part of ink) part.mesh.visible = showPages;
  }

  function releaseFoldedPrints() {
    if (!printsResident || disposed || (firstShaderPass && !shadersReady)) return;
    printsResident = false;
    releaseDetailTiles();
    lastView = undefined;
    for (const page of pagePrints) page.releaseGPU();
    for (const part of ink) part.mesh.material.map.dispose();
  }

  function prewarm(camera, lightingScene = scene) {
    prepared ??= Promise.resolve().then(() => {
      if (disposed || renderer.getContext()?.isContextLost?.()) return;
      printsResident = true;
      const maps = new Set(textures);
      root.traverse(object => {
        for (const material of [object.material].flat()) {
          if (!material) continue;
          for (const key of ['map','normalMap','envMap']) if (material[key]) maps.add(material[key]);
        }
      });
      for (const map of maps) renderer.initTexture(map);
      // Three visits the folded-away detail and uses the main scene's lights.
      // Neither the hinge angle nor the visibility of a mesh changes here.
      return firstShaderPass ?? compile(root, camera, lightingScene);
    });
    return prepared;
  }

  function restoreContext() {
    if (disposed) return;
    releaseDetailTiles();
    lastView = prepared = firstShaderPass = undefined;
    for (const page of pagePrints) page.restoreContext();
    for (const part of ink) part.mesh.material.map.needsUpdate = true;
    invalidate?.();
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(editionFrame);
    cancelAnimationFrame(detailFrame);
    for (const tile of detailTiles) tile.dispose();
    detailGeometry.dispose();
    for (const page of pagePrints) page.retire();
    root.removeFromParent();
    const geometries = new Set();
    const materialSet = new Set(Object.values(materials));
    const maps = new Set(textures);
    root.traverse(node => {
      if (node.geometry) geometries.add(node.geometry);
      for (const material of [node.material].flat()) if (material) materialSet.add(material);
    });
    for (const material of materialSet) {
      for (const key of ['map', 'normalMap', 'envMap']) if (material[key]) maps.add(material[key]);
      material.dispose();
    }
    for (const geometry of geometries) geometry.dispose();
    for (const map of maps) map.dispose();
  }

  function pocketPrint(id) {
    return detailTiles.find(tile => tile.mesh.visible && tile.print?.id === id && !tile.print.away)?.canvas;
  }

  function setStrapGrip(state) {
    if (model.setStrapGrip(state)) invalidate?.();
  }

  function strapGripPoint(claspCenter) {
    const local = root.visible && !animating ? model.strapGripPoint(claspCenter) : undefined;
    return local ? model.root.localToWorld(local) : undefined;
  }

  return {root, set, refine, prewarm, releaseFoldedPrints, restoreContext, dispose, pocketPrint, setStrapGrip, strapGripPoint};
}
