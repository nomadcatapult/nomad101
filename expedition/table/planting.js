'use strict';

(() => {
  const storageKey = 'nomad101.table.plantings.v1';
  const idPattern = /^[a-z0-9-]{1,80}$/;
  const smallest = 304 * .045;
  const tallest = 304 / (3 * 1.1);
  const linearScale = 4;

  // The support disk follows the footprint of the instance shadow.
  // A crown can overhang an edge, but the root cannot.
  const radius = plant => Math.max(8,plant.height*.15);
  function bounds(plant) {
    const r=radius(plant);
    return {x:plant.x-r,y:plant.y-r,width:r*2,height:r*2,elevation:plant.z};
  }

  function clear(plant,{wood,local,plants,obstacles,overlaps,hitsCard}) {
    const r=radius(plant), root=bounds(plant);
    if (plant.surfaceId==='wood') {
      if (!wood) return false;
      const p=local(plant);
      if (Math.min(p.x,p.y,wood.width-p.x,wood.height-p.y)<r) return false;
    } else if (wood && overlaps(root,wood)) return false;
    if (hitsCard(root) || obstacles.some(rect=>rect && overlaps(root,rect))) return false;
    return !plants.some(other=>other.id!==plant.id && Math.hypot(plant.x-other.x,plant.y-other.y)<r+radius(other));
  }

  function random(id, channel) {
    let seed = 2166136261;
    for (const character of `${channel}/${id}`) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
    seed ^= seed >>> 16;
    seed = Math.imul(seed, 0x7feb352d);
    seed ^= seed >>> 15;
    return (seed >>> 0) / 4294967296;
  }

  function create(species, saved, save) {
    const baseHeight = id => {
      const meters = Math.min(25, species[id]?.scaleMeters ?? 0);
      return linearScale * (smallest + (tallest - smallest) * Math.log1p(meters / 2) / Math.log1p(25 / 2));
    };
    const ids = new Set();
    const plants = [];
    function valid(record) {
      return record && typeof record.id === 'string' && idPattern.test(record.id) && !ids.has(record.id)
        && Object.hasOwn(species, record.cardId) && ['table','wood'].includes(record.surfaceId)
        && Number.isFinite(record.x) && Number.isFinite(record.y);
    }

    const size = value => Number.isFinite(value) ? Math.min(1.8,Math.max(.5,value)) : 1;

    function add(record) {
      if (!valid(record)) return false;
      const {id,cardId,surfaceId,x,y,yaw} = record;
      plants.push({id,cardId,surfaceId,x,y,scale:size(record.scale),...(Number.isFinite(yaw) ? {yaw} : {})});
      ids.add(id);
      return true;
    }
    if (saved?.version === 1 && Array.isArray(saved.plants)) for (const record of saved.plants) add(record);

    function createId() {
      const bytes = crypto.getRandomValues(new Uint32Array(3));
      return `plant-${Array.from(bytes, number => number.toString(36)).join('-')}`;
    }

    function pose(record, wood) {
      const base = record.surfaceId === 'table' ? {x:0,y:0,elevation:0} : wood;
      if (!base) return undefined;
      let x = base.x+record.x, y = base.y+record.y;
      const yaw = base.angle ?? 0;
      if (yaw) {
        const angle = yaw*Math.PI/180;
        const dx = record.x-base.width/2, dy = record.y-base.height/2;
        x = base.x+base.width/2+dx*Math.cos(angle)-dy*Math.sin(angle);
        y = base.y+base.height/2+dx*Math.sin(angle)+dy*Math.cos(angle);
      }
      return {id:record.id,cardId:record.cardId,surfaceId:record.surfaceId,x,y,z:base.elevation,
        yaw:yaw+(Number.isFinite(record.yaw) ? record.yaw : 360 * random(record.id,'yaw')),
        scale:size(record.scale),height:size(record.scale)*baseHeight(record.cardId) * (.9 + .2 * random(record.id,'height'))};
    }

    function commit(record) {
      if (!add(record)) return undefined;
      return {saved:save({version:1,plants})};
    }

    // Removal and restoration are atomic. An unavailable store must never
    // leave the live scene without the specimen that is still in the file.
    function remove(id) {
      const index=plants.findIndex(p=>p.id===id);
      if (index<0 || !save({version:1,plants:plants.filter(p=>p.id!==id)})) return;
      ids.delete(id);
      return {record:plants.splice(index,1)[0],index};
    }
    function insert(record,index=plants.length) {
      if (plants.length>=256 || !valid(record)) return false;
      const next=plants.slice();
      next.splice(index,0,{...record});
      if (!save({version:1,plants:next})) return false;
      plants.splice(0,plants.length,...next);
      ids.add(record.id);
      return true;
    }

    function copyOf(source) {
      const {cardId,yaw,height}=source;
      // Specimens vary by ID. Match the physical height rather than copying
      // the nominal scale. Near the scale limits choose the closest legal fit.
      let best;
      for (let i=0;i<12;i++) {
        const id=createId(), base=baseHeight(cardId)*(.9+.2*random(id,'height'));
        const scale=size(height/base), error=Math.abs(scale*base-height);
        if (!best || error<best.error) best={id,scale,error};
        if (error<1e-6) break;
      }
      return {cardId,yaw,id:best.id,scale:best.scale};
    }

    function move({id,surfaceId,x,y,yaw,scale}) {
      const plant = plants.find(item => item.id === id);
      if (!plant || !['table','wood'].includes(surfaceId) || ![x,y,yaw].every(Number.isFinite)) return undefined;
      Object.assign(plant,{surfaceId,x,y,scale:size(scale??plant.scale),yaw:(yaw % 360 + 360) % 360});
      return {saved:save({version:1,plants})};
    }

    function moveGroup(records) {
      const changes = new Map(records.map(item=>[item.id,item]));
      if (!changes.size || changes.size!==records.length || records.some(item=>
        !ids.has(item.id) || ![item.x,item.y].every(Number.isFinite))) return false;
      const next = plants.map(item=>{
        const target=changes.get(item.id);
        return target ? {...item,x:target.x,y:target.y} : item;
      });
      if (!save({version:1,plants:next})) return false;
      plants.splice(0,plants.length,...next);
      return true;
    }
    return {createId, pose, baseHeight, commit, move, moveGroup, clear, copyOf, insert, remove,
      get full(){return plants.length>=256;}, layout:wood => plants.map(record => pose(record, wood)).filter(Boolean)};
  }

  function marquee(plants,a,b,project) {
    return plants.filter(plant=>{
      const p=project(plant,plant.z);
      return p && p.x>=Math.min(a.x,b.x) && p.x<=Math.max(a.x,b.x) &&
        p.y>=Math.min(a.y,b.y) && p.y<=Math.max(a.y,b.y);
    });
  }
  function translateGroup(plants,ids,delta,allowed) {
    if (![delta.x,delta.y].every(Number.isFinite)) return;
    const layout=plants.map(p=>ids.has(p.id) ? {...p,x:p.x+delta.x,y:p.y+delta.y} : p);
    const group=layout.filter(p=>ids.has(p.id));
    if (group.length && group.length===ids.size && group.every(p=>allowed(p,layout))) return layout;
  }
  window.NomadTablePlanting = {create, storageKey, linearScale, bounds, marquee, translateGroup};
})();
