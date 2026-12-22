import {createGrid,groundMesh,startStroke,terrainProbe} from './terrain-surface-grid.js?v=113b';
import {createDams,validDams} from './terrain-dam.js?v=113b';
import {createLandscapeWater,validFloodSources} from './terrain-flood.js?v=113b';

const storageKey='nomad101.landscape.v1';
export function validLandscape(v){
  return !!v&&typeof v==='object'&&Object.keys(v).length===4&&v.version===1&&
    Array.isArray(v.heights)&&v.heights.length===4225&&
    v.heights.every(h=>Number.isInteger(h)&&h>=8&&h<=138)&&validDams(v.paths)&&validFloodSources(v.sources,4225);
}

export function createTerrainEditor({THREE,scene,site,storage,controls,viewport,ru,invalidate,listen,hint,leave,stop}){
  let damaged=false,data;
  try{
    const text=storage.getItem(storageKey);
    if(text!=null){
      if(typeof text!=='string'||text.length>65536)throw Error();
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
  const water=createLandscapeWater({THREE,group:root,grid,blocked:dams.blocks,cut:dams.cut,initial:data?.sources??[[0,38]]});
  const surface=terrainProbe(grid,site,water);
  const circle=new THREE.RingGeometry(1,2,72);
  const rim=new THREE.Mesh(circle,new THREE.MeshBasicMaterial({color:0xfff6cd,side:THREE.DoubleSide}));
  rim.frustumCulled=false;
  rim.visible=false;root.add(rim);
  function hover(hit){
    if(!hit||!['raise','lower','flat'].includes(tool)){
      if(rim.visible){rim.visible=false;invalidate();}
      return;
    }
    const position=circle.attributes.position,extent=Number(radius.input.value);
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
  let tool='raise',confirmUntil=0,active=null;
  const panel=document.createElement('div');
  panel.style.cssText='display:grid;gap:1px;align-items:stretch';
  controls.append(panel);
  const instructions={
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
    ['raise','↑',['Выше','Raise']],['lower','↓',['Ниже','Lower']],['flat','═',['Ровно','Level']],
    ['dam','╱',['Дамба','Dam']],['erase','×',['Снести','Erase']],['fill','≈',['Залить','Flood']],
    ['drain','∅',['Сушить','Drain']],['undo','↶',['Отмена','Undo']],['reset','↺',['Сброс','Reset']],['back','↩',['Назад','Back']]
  ]){
    const b=document.createElement('button');
    b.type='button';b.dataset.landscapeAction=key;
    b.style.cssText='cursor:pointer;min-height:42px;min-width:0;padding:2px 0;color:inherit;background:transparent;border:none;border-radius:9px;font:600 10px system-ui';
    const mark=document.createElement('span');
    mark.style.cssText='display:block;font:18px/20px system-ui';mark.textContent=icon;
    b.append(mark,labels[ru?0:1]);panel.append(b);buttons.set(key,b);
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
        tool=key;
        hint(instructions[tool][ru?0:1]);
      }
      paint();
    });
  }
  function slider(name,label,min,max,value,step){
    const row=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input');
    row.style.cssText='grid-column:1/-1;display:flex;gap:8px;align-items:center;font:600 11px system-ui;padding:0 8px';
    input.type='range';input.setAttribute('data-landscape-'+name,'');
    Object.assign(input,{min,max,value,step});
    input.style.cssText='margin:0;flex:1;min-width:0;height:30px;accent-color:#345843';
    const change=()=>{text.textContent=label+' '+input.value;};
    listen(input,'input',()=>{
      if(confirmUntil){confirmUntil=0;hint();}
      change();
    });change();
    row.append(text,input);panel.append(row);
    return {input,row};
  }
  const radius=slider('radius',ru?'Радиус':'Radius',20,115,60,5);
  const level=slider('level',ru?'Уровень':'Level',9,139,52,1);
  function paint(){
    const side=viewport.clientWidth>=620&&viewport.clientHeight<=530;
    const wide=viewport.clientWidth>=600;
    panel.style.gridTemplateColumns=side?'repeat(3,48px)':wide?'repeat(10,46px)':viewport.clientWidth<365?'repeat(5,40px)':'repeat(5,48px)';
    panel.style.display='grid';
    for(const [key,b] of buttons){
      const on=key===tool;
      if(key in instructions)b.setAttribute('aria-pressed',String(on));
      b.style.background=on?'#345843':'transparent';
      b.style.color=on?'#fffaf0':'inherit';
      b.disabled=key==='undo'&&!history.length;
      b.style.opacity=b.disabled?'.45':'1';
    }
    radius.row.style.display=['raise','lower','flat'].includes(tool)?'flex':'none';
    level.row.style.display=tool==='fill'?'flex':'none';
  }
  function snapshot(){return {version:1,heights:Array.from(grid.heights),paths:dams.paths,sources:water.save()};}
  function restore(old){
    grid.heights.set(old.heights);land.refresh();dams.restore(old.paths);water.restore(old.sources);invalidate();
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
    if(tool==='fill'||tool==='drain'){
      active.changed=tool==='fill'?water.fill(point.x,point.y,Number(level.input.value)):water.remove(point.x,point.y);
      if(!active.changed)hint(tool==='fill'?(ru?'Подними уровень или выбери низину':'Choose a lower point or raise the level'):(ru?'Коснись заполненной области':'Tap a flooded area'));
      invalidate();
    }else{
      if(tool!=='dam'&&tool!=='erase')active.brush=startStroke(grid,tool,Number(radius.input.value),point);
      move(hit);
    }
  }
  function move(hit){
    if(!active||!hit||tool==='fill'||tool==='drain')return;
    const p=hit.local;
    if(active.brush){
      if(!active.brush(p))return;
      land.refresh();dams.refresh();
    }else if(!dams.stroke(p.x,p.y,tool==='erase'))return;
    active.changed=true;
    water.update();invalidate();
  }
  function end(commit){
    if(!active)return;
    hover();
    const {before}=active;
    if(tool==='dam'||tool==='erase'){
      active.changed=dams.end(commit);water.update();invalidate();
    }
    if(!commit)restore(before);
    else if(active.changed){remember(before);save();}
    active=null;paint();
  }
  return {root,surface,begin,move,end,paint,hover,
    show(){
      root.visible=true;paint();
      hint(damaged?(ru?'Сохранение повреждено':'Invalid save'):instructions[tool][ru?0:1],true);
      invalidate();
    },
    hide(){confirmUntil=0;hover();root.visible=false;panel.style.display='none';},
    dispose(){
      circle.dispose();rim.material.dispose();
      panel.remove();dams.dispose();water.dispose();land.dispose();root.removeFromParent();
    }};
}
