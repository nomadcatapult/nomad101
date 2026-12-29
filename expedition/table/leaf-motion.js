'use strict';

(() => {
  const clamp = (x,a=0,b=1) => Math.max(a,Math.min(b,x));
  const smooth = x => (x=clamp(x), x*x*(3-2*x));
  const axes = {right:[1,0],left:[-1,0],down:[0,1],top:[0,-1]};
  function join(rect,source,side) {
    const {x,y,width:w,height:h}=rect;
    const a=source ?? {x:x-1,y,width:1,height:h};
    const dx=x+w/2-a.x-a.width/2,dy=y+h/2-a.y-a.height/2;
    // Pick the separating axis, including a root repositioned by P15.
    side ??= Math.abs(dx)-(w+a.width)/2 >= Math.abs(dy)-(h+a.height)/2
      ? dx<0?'left':'right' : dy<0?'top':'down';
    const [i,j]=axes[side]??axes.right;
    const length=i?w:h, span=i?h:w;
    const near=i?a.y-y:a.x-x, far=near+(i?a.height:a.width);
    const lo=clamp(near,0,span),hi=clamp(far,0,span);
    const gap=clamp(Math.abs(i?dx:dy)-(length+(i?a.width:a.height))/2,0,30);
    // Orient the wave from the end of the shared edge nearest the source.
    // Keep timing based on the original feed length, independent of diagonal.
    const cross = (near+far <= span ? 1 : -1);
    const slope = clamp(.78*span/length,.48,1.4);
    const norm = Math.hypot(1,slope);
    const nx=(i || cross*slope)/norm, ny=(j || cross*slope)/norm;
    const travel=Math.abs(nx)*w+Math.abs(ny)*h;
    return {i,j,length,span,lo,hi,gap,side,nx,ny,travel,w,h,
      contact:clamp((lo+hi)/2-(near+far)/2,-(far-near)*.44,(far-near)*.44)};
  }
  const duration = ({length,span}) => Math.round(clamp(318+.46*length+.083*span,420,890));
  // Work in the owner's coordinates until the entire rear edge is free.
  // The visible material is constrained by the cover, not by the final
  // layout slot. Never change the size of the printed glyphs or the tab.
  function settleAngle(from,to=0,progress){
    const delta=to-from;
    return progress===1?to:from+Math.atan2(Math.sin(delta),Math.cos(delta))*progress;
  }
  function extract(root,tab,final,draw,land,reduced=false) {
    const {width,height}=final;
    const angle=root.rotation||0,c=Math.cos(angle),s=Math.sin(angle);
    const margin=Math.min(7,root.width/6);
    const span=Math.min(width,root.width-2*margin);
    // With an ordinary left/right tab keep its full glue line on the
    // emerging sheet. A partially fanned overhang needs only a firm bite.
    const clearance=Math.min(tab.x-margin,root.width-margin-tab.x);
    const overlap=Math.min(span/2,tab.w/2,Math.max(18,clearance));
    const glue=clamp(tab.x,margin+overlap,root.width-margin-overlap);
    const start=clamp((root.width-span)*tab.x/root.width,
      Math.max(margin,glue+overlap-span),Math.min(root.width-margin-span,glue-overlap));
    // A tab fanned outside the cover first slides back to its mouth.
    // The same reversible parameter drives a cancelled drag.
    const distance=Math.abs(glue-tab.x);
    const align=Math.min(.24,distance/(height+distance));
    const aligned=align?smooth(draw/align):1;
    const out=height*clamp((draw-align)/(1-align));
    const cut=height-out;
    const home=cut>1e-6?0:smooth(land);
    const trim=(width-span)/2*(1-home);
    const u=start+span/2-root.width/2,v=root.height/2+out-height/2;
    const cx=root.x+root.width/2+u*c-v*s;
    const cy=root.y+root.height/2+u*s+v*c;
    const x=(cx-width/2-final.x)*(1-home),y=(cy-height/2-final.y)*(1-home);
    const rotation=settleAngle(Math.atan2(s,c),final.rotation,home);
    const attach=tab.x+(glue-tab.x)*aligned-start-span/2;
    const over=smooth((land-.68)/.32);
    // The visible index can rest on a neighbouring leaf. Keep the emerging
    // paper on that same support, still below the face of its own cover.
    const lip=Math.max(.85,root.elevation-.64,Math.min(root.elevation-.12,tab.seat??0));
    const lift=reduced?0:Math.sin(Math.PI*home)*12;
    // Give the leading edge clearance over an already laid neighbouring
    // sheet. Rotate the slope into desk axes around the fixed mouth.
    const pitch=reduced?0:Math.min(.06,16/height)*(1-home);
    const slopeX=-s*pitch+(final.slopeX||0)*over;
    const slopeY=c*pitch+(final.slopeY||0)*over;
    const elevation=lip+(final.elevation-lip)*home+lift
      +pitch*(height/2-cut+(s*width-c*height)/2);
    return {x,y,cut,trim,rotation,attach,elevation,slopeX,slopeY};
  }

  // Translate the tucked sheet in its owner's plane. Both the stock and
  // its print stay behind the cover, so an oblique pull can expose two
  // edges at once and a reversal naturally hides them again.
  function pullSheet(root,tab,final,du,dv,land=0,reduced=false){
    const {width,height}=final;
    const tucked=extract(root,tab,final,0,0,true);
    const a=tucked.rotation,c=Math.cos(a),s=Math.sin(a);
    const span=width-2*tucked.trim;
    const u=tab.x-tucked.attach-root.width/2;
    const vx=du*c-dv*s,vy=du*s+dv*c;
    // How much of the actual pointer vector clears the nearest edge?
    const margin=(root.width-span)/2-(du<0?-u:u);
    const xEnd=margin+span+tucked.trim+6;
    const yEnd=dv<0?root.height+tab.tip+6:height+6;
    const travel=Math.max(Math.abs(du)/xEnd,Math.abs(dv)/yEnd);
    // The tucked stock can be longer or wider than its cover. Unfold the
    // excess as the free edge emerges rather than cropping the released
    // heading until pointerup. A downward pull feeds the excess 1:1 under
    // the cover. On a lateral pull the printed heading follows the top rim.
    const side=Math.max(0,Math.abs(du)-margin)/span;
    const unfold=smooth(Math.max(side,-dv/root.height)/.48);
    const cut=Math.max(0,height-root.height+6-Math.max(0,dv))*(1-unfold);
    const trim=tucked.trim*(1-smooth(Math.max(side/.72,-dv/(root.height*.72),(dv-height)/6)));
    const inkTop=cut*smooth(Math.max(Math.abs(du)/Math.max(1,margin),-dv/6));
    // Use the current free edge, not the furthest point of a previous move.
    // A centred tab can travel quite far while the stock is still hidden.
    const visible=clamp(Math.max((Math.abs(du)-margin+tucked.trim-trim)/(width-2*trim),
      dv/height,(height-root.height-dv-cut)/height));
    const home=travel>=1-1e-6?smooth(land):0;
    const q=1-home;
    const x=(tucked.x+vx)*q,y=(tucked.y+vy)*q;
    const lift=reduced?0:Math.sin(Math.PI*home)*12;
    return {x,y,cut:cut*q,trim:trim*q,inkTop:inkTop*q,rotation:settleAngle(a,final.rotation,home),attach:tucked.attach,
      elevation:tucked.elevation*q+final.elevation*home+lift,
      slopeX:(final.slopeX||0)*home,slopeY:(final.slopeY||0)*home,travel,visible,held:true};
  }

  // Move a released leaf, never the camera. Solve on the projected corners
  // because pitch, zoom and yaw can all change the effective clearance.
  function fitRelease(world){
    const frame=world.gripFrame?.(),rails=world.gripObstacles?.()||[];
    if(!frame || !world.toWorld || !world.toScreen)return rect=>rect;
    const left=14,right=frame.cx*2-14,top=frame.top,bottom=frame.bottom;
    const shift=(lo,hi,min,max)=>hi-lo>max-min?min-lo:clamp(0,min-lo,max-hi);
    return source=>{
      const box={...source};
      for(let i=0;i<4;i++){
        const {x,y,width:w,height:h,elevation:z,slopeX=0,slopeY=0}=box;
        const ps=[[0,0],[w,0],[0,h],[w,h]].map(([u,v])=>
          world.toScreen({x:x+u,y:y+v},z+u*slopeX+v*slopeY));
        if(ps.some(p=>!p || !Number.isFinite(p.x+p.y)))break;
        const xs=ps.map(p=>p.x),ys=ps.map(p=>p.y);
        const b=Math.max(...ys),t=Math.min(...ys);
        const dy=shift(t,b,top,bottom);
        let limit=right;
        for(const rail of rails)if(rail.right>rail.left && rail.bottom>rail.top &&
          t+dy<rail.bottom+16 && b+dy>rail.top-16)limit=Math.min(limit,rail.left-16);
        const dx=shift(Math.min(...xs),Math.max(...xs),left,limit);
        if(Math.abs(dx)+Math.abs(dy)<.3)break;
        const at=world.toWorld({clientX:ps[0].x+dx,clientY:ps[0].y+dy},z);
        if(!at || !Number.isFinite(at.x+at.y))break;
        box.x=at.x;box.y=at.y;
      }
      return box;
    };
  }

  function tabPose(final,slide,tab,land){
    const {width,height}=final;
    const {rotation:angle,attach,slopeX,slopeY}=slide;
    const c=Math.cos(angle),s=Math.sin(angle);
    const tuck=smooth((land-.74)/.26);
    const inset=tab.h-tab.tip+(tab.tip+4)*tuck;
    const v=height/2+tab.h/2-inset;
    const dx=width/2+attach*c-v*s,dy=height/2+attach*s+v*c;
    const top=slide.elevation+slopeX*(dx+s*tab.h/2)+slopeY*(dy-c*tab.h/2);
    const z=top-(slide.held?.17:.4)-Math.abs(c*slopeX+s*slopeY)*tab.w/2;
    return {x:final.x+slide.x+dx,y:final.y+slide.y+dy,z,w:tab.w,angle};
  }
  function card(snapshot) {
    if (!snapshot?.feed || snapshot.progress<=0 || snapshot.progress>=1) return;
    const {i,j,contact}=snapshot.feed;
    const p=snapshot.progress;
    return {x:i?i*92:contact,y:j?j*148:contact,radius:i?152:128,
      height:10*smooth(p/.16)*smooth((1-p)/.44)};
  }

  // Cut the existing board triangles along the material coordinate once per
  // stroke. This preserves the actual rim, colour groups, bevel and stock UVs.
  function strips(THREE,g,feed) {
    const {nx,ny,travel:length}=feed;
    const {position:p,normal:n,uv}=g.attributes;
    const points=Array.from({length:p.count},(_,k)=>{
      const x=p.getX(k),y=p.getY(k);
      return [nx*x-ny*y+length/2,ny*x+nx*y,p.getZ(k),uv.getX(k),uv.getY(k),n.getX(k),n.getY(k),n.getZ(k)];
    });
    const out=new THREE.BufferGeometry(),vertices=[],uvs=[],indices=[];
    const pitch=length/clamp(Math.ceil(length/13),24,88);
    for (const group of g.groups) {
      const start=indices.length;
      for(let k=group.start;k<group.start+group.count;k+=3) {
        let polygon=[0,1,2].map(d=>points[g.index.getX(k+d)]);
        const lo=Math.min(...polygon.map(v=>v[0])),hi=Math.max(...polygon.map(v=>v[0]));
        for (let cut=(Math.floor(lo/pitch)+1)*pitch;;cut+=pitch) {
          const left=[],right=[];
          if (cut>=hi-1e-6) left.push(...polygon);
          else for(let a=0;a<polygon.length;a++) {
            const v=polygon[a],w=polygon[(a+1)%polygon.length];
            if(v[0]<=cut)left.push(v);
            if(v[0]>=cut)right.push(v);
            if((v[0]-cut)*(w[0]-cut)<0) {
              const ratio=(cut-v[0])/(w[0]-v[0]);
              const mid=v.map((x,m)=>x+ratio*(w[m]-x));
              left.push(mid);right.push(mid);
            }
          }
          const first=vertices.length;
          for(const v of left){vertices.push(v);uvs.push(v[3],v[4]);}
          for(let d=2;d<left.length;d++)indices.push(first,first+d-1,first+d);
          if(!right.length)break;
          polygon=right;
        }
      }
      out.addGroup(start,indices.length-start,group.materialIndex);
    }
    out.setIndex(indices);
    out.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    for(const name of ['position','normal'])
      out.setAttribute(name,new THREE.BufferAttribute(new Float32Array(vertices.length*3),3).setUsage(THREE.DynamicDrawUsage));
    return {out,vertices,flat:g};
  }

  // Integrate unit tangents along the already exposed stock. The trailing
  // portion translates rigidly. Only the band by the travelling crest bends.
  function profile(feed,p) {
    const {travel:length}=feed;
    const extent=length*p;
    const gain=smooth((length-120)/620);
    const band=Math.min(extent,(70+gain*175)*smooth((1-p)/.28));
    const from=extent-band;
    const strength=(.35+gain*.68)*smooth(p/.24)*smooth((1-p)/.24);
    const dx=new Float64Array(49),dz=new Float64Array(49),tilt=new Float64Array(49);
    dx[0]=from;
    for(let k=1;k<=48;k++) {
      const u=k/48;
      tilt[k]=strength*Math.sin(u*Math.PI*1.74);
      const a=(tilt[k]+tilt[k-1])/2;
      dx[k]=dx[k-1]+Math.cos(a)*band/48;
      dz[k]=dz[k-1]+Math.sin(a)*band/48;
    }
    return {extent,from,band,dx,dz,tilt,p};
  }

  // Intersect each diagonal with the stock rectangle. Hidden triangles
  // collapse onto the moving edge without extending past the side walls.
  function line(feed,r) {
    const {w,h,nx,ny,travel}=feed;
    const x=nx*(r-travel/2),y=-ny*(r-travel/2);
    const a=(-w/2-x)/ny,b=(w/2-x)/ny,c=(-h/2-y)/nx,d=(h/2-y)/nx;
    return [Math.max(Math.min(a,b),Math.min(c,d)),Math.min(Math.max(a,b),Math.max(c,d))];
  }

  function bend(state,feed,path,depth) {
    const {nx,ny,travel,w,h,i,j,lo,hi}=feed;
    const {extent,from,band,dx,dz,tilt,p}=path;
    const [low,high]=line(feed,extent);
    const fan=smooth(p/.38);
    const {position,normal}=state.out.attributes;
    for(let k=0;k<state.vertices.length;k++) {
      const v=state.vertices[k],s=Math.min(extent,v[0]);
      const cross=v[0]>extent?clamp(v[1],low,high):v[1];
      let run=s,z=0,a=0;
      if(s>from && band>.001) {
        const at=48*clamp((s-from)/band),m=Math.min(47,Math.floor(at)),t=at-m;
        run=dx[m]+t*(dx[m+1]-dx[m]);
        z=dz[m]+t*(dz[m+1]-dz[m]);
        a=tilt[m]+t*(tilt[m+1]-tilt[m]);
      }
      const cos=Math.cos(a),sin=Math.sin(a),u=run-travel/2-v[2]*depth*sin;
      let x=nx*u+ny*cross,y=-ny*u+nx*cross;
      if(i)y+=(1-fan)*(clamp(y,h/2-hi,h/2-lo)-y);
      if(j)x+=(1-fan)*(clamp(x,lo-w/2,hi-w/2)-x);
      position.setXYZ(k,x,y,v[2]*cos+z/depth);
      const along=nx*v[5]-ny*v[6];
      const d=along*(cos-1)-v[7]*sin/depth;
      normal.setXYZ(k,v[5]+nx*d,v[6]-ny*d,v[7]*cos+along*depth*sin);
    }
    position.needsUpdate=normal.needsUpdate=true;
    state.out.computeBoundingSphere();
  }

  // Soft projected contact beneath the moving crest even without shadow maps.
  function shade(THREE,entry,feed,path) {
    if(!entry.sheet.parent)return;
    const state=entry.stroke;
    if(!state.shade) {
      const g=new THREE.BufferGeometry();
      const colors=[],indices=[];
      for(let row=0;row<4;row++)for(let col=0;col<4;col++){
        colors.push(.13,.065,.025,(!row||row===3||!col||col===3)?0:1);
        const k=row*4+col;
        if(row&&col)indices.push(k-5,k-4,k,k-5,k,k-1);
      }
      g.setIndex(indices);
      g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(48),3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
      const material=new THREE.MeshBasicMaterial({transparent:true,vertexColors:true,side:THREE.DoubleSide,depthWrite:false});
      state.shade=new THREE.Mesh(g,material);
      state.shade.frustumCulled=false;
      entry.sheet.parent.add(state.shade);
    }
    const {nx,ny,travel}=feed,{from,band,extent,p}=path;
    const mesh=state.shade;
    mesh.position.copy(entry.sheet.position);
    mesh.position.z-=entry.sheet.scale.z*.55;
    mesh.material.opacity=.21*smooth(p/.19)*smooth((1-p)/.23);
    const attr=mesh.geometry.attributes.position;
    const reach=Math.min(24,band*.19);
    for(const [row,r] of [from,extent-band*.45,extent-2,extent+reach].entries()){
      const [a,b]=line(feed,clamp(r,0,travel));
      const feather=Math.min(22,(b-a)/3);
      for(const [col,t] of [a,a+feather,b-feather,b].entries()){
        const u=r-travel/2;
        attr.setXYZ(row*4+col,nx*u+ny*t,-ny*u+nx*t,0);
      }
    }
    attr.needsUpdate=true;
  }

  function print(ink,feed,path) {
    if(!ink)return;
    const content=ink.querySelector('.world-growth-content');
    if(!path) {
      for(const prop of ['visibility','--paper-ink-opacity','--leaf-fade'])ink.style.removeProperty(prop);
      delete ink.dataset.feeding;
      content?.style.removeProperty('visibility');
      return;
    }
    const {nx,ny}=feed;
    const axis=Math.atan2(nx,-ny)*180/Math.PI;
    const end=path.from;
    const feather=Math.min(24,end,path.band*2);
    ink.dataset.feeding='';
    ink.style.setProperty('--leaf-fade','linear-gradient('+axis+'deg,black '+(end-feather)+'px,transparent '+end+'px)');
    ink.style.visibility='visible';
    ink.style.setProperty('--paper-ink-opacity','1');
    if(content)content.style.visibility='visible';
  }

  function reset(entry) {
    const state=entry.stroke;
    if(!state)return;
    entry.sheet.geometry=state.flat;
    state.out.dispose();
    if(state.shade) {
      state.shade.removeFromParent();
      state.shade.geometry.dispose();
      state.shade.material.dispose();
    }
    if(entry.shadow)entry.shadow.visible=true;
    print(state.ink);
    entry.stroke=undefined;
    if(entry.turn && state.turn) {
      entry.turn.position.copy(state.turn.position);
      entry.turn.scale.copy(state.turn.scale);
      entry.turn.visible=state.turn.visible;
    }
  }
  function apply(THREE,entry,snapshot) {
    const {progress:p,feed,ink}=snapshot;
    if(p>=1 || p<=0 || !feed) {reset(entry);return;}
    const {sheet}=entry;
    if(snapshot.fileSlide){
      // Stock passes behind the mouth of the folder. Clip the actual mesh
      // and its ink at the same material coordinate, preserving type size.
      if(!entry.stroke){
        const flat=sheet.geometry,out=flat.clone();
        entry.stroke={flat,out,ink};
        sheet.geometry=out;
      }
      const {flat,out}=entry.stroke;
      const {cut,trim=0}=snapshot.fileSlide,y=feed.h/2-cut,half=feed.w/2-trim;
      const src=flat.attributes.position,dst=out.attributes.position;
      const srcUV=flat.attributes.uv,dstUV=out.attributes.uv;
      for(let k=0;k<src.count;k++){
        const at=src.getY(k),next=Math.min(y,at);
        const oldX=src.getX(k),x=clamp(oldX,-half,half);
        dst.setXY(k,x,next);
        // Preserve the grain's physical pitch on the exposed stock.
        dstUV.setXY(k,srcUV.getX(k)+(x-oldX)/490,srcUV.getY(k)+(next-at)/490);
      }
      dst.needsUpdate=dstUV.needsUpdate=true;
      out.computeBoundingBox();out.computeBoundingSphere();
      if(entry.shadow)entry.shadow.visible=false;
      if(entry.turn){
        const turn=entry.turn;
        entry.stroke.turn??={position:turn.position.clone(),scale:turn.scale.clone(),visible:turn.visible};
        turn.visible=false;
      }
      if(ink){
        ink.dataset.feeding='';
        const shown=feed.h-cut;
        ink.style.setProperty('--leaf-fade','linear-gradient(0deg,black '+Math.max(0,shown-2)+'px,transparent '+shown+'px)');
        ink.style.visibility='visible';
        ink.style.setProperty('--paper-ink-opacity','1');
        const text=ink.querySelector('.world-growth-content');
        if(text)text.style.visibility='visible';
      }
      return;
    }
    if(!entry.stroke) {
      entry.stroke={...strips(THREE,sheet.geometry,feed),ink};
      sheet.geometry=entry.stroke.out;
    }
    const path=profile(feed,p);
    bend(entry.stroke,feed,path,sheet.scale.z);
    shade(THREE,entry,feed,path);
    print(ink,feed,path);
    if(entry.shadow)entry.shadow.visible=false;
    if(entry.turn) {
      const turn=entry.turn;
      const saved=entry.stroke.turn??={position:turn.position.clone(),scale:turn.scale.clone(),visible:turn.visible};
      const settle=smooth((p-.94)/.06);
      turn.visible=saved.visible && settle>0;
      turn.scale.z=saved.scale.z*settle;
      turn.position.copy(saved.position);
    }
  }
  window.NomadLeafMotion={join,duration,card,apply,reset,extract,pullSheet,tabPose,fitRelease};
})();
