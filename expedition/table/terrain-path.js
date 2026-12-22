const inside=n=>Number.isInteger(n)&&Math.abs(n)<=320;
export function validRoads(roads){
  let budget=1536;
  return Array.isArray(roads)&&roads.length<=96&&roads.every(road=>{
    if(!road||Object.keys(road).length!==2||!Number.isInteger(road.width)||road.width<12||road.width>56)return false;
    const p=road.points;
    if(!Array.isArray(p)||p.length<4||p.length%2||(budget-=p.length/2)<0||!p.every(inside))return false;
    for(let i=2;i<p.length;i+=2)if(p[i]===p[i-2]&&p[i+1]===p[i-1])return false;
    return true;
  });
}

function copy(roads){return roads.map(({points,width})=>({points:points.slice(),width}));}
export function roadGap(road,x,y){
  const p=road.points;
  let gap=Infinity;
  for(let i=2;i<p.length;i+=2){
    const a=p[i-2],b=p[i-1],u=p[i]-a,v=p[i+1]-b;
    const k=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v)));
    gap=Math.min(gap,Math.hypot(x-a-k*u,y-b-k*v));
  }
  return gap-road.width/2;
}

// Strokes are stored in desk coordinates, independent of zoom and terrain height.
export function roadModel(initial=[]){
  let roads=copy(initial),current=null;
  function stroke(x,y,width){
    x=Math.round(x);y=Math.round(y);
    if(!inside(x)||!inside(y))return false;
    const used=roads.reduce((sum,r)=>sum+r.points.length/2,0);
    if(!current){
      if(roads.length>=96||used>1534)return false;
      current={width,points:[x,y]};
      return false;
    }
    const p=current.points;
    if(used>=1536||Math.hypot(x-p.at(-2),y-p.at(-1))<3)return false;
    if(p.length===2)roads.push(current);
    p.push(x,y);
    return true;
  }
  function erase(x,y){
    let best=9,index=-1;
    for(let i=roads.length-1;i>=0;i--){
      const d=roadGap(roads[i],x,y);
      if(d<best){best=d;index=i;}
    }
    if(index<0)return false;
    roads.splice(index,1);
    return true;
  }
  return {stroke,erase,end(){current=null;},restore(a){current=null;roads=copy(a);},
    get roads(){return copy(roads);}};
}

// One atlas for every path. Paint all shoulders before the centre so junctions
// blend without seams. The height mesh follows the very same NW–SE triangles.
function pathLayer(THREE,group,grid){
  const {size,step,min,heights}=grid,n=size*size,span=step*(size-1);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=span;
  const ctx=canvas.getContext('2d');
  ctx.translate(-min,-min);
  ctx.lineCap=ctx.lineJoin='round';
  // Reuse the same grit for all previews. It stays still as new paths meet.
  const grain=document.createElement('canvas');
  grain.width=grain.height=160;
  const dust=grain.getContext('2d');
  let seed=45399;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(const tint of ['#82432841','#fff0bc70']){
    dust.fillStyle=tint;
    for(let i=0;i<210;i++)dust.fillRect(160*random(),160*random(),1+2*random(),1+random());
  }
  const pattern=ctx.createPattern(grain,'repeat');
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.minFilter=THREE.LinearFilter;map.generateMipmaps=false;
  const geometry=new THREE.BufferGeometry(),index=[];
  const position=new THREE.BufferAttribute(new Float32Array(n*3),3);
  const uv=new THREE.BufferAttribute(new Float32Array(n*2),2);
  for(let i=0;i<n;i++){
    const x=i%size,y=Math.floor(i/size);
    position.setXYZ(i,min+x*step,-min-y*step,0);
    uv.setXY(i,x/(size-1),1-y/(size-1));
    if(x<size-1&&y<size-1)index.push(i,i+size+1,i+1,i,i+size,i+size+1);
  }
  geometry.setAttribute('position',position);geometry.setAttribute('uv',uv);geometry.setIndex(index);
  const material=new THREE.MeshStandardMaterial({map,roughness:1,alphaTest:.1});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.frustumCulled=false;group.add(mesh);
  function refresh(){
    for(let i=0;i<n;i++)position.setZ(i,heights[i]+.32);
    position.needsUpdate=true;geometry.computeVertexNormals();
  }
  function paint(roads){
    mesh.visible=!!roads.length;
    if(!mesh.visible)return;
    ctx.clearRect(min,min,span,span);
    for(const [factor,color] of [[1,'#b37c44'],[.91,'#cd9557'],[.8,'#e2a864'],[.68,'#ecb874'],[.43,'#f1c17f']]){
      ctx.strokeStyle=color;
      for(const {width,points:p} of roads){
        ctx.beginPath();ctx.lineWidth=width*factor;ctx.moveTo(p[0],p[1]);
        for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation='source-atop';
    ctx.fillStyle=pattern;ctx.fillRect(min,min,span,span);
    ctx.globalCompositeOperation='source-over';
    map.needsUpdate=true;
  }
  refresh();
  return {paint,refresh,dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();map.dispose();}};
}

export function createRoads(THREE,group,grid,initial=[]){
  const model=roadModel(initial);
  let layer;
  function paint(){
    const roads=model.roads;
    if(!layer&&roads.length)layer=pathLayer(THREE,group,grid);
    layer?.paint(roads);
  }
  paint();
  return {get roads(){return model.roads;},
    stroke(x,y,width){if(!model.stroke(x,y,width))return false;paint();return true;},
    erase(x,y){if(!model.erase(x,y))return false;paint();return true;},
    end:model.end,refresh(){layer?.refresh();},
    restore(old){model.restore(old);layer?.refresh();paint();},
    dispose(){layer?.dispose();}};
}
