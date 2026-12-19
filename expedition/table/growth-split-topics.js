import { sequentialRanges } from './module-paper-content.js?v=2.0.21';
import { projectRun } from './module-paper-grid.js?v=compact-release1';

// Reading past a label must leave room for a fingertip.
const readingSpace=touch=>touch?48:30;
export function readingEnd(boxes,side,touch){
  const key={down:'bottom',top:'top',right:'right',left:'left'}[side];
  const sign=side==='top'||side==='left'?-1:1;
  return Math.max(...boxes.map(b=>sign*b[key]))+readingSpace(touch);
}

// Distances are projected CSS pixels. Each depth starts with a short positioning
// band, then a wider choice band. The return threshold avoids boundary jitter.
const bandWidth=stride=>Math.min(30,stride*.4);

export function pullPhase(depth,start,stride,previous){
  const split=start+bandWidth(stride);
  return depth>=split-(previous==='choose'?4:0) ? 'choose' : 'position';
}

const topicLabels = {ru:'Темы листа',en:'Sheet topics',id:'Topik lembar',es:'Temas de la hoja'};
const rotationTips={
  ru:['Поворот — нажми правую кнопку мыши','Поворот — тапни вторым пальцем'],
  en:['Right-click to rotate','Tap once with a second finger to rotate'],
  id:['Klik kanan untuk memutar','Ketuk sekali dengan jari kedua untuk memutar'],
  es:['Clic derecho para girar','Toca una vez con otro dedo para girar'],
};

// Keep the legend on the paper. Measure the projected menu once per strip,
// then use its displacement and the same inverse axes as the topic labels.
function rotationGuide(track,hint,ruler,lower,side,{o,ax,ay,bx,by,determinant}) {
  if(Math.abs(determinant)<=.002)return;
  const width=hint.offsetWidth,height=hint.offsetHeight;
  const regions=[...track.children,track.querySelector('.topic-next')].filter(Boolean)
    .map(node=>node.getBoundingClientRect());
  const left=Math.min(...regions.map(r=>r.left)),right=Math.max(...regions.map(r=>r.right));
  const top=Math.min(...regions.map(r=>r.top)),bottom=Math.max(...regions.map(r=>r.bottom));
  const papers=[...document.querySelectorAll('.table-paper[data-paper-card]')]
    .map(node=>node.getBoundingClientRect()).filter(r=>r.width && r.height);
  const gap=12;
  const edge=ruler?.width && ruler.left>innerWidth/2 ? ruler.left : innerWidth;
  const clamp=(x,end)=>Math.max(gap,Math.min(end-gap,x));
  let previousSide;
  return ({x=0,y=0}={},pointer)=>{
    const cx=clamp(x+(left+right-width)/2,edge-width);
    const cy=clamp(y+(top+bottom-height)/2,lower-height);
    const above=[cx,y+top-height-20],below=[cx,y+bottom+20];
    // If a paper edge sits under the legend, let the legend clear that edge.
    for(const r of papers){
      if(cx+width+gap<=r.left || cx-gap>=r.right)continue;
      if(Math.abs(above[1]-r.top)<32)above[1]=Math.min(above[1],r.top-height-gap);
      if(Math.abs(below[1]+height-r.bottom)<32)below[1]=Math.max(below[1],r.bottom+gap);
    }
    const places=side==='down'?[below,above]:[above,below];
    places.push([x+right+gap,cy],[x+left-gap-width,cy]);
    const fits=([u,v])=>u>=gap && u+width<=innerWidth-gap && v>=gap && v+height<=innerHeight-gap;
    const clear=([u,v])=>pointer.clientX<u-30 || pointer.clientX>u+width+30 ||
      pointer.clientY<v-30 || pointer.clientY>v+height+30;
    const blank=([u,v])=>papers.every(r=>u+width+gap<=r.left || u-gap>=r.right ||
      v+height+gap<=r.top || v-gap>=r.bottom);
    const free=places.filter(fits);
    const safe=free.filter(p=>clear(p) && p[0]+width<=edge-gap && p[1]+height<=lower-gap);
    const last=places[previousSide];
    const chosen=(safe.includes(last) && blank(last) && last) || safe.find(blank) || safe[0] || free.find(clear) || free[0] ||
      [cx,pointer.clientY>innerHeight/2?gap:innerHeight-gap-height];
    previousSide=places.indexOf(chosen);
    const [u,v]=chosen;
    const dx=u-o.left,dy=v-o.top;
    const matrix=[by,-ay,-bx,ax,dx*by-dy*bx,dy*ax-dx*ay].map(n=>n/determinant);
    hint.style.transform='matrix('+matrix.join(',')+')';
  };
}

export function mountTopicPreview(layer, locale, modules) {
  const pullOutline = modules && document.createElement('div');
  if (pullOutline) {
    pullOutline.className='a08-snap-preview a08-pull-preview';
    pullOutline.hidden=true;
    pullOutline.setAttribute('role','status');
    layer.parentElement.append(pullOutline);
  }
  const topicStrip=modules && document.createElement('div');
  if(topicStrip) {
    topicStrip.className='topic-pull-strip';
    topicStrip.hidden=true;
    topicStrip.lang=locale;
    topicStrip.setAttribute('role','listbox');
    topicStrip.setAttribute('aria-label',topicLabels[locale] ?? topicLabels.ru);
    // The print and the outline share the board camera, including its perspective.
    layer.parentElement.append(topicStrip);
  }
  return {pullOutline, topicStrip};
}

// Each rail has its own gesture session but uses the same preview for the whole paper.
export function createTopicGesture({
  layer, locale, model, articleId, a08, pullOutline, topicStrip,
  anchorFor, outline, proposeModule, slideProposal, available, readPlan, parkGrip,
}) {
  function showOutline(pose,format) {
    const {x,y,width,height,elevation}=pose;
    Object.assign(pullOutline.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`,
      transform:`translateZ(calc(${elevation+.3}px + var(--topic-outline-lift, 0px)))`});
    if(format) pullOutline.dataset.topicFormat=format;
    pullOutline.hidden=false;
  }

  function topicGesture(which) {
    let session;
    function hide(){

      pullOutline.hidden=topicStrip.hidden=true;
      delete pullOutline.dataset.topicFormat;
      delete pullOutline.dataset.count;
      pullOutline.replaceChildren();
      topicStrip.replaceChildren();
      if(session)session.boxes=undefined;
    }
    function move(initial,forward,along,event){
      if(!session||!event)return;
      session.pointer={clientX:event.clientX,clientY:event.clientY};
      const current=session.run;
      const p=a08.toWorld(event,current.row.rect.elevation);
      // Labels own the pointer while it is over the printed menu. Beyond it,
      // project onto the complete perimeter again, with projectRun's hysteresis.
      const handle=session.boxes && session.handleBox;
      const overHandle=handle && event.clientX>=handle.left && event.clientX<=handle.right && event.clientY>=handle.top && event.clientY<=handle.bottom;
      const overMenu=overHandle || session.boxes?.some(b=>event.clientX>=b.left-6 && event.clientX<=b.right+6 &&
        event.clientY>=b.top-6 && event.clientY<=b.bottom+6);
      // Keep lateral travel in the same band until the pointer returns to the seam.
      // When the viewport pushes a menu back onto the sheet the visible
      // selection band still owns the pointer, even inside the physical edge.
      const axisPoint=current.n==='x'?event.clientX:event.clientY;
      const visualStart=handle && (current.n==='x'
        ? (current.sign>0?handle.left:handle.right)
        : (current.sign>0?handle.top:handle.bottom));
      const visibleReach=handle ? (axisPoint-visualStart)*current.sign : -Infinity;
      const reach=Math.max(visibleReach,((p[current.n]-current.fixed)*current.sign-session.inset)*session.scale);

      const tracking=session.rows && reach>=7;
      const hit=overMenu || tracking ? {run:current,at:session.landing.at}
        : projectRun(session.runs,p,current,session.scale);
      const {run,at}=hit;
      session.at=at;
      const {row:anchor,side,a,n,fixed,sign,lo,hi}=run;
      const {rect}=anchor;
      const axis=a08.axis(rect,side);
      const vertical=a==='y';
      if(session.run!==run){
        hide();
        delete session.line.dataset.blocked;
        session.run=run;
        session.scale=axis.scale;
        session.rows=undefined;
        session.inset=0;
      }
      // Around a corner the distance to the continuous perimeter, rather
      // than just one axis, determines the size. Ignore the 24-unit grip inset.
      const normal=(p[n]-fixed)*sign-session.inset;
      const pastEnd=overMenu || (tracking && current===run) ? 0 : Math.max(0,lo-p[a],p[a]-hi);
      const depth=(normal>0 && pastEnd ? Math.hypot(normal,pastEnd) : normal)*axis.scale;
      const {grip,line}=session;
      grip.dataset.side=side;
      const z=rect.elevation+2;
      const place=(element,across,along)=>{
        element.style.left=(vertical?across:along)+'px';
        element.style.top=(vertical?along:across)+'px';
        element.style.translate='-50% -50% '+z+'px';
      };
      place(grip,fixed+sign*21,at);
      place(line,fixed+sign*2,(lo+hi)/2);
      line.style.width=(vertical?4:hi-lo)+'px';
      line.style.height=(vertical?hi-lo:4)+'px';
      line.dataset.anchor=anchor.id;
      line.dataset.side=side;
      if(depth<(session.rows?2:7) && !(session.rows && current===run && visibleReach>=2)){
        hide();session.rows=undefined;
        delete line.dataset.blocked;
        return;
      }
      if(!session.rows){
        const foreign=document.elementsFromPoint(event.clientX,event.clientY)
          .find(node=>node.matches('.table-paper[data-paper-card]'));
        if(foreign && foreign.dataset.paperCard!==articleId)return;
        session.visibleGroup=null;
        session.landing={...run,at};
        session.shift=0;
        session.phase=null;
        session.lastAlong=p[a];
        const choices=proposeModule(anchor,side,readPlan().stages+1,true,session.landing);
        if(!choices.length){line.dataset.blocked='';return;}
        delete line.dataset.blocked;
        const remaining=available();
        session.runsByTopic=choices.map(c=>sequentialRanges(remaining,c.page.ranges[0]));
        session.limit=Math.max(1,...session.runsByTopic.map(r=>r.length));
        session.groups=new Map([['1',choices]]);
        session.orientation='';
        session.stops=[0,7];
        session.armed=true;
        session.count=1;

      }
      // Depth selects a window size. Lateral motion selects the window,
      // even after crossing the release threshold. Never bridge a printed gap.
      const {groups,limit,landing}=session;
      const stride=Math.min(88,Math.max(36,228/Math.max(1,limit-1)));
      let count=session.count;

      // Moving back onto a visible label selects it, even when the menu was
      // shifted by the ruler. Retracting to the grip always cancels above.
      const onLabel=session.boxes?.find(b=>event.clientX>=b.left && event.clientX<=b.right &&
        event.clientY>=b.top && event.clientY<=b.bottom);
      const progress=sign*(vertical?event.clientX:event.clientY);
      const back=handle && sign*(vertical?(sign>0?handle.right:handle.left):(sign>0?handle.bottom:handle.top));
      // Lock to the chosen seam and its tangential coordinate while reading.
      // Only motion back towards the grip can re-enter placement.
      const returning=handle && progress<back-4 && !onLabel;
      // A long sequence can reach the viewport edge. Once clamped, allow
      // another outward stroke from the labels, never a cascade at rest.
      if(onLabel || overHandle)session.armed=true;
      if(session.boxes && !onLabel && !overHandle){
        const end=readingEnd(session.boxes,side,session.touch);
        if(progress>=end && count<limit && (session.armed || progress>=session.lastStop+bandWidth(stride)+16)){
          session.armed=false;
          session.lastStop=progress;
          session.stops[count+1]=Math.max(session.stops[count],depth-(progress-end));
          count++;
        }else if(returning && depth<session.stops[count]-8){
          while(count>1 && depth<session.stops[count]-8)count--;
        }
      }
      const previous=session.count===count ? session.phase : null;

      const group=String(count)+session.orientation;
      if(!groups.has(group)){
        const options=[];
        for(const run of session.runsByTopic){
          if(run.length<count)continue;
          const [option]=proposeModule(anchor,side,readPlan().stages+1,true,landing,run.slice(0,count),session.orientation);
          if(option)options.push(option);
        }
        groups.set(group,options);
      }
      const choices=groups.get(group);
      const phase=previous ? (overHandle && previous==='position' || returning?'position':'choose')
        : pullPhase(depth,session.stops[count],stride);
      // Integrate only displacement inside a positioning band. Selection
      // travel on the preceding size must not offset the next sheet.
      if(phase==='position' && previous==='choose'){
        session.shift=p[a]-landing.at;
      }else if(phase==='position' && previous==='position'){
        session.shift=session.shift+p[a]-session.lastAlong;
      }
      session.lastAlong=p[a];
      session.phase=phase;
      session.count=count;
      const centreAt=landing.at+session.shift;
      place(grip,fixed+sign*21,Math.max(lo+18,Math.min(hi-18,centreAt)));
      topicStrip.dataset.phase=phase;
      line.dataset.phase=phase;
      if(!choices.length){
        line.dataset.blocked='';
  
        topicStrip.hidden=pullOutline.hidden=true;
        session.visibleGroup=null;
        session.boxes=undefined;
        return;
      }
      delete line.dataset.blocked;
      // Changing format doesn't change the contents or the menu hit boxes.
      const changed=!session.visibleGroup || !previous;
      session.visibleGroup=choices;
      if(changed){
        const middle=Math.floor(choices.length/2);
        const centre=session.stops[count]+bandWidth(stride);
        const strip=printTopics(rect,side,choices,axis.scale,centreAt,middle,count,limit,
          session.inset+centre/axis.scale,stride,session.touch);
        Object.assign(session,strip);
      }
      if(changed || centreAt!==session.printAt){
        session.printAt=centreAt;
        const origin=session.position(centreAt);
        // A moving strip translates as one piece. Don't force a layout for
        // every pointer sample. Recheck perspective when aiming at a label.
        if(!changed && origin && session.origin && phase==='position'){
          const dx=origin.x-session.origin.x,dy=origin.y-session.origin.y;
          const shift=b=>({left:b.left+dx,right:b.right+dx,top:b.top+dy,bottom:b.bottom+dy,width:b.width,height:b.height});
          session.boxes=session.boxes.map(shift);
          session.handleBox=shift(session.handleBox);
        }
        session.origin=origin;
      }
      session.placeTip?.(session.origin,event);
      if(changed || (previous==='position' && phase==='choose') || !session.origin){
        session.boxes=session.rows.map(row=>row.getBoundingClientRect());
        session.handleBox=session.handle.getBoundingClientRect();
      }
      // All distances refer to displayed labels, including camera perspective,
      // varying line counts and viewport clamping. Ignore the captured target.

      let selected=-1,best=Infinity;
      const x=event.clientX,y=event.clientY;
      for(const [i,box] of session.boxes.entries()){
        if(!box.width)continue;
        const distance=Math.hypot(Math.max(box.left-x,0,x-box.right),Math.max(box.top-y,0,y-box.bottom));
        if(distance<best){best=distance;selected=i;}
      }
      if(selected<0)return;
      if(phase==='position' && !changed && choices[session.selected])selected=session.selected;
      let choice=choices[selected];
      // Past the last depth stop the whole leaf can leave the seam. Keep the
      // drag continuous and keep the menu fixed while aiming at a topic.
      const beyond=count===limit?Math.max(0,progress-readingEnd(session.boxes,side,session.touch)):0;
      const outward=overMenu ? 0 : Math.min(240,beyond/axis.scale);
      if(slideProposal && (session.shift || outward)){
        choice=slideProposal(choice,landing,session.shift,outward);
        if(!choice){
          line.dataset.blocked='';
          pullOutline.hidden=true;
          return;
        }
      }
      const pose=choice.placement.rect;
      const shape=pose.width>pose.height?'wide':'tall';
      if(topicStrip.dataset.shape!==shape)topicStrip.dataset.shape=shape;
      const start=Math.max(lo,pose[a]),end=Math.min(hi,pose[a]+pose[run.span]);
      if(end>start){
        place(line,fixed+sign*2,(start+end)/2);
        line.style[vertical?'height':'width']=(end-start)+'px';
      }

      if(changed || session.selected!==selected){
        session.rows.forEach((row,i)=>row.setAttribute('aria-selected',String(i===selected)));
      }
      session.selected=selected;
      if(session.preview!==choice || pullOutline.hidden){
        session.preview=choice;
        showOutline(choice.placement.rect,choice.page.format);
        pullOutline.dataset.count=count;
      }
      return choice;
    }
    return {
      begin(side,start,tab){
        const rect=anchorFor(which).rect;
        const grab=a08.toWorld({clientX:start.x,clientY:start.y},rect.elevation);
        const runs=outline();
        const scale=a08.axis(rect,side).scale;
        const run=projectRun(runs.filter(r=>r.row.id===which && r.side===side),grab,null,scale)?.run;
        if(!run)return;
        const grip=document.createElement('i'),line=document.createElement('i');
        grip.className='article-perimeter-grip';
        line.className='article-edge-candidate';
        for(const node of [line,grip]){
          node.setAttribute('aria-hidden','true');
          layer.append(node);
        }
        tab.style.opacity='0';
        tab.style.pointerEvents='none';
        session={touch:start.touch,tab,runs,run,grip,line,scale,inset:(grab[run.n]-run.fixed)*run.sign};
        move(side,0,0,{clientX:start.x,clientY:start.y});
      },
      move,
      visible(){return Boolean(session?.boxes && !topicStrip.hidden);},
      rotate(){
        if(!session?.boxes || topicStrip.hidden)return false;
        session.orientation=topicStrip.dataset.shape==='wide'?'tall':'wide';
        move(null,0,0,session.pointer);
        return true;
      },
      finish(side,forward,along,event){
        const choice=move(side,forward,along,event);
        if(session?.phase==='choose' && choice)return choice;
        if(session && Math.hypot(forward,along)>=5)session.park=true;
      },
      end(){
  
        session?.tab.style.removeProperty('opacity');
        session?.tab.style.removeProperty('pointer-events');
        session?.grip.remove();
        session?.line.remove();
        const parked=session?.park && session;
        session=undefined;
        hide();
        if(parked)parkGrip?.(parked.run,parked.at);
      },
    };
  }

  function printTopics(rect,side,choices,scale,at,middle,count,limit,reach,stride,touch) {
    const {dx,dy}=model.edges[side];
    const track=document.createElement('div');
    track.className='topic-pull-track';
    const horizontal = Boolean(dy);
    const compact = innerWidth <= 660;
    track.classList.add('topic-pull-grid');
    const rows=choices.map(({page},index)=>{
      const row=makeTopicOption(page.blocks);
      row.setAttribute('aria-label',row.textContent);
      row.setAttribute('aria-selected',String(index===middle));
      row.replaceChildren(...page.blocks.map(block=>{
        const label=document.createElement('span');
        label.className='topic-pull-label';
        const text=document.createElement('span');
        label.append(text);
        text.textContent=block.title.replace(/(^|\s)(\p{L}) (?=\p{L})/gu,'$1$2\u00a0');
        return label;
      }));
      track.append(row);
      return row;
    });
    const meter=document.createElement('footer');
    meter.className='topic-depth';
    meter.textContent=[count,'/',limit].join(horizontal?'\n':'');
    track.append(meter);
    const reading=document.createElement('aside');
    reading.className='topic-reading';
    reading.setAttribute('aria-hidden','true');
    track.append(reading);
    if(count<limit){
      const next=document.createElement('small');
      next.className='topic-next';
      next.textContent=({down:'↓',top:'↑',left:'←',right:'→'})[side];
      reading.append(next);
    }
    const z=Math.max(rect.elevation,...choices.map(c=>c.placement.rect.elevation))+2;
    const factor=Math.max(.45,Math.min(1.65,.42/scale));
    const projected = Math.max(.25, factor * scale);
    const columns = horizontal ? Math.min(compact ? 4 : 5, rows.length) : 1;
    if(horizontal)rows.forEach((row,i)=>row.style.gridRow=String(1+Math.floor(i/columns)));
    const available = horizontal ? Math.min(innerWidth - 24, compact ? 246 : 355) : Math.min(innerWidth - 24, compact ? 120 : 145);
    const width = horizontal
      ? Math.min(available / projected, Math.max(148 / projected, columns * 177))
      : Math.min(Math.min(available,Math.max(76,(stride-bandWidth(stride))*1.5)) / projected,285);
    track.style.setProperty('--topic-columns',columns);
    const labelWidth = width / columns;
    track.style.setProperty('--topic-width',width+'px');
    track.style.setProperty('--topic-font',Math.max(16,Math.min(21,(labelWidth-14)/7))+'px');
    topicStrip.dataset.side=side;
    Object.assign(topicStrip.style,{
      left:(dx?rect.x+rect.width*(dx+1)/2+dx*reach:at)+'px',top:(dy?rect.y+rect.height*(dy+1)/2+dy*reach:at)+'px',
      transform:'translateZ(calc('+z+'px + var(--topic-outline-lift, 0px))) scale('+factor+')',
    });
    track.style.gridAutoFlow='row';
    track.style.inset='auto';
    track.style.left=track.style.top='0px';
    track.style.translate=({down:'-50% 0%',top:'-50% -100%',left:'-100% -50%',right:'0% -50%'})[side];
    const handle=document.createElement('aside');
    handle.className='topic-move-band';
    handle.setAttribute('aria-hidden','true');
    handle.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4"/></svg>';
    const hint=document.createElement('span');
    hint.className='topic-rotate-tip';
    hint.dataset.input=touch?'touch':'mouse';
    hint.textContent=(rotationTips[locale]||rotationTips.en)[touch?1:0];
    const icon=document.createElement('i');
    icon.className='topic-format';
    icon.setAttribute('aria-hidden','true');
    hint.prepend(icon);
    track.append(handle);
    topicStrip.replaceChildren(track,hint);
    topicStrip.hidden=false;

    // Keep the visual strip inside the viewport without moving its gesture anchor.
    // Measure the projected local axes once, as perspective can skew both.
    const probes=Array.from({length:3},(_,i)=>{
      const probe=document.createElement('i');
      probe.style.cssText='position:absolute;width:0;height:0;left:'+(i===1?64:0)+'px;top:'+(i===2?64:0)+'px';
      topicStrip.append(probe);
      return probe;
    });
    const [o,x,y]=probes.map(node=>node.getBoundingClientRect());
    let box=track.getBoundingClientRect();
    probes.forEach(node=>node.remove());
    const margin=horizontal?30:24;
    const ruler=document.querySelector('.zoom-ruler')?.getBoundingClientRect();
    const right=ruler?.width && ruler.left>innerWidth/2 &&
      box.top<ruler.bottom && box.bottom>ruler.top ? ruler.left : innerWidth;
    if(box.width>right-margin*2){
      track.style.setProperty('--topic-width',(width*(right-margin*2)/box.width-3)+'px');
      box=track.getBoundingClientRect();
    }
    const offset=(lo,hi,limit,pad)=>Math.max(pad-lo,Math.min(0,limit-pad-hi));
    const dockTop=document.getElementById('table-toolbox')?.getBoundingClientRect().top;
    const lower=dockTop>box.height+2*margin ? dockTop : innerHeight;
    const ax=(x.left-o.left)/64, ay=(x.top-o.top)/64;
    const bx=(y.left-o.left)/64, by=(y.top-o.top)/64;
    const step=Math.max(.05,Math.abs(horizontal?by:ax));
    const room=readingSpace(touch);
    track.style.setProperty('--reading-space',room/step+'px');
    track.style.setProperty('--move-band',bandWidth(stride)/step+'px');
    track.style.setProperty('--mark-size',Math.min(21,bandWidth(stride)*.78)/step+'px');
    const determinant=ax*by-ay*bx;
    const placeTip=rotationGuide(track,hint,ruler,lower,side,{o,ax,ay,bx,by,determinant});
    // Translate the existing track, without rebuilding labels or measuring
    // the projected axes on pointermove. Clamp to the usable viewport.
    const position=along=>{
      if(Math.abs(determinant)<=.002)return;
      const delta=(along-at)/factor;
      const dx=(horizontal?ax:bx)*delta,dy=(horizontal?ay:by)*delta;
      const outer=room+(count<limit?19:2);
      const move=bandWidth(stride)+3;
      const screenX=dx+offset(box.left+dx-(side==='left'?outer:side==='right'?move:0),
        box.right+dx+(side==='right'?outer:side==='left'?move:0),right,horizontal?margin:4);
      const screenY=dy+offset(box.top+dy-(side==='top'?outer:side==='down'?move:0),
        box.bottom+dy+(side==='down'?outer:side==='top'?move:0),lower,horizontal?4:margin);
      const localX=(screenX*by-screenY*bx)/determinant;
      const localY=(screenY*ax-screenX*ay)/determinant;
      track.style.transform='translate('+localX+'px,'+localY+'px)';
      return {x:screenX,y:screenY};
    };
    return {rows,position,handle,placeTip};
  }

  function makeTopicOption(blocks,disabled=false) {
    const row=document.createElement('div');
    row.dataset.topicOption=blocks.map(block=>block.id).join(',');
    row.setAttribute('role','option');
    row.setAttribute('aria-disabled',String(disabled));
    row.textContent=blocks.map(block=>block.title).join(' + ');
    return row;
  }

  return topicGesture;
}
