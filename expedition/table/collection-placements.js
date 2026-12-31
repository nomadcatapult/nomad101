'use strict';

(() => {
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isPoint = value => Array.isArray(value) && value.length === 4 && [0,1,2,3].every(i => Number.isFinite(value[i]));
  const isPose = pose => isRecord(pose) && [pose.x,pose.y,pose.yaw].every(Number.isFinite);
  const isStationList = list => Array.isArray(list) && list.every(value => typeof value === 'string');
  const samePoint = (a,b) => isPoint(a) && isPoint(b) && a.every((value,index) => value === b[index]);
  const copyPose = ({x,y,yaw}) => ({x,y,yaw});
  const desk = point => ({kind:'desk', point:[...point]});
  const pocket = (slot, lastPoint, userStored = true) => ({kind:'pocket', slot, lastPoint:[...lastPoint], userStored});
  const reject = (reason,id) => id === undefined ? {ok:false, reason} : {ok:false, reason, id};

  function create({storage, positionKey, ids, slotCount = 8, startInDeck = false,
    slotsPerPage = window.NomadCollectionBookLayout?.slotsPerPage ?? 16}) {
    const validIds = new Set(ids);
    const minimumCapacity = Math.max(validIds.size, slotCount);
    const slotsPerSpread = 2 * slotsPerPage;
    const storageKey = `${positionKey}.placements.v4`;
    const fourRowKey = `${positionKey}.placements.v3`;
    const previousKey = `${positionKey}.placements.v2`;
    const isSlot = (slot, capacity) => Number.isInteger(slot) && slot >= 0 && slot < capacity;
    const isParkSource = source => source === 'held-release' || source === 'accessible-action';
    const pendingPlans = new WeakMap();
    let memoryOnly = false;
    try { if (storage === undefined) storage = window.localStorage; }
    catch { memoryOnly = true; }

    function read(key) {
      let text;
      try { text = storage?.getItem(key); }
      catch { memoryOnly = true; return null; }
      try { return JSON.parse(text ?? 'null'); }
      catch { return null; }
    }

    function normalize(saved = {}) {
      const oldSlotsPerPage = 16;
      const slotNumber = slot => saved.version === 3 && Number.isInteger(slot) && slot >= 0
        ? Math.floor(slot / oldSlotsPerPage) * slotsPerPage + slot % oldSlotsPerPage
        : slot;
      const savedSlots = Array.isArray(saved.slots) ? saved.slots : [];
      const lastHome = savedSlots.findLastIndex(id => validIds.has(id));
      // A saved card from a later spread keeps its page even when the new grid
      // could fit the entire catalogue on fewer spreads.
      const capacity = slotNumber(lastHome) < minimumCapacity ? minimumCapacity
        : Math.ceil((slotNumber(lastHome) + 1) / slotsPerSpread) * slotsPerSpread;
      const slots = Array(capacity).fill(null);
      const assigned = new Map();
      const reserve = (id, slot) => {
        assigned.set(id, slot);
        slots[slot] = id;
      };
      for (const [index, id] of savedSlots.entries()) {
        const slot = slotNumber(index);
        if (isSlot(slot, capacity) && validIds.has(id) && !assigned.has(id)) reserve(id, slot);
      }

      const placements = new Map();
      for (const [id, placement] of Object.entries(saved.placements ?? {})) {
        if (!validIds.has(id)) continue;
        if (placement?.kind === 'desk' && isPoint(placement.point)) {
          placements.set(id, desk(placement.point));
        } else if (placement?.kind === 'pocket' && isPoint(placement.lastPoint)) {
          const slot = slotNumber(placement.slot);
          const fixed = assigned.get(id);
          if (isSlot(slot, capacity) && (fixed === slot || fixed === undefined && slots[slot] === null)) {
            reserve(id, slot);
            placements.set(id, pocket(slot, placement.lastPoint, placement.userStored !== false));
          } else {
            placements.set(id, desk(placement.lastPoint));
          }
        }
      }
      // Preserve real v2 pocket locations and old fixed slots before filling
      // holes in the original catalogue order.
      const free = [];
      for (const [slot, id] of slots.entries()) if (id === null) free.push(slot);
      let nextFree = 0;
      for (const id of validIds) if (!assigned.has(id)) reserve(id, free[nextFree++]);
      const mapReturns = Object.fromEntries(Object.entries(isRecord(saved.mapReturns) ? saved.mapReturns : {})
        .filter(([id,anchor]) => validIds.has(id) && isPoint(anchor?.point))
        .map(([id,anchor]) => [id,{point:[...anchor.point],support:anchor.support}]));
      const deckOrder = Array.isArray(saved.deckOrder)
        ? [...new Set(saved.deckOrder)].filter(id => placements.get(id)?.kind === 'pocket')
        : undefined;
      return {placements, slots, assigned, batch:saved.batch, deckOrder,
        mapReturns:Object.keys(mapReturns).length ? mapReturns : undefined};
    }

    function encode(next) {
      return JSON.stringify({version:4, placements:Object.fromEntries(next.placements),
        slots:next.slots, batch:next.batch, mapReturns:next.mapReturns, deckOrder:next.deckOrder});
    }

    // One entry per committed placement transaction, never per animation frame.
    const history = [];
    let changed;
    function trackHistory(listener) {
      changed = listener;
      changed(history.length);
    }

    function remember(next) {
      if (!changed) return;
      const before = encode(state);
      const after = encode(next);
      if (before === after) return;
      if (history.length && history.at(-1).after !== before) history.length = 0;
      history.push({before,after});
      if (history.length > 16) history.shift();
      changed(history.length);
    }

    function rememberSheet(owner,restore) {
      if(!changed)return;
      history.push({owner,restore,after:encode(state)});
      if(history.length>16)history.shift();
      changed(history.length);
    }
    function forgetSheet(owner) {
      for(let i=history.length-1;i>=0;i--)if(history[i].owner===owner)history.splice(i,1);
      changed?.(history.length);
    }
    function undo() {
      if(history.at(-1)?.restore && !history.at(-1).before){
        const move=history.pop();
        move.restore();
        changed(history.length);
        return true;
      }
      const entry = history.at(-1);
      if (!entry || storage.getItem(storageKey) !== entry.after) return false;
      const previous = normalize(JSON.parse(entry.before));
      storage.setItem(storageKey,entry.before);
      state = previous;
      sceneDesk.clear();
      for (const [id,place] of state.placements) {
        if (place.kind === 'desk') sceneDesk.set(id,[...place.point]);
      }
      history.pop();
      entry.restore?.();
      changed(history.length);
      return true;
    }

    function write(next) {
      remember(next);
      state = next;
      if (memoryOnly) return;
      try { storage?.setItem(storageKey, encode(next)); }
      catch { memoryOnly = true; }
    }

    function readVersioned(key, version) {
      const saved = read(key);
      return saved?.version === version && isRecord(saved.placements) ? saved : null;
    }

    function migrate() {
      const saved = readVersioned(fourRowKey, 3) ?? readVersioned(previousKey, 2);
      const next = normalize(saved ?? {});
      if (saved?.version === 3) return next;
      const legacy = read(positionKey);
      for (const [id, point] of Object.entries(isRecord(legacy) ? legacy : {})) {
        if (validIds.has(id) && isPoint(point) && !next.placements.has(id)) next.placements.set(id,desk(point));
      }
      return next;
    }

    const saved = readVersioned(storageKey, 4);
    let state = saved ? normalize(saved) : migrate();
    const newLayout = startInDeck && !state.placements.size && state.deckOrder === undefined && state.batch == null;
    if (newLayout) {
      const deckOrder = state.slots.filter(id => id !== null);
      const placements = new Map(deckOrder.map(id => [id,pocket(state.assigned.get(id),[0,0,0,0],false)]));
      write({...state, placements, deckOrder});
    } else if (!saved) write(state);
    const sceneDesk = new Map([...state.placements].flatMap(([id,place]) =>
      place.kind === 'desk' ? [[id,place.point]] : []));

    function readLatest() {
      // Observe a storage update before a commit so a stale table save cannot
      // recreate a card that has just moved into a pocket in a different tab.
      const updated = !memoryOnly && readVersioned(storageKey, 4);
      if (updated) state = normalize(updated);
      return state;
    }

    function snapshot({includeDeck = true} = {}) {
      const positions = [];
      const pockets = Array(state.slots.length).fill(null);
      const held = includeDeck ? null : new Set(state.deckOrder);
      for (const [id, placement] of state.placements) {
        if (placement.kind === 'pocket') {
          if (!held?.has(id)) pockets[placement.slot] = id;
        } else positions.push([id, [...placement.point]]);
      }
      return {desk:Object.fromEntries(positions), pockets, slots:[...state.slots]};
    }

    const slotFor = id => state.assigned.get(id) ?? null;

    function location(id) {
      const placement = state.placements.get(id);
      if (!placement) return null;
      return placement.kind === 'pocket' ? pocket(placement.slot, placement.lastPoint, placement.userStored) : desk(placement.point);
    }

    function syncDesk(entries,restoreFor) {
      const current = readLatest();
      const next = new Map(current.placements);
      let changed = false, inverse;
      for (const [id, point] of Object.entries(entries)) {
        if (!validIds.has(id) || !isPoint(point)) continue;
        const previous = current.placements.get(id);
        if (previous?.kind === 'pocket' || samePoint(point,sceneDesk.get(id))) continue;
        if (samePoint(point,previous?.point)) { sceneDesk.set(id,[...point]); continue; }
        // A later interaction in an old tab must not write a stale desk pose
        // over an independently committed map move.
        if (previous && !samePoint(previous.point,sceneDesk.get(id))) continue;
        inverse=!changed && previous ? restoreFor?.(id,previous.point,point) : undefined;
        next.set(id, desk(point));
        sceneDesk.set(id,[...point]);
        changed = true;
      }
      if (changed) {
        write({...current, placements:next});
        if(inverse && history.length)history.at(-1).restore=inverse;
      }
      return changed;
    }

    // Reuse the single versioned card write and its stale-tab protection.
    function moveFamily(id,point,restore) {
      return syncDesk({[id]:point},()=>restore);
    }

    function completeCatalog() {
      const current = readLatest();
      const next = new Map(current.placements);
      for (const [id, slot] of current.assigned) if (!next.has(id)) next.set(id,pocket(slot,[0,0,0,0],false));
      if (next.size === current.placements.size) return false;
      write({...current, placements:next});
      return true;
    }

    function checkDesk(state, id, slot, articleOpen) {
      if (!validIds.has(id)) return reject('unknown-card');
      if (state.placements.get(id)?.kind !== 'desk') return reject('not-on-desk');
      if (articleOpen) return reject('article-open');
      if (!isSlot(slot, state.slots.length)) return reject('invalid-slot');
      if (state.assigned.get(id) !== slot) return reject('wrong-slot');
      return {ok:true};
    }

    function canPark(id, slot, {articleOpen = false} = {}) {
      return checkDesk(state,id,slot,articleOpen);
    }

    function park(id, slot, {source, articleOpen = false, lastPoint} = {}) {
      if (!isParkSource(source)) return reject('not-held-release');
      const current = readLatest();
      const eligibility = checkDesk(current,id,slot,articleOpen);
      if (!eligibility.ok) return eligibility;
      const previous = isPoint(lastPoint) ? lastPoint : current.placements.get(id).point;
      const next = new Map(current.placements);
      next.set(id,pocket(slot,previous));
      write({...current, placements:next});
      sceneDesk.delete(id);
      return {ok:true};
    }

    function take(id, point, {deckTop = false, fromBook = false} = {}) {
      const current = readLatest();
      if (!validIds.has(id)) return reject('unknown-card');
      if (current.placements.get(id)?.kind !== 'pocket') return reject('not-in-pocket');
      if (deckTop && current.deckOrder?.[0] !== id) return reject('stale');
      if (fromBook && current.deckOrder?.includes(id)) return reject('stale');
      if (!isPoint(point)) return reject('invalid-point');
      const next = new Map(current.placements);
      next.set(id,desk(point));
      write({...current, placements:next, deckOrder:current.deckOrder?.filter(card => card !== id)});
      sceneDesk.set(id,[...point]);
      return {ok:true, point:[...point]};
    }

    function initializeDeck() {
      const current = readLatest();
      if (current.deckOrder !== undefined) return false;
      const deckOrder = current.slots.filter(id => {
        const place = current.placements.get(id);
        return place?.kind === 'pocket' && !place.userStored;
      }).slice(0,10);
      write({...current, deckOrder});
      return true;
    }

    function rotateDeck(id) {
      const current = readLatest();
      const order = current.deckOrder;
      if (!order || order.length < 2 || order[0] !== id) return false;
      write({...current, deckOrder:[...order.slice(1),id]});
      return true;
    }

    function returnToDeck(id, lastPoint, {position = 'top'} = {}) {
      if (position !== 'top' && position !== 'bottom') return false;
      return returnGroupToDeck([{id,lastPoint}],position);
    }

    function returnGroupToDeck(entries,position='bottom'){
      const current=readLatest(), next=new Map(current.placements);
      const ids=new Set();
      for(const {id,lastPoint} of entries){
        const slot=current.assigned.get(id);
        if(ids.has(id) || !checkDesk(current,id,slot,false).ok || !isPoint(lastPoint))return false;
        ids.add(id);
        next.set(id,pocket(slot,lastPoint));
      }
      if(!ids.size)return false;
      const order=(current.deckOrder ?? []).filter(id=>!ids.has(id));
      const deckOrder=position==='top' ? [...ids,...order] : [...order,...ids];
      write({...current,placements:next,deckOrder});
      for(const id of ids)sceneDesk.delete(id);
      return true;
    }

    const mapReturn = id => id && state.mapReturns && Object.hasOwn(state.mapReturns,id) ? state.mapReturns[id] : undefined;

    function moveMapCard(id, from, destination, {returning = false, support, canLand}) {
      if (!validIds.has(id) || !isPoint(from) || !isPoint(destination)) return reject('invalid-point',id);
      if (!storage || memoryOnly) return reject('storage',id);
      try {
        const source = storage.getItem(storageKey);
        const record = JSON.parse(source);
        if (record?.version !== 4 || !isRecord(record.placements)) return reject('stale',id);
        const next = normalize(record);
        const current = next.placements.get(id);
        if (current?.kind !== 'desk' || !samePoint(current.point,from)) return reject('stale',id);
        const anchors = next.mapReturns ??= {};
        const anchor = Object.hasOwn(anchors,id) ? anchors[id] : undefined;
        if (returning && !samePoint(anchor?.point,destination)) return reject('stale',id);
        if (!returning && samePoint(from,destination)) return reject('already-there',id);
        if (!canLand(destination,next.placements,anchor?.support)) return reject('occupied',id);
        next.placements.set(id,desk(destination));
        if (returning) delete anchors[id];
        else if (!anchor) anchors[id] = {point:[...from],support};
        if (storage.getItem(storageKey) !== source) return reject('stale',id);
        storage.setItem(storageKey,encode(next));
        remember(next);
        state = next;
        sceneDesk.set(id,[...destination]);
        return {ok:true};
      } catch { return reject('storage',id); }
    }

    function batchSnapshot() {
      if (state.batch == null) return null;
      const entries = state.batch.entries;
      const snapshot = {entries:Array.isArray(entries)
        ? entries.filter(entry => isPoint(entry?.point)).map(({id,slot,point}) => ({id,slot,point:[...point]}))
        : []};
      if (isPose(state.batch.bookPose)) snapshot.bookPose = copyPose(state.batch.bookPose);
      return snapshot;
    }

    // A regular load can repair old reservations. For a batch, examine the
    // original claims first so a repair cannot disguise a conflicting pocket.
    function checkHomes(record, entries) {
      const reservations = new Set();
      for (const id of record.slots) {
        if (id == null) continue;
        if (reservations.has(id)) return reject('slot-conflict',id);
        reservations.add(id);
      }
      for (const {id,slot} of entries) {
        if (record.slots[slot] !== id || state.assigned.get(id) !== slot) return reject('slot-conflict',id);
      }
      for (const [id,place] of Object.entries(record.placements)) {
        if (place?.kind === 'pocket' && (!isSlot(place.slot,record.slots.length) ||
            record.slots[place.slot] !== id || !isPoint(place.lastPoint))) return reject('slot-conflict',id);
      }
      return null;
    }

    function prepareBatch(kind, expectedDesk, bookPose, stationContacts) {
      if ((kind !== 'collect' && kind !== 'restore') || !isRecord(expectedDesk)) return reject('invalid-plan');
      if (memoryOnly || !storage) return reject('storage');
      let source, record;
      try {
        source = storage.getItem(storageKey);
        record = JSON.parse(source);
      } catch { return reject('storage'); }
      if (record?.version !== 4 || !isRecord(record.placements) || !Array.isArray(record.slots)) return reject('stale');
      const onDesk = Object.entries(record.placements).filter(([,place]) => place?.kind === 'desk');
      const entries = [];
      if (kind === 'collect') {
        if (record.batch != null) return reject('restore-pending');
        if (bookPose !== undefined && !isPose(bookPose)) return reject('invalid-plan');
        // UI insertion order matters when two cards have equal elevation.
        for (const [id,point] of Object.entries(expectedDesk)) {
          const current = record.placements[id];
          if (!validIds.has(id) || !isPoint(point) || current?.kind !== 'desk' ||
              !isPoint(current.point) || point.some((n,i) => n !== current.point[i])) return reject('stale',id);
          const stations = stationContacts?.(point);
          entries.push({id,slot:slotFor(id),point:[...point],...(isStationList(stations) && {stations})});
        }
        for (const [id] of onDesk) if (!Object.hasOwn(expectedDesk,id)) return reject('stale',id);
        if (!entries.length) return reject('empty-desk');
      } else {
        if (record.batch == null) return reject('no-snapshot');
        if (!Array.isArray(record.batch.entries) || !record.batch.entries.length) return reject('invalid-snapshot');
        if (record.batch.bookPose !== undefined && !isPose(record.batch.bookPose)) return reject('invalid-snapshot');
        const issued = onDesk[0]?.[0] ?? Object.keys(expectedDesk)[0];
        if (issued !== undefined) return reject('card-on-desk',issued);
        const seen = new Set();
        for (const entry of record.batch.entries) {
          const {id,slot,point,stations} = entry ?? {};
          if (!validIds.has(id) || seen.has(id) || !isPoint(point) || !isSlot(slot,record.slots.length)) {
            return reject('invalid-snapshot',id);
          }
          seen.add(id);
          const current = record.placements[id];
          if (current?.kind !== 'pocket' || current.slot !== slot) return reject('slot-conflict',id);
          if (isStationList(stations) && stationContacts &&
            JSON.stringify(stations) !== JSON.stringify(stationContacts(point))) return reject('book-blocked',id);
          entries.push({id,slot,point:[...point]});
        }
        // The table checks obstacles against the pose in batchSnapshot().
        // A different browser tab may have replaced that whole arrangement.
        if (JSON.stringify(record.batch) !== JSON.stringify(state.batch)) return reject('stale');
      }
      const conflict = checkHomes(record,entries);
      if (conflict) return conflict;
      const next = normalize(record);
      for (const {id,slot,point} of entries) {
        // Reinsertion makes the saved order the DOM order on reload as well.
        next.placements.delete(id);
        next.placements.set(id,kind === 'collect' ? pocket(slot,point) : desk(point));
      }
      next.batch = kind === 'collect' ? {entries} : undefined;
      if (kind === 'restore' && next.deckOrder) {
        const restored = new Set(entries.map(entry => entry.id));
        next.deckOrder = next.deckOrder.filter(id => !restored.has(id));
      }
      if (kind === 'collect' && bookPose !== undefined) next.batch.bookPose = copyPose(bookPose);
      for (const entry of entries) {
        Object.freeze(entry.point);
        Object.freeze(entry);
      }
      const plan = Object.freeze({ok:true,kind,entries:Object.freeze(entries)});
      pendingPlans.set(plan,{source,next});
      return plan;
    }

    function commitBatch(plan) {
      const pending = pendingPlans.get(plan);
      if (!pending) return reject('invalid-plan');
      if (memoryOnly || !storage) return reject('storage');
      const value = encode(pending.next);
      try {
        // Include the snapshot, reservations and map returns in the stale
        // check. Nothing in memory moves until the one durable write succeeds.
        const latest = storage.getItem(storageKey);
        if (latest !== pending.source) {
          if (plan.kind === 'restore') {
            const places = JSON.parse(latest)?.placements;
            const issued = Object.keys(places ?? {}).find(id => places[id]?.kind === 'desk');
            if (issued !== undefined) return reject('card-on-desk',issued);
          }
          return reject('stale');
        }
        storage.setItem(storageKey,value);
      } catch { return reject('storage'); }
      remember(pending.next);
      state = pending.next;
      for (const {id,point} of plan.entries) {
        if (plan.kind === 'collect') sceneDesk.delete(id);
        else sceneDesk.set(id,[...point]);
      }
      pendingPlans.delete(plan);
      return {ok:true};
    }

    return {trackHistory, moveFamily, rememberSheet,forgetSheet,get sheetLast(){return !!history.at(-1)?.restore;},undo, snapshot, location, slotFor, syncDesk, completeCatalog, canPark, park, take, mapReturn, moveMapCard,
      initializeDeck, deckOrder:() => state.deckOrder ?? [], inDeck:id => state.deckOrder?.includes(id) ?? false, rotateDeck, returnToDeck, returnGroupToDeck,
      batchSnapshot, prepareBatch, commitBatch};
  }

  window.NomadCollectionPlacements = Object.freeze({create});
})();
