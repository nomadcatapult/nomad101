export function createElementSpecimen(THREE) {
  const group = new THREE.Group();
  group.name = 'Sealed element specimen';
  group.visible = false;
  const models = new Map();
  let active;
  let silver;
  let solidSilver;
  let fixture;
  let glass;
  let glint;
  let edge;

  function standMaterial() {
    fixture ??= new THREE.MeshStandardMaterial({color:0x666355,roughness:.82,metalness:.1});
    return fixture;
  }

  function glassMaterial() {
    glass ??= new THREE.MeshStandardMaterial({color:0x9ec6bd,roughness:.29,metalness:.03,
      transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
    return glass;
  }

  function edgeMaterial() {
    edge ??= new THREE.MeshStandardMaterial({color:0x8daaa0,roughness:.37,metalness:.05,
      transparent:true,opacity:.56,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
    return edge;
  }

  function glintMaterial() {
    glint ??= new THREE.MeshBasicMaterial({color:0xf1fff9,transparent:true,opacity:.36,depthWrite:false,side:THREE.DoubleSide});
    return glint;
  }

  function reflectiveMaterial() {
    if (silver) return silver;
    const size = 96;
    const pixels = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const x = 2 * (i % size) / (size - 1) - 1;
      const y = 2 * Math.floor(i / size) / (size - 1) - 1;
      const horizon = .5 + .5 * Math.tanh(13 * (y + .21 * x - .04));
      const pane = Math.exp(-(((x + .34) / .26) ** 4 + ((y - .37) / .20) ** 4));
      const light = Math.exp(-(((x - .67) / .13) ** 2 + ((y + .42) / .91) ** 2));
      const dark = Math.exp(-(((x - .19) / .85) ** 2 + ((y + .14 + .19 * x) / .10) ** 2));
      const darkRim = Math.max(0,Math.hypot(x,y) - .76);
      const luma = Math.max(27,Math.min(250,146 + 57*horizon + 72*pane + 58*light - 87*dark - 70*darkRim));
      const offset = i * 4;
      pixels.set([luma,Math.min(255,luma + 2),Math.min(255,luma + 4),255],offset);
    }
    const matcap = new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
    matcap.colorSpace = THREE.SRGBColorSpace;
    matcap.minFilter = matcap.magFilter = THREE.LinearFilter;
    matcap.needsUpdate = true;
    silver = new THREE.MeshMatcapMaterial({matcap,color:0xf1f1f0});
    return silver;
  }

  function mesh(parent,name,geometry,material,z = 0) {
    const part = new THREE.Mesh(geometry,material);
    part.name = name;
    part.position.z = z;
    part.castShadow = part.receiveShadow = !material.transparent;
    parent.add(part);
    return part;
  }

  function roundedPoints(width,height,radius) {
    const x = width / 2 - radius;
    const y = height / 2 - radius;
    const corners = [[x,y],[-x,y],[-x,-y],[x,-y]];
    return corners.flatMap(([cx,cy],corner)=>Array.from({length:5},(_,i)=>{
      const angle = (corner + i / 4) * Math.PI / 2;
      return new THREE.Vector2(cx + radius*Math.cos(angle),cy + radius*Math.sin(angle));
    }));
  }

  function roundedPrism(width,height,radius,depth,rim = 0) {
    const shape = new THREE.Shape(roundedPoints(width,height,radius));
    if (rim) shape.holes.push(new THREE.Path(roundedPoints(width - 2*rim,height - 2*rim,radius - rim).reverse()));
    return new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:2});
  }

  function spun(points,segments = 36,sweep = Math.PI * 2) {
    return new THREE.LatheGeometry(points.map(([radius,height])=>new THREE.Vector2(radius,height)),segments,0,sweep)
      .rotateX(Math.PI / 2);
  }

  function mount(object) {
    mesh(object,'Mounting tray',roundedPrism(145,111,12,4),standMaterial(),.30);
  }

  function solidMetal() {
    const rim = [[-29,-15],[-13,-25],[17,-22],[30,-11],[31,8],[17,18],[-8,20],[-24,10]];
    const heights = [18,25,23,17,19,30,28,22];
    const cap = rim.map(([x,y],i)=>[x*.85 + 1,y*.81 - 2,heights[i]]);
    const bottom = rim.map(([x,y])=>[x*.84,y*.93,4.45]);
    const center = [2,-4,30];
    const positions = [];
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      positions.push(...bottom[i],...bottom[j],...cap[j],...bottom[i],...cap[j],...cap[i],
        ...cap[i],...cap[j],...center);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.computeVertexNormals();
    return geometry;
  }

  function sodium() {
    const object = new THREE.Group();
    object.name = 'Encased solid sodium';
    mount(object);
    solidSilver ??= new THREE.MeshStandardMaterial({color:0xc0c5c1,roughness:.31,metalness:.37,flatShading:true});
    mesh(object,'Silver-colored faceted metal fragment',solidMetal(),solidSilver);
    const walls = mesh(object,'Sealed clear case side walls',roundedPrism(128,94,10,30,2),glassMaterial(),4.4);
    walls.renderOrder = 10;
    const lid = new THREE.ShapeGeometry(new THREE.Shape(roundedPoints(128,94,10)));
    mesh(object,'Sealed clear case roof',lid,glassMaterial(),34.42).renderOrder = 11;
    mesh(object,'Case lid bevel',roundedPrism(128,94,10,2,1.6),edgeMaterial(),33.4).renderOrder = 12;
    const reflection = mesh(object,'Reflected light on closed lid',new THREE.PlaneGeometry(52,2.2),glintMaterial(),34.6);
    reflection.position.set(-20,36,34.6);
    reflection.rotation.z = .052;
    reflection.renderOrder = 13;
    return object;
  }

  function liquidSurface() {
    const form = spun([[0,1],[26,1],[34,1.7],[39,3.5],[41,6.5],[39,9],[32,11.1],[23,12.2],[11,12.9],[0,13.2]],48);
    const position = form.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i);
      const angle = Math.atan2(y,x);
      const edgeFactor = 1 + .075 * Math.cos(3*angle + .4) + .026 * Math.sin(5*angle);
      position.setXY(i,x*edgeFactor,y*.84*edgeFactor);
    }
    form.computeVertexNormals();
    return form;
  }

  function mercury() {
    const object = new THREE.Group();
    object.name = 'Metallic liquid in sealed glass';
    mount(object);
    const liquid = mesh(object,'Convex silver mercury pool',liquidSurface(),reflectiveMaterial(),6);
    liquid.position.x = -3;
    liquid.position.y = -1;
    const chamber = spun([[0,4.6],[46,4.6],[50,6.2],[53,10],[53,31],[49.8,38],[43,44],[34,49],
      [21,52],[13,56],[12,62],[10.8,66],[8.5,68],[0,69]]);
    mesh(object,'Closed fused glass ampoule',chamber,glassMaterial()).renderOrder = 10;
    const foot = spun([[47.8,5.2],[49.4,5.8],[52,8.6],[53.2,10],[52.7,11.5],[51.5,10.7]]);
    mesh(object,'Glass foot bevel',foot,edgeMaterial()).renderOrder = 11;
    const throat = spun([[12.6,58],[12.8,61],[11.5,65.4],[9,67.5],[7,67.8]],24);
    mesh(object,'Fused glass seam at the neck',throat,edgeMaterial()).renderOrder = 12;
    const stripe = spun([[51.8,13],[53.18,17],[53.18,28],[51.5,32],[50.6,35]],3,.25);
    const reflection = mesh(object,'Reflected light on the chamber',stripe,glintMaterial());
    reflection.rotation.z = -.91;
    reflection.renderOrder = 13;
    return object;
  }

  const creators = {sodium,mercury};
  function set(sample) {
    const valid = sample && Object.hasOwn(creators,sample.model) && [sample.x,sample.y,sample.z].every(Number.isFinite);
    if (!valid) {
      const changed = group.visible;
      group.visible = false;
      return changed;
    }
    const {model,x,y,z} = sample;
    const angle = Number.isFinite(sample.angle) ? -sample.angle * Math.PI / 180 : 0;
    if (!models.has(model)) {
      const object = creators[model]();
      group.add(object);
      models.set(model,object);
    }
    const next = models.get(model);
    const changed = !group.visible || next !== active || group.position.x !== x || group.position.y !== -y
      || group.position.z !== z || group.rotation.z !== angle;
    if (active !== next) {
      if (active) active.visible = false;
      active = next;
      active.visible = true;
    }
    group.visible = true;
    group.position.set(x,-y,z);
    group.rotation.z = angle;
    return changed;
  }

  function dispose() {
    group.removeFromParent();
    group.traverse(object=>object.geometry?.dispose());
    group.clear();
    models.clear();
    silver?.matcap.dispose();
    for (const material of [silver,solidSilver,fixture,glass,glint,edge]) material?.dispose();
  }

  return {group,set,dispose};
}
