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

  function flatDiagram() {
    const plate = node('button', 'nacl-diagram');
    plate.type = 'button';
    plate.tabIndex = -1;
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

  function create({ onLift, webgl = false }) {
    const paper = node('div', 'nacl-sheet');
    paper.dataset.naclSheet = '';
    paper.dataset.articleBlock = 'overview.ionic-lattice';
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
    diagram.addEventListener('click', () => lift.click());
    controls.append(modelStatus, lift);
    figure.append(diagram, controls);


    let lifted = false;

    function setLifted(active) {
      lifted = Boolean(active && webgl);
      paper.dataset.naclLifted = String(lifted);
      lift.setAttribute('aria-pressed', String(lifted));
      lift.textContent = lifted ? label('lower','Опустить 3D') : label('lift','Поднять 3D');
      diagram.setAttribute('aria-label', lift.textContent);
      diagram.setAttribute('aria-pressed', String(lifted));
      modelStatus.textContent = lifted ? label('lifted','Поднятая решётка') : label('printed','Печатная схема');
    }

    function setWebGL(enabled) {
      webgl = Boolean(enabled);
      paper.dataset.naclWebgl = String(webgl);
      lift.hidden = !webgl;
      diagram.disabled = !webgl;
      if (!webgl) setLifted(false);
    }

    const footer = node('div','nacl-navigation');
    footer.append(node('span','nacl-neighbours',label('layerVolume','Четыре соседа в слое, шесть в объёме.')));
    paper.append(figure, footer);
    setLifted(false);
    setWebGL(webgl);
    return { element: paper, diagram, setWebGL, setLifted, setRise(rise) { diagram.style.opacity = String(Math.max(0,1-3*rise)); } };
  }

  window.NomadNaclSheet = { create };
})();
