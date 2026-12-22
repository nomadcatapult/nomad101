import {createGrid,groundMesh,startStroke,terrainProbe} from './terrain-surface-grid.js?v=115e';
import {createContacts} from './terrain-contact.js?v=115e';
import {createDams,validDams} from './terrain-dam.js?v=115e';
import {createLandscapeWater,validFloodSources} from './terrain-flood.js?v=115e';
import {createRoads,validRoads,roadGap} from './terrain-path.js?v=115e';
import {createWalls,validWalls,wallNear} from './terrain-wall.js?v=115e';
import {createHouses,validHouses} from './terrain-house.js?v=115e';

const storageKey='nomad101.landscape.v1';
export function validLandscape(v){
  return !!v&&typeof v==='object'&&Object.keys(v).every(k=>['version','heights','paths','sources','roads','walls','houses'].includes(k))&&v.version===1&&
    (!('roads' in v)||validRoads(v.roads))&&(!('walls' in v)||validWalls(v.walls))&&(!('houses' in v)||validHouses(v.houses))&&
    Array.isArray(v.heights)&&v.heights.length===4225&&
    v.heights.every(h=>Number.isInteger(h)&&h>=8&&h<=138)&&validDams(v.paths)&&validFloodSources(v.sources,4225);
}

// Some touch strokes finish without a compatibility click. Cancel its synthesis
// only on undo and back and dispatch one activation for each completed tap.
export function touchAction(button,signal){
  let touch;
  const capture={capture:true,passive:true,signal};
  window.addEventListener('touchstart',e=>{
    touch=e.touches.length===1&&!button.disabled&&button.contains(e.target)?e.changedTouches[0]:null;
  },capture);
  window.addEventListener('touchcancel',()=>{touch=null;},capture);
  const valid=t=>touch&&t.identifier===touch.identifier&&Math.hypot(t.clientX-touch.clientX,t.clientY-touch.clientY)<=10&&
    button.contains(document.elementFromPoint(t.clientX,t.clientY));
  button.addEventListener('touchmove',e=>{if(!valid(e.changedTouches[0]))touch=null;},{passive:true,signal});
  button.addEventListener('touchend',e=>{
    const tap=valid(e.changedTouches[0])&&!e.touches.length&&!e.defaultPrevented;
    touch=null;
    if(!e.cancelable)return;
    e.preventDefault();
    if(tap)button.click();
  },{passive:false,signal});
}

export function createTerrainEditor({THREE,scene,site,storage,controls,viewport,ru,invalidate,listen,hint,leave,stop,signal,build,dock}){
  let damaged=false,data;
  try{
    const text=storage.getItem(storageKey);
    if(text!=null){
      if(typeof text!=='string'||text.length>98304)throw Error();
      const parsed=JSON.parse(text);
      if(!validLandscape(parsed))throw Error();
      data=parsed;
    }
  }catch{damaged=true;}
  const grid=createGrid(data?.heights),root=new THREE.Group();
  root.position.set(site.x,-site.y,0);
  scene.add(root);
  const land=groundMesh(THREE,grid);
  root.add(land.mesh);
  const dams=createDams(THREE,root,grid,data?.paths??[]);
  const water=createLandscapeWater({THREE,group:root,grid,rim:land.rim,blocked:dams.blocks,cut:dams.cut,initial:data?.sources??[[0,38]]});
  const roads=createRoads(THREE,root,grid,data?.roads);
  const walls=createWalls(THREE,root,grid,data?.walls,roads.roads);
  const houses=createHouses(THREE,root,grid,data?.houses,{water,dams,roads:()=>roads.roads,
    wallNear:(x,y)=>wallNear(walls.walls,x,y,32)});
  const surface=terrainProbe(grid,site,water);
  const contacts=createContacts(THREE,root,grid);
  function shade(){
    const h=houses.houses,w=walls.walls,r=roads.roads;
    contacts.refresh(h,w,r);
    land.details(h,w,r,water);
  }
  shade();
  const circle=new THREE.RingGeometry(1,2,72);
  const rim=new THREE.Mesh(circle,new THREE.MeshBasicMaterial({color:0xfff6cd,side:THREE.DoubleSide}));
  rim.frustumCulled=false;
  rim.visible=false;root.add(rim);
  function hover(hit){
    if(!hit||!['raise','lower','flat','road'].includes(tool)){
      if(rim.visible){rim.visible=false;invalidate();}
      return;
    }
    const position=circle.attributes.position,extent=tool==='road'?Number(width.input.value)/2:Number(radius.input.value);
    for(let i=0;i<position.count;i++){
      const angle=i%73*Math.PI/36,r=extent+(i<73?-2:2);
      const x=Math.min(320,Math.max(-320,hit.local.x+r*Math.cos(angle)));
      const y=Math.min(320,Math.max(-320,hit.local.y+r*Math.sin(angle)));
      const h=surface.at({x:site.x+x,y:site.y+y});
      position.setXYZ(i,x,-y,h.z+1.1);
    }
    position.needsUpdate=true;rim.visible=true;invalidate();
  }
  listen(viewport,'pointerleave',()=>hover());
  const history=[];
  let tool=build?'road':'raise',confirmUntil=0,active=null;
  const panel=document.createElement('div');
  panel.className='terrain-editor';
  controls.append(panel);
  const tabs=document.createElement('div');
  tabs.className='terrain-tabs';
  panel.append(tabs);
  const instructions={
    road:['Проведи дорожку по земле','Draw a path on the land'],
    wall:['Пересеки дорожку стеной для прохода','Cross a path to make a gate'],
    house:['Коснись свободного места на суше','Tap an open patch of dry land'],
    remove:['Коснись дома, стены или дорожки','Tap a house, wall or path'],
    raise:['Проведи, чтобы поднять землю','Drag to raise land'],
    lower:['Проведи, чтобы вырыть русло','Drag to dig a channel'],
    flat:['Начни там, где нужна эта высота','Start at the desired height'],
    dam:['Проведи линию дамбы','Draw a dam'],
    erase:['Проведи по дамбе, чтобы убрать','Drag over a dam to erase'],
    fill:['Коснись низины ниже уровня воды','Tap below the water level'],
    drain:['Коснись воды, чтобы осушить','Tap water to drain']
  };
  const buttons=new Map();
  for(const [key,icon,labels] of [
    ['ground','',['Земля','Land']],['build','',['Строить','Build']],
    ['road','〰',['Тропа','Path']],['wall','▥',['Стена','Wall']],['house','⌂',['Дом','House']],['remove','×',['Снести','Remove']],
    ['raise','↑',['Выше','Raise']],['lower','↓',['Ниже','Lower']],['flat','═',['Ровно','Level']],
    ['dam','╱',['Дамба','Dam']],['erase','×',['Снести','Erase']],['fill','≈',['Залить','Flood']],
    ['drain','∅',['Сушить','Drain']],['undo','↶',['Отмена','Undo']],['reset','↺',['Сброс','Reset']],['back','↩',['Назад','Back']]
  ]){
    const b=document.createElement('button');
    b.type='button';b.dataset.landscapeAction=key;
    const mark=document.createElement('span');
    mark.setAttribute('aria-hidden','true');mark.textContent=icon;
    if(icon){b.append(mark,labels[ru?0:1]);panel.append(b);}
    else{
      b.textContent=labels[ru?0:1];tabs.append(b);
    }
    if(key==='undo'||key==='back')touchAction(b,signal);
    buttons.set(key,b);
    listen(b,'click',()=>{
      stop();
      hover();
      hint();
      if(key!=='reset')confirmUntil=0;
      if(key==='back')return leave();
      if(key==='undo'){
        if(history.length){restore(history.pop());save();}
      }else if(key==='reset'){
        if(performance.now()>=confirmUntil){
          confirmUntil=performance.now()+3200;
          hint(ru?'Повтори для сброса пейзажа':'Tap again to reset landscape');
          return;
        }
        confirmUntil=0;
        remember(snapshot());
        restore({heights:createGrid().heights,paths:[],sources:[[0,38]]});
        save(true);
      }else{
        if(!icon){
          build=key==='build';
          tool=build?'road':'raise';
        }else tool=key;
        hint(instructions[tool][ru?0:1]);
      }
      paint();
    });
  }
  function slider(name,label,min,max,value,step){
    const row=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input');
    input.type='range';input.setAttribute('data-landscape-'+name,'');
    Object.assign(input,{min,max,value,step});
    const change=()=>{text.textContent=label+' '+input.value;};
    listen(input,'input',()=>{
      if(confirmUntil){confirmUntil=0;hint();}
      change();
    });change();
    row.append(text,input);panel.append(row);
    return {input,row};
  }
  const radius=slider('radius',ru?'Радиус':'Radius',20,115,60,5);
  const width=slider('width',ru?'Ширина':'Width',12,56,28,2);
  const level=slider('level',ru?'Уровень':'Level',9,139,52,1);
  function paint(){
    dock.dataset.terrainDock=build?'build':'landscape';
    panel.hidden=false;
    for(const [key,b] of buttons){
      const tab=key==='ground'||key==='build';
      const on=tab?build===(key==='build'):key===tool;
      b.hidden=key in instructions&&build!==['road','wall','house','remove'].includes(key);
      if(key in instructions||tab)b.setAttribute('aria-pressed',String(on));
      b.disabled=key==='undo'&&!history.length;
    }
    radius.row.hidden=!['raise','lower','flat'].includes(tool);
    width.row.hidden=tool!=='road';
    level.row.hidden=tool!=='fill';
  }
  function snapshot(){
    const state={version:1,heights:Array.from(grid.heights),paths:dams.paths,sources:water.save()};
    for(const [key,items] of [['roads',roads.roads],['walls',walls.walls],['houses',houses.houses]]){
      if(items.length)state[key]=items;
    }
    return state;
  }
  function restore(old){
    grid.heights.set(old.heights);land.refresh();dams.restore(old.paths);water.restore(old.sources);
    roads.restore(old.roads??[]);walls.restore(old.walls??[],roads.roads);houses.restore(old.houses??[]);shade();invalidate();
  }
  function save(reset=false){
    try{
      if(damaged&&!reset)throw Error();
      const v=snapshot();
      if(!validLandscape(v))throw Error();
      storage.setItem(storageKey,JSON.stringify(v));
      damaged=false;
    }catch{hint(ru?'Пейзаж не сохранён':'Landscape not saved');}
  }
  function remember(prev){history.push(prev);if(history.length>12)history.shift();}
  function begin(hit){
    confirmUntil=0;
    const point=hit.local;
    active={before:snapshot(),changed:false};
    if(tool==='house'){
      active.changed=houses.place(point.x,point.y);
      if(active.changed)shade();
      if(!active.changed)hint(ru?'Нужно свободное место на суше':'Find open dry ground');
      invalidate();
    }else if(tool==='remove'){
      const {x,y}=point;
      if(houses.erase(x,y))active.changed=true;
      // A gateway still has a hidden wall centre line. Pick the road there.
      else if(!roads.roads.some(r=>roadGap(r,x,y)<=0)&&walls.erase(x,y)){active.wall=true;active.changed=true;}
      else if(roads.erase(x,y)){walls.refresh(roads.roads);active.changed=true;}
      if(!active.changed)hint(instructions.remove[ru?0:1]);
      else shade();
      invalidate();
    }else if(tool==='fill'||tool==='drain'){
      active.changed=tool==='fill'?water.fill(point.x,point.y,Number(level.input.value)):water.remove(point.x,point.y);
      if(active.changed)land.details(houses.houses,walls.walls,roads.roads,water);
      if(!active.changed)hint(tool==='fill'?(ru?'Подними уровень или выбери низину':'Choose a lower point or raise the level'):(ru?'Коснись заполненной области':'Tap a flooded area'));
      invalidate();
    }else{
      if(['raise','lower','flat'].includes(tool))active.brush=startStroke(grid,tool,Number(radius.input.value),point);
      move(hit);
    }
  }
  function move(hit){
    if(!active||!hit||['fill','drain','house','remove'].includes(tool))return;
    const p=hit.local;
    if(tool==='road'||tool==='wall'){
      const changed=tool==='road'?roads.stroke(p.x,p.y,Number(width.input.value)):walls.stroke(p.x,p.y,houses.houses);
      if(changed){
        if(tool==='road')walls.refresh(roads.roads);
        shade();
        active.changed=true;invalidate();
      }
      return;
    }
    if(active.brush){
      if(!active.brush(p))return;
      land.refresh();dams.refresh();roads.refresh();walls.refresh(roads.roads);houses.refresh();
    }else if(!dams.stroke(p.x,p.y,tool==='erase'))return;
    active.changed=true;
    water.update();
    if(active.brush)shade();
    else land.details(houses.houses,walls.walls,roads.roads,water);
    invalidate();
  }
  function end(commit){
    if(!active)return;
    hover();
    const {before}=active;
    if(tool==='road')roads.end();
    if(tool==='wall'||active.wall)active.changed=walls.end(commit);
    if(tool==='dam'||tool==='erase'){
      active.changed=dams.end(commit);water.update();invalidate();
    }
    if(!commit)restore(before);
    else if(active.changed){remember(before);save();}
    active=null;paint();
  }
  return {root,surface,begin,move,end,paint,hover,get removing(){return tool==='remove';},pickHouse:houses.pick,
    show(){
      root.visible=true;paint();
      hint(damaged?(ru?'Сохранение повреждено':'Invalid save'):instructions[tool][ru?0:1],true);
      invalidate();
    },
    hide(){confirmUntil=0;hover();root.visible=false;panel.hidden=true;},
    dispose(){
      circle.dispose();rim.material.dispose();
      panel.remove();contacts.dispose();houses.dispose();walls.dispose();roads.dispose();dams.dispose();water.dispose();land.dispose();root.removeFromParent();
    }};
}
