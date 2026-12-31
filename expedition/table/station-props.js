// All dimensions are in table units. The props use the same Z-up world as the paper.
import {createMapTools,PropPop} from './station-flight.js?v=171';
export function createStationProps(THREE, options) {
  const {mapRect,periodicRect}=options;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const group = new THREE.Group();
  group.name = 'Table station props';
  const props = [];
  const materials = [];

  function stock(roughness, metalness = 0) {
    const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness,metalness});
    materials.push(material);
    return material;
  }

  function meshKit() {
    const positions = [], normals = [], colors = [];
    const pos = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const rotation = new THREE.Matrix4();
    const color = new THREE.Color();

    function add(geometry, hex, [x,y,z], twist = 0, weather = .08) {
      const faces = geometry.index ? geometry.toNonIndexed() : geometry;
      const points = faces.attributes.position;
      const directions = faces.attributes.normal;
      rotation.makeRotationZ(twist);
      color.set(hex);
      for (let i = 0; i < points.count; i++) {
        pos.fromBufferAttribute(points,i).applyMatrix4(rotation);
        normal.fromBufferAttribute(directions,i).transformDirection(rotation);
        const grain = .50 * Math.sin(pos.x * .39 + pos.y * .26 + pos.z * .73)
          + .29 * Math.sin(pos.x * .69 - pos.y * .17 + pos.z * .19)
          + .21 * Math.sin(pos.x * .14 + pos.y * .59 - pos.z * .48);
        const stain = 1 + grain * weather;
        positions.push(pos.x + x,pos.y + y,pos.z + z);
        normals.push(normal.x,normal.y,normal.z);
        colors.push(color.r * stain,color.g * stain,color.b * stain);
      }
      if (faces !== geometry) faces.dispose();
      geometry.dispose();
    }

    function bar(x,y,z,width,height,depth,color,angle,weather) {
      add(new THREE.BoxGeometry(width,height,depth),color,[x,y,z],angle,weather);
    }

    function disk(radius,z,depth,color,x=0,y=0,steps=36) {
      add(new THREE.CylinderGeometry(radius,radius,depth,steps).rotateX(Math.PI / 2),color,[x,y,z]);
    }

    function profile(points,color,x=0,y=0,steps=36,weather) {
      const lathe = new THREE.LatheGeometry(points.map(([r,z])=>new THREE.Vector2(r,z)),steps);
      add(lathe.rotateX(Math.PI / 2),color,[x,y,0],0,weather);
    }

    function ink(points,z,color) {
      const triangles = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y))));
      add(triangles,color,[0,0,z],0,0);
    }

    function stroke(ax,ay,bx,by,z,width,color) {
      bar((ax + bx) / 2,(ay + by) / 2,z,Math.hypot(bx - ax,by - ay),width,.11,color,
        Math.atan2(by - ay,bx - ax),0);
    }

    function build(material) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geometry.computeBoundingBox();
      return new THREE.Mesh(geometry,material);
    }

    return {add,bar,disk,profile,ink,stroke,build};
  }

  const glyphs = {
    N:[[[0,0],[0,1],[1,0],[1,1]]], E:[[[1,1],[0,1],[0,0],[1,0]],[[0,.5],[.75,.5]]],
    S:[[[1,1],[0,1],[0,.5],[1,.5],[1,0],[0,0]]], W:[[[0,1],[.2,0],[.5,.43],[.78,0],[1,1]]],
    C:[[[1,1],[.17,1],[0,.78],[0,.22],[.17,0],[1,0]]], l:[[[.48,1],[.48,0],[.72,0]]],
    a:[[[0,.56],[.22,.73],[.82,.73],[1,.54],[1,0]],[[1,.45],[.08,.45],[0,.31],[0,.13],[.15,0],[1,0]]],
    0:[[[.15,0],[.85,0],[1,.18],[1,.82],[.85,1],[.15,1],[0,.82],[0,.18],[.15,0]]],
    1:[[[.1,.78],[.50,1],[.50,0]],[[.17,0],[.82,0]]],
    2:[[[0,.79],[.17,1],[.83,1],[1,.79],[.90,.57],[0,.10],[0,0],[1,0]]],
    5:[[[1,1],[.09,1],[0,.55],[.84,.55],[1,.40],[1,.16],[.82,0],[0,0]]],
  };

  function lettering(kit,word,x,y,z,size,color,width=1.3) {
    const step = size * .67;
    for (const [i,char] of [...word].entries()) {
      for (const line of glyphs[char]) {
        for (let j = 1; j < line.length; j++) {
          const [ax,ay] = line[j-1], [bx,by] = line[j];
          const start = x + (i - word.length / 2) * step;
          kit.stroke(start + ax * step * .74,y + ay * size,start + bx * step * .74,y + by * size,z,width,color);
        }
      }
    }
  }

  function compass() {
    const kit = meshKit();
    kit.profile([[0,.45],[75,.45],[82,2.7],[87,9],[86,15],[83,21.8],[80,24],[74,24],[69,20],[69,14]],0xab804f);
    kit.profile([[85,7],[87.8,9],[87.8,12.2],[86,14.2]],0x705e3b);
    kit.profile([[83.5,20],[82.25,23],[80,25],[76,25],[73.4,23.2]],0xdcb57a);
    kit.disk(73.6,18,4,0xd8cba0);
    kit.profile([[66,20.1],[65.1,20.1],[65.1,20.55],[66,20.55]],0xa39267);
    for (let i=0;i<48;i++) {
      const angle = i * Math.PI / 24;
      const major = i % 4 === 0;
      kit.bar(Math.sin(angle)*65,Math.cos(angle)*65,20.32,major?1.65:.70,major?7.4:3.4,.13,
        major?0x53452d:0x8e7c56,-angle,0);
    }
    for (const [letter,x,y] of [['N',0,38],['E',49,-6],['S',0,-50],['W',-50,-6]]) {
      lettering(kit,letter,x,y,20.45,12,letter === 'N' ? 0x9b3d31 : 0x4c4938);
    }
    for (let i=0;i<4;i++) {
      const theta = Math.PI / 4 + i * Math.PI / 2;
      const transform = ([x,y])=>[Math.cos(theta)*x - Math.sin(theta)*y,Math.sin(theta)*x + Math.cos(theta)*y];
      kit.ink([[0,30],[-4,4],[0,-2],[4,4]].map(transform),20.45,0x8f8d71);
    }
    kit.ink([[-8,4],[11,38],[7,0],[0,-4]],21.2,0x943b32);
    kit.ink([[0,-4],[7,0],[-13,-29],[-8,4]],21.2,0x40594f);
    kit.ink([[0,0],[11,38],[2,7]],21.26,0xc36b4a);
    kit.disk(5.1,22,3.1,0xa17c48,0,0,16);
    kit.disk(2.9,23.75,.55,0xe8c585,0,0,12);
    kit.profile([[9,9.5],[9,13],[16,13],[19,11],[18,8],[12,6],[9,6]],0x9e7445,-87,-7,22);
    return kit.build(stock(.56,.28));
  }

  function ruler() {
    const kit = meshKit();
    const wood = [[-215,-23],[214,-23],[220,-17],[220,18],[214,24],[-215,24],[-220,19],[-220,-18]];
    const outline = new THREE.Shape(wood.map(([x,y])=>new THREE.Vector2(x,y)));
    kit.add(new THREE.ExtrudeGeometry(outline,{depth:6,bevelEnabled:true,bevelSegments:1,bevelSize:1.35,bevelThickness:1.35}),
      0xbe995f,[0,0,1.9],0,.17);
    kit.bar(0,-18,9.35,420,1.15,.22,0x8c683b);
    kit.bar(0,19.7,9.34,419,1.08,.2,0xe5bd7d);
    for (let n=0;n<=40;n++) {
      const x = -195 + n * 9.75;
      const long = n % 10 === 0;
      const length = long ? 14 : n % 2 === 0 ? 9.8 : 5.3;
      kit.bar(x,18.5 - length / 2,9.42,long?1.5:.88,length,.14,0x624d31,0,0);
      if (long) lettering(kit,String(n / 2),x,-7,9.44,8.7,0x624d31,.87);
    }
    kit.bar(-212,0,9.55,8.8,40,.45,0xa17947);
    kit.bar(212,0,9.55,8.8,40,.45,0xa17947);
    kit.disk(3.8,10.06,.9,0x765c3b,212,0,12);
    kit.disk(1.8,10.60,.30,0xd5b076,212,0,10);
    for (const [x,y,angle] of [[-146,-12,.12],[-64,-15,-.10],[54,-11,.08],[131,-15,-.13]]) {
      kit.bar(x,y,9.40,15,.36,.08,0x987844,angle,.07);
    }
    return kit.build(stock(.79,.05));
  }

  function saltJar() {
    const kit = meshKit();
    kit.profile([[0,.45],[44,.45],[52,1.6],[57,9],[57,64],[54,77],[45,87],[36,90],[0,90]],0xded0ac,0,0,24,.12);
    kit.profile([[56.3,19],[57.1,20],[57.1,59],[56.3,60]],0xb0a291,0,0,24);
    kit.profile([[58.1,19],[58.25,20],[58.25,59],[58.1,60]],0xc8bfb4,0,0,24,.13);
    kit.profile([[37,81],[43,84],[47,89],[47,105],[45,109],[42,111],[0,111]],0x79696f,0,0,30);
    kit.profile([[46,89],[48.9,90],[48.9,96],[46,97]],0xaf9376,0,0,30);
    kit.disk(35.5,112,2.5,0xc6b49d,0,0,30);
    kit.disk(32.0,113.50,.48,0xe0d2b8,0,0,30);
    lettering(kit,'NaCl',0,-3,113.95,13.2,0x584a52,1.6);
    for (const [x,y] of [[-4,-19],[4,-19],[0,-16],[0,-22]]) {
      kit.ink([[x-1.4,y],[x,y+1.4],[x+1.4,y],[x,y-1.4]],113.96,0x6b6160);
    }
    return kit.build(stock(.73,.06));
  }

  function loupe() {
    const kit = meshKit();
    kit.profile([[48,9],[57,8],[65,12],[67,19],[63,25],[51,25],[48,22]],0xb59060);
    kit.profile([[63,17],[68,17],[68,21],[63,24]],0x806444);
    kit.profile([[48,22],[50,25.3],[61,26],[63,23],[60,22],[49,22]],0xe1bc7b);
    kit.profile([[40,10],[45,10],[51,14],[51,20],[43,20]],0x8e7755);
    kit.bar(0,-67,13,25,31,17,0x8d704d,0,.13);
    const handle = new THREE.CylinderGeometry(11,16,77,16);
    kit.add(handle,0x745139,[0,-107,12.5],0,.19);
    kit.add(new THREE.CylinderGeometry(12.3,12.8,13,16),0xb99768,[0,-74,12.5]);
    kit.add(new THREE.CylinderGeometry(16.2,15.4,4,16),0xaa8457,[0,-147,12.5]);
    const rim = kit.build(stock(.56,.24));
    const through = new THREE.MeshStandardMaterial({color:0xaebcb0,transparent:true,opacity:.16,roughness:.33,
      depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
    materials.push(through);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(49.5,36),through);
    lens.position.z = 19;
    lens.renderOrder = 8;
    lens.name = 'Tinted glass lens';
    return {rim,lens};
  }

  function place(name,x,y,turn,mesh,extra,periodic = false) {
    const anchor = new THREE.Group();
    // Draw after opaque paper. Reject only the covered samples, preserving
    // the exposed rim, original projection, lighting and all other props.
    anchor.renderOrder = 1;
    for (const part of [mesh, extra]) if (part) {
      part.material.stencilWrite = periodic;
      part.material.stencilFunc = THREE.NotEqualStencilFunc;
      part.material.stencilRef = 1;
    }
    anchor.name = name;
    anchor.position.set(x,-y,0);
    anchor.rotation.z = turn;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    anchor.add(mesh);
    if (extra) anchor.add(extra);
    group.add(anchor);
    const box = new THREE.Box3().setFromObject(anchor);
    const world = {x:box.min.x,y:-box.max.y,width:box.max.x-box.min.x,height:box.max.y-box.min.y,elevation:box.max.z};
    anchor.userData.worldBounds = {...world};
    props.push({anchor,world,x,y,turn,periodic,heading:turn,pop:new PropPop(props.length%2?-1:1)});
    anchor.visible = false;
  }

  if (mapRect) {
    place('compass',mapRect.x + mapRect.width * .834,mapRect.y + mapRect.height + 104,-.14,compass());
    place('ruler',mapRect.x + mapRect.width * .252,mapRect.y - 82,-.105,ruler());
  }
  if (periodicRect) {
    const border = periodicRect.x + periodicRect.width;
    place('salt jar',border + 150,periodicRect.y + periodicRect.height * .28,.12,saltJar(),null,true);
    const {rim,lens} = loupe();
    place('loupe',border + 165,periodicRect.y + periodicRect.height * .56,.53,rim,lens,true);
  }

  group.visible = false;
  const tools = mapRect && options.viewport && createMapTools(THREE,options,props.filter(p=>!p.periodic));
  const box = new THREE.Box3();
  function setPose(periodic, transform, pose) {
    for (const prop of props) {
      if (prop.periodic !== periodic) continue;
      const {anchor,x,y,turn,world} = prop;
      const point = transform({x,y},pose);
      const scale = anchor.scale.x;
      anchor.position.set(point.x,-point.y,0);
      prop.heading = anchor.rotation.z = turn - pose.yaw * Math.PI / 180;
      anchor.scale.setScalar(1);
      box.setFromObject(anchor);
      Object.assign(world,{x:box.min.x,y:-box.max.y,width:box.max.x-box.min.x,
        height:box.max.y-box.min.y,elevation:box.max.z});
      anchor.scale.setScalar(scale);
    }
  }

  function update(rect, mapProgress, now, periodicExpanded=true) {
    let changed = tools?.update(mapProgress,now) ?? false;
    let visible = false;
    for (const prop of props) {
      const {anchor,world,periodic,pop} = prop;
      if(periodic||!tools){
        if(pop.update(periodic?periodicExpanded:mapProgress===1,now,motion.matches))changed=true;
        if(pop.sim)options.invalidate();
        anchor.position.z=pop.lift;
        anchor.rotation.z=prop.heading+pop.spin;
      }
      const scale = pop.scale;
      const bounds = anchor.userData.worldBounds;
      if(periodic || !tools)Object.assign(bounds,{x:anchor.position.x+(world.x-anchor.position.x)*scale,
        y:-anchor.position.y+(world.y+anchor.position.y)*scale,
        width:world.width*scale,height:world.height*scale,elevation:world.elevation*scale+pop.lift});
      const show = Boolean(scale > .001 && rect && rect.x < bounds.x + bounds.width && rect.x + rect.width > bounds.x
        && rect.y < bounds.y + bounds.height && rect.y + rect.height > bounds.y);
      if (anchor.visible !== show || show && anchor.scale.x !== scale) changed = true;
      anchor.visible = show;
      anchor.scale.setScalar(scale);
      visible ||= show;
    }
    group.visible = visible;
    return changed;
  }

  function dispose() {
    tools?.dispose();
    group.removeFromParent();
    group.traverse(object => object.geometry?.dispose());
    for (const material of materials) material.dispose();
  }

  return {group,update,dispose,solids:tools?.solids,markDirty:()=>tools?.markDirty(),
    setPeriodicPose:(station,pose)=>setPose(true,station.point,pose),
    setMapPose:(map,pose)=>tools?tools.setPose(map,pose):setPose(false,map.fromBase,pose)};
}
