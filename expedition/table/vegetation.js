'use strict';

(() => {
  const halfWidth = 95;
  const halfHeight = 152;
  const neighborGap = 106;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const grassRadius = 24;
  const palmRadius = 44;

  function squared(x, y) {
    return x * x + y * y;
  }

  function seed(value) {
    let result = 2166136261;
    for (let index = 0; index < value.length; index++) {
      result = Math.imul(result ^ value.charCodeAt(index), 16777619);
    }
    return (result >>> 0) / 4294967296;
  }

  function footprint(card) {
    const angle = (card.angle || 0) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      id: card.id, kind: card.kind, vegetationKind: card.vegetationKind,
      x: card.x, y: card.y, cos, sin,
      width: halfWidth * Math.abs(cos) + halfHeight * Math.abs(sin),
      height: halfWidth * Math.abs(sin) + halfHeight * Math.abs(cos)
    };
  }

  function edgeDistanceSquared(card, x, y) {
    const dx = x - card.x;
    const dy = y - card.y;
    const horizontal = Math.max(0, Math.abs(dx * card.cos + dy * card.sin) - halfWidth);
    const vertical = Math.max(0, Math.abs(dy * card.cos - dx * card.sin) - halfHeight);
    return squared(horizontal, vertical);
  }

  function areNeighbors(a, b) {
    const horizontal = Math.max(0, Math.abs(a.x - b.x) - a.width - b.width);
    const vertical = Math.max(0, Math.abs(a.y - b.y) - a.height - b.height);
    return squared(horizontal, vertical) <= neighborGap * neighborGap;
  }

  function clusters(plants) {
    const unvisited = new Set(plants);
    const result = [];
    for (const start of unvisited) {
      const group = [start];
      unvisited.delete(start);
      for (const plant of group) {
        for (const candidate of unvisited) {
          if (areNeighbors(plant, candidate)) {
            group.push(candidate);
            unvisited.delete(candidate);
          }
        }
      }
      if (group.length >= 2) result.push(group);
    }
    return result;
  }

  function freeAt(point, recipe, cards, occupied) {
    const { x, y } = point;
    const { anchor, radius } = recipe;
    if (edgeDistanceSquared(anchor, x, y) > (radius + 78) ** 2) return false;
    for (const card of cards) {
      if (Math.abs(card.x - x) > card.width + radius || Math.abs(card.y - y) > card.height + radius) continue;
      if (edgeDistanceSquared(card, x, y) < radius * radius) return false;
    }
    return occupied.every(other => squared(x - other.x, y - other.y) >= (radius + other.radius + 6) ** 2);
  }

  function offsetsFor(key, radius) {
    const bearing = seed(`${key}/bearing`) * Math.PI * 2;
    return Array.from({ length: 36 }, (_, attempt) => {
      const angle = bearing + attempt * goldenAngle;
      const along = Math.cos(angle);
      const across = Math.sin(angle);
      const margin = radius + 7 + seed(`${key}/${attempt}`) * 37;
      const reach = Math.min((halfWidth + margin) / Math.abs(along), (halfHeight + margin) / Math.abs(across));
      return [along * reach, across * reach];
    });
  }

  function scatteredPoint(offsets, recipe, cards, occupied) {
    const { anchor, radius } = recipe;
    for (const [localX, localY] of offsets) {
      const point = {
        x: anchor.x + localX * anchor.cos - localY * anchor.sin,
        y: anchor.y + localY * anchor.cos + localX * anchor.sin,
        radius
      };
      if (freeAt(point, recipe, cards, occupied)) return point;
    }
    return undefined;
  }

  function createPiece(key, recipe, point) {
    const node = document.createElement('span');
    node.className = `vegetation-piece vegetation-${recipe.type}`;
    node.dataset.vegetation = recipe.type;
    node.dataset.plant = recipe.anchor.id;
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
    node.style.setProperty('--variation', String(seed(`${key}/tone`)));
    node.style.setProperty('--turn', `${(seed(`${key}/turn`) - 0.5) * 22}deg`);
    const facets = recipe.type === 'palm' ? 7 : 5;
    for (let index = 0; index < facets; index++) node.append(document.createElement('i'));
    return node;
  }

  function mount(host) {
    host.classList.add('table-vegetation');
    host.setAttribute('aria-hidden', 'true');
    const pieces = new Map();
    const offsets = new Map();
    const tried = new Map();
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let fadingLayer;
    let previous;
    let layout3D = [];

    function retire(node) {
      if (!host.isConnected || motion.matches || host.closest('.has-webgl-plants')) {
        node.remove();
        return false;
      }
      const {transform, opacity} = getComputedStyle(node);
      if (Number(opacity) < .015) {
        node.remove();
        return false;
      }
      if (!fadingLayer) {
        fadingLayer = document.createElement('span');
        fadingLayer.className = 'table-vegetation vegetation-fading-layer';
        fadingLayer.setAttribute('aria-hidden', 'true');
        host.after(fadingLayer);
      }
      node.style.setProperty('--vegetation-from-transform', transform);
      node.style.setProperty('--vegetation-from-opacity', opacity);
      node.classList.add('vegetation-fading');
      fadingLayer.append(node);
      // Keep outgoing pieces out of the live placement and UI obstacle list.
      const cleanup = () => node.remove();
      node.addEventListener('animationend', event => {
        if (event.animationName === 'vegetation-sink') cleanup();
      }, {once: true});
      setTimeout(cleanup, 260);
      return true;
    }

    function update(cards) {
      const layout = cards.map(({ id, x, y, angle, kind, vegetationKind }) => [id, x, y, angle, kind, vegetationKind]);
      const signature = JSON.stringify(layout);
      if (signature === previous) return layout3D;
      previous = signature;
      const placementGrid = JSON.stringify(layout.map(([id, x, y, angle, kind, vegetationKind]) =>
        [id, Math.floor(x / 12), Math.floor(y / 12), Math.floor((angle || 0) / 3), kind, vegetationKind]));

      const footprints = cards.filter(card => Number.isFinite(card.x) && Number.isFinite(card.y)).map(footprint);
      const plants = footprints.filter(card => card.kind === 'resource').sort((a, b) => a.id.localeCompare(b.id));
      const recipes = new Map();
      for (const group of clusters(plants)) {
        const anchor = group.find(card => card.vegetationKind === 'palm');
        if (group.length >= 3 && anchor) recipes.set(`${anchor.id}/palm`, { anchor, type: 'palm', radius: palmRadius });
        for (const plant of group) {
          for (let index = 0; index < 3; index++) {
            recipes.set(`${plant.id}/grass/${index}`, { anchor: plant, type: 'grass', radius: grassRadius });
          }
        }
      }

      // Keep the exposed clumps rooted in the desk while cards move around them.
      const occupied = [];
      const rerooting = new Set();
      for (const [key, piece] of pieces) {
        const recipe = recipes.get(key);
        if (recipe && freeAt(piece, recipe, footprints, occupied)) {
          occupied.push(piece);
        } else {
          if (retire(piece.node)) rerooting.add(key);
          pieces.delete(key);
          tried.delete(key);
        }
      }

      for (const [key, recipe] of recipes) {
        if (pieces.has(key) || tried.get(key) === placementGrid) continue;
        if (!offsets.has(key)) offsets.set(key, offsetsFor(key, recipe.radius));
        const point = scatteredPoint(offsets.get(key), recipe, footprints, occupied);
        if (!point) {
          tried.set(key, placementGrid);
          continue;
        }
        tried.delete(key);
        const piece = { ...point, node: createPiece(key, recipe, point) };
        if (rerooting.has(key)) piece.node.style.setProperty('--vegetation-delay', '115ms');
        occupied.push(piece);
        pieces.set(key, piece);
        host.append(piece.node);
      }
      layout3D = Array.from(pieces, ([id, piece]) => ({ id, type: piece.node.dataset.vegetation,
        x: piece.x, y: piece.y, angle: Number.parseFloat(piece.node.style.getPropertyValue('--turn')) }));
      return layout3D;
    }

    return { update };
  }

  window.NomadTableVegetation = { mount };
})();
