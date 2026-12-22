import {sampleGround} from './terrain-surface-grid.js?v=116c';

const snap=v=>Math.round(Math.max(-320,Math.min(320,v)));
const clone=lines=>lines.map(line=>line.slice());
export function validWalls(lines){
  if(!Array.isArray(lines)||lines.length>96)return false;
  let count=0,total=0;
  for(const line of lines){
    if(!Array.isArray(line)||line.length<4||line.length%2||(count+=line.length/2)>1536)return false;
    if(!line.every(v=>Number.isInteger(v)&&Math.abs(v)<=320))return false;
    for(let i=2;i<line.length;i+=2){
      const length=Math.hypot(line[i]-line[i-2],line[i+1]-line[i-1]);
      if(!length||(total+=length)>24000)return false;
    }
  }
  return true;
}
function nearest(x,y,a,b,c,d){
  const u=c-a,v=d-b,t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v||1)));
  return [a+t*u,b+t*v];
}
function dist2(x,y,a,b,c,d){
  const [i,j]=nearest(x,y,a,b,c,d);
  return (x-i)**2+(y-j)**2;
}
export function wallNear(lines,x,y,radius=32){
  for(const l of lines)for(let i=2;i<l.length;i+=2)
    if(dist2(x,y,l[i-2],l[i-1],l[i],l[i+1])<radius*radius)return true;
  return false;
}

// Bucket road capsules so editing one wall does not scan the entire road network per sample.
function crossings(roads){
  const buckets=new Map(),cell=v=>Math.floor(v/40);
  for(const {points:p,width} of roads)for(let i=2;i<p.length;i+=2){
    const a=p[i-2],b=p[i-1],c=p[i],d=p[i+1],r=width/2+2;
    const segment=[a,b,c,d,r*r];
    for(let j=cell(Math.min(b,d)-r);j<=cell(Math.max(b,d)+r);j++)
      for(let k=cell(Math.min(a,c)-r);k<=cell(Math.max(a,c)+r);k++){
        const key=j*32+k;
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key).push(segment);
      }
  }
  return (x,y)=>{
    const nearby=buckets.get(cell(y)*32+cell(x));
    if(nearby)for(const [a,b,c,d,r] of nearby)if(dist2(x,y,a,b,c,d)<=r)return true;
    return false;
  };
}

// Keep the original centre line intact. Removing or moving a road closes its opening.
export function wallRuns(lines,roads){
  const blocked=crossings(roads),runs=[];
  for(const l of lines){
    let x=l[0],y=l[1],inside=blocked(x,y),run=inside?[]:[[x,y]];
    const finish=()=>{if(run.length>1)runs.push(run);run=[];};
    for(let i=2;i<l.length;i+=2){
      const a=l[i-2],b=l[i-1],u=l[i]-a,v=l[i+1]-b;
      const n=Math.ceil(Math.hypot(u,v)/4);
      for(let k=1;k<=n;k++){
        const cx=a+u*k/n,cy=b+v*k/n,hit=blocked(cx,cy);
        if(inside!==hit){
          let low=0,high=1;
          for(let j=0;j<7;j++){
            const mid=(low+high)/2;
            if(blocked(x+(cx-x)*mid,y+(cy-y)*mid)===inside)low=mid;else high=mid;
          }
          const t=hit?low:high;
          run.push([x+(cx-x)*t,y+(cy-y)*t]);
          if(hit)finish();
        }
        if(!hit&&(k===n||k%3===0))run.push([cx,cy]);
        x=cx;y=cy;inside=hit;
      }
    }
    finish();
  }
  return runs;
}

function clip(lines,x,y){
  const result=[];
  for(const l of lines){
    let part=[];
    const finish=()=>{if(part.length>=4)result.push(part);part=[];};
    for(let i=2;i<l.length;i+=2){
      const a=l[i-2],b=l[i-1],dx=l[i]-a,dy=l[i+1]-b;
      const n=Math.ceil(Math.hypot(dx,dy)/12);
      if(dist2(x,y,a,b,l[i],l[i+1])>14**2){
        if(!part.length)part.push(a,b);
        part.push(l[i],l[i+1]);continue;
      }
      for(let j=0;j<n;j++){
        const u=snap(a+dx*j/n),v=snap(b+dy*j/n),s=snap(a+dx*(j+1)/n),t=snap(b+dy*(j+1)/n);
        if(dist2(x,y,u,v,s,t)<=14**2){finish();continue;}
        if(!part.length)part.push(u,v);
        part.push(s,t);
      }
    }
    finish();
  }
  return result;
}

export function createWalls(THREE,group,grid,initial=[],roads=[]){
  if(!validWalls(initial))throw new TypeError('Invalid walls');
  let saved=clone(initial),draft=saved,state,mesh,capacity=0,count=0;
  const geometry=new THREE.BoxGeometry(1,1,1);
  const material=new THREE.MeshStandardMaterial({roughness:.96,flatShading:true});
  const color=new THREE.Color(),matrix=new THREE.Matrix4();
  function grow(){
    capacity=Math.max(256,capacity*2);
    const next=new THREE.InstancedMesh(geometry,material,capacity);
    next.name='Stone walls';next.frustumCulled=false;
    next.setColorAt(0,color);
    if(mesh){
      next.instanceMatrix.array.set(mesh.instanceMatrix.array);
      next.instanceColor.array.set(mesh.instanceColor.array);
      group.remove(mesh);mesh.dispose();
    }
    group.add(next);mesh=next;
  }
  // The top and bedding courses shear along the slope. The foundation continues below ground.
  function stone(x,y,z,u,v,length,width,height,rise,tint){
    if(count===capacity)grow();
    matrix.set(u*length,v*width,0,x,-v*length,u*width,0,-y,rise,0,height,z,0,0,0,1);
    mesh.setMatrixAt(count,matrix);mesh.setColorAt(count++,color.setHex(tint));
  }
  function refresh(next=roads){
    roads=next;count=0;
    const posts=new Set();
    for(const run of wallRuns(draft,roads)){
      const nodes=run.map(([x,y])=>({x,y,z:sampleGround(grid,x,y).groundZ}));
      for(let j=1;j<nodes.length;j++){
        const a=nodes[j-1],b=nodes[j],dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy);
        if(L<.05)continue;
        const x=(a.x+b.x)/2,y=(a.y+b.y)/2,z=(a.z+b.z)/2,u=dx/L,v=dy/L,dz=b.z-a.z;
        const tone=Math.abs(Math.floor(x/9+y/7))%4;
        const shade=[0xb49c80,0xc1aa8d,0xaa947f,0xbba991];
        stone(x,y,z/2+9,u,v,L+.24,8.3,z+18,dz,0x796959);
        stone(x,y,z+3,u,v,Math.max(.2,L-.24),9.3,9,dz,shade[tone]);
        stone(x,y,z+12.7,u,v,Math.max(.2,L-.32),9,9,dz,shade[(tone+1)%4]);
        stone(x,y,z+19.7,u,v,Math.max(.2,L-.28),10.6,3.9,dz,0xe6d2ae);
      }
      for(let j=0;j<nodes.length;j++){
        const a=nodes[j-1],b=nodes[j],c=nodes[j+1];
        if(a&&c){
          const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-b.x,vy=c.y-b.y;
          if(ux*vx+uy*vy>.88*Math.hypot(ux,uy)*Math.hypot(vx,vy))continue;
        }
        // Put the post inside the wall end, leaving the road clear.
        const other=a||c,L=Math.hypot(other.x-b.x,other.y-b.y);
        if(L<.05)continue;
        const u=(other.x-b.x)/L,v=(other.y-b.y)/L,offset=a&&c?0:Math.min(6.5,L/2);
        const x=b.x+offset*u,y=b.y+offset*v,key=snap(x)*1000+snap(y);
        if(posts.has(key))continue;
        posts.add(key);
        const z=sampleGround(grid,x,y).groundZ;
        stone(x,y,(z+24)/2,u,v,11.8,11.8,z+24,0,0x948372);
        stone(x,y,z+22,u,v,12.8,12.8,3,0,0xcdb18c);
        stone(x,y,z+25,u,v,13,13,3,0,0xf0dcb8);
      }
    }
    if(!mesh)return;
    mesh.count=count;mesh.visible=!!count;
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
      attr.clearUpdateRanges();
      if(count){attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;}
    }
  }
  function attach(x,y){
    let best=10**2,p=[x,y];
    for(const l of saved)for(let i=2;i<l.length;i+=2){
      const [u,v]=nearest(x,y,l[i-2],l[i-1],l[i],l[i+1]),d=(u-x)**2+(v-y)**2;
      if(d<best){best=d;p=[snap(u),snap(v)];}
    }
    return p;
  }
  function stroke(x,y,houses=[],water,onShore){
    if(!Number.isFinite(x)||!Number.isFinite(y))return false;
    [x,y]=attach(snap(x),snap(y));
    if(!state){
      if(water?.at(x,y)!=null){onShore?.();return false;}
      state={x,y,line:[x,y]};return false;
    }
    const {x:a,y:b,line}=state;
    if(!line)return false;
    let L=Math.hypot(x-a,y-b);
    if(water&&L>=5){
      const steps=Math.ceil(L),dx=(x-a)/steps,dy=(y-b)/steps;
      // Even a sparse pointer move must stop at the first submerged course.
      for(let i=0;i<=steps;i++){
        const u=snap(a+dx*i),v=snap(b+dy*i);
        if(water.at(u,v)==null&&water.at(u+dy*5,v-dx*5)==null&&water.at(u-dy*5,v+dx*5)==null)continue;
        onShore?.();
        const last=Math.max(0,i-2);
        x=snap(a+dx*last);y=snap(b+dy*last);L=Math.hypot(x-a,y-b);
        break;
      }
    }
    if(L<5||houses.some(([u,v])=>dist2(u,v,a,b,x,y)<32**2))return false;
    const n=Math.ceil(L/12),next=line.slice();
    for(let j=1;j<=n;j++)next.push(snap(a+(x-a)*j/n),snap(b+(y-b)*j/n));
    const candidate=[...saved,next];
    if(!validWalls(candidate))return false;
    state={x,y,line:next};draft=candidate;refresh();return true;
  }
  function erase(x,y){
    if(!Number.isFinite(x)||!Number.isFinite(y))return false;
    x=snap(x);y=snap(y);
    const {x:a,y:b}=state||{x,y};
    const n=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)/10));
    let next=draft;
    for(let j=1;j<=n;j++)next=clip(next,a+(x-a)*j/n,b+(y-b)*j/n);
    if(!validWalls(next)||JSON.stringify(next)===JSON.stringify(draft))return false;
    state={x,y};
    draft=next;refresh();return true;
  }
  function end(commit=true){
    const changed=draft!==saved;
    state=undefined;
    if(commit)saved=draft;
    else if(changed){draft=saved;refresh();}
    return commit&&changed;
  }
  function restore(lines,next=roads){
    if(!validWalls(lines))return false;
    state=undefined;saved=draft=clone(lines);refresh(next);return true;
  }
  function dispose(){
    if(mesh){group.remove(mesh);mesh.dispose();}
    geometry.dispose();material.dispose();
  }
  refresh();
  return {stroke,erase,end,refresh,restore,dispose,get walls(){return clone(draft);}};
}
