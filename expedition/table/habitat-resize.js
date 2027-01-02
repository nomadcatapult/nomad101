const names={
  ru:['Слева сверху','Справа сверху','Слева снизу','Справа снизу','Размер стрелками, Delete закрывает минимальный лист'],
  en:['Top left','Top right','Bottom left','Bottom right','Arrow keys to resize, Delete to close at minimum size'],
  id:['Kiri atas','Kanan atas','Kiri bawah','Kanan bawah','Ubah ukuran dengan tombol panah, Delete untuk menutup pada ukuran terkecil'],
  es:['Superior izquierda','Superior derecha','Inferior izquierda','Inferior derecha','Ajusta con las flechas y pulsa Supr para cerrar con el tamaño mínimo'],
};

const W=230,H=178,clip=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
// Clip outward motion to the first complete layout on this drag ray.
// A smaller opposite dimension is an intentional change of aspect ratio.
// Recompute both dimensions before anchoring the stationary corner.
export function limitSheetSize(start,width,height,minHeight,maxHeight){
  if(!maxHeight || height<maxHeight(width))return {width,height};
  // Reflow changes the ink footprint. The previous paper area is not a
  // reading budget at the new width.
  if(width<start.width)return {width,height:maxHeight(width)};
  if(height<start.height){
    let lo=start.width,hi=width;
    for(let i=0;i<11 && hi-lo>.5;i++){
      const m=(lo+hi)/2;
      if(height>=maxHeight(m))hi=m;
      else lo=m;
    }
    width=height>=maxHeight(lo)?lo:hi;
    return {width,height:maxHeight(width)};
  }
  if(start.height>=maxHeight(start.width)){
    // A full sheet can still rewrap at a wider useful line break.
    if(width>start.width && maxHeight(width)<maxHeight(start.width))return {width,height:maxHeight(width)};
    return {width:start.width,height:Math.min(start.height,maxHeight(start.width))};
  }
  let lo=0,hi=1;
  const dw=width-start.width,dh=height-start.height;
  for(let i=0;i<11 && Math.max(dw,dh)*(hi-lo)>.5;i++){
    const m=(lo+hi)/2,w=start.width+dw*m,h=start.height+dh*m;
    if(h>=maxHeight(w))hi=m;
    else lo=m;
  }
  width=start.width+dw*hi;
  height=Math.max(minHeight?.(width)??H,Math.min(maxHeight(width),start.height+dh*hi));
  return {width,height};
}
export function resizePose(start,corner,dx,dy,minHeight,minWidth=W,maxHeight,maxWidth,reachableHeight,settleHeight){
  const left=corner.endsWith('w'),top=corner.startsWith('n');
  const c=Math.cos(start.rotation||0),s=Math.sin(start.rotation||0);
  const rawW=start.width+(left?-1:1)*(c*dx+s*dy),rawH=start.height+(top?-1:1)*(c*dy-s*dx);
  let w=clip(rawW,minWidth,1080);
  const proposed=clip(rawH,minHeight?.(w)??H,900);
  if(maxWidth && w>start.width){
    w=Math.min(w,Math.max(start.width,maxWidth(proposed,w)));
  }
  // A long article may need more than the saved sheet height limit when
  // narrow. Keep width available, but stop adding blank paper vertically
  // once even the next complete paragraph cannot fit at this width.
  let h=clip(rawH,minHeight?.(w)??H,900);
  if(reachableHeight && h>start.height && maxHeight(w)>900){
    h=Math.min(h,Math.max(start.height,reachableHeight(w)));
  }
  if(settleHeight && h>minHeight(w))h=settleHeight(w,h,start.height);
  const {width,height}=limitSheetSize(start,w,h,minHeight,maxHeight);
  // Half the local size change moves the centre. The opposite corner stays fixed.
  const hx=(width-start.width)*(left?-1:1)/2,hy=(height-start.height)*(top?-1:1)/2;
  const x=start.x+(start.width-width)/2+c*hx-s*hy,y=start.y+(start.height-height)/2+s*hx+c*hy;
  const elevation=start.elevation+(x-start.x)*(start.slopeX||0)+(y-start.y)*(start.slopeY||0);
  return {rect:{...start,x,y,width,height,elevation},rawW,rawH};
}
// Intersect the latest movement segment with BOTH half planes. Surplus on one
// axis before the second dimension reaches minimum can never charge the fold.
export function excessAt(prev,now,minH=H,minWidth=W){
  if(now.rawW>minWidth+.0001||now.rawH>minH+.0001)return null;
  const fraction=(from,to,min)=>from<=min+.0001 ? 0 : clip((from-min)/(from-to),0,1);
  const t=Math.max(fraction(prev.rawW,now.rawW,minWidth),fraction(prev.rawH,now.rawH,minH));
  return {x:prev.x+(now.x-prev.x)*t,y:prev.y+(now.y-prev.y)*t};
}
// Sheet units, shared with the mesh. A shorter sheet has a shorter throw
// at any camera angle and zoom. Both thresholds refer to the same anchor.
export function curlLimit({width,height}){
  return Math.min(width,height)*.30;
}
// Only the stroke beyond the measured lower edge belongs to the fold.
// A whole paragraph can disappear long before the remaining ink fits snugly.
export function foldGesture(prev,now,anchor,resizeAt){
  const folding=!!anchor;
  if(!anchor){
    if(!now.low)return;
    anchor=prev;
    if(!prev.low){
      if(now.rawH>now.minH || prev.rawH<now.rawH || prev.rawW<=now.rawW)return;
      const widthContact=clip((prev.rawW-now.rect.width)/(prev.rawW-now.rawW),0,1);
      let t=Math.max(widthContact,(prev.rawH<=now.minH?0:clip((prev.rawH-now.minH)/(prev.rawH-now.rawH),0,1)));
      const at=key=>prev[key]+(now[key]-prev[key])*t;
      const sample=()=>resizeAt?.(at('rawW'),at('rawH'))??now;
      let boundary=sample();
      if(resizeAt && prev.minH!==now.minH && !boundary.low){
        // Rewrapping can move the floor inside one coarse pointer event.
        // Find its first contact on the drag segment, preserving the
        // opposite corner instead of locking the final overshot width.
        let lo=widthContact,hi=1;
        const span=Math.max(prev.rawW-now.rawW,prev.rawH-now.rawH);
        for(let n=0;n<13 && (hi-lo)*span>.1;n++){
          t=(lo+hi)/2;
          if(at('rawH')<=sample().minH)hi=t;else lo=t;
        }
        t=hi;
        boundary=sample();
      }
      if(!boundary.low)return;
      anchor={x:at('x'),y:at('y'),rawW:at('rawW'),rawH:at('rawH'),rect:boundary.rect};
    }
  }
  const dx=anchor.rawW-now.rawW,dy=anchor.rawH-now.rawH;
  // A nearly axial stroke changes proportions. Once the corner is lifted,
  // steering it towards either edge should not discard the original anchor.
  if(Math.min(dx,dy)<=(folding?0:Math.max(dx,dy)*.22))return;
  const travel=Math.hypot(dx,dy),limit=curlLimit(anchor.rect);
  const ratio=Math.min(1,limit/travel);
  return {anchor,amount:Math.min(1,travel/limit),
    dx:dx*ratio,dy:dy*ratio,ratio};
}
// Track the same material point on the rounded corner. The fingertip need
// not have landed precisely on the rim. Preserve its initial screen offset
// and intersect the camera ray with the *lifted* face of the folded paper.
export function foldedCorner(world,corner,rect,bend,now){
  const ax=corner.endsWith('w')?1:-1,ay=corner.startsWith('n')?1:-1;
  const fallback={dx:ax*bend.dx,dy:ay*bend.dy};
  if(!world.toScreen)return fallback;
  const {x,y,width,height,rotation=0,elevation,slopeX=0,slopeY=0}=rect;
  const c=Math.cos(rotation),s=Math.sin(rotation);
  const u=ax*(1.76-width/2),v=ay*(1.76-height/2);
  const px=width/2+c*u-s*v,py=height/2+s*u+c*v;
  const from={x:x+px,y:y+py};
  const screen=world.toScreen(from,elevation+px*slopeX+py*slopeY);
  if(!screen)return fallback;
  const ratio=bend.ratio??1;
  const goal={clientX:screen.x+(now.x-bend.anchor.x)*ratio,clientY:screen.y+(now.y-bend.anchor.y)*ratio};
  // At grazing angles a high cylinder can project past the finger. Lower
  // it until the fold still points into the sheet on both local axes.
  let radius=Math.min(7,Math.hypot(bend.dx,bend.dy)*.13);
  for(let i=0;i<6;i++,radius*=.5){
    const to=onPlane(world,goal,{...rect,elevation:elevation+2*radius});
    if(!to)break;
    const mx=to.x-from.x,my=to.y-from.y;
    const dx=c*mx+s*my,dy=c*my-s*mx;
    const travel=Math.hypot(dx,dy);
    if(dx*ax>0 && dy*ay>0 && radius<=travel*.30){
      const scale=Math.min(1,curlLimit(rect)/travel);
      return {dx:dx*scale,dy:dy*scale,radius};
    }
  }
  return {...fallback,radius:0};
}
export function atMinimum(habitat,rect,minWidth){
  const {width,height}=rect;
  const minH=habitat.minHeight?.(width)??H;
  const low=height<=minH+.01 && width<=minWidth+.01;
  return {low,minH};
}
// The visible arc and its hit band share the same stock coordinates.
export function foldTarget(rect){
  // The pointer keeps moving after the leather stops. Leave clear paper between them.
  const short=Math.min(rect.width,rect.height);
  return {radius:short*.54,halfWidth:short*.05,start:Math.PI/24,end:11*Math.PI/24};
}

export const foldLabels={ru:'Свернуть',en:'Fold',id:'Lipat',es:'Plegar'};

export function foldMarkSize(rect){
  const {radius,halfWidth}=foldTarget(rect);
  return Math.ceil(radius+halfWidth+22);
}

// The lead reaches full density halfway to the centre of the hit band.
// Measure the hand, not the projected (height-limited) paper tip.
export function foldReveal(rect,amount){
  return clip(2*amount*curlLimit(rect)/foldTarget(rect).radius,0,1);
}
const impressions=new WeakMap();
export function revealFoldTarget(canvas,rect,corner,progress){
  let print=impressions.get(canvas);
  if(!print){
    if(progress===1)return;
    const ctx=canvas.getContext('2d');
    const {width:w,height:h}=canvas;
    const pixels=ctx.getImageData(0,0,w,h),ink=pixels.data,marks=[];
    const ox=corner.endsWith('w')?0:w,oy=corner.startsWith('n')?0:h;
    const scale=w/foldMarkSize(rect),R=foldTarget(rect).radius;
    // Cache only pigment. Fixed grain keeps the edge still on a paused drag.
    for(let i=3;i<ink.length;i+=4){
      if(!ink[i])continue;
      const k=i>>2,x=(k%w+.5-ox)/scale,y=(Math.floor(k/w)+.5-oy)/scale;
      const rough=.95*Math.sin(x*.65+y*.4)+.6*Math.sin(y*2-x)+.45*Math.sin(k*81.7);
      marks.push(i,ink[i],(Math.hypot(x,y)+rough)/R);
    }
    print={ctx,pixels,marks};
    impressions.set(canvas,print);
  }
  const {ctx,pixels,marks}=print;
  const edge=.60+.8*progress;
  for(let j=0;j<marks.length;j+=3){
    const a=progress===1?1:progress===0?0:clip(.5+(edge-marks[j+2])/.44,0,1);
    pixels.data[marks[j]]=marks[j+1]*a*a*(3-2*a);
  }
  ctx.putImageData(pixels,0,0);
}

export function paintFoldTarget(canvas,rect,corner,label,active){
  impressions.delete(canvas);
  const size=foldMarkSize(rect), scale=3;
  canvas.width=canvas.height=size*scale;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const {radius,halfWidth,start,end}=foldTarget(rect);
  const ax=corner.endsWith('w')?1:-1,ay=corner.startsWith('n')?1:-1;
  const ox=ax>0?0:size,oy=ay>0?0:size;
  const point=(r,a)=>[ox+ax*r*Math.cos(a),oy+ay*r*Math.sin(a)];
  ctx.scale(scale,scale);
  ctx.lineCap='round';
  // B — two graphite arcs with a crosshatched margin, trimmed by the stock edges.
  const fontSize=clip(Math.round(radius*.16),12,18);
  ctx.font=`italic 700 ${fontSize}px Georgia, serif`;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  const letters=[...label];
  const widths=letters.map(letter=>ctx.measureText(letter).width+fontSize*.061);
  const textWidth=widths.reduce((sum,width)=>sum+width,0);
  const arc=Math.PI*radius/4;
  const noise=i=>Math.sin(i*33.1)*.54+Math.sin(i*1.746)*.46;
  const pt=(t,d)=>point(radius+d,Math.PI/4-t/radius);
  ctx.strokeStyle=ctx.fillStyle=active?'#b31d16':'#413a32';
  const line=(d,alpha,pen)=>{
    ctx.globalAlpha=alpha;ctx.lineWidth=pen;ctx.beginPath();
    for(let t=-arc;t<arc+1;t++){
      const p=pt(Math.min(arc,t),d+noise(t*.53+d)*.29);
      if(t===-arc)ctx.moveTo(...p);else ctx.lineTo(...p);
    }
    ctx.stroke();
  };
  const tick=(a,b,h,alpha,pen)=>{
    ctx.globalAlpha=alpha;ctx.lineWidth=pen;ctx.beginPath();
    ctx.moveTo(...pt(a,-h));ctx.lineTo(...pt(b,h));ctx.stroke();
  };
  for(const side of [-1,1]){
    line(side*halfWidth*.88,.91,1.1);
    line(side*(halfWidth*.88+1.45),.35,.7);
    for(let t=arc,j=0;t>textWidth/2+6;t-=4.4,j++){
      const h=halfWidth*(.89+noise(t)*.08);
      tick(side*t-3.7,side*t+3.7,h,.77+noise(t)*.14,1+noise(j)*.2);
      if(j%2===0)tick(side*t+3,side*t-3,h,.36,.76);
    }
  }
  canvas.foldHalfText=textWidth/2;
  ctx.globalAlpha=1;
  let advance=-textWidth/2;
  for(const [i,letter] of letters.entries()){
    const width=widths[i],angle=Math.PI/4-ax*(advance+width/2)/radius;
    const [x,y]=point(radius,angle);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(-ay*ax*(Math.PI/2-angle));
    ctx.fillText(letter,0,0);
    ctx.restore();
    advance+=width;
  }
  return size;
}

export function hitsFoldTarget(world,event,rect,corner){
  const point=onPlane(world,event,rect);
  if(!point)return false;
  const x=point.x-rect.x-rect.width/2,y=point.y-rect.y-rect.height/2;
  const c=Math.cos(rect.rotation||0),s=Math.sin(rect.rotation||0);
  const ax=corner.endsWith('w')?1:-1,ay=corner.startsWith('n')?1:-1;
  const u=rect.width/2+ax*(x*c+y*s),v=rect.height/2+ay*(y*c-x*s);
  const {start,end,radius,halfWidth}=foldTarget(rect);
  const angle=Math.atan2(v,u);
  return angle>=start && angle<=end && Math.abs(Math.hypot(u,v)-radius)<=halfWidth;
}
export function turnPose(rect,from,to){
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  const a=(rect.rotation||0)+Math.atan2(to.y-y,to.x-x)-Math.atan2(from.y-y,from.x-x);
  const rotation=Math.atan2(Math.sin(a),Math.cos(a));
  return {...rect,rotation:Math.abs(rotation)<Math.PI/72 ? 0 : rotation};
}
export function resizeSnap(rect,corner,anchors,capture,unit,canAlign=()=>true){
  const c=Math.cos(rect.rotation||0),s=Math.sin(rect.rotation||0);
  const hx=(corner.endsWith('w')?-1:1)*rect.width/2,hy=(corner.startsWith('n')?-1:1)*rect.height/2;
  const tip={x:rect.x+rect.width/2+c*hx-s*hy,y:rect.y+rect.height/2+s*hx+c*hy};
  const axes=[];
  for(const [axis,size,along,span] of [['x','width','y','height'],['y','height','x','width']]){
    const targets=[];
    for(const {rect:other} of anchors){
      if(other.rotation)continue;
      const gap=Math.max(other[along]-rect[along]-rect[span],rect[along]-other[along]-other[span]);
      if(gap>18*unit)continue;
      for(const edge of [other[axis],other[axis]+other[size]]){
        const delta=edge-tip[axis];
        if(Math.abs(delta)<=capture)targets.push({edge,axis,along,span,other,delta,gap});
      }
    }
    axes.push(targets.sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta)||a.gap-b.gap));
  }
  const [xs,ys]=axes;
  const choices=xs.flatMap(x=>ys.map(y=>[x,y])).sort(([a,b],[p,q])=>a.delta**2+b.delta**2-p.delta**2-q.delta**2);
  choices.push(...[...xs,...ys].sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta)).map(t=>[t]));
  for(const guides of choices){
    const {rect:pose,rawW,rawH}=resizePose(rect,corner,guides.find(g=>g.axis==='x')?.delta||0,guides.find(g=>g.axis==='y')?.delta||0);
    if(Math.abs(rawW-pose.width)>.001||Math.abs(rawH-pose.height)>.001)continue;
    if(!pose.rotation && anchors.some(({rect:b})=>pose.x+.02<b.x+b.width && pose.x+pose.width>b.x+.02 &&
      pose.y+.02<b.y+b.height && pose.y+pose.height>b.y+.02)) continue;
    if(canAlign(pose))return {pose,guides};
  }
}
function onPlane(world,event,rect){
  let z=rect.elevation,point;
  for(let i=0;i<5;i++){
    point=world.toWorld(event,z);
    if(!point)return;
    const next=rect.elevation+(point.x-rect.x)*(rect.slopeX||0)+(point.y-rect.y)*(rect.slopeY||0);
    if(Math.abs(next-z)<.0001)break;
    z=next;
  }
  return point;
}
// Keep a dragged corner reachable beside the camera ruler. Only the
// transverse component is constrained. Unwind the restriction gradually
// above and below the ruler so that passing its end cannot snap the sheet.
export function guardResize(world,rails,initial,corner,rect,resize){
  if(!rails?.length || !world.toScreen)return rect;
  const c=Math.cos(initial.rotation||0),s=Math.sin(initial.rotation||0);
  const ax=corner.endsWith('e')?1:-1,ay=corner.startsWith('s')?1:-1;
  function tip(r){
    const u=ax*r.width/2,v=ay*r.height/2;
    const x=r.width/2+u*c-v*s,y=r.height/2+u*s+v*c;
    const point={x:x+r.x,y:y+r.y};
    return {...point,screen:world.toScreen(point,r.elevation+x*(r.slopeX||0)+y*(r.slopeY||0))};
  }
  const origin=tip(initial),end=tip(rect);
  if(!origin.screen || !end.screen)return rect;
  const {x,y}=end.screen;
  // Project the entire turn arrow in the same plane as scene-handles.
  // The bracket sits 7.5 units outside both edges. The arrow is centred
  // another 21 along the diagonal. Its stroke and tips fit the oriented
  // box [13,23] × [-15,15] around the bracket, including cord thickness.
  const u=ax*(rect.width/2+7.5),v=ay*(rect.height/2+7.5);
  const len=Math.hypot(u,v),nx=(u*c-v*s)/len,ny=(u*s+v*c)/len;
  const bx=end.x+7.5*(ax*c-ay*s),by=end.y+7.5*(ax*s+ay*c);
  let right=22,above=14,below=14;
  for(const along of [13,23])for(const across of [-15,15]){
    const px=bx+along*nx-across*ny,py=by+along*ny+across*nx;
    const z=rect.elevation+(px-rect.x)*(rect.slopeX||0)+(py-rect.y)*(rect.slopeY||0);
    const at=world.toScreen({x:px,y:py},z+.08);
    if(!at)continue;
    right=Math.max(right,at.x-x+7);
    above=Math.max(above,y-at.y+7);
    below=Math.max(below,at.y-y+7);
  }
  let target=x;
  for(const rail of rails){
    if(rail.right<=rail.left || rail.bottom<=rail.top)continue;
    const cap=rail.left-right;
    if(x<=cap)continue;
    const d=clip(Math.max(rail.top-y-below,y-rail.bottom-above)/138,0,1);
    const free=d*d*(3-2*d);
    // An old saved layout can already be under the ruler. Never jump on
    // pointerdown or fight the user when bringing that grip back in view.
    const start=origin.screen;
    const maxShift=Math.hypot(x-start.x,y-start.y);
    target=Math.min(target,x-Math.min(maxShift,(x-cap)*(1-free)));
  }
  if(target>=x-.01)return rect;
  const safe=onPlane(world,{clientX:target,clientY:y},initial);
  if(!safe)return rect;
  return resize(safe.x-origin.x,safe.y-origin.y);
}
const closeHint={
  ru:'Дважды нажмите заголовок, чтобы закрыть лист',
  en:'Double-click the title to close this sheet',
  id:'Ketuk dua kali judul untuk menutup lembar',
  es:'Pulsa dos veces en el título para cerrar la hoja',
};
const articleCloseHint={
  ru:'Двойное нажатие свернёт статью со всеми листами',
  en:'Double-click to fold the article and all its sheets',
  id:'Ketuk dua kali untuk melipat artikel beserta semua lembarnya',
  es:'Pulsa dos veces para plegar el artículo con todas sus hojas',
};
// Listen alongside normal paper movement. Neither the first tap nor a drag
// is consumed. The second tap must hit the very same visible heading.
function quickClose(sheet,locale,world,signal,run){
  if(!sheet.querySelector)return;
  const title=sheet.querySelector('[data-paper-heading],.reader-heading h2,.habitat-leaf > h3,.module-content-block h3');
  if(!title)return;
  const hints=sheet.classList.contains('table-paper--article')?articleCloseHint:closeHint;
  const hint=hints[locale]??hints.en;
  const opts={signal,capture:true};
  let tap,prior;
  const clearHint=()=>{
    const line=document.querySelector('.dock-d03-hint');
    if(line && line.textContent===hint)line.textContent='';
  };
  const allowed=e=>!sheet.inert && !sheet.hidden && !world.covered(e) &&
    !e.target.closest('a,button,input,textarea,select,[contenteditable]');
  title.addEventListener('pointerenter',e=>{
    if(e.pointerType!=='mouse'||e.buttons||!allowed(e))return;
    const line=document.querySelector('.dock-d03-hint');
    if(line)line.textContent=hint;
  },opts);
  title.addEventListener('pointerleave',clearHint,opts);
  signal.addEventListener('abort',clearHint,{once:true});
  const reset=()=>{tap=prior=undefined;};
  sheet.addEventListener('pointerdown',e=>{
    clearHint();
    if(!e.isPrimary || e.button || !title.contains(e.target) || !allowed(e) ||
       e.altKey || e.ctrlKey || e.metaKey || e.shiftKey){reset();return;}
    tap={id:e.pointerId,x:e.clientX,y:e.clientY,kind:e.pointerType,time:e.timeStamp};
  },opts);
  const moved=(a,e)=>Math.hypot(e.clientX-a.x,e.clientY-a.y)>(a.kind==='touch'?9:5);
  sheet.addEventListener('pointermove',e=>{if(tap && tap.id===e.pointerId && moved(tap,e))reset();},opts);
  sheet.addEventListener('pointercancel',reset,opts);
  sheet.addEventListener('pointerup',e=>{
    if(!tap || tap.id!==e.pointerId)return;
    if(moved(tap,e) || e.timeStamp-tap.time>340 || !allowed(e) || sheet.hasAttribute('data-sheet-held')){
      reset();return;
    }
    const twice=prior && prior.kind===e.pointerType && !moved(prior,e) && e.timeStamp-prior.time<350;
    prior=tap; tap=undefined;
    if(twice){
      reset();
      queueMicrotask(()=>{if(!signal.aborted && !sheet.inert && sheet.isConnected)run();});
    }
  },opts);
}
export function attachHabitat({entry,locale,world,read,begin,preview,cancel,commit,close,snap,clear,select,constrain=(_initial,rect)=>rect}){
  const sheet=entry.element;
  const minWidth=entry.minWidth||W;
  const lifetime=new AbortController(), opts={signal:lifetime.signal};
  let drag,settling;
  const target=document.createElement('canvas');
  target.className='habitat-close-target';
  target.setAttribute('aria-hidden','true');
  target.hidden=true;
  sheet.querySelector('.table-paper-surface')?.append(target);
  quickClose(sheet,locale,world,lifetime.signal,()=>{
    if(drag || entry.dynamic || !begin())return;
    const pose=read();
    close(pose,{corner:'ne',amount:0,ready:false,armed:false,dx:1,dy:1,close:0},pose);
  });
  function paintFlatMark(rect,curl){
    const {corner,amount,ready}=curl;
    target.hidden=!amount;
    if(amount && !sheet.classList?.contains('has-webgl-paper') && target.getContext){
      const size=foldMarkSize(rect);
      const key=`${size}/${rect.width}/${rect.height}/${corner}/${ready}`;
      const reveal=foldReveal(rect,amount);
      target.dataset.corner=corner;
      if(target.dataset.paint!==key){
        target.dataset.paint=key;
        target.style.width=target.style.height=size+'px';
        paintFoldTarget(target,rect,corner,curl.label,ready);
        target.dataset.reveal="";
      }
      if(target.dataset.reveal!==String(reveal)){
        revealFoldTarget(target,rect,corner,reveal);
        target.dataset.reveal=String(reveal);
      }
    }
  }
  // Interpolate the paper only. The handle tracks the gesture within the
  // usable dimensions in the local frame of the sheet.
  function follow(d,curl){
    const {rect,initial,corner}=d;
    const {minH}=atMinimum(entry.habitat,rect,minWidth);
    const now=performance.now();
    if(d.frame)cancelAnimationFrame(d.frame);
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if(d.step!==d.nextStep){
      d.start=now;d.from=d.visible??initial;d.step=d.nextStep;
    }
    function tick(){
      const t=reduced||!d.from?1:clip((performance.now()-d.start)/155,0,1);
      const r={...rect};
      if(t<1){
        for(const key of ['x','y','width','height','elevation'])
          r[key]+=(d.from[key]-rect[key])*(1-t)**3;
        d.frame=requestAnimationFrame(tick);
      }else d.from=undefined;
      d.visible=r;
      // Beyond the last useful size the grip yields a little, then resists.
      // Keep this separate from the unbounded sample used by the fold gesture.
      const end=rect.height+.01>=entry.habitat.reachableHeight(rect.width);
      const travel=(raw,floor,limit)=>end && raw>limit ? limit+14*Math.tanh((raw-limit)/14) : Math.max(floor,raw);
      const x=(corner.endsWith('w')?-1:1)*(travel(d.prev.rawW,minWidth,rect.width)-r.width);
      const y=(corner.startsWith('n')?-1:1)*(travel(d.prev.rawH,minH,rect.height)-r.height);
      d.trail={x,y,end};
      preview(r,{...curl,trail:d.trail});
    }
    tick();
  }
  function finishReturn(){
    if(!settling)return;
    const {frame,initial,rect}=settling;
    settling=undefined;
    target.hidden=true;
    cancelAnimationFrame(frame);
    delete sheet.dataset.habitatPhase;
    commit(initial,rect);
  }
  function straighten(initial,rect,curl){
    const start=performance.now();
    sheet.dataset.habitatPhase='return';
    function tick(now){
      const t=clip((now-start)/180,0,1);
      if(t===1)return finishReturn();
      const k=1-t*t*(3-2*t);
      const returning={...curl,armed:false,ready:false,returning:true,amount:curl.amount*k,
        dx:curl.dx*k,dy:curl.dy*k,radius:(curl.radius??0)*k};
      preview(rect,returning);
      paintFlatMark(rect,returning);
      settling.frame=requestAnimationFrame(tick);
    }
    settling={initial,rect};
    tick(start);
  }
  function stop(restore){
    if(!drag)return;
    const old=drag;
    if(old.frame)cancelAnimationFrame(old.frame);
    drag=undefined;
    target.hidden=true;
    if(old.touch)window.NomadSheetTouch?.end(old.id);
    clear();
    if(old.button.hasPointerCapture(old.id))old.button.releasePointerCapture(old.id);
    delete sheet.dataset.habitatPhase;
    delete sheet.dataset.habitatHandle;
    if(restore)cancel(old.initial);
    world.motion(false);
  }
  const buttons=['nw','ne','sw','se'].map((corner,index)=>{
    const button=document.createElement('button');
    button.className='habitat-corner';
    button.type='button';
    button.dataset.corner=corner;
    button.setAttribute('aria-label',names[locale][index]+' · '+names[locale][4]);
    function start(e,rotating=false,external=false){
      if(e.button!==0 || !e.isPrimary || drag || (!external && world.covered(e)) || sheet.inert || entry.dynamic)return;
      finishReturn();
      const initial=read(),origin=onPlane(world,e,initial);
      if(!origin || !begin())return;
      e.preventDefault();e.stopPropagation();
      select(true);
      world.stopCamera();world.motion(true);
      button.setPointerCapture(e.pointerId);
      const prev={...world.point(e),rawW:initial.width,rawH:initial.height,rect:initial,
        ...atMinimum(entry.habitat,initial,minWidth)};
      // Visible handles already identify the action. Pulling a wide leaf
      // vertically at a resize corner is not a request to rotate it.
      drag={corner,id:e.pointerId,button,origin,initial,prev,first:prev,rotating,press:world.point(e),touch:e.pointerType==='touch',
        rails:rotating?undefined:world.gripObstacles?.()};
      drag.step=entry.habitat.levelAt?.(initial.width,initial.height);
      if(drag.touch)window.NomadSheetTouch?.begin(e,()=>stop(true));
      sheet.dataset.habitatHandle=corner;
      sheet.dataset.habitatPhase=rotating?'rotate':'resize';
      if(rotating)preview(initial,undefined,true);
      else preview(initial,{corner,amount:0,armed:false,close:0,dx:0,dy:0});
      return true;
    }
    button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))select(true);},opts);
    button.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='touch' && sheet.classList?.contains('has-webgl-paper'))return;
      start(e);
    },opts);
    button.startHandle=start;
    const move=e=>{
      if(!drag || e.pointerId!==drag.id)return;
      e.stopPropagation();e.preventDefault();
      const {initial,origin,prev}=drag;
      const point=onPlane(world,e,initial);
      if(!point)return;
      const dx=point.x-origin.x,dy=point.y-origin.y;
      if(drag.rotating){
        drag.rect=constrain(initial,turnPose(initial,origin,point));
        preview(drag.rect,undefined,true);
        return;
      }
      const {minHeight,maxHeight,maxWidth,reachableHeight,settleHeight}=entry.habitat;
      const distance=Math.hypot(world.point(e).x-drag.press.x,world.point(e).y-drag.press.y);
      // Restoring the grip within the precision of a pointer must also restore
      // its exact width. Under perspective a vertical stroke changes both axes.
      const home=distance<=3 && settleHeight;
      let {rect,rawW,rawH}=home ? {rect:initial,rawW:initial.width,rawH:initial.height} :
        resizePose(initial,corner,dx,dy,minHeight,minWidth,maxHeight,maxWidth,reachableHeight,entry.habitat.readingHeight?undefined:settleHeight);
      rect=constrain(initial,rect);
      const now={...world.point(e),rawW,rawH,rect,...atMinimum(entry.habitat,rect,minWidth)};
      // An outward drag from lvl 0 may pass through the entire first level
      // on its way back. Returning to the original corner is always safe.
      // Only the surplus *past* that corner can begin a closing gesture.
      // A stroke that starts at the minimum has a fixed material origin, even
      // after crossing the edge and re-entering almost parallel to the paper.
      const from=drag.first.low?drag.first:prev;
      const canFold=now.low&&(!drag.first.low || (rawW<initial.width && rawH<initial.height));
      const bend=canFold && foldGesture(from,now,drag.anchor,(w,h)=>{
        const c=Math.cos(initial.rotation||0),s=Math.sin(initial.rotation||0);
        const u=(w-initial.width)*(corner.endsWith('w')?-1:1);
        const v=(h-initial.height)*(corner.startsWith('n')?-1:1);
        const {rect}=resizePose(initial,corner,u*c-v*s,u*s+v*c,minHeight,minWidth,maxHeight,maxWidth,reachableHeight);
        const allowed=constrain(initial,rect);
        return {rect:allowed,...atMinimum(entry.habitat,allowed,minWidth)};
      });
      if(!bend && !home && distance>2){
        const aligned=snap(rect,corner,drag.touch);
        // A nearby edge must not take away a paragraph that already fits
        // under the pointer. A few pixels of width may wrap its last line.
        const {levelAt}=entry.habitat;
        if(aligned===rect || (!now.low && aligned.width>=minWidth &&
          (!levelAt || levelAt(aligned.width,aligned.height)===levelAt(rect.width,rect.height)) &&
          aligned.height>=(minHeight?.(aligned.width)??H) &&
          (!maxHeight || aligned.height<=(reachableHeight??maxHeight)(aligned.width))))rect=aligned;
        else clear();
        const guarded=guardResize(world,drag.rails,initial,corner,rect,(x,y)=>
          resizePose(initial,corner,x,y,minHeight,minWidth,maxHeight,maxWidth,reachableHeight).rect);
        if(guarded!==rect){rect=guarded;clear();}
      }
      else clear();
      if(bend)rect=bend.anchor.rect;
      else {
        rect=constrain(initial,rect);
        if(rect!==now.rect)Object.assign(now,{rect},atMinimum(entry.habitat,rect,minWidth));
      }
      drag.prev=now;
      // Keep the contact through excursions outside the sheet. A new
      // pointerdown starts a new grip. Never adopt an arbitrary re-entry pixel.
      if(bend)drag.anchor=bend.anchor;
      const ready=Boolean(bend && !world.covered(e) && hitsFoldTarget(world,e,rect,corner));
      // Ease the fold flat in the narrow sector between the edge and the
      // first valid part of the arc. Never change the stored material origin.
      if(bend&&!ready){
        const u=bend.anchor.rawW-now.rawW,v=bend.anchor.rawH-now.rawH;
        const margin=Math.min(8,Math.hypot(u,v)*Math.sin(foldTarget(rect).start));
        const t=clip(Math.min(u,v)/margin,0,1);
        const gain=t*t*(3-2*t);
        bend.amount*=gain;
        bend.dx*=gain;
        bend.dy*=gain;
        bend.ratio*=gain;
      }
      const {amount=0}=bend??{};
      const tip=bend?foldedCorner(world,corner,rect,bend,now):{dx:0,dy:0};
      const curl={corner,armed:!!bend,amount,ready,close:0,label:foldLabels[locale]??foldLabels.en,...tip};
      sheet.dataset.habitatPhase=ready?'ready':amount?'curl':now.low?'min':'resize';
      const {readingHeight,levelAt}=entry.habitat;
      const track=readingHeight && !home && !bend && !now.low && distance>3;
      if(track){
        drag.nextStep=levelAt(rect.width,rect.height);
        const held=drag.rect??initial;
        // A diagonal pull through a paragraph gap moves the cord alone.
        // Keep intentional horizontal reflow and a continuously growing map.
        if(drag.step===drag.nextStep && rect.width>=held.width && rawH>held.height+4 &&
          readingHeight(rect.width,rect.height)<rect.height-.01)rect=held;
        const height=readingHeight(rect.width,rect.height);
        // Re-anchor the shortened sheet without reapplying edge snapping.
        const delta=(height-rect.height)/2, sign=corner.startsWith('n')?-1:1;
        const x=-Math.sin(rect.rotation||0)*delta*sign;
        const y=delta*(Math.cos(rect.rotation||0)*sign-1);
        rect={...rect,height,x:rect.x+x,y:rect.y+y,
          elevation:rect.elevation+x*(initial.slopeX||0)+y*(initial.slopeY||0)};
      }
      drag.rect=rect;drag.curl=curl;
      if(track)follow(drag,curl);
      else{
        if(drag.frame)cancelAnimationFrame(drag.frame);
        drag.from=drag.trail=undefined;drag.visible=rect;drag.step=levelAt?.(rect.width,rect.height);
        preview(rect,curl);
      }
      paintFlatMark(rect,curl);
    };
    button.addEventListener('pointermove',move,opts);
    button.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const {initial,curl,rect,visible,from,trail}=drag;
      const hit=curl?.armed && !world.covered(e) && hitsFoldTarget(world,e,rect,corner);
      stop(false);
      if(hit)close(initial,curl,rect);
      else if(curl?.amount && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)straighten(initial,rect,curl);
      else if(trail && (from || Math.hypot(trail.x,trail.y)>2) && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches){
        const start=performance.now();
        function finishStep(now){
          const t=clip((now-start)/100,0,1);
          if(t===1)return finishReturn();
          const r={...rect};
          for(const key of ['x','y','width','height','elevation'])
            r[key]+=(visible[key]-rect[key])*(1-t)**3;
          const k=(1-t)**3;
          preview(r,{...curl,trail:{x:trail.x*k,y:trail.y*k,end:trail.end}});
          settling.frame=requestAnimationFrame(finishStep);
        }
        settling={initial,rect,frame:requestAnimationFrame(finishStep)};
      }
      else if(rect)commit(initial,rect);
      else cancel(initial);
    },opts);
    for(const event of ['pointercancel','lostpointercapture'])button.addEventListener(event,e=>{
      if(drag?.id===e.pointerId)stop(true);
    },opts);
    button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();},opts);
    button.addEventListener('keydown',e=>{
      const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if(drag || !(arrows[e.key] || e.key==='Delete'))return;
      finishReturn();
      e.stopPropagation();e.preventDefault();
      const initial=read();
      if(e.key==='Delete' && (e.repeat || initial.width>minWidth || initial.height>(entry.habitat.minHeight?.(initial.width)??H)))return;
      if(!begin())return;
      if(e.key==='Delete')close(initial,{corner,amount:1,ready:true,armed:true,dx:1,dy:1,close:0});
      else{
        const [x,y]=arrows[e.key],step=e.shiftKey?32:8;
        if(e.altKey)commit(initial,constrain(initial,{...initial,rotation:Math.atan2(Math.sin((initial.rotation||0)+(x+y)*Math.PI/36),Math.cos((initial.rotation||0)+(x+y)*Math.PI/36))}));
        else commit(initial,constrain(initial,resizePose(initial,corner,x*step,y*step,entry.habitat.minHeight,minWidth,entry.habitat.maxHeight,entry.habitat.maxWidth,entry.habitat.reachableHeight).rect));
      }
    },opts);
    sheet.append(button);
    return button;
  });
  const pick=e=>{
    if(drag || !e.isPrimary || e.button!==0 || sheet.hidden || sheet.inert)return;
    const ui=e.target.closest?.('dialog,.glass-panel,[data-panel-toggle],#table-toolbox');
    if(!ui && (sheet.hasAttribute('data-habitat-selected') || (e.pointerType!=='touch' && entry.surface?.previewHabitatHandle))){
      const hit=entry.surface.pickHabitatHandle?.(e.clientX,e.clientY,e.pointerType,e.target);
      const button=hit && buttons.find(b=>b.dataset.corner===hit.corner);
      if(button?.startHandle(e,hit.action==='rotate',true)){
        e.stopImmediatePropagation();
        return;
      }
    }
    if(window.NomadA08?.touchSheet?.(e))return;
    select(!ui && sheet.contains(e.target));
  };
  window.addEventListener('nomad-habitat-press',event=>pick(event.detail),opts);
  window.addEventListener('nomad:topics-grab',e=>{if(!drag)select(e.detail===sheet);},opts);
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){e.stopImmediatePropagation();e.preventDefault();stop(true);}
  },{...opts,capture:true});
  window.addEventListener('blur',()=>stop(true),opts);
  window.addEventListener('pagehide',()=>stop(true),{...opts,capture:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true)},opts);
  window.addEventListener('pointerdown',finishReturn,{...opts,capture:true});
  window.addEventListener('pagehide',finishReturn,{...opts,capture:true});
  return {buttons,get active(){return !!drag||!!settling;},dispose(){
    stop(false);
    if(settling){cancelAnimationFrame(settling.frame);settling=undefined;}
    target.remove();
    lifetime.abort();
  }};
}
