'use strict';

(() => {
  const key = 'nomad101.table.binding.v1';
  const defaults = {
    atlas:{spine:'#334c39',strap:'#b37744',offset:0},
    recipes:{spine:'#245549',strap:'#bb864d',offset:0},
    diary:{spine:'#713130',strap:'#a36547',offset:37},
  };
  const storageKey = id => id === 'atlas' ? key : key+'.'+id;
  const color = (value, fallback) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
  function restore(id) {
    const fallback = defaults[id];
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey(id))); } catch { /* Private tab or invalid data. */ }
    return {
      spine: color(saved?.spine, fallback.spine),
      strap: color(saved?.strap, fallback.strap),
      offset: Number.isInteger(saved?.offset) && Math.abs(saved.offset) <= 55 ? saved.offset : fallback.offset,
    };
  }
  let book = 'atlas';
  let binding = restore(book);
  const current = (id=book) => id===book ? {...binding} : restore(id);
  window.NomadBookBinding = Object.freeze({current,select(id) {
    if (!Object.hasOwn(defaults,id) || id===book) return;
    book=id;
    binding=restore(id);
    sync();
  }});
  const panel = document.querySelector('#table-binding');
  const controls = [...panel.querySelectorAll('[data-binding]')];
  const output = panel.querySelector('output');
  function sync() {
    const n = binding.offset;
    output.value = window.NomadLocale.t(n > 0 ? 'settings.bindingUp' : n < 0 ? 'settings.bindingDown' : 'settings.bindingCenter', {n:Math.abs(n)});
    for (const input of controls) {
      const name = input.dataset.binding;
      if (input.value !== String(binding[name])) input.value = binding[name];
      if (name === 'offset') input.setAttribute('aria-valuetext', output.value);
    }
  }
  function apply(next, persist = true) {
    binding = next;
    if (persist) {
      try { localStorage.setItem(storageKey(book), JSON.stringify(binding)); } catch { /* Still apply in this tab. */ }
    }
    sync();
    window.dispatchEvent(new CustomEvent('nomad:binding-change', {detail:current()}));
  }
  for (const input of controls) input.addEventListener('input', () => {
    const name = input.dataset.binding;
    apply({...binding, [name]:name === 'offset' ? input.valueAsNumber : input.value});
  });
  panel.querySelector('[data-binding-reset]').addEventListener('click', () => apply({...defaults[book]}));
  window.addEventListener('storage', event => {
    if (event.key === storageKey(book) || event.key === null) apply(restore(book), false);
  });
  sync();
})();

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
    const start=window.NomadLocalJournal?.active ? performance.now() : undefined;
    if (start!==undefined) window.NomadLocalJournal.mark('settings-begin');
    panel.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    if (start!==undefined) requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if (window.NomadLocalJournal?.active)
        window.NomadLocalJournal.mark('settings-end',{durationMs:Math.round(performance.now()-start)});
    }));
  });
  const locale = window.NomadLocale;
  const form = document.querySelector('#table-languages');
  const selected = form.querySelector('#languages-selected');
  const orderStatus = form.querySelector('#table-languages-order');
  const saveStatus = form.querySelector('#table-languages-status');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rows = new Map(Object.keys(locale.languages).map(code => [code, makeLanguageRow(code)]));
  let preference = locale.current();
  let order = [...preference.order];
  let drag;
  let scrollFrame;

  function makeLanguageRow(code) {
    const row = document.createElement('li');
    row.className = 'table-language-row';
    row.dataset.language = code;
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'table-language-handle';
    handle.setAttribute('aria-describedby', 'table-languages-keyboard');
    handle.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown Home End');

    const grip = document.createElement('span');
    grip.className = 'table-language-grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.textContent = '⠿';
    const label = document.createElement('span');
    label.className = 'table-language-label';
    label.lang = code;
    label.textContent = locale.languages[code];
    const role = document.createElement('small');
    role.className = 'table-language-role';
    handle.append(grip, label, role);
    row.append(handle);
    return {row, handle, role};
  }

  function sameOrder(a, b) {
    return a.every((code, index) => code === b[index]);
  }

  function secondaryChoices() {
    return sameOrder(order, preference.order) ? preference.secondary : order.slice(1, 3);
  }

  function showLanguages() {
    const secondary = secondaryChoices();
    for (const [index, code] of order.entries()) {
      const {row, role} = rows.get(code);
      const slot = index === 0 ? 'Primary' : secondary.includes(code) ? 'Secondary' : 'Reserve';
      role.textContent = locale.t('settings.language' + slot);
      row.dataset.languageRole = slot.toLowerCase();
    }
    selected.replaceChildren(...order.map(code => rows.get(code).row));
  }

  function snapshotRows() {
    return new Map([...selected.children].map(row => [row, row.getBoundingClientRect().top]));
  }

  function animateRows(before) {
    if (!before || reducedMotion.matches) return;
    for (const row of selected.children) {
      const offset = before.get(row) - row.getBoundingClientRect().top;
      if (Math.abs(offset) > .5) row.animate([
        {transform:'translateY(' + offset + 'px)'}, {transform:'translateY(0)'},
      ], {duration:180, easing:'cubic-bezier(.2,.7,.3,1)'});
    }
  }

  function changeOrder(code, destination, before = snapshotRows()) {
    const current = order.indexOf(code);
    if (current === destination) {
      animateRows(before);
      return;
    }
    order.splice(current, 1);
    order.splice(destination, 0, code);
    showLanguages();
    animateRows(before);
    rows.get(code).handle.focus({preventScroll:true});
    orderStatus.textContent = locale.t('settings.languageChanged', {
      names:order.map(item => locale.languages[item]).join(', '),
    });
    saveStatus.textContent = '';
  }

  selected.addEventListener('keydown', event => {
    const row = event.target.closest('.table-language-row');
    if (!row || drag) return;
    const index = order.indexOf(row.dataset.language);
    const target = {ArrowUp:index - 1, ArrowDown:index + 1, Home:0, End:order.length - 1}[event.key];
    if (target === undefined) return;
    event.preventDefault();
    changeOrder(row.dataset.language, Math.max(0, Math.min(order.length - 1, target)));
  });

  selected.addEventListener('pointerdown', event => {
    const button = event.target.closest('.table-language-handle');
    if (!button || drag || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    button.focus({preventScroll:true});
    const row = button.parentElement;
    const siblings = [...selected.children];
    for (const item of siblings) item.getAnimations().forEach(animation => animation.cancel());
    const bounds = siblings.map(item => item.getBoundingClientRect());
    const index = siblings.indexOf(row);
    drag = {
      id:event.pointerId, row, siblings, bounds, index, target:index, startY:event.clientY, latestY:event.clientY,
      startScroll:panel.scrollTop, moving:false,
    };
    selected.setPointerCapture(event.pointerId);
  });

  function paintDrag() {
    if (!drag?.moving) return;
    const {row, siblings, bounds, index} = drag;
    const {height, top} = bounds[index];
    const offset = drag.latestY - drag.startY + panel.scrollTop - drag.startScroll;
    const distance = Math.max(bounds[0].top - top, Math.min(bounds.at(-1).bottom - height - top, offset));
    const center = top + height / 2 + distance;
    drag.target = bounds.filter((rect, i) => i !== index && center > rect.top + rect.height / 2).length;
    const gap = Number.parseFloat(getComputedStyle(selected).rowGap) || 0;
    row.style.setProperty('--language-dy', distance + 'px');
    for (const [i, item] of siblings.entries()) {
      if (item === row) continue;
      const shift = i > index && i <= drag.target ? -height - gap
        : i < index && i >= drag.target ? height + gap : 0;
      item.style.setProperty('--language-dy', shift + 'px');
    }
  }

  function scrollDuringDrag() {
    scrollFrame = undefined;
    if (!drag?.moving) return;
    const {top,bottom} = panel.getBoundingClientRect();
    const edge = 30;
    const speed = drag.latestY < top + edge ? -6 : drag.latestY > bottom - edge ? 6 : 0;
    if (!speed) return;
    const before = panel.scrollTop;
    panel.scrollTop += speed;
    if (before === panel.scrollTop) return;
    paintDrag();
    scrollFrame = requestAnimationFrame(scrollDuringDrag);
  }

  selected.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    drag.latestY = event.clientY;
    if (!drag.moving) {
      if (Math.abs(drag.latestY - drag.startY) < 6) return;
      drag.moving = true;
      selected.dataset.dragging = '';
      drag.row.dataset.languageMoving = '';
    }
    paintDrag();
    if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollDuringDrag);
  });

  function endDrag(commit = false) {
    if (!drag) return;
    const {id, row, siblings, target, moving} = drag;
    const before = moving && panel.open ? snapshotRows() : null;
    drag = undefined;
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
    scrollFrame = undefined;
    if (selected.hasPointerCapture(id)) selected.releasePointerCapture(id);
    delete selected.dataset.dragging;
    delete row.dataset.languageMoving;
    for (const item of siblings) item.style.removeProperty('--language-dy');
    if (commit && moving) changeOrder(row.dataset.language, target, before);
    else animateRows(before);
  }

  selected.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const bounds = selected.getBoundingClientRect();
    const modal = panel.getBoundingClientRect();
    const inside = event.clientX >= bounds.left - 10 && event.clientX <= bounds.right + 10
      && event.clientY >= Math.max(bounds.top - 16, modal.top) && event.clientY <= Math.min(bounds.bottom + 16, modal.bottom);
    endDrag(inside);
  });
  for (const type of ['pointercancel','lostpointercapture']) selected.addEventListener(type, event => {
    if (drag?.id === event.pointerId) endDrag();
  });
  panel.addEventListener('cancel', event => {
    if (!drag) return;
    event.preventDefault();
    endDrag();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (drag) return;
    const previous = locale.current();
    const next = locale.set({primary:order[0], secondary:secondaryChoices(), order});
    if (JSON.stringify(previous) === JSON.stringify(next)) { panel.close(); return; }
    try {
      if (JSON.stringify(JSON.parse(localStorage.getItem('nomad101.locale.v1'))) !== JSON.stringify(next)) throw new Error();
    } catch {
      locale.set(previous);
      preference = previous;
      order = [...previous.order];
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
    preference = locale.current();
    order = [...preference.order];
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
    trigger.setAttribute('aria-expanded', 'false');
    const target = trigger.getClientRects().length ? trigger : document.querySelector('[data-panel-toggle="dock"]');
    target.focus({ preventScroll: true });
  });
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== storageKey) return;
    friction = restore();
    sync();
  });
  sync();
})();
