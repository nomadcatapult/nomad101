import {tetherPath,titleExit} from './tether-path.js';
import {createTetherMesh} from './tether-mesh.js';
import {drape,boardDistance} from './tether-height.js';

export function articleTethers(THREE,scene) {
  const live=new Map();
  const headings=new WeakMap();
  const measure=document.createElement('canvas').getContext('2d');
  function titleKnot(ink,r) {
    const heading=ink?.querySelector('[data-paper-heading],h2');
    if (!heading) return;
    const text=heading.textContent;
    const cached=headings.get(heading);
    if (cached?.text===text && cached.w===r.width && cached.h===r.height) return cached.knot;
    const style=getComputedStyle(heading);
    measure.font=style.fontStyle+' '+style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    measure.letterSpacing=style.letterSpacing==='normal'?'0px':style.letterSpacing;
    let x=parseFloat(style.paddingLeft)||0,y=0;
    for(let node=heading;node && ink.contains(node) && node!==ink;node=node.offsetParent){
      x+=node.offsetLeft;y+=node.offsetTop;
    }
    let line='',longest=0;
    for(const word of text.trim().split(/\s+/)){
      const next=line?line+' '+word:word;
      line=measure.measureText(next).width>heading.clientWidth ? word : next;
      longest=Math.max(longest,measure.measureText(line).width);
    }
    if(!heading.offsetHeight || !longest)return;
    const knot={x:Math.min(r.width-2,x+Math.min(longest,heading.clientWidth)/2)-r.width/2,
      y:Math.min(r.height-2,y+heading.offsetHeight/2)-r.height/2};
    headings.set(heading,{text,w:r.width,h:r.height,knot});
    return knot;
  }
  function anchor(entry,item) {
    const local=item?.mesh ?? entry?.surface;
    if (!local || item && !item.strap || entry?.pivot?.visible===false) return;
    const point=(x,y,z)=>local.localToWorld(new THREE.Vector3(x,y,z));
    const x=item ? item.w/2 : 95;
    const y=item ? item.strap.position.y : 94;
    const p=point(x,y,item?0:-1.3), q=point(x+1,y,item?0:-1.3);
    const center=point(0,0,0);
    const a=Math.atan2(p.y-q.y,q.x-p.x);
    const scale=local.parent?.scale.x ?? 1;
    return {start:{x:p.x,y:-p.y,z:p.z},direction:{x:Math.cos(a),y:Math.sin(a)},
      card:{x:center.x,y:-center.y,width:2*((p.x-center.x)*Math.cos(a)+(center.y-p.y)*Math.sin(a)),height:(item?.h??304)*scale,angle:a*180/Math.PI}};
  }
  // Bend only the free leather lip. Shared stock must stay flat on other cards.
  const raised=new Map(),point=new THREE.Vector3(),inverse=new THREE.Matrix4();
  function bend(tab,amount){
    let state=raised.get(tab);
    if(!state&&!amount)return;
    if(!state){
      const flat=tab.geometry;
      flat.computeBoundingBox();
      const bent=flat.clone();
      state={flat,bent};
      raised.set(tab,state);
      tab.geometry=bent;
      tab.userData.releaseBend=()=>bend(tab,0);
    }
    if(!amount){
      tab.geometry=state.flat;
      state.bent.dispose();
      delete tab.userData.releaseBend;
      raised.delete(tab);
      return;
    }
    if(state.amount===amount)return;
    state.amount=amount;
    const {flat,bent}=state,base=flat.attributes.position,pos=bent.attributes.position;
    const top=tab.userData.tabAxis==='top';
    const side=top?1:Math.sign(tab.position.x),w=top?flat.boundingBox.max.y:flat.boundingBox.max.x;
    for(let i=0;i<pos.count;i++){
      // The pencil slides beneath the sheet. Only its exposed lip can ride
      // over a cord, even if the cord crosses the hidden part during travel.
      const inset=tab.userData.readingOwner ? Math.max(0,tab.position.x-tab.userData.extendedX) : 0;
      const d=side*(top?base.getY(i):base.getX(i))+w-7-inset;
      pos.setZ(i,base.getZ(i)+amount*Math.min(1,Math.max(0,d/8)));
    }
    pos.needsUpdate=true;
    bent.computeVertexNormals();bent.computeBoundingSphere();bent.computeBoundingBox();
  }
  function clearCord(tabs,personal,pencils){
    const next=new Map();
    function check(tab){
      if(!tab.visible||tab.userData.role!=='tab'||tab.name.endsWith('/pattern-knob'))return;
      tab.updateWorldMatrix(true,false);
      inverse.copy(tab.matrixWorld).invert();
      if(!tab.geometry.boundingBox)tab.geometry.computeBoundingBox();
      const {max}=tab.geometry.boundingBox;
      let lift=0;
      for(const {cord} of live.values())for(const p of cord){
        point.set(p.x,-p.y,p.z+p.radius+.2).applyMatrix4(inverse);
        if(Math.abs(point.x)>max.x+2||Math.abs(point.y)>max.y+2||point.z>4)continue;
        const d=tab.userData.tabAxis==='top'?point.y+max.y:Math.sign(tab.position.x)*point.x+max.x;
        if(d<=7)continue;
        lift=Math.max(lift,Math.min(3,point.z+.5));
      }
      if(lift)next.set(tab,lift);
    }
    if(tabs?.visible)tabs.children.forEach(check);
    personal?.forEachTab?.(check);
    for(const anchor of pencils?.children??[])anchor.children.forEach(check);
    for(const tab of raised.keys())if(!next.has(tab))bend(tab,0);
    for(const [tab,lift] of next)bend(tab,lift);
  }
  function update(papers,cards,personal,wood,tabs,pencils) {
    if (!papers.length && !live.size) return;
    const seen=new Set();
    let moving=false;
    for (const paper of papers) {
      if (paper.mode!=='article' || paper.progress<.999 || !paper.sheetBounds) continue;
      const id=paper.id;
      const item=id.startsWith('personal-') ? personal?.info(id.slice(9)) : null;
      const pin=anchor(cards.get(id),item);
      if (!pin) continue;
      const r=paper.sheetBounds;
      const sheet={x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height,
        knot:titleKnot(paper.ink,r),angle:(paper.rotation??r.rotation??0)*180/Math.PI};
      const key=[pin.start.x,pin.start.y,pin.start.z,pin.card.angle,pin.card.width,
        sheet.knot?.x,sheet.knot?.y,sheet.x,sheet.y,r.width,r.height,sheet.angle,paper.elevation,r.slopeX,r.slopeY,
        wood?.x,wood?.y,wood?.width,wood?.height,wood?.angle,wood?.elevation].join('/');
      let row=live.get(id);
      if (row?.key===key) {seen.add(id);continue;}
      const covered=wood && wood.elevation>(paper.elevation??2.4)
        ? point=>boardDistance(point,wood)<4 : undefined;
      const target=titleExit(pin.start,sheet,row?.side);
      let exit=target;
      const now=performance.now();
      // Limit travel along the perimeter at a bottom-side reversal, where
      // there is no direct path across the row of tabs.
      if(row && row.width===r.width && row.height===r.height){
        const travel=Math.max(32,Math.min(45,now-row.time)*(r.width+2*r.height)/190);
        if(Math.abs(target-row.exit)>travel){
          exit=row.exit+Math.sign(target-row.exit)*travel;
          moving=true;
        }
      }
      const {points,side}=tetherPath({...pin,sheet,seed:id,exit,covered});
      if (points.length<2) continue;
      if (!row) {
        row=createTetherMesh(THREE,scene);
        row.group.name='article-tether/'+id;
        live.set(id,row);
      }
      const end=points.at(-1);
      const height=(paper.elevation??2.4)+(r.slopeX||0)*(end.x-r.x)+(r.slopeY||0)*(end.y-r.y);
      const cord=drape(points,pin.start.z,height-1.35,wood);
      // Bury the very end in the card edge so the braid meets its irregular cut.
      const {direction}=pin;
      cord.unshift({...cord[0],x:pin.start.x-direction.x*2,y:pin.start.y-direction.y*2,
        z:pin.start.z,radius:.38});
      row.update(cord);
      row.key=exit===target?key:null;
      Object.assign(row,{cord,exit,time:now,width:r.width,height:r.height});
      row.side=side;
      seen.add(id);
    }
    for(const [id,row] of live)if(!seen.has(id)){row.dispose();live.delete(id);}
    clearCord(tabs,personal,pencils);
    return moving;
  }
  return {update,dispose(){for(const tab of raised.keys())bend(tab,0);for(const row of live.values())row.dispose();live.clear();}};
}
