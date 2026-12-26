// A gap keeps the sheet physically independent. Project only the edges
// of the current article's stationary sheets, in the same world coordinates.
export function alignAcrossGap(rect,anchors,unit,canAlign=()=>true,capture=unit*.35) {
  const axes=[];
  for(const [axis,size,along,span] of [['x','width','y','height'],['y','height','x','width']]) {
    const targets=new Map();
    for(const {rect:other} of anchors) {
      const gap=Math.max(other[along]-rect[along]-rect[span],rect[along]-other[along]-other[span]);
      if(gap>18*unit) continue;
      for(const edge of [other[axis],other[axis]+other[size]]) {
        for(const target of [edge,edge-rect[size]]) {
          // With shared span only facing edges touch. Keep the tangent free.
          if(gap<=0 && (edge===other[axis])===(target===edge))continue;
          const distance=Math.abs(target-rect[axis]);
          if(distance>capture || targets.get(target)?.gap<=gap) continue;
          targets.set(target,{axis,target,edge,distance,gap,other,along,span});
        }
      }
    }
    axes.push([...targets.values()]);
  }
  // A projection of a third sheet can fall inside the second sheet.
  // Keep alternatives until the complete pose has passed collision checks.
  const [xs,ys]=axes;
  const pairs=xs.flatMap(x=>ys.map(y=>[x,y]));
  const score=pair=>pair[0].distance**2+pair[1].distance**2;
  pairs.sort((a,b)=>score(a)-score(b) || a[0].gap+a[1].gap-b[0].gap-b[1].gap);
  const singles=[...xs,...ys].sort((a,b)=>a.distance-b.distance || a.gap-b.gap);
  const choices=[...pairs,...singles.map(item=>[item])];
  for(const guides of choices) {
    const pose={...rect};
    for(const {axis,target} of guides) pose[axis]=target;
    if(anchors.some(({rect:b})=>pose.x+.02<b.x+b.width && pose.x+pose.width>b.x+.02 &&
      pose.y+.02<b.y+b.height && pose.y+pose.height>b.y+.02)) continue;
    if(canAlign(pose)) return {pose,guides};
  }
}

// For both grip and keyboard, a legal face or extension wins over the stock grid.
export function resolveSheetSnap(rect,anchors,unit,canAlign,capture,findJoin) {
  const alignment=alignAcrossGap(rect,anchors,unit,canAlign,capture);
  if(alignment) return {alignment};
  const preview=findJoin?.(rect,anchors);
  if(!preview) return {};
  const {pose,parent,side}=preview;
  const other=anchors.find(row=>row.id===parent).rect;
  const vertical=side==='left' || side==='right';
  const edge=vertical ? other.x+(side==='right'?other.width:0) : other.y+(side==='down'?other.height:0);
  const guide={other,edge,axis:vertical?'x':'y',along:vertical?'y':'x',span:vertical?'height':'width'};
  return {preview,gridGuide:{pose,guides:[guide]}};
}

export function createSnapGuides({layer,rootElement,entries,articleId}) {
  const highlighted=new Set(), lines=[];
  let owner;
  function clear(panelId) {
    if(panelId!==undefined && owner!==panelId) return;
    for(const el of highlighted) el.classList.remove('snap-relative');
    highlighted.clear();
    for(const line of lines.splice(0)) line.remove();
    owner=undefined;
  }
  function show(panelId,anchors,alignment,scale=1) {
    if(owner!==panelId) {
      clear();
      owner=panelId;
      for(const {id} of [...anchors,{id:panelId}]) {
        const el=id==='root'?rootElement:entries.get(id)?.element;
        if(el) { highlighted.add(el); el.classList.add('snap-relative'); }
      }
      const card=articleId && layer.ownerDocument.querySelector('.board-card[data-card="'+CSS.escape(articleId)+'"]');
      if(card){highlighted.add(card);card.classList.add('snap-relative');}
      for(const el of highlighted)el.style.setProperty?.('--family-stroke',Math.max(.7,Math.min(5,1.35/scale))+'px');
    }
    const guides=alignment?.guides??[];
    while(lines.length>guides.length) lines.pop().remove();
    guides.forEach(({axis,edge,along,span,other},i)=>{
      if(!lines[i]) {
        const line=layer.ownerDocument.createElement('div');
        line.setAttribute('aria-hidden','true');
        layer.append(line);
        lines.push(line);
      }
      const {pose}=alignment,vertical=axis==='x';
      const start=Math.min(pose[along],other[along])-8;
      const length=Math.max(pose[along]+pose[span],other[along]+other[span])+8-start;
      lines[i].className=vertical?'snap-guide is-vertical':'snap-guide';
      lines[i].style[vertical?'borderLeftWidth':'borderTopWidth']=Math.max(.9,1.6/scale)+'px';
      lines[i].style[vertical?'borderTopWidth':'borderLeftWidth']='0';
      Object.assign(lines[i].style,{
        left:(vertical?edge:start)+'px',top:(vertical?start:edge)+'px',
        width:(vertical?0:length)+'px',height:(vertical?length:0)+'px',
        transform:'translateZ('+(Math.max(pose.elevation,other.elevation)+4)+'px)',
      });
    });
  }
  return {show,clear,resolve:resolveSheetSnap};
}
