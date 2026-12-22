import {islandEdge,islandAlpha} from './terrain-surface-grid.js?v=116c';

// A source specifies a maintained free surface, not a finite volume. Water
// can cross exactly the six edges of the terrain triangulation at each node.
export function validFloodSources(list,count=4225){
  if(!Array.isArray(list)||list.length>32)return false;
  const ids=new Set();
  for(const pair of list){
    if(!Array.isArray(pair)||pair.length!==2)return false;
    const [i,z]=pair;
    if(!Number.isInteger(i)||i<0||i>=count||ids.has(i)||!Number.isInteger(z)||z<9||z>139)return false;
    ids.add(i);
  }
  return true;
}

export function createFloodModel({grid,blocked=()=>false,cut=()=>.5,initial=[[0,grid.seaLevel]]}){
  const {size:n,min,step}=grid, count=n*n;
  const levels=new Uint8Array(count), pool=new Uint16Array(count), queue=new Uint16Array(count);
  const edges=Array.from({length:count},(_,i)=>{
    const x=i%n,y=Math.floor(i/n),out=[];
    if(x)out.push(i-1);
    if(x<n-1)out.push(i+1);
    if(y)out.push(i-n);
    if(y<n-1)out.push(i+n);
    if(x&&y)out.push(i-n-1);
    if(x<n-1&&y<n-1)out.push(i+n+1);
    return out;
  });
  let sources=[];
  function update(){
    const {heights}=grid;
    levels.fill(0);pool.fill(0);
    // A higher source subsumes every lower source it can reach. Sort a copy
    // so terrain edits that split a lake can recover its original sources.
    for(const [origin,z] of [...sources].sort((a,b)=>b[1]-a[1]||a[0]-b[0])){
      if(heights[origin]>=z||levels[origin])continue;
      queue[0]=origin;levels[origin]=z;pool[origin]=origin+1;
      let tail=1;
      for(let head=0;head<tail;head++){
        const i=queue[head];
        for(const j of edges[i]){
          if(levels[j]||heights[j]>=z||blocked(i,j,z))continue;
          queue[tail++]=j;levels[j]=z;pool[j]=origin+1;
        }
      }
    }
  }
  function restore(list){
    if(!validFloodSources(list,count))return false;
    sources=list.map(pair=>pair.slice());
    update();
    return true;
  }
  if(!restore(initial))throw new RangeError('Invalid water sources');
  function crossing(i,j,z){
    const h=grid.heights;
    const shore=h[j]>=z?(z-h[i])/(h[j]-h[i]):1;
    return blocked(i,j,z)?Math.min(shore,cut(i,j)):shore;
  }
  function locate(x,y){
    const u=(x-min)/step,v=(y-min)/step;
    if(!(u>=0&&v>=0&&u<=n-1&&v<=n-1))return null;
    const i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v)),a=j*n+i;
    const dx=u-i,dy=v-j;
    const ids=dx>=dy?[a,a+1,a+n+1]:[a,a+n+1,a+n];
    const w=dx>=dy?[1-dx,dx-dy,dy]:[1-dy,dx,dy-dx];
    const nearest=ids[w.indexOf(Math.max(...w))];
    const ground=w[0]*grid.heights[ids[0]]+w[1]*grid.heights[ids[1]]+w[2]*grid.heights[ids[2]];
    for(let k=0;k<3;k++){
      const id=ids[k],z=levels[id];
      if(!z||z<=ground)continue;
      const b=(k+1)%3,c=(k+2)%3;
      if(levels[ids[b]]===z&&levels[ids[c]]===z)return {id:nearest,z};
      if(levels[ids[b]]===z)continue;
      const t=crossing(id,ids[b],z);
      if(levels[ids[c]]===z){
        const s=crossing(ids[c],ids[b],z);
        if(w[k]*(1-s)+w[c]*(1-t)>=(1-t)*(1-s))return {id:w[c]>w[k]?ids[c]:id,z};
      }else if(w[b]/t+w[c]/crossing(id,ids[c],z)<=1)return {id,z};
    }
    return {id:nearest,z:null};
  }
  // The last level that cannot spill into an existing pool or off the island.
  // As in update(), an equal-height saddle is dry, and a dam holds up to its crest.
  function basin(x,y){
    const hit=locate(x,y);
    if(!hit||hit.z||levels[hit.id])return null;
    const visited=new Uint8Array(count);
    let round=0;
    function escapes(z){
      let tail=1;
      queue[0]=hit.id;visited[hit.id]=++round;
      for(let head=0;head<tail;head++){
        const i=queue[head];
        if(levels[i]||i<n||i>=count-n||i%n===0||i%n===n-1)return true;
        for(const j of edges[i]){
          if(visited[j]===round||grid.heights[j]>=z||blocked(i,j,z))continue;
          visited[j]=round;queue[tail++]=j;
        }
      }
      return false;
    }
    const bed=grid.heights[hit.id];
    let low=bed,high=140;
    while(low+1<high){
      const mid=(high+low)>>1;
      if(escapes(mid))high=mid;
      else low=mid;
    }
    return low>bed?low:null;
  }
  function edit(x,y,z){
    const hit=locate(x,y);
    if(!hit)return false;
    const id=hit.id,component=pool[id];
    if(z===null&&!hit.z)return false;
    if(z!==null&&(!Number.isInteger(z)||z<9||z>139||grid.heights[id]>=z||z===hit.z))return false;
    const list=sources.filter(([i])=>i!==id&&(!component||pool[i]!==component));
    if(z!==null)list.push([id,z]);
    return restore(list);
  }
  return {levels,crossing,update,restore,basin,save:()=>sources.map(pair=>pair.slice()),
    fill:(x,y,z)=>edit(x,y,z),remove:(x,y)=>edit(x,y,null),at:(x,y)=>locate(x,y)?.z??null};
}

// Retain and merge pending subranges until the backend consumes them. This
// also covers multiple touch edits arriving before the next presented frame.
function upload(attr,ranges){
  const unit=attr.itemSize;
  const parts=attr.updateRanges.map(({start,count})=>[start,start+count]);
  for(const [a,b] of ranges)parts.push([a*unit,b*unit]);
  parts.sort((a,b)=>a[0]-b[0]);
  attr.clearUpdateRanges();
  const merged=[];
  for(const [a,b] of parts){
    const prev=merged.at(-1);
    if(prev&&a-prev[1]<unit*72)prev[1]=Math.max(prev[1],b);
    else merged.push([a,b]);
  }
  // At most sixteen writes per attribute, even after a full coastline edit.
  const stride=Math.ceil(merged.length/16);
  for(let i=0;i<merged.length;i+=stride){
    const start=merged[i][0];
    attr.addUpdateRange(start,merged[Math.min(i+stride,merged.length)-1][1]-start);
  }
  attr.needsUpdate=true;
}

// Fixed, world-space washes. Sample these once rather than advancing noise
// over time or recolouring a lake as the pointer moves.
function grain(x,y){
  let h=Math.imul(x,1597334677)^Math.imul(y,3812015801);
  h=Math.imul(h^(h>>>16),2246822507);
  return ((h^(h>>>13))>>>0)/4294967296;
}
const smooth=t=>t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;
function wash(x,y){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
  return mix(mix(grain(i,j),grain(i+1,j),u),mix(grain(i,j+1),grain(i+1,j+1),u),v);
}

export function createLandscapeWater(options){
  const {THREE,group,grid}=options;
  const {size:n,min,step}=grid,side=n-1;
  const model=createFloodModel(options),{levels,crossing}=model;
  // Nine slots per triangle cover two distinct lakes and a clipped quad.
  // Unused slots are degenerate. The topology never reallocates while editing.
  const stride=18, perimeter=side*side*stride, rimSlots=48, shimmer=perimeter+side*4*rimSlots;
  // Reserve space only for the scattered clusters of reflected light.
  const marks=new Map();
  let capacity=shimmer;
  for(let tile=0;tile<side*side;tile++){
    const cloud=wash(tile%side/6+.3,Math.floor(tile/side)/3);
    if(grain(tile,37)>.025+.38*cloud*cloud)continue;
    const count=1+Math.floor(2.5*grain(tile,47));
    marks.set(tile,{slot:capacity,count});
    capacity+=count*6;
  }
  const geo=new THREE.BufferGeometry();
  const pos=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
  const rgb=new THREE.BufferAttribute(new Uint8Array(capacity*4),4,true);
  geo.setAttribute('position',pos);
  geo.setAttribute('color',rgb);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,
    transparent:true,forceSinglePass:true});
  const mesh=new THREE.Mesh(geo,material);
  mesh.renderOrder=2;
  mesh.name='Landscape • connected water';
  group.add(mesh);
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(min+step*side/2,-min-step*side/2,70),
    Math.max(500,Math.hypot(step*side/Math.SQRT2,70)));
  const x=i=>min+(i%n)*step,y=i=>min+Math.floor(i/n)*step;
  const shade=hex=>new THREE.Color(hex);
  const foam=shade(0xe1f2d3),deep=shade(0x205882),lagoon=shade(0x178e99);
  const shallows=shade(0x56c5b0),sand=shade(0xb3dbaf),spark=shade(0xf7ffef);
  const tones=new Array(levels.length);
  const washes=Array.from(levels,(_,i)=>{
    const u=x(i),v=y(i),warp=wash(u/66,v/88)*28;
    const broad=wash((u+warp)/82,(v-warp)/76);
    const streak=wash((u-113)/40,(v+warp*.5)/15);
    return {broad,streak,depth:7*(broad-.5)+3*(streak-.5)};
  });
  const oldLevel=new Uint8Array(n*n),oldGround=new Uint8Array(n*n);
  let out,begin,changed,ranges;
  function vertex(a,b,z,c,alpha=1){
    const i=out++;
    if(a*a+b*b>258*258)alpha*=islandAlpha(a,b);
    if(pos.getX(i)!==Math.fround(a)||pos.getY(i)!==Math.fround(-b)||pos.getZ(i)!==Math.fround(z)){
      pos.setXYZ(i,a,-b,z);changed=true;
    }
    const p=i*4,arr=rgb.array;
    if(arr[p]!==Math.round(c.r*255)||arr[p+1]!==Math.round(c.g*255)||arr[p+2]!==Math.round(c.b*255)||arr[p+3]!==Math.round(alpha*255)){
      rgb.setXYZW(i,c.r,c.g,c.b,alpha);changed=true;
    }
  }
  function node(i){vertex(x(i),y(i),levels[i],tones[i]);}
  function edge(i,j){
    const z=levels[i],t=crossing(i,j,z);
    vertex(x(i)+(x(j)-x(i))*t,y(i)+(y(j)-y(i))*t,z,foam);
  }
  function start(slot){begin=out=slot;changed=false;}
  function finish(length){
    const end=begin+length;
    for(let k=out;k<end;k++){
      if(pos.getZ(k)!==0){pos.setXYZ(k,0,0,0);changed=true;}
    }
    if(changed)ranges.push([begin,end]);
  }
  function fan(i,j,k){
    const z=levels[i];
    if(!z||levels[j]===z)return;
    node(i);edge(i,j);
    if(levels[k]===z){
      edge(k,j);node(i);edge(k,j);node(k);
    }else edge(i,k);
  }
  function tri(slot,a,b,c){
    const z=levels[a];
    start(slot);
    if(z&&z===levels[b]&&z===levels[c]){
      node(a);node(b);node(c);
    }else{
      fan(a,b,c);fan(b,c,a);fan(c,a,b);
    }
    finish(9);
  }
  function rim(slot,a,b){
    if(levels[a]===levels[b]&&levels[a]===oldLevel[a]&&levels[b]===oldLevel[b]&&
        grid.heights[a]===oldGround[a]&&grid.heights[b]===oldGround[b])return;
    start(slot);
    function piece(i,j,t){
      const z=levels[i],u=x(i)+(x(j)-x(i))*t,v=y(i)+(y(j)-y(i))*t;
      function point(a,b,c,k){
        const progress=k/4;
        const p=min===-320&&step*side===640?islandEdge(a,b,progress):{x:a,y:b};
        const w=wash(p.x/32,p.y/24);
        const alpha=[1,.99,.90,.51,0][k];
        const tint=k?c.clone().lerp(shallows,progress*(.4+.4*w)):c;
        return [p.x,p.y,mix(z,1,smooth(progress)),tint,alpha+(w-.5)*alpha*(1-alpha)*.85];
      }
      let left=point(x(i),y(i),tones[i],0),right=point(u,v,t===1?tones[j]:foam,0);
      for(let k=1;k<=4;k++){
        const nextL=point(x(i),y(i),tones[i],k),nextR=point(u,v,t===1?tones[j]:foam,k);
        vertex(...left);vertex(...right);vertex(...nextR);
        vertex(...left);vertex(...nextR);vertex(...nextL);
        left=nextL;right=nextR;
      }
    }
    if(levels[a]===levels[b]){
      if(levels[a])piece(a,b,1);
    }else{
      if(levels[a])piece(a,b,crossing(a,b,levels[a]));
      if(levels[b])piece(b,a,crossing(b,a,levels[b]));
    }
    finish(rimSlots);
  }
  function paint(){
    ranges=[];
    const h=grid.heights;
    for(let i=0;i<levels.length;i++){
      if(!levels[i]||levels[i]===oldLevel[i]&&h[i]===oldGround[i])continue;
      const w=washes[i],depth=levels[i]-h[i],d=Math.max(0,depth+w.depth);
      const c=tones[i]=deep.clone().lerp(lagoon,Math.min(1,.14+.49*w.broad+.45*w.streak));
      c.lerp(shallows,smooth(Math.max(0,1-d/26)));
      if(depth<9)c.lerp(sand,smooth(1-depth/9)*.74);
      if(depth<3)c.lerp(foam,(3-depth)*.23);
    }
    const dirty=i=>levels[i]!==oldLevel[i]||levels[i]&&h[i]!==oldGround[i];
    for(let row=0;row<side;row++)for(let col=0;col<side;col++){
      const a=row*n+col,b=a+1,c=a+n+1,d=a+n;
      const tile=row*side+col,slot=tile*stride,z=levels[a];
      const uniform=z===levels[b]&&z===levels[c]&&z===levels[d];
      if(uniform&&!dirty(a)&&!dirty(b)&&!dirty(c)&&!dirty(d))continue;
      tri(slot,a,b,c);tri(slot+9,a,c,d);
      const mark=marks.get(tile);
      if(mark){
        start(mark.slot);
        if(z&&uniform){
          for(let i=0;i<mark.count;i++){
            const r=grain(tile,10+i);
            const len=step*(.08+.35*r*r),w=step*(.02+.043*r);
            const u=x(a)+len+(step-2*len)*grain(tile,i+57);
            const v=y(a)+step*(.14+.72*(i+grain(tile,70+i))/mark.count);
            const tilt=(grain(tile,2)-.5)*len*.45;
            const tint=tones[a].clone().lerp(spark,.1+.64*grain(tile,12+i)**2);
            const tip=(du,dv)=>vertex(u+du,v+dv,z+.13,tint);
            tip(-len,tilt);tip(-len*.23,-w);tip(len,-tilt);
            tip(-len,tilt);tip(len,-tilt);tip(len*.19,w);
          }
        }
        finish(mark.count*6);
      }
    }
    for(let i=0;i<side;i++){
      const k=perimeter+i*4*rimSlots;
      rim(k,i,i+1);rim(k+rimSlots,n*side+i,n*side+i+1);
      rim(k+2*rimSlots,n*i,n*i+n);rim(k+3*rimSlots,n*i+side,n*i+n+side);
    }
    options.rim?.(levels);
    oldLevel.set(levels);oldGround.set(h);
    mesh.visible=levels.some(Boolean);
    if(!ranges.length)return false;
    upload(pos,ranges);upload(rgb,ranges);
    return true;
  }
  function change(action,...args){
    if(!action(...args))return false;
    paint();
    return true;
  }
  paint();
  // The first GPU allocation copies the complete typed arrays.
  pos.clearUpdateRanges();rgb.clearUpdateRanges();
  return {basin:model.basin,fill:(x,y,z)=>change(model.fill,x,y,z),remove:(x,y)=>change(model.remove,x,y),
    save:model.save,restore:list=>change(model.restore,list),at:model.at,
    update(){model.update();return paint();},
    dispose(){group.remove(mesh);geo.dispose();material.dispose();}};
}



