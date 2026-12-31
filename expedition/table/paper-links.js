import {createToolPicker} from './scene-pick.js?v=161b';

// Table coordinates are in millimetre-like world units, y positive down.
const bendKey='nomad101.pencil-link-bends.v1';
const centre = ({sheetBounds:r,rotation=r.rotation||0})=>{
  const c=Math.abs(Math.cos(rotation)),s=Math.abs(Math.sin(rotation));
  return {x:r.x+r.width/2,y:r.y+r.height/2,rx:(c*r.width+s*r.height)/2,ry:(c*r.height+s*r.width)/2};
};

export function pencilPath(owner,leaf,bend) {
  const a=centre(owner),b=centre(leaf);
  const dx=b.x-a.x,dy=b.y-a.y;
  const gapX=Math.abs(dx)-a.rx-b.rx,gapY=Math.abs(dy)-a.ry-b.ry;
  const gap=Math.hypot(Math.max(0,gapX),Math.max(0,gapY));
  if(gap<=50)return;
  const fade=Math.min(1,(gap-50)/128);
  const fill=Math.min(1,(gap-50)/204);
  const style={opacity:fade*fade*(3-2*fade),width:1.35+.25*fill,dash:5+8*fill};
  const aligned=Math.abs(dx)<22?'x':Math.abs(dy)<22?'y':undefined;
  const axis=bend?.axis??aligned??(gapX>gapY?'x':'y');
  if(bend?.start||bend?.end){
    const cross=axis==='x'?'y':'x';
    a[cross]+=(bend.start||0)*a['r'+cross];
    b[cross]+=(bend.end||0)*b['r'+cross];
  }
  if(aligned && !bend?.offset&&!bend?.start&&!bend?.end){
    const end=aligned==='x'?[a.x,b.y]:[b.x,a.y];
    return {points:[[a.x,a.y],end],middle:1,axis,...style};
  }
  const points=[[a.x,a.y]];
  const offset=bend?.offset??0;
  if(axis==='x'){
    const mid=(aligned==='x'?a.x:(a.x+b.x+Math.sign(dx)*(a.rx-b.rx))/2)+offset;
    points.push([mid,a.y],[mid,b.y]);
  }else{
    const mid=(aligned==='y'?a.y:(a.y+b.y+Math.sign(dy)*(a.ry-b.ry))/2)+offset;
    points.push([a.x,mid],[b.x,mid]);
  }
  points.push([b.x,b.y]);
  return {points,middle:2,axis,...style};
}

// Clip in board-local space so the raised stroke stops at the rotated edge.
export function woodInterval([x,y],[u,v],wood) {
  if(!wood)return;
  const t=(wood.angle||0)*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  const px=x-wood.x-wood.width/2,py=y-wood.y-wood.height/2;
  const dx=u-x,dy=v-y;
  let from=0,to=1;
  for(const [p,d,r] of [[px*c+py*s,dx*c+dy*s,wood.width/2],[py*c-px*s,dy*c-dx*s,wood.height/2]]){
    if(Math.abs(d)<1e-9){if(Math.abs(p)>r)return;continue;}
    const a=(-r-p)/d,b=(r-p)/d;
    from=Math.max(from,Math.min(a,b));
    to=Math.min(to,Math.max(a,b));
    if(to<=from)return;
  }
  return [from,to];
}

function pencilGrain(T){
  const data=new Uint8Array(128*8*4);
  let seed=166;
  for(let j=0;j<8;j++)for(let i=0;i<128;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const opacity=(.38+.62*seed/4294967296)*(1-((j-3.5)/3.8)**2);
    data.set([255,255,255,Math.round(opacity*255)],(j*128+i)*4);
  }
  const texture=new T.DataTexture(data,128,8);
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.wrapS=T.RepeatWrapping;
  texture.needsUpdate=true;
  return texture;
}

export function createPaperLinks(T,scene,{storage,view,viewport}={}) {
  let mesh,capacity=0,previous='';
  let sheets=[],wood;
  const bends=new Map();
  try {
    for(const [id,bend] of Object.entries(JSON.parse(storage?.getItem(bendKey)??'{}'))){
      if(!['x','y'].includes(bend?.axis)||!Number.isFinite(bend.offset))continue;
      if(![bend.start??0,bend.end??0].every(v=>Number.isFinite(v)&&Math.abs(v)<=.82))continue;
      if(bend.offset||bend.start||bend.end)bends.set(id,bend);
    }
  } catch {}
  const targets=new T.Group();
  const material=view && new T.MeshBasicMaterial({side:T.DoubleSide});
  const pick=view && createToolPicker({THREE:T,root:targets,scene,view,viewport});
  function clearTargets(){
    for(const target of targets.children)target.geometry.dispose();
    targets.clear();
  }
  function update(active,boardRect){
    sheets=active;
    wood=boardRect;
    // setPapers can include ink-only snapshots. Cache only physical endpoints.
    const roots=new Map(),links=[];
    for(const item of sheets)if(item.progress>=.999&&item.sheetBounds&&item.mode==='article') roots.set(item.id,item);
    for(const item of sheets){
      if(item.progress<.999||!item.sheetBounds)continue;
      if(item.mode==='article-growth'){
        const owner=roots.get(item.id.split('/')[1]);
        if(owner)links.push([owner,item]);
      }
    }
    const key=links.length?JSON.stringify([wood&&[wood.x,wood.y,wood.width,wood.height,wood.angle,wood.elevation],
      ...links.map(([owner,leaf])=>[leaf.id,owner.tone,owner.sheetBounds,owner.rotation,leaf.sheetBounds,leaf.rotation,bends.get(leaf.id)])]):'';
    if(key===previous)return;
    previous=key;
    clearTargets();
    const segments=[];
    for(const [owner,leaf] of links){
      const path=pencilPath(owner,leaf,bends.get(leaf.id));
      if(!path)continue;
      const color=new T.Color(owner.tone||'#70553d');
      const grips={start:[],offset:[],end:[]};
      const straight=path.points.length===2;
      const cross=path.axis==='x'?'y':'x';
      const startRadius=centre(owner)['r'+cross],endRadius=centre(leaf)['r'+cross];
      let travelled=0;
      for(let i=1;i<path.points.length;i++){
        const a=path.points[i-1],b=path.points[i];
        const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
        if(length<.01)continue;
        const board=woodInterval(a,b,wood);
        const part=(start,end,raised)=>{
          if(end<=start)return;
          const z=(raised?wood.elevation:0)+.1;
          const nx=-dy/length,ny=dx/length;
          if(pick){
            const grip=(key,start,end)=>{
              if(end<=start)return;
              const gripPositions=grips[key];
            for(const [at,side] of [[start,-1],[end,-1],[end,1],[start,-1],[end,1],[start,1]])
              gripPositions.push(a[0]+dx*at+nx*side*6,-a[1]-dy*at-ny*side*6,z);
            };
            if(straight){
              const gap=Math.max(0,length-centre(owner)['r'+cross]-centre(leaf)['r'+cross]);
              const lo=(centre(owner)['r'+cross]+gap*.28)/length;
              const hi=lo+gap*.44/length;
              grip('start',start,Math.min(end,lo));
              grip('offset',Math.max(start,lo),Math.min(end,hi));
              grip('end',Math.max(start,hi),end);
            }else grip(i===1?'start':i===2?'offset':'end',start,end);
          }
          const emit=(from,to)=>segments.push({x:a[0]+dx*from,y:a[1]+dy*from,dx:dx*(to-from),dy:dy*(to-from),
            nx,ny,z,color,width:path.width,distance:travelled+length*from,
            opacity:path.opacity*(raised?.97:.88)});
          if(path.dash===13){emit(start,end);return;}
          // Keep the pitch and phase fixed across material changes and bends.
          for(let d=Math.floor((travelled+length*start)/13)*13-travelled;d<length*end;d+=13){
            const from=Math.max(start,d/length),to=Math.min(end,(d+path.dash)/length);
            if(to>from)emit(from,to);
          }
        };
        if(board){part(0,board[0]);part(board[0],board[1],true);part(board[1],1);}
        else part(0,1);
        travelled+=length;
      }
      for(const [field,gripPositions] of Object.entries(grips))if(gripPositions.length){
        const geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.Float32BufferAttribute(gripPositions,3));
        const target=new T.Mesh(geometry,material);
        target.name=leaf.id;
        const axis=straight&&field!=='offset'?cross:path.axis;
        target.userData.action={axis:field==='offset'?axis:(axis==='x'?'y':'x'),route:axis,field,
          radius:straight?centre(field==='start'?owner:leaf)['r'+path.axis]:field==='start'?startRadius:endRadius};
        targets.add(target);
      }
    }
    if(!segments.length){if(mesh)mesh.visible=false;return;}
    if(!mesh){
      mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
        map:pencilGrain(T),transparent:true,vertexColors:true,depthWrite:false,side:T.DoubleSide}));
      mesh.name='article-pencil-links';
      mesh.raycast=()=>{};
      mesh.frustumCulled=false;
      scene.add(mesh);
    }
    if(capacity<segments.length){
      capacity=Math.max(16,segments.length*2);
      mesh.geometry.dispose();
      mesh.geometry=new T.BufferGeometry();
      for(const [name,n] of [['position',3],['color',4],['uv',2]])
        mesh.geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(6*n*capacity),n));
    }
    mesh.visible=true;
    const {position,color,uv}=mesh.geometry.attributes;
    let n=0;
    for(const s of segments){
      const {x,y,dx,dy,nx,ny,z,color:c,opacity}=s;
      for(const [end,side] of [[0,-1],[1,-1],[1,1],[0,-1],[1,1],[0,1]]){
        position.setXYZ(n,x+dx*end+nx*side*s.width,-y-dy*end-ny*side*s.width,z);
        color.setXYZW(n,c.r,c.g,c.b,opacity);
        uv.setXY(n,(s.distance+end*Math.hypot(dx,dy))/50,(side+1)/2);
        n++;
      }
    }
    mesh.geometry.setDrawRange(0,n);
    position.needsUpdate=color.needsUpdate=uv.needsUpdate=true;
  }
  function setBend(id,bend,save=false){
    if(bend?.offset||bend?.start||bend?.end)bends.set(id,bend);
    else bends.delete(id);
    update(sheets,wood);
    if(save)try { storage?.setItem(bendKey, JSON.stringify(Object.fromEntries(bends))); } catch {}
  }
  return {update,setBend,pick(point){
    const hit=pick?.(point.x,point.y);
    if(hit)return {id:hit.key,...hit.action,elevation:hit.hit.point.z,bend:bends.get(hit.key)};
  },dispose(){
    clearTargets();
    material?.dispose();
    if(!mesh)return;
    mesh.removeFromParent();mesh.geometry.dispose();mesh.material.map.dispose();mesh.material.dispose();
  }};
}
