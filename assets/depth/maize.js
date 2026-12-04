'use strict';

(() => {
  const beginner = 'У кукурузы высокий стебель и длинные листья. Сверху растёт пушистая верхушка. Сбоку, под зелёными листочками, прячется початок с рядами зёрен.';
  const choices = ['Коротко', 'Ботаника', 'Наблюдение', 'Состав'];
  const translation = () => window.NomadArticleLanguage?.extra('maize');
  const selection = new Map();
  const nutrients = [
    ['Вода', '76,05 г', '76,05%'],
    ['Углеводы всего', '18,70 г', '18,70%'],
    ['Белок', '3,27 г', '3,27%'],
    ['Жиры', '1,35 г', '1,35%'],
    ['Пищевые волокна', '2,0 г', '2,0%'],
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
    const amount = value => language === 'ru' ? value : value.replace('мг','mg').replace('г','g').replace(',',language === 'en' || language === 'id' ? '.' : ',');
    return `<table class="plant-depth-table">
      <caption>${escape(table?.caption ?? 'Состав 100 г сырых зёрен жёлтой сахарной кукурузы')}</caption>
      <thead><tr>${(table?.columns ?? ['Показатель','Масса','Доля массы']).map(label => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead>
      <tbody>${nutrients.map(([name, quantity, share],i) => `<tr><th scope="row">${escape(table?.nutrients[i] ?? name)}</th><td>${escape(amount(quantity))}</td><td>${escape(amount(share))}</td></tr>`).join('')}</tbody>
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
    const translated = translation()?.levels;
    if (translated) {
      const [botanyText, observationText, composition] = translated;
      const heading = item => `<h3>${escape(item.heading)}</h3>`;
      const p = value => `<p>${escape(value)}</p>`;
      return `<div class="plant-depth" id="plant-depth">
        ${level(1,botanyText.title,`${botany.features}${heading(botanyText)}${botanyText.paragraphs.map(p).join('')}${sourceLinks('pollination')}${botany.context}`,selected)}
        ${level(2,observationText.title,`${observation.comparison}${heading(observationText)}${observationText.paragraphs.map(p).join('')}${sourceLinks('kernel')}${observation.context}`,selected)}
        ${level(3,composition.title,`${p(composition.paragraphs[0])}${sampleTable()}${p(composition.paragraphs[1])}${heading(composition)}
          ${p(composition.paragraphs[2])}${sourceLinks('fdc','report','bran')}`,selected)}
      </div>`;
    }
    return `<div class="plant-depth" id="plant-depth">
      ${level(1, 'Строение и опыление', `${botany.features}
      <h3>Как появляется зерно</h3>
      <p>Каждая нить, которая выглядывает из початка, тянется от отдельного женского цветка. Когда на нить попадает пыльца, из пыльцевого зерна может вырасти пыльцевая трубка. Она проходит вдоль нити к семязачатку. После оплодотворения завязь начинает превращаться в зерновку.</p>
      ${sourceLinks('pollination')}${botany.context}`, selected)}
      ${level(2, 'Наблюдение и сравнение', `${observation.comparison}
      <h3>Что внутри зерновки</h3>
      <p>На разрезе зерновки можно различить тонкую наружную оболочку плода, зародыш и эндосперм. Зародыш даёт начало новому растению. Эндосперм занимает большую часть зерновки и содержит запас веществ, в том числе крахмал.</p>
      <p>На рисунке из ботанического исследования можно проследить, какие части видны сбоку и на продольном разрезе.</p>
      ${sourceLinks('kernel')}${observation.context}`, selected)}
      ${level(3, 'Химический состав', `<p>Данные USDA относятся к съедобной части: сырым зёрнам жёлтой сахарной кукурузы. Масса указана вместе с водой. Стебель, листья, стержень початка и белая кукуруза из амедского примера требуют отдельных измерений.</p>
      ${sampleTable()}
      <p>Общие углеводы рассчитаны по разности и включают пищевые волокна. Калий, фосфор и магний приведены как масса химических элементов в составе веществ.</p>
      <h3>Что входит в пищевые волокна</h3>
      <p>Клеточные стенки зёрен содержат целлюлозу и гемицеллюлозы. Арабиноксиланы относятся к гемицеллюлозам. Их выделяли и исследовали отдельно в кукурузных отрубях. Для сырой сахарной кукурузы USDA приводит суммарные пищевые волокна. Доли этих соединений в конкретном образце по этой таблице определить нельзя.</p>
      ${sourceLinks('fdc', 'report', 'bran')}`, selected)}
    </div>`;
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
