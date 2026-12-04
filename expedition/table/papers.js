'use strict';

(() => {
  const locale = window.NomadLocale;
  const t = locale.t;
  const articleWidth = 560;
  const articleHeight = 350;
  const foldoutWidth = 570;
  const foldoutHalf = 304;
  const branchWidth = 680;
  const compactWidth = 360;
  const cardHalfWidth = 95;
  const cardHalfHeight = 152;
  const cardOverlap = 12;
  const elevation = 2.4;
  const labels = { order: 'Порядок', family: 'Семейство', genus: 'Род' };
  const leafLabels = {
    ru: {title:'Нижний лист', fold:'Свернуть нижний лист', unfold:'Развернуть нижний лист'},
    en: {title:'Lower page', fold:'Fold the lower page', unfold:'Unfold the lower page'},
    id: {title:'Lembar bawah', fold:'Lipat lembar bawah', unfold:'Buka lembar bawah'},
  };
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
  const hasFoldout = (article, mode) => mode === 'article' && article.id === 'sea-salt';

  function dimensions(article, mode) {
    if (hasFoldout(article, mode)) return { width: foldoutWidth, height: foldoutHalf * 2 };
    return { width: article.id === 'sodium-chloride' ? 404 : articleWidth, height: articleHeight };
  }

  function assembleFoldout(paper, article, onInsert) {
    const scene = window.NOMAD_SEA_SALT_SCENE;
    const shortStages = {
      intake: 'Морская вода поступает в пруд.',
      concentration: 'Вода испаряется, рассол крепчает.',
      crystallization: 'В отдельном пруду растут кристаллы.',
      harvest: 'Рассол отводят, соль собирают.',
    };
    const sample = article.steps?.find(step => step.action?.includes('palungan'));
    const regionPhoto = sample?.image && new URL(sample.image, new URL('../../', location.href)).href;
    const region = article.region?.split(' — ')[0];
    const print = paper.querySelector('.table-paper-content');
    print.innerHTML = `<article class="foldout-copy" aria-labelledby="table-paper-heading-${article.id}">
      <header class="foldout-heading">
        <p class="reader-category">Технологии${article.indonesian ? ` <span lang="id">${escape(article.indonesian)}</span>` : ''}</p>
        <h2 id="table-paper-heading-${article.id}" data-paper-heading>${escape(article.title)}</h2>
        <p class="reader-summary">Морская вода испаряется на солнце. Рассол сгущается, и из него растут кристаллы соли.</p>
      </header>
      <figure class="foldout-panorama"><img src="../../cards/sea-salt/assets/ponds-panorama.webp"
        alt="Условный вид солнечных соляных прудов на морском берегу" width="1280" height="640" decoding="async"></figure>
    </article>`;

    const lower = document.createElement('section');
    lower.className = 'foldout-lower';
    lower.id = `foldout-lower-${article.id}`;
    lower.setAttribute('aria-labelledby', `foldout-process-${article.id}`);
    lower.innerHTML = `<div class="foldout-lower-ink">
      <header class="foldout-process-heading">
        <h3 id="foldout-process-${article.id}">От рассола к кристаллам</h3>
        <a class="foldout-scene-link" data-foldout-ponds href="?scene=sea-salt">Пруды на столе <span aria-hidden="true">↗</span></a>
      </header>
      <ol class="foldout-stages">${(scene?.stages ?? []).map(stage => `<li>
        <strong>${escape(stage.title)}</strong><span>${escape(shortStages[stage.id] || stage.heading)}</span></li>`).join('')}</ol>
      <aside class="foldout-region" aria-labelledby="foldout-region-${article.id}">
        ${regionPhoto ? `<img src="${escape(regionPhoto)}" alt="Рассол переливают в деревянный лоток" loading="lazy" decoding="async">` : ''}
        <div><h4 id="foldout-region-${article.id}">${escape(region)}</h4>
        <p>Соли накапливают в грунте. Его промывают морской водой, а крепкий рассол оставляют в деревянных лотках.</p></div>
      </aside>
    </div>
    ${sample ? `<aside class="foldout-insert" aria-label="Карман для вклейки">
      <div class="foldout-rail-axis" aria-hidden="true"><i></i><i></i></div>
      <div class="foldout-insert-window">
        <div class="foldout-insert-note" id="foldout-insert-${article.id}" aria-hidden="true" inert>
          <strong lang="id">Palungan</strong><p>Выдолбленная половина пальмового ствола.</p>
        </div>
      </div>
      <button type="button" class="foldout-insert-tab" aria-controls="foldout-insert-${article.id}" aria-expanded="false">Лоток <span aria-hidden="true">↑</span></button>
    </aside>` : ''}`;
    paper.append(lower);
    const rail = lower.querySelector('.foldout-insert');
    if (!rail) return { lower, get insertOpen() { return false; }, setInsertOpen() {} };

    const grip = rail.querySelector('button');
    const note = rail.querySelector('.foldout-insert-note');
    const [axisStart, axisEnd] = rail.querySelectorAll('.foldout-rail-axis i');
    const travel = 78;
    let insertOpen = false;
    let drag;
    function setInsertOpen(value, notify = true) {
      const opened = Boolean(value);
      if (opened === insertOpen) return;
      insertOpen = opened;
      rail.toggleAttribute('data-extended', opened);
      note.inert = !opened;
      note.setAttribute('aria-hidden', String(!opened));
      grip.setAttribute('aria-expanded', String(opened));
      grip.querySelector('span').textContent = opened ? '↓' : '↑';
      if (notify) onInsert?.();
    }
    function distance(event) {
      return ((event.clientX - drag.x) * drag.axisX + (event.clientY - drag.y) * drag.axisY) / drag.scale;
    }
    grip.addEventListener('click', event => {
      if (!event.detail) setInsertOpen(!insertOpen);
    });
    grip.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      const start = axisStart.getBoundingClientRect(), end = axisEnd.getBoundingClientRect();
      const x = end.left - start.left, y = end.top - start.top;
      const length = Math.hypot(x, y);
      if (!length) return;
      drag = { id:event.pointerId, x:event.clientX, y:event.clientY, axisX:x / length, axisY:y / length, scale:length / travel, moved:false };
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.moved = true;
      const position = Math.max(-travel, Math.min(0, (insertOpen ? -travel : 0) + distance(event)));
      rail.setAttribute('data-pulling', '');
      rail.style.setProperty('--foldout-insert-offset', `${position}px`);
    });
    function release(event) {
      if (drag?.id !== event.pointerId) return;
      const toggled = event.type === 'pointerup' && (!drag.moved || distance(event) * (insertOpen ? 1 : -1) > travel / 3);
      drag = undefined;
      rail.removeAttribute('data-pulling');
      rail.style.removeProperty('--foldout-insert-offset');
      if (toggled) setInsertOpen(!insertOpen);
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) grip.addEventListener(type, release);
    return { lower, setInsertOpen, get insertOpen() { return insertOpen; } };
  }

  function minimap(id, showMap, translate = false) {
    const data = window.NOMAD_PLANT_RANGES;
    const layers = data?.species[id]?.layers;
    const land = window.NOMAD_WORLD_LAND;
    if (!layers || !land) return '';

    const layerLabels = translate ? { native: t('map.nativeRange'), introduced: t('map.introducedRange') }
      : { native: 'Естественный ареал', introduced: 'Заносное распространение' };
    const present = Object.entries(layerLabels).filter(([kind]) => layers[kind]?.length);
    if (!present.length) return '';

    const areas = present.map(([kind]) => {
      const paths = layers[kind].filter((code) => data.areas[code]).map((code) => `<path d="${escape(data.areas[code])}"/>`).join('');
      return `<g class="table-paper-${kind}">${paths}</g>`;
    }).join('');
    const legend = present.map(([kind, label]) => `<span><i class="table-paper-${kind}" aria-hidden="true"></i>${label}</span>`).join('');
    return `<figure class="table-paper-map">
      <svg viewBox="-185 -85 370 153" role="img" aria-label="${translate ? t('map.title') : 'Ареал по ботаническим районам'}">
        <path class="table-paper-land" d="${escape(land)}"/>
        ${areas}
      </svg>
      <figcaption>${legend}${showMap ? `<button type="button" data-paper-control="map" data-paper-map>${translate ? t('reader.onMap') : 'На карте'} <span aria-hidden="true">↗</span></button>` : ''}</figcaption>
    </figure>`;
  }

  function relatedArticles(article, articles, canOpen) {
    const ids = new Set(article.relatedIds ?? []);
    if (article.id === 'coconut') ids.add('sea-salt');
    if (article.id === 'sea-salt') {
      ids.add('coconut');
      ids.add('sodium-chloride');
    }
    const entries = articles.filter(entry => ids.has(entry.id));
    const label = 'Связанные статьи';
    return entries.length ? `<section class="reader-section table-paper-relatives"><h3>${label}</h3>
      <ul>${entries.map(entry => `<li>${speciesLabel(entry, canOpen)}</li>`).join('')}</ul></section>` : '';
  }

  function read(article, showMap, articles, canOpen) {
    const template = document.createElement('template');
    template.innerHTML = window.NomadExpeditionReader(article, { base: '../../' });
    const content = template.content.querySelector('article');
    content.setAttribute('aria-labelledby', `table-paper-heading-${article.id}`);
    content.querySelector('h2').id = `table-paper-heading-${article.id}`;
    content.querySelector('h2').dataset.paperHeading = '';
    for (const image of content.querySelectorAll('img[src^="../assets/"]')) {
      image.setAttribute('src', `../${image.getAttribute('src')}`);
      image.width = image.height = 508;
    }
    content.querySelector('[data-show-range]')?.remove();
    const deeper = content.querySelector('[data-depth-level="2"]');
    if (deeper) deeper.insertAdjacentHTML('beforeend', minimap(article.id, showMap));
    else content.querySelector('.reader-heading').insertAdjacentHTML('afterend', minimap(article.id, showMap));
    const links = relatedArticles(article, articles, canOpen);
    if (links) {
      const sources = content.querySelector('.reader-sources');
      if (sources) sources.insertAdjacentHTML('beforebegin', links);
      else content.querySelector('.reader-copy').insertAdjacentHTML('beforeend', links);
    }
    return content;
  }

  function coconutIntroduction(article, level, showMap) {
    const content = document.createElement('article');
    content.className = 'reader-spread';
    content.lang = locale.current().primary;
    content.innerHTML = `<header class="reader-heading">
      <p class="reader-category">${t('category.plant')} · ${t('reader.level', {number:0})}</p>
      <h2 id="table-paper-heading-${article.id}" data-paper-heading>${escape(level.heading)}</h2>
      <p class="reader-names"><i lang="la">${escape(article.scientific)}</i></p>
      </header>
      <div class="sheet-reading-clip"><div class="sheet-reading reader-copy" tabindex="0" aria-label="${t('reader.reading')}">
        <div class="sheet-overview"><p class="reader-summary">${escape(level.summary)}</p>
        <img src="../../${escape(article.images[0])}" alt="" decoding="async"></div>
        <ul>${level.facts.map(fact => `<li>${escape(fact)}</li>`).join('')}</ul>
        ${minimap(article.id, showMap, true)}
      </div></div>`;
    return content;
  }

  function assembleArticle(content, article, toolbar) {
    const heading = content.querySelector('.reader-heading');
    const summary = content.querySelector('.reader-summary');
    const copy = content.querySelector('.reader-copy');
    const chooser = content.querySelector('.plant-depth-choice');
    const range = content.querySelector('.table-paper-map');
    const related = [...copy.querySelectorAll(':scope > .table-paper-relatives, :scope > .reader-sources')];
    const readingClip = document.createElement('div');
    readingClip.className = 'sheet-reading-clip';
    const reading = document.createElement('div');
    reading.className = 'sheet-reading';
    reading.tabIndex = 0;
    reading.setAttribute('aria-label', 'Содержимое листа');
    const navigation = document.createElement('nav');
    navigation.className = 'sheet-navigation';
    navigation.setAttribute('aria-label', 'Разделы листа');
    const sections = new Map();
    function switchTo(id) {
      for (const [key, {panel, button}] of sections) {
        panel.hidden = key !== id;
        button.setAttribute('aria-pressed', String(key === id));
      }
      reading.scrollTop = 0;
    }
    function register(id, title, nodes) {
      const panel = document.createElement('section');
      panel.dataset.sheetPanel = id;
      panel.className = 'reader-copy';
      panel.append(...nodes);
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.sheetSection = id;
      button.textContent = title;
      button.addEventListener('click', () => switchTo(id));
      reading.append(panel);
      navigation.append(button);
      sections.set(id, {panel, button});
      return sections.get(id);
    }

    const overview = document.createElement('div');
    overview.className = 'sheet-overview';
    const introduction = document.createElement('div');
    const levelLabel = heading.querySelector('.plant-depth-label');
    if (levelLabel) introduction.append(levelLabel);
    if (summary) introduction.append(summary);
    overview.append(introduction);
    if (article.images?.[0]) {
      const image = document.createElement('img');
      image.src = new URL(article.images[0], new URL('../../', location.href)).href;
      image.alt = `Иллюстрация · ${article.title}`;
      image.decoding = 'async';
      overview.append(image);
    }
    register('overview', 'Обзор', [overview]);
    if (range && !range.closest('[data-depth-level]')) related.unshift(range);
    if (related.length) register('links', 'Связи', related);
    const details = register('details', article.type === 'technology' ? 'Процесс' : 'Детали', [...copy.children]);
    if (sections.has('links')) navigation.append(sections.get('links').button);

    if (chooser) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Глубина статьи');
      select.dataset.depthSelect = '';
      select.dataset.boardInteractive = '';
      for (const input of chooser.querySelectorAll('input[type="radio"]')) {
        const number = input.value;
        const name = input.nextElementSibling.textContent.trim().slice(number.length).trim();
        select.add(new Option(`Уровень ${number} · ${name}`, number, input.defaultChecked, input.checked));
      }
      chooser.replaceChildren(select);
      toolbar.prepend(chooser);
      const syncDepth = () => {
        details.button.hidden = !Number(select.value);
        if (details.button.hidden && !details.panel.hidden) switchTo('overview');
      };
      select.addEventListener('change', syncDepth);
      syncDepth();
    }
    copy.remove();
    readingClip.append(reading);
    content.append(readingClip, navigation);
    switchTo('overview');
    for (const control of reading.querySelectorAll('[data-paper-control]')) control.removeAttribute('data-paper-control');
  }

  function plantBranch(article, articles, canOpen) {
    const chosen = article.taxonomy;
    const species = articles.filter((entry) => entry.type === 'resource' && entry.taxonomy?.order === chosen.order);
    const ranks = Object.entries(labels).filter(([rank]) => chosen[rank]).map(([rank, label]) => {
      const count = species.filter((entry) => entry.taxonomy[rank] === chosen[rank]).length;
      return `<li class="table-paper-rank" data-rank="${rank}">
        <span class="table-paper-rank-name">${label}</span><strong lang="la">${escape(chosen[rank])}</strong>
        <span class="table-paper-rank-count" aria-label="Видов в коллекции: ${count}">${count}</span>
      </li>`;
    }).join('');

    const family = species.filter((entry) => entry.id !== article.id && entry.taxonomy.family === chosen.family);
    const genus = family.filter((entry) => entry.taxonomy.genus === chosen.genus);
    const otherGenera = family.filter((entry) => entry.taxonomy.genus !== chosen.genus);
    const relatives = (entries, label) => entries.length ? `<section class="table-paper-relatives"><h3>${label}</h3>
      <ul>${entries.map((entry) => `<li>${speciesLabel(entry, canOpen)}</li>`).join('')}</ul></section>` : '';

    return `<header class="table-paper-branch-heading">
      <h2 id="table-branch-heading-${escape(article.id)}" data-paper-heading tabindex="-1">Ветвь растений</h2>
      <p>${escape(article.title)}</p>
    </header>
    <ol class="table-paper-branch" aria-label="От порядка к виду">
      ${ranks}
      <li class="table-paper-rank table-paper-picked" data-rank="species">
        <span class="table-paper-rank-name">Выбранный вид</span>${speciesLabel(article, canOpen)}
      </li>
    </ol>
    ${relatives(genus, 'Виды того же рода')}
    ${relatives(otherGenera, 'Другие роды семейства')}`;
  }

  function speciesLabel(article, canOpen) {
    const name = escape(article.title);
    const latin = escape(article.taxonomy?.species || article.scientific);
    const label = `<strong>${name}</strong>${latin ? `<i lang="la">${latin}</i>` : ''}`;
    return canOpen ? `<button type="button" data-paper-control="article-${escape(article.id)}" data-paper-article="${escape(article.id)}">${label}</button>` : `<span>${label}</span>`;
  }

  function localBox(element, root) {
    let x = 0;
    let y = 0;
    for (let child = element; child && child !== root; child = child.offsetParent) {
      x += child.offsetLeft;
      y += child.offsetTop;
    }
    return { x, y, width: element.offsetWidth, height: element.offsetHeight };
  }

  function open(layer, { article, mode, x, y, compact = false, below = false, sheetPosition, articles = window.NOMAD_CONTENT?.articles ?? [],
    onOpenArticle, onShowMap, onShowPonds, onShowPeriodic, onInsertChange, onLowerChange, onClose, onLayout, onFocus }) {
    if (mode !== 'article' && mode !== 'tree') return null;
    if (mode === 'tree' && (article.type !== 'resource' || !article.taxonomy)) return null;

    const branch = mode === 'tree';
    const primary = locale.current().primary;
    const coconut = !branch && article.id === 'coconut' && window.NomadCoconutLevel0[primary];
    const fallback = !coconut && primary !== 'ru';
    const sodiumChloride = !branch && article.id === 'sodium-chloride';
    const stackBranch = branch && compact;
    const foldout = hasFoldout(article, mode);
    const size = dimensions(article, mode);
    const width = branch ? (stackBranch ? compactWidth : branchWidth) : size.width;
    const top = sheetPosition?.y ?? (below ? y + cardHalfHeight + 23 : stackBranch ? y + cardHalfHeight - cardOverlap : y - cardHalfHeight);
    const left = sheetPosition?.x ?? (below || stackBranch ? x - width / 2 : x + cardHalfWidth + (branch ? -cardOverlap : 13));
    const anchor = stackBranch ? { x, y: top } : { x: left, y: top + cardHalfHeight };
    const paper = document.createElement('section');
    paper.className = `table-paper table-paper--${mode}${stackBranch ? ' table-paper--compact' : ''}${sodiumChloride ? ' table-paper--nacl' : ''}${foldout ? ' table-paper--foldout' : ''}`;
    paper.dataset.paperCard = article.id;
    paper.setAttribute('aria-labelledby', `${branch ? 'table-branch' : 'table-paper'}-heading-${article.id}`);
    Object.assign(paper.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
    paper.style.setProperty('--paper-elevation', `${elevation}px`);
    paper.innerHTML = `<div class="table-paper-surface">
      <div class="table-paper-toolbar">
        <button type="button" data-paper-control="close" data-paper-close aria-label="${t('reader.close')}"><span aria-hidden="true">←</span> ${t('reader.fold')}</button>
        ${foldout ? `<button type="button" class="foldout-toggle" data-foldout-lower-toggle aria-expanded="true" aria-controls="foldout-lower-${article.id}">${leafLabels[primary].title} <span aria-hidden="true">↑</span></button>` : ''}
        ${branch ? '' : sodiumChloride
          ? '<a data-paper-control="reference" href="../../chemistry/index.html#sodium-chloride">Чтение и печать <span aria-hidden="true">↗</span></a>'
          : `<a data-paper-control="reference" href="../../index.html#${encodeURIComponent(article.id)}"${primary !== 'ru' && foldout ? ` aria-label="${t('reader.russianReference')}"` : ''}>${t(primary === 'ru' || foldout ? 'reader.reference' : 'reader.russianReference')} <span aria-hidden="true">↗</span></a>`}
      </div>
      <div class="table-paper-content"${fallback ? ' lang="ru"' : ''}></div>
    </div>`;
    const content = paper.querySelector('.table-paper-content');
    let fallbackNotice;
    if (fallback) {
      const notice = fallbackNotice = document.createElement('p');
      notice.className = 'sheet-language-fallback';
      notice.lang = primary;
      notice.textContent = t('reader.fallback');
      if (!foldout) paper.querySelector('.table-paper-toolbar').append(notice);
    }
    let nacl;
    let spread;
    let lowerOpen = true;
    let lowerProgress = 1;
    let lowerFrame = 0;
    const lowerToggle = foldout && paper.querySelector('[data-foldout-lower-toggle]');
    let lifted = false;
    let latticeAvailable = false;
    if (foldout) {
      paper.style.setProperty('--foldout-half', `${foldoutHalf}px`);
      spread = assembleFoldout(paper, article, () => onInsertChange?.());
      if (fallbackNotice) paper.querySelector('.foldout-heading').append(fallbackNotice);
      lowerToggle.setAttribute('aria-label',leafLabels[primary].fold);
      lowerToggle.addEventListener('click',() => setLowerOpen(!lowerOpen));
      if (onShowPonds) paper.querySelector('[data-foldout-ponds]').addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        onShowPonds();
      });
    } else if (coconut && primary !== 'ru') {
      paper.style.setProperty('--sheet-height', `${articleHeight}px`);
      content.append(coconutIntroduction(article, coconut, Boolean(onShowMap)));
    } else if (branch) content.innerHTML = plantBranch(article, articles, Boolean(onOpenArticle));
    else {
      paper.style.setProperty('--sheet-height', `${articleHeight}px`);
      if (sodiumChloride) {
        nacl = window.NomadNaclSheet.create({article, onTechnology: () => onOpenArticle?.('sea-salt'), onPeriodic:onShowPeriodic,
          onLift(active) {
            if ((!latticeAvailable && active) || lifted === active) return;
            lifted = active;
            nacl.setLifted(active);
            refreshLattice();
          }});
        nacl.element.querySelector('h2').id = `table-paper-heading-${article.id}`;
        content.append(nacl.element);
      } else {
        const reader = read(article, Boolean(onShowMap), articles, Boolean(onOpenArticle));
        if (coconut) {
        const intro = reader.querySelector('.reader-summary');
        intro.textContent = coconut.summary;
        reader.querySelector('.reader-category').append(` · ${t('reader.level', {number:0})}`);
      }
      assembleArticle(reader, article, paper.querySelector('.table-paper-toolbar'));
        content.append(reader);
        window.NomadPlantDepth?.bind(paper, article.id);
      }
    }

    paper.querySelector('[data-paper-close]').addEventListener('click', () => onClose ? onClose() : dispose());
    paper.querySelector('[data-paper-map]')?.addEventListener('click', () => onShowMap?.(article.id));
    for (const button of paper.querySelectorAll('[data-paper-article]')) {
      button.addEventListener('click', () => onOpenArticle?.(button.dataset.paperArticle));
    }
    layer.append(paper);

    let height = 0;
    let controls = [];
    let progress = 1;
    let snapshot;
    const controlNodes = [...paper.querySelectorAll('[data-paper-control]')];
    const currentHeight = () => foldout && !lowerOpen ? foldoutHalf : height;
    const sheetBounds = () => ({ x: left, y: top, width, height: currentHeight() });
    const entryBounds = () => ({ x: left, y: top, width, height: branch ? Math.min(height, stackBranch ? 470 : 515) : currentHeight() });
    const lowerReveal = () => lowerProgress * Math.max(0, (progress - .35) / .65);
    function foldoutFootprints() {
      const upper = Math.min(1, progress / .55);
      const lower = lowerReveal();
      const sheets = [];
      if (upper > .001) sheets.push({x:left, y:top, width:width * upper, height:foldoutHalf, elevation});
      if (lower > .94) sheets.push({x:left, y:top + foldoutHalf, width, height:foldoutHalf * Math.cos((1 - lower) * Math.PI / 2), elevation});
      return sheets;
    }

    function layout() {
      if (snapshot) return snapshot;
      let lattice;
      if (lifted && progress >= .999 && nacl.diagram.offsetWidth) {
        const diagram = localBox(nacl.diagram, paper);
        lattice = { ...diagram, x: left + diagram.x, y: top + diagram.y, elevation };
      }
      return snapshot = { id: article.id, mode, compact: stackBranch, sheetBounds: sheetBounds(), entryBounds: entryBounds(),
        anchor, progress, controls, elevation, lattice, foldout, footprints: foldout ? foldoutFootprints() : undefined };
    }

    function refreshLattice() {
      if (!paper.isConnected) return;
      snapshot = undefined;
      onLayout?.(layout());
    }

    function measure() {
      height = foldout ? size.height : paper.offsetHeight;
      controls = controlNodes.map(node => ({ key: node.dataset.paperControl, ...localBox(node, paper) }))
        .filter(rect => rect.width && rect.height);
      snapshot = undefined;
      return layout();
    }

    function paintFoldout() {
      const upper = Math.min(1, progress / .55);
      const lower = lowerReveal();
      paper.style.setProperty('--foldout-width-reveal', String(upper));
      paper.style.setProperty('--foldout-hinge-angle', `${(1 - lower) * 90}deg`);
      paper.style.setProperty('--foldout-lower-ink', String(Math.max(0, (lower - .67) / .33)));
      spread.lower.inert = !lowerOpen || lower < .999;
      paper.dataset.hingeOpen = String(lower > .001);
      paper.toggleAttribute('data-lower-folded', lowerProgress === 0);
    }

    function setLowerOpen(value, notify = true) {
      if (!spread || lowerOpen === Boolean(value)) return;
      lowerOpen = Boolean(value);
      lowerToggle.setAttribute('aria-expanded', String(lowerOpen));
      lowerToggle.setAttribute('aria-label',leafLabels[primary][lowerOpen ? 'fold' : 'unfold']);
      lowerToggle.querySelector('span').textContent = lowerOpen ? '↑' : '↓';
      spread.lower.inert = true;
      if (lowerFrame) cancelAnimationFrame(lowerFrame);
      lowerFrame = 0;
      const apply = amount => {
        lowerProgress = amount;
        snapshot = undefined;
        paintFoldout();
        onLayout?.(layout());
      };
      const target = Number(lowerOpen);
      const from = lowerProgress;
      const duration = 270 * Math.abs(target - from);
      if (!notify || !duration || matchMedia('(prefers-reduced-motion: reduce)').matches) apply(target);
      else {
        const start = performance.now();
        const step = now => {
          const t = Math.min(1, (now - start) / duration);
          apply(t === 1 ? target : from + (target - from) * t * t * (3 - 2 * t));
          lowerFrame = t < 1 ? requestAnimationFrame(step) : 0;
        };
        lowerFrame = requestAnimationFrame(step);
      }
      if (notify) onLowerChange?.();
    }

    function setProgress(value) {
      progress = Math.max(0, Math.min(1, value));
      snapshot = undefined;
      paper.style.setProperty('--paper-progress', String(progress));
      const reveal = Math.max(0, (progress - .78) / .22);
      paper.style.setProperty('--paper-ink-opacity', String(reveal * reveal * (3 - 2 * reveal)));
      if (foldout) paintFoldout();
      paper.dataset.unfolding = String(progress < .999);
    }

    function setWebGL(enabled) {
      paper.classList.toggle('has-webgl-paper', Boolean(enabled && !foldout));
    }

    function setLatticeAvailable(enabled) {
      if (!nacl || latticeAvailable === enabled) return;
      latticeAvailable = enabled;
      if (!enabled) lifted = false;
      nacl.setWebGL(enabled);
      if (!enabled) nacl.setLifted(false);
      snapshot = undefined;
    }

    const observer = typeof ResizeObserver === 'function' && new ResizeObserver(() => {
      if (!paper.isConnected) { observer.disconnect(); return; }
      onLayout?.(measure());
    });
    observer?.observe?.(paper);
    if (onFocus) paper.addEventListener('focusin', event => {
      const target = event.target.closest('a, button');
      if (!target?.matches(':focus-visible')) return;
      const rect = localBox(target, paper);
      onFocus({ ...rect, x: left + rect.x, y: top + rect.y });
    });
    measure();

    function dispose() {
      if (lowerFrame) cancelAnimationFrame(lowerFrame);
      observer?.disconnect?.();
      paper.remove();
    }

    return {
      element: paper,
      get bounds() {
        const x0 = Math.min(left, x - cardHalfWidth);
        const y0 = Math.min(top, y - cardHalfHeight);
        return { x: x0, y: y0, width: Math.max(left + width, x + cardHalfWidth) - x0,
          height: Math.max(top + currentHeight(), y + cardHalfHeight) - y0 };
      },
      get sheetBounds() { return sheetBounds(); },
      get entryBounds() { return entryBounds(); },
      get insertOpen() { return spread?.insertOpen ?? false; },
      setInsertOpen(value, notify) { spread?.setInsertOpen(value, notify); },
      get lowerOpen() { return foldout ? lowerOpen : undefined; },
      setLowerOpen,
      measure, layout, setProgress, setWebGL, setLatticeAvailable, dispose,
    };
  }

  window.NomadTablePapers = { open, dimensions };
})();
