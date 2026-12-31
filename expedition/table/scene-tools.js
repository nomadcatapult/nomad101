import {createTopics} from './scene-topics.js?v=194';
import {createPatch} from './scene-patch.js?v=130d';
import {createToolPicker} from './scene-pick.js?v=155a';

export function createSceneTools({THREE,scene,view,camera,viewport,cards,toolSupports,invalidate,nextFrame,getPapers,sheetMesh,syncInk,resumeToolTouch}) {
  const getSheet=source=>getPapers().find(sheet=>sheet.ink?.contains(source) ||
    sheet.ink?.parentElement===source || source.closest?.('.table-paper,.world-growth-page')===sheet.ink?.parentElement);
  function anchor(source) {
    const r=source.getBoundingClientRect(), rect=viewport.getBoundingClientRect();
    const mid={x:r.left+r.width/2-rect.left,y:r.top+r.height/2-rect.top};
    const sheet=getSheet(source);
    const z=sheet?.elevation ?? (parseFloat(source.closest('.table-paper,.world-growth-page')?.style.getPropertyValue('--paper-elevation'))||0);
    let point=camera.toWorld(mid,z);
    if (!sheet) return {...point,z};
    const {x,y,slopeX=0,slopeY=0}=sheet.sheetBounds;
    const next=camera.toWorld(mid,z+1);
    const denom=1-(next.x-point.x)*slopeX-(next.y-point.y)*slopeY;
    const rise=Math.abs(denom)<1e-6?0:((point.x-x)*slopeX+(point.y-y)*slopeY)/denom;
    return {...camera.toWorld(mid,z+rise),z:z+rise};
  }
  // Sample the support once when the index opens. Objects placed later
  // must be able to cover it. Never re-sort the pile from a screen-space hit.
  function supportHeight({left,right,top,bottom}) {
    let height=0;
    const overlaps=b=>b.right>left && b.left<right && b.bottom>top && b.top<bottom;
    for(const surface of toolSupports()){
      if(!overlaps(surface.bounds))continue;
      for(const p of surface.points){
        const z=surface.heightAt(p);
        if(Number.isFinite(z))height=Math.max(height,z);
      }
    }
    const box=new THREE.Box3();
    for(const {model,pivot} of cards.values()) if(pivot?.visible && model?.board.visible) {
      box.setFromObject(model.board);
      if(overlaps({left:box.min.x,right:box.max.x,top:-box.max.y,bottom:-box.min.y}))height=Math.max(height,box.max.z);
    }
    return height;
  }
  const root=new THREE.Group();
  root.name='desk-tools';
  scene.add(root);
  const parts={};
  for(const [key,create] of [['topics',createTopics],['patch',createPatch]]) {
    const group=new THREE.Group();
    group.name=key;
    root.add(group);
    parts[key]=create({THREE,group,viewport,camera,invalidate,anchor,syncInk,getSheet,getPapers,sheetMesh,supportHeight});
  }
  const pick=createToolPicker({THREE,root,scene,view,viewport});
  let held, suppress, animating=false;
  let pointer,hoverFrame;
  function clearHover(){
    if(hoverFrame)cancelAnimationFrame(hoverFrame);
    hoverFrame=0;pointer=undefined;parts.topics.hover();
  }
  function readHover(){
    hoverFrame=0;
    if(!pointer || held)return;
    const {x,y}=pointer;
    const row=parts.topics.near(x,y);
    const target=row && (pick(x,y) || parts.topics.edgeAt(x,y,pick));
    parts.topics.hover(target?.hit,row,x,y);
  }
  viewport.addEventListener('pointerleave',clearHover);
  function stop(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function cancelPull(event){
    if(!held?.pull)return;
    if(event.type==='keydown' && event.key!=='Escape')return;
    if(event.type==='lostpointercapture' && (event.target!==viewport || event.pointerId!==held.id))return;
    held.pull.cancel();
    if(event.type==='keydown'){held.cancel=true;stop(event);}
    else held=undefined;
  }
  for(const type of ['keydown','lostpointercapture'])window.addEventListener(type,cancelPull,true);
  function input(event) {
    const {type,pointerId:id,clientX:x,clientY:y}=event;
    if (type==='blur') {if(event.target===window){held?.pull?.cancel();held=undefined;clearHover();}return;}
    if(type==='pointermove' && !held && event.pointerType!=='touch'){
      if(event.buttons || camera.terrainSurface || !viewport.contains(event.target) ||
        event.target.closest('.glass-panel,.terrain-editor,[data-panel-toggle],dialog')){clearHover();return;}
      pointer={x,y};
      if(!hoverFrame)hoverFrame=requestAnimationFrame(readHover);
      return;
    }
    if(type==='click') {
      if(suppress && event.isTrusted && event.detail && performance.now()<suppress.until &&
         Math.hypot(x-suppress.x,y-suppress.y)<14)stop(event);
      suppress=undefined;
      return;
    }
    if(type==='pointerdown') {
      suppress=undefined;
      if(held) {
        held.pull?.cancel();
        if(held.touch && event.pointerType==='touch' && viewport.contains(event.target)){
          resumeToolTouch({id:held.id,point:held.point});
          held=undefined;
        } else held.cancel=true;
        return;
      }
      if(event.button!==0 || event.altKey || !event.isPrimary || camera.terrainSurface ||
         !viewport.contains(event.target) || event.target.closest('.glass-panel,.terrain-editor,[data-panel-toggle],dialog'))return;
      const target=pick(x,y) || (event.pointerType==='touch' && parts.topics.edgeAt(x,y,pick));
      if(event.pointerType==='touch' || target?.key!=='topics')clearHover();
      if(target) {
        held={...target,x,y,id};
        held.pull=parts[target.key].begin?.(target.hit,event);
        viewport.setPointerCapture(id);
        stop(event);
      }
      for(const key of ['patch','topics']){
        const part=parts[key];
        if(target?.key!==key && part.outside?.(event)) {
          if(target)held.cancel=true;
          else {held={id,x,y,cancel:true};viewport.setPointerCapture(id);stop(event);}
          break;
        }
      }
      if(held && event.pointerType==='touch'){held.touch=true;held.point={x,y};}
      return;
    }
    if(!held || held.id!==id)return;
    if(held.touch)held.point={x,y};
    stop(event);
    if(!held.pull && Math.hypot(x-held.x,y-held.y)>10) held.cancel=true;
    if(type==='pointermove'){if(!held.cancel)held.pull?.move(event);return;}
    const start=held;
    held=undefined;
    if(type!=='pointerup'){start.pull?.cancel();return;}
    suppress={x,y,until:performance.now()+450};
    if(start.cancel){start.pull?.cancel();return;}
    const end=pick(x,y) || (start.touch && start.edge && parts.topics.edgeAt(x,y,pick));
    if(!start.touch)parts.topics.hover(end?.hit);
    if(start.pull){start.pull.finish(event,end?.hit.object===start.hit.object);return;}
    if(end?.key===start.key && end?.hit.object===start.hit.object && end.action===start.action)
      parts[start.key].activate(end.hit,event);
  }
  const api={...parts,input,toolAt:(x,y)=>pick(x,y)?.key,overTopic(x,y){
    const row=parts.topics.near(x,y);
    return !!row && (row.hovered || pick(x,y)?.key==='topics');
  }};
  if(window.NOMAD_BUILD?.channel==='preview' && new URLSearchParams(location.search).get('renderStats')==='1')
    Object.assign(api,{pick,root,view});
  window.NomadSceneTools=api;
  return {
    update(now) {
      const changed=parts.topics.update(now);
      const moving=Boolean(parts.patch.update(now)||changed);
      if(animating!==moving)invalidate();
      else if(moving)nextFrame();
      animating=moving;
    },
    dispose(){
      viewport.removeEventListener('pointerleave',clearHover);
      clearHover();
      for(const type of ['keydown','lostpointercapture'])window.removeEventListener(type,cancelPull,true);
      held?.pull?.cancel();
      held=undefined;
      if(window.NomadSceneTools===api)delete window.NomadSceneTools;
      for(const part of Object.values(parts))part.dispose();
      scene.remove(root);
      syncInk();
    }
  };
}
