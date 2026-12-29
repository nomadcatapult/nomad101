// Reading past a label must leave room for a fingertip.
const readingSpace=touch=>touch?48:30;
export function readingEnd(boxes,side,touch){
  const key={down:'bottom',top:'top',right:'right',left:'left'}[side];
  const sign=side==='top'||side==='left'?-1:1;
  return Math.max(...boxes.map(b=>sign*b[key]))+readingSpace(touch);
}

// Distances are projected CSS pixels. Each depth starts with a short positioning
// band, then a wider choice band. The return threshold avoids boundary jitter.
const bandWidth=stride=>Math.min(42,stride*.5);

// Keep a distinct length of leather for every finished size. The new grip
// opens beneath the previous tray, even when the new options are shorter.
export const nextFold=(start,edge)=>Math.max(start+64,edge-17);
export function trayColumns(length,horizontal){
  if(length===4)return 2;
  return horizontal?Math.min(3,length):1;
}

export function followOffset(box,frame){
  const fit=(a,b,lo,hi)=>b-a>hi-lo ? 0 : Math.min(0,hi-b)+Math.max(0,lo-a);
  return {
    x:fit(box.left,box.right,frame.left+10,frame.right-10),
    y:fit(box.top,box.bottom,frame.top+10,frame.bottom-10),
  };
}

export function pullPhase(depth,start,stride,previous){
  const split=start+bandWidth(stride);
  return depth>=split-(previous==='choose'?4:0) ? 'choose' : 'position';
}

// Width belongs to the printed piece. Packing changes only the exposed
// strip of stock before the next piece, never the type or its geometry.
export const topicFont='400 14px Georgia,serif';
export const topicCut=9;
const inkInset=8;
export const topicWidth=advance=>Math.max(48,Math.ceil(advance)+2*inkInset+topicCut);
// Leave at least two clear units between ink and the next piece of stock.
export const clearSeam=topicCut+inkInset-2;
const leftEdge=r=>r.x-r.w/2;
const gap=2, margin=10, strip=17;
// Reserve the same seam at every joint. A short label can stop early at
// its grab strip; subsequent joints share the remaining shortage. Each
// prefix is constrained too, in case the widest piece is in the middle.
function restingRow(cards,left,right){
  if(!cards.length)return [];
  const room=right-left;
  const edge=cards.reduce((n,r,i)=>i?Math.min(n,Math.max(0,(room-r.w)/i)):n,strip);
  function fits(overlap){
    let at=0;
    for(const r of cards){
      if(at+r.w>room)return false;
      at+=Math.max(edge,r.w-overlap);
    }
    return true;
  }
  const total=cards.reduce((sum,r)=>sum+r.w,0);
  let overlap=cards.length>1?Math.max(-gap,(total-room)/(cards.length-1)):-gap;
  if(!fits(overlap)){
    let lo=overlap,hi=Math.max(...cards.map(r=>r.w));
    for(let k=0;k<24;k++){
      const mid=(lo+hi)/2;
      if(fits(mid))hi=mid;else lo=mid;
    }
    overlap=hi;
  }
  let x=left;
  return cards.map(r=>{
    const item={...r,x:x+r.w/2};
    x+=Math.max(edge,r.w-overlap);
    return item;
  });
}
function fanTail(cards,left,right){
  if(!cards.length)return [];
  // Reserve space for every later piece, including a long intermediate one.
  // On a resting stack every piece stays under the cover. Only the
  // temporarily fanned tail can run beyond it while reading a caption.
  const edge=cards.reduce((value,c,i)=>i?Math.min(value,Math.max(12,(right-left-c.w)/i)):value,strip);
  const limit=cards.map(c=>right-c.w);
  for(let i=limit.length-2;i>=0;i--)limit[i]=Math.min(limit[i],limit[i+1]-edge);
  // When only the tail hangs beyond the cover, a wide intermediate
  // caption must not cause the remaining edges to fan out into empty space.
  if(left>limit[0])return cards.map((card,i)=>({...card,x:left+card.w/2+9*i}));
  let start=left;
  return cards.map((card,i)=>{
    const result={...card,x:start+card.w/2};
    let step=card.w+gap;
    for(let j=i+1;j<cards.length;j++)step=Math.min(step,(limit[j]-start)/(j-i));
    start+=step;
    return result;
  });
}
// A shorter top label must cover the ends of all longer pieces, otherwise
// the exposed suffix at the right can be read as part of its caption.
function coverEnds(cards){
  if(cards.length<2)return cards;
  const last=cards.length-1;
  const far=Math.max(...cards.map(r=>leftEdge(r)+r.w));
  if(leftEdge(cards[last])+cards[last].w>=far-.001)return cards;
  let edge=far-cards[last].w;
  cards[last]={...cards[last],x:edge+cards[last].w/2};
  for(let i=last-1;i>=0;i--){
    const r=cards[i];
    if(leftEdge(r)+r.w-topicCut>=edge)break;
    edge-=r.w-topicCut;
    cards[i]={...r,x:edge+r.w/2};
  }
  return cards;
}
export function topicLayout(width,widths,touch=false) {
  const tip=32,h=tip+2;
  const pieces=widths.map(w=>({w,h,y:tip-h/2,tip,row:0}));
  const room=Math.min(width,...widths.map((w,i)=>width-w-12*i));
  const inset=touch?26:margin;
  // The bevel can sit under its neighbour without touching the print.
  // Spend the outer margins too before covering a single letter. Restore
  // the normal grip margins gradually when a real stack becomes necessary.
  const clear=widths.reduce((total,w)=>total+w,0)-clearSeam*(widths.length-1);
  const natural=clear+(clearSeam-topicCut)*(widths.length-1);
  const factor=widths.length<2?1:Math.min(1,Math.max(0,(width-natural)/(inset+margin),(clear-width)/(margin+strip)));
  const left=Math.min(inset*factor,Math.max(0,room-2));
  const right=width-Math.min(margin*factor,Math.max(0,room-left));
  return {cards:coverEnds(restingRow(pieces,left,right)),depth:pieces.length?tip:0};
}

// Moving forwards through an already fanned stack must not accumulate
// the widths of all previous captions. Keep the ray on the same printed
// piece throughout the motion, with some room left for the next step.
const retreat=w=>w-topicCut-5;
export function topicSpread(cards,index,width,pointer){
  const at=cards[index];
  if(!at)return cards;
  const base=leftEdge(at);
  const start=Number.isFinite(pointer)?Math.max(base,pointer-retreat(at.w)):base;
  const next=cards[index+1];

  if(start===base && (!next||leftEdge(next)>=base+at.w-topicCut-.01))return cards;
  // In the last few pixels before a full stack is needed, move the
  // whole tail together. Repacking it would cover a different caption.
  if(start===base && cards.every((r,i)=>!i || leftEdge(r)>=leftEdge(cards[i-1])+cards[i-1].w-clearSeam)){
    const shift=base+at.w-topicCut-leftEdge(next);
    return cards.map((r,i)=>i<=index?r:{...r,x:r.x+shift});
  }
  const expanded={...at,x:start+at.w/2};
  const previous=cards.slice(0,index);
  // When walking to the right, keep the old pieces connected to the
  // newly exposed one. The last tab must never become a detached island.
  let edge=start;
  for(let i=index-1;i>=0;i--){
    const r=previous[i];
    if(leftEdge(r)+r.w+gap>=edge)break;
    edge-=r.w-topicCut;
    previous[i]={...r,x:edge+r.w/2};
  }
  const tail=fanTail(cards.slice(index+1),start+at.w-topicCut,width-margin);
  return coverEnds([...previous,expanded,...tail]);
}

export const topicPickers=new Set();
const restingTip=2.5;
const redraw=()=>window.dispatchEvent(new Event('nomad:topics-change'));
const blocked={
  ru:'Нет места для листа рядом со статьёй.',en:'Make room beside the article for this sheet.',
  id:'Tidak cukup ruang di dekat artikel.',es:'No hay espacio junto al artículo.',
};
export function tabPoint(root,x,down){
  const angle=root.rotation||0,c=Math.cos(angle),s=Math.sin(angle);
  const dx=x-root.width/2,dy=root.height/2+down;
  return {x:root.x+root.width/2+c*dx-s*dy,y:root.y+root.height/2+s*dx+c*dy};
}

// A reflow or a change of support can occur between a pointer move and
// rendering. Anchor to the same snapshot as the paper, not the last drag.
export function topicOwner(sheet) {
  if(!sheet || sheet.progress<.999)return;
  const {x,y,width,height}=sheet.sheetBounds;
  // Seat below the bevel (0.374), leaving the 1.24-thick tab above the
  // desk even on the lowest sheet (2.4). Depth picking uses this face too.
  return {x,y,width,height,rotation:sheet.rotation||0,elevation:sheet.elevation-.95};
}

export function makeTopicPicker({rootElement,root,locale,subjects,available,open,a08,onBlocked,opened}) {
  const index=document.createElement('div');
  index.className='paper-file-tabs';
  index.dataset.boardInteractive='';
  index.lang=locale;
  rootElement.append(index);
  const measure=document.createElement('canvas').getContext?.('2d');
  if(measure)measure.font=topicFont;
  for(const item of subjects)item.width=topicWidth(measure?.measureText(item.title).width??item.title.length*8);
  const touch=window.matchMedia?.('(pointer:coarse)')?.matches || document.documentElement?.hasAttribute('data-touch-input');
  const layout=topicLayout(root.width,subjects.map(s=>s.width),touch);
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let ready=false,disposed=false,focus=-1,over=-1,pressed=-1;
  let expanded=!!rootElement.hasAttribute('data-habitat-selected');
  const current=()=>pressed>=0?pressed:over>=0?over:focus;
  const exposed=i=>!subjects[i].open && (expanded || current()===i);
  function reveal(i){
    const {y,h,tip}=subjects[i].rect;
    return Math.min(1,Math.max(0,(y+h/2-restingTip)/(tip-restingTip)));
  }
  function select(value){
    if(expanded===value)return;
    expanded=value;
    if(!value){over=focus=-1;anchor=undefined;}
    spread();
  }
  let aim=layout.cards,tween,ownerWidth=root.width,anchor;
  function place(i,x,y){
    const {rect,button}=subjects[i];
    rect.x=x;rect.y=y;
    if(!document.documentElement?.hasAttribute('data-scene-topics')){
      button.style.left=(x-rect.w/2)+'px';
      button.style.top=y+rect.h/2-rect.tip+'px';
      button.style.clipPath='inset('+Math.max(0,rect.tip-y-rect.h/2)+'px 0 0 0)';
    }
  }
  function spread(immediate=false){
    if(disposed)return;
    const i=current();
    const left=subjects.filter(s=>!s.open);
    const chosen=left.indexOf(subjects[i]);
    const base=topicLayout(root.width,left.map(s=>s.width),touch);
    const active=expanded?topicSpread(base.cards,chosen,root.width,i===over?anchor:undefined):base.cards;
    const next=subjects.map((s,j)=>{
      if(s.open)return {...s.rect,y:-s.rect.h/2-3};
      const r=active[left.indexOf(s)];
      return exposed(j)?r:{...r,y:restingTip-r.h/2};
    });
    if(immediate || next.some((r,j)=>r.x!==aim[j].x||r.y!==aim[j].y)){
      aim=next;
      if(immediate || reduced?.matches || !document.documentElement?.hasAttribute('data-scene-topics')){
        tween=undefined;
        aim.forEach(({x,y},j)=>place(j,x,y));
      }else{
        tween={time:performance.now(),start:subjects.map(({rect})=>({...rect}))};
      }
    }
    redraw();
  }
  function hover(i,pointer){
    if(i===over)return;
    const r=subjects[i]?.rect;
    anchor=r && Number.isFinite(pointer)?Math.min(pointer,leftEdge(r)+retreat(r.w)):undefined;
    over=i;spread();
  }
  function advance(){
    if(!tween)return false;
    const p=reduced?.matches?1:Math.min(1,(performance.now()-tween.time)/180);
    const k=1-(1-p)**3;
    aim.forEach(({x,y},j)=>{
      const a=tween.start[j];
      place(j,a.x+(x-a.x)*k,a.y+(y-a.y)*k);
    });
    if(p>=1)tween=undefined;
    return !!tween;
  }
  function activate(i,gesture,keyboard=false) {
    if(!ready||disposed)return false;
    const subject=subjects[i];
    const item=available().find(r=>subject.ids?.includes(r.sourceId) || r.sourceId===subject.id);
    if(!item)return !gesture && opened(subject.id,true,keyboard);
    window.dispatchEvent(new Event('nomad:topics-open'));
    if(open(item,'root',false,gesture))return true;
    onBlocked?.(blocked[locale]??blocked.en);
    return false;
  }
  function grab(i,event){
    const threshold=event.pointerType==='touch'?10:6;
    const x=event.clientX,y=event.clientY;
    const chooseOwner=owner=>window.dispatchEvent(new CustomEvent('nomad:topics-grab',{detail:owner}));
    // A tap on the closed seam selects the cover. Its release must not
    // activate a label that moved underneath the finger during this press.
    if(!expanded && (event.pointerType==='touch' || over!==i || reveal(i)<.1)){
      let cancelled=false;
      function move(e){if(Math.hypot(e.clientX-x,e.clientY-y)>threshold)cancelled=true;}
      return {move,cancel(){cancelled=true;},finish(e,hit){
        move(e);
        if(hit && ready && !disposed && !cancelled)chooseOwner(rootElement);
      }};
    }
    const wasSelected=expanded;
    chooseOwner(wasSelected?rootElement:null);
    pressed=i;spread();
    const axis=a08.axis(root,'down');
    const origin=a08.toWorld?.(event,root.elevation);
    const angle=root.rotation||0,c=Math.cos(angle),s=Math.sin(angle);
    let started=false,aborted=false;
    const pull={};
    function move(event){
      if(aborted)return;
      const u=event.clientX-x,v=event.clientY-y;
      const at=origin && a08.toWorld(event,root.elevation);
      const dx=at?at.x-origin.x:0,dy=at?at.y-origin.y:0;
      const forward=at?dy*c-dx*s:(u*axis.x+v*axis.y)/axis.scale;
      const lateral=at?dx*c+dy*s:(u*axis.y-v*axis.x)/axis.scale;
      if(!started && Math.hypot(u,v)>threshold){
        started=activate(i,pull);
        if(!started){aborted=true;return;}
        if(expanded)chooseOwner(null);
      }
      if(started)pull.move?.(lateral,forward);
    }
    function release(){pressed=-1;spread();}
    function settle(commit){
      const accepted=pull.finish?.(commit) ?? commit;
      if(!accepted && wasSelected && !disposed && ready)chooseOwner(rootElement);
    }
    function cancel(){
      if(aborted && pressed!==i)return;
      aborted=true;release();if(started)settle(false);
    }
    return {move,cancel,finish(event,hit){
      move(event);
      release();
      if(started)settle(!aborted && Math.hypot(event.clientX-x,event.clientY-y)>threshold);
      else if(!aborted && hit)activate(i);
    }};
  }
  for(const [i,s] of subjects.entries()){
    const button=s.button=document.createElement('button');
    const rect=s.rect={...layout.cards[i]};
    button.type='button';
    button.dataset.openTopic=s.id;
    button.dataset.boardInteractive='';
    button.textContent=s.title;
    button.setAttribute('aria-label',s.title);
    button.addEventListener('focus',()=>{over=-1;focus=i;spread();});
    button.addEventListener('blur',()=>{focus=-1;spread();});
    button.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')hover(i,leftEdge(s.rect)+e.offsetX);});
    button.addEventListener('pointerleave',()=>hover(-1));
    button.addEventListener('click',e=>{e.stopPropagation();if(!e.detail)activate(i,undefined,true);});
    Object.assign(button.style,{left:(rect.x-rect.w/2)+'px',top:'0',
      width:rect.w+'px',height:rect.tip+'px'});
    let held;
    button.addEventListener('pointerdown',e=>{
      if(e.button || !e.isPrimary || a08.covered(e))return;
      e.preventDefault();e.stopPropagation();
      button.setPointerCapture(e.pointerId);
      held=grab(i,e);
    });
    button.addEventListener('pointermove',e=>held?.move(e));
    button.addEventListener('pointerup',e=>{held?.finish(e,true);held=undefined;});
    button.addEventListener('lostpointercapture',()=>{held?.cancel();held=undefined;});
    index.append(button);
  }
  const picker={subjects,root,rootElement,activate,grab,advance,hover,select,exposed,reveal,depth:layout.depth,
    get expanded(){return expanded;},
    get visible(){return ready && !disposed && rootElement.isConnected && !rootElement.hidden;},
    get focus(){return focus;},
    get hovered(){return over>=0;},
    close(){},
    update(visible){
      const initial=!ready,resize=root.width!==ownerWidth;
      ownerWidth=root.width;
      if(resize){over=-1;anchor=undefined;}
      let changed=resize;
      ready=visible;
      if(!ready && (focus>=0||over>=0||pressed>=0)){focus=over=pressed=-1;spread();}
      index.hidden=!ready;
      if(ready) for(const item of subjects) {
        // Older desks can have only part of a grouped topic on the table.
        const open=(item.ids ? item.ids.every(id=>opened(id)) : Boolean(opened(item.id))) && !item.flight;
        if(!!item.open!==open){
          changed=true;
          if(open){
            const i=subjects.indexOf(item);
            if(i===over)over=-1;
            if(i===focus)focus=-1;
            if(i===pressed)pressed=-1;
          }
        }
        item.open=open;
        item.button.hidden=open;
        item.button.setAttribute('aria-pressed',String(item.open));
      }
      if(changed || initial && ready)spread(initial||resize);
      redraw();
    },
    dispose(){disposed=true;topicPickers.delete(picker);index.remove();redraw();},
  };
  topicPickers.add(picker);
  return picker;
}
