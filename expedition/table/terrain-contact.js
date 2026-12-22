import {wallRuns} from './terrain-wall.js?v=116c';

// One translucent mesh, allocated only for buildings. Split each ground triangle
// into four coplanar triangles. The half-step nodes are exact edge midpoints.
export function createContacts(THREE,group,grid){
  const {size,step,min,heights}=grid,N=size*2-1,n=N*N,s=step/2;
  let mesh,position,color,index,mask,lastShape,previous;
  function allocate(){
    const geometry=new THREE.BufferGeometry();
    position=new THREE.BufferAttribute(new Float32Array(n*3),3);
    color=new THREE.BufferAttribute(new Uint8Array(n*4),4,true);
    index=new THREE.BufferAttribute(new Uint16Array((N-1)*(N-1)*6),1);
    mask=new Uint8Array(n);previous=new Uint8Array(heights.length);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      position.setXYZ(j*N+i,min+i*s,-min-j*s,0);
      color.setXYZW(j*N+i,1,1,1,0);
    }
    geometry.setAttribute('position',position);geometry.setAttribute('color',color);geometry.setIndex(index);
    const material=new THREE.MeshBasicMaterial({vertexColors:true,color:0x37251d,transparent:true,
      depthWrite:false,toneMapped:false});
    mesh=new THREE.Mesh(geometry,material);mesh.name='Contact shade';mesh.frustumCulled=false;
    group.add(mesh);
  }
  function update(attr,start,end){
    if(end<=start)return;
    // Include outstanding changes if two gestures land before the next draw.
    for(const range of attr.updateRanges){
      start=Math.min(start,range.start);end=Math.max(end,range.start+range.count);
    }
    attr.clearUpdateRanges();attr.addUpdateRange(start,end-start);attr.needsUpdate=true;
  }
  function drape(){
    let changed=false;
    for(let i=0;i<heights.length;i++)if(heights[i]!==previous[i]){changed=true;break;}
    if(!changed)return;
    previous.set(heights);
    let first=n,last=-1;
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const k=(j>>1)*size+(i>>1),p=j*N+i;
      const z=Math.fround((heights[k]+heights[k+(j&1)*size+(i&1)])*.5+.46);
      if(position.getZ(p)===z)continue;
      position.setZ(p,z);first=Math.min(first,p);last=p;
    }
    update(position,first*3,last*3+3);
  }
  // Union by maximum, avoiding dark seams where walls turn or meet.
  function shade(x0,y0,x1,y1,r,alpha,dist){
    const left=Math.max(0,Math.ceil((x0-r-min)/s)),right=Math.min(N-1,Math.floor((x1+r-min)/s));
    const top=Math.max(0,Math.ceil((y0-r-min)/s)),bottom=Math.min(N-1,Math.floor((y1+r-min)/s));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const t=Math.max(0,1-dist(min+i*s,min+j*s)/r),p=i+j*N;
      mask[p]=Math.max(mask[p],Math.round(alpha*t*t*(3-2*t)));
    }
  }
  function footprint(x,y,w,h,r,alpha){
    shade(x-w,y-h,x+w,y+h,r,alpha,(u,v)=>Math.hypot(Math.max(0,Math.abs(u-x)-w),Math.max(0,Math.abs(v-y)-h)));
  }
  function repaint(houses,walls,roads,plants){
    mask.fill(0);
    for(const [x,y,kind] of plants){
      if(kind===0){
        footprint(x+4,y+3,2,2,16,67);
        footprint(x,y,1,1,7,144);
      }else footprint(x+1,y+1,3,3,9,103);
    }
    for(const [x,y,turn,width=32] of houses){
      const w=turn%2?15:width/2+1,h=turn%2?width/2+1:15;
      footprint(x+4,y+3,w,h,18,85);
      footprint(x,y,w,h,10,153);
      footprint(x+[0,-19,0,19][turn],y+[19,0,-19,0][turn],turn%2?4:6,turn%2?6:4,7,103);
    }
    if(walls.length)for(const run of wallRuns(walls,roads))for(let k=1;k<run.length;k++){
      const [a,b]=run[k-1],[c,d]=run[k],u=c-a,v=d-b,len=u*u+v*v||1;
      shade(Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d),15,138,(x,y)=>{
        const t=Math.max(0,Math.min(1,((x-a-1)*u+(y-b-1)*v)/len));
        return Math.hypot(x-a-1-t*u,y-b-1-t*v);
      });
    }
    let first=n,last=-1,count=0;
    for(let p=0;p<n;p++){
      if(color.array[4*p+3]!==mask[p]){
        color.array[4*p+3]=mask[p];first=Math.min(first,p);last=p;
      }
      if(p%N===N-1||p>=n-N||!(mask[p]||mask[p+1]||mask[p+N]||mask[p+N+1]))continue;
      const a=index.array;
      a[count++]=p;a[count++]=p+N+1;a[count++]=p+1;
      a[count++]=p;a[count++]=p+N;a[count++]=p+N+1;
    }
    if(first<=last){
      update(color,first*4,last*4+4);
      update(index,0,count);
    }
    mesh.geometry.setDrawRange(0,count);mesh.visible=count>0;
  }
  function refresh(houses,walls,roads,plants=[]){
    if(!houses.length&&!walls.length&&!plants.length){
      if(mesh)mesh.visible=false;
      lastShape=undefined;return;
    }
    if(!mesh)allocate();
    drape();
    const shape=JSON.stringify([houses,walls,walls.length?roads:null,plants]);
    if(shape!==lastShape){repaint(houses,walls,roads,plants);lastShape=shape;}
  }
  function dispose(){
    if(mesh){group.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
  }
  return {refresh,dispose};
}
