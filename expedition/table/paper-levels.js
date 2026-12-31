import {moduleContent} from './paper-measure.js?v=142f';

// A short-lived ink impression lives inside the same cropped and rotated
// paper. It has no links, selection, hit geometry, layout or reading order.
const inkMotion=new WeakMap();
const retiring=new WeakMap();
function inkBox(node,surface){
  let x=0,y=0;
  for(let el=node;el && el!==surface;el=el.offsetParent){x+=el.offsetLeft;y+=el.offsetTop;}
  return {x,y,right:x+node.offsetWidth,bottom:y+node.offsetHeight};
}
function protectLiveInk(surface,rows){
  const pending=retiring.get(surface);
  if(!pending?.size)return;
  // Reflow can move another word into the patch where an old line is
  // fading. Remove only that impression before the next paint.
  const live=rows.filter(({node})=>!node.hidden && node.offsetHeight)
    .flatMap(({node})=>node.matches('.overview-plate')?[...node.children].filter(n=>!n.hidden):[node])
    .map(node=>inkBox(node,surface));
  for(const [cancel,box] of [...pending].reverse()){
    if(live.some(b=>b.x<box.right && box.x<b.right && b.y<box.bottom && box.y<b.bottom))cancel();
    else live.push(box);
  }
}
function changeInk(rows,from,to,surface,height){
  if(!rows || from===to || !surface?.closest?.('[data-habitat-phase]') ||
     matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  for(const {node,step} of rows){
    if((step<=from)===(step<=to) || !node.animate)continue;
    inkMotion.get(node)?.();
    if(step<=to){
      const enter=node.animate([
        {opacity:.4,color:'#006656',backgroundColor:'#66b89735'},
        {offset:.18,opacity:1,color:'#006656',backgroundColor:'#66b89745'},
        {offset:.55,opacity:1,color:'#006656',backgroundColor:'#66b89720'},
        {opacity:1,backgroundColor:'transparent'}
      ],{duration:1080,easing:'linear'});
      const cancel=()=>enter.cancel();
      enter.onfinish=enter.oncancel=()=>{if(inkMotion.get(node)===cancel)inkMotion.delete(node);};
      inkMotion.set(node,cancel);
    }else if(node.offsetHeight && (node.matches('p') && !node.children.length || node.matches('.table-paper-map,.sheet-height-facts,.overview-plate'))){
      const box=inkBox(node,surface),{x,y}=box;
      if(y>=height)continue;
      const stamp=document.createElement('span');
      stamp.inert=true;
      stamp.setAttribute('aria-hidden','true');
      const prose=node.matches('p');
      if(prose)stamp.dataset.recedingInk=node.textContent;
      else{
        // Retain the plate's appearance for the last fraction of the
        // withdrawal without mounting another button or a live link.
        stamp.dataset.recedingInk='';
        stamp.className='paper-flow';
        if(node.closest('.overview-plate')!==null)stamp.classList.add('withdraw-plate');
        const plate=node.cloneNode(true);
        for(const el of [plate,...plate.querySelectorAll('[data-article-block],[id]')]){
          el.removeAttribute('id');
          for(const attr of [...el.attributes])if(attr.name.startsWith('data-'))el.removeAttribute(attr.name);
        }
        for(const control of plate.querySelectorAll('a,button')){
          const caption=document.createElement('span');
          caption.textContent=control.textContent;
          control.replaceWith(caption);
        }
        stamp.append(plate);
      }
      const style=getComputedStyle(node);
      Object.assign(stamp.style,{left:x+'px',top:y+'px',width:node.offsetWidth+'px',
        height:Math.min(node.offsetHeight,height-y)+'px',maxHeight:'calc(100% - '+y+'px)',font:style.font,lineHeight:style.lineHeight});
      // Clip the departing ink at the original line boxes. Each fragment
      // keeps the paragraph's wrapping, even if the live paper narrows.
      const line=parseFloat(style.lineHeight)||node.offsetHeight;
      const count=prose?Math.min(24,Math.max(1,Math.round(node.offsetHeight/line))):1;
      const motions=new Map();
      const pending=retiring.get(surface)??new Map();
      const cancel=()=>{
        pending.delete(cancel);
        for(const [animation,piece] of motions){animation.cancel();piece.remove();}
      };
      const fragment=document.createDocumentFragment();
      for(let index=count-1;index>=0;index--){
        const piece=index===0?stamp:stamp.cloneNode(true);
        const start=index*line;
        if(start>=height-y)continue;
        const bottom=index===count-1?'100%':(start+line)+'px';
        if(prose)piece.style.clipPath='polygon(0 '+start+'px,100% '+start+'px,100% '+bottom+',0 '+bottom+')';
        fragment.append(piece);
        const wait=(count-1-index)*Math.min(100,460/count);
        const exit=piece.animate([
          {color:'#392b1e',opacity:1},
          {offset:.18,color:'#b1371f',opacity:1},
          {offset:.53,color:'#b1371f',opacity:1},
          {color:'#bc4b2d',opacity:0}
        ],{duration:480,delay:wait,fill:'backwards'});
        motions.set(exit,piece);
        exit.onfinish=exit.oncancel=()=>{
          piece.remove();motions.delete(exit);
          if(!motions.size)pending.delete(cancel);
          if(!motions.size && inkMotion.get(node)===cancel)inkMotion.delete(node);
        };
      }
      surface.append(fragment);
      if(motions.size){
        retiring.set(surface,pending);
        pending.set(cancel,box);
        inkMotion.set(node,cancel);
      }
    }
  }
}

// Each step adds complete editorial paragraphs. Never derive the index from
// punctuation, headings, pictures, the number of wrapped lines or sheet area.
export function measuredLevels({leaf,level,steps,show,measure=()=>leaf.offsetHeight,prepare=()=>{},min=178,minWidth=230,frame=leaf,restoreRows,inkRows,map,initial=0,reading=i=>i,authoredLevels=false}){
  let last='',shown=initial;
  const cache=new Map();
  const paired=map?.closest?.('.overview-plate');
  const mapStart=paired?44:70;
  const mapRoom=width=>paired?42:map ? Math.max(0,Math.min(160,(width-62)*.68*153/370)-mapStart) : 0;
  function bounds(width){
    const key=width;
    if(cache.has(key))return cache.get(key);
    const old=frame.style.width,oldFlow=leaf.dataset.moduleFlow;
    const state=restoreRows?.map(row=>row.hidden);
    const sized=frame.hasAttribute?.('data-root-sized');
    if(restoreRows)frame.dataset.rootSized='';
    frame.style.width=width+'px';
    prepare(width);
    const oldMapHeight=map?.style.getPropertyValue('--map-ink-height');
    map?.style.removeProperty('--map-ink-height');
    show(0);
    const low=measure()+4;
    // Neighbouring paragraphs can occupy one line box in separate columns.
    // Give each real addition its own threshold, including on wide sheets.
    const thresholds=[Math.max(min,low)];
    for(let i=1;i<=steps;i++){
      show(i);
      thresholds.push(Math.max(thresholds[i-1]+12,measure()+4));
    }
    if(state){
      restoreRows.forEach((row,i)=>row.hidden=state[i]);
      frame.toggleAttribute('data-root-sized',sized);
    }else show(shown);
    if(oldFlow!==undefined)leaf.dataset.moduleFlow=oldFlow;
    if(oldMapHeight)map.style.setProperty('--map-ink-height',oldMapHeight);
    frame.style.width=old;
    // An author can paste a whole recipe into a single reading. Preserve
    // its text in the scrollable surface and reserve a reachable threshold
    // for each later addition, even on the narrowest sheet.
    if(authoredLevels)for(let i=0;i<=steps;i++){
      thresholds[i]=Math.min(thresholds[i],900-24*(steps-i));
    }
    const value={low:Math.min(900,thresholds[0]),high:Math.max(min,thresholds.at(-1)+mapRoom(width)),thresholds};
    if(cache.size>=48)cache.delete(cache.keys().next().value);
    cache.set(key,value);
    return value;
  }
  function levelAt(width,height){
    return Math.max(0,bounds(width).thresholds.findLastIndex(h=>h<=height+.01));
  }
  // A few missing units are often pointer rounding, especially at an angle.
  // Physically reach the next complete paragraph, including its bottom margin.
  // Never change what fits an existing saved size or a keyboard step.
  function settleHeight(width,height,startHeight=height){
    const {thresholds}=bounds(width);
    const i=thresholds.findIndex(h=>h>height);
    if(i<1 || thresholds[i]>900)return height;
    const next=thresholds[i],gap=next-height;
    // Ease into the last part of a long paragraph while growing. Limit
    // assistance by the distance travelled from the committed size too,
    // so a tiny adjustment never pulls a saved sheet out of shape.
    const reach=Math.min(12,(next-thresholds[i-1])*.16);
    const lift=Math.min((height-startHeight)/3,(3*reach-gap)/2,reach);
    return gap<=3 ? next : height+Math.max(0,Math.min(gap,lift));
  }
  function fit(width,height){
    if(last===width+'/'+height || !leaf.offsetWidth)return;
    last=width+'/'+height;
    const {thresholds}=bounds(width);
    prepare(width);
    // Keep the first complete thought and the safety paragraphs even for
    // previously saved sheets that are smaller than the new minimum.
    const next=levelAt(width,height);
    changeInk(inkRows,shown,next,leaf.parentElement,height);
    shown=next;
    show(shown);
    protectLiveInk(leaf.parentElement,inkRows);
    if(map)map.style.setProperty('--map-ink-height',(mapStart+Math.max(0,Math.min(mapRoom(width),height-thresholds.at(-1))))+'px');
    const overflow=measure()>height;
    leaf.parentElement.style.overflowY=overflow?'auto':'hidden';
    if(authoredLevels)leaf.parentElement.classList.toggle('sheet-reading',overflow);
    level.textContent='lvl '+reading(shown);
  }
  // Stop widening where even the full text has reached its last useful
  // line break. Keep this frontier independent of height so a diagonal
  // gesture cannot jump back when a new paragraph first fits.
  let widest;
  function maxWidth(height,proposedWidth){
    if(widest)return widest;
    const target=bounds(1080).high;
    if(proposedWidth && bounds(proposedWidth).high>target)return 1080;
    let left=minWidth,right=1080;
    while(left<right){
      const m=Math.floor((left+right)/2);
      if(bounds(m).high<=target)right=m;
      else left=m+1;
    }
    widest=left;
    return widest;
  }
  function reachableHeight(width){
    const {low,thresholds}=bounds(width);
    if(thresholds.at(-1)<=900)return Math.min(900,Math.max(low,thresholds.at(-1)+mapRoom(width)));
    return Math.max(low,thresholds.findLast(h=>h<=900)??low);
  }
  function sectionHeight(width, target, saved=false){
    const {low,thresholds}=bounds(width);
    const height=Math.max(low,Math.min(target,reachableHeight(width)));
    // Preserve a deliberate in-between proportion. A stock format is only a
    // reading budget: end at the last whole paragraph it can actually show.
    return saved?height:Math.min(height,thresholds[levelAt(width,height)]);
  }
  // A text editor's blank writing area is not a committed reading size.
  // On subsequent visits preserve the chosen proportions unless new line
  // wrapping would silently switch to a different authored paragraph.
  function authoredHeight(width,height,index){
    const {low,thresholds}=bounds(width);
    if(!Number.isInteger(index))return low;
    const wanted=Math.max(0,Math.min(index,steps));
    return levelAt(width,height)===wanted ? Math.max(low,Math.min(900,height)) : thresholds[wanted];
  }
  // The final map expands continuously once all paragraphs are visible.
  function readingHeight(width,height){
    const {thresholds}=bounds(width);
    return height>=thresholds.at(-1) ? height : thresholds[levelAt(width,height)];
  }
  return {leaf,level,readingHeight,sectionHeight,authoredHeight,settleHeight,steps:reading(steps),levelAt:(width,height)=>reading(levelAt(width,height)),fit,minHeight:w=>bounds(w).low,maxHeight:w=>bounds(w).high,maxWidth,reachableHeight};
}

export function sectionLeaf(panel,layoutById){
  // An old standalone sheet needs its own notice. A newly grouped page
  // may already carry that exact warning as a complete second section.
  const content=panel.blocks.map(b=>b.notice && panel.blocks.some(other=>
    other.kind==='warning' && other.paragraphs.includes(b.notice))?{...b,notice:undefined}:b);
  const leaf=moduleContent(content,panel.flow,layoutById);
  const authoredLevels=content.some(block=>block.authoredLevels);
  if(authoredLevels)for(const p of leaf.querySelectorAll('.module-prose p'))window.NomadPersonalReader.printText(p);
  const level=document.createElement('span');
  level.className='habitat-level';leaf.append(level);
  const sections=[...leaf.querySelectorAll('.module-content-block')];
  let count=0;
  const blocks=sections.map((section,index)=>{
    const spec=panel.blocks[index];
    const keep=spec.kind==='warning'||(!spec.authoredLevels && /warning|safety|danger|caution|risk/i.test(spec.id));
    // Join complete definition pairs for reading without changing the
    // persisted text offsets or touching a fragment missing either half.
    if(spec.terms)for(const line of section.querySelectorAll('.module-prose p')){
      const value=line.nextElementSibling;
      if(!value?.matches('p') || !spec.terms.some(t=>t.name===line.textContent && t.value===value.textContent))continue;
      const label=document.createElement('strong');
      label.textContent=line.textContent;
      value.prepend(label,' — ');
      line.remove();
    }
    const nodes=[...section.querySelectorAll('.module-prose p, .module-data-table')];
    // A complete first paragraph can have two authored readings. The short
    // one occupies the same place, even when returning from a higher level.
    // Never rewrite original partial ranges, inline links or safety notices.
    const first=nodes[0];
    const introduction=spec.introduction && !keep && !spec.from && first?.matches('p:not([data-warning])')
      && !first.childElementCount && first.textContent===spec.introduction.full ? {step:count++,...spec.introduction}:null;
    const tableRows=[];
    const rows=nodes.map((node,i)=>{
      if(spec.tableGroups && node.matches('.module-data-table')){
        const data=[...node.querySelectorAll('tbody tr')];
        if(data.length && data.length===spec.tableGroups.reduce((sum,n)=>sum+n,0)){
          const step=count;
          for(const length of spec.tableGroups){
            for(const row of data.splice(0,length))tableRows.push({node:row,step:count});
            count++;
          }
          return {node,step};
        }
      }
      if(spec.tableNote && node.textContent===spec.tableNote && tableRows.length && nodes[i-1]?.matches('.module-data-table')){
        return {node,step:tableRows.at(-1).step};
      }
      const pinned=keep||node.hasAttribute('data-warning');
      const heading=spec.headings?.includes(node.textContent);
      const tail=heading && nodes.slice(i+1).every(next=>next.hasAttribute('data-warning'));
      return {node,step:pinned?0:heading?(tail?Math.max(0,count-1):count):count++};
    });
    const images=[...section.querySelectorAll('figure:not(.module-data-table)')];
    const refs=section.querySelector('.module-citations');
    // Optional plates and citations have no separate L number. Attach them
    // to a completed paragraph, except on a single-paragraph sheet where
    // they are part of its first complete edition.
    return {section,rows,images,refs,tableRows,introduction,diagram:spec.kind==='study-level'};
  });
  const steps=Math.max(0,count-1);
  function show(n){
    for(const {section,rows,images,refs,tableRows,introduction,diagram} of blocks){
      for(const {node,step} of tableRows)node.hidden=n<step;
      let visible=false;
      for(const {node,step} of rows){
        const alternate=introduction && node===rows[0].node;
        if(alternate){
          const text=n<=introduction.step?introduction.short:introduction.full;
          if(node.textContent!==text)node.textContent=text;
        }
        node.hidden=(alternate?introduction.step:step)>n;
        if(!node.hidden)visible=true;
      }
      section.hidden=!visible;
      for(const [i,image] of images.entries())image.hidden=n<rows[Math.min(diagram?0:i+1,rows.length-1)]?.step;
      if(refs)refs.hidden=rows.some(row=>row.step>n)||tableRows.some(row=>row.step>n);
    }
  }
  return {...measuredLevels({leaf,level,steps,show,authoredLevels,min:124,inkRows:blocks.flatMap(block=>block.rows),prepare:w=>leaf.dataset.moduleFlow=w<438?'stack':panel.flow}),generic:true};
}

// The root reader already owns the live map, related links and 3D controls.
// Measure their actual full layout in place and restore hidden states before
// the next paint. No duplicate DOM, textures or event listeners.
export function rootLevels({paper,content,baseRows:rows,facts=[],level}){
  const intro=rows.find(row=>row.matches('.growth-root-intro')||row.querySelector('.growth-root-intro'));
  if(!intro)return {level,fit(){}};
  const groups=[[intro]];
  const replacement=intro.querySelector('[data-overview-full]');
  const brief=replacement?.previousElementSibling;
  const readings=[0];
  const append=(row,increment=1)=>{
    groups.push([row]);
    readings.push(readings.at(-1)+increment);
  };
  for(const row of rows){
    if(row===intro)continue;
    if(row.matches('[data-warning],.warning')||row.querySelector('[data-warning],.warning')){
      groups[0].push(row);
    }else if(row.matches('.module-citations,.table-paper-relatives,[data-paper-map]')){
      groups.at(-1).push(row);
    }else append(row);
  }
  // Before the first resize the overview is measured with all its rows.
  const initial=groups.length-1;
  level.textContent='lvl '+readings[initial];
  if(replacement)append(replacement);
  let rangeMap=facts.find(row=>row.matches('.table-paper-map'));
  for(const fact of facts){
    append(fact,fact.matches('.table-paper-map')?0:1);
    if(!fact.matches('.overview-plate'))continue;
    // Keep the second reading accessible before the map. The map enters
    // at a compact size and fills its remaining paper continuously.
    const second=fact.querySelectorAll('[data-height-row]')[1];
    if(second){second.hidden=true;append(second);}
    rangeMap=fact.querySelector('.table-paper-map');
    rangeMap.hidden=true;
    append(rangeMap,0);
  }
  return measuredLevels({leaf:content,frame:paper,level,initial,steps:groups.length-1,minWidth:275,reading:i=>readings[i],
    authoredLevels:paper.dataset.authoredLevels!==undefined,
    restoreRows:brief?[...groups.flat(),brief]:groups.flat(),
    inkRows:groups.flatMap((group,step)=>group.map(node=>({node,step}))),
    map:rangeMap,
    show(n){
      for(const [i,group] of groups.entries())for(const row of group)row.hidden=i>n;
      if(brief)brief.hidden=!replacement.hidden;
    },
    measure:()=>content.offsetTop+content.scrollHeight,
  });
}
