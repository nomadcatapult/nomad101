'use strict';

(() => {
  const beginner = 'У кукурузы метёлка растёт на верхушке стебля, а початки с рядами зёрен — сбоку, под зелёной обёрткой.';
  const choices = ['Коротко', 'Ботаника', 'Наблюдение', 'Состав'];
  const translation = () => window.NomadArticleLanguage?.extra('maize');
  const selection = new Map();
  const nutrients = [
    ['Вода', '76,05 г', '76,05%'],
    ['Углеводы всего', '18,70 г', '18,70%'],
    ['Белок', '3,27 г', '3,27%'],
    ['Жиры', '1,35 г', '1,35%'],
    ['Из них пищевые волокна', '2,0 г', '2,0%'],
    ['Калий (K)', '270 мг', '0,270%'],
    ['Фосфор (P)', '89 мг', '0,089%'],
    ['Магний (Mg)', '37 мг', '0,037%'],
  ];

  const sources = {
    pollination: ['Purdue University Extension · опыление кукурузы', 'https://extension.purdue.edu/news/county/whitley/2022/05/understanding-agriculture--growing-corn.html'],
    kernel: ['University of Nebraska · строение зерновки, рис. 3', 'https://govdocs.nebraska.gov/epubs/U2300/B001.0161-1949.pdf#page=11'],
    fdc: ['USDA FoodData Central · запись 169998', 'https://fdc.nal.usda.gov/food-details/169998/nutrients'],
    report: ['USDA ARS · таблица NDB 11167', 'https://www.ars.usda.gov/ARSUserFiles/80400535/Data/SR/SR28/reports/sr28fg11.pdf#page=666'],
    bran: ['International Journal of Food Properties · анализ арабиноксиланов кукурузных отрубей', 'https://doi.org/10.1080/10942912.2022.2143524'],
  };

  const escape = text => String(text).replace(/[&<>"']/g, symbol => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[symbol]);

  function sourceLinks(...keys) {
    return '<ul class="plant-depth-sources">' + keys.map(key => {
      const [label, href] = sources[key];
      return `<li><a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(translation()?.sourceLabels[key] ?? label)}</a></li>`;
    }).join('') + '</ul>';
  }

  function sampleTable() {
    const table = translation()?.table;
    const language = window.NomadArticleLanguage?.primary() ?? 'ru';
    const amount = value => (language === 'ru' ? value : value.replace('мг','mg').replace('г','g').replace(',',language === 'en' ? '.' : ',')).replace(' ','\u00a0');
    return `<table class="plant-depth-table">
      <caption>${escape(table?.caption ?? 'Состав 100 г сырых зёрен жёлтой сахарной кукурузы')}</caption>
      <thead><tr>${(table?.columns ?? ['Показатель','Масса','Доля массы']).map(label => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead>
      <tbody>${[0,1,4,2,3,5,6,7].map(i=>{
        const [name,quantity,share]=nutrients[i];
        return `<tr><th scope="row">${escape(table?.nutrients[i] ?? name)}</th><td>${escape(amount(quantity))}</td><td>${escape(amount(share))}</td></tr>`;
      }).join('')}</tbody>
    </table>`;
  }

  function controls(selected) {
    const text = translation();
    return `<fieldset class="plant-depth-choice">
      <legend>${escape(text?.controlsLegend ?? 'Глубина статьи')}</legend>
      <div class="plant-depth-options">${(text?.choices ?? choices).map((label, number) => `<label>
        <input type="radio" name="plant-depth" value="${number}"${selected === number ? ' checked' : ''}>
        <span><b>${number}</b> ${escape(label)}</span>
      </label>`).join('')}</div>
    </fieldset>`;
  }

  function level(number, label, content, selected) {
    const levelLabel = translation()?.levelLabel.replace('{number}',number) ?? `Уровень ${number}`;
    return `<section class="section plant-depth-level" data-depth-level="${number}"${number > selected ? ' hidden' : ''}>
      <h2><span class="plant-depth-label">${escape(levelLabel)}</span> ${escape(label)}</h2>
      ${content}
    </section>`;
  }

  function maizeLevels(selected, {botany, observation}) {
    const translated = translation()?.levels ?? window.NomadArticleLanguage?.extra('maize','ru')?.levels;
    if(!translated)return '';
    const [plant,observationText,composition]=translated;
    const heading = item => '<h3>'+escape(item.heading)+'</h3>';
    const p = value => '<p>'+escape(value)+'</p>';
    const botanyText=botany.features+heading(plant)+plant.paragraphs.map(p).join('')+sourceLinks('pollination')+botany.context;
    const comparison=observation.comparison+heading(observationText)+observationText.paragraphs.map(p).join('')+sourceLinks('kernel')+observation.context;
    const measurements=composition.paragraphs.slice(0,2).map(p).join('')+sampleTable()+
      (composition.minerals?p(composition.minerals):'')+heading(composition)+
      composition.paragraphs.slice(2).map(p).join('')+sourceLinks('fdc','report','bran');
    return '<div class="plant-depth" id="plant-depth">'+level(1,plant.title,botanyText,selected)+
      level(2,observationText.title,comparison,selected)+level(3,composition.title,measurements,selected)+'</div>';
  }

  function bind(scope, id) {
    const chooser = scope.querySelector('.plant-depth-choice');
    if (!chooser) return;
    const blocks = scope.querySelectorAll('[data-depth-level]');
    chooser.addEventListener('change', event => {
      const selected = Number(event.target.value);
      selection.set(id, selected);
      for (const block of blocks) block.hidden = Number(block.dataset.depthLevel) > selected;
    });
  }

  window.NomadPlantDepth = {
    summary: id => id === 'maize' ? translation()?.beginner ?? beginner : '',
    selected: id => selection.get(id) ?? 0,
    controls,
    markup: maizeLevels,
    bind,
  };
})();
