'use strict';

(() => {
  const {technologyId, stages:sceneStages} = window.NOMAD_SEA_SALT_SCENE;
  const {ui, extra} = window.NomadArticleLanguage;
  const saltText = extra('sea-salt');
  const stages = sceneStages.map((stage,index) => ({...stage,...saltText?.sceneStages[index]}));
  const storageKey = 'nomad101.table.salt-site.v1';
  const scale = 57;
  const siteOffset = 425;
  const footprint = {width: 730, height: 356};
  const noteOffset = footprint.height / 2 + 26;
  const noteWidth = 690;
  const positions = [[-3.8, .35], [.03, -1.5], [1.55, 1.31], [3.85, -.75]];
  const radii = [[1.55, .68], [2.35, 1.3], [2.13, 1.02], [1.41, .83]];
  const validPoint = value => value && Number.isFinite(value.x) && Number.isFinite(value.y);
  const findStage = id => stages.find(stage => stage.id === id);
  const siteOrigin = (anchor, progress = 1) => ({x: anchor.x, y: anchor.y + siteOffset * progress});

  function readState(storage) {
    try {
      const saved = JSON.parse((storage ?? window.localStorage).getItem(storageKey));
      if (saved?.version === 1 && ['free', 'pinned', 'away'].includes(saved.mode) && validPoint(saved.anchor)) {
        return { mode: saved.mode, anchor: saved.anchor, selected: findStage(saved.selected)?.id ?? null,
          tokens: window.NomadSaltProcess?.validLayout?.(saved.tokens) ? saved.tokens : undefined };
      }
    } catch { /* The table also works with storage disabled. */ }
    return null;
  }

  const diagram = `<svg viewBox="-365 -178 730 356" aria-hidden="true">
    <path class="salt-flat-shore" d="M-353-32Q-370-67-303-64T-232-27L-233 46Q-264 91-326 66T-353-32Z"/>
    <path class="salt-flat-wave" d="M-334-39q20-12 55-5m-63 26q19-12 66-7m-62 27q20-10 58-3m-50 22q20-9 48-5"/>
    <path class="salt-flat-channel" d="M-282 17h70l35 19h42m24-5 9-42h38m75-51h42l22-23m19 36 1 44-23 42"/>
    <rect class="salt-flat-water" x="-167" y="9" width="69" height="60" rx="2"/>
    <rect class="salt-flat-brine" x="-118" y="-137" width="93" height="51" rx="2"/>
    <rect class="salt-flat-brine" x="-117" y="-91" width="125" height="80" rx="2"/>
    <rect class="salt-flat-brine is-pale" x="18" y="-128" width="105" height="76" rx="2"/>
    <rect class="salt-flat-crystal" x="-16" y="23" width="138" height="95" rx="2"/>
    <rect class="salt-flat-crystal" x="137" y="38" width="66" height="75" rx="2"/>
    <rect class="salt-flat-yard" x="151" y="-90" width="134" height="84" rx="2"/>
    <path class="salt-flat-bank" d="M-235 1v32m215-96 8-1"/>
    <path class="salt-flat-salt" d="m172-35 21-27 25 24-11 13h-24zm44 4 13-22 24 18-11 11zm18-34 12-15 23 19-12 8z"/>
    <path class="salt-flat-salt" d="m25 59 9-5 7 8-10 6zm31 10 7-9 8 7-6 9zm21-26 8-5 7 7-8 6zm-7 53 7-8 9 6-9 9zm89-21 5-9 10 5-5 9z"/>
    <g class="salt-flat-mark">
      <ellipse data-mark="intake" cx="-217" cy="20" rx="88" ry="39"/>
      <ellipse data-mark="concentration" cx="2" cy="-86" rx="135" ry="75"/>
      <ellipse data-mark="crystallization" cx="89" cy="75" rx="122" ry="58"/>
      <ellipse data-mark="harvest" cx="219" cy="-43" rx="81" ry="48"/>
    </g>
  </svg>`;

  function mount({storage, world, viewport, context, camera, motion, mapRect, onRender, onFocus, onArticle, onReturn}) {
    let state = readState(storage);
    let amount = state && state.mode !== 'free' ? 1 : 0;
    let change;
    let frame;
    let pulseStart = -Infinity;
    let shown = false;
    let reading = false;
    const sideNote = () => viewport.clientHeight < 500 && viewport.clientWidth > viewport.clientHeight * 1.3;

    const plane = document.createElement('div');
    plane.className = 'salt-plane';
    plane.hidden = true;
    plane.innerHTML = `<div class="salt-flat">${diagram}</div><button type="button" class="salt-slot" aria-label="${ui('saltReturnCard')}" hidden><span>${ui('saltSlot')}</span></button>
    <article class="salt-note" aria-labelledby="salt-note-title" hidden>
      <p class="salt-note-step"></p>
      <div aria-live="polite"><h2 id="salt-note-title"></h2><p class="salt-note-body"></p></div>
      <p class="salt-note-detail"></p>
      <a class="salt-chemistry-link" href="../../index.html#sodium-chloride" hidden>${saltText?.reader.saltLink ?? 'Хлорид натрия (NaCl)'}</a>
      <a href="../../cards/sea-salt/sources.html">${ui('saltReferences')}</a>
    </article>`;
    world.prepend(plane);

    const markerLayer = document.createElement('div');
    markerLayer.className = 'salt-marker-layer';
    markerLayer.hidden = true;
    const markers = stages.map(({id, title}, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'salt-marker';
      button.textContent = index + 1;
      button.title = title;
      button.setAttribute('aria-label', title);
      button.addEventListener('click', () => choose(id));
      markerLayer.append(button);
      return button;
    });
    plane.append(markerLayer);
    markerLayer.style.cssText = 'position:absolute;pointer-events:none';
    const slips = [[-300,133],[-158,-157],[74,164],[186,-224]];
    for (const [i,b] of markers.entries()) {
      b.className = 'pond-slip';
      b.style.cssText = 'position:absolute;width:76px;height:70px;border:0;background:#ffedc7 url("../../assets/design/card-3d/studio-stock.webp") center/380px;background-blend-mode:multiply;box-shadow:2px 3px 4px #56351a77;font:bold 42px Georgia;color:#493320;pointer-events:auto;cursor:pointer';
      b.onpointerdown = e => e.stopPropagation();
    }

    context.innerHTML = `<strong>${saltText?.sceneTitle ?? 'Соляные пруды'}</strong>
      <button type="button" data-salt-action="pin" aria-label="${ui('saltPinHere')}">${ui('saltPin')}</button>
      <button type="button" data-salt-action="carry" aria-label="${ui('saltUnpinCard')}">${ui('saltUnpin')}</button>
      <button type="button" data-salt-action="return" aria-label="${ui('saltReturnCard')}">${ui('saltReturn')}</button>
      <button type="button" data-salt-action="pack" aria-label="${ui('saltPackPonds')}">${ui('saltPack')}</button>
      <button type="button" data-salt-action="article">${ui('toArticle')}</button>
      <button type="button" data-salt-action="back">${ui('saltBack')}</button>`;
    const slot = plane.querySelector('.salt-slot');
    const flat = plane.querySelector('.salt-flat');
    const note = plane.querySelector('.salt-note');
    const saltProcess = window.NomadSaltProcess?.mount(plane, motion, camera, state?.tokens, tokens => {
      if (!state) return;
      state.tokens = tokens;
      persist();
    });
    if (saltProcess) plane.style.zIndex = '1';
    const viewSwitch = document.createElement('button');
    viewSwitch.type = 'button';
    const [processName, tokenLabel, pondLabel] = ({ru:['Добыча соли','Фишки','Пруды'],id:['Produksi garam','Keping','Tambak'],es:['Producción de sal','Fichas','Salinas']})[window.NomadLocale.current().primary] || ['Salt making','Tokens','Ponds'];
    viewSwitch.onclick = () => {
      if (!state || state.mode === 'free') onFocus(true);
      if (state && state.mode !== 'free') {
        save(state.mode, state.anchor, state.selected ? null : stages[0].id);
        onFocus(false);
      }
    };
    if (saltProcess) context.append(viewSwitch);
    const actions = new Map([...context.querySelectorAll('[data-salt-action]')].map(button => [button.dataset.saltAction, button]));
    for (const [action, button] of actions) button.addEventListener('click', () => {
      const handler = {pin: () => onFocus(true), carry: onReturn.carry, return: onReturn.attach,
        pack: onReturn.pack, article: onArticle, back: () => onFocus(false)}[action];
      handler();
    });
    slot.addEventListener('click', onReturn.attach);

    function refresh() {
      context.hidden = !shown && !reading;
      const open = state?.mode === 'pinned' || state?.mode === 'away';
      actions.get('pin').hidden = reading || open;
      actions.get('carry').hidden = reading || state?.mode !== 'pinned';
      actions.get('return').hidden = reading || state?.mode !== 'away';
      actions.get('pack').hidden = reading || !open;
      actions.get('article').hidden = reading;
      actions.get('back').hidden = !reading;
      slot.hidden = state?.mode !== 'away';
      markerLayer.hidden = reading || !open || Boolean(saltProcess && !state.selected);
      flat.hidden = Boolean(saltProcess && !state?.selected);
      const selected = findStage(state?.selected);
      note.hidden = reading || !open || !selected;
      viewSwitch.hidden = reading || !open;
      if (saltProcess) context.querySelector('strong').textContent = open && !selected ? processName : saltText?.sceneTitle ?? 'Соляные пруды';
      viewSwitch.textContent = selected ? tokenLabel : pondLabel;
      saltProcess?.show(open && !reading && !selected);
      for (const [index, stage] of stages.entries()) {
        const active = stage === selected;
        markers[index].setAttribute('aria-pressed', String(active));
        flat.querySelector(`[data-mark="${stage.id}"]`).classList.toggle('is-selected', active);
      }
      if (!selected || note.dataset.stage === selected.id) return;
      note.dataset.stage = selected.id;
      note.querySelector('.salt-note-step').textContent = `${stages.indexOf(selected) + 1} / ${stages.length} · ${selected.title}`;
      note.querySelector('h2').textContent = selected.heading;
      note.querySelector('.salt-note-body').textContent = selected.body;
      note.querySelector('.salt-note-detail').textContent = selected.detail;
      note.querySelector('.salt-chemistry-link').hidden = !['crystallization', 'harvest'].includes(selected.id);
    }

    function place() {
      if (!state?.anchor) return;
      const {x, y} = siteOrigin(state.anchor, amount);
      plane.style.left = `${state.anchor.x}px`;
      plane.style.top = `${state.anchor.y}px`;
      plane.hidden = amount <= .003 && state.mode !== 'away';
      plane.classList.toggle('is-over-map', overMap(siteOrigin(state.anchor)));
      flat.style.top = `${y - state.anchor.y}px`;
      flat.style.transform = `translate(-50%,-50%) scale(${Math.max(.003, amount)})`;
      const side = sideNote();
      note.style.left = `${side ? footprint.width / 2 + 28 : -noteWidth / 2}px`;
      note.style.top = `${y - state.anchor.y + (side ? -footprint.height / 2 : noteOffset)}px`;
      for (const [i,[dx,dy]] of slips.entries()) {
        markers[i].hidden = amount < .5;
        markers[i].style.transform = `translate(${dx}px,${y-state.anchor.y+dy}px) translate(-50%,-50%) rotate(${i%2?6:-5}deg)`;
      }
    }

    function draw(now = performance.now()) {
      frame = 0;
      if (change) {
        const elapsed = Math.min(1, (now - change.start) / change.duration);
        amount = change.from + (change.to - change.from) * (1 - (1 - elapsed) ** 3);
        if (elapsed === 1) change = undefined;
      }
      place();
      const pulse = Math.max(0, 1 - (now - pulseStart) / 380);
      if (state) {
        const origin = siteOrigin(state.anchor, amount);
        onRender({...origin, scale, amount: saltProcess && !state.selected ? 0 : amount, dom: overMap(siteOrigin(state.anchor)), selected: state.selected, pulse: Math.sin(pulse * Math.PI)});
      }
      if (change || pulse > 0) schedule();
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function persist() {
      try { (storage ?? window.localStorage).setItem(storageKey, JSON.stringify({version: 1, ...state})); } catch {}
    }

    function save(mode, anchor, selected = null) {
      state = { mode, anchor, selected, tokens:state?.tokens };
      persist();
      const target = Number(mode !== 'free');
      if (target !== amount || change) {
        if (motion.matches) {
          amount = target;
          change = undefined;
        } else {
          change = {from: amount, to: target, start: performance.now(), duration: target ? 545 : 360};
        }
      }
      refresh();
      schedule();
    }

    function choose(id) {
      if (!findStage(id) || !state || state.mode === 'free' || reading) return;
      pulseStart = motion.matches ? -Infinity : performance.now();
      save(state.mode, state.anchor, id);
      if (!shown) show(true);
    }

    function show(active, article = false) {
      shown = active;
      reading = article;
      refresh();
      place();
    }

    function overMap(origin) {
      return mapRect && origin.x + footprint.width / 2 > mapRect.x && origin.x - footprint.width / 2 < mapRect.x + mapRect.width
        && origin.y + footprint.height / 2 > mapRect.y && origin.y - footprint.height / 2 < mapRect.y + mapRect.height;
    }

    function pickFlat(point, webgl) {
      if (!state || (saltProcess && !state.selected) || state.mode === 'free' || amount < .25) return undefined;
      const origin = siteOrigin(state.anchor, amount);
      if (webgl && !overMap(siteOrigin(state.anchor))) return undefined;
      const ground = camera.toWorld(point, 1);
      const localX = (ground.x - origin.x) / (scale * amount);
      const localY = (ground.y - origin.y) / (scale * amount);
      const index = positions.findIndex(([x, y], i) => Math.hypot((localX - x) / radii[i][0], (localY - y) / radii[i][1]) < 1);
      return stages[index]?.id;
    }

    function focusRect(card) {
      if (!state || state.mode === 'free') return { x: card.x - 130, y: card.y - 168, width: 260, height: 336 };
      const {x, y} = state.anchor;
      if (saltProcess && !state.selected) return {x:x-460+(viewport.clientWidth<600?52:0),y:y-195,width:920,height:1200};
      if (sideNote()) return {x: x - 376, y: y + siteOffset - 184, width: 376 + footprint.width / 2 + 28 + noteWidth + 8, height: 416};
      return {x: x - 376, y: y - 168, width: 752, height: siteOffset + noteOffset + (saltProcess ? 785 : 570)};
    }

    refresh();
    schedule();
    return {id: technologyId, get state() {return state;}, show, place, choose, save, focusRect, pickFlat,
      render: () => schedule(), focus: action => actions.get(action)?.focus({preventScroll: true})};
  }

  window.NomadSaltTable = {mount};
})();

