'use strict';

(() => {
  const keyPrefix = 'nomad101.table.station-pose.v1.';
  const kinds = new Set(['book','periodic','wood']);
  const radians = degrees => degrees * Math.PI / 180;
  const center = rect => ({x:rect.x+rect.width/2,y:rect.y+rect.height/2});

  function rotate({x,y},yaw) {
    const angle = radians(yaw);
    return {x:x*Math.cos(angle)-y*Math.sin(angle),y:x*Math.sin(angle)+y*Math.cos(angle)};
  }

  // Positions for the DOM board are local to its upper-left corner. The DOM
  // rotates around the middle, so an external sample follows that same pivot.
  function pointOnRect(rect,{x,y,z}) {
    const middle = center(rect);
    const delta = rotate({x:x-rect.width/2,y:y-rect.height/2},rect.angle ?? 0);
    return {x:middle.x+delta.x,y:middle.y+delta.y,z,angle:rect.angle ?? 0};
  }

  function contactShape(rect) {
    return {...center(rect),halfX:rect.width/2,halfY:rect.height/2,angle:rect.angle ?? 0};
  }

  function station(kind,anchor,{storage,overlaps = window.NomadTableContact?.overlaps} = {}) {
    if (!kinds.has(kind) || ![anchor?.x,anchor?.y].every(Number.isFinite)) throw new RangeError('Invalid station anchor');
    if (typeof overlaps !== 'function') throw new TypeError('Station clearance requires the table contact test');
    try { storage ??= window.localStorage; } catch {}
    const key = keyPrefix + kind;
    let saved = true;
    let stock;
    const model = window.NomadTableMapPose.create(anchor,{
      getItem() {
        const raw=storage?.getItem(key);
        if (kind==='wood' && raw) {
          const value=JSON.parse(raw);
          if (value?.version===1 && [value.x,value.y,value.yaw].every(Number.isFinite)) {
            stock=window.NomadWoodCargo.stock(value);
          }
        }
        return raw;
      },
      setItem(_key,data) {
        const {version,x,y,yaw} = JSON.parse(data);
        saved = false;
        if (!storage) return;
        storage.setItem(key,JSON.stringify({version,x,y,yaw,...stock}));
        saved = true;
      },
    });

    function hit(screen,camera,rect,pose = model.pose) {
      const point = camera.toWorld(screen,rect.elevation);
      return model.hit(point,rect,pose);
    }

    function cardPose(pocket,pose = model.pose) {
      const rect = model.support(pocket,pose);
      return {...center(rect),angle:rect.angle,elevation:rect.cardElevation ?? rect.elevation,
        scale:rect.width/190,exit:rect.height};
    }

    // A station with a card on its current body cannot be picked up. At a
    // candidate pose, check the same contact shape against other scene bodies.
    function clear({surfaces,cards,obstacles = [],pose = model.pose}) {
      return surfaces.map(rect => contactShape(model.support(rect,pose)))
        .every(surface => !cards.some(card => overlaps(card,surface))
          && !obstacles.some(rect => overlaps(surface,contactShape(rect))));
    }

    function commit(pose) {
      if (![pose?.x,pose?.y,pose?.yaw].every(Number.isFinite)) return undefined;
      const previous=model.pose;
      if (kind==='wood') stock=window.NomadWoodCargo.stock({...stock,...pose}) ?? stock;
      model.update({x:pose.x,y:pose.y,yaw:pose.yaw});
      // Opposite successive cuts can restore the centre while changing both extents.
      if (stock && previous===model.pose) {
        saved=false;
        try {
          const {x,y,yaw}=model.pose;
          storage?.setItem(key,JSON.stringify({version:1,x,y,yaw,...stock}));
          saved=Boolean(storage);
        } catch {}
      }
      return {saved};
    }

    return {
      get pose() { return stock ? {...model.pose,...stock} : model.pose; },
      point: model.fromBase, local: model.toBase, around: model.around,
      support: model.support, bounds: model.bounds,
      offset:(vector,pose = model.pose) => rotate(vector,pose.yaw),
      inverseOffset:(vector,pose = model.pose) => rotate(vector,-pose.yaw),
      hit, cardPose, clear, commit,
    };
  }

  window.NomadTableStationPose = {station,pointOnRect,center};
})();
