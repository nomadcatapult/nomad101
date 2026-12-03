'use strict';

(() => {
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const layerNames = {native: 'Естественный', introduced: 'Заносный'};
  const layerKeys = Object.keys(layerNames);
  let sheetCount = 0;

  function coastline(land) {
    // The Natural Earth rings close at the antimeridian and the South Pole.
    // Fill the closed rings, then ink the coast without those closure edges.
    return land.replace(/M([^Z]+)Z/g, (ring, coordinates) => {
      if (!/(?:^| )-?(?:179\.99|180\.00),|,(?:89\.99|90\.00)(?: |$)/.test(coordinates)) return ring;
      const points = coordinates.split(' ');
      const positions = points.map(point => point.split(',').map(Number));
      const result = [];
      let begin = true;
      for (const [index, [x, y]] of positions.entries()) {
        const next = (index + 1) % points.length;
        const [nextX, nextY] = positions[next];
        const crossesClosure = (Math.abs(x) >= 179.99 && Math.abs(x - nextX) <= .015) || (y >= 89.99 && nextY >= 89.99);
        if (crossesClosure) {
          begin = true;
        } else {
          result.push(begin ? `M${points[index]}L${points[next]}` : points[next]);
          begin = false;
        }
      }
      return result.join(' ');
    });
  }

  function renderChart(prefix, land, bali, interactive) {
    return `<svg class="board-map-chart" xmlns="${svgNamespace}" viewBox="-200 -112 400 225.185" role="group" aria-label="Карта мира">
      <defs>
        <path id="${prefix}-land" d="${land}" fill-rule="evenodd"/>
        <path id="${prefix}-coast" d="${coastline(land)}"/>
        <linearGradient id="${prefix}-sea-wash" x1="-175" x2="120" y1="-103" y2="101" gradientUnits="userSpaceOnUse">
          <stop stop-color="#b7c4b4"/><stop offset=".47" stop-color="#a6bbb0"/>
          <stop offset=".78" stop-color="#b0c2b1"/><stop offset="1" stop-color="#bdc5ad"/>
        </linearGradient>
        <linearGradient id="${prefix}-sea-edge-x" x1="-200" x2="200" y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop stop-color="white" stop-opacity="0"/><stop offset=".011" stop-color="white" stop-opacity=".14"/>
          <stop offset=".031" stop-color="white" stop-opacity=".78"/><stop offset=".052" stop-color="white"/>
          <stop offset=".948" stop-color="white"/><stop offset=".969" stop-color="white" stop-opacity=".78"/>
          <stop offset=".989" stop-color="white" stop-opacity=".14"/><stop offset="1" stop-color="white" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="${prefix}-sea-edge-y" x1="0" x2="0" y1="-112" y2="113.185" gradientUnits="userSpaceOnUse">
          <stop stop-color="white" stop-opacity="0"/><stop offset=".018" stop-color="white" stop-opacity=".12"/>
          <stop offset=".053" stop-color="white" stop-opacity=".76"/><stop offset=".092" stop-color="white"/>
          <stop offset=".91" stop-color="white"/><stop offset=".946" stop-color="white" stop-opacity=".76"/>
          <stop offset=".982" stop-color="white" stop-opacity=".12"/><stop offset="1" stop-color="white" stop-opacity="0"/>
        </linearGradient>
        <mask id="${prefix}-sea-vertical" x="-200" y="-112" width="400" height="225.185" maskUnits="userSpaceOnUse">
          <rect x="-200" y="-112" width="400" height="225.185" fill="url(#${prefix}-sea-edge-y)"/>
        </mask>
        <mask id="${prefix}-sea-field" x="-200" y="-112" width="400" height="225.185" maskUnits="userSpaceOnUse">
          <rect x="-200" y="-112" width="400" height="225.185" fill="url(#${prefix}-sea-edge-x)" mask="url(#${prefix}-sea-vertical)"/>
        </mask>
        <pattern id="${prefix}-sea-lines" width="57" height="24" patternUnits="userSpaceOnUse">
          ${Array.from({length: 10}, (_, row) => {
            const y = 1.2 + row * 2.4;
            const bend = .54 + Math.sin(row * .78) * .34;
            const shift = Math.sin(row * .51) * 2.5;
            return `<path d="M0 ${y} C7 ${y - bend},${13 + shift} ${y - bend},19 ${y} C25 ${y + bend},32 ${y + bend},38 ${y} C45 ${y - bend},50 ${y + bend},57 ${y}" fill="none" stroke="#375b54" stroke-width=".14" opacity="${row % 3 === 0 ? .52 : .37}"/>`;
          }).join('')}
        </pattern>
        <pattern id="${prefix}-sea-grain" width="34" height="34" patternUnits="userSpaceOnUse">
          <image href="../../assets/design/paper-fiber.webp" width="34" height="34"/>
        </pattern>
        <linearGradient id="${prefix}-land-wash" x1="0" x2="0" y1="-86" y2="87" gradientUnits="userSpaceOnUse">
          <stop stop-color="#bc9765"/><stop offset=".28" stop-color="#c8aa78"/>
          <stop offset=".57" stop-color="#d6c18a"/><stop offset=".88" stop-color="#cdc99f"/><stop offset="1" stop-color="#ded6b6"/>
        </linearGradient>
        <linearGradient id="${prefix}-meridian-alpha" x1="-180" x2="180" y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop stop-color="white" stop-opacity="0"/><stop offset=".009" stop-color="white"/>
          <stop offset=".991" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="${prefix}-pole-alpha" x1="0" x2="0" y1="75" y2="90" gradientUnits="userSpaceOnUse">
          <stop stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/>
        </linearGradient>
        <mask id="${prefix}-meridian" x="-192" y="-100" width="384" height="205" maskUnits="userSpaceOnUse">
          <rect x="-192" y="-100" width="384" height="205" fill="url(#${prefix}-meridian-alpha)"/>
        </mask>
        <mask id="${prefix}-pole" x="-192" y="-100" width="384" height="205" maskUnits="userSpaceOnUse">
          <rect x="-192" y="-100" width="384" height="205" fill="url(#${prefix}-pole-alpha)"/>
        </mask>
        <pattern id="${prefix}-earth" width="4.4" height="5.2" patternUnits="userSpaceOnUse">
          <path d="M.4 1l.55-.13 M2.6 2.8l.4-.11 M1.1 4.5l.25-.08 M4 4.1l.23-.08" stroke="#6a5636" stroke-width=".19" opacity=".44"/>
          <circle cx="3.6" cy="1.2" r=".1" fill="#897145" opacity=".45"/>
        </pattern>
        <pattern id="${prefix}-native" width="2.1" height="2.1" patternUnits="userSpaceOnUse">
          <rect width="2.1" height="2.1" fill="#91a889" opacity=".88"/>
          <path d="M-1 1 1-1 M0 2.1 2.1 0 M1.1 3.1 3.1 1 M0 0 2.1 2.1 M-1 1.1 1 3.1 M1.1-1 3.1 1" stroke="#375a40" stroke-width=".23"/>
        </pattern>
        <pattern id="${prefix}-introduced" width="2.15" height="2.15" patternUnits="userSpaceOnUse">
          <rect width="2.15" height="2.15" fill="#dab675" opacity=".86"/>
          <path d="M-1 1 1-1 M0 2.15 2.15 0 M1.15 3.15 3.15 1" stroke="#895234" stroke-width=".25"/>
        </pattern>
      </defs>
      <g class="board-map-ink" aria-hidden="true">
        <g class="board-map-sea" mask="url(#${prefix}-sea-field)">
          <rect x="-200" y="-112" width="400" height="225.185" fill="url(#${prefix}-sea-wash)"/>
          <rect class="board-map-sea-grain" x="-200" y="-112" width="400" height="225.185" fill="url(#${prefix}-sea-grain)"/>
          <rect x="-200" y="-112" width="400" height="225.185" fill="url(#${prefix}-sea-lines)"/>
        </g>
        <g mask="url(#${prefix}-meridian)">
          <g mask="url(#${prefix}-pole)">
            <use class="board-map-land" href="#${prefix}-land" fill="url(#${prefix}-land-wash)"/>
            <use href="#${prefix}-land" fill="url(#${prefix}-earth)"/>
            ${layerKeys.map(layer => `<g data-board-map-layer="${layer}" fill="url(#${prefix}-${layer})"/>`).join('')}
          </g>
          <use class="board-map-coast" href="#${prefix}-coast"/>
        </g>
        ${bali ? `<path class="board-map-bali" d="${bali}"/>` : ''}
      </g>
      <g class="board-map-oceans" aria-hidden="true">
        <text x="-144" y="-15">Тихий океан</text>
        <text x="-45" y="-33">Атлантический</text><text x="-45" y="-28">океан</text>
        <text x="73" y="29">Индийский океан</text>
        <text x="24" y="-90">Северный Ледовитый океан</text>
        <text x="11" y="61">Южный океан</text>
      </g>
      <g class="board-map-rose" transform="translate(-147 38)" aria-hidden="true">
        <circle r="10.5"/><circle r="8.6"/><path d="M-8-8 8 8 M-8 8 8-8 M-13 0H13 M0-13V13"/>
        <path class="board-map-needle" d="M0-13 2.4-2.4 13 0 2.4 2.4 0 13-2.4 2.4-13 0-2.4-2.4Z"/>
        <path class="board-map-quadrants" d="M0-13 2.4-2.4 0 0Z M13 0 2.4 2.4 0 0Z M0 13-2.4 2.4 0 0Z M-13 0-2.4-2.4 0 0Z"/>
        <text y="-15.6">С</text>
      </g>
      <a class="board-map-credit" href="../../credits.html" data-board-interactive tabindex="0">
        <text x="-168" y="98">Natural Earth · WGSRPD 3 · данные и лицензии</text>
      </a>
      <g class="board-map-pin" ${interactive ? 'role="button" tabindex="0" data-board-interactive aria-label="Амед, Бали · открыть региональную подборку"' : 'aria-hidden="true"'} transform="translate(115.65 8.34)">
        <title>Амед, Бали · региональная подборка</title>
        <circle class="board-map-pin-target" r="6"/>
        <path d="M0 0 11 8H24"/><circle class="board-map-pin-ring" r="2.45"/><circle class="board-map-pin-center" r="1"/>
        <text x="13" y="6">Амед</text>
      </g>
    </svg>`;
  }

  function mount(element, {onAmed, onLayer} = {}) {
    const atlas = window.NOMAD_PLANT_RANGES;
    const land = window.NOMAD_WORLD_LAND;
    const species = atlas?.species ?? {};
    const prefix = `board-map-${++sheetCount}`;
    const hasRange = id => layerKeys.some(layer => species[id]?.layers?.[layer]?.length > 0);

    element.innerHTML = `<figure class="board-map-sheet" aria-labelledby="${prefix}-title">
      <header class="board-map-heading"><h2 id="${prefix}-title">Карта ареалов</h2><p class="board-map-species"></p></header>
      ${land ? renderChart(prefix, land, atlas?.bali, Boolean(onAmed)) : '<p class="board-map-unavailable">Картографические данные не загрузились.</p>'}
      <div class="board-map-controls" role="group" aria-label="Инструменты карты">
        ${layerKeys.map(layer => `<button type="button" data-board-map-toggle="${layer}" aria-label="${layerNames[layer]} ареал" aria-pressed="true" data-board-interactive disabled><i aria-hidden="true"></i>${layerNames[layer]}</button>`).join('')}
        ${onAmed ? '<button type="button" data-board-map-amed data-board-interactive aria-label="Амед, Бали · открыть региональную подборку"><i aria-hidden="true"></i>Амед</button>' : ''}
      </div>
    </figure>`;

    const chart = element.querySelector('.board-map-chart');
    const label = element.querySelector('.board-map-species');
    const shapes = new Map();
    const groups = new Map(layerKeys.map(layer => [layer, element.querySelector(`[data-board-map-layer="${layer}"]`)]));
    const tabs = new Map(layerKeys.map(layer => [layer, element.querySelector(`[data-board-map-toggle="${layer}"]`)]));
    let selection;

    for (const target of element.querySelectorAll('[data-board-interactive]')) {
      target.addEventListener('pointerdown', event => event.stopPropagation());
    }
    element.querySelector('[data-board-map-amed]')?.addEventListener('click', () => onAmed('amed'));
    if (chart && onAmed) {
      const pin = chart.querySelector('.board-map-pin');
      pin.addEventListener('click', () => onAmed('amed'));
      pin.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        onAmed('amed');
      });
    }

    function setLayer(layer, visible) {
      groups.get(layer)?.classList.toggle('board-map-layer-hidden', !visible);
      tabs.get(layer)?.setAttribute('aria-pressed', String(Boolean(visible)));
    }

    for (const [layer, tab] of tabs) {
      tab.addEventListener('click', () => {
        if (onLayer) onLayer(layer);
        else setLayer(layer, tab.getAttribute('aria-pressed') !== 'true');
      });
    }

    function select(article) {
      const id = typeof article === 'string' ? article : article?.id;
      if (id === selection) return;
      selection = id;
      const plant = species[id];
      label.textContent = plant?.name || (article?.title ? `${article.title} · нет карты ареала` : '');
      chart?.setAttribute('aria-label', plant ? `Карта мира. Ареал ${plant.name} по ботаническим районам.` : 'Карта мира');

      for (const [layer, group] of groups) {
        const codes = plant?.layers?.[layer] ?? [];
        tabs.get(layer).disabled = !group || codes.length === 0;
        if (!group) continue;
        const paths = [];
        for (const code of codes) {
          const data = atlas?.areas[code];
          if (!data) continue;
          const key = `${layer}-${code}`;
          if (!shapes.has(key)) {
            const path = document.createElementNS(svgNamespace, 'path');
            path.setAttribute('d', data);
            shapes.set(key, path);
          }
          paths.push(shapes.get(key));
        }
        group.replaceChildren(...paths);
      }
    }

    return {select, setLayer, hasRange};
  }

  window.NomadTableMap = {mount};
})();
