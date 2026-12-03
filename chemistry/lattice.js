import * as THREE from '../expedition/card-3d/vendor/three.module.min.js';

export const side = 4;
export const sites = Array.from({length: side ** 3}, (_, index) => {
  const x = index % side;
  const y = Math.floor(index / side) % side;
  const z = Math.floor(index / side ** 2);
  return {x, y, z, sodium: (x + y + z) % 2 === 1};
});

function printedLayer() {
  const paper = document.createElement('canvas');
  paper.width = 512;
  paper.height = 512;
  const ink = paper.getContext('2d');
  ink.fillStyle = '#f9efd8';
  ink.fillRect(0, 0, 512, 512);
  ink.strokeStyle = '#ae9774';
  ink.lineWidth = 5;
  ink.strokeRect(4, 4, 504, 504);
  ink.strokeStyle = '#d1bea0';
  ink.lineWidth = 2;
  ink.strokeRect(18, 18, 476, 476);
  ink.font = '700 25px system-ui, sans-serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  for (const site of sites.filter(site => site.y === 0)) {
    const x = 88 + site.x * 112;
    const y = 88 + site.z * 112;
    ink.beginPath();
    ink.arc(x, y, 38, 0, Math.PI * 2);
    ink.fillStyle = site.sodium ? '#ffc58c' : '#a7dfce';
    ink.fill();
    const distance = Math.abs(site.x - 2) + Math.abs(site.z - 1);
    if (distance <= 1) {
      ink.beginPath();
      ink.arc(x, y, 46, 0, Math.PI * 2);
      ink.strokeStyle = site.sodium ? '#936235' : '#397765';
      ink.lineWidth = distance === 0 ? 4 : 3;
      ink.stroke();
    }
    ink.fillStyle = '#2c2135';
    ink.fillText(site.sodium ? 'Na⁺' : 'Cl⁻', x, y);
  }
  const texture = new THREE.CanvasTexture(paper);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createLattice(host, onContextLost) {
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
  const canvas = renderer.domElement;
  const scene = new THREE.Scene();
  const exhibit = new THREE.Group();
  exhibit.rotation.order = 'XYZ';
  const crystal = new THREE.Group();
  const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 40);
  const geometry = new THREE.SphereGeometry(1, 24, 16);
  const sodium = new THREE.MeshStandardMaterial({color: '#ffc58c', roughness: 0.55});
  const chloride = new THREE.MeshStandardMaterial({color: '#91ddcf', roughness: 0.55});
  const print = printedLayer();
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.93, 3.93), new THREE.MeshBasicMaterial({map: print, side: THREE.DoubleSide}));
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = -1.95;
  exhibit.add(plate, crystal);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  camera.position.set(0, -.26, 12);
  scene.add(exhibit, new THREE.HemisphereLight(0xffebdc, 0x9b92ae, 2.15));
  const key = new THREE.DirectionalLight(0xfff3d2, 2.1);
  key.position.set(-4, 5, 7);
  scene.add(key);

  const particles = sites.map(({x, y, z, sodium: isSodium}) => {
    const particle = new THREE.Mesh(geometry, isSodium ? sodium : chloride);
    particle.position.set((x - 1.5) * .86, plate.position.y, (z - 1.5) * .86);
    crystal.add(particle);
    return {particle, elevation: .55 + y * .86, radius: isSodium ? .21 : .30};
  });

  const initial = {x: 0.62, y: -0.38};
  let widthSeen = 0;
  let heightSeen = 0;
  let frame = 0;
  function draw() {
    const {clientWidth: width, clientHeight: height} = host;
    if (!width || !height) return;
    const aspect = width / height;
    const extent = 3.06;
    camera.left = -extent * Math.max(1, aspect);
    camera.right = -camera.left;
    camera.top = extent * Math.max(1, 1 / aspect);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    if (width !== widthSeen || height !== heightSeen) {
      renderer.setSize(width, height, false);
      widthSeen = width;
      heightSeen = height;
    }
    renderer.render(scene, camera);
  }
  function setLift(progress) {
    for (const {particle, elevation, radius} of particles) {
      particle.position.y = plate.position.y + elevation * progress;
      particle.scale.setScalar(radius * progress);
    }
    draw();
  }
  function stopLift() {
    cancelAnimationFrame(frame);
  }
  function lift() {
    stopLift();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLift(1);
      return;
    }
    setLift(0);
    const start = performance.now();
    function step(now) {
      const t = Math.min(1, (now - start) / 500);
      setLift(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }
  function rotate(horizontal, vertical) {
    exhibit.rotation.x = THREE.MathUtils.clamp(exhibit.rotation.x + vertical, .32, 1.08);
    exhibit.rotation.y += horizontal;
    draw();
  }
  function turn(horizontal, vertical) {
    rotate(horizontal * 0.21, vertical * 0.21);
  }
  function reset() {
    exhibit.rotation.set(initial.x, initial.y, 0);
    draw();
  }

  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Напечатанный слой и поднятая над ним решётка NaCl. Стрелки поворачивают слой и решётку вместе. Home сбрасывает ракурс.');
  canvas.className = 'lattice-canvas';
  let drag;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    rotate((event.clientX - drag.x) * 0.011, (event.clientY - drag.y) * 0.011);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { drag = undefined; });
  canvas.addEventListener('keydown', event => {
    const direction = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    }[event.key];
    if (direction) turn(...direction);
    else if (event.key === 'Home') reset();
    else return;
    event.preventDefault();
  });
  const observer = new ResizeObserver(draw);
  canvas.addEventListener('webglcontextlost', () => {
    stopLift();
    observer.disconnect();
    onContextLost();
    canvas.remove();
    geometry.dispose();
    sodium.dispose();
    chloride.dispose();
    plate.geometry.dispose();
    plate.material.dispose();
    print.dispose();
    renderer.dispose();
  }, {once: true});
  host.append(canvas);
  observer.observe(host);
  reset();
  return {lift, stopLift, reset, turn, focus: () => canvas.focus({preventScroll: true})};
}
