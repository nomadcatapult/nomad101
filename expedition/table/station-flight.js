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

// Launch and release share the fixed-step solver used by cards and sheets.
// A directed launch travels to a known point unless another object intercepts it.
export function launch(start,target,seconds) {
  return {x:start.x,y:start.y,bottom:start.z,vx:(target.x-start.x)/seconds,
    vy:(target.y-start.y)/seconds,arc:{seconds,top:target.z}};
}

// A transient transform above the owner's support. It never changes the
// stored position or heading. A change of direction inherits the visible pose.
export class PropPop {
  constructor(direction=1) {
    this.direction=direction;
    this.lift=this.spin=0;
  }
  settle(show) {
    this.show=show;
    this.sim=null;
    this.scale=show?1:0;
    this.lift=this.spin=0;
  }
  update(show,now,reduced) {
    if(this.show===undefined||reduced){
      const changed=this.show!==show||!!this.sim;
      this.settle(show);
      return changed;
    }
    if(this.show!==show){
      this.show=show;
      this.fromScale=this.scale;
      this.fromSpin=this.spin;
      this.last=now;
      // Local Z=0 is the support already resolved by placement. Use the
      // same 240 Hz gravity and rebound as a thrown object, with no XY kick.
      const contact=window.NomadTableContact;
      const rest={x:0,y:0,z:contact.floor};
      const shot=launch({...rest,z:rest.z+this.lift},rest,show?.44:.36);
      this.sim=contact.create({...shot,halfX:1,halfY:1,depth:1,
        restitution:show?.23:0,getSolids:()=>[]});
      this.velocity=this.sim.body.vz;
      this.elapsed=0;
      this.apex=this.velocity/contact.tuning.gravity;
      this.peak=this.lift+this.velocity**2/(2*contact.tuning.gravity);
    }
    if(!this.sim)return false;
    // Match the hand-release time budget. A long frame must not erase the
    // entire descent or advance the scale ahead of the physical height.
    const dt=Math.max(0,Math.min(.075,(now-this.last)/1000));
    this.elapsed+=dt;
    this.sim.advance(dt);
    this.last=now;
    if(!this.sim.moving){this.settle(show);return true;}
    const {bottom,vz}=this.sim.body;
    this.lift=bottom-window.NomadTableContact.floor;
    const rising=Math.max(0,vz/this.velocity);
    const rise=this.elapsed>=this.apex?1:1-rising;
    const remaining=this.elapsed>=this.apex?Math.min(1,this.lift/this.peak):1;
    this.scale=show?1-(1-this.fromScale)*(1-rise)**3:
      this.fromScale*remaining*remaining*(3-2*remaining);
    this.spin=(this.fromSpin*(1-rise)+this.direction*.24*rise)*remaining;
    return true;
  }
}

export function createMapTools(THREE,{mapRect:rect,viewport,camera,view,invalidate,canDragProp,supports,toolPhysics},tools) {
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const abort=new AbortController();
  const center={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
  const ray=new THREE.Raycaster();
  let station,pose,dirty=true,surfaces=[],previous,drag,showing=false;
  const world=p=>station.fromBase(p,pose);
  const local=p=>station.toBase(p,pose);
  const reach=p=>p.anchor.name==='ruler'?3600:1750;
  const tether=p=>({...world(center),radius:reach(p)});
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
  function ground(p,at) {
    const footprint=body(p,at);
    let hit=supportFor(footprint,surfaces);
    for(const other of tools){
      if(other===p||!other.at||other.fly||other===drag?.p||!other.scale)continue;
      if(other.z>p.z+.01 && !p.fly && p!==drag?.p)continue;
      const b=body(other,other.at);
      const top={...b,x:b.x-b.width/2,y:b.y-b.height/2,elevation:other.z+other.height};
      if(top.elevation>(hit?.elevation??0)&&overlapsTool(footprint,top))hit=top;
    }
    return hit?.elevation??window.NomadTableContact.floor;
  }
  function destination(p){
    const saved=pose.tools?.[p.anchor.name];
    const target=world(saved?{x:rect.x+saved[0],y:rect.y+saved[1]}:p);
    return {x:target.x,y:target.y};
  }
  function save(p){
    const point=local(p.at);
    const stored=[point.x-rect.x,point.y-rect.y];
    if(p.turn!==p.baseTurn)stored.push(((p.turn/rad%360+540)%360)-180);
    pose=station.update({tools:{...station.pose.tools,[p.anchor.name]:stored}});
    dirty=true;
  }
  function release(cancel=true){
    if(!drag)return;
    const {id,p,turn}=drag;
    drag=null;
    toolPhysics.refreshDeck?.();
    if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
    if(cancel){p.at=destination(p);p.turn=turn;}
    dirty=true;
    invalidate();
  }
  function finish(p){
    const flight=p.fly;
    if(!flight)return;
    p.fly=null;
    toolPhysics.refreshDeck?.();
    for(const finalize of flight.pushed)finalize();
    if(flight.pushed.size||flight.nudged)toolPhysics.save();
    save(p);
    dirty=true;
  }
  function setPose(map,next){
    const moved=pose&&(pose.x!==next.x||pose.y!==next.y||pose.yaw!==next.yaw);
    if(moved){
      release();
      for(const p of tools)if(p.fly){
        finish(p);
        next={...next,tools:map.pose.tools};
      }
    }
    station=map;
    pose=next;
    for(const p of tools){
      p.height??=p.world.elevation;
      p.baseTurn??=p.turn;
      if(!p.fly&&p!==drag?.p){
        p.at=destination(p);
        const saved=pose.tools?.[p.anchor.name];
        p.turn=saved?.length===3?saved[2]*rad:p.baseTurn;
      }
      p.z??=0;
      p.contact??={
        nudge(next) {
          if(p.fly||drag?.p===p)return;
          p.at=window.NomadA08.limitRadius(next,world(center),reach(p));
          dirty=true;
          invalidate();
        },
        settle:()=>save(p),
      };
    }
    dirty=true;
  }
  function solids(){
    if(previous!==1 || !pose)return [];
    return tools.filter(p=>!p.fly&&!p.pop.sim&&p!==drag?.p&&p.scale).map(p=>{
      const b=body(p,p.at);
      return {id:'map-'+p.anchor.name,kind:'block',material:'wood',x:b.x,y:b.y,angle:b.angle,
        halfX:b.width/2,halfY:b.height/2,bottom:p.z,top:p.z+p.height,tool:p.contact,
        mass:b.round?2.8:1.5,movable:true,onFloor:true};
    });
  }
  function contacts(p,now){
    return toolPhysics.solids(now,p.contact);
  }
  function start(p,now,velocity){
    const b=body(p,p.at);
    const flight=p.fly={pushed:new Set()};
    const shot={...p.at,bottom:p.z,vx:velocity.x*1000,vy:velocity.y*1000};
    flight.solids=contacts(p,now);
    flight.sim=window.NomadTableContact.create({...shot,angle:b.angle,
      halfX:b.width/2,halfY:b.height/2,depth:p.height,mass:b.round?2.8:1.5,
      friction:window.NomadTableSettings?.getFriction(),restitution:b.round?.24:.31,tether:tether(p),
      getSolids:()=>flight.solids,
      moveCard:(id,next)=>{
        flight.nudged=true;
        toolPhysics.push(id,next,flight.solids,flight.pushed);
      }});
    flight.last=now;
  }
  let lastSolidTools=0;
  function update(progress,now){
    if(!pose)return false;
    const folding=previous===1&&progress<1;
    if(progress!==previous)showing=progress===1 || progress>=.88 && progress>previous;
    const changed=progress!==previous||dirty||Boolean(drag);
    previous=progress;
    if(drag&&(progress!==1||!canDragProp()))release();
    if(!progress)dirty=false;
    else refresh();
    if(drag?.moved)placeDrag();
    let animating=false;
    for(const p of tools){
      if(folding)finish(p);
      if(p.fly){
        const f=p.fly;
        const dt=Math.max(0,Math.min(.075,(now-f.last)/1000));
        if(dt)f.solids=contacts(p,now);
        f.last=now;
        f.sim.advance(dt);
        const b=f.sim.body;
        p.at={x:b.x,y:b.y};p.z=b.bottom;
        if(!f.sim.moving||motion.matches)finish(p);
        animating=true;
      }else{
        if(showing&&changed)p.z=ground(p,p.at)+(drag?.p===p?20:0);
      }
      if(p.pop.update(showing,now,motion.matches))animating=true;
      p.scale=p.pop.scale;
      p.anchor.rotation.z=p.turn-pose.yaw*rad+p.pop.spin;
      p.anchor.position.set(p.at.x,-p.at.y,p.z+p.pop.lift);
      Object.assign(p.anchor.userData.worldBounds,bounds(p));
      p.anchor.userData.worldBounds.elevation+=p.pop.lift;
    }
    // The saved ruler can materialise after the first deck layout.
    const solidTools=progress===1?tools.reduce((mask,p,i)=>
      !p.fly&&!p.pop.sim&&p!==drag?.p&&p.scale ? mask|(1<<i) : mask,0):0;
    if(solidTools!==lastSolidTools){lastSolidTools=solidTools;toolPhysics.refreshDeck?.();}
    if(animating)invalidate();
    return changed||animating;
  }

  function placeDrag(){
    if(drag.rotating)return;
    const {p,offset,height}=drag;
    const point=camera.toWorld(drag.screen,height);
    p.at=window.NomadA08.limitRadius({x:point.x+offset.x,y:point.y+offset.y},world(center),reach(p),125);
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    if(!drag.moved&&Math.hypot(e.clientX-drag.screen.x,e.clientY-drag.screen.y)<3)return;
    const {p,screen}=drag;
    drag.screen={x:e.clientX,y:e.clientY};
    drag.moved=true;
    if(e.buttons&2){
      drag.rotating=true;
      p.turn-=(e.clientX-screen.x)*.45*rad;
      drag.trail=[];
    }else if(drag.rotating){
      const point=camera.toWorld(drag.screen,drag.height);
      drag.offset={x:p.at.x-point.x,y:p.at.y-point.y};
      drag.rotating=false;
    }else{
      placeDrag();
      if(screen.x!==e.clientX||screen.y!==e.clientY){
        drag.trail.push({...drag.screen,time:e.timeStamp});
        drag.trail=drag.trail.filter(s=>e.timeStamp-s.time<=100);
      }
    }
    invalidate();
  }
  const options={signal:abort.signal,capture:true};
  viewport.addEventListener('pointerdown',e=>{
    if(drag&&drag.id!==e.pointerId){release();return;}
    if(e.button!==0||!e.isPrimary||e.altKey||e.shiftKey||!pose||previous!==1||!canDragProp()||
      e.target.closest('button:not(.board-card),input,a,.world-object-contour,[data-board-interactive]'))return;
    const point={x:e.clientX,y:e.clientY};
    ray.setFromCamera({x:2*point.x/viewport.clientWidth-1,y:1-2*point.y/viewport.clientHeight},view);
    const picked=ray.intersectObjects(tools.filter(p=>!p.fly&&!p.pop.sim&&p.anchor.visible).map(p=>p.anchor),true)[0];
    if(!picked)return;
    const p=tools.find(t=>t.anchor===picked.object.parent);
    if(!p)return;
    refresh();
    const height=picked.point.z;
    if(surfaces.some(s=>s.elevation>height && overlapsTool({ ...camera.toWorld(point,s.elevation),width:0,height:0,angle:0 },s)))return;
    e.stopImmediatePropagation();e.preventDefault();camera.stop();
    viewport.setPointerCapture(e.pointerId);
    toolPhysics.refreshDeck?.();
    drag={id:e.pointerId,p,height,turn:p.turn,trail:[{...point,time:e.timeStamp}],screen:point,offset:{x:p.at.x-picked.point.x,y:p.at.y+picked.point.y}};
  },options);
  viewport.addEventListener('pointermove',move,options);
  viewport.addEventListener('contextmenu',e=>{
    if(drag){e.preventDefault();e.stopImmediatePropagation();}
  },options);
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    viewport.addEventListener(type,e=>{
      if(!drag||drag.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      // Some mouse drivers release capture after the secondary button's
      // contextmenu while the primary grip is still physically down.
      if(type==='lostpointercapture'&&e.pointerType==='mouse'&&(e.buttons&1)){
        try{viewport.setPointerCapture(e.pointerId);return;}catch{}
      }
      if(type==='pointerup'&&canDragProp()){
        move(e);
        if(!drag.moved){release();return;}
        const {p,trail,height}=drag;
        const velocity=toolPhysics.velocity(trail,height,e.timeStamp);
        refresh();
        p.z=ground(p,p.at)+20;
        save(p);
        if(velocity&&!motion.matches)start(p,performance.now(),velocity);
        release(false);
      }else release();
    },options);
  }
  return {update,setPose,solids,markDirty(){dirty=true;},dispose(){abort.abort();release();}};
}
