'use strict';

(() => {
  const filters = [
    ['all', 'Все'],
    ['resource', 'Растения'],
    ['bird', 'Птицы'],
    ['technology', 'Технологии'],
    ['mine', 'Мои'],
  ];
  const kinds = {resource: 'Растение', bird: 'Птица', technology: 'Технология'};
  const statusLabels = {new: 'Новая', seen: 'Открыта', learned: 'Изучена', verified: 'Знание проверено'};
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

  function trait(article) {
    const feature = article.features?.[0] ?? article.principle?.[1];
    const body = String(feature?.body || article.summary || '').trim();
    if (body.length <= 150) return {label: feature?.label, body};
    const firstSentence = body.match(/^.+?[.!?](?=\s|$)/u)?.[0];
    const excerpt = firstSentence && firstSentence.length <= 150
      ? firstSentence
      : body.slice(0, 150).replace(/\s+\S*$/u, '').trimEnd() + '…';
    return {label: feature?.label, body: excerpt};
  }

  function cardMarkup({article, name, latin, kind, names, status}, hidden, showSample) {
    const art = kind === 'technology' ? article.images?.at(-1) : article.images?.[0];
    const plate = art && (art.startsWith('data:image/jpeg;base64,') || /^assets\/[a-z0-9-]+\/[a-z0-9-]+\.jpg$/.test(art))
      ? `<img src="${escape(art)}" alt="" loading="lazy" decoding="async">`
      : '<span class="deck-no-art">Иллюстрация готовится</span>';
    const fact = trait(article);
    const factLabel = fact.label ? `<b>${escape(fact.label)}</b> — ` : '';
    const records = article.localSample?.records;
    const sample = showSample && Number.isSafeInteger(records)
      ? `<p class="deck-sample">${records} ${recordNouns[plural.select(records)]} в выборке</p>`
      : '';

    return `<li class="deck-item" data-kind="${kind}" data-knowledge="${status}" data-names="${escape(names)}"${hidden ? ' hidden' : ''}>
      <a class="deck-card" href="#${encodeURIComponent(article.id)}">
        <div class="deck-plate">${plate}</div>
        <div class="deck-copy">
          <h2 lang="${escape(name.code)}">${escape(name.name)}</h2>
          ${latin ? `<p class="deck-latin" lang="la">${escape(latin)}</p>` : ''}
          ${sample}
          ${fact.body ? `<p class="deck-trait">${factLabel}${escape(fact.body)}</p>` : ''}
        </div>
        <div class="deck-card-foot">
          <span class="deck-kind">${kinds[kind] || ''}</span>
          <span class="deck-knowledge">${statusLabels[status]}</span>
        </div>
      </a>
    </li>`;
  }

  function emptyMessage(filter, terms) {
    if (terms.length) return 'По этому названию ничего не найдено.';
    if (filter === 'mine') return 'Открой статью, чтобы она появилась в твоей коллекции.';
    return 'В этой подборке пока нет карточек выбранного типа.';
  }

  function markup({articles, title, primary, progress = () => 'new', kindFilter = 'all', query = '', showSample = false}) {
    const availableFilters = showSample ? filters.filter(([id]) => id === 'all' || id === 'mine') : filters;
    const filter = availableFilters.some(([id]) => id === kindFilter) ? kindFilter : 'all';
    const terms = normalize(query).split(' ').filter(Boolean);
    const cards = articles.map(article => {
      const name = primary(article) || {code: 'ru', name: article.title};
      const latin = article.scientific || article.taxonomy?.species;
      const status = progress(article.id);
      return {
        article, name, latin,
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
  }

  window.NomadCollection = {markup, bind};
})();
