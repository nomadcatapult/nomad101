'use strict';

(() => {
  const articleWidth = 640;
  const branchWidth = 680;
  const compactWidth = 360;
  const cardHalfWidth = 95;
  const cardHalfHeight = 152;
  const cardOverlap = 12;
  const elevation = 2.4;
  const labels = { order: 'Порядок', family: 'Семейство', genus: 'Род' };
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);

  function minimap(id, showMap) {
    const data = window.NOMAD_PLANT_RANGES;
    const layers = data?.species[id]?.layers;
    const land = window.NOMAD_WORLD_LAND;
    if (!layers || !land) return '';

    const layerLabels = { native: 'Естественный ареал', introduced: 'Заносное распространение' };
    const present = Object.entries(layerLabels).filter(([kind]) => layers[kind]?.length);
    if (!present.length) return '';

    const areas = present.map(([kind]) => {
      const paths = layers[kind].filter((code) => data.areas[code]).map((code) => `<path d="${escape(data.areas[code])}"/>`).join('');
      return `<g class="table-paper-${kind}">${paths}</g>`;
    }).join('');
    const legend = present.map(([kind, label]) => `<span><i class="table-paper-${kind}" aria-hidden="true"></i>${label}</span>`).join('');
    return `<figure class="table-paper-map">
      <svg viewBox="-185 -85 370 153" role="img" aria-label="Ареал по ботаническим районам">
        <path class="table-paper-land" d="${escape(land)}"/>
        ${areas}
      </svg>
      <figcaption>${legend}${showMap ? '<button type="button" data-paper-control="map" data-paper-map>На карте <span aria-hidden="true">↗</span></button>' : ''}</figcaption>
    </figure>`;
  }

  function relatedArticles(article, articles, canOpen) {
    const ids = new Set(article.relatedIds ?? []);
    if (article.id === 'coconut') ids.add('sea-salt');
    if (article.id === 'sea-salt') ids.add('coconut');
    const entries = articles.filter(entry => ids.has(entry.id));
    const label = 'Связанные статьи';
    return entries.length ? `<section class="reader-section table-paper-relatives"><h3>${label}</h3>
      <ul>${entries.map(entry => `<li>${speciesLabel(entry, canOpen)}</li>`).join('')}</ul></section>` : '';
  }

  function read(article, showMap, articles, canOpen) {
    const template = document.createElement('template');
    template.innerHTML = window.NomadExpeditionReader(article, { base: '../../' });
    const content = template.content.querySelector('article');
    content.setAttribute('aria-labelledby', 'table-paper-heading');
    content.querySelector('h2').id = 'table-paper-heading';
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
      <h2 id="table-paper-heading" tabindex="-1">Ветвь растений</h2>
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

  function open(layer, { article, mode, x, y, compact = false, articles = window.NOMAD_CONTENT?.articles ?? [],
    onOpenArticle, onShowMap, onClose, onLayout, onFocus }) {
    if (mode !== 'article' && mode !== 'tree') return null;
    if (mode === 'tree' && (article.type !== 'resource' || !article.taxonomy)) return null;

    const branch = mode === 'tree';
    const width = compact ? compactWidth : branch ? branchWidth : articleWidth;
    const top = compact ? y + cardHalfHeight - cardOverlap : y - cardHalfHeight;
    const left = compact ? x - width / 2 : x + cardHalfWidth - cardOverlap;
    const anchor = compact ? { x, y: top } : { x: left, y: top + cardHalfHeight };
    const paper = document.createElement('section');
    paper.className = `table-paper table-paper--${mode}${compact ? ' table-paper--compact' : ''}`;
    paper.setAttribute('aria-labelledby', 'table-paper-heading');
    Object.assign(paper.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
    paper.innerHTML = `<div class="table-paper-surface">
      <div class="table-paper-toolbar">
        <button type="button" data-paper-control="close" data-paper-close aria-label="Свернуть лист"><span aria-hidden="true">←</span> Свернуть</button>
        ${branch ? '' : `<a data-paper-control="reference" href="../../index.html#${encodeURIComponent(article.id)}">Урок, печать и PNG <span aria-hidden="true">↗</span></a>`}
      </div>
      <div class="table-paper-content"></div>
    </div>`;
    const content = paper.querySelector('.table-paper-content');
    if (branch) content.innerHTML = plantBranch(article, articles, Boolean(onOpenArticle));
    else content.append(read(article, Boolean(onShowMap), articles, Boolean(onOpenArticle)));
    window.NomadPlantDepth?.bind(content, article.id);

    paper.querySelector('[data-paper-close]').addEventListener('click', () => onClose ? onClose() : dispose());
    paper.querySelector('[data-paper-map]')?.addEventListener('click', () => onShowMap?.(article.id));
    for (const button of paper.querySelectorAll('[data-paper-article]')) {
      button.addEventListener('click', () => onOpenArticle?.(button.dataset.paperArticle));
    }
    layer.append(paper);

    let height = 0;
    let controls = [];
    let progress = 1;
    const controlNodes = [...paper.querySelectorAll('[data-paper-control]')];
    const sheetBounds = () => ({ x: left, y: top, width, height });
    const entryBounds = () => ({ x: left, y: top, width, height: Math.min(height, compact ? 470 : 515) });

    function layout() {
      return { id: article.id, mode, compact, sheetBounds: sheetBounds(), entryBounds: entryBounds(),
        anchor, progress, controls, elevation };
    }

    function measure() {
      height = paper.offsetHeight;
      controls = controlNodes.map(node => ({ key: node.dataset.paperControl, ...localBox(node, paper) }))
        .filter(rect => rect.width && rect.height);
      return layout();
    }

    function setProgress(value) {
      progress = Math.max(0, Math.min(1, value));
      paper.style.setProperty('--paper-progress', String(progress));
      const reveal = Math.max(0, (progress - .78) / .22);
      paper.style.setProperty('--paper-ink-opacity', String(reveal * reveal * (3 - 2 * reveal)));
      paper.dataset.unfolding = String(progress < .999);
    }

    function setWebGL(enabled) {
      paper.classList.toggle('has-webgl-paper', Boolean(enabled));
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
      observer?.disconnect?.();
      paper.remove();
    }

    return {
      element: paper,
      get bounds() {
        const x0 = Math.min(left, x - cardHalfWidth);
        const y0 = Math.min(top, y - cardHalfHeight);
        return { x: x0, y: y0, width: Math.max(left + width, x + cardHalfWidth) - x0,
          height: Math.max(top + height, y + cardHalfHeight) - y0 };
      },
      get sheetBounds() { return sheetBounds(); },
      get entryBounds() { return entryBounds(); },
      measure, layout, setProgress, setWebGL, dispose,
    };
  }

  window.NomadTablePapers = { open };
})();
