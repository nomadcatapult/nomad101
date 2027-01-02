'use strict';

// The editor owns the stable draw order
// and passes only geometry, never text or DOM nodes, into the solver.
(globalThis.NomadContactCore ??= {}).notes = {
  dragLift: 8,
  // The same progress drives elevation and curvature so every point on
  // the paper travels directly from the lifted plane to its resting height.
  landing(from,to,elapsed,duration=220) {
    const t=Math.max(0,Math.min(1,elapsed/duration));
    const bend=t*t*(3-2*t);
    return {elevation:from+(to-from)*bend,bend,done:t===1};
  },
  // Five static cross sections. Sample in world space to handle a rotated
  // timber edge and exclude a card that was put on top of the paper.
  tabProfile(body,elevation,supports,depthAt,side,y) {
    const a=body.angle*Math.PI/180, c=Math.cos(a),s=Math.sin(a);
    const start=depthAt(side*body.halfX,y);
    const drops=[start];
    for(let i=1;i<=5;i++) {
      const x=side*(body.halfX+i*11);
      const p={x:body.x+c*x-s*y,y:body.y+s*x+c*y};
      let level=.1;
      for(const face of supports) {
        if(face.cardOrder>body.cardOrder) continue;
        const {bounds:b,points}=face;
        if(p.x<b.left||p.x>b.right||p.y<b.top||p.y>b.bottom) continue;
        if(points.every((v,j)=>{
          const u=points[(j+1)%points.length];
          return (u.x-v.x)*(p.y-v.y)-(u.y-v.y)*(p.x-v.x)>=-1e-5;
        })) level=Math.max(level,face.heightAt(p));
      }
      drops.push(Math.max(start,elevation-.45-level));
    }
    // Ease into the free span only after the last supported section. The
    // leather has limited reach if the ledge is taller than the tab is long.
    const profile=[start];
    for(let i=1;i<=5;i++) {
      let drop=drops[i];
      for(let j=0;j<i;j++){
        const t=(i-j)/5;
        drop=Math.min(drop,drops[j]+26*t*t*(3-2*t));
      }
      profile.push(drop-1.35*Math.sin(i*Math.PI/5));
    }
    return profile;
  },
  // Estimate the exposed space under the free edge. A note on a tall book
  // should cast a short shadow unless it actually overhangs the cover.
  edgeGap(face,elevation,supports,depth=.45) {
    const [,,right,left]=face.points;
    let gap=0;
    for(const t of [.08,.5,.92]) {
      const p={x:left.x+(right.x-left.x)*t,y:left.y+(right.y-left.y)*t};
      let level=.1;
      for(const surface of supports) {
        const {bounds:b,points}=surface;
        if(p.x<b.left || p.x>b.right || p.y<b.top || p.y>b.bottom) continue;
        if(points.every((a,i)=>{
          const end=points[(i+1)%points.length];
          return (end.x-a.x)*(p.y-a.y)-(end.y-a.y)*(p.x-a.x)>=-1e-5;
        })) level=Math.max(level,surface.heightAt(p));
      }
      gap+=Math.max(0,elevation-depth-level);
    }
    return Math.min(16,gap/3);
  },
  height(rest,body,terrain,riders=[]) {
    const below=terrain.filter(s=>!(s.cardOrder>body.cardOrder));
    return rest.minimum(body,below.concat(riders),body.depth??.45,0,0);
  },
  stack(rest,rows,terrain) {
    const core=globalThis.NomadContactCore;
    const flat={elevation:0,tiltX:0,tiltY:0};
    const ordered=[...rows].sort((a,b)=>a.cardOrder-b.cardOrder);
    const footprints=ordered.map(body=>rest.face(body,flat));
    const indices=new Map(ordered.map((body,i)=>[body,i]));
    const graph=core.support.graph(ordered,body=>{
      const i=indices.get(body), bases=[];
      for(let j=0;j<i;j++) {
        if(rest.overlapRise(footprints[i],footprints[j])!==undefined) bases.push(ordered[j]);
      }
      return bases;
    });
    const poses=new Map();
    for(const body of graph.order) {
      const riders=graph.under.get(body).map(lower=>poses.get(lower).face);
      const elevation=this.height(rest,body,terrain,riders);
      const face=rest.face(body,{...flat,elevation});
      const supports=terrain.filter(s=>!(s.cardOrder>body.cardOrder)).concat(riders);
      const bend=!graph.above.get(body).length && this.edgeBend?.(body,elevation,supports);
      poses.set(body,{elevation,face,bend,gap:this.edgeGap(face,elevation,supports,body.depth)});
    }
    return rows.map(body=>poses.get(body));
  },
};

;
'use strict';

(() => {
  const radians=Math.PI/180;
  // Coordinates in the note's unrotated frame. Keep the negative half-plane.
  function clip(points,{nx,ny,edge}) {
    const output=[];
    for(let i=0;i<points.length;i++) {
      const a=points[i],b=points[(i+1)%points.length];
      const da=a.x*nx+a.y*ny-edge, db=b.x*nx+b.y*ny-edge;
      if(da<=0) output.push(a);
      if((da>0)!==(db>0)) {
        const t=da/(da-db);
        output.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});
      }
    }
    return output;
  }
  const area=points=>Math.abs(points.reduce((sum,a,i)=>{
    const b=points[(i+1)%points.length];
    return sum+a.x*b.y-b.x*a.y;
  },0))/2;
  const sides=(w,h)=>[
    {nx:1,ny:0,edge:w},{nx:-1,ny:0,edge:w},
    {nx:0,ny:1,edge:h},{nx:0,ny:-1,edge:h},
  ];
  function contact(body,board) {
    const {halfX:w,halfY:h}=body;
    if(!board || !(w>0 && h>0 && board.width>0 && board.height>0)) return;
    const a=(board.angle??0)*radians,b=a-(body.angle??0)*radians;
    const dx=board.x+board.width/2-body.x,dy=board.y+board.height/2-body.y;
    const edges=sides(board.width/2,board.height/2).map(({nx,ny,edge})=>({
      nx:nx*Math.cos(b)-ny*Math.sin(b),ny:nx*Math.sin(b)+ny*Math.cos(b),
      edge:edge+nx*(dx*Math.cos(a)+dy*Math.sin(a))+ny*(dy*Math.cos(a)-dx*Math.sin(a)),
    }));
    const patch=edges.reduce(clip,[{x:-w,y:-h},{x:w,y:-h},{x:w,y:h},{x:-w,y:h}]);
    const fraction=area(patch)/(4*w*h);
    if(area(patch)<=.02) return;
    const band=Math.min(48,2*h);
    const glued=area(clip(patch,{nx:0,ny:1,edge:band-h}))/(2*w*band);
    return {edges,patch,attached:fraction>=.1 && (glued>=.25 || fraction>=.5)};
  }
  function adhesive(body,board) {
    return Boolean(contact(body,board)?.attached);
  }

  function bend(body,board,elevation,supports=[]) {
    // Paper thickness .45 plus .10 clearance above the timber.
    if(!board || Math.abs(elevation-board.elevation-.55)>.02 || elevation<=.55) return null;
    const hit=contact(body,board);
    // Physical contact can be much smaller than the adhesive patch needed
    // to carry a note when the board moves.
    if(!hit || (!hit.attached && !supports.length)) return null;
    const {halfX:w,halfY:h}=body;
    const sheet=[{x:-w,y:-h},{x:w,y:-h},{x:w,y:h},{x:-w,y:h}];
    const distance=(p,d)=>p.x*d.nx+p.y*d.ny-d.edge;
    const depth=elevation-.55, length=Math.max(92,depth*3.8);
    // Approximate Euclidean distance from the supporting rectangle with
    // tangent planes. Each corner fans out in 22.5 degree steps, joining
    // the straight edges on shared lines with identical height.
    const directions=hit.edges.filter(d=>sheet.some(p=>distance(p,d)>1e-6));
    if(!directions.length) return null;
    const axes=directions.slice();
    for(const [i,a] of axes.entries()) for(const b of axes.slice(i+1)) {
      if(Math.abs(a.nx*b.nx+a.ny*b.ny)>.01) continue;
      if(area(clip(clip(sheet,inverse(a)),inverse(b)))<.001) continue;
      for(let k=1;k<=3;k++){
        const c=Math.cos(k*Math.PI/8),s=Math.sin(k*Math.PI/8);
        directions.push({nx:c*a.nx+s*b.nx,ny:c*a.ny+s*b.ny,edge:c*a.edge+s*b.edge});
      }
    }
    function inverse({nx,ny,edge}) {return {nx:-nx,ny:-ny,edge:-edge};}
    const cut=(poly,d,pad=0)=>clip(poly,{...d,edge:d.edge+pad});
    const {nx,ny,edge}=axes[0];
    const segments=[{nx,ny,start:-w*Math.abs(nx)-h*Math.abs(ny),end:edge,drop:0,slope:0,
      points:axes.reduce((poly,d)=>cut(poly,d,.45),sheet)}];
    const regions=[];
    for(const d of directions) {
      const sides=directions.filter(q=>q!==d).map(q=>({nx:q.nx-d.nx,ny:q.ny-d.ny,edge:q.edge-d.edge}));
      const zone=sides.reduce(clip,clip(sheet,inverse(d)));
      if(area(zone)<1e-6) continue;
      const reach=Math.max(...zone.map(p=>distance(p,d)));
      const count=Math.min(7,Math.max(1,Math.ceil(reach/length*7)));
      const startIndex=segments.length;
      let start=d.edge,drop=0;
      const paint=sides.reduce((poly,q)=>cut(poly,q,.45*Math.hypot(q.nx,q.ny)),sheet);
      for(let i=1;i<=count+(reach>length?1:0);i++){
        const offset=i>count?reach:Math.min(reach,length*i/7);
        const end=d.edge+offset, next=profile(offset);
        if(end-start<1e-7) continue;
        const slope=(next-drop)/(end-start);
        const strip=(poly,pad)=>cut(cut(poly,inverse({...d,edge:start}),pad),{...d,edge:end},pad);
        segments.push({nx:d.nx,ny:d.ny,start,end,drop,slope,points:strip(paint,.45)});
        start=end;drop=next;
      }
      regions.push({d,sides,startIndex,endIndex:segments.length});
    }
    const a=(body.angle??0)*radians,c=Math.cos(a),s=Math.sin(a);
    const local=p=>({x:(p.x-body.x)*c+(p.y-body.y)*s,y:(p.y-body.y)*c-(p.x-body.x)*s});
    const world=p=>({x:body.x+p.x*c-p.y*s,y:body.y+p.x*s+p.y*c});
    let scale=1;
    for(const surface of supports) {
      if(surface.cardOrder>body.cardOrder) continue;
      const polygon=sides(w,h).reduce(clip,surface.points.map(local));
      if(!polygon.length) continue;
      for(const {d,sides,startIndex,endIndex} of regions) {
        if(!polygon.some(p=>distance(p,d)>1e-6)) continue;
        const zone=sides.reduce(clip,polygon);
        for(let i=startIndex;i<endIndex;i++) {
          const part=segments[i];
          const strip=clip(clip(zone,inverse({...d,edge:part.start})),{...d,edge:part.end});
          for(const p of strip) {
            const dz=part.drop+part.slope*(distance(p,d)+d.edge-part.start);
            if(dz>1e-7) scale=Math.min(scale,(elevation-.45-surface.heightAt(world(p)))/dz);
          }
        }
      }
    }
    if(!segments.some(p=>(p.drop+p.slope*(p.end-p.start))*scale>=.2)) return null;
    for(const part of segments) {part.drop*=scale;part.slope*=scale;}
    // All sectors use the same knots. Even a short sector ending inside
    // the bend must meet its neighbours at exactly the same height.
    function profile(offset) {
      const u=Math.min(7,offset*7/length),i=Math.floor(u);
      const ease=t=>t*t*(3-2*t);
      const low=ease(i/7);
      return depth*(low+(u-i)*(ease((i+1)/7)-low));
    }
    function depthAt(x,y) {
      const offset=Math.max(0,...directions.map(d=>distance({x,y},d)));
      return scale*profile(offset);
    }
    return {nx,ny,edge,segments,depthAt,axes};
  }
  // Read the actual support face, including its clearance. Only a level
  // rectangular ledge can anchor a crease. Inclined planes still limit sag.
  function edgeBend(body,elevation,supports) {
    if(elevation<2) return null;
    for(const {points,heightAt} of supports) {
      if(points.length!==4 || !points.every(p=>Math.abs(heightAt(p)+.45-elevation)<.02)) continue;
      const [a,b,c,d]=points;
      const width=Math.hypot(b.x-a.x,b.y-a.y),height=Math.hypot(d.x-a.x,d.y-a.y);
      const result=bend(body,{x:(a.x+c.x-width)/2,y:(a.y+c.y-height)/2,width,height,
        angle:Math.atan2(b.y-a.y,b.x-a.x)/radians,elevation:elevation-.55},elevation,supports);
      if(result) return result;
    }
    return null;
  }
  Object.assign(globalThis.NomadContactCore.notes,{adhesive,bend,edgeBend});
})();

;
'use strict';

// The editable controls stay mounted. The read-only print
// needs facets. Each strip shares a local coordinate system with the paper.
window.NomadNoteSurface=(()=>{
  const prints=new WeakMap();
  const geometry=new WeakMap();
  const zero=()=>0;
  function tabs(node) {
    const state=geometry.get(node);
    if(!state || !node.matches('.notes-card.is-selected:not(.is-editing)')) return;
    const {body,elevation,supports,depthAt}=state;
    const side=node.classList.contains('tabs-left')?-1:1;
    const buttons=node.querySelectorAll('.notes-tabs button:not([hidden])');
    const span=Math.min(207,body.halfY*2-48);
    buttons.forEach((button,i)=>{
      if(button.classList.contains('armed')) return;
      const y=span*((i+.5)/buttons.length-.5);
      const z=window.NomadContactCore.notes.tabProfile(body,elevation,supports,depthAt,side,y);
      // A single real button remains the hit area. Five 11px pieces share
      // one leather texture and one embossed glyph, with no animation loop.
      const glyph=button.querySelector('svg');
      if(!glyph) return;
      if(!button.querySelector('.tab-grain')) {
        const pieces=[];
        for(let k=0;k<5;k++){
          const piece=document.createElement('span');
          piece.className='tab-grain';
          piece.setAttribute('aria-hidden','true');
          piece.style.setProperty('--from',(k*11-.65)+'px');
          piece.style.setProperty('--to',(44-k*11-.65)+'px');
          piece.append(glyph.cloneNode(true));
          pieces.push(piece);
        }
        button.replaceChildren(...pieces);
      }
      const grade=(z[5]-z[0])/55;
      const dy=Math.min(24,span/buttons.length/2);
      const cross=(depthAt(side*body.halfX,y-dy)-depthAt(side*body.halfX,y+dy))/(2*dy);
      button.style.setProperty('--strap-shape','matrix3d('+[1,0,-grade*side,0,0,1,cross,0,0,0,1,0,0,0,-z[0]-.35,1]+')');
      button.style.setProperty('--cast-gap',Math.min(9,2+Math.max(0,grade)*15)+'px');
      for(const [k,piece] of Array.from(button.children).entries()){
        const slope=(z[k]-z[k+1])/11+grade;
        const at=z[0]-z[k]+(grade-slope)*11*k;
        piece.style.transform='matrix3d('+[1,0,slope*side,0,0,1,0,0,0,0,1,0,0,0,at,1]+')';
      }
    });
  }
  // Clipping the parent would flatten its 3D descendants. Apply the same
  // occlusion mask to the ink and paper inside each facet instead.
  const masks=new WeakMap();
  function cover(node,clip,project) {
    masks.set(node,clip);
    const folded=prints.get(node);
    const path=folded?'':clip;
    if(node.style.clipPath!==path) node.style.clipPath=path;
    const mask=folded && clip || '';
    if(node.style.getPropertyValue('--note-mask')!==mask) node.style.setProperty('--note-mask',mask);
    if(folded && (project || folded.masked)) {
      folded.masked=Boolean(project);
      for(const {ink,part} of folded.planes) {
        const path=project ? project({...part,drop:part.drop*folded.amount,slope:part.slope*folded.amount}) || 'none' : '';
        if(ink.style.clipPath!==path) ink.style.clipPath=path;
      }
    }
  }
  function clear(node) {
    const print=prints.get(node);
    if(!print) return;
    print.layer.remove();
    prints.delete(node);
    node.classList.remove('has-bend');
    cover(node,masks.get(node) || '');
    for(const button of node.querySelectorAll('[data-corner],[data-turn-corner]')) button.style.removeProperty('--note-z');
  }
  function paint(node,note,body,bend,elevation,supports,amount=1) {
    const depthAt=bend ? (x,y)=>amount*bend.depthAt(x,y) : zero;
    geometry.set(node,{body,elevation,supports,depthAt});
    tabs(node);
    if(!bend || node.matches('.is-editing,.has-sections')) {
      clear(node);
      return;
    }
    const {halfX:w,halfY:h}=body;
    const {segments}=bend;
    const key=JSON.stringify([w,h,body.angle,note.title,note.body,bend.axes,bend.depthAt(-w,-h),bend.depthAt(w,-h),bend.depthAt(w,h),bend.depthAt(-w,h)]);
    const last=prints.get(node);
    if(node.classList.contains('is-selected')) {
      for(const button of node.querySelectorAll('[data-corner],[data-turn-corner]')){
        const corner=button.dataset.corner||button.dataset.turnCorner;
        button.style.setProperty('--note-z',(1-depthAt(corner.endsWith('w')?-w:w,corner.startsWith('n')?-h:h))+'px');
      }
    }
    if(last?.key===key) {
      last.amount=amount;
      last.layer.style.transform=amount===1?'':'scaleZ('+amount+')';
      return;
    }
    const text=node.querySelector('textarea');
    // Scroll the original transparent textarea and offset the same ink on
    // every visible plane. There is only one native scroll position.
    if(!text.dataset.foldScroll) {
      text.dataset.foldScroll='1';
      text.addEventListener('scroll',()=>node.style.setProperty('--ink-y',-text.scrollTop+'px'));
    }
    node.style.setProperty('--ink-y',-text.scrollTop+'px');
    const layer=document.createElement('div');
    layer.className='note-fold';
    if(amount<1) {
      layer.classList.add('note-fold-landing');
      layer.style.transform='scaleZ('+amount+')';
    }
    layer.setAttribute('aria-hidden','true');
    const tip=Math.max(...segments.map(p=>p.drop+p.slope*(p.end-p.start)));
    const shadow=document.createElement('div');
    shadow.className='note-edge-shadow';
    shadow.style.transform='translateZ('+(-tip-.25)+'px)';
    layer.append(shadow);
    const light=window.NomadTableLight.shadowOffset(1,body.angle);
    const print=document.createElement('div');
    print.className='note-print';
    for(const [kind,value] of [['title',note.title],['body',note.body]]) {
      const line=document.createElement('div');
      line.className='note-print-'+kind;
      line.textContent=value;
      print.append(line);
    }
    const planes=[];
    for(const [index,part] of segments.entries()) {
      const {nx,ny,start,drop,slope,points}=part;
      const facet=document.createElement('div');
      facet.className='note-facet';
      // Clip the backing layer to the strip's bounds, not the full sheet.
      const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y));
      const right=Math.max(...points.map(p=>p.x)),bottom=Math.max(...points.map(p=>p.y));
      facet.style.inset=[y+h,w-right,h-bottom,x+w].join('px ')+'px';
      facet.style.transformOrigin=(-x)+'px '+(-y)+'px';
      facet.style.clipPath='polygon('+points.map(p=>(p.x-x)+'px '+(p.y-y)+'px').join(',')+')';
      // CSS matrix columns map paper x and y to the height of the fitted plane.
      facet.style.transform='matrix3d('+[1,0,-slope*nx,0, 0,1,-slope*ny,0,
        0,0,1,0, 0,0,slope*start-drop,1].join(',')+')';
      // Interpolate illumination across each strip instead of drawing
      // abrupt colour steps at the joint between two planes.
      if(slope) {
        const colour=q=>{
          const diffuse=(1-q*(nx*light.x+ny*light.y))/Math.hypot(1,q);
          const shade=Math.min(.16,Math.abs(diffuse-1)*.48);
          return diffuse<1?'rgba(75,51,16,'+shade+')':'rgba(255,255,241,'+shade+')';
        };
        const mean=other=>other?.nx===nx && other.ny===ny && other.slope ?
          (other.slope+slope)/2:0;
        const origin=w*Math.abs(nx)+h*Math.abs(ny);
        const from=colour(mean(segments[index-1])),to=colour(mean(segments[index+1]));
        facet.style.setProperty('--fold-shade','linear-gradient('+Math.atan2(nx,-ny)+'rad,'+
          from+' '+(origin+start)+'px,'+to+' '+(origin+part.end)+'px)');
      }
      const ink=print.cloneNode(true);
      ink.style.inset=[-y-h,right-w,bottom-h,-x-w].join('px ')+'px';
      planes.push({ink,part});
      facet.append(ink);
      layer.append(facet);
    }
    last?.layer.remove();
    node.append(layer);
    node.classList.add('has-bend');
    prints.set(node,{layer,key,planes,tip,amount});
    cover(node,masks.get(node)||'');
  }
  return {tabs,paint,clear,cover,depth(node){
    const print=prints.get(node);
    return print ? print.tip*print.amount : 0;
  }};
})();

;
'use strict';

// Print notes on the same world plane as article sheets.
window.NomadNotes = {
  mount({camera, world, storage, language, noteElevation, onLoadsChanged, focusNote}) {
    const labels = {
      ru:['Добавить стикер','Стикер','Личная карточка','Название','Запиши мысль…','Удалить','Переместить','Изменения стикеров только в этой вкладке. Скопируй текст перед выходом.','На столе уже 64 записи'],
      en:['Add note','Note','Personal card','Title','Write a thought…','Delete','Move','Changes only in this tab. Copy your notes before leaving.','64 notes on this table'],
      es:['Añadir nota','Nota','Ficha personal','Título','Escribe una idea…','Eliminar','Mover','Cambios solo en esta pestaña. Copia el texto antes de salir.','Ya hay 64 notas'],
      id:['Tambah catatan','Catatan','Kartu pribadi','Judul','Tulis ide…','Hapus','Geser','Perubahan hanya di tab ini. Salin teks sebelum keluar.','Sudah ada 64 catatan']
    };
    const [add, sticky, card, title, body, remove, move, warning, limit] = labels[language] || labels.en;

    const key = 'nomad101.notes.v1';
    const [resize, rotate] = ({
      ru:['Изменить размер','Повернуть'],es:['Cambiar tamaño','Girar'],id:['Ubah ukuran','Putar']
    })[language] || ['Resize','Rotate'];
    const [edit, done, cancel] = ({
      ru:['Изменить','Готово','Отмена'],es:['Editar','Listo','Cancelar'],id:['Edit','Selesai','Batal']
    })[language] || ['Edit','Done','Cancel'];
    const layer = document.createElement('div');
    layer.className = 'notes-layer';
    const status = document.createElement('div');
    status.setAttribute('role','alert');
    layer.append(status);
    document.body.append(layer);
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'notes-add';
    button.title = add;
    button.setAttribute('aria-label',add);
    button.innerHTML = '<span class="tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 3h18v12l-6 6H3zM15 21v-6h6M7 10h8m-4-4v8"/></svg></span><span class="tool-caption"></span>';
    button.lastChild.textContent = sticky;
    const creations=document.getElementById('dock-creations');
    if(creations){
      creations.append(button);
      button.addEventListener('click',()=>window.NomadDockMenu.close());
    }else document.querySelector('.dock-d03-rail [data-flight="desk"]').after(button);

    let raw, notes = [], blocked = false;
    let selected, topOrder = 0;
    const empty = note => !note.title.trim() && !note.body.trim();
    let blocks, loadingBlocks;
    function loadBlocks(ready) {
      if (blocks) return ready();
      loadingBlocks ??= import('./editor-blocks.js?v=68');
      loadingBlocks.then(module=>{blocks=module;ready();},()=>{loadingBlocks=undefined;});
    }
    const directions = ({
      ru:['Поднять абзац','Опустить абзац'],es:['Subir párrafo','Bajar párrafo'],
      id:['Pindahkan paragraf ke atas','Pindahkan paragraf ke bawah']
    })[language] || ['Move paragraph up','Move paragraph down'];
    const [fold,leafLimit] = ({
      ru:['Свернуть раздел','На одной карточке можно раскрыть до 8 разделов'],
      es:['Plegar sección','Máximo de 8 secciones abiertas por ficha'],
      id:['Lipat bagian','Maksimal 8 bagian terbuka per kartu']
    })[language] || ['Fold section','Up to 8 open sections per card'];
    document.addEventListener('pointerdown',e => {
      if (selected && !selected.node.contains(e.target)) selected.clear();
    },true);
    const clamp = (n,min,max) => Math.max(min, Math.min(max,n));
    const wrap = degrees => ((degrees % 360 + 540) % 360) - 180;
    const papers = new Map(), levels = new WeakMap();
    const faces = new WeakMap(), moving = new Set();
    const landings = new WeakMap();
    let settle, readTerrain, lastPhysical, loadFrame;
    let loads=[];
    function cacheLoads() {
      const next=[];
      for(const [note,node] of papers) {
        const {x,y,width,height,angle}=noteBody(note,node);
        next.push({x,y,angle,halfX:width/2,halfY:height/2,cardOrder:note.cardOrder??topOrder});
      }
      if(JSON.stringify(loads)===JSON.stringify(next)) return;
      loads=next;
      if(onLoadsChanged && loadFrame===undefined) loadFrame=requestAnimationFrame(()=>{
        loadFrame=undefined;
        onLoadsChanged();
      });
    }
    const worldPoint = (e,z) => camera.toWorld({x:e.clientX,y:e.clientY},z);
    const bearing = (p,c) => Math.atan2(p.y-c.y,p.x-c.x)*180/Math.PI;
    const width = n => Number.isFinite(n.width) ? clamp(n.width,220,1200) : 324;
    const height = n => Number.isFinite(n.height) ? clamp(n.height,160,1200) : 224;
    const angle = n => Number.isFinite(n.angle) ? wrap(n.angle) : 0;
    function unavailable() {
      blocked = true;
      status.textContent = warning;
    }
    try {
      raw = storage.getItem(key);
      const data = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(data) || data.length > 64 || !data.every(n =>
        n && Number.isFinite(n.x) && Number.isFinite(n.y) &&
        typeof n.title === 'string' && n.title.length <= 90 &&
        typeof n.body === 'string' && n.body.length <= 4000 &&
        typeof n.card === 'boolean' && (n.leaves===undefined ||
          n.card && Array.isArray(n.leaves) && n.leaves.length<=8 &&
          n.leaves.every(l=>l && Number.isFinite(l.x) && Number.isFinite(l.y) &&
            Number.isInteger(l.slot) && l.slot>=0 && l.slot<(n.body.match(/^##[ \t]+\S/gm)?.length??0)) &&
          new Set(n.leaves.map(l=>l.slot)).size===n.leaves.length))) throw Error('Invalid notes');
      // Placement commits the paper. Editing a new sheet only lasts for this session.
      notes = data.map(note=>({...note,card:true}));
    } catch { unavailable(); }

    function save() {
      cacheLoads();
      queueStack();
      if (blocked) return;
      try {
        if (storage.getItem(key) !== raw) return unavailable();
        const next = JSON.stringify(notes.map(note=>note.card ? note : {...note,card:true}));
        storage.setItem(key,next);
        raw = next;
        status.textContent = '';
      } catch { unavailable(); }
    }
    function noteBody(note,node) {
      return {x:note.x,y:note.y,angle:angle(note),
        width:note.card ? width(note) : node.offsetWidth || 324,
        height:note.card ? height(note) : node.offsetHeight || 218};
    }
    // Keep the active controls above adjacent raised objects. The extra clearance
    // is temporary and never contributes to the load or the saved paper size.
    function clearance(note,node) {
      return node.classList.contains('is-editing') && note.card ? 58 : 0;
    }
    function supportHeight(note,node,supports) {
      const {angle:degrees,width:w,height:h} = noteBody(note,node);
      const pad=clearance(note,node);
      const riders=pad || moving.has(node) ?
        [...papers.values()].filter(n=>n!==node).map(n=>faces.get(n)).filter(Boolean) : [];
      return noteElevation?.({...note,angle:degrees,halfX:w/2+pad,halfY:h/2+pad},supports,riders) ?? 116;
    }
    function paintStack(note,node,row,pose,z,supports,bendAmount=1) {
      if(Math.abs(z-levels.get(node))>.01) place(note,node,z);
      if(note.card) window.NomadNoteSurface?.paint(node,note,row,pose?.bend,z,supports,bendAmount);
      if(note.card && lastPhysical) cover(note,node,lastPhysical);
    }
    function land(note,node,row,pose,z,supports,landing) {
      landing.target={row,pose,z,supports};
      if(landing.frame) return;
      function draw(now) {
        if(landings.get(node)!==landing || !node.isConnected) return;
        landing.start??=now;
        const {row,pose,z,supports}=landing.target;
        const step=window.NomadContactCore.notes.landing(landing.from,z,now-landing.start);
        if(step.done) landings.delete(node);
        paintStack(note,node,row,pose,step.elevation,supports,Math.max(.001,step.bend));
        if(!step.done) landing.frame=requestAnimationFrame(draw);
      }
      landing.frame=requestAnimationFrame(draw);
    }
    function queueStack(immediate=false) {
      clearTimeout(settle);
      if(!papers.size || !readTerrain) return;
      settle=setTimeout(()=>{
        if(moving.size) return;
        cacheLoads();
        const supports=readTerrain();
        const ordered=notes.flatMap(note=>[note,...(note.leaves??[])]).filter(note=>papers.has(note));
        // Editing floats above the stack without remounting a focused input.
        const active=ordered.findIndex(note=>papers.get(note).classList.contains('is-editing'));
        if(active>=0) ordered.push(...ordered.splice(active,1));
        const rows=ordered.map(note=>{
          const {x,y,width,height,angle}=noteBody(note,papers.get(note));
          return {x,y,angle,halfX:width/2,halfY:height/2,cardOrder:note.cardOrder??topOrder};
        });
        const poses=noteElevation?.stack?.(rows,supports);
        ordered.forEach((note,i)=>{
          const node=papers.get(note), pose=poses?.[i];
          const z=clearance(note,node) ? supportHeight(note,node,supports) :
            (pose?.elevation ?? supportHeight(note,node,supports));
          if(pose) {
            faces.set(node,pose.face);
            node.style.setProperty('--note-gap',pose.gap.toFixed(2)+'px');
          }
          const landing=landings.get(node);
          if(landing && !clearance(note,node)) land(note,node,rows[i],pose,z,supports,landing);
          else {
            landings.delete(node);
            paintStack(note,node,rows[i],pose,z,supports);
          }
        });
      },immediate?0:80);
    }
    function promote(note) {
      const index=notes.indexOf(note);
      if(index>=0 && index<notes.length-1) notes.push(...notes.splice(index,1));
    }
    // Notes are DOM elements above the GPU canvas. Subtract each higher card
    // from the remaining visible pieces so stacked cards never punch a hole
    // back through one another. The same path clips pointer events.
    function subtract(polygon, corners) {
      const pieces=[];
      for(let i=0;i<4 && polygon.length>=3;i++){
        const a=corners[i], b=corners[(i+1)%4];
        const side=p=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
        const inside=[], outside=[];
        for(let j=0;j<polygon.length;j++){
          const p=polygon[j], q=polygon[(j+1)%polygon.length];
          const u=side(p), v=side(q);
          (u>=0?inside:outside).push(p);
          if((u>=0)!==(v>=0)){
            const t=u/(u-v), cut={x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)};
            inside.push(cut);
            outside.push(cut);
          }
        }
        if(outside.length>=3)pieces.push(outside);
        polygon=inside;
      }
      return pieces;
    }
    function cover(note,node,physical) {
      if(node.classList.contains('is-editing') || moving.has(node))return;
      const w=width(note), h=height(note), z=levels.get(node);
      const r=angle(note)*Math.PI/180, c=Math.cos(r), s=Math.sin(r);
      const depth=window.NomadNoteSurface.depth(node);
      const rays=[];
      function project(screen,level) {
        const at=camera.toWorld(screen,level);
        const dx=at.x-note.x,dy=at.y-note.y;
        return {x:w/2+c*dx+s*dy,y:h/2+c*dy-s*dx};
      }
      for(const [card,slot] of physical){
        if(!(card.z>note.cardOrder) || !slot.surface) continue;
        const screen=slot.surface.points.map(p=>camera.toScreen(p,p.z));
        const top=screen.map(p=>project(p,z));
        const bottom=depth?screen.map(p=>project(p,z-depth)):top;
        const box=depth?top.concat(bottom):top;
        if(box.some(p=>!Number.isFinite(p.x+p.y)) ||
           box.every(p=>p.x<=0) || box.every(p=>p.x>=w) ||
           box.every(p=>p.y<=0) || box.every(p=>p.y>=h)) continue;
        rays.push({top,bottom});
      }
      if(!rays.length) return window.NomadNoteSurface.cover(node,'');
      // A corner's camera ray intersects each facet at a different point.
      // Project just its two endpoints once, then solve the plane equation.
      function pathAt(part) {
        let pieces=[[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}]];
        for(const {top,bottom} of rays) {
          const corners=!part ? top : top.map((p,i)=>{
            const dx=bottom[i].x-p.x,dy=bottom[i].y-p.y;
            const {drop,slope,nx,ny,start}=part;
            const denominator=depth-slope*(nx*dx+ny*dy);
            if(Math.abs(denominator)<1e-6) return p;
            const t=(drop+slope*(nx*(p.x-w/2)+ny*(p.y-h/2)-start))/denominator;
            return {x:p.x+t*dx,y:p.y+t*dy};
          });
          pieces=pieces.flatMap(piece=>subtract(piece,corners));
          if(!pieces.length)return 'inset(50%)';
        }
        const path=pieces.map(piece=>'M'+piece.map(p=>p.x.toFixed(2)+' '+p.y.toFixed(2)).join('L')+'Z').join('');
        return 'path("'+path+'")';
      }
      window.NomadNoteSurface.cover(node,pathAt(),depth?pathAt:undefined);
    }
    function place(note, node, elevation = supportHeight(note,node)) {
      const degrees = angle(note);
      window.NomadTableLight?.applyPaperDirection(node,degrees);
      levels.set(node,elevation);
      node.style.transform = 'translate3d('+note.x+'px,'+note.y+'px,'+elevation+'px) translate(-50%,-50%) rotate('+degrees+'deg)';
      if (note.card) {
        node.style.width = width(note)+'px';
        node.style.height = height(note)+'px';
        const rad = degrees*Math.PI/180;
        const edge = (sign) => camera.toScreen({
          x:note.x+sign*(width(note)/2+54)*Math.cos(rad),
          y:note.y+sign*(width(note)/2+54)*Math.sin(rad)
        },elevation);
        const right = edge(1), left = edge(-1);
        const visible = p => p.x > 0 && p.x < innerWidth-66 && p.y > 0 && p.y < innerHeight-70;
        node.classList.toggle('tabs-left',!visible(right) && visible(left));

      }
    }

    function mountLeaf(leaf,section,owner,close) {
      const sheet=document.createElement('article');
      sheet.className='notes-paper notes-leaf';
      sheet.dataset.boardInteractive='';
      sheet.innerHTML='<button type="button" class="notes-leaf-grip"></button><div tabindex="0"></div><footer></footer><button type="button" class="notes-fold"></button>';
      const [grip,content,source,corner]=sheet.children;
      grip.textContent=section.title;
      grip.setAttribute('aria-label',move+' · '+section.title);
      content.textContent=section.text;
      source.textContent=owner;
      corner.setAttribute('aria-label',fold);
      corner.title=fold;
      corner.onclick=close;
      let hold;
      sheet.onpointerdown=e=>{
        e.stopPropagation();
        if (hold || e.button!==0 || !e.isPrimary || e.target!==grip) return;
        camera.stop();
        const z=levels.get(sheet);
        hold={id:e.pointerId,z,start:worldPoint(e,z),x:leaf.x,y:leaf.y};
        moving.add(sheet);
        grip.setPointerCapture(e.pointerId);
      };
      grip.onpointermove=e=>{
        if (hold?.id!==e.pointerId) return;
        const at=worldPoint(e,hold.z);
        hold.pose={...leaf,x:clamp(hold.x+at.x-hold.start.x,-100000,100000),
          y:clamp(hold.y+at.y-hold.start.y,-100000,100000)};
        place(hold.pose,sheet,hold.z);
      };
      grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=e=>{
        if (hold?.id!==e.pointerId) return;
        if (e.type==='pointerup' && hold.pose) Object.assign(leaf,hold.pose);
        hold=null;
        moving.delete(sheet);
        queueStack();
        place(leaf,sheet);
        if (e.type==='pointerup') save();
      };
      sheet.onkeydown=e=>{
        e.stopPropagation();
        if (e.key==='Escape') return close();
        if (e.target!==grip || !e.key.startsWith('Arrow')) return;
        e.preventDefault();
        leaf.x=clamp(leaf.x+10*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),-100000,100000);
        leaf.y=clamp(leaf.y+10*((e.key==='ArrowDown')-(e.key==='ArrowUp')),-100000,100000);
        place(leaf,sheet);
        save();
      };
      papers.set(leaf,sheet);
      queueStack();
      world.append(sheet);
      place(leaf,sheet);
      return sheet;
    }
    function show(note, fresh=false) {
      const node = document.createElement('article');
      node.className = 'notes-paper';
      node.innerHTML = '<button type="button" class="notes-move"></button><input maxlength="90" autocomplete="off"><textarea maxlength="4000"></textarea><footer><button type="button" class="notes-convert"></button></footer><div class="notes-tabs"><button type="button" class="notes-edit"></button><button type="button" class="notes-cancel"></button><button type="button" class="notes-delete"></button></div>';
      const handle = node.querySelector('.notes-move');
      const del = node.querySelector('.notes-delete');
      const name = node.querySelector('input');
      const text = node.querySelector('textarea');
      const convert = node.querySelector('footer button');

      const icon = (el,label,path) => {
        el.title = label;
        el.setAttribute('aria-label',label);
        el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
      };
      const bin = 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7';
      const tick = 'M4 12l5 5L20 6';
      let editing = false, armed = false;
      function arm(value) {
        if (!value && !armed && del.firstElementChild) return;
        armed = value;
        del.classList.toggle('armed',value);
        if (value) del.textContent=remove+'?';
        else {
          icon(del,remove,bin);
          if(note.card) window.NomadNoteSurface?.tabs(node);
        }
      }
      del.onblur = ()=>arm(false);
      arm(false);
      const action = node.querySelector('.notes-edit');
      const discard = node.querySelector('.notes-cancel');
      const [alignLabel,zoomLabel] = ({
        ru:['Выровнять','Приблизить'],es:['Enderezar','Acercar'],id:['Luruskan','Perbesar']
      })[language] || ['Straighten','Zoom in'];
      const tool = (kind,label,path,run) => {
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'notes-'+kind;
        icon(control,label,path);
        control.onclick = run;
        del.before(control);
        return control;
      };
      const align = tool('align',alignLabel,'M3 20h18M6 16V4h12v12zM10 8h4M10 12h4',()=>{
        note.angle = 0;
        place(note,node);
        queueStack();
        save();
      });
      const zoom = tool('zoom',zoomLabel,'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6M7 10h6M10 7v6',()=>{
        const rad = angle(note)*Math.PI/180;
        const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
        const w = width(note)*c+height(note)*s+120, h = width(note)*s+height(note)*c+104;
        focusNote?.({x:note.x-w/2,y:note.y-h/2,width:w,height:h});
      });
      for (const tab of [action,discard,align,zoom,del]) tab.classList.add('leather-tab');
      const heading=document.createElement('button');
      heading.className='notes-heading';
      heading.type='button';
      heading.hidden=true;
      icon(heading,({ru:'Заголовок раздела',id:'Judul bagian',es:'Título de sección'})[language]||'Section heading',
        'M4 5v14M14 5v14M4 12h10M17 15q0-3 3-2c4 2-3 5-3 7h5');
      heading.onpointerdown=e=>e.preventDefault();
      heading.onclick=()=>{
        const result=blocks.toggleHeading(text.value,text.selectionStart);
        if (!result) return;
        text.value=result.body;
        text.focus({preventScroll:true});
        text.setSelectionRange(result.start,result.end);
        updateShifts();
      };
      const reading=document.createElement('div');
      reading.className='notes-reading';
      reading.hidden=true;
      node.append(heading,reading);
      let printed;
      function unmountLeaves() {
        for(const leaf of note.leaves??[]) {
          papers.get(leaf)?.remove();
          papers.delete(leaf);
        }
      }
      function linkSection(button,section,slot) {
        const mount=leaf=>{
          button.setAttribute('aria-expanded','true');
          if (papers.has(leaf)) return;
          mountLeaf(leaf,section,note.title,()=>{
            papers.get(leaf)?.remove();
            papers.delete(leaf);
            note.leaves=note.leaves.filter(other=>other!==leaf);
            if (!note.leaves.length) delete note.leaves;
            button.setAttribute('aria-expanded','false');
            save();
          });
        };
        button.setAttribute('aria-expanded','false');
        const restored=note.leaves?.find(l=>l.slot===slot);
        if (restored) mount(restored);
        button.onclick=()=>{
          const active=note.leaves?.find(l=>l.slot===slot);
          if (active) return papers.get(active)?.querySelector('.notes-fold').click();
          const count=note.leaves?.length??0;
          if (count>=8) {status.textContent=leafLimit;return;}
          const z=levels.get(node);
          const center=camera.toScreen(note,z);
          const direction=center.x>innerWidth/2?-1:1;
          const zoom=camera.pose.zoom;
          const margin=Math.min(innerWidth/2,155*zoom+12);
          const top=Math.min(innerHeight/2,140*zoom+18);
          const spot=camera.toWorld({
            x:clamp(center.x+direction*(width(note)/2+174)*zoom,margin,innerWidth-margin),
            y:clamp(center.y+(innerWidth<600?180:0)+count*37*zoom,top,Math.max(top,innerHeight-top-86))
          },z);
          const leaf={slot,x:clamp(spot.x,-100000,100000),y:clamp(spot.y,-100000,100000),angle:0};
          (note.leaves??=[]).push(leaf);
          mount(leaf);
          save();
        };
      }
      function readSections() {
        if (!notes.includes(note)) return;
        const show=note.card && text.readOnly && /^##[ \t]+\S/m.test(note.body);
        if (show && !blocks) return loadBlocks(readSections);
        reading.hidden=!show;
        node.classList.toggle('has-sections',show);
        if (!show || printed===note.body) return;
        printed=note.body;
        reading.replaceChildren();
        let slot=0;
        for (const section of blocks.noteSections(note.body)) {
          const sheet=document.createElement('section');
          if (section.title) {
            const h=document.createElement('h3');
            const toggle=document.createElement('button');
            toggle.type='button';
            toggle.textContent=section.title;
            linkSection(toggle,section,slot++);
            h.append(toggle);
            sheet.append(h);
          } else sheet.className='notes-intro';
          if (section.text) {
            const p=document.createElement('p');
            p.textContent=section.text;
            sheet.append(p);
          }
          if(sheet.childElementCount) reading.append(sheet);
        }
      }
      const shifts = [-1,1].map((step,index)=>{
        const button = document.createElement('button');
        button.type='button';
        button.className='notes-shift leather-tab';
        button.hidden=true;
        button.dataset.step=step;
        button.setAttribute('aria-keyshortcuts',step<0?'Alt+ArrowUp':'Alt+ArrowDown');
        icon(button,directions[index],step<0?'M4 4h16M6 13l6-6 6 6M12 7v13':'M4 20h16M6 11l6 6 6-6M12 17V4');
        button.onpointerdown=e=>e.preventDefault();
        button.onclick=()=>shift(step);
        discard.parentElement.append(button);
        return button;
      });
      const moves = ()=>blocks?.paragraphAt(text.value,text.selectionStart,text.selectionEnd);
      function updateShifts() {
        heading.hidden=!editing || text.readOnly || !blocks;
        if(!heading.hidden) {
          const marked=text.value.startsWith('## ',text.value.slice(0,text.selectionStart).lastIndexOf('\n')+1);
          heading.setAttribute('aria-pressed',marked);
          heading.disabled=!marked && text.value.length>text.maxLength-3;
        }
        const available = editing && !text.readOnly && document.activeElement!==name ? moves() : null;
        for (const b of shifts) {
          b.hidden = !available || !(available[1] || available[-1]);
          b.disabled = !available?.[b.dataset.step];
        }
      }
      function shift(step) {
        if (!editing || text.readOnly) return;
        const result=moves()?.[step]?.();
        if (!result) return;
        text.value=result.body;
        text.focus({preventScroll:true});
        text.setSelectionRange(result.start,result.end);
        updateShifts();
      }
      for (const event of ['selectionchange','select','input','focus','click','keyup']) {
        text.addEventListener(event,updateShifts);
      }
      name.addEventListener('focus',updateShifts);
      icon(discard,cancel,'M6 6l12 12M6 18L18 6');
      icon(handle,move,'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3');
      convert.textContent = done;
      for (const corner of ['nw','ne','sw','se']) {
        const grip = document.createElement('button');
        grip.type = 'button';
        grip.dataset.corner = corner;
        grip.className = 'notes-resize';
        grip.setAttribute('aria-label',resize+' '+corner.toUpperCase());
        node.append(grip);
        const turn = document.createElement('button');
        turn.type = 'button';
        turn.dataset.turnCorner = corner;
        // One keyboard stop, four equivalent pointer targets.
        if (corner === 'ne') turn.className = 'notes-rotate';
        else turn.tabIndex = -1;
        icon(turn,rotate,'M4 20A16 16 0 0 1 20 4M1 16l3 4 4-4M16 1l4 3-4 4');
        node.append(turn);
      }
      const selection = {node,clear() {
        arm(false);
        selected = null;
        queueStack();
        if(!note.card) finishNote();
        refresh();
      }};
      function select() {
        if (selected === selection) return;
        selected?.clear();
        selected = selection;
        queueStack();
        refresh();
      }
      action.onclick = () => {
        if (editing) {
          if (note.leaves && blocks) {
            unmountLeaves();
            note.leaves=blocks.relinkLeaves(note.leaves,note.body,text.value);
            if (!note.leaves.length) delete note.leaves;
            printed=undefined;
          }
          note.title = name.value.trim();
          note.body = text.value;
          save();
        }
        editing = !editing;
        if (editing && !blocks) loadBlocks(updateShifts);
        refresh();
        (editing ? name : action).focus({preventScroll:true});
      };
      discard.onclick = () => {
        editing = false;
        refresh();
        action.focus({preventScroll:true});
      };
      handle.title = move;
      del.setAttribute('aria-label',remove);
      del.title = remove;
      name.placeholder = title;
      name.setAttribute('aria-label',title);
      text.placeholder = body;
      text.setAttribute('aria-label',body);
      name.value = note.title;
      text.value = note.body;
      function refresh() {
        node.classList.toggle('notes-card',note.card);
        node.setAttribute('aria-label',note.card ? card : sticky);
        const active = selected === selection;
        // An outside tap parks the draft until the user returns to the card.
        node.classList.toggle('is-selected',active);
        node.classList.toggle('is-editing',active && editing);
        if(active && editing) {
          window.NomadNoteSurface.clear(node);
          window.NomadNoteSurface.cover(node,'');
        }
        if(note.card) queueStack();
        node.tabIndex = note.card ? 0 : -1;
        handle.hidden = convert.hidden = note.card;
        action.parentElement.inert = note.card && !active;
        action.hidden = !note.card;
        align.hidden = zoom.hidden = !note.card || (active && editing);
        discard.hidden = !active || !editing;
        del.hidden = note.card && active && editing;
        name.readOnly = text.readOnly = note.card && !(active && editing);
        readSections();
        updateShifts();
        name.tabIndex = text.tabIndex = name.readOnly ? -1 : 0;
        // Keep the embossed print mounted throughout retraction.
        if(action.title!==(editing ? done : edit))
          icon(action,editing ? done : edit,editing ? tick : 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4');
        if (!editing) {
          name.value = note.title;
          text.value = note.body;
        }
        place(note,node,active && editing ? undefined : levels.get(node));
        if (active && note.card && !editing) window.NomadNoteSurface?.tabs(node);
        if (!active && note.card) text.classList.toggle('can-scroll',text.scrollHeight>text.clientHeight+1);
      }
      refresh();
      node.oninput = () => {
        if (note.card) return;
        note.title = name.value;
        note.body = text.value;
        place(note,node);
        save();
      };
      function finishNote(){
        note.card = true;
        // Keep existing footprints intact. For a new long card reserve room
        // for the visible lines, without making the entire desk taller.
        const lines=note.body.split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/26)),0);
        if (lines>5) note.height=Math.min(384,80+lines*26);
        arm(false);
        save();
      }
      convert.onclick = () => {
        finishNote();
        refresh();
        node.focus({preventScroll:true});
      };
      function erase(){
        notes.splice(notes.indexOf(note),1);
        unmountLeaves();
        if (selected === selection) selected = null;
        papers.delete(note);
        node.remove();
        save();
      }
      del.onclick = () => {
        if (!empty(note) && !armed) {
          del.focus({preventScroll:true});
          return arm(true);
        }
        erase();
        button.focus({preventScroll:true});
      };
      let drag;
      node.onpointerdown = e => {
        e.stopPropagation();
        if (drag || e.button !== 0 || !e.isPrimary) return;
        if(!note.card)select();
        if (e.target !== handle && (!note.card || e.target.closest('.notes-tabs, .notes-reading button') || node.classList.contains('is-editing'))) return;
        if (reading.contains(e.target) && reading.scrollHeight>reading.clientHeight) {
          if (selected !== selection) select();
          return;
        }
        if (e.target !== text && !reading.contains(e.target)) e.preventDefault();
        arm(false);
        camera.stop();
        moving.add(node);
        drag = {id:e.pointerId, z:levels.get(node), start:worldPoint(e,levels.get(node)), x:e.clientX,y:e.clientY, initial:{...note},
          corner:e.target.dataset.turnCorner ? 'turn' : e.target.dataset.corner,
          turn:e.target.dataset.turnCorner ? e.target : null};
        node.setPointerCapture(e.pointerId);
      };
      function transform(initial,corner,dx,dy) {
        const rad = angle(initial)*Math.PI/180;
        const c = Math.cos(rad), s = Math.sin(rad);
        if (!corner) {
          note.x = initial.x+dx;
          note.y = initial.y+dy;
        } else {
          // Project travel onto the rotated axes and keep the opposite corner fixed.
          const sx = corner.endsWith('e') ? 1 : -1, sy = corner.startsWith('s') ? 1 : -1;
          note.width = clamp(width(initial)+sx*(dx*c+dy*s),220,1200);
          note.height = clamp(height(initial)+sy*(dy*c-dx*s),160,1200);
          const u = sx*(note.width-width(initial))/2, v = sy*(note.height-height(initial))/2;
          note.x = initial.x+u*c-v*s;
          note.y = initial.y+u*s+v*c;
        }
      }
      node.onpointermove = e => {
        if (drag?.id !== e.pointerId) return;
        if (!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) return;
        if (e.pointerType === 'touch' && selected !== selection && text.classList.contains('can-scroll') &&
            Math.abs(e.clientY-drag.y)>Math.abs(e.clientX-drag.x)) return;
        if (!drag.moved && note.card) {
          if(landings.delete(node)){
            drag.z=levels.get(node);
            drag.start=camera.toWorld({x:drag.x,y:drag.y},drag.z);
          }
          select();
          if(!drag.corner) {
            note.cardOrder=topOrder;
            window.NomadNoteSurface.clear(node);
            node.style.setProperty('--note-gap','0px');
          }
          window.NomadNoteSurface.cover(node,'');
        }
        drag.moved = true;
        const {initial,start,corner} = drag;
        const lift=note.card && !corner ? window.NomadContactCore.notes.dragLift : 0;
        if (!corner) node.classList.add('is-lifted');
        const point = worldPoint(e,drag.z);
        if (corner === 'turn') {
          drag.turn?.toggleAttribute('data-turn-active',true);
          note.angle = wrap(angle(initial)+bearing(point,initial)-bearing(start,initial));
        }
        else {
          transform(initial,corner,point.x-start.x,point.y-start.y);
          // A change of support changes perspective. Keep the grabbed point
          // under the pointer even when crossing the edge of the book.
          if (!corner) {
            let z = drag.z;
            for (let i=0;i<4;i++) {
              const next = supportHeight(note,node)+lift;
              if (Math.abs(next-z)<.01) break;
              z = next;
              const projected = worldPoint(e,z);
              transform(initial,corner,projected.x-start.x,projected.y-start.y);
            }
          }
        }
        place(note,node,supportHeight(note,node)+lift);
        const layer=node.querySelector('.note-fold');
        if(corner && layer) layer.style.scale=(width(note)/width(initial))+' '+(height(note)/height(initial));
      };
      node.onpointerup = node.onpointercancel = node.onlostpointercapture = e => {
        if (drag?.id !== e.pointerId) return;
        const {initial,moved,corner} = drag;
        drag.turn?.removeAttribute('data-turn-active');
        node.querySelector('.note-fold')?.style.removeProperty('scale');
        drag = null;
        moving.delete(node);
        node.classList.remove('is-lifted');
        const drop=moved && !corner && note.card && readTerrain;
        const animateDrop=drop && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (e.type !== 'pointerup') {
          for (const field of ['x','y','width','height','angle','cardOrder']) {
            if (field in initial) note[field] = initial[field];
            else delete note[field];
          }
          place(note,node,animateDrop ? supportHeight(note,node)+window.NomadContactCore.notes.dragLift : undefined);
        } else if (moved) { promote(note); save(); }
        else if (!moved && note.card) {
          select();
          node.focus({preventScroll:true});
        }
        if(animateDrop) landings.set(node,{from:levels.get(node)});
        queueStack(drop);
      };
      node.onkeydown = e => {
        e.stopPropagation();
        if (editing && !e.isComposing) {
          if (blocks && e.target===text && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
              (e.key==='ArrowUp' || e.key==='ArrowDown')) {
            e.preventDefault();
            return shift(e.key==='ArrowUp'?-1:1);
          }
          if (e.key === 'Escape') return discard.click();
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            return action.click();
          }
        }
        if (e.key === 'Escape') {
          selection.clear();
          return button.focus({preventScroll:true});
        }
        if (e.target === node && note.card && ['Enter',' '].includes(e.key)) {
          e.preventDefault();
          return select();
        }
        if (!e.key.startsWith('Arrow') || (e.target !== handle &&
          (selected !== selection || (e.target !== node && !e.target.dataset.corner && !e.target.dataset.turnCorner)))) return;
        e.preventDefault();
        const dx = (e.key === 'ArrowRight')-(e.key === 'ArrowLeft');
        const dy = (e.key === 'ArrowDown')-(e.key === 'ArrowUp');
        const corner = e.target.dataset.turnCorner ? 'turn' : e.target.dataset.corner;
        if (corner === 'turn') note.angle = wrap(angle(note)+5*(dx+dy));
        else {
          if(!corner) note.cardOrder=topOrder;
          transform({...note},corner,10*dx,10*dy);
        }
        promote(note);
        place(note,node);
        save();
      };
      papers.set(note,node);
      world.append(node);
      place(note,node);
      if(fresh)select();
      return text;
    }
    notes.forEach(note=>show(note));
    cacheLoads();
    function addAt(x,y) {
      selected?.clear();
      if (notes.length >= 64) {
        if (!blocked) status.textContent = limit;
        return;
      }
      camera.stop();
      const point = camera.toWorld({x,y},0);
      const note = {x:point.x,y:point.y,title:'',body:'',card:false,cardOrder:topOrder};
      const field=show(note,true);
      const node=papers.get(note);
      // Reproject to the top face, including raised boards in a tilted view.
      let z=0;
      for(let i=0;i<4;i++){
        const next=supportHeight(note,node);
        if(Math.abs(next-z)<.01)break;
        z=next;
        const p=camera.toWorld({x,y},z);
        note.x=p.x; note.y=p.y;
      }
      place(note,node);
      const zoom=Math.min(.92,(innerWidth-110)/385,(innerHeight-82)/260);
      if (camera.pose.zoom < .67 || camera.pose.zoom > zoom || x<180 || x>innerWidth-210 || y<130 || y>innerHeight-190)
        camera.fly(camera.anchored(note,{x:innerWidth/2-(innerWidth<600 ? 55 : 22),y:innerHeight*.42},zoom),220,false);
      notes.push(note);
      save();
      field.focus({preventScroll:true});
    }
    const preview=document.createElement('div');
    preview.className='notes-pull-preview';
    preview.setAttribute('aria-hidden','true');
    const viewport=world.closest('#table-viewport');
    let pull, waiting=false;
    function follow(x,y){
      preview.style.transform='translate3d('+x+'px,'+y+'px,0)';
      if(!preview.isConnected) document.body.append(preview);
    }
    function resetPull(){
      const id=pull?.id;
      pull=null;
      waiting=false;
      preview.remove();
      button.setAttribute('aria-pressed','false');
      if(id!==undefined && button.hasPointerCapture(id)) button.releasePointerCapture(id);
    }
    resetPull();
    function beginPull(e,fromDock){
      e.preventDefault();
      e.stopPropagation();
      selected?.clear();
      if(notes.length>=64){
        if(!blocked) status.textContent=limit;
        return resetPull();
      }
      camera.stop();
      pull={id:e.pointerId,x:e.clientX,y:e.clientY,fromDock};
      button.setPointerCapture(e.pointerId);
      button.setAttribute('aria-pressed','true');
      if(!fromDock)follow(e.clientX,e.clientY);
    }
    button.onpointerdown=e=>{
      if(e.button!==0 || !e.isPrimary || pull)return;
      if(waiting)return resetPull();
      beginPull(e,true);
    };
    window.addEventListener('pointerdown',e=>{
      if(!waiting || pull || button.contains(e.target))return;
      if(e.button!==0 || !viewport?.contains(e.target))return resetPull();
      beginPull(e,false);
    },true);
    window.addEventListener('pointermove',e=>{
      if(waiting && !pull && e.pointerType==='mouse')follow(e.clientX,e.clientY);
      if(pull?.id!==e.pointerId)return;
      e.stopPropagation();
      if(Math.hypot(e.clientX-pull.x,e.clientY-pull.y)>7)pull.moved=true;
      if(pull.moved)follow(e.clientX,e.clientY);
    },true);
    // WebKit can deliver the release to the tapped card despite pointer capture.
    window.addEventListener('pointerup',e=>{
      if(pull?.id!==e.pointerId)return;
      e.stopPropagation();
      e.preventDefault();
      const {clientX:x,clientY:y}=e;
      if(pull.fromDock && !pull.moved && Math.hypot(x-pull.x,y-pull.y)<=7){
        pull=null;
        waiting=true;
        follow(x,y-56);
        return;
      }
      resetPull();
      if(viewport?.contains(document.elementFromPoint(x,y)))addAt(x,y);
    },true);
    button.onpointercancel=button.onlostpointercapture=e=>{
      if(pull?.id===e.pointerId)resetPull();
    };
    window.addEventListener('blur',resetPull);
    window.addEventListener('keydown',e=>{
      if((waiting || pull) && e.key==='Escape'){
        e.preventDefault();
        e.stopPropagation();
        resetPull();
      }
    },true);
    button.onclick=e=>{
      // Pointer placement already finished on release. Preserve native keyboard activation.
      if(e.detail!==0)return;
      resetPull();
      addAt(innerWidth/2-(innerWidth<600 ? 55 : 22),innerHeight*.42);
    };
    // Imported notes can mount before the card stack and article have settled.
    // Share one set of support faces, outside camera and drag frames.
    return {
      loads:()=>loads,
      refreshSupports(read,physical,highest) {
        topOrder=highest;
        readTerrain=read;
        lastPhysical=physical;
        if (!papers.size) return;
        for(const [note,node] of papers) {
          note.cardOrder??=highest;
          if(note.card)cover(note,node,physical);
        }
        queueStack();
      },
      capture(board) {
        clearTimeout(settle);
        const api = window.NomadWoodCargo;
        const timber={...board,x:board.x-board.width/2,y:board.y-board.height/2,angle:board.yaw??board.angle};
        const entries = Array.from(papers,([note,node]) => {
          const shape = noteBody(note,node);
          const adhesive=note.card && Math.abs(levels.get(node)-board.z-.55)<.02 &&
            window.NomadContactCore.notes?.adhesive?.({...shape,halfX:shape.width/2,halfY:shape.height/2},timber);
          return {id:note,pose:shape,adhesive,underside:api.footprint(shape),supportIds:[board.id]};
        });
        const {cargo} = api.capture({board,entries,epsilon:.15});
        const positions = target => target ? api.transform(target,api.rebase(target,{board,cargo})) : [];
        // A draft changes only the rendered pose. Input and autosave still see committed data.
        return {
          preview(target) {
            const poses = new Map(positions(target).map(({id,pose})=>[id,pose]));
            for (const [note,node] of papers) place(poses.get(note) ?? note,node);
          },
          commit(target) {
            for (const {id:note,pose:{x,y,angle}} of positions(target)) {
              Object.assign(note,{x,y,angle});
              const node=papers.get(note);
              if(node) place(note,node,levels.get(node));
            }
            if (cargo.length) save();
            return !cargo.length || !blocked;
          }
        };
      }
    };
  }
};
