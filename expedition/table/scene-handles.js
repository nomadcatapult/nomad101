import { createToolPicker } from './scene-pick.js?v=130d';
import { loadTabLeather } from '../card-3d/tab-leather.js';

// One model-space unit corresponds to one unit of the paper. Only the
// tolerance for pointer input is specified in pixels.
const arm=17, gap=7.5, plane=.08, gripRadius=1.56, turnDistance=21, scaleDistance=16;
const colors = {
  selected:[0x948573,0xd6c6a7,0xeadbbc,0x6d6256,0xc4ad88],
  scale:[0x14534c,0x257864,0x1e6c5b,0x382c1b,0xd09951],
  rotate:[0x14534c,0x257864,0x1e6c5b,0x382c1b,0xd09951],
  minimum:[0x802c1e,0xa4351c,0xb94420,0x522318,0xe4b165],
};
const names=['nw','ne','se','sw'];

function paperCorners(width,height,point){
  const w=width/2+gap,h=height/2+gap;
  const angle=Math.atan2(h,w);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dy])=>{
    const lx=dx*w,ly=dy*h;
    const turn=point(lx+dx*turnDistance*Math.cos(angle),ly+dy*turnDistance*Math.sin(angle));
    return {...point(lx,ly),lx,ly,dx,dy,turn};
  });
}
function guidePaths(commands,center) {
  const paths=[];
  let points;
  for(const [key,x,y,u,v] of commands) {
    if(key==='M')paths.push(points=[]);
    if(key==='Q') {
      const [a,b]=points.at(-1);
      for(let i=1;i<=12;i++){
        const t=i/12,r=1-t;
        points.push([r*r*a+2*r*t*x+t*t*u,r*r*b+2*r*t*y+t*t*v]);
      }
    } else points.push([x,key==='H'?points.at(-1)[1]:y]);
  }
  return paths.map(path=>path.map(([x,y])=>[x-center,y]));
}

// Sweep a three-lobed cross section along a flat curve. Its grooves wind
// through the actual normals, so the twist catches the same light as paper.
// A whipping at each cut end is part of the same indexed, capped mesh.
function cord(THREE,paths,radius,bound){
  const positions=[],indices=[],labels=[],rings=[];
  const sides=12;
  for(const path of paths){
    const curve=[];
    let length=0;
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i-1],[u,v]=path[i];
      const size=Math.hypot(u-x,v-y);
      if(!size)continue;
      const steps=Math.ceil(size/.6);
      for(let j=0;j<steps;j++){
        const f=j/steps;
        curve.push([x+f*(u-x),y+f*(v-y),length+size*f]);
      }
      length+=size;
    }
    curve.push([...path.at(-1),length]);
    for(let i=0;i<curve.length;i++){
      const [x,y,s]=curve[i],a=curve[Math.max(0,i-1)],b=curve[Math.min(curve.length-1,i+1)];
      const t=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const d=Math.min(s,length-s),wrap=bound&&d<3.15;
      const start=positions.length/3;
      rings.push({x,y,sin:Math.sin(t),cos:Math.cos(t)});
      for(let j=0;j<sides;j++){
        const angle=Math.PI*2*(j/sides+s/10.8);
        const r=radius*(wrap?1.02+.055*Math.cos(d*5.2):j%4===0?.76:1)
          *(d<.45?.75:1);
        const n=r*Math.cos(angle);
        positions.push(x-n*Math.sin(t),y+n*Math.cos(t),r*Math.sin(angle));
        labels.push(wrap?(d>.95&&d<2.15?4:3):j%4===0?3:Math.floor(j/4));
        if(i){
          const p=start+j,q=start+(j+1)%sides;
          indices.push(p-sides,q-sides,q,p-sides,q,p);
        }
      }
      if(!i||i===curve.length-1)for(let j=1;j<sides-1;j++){
        if(i)indices.push(start,start+j,start+j+1);
        else indices.push(start,start+j+1,start+j);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const tint=new THREE.Float32BufferAttribute(new Float32Array(labels.length*3),3);
  geometry.setAttribute('color',tint);
  let last,spin=0;
  return {geometry,reveal(f){
    // Single continuous cord. Skip the two end caps until the full reveal.
    if(f>=1){geometry.setDrawRange(0,indices.length);return;}
    const skip=Math.floor((rings.length-1)*(1-f)/2);
    geometry.setDrawRange((sides-2)*3+skip*sides*6,(rings.length-1-2*skip)*sides*6);
  },twist(angle){
    if(angle===spin)return;
    spin=angle;
    const c=Math.cos(angle),s=Math.sin(angle),p=geometry.attributes.position;
    // Rotate the fluted section around its own tangent. Every sample starts
    // from the original strand to avoid accumulating drift on repeated hover.
    for(let i=0;i<rings.length;i++){
      const {x,y,sin,cos}=rings[i];
      for(let j=i*sides;j<(i+1)*sides;j++){
        const z=positions[j*3+2],n=(positions[j*3+1]-y)*cos-(positions[j*3]-x)*sin;
        const u=n*c-z*s;
        p.setXYZ(j,x-sin*u,y+cos*u,z*c+n*s);
      }
    }
    p.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.boundingSphere=geometry.boundingBox=null;
  },paint(palette){
    if(last===palette)return;
    last=palette;
    const tones=palette.map(value=>new THREE.Color(value));
    labels.forEach((index,i)=>{
      const c=tones[index];
      tint.setXYZ(i,c.r,c.g,c.b);
    });
    tint.needsUpdate=true;
  }};
}
export function createLeafHandles(THREE,context,papers) {
  const {camera,scene,view,viewport,invalidate}=context;
  const {paths,touchGuide}=window.NomadWorldObjectTools.handles;
  const root=new THREE.Group();
  root.name='habitat-manipulators';
  const pick=createToolPicker({THREE,root,scene,view,viewport});
  const body=new THREE.MeshStandardMaterial({roughness:.96,vertexColors:true});
  const lines={
    // The centre of the rounded bend coincides with the mesh origin.
    resize:guidePaths([['M',-arm,1],['L',-3,1],['Q',1,1,1,-3],['L',1,-arm]],0),
    rotate:guidePaths(paths.rotate,25),
    scale:guidePaths(paths.scale,18.5),
  };
  const forms={
    resize:cord(THREE,lines.resize,gripRadius,true),
    rotate:cord(THREE,lines.rotate,1.38,false),
    scale:cord(THREE,lines.scale,1.2,false)
  };
  function make(key){
    const mesh=new THREE.Mesh(forms[key].geometry,body);
    mesh.receiveShadow=true;
    root.add(mesh);
    return mesh;
  }
  const brackets=names.map(corner=>{
    const mesh=make('resize');
    mesh.name='habitat-resize-'+corner;
    mesh.userData={corner,action:'resize',habitatAction:'resize'};
    return mesh;
  });
  // Two short pencil strokes in the grip plane. Shared geometry stays out
  // of the picker, and the depth buffer still hides it behind taller objects.
  const vertices=[],rgba=[];
  for(let axis=0;axis<2;axis++)for(let i=0;i<10;i++){
    const a=arm+3+i*8,b=a+4.6;
    const r=.82-i*.038;
    for(const [x,y] of [[a,-r],[b,-r],[a,r],[a,r],[b,-r],[b,r]]){
      vertices.push(...(axis?[y,-x,0]:[-x,y,0]));
      rgba.push(.078,.048,.021,.9*(1-i/10));
    }
  }
  const dashGeometry=new THREE.BufferGeometry();
  dashGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  dashGeometry.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  const dash=new THREE.Mesh(dashGeometry,new THREE.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide
  }));
  dash.name='reading-margin';
  dash.raycast=()=>{};
  dash.visible=false;

  const guide=make('rotate');
  let owner,ink,lastPose,corners=[],hover=-1,active=-1,phase='selected',touch=false;
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const clock=context.now??(()=>performance.now());
  let outward=false,running=false,pointer;
  function slide(mesh,enabled,now){
    const target=Number(enabled);
    if(!mesh.travel || mesh.travel.to!==target)mesh.travel={
      from:mesh.travel?.at||0,to:target,start:now
    };
    const m=mesh.travel;
    const t=!reduced||reduced.matches||phase!=='selected'||m.from===target ? 1 :
      Math.max(0,Math.min(1,(now-m.start)/(target?245:155)));
    if(t<1)running=true;
    const ease=target?1-(1-t)**2.5:t*t*(3-2*t);
    m.at=t===1?target:m.from+(target-m.from)*ease;
    if(t===1)m.from=target;
    mesh.visible=m.at>0;
    return m.at;
  }
  function place(mesh,index,f){
    const {lx,ly,dx,dy}=corners[index];
    const inset=12*(1-f);
    mesh.position.set(owner.width/2+lx-dx*inset,-owner.height/2-ly+dy*inset,plane-1.76*(1-f));
    mesh.scale.set(dx,-dy,1);
    mesh.updateWorldMatrix(false,false);
  }
  function showGuide(now){
    let index=phase==='selected' ? outward?hover:-1 : active;
    if(index<0 && phase==='selected'&&touch&&!ink.previewHabitatHandle)index=touchGuide(corners,viewport);
    if(index>=0 && guide.index!==index){guide.travel=null;guide.index=index;}
    const f=slide(guide,index>=0,now);
    if(!guide.visible)return;
    index=guide.index;
    const key=phase==='scale'||phase==='minimum'?'scale':'rotate';
    const {lx,ly}=corners[index];
    const bracket=brackets[index];
    const angle=Math.atan2(-ly,lx),dx=Math.cos(angle),dy=Math.sin(angle);
    const offset=key==='scale'?scaleDistance:turnDistance;
    guide.position.copy(bracket.position);
    guide.position.x+=dx*(offset-22*(1-f));
    guide.position.y+=dy*(offset-22*(1-f));
    guide.position.z-=1.65*(1-f);
    guide.rotation.z=angle-.28*(1-f);
    guide.scale.setScalar(offset/(key==='scale'?18.5:25));
    guide.geometry=forms[key].geometry;
    guide.name='habitat-'+key+'-'+names[index];
    guide.userData={corner:names[index],action:key,habitatAction:key};
    guide.updateWorldMatrix(true,true);
  }
  const touchInput=()=>document.documentElement.dataset?.paperPointer
    ? document.documentElement.dataset.paperPointer==='touch'
    : document.documentElement.hasAttribute('data-touch-input');
  function draw(){
    const now=clock();
    const local=owner.snapshot?.localGrips;
    const focused=ink?.parentElement?.querySelector?.('.habitat-corner:focus-visible')?.dataset.corner;
    running=false;
    let roll=0;
    brackets.forEach((mesh,i)=>{
      const selected=phase==='selected' ? hover===i||names[i]===focused||(!ink.previewHabitatHandle&&(!local||touch)) : i===active;
      const f=slide(mesh,selected,now);
      place(mesh,i,f);
      roll=Math.max(roll,4*f*(1-f));
    });
    const trail=owner.snapshot?.curl?.trail;
    dash.visible=false;
    if(trail && active>=0 && phase==='scale'){
      const grip=brackets[active];
      grip.position.x+=trail.x;
      grip.position.y-=trail.y;
      grip.updateWorldMatrix(false,false);
      if(dash.parent!==grip)grip.add(dash);
      dash.material.opacity=Math.min(1,Math.hypot(trail.x,trail.y)/18);
      dash.visible=!trail.end && dash.material.opacity>.01;
      dash.updateWorldMatrix(false,false);
    }
    forms.resize.twist(.52*roll);
    showGuide(now);
    if(running)invalidate();
  }
  const point=new THREE.Vector3();
  const grabPlane=new THREE.Plane(),normalMatrix=new THREE.Matrix3();
  const grabNormal=new THREE.Vector3(),grabOrigin=new THREE.Vector3(),localPoint=new THREE.Vector3();
  const toLocal=new THREE.Matrix4();
  function screen(x,y) {
    point.set(owner.width/2+x,-owner.height/2-y,plane).applyMatrix4(root.matrixWorld);
    return camera.toScreen({x:point.x,y:-point.y},point.z);
  }
  // The band follows the sheet and the two arms of its resize bracket.
  // Size it in stock units so the cant stays reachable at any camera zoom.
  function cornerBand(position){
    const {x,y}=localPoint.copy(position).applyMatrix4(toLocal);
    const west=x<owner.width/2,north=-y<owner.height/2;
    const u=west?x:owner.width-x,v=north?-y:owner.height+y;
    const inner=arm+gripRadius-gap;
    if(u < -gap||v < -gap||u > inner||v > inner)return;
    return north?(west?0:1):(west?3:2);
  }
  const stockAt=target=>target?.closest?.('.table-paper,.board-card');
  function hit(x,y,type,target) {
    if(!owner?.root?.visible||!root.parent||phase!=='selected')return;
    // A press can arrive while the previous bracket is retracting.
    const stock=type!=='touch'&&stockAt(target);
    if(stock && stock!==ink.parentElement)return;
    if(window.NomadSceneTools?.toolAt?.(x,y))return;
    grabNormal.set(0,0,1).applyMatrix3(normalMatrix.getNormalMatrix(root.matrixWorld)).normalize();
    const r=viewport.getBoundingClientRect();
    const project=(mesh,[u,v])=>{
      point.set(u,v,0).applyMatrix4(mesh.matrixWorld).project(view);
      return {x:r.left+(point.x+1)*r.width/2,y:r.top+(1-point.y)*r.height/2};
    };
    let best=type==='touch'?19:5,candidate;
    for(const mesh of root.children){
      if(!mesh.visible||!mesh.travel?.to)continue;
      for(const path of lines[mesh.userData.action]){
        let a=project(mesh,path[0]);
        for(let i=1;i<path.length;i++){
          const b=project(mesh,path[i]),dx=b.x-a.x,dy=b.y-a.y;
          const t=Math.min(.997,Math.max(.003,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
          const u=a.x+dx*t,v=a.y+dy*t,distance=Math.hypot(x-u,y-v);
          if(distance<best){best=distance;candidate={u,v};}
          a=b;
        }
      }
    }
    const picked=candidate && pick(candidate.u,candidate.v);
    if(picked?.hit.object.travel?.to && (picked.action==='resize'||picked.action==='rotate')){
      grabPlane.setFromNormalAndCoplanarPoint(grabNormal,picked.hit.point);
      // Test at the press as well as at the stroke the tolerance snapped to.
      if(pick.onPlane(x,y,grabPlane,()=>picked.hit.object,{grip:mesh=>mesh}))
        return {corner:picked.hit.object.userData.corner,action:picked.action};
    }
    if(!owner.sheet?.visible)return;
    toLocal.copy(root.matrixWorld).invert();
    // Use the actual stock first, including the bevel. Where the rounded
    // stock ends, keep the remaining gap at the plane of the paper.
    grabOrigin.set(0,0,0).applyMatrix4(root.matrixWorld);
    grabPlane.setFromNormalAndCoplanarPoint(grabNormal,grabOrigin);
    const index=pick.onPlane(x,y,grabPlane,cornerBand,{surface:owner.sheet,grip:i=>brackets[i]});
    if(index!=null)return {corner:names[index],action:'resize'};
  }
  function hoverAt(index,turn=false) {
    if(!owner||phase!=='selected'||(index===hover&&turn===outward))return;
    hover=index;
    outward=turn;
    draw();
    invalidate();
  }
  // Test the destination before the bracket begins to slide. It is still
  // hidden behind its own sheet at the start and cannot be picked there.
  function exposed(index){
    const m=brackets[index],visible=m.visible;
    const r=viewport.getBoundingClientRect(),q=corners[index];
    m.visible=true;place(m,index,1);
    const first=pick(r.left+q.x,r.top+q.y);
    m.visible=visible;place(m,index,m.travel?.at??0);
    return first?.hit.object===m;
  }
  // Use the same projection and depth test as pointerdown. The visible
  // bracket can sit outside the DOM paper, above another draggable object.
  function cursor(target,near=false) {
    // Approach describes the gap to the arc, not a new pick target.
    if(near)viewport.dataset.paperApproach='';
    else delete viewport.dataset.paperApproach;
    let kind;
    if(target){
      const index=names.indexOf(target.corner);
      const p=corners[index],opposite=corners[(index+2)%4];
      kind=target.action==='rotate'?'rotate':
        (p.x-opposite.x)*(p.y-opposite.y)>0?'nwse':'nesw';
    }
    if(kind===viewport.dataset.paperCursor)return;
    if(kind)viewport.dataset.paperCursor=kind;
    else delete viewport.dataset.paperCursor;
  }
  // Unselected sheets only borrow the rig on a mouse approach. A corner
  // press still goes through the ordinary depth-tested selection path.
  const approachRadius=()=>Math.max(16,Math.SQRT2*gap*(camera.pose.zoom||1)+9);
  function approach(e,p,stock) {
    if(!papers || !['mouse','pen'].includes(e.pointerType))return;
    // Respect the frontmost pointer target even for pages of the same
    // article. From outside, rank the real tips, not the offset brackets.
    let best=approachRadius()+Math.SQRT2*gap*(camera.pose.zoom||1),entry;
    for(const sheet of papers.values()){
      const s=sheet.snapshot;
      if(!s?.habitat || s.carrying || !s.ink || s.progress<1 || s.curl || s.rotating || !sheet.root.visible)continue;
      if(stock && stock!==s.ink.parentElement)continue;
      for(const dx of [-1,1])for(const dy of [-1,1]){
        const x=dx<0?0:sheet.width,y=dy<0?0:-sheet.height;
        point.set(x,y,plane).applyMatrix4(sheet.spread.matrixWorld);
        const q=camera.toScreen({x:point.x,y:-point.y},point.z);
        const d=Math.hypot(q.x-p.x,q.y-p.y);
        if(d<best){entry=sheet;best=d;}
      }
    }
    if(entry&&entry!==owner&&!window.NomadSceneTools?.overTopic?.(e.clientX,e.clientY)) update(entry,entry.snapshot,true);
  }
  function move(e) {
    if(e.pointerType==='touch'||e.buttons)return;
    if(phase!=='selected'||e.target.closest?.('dialog,.glass-panel,.terrain-editor,[data-panel-toggle],#table-toolbox'))return leave();
    const r=viewport.getBoundingClientRect();
    const p={x:e.clientX-r.left,y:e.clientY-r.top};
    const stock=stockAt(e.target);
    if(!owner || (stock ? stock!==ink.parentElement : papers?.size>1))approach(e,p,stock);
    if(!owner)return;
    if(stock && stock!==ink.parentElement)return leave();
    // At high magnification a fixed-radius hover circle would hide the arc
    // halfway to it. Keep it available along the approach to the actual grip.
    let index=-1,best=approachRadius()+1;
    corners.forEach(({x,y,turn},i)=>{
      const dx=turn.x-x,dy=turn.y-y;
      const t=Math.min(1,Math.max(0,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy||1)));
      const d=Math.hypot(p.x-x-t*dx,p.y-y-t*dy);
      if(d<best){best=d;index=i;}
    });
    const actual=hit(e.clientX,e.clientY,e.pointerType);
    if(index<0)index=names.indexOf(actual?.corner);
    if(index<0 && (ink.previewHabitatHandle||owner.snapshot.localGrips))return leave();
    if(index>=0&&index!==hover) {
      // Crossing a row must not summon a rotation arrow over the next tab.
      const gripped=actual?.action==='resize' && actual.corner===names[index];
      if(window.NomadSceneTools?.overTopic?.(e.clientX,e.clientY)||(!gripped&&!exposed(index)))return leave();
    }
    pointer={x:e.clientX,y:e.clientY};
    // Stop just inside the paper for the grip alone. Continuing to its
    // outside edge reveals the turn arc, with hysteresis on the way back.
    const q=corners[index];
    const turn=!!q && ((hover===index&&outward) ||
      (p.x-q.x)*(q.turn.x-q.x)+(p.y-q.y)*(q.turn.y-q.y)>=-1);
    hoverAt(index,turn);
    cursor(actual,index>=0);
  }
  function leave(){
    pointer=undefined;
    if(!owner)return;
    hoverAt(-1);cursor();
    if(ink.previewHabitatHandle&&!running)cancelPreview();
  }
  function cancelPreview(){
    if(ink?.previewHabitatHandle){drop(owner);invalidate();}
    else if(owner&&phase==='selected'){pointer=undefined;hoverAt(-1);cursor();}
  }
  function interrupt(e){
    if(e.type==='pointerdown' && hover>=0)return;
    if(e.type==='keydown' && e.key!=='Escape')return;
    cancelPreview();
  }
  function focus(){if(owner){draw();invalidate();}}
  function changeInput(){
    if(!owner)return;
    hover=-1;outward=false;pointer=undefined;cursor();
    if(ink.previewHabitatHandle)drop(owner);
    else update(owner,owner.snapshot);
    invalidate();
  }
  // Only tuck the collapsed ruler tab away if it occupies a visible touch
  // grip. Never redirect a click from a visible UI control onto the paper.
  let rulerTab;
  function clearRuler(){
    rulerTab?.removeAttribute('data-paper-grip');
    rulerTab=undefined;
  }
  function avoidRuler(){
    const tab=owner&&touch&&document.querySelector?.('.zoom-ruler.is-panel-collapsed .zoom-handle');
    if(!tab)return clearRuler();
    const r=tab.getBoundingClientRect(),box=viewport.getBoundingClientRect();
    const intersects=({x,y})=>x+box.left>=r.left-12&&x+box.left<=r.right+12&&y+box.top>=r.top-12&&y+box.top<=r.bottom+12;
    if(!corners.some(c=>intersects(c)||intersects(c.turn)))return clearRuler();
    if(tab!==rulerTab){rulerTab=tab;tab.setAttribute('data-paper-grip','');}
  }
  window.addEventListener('nomad:paper-input',changeInput);
  viewport.addEventListener('focusin',focus);
  viewport.addEventListener('focusout',focus);
  viewport.addEventListener('pointermove',move,{capture:true,passive:true});
  viewport.addEventListener('pointerleave',leave);
  viewport.addEventListener('pointercancel',cancelPreview);
  window.addEventListener('blur',cancelPreview);
  window.addEventListener('pointerdown',interrupt,true);
  window.addEventListener('keydown',interrupt,true);
  function drop(entry) {
    if(!owner || owner!==entry)return;
    if(ink.pickHabitatHandle===hit){delete ink.pickHabitatHandle;delete ink.previewHabitatHandle;}
    cursor();
    clearRuler();
    root.removeFromParent();
    owner=ink=lastPose=undefined;
    hover=-1;phase='selected';pointer=undefined;
    outward=running=false;
    for(const m of root.children){m.travel=null;m.visible=false;}
  }
  function update(entry,snapshot,preview=false) {
    const {selected,curl,progress,rotating}=snapshot;
    if(!selected&&owner===entry&&ink?.previewHabitatHandle&&lastPose===camera.pose)preview=true;
    if(snapshot.carrying||(!selected&&!preview)||progress<1||curl?.amount>0||curl?.close>0)return drop(entry);
    if(owner!==entry||ink!==snapshot.ink) {
      drop(owner);
      owner=entry; ink=snapshot.ink; ink.pickHabitatHandle=hit;
      entry.spread.add(root);
    }
    if(preview)ink.previewHabitatHandle=true;
    else delete ink.previewHabitatHandle;
    const wasActive=phase!=='selected';
    phase=rotating?'rotate':curl?.ready?'minimum':curl?'scale':'selected';
    if(phase!=='selected'){hover=-1;pointer=undefined;outward=false;}
    active=phase==='selected'?-1:names.indexOf(curl?.corner??ink.parentElement?.dataset.habitatHandle);
    for(const form of Object.values(forms))form.paint(colors[phase]);
    if((wasActive||lastPose!==camera.pose) && phase==='selected')cursor();
    lastPose=camera.pose;
    touch=touchInput();
    root.updateWorldMatrix(true,false);
    corners=paperCorners(entry.width,entry.height,screen);
    avoidRuler();
    draw();
    if(active>=0 && !touch)cursor({corner:names[active],action:rotating?'rotate':'resize'});
  }
  return {update,drop,refresh(){
    if(owner&&(lastPose!==camera.pose||touch!==touchInput()))update(owner,owner.snapshot);
    if(owner&&running){
      draw();
      if(pointer&&phase==='selected')cursor(hit(pointer.x,pointer.y,'mouse'),hover>=0);
    }
    if(!running&&hover<0&&ink?.previewHabitatHandle)drop(owner);
  },dispose(){
    window.removeEventListener('nomad:paper-input',changeInput);
    viewport.removeEventListener('focusin',focus);
    viewport.removeEventListener('focusout',focus);
    viewport.removeEventListener('pointermove',move,true);
    viewport.removeEventListener('pointerleave',leave);
    viewport.removeEventListener('pointercancel',cancelPreview);
    window.removeEventListener('blur',cancelPreview);
    window.removeEventListener('pointerdown',interrupt,true);
    window.removeEventListener('keydown',interrupt,true);
    drop(owner);
    for(const form of Object.values(forms))form.geometry.dispose();
    dash.geometry.dispose();dash.material.dispose();
    body.dispose();
  }};
}

// The tabletop grips use the same braided cross section as the paper grips.
// Each corner starts at its bend and unrolls in both directions.
export function createObjectGrips(THREE,context){
  const {scene,view,viewport,camera,invalidate}=context;
  const root=new THREE.Group();
  root.name='object-grips';
  root.visible=false;
  scene.add(root);
  const pick=createToolPicker({THREE,root,scene,view,viewport});
  const plane=new THREE.Plane(new THREE.Vector3(0,0,1),0);
  let state,forms,body,brackets,arrow,heightTab,tabMaterial;
  function setup(){
    const {paths}=window.NomadWorldObjectTools.handles;
    forms={
      bend:cord(THREE,guidePaths([['M',-21,0],['L',-4,0],['Q',0,0,0,-4],['L',0,-21]],0),1.85,true),
      rotate:cord(THREE,guidePaths(paths.rotate,25),1.36,false),
      scale:cord(THREE,guidePaths(paths.scale,18.5),1.25,false)
    };
    body=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93,emissive:0x875019});
    function make(name,form){
      const mesh=new THREE.Mesh(form.geometry,body);
      mesh.name=name;
      mesh.receiveShadow=true;
      root.add(mesh);
      return mesh;
    }
    brackets=names.map(name=>make('grip-'+name,forms.bend));
    arrow=make('grip-direction',forms.rotate);
    const tab=new THREE.Shape();
    tab.moveTo(-23,0);
    tab.lineTo(23,0);
    tab.lineTo(23,-29);
    tab.quadraticCurveTo(23,-37,15,-37);
    tab.lineTo(-15,-37);
    tab.quadraticCurveTo(-23,-37,-23,-29);
    tab.closePath();
    const leather=new THREE.ExtrudeGeometry(tab,{depth:2,steps:1,bevelThickness:.6,bevelSize:.6,bevelSegments:2});
    tabMaterial=new THREE.MeshStandardMaterial({color:0x8a5633,roughness:.94});
    if(typeof Image!=='undefined')loadTabLeather().then(image=>{
      if(!image || !heightTab.parent)return;
      const hide=new THREE.Texture(image);
      hide.colorSpace=THREE.SRGBColorSpace;
      hide.repeat.set(1/48,1/39);
      hide.offset.set(.5,.97);
      hide.needsUpdate=tabMaterial.needsUpdate=true;
      tabMaterial.map=hide;
      invalidate();
    });
    heightTab=new THREE.Mesh(leather,tabMaterial);
    heightTab.name='grip-wood-height';
    heightTab.userData.action='height';
    heightTab.visible=false;
    heightTab.castShadow=heightTab.receiveShadow=true;
    const ribs=cord(THREE,[[[-12,-16],[12,-16]],[[-12,-23],[12,-23]],[[-12,-30],[12,-30]]],.8,true);
    forms.height=ribs;
    ribs.paint(colors.selected);
    const stitch=new THREE.Mesh(ribs.geometry,body);
    stitch.position.z=2.55;
    stitch.userData.action='height';
    heightTab.add(stitch);
    root.add(heightTab);
  }
  function set(next){
    if(!next&&!state)return;
    state=next;
    root.visible=!!next;
    if(next&&!forms)setup();
    invalidate();
  }
  function update(){
    if(!state)return;
    const {shape,corners,progress,invalid,active,phase}=state;
    const f=progress*progress*(3-2*progress);
    const tint=invalid?colors.minimum:colors.scale;
    const z=shape.z??.2;
    root.position.set(shape.x,-shape.y,z);
    root.rotation.z=-(shape.yaw||0)*Math.PI/180;
    forms.bend.paint(tint);
    forms.bend.reveal(f);
    forms.bend.twist((1-f)*1.6);
    body.emissiveIntensity=.08+.55*Math.sin(Math.PI*f);
    for(const [i,p] of corners.entries()){
      const mesh=brackets[i],sx=p.dx/21,sy=-p.dy/21;
      const unit=Math.min(Math.abs(sx),Math.abs(sy));
      // Keep the cord against the support even at overview zoom.
      const thickness=Math.min(unit,1.1);
      mesh.position.set(p.lx,-p.ly,1.9*thickness);
      mesh.scale.set(sx,sy,thickness);
    }
    heightTab.visible=(shape.id==='wood'||shape.spacePanel===true)&&f===1;
    if(heightTab.visible){
      const size=Math.max(.8,Math.min(5,Math.abs(corners[0].dx)/24,shape.width/64));
      heightTab.scale.set(size,size,1);
      heightTab.position.set(0,-shape.height/2+5*size,.7);
      tabMaterial.color.setHex(invalid&&phase==='height'?0x9d3c23:0x8a5633);
    }
    const scale=phase==='scale';
    arrow.visible=active>=0&&f===1&&(scale||phase==='rotate');
    if(!arrow.visible)return;
    const form=scale?forms.scale:forms.rotate;
    form.paint(tint);
    arrow.geometry=form.geometry;
    const p=corners[active],b=brackets[active];
    const theta=Math.atan2(-p.ly,p.lx);
    const unit=Math.min(Math.abs(b.scale.x),Math.abs(b.scale.y))*(scale?1:1.24);
    const dist=unit*(scale?18.5:25);
    arrow.position.set(p.lx+dist*Math.cos(theta),-p.ly+dist*Math.sin(theta),1.6*b.scale.z);
    arrow.rotation.z=theta;
    arrow.scale.set(unit,unit,b.scale.z);
  }
  function covered(i,outer){
    if(!state)return false;
    const mesh=outer&&arrow.visible&&state.active===i?arrow:brackets[i];
    const p=mesh.getWorldPosition(new THREE.Vector3());
    const point=camera.toScreen({x:p.x,y:-p.y},p.z);
    plane.constant=-p.z;
    return pick.onPlane(point.x,point.y,plane,()=>i,{grip:()=>mesh})==null;
  }
  function heightAt({x,y}) {
    return heightTab?.visible && pick(x,y)?.action==='height';
  }
  return {set,update,covered,heightAt,dispose(){
    root.removeFromParent();
    if(forms)for(const form of Object.values(forms))form.geometry.dispose();
    heightTab?.removeFromParent();
    heightTab?.geometry.dispose();
    tabMaterial?.map?.dispose();
    tabMaterial?.dispose();
    body?.dispose();
  }};
}
