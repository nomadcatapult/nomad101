import { create as createBook } from './collection-book-model.js?v=book-motion1';
import { createBookMaterials } from './collection-book-materials.js';

const {scale:unitsPerMillimetre, miniatureScale} = globalThis.NomadCollectionBookLayout;
const printWidth = 280;
const printHeight = 448;
const tileWidth = 160;
const tileHeight = 256;

function cardArt(ctx, picture) {
  const x = 9, y = 9, width = 262, height = 337;
  if (picture) {
    const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight);
    const sw = width / scale, sh = height / scale;
    ctx.drawImage(picture, (picture.naturalWidth - sw) / 2, (picture.naturalHeight - sh) / 2, sw, sh,
      x, y, width, height);
  }
  ctx.strokeStyle = '#927d5b';
  ctx.strokeRect(x + .5, y + .5, width, height);
}

function printCard(ctx, stock, label, picture, away) {
  ctx.fillStyle = away ? '#cfc7b6' : '#eee2c9';
  ctx.fillRect(0, 0, printWidth, printHeight);
  if (!away && stock?.complete && stock.naturalWidth) {
    ctx.globalAlpha = .32;
    ctx.drawImage(stock, 0, 0, printWidth, printHeight);
    ctx.globalAlpha = 1;
  }
  if (away) {
    ctx.fillStyle = '#d9d1c0';
    ctx.fillRect(9, 9, 262, 337);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#9b9382';
    ctx.beginPath();
    ctx.roundRect(90, 111, 100, 131, 8);
    ctx.stroke();
    ctx.lineWidth = 1;
  } else cardArt(ctx, picture);
  ctx.fillStyle = away ? '#534e41' : '#2d261c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 43;
  do { ctx.font = `570 ${size--}px Oswald, 'Arial Narrow', sans-serif`; }
  while (size > 25 && ctx.measureText(label).width > printWidth - 28);
  ctx.fillText(label, printWidth / 2, 394, printWidth - 24);
}

function createPagePrints(THREE, seats, stock, anisotropy, invalidate) {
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
      const key = entry ? [entry.id, entry.title, entry.image, entry.away].join('\0') : '';
      if (entries[index] === key) continue;
      entries[index] = key;
      changed = true;
      if (!entry) continue;
      const redraw = picture => {
        if (disposed || entries[index] !== key) return;
        context.save();
        context.translate(index % 4 * tileWidth, (index >> 2) * tileHeight);
        context.scale(tileWidth / printWidth, tileHeight / printHeight);
        printCard(context, stock, entry.title, picture, entry.away);
        context.restore();
        dirty = true;
        upload();
      };
      redraw();
      if (entry.image) {
        const picture = new Image();
        picture.decoding = 'async';
        picture.onload = () => redraw(picture);
        picture.src = entry.image;
      }
    }
    if (!changed) return;
    let offset = 0;
    entries.forEach((key, index) => {
      if (!key) return;
      const start = index * 4;
      indices.array.set([start, start + 1, start + 2, start, start + 2, start + 3], offset);
      offset += 6;
    });
    indices.needsUpdate = true;
    geometry.setDrawRange(0, offset);
  }
  return {
    set,
    pauseUploads(value) {
      paused = value;
      upload();
    },
    show(open) { prints.visible = open && geometry.drawRange.count > 0; },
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
  const miniStock = materials.paper.map.image;
  const middle = model.slots.length / 2;
  const pagePrints = [model.slots.slice(0, middle), model.slots.slice(middle)]
    .map(seats => createPagePrints(THREE, seats, miniStock, anisotropy, invalidate));
  let currentEdition;
  let open = 0;
  let animating = false;
  let prepared;
  let disposed = false;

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
    if (!moving && currentEdition !== layout.slots) {
      currentEdition = layout.slots;
      pagePrints.forEach((page, side) => page.set(currentEdition, side * middle));
    }
    if (!root.visible) return;
    root.position.set(layout.x, -layout.y, layout.elevation ?? 0);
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
