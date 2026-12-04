'use strict';

(() => {
  const dock = document.getElementById('table-toolbox');
  const navigation = document.getElementById('dock-navigation');
  const mapTools = document.getElementById('map-tools');
  const mapActions = document.getElementById('map-object-actions');
  const range = document.getElementById('range-options');
  const selection = document.getElementById('selection-actions');
  const mapLink = navigation?.querySelector('[data-flight="map"]');
  if (!dock || !mapLink || !mapTools || !mapActions || !range || !selection) return;

  const words = {
    ru: ['К карте', 'Ест.', 'Зан.', 'Ареал'],
    en: ['Return to map', 'Native', 'Introduced', 'Range'],
    id: ['Kembali ke peta', 'Asli', 'Introduksi', 'Sebaran'],
    es: ['Volver al mapa', 'Nativo', 'Introduc.', 'Área'],
  };
  function makeMapLink() {
    const button = document.createElement('button');
    button.type = 'button';
    button.append(mapLink.querySelector('.tool-icon').cloneNode(true));
    button.addEventListener('click', () => mapLink.click());
    return button;
  }

  const mapRow = document.createElement('div');
  mapRow.className = 'dock-map-row';
  const mapCommands = document.createElement('div');
  mapCommands.className = 'dock-map-commands';
  const mapLayers = document.createElement('div');
  mapLayers.className = 'dock-map-layers';
  const centerMap = makeMapLink();
  const cardMap = makeMapLink();
  centerMap.className = 'dock-center-map';
  cardMap.className = 'dock-card-map';
  dock.insertBefore(mapRow, mapTools);
  mapRow.append(mapCommands, mapLayers);
  mapCommands.append(centerMap, mapActions);
  mapLayers.append(range, mapTools);
  selection.append(cardMap);
  dock.querySelector('[data-panel-toggle="dock"]')?.setAttribute('aria-controls',
    'book-context salt-context plant-context selection-bar map-object-actions range-options map-tools dock-navigation');

  const mapGlyphs = {fold:'⬓', move:'✥', rotate:'↻', done:'✓', cancel:'×'};
  for (const button of mapActions.querySelectorAll('[data-map-word]')) {
    button.dataset.dockGlyph = mapGlyphs[button.dataset.mapWord];
  }

  const tooltipScope = '#dock-navigation button, #selection-bar button, .dock-map-row button';
  function updateHint(button) {
    const label = button.getAttribute('aria-label') || button.querySelector('.tool-caption, [data-l10n], span:not(.tool-icon)')?.textContent.trim()
      || button.textContent.trim() || button.getAttribute('title');
    if (label && button.dataset.dockHint !== label) button.dataset.dockHint = label;
  }

  function refreshCopy() {
    const locale = window.NomadLocale?.current().primary ?? document.documentElement.lang;
    const [returnToMap, native, introduced, modeled] = words[locale] ?? words.ru;
    for (const button of [centerMap, cardMap]) button.setAttribute('aria-label', returnToMap);
    for (const [selector, caption] of [['[data-layer="native"]', native], ['[data-layer="introduced"]', introduced], ['[data-modeled-toggle]', modeled]]) {
      const button = range.querySelector(selector);
      if (button) button.dataset.dockShort = caption;
    }
    for (const button of dock.querySelectorAll(tooltipScope)) updateHint(button);
  }

  new MutationObserver(records => {
    for (const record of records) {
      const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      const button = element?.closest(tooltipScope);
      if (button) updateHint(button);
    }
  }).observe(dock, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['aria-label', 'title']});
  refreshCopy();
  window.NomadLocale?.subscribe(refreshCopy);
  dock.dataset.contextLayout = '';
})();
