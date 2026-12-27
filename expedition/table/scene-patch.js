// CSS perspective can diverge from the camera projection even for a flat
// printed leaf. Measure the actual plane once the camera comes to rest.
// Map an occluder's screen hull back to the paper. Never move its 3D mesh.
function measureProjection(sheet,camera) {
  const {x,y,width:w,height:h,slopeX=0,slopeY=0}=sheet.sheetBounds;
  const owner=sheet.ink.parentElement;
  if(!owner || !(w>0 && h>0))return null;
  const uv=[[0,0],[w,0],[w,h],[0,h]];
  const probes=uv.map(([u,v])=>{
    const el=document.createElement('i');
    el.style.cssText='display:block;position:absolute!important;visibility:hidden!important;width:1px!important;height:1px!important;pointer-events:none;left:'+(u-.5)+'px;top:'+(v-.5)+'px';
    owner.append(el);
    return el;
  });
  let actual;
  try {
    actual=probes.map(el=>{
      const r=el.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};
    });
  } finally { for(const probe of probes)probe.remove(); }
  const errors=actual.map((q,i)=>{
    const [u,v]=uv[i];
    const a=camera.toScreen({x:x+u,y:y+v},sheet.elevation+slopeX*u+slopeY*v);
    return Math.hypot(a.x-q.x,a.y-q.y);
  });
  if(Math.max(...errors)<1.5)return null;
  // Inverse homography of the projected unit rectangle.
  const [p0,p1,p2,p3]=actual;
  const x1=p1.x-p2.x,x2=p3.x-p2.x,x3=p0.x-p1.x+p2.x-p3.x;
  const y1=p1.y-p2.y,y2=p3.y-p2.y,y3=p0.y-p1.y+p2.y-p3.y;
  const det=x1*y2-x2*y1;
  if(Math.abs(det)<1)return null;
  const g=(x3*y2-x2*y3)/det,k=(x1*y3-x3*y1)/det;
  const a=p1.x-p0.x+g*p1.x,b=p3.x-p0.x+k*p3.x;
  const d=p1.y-p0.y+g*p1.y,e=p3.y-p0.y+k*p3.y;
  return ({x:X,y:Y})=>{
    const A=a-X*g,B=b-X*k,D=d-Y*g,E=e-Y*k;
    const m=A*E-B*D;
    if(Math.abs(m)<.001)return null;
    return [w*((X-p0.x)*E-B*(Y-p0.y))/m,h*(A*(Y-p0.y)-(X-p0.x)*D)/m];
  };
}

// Dimensions are in desk units. Both pieces are solid meshes, with a shared
// bend at their glued edge. The canvas is ink on the stock, never a DOM layer.
export function createPatch({THREE,group,invalidate,camera,viewport,anchor,getSheet,syncInk}) {
  const root=new THREE.Group();
  root.name='Source slip';
  group.add(root);
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let live,polygons=[];
  let projections=new WeakMap();
  const pending=new Map();
  function clipFor(ink,screenPolygon) {
    const sheet=getSheet?.(ink);
    if(!sheet)return null;
    const state=projections.get(ink);
    const b=sheet.sheetBounds;
    const key=[b.x,b.y,b.width,b.height,b.slopeX,b.slopeY,sheet.elevation,innerWidth,innerHeight].join('/');
    if(!state || state.pose!==camera.pose || state.key!==key){
      const previous=state?.key===key?state:null;
      const tilted=Math.abs(camera.optics.pitch)>5;
      const entry={pose:camera.pose,key,last:previous?.last||0,local:previous?.local,
        sample:tilted && (previous?.sample || !previous?.tilted),tilted};
      projections.set(ink,entry);
      if(pending.has(ink) && (entry.sample || previous?.local))return clipFor(ink,screenPolygon);
      clearTimeout(pending.get(ink));
      // Limit layout reads while rotating. Between samples reproject each
      // corner in the current camera and apply the last local correction.
      const delay=previous?.local ? Math.max(16,120-(performance.now()-entry.last)) : 80;
      pending.set(ink,setTimeout(()=>{
        pending.delete(ink);
        const current=projections.get(ink),target=getSheet(ink);
        if(!ink.isConnected || camera.pose!==current?.pose || target?.ink!==ink)return;
        current.sample=false;
        const previousCorrection=current.local;
        const exact=measureProjection(target,camera);
        current.last=performance.now();
        if(exact) {
          const {x,y,slopeX=0,slopeY=0}=target.sheetBounds;
          const {cx,cy,right,down,normal,focal}=camera.optics;
          const {x:ox,y:oy,zoom}=camera.pose;
          current.local=(u,v)=>{
            const X=ox+zoom*(x+u)-cx,Y=oy+zoom*(y+v)-cy;
            const Z=zoom*(target.elevation+slopeX*u+slopeY*v);
            const dot=a=>a[0]*X+a[1]*Y+a[2]*Z;
            const w=1-dot(normal)/focal;
            return exact({x:cx+dot(right)/w,y:cy+dot(down)/w});
          };
        }else current.local=null;
        current.correct=exact;
        if(exact||previousCorrection)syncInk();
      },delay));
      return clipFor(ink,screenPolygon);
    }
    if(!state.correct&&!state.local)return null;
    const result=screenPolygon.map(state.correct||((pixel)=>{
      const at=camera.toWorld(pixel,sheet.elevation);
      const u=at.x-b.x,v=at.y-b.y;
      if(!b.slopeX&&!b.slopeY)return state.local(u,v);
      const next=camera.toWorld(pixel,sheet.elevation+1),dx=next.x-at.x,dy=next.y-at.y;
      const sx=b.slopeX||0,sy=b.slopeY||0;
      const d=1-dx*sx-dy*sy;
      const rise=Math.abs(d)<.00001?0:(u*sx+v*sy)/d;
      return state.local(u+dx*rise,v+dy*rise);
    }));
    return result.every(Boolean)?result:null;
  }

  function print(note,width) {
    const canvas=document.createElement('canvas');
    const c=canvas.getContext('2d');
    const textWidth=width-40;
    const lines=(text,font,max)=>{
      c.font=font;
      const result=[];
      let part='';
      for(const ch of text) {
        if(part && c.measureText(part+ch).width>max){
          result.push(part); part='';
        }
        part+=ch;
      }
      if(part)result.push(part);
      return result;
    };
    const title='bold 23px Georgia,serif', sub='16px system-ui,sans-serif';
    const names=lines(note.host,title,textWidth);
    const details=lines(note.detail,sub,textWidth);
    const height=94+names.length*26+details.length*20;
    canvas.width=Math.ceil(width*2); canvas.height=height*2;
    c.scale(2,2);
    const paper=c.createLinearGradient(0,0,width,height);
    paper.addColorStop(0,'#f7e7be');paper.addColorStop(.38,'#fff2ce');paper.addColorStop(1,'#f2ddb0');
    c.fillStyle=paper;c.fillRect(0,0,width,height);
    // A fixed grain pattern is drawn once per opening. No frame loop or fetch.
    let state=482;
    const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
    for(let i=0;i<width*height/2;i++){
      c.fillStyle=i%2?'#79542a12':'#fffdf44a';
      c.fillRect(random()*width,random()*height,1.2*random()+.4,.7);
    }
    c.strokeStyle='#93663875';c.lineWidth=.8;c.strokeRect(6.5,6.5,width-13,height-13);
    c.fillStyle='#664631';c.font=sub;
    c.fillText(note.question,19,34,width-66);
    c.beginPath();c.lineWidth=2;c.strokeStyle='#67472f';
    c.moveTo(width-31,20);c.lineTo(width-19,32);c.moveTo(width-31,32);c.lineTo(width-19,20);c.stroke();
    let y=62;
    c.fillStyle='#153c30';c.font=title;
    for(const name of names){c.fillText(name,19,y);y+=26;}
    c.fillStyle='#493729';c.font=sub;
    for(const detail of details){c.fillText(detail,19,y-3);y+=20;}
    c.strokeStyle='#ad845987';c.lineWidth=.85;
    c.beginPath();c.moveTo(19,y-11);c.lineTo(width-20,y-11);c.stroke();
    c.font='bold 16px system-ui,sans-serif';c.fillStyle='#224738';
    c.fillText(note.action,19,height-20,width-72);
    c.strokeStyle='#224738';c.lineWidth=2.2;
    c.beginPath();c.moveTo(width-37,height-20);c.lineTo(width-23,height-34);
    c.moveTo(width-34,height-34);c.lineTo(width-23,height-34);c.lineTo(width-23,height-23);c.stroke();
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    return {height,map};
  }

  function makeStock(width,height,thickness,face,edge,tape=false) {
    const geometry=new THREE.BoxGeometry(width,height,thickness,tape?2:8,tape?16:12,1);
    // Consolidate side and back faces. Keep the ink on local +Z.
    const top=geometry.groups[4],back=geometry.groups[5];
    geometry.clearGroups();
    geometry.addGroup(0,top.start,0);geometry.addGroup(top.start,top.count,1);geometry.addGroup(back.start,back.count,0);
    const mesh=new THREE.Mesh(geometry,[edge,face]);
    mesh.name=tape?'Adhesive strip':'Printed paper';
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.userData.action='patch-open';
    root.add(mesh);
    return {mesh,original:geometry.attributes.position.array.slice(),tape};
  }
  function linen() {
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=64;
    const c=canvas.getContext('2d');
    const dye=c.createLinearGradient(0,0,0,64);
    for(const [at,tint] of [[0,'#ac7132'],[.06,'#e2b66f'],[.48,'#cd9852'],[.6,'#b88341'],[.68,'#d9ac62'],[1,'#c98f49']])
      dye.addColorStop(at,tint);
    c.fillStyle=dye;c.fillRect(0,0,256,64);
    for(let x=0;x<256;x+=3) {
      c.fillStyle=x%2?'#fff6cc68':'#7541203a';
      c.fillRect(x,0,1,64);
    }
    for(let y=0;y<64;y+=3){
      c.fillStyle=y%2?'#fff7d139':'#592d111a';c.fillRect(0,y,256,1);
    }
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    return map;
  }
  // Local contact shading on the receiving plane. No shadow on the ink map.
  function contact(width,height) {
    const w=width+28,h=height+28;
    const tex=document.createElement('canvas');
    tex.width=Math.ceil(w);tex.height=h;
    const c=tex.getContext('2d');
    c.shadowOffsetX=1;c.shadowOffsetY=2.5;c.shadowColor='#4d2d0bb5';c.shadowBlur=5;
    c.fillStyle='#4d2d0b';c.fillRect(14,14,width,height);
    c.shadowColor='#4d2d0b66';c.shadowBlur=11;c.fillRect(14,14,width,height);
    const map=new THREE.CanvasTexture(tex);map.colorSpace=THREE.SRGBColorSpace;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),
      new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
    mesh.name='Slip contact';mesh.rotation.z=-.021;mesh.position.z=-.08;
    root.add(mesh);
    return mesh;
  }
  function remove() {
    if(!live)return;
    const shadow=live.shadow;
    root.remove(shadow);shadow.geometry.dispose();shadow.material.map.dispose();shadow.material.dispose();
    for(const {mesh} of live.parts){
      root.remove(mesh);mesh.geometry.dispose();
      for(const mat of mesh.material){mat.map?.dispose();mat.dispose();}
    }
    polygons=[];live=undefined;
    syncInk?.();
  }
  function atSheet(source,point,sheet) {
    const initial=anchor(source);
    if(!sheet)return initial;
    const {x,y,slopeX=0,slopeY=0}=sheet.sheetBounds;
    const z=sheet.elevation;
    const pixel=point||camera.toScreen(initial,initial.z);
    const p=camera.toWorld(pixel,z),q=camera.toWorld(pixel,z+1);
    const dx=q.x-p.x,dy=q.y-p.y;
    const divisor=1-dx*slopeX-dy*slopeY;
    const rise=Math.abs(divisor)<.001?0:((p.x-x)*slopeX+(p.y-y)*slopeY)/divisor;
    return {x:p.x+dx*rise,y:p.y+dy*rise,z:z+rise};
  }
  function place(p,sheet,width,height) {
    const b=sheet?.sheetBounds;
    const candidates=[];
    for(const side of [-1,1])for(const dx of [0,-width*.31,width*.31]){
      let x=p.x+dx,y=p.y+side*(height/2+19);
      if(b){
        if(b.width>width+14)x=clamp(x,b.x+width/2+7,b.x+b.width-width/2-7);
        if(b.height>height+14)y=clamp(y,b.y+height/2+7,b.y+b.height-height/2-7);
      }
      let score=Math.abs(x-p.x)*.08+Math.max(0,height/2+18-(y-p.y)*side);
      for(const ax of [-1,1]) for(const ay of [-1,1]){
        const s=camera.toScreen({x:x+ax*width/2,y:y+ay*height/2},p.z);
        score+=Math.max(0,10-s.x,s.x-viewport.clientWidth+10)+Math.max(0,10-s.y,s.y-viewport.clientHeight+76);
      }
      candidates.push({x,y,side,score});
    }
    return candidates.sort((a,b)=>a.score-b.score)[0];
  }

  function show(note) {
    remove();
    const sheet=getSheet?.(note.source);
    const p=atSheet(note.source,note.point,sheet);
    if(!p||![p.x,p.y,p.z].every(Number.isFinite))return false;
    const b=sheet?.sheetBounds;
    const width=clamp((b?.width||374)-28,235,346);
    const {height,map}=print(note,width);
    const {x,y,side}=place(p,sheet,width,height);
    const paper=makeStock(width,height,1.35,
      new THREE.MeshStandardMaterial({map,roughness:.98}),
      new THREE.MeshStandardMaterial({color:0xb68c57,roughness:.96}));
    const tape=makeStock(97,24,.44,
      new THREE.MeshStandardMaterial({map:linen(),roughness:.85}),
      new THREE.MeshStandardMaterial({color:0xb58548,roughness:.85}),true);
    const sx=b?.slopeX||0,sy=b?.slopeY||0;
    const base=p.z+(x-p.x)*sx+(y-p.y)*sy+.14;
    root.matrixAutoUpdate=false;
    root.matrix.set(1,0,0,x, 0,1,0,-y, sx,-sy,1,base, 0,0,0,1);
    root.matrixWorldNeedsUpdate=true;
    live={note,width,height,side,parts:[paper,tape],shadow:contact(width,height),start:performance.now(),opening:true,progress:0,
      tapeX:clamp(p.x-x,60-width/2,width/2-60),onSheet:!!sheet};
    update(live.start);
    invalidate();
    return true;
  }

  function shape(progress) {
    const {width,height,side,tapeX}=live;
    live.shadow.material.opacity=.76*progress**3;
    const bend=(1-progress)*.97;
    const twist=-.021;
    const co=Math.cos(twist),si=Math.sin(twist);
    const hinge=side*height/2;
    function local(x,y,z) {
      const u=(hinge-y)*side;
      const angle=bend*u/height;
      const run=bend>.0001?Math.sin(angle)*height/bend:u;
      const lift=bend>.0001?(1-Math.cos(angle))*height/bend:0;
      const depth=z+lift+Math.pow(Math.max(0,u/height),4)*(.8+Math.max(0,x/width)*2);
      const v=hinge-side*run;
      return [x*co-v*si,x*si+v*co,depth];
    }
    for(const {mesh,original,tape} of live.parts){
      const geo=mesh.geometry,attr=geo.attributes.position;
      for(let i=0;i<attr.count;i++){
        let x=original[3*i],y=original[3*i+1],z=original[3*i+2];
        if(tape){
          if(Math.abs(x)>48)x+=Math.sign(x)*(Math.round((y+12)/1.5)%2?-.85:.85);
          y+=hinge+x*.049;
          x+=tapeX;
          z+=.30+1.35*clamp(((hinge-y)*side+3)/3,0,1);
        }else z+=.675;
        const v=local(x,y,z);
        attr.setXYZ(i,...v);
      }
      attr.needsUpdate=true;
      geo.computeVertexNormals();geo.computeBoundingSphere();
    }
    // Let the shared ink compositor subtract the projected silhouette of the
    // raised corners. The renderer itself supplies occlusion against other meshes.
    polygons=[];
    const project=(x,y,z)=>{
      const pos=new THREE.Vector3(...local(x,y,z)).applyMatrix4(root.matrix);
      return {x:pos.x,y:-pos.y,z:pos.z};
    };
    function cover(points) {
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      polygons.push({points,bounds:{left:Math.min(...xs),top:Math.min(...ys),right:Math.max(...xs),bottom:Math.max(...ys)},
        top:Math.max(...points.map(p=>p.z)),heightAt:p=>p.z});
    }
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const face=corners.map(([u,v])=>project(u*(width/2+.23),v*(height/2+.23),1.38));
    const base=corners.map(([u,v])=>project(u*(width/2+.23),v*(height/2+.23),0));
    cover(face);
    for(let i=0;i<4;i++)cover([face[i],face[(i+1)%4],base[(i+1)%4],base[i]]);
    cover(corners.map(([u,v])=>project(tapeX+u*48.65,hinge+u*48.5*.049+v*12.3,.52+(v===side?0:1.35))));
    syncInk?.();
  }
  function update(now) {
    if(!live)return false;
    if(!live.note.source.isConnected || (live.onSheet && !getSheet(live.note.source))){
      live.note.dismiss();remove();return false;
    }
    const t=reduced.matches?1:clamp((now-live.start)/(live.opening?245:155),0,1);
    const value=live.opening ? 1-(1-t)**3 : live.from*(1-t*t);
    if(!live.opening && t===1){remove();return false;}
    if(live.progress!==value || !polygons.length)shape(value);
    live.progress=value;
    return t<1;
  }
  function hide() {
    if(!live||!live.opening)return;
    live.opening=false; live.from=live.progress; live.start=performance.now();
    for(const {mesh} of live.parts)delete mesh.userData.action;
    invalidate();
  }
  function activate(hit) {
    if(!live||!live.opening)return false;
    const {mesh}=live.parts[0];
    const uv=hit.uv;
    if(hit.object===mesh && uv && uv.x>1-47/live.width && uv.y>1-47/live.height)live.note.dismiss();
    else live.note.confirm();
    return true;
  }
  function outside() {
    if(!live||!live.opening)return false;
    live.note.dismiss();
    return true;
  }
  function dispose() {
    for(const timer of pending.values())clearTimeout(timer);
    pending.clear();projections=new WeakMap();
    live?.note.dismiss();
    remove();root.removeFromParent();
  }
  return {show,hide,update,activate,outside,dispose,clipFor,covers:()=>polygons};
}


