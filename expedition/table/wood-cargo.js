'use strict';

(() => {
  const tolerance = .01;
  const defaultThickness = 24, minThickness = 8, maxThickness = 248, thicknessStep = 8;
  const materials = Object.freeze(['walnut','oak','ash','rosewood','black-marble','white-marble',
    'green-marble','slate','granite','sandstone','brass','steel']);
  const canonical = angle => ((angle + 180) % 360 + 360) % 360 - 180;
  const yaw = board => board.yaw ?? board.angle ?? 0;
  const boardId = board => board.id ?? 'wood';
  const validPoint = point => point && Number.isFinite(point.x) && Number.isFinite(point.y);
  const validPolygon = points => Array.isArray(points) && points.length >= 3 && points.every(validPoint);
  const validBoard = board => validPoint(board) && Number.isFinite(yaw(board))
    && Number.isFinite(board.width) && board.width > 0
    && Number.isFinite(board.height) && board.height > 0;

  function coordinates(board) {
    const angle = yaw(board) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return {
      toLocal(point) {
        const dx = point.x-board.x, dy = point.y-board.y;
        return {...point,x:dx*cos+dy*sin,y:-dx*sin+dy*cos};
      },
      toWorld(point) {
        return {...point,x:board.x+point.x*cos-point.y*sin,y:board.y+point.x*sin+point.y*cos};
      },
    };
  }

  function footprint(board) {
    const {toWorld} = coordinates(board);
    const halfWidth = board.width/2, halfHeight = board.height/2;
    return [
      {x:-halfWidth,y:-halfHeight}, {x:halfWidth,y:-halfHeight},
      {x:halfWidth,y:halfHeight}, {x:-halfWidth,y:halfHeight},
    ].map(toWorld);
  }

  function blocked(reason, blockedId) { return {ok:false,cargo:[],reason,blockedId}; }

  function capture({board, entries = [], epsilon = tolerance}) {
    if (!validBoard(board)) return blocked('invalid-board');
    const id = boardId(board);
    const byId = new Map(entries.map(entry => [entry.id,entry]));
    if (byId.size !== entries.length || byId.has(id)) return blocked('invalid-cargo');
    const supports = entry => entry.supportIds ?? [];
    const dependents = new Map();
    const attached = new Set();
    for (const entry of entries) {
      for (const support of supports(entry)) {
        const above = dependents.get(support) ?? [];
        above.push(entry.id);
        dependents.set(support,above);
      }
      if (entry.touchesBoard || supports(entry).includes(id)) attached.add(entry.id);
    }
    // Set iteration also visits descendants appended while following each support.
    for (const cardId of attached) {
      for (const child of dependents.get(cardId) ?? []) attached.add(child);
    }
    const cargo = [], passive = new Set();
    const {toLocal} = coordinates(board);
    const pending = new Set(attached), anchored = new Set([id]);
    while (pending.size) {
      const before = pending.size;
      for (const cardId of pending) {
        const entry = byId.get(cardId);
        if (entry.unstable) return blocked('unstable',entry.id);
        if (!validPoint(entry.pose) || !Number.isFinite(entry.pose.angle) || !validPolygon(entry.underside)) {
          return blocked('invalid-card',entry.id);
        }
        const supportIds = [...supports(entry)];
        if (supportIds.some(support => pending.has(support))) continue;
        pending.delete(cardId);
        const localUnderside = entry.underside.map(toLocal);
        // An overhanging card stays in world space, as do cards resting on it.
        if (!supportIds.length || !supportIds.every(support => anchored.has(support)) ||
          (!entry.adhesive && localUnderside.some(({x,y}) => Math.abs(x)>board.width/2+epsilon || Math.abs(y)>board.height/2+epsilon))) {
          passive.add(cardId);
          continue;
        }
        anchored.add(cardId);
        const localPose = {...toLocal(entry.pose),angle:canonical(entry.pose.angle-yaw(board))};
        cargo.push({id:entry.id,localPose,localUnderside,supportIds});
      }
      if (pending.size === before) return blocked('unresolved-support',pending.values().next().value);
    }
    return {ok:true,cargo,passive};
  }

  function transform(board, cargo) {
    const {toWorld} = coordinates(board);
    const angle = yaw(board);
    return cargo.map(({id,localPose,localUnderside,supportIds}) => ({
      id, pose:{...toWorld(localPose),angle:canonical(localPose.angle+angle)},
      underside:localUnderside.map(toWorld), supportIds:[...supportIds],
    }));
  }

  function intersects(a, b, epsilon) {
    function separates(points) {
      return points.some(({x,y}, i) => {
        const next = points[(i+1)%points.length];
        const dx = next.x-x, dy = next.y-y;
        const length = Math.hypot(dx,dy);
        if (length <= Number.EPSILON) return false;
        const project = point => (point.x*dy-point.y*dx)/length;
        const ap = a.map(project), bp = b.map(project);
        return Math.max(...ap) <= Math.min(...bp)+epsilon || Math.max(...bp) <= Math.min(...ap)+epsilon;
      });
    }
    return !separates(a) && !separates(b);
  }

  function validate({board, cargo = [], obstacles = [], epsilon = tolerance}) {
    if (!validBoard(board)) return {ok:false,entries:[],reason:'invalid-board'};
    const entries = transform(board,cargo);
    const id = boardId(board);
    const participants = [{id,underside:footprint(board)},...entries];
    const allowed = new Set(participants.map(item => item.id));
    for (const obstacle of obstacles) {
      if (allowed.has(obstacle.id)) continue;
      const polygon = obstacle.polygon ?? obstacle.points ?? obstacle.underside;
      if (!validPolygon(polygon)) return {ok:false,entries,reason:'invalid-obstacle',obstacleId:obstacle.id};
      for (const participant of participants) {
        if (participant.id === id && obstacle.restingOnEdge) continue;
        if (intersects(participant.underside,polygon,epsilon)) {
          return {ok:false,entries,reason:'collision',blockedId:participant.id,obstacleId:obstacle.id};
        }
      }
    }
    return {ok:true,entries};
  }

  // Grain coordinates refer to the centre in the original plank's local frame.
  // The same change of origin keeps the load stationary when an edge is trimmed.
  const stock = ({width,height,grainX=0,grainY=0,thickness=defaultThickness,material}={}) =>
    [width,height,grainX,grainY,thickness].every(Number.isFinite) && width>=200 && height>=160 &&
    width<=3800 && height<=2300 && Math.max(Math.abs(grainX),Math.abs(grainY))<1e8 &&
    thickness>=minThickness && thickness<=maxThickness && (material===undefined || materials.includes(material))
      ? {width,height,grainX,grainY,thickness,...(material===undefined?{}:{material})} : undefined;

  function resizeHeight(board, steps) {
    const thickness=Math.max(minThickness,Math.min(maxThickness,board.thickness+steps*thicknessStep));
    return {...board,thickness,z:board.z+thickness-board.thickness};
  }

  function rebase(board,load) {
    const dx=load.board.grainX-board.grainX,dy=load.board.grainY-board.grainY;
    if (!dx && !dy) return load.cargo;
    const shift=p=>({...p,x:p.x+dx,y:p.y+dy});
    return load.cargo.map(entry=>({...entry,localPose:shift(entry.localPose),
      localUnderside:entry.localUnderside.map(shift)}));
  }

  function resize(board,corner,delta,load) {
    const sx=corner===0 || corner===3 ? -1 : 1, sy=corner<2 ? -1 : 1;
    const {toLocal,toWorld}=coordinates({...board,x:0,y:0});
    const drag=toLocal(delta);
    let minWidth=200,minHeight=160;
    // Trimming must leave all riders fully supported.
    for (const entry of rebase(board,load)) for (const point of entry.localUnderside) {
      minWidth=Math.max(minWidth,board.width/2+sx*point.x);
      minHeight=Math.max(minHeight,board.height/2+sy*point.y);
    }
    const width=Math.min(3800,Math.max(minWidth,board.width+sx*drag.x));
    const height=Math.min(2300,Math.max(minHeight,board.height+sy*drag.y));
    const x=sx*(width-board.width)/2,y=sy*(height-board.height)/2;
    const d=toWorld({x,y});
    return {...board,x:board.x+d.x,y:board.y+d.y,width,height,
      grainX:board.grainX+x,grainY:board.grainY+y};
  }

  globalThis.NomadWoodCargo = Object.freeze({capture,transform,validate,footprint,stock,rebase,resize,resizeHeight,materials});
})();
