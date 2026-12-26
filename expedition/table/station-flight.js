// Table coordinates: x right, y down and z above the paper. Keep motion
// independent from screen projection and the current camera frame rate.
const rad=Math.PI/180;
export function overlapsTool(body,rect) {
  const x=rect.x+rect.width/2-body.x, y=rect.y+rect.height/2-body.y;
  const a=body.angle*rad,b=(rect.angle||0)*rad;
  const c=Math.abs(Math.cos(a-b)),s=Math.abs(Math.sin(a-b));
  const w=body.width/2,h=body.height/2,r=rect.width/2,t=rect.height/2;
  const dx=x*Math.cos(b)+y*Math.sin(b),dy=y*Math.cos(b)-x*Math.sin(b);
  if(body.round)return Math.hypot(Math.max(0,Math.abs(dx)-r),Math.max(0,Math.abs(dy)-t))<=h;
  return Math.abs(dx)<=r+w*c+h*s && Math.abs(dy)<=t+w*s+h*c &&
    Math.abs(x*Math.cos(a)+y*Math.sin(a))<=w+r*c+t*s &&
    Math.abs(y*Math.cos(a)-x*Math.sin(a))<=h+r*s+t*c;
}

export function supportFor(body, surfaces) {
  let best;
  for(const rect of surfaces) {
    if(!rect || !(rect.elevation>(best?.elevation??0)) || !overlapsTool(body,rect))continue;
    best=rect;
  }
  return best;
}

const gravity=2300;
export function launch(start,target,seconds=.62) {
  const z=start.z??0;
  return {x:start.x,y:start.y,z,vx:(target.x-start.x)/seconds,vy:(target.y-start.y)/seconds,
    vz:(target.z-z)/seconds+gravity*seconds/2,age:0,scale:.04,bounces:0,seconds,target};
}

// Horizontal travel finishes at the intended drop point. A raised surface
// can intercept the item earlier and absorb the horizontal impulse.
export function advance(body,dt,ground) {
  for(let remaining=Math.min(dt,2);remaining>0&&!body.done;){
    const step=Math.min(remaining,1/120);
    remaining-=step;
    const travel=Math.max(0,Math.min(step,body.seconds-body.age));
    body.x+=travel*body.vx;
    body.y+=travel*body.vy;
    body.age+=step;
    const u=Math.min(1,body.age/.32);
    body.scale=.04+.96*u*u*(3-2*u);
    body.z+=step*(body.vz-gravity*step/2);
    body.vz-=gravity*step;
    const hit=ground(body);
    const z=hit?.elevation??0;
    if(body.vz<0 && body.z<=z){
      body.z=z;
      body.bounces++;
      body.vx=body.vy=0;
      body.vz=-body.vz*(hit?.bounce??.29);
      if(body.vz<38 || body.bounces>=4){
        body.done=true;
        body.scale=1;
        body.vz=0;
      }
    }
  }
  return body;
}

export function createMapTools(THREE,{mapRect:rect,viewport,camera,view,invalidate,canDragProp,supports},tools) {
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const abort=new AbortController();
  const center={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
  const ray=new THREE.Raycaster();
  let station,pose,dirty=true,surfaces=[],previous,drag,last,closing=false;
  const world=p=>station.fromBase(p,pose);
  const local=p=>station.toBase(p,pose);
  function body(p,point,scale=1) {
    const round=p.anchor.name==='compass';
    return {...point,width:(round?176:443)*scale,height:(round?176:51)*scale,
      angle:pose.yaw-p.turn/rad,round};
  }
  function bounds(p){
    const b=body(p,p.at,p.scale),a=b.angle*rad;
    const c=b.round?1:Math.abs(Math.cos(a)),s=b.round?0:Math.abs(Math.sin(a));
    const width=b.width*c+b.height*s,height=b.height*c+b.width*s;
    return {x:p.at.x-width/2,y:p.at.y-height/2,width,height,elevation:p.z+p.height*p.scale,
      angle:0,bounce:.22};
  }
  function refresh(){
    if(!dirty)return;
    surfaces=[{...station.support(rect,pose),bounce:.19},...supports()].filter(Boolean);
    dirty=false;
  }
  function ground(p,at,scale=1){
    const footprint=body(p,at,scale);
    let hit=supportFor(footprint,surfaces);
    for(const other of tools){
      if(other===p||!other.at||other.fly||other===drag?.p||!other.scale)continue;
      const top=bounds(other);
      if(other.z>p.z+.01 && !p.fly && p!==drag?.p)continue;
      if(top.elevation>(hit?.elevation??0)&&overlapsTool(footprint,top))hit=top;
    }
    return hit;
  }
  function destination(p){
    const saved=pose.tools?.[p.anchor.name];
    const target=world(saved?{x:rect.x+saved[0],y:rect.y+saved[1]}:p);
    return {x:target.x,y:target.y};
  }
  function release(){
    if(!drag)return;
    const {id,p}=drag;
    drag=null;
    if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
    p.at=destination(p);
    dirty=true;
    invalidate();
  }
  function setPose(map,next){
    if(pose&&(pose.x!==next.x||pose.y!==next.y||pose.yaw!==next.yaw))release();
    station=map;
    pose=next;
    for(const p of tools){
      p.height??=p.world.elevation;
      if(!p.fly&&p!==drag?.p)p.at=destination(p);
      p.z??=0;
    }
    dirty=true;
  }
  function start(p){
    const end=destination(p);
    const from=world({x:rect.x+rect.width*(p.anchor.name==='compass'?.70:.38),
      y:rect.y+rect.height*(p.anchor.name==='compass'?.76:.24)});
    p.at=from;
    const z=ground(p,end)?.elevation??0;
    p.fly=launch({...from,z:rect.elevation+12},{...end,z},p.anchor.name==='compass'?.63:.71);
  }
  function update(progress,now){
    if(!pose)return false;
    const opening=previous!==undefined&&progress>previous&&previous<.94&&progress>=.94;
    if(previous!==undefined&&progress!==previous)closing=progress<previous;
    const dt=Math.max(0,(now-(last??now))/1000);
    last=now;
    const changed=progress!==previous||dirty||Boolean(drag);
    previous=progress;
    if(drag&&(progress!==1||!canDragProp()))release();
    if(!progress)dirty=false;
    else refresh();
    if(drag?.moved)placeDrag();
    let animating=false;
    for(const p of tools){
      if((closing||!progress)&&changed){p.fly=null;p.at=destination(p);}
      if(opening&&!motion.matches)start(p);
      if(p.fly){
        const b=p.fly;
        advance(b,opening?0:dt,state=>ground(p,state,state.scale));
        p.at={x:b.x,y:b.y};p.z=b.z;p.scale=b.scale;
        if(b.done){p.fly=null;dirty=true;}
        animating=true;
      }else{
        p.scale=progress===1?1:closing?Math.max(0,(progress-.68)/.32):0;
        if(p.scale&&changed)p.z=(ground(p,p.at)?.elevation??0)+(drag?.p===p?20:0);
      }
      const spin=p.fly?(1-p.scale)*(p.anchor.name==='compass'?.87:-.4):0;
      p.anchor.rotation.z=p.turn-pose.yaw*rad+spin;
      p.anchor.position.set(p.at.x,-p.at.y,p.z);
      Object.assign(p.anchor.userData.worldBounds,bounds(p));
    }
    if(animating)invalidate();
    return changed||animating;
  }

  function placeDrag(){
    const {p,offset,height}=drag;
    const point=camera.toWorld(drag.screen,height);
    p.at=window.NomadA08.limitRadius({x:point.x+offset.x,y:point.y+offset.y},world(center),1750,125);
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    if(!drag.moved&&Math.hypot(e.clientX-drag.screen.x,e.clientY-drag.screen.y)<3)return;
    drag.screen={x:e.clientX,y:e.clientY};
    drag.moved=true;
    placeDrag();
    invalidate();
  }
  const options={signal:abort.signal,capture:true};
  viewport.addEventListener('pointerdown',e=>{
    if(drag&&drag.id!==e.pointerId){release();return;}
    if(e.button!==0||!e.isPrimary||e.altKey||e.shiftKey||!pose||previous!==1||!canDragProp()||
      e.target.closest('button:not(.board-card),input,a,.world-object-contour,[data-board-interactive]'))return;
    const point={x:e.clientX,y:e.clientY};
    ray.setFromCamera({x:2*point.x/viewport.clientWidth-1,y:1-2*point.y/viewport.clientHeight},view);
    const picked=ray.intersectObjects(tools.filter(p=>!p.fly&&p.anchor.visible).map(p=>p.anchor),true)[0];
    if(!picked)return;
    const p=tools.find(t=>t.anchor===picked.object.parent);
    if(!p)return;
    refresh();
    const height=picked.point.z;
    if(surfaces.some(s=>s.elevation>height && overlapsTool({ ...camera.toWorld(point,s.elevation),width:0,height:0,angle:0 },s)))return;
    e.stopImmediatePropagation();e.preventDefault();camera.stop();
    viewport.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,p,height,screen:point,offset:{x:p.at.x-picked.point.x,y:p.at.y+picked.point.y}};
  },options);
  viewport.addEventListener('pointermove',move,options);
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    viewport.addEventListener(type,e=>{
      if(!drag||drag.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      if(type==='pointerup'&&canDragProp()){
        move(e);
        if(!drag.moved){release();return;}
        const {p}=drag,point=local(p.at);
        pose=station.update({tools:{...pose.tools,[p.anchor.name]:[point.x-rect.x,point.y-rect.y]}});
      }
      release();
    },options);
  }
  return {update,setPose,markDirty(){dirty=true;},dispose(){abort.abort();release();}};
}
