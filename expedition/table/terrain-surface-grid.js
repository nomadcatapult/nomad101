// Table XY grows to the right and down. Heights and brush radii use desk units.
const size=65, step=10, min=-320, seaLevel=38;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function createGrid(saved){
  const heights=new Uint8Array(size*size);
  if(saved)heights.set(saved);
  else for(let k=0;k<heights.length;k++){
    const x=min+(k%size)*step,y=min+Math.floor(k/size)*step;
    const bump=(u,v,w,d)=>Math.exp(-(((x-u)/w)**2+((y-v)/d)**2));
    const shelf=1-Math.hypot((x+6)/266,(y+4)/245);
    const fold=5*Math.sin(x/38+y/20)+3*Math.cos(x/15-y/43)+2*Math.cos(y/17);
    // A rocky spine, a dry bowl above the beach and a narrow eastern inlet.
    const z=34+Math.min(19,shelf*66)+fold+66*bump(-93,-92,89,90)
      +30*bump(47,-127,75,60)-25*bump(208,62,109,36)
      -19*bump(-74,79,54,44)+11*bump(-74,79,110,90);
    heights[k]=clamp(Math.round(z),8,138);
  }
  return {size,step,min,heights,seaLevel};
}

// The same NW–SE triangles are used for CPU hits and drawing.
export function sampleGround(grid,x,y){
  const {heights:h}=grid;
  const u=(x-min)/step,v=(y-min)/step;
  if(u<0||v<0||u>size-1||v>size-1)return null;
  const i=Math.min(size-2,Math.floor(u)),j=Math.min(size-2,Math.floor(v)),id=j*size+i;
  const dx=u-i,dy=v-j,a=h[id],b=h[id+1],c=h[id+size],d=h[id+size+1];
  const gx=dx>=dy?b-a:d-c,gy=dx>=dy?d-b:c-a,len=Math.hypot(gx,gy,step);
  return {groundZ:a+gx*dx+gy*dy,normal:{x:-gx/len,y:-gy/len,z:step/len},cellId:id};
}

export function terrainProbe(grid,site,water){
  function sample(point){
    const x=point.x-site.x,y=point.y-site.y;
    const ground=sampleGround(grid,x,y);
    if(!ground)return null;
    const waterZ=water.at(x,y),wet=waterZ!=null&&waterZ>ground.groundZ;
    return {...ground,surfaceId:'landscape',waterZ,water:wet,point,local:{x,y},
      z:wet?waterZ:ground.groundZ,normal:wet?{x:0,y:0,z:1}:ground.normal};
  }
  function hit(screen,camera){
    const a=camera.toWorld(screen,0),b=camera.toWorld(screen,1);
    const at=z=>sample({x:a.x+(b.x-a.x)*z,y:a.y+(b.y-a.y)*z});
    // Intersect from the top. Refine only the first crossing.
    for(let z=139;z>=8;z--){
      let p=at(z);
      if(!p||p.z<z)continue;
      let lo=z,hi=z+1;
      for(let n=0;n<9;n++){
        const mid=(lo+hi)/2,q=at(mid);
        if(q&&q.z>=mid){lo=mid;p=q;}else hi=mid;
      }
      return p;
    }
    return null;
  }
  hit.at=sample;
  return hit;
}

// Evaluate distance to each continuous segment against the original grid.
// Overlapping strokes within one gesture never accumulate frame-rate bias.
export function startStroke(grid,tool,radius,point){
  const h=grid.heights,base=h.slice();
  const target=Math.round(sampleGround(grid,point.x,point.y).groundZ);
  let start=point;
  return function apply(end){
    const {x,y}=start;
    const vx=end.x-x,vy=end.y-y,length=vx*vx+vy*vy;
    const from=(a,b)=>Math.max(0,Math.floor((Math.min(a,b)-radius-min)/step));
    const to=(a,b)=>Math.min(size-1,Math.ceil((Math.max(a,b)+radius-min)/step));
    const i0=from(x,end.x),i1=to(x,end.x),j1=to(y,end.y);
    let changed=false;
    for(let j=from(y,end.y);j<=j1;j++)for(let i=i0;i<=i1;i++){
      const dx=i*step+min-x,dy=j*step+min-y,k=j*size+i;
      const t=length?clamp((dx*vx+dy*vy)/length,0,1):0;
      const d=Math.hypot(dx-t*vx,dy-t*vy)/radius;
      if(d>=1)continue;
      const f=clamp((1-d)/(tool==='flat'?.45:1),0,1);
      const delta=tool==='flat'?target-base[k]:tool==='raise'?16:-16;
      const next=clamp(Math.round(base[k]+delta*f*f*(3-2*f)),8,138);
      if(Math.abs(next-base[k])>Math.abs(h[k]-base[k])){h[k]=next;changed=true;}
    }
    start=end;
    return changed;
  };
}

// Extend only the rim. Each sample stays on its own ray and outside the full
// editable square, including the four corner vertices of old landscapes.
export function islandAlpha(x,y){
  const a=Math.atan2(y,x);
  const d=Math.hypot(x,y)+11*Math.sin(5*a)+6*Math.cos(11*a)+4*Math.sin(21*a)+3*Math.cos(43*a);
  const t=clamp((d-292)/123,0,1);
  return 1-t*t*(3-2*t);
}
export function islandEdge(x,y,t){
  if(!t)return {x,y};
  const a=Math.atan2(y,x),r=Math.hypot(x,y);
  const radius=429+17*Math.sin(3*a+.3)+14*Math.cos(5*a-.6)+9*Math.sin(9*a)+
    6*Math.cos(17*a)+5*Math.sin(33*a)+3*Math.cos(69*a);
  const f=1+t*(Math.max(13+3*Math.sin(39*a),radius-r)/r);
  return {x:x*f,y:y*f};
}

export function groundMesh(THREE,grid){
  const n=size*size,idx=[],ring=[];
  for(let i=0;i<size-1;i++)ring.push(i);
  for(let i=0;i<size-1;i++)ring.push((i+1)*size-1);
  for(let i=0;i<size-1;i++)ring.push(n-1-i);
  for(let i=0;i<size-1;i++)ring.push((size-1-i)*size);
  const geometry=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(new Float32Array(n*3),3);
  const color=new THREE.BufferAttribute(new Float32Array(n*4),4);
  geometry.setAttribute('position',position);geometry.setAttribute('color',color);
  let seed=3277;
  const rng=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pigment=new Float32Array(n);
  for(let i=0;i<n;i++){
    const x=i%size,y=Math.floor(i/size);
    position.setXYZ(i,min+x*step,-min-y*step,0);
    pigment[i]=.45*Math.sin(x*.46+y*.11+.8*Math.sin(y*.52))+.27*Math.cos(y*.63-x*.25)+.68*(rng()-.5);
    if(x<size-1&&y<size-1)idx.push(i,i+size+1,i+1,i,i+size,i+size+1);
  }
  geometry.setIndex(idx);
  const material=new THREE.MeshStandardMaterial({roughness:1,vertexColors:true,transparent:true});
  const mesh=new THREE.Mesh(geometry,material);
  const stops=[[8,0x9e7350],[35,0xc89562],[42,0xffdb92],[46,0xf5cd81],[52,0xc0ce69],
    [66,0x8fb64e],[83,0x5e9949],[96,0x977650],[115,0xdfbb89],[138,0xf9dfb0]].map(([z,v])=>[z,new THREE.Color(v)]);
  const c=new THREE.Color(),stone=new THREE.Color(0xac805a),sun=new THREE.Color(0xefcc65);
  // A translucent skirt for dry areas only. It never changes picking or writes
  // to the depth buffer, and shares its outer contour with the water wash.
  const band=new THREE.BufferGeometry(),outer=[],m=ring.length;
  const edgePos=new THREE.BufferAttribute(new Float32Array(m*5*3),3);
  const edgeCol=new THREE.BufferAttribute(new Float32Array(m*5*4),4);
  for(let i=0;i<m;i++)for(let k=0;k<5;k++){
    const id=ring[i],a=i*5+k,b=((i+1)%m)*5+k;
    const p=islandEdge(position.getX(id),-position.getY(id),k/4);
    edgePos.setXYZ(a,p.x,-p.y,0);
    if(k<4)outer.push(a,b,a+1,b,b+1,a+1);
  }
  band.setAttribute('position',edgePos);band.setAttribute('color',edgeCol);band.setIndex(outer);
  const wash=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  const skirt=new THREE.Mesh(band,wash);
  skirt.frustumCulled=false;skirt.renderOrder=1;mesh.add(skirt);
  let levels;
  const fringe=[],base=createGrid().heights;
  for(let i=0;i<n;i++){
    const x=position.getX(i),y=-position.getY(i);
    color.setW(i,1);
    if(Math.hypot(x,y)>258)fringe.push([i,islandAlpha(x,y)]);
  }
  const opacity=[1,.82,.52,.21,0];
  function rim(next=levels){
    levels=next;
    let changed=false;
    for(const [id,fade] of fringe){
      const changedGround=base[id]!==grid.heights[id];
      const alpha=levels?.[id]>grid.heights[id]?(changedGround?1-fade:0):changedGround?1:fade;
      if(Math.fround(alpha)!==color.getW(id)){color.setW(id,alpha);changed=true;}
    }
    if(changed)color.needsUpdate=true;
    let visible=false;
    for(let i=0;i<m;i++){
      const id=ring[i],wet=levels?.[id]>grid.heights[id];
      visible||=!wet;
      for(let k=0;k<5;k++){
        const t=k/4,e=t*t*(3-2*t),a=i*5+k;
        edgePos.setZ(a,grid.heights[id]*(1-e)+.4*e);
        const tint=1-.52*e;
        edgeCol.setXYZW(a,color.getX(id)*tint,color.getY(id)*tint,color.getZ(id)*tint,color.getW(id)*opacity[k]);
      }
    }
    skirt.visible=visible;
    if(visible)edgePos.needsUpdate=edgeCol.needsUpdate=true;
  }
  function refresh(){
    const h=grid.heights;
    for(let k=0;k<n;k++){
      const z=h[k],j=k%size;
      const dx=h[j<size-1?k+1:k]-h[j?k-1:k],dy=h[k<n-size?k+size:k]-h[k>=size?k-size:k];
      const rock=clamp((Math.hypot(dx,dy)-9)/18,0,1)*clamp((z-45)/15,0,1);
      position.setZ(k,z);
      const tone=clamp(z+pigment[k]*3,8,138);
      let i=1;
      while(tone>stops[i][0])i++;
      const [a,lo]=stops[i-1],[b,hi]=stops[i];
      c.copy(lo).lerp(hi,(tone-a)/(b-a)).lerp(stone,rock*.85);
      if(z>47&&z<84)c.lerp(sun,.24*Math.max(0,pigment[k]));
      c.multiplyScalar(clamp(.96+.11*pigment[k]+.012*(dx+dy),.58,1.28));
      color.setXYZ(k,c.r,c.g,c.b);
    }
    rim();position.needsUpdate=color.needsUpdate=true;
    geometry.computeVertexNormals();geometry.computeBoundingSphere();
  }
  const flecks=groundDetails(THREE,mesh,grid,rng);
  refresh();
  return {mesh,refresh,rim,details:flecks.refresh,dispose(){flecks.dispose();band.dispose();wash.dispose();geometry.dispose();material.dispose();}};
}

// Small clusters of angled leaf strokes and faceted chips. Scatter once, then
// reproject onto the edited triangles. No textures, frame loop or per-tuft mesh.
function groundDetails(THREE,parent,grid,rng){
  const geo=new THREE.BufferGeometry(),cap=420*2*12;
  const pos=new THREE.BufferAttribute(new Float32Array(cap*3),3);
  const col=new THREE.BufferAttribute(new Uint8Array(cap*3),3,true);
  geo.setAttribute('position',pos);geo.setAttribute('color',col);
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geo,mat);mesh.frustumCulled=false;parent.add(mesh);
  const colors=[0x587037,0x85a93b,0xc9d968,0xf4da74,0x785337,0xc99d69,0xfbe1af,0xb37e50].map(v=>new THREE.Color(v));
  const packs=[];
  // Fixed random bearings, unequal radii and variable counts avoid marching
  // triplets. This runs only at creation, never while sculpting.
  for(let i=0;i<138&&packs.length<400;i++){
    const x=540*(rng()-.5),y=500*(rng()-.5);
    const count=1+Math.floor(rng()*4),spread=4+10*rng();
    let bearing=rng()*2*Math.PI;
    for(let j=0;j<count&&packs.length<400;j++){
      const radius=j===0?0:spread*(.38+.74*rng());
      bearing+=1.4+1.7*rng();
      packs.push([x+Math.cos(bearing)*radius,y+Math.sin(bearing)*radius,rng(),rng(),rng()]);
    }
  }
  let n=0;
  function vert(x,y,z,id){
    const c=colors[id];
    pos.setXYZ(n,x,-y,z);col.setXYZ(n++,c.r,c.g,c.b);
  }
  const blocked=new Uint8Array(size*size);
  function reserve(x,y,r){
    const a=(x-min)/step,b=(y-min)/step;
    for(let j=Math.max(0,Math.ceil(b-r));j<=Math.min(size-1,b+r);j++)
      blocked.fill(1,j*size+Math.max(0,Math.ceil(a-r)),j*size+Math.min(size,Math.floor(a+r)+1));
  }
  function refresh(houses,walls,roads,water){
    blocked.fill(0);
    for(const [x,y] of houses)reserve(x,y,3.2);
    function path(p,r){
      for(let i=2;i<p.length;i+=2){
        const x=p[i-2],y=p[i-1],a=p[i]-x,b=p[i+1]-y,N=Math.ceil(Math.hypot(a,b)/step);
        for(let j=0;j<=N;j++)reserve(x+a*j/N,y+b*j/N,r);
      }
    }
    for(const p of walls)path(p,1.25);
    for(const r of roads)path(r.points,1+r.width/20);
    n=0;
    for(const [x,y,s,t,u] of packs){
      if(blocked[Math.round((x-min)/step)+size*Math.round((y-min)/step)])continue;
      const {groundZ:z,normal}=sampleGround(grid,x,y);
      if(z<39||water.at(x,y)>z)continue;
      if(normal.z<.91||z>90||z<47){
        const r=1.2+s*3.7,h=1+2*t;
        const corners=[[-r,0],[0,-.65*r],[r,0],[.36*r,.75*r]];
        for(let j=0;j<4;j++){
          const id=[6,5,4,7][j];
          for(const [dx,dy] of [corners[j],corners[(j+1)%4]])vert(x+dx,y+dy,z-.75,id);
          vert(x-r*.12,y-r*.14,z+h,id);
        }
      }else{
        const h=3+5*s;
        for(let j=0;j<3;j++){
          const d=j-1,id=j===0?0:j===1?1:u>.8?3:2;
          vert(x+d*1.1-1,y,z-.5,0);vert(x+d*1.1+1,y,z-.5,id);
          vert(x+d*h*.58+2*t,y+1.8*(u-.5),z+h*(1-.3*Math.abs(d)),id);
        }
      }
    }
    geo.setDrawRange(0,n);mesh.visible=n>0;
    for(const attr of [pos,col]){
      attr.clearUpdateRanges();if(n)attr.addUpdateRange(0,n*3);attr.needsUpdate=true;
    }
  }
  return {refresh,dispose(){geo.dispose();mat.dispose();}};
}
