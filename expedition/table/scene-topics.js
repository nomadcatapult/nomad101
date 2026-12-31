import {makeBoard,updateBoardNormals} from '../card-3d/card-geometry.js';
import {loadStudioStock} from '../card-3d/card-face.js?v=2037';
import {topicPickers,tabPoint,topicOwner,topicFont,topicCut} from './growth-split-topics.js?v=175';

// Trim the physical right edge and keep the UVs in print coordinates.
// The two left corners remain square and the face is never rescaled.
export function tabBoard(THREE,width,height){
  const board=makeBoard(THREE,{width,height,radius:.65,seed:'folder',irregularity:0});
  const {position,uv}=board.attributes;
  for(let i=0;i<position.count;i++){
    const down=.5-position.getY(i)/height;
    const along=.5+position.getX(i)/width;
    const x=position.getX(i)-topicCut*down*along;
    position.setX(i,x);
    uv.setX(i,.5+x/width);
  }
  updateBoardNormals(board);
  board.computeBoundingBox();
  board.computeBoundingSphere();
  return board;
}

// Only the stock outside the slot is visible. Move the clipping edge in
// the original board coordinates, not the print. Re-use the bevel, UVs
// and buffers throughout the stroke. Also used by the depth ray.
export function slotBoard(geo,w,h){
  const {position:p,uv}=geo.attributes;
  const original=p.array.slice();
  let previous=h;
  return exposed=>{
    const length=Math.max(1.5,Math.min(h,exposed));
    if(previous===length)return;
    previous=length;
    const end=.65;
    for(let i=0;i<p.count;i++){
      const y=original[3*i+1],bottom=h/2+y;
      const out=bottom<=end?bottom:bottom>=h-end?length-(h-bottom):
        end+(bottom-end)*(length-2*end)/(h-2*end);
      const part=(original[3*i]+w/2)/(w-topicCut*(1-bottom/h));
      const x=part*(w-topicCut*(1-out/h))-w/2;
      p.setXY(i,x,out-h/2);
      uv.setXY(i,.5+x/w,out/h);
    }
    p.needsUpdate=uv.needsUpdate=true;
    updateBoardNormals(geo);
    geo.computeBoundingBox();geo.computeBoundingSphere();
  };
}

// A resting continuation below the seam supports the index. Never lift
// past a new object on top, a dragged sheet, or another article's stock.
export function indexSeat(sheet,row,others,end){
  let seat=sheet.elevation-.08;
  const c=Math.cos(row.rotation),s=Math.sin(row.rotation);
  const origin=tabPoint(row,0,0);
  for(const other of others){
    if(!other.id?.startsWith('growth/'+sheet.id+'/') || other.progress<.999 ||
      other.fileSlide || other.curl || other.rotating ||
      Math.abs(other.elevation-other.restElevation)>.02)continue;
    const {x,y,width:w,height:h}=other.sheetBounds;
    const t=(other.rotation||0)-row.rotation;
    const dx=x+w/2-origin.x,dy=y+h/2-origin.y;
    const u=c*dx+s*dy,v=c*dy-s*dx;
    const du=(w*Math.abs(Math.cos(t))+h*Math.abs(Math.sin(t)))/2;
    const dv=(h*Math.abs(Math.cos(t))+w*Math.abs(Math.sin(t)))/2;
    if(u+du<0 || u-du>end || v-dv< -1 || v-dv>32)continue;
    seat=Math.max(seat,other.elevation+.56);
  }
  return seat;
}

export function createTopics({THREE,group,invalidate,syncInk,viewport,camera,getSheet,getPapers,sheetMesh}){
  const edge=new THREE.MeshStandardMaterial({color:0xc18b49,roughness:.98});
  const bindings=new Map(),events=new WeakMap();
  let paper,stopped=false,projected=[],hovered,hoverEntry;
  function hover(hit,within,x,y){
    const next=hit && events.get(hit.object);
    // A sloping cut leaves a narrow physical gap. Crossing it must not
    // collapse the stack under a stationary pointer. Never invent a hit.
    if(next===hovered && (!next || next.picker.hovered)){
      if(next && Number.isFinite(x))hoverEntry={x,y};
      return;
    }
    // A moving label can expose another tab at the previous mouse point.
    // The actual ray still decides grabs and picks; only hover waits for motion.
    if(next && next.picker===hovered?.picker && hoverEntry &&
      Math.hypot(x-hoverEntry.x,y-hoverEntry.y)<2)return;
    if(!next && hovered && within===hovered.picker && !hit){
      const {picker,index}=hovered;
      const r=picker.subjects[index].rect;
      const {along,down}=localPoint(bindings.get(picker).owner,x,y);
      // Moving down faster than the emerging print is hover continuity,
      // not an actionable surface. Only a true mesh hit starts a pull.
      if(down>=0 && down<=r.tip+1 && along>=r.x-r.w/2-1 && along<=r.x+r.w/2+1 &&
        (picker.reveal(index)<1 || along>r.x+r.w/2-topicCut))return;
    }
    if(hovered?.picker && hovered.picker!==next?.picker)hovered.picker.hover(-1);
    hovered=next;
    hoverEntry=next && Number.isFinite(x)?{x,y}:undefined;
    if(next){
      const item=next.picker.subjects[next.index];
      const offset=hit.object.worldToLocal(hit.point.clone()).x;
      next.picker.hover(next.index,item.rect.x+offset);
    }
  }
  function localPoint(a,x,y){
    const v=viewport.getBoundingClientRect();
    const p=camera.toWorld({x:x-v.left,y:y-v.top},a.elevation);
    const c=Math.cos(a.rotation||0),s=Math.sin(a.rotation||0);
    const dx=p.x-a.x-a.width/2,dy=p.y-a.y-a.height/2;
    return {down:c*dy-s*dx-a.height/2,along:c*dx+s*dy+a.width/2};
  }
  function near(x,y){
    if(!bindings.size)return false;
    for(const [picker,row] of bindings){
      const a=row.owner;
      if(!a)continue;
      const {down,along}=localPoint(a,x,y);
      if(down>=-9 && down<=picker.depth+2 && along>=0 && along<=row.end+2)return picker;
    }
    return false;
  }
  function edgeAt(x,y,pick){
    const picker=near(x,y);
    if(!picker||picker.expanded)return;
    const row=bindings.get(picker),a=row.owner;
    const {down,along}=localPoint(a,x,y);
    if(down>0 || down< -8 || along<18 || along>a.width-18)return;
    const owner=sheetMesh(row.sheet);
    if(!owner || !pick(x,y,owner))return;
    const v=viewport.getBoundingClientRect();
    const pt=camera.toScreen(tabPoint(a,along,1.45),a.elevation);
    const at=pick(pt.x+v.left,pt.y+v.top);
    if(at && events.get(at.hit.object)?.picker===picker)return {...at,edge:true};
  }
  const request=()=>{if(!stopped)invalidate();};
  window.addEventListener('nomad:topics-change',request);
  document.documentElement.dataset.sceneTopics='';
  loadStudioStock().then(stock=>{
    if(stopped)return;
    paper=stock;
    for(const row of bindings.values())for(const tab of row)tab.print();
    request();
  }).catch(()=>{});

  function build(picker,item,i){
    const {w:canvasWidth,h,tip}=item.rect;
    const geo=tabBoard(THREE,canvasWidth,h),clip=slotBoard(geo,canvasWidth,h);
    const canvas=document.createElement('canvas');
    canvas.width=canvasWidth*3;canvas.height=h*3;
    const ctx=canvas.getContext('2d'),map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    const face=new THREE.MeshStandardMaterial({map,roughness:.98});
    const mesh=new THREE.Mesh(geo,[face,edge]);
    // The overlap seals the wavy paper edge. It is never a handle, including
    // where the bevel leaves a thin sliver visible at grazing angles.
    const cast=mesh.raycast,local=new THREE.Vector3();
    let seam=tip-h/2;
    mesh.raycast=function(raycaster,hits){
      const start=hits.length;
      cast.call(this,raycaster,hits);
      for(let j=hits.length-1;j>=start;j--){
        if(this.worldToLocal(local.copy(hits[j].point)).y>seam)hits.splice(j,1);
      }
    };
    // Closely stacked tabs share shadow texels. Sampling the atlas here
    // darkens the seam and leaves the previous tab silhouette on cached
    // WebGL frames. Keep the lit bevel and depth, let the sheet cast.
    mesh.castShadow=mesh.receiveShadow=false;
    mesh.name='article-index/choice-'+i;
    mesh.userData.action='choice-'+i;
    mesh.userData.section=item.id;
    events.set(mesh,{picker,index:i});
    group.add(mesh);
    const pitch=.43/picker.subjects.length;
    const layer=(picker.subjects.length-1-i)*pitch;
    const thickness=pitch*.90;
    mesh.scale.z=thickness;
    function print(){
      const w=canvasWidth,shown=tip;
      ctx.save();ctx.scale(3,3);
      ctx.fillStyle='#f8ca78';ctx.fillRect(0,0,w,h);
      if(paper){
        ctx.globalAlpha=.25;ctx.globalCompositeOperation='multiply';
        ctx.drawImage(paper,i*53%180,i*41%150,310,158,0,0,w,h);
        ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      }
      for(const [d,color] of [[2.5,'#8d572f57'],[1.5,'#ffefbcad']]){
        ctx.beginPath();ctx.moveTo(d,0);ctx.lineTo(d,h-d);
        ctx.lineTo(w-topicCut-d,h-d);ctx.lineTo(w-d,0);
        ctx.lineWidth=.8;ctx.strokeStyle=color;ctx.stroke();
      }
      ctx.font=topicFont;
      ctx.textBaseline='middle';ctx.textAlign='center';
      const x=(w-topicCut)/2,y=h-shown*.49;
      ctx.fillStyle='#ffeab6';ctx.fillText(item.title,x,y+.8);
      ctx.fillStyle='#322412';ctx.fillText(item.title,x,y);
      ctx.restore();map.needsUpdate=true;
    }
    print();
    function update(a){
      const r=item.rect;
      const flight=item.flight,width=canvasWidth;
      mesh.visible=!!a&&!item.open&&!!(flight||r.y+h/2>=1.1);
      mesh.userData.action=flight||!mesh.visible?undefined:'choice-'+i;
      if(!mesh.visible)return;
      const length=flight?h:Math.min(h,h/2+r.y+.48);
      seam=flight?tip-h/2:r.y;
      clip(length);
      face.color.setHex(picker.focus===i?0xffdc96:0xffffff);
      const {x,y}=flight??tabPoint(a,r.x,r.y);
      // The withdrawn label sits in front of the compressed prefix so its
      // ink stays visible even where a preceding piece still overlaps it.
      const hoverLayer=picker.raised===i?-.035:layer;
      const z=flight?.z??(a.elevation-hoverLayer),angle=flight?.angle??a.rotation??0;
      mesh.position.set(x,-y,z-thickness/2);mesh.rotation.z=-angle;
      const c=Math.cos(angle),s=Math.sin(angle);
      const points=[[-1,h/2-length],[1,h/2-length],[1,h/2],[-1,h/2]].map(([u,v])=>({
        x:x+u*c*width/2-v*s-(u>0?topicCut*c*(.5+v/h):0),y:y+u*s*width/2+v*c-(u>0?topicCut*s*(.5+v/h):0)
      }));
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      projected.push({bounds:{left:Math.min(...xs),top:Math.min(...ys),right:Math.max(...xs),bottom:Math.max(...ys)},
        top:z,heightAt:()=>z,points});
    }
    return {update,print,dispose(){
      mesh.removeFromParent();events.delete(mesh);geo.dispose();face.dispose();map.dispose();
    }};
  }
  let prior='';
  function update(){
    let changed=false,key='',moving=false;
    projected=[];
    for(const [picker,parts] of bindings)if(!topicPickers.has(picker)||!picker.visible){
      if(hovered?.picker===picker)hover();
      for(const part of parts)part.dispose();
      bindings.delete(picker);changed=true;
    }
    for(const picker of topicPickers){
      if(!picker.visible)continue;
      if(!bindings.has(picker)){
        bindings.set(picker,picker.subjects.map((item,i)=>build(picker,item,i)));
        changed=true;
      }
      const row=bindings.get(picker);
      row.sheet=getSheet(picker.rootElement) ?? picker.draftSheet?.();
      row.owner=topicOwner(row.sheet);
      const running=picker.advance();
      moving ||=running;
      row.end=0;
      for(const item of picker.subjects)if(!item.open)row.end=Math.max(row.end,item.rect.x+item.rect.w/2);
      if(row.owner){
        row.owner.elevation=indexSeat(row.sheet,row.owner,getPapers(),row.end);
        picker.seat=row.owner.elevation;
        const {x,y,elevation,width,height,rotation}=row.owner;
        key+=x+'/'+y+'/'+elevation+'/'+width+'/'+height+'/'+rotation+';';
      }
      for(const tab of row)tab.update(row.owner);
      for(const item of picker.subjects)key+=item.open?'off;':item.rect.x+'/'+item.rect.y+'/'+(item.flight?.x??'')+'/'+(item.flight?.y??'')+';';
    }
    if(changed||key!==prior){prior=key;syncInk?.();}
    return moving;
  }
  return {update,near,edgeAt,hover,covers:()=>projected,
    begin(hit,event){
      const at=events.get(hit.object);
      if(at?.picker.visible)return at.picker.grab(at.index,event);
    },
    activate(hit){
      const at=events.get(hit.object);
      if(at?.picker.visible)return at.picker.activate(at.index);
    },
    dispose(){
      stopped=true;window.removeEventListener('nomad:topics-change',request);
      for(const row of bindings.values())for(const tab of row)tab.dispose();
      bindings.clear();projected=[];edge.dispose();
      delete document.documentElement.dataset.sceneTopics;
    },
  };
}
