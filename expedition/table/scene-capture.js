'use strict';
// Register before article selection and table gestures. No renderer in flat mode.
for (const type of ['pointerdown','pointermove','pointerup','pointercancel','click','blur']) {
  window.addEventListener(type,event=>window.NomadSceneTools?.input(event),{capture:true});
}

// Outside handles must claim their visible mesh before a click clears the paper selection.
window.addEventListener('pointerdown',e=>{
  if(document.querySelector('.table-paper[data-habitat]'))
    window.dispatchEvent(new CustomEvent('nomad-habitat-press',{detail:e}));
},{capture:true});
