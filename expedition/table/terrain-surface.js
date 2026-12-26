const key='nomad101.saltern.v1';
const initial=()=>({version:1,mask:0,gate:false,supply:false,wet:false,crust:false,bank:[1,1]});
export const bankIds=[46,47];
export function validSaltern(v){
  return v!==null&&typeof v==='object'&&Object.keys(v).length===(Object.hasOwn(v,'crust')?7:6)&&v.version===1&&
    (!Object.hasOwn(v,'crust')||typeof v.crust==='boolean'&&!(v.crust&&v.wet))&&
    Number.isInteger(v.mask)&&v.mask>=0&&v.mask<=7&&(!v.gate||!!(v.mask&2))&&
    [v.gate,v.supply,v.wet].every(value=>typeof value==='boolean')&&
    Array.isArray(v.bank)&&v.bank.length===2&&v.bank.every(h=>Number.isInteger(h)&&h>=-1&&h<=3);
}
export function salternState(cells,storage){
  let flags=initial(), damaged=false;
  try{
    const raw=storage.getItem(key);
    if(raw!==null){
      if(typeof raw!=='string'||raw.length>512)throw Error();
      const v=JSON.parse(raw);
      if(!validSaltern(v))throw Error();
      flags={crust:false,...v};
    }
  }catch{damaged=true;}
  // Local copy only. Do not cut a pond into the player's editable island.
  for(const id of [48,40,39])Object.assign(cells[id],{h:-1,water:false});
  for(const id of [41,42,33,32,31,30,38])Object.assign(cells[id],{h:1,water:false});
  for(const id of [49,55,54,52])Object.assign(cells[id],{h:-1,water:true});
  function sync(){bankIds.forEach((id,i)=>{cells[id].h=flags.bank[i];cells[id].water=false;});}
  function save(reset=false){
    if(damaged&&!reset)return false;
    try{storage.setItem(key,JSON.stringify(flags));damaged=false;return true;}catch{return false;}
  }
  sync();
  return {cells,flags,sync,save,get damaged(){return damaged;},
    reset(){Object.assign(flags,initial());sync();return save(true);}};
}

const floor=h=>38+15*h;
const corner=Array.from({length:6},(_,k)=>[38*Math.sin(k*Math.PI/3),-38*Math.cos(k*Math.PI/3)]);
// The central landing stays level. Two sloping rings lead to a shared lip.
// High ground stays above sea level, even around an excavated pool.
export function buildLand(cells){
  const vertices=new Map(),edges=new Map();
  const faces=[];
  const outer=cells.map(c=>corner.map(([dx,dy])=>{
    const x=c.x+dx,y=c.y+dy,key=Math.round(x*100)+':'+Math.round(y*100);
    const v=vertices.get(key)??{x,y,sum:0,n:0,index:vertices.size};
    vertices.set(key,v);
    v.sum+=floor(c.h);v.n++;
    return v;
  }));
  function add(id,a,b,c,wall=false){
    const u=b.x-a.x,v=b.y-a.y,w=b.z-a.z;
    const i=c.x-a.x,j=c.y-a.y,k=c.z-a.z;
    const x=v*k-w*j,y=w*i-u*k,z=u*j-v*i;
    const len=Math.hypot(x,y,z);
    faces.push({id,a,b,c,wall,normal:{x:x/len,y:y/len,z:z/len}});
  }
  cells.forEach((c,id)=>{
    const center={x:c.x,y:c.y,z:floor(c.h)};
    const ring=(t,f)=>outer[id].map(v=>{
      const lip=c.h<0?center.z:Math.max(38,Math.min(center.z+6,v.sum/v.n));
      return {x:c.x+(v.x-c.x)*t,y:c.y+(v.y-c.y)*t,z:center.z+(lip-center.z)*f};
    });
    const inner=ring(.52,0),mid=ring(.77,.33),rim=ring(1,1);
    for(let i=0;i<6;i++){
      const j=(i+1)%6;
      add(id,center,inner[i],inner[j]);
      for(const [a,b] of [[inner,mid],[mid,rim]]){
        add(id,a[i],b[i],b[j]);add(id,a[i],b[j],a[j]);
      }
      const a=outer[id][i].index,b=outer[id][j].index;
      const key=Math.min(a,b)+':'+Math.max(a,b);
      const edge={id,p:rim[i],q:rim[j]},other=edges.get(key);
      if(!other){edges.set(key,edge);continue;}
      edges.delete(key);
      // The lip function is monotone in cell height. Only the higher cell
      // owns the exposed step, with the opposite edge traversed in reverse.
      const [high,low]=c.h>cells[other.id].h?[edge,other]:[other,edge];
      const {p,q}=high;
      if(p.z-low.q.z>1e-6)add(high.id,p,low.q,low.p,true);
      if(q.z-low.p.z>1e-6)add(high.id,p,low.p,q,true);
    }
  });
  for(const {id,p,q} of edges.values()){
    const u={...p,z:0},v={...q,z:0};
    add(id,p,u,v,true);add(id,p,v,q,true);
  }
  return faces;
}

// Camera rays are linear in table Z. The same triangles feed the mesh, a
// vertical support query and the oblique pointer hit, including sloped banks.
export function landProjection(cells,site){
  let faces=buildLand(cells),wet=new Set();
  function find(start,end){
    const x=start.x-site.x,y=start.y-site.y,dx=end.x-start.x,dy=end.y-start.y;
    let best=null;
    function hit(f,z,water){
      if(best&&best.z>=z)return;
      const {a,b,c,id}=f,px=x+dx*z,py=y+dy*z;
      for(const [p,q] of [[a,b],[b,c],[c,a]]){
        if((q.x-p.x)*(py-p.y)-(q.y-p.y)*(px-p.x)<-1e-6)return;
      }
      best={surfaceId:'terrain',cellId:id,z,water,normal:water?{x:0,y:0,z:1}:f.normal,
        groundZ:water?floor(cells[id].h):z,waterZ:wet.has(id)?38:null,
        point:{x:px+site.x,y:py+site.y},local:{x:px-cells[id].x,y:py-cells[id].y}};
    }
    for(const f of faces){
      if(f.wall)continue;
      const {a,normal:n}=f,den=n.x*dx+n.y*dy+n.z;
      if(den>1e-8) hit(f,(n.x*(a.x-x)+n.y*(a.y-y)+n.z*a.z)/den,false);
      if(wet.has(f.id))hit(f,38,true);
    }
    return best;
  }
  const probe=(screen,camera)=>find(camera.toWorld(screen,0),camera.toWorld(screen,1));
  probe.at=p=>find(p,p);
  probe.faces=()=>faces;
  probe.update=(water,rebuild)=>{wet=water;if(rebuild)faces=buildLand(cells);};
  return probe;
}

export function landMesh(THREE,cells,projection){
  // 30 top triangles and at most two visible wall triangles per edge.
  const geometry=new THREE.BufferGeometry(),count=cells.length*42*3;
  const position=new THREE.BufferAttribute(new Float32Array(count*3),3);
  const colors=new THREE.BufferAttribute(new Float32Array(count*3),3);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',colors);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.96});
  const mesh=new THREE.Mesh(geometry,material),color=new THREE.Color();
  function refresh(){
    let i=0;
    for(const {id,a,b,c,wall} of projection.faces()){
      const cell=cells[id],h=cell.h;
      const shade=wall?0x976342:h<0?0xdcb075:bankIds.includes(id)?0xb1bf65:
        h===0?0xeab974:h<3?0x9da953:h<5?0x66814c:0xa38e75;
      // Invert table Y and reverse winding for Three.
      for(const p of [a,c,b]){
        color.setHex(shade).multiplyScalar(.92+(cell.seed%17)*.008);
        if(!wall&&h>0&&p.z<floor(h))color.lerp(new THREE.Color(0xe7b876),Math.min(1,(floor(h)-p.z)/16));
        position.setXYZ(i,p.x,-p.y,p.z);colors.setXYZ(i++,color.r,color.g,color.b);
      }
    }
    geometry.setDrawRange(0,i);
    position.needsUpdate=colors.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  refresh();
  return {mesh,refresh,dispose(){geometry.dispose();material.dispose();}};
}
