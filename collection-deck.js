'use strict';

(() => {
  const filters = [
    ['all', 'Все'],
    ['resource', 'Растения'],
    ['bird', 'Птицы'],
    ['technology', 'Технологии'],
    ['mine', 'Мои'],
  ];
  const kinds = {
    resource: {ru: 'Флора', en: 'FLORA', id: 'Flora'},
    bird: {ru: 'Фауна', en: 'FAUNA', id: 'Fauna'},
    technology: {ru: 'Технологии', en: 'TECHNOLOGY', id: 'Teknologi'},
  };
  const statusLabels = {
    seen: {ru: 'Открыта', en: 'Opened', id: 'Dibuka'},
    learned: {ru: 'Изучена', en: 'Studied', id: 'Dipelajari'},
    verified: {ru: 'Проверено', en: 'Verified', id: 'Terverifikasi'},
  };
  const plural = new Intl.PluralRules('ru');
  const cardNouns = {one: 'карточка', few: 'карточки', many: 'карточек'};
  const recordNouns = {one: 'запись', few: 'записи', many: 'записей'};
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

  function cardMarkup({article, name, kind, names, status}, hidden, showSample) {
    const art = kind === 'technology' ? article.images?.at(-1) : article.images?.[0];
    const plate = typeof art === 'string' && (art.startsWith('data:image/jpeg;base64,') || /^assets\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.jpe?g$/i.test(art))
      ? `<img src="${escape(art)}" alt="" loading="lazy" decoding="async">`
      : '<span class="deck-no-art">Иллюстрация готовится</span>';
    const code = ['ru', 'en', 'id'].includes(name.code) ? name.code : 'ru';
    const statusLabel = statusLabels[status]?.[code];
    const indicator = statusLabel
      ? `<span class="deck-knowledge" role="img" aria-label="${escape(statusLabel)}" title="${escape(statusLabel)}"></span>`
      : '';
    const records = article.localSample?.records;
    const sample = showSample && Number.isSafeInteger(records)
      ? `<p class="deck-sample">${records} ${recordNouns[plural.select(records)]} в выборке</p>`
      : '';

    return `<li class="deck-item" data-kind="${kind}" data-knowledge="${status}" data-names="${escape(names)}"${hidden ? ' hidden' : ''}>
      <a class="deck-card" href="#${encodeURIComponent(article.id)}">
        <div class="deck-card-band" lang="${code}">
          <span class="deck-kind">${kinds[kind]?.[code] || ''}</span>
          ${indicator}
        </div>
        <div class="deck-plate">${plate}</div>
        <div class="deck-copy">
          <div class="deck-title-well">
            <h2 lang="${code}" title="${escape(name.name)}">${escape(name.name)}</h2>
          </div>
        </div>
      </a>
      ${sample}
    </li>`;
  }

  function emptyMessage(filter, terms) {
    if (terms.length) return 'По этому названию ничего не найдено.';
    if (filter === 'mine') return 'Открой статью, чтобы она появилась в твоей коллекции.';
    return 'В этой подборке пока нет карточек выбранного типа.';
  }

  function markup({articles, title, primary, progress = () => 'new', kindFilter = 'all', query = '', showSample = false}) {
    const singleKind = articles.length > 0 && articles.every(article => article.type === articles[0].type);
    const availableFilters = showSample || singleKind ? filters.filter(([id]) => id === 'all' || id === 'mine') : filters;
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
        names: normalize([article.title, article.english, article.indonesian, latin, name.name].filter(Boolean).join(' ')),
      };
    });
    const count = cards.filter(card => matches(card, filter, terms)).length;
    const buttons = availableFilters.map(([id, label]) =>
      `<button type="button" data-filter="${id}" aria-pressed="${id === filter}">${label}</button>`
    ).join('');

    return `<section class="collection-deck" data-kind-filter="${filter}">
      ${title ? `<h1 class="deck-title" tabindex="-1">${escape(title)}</h1>` : ''}
      <div class="deck-tools">
        <div class="deck-filters" role="group" aria-label="Фильтр коллекции">${buttons}</div>
        <label class="deck-search">
          <span class="deck-search-label">Поиск по русскому, английскому, индонезийскому и научному названию</span>
          <input type="search" value="${escape(query)}" placeholder="Найти по названию" autocomplete="off">
        </label>
      </div>
      <p class="deck-count" role="status">${resultText(count, cards.length)}</p>
      <ul class="deck-grid" aria-label="Карточки коллекции">${cards.map(card => cardMarkup(card, !matches(card, filter, terms), showSample)).join('')}</ul>
      <p class="deck-empty"${count ? ' hidden' : ''}>${emptyMessage(filter, terms)}</p>
    </section>`;
  }

  function fitTitle(title) {
    const well = title.parentElement;
    const width = well.clientWidth;
    const height = well.clientHeight;
    if (!width || !height) return;
    const bounds = well.getBoundingClientRect();
    const textRange = document.createRange();
    textRange.selectNodeContents(title);

    const minimum = 14;
    const maximum = Math.min(118, Math.max(minimum, Math.floor(width * .28)));
    function fits(size) {
      title.style.fontSize = `${size}px`;
      const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
      const textBounds = textRange.getBoundingClientRect();
      return title.getBoundingClientRect().height <= Math.min(height, lineHeight * 2) + .5 &&
        textBounds.left >= bounds.left - .5 && textBounds.right <= bounds.right + .5;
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
  let sizeObserver;
  let observedDeck;

  function scheduleFit(deck) {
    if (!deck.isConnected || fitting.has(deck)) return;
    fitting.add(deck);
    requestAnimationFrame(() => {
      fitting.delete(deck);
      if (deck.isConnected) deck.querySelectorAll('.deck-item:not([hidden]) h2').forEach(fitTitle);
    });
  }

  function bind(container, {onChange} = {}) {
    const deck = container?.matches('.collection-deck') ? container : container?.querySelector('.collection-deck');
    if (!deck || deck.dataset.bound) return;
    deck.dataset.bound = 'true';

    const search = deck.querySelector('.deck-search input');
    const group = deck.querySelector('.deck-filters');
    const count = deck.querySelector('.deck-count');
    const empty = deck.querySelector('.deck-empty');
    const cards = [...deck.querySelectorAll('.deck-item')];

    function update() {
      const kindFilter = deck.dataset.kindFilter;
      const query = search.value;
      const terms = normalize(query).split(' ').filter(Boolean);
      let visible = 0;
      for (const card of cards) {
        const show = matches({kind: card.dataset.kind, status: card.dataset.knowledge, names: card.dataset.names}, kindFilter, terms);
        card.hidden = !show;
        if (show) visible++;
      }
      count.textContent = resultText(visible, cards.length);
      empty.hidden = visible > 0;
      if (!visible) empty.textContent = emptyMessage(kindFilter, terms);
      onChange?.({kindFilter, query});
      scheduleFit(deck);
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
    document.fonts?.ready.then(() => scheduleFit(deck));
    scheduleFit(deck);
  }

  window.NomadCollection = {markup, bind};
})();
