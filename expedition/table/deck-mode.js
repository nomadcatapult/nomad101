import {acrossHatch,fitsHatch,hatchFall,HATCH_OFFSET,HATCH_WIDTH,HATCH_LENGTH} from './deck-drive.js?v=195';

// The placement record owns card identity and the persistent order.
export function createDeck(ctx, {preview = false} = {}) {
    const {placements,cards,tableSurfaces,paperFootprints,noteBounds,plantBounds,space,collectionBook,
      cardDepth,cardPrintData,framing,visibleFrame,camera,openingSceneBusy,viewport,scenePoint,
      drawCards,motion,readyMeshes,addCard,announceStatus,toolbox,locale}=ctx;
    const physics=window.NomadTablePhysics;
    const spare=placements.snapshot().pockets.filter(id=>id && (!preview || !placements.location(id)?.userStored));
    const stackOffsets = [
      [0,0,-.4], [3,-2,1.1], [-4,4,-1.6], [2,3,.4], [-2,-3,1.7],
      [4,0,-1.3], [-3,-4,.9], [1,2,-.7], [-1,4,1.3], [2,-3,-.9],
    ];
    const order=preview ? spare.slice(0,stackOffsets.length) : undefined;
    const available=()=>(order ?? placements.deckOrder()).filter(id=>
      id!==intake?.id && !intake?.batch?.has(id) && placements.location(id)?.kind==='pocket' && !cards.some(c=>c.id===id));
    const layers = ids => ids.slice(0, preview ? stackOffsets.length : 6);
    const base = preview ? 0 : 2;
    const platform = count => base + (preview ? 0 : Math.max(0,9-count)*cardDepth);
    const height = ids => platform(ids.length) + layers(ids).length * cardDepth;
    const bounds=p=>({x:p.x-105,y:p.y-160,width:210,height:320});
    const drive=()=>ctx.tableRenderer?.deckDrive;
    const obstacles=()=>[...tableSurfaces(paperFootprints()).filter(r=>!r.deck),
      ...(ctx.woodNotes?.loads?.()??[]).map(noteBounds),...(window.NomadPersonal?.loads?.()??[]).map(noteBounds),
      ...ctx.plantedLayout.map(plantBounds),...space.blocks().map(window.NomadSpace.blockRect)].filter(Boolean);
    const clear=(p,rects)=>!cards.some(c=>physics.overlaps({...p,angle:0},c)) && !rects.some(r=>physics.overlapsRect({...p,angle:0},r));
    const rects=obstacles();
    let home=preview ? undefined : ctx.home,active,intake,animating=false,stackLift;
    const deskDraws=new Set();
    let reportedTop,reportedCount;
    for(let i=0;preview && i<12 && !home;i++) {
      const p={x:-1090-i*360,y:-155};
      if([-240,0,240,460].every(dx=>clear({x:p.x+dx,y:p.y},rects))) home=p;
    }
    if(!home || (preview && !order.length)) return;
    const chute={x:home.x+HATCH_OFFSET,y:home.y,angle:0,z:0,tiltX:0,tiltY:0};
    const hatchTop=9,hatchHalfWidth=HATCH_WIDTH/2,hatchHalfLength=HATCH_LENGTH/2;
    const slotById=new Map();
    const initial=available(), initialLayers=layers(initial).length;
    for(const [index,id] of initial.entries()) {
      slotById.set(id,index<initialLayers ? initialLayers-index-1 : index%stackOffsets.length);
    }
    function layerPose(id,level,count) {
      if(id!==undefined && !slotById.has(id))slotById.set(id,(slotById.size+2)%stackOffsets.length);
      const [x,y,angle]=stackOffsets[slotById.get(id) ?? 0];
      return {x:home.x+x,y:home.y+y,angle,z:platform(count)+(level+1)*cardDepth,tiltX:0,tiltY:0};
    }
    const poseKeys=['x','y','z','angle','tiltX','tiltY'];
    const mixPose=(from,to,amount)=>Object.fromEntries(poseKeys.map(key=>[key,
      from[key]+(to[key]-from[key])*amount]));
    const topPose=ids=>layerPose(ids[0],layers(ids).length-1,ids.length);
    function restingStack(ids) {
      const visibleIds=layers(ids);
      return {lift:platform(ids.length), poses:new Map(visibleIds.map((id,index)=>
        [id,layerPose(id,visibleIds.length-index-1,ids.length)]))};
    }
    const stackTop=stack=>Math.max(stack.lift,...[...stack.poses.values()].map(pose=>pose.z));
    function liftedStack() {
      if(!stackLift)return;
      const {from,to}=stackLift;
      const amount=stackLift.amount;
      const lift=from.lift+(to.lift-from.lift)*amount;
      const poses=new Map();
      for(const id of new Set([...from.poses.keys(),...to.poses.keys()])) {
        const start=from.poses.get(id),end=to.poses.get(id);
        const pose=mixPose(start ?? {...end,z:from.lift},end ?? {...start,z:to.lift},amount);
        // A newly exposed layer must emerge through the moving platform.
        if((start && end) || pose.z>lift)poses.set(id,pose);
      }
      return {lift,poses};
    }
    function startLift(ids,removed) {
      const from=liftedStack() ?? restingStack(ids);
      from.poses.delete(removed);
      const remaining=ids.filter(id=>id!==removed);
      const to=restingStack(remaining);
      const first=remaining[0];
      const rise=first ? Math.max(0,from.poses.get(first).z+cardDepth-to.poses.get(first).z) : 0;
      to.lift+=rise;
      for(const pose of to.poses.values())pose.z+=rise;
      stackLift={from,to,amount:0};
      const transition=stackLift,a=active;
      if(a.command)return;
      const begin=performance.now();
      function tick(now) {
        if(stackLift!==transition || active!==a || animating)return;
        const u=motion.matches ? 1 : Math.min(1,(now-begin)/145);
        transition.amount=u*u*(3-2*u);
        updateGrip(a,a.point ?? a.start);
        drawCards();
        if(u<1)transition.frame=requestAnimationFrame(tick);
      }
      if(motion.matches)tick(begin);
      else transition.frame=requestAnimationFrame(tick);
    }
    function settleLift(ids,from=liftedStack()) {
      if(!from)return;
      if(motion.matches){stackLift=undefined;return;}
      const transition=stackLift={from,to:restingStack(ids),amount:0};
      const begin=performance.now();
      function tick(now) {
        if(stackLift!==transition)return;
        const u=Math.min(1,(now-begin)/180);
        transition.amount=u*u*(3-2*u);
        if(u<1)requestAnimationFrame(tick);
        else stackLift=undefined;
        drawCards();
      }
      requestAnimationFrame(tick);
    }
    function contains(p,pose,width=95,length=152) {
      const angle=pose.angle*Math.PI/180;
      const x=p.x-pose.x,y=p.y-pose.y;
      return Math.abs(x*Math.cos(angle)+y*Math.sin(angle))<=width &&
        Math.abs(y*Math.cos(angle)-x*Math.sin(angle))<=length;
    }
    const visible=()=>ctx.tableRenderer && (!preview || !collectionBook.open && !collectionBook.snapshot.animating && !ctx.bookBatch);
    const instruction=()=>({
      ru:'Потяните карту на стол или положите её на люк слева',
      en:'Drag the card onto the table or place it over the hatch on the left',
      id:'Seret kartu ke meja atau letakkan di atas pintu di kiri',
      es:'Arrastra la ficha a la mesa o colócala sobre la trampilla de la izquierda'
    }[locale.current().primary]);
    let hintTimeout;
    function clearHint(){
      clearTimeout(hintTimeout);
      hintTimeout=undefined;
      delete toolbox.dataset.deckHint;
    }
    function hint(show){
      if(show){
        clearTimeout(hintTimeout);
        hintTimeout=undefined;
        const text=instruction();
        if(toolbox.dataset.deckHint!==text)toolbox.dataset.deckHint=text;
      } else if(hintTimeout===undefined && toolbox.dataset.deckHint) {
        clearHint();
      }
    }
    function surfaces(){
      const ids=available();
      if(!visible() || (!ids.length && !base))return [];
      const current=active?.fromLayers ?? ids;
      const held=active && layers(current)[0]===active.id && Math.hypot(active.x-home.x,active.y-home.y)>10;
      const currentHeight=height(current)-(held ? cardDepth : 0);
      const lifted=liftedStack();
      const elevation=lifted ? Math.max(stackTop(lifted),active && !held ? active.z : 0)
        : currentHeight;
      const supports=[{...bounds(home),deck:true,elevation,bottom:0}];
      if(!preview && drive()) supports.push({x:chute.x-hatchHalfWidth,y:chute.y-hatchHalfLength,
        width:2*hatchHalfWidth,height:2*hatchHalfLength,deck:true,elevation:hatchTop,bottom:0});
      return supports;
    }
    // Re-evaluate the whole load after contact resolution, irrespective of
    // which card was moved. Never mutate the desk while it is being drawn.
    let checkingLoad=false;
    function settledLoad(){
      if(!ctx.receiveLoad || active || intake || controller.signal.aborted || !visible())return;
      const group=[];
      for(const c of cards){
        if(!acrossHatch(home,{x:c.x,y:c.y,angle:c.angle,halfX:95,halfY:152}))continue;
        if(!fitsHatch(c,chute) || !ctx.canReturn(c) || !ctx.resting(c))return;
        group.push(c);
      }
      if(!group.length || ctx.hatchBlocked(new Set(group)))return;
      return group.sort((a,b)=>b.z-a.z);
    }
    function updateMechanism(mechanism,count,highlighted,lift){
      let blocked=Boolean(ctx.hatchBlocked?.());
      if(blocked && !mechanism.state?.owner && settledLoad()){
        blocked=false;
        if(!checkingLoad){
          checkingLoad=true;
          queueMicrotask(()=>{
            try{
              const group=settledLoad();
              if(group)ctx.receiveLoad(group);
            }finally{checkingLoad=false;}
          });
        }
      }
      mechanism.stack(home,count,highlighted,blocked,lift);
    }
    function render(models) {
      if(!visible())return;
      const all=available();
      if (all[0]!==reportedTop || all.length!==reportedCount) {
        reportedTop=all[0];
        reportedCount=all.length;
        ctx.changed?.(all);
      }
      const current=active?.fromLayers ?? all;
      const ids=layers(current);
      const highlighted=ctx.dropTarget?.() || false;
      const mechanism=!preview && drive();
      const lifted=liftedStack();
      const lift=lifted?.lift ?? platform(current.length);
      if(mechanism) updateMechanism(mechanism,all.length,highlighted,lift);
      else if (base) models.push({id:'nomad-deck-base',title:ctx.title(),category:'material',
        x:home.x,y:home.y,angle:0,depth:lift,elevation:lift,scale:1.09,
        deckBase:true,dropTarget:highlighted==='top',selected:false});
      const transitioning=new Set([...(active ? [active.id] : []),...(lifted ? lifted.poses.keys() : ids)]);
      if(intake && !intake.hidden) {
        const {id,x,y,z,angle,tiltX,tiltY}=intake;
        if(intake.batch)for(const [key,offset] of intake.batch){
          const level=z+offset.z;
          models.push({id:key,...cardPrintData(key),x:x+offset.x,y:y+offset.y,angle:angle+offset.angle,
            tiltX,tiltY,depth:cardDepth,bottom:level-cardDepth,elevation:level,scale:1,held:true,dynamic:true,
            selected:false,deckShaft:level<hatchTop,dim:false});
        }
        models.push({id,...cardPrintData(id),x,y,angle,tiltX,tiltY,depth:cardDepth,bottom:z-cardDepth,
          elevation:z,scale:1,held:true,dynamic:true,selected:false,deckShaft:z<hatchTop,dim:false});
      }
      let first=true;
      transitioning.forEach(id=>{
        const held=active?.id===id;
        const pose=held ? active : lifted?.poses.get(id) ?? layerPose(id,ids.length-ids.indexOf(id)-1,current.length);
        models.push({id,...cardPrintData(id),x:pose.x,y:pose.y,angle:pose.angle,
          tiltX:pose.tiltX,tiltY:pose.tiltY,depth:cardDepth,bottom:pose.z-cardDepth,elevation:pose.z,
          scale:1,held,dynamic:held || Boolean(lifted),selected:false,
          dropTarget:highlighted==='top' && first,dim:false});
        first=false;
      });
    }
    function focus(){
      if(!visible())return;
      framing.leave();
      const frame=visibleFrame();
      if(frame.width<500 && frame.height>540) frame.y+=Math.min(145,frame.height*.21);
      camera.fly(camera.fit({x:chute.x-hatchHalfWidth-12,y:home.y-199,
        width:383-HATCH_OFFSET+hatchHalfWidth,height:398},frame,1.35,
        {zoomTilt:0,side:0,manualPitch:0,azimuth:0,roll:0}),0,false);
      hint(true);
    }
    function blocked(){
      for(const card of deskDraws)if(!cards.includes(card))deskDraws.delete(card);
      return !visible() || openingSceneBusy(deskDraws) || camera.terrainSurface;
    }
    function exposed(start,z,exclude) {
      const sight=window.NomadWorldSupport.pick(start,camera,obstacles().map(rect=>({rect})));
      return sight.z<=z && !ctx.covered?.(start,z,exclude);
    }
    function canReceive(card,start,landing=card) {
      if(preview || active || stackLift || !visible() || camera.terrainSurface || !start || !ctx.canReturn(card)) return false;
      const pHatch=camera.toWorld(start,hatchTop);
      if(fitsHatch(landing,chute) && !ctx.hatchBlocked?.(card) && exposed(start,hatchTop,card))return 'bottom';
      const pose=topPose(available()),p=camera.toWorld(start,pose.z);
      if(contains(p,pose) && Math.abs(card.x-home.x)<145 &&
          Math.abs(card.y-home.y)<200 && exposed(start,pose.z,card))return 'top';
      return (contains(pHatch,chute,hatchHalfWidth,hatchHalfLength) ||
        acrossHatch(home,{...landing,halfX:95,halfY:152})) && 'hatch-edge';
    }
    function hit(e){
      if(!viewport.contains(e.target) || e.target.closest('button,a,input,dialog,[data-card],[data-board-interactive],.world-object-contour,.table-paper') || !visible())return;
      const ids=available(),id=ids[0];
      if(!id)return;
      const pose=liftedStack()?.poses.get(id) ?? topPose(ids), {z}=pose;
      const start=scenePoint(e),p=camera.toWorld(start,z);
      if(!contains(p,pose) || blocked())return;
      if(!exposed(start,z) || ctx.ownsInput?.(start,e) || window.NomadSceneTools?.toolAt?.(start.x,start.y))return;
      return {id,pose,start,p};
    }
    function down(e){
      if(active || e.button!==0 || !e.isPrimary || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey)return;
      const target=hit(e);
      hint(!!target);
      if(!target)return;
      const {id,pose,start,p}=target;
      const {z}=pose;
      e.preventDefault();e.stopImmediatePropagation();
      viewport.setPointerCapture(e.pointerId);
      const width=Math.hypot(...['x','y'].map(k=>camera.toScreen({...home,x:home.x+95},z)[k]-camera.toScreen({...home,x:home.x-95},z)[k]));
      active={...pose,id,pointer:e.pointerId,start,trail:[{...start,time:e.timeStamp}],offset:{x:pose.x-p.x,y:pose.y-p.y},
        threshold:width/2,clearance:ctx.clearance?.(pose),dx:0,dy:0,startZ:z};
      startLift(available(),id);
    }
    function move(e){
      const a=active;
      if(!a){hint(!e.buttons && e.pointerType!=='touch' && !!hit(e));return;}
      if(animating || a.pointer!==e.pointerId)return;
      e.stopImmediatePropagation();e.preventDefault();
      if(e.type==='pointermove')window.NomadTableDragPose?.cardSamples(a.trail,e,scenePoint);
      const point=scenePoint(e);
      a.point=point;
      a.dx=point.x-a.start.x;a.dy=point.y-a.start.y;
      updateGrip(a,point);
      drawCards();
    }
    function updateGrip(a,point) {
      const distance=Math.hypot(a.dx,a.dy);
      const stack=liftedStack();
      const topZ=Math.max(a.startZ,stackTop(stack)+cardDepth);
      // Keep air under a gripped card even directly above its original slot.
      // Only release can finish the landing and unlock the elevator.
      const z=topZ+Math.max(8*stackLift.amount,Math.min(28,distance*.9));
      const atHeight=z=>{
        const p=camera.toWorld(point,z);
        return {x:p.x+a.offset.x,y:p.y+a.offset.y,z,angle:a.angle};
      };
      Object.assign(a,a.clearance ? a.clearance(atHeight,topZ,z) : atHeight(z));
    }
    function glide(a,end,ms,then,ease=u=>u*u*(3-2*u)) {
      const begin=performance.now(),from={...a};
      function tick(now){
        if(active!==a && intake!==a)return;
        const u=motion.matches?1:Math.min(1,(now-begin)/ms);
        const progress=ease(u);
        for(const k of Object.keys(end))a[k]=from[k]+(end[k]-from[k])*progress;
        if(a.mechanism)a.mechanism.phase(a.open,a.push,a.jam);
        if(u<1){drawCards();requestAnimationFrame(tick);}else then();
      }
      requestAnimationFrame(tick);
    }
    function beginHatch() {
      if(intake)return false;
      if(preview)return true;
      const mechanism=drive();
      return !mechanism || mechanism.begin('card');
    }
    function throughHatch(a) {
      // The chute owns its card independently. Never finish a later pointer gesture here.
      intake=a;
      active=undefined;
      animating=false;
      Object.assign(a,{open:0,push:0,mechanism:!preview && drive()});
      const {x,y}=a.landing ?? a;
      settleLift(available());
      drawCards();
      const lift=()=>{
        a.hidden=true;
        glide(a,{push:1},290,()=>{
          const from=liftedStack() ?? restingStack(available());
          intake=undefined;
          if(!active)settleLift(available(),from);
          a.mechanism?.end('card');
          drawCards();
          ctx.changed?.(available());
        });
      };
      const close=()=>glide(a,{open:0},180,lift);
      const sample=hatchFall({x,y,angle:a.angle},chute,cardDepth,hatchTop);
      const fall=()=>glide(a,{},345,close,u=>{
        Object.assign(a,sample(u));
        return u;
      });
      const open=()=>glide(a,{open:1},160,fall,u=>u**4);
      const landed=()=>{
        a.mechanism?.landed?.();
        glide(a,{},500,open);
      };
      if(a.resting)landed();
      else glide(a,{x,y,z:hatchTop+cardDepth,tiltX:0,tiltY:0},145,landed);
    }
    function acceptGroup(group,point,store){
      if(preview || active || intake || !visible() || !group.length)return false;
      const baseCard=group.at(-1);
      const landing=point ? camera.toWorld(point,hatchTop+cardDepth) : {x:baseCard.x,y:baseCard.y};
      const {x,y,angle,id}=baseCard;
      const batch=new Map();
      for(const [i,c] of group.entries()){
        if(!fitsHatch({x:landing.x+c.x-x,y:landing.y+c.y-y,angle:c.angle},chute))return false;
        if(c!==baseCard)batch.set(c.id,{x:c.x-x,y:c.y-y,angle:c.angle-angle,z:cardDepth*(group.length-1-i)});
      }
      if(ctx.hatchBlocked?.(new Set(group)) || !beginHatch())return false;
      if(!store()){drive()?.end('card');return false;}
      throughHatch({id,x,y,angle,z:point ? baseCard.landing.elevation : hatchTop+cardDepth,tiltX:0,tiltY:0,landing,batch,resting:!point});
      return true;
    }
    function animateReturn(id,from,position='top') {
      const ids=available();
      if(active)return;
      if(position==='bottom' && ids.at(-1)===id) {
        throughHatch({...from,id});
        return;
      }
      if (ids[0]!==id || motion.matches) return;
      const stack=restingStack(ids.slice(1));
      const target={...topPose(ids),z:stackTop(stack)+cardDepth};
      const angleDelta=((from.angle-target.angle)%360+540)%360-180;
      const start={...from,angle:target.angle+angleDelta};
      const a=active={...start,id,fromLayers:ids.slice(1)};
      animating=true;
      const begin=performance.now();
      const arc=Math.max(18,target.z-start.z+16);
      function tick(now) {
        if(active!==a)return;
        const u=motion.matches?1:Math.min(1,(now-begin)/340);
        const blend=u*u*(3-2*u);
        Object.assign(a,mixPose(start,target,blend));
        a.z+=arc*4*blend*(1-blend);
        if(u<1){drawCards();requestAnimationFrame(tick);}
        else {
          settleLift(ids,{...stack,poses:new Map([[id,target],...stack.poses])});
          finish();
        }
      }
      requestAnimationFrame(tick);
    }
    function finish(){
      active=undefined;
      animating=false;
      drawCards();
      ctx.changed?.(available());
    }
    function release(cancel,event){
      const a=active;
      if(!a || animating)return;
      animating=true;
      if(stackLift?.frame!==undefined)cancelAnimationFrame(stackLift.frame);
      if(toolbox.dataset.deckHint){
        clearTimeout(hintTimeout);
        hintTimeout=setTimeout(clearHint,900);
      }
      if(a.pointer != null && viewport.hasPointerCapture(a.pointer))viewport.releasePointerCapture(a.pointer);
      const ids=available();
      const take=!cancel && !blocked() && ids[0]===a.id && Math.hypot(a.dx,a.dy)>=a.threshold;
      const point=event && scenePoint(event);
      // Project the original grip onto the closed lid, just as for a desk drop.
      // No part of the release path aims at the centre of the aperture.
      const hit=point && camera.toWorld(point,hatchTop+cardDepth);
      const landing=hit ? {x:hit.x+a.offset.x,y:hit.y+a.offset.y,angle:a.angle} : {x:a.x,y:a.y,angle:a.angle};
      const hatchEdge=acrossHatch(home,{...landing,halfX:95,halfY:152});
      if(take && fitsHatch(landing,chute) && !ctx.hatchBlocked?.() &&
          (!point || exposed(point,hatchTop)) && beginHatch()) {
        a.landing=landing;
        if(preview)order.push(order.splice(order.indexOf(a.id),1)[0]);
        else placements.rotateDeck(a.id);
        throughHatch(a);
        return;
      }
      if(take && !(a.command && a.dx<0) &&
          placements.take(a.id,[a.x,a.y,a.angle,ctx.highest+1],{deckTop:!preview}).ok){
        const velocity=!hatchEdge && !preview && ctx.throwCard && !motion.matches && event &&
          window.NomadTableSettings?.contactsEnabled()!==false &&
          window.NomadTableDragPose?.cardVelocity(a.trail,point,event.timeStamp,p=>camera.toWorld(p,a.z));
        const pose={x:a.x,y:a.y,z:a.z,angle:a.angle,tiltX:a.tiltX,tiltY:a.tiltY,point,offset:a.offset,hatchEdge};
        active=undefined;
        animating=false;
        settleLift(ids.slice(1));
        if(ctx.tableRenderer.cardPrint(a.id)) readyMeshes.add(a.id);
        const card=addCard(a.id,a.x,a.y);
        if(card) {
          deskDraws.add(card);
          card.angle=a.angle;
          if(velocity) ctx.throwCard(card,velocity,a.z-cardDepth,pose);
          else ctx.landCard?.(card,pose);
        }
        ctx.placed?.();
        collectionBook.refresh();
        announceStatus();
        drawCards();
        ctx.changed?.(available());
        return;
      }
      if(a.command || !ids.length){
        settleLift(ids);
        finish();
      } else {
        const stack=liftedStack();
        const target=topPose(ids);
        target.z=stackTop(stack)+cardDepth;
        glide(a,target,145,()=>{
          const from={...stack,poses:new Map([[a.id,target],...stack.poses])};
          settleLift(ids,from);
          finish();
        });
      }
    }
    function up(e){
      if(!active || animating || active.pointer!==e.pointerId)return;
      if(window.NomadTableDragPose?.recoverTouch?.(viewport,e))return;
      if(e.type==='pointerup')move(e);
      e.stopImmediatePropagation();release(e.type!=='pointerup',e);
    }
    const controller=new AbortController();
    const capture={capture:true,signal:controller.signal};
    window.addEventListener('pointerdown',down,capture);
    window.addEventListener('pointermove',move,capture);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,up,capture);
    window.addEventListener('blur',()=>{release(true);clearHint();},capture);
    window.addEventListener('wheel',()=>{if(!active)hint(false);},{...capture,passive:true});
    function withinViewport(screen) {
      const rect=viewport.getBoundingClientRect();
      return screen.x>=rect.left && screen.x<=rect.right && screen.y>=rect.top && screen.y<=rect.bottom;
    }
    function command(direction) {
      const ids = available();
      if (!ids.length || (direction<0 && ids.length<2) || active || blocked()) return false;
      const pose=liftedStack()?.poses.get(ids[0]) ?? topPose(ids);
      const screen=camera.toScreen(pose,pose.z);
      if(!withinViewport(screen) || !exposed(screen,pose.z)) return false;
      const target=direction<0 ? chute : [211,444,666,888].flatMap(dx=>
        [0,330,-330,660,-660].map(dy=>({x:home.x+dx,y:home.y+dy}))).find(p=>clear(p,obstacles()));
      if(!target || direction<0 && !fitsHatch({...pose,x:target.x,y:target.y},chute))return false;
      active = {...pose,x:target.x,y:target.y,id:ids[0],dx:direction,dy:0,threshold:1,command:true};
      startLift(ids,ids[0]);
      release(false);
      return true;
    }
    window.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const editing = e.target.closest?.('dialog, input, select, textarea, [contenteditable]');
      if (editing) return;
      if (e.key === 'Escape' && active && !animating) {
        e.preventDefault();
        e.stopImmediatePropagation();
        release(true);
      } else if (!preview && ctx.controls?.contains(e.target) && !e.repeat && ['ArrowLeft', 'ArrowRight'].includes(e.key)
          && command(e.key === 'ArrowLeft' ? -1 : 1)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },capture);
    const raf=preview ? requestAnimationFrame(focus) : undefined;
    ctx.changed?.(available());
    return {render,surfaces,acceptGroup,canReceive,beginHatch,animateReturn,focus,command,dispose(){
      if(raf!==undefined)cancelAnimationFrame(raf);
      controller.abort();
      clearHint();
      const held = active;
      active=undefined;
      stackLift=undefined;
      deskDraws.clear();
      intake?.mechanism?.end('card');
      intake=undefined;
      if (held?.pointer != null && viewport.hasPointerCapture(held.pointer)) viewport.releasePointerCapture(held.pointer);
    }};
  }
