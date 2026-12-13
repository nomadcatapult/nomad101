import { makeBoard } from '../card-3d/card-geometry.js';
import { loadStudioStock } from '../card-3d/card-face.js?v=card-press1';
import { createFoldLeaf } from './webgl-fold-mesh.js?v=fold1';

const stockDepth = 1.7;
const controlDepth = 1.9;
const leadingWidth = 10;
export const paperContactHeight = 2.4;

/** Paper stock and live DOM print share the same coordinates on the table. */
export async function createWorldPaper(THREE, renderer) {
  const stock = await loadStudioStock();
  let grain;
  if (stock) {
    const print = document.createElement('canvas');
    print.width = print.height = 960;
    const ctx = print.getContext('2d');
    ctx.drawImage(stock, 0, 0, print.width, print.height);
    ctx.fillStyle = 'rgba(255, 253, 245, .48)';
    ctx.fillRect(0, 0, print.width, print.height);
    grain = new THREE.CanvasTexture(print);
    grain.colorSpace = THREE.SRGBColorSpace;
    grain.wrapS = grain.wrapT = THREE.MirroredRepeatWrapping;
    grain.anisotropy = Math.min(10, renderer?.capabilities.getMaxAnisotropy() ?? 8);
    grain.needsUpdate = true;
  }
  const relief = grain?.clone();
  if (relief) { relief.colorSpace = THREE.NoColorSpace; relief.needsUpdate = true; }
  const stampGrain = grain?.clone() ?? null;
  if (stampGrain) stampGrain.needsUpdate = true;

  const face = new THREE.MeshStandardMaterial({ color: 0xfffcf1, map: grain ?? null, bumpMap: relief ?? null, bumpScale: .095, roughness: .99 });
  const edge = new THREE.MeshStandardMaterial({ color: 0xd4bfa0, roughness: .97 });
  const padFace = new THREE.MeshStandardMaterial({ color: 0xead1aa, map: stampGrain, roughness: .97 });
  const padEdge = new THREE.MeshStandardMaterial({ color: 0xc0a179, roughness: .97 });
  const foldFace = new THREE.MeshStandardMaterial({ color: 0xedd8b8, map: stampGrain, roughness: .97 });
  const group = new THREE.Group();
  const papers = new Map();

  function makeMesh(geometry, materials) {
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function clearMesh(mesh) {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }

  function makeLeaf(width, height, key, bottom = false) {
    const geometry = makeBoard(THREE, {width, height, radius: 6, seed: key, irregularity: .8});
    const uv = geometry.attributes.uv;
    const yOffset = bottom ? .5 - height / 490 : .5;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / 490, uv.getY(i) * height / 490 + yOffset);
    const mesh = makeMesh(geometry, [face, edge]);
    mesh.position.set(width / 2, -height / 2, -stockDepth / 2);
    mesh.scale.z = stockDepth;
    return mesh;
  }

  function makePaper(snapshot, width, height) {
    const {id, mode, compact, foldout, hinged, growthDirection} = snapshot;
    const root = new THREE.Group();
    const spread = new THREE.Group();
    const pads = new THREE.Group();
    const hinge = foldout && new THREE.Group();
    const key = `${id}/${mode}`;
    const sheet = makeLeaf(hinged ? width/2 : width, height, key);
    group.add(root);
    root.add(spread);
    spread.add(sheet, pads);
    let lower;
    let edgeFold;
    let curved;
    let continuous;
    if (hinge) {
      lower = makeLeaf(width, height, `${key}/lower`, true);
      hinge.position.y = -height;
      hinge.add(lower);
      spread.add(hinge);
    } else if (growthDirection) {
      const pivot = {right:'left',left:'right',down:'top'}[growthDirection];
      curved = createFoldLeaf(THREE,{width,height,pivot,texture:grain,segments:10,backColor:0xe6d3aa});
      curved.group.position.x = growthDirection === 'left' ? width : 0;
      spread.add(curved.group);
    } else if (hinged) {
      sheet.receiveShadow = false;
      continuous = makeLeaf(width, height, key);
      continuous.visible = false;
      spread.add(continuous);
      curved = createFoldLeaf(THREE, {width:width/2,height,texture:grain,planeOffset:-.8,segments:12,backColor:0xe6d3aa});
      curved.group.position.set(width/2,0,.8);
      spread.add(curved.group);
    } else {
      edgeFold = makeMesh(makeBoard(THREE, {
        width: compact ? width : leadingWidth, height: compact ? leadingWidth : height,
        radius: 3.2, seed: 'paper-fold', irregularity: .65,
      }), [foldFace, edge]);
      root.add(edgeFold);
    }
    return {root, spread, pads, hinge, sheet, lower, edgeFold, curved, continuous, width, height};
  }

  function updatePads(entry, controls, progress) {
    const {pads} = entry;
    const key = controls.map(box => `${box.key}:${box.x}/${box.y}/${box.width}/${box.height}`).join('|');
    if (key !== entry.padKey) {
      entry.padKey = key;
      for (const mesh of [...pads.children]) clearMesh(mesh);
      for (const { key: action, x, y, width, height } of controls) {
        const mesh = makeMesh(makeBoard(THREE, {
          width, height, radius: Math.min(4.2, width / 5, height / 5), seed: action, irregularity: .44,
        }), [padFace, padEdge]);
        mesh.position.set(x + width / 2, -y - height / 2, 0);
        pads.add(mesh);
      }
    }
    const reliefHeight = controlDepth * Math.max(0, (progress - .74) / .26);
    pads.visible = reliefHeight > .02;
    for (const pad of pads.children) {
      pad.scale.z = reliefHeight;
      pad.position.z = reliefHeight / 2 - .04;
    }
  }

  function updatePaper(entry, snapshot) {
    const {sheetBounds:{x, y, width, height}, compact, controls, elevation, progress, foldout, growthDirection} = snapshot;
    const {root, spread, hinge, edgeFold, curved, continuous, sheet} = entry;
    root.position.set(x, -y, elevation ?? paperContactHeight);
    root.visible = progress > .001;
    if (foldout) {
      spread.scale.x = foldout.upper;
      hinge.visible = foldout.lower > .001;
      hinge.rotation.x = -(1 - foldout.lower) * Math.PI / 2;
      return;
    }
    if (curved) {
      if (growthDirection) {
        sheet.visible = progress >= .999;
        curved.group.visible = !sheet.visible;
        if (curved.group.visible) curved.set({angle:(growthDirection === 'left' ? 1 : -1)*Math.PI/2*(1-progress),bend:.085});
        return;
      }
      const settled = progress >= .999;
      continuous.visible = settled;
      sheet.visible = curved.group.visible = !settled;
      if (!settled) curved.set({angle:-Math.PI*(1-progress),bend:.12});
      updatePads(entry,controls ?? [],progress);
      return;
    }
    spread.scale.set(compact ? 1 : progress, compact ? progress : 1, 1);
    updatePads(entry, controls ?? [], progress);
    // A small turning lip casts its own shadow while the rest of the sheet settles.
    const bend = Math.sin(Math.PI * progress);
    edgeFold.visible = progress < .991 && bend > .03;
    if (edgeFold.visible) {
      const extension = (compact ? height : width) * progress;
      const lip = Math.min(leadingWidth, extension);
      edgeFold.scale.set(compact ? 1 : lip / leadingWidth, compact ? lip / leadingWidth : 1, .72);
      edgeFold.position.set(compact ? width / 2 : extension - lip / 2, compact ? lip / 2 - extension : -height / 2,
        bend * 3);
      edgeFold.rotation.set(compact ? -.58 * bend : 0, compact ? 0 : -.58 * bend, 0);
    }
  }

  function removePaper(key, entry) {
    entry.curved?.dispose();
    entry.root.traverse(object => object.geometry?.dispose());
    entry.root.removeFromParent();
    papers.delete(key);
  }

  function layout(snapshots) {
    const live = new Set();
    let changed = false;
    for (const snapshot of snapshots) {
      const {id, mode, sheetBounds, foldout} = snapshot;
      const {width} = sheetBounds;
      const height = foldout?.height ?? sheetBounds.height;
      if (!height) continue;
      const key = `${id}/${mode}`;
      live.add(key);
      let entry = papers.get(key);
      if (entry && (entry.width !== width || entry.height !== height)) {
        removePaper(key, entry);
        entry = undefined;
      }
      if (!entry) papers.set(key, entry = makePaper(snapshot, width, height));
      if (entry.snapshot === snapshot) continue;
      entry.snapshot = snapshot;
      updatePaper(entry, snapshot);
      changed = true;
    }
    for (const [key, entry] of papers) if (!live.has(key)) {
      removePaper(key, entry);
      changed = true;
    }
    return changed;
  }

  function dispose() {
    group.removeFromParent();
    for (const [key, entry] of papers) removePaper(key, entry);
    for (const material of [face, edge, padFace, padEdge, foldFace]) material.dispose();
    grain?.dispose();
    relief?.dispose();
    stampGrain?.dispose();
  }

  return { group, layout, dispose };
}
