  // Geometry adapted from the salt-canvas tabletop study.
  import * as THREE from '../card-3d/vendor/three.module.min.js';

export function createSaltScene() {
  const colors = {
    ink: 0x28545c, grid: 0x99c9c6, sea: 0x438c99, foam: 0xb6e1d5,
    beach: 0xe1bf87, bank: 0xb77c50, paleBank: 0xe7bc7f,
    trail: 0xe9d2a0, clay: 0xbb7e5c, timber: 0x784e38,
    salt: 0xfff6dd, green: 0x64816a,
  };
  const boxGeometry = new THREE.BoxGeometry();
  const materialCache = new Map();

  function material(color) {
    if (!materialCache.has(color)) materialCache.set(color, new THREE.MeshStandardMaterial({color, roughness: .93, flatShading: true}));
    return materialCache.get(color);
  }

  function block(parent, x, y, z, w, h, d, color) {
    const box = new THREE.Mesh(boxGeometry, material(color));
    box.position.set(x, y, z);
    box.scale.set(w, h, d);
    box.castShadow = h > .14;
    box.receiveShadow = true;
    parent.add(box);
    return box;
  }

  function solid(parent, points, top, thickness, topColor, edgeColor = topColor) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, {depth: thickness, bevelEnabled: false});
    const mesh = new THREE.Mesh(geo, [material(topColor), material(edgeColor)]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = top - thickness;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function line(parent, points, color, opacity = 1, dashed = false) {
    const geo = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point)));
    const params = {color, opacity, transparent: opacity !== 1};
    const style = dashed
      ? new THREE.LineDashedMaterial({...params, dashSize: .11, gapSize: .075})
      : new THREE.LineBasicMaterial(params);
    const mark = new THREE.Line(geo, style);
    mark.computeLineDistances();
    parent.add(mark);
  }

  function route(parent, points, y, width, color) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1];
      const [nextX, nextZ] = points[i];
      const length = Math.hypot(nextX - x, nextZ - z);
      const segment = block(parent, (x + nextX) / 2, y, (z + nextZ) / 2, length + .02, .026, width, color);
      segment.rotation.y = -Math.atan2(nextZ - z, nextX - x);
    }
  }

  function pond(parent, x, z, w, d, water, base = .48) {
    block(parent, x, base + .057, z, w, .11, d, colors.bank);
    block(parent, x, base + .118, z, w - .24, .025, d - .24, water);
    for (const sign of [-1, 1]) {
      block(parent, x, base + .16, z + sign * (d / 2 - .065), w, .16, .13, colors.paleBank);
      block(parent, x + sign * (w / 2 - .065), base + .16, z, .13, .16, d - .24, colors.paleBank);
    }
    line(parent, [[x - w / 2 + .23, base + .135, z + d / 2 - .24], [x + w / 2 - .25, base + .135, z + d / 2 - .24]], 0xe3d9ac, .68);
  }

  function crystal(parent, x, y, z, size, rotation) {
    const crystal = block(parent, x, y + size * .35, z, size, size * .7, size, colors.salt);
    crystal.rotation.y = rotation;
    crystal.rotation.z = .16;
  }

  function makeIntake(group) {
    route(group, [[-4.96, .29], [-3.64, .29], [-3.04, .58], [-2.32, .58]], .48, .37, 0x4d8f96);
    route(group, [[-4.88, .56], [-3.68, .56], [-3.01, .86], [-2.34, .86]], .49, .14, colors.paleBank);
    route(group, [[-4.88, .03], [-3.64, .03], [-3.04, .3], [-2.34, .3]], .49, .14, colors.paleBank);
    pond(group, -2.32, .67, 1.2, 1.04, 0x4c9fa4);
    for (const z of [.06, .55]) block(group, -3.84, .75, z, .125, .57, .12, colors.timber);
    block(group, -3.84, 1.03, .305, .18, .13, .63, colors.timber);
    block(group, -3.84, .63, .305, .115, .3, .36, 0xa97955);
    block(group, -3.58, .57, .3, .22, .075, .62, 0xcea373);
  }

  function makeConcentration(group) {
    pond(group, -.96, -.91, 2.22, 1.53, 0x72afa1);
    pond(group, 1.23, -1.58, 1.89, 1.37, 0x92b593);
    pond(group, -1.13, -2.25, 1.65, .91, 0x63a69b);
    route(group, [[-1.93, -.03], [-1.86, -.22], [-1.02, -.23]], .502, .17, 0x5c9a95);
    route(group, [[.1,-1.14], [.38,-1.14], [.74,-1.4]], .52, .17, 0x73a9a0);
    for (const x of [0, .65]) block(group, x, .69, -1.64, .075, .43, .075, colors.timber);
  }

  function makeCrystallizer(group) {
    pond(group, .95, 1.28, 2.45, 1.65, 0xc48e7d);
    pond(group, 3, 1.34, 1.24, 1.36, 0xd3a596);
    route(group, [[1.6, -.88], [1.6, -.06], [.95, .66]], .518, .17, 0xa78474);
    for (let n = 0; n < 18; n++) {
      const x = .33 + (n % 6) * .235 + Math.sin(n * 7) * .057;
      const z = .94 + Math.floor(n / 6) * .25 + Math.cos(n * 5) * .055;
      crystal(group, x, .62, z, .1 + (n % 5) * .022, n * 1.09);
    }
    for (let n = 0; n < 5; n++) crystal(group, 2.73 + (n % 3) * .22, .624, 1.15 + .28 * Math.floor(n / 3), .15, n);
  }

  function pile(parent, x, z, radius, h) {
    const geo = new THREE.ConeGeometry(radius, h, 7);
    const mesh = new THREE.Mesh(geo, material(colors.salt));
    mesh.position.set(x, .54 + h / 2, z);
    mesh.rotation.y = .33;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  function makeHarvest(group) {
    block(group, 3.83, .51, -.8, 2.43, .09, 1.45, colors.trail);
    pile(group, 3.38, -.68, .49, .64);
    pile(group, 4.02, -.49, .39, .42);
    pile(group, 4.15, -1.13, .46, .56);
    for (let n = 0; n < 10; n++) crystal(group, 3.14 + n * .157, .555, -.16 + Math.cos(n * 3) * .06, .11, n * .5);
    block(group, 4.7, .55, -.51, .34, .11, .42, colors.timber);
    block(group, 4.69, .66, -.5, .28, .12, .32, 0xa7714d);
    const rake = block(group, 2.87, .63, -.81, .06, .057, .86, colors.timber);
    rake.rotation.y = -.47;
    const rakeHead = block(group, 2.66, .601, -.42, .43, .075, .083, colors.timber);
    rakeHead.rotation.y = -.47;
  }

  function makeShrub(parent, x, z, size) {
    block(parent, x, .58, z, .065, .24, .065, colors.timber);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), material(colors.green));
    crown.position.set(x, .7, z);
    crown.scale.set(1.1, .88, 1);
    crown.castShadow = true;
    parent.add(crown);
  }

  const sites = [
    ['intake', makeIntake, -3.8, .35, 1.55, .68],
    ['concentration', makeConcentration, .03, -1.5, 2.35, 1.3],
    ['crystallization', makeCrystallizer, 1.55, 1.31, 2.13, 1.02],
    ['harvest', makeHarvest, 3.85, -.75, 1.41, .83],
  ];
  function groundMark(parent, x, z, rx, rz) {
    const points = [];
    for (let index = 0; index <= 80; index++) {
      const angle = index * Math.PI * 2 / 80;
      points.push(new THREE.Vector3(Math.cos(angle) * rx, 0, Math.sin(angle) * rz));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineDashedMaterial({color: 0x6b8066, dashSize: .105, gapSize: .085});
    const line = new THREE.Line(geometry, material);
    line.computeLineDistances();
    line.position.set(x, .034, z);
    parent.add(line);
    return line;
  }

  function groundInk(parent) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const paint = canvas.getContext('2d');
    let seed = 146;
    function next() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    }
    for (let i = 0; i < 14400; i++) {
      const x = next(), y = next();
      const falloff = 1 - Math.hypot((x - .5) * 2, (y - .52) * 2);
      if (next() > falloff) continue;
      paint.fillStyle = i % 3 === 0 ? '#c7aa7d' : '#e1caa2';
      const length = .4 + next() * 1.4;
      paint.fillRect(x * 640, y * 360, length, .36 + length * .4);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const ink = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 8.6), new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthWrite: false,
    }));
    ink.rotation.x = -Math.PI / 2;
    ink.position.y = .002;
    parent.add(ink);
  }

  function buildScene() {
    const container = new THREE.Group();
    groundInk(container);
    const contents = new THREE.Group();
    contents.position.y = -.414;
    container.add(contents);
    const water = [[-6.05,-.5],[-5.8,-.92],[-5.27,-1.08],[-4.74,-1.04],[-4.3,-.76],[-4.1,-.48],[-4.02,-.09],[-4.21,.23],[-4.1,.59],[-4.23,.97],[-4.67,1.15],[-5.18,1.34],[-5.72,1.08],[-6.05,.63],[-6.18,.13]];
    solid(contents, water, .472, .04, 0x649da1);
    for (let i = 0; i < 5; i++) {
      const z = -.57 + i * .34;
      const points = Array.from({length: 11}, (_, n) => new THREE.Vector3(-5.82 + n * .115, .479, z + Math.sin(n * .61 + i) * .052));
      contents.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({color: 0xb7d7bf})));
    }
    for (const [x, z, s] of [[2.95,-2.36,.22],[4.04,-2.17,.26],[4.66,1.43,.18],[-.7,2.65,.17],[.2,2.91,.15]]) makeShrub(contents, x, z, s);

    const models = sites.map(([id, build, x, z, rx, rz]) => {
      const model = new THREE.Group();
      model.userData.stage = id;
      build(model);
      contents.add(model);
      const mark = groundMark(container, x, z, rx, rz);
      mark.userData.stage = id;
      return {id, model, mark};
    });
    return {container, models};
  }

  const {container, models} = buildScene();
  const group = new THREE.Group();
  group.visible = false;
  container.rotation.x = Math.PI / 2;
  group.add(container);

  function place({x, y, scale, amount, selected, pulse}) {
    group.visible = amount > .003;
    if (!group.visible) return;
    group.position.set(x, -y, .075);
    container.scale.set(scale * amount, scale * Math.max(.1, amount), scale * amount);
    for (const {id, mark} of models) {
      mark.material.color.set(id === selected ? 0xa1492d : 0x6b8066);
      mark.scale.setScalar(id === selected ? 1 + .14 * pulse : 1);
    }
  }

  function hit(ray) {
    if (!group.visible) return null;
    const found = ray.intersectObjects(models.map(item => item.model), true)[0];
    for (let object = found?.object; object; object = object.parent) {
      if (object.userData.stage) return object.userData.stage;
    }
    return null;
  }

  function dispose() {
    const geometries = new Set();
    const materials = new Set();
    group.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      const used = Array.isArray(object.material) ? object.material : [object.material];
      for (const item of used) if (item) materials.add(item);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const item of materials) {
      item.map?.dispose();
      item.dispose();
    }
    group.clear();
  }

  return {group, place, hit, dispose};
}
