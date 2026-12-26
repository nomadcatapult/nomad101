import { sequentialRanges } from './module-paper-content.js?v=91';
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
const bandWidth=stride=>Math.min(42,stride*.5);

// Keep a distinct length of leather for every finished size. The new grip
// opens beneath the previous tray, even when the new options are shorter.
export const nextFold=(start,edge)=>Math.max(start+64,edge-17);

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
  const regions=[...track.children].filter(n=>n.className!=='topic-folds')
    .map(node=>node.getBoundingClientRect());
  const left=Math.min(...regions.map(r=>r.left)),right=Math.max(...regions.map(r=>r.right));
  const top=Math.min(...regions.map(r=>r.top)),bottom=Math.max(...regions.map(r=>r.bottom));
  const papers=[...document.querySelectorAll('.table-paper[data-paper-card],.collection-book')]
    .map(node=>node.getBoundingClientRect()).filter(r=>r.width && r.height);
  const gap=12;
  const edge=ruler?.width && ruler.left>innerWidth/2 ? ruler.left-26 : innerWidth;
  const spine=track.querySelector('.topic-folds')?.getBoundingClientRect();
  const clamp=(x,end)=>Math.max(gap,Math.min(end-gap,x));
  let previousSide;
  return ({x=0,y=0}={},pointer,pan={x:0,y:0})=>{
    // Camera motion translates the entire assembly, including the hint's
    // parent. Tangential motion only slides the tray. Keep them separate.
    x+=pan.x;
    y+=pan.y;
    const cx=clamp(x+(left+right-width)/2,edge-width);
    const cy=clamp(y+(top+bottom-height)/2,lower-height);
    const above=[cx,y+top-height-20],below=[cx,y+bottom+20];
    // If a paper edge sits under the legend, let the legend clear that edge.
    for(const r of papers){
      if(cx+width+gap<=r.left+pan.x || cx-gap>=r.right+pan.x)continue;
      if(Math.abs(above[1]-r.top-pan.y)<32)above[1]=Math.min(above[1],r.top+pan.y-height-gap);
      if(Math.abs(below[1]+height-r.bottom-pan.y)<32)below[1]=Math.max(below[1],r.bottom+pan.y+gap);
    }
    const places=side==='down'?[below,above]:[above,below];
    if(spine && (side==='down' || side==='top')){
      const around=clamp(y+(spine.top+spine.bottom-height)/2,lower-height);
      places.splice(1,0,[x+spine.right+gap,around],[x+spine.left-width-gap,around]);
    }
    const beside=[[x+right+gap,cy],[x+left-gap-width,cy]];
    if(innerWidth>innerHeight && innerHeight<500)places.unshift(...beside);
    else places.push(...beside);
    const fits=([u,v])=>u>=gap && u+width<=innerWidth-gap && v>=gap && v+height<=innerHeight-gap;
    const clear=([u,v])=>pointer.clientX<u-30 || pointer.clientX>u+width+30 ||
      pointer.clientY<v-30 || pointer.clientY>v+height+30;
    const outsideFolds=([u,v])=>!spine || u+width<=spine.left+x || u>=spine.right+x ||
      v+height<=spine.top+y || v>=spine.bottom+y;
    const blank=([u,v])=>outsideFolds([u,v]) && papers.every(r=>u+width+gap<=r.left+pan.x || u-gap>=r.right+pan.x ||
      v+height+gap<=r.top+pan.y || v-gap>=r.bottom+pan.y);
    const free=places.filter(fits);
    const safe=free.filter(p=>clear(p) && p[0]+width<=edge-gap && p[1]+height<=lower-gap);
    const last=places[previousSide];
    const chosen=(safe.includes(last) && blank(last) && last) || safe.find(blank) || safe.find(outsideFolds) || safe[0] || free.find(clear) || free[0] ||
      [cx,pointer.clientY>innerHeight/2?gap:innerHeight-gap-height];
    previousSide=places.indexOf(chosen);
    const [u,v]=chosen;
    const dx=u-o.left-pan.x,dy=v-o.top-pan.y;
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
      if(session?.follow)cancelAnimationFrame(session.follow);
      pullOutline.hidden=topicStrip.hidden=true;
      delete pullOutline.dataset.topicFormat;
      delete pullOutline.dataset.count;
      pullOutline.replaceChildren();
      topicStrip.replaceChildren();
      if(session)session.boxes=undefined;
    }
    function follow(){
      if(!a08.followGrip || !session.track)return;
      // One bounded move per reveal. Holding still near an edge never
      // generates pointer input, opens another tray or starts an endless pan.
      const {track,handle,pointer}=session;
      const parts=[handle,track,track.querySelector('.topic-reading')];
      const bounds=parts.map(n=>n.getBoundingClientRect());
      const box={
        left:Math.min(...bounds.map(r=>r.left)),right:Math.max(...bounds.map(r=>r.right)),
        top:Math.min(...bounds.map(r=>r.top)),bottom:Math.max(...bounds.map(r=>r.bottom)),
      };
      const frame={left:0,right:innerWidth,top:0,bottom:innerHeight};
      const ruler=document.querySelector('.zoom-ruler')?.getBoundingClientRect();
      if(ruler?.width && ruler.left>innerWidth/2 && box.top<ruler.bottom && box.bottom>ruler.top)frame.right=ruler.left-24;
      const dock=document.getElementById('table-toolbox')?.getBoundingClientRect();
      if(dock?.height && dock.top>innerHeight/2 && box.left<dock.right && box.right>dock.left)frame.bottom=dock.top-28;
      const {x,y}=followOffset(box,frame);
      if(Math.hypot(x,y)<2)return;
      const point={x:pointer.clientX,y:pointer.clientY};
      const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
      const began=performance.now();
      let placed=0;
      const step=now=>{
        if(session?.track!==track || topicStrip.hidden)return;
        const t=reduced?1:Math.min(1,Math.max(0,(now-began)/180));
        const amount=t*t*(3-2*t);
        a08.followGrip(point,x*(amount-placed),y*(amount-placed));
        placed=amount;
        session.pan={x:x*amount,y:y*amount};
        session.placeTip?.(session.origin,session.pointer,session.pan);
        if(t<1)session.follow=requestAnimationFrame(step);
      };
      session.follow=requestAnimationFrame(step);
    }
    function move(initial,forward,along,event){
      if(!session||!event)return;
      const priorPointer=session.pointer;
      session.pointer={clientX:event.clientX,clientY:event.clientY};
      const current=session.run;
      const p=a08.toWorld(event,current.row.rect.elevation);
      // Labels own the pointer while it is over the printed menu. Beyond it,
      // project onto the complete perimeter again, with projectRun's hysteresis.
      const handle=session.boxes && session.handleBox;
      const tip=handle && session.local(event);
      const inside=(b,pad=0)=>tip.x>=b.left-pad && tip.x<=b.right+pad && tip.y>=b.top-pad && tip.y<=b.bottom+pad;
      const overHandle=handle && inside(handle);
      const overMenu=overHandle || session.boxes?.some(b=>inside(b,6));
      // Keep lateral travel in the same band until the pointer returns to the seam.
      // When the viewport pushes a menu back onto the sheet the visible
      // selection band still owns the pointer, even inside the physical edge.
      const axisPoint=tip?.[current.n];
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
      const neck=Math.max(39,Math.max(0,session.inset)+Math.max(0,depth)/axis.scale+7);
      grip.style.width=neck+'px';
      grip.style.setProperty('--step',neck/5+'px');
      grip.style.setProperty('--drop',Math.min(13,Math.max(1,z-1))+'px');
      place(grip,fixed+sign*neck/2,at);
      place(line,fixed+sign*2,(lo+hi)/2);
      line.style.width=(vertical?4:hi-lo)+'px';
      line.style.height=(vertical?hi-lo:4)+'px';
      line.dataset.anchor=anchor.id;
      line.dataset.side=side;
      if(depth<(session.rows?2:4) && !(session.rows && current===run && visibleReach>=2)){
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
        session.stops=[0,4];
        session.armed=true;
        session.count=1;

      }
      // Depth selects a window size. Lateral motion selects the window,
      // even after crossing the release threshold. Only unprinted topics count.
      const {groups,limit,landing}=session;
      const stride=84;
      let count=session.count;

      // Moving back onto a visible label selects it, even when the menu was
      // shifted by the ruler. Retracting to the grip always cancels above.
      const onLabel=session.boxes?.find(b=>inside(b));
      const progress=sign*axisPoint;
      const back=handle && sign*(vertical?(sign>0?handle.right:handle.left):(sign>0?handle.bottom:handle.top));
      // Lock to the chosen seam and its tangential coordinate while reading.
      // Only motion back towards the grip can re-enter placement.
      const returning=handle && progress<back-4 && !onLabel;
      // A long sequence can reach the viewport edge. Once clamped, allow
      // another outward stroke from the labels, never a cascade at rest.
      if(onLabel || overHandle)session.armed=true;
      if(session.boxes && !onLabel && !overHandle){
        const arrow=session.arrowBox;
        const end=arrow && inside(arrow) ? sign*(vertical?(arrow.left+arrow.right):(arrow.top+arrow.bottom))/2-3
          : readingEnd(session.boxes,side,session.touch);
        if(progress>=end && count<limit && (session.armed || depth>=session.lastStop+bandWidth(stride)+16)){
          session.armed=false;
          session.lastStop=depth;
          session.stops[count+1]=nextFold(session.stops[count],depth-(progress-end));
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
      const phase=previous ? (overHandle || returning?'position':'choose')
        : pullPhase(depth,session.stops[count],stride);
      // Integrate only displacement inside a positioning band. Selection
      // travel on the preceding size must not offset the next sheet.
      if(phase==='position' && previous==='choose'){
        session.shift=p[a]-landing.at;
      }else if(phase==='position' && previous==='position'){
        session.shift+=p[a]-a08.toWorld(priorPointer,rect.elevation)[a];
      }
      session.lastAlong=p[a];
      session.phase=phase;
      session.count=count;
      const centreAt=landing.at+session.shift;
      const exposed=Math.max(16,Math.max(0,session.inset)+session.stops[1]/axis.scale+6);
      grip.style.width=exposed+'px';
      grip.style.setProperty('--step',exposed/5+'px');
      place(grip,fixed+sign*exposed/2,Math.max(lo+18,Math.min(hi-18,centreAt)));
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
      const trayZ=Math.max(rect.elevation-11,...choices.map(c=>c.placement.rect.elevation))+.8;
      grip.style.setProperty('--drop',Math.min(13,Math.max(-13,z-trayZ))+'px');
      // Changing format doesn't change the contents or the menu hit boxes.
      const changed=!session.visibleGroup || !previous;
      session.visibleGroup=choices;
      if(changed){
        const middle=Math.floor(choices.length/2);
        if(session.follow)cancelAnimationFrame(session.follow);
        session.pan=undefined;
        const centre=session.stops[count]+bandWidth(stride);
        const strip=printTopics(rect,side,choices,axis.scale,centreAt,middle,count,limit,
          Math.max(0,session.inset)+centre/axis.scale,stride,session.touch,session.stops,trayZ);
        Object.assign(session,strip);
      }
      if(changed || centreAt!==session.printAt){
        session.printAt=centreAt;
        session.origin=session.position(centreAt);
      }
      session.placeTip?.(session.origin,event,session.pan);
      if(changed)follow();
      // All distances refer to displayed labels, including camera perspective,
      // varying line counts and viewport clamping. Ignore the captured target.

      let selected=-1,best=Infinity;
      const {x,y}=session.local(event);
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
      const beyond=count===limit?Math.max(0,sign*(vertical?x:y)-readingEnd(session.boxes,side,session.touch)):0;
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
        for(const fold of tab.firstElementChild?.children??[])grip.append(fold.cloneNode());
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
        if(session && session.pointer.clientX===event.clientX && session.pointer.clientY===event.clientY){
          if(session.phase==='choose' && !pullOutline.hidden)return session.preview;
          if(Math.hypot(forward,along)>=5)session.park=true;
          return;
        }
        const choice=move(side,forward,along,event);
        if(session?.phase==='choose' && choice)return choice;
        if(session && Math.hypot(forward,along)>=5)session.park=true;
      },
      end(){
  
        if(session?.follow)cancelAnimationFrame(session.follow);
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

  function printTopics(rect,side,choices,scale,at,middle,count,limit,reach,stride,touch,stops,z) {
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
    meter.textContent=count+' / '+limit;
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
    const factor=Math.min(7,.68/scale);
    const projected = Math.max(.24, factor * scale);
    const columns = horizontal ? Math.min(compact ? (rows.length===4?2:3) : 5, rows.length) : 1;
    if(horizontal)rows.forEach((row,i)=>row.style.gridRow=String(1+Math.floor(i/columns)));
    const available = horizontal ? Math.min(innerWidth - (compact?117:48), compact ? 340 : 610) : Math.min(innerWidth - 24, compact ? 143 : 182);
    const width = horizontal
      ? Math.min(available, Math.max(compact?174:260, columns * 137)) / projected
      : available / projected;
    track.style.setProperty('--topic-columns',columns);
    const labelWidth = width*projected / columns;
    track.style.setProperty('--topic-width',width+'px');
    track.style.setProperty('--topic-font',Math.max(11.5,Math.min(14,(labelWidth-9)/7))/projected+'px');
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
    if(horizontal && count>1 && compact)hint.style.maxWidth='90px';
    if(horizontal && !compact && innerHeight<500)hint.style.maxWidth='118px';
    hint.dataset.input=touch?'touch':'mouse';
    hint.textContent=(rotationTips[locale]||rotationTips.en)[touch?1:0];
    const icon=document.createElement('i');
    icon.className='topic-format';
    icon.setAttribute('aria-hidden','true');
    hint.prepend(icon);
    handle.append(meter);
    track.append(handle);
    // Finished sizes stay sewn into the strap. No detached menu or
    // duplicated unselected paper under the active leaf.
    const history=document.createElement('aside');
    history.className='topic-folds';
    for(let i=1;i<count;i++){
      const fold=document.createElement('b');
      fold.textContent=i+' / '+limit;
      fold.style.setProperty('--fold-size',(stops[i+1]-stops[i])/projected+'px');
      history.append(fold);
    }
    if(count>1)track.append(history);
    const arrow=document.createElement('i');
    arrow.className='topic-unfold';
    arrow.textContent=({down:'↓',top:'↑',left:'←',right:'→'})[side];
    handle.append(arrow);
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
    const margin=horizontal?12:9;
    const ruler=document.querySelector('.zoom-ruler')?.getBoundingClientRect();
    const right=ruler?.width && ruler.left>innerWidth/2 &&
      box.top<ruler.bottom && box.bottom>ruler.top ? ruler.left : innerWidth;
    if(box.width>right-margin*2){
      track.style.setProperty('--topic-width',(width*(right-margin*2)/box.width-3)+'px');
      box=track.getBoundingClientRect();
    }
    const dockTop=document.getElementById('table-toolbox')?.getBoundingClientRect().top;
    const lower=dockTop>box.height+2*margin ? dockTop-22 : innerHeight;
    const ax=(x.left-o.left)/64, ay=(x.top-o.top)/64;
    const bx=(y.left-o.left)/64, by=(y.top-o.top)/64;
    const step=Math.max(.05,horizontal?Math.hypot(bx,by):Math.hypot(ax,ay));
    const room=readingSpace(touch);
    track.style.setProperty('--reading-space',room/step+'px');
    track.style.setProperty('--move-band',bandWidth(stride)/step+'px');
    track.style.setProperty('--mark-size',21/step+'px');
    if(!horizontal)track.style.minHeight='192px';
    const determinant=ax*by-ay*bx;
    const placeTip=rotationGuide(track,hint,ruler,lower,side,{o,ax,ay,bx,by,determinant});
    // Keep the printed piece attached in world space. Correct the camera
    // once on reveal instead of sliding the same tray back towards the seam.
    const position=along=>{
      if(Math.abs(determinant)<=.002)return {x:0,y:0};
      const delta=(along-at)/factor;
      const dx=(horizontal?ax:bx)*delta,dy=(horizontal?ay:by)*delta;
      const screenX=dx;
      const screenY=dy;
      const localX=(screenX*by-screenY*bx)/determinant;
      const localY=(screenY*ax-screenX*ay)/determinant;
      shiftX=localX;shiftY=localY;
      track.style.transform='translate('+localX+'px,'+localY+'px)';
      return {x:screenX,y:screenY};
    };
    // Invert the same perspective as the table, rather than intersecting
    // overlapping screen rectangles after an orbit. Geometry is measured
    // once per group. A camera update requires no further layout reads.
    const widthInPlane=track.offsetWidth,heightInPlane=track.offsetHeight;
    const x0=(dx?rect.x+rect.width*(dx+1)/2+dx*reach:at);
    const y0=(dy?rect.y+rect.height*(dy+1)/2+dy*reach:at);
    const lift=parseFloat(getComputedStyle(topicStrip).getPropertyValue('--topic-outline-lift'))||0;
    const hScale=Math.hypot(ax,ay),vScale=Math.hypot(bx,by);
    const metrics=node=>({
      left:node.offsetLeft*hScale,top:node.offsetTop*vScale,width:node.offsetWidth*hScale,
      right:(node.offsetLeft+node.offsetWidth)*hScale,bottom:(node.offsetTop+node.offsetHeight)*vScale,
    });
    let shiftX=0,shiftY=0;
    const local=event=>{
      const p=a08.toWorld(event,z+lift);
      return {
        x:((p.x-x0)/factor-shiftX+widthInPlane*(1-dx)/2)*hScale,
        y:((p.y-y0)/factor-shiftY+heightInPlane*(1-dy)/2)*vScale,
      };
    };
    const arrowBox=count<limit && metrics(reading);
    if(arrowBox){
      if(horizontal){arrowBox.left=widthInPlane*hScale/2-20;arrowBox.right=arrowBox.left+40;}
      else{arrowBox.top=heightInPlane*vScale/2-20;arrowBox.bottom=arrowBox.top+40;}
    }
    return {track,rows,position,handle,placeTip,local,boxes:rows.map(metrics),handleBox:metrics(handle),arrowBox};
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
