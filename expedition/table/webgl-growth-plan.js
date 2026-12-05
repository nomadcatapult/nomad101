const PHI = (1 + Math.sqrt(5)) / 2;
const rootWidth = 244;
const sourceCard = { x: -222, y: 0, width: 201, height: 320 };
const sideLimits = { left: -256, right: 1060 };
const opposite = { right: 'left', left: 'right' };
const continuation = { ru: 'Продолжение', en: 'Continued', id: 'Lanjutan', es: 'Continuación' };

export const leafGrid = 'grid-1';
export const leafFormats = Object.freeze([
  {id:'note',width:220,height:200},
  {id:'compact',width:320,height:200},
  {id:'wide',width:380,height:240},
  {id:'tall',width:240,height:380},
  {id:'square',width:320,height:320},
  {id:'large',width:520,height:320},
].map(format=>Object.freeze(format)));

const portraitFirst=[...leafFormats].sort((a,b)=>a.width*a.height-b.width*b.height || a.width-b.width);

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const bottom = panel => panel.y + panel.height;
const right = panel => panel.x + panel.width;
const integral = size => Math.ceil(size / 2) * 2;

function overlaps(a, b) {
  return a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
}

function chunks(paragraphs) {
  return paragraphs.map((text, paragraph) => ({ paragraph, text: text.trim() })).filter(unit => unit.text);
}

function paragraphsIn(units) {
  const paragraphs = [];
  let group = -1;
  for (const unit of units) {
    if (unit.paragraph === group) paragraphs[paragraphs.length - 1] += unit.text;
    else {
      paragraphs.push(unit.text);
      group = unit.paragraph;
    }
  }
  return paragraphs.map(text => text.trim());
}

function bisect(unit, locale) {
  const segment = granularity => typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter(locale,{granularity}).segment(unit.text),part=>part.segment)
    : granularity === 'sentence' ? [unit.text] : Array.from(unit.text);
  const sentences = segment('sentence');
  if (sentences.length > 1) {
    const cut = Math.ceil(sentences.length / 2);
    return [sentences.slice(0, cut), sentences.slice(cut)].map(part => ({ ...unit, text: part.join('') }));
  }
  const pieces = segment('grapheme');
  if (pieces.length < 2) throw new RangeError('A text atom cannot fit this paper size');
  const middle = Math.ceil(pieces.length / 2);
  const seam = pieces.findIndex((piece, index) => index >= middle && /\s/.test(piece));
  const cut = seam > 0 && seam < pieces.length - 1 ? seam + 1 : middle;
  return [pieces.slice(0, cut), pieces.slice(cut)].map(part => ({ ...unit, text: part.join('') }));
}

function takePage(section, units, width, maximum, part, measure, locale) {
  const heading = part ? { ...section, title: continuation[locale] ?? continuation.ru, artwork: false } : section;
  const layout = entries => ({ ...heading, paragraphs: paragraphsIn(entries) });
  if (measure(layout([]), width) > maximum) throw new RangeError(`The heading of ${section.id} exceeds the sheet`);
  const taken = [];
  for (const unit of units) {
    if (measure(layout([...taken, unit]), width) > maximum) break;
    taken.push(unit);
  }
  if (!taken.length && units.length) {
    return takePage(section, [...bisect(units[0], locale), ...units.slice(1)], width, maximum, part, measure, locale);
  }
  return { spec: layout(taken), rest: units.slice(taken.length) };
}

function attachment(anchor, direction) {
  const width = direction === 'down' ? anchor.width : integral(clamp(anchor.height / PHI, 244, 320));
  return {
    x: direction === 'left' ? anchor.x - width : direction === 'right' ? right(anchor) : anchor.x,
    y: direction === 'down' ? bottom(anchor) : anchor.y,
    width, direction,
  };
}

/** Choose stock before positioning it, so moving an obstacle cannot reflow an article. */
export function planLooseGrowth(sections, measure, locale) {
  const panels=[];
  let stage=0;
  for (const section of sections.slice(1)) {
    let remaining=chunks(section.paragraphs);
    let part=0;
    const side=section.directionHint!=='down';
    const formats=side ? portraitFirst : leafFormats;
    do {
      const heading=part ? {...section,title:continuation[locale] ?? continuation.ru,artwork:false} : section;
      const spec={...heading,paragraphs:paragraphsIn(remaining)};
      const height=format=>format.height-6;
      const full=formats.find(format=>measure(spec,format.width)<=height(format));
      let winner=full && {format:full,spec,rest:[]};
      if (!winner) {
        for (const format of formats) {
          if (measure({...heading,paragraphs:[]},format.width)>=height(format)) continue;
          const page=takePage(section,remaining,format.width,height(format),part,measure,locale);
          const length=page.spec.paragraphs.reduce((total,paragraph)=>total+paragraph.length,0);
          if (!winner || length>winner.length) winner={format,length,...page};
        }
      }
      if (!winner) throw new RangeError(`The heading of ${section.id} exceeds all leaf formats`);
      const {id:format,width,height:stockHeight}=winner.format;
      panels.push({id:`${section.id}-${part+1}`,sourceId:section.id,stage:++stage,format,
        direction:section.directionHint,x:0,y:0,width,height:stockHeight,spec:winner.spec});
      remaining=winner.rest;
      part++;
    } while (remaining.length);
  }
  return {stages:stage,panels};
}

export function planGrowth(sections, measure, locale = 'ru', { root, card = sourceCard, occupied = [] } = {}) {
  if (!Array.isArray(sections) || !sections.length || typeof measure !== 'function') throw new TypeError('Missing paper sections or measurement');
  let lastLevel = 0;
  const identifiers = new Set();
  sections.forEach((section, index) => {
    const validDirection = index ? ['right', 'down', 'left'].includes(section?.directionHint) : section?.directionHint === 'root';
    if (!validDirection || !section.id || identifiers.has(section.id) || typeof section.title !== 'string' || !section.title.trim() ||
        !Number.isInteger(section.stage) || section.stage < lastLevel || (index === 0 && section.stage !== 0) ||
        !Array.isArray(section.paragraphs) || !section.paragraphs.every(paragraph => typeof paragraph === 'string')) {
      throw new TypeError(`Invalid paper section at index ${index}`);
    }
    identifiers.add(section.id);
    lastLevel = section.stage;
  });
  if (root && (!Number.isFinite(root.width) || !Number.isFinite(root.height) || root.width <= 0 || root.height <= 0)) {
    throw new TypeError('Invalid world paper root dimensions');
  }
  const panels = root ? [{ ...root, x: 0, y: 0, stage: 0, direction: 'root', id: `${sections[0].id}-1`,
    sourceId: sections[0].id, spec: sections[0] }] : [];
  const maxRight = root ? Math.max(sideLimits.right, root.width + 500) : sideLimits.right;
  const minLeft = root ? Math.min(sideLimits.left,-350) : sideLimits.left;
  let stage = 0;

  function placeGeometry(anchor, preferred, heightFor, tail) {
    if (!anchor) return { x: 0, y: 0, width: rootWidth, direction: 'root' };
    const direction = panels.length === 1 ? 'right' : panels.length === 2 ? 'down' : preferred === 'down' ? 'right' : preferred;
    const lowest = panels.reduce((best, panel) => bottom(panel) >= bottom(best) ? panel : best);
    const candidates = [];
    function offer(parent, side, flexible = false, narrow = false, snug = false) {
      const geometry = attachment(parent,side);
      if (snug) geometry.snug = true;
      if (narrow) {
        geometry.width = 220;
        if (side === 'left') geometry.x = parent.x - geometry.width;
      }
      if (side === 'down') {
        // Slide the hinge along its lower edge when the source card occupies the middle.
        const overlap = Math.min(68,parent.width*.32);
        const travel = parent.width-overlap;
        for (const shift of [0,-travel/2,travel/2,-travel,travel]) {
          const x = geometry.x+shift;
          const hingeX = (Math.max(x,parent.x)+Math.min(x+geometry.width,parent.x+parent.width))/2;
          candidates.push({...geometry,x,hingeX});
        }
      } else if (flexible) {
        // A narrow shared edge still lets the wing open from paper above the source.
        const height = heightFor(geometry);
        const shared = Math.min(68,height/2,parent.height/2);
        const first = parent.y-height+shared;
        const last = bottom(parent)-shared;
        const ends = narrow || snug ? [card,...panels,...occupied]
          .filter(box => geometry.x < right(box) && right(geometry) > box.x)
          .flatMap(box => [bottom(box)+.1,box.y-height-.1])
          .filter(y => y >= first && y <= last) : [];
        for (const y of new Set([parent.y,(first+parent.y)/2,(last+parent.y)/2,first,last,...ends])) {
          const hingeY = (Math.max(y,parent.y)+Math.min(y+height,bottom(parent)))/2;
          candidates.push({...geometry,y,hingeY});
        }
      } else {
        if (panels.length > 2) {
          geometry.y = Math.max(geometry.y,bottom(card)+16);
          if (bottom(parent)-geometry.y < 50) return;
          geometry.hingeY = geometry.y+Math.min(bottom(parent)-geometry.y,178)/2;
        }
        candidates.push(geometry);
      }
    }
    if (tail) offer(anchor,'down');
    else {
      for (const side of new Set([direction,opposite[direction],'down','right','left'].filter(Boolean))) {
        offer(side === 'down' && direction !== 'down' ? lowest : anchor,side);
      }
      for (const parent of [lowest,...[...panels].reverse()]) {
        if (parent === anchor) continue;
        for (const side of ['down','right','left']) offer(parent,side);
      }
    }
    function fits(geometry, obstacles) {
      const rect = {...geometry,height:heightFor(geometry)};
      return !overlaps(rect,card) && !obstacles.some(panel => overlaps(rect,panel));
    }
    const obstacles = [...panels,...occupied];
    let free = candidates.filter(geometry => fits(geometry,obstacles));
    if (!tail && !free.length) {
      const start = candidates.length;
      for (const parent of [...panels].reverse()) {
        offer(parent,'right',true);
        offer(parent,'left',true);
      }
      free = candidates.slice(start).filter(geometry => fits(geometry,obstacles));
    }
    if (!tail && !free.length && panels[1]?.width === 220) {
      const start = candidates.length;
      for (const parent of [...panels].reverse()) {
        for (const side of ['left','right']) {
          offer(parent,side,true,false,true);
          offer(parent,side,true,true,true);
        }
      }
      free = candidates.slice(start).filter(geometry => fits(geometry,obstacles));
    }
    if (!tail && !free.length && panels.length === 1) {
      // At the first hinge a narrow leaf can use a gap between stations.
      // The same text measurement splits content across leaves when required.
      const start = candidates.length;
      offer(anchor,'left',true,true);
      offer(anchor,'right',true,true);
      free = candidates.slice(start).filter(geometry => fits(geometry,obstacles));
    }
    const nearest = free.find(rect => rect.x >= minLeft && right(rect) <= maxRight) ?? free[0];
    if (tail) return nearest;
    if (nearest) return nearest;
    const possible = candidates.find(geometry => fits(geometry,panels));
    if (possible) return possible;
    // Earlier leaves determine the lowest available edge. The tabletop has no fixed outer border.
    const extension = attachment(lowest,'down');
    if (!overlaps({...extension,height:heightFor(extension)},card)) return extension;
    return {...extension,x: extension.x+extension.width/2 < card.x+card.width/2
      ? Math.min(extension.x,card.x-extension.width) : Math.max(extension.x,right(card))};
  }

  for (const section of root ? sections.slice(1) : sections) {
    let remaining = chunks(section.paragraphs);
    let part = 0;
    if (panels.length) stage++;
    let tail = false;
    do {
      const previous = panels.at(-1);
      const preferred = tail ? 'down' : part ? (previous.direction === 'down' ? 'left' : previous.direction) : section.directionHint;
      const maximum = !previous ? 560 : tail ? 220 : preferred === 'down' ? 386 : 418;
      const pages = new Map();
      const minimumHeights = new Map();
      const pageFor = width => {
        if (!pages.has(width)) pages.set(width,takePage(section,remaining,width,maximum,part,measure,locale));
        return pages.get(width);
      };
      function heightFor(geometry) {
        const target = !previous ? 278 : geometry.direction === 'down'
          ? clamp(previous.height / PHI, 108, tail ? 218 : 245)
          : clamp(previous.height * .86, 182, 334);
        const width = geometry.width;
        if (!minimumHeights.has(width)) minimumHeights.set(width,measure(pageFor(width).spec,width));
        return integral(geometry.snug ? minimumHeights.get(width) : Math.max(Math.min(target,maximum),minimumHeights.get(width)));
      }
      const geometry = placeGeometry(previous,preferred,heightFor,tail);
      if (!geometry) {
        // Keep a wing and its short strip in one step only when the strip adjoins it.
        tail = false;
        stage++;
        continue;
      }
      const page = pageFor(geometry.width);
      const height = heightFor(geometry);
      const panel = { ...geometry, height, stage, id: `${section.id}-${part + 1}`, spec: page.spec, tail, sourceId: section.id };
      if (panels.some(item => overlaps(item, panel)) || overlaps(panel, card)) throw new Error('Paper cells intersect');
      panels.push(panel);
      remaining = page.rest;
      part++;
      if (remaining.length) {
        tail = panels.length === 2 && panel.direction === 'right';
        if (!tail) stage++;
      }
    } while (remaining.length);
  }
  return { stages: stage, panels };
}
