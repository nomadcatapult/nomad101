import {sampleGround} from './terrain-surface-grid.js?v=116c';

// A plant's location is also its seed. Undo and file import reproduce its shape.
const limit=160,copy=list=>list.map(p=>p.slice());
export function validPlants(list){
  if(!Array.isArray(list)||list.length>limit)return false;
  const seen=new Set();
  for(const p of list){
    if(!Array.isArray(p)||p.length!==3||!p.every(Number.isInteger))return false;
    const [x,y,kind]=p,key=x*1024+y;
    if(Math.abs(x)>315||Math.abs(y)>315||kind<0||kind>1||seen.has(key))return false;
    seen.add(key);
  }
  return true;
}

export function createGarden(THREE,group,grid,initial=[],{water,blocked}={}){
  let plants=copy(initial),mesh,geo,mat,pos,col,count;
  const max=180,slots=[],offsets=[];
  const palette=[
    [0x244e39,0x427541,0x73a340,0xafcb50,0xddec80],
    [0x164940,0x226957,0x38885d,0x7cba67,0xc2da73],
    [0x6f5224,0xac6e27,0xd79e30,0xf4be44,0xffe482],
    [0x40502c,0x6d8532,0x98b642,0xc6d658,0xefe388],
    [0x563325,0x8c5030,0xc38348,0xffcd67,0xffedba],
    [0x663d3c,0xa95248,0xe47c68,0xf2b17a,0xffeeb8]
  ].map(row=>row.map(v=>new THREE.Color(v)));
  const ground=(x,y)=>sampleGround(grid,Math.max(-320,Math.min(320,x)),Math.max(-320,Math.min(320,y))).groundZ;
  function allocate(){
    geo=new THREE.BufferGeometry();
    pos=new THREE.BufferAttribute(new Float32Array(limit*max*3),3);
    col=new THREE.BufferAttribute(new Uint8Array(limit*max*3),3,true);
    geo.setAttribute('position',pos);geo.setAttribute('color',col);
    mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
    mesh=new THREE.Mesh(geo,mat);mesh.name='Landscape • orchard';
    mesh.frustumCulled=false;group.add(mesh);
    geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,0,96),500);
  }
  function vertex(p,c){
    pos.setXYZ(count,p[0],-p[1],p[2]);col.setXYZ(count++,c.r,c.g,c.b);
  }
  function tri(a,b,c,tint){vertex(a,tint);vertex(b,tint);vertex(c,tint);}
  function build([x,y,kind],z){
    let seed=((x+321)*65537+(y+321)*97+kind*7417)^0x95ade;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const bush=kind===1,size=.8+.35*random(),angle=random()*Math.PI*2;
    const tint=palette[bush?(random()<.35?1:3):random()<.15?2:random()<.62?0:1];
    // Faceted asymmetric crowns. Highlights face the upper left of the table.
    function clump(cx,cy,cz,r,h,colors,depth=0){
      const ring=[],a=random()*Math.PI;
      const bottom=[cx,cy,cz-h*.55],peak=[cx-r*.16,cy-r*.16,cz+h];
      for(let j=0;j<5;j++){
        const phi=a+j*Math.PI*2/5,rr=r*(.84+random()*.32);
        ring.push([cx+rr*Math.cos(phi),cy+rr*Math.sin(phi),cz+h*(.1+random()*.27)]);
      }
      for(let j=0;j<5;j++){
        const p=ring[j],q=ring[(j+1)%5];
        const light=((cx-p[0]+cx-q[0])+(cy-p[1]+cy-q[1]))/r;
        tri(bottom,p,q,colors[light>0?1:0]);
        const face=light>1?4:light>-.45?3:2;
        vertex(peak,colors[Math.min(4,face+1-depth)]);
        vertex(q,colors[Math.max(0,face-depth)]);
        vertex(p,colors[Math.max(0,face-1-depth)]);
      }
    }
    if(!bush){
      const wood=palette[4],h=30*size;
      for(let j=0;j<5;j++){
        const a=angle+j*2*Math.PI/5,b=a+2*Math.PI/5;
        const base=phi=>[x+3*Math.cos(phi),y+3*Math.sin(phi),z-4];
        const tip=phi=>[x+1+1.8*Math.cos(phi),y+1.8*Math.sin(phi),z+h];
        const c=wood[Math.cos(a+.63)+Math.sin(a+.63)<0?2:0];
        tri(base(a),base(b),tip(a),c);tri(tip(a),tip(b),base(b),c);
      }
    }
    const r=size*(bush?5.9:11.7),h=size*(bush?8:15);
    const centre=z+(bush?2:25)*size;
    for(let j=0;j<3;j++){
      const a=angle+j*Math.PI*2/3,dx=Math.cos(a)*r*.66,dy=Math.sin(a)*r*.66;
      const cx=x+dx,cy=y+dy,base=bush?ground(cx,cy)+1:centre+random()*4;
      clump(cx,cy,base,r*(.74+.25*random()),h*(.65+.27*random()),tint,dx+dy>0?1:0);
    }
    clump(x,y,centre+(bush?1:6*size),r,h,tint);
    const buds=bush&&random()<.4?palette[5]:tint;
    clump(x-r*.4,y-r*.55,centre+(bush?3:9*size),r*.52,h*.55,buds);
  }
  function refresh(){
    if(!plants.length){if(mesh)mesh.visible=false;slots.length=0;return;}
    if(!mesh)allocate();
    let first=Infinity;count=0;
    for(let i=0;i<plants.length;i++){
      const [x,y,kind]=plants[i],z=ground(x,y);
      const key=x+','+y+','+kind+','+z;
      if(!kind&&slots[i]===key&&offsets[i]===count){count+=180;continue;}
      slots[i]=key;offsets[i]=count;first=Math.min(first,count);
      build(plants[i],z);
    }
    slots.length=plants.length;
    mesh.visible=true;geo.setDrawRange(0,count);
    if(first<count)for(const a of [pos,col]){
      let low=first*3,high=count*3;
      for(const range of a.updateRanges){low=Math.min(low,range.start);high=Math.max(high,range.start+range.count);}
      a.clearUpdateRanges();a.addUpdateRange(low,high-low);a.needsUpdate=true;
    }
  }
  const near=(x,y,r=26)=>plants.some(([a,b])=>(a-x)**2+(b-y)**2<r*r);
  function place(a,b,kind){
    const x=Math.round(a),y=Math.round(b);
    if(!Number.isFinite(x+y)||Math.abs(x)>315||Math.abs(y)>315||plants.length>=limit||
      plants.some(([u,v,k])=>Math.hypot(u-x,v-y)<(kind?7:14)+(k?7:14))||
      blocked?.(x,y,kind)||water?.at(x,y)>ground(x,y))return false;
    plants.push([x,y,kind]);refresh();return true;
  }
  function erase(x,y){
    let which=-1,best=16;
    plants.forEach(([a,b],i)=>{const d=Math.hypot(x-a,y-b);if(d<best){best=d;which=i;}});
    if(which<0)return false;
    plants.splice(which,1);refresh();return true;
  }
  function pick(raycaster){
    if(!mesh?.visible)return null;
    mesh.updateWorldMatrix(true,false);
    const hit=raycaster.intersectObject(mesh,false)[0];
    if(!hit)return null;
    for(let i=plants.length-1;i>=0;i--)if(offsets[i]<=hit.faceIndex*3)return plants[i].slice(0,2);
    return null;
  }
  refresh();
  return {near,place,erase,refresh,pick,get plants(){return copy(plants);},
    restore(list){plants=copy(list);refresh();},
    dispose(){if(mesh){mesh.removeFromParent();geo.dispose();mat.dispose();}}};
}
