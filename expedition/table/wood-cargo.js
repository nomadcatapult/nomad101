'use strict';

(() => {
  const tolerance = .01;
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
    const cargo = [];
    const {toLocal} = coordinates(board);
    for (const entry of entries) {
      if (!attached.has(entry.id)) continue;
      const supportIds = [...supports(entry)];
      const direct = supportIds.includes(id);
      if (entry.unstable) return blocked('unstable',entry.id);
      if (!validPoint(entry.pose) || !Number.isFinite(entry.pose.angle) || !validPolygon(entry.underside)) {
        return blocked('invalid-card',entry.id);
      }
      if (entry.touchesBoard && !direct) return blocked('edge-contact',entry.id);
      if (supportIds.some(support => support !== id && !attached.has(support))) {
        return blocked('external-support',entry.id);
      }
      const localUnderside = entry.underside.map(toLocal);
      if (direct && localUnderside.some(({x,y}) => Math.abs(x)>board.width/2+epsilon || Math.abs(y)>board.height/2+epsilon)) {
        const centre = toLocal(entry.pose);
        const levelOverhang = supportIds.length === 1 && entry.tilt <= .10 && entry.low > board.z - .2
          && Math.abs(centre.x) < board.width/2 - 12 && Math.abs(centre.y) < board.height/2 - 12;
        if (!levelOverhang) return blocked('overhang',entry.id);
      }
      const localPose = {...toLocal(entry.pose),angle:canonical(entry.pose.angle-yaw(board))};
      cargo.push({id:entry.id,localPose,localUnderside,supportIds});
    }
    // Every support path must terminate at the board. Refuse stale, cyclic graphs.
    const anchored = new Set([id]);
    const pending = new Map(cargo.map(entry => [entry.id,entry.supportIds]));
    let changed = true;
    while (pending.size && changed) {
      changed = false;
      for (const [cardId, supportIds] of pending) {
        if (!supportIds.length || !supportIds.every(support => anchored.has(support))) continue;
        anchored.add(cardId);
        pending.delete(cardId);
        changed = true;
      }
    }
    if (pending.size) return blocked('unresolved-support',pending.keys().next().value);
    return {ok:true,cargo};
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
        if (intersects(participant.underside,polygon,epsilon)) {
          return {ok:false,entries,reason:'collision',blockedId:participant.id,obstacleId:obstacle.id};
        }
      }
    }
    return {ok:true,entries};
  }

  globalThis.NomadWoodCargo = Object.freeze({capture,transform,validate,footprint});
})();
