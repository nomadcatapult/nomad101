'use strict';

(() => {
  const directory = new URL('board-map-tiles/', document.currentScript.src);

  function create(layout, onUpdate) {
    const {columns, rows, width, height, gutter} = layout.tiles;
    const stepX = layout.width / columns;
    const stepY = layout.height / rows;
    const element = document.createElement('div');
    element.className = 'board-map-tiles';
    element.setAttribute('aria-hidden', 'true');
    const records = new Map();
    const compact = matchMedia('(max-width: 660px)');
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let windowKey;
    let revision = 0;

    function updated() {
      element.parentElement.dataset.tiles = String([...records.values()].filter(record => record.active && record.ready).length);
      revision += 1;
      onUpdate?.();
    }

    function load(column, row, key) {
      const cell = document.createElement('div');
      Object.assign(cell.style, {
        left:`${column / columns * 100}%`, top:`${row / rows * 100}%`,
        width:`${100 / columns}%`, height:`${100 / rows}%`,
      });
      const image = new Image();
      Object.assign(image.style, {
        left:`${-100 * gutter / width}%`, top:`${-100 * gutter / height}%`,
        width:`${100 * (width + gutter * 2) / width}%`, height:`${100 * (height + gutter * 2) / height}%`,
      });
      image.src = new URL(`${key}.webp`, directory).href;
      cell.append(image);
      cell.hidden = true;
      element.append(cell);
      const record = {column, row, image, cell, active:true, ready:false};
      image.decode().then(() => {
        if (records.get(key) !== record) return;
        record.ready = true;
        cell.hidden = !record.active;
        if (record.active) updated();
      }).catch(() => {
        if (records.get(key) !== record) return;
        records.delete(key);
        cell.remove();
        // The print remains beneath a missing tile. Retry on a later viewport change.
      });
      return record;
    }

    function update(footprint) {
      let firstColumn = 0, lastColumn = 0, firstRow = 0, lastRow = 0;
      if (footprint) {
        firstColumn = Math.max(0, Math.floor((footprint.left - layout.x) / stepX));
        lastColumn = Math.min(columns, Math.ceil((footprint.right - layout.x) / stepX));
        firstRow = Math.max(0, Math.floor((footprint.top - layout.y) / stepY));
        lastRow = Math.min(rows, Math.ceil((footprint.bottom - layout.y) / stepY));
      }
      const next = `${firstColumn}:${lastColumn}:${firstRow}:${lastRow}:${compact.matches}`;
      if (windowKey === next) return;
      windowKey = next;
      const wanted = new Map();
      for (let row = firstRow; row < lastRow; row++) {
        for (let column = firstColumn; column < lastColumn; column++) wanted.set(`${column}-${row}`, {column,row});
      }
      for (const [key, record] of records) {
        record.active = wanted.has(key);
        record.cell.hidden = !(record.active && record.ready);
      }
      for (const [key, {column,row}] of wanted) {
        const record = records.get(key) || load(column, row, key);
        records.delete(key);
        records.set(key, record);
      }
      // On narrow displays keep one spare tile during pan, and release detailed maps when leaving them.
      const cached = ios ? wanted.size : compact.matches ? wanted.size + Number(wanted.size > 0) : Math.max(8,wanted.size);
      for (const [key, record] of records) {
        if (records.size <= cached) break;
        if (record.active) continue;
        if (ios && !record.ready) record.image.removeAttribute('src');
        record.cell.remove();
        records.delete(key);
      }
      updated();
    }

    return {element, records, update, get revision() { return revision; }};
  }

  window.NomadMapTiles = {create};
})();
