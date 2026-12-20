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
    const h=Math.max(-2,Math.round((4-d)*.55-1.35+peak+noise()*.8)) || 0;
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

const terrainKey='nomad101.terrain.v1';
export const surfaceHeight=cell=>level(cell.water?0:cell.h);

// Local geometry is immutable across edits. Persist only integer sample values
// and the specimen's cell, never screen coordinates, heights in pixels or meshes.
export function terrainState(storage) {
  const cells=terrainCells();
  let stone=null, damaged=false;
  try {
    const saved=storage.getItem(terrainKey);
    if(saved!==null){
      if(typeof saved!=='string'||saved.length>2048)throw Error();
      const {version,tiles,rock}=JSON.parse(saved);
      if(version!==1||!Array.isArray(tiles)||tiles.length!==cells.length||
          !tiles.every(h=>Number.isInteger(h)&&h>=-4&&h<=7)||
          (rock!==null&&!(Number.isInteger(rock)&&rock>=0&&rock<tiles.length&&tiles[rock]>=-2)))throw Error();
      tiles.forEach((n,i)=>{
        cells[i].water=n<-2;
        cells[i].h=n<-2?n+2:n;
      });
      stone=rock;
    }
  }catch{damaged=true;}
  function store(erase=false) {
    if(damaged&&!erase)return false;
    try {
      const tiles=cells.map(c=>c.water?c.h-2:c.h);
      storage.setItem(terrainKey,JSON.stringify({version:1,tiles,rock:stone}));
      damaged=false;
      return true;
    } catch {return false;}
  }
  function apply(id,tool) {
    const cell=cells[id];
    if(!cell||!Number.isInteger(id))return false;
    if(tool==='stone'){
      if(cell.water)return false;
      stone=id===stone?null:id;
    }else{
      if(tool==='water'&&stone===id)return false;
      const {h,water}=cell;
      sculpt(cell,tool);
      if(cell.h===h&&cell.water===water)return false;
    }
    return true;
  }
  function reset(){
    cells.splice(0,cells.length,...terrainCells());
    stone=null;
    return store(true);
  }
  return {cells,apply,save:()=>store(),reset,get stone(){return stone;},get damaged(){return damaged;}};
}

// A vertical world query and an oblique screen ray share exactly the same
// pointy-top footprint. A ray may cross several cells, so prefer the highest.
export function terrainProjection(cells) {
  function find(pointAt) {
    let best=null;
    for(let i=0;i<cells.length;i++) {
      const cell=cells[i],z=surfaceHeight(cell);
      if(best&&best.z>=z)continue;
      const point=pointAt(z),x=point.x-site.x-cell.x,y=point.y-site.y-cell.y;
      if(Math.abs(x)>root3*radius/2 || Math.abs(y)+Math.abs(x)/root3>radius)continue;
      best={surfaceId:'terrain',cellId:i,water:cell.water,z,point,local:{x,y}};
    }
    return best;
  }
  function surface(screen,camera) {
    const planes=new Map();
    return find(z=>{
      if(!planes.has(z))planes.set(z,camera.toWorld(screen,z));
      return planes.get(z);
    });
  }
  surface.at=point=>find(()=>point);
  return surface;
}

export function createTerrainPatch({THREE,scene,view,camera,viewport,invalidate,storage}) {
  const state=terrainState(storage), {cells}=state,group=new THREE.Group();
  const surface=terrainProjection(cells);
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
  const grit=batch('Pebbles',new THREE.DodecahedronGeometry(1,0),cells.length*14+1);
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
    // Reserve the first instance from the first draw. Adding a new final slot
    // used to expose an uncoloured stone for a frame on WebGPU. Until placed,
    // its tiny mesh sits inside the opaque centre column, below its top.
    const rockCell=state.stone===null?null:cells[state.stone];
    stamp(grit,rockCell?.x??0,rockCell?.y??0,rockCell?surfaceHeight(rockCell)+13:2,
      rockCell?22:1,rockCell?20:1,rockCell?14:1,0x486665,.39);
    for(const cell of cells) {
      const {x,y,h,water,seed}=cell, rand=random(seed);
      const z=surfaceHeight(cell), cap=water?z-level(h):5;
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
  const labels=ru?['Рельеф','Выше','Ниже','Вода','Камень','Сброс','Назад']:
    ['Terrain','Raise','Lower','Water','Stone','Reset','Back'];
  const controls=document.createElement('div');
  controls.dataset.terrain='closed';
  controls.style.cssText='position:fixed;z-index:35;display:flex;gap:1px;top:calc(env(safe-area-inset-top,0px) + 119px);left:15px;padding:3px;background:#f4ecd9f5;border:1px solid #80654155;border-radius:14px;box-shadow:0 2px 6px #44270824;color:#344a39';
  const actions=['open','up','down','water','stone','reset','back'];
  let previous,tool='up',pointer,confirmUntil=0,timer;
  const signal=new AbortController();
  const listen=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{signal:signal.signal,capture});
  const buttons=actions.map((key,i)=>{
    const el=document.createElement('button');
    el.type='button';
    el.dataset.terrainAction=key;
    el.style.cssText='cursor:pointer;min-height:44px;min-width:0;padding:3px 1px;color:inherit;background:transparent;border:none;border-radius:10px;font:600 10px system-ui';
    const icon=document.createElement('span');
    icon.style.cssText='display:block;font:19px/20px system-ui';
    icon.textContent=['⬡','↑','↓','≈','◆','↺','↩'][i];
    el.append(icon,labels[i]);
    controls.append(el);
    listen(el,'click',()=>action(key));
    return el;
  });
  const message=document.createElement('span');
  message.setAttribute('role','status');
  message.style.cssText='position:absolute;top:calc(100% + 5px);left:50%;transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:100%;text-align:center;font:600 12px system-ui;border-radius:10px;background:#fff7e6;padding:5px 9px;pointer-events:none';
  controls.append(message);
  document.body.append(controls);
  function hint(text=''){
    clearTimeout(timer);
    message.textContent=text;
    message.hidden=!text;
    if(text)timer=setTimeout(()=>hint(),3200);
    else confirmUntil=0;
  }
  function finishBrush() {
    if(pointer?.changed&&!state.save())hint(ru?'Не сохранено':'Not saved');
    pointer=undefined;
  }
  function paint() {
    const open=Boolean(previous);
    controls.dataset.terrain=open?tool:'closed';
    // Keep the row between the workspace button and the right zoom rail.
    // On very narrow screens it wraps to two rows without reducing targets.
    const narrow=viewport.clientWidth<390;
    controls.style.display=open?'grid':'flex';
    controls.style.gridTemplateColumns=narrow?'repeat(3,44px)':'repeat(6,42px)';
    controls.style.left=open?'calc(50% - 4px)':'15px';
    buttons[0].style.minWidth='50px';
    controls.style.transform=open?'translateX(-50%)':'none';
    controls.style.top=open?'calc(env(safe-area-inset-top,0px) + 60px)':'calc(env(safe-area-inset-top,0px) + 119px)';
    buttons.forEach((el,i)=>{
      el.hidden=i===0?open:!open;
      const active=actions[i]===tool;
      if(i>=1 && i<=4)el.setAttribute('aria-pressed',String(active));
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
    finishBrush();
    if(key!=='reset')hint();
    if(key==='open'&&!previous){
      previous={...camera.pose};
      camera.terrainReturnPose=previous;
      camera.terrainSurface=surface;
      group.visible=true;
      focus();
      refresh();
      if(state.damaged)hint(ru?'Сохранение повреждено. Для замены нажми «Сброс».':'Invalid saved terrain. Reset to replace.');
    } else if(key==='back'&&previous) {
      camera.stop();
      group.visible=false;
      delete camera.terrainReturnPose;
      delete camera.terrainSurface;
      camera.set(previous);
      previous=undefined;
      invalidate();
    } else if(key==='reset'){
      if(performance.now()>=confirmUntil){
        confirmUntil=performance.now()+3200;
        hint(ru?'Нажми «Сброс» ещё раз, чтобы очистить участок':'Tap Reset again to clear this patch');
        return;
      }
      hint();
      if(!state.reset())hint(ru?'Не сохранено':'Not saved');
      focus();
      refresh();
    } else if(['up','down','water','stone'].includes(key)) {
      tool=key;
      if(tool==='stone')hint(ru?'Касание ставит камень. Повторное убирает.':'Tap to place a stone. Tap it again to remove.');
    }
    paint();
  }
  paint();
  listen(window,'resize',()=>{if(previous){paint();focus();}});
  listen(window,'pagehide',finishBrush,true);
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  function hit(e) {
    const box=viewport.getBoundingClientRect();
    if(tool==='stone'){
      const support=window.NomadWorldSupport.pick({x:e.clientX-box.left,y:e.clientY-box.top},camera,[],camera.terrainSurface);
      return support.cellId;
    }
    ndc.set((e.clientX-box.left)*2/box.width-1,1-(e.clientY-box.top)*2/box.height);
    ray.setFromCamera(ndc,view);
    return ray.intersectObjects([top,bed],false)[0]?.instanceId;
  }
  function brush(e) {
    const id=hit(e);
    if(id===undefined||pointer.visited.has(id))return;
    pointer.visited.add(id);
    if(state.apply(id,tool)){
      pointer.changed=true;
      refresh();
    }else if(tool==='stone'||tool==='water'){
      hint(ru?'Камню нужна суша':'Place the stone on dry land');
    }
  }
  listen(viewport,'pointerdown',e=>{
    if(!previous||e.button!==0||e.target.closest('button,input,a')||hit(e)===undefined)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if(pointer)return;
    hint();
    pointer={id:e.pointerId,visited:new Set()};
    viewport.setPointerCapture(e.pointerId);
    brush(e);
  },true);
  for(const name of ['pointermove','pointerup','lostpointercapture','pointercancel']){
    listen(viewport,name,e=>{
      if(pointer?.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      if(name==='pointermove')brush(e);
      else finishBrush();
    },true);
  }
  listen(window,'keydown',e=>{
    if(previous&&e.key==='Escape'){e.stopImmediatePropagation();action('back');}
  },true);
  return {dispose(){
    signal.abort();
    if(previous) action('back');
    clearTimeout(timer);
    controls.remove();
    scene.remove(group);
    for(const mesh of group.children)mesh.dispose();
    hex.dispose();
    grit.geometry.dispose();
    material.dispose();
  }};
}
