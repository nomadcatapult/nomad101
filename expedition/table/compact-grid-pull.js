'use strict';

(() => {
  const enabled = true;
  document.documentElement.setAttribute('data-compact-grid-pull', '');
  const unit = 34;
  const scale = unit / 38;
  const gap = 4;
  const vectors = {right:[1,0],left:[-1,0],down:[0,1]};
  const offsets = [0,-1,1,-2,2,-3,3,-5,5,-8,8];
  const cardSpace = 22;
  const maxSlide = 248;
  const toBody = ({x,y,width,height}) =>
    ({x:x+width/2,y:y+height/2,halfX:width/2,halfY:height/2});
  const separated = (a,b) => a.x+a.width<=b.x+.02 || b.x+b.width<=a.x+.02 ||
    a.y+a.height<=b.y+.02 || b.y+b.height<=a.y+.02;
  const snap = value => Math.round(value/unit)*unit;

  function rectangle(face, size, side, along, distance) {
    const {width,height} = size;
    const inset = cardSpace+distance*unit;
    if(side==='up')return {x:face.left+snap((face.right-face.left-width)/2)+along*unit,
      y:face.top-inset-height-unit-8,width,height};
    if(side==='down')return {x:face.left+snap((face.right-face.left-width)/2)+along*unit,
      y:face.bottom+inset,width,height};
    return {x:side==='right'?face.right+inset:face.left-inset-width,
      y:face.top+along*unit,width,height};
  }

  function nextSlots(rect,side) {
    const short=5*unit-gap,long=8*unit-gap;
    const {x,y,width,height}=rect;
    return [
      {x:side==='left'?x-short-gap:x+width+gap,y,width:short,height:long},
      {x,y:y+height+gap,width:long,height:short},
      {x:side==='left'?x+width+gap:x-short-gap,y,width:short,height:long},
      {x,y:y-short-gap,width:long,height:short},
    ];
  }

  function plan({face,size,bodies,fixed,preferred='right',along=0,distance=0,push=false,accept,allowAbove=false}) {
    const {overlaps,slideStation}=window.NomadTableContact;
    const sides=[...new Set([preferred,'right','left','down'])];
    if(allowAbove&&!push)sides.push('up');
    const owner={x:face.left,y:face.top,width:face.right-face.left,height:face.bottom-face.top};
    const flatFixed=[...fixed,owner].map(toBody);
    const collides=(rect,body)=>overlaps(toBody(rect),body);
    function place(rect,side,displace) {
      if(accept && !accept(rect,side))return;
      const footprint=rect;
      if(fixed.some(obstacle=>!separated(footprint,obstacle)))return;
      const nr=[...nextSlots(rect,side)].filter(slot=>[...fixed,owner].every(obstacle=>separated(slot,obstacle)));
      for(const reserve of nr){
        const targets=[footprint,reserve];
        if(!displace){
          if(!bodies.some(body=>targets.some(target=>collides(target,body))))return {rect,reserve,side,moves:[]};
          continue;
        }
        const [dx,dy]=vectors[side];
        const live=bodies.map(body=>({...body}));
        const initial=new Map(bodies.map(body=>[body.id,body]));
        for(const body of live){
          const blockers=targets.filter(target=>collides(target,body));
          if(!blockers.length)continue;
          if(!body.movable)break;
          const theta=body.angle*Math.PI/180;
          const extent=dx?Math.abs(Math.cos(theta))*body.halfX+Math.abs(Math.sin(theta))*body.halfY:
            Math.abs(Math.sin(theta))*body.halfX+Math.abs(Math.cos(theta))*body.halfY;
          const end=Math.max(...blockers.map(target=>dx>0?target.x+target.width:dx<0?-target.x:target.y+target.height));
          const advance=end-(body.x*dx+body.y*dy)+extent+3;
          if(advance>maxSlide)break;
          const other=live.filter(row=>row!==body);
          const result=slideStation(body,{x:body.x+dx*advance,y:body.y+dy*advance},
            other.filter(row=>row.movable),[...other.filter(row=>!row.movable),...flatFixed,...body.raisedObstacles]);
          if(Math.hypot(result.x,result.y)<advance-.1)break;
          body.x+=result.x;
          body.y+=result.y;
          for(const {card,x,y} of result.pushed){
            card.x+=x;
            card.y+=y;
          }
        }
        if(live.some(body=>targets.some(target=>collides(target,body))))continue;
        const moved=live.filter(body=>body.x!==initial.get(body.id).x||body.y!==initial.get(body.id).y);
        if(moved.some(body=>Math.hypot(body.x-initial.get(body.id).x,body.y-initial.get(body.id).y)>maxSlide ||
          [...flatFixed,...body.raisedObstacles,...live.filter(other=>other!==body)].some(obstacle=>overlaps(body,obstacle))))continue;
        return {rect,reserve,side,moves:moved.map(body=>({id:body.id,x:body.x,y:body.y}))};
      }
    }

    for(const side of sides){
      const direct=rectangle(face,size,side,along,distance);
      const first=place(direct,side,false) ?? (push && place(direct,side,true));
      if(first)return first;
    }
    for(const more of [0,2,4,7,11,16]){
      for(const shift of offsets){
        for(const side of sides){
          const option=place(rectangle(face,size,side,along+shift,distance+more),side,false);
          if(option)return option;
        }
      }
    }
  }

  window.NomadCompactGrid = {enabled, unit, scale, plan};
})();
