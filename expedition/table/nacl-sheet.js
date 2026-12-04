'use strict';

(() => {
  const {extra, fill, ui} = window.NomadArticleLanguage;
  const text = extra('sodium-chloride');
  const label = (key, ru, fields) => fill(text?.[key] ?? ru, fields ?? {});
  function node(tag, className, content) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (content) result.textContent = content;
    return result;
  }

  function button(label, action, handler) {
    const result = node('button', 'nacl-action', label);
    result.type = 'button';
    result.dataset.naclAction = action;
    result.addEventListener('click', handler);
    return result;
  }

  function readingPanel(content) {
    const clip = node('div', 'sheet-reading-clip');
    clip.append(content);
    return clip;
  }

  function flatDiagram() {
    const plate = node('div', 'nacl-diagram');
    plate.dataset.naclDiagram = '';
    const layout = [2, 1];
    const dots = Array.from({ length: 16 }, (_, i) => {
      const column = i % 4;
      const row = Math.floor(i / 4);
      const sodium = (column + row) % 2 === 1;
      const distance = Math.abs(column - layout[0]) + Math.abs(row - layout[1]);
      const x = 40 + column * 48;
      const y = 40 + row * 48;
      const rim = distance <= 1 ? `<circle class="nacl-ion-rim" cx="${x}" cy="${y}" r="19"/>` : '';
      return `<g class="${sodium ? 'nacl-ion-na' : 'nacl-ion-cl'}"><circle cx="${x}" cy="${y}" r="15.8"/>${rim}<text x="${x}" y="${y}">${sodium ? 'Na⁺' : 'Cl⁻'}</text></g>`;
    }).join('');
    plate.innerHTML = `<svg viewBox="0 0 224 224" role="img">
      <rect class="nacl-print-rule" x="15" y="15" width="194" height="194" rx="3"/>
      <path class="nacl-print-grid" d="M40 40H184M40 88H184M40 136H184M40 184H184M40 40V184M88 40V184M136 40V184M184 40V184"/>
      ${dots}
    </svg>`;
    plate.firstElementChild.setAttribute('aria-label',label('diagramLabel','Срез решётки NaCl. Выделенный Na⁺ окружён четырьмя ближайшими Cl⁻ в слое.'));
    return plate;
  }

  function create({ article, onLift, onTechnology, onPeriodic, webgl = false }) {
    const paper = node('article', 'nacl-sheet');
    paper.dataset.naclSheet = '';
    const heading = node('header', 'nacl-heading');
    const titleBlock = node('div', 'nacl-title');
    const title = node('h2', '', label('title','Соль'));
    title.id = `table-paper-heading-${article.id}`;
    title.dataset.paperHeading = '';
    paper.setAttribute('aria-labelledby', title.id);
    titleBlock.append(title, node('p', 'nacl-formula', article.formula));

    const depth = node('select', 'nacl-depth');
    depth.dataset.naclDepth = '';
    depth.dataset.boardInteractive = '';
    depth.setAttribute('aria-label', label('depthLabel','Уровень глубины от 0 до 4'));
    for (const group of article.levels) depth.add(new Option(label('level','Уровень {level}',{level:group.level}), group.level));
    heading.append(titleBlock, depth);

    const spread = node('div', 'nacl-spread');
    const reading = node('div', 'nacl-reading sheet-reading');
    reading.tabIndex = 0;
    reading.setAttribute('aria-label', label('readingLabel','Что известно о хлориде натрия'));
    const blocks = article.levels.flatMap(group => group.sections.map(section => {
      const block = node('section', 'nacl-level');
      block.dataset.naclLevel = String(group.level);
      const sectionTitle = node('h3', '', section.title);
      if (group.level) sectionTitle.append(node('span', 'nacl-level-label', label('levelTag','Ур. {level}',{level:group.level})));
      block.append(sectionTitle);
      for (const paragraph of section.paragraphs) block.append(node('p', '', paragraph));
      reading.append(block);
      return block;
    }));
    const sources = node('details', 'nacl-sources');
    const sourcesTitle = node('summary', '', ui('sources'));
    sourcesTitle.dataset.boardInteractive = '';
    sources.append(sourcesTitle);
    const sourceList = node('ul');
    for (const { label, url } of article.sources) {
      const link = node('a', '', label);
      link.href = url;
      const item = node('li');
      item.append(link);
      sourceList.append(item);
    }
    sources.append(sourceList);
    reading.append(sources);

    const diagram = flatDiagram();
    const figure = node('figure', 'nacl-figure');
    const controls = node('figcaption', 'nacl-model-actions');
    const lift = button(label('lift','Поднять 3D'), 'lift', () => {
      if (!webgl) return;
      const next = !lifted;
      setLifted(next);
      onLift?.(next);
    });
    const modelStatus = node('span', 'nacl-model-status', label('printed','Печатная схема'));
    modelStatus.setAttribute('role', 'status');
    controls.append(modelStatus, lift);
    figure.append(diagram, controls);
    spread.append(readingPanel(reading), figure);

    let lifted = false;

    function setLifted(active) {
      lifted = Boolean(active && webgl);
      paper.dataset.naclLifted = String(lifted);
      lift.setAttribute('aria-pressed', String(lifted));
      lift.textContent = lifted ? label('lower','Опустить 3D') : label('lift','Поднять 3D');
      modelStatus.textContent = lifted ? label('lifted','Поднятая решётка') : label('printed','Печатная схема');
    }

    function setWebGL(enabled) {
      webgl = Boolean(enabled);
      paper.dataset.naclWebgl = String(webgl);
      lift.hidden = !webgl;
      if (!webgl) setLifted(false);
    }

    const footer = node('nav', 'nacl-navigation');
    footer.setAttribute('aria-label', label('footer','Связи и инструменты NaCl'));
    const tableButton = button(window.NomadLocale.t('periodicAction'), 'periodic', () => {
      if (lifted) {
        setLifted(false);
        onLift?.(false);
      }
      onPeriodic?.(article.elements);
    });
    const technology = button(label('technology','Получение морской соли'), 'sea-salt', () => onTechnology?.());
    footer.append(tableButton, technology);
    paper.append(heading, spread, footer);

    depth.addEventListener('change', updateDepth);
    function updateDepth() {
      const level = Number(depth.value);
      for (const block of blocks) block.hidden = Number(block.dataset.naclLevel) > level;
      modelStatus.title = level < 2 ? label('alternating','Na⁺ и Cl⁻ чередуются в слое.') : label('layerVolume','Четыре соседа в слое, шесть в объёме.');
    }
    updateDepth();
    setLifted(false);
    setWebGL(webgl);
    return { element: paper, diagram, setWebGL, setLifted };
  }

  window.NomadNaclSheet = { create };
})();
