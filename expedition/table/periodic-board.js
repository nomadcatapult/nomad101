'use strict';

(() => {
  const elements = window.NomadPeriodicElements;
  const sequence = (first, count) => Array.from({length: count}, (_, index) => first + index);
  const lanthanides = {first: 57, last: 71, period: 6};
  const actinides = {first: 89, last: 103, period: 7};
  const rows = [
    [1, ...Array(16).fill(0), 2],
    [3, 4, ...Array(10).fill(0), ...sequence(5, 6)],
    [11, 12, ...Array(10).fill(0), ...sequence(13, 6)],
    sequence(19, 18), sequence(37, 18),
    [55, 56, lanthanides, ...sequence(72, 15)],
    [87, 88, actinides, ...sequence(104, 15)],
    [0, 0, ...sequence(57, 15)], [0, 0, ...sequence(89, 15)],
  ];
  const sources = {
    ciaaw: 'https://ciaaw.org/atomic-weights.htm',
    nist: 'https://www.nist.gov/pml/atomic-spectra-database',
    notation: 'https://physics.nist.gov/PhysRefData/ASD/Html/iehelp.html',
  };
  const words = {
    start: ['Выберите элемент. Диапазоны 57–71 и 89–103 ведут к нижним рядам.', 'Select an element. The 57–71 and 89–103 ranges lead to the bottom rows.', 'Pilih unsur. Rentang 57–71 dan 89–103 menuju baris bawah.', 'Elige un elemento. Los intervalos 57–71 y 89–103 llevan a las filas inferiores.'],
    heading: ['Сведения об элементе', 'Element details', 'Rincian unsur', 'Datos del elemento'],
    boron: ['Бор', 'Boron', 'Boron', 'Boro'],
    levels: ['Глубина объяснения', 'Level of detail', 'Tingkat detail', 'Nivel de detalle'],
    summary: ['Обзор', 'Overview', 'Ringkasan', 'Resumen'],
    atom: ['Атом', 'Atom', 'Atom', 'Átomo'],
    deeper: ['Электроны', 'Electrons', 'Elektron', 'Electrones'],
    period: ['Период', 'Period', 'Periode', 'Período'],
    group: ['Группа', 'Group', 'Golongan', 'Grupo'],
    protons: ['Протоны', 'Protons', 'Proton', 'Protones'],
    electrons: ['Электроны нейтрального атома', 'Electrons in a neutral atom', 'Elektron atom netral', 'Electrones del átomo neutro'],
    weight: ['Стандартный атомный вес', 'Standard atomic weight', 'Bobot atom standar', 'Peso atómico estándar'],
    noWeight: ['CIAAW не устанавливает', 'Not assigned by CIAAW', 'Tidak ditetapkan CIAAW', 'CIAAW no lo asigna'],
    spectra: ['Первая энергия ионизации нужна, чтобы удалить электрон из нейтрального атома. В NIST есть и конфигурации основного состояния.', 'First ionization energy is the energy needed to remove an electron from a neutral atom. NIST lists ground-state configurations.', 'Energi ionisasi pertama diperlukan untuk melepaskan elektron dari atom netral. NIST juga memuat konfigurasi keadaan dasar.', 'La primera energía de ionización permite extraer un electrón de un átomo neutro. El NIST también recoge las configuraciones del estado fundamental.'],
    notation: ['Обозначения', 'Notation', 'Notasi', 'Notación'],
    bring: ['Принести карточку', 'Bring card', 'Bawa kartu', 'Traer tarjeta'],
    article: ['К карточке', 'Go to card', 'Buka kartu', 'Ir a la tarjeta'],
    inSalt: ['В составе NaCl', 'In NaCl', 'Dalam NaCl', 'En el NaCl'],
  };
  const locales = ['ru', 'en', 'id', 'es'];
  const defaultStorageKey = 'nomad101.table.periodic-sheet.v1';
  const gripLabels = {
    close: ['Собрать таблицу. Потяни кристалл от водорода.', 'Stack the table. Pull the crystal away from hydrogen.',
      'Tumpuk tabel. Tarik kristal menjauhi hidrogen.', 'Apilar la tabla. Tira del cristal en sentido opuesto al hidrógeno.'],
    open: ['Развернуть таблицу. Потяни кристалл к водороду.', 'Unfold the table. Pull the crystal towards hydrogen.',
      'Bentangkan tabel. Tarik kristal ke arah hidrogen.', 'Desplegar la tabla. Tira del cristal hacia el hidrógeno.'],
  };
  const edges = ['top', 'bottom', 'left', 'right'];
  const stackDepth = 23;
  const crystalRadius = 22;
  const crystalApothem = crystalRadius * Math.sqrt(3) / 2;
  const featureKeys = new Map([[11, 'periodicSodium'], [17, 'periodicChlorine'], [80, 'periodicMercury']]);
  // Only reviewed compounds, using the atomic numbers from article.elements.
  // Do not infer membership from a card title, aliases or formula spelling.
  const compounds = new Map([['sodium-chloride', {members:[11,17], heading:'inSalt'}]]);

  const summaries = new Map([
    [11, {
      body: [
        'Натрий — мягкий щелочной металл. При 20 °C и 1 бар он твёрдый. Плавится примерно при 98 °C.',
        'Sodium is a soft alkali metal. It is solid at 20 °C and 1 bar and melts at about 98 °C.',
        'Natrium adalah logam alkali yang lunak. Pada 20 °C dan 1 bar, natrium padat. Titik leburnya sekitar 98 °C.',
        'El sodio es un metal alcalino blando. Es sólido a 20 °C y 1 bar y se funde a unos 98 °C.',
      ],
      relation: ['ион Na⁺', 'Na⁺ ion', 'ion Na⁺', 'ion Na⁺'],
      references: [['NIST WebBook', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7440235&Mask=4'],
        ['RSC', 'https://periodic-table.rsc.org/element/11/sodium']],
    }],
    [17, {
      body: [
        'В молекуле Cl₂ два атома хлора. При 20 °C и 1 бар простое вещество хлор — жёлто-зелёный газ.',
        'A Cl₂ molecule contains two chlorine atoms. At 20 °C and 1 bar, elemental chlorine is a yellow-green gas.',
        'Molekul Cl₂ terdiri atas dua atom klorin. Pada 20 °C dan 1 bar, klorin murni berupa gas kuning kehijauan.',
        'Una molécula de Cl₂ contiene dos átomos de cloro. A 20 °C y 1 bar, el cloro elemental es un gas amarillo verdoso.',
      ],
      relation: ['хлорид-ион Cl⁻', 'chloride ion Cl⁻', 'ion klorida Cl⁻', 'ion cloruro Cl⁻'],
      references: [['NIST WebBook', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7782505&Mask=4'],
        ['RSC', 'https://periodic-table.rsc.org/element/17/chlorine']],
    }],
    [80, {
      body: [
        'Ртуть — серебристый металл. При 20 °C и 1 бар она жидкая. Затвердевает примерно при −39 °C.',
        'Mercury is a silvery metal. It is liquid at 20 °C and 1 bar and freezes at about −39 °C.',
        'Raksa adalah logam keperakan. Pada 20 °C dan 1 bar, raksa cair. Titik bekunya sekitar −39 °C.',
        'El mercurio es un metal plateado. Es líquido a 20 °C y 1 bar y se solidifica a unos −39 °C.',
      ],
      references: [['NIST WebBook', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7439976&Mask=4'],
        ['RSC', 'https://periodic-table.rsc.org/element/80/mercury']],
    }],
  ]);

  function node(tag, className, content) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (content !== undefined) result.textContent = content;
    return result;
  }

  function place(element, column, row, width = 1) {
    element.style.gridColumn = `${column} / span ${width}`;
    element.style.gridRow = String(row);
    return element;
  }

  function button(className, text) {
    const result = node('button', className, text);
    result.type = 'button';
    result.dataset.boardInteractive = '';
    return result;
  }

  function source(title, url) {
    const result = node('a', '', title);
    result.href = url;
    result.target = '_blank';
    result.rel = 'noopener noreferrer';
    result.dataset.boardInteractive = '';
    return result;
  }

  function readState(storage,storageKey) {
    try {
      const value = JSON.parse(storage.getItem(storageKey));
      if (value?.version === 1) return value;
    } catch { /* Storage can be unavailable. */ }
    return {};
  }

  function create({world, rect, t, language = () => 'ru', specimens = new Map(), canBring, onBring, articles = new Map(), onArticle, onCrystal,
    storage = window.localStorage}) {
    const prefix = 'periodic-board';
    function label(key, fallback, params) {
      const translated = t?.(key, params);
      return translated && translated !== key ? translated : fallback;
    }
    const localized = values => values[locales.indexOf(language())] ?? values[0];
    const word = key => localized(words[key]);
    function displayName(number) {
      if (number === 5) return word('boron');
      const data = elements[number - 1];
      const name = language() === 'ru' ? data.ru : data.en;
      return featureKeys.has(number) ? label(featureKeys.get(number), name) : name;
    }

    const board = node('article', 'periodic-board');
    board.dataset.periodicBoard = '';
    board.setAttribute('aria-labelledby', `${prefix}-title`);
    // Keep the print at 1× inside the 2× world without changing its world-space footprint.
    const backing = world.style.zoom === '2' ? 2 : 1;
    if (backing === 2) board.style.zoom = '.5';
    function paintRect() {
      const bottom = rect.bottom ?? 0;
      const elevation = rect.elevation ?? bottom;
      const inset = (backing - 1) / 2;
      const transform = `translateZ(${elevation * backing}px) rotate(${rect.angle ?? 0}deg)`;
      Object.assign(board.style, {
        left: `${rect.x * backing + rect.width * inset}px`, top: `${rect.y * backing + rect.height * inset}px`,
        width: `${rect.width}px`, height: `${rect.height}px`,
        transform: backing === 1 ? transform : `${transform} scale3d(${backing},${backing},${backing})`,
      });
      board.style.setProperty('--periodic-depth', `${Math.max(0, elevation - bottom)}px`);
    }
    paintRect();
    function addEdges(parent) {
      for (const side of edges) {
        const edge = node('span', 'periodic-board-edge');
        edge.dataset.side = side;
        edge.setAttribute('aria-hidden', 'true');
        parent.append(edge);
      }
    }
    addEdges(board);

    const header = node('header', 'periodic-board-header');
    const title = node('h2', '', label('periodicHeading', 'Периодическая таблица элементов'));
    title.id = `${prefix}-title`;
    title.tabIndex = -1;
    header.append(title);

    const grid = node('div', 'periodic-board-grid');
    grid.id = `${prefix}-grid`;
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', label('periodicGrid', '18 групп и 7 периодов, лантаноиды и актиноиды вынесены вниз'));
    for (const group of sequence(1, 18)) {
      grid.append(place(node('span', 'periodic-board-index', String(group)), group + 1, 1));
    }
    for (const period of sequence(1, 7)) {
      grid.append(place(node('span', 'periodic-board-index', String(period)), 1, period + 1));
    }
    const seriesLabel = period => period === 6 ? label('periodicLanthanides', 'Лантаноиды') : label('periodicActinides', 'Актиноиды');
    grid.append(place(node('span', 'periodic-board-series-name', seriesLabel(6)), 1, 10, 3));
    grid.append(place(node('span', 'periodic-board-series-name', seriesLabel(7)), 1, 11, 3));

    const fact = node('section', 'periodic-board-fact');
    fact.id = `${prefix}-fact`;
    fact.setAttribute('aria-labelledby', `${prefix}-fact-title`);
    const factBar = node('div', 'periodic-board-fact-bar');
    const factTitle = node('h3');
    factTitle.id = `${prefix}-fact-title`;
    factTitle.setAttribute('aria-live', 'polite');
    const factBody = node('div', 'periodic-board-fact-body');
    factBody.id = `${prefix}-fact-body`;
    const controls = node('div', 'periodic-board-levels');
    controls.setAttribute('role', 'radiogroup');
    controls.setAttribute('aria-label', word('levels'));
    const modes = ['summary', 'atom', 'deeper'].map((key, index) => {
      const control = button('periodic-board-level', word(key));
      control.dataset.periodicLevel = String(index + 1);
      control.setAttribute('role', 'radio');
      control.setAttribute('aria-controls', factBody.id);
      control.addEventListener('click', () => changeLevel(index));
      controls.append(control);
      return control;
    });
    controls.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = {ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1}[event.key];
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? modes.length - 1 :
        step ? (level - 1 + step + modes.length) % modes.length : undefined;
      if (index === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      changeLevel(index, true);
    });
    factBar.append(factTitle, controls);
    const bring = button('periodic-board-bring', word('bring'));
    bring.dataset.periodicBring = '';
    bring.addEventListener('click', () => {
      const sample = specimens.get(current);
      if (sample && canBring?.(sample, elements[current - 1])) onBring?.(sample);
    });
    const article = button('periodic-board-bring', word('article'));
    article.dataset.periodicArticle = '';
    article.addEventListener('click', () => {
      const id = articles.get(current);
      if (id) onArticle?.(id);
    });
    factBar.append(bring, article);
    fact.append(factBar, factBody);

    const buttons = new Map();
    const content = new Map();
    const saved = readState(storage,defaultStorageKey);
    let current = Number.isInteger(saved.atomicNumber) && saved.atomicNumber > 0 && saved.atomicNumber <= elements.length
      ? saved.atomicNumber : undefined;
    let level = current && [1, 2, 3].includes(saved.level) ? saved.level : 1;
    let folded = saved.folded === true;
    const numberByArticle=new Map(Array.from(articles,([number,id])=>[id,number]));
    let compound, selectedCard, overview=false;

    function saveState() {
      try {
        storage.setItem(defaultStorageKey, JSON.stringify({version:1, folded, atomicNumber:current ?? null, level}));
      } catch { /* Folding and selection remain available for this session. */ }
    }

    function changeLevel(index, moveFocus = false) {
      level = index + 1;
      showFact();
      saveState();
      if (moveFocus) modes[index].focus({preventScroll:true});
    }

    function addSources(...items) {
      const line = node('div', 'periodic-board-sources');
      for (const [text, url] of items) line.append(source(text, url));
      factBody.append(line);
      return line;
    }

    function metrics(entries) {
      const list = node('dl', 'periodic-board-metrics');
      for (const [name, value] of entries) {
        const item = node('div');
        item.append(node('dt', '', name), node('dd', '', String(value)));
        list.append(item);
      }
      factBody.append(list);
    }

    function showFact() {
      fact.dataset.level = String(level);
      const data = !overview && current && content.get(current);
      controls.hidden = !data;
      const sample = specimens.get(current);
      bring.hidden = overview || !sample || !canBring?.(sample, data);
      article.hidden = overview || !articles.has(current);
      article.textContent = word('article');
      fact.dataset.element = data?.symbol ?? '';
      const titleText = overview ? word(compound.heading) : data ? `${displayName(current)} · ${data.symbol}` : word('heading');
      if (factTitle.textContent !== titleText) factTitle.textContent = titleText;
      for (const [index, control] of modes.entries()) {
        const checked = index + 1 === level;
        control.setAttribute('aria-checked', String(checked));
        control.tabIndex = checked ? 0 : -1;
      }
      factBody.replaceChildren();
      if(overview){
        for(const z of compound.members){
          const line=node('p','periodic-board-relation');
          line.append(node('strong','',displayName(z)), ' · '+localized(summaries.get(z).relation));
          factBody.append(line);
        }
        factBody.scrollTop=0;
        return;
      }
      if (!data) {
        factBody.append(node('p', '', word('start')));
        return;
      }
      if (level === 1) {
        const summary = summaries.get(current);
        const text = node('p', '', summary ? localized(summary.body) :
          (data.group ? label('periodicElementFacts', `${data.symbol} · ${word('group')} ${data.group} · ${word('period')} ${data.period}`, data)
            : `${data.symbol} · Z ${current} · ${seriesLabel(data.period)} · ${word('period')} ${data.period}`));
        text.dataset.periodicSummary = '';
        factBody.append(text);
        if (summary?.relation) {
          const relation = node('p', 'periodic-board-relation');
          relation.dataset.periodicRelation = 'sodium-chloride';
          relation.append(node('strong', '', word('inSalt')), ` · ${localized(summary.relation)}`);
          factBody.append(relation);
        }
        if (summary) addSources(...summary.references);
      } else if (level === 2) {
        metrics([[word('protons'), current], [word('electrons'), current], [word('period'), data.period],
          ...(data.group ? [[word('group'), data.group]] : []),
          [word('weight'), data.weight?.replace(',', ', ') ?? word('noWeight')]]);
        addSources(['Standard Atomic Weights 2024 · © CIAAW / IUPAC', sources.ciaaw]);
      } else {
        factBody.append(node('p', 'periodic-board-comment', word('spectra')));
        addSources(['NIST ASD', sources.nist], [word('notation'), sources.notation]);
      }
      factBody.scrollTop = 0;
    }

    function repaintChoice() {
      const primary=overview ? compound.members[0] : current??1;
      for (const [z,cell] of buttons){
        const member=compound?.members.includes(z)??false;
        cell.toggleAttribute('data-compound-member',member);
        if(member)cell.setAttribute('aria-description',word(compound.heading));
        else cell.removeAttribute('aria-description');
        cell.setAttribute('aria-pressed',String(!overview && z===current));
        cell.tabIndex=z===primary?0:-1;
      }
      if(!foldAnimation)miniature=undefined;
      showFact();
    }

    function highlightCompound(id,force=false) {
      // A dock repaint must not undo an explicit click on a single element.
      if(!force && id===selectedCard)return;
      selectedCard=id;
      const single=numberByArticle.get(id);
      if(single && buttons.has(single)){
        compound=undefined;
        choose(single);
        return;
      }
      const next=compounds.get(id);
      if(next===compound && !force)return;
      compound=next;
      overview=!!compound;
      repaintChoice();
    }

    function leaveCompound() {
      // Keep selectedCard so normal dock updates don't reapply a dismissed context.
      if(!compound)return;
      compound=undefined;
      overview=false;
      repaintChoice();
    }

    function choose(number, moveFocus = false) {
      overview=false;
      current=number;
      repaintChoice();
      if (moveFocus) buttons.get(number).focus({preventScroll:true});
      saveState();
    }

    function navigateCell(event, row, column) {
      const key = event.key;
      if (event.altKey || event.ctrlKey || event.metaKey ||
          !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      const cells = rows[row].filter(Number.isInteger).filter(Boolean);
      if (key === 'Home' || key === 'End') {
        choose(key === 'Home' ? cells[0] : cells.at(-1), true);
      } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const next = cells[cells.indexOf(rows[row][column]) + (key === 'ArrowRight' ? 1 : -1)];
        if (next) choose(next, true);
      } else {
        const next = rows[row + (key === 'ArrowDown' ? 1 : -1)];
        if (!next) return;
        const columns = next.map((value, i) => ({value, diff: Math.abs(i - column)}))
          .filter(({value}) => Number.isInteger(value) && value).sort((a, b) => a.diff - b.diff);
        if (columns.length) choose(columns[0].value, true);
      }
    }

    for (const [row, period] of rows.entries()) {
      for (const [column, value] of period.entries()) {
        if (!value) continue;
        if (!Number.isInteger(value)) {
          const numbers = `${value.first}–${value.last}`;
          const range = button('periodic-board-cell periodic-board-series', numbers);
          range.dataset.periodicRange = numbers;
          range.setAttribute('aria-label', `${seriesLabel(value.period)} · ${numbers}`);
          range.setAttribute('aria-controls', fact.id);
          range.addEventListener('click', () => choose(value.first, true));
          grid.append(place(range, column + 2, row + 2));
          continue;
        }
        const data = {...elements[value - 1], atomicNumber: value,
          group: row < 7 ? column + 1 : undefined, period: row < 7 ? row + 1 : row - 1};
        content.set(value, data);
        const name = displayName(value);
        const cell = button('periodic-board-cell');
        cell.dataset.atomicNumber = String(value);
        cell.dataset.periodicElement = data.symbol;
        if (row >= 7) cell.dataset.periodicSeries = row === 7 ? 'lanthanides' : 'actinides';
        cell.tabIndex = value === (current ?? 1) ? 0 : -1;
        cell.setAttribute('aria-pressed', String(value === current));
        cell.setAttribute('aria-controls', fact.id);
        cell.setAttribute('aria-label', label('periodicElementLabel', `${name} (${data.symbol}), Z ${value}`, {...data, name}));
        cell.append(node('span', 'periodic-board-number', String(value)),
          node('span', 'periodic-board-symbol', data.symbol));
        cell.addEventListener('click', () => choose(value));
        cell.addEventListener('keydown', event => navigateCell(event, row, column));
        buttons.set(value, cell);
        grid.append(place(cell, column + 2, row < 7 ? row + 2 : row + 3));
      }
    }

    grid.append(fact);
    showFact();
    const stack = node('div', 'periodic-stack');
    stack.dataset.periodicStack = '';
    stack.setAttribute('aria-hidden', 'true');
    const packet = node('div', 'periodic-stack-packet');
    packet.append(node('span', 'periodic-stack-number', '1'), node('span', 'periodic-stack-symbol', 'H'));
    addEdges(packet);
    stack.append(packet);
    board.append(header, grid, stack);
    world.append(board);

    // Measure the existing H cell once, before hiding the print. The sheet and stack then share the same world pose.
    const hydrogen = buttons.get(1);
    const stackRect = {x:hydrogen.offsetLeft - 9, y:hydrogen.offsetTop - 9,
      width:hydrogen.offsetWidth + 18, height:hydrogen.offsetHeight + 18, depth:stackDepth};
    const miniatureCells = [...buttons].map(([number,cell]) => ({number,x:cell.offsetLeft,y:cell.offsetTop,
      width:cell.offsetWidth,height:cell.offsetHeight}));
    Object.assign(stack.style, {left:`${stackRect.x}px`, top:`${stackRect.y}px`,
      width:`${stackRect.width}px`, height:`${stackRect.height}px`});
    stack.style.setProperty('--periodic-stack-rise', `${stackDepth}px`);

    const crystalPrint = node('div', 'periodic-crystal-print');
    crystalPrint.setAttribute('aria-hidden', 'true');
    const crystalShadow = node('div', 'periodic-crystal-shadow');
    crystalShadow.setAttribute('aria-hidden', 'true');
    world.append(crystalShadow, crystalPrint);
    let crystalProgress = 0;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let miniature;
    let foldAnimation;
    let focusAfterFold = false;

    function drawMiniature() {
      const canvas = node('canvas', 'periodic-fold-print');
      canvas.width = 256;
      canvas.height = Math.round(canvas.width * rect.height / rect.width);
      canvas.setAttribute('aria-hidden', 'true');
      const ink = canvas.getContext('2d');
      if (!ink) return;
      const sx = canvas.width / rect.width;
      const sy = canvas.height / rect.height;
      ink.fillStyle = '#f3e6c6';
      ink.fillRect(0,0,canvas.width,canvas.height);
      ink.strokeStyle = '#b5a079';
      ink.strokeRect(.5,.5,canvas.width-1,canvas.height-1);
      ink.fillStyle = '#233c3e';
      ink.font = `bold ${52*sx}px Georgia`;
      ink.fillText(title.textContent,79*sx,88*sy,canvas.width-92*sx);
      ink.fillRect(36*sx,110*sy,1537*sx,.4);
      ink.textAlign = 'center';
      ink.font = `600 ${35*sx}px sans-serif`;
      for (const {number,x,y,width,height} of miniatureCells) {
        ink.fillStyle = compound?.members.includes(number) ? (number===11?'#efc08e':'#b5d5c4') :
          number >= 89 && number <= 103 ? '#eddec5' : number >= 57 && number <= 71 ? '#e2e7cc' : '#fbf0d6';
        ink.fillRect(x*sx,y*sy,width*sx,height*sy);
        ink.strokeRect(x*sx,y*sy,width*sx,height*sy);
        ink.fillStyle = '#233c3e';
        ink.fillText(elements[number-1].symbol,(x+width/2)*sx,(y+height*.72)*sy);
      }
      return canvas;
    }

    function finishFoldMotion() {
      const previous = foldAnimation;
      foldAnimation = undefined;
      previous?.cancel();
      miniature?.remove();
      miniature=undefined;
      delete board.dataset.periodicFoldMotion;
      grid.inert = folded;
      if (focusAfterFold && !folded && board.isConnected) title.focus({preventScroll:true});
      focusAfterFold = false;
    }

    function animateFold() {
      if (motion.matches || !board.isConnected || typeof board.animate !== 'function') {
        finishFoldMotion();
        return;
      }
      if (foldAnimation) {
        board.dataset.periodicFoldMotion = folded ? 'close' : 'open';
        foldAnimation.reverse();
        return;
      }
      miniature ??= drawMiniature();
      if (!miniature) return;
      const frame = ({x,y,width,height},z) => {
        const point = window.NomadTableStationPose.pointOnRect(rect,{x,y});
        return `translate3d(${point.x}px,${point.y}px,${z}px) rotate(${rect.angle ?? 0}deg) scale(${width/miniature.width},${height/miniature.height})`;
      };
      const elevation = rect.elevation ?? 0;
      miniature.style.width = `${miniature.width}px`;
      miniature.style.height = `${miniature.height}px`;
      world.append(miniature);
      board.dataset.periodicFoldMotion = folded ? 'close' : 'open';
      const animation = miniature.animate([
        {transform:frame({x:0,y:0,width:rect.width,height:rect.height},elevation+.2)},
        {transform:frame(stackRect,elevation+stackDepth+.2)},
      ],{duration:230,easing:'cubic-bezier(.3,.12,.27,1)',direction:folded?'normal':'reverse',fill:'both'});
      foldAnimation = animation;
      animation.onfinish = () => { if (foldAnimation === animation) finishFoldMotion(); };
    }

    function crystalPose(progress) {
      const phase = folded ? progress : 1 - progress;
      const turn = phase * Math.PI / 3;
      // Roll the hexagonal section around the edge touching the paper.
      const radiusHalf = crystalRadius / 2;
      const advance = radiusHalf * (1 - Math.cos(turn)) + crystalApothem * Math.sin(turn);
      const height = radiusHalf * Math.sin(turn) + crystalApothem * Math.cos(turn);
      const pointOnRect = window.NomadTableStationPose.pointOnRect;
      const x = stackRect.x + stackRect.width / 2 - 14;
      const y = -50 + advance;
      const step = 16;
      const point = pointOnRect(rect, {x,y});
      const ahead = pointOnRect(rect, {x,y:y + (folded ? step : -step)});
      const base = 0.2;
      return {point, z:base + height, ground:base, yaw:rect.angle ?? 0, turn, phase, radius:crystalRadius, expanded:!folded,
        direction:{x:(ahead.x-point.x)/step, y:(ahead.y-point.y)/step},
        label:localized(folded ? gripLabels.open : gripLabels.close)};
    }

    function paintCrystal() {
      const pose = crystalPose(crystalProgress);
      const {point,z,ground,turn,yaw,phase} = pose;
      const move = `translate3d(-50%,-50%,`;
      Object.assign(crystalShadow.style,{left:`${point.x}px`,top:`${point.y}px`,
        transform:`${move}${ground+.05}px) rotate(${yaw}deg)`});
      Object.assign(crystalPrint.style,{left:`${point.x}px`,top:`${point.y}px`,
        transform:`${move}${z}px) rotate(${yaw}deg) rotateX(${-turn}rad)`});
      crystalPrint.dataset.periodicRoll = String(phase);
      onCrystal(pose);
    }

    function paintFold() {
      board.dataset.folded = String(folded);
      grid.inert = folded || Boolean(foldAnimation);
      crystalProgress = 0;
      paintCrystal();
    }
    paintFold();

    return {
      element: board,
      highlightCompound,
      leaveCompound,
      hasCompound:id=>compounds.has(id),
      hasElement:id=>numberByArticle.has(id),
      dispose() { focusAfterFold = false; finishFoldMotion(); board.remove(); crystalPrint.remove(); crystalShadow.remove(); },
      get folded() { return folded; },
      stackRect,
      grip: () => ({...crystalPose(0),controls:grid.id}),
      paintCrystal,
      setCrystalProgress(progress) {
        if (progress === crystalProgress) return;
        crystalProgress = progress;
        paintCrystal();
      },
      focus() {
        if (foldAnimation) focusAfterFold = true;
        else title.focus({preventScroll:true});
      },
      setFolded(next) {
        if (folded === next) return false;
        folded = next;
        animateFold();
        paintFold();
        saveState();
        return true;
      },
      setRect(next) {
        if (foldAnimation) finishFoldMotion();
        rect = next;
        paintRect();
        paintCrystal();
      },
    };
  }

  window.NomadPeriodicBoard = {create};
})();
