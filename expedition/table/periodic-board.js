'use strict';

(() => {
  const symbols = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr '
    + 'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu '
    + 'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db '
    + 'Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' ');
  const sequence = (first, count) => Array.from({ length: count }, (_, index) => first + index);
  const periods = [
    [1, ...Array(16).fill(0), 2],
    [3, 4, ...Array(10).fill(0), ...sequence(5, 6)],
    [11, 12, ...Array(10).fill(0), ...sequence(13, 6)],
    sequence(19, 18), sequence(37, 18),
    [55, 56, '57–71', ...sequence(72, 15)],
    [87, 88, '89–103', ...sequence(104, 15)],
    [0, 0, ...sequence(57, 15)], [0, 0, ...sequence(89, 15)],
  ];
  const featuredElements = new Map([
    [11, { symbol: 'Na', title: 'Натрий', nameKey: 'periodicSodium', atomicNumber: 11, group: 1, period: 3 }],
    [17, { symbol: 'Cl', title: 'Хлор', nameKey: 'periodicChlorine', atomicNumber: 17, group: 17, period: 3 }],
  ]);

  function node(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  }

  function place(element, column, row, width = 1) {
    element.style.gridColumn = `${column} / span ${width}`;
    element.style.gridRow = String(row);
    return element;
  }

  function create({ world, rect, elements, onBack, t, specimens = new Map(), onSpecimen }) {
    function label(key, fallback, params) {
      const translated = t?.(key, params);
      return translated && translated !== key ? translated : fallback;
    }

    function displayName(data) {
      return data.nameKey ? label(data.nameKey, data.title) : data.title;
    }

    const inspectableElements = new Map(featuredElements);
    for (const [number, sample] of specimens) {
      const symbol = symbols[number - 1];
      if (!symbol || inspectableElements.has(number)) continue;
      inspectableElements.set(number, {
        symbol, title: sample.title || symbol, atomicNumber: number, group: sample.group, period: sample.period,
      });
    }

    const board = node('article', 'periodic-board');
    board.dataset.periodicBoard = '';
    board.setAttribute('aria-labelledby', 'periodic-board-title');
    const bottom = rect.bottom ?? 0;
    const elevation = rect.elevation ?? bottom;
    const angle = rect.angle ?? 0;
    Object.assign(board.style, {
      left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      transform: `translateZ(${elevation}px) rotate(${angle}deg)`,
    });
    board.style.setProperty('--periodic-depth', `${Math.max(0, elevation - bottom)}px`);
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const edge = node('span', 'periodic-board-edge');
      edge.dataset.side = side;
      edge.setAttribute('aria-hidden', 'true');
      board.append(edge);
    }

    const modelX = 940;
    const modelY = rect.height + 158;
    const radians = angle * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const dx = modelX - rect.width / 2;
    const dy = modelY - rect.height / 2;
    const modelAnchor = {
      x: rect.x + rect.width / 2 + dx * cos - dy * sin,
      y: rect.y + rect.height / 2 + dx * sin + dy * cos,
      z: bottom,
      angle,
    };

    const header = node('header', 'periodic-board-header');
    const title = node('h2', '', label('periodicHeading', 'Периодическая таблица элементов'));
    title.id = 'periodic-board-title';
    title.tabIndex = -1;
    header.append(title);
    if (onBack) {
      const back = node('button', 'periodic-board-back', `← ${label('periodicBack', 'К карточке «Соль»')}`);
      back.type = 'button';
      back.dataset.boardInteractive = '';
      back.addEventListener('click', onBack);
      header.append(back);
    }

    const grid = node('div', 'periodic-board-grid');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', label('periodicGrid', '18 групп и 7 периодов, лантаноиды и актиноиды вынесены вниз'));
    for (const group of sequence(1, 18)) {
      grid.append(place(node('span', 'periodic-board-index', String(group)), group + 1, 1));
    }
    for (const period of sequence(1, 7)) {
      grid.append(place(node('span', 'periodic-board-index', String(period)), 1, period + 1));
    }
    grid.append(place(node('span', 'periodic-board-series-name', label('periodicLanthanides', 'Лантаноиды')), 1, 10, 3));
    grid.append(place(node('span', 'periodic-board-series-name', label('periodicActinides', 'Актиноиды')), 1, 11, 3));

    const fact = node('section', 'periodic-board-fact');
    fact.id = 'periodic-board-fact';
    fact.style.gridColumn = '4 / 14';
    fact.style.gridRow = '3 / 5';
    fact.setAttribute('aria-live', 'polite');
    fact.setAttribute('aria-atomic', 'true');
    const factTitle = node('h3');
    const factText = node('p');
    const factHint = node('p', 'periodic-board-fact-hint', label('periodicSpecimenHint', 'Образец на подложке под таблицей.'));
    factHint.hidden = true;
    fact.append(factTitle, factText, factHint);
    grid.append(fact);

    const specimen = node('figure', 'periodic-board-specimen');
    specimen.id = 'periodic-board-specimen';
    specimen.hidden = true;
    const specimenImage = node('img', 'periodic-board-specimen-image');
    specimenImage.decoding = 'async';
    const specimenCaption = node('figcaption', 'periodic-board-specimen-caption');
    const specimenTitle = node('strong');
    const specimenPhase = node('span', 'periodic-board-specimen-phase');
    const specimenCondition = node('span');
    specimenCaption.append(specimenTitle, specimenPhase, specimenCondition);
    specimen.append(specimenImage, specimenCaption);

    const buttons = new Map();
    let current;
    let activeSpecimen;
    let details = new Map();
    function showFact(atomicNumber) {
      current = atomicNumber;
      for (const [number, button] of buttons) {
        button.setAttribute('aria-pressed', String(number === current));
        if (specimens.has(number)) button.setAttribute('aria-expanded', String(number === activeSpecimen));
      }
      const data = inspectableElements.get(atomicNumber);
      const description = details.get(atomicNumber)?.description;
      const specimenFact = specimens.get(atomicNumber)?.fact;
      fact.dataset.element = data?.symbol ?? '';
      factTitle.textContent = data ? `${displayName(data)} · ${data.symbol}`
        : label('periodicFactHeading', 'Натрий и хлор в соли');
      if (description) factText.lang = 'ru';
      else factText.removeAttribute('lang');
      if (!data) factText.textContent = label('periodicFactHint', 'Выберите выделенный элемент на схеме, чтобы прочитать о нём.');
      else if (description) factText.textContent = description;
      else if (specimenFact) factText.textContent = specimenFact;
      else factText.textContent = label('periodicElementFacts',
        `Атомный номер ${data.atomicNumber}, группа ${data.group}, период ${data.period}.`, data);
      factHint.hidden = activeSpecimen === undefined;
    }

    function chooseElement(number) {
      const previouslyActive = activeSpecimen;
      const sample = previouslyActive !== number ? specimens.get(number) : undefined;
      activeSpecimen = sample ? number : undefined;
      specimen.hidden = !sample;
      if (sample) {
        const data = inspectableElements.get(number);
        specimen.dataset.element = data.symbol;
        specimenTitle.textContent = `${sample.title || displayName(data)} · ${data.symbol}`;
        specimenPhase.hidden = !sample.label;
        specimenPhase.textContent = sample.label ?? '';
        specimenCondition.textContent = sample.condition ?? '';
        specimenImage.hidden = !sample.image;
        if (sample.image) {
          specimenImage.src = sample.image;
          specimenImage.alt = sample.alt ?? '';
        } else specimenImage.removeAttribute('src');
      }
      showFact(number);
      if (activeSpecimen !== previouslyActive) onSpecimen?.(sample ?? null, sample ? modelAnchor : undefined);
    }

    for (const [row, period] of periods.entries()) {
      for (const [column, number] of period.entries()) {
        if (!number) continue;
        const data = inspectableElements.get(number);
        const cell = node(data ? 'button' : 'div', 'periodic-board-cell');
        grid.append(place(cell, column + 2, row < 7 ? row + 2 : row + 3));
        if (!Number.isInteger(number)) {
          cell.classList.add('periodic-board-series');
          cell.textContent = number;
          continue;
        }
        cell.dataset.atomicNumber = String(number);
        cell.append(node('span', 'periodic-board-number', String(number)),
          node('span', 'periodic-board-symbol', symbols[number - 1]));
        if (!data) continue;

        cell.type = 'button';
        cell.dataset.boardInteractive = '';
        cell.dataset.periodicElement = data.symbol;
        const name = displayName(data);
        cell.setAttribute('aria-label', label('periodicElementLabel', `${name} (${data.symbol}), атомный номер ${number}`, { ...data, name }));
        cell.setAttribute('aria-controls', specimens.has(number) ? `${fact.id} ${specimen.id}` : fact.id);
        cell.addEventListener('click', () => chooseElement(number));
        buttons.set(number, cell);
      }
    }

    function setElements(data) {
      if (Array.isArray(data)) details = new Map(data.map(element => [element.atomicNumber, element]));
      showFact(current);
    }

    setElements(elements);
    board.append(header, grid, specimen);
    world.append(board);
    return { element: board, focus: () => title.focus({ preventScroll: true }), setElements };
  }

  window.NomadPeriodicBoard = { create };
})();
