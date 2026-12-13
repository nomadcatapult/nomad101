const side = 4;
const spacing = .15625;
const sites = Array.from({length: side ** 3}, (_, i) => {
  const x = i % side;
  const row = Math.floor(i / side) % side;
  const layer = Math.floor(i / side ** 2);
  return {x, row, layer, sodium: (x + row + layer) % 2 === 1};
});

function printLayer(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ink = canvas.getContext('2d');
  ink.fillStyle = '#f9efd8';
  ink.fillRect(0, 0, 512, 512);
  ink.strokeStyle = '#ae9774';
  ink.lineWidth = 4;
  ink.strokeRect(4, 4, 504, 504);
  ink.font = '700 26px system-ui, sans-serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  for (const site of sites.filter(site => site.layer === 0)) {
    const x = 256 + (site.x - 1.5) * spacing * 512;
    const y = 256 + (site.row - 1.5) * spacing * 512;
    ink.beginPath();
    ink.arc(x, y, 28, 0, Math.PI * 2);
    ink.fillStyle = site.sodium ? '#ffc58c' : '#a7dfce';
    ink.fill();
    const distance = Math.abs(site.x - 2) + Math.abs(site.row - 1);
    if (distance <= 1) {
      ink.beginPath();
      ink.arc(x, y, 34, 0, Math.PI * 2);
      ink.strokeStyle = site.sodium ? '#936235' : '#397765';
      ink.lineWidth = distance === 0 ? 4 : 3;
      ink.stroke();
    }
    ink.fillStyle = '#2c2135';
    ink.fillText(site.sodium ? 'Na⁺' : 'Cl⁻', x, y);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createNaclWorld(THREE) {
  const group = new THREE.Group();
  const texture = printLayer(THREE);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({map: texture, roughness: .97}));
  plate.receiveShadow = true;
  const geometry = new THREE.SphereGeometry(1, 16, 12);
  const ions = [true, false].map(sodium => {
    const sublattice = sites.filter(site => site.sodium === sodium);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({
      color: sodium ? 0xffc58c : 0x91ddcf, roughness: .56,
    }), sublattice.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return {mesh, sublattice, radius: sodium ? .036 : .049};
  });
  group.add(plate);
  const position = new THREE.Object3D();
  let liftStart;
  let reachedTop = false;
  group.visible = false;

  function set(bounds) {
    if (!bounds) { group.visible = false; return; }
    const size = Math.min(bounds.width, bounds.height);
    group.position.set(bounds.x + bounds.width / 2, -bounds.y - bounds.height / 2, bounds.elevation + .12);
    group.scale.setScalar(size);
    if (!group.visible) {
      reachedTop = false;
      liftStart = undefined;
    }
    group.visible = true;
  }

  function animate(now, reducedMotion) {
    if (!group.visible || reachedTop) return false;
    liftStart ??= now;
    const t = reducedMotion ? 1 : Math.min(1, (now - liftStart) / 500);
    // Seat each layer before the one above. Keep the lattice rigid at rest.
    const rise = t*t*(3-2*t);
    for (const {mesh, sublattice, radius} of ions) {
      mesh.visible = rise > .001;
      for (const [i, site] of sublattice.entries()) {
        const growth = Math.min(1,Math.max(0,(rise-.1*site.layer)/.7));
        position.position.set((site.x - 1.5) * spacing, (1.5 - site.row) * spacing, (.072 + site.layer * spacing) * growth);
        position.scale.setScalar(Math.max(.001, radius * growth));
        position.updateMatrix();
        mesh.setMatrixAt(i, position.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    reachedTop = t === 1;
    return true;
  }

  function dispose() {
    texture.dispose();
    plate.geometry.dispose();
    plate.material.dispose();
    geometry.dispose();
    for (const {mesh} of ions) { mesh.material.dispose(); mesh.dispose(); }
    group.removeFromParent();
  }

  return {group, set, animate, get animating() { return group.visible && !reachedTop; }, dispose};
}
