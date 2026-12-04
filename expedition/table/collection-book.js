'use strict';

(() => {
  const copy = { ru: {
    title: 'Журнал коллекции', open: 'Открыть журнал коллекции', close: 'Закрыть журнал',
    previous: 'Предыдущий разворот', next: 'Следующий разворот', of: 'из',
    empty: 'Свободный карман', full: 'Карман', put: 'В журнал', desk: 'На столе', locate: 'К карточке на столе',
    return: 'На стол', fold: 'Сверни статью, чтобы убрать карточку в журнал.',
    drop: 'Отпусти карточку над её местом в журнале.',
    browse: 'Список карманов', number: 'Разворот', short: 'Журнал',
  }, en: {
    title: 'Collection journal', open: 'Open the collection journal', close: 'Close journal',
    previous: 'Previous spread', next: 'Next spread', of: 'of',
    empty: 'Empty pocket', full: 'Pocket', put: 'Store in journal', desk: 'On the table', locate: 'Find card on the table',
    return: 'To the table', fold: 'Fold the article before storing its card.',
    drop: 'Release the card over its place in the journal.',
    browse: 'Browse pockets', number: 'Spread', short: 'Journal',
  }, id: {
    title: 'Jurnal koleksi', open: 'Buka jurnal koleksi', close: 'Tutup jurnal',
    previous: 'Bentangan sebelumnya', next: 'Bentangan berikutnya', of: 'dari',
    empty: 'Kantong kosong', full: 'Kantong', put: 'Simpan ke jurnal', desk: 'Di meja', locate: 'Lihat kartu di meja',
    return: 'Ke meja', fold: 'Lipat artikel sebelum menyimpan kartunya.',
    drop: 'Lepaskan kartu di atas tempatnya dalam jurnal.',
    browse: 'Daftar kantong', number: 'Bentangan', short: 'Jurnal',
  }};

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(className, label, icon) {
    const node = element('button', className, icon);
    node.type = 'button';
    node.dataset.boardInteractive = '';
    node.setAttribute('aria-label', label);
    return node;
  }

  const assignRect = (node, box) => Object.assign(node.style, {
    left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`,
  });

  function corners(node) {
    return ['tl', 'tr', 'br', 'bl'].map(corner => {
      const marker = element('i', `collection-book-corner is-${corner}`);
      marker.setAttribute('aria-hidden', 'true');
      node.append(marker);
      return marker;
    });
  }

  function hit(markers, x, y) {
    const points = markers.map(marker => marker.getBoundingClientRect());
    let sign = 0;
    for (const [index, from] of points.entries()) {
      const to = points[(index + 1) % points.length];
      const edge = (to.left - from.left) * (y - from.top) - (to.top - from.top) * (x - from.left);
      if (Math.abs(edge) < .001) continue;
      if (sign && Math.sign(edge) !== sign) return false;
      sign = Math.sign(edge);
    }
    return sign !== 0;
  }

  function mount({world, dock, rect, closedRect, slots, articleFor, thumb, titleFor,
    onToggle, onWithdraw, onPocketPointerDown, onPlace, onLocate, onPocketSelect, onPage}) {
    const language = window.NomadLocale?.current().primary;
    const labels = copy[language] || copy.ru;
    const status = document.querySelector('#table-status');
    const dockSize = status && new ResizeObserver(() => {
      status.style.setProperty('--book-dock-offset', `${Math.ceil(innerHeight - dock.getBoundingClientRect().top)}px`);
    });
    const root = element('section', 'collection-book');
    root.id = 'collection-book';
    root.setAttribute('aria-label', labels.title);
    assignRect(root, rect);
    root.style.setProperty('--book-elevation', `${rect.elevation ?? 20}px`);

    const cover = button('collection-book-cover', labels.open);
    cover.dataset.collectionCover = '';
    cover.setAttribute('aria-controls', 'collection-book-spread book-context');
    assignRect(cover, closedRect ?? {x:155, y:0, width:rect.width / 2, height:rect.height});
    if (closedRect?.elevation !== undefined) {
      cover.style.setProperty('--book-cover-rise', `${closedRect.elevation - (rect.elevation ?? 20)}px`);
    }
    const coverMarkers = corners(cover);
    cover.addEventListener('click', event => { if (event.pointerType !== 'touch') onToggle?.(); });

    const spread = element('div', 'collection-book-spread');
    spread.id = 'collection-book-spread';
    const stock = element('div', 'collection-book-stock');
    stock.setAttribute('aria-hidden', 'true');
    spread.append(stock);
    const spreadMarkers = corners(spread);
    const controls = element('section', 'collection-book-controls');
    controls.id = 'book-context';
    controls.setAttribute('aria-label', labels.title);
    const row = element('div', 'collection-book-row');
    const heading = element('strong', 'collection-book-heading');
    heading.append(element('span', 'collection-book-heading-full', labels.title),
      element('span', 'collection-book-heading-short', labels.short));
    const back = button('collection-book-nav', labels.previous, '‹');
    const next = button('collection-book-nav', labels.next, '›');
    const close = button('collection-book-nav collection-book-close', labels.close, '×');
    const count = element('output', 'collection-book-page');
    count.setAttribute('aria-label', labels.number);
    const browse = button('collection-book-browse', labels.browse);
    browse.title = labels.browse;
    browse.innerHTML = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16m6-16v16M4 9h16M4 15h16"/></svg>';
    browse.setAttribute('aria-controls', 'book-pocket-list');
    browse.setAttribute('aria-expanded', 'false');
    const withdraw = button('collection-book-return', labels.return, labels.return);
    withdraw.dataset.collectionWithdraw = '';
    const store = button('collection-book-store', labels.put, labels.put);
    store.dataset.collectionStore = '';
    const details = element('div', 'collection-book-details');
    const preview = element('img', 'collection-book-details-image');
    preview.alt = '';
    preview.width = 36;
    preview.height = 44;
    const detailTitle = element('strong', 'collection-book-details-title');
    const hint = element('output', 'collection-book-hint');
    hint.setAttribute('aria-live', 'polite');
    const list = element('div', 'collection-book-pocket-list');
    list.id = 'book-pocket-list';
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', labels.browse);
    list.hidden = true;
    back.addEventListener('click', () => {
      onPage?.(-1);
      if (back.disabled) (next.disabled ? browse : next).focus({preventScroll:true});
    });
    next.addEventListener('click', () => {
      onPage?.(1);
      if (next.disabled) (back.disabled ? browse : back).focus({preventScroll:true});
    });
    close.addEventListener('click', () => onToggle?.());
    row.append(heading, browse, back, count, next, close);
    details.append(preview, detailTitle, withdraw, store);
    controls.append(row, details, hint, list);

    let state = { open:false, ids:[], homes:[], page:0, pageCount:1, selected:null };
    let progress = 0;
    let moving = false;
    let focused = 0;
    const perPage = slots.length / 2;
    const columns = Math.sqrt(perPage);
    const entries = new Map();
    const slotData = (index, id, away = false) => {
      let item = entries.get(id);
      if (id && !item) {
        const article = articleFor(id);
        item = {title:article && (titleFor?.(article) || article.displayTitle || article.title), image:thumb(id)};
        entries.set(id, item);
      }
      return {...item, label:id ? `${labels.full} ${index + 1} · ${item.title || id}${away ? ` · ${labels.desk}` : ''}`
        : `${labels.empty} ${index + 1}`};
    };
    const address = index => state.page * slots.length + index;
    function activate(index, fromKeyboard) {
      const absolute = address(index);
      const id = state.homes[absolute];
      if (id && absolute !== state.extracting) {
        onPocketSelect?.(absolute, id);
        if (fromKeyboard && !details.hidden) withdraw.focus({preventScroll:true});
      }
    }
    const liveSlots = slots.map((rect, index) => {
      const slot = button('collection-book-pocket', '');
      assignRect(slot, rect);
      slot.style.setProperty('--book-insert-level', `${rect.cardElevation - rect.elevation}px`);
      slot.setAttribute('aria-pressed', 'false');
      const art = element('span', 'collection-book-print');
      const image = element('img', 'collection-book-image');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.draggable = false;
      const silhouette = element('span', 'collection-book-silhouette');
      silhouette.setAttribute('aria-hidden', 'true');
      const caption = element('span', 'collection-book-caption');
      art.append(image, silhouette, caption);
      slot.append(art);
      const markers = corners(slot);
      spread.append(slot);
      slot.addEventListener('pointerdown', event => {
        if (event.pointerType === 'touch') return;
        const absolute = address(index);
        const id = state.ids[absolute];
        if (id && absolute !== state.extracting) onPocketPointerDown?.(event, absolute, id);
      });
      slot.addEventListener('click', event => { if (event.pointerType !== 'touch') activate(index, !event.detail); });
      slot.addEventListener('focus', () => updateFocus(index));
      slot.addEventListener('keydown', event => {
        const side = index >= perPage;
        const local = index % perPage;
        const row = Math.floor(local / columns);
        const col = local % columns;
        const offsets = {
          ArrowLeft: col > 0 ? -1 : side ? -perPage + columns - 1 : 0,
          ArrowRight: col < columns - 1 ? 1 : side ? 0 : perPage - columns + 1,
          ArrowUp: row > 0 ? -columns : 0,
          ArrowDown: row < columns - 1 ? columns : 0,
          Home: -index,
          End: liveSlots.findLastIndex(({slot}) => !slot.disabled) - index,
        };
        if (!(event.key in offsets)) return;
        event.preventDefault();
        event.stopPropagation();
        liveSlots[index + offsets[event.key]]?.slot.focus({preventScroll:true});
      });
      return {slot, art, image, silhouette, caption, markers, key:undefined};
    });
    root.append(cover, spread);
    world.append(root);
    dock.insertBefore(controls, dock.querySelector('#selection-bar'));

    const listSlots = slots.map((_, index) => {
      const item = button('collection-book-list-item', '');
      const number = element('span', 'collection-book-list-number');
      const caption = element('span', 'collection-book-list-title');
      item.append(number, caption);
      item.addEventListener('click', () => {
        showList(false);
        browse.focus({preventScroll:true});
        activate(index, true);
      });
      list.append(item);
      return {item, number, caption};
    });

    function renderList() {
      if (list.hidden) return;
      for (const [index, {item, number, caption}] of listSlots.entries()) {
        const absolute = address(index);
        const id = state.homes[absolute];
        const away = Boolean(id && !state.ids[absolute]);
        const {label, title} = slotData(absolute, id, away);
        number.textContent = absolute + 1;
        caption.textContent = away ? `${title || id} · ${labels.desk}` : title || labels.empty;
        item.setAttribute('aria-label', label);
        item.setAttribute('aria-pressed', String(state.selected === absolute));
        item.toggleAttribute('data-card-on-desk', away);
        item.disabled = !id || state.extracting === absolute;
      }
    }

    function showList(open, focus = false) {
      list.hidden = !open;
      browse.setAttribute('aria-expanded', String(open));
      if (!open) return;
      renderList();
      if (!focus) return;
      const item = list.querySelector('button[aria-pressed="true"]:not(:disabled)') || list.querySelector('button:not(:disabled)');
      item?.focus({preventScroll:true});
      item?.scrollIntoView({block:'nearest'});
    }

    browse.addEventListener('click', () => showList(list.hidden, true));
    list.addEventListener('keydown', event => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', '+', '=', '-', '−', '0'].includes(event.key)) {
        event.stopPropagation();
      }
    });
    controls.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || list.hidden) return;
      event.stopPropagation();
      showList(false);
      browse.focus({preventScroll:true});
    });

    function updateFocus(index) {
      if (focused === index) return;
      liveSlots[focused].slot.tabIndex = -1;
      focused = index;
      liveSlots[index].slot.tabIndex = 0;
    }

    withdraw.addEventListener('click', () => {
      const id = state.homes[state.selected];
      if (!id) return;
      if (state.ids[state.selected]) onWithdraw?.(id, state.selected);
      else onLocate?.(id);
    });
    store.addEventListener('click', () => {
      if (!store.hidden) onPlace?.(state.eligibleSlot);
    });

    function presentPose() {
      const {open, webgl} = state;
      cover.hidden = webgl ? open || moving : progress === 1 && !moving;
      spread.hidden = webgl ? !open : progress === 0 && !moving;
      cover.inert = moving || open;
      spread.inert = moving || !open;
      root.toggleAttribute('data-book-moving', moving);
      if (!webgl && moving) {
        const opening = Math.max(0, (progress - .12) / .88);
        root.style.setProperty('--book-fold-angle', `${-180 * opening}deg`);
        root.style.setProperty('--book-flat-left-clip', `${(1 - opening) * 50}%`);
      }
    }

    function setPose(value, animating) {
      const changed = moving !== animating;
      progress = value;
      moving = animating;
      if (changed || !state.webgl) presentPose();
    }

    function render(nextState) {
      const wasOpen = state.open;
      state = {...state, ...nextState};
      const {open, ids, homes, page, pageCount, hovered, selected, webgl, canPlace, articleOpen, carrying, carrySlot,
        eligibleSlot, extracting} = state;
      root.dataset.webgl = String(Boolean(webgl));
      root.toggleAttribute('data-open', open);
      cover.setAttribute('aria-expanded', String(open));
      presentPose();
      controls.hidden = !open;
      dock.toggleAttribute('data-book-selected', open);
      if (open !== wasOpen && dockSize) {
        if (open) dockSize.observe(dock, {box:'border-box'});
        else {
          dockSize.disconnect();
          status.style.removeProperty('--book-dock-offset');
        }
      }
      if (!open) { showList(false); return; }

      back.disabled = page <= 0;
      next.disabled = page >= pageCount - 1;
      count.textContent = `${page + 1} ${labels.of} ${pageCount}`;
      const inspected = homes[selected];
      const away = Boolean(inspected && !ids[selected]);
      const canStore = canPlace && !articleOpen && Number.isInteger(eligibleSlot) && homes[eligibleSlot] && !ids[eligibleSlot];
      store.hidden = !canStore || Boolean(inspected && selected !== eligibleSlot);
      details.hidden = !inspected && store.hidden;
      preview.hidden = detailTitle.hidden = withdraw.hidden = !inspected;
      withdraw.disabled = selected === extracting;
      withdraw.toggleAttribute('data-collection-withdraw', !away);
      withdraw.toggleAttribute('data-collection-locate', away);
      const action = away ? labels.locate : labels.return;
      if (withdraw.textContent !== action) {
        withdraw.textContent = action;
        withdraw.setAttribute('aria-label', action);
      }
      details.toggleAttribute('data-card-on-desk', away);
      if (inspected) {
        const {title, image} = slotData(selected, inspected, away);
        if (preview.getAttribute('src') !== image) preview.src = image;
        if (detailTitle.textContent !== title) detailTitle.textContent = title;
      }
      const note = articleOpen ? labels.fold : carrying && carrySlot !== null ? labels.drop : '';
      if (hint.textContent !== note) hint.textContent = note;
      hint.hidden = !note;

      if (!homes[address(focused)]) focused = 0;
      for (const [index, entry] of liveSlots.entries()) {
        const absolute = address(index);
        const {slot, art, image, silhouette, caption} = entry;
        const id = homes[absolute];
        const away = Boolean(id && !ids[absolute]);
        const key = `${id ?? ''}/${away}`;
        const {label, title, image:imageURL} = slotData(absolute, id, away);
        if (entry.key !== key) {
          entry.key = key;
          caption.textContent = title || '';
          if (id && !away) image.src = imageURL;
          else image.removeAttribute('src');
        }
        art.hidden = !id || webgl || extracting === absolute;
        image.hidden = away;
        silhouette.hidden = !away;
        slot.disabled = !id;
        slot.tabIndex = id && focused === index ? 0 : -1;
        slot.dataset.collectionSlot = String(absolute);
        if (id) slot.dataset.collectionId = id;
        else delete slot.dataset.collectionId;
        slot.setAttribute('aria-label', label);
        slot.setAttribute('aria-pressed', String(absolute === selected));
        slot.toggleAttribute('data-card-present', Boolean(ids[absolute]));
        slot.toggleAttribute('data-card-on-desk', away);
        slot.toggleAttribute('data-placeable', away && (carrying ? carrySlot === absolute : canStore && eligibleSlot === absolute));
        slot.toggleAttribute('data-drop-target', away && hovered === absolute);
      }
      renderList();
    }

    function slotAt(clientX, clientY) {
      if (!state.open || !hit(spreadMarkers, clientX, clientY)) return null;
      const index = liveSlots.findIndex(entry => hit(entry.markers, clientX, clientY));
      return index < 0 ? null : state.page * slots.length + index;
    }

    function rectForSlot(index) {
      if (!Number.isInteger(index) || index < 0) return null;
      const slot = slots[index % slots.length];
      return {...slot, x:rect.x + slot.x, y:rect.y + slot.y};
    }

    render(state);
    return {
      element:root, render, setPose, slotAt, rectForSlot,
      tapSlot(index) {
        if (Math.floor(index / slots.length) === state.page) activate(index % slots.length, false);
      },
      containsPoint:(x, y) => hit(state.open ? spreadMarkers : coverMarkers, x, y),
      focusCover:() => cover.focus({preventScroll:true}),
      focusOpen() {
        const target = dock.classList.contains('is-panel-collapsed') ? dock.querySelector('.dock-handle') : browse;
        target?.focus({preventScroll:true});
      },
      focusSlot(index) {
        if (Math.floor(index / slots.length) !== state.page) return;
        liveSlots[index % slots.length]?.slot.focus({preventScroll:true});
      },
    };
  }

  window.NomadCollectionBook = {mount};
})();
