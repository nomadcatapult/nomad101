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
      // WebGPU copies the rendered dimensions of an HTMLImageElement.
      // Keep the decoded GPU source detached and at its intrinsic size, as
      // for the overview print. Only the fallback DOM copy gets CSS sizing.
      const image = new Image();
      image.src = new URL(`${key}.webp`, directory).href;
      const preview = image.cloneNode(false);
      Object.assign(preview.style, {
        left:`${-100 * gutter / width}%`, top:`${-100 * gutter / height}%`,
        width:`${100 * (width + gutter * 2) / width}%`, height:`${100 * (height + gutter * 2) / height}%`,
      });
      cell.append(preview);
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

    // The projected viewport is a convex quadrilateral in map space. The row
    // and column bounds test its X/Y axes. Check the four remaining axes
    // against the most inward corner of each tile, with a small pan margin.
    function intersects(corners, column, row) {
      if (!corners || (column === columns - 1 && row === rows - 1)) return true;
      const x = layout.x + column * stepX, y = layout.y + row * stepY;
      for (let i=0; i<4; i++) {
        const a=corners[i], b=corners[(i+1)%4];
        const nx=a.y-b.y, ny=b.x-a.x;
        const px=x+(nx>0 ? stepX+12 : -12), py=y+(ny>0 ? stepY+12 : -12);
        if (nx*(px-a.x)+ny*(py-a.y)<0) return false;
      }
      return true;
    }

    function update(footprint) {
      let firstColumn = 0, lastColumn = 0, firstRow = 0, lastRow = 0;
      if (footprint) {
        firstColumn = Math.max(0, Math.floor((footprint.left - layout.x) / stepX));
        lastColumn = Math.min(columns, Math.ceil((footprint.right - layout.x) / stepX));
        firstRow = Math.max(0, Math.floor((footprint.top - layout.y) / stepY));
        lastRow = Math.min(rows, Math.ceil((footprint.bottom - layout.y) / stepY));
      }
      // 8 x 4 tiles. A different tilt may change the visible set even if
      // all four outer row/column indices are unchanged.
      let mask = 0;
      for (let row=firstRow; row<lastRow; row++) {
        for (let column=firstColumn; column<lastColumn; column++) {
          if (intersects(footprint.corners,column,row)) mask |= 1 << (row * columns + column);
        }
      }
      const next = mask + ':' + compact.matches;
      if (windowKey === next) return;
      windowKey = next;
      const wanted = new Map();
      for (let row = firstRow; row < lastRow; row++) {
        for (let column = firstColumn; column < lastColumn; column++) {
          if (mask & (1 << (row * columns + column))) wanted.set(`${column}-${row}`, {column,row});
        }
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
      const cached = !wanted.size || ios ? wanted.size : wanted.size + (compact.matches ? 1 : 2);
      for (const [key, record] of records) {
        if (records.size <= cached) break;
        if (record.active) continue;
        if (ios && !record.ready) {
          record.image.removeAttribute('src');
          record.cell.firstElementChild.removeAttribute('src');
        }
        record.cell.remove();
        records.delete(key);
      }
      updated();
    }

    return {element, records, update, get revision() { return revision; }};
  }

  window.NomadMapTiles = {create};
})();
