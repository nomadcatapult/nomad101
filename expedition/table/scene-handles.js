import { createToolPicker } from './scene-pick.js?v=130d';

// The bracket, scale axis and curved guide live on the leaf's support plane.
// The model tool owns the dimensions, paths, touch guide and gesture logic.
const colors = {
  selected:[0xffbc38,0xfff9c0,0x633305],
  scale:[0xdb8aff,0xfff0ff,0x521078],
  rotate:[0x00ccc7,0xc1feff,0x04454a],
  minimum:[0xff4c20,0xffdfc9,0x8d1a0d],
};
const names=['nw','ne','se','sw'];

function guidePaths(commands,center) {
  const paths=[];
  let points;
  for(const [key,x,y,u,v] of commands) {
    if(key==='M')paths.push(points=[]);
    if(key==='Q') {
      const [a,b]=points.at(-1);
      for(let i=1;i<=12;i++){
        const t=i/12,r=1-t;
        points.push([r*r*a+2*r*t*x+t*t*u,r*r*b+2*r*t*y+t*t*v]);
      }
    } else points.push([x,key==='H'?points.at(-1)[1]:y]);
  }
  return paths.map(path=>path.map(([x,y])=>[x-center,y]));
}

// The central stroke and bevel are solid and pickable. The outer glow has
// its own depth-tested translucent falloff and cannot receive an input hit.
function geometry(THREE,paths,kind,halo) {
  const points=[],colors=[],idx=[],labels=[];
  const r=kind==='scale'?1.2:kind==='rotate'?1.5:kind==='active'?2:1.3;
  const rim=kind==='scale'?r:Math.max(2.5,r+.5);
  const profile=halo?[[-rim-4,-.43,0,0],[-rim,-.43,0,.64],[rim,-.43,0,.64],[rim+4,-.43,0,0]]:
    [[-rim,-.36,2],[-rim,.14,2],[-r,.45,2],[-r+.14,.49,1],
      [r-.14,.49,1],[r,.45,2],[rim,.14,2],[rim,-.36,2]];
  const n=profile.length;
  for(const path of paths) {
    for(let i=0;i<path.length;i++){
      const [x,y]=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
      const theta=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const start=points.length/3;
      const miter=path.length===3 && kind!=='rotate' && kind!=='scale' && i===1 ? Math.SQRT2 : 1;
      for(const [offset,z,index,alpha=1] of profile) {
        points.push(x-offset*Math.sin(theta)*miter,y+offset*Math.cos(theta)*miter,z);
        colors.push(1,1,1,alpha);
        labels.push(index);
      }
      if(i)for(let k=0;k<n-(halo?1:0);k++){
        const p=start+k,q=start+(k+1)%n;
        idx.push(p-n,p,q,p-n,q,q-n);
      }
      if(!halo && (i===0 || i===path.length-1))for(let k=1;k<n-1;k++){
        if(i===0)idx.push(start,start+k,start+k+1);
        else idx.push(start,start+k+1,start+k);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  const attr=new THREE.Float32BufferAttribute(colors,4);
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',attr);
  g.setIndex(idx);
  g.computeVertexNormals();
  const tint=new THREE.Color();
  let last;
  return {g,paint(palette){
    if(last===palette)return;
    last=palette;
    labels.forEach((index,i)=>{
      tint.setHex(kind==='scale' ? (halo?0xffffff:palette[2]) : palette[index]);
      attr.setXYZ(i,tint.r,tint.g,tint.b);
    });
    attr.needsUpdate=true;
  }};
}

export function createLeafHandles(THREE,context) {
  const {camera,scene,view,viewport,invalidate}=context;
  const {frame,paths,nearestCorner,touchGuide}=window.NomadWorldObjectTools.handles;
  const root=new THREE.Group();
  root.name='habitat-manipulators';
  const pick=createToolPicker({THREE,root,scene,view,viewport});
  const body=new THREE.MeshStandardMaterial({roughness:.95,vertexColors:true,side:THREE.DoubleSide});
  const light=new THREE.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,side:THREE.DoubleSide});
  const lines={
    resize:[[[-21,0],[0,0],[0,-21]]],
    rotate:guidePaths(paths.rotate,25),
    scale:guidePaths(paths.scale,18.5),
  };
  const forms={};
  for(const key of ['resize','active','rotate','scale']){
    const line=lines[key==='active'?'resize':key];
    forms[key]={solid:geometry(THREE,line,key,false),glow:geometry(THREE,line,key,true)};
  }
  function make(key) {
    const form=forms[key];
    const mesh=new THREE.Mesh(form.solid.g,body);
    mesh.add(new THREE.Mesh(form.glow.g,light));
    root.add(mesh);
    return mesh;
  }
  const brackets=names.map(corner=>{
    const mesh=make('resize');
    mesh.name='habitat-resize-'+corner;
    mesh.userData={corner,action:'resize',habitatAction:'resize'};
    return mesh;
  });
  const guide=make('rotate');
  let owner,ink,lastPose,corners=[],hover=-1,active=-1,phase='selected',touch=false;
  function showGuide(){
    let index=phase==='selected' ? hover : active;
    if(index<0 && phase==='selected')index=touchGuide(corners,viewport);
    guide.visible=index>=0;
    if(!guide.visible)return;
    const key=phase==='scale'||phase==='minimum'?'scale':'rotate';
    const {lx,ly}=corners[index];
    const bracket=brackets[index];
    const angle=Math.atan2(-ly,lx),dx=Math.cos(angle),dy=Math.sin(angle);
    const p=screen(lx,ly);
    function unit(a,b) {
      const q=screen(lx+a,ly-b);
      return 1/Math.max(.04,Math.hypot(p.x-q.x,p.y-q.y));
    }
    const radial=unit(dx,dy),normal=unit(-dy,dx);
    const offset=(key==='scale'?18.5:25)*radial;
    guide.position.copy(bracket.position);
    guide.position.x+=dx*offset;
    guide.position.y+=dy*offset;
    guide.rotation.z=angle;
    guide.scale.set(radial,normal,1);
    guide.geometry=forms[key].solid.g;
    guide.children[0].geometry=forms[key].glow.g;
    guide.name='habitat-'+key+'-'+names[index];
    guide.userData={corner:names[index],action:key,habitatAction:key};
    guide.updateWorldMatrix(true,true);
  }
  const point=new THREE.Vector3();
  function screen(x,y) {
    point.set(owner.width/2+x,-owner.height/2-y,.8).applyMatrix4(root.matrixWorld);
    return camera.toScreen({x:point.x,y:-point.y},point.z);
  }
  // Only visible solid strokes participate. The touch margin resolves to the
  // closest physical stroke, then uses the common depth test of other tools.
  function hit(x,y,type) {
    if(!owner||!root.parent||phase!=='selected')return;
    const r=viewport.getBoundingClientRect();
    const project=(mesh,[u,v])=>{
      point.set(u,v,.4).applyMatrix4(mesh.matrixWorld).project(view);
      return {x:r.left+(point.x+1)*r.width/2,y:r.top+(1-point.y)*r.height/2};
    };
    let best=type==='touch'?19:10,candidate;
    for(const mesh of root.children){
      if(!mesh.visible)continue;
      for(const path of lines[mesh.userData.action]){
        let a=project(mesh,path[0]);
        for(let i=1;i<path.length;i++){
          const b=project(mesh,path[i]),dx=b.x-a.x,dy=b.y-a.y;
          const t=Math.min(.997,Math.max(.003,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
          const u=a.x+dx*t,v=a.y+dy*t,distance=Math.hypot(x-u,y-v);
          if(distance<best){best=distance;candidate={u,v};}
          a=b;
        }
      }
    }
    if(!candidate)return;
    const picked=pick(candidate.u,candidate.v);
    if(picked)return {corner:picked.hit.object.userData.corner,action:picked.action};
  }
  function hoverAt(index) {
    if(!owner||phase!=='selected'||index===hover)return;
    hover=index;
    showGuide();
    invalidate();
  }
  function move(e) {
    if(!owner||phase!=='selected'||e.pointerType==='touch'||e.buttons)return;
    const r=viewport.getBoundingClientRect();
    const p={x:e.clientX-r.left,y:e.clientY-r.top};
    const outer=nearestCorner(corners,p,true);
    const index=outer>=0?outer:nearestCorner(corners,p,false);
    if(index>=0&&index!==hover) {
      const q=corners[index];
      if(!hit(r.left+q.x,r.top+q.y,'mouse'))return hoverAt(-1);
    }
    hoverAt(index);
  }
  const leave=()=>hoverAt(-1);
  viewport.addEventListener('pointermove',move,{capture:true,passive:true});
  viewport.addEventListener('pointerleave',leave);
  function drop(entry) {
    if(!owner || owner!==entry)return;
    if(ink.pickHabitatHandle===hit)delete ink.pickHabitatHandle;
    root.removeFromParent();
    owner=ink=lastPose=undefined;
    hover=-1;
  }
  function update(entry,snapshot) {
    const {selected,curl,progress,rotating}=snapshot;
    if(!selected||progress<1||curl?.amount>0||curl?.close>0)return drop(entry);
    if(owner!==entry||ink!==snapshot.ink) {
      drop(owner);
      owner=entry; ink=snapshot.ink; ink.pickHabitatHandle=hit;
      entry.spread.add(root);
    }
    phase=rotating?'rotate':curl?.armed?'minimum':curl?'scale':'selected';
    if(phase!=='selected')hover=-1;
    active=phase==='selected'?-1:names.indexOf(curl?.corner??ink.parentElement?.dataset.habitatHandle);
    for(const {solid,glow} of Object.values(forms)){
      solid.paint(colors[phase]);
      glow.paint(colors[phase]);
    }
    lastPose=camera.pose;
    touch=document.documentElement.hasAttribute('data-touch-input');
    root.updateWorldMatrix(true,false);
    corners=frame(entry.width,entry.height,screen);
    corners.forEach(({lx,ly,dx,dy},index)=>{
      const mesh=brackets[index];
      mesh.position.set(entry.width/2+lx,-entry.height/2-ly,.8);
      mesh.scale.set(dx/21,-dy/21,1);
      mesh.geometry=forms[index===active?'active':'resize'].solid.g;
    });
    showGuide();
  }
  return {update,drop,refresh(){
    if(owner&&(lastPose!==camera.pose||touch!==document.documentElement.hasAttribute('data-touch-input')))update(owner,owner.snapshot);
  },dispose(){
    viewport.removeEventListener('pointermove',move,true);
    viewport.removeEventListener('pointerleave',leave);
    drop(owner);
    for(const {solid,glow} of Object.values(forms)){solid.g.dispose();glow.g.dispose();}
    body.dispose();light.dispose();
  }};
}