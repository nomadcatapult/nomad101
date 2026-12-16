import * as THREE from '../card-3d/vendor/three.module.min.js';
export function makePeriodicCrystal(radius) {
  const shade = [0x435e55,0x688775,0xa7b89b,0x7c9b82,0x536f65,0x30483e];
  const ring = x => shade.map((_,i) => {
    const a = i * Math.PI / 3;
    return [x,-radius*Math.cos(a),radius*Math.sin(a)];
  });
  const left = ring(-22), right = ring(22);
  const positions = [], colors = [];
  const color = new THREE.Color();
  function face(a,b,c,tint,light = 1) {
    positions.push(...a,...b,...c);
    color.setHex(tint).multiplyScalar(light);
    for (let point = 0; point < 3; point++) colors.push(color.r,color.g,color.b);
  }
  for (const [i,tint] of shade.entries()) {
    const next = (i+1) % shade.length;
    face(left[i],right[i],right[next],tint);
    face(left[i],right[next],left[next],tint);
    face([-41,0,0],left[i],left[next],tint,.85);
    face([41,0,0],right[next],right[i],tint,1.12);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
}

