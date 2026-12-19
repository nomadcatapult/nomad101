import { makeBoard, updateBoardNormals } from './card-geometry.js?v=2.0.17';

// One temporary mesh while loaded. Reuse the exact top triangles for the foil,
// including near the rounded rim. Keep the flat print and its UVs untouched.
export function createCardFlex(THREE, board, foil, shape) {
  const flat = board.geometry, plane = foil.geometry, y = foil.position.y;
  let rest, last, clipped = false;
  function prepare() {
    const g = board.geometry = makeBoard(THREE, {...shape,rings:8});
    rest = g.attributes.position.array.slice();
    const overlay = foil.geometry = new THREE.BufferGeometry();
    const count = g.groups[0].count;
    overlay.setIndex(new THREE.BufferAttribute(g.index.array.slice(0,count),1));
    let n = 0;
    for (const index of overlay.index.array) n = Math.max(n,index+1);
    const xyz = new Float32Array(n*3), uv = new Float32Array(n*2);
    for (let i=0;i<n;i++) {
      xyz[i*3] = rest[i*3];
      xyz[i*3+1] = rest[i*3+1]-y;
      uv[i*2] = .5+xyz[i*3]/plane.parameters.width;
      uv[i*2+1] = .5+xyz[i*3+1]/plane.parameters.height;
    }
    overlay.setAttribute('position',new THREE.BufferAttribute(xyz,3));
    overlay.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    if (clipped) return;
    clipped = true;
    // Clip before scrolling the glint texture.
    foil.material.tableEffect = {kind:'foil'};
    if (foil.material.isNodeMaterial) return;
    foil.material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 cropUV;\n'+shader.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\n cropUV = uv;');
      shader.fragmentShader = 'varying vec2 cropUV;\n'+shader.fragmentShader.replace('#include <map_fragment>',
        'if(any(greaterThan(abs(cropUV-.5),vec2(.50001)))) discard;\n#include <map_fragment>');
    };
    foil.material.needsUpdate = true;
  }
  return (load,depth) => {
    if (!load) {
      if (!rest) return false;
      board.geometry.dispose();
      foil.geometry.dispose();
      board.geometry = flat;
      foil.geometry = plane;
      rest = last = undefined;
      return true;
    }
    if (last?.load === load && last.depth === depth) return false;
    if (!rest) prepare();
    last = {load,depth};
    const {x,y,height,radius} = load;
    const p=board.geometry.attributes.position, q=foil.geometry.attributes.position;
    for (let i=0;i<p.count;i++) {
      const dx=rest[3*i]-x, dy=rest[3*i+1]+y;
      const w=Math.max(0,1-(dx*dx+dy*dy)/(radius*radius));
      const dz=height*w*w*w;
      p.setZ(i,rest[i*3+2]+dz/depth);
      if (i<q.count) q.setZ(i,dz);
    }
    p.needsUpdate = q.needsUpdate = true;
    updateBoardNormals(board.geometry);
    return true;
  };
}
