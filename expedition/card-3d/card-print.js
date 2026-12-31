/* Shared card print for the table. Classic loading also supports file: and HTML fallback. */
'use strict';

(() => {
  if (globalThis.NomadCardPrint) return;

  const width = 950;
  const height = 1520;
  const art = { x: 44, y: 120, width: 862, height: 953 };
  const levelBounds = { x: .862, y: .031, width: .092, height: .039 };
  const ribbon = { x: art.x, y: 47, width: levelBounds.x * width - art.x - 10, height: 59 };
  const artCorners = [27, 27, 3, 3];
  const identificationTop = art.y + art.height + 36;
  const identificationBottom = 1411;
  const identificationRule = 1429;
  const identificationLeft = art.x + 6;
  const identificationWidth = art.width - 22;
  const normalise = (box) => ({ x: box.x / width, y: box.y / height, width: box.width / width, height: box.height / height });
  const cardArtBounds = normalise(art);
  const cardRibbonBounds = normalise(ribbon);
  let assetBase;
  function bindAssets(base) {
    assetBase ??= base;
  }
  const categories = {
    resource: { label: 'Растения', color: '#4b5c3c' },
    bird: { label: 'Птицы', color: '#416369' },
    animal: { label: 'Животные', color: '#754d56' },
    technology: { label: 'Технологии', color: '#86513b' },
    substance: { label: 'Вещества', color: '#5b5277' },
  };
  function ribbonStyle(category) {
    return typeof category === 'object' && category !== null ? { ...categories.resource, ...category }
      : categories[category] ?? Object.values(categories).find(({ label }) => label.toLowerCase() === String(category).toLowerCase())
      ?? { ...categories.resource, label: category || '' };
  }
  let paperPromise;
  let grainPromise;
  let fontPromise;

  function loadImage(source, signal) {
    if (!source) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const image = new Image();
      function detach() {
        signal?.removeEventListener('abort', cancel);
        image.onload = image.onerror = null;
      }
      function cancel() {
        detach();
        reject(signal.reason);
        image.removeAttribute('src');
      }
      if (signal?.aborted) return cancel();
      signal?.addEventListener('abort', cancel, {once:true});
      image.onload = () => { detach(); resolve(image); };
      image.onerror = () => { detach(); resolve(null); };
      image.src = source;
    });
  }

  function loadStudioStock() {
    paperPromise ??= loadImage(new URL('../../assets/design/card-3d/studio-stock.webp', assetBase).href);
    return paperPromise;
  }

  function loadHeadingFont() {
    if (typeof FontFace === 'undefined') return Promise.resolve(false);
    const fontURL = new URL('../../assets/type/oswald-variable.ttf', assetBase).href;
    fontPromise ??= new FontFace('NomadCardHeading', `url("${fontURL}")`, { weight: '200 700' })
      .load()
      .then((font) => { document.fonts.add(font); return true; })
      .catch(() => false);
    return fontPromise;
  }

  function canvas(scale = 1) {
    const surface = document.createElement('canvas');
    surface.width = Math.round(width * scale);
    surface.height = Math.round(height * scale);
    // Paint offscreen prints without waiting for the scene GPU queue.
    const context = surface.getContext('2d',{willReadFrequently:true});
    context.scale(surface.width / width, surface.height / height);
    return { surface, context };
  }

  function prepareGrain(image, withRelief = true) {
    if (!image) return {};
    const stock = document.createElement('canvas');
    const relief = withRelief ? document.createElement('canvas') : null;
    stock.width = image.naturalWidth; if (relief) relief.width = stock.width;
    stock.height = image.naturalHeight; if (relief) relief.height = stock.height;
    const stockContext = stock.getContext('2d', { willReadFrequently: true });
    const reliefContext = relief?.getContext('2d',{willReadFrequently:true});
    stockContext.drawImage(image, 0, 0);
    let color;
    try {
      color = stockContext.getImageData(0, 0, stock.width, stock.height);
    } catch (error) {
      // file: images can be drawn even when the browser forbids reading their pixels.
      if (error.name !== 'SecurityError') throw error;
      return { stock };
    }
    const mask = reliefContext?.createImageData(stock.width, stock.height);
    for (let pixel = 0; pixel < color.data.length; pixel += 4) {
      // Match the card stock's ivory color while retaining the ImageGen paper fibers.
      const fiber = (color.data[pixel] * .2126 + color.data[pixel + 1] * .7152 + color.data[pixel + 2] * .0722) - 213.25;
      color.data[pixel] = 239 + fiber * 1.21;
      color.data[pixel + 1] = 228 + fiber * 1.21;
      color.data[pixel + 2] = 212 + fiber * 1.21;
      if (!mask) continue;
      const depth = 128 + fiber * 1.98;
      mask.data[pixel] = mask.data[pixel + 1] = mask.data[pixel + 2] = depth;
      mask.data[pixel + 3] = 255;
    }
    stockContext.putImageData(color, 0, 0);
    reliefContext?.putImageData(mask, 0, 0);
    return { stock, relief };
  }

  function drawGrain(ctx, source, fallback) {
    const pattern = source && ctx.createPattern(source, 'repeat');
    pattern?.setTransform(new DOMMatrix().translate(98, -34).rotate(12).scale(.94));
    ctx.fillStyle = pattern || fallback;
    ctx.fillRect(0, 0, width, height);
  }

  function drawCutFibers(ctx, palette) {
    let seed = 81623;
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    ctx.lineCap = 'round';
    for (let index = 0; index < 1150; index += 1) {
      const side = index % 4;
      const across = side < 2;
      const distance = 5 + random() ** 1.7 * 23;
      const along = random();
      const x = across ? along * width : side === 2 ? distance : width - distance;
      const y = across ? side === 0 ? distance : height - distance : along * height;
      const length = 1 + random() ** 2 * 4.7;
      const drift = (random() - .5) * 2.3;
      ctx.strokeStyle = palette[index % palette.length];
      ctx.lineWidth = .45 + random() * .83;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (across ? drift : length / 2), y + (across ? length / 2 : drift),
        x + (across ? drift * .7 : length), y + (across ? length : drift * .7));
      ctx.stroke();
    }
  }

  function strokeFrame(ctx, offset, thickness, color) {
    ctx.beginPath();
    ctx.roundRect(28 + offset, 28 + offset, width - 56, height - 56, 34);
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }

  function drawStock(ctx, grain, quietFrame) {
    drawGrain(ctx, grain, '#f0e9db');
    drawCutFibers(ctx, ['#5e524234', '#8a7e6852', '#fffdf2ae', '#fffdf27a']);
    strokeFrame(ctx, 0, 6, quietFrame ? '#7569580d' : '#7569581b');
    strokeFrame(ctx, 2.1, 3.1, quietFrame ? '#fffdf461' : '#fffdf4c2');
    strokeFrame(ctx, 0, 1.6, quietFrame ? '#5a524642' : '#5a524685');
  }

  function coverPath(ctx) {
    ctx.beginPath();
    ctx.roundRect(art.x, art.y, art.width, art.height, artCorners);
  }

  function drawCover(ctx, image) {
    ctx.save();
    coverPath(ctx);
    ctx.clip();
    if (image) {
      const scale = Math.max(art.width / image.naturalWidth, art.height / image.naturalHeight);
      const imageWidth = image.naturalWidth * scale;
      const imageHeight = image.naturalHeight * scale;
      ctx.drawImage(image, art.x + (art.width - imageWidth) / 2, art.y + (art.height - imageHeight) / 2, imageWidth, imageHeight);
    } else {
      ctx.fillStyle = '#d6cfc2';
      ctx.fillRect(art.x, art.y, art.width, art.height);
    }
    ctx.restore();
    ctx.strokeStyle = '#413d3890';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  function drawRibbon(ctx, category, strongPrint) {
    if (!category.label) return;
    ctx.fillStyle = category.color;
    ctx.beginPath();
    ctx.roundRect(ribbon.x, ribbon.y, ribbon.width, ribbon.height, 8);
    ctx.fill();
    ctx.fillStyle = strongPrint ? '#fffdf0' : '#faf5e9';
    ctx.font = strongPrint ? '760 45px system-ui, sans-serif' : '650 34px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(category.label.toLocaleUpperCase('ru'), ribbon.x + 18, ribbon.y + ribbon.height / 2 + .5, ribbon.width - 36);
  }

  function inkMetrics(ctx, text, size) {
    const metrics = ctx.measureText(text);
    const offset = Math.max(0, metrics.actualBoundingBoxLeft || 0);
    return {
      offset, width: offset + Math.max(metrics.width, metrics.actualBoundingBoxRight || 0),
      ascent: Number.isFinite(metrics.actualBoundingBoxAscent) ? Math.max(0, metrics.actualBoundingBoxAscent) : size * .8,
      descent: Number.isFinite(metrics.actualBoundingBoxDescent) ? Math.max(0, metrics.actualBoundingBoxDescent) : size * .2,
    };
  }

  const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;

  function ellipsised(ctx, text, size) {
    if (inkMetrics(ctx, text, size).width <= identificationWidth) return text;
    const words = text.split(/\s+/u);
    while (words.length > 1) {
      words.pop();
      const candidate = words.join(' ') + '…';
      if (inkMetrics(ctx, candidate, size).width <= identificationWidth) return candidate;
    }
    // A name without any legal break has a fixed physical area on the card.
    const characters = graphemes ? [...graphemes.segment(text)].map(item => item.segment) : [...text];
    let low = 0;
    let high = characters.length;
    while (low + 1 < high) {
      const length = (low + high) >> 1;
      const next = characters.slice(0, length).join('').trimEnd() + '…';
      if (inkMetrics(ctx, next, size).width <= identificationWidth) low = length;
      else high = length;
    }
    return characters.slice(0, low).join('').trimEnd() + '…';
  }

  function textRun(ctx, text, kind, font, size) {
    ctx.font = font;
    return {text, kind, font, ...inkMetrics(ctx, text, size)};
  }

  function titleRuns(ctx, words, family, size, allowTruncation = false) {
    if (!words.length) return [];
    const font = `550 ${size}px ${family}`;
    const run = text => textRun(ctx, text, 'title', font, size);
    const single = run(words.join(' '));
    if (single.width <= identificationWidth) return [single];

    let split;
    let maxWidth = Infinity;
    for (let index = 1; index < words.length; index++) {
      const first = run(words.slice(0, index).join(' '));
      const second = run(words.slice(index).join(' '));
      const candidateWidth = Math.max(first.width, second.width);
      if (candidateWidth <= identificationWidth && candidateWidth < maxWidth) {
        maxWidth = candidateWidth;
        split = [first, second];
      }
    }
    if (split || !allowTruncation) return split;
    if (words.length === 1) return [run(ellipsised(ctx, single.text, size))];

    let separator = 1;
    while (separator < words.length - 1 && run(words.slice(0, separator + 1).join(' ')).width <= identificationWidth) separator++;
    return [run(ellipsised(ctx, words.slice(0, separator).join(' '), size)), run(ellipsised(ctx, words.slice(separator).join(' '), size))];
  }

  function layoutIdentification(ctx, { title, latin, nameLines = [], upright = false }, family) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // The current application languages put one-letter words with their neighbour.
    // Keep these pairs together when choosing physical print lines.
    const words = String(title ?? '').trim().split(/\s+/u).filter(Boolean);
    for (let index = words.length - 2; index >= 0; index--) {
      if (/^\p{L}$/u.test(words[index])) words.splice(index, 2, words[index] + ' ' + words[index + 1]);
    }
    if (words.length > 1 && /^\p{L}$/u.test(words.at(-1))) {
      words.splice(-2, 2, words.at(-2) + ' ' + words.at(-1));
    }
    const labels = nameLines.map(label => String(label ?? '').trim()).filter(Boolean).slice(0, 2);
    const descriptors = [];
    function addDescriptor(text, kind, initial, minimum, fontFor) {
      if (!text) return;
      let size = initial;
      let run = textRun(ctx, text, kind, fontFor(size), size);
      while (run.width > identificationWidth && size > minimum) {
        size -= 1;
        run = textRun(ctx, text, kind, fontFor(size), size);
      }
      if (run.width > identificationWidth) run = textRun(ctx, ellipsised(ctx, text, size), kind, fontFor(size), size);
      descriptors.push(run);
    }
    const scientific = String(latin ?? '').trim();
    addDescriptor(scientific, 'scientific', labels.length ? 47 : 63, 37,
      size => `${upright ? '' : 'italic '}${size}px Georgia, serif`);
    for (const label of labels) addDescriptor(label, 'language', 43, 35, size => `${size}px system-ui, sans-serif`);

    const gap = (run, previous) => previous ? (previous.kind === 'title' && run.kind !== 'title' ? 16 : 10) : 0;
    const occupied = runs => runs.reduce((total, run, i) => total + gap(run, runs[i - 1]) + run.ascent + run.descent, 0);
    const budget = identificationBottom - identificationTop;
    let runs;
    for (let size = 106; size >= 62; size -= 2) {
      const heading = titleRuns(ctx, words, family, size);
      if (!heading) continue;
      const candidate = [...heading, ...descriptors];
      if (occupied(candidate) <= budget) { runs = candidate; break; }
    }
    // If a literal token still exceeds the physical print area, keep the title
    // readable with an ellipsis instead of narrowing the letters horizontally.
    for (let size = 62; !runs && size >= 36; size -= 2) {
      const candidate = [...titleRuns(ctx, words, family, size, true), ...descriptors];
      if (occupied(candidate) <= budget) runs = candidate;
    }
    if (!runs) runs = descriptors;

    let top = identificationTop + Math.max(0, budget - occupied(runs)) * .22;
    return runs.map((run, index) => {
      top += gap(run, runs[index - 1]);
      const bottom = top + run.ascent + run.descent;
      const position = {...run, x:identificationLeft + run.offset, y:top + run.ascent, top, bottom};
      top = bottom;
      return position;
    });
  }

  function drawIdentification(ctx, labels, family, drawNames) {
    if (drawNames) drawNames(ctx, family);
    else drawIdentificationInk(ctx, labels, family);
    ctx.fillStyle = '#6d63558f';
    ctx.fillRect(art.x, identificationRule, art.width, 2);
    ctx.fillStyle = '#fffaf098';
    ctx.fillRect(art.x, identificationRule + 2, art.width, 2);
  }

  function drawIdentificationInk(ctx, labels, family = 'Georgia, serif') {
    const colors = {title:'#302b25', scientific:'#4b443a', language:'#544b3d'};
    ctx.save();
    ctx.resetTransform();
    const runs = layoutIdentification(ctx, labels, family);
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (const run of runs) {
      ctx.font = run.font;
      ctx.fillStyle = colors[run.kind];
      ctx.fillText(run.text, run.x, run.y);
    }
    ctx.restore();
  }

  function drawLevel(ctx, level, strongPrint) {
    const grade = `L ${Number(level) >= 1 ? '1' : '0'}`;
    const x = levelBounds.x * width;
    const y = levelBounds.y * height;
    const w = levelBounds.width * width;
    const h = levelBounds.height * height;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 11);
    ctx.fillStyle = '#7166591c';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#72645094';
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, h - 7, 8);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fffaf0aa';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = strongPrint ? '750 42px system-ui, sans-serif' : '650 33px Georgia, serif';
    if (!strongPrint) {
      ctx.fillStyle = '#fff9efad';
      ctx.fillText(grade, x + w / 2 + 1, y + h / 2 + 2);
    }
    ctx.fillStyle = strongPrint ? '#3d3024' : '#5a4e40';
    ctx.fillText(grade, x + w / 2, y + h / 2 + 1);
  }

  function roughnessCanvas() {
    const { surface, context: ctx } = canvas(.5);
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, width, height);
    const finish = ctx.createLinearGradient(art.x, art.y, art.x + art.width, art.y + art.height);
    finish.addColorStop(0, '#484848');
    finish.addColorStop(1, '#565656');
    ctx.fillStyle = finish;
    coverPath(ctx);
    ctx.fill();
    return surface;
  }

  function reliefCanvas(grain, scale) {
    const { surface, context: ctx } = canvas(scale);
    drawGrain(ctx, grain, '#808080');
    drawCutFibers(ctx, ['#53535350', '#5d5d5d50', '#a5a5a580', '#96969680']);
    strokeFrame(ctx, 0, 8, '#69696980');
    strokeFrame(ctx, 0, 3.6, '#484848b0');
    coverPath(ctx);
    ctx.fillStyle = '#818181';
    ctx.fill();
    return surface;
  }

  function loadCardGrain() {
    grainPromise ??= loadStudioStock().then(image =>
      prepareGrain(image, document.documentElement?.dataset?.tableStartup !== 'flat'));
    return grainPromise;
  }

  // A successful image load alone doesn't guarantee that drawImage painted
  // the JPEG. Reject a no-op before a blank sheet can replace a live print.
  function checkedCover(context, image) {
    if (!image?.naturalWidth || !image.naturalHeight) return false;
    const sample = () => context.getImageData(Math.floor(context.canvas.width / 2)-4,
      Math.floor(context.canvas.height * .39)-4, 8, 8).data;
    let paper;
    try {
      paper = sample();
      drawCover(context, image);
      return sample().some((value, i) => value !== paper[i]);
    } catch (error) {
      if (error.name === 'SecurityError') {
        if (!paper) drawCover(context, image);
        return true;
      }
      if (error.name === 'InvalidStateError') return false;
      throw error;
    }
  }

  async function render({ title, latin, category, categoryLabel, nameLines = [], illustration, alternateArtwork, level = 0, printScale = 1.5, strongPrint = false, requireArtwork = false, signal, drawNames, quietFrame = false }) {
    const [grain, image, oswald] = await Promise.all([loadCardGrain(), loadImage(illustration, signal), loadHeadingFont()]);
    signal?.throwIfAborted();
    const alternate = alternateArtwork && alternateArtwork !== illustration;
    if (requireArtwork && illustration && !image && !alternate) throw new Error('Card artwork could not be loaded');
    const style = ribbonStyle(category);
    const scale = Number.isFinite(printScale) ? Math.min(1.5, Math.max(.125, printScale)) : 1.5;
    const { surface, context } = canvas(scale);
    context.imageSmoothingQuality = 'high';
    drawStock(context, grain.stock, quietFrame);
    drawRibbon(context, categoryLabel ? {...style, label:categoryLabel} : style, strongPrint);
    if (alternate) {
      if (!checkedCover(context, image)) {
        const replacement = await loadImage(alternateArtwork, signal);
        signal?.throwIfAborted();
        if (!checkedCover(context, replacement)) throw new Error('Neither card illustration could be painted');
      }
    } else drawCover(context, image);
    drawIdentification(context, {title, latin, nameLines, upright:category === 'substance'},
      oswald ? 'NomadCardHeading, Georgia, serif' : 'Georgia, serif', drawNames);
    drawLevel(context, level, strongPrint);

    return surface;
  }

  async function masks({compact = false} = {}) {
    let grain = await loadCardGrain();
    // A manual 3D retry after a flat start is the first consumer of relief.
    if (grain.relief === null) {
      grainPromise = loadStudioStock().then(prepareGrain);
      grain = await grainPromise;
    }
    return {roughness: roughnessCanvas(), relief: reliefCanvas(grain.relief, compact ? .5 : 1)};
  }

  globalThis.NomadCardPrint = Object.freeze({
    ribbonColor: category => ribbonStyle(category).color,
    bindAssets, render, masks, loadStudioStock, layoutIdentification, drawIdentificationInk, cardArtBounds, cardRibbonBounds, levelBounds,
  });
  if (document.currentScript?.src) bindAssets(document.currentScript.src);
})();
