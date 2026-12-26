// The salt pan is a single reservoir. Sea level is h=0. Edges, not centres,
// stop flow. No evaporation, pressure or finite-volume transfer is simulated.
const pond = 48, dam = [49,55,54], basin = new Set([48,40,39,46,47]);
const pans=[48,40,39];
const radius = 38, seaZ = 38, spacing = Math.sqrt(3)*radius;
const directions = Array.from({length:6},(_,i)=>[Math.cos(i*Math.PI/3),Math.sin(i*Math.PI/3)]);
// The template fixes all cell centres. Edits only change height and water.
const neighbours=new WeakMap();
function topology(cells) {
  if(neighbours.has(cells))return neighbours.get(cells);
  const result=cells.map(c=>directions.map(([dx,dy])=>cells.findIndex(p=>
    Math.abs(c.x+spacing*dx-p.x)<.01 && Math.abs(c.y+spacing*dy-p.y)<.01)));
  neighbours.set(cells,result);
  return result;
}
function barrier(i,j,{mask,gate,free}) {
  if(free)return false;
  if(i!==pond && j!==pond)return false;
  const side=dam.indexOf(i===pond?j:i);
  return side>=0 && !!(mask & (1<<side)) && !(side===1 && gate);
}

function fill(cells, flags, adjacent) {
  const depth=new Map(), queue=[];
  function visit(i,d){
    depth.set(i,d);
    queue.push(i);
  }
  for(let i=0;i<cells.length;i++) {
    if((flags.free||!basin.has(i))&&cells[i].water&&cells[i].h<0)visit(i,0);
  }
  // An already filled isolated pond remains full after the inlet closes.
  // Visit it last so a newly opened inlet determines the wave direction.
  function spread(){
    for(let k=0;k<queue.length;k++){
      const i=queue[k];
      for(const j of adjacent[i]){
        if(j<0||(!flags.free&&!basin.has(j))||depth.has(j)||cells[j].h>=0||barrier(i,j,flags))continue;
        visit(j,depth.get(i)+1);
      }
    }
  }
  if(flags.free||flags.supply)spread();
  if(!flags.free && flags.wet && !depth.has(pond) && cells[pond].h<0){
    queue.length=0;
    visit(pond,1);
    spread();
  }
  return depth;
}
export function floodedCells(cells,flags) {
  return new Set(fill(cells,flags,topology(cells)).keys());
}
export function resolveWater(cells,flags) {
  return floodedCells(cells,flags).has(pond);
}
export function canEvaporate(cells,flags) {
  if(!flags.wet || flags.crust || flags.gate || flags.mask!==7)return false;
  // Test the barrier with sea supply on, even when the test inlet is paused.
  const connected=floodedCells(cells,{...flags,supply:true,wet:false});
  return pans.every(i=>cells[i].h<0 && !connected.has(i));
}

// One opaque, vertex-coloured mesh. The neighbouring faces agree on colour
// at their shared vertices. Shallows and glints are geometry in the same draw.
export function createTerrainWater(THREE,{cells,flags,invalidate}) {
  const group=new THREE.Group(), geometry=new THREE.BufferGeometry();
  const adjacent=topology(cells);
  const capacity=cells.length*150+pans.length*60;
  const position=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
  const color=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',color);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=flags.free?'Hexes • water':'Salt pan • water';
  group.add(mesh);
  const shade=hex=>new THREE.Color(hex);
  const deep=shade(0x207e91), clear=shade(0x35b9b5), sand=shade(0x84decb);
  const light=shade(0xfff9dc), foam=shade(0xc5f5df), side=shade(0x17637b);
  const salt=shade(0xfff3de), shadow=shade(0xb6c9d3), white=shade(0xffffff);
  const corners=directions.map(([dx,dy])=>[radius*(dx*Math.sqrt(3)/2-dy*.5),radius*(dy*Math.sqrt(3)/2+dx*.5)]);
  let wet, start, count=0, waves=[], dead=false;
  const levels=new Map();
  function vertex([x,y,z,c]){
    position.setXYZ(count,x,-y,z);
    color.setXYZ(count++,c.r,c.g,c.b);
  }
  function quad(a,b,c,d){
    vertex(a);vertex(b);vertex(c);vertex(a);vertex(c);vertex(d);
  }
  function build(nextCells,nextFlags,initial){
    const next=fill(nextCells,nextFlags,adjacent);
    const crust=!nextFlags.free && nextFlags.crust && !pans.some(id=>next.has(id));
    if(crust)for(const id of pans)next.set(id,1);
    const animate=!initial && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for(const id of levels.keys())if(!next.has(id))levels.delete(id);
    wet=next;
    start=undefined;
    waves=[];
    count=0;
    for(const [i,distance] of wet){
      const {x,y,h,seed}=nextCells[i], bottom=seaZ+15*h;
      const first=count;
      const open=k=>wet.has(adjacent[i][k])&&!barrier(i,adjacent[i][k],nextFlags);
      const tint=(a,b)=>deep.clone().lerp(clear,.54+.22*Math.cos(.043*a+.017*b)+.22*Math.sin(.051*b));
      const center=[x,y,seaZ,tint(x,y).lerp(distance?sand:h<-1?deep:clear,.42)];
      const ring=(scale,rim)=>corners.map(([a,b],k)=>{
        const u=x+a*scale,v=y+b*scale;
        const dry=!open(k)&&!open((k+1)%6);
        return [u,v,seaZ,dry?rim:tint(u,v)];
      });
      const outer=ring(1,foam), inner=ring(.94,sand), shelf=ring(.72,clear);
      for(let k=0;k<6;k++){
        const j=(k+5)%6;
        vertex(center);vertex(shelf[j]);vertex(shelf[k]);
        quad(shelf[j],shelf[k],inner[k],inner[j]);
        const edge=(p,c)=>open(k)?p:[p[0],p[1],p[2],c];
        quad(edge(inner[j],sand),edge(inner[k],sand),edge(outer[k],foam),edge(outer[j],foam));
        // Close exposed cut faces at the perimeter and the moving front.
        const n=adjacent[i][k];
        if(n<0 || (nextCells[n].h<0 && (!wet.has(n)||wet.get(n)>distance))){
          const base=([a,b])=>[a,b,n<0?bottom:Math.max(bottom,seaZ+15*nextCells[n].h),side];
          quad(outer[j],outer[k],base(outer[k]),base(outer[j]));
        }
      }
      const shine=count;
      for(let n=0;n<4;n++){
        const phase=(seed||i)*.073+n*2.2;
        const u=x+Math.sin(phase)*14,v=y+n*9-14+Math.cos(phase)*3;
        const len=3+Math.cos(phase)*2+(n===(seed%4)?5:0);
        const z=seaZ+.19,c=n===(seed%4)?light:foam;
        quad([u-len,v+1,z,c],[u+1,v-.8,z,c],[u+len,v-1,z,c],[u-1,v+.8,z,c]);
      }
      if(!distance){levels.set(i,{height:1,salt:0});continue;}
      const crystals=count, pan=!nextFlags.free&&pans.includes(i);
      // Five faceted grains per pan. In the wet phase they lie under the bed.
      if(pan)for(let n=0;n<5;n++){
        const a=n*2.4+seed, r=4+n*4;
        const u=x+Math.cos(a)*r,v=y+Math.sin(a)*r,w=3+(seed+n)%4;
        const tip=[u+.3*w,v-.2*w,bottom+w*.9,white];
        const feet=[[u-w,v,bottom,shadow],[u,v-w,bottom,salt],
          [u+w,v,bottom,white],[u,v+w,bottom,shadow]];
        for(let j=0;j<4;j++){
          vertex(feet[j]);vertex(feet[(j+1)%4]);vertex(tip);
        }
      }
      const dry=!!(crust&&pan);
      const from=levels.get(i)??{height:0,salt:0};
      const target=dry?{height:.04,salt:1}:{height:1,salt:0};
      const wave={i,first,shine,crystals,end:count,bottom,from,target,
        delay:dry?0:nextFlags.free?Math.min(350,65*(distance-1)):180*(distance-1),
        duration:dry?1450:nextFlags.free?450:860,
        rest:position.array.slice(first*3,count*3),rgb:color.array.slice(first*3,count*3)};
      if(animate && (from.height!==target.height||from.salt!==target.salt))waves.push(wave);
      else paintLevel(wave,1);
    }
    geometry.setDrawRange(0,count);
    geometry.computeBoundingSphere();
    position.needsUpdate=color.needsUpdate=true;
    mesh.visible=count!==0;
    if(waves.length) {
      rise(0);
      invalidate?.();
    }
  }
  function paintLevel({i,first,shine,crystals,end,bottom,from,target,rest,rgb},t){
    const eased=t*t*(3-2*t);
    const height=from.height+(target.height-from.height)*eased;
    const deposit=from.salt+(target.salt-from.salt)*eased;
    levels.set(i,{height,salt:deposit});
    const base=bottom-.25;
    for(let j=first;j<end;j++){
      const k=(j-first)*3;
      if(j>=crystals){
        const growth=Math.max(0,(deposit-.65)/.35);
        position.setZ(j,base+(rest[k+2]-base)*growth);
        continue;
      }
      const drift=j>=shine?Math.sin(t*Math.PI*2)*3:0;
      position.setXYZ(j,rest[k]+drift,rest[k+1],base+(rest[k+2]-base)*height);
      const grain=j>=shine?white:salt;
      const strength=deposit*deposit;
      color.setXYZ(j,rgb[k]+(grain.r-rgb[k])*strength,
        rgb[k+1]+(grain.g-rgb[k+1])*strength,rgb[k+2]+(grain.b-rgb[k+2])*strength);
    }
  }
  function rise(elapsed){
    let more=false;
    for(const wave of waves){
      const t=Math.min(1,Math.max(0,(elapsed-wave.delay)/wave.duration));
      if(t<1)more=true;
      paintLevel(wave,t);
    }
    position.needsUpdate=color.needsUpdate=true;
    if(!more)waves=[];
    return more;
  }
  build(cells,flags,true);
  return {group,
    update(nextCells,nextFlags){if(!dead)build(nextCells,nextFlags,false);},
    tick(now){
      if(dead||!waves.length)return false;
      start??=now;
      return rise(now-start);
    },
    dispose(){
      dead=true;
      waves=[];
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    }
  };
}



