'use strict';

(() => {
  const {ui, localized, contentLanguage, extra} = window.NomadArticleLanguage;
  const ranks = ['order', 'family', 'genus', 'species'];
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
    return section(ui('sources'), list && `<ul>${list}</ul>`, 'reader-sources');
  }

  function region(article) {
    if (!article.region) return '';
    const heading = article.regionTitle || ui('regionalExample');
    const count = article.localSample?.records;
    const sample = Number.isInteger(count) ? `<p>${escape(ui('localRecords', {count}))}</p>` : '';
    return section(heading, paragraph(article.region) + sample, 'reader-region');
  }

  function species(article, selectedDepth) {
    const bird = article.type === 'bird';
    const lawn = window.NOMAD_CONTENT?.groups?.some((group) => group.id === 'lawn' && group.articleIds.includes(article.id));
    const useTitle = window.NOMAD_ARTICLE_LANGUAGES?.extras?.[article.id]?.overview?.[contentLanguage(article)]?.usesLabel || ui(bird ? 'lifestyle' : lawn ? 'observation' : article.id==='coconut' ? 'palmUses' : 'plantUses');
    const range = window.NOMAD_PLANT_RANGES?.species?.[article.id];
    const map = Object.values(range?.layers ?? {}).some((areas) => areas.length) ? `
      <button type="button" class="reader-action" data-show-range="${escape(article.id)}">${ui('onMap')}</button>` : '';
    const taxonomy = ranks.filter(key => article.taxonomy?.[key]).map(key => ({label:ui(`taxon.${key}`), body:article.taxonomy[key]}));
    if (selectedDepth !== undefined) {
      return window.NomadPlantDepth.markup(selectedDepth, {
        botany: {
          features: facts(article.features),
          context: section(useTitle, facts(article.uses)) + section(ui('taxonomy'), facts(taxonomy), 'reader-taxonomy'),
        },
        observation: {
          comparison: paragraph(article.compare),
          context: section(ui('plantRange'), paragraph(article.habitat) + map) + region(article) + sources(article),
        },
      });
    }
    return section(ui('identify'), facts(article.features) + paragraph(article.compare))
      + section(ui(bird ? 'birdRange' : 'plantRange'), paragraph(article.habitat) + map)
      + section(useTitle, facts(article.uses))
      + region(article)
      + section(ui('taxonomy'), facts(taxonomy), 'reader-taxonomy');
  }

  function animal(article) {
    return article.features.map(({label,body}) => section(label,paragraph(body))).join('');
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
          ${stage.why ? `<p><strong>${ui('why')}</strong> · ${escape(stage.why)}</p>` : ''}
        </div>
      </li>`;
    });
    return `<ol class="reader-stages">${items.join('')}</ol>`;
  }

  function technology(article, inside, base) {
    const salt = extra('sea-salt');
    const heading = article.id === 'sea-salt' ? salt?.reader?.stages ?? 'Как получают соль' : ui('stages');
    const ponds = article.id === 'sea-salt' ? section(salt?.reader?.ponds ?? 'Солнечные соляные пруды', `
      <p>${escape(salt?.reader?.pondsBody ?? 'В прудах рассол постепенно сгущается и соль осаждается.')}</p>
      <p class="article-links"><a href="${base}expedition/table/?scene=sea-salt">${escape(salt?.foldout.sceneLink ?? 'Пруды на столе')}</a> ·
      <a href="${base}${window.NOMAD_CONTENT?.articles.some(entry => entry.id === 'sodium-chloride')
        ? 'expedition/table/?card=sodium-chloride&amp;article=1' : 'chemistry/index.html#sodium-chloride'}">${escape(salt?.reader.saltLink ?? 'Соль · NaCl')}</a></p>`) : '';
    return section(ui('principle'), paragraph(article.explanation) + facts(article.principle))
      + ponds
      + section(heading, (article.region ? paragraph(article.region) : '') + stages(article, inside), 'reader-region')
      + section(ui('materials'), facts(article.materials));
  }

  window.NomadExpeditionReader = (article, options = {}) => {
    const namesFrom = window.NOMAD_CONTENT?.articles.find(entry => entry.id === article.id) ?? article;
    article = localized(article);
    const depth = window.NomadPlantDepth;
    const beginner = depth?.summary(article.id);
    const selectedDepth = beginner ? depth.selected(article.id) : undefined;
    const locale = window.NomadLocale;
    const isAnimal = article.type === 'animal';
    const edition=article.atomicNumber && window.NOMAD_ARTICLE_LANGUAGES?.extras?.[article.id]?.overview?.[contentLanguage(article)];
    const content = article.atomicNumber ?
      (edition?.facts??article.levels[0].sections[0].paragraphs).map(paragraph).join('')+
      (edition?.topics??[]).map(topic=>section(topic.title,topic.paragraphs.map(paragraph).join(''))).join('') :
      article.type === 'technology' ? technology(article, options.inside, options.base ?? '../') :
      isAnimal ? animal(article) : species(article, selectedDepth);
    const names = [
      article.scientific && `<i lang="la">${escape(article.scientific)}</i>`,
      ...window.NomadLocale.secondaryNames(namesFrom).filter(entry => entry.code !== contentLanguage(article))
        .map(({code,name}) => `<span lang="${code}">${escape(name)}</span>`),
    ].filter(Boolean).join('<span aria-hidden="true">·</span>');
    const card = options.card ? `<aside class="reader-card" aria-label="${ui('collectionCard')}">${options.card}</aside>` : '';
    return `<div class="reader-shell">
      <div class="reader-toolbar">
        <button type="button" class="reader-close" data-close><span aria-hidden="true">←</span> ${escape(options.origin || ui('backToAtlas'))}</button>
        <a class="reader-full" href="${linkTo(article.id)}">${ui(isAnimal ? 'readPrint' : 'lessonPrintPng')} <span aria-hidden="true">↗</span></a>
      </div>
      <article class="reader-spread${card ? ' has-card' : ''}" lang="${contentLanguage(article)}" aria-labelledby="reader-title">
        <header class="reader-heading">
          <p class="reader-category">${escape(article.atomicNumber?ui('elementSheet'):isAnimal ? locale.t('category.animals') : ui(`category.${article.type}`))}</p>
          <h2 id="reader-title" tabindex="-1">${escape(article.title)}</h2>
          ${names ? `<p class="reader-names">${names}</p>` : ''}
          ${beginner ? `<p class="plant-depth-label">${ui('levelZero')}</p>
            <p class="reader-summary">${escape(beginner)}</p><div data-board-interactive>${depth.controls(selectedDepth)}</div>` :
            article.summary ? `<p class="reader-summary">${escape(edition?.full??edition?.summary??article.summary)}</p>` : ''}
        </header>
        ${card}
        <div class="reader-copy">
          ${content}
          ${section(ui('warning'), paragraph(article.warning), 'reader-warning')}
          ${beginner ? '' : sources(article)}
        </div>
      </article>
    </div>`;
  };
})();
