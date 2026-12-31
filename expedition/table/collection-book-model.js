import { create as createLeaves } from './collection-book-leaves.js?v=104';

/* A hollow-back, cloth-bound field album. Distances are millimetres; Z is up.
 Built in the open pose. The front case rotates around its Y-axis shoulder. */
export function create(T, materials, brassEnvironment) {
  const {strapLength, studT, capProfile, socketProfile, tonguePath:closurePath, tongueRelease, tonguePly,
    frontCasePose} = globalThis.NomadCollectionBookLayout;
  const root = new T.Group();
  root.name = 'Field collection journal';
  const W = 141, H = 100, axisZ = 13.4, skinZ = 0.8, radius = axisZ - skinZ;
  const frontPivot = new T.Group(), front = new T.Group(), back = new T.Group();
  root.add(back, frontPivot);
  frontPivot.add(front);
  front.position.z = -axisZ;
  frontPivot.position.z = axisZ;
  root.position.z = 1.95;
  const {sin, cos, PI, max, min} = Math;
  const clamp = (t, a = 0, b = 1) => min(b, max(a, t));
  const ease = t => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  const v3 = (x, y, z) => new T.Vector3(x, y, z);
  const mat = (color, more = {}) => new T.MeshStandardMaterial({color, roughness:.88, ...more});
  function twoSided(source) {
    const result = source.clone();
    result.side = T.DoubleSide;
    return result;
  }
  const canvasMat = twoSided(materials.spine);
  const shoulderMat = twoSided(materials.shoulder || materials.spine);
  const beltMat = twoSided(materials.webbing);
  const selvedge = twoSided(materials.webbing);
  selvedge.color.multiplyScalar(.69);
  const strapStamp = .745;
  const strapStampState = {value:new T.Vector2()};
  const strapMat = twoSided(beltMat);
  strapMat.color.multiply(new T.Color(0xecc7a7));
  strapMat.normalScale.multiplyScalar(.66);
  strapMat.roughness = .9;
  strapMat.tableEffect = {kind:'strap', strapStampState, center:strapStamp * strapLength};
  strapMat.customProgramCacheKey = () => 'collection-book-strap-stamp';
  strapMat.onBeforeCompile = shader => {
    shader.uniforms.strapStampState = strapStampState;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float strapFace;\nvarying float vStrapFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrapFace = strapFace;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 strapStampState;
        varying float vStrapFace;
        float strapArrow(vec2 p) {
          float tail = max(abs(p.x - 1.0) - 3.6, abs(p.y) - .76);
          float head = max(p.x + .8, abs(p.y) - (p.x + 4.6) * .75);
          return min(tail, head);
        }
        vec3 strapRelief(vec3 n, float rise) {
          vec3 along = dFdx(-vViewPosition), across = dFdy(-vViewPosition);
          vec3 dx = cross(across, n), dy = cross(n, along);
          float facing = dot(along, dx);
          vec3 slope = sign(facing) * (dFdx(rise)*dx + dFdy(rise)*dy);
          return normalize(max(abs(facing), 1e-6)*n - slope);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 strapLocal = vec2(vNormalMapUv.x * 145.0 - ${(strapStamp * strapLength).toFixed(5)}, (vNormalMapUv.y - .5) * 19.3);
        float strapInside = strapStampState.x * smoothstep(.83, 1.0, vStrapFace);
        float strapShape = strapArrow(strapLocal);
        float strapAA = max(fwidth(strapShape), .18);
        float strapInk = (1.0 - smoothstep(-strapAA, strapAA, strapShape)) * strapInside;
        diffuseColor.rgb *= 1.0 - strapInk * mix(.36, .49, strapStampState.y);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float strapRise = -.24 * strapInside * (1.0 - smoothstep(-.48, .24, strapShape));
        normal = strapRelief(normal, strapRise);`);
  };
  const hemCord = mat(0x676044);
  const lineCord = mat(0x5a523c);
  const headCloth = mat(0x534733);
  const innerGutter = twoSided(materials.liner);
  innerGutter.color.multiplyScalar(.76);
  const hideInMotion = [];
  const showInMotion = [];
  function part(parent, name, geometry, material) {
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  // All parametric patches keep their topology and UVs throughout opening.
  function patch(parent, name, nu, nv, material, evaluator, uv, movingSurface = false) {
    const geom = new T.BufferGeometry();
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
    const tex = [], ix = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      tex.push(...(uv ? uv(i / nu, j / nv) : [i / nu, j / nv]));
      if (j < nv && i < nu) {
        const k = j * (nu + 1) + i;
        ix.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1);
      }
    }
    geom.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(movingSurface ? T.DynamicDrawUsage : T.StaticDrawUsage));
    geom.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
    geom.setIndex(ix);
    const mesh = part(parent, name, geom, material);
    function redraw() {
      let k = 0;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const p = evaluator(i / nu, j / nv);
        pos[k++] = p.x; pos[k++] = p.y; pos[k++] = p.z;
      }
      geom.attributes.position.needsUpdate = true;
      geom.computeVertexNormals();
    }
    redraw();
    if (movingSurface) geom.boundingSphere = new T.Sphere(new T.Vector3(40, 0, 20), 205);
    return {mesh, redraw};
  }
  // Asymmetrical corners: the turning edge has a wider roll than the joint.
  function outline(inset, detail = 14, span = 28) {
    const out = [];
    const corners = [[3.8, -H+3.8, 3.8, PI], [W-7.6,-H+7.6,7.6,-PI/2],
      [W-6.8,H-6.8,6.8,0], [3.4,H-3.4,3.4,PI/2]];
    corners.forEach(([x,y,r,start], j) => {
      const next = corners[(j+1)%4];
      for (let i=0;i<=detail;i++) {
        const a = start + i / detail * PI/2;
        out.push([x + (r-inset)*cos(a), y + (r-inset)*sin(a)]);
      }
      const p=out[out.length-1];
      const q=[next[0]+(next[2]-inset)*cos(next[3]),next[1]+(next[2]-inset)*sin(next[3])];
      for(let i=1;i<span;i++) out.push([mix(p[0],q[0],i/span),mix(p[1],q[1],i/span)]);
    });
    return out;
  }
  function casing(parent, sign, isFront) {
    const unsigned = new T.Group();
    unsigned.scale.x = sign;
    parent.add(unsigned);
    const rings = [[1.47,.8],[.75,.92],[.25,1.25],[.04,1.75],[0,2.5],[.14,3.28],[.61,3.88],[1.25,4.18]];
    const surface = [materials.coverEdge,isFront?materials.cover:materials.coverEdge,materials.coverEdge];
    hideInMotion.push(part(unsigned,'Rolled cloth case',caseShape(rings,14,28),surface));
    showInMotion.push(part(unsigned,'Turning cloth case',caseShape(rings,7,10),surface));
    // A continuous bookcloth turn-in runs over both short ends of each board.
    const endProfile = [
      [-96,4.39],[-98.8,4.38],[-99.8,4.01],[-100.15,3.53],[-100.4,2.45],
      [-100.35,1.42],[-100.04,.9],[-99.53,.49],[-98.9,.38],[-98,.37],
      [98,.37],[98.9,.38],[99.53,.49],[100.04,.9],[100.35,1.42],
      [100.4,2.45],[100.15,3.53],[99.8,4.01],[98.8,4.38],[96,4.39]
    ];
    const width=isFront?14.8:15.4;
    patch(unsigned,'Wide bookcloth shoulder and turn-ins',endProfile.length-1,18,shoulderMat,(u,v)=>{
      const [y,z] = endProfile[Math.round(u*(endProfile.length-1))];
      const x = width*v+.08*sin(y*.08)*v;
      const raised = .23*sin(PI*v)**.55 + .19*Math.exp(-(((v-.94)/.036)**2));
      return v3(x,y,z+(z>3.5?raised:-raised));
    },(u,v)=>[(endProfile[Math.round(u*(endProfile.length-1))][0]+100)/200,v]);
    hideInMotion.push(stitchLine(unsigned, width-.88, -98.7, 98.7, -.015, .18, lineCord));
    hideInMotion.push(edgeWear(unsigned,isFront?19:73));
  }
  function caseShape(rings, curves, lines) {
    const verts=[],tex=[],ids=[],geom=new T.BufferGeometry();
    for (const [inset,z] of rings) {
      for (const [x,y] of outline(inset,curves,lines)) {
        const warp = .075*sin(.07*y+.03*x) + .045*sin(.13*x+.021*y);
        verts.push(x,y,z+warp);
        tex.push(x/W,y/(2*H)+.5);
      }
    }
    const n=verts.length/(3*rings.length);
    for(let j=0;j<rings.length-1;j++) for(let i=0;i<n;i++) {
      const a=j*n+i,b=j*n+(i+1)%n;
      ids.push(a,b,b+n,a,b+n,a+n);
    }
    geom.addGroup(0,ids.length,0);
    for (const bottom of [true,false]) {
      const mid=verts.length/3, k=bottom?0:(rings.length-1)*n, start=ids.length;
      verts.push(W/2,0,bottom?.8:4.18);
      tex.push(.5,.5);
      for(let i=0;i<n;i++){
        const a=k+i,b=k+(i+1)%n;
        ids.push(mid,bottom?b:a,bottom?a:b);
      }
      geom.addGroup(start,ids.length-start,bottom?1:2);
    }
    geom.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
    geom.setIndex(ids);
    geom.computeVertexNormals();
    return geom;
  }
  function stitchLine(parent,x,ya,yb,z,r,material) {
    const positions=[], indices=[];
    const count=Math.floor((yb-ya)/2.32);
    for(let j=0;j<count;j++) {
      const y=mix(ya,yb,j/count), len=1.06+.23*sin(j*3.7);
      const bias=.09*sin(j*2.1)+.05*sin(j*.56);
      for(let i=0;i<=3;i++) {
        const u=i/3, sx=x+bias+.16*(u-.5), sy=y+len*u;
        const rad=r*(.25+.75*sin(PI*u));
        const k=positions.length/3;
        positions.push(sx-rad,sy,z,sx,sy,z-rad*.65,sx+rad,sy,z);
        if(i)indices.push(k-3,k-2,k,k,k-2,k+1,k-2,k-1,k+1,k+1,k-1,k+2);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setIndex(indices);g.computeVertexNormals();
    return part(parent,'Recessed shoulder stitching',g,twoSided(material));
  }
  function edgeWear(parent,seed) {
    const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
    const vertices=[], colors=[];
    for (let i=0;i<330;i++) {
      const upper=rand()>.52, fore=rand()>.45;
      let x,y;
      if(fore) { x=W-.32-rand()*1.05; y=(rand()*2-1)*(H-8); }
      else {x=23+rand()*(W-32);y=(upper?1:-1)*(H-.4-rand());}
      const length=.18+rand()**2*1.5, thickness=.09+.19*rand();
      const z=.77+.05*sin(x*.08+y*.06);
      const c=new T.Color().setRGB(.20+rand()*.14,.148+rand()*.07,.082+rand()*.045);
      vertices.push(x,y,z,x+(fore?thickness:length),y+(fore?length:thickness),z,x-thickness,y+thickness,z-.08);
      for(let j=0;j<3;j++)colors.push(c.r,c.g,c.b);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();return part(parent,'Exposed cloth fibres at fore-edge',g,mat(0xffffff,{vertexColors:true,side:T.DoubleSide}));
  }
  casing(back,1,false);
  casing(front,-1,true);
  const pages=createLeaves(T, materials);
  back.add(pages.right);
  front.add(pages.left);
  hideInMotion.push(...pages.changingDetail.rest);
  showInMotion.push(...pages.changingDetail.motion);
  // Within the spread the pocket backs keep a little air between the leaves.
  // Beyond the pockets, the free ends settle against each other when closed.
  const paperCuts=[];
  for (const object of [...pages.changingDetail.rest,...pages.changingDetail.motion]) {
    if(!['curved-ivory-endpaper','layered-cut-edges','pasted-spine-guard','turning-ivory-endpaper','turning-cut-edges'].includes(object.name)) continue;
    const geom=object.geometry,pos=geom.attributes.position;
    const rest=new Float32Array(pos.count), flex=new Float32Array(pos.count);
    for(let i=0;i<pos.count;i++){
      const x=Math.abs(pos.getX(i)),y=Math.abs(pos.getY(i)),z=pos.getZ(i);
      rest[i]=z;
      const end=ease(clamp((y-81)/14));
      const fore=ease(clamp((x-132.3)/4.8));
      const level=clamp((z-4.32)/6.66,0,1);
      const shoulder=ease(clamp((x-2.8)/8));
      flex[i]=max(end,fore)*shoulder*level**1.75*(13.35-max(10.95,z));
    }
    const normal = geom.attributes.normal;
    paperCuts.push({object,geom,pos,rest,flex,normal,endNormals:[normal.array.slice()]});
  }
  function settlePages(closed) {
    for(const {object,geom,pos,rest,flex,normal,endNormals} of paperCuts){
      if (!object.visible) continue;
      for(let i=0;i<pos.count;i++)pos.array[i*3+2]=rest[i]+closed*flex[i];
      pos.needsUpdate=true;
      const settled = endNormals[closed];
      if (settled) {
        normal.array.set(settled);
        normal.needsUpdate = true;
      } else {
        geom.computeVertexNormals();
        if (closed === 1) endNormals[1] = normal.array.slice();
      }
    }
  }
  let phi = PI, shift = 0, release = 0, opening = 0;
  const delicateMotion = [];
  const coarseMotion = [];
  const commonMotion = [];
  function hinge(s,r) {
    const a=phi*s;
    return {x: -r*sin(a)+shift*s, z:axisZ-r*cos(a)};
  }
  function bendPiece(name,nv,material,sample,uv) {
    const surface=patch(root,name,32,nv,material,sample,uv,true);
    hideInMotion.push(surface.mesh);
    delicateMotion.push(surface.redraw);
    if (name !== 'Convex flexible spine' && name !== 'Hollow case lining' && name !== 'Linen gutter between the two pastedowns') return;
    const coarse = patch(root,name + ' during motion',14,Math.max(2,Math.floor(nv / 3)),material,sample,uv,true);
    showInMotion.push(coarse.mesh);
    coarseMotion.push(coarse.redraw);
  }
  const spineRadius=radius+.46;
  for(const outside of [true,false]) {
    bendPiece(outside?'Convex flexible spine':'Hollow case lining',12,outside?canvasMat:twoSided(headCloth),(s,v)=>{
      const p=hinge(s,outside?spineRadius:spineRadius-1.24);
      return v3(p.x,(v*2-1)*(outside?100.27:99.88),p.z);
    },(s,v)=>[v,s]);
  }
  for(const end of [-1,1]) {
    bendPiece('Turned lip of hollow spine',4,canvasMat,(s,v)=>{
      const p=hinge(s,spineRadius-1.24*v);
      return v3(p.x,end*(100.27+.24*sin(PI*v)-.39*v),p.z);
    },(s,v)=>[s,v]);
    // Endband enclosing the sewn text block, with the hollow case outside it.
    bendPiece('Raised linen endband',8,twoSided(hemCord),(s,v)=>{
      const a=PI*2*v, p=hinge(s,8.8+.72*cos(a));
      return v3(p.x,end*(96.1+.77*sin(a)),p.z);
    });
    const thread=mat(0x9b8462,{side:T.DoubleSide});
    const bands=patch(root,'Alternating plies of the headband',79,4,thread,(u,v)=>{
      const k=Math.round(79*u),s=(Math.floor(k/2)*2+(k%2)*.68+v*.56)/80;
      const a=.17*PI+1.06*PI*v, p=hinge(s,8.8+.76*cos(a));
      return v3(p.x,end*(96.1+.81*sin(a)),p.z);
    }, undefined, true);
    // Only the faces attributed to the lighter strand are visible.
    const stripeIndices=[],idx=bands.mesh.geometry.index.array;
    for(let j=0;j<4;j++) for(let i=0;i<79;i+=2){
      const offset=(j*79+i)*6;
      for(let k=0;k<6;k++)stripeIndices.push(idx[offset+k]);
    }
    bands.mesh.geometry.setIndex(stripeIndices);
    hideInMotion.push(bands.mesh);
    delicateMotion.push(bands.redraw);
  }
  bendPiece('Linen backing of sewn sections',8,twoSided(headCloth),(s,v)=>{
    const p=hinge(s,8.77);
    return v3(p.x,(v*2-1)*96.15,p.z);
  },(s,v)=>[v,s]);
  for(const end of [-1,1]){
    const folded=mat(0xa38a61,{side:T.DoubleSide});
    bendPiece('End of folded signatures inside hollow back',7,folded,(s,v)=>{
      const r=mix(1.83,8.78,v);
      const p=hinge(s,r);
      return v3(p.x,end*(95.96+.13*cos(PI*18*s)+.06*sin(v*4+s*23)),p.z);
    });
  }
  bendPiece('Linen gutter between the two pastedowns',12,innerGutter,(s,v)=>{
    const p=hinge(s,axisZ-11.45);
    const lx=3.35*(1-2*s),a=phi*s;
    // The cloth lining folds inward at the joint as the book closes.
    const dip=sin(PI*s)*(1.1+.9*opening);
    return v3(p.x+lx*cos(a)+dip*sin(a), (v*2-1)*95.64, p.z-lx*sin(a)-dip*cos(a));
  },(s,v)=>[s,v]);

  // The long band follows both boards and the changing spine. The short end
  // unwraps from the rear board. Fixed arc lengths keep its free tip from stretching.
  let strapY=-6.3, strapOffset=0;
  function faceBandZ(x) { return .17-.46*(1-ease(clamp((x-14.8)/3))); }
  function frontPoint(x,z) {
    return {x:shift-x*cos(phi)+(z-axisZ)*sin(phi), z:axisZ+x*sin(phi)+(z-axisZ)*cos(phi)};
  }
  function longPath(t) {
    let p, nx, nz;
    const rear=.427,round=.151;
    if(t<rear){
      const x=117*(1-t/rear);
      p={x,z:faceBandZ(x)};nx=0;nz=-1;
    }else if(t<=rear+round){
      const s=(t-rear)/round,a=phi*s;
      p=hinge(s,axisZ-faceBandZ(0));
      nx=-sin(a);nz=-cos(a);
    }else{
      const x=113*(t-rear-round)/(1-rear-round);
      p=frontPoint(x,faceBandZ(x));nx=-sin(phi);nz=-cos(phi);
    }
    return {...p,nx,nz,y:strapY+.39*sin(PI*t)+.33*sin(2*PI*t),width:17.1+.19*cos(t*19)};
  }
  let gripProgress = 0;
  let bookProgress = 0;
  const gripFine = [], gripCoarse = [], gripShared = [];
  function tonguePath(t) {
    const p=closurePath(t,release,gripProgress);
    p.y+=strapOffset;
    return p;
  }
  function ribbon(name,path,tess,length,reinforcement=()=>0,stamp=false) {
    // Section goes around the rounded selvages and returns along the reverse face.
    const profile=[[-1,-.29],[-1.005,.06],[-.983,.41],[-.93,.57],[-.84,.55],
      [-.7,.58],[-.43,.64],[0,.72],[.43,.64],[.7,.58],[.84,.55],[.93,.57],[.983,.41],
      [1.005,.06],[1,-.29],[.97,-.48],[.86,-.51],[0,-.53],[-.86,-.51],[-.97,-.48],[-1,-.29]];
    const fabric=[stamp ? strapMat : beltMat,selvedge];
    const ribbonPoint=(p,q,h)=>v3(p.x+p.nx*h,p.y+q*p.width*.5,p.z+p.nz*h);
    const samples = [];
    function sample(u) {
      const index = Math.round(u * tess);
      return samples[index] ?? (samples[index] = path(u));
    }
    const surface=patch(root,name,tess,profile.length-1,fabric,(u,v)=>{
      const [q,h]=profile[Math.round(v*(profile.length-1))];
      return ribbonPoint(sample(u),q,h+reinforcement(u)*clamp((h+.48)/1.03));
    },(u,v)=>[u*length/145,1-(profile[Math.round(v*(profile.length-1))][0]+1)/2],true);
    const row=tess*6;
    surface.mesh.geometry.addGroup(0,2*row,1);
    surface.mesh.geometry.addGroup(2*row,11*row,0);
    if (stamp) {
      surface.mesh.geometry.addGroup(13*row,2*row,1);
      surface.mesh.geometry.addGroup(15*row,4*row,0);
      surface.mesh.geometry.addGroup(19*row,row,1);
    } else surface.mesh.geometry.addGroup(13*row,(profile.length-14)*row,1);
    hideInMotion.push(surface.mesh);
    const redrawSurface = () => {
      samples.length = 0;
      surface.redraw();
    };
    delicateMotion.push(redrawSurface);
    const compactProfile = [0,2,3,7,11,12,14,16,17,18,20].map(index => profile[index]);
    const compactTess = Math.round(tess * .46);
    const sampled = [];
    const coarse = patch(root,name + ' during motion',compactTess,compactProfile.length-1,fabric[0],(u,v)=>{
      const [q,h] = compactProfile[Math.round(v*(compactProfile.length-1))];
      const index = Math.round(u * compactTess);
      const center = sampled[index] ?? (sampled[index] = path(u));
      return ribbonPoint(center,q,h+reinforcement(u)*clamp((h+.48)/1.03));
    },(u,v)=>[u*length/145,1-(compactProfile[Math.round(v*(compactProfile.length-1))][0]+1)/2],true);
    showInMotion.push(coarse.mesh);
    const redrawCoarse = () => {
      sampled.length = 0;
      coarse.redraw();
    };
    coarseMotion.push(redrawCoarse);
    if (stamp) {
      function attachStampSide(mesh, rows, columns) {
        const face = rows.flatMap(([,height]) => Array(columns + 1).fill(height < -.46 ? 1 : 0));
        mesh.geometry.setAttribute('strapFace', new T.Float32BufferAttribute(face,1));
      }
      attachStampSide(surface.mesh,profile,tess);
      attachStampSide(coarse.mesh,compactProfile,compactTess);
      gripFine.push(redrawSurface);
      gripCoarse.push(redrawCoarse);
    }
    for(const end of [0,1]){
      const cap=patch(root,'Cut end of woven tape',8,1,selvedge,(u,v)=>{
        return ribbonPoint(path(end),u*2-1,mix(-.48,.52+reinforcement(end)+.16*sin(PI*u),v));
      }, undefined, true);
      commonMotion.push(cap.redraw);
      if (stamp) gripShared.push(cap.redraw);
    }
    return ribbonPoint;
  }
  ribbon('Binding tape around the case',longPath,84,267);
  const ribbonPoint=ribbon('Doubled snap tongue folded around the fore-edge',tonguePath,54,strapLength,tonguePly,true);
  // A scant line of thread set into the turned perimeter of the closure tongue.
  for(const side of [-1,1]) {
    const count=16;
    const stitches=patch(root,'Stitches in the snap tongue',count*2-1,3,twoSided(hemCord),(u,v)=>{
      const i=Math.round(u*(count*2-1));
      const t=.584+(Math.floor(i/2)+.53*(i%2))/(count-.04)*.398;
      const p=tonguePath(t);
      return ribbonPoint(p,(.83+.025*cos(PI*v))*side,.61+tonguePly(t)+.15*sin(PI*v));
    }, undefined, true);
    const picked=[],idx=stitches.mesh.geometry.index.array;
    for(let j=0;j<3;j++)for(let i=0;i<count*2-1;i+=2){
      const offset=(j*(count*2-1)+i)*6;
      for(let k=0;k<6;k++)picked.push(idx[offset+k]);
    }
    stitches.mesh.geometry.setIndex(picked);
    hideInMotion.push(stitches.mesh);
    delicateMotion.push(stitches.redraw);
    gripFine.push(stitches.redraw);
  }
  // A quiet studio reflection gives the domed brass a readable bevel even
  // when the host scene uses only direct lighting.
  function metalReflection(){
    const c=document.createElement('canvas');c.width=256;c.height=128;
    const g=c.getContext('2d'), p=g.createLinearGradient(0,0,0,128);
    p.addColorStop(0,'#cfbf9e');p.addColorStop(.37,'#aaa899');p.addColorStop(.52,'#38342b');
    p.addColorStop(.78,'#61573e');p.addColorStop(1,'#918676');
    g.fillStyle=p;g.fillRect(0,0,256,128);
    const glint=g.createRadialGradient(64,30,3,64,30,40);
    glint.addColorStop(0,'#fff9e5');glint.addColorStop(.65,'#e3ddca');glint.addColorStop(1,'rgba(235,225,210,0)');
    g.fillStyle=glint;g.fillRect(0,0,135,82);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.mapping=T.EquirectangularReflectionMapping;
    return tex;
  }
  const env=brassEnvironment === undefined ? metalReflection() : brassEnvironment;
  // Keep a warm diffuse base and a direct specular highlight without a cubemap.
  const brass=mat(0xc59b66,{metalness:env?.isTexture ? .80 : .42,roughness:env?.isTexture ? .39 : .32,envMap:env,envMapIntensity:.78,vertexColors:true,side:T.DoubleSide});
  const socket=mat(0x9c8050,{metalness:env?.isTexture ? .7 : .38,roughness:.43,envMap:env,envMapIntensity:.72,vertexColors:true,side:T.DoubleSide});
  function turned(parent,name,profile,alloy){
    const geom=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),40);
    const pos=geom.attributes.position, colors=[];
    for(let k=0;k<pos.count;k++){
      const x=pos.getX(k), y=pos.getY(k), z=pos.getZ(k);
      const spots=(sin(x*5.2+cos(z*7))+cos(z*2.3-sin(y*2))+sin(x*.8+z*.4))/3;
      const tarnish=.79+.17*spots+.035*sin(z*22+x*31);
      colors.push(tarnish,min(1,tarnish*.975+.02*sin(z)),tarnish*(.94-.055*spots));
    }
    geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geom.rotateX(PI/2);
    return part(parent,name,geom,alloy);
  }
  const button=new T.Group();
  root.add(button);
  const cap=turned(button,'Rolled rim and shallow brass dome',capProfile,brass);
  cap.position.z=tonguePly(.877);
  turned(button,'Recessed female socket',socketProfile,socket);
  const stud=new T.Group();front.add(stud);
  const contact=tonguePath(studT);
  stud.position.set(-contact.x,contact.y,faceBandZ(contact.x));
  stud.rotation.x=PI;
  turned(stud,'Male snap on the long tape',[
    [.05,.55],[3.92,.55],[4.20,.75],[4.18,.83],[3.84,.93],[1.88,.94],
    [1.53,1.10],[1.63,1.42],[1.9,1.51],[1.88,1.69],[1.50,1.84],[.1,1.86]
  ],socket);
  const pocketsByPage = [...pages.left.children,...pages.right.children].filter(item => item.userData.pocketDetail);
  let lastSettle=-1;
  let reducedDetail;
  let pocketsVisible;
  function alignSnap() {
    const p=tonguePath(studT);
    button.position.set(p.x,p.y,p.z);
    button.rotation.y=Math.atan2(p.nx,p.nz);
  }
  function setOpen(value, animating = false, pull = 0) {
    const t=clamp(Number(value)||0);
    if (t === bookProgress && reducedDetail === animating) return;
    bookProgress = t;
    if (t < .999) {
      gripProgress = pull;
      strapStampState.value.y = 0;
    }
    strapStampState.value.x = ease(clamp((t-.91)/.08));
    if (reducedDetail !== animating) {
      reducedDetail = animating;
      for (const mesh of hideInMotion) mesh.visible = !animating;
      for (const mesh of showInMotion) mesh.visible = animating;
      lastSettle = -1;
    }
    release=tongueRelease(t);
    const casePose = frontCasePose(t);
    ({opening, shift} = casePose);
    phi = casePose.angle;
    const settle=1-ease(clamp(opening/.35));
    if(settle!==lastSettle){settlePages(settle);lastSettle=settle;}
    frontPivot.position.x=shift;
    frontPivot.rotation.y=phi;
    for(const redraw of animating ? coarseMotion : delicateMotion) redraw();
    for(const redraw of commonMotion) redraw();
    alignSnap();
    const showInserts = t <= .10 ? 0 : animating ? 1 : 2;
    if (showInserts !== pocketsVisible) {
      pocketsVisible = showInserts;
      for (const item of pocketsByPage) item.visible = showInserts === item.userData.pocketDetail;
    }
  }
  function setStrapGrip({progress = 0, highlighted = false} = {}) {
    const next = bookProgress >= .999 ? clamp(Number(progress) || 0) : 0;
    const glow = bookProgress >= .999 && highlighted ? 1 : 0;
    if (next === gripProgress && glow === strapStampState.value.y) return false;
    strapStampState.value.y = glow;
    if (next !== gripProgress) {
      gripProgress = next;
      for (const redraw of reducedDetail ? gripCoarse : gripFine) redraw();
      for (const redraw of gripShared) redraw();
      alignSnap();
    }
    return true;
  }
  function strapGripPoint(claspCenter = false) {
    if(bookProgress<=.12) return claspCenter
      ? ribbonPoint(tonguePath(studT),0,tonguePly(studT)+capProfile.at(-1)[1])
      : ribbonPoint(tonguePath(.965),0,1.4);
    // The painted arrow and brass socket are both affordances on the loose end.
    return bookProgress >= .999 ? ribbonPoint(tonguePath((strapStamp+studT)/2), 0, -.53) : undefined;
  }
  function setBinding(binding) {
    const {strap,spine,offset} = binding;
    materials.cover.userData.setEdition?.(binding);
    beltMat.color.set(strap);
    strapMat.color.set(strap);
    selvedge.color.set(strap).multiplyScalar(.65);
    canvasMat.color.set(spine);
    shoulderMat.color.set(spine);
    if(strapOffset===offset)return;
    strapOffset=offset;
    strapY=-6.3+offset;
    stud.position.y=contact.y+offset;
    const coarse=reducedDetail;
    reducedDetail=undefined;
    setOpen(bookProgress,coarse,gripProgress);
  }
  setOpen(0);
  return {root,setOpen,setBinding,setStrapGrip,strapGripPoint,slots:pages.slots};
}
