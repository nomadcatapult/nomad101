import {createGrid,groundMesh,startStroke,terrainProbe} from './terrain-surface-grid.js?v=116c';
import {createContacts} from './terrain-contact.js?v=116c';
import {createDams,validDams} from './terrain-dam.js?v=116c';
import {createLandscapeWater,validFloodSources} from './terrain-flood.js?v=116c';
import {createRoads,validRoads,roadGap} from './terrain-path.js?v=116c';
import {createWalls,validWalls,wallNear} from './terrain-wall.js?v=116c';
import {createHouses,validHouses} from './terrain-house.js?v=116c';
import {createHouseEdit} from './terrain-house-edit.js?v=116c';
import {createGarden,validPlants} from './terrain-garden.js?v=116c';
import {createBoundary} from './terrain-boundary.js?v=116c';

const storageKey='nomad101.landscape.v1';
export function validLandscape(v){
  return !!v&&typeof v==='object'&&Object.keys(v).every(k=>['version','heights','paths','sources','roads','walls','houses','plants'].includes(k))&&v.version===1&&
    (!('plants' in v)||validPlants(v.plants))&&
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

export function createTerrainEditor({THREE,scene,site,storage,controls,viewport,ru,invalidate,listen,hint,leave,terrain,stop,signal,build,dock}){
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
  const boundary=createBoundary(THREE,root,grid,water);
  const garden=createGarden(THREE,root,grid,data?.plants,{water,blocked(x,y,kind){
    const size=kind?6:10;
    return houses.houses.some(([a,b])=>Math.hypot(a-x,b-y)<size+28)||wallNear(walls.walls,x,y,size+5)||
      roads.roads.some(r=>roadGap(r,x,y)<size)||dams.paths.some(points=>roadGap({points,width:12},x,y)<size);
  }});
  const houses=createHouses(THREE,root,grid,data?.houses,{water,dams,roads:()=>roads.roads,
    treeNear:garden.near,wallNear:(x,y)=>wallNear(walls.walls,x,y,32)});
  const surface=terrainProbe(grid,site,water);
  const contacts=createContacts(THREE,root,grid);
  function shade(){
    const h=houses.houses,w=walls.walls,r=roads.roads;
    contacts.refresh(h,w,r,garden.plants);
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
  let section=build?'build':'ground',tool=build?'road':'raise',confirmUntil=0,active=null;
  let models=false,automatic=true;
  const modes={ground:['raise','lower','flat','models'],water:['fill','drain','dam','erase'],
    build:['road','wall','house','tree','bush','remove']};
  const panel=document.createElement('div');
  panel.className='terrain-editor';
  controls.append(panel);
  const tabs=document.createElement('div');
  tabs.className='terrain-tabs';
  panel.append(tabs);
  const housePanel=document.createElement('div');
  housePanel.className='terrain-house-edit';panel.append(housePanel);
  const houseEdit=createHouseEdit({houses,panel:housePanel,ru,signal,hint,invalidate,treeNear:garden.near,commit(callback){
    if(active)return false;
    const before=snapshot();
    if(!callback())return false;
    shade();remember(before);save();paint();invalidate();return true;
  }});
  const instructions={
    road:['Проведи дорожку по земле','Draw a path on the land'],
    wall:['Пересеки дорожку стеной для прохода','Cross a path to make a gate'],
    house:['Коснись суши или выбери дом','Tap dry land or select a house'],
    tree:['Коснись суши или проведи аллею','Tap dry land or draw a row of trees'],
    bush:['Коснись суши или проведи изгородь','Tap dry land or draw a hedge'],
    remove:['Коснись постройки или растения','Tap a structure or plant'],
    raise:['Проведи, чтобы поднять землю','Drag to raise land'],
    lower:['Проведи, чтобы вырыть русло','Drag to dig a channel'],
    flat:['Начни там, где нужна эта высота','Start at the desired height'],
    dam:['Перегороди русло дамбой','Draw a dam across the channel'],
    erase:['Проведи по дамбе, чтобы убрать','Drag over a dam to erase'],
    fill:['Коснись ямы. Ползунок задаёт уровень вручную','Tap a hollow. The slider sets a manual level'],
    drain:['Коснись воды, чтобы осушить','Tap water to drain']
  };
  const buttons=new Map();
  for(const [key,icon,labels] of [
    ['ground','',['Земля','Land']],['water','',['Вода','Water']],['build','',['Строить','Build']],
    ['back','↩',['Назад','Back']],
    ['road','〰',['Тропа','Path']],['wall','▥',['Стена','Wall']],['house','⌂',['Дом','House']],
    ['tree','♠',['Дерево','Tree']],['bush','♣',['Куст','Bush']],['remove','×',['Снести','Remove']],
    ['terrain','⬡',['Гексы','Hexes']],['ponds','☀',['Солеварня','Saltworks']],
    ['raise','↑',['Выше','Raise']],['lower','↓',['Ниже','Lower']],['flat','═',['Ровно','Level']],
    ['fill','≈',['Залить','Flood']],['drain','∅',['Сушить','Drain']],
    ['dam','╱',['Дамба','Dam']],['erase','×',['Снести','Erase']],
    ['undo','↶',['Отмена','Undo']],['reset','↺',['Сброс','Reset']],['models','▤',['Макеты','Models']]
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
      if(key==='back'){
        if(!models)return leave();
        models=false;paint();return;
      }
      if(key==='models'){models=true;hint(ru?'Отдельные макеты со своими сохранениями':'Separate models with their own saves',true);paint();return;}
      if(key==='terrain'||key==='ponds'){models=false;return terrain(key);}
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
          section=key;
          tool=modes[section][0];
        }else tool=key;
        if(tool==='fill'){automatic=true;level.change();}
        hint(instructions[tool][ru?0:1]);
      }
      paint();
    });
  }
  function slider(name,label,min,max,value,step){
    const row=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input');
    input.type='range';input.setAttribute('data-landscape-'+name,'');
    Object.assign(input,{min,max,value,step});
    const change=()=>{text.textContent=name==='level'&&automatic?(ru?'Авто':'Auto'):label+' '+input.value;};
    listen(input,'input',()=>{
      if(confirmUntil){confirmUntil=0;hint();}
      if(name==='level'){
        automatic=false;
        hint(ru?'Коснись ямы. «Залить» вернёт автоматический уровень':'Tap a hollow. Press Flood to return to auto');
      }
      change();
    });change();
    row.append(text,input);panel.append(row);
    return {input,row,change};
  }
  const radius=slider('radius',ru?'Радиус':'Radius',20,115,60,5);
  const width=slider('width',ru?'Ширина':'Width',12,56,28,2);
  const level=slider('level',ru?'Уровень':'Level',9,139,52,1);
  function paint(){
    dock.dataset.terrainDock=section==='build'?'build':'landscape';
    panel.dataset.section=models?'models':section;
    tabs.hidden=models;
    panel.hidden=false;
    for(const [key,b] of buttons){
      const tab=Object.hasOwn(modes,key);
      const on=tab?section===key:key===tool;
      b.hidden=models?!['back','terrain','ponds'].includes(key):
        !tab&&!['back','undo','reset'].includes(key)&&!modes[section].includes(key);
      if(key in instructions||tab)b.setAttribute('aria-pressed',String(on));
      b.disabled=key==='undo'&&!history.length;
    }
    radius.row.hidden=models||!['raise','lower','flat'].includes(tool);
    width.row.hidden=tool!=='road';
    level.row.hidden=tool!=='fill';
    houseEdit.show(tool==='house');
  }
  function snapshot(){
    const state={version:1,heights:Array.from(grid.heights),paths:dams.paths,sources:water.save()};
    for(const [key,items] of [['roads',roads.roads],['walls',walls.walls],['houses',houses.houses],['plants',garden.plants]]){
      if(items.length)state[key]=items;
    }
    return state;
  }
  function restore(old){
    grid.heights.set(old.heights);land.refresh();dams.restore(old.paths);water.restore(old.sources);
    houseEdit.clear();garden.restore(old.plants??[]);boundary.refresh();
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
      houseEdit.begin(hit);shade();invalidate();
    }else if(tool==='remove'){
      const {x,y}=point;
      if(!hit.house&&garden.erase(x,y))active.changed=true;
      else if(houses.erase(x,y))active.changed=true;
      // A gateway still has a hidden wall centre line. Pick the road there.
      else if(!roads.roads.some(r=>roadGap(r,x,y)<=0)&&walls.erase(x,y)){active.wall=true;active.changed=true;}
      else if(roads.erase(x,y)){walls.refresh(roads.roads);active.changed=true;}
      if(!active.changed)hint(instructions.remove[ru?0:1]);
      else shade();
      invalidate();
    }else if(tool==='fill'||tool==='drain'){
      const auto=tool==='fill'&&automatic;
      const z=auto?water.basin(point.x,point.y):Number(level.input.value);
      active.changed=tool==='fill'?z!==null&&water.fill(point.x,point.y,z):water.remove(point.x,point.y);
      if(active.changed){boundary.refresh();land.details(houses.houses,walls.walls,roads.roads,water);}
      if(auto&&active.changed){
        level.input.value=String(z);
        hint(ru?'Вода до края впадины · '+z:'Basin filled to '+z);
      }else if(auto)hint(hit.water?(ru?'Здесь уже вода. Измени уровень ползунком':'Water here. Adjust the slider'):
        (ru?'Нет замкнутой ямы. Задай уровень ползунком':'No closed basin. Set a manual level'));
      else if(!active.changed)hint(tool==='fill'?(ru?'Подними уровень или выбери низину':'Choose a lower point or raise the level'):(ru?'Коснись заполненной области':'Tap a flooded area'));
      invalidate();
    }else{
      if(['raise','lower','flat'].includes(tool))active.brush=startStroke(grid,tool,Number(radius.input.value),point);
      move(hit);
    }
  }
  function move(hit){
    if(!active||!hit||['fill','drain','remove'].includes(tool))return;
    const p=hit.local;
    if(tool==='house'){houseEdit.move(hit);shade();invalidate();return;}
    if(tool==='tree'||tool==='bush'){
      if(garden.place(p.x,p.y,tool==='bush'?1:0)){
        active.changed=true;shade();invalidate();
      }
      return;
    }
    if(tool==='road'||tool==='wall'){
      const changed=tool==='road'?roads.stroke(p.x,p.y,Number(width.input.value)):walls.stroke(p.x,p.y,houses.houses,water,()=>{
        if(!active.shore)hint(ru?'Стены ставятся на суше. В воде нужна дамба':'Walls need dry ground. Use a dam in water');
        active.shore=true;
      });
      if(changed){
        if(tool==='road')walls.refresh(roads.roads);
        shade();
        active.changed=true;invalidate();
      }
      return;
    }
    if(active.brush){
      if(!active.brush(p))return;
      land.refresh();dams.refresh();roads.refresh();walls.refresh(roads.roads);houses.refresh();garden.refresh();
    }else if(!dams.stroke(p.x,p.y,tool==='erase'))return;
    active.changed=true;
    water.update();boundary.refresh();
    if(active.brush)shade();
    else land.details(houses.houses,walls.walls,roads.roads,water);
    if(tool==='lower')active.dry=water.at(p.x,p.y)==null;
    invalidate();
  }
  function end(commit){
    if(!active)return;
    hover();
    const {before}=active;
    if(tool==='house'){active.changed=houseEdit.end(commit);shade();invalidate();}
    if(commit&&active.changed&&active.dry)hint(ru?'Вода → Залить. Коснись ямы или пророй канал к морю':'Water → Flood. Tap the pit or dig to the sea');
    if(commit&&!active.changed&&(tool==='tree'||tool==='bush'))hint(ru?'Нужно свободное место на суше':'Find open dry ground');
    if(tool==='road')roads.end();
    if(tool==='wall'||active.wall)active.changed=walls.end(commit);
    if(tool==='dam'||tool==='erase'){
      active.changed=dams.end(commit);water.update();invalidate();
    }
    if(!commit)restore(before);
    else if(active.changed){remember(before);save();}
    active=null;paint();
  }
  return {root,surface,begin,move,end,paint,hover,get removing(){return tool==='remove';},
    get selecting(){return tool==='house'||tool==='remove';},pickHouse:houses.pick,pickPlant:garden.pick,
    show(){
      root.visible=true;paint();
      hint(damaged?(ru?'Сохранение повреждено':'Invalid save'):instructions[tool][ru?0:1],true);
      invalidate();
    },
    hide(){confirmUntil=0;models=false;houseEdit.clear();hover();root.visible=false;panel.hidden=true;},
    dispose(){
      circle.dispose();rim.material.dispose();
      garden.dispose();boundary.dispose();
      panel.remove();contacts.dispose();houses.dispose();walls.dispose();roads.dispose();dams.dispose();water.dispose();land.dispose();root.removeFromParent();
    }};
}
