export function makeWoodBoard(THREE, rect) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 512;
  const height = canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, '#b18758');
  base.addColorStop(.52, '#bb9266');
  base.addColorStop(1, '#a77a50');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  let seed = 139;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 200; i++) {
    const y = noise() * height;
    const shift = (noise() - .5) * 24;
    const start = noise() < .72 ? -6 : noise() * width * .88;
    const travel = width * (.22 + noise() * .8);
    ctx.strokeStyle = i % 3 ? 'rgba(80,52,36,.17)' : 'rgba(247,219,176,.24)';
    ctx.lineWidth = .28 + noise() * .7;
    ctx.beginPath();
    ctx.moveTo(start, y);
    ctx.bezierCurveTo(start + travel * .37, y + shift, start + travel * .68, y - shift * .3,
      start + travel, y + shift * .2);
    ctx.stroke();
  }
  const grain = new THREE.CanvasTexture(canvas);
  grain.colorSpace = THREE.SRGBColorSpace;
  grain.anisotropy = 4;
  grain.wrapS = grain.wrapT = THREE.MirroredRepeatWrapping;
  const reference = rect.stockSize ?? rect;
  const edge = new THREE.MeshStandardMaterial({color: 0xa27954, roughness: .86});
  const end = new THREE.MeshStandardMaterial({color: 0x8b6042, roughness: .86});
  const top = new THREE.MeshStandardMaterial({map: grain, roughness: .77});
  const depth = rect.elevation - .1;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(rect.width, rect.height, depth), [end, end, edge, edge, top, end]);
  function set(next) {
    mesh.scale.set(next.width/rect.width,next.height/rect.height,1);
    grain.repeat.set(next.width/reference.width,next.height/reference.height);
    grain.offset.set((reference.width/2+(next.grainX??0)-next.width/2)/reference.width,
      (reference.height/2-(next.grainY??0)-next.height/2)/reference.height);
    mesh.position.set(next.x+next.width/2,-next.y-next.height/2,next.elevation-depth/2);
    mesh.rotation.z = -(next.angle ?? 0)*Math.PI/180;
  }
  set(rect);
  mesh.castShadow = mesh.receiveShadow = true;
  return {mesh,set,dispose() { grain.dispose(); edge.dispose(); end.dispose(); top.dispose(); mesh.geometry.dispose(); }};
}
