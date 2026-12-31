import {HATCH_OFFSET as INTAKE_OFFSET, HATCH_WIDTH as INTAKE_WIDTH, HATCH_LENGTH} from './deck-drive.js?v=195';

const SHAFT_WIDTH = 222;
const BAY_HEIGHT = 334;
const RIM = 9;
const INTAKE_FLOOR = -151;

// Four strips leave an actual aperture in the ground plane. They share the
// same world-space grain as the rest of the table on both renderer backends.
export function createDeckFloor(THREE, size) {
  const half = size / 2;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(16 * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(16 * 2), 2);
  const normal = new THREE.BufferAttribute(new Float32Array(16 * 3), 3);
  const indices = [];
  for (let index = 0; index < 16; index++) normal.setZ(index, 1);
  for (let index = 0; index < 16; index += 4) {
    indices.push(index, index + 1, index + 2, index, index + 2, index + 3);
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('normal', normal);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.SQRT2 * half);
  let lastX, lastY, lastHomeX, lastHomeY;

  function update(x, y, home) {
    if (x === lastX && y === lastY && home?.x === lastHomeX && home?.y === lastHomeY) return;
    lastX = x;
    lastY = y;
    lastHomeX = home?.x;
    lastHomeY = home?.y;
    let index = 0;
    function strip(left, bottom, right, top) {
      for (const [px, py] of [[left,bottom],[right,bottom],[right,top],[left,top]]) {
        position.setXYZ(index, px, py, 0);
        uv.setXY(index++, .5 + (px + x) / size, .5 + (py + y) / size);
      }
    }
    const cx = (home?.x ?? Infinity) + INTAKE_OFFSET - x;
    const cy = -(home?.y ?? Infinity) - y;
    const left = Math.max(-half, cx - INTAKE_WIDTH / 2);
    const right = Math.min(half, cx + INTAKE_WIDTH / 2);
    const bottom = Math.max(-half, cy - HATCH_LENGTH / 2);
    const top = Math.min(half, cy + HATCH_LENGTH / 2);
    if (left < right && bottom < top) {
      strip(-half,-half,half,bottom);
      strip(-half,top,half,half);
      strip(-half,bottom,left,top);
      strip(right,bottom,half,top);
    } else {
      strip(-half,-half,half,half);
      while (index < position.count) strip(0,0,0,0);
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
  }
  update(0, 0, null);
  return {geometry, update};
}

function walnutMap(THREE, engraved = false) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 512;
  const height = canvas.height = 384;
  const paint = canvas.getContext('2d');
  const bed = paint.createLinearGradient(0, 0, 0, height);
  bed.addColorStop(0, '#694332');
  bed.addColorStop(.42, '#94644b');
  bed.addColorStop(.71, '#78503a');
  bed.addColorStop(1, '#694332');
  paint.fillStyle = bed;
  paint.fillRect(0, 0, width, height);

  let seed = 619;
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 365; i++) {
    const y = sample() * height;
    const bend = (sample() - .5) * 27;
    const start = sample() < .6 ? -40 : sample() * width;
    const end = start + 75 + sample() * 540;
    paint.strokeStyle = i % 3 ? 'rgba(42,23,16,.11)' : 'rgba(244,193,142,.09)';
    paint.lineWidth = .25 + sample() * 1.25;
    paint.beginPath();
    paint.moveTo(start, y);
    paint.bezierCurveTo(start + (end - start) * .36, y + bend, end - 68, y - bend * .4, end, y);
    paint.stroke();
  }
  if (engraved) {
    paint.save();
    paint.translate(412, 271);
    function icon() {
      paint.beginPath();
      paint.roundRect(1, 0, 29, 10, 1.6);
      paint.moveTo(3, 13);
      paint.lineTo(28, 13);
      paint.moveTo(5, 17);
      paint.lineTo(26, 17);
      paint.moveTo(34, 6);
      paint.bezierCurveTo(46, 9, 42, 23, 27, 23);
      paint.lineTo(13, 23);
      paint.moveTo(18, 19.5);
      paint.lineTo(13, 23);
      paint.lineTo(18, 26.5);
      paint.stroke();
    }
    paint.lineWidth = 2;
    paint.strokeStyle = '#a77856';
    paint.translate(0, 1.1);
    icon();
    paint.lineWidth = 1.7;
    paint.strokeStyle = '#513522';
    paint.translate(0, -1.1);
    icon();
    paint.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function backMap(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 180;
  canvas.height = 288;
  const paint = canvas.getContext('2d');
  paint.fillStyle = '#4d3028';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.strokeStyle = '#8f714e';
  paint.lineWidth = 1.8;
  paint.strokeRect(5, 5, 170, 278);
  paint.strokeRect(9, 9, 162, 270);
  paint.beginPath();
  paint.moveTo(90,120);
  paint.lineTo(109,144);
  paint.lineTo(90,168);
  paint.lineTo(71,144);
  paint.closePath();
  paint.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createDeckMachine(THREE, scene) {
  const root = new THREE.Group();
  root.name = 'deck-machine';
  root.visible = false;
  scene.add(root);

  const grain = walnutMap(THREE);
  const doorGrain = walnutMap(THREE,true);
  const returningPrint = backMap(THREE);
  const materials = [];
  function material(params) {
    const stock = new THREE.MeshStandardMaterial(params);
    materials.push(stock);
    return stock;
  }
  const wood = material({map:grain, roughness:.65});
  const hatchWood = material({map:doorGrain, roughness:.65});
  const inner = material({color:0x33251d, roughness:.86});
  const trough = material({color:0x241d19, roughness:.92});
  const shaftWall = material({vertexColors:true, roughness:.88});
  const shaftFloor = material({color:0x18120f, roughness:.96});
  const brass = material({color:0xb48c50, roughness:.41, metalness:.44});
  const darkBrass = material({color:0x705337, roughness:.53, metalness:.42});
  const gripMetal = material({color:0xbe995f, roughness:.42, metalness:.37, emissive:0x9a631d});
  const platformMetal = material({color:0x8b704d, roughness:.54, metalness:.35, emissive:0x9a631d});
  const platen = material({color:0x755443, roughness:.8});
  const shadowBack = material({map:returningPrint,roughness:.9});
  const paperEdge = material({color:0x77614b,roughness:.95});
  const boltSlot = material({color:0x463224, roughness:.67});

  function mesh(geometry, stock, x, y, z, parent) {
    const piece = new THREE.Mesh(geometry, stock);
    piece.position.set(x, y, z);
    piece.receiveShadow = true;
    parent.add(piece);
    return piece;
  }
  function block(width, height, depth, stock, x, y, z, parent = root) {
    return mesh(new THREE.BoxGeometry(width,height,depth), stock, x,y,z,parent);
  }
  function bevel(width, height, depth, stock, x, y, top, radius, parent = root) {
    const halfX = width/2 - radius;
    const halfY = height/2 - radius;
    const shape = new THREE.Shape();
    shape.moveTo(-halfX,-halfY);
    shape.lineTo(halfX,-halfY);
    shape.lineTo(halfX,halfY);
    shape.lineTo(-halfX,halfY);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth:depth-2*radius, bevelSize:radius, bevelThickness:radius, bevelSegments:2, steps:1
    });
    const uv = geometry.getAttribute('uv');
    const points = geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, points.getX(i)/width+.5, points.getY(i)/height+.5);
    }
    return mesh(geometry, stock, x,y,top-depth+radius,parent);
  }
  function screw(x,y,z,parent = root) {
    const cap = mesh(new THREE.CylinderGeometry(3.3,3.65,1,12), brass, x,y,z,parent);
    cap.rotation.x = Math.PI/2;
    const slot = block(4.1, .55, .1, boltSlot, x,y,z+.54,parent);
    slot.rotation.z = .41;
  }

  // The elevator sits in a shallow recess. The intake extends below the desk.
  const caseHeight = 358;
  const leftEdge = INTAKE_OFFSET - INTAKE_WIDTH / 2;
  const divider = INTAKE_OFFSET + INTAKE_WIDTH / 2;
  const channelCenter = divider - 110;
  const caseLeft = leftEdge - 14;
  const caseRight = 124;
  bevel(SHAFT_WIDTH,caseHeight,.45,inner,0,0,.52,.21);
  for (const sign of [-1,1]) {
    bevel(divider-caseLeft,12,8,wood,(divider+caseLeft)/2,sign*(HATCH_LENGTH/2+5.6),RIM,1.5);
    bevel(caseRight-divider,12,8,wood,(caseRight+divider)/2,sign*172.6,RIM,1.5);
  }
  for (const [x,width,length] of [[leftEdge-7,14,HATCH_LENGTH+3],[-126.5,31,HATCH_LENGTH+3],[117.5,13,337]]) {
    bevel(width,length,8,wood,x,0,RIM,1.5);
    for (const y of [-141,141]) screw(x,y,RIM+.03);
  }

  // Inset pilot jewels on the fixed bridge, clear of both moving panels.
  function pilot(y,glass,light,name) {
    const x=-126.5;
    const collar=mesh(new THREE.CylinderGeometry(6.6,7.4,1.4,24),brass,x,y,RIM+.55,root);
    collar.rotation.x=Math.PI/2;
    const socket=mesh(new THREE.CylinderGeometry(5.6,5.9,.6,24),boltSlot,x,y,RIM+1.4,root);
    socket.rotation.x=Math.PI/2;
    const lens=material({color:glass,roughness:.2,metalness:.12,emissive:light});
    const jewel=mesh(new THREE.SphereGeometry(5,20,12),lens,x,y,RIM+1.64,root);
    jewel.scale.z=.58;
    jewel.name=name;
    return lens;
  }
  const green=pilot(11,0x13432b,0x42ff72,'hatch-ready');
  const red=pilot(-11,0x651c12,0xff2712,'hatch-blocked');

  function rails(x,width,length) {
    for (const y of [-length/2+2.8,length/2-2.8]) {
      bevel(width,4.4,5,inner,x,y,7.4,.9);
      bevel(width-7,1.2,1.2,darkBrass,x,y*.993,7.7,.45);
    }
  }
  rails(INTAKE_OFFSET,INTAKE_WIDTH,HATCH_LENGTH);
  rails(0,SHAFT_WIDTH,BAY_HEIGHT);
  block(SHAFT_WIDTH,BAY_HEIGHT,.38,trough,0,0,.72);

  const wallTop = 5;
  const wallThickness = 5;
  const wallHeight = wallTop - INTAKE_FLOOR;
  const wallZ = (wallTop + INTAKE_FLOOR) / 2;
  const wallMouthColor = new THREE.Color(0x684735);
  const wallDeepColor = new THREE.Color(0x221813);
  function lining(width, length, x, y) {
    const geometry = new THREE.BoxGeometry(width,length,wallHeight,1,1,4);
    const points = geometry.getAttribute('position');
    const colors = new Float32Array(points.count * 3);
    const shade = new THREE.Color();
    for (let i = 0; i < points.count; i++) {
      const amount = points.getZ(i) / wallHeight + .5;
      shade.copy(wallDeepColor).lerp(wallMouthColor, amount ** 2).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors,3));
    mesh(geometry,shaftWall,x,y,wallZ,root);
  }
  for (const sign of [-1,1]) {
    lining(wallThickness, HATCH_LENGTH, INTAKE_OFFSET + sign * (INTAKE_WIDTH + wallThickness) / 2, 0);
    lining(INTAKE_WIDTH + 2 * wallThickness, wallThickness, INTAKE_OFFSET, sign * (HATCH_LENGTH + wallThickness) / 2);
  }
  block(INTAKE_WIDTH,HATCH_LENGTH,2,shaftFloor,INTAKE_OFFSET,0,INTAKE_FLOOR-1);

  // The transfer rails and shoe are mounted at the bottom of the intake.
  for (const y of [-156,156]) {
    bevel(206,5,2,darkBrass,INTAKE_OFFSET,y,INTAKE_FLOOR+4.6,.75);
    bevel(194,1.5,1,brass,INTAKE_OFFSET,y,INTAKE_FLOOR+5,.4);
  }
  block(203,35,.25,inner,INTAKE_OFFSET,0,INTAKE_FLOOR+1.02);
  // The far end of the intake exposes the edges of the return channel stock.
  for (let i = 0; i < 3; i++) {
    bevel(32-i*7,276-i*6,.58,paperEdge,channelCenter+94+i*3,(i-1)*2,INTAKE_FLOOR+1.38+i*.57,.24);
  }
  bevel(15,265,.5,inner,channelCenter+101,0,INTAKE_FLOOR+3.1,.21);
  const returningWidth = 182;
  const returningBack = bevel(returningWidth,294,.78,shadowBack,0,0,INTAKE_FLOOR+2.42,.3);
  returningBack.visible = false;
  const shoe = new THREE.Group();
  shoe.position.z = INTAKE_FLOOR;
  root.add(shoe);
  bevel(15,70,3.4,darkBrass,0,0,4.5,.8,shoe);
  bevel(5,56,3.1,brass,6,0,4.7,.75,shoe);
  const rod = block(1,14,1.6,darkBrass,0,0,INTAKE_FLOOR+2.45);

  for (const x of [-107.6,107.6]) {
    bevel(5.2,326,7.4,inner,x,0,RIM,.95);
    bevel(2,309,1.4,brass,x,0,RIM+.25,.55);
    for (const y of [-132,132]) {
      bevel(9,17,2.6,darkBrass,x,y,RIM+1.4,.65);
    }
  }
  const elevator = new THREE.Group();
  root.add(elevator);
  bevel(201,313,2,platformMetal,0,0,0,.8,elevator);
  bevel(191,304,.92,platen,0,0,.12,.35,elevator);
  for (const y of [-151,151]) {
    bevel(153,1,.65,darkBrass,0,y,.17,.3,elevator);
  }

  // The visible part of the rigid door withdraws through the left rail.
  const shutter = new THREE.Group();
  root.add(shutter);
  shutter.position.x = INTAKE_OFFSET;
  const doorWidth = INTAKE_WIDTH-4;
  const panel = bevel(doorWidth,HATCH_LENGTH-8,4.3,hatchWood,0,0,RIM-.16,1.35,shutter);
  const handle = new THREE.Group();
  shutter.add(handle);
  bevel(14,75,1.1,darkBrass,0,0,RIM-.08,.45,handle);
  bevel(5.6,55,1.6,gripMetal,0,0,RIM+.62,.65,handle);
  for (const y of [-29,29]) screw(0,y,RIM+.05,handle);
  const leftStop = -doorWidth/2;

  function update({home,platformZ,highlight,open,push,jam,blocked,accepted}) {
    root.visible = Boolean(home);
    if (!home) return;
    root.position.set(home.x,-home.y,0);
    green.emissiveIntensity=accepted && !blocked ? 1.35 : .015;
    red.emissiveIntensity=blocked ? 1.35 : .015;
    const travel = Math.max(0, Math.min(1, open - .52*push*open*(1-open) - jam*.09));
    const width = doorWidth*(1-travel);
    shutter.visible = width > .6;
    panel.position.x = leftStop + width/2;
    panel.scale.x = width/doorWidth;
    doorGrain.repeat.x = width/doorWidth;
    doorGrain.offset.x = travel;
    handle.visible = width > 29;
    handle.position.x = leftStop + width - 19;
    shutter.rotation.y = Math.sin(jam*14)*jam*.018;
    shoe.position.x = channelCenter - 97 + push*196;
    const returnLeft = channelCenter - 90 + push*196;
    const widthInChannel = Math.min(returningWidth, divider - 5 - returnLeft);
    returningBack.visible = push > 0 && widthInChannel > 1;
    if (returningBack.visible) {
      returningBack.position.x = returnLeft + widthInChannel/2;
      returningBack.scale.x = widthInChannel/returningWidth;
      returningPrint.repeat.x = widthInChannel/returningWidth;
    }
    const leverOrigin = INTAKE_OFFSET - 108;
    rod.scale.x = Math.max(1,shoe.position.x - leverOrigin);
    rod.position.x = (leverOrigin + shoe.position.x)/2;
    elevator.position.z = platformZ - .12;
    gripMetal.emissiveIntensity = highlight === 'bottom' ? (blocked ? .58 : .25) : .035;
    platformMetal.emissiveIntensity = highlight === 'top' ? .23 : .025;
  }

  return {update, dispose() {
    root.removeFromParent();
    root.traverse(object => object.geometry?.dispose());
    grain.dispose();
    doorGrain.dispose();
    returningPrint.dispose();
    for (const stock of materials) stock.dispose();
  }};
}
