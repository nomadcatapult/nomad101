export const HATCH_OFFSET = -264;
export const HATCH_WIDTH = 244;
export const HATCH_LENGTH = 358;
const CARD_HALF_WIDTH = 95;
const CARD_HALF_LENGTH = 152;

// All positions use desk coordinates (positive Y down). A blocked door
// reacts once on contact and stays latched until the footprint clears.
export function acrossHatch(home,body) {
  const hx=body.halfX??body.width/2,hy=body.halfY??body.height/2;
  const x=body.x+(body.halfX==null?hx:0)-home.x-HATCH_OFFSET;
  const y=body.y+(body.halfY==null?hy:0)-home.y;
  const angle=(body.angle??0)*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle),u=Math.abs(c),v=Math.abs(s);
  const w=HATCH_WIDTH/2,h=HATCH_LENGTH/2;
  return Math.abs(x)<w+hx*u+hy*v && Math.abs(y)<h+hx*v+hy*u &&
    Math.abs(x*c+y*s)<hx+w*u+h*v && Math.abs(y*c-x*s)<hy+w*v+h*u;
}

// Clip the rotated footprint against each edge of the opening.
export function fitsHatch(card,chute) {
  const angle=(card.angle??0)*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle);
  const dx=card.x-chute.x,dy=card.y-chute.y;
  const w=CARD_HALF_WIDTH,h=CARD_HALF_LENGTH;
  let footprint=[[-w,-h],[w,-h],[w,h],[-w,h]].map(([x,y])=>[dx+x*c-y*s,dy+x*s+y*c]);
  for(const [axis,sign,edge] of [[0,1,HATCH_WIDTH/2],[0,-1,HATCH_WIDTH/2],
                                [1,1,HATCH_LENGTH/2],[1,-1,HATCH_LENGTH/2]]){
    const clipped=[];
    for(let i=0;i<footprint.length;i++){
      const a=footprint[i],b=footprint[(i+1)%footprint.length];
      const from=edge-sign*a[axis],to=edge-sign*b[axis];
      if(from>=0)clipped.push(a);
      if((from<0)!==(to<0)){
        const t=from/(from-to);
        clipped.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
      }
    }
    footprint=clipped;
  }
  const twiceArea=footprint.reduce((area,[x,y],index)=>{
    const [nextX,nextY]=footprint[(index+1)%footprint.length];
    return area+x*nextY-y*nextX;
  },0);
  // Up to 14 percent of the card may rest on the lip when the door opens.
  return twiceArea>=.86*8*w*h-1e-7;
}

// The rim supports the underside at the edge, not at the centre of the card.
// Positive Y points down the desk. The rendered surface uses local XYZ tilts.
export function hatchFall(landing,chute,depth,rim=9) {
  const rad=Math.PI/180,w=CARD_HALF_WIDTH,h=CARD_HALF_LENGTH;
  // Allow for the bevel and the thickness of the card during rotation.
  const W=HATCH_WIDTH/2-1,H=HATCH_LENGTH/2-1;
  const dx=landing.x-chute.x,dy=landing.y-chute.y,angle=landing.angle??0;
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  const smooth=t=>t*t*(3-2*t);
  const extent=(a,b)=>Math.abs(a)*w+Math.abs(b)*h;
  const X=extent(Math.cos(angle*rad),Math.sin(angle*rad));
  const Y=extent(Math.sin(angle*rad),Math.cos(angle*rad));
  const overX=Math.abs(dx)+X-W,overY=Math.abs(dy)+Y-H;
  const resting=Math.max(overX,overY)>0;
  const nx=overX>overY?Math.sign(dx)||1:0,ny=nx?0:Math.sign(dy)||1;
  // If two lips are involved, slip clear of the secondary one first.
  // Preserve yaw whenever the flat footprint can fit in the shaft.
  const relative=((angle+90)%180+180)%180-90;
  const correction=X>W-2||Y>H-2?clamp(relative,-9,9)-relative:0;
  const yaw=angle+correction,c=Math.cos(yaw*rad),s=Math.sin(yaw*rad);
  const spaceX=W-extent(c,s),spaceY=H-extent(s,c);
  const x0=nx?dx:clamp(dx,-spaceX+1,spaceX-1);
  const y0=ny?dy:clamp(dy,-spaceY+1,spaceY-1);
  const align=(correction||x0!==dx||y0!==dy) ? .21 : 0;
  const edge=nx?W:H;
  const u=nx*c+ny*s,v=ny*c-nx*s;
  const peak=(nx?22:16)*rad;
  return progress=>{
    if(!resting){
      const flutter=Math.sin(Math.PI*progress);
      return {x:landing.x,y:landing.y,angle,z:rim+depth-(rim+depth+135)*progress**2,
        tiltX:1.6*flutter,tiltY:-1.2*flutter};
    }
    if(progress<align){
      const k=smooth(progress/align);
      return {x:landing.x+(x0-dx)*k,y:landing.y+(y0-dy)*k,angle:angle+correction*k,
        z:rim+depth,tiltX:0,tiltY:0};
    }
    const t=(progress-align)/(1-align);
    const slip=Math.min(1,t/.55),free=progress>=1?1:Math.max(0,(t-.55)/.45);
    const theta=peak*smooth(slip)*(1-free*free);
    // Express the world-space hinge normal in the card's rotated frame.
    const ty=Math.asin(-Math.sin(theta)*u);
    const tx=Math.atan2(Math.sin(theta)*v,Math.cos(theta));
    const cx=Math.cos(tx),sx=Math.sin(tx),cy=Math.cos(ty),sy=Math.sin(ty);
    // Bounds of the tilted slab, including its underside. Slide only far
    // enough to clear the lip, retaining the off-centre landing position.
    const ex=extent(c*cy-s*sx*sy,-s*cx),ey=extent(s*cy+c*sx*sy,c*cx);
    const margin=depth*Math.sin(theta);
    const safeX=Math.min(spaceX,W-ex-margin),safeY=Math.min(spaceY,H-ey-margin);
    const shift=slip*slip;
    const x=nx?x0+(clamp(x0,-safeX+3,safeX-3)-x0)*shift:clamp(x0,-safeX,safeX);
    const y=ny?y0+(clamp(y0,-safeY+3,safeY-3)-y0)*shift:clamp(y0,-safeY,safeY);
    const hinged=rim+depth/Math.cos(theta)+(nx*x+ny*y-edge)*Math.tan(theta);
    // Once clear, the centre keeps descending while the trailing edge catches up.
    const z=free>0?rim+depth+(nx*x+ny*y-edge)*Math.tan(peak):hinged;
    return {x:chute.x+x,y:chute.y+y,angle:yaw,z:z*(1-free*free)-135*free*free,
      tiltX:tx/rad,tiltY:ty/rad};
  };
}

export function createDeckDrive(invalidate){
  const state={home:null,count:0,platformZ:2,highlight:false,owner:null,open:0,push:0,jam:0,blocked:false,accepted:false};
  let cycle=0;
  const clamp=v=>Number.isFinite(v)?Math.min(1,Math.max(0,v)):0;
  function stack(home,count,highlight,blocked,platformZ=2+Math.max(0,9-count)*(globalThis.NomadCardStock?.depth??2.38)){
    const contact=blocked&&!state.blocked;
    Object.assign(state,{home,count,highlight,blocked,platformZ});
    if(!blocked && !state.owner && state.jam){cycle++;state.jam=0;}
    if(contact && !state.owner && typeof requestAnimationFrame==='function' &&
        !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      const ticket=++cycle,start=performance.now();
      function resist(now){
        if(ticket!==cycle||state.owner||!state.blocked)return;
        const t=clamp((now-start)/380);
        state.jam=t===1?0:Math.sin(Math.PI*t)*(1-t*.5);
        invalidate();
        if(t<1)requestAnimationFrame(resist);
      }
      requestAnimationFrame(resist);
    }
  }
  function begin(owner){
    if(state.owner||state.blocked||!state.home||!['dice','card'].includes(owner))return false;
    cycle++;state.owner=owner;state.jam=0;return true;
  }
  function phase(open,push=0,jam=0){
    if(!state.owner)return;
    Object.assign(state,{open:clamp(open),push:clamp(push),jam:clamp(jam)});
    invalidate();
  }
  function end(owner){
    if(state.owner!==owner)return;
    state.accepted=false;state.owner=null;state.open=state.push=state.jam=0;invalidate();
  }
  function landed(){
    if(state.owner==='card'){state.accepted=true;invalidate();}
  }
  return {state,stack,begin,phase,end,landed,acrossHatch};
}

