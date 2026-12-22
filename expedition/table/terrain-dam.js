// XY coordinates are local to the terrain; +Y points down the table.
// Paths are the only persisted data. Ground edits rebuild the same cross sections.
const limit=1024,extent=320;
export function validDams(paths){
  if(!Array.isArray(paths)||paths.length>128)return false;
  let count=0;
  for(const path of paths){
    if(!Array.isArray(path)||path.length<4||path.length%2||(count+=path.length/2)>limit)return false;
    for(let k=0;k<path.length;k+=2){
      const x=path[k],y=path[k+1];
      if(!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)>extent||Math.abs(y)>extent)return false;
      if(k){
        const d=(x-path[k-2])**2+(y-path[k-1])**2;
        if(!d||d>144)return false;
      }
    }
  }
  return true;
}
const copy=paths=>paths.map(line=>line.slice());
const snap=x=>Math.max(-extent,Math.min(extent,Math.round(x)));
const clamp=t=>Math.max(0,Math.min(1,t));
function eraseAt(paths,x,y){
  const out=[];
  for(const path of paths){
    let left=0;
    for(let i=0;i<path.length;i+=2){
      if((x-path[i])**2+(y-path[i+1])**2>16**2)continue;
      if(i-left>=4)out.push(path.slice(left,i));
      left=i+2;
    }
    if(path.length-left>=4)out.push(path.slice(left));
  }
  return out;
}
export function createDams(THREE,group,grid,paths=[]){
  if(!validDams(paths))throw new TypeError('Invalid dam paths');
  const {size:N,min,step,seaLevel}=grid;
  // Four undirected slots per node: E, S, SE and SW.
  const heights=new Float32Array(N*N*4),cuts=new Float32Array(heights.length);
  const edges=[[1,0],[0,1],[1,1],[-1,1]];
  function index(a,b){
    const start=Math.min(a,b),d=Math.abs(b-a);
    const slot=d===1?0:d===N?1:d===N+1?2:d===N-1?3:-1;
    return slot<0?-1:start*4+slot;
  }
  function blocks(a,b,z=seaLevel){
    const crest=heights[index(a,b)];
    return crest>0&&crest>=z;
  }
  function cut(a,b){
    const id=index(a,b);
    if(!heights[id])return .5;
    return a<b?cuts[id]:1-cuts[id];
  }
  function ground(x,y){
    const u=clamp((x-min)/(step*(N-1)))*(N-1),v=clamp((y-min)/(step*(N-1)))*(N-1);
    const i=Math.min(N-2,Math.floor(u)),j=Math.min(N-2,Math.floor(v)),a=u-i,b=v-j;
    const k=i+j*N,h=grid.heights;
    return h[k]*(1-Math.max(a,b))+h[k+N+1]*Math.min(a,b)+h[k+1]*Math.max(0,a-b)+h[k+N]*Math.max(0,b-a);
  }
  function barriers(p,q){
    const x=Math.min(p.x,q.x),y=Math.min(p.y,q.y),dx=q.x-p.x,dy=q.y-p.y;
    const hiX=Math.min(N-1,Math.floor((Math.max(p.x,q.x)-min)/step)+1);
    const hiY=Math.min(N-1,Math.floor((Math.max(p.y,q.y)-min)/step)+1);
    for(let j=Math.max(0,Math.floor((y-min)/step)-1);j<=hiY;j++)
    for(let i=Math.max(0,Math.floor((x-min)/step)-1);i<=hiX;i++){
      const ox=min+i*step-p.x,oy=min+j*step-p.y;
      for(let e=0;e<4;e++){
        const [ex,ey]=edges[e];
        if(i+ex<0||i+ex>=N||j+ey>=N)continue;
        const det=step*(dx*ey-dy*ex);
        if(!det)continue;
        const t=step*(ox*ey-oy*ex)/det,s=(ox*dy-oy*dx)/det;
        if(t<0||t>1||s<0||s>1)continue;
        const id=(j*N+i)*4+e,z=p.z+t*(q.z-p.z);
        if(z>heights[id]){
          heights[id]=z;
          cuts[id]=Math.min(.98,Math.max(.02,s));
        }
      }
    }
  }
  // Shared slope rings, flat shaded. Leave the underside inside the ground.
  const geometry=new THREE.BufferGeometry();
  const positions=new THREE.BufferAttribute(new Float32Array(limit*12*3),3);
  const colors=new THREE.BufferAttribute(new Float32Array(limit*12*3),3);
  const faces=new THREE.BufferAttribute(new Uint16Array(limit*48),1);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);geometry.setIndex(faces);
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,0,76),500);
  const material=new THREE.MeshStandardMaterial({flatShading:true,side:THREE.DoubleSide,roughness:.94,vertexColors:true});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Earthen levees';group.add(mesh);
  let saved=copy(paths),draft=saved,strokeState,vertex,tri;
  const pigment=new THREE.Color();
  function point(x,y,z,shade){
    pigment.setHex(shade);
    positions.setXYZ(vertex,x,-y,z);colors.setXYZ(vertex,pigment.r,pigment.g,pigment.b);
    return vertex++;
  }
  function quad(a,b,c,d){
    faces.array.set([a,b,c,a,c,d],tri);tri+=6;
  }
  function uploadPrefix(attribute,count){
    // refresh rebuilds every active element. A later edit before the next
    // draw supersedes the previous prefix, including after shrink or undo.
    attribute.clearUpdateRanges();
    if(!count)return;
    attribute.addUpdateRange(0,count*attribute.itemSize);
    attribute.needsUpdate=true;
  }
  function refresh(){
    heights.fill(0);
    vertex=tri=0;
    for(const line of draft){
      const nodes=[];
      for(let k=0;k<line.length;k+=2){
        const x=line[k],y=line[k+1];
        nodes.push({x,y,z:Math.max(seaLevel+12,ground(x,y)+9)});
      }
      let previous;
      for(let i=0;i<nodes.length;i++){
        const p=nodes[i],before=nodes[i-1]??p,after=nodes[i+1]??p;
        if(i)barriers(before,p);
        let dx=after.x-before.x,dy=after.y-before.y;
        if(!dx&&!dy){dx=p.x-before.x;dy=p.y-before.y;}
        const mag=Math.hypot(dx,dy)||1,ux=dx/mag,uy=dy/mag;
        const end=i===0?-2:i===nodes.length-1?2:0;
        const row=vertex;
        const knot=(w,z,tint)=>point(p.x-uy*w+ux*end,p.y+ux*w+uy*end,z,tint);
        knot(-7,3,0x733e29);
        knot(-6,p.z-8,0xae5e36);
        knot(-3,p.z-1.6,0xce7746);
        knot(-2,p.z,0xf2b875);
        knot(2,p.z,0xf2b875);
        knot(3,p.z-1.6,0xce7746);
        knot(6,p.z-8,0xa65731);
        knot(7,3,0x733e29);
        if(i)for(let k=0;k<7;k++)quad(previous+k,row+k,row+k+1,previous+k+1);
        if(i===0||i===nodes.length-1)for(let k=0;k<3;k++)quad(row+k,row+k+1,row+6-k,row+7-k);
        previous=row;
      }
    }
    mesh.visible=tri>0;geometry.setDrawRange(0,tri);
    uploadPrefix(positions,vertex);
    uploadPrefix(colors,vertex);
    uploadPrefix(faces,tri);
  }
  function stroke(x,y,erase=false){
    if(!Number.isFinite(x)||!Number.isFinite(y))return false;
    x=snap(x);y=snap(y);
    if(!strokeState){
      strokeState={x,y,erase};
      if(!erase){
        if(saved.length>=128)return false;
        // Join an existing crest rather than leaving a tiny gap.
        let nearest=9**2;
        for(const line of saved)for(let i=0;i<line.length;i+=2){
          const d=(line[i]-x)**2+(line[i+1]-y)**2;
          if(d<nearest){nearest=d;strokeState.x=line[i];strokeState.y=line[i+1];}
        }
        strokeState.line=[strokeState.x,strokeState.y];
        return false;
      }
    }
    const s=strokeState,dx=x-s.x,dy=y-s.y,length=Math.hypot(dx,dy);
    if(!s.erase&&(!s.line||length<4))return false;
    const steps=Math.max(1,Math.ceil(length/9));
    let next=draft;
    if(!s.erase){
      const line=s.line.slice();
      for(let k=1;k<=steps;k++)line.push(snap(s.x+dx*k/steps),snap(s.y+dy*k/steps));
      next=[...saved,line];
      if(!validDams(next))return false;
      s.line=line;
    }else{
      for(let k=1;k<=steps;k++)next=eraseAt(next,s.x+dx*k/steps,s.y+dy*k/steps);
      if(!validDams(next))return false;
    }
    s.x=x;s.y=y;
    if(s.erase&&JSON.stringify(next)===JSON.stringify(draft))return false;
    draft=next;refresh();return true;
  }
  function end(commit=true){
    const changed=draft!==saved;
    strokeState=undefined;
    if(commit)saved=draft;
    else if(changed){draft=saved;refresh();}
    return commit&&changed;
  }
  function restore(paths){
    if(!validDams(paths))return false;
    strokeState=undefined;saved=draft=copy(paths);refresh();return true;
  }
  function dispose(){group.remove(mesh);geometry.dispose();material.dispose();}
  refresh();
  return {stroke,end,refresh,restore,dispose,blocks,cut,get paths(){return copy(draft);}};
}
