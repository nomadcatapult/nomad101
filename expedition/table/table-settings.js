'use strict';

(() => {
  const storageKey = 'nomad101.table.friction.v1';
  const defaults = { table: 19, paper: 10 };

  function valid(value, fallback) {
    return Number.isInteger(value) && value >= 6 && value <= 34 ? value : fallback;
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return { enabled: saved?.enabled !== false, table: valid(saved?.table, defaults.table), paper: valid(saved?.paper, defaults.paper) };
    } catch {
      return { enabled: true, ...defaults };
    }
  }

  let friction = restore();
  window.NomadTableSettings = {
    contactsEnabled: () => friction.enabled,
    getFriction: () => ({ table: friction.table, paper: friction.paper }),
  };

  const trigger = document.querySelector('[data-table-settings-open]');
  const panel = document.querySelector('#table-settings');
  const contactToggle = panel.querySelector('[data-contact-enabled]');
  const controls = [...panel.querySelectorAll('[data-friction]')].map(input => ({
    input, key: input.dataset.friction, output: panel.querySelector(`output[for="${input.id}"]`),
  }));

  function sync() {
    contactToggle.checked = friction.enabled;
    for (const { input, key, output } of controls) {
      input.value = friction[key];
      output.value = input.value;
    }
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(friction));
    } catch {
      // The settings still apply in the current tab if storage is unavailable.
    }
    sync();
  }

  for (const { input, key } of controls) input.addEventListener('input', () => {
    friction[key] = valid(input.valueAsNumber, defaults[key]);
    save();
  });
  contactToggle.addEventListener('change', () => {
    friction.enabled = contactToggle.checked;
    save();
  });

  panel.querySelector('[data-friction-reset]').addEventListener('click', () => {
    Object.assign(friction, defaults);
    save();
  });

  trigger.addEventListener('click', () => {
    panel.showModal();
    trigger.setAttribute('aria-expanded', 'true');
  });
  const locale = window.NomadLocale;
  const form = document.querySelector('#table-languages');
  const selected = form.querySelector('#languages-selected');
  const available = form.querySelector('#languages-available');
  const orderStatus = form.querySelector('#table-languages-order');
  const saveStatus = form.querySelector('#table-languages-status');
  const languages = Object.keys(locale.languages);
  let order = [];
  let dragged;
  let tap;
  let handledTap;

  function languageButton(action, icon, name, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.languageAction = action.toLowerCase();
    button.setAttribute('aria-label', locale.t(`settings.language${action}`, {name}));
    button.textContent = icon;
    button.disabled = disabled;
    return button;
  }

  function languageRow(code, index = -1) {
    const name = locale.languages[code];
    const row = document.createElement('li');
    row.className = 'table-language-row';
    row.dataset.language = code;
    row.draggable = true;
    row.tabIndex = -1;
    const grip = document.createElement('span');
    grip.className = 'table-language-grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.textContent = '⠿';
    const text = document.createElement('span');
    text.className = 'table-language-label';
    const label = document.createElement('span');
    label.lang = code;
    label.textContent = name;
    text.append(label);
    const actions = document.createElement('span');
    actions.className = 'table-language-actions';
    if (index >= 0) {
      const role = document.createElement('small');
      role.textContent = locale.t(index === 0 ? 'settings.languagePrimary' : 'settings.languageSecondary');
      text.append(role);
      actions.append(
        languageButton('Up', '↑', name, index === 0),
        languageButton('Down', '↓', name, index === order.length - 1),
        languageButton('Remove', '×', name, order.length === 1),
      );
    } else actions.append(languageButton('Add', '+', name));
    row.append(grip, text, actions);
    return row;
  }

  function showLanguages() {
    selected.replaceChildren(...order.map(languageRow));
    available.replaceChildren(...languages.filter(code => !order.includes(code)).map(code => languageRow(code)));
    if (!available.childElementCount) {
      const empty = document.createElement('li');
      empty.className = 'table-language-empty';
      empty.textContent = locale.t('settings.allLanguagesSelected');
      available.append(empty);
    }
  }

  function changeOrder(next, code, preferredAction) {
    if (next.join() === order.join()) return;
    order = next;
    showLanguages();
    const row = form.querySelector(`[data-language="${code}"]`);
    const preferred = row.querySelector(`[data-language-action="${preferredAction}"]:enabled`);
    (preferred || row.querySelector('button:enabled') || row).focus({preventScroll: true});
    orderStatus.textContent = locale.t('settings.languageChanged', {names: order.map(code => locale.languages[code]).join(', ')});
    saveStatus.textContent = '';
  }

  function insertAt(code, destination) {
    const index = order.indexOf(code);
    const next = order.filter(item => item !== code);
    next.splice(index >= 0 && index < destination ? destination - 1 : destination, 0, code);
    return next;
  }

  function applyButton(button) {
    const action = button.dataset.languageAction;
    const code = button.closest('[data-language]')?.dataset.language;
    if (!action || !code) return;
    const index = order.indexOf(code);
    if (action === 'add') changeOrder(insertAt(code, order.length), code, 'up');
    if (action === 'remove' && order.length > 1) changeOrder(order.filter(item => item !== code), code, 'add');
    if (action === 'up' && index > 0) changeOrder(insertAt(code, index - 1), code, index === 1 ? 'down' : 'up');
    if (action === 'down' && index < order.length - 1) changeOrder(insertAt(code, index + 2), code, index === order.length - 2 ? 'up' : 'down');
  }

  form.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (handledTap && event.detail && event.timeStamp - handledTap.time < 400 &&
        Math.hypot(event.clientX - handledTap.x, event.clientY - handledTap.y) < 8) {
      event.preventDefault();
      return;
    }
    if (button.type !== 'submit') applyButton(button);
  });

  function dropIndex(y) {
    const index = [...selected.children].findIndex(row => {
      const bounds = row.getBoundingClientRect();
      return y < bounds.top + bounds.height / 2;
    });
    return index < 0 ? order.length : index;
  }

  function markDrop(index) {
    selected.querySelector('[data-drop]')?.removeAttribute('data-drop');
    if (index === undefined) return;
    const row = selected.children[Math.min(index, order.length - 1)];
    row.dataset.drop = index === order.length ? 'after' : 'before';
  }

  function endDrag(index) {
    const source = dragged;
    dragged = undefined;
    markDrop();
    if (!source) return;
    if (source.pointerId !== undefined && source.row.hasPointerCapture(source.pointerId)) {
      source.row.releasePointerCapture(source.pointerId);
    }
    if (index !== undefined) changeOrder(insertAt(source.code, index), source.code, 'up');
  }

  form.addEventListener('dragstart', event => {
    const row = event.target.closest('.table-language-row');
    if (!row) return;
    if (dragged || event.target.closest('button')) {
      event.preventDefault();
      return;
    }
    dragged = {code: row.dataset.language, row};
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged.code);
  });
  selected.addEventListener('dragover', event => {
    if (!dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    markDrop(dropIndex(event.clientY));
  });
  selected.addEventListener('dragleave', event => {
    if (!selected.contains(event.relatedTarget)) markDrop();
  });
  selected.addEventListener('drop', event => {
    if (!dragged) return;
    event.preventDefault();
    endDrag(dropIndex(event.clientY));
  });
  form.addEventListener('dragend', () => endDrag());

  // Touch browsers can scroll the settings except when a finger starts on a grip.
  form.addEventListener('pointerdown', event => {
    handledTap = undefined;
    if (event.pointerType === 'mouse' || dragged) return;
    const button = event.target.closest('button:enabled');
    if (button) {
      tap = {button, id: event.pointerId, x: event.clientX, y: event.clientY};
      return;
    }
    if (!event.target.closest('.table-language-grip')) return;
    const row = event.target.closest('.table-language-row');
    event.preventDefault();
    dragged = {code: row.dataset.language, row, pointerId: event.pointerId};
    row.setPointerCapture(event.pointerId);
  });
  function touchDestination(event) {
    return selected.contains(document.elementFromPoint(event.clientX, event.clientY)) ? dropIndex(event.clientY) : undefined;
  }
  form.addEventListener('pointermove', event => {
    if (dragged?.pointerId === event.pointerId) markDrop(touchDestination(event));
  });
  form.addEventListener('pointerup', event => {
    if (dragged?.pointerId === event.pointerId) endDrag(touchDestination(event));
    if (tap?.id !== event.pointerId) return;
    const {button, x, y} = tap;
    tap = undefined;
    if (Math.hypot(event.clientX - x, event.clientY - y) > 8 ||
        !button.contains(document.elementFromPoint(event.clientX, event.clientY))) return;
    // Some touch browsers omit the compatibility click after a captured drag.
    handledTap = {time: event.timeStamp, x: event.clientX, y: event.clientY};
    if (button.type === 'submit') form.requestSubmit(button);
    else applyButton(button);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) form.addEventListener(type, event => {
    if (dragged?.pointerId === event.pointerId) endDrag();
    if (tap?.id === event.pointerId) tap = undefined;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const previous = locale.current();
    const [primary, ...secondary] = order;
    const next = locale.set({primary, secondary});
    if (JSON.stringify(previous) === JSON.stringify(next)) { panel.close(); return; }
    try {
      if (JSON.stringify(JSON.parse(localStorage.getItem('nomad101.locale.v1'))) !== JSON.stringify(next)) throw new Error();
    } catch {
      locale.set(previous);
      order = [previous.primary, ...previous.secondary];
      showLanguages();
      saveStatus.textContent = locale.t('settings.storage');
      return;
    }
    document.dispatchEvent(new Event('nomad-languages-apply'));
  });
  document.documentElement.lang = locale.current().primary;
  document.title = `${locale.t('table.title')} · Nomad101`;
  for (const element of document.querySelectorAll('[data-l10n], [data-l10n-aria], [data-l10n-title], [data-l10n-placeholder]')) {
    if (element.dataset.l10n) element.textContent = locale.t(element.dataset.l10n);
    for (const [key, attr] of [['l10nAria', 'aria-label'], ['l10nTitle', 'title'], ['l10nPlaceholder', 'placeholder']]) {
      if (element.dataset[key]) element.setAttribute(attr, locale.t(element.dataset[key]));
    }
  }
  for (const button of document.querySelectorAll('.tool-caption[data-l10n]')) button.parentElement.title = button.textContent;
  trigger.addEventListener('click', () => {
    const {primary, secondary} = locale.current();
    order = [primary, ...secondary];
    showLanguages();
    orderStatus.textContent = '';
    saveStatus.textContent = '';
  });
  const settingsLink = new URL(location.href);
  if (settingsLink.searchParams.get('settings') === '1') {
    settingsLink.searchParams.delete('settings');
    try { history.replaceState(history.state, '', settingsLink); }
    catch { /* The settings remain usable even if the URL cannot be updated. */ }
    trigger.click();
  }

  panel.addEventListener('close', () => {
    endDrag();
    tap = undefined;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus({ preventScroll: true });
  });
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== storageKey) return;
    friction = restore();
    sync();
  });
  sync();
})();
