import {makeBoard} from '../card-3d/card-geometry.js';
import {createToolPicker} from './scene-pick.js';
import {kinshipPrints} from './scene-kinship-print.js?v=149a';

// All poses are local centres on the mat in table units, +Y down.
const cloth={width:960,height:880},label={width:259.2,height:160},card={width:190,height:304};
const top=1.2,thickness=3.8,step=3.9;
export function kinshipLayout({id,paths}){
  const cards=[{...label,key:'family',x:0,y:-275,rank:'family',path:paths[0]}],threads=[];
  for(const [i,path] of paths.entries()){
    const x=(i-(paths.length-1)/2)*300;
    const genus='genus:'+path.genus;
    cards.push({...label,key:genus,x,y:-40,rank:'genus',path},
      {...card,key:path.id,x,y:233,rank:'species',path});
    threads.push({from:'family',to:genus,offset:x*.23,id:path.id},
      {from:genus,to:path.id,offset:0,id:path.id});
  }
  return {cloth,cards,threads,id};
}

// Keep one indexed tube per edge. Only neighbouring tubes need new vertex
// positions when a node moves. Their ends terminate inside the card stock.
function cord(T,dashed=false){
  const segments=48,n=8,points=(segments+1)*n;
  const p=new T.Float32BufferAttribute(new Float32Array(points*3),3);
  const normals=new T.Float32BufferAttribute(new Float32Array(points*3),3);
  const indices=[],geometry=new T.BufferGeometry();
  for(let i=0;i<segments;i++)for(let j=0;j<n;j++){
    if(dashed&&i%12>=7)continue;
    const a=i*n+j,b=i*n+(j+1)%n;
    indices.push(a,b,b+n,a,b+n,a+n);
  }
  geometry.setIndex(indices);geometry.setAttribute('position',p);geometry.setAttribute('normal',normals);
  let last;
  function bend(x0,y0,x1,y1){
    if(last&&last[0]===x0&&last[1]===y0&&last[2]===x1&&last[3]===y1)return;
    last=[x0,y0,x1,y1];
    const r=dashed?1.12:1.56,dx=x1-x0,dy=y0-y1;
    for(let i=0;i<=segments;i++){
      const t=i/segments,q=1-t;
      const f=t*t*(3-2*t),g=t*(1.5-1.5*t+t*t);
      const a=Math.atan2(dy*(1.5-3*t*q),dx*6*t*q);
      const x=x0+dx*f,y=-y0+dy*g;
      for(let j=0;j<n;j++){
        const phi=Math.PI*2*j/n,cos=Math.cos(phi),nz=Math.sin(phi);
        const nx=-Math.sin(a)*cos,ny=Math.cos(a)*cos;
        p.setXYZ(i*n+j,x+r*nx,y+r*ny,top+r*(1+nz));
        normals.setXYZ(i*n+j,nx,ny,nz);
      }
    }
    p.needsUpdate=normals.needsUpdate=true;
    geometry.boundingBox=geometry.boundingSphere=null;
  }
  return {geometry,bend};
}
function overlaps(a,b){
  return Math.abs(a.x-b.x)<(a.width+b.width)/2&&Math.abs(a.y-b.y)<(a.height+b.height)/2;
}
export function makeKinshipModel(T,layout,prints){
  const root=new T.Group();
  root.name='kinship';
  const plain=color=>new T.MeshStandardMaterial({color,roughness:.96});
  const paperEdge=plain(0xbdab8d),linenEdge=plain(0x988e79);
  const twine=plain(0x436452),chosen=plain(0xaf4823);
  const small=makeBoard(T,{...label,seed:'kinship-label'}),large=makeBoard(T,card);
  function mesh(name,geometry,material,action='sheet'){
    const m=new T.Mesh(geometry,material);
    m.name=name;m.userData.action=action;
    m.receiveShadow=true;root.add(m);
    return m;
  }
  const face=map=>new T.MeshStandardMaterial({map,roughness:.96});
  const fabric=makeBoard(T,{...cloth,radius:9,seed:'kinship-cloth',irregularity:.45});
  const mat=mesh('kinship-linen',fabric,[face(prints.linen),linenEdge]);
  mat.scale.z=top;mat.position.z=top/2;
  const contacts=[label,card].map(({width,height},i)=>({
    geometry:new T.PlaneGeometry(width+26,height+26),
    material:new T.MeshBasicMaterial({map:prints.contacts?.[i],transparent:true,depthWrite:false,toneMapped:false})
  }));
  const nodes=new Map();
  for(const [i,c] of layout.cards.entries()){
    const species=c.rank==='species';
    const item=mesh('kinship-'+c.rank+'-'+c.path[c.rank],species?large:small,
      [face(prints.faces[i]),paperEdge],c.key);
    item.scale.z=thickness;
    const {geometry,material}=contacts[Number(species)];
    const shadow=new T.Mesh(geometry,material);
    shadow.name='kinship-contact';root.add(shadow);
    nodes.set(c.key,{...c,base:c,item,shadow});
  }
  const shape=new T.Shape();
  shape.moveTo(0,0);shape.lineTo(35,0);shape.lineTo(26,-15);
  shape.lineTo(35,-30);shape.lineTo(0,-30);shape.closePath();
  const ribbon=mesh('kinship-current',new T.ExtrudeGeometry(shape,{depth:1.15,bevelEnabled:false}),chosen);
  const edges=[...layout.threads,{from:'order',to:'family',offset:0}].map((edge,i)=>{
    const {geometry,bend}=cord(T,edge.from==='order');
    return {...edge,bend,item:mesh('kinship-thread-'+i,geometry,twine)};
  });
  const order=Array.from(nodes.values());
  let active;
  root.arrange=({poses,active:key,hover})=>{
    if(active!==key&&nodes.has(key)){
      const node=nodes.get(key);
      order.splice(order.indexOf(node),1);order.push(node);
    }
    active=key;
    const focus=nodes.get(active)||nodes.get(layout.id);
    for(const [i,c] of order.entries()){
      const pose=poses?.[c.key]??c.base;
      c.x=pose.x;c.y=pose.y;
      c.layer=0;
      for(let j=0;j<i;j++)if(overlaps(c,order[j]))c.layer=Math.max(c.layer,order[j].layer+1);
      const z=top+c.layer*step;
      c.item.position.set(c.x,-c.y,z+thickness/2);
      c.shadow.position.set(c.x,-c.y,z+.035);
      c.item.material[0].color.set(c.key===hover?0xfff2d5:0xffffff);
    }
    if(focus){
      const side=focus.x+focus.width/2+35>cloth.width/2?-1:1;
      ribbon.scale.x=side;
      ribbon.position.set(focus.x+side*(focus.width/2-1),-focus.y+focus.height/2-18,top+.04+focus.layer*step);
      ribbon.userData.action=focus.key;
    }
    for(const edge of edges){
      const a=nodes.get(edge.from),b=nodes.get(edge.to);
      const x0=a?a.x+edge.offset:0,y0=a?a.y+a.height/2-3:-390;
      const x1=b.x,y1=b.y-b.height/2+3;
      edge.bend(x0,y0,x1,y1);
      edge.item.material=(focus?.rank==='family'?edge.from==='order':edge.id===focus?.path.id)?chosen:twine;
    }
    root.updateWorldMatrix(true,true);
  };
  root.arrange({});
  return root;
}
function release(root){
  const items=new Set();
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    items.add(obj.geometry);
    for(const m of [obj.material].flat()){items.add(m);if(m.map)items.add(m.map);}
  });
  for(const item of items)item.dispose();
  root.removeFromParent();
}
export function createKinship({THREE,scene,view,viewport,mobile,invalidate}){
  let live,pick,job,current;
  function clear(){
    job?.abort();job=current=undefined;
    if(live)release(live);
    live=pick=undefined;
  }
  function move(snapshot){
    if(!current)return;
    current=snapshot;
    if(!live)return;
    live.position.set(snapshot.x,-snapshot.y,.08);
    live.arrange(snapshot);
    invalidate();
  }
  async function set(snapshot){
    clear();invalidate();
    if(!snapshot?.paths?.length)return;
    current=snapshot;
    const layout=kinshipLayout(snapshot);
    job=new AbortController();
    const {signal}=job;
    try{
      const prints=await kinshipPrints(THREE,layout,snapshot.lang,mobile,signal);
      if(signal.aborted){
        for(const map of [prints.linen,...prints.faces,...prints.contacts])map.dispose();
        return;
      }
      live=makeKinshipModel(THREE,layout,prints);
      scene.add(live);
      pick=createToolPicker({THREE,scene,view,viewport,root:live});
      move(current);
    }catch(error){
      if(!signal.aborted)throw error;
    }
  }
  return {set,move,pick:({x,y})=>pick?.(x,y)?.action,elevation:({x,y})=>{
    const hit=pick?.(x,y);
    if(hit)return hit.action==='sheet'?top+.08:hit.hit.point.z;
  },dispose:clear};
}
