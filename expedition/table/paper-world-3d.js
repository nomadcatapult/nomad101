import { makeBoard } from '../card-3d/card-geometry.js';
import { loadStudioStock } from '../card-3d/card-face.js';

const stockDepth = 1.7;
const controlDepth = 1.9;
const leadingWidth = 10;
export const paperContactHeight = 2.4;

/** A sheet and its paper controls share the table's CSS world plane. */
export async function createWorldPaper(THREE, renderer) {
  const stock = await loadStudioStock();
  let grain;
  if (stock) {
    const print = document.createElement('canvas');
    print.width = print.height = 960;
    const ctx = print.getContext('2d');
    ctx.drawImage(stock, 0, 0, print.width, print.height);
    ctx.fillStyle = 'rgba(255, 253, 245, .34)';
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

  const face = new THREE.MeshStandardMaterial({ color: 0xfffcf1, map: grain ?? null, bumpMap: relief ?? null, bumpScale: .18, roughness: .99 });
  const edge = new THREE.MeshStandardMaterial({ color: 0xd4bfa0, roughness: .97 });
  const padFace = new THREE.MeshStandardMaterial({ color: 0xead1aa, map: stampGrain, roughness: .97 });
  const padEdge = new THREE.MeshStandardMaterial({ color: 0xc0a179, roughness: .97 });
  const foldFace = new THREE.MeshStandardMaterial({ color: 0xedd8b8, map: stampGrain, roughness: .97 });
  const group = new THREE.Group();
  const spread = new THREE.Group();
  const pads = new THREE.Group();
  group.visible = false;
  group.add(spread);
  spread.add(pads);
  let sheet;
  let edgeFold;
  let sheetKey = '';
  let padKey = '';
  let disposed = false;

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

  function updateSheet(id, mode, width, height, compact) {
    const key = `${id}/${mode}/${width}/${height}/${compact}`;
    if (key === sheetKey) return;
    sheetKey = key;
    clearMesh(sheet);
    clearMesh(edgeFold);
    sheet = makeMesh(makeBoard(THREE, {
      width, height, radius: 6, seed: key, irregularity: 1, fineEdge: true,
    }), [face, edge]);
    sheet.position.set(width / 2, -height / 2, 0);
    sheet.scale.z = stockDepth;
    spread.add(sheet);
    const foldWidth = compact ? width : leadingWidth;
    const foldHeight = compact ? leadingWidth : height;
    edgeFold = makeMesh(makeBoard(THREE, {
      width: foldWidth, height: foldHeight, radius: 3.2, seed: 'paper-fold', irregularity: .65, fineEdge: true,
    }), [foldFace, edge]);
    group.add(edgeFold);
    grain?.repeat.set(width / 490, height / 490);
    relief?.repeat.set(width / 490, height / 490);
  }

  function updatePads(controls) {
    const key = controls.map(box => `${box.key}:${box.x}/${box.y}/${box.width}/${box.height}`).join('|');
    if (key === padKey) return;
    padKey = key;
    for (const mesh of [...pads.children]) clearMesh(mesh);
    for (const { key: action, x, y, width, height } of controls) {
      const mesh = makeMesh(makeBoard(THREE, {
        width, height, radius: Math.min(4.2, width / 5, height / 5), seed: action, irregularity: .44, fineEdge: true,
      }), [padFace, padEdge]);
      mesh.scale.z = controlDepth;
      mesh.position.set(x + width / 2, -y - height / 2, (stockDepth + controlDepth) / 2 - .04);
      pads.add(mesh);
    }
  }

  function layout(snapshot) {
    if (disposed || !snapshot?.sheetBounds.height || snapshot.progress <= .001) { hide(); return; }
    const { id, mode, sheetBounds: { x, y, width, height }, compact, controls, elevation, progress } = snapshot;
    updateSheet(id, mode, width, height, compact);
    updatePads(controls ?? []);
    const top = Number.isFinite(elevation) ? elevation : paperContactHeight;
    group.position.set(x, -y, top - stockDepth / 2);
    group.visible = true;
    spread.scale.set(compact ? 1 : progress, compact ? progress : 1, 1);
    const reliefHeight = controlDepth * Math.max(0, (progress - .74) / .26);
    pads.visible = reliefHeight > .02;
    for (const pad of pads.children) {
      pad.scale.z = reliefHeight;
      pad.position.z = (stockDepth + reliefHeight) / 2 - .04;
    }

    // A small turning lip casts its own shadow while the rest of the sheet settles.
    const bend = Math.sin(Math.PI * progress);
    edgeFold.visible = progress < .991 && bend > .03;
    if (edgeFold.visible) {
      const extension = (compact ? height : width) * progress;
      const lip = Math.min(leadingWidth, extension);
      edgeFold.scale.set(compact ? 1 : lip / leadingWidth, compact ? lip / leadingWidth : 1, .72);
      edgeFold.position.set(compact ? width / 2 : extension - lip / 2, compact ? lip / 2 - extension : -height / 2,
        stockDepth / 2 + bend * 3);
      edgeFold.rotation.set(compact ? -.58 * bend : 0, compact ? 0 : -.58 * bend, 0);
    }
  }

  function hide() {
    group.visible = false;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    clearMesh(sheet);
    clearMesh(edgeFold);
    for (const mesh of [...pads.children]) clearMesh(mesh);
    for (const material of [face, edge, padFace, padEdge, foldFace]) material.dispose();
    grain?.dispose();
    relief?.dispose();
    stampGrain?.dispose();
  }

  return { group, layout, hide, dispose };
}
