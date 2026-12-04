import { create as createBook } from './collection-book-model.js?v=book-motion1';
import { createBookMaterials } from './collection-book-materials.js';

const {scale:unitsPerMillimetre, miniatureScale} = globalThis.NomadCollectionBookLayout;
const tileWidth = 160;
const tileHeight = 256;

function createPagePrints(THREE, seats, anisotropy, invalidate) {
  const canvas = document.createElement('canvas');
  canvas.width = 4 * tileWidth;
  canvas.height = 4 * tileHeight;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const geometry = new THREE.BufferGeometry();
  const positions = [], uvs = [];
  const indices = new THREE.BufferAttribute(new Uint16Array(seats.length * 6), 1).setUsage(THREE.DynamicDrawUsage);
  seats.forEach((seat, index) => {
    const x = index % 4, y = index >> 2;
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
  const painted = Array(seats.length).fill(false);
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

  function set(edition, first) {
    let changed = false;
    for (let index = 0; index < seats.length; index++) {
      const entry = edition?.[first + index];
      const key = entry?.face ? JSON.stringify([entry.id,entry.face.key,entry.away]) : '';
      if (entries[index] === key) continue;
      entries[index] = key;
      painted[index] = false;
      changed = true;
      if (!key) continue;
      const redraw = picture => {
        if (!picture || disposed || entries[index] !== key) return;
        const x = index % 4 * tileWidth;
        const y = (index >> 2) * tileHeight;
        context.save();
        context.clearRect(x,y,tileWidth,tileHeight);
        const filter = 'filter' in context;
        if (entry.away && filter) context.filter = 'grayscale(1) contrast(.82)';
        context.drawImage(picture,x,y,tileWidth,tileHeight);
        context.restore();
        if (entry.away && !filter) {
          const tile = context.getImageData(x,y,tileWidth,tileHeight);
          for (let i = 0; i < tile.data.length; i += 4) {
            const gray = .2126 * tile.data[i] + .7152 * tile.data[i+1] + .0722 * tile.data[i+2];
            tile.data[i] = tile.data[i+1] = tile.data[i+2] = 128 + (gray-128)*.82;
          }
          context.putImageData(tile,x,y);
        }
        painted[index] = true;
        refreshIndices();
        dirty = true;
        upload();
      };
      if (entry.face.canvas) redraw(entry.face.canvas);
      else entry.face.ready.then(redraw);
    }
    if (changed) refreshIndices();
  }

  function refreshIndices() {
    let offset = 0;
    painted.forEach((visible, index) => {
      if (!visible) return;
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
    pauseUploads(value) {
      paused = value;
      upload();
    },
    show(value) {
      open = value;
      prints.visible = open && geometry.drawRange.count > 0;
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

export async function createCollectionBook3D(THREE, renderer, scene, invalidate) {
  const {materials, textures, anisotropy} = await createBookMaterials(THREE, renderer);
  const model = createBook(THREE, materials);
  const root = new THREE.Group();
  root.name = 'Collection journal on the table';
  root.visible = false;
  root.add(model.root);
  scene.add(root);
  const middle = model.slots.length / 2;
  const pagePrints = [model.slots.slice(0, middle), model.slots.slice(middle)]
    .map(seats => createPagePrints(THREE, seats, anisotropy, invalidate));
  let currentEdition;
  let open = 0;
  let animating = false;
  let prepared;
  let disposed = false;
  let editionRevision;
  let editionRequest;
  let editionFrame = 0;

  function applyEdition(edition) {
    currentEdition = edition;
    pagePrints.forEach((page, side) => page.set(edition, side * middle));
  }

  function changeEdition(layout) {
    const revision = layout.navigation?.revision;
    const transition = !layout.navigation?.instant && editionRevision !== undefined && revision !== editionRevision
      && open >= .999 && layout.open >= .999 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (transition && editionRequest?.revision === revision) {
      editionRequest.layout = layout;
      return;
    }
    if (editionRequest) {
      cancelAnimationFrame(editionFrame);
      editionRequest = undefined;
      for (const page of pagePrints) page.opacity(1);
    }
    if (!transition) {
      editionRevision = revision;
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
          applyEdition(request.layout.slots);
        }
        const opacity = Math.abs(1-2*progress);
        for (const page of pagePrints) page.opacity(opacity);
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
      return;
    }
    root.visible = layout.visible !== false;
    const progress = layout.open ?? 0;
    const moving = Boolean(layout.animating) && progress > .0001 && progress < .9999;
    if (animating !== moving) {
      for (const page of pagePrints) page.pauseUploads(moving);
    }
    if (!moving) changeEdition(layout);
    if (!root.visible) return;
    root.position.set(layout.x, -layout.y, layout.elevation ?? 0);
    root.rotation.z = -(layout.yaw ?? 0) * Math.PI / 180;
    root.scale.setScalar(layout.scale ?? unitsPerMillimetre);
    if (open !== progress || animating !== moving) {
      open = progress;
      animating = moving;
      model.setOpen(open, animating);
    }
    for (const page of pagePrints) page.show(open > .10);
  }

  function prewarm(camera, lightingScene = scene) {
    prepared ??= Promise.resolve().then(() => {
      if (disposed || renderer.getContext().isContextLost()) return;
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
      return renderer.compileAsync(root, camera, lightingScene);
    });
    return prepared;
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(editionFrame);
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

  return {root, set, prewarm, dispose};
}
