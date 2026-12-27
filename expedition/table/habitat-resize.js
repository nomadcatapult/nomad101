/* The butterfly pea sheet uses the original habitat range for restoration.
   Its short and extended texts cover habitat only. Sources: the habitat and
   agricultural use paragraphs in cards/butterfly-pea/article.json and Kew POWO
   urn:lsid:ipni.org:names:486606-1 (seasonally dry tropical biome).
   More detail: Tropical Forages, Ecology, pp. 2–3
   https://tropicalforages.info/pdf/clitoria_ternatea.pdf#page=2 */
const prose={
  ru:[
    ['Клитория предпочитает тёплые, светлые места.', 'Она широко распространена в тропиках.', 'По данным Kew, чаще всего она растёт там, где часть года длится сухой сезон.'],
    ['В садах клиторию выращивают у оград и опор.', 'Местами она расселяется и без помощи человека.'],
    ['Справочник Tropical Forages отмечает клиторию на лугах, в редколесьях и по берегам рек.', 'Краткое затопление она переносит, но вода не должна надолго застаиваться у корней.'],
    ['Для роста подходят и песчаные почвы, и тяжёлые глины, если плодородие хотя бы умеренное.', 'Особенно хорошо клитория растёт на щелочных глинистых почвах.'],
    ['На полях её иногда выращивают как покровную культуру.', 'В районах с частыми заморозками условия для клитории неблагоприятны.'],
  ],
  en:[
    ['Butterfly pea favours warm, sunny sites.', 'It is widespread across the tropics.', 'Kew records it mainly in tropical habitats with a distinct dry season.'],
    ['Gardeners grow it along fences and on supports.', 'In some places it also spreads on its own.'],
    ['Tropical Forages lists grasslands, open woodlands and riverbanks among its habitats.', 'It tolerates brief flooding, but struggles if the soil stays waterlogged.'],
    ['It grows in sandy soils and heavy clays alike, provided the soil is at least moderately fertile.', 'It does especially well on alkaline clays.'],
    ['On farmland, butterfly pea is sometimes grown as a cover crop.', 'It is poorly suited to areas with frequent frost.'],
  ],
  es:[
    ['La clitoria prefiere lugares cálidos y luminosos.', 'Está muy extendida en los trópicos.', 'Según Kew, crece sobre todo en zonas tropicales con una estación seca.'],
    ['Se cultiva en jardines, sobre cercas y soportes.', 'En algunos lugares se propaga por sí sola.'],
    ['Tropical Forages la sitúa en pastizales, bosques abiertos y riberas.', 'Tolera inundaciones breves, pero no el encharcamiento prolongado.'],
    ['Crece en suelos arenosos o arcillosos de fertilidad al menos moderada.', 'Se adapta especialmente bien a las arcillas alcalinas.'],
    ['En algunas zonas agrícolas se cultiva para cubrir el suelo.', 'Las heladas frecuentes dificultan su crecimiento.'],
  ],
  id:[
    ['Telang menyukai tempat yang hangat dan terang.', 'Tumbuhan ini tersebar luas di daerah tropis.', 'Menurut Kew, telang terutama tumbuh di daerah tropis yang memiliki musim kemarau.'],
    ['Di kebun, telang ditanam pada pagar dan penyangga.', 'Di beberapa tempat, telang menyebar sendiri.'],
    ['Menurut Tropical Forages, telang dapat dijumpai di padang rumput, hutan terbuka, dan tepian sungai.', 'Telang tahan terhadap banjir singkat, tetapi tidak tahan genangan berkepanjangan.'],
    ['Telang tumbuh di tanah berpasir hingga tanah liat berat dengan tingkat kesuburan setidaknya sedang.', 'Tanaman ini tumbuh sangat baik di tanah liat basa.'],
    ['Dalam beberapa sistem pertanian, telang digunakan untuk menutupi tanah.', 'Daerah yang sering mengalami embun beku kurang cocok untuk telang.'],
  ],
};
const names={
  ru:['Слева сверху','Справа сверху','Слева снизу','Справа снизу','Размер стрелками, Delete закрывает минимальный лист'],
  en:['Top left','Top right','Bottom left','Bottom right','Arrow keys to resize, Delete to close at minimum size'],
  id:['Kiri atas','Kanan atas','Kiri bawah','Kanan bawah','Ubah ukuran dengan tombol panah, Delete untuk menutup pada ukuran terkecil'],
  es:['Superior izquierda','Superior derecha','Inferior izquierda','Inferior derecha','Ajusta con las flechas y pulsa Supr para cerrar con el tamaño mínimo'],
};
export const habitatPage=(articleId,locale,page)=>articleId==='butterfly-pea' && !!prose[locale] &&
  page.ranges?.length===1 && page.ranges[0].sourceId==='habitat' && page.ranges[0].from===0;
export function habitatContent(locale,title){
  const leaf=document.createElement('section');
  leaf.className='habitat-leaf';
  leaf.dataset.moduleSection=leaf.dataset.articleBlock='habitat';
  const heading=document.createElement('h3');
  heading.textContent=title;
  const level=document.createElement('span');
  level.className='habitat-level';
  level.hidden=true;
  leaf.append(heading,level);
  const paragraphs=prose[locale].map(lines=>{
    const p=document.createElement('p');
    leaf.append(p);
    return {p,lines};
  });
  // Measure the actual print face, independent of the table camera. Wrapping
  // here follows the same line boxes as the desktop and touch paper surface.
  let oldWidth,oldHeight;
  function fit(width,height){
    if(width===oldWidth && height===oldHeight)return;
    oldWidth=width; oldHeight=height;
    const limit=height-44;
    let filled=false,shown=0;
    for(const {p,lines} of paragraphs){
      p.hidden=false;
      p.textContent=lines.join(' ');
    }
    for(const {p,lines} of paragraphs){
      if(!filled){
        let count=lines.length;
        if(width===W && height===H) {
          count=1;
          p.textContent=lines[0];
          filled=true;
        }
        while(count && p.offsetTop+p.offsetHeight-22>limit){
          filled=true;
          p.textContent=lines.slice(0,--count).join(' ');
        }
        shown+=count;
      }else p.textContent='';
      p.hidden=!p.textContent;
    }
    level.textContent='L'+Math.max(0,shown-1);
  }
  return {leaf,fit,level};
}

const W=230,H=178,clip=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export function resizePose(start,corner,dx,dy,minHeight,minWidth=W){
  const left=corner.endsWith('w'),top=corner.startsWith('n');
  const c=Math.cos(start.rotation||0),s=Math.sin(start.rotation||0);
  const rawW=start.width+(left?-1:1)*(c*dx+s*dy),rawH=start.height+(top?-1:1)*(c*dy-s*dx);
  const width=clip(rawW,minWidth,1080),height=clip(rawH,minHeight?.(width)??H,900);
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
export function attachHabitat({entry,locale,world,read,begin,preview,cancel,commit,close,snap,clear,select}){
  const sheet=entry.element;
  const minWidth=entry.minWidth||W;
  const lifetime=new AbortController(), opts={signal:lifetime.signal};
  let drag;
  function stop(restore){
    if(!drag)return;
    const old=drag;
    drag=undefined;
    clear();
    if(old.button.hasPointerCapture(old.id))old.button.releasePointerCapture(old.id);
    delete sheet.dataset.habitatPhase;
    delete sheet.dataset.habitatHandle;
    entry.habitat.level.hidden=true;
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
      const initial=read(),origin=onPlane(world,e,initial);
      if(!origin || !begin())return;
      e.preventDefault();e.stopPropagation();
      select(true);
      world.stopCamera();world.motion(true);
      button.setPointerCapture(e.pointerId);
      const prev={...world.point(e),rawW:initial.width,rawH:initial.height};
      const axis=external && !rotating;
      drag={corner,id:e.pointerId,button,origin,initial,prev,rotating,axis,press:world.point(e),touch:e.pointerType==='touch'};
      sheet.dataset.habitatHandle=corner;
      sheet.dataset.habitatPhase=rotating?'rotate':axis?'axis':'resize';
      entry.habitat.level.hidden=rotating||axis;
      if(rotating)preview(initial,undefined,true);
      else if(!axis)preview(initial,{corner,amount:0,armed:false,close:0,dx:0,dy:0});
      return true;
    }
    button.addEventListener('pointerdown',e=>start(e),opts);
    button.startHandle=start;
    const move=e=>{
      if(!drag || e.pointerId!==drag.id)return;
      e.stopPropagation();e.preventDefault();
      const {initial,origin,prev}=drag;
      const point=onPlane(world,e,initial);
      if(!point)return;
      const dx=point.x-origin.x,dy=point.y-origin.y;
      if(drag.axis){
        const center=world.toScreen({x:initial.x+initial.width/2,y:initial.y+initial.height/2},initial.elevation);
        const mode=window.NomadWorldObjectTools.handles.dragAxis(drag.press,center,world.point(e));
        if(!mode)return;
        drag.axis=false;
        drag.rotating=mode==='rotate';
        entry.habitat.level.hidden=drag.rotating;
        sheet.dataset.habitatPhase=drag.rotating?'rotate':'resize';
      }
      if(drag.rotating){
        drag.rect=turnPose(initial,origin,point);
        preview(drag.rect,undefined,true);
        return;
      }
      const minHeight=entry.habitat.minHeight;
      let {rect,rawW,rawH}=resizePose(initial,corner,dx,dy,minHeight,minWidth);
      const minH=minHeight?.(rect.width)??H;
      const now={...world.point(e),rawW,rawH};
      const armed=excessAt(prev,now,minH,minWidth);
      if(!armed && Math.hypot(now.x-drag.press.x,now.y-drag.press.y)>2){
        const aligned=snap(rect,corner,drag.touch);
        if(aligned.width>=minWidth && aligned.height>=(minHeight?.(aligned.width)??H))rect=aligned;
        else clear();
      }
      else clear();
      drag.prev=now;
      if(!armed)drag.anchor=undefined;
      else if(!drag.anchor)drag.anchor=armed;
      const surplusX=armed?now.x-drag.anchor.x:0,surplusY=armed?now.y-drag.anchor.y:0;
      const ax=corner.endsWith('w')?1:-1,ay=corner.startsWith('n')?1:-1;
      const a=world.toScreen({x:rect.x,y:rect.y},rect.elevation);
      const c=Math.cos(initial.rotation||0),s=Math.sin(initial.rotation||0);
      const b=world.toScreen({x:rect.x+(c*ax-s*ay)*50,y:rect.y+(s*ax+c*ay)*50},rect.elevation);
      const len=Math.hypot(b.x-a.x,b.y-a.y)||1;
      const excess=clip((surplusX*(b.x-a.x)+surplusY*(b.y-a.y))/len,0,65);
      const amount=clip((excess-12)/53,0,1),ready=amount>=1;
      const curl={corner,armed:!!armed,amount,ready,close:0,dx:ax*Math.max(1,minWidth-rawW),dy:ay*Math.max(1,minH-rawH)};
      sheet.dataset.habitatPhase=ready?'ready':amount?'curl':armed?'min':'resize';
      drag.ready=ready;drag.rect=rect;drag.curl=curl;
      preview(rect,curl);
    };
    button.addEventListener('pointermove',move,opts);
    button.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      // Lifting a finger cannot create a new closing gesture.
      const readyBefore=drag.ready;
      move(e);
      const {initial,ready,curl,rect}=drag;
      stop(false);
      if(readyBefore && ready)close(initial,curl);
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
      e.stopPropagation();e.preventDefault();
      const initial=read();
      if(e.key==='Delete' && (e.repeat || initial.width>minWidth || initial.height>(entry.habitat.minHeight?.(initial.width)??H)))return;
      if(!begin())return;
      if(e.key==='Delete')close(initial,{corner,amount:1,ready:true,armed:true,dx:1,dy:1,close:0});
      else{
        const [x,y]=arrows[e.key],step=e.shiftKey?32:8;
        if(e.altKey)commit(initial,{...initial,rotation:Math.atan2(Math.sin((initial.rotation||0)+(x+y)*Math.PI/36),Math.cos((initial.rotation||0)+(x+y)*Math.PI/36))});
        else commit(initial,resizePose(initial,corner,x*step,y*step,entry.habitat.minHeight,minWidth).rect);
      }
    },opts);
    sheet.append(button);
    return button;
  });
  const pick=e=>{
    if(drag || !e.isPrimary || e.button!==0 || sheet.hidden || sheet.inert)return;
    const ui=e.target.closest?.('dialog,.glass-panel,[data-panel-toggle],#table-toolbox');
    if(!ui && sheet.hasAttribute('data-habitat-selected')){
      const hit=entry.surface.pickHabitatHandle?.(e.clientX,e.clientY,e.pointerType);
      const button=hit && buttons.find(b=>b.dataset.corner===hit.corner);
      if(button?.startHandle(e,hit.action==='rotate',true)){
        e.stopImmediatePropagation();
        return;
      }
    }
    select(!ui && sheet.contains(e.target));
  };
  window.addEventListener('nomad-habitat-press',event=>pick(event.detail),opts);
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){e.stopImmediatePropagation();e.preventDefault();stop(true);}
  },{...opts,capture:true});
  window.addEventListener('blur',()=>stop(true),opts);
  window.addEventListener('pagehide',()=>stop(true),{...opts,capture:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true)},opts);
  return {buttons,get active(){return !!drag;},dispose(){stop(false);lifetime.abort();}};
}
