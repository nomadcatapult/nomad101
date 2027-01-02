import {makeWoodBoard} from './wood-board.js?v=216a';
import {createToolPicker} from './scene-pick.js';
import {createGrid,groundMesh,startStroke,terrainProbe,sampleGround} from './terrain-surface-grid.js?v=116c';
import {createLandscapeWater} from './terrain-flood.js?v=116c';

// Use the same grid, triangles, brush falloff and connected-water model as the
// landscape experiment. Each island owns its heights and water source list.
function makeIsland(THREE,record){
  const grid=createGrid(record.heights);
  const mesh=new THREE.Group();
  mesh.name='Desk • editable island';
  mesh.position.set(record.x,-record.y,0);
  const land=groundMesh(THREE,grid);
  mesh.add(land.mesh);
  const water=createLandscapeWater({THREE,group:mesh,grid,rim:land.rim,initial:record.sources});
  const hit=terrainProbe(grid,record,water);
  const details=()=>land.details([],[],[],water);
  details();
  function brush(tool,point){
    const {x,y}=point;
    if(tool==='fill'||tool==='drain'){
      const level=water.at(x,y);
      const bed=Math.ceil(sampleGround(grid,x,y).groundZ);
      const changed=tool==='fill'?water.fill(x,y,Math.min(139,(level??bed)+8)):
        level!=null&&(level-8>bed?water.fill(x,y,level-8):water.remove(x,y));
      if(changed)details();
      return {changed,move:()=>false};
    }
    const apply=startStroke(grid,tool,72,point);
    function move(next){
      if(!apply(next))return false;
      land.refresh();water.update();details();
      return true;
    }
    return {move,changed:move(point)};
  }
  return {mesh,hit,brush,
    snapshot:()=>({...record,heights:Array.from(grid.heights),sources:water.save()}),
    dispose(){land.dispose();water.dispose();}};
}

// Fine mineral grain shares one mipmapped texture across the visible field.
function soilGrain(THREE){
  const n=256,bytes=new Uint8Array(n*n*4);
  let seed=763;
  function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  for(let i=0;i<bytes.length;i+=4){
    const light=152+random()*97;
    bytes[i]=light;
    bytes[i+1]=light*(.92+random()*.11);
    bytes[i+2]=light*(.85+random()*.18);
    bytes[i+3]=255;
  }
  const texture=new THREE.DataTexture(bytes,n,n);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
function makeTerrainTile(THREE,vertices,i,j,landMaterial,waterMaterial){
  const {step,tileCells,vertex}=globalThis.NomadSpace;
  const side=tileCells+1,x0=i*tileCells,y0=j*tileCells;
  const group=new THREE.Group();
  group.name='Desk • terrain tile';
  group.position.set(x0*step,-y0*step,0);
  const dry=new THREE.Color(0xc3a477),grass=new THREE.Color(0x809b57),rock=new THREE.Color(0xa38f70);
  const blue=new THREE.Color(0x468e96),color=new THREE.Color();
  function layer(wet,material){
    const positions=[],colors=[],normals=[],indices=[],uv=[];
    function height(x,y){
      return vertex(vertices,x,y)+(wet?vertex(vertices,x,y,3):0);
    }
    for(let v=0;v<side;v++)for(let u=0;u<side;u++){
      const x=x0+u,y=y0+v,z=vertex(vertices,x,y),depth=vertex(vertices,x,y,3);
      positions.push(u*step,-v*step,wet?z+depth+.09:z+.08);
      const dx=(height(x+1,y)-height(x-1,y))/(2*step);
      const dy=(height(x,y+1)-height(x,y-1))/(2*step);
      const norm=Math.hypot(dx,dy,1);
      normals.push(-dx/norm,dy/norm,1/norm);
      color.copy(dry).lerp(grass,Math.min(1,z/40)).lerp(rock,Math.max(0,z-82)/60);
      if(wet)color.copy(blue);
      else {
        const mottling=Math.sin(x*3.13+y*.93)*Math.cos(y*1.72-x*.62);
        // A shared slope light keeps shallow ridges legible in overhead view.
        const relief=(dx*.48+dy*.56)/norm;
        color.multiplyScalar(1.05+.18*mottling+relief+.12*Math.min(1,z/40));
        uv.push(u/tileCells,v/tileCells);
      }
      colors.push(color.r,color.g,color.b,wet?Math.min(.8,depth/7):Math.min(1,z/6));
      if(u===tileCells||v===tileCells)continue;
      const sample=(a,b)=>vertex(vertices,a,b,wet?3:2);
      if(![sample(x,y),sample(x+1,y),sample(x,y+1),sample(x+1,y+1)].some(Boolean))continue;
      const a=v*side+u;
      indices.push(a,a+side+1,a+1,a,a+side,a+side+1);
    }
    if(!indices.length)return;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
    if(!wet)geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);
    const mesh=new THREE.Mesh(geometry,material);
    mesh.receiveShadow=true;
    mesh.renderOrder=wet?2:1;
    group.add(mesh);
  }
  layer(false,landMaterial);
  layer(true,waterMaterial);
  return group;
}

function panelBounds(panel){
  if(!panel.angle)return panel;
  const radians=panel.angle*Math.PI/180;
  const cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians));
  const width=panel.width*cos+panel.height*sin,height=panel.width*sin+panel.height*cos;
  return {x:panel.x+(panel.width-width)/2,y:panel.y+(panel.height-height)/2,width,height};
}

export function createSpaceRenderer({THREE,scene,view,viewport,camera,space,invalidate}){
  const {blockRect,overlap,vertexKey,field,heightAt,step,tileCells,vertexMax,vertexLimit,heightMax,waterMax}=globalThis.NomadSpace;
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  const tileSize=step*tileCells;
  const loaded=new Map(),panels=new Map(),tiles=new Map(),changedTiles=new Set();
  const pickPanel=view&&viewport&&createToolPicker({THREE,root:scene,scene,view,viewport});
  const landMaterial=new THREE.MeshStandardMaterial({map:soilGrain(THREE),vertexColors:true,roughness:1,transparent:true});
  const waterMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.58,transparent:true,depthWrite:false});
  let pending,dirty=false,source,vertices=field(),tileIndex=new Map(),staging=false;
  function markVertex(i,j,callback){
    // Include both sides of an edge and the neighbours used to shade it.
    for(let y=Math.floor((j-2)/tileCells);y<=Math.floor((j+1)/tileCells);y++){
      for(let x=Math.floor((i-2)/tileCells);x<=Math.floor((i+1)/tileCells);x++)callback(vertexKey(x,y),x,y);
    }
  }
  function rebuildIndex(){
    tileIndex=new Map();
    for(const [x,y] of vertices.values())markVertex(x,y,(key,i,j)=>tileIndex.set(key,{i,j}));
  }
  function dropTile(key){
    const tile=tiles.get(key);
    if(!tile)return;
    scene.remove(tile);
    for(const child of tile.children)child.geometry.dispose();
    tiles.delete(key);dirty=true;
  }
  function sync(rows){
    if(rows===source)return;
    source=rows;vertices=field(rows);rebuildIndex();
    for(const key of tiles.keys())changedTiles.add(key);
  }
  function drop(record){
    const item=loaded.get(record);
    if(!item)return;
    scene.remove(item.mesh);item.dispose();loaded.delete(record);dirty=true;
  }
  function load(record){
    if(loaded.has(record))return loaded.get(record);
    const item=makeIsland(THREE,record);
    scene.add(item.mesh);
    loaded.set(record,item);dirty=true;
    return item;
  }
  function dropPanel(key){
    const {item}=panels.get(key);
    scene.remove(item.mesh);item.dispose();panels.delete(key);dirty=true;
  }
  function updatePanels(near,warm){
    const records=space.visualPanels?.()??space.panels();
    const keep=new Set();
    for(const [index,record] of records.entries()){
      const key=record.id??index,entry=panels.get(key);
      if(!overlap(entry?warm:near,panelBounds(record)))continue;
      keep.add(key);
      if(entry){
        entry.index=index;
        if(entry.record!==record){entry.record=record;entry.item.set(record);dirty=true;}
        continue;
      }
      const item=makeWoodBoard(THREE,{...record,stockSize:record.stockSize??{width:520,height:360}},invalidate);
      item.mesh.name='Desk • extra wood panel';
      scene.add(item.mesh);
      panels.set(key,{item,index,record});dirty=true;
    }
    for(const key of panels.keys())if(!keep.has(key))dropPanel(key);
  }
  function pick(point){
    if(!pickPanel)return;
    const rect=viewport.getBoundingClientRect();
    const x=point.x+rect.left,y=point.y+rect.top;
    let selected,distance=Infinity;
    for(const {item,index} of panels.values()){
      const hit=pickPanel(x,y,item.mesh)?.hit;
      if(hit&&hit.distance<distance){selected=index;distance=hit.distance;}
    }
    return selected;
  }
  function update({world}){
    const pad=(r,n)=>({x:r.x-n,y:r.y-n,width:r.width+2*n,height:r.height+2*n});
    const near=pad(world,560),warm=pad(world,1400);
    const records=space.blocks();
    for(const record of loaded.keys()){
      if(pending===record)continue;
      if(!records.includes(record)||!overlap(warm,blockRect(record)))drop(record);
    }
    for(const record of records){
      if(overlap(near,blockRect(record)))load(record);
    }
    updatePanels(near,warm);
    if(!staging)sync(space.terrain?.());
    const rect=({i,j})=>({x:i*tileSize,y:j*tileSize,width:tileSize,height:tileSize});
    for(const key of tiles.keys()){
      const entry=tileIndex.get(key);
      if(changedTiles.has(key)||!entry||!overlap(warm,rect(entry)))dropTile(key);
    }
    function show(key,entry){
      if(tiles.has(key)||!overlap(near,rect(entry)))return;
      const tile=makeTerrainTile(THREE,vertices,entry.i,entry.j,landMaterial,waterMaterial);
      tiles.set(key,tile);
      if(tile.children.length){scene.add(tile);dirty=true;}
    }
    const left=Math.floor(near.x/tileSize),right=Math.ceil((near.x+near.width)/tileSize);
    const top=Math.floor(near.y/tileSize),bottom=Math.ceil((near.y+near.height)/tileSize);
    if((right-left)*(bottom-top)<tileIndex.size){
      for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
        const key=vertexKey(i,j),entry=tileIndex.get(key);
        if(entry)show(key,entry);
      }
    }else{
      for(const [key,entry] of tileIndex)show(key,entry);
    }
    changedTiles.clear();
    const changed=dirty;dirty=false;return changed;
  }
  function legacyStroke(record,item,local,tool,data){
    const original=record;
    pending=record;
    const stroke=item.brush(tool,local);
    let changed=stroke.changed;
    dirty=true;invalidate();
    return {
      move(screen){
        if(tool==='fill'||tool==='drain')return;
        const hit=item.hit(screen,camera);
        if(hit&&stroke.move(hit.local)){changed=true;dirty=true;invalidate();}
      },
      result(){
        if(!changed)return;
        const next=item.snapshot();
        pending=undefined;
        loaded.delete(record);loaded.set(next,item);
        record=next;
        return {...data,blocks:data.blocks.map(old=>old===original?next:old)};
      },
      cancel(){pending=undefined;drop(record);invalidate();},
    };
  }
  function visiblePoint(screen,surface=vertices){
    const floor=camera.toWorld(screen,0);
    if(!Number.isFinite(floor.x+floor.y))return null;
    const up=camera.toWorld(screen,1);
    const dx=up.x-floor.x,dy=up.y-floor.y;
    const at=z=>({x:floor.x+dx*z,y:floor.y+dy*z});
    const above=z=>{
      const {x,y}=at(z);
      return heightAt(surface,x,y)+heightAt(surface,x,y,3)>=z;
    };
    if(!surface.size||(!dx&&!dy))return floor;
    for(let z=heightMax+waterMax;z>0;z-=2){
      if(!above(z))continue;
      let lo=z,hi=z+2;
      for(let n=0;n<7;n++){
        const mid=(lo+hi)/2;
        if(above(mid))lo=mid;else hi=mid;
      }
      return at(lo);
    }
    return floor;
  }
  function begin(point,tool,data,obstacles,radius=72){
    sync(data.terrain);
    let island,top=-Infinity;
    for(const [record,item] of loaded){
      const hit=item.hit(point,camera);
      if(hit&&hit.z>top){island={record,item,local:hit.local};top=hit.z;}
    }
    if(island){
      if(obstacles.some(r=>overlap(blockRect(island.record),r)))return;
      return legacyStroke(island.record,island.item,island.local,tool,data);
    }
    const protectedAreas=[...data.panels.map(panelBounds),...data.blocks.map(blockRect),...obstacles];
    const blocked=(x,y)=>protectedAreas.some(r=>x>=r.x&&x<=r.x+r.width&&y>=r.y&&y<=r.y+r.height);
    const start=visiblePoint(point);
    const within=({x,y})=>Math.max(Math.abs(x),Math.abs(y))<=vertexMax*step;
    if(!start||!within(start)||blocked(start.x,start.y))return;
    const baseline=vertices,changed=new Map(),limitChange=tool==='fill'||tool==='drain'?8:16;
    const channel=tool==='fill'||tool==='drain'?3:2;
    const target=Math.round(heightAt(baseline,start.x,start.y));
    vertices=new Map(baseline);staging=true;
    let last=start,lastScreen=point,full=false;
    function segment(from,to){
      const vx=to.x-from.x,vy=to.y-from.y,length=vx*vx+vy*vy;
      const first=(a,b)=>Math.max(-vertexMax,Math.floor((Math.min(a,b)-radius)/step));
      const final=(a,b)=>Math.min(vertexMax,Math.ceil((Math.max(a,b)+radius)/step));
      const i0=first(from.x,to.x),i1=final(from.x,to.x),j0=first(from.y,to.y),j1=final(from.y,to.y);
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=i*step,y=j*step,dx=x-from.x,dy=y-from.y;
        const t=length?clamp((dx*vx+dy*vy)/length,0,1):0;
        const d=Math.hypot(dx-vx*t,dy-vy*t)/radius;
        if(d>=1||blocked(x,y))continue;
        const k=vertexKey(i,j),base=baseline.get(k)??[i,j,0,0];
        const f=clamp((1-d)/(tool==='flat'?.45:1),0,1);
        const old=base[channel];
        const delta=tool==='flat'?target-old:(tool==='raise'||tool==='fill'?1:-1)*limitChange;
        const next=clamp(Math.round(old+delta*f*f*(3-2*f)),0,channel===2?heightMax:waterMax);
        if(Math.abs(next-old)<=Math.abs((changed.get(k)??base)[channel]-old))continue;
        const row=base.slice();
        row[channel]=next;
        if(!row[2]&&!row[3])vertices.delete(k);
        else if(vertices.has(k)||vertices.size<vertexLimit)vertices.set(k,row);
        else {full=true;return;}
        changed.set(k,row);
        markVertex(i,j,(key,x,y)=>{changedTiles.add(key);tileIndex.set(key,{i:x,j:y});});
      }
    }
    function paint(next){
      const from=last??next;
      // Break long moves into bounded pieces so one diagonal dispatch never
      // walks a large empty rectangle. Discontinuous jumps start a new dab.
      const distance=Math.hypot(next.x-from.x,next.y-from.y);
      const count=Math.max(1,Math.ceil(distance/radius));
      if(count>64)segment(next,next);
      else for(let n=1,previous=from;n<=count;n++){
        const current={x:from.x+(next.x-from.x)*n/count,y:from.y+(next.y-from.y)*n/count};
        segment(previous,current);
        if(full)break;
        previous=current;
      }
      last=next;
      if(changedTiles.size)invalidate();
    }
    paint(start);
    return {
      move(screen){
        if(full||screen.x===lastScreen.x&&screen.y===lastScreen.y)return;
        lastScreen=screen;
        const next=visiblePoint(screen,baseline);
        if(!next||!within(next)||blocked(next.x,next.y)){last=undefined;return;}
        paint(next);
      },
      result(){
        if(full||!changed.size)return;
        staging=false;
        source=Array.from(vertices.values());
        rebuildIndex();
        return {...data,terrain:source};
      },
      cancel(){
        staging=false;source=data.terrain;vertices=baseline;rebuildIndex();
        for(const [i,j] of changed.values())markVertex(i,j,key=>changedTiles.add(key));
        invalidate();
      },
      limitReached:()=>full,
    };
  }
  const detach=space.attach({begin});
  return {update,begin,pick,dispose(){
    detach();
    for(const record of loaded.keys())drop(record);
    for(const key of panels.keys())dropPanel(key);
    for(const key of tiles.keys())dropTile(key);
    landMaterial.map.dispose();landMaterial.dispose();waterMaterial.dispose();
  }};
}

