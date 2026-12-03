'use strict';

(() => {
  const contact = window.NomadTableContact;
  const {floor, depth, block, demoCards, shots} = contact;
  const viewport = document.querySelector('#table-viewport');
  const world = document.querySelector('#table-world');
  const ground = document.querySelector('.board-ground');
  const layer = document.querySelector('#contact-cards');
  const result = document.querySelector('#contact-result');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const camera = window.NomadTableCamera.create(world, ground, viewport, reducedMotion);
  const catalog = new Map(window.NOMAD_CONTENT.articles.map(article => [article.id, article]));
  const cards = demoCards.map(([id, x, y], order) => ({id, x, y, order, angle: 0}));
  const nodes = new Map();
  let dragged, flight, frame;

  for (const card of cards) {
    const article = catalog.get(card.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'board-card pilot-card';
    button.dataset.card = card.id;
    button.dataset.kind = article.type;
    const face = document.createElement('span');
    face.className = 'board-card-face';
    const ribbon = document.createElement('span');
    ribbon.className = 'board-card-ribbon';
    ribbon.textContent = {resource: 'Растения', bird: 'Птицы', technology: 'Технологии'}[article.type];
    const image = document.createElement('img');
    image.src = `../../assets/thumbs/${card.id}.jpg`;
    image.alt = '';
    image.draggable = false;
    const title = document.createElement('span');
    title.className = 'board-card-title';
    title.textContent = article.title;
    face.append(ribbon, image, title);
    button.append(face);
    layer.append(button);
    nodes.set(card.id, button);
  }

  const stop = document.createElement('div');
  stop.className = 'pilot-stop';
  stop.setAttribute('aria-label', 'Деревянный упор');
  Object.assign(stop.style, {left: `${block.x - block.halfX}px`, top: `${block.y - block.halfY}px`,
    width: `${block.halfX * 2}px`, height: `${block.halfY * 2}px`, transform: `translateZ(${block.top}px)`});
  world.append(stop);

  function solids(except) { return contact.layout(cards.filter(card => card !== except), [block]); }

  function draw() {
    const lifted = dragged?.card || flight?.card;
    const heights = new Map(solids(lifted).map(item => [item.id, item.top]));
    for (const card of cards) {
      const node = nodes.get(card.id);
      const height = card === lifted ? (dragged?.bottom ?? flight.simulation.body.bottom) + depth : heights.get(card.id);
      Object.assign(node.style, {left: `${card.x}px`, top: `${card.y}px`, zIndex: String(card === lifted ? 25 : card.order + 5)});
      node.style.setProperty('--card-elevation', `${height}px`);
      node.dataset.contact = card === lifted ? dragged ? 'held' : flight.simulation.body.phase : 'rest';
    }
  }

  function fit() {
    camera.resize();
    const width = viewport.clientWidth, height = viewport.clientHeight;
    const scene = {x: -595, y: -357, width: 1200, height: 727};
    camera.set({...camera.pose, zoomTilt: 0, manualPitch: 21});
    camera.set(camera.fit(scene, {x: 8, y: 8, width: width - 16, height: height - 16}, 1.2));
  }

  function advance(time) {
    frame = 0;
    if (!flight) return;
    const {simulation, card, previous} = flight;
    simulation.advance(reducedMotion.matches ? .65 : Math.min(.04, (time - previous) / 1000));
    flight.previous = time;
    card.x = simulation.body.x;
    card.y = simulation.body.y;
    if (simulation.moving) frame = requestAnimationFrame(advance);
    else {
      const overlap = solids(card).filter(other => contact.overlaps(card, other));
      card.order = Math.max(...cards.map(other => other.order)) + 1;
      if (overlap.some(other => other.bottom >= simulation.body.bottom + depth - .01 && other.kind === 'paper')) {
        card.order = Math.min(...overlap.filter(other => other.kind === 'paper').map(other => other.order)) - .5;
      }
      flight = undefined;
    }
    draw();
  }

  function stopFlight() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    flight = undefined;
  }

  function launch(card, {x, y, bottom, vx, vy}) {
    const friction = Object.fromEntries([...document.querySelectorAll('[data-friction]')].map(input => [input.dataset.friction, input.valueAsNumber]));
    const simulation = contact.create({x, y, bottom, vx, vy, friction, getSolids: () => solids(card),
      moveCard(id, target) { Object.assign(cards.find(item => item.id === id), {x: target.x, y: target.y}); },
      emit(event) {
        viewport.dispatchEvent(new CustomEvent('nomad-contact', {detail: {id: card.id, ...event}}));
        if (event.type === 'rest') {
          const label = {table: 'Стол', paper: 'Стопка', block: 'Упор'}[event.surface];
          result.value = `${label} · ${Math.round(event.distance)} ед. пути`;
          viewport.dataset.surface = event.surface;
        }
      }});
    flight = {card, simulation, previous: performance.now()};
    frame = requestAnimationFrame(advance);
  }

  function reset() {
    stopFlight();
    for (const [order, [, x, y]] of demoCards.entries()) Object.assign(cards[order], {x, y, order});
    delete viewport.dataset.surface;
    result.value = 'Начальная раскладка';
    draw();
  }

  function onTable(event) {
    const bounds = viewport.getBoundingClientRect();
    return camera.toWorld({x: event.clientX - bounds.left, y: event.clientY - bounds.top});
  }

  layer.addEventListener('pointerdown', event => {
    if (dragged || event.button !== 0) return;
    const node = event.target.closest('[data-card]');
    if (!node) return;
    const card = cards.find(item => item.id === node.dataset.card);
    const bottom = flight?.card === card ? flight.simulation.body.bottom : solids().find(item => item.id === card.id).bottom;
    stopFlight();
    const point = onTable(event);
    dragged = {id: event.pointerId, card, dx: card.x - point.x, dy: card.y - point.y, bottom: bottom + 24,
      origin: {x: card.x, y: card.y}, trail: [{...point, time: event.timeStamp}]};
    node.setPointerCapture(event.pointerId);
    event.preventDefault();
    draw();
  });

  layer.addEventListener('pointermove', event => {
    if (dragged?.id !== event.pointerId) return;
    const point = onTable(event);
    dragged.card.x = point.x + dragged.dx;
    dragged.card.y = point.y + dragged.dy;
    dragged.trail.push({...point, time: event.timeStamp});
    dragged.trail = dragged.trail.filter(sample => event.timeStamp - sample.time <= 66);
    draw();
  });

  function release(event) {
    if (dragged?.id !== event.pointerId) return;
    const {card, origin, bottom, trail} = dragged;
    dragged = undefined;
    if (event.type !== 'pointerup') { Object.assign(card, origin); draw(); return; }
    const first = trail[0], last = trail.at(-1);
    const time = Math.max(.016, (last.time - first.time) / 1000);
    const paused = event.timeStamp - last.time > 70 || reducedMotion.matches;
    const vx = paused ? 0 : (last.x - first.x) / time * .48;
    const vy = paused ? 0 : (last.y - first.y) / time * .48;
    const factor = Math.min(1, 1150 / (Math.hypot(vx, vy) || 1));
    launch(card, {x: card.x, y: card.y, bottom, vx: vx * factor, vy: vy * factor});
  }

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.addEventListener(type, release);
  for (const button of document.querySelectorAll('[data-shot]')) button.addEventListener('click', () => {
    if (dragged) return;
    reset();
    for (const entry of document.querySelectorAll('[data-shot]')) entry.setAttribute('aria-pressed', String(entry === button));
    const shot = shots[button.dataset.shot];
    const card = cards[0];
    Object.assign(card, {x: shot.x, y: shot.y});
    result.value = 'Карточка в движении';
    launch(card, shot);
    draw();
  });
  document.querySelector('[data-reset]').addEventListener('click', () => { if (!dragged) reset(); });
  new ResizeObserver(fit).observe(viewport);
  reset();
  fit();
})();
