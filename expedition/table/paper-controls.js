(() => {
  'use strict';
  const edges = {
    left:{dx:-1,dy:0,along:'y'}, right:{dx:1,dy:0,along:'y'},
    top:{dx:0,dy:-1,along:'x'}, down:{dx:0,dy:1,along:'x'},
  };
  const strings = {
    ru:['Передвинуть лист','Вытащить следующий лист','слева','справа','сверху','снизу'],
    en:['Move sheet','Pull out the next sheet','from the left','from the right','from the top','from the bottom'],
    id:['Pindahkan lembar','Tarik lembar berikutnya','dari kiri','dari kanan','dari atas','dari bawah'],
    es:['Mover hoja','Sacar la siguiente hoja','por la izquierda','por la derecha','por arriba','por abajo'],
  };
  const sides=Object.keys(edges);
  const gap=4;

  function nextTo(anchor,sheet,side,overshoot=0) {
    const {dx,dy}=edges[side];
    const x=anchor.x+(anchor.width-sheet.width)/2+dx*((anchor.width+sheet.width)/2+gap+overshoot);
    const y=anchor.y+(anchor.height-sheet.height)/2+dy*((anchor.height+sheet.height)/2+gap+overshoot);
    return {...sheet,x,y};
  }

  function snap(rect,anchors) {
    let best;
    for(const anchor of anchors) for(const side of sides) {
      const edge=edges[side];
      const pose=nextTo(anchor.rect,rect,side);
      const along=edge.along, span=along==='x'?'width':'height';
      const normal=along==='x'?'y':'x';
      const across=Math.abs(rect[normal]-pose[normal]);
      // Snap the opposing boundaries. Keep the user's position along the edge.
      const shared=Math.min(rect[along]+rect[span],anchor.rect[along]+anchor.rect[span])-Math.max(rect[along],anchor.rect[along]);
      if(across>20 || shared<Math.min(64,.45*Math.min(rect[span],anchor.rect[span]))) continue;
      if(Math.abs((rect.elevation??0)-(anchor.rect.elevation??0))>10 || best && across>=best.distance) continue;
      best={pose:{...rect,[normal]:pose[normal]},parent:anchor.id,side,distance:across};
    }
    return best;
  }

  function rail(leaf,locale,{pull,axis,enabled,covered}) {
    const labels=strings[locale]??strings.ru;
    const controls=sides.map((side,index)=>{
      const tab=document.createElement('button');
      tab.type='button';
      tab.dataset.a08Edge=side;
      tab.dataset.boardInteractive='';
      tab.setAttribute('aria-label',`${labels[1]} ${labels[index+2]}`);
      const paper=document.createElement('span');
      paper.setAttribute('aria-hidden','true');
      tab.append(paper);
      leaf.append(tab);
      let start;
      const reset=()=>{start=undefined;tab.style.removeProperty('--tab-pull');};
      function reach(event) {
        const dx=event.clientX-start.x,dy=event.clientY-start.y;
        return [dx*start.axis.x+dy*start.axis.y,Math.abs(dx*start.axis.y-dy*start.axis.x)];
      }
      tab.addEventListener('pointerdown',event=>{
        if(event.button!==0 || start || !enabled() || covered?.(event)) return;
        if (event.pointerType !== 'touch') event.stopPropagation();
        event.preventDefault();
        start={id:event.pointerId,x:event.clientX,y:event.clientY,axis:axis(side)};
        tab.setPointerCapture(event.pointerId);
      });
      tab.addEventListener('pointermove',event=>{
        if(event.pointerId!==start?.id) return;
        const [forward]=reach(event);
        tab.style.setProperty('--tab-pull',`${Math.max(0,Math.min(9,forward*.45))}px`);
      });
      tab.addEventListener('pointerup',event=>{
        if(event.pointerId!==start?.id) return;
        const [forward,cross]=reach(event);
        reset();
        if(forward>=9 && forward>cross && enabled()) pull(side,false);
      });
      tab.addEventListener('pointercancel',reset);
      tab.addEventListener('lostpointercapture',reset);
      tab.addEventListener('click',event=>{
        if(event.detail===0 && enabled()) pull(side,true);
      });
      return tab;
    });
    return {
      hide(hidden){for(const tab of controls) tab.hidden=hidden;},
      focus(side){controls[sides.indexOf(side)]?.focus({preventScroll:true});},
      dispose(){for(const tab of controls) tab.remove();},
    };
  }

  globalThis.NomadA08={edges,sides,strings,nextTo,snap,rail,depth:1.7};
})();
