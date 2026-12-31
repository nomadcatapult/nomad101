// Arc length, rather than sample number, keeps the hanging profile stable
// when the planar curve changes its sampling near a corner.
export function boardDistance({x,y},wood) {
  const angle=(wood.angle||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const dx=x-wood.x-wood.width/2,dy=y-wood.y-wood.height/2;
  const u=Math.abs(dx*c+dy*s)-wood.width/2,v=Math.abs(dy*c-dx*s)-wood.height/2;
  return Math.hypot(Math.max(0,u),Math.max(0,v));
}

export function drape(path,from,to,wood) {

  let length=0;
  const samples=path.map(({x,y},i)=>{
    if(i)length+=Math.hypot(x-path[i-1].x,y-path[i-1].y);
    let floor=0,edge=0;
    if(wood) {
      const outside=boardDistance({x,y},wood);
      if(!outside)floor=wood.elevation;
      // Round the lip so segments crossing a vertical edge clear the stock.
      edge=wood.elevation*Math.max(0,1-Math.max(0,outside-5)/24)**2;
    }
    return {x,y,floor,edge,d:length};
  });
  const sag=Math.min(length*.16,Math.max(from,to)*.84+3);
  return samples.map(({x,y,floor,edge,d})=>{
    const t=d/(length||1),near=Math.min(d,length-d);
    const radius=.45+1.75*Math.min(1,(length-d)/2);
    const free=from+(to-from)*t-4*sag*t*(1-t);
    const z=Math.max(floor+radius,Math.min(1,near/9)*edge+radius,free);
    return {x,y,z,radius,floor};
  });
}
