import {sampleGround} from './terrain-surface-grid.js?v=116c';

const limit=32;
const axes=[[1,0],[0,1],[-1,0],[0,-1]];
const copy=list=>list.map(h=>h.slice());

export function houseNear(houses,x,y,radius=27){
  return houses.some(([a,b,t,w=32])=>{
    const [dx,dy]=axes[t],extra=(w-32)/2;
    const d=Math.max(-extra,Math.min(extra,(x-a)*dx+(y-b)*dy));
    return (a+d*dx-x)**2+(b+d*dy-y)**2<radius*radius;
  });
}
function joint([x,y,t,w=32],[a,b,r,v=32]){
  if(t!==r)return 0;
  const [dx,dy]=axes[t],d=(a-x)*dx+(b-y)*dy;
  return (a-x)*dy===(b-y)*dx&&Math.abs(d)===(w+v)/2+2?Math.sign(d):0;
}
export function validHouses(houses){
  if(!Array.isArray(houses)||houses.length>limit)return false;
  for(let i=0;i<houses.length;i++){
    const h=houses[i];
    if(!Array.isArray(h)||![3,6].includes(h.length)||!h.every(Number.isInteger))return false;
    if(Math.abs(h[0])>288||Math.abs(h[1])>288||h[2]<0||h[2]>3)return false;
    const [x,y,t,w=32,height=0,roof=0]=h;
    if(w<32||w>68||w%4||height<0||height>2||roof<0||roof>2||Math.abs(t%2?y:x)+w/2+4>320)return false;
    for(let j=0;j<i;j++){
      const other=houses[j];
      if((h.length===6||other.length===6)&&joint(h,other))continue;
      if(Math.hypot(x-other[0],y-other[1])<60+(w+(other[3]??32)-64)/2)return false;
    }
  }
  return true;
}

// Extrema of a piecewise planar surface on an axis-aligned rectangle occur
// at its corners, interior grid nodes or edge intersections with grid lines
// and NW–SE diagonals. Include the front steps as a second rectangle.
export function houseSupport(grid,[x,y,turn,width=32],water){
  let min=Infinity,max=-Infinity,wet=false;
  const [dx,dy]=axes[turn];
  function sample(a,b){
    const z=sampleGround(grid,a,b).groundZ;
    min=Math.min(min,z);max=Math.max(max,z);
    if(water&&!wet)wet=(water.at(a,b)??0)>z;
  }
  function lines(a,b,offset,each){
    for(let t=offset+grid.step*Math.ceil((a-offset)/grid.step);t<=b;t+=grid.step)each(t);
  }
  function rectangle(u,v,w,h){
    const cx=x+u*dx-v*dy,cy=y+u*dy+v*dx;
    const left=cx-(dx?w:h),right=2*cx-left,top=cy-(dx?h:w),bottom=2*cy-top;
    for(const a of [left,right]){
      sample(a,top);sample(a,bottom);
      lines(top,bottom,grid.min,b=>sample(a,b));
      lines(top,bottom,a,b=>sample(a,b));
    }
    for(const b of [top,bottom])lines(left,right,b,a=>sample(a,b));
    lines(left,right,grid.min,a=>{
      sample(a,top);sample(a,bottom);
      lines(top,bottom,grid.min,b=>sample(a,b));
    });
  }
  rectangle(0,0,width/2+1,15);
  rectangle(0,19,6,4);
  return {min,max,wet,floor:max+3};
}

function approach(roads,x,y){
  let distance=Infinity,turn=0;
  for(const {points:p,width} of roads){
    for(let i=2;i<p.length;i+=2){
      const a=p[i-2],b=p[i-1],dx=p[i]-a,dy=p[i+1]-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)));
      const u=a+t*dx-x,v=b+t*dy-y,d=Math.hypot(u,v);
      if(d<width*.5)return null;
      if(d<distance&&d<=130){
        distance=d;
        turn=Math.abs(u)>Math.abs(v)?(u<0?1:3):(v<0?2:0);
      }
    }
  }
  return turn;
}

const paints=[
  [0xffdfaa,0xb34730,0xce6240,0x267068],
  [0xf7c079,0x794032,0x9a523a,0x39556c],
  [0xf9e3b7,0xb45c28,0xd47d35,0x9d3e29],
  [0xe7a473,0x804038,0xa34b35,0x317277]
];

export function createHouses(THREE,group,grid,initial=[],{water,roads=()=>[],wallNear,dams,treeNear}={}){
  if(!validHouses(initial))throw new TypeError('Invalid houses');
  let houses=copy(initial);
  const perHouse=2340,geometry=new THREE.BufferGeometry(),capacity=perHouse*limit;
  let position,color;
  const material=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.92,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Village • timber cottages';
  group.add(mesh);
  const pigment=new THREE.Color(),cache=[];
  let n=0,selected=-1;
  function build([x,y,turn,width=32,height=0,roof=0],{min,floor},links,active){
    const [dx,dy]=axes[turn],base=min-floor-1;
    const seed=((x*73856093)^(y*19349663))>>>0;
    const [plaster,tile,glaze,paint]=paints[(seed^(seed>>>7))&3];
    const timber=0x643a25,oak=0x91502d,trim=0xffe2a9,stone=0x8f7866,glass=0x274758;
    const extra=(width-32)/2;
    const eaves=22+(seed%3)+height*15,peak=eaves+[14,23,18][roof];
    function point([u,v,h]){
      // Keep the door, steps and timber widths constant while extending bays.
      const sign=Math.sign(u);
      if(h>=eaves-.01&&Math.abs(u)<=16&&Math.abs(v)>=14)u*=width/32;
      else if(Math.abs(u)>6)u+=sign*extra*Math.min(1,(Math.abs(u)-6)/10);
      if(links.includes(sign))u=sign*Math.min(Math.abs(u),width/2+.98);
      position.setXYZ(n,x+u*dx-v*dy,-(y+u*dy+v*dx),floor+h);
      color.setXYZW(n++,pigment.r,pigment.g,pigment.b,1);
    }
    function face(tint,a,b,c,d){
      pigment.setHex(tint);
      point(a);point(b);point(c);
      if(d){point(a);point(c);point(d);}
    }
    function box(tint,u,v,w,d,b,t){
      const p=u-w/2,q=u+w/2,r=v-d/2,s=v+d/2;
      face(tint,[p,r,b],[q,r,b],[q,r,t],[p,r,t]);
      face(tint,[q,s,b],[p,s,b],[p,s,t],[q,s,t]);
      face(tint,[p,s,b],[p,r,b],[p,r,t],[p,s,t]);
      face(tint,[q,r,b],[q,s,b],[q,s,t],[q,r,t]);
      face(tint,[p,r,t],[q,r,t],[q,s,t],[p,s,t]);
    }
    function panel(tint,u,v,w,d,b,t){
      if(d>w)face(tint,[u,v-d/2,b],[u,v+d/2,b],[u,v+d/2,t],[u,v-d/2,t]);
      else face(tint,[u-w/2,v,b],[u+w/2,v,b],[u+w/2,v,t],[u-w/2,v,t]);
    }
    box(0x675447,0,0,34,30,base,-.8);
    // Staggered joints across six courses, with longer quoins on alternate
    // faces. Sink unused courses below grade on low plinths.
    const courses=Math.min(6,Math.ceil((-base-.8)/5.5));
    const rise=(-base-.8)/courses;
    const masonry=[0xada18a,0xa18974,0xc2ac90,0x948379,0xab9781];
    for(let row=0;row<6;row++){
      const top=row<courses?-.98-row*rise:base;
      const bottom=row<courses?top-rise+.36:base;
      for(let wall=0;wall<4;wall++){
        const wide=wall%2===0,length=wide?34:30;
        const shift=(row+wall)%2?2.2:-2.2;
        const p=(k,gap,z)=>{
          const a=(k-2)*length/4+(k>0&&k<4?shift:0)+gap;
          return wide?[a,wall===0?15.12:-15.12,z]:[wall===1?17.12:-17.12,a,z];
        };
        for(let k=0;k<4;k++){
          face(masonry[(seed+row*2+k*3+wall)%5],p(k,.18,bottom),p(k+1,-.18,bottom),
            p(k+1,-.16,top),p(k,.16,top));
        }
      }
    }
    box(0xba9a78,0,0,34.6,30.6,-.8,.2);
    box(plaster,0,0,32,28,0,eaves);
    for(const sx of [-1,1]){
      for(const sy of [-1,1])box(timber,15.6*sx,13.6*sy,1.7,1.7,.2,eaves);
      face(plaster,[-16,sx*14,eaves],[16,sx*14,eaves],[0,sx*14,peak]);
      box(timber,0,sx*14.1,32,1.2,eaves-1,eaves+.6);
      box(oak,0,sx*14.1,1.6,1.2,eaves+.6,peak-1);
      // A roof skirt, rake trim and overlapping courses of fired clay.
      const slope=(u,v,lift=0)=>[u*sx,v,peak+2+lift-
        (roof===2?u*.5+Math.max(0,u-12)*1.25:u*(peak-eaves+2)/20)];
      if(roof===2)face(plaster,[0,sx*14,peak],slope(12,sx*14,-2),[16,sx*14,eaves]);
      face(oak,slope(20,-18,-2),slope(20,18,-2),slope(20,18),slope(20,-18));
      for(let k=0;k<5;k++){
        const a=k*4,b=a+4;
        for(const v of [-18,18])face(timber,slope(a,v,-2),slope(b,v,-2),slope(b,v),slope(a,v));
        face(timber,slope(a,-18,-2),slope(b,-18,-2),slope(b,18,-2),slope(a,18,-2));
        face(k%2?tile:glaze,slope(a,-18),slope(b,-18,.55),slope(b,18,.55),slope(a,18));
        face(tile,slope(b,-18),slope(b,18),slope(b,18,.55),slope(b,-18,.55));
      }
      // Recessed-looking windows on both long walls and opposite gables.
      if(!links.includes(sx))for(const v of [-6,6]){
        panel(timber,sx*16.2,v,.9,7,6,16);
        panel(glass,sx*16.8,v,.45,5,7,15);
        panel(trim,sx*17.1,v,.4,5,10.5,11.4);
        panel(oak,sx*16.8,v,2,8,5.3,6.5);
        for(let j=1;j<=height;j++){
          const z=j*15;
          panel(timber,sx*16.25,v,.8,7,z+6,z+16);
          panel(glass,sx*16.7,v,.6,5,z+7,z+15);
        }
      }
      for(const sy of [-1,1]){
        const u=10*sx;
        panel(paint,u,14.2*sy,8,1,6,16);
        panel(glass,u,14.9*sy,4.8,.6,7,15);
        panel(trim,u,15.25*sy,5,.35,10.4,11.3);
        panel(oak,u,15*sy,8.4,2,5.4,6.4);
        if(width>=44)for(let j=0;j<=height;j++)panel(trim,u,(j?15.1:15.4)*sy,.55,.2,j*15+7,j*15+15);
        for(let j=1;j<=height;j++){
          const z=j*15;
          panel(timber,u,14.3*sy,7,1,z+6,z+16);
          panel(glass,u,14.7*sy,5,1,z+7,z+15);
          panel(trim,u,14.9*sy,5,1,z+10.5,z+11.4);
        }
      }
      if(links.includes(sx))box(timber,16.45*sx,0,1,28.9,.1,eaves);
    }
    for(let j=1;j<=height;j++)box(timber,0,0,32.9,29,j*15+3,j*15+4.3);
    box(active?0xffc753:tile,0,0,2.5,37,peak+1,peak+3);
    box(timber,0,14.2,10,1.4,0,17);
    box(paint,0,15,7.9,.8,.2,15.5);
    box(0xe8bd57,2.4,15.7,1.2,.8,7,8.3);
    box(oak,0,15.5,12,4,16.4,17.7);
    const drop=Math.max(3,floor-sampleGround(grid,x-23*dy,y+23*dx).groundZ);
    // Maintain a fixed slot size so later cottages do not move in the buffer.
    const steps=Math.max(3,Math.min(8,Math.ceil(drop/2.5)));
    // Each stone course supports the entire stair above it. The last one
    // extends into the slope, even when the two sides have different heights.
    for(let i=0;i<8;i++){
      if(i>=steps){box(stone,0,0,0,0,base,base);continue;}
      const y0=14.95,y1=15+(i+1)*8/steps;
      const t=-drop*(i+.15)/steps,b=i===steps-1?base:-drop*(i+1.15)/steps;
      const w=5+i/(steps-1),tint=masonry[(i+2)%5];
      face(0xdcc4a0,[-w,y0,t],[w,y0,t],[w,y1,t],[-w,y1,t]);
      for(const s of [-1,1])face(tint,[s*w,y0,b],[s*w,y1,b],[s*w,y1,t],[s*w,y0,t]);
      face(tint,[-w,y1,b],[w,y1,b],[w,y1,t-.38],[-w,y1,t-.38]);
      face(0xdfc296,[-w,y1,t-.38],[w,y1,t-.38],[w,y1,t],[-w,y1,t]);
    }
    const chimneyX=(seed&32)?-5:5;
    box(stone,chimneyX,-8,4,5,peak-11,peak+6);
    box(0xb36344,chimneyX,-8,6.5,6.5,peak+6,peak+8);
    box(0x422d28,chimneyX,-8,4,4,peak+8,peak+8.3);
  }
  function refresh(){
    if(houses.length&&!position){
      position=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
      color=new THREE.BufferAttribute(new Uint8Array(capacity*4),4,true);
      geometry.setAttribute('position',position);
      geometry.setAttribute('color',color);
    }
    let first=Infinity,last=0;
    for(let i=0;i<houses.length;i++){
      const h=houses[i],support=houseSupport(grid,h),[x,y,turn]=h,[dx,dy]=axes[turn];
      const links=houses.map(other=>joint(h,other)).filter(Boolean);
      const key=[...h,support.min,support.floor,sampleGround(grid,x-23*dy,y+23*dx).groundZ,selected===i,...links].join('/');
      if(key===cache[i])continue;
      cache[i]=key;n=i*perHouse;
      build(h,support,links,selected===i);
      if(n>(i+1)*perHouse)throw new RangeError('House vertex count');
      while(n<(i+1)*perHouse)position.setXYZ(n++,x,-y,support.floor);
      first=Math.min(first,i*perHouse);last=n;
    }
    cache.length=houses.length;
    mesh.visible=houses.length>0;
    geometry.setDrawRange(0,perHouse*houses.length);
    if(last){
      for(const attr of [position,color]){
        let lo=first*attr.itemSize,hi=last*attr.itemSize;
        for(const r of attr.updateRanges){lo=Math.min(lo,r.start);hi=Math.max(hi,r.start+r.count);}
        attr.clearUpdateRanges();attr.addUpdateRange(lo,hi-lo);attr.needsUpdate=true;
      }
      geometry.boundingSphere??=new THREE.Sphere(new THREE.Vector3(0,0,95),465);
    }
  }
  function install(index,h){
    const next=houses.slice();
    next[index]=h;
    if(!validHouses(next))return false;
    const [x,y,t,width=32]=h,[dx,dy]=axes[t],extra=(width-32)/2;
    const lines=dams?.paths??[],paths=roads();
    for(const offset of new Set([-extra,0,extra])){
      const a=x+dx*offset,b=y+dy*offset;
      if(treeNear?.(a,b,25)||wallNear?.(a,b)||approach(paths,a,b)===null||
        lines.some(line=>line.some((u,i)=>i%2===0&&Math.hypot(u-a,line[i+1]-b)<26)))return false;
    }
    if(houseSupport(grid,h,water).wet)return false;
    houses=next;refresh();return true;
  }
  function place(a,b){
    const x=Math.round(a),y=Math.round(b),turn=approach(roads(),x,y);
    return turn!==null&&install(houses.length,[x,y,turn]);
  }
  function edit(index,changes){
    if(!houses[index])return false;
    const [x,y,t,w=32,h=0,r=0]=houses[index],width=changes.width??w;
    const next=[x,y,t,width,changes.height??h,changes.roof??r];
    if(width===w&&next[4]===h&&next[5]===r)return false;
    if(width!==w){
      const links=houses.map(other=>joint(houses[index],other)).filter(Boolean);
      if(links.length>1)return false;
      const delta=(w-width)*(links[0]??0)/2;
      next[0]+=axes[t][0]*delta;next[1]+=axes[t][1]*delta;
      return install(index,next);
    }
    return restore(houses.map((v,i)=>i===index?next:v));
  }
  function attach(index,second=houses.length){
    if(!houses[index]||index===second||second<0||second>houses.length)return false;
    const [x,y,t,w=32]=houses[index],[dx,dy]=axes[t];
    if(houses[second]&&houses.some(other=>joint(houses[second],other)))return false;
    const [a,b,,width=32,height=0,roof=0]=houses[second]??[x,y,t,32,0,1];
    const sign=(a-x)*dx+(b-y)*dy<0?-1:1;
    const gap=(w+width)/2+2;
    for(const direction of [sign,-sign]){
      if(install(second,[x+dx*direction*gap,y+dy*direction*gap,t,width,height,roof]))return true;
    }
    return false;
  }
  function erase(x,y){
    const i=houses.findIndex(h=>houseNear([h],x,y,28));
    if(i<0)return false;
    houses.splice(i,1);refresh();return true;
  }
  function pick(raycaster){
    if(!mesh.visible)return null;
    mesh.updateWorldMatrix(true,false);
    const hit=raycaster.intersectObject(mesh,false)[0];
    return hit?houses[Math.floor(hit.faceIndex*3/perHouse)].slice(0,2):null;
  }
  function restore(list){
    if(!validHouses(list))return false;
    houses=copy(list);refresh();return true;
  }
  function dispose(){group.remove(mesh);geometry.dispose();material.dispose();}
  refresh();
  function select(index){
    if(index===selected)return;
    selected=index;refresh();
  }
  return {place,erase,edit,attach,select,pick,refresh,restore,dispose,get houses(){return copy(houses);}};
}





