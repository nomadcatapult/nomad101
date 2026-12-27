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
  // The lower edge follows the finger in desk units. The back edge stays
  // tucked under the selected tab until the last strip of stock clears it.
  // Only after release do we steer the sheet towards its free resting slot.
  function extract(root,tab,final,draw,land,reduced=false) {
    const {width,height}=final;
    const mouth=root.y+root.height+tab.tip-8;
    const x=root.x+tab.x-width/2;
    const out=height*clamp(draw);
    const home=smooth(land);
    const over=smooth((land-.68)/.32);
    const lip=Math.max(.75,root.elevation-1.2);
    const top=mouth-height+out+(final.y-mouth)*home;
    const cut=clamp(mouth-top,0,height);
    // A shallow pitch lifts the leading edge. The same plane is used by
    // the ink compositor and the physical sheet. Settle without a Z snap.
    const free=smooth((top-mouth)/Math.max(8,Math.min(24,final.y-mouth)));
    const slope=reduced?0:Math.min(.048,17/height)*(1-home);
    const lift=reduced?0:Math.sin(Math.PI*land)*12;
    return {
      x:(x-final.x)*(1-home),y:top-final.y,cut,
      elevation:lip+((final.elevation-lip)*home+lift)*free-cut*slope,
      slopeX:(final.slopeX||0)*over,slopeY:slope+(final.slopeY||0)*over,
    };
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
      const cut=snapshot.fileSlide.cut,y=feed.h/2-cut;
      const src=flat.attributes.position,dst=out.attributes.position;
      const srcUV=flat.attributes.uv,dstUV=out.attributes.uv;
      for(let k=0;k<src.count;k++){
        const at=src.getY(k),next=Math.min(y,at);
        dst.setY(k,next);
        // Preserve the grain's physical pitch on the exposed stock.
        dstUV.setY(k,srcUV.getY(k)+(next-at)/490);
      }
      dst.needsUpdate=dstUV.needsUpdate=true;
      out.computeBoundingSphere();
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
  window.NomadLeafMotion={join,duration,card,apply,reset,extract};
})();
