'use strict';

(() => {
  const copy = { ru: {
    title: 'Журнал коллекции', open: 'Открыть журнал коллекции', close: 'Закрыть журнал',
    previous: 'Предыдущий разворот', next: 'Следующий разворот', of: 'из',
    empty: 'Свободный карман', full: 'Карман', put: 'В журнал', desk: 'На столе', locate: 'К карточке на столе',
    return: 'На стол', fold: 'Сверни статью, чтобы убрать карточку в журнал.',
    drop: 'Отпусти карточку над её местом в журнале.',
    browse: 'Список карманов', number: 'Разворот', short: 'Журнал',
    all:'Все', allTitle:'Вся коллекция',
    categories:{resource:'Растения',bird:'Птицы',animal:'Животные',technology:'Технологии',substance:'Вещества',personal:'Мои'},
  }, en: {
    title: 'Collection journal', open: 'Open the collection journal', close: 'Close journal',
    previous: 'Previous spread', next: 'Next spread', of: 'of',
    empty: 'Empty pocket', full: 'Pocket', put: 'Store in journal', desk: 'On the table', locate: 'Find card on the table',
    return: 'To the table', fold: 'Fold the article before storing its card.',
    drop: 'Release the card over its place in the journal.',
    browse: 'Browse pockets', number: 'Spread', short: 'Journal',
    all:'All', allTitle:'Entire collection',
    categories:{resource:'Plants',bird:'Birds',animal:'Animals',technology:'Technologies',substance:'Substances',personal:'Mine'},
  }, id: {
    title: 'Jurnal koleksi', open: 'Buka jurnal koleksi', close: 'Tutup jurnal',
    previous: 'Bentangan sebelumnya', next: 'Bentangan berikutnya', of: 'dari',
    empty: 'Kantong kosong', full: 'Kantong', put: 'Simpan ke jurnal', desk: 'Di meja', locate: 'Lihat kartu di meja',
    return: 'Ke meja', fold: 'Lipat artikel sebelum menyimpan kartunya.',
    drop: 'Lepaskan kartu di atas tempatnya dalam jurnal.',
    browse: 'Daftar kantong', number: 'Bentangan', short: 'Jurnal',
    all:'Semua', allTitle:'Seluruh koleksi',
    categories:{resource:'Tumbuhan',bird:'Burung',animal:'Hewan',technology:'Teknologi',substance:'Zat',personal:'Milik saya'},
  }, es: {
    title:'Diario de la colección',open:'Abrir el diario de la colección',close:'Cerrar el diario',
    previous:'Doble página anterior',next:'Doble página siguiente',of:'de',
    empty:'Bolsillo vacío',full:'Bolsillo',put:'Guardar en el diario',desk:'En la mesa',locate:'Ver la tarjeta en la mesa',
    return:'A la mesa',fold:'Cierra el artículo antes de guardar su tarjeta.',
    drop:'Suelta la tarjeta sobre su lugar en el diario.',browse:'Lista de bolsillos',number:'Doble página',short:'Diario',
    all:'Todas',allTitle:'Toda la colección',
    categories:{resource:'Plantas',bird:'Aves',animal:'Animales',technology:'Tecnologías',substance:'Sustancias',personal:'Mías'},
  }};
  const labelsFor = language => copy[language] || copy.ru;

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

  function mountActions({dock, run, cancel, t}) {
    const command = button('collection-book-batch', '');
    command.hidden = true;
    dock.querySelector('#book-context .collection-book-browse').before(command);
    command.addEventListener('click', () => {
      const action = command.dataset.bookAction;
      if (action === 'cancel') cancel();
      else run(action);
    });

    function refresh({open, busy, saved, count}) {
      const action = busy ? 'cancel' : saved ? 'restore' : 'collect';
      const label = t('book.' + action);
      command.hidden = !open;
      command.disabled = action === 'collect' && !count;
      if (action !== command.dataset.bookAction || command.textContent !== label) {
        command.dataset.bookAction = action;
        command.textContent = label;
        command.setAttribute('aria-label', label);
      }
      command.title = command.disabled ? t('book.empty-desk') : label;
    }

    function message(reason, title) {
      if (reason === 'salt-attached') return t('book.detachSalt');
      const key = 'book.' + reason;
      const card = title ? ' ' + t('book.cardName', {title}) : '';
      const text = t(key, {card});
      return text === key ? t('book.failed') : text;
    }
    return {refresh, message};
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

  function mount({world, dock, rect, closedRect, slots, articleFor, thumb, titleFor, officialFace, personalFor, personalSubtitle,
    onOpen, onClose, onWithdraw, onPocketPointerDown, onPlace, onLocate, onPocketSelect, onPage, onCategory, onEditionReady}) {
    const language = window.NomadLocale?.current().primary;
    const labels = copy[language] || copy.ru;
    const root = element('section', 'collection-book');
    root.id = 'collection-book';
    root.setAttribute('aria-label', labels.title);
    assignRect(root, rect);
    root.style.setProperty('--book-elevation', `${rect.elevation ?? 20}px`);

    const cover = button('collection-book-cover', labels.open);
    const coverTitle = element('span','collection-book-cover-title');
    cover.append(coverTitle);
    cover.dataset.collectionCover = '';
    cover.setAttribute('aria-controls', 'collection-book-spread book-context');
    const clasp = element('span','collection-book-clasp');
    clasp.setAttribute('aria-hidden','true');
    cover.append(clasp);
    assignRect(cover, closedRect ?? {x:155, y:0, width:rect.width / 2, height:rect.height});
    if (closedRect?.elevation !== undefined) {
      cover.style.setProperty('--book-cover-rise', `${closedRect.elevation - (rect.elevation ?? 20)}px`);
    }
    const coverMarkers = corners(cover);
    cover.addEventListener('click', event => { if (!event.detail) onOpen?.(); });

    const spread = element('div', 'collection-book-spread');
    spread.id = 'collection-book-spread';
    const stock = element('div', 'collection-book-stock');
    stock.setAttribute('aria-hidden', 'true');
    spread.append(stock,clasp.cloneNode());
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
    back.dataset.bookPrev = next.dataset.bookNext = count.dataset.bookPage = '';
    count.setAttribute('aria-label', labels.number);
    const browse = button('collection-book-browse', labels.browse);
    browse.title = labels.browse;
    browse.innerHTML = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16m6-16v16M4 9h16M4 15h16"/></svg>';
    browse.setAttribute('aria-controls', 'book-pocket-list');
    browse.setAttribute('aria-expanded', 'false');
    const withdraw = button('collection-book-return', labels.return, labels.return);
    withdraw.dataset.collectionWithdraw = '';
    const store = button('collection-book-store', labels.put);
    store.dataset.collectionStore = '';
    store.title = labels.put;
    store.hidden = true;
    store.innerHTML = '<span class="tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13v6h16v-6M12 4v11m-4-4 4 4 4-4"/></svg></span>';
    dock.querySelector('#selection-actions').append(store);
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
    close.addEventListener('click', () => onClose?.());
    row.append(heading, browse, back, count, next, close);
    details.append(preview, detailTitle, withdraw);
    controls.append(row, details, hint, list);

    let state = { open:false, ids:[], homes:[], visibleSlots:[], page:0, pageCount:1, selected:null };
    let progress = 0;
    let moving = false;
    let printRevision = 0;
    let focused = 0;
    const {slotsPerPage:perPage, columnsPerPage:columns, rowsPerPage:rows} = window.NomadCollectionBookLayout;
    const entries = new Map();
    const slotData = (index, id, away = false) => {
      const row = personalFor?.(id);
      if (row) {
        const title = [row.title.trim() || labels.categories.personal, personalSubtitle?.(id)].filter(Boolean).join(' · ');
        return {title, image:row.image, label:`${labels.full} ${index + 1} · ${title} · ${labels.return}`};
      }
      let item = entries.get(id);
      if (id && (!item || item.language !== window.NomadLocale?.current().primary)) {
        const article = articleFor(id);
        item = {language:window.NomadLocale?.current().primary,title:article && (titleFor?.(article) || article.displayTitle || article.title), image:thumb(id)};
        entries.set(id, item);
      }
      return {...item, label:id ? `${labels.full} ${index + 1} · ${item.title || id}${away ? ` · ${labels.desk}` : ''}`
        : `${labels.empty} ${index + 1}`};
    };
    const address = index => state.visibleSlots[index] ?? null;
    function activate(index, fromKeyboard) {
      if (state.editionChanging || state.batchMask) return;
      const absolute = address(index);
      const id = state.homes[absolute];
      if (id && absolute === state.extracting) return;
      if (personalFor?.(id)) {
        onPocketSelect?.(absolute,id);
        return;
      }
      onPocketSelect?.(absolute, id);
      if (id && fromKeyboard && !details.hidden) withdraw.focus({preventScroll:true});
    }
    const liveSlots = slots.map((rect, index) => {
      const slot = button('collection-book-pocket', '');
      assignRect(slot, rect);
      slot.style.setProperty('--book-hit-x', `${(rect.width - rect.hit.width) / 2}px`);
      slot.style.setProperty('--book-hit-y', `${(rect.height - rect.hit.height) / 2}px`);
      slot.style.setProperty('--book-insert-level', `${rect.cardElevation - rect.elevation}px`);
      slot.setAttribute('aria-pressed', 'false');
      const art = element('span', 'collection-book-print');
      slot.append(art);
      const markers = corners(slot);
      spread.append(slot);
      slot.addEventListener('pointerdown', event => {
        if (event.pointerType === 'touch' || event.button !== 0 || slot.disabled) return;
        const absolute = address(index);
        const id = state.ids[absolute];
        if (id && absolute !== state.extracting) onPocketPointerDown?.(event, absolute, id);
      });
      slot.addEventListener('click', event => {
        // Addressed pockets receive touch taps through the table's gesture handler.
        if (event.pointerType !== 'touch' || !Number.isInteger(address(index))) activate(index, !event.detail);
      });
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
          ArrowDown: row < rows - 1 ? columns : 0,
          Home: -index,
          End: liveSlots.findLastIndex(({slot}) => !slot.disabled) - index,
        };
        if (!(event.key in offsets)) return;
        event.preventDefault();
        event.stopPropagation();
        liveSlots[index + offsets[event.key]]?.slot.focus({preventScroll:true});
      });
      return {slot, art, markers, face:undefined};
    });
    const detailsShown = new Map();
    let detailTimer, detailGeneration = 0, detailBusy = false, watchingCamera = false;
    const cameraChanges = new MutationObserver(scheduleDetail);
    const closeRange = () => state.open && !state.webgl && !moving && !state.batchMask &&
      !document.hidden && Number(world.dataset.zoom) >= 1.55;
    function releaseDetail(entry) {
      const face = detailsShown.get(entry);
      if (face === entry.face && face?.canvas && entry.art.firstChild !== face.canvas) {
        entry.art.replaceChildren(face.canvas);
      }
      detailsShown.delete(entry);
    }
    function scheduleDetail() {
      const generation = ++detailGeneration;
      clearTimeout(detailTimer);
      if (!closeRange()) {
        for (const entry of detailsShown.keys()) releaseDetail(entry);
        return;
      }
      detailTimer = setTimeout(async () => {
        if (detailBusy || generation !== detailGeneration) return;
        const holding = () => Boolean(document.querySelector('#table-viewport:is(:active,.is-panning)'));
        if (holding()) { scheduleDetail(); return; }
        const ranked = [];
        for (const entry of liveSlots) {
          if (!entry.face?.detail || entry.art.hidden || !entry.art.firstChild) continue;
          const r = entry.art.getBoundingClientRect();
          const width = Math.min(r.right, innerWidth) - Math.max(0, r.left);
          const height = Math.min(r.bottom, innerHeight) - Math.max(0, r.top);
          if (width > 0 && height > 0) ranked.push({entry, area:width * height});
        }
        const nearest = ranked.sort((a,b) => b.area - a.area).slice(0,4).map(item => item.entry);
        for (const [entry, face] of detailsShown) {
          if (!nearest.includes(entry) || face !== entry.face) releaseDetail(entry);
        }
        detailBusy = true;
        try {
          for (const entry of nearest) {
            if (detailsShown.has(entry)) continue;
            const face = entry.face;
            const current = () => generation === detailGeneration && closeRange() && !holding() &&
              face === entry.face && !entry.art.hidden;
            if (!current()) break;
            const picture = await face.detail(current);
            if (!current()) break;
            detailsShown.set(entry, face);
            if (!picture) continue;
            picture.classList.add('collection-book-image');
            picture.setAttribute('aria-hidden','true');
            entry.art.replaceChildren(picture);
          }
        } finally {
          detailBusy = false;
          if (generation !== detailGeneration && closeRange()) scheduleDetail();
        }
      }, 300);
    }
    function watchDetail() {
      const watch = state.open && !state.webgl;
      if (watch !== watchingCamera) {
        watchingCamera = watch;
        if (watch) {
          cameraChanges.observe(world,{attributes:true,attributeFilter:['style','data-zoom']});
          window.addEventListener('resize',scheduleDetail);
          document.addEventListener('visibilitychange',scheduleDetail);
        } else {
          cameraChanges.disconnect();
          window.removeEventListener('resize',scheduleDetail);
          document.removeEventListener('visibilitychange',scheduleDetail);
        }
      }
      scheduleDetail();
    }
    root.append(cover, spread);
    const bookTabs = window.NomadCollectionBookTabs?.mount({root,spread,rect,slots,language,onCategory,corners,hit,spreadMarkers});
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
        const {label, title} = slotData(absolute ?? index, id, away);
        number.textContent = Number.isInteger(absolute) ? absolute + 1 : '—';
        caption.textContent = away ? `${title || id} · ${labels.desk}` : title || labels.empty;
        item.setAttribute('aria-label', label);
        item.setAttribute('aria-pressed', String(Boolean(id && state.selected === absolute)));
        item.toggleAttribute('data-card-on-desk', away);
        item.disabled = !id || state.extracting === absolute || state.editionChanging;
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
      const {open, webgl, awaitingMesh} = state;
      cover.hidden = !awaitingMesh && (webgl ? open || moving : progress === 1 && !moving);
      spread.hidden = awaitingMesh || (webgl ? !open : progress === 0 && !moving);
      cover.inert = moving || open;
      spread.inert = moving || !open || Boolean(state.batchMask);
      root.toggleAttribute('data-book-moving', moving);
      root.toggleAttribute('data-book-awaiting-mesh', Boolean(awaitingMesh));
      if (!webgl && moving) {
        const opening = Math.max(0, (progress - .12) / .88);
        root.style.setProperty('--book-fold-angle', `${-180 * opening}deg`);
        root.style.setProperty('--book-flat-left-clip', `${(1 - opening) * 50}%`);
      }
    }

    function releaseClosedPrints() {
      if (state.open || moving || progress > .002 || state.webgl) return;
      // Detach only after folding. Transfers may still own a shared canvas.
      clearTimeout(detailTimer);
      detailGeneration++;
      detailsShown.clear();
      for (const entry of liveSlots) {
        if (entry.art.firstChild) entry.art.replaceChildren();
        entry.face = undefined;
      }
    }

    function setPose(value, animating) {
      const changed = moving !== animating;
      const justClosed = progress > .002 && value <= .002;
      progress = value;
      moving = animating;
      if (changed && !state.webgl) scheduleDetail();
      if ((changed || justClosed) && !animating) releaseClosedPrints();
      if (changed || !state.webgl) presentPose();
    }

    function render(nextState) {
      const previousRevision = state.navigation?.revision;
      state = {...state, ...nextState};
      watchDetail();
      const {open, active, ids, homes, page, pageCount, hovered, selected, webgl, canPlace, articleOpen, carrying, carrySlot,
        eligibleSlot, extracting} = state;
      const showContext = open && active;
      root.dataset.webgl = String(Boolean(webgl));
      root.toggleAttribute('data-open', open);
      root.toggleAttribute('data-pocket-carry', Boolean(carrying || Number.isInteger(extracting)));
      cover.setAttribute('aria-expanded', String(open));
      presentPose();
      controls.hidden = !showContext;
      const nav = state.navigation;
      const editionChanged = previousRevision !== undefined && previousRevision !== nav?.revision;
      if (nav) {
        root.dataset.bookCategory = nav.category;
        root.dataset.bookRevision = String(nav.revision);
        root.dataset.bookEditionChanging = String(Boolean(state.editionChanging));
        bookTabs?.render(nav,open);
      }
      dock.toggleAttribute('data-book-selected', showContext);
      if (!showContext && !list.hidden) showList(false);
      if (!open) {
        printRevision++;
        for (const entry of liveSlots) if (!entry.art.firstChild) entry.face = undefined;
        releaseClosedPrints();
        store.hidden = true;
        return;
      }

      const inFlight = Boolean(state.batchMask);
      const pocketsLocked = inFlight || state.editionChanging;
      if (inFlight && !list.hidden) showList(false);
      browse.disabled = close.disabled = inFlight;
      back.disabled = inFlight || page <= 0;
      next.disabled = inFlight || page >= pageCount - 1;
      back.hidden = next.hidden = count.hidden = pageCount <= 1;
      count.textContent = `${page + 1} ${labels.of} ${pageCount}`;
      const inspected = homes[selected];
      const away = Boolean(inspected && !ids[selected]);
      const canStore = canPlace && !articleOpen && Number.isInteger(eligibleSlot) && homes[eligibleSlot] && !ids[eligibleSlot];
      store.hidden = !canStore || (active && Boolean(inspected));
      details.hidden = !inspected;
      preview.hidden = detailTitle.hidden = withdraw.hidden = !inspected;
      withdraw.disabled = selected === extracting || pocketsLocked;
      store.disabled = Boolean(pocketsLocked);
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
        preview.hidden = !image;
        if (!image) preview.removeAttribute('src');
        else if (preview.getAttribute('src') !== image) preview.src = image;
        if (detailTitle.textContent !== title) detailTitle.textContent = title;
      }
      const note = articleOpen ? labels.fold : carrying && carrySlot !== null ? labels.drop : '';
      if (hint.textContent !== note) hint.textContent = note;
      hint.hidden = !note;

      if (!homes[address(focused)]) focused = Math.max(0,state.visibleSlots.findIndex(Number.isInteger));
      if (!homes[address(focused)]) focused = Math.max(0,state.visibleSlots.findIndex(slot => homes[slot]));
      let printsChanged = false;
      const missing = [];
      for (const [index, entry] of liveSlots.entries()) {
        const absolute = address(index);
        const {slot, art} = entry;
        const id = homes[absolute];
        const away = Boolean(id && !ids[absolute]);
        const face = id && open && !webgl ? officialFace(id) : undefined;
        const {label} = slotData(absolute ?? index, id, away);
        if (entry.face !== face) {
          entry.face = face;
          art.replaceChildren();
          printsChanged = true;
        }
        if (face && !art.firstChild) missing.push(entry);
        art.hidden = !id || webgl || extracting === absolute || Boolean(state.batchMask?.[index]);
        slot.disabled = Boolean(pocketsLocked || (!id && active));
        slot.tabIndex = id && focused === index ? 0 : -1;
        if (Number.isInteger(absolute)) slot.dataset.collectionSlot = String(absolute);
        else delete slot.dataset.collectionSlot;
        if (id) slot.dataset.collectionId = id;
        else delete slot.dataset.collectionId;
        const personal = personalFor?.(id);
        if (personal) slot.dataset.personalId = personal.id;
        else delete slot.dataset.personalId;
        slot.setAttribute('aria-label', label);
        slot.setAttribute('aria-pressed', String(Boolean(active && id && absolute === selected)));
        slot.toggleAttribute('data-card-present', Boolean(ids[absolute]));
        slot.toggleAttribute('data-card-on-desk', away);
        slot.toggleAttribute('data-placeable', away && (carrying ? carrySlot === absolute : canStore && eligibleSlot === absolute));
        slot.toggleAttribute('data-drop-target', away && hovered === absolute);
      }
      if (printsChanged) {
        const revision = ++printRevision;
        placePrintBatch(missing, () => revision === printRevision, () => {
          if (closeRange()) scheduleDetail();
        });
      }
      renderList();
      if (editionChanged) {
        root.dispatchEvent(new CustomEvent('collection-book-edition',{bubbles:true,detail:nav}));
        if (!webgl) {
          const finish = () => onEditionReady?.(nav.revision);
          const motion = state.editionChanging && !matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (motion && spread.animate) {
            const prints = liveSlots.map(({art}) => art.animate([{opacity:0},{opacity:1}], {duration:240,easing:'ease-out'}));
            Promise.allSettled(prints.map(item => item.finished)).then(finish);
          } else queueMicrotask(finish);
        }
      }
    }

    function slotAt(clientX, clientY) {
      if (!state.open || state.editionChanging || state.batchMask || !hit(spreadMarkers, clientX, clientY)) return null;
      const index = liveSlots.findIndex(entry => hit(entry.markers, clientX, clientY));
      return index < 0 ? null : address(index);
    }

    function rectForSlot(index) {
      if (!Number.isInteger(index) || index < 0) return null;
      const slot = slots[state.visibleSlots.indexOf(index)];
      if (!slot) return null;
      return {...slot, x:rect.x + slot.x, y:rect.y + slot.y};
    }

    render(state);
    return {
      element:root, render, setPose, slotAt, rectForSlot,
      setCover(style,title,offset) {
        root.dataset.bookStyle = style ?? 'atlas';
        root.toggleAttribute('data-book-high-strap',offset > 30);
        root.setAttribute('aria-label',title ?? labels.title);
        cover.setAttribute('aria-label',title ? labels.open+' · '+title : labels.open);
        if (coverTitle.textContent !== (title ?? '')) {
          heading.children[0].textContent=title ?? labels.title;
          heading.children[1].textContent=title ?? labels.short;
          controls.setAttribute('aria-label',title ?? labels.title);
          coverTitle.textContent=title??'';
        }
      },
      setWorldPose(point, yaw) {
        root.style.left = `${point.x}px`;
        root.style.top = `${point.y}px`;
        root.style.setProperty('--book-yaw',`${yaw}deg`);
      },
      tapSlot(index) {
        const local = state.visibleSlots.indexOf(index);
        if (Number.isInteger(index) && local >= 0) activate(local, false);
      },
      containsPoint:(x, y) => hit(state.open ? spreadMarkers : coverMarkers, x, y),
      focusCover:() => cover.focus({preventScroll:true}),
      focusOpen() {
        const target = dock.classList.contains('is-panel-collapsed') ? dock.querySelector('.dock-handle') : browse;
        target?.focus({preventScroll:true});
      },
      focusSlot(index) {
        if (Number.isInteger(index)) liveSlots[state.visibleSlots.indexOf(index)]?.slot.focus({preventScroll:true});
      },
    };
  }

  function placePrintBatch(entries, current, onPaint) {
    let remaining = entries.length;
    let timer;
    const ready = [];
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      if (!current()) { ready.length = 0; return; }
      let changed = false;
      for (const {entry, face, picture} of ready.splice(0)) {
        if (entry.face !== face || entry.art.firstChild) continue;
        picture.classList.add('collection-book-image');
        picture.setAttribute('aria-hidden','true');
        entry.art.append(picture);
        changed = true;
      }
      if (changed) onPaint();
    }
    for (const entry of entries) {
      const face = entry.face;
      const received = picture => {
        if (!current()) return;
        if (picture) ready.push({entry, face, picture});
        if (!--remaining) flush();
        else if (ready.length && timer === undefined) timer = setTimeout(flush, 180);
      };
      if (face.canvas) received(face.canvas);
      else face.ready.then(received, () => received(undefined));
    }
  }

  window.NomadCollectionBook = {mount,labelsFor};
  window.NomadCollectionActions = {mount:mountActions};
})();
