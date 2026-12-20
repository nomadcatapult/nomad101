const radius=38, step=15, site={x:-4800,y:-5200};
const level=h=>8+(h+2)*step;
const root3=Math.sqrt(3);

function random(seed) {
  let state=seed>>>0;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}

export function terrainCells() {
  const cells=[];
  for (let r=-4;r<=4;r++) for (let q=-4;q<=4;q++) {
    const d=Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));
    if(d>4)continue;
    const seed=(q+6)*1009+(r+6)*3877, noise=random(seed);
    const peak=Math.max(0,5-1.5*Math.hypot(q+.5*r+1.5,r+1.3));
    const h=Math.max(-2,Math.round((4-d)*.55-1.35+peak+noise()*.8));
    cells.push({x:root3*radius*(q+r/2),y:radius*1.5*r,seed,h,water:h<0});
  }
  return cells;
}

export function sculpt(cell,tool) {
  if(tool==='water'){
    cell.water=!cell.water;
    if(cell.water) cell.h=Math.min(-1,cell.h);
  }else if(tool==='up'||tool==='down'){
    cell.h=Math.min(7,Math.max(-2,cell.h+(tool==='up'?1:-1)));
    if(cell.h>=0)cell.water=false;
  }
}

export function createTerrainPatch({THREE,scene,view,camera,viewport,invalidate}) {
  const cells=terrainCells(),group=new THREE.Group();
  group.name='Terrain sample';
  group.position.set(site.x,-site.y,0);
  group.visible=false;
  scene.add(group);
  const material=new THREE.MeshStandardMaterial({roughness:.93,flatShading:true});
  function batch(name,geometry,capacity) {
    const mesh=new THREE.InstancedMesh(geometry,material,capacity);
    mesh.name=name;
    mesh.count=0;
    group.add(mesh);
    return mesh;
  }
  const hex=new THREE.CylinderGeometry(1,1,1,6).rotateX(Math.PI/2);
  const bed=batch('Earth',hex,cells.length);
  const top=batch('Surface',hex,cells.length);
  const grit=batch('Pebbles',new THREE.DodecahedronGeometry(1,0),cells.length*14);
  const matrix=new THREE.Object3D(),color=new THREE.Color();
  function stamp(mesh,x,y,z,w,d,h,shade,angle=0) {
    matrix.position.set(x,-y,z);
    matrix.scale.set(w,d,h);
    matrix.rotation.z=angle;
    matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count,matrix.matrix);
    mesh.setColorAt(mesh.count++,color.setHex(shade));
  }
  function refresh() {
    for(const mesh of group.children) mesh.count=0;
    for(const cell of cells) {
      const {x,y,h,water,seed}=cell, rand=random(seed);
      const z=level(water?0:h), cap=water?z-level(h):5;
      const palette=water?(h<-1?[0x358b93,0x3d949a]:[0x63b5aa,0x69bcb3]):
        h<1?[0xe7bf7c,0xedd099]:h<3?[0x95af68,0x769c59]:h<5?[0x567d53,0x5e8657]:[0xafa28e,0x90897b];
      stamp(bed,x,y,(z-cap)/2,radius,radius,z-cap,h>=4?0x766451:0xb57d52);
      stamp(top,x,y,z-cap/2,radius,radius,cap,palette[Number(rand()>.5)]);
      // Cell-local seed keeps scatter stable when a neighbour changes height.
      const count=water?3:h<1?14:4;
      for(let i=0;i<count;i++){
        const a=rand()*Math.PI*2,r=Math.sqrt(rand())*radius*.69;
        const size=water ? 3+rand()*5 : h<1 && i>1 ? 1+rand()*1.3 : 2+rand()*3;
        const rock=rand()>.5?0x988875:0xc2b299;
        stamp(grit,x+Math.cos(a)*r,y+Math.sin(a)*r,z+.18,size,
          water ? 1.2 : size*.74,water ? .3 : size*.62,
          water?0xafddd3:h<1&&i>1?0xf4ddad:rock,water ? .12 : rand()*Math.PI);
      }
    }
    for(const mesh of group.children) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
    group.updateMatrixWorld(true);
    invalidate();
  }
  const ru=document.documentElement.lang==='ru';
  const labels=ru?['Рельеф','Поднять','Опустить','Вода','Заново','Назад']:
    ['Terrain','Raise','Lower','Water','Reset','Back'];
  const controls=document.createElement('div');
  controls.dataset.terrain='closed';
  controls.style.cssText='position:fixed;z-index:35;display:flex;gap:3px;top:calc(env(safe-area-inset-top,0px) + 119px);left:15px;padding:4px;background:#f4ecd9f5;border:1px solid #80654155;border-radius:14px;box-shadow:0 2px 6px #44270824;color:#344a39';
  const actions=['open','up','down','water','reset','back'];
  let previous,tool='up',pointer;
  const signal=new AbortController();
  const listen=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{signal:signal.signal,capture});
  const buttons=actions.map((key,i)=>{
    const el=document.createElement('button');
    el.type='button';
    el.dataset.terrainAction=key;
    el.style.cssText='cursor:pointer;min-height:42px;min-width:43px;padding:3px 4px;color:inherit;background:transparent;border:none;border-radius:10px;font:600 11px system-ui';
    const icon=document.createElement('span');
    icon.style.cssText='display:block;font:19px/20px system-ui';
    icon.textContent=['⬡','↑','↓','≈','↺','↩'][i];
    el.append(icon,labels[i]);
    controls.append(el);
    listen(el,'click',()=>action(key));
    return el;
  });
  document.body.append(controls);
  function paint() {
    const open=Boolean(previous);
    controls.dataset.terrain=open?tool:'closed';
    controls.style.left=open?'50%':'15px';
    controls.style.transform=open?'translateX(-50%)':'none';
    controls.style.top=open?'calc(env(safe-area-inset-top,0px) + 60px)':'calc(env(safe-area-inset-top,0px) + 119px)';
    buttons.forEach((el,i)=>{
      el.hidden=i===0?open:!open;
      const active=actions[i]===tool;
      if(i>=1 && i<=3)el.setAttribute('aria-pressed',String(active));
      el.style.background=active?'#345843':'transparent';
      el.style.color=active?'#fffaf0':'inherit';
    });
  }
  function focus(){
    const w=viewport.clientWidth,h=viewport.clientHeight;
    camera.stop();
    camera.set(camera.anchored(site,{x:w*.46,y:h*.48},Math.min(1.35,(w-81)/620,(h-165)/540),
      {zoomTilt:0,manualPitch:36,side:.16,roll:0}));
  }
  function action(key) {
    if(key==='open'&&!previous){
      previous={...camera.pose};
      camera.terrainReturnPose=previous;
      group.visible=true;
      focus();
      refresh();
    } else if(key==='back'&&previous) {
      camera.stop();
      group.visible=false;
      delete camera.terrainReturnPose;
      pointer=undefined;
      camera.set(previous);
      previous=undefined;
      invalidate();
    } else if(key==='reset'){
      cells.splice(0,cells.length,...terrainCells());
      focus();
      refresh();
    } else if(['up','down','water'].includes(key)) tool=key;
    paint();
  }
  paint();
  listen(window,'resize',()=>{if(previous)focus();});
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  function hit(e) {
    const box=viewport.getBoundingClientRect();
    ndc.set((e.clientX-box.left)*2/box.width-1,1-(e.clientY-box.top)*2/box.height);
    ray.setFromCamera(ndc,view);
    return ray.intersectObjects([top,bed],false)[0]?.instanceId;
  }
  function brush(e) {
    const id=hit(e);
    if(id===undefined||pointer.visited.has(id))return;
    pointer.visited.add(id);
    sculpt(cells[id],tool);
    refresh();
  }
  listen(viewport,'pointerdown',e=>{
    if(!previous||e.button!==0||e.target.closest('button,input,a')||hit(e)===undefined)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if(pointer)return;
    pointer={id:e.pointerId,visited:new Set()};
    viewport.setPointerCapture(e.pointerId);
    brush(e);
  },true);
  for(const name of ['pointermove','pointerup','lostpointercapture','pointercancel']){
    listen(viewport,name,e=>{
      if(pointer?.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      if(name==='pointermove')brush(e);
      else pointer=undefined;
    },true);
  }
  listen(window,'keydown',e=>{
    if(previous&&e.key==='Escape'){e.stopImmediatePropagation();action('back');}
  },true);
  return {dispose(){
    signal.abort();
    if(previous) action('back');
    controls.remove();
    scene.remove(group);
    for(const mesh of group.children)mesh.dispose();
    hex.dispose();
    grit.geometry.dispose();
    material.dispose();
  }};
}
