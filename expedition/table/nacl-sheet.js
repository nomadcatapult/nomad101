'use strict';

(() => {
  const elementSymbols = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr '
    + 'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu '
    + 'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db '
    + 'Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' ');
  const sequence = (first, count) => Array.from({ length: count }, (_, index) => first + index);
  const periods = [
    [1, ...Array(16).fill(0), 2],
    [3, 4, ...Array(10).fill(0), ...sequence(5, 6)],
    [11, 12, ...Array(10).fill(0), ...sequence(13, 6)],
    sequence(19, 18), sequence(37, 18),
    [55, 56, '57–71', ...sequence(72, 15)], [87, 88, '89–103', ...sequence(104, 15)],
    [0, 0, ...sequence(57, 15)], [0, 0, ...sequence(89, 15)],
  ];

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
    plate.innerHTML = `<svg viewBox="0 0 224 224" role="img" aria-label="Срез решётки NaCl. Выделенный Na⁺ окружён четырьмя ближайшими Cl⁻ в слое.">
      <rect class="nacl-print-rule" x="15" y="15" width="194" height="194" rx="3"/>
      <path class="nacl-print-grid" d="M40 40H184M40 88H184M40 136H184M40 184H184M40 40V184M88 40V184M136 40V184M184 40V184"/>
      ${dots}
    </svg>`;
    return plate;
  }

  function buildPeriodicTable(elements, inspect) {
    const table = node('div', 'nacl-periodic-table');
    table.dataset.naclPeriodic = '';
    table.setAttribute('role', 'group');
    table.setAttribute('aria-label', 'Периодическая таблица с карточками натрия и хлора');
    const number = new Map(elements.map(element => [element.atomicNumber, element]));
    for (const [row, period] of periods.entries()) {
      for (const [column, atomicNumber] of period.entries()) {
        if (!atomicNumber) continue;
        const selected = number.get(atomicNumber);
        const symbol = elementSymbols[atomicNumber - 1] ?? atomicNumber;
        const cell = selected ? button(symbol, selected.id, () => inspect(selected)) : node('span', '', String(symbol));
        cell.classList.add('nacl-element-cell');
        if (Number.isInteger(atomicNumber)) cell.prepend(node('sup', '', String(atomicNumber)));
        else cell.classList.add('nacl-element-series');
        if (selected) cell.setAttribute('aria-label', `${selected.title} (${selected.symbol}), ${atomicNumber}`);
        cell.style.gridColumn = String(column + 1);
        cell.style.gridRow = String(row + 1);
        table.append(cell);
      }
    }
    return table;
  }

  function create({ article, onLift, onTechnology, onLayout, webgl = false }) {
    const paper = node('article', 'nacl-sheet');
    paper.dataset.naclSheet = '';
    const heading = node('header', 'nacl-heading');
    const titleBlock = node('div', 'nacl-title');
    const title = node('h2', '', 'Соль');
    title.id = `table-paper-heading-${article.id}`;
    title.dataset.paperHeading = '';
    paper.setAttribute('aria-labelledby', title.id);
    titleBlock.append(title, node('p', 'nacl-formula', article.formula));

    const depth = node('select', 'nacl-depth');
    depth.dataset.naclDepth = '';
    depth.dataset.boardInteractive = '';
    depth.setAttribute('aria-label', 'Уровень глубины от 0 до 4');
    for (const group of article.levels) depth.add(new Option(`Уровень ${group.level}`, group.level));
    heading.append(titleBlock, depth);

    const spread = node('div', 'nacl-spread');
    const reading = node('div', 'nacl-reading sheet-reading');
    reading.tabIndex = 0;
    reading.setAttribute('aria-label', 'Что известно о хлориде натрия');
    const blocks = article.levels.flatMap(group => group.sections.map(section => {
      const block = node('section', 'nacl-level');
      block.dataset.naclLevel = String(group.level);
      const sectionTitle = node('h3', '', section.title);
      if (group.level) sectionTitle.append(node('span', 'nacl-level-label', `Ур. ${group.level}`));
      block.append(sectionTitle);
      for (const paragraph of section.paragraphs) block.append(node('p', '', paragraph));
      reading.append(block);
      return block;
    }));
    const sources = node('details', 'nacl-sources');
    const sourcesTitle = node('summary', '', 'Источники');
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
    const lift = button('Поднять 3D', 'lift', () => {
      if (!webgl) return;
      const next = !lifted;
      setLifted(next);
      onLift?.(next);
    });
    const modelStatus = node('span', 'nacl-model-status', 'Печатная схема');
    modelStatus.setAttribute('role', 'status');
    controls.append(modelStatus, lift);
    figure.append(diagram, controls);
    spread.append(readingPanel(reading), figure);

    const elementGallery = node('div', 'nacl-element-gallery sheet-reading');
    const elementClip = readingPanel(elementGallery);
    const tablePage = node('section', 'nacl-table-page');
    const elementDetail = node('section', 'nacl-element-detail');
    const elementNavigation = node('div', 'nacl-element-nav');
    let lifted = false;

    function setLifted(active) {
      lifted = Boolean(active && webgl);
      paper.dataset.naclLifted = String(lifted);
      lift.setAttribute('aria-pressed', String(lifted));
      lift.textContent = lifted ? 'Опустить 3D' : 'Поднять 3D';
      modelStatus.textContent = lifted ? 'Поднятая решётка' : 'Печатная схема';
    }

    function setWebGL(enabled) {
      webgl = Boolean(enabled);
      paper.dataset.naclWebgl = String(webgl);
      lift.hidden = !webgl;
      if (!webgl) setLifted(false);
    }

    function showReading() {
      elementClip.hidden = true;
      spread.hidden = false;
      tableButton.hidden = false;
      backButton.hidden = true;
      elementBack.hidden = true;
      tableButton.focus({ preventScroll: true });
      onLayout?.();
    }

    function showElements() {
      if (lifted) {
        setLifted(false);
        onLift?.(false);
      }
      spread.hidden = true;
      elementClip.hidden = false;
      tablePage.hidden = false;
      elementDetail.hidden = true;
      tableButton.hidden = true;
      backButton.hidden = false;
      elementBack.hidden = true;
      elementNavigation.querySelector('button')?.focus({ preventScroll: true });
      onLayout?.();
    }

    function inspect(element) {
      tablePage.hidden = true;
      elementDetail.hidden = false;
      elementBack.hidden = false;
      elementGallery.scrollTop = 0;
      const name = node('h3', '', `${element.title} · ${element.symbol}`);
      name.tabIndex = -1;
      elementDetail.replaceChildren(name,
        node('p', 'nacl-element-facts', `№ ${element.atomicNumber} · группа ${element.group} · период ${element.period}`),
        node('p', '', element.description));
      name.focus({ preventScroll: true });
    }

    const elements = article.elements;
    for (const element of elements) {
      elementNavigation.append(button(`${element.symbol} · ${element.title}`, element.id, () => inspect(element)));
    }
    tablePage.append(elementNavigation, buildPeriodicTable(elements, inspect));
    elementGallery.append(tablePage, elementDetail);
    elementClip.hidden = true;

    const footer = node('nav', 'nacl-navigation');
    footer.setAttribute('aria-label', 'Связи и инструменты NaCl');
    const tableButton = button('Таблица элементов', 'periodic', showElements);
    const backButton = button('К NaCl', 'reading-back', showReading);
    const elementBack = button('К таблице', 'periodic-back', showElements);
    backButton.hidden = true;
    elementBack.hidden = true;
    const technology = button('Получение морской соли', 'sea-salt', () => onTechnology?.());
    footer.append(tableButton, elementBack, backButton, technology);
    paper.append(heading, spread, elementClip, footer);

    depth.addEventListener('change', updateDepth);
    function updateDepth() {
      const level = Number(depth.value);
      for (const block of blocks) block.hidden = Number(block.dataset.naclLevel) > level;
      modelStatus.title = level < 2 ? 'Na⁺ и Cl⁻ чередуются в слое.' : 'Четыре соседа в слое, шесть в объёме.';
    }
    updateDepth();
    setLifted(false);
    setWebGL(webgl);
    return { element: paper, diagram, setWebGL, setLifted, showElements };
  }

  window.NomadNaclSheet = { create };
})();
