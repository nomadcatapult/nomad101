// Per-renderer card textures, visibility priorities and scene transforms.
export const boardHeight = 304;
const boardWidth = 190;
const foilRiseMs = 115;
const foilFallMs = 320;
const cardCorners = [
  {x: -boardWidth / 2, y: -boardHeight / 2}, {x: boardWidth / 2, y: -boardHeight / 2},
  {x: -boardWidth / 2, y: boardHeight / 2}, {x: boardWidth / 2, y: boardHeight / 2},
];

export function textureDetail(zoom, mobile, gpu = false) {
  // A desktop table projects at most 190 * 1.65 texels per unit of zoom.
  // Keep some oversampling for perspective, including on Retina displays.
  if (gpu && !mobile) {
    if (zoom <= .55) return .25;
    if (zoom <= 1.35) return .5;
    if (zoom <= 2.1) return .75;
    if (zoom <= 2.8) return 1;
  }
  // At 270% the phone's 1.3x buffer samples ~667 pixels across.
  // Keep headroom for zoomed objects, without using the studio print.
  if (mobile) {
    // The overview projects <60 buffer pixels across a card at 1.3x.
    // Keep two texture samples per pixel, leaving room for 50 cold faces.
    if (gpu && zoom <= .24) return .125;
    if (zoom <= .4) return .25;
    if (zoom <= 1.55) return .5;
    if (zoom <= 2.8) return .75;
  }
  // Even half a print is 475 px across for a 190 CSS px card.
  // Keep glyph sampling independent of transient floor / shadow quality.
  if (zoom >= 2.2) return 1.5;
  if (zoom >= 1.1) return 1;
  return .5;
}

function sameProjection(a,b) {
  return a === b || a && a.x === b.x && a.y === b.y && a.angle === b.angle &&
    a.tiltX === b.tiltX && a.tiltY === b.tiltY && a.elevation === b.elevation &&
    a.scale === b.scale && a.dom === b.dom && a.held === b.held && a.selected === b.selected &&
    a.pocketTransfer === b.pocketTransfer && a.bottom === b.bottom && a.depth === b.depth;
}

export function createCardLayer({
  THREE, cards, camera, scene, boards, mobile, viewport, reduceMotion, stats, budget,
  cardSurfaceAngles, cardSurfacePoint, invalidate, unavailable, markShadowsDirty,
  onCardError, onCardEvicted, onCardPrintChanged, frame,
}) {
  // Only completed prints owned by live models. The texture wrappers remain
  // independent so Three can release the shared Source after its last user.
  const faces = new Map();
  function faceKey(data, scale) {
    return JSON.stringify([data.title, data.latin, data.category, data.categoryLabel,
      data.nameLines, data.illustration, data.level ?? 0, scale]);
  }

  function forgetFace(entry) {
    const face = entry.face;
    if (face && --face.users === 0) faces.delete(face.key);
    entry.face = entry.domCopy = entry.painted = undefined;
  }

  function rememberFace(entry, key) {
    const map = entry.model.print.map;
    let face = faces.get(key);
    if (!face) {
      face = {key,source:map.source,users:0};
      faces.set(key,face);
    } else {
      map.source = face.source;
    }
    face.users++;
    entry.face = face;
  }

  function loadCard(entry, signal) {
    const data = entry.snapshot;
    entry.scale = data.pocketPrint ? .5 : entry.detail;
    entry.level = data.level ?? 0;
    entry.illustration = data.illustration;
    const key = data.pocketPrint ? null : faceKey(data,entry.scale);
    const cached = faces.get(key);
    return boards.card({signal,
      id: data.id, title: data.title, latin: data.latin, category: data.category, categoryLabel: data.categoryLabel, nameLines: data.nameLines,
      illustration: data.illustration, alternateArtwork:data.alternateArtwork, level: entry.level, printScale: entry.scale, strongPrint: true, requireArtwork: !data.deckBase,
      width: boardWidth, height: boardHeight, initialPrint:data.pocketPrint ?? cached?.source.data,
    }).then(model => {
      if (frame.dead || signal.aborted || cards.get(data.id) !== entry) {
        model.dispose();
        return;
      }
      entry.model = model;
      if (key) rememberFace(entry,key);
      entry.pivot = new THREE.Group();
      entry.pivot.name = data.id;
      entry.surface = new THREE.Group();
      entry.surface.add(model.board, model.foil);
      entry.pivot.add(entry.surface);
      model.board.castShadow = model.board.receiveShadow = true;
      entry.printColor = model.print.color.clone();
      scene.add(entry.pivot);
      markShadowsDirty();
      invalidate();
    });
  }

  function removeCard(entry) {
    entry.job?.abort();
    if (!entry.pivot) return;
    forgetFace(entry);
    entry.pivot.removeFromParent();
    entry.model.dispose();
    entry.model = entry.pivot = entry.surface = entry.printColor = undefined;
    entry.failedUpdate = undefined;
    entry.announced = false;
    markShadowsDirty();
  }

  // Only cold faces count towards the standby budget. Never evict a hand,
  // transfer, paper canvas or visible face to satisfy a memory target.
  const standby = (mobile ? 8 : 24) * 1024 * 1024;
  const visibleBudget = 3 * 1024 * 1024;
  const slots = mobile ? 2 : 4;
  let previousCenter;
  let direction = {x:0,y:0};
  let directionUntil = 0;
  // Only keep IDs. The actual prints remain in the ordinary cold cache.
  let returnView;

  function classify(entry, width, height, now, pose) {
    const data = entry.snapshot;
    const grabbed = data.held || data.pocketTransfer || data.id === travelingCard?.id;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    const scale = data.scale ?? 1;
    if (!data.dom) for (const corner of cardCorners) {
      const world = cardSurfacePoint(data, {x:corner.x * scale, y:corner.y * scale});
      const {x,y} = camera.toScreen(world, world.z);
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
    }
    entry.inView = right > 0 && left < width && bottom > 0 && top < height;
    const dx = Math.max(0,left-width) - Math.max(0,-right);
    const dy = Math.max(0,top-height) - Math.max(0,-bottom);
    entry.distance = Math.hypot(dx,dy);
    const ahead = frame.presented && now < directionUntil && entry.distance < Math.min(width,height)*.55
      && direction.x*dx + direction.y*dy > 0;
    entry.rank = grabbed ? 0 : entry.inView ? (data.selected ? 1 : 2) : ahead ? 3 : 4;
    const zoom = pose.zoom * scale;
    // At 40% a card is 76 CSS pixels wide. A 238px face covers even 3x
    // screens. Leave a gap before reducing existing prints to avoid pinch churn.
    // Preserve a hysteresis gap at each resolution boundary, including
    // desktop prints when the whole scene is above its soft limit.
    const gpu = budget?.signal.backend === 'webgpu';
    // A newly exposed print may cross several detail levels during one zoom.
    // Defer the largest face until the camera has stopped.
    const entering = mobile && gpu && !entry.model && !grabbed && frame.presented &&
      (camera.flying || entry.rank === 3 || now < frame.detailAfter);
    // A replacement and its previous print coexist during upload. Under
    // critical pressure keep the live face, but still allow content changes,
    // downsampling and first prints. Reclassify when the budget recovers.
    const critical=mobile && gpu && budget.signal.pressure==='critical';
    const ceiling=critical ? (entry.model && entry.scale || .5) : entering ? .5 : Infinity;
    entry.detail = Math.min(ceiling, textureDetail(zoom, mobile, gpu));
    entry.distant = (mobile && zoom <= (entry.detail === .125 ? .215 : .32)) ||
      (budget?.signal.pressure === 'critical' && textureDetail(zoom*1.25,mobile,gpu) === entry.detail);
  }

  function startPrint(entry, reduce = false) {
    const controller = new AbortController();
    entry.job = controller;
    entry.reducing = reduce;
    const {signal} = controller;
    const data = entry.snapshot;
    const {id, level = 0, illustration} = data;
    const previousSource = entry.model?.print.map.source;
    const printScale = reduce ? entry.detail : Math.max(entry.scale || 0,entry.detail);
    window.NomadSceneFPS?.journal.texture(Boolean(entry.model));
    if (stats && reduce) stats.reductions = (stats.reductions || 0) + 1;
    else if (stats) stats[entry.model ? 'upgrades' : 'loads']++;
    const work = entry.model
      ? entry.model.update({signal,level,illustration,alternateArtwork:data.alternateArtwork,printScale}).then(changed => {
          if (!changed || frame.dead || signal.aborted) return;
          forgetFace(entry);
          Object.assign(entry,{level,illustration,scale:printScale});
          // A zoom upgrade replaces the texture just like a reduction. Share
          // its new source using the snapshot that was actually printed.
          if (!data.pocketPrint && entry.model.print.map.source !== previousSource) {
            rememberFace(entry,faceKey(data,printScale));
          }
          onCardPrintChanged?.(id);
        })
      : loadCard(entry,signal);
    work.catch(error => {
      if (signal.aborted || frame.dead) return;
      if (entry.model) entry.failedUpdate = {level,illustration,printScale};
      else entry.failed = true;
      onCardError?.(id,error);
    }).finally(() => {
      if (entry.job === controller) {
        entry.job = undefined;
        entry.reducing = false;
      }
      invalidate();
    });
  }

  function trackCamera(width,height,now) {
    const center = camera.toWorld({x:width/2,y:height/2});
    if (previousCenter) {
      const old = camera.toScreen(previousCenter);
      const x = width/2-old.x, y = height/2-old.y;
      if (Math.hypot(x,y) > .25) {
        direction = {x,y};
        directionUntil = now + 160;
      }
    }
    previousCenter = center;
  }

  // A shared Source only frees memory after its last wrapper is replaced.
  // Skip a whole group when any owner must retain the original canvas.
  function largestDistantPrint() {
    const groups = new Map();
    let bytes = 0;
    for (const entry of cards.values()) {
      if (!entry.model || entry.rank >= 3) continue;
      const data = entry.snapshot;
      const source = entry.model.print.map.source;
      let group = groups.get(source);
      if (!group) {
        bytes += entry.bytes;
        group = {entry, count:0};
        groups.set(source,group);
      }
      const failure = entry.failedUpdate;
      // Selection alone does not require a full print at overview distance.
      const idleSelection = entry.rank === 1 && (entry.face?.users ?? 1) === 1;
      if ((!idleSelection && entry.rank !== 2) || !entry.distant || entry.scale <= entry.detail ||
          data.dynamic || data.dom || data.flex || data.pocketPrint || data.editing ||
          source.data.parentNode || entry.domCopy?.isConnected ||
          entry.level !== (data.level ?? 0) || entry.illustration !== data.illustration ||
          (failure?.printScale === entry.detail && failure.level === entry.level &&
            failure.illustration === entry.illustration)) continue;
      group.count++;
      if (entry.reducing) group.entry = entry;
    }
    if (bytes <= visibleBudget && budget?.signal.pressure !== 'critical') return;
    let largest;
    for (const {entry,count} of groups.values()) {
      if (count !== (entry.face?.users ?? 1)) continue;
      if (entry.reducing) return entry;
      if (!largest || entry.bytes > largest.bytes) largest = entry;
    }
    return largest;
  }

  function scheduleCards(now) {
    if (frame.dead) {
      for (const entry of cards.values()) entry.job?.abort();
      return false;
    }
    const pressure = budget?.signal.pressure ?? 'normal';
    // WebGPU counts its presentation targets too. On a Retina desktop they
    // can hold pressure high even without cards. Keep up to 6 MiB of recent
    // prints across a reverse zoom, without admitting speculative loads.
    const reserveRecent = !mobile && budget?.signal.backend === 'webgpu' ? standby/4 : 0;
    const coldBudget = pressure === 'critical' ? reserveRecent : pressure === 'high' ? standby/4 : standby;
    // At zero standby allow only tiny return faces (5 phone / 11 desktop).
    const returnBudget = coldBudget || (returnView ? (mobile ? .5 : 1)*1048576 : 0);
    const priority = entry=>returnView?.has(entry.snapshot.id) ? 1 : 0;
    const queue = [], cold = [];
    let waiting = false, pendingReturn = false, bytes = 0;
    for (const entry of cards.values()) {
      const data = entry.snapshot;
      if (entry.rank < 3) entry.used = now;
      if (entry.model) {
        const image = entry.model.print.map.image;
        entry.bytes = image.width * image.height * 4;
        bytes += entry.bytes;
        if (entry.rank >= 3 && !data.dom && !data.dynamic && !data.editing &&
            !data.flex && !data.pocketPrint && !image.parentNode && !entry.domCopy?.isConnected) cold.push(entry);
      }
      if (entry.rank < 3 && !entry.model) {
        if (!frame.presented && entry.failed) { unavailable(); return true; }
        waiting = true;
        // The controller masks all pockets on the returning page together.
        // Present that mask only with the corresponding cloned faces. Keep
        // normal slot limits and never wait for network or unrelated prints.
        if (data.batchReturn && data.pocketPrint && !entry.failed) pendingReturn = true;
      }
      if (entry.failed || entry.rank === 4 || (entry.rank === 3 && pressure !== 'normal')) continue;
      const changed = entry.level !== (data.level ?? 0) || entry.illustration !== data.illustration;
      const sharper = entry.detail > entry.scale && !data.held && !camera.flying && now >= frame.detailAfter;
      const failure = entry.failedUpdate;
      if (failure && failure.level === (data.level ?? 0) && failure.illustration === data.illustration
          && failure.printScale === Math.max(entry.scale,entry.detail)) continue;
      if (!entry.reducing && (!entry.model || entry.job || (entry.rank < 3 && !data.pocketTransfer && (changed || sharper)))) queue.push(entry);
    }
    cold.sort((a,b) => priority(b)-priority(a) || a.rank-b.rank || (b.used || 0)-(a.used || 0) || a.distance-b.distance);
    queue.sort((a,b) => a.rank-b.rank || Number(!!a.model)-Number(!!b.model)
      || Number(!!b.job)-Number(!!a.job) || a.distance-b.distance);
    const ahead = queue.find(entry => entry.rank === 3 && !entry.model);
    const reserve = !waiting && ahead ? 950*1520*4*ahead.detail**2 : 0;
    // At Retina density a single close-up can consume nearly the whole
    // standby allowance. Keep recent meshes drawable on a reverse zoom.
    // Only shrink idle, unique offscreen prints, within the existing budget.
    if ((reserveRecent || returnView) && pressure !== 'normal') {
      const compactScale = coldBudget ? .25 : .125;
      const compactBytes = Math.round(950*compactScale)*1520*compactScale*4;
      const recent = cold.slice(0, Math.floor(returnBudget/compactBytes));
      let demand = recent.reduce((sum, entry) => sum + entry.bytes, 0);
      let remaining = slots;
      for (const entry of recent.sort((a,b) => priority(b)-priority(a) || b.bytes - a.bytes)) {
        if (!remaining) break;
        // Compact a departing view progressively. Waiting for the whole
        // group to exceed the cap can exhaust the per-frame work slots.
        if (!priority(entry) && (!reserveRecent || demand <= coldBudget)) break;
        if (entry.bytes <= compactBytes) continue;
        // A previously compacted canvas is private after forgetFace.
        if (entry.job || (entry.face?.users ?? 1) !== 1 || entry.snapshot.pocketPrint ||
            !entry.model.compactPrint?.(compactScale)) continue;
        forgetFace(entry);
        demand -= entry.bytes - compactBytes;
        bytes -= entry.bytes - compactBytes;
        entry.scale = compactScale;
        entry.bytes = compactBytes;
        remaining--;
      }
    }
    let cached = 0;
    for (const entry of cold) {
      const reserved = !priority(entry) && entry.rank === 4 && reserve <= coldBudget ? reserve : 0;
      if (cached + entry.bytes + reserved <= (priority(entry) ? returnBudget : coldBudget)) {
        cached += entry.bytes;
        continue;
      }
      bytes -= entry.bytes;
      removeCard(entry);
      onCardEvicted?.(entry.snapshot.id);
      if (stats) stats.evictions++;
    }
    const active = new Set();
    for (const entry of queue) {
      if (active.size >= slots) break;
      if (entry.rank === 3) {
        // A single speculative face, reserved at final resolution.
        if (waiting || entry.model || cached + reserve > coldBudget) break;
        active.add(entry);
        break;
      }
      active.add(entry);
    }
    const reduction = (mobile || pressure === 'critical') && frame.presented && !waiting && !active.size && !camera.flying &&
      !travelingCard && now >= frame.detailAfter && largestDistantPrint();
    if (reduction) {
      active.add(reduction);
      queue.push(reduction);
    }
    for (const entry of cards.values()) if (entry.job && !active.has(entry) && !entry.job.signal.aborted) {
      entry.job.abort();
      if (stats) stats.cancelled++;
    }
    // A hit requires geometry only. During cold entry allow a short extra
    // slice without increasing concurrent decodes or speculative loads.
    const until = !frame.presented ? performance.now() + 5 : 0;
    for (const entry of active) if (!entry.job) startPrint(entry,entry === reduction);
    if (!frame.presented && waiting && faces.size) {
      for (const entry of queue) {
        if (active.size >= slots + 6 || performance.now() >= until) break;
        if (active.has(entry) || entry.model || entry.job || entry.rank >= 3) continue;
        if (!faces.has(faceKey(entry.snapshot,entry.detail))) break;
        active.add(entry);
        startPrint(entry);
      }
    }
    if (stats) {
      for (const {users,source} of faces.values()) {
        bytes -= (users - 1) * source.data.width * source.data.height * 4;
      }
      Object.assign(stats,{bytes,cached,active:active.size,queued:queue.length-active.size});
    }
    return pendingReturn || (!frame.presented && waiting);
  }

  function syncCards(snapshots) {
    const current = new Set();
    for (const snapshot of snapshots) {
      current.add(snapshot.id);
      let entry = cards.get(snapshot.id);
      if (entry) entry.snapshot = snapshot;
      else {
        cards.set(snapshot.id, {snapshot, announced: false});
      }
    }
    for (const [id, entry] of cards) {
      if (!current.has(id)) {
        cards.delete(id);
        removeCard(entry);
      }
    }
  }

  function classifyCards(width, height, now, pose) {
    const periodic = viewport?.dataset?.view === 'periodic';
    if (periodic && !returnView) {
      returnView = new Set();
      for (const entry of cards.values()) {
        if (entry.inView && entry.model) returnView.add(entry.snapshot.id);
      }
    } else if (!periodic && !camera.flying) returnView = undefined;
    trackCamera(width,height,now);
    for (const entry of cards.values()) if (entry.lastPose !== pose || !sameProjection(entry.lastData,entry.snapshot)
        || width !== frame.renderWidth || height !== frame.renderHeight || entry.lastTravel !== travelingCard?.id
        || entry.rank >= 3) {
      entry.lastPose = pose;
      entry.lastData = entry.snapshot;
      entry.lastTravel = travelingCard?.id;
      classify(entry,width,height,now,pose);
    }
  }

  function updateFoil(entry, lit, optics, elevation, now) {
    const {snapshot: data, model: {foil}} = entry;
    const target = lit ? 1 : 0;
    let blend = entry.foilBlend ?? 0;
    if (reduceMotion.matches) {
      blend = target;
      entry.foilTransition = undefined;
    } else if (target !== (entry.foilTarget ?? 0)) {
      // Reverse from the last painted value, including a release before the rise completed.
      entry.foilTransition = blend === target ? undefined : {
        from: blend, start: now, duration: lit ? foilRiseMs : foilFallMs,
      };
    }
    const transition = entry.foilTransition;
    if (transition) {
      const t = Math.max(0, Math.min(1, (now - transition.start) / transition.duration));
      blend = transition.from + (target - transition.from) * (1 - (1 - t) ** 2);
      if (t === 1) entry.foilTransition = undefined;
    }
    entry.foilBlend = blend;
    entry.foilTarget = target;
    if (entry.foilTransition) invalidate();

    if (lit) {
      const pitch = data.tiltX ?? 0;
      const roll = data.tiltY ?? 0;
      const sheen = Math.min(1, Math.hypot(pitch, roll) / 8 + .35 * Math.abs(optics.sin));
      entry.foilStrength = .28 + .31 * sheen;
      const screen = camera.toScreen(data, elevation);
      foil.material.map.offset.set(.014 * roll + .38 * (screen.x / frame.renderWidth - .5),
        -.012 * pitch - .22 * (screen.y / frame.renderHeight - .5));
    }
    foil.material.opacity = blend * (entry.foilStrength ?? 0);
    foil.visible = foil.material.opacity > .003;
  }

  let travelingCard;
  function setTravelCard(id,pose) {
    if (!pose && travelingCard) markShadowsDirty();
    travelingCard = pose && {id,pose};
    invalidate();
  }

  function updateCard(entry, optics, now) {
    const {snapshot, model, pivot, surface} = entry;
    const transit = travelingCard?.id === snapshot.id ? travelingCard.pose : undefined;
    const data = transit ? {...snapshot,...transit} : snapshot;
    const last = entry.painted;
    if (!transit && !data.dynamic && !data.held && !data.flex && !entry.foilTransition &&
        last && sameProjection(last,data) && last.dim === data.dim && last.deckShaft === data.deckShaft &&
        last.dropTarget === data.dropTarget && last.lockTugX === data.lockTugX &&
        last.lockTugY === data.lockTugY && last.lockTugTurn === data.lockTugTurn) return;
    entry.painted = transit || data.held || data.flex || data.dynamic ? undefined : data;
    const visible = !data.dom;
    if (pivot.visible !== visible) markShadowsDirty();
    pivot.visible = visible;
    if (!visible) {
      entry.foilBlend = 0;
      entry.foilTarget = 0;
      entry.foilTransition = undefined;
      model.foil.material.opacity = 0;
      model.foil.visible = false;
      return;
    }

    const depth = Math.max(.18, data.depth ?? 2.65);
    const elevation = data.elevation ?? (data.bottom ?? .04) + depth;
    const scale = data.scale ?? 1;
    const {yaw, tiltX, tiltY} = cardSurfaceAngles(data);
    const x = data.x + (data.lockTugX ?? 0);
    const y = -data.y - (data.lockTugY ?? 0);
    const rotation = -yaw - (data.lockTugTurn ?? 0) * Math.PI / 180;
    if (!transit && (pivot.position.x !== x || pivot.position.y !== y || pivot.position.z !== elevation ||
      pivot.rotation.z !== rotation || surface.rotation.x !== -tiltX || surface.rotation.y !== tiltY
      || model.board.scale.z !== depth || pivot.scale.x !== scale)) markShadowsDirty();
    pivot.position.set(x, y, elevation);
    pivot.rotation.z = rotation;
    pivot.scale.set(scale, scale, 1);
    surface.rotation.set(-tiltX, tiltY, 0, 'XYZ');
    // Let depth testing reject fragments under the top of an opaque pile.
    model.board.renderOrder = -elevation;
    model.board.position.z = -depth / 2;
    model.board.scale.z = depth;
    if (model.flex(reduceMotion.matches ? null : data.flex, depth)) markShadowsDirty();
    const shaftDepth = data.deckShaft ? Math.max(0, 9 - elevation) : 0;
    const shaftLight = 1 / (1 + shaftDepth / 35);
    model.print.color.copy(entry.printColor).multiplyScalar((data.dim ? .71 : 1) * shaftLight);
    if (data.dropTarget) {
      model.print.color.r *= 1.55;
      model.print.color.g *= .86;
      model.print.color.b *= .43;
    } else if (data.deckBase) model.print.color.multiplyScalar(.62);
    model.foil.position.z = .04;
    updateFoil(entry, data.held && !data.inSleeve && !data.dim && !data.deckShaft, optics, elevation, now);

  }

  function cardPrint(id) {
    const entry = cards.get(id);
    const image = entry?.model?.print.map.image;
    if (!image || !entry.face) return image;
    // An HTML canvas has only one parent. A second overlay must not
    // steal the first face when two identical cards lie on paper.
    if (entry.domCopy?.isConnected) return entry.domCopy;
    entry.domCopy = undefined;
    if (!image.parentNode || image.closest('[data-card]')?.dataset.card === id) return image;
    if (!viewport.querySelector(`.board-card.is-on-paper[data-card="${CSS.escape(id)}"]`)) return image;
    const copy = document.createElement('canvas');
    copy.width = image.width;
    copy.height = image.height;
    copy.getContext('2d').drawImage(image,0,0);
    entry.domCopy = copy;
    return copy;
  }

  return {syncCards, classifyCards, scheduleCards, updateCard, removeCard, setTravelCard, cardPrint};
}
