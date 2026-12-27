import {makeBoard} from '../card-3d/card-geometry.js';
import {loadStudioStock} from '../card-3d/card-face.js?v=2037';
import {topicPickers,tabPoint,topicOwner} from './growth-split-topics.js?v=140b';

function printLabel(ctx,item,x,y,width,opened){
  ctx.font='400 14px Georgia,serif';
  let text=item.active?item.title:item.caption;
  if(!item.active && ctx.measureText(text).width>width)text=item.short;
  if(ctx.measureText(text).width>width)ctx.font='400 12px Georgia,serif';
  if(ctx.measureText(text).width>width){
    if(item.active){
      const words=text.split(/\s+/);
      let cut=1;
      for(let j=2;j<words.length;j++)if(Math.abs(words.slice(0,j).join(' ').length-text.length/2)<
        Math.abs(words.slice(0,cut).join(' ').length-text.length/2))cut=j;
      if(words.length>1){
        ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#322412';
        ctx.fillText(words.slice(0,cut).join(' '),x,y-6,width);
        ctx.fillText(words.slice(cut).join(' '),x,y+6,width);
        return;
      }
    }else text=item.number;
  }
  ctx.textBaseline='middle';ctx.textAlign='center';
  ctx.fillStyle='#ffeab6';ctx.fillText(text,x,y+.8,width);
  ctx.fillStyle=opened?'#674b2a':'#322412';ctx.fillText(text,x,y,width);
}

export function createTopics({THREE,group,invalidate,syncInk,viewport,camera,getSheet}){
  const edge=new THREE.MeshStandardMaterial({color:0xc18b49,roughness:.98});
  const bindings=new Map(),events=new WeakMap();
  let paper,stopped=false,projected=[],hovered;
  function hover(hit){
    const next=hit && events.get(hit.object);
    if(next===hovered)return;
    if(hovered?.picker && hovered.picker!==next?.picker)hovered.picker.hover(-1);
    hovered=next;
    next?.picker.hover(next.index);
  }
  function near(x,y){
    if(!bindings.size)return false;
    const v=viewport.getBoundingClientRect();
    for(const [picker,row] of bindings){
      const a=row.owner;
      if(!a)continue;
      const p=camera.toWorld({x:x-v.left,y:y-v.top},a.elevation);
      const c=Math.cos(a.rotation||0),s=Math.sin(a.rotation||0);
      const dx=p.x-a.x-a.width/2,dy=p.y-a.y-a.height/2;
      const down=c*dy-s*dx-a.height/2;
      if(Math.abs(c*dx+s*dy)<=a.width/2+5 && down>=-5 && down<=picker.depth+5)return true;
    }
    return false;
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
    const geo=makeBoard(THREE,{width:canvasWidth,height:h,radius:4,seed:'folder',irregularity:0});
    const canvas=document.createElement('canvas');
    // Allow for a long caption without stretching a low-resolution resting label.
    canvas.width=Math.ceil(Math.max(180,canvasWidth)*2);canvas.height=h*2;
    const ctx=canvas.getContext('2d'),map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    const face=new THREE.MeshStandardMaterial({map,roughness:.98});
    const mesh=new THREE.Mesh(geo,[face,edge]);
    // The overlap seals the wavy paper edge. It is never a handle, including
    // where the bevel leaves a thin sliver visible at grazing angles.
    const cast=mesh.raycast,local=new THREE.Vector3();
    mesh.raycast=function(raycaster,hits){
      const start=hits.length;
      cast.call(this,raycaster,hits);
      for(let j=hits.length-1;j>=start;j--){
        if(this.worldToLocal(local.copy(hits[j].point)).y>tip-h/2)hits.splice(j,1);
      }
    };
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.name='article-index/choice-'+i;
    mesh.userData.action='choice-'+i;
    mesh.userData.section=item.id;
    events.set(mesh,{picker,index:i});
    group.add(mesh);
    let key,paintWidth;
    function print(){
      const opened=item.open,focus=picker.focus===i;
      key=Number(opened)+2*Number(focus)+4*Number(!!item.active);
      const w=paintWidth=item.flight?.w??item.rect.w,shown=tip;
      ctx.save();ctx.scale(canvas.width/w,2);
      ctx.fillStyle=opened?'#ebc17b':'#f8ca78';ctx.fillRect(0,0,w,h);
      if(paper){
        ctx.globalAlpha=.25;ctx.globalCompositeOperation='multiply';
        ctx.drawImage(paper,i*53%180,i*41%150,310,158,0,0,w,h);
        ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      }
      const shade=ctx.createLinearGradient(0,h-shown,0,h);
      shade.addColorStop(0,'#7a3e0e68');shade.addColorStop(.23,'#bf772010');shade.addColorStop(.95,'#ffe3a339');shade.addColorStop(1,'#99520943');
      ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
      for(const [d,color] of [[2.5,'#8d572f57'],[1.5,'#ffefbcad']]){
        ctx.beginPath();ctx.moveTo(d,0);ctx.lineTo(d,h-d-3);
        ctx.quadraticCurveTo(d,h-d,d+3,h-d);
        ctx.lineTo(w-d-3,h-d);ctx.quadraticCurveTo(w-d,h-d,w-d,h-d-3);
        ctx.lineTo(w-d,0);
        ctx.lineWidth=focus?2.1:.8;ctx.strokeStyle=focus?'#325c49':color;ctx.stroke();
      }
      printLabel(ctx,item,w/2,h-shown*.49,Math.max(1,w-12),opened);
      ctx.restore();map.needsUpdate=true;
    }
    print();
    function update(moving,a){
      const r=item.rect;
      const flight=item.flight,width=flight?.w??r.w;
      mesh.visible=!!a&&!item.open;
      mesh.userData.action=flight||!mesh.visible?undefined:'choice-'+i;
      if(!mesh.visible)return;
      if(key!==Number(item.open)+2*Number(picker.focus===i)+4*Number(!!item.active) || Math.abs(width-paintWidth)>(moving?4:0))print();
      const {x,y}=flight??tabPoint(a,r.x,r.y);
      const z=flight?.z??a.elevation,angle=flight?.angle??a.rotation??0;
      mesh.position.set(x,-y,z-.62);mesh.scale.set(width/canvasWidth,1,1.24);mesh.rotation.z=-angle;
      const c=Math.cos(angle),s=Math.sin(angle);
      const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>({
        x:x+(u*c*width-v*s*h)/2,y:y+(u*s*width+v*c*h)/2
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
      row.owner=topicOwner(getSheet(picker.rootElement));
      const running=picker.advance();
      moving ||=running;
      if(row.owner){
        const {x,y,elevation,width,height,rotation}=row.owner;
        key+=x+'/'+y+'/'+elevation+'/'+width+'/'+height+'/'+rotation+';';
      }
      for(const tab of row)tab.update(running,row.owner);
      for(const item of picker.subjects)key+=item.open?'off;':item.rect.w+'/'+item.rect.y+'/'+(item.flight?.y??'')+';';
    }
    if(changed||key!==prior){prior=key;syncInk?.();}
    return moving;
  }
  return {update,near,hover,covers:()=>projected,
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
