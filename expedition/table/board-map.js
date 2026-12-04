'use strict';

(() => {
  const layout = window.NomadMapLayout;
  const atlas = window.NOMAD_PLANT_RANGES;
  const locale = window.NomadLocale;
  const layerKeys = ['native', 'introduced'];
  const inks = {
    native: {fill:'#78a4858c', stroke:'#416b53', hatch:'#31564092'},
    introduced: {fill:'#d7a26188', stroke:'#875a42', hatch:'#8b573d85'},
  };
  const paths = new Map();
  const printURL = new URL('board-map-print.webp', document.currentScript.src).href;
  const overviewWidth = 720;
  const detailWidth = 2048;

  function markHatch(context, {hatch}, mirror) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 10;
    const brush = tile.getContext('2d');
    brush.strokeStyle = hatch;
    brush.lineWidth = 1.15;
    brush.beginPath();
    for (const x of [-10, 0, 10]) {
      brush.moveTo(x, 10);
      brush.lineTo(x + 10, 0);
      if (mirror) {
        brush.moveTo(x, 0);
        brush.lineTo(x + 10, 10);
      }
    }
    brush.stroke();
    return context.createPattern(tile, 'repeat');
  }

  function mount(element, {onAmed, onUpdate} = {}) {
    const {x, y, width, height, bottom, elevation, stockInset, printWidth, printHeight, originX, originY, xScale, yScale, frame, amed} = layout;
    const point = {x:originX + amed.x * xScale, y:originY + amed.y * yScale};
    const worldX = width / printWidth;
    const worldY = height / printHeight;
    const amedWorld = {x:x + width * point.x / printWidth, y:y + height * point.y / printHeight};
    element.dataset.detail = 'false';
    element.dataset.tiles = '0';
    Object.assign(element.style, {left:`${x}px`, top:`${y}px`, width:`${width}px`, height:`${height}px`,
      transform:`translateZ(${elevation}px)`});
    element.style.setProperty('--map-stock-depth', `${elevation - bottom}px`);
    element.style.setProperty('--map-stock-inset', `${stockInset}px`);

    const edges = document.createElement('div');
    edges.className = 'board-map-edges';
    edges.setAttribute('aria-hidden', 'true');
    for (const side of ['top','right','bottom','left']) {
      const edge = document.createElement('span');
      edge.className = `board-map-edge-${side}`;
      edges.append(edge);
    }

    const print = new Image();
    print.src = printURL;
    print.alt = '';
    print.className = 'board-map-print';
    const lettering = createLettering(layout);
    const ink = document.createElement('canvas');
    ink.className = 'board-map-detail';
    ink.setAttribute('aria-hidden', 'true');
    ink.width = overviewWidth;
    ink.height = Math.round(overviewWidth * printHeight / printWidth);
    const closeInk = document.createElement('canvas');
    closeInk.className = 'board-map-detail';
    closeInk.setAttribute('aria-hidden', 'true');
    closeInk.width = detailWidth;
    closeInk.height = Math.round(detailWidth * printHeight / printWidth);
    closeInk.hidden = true;
    const tiles = window.NomadMapTiles.create(layout, onUpdate);
    const pin = document.createElement('button');
    pin.className = 'board-map-pin';
    pin.type = 'button';
    pin.hidden = true;
    pin.dataset.boardInteractive = '';
    pin.style.left = `${point.x / printWidth * 100}%`;
    pin.style.top = `${point.y / printHeight * 100}%`;
    pin.setAttribute('aria-label', locale.t('map.amedAction'));
    pin.addEventListener('click', onAmed);
    const note = createAmedMark(worldX, worldY);
    note.canvas.style.left = pin.style.left;
    note.canvas.style.top = pin.style.top;
    note.canvas.hidden = true;
    element.replaceChildren(edges, print, tiles.element, ink, closeInk, lettering.canvas, note.canvas, pin);
    const patterns = Object.fromEntries(layerKeys.map(layer => [layer, markHatch(closeInk.getContext('2d'), inks[layer], layer === 'native')]));
    const layers = {native:true, introduced:true};
    let article;
    let detailed = false;
    let dirtyOverview = true;
    let dirtyClose = true;
    let revision = 0;
    let overviewRevision = 0;
    let closeRevision = 0;
    let blend = 0;
    let wantsTiles = false;
    let noteScale = 1;

    function draw(ink, detailed) {
      const context = ink.getContext('2d');
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, ink.width, ink.height);
      const scale = ink.width / printWidth;
      context.setTransform(scale, 0, 0, ink.height / printHeight, 0, 0);
      context.save();
      context.beginPath();
      context.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
      context.clip();

      const shown = [];
      for (const layer of layerKeys) {
        if (!layers[layer]) continue;
        const codes = atlas?.species[article?.id]?.layers?.[layer] ?? [];
        if (!codes.length) continue;
        shown.push(layer);
        const region = new Path2D();
        const matrix = new DOMMatrix([xScale, 0, 0, yScale, originX, originY]);
        for (const code of codes) {
          if (!atlas.areas[code]) continue;
          if (!paths.has(code)) paths.set(code, new Path2D(atlas.areas[code]));
          region.addPath(paths.get(code), matrix);
        }
        context.fillStyle = detailed ? inks[layer].fill : layer === 'native' ? '#407650b2' : '#b06a30b2';
        context.fill(region, 'evenodd');
        if (!detailed) continue;
        // Hatch in print space, so it does not change with the camera.
        const pattern = patterns[layer];
        pattern.setTransform(new DOMMatrix([.25, 0, 0, .25, 0, 0]));
        context.fillStyle = pattern;
        context.fill(region, 'evenodd');
        context.strokeStyle = inks[layer].stroke;
        context.lineWidth = .14;
        context.stroke(region);
      }

      if (detailed && atlas?.bali) {
        const coast = new Path2D();
        coast.addPath(new Path2D(atlas.bali), new DOMMatrix([xScale, 0, 0, yScale, originX, originY]));
        context.strokeStyle = '#7a3d3078';
        context.lineWidth = .12;
        context.stroke(coast);
      }
      context.restore();
      element.dataset.range = shown.join(' ');
    }

    function updateInk() {
      let changed = false;
      if (blend < 1 && dirtyOverview) {
        draw(ink, false);
        overviewRevision += 1;
        dirtyOverview = false;
        changed = true;
      }
      if (blend > 0 && dirtyClose) {
        draw(closeInk, true);
        closeRevision += 1;
        dirtyClose = false;
        changed = true;
      }
      if (changed) {
        element.dataset.inkRevision = String(++revision);
        onUpdate?.();
      }
    }

    function setZoom(zoom) {
      const progress = Math.min(1, Math.max(0, (zoom - .38) / .22));
      const opacity = progress * progress * (3 - 2 * progress);
      if (opacity !== blend) {
        blend = opacity;
        ink.hidden = blend === 1;
        closeInk.hidden = blend === 0;
        ink.style.opacity = String(1 - blend);
        closeInk.style.opacity = String(blend);
        element.dataset.rangeBlend = String(blend);
        updateInk();
      }
      const close = zoom >= (wantsTiles ? .94 : 1.02);
      if (close !== wantsTiles) {
        wantsTiles = close;
        if (!close) tiles.update();
      }
      const next = zoom >= (detailed ? .39 : .43);
      if (next) {
        const scale = Math.min(1, .91 / zoom);
        if (scale !== noteScale) {
          noteScale = scale;
          note.canvas.style.transform = `translate(${note.x}px, ${note.y}px) scale(${scale})`;
          pin.style.transform = `translate(-44%, -43%) scale(${Math.min(1, .75 / zoom)})`;
        }
      }
      if (next === detailed) return false;
      detailed = next;
      element.dataset.detail = String(detailed);
      pin.hidden = !detailed;
      note.canvas.hidden = !detailed;
      return true;
    }

    const hasRange = id => layerKeys.some(layer => atlas?.species[id]?.layers?.[layer]?.length > 0);

    element.dataset.mapLanguage = locale.current().primary;
    element.setAttribute('aria-label', locale.t('map.world'));
    updateInk();

    return {
      print, ink, closeInk, lettering, tiles, note, amedWorld, setZoom, hasRange,
      get detailed() { return detailed; },
      get wantsTiles() { return wantsTiles; },
      get noteScale() { return noteScale; },
      get overviewRevision() { return overviewRevision; },
      get closeRevision() { return closeRevision; },
      get blend() { return blend; },
      select(next) {
        if (article?.id === next?.id) return;
        article = next;
        const name = locale.name(article)?.name;
        element.setAttribute('aria-label', name && hasRange(article.id)
          ? locale.t('map.speciesRange', {name}) : locale.t('map.world'));
        dirtyOverview = dirtyClose = true;
        updateInk();
      },
      setLayer(layer, visible) {
        if (layers[layer] === visible) return;
        layers[layer] = visible;
        dirtyOverview = dirtyClose = true;
        updateInk();
      },
    };
  }

  function createLettering({printWidth, printHeight, originX, originY, xScale, yScale, frame}) {
    const canvas = document.createElement('canvas');
    const patches = [];
    canvas.className = 'board-map-lettering';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = 2048;
    canvas.height = Math.round(canvas.width * printHeight / printWidth);
    const context = canvas.getContext('2d');
    context.scale(canvas.width / printWidth, canvas.height / printHeight);

    context.fillStyle = 'rgba(80, 75, 60, .68)';
    context.strokeStyle = 'rgba(90, 84, 68, .44)';
    context.lineWidth = .22;
    context.font = '400 4.75px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'bottom';
    context.beginPath();
    for (let longitude = -150; longitude <= 150; longitude += 30) {
      const x = originX + longitude * xScale;
      const sign = longitude < 0 ? '−' : longitude > 0 ? '+' : '';
      context.fillText(`${sign}${Math.abs(longitude)}°`, x, frame.top - 1.2);
      patches.push([x-8, 1.25, x+8, frame.top+.72]);
      context.moveTo(x, frame.top - .74);
      context.lineTo(x, frame.top + .55);
    }
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    for (let latitude = -60; latitude <= 60; latitude += 30) {
      const y = originY - latitude * yScale;
      const sign = latitude < 0 ? '−' : latitude > 0 ? '+' : '';
      context.fillText(`${sign}${Math.abs(latitude)}°`, frame.left - 1.4, y, frame.left - 3.3);
      patches.push([1.5, y-3.5, frame.left+1, y+3.5]);
      context.moveTo(frame.left - .93, y);
      context.lineTo(frame.left + .55, y);
    }
    context.stroke();

    context.fillStyle = 'rgba(66, 66, 66, .72)';
    context.textAlign = 'center';
    const oceans = [
      ['pacific', -125, 6, 62], ['atlantic', -46, 27, 53], ['indian', 75, -34, 62],
      ['arctic', 100, 84, 70], ['southern', 6, -63, 64],
    ];
    for (const [ocean, longitude, latitude, width] of oceans) {
      const x = originX + longitude * xScale;
      const y = originY - latitude * yScale;
      context.font = `italic ${ocean === 'arctic' ? 6.5 : 7.1}px Georgia, serif`;
      context.fillText(locale.t(`map.ocean.${ocean}`), x, y, width);
      patches.push([x-width/2-2, Math.max(frame.top+.55, y-7), x+width/2+2, y+7]);
    }
    return {canvas, patches};
  }

  function createAmedMark(worldX, worldY) {
    const x = -1.2, y = -1.2, width = 2.4, height = 2.4;
    const pixelsPerUnit = 28;
    const canvas = document.createElement('canvas');
    canvas.className = 'board-map-note';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = width * pixelsPerUnit;
    canvas.height = height * pixelsPerUnit;
    const context = canvas.getContext('2d');
    context.setTransform(pixelsPerUnit, 0, 0, pixelsPerUnit, -x * pixelsPerUnit, -y * pixelsPerUnit);
    context.beginPath();
    context.arc(0, 0, .81, 0, Math.PI * 2);
    context.fillStyle = '#94422e';
    context.fill();
    context.strokeStyle = '#f3e9c7';
    context.lineWidth = .22;
    context.stroke();
    Object.assign(canvas.style, {width:`${width * worldX}px`, height:`${height * worldY}px`,
      transform:`translate(${x * worldX}px, ${y * worldY}px)`,
      transformOrigin:`${-x * worldX}px ${-y * worldY}px`});
    return {canvas, x:x * worldX, y:y * worldY, width:width * worldX, height:height * worldY};
  }

  window.NomadTableMap = {mount};
})();
