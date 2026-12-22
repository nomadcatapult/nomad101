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

export function groundMesh(THREE,grid){
  const n=size*size,idx=[],rim=[];
  for(let i=0;i<size-1;i++)rim.push(i);
  for(let i=0;i<size-1;i++)rim.push((i+1)*size-1);
  for(let i=0;i<size-1;i++)rim.push(n-1-i);
  for(let i=0;i<size-1;i++)rim.push((size-1-i)*size);
  const geometry=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(new Float32Array((n+rim.length*2)*3),3);
  const color=new THREE.BufferAttribute(new Float32Array((n+rim.length*2)*3),3);
  geometry.setAttribute('position',position);geometry.setAttribute('color',color);
  for(let i=0;i<n;i++){
    const x=i%size,y=Math.floor(i/size);
    position.setXYZ(i,min+x*step,-min-y*step,0);
    if(x<size-1&&y<size-1)idx.push(i,i+size+1,i+1,i,i+size,i+size+1);
  }
  // Use separate rim normals. Recess the soil slightly behind the water wall.
  for(let i=0;i<rim.length;i++){
    const a=n+2*i,b=n+2*((i+1)%rim.length);
    const x=position.getX(rim[i])*.9997,y=position.getY(rim[i])*.9997;
    position.setXYZ(a,x,y,0);position.setXYZ(a+1,x,y,0);
    color.setXYZ(a,.52,.28,.12);color.setXYZ(a+1,.21,.08,.03);
    idx.push(a,b,a+1,b,b+1,a+1);
  }
  geometry.setIndex(idx);
  const material=new THREE.MeshStandardMaterial({roughness:.96,vertexColors:true});
  const mesh=new THREE.Mesh(geometry,material);
  const stops=[[8,0x97694b],[35,0xce9660],[42,0xffda8d],[46,0xf2c679],[52,0xb9c464],
    [66,0x759746],[83,0x4b7741],[96,0x826c51],[115,0xd0b78e],[138,0xf2e9ce]].map(([z,v])=>[z,new THREE.Color(v)]);
  const c=new THREE.Color();
  const refresh=()=>{
    for(let k=0;k<n;k++){
      const z=grid.heights[k];
      if(position.getZ(k)===z)continue;
      position.setZ(k,z);
      let i=1;
      while(z>stops[i][0])i++;
      const [a,lo]=stops[i-1],[b,hi]=stops[i];
      c.copy(lo).lerp(hi,(z-a)/(b-a)).multiplyScalar(.94+((k*109)%61)/500);
      color.setXYZ(k,c.r,c.g,c.b);
    }
    for(let i=0;i<rim.length;i++)position.setZ(n+2*i,grid.heights[rim[i]]);
    position.needsUpdate=color.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };
  refresh();
  return {mesh,refresh,dispose(){geometry.dispose();material.dispose();}};
}
