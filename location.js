'use strict';

(() => {
  const storageKey = 'nomad101.location';
  const data = window.NOMAD_LOCATION_DATA;
  const atlas = window.NOMAD_PLANT_RANGES;
  if (!data) return;

  const aliases = {
    BGM: 'Бельгия',
    BLZ: 'Белиз',
    BOR: 'Борнео',
    BZE: 'Северо-восток Бразилии',
    CAL: 'Калифорния',
    CHH: 'Хайнань',
    CNY: 'Канарские острова',
    DEN: 'Дания',
    FIN: 'Финляндия',
    FRA: 'Франция',
    GER: 'Германия',
    GRC: 'Греция',
    IND: 'Индия',
    ITA: 'Италия',
    JAP: 'Япония',
    JAW: 'Ява',
    LSI: 'Малые Зондские острова',
    NET: 'Нидерланды',
    NOR: 'Норвегия',
    POR: 'Португалия',
    RUC: 'Центральная часть Европейской России',
    RUE: 'Восток Европейской России',
    RUN: 'Север Европейской России',
    RUS: 'Юг Европейской России',
    RUW: 'Северо-запад Европейской России',
    SPA: 'Испания',
    SUM: 'Суматра',
    SWE: 'Швеция',
    THA: 'Таиланд',
    UKR: 'Украина',
    VIC: 'Виктория',
    VIE: 'Вьетнам',
    WAU: 'Западная Австралия',
  };
  const baliCode = data.bali[0];
  const amed = {id: 'amed', label: 'Амед, Бали', kind: 'local', code: baliCode};
  const bali = {id: 'bali', label: 'Бали', kind: 'island', code: baliCode};
  const zones = Object.entries(data.regions).map(([code, [name, parent]]) => ({
    id: `wgsrpd:${code}`,
    label: aliases[code] || name,
    kind: 'regional',
    code,
    name,
    parent,
  })).sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  const choices = new Map([amed, bali, ...zones].map(zone => [zone.id, zone]));
  let selected = null;
  try {
    selected = choices.get(localStorage.getItem(storageKey)) || null;
  } catch {}

  function current() {
    if (!selected) return null;
    const {id, label, kind, code} = selected;
    return {id, label, kind, code};
  }

  function match(article) {
    if (!selected) return null;
    const amedSource = (article.type === 'resource' && article.locality === 'amed') ||
      (article.type === 'bird' && article.locality === 'amed-birds');
    if (amedSource && selected.kind !== 'regional') return 'local';
    if (selected.kind === 'local' || article.type !== 'resource') return null;
    const layers = atlas?.species[article.id]?.layers;
    return layers && Object.values(layers).some(codes => codes.includes(selected.code))
      ? 'regional'
      : null;
  }

  function mapView(article) {
    if (!match(article) || article.type !== 'resource') return;
    if (selected.kind === 'island') {
      return {id: selected.id, label: selected.label, viewBox: '113.8 7.75 3.65 1.495'};
    }
    const local = selected.kind === 'local';
    const [west, south, east, north] = local ? data.amed : data.regions[selected.code][2];
    const width = east - west;
    const height = north - south;
    // Widely separated parts beyond this window are clearer on the world map.
    if (width > 150 || height > 98) return;
    const span = Math.max(width, height * 1.8, local ? .75 : 2) * 1.24;
    const viewHeight = Math.max(height * 1.24, span / 2.1);
    const viewBox = [(east + west - span) / 2, -(north + south + viewHeight) / 2, span, viewHeight]
      .map(value => Number(value.toFixed(3))).join(' ');
    return {id: selected.id, label: selected.label, viewBox};
  }

  function contains([west, south, east, north], longitude, latitude) {
    return longitude >= west && longitude <= east && latitude >= south && latitude <= north;
  }

  function locate(latitude, longitude) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    if (contains(data.amed, longitude, latitude)) return amed;
    const context = document.createElement('canvas').getContext('2d');
    if (!context || typeof Path2D !== 'function') return null;
    function inPath(path) {
      return path && context.isPointInPath(new Path2D(path), longitude, -latitude, 'evenodd');
    }
    if (contains(data.bali[1], longitude, latitude) && inPath(atlas?.bali)) return bali;
    const candidates = Object.entries(data.regions).filter(([, [, , bounds]]) =>
      contains(bounds, longitude, latitude));
    // A compact polygon is the more specific match at shared borders.
    function area([, [, , [west, south, east, north]]]) {
      return (east - west) * (north - south);
    }
    candidates.sort((a, b) => area(a) - area(b));
    for (const [code] of candidates) {
      if (inPath(atlas?.areas[code] || data.fallbackPaths[code])) return choices.get(`wgsrpd:${code}`);
    }
    return null;
  }

  function init(onChange) {
    const button = document.querySelector('#location-settings');
    if (!button || document.querySelector('#location-dialog')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'location-dialog';
    dialog.setAttribute('aria-labelledby', 'location-title');
    dialog.innerHTML = `<form>
      <div class="dialog-top">
        <h2 id="location-title">Местоположение</h2>
        <button type="button" class="close" aria-label="Закрыть">×</button>
      </div>
      <p>Выберите место для подборки «Вокруг меня» и местного вида карты.</p>
      <label for="location-search">Поиск по району</label>
      <input type="search" id="location-search" placeholder="Например, Бали или France" autocomplete="off">
      <label for="location-select">Район</label>
      <select id="location-select"></select>
      <button type="button" id="location-geo" class="outline">Определить по геопозиции</button>
      <p class="location-privacy">В браузере сохраняется только выбранный район.</p>
      <p class="location-status" role="status"></p>
      <button type="submit" class="primary" id="location-apply">Применить</button>
    </form>`;
    document.body.append(dialog);
    button.setAttribute('aria-haspopup', 'dialog');
    const form = dialog.querySelector('form');
    const search = dialog.querySelector('#location-search');
    const select = dialog.querySelector('#location-select');
    const geo = dialog.querySelector('#location-geo');
    const status = dialog.querySelector('.location-status');
    const apply = dialog.querySelector('#location-apply');
    let request = 0;

    const normalise = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
    function option(zone) {
      const item = document.createElement('option');
      item.value = zone.id;
      item.textContent = zone.name && zone.name !== zone.label ? `${zone.label} · ${zone.name}` : zone.label;
      return item;
    }
    function renderOptions(value = selected?.id || '') {
      const terms = normalise(search.value).split(/\s+/).filter(Boolean);
      const filtered = Array.from(choices.values()).filter(zone => {
        const text = normalise([zone.label, zone.name, zone.parent, zone.code].filter(Boolean).join(' '));
        return terms.every(term => text.includes(term));
      });
      select.replaceChildren(option({id: '', label: 'Не выбрано'}));
      for (const [label, kind] of [['Локальные подборки', false], ['Ботанические районы', true]]) {
        const matching = filtered.filter(zone => (zone.kind === 'regional') === kind);
        if (!matching.length) continue;
        const group = document.createElement('optgroup');
        group.label = label;
        group.append(...matching.map(option));
        select.append(group);
      }
      select.value = filtered.some(zone => zone.id === value) ? value : filtered.length === 1 ? filtered[0].id : '';
      status.textContent = filtered.length ? '' : 'Подходящий район не найден.';
      apply.disabled = !filtered.length;
    }

    function updateTrigger() {
      const label = selected ? `Местоположение · ${selected.label}` : 'Местоположение';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-expanded', String(dialog.open));
    }

    button.addEventListener('click', () => {
      search.value = '';
      renderOptions();
      dialog.showModal();
      updateTrigger();
    });
    dialog.querySelector('.close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      request++;
      geo.disabled = false;
      updateTrigger();
    });
    search.addEventListener('input', () => {
      request++;
      geo.disabled = false;
      renderOptions(select.value);
    });
    select.addEventListener('change', () => {
      request++;
      geo.disabled = false;
      status.textContent = '';
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (apply.disabled) return;
      const previous = selected?.id;
      selected = choices.get(select.value) || null;
      try {
        if (selected) localStorage.setItem(storageKey, selected.id);
        else localStorage.removeItem(storageKey);
      } catch {}
      dialog.close();
      updateTrigger();
      if (previous !== selected?.id) onChange?.(current());
    });
    geo.addEventListener('click', () => {
      if (!navigator.geolocation) {
        status.textContent = 'Геопозиция недоступна. Выберите район из списка.';
        return;
      }
      const token = ++request;
      geo.disabled = true;
      status.textContent = 'Определяем район…';
      navigator.geolocation.getCurrentPosition(({coords}) => {
        if (token !== request || !dialog.open) return;
        geo.disabled = false;
        const zone = locate(coords.latitude, coords.longitude);
        if (!zone) {
          status.textContent = 'По координатам район не определён. Выберите его из списка.';
          return;
        }
        search.value = '';
        renderOptions(zone.id);
        status.textContent = `Найден район «${zone.label}». Нажмите «Применить».`;
      }, () => {
        if (token !== request || !dialog.open) return;
        geo.disabled = false;
        status.textContent = 'Браузер не передал геопозицию. Выберите район из списка.';
      }, {enableHighAccuracy: false, timeout: 10000, maximumAge: 0});
    });
    updateTrigger();
  }

  window.NomadLocations = {init, current, match, mapView};
})();
