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
  const gridStep=20;
  const fitGrid=(value,origin,grid)=>grid ? origin+Math.round((value-origin)/grid)*grid : value;
  const depth=1.7;
  const body=({x,y,width,height})=>({x:x+width/2,y:y+height/2,halfX:width/2,halfY:height/2,angle:0,depth});

  function nextTo(anchor,sheet,side,overshoot=0,grid) {
    const {dx,dy}=edges[side];
    const x=anchor.x+(anchor.width-sheet.width)/2+dx*((anchor.width+sheet.width)/2+gap+overshoot);
    const y=anchor.y+(anchor.height-sheet.height)/2+dy*((anchor.height+sheet.height)/2+gap+overshoot);
    return {...sheet,x:dy ? fitGrid(x,anchor.x,grid) : x,y:dx ? fitGrid(y,anchor.y,grid) : y};
  }

  function snap(rect,anchors,grid) {
    let best;
    for(const anchor of anchors) for(const side of sides) {
      const edge=edges[side];
      const pose=nextTo(anchor.rect,rect,side);
      const along=edge.along, span=along==='x'?'width':'height';
      const normal=along==='x'?'y':'x';
      const across=Math.abs(rect[normal]-pose[normal]);
      // Snap the opposing boundaries. Keep the user's position along the edge.
      const tangent=fitGrid(rect[along],anchor.rect[along],grid);
      const shared=Math.min(tangent+rect[span],anchor.rect[along]+anchor.rect[span])-Math.max(tangent,anchor.rect[along]);
      if(across>20 || shared<Math.min(64,.45*Math.min(rect[span],anchor.rect[span]))) continue;
      if(Math.abs((rect.elevation??0)-(anchor.rect.elevation??0))>10 || best && across>=best.distance) continue;
      best={pose:{...rect,[normal]:pose[normal],[along]:tangent},parent:anchor.id,side,distance:across};
    }
    return best;
  }

  function rail(leaf,locale,{pull,axis,enabled,covered,preview,choose,moduleGrid=false}) {
    const labels=strings[locale]??strings.ru;
    const controls=sides.map((side,index)=>{
      const tab=document.createElement('button');
      tab.type='button';
      tab.dataset.a08Edge=side;
      tab.dataset.boardInteractive='';
      tab.classList.toggle('a08-leather',moduleGrid);
      tab.setAttribute('aria-label',`${labels[1]} ${labels[index+2]}`);
      const paper=document.createElement('span');
      paper.setAttribute('aria-hidden','true');
      tab.append(paper);
      leaf.append(tab);
      const threshold=moduleGrid ? 27 : 9;
      let start;
      function reset(event) {
        if (event && event.pointerId!==start?.id) return;
        const active=Boolean(start);
        start=undefined;
        delete tab.dataset.pulling;
        tab.style.removeProperty('--tab-pull');
        tab.style.removeProperty('--leather-held-peek');
        if(active) {
          leaf.closest('#table-viewport')?.removeEventListener('pointerdown',cancelSecond,true);
          preview?.(side,false);
          choose?.end();
        }
      }
      function cancel() {
        const pointerId=start?.id;
        reset();
        if (pointerId!==undefined && tab.hasPointerCapture(pointerId)) tab.releasePointerCapture(pointerId);
      }
      function cancelSecond(event) {
        if (start && event.pointerId!==start.id) cancel();
      }
      function reach(event) {
        const dx=event.clientX-start.x,dy=event.clientY-start.y;
        const {x,y,tangent}=start.axis;
        if (choose && tangent) {
          const determinant=x*tangent.y-y*tangent.x;
          if (Math.abs(determinant)>.15) {
            return [(dx*tangent.y-dy*tangent.x)/determinant,(dy*x-dx*y)/determinant];
          }
          const sign=side==='right' || side==='top' ? 1 : -1;
          return [dx*x+dy*y,sign*(dy*x-dx*y)];
        }
        return [dx*start.axis.x+dy*start.axis.y,Math.abs(dx*start.axis.y-dy*start.axis.x)];
      }
      tab.addEventListener('pointerdown',event=>{
        if(event.button!==0 || start || !enabled(side) || covered?.(event)
          || (moduleGrid && event.pointerType==='touch' && !event.isPrimary)) return;
        if (event.pointerType !== 'touch') event.stopPropagation();
        event.preventDefault();
        start={id:event.pointerId,x:event.clientX,y:event.clientY,axis:axis(side)};
        if (choose) {
          leaf.closest('#table-viewport')?.addEventListener('pointerdown',cancelSecond,true);
          choose.begin(side,start,tab);
        }
        if (moduleGrid) {
          const peek=getComputedStyle(tab).getPropertyValue('--leather-peek');
          tab.style.setProperty('--leather-held-peek',peek || '0px');
          tab.dataset.pulling='';
          tab.focus({preventScroll:true});
        }
        tab.setPointerCapture(event.pointerId);
      });
      tab.addEventListener('pointermove',event=>{
        if(event.pointerId!==start?.id) return;
        const [forward,cross]=reach(event);
        const distance=moduleGrid ? Math.min(72,forward/Math.max(.25,start.axis.scale || 1)) : Math.min(9,forward*.45);
        tab.style.setProperty('--tab-pull',`${Math.max(0,distance)}px`);
        if (choose) choose.move(side,forward,cross,event);
        else preview?.(side,forward>=8 && forward>cross);
      });
      tab.addEventListener('pointerup',event=>{
        if(event.pointerId!==start?.id) return;
        const [forward,cross]=reach(event);
        const worldTravel=forward/Math.max(.25,start.axis.scale || 1);
        const proposal=choose && enabled(side) ? choose.finish(side,forward,cross,event) : undefined;
        reset();
        if (choose ? proposal : forward>=threshold && forward>cross && enabled(side)) {
          pull(proposal?.placement.side ?? side,false,{travel:forward,worldTravel,proposal});
        }
      });
      tab.addEventListener('pointercancel',reset);
      tab.addEventListener('lostpointercapture',reset);
      if (moduleGrid) tab.addEventListener('keydown',event=>{
        if (event.key!=='Escape' || !start) return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      });
      tab.addEventListener('click',event=>{
        if(event.detail===0 && !tab.hidden && enabled(side)) pull(side,true);
      });
      return {tab,cancel};
    });
    function showSides(visible) {
      const available=new Set(visible);
      for (const {tab,cancel} of controls) {
        const hidden=!available.has(tab.dataset.a08Edge);
        if (hidden && !tab.hidden) cancel();
        tab.hidden=hidden;
      }
    }
    function cancelPull() { for(const {cancel} of controls) cancel(); }
    return {
      showSides,
      cancelPull,
      hide(hidden){showSides(hidden ? [] : sides);},
      focus(side){
        const visible=controls.filter(({tab})=>!tab.hidden);
        (visible.find(({tab})=>tab.dataset.a08Edge===side) ?? visible[0])?.tab.focus({preventScroll:true});
      },
      dispose(){cancelPull();for(const {tab} of controls) tab.remove();},
    };
  }

  globalThis.NomadA08={edges,sides,strings,nextTo,snap,rail,body,depth,gridStep};
})();
