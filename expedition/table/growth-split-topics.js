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

// The small overlap follows the irregular paper rim and its bevel.
export function topicLayout(width,count) {
  if(!count)return {depth:0,cards:[]};
  const stride=Math.min(134,(width-20)/count),tip=32,h=tip+2;
  const cards=Array.from({length:count},(_,i)=>({
    x:width/2+(i-(count-1)/2)*stride,y:tip-h/2,w:stride-2,h,tip,row:0
  }));
  return {cards,depth:tip};
}

// Expand inside the original row. Neither end moves and only neighbours in
// this row lend space. The active tab always contains its resting footprint.
export function topicSpread(cards,index,textWidth=0){
  const at=cards[index];
  if(!at || cards.length===1 || textWidth<=at.w-12 && (at.w>=84 || textWidth<18))return cards;
  const room=(at.w-Math.min(38,at.w*.72))*(cards.length-1);
  const extra=Math.min(room,Math.max(116,textWidth+16)-at.w);
  if(!extra)return cards;
  let shift=0;
  return cards.map(card=>{
    const gain=card===at?extra:-extra/(cards.length-1);
    const x=card.x+shift+gain/2;
    shift+=gain;
    return {...card,x,w:card.w+gain};
  });
}

export const topicPickers=new Set();
const redraw=()=>window.dispatchEvent(new Event('nomad:topics-change'));
const blocked={
  ru:'Нет места для листа рядом со статьёй.',en:'Make room beside the article for this sheet.',
  id:'Tidak cukup ruang di dekat artikel.',es:'No hay espacio junto al artículo.',
};
// Shorten only the known plant captions. Birds use the same section IDs
// for their range and behaviour. Preserve those titles and all custom ones.
const captions=new Map([
  ['Что даёт растение','Что даёт'],['How to identify it','Identification'],
  ['Plant uses','Uses'],['Kegunaan tumbuhan','Kegunaan'],['Usos de la planta','Usos'],
]);
const shortLabels=new Map([
  ['Осмотрись','Обзор'],['Приблизь лист','Зум'],['Открой книгу','Книга'],['Найди карточку','Поиск'],
  ['Солнечные соляные пруды','Пруды'],['Материалы и инструменты','Набор'],['Амед, Бали','Амед'],
  ['Принцип','Суть'],['Где растёт','Ареал'],['Solar salt ponds','Ponds'],['Materials and tools','Tools'],
  ['Look around','Overview'],['Zoom in','Zoom'],['Open the book','Book'],['Find a card','Search'],
]);
export function shortTopic(title){
  return shortLabels.get(title) ?? title.match(/\d+\s*[-–—]\s*\d+/)?.[0] ?? title;
}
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

export function makeTopicPicker({rootElement,root,locale,sections,available,open,a08,onBlocked,opened}) {
  const index=document.createElement('div');
  index.className='paper-file-tabs';
  index.dataset.boardInteractive='';
  index.lang=locale;
  rootElement.append(index);
  const subjects=sections.slice(1).filter(section=>section.paragraphs.join('').trim()).map(section=>({
    id:section.id,caption:captions.get(section.title)??section.title,title:section.title
  }));
  for(const [i,item] of subjects.entries()){
    const short=shortTopic(item.caption);
    item.short=subjects.some(other=>other!==item && shortTopic(other.caption).slice(0,4)===short.slice(0,4))?String(i+1):short;
    item.number=String(i+1);
  }
  const layout=topicLayout(root.width,subjects.length);
  const measure=document.createElement('canvas').getContext?.('2d');
  if(measure)measure.font='400 14px Georgia,serif';
  const widths=subjects.map(s=>measure?.measureText(s.title).width||0);
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let ready=false,disposed=false,focus=-1,over=-1,pressed=-1;
  let aim=layout.cards,tween,ownerWidth=root.width;
  function place(i,x,w,y){
    const {rect,button}=subjects[i];
    rect.x=x;rect.w=w;rect.y=y;
    if(!document.documentElement?.hasAttribute('data-scene-topics')){
      button.style.width=w+'px';button.style.left=(x-w/2)+'px';
      button.textContent=subjects[i].active?subjects[i].title:subjects[i].short;
    }
  }
  function spread(immediate=false){
    if(disposed)return;
    const i=pressed>=0?pressed:over>=0?over:focus;
    const left=subjects.filter(s=>!s.open);
    const chosen=left.indexOf(subjects[i]);
    const base=topicLayout(root.width,left.length);
    const active=topicSpread(base.cards,chosen,widths[i]);
    const next=subjects.map((s,j)=>{
      s.active=j===i && !s.open;
      return s.open?{...s.rect,y:-s.rect.h/2-3}:active[left.indexOf(s)];
    });
    if(immediate || next.some((r,j)=>r.w!==aim[j].w||r.x!==aim[j].x||r.y!==aim[j].y)){
      aim=next;
      if(immediate || reduced?.matches || !document.documentElement?.hasAttribute('data-scene-topics')){
        tween=undefined;
        aim.forEach(({x,w,y},j)=>place(j,x,w,y));
      }else{
        tween={time:performance.now(),start:subjects.map(({rect})=>({...rect}))};
      }
    }
    redraw();
  }
  function hover(i){
    if(i===over)return;
    over=i;spread();
  }
  function advance(){
    if(!tween)return false;
    const p=reduced?.matches?1:Math.min(1,(performance.now()-tween.time)/180);
    const k=1-(1-p)**3;
    aim.forEach(({x,w,y},j)=>{
      const a=tween.start[j];
      place(j,a.x+(x-a.x)*k,a.w+(w-a.w)*k,a.y+(y-a.y)*k);
    });
    if(p>=1)tween=undefined;
    return !!tween;
  }
  function activate(i,gesture,keyboard=false) {
    if(!ready||disposed)return false;
    const subject=subjects[i];
    const item=available().find(r=>r.sourceId===subject.id);
    if(!item)return !gesture && opened(subject.id,true,keyboard);
    window.dispatchEvent(new Event('nomad:topics-open'));
    if(open(item,'root',false,gesture))return true;
    onBlocked?.(blocked[locale]??blocked.en);
    return false;
  }
  function grab(i,event){
    pressed=i;spread();
    const axis=a08.axis(root,'down'),x=event.clientX,y=event.clientY;
    const threshold=event.pointerType==='touch'?10:6;
    let started=false,aborted=false,forward=0;
    const pull={};
    function move(event){
      if(aborted)return;
      const u=event.clientX-x,v=event.clientY-y;
      forward=u*axis.x+v*axis.y;
      if(!started && Math.hypot(u,v)>threshold){
        if(forward<=0 || Math.abs(u*axis.y-v*axis.x)>forward*1.4){aborted=true;return;}
        started=activate(i,pull);
        if(!started){aborted=true;return;}
      }
      if(started)pull.move?.(Math.max(0,forward)/axis.scale);
    }
    function release(){pressed=-1;spread();}
    function cancel(){aborted=true;release();pull.finish?.(false);}
    return {move,cancel,finish(event,hit){
      move(event);
      release();
      if(started)pull.finish?.(!aborted && forward>threshold);
      else if(!aborted && hit)activate(i);
    }};
  }
  for(const [i,s] of subjects.entries()){
    const button=s.button=document.createElement('button');
    const rect=s.rect={...layout.cards[i]};
    button.type='button';
    button.dataset.openTopic=s.id;
    button.dataset.boardInteractive='';
    button.textContent=s.short;
    button.setAttribute('aria-label',s.title);
    button.addEventListener('focus',()=>{over=-1;focus=i;spread();});
    button.addEventListener('blur',()=>{focus=-1;spread();});
    button.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')hover(i);});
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
  const picker={subjects,root,rootElement,activate,grab,advance,hover,depth:layout.depth,
    get visible(){return ready && !disposed && rootElement.isConnected && !rootElement.hidden;},
    get focus(){return focus;},
    close(){},
    update(visible){
      const initial=!ready,resize=root.width!==ownerWidth;
      ownerWidth=root.width;
      let changed=resize;
      ready=visible;
      if(!ready && (focus>=0||over>=0||pressed>=0)){focus=over=pressed=-1;spread();}
      index.hidden=!ready;
      if(ready) for(const item of subjects) {
        const open=Boolean(opened(item.id)) && !item.flight;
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
