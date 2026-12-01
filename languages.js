'use strict';

(() => {
  const storageKey = 'nomad101.article-name-languages';
  const defaults = ['ru', 'en', 'id'];
  const languages = {
    ru: {field: 'title', label: 'Русский'},
    en: {field: 'english', label: 'English'},
    id: {field: 'indonesian', label: 'Bahasa Indonesia'},
  };
  let order = readOrder();

  function readOrder() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved) && saved.length === defaults.length && saved[0] &&
          saved.every(code => typeof code === 'string' && (code === '' || Object.hasOwn(languages, code)))) {
        const enabled = saved.filter(Boolean);
        if (enabled.length === new Set(enabled).size) return enabled;
      }
    } catch {
      // Keep the current tab usable if the browser blocks local storage.
    }
    return defaults.slice();
  }

  function nameIn(article, code) {
    const language = languages[code];
    const name = article[language.field]?.trim();
    return name ? {code, name, label: language.label} : null;
  }

  function primary(article) {
    for (const code of [...new Set([...order, ...defaults])]) {
      const result = nameIn(article, code);
      if (result) return result;
    }
    return null;
  }

  function secondary(article) {
    const displayedPrimary = primary(article)?.code;
    return order.slice(1)
      .filter(code => code !== displayedPrimary)
      .map(code => nameIn(article, code))
      .filter(Boolean);
  }

  function init(onChange = () => {}) {
    const trigger = document.querySelector('#language-settings');
    if (!trigger || document.querySelector('#language-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'language-panel';
    panel.setAttribute('popover', 'auto');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'language-title');
    panel.setAttribute('aria-describedby', 'language-description');
    panel.innerHTML = `
      <div class="language-panel-heading">
        <h2 id="language-title">Языки названий</h2>
        <button class="language-action" type="button" data-language-action="close" aria-label="Закрыть" popovertarget="language-panel" popovertargetaction="hide" autofocus>×</button>
      </div>
      <p id="language-description">Первый язык задаёт заголовок. Текст статей и уроков пока на русском.</p>
      <ol class="language-list" id="language-selected" aria-label="Выбранные языки"></ol>
      <h3 id="language-available-title">Доступные языки</h3>
      <ul class="language-list" id="language-available" aria-labelledby="language-available-title"></ul>
      <div class="language-announcement" role="status"></div>`;
    document.body.append(panel);
    trigger.setAttribute('popovertarget', panel.id);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', panel.id);
    trigger.setAttribute('aria-expanded', 'false');

    const selected = panel.querySelector('#language-selected');
    const available = panel.querySelector('#language-available');
    const announcement = panel.querySelector('.language-announcement');
    let dragged = '';

    function button(action, icon, label, disabled = false) {
      return `<button type="button" class="language-action" data-language-action="${action}" aria-label="${label}" ${disabled ? 'disabled' : ''}>${icon}</button>`;
    }

    function row(code, index = -1) {
      const {label} = languages[code];
      const isSelected = index !== -1;
      const controls = isSelected
        ? button('up','↑',`Поднять ${label}`,index === 0) +
          button('down','↓',`Опустить ${label}`,index === order.length - 1) +
          button('remove','×',`Убрать ${label}`,order.length === 1)
        : button('add','+',`Добавить ${label}`);
      const role = isSelected ? `<small>${index === 0 ? 'Основной' : 'Дополнительный'}</small>` : '';
      return `<li class="language-row" data-language="${code}" tabindex="-1" draggable="true">
        <span class="language-grip" aria-hidden="true">⠿</span>
        <span class="language-code" aria-hidden="true">${code.toUpperCase()}</span>
        <span class="language-row-label"><span lang="${code}">${label}</span>${role}</span>
        <span class="language-row-controls">${controls}</span>
      </li>`;
    }

    function renderOrder() {
      selected.innerHTML = order.map((code, index) => row(code, index)).join('');
      available.innerHTML = defaults.filter(code => !order.includes(code)).map(code => row(code)).join('') ||
        '<li class="language-empty">Все три языка уже выбраны</li>';
    }

    function saveOrder(next, focusCode = '', focusAction = '') {
      if (next.join() === order.join()) return;
      order = next;
      try {
        const saved = defaults.map((_, index) => order[index] || '');
        localStorage.setItem(storageKey, JSON.stringify(saved));
      } catch {
        // The selection remains in memory for this tab.
      }
      renderOrder();
      if (focusCode) {
        const target = panel.querySelector(`[data-language="${focusCode}"]`);
        const action = target.querySelector(`[data-language-action="${focusAction}"]:enabled`);
        (action ?? target).focus({preventScroll:true});
      }
      announcement.textContent = `Основной язык: ${languages[order[0]].label}. Выбрано: ${order.length}.`;
      onChange();
    }

    function insertAt(code, destination) {
      const from = order.indexOf(code);
      const next = order.filter(item => item !== code);
      const index = from >= 0 && from < destination ? destination - 1 : destination;
      next.splice(index, 0, code);
      return next;
    }

    panel.addEventListener('click', event => {
      const action = event.target.closest('[data-language-action]')?.dataset.languageAction;
      const code = event.target.closest('[data-language]')?.dataset.language;
      if (!action || !code) return;
      const index = order.indexOf(code);
      if (action === 'add') saveOrder(insertAt(code, order.length), code, 'remove');
      if (action === 'remove' && order.length > 1) saveOrder(order.filter(item => item !== code), code, 'add');
      if (action === 'up' && index > 0) saveOrder(insertAt(code, index - 1), code, index === 1 ? 'down' : 'up');
      if (action === 'down' && index < order.length - 1) saveOrder(insertAt(code, index + 2), code, index === order.length - 2 ? 'up' : 'down');
    });

    function clearDropMarker() {
      selected.querySelector('[data-drop]')?.removeAttribute('data-drop');
    }

    function dropIndex(event) {
      const target = event.target.closest('[data-language]');
      if (!target) return order.length;
      const bounds = target.getBoundingClientRect();
      return order.indexOf(target.dataset.language) + Number(event.clientY > bounds.top + bounds.height / 2);
    }

    panel.addEventListener('dragstart', event => {
      const source = event.target.closest('[data-language]');
      if (!source) return;
      dragged = source.dataset.language;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', dragged);
    });
    selected.addEventListener('dragover', event => {
      if (!dragged) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      clearDropMarker();
      const index = dropIndex(event);
      const row = selected.children[Math.min(index, order.length - 1)];
      row.dataset.drop = index === order.length ? 'after' : 'before';
    });
    selected.addEventListener('dragleave', event => {
      if (!selected.contains(event.relatedTarget)) clearDropMarker();
    });
    selected.addEventListener('drop', event => {
      if (!dragged) return;
      event.preventDefault();
      const code = dragged;
      dragged = '';
      clearDropMarker();
      saveOrder(insertAt(code, dropIndex(event)));
    });
    panel.addEventListener('dragend', () => {
      dragged = '';
      clearDropMarker();
    });

    function placePanel() {
      const bounds = trigger.getBoundingClientRect();
      const viewport = document.documentElement.clientWidth;
      const width = Math.min(352, viewport - 24);
      const left = Math.max(12, Math.min(bounds.right - width, viewport - width - 12));
      panel.style.setProperty('--language-left', `${left}px`);
      panel.style.setProperty('--language-top', `${Math.max(10, bounds.bottom + 8)}px`);
    }

    panel.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') placePanel();
      trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
    });
    window.addEventListener('resize', placePanel);
    window.addEventListener('scroll', () => {
      if (panel.matches(':popover-open')) placePanel();
    }, {passive:true});
    renderOrder();
  }

  window.NomadLanguages = {init, primary, secondary};
})();
