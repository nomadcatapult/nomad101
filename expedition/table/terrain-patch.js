import {createTerrainEditor} from './terrain-editor.js?v=113c';
import {salternState,bankIds,landProjection,landMesh} from './terrain-surface.js?v=112b';
import {createTerrainWater,floodedCells,resolveWater,canEvaporate} from './terrain-water.js?v=112b';
import {createDam} from './terrain-build.js?v=112b';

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

// Measure from the original surface, even after crossing a height limit.
// Keep the same cell object for the surface query and the supported stone.
export function beginTerrainPull(cell,startY) {
  const {h,water}=cell;
  function preview(y) {
    const delta=startY-y;
    const steps=Math.sign(delta)*Math.floor((Math.abs(delta)+8)/18);
    const next=steps?Math.max(-2,Math.min(7,(water?0:h)+steps)):h;
    const wet=water&&!steps;
    if(cell.h===next&&cell.water===wet)return false;
    cell.h=next;
    cell.water=wet;
    return true;
  }
  return {preview,cancel:()=>preview(startY),get changed(){return cell.h!==h||cell.water!==water;}};
}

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
      best={surfaceId:'terrain',cellId:i,water:cell.water,z,point,local:{x,y},normal:{x:0,y:0,z:1},groundZ:level(cell.h),waterZ:cell.water?level(0):null};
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
    for(const mesh of [bed,top,grit]) mesh.count=0;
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
    for(const mesh of [bed,top,grit]) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
    group.updateMatrixWorld(true);
    invalidate();
  }
  let editor,landscape=false,salt,works=false,waterFrame=0,guideOnSettlement=false;
  function makeSalt(){
    const state=salternState(terrainCells(),storage);
    const {cells,flags}=state;
    const land=landProjection(cells,site);
    const root=new THREE.Group();
    root.position.copy(group.position);
    scene.add(root);
    const ground=landMesh(THREE,cells,land);
    const water=createTerrainWater(THREE,{cells,flags,invalidate});
    const dam=createDam({THREE,group:root,cells});
    const stone=new THREE.Mesh(new THREE.DodecahedronGeometry(1,0),
      new THREE.MeshStandardMaterial({color:0x66615b,flatShading:true,roughness:.95}));
    stone.scale.set(16,13,11);
    stone.rotation.z=.44;
    root.add(ground.mesh,water.group,stone);
    let profile='',waterKey='';
    function animate(now){
      waterFrame=water.tick(now)?requestAnimationFrame(animate):0;
      invalidate();
      if(!waterFrame&&guideOnSettlement&&works&&!pointer)guide();
    }
    function draw(preview=flags){
      const next=preview.bank.join(',');
      const changed=profile!==next;
      const wet=floodedCells(cells,preview);
      land.update(wet,changed);
      if(changed){
        ground.refresh();
        const c=cells[47];
        const hit=land.at({x:site.x+c.x,y:site.y+c.y});
        stone.position.set(c.x,-c.y,hit.groundZ+9);
        profile=next;
      }
      const waterState=[preview.crust,preview.mask,preview.gate,...wet].join(',');
      if(waterKey!==waterState){
        waterKey=waterState;
        water.update(cells,preview);
        if(waterFrame)cancelAnimationFrame(waterFrame);
        waterFrame=water.tick(performance.now())?requestAnimationFrame(animate):0;
      }
      dam.update({...preview,hints:true,preview:preview!==flags});
      root.updateMatrixWorld(true);
      invalidate();
    }
    function save(){
      flags.wet=resolveWater(cells,flags);
      if(flags.wet)flags.crust=false;
      draw();
      const ok=state.save();
      paint();
      if(!ok)hint(ru?'Не сохранено':'Not saved');
      else guide();
    }
    function guide(){
      if(state.damaged)return hint(ru?'Сохранение повреждено':'Invalid save');
      if(waterFrame&&(flags.wet||flags.crust)){
        hint(flags.crust?(ru?'Время ускорено. Вода испаряется':'Time sped up. Water evaporating'):
          (ru?'Пруд наполняется':'Pond filling'),true);
        guideOnSettlement=true;
        return;
      }
      if(flags.crust)return hint(ru?'Время ускорено. Осталась соль':'Time sped up. Salt remains');
      if(flags.mask!==7)return hint(flags.wet?(ru?'Вода прошла. Дострой дамбу':'Leak. Complete the dam'):
        (ru?'Проведи по пунктиру, чтобы построить дамбу':'Trace the dotted line to build the dam'),true);
      if(flags.bank.some(h=>h<0))return hint(flags.wet?(ru?'Вода в обход. Подними берег':'Leak. Raise the low bank'):
        (ru?'Тяни низкий берег вверх':'Drag the low bank up'));
      if(!flags.wet&&!flags.supply)return hint(ru?'Дамба готова. Подай воду':'Dam complete. Supply water');
      if(!flags.wet)return hint(ru?'Открой затвор на дамбе':'Open the gate on the dam');
      if(flags.gate)return hint(ru?'Пруд наполнен. Закрой затвор':'Pond full. Close the gate');
      hint(ru?'Выпари воду. Время ускорится':'Evaporate water. Time will speed up');
    }
    function dispose(){
      cancelAnimationFrame(waterFrame);
      root.removeFromParent();dam.dispose();water.dispose();ground.dispose();
      stone.geometry.dispose();stone.material.dispose();
    }
    return {root,state,land,draw,save,dispose,dam,guide};
  }
  const ru=document.documentElement.lang==='ru';
  const labels=ru?['Рельеф','Тянуть','Выше','Ниже','Вода','Камень','Сброс','Назад','Пруды','Подать','Затвор','Выпарить','Сначала']:
    ['Terrain','Pull','Raise','Lower','Water','Stone','Reset','Back','Ponds','Supply','Gate','Evaporate','Restart'];
  const controls=document.createElement('div');
  controls.dataset.terrain='closed';
  controls.style.cssText='position:fixed;z-index:35;display:flex;gap:1px;top:calc(env(safe-area-inset-top,0px) + 119px);left:15px;padding:3px;background:#f4ecd9f5;border:1px solid #80654155;border-radius:14px;box-shadow:0 2px 6px #44270824;color:#344a39';
  const actions=['open','pull','up','down','water','stone','reset','back','ponds','supply','gate','evaporate','restart'];
  actions.push('landscape');
  labels.push(ru?'Пейзаж':'Terrain+');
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
    icon.textContent=['⬡','↕','↑','↓','≈','◆','↺','↩','≋','≈','⇅','☀','↺','⛰'][i];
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
  function hint(text='',persistent=false){
    // Any new interaction supersedes the pending water instruction.
    guideOnSettlement=false;
    clearTimeout(timer);
    message.textContent=text;
    message.hidden=!text;
    if(text&&!persistent)timer=setTimeout(()=>hint(),3200);
    else confirmUntil=0;
  }
  function finishBrush(commit=false) {
    const gesture=pointer;
    pointer=undefined;
    if(!gesture)return;
    if(viewport.hasPointerCapture(gesture.id))viewport.releasePointerCapture(gesture.id);
    if(gesture.free)return editor.end(commit);
    if(gesture.preview){
      if(commit&&gesture.tapGate){
        gesture.preview.gate=!gesture.preview.gate;
        gesture.changed=true;
      }
      if(commit&&gesture.changed){
        Object.assign(salt.state.flags,gesture.preview);
        salt.state.sync();
        salt.save();
      }else{
        salt.state.sync();
        salt.draw();
      }
      return;
    }
    if(gesture.pull&&!commit){
      if(gesture.pull.cancel())refresh();
      return;
    }
    if((gesture.pull?.changed||gesture.changed)&&!state.save())hint(ru?'Не сохранено':'Not saved');
  }
  let foldedDock=false;
  function dockForLandscape(active){
    const button=document.querySelector('[data-panel-toggle="dock"]');
    if(!button)return;
    if(active&&button.getAttribute('aria-expanded')==='true'&&button.getClientRects().length){
      button.click();
      foldedDock=button.getAttribute('aria-expanded')==='false';
    }else if(!active&&foldedDock){
      if(button.getAttribute('aria-expanded')==='false')button.click();
      foldedDock=false;
    }
  }
  const sidePanel=()=>viewport.clientWidth>=620&&viewport.clientHeight<=530;
  function paint() {
    const open=Boolean(previous);
    controls.dataset.terrain=landscape?'landscape':works?'saltworks':open?tool:'closed';
    // Keep the row between the workspace button and the right zoom rail.
    // On very narrow screens it wraps to two rows without reducing targets.
    const narrow=viewport.clientWidth<525;
    message.style.top=(works||landscape)&&viewport.clientHeight<630?'auto':viewport.clientHeight<630?'-32px':'calc(100% + 5px)';
    message.style.bottom=(works||landscape)&&viewport.clientHeight<630?'calc(100% + 4px)':'auto';
    controls.style.display=open?'grid':'flex';
    controls.style.gridTemplateColumns=landscape?'auto':works?(viewport.clientWidth<374?'repeat(3,55px)':'repeat(5,52px)'):narrow?(viewport.clientWidth<355?'repeat(3,44px)':'repeat(5,44px)'):'repeat(9,42px)';
    controls.style.left=open?'calc(50% - 4px)':'15px';
    buttons[0].style.minWidth='50px';
    controls.style.transform=open?'translateX(-50%)':'none';
    controls.style.top=open?'calc(env(safe-area-inset-top,0px) + 60px)':'calc(env(safe-area-inset-top,0px) + 119px)';
    buttons.forEach((el,i)=>{
      el.hidden=landscape||(works?!['supply','gate','evaporate','restart','back'].includes(actions[i]):open?i===0||i>8&&actions[i]!=='landscape':i!==0);
      el.style.order=works&&actions[i]==='back'?'1':'0';
      if(works&&actions[i]==='gate')el.lastChild.textContent=salt.state.flags.gate?(ru?'Закрыть':'Close'):(ru?'Открыть':'Open');
      if(works&&actions[i]==='supply')el.lastChild.textContent=salt.state.flags.supply?(ru?'Отсечь':'Stop'):(ru?'Подать':'Supply');
      el.disabled=works&&(actions[i]==='gate'&&!(salt.state.flags.mask&2)||
        actions[i]==='evaporate'&&!canEvaporate(salt.state.cells,salt.state.flags));
      el.style.opacity=el.disabled?'.45':'1';
      const active=works?['supply','gate'].includes(actions[i])&&salt.state.flags[actions[i]]:actions[i]===tool;
      if(i>=1 && i<=5)el.setAttribute('aria-pressed',String(active));
      el.style.background=active?'#345843':'transparent';
      el.style.color=active?'#fffaf0':'inherit';
    });
    if(landscape){
      if(sidePanel()){
        controls.style.left='max(12px,env(safe-area-inset-left))';
        controls.style.transform='none';
        controls.style.top='calc(env(safe-area-inset-top,0px) + 99px)';
        message.style.top='calc(100% + 4px)';
        message.style.bottom='auto';
      }else if(viewport.clientWidth<365){
        controls.style.top='calc(env(safe-area-inset-top,0px) + 98px)';
        message.style.top='calc(100% + 4px)';
        message.style.bottom='auto';
      }
      editor.paint();
    }
  }
  let fitted;
  function centerPose(){
    const {zoom,zoomTilt,manualPitch,side,roll}=camera.pose;
    return {...camera.toWorld({x:viewport.clientWidth/2,y:viewport.clientHeight/2},0),
      zoom,zoomTilt,manualPitch,side,roll};
  }
  function focus(){
    const w=viewport.clientWidth,h=viewport.clientHeight;
    camera.stop();
    const short=w>=440&&h<530;
    if(landscape){
      const side=sidePanel();
      const top=side?26:controls.getBoundingClientRect().bottom+40;
      const bottom=h-(foldedDock?57:113);
      const zoom=Math.max(.17,Math.min(1.64,(w-(side?292:84))/725,(bottom-top)/595));
      camera.set(camera.anchored(site,{x:w*.5+(side?60:-28),y:(top+bottom)/2+zoom*10},zoom,
        {zoomTilt:0,manualPitch:39,side:.04,roll:0}));
    }else if(works){
      const zoom=Math.min(2.2,(w-76)/310,(h-196)/223);
      camera.set(camera.anchored({x:site.x+60,y:site.y+110},{x:(w-52)/2,y:h*.5+zoom*20},zoom,
        {zoomTilt:0,manualPitch:36,side:.08,roll:0}));
    }else camera.set(camera.anchored(site,{x:(w-58)/2,y:h*.5+(w<440?29:short?0:10)},Math.min(1.35,(w-81)/620,(h-236)/(short?590:525)),
      {zoomTilt:0,manualPitch:36,side:.16,roll:0}));
    fitted=centerPose();
  }
  function action(key) {
    finishBrush();
    if(key!=='reset'&&key!=='restart')hint();
    if(key==='open'&&!previous){
      previous={...camera.pose};
      camera.terrainReturnPose=previous;
      camera.terrainSurface=surface;
      group.visible=true;
      focus();
      refresh();
      if(state.damaged)hint(ru?'Сохранение повреждено. Для замены нажми «Сброс».':'Invalid saved terrain. Reset to replace.');
    } else if(key==='landscape'){
      editor??=createTerrainEditor({THREE,scene,site,storage,controls,viewport,ru,invalidate,listen,hint,
        leave:()=>action('back'),stop:()=>finishBrush()});
      previous??={...camera.pose};
      camera.terrainReturnPose=previous;
      camera.terrainSurface=editor.surface;
      group.visible=false;
      landscape=true;
      dockForLandscape(true);
      editor.show();paint();focus();
    } else if(key==='ponds'){
      salt??=makeSalt();
      previous??={...camera.pose};
      camera.terrainReturnPose=previous;
      camera.terrainSurface=salt.land;
      works=true;
      group.visible=false;
      salt.root.visible=true;
      focus();
      salt.draw();
      salt.guide();
    } else if(works&&key==='restart'){
      if(performance.now()>=confirmUntil){
        confirmUntil=performance.now()+3200;
        hint(ru?'Ещё раз, чтобы начать пруд заново':'Tap again to reset this pond');
        return;
      }
      hint();
      if(!salt.state.reset())hint(ru?'Не сохранено':'Not saved');
      else salt.guide();
      salt.draw();focus();
    } else if(works&&key==='evaporate'){
      const {cells,flags}=salt.state;
      if(!canEvaporate(cells,flags)){
        hint(!flags.wet?(ru?'Сначала наполни пруд':'Fill the pond first'):
          flags.mask!==7?(ru?'Дострой дамбу':'Complete the dam'):
          flags.gate?(ru?'Закрой затвор':'Close the gate'):(ru?'Подними низкий берег':'Raise the low bank'));
        return;
      }
      flags.wet=false;
      flags.crust=true;
      salt.save();
    } else if(works&&(key==='supply'||key==='gate')){
      const flags=salt.state.flags;
      if(key==='gate'&&!(flags.mask&2)){
        hint(ru?'Сначала построй среднюю секцию':'Build the middle section first');
        return;
      }
      flags[key]=!flags[key];
      salt.save();
    } else if(key==='back'&&previous) {
      if(salt)salt.root.visible=false;
      editor?.hide();
      dockForLandscape(false);
      landscape=false;
      works=false;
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
    } else if(['pull','up','down','water','stone'].includes(key)) {
      tool=key;
      if(tool==='pull')hint(ru?'Тяни гекс вверх или вниз':'Drag a hex up or down');
      if(tool==='stone')hint(ru?'Касание ставит камень. Повторное убирает.':'Tap to place a stone. Tap it again to remove.');
    }
    paint();
  }
  paint();
  // The table's earlier ResizeObserver has updated the projection and kept
  // its world centre. Only refit if the user hasn't navigated away.
  const resize=new ResizeObserver(()=>{
    if(!previous)return;
    finishBrush();
    paint();
    const pose=centerPose();
    if(fitted&&Object.keys(pose).every(k=>Math.abs(fitted[k]-pose[k])<1e-5))focus();
    else fitted=undefined;
  });
  resize.observe(viewport);
  listen(window,'pagehide',()=>finishBrush(),true);
  listen(window,'blur',()=>finishBrush());
  listen(window,'pointerdown',e=>{
    if(!(pointer?.pull||pointer?.preview||pointer?.free)||pointer.id===e.pointerId)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    finishBrush();
  },true);
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  function hit(e) {
    const box=viewport.getBoundingClientRect();
    if(landscape)return editor.surface({x:e.clientX-box.left,y:e.clientY-box.top},camera)??undefined;
    if(!works&&tool==='stone'){
      const support=window.NomadWorldSupport.pick({x:e.clientX-box.left,y:e.clientY-box.top},camera,[],camera.terrainSurface);
      return support.cellId;
    }
    ndc.set((e.clientX-box.left)*2/box.width-1,1-(e.clientY-box.top)*2/box.height);
    ray.setFromCamera(ndc,view);
    if(works){
      const edge=salt.dam.pick(ray);
      if(edge!==null)return {edge};
      const sample=salt.land({x:e.clientX-box.left,y:e.clientY-box.top},camera);
      const bank=bankIds.indexOf(sample?.cellId);
      return bank<0?undefined:{bank};
    }
    return ray.intersectObjects([top,bed],false)[0]?.instanceId;
  }
  function editSalt(e,hitInfo){
    const {preview,bank,startY}=pointer;
    if(Math.hypot(e.clientX-pointer.startX,e.clientY-startY)>9)pointer.tapGate=false;
    if(bank!==undefined){
      const delta=startY-e.clientY;
      const h=Math.max(-1,Math.min(3,salt.state.flags.bank[bank]+Math.sign(delta)*Math.floor((Math.abs(delta)+8)/18)));
      if(preview.bank[bank]===h)return;
      preview.bank[bank]=h;
      salt.state.cells[bankIds[bank]].h=h;
      pointer.changed=h!==salt.state.flags.bank[bank];
    }else{
      const edge=(hitInfo??hit(e))?.edge;
      if(edge===undefined||pointer.last===edge)return;
      const from=pointer.last??edge;
      for(let i=Math.min(from,edge);i<=Math.max(from,edge);i++)preview.mask|=1<<i;
      pointer.last=edge;
      pointer.changed=preview.mask!==salt.state.flags.mask;
    }
    salt.draw(preview);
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
    if(!previous||e.button!==0||e.target.closest('button,input,a')||e.isPrimary===false)return;
    const cellId=hit(e);
    if(cellId===undefined)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if(pointer)return;
    hint();
    viewport.setPointerCapture(e.pointerId);
    if(landscape){
      pointer={id:e.pointerId,free:true};
      editor.begin(cellId);
      editor.hover(cellId);
      return;
    }
    if(works){
      const flags=salt.state.flags;
      pointer={id:e.pointerId,preview:{...flags,bank:flags.bank.slice()},bank:cellId.bank,
        tapGate:cellId.edge===1&&flags.mask===7,startX:e.clientX,startY:e.clientY};
      editSalt(e,cellId);
      return;
    }
    if(tool==='pull'){
      pointer={id:e.pointerId,pull:beginTerrainPull(cells[cellId],e.clientY)};
      return;
    }
    pointer={id:e.pointerId,visited:new Set()};
    brush(e);
  },true);
  for(const name of ['pointermove','pointerup','lostpointercapture','pointercancel']){
    listen(viewport,name,e=>{
      if(landscape&&!pointer&&name==='pointermove'&&e.pointerType==='mouse'&&!e.buttons){
        editor.hover(hit(e));
      }
      if(pointer?.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      if(pointer.free){
        if(name==='pointermove'){
          const point=hit(e);
          editor.move(point);
          editor.hover(point);
        }
      }else if(pointer.preview&&(name==='pointermove'||name==='pointerup')){
        editSalt(e);
      }else if(pointer.pull&&(name==='pointermove'||name==='pointerup')){
        if(pointer.pull.preview(e.clientY))refresh();
      }else if(name==='pointermove')brush(e);
      if(name!=='pointermove')finishBrush(name==='pointerup');
    },true);
  }
  listen(window,'keydown',e=>{
    if(previous&&e.key==='Escape'){
      e.stopImmediatePropagation();
      if(pointer?.pull||pointer?.preview||pointer?.free)finishBrush();
      else action('back');
    }
  },true);
  const query=new URLSearchParams(location.search);
  if((!query.has('view')||query.get('view')==='desk')&&!['card','article','scene'].some(key=>query.has(key))){
    if(query.get('landscape')==='1')action('landscape');
    else if(query.get('saltworks')==='1')action('ponds');
  }
  return {dispose(){
    resize.disconnect();
    signal.abort();
    if(previous) action('back');
    clearTimeout(timer);
    controls.remove();
    salt?.dispose();
    editor?.dispose();
    scene.remove(group);
    for(const mesh of [bed,top,grit])mesh.dispose();
    hex.dispose();
    grit.geometry.dispose();
    material.dispose();
  }};
}
