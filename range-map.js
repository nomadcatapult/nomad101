'use strict';

(() => {
  const layers = {
    native: 'Естественное распространение',
    introduced: 'Заносное распространение',
  };
  const toggles = new Map();
  const views = new Map();
  const worldView = '-188 -86 376 154';
  const baliView = '113.8 7.75 3.65 1.495';
  const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);

  function regionalView(view) {
    if (typeof view?.id !== 'string' || !view.id || typeof view.label !== 'string' || !view.label.trim()) return null;
    const parts = typeof view.viewBox === 'string' ? view.viewBox.trim().split(/[\s,]+/) : view.viewBox;
    if (!Array.isArray(parts) || parts.length !== 4) return null;
    const bounds = parts.map(Number);
    if (!bounds.every(Number.isFinite) || bounds[2] <= 0 || bounds[3] <= 0) return null;
    return {id:view.id, label:view.label.trim(), viewBox:bounds.join(' ')};
  }

  function patternTransform(viewBox) {
    return viewBox === worldView ? '' : `scale(${Math.min(1, Number(viewBox.split(' ')[2]) / 112)})`;
  }

  function setView(svg, viewBox) {
    const local = viewBox !== worldView;
    svg.setAttribute('viewBox', viewBox);
    svg.classList.toggle('range-local', local);
    for (const pattern of svg.querySelectorAll('pattern')) {
      if (local) pattern.setAttribute('patternTransform', patternTransform(viewBox));
      else pattern.removeAttribute('patternTransform');
    }
  }

  function markup(id, localView) {
    const atlas = window.NOMAD_PLANT_RANGES;
    const plant = atlas?.species[id];
    if (!plant || !window.NOMAD_WORLD_LAND) return '';
    const present = Object.entries(plant.layers).filter(([, codes]) => codes.length);
    if (!present.length) return '';
    const hasAmed = window.NOMAD_CONTENT?.groups?.some(group => group.id === 'amed');
    const baliLink = hasAmed && atlas.bali ? `<a class="range-bali" href="#amed" aria-label="Бали — открыть подборку растений Амеда"><title>Растения Амеда на Бали</title><path d="${atlas.bali}"/></a>` : '';
    const location = regionalView(localView);
    const choices = [];
    if (baliLink && location?.viewBox !== baliView) choices.push({key:'bali', label:'Увеличить Бали', place:'Бали', viewBox:baliView});
    if (location) choices.push({key:'location', label:`Увеличить · ${location.label}`, place:location.label, viewBox:location.viewBox});
    const locationId = location?.id ?? '';
    const remembered = views.get(id);
    const active = remembered?.location === locationId ? remembered.view : location ? 'location' : '';
    const choice = choices.find(choice => choice.key === active);
    const viewBox = choice?.viewBox ?? worldView;
    const transform = patternTransform(viewBox);
    const patternAttr = transform ? ` patternTransform="${transform}"` : '';
    const zoomButtons = choices.map(({key, label, place, viewBox}) => `<button type="button" class="range-zoom" aria-controls="world-range"
      data-range-view="${key}" data-range-view-box="${viewBox}" data-range-zoom-label="${esc(label)}" data-range-place="${esc(place)}" aria-pressed="${active===key}">${active===key?'Карта мира':esc(label)}</button>`).join('');
    const svgLayers = present.map(([layer, codes]) => `<g class="range-layer" data-layer="${layer}">
      ${codes.map(code => `<path data-area="${code}" d="${atlas.areas[code]}"/>`).join('')}
    </g>`).join('');
    const buttons = present.map(([layer]) => `<button type="button" data-range-toggle="${layer}" aria-pressed="true" aria-controls="world-range">
      <span class="range-key ${layer}" aria-hidden="true"></span>${layers[layer]}
    </button>`).join('');
    const printLegend = present.map(([layer]) => `<span><i class="range-key ${layer}" aria-hidden="true"></i>${layers[layer]}</span>`).join('');
    return `<figure class="range-map" data-range="${id}" data-range-location="${esc(locationId)}">
      <svg id="world-range" class="range-globe${transform?' range-local':''}" viewBox="${viewBox}" role="${baliLink?'group':'img'}" aria-labelledby="world-range-title" aria-describedby="range-summary">
        <title id="world-range-title">Распространение ${esc(plant.name)} по ботаническим районам</title>
        <defs>
          <pattern id="range-native" patternUnits="userSpaceOnUse" width="2.8" height="2.8"${patternAttr}>
            <rect width="2.8" height="2.8" fill="#98b59a"/>
            <path d="M-1 1L1-1 M0 2.8L2.8 0 M1.8 3.8L3.8 1.8 M0 0L2.8 2.8 M-1 1.8L1 3.8 M1.8-1L3.8 1" stroke="#2b5a45" stroke-width=".41"/>
          </pattern>
          <pattern id="range-introduced" patternUnits="userSpaceOnUse" width="3" height="3"${patternAttr}>
            <rect width="3" height="3" fill="#f0d9ab"/>
            <path d="M-1 1L1-1 M0 3L3 0 M2 4L4 2" stroke="#825732" stroke-width=".48"/>
          </pattern>
        </defs>
        <path class="range-land" d="${window.NOMAD_WORLD_LAND}"/>
        ${svgLayers}
        <path class="range-equator" d="M-180 0H180"/>
        ${baliLink}
      </svg>
      <div class="range-controls" role="group" aria-label="Управление картой">${buttons}${zoomButtons}</div>
      <div class="range-print">${printLegend}</div>
      <figcaption>
        <p class="range-view-place"${choice?'':' hidden'}>Масштаб · <strong>${esc(choice?.place ?? '')}</strong></p>
        <p id="range-summary">Штриховка показывает статус вида в ботаническом районе (WGSRPD, уровень 3). При увеличении точность остаётся прежней. Данные для отдельных островов и мест уточняют по местным наблюдениям.</p>
        ${baliLink?'<p class="range-related">Бали входит в ботанический район Малых Зондских островов. Пунктирный контур ведёт к подборке. <a href="#amed">Растения Амеда →</a></p>':''}
        <p class="range-credit">Данные — <a href="https://doi.org/10.34885/egs6-cp24" target="_blank" rel="noopener noreferrer">Kew WCVP v16</a> (CC BY 3.0). Границы — <a href="https://github.com/floracodex/wgsrpd-geojson/releases/tag/v1.0.0" target="_blank" rel="noopener noreferrer">Flora Codex / TDWG</a> (CC BY 4.0), геометрия упрощена. Основа — Natural Earth. <a href="credits.html">Лицензии и атрибуция</a>.</p>
      </figcaption>
    </figure>`;
  }

  function bind(container) {
    if (!container) return;
    const id = container.dataset.range;
    if (!toggles.has(id)) toggles.set(id, new Set(Object.keys(layers)));
    const visible = toggles.get(id);
    const svg = container.querySelector('.range-globe');
    const zoomButtons = container.querySelectorAll('.range-zoom');
    const place = container.querySelector('.range-view-place');
    for (const button of zoomButtons) {
      button.addEventListener('click', () => {
        const zoomed = button.getAttribute('aria-pressed') === 'false';
        for (const choice of zoomButtons) {
          const active = zoomed && choice === button;
          choice.setAttribute('aria-pressed', String(active));
          choice.textContent = active ? 'Карта мира' : choice.dataset.rangeZoomLabel;
        }
        place.hidden = !zoomed;
        place.querySelector('strong').textContent = zoomed ? button.dataset.rangePlace : '';
        views.set(id, {location:container.dataset.rangeLocation, view:zoomed ? button.dataset.rangeView : ''});
        setView(svg, zoomed ? button.dataset.rangeViewBox : worldView);
      });
    }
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

  for (const [event, printing] of [['beforeprint', true], ['afterprint', false]]) {
    window.addEventListener(event, () => {
      for (const map of document.querySelectorAll('.range-map')) {
        const activeZoom = map.querySelector('.range-zoom[aria-pressed="true"]');
        setView(map.querySelector('.range-globe'), printing ? worldView : activeZoom?.dataset.rangeViewBox ?? worldView);
      }
    });
  }

  window.NomadRangeMap = {markup, bind};
})();
