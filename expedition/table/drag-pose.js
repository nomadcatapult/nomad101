'use strict';

(() => {
  const yawLimit = 12.5;
  const heldLimit = 18;
  const tiltLimit = 7;
  const restLimit = 12;
  const duration = 310;
  const cardHoldDelay = 145;
  const degrees = Math.PI / 180;
  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
  const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const follow = (current, target, elapsed, response) => current + (target - current) * -Math.expm1(-elapsed / response);

  function create({ grip, heading = 0, width = 190, height = 304 }) {
    const initialHeading = finite(heading);
    // A card can inherit a board's rotation. Keep its local heading through
    // pickup and landing, while retaining the normal limits for loose cards.
    const reference = Math.abs(initialHeading) > restLimit ? initialHeading : 0;
    const constrain = (angle,limit) => clamp(angle,reference-limit,reference+limit);
    const gripX = clamp(finite(grip?.x) * 2 / Math.max(1, finite(width, 190)), -1, 1);
    const gripY = clamp(finite(grip?.y) * 2 / Math.max(1, finite(height, 304)), -1, 1);
    // Blend from the natural lever at the middle of an edge to a mirrored
    // corner response. The same lever drives the swing and the resting angle.
    const side = Math.abs(gripX);
    const pullLever = -gripY * ((1 - side) ** 2 + gripX);
    let velocityX = 0;
    let velocityY = 0;
    let pulled = 0;
    let torque = 0;
    let pose = { heading: initialHeading, yaw: 0, tiltX: 0, tiltY: 0 };

    function step({ dx = 0, dy = 0, elapsed = 1000 / 60, lift = 1, brush = 0 } = {}) {
      if (elapsed <= 0) return pose;
      const deltaTime = Math.max(1, finite(elapsed, 1000 / 60));
      const airborne = clamp(finite(lift, 1), 0, 1);
      const radians = pose.heading * degrees;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      const x = cos * finite(dx) + sin * finite(dy);
      const y = cos * finite(dy) - sin * finite(dx);
      velocityX = follow(velocityX, clamp(x / deltaTime, -4, 4), deltaTime, 52);
      velocityY = follow(velocityY, clamp(y / deltaTime, -4, 4), deltaTime, 52);
      const pullX = Math.tanh(velocityX / 1.05);
      const pullY = Math.tanh(velocityY / 1.05);

      torque = clamp(.77 * (gripX * pullY + pullLever * pullX), -1, 1);
      pulled = clamp(pulled + .041 * (gripX * y + pullLever * x), -8, 8);
      const yawTarget = (.38 + .62 * airborne) * clamp(pulled + 7.2 * torque + airborne * brush, -yawLimit, yawLimit);
      const nextHeading = constrain(initialHeading + follow(pose.yaw, yawTarget, deltaTime, 63), heldLimit);
      const pitch = airborne * clamp(2.35 * gripY + 4.55 * pullY, -tiltLimit, tiltLimit);
      // Keep the held edge high even during a fast sideways pull.
      const roll = airborne * clamp(-3.8 * gripX - 4.55 * (1 - side) * pullX, -tiltLimit, tiltLimit);
      pose = {
        heading: nextHeading,
        yaw: nextHeading - initialHeading,
        tiltX: follow(pose.tiltX, pitch, deltaTime, 68),
        tiltY: follow(pose.tiltY, roll, deltaTime, 68),
      };
      return pose;
    }

    function release() {
      const start = pose;
      const landed = constrain(initialHeading + .83 * start.yaw + .9 * torque, restLimit);
      const target = { heading: landed, yaw: landed - initialHeading, tiltX: 0, tiltY: 0 };
      const momentum = torque;

      function sample(elapsed) {
        const t = clamp(finite(elapsed) / duration, 0, 1);
        if (t === 0) return start;
        if (t === 1) return target;
        const weight = (1 - t) ** 2;
        const settle = weight * Math.cos(t * Math.PI * 1.28);
        const carry = 1.8 * momentum * weight * Math.sin(t * Math.PI);
        const current = constrain(landed + (start.heading - landed) * settle + carry, heldLimit);
        return { heading: current, yaw: current - initialHeading,
          tiltX: start.tiltX * settle, tiltY: start.tiltY * settle };
      }

      return { duration, target, sample };
    }

    return { get pose() { return pose; }, step, release };
  }

  // Deform only the exposed patch. The unbent underside remains the support
  // polygon. A covering rectangle clips the radius before its near edge.
  const loads = new WeakMap();
  function holdFlex(card, grip, now, start, scale, covers, reduced) {
    const old = loads.get(card);
    const edge = Math.max(Math.abs(grip.x)/95, Math.abs(grip.y)/152);
    let radius = 101;
    if (covers) {
      const point = window.NomadTableSurface.cardSurfacePoint(card,grip);
      for (const upper of covers.keys()) {
        const a=upper.angle*degrees, c=Math.cos(a), s=Math.sin(a);
        const dx=point.x-upper.x, dy=point.y-upper.y;
        radius=Math.min(radius,Math.hypot(Math.max(0,Math.abs(c*dx+s*dy)-95),
          Math.max(0,Math.abs(c*dy-s*dx)-152))-3);
      }
    }
    const gain = clamp((now-start)/118,0,1);
    const height = reduced ? 0 : scale*scale*gain*(2-gain)*(.8+8*edge*edge)*clamp((radius-21)/80,0,1);
    if (height<.02) {
      loads.delete(card);
      return {height:0,changed:Boolean(old)};
    }
    if (old && old.start===undefined && old.x===grip.x && old.y===grip.y &&
        Math.abs(old.height-height)<.015 && Math.abs(old.radius-radius)<.1)
      return {height:old.height,changed:false};
    loads.set(card,{...grip,height,radius});
    return {height,changed:true};
  }
  function releaseFlex(card,now) {
    const load = loads.get(card);
    if (load) loads.set(card,{...load,start:now});
  }
  function sampleFlex(card,now,reduced,wake) {
    const load = loads.get(card);
    if (!load) return;
    if (reduced || now-load.start>=168) { loads.delete(card); return; }
    if (load.start===undefined) return load;
    const u=clamp((now-load.start)/168,0,1);
    wake();
    return {...load,height:load.height*(1-u)**2*(1+2*u)};
  }

  const cardWindow=36;

  // Use the input clock, not the render loop. Weight each millisecond of
  // motion equally, including a partial interval across the window boundary.
  function measureRelease(trail, point, time, toWorld, windowMs, isCard) {
    const end=trail?.at(-1);
    if (!end || !Number.isFinite(time) || time < end.time || time-end.time >= (isCard?56:windowMs)) return;
    // A release can carry the final movement, particularly on touch screens.
    // Ignore subpixel changes from rounding the pointerup coordinates.
    const moved=point && Math.hypot(point.x-end.x,point.y-end.y)>1;
    const last=moved ? {x:point.x,y:point.y,time} : end;
    if (isCard) {
      // A touch device can keep emitting stationary samples until release.
      let stillSince=last.time;
      for (let i=trail.length-1; i>=0; i--) {
        if (Math.hypot(trail[i].x-last.x,trail[i].y-last.y)>1) break;
        stillSince=trail[i].time;
      }
      // At 30–40 Hz a normal release can trail the last move by an entire frame.
      if (time-stillSince>=52) return;
    }
    const from=Math.max(trail[0].time, (isCard?last.time:time)-windowMs);
    let first=last;
    for (let i=trail.length-1; i>=0; i--) {
      const prev=trail[i];
      if (prev.time>=first.time) continue;
      // Never launch along the outbound stroke after a deliberate reversal.
      const dx=last.x-first.x,dy=last.y-first.y;
      if (Math.hypot(dx,dy)>=6 && dx*(first.x-prev.x)+dy*(first.y-prev.y)<0) break;
      if (prev.time<=from) {
        const t=(from-prev.time)/(first.time-prev.time);
        first={x:prev.x+(first.x-prev.x)*t, y:prev.y+(first.y-prev.y)*t, time:from};
        break;
      }
      first=prev;
    }
    const dt=Math.max(12,(isCard?last.time:time)-first.time);
    const speed=Math.hypot(last.x-first.x,last.y-first.y)/dt;
    if (!(speed>(isCard?.32:.28))) return;
    const a=toWorld(first),b=toWorld(last);
    const x=b.x-a.x,y=b.y-a.y,length=Math.hypot(x,y);
    if (!(length>0)) return;
    // Ease into a throw, limiting both table travel and apparent travel at
    // high magnification. The contact solver still owns braking and impact.
    const t=clamp((speed-.28)/.29,0,1);
    const limit=isCard ? Math.min(5.2,3.8*length/(speed*dt))
                       : Math.min(.86,1.1*length/(speed*dt));
    const freshness=isCard ? 1-clamp((time-last.time-30)/22,0,1) : 1-clamp((time-last.time-windowMs*.43)/(windowMs*.57),0,1);
    const worldSpeed=length/dt;
    const launch=isCard ? .94*worldSpeed*(speed-.28)/speed : .72*worldSpeed;
    const gain=freshness*t*t*(3-2*t)*limit*Math.tanh(launch/limit)/length;
    return {x:x*gain,y:y*gain};
  }

  function releaseVelocity(trail, point, time, toWorld, windowMs=56) {
    return measureRelease(trail, point, time, toWorld, windowMs, false);
  }

  function cardVelocity(trail, point, time, toWorld) {
    return measureRelease(trail, point, time, toWorld, cardWindow, true);
  }

  function cardSamples(trail, event, pointFrom) {
    for (const sample of [...(event.getCoalescedEvents?.() ?? []), event]) {
      const last=trail.at(-1);
      if (last && sample.timeStamp < last.time) continue;
      const pose={...pointFrom(sample),time:sample.timeStamp};
      if (last?.time === pose.time) trail[trail.length-1]=pose;
      else trail.push(pose);
    }
    // Keep one sample before the velocity window for interpolation.
    while(trail.length>2 && event.timeStamp-trail[1].time>cardWindow) trail.shift();
  }

  // Classify once at the first movement outside tap slop. A swipe remains
  // a pan even when it slows or the finger pauses over the same card.
  function panOnCard(event,downTime) {
    return event.pointerType==='touch' && event.timeStamp-downTime<cardHoldDelay;
  }
  // One press policy for printed and personal cards. Tool hits bypass it.
  class CardPress {
    static height = 38;
    static rise(progress){return this.height * (1-(1-progress)**3);}
    static threshold(event){return window.NomadA08?.sheetThreshold(event) ?? (event.pointerType==='touch'?11:7);}
    constructor(event,onHold){
      this.start=event.timeStamp;
      if(event.pointerType==='touch')this.timer=setTimeout(()=>{
        this.held=true;
        onHold();
      },cardHoldDelay);
    }
    pan(event){return !this.held && panOnCard(event,this.start);}
    cancel(){if(this.timer!==undefined)clearTimeout(this.timer);}
  }
  // Capture can migrate during a touch without the contact ending. Only
  // reclaim a live contact. Real pointercancel and page suspension still end it.
  function recoverTouch(viewport,event){
    if(event.type!=='lostpointercapture'||event.pointerType!=='touch')return false;
    if(event.target!==viewport||viewport.hasPointerCapture(event.pointerId))return true;
    try{
      viewport.setPointerCapture(event.pointerId);
      return viewport.hasPointerCapture(event.pointerId);
    }catch{return false;}
  }
  window.NomadTableDragPose = { recoverTouch, CardPress, cardHoldDelay, panOnCard, create, holdFlex, releaseFlex, sampleFlex, releaseVelocity, cardVelocity, cardSamples };
})();
