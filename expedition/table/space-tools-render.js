import {makeWoodBoard} from './wood-board.js?v=2.0.18';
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

export function createSpaceRenderer({THREE,scene,camera,space,invalidate}){
  const {blockRect,overlap,limit}=globalThis.NomadSpace;
  // Identity is stable between commits. A pan never rewrites the saved arrays.
  const loaded=new Map();
  let pending,dirty=false;
  function drop(record){
    const item=loaded.get(record);
    if(!item)return;
    scene.remove(item.mesh);item.dispose();loaded.delete(record);dirty=true;
  }
  function load(record){
    let item=loaded.get(record);
    if(item)return item;
    item=record.heights?makeIsland(THREE,record):makeWoodBoard(THREE,record);
    if(!record.heights)item.mesh.name='Desk • extra wood panel';
    scene.add(item.mesh);
    loaded.set(record,item);dirty=true;
    return item;
  }
  function update({world}){
    // Include raised crests that project beyond the floor bounds, and keep
    // recently hidden subjects warm until well outside the viewport.
    const pad=(r,n)=>({x:r.x-n,y:r.y-n,width:r.width+2*n,height:r.height+2*n});
    const near=pad(world,560),warm=pad(world,1400);
    const records=[...space.blocks(),...space.panels()];
    for(const record of loaded.keys()){
      if(pending===record)continue;
      if(!records.includes(record)||!overlap(warm,record.heights?blockRect(record):record))drop(record);
    }
    for(const record of records){
      if(overlap(near,record.heights?blockRect(record):record))load(record);
    }
    const changed=dirty;dirty=false;return changed;
  }
  function begin(point,tool,data,obstacles){
    let record,item,local,top=-Infinity;
    for(const [r,entry] of loaded){
      if(!r.heights)continue;
      const hit=entry.hit(point,camera);
      if(hit&&hit.z>top){record=r;item=entry;local=hit.local;top=hit.z;}
    }
    const fresh=!record;
    if(fresh){
      if(data.blocks.length>=limit.blocks||tool==='drain')return;
      // Anchor the initial contact at actual ground height, even in oblique view.
      const grid=createGrid();
      const {x,y}=camera.toWorld(point,sampleGround(grid,0,0).groundZ);
      if(!Number.isFinite(x+y)||Math.max(Math.abs(x),Math.abs(y))>100000)return;
      record={x,y,heights:Array.from(grid.heights),sources:[[0,38]]};
      if([...data.panels,...data.blocks.map(blockRect),...obstacles].some(r=>overlap(blockRect(record),r)))return;
      item=load(record);
      local={x:0,y:0};
    }else if(obstacles.some(r=>overlap(blockRect(record),r)))return;
    const original=record;
    pending=record;
    const stroke=item.brush(tool,local);
    let changed=fresh||stroke.changed;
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
        loaded.delete(record);
        loaded.set(next,item);
        record=next;
        const blocks=data.blocks.slice();
        if(fresh)blocks.push(next);
        else blocks[data.blocks.indexOf(original)]=next;
        return {...data,blocks};
      },
      cancel(){
        pending=undefined;
        drop(record);
        invalidate();
      },
    };

  }
  const detach=space.attach({begin});
  return {update,begin,dispose(){detach();for(const record of loaded.keys())drop(record);}};
}

