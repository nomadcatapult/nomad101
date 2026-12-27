'use strict';

window.NomadPaperContentBuilders = function ({ locale, t, ui, heightContext, escape }) {
  function minimap(id, showMap) {
    const data = window.NOMAD_PLANT_RANGES;
    const layers = data?.species[id]?.layers;
    const land = window.NOMAD_WORLD_LAND;
    if (!layers || !land) return showMap ? `<button type="button" data-paper-control="map" data-paper-map>${ui('onMap')} ↗</button>` : '';

    const layerLabels = { native: ui('nativeRange'), introduced: ui('introducedRange') };
    const present = Object.entries(layerLabels).filter(([kind]) => layers[kind]?.length);
    if (!present.length) return '';

    const areas = present.map(([kind]) => {
      const paths = layers[kind].filter((code) => data.areas[code]).map((code) => `<path d="${escape(data.areas[code])}"/>`).join('');
      return `<g class="table-paper-${kind}">${paths}</g>`;
    }).join('');
    const legend = present.map(([kind, label]) => `<span><i class="table-paper-${kind}" aria-hidden="true"></i>${label}</span>`).join('');
    return `<figure class="table-paper-map">
      <svg viewBox="-185 -85 370 153" role="img" aria-label="${ui('botanicalRangeDescription')}">
        <path class="table-paper-land" d="${escape(land)}"/>
        ${areas}
      </svg>
      <figcaption>${legend}${showMap ? `<button type="button" data-paper-control="map" data-paper-map>${ui('onMap')} <span aria-hidden="true">↗</span></button>` : ''}</figcaption>
    </figure>`;
  }

  function citationLinks(article) {
    const links=(article.sources??[]).filter(source=>/^https?:\/\//i.test(source.url))
      .map(({label,url},i)=>`<a href="${escape(url)}" title="${escape(label)}" aria-label="${escape(label)}" target="_blank" rel="noopener noreferrer">${i+1}</a>`);
    return links.length ? `<div class="module-citations">${ui('sources')} · ${links.join(' ')}</div>` : '';
  }

  function relatedArticles(article, articles, canOpen) {
    const ids = new Set(article.relatedIds ?? []);
    if (article.id === 'coconut') ids.add('sea-salt');
    if (article.id === 'sea-salt') {
      ids.add('coconut');
      ids.add('sodium-chloride');
    }
    const entries = articles.filter(entry => ids.has(entry.id));
    const label = ui('relatedArticles');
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

  function plantHeight(article) {
    if (article.type !== 'resource') return '';
    const facts = window.NOMAD_TABLE_PLANT_MODELS?.[article.id]?.facts;
    if (!facts) return '';
    const primary = locale.current().primary;
    const number = new Intl.NumberFormat(primary);
    const usedSources = new Set();
    const measurements = facts.measurements.map(item => {
      item.sourceIds.forEach(id => usedSources.add(id));
      const label = ui({stem_length:'shootLength', supported_climbing_height:'heightWithSupport'}[item.kind] ?? 'height');
      const range = Number.isFinite(item.min);
      const limit = ui(item.form === 'exceptional_upper' ? 'exceptionalHeight' : 'upTo');
      const context = item.context?.[primary] ?? heightContext(article.id,item.id);
      if (item.form === 'can_reach_or_exceed' && context) return `<p><strong>${label}</strong> · ${escape(context)}</p>`;
      const value = range ? `${number.format(item.min)}–${number.format(item.max)}` : `${limit} ${number.format(item.value)}`;
      return `<p><strong>${label}</strong> · ${item.approximate ? '≈ ' : ''}${value}&nbsp;${ui('heightUnit')}${context ? `<br><span class="sheet-height-note">${escape(context)}</span>` : ''}</p>`;
    });
    const sources = facts.sources.filter(source => usedSources.has(source.id) && /^https:\/\//i.test(source.url))
      .map(source => `<a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.title.split(',')[0])}</a>`).join(' · ');
    return `<div class="sheet-height-facts" lang="${primary}">
      ${measurements.join('')}
      ${sources ? `<p class="sheet-height-source">${ui('sources')} · ${sources}</p>` : ''}
    </div>`;
  }

  function coconutIntroduction(article, level, showMap) {
    const content = document.createElement('article');
    content.className = 'reader-spread';
    content.lang = locale.current().primary;
    const height = plantHeight(article);
    const cover = `<img src="../../${escape(article.images[0])}" alt="" decoding="async">`;
    content.innerHTML = `<header class="reader-heading" data-article-block="overview.title">
      <p class="reader-category">${t('category.plant')} · ${t('reader.level', {number:0})}</p>
      <h2 id="table-paper-heading-${article.id}" data-paper-heading>${escape(level.heading)}</h2>
      <p class="reader-names"><i lang="la">${escape(article.scientific)}</i></p>
      </header>
      <div class="sheet-reading-clip"><div class="sheet-reading reader-copy" tabindex="0" aria-label="${t('reader.reading')}">
        <div class="sheet-overview"><p class="reader-summary">${escape(level.summary)}</p>
        ${height ? `<div>${height}${cover}</div>` : cover}</div>
        <ul>${level.facts.map(fact => `<li>${escape(fact)}</li>`).join('')}</ul>
        ${minimap(article.id, showMap)}
      </div></div>`;
    return content;
  }

  function plantBranch(article, articles, canOpen) {
    const chosen = article.taxonomy;
    const species = articles.filter((entry) => entry.type === 'resource' && entry.taxonomy?.order === chosen.order);
    const ranks = ['order','family','genus'].filter(rank => chosen[rank]).map(rank => {
      const count = species.filter((entry) => entry.taxonomy[rank] === chosen[rank]).length;
      return `<li class="table-paper-rank" data-rank="${rank}">
        <span class="table-paper-rank-name">${ui(`taxon.${rank}`)}</span><strong lang="la">${escape(chosen[rank])}</strong>
        <span class="table-paper-rank-count" aria-label="${ui('speciesInCollection', {count})}">${count}</span>
      </li>`;
    }).join('');

    const family = species.filter((entry) => entry.id !== article.id && entry.taxonomy.family === chosen.family);
    const genus = family.filter((entry) => entry.taxonomy.genus === chosen.genus);
    const otherGenera = family.filter((entry) => entry.taxonomy.genus !== chosen.genus);
    const relatives = (entries, label) => entries.length ? `<section class="table-paper-relatives"><h3>${label}</h3>
      <ul>${entries.map((entry) => `<li>${speciesLabel(entry, canOpen)}</li>`).join('')}</ul></section>` : '';

    return `<header class="table-paper-branch-heading">
      <h2 id="table-branch-heading-${escape(article.id)}" data-paper-heading tabindex="-1">${ui('plantBranch')}</h2>
      <p>${escape(locale.name(article)?.name ?? article.title)}</p>
    </header>
    <ol class="table-paper-branch" aria-label="${ui('orderToSpecies')}">
      ${ranks}
      <li class="table-paper-rank table-paper-picked" data-rank="species">
        <span class="table-paper-rank-name">${ui('selectedSpecies')}</span>${speciesLabel(article, canOpen)}
      </li>
    </ol>
    ${relatives(genus, ui('sameGenus'))}
    ${relatives(otherGenera, ui('otherGenera'))}`;
  }

  function speciesLabel(article, canOpen) {
    const name = escape(locale.name(article)?.name ?? article.title);
    const latin = escape(article.taxonomy?.species || article.scientific);
    const label = `<strong>${name}</strong>${latin ? `<i lang="la">${latin}</i>` : ''}`;
    return canOpen ? `<button type="button" data-paper-control="article-${escape(article.id)}" data-paper-article="${escape(article.id)}">${label}</button>` : `<span>${label}</span>`;
  }

  return { minimap, citationLinks, relatedArticles, read, plantHeight, coconutIntroduction, plantBranch };
};

;
'use strict';

window.NomadPaperLayout = function ({ ui, extra, escape, plantHeight }) {
  function assembleFoldout(paper, article, onInsert) {
    const scene = window.NOMAD_SEA_SALT_SCENE;
    const text = extra('sea-salt');
    const foldout = (key, ru) => escape(text?.foldout[key] ?? ru);
    const shortStages = {
      intake: 'Морская вода поступает в пруд.',
      concentration: 'Вода испаряется, рассол крепчает.',
      crystallization: 'В отдельном пруду растут кристаллы.',
      harvest: 'Рассол отводят, соль собирают.',
    };
    const sample = article.steps?.find(step => step.image === 'assets/salt/05.jpg');
    const regionPhoto = sample?.image && new URL(sample.image, new URL('../../', location.href)).href;
    const region = article.region?.split(' — ')[0];
    const print = paper.querySelector('.table-paper-content');
    print.innerHTML = `<article class="foldout-copy" aria-labelledby="table-paper-heading-${article.id}">
      <header class="foldout-heading">
        <p class="reader-category">${foldout('category','Технологии')}</p>
        <h2 id="table-paper-heading-${article.id}" data-paper-heading>${escape(article.title)}</h2>
        <p class="reader-summary">${foldout('summary','Морская вода испаряется на солнце. Рассол сгущается, и из него растут кристаллы соли.')}</p>
      </header>
      <figure class="foldout-panorama"><img src="../../cards/sea-salt/assets/ponds-panorama.webp"
        alt="${foldout('panoramaAlt','Условный вид солнечных соляных прудов на морском берегу')}" width="1280" height="640" decoding="async"></figure>
    </article>`;

    const lower = document.createElement('section');
    lower.className = 'foldout-lower';
    lower.id = `foldout-lower-${article.id}`;
    lower.setAttribute('aria-labelledby', `foldout-process-${article.id}`);
    lower.innerHTML = `<div class="foldout-lower-ink">
      <header class="foldout-process-heading">
        <h3 id="foldout-process-${article.id}">${foldout('processHeading','От рассола к кристаллам')}</h3>
        <a class="foldout-scene-link" data-foldout-ponds href="?scene=sea-salt">${foldout('sceneLink','Пруды на столе')} <span aria-hidden="true">↗</span></a>
      </header>
      <ol class="foldout-stages">${(scene?.stages ?? []).map((stage,index) => `<li>
        <strong>${escape(text?.sceneStages[index].title ?? stage.title)}</strong><span>${escape(text?.sceneStages[index].short ?? (shortStages[stage.id] || stage.heading))}</span></li>`).join('')}</ol>
      <aside class="foldout-region" aria-labelledby="foldout-region-${article.id}">
        ${regionPhoto ? `<img src="${escape(regionPhoto)}" alt="${foldout('regionAlt','Рассол переливают в деревянный лоток')}" loading="lazy" decoding="async">` : ''}
        <div><h4 id="foldout-region-${article.id}">${escape(region)}</h4>
        <p>${foldout('regionBody','Соли накапливают в грунте. Его промывают морской водой, а крепкий рассол оставляют в деревянных лотках.')}</p></div>
      </aside>
    </div>
    ${sample ? `<aside class="foldout-insert" aria-label="${foldout('insertPocket','Карман для вклейки')}">
      <div class="foldout-rail-axis" aria-hidden="true"><i></i><i></i></div>
      <div class="foldout-insert-window">
        <div class="foldout-insert-note" id="foldout-insert-${article.id}" aria-hidden="true" inert>
          <strong lang="id">${foldout('insertTitle','Palungan')}</strong><p>${foldout('insertBody','Выдолбленная половина пальмового ствола.')}</p>
        </div>
      </div>
      <button type="button" class="foldout-insert-tab" aria-controls="foldout-insert-${article.id}" aria-expanded="false">${foldout('insertTab','Лоток')} <span aria-hidden="true">↑</span></button>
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

  function assembleArticle(content, article, toolbar) {
    const heading = content.querySelector('.reader-heading');
    const summary = content.querySelector('.reader-summary');
    const copy = content.querySelector('.reader-copy');
    const chooser = content.querySelector('.plant-depth-choice');
    const range = content.querySelector('.table-paper-map, [data-paper-map]');
    const related = [...copy.querySelectorAll(':scope > .table-paper-relatives, :scope > .reader-sources')];
    const readingClip = document.createElement('div');
    readingClip.className = 'sheet-reading-clip';
    const reading = document.createElement('div');
    reading.className = 'sheet-reading';
    reading.tabIndex = 0;
    reading.setAttribute('aria-label', ui('sheetContent'));
    const navigation = document.createElement('nav');
    navigation.className = 'sheet-navigation';
    navigation.setAttribute('aria-label', ui('sheetSections'));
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
      panel.dataset.articleBlock = 'reader.'+id;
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
    const height = plantHeight(article);
    const illustration = height ? document.createElement('div') : overview;
    if (height) {
      illustration.innerHTML = height;
      overview.append(illustration);
    }
    if (article.images?.[0]) {
      const image = document.createElement('img');
      image.src = new URL(article.images[0], new URL('../../', location.href)).href;
      image.alt = article.imageAlt || ui('illustrationLabel', {title:article.title});
      image.decoding = 'async';
      illustration.append(image);
    }
    register('overview', ui('overview'), [overview]);
    if (range && !range.closest('[data-depth-level]')) related.unshift(range);
    if (related.length) register('links', ui('connections'), related);
    const details = register('details', ui(article.type === 'technology' ? 'process' : 'details'), [...copy.children]);
    if (sections.has('links')) navigation.append(sections.get('links').button);

    if (chooser) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', ui('depth'));
      select.dataset.depthSelect = '';
      select.dataset.boardInteractive = '';
      for (const input of chooser.querySelectorAll('input[type="radio"]')) {
        const number = input.value;
        const name = input.nextElementSibling.textContent.trim().slice(number.length).trim();
        select.add(new Option(ui('level', {number,name}), number, input.defaultChecked, input.checked));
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

  return { assembleFoldout, assembleArticle };
};

;
'use strict';

(() => {
  const locale = window.NomadLocale;
  const t = locale.t;
  const {ui, localized, contentLanguage, extra, heightContext, coconut:coconutText} = window.NomadArticleLanguage;
  const articleWidth = 560;
  const articleHeight = 350;
  const grid = window.NomadCompactGrid;
  const compactSize = value => grid?.enabled ? Math.round(value*grid.scale) : value;
  const foldoutWidth = compactSize(570);
  const foldoutDefaultHalf = compactSize(304);
  const branchWidth = 680;
  const compactWidth = 360;
  const cardHalfWidth = 95;
  const cardHalfHeight = 152;
  const cardOverlap = 12;
  const stockElevation = 2.4;
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
  const { minimap, citationLinks, relatedArticles, read, plantHeight, coconutIntroduction, plantBranch } =
    window.NomadPaperContentBuilders({ locale, t, ui, heightContext, escape });
  const hasFoldout = (article, mode) => mode === 'article' && article.id === 'sea-salt';
  const hasMovableGrowth = (article,mode) => mode==='article';

  function dimensions(article, mode) {
    if (hasFoldout(article, mode)) return { width: foldoutWidth, height: foldoutDefaultHalf * 2 };
    return { width: articleWidth, height: articleHeight };
  }

  const { assembleFoldout, assembleArticle } = window.NomadPaperLayout({ ui, extra, escape, plantHeight });

  // Some WebKit ports accept CSS perspective but flatten it to 2D.
  // In that case a WebGL pad and its DOM label have different projections.
  let flatProjection;
  function needsDomPads() {
    if (flatProjection !== undefined) return flatProjection;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;left:0;top:0;width:50px;height:1px;transform:perspective(100px) translateZ(50px)';
    document.body.append(probe);
    flatProjection = probe.getBoundingClientRect().width < 75;
    probe.remove();
    return flatProjection;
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

  const stationery={
    ru:['Чтение и печать','Свернуть статью. Потяните угол к середине листа','Открыть внешний источник?','Открыть','Отмена'],
    en:['Read and print','Fold the article. Drag the corner inward','Open this external source?','Open','Cancel'],
    es:['Lectura e impresión','Plegar el artículo. Arrastra la esquina hacia dentro','¿Abrir esta fuente externa?','Abrir','Cancelar'],
    id:['Baca dan cetak','Lipat artikel. Tarik sudut ke dalam','Buka sumber eksternal ini?','Buka','Batal'],
  };
  const labels=()=>stationery[locale.current().primary] ?? stationery.en;
  // One active article can own many independently movable sheets. Selection
  // is transient and must not overwrite the saved card or reading cursor.
  function selectArticle(element) {
    const selected=element?.closest?.('.table-paper--article, .world-growth-page');
    const id=selected?.dataset.paperCard;
    if(selected?.hasAttribute('data-article-selected'))return;
    if(document.querySelector('.a08-leather[data-pulling]'))return;
    for(const sheet of document.querySelectorAll('.table-paper[data-paper-card]')) {
      sheet.toggleAttribute('data-article-selected',Boolean(id && sheet.dataset.paperCard===id));
    }
  }
  window.addEventListener('focusin',event=>{
    if(event.target.closest?.('.table-paper[data-paper-card]'))selectArticle(event.target);
  },true);
  window.addEventListener('pointerdown',event=>{
    if(event.button!==0 || event.altKey || !event.isPrimary || event.target.closest?.('.topic-strip,.a08-leather'))return;
    const id=event.target.closest?.('.board-card[data-card]')?.dataset.card;
    // Picking up a card also picks up its open journal. Keep the physical
    // tab on the same sheet when this turns into a family drag.
    const owner=id && Array.from(document.querySelectorAll('.table-paper--article[data-paper-card]'))
      .find(paper=>!paper.hidden && paper.dataset.paperCard===id);
    selectArticle(owner || event.target);
  },true);
  function stationeryFor(paper){
    const [read,fold]=labels();
    const close=paper.querySelector('[data-paper-close]');
    close.className='paper-turn';
    close.title=fold;
    close.setAttribute('aria-label',fold);
    close.dataset.boardInteractive='';
    close.removeAttribute('data-paper-control');
    const axis=document.createElement('span');
    axis.setAttribute('aria-hidden','true');
    close.replaceChildren(axis);
    paper.append(close);
    const bookmark=paper.querySelector('[data-paper-control="reference"]');
    if(bookmark){
      bookmark.className='paper-bookmark';
      bookmark.title=read;
      bookmark.setAttribute('aria-label',read);
      bookmark.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q8 3 2 5V19Q8 17 12 20Q16 17 22 19V5Q16 3 12 6V20"/></svg>';
      paper.append(bookmark);
    }
    const lower=paper.querySelector('[data-foldout-lower-toggle]');
    if(lower){
      lower.textContent='';
      lower.append(document.createElement('span'));
      lower.classList.add('paper-lower');
      paper.append(lower);
    }
    return close;
  }

  // The free edge lifts only after the paper lands.
  function crease(element){
    const value=0;
    element.dataset.crease=String(value);
    element.style.setProperty('--turn-size','0px');
    element.style.setProperty('--turn-shadow',String(.06+.34*value));
  }

  function open(layer, { article, mode, x, y, compact = false, below = false, sheetPosition, gridPosition, stockUnit = 34, measureOnly = false, elevation:savedElevation, elevationAt,
    articles = window.NOMAD_CONTENT?.articles ?? [],
    level=4, layoutById={}, tools={}, growthModule, sourceCard, growthOccupied, growthCanPlace, onGrowthFocus, onGrowthBlocked, onGrowthCursor, onGrowthRequest, onGrowthCancel,onGrowthPlace,a08,rootSize,
    onOpenArticle, onShowMap, onShowPonds, onShowPeriodic, onInsertChange, onLowerChange, onClose, onLayout, onFocus, onRootMove }) {
    if (mode !== 'article' && mode !== 'tree') return null;
    if (mode === 'tree' && (article.type !== 'resource' || !article.taxonomy)) return null;

    const branch = mode === 'tree';
    const primary = locale.current().primary;
    const original = article;
    const typed=!branch && article.schemaVersion===1 && Array.isArray(article.blocks);
    article = typed ? {...article,title:article.titles[primary]||article.titles[article.defaultLocale]} : localized(article);
    const coconut = !typed && !branch && article.id === 'coconut' && coconutText('overview', primary);
    const fallback = !typed && !branch && contentLanguage(article) !== primary;
    const stackBranch = branch && compact;

    let sourceReader;
    let sectionSet;
    if(typed) sectionSet={locale:primary,sections:[{id:'overview',title:article.title,paragraphs:[]}]};
    else if (!branch && growthModule) {
      try {
        sectionSet = growthModule.articleGrowthSections(original, primary, {
          languageData:window.NOMAD_ARTICLE_LANGUAGES,
          maizeForLocale:language => language === contentLanguage(article)
            ? growthModule.maizeFromReader(sourceReader ??= read(article, Boolean(onShowMap), articles, Boolean(onOpenArticle))) : null,
        });
      } catch (error) { console.warn('Article continuation unavailable', original.id, error); }
    }
    const foldout = !typed && !sectionSet && hasFoldout(article, mode);
    const resizable=!branch && !foldout && !measureOnly && !!a08 && !!growthModule?.attachHabitat;
    // Every catalog entry owns the same piece of paper. Content adapters
    // supply sections and optional tools, never dimensions or support poses.
    const growthRoot = typed || Boolean(sectionSet && !foldout);
    const modular=typed || Boolean(sectionSet && a08?.moduleGrid);
    const moduleOverview = modular && growthRoot;
    const hinged = Boolean(growthRoot);
    const size = stockUnit === 38 && foldout ? {width:570,height:608} : dimensions(article, mode);
    let foldoutHalf = stockUnit === 38 ? 304 : foldoutDefaultHalf;
    let width = branch ? (stackBranch ? compactWidth : branchWidth) : size.width;
    let top = sheetPosition?.y ?? (below ? y + cardHalfHeight + 23 : stackBranch ? y + cardHalfHeight - cardOverlap : y - cardHalfHeight);
    let left = sheetPosition?.x ?? (below || stackBranch ? x - width / 2 : x + cardHalfWidth + (branch ? -cardOverlap : 13));
    let elevation = Number.isFinite(savedElevation) && savedElevation >= stockElevation ? savedElevation
      : stockElevation + (elevationAt?.({x:left,y:top,width,height:branch ? 515 : size.height}) ?? 0);
    let anchor = stackBranch ? { x, y: top } : { x: left, y: top + cardHalfHeight };
    const paper = document.createElement('section');
    paper.className = `table-paper table-paper--${mode}${stackBranch ? ' table-paper--compact' : ''}${foldout ? ' table-paper--foldout' : ''}`;
    paper.classList.toggle('table-paper--growth-root',Boolean(growthRoot));
    paper.classList.toggle('table-paper--module-overview',moduleOverview);
    const domPads = !branch && !foldout && needsDomPads();
    paper.toggleAttribute('data-dom-pads', domPads);
    paper.dataset.paperCard = article.id;
    if(!branch)crease(paper,article.id,'root');
    paper.toggleAttribute('data-compact-stock', stockUnit !== 38);
    paper.toggleAttribute('data-hinged',hinged);
    paper.setAttribute('aria-labelledby', `${branch ? 'table-branch' : 'table-paper'}-heading-${article.id}`);
    Object.assign(paper.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
    paper.style.setProperty('--paper-elevation', `${elevation}px`);
    paper.innerHTML = `<div class="table-paper-surface">
      <div class="table-paper-toolbar">
        <button type="button" data-paper-control="close" data-paper-close aria-label="${t('reader.close')}"><span aria-hidden="true">←</span> ${t('reader.fold')}</button>
        ${foldout ? `<button type="button" class="foldout-toggle" data-foldout-lower-toggle aria-expanded="true" aria-controls="foldout-lower-${article.id}">${ui('lowerLeaf')} <span aria-hidden="true">↑</span></button>` : ''}
        ${branch || article.id === 'nomad101' ? '' : `<a data-paper-control="reference" href="../../index.html#${encodeURIComponent(article.id)}">${ui(article.type === 'substance' || article.atomicNumber || article.type === 'animal' ? 'readPrint' : 'lessonPrintPng')} <span aria-hidden="true">↗</span></a>`}
      </div>
      <div class="table-paper-content" lang="${branch ? primary : contentLanguage(article)}"></div>
    </div>`;
    const close=branch?paper.querySelector('[data-paper-close]'):stationeryFor(paper);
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
      lowerToggle.title=ui('foldLowerLeaf');
      lowerToggle.querySelector('span').textContent='↑';
      lowerToggle.setAttribute('aria-label',ui('foldLowerLeaf'));
      lowerToggle.addEventListener('click',() => setLowerOpen(!lowerOpen));
    } else if (typed) {
      content.lang=primary;
      const heading=document.createElement('h2');
      heading.id='table-paper-heading-'+article.id;
      heading.textContent=article.title;
      growthModule.mountBlocks(content,article.blocks,{locale:primary,defaultLocale:article.defaultLocale,
        level,layoutById,tools:measureOnly ? {} : tools});
      content.prepend(heading);
    } else if (growthRoot) {
      const overview = sectionSet.sections[0];
      const image = article.images?.[0];
      const range = overview.tool ? '' : minimap(article.id,Boolean(onShowMap));
      const summary = overview.paragraphs.map(line => `<p class="reader-summary">${escape(line)}</p>`).join('');
      const illustration = image && !article.atomicNumber ? `<img src="${escape(new URL(image,new URL('../../',location.href)).href)}" alt="${escape(article.imageAlt || ui('illustrationLabel',{title:overview.title}))}">` : '';
      const elementCaption = article.atomicNumber && image ? `<p data-article-block="overview.caption"><a href="${escape(new URL(image,new URL('../../',location.href)).href)}" target="_blank" rel="noopener noreferrer">${escape(article.imageAlt || overview.title)} ↗</a></p>` : '';
      content.lang = sectionSet.locale;
      content.innerHTML = `<header class="reader-heading" data-article-block="overview.title">
        <p class="reader-category">${escape(article.start || t({technology:'category.technologies',resource:'category.plant',bird:'category.bird',animal:'category.animal',substance:'category.substances'}[article.type]))}</p>
        <h2 id="table-paper-heading-${article.id}" data-paper-heading>${escape(overview.title)}</h2>
        ${overview.eyebrow ? `<p class="reader-names"><i lang="la">${escape(overview.eyebrow)}</i></p>` : ''}
      </header>
      ${moduleOverview ?
        `<div class="growth-root-intro"><div data-article-block="overview.body">${summary}</div></div>${range}` :
        `<div class="growth-root-intro"><div data-article-block="overview.body">${summary}</div><div>${illustration}${range}</div></div>`}
      ${elementCaption}${plantHeight(article)}${moduleOverview ? citationLinks(article) : ''}${moduleOverview ? relatedArticles(article,articles,Boolean(onOpenArticle)) : ''}`;
      if (article.id === 'sea-salt' && onShowPonds) {
        const pair = document.createElement('div');
        pair.className = 'salt-explorations';
        pair.dataset.articleBlock = 'overview.ponds';
        const labels = {
          ru:['Этапы добычи','7 фишек · Амед, Бали','Соляные пруды','3D-модель'],
          en:['Salt making','7 tokens · Amed, Bali','Salt ponds','3D model'],
          es:['Producción de sal','7 fichas · Amed, Bali','Salinas','Modelo 3D'],
          id:['Produksi garam','7 keping · Amed, Bali','Tambak garam','Model 3D'],
        }[sectionSet.locale] || ['Salt making','7 tokens · Amed, Bali','Salt ponds','3D model'];
        pair.innerHTML = `<button type="button" data-salt-process>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 13v8h12"/><circle cx="8" cy="8" r="5"/><circle cx="8" cy="22" r="5"/><circle cx="23" cy="22" r="5"/></svg>
          <span><strong>${labels[0]}</strong><small>${labels[1]}</small></span></button>
          <button type="button" data-foldout-ponds>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 11l14-7 14 7-14 7zM2 11v10l14 7 14-7V11M16 18v10M9 8l14 7"/></svg>
          <span><strong>${labels[2]}</strong><small>${labels[3]}</small></span></button>`;
        content.querySelector('.growth-root-intro').after(pair);
      }
      if (overview.tool === 'ionic-lattice') {
        nacl = window.NomadNaclSheet.create({article, onPeriodic:onShowPeriodic,
          onLift(active) {
            if ((!latticeAvailable && active) || lifted === active) return;
            lifted = active;
            refreshLattice();
          }});
        content.querySelector('.growth-root-intro').after(nacl.element);
        const technology=content.querySelector('.table-paper-relatives [data-paper-article="sea-salt"]');
        if(technology)technology.dataset.naclAction='sea-salt';
      }
      if(moduleOverview) growthModule.arrangeReader(content,sectionSet.locale,layoutById);
    } else if (coconut && primary !== 'ru') {
      paper.style.setProperty('--sheet-height', `${size.height}px`);
      content.append(coconutIntroduction(article, coconut, Boolean(onShowMap)));
    } else if (branch) content.innerHTML = plantBranch(article, articles, Boolean(onOpenArticle));
    else {
      paper.style.setProperty('--sheet-height', `${size.height}px`);
      if (article.id === 'nomad101') {
        content.innerHTML = `<h2 id="table-paper-heading-nomad101" data-paper-heading>${escape(article.title)}</h2>
          <p>${escape(article.summary)}</p>${article.topics.map(row => `<h3>${escape(row.label)}</h3><p>${escape(row.body)}</p>`).join('')}`;
      } else {
        const reader = sourceReader ?? read(article, Boolean(onShowMap), articles, Boolean(onOpenArticle));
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

    paper.querySelector('[data-salt-process]')?.addEventListener('click', () => onShowPonds('process'));
    paper.querySelector('[data-foldout-ponds]')?.addEventListener('click', event => {
      if (!onShowPonds || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      onShowPonds();
    });
    const fold=()=>onClose ? onClose() : dispose();
    const cornerControl=branch || measureOnly || resizable ? null : window.NomadPaperCorner(close,paper,()=>{snapshot=undefined;onLayout?.();},fold);
    if(resizable){
      close.hidden=true;
      close.addEventListener('click',fold);
    }
    if(branch)close.addEventListener('click',fold);
    paper.querySelector('[data-paper-map]')?.addEventListener('click', () => onShowMap?.(article.id));
    for (const button of paper.querySelectorAll('[data-paper-article]')) {
      button.addEventListener('click', () => onOpenArticle?.(button.dataset.paperArticle));
    }
    // IDs are scoped by data-paper-card and do not depend on translated text or page size.
    for (const [selector,id] of Object.entries({
      '.foldout-heading':'overview.title', '.foldout-panorama':'overview.image',
      '.foldout-stages':'overview.stages', '.foldout-region':'overview.region',
      '.foldout-insert':'overview.insert', '.sheet-height-facts':'overview.height',
      '.table-paper-map':'overview.map', '.table-paper-relatives':'overview.related',
      '.nacl-figure':'overview.lattice', '.reader-sources':'overview.sources',
    })) {
      const block=paper.querySelector(selector);
      if(block) block.dataset.articleBlock=id;
    }
    if (measureOnly) paper.classList.add("grid-paper-measure");
    layer.append(paper);
    if (foldout && stockUnit !== 38) {
      const lowerInk=paper.querySelector('.foldout-lower-ink');
      foldoutHalf=Math.max(foldoutHalf,lowerInk.offsetHeight+9);
      paper.style.setProperty('--foldout-half',`${foldoutHalf}px`);
    }
    const moduleFormat=moduleOverview && growthModule.overviewFormat(value=>{
      paper.style.width=`${value}px`;
      return paper.querySelector('.table-paper-surface').offsetHeight;
    },stockUnit);
    if (moduleFormat) {
      width=moduleFormat.width;
      paper.dataset.paperFormat=moduleFormat.id;
      paper.setAttribute('data-module-grid','');
      paper.style.height=`${moduleFormat.height}px`;
    }
    paper.style.width=`${width}px`;
    const measured = {width,height:foldout ? foldoutHalf*2 : paper.offsetHeight};
    if (measureOnly) {
      paper.remove();
      return measured;
    }
    if (gridPosition || (moduleFormat || grid?.enabled && modular) && onGrowthPlace && !Number.isFinite(savedElevation)) {
      const height=measured.height;
      const position=gridPosition ?? onGrowthPlace({...measured,
        savedPosition:Number.isFinite(savedElevation) ? {x:left,y:top} : undefined});
      if (!position && grid?.enabled && !Number.isFinite(savedElevation)) {
        paper.remove();
        return null;
      }
      if (position?.reserve && a08) {
        a08.initialReserve=position.reserve;
        paper.gridReserve=position.reserve;
      }
      if(position) {
        left=position.x; top=position.y;
        anchor={x:left,y:top+cardHalfHeight};
        elevation=stockElevation+(elevationAt?.({x:left,y:top,width,height})??0);
        Object.assign(paper.style,{left:`${left}px`,top:`${top}px`});
        paper.style.setProperty('--paper-elevation',`${elevation}px`);
      }
    }

    let height = 0;
    let resizing,selected=false,rotation=0,curl,rotating=false;
    let controls = [];
    let progress = 1;
    let snapshot;
    let growth;
    const controlNodes = [...paper.querySelectorAll('[data-paper-control]')]
      .filter(node=>!node.matches('.paper-bookmark'))
      .filter(node => !domPads || !node.closest('.table-paper-toolbar'));
    const currentHeight = () => foldout && !lowerOpen ? foldoutHalf : height;
    const rootId='growth/'+article.id+'/root';
    const sheetBounds = () => ({ x: left, y: top, width, height: currentHeight(),...(rotation ? {rotation}:{}),
      ...(a08 && !foldout ? {growthOwner:rootId} : {}) });
    const entryBounds = () => ({ x: left, y: top, width, height: branch ? Math.min(height, stackBranch ? 470 : 515) : currentHeight() });
    function mountGrowth() {
      const root = {...sheetBounds(),elevation};
      const position = growth?.position;
      growth?.dispose();
      try {
        growth = growthModule.createWorldGrowth({layer,articleId:article.id,sectionSet,root,layoutById,
          frameOverview:Boolean(growthRoot && content.querySelector('.sheet-height-source')),
          stockUnit,a08:growthRoot ? a08 : undefined,rootElement:paper,moduleFormat,
          card:{get x(){return (sourceCard?.x??x)-cardHalfWidth;},
            get y(){return (sourceCard?.y??y)-cardHalfHeight;},width:cardHalfWidth*2,height:cardHalfHeight*2},
          occupied:growthOccupied?.() ?? [], readOccupied:growthOccupied, canPlace:growthCanPlace,
          onLayout, onFocus:onGrowthFocus, onBlocked:onGrowthBlocked,onCursor:onGrowthCursor,
          onRequestOpen:onGrowthRequest,onCancelOpen:onGrowthCancel});
        growth?.setRootReady(progress >= .999);
        growth?.setWebGL(paper.classList.contains('has-webgl-paper'));
        if (position && progress >= .999) growth?.restore(position);
      } catch (error) { growth = undefined; console.warn('Could not arrange article continuation',original.id,error); }
    }
    const lowerReveal = () => lowerProgress * Math.max(0, (progress - .35) / .65);
    function foldoutFootprints() {
      const upper = Math.min(1, progress / .55);
      const lower = lowerReveal();
      const sheets = [];
      if (upper > .001) sheets.push({x:left, y:top, width:width * upper, height:foldoutHalf, elevation});
      if (lower > .001) {
        const angle = (1 - lower) * Math.PI / 2;
        sheets.push({x:left, y:top + foldoutHalf, width:width * upper,
          height:foldoutHalf * Math.cos(angle), elevation, slopeY:Math.tan(angle)});
      }
      return sheets;
    }

    function layout() {
      // Reuse the cached mesh until the source crosses a centre line.
      // On the salt spread the lower edge of the upper page is a hinge.
      if(!branch && !resizable){
        const right=(sourceCard?.x??x)<left+width/2;
        const bottom=!foldout && (sourceCard?.y??y)<top+height/2;
        const corner=(right?'r':'l')+(bottom?'b':'t');
        const place=()=>{
          close.dataset.corner=right?'right':'left';
          close.dataset.vertical=bottom?'bottom':'top';
          paper.dataset.turn=corner;
          snapshot=undefined;
        };
        if(cornerControl)cornerControl.relocate(corner,place);
        else if(paper.dataset.turn!==corner)place();
      }
      if (snapshot) return snapshot;
      let lattice;
      if (lifted && progress >= .999 && nacl.diagram.offsetWidth) {
        const diagram = localBox(nacl.diagram, paper);
        lattice = { ...diagram, x: left + diagram.x, y: top + diagram.y, elevation };
      }
      const bounds=sheetBounds();
      const upperBounds=foldout && {...bounds,height:foldoutHalf};
      return snapshot = { id: article.id, mode, compact: stackBranch, sheetBounds: bounds, entryBounds: entryBounds(),
        feed:mode==='article' && !foldout ? window.NomadLeafMotion.join(sheetBounds(),{
          x:(sourceCard?.x??x)-cardHalfWidth,y:(sourceCard?.y??y)-cardHalfHeight,width:cardHalfWidth*2,height:cardHalfHeight*2
        }) : undefined,
        anchor, progress, controls, elevation, lattice, paint, hinged, ink:paper.querySelector('.table-paper-surface'),
        habitat:resizable,selected,rotation,curl,rotating,
        foldout: foldout ? {height:foldoutHalf,
          upperFeed:window.NomadLeafMotion.join(upperBounds,{x:(sourceCard?.x??x)-cardHalfWidth,
            y:(sourceCard?.y??y)-cardHalfHeight,width:cardHalfWidth*2,height:cardHalfHeight*2}),
          lowerFeed:window.NomadLeafMotion.join({...upperBounds,y:top+foldoutHalf},upperBounds,'down'),
          lowerInk:spread.lower, upper:Math.min(1, progress / .55), lower:lowerReveal()} : undefined,
        footprints: foldout ? foldoutFootprints() : undefined };
    }

    function refreshLattice() {
      if (!paper.isConnected) return;
      snapshot = undefined;
      onLayout?.(layout());
    }

    function measure() {
      height = foldout ? foldoutHalf*2 : paper.offsetHeight;
      measureControls();
      snapshot = undefined;
      return layout();
    }

    function measureControls() {
      controls = controlNodes.map(node => ({ key: node.dataset.paperControl, ...localBox(node, paper) }))
        .filter(rect => rect.width && rect.height);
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
      lowerToggle.setAttribute('aria-label',ui(lowerOpen ? 'foldLowerLeaf' : 'unfoldLowerLeaf'));
      lowerToggle.title=lowerToggle.getAttribute('aria-label');
      lowerToggle.querySelector('span').textContent = lowerOpen ? '↑' : '↓';
      spread.lower.inert = true;
      if (lowerFrame) cancelAnimationFrame(lowerFrame);
      lowerFrame = 0;
      const apply = amount => {
        lowerProgress = amount;
        // WebGL can skip the DOM paint pass. Keep the live controls in sync.
        spread.lower.inert = !lowerOpen || lowerReveal() < .999;
        if(amount===target) growth?.resizeRoot?.(currentHeight(),elevation);
        snapshot = undefined;
        if (!paper.classList.contains('has-webgl-paper')) paint();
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
      body?.paint(null,progress>=.999);
      snapshot = undefined;
      growth?.setFamilyProgress(progress);
      if (progress < 1) {
        growth?.setControlsReady(false);
      }
      else {
        cornerControl?.settle();
        growth?.setRootReady(true);
        growth?.setControlsReady(true);
      }
      if (!paper.classList.contains('has-webgl-paper')) paint();
    }

    function paint() {
      paper.style.setProperty('--paper-progress', String(progress));
      const reveal = Math.max(0, (progress - .78) / .22);
      paper.style.setProperty('--paper-ink-opacity', String(reveal * reveal * (3 - 2 * reveal)));
      if (foldout) paintFoldout();
      paper.dataset.unfolding = String(progress < .999);
    }

    function setWebGL(enabled) {
      paper.classList.toggle('has-webgl-paper', enabled);
      growth?.setWebGL(enabled);
      if (!enabled) paint();
    }

    function setLatticeAvailable(enabled) {
      if (!nacl || latticeAvailable === enabled) return;
      latticeAvailable = enabled;
      if (!enabled) lifted = false;
      nacl.setWebGL(enabled);
      if (!enabled) nacl.setLifted(false);
      // Switching between the printed caption and active controls reflows
      // later links without necessarily changing the outer sheet size.
      measureControls();
      snapshot = undefined;
    }

    const observer = typeof ResizeObserver === 'function' && new ResizeObserver(() => {
      if (!paper.isConnected) { observer.disconnect(); return; }
      const previousHeight = height;
      onLayout?.(measure());
      if(resizable && paper.hasAttribute('data-root-sized'))return;
      if (!typed && growth && previousHeight !== height && !growth.snapshots().length && progress >= .999) mountGrowth();
    });
    observer?.observe?.(paper);
    if(controlNodes.length)observer?.observe?.(content);
    if (onFocus) paper.addEventListener('focusin', event => {
      const target = event.target.closest('a, button');
      if (!target?.matches(':focus-visible')) return;
      const rect = localBox(target, paper);
      onFocus({ ...rect, x: left + rect.x, y: top + rect.y, elevation });
    });
    measure();
    if (sectionSet && !typed) mountGrowth();
    // A journal cover remains an independent sheet. Its extensions keep
    // their own poses and reconnect at their new shared edges on release.
    let body, beforeMove;
    if (!branch && !foldout && a08 && window.NomadA08?.attach) {
      const read=()=>({...sheetBounds(),elevation});
      const update=(rect,dynamic=false)=>{
        left=rect.x; top=rect.y; elevation=Math.max(stockElevation,rect.elevation);
        anchor={x:left,y:top+cardHalfHeight};
        snapshot=undefined;
        Object.assign(paper.style,{left:left+'px',top:top+'px'});
        paper.style.setProperty('--paper-elevation',elevation+'px');
        if(!dynamic){
          const old=beforeMove;
          beforeMove=undefined;
          if(old && (old.x!==left || old.y!==top)){
            a08.initialReserve=undefined;
            a08.rememberSheet?.(body,()=>update(old));
          }
          onRootMove?.(left,top,elevation);
        }
        if(growth?.moveRoot)growth.moveRoot(read(),dynamic);
        else onLayout?.();
      };
      body=window.NomadA08.attach({element:paper,layer,id:rootId,locale:primary,
        read,update,anchors:()=>growth?.rootAnchors?.()??[],grid:stockUnit,world:{...a08,velocity:()=>undefined},
        links:()=>growth?.rootLinks?.()??[{x:(sourceCard?.x??x)-95,y:(sourceCard?.y??y)-152,width:190,height:304}],
        panelId:'root',snapGuides:{
          show:(...args)=>growth?.snapGuides?.show(...args),
          clear:(...args)=>growth?.snapGuides?.clear(...args),
          resolve:(...args)=>growth?.snapGuides?.resolve(...args)??{},
        },
        canAlign:pose=>!growthCanPlace || growthCanPlace([pose],rootId,true),
        canGrab:()=>progress>=.999 && !growth?.animating,
        onGrip:()=>onGrowthCancel?.(),onMoveStart:()=>{beforeMove=read();}});
    }
    if(resizable && body){
      const surface=paper.querySelector('.table-paper-surface');
      const levelMark=document.createElement('span');
      levelMark.className='habitat-level';
      levelMark.hidden=true;
      surface.append(levelMark);
      paper.dataset.habitat='';
      const read=()=>({...sheetBounds(),elevation,rotation});
      const baseline={width,height};
      const paragraphs=[];
      // Keep local examples on their own explicit tab. Material here comes
      // from the current translation, without rebuilding links or controls.
      if(moduleOverview && !typed)for(const section of sectionSet.sections.slice(1)){
        if(section.id==='regional-example'||section.kind==='applications'||section.kind==='procedure')continue;
        const lines=section.overviewParagraphs ?? (section.id==='habitat'?section.paragraphs.slice(0,1):section.paragraphs);
        // The extracted sheet keeps its complete text and source offsets.
        const lead=sectionSet.sections[0].paragraphs[0]?.trim();
        const additional=lines.map((text,i)=>!i && lead && text.startsWith(lead)
          ? text.slice(lead.length).trimStart() : text).filter(Boolean);
        for(const [i,text] of additional.entries()){
          const p=document.createElement('p');
          p.className='root-detail';
          if(!i){
            const strong=document.createElement('strong');
            strong.textContent=section.title;
            p.append(strong);
          }
          p.append(document.createTextNode(text));
          p.hidden=true;
          paragraphs.push(p);
          content.append(p);
        }
      }
      const baseRows=moduleOverview && !typed ? [...content.children].filter(row=>
        !row.matches('.root-detail,.reader-heading') && !row.querySelector('.reader-heading')) : [];
      const summary=content.querySelector('.growth-root-intro .reader-summary');
      const sentences=summary?.textContent.split(/(?<=[.!?])\s+/u)??[];
      function fit(){
        let count=0;
        for(const row of [...baseRows,...paragraphs])row.hidden=true;
        if(sentences.length>1)summary.textContent=sentences.join(' ');
        const fits=()=>content.offsetTop+content.scrollHeight<=height-4 && content.scrollWidth<=content.clientWidth+1;
        paper.removeAttribute('data-root-compact');
        if(!fits()){
          paper.dataset.rootCompact='';
          const title=content.querySelector('.reader-heading h2');
          if(title){
            const line=parseFloat(getComputedStyle(title).lineHeight);
            const lines=Math.max(1,Math.floor((height-content.offsetTop-48)/line));
            title.style.setProperty('--root-lines',lines);
          }
        }
        for(const row of baseRows){
          row.hidden=false;
          if(summary && row.contains(summary)){
            for(let n=sentences.length-1;n>0 && !fits();n--)summary.textContent=sentences.slice(0,n).join(' ');
          }
          if(!fits() && !row.matches('[data-warning],.warning') && !row.querySelector('[data-warning],.warning')){
            row.hidden=true;
          }else if(!row.matches('.module-citations,.table-paper-relatives,[data-paper-map]'))count++;
        }
        if(width*height>baseline.width*baseline.height){
          for(const p of paragraphs){
            p.hidden=false;
            if(!fits()){p.hidden=true;break;}
            count++;
          }
        }
        levelMark.textContent='L'+Math.min(10,count);
        if(!baseRows.length && !paragraphs.length)levelMark.textContent='';
      }
      function apply(rect,nextCurl,turn=false,dynamic=true){
        const changed=width!==rect.width || height!==rect.height;
        width=rect.width;height=rect.height;
        left=rect.x;top=rect.y;elevation=rect.elevation;
        rotation=rect.rotation||0;curl=nextCurl;rotating=turn;
        anchor={x:left,y:top+cardHalfHeight};
        if(changed)paper.dataset.rootSized='';
        Object.assign(paper.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px',
          transformOrigin:'center',transform:'translateZ(var(--paper-elevation)) rotate('+rotation+'rad)'});
        paper.style.setProperty('--paper-elevation',elevation+'px');
        if(changed){
          fit();
          // Publish the reflowed links and their raised 3D pads in the same pose.
          measureControls();
        }
        snapshot=undefined;
        if(growth)growth.moveRoot(read(),dynamic);
        else onLayout?.();
      }
      function save(rect){
        apply(rect,undefined,false,false);
        onRootMove?.(left,top,elevation,{w:width,h:height,...(rotation?{rotation}:{})});
      }
      resizing=growthModule.attachHabitat({entry:{element:paper,surface,minWidth:275,habitat:{level:levelMark}},
        locale:primary,world:a08,read,
        begin(){
          if(progress<.999 || growth?.animating || paper.hidden)return false;
          body.freeze();onGrowthCancel?.();
          return true;
        },
        select(value){
          if(selected===value)return;
          selected=value;paper.toggleAttribute('data-habitat-selected',value);
          snapshot=undefined;onLayout?.();
        },
        clear:()=>growth?.snapGuides?.clear('root'),
        snap:rect=>rect,
        preview:apply,
        cancel:initial=>apply(initial,undefined,false,false),
        commit(initial,rect){
          save(rect);
          a08.rememberSheet?.(body,()=>save(initial));
        },
        close(initial){
          apply(initial,undefined,false,false);
          fold();
        }
      });
      if(rootSize && rootSize.w>=230 && rootSize.h>=178 && rootSize.w<=1080 && rootSize.h<=900){
        apply({...read(),width:Math.max(275,rootSize.w),height:rootSize.h,rotation:rootSize.rotation||0},undefined,false,false);
      }
    }
    if(cornerControl)requestAnimationFrame(()=>{if(progress===1)cornerControl.settle();});

    function dispose() {
      resizing?.dispose();
      if(body){a08.forgetSheet?.(body);body.dispose();}
      cornerControl?.cancel();
      if (lowerFrame) cancelAnimationFrame(lowerFrame);
      observer?.disconnect?.();
      growth?.dispose();
      paper.remove();
    }

    return {
      element: paper,
      actions:growthModule?.paperActions?.(paper) ?? [],
      get bounds() {
        const cx=sourceCard?.x??x, cy=sourceCard?.y??y;
        const x0 = Math.min(left, cx - cardHalfWidth);
        const y0 = Math.min(top, cy - cardHalfHeight);
        return { x: x0, y: y0, width: Math.max(left + width, cx + cardHalfWidth) - x0,
          height: Math.max(top + currentHeight(), cy + cardHalfHeight) - y0 };
      },
      familyTranslation() {
        const x0=left,y0=top,z0=elevation,initial=growth;
        const children=growth?.familyTranslation();
        const panel=this;
        const origin={...panel.origin};
        return {
          valid:()=>initial===growth && (!children || children.valid()),
          allowed:(x,y)=>Math.max(Math.abs(x0+x),Math.abs(y0+y))<=100000 && (!children || children.allowed(x,y)),
          paint(dx,dy,commit) {
            left=x0+dx;top=y0+dy;elevation=z0;
            anchor={x:left,y:top+cardHalfHeight};
            snapshot=undefined;
            Object.assign(paper.style,{left:left+'px',top:top+'px'});
            if(commit){
              Object.assign(panel.origin,origin,{x:sourceCard.x,y:sourceCard.y,sheetPosition:{x:left,y:top}});
              if(origin.gridReserve)panel.origin.gridReserve={...origin.gridReserve,x:origin.gridReserve.x+dx,y:origin.gridReserve.y+dy};
            }
            if(children)children.paint(dx,dy);
            else onLayout?.();
          }
        };
      },
      get sheetBounds() { return sheetBounds(); },
      get entryBounds() { return entryBounds(); },
      get insertOpen() { return spread?.insertOpen ?? false; },
      setInsertOpen(value, notify) { spread?.setInsertOpen(value, notify); },
      get lowerOpen() { return foldout ? lowerOpen : undefined; },
      setLowerOpen,
      get growth() { return growth; },
      measure, layout, setProgress, setWebGL, setLatticeAvailable, dispose,
    };
  }

  function mountGestureHelp(paper, anchor, { obstacles, onLayout, onFocus }) {
    const closeButton = paper.querySelector('[data-paper-control="close"]');
    let progress = 0;
    let bounds;
    let controls;
    let snapshot;

    function paint() {
      paper.style.setProperty('--paper-progress', String(progress));
      const reveal = Math.max(0, (progress - .78) / .22);
      paper.style.setProperty('--paper-ink-opacity', String(reveal * reveal * (3 - 2 * reveal)));
      paper.dataset.unfolding = String(progress < .999);
    }

    function measure(reposition = false) {
      const width = paper.offsetWidth;
      const height = paper.offsetHeight;
      if (!width || !height) return;
      const y = anchor.y + anchor.height + 24;
      const center = anchor.x + (anchor.width - width) / 2;
      let x = bounds?.x ?? center;
      if (reposition || width !== bounds?.width || height !== bounds?.height) {
        const gap = 14;
        const row = obstacles().filter(box => box.top < y + height + gap && box.bottom > y - gap);
        const candidates = [center, ...row.flatMap(box => [box.left - width - gap, box.right + gap])];
        x = candidates.sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
          .find(left => row.every(box => left + width <= box.left - gap || left >= box.right + gap)) ?? center;
      }
      const box = localBox(closeButton, paper);
      const previous = controls?.[0];
      if (x === bounds?.x && width === bounds.width && height === bounds.height &&
          Object.keys(box).every(key => box[key] === previous?.[key])) return;
      paper.style.left = x + 'px';
      paper.style.top = y + 'px';
      bounds = { x, y, width, height };
      controls = [{ key: 'close', ...box }];
      snapshot = undefined;
    }

    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        if (paper.hidden) return;
        const previous = bounds;
        measure();
        if (previous !== bounds) onLayout();
      }).observe(paper);
    }
    paper.addEventListener('focusin', event => {
      const target = event.target.closest('a, button');
      if (!target?.matches(':focus-visible')) return;
      const box = localBox(target, paper);
      onFocus({ ...box, x: bounds.x + box.x, y: bounds.y + box.y, elevation: stockElevation });
    });

    return {
      element: paper,
      mode: 'help',
      show() {
        paper.hidden = false;
        paper.inert = false;
        measure(true);
        paint();
      },
      layout() {
        snapshot ??= { id: 'table-gestures', mode: 'help', compact: false, sheetBounds: bounds,
          elevation: stockElevation, progress, controls, paint };
        return snapshot;
      },
      setProgress(value) {
        progress = value;
        snapshot = undefined;
        if (!paper.classList.contains('has-webgl-paper')) paint();
      },
      setWebGL(enabled) {
        paper.classList.toggle('has-webgl-paper', enabled);
        if (!enabled) paint();
      },
      dispose() {
        paper.hidden = true;
        paper.inert = true;
      },
    };
  }

  window.NomadTablePapers = { open, dimensions, mountGestureHelp, hasMovableGrowth, crease, selectArticle };
})();
