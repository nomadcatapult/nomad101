const side = 4;
const spacing = 48 / 224; // Matches the centres on the printed SVG.
const sites = Array.from({length: side ** 2 * 3}, (_, i) => {
  const x = i % side;
  const row = Math.floor(i / side) % side;
  const layer = Math.floor(i / side ** 2);
  return {x, row, layer, sodium: (x + row + layer) % 2 === 0};
});

export function createNaclWorld(THREE) {
  const group = new THREE.Group();
  group.name='nacl-lattice';
  const geometry = new THREE.SphereGeometry(1, 16, 12);
  const ions = [true, false].map(sodium => {
    const sublattice = sites.filter(site => site.sodium === sodium);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({
      color: sodium ? 0xffc58c : 0x91ddcf, roughness: .56,
    }), sublattice.length);
    // The marked plane is the middle plane, with one axial neighbour either side.
    sublattice.forEach(({x,row,layer},i)=>{
      const near = Math.abs(x-2)+Math.abs(row-1)+Math.abs(layer-1)<=1;
      if (near) mesh.setColorAt(i, new THREE.Color(sodium ? 0xff9753 : 0x84cbb9));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return {mesh, sublattice, radius: sodium ? .056 : .075};
  });
  const position = new THREE.Object3D();
  let phase = 0, target = 0, last, paint;
  group.visible = false;

  function set(bounds) {
    if (!bounds) {
      group.visible = false;
      phase = target = 0;
      last = undefined;
      paint?.(0);
      paint = undefined;
      return;
    }
    const {cx, cy, rotation = 0, lifted, setRise} = bounds;
    const dx = bounds.x + bounds.width/2 - cx, dy = bounds.y + bounds.height/2 - cy;
    const c = Math.cos(rotation), s = Math.sin(rotation);
    group.position.set(cx+c*dx-s*dy, -(cy+s*dx+c*dy), bounds.elevation + .12);
    group.rotation.z = -rotation;
    group.scale.setScalar(.85 * Math.min(bounds.width, bounds.height));
    paint = setRise;
    target = lifted ? 1 : 0;
    group.visible = phase > 0 || target > 0;
  }

  function animate(now, reducedMotion) {
    if (phase === target) return false;
    const step = reducedMotion ? 1 : Math.max(0, now - (last ?? now)) / 460;
    phase = target ? Math.min(1,phase+step) : Math.max(0,phase-step);
    last = phase === target ? undefined : now;
    const rise = phase*phase*(3-2*phase);
    paint?.(rise);
    group.visible = phase > 0;
    for (const {mesh, sublattice, radius} of ions) {
      mesh.visible = rise > .001;
      for (const [i, site] of sublattice.entries()) {
        const growth = Math.min(1,Math.max(0,(rise-.1*site.layer)/.7));
        position.position.set((site.x - 1.5) * spacing, (1.5 - site.row) * spacing, (.08 + site.layer * spacing) * growth);
        position.scale.setScalar(Math.max(.001, radius * growth));
        position.updateMatrix();
        mesh.setMatrixAt(i, position.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    return true;
  }

  function dispose() {
    geometry.dispose();
    for (const {mesh} of ions) { mesh.material.dispose(); mesh.dispose(); }
    group.removeFromParent();
  }

  return {group, set, animate, get animating() { return phase !== target; }, dispose};
}
