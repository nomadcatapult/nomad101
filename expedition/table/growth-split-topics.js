import { sequentialRanges } from './module-paper-content.js?v=2.0.21';
import { projectRun } from './module-paper-grid.js?v=compact-release1';

// Normal direction is always measured from the seam outwards.
export function formatAt(side,box,x,y){
  const t=side==='top'||side==='down' ? (y-box.top)/box.height : (x-box.left)/box.width;
  if(t<0 || t>1 || !Number.isFinite(t))return;
  return (side==='top'||side==='left' ? 1-t : t)<.5 ? 'tall' : 'wide';
}

// Distances are projected CSS pixels. Each depth starts with a short positioning
// band, then a wider choice band. The return threshold avoids boundary jitter.
const bandWidth=stride=>Math.min(42,stride*.54);
const bandStart=(count,stride)=>7+stride*(count-1);
export function pullPhase(depth,count,stride,previous){
  const split=bandStart(count,stride)+bandWidth(stride);
  return depth>=split-(previous==='choose'?4:0) ? 'choose' : 'position';
}

const topicLabels = {ru:'Темы листа',en:'Sheet topics',id:'Topik lembar',es:'Temas de la hoja'};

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
  anchorFor, outline, proposeModule, slideProposal, available, readPlan,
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
    function cancelDwell(){
      clearTimeout(session?.timer);
      if(session)session.zone=null;
      delete topicStrip.dataset.hoverFormat;
    }
    function dwell(zone){
      if(session.zone===zone)return;
      cancelDwell();
      if(!zone)return;
      topicStrip.dataset.hoverFormat=session.zone=zone;
      if(zone===session.orientation)return;
      const active=session;
      session.timer=setTimeout(()=>{
        if(active!==session || session.zone!==zone || topicStrip.hidden || !topicStrip.isConnected)return;
        session.orientation=zone;
        move(null,0,0,session.pointer);
      },250);
    }
    function hide(){
      cancelDwell();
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
      const overMenu= overHandle || session.boxes?.some(b=>event.clientX>=b.left-6 && event.clientX<=b.right+6 &&
        event.clientY>=b.top-6 && event.clientY<=b.bottom+6);
      // Keep lateral travel in the same band until the pointer returns to the seam.
      const reach=((p[current.n]-current.fixed)*current.sign-session.inset)*session.scale;
      const corner=Math.max(current.lo-p[current.a],p[current.a]-current.hi)*session.scale;
      const tracking=session.rows && reach>=7 && !(reach<36 && corner>80 && session.count>1);
      const hit=overMenu || tracking ? {run:current,at:session.landing.at}
        : projectRun(session.runs,p,current,session.scale);
      const {run,at}=hit;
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
      if(depth<(session.rows?2:7)){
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
      // Wide side labels can reach into the next band. Keep their centre
      // selectable, even when the ruler shifts the entire strip inward.
      const outerEdge=vertical && onLabel &&
        (sign>0 ? onLabel.right-event.clientX : event.clientX-onLabel.left)<onLabel.width*.23;
      // Follow the visible band even beyond its ends. The toolbar can
      // push it inward far enough to cross a nominal depth boundary.
      const returning=tracking && current===run && handle && !onLabel &&
        (vertical ? event.clientX>=handle.left && event.clientX<=handle.right
                  : event.clientY>=handle.top && event.clientY<=handle.bottom);
      if(!overHandle && !returning && (!onLabel || outerEdge)){
        while(count<limit && depth>=bandStart(count+1,stride))count++;
        while(count>1 && depth<bandStart(count,stride)-5)count--;
      }
      const previous=session.count===count ? session.phase : null;
      if(!previous)cancelDwell();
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
      const phase=previous && (overHandle || returning) ? 'position' :
        previous && onLabel ? 'choose' : pullPhase(depth,count,stride,previous);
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
        cancelDwell();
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
        const centre=bandStart(count,stride)+bandWidth(stride);
        const strip=printTopics(rect,side,choices,axis.scale,centreAt,middle,count,limit,
          session.inset+centre/axis.scale,stride);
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
      if(changed || (previous==='position' && phase==='choose') || !session.origin){
        session.boxes=session.rows.map(row=>row.getBoundingClientRect());
        session.handleBox=session.handle.getBoundingClientRect();

      }
      // All distances refer to displayed labels, including camera perspective,
      // varying line counts and viewport clamping. Ignore the captured target.
      dwell(phase==='position' ? formatAt(side,session.handleBox,event.clientX,event.clientY) : null);
      let selected=-1,best=Infinity;
      const x=event.clientX,y=event.clientY;
      for(const [i,box] of session.boxes.entries()){
        if(!box.width)continue;
        const distance=Math.hypot(Math.max(box.left-x,0,x-box.right),Math.max(box.top-y,0,y-box.bottom));
        if(distance<best){best=distance;selected=i;}
      }
      if(selected<0)return;
      if((phase==='position' && !changed) && choices[session.selected])selected=session.selected;
      let choice=choices[selected];
      // Past the last depth stop the whole leaf can leave the seam. Keep the
      // drag continuous and keep the menu fixed while aiming at a topic.
      const beyond=Math.max(0,depth-(bandStart(limit,stride)+stride+12));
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
        session={tab,runs,run,grip,line,scale,inset:(grab[run.n]-run.fixed)*run.sign};
        move(side,0,0,{clientX:start.x,clientY:start.y});
      },
      move,
      finish(...args){
        const choice=move(...args);
        return session?.phase==='choose' ? choice : undefined;
      },
      end(){
        cancelDwell();
        session?.tab.style.removeProperty('opacity');
        session?.tab.style.removeProperty('pointer-events');
        session?.grip.remove();
        session?.line.remove();
        session=undefined;
        hide();
      },
    };
  }

  function printTopics(rect,side,choices,scale,at,middle,count,limit,reach,stride) {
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
    if(count<limit){
      const next=document.createElement('small');
      next.className='topic-next';
      next.textContent=({down:'↓',top:'↑',left:'←',right:'→'})[side];
      track.append(next);
    }
    const z=Math.max(rect.elevation,...choices.map(c=>c.placement.rect.elevation))+2;
    const factor=Math.max(.45,Math.min(1.65,.42/scale));
    const projected = Math.max(.25, factor * scale);
    const columns = horizontal ? Math.min(compact ? 4 : 5, rows.length) : 1;
    if(horizontal)rows.forEach((row,i)=>row.style.gridRow=String(1+Math.floor(i/columns)));
    const available = horizontal ? Math.min(innerWidth - 24, compact ? 246 : 355) : Math.min(innerWidth - 24, compact ? 120 : 145);
    const width = Math.min((horizontal ? available : Math.min(available,Math.max(76,(stride-bandWidth(stride))*1.5))) / projected, columns * (horizontal ? (rows.length===1?300:177) : 285));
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
    track.style.setProperty('--move-band',bandWidth(stride)/projected+'px');
    const handle=document.createElement('aside');
    handle.className='topic-move-band';
    handle.setAttribute('aria-hidden','true');
    for(const shape of ['tall','wide']){
      const zone=document.createElement('i');
      zone.dataset.shape=shape;
      zone.className='topic-format';
      zone.textContent='✥';
      handle.append(zone);
    }
    track.append(handle);
    topicStrip.replaceChildren(track);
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
    const margin=horizontal?28:22;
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
    const determinant=ax*by-ay*bx;
    // Translate the existing track, without rebuilding labels or measuring
    // the projected axes on pointermove. Clamp to the usable viewport.
    const position=along=>{
      if(Math.abs(determinant)<=.002)return;
      const delta=(along-at)/factor;
      const dx=(horizontal?ax:bx)*delta,dy=(horizontal?ay:by)*delta;
      const screenX=dx+offset(box.left+dx,box.right+dx,right,margin);
      const screenY=dy+offset(box.top+dy,box.bottom+dy,lower,horizontal?22:margin);
      const localX=(screenX*by-screenY*bx)/determinant;
      const localY=(screenY*ax-screenX*ay)/determinant;
      track.style.transform='translate('+localX+'px,'+localY+'px)';
      return {x:screenX,y:screenY};
    };
    return {rows,position,handle};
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
