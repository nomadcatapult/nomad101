'use strict';

(() => {
  const layers = {
    native: 'Естественное распространение',
    introduced: 'Заносное распространение',
  };
  const toggles = new Map();
  const worldView = '-188 -86 376 154';
  const baliView = '113.8 7.75 3.65 1.495';
  const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);

  function setView(svg, local) {
    svg.setAttribute('viewBox', local ? baliView : worldView);
    svg.classList.toggle('range-local', local);
    for (const pattern of svg.querySelectorAll('pattern')) {
      if (local) pattern.setAttribute('patternTransform', 'scale(.035)');
      else pattern.removeAttribute('patternTransform');
    }
  }

  function markup(id) {
    const atlas = window.NOMAD_PLANT_RANGES;
    const plant = atlas?.species[id];
    if (!plant || !window.NOMAD_WORLD_LAND) return '';
    const present = Object.entries(plant.layers).filter(([, codes]) => codes.length);
    if (!present.length) return '';
    const hasAmed = window.NOMAD_CONTENT?.groups?.some(group => group.id === 'amed');
    const baliLink = hasAmed && atlas.bali ? `<a class="range-bali" href="#amed" aria-label="Бали — открыть подборку растений Амеда"><title>Растения Амеда на Бали</title><path d="${atlas.bali}"/></a>` : '';
    const svgLayers = present.map(([layer, codes]) => `<g class="range-layer" data-layer="${layer}">
      ${codes.map(code => `<path data-area="${code}" d="${atlas.areas[code]}"/>`).join('')}
    </g>`).join('');
    const buttons = present.map(([layer]) => `<button type="button" data-range-toggle="${layer}" aria-pressed="true" aria-controls="world-range">
      <span class="range-key ${layer}" aria-hidden="true"></span>${layers[layer]}
    </button>`).join('');
    const printLegend = present.map(([layer]) => `<span><i class="range-key ${layer}" aria-hidden="true"></i>${layers[layer]}</span>`).join('');
    return `<figure class="range-map" data-range="${id}">
      <svg id="world-range" class="range-globe" viewBox="${worldView}" role="${baliLink?'group':'img'}" aria-labelledby="world-range-title" aria-describedby="range-summary">
        <title id="world-range-title">Распространение ${esc(plant.name)} по ботаническим районам</title>
        <defs>
          <pattern id="range-native" patternUnits="userSpaceOnUse" width="2.8" height="2.8">
            <rect width="2.8" height="2.8" fill="#98b59a"/>
            <path d="M-1 1L1-1 M0 2.8L2.8 0 M1.8 3.8L3.8 1.8 M0 0L2.8 2.8 M-1 1.8L1 3.8 M1.8-1L3.8 1" stroke="#2b5a45" stroke-width=".41"/>
          </pattern>
          <pattern id="range-introduced" patternUnits="userSpaceOnUse" width="3" height="3">
            <rect width="3" height="3" fill="#f0d9ab"/>
            <path d="M-1 1L1-1 M0 3L3 0 M2 4L4 2" stroke="#825732" stroke-width=".48"/>
          </pattern>
        </defs>
        <path class="range-land" d="${window.NOMAD_WORLD_LAND}"/>
        ${svgLayers}
        <path class="range-equator" d="M-180 0H180"/>
        ${baliLink}
      </svg>
      <div class="range-controls" role="group" aria-label="Управление картой">${buttons}
        ${baliLink?'<button type="button" class="range-zoom" aria-controls="world-range" aria-pressed="false">Увеличить Бали</button>':''}
      </div>
      <div class="range-print">${printLegend}</div>
      <figcaption>
        <p id="range-summary">Штриховка показывает ботанические районы, где вид зарегистрирован в природе. Внутри района он встречается местами.</p>
        ${baliLink?'<p class="range-related"><a href="#amed">Что ещё растёт в Амеде, Бали →</a></p>':''}
        <p class="range-credit">Данные — <a href="https://doi.org/10.34885/egs6-cp24" target="_blank" rel="noopener noreferrer">Kew WCVP v16</a> (CC BY 3.0). Границы — <a href="https://github.com/floracodex/wgsrpd-geojson/releases/tag/v1.0.0" target="_blank" rel="noopener noreferrer">Flora Codex / TDWG</a> (CC BY 4.0), геометрия упрощена. Основа — Natural Earth. <a href="credits.html">Лицензии и атрибуция</a>.</p>
      </figcaption>
    </figure>`;
  }

  function bind(container) {
    if (!container) return;
    const id = container.dataset.range;
    if (!toggles.has(id)) toggles.set(id, new Set(Object.keys(layers)));
    const visible = toggles.get(id);
    const zoom = container.querySelector('.range-zoom');
    if (zoom) zoom.addEventListener('click', () => {
      const svg = container.querySelector('.range-globe');
      const zoomed = zoom.getAttribute('aria-pressed') === 'false';
      zoom.setAttribute('aria-pressed', String(zoomed));
      zoom.textContent = zoomed ? 'Карта мира' : 'Увеличить Бали';
      setView(svg, zoomed);
    });
    for (const button of container.querySelectorAll('[data-range-toggle]')) {
      const layer = button.dataset.rangeToggle;
      const foreground = container.querySelector(`[data-layer="${layer}"]`);
      function update() {
        button.setAttribute('aria-pressed', String(visible.has(layer)));
        foreground.dataset.hidden = String(!visible.has(layer));
      }
      button.addEventListener('click', () => {
        if (visible.has(layer)) visible.delete(layer);
        else visible.add(layer);
        update();
      });
      update();
    }
  }

  for (const [event, local] of [['beforeprint', false], ['afterprint', true]]) {
    window.addEventListener(event, () => {
      const activeZoom = document.querySelector('.range-zoom[aria-pressed="true"]');
      if (activeZoom) setView(activeZoom.closest('.range-map').querySelector('.range-globe'), local);
    });
  }

  window.NomadRangeMap = {markup, bind};
})();
