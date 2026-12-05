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
    mercury: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7439976&Mask=4',
  };
  const words = {
    start: ['Выберите элемент. Диапазоны 57–71 и 89–103 ведут к нижним рядам.', 'Select an element. The 57–71 and 89–103 ranges lead to the bottom rows.', 'Pilih unsur. Rentang 57–71 dan 89–103 menuju baris bawah.', 'Elige un elemento. Los intervalos 57–71 y 89–103 llevan a las filas inferiores.'],
    heading: ['Сведения об элементе', 'Element details', 'Rincian unsur', 'Datos del elemento'],
    levels: ['Глубина объяснения', 'Level of detail', 'Tingkat detail', 'Nivel de detalle'],
    summary: ['Кратко', 'Overview', 'Ringkasan', 'Resumen'],
    atom: ['Атом', 'Atom', 'Atom', 'Átomo'],
    deeper: ['Электроны', 'Electrons', 'Elektron', 'Electrones'],
    period: ['Период', 'Period', 'Periode', 'Período'],
    group: ['Группа', 'Group', 'Golongan', 'Grupo'],
    protons: ['Протоны', 'Protons', 'Proton', 'Protones'],
    electrons: ['Электроны нейтрального атома', 'Electrons in a neutral atom', 'Elektron atom netral', 'Electrones del átomo neutro'],
    weight: ['Стандартный атомный вес', 'Standard atomic weight', 'Bobot atom standar', 'Peso atómico estándar'],
    noWeight: ['CIAAW не устанавливает', 'Not assigned by CIAAW', 'Tidak ditetapkan CIAAW', 'CIAAW no lo asigna'],
    spectra: ['Конфигурацию основного состояния и первую энергию ионизации можно сверить в справочнике NIST. Первая энергия ионизации показывает, сколько энергии нужно, чтобы удалить электрон из нейтрального атома.', 'See the NIST reference for ground-state configurations and first ionization energies. The first ionization energy is the energy needed to remove an electron from a neutral atom.', 'Lihat rujukan NIST untuk konfigurasi keadaan dasar dan energi ionisasi pertama. Energi ionisasi pertama adalah energi yang diperlukan untuk melepaskan satu elektron dari atom netral.', 'Consulta la referencia del NIST para las configuraciones del estado fundamental y las primeras energías de ionización. La primera energía de ionización es la energía necesaria para extraer un electrón de un átomo neutro.'],
    notation: ['Обозначения', 'Notation', 'Notasi', 'Notación'],
    bring: ['Принести карточку', 'Bring card', 'Bawa kartu', 'Traer tarjeta'],
    mercury: ['Серебристый металл. При 20 °C и 1 бар ртуть жидкая.', 'A silvery metal. Mercury is liquid at 20 °C and 1 bar.', 'Logam keperakan. Raksa cair pada 20 °C dan 1 bar.', 'Metal plateado. El mercurio es líquido a 20 °C y 1 bar.'],
  };
  const locales = ['ru', 'en', 'id', 'es'];
  const featureKeys = new Map([[11, 'periodicSodium'], [17, 'periodicChlorine'], [80, 'periodicMercury']]);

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

  function create({world, rect, t, language = () => 'ru', specimens = new Map(), canBring, onBring}) {
    function label(key, fallback, params) {
      const translated = t?.(key, params);
      return translated && translated !== key ? translated : fallback;
    }
    const word = key => words[key][locales.indexOf(language())] ?? words[key][0];
    function displayName(number) {
      const data = elements[number - 1];
      const name = language() === 'ru' ? data.ru : data.en;
      return featureKeys.has(number) ? label(featureKeys.get(number), name) : name;
    }

    const board = node('article', 'periodic-board');
    board.dataset.periodicBoard = '';
    board.setAttribute('aria-labelledby', 'periodic-board-title');
    function paintRect() {
      const bottom = rect.bottom ?? 0;
      const elevation = rect.elevation ?? bottom;
      Object.assign(board.style, {
        left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`,
        transform: `translateZ(${elevation}px) rotate(${rect.angle ?? 0}deg)`,
      });
      board.style.setProperty('--periodic-depth', `${Math.max(0, elevation - bottom)}px`);
    }
    paintRect();
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const edge = node('span', 'periodic-board-edge');
      edge.dataset.side = side;
      edge.setAttribute('aria-hidden', 'true');
      board.append(edge);
    }

    const header = node('header', 'periodic-board-header');
    const title = node('h2', '', label('periodicHeading', 'Периодическая таблица элементов'));
    title.id = 'periodic-board-title';
    title.tabIndex = -1;
    header.append(title);

    const grid = node('div', 'periodic-board-grid');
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
    fact.id = 'periodic-board-fact';
    fact.setAttribute('aria-labelledby', 'periodic-board-fact-title');
    const factBar = node('div', 'periodic-board-fact-bar');
    const factTitle = node('h3');
    factTitle.id = 'periodic-board-fact-title';
    factTitle.setAttribute('aria-live', 'polite');
    const factBody = node('div', 'periodic-board-fact-body');
    const controls = node('div', 'periodic-board-levels');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', word('levels'));
    const modes = ['summary', 'atom', 'deeper'].map((key, index) => {
      const control = button('periodic-board-level', `${index + 1} · ${word(key)}`);
      control.dataset.periodicLevel = String(index + 1);
      control.addEventListener('click', () => {
        level = index + 1;
        showFact();
      });
      controls.append(control);
      return control;
    });
    factBar.append(factTitle, controls);
    const bring = button('periodic-board-bring', word('bring'));
    bring.dataset.periodicBring = '';
    bring.addEventListener('click', () => {
      const sample = specimens.get(current);
      if (sample && canBring?.(sample, elements[current - 1])) onBring?.(sample);
    });
    factBar.append(bring);
    fact.append(factBar, factBody);

    const buttons = new Map();
    const content = new Map();
    let current;
    let level = 1;
    let descriptions = new Map();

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
      const data = current && content.get(current);
      controls.hidden = !data;
      const sample = specimens.get(current);
      bring.hidden = !sample || !canBring?.(sample, data);
      fact.dataset.element = data?.symbol ?? '';
      factTitle.textContent = data ? `${displayName(current)} · ${data.symbol}` : word('heading');
      for (const [index, control] of modes.entries()) control.setAttribute('aria-pressed', String(index + 1 === level));
      factBody.replaceChildren();
      if (!data) {
        factBody.append(node('p', '', word('start')));
        return;
      }
      if (level === 1) {
        const detail = descriptions.get(current)?.description;
        const text = node('p', '', detail || (current === 80 ? word('mercury') : null) ||
          (data.group ? label('periodicElementFacts', `${data.symbol} · ${word('group')} ${data.group} · ${word('period')} ${data.period}`, data)
            : `${data.symbol} · Z ${current} · ${seriesLabel(data.period)} · ${word('period')} ${data.period}`));
        if (detail) text.lang = 'ru';
        factBody.append(text);
        if (current === 80) addSources(['NIST WebBook', sources.mercury]);
      } else if (level === 2) {
        addSources(['Standard Atomic Weights 2024 · © CIAAW / IUPAC', sources.ciaaw]);
        metrics([[word('protons'), current], [word('electrons'), current], [word('period'), data.period],
          ...(data.group ? [[word('group'), data.group]] : []),
          [word('weight'), data.weight?.replace(',', ', ') ?? word('noWeight')]]);
      } else {
        addSources(['NIST ASD', sources.nist], [word('notation'), sources.notation]);
        factBody.append(node('p', 'periodic-board-comment', word('spectra')));
      }
      factBody.scrollTop = 0;
    }

    function choose(number, moveFocus = false) {
      const previous = current;
      current = number;
      if (previous !== undefined) buttons.get(previous).setAttribute('aria-pressed', 'false');
      for (const [z, cell] of buttons) cell.tabIndex = z === number ? 0 : -1;
      const selected = buttons.get(number);
      selected.setAttribute('aria-pressed', 'true');
      if (moveFocus) selected.focus({preventScroll: true});
      showFact();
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
        cell.tabIndex = value === 1 ? 0 : -1;
        cell.setAttribute('aria-pressed', 'false');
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
    board.append(header, grid);
    world.append(board);
    return {
      element: board,
      focus: () => title.focus({preventScroll: true}),
      setElements(data) {
        if (Array.isArray(data)) descriptions = new Map(data.map(element => [element.atomicNumber, element]));
        showFact();
      },
      setRect(next) {
        rect = next;
        paintRect();
      },
    };
  }

  window.NomadPeriodicBoard = {create};
})();
