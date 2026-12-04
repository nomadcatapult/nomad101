'use strict';

(() => {
  const filters = [
    ['all', 'Все'],
    ['resource', 'Растения'],
    ['bird', 'Птицы'],
    ['animal', 'Животные'],
    ['technology', 'Технологии'],
    ['substance', 'Вещества'],
    ['mine', 'Мои'],
  ];
  const kinds = {
    resource: {ru: 'Флора', en: 'FLORA', id: 'Flora'},
    bird: {ru: 'Фауна', en: 'FAUNA', id: 'Fauna'},
    animal: {ru:'Животные', en:'ANIMALS', id:'Satwa', es:'ANIMALES'},
    technology: {ru: 'Технологии', en: 'TECHNOLOGY', id: 'Teknologi'},
    substance: {ru: 'Вещества', en: 'SUBSTANCES', id: 'Zat'},
  };
  const statusLabels = {
    seen: {ru: 'Открыта', en: 'Opened', id: 'Dibuka'},
    learned: {ru: 'Изучена', en: 'Studied', id: 'Dipelajari'},
    verified: {ru: 'Проверено', en: 'Verified', id: 'Terverifikasi'},
  };
  const plural = new Intl.PluralRules('ru');
  const cardNouns = {one: 'карточка', few: 'карточки', many: 'карточек'};
  const recordNouns = {one: 'запись', few: 'записи', many: 'записей'};
  const pageSize = 48;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));

  function normalize(value) {
    return String(value ?? '').normalize('NFKD').toLocaleLowerCase('ru')
      .replace(/\p{Mark}/gu, '').replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
  }

  function resultText(count, total) {
    if (count !== total) return `${count} из ${total} карточек`;
    return `${count} ${cardNouns[plural.select(count)]}`;
  }

  function matches(card, filter, terms) {
    const kindMatches = filter === 'all' || filter === card.kind || (filter === 'mine' && card.status !== 'new');
    return kindMatches && terms.every(term => card.names.includes(term));
  }

  function knowledgeIndicator(status, code) {
    const label = Object.hasOwn(statusLabels, status) ? statusLabels[status][code] : undefined;
    return label ? `<span class="deck-knowledge" role="img" aria-label="${escape(label)}" title="${escape(label)}"></span>` : '';
  }

  function updateCardStatus(link, status) {
    const band = link.querySelector('.deck-card-band');
    link.closest('.deck-item').dataset.knowledge = status;
    band.querySelector('.deck-knowledge')?.remove();
    band.insertAdjacentHTML('beforeend', knowledgeIndicator(status, band.lang));
  }

  function cardLink(article, name, status, {id, current, href = `#${encodeURIComponent(article.id)}`} = {}) {
    const kind = Object.hasOwn(kinds, article.type) ? article.type : '';
    const art = kind === 'technology' ? article.images?.at(-1) : article.images?.[0];
    const plate = typeof art === 'string' && (art.startsWith('data:image/jpeg;base64,') ||
      /^assets\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.jpe?g$/i.test(art) || /^cards\/[a-z0-9-]+\/assets\/cover\.webp$/.test(art))
      ? `<img src="${escape(art)}" alt="" loading="lazy" decoding="async">`
      : '<span class="deck-no-art">Иллюстрация готовится</span>';
    const code = ['ru', 'en', 'id', 'es'].includes(name?.code) ? name.code : 'ru';
    const title = escape(name?.name ?? article.displayTitle ?? article.title);
    const formula = article.formula ? `<span class="deck-formula">${escape(article.formula)}</span>` : '';
    const anchorId = id == null ? '' : ` id="${escape(id)}"`;
    const selection = current ? ' aria-current="true"' : '';

    return `<a class="deck-card" href="${escape(href)}"${anchorId}${selection}>
        <div class="deck-card-band" lang="${code}">
          <span class="deck-kind">${kinds[kind]?.[code] || kinds[kind]?.ru || ''}</span>
          ${knowledgeIndicator(status, code)}
        </div>
        <div class="deck-plate">${plate}</div>
        <div class="deck-copy">
          <div class="deck-title-well">
            <h2 lang="${code}" title="${title}">${title}</h2>${formula}
          </div>
        </div>
      </a>`;
  }

  function cardMarkup({article, name, kind, status, note}, showSample) {
    const records = article.localSample?.records;
    const sample = showSample && Number.isSafeInteger(records)
      ? `<p class="deck-sample">${records} ${recordNouns[plural.select(records)]} в выборке</p>`
      : note ? `<p class="deck-sample">${escape(note)}</p>` : '';

    return `<li class="deck-item" data-kind="${kind}" data-knowledge="${status}">
      ${cardLink(article, name, status)}
      ${sample}
    </li>`;
  }

  function emptyMessage(filter, terms) {
    if (terms.length) return 'По этому названию ничего не найдено.';
    if (filter === 'mine') return 'Открой статью, чтобы она появилась в твоей коллекции.';
    return 'В этой подборке пока нет карточек выбранного типа.';
  }

  function moreText(count) {
    return `Показать ещё ${Math.min(count, pageSize)}`;
  }

  function create({articles, primary, progress = () => 'new', kindFilter = 'all', query = '', showSample = false, locationNote, visibleLimit = pageSize}) {
    const singleKind = articles.length > 0 && articles.every(article => article.type === articles[0].type);
    const availableFilters = showSample || singleKind ? filters.filter(([id]) => id === 'all' || id === 'mine')
      : filters.filter(([id]) => !['animal','substance'].includes(id) || articles.some(article => article.type === id));
    const filter = availableFilters.some(([id]) => id === kindFilter) ? kindFilter : 'all';
    const terms = normalize(query).split(' ').filter(Boolean);
    const cards = articles.map(article => {
      const name = primary(article) || {code: 'ru', name: article.title};
      const latin = article.scientific || article.taxonomy?.species;
      const status = progress(article.id);
      return {
        article, name,
        kind: Object.hasOwn(kinds, article.type) ? article.type : '',
        status: Object.hasOwn(statusLabels, status) ? status : 'new',
        note: locationNote?.(article),
        names: normalize([article.title, article.formula, ...(article.aliases ?? []),
          article.english, article.indonesian, article.spanish, latin, name.name].filter(Boolean).join(' ')),
      };
    });
    const results = cards.filter(card => matches(card, filter, terms));
    const count = results.length;
    const buttons = availableFilters.map(([id, label]) =>
      `<button type="button" data-filter="${id}" aria-pressed="${id === filter}">${id === 'animal' ? window.NomadLocale?.t('category.animals') ?? label : label}</button>`
    ).join('');

    const markup = `<section class="collection-deck" data-kind-filter="${filter}">
      <div class="deck-tools">
        <div class="deck-filters" role="group" aria-label="Фильтр коллекции">${buttons}</div>
        <label class="deck-search">
          <span class="deck-search-label">${escape(window.NomadLocale?.t('search.heading') ?? 'Поиск')}</span>
          <input type="search" value="${escape(query)}" placeholder="Найти по названию" autocomplete="off">
        </label>
      </div>
      <p class="deck-count" role="status">${resultText(count, cards.length)}</p>
      <ul class="deck-grid" aria-label="Карточки коллекции">${results.slice(0, visibleLimit).map(card => cardMarkup(card, showSample)).join('')}</ul>
      <p class="deck-empty"${count ? ' hidden' : ''}>${emptyMessage(filter, terms)}</p>
      <button type="button" class="outline deck-more"${count <= visibleLimit ? ' hidden' : ''}>${count > visibleLimit ? moreText(count - visibleLimit) : ''}</button>
    </section>`;
    return {markup, bind: (container, options) => bind(container, {cards, results, visibleLimit, showSample, ...options})};
  }

  function fitTitle(title) {
    const well = title.parentElement;
    const width = well.clientWidth;
    const wellHeight = well.clientHeight;
    const height = wellHeight - (well.querySelector('.deck-formula')?.offsetHeight ?? 0);
    if (!width || !height) return;
    const bounds = well.getBoundingClientRect();
    const scaleX = bounds.width / width;
    const scaleY = bounds.height / wellHeight;
    if (!scaleX || !scaleY) return;
    const textRange = document.createRange();
    textRange.selectNodeContents(title);

    const minimum = 14;
    const maximum = Math.min(118, Math.max(minimum, Math.floor(width * .28)));
    function fits(size) {
      title.style.fontSize = `${size}px`;
      const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
      const textBounds = textRange.getBoundingClientRect();
      return title.getBoundingClientRect().height <= Math.min(height, lineHeight * 2) * scaleY + .5 * scaleY &&
        textBounds.left >= bounds.left - .5 * scaleX && textBounds.right <= bounds.right + .5 * scaleX;
    }

    delete title.dataset.overflow;
    delete title.dataset.compact;
    if (!fits(minimum)) {
      title.dataset.compact = '';
      if (!fits(minimum)) {
        title.dataset.overflow = '';
        return;
      }
    }

    let lower = minimum;
    let upper = maximum;
    while (lower < upper) {
      const size = Math.ceil((lower + upper) / 2);
      if (fits(size)) lower = size;
      else upper = size - 1;
    }
    title.style.fontSize = `${lower}px`;
  }

  const fitting = new WeakSet();
  const awaitingFonts = new WeakSet();
  let sizeObserver;
  let observedDeck;

  function scheduleFit(container) {
    if (!container.isConnected || fitting.has(container)) return;
    fitting.add(container);
    requestAnimationFrame(() => {
      fitting.delete(container);
      if (container.isConnected) container.querySelectorAll('.deck-item:not([hidden]) .deck-title-well h2').forEach(fitTitle);
    });
  }

  function layoutTitles(container) {
    if (!container?.isConnected) return;
    scheduleFit(container);
    if (awaitingFonts.has(container)) return;
    awaitingFonts.add(container);
    document.fonts?.ready.then(() => scheduleFit(container));
  }

  function bind(container, {cards, results, visibleLimit, showSample, onChange}) {
    const deck = container?.matches('.collection-deck') ? container : container?.querySelector('.collection-deck');
    if (!deck || deck.dataset.bound) return;
    deck.dataset.bound = 'true';

    const search = deck.querySelector('.deck-search input');
    const group = deck.querySelector('.deck-filters');
    const count = deck.querySelector('.deck-count');
    const empty = deck.querySelector('.deck-empty');
    const grid = deck.querySelector('.deck-grid');
    const more = deck.querySelector('.deck-more');

    function finishUpdate() {
      const remaining = results.length - visibleLimit;
      more.hidden = remaining <= 0;
      if (remaining > 0) more.textContent = moreText(remaining);
      onChange?.({kindFilter: deck.dataset.kindFilter, query: search.value, visibleLimit});
      scheduleFit(deck);
    }

    function update() {
      const kindFilter = deck.dataset.kindFilter;
      const terms = normalize(search.value).split(' ').filter(Boolean);
      results = cards.filter(card => matches(card, kindFilter, terms));
      visibleLimit = pageSize;
      grid.innerHTML = results.slice(0, visibleLimit).map(card => cardMarkup(card, showSample)).join('');
      count.textContent = resultText(results.length, cards.length);
      empty.hidden = results.length > 0;
      if (!results.length) empty.textContent = emptyMessage(kindFilter, terms);
      finishUpdate();
    }

    group.addEventListener('click', event => {
      const button = event.target.closest('[data-filter]');
      if (!button || button.dataset.filter === deck.dataset.kindFilter) return;
      group.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      deck.dataset.kindFilter = button.dataset.filter;
      update();
    });
    search.addEventListener('input', update);
    more.addEventListener('click', () => {
      const firstNew = grid.children.length;
      const next = results.slice(visibleLimit, visibleLimit + pageSize);
      grid.insertAdjacentHTML('beforeend', next.map(card => cardMarkup(card, showSample)).join(''));
      visibleLimit += pageSize;
      finishUpdate();
      grid.children[firstNew]?.querySelector('a')?.focus({preventScroll: true});
    });
    if (typeof ResizeObserver === 'function') {
      sizeObserver ??= new ResizeObserver(entries => {
        for (const {target} of entries) {
          if (target.isConnected) {
            scheduleFit(target);
          } else {
            sizeObserver.unobserve(target);
            if (observedDeck === target) observedDeck = undefined;
          }
        }
      });
      if (observedDeck) sizeObserver.unobserve(observedDeck);
      observedDeck = deck;
      sizeObserver.observe(deck);
    }
    layoutTitles(deck);
  }

  window.NomadCollection = {create, cardLink, updateCardStatus, layoutTitles};
})();
