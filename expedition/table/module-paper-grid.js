export const moduleUnit = 34;
export const moduleSeam = 4;

function makeStock(unit) { return Object.freeze([
  // Retain the historical stock for decoding existing sheets and joins.
  [3, 5], [5, 8], [8, 13], [13, 21], [21, 34],
  [4, 5], [8, 8], [8, 10], [10, 12], [10, 16], [12, 13],
]
  .flatMap(([short, long]) => short===long ? [[short,long]] : [[short, long], [long, short]])
  .map(([columns, rows]) => Object.freeze({
    id: `${columns}x${rows}`, columns, rows,
    width: columns * unit - moduleSeam,
    height: rows * unit - moduleSeam,
  }))); }

const compactStock = makeStock(34), legacyStock = makeStock(38);
export const stockFor = unit => unit === 38 ? legacyStock : compactStock;

const sides = ['top', 'down', 'left', 'right'];
const epsilon = .02;
const ranks = { exact: 0, shorter: 1, shared: 2, reserved: 3 };

function axes(rect, side) {
  const horizontal = side === 'left' || side === 'right';
  const start = horizontal ? rect.y : rect.x;
  const end = start + (horizontal ? rect.height : rect.width);
  const near = horizontal ? rect.x : rect.y;
  const far = near + (horizontal ? rect.width : rect.height);
  const reverse = side === 'top' || side === 'left';
  return { start, end, edge: reverse ? -near : far, facing: reverse ? -far : near };
}

function others(anchor, rows) {
  return rows.filter(row => row !== anchor && (anchor.id === undefined || row.id !== anchor.id));
}

function crosses(a, b) {
  return Math.min(a.end, b.end) - Math.max(a.start, b.start) > epsilon;
}

function intersects(a, b) {
  return crosses(axes(a, 'down'), axes(b, 'down')) && crosses(axes(a, 'right'), axes(b, 'right'));
}

function contactLength(edge, facing) {
  const gap = facing.facing - edge.edge;
  if (gap < -epsilon || gap > moduleSeam + epsilon) return 0;
  return Math.max(0, Math.min(edge.end, facing.end) - Math.max(edge.start, facing.start));
}

export function occupiedSides(anchor, rows = []) {
  const neighbors = others(anchor, rows);
  return new Set(sides.filter(side => {
    const edge = axes(anchor.rect, side);
    return neighbors.some(({ rect }) => contactLength(edge, axes(rect, side)) > epsilon);
  }));
}

function atSeam(edge, start, side, { width, height }) {
  const seam = edge + moduleSeam;
  switch (side) {
    case 'top': return { x: start, y: -seam - height, width, height };
    case 'down': return { x: start, y: seam, width, height };
    case 'left': return { x: -seam - width, y: start, width, height };
    case 'right': return { x: seam, y: start, width, height };
  }
}

function supportAt(anchor, side, neighbors) {
  const edge = axes(anchor.rect, side);
  const aligned = neighbors.map(({ rect }) => axes(rect, side))
    .filter(row => Math.abs(row.edge - edge.edge) <= epsilon);
  // Include only the continuous run that contains the chosen leaf's edge.
  const runs = [edge, ...aligned].sort((a, b) => a.start - b.start).reduce((result, row) => {
    const last = result.at(-1);
    if (last && row.start - last.end <= moduleSeam + epsilon) last.end = Math.max(last.end, row.end);
    else result.push({ start: row.start, end: row.end });
    return result;
  }, []);
  return { edge, run: runs.find(run => crosses(run, edge)) };
}

function span(format, side) {
  return side === 'left' || side === 'right' ? format.height : format.width;
}

function reserveInterval(rect, side, start, end, neighbors, unit) {
  // Reserve an actual module along the unsupported part of the new seam.
  const reverse = { top: 'down', down: 'top', left: 'right', right: 'left' }[side];
  const candidate = axes(rect, reverse);
  const adjacent = side === 'left' || side === 'right' ? ['top', 'down'] : ['left', 'right'];
  let best = null;
  let bestContact = epsilon;
  for (const format of stockFor(unit)) {
    if (Math.abs(span(format, side) - (end - start)) > epsilon) continue;
    const reserve = atSeam(candidate.edge, start, reverse, format);
    if (neighbors.some(row => intersects(row.rect, reserve))) continue;
    const contact = adjacent.reduce((length, direction) => {
      const edge = axes(reserve, direction);
      return length + neighbors.reduce((total, row) => total + contactLength(edge, axes(row.rect, direction)), 0);
    }, 0);
    if (contact > bestContact) {
      best = { rect: reserve, format };
      bestContact = contact;
    }
  }
  return best;
}

export function candidates(anchor, side, rows = [], stock, unit = moduleUnit) {
  if (!sides.includes(side)) return [];
  const neighbors = others(anchor, rows);
  const existing = [anchor, ...neighbors];
  const { edge, run } = supportAt(anchor, side, neighbors);
  const choices = [];
  for (const format of stock ?? stockFor(unit)) {
    const size = span(format, side);
    const edgeSize = edge.end - edge.start;
    if (size < edgeSize - epsilon) {
      // A narrow leaf can join along its own full edge at any whole module of the parent.
      for (let start = edge.start; start + size <= edge.end + epsilon; start += unit) {
        const rect = atSeam(edge.edge, start, side, format);
        if (!existing.some(row => intersects(row.rect, rect))) choices.push({ rect, format, fit: 'shorter', reserves: [] });
      }
      continue;
    }
    const starts = new Set([edge.start, edge.end - size, run.start, run.end - size]);
    // Move the seam along the module grid while keeping contact with the anchor.
    for (let offset = unit; offset < size; offset += unit) starts.add(edge.start - offset);
    for (const start of starts) {
      const end = start + size;
      if (start > edge.start + epsilon || end < edge.end - epsilon) continue;
      const rect = atSeam(edge.edge, start, side, format);
      if (existing.some(row => intersects(row.rect, rect))) continue;
      const same = (a, b) => Math.abs(a - b) <= epsilon;
      const reserves = [];
      // An existing interactive spread can have a non-modular outer edge.
      // Align at a corner instead of reserving a fractional module.
      const customEdge = format.soft || Math.abs((edgeSize+moduleSeam)/unit-Math.round((edgeSize+moduleSeam)/unit))>epsilon/unit;
      if (customEdge && !same(start,edge.start) && !same(end,edge.end)) continue;
      if (!customEdge && start < run.start - epsilon) {
        const reserve = reserveInterval(rect, side, start, run.start - moduleSeam, existing, unit);
        if (!reserve) continue;
        reserves.push(reserve);
      }
      if (!customEdge && end > run.end + epsilon) {
        const reserve = reserveInterval(rect, side, run.end + moduleSeam, end, existing, unit);
        if (!reserve) continue;
        reserves.push(reserve);
      }
      let fit = 'shared';
      if (same(start, edge.start) && same(end, edge.end)) fit = 'exact';
      else if (reserves.length) fit = 'reserved';
      choices.push({ rect, format, fit, reserves });
    }
  }
  const midpoint = (edge.start + edge.end) / 2;
  const alignment = choice => {
    if (choice.fit !== 'shorter') return 0;
    const position = axes(choice.rect, side);
    if (Math.abs(position.start - edge.start) <= epsilon) return 0;
    return Math.abs(position.end - edge.end) <= epsilon ? 1 : 2;
  };
  const offset = choice => {
    const position = axes(choice.rect, side);
    return Math.abs((position.start + position.end) / 2 - midpoint);
  };
  return choices.sort((a, b) => ranks[a.fit] - ranks[b.fit] || alignment(a) - alignment(b) || offset(a) - offset(b) ||
    a.rect.width * a.rect.height - b.rect.width * b.rect.height || a.rect.x - b.rect.x || a.rect.y - b.rect.y);
}

// Breadth-first from the cover. A shared edge nearer the cover wins even
// when a leaf was originally pulled from a different branch.
export function moduleParents(rows) {
  const pending=new Map(rows.slice(1).map(row=>[row.id,row]));
  const result=new Map(), queue=[rows[0]];
  for(const anchor of queue) {
    for(const row of pending.values()) {
      const side=sides.find(side=>contactLength(axes(anchor.rect,side),axes(row.rect,side))>epsilon);
      if(!side) continue;
      result.set(row.id,{parent:anchor.id,side});
      pending.delete(row.id);
      queue.push(row);
    }
  }
  return result;
}

export function nearestModuleJoin(rect, anchors, format, available, unit = moduleUnit) {
  let best;
  const capture = unit * .85;
  for (const anchor of anchors) for (const side of sides) {
    const normal = side === 'left' || side === 'right' ? 'x' : 'y';
    for (const {rect:position} of candidates(anchor, side, anchors, [format], unit)) {
      if (Math.abs(rect[normal] - position[normal]) > capture) continue;
      const distance = Math.hypot(rect.x - position.x, rect.y - position.y);
      if (distance > capture || distance >= (best?.distance ?? Infinity)) continue;
      const pose = available({...rect,...position},anchor.rect);
      if (pose) best = {pose,parent:anchor.id,side,distance};
    }
  }
  return best;
}

// A seam is not an opening. Flood only the outside of the joint outline,
// then subtract obstructions from a strip as deep as the leather hit target.
export function outsideRuns(rows, obstacles=[]) {
  const half=moduleSeam/2;
  const axis=(key,size)=>[...new Set(rows.flatMap(({rect:r})=>[r[key]-half,r[key]+r[size]+half]))].sort((a,b)=>a-b);
  const xs=axis('x','width'),ys=axis('y','height');
  for(const a of [xs,ys]) {a.unshift(a[0]-1);a.push(a.at(-1)+1);}
  const index=(x,y)=>y*xs.length+x;
  const outside=new Set(),seen=new Set(),todo=[[0,0]];
  while(todo.length){
    const [i,j]=todo.pop(),k=index(i,j);
    if(i<0||j<0||i>=xs.length-1||j>=ys.length-1||seen.has(k))continue;
    seen.add(k);
    const x=(xs[i]+xs[i+1])/2,y=(ys[j]+ys[j+1])/2;
    if(rows.some(({rect:r})=>x>r.x-half && x<r.x+r.width+half && y>r.y-half && y<r.y+r.height+half))continue;
    outside.add(k);
    todo.push([i-1,j],[i+1,j],[i,j-1],[i,j+1]);
  }
  const runs=[];
  for(const row of rows)for(const side of sides){
    const r=row.rect,v=side==='left'||side==='right',a=v?'y':'x',n=v?'x':'y';
    const span=v?'height':'width',depth=v?'width':'height',sign=side==='left'||side==='top'?-1:1;
    const fixed=r[n]+(sign>0?r[depth]:0),cuts=v?ys:xs;
    const strip=(v?xs:ys).indexOf(fixed+sign*half)-(sign<0?1:0);
    let parts=[];
    for(let i=0;i<cuts.length-1;i++){
      if(!outside.has(v?index(strip,i):index(i,strip)))continue;
      const lo=Math.max(r[a],cuts[i]),hi=Math.min(r[a]+r[span],cuts[i+1]);
      if(hi<=lo)continue;
      if(parts.at(-1)?.[1]===lo)parts.at(-1)[1]=hi;
      else parts.push([lo,hi]);
    }
    for(const box of [...rows.filter(other=>other!==row).map(other=>other.rect),...obstacles]){
      const near=sign>0?box[n]-fixed:fixed-box[n]-box[depth];
      if(near>=49||near+box[depth]<=0)continue;
      parts=parts.flatMap(([l,h])=>[[l,Math.min(h,box[a]-2)],[Math.max(l,box[a]+box[span]+2),h]].filter(([x,y])=>y-x>=48));
    }
    for(const [lo,hi] of parts)if(hi-lo>=48)runs.push({row,side,lo,hi,a,n,fixed,sign,span});
  }
  return runs;
}

export function projectRun(runs,p,previous,scale) {
  let best;
  for(const run of runs){
    const at=Math.min(run.hi-24,Math.max(run.lo+24,p[run.a]));
    const distance=Math.hypot(p[run.a]-at,p[run.n]-run.fixed);
    const score=distance*scale-(run===previous?9:0);
    if(!best||score<best.score)best={run,at,score};
  }
  return best;
}
