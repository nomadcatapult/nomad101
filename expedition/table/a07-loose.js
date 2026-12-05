(() => {
  'use strict';
  const design = window.NomadA07;
  if (!design) return;
  const radius = 380;

  function attach({element,layer,root,locale,natural,read,place,project,clear,focus}) {
    const [, , ,grab,returnTo,blocked] = design.labels[locale];
    const tools=design.node('div','','a07-leaf-tools');
    const grip=design.node('button',`✥ ${grab}`,'a07-leaf-grip');
    const back=design.node('button',`↖ ${returnTo}`);
    const connector=design.node('div','','a07-link');
    connector.setAttribute('aria-hidden','true');
    connector.hidden=true;
    grip.title=grab;
    grip.type=back.type='button';
    grip.dataset.boardInteractive=back.dataset.boardInteractive='';
    tools.append(grip,back);
    element.append(tools);
    layer.insertBefore(connector,element);
    let drag;
    const keyStep={ArrowLeft:[-32,0],ArrowRight:[32,0],ArrowUp:[0,-32],ArrowDown:[0,32]};

    function tryAt(x,y) {
      const home=natural();
      const within=Math.hypot(x-home.x,y-home.y)<=radius;
      const canMove=within && clear({...read(),x,y});
      grip.classList.toggle('is-blocked',!canMove);
      grip.title=canMove?grab:blocked;
      if (canMove) place(x,y);
      return canMove;
    }
    function finish(event,rollback) {
      if (event.pointerId!==drag?.id) return;
      if (rollback) place(drag.before.x,drag.before.y);
      drag=undefined;
      grip.classList.remove('is-blocked');
      grip.title=grab;
    }
    grip.addEventListener('pointerdown',event=>{
      if (drag || event.button!==0) return;
      event.stopPropagation();
      event.preventDefault();
      const before=read();
      drag={id:event.pointerId,start:project(event,before.elevation),before};
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener('pointermove',event=>{
      if(event.pointerId!==drag?.id) return;
      event.stopPropagation();
      const now=project(event,drag.before.elevation);
      tryAt(drag.before.x+now.x-drag.start.x,drag.before.y+now.y-drag.start.y);
    });
    grip.addEventListener('pointerup',event=>finish(event,false));
    grip.addEventListener('pointercancel',event=>finish(event,true));
    grip.addEventListener('lostpointercapture',event=>finish(event,true));
    grip.addEventListener('keydown',event=>{
      if (!keyStep[event.key]) return;
      event.stopPropagation();
      event.preventDefault();
      const [dx,dy]=keyStep[event.key], {x,y}=read();
      tryAt(x+dx,y+dy);
    });
    back.addEventListener('click',()=>focus(root));
    return {
      paint(rect,visible) {
        connector.hidden=!visible;
        tools.hidden=!visible;
        if (!visible) return;
        const ax=root.x+root.width/2, ay=root.y+root.height/2;
        const bx=rect.x+rect.width/2, by=rect.y+rect.height/2;
        const dx=bx-ax, dy=by-ay;
        const ra=Math.min(root.width/2/Math.abs(dx),root.height/2/Math.abs(dy));
        const rb=Math.min(rect.width/2/Math.abs(dx),rect.height/2/Math.abs(dy));
        const space=1-ra-rb;
        connector.hidden=!(space>.008);
        if (connector.hidden) return;
        Object.assign(connector.style,{left:`${ax+dx*ra}px`,top:`${ay+dy*ra}px`,width:`${Math.hypot(dx,dy)*space}px`,
          transform:`translateZ(${Math.max(.5,rect.elevation-.4)}px) rotate(${Math.atan2(dy,dx)}rad)`});
      },
      dispose(){ connector.remove(); },
    };
  }
  design.attach=attach;
})();
