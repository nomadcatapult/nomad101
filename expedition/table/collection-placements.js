'use strict';

(() => {
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isPoint = value => Array.isArray(value) && value.length === 4 && value.every(Number.isFinite);
  const desk = point => ({kind:'desk', point:[...point]});
  const pocket = (slot, lastPoint, userStored = true) => ({kind:'pocket', slot, lastPoint:[...lastPoint], userStored});
  const reject = reason => ({ok:false, reason});

  function create({storage, positionKey, ids, slotCount = 8,
    slotsPerPage = window.NomadCollectionBookLayout?.slotsPerPage ?? 16}) {
    const validIds = new Set(ids);
    const minimumCapacity = Math.max(validIds.size, slotCount);
    const slotsPerSpread = 2 * slotsPerPage;
    const storageKey = `${positionKey}.placements.v4`;
    const fourRowKey = `${positionKey}.placements.v3`;
    const previousKey = `${positionKey}.placements.v2`;
    const isSlot = (slot, capacity) => Number.isInteger(slot) && slot >= 0 && slot < capacity;
    const isParkSource = source => source === 'held-release' || source === 'accessible-action';
    let memoryOnly = false;
    try { if (storage === undefined) storage = window.localStorage; }
    catch { memoryOnly = true; }

    function read(key) {
      try { return JSON.parse(storage?.getItem(key) ?? 'null'); }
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
      return {placements, slots, assigned};
    }

    function write(next) {
      state = next;
      if (memoryOnly) return;
      try { storage?.setItem(storageKey, JSON.stringify({version:4,
        placements:Object.fromEntries(state.placements), slots:state.slots})); }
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
    if (!saved) write(state);

    function readLatest() {
      // Observe a storage update before a commit so a stale table save cannot
      // recreate a card that has just moved into a pocket in a different tab.
      const updated = !memoryOnly && readVersioned(storageKey, 4);
      if (updated) state = normalize(updated);
      return state;
    }

    function snapshot() {
      const positions = [];
      const pockets = Array(state.slots.length).fill(null);
      for (const [id, placement] of state.placements) {
        if (placement.kind === 'pocket') pockets[placement.slot] = id;
        else positions.push([id, [...placement.point]]);
      }
      return {desk:Object.fromEntries(positions), pockets, slots:[...state.slots]};
    }

    const slotFor = id => state.assigned.get(id) ?? null;

    function location(id) {
      const placement = state.placements.get(id);
      if (!placement) return null;
      return placement.kind === 'pocket' ? pocket(placement.slot, placement.lastPoint, placement.userStored) : desk(placement.point);
    }

    function syncDesk(entries) {
      const current = readLatest();
      const next = new Map(current.placements);
      let changed = false;
      for (const [id, point] of Object.entries(entries)) {
        if (!validIds.has(id) || !isPoint(point)) continue;
        const previous = current.placements.get(id);
        if (previous?.kind === 'pocket' || previous?.point.every((value, index) => value === point[index])) continue;
        next.set(id, desk(point));
        changed = true;
      }
      if (changed) write({...current, placements:next});
      return changed;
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
      return {ok:true};
    }

    function take(id, point) {
      const current = readLatest();
      if (!validIds.has(id)) return reject('unknown-card');
      if (current.placements.get(id)?.kind !== 'pocket') return reject('not-in-pocket');
      if (!isPoint(point)) return reject('invalid-point');
      const next = new Map(current.placements);
      next.set(id,desk(point));
      write({...current, placements:next});
      return {ok:true, point:[...point]};
    }

    return {snapshot, location, slotFor, syncDesk, completeCatalog, canPark, park, take};
  }

  window.NomadCollectionPlacements = Object.freeze({create});
})();
