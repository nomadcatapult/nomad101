'use strict';
// A fold may finish while the contact is still down. The sheet and its
// corner can disappear during the animation, so the stable viewport owns
// the remaining contact. This runs before tools and camera listeners.
window.NomadSheetTouch=(()=>{
  let grip,click;
  const draining=new Set();
  const joined=new WeakMap();
  const reset=()=>{grip=click=undefined;draining.clear();};
  const eat=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  function swallow(id){
    draining.add(id);
    // A browser may already have invalidated capture on pointercancel.
    try{document.getElementById('table-viewport')?.setPointerCapture(id);}
    catch(error){if(error.name!=='NotFoundError')throw error;}
  }
  function input(e){
    if(e.type==='click'){
      if(click && e.detail && performance.now()<click.until &&
        (click.id===e.pointerId || (e.sourceCapabilities?.firesTouchEvents && Math.hypot(e.clientX-click.x,e.clientY-click.y)<16))){
        click=undefined;eat(e);
      }
      return;
    }
    const id=e.pointerId;
    if(e.type==='pointerdown')click=undefined;
    if(e.pointerType!=='touch')return;
    if(e.type==='pointerdown'){
      if(e.isPrimary)draining.clear(); // a fresh stream, including reused WebKit IDs
      if(draining.size)swallow(id);
      else if(grip && grip.id!==id){
        const held=grip;
        grip=undefined;
        held.cancel();
        joined.set(e,{id:held.id,point:held.point});
      }
    }
    if(draining.has(id)){
      if(e.type==='pointercancel'||e.type==='pointerup'){
        draining.delete(id);
        if(e.type==='pointerup')click={id,x:e.clientX,y:e.clientY,until:performance.now()+500};
      }
      eat(e);return;
    }
    if(grip?.id===id && e.type==='pointermove')grip.point={x:e.clientX,y:e.clientY};
  }
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','click'])
    window.addEventListener(type,input,{capture:true,passive:false});
  for(const type of ['blur','pagehide'])window.addEventListener(type,reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
  return {
    begin(e,cancel){grip={id:e.pointerId,point:{x:e.clientX,y:e.clientY},cancel};},
    end(id){if(grip?.id===id)grip=undefined;},
    joining:e=>joined.get(e),swallow,
  };
})();

// Register before article selection and table gestures. No renderer in flat mode.
for (const type of ['pointerdown','pointermove','pointerup','pointercancel','click','blur']) {
  window.addEventListener(type,event=>window.NomadSceneTools?.input(event),{capture:true});
}

// Outside handles must claim their visible mesh before a click clears the paper selection.
window.addEventListener('pointerdown',e=>{
  if(document.querySelector('.table-paper[data-habitat]'))
    window.dispatchEvent(new CustomEvent('nomad-habitat-press',{detail:e}));
},{capture:true});
