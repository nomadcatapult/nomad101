'use strict';

(() => {
  const labels = { resource: 'Растения', bird: 'Птицы', technology: 'Технологии' };
  const ranks = { order: 'Порядок', family: 'Семейство', genus: 'Род', species: 'Вид' };
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
  const linkTo = (id) => `../index.html#${encodeURIComponent(id)}`;
  const paragraph = (value) => value ? `<p>${escape(value)}</p>` : '';

  function section(title, body, className = '') {
    return body ? `<section class="reader-section ${className}"><h3>${escape(title)}</h3>${body}</section>` : '';
  }

  function facts(items) {
    return items?.length ? `<dl class="reader-facts">${items.map(({ label, body }) => `
      <div><dt>${escape(label)}</dt><dd>${escape(body)}</dd></div>`).join('')}</dl>` : '';
  }

  function sources(article) {
    const items = (article.sources ?? []).filter(({ url }) => /^https?:\/\//i.test(url));
    const list = items.map(({ label, url }) => `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a></li>`).join('');
    return section('Источники', list && `<ul>${list}</ul>`, 'reader-sources');
  }

  function region(article) {
    if (!article.region) return '';
    const isAmed = article.locality?.startsWith('amed') || article.id === 'coconut';
    const heading = article.regionTitle || (isAmed ? 'Амед, Бали' : 'Региональный пример');
    const count = article.localSample?.records;
    const sample = Number.isInteger(count) ? `<p>Записей после объединения повторов — <strong>${count}</strong>.</p>` : '';
    return section(heading, paragraph(article.region) + sample, 'reader-region');
  }

  function species(article, selectedDepth) {
    const bird = article.type === 'bird';
    const lawn = window.NOMAD_CONTENT?.groups?.some((group) => group.id === 'lawn' && group.articleIds.includes(article.id));
    const useTitle = bird ? 'Образ жизни' : lawn ? 'Что наблюдать' : 'Что даёт растение';
    const range = window.NOMAD_PLANT_RANGES?.species?.[article.id];
    const map = Object.values(range?.layers ?? {}).some((areas) => areas.length) ? `
      <button type="button" class="reader-action" data-show-range="${escape(article.id)}">На карте</button>` : '';
    const taxonomy = Object.entries(ranks).filter(([key]) => article.taxonomy?.[key]).map(([key, label]) => ({ label, body: article.taxonomy[key] }));
    if (selectedDepth !== undefined) {
      return window.NomadPlantDepth.markup(selectedDepth, {
        botany: {
          features: facts(article.features),
          context: section(useTitle, facts(article.uses)) + section('Классификация', facts(taxonomy), 'reader-taxonomy'),
        },
        observation: {
          comparison: paragraph(article.compare),
          context: section('Где растёт', paragraph(article.habitat) + map) + region(article) + sources(article),
        },
      });
    }
    return section('Как узнать', facts(article.features) + paragraph(article.compare))
      + section(bird ? 'Где встречается' : 'Где растёт', paragraph(article.habitat) + map)
      + section(useTitle, facts(article.uses))
      + region(article)
      + section('Классификация', facts(taxonomy), 'reader-taxonomy');
  }

  function stages(article, inside) {
    if (!article.steps?.length) return '';
    const items = article.steps.map((stage, index) => {
      const active = index === inside;
      const imagePath = `../assets/salt/${String(index + 1).padStart(2, '0')}.jpg`;
      const image = article.id === 'sea-salt' && stage.image
        ? `<img src="${imagePath}" alt="" loading="${active ? 'eager' : 'lazy'}" decoding="async">` : '';
      return `<li class="reader-stage${active ? ' is-selected' : ''}" data-reader-step="${index}"${active ? ' aria-current="step"' : ''}>
        ${image}
        <div class="reader-stage-copy">
          <h4>${escape(stage.title)}</h4>
          ${paragraph(stage.action)}
          ${stage.why ? `<p><strong>Зачем</strong> · ${escape(stage.why)}</p>` : ''}
        </div>
      </li>`;
    });
    return `<ol class="reader-stages">${items.join('')}</ol>`;
  }

  function technology(article, inside, base) {
    const heading = article.id === 'sea-salt' ? 'Как получают соль в Амеде' : 'Этапы';
    const ponds = article.id === 'sea-salt' ? section('Солнечные соляные пруды', `
      <p>В прудах рассол постепенно сгущается и соль осаждается. В Амеде используют грунт и деревянные лотки.</p>
      <p class="article-links"><a href="${base}expedition/table/?scene=sea-salt">Пруды на столе</a> ·
      <a href="${base}${window.NOMAD_CONTENT?.articles.some(entry => entry.id === 'sodium-chloride')
        ? 'expedition/table/?card=sodium-chloride&amp;article=1' : 'chemistry/index.html#sodium-chloride'}">Соль · NaCl</a></p>`) : '';
    return section('Принцип', paragraph(article.explanation) + facts(article.principle))
      + ponds
      + section(heading, paragraph(article.region) + stages(article, inside), 'reader-region')
      + section('Материалы и инструменты', facts(article.materials));
  }

  window.NomadExpeditionReader = (article, options = {}) => {
    const depth = window.NomadPlantDepth;
    const beginner = depth?.summary(article.id);
    const selectedDepth = beginner ? depth.selected(article.id) : undefined;
    const content = article.type === 'technology' ? technology(article, options.inside, options.base ?? '../') : species(article, selectedDepth);
    const names = [
      article.scientific && `<i lang="la">${escape(article.scientific)}</i>`,
      article.english && `<span lang="en">${escape(article.english)}</span>`,
      article.indonesian && `<span lang="id">${escape(article.indonesian)}</span>`,
    ].filter(Boolean).join('<span aria-hidden="true">·</span>');
    const card = options.card ? `<aside class="reader-card" aria-label="Карточка коллекции">${options.card}</aside>` : '';
    return `<div class="reader-shell">
      <div class="reader-toolbar">
        <button type="button" class="reader-close" data-close><span aria-hidden="true">←</span> ${escape(options.origin || 'К атласу')}</button>
        <a class="reader-full" href="${linkTo(article.id)}">Урок, печать и PNG <span aria-hidden="true">↗</span></a>
      </div>
      <article class="reader-spread${card ? ' has-card' : ''}" aria-labelledby="reader-title">
        <header class="reader-heading">
          <p class="reader-category">${escape(labels[article.type])}</p>
          <h2 id="reader-title" tabindex="-1">${escape(article.title)}</h2>
          ${names ? `<p class="reader-names">${names}</p>` : ''}
          ${beginner ? `<p class="plant-depth-label">Уровень 0 · Коротко</p>
            <p class="reader-summary">${escape(beginner)}</p><div data-board-interactive>${depth.controls(selectedDepth)}</div>` :
            article.summary ? `<p class="reader-summary">${escape(article.summary)}</p>` : ''}
        </header>
        ${card}
        <div class="reader-copy">
          ${content}
          ${section('Важно', paragraph(article.warning), 'reader-warning')}
          ${beginner ? '' : sources(article)}
        </div>
      </article>
    </div>`;
  };
})();
