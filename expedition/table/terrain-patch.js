import {createTerrainEditor,touchAction} from './terrain-editor.js?v=119c';
import {salternState,bankIds,landProjection,landMesh} from './terrain-surface.js?v=119c';
import {createTerrainWater,floodedCells,resolveWater,canEvaporate} from './terrain-water.js?v=119c';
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
export function beginTerrainPull(cell,startY,min=-2,max=7) {
  const {h,water}=cell;
  function preview(y) {
    const delta=startY-y;
    const steps=Math.sign(delta)*Math.floor((Math.abs(delta)+8)/18);
    const next=Math.max(min,Math.min(max,h+steps));
    const wet=water&&next<0;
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
      if(id!==stone&&floodedCells(cells,{free:true}).has(id))return false;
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
  function snapshot() {
    const before=cells.map(({h,water})=>({h,water})),rock=stone;
    return ()=>{
      cells.forEach((cell,i)=>Object.assign(cell,before[i]));
      stone=rock;
    };
  }
  return {cells,apply,snapshot,save:()=>store(),reset,get stone(){return stone;},get damaged(){return damaged;}};
}

// The same triangulation supports the specimen, the camera and the visible mesh.
export function terrainProjection(cells){
  const land=landProjection(cells,site);
  let heights='';
  function sync(){
    const next=cells.map(c=>c.h).join(',');
    land.update(floodedCells(cells,{free:true}),heights!==next);
    heights=next;
  }
  const probe=(screen,camera)=>{sync();return land(screen,camera);};
  probe.at=point=>{sync();return land.at(point);};
  return probe;
}

export function createTerrainPatch({THREE,scene,view,camera,viewport,invalidate,storage}) {
  let editor,landscape=false,salt,works=false,guideOnSettlement=false;
  const state=terrainState(storage),{cells}=state;
  let model;
  const refresh=()=>model.draw();
  function makeModel(free){
    const data=free?state:salternState(terrainCells(),storage);
    const {cells}=data,flags=free?{free:true}:data.flags;
    let waterFrame=0;
    const land=landProjection(cells,site);
    const root=new THREE.Group();
    root.position.set(site.x,-site.y,0);
    scene.add(root);
    const ground=landMesh(THREE,cells,land);
    const water=createTerrainWater(THREE,{cells,flags,invalidate});
    const dam=free?null:createDam({THREE,group:root,cells});
    const stone=new THREE.Mesh(new THREE.DodecahedronGeometry(1,0),
      new THREE.MeshStandardMaterial({color:0x66615b,flatShading:true,roughness:.95}));
    stone.scale.set(16,13,11);
    stone.rotation.z=.44;
    root.add(ground.mesh,water.group,stone);
    let profile='',waterKey='';
    function animate(now){
      waterFrame=water.tick(now)?requestAnimationFrame(animate):0;
      invalidate();
      if(!free&&!waterFrame&&guideOnSettlement&&works&&!pointer)guide();
    }
    function draw(preview=flags){
      const next=cells.map(c=>c.h).join(',');
      const changed=profile!==next;
      const wet=floodedCells(cells,preview);
      land.update(wet,changed);
      if(changed){ground.refresh();profile=next;}
      const c=cells[free?data.stone:47];
      stone.visible=!!c;
      if(c){
        const hit=land.at({x:site.x+c.x,y:site.y+c.y});
        stone.position.set(c.x,-c.y,hit.groundZ+9);
      }
      const waterState=[next,preview.crust,preview.mask,preview.gate,...wet].join(',');
      if(waterKey!==waterState){
        waterKey=waterState;
        water.update(cells,preview);
        if(waterFrame)cancelAnimationFrame(waterFrame);
        waterFrame=water.tick(performance.now())?requestAnimationFrame(animate):0;
      }
      dam?.update({...preview,hints:true,preview:preview!==flags});
      root.updateMatrixWorld(true);
      invalidate();
    }
    function save(){
      flags.wet=resolveWater(cells,flags);
      if(flags.wet)flags.crust=false;
      draw();
      const ok=data.save();
      paint();
      if(!ok)hint(ru?'Не сохранено':'Not saved');
      else guide();
    }
    function guide(){
      if(data.damaged)return hint(ru?'Сохранение повреждено':'Invalid save');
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
      root.removeFromParent();dam?.dispose();water.dispose();ground.dispose();
      stone.geometry.dispose();stone.material.dispose();
    }
    function pick(ray,screen){
      const sample=land(screen,camera);
      const hit=ray.intersectObject(ground.mesh,false)[0];
      if(hit&&(!sample||hit.point.z>sample.z+.01))return land.faces()[hit.faceIndex].id;
      return sample?.cellId;
    }
    return {root,state:data,land,draw,save,dispose,dam,guide,pick};
  }
  const ru=document.documentElement.lang==='ru';
  const labels=ru?['Рельеф','Тянуть','Выше','Ниже','Вода','Камень','Сброс','Назад','Пруды','Подать','Затвор','Выпарить','Сначала']:
    ['Terrain','Pull','Raise','Lower','Water','Stone','Reset','Back','Ponds','Supply','Gate','Evaporate','Restart'];
  const controls=document.createElement('div');
  controls.dataset.terrain='closed';
  const dock=document.getElementById('table-toolbox');
  const host=dock.querySelector('#terrain-dock');
  const rail=dock.querySelector('.dock-d03-rail');
  let scrollLeft=0;
  const actions=['open','pull','up','down','water','stone','reset','back','ponds','supply','gate','evaporate','restart'];
  actions.push('landscape','terrain');
  labels[8]=ru?'Солеварня':'Saltworks';
  labels.push(ru?'Остров':'Island',ru?'Свободно':'Free');
  let previous,tool='pull',pointer,confirmUntil=0,timer;
  const signal=new AbortController();
  const listen=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{signal:signal.signal,capture});
  const buttons=actions.map((key,i)=>{
    const el=document.createElement('button');
    el.type='button';
    el.dataset.terrainAction=key;
    const icon=document.createElement('span');
    icon.textContent=['⬡','↕','↑','↓','≈','◆','↺','↩','≋','≈','⇅','☀','↺','⛰','⬡'][i];
    icon.setAttribute('aria-hidden','true');
    el.append(icon,labels[i]);
    if(i)controls.append(el);
    if(key==='back')touchAction(el,signal.signal);
    listen(el,'click',()=>action(key));
    return el;
  });
  const message=document.createElement('span');
  message.setAttribute('role','status');
  controls.append(message);
  host.append(controls);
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
    if(gesture.restore&&!commit){
      if(gesture.changed){gesture.restore();refresh();}
      return;
    }
    if((gesture.pull?.changed||gesture.changed)&&!state.save())hint(ru?'Не сохранено':'Not saved');
  }
  function paint() {
    const open=Boolean(previous);
    if(open&&host.hidden)scrollLeft=rail.scrollLeft;
    host.hidden=!open;
    if(open&&!landscape)dock.dataset.terrainDock=works?'saltworks':'terrain';
    if(!open&&dock.hasAttribute('data-terrain-dock')){
      delete dock.dataset.terrainDock;
      rail.scrollLeft=scrollLeft;
    }
    controls.dataset.terrain=landscape?'landscape':works?'saltworks':open?tool:'closed';
    buttons.forEach((el,i)=>{
      el.hidden=landscape||(works?!['supply','gate','evaporate','restart','back','landscape','terrain'].includes(actions[i]):open?i===0||i>8&&actions[i]!=='landscape':i!==0);
      if(works&&actions[i]==='gate')el.lastChild.textContent=salt.state.flags.gate?(ru?'Закрыть':'Close'):(ru?'Открыть':'Open');
      if(works&&actions[i]==='supply')el.lastChild.textContent=salt.state.flags.supply?(ru?'Отсечь':'Stop'):(ru?'Подать':'Supply');
      el.disabled=works&&(actions[i]==='gate'&&!(salt.state.flags.mask&2)||
        actions[i]==='evaporate'&&!canEvaporate(salt.state.cells,salt.state.flags));
      const active=works?['supply','gate'].includes(actions[i])&&salt.state.flags[actions[i]]:actions[i]===tool;
      if(i>=1&&i<=5||actions[i]==='gate'||actions[i]==='supply')el.setAttribute('aria-pressed',String(active));
    });
    if(landscape)editor.paint();
  }
  let fitted;
  function centerPose(){
    const {zoom,zoomTilt,manualPitch,side,roll}=camera.pose;
    return {...camera.toWorld({x:viewport.clientWidth/2,y:viewport.clientHeight/2},0),
      zoom,zoomTilt,manualPitch,side,roll,azimuth:camera.pose.azimuth||0};
  }
  function focus(){
    const w=viewport.clientWidth,h=viewport.clientHeight;
    camera.stop();
    // Measure the permanent dock, not the animated offset of its contents.
    const top=14,bottom=h-dock.offsetHeight-14,available=Math.max(120,bottom-top);
    const center={x:(w-52)/2,y:(top+bottom)/2};
    if(landscape){
      const zoom=Math.max(.17,Math.min(1.64,(w-78)/725,available/595));
      camera.set(camera.anchored(site,{x:center.x,y:center.y+zoom*10},zoom,
        {zoomTilt:0,manualPitch:39,side:.04,roll:0}));
    }else if(works){
      const zoom=Math.min(2.2,(w-76)/310,available/223);
      camera.set(camera.anchored({x:site.x+60,y:site.y+110},{x:center.x,y:center.y+zoom*20},zoom,
        {zoomTilt:0,manualPitch:36,side:.08,roll:0}));
    }else camera.set(camera.anchored(site,center,Math.min(1.35,(w-81)/620,available/525),
      {zoomTilt:0,manualPitch:36,side:.16,roll:0}));
    fitted=centerPose();
  }
  function action(key) {
    finishBrush();
    if(key!=='reset'&&key!=='restart')hint();
    if(key==='open'&&!previous||key==='terrain'){
      if(salt)salt.root.visible=false;
      editor?.hide();
      landscape=false;works=false;
      previous??={...camera.pose};
      camera.terrainReturnPose=previous;
      model??=makeModel(true);
      camera.terrainSurface=model.land;
      model.root.visible=true;paint();
      focus();
      refresh();
      if(state.damaged)hint(ru?'Сохранение повреждено. Для замены нажми «Сброс».':'Invalid saved terrain. Reset to replace.');
      else if(tool==='pull')hint(ru?'Тяни секцию вверх или вниз':'Drag a section up or down',true);
    } else if(key==='landscape'){
      editor??=createTerrainEditor({THREE,scene,site,storage,controls,viewport,ru,invalidate,listen,hint,
        dock,signal:signal.signal,build:query.get('build')==='1',
        leave:()=>action('back'),terrain:action,stop:()=>finishBrush()});
      previous??={...camera.pose};
      camera.terrainReturnPose=previous;
      camera.terrainSurface=editor.surface;
      if(model)model.root.visible=false;
      if(salt)salt.root.visible=false;
      works=false;
      landscape=true;

      editor.show();paint();focus();
    } else if(key==='ponds'){
      salt??=makeModel(false);
      previous??={...camera.pose};
      camera.terrainReturnPose=previous;
      camera.terrainSurface=salt.land;
      editor?.hide();
      landscape=false;
      works=true;
      if(model)model.root.visible=false;
      salt.root.visible=true;paint();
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
      resume=landscape?'landscape':works?'ponds':'open';
      dock.dataset.terrainResume=landscape?'landscape':works?'saltworks':'terrain';
      if(salt)salt.root.visible=false;
      editor?.hide();

      landscape=false;
      works=false;
      camera.stop();
      if(model)model.root.visible=false;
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
      if(tool==='water')hint(ru?'Касание добавляет или убирает источник':'Tap to add or remove a source',true);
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
  const dockResize=new ResizeObserver(()=>{
    if(!previous||pointer||!fitted)return;
    const pose=centerPose();
    if(Object.keys(pose).every(k=>Math.abs(fitted[k]-pose[k])<1e-5))focus();
  });
  dockResize.observe(host);
  listen(window,'pagehide',()=>finishBrush(),true);
  listen(window,'blur',()=>finishBrush());
  listen(window,'pointerdown',e=>{
    if(!pointer||pointer.id===e.pointerId)return;
    if(e.pointerType==='touch'&&!e.isPrimary&&viewport.contains(e.target)){
      // Roll back the first finger's preview and let the desk reclaim both
      // contacts in the same pointerdown.
      finishBrush();
      return;
    }
    e.stopImmediatePropagation();
    e.preventDefault();
    finishBrush();
  },true);
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  function hit(e) {
    const box=viewport.getBoundingClientRect();
    if(landscape){
      if(!pointer&&editor.selecting&&e.type==='pointerdown'){
        ndc.set((e.clientX-box.left)*2/box.width-1,1-(e.clientY-box.top)*2/box.height);
        ray.setFromCamera(ndc,view);
        const house=editor.pickHouse(ray);
        if(house)return {local:{x:house[0],y:house[1]},house:true};
        const plant=editor.removing&&editor.pickPlant(ray);
        if(plant)return {local:{x:plant[0],y:plant[1]},plant:true};
      }
      return editor.surface({x:e.clientX-box.left,y:e.clientY-box.top},camera)??undefined;
    }
    ndc.set((e.clientX-box.left)*2/box.width-1,1-(e.clientY-box.top)*2/box.height);
    ray.setFromCamera(ndc,view);
    if(works){
      const edge=salt.dam.pick(ray);
      if(edge!==null)return {edge};
      const bank=bankIds.indexOf(salt.pick(ray,{x:e.clientX-box.left,y:e.clientY-box.top}));
      return bank<0?undefined:{bank};
    }
    return model.pick(ray,{x:e.clientX-box.left,y:e.clientY-box.top});
  }
  function editSalt(e,hitInfo){
    const {preview,bank,startY}=pointer;
    if(Math.hypot(e.clientX-pointer.startX,e.clientY-startY)>9)pointer.tapGate=false;
    if(bank!==undefined){
      if(!pointer.bankPull.preview(e.clientY))return;
      const h=salt.state.cells[bankIds[bank]].h;
      preview.bank[bank]=h;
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
    if(!previous||e.button!==0||e.altKey||e.target.closest('button,input,a')||e.isPrimary===false)return;
    if(e.pointerType==='touch'&&document.querySelector('[data-touch-orbit][aria-pressed="true"]'))return;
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
      if(cellId.bank!==undefined)pointer.bankPull=beginTerrainPull(salt.state.cells[bankIds[cellId.bank]],e.clientY,-1,3);
      editSalt(e,cellId);
      return;
    }
    if(tool==='pull'){
      pointer={id:e.pointerId,pull:beginTerrainPull(cells[cellId],e.clientY)};
      return;
    }
    pointer={id:e.pointerId,visited:new Set(),restore:state.snapshot()};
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
  let resume=query.get('terrain')==='1'?'open':'landscape';
  if((!query.has('view')||query.get('view')==='desk')&&!['card','article','scene'].some(key=>query.has(key))){
    if(query.get('landscape')==='1')action('landscape');
    else if(query.get('saltworks')==='1')action('ponds');
  }
  return {open(key='resume'){
    if(!previous)action(key==='resume'?resume:key);
  },dispose(){
    resize.disconnect();dockResize.disconnect();
    signal.abort();
    if(previous) action('back');
    clearTimeout(timer);
    controls.remove();
    salt?.dispose();
    editor?.dispose();
    model?.dispose();
  }};
}
