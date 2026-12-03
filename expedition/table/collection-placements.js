'use strict';

(() => {
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isPoint = value => Array.isArray(value) && value.length === 4 && value.every(Number.isFinite);
  const desk = point => ({kind:'desk', point:[...point]});
  const pocket = (slot, lastPoint) => ({kind:'pocket', slot, lastPoint:[...lastPoint]});
  const reject = reason => ({ok:false, reason});

  function create({storage, positionKey, ids, slotCount = 8}) {
    const validIds = new Set(ids);
    const storageKey = `${positionKey}.placements.v2`;
    const isSlot = slot => Number.isInteger(slot) && slot >= 0 && slot < slotCount;
    const isParkSource = source => source === 'held-release' || source === 'accessible-action';
    let memoryOnly = false;
    try { if (storage === undefined) storage = window.localStorage; }
    catch { memoryOnly = true; }

    function read(key) {
      try { return JSON.parse(storage?.getItem(key) ?? 'null'); }
      catch { return null; }
    }

    function readVersioned() {
      const saved = read(storageKey);
      if (saved?.version !== 2 || !isRecord(saved.placements)) return null;
      const placements = new Map();
      const occupied = new Set();
      for (const [id, placement] of Object.entries(saved.placements)) {
        if (!validIds.has(id)) continue;
        if (placement?.kind === 'desk' && isPoint(placement.point)) {
          placements.set(id, desk(placement.point));
        } else if (placement?.kind === 'pocket' && isPoint(placement.lastPoint)) {
          if (isSlot(placement.slot) && !occupied.has(placement.slot)) {
            occupied.add(placement.slot);
            placements.set(id, pocket(placement.slot, placement.lastPoint));
          } else {
            placements.set(id, desk(placement.lastPoint));
          }
        }
      }
      return placements;
    }

    function migrate() {
      const legacy = read(positionKey);
      return new Map(Object.entries(isRecord(legacy) ? legacy : {})
        .filter(([id, point]) => validIds.has(id) && isPoint(point))
        .map(([id, point]) => [id, desk(point)]));
    }

    function write(placements) {
      state = placements;
      if (memoryOnly) return;
      try { storage?.setItem(storageKey, JSON.stringify({version:2, placements:Object.fromEntries(state)})); }
      catch { memoryOnly = true; }
    }

    let state = readVersioned();
    if (!state) write(migrate());

    function readLatest() {
      // Observe a storage update before a commit so a stale table save cannot
      // recreate a card that has just moved into a pocket in a different tab.
      if (!memoryOnly) state = readVersioned() ?? state;
      return state;
    }

    function snapshot() {
      const positions = [];
      const pockets = Array(slotCount).fill(null);
      for (const [id, placement] of state) {
        if (placement.kind === 'pocket') pockets[placement.slot] = id;
        else positions.push([id, [...placement.point]]);
      }
      return {desk:Object.fromEntries(positions), pockets};
    }

    function location(id) {
      const placement = state.get(id);
      if (!placement) return null;
      return placement.kind === 'pocket' ? pocket(placement.slot, placement.lastPoint) : desk(placement.point);
    }

    function syncDesk(entries) {
      const current = readLatest();
      const next = new Map(current);
      let changed = false;
      for (const [id, point] of Object.entries(entries)) {
        if (!validIds.has(id) || !isPoint(point)) continue;
        const saved = current.get(id);
        if (saved?.kind === 'pocket' || saved?.point.every((value, index) => value === point[index])) continue;
        next.set(id, desk(point));
        changed = true;
      }
      if (changed) write(next);
      return changed;
    }

    function checkDesk(placements, id, slot, articleOpen) {
      if (!validIds.has(id)) return reject('unknown-card');
      if (placements.get(id)?.kind !== 'desk') return reject('not-on-desk');
      if (articleOpen) return reject('article-open');
      if (!isSlot(slot)) return reject('invalid-slot');
      for (const placement of placements.values()) {
        if (placement.kind === 'pocket' && placement.slot === slot) return reject('occupied-slot');
      }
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
      const previous = isPoint(lastPoint) ? lastPoint : current.get(id).point;
      const next = new Map(current);
      next.set(id,pocket(slot,previous));
      write(next);
      return {ok:true};
    }

    function take(id, point) {
      const current = readLatest();
      if (!validIds.has(id)) return reject('unknown-card');
      if (current.get(id)?.kind !== 'pocket') return reject('not-in-pocket');
      if (!isPoint(point)) return reject('invalid-point');
      const next = new Map(current);
      next.set(id,desk(point));
      write(next);
      return {ok:true, point:[...point]};
    }

    return {snapshot, location, syncDesk, canPark, park, take};
  }

  window.NomadCollectionPlacements = Object.freeze({create});
})();
