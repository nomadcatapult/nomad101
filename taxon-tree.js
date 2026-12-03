'use strict';

(() => {
  const columns = {
    order: {x: 24, width: 166, height: 64, label: 'Порядок'},
    family: {x: 256, width: 178, height: 64, label: 'Семейство'},
    genus: {x: 495, width: 174, height: 64, label: 'Род'},
    species: {x: 736, width: 160, height: 256, label: 'Вид'},
  };
  const stageWidth = 1048;
  const top = 56;
  const bottom = 24;
  const orderStep = 78;
  const speciesStep = columns.species.height + 26;
  const maximumZoom = 1.55;
  const plural = new Intl.PluralRules('ru');
  const speciesNouns = {one: 'вид', few: 'вида', many: 'видов'};
  const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const nodeKey = (rank, ...lineage) => [rank, ...lineage].join(' / ');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
  const countText = count => `${count} ${speciesNouns[plural.select(count)]}`;
  const compareName = (left, right) => left.localeCompare(right, 'en');
  const mapHint = 'Перетаскивай карточки и меняй масштаб.';

  function groupByRank(entries, rank) {
    const groups = new Map();
    for (const entry of entries) {
      const name = entry.taxon[rank];
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(entry);
    }
    return [...groups].sort(([left], [right]) => compareName(left, right));
  }

  function layout(orders, active, selected, offsets) {
    const ordersHeight = (orders.length - 1) * orderStep + columns.order.height;
    const speciesHeight = (active.entries.length - 1) * speciesStep + columns.species.height;
    const height = top + Math.max(ordersHeight, speciesHeight, 380) + bottom;
    const orderNodes = orders.map((order, index) => ({
      rank: 'order', ...order, key: nodeKey('order', order.name), y: top + index * orderStep + columns.order.height / 2,
      onPath: order === active,
    }));
    const parent = orderNodes.find(order => order.name === active.name);
    const offset = Math.max(top, Math.min(parent.y - columns.species.height / 2, height - bottom - speciesHeight));
    const branches = [];
    const edges = [];
    let leafIndex = 0;

    for (const [familyName, familyEntries] of groupByRank(active.entries, 'family')) {
      const family = {rank: 'family', key: nodeKey('family', active.name, familyName), name: familyName,
        entries: familyEntries, onPath: familyEntries.some(({article}) => article.id === selected)};
      const genera = groupByRank(familyEntries, 'genus').map(([name, entries]) => {
        const genus = {rank: 'genus', key: nodeKey('genus', active.name, familyName, name), name, entries,
          onPath: entries.some(({article}) => article.id === selected)};
        const leaves = entries.slice().sort((left, right) => compareName(left.taxon.species, right.taxon.species)).map(entry => ({
          rank: 'species', ...entry, key: nodeKey('species', entry.article.id), y: offset + leafIndex++ * speciesStep + columns.species.height / 2,
          onPath: entry.article.id === selected,
        }));
        genus.y = leaves[0].y;
        edges.push(...leaves.map(leaf => [genus, leaf]));
        return {genus, leaves};
      });
      family.y = genera[0].genus.y;
      edges.push([parent, family], ...genera.map(({genus}) => [family, genus]));
      branches.push(family, ...genera.flatMap(({genus, leaves}) => [genus, ...leaves]));
    }
    const nodes = new Map();
    for (const node of [...orderNodes, ...branches]) {
      const column = columns[node.rank];
      const offset = offsets.get(node.key);
      node.origin = {x: column.x, y: node.y};
      node.x = Math.max(12, column.x + (offset?.x ?? 0));
      node.y = Math.max(top + column.height / 2, node.y + (offset?.y ?? 0));
      nodes.set(node.key, node);
    }
    return {height, orderNodes, branches, edges, nodes};
  }

  function edgePath([source, target]) {
    const from = columns[source.rank];
    const to = columns[target.rank];
    const rightward = target.x + to.width / 2 >= source.x + from.width / 2;
    const start = source.x + (rightward ? from.width : 0);
    const end = target.x + (rightward ? 0 : to.width);
    const middle = (start + end) / 2;
    return `M ${start} ${source.y} C ${middle} ${source.y} ${middle} ${target.y} ${end} ${target.y}`;
  }

  function edgeMarkup(edge) {
    const [source, target] = edge;
    return `<path${target.onPath ? ' class="is-path"' : ''} data-edge="${source.rank}-${target.rank}" d="${edgePath(edge)}"/>`;
  }

  function nodeMarkup(node, {primary, progress}) {
    const {rank, y} = node;
    const {width, height, label} = columns[rank];
    const position = `data-taxon-node="${escape(node.key)}" style="left:${node.x}px;top:${y - height / 2}px;width:${width}px;height:${height}px"`;
    if (rank === 'species') {
      const {article} = node;
      const status = progress(article.id);
      const card = window.NomadCollection.cardLink(article, primary(article), status, {
        id: 'taxon-' + article.id, current: node.onPath, href: '#taxonomy/' + article.id,
      });
      return `<div class="taxon-node taxon-species deck-item" data-rank="species" data-kind="resource" data-knowledge="${escape(status)}" ${position}>${card}</div>`;
    }
    const text = `<span class="taxon-band"><span class="taxon-rank">${label}</span><span class="taxon-count">${countText(node.entries.length)}</span></span>
      <strong class="taxon-name" lang="la">${escape(node.name)}</strong>`;
    const attributes = `class="taxon-node taxon-flag" data-rank="${rank}" data-active="${node.onPath}" ${position}`;
    return rank === 'order'
      ? `<button type="button" data-taxon-order="${escape(node.name)}" aria-expanded="${node.onPath}" aria-controls="taxon-branches" ${attributes}>${text}</button>`
      : `<div ${attributes}>${text}</div>`;
  }

  function stageMarkup(graph, options) {
    const headings = Object.entries(columns).map(([rank, column]) =>
      `<div class="taxon-column" data-rank="${rank}" aria-hidden="true" style="left:${column.x}px;width:${column.width}px">${column.label}</div>`).join('');
    return `${headings}<svg class="taxon-edges" aria-hidden="true" width="${stageWidth}" height="${graph.height}" viewBox="0 0 ${stageWidth} ${graph.height}">
      ${graph.edges.map(edgeMarkup).join('')}</svg>
      ${graph.orderNodes.map(node => nodeMarkup(node, options)).join('')}
      <div class="taxon-branches" id="taxon-branches">${graph.branches.map(node => nodeMarkup(node, options)).join('')}</div>
      ${sheetMarkup(graph, options)}`;
  }

  function sheetMarkup(graph, {primary, selected}) {
    const node = graph.nodes.get(nodeKey('species', selected));
    if (!node) return '';
    const title = primary(node.article);
    return `<section class="taxon-sheet" aria-label="Статья о растении" hidden>
      <header class="taxon-sheet-header">
        <b class="taxon-sheet-title" lang="${escape(title.code)}">${escape(title.name)}</b>
        <div class="taxon-sheet-actions"><a href="#${escape(selected)}">Читать отдельно</a><a class="taxon-sheet-close" href="#taxonomy" aria-label="Закрыть статью">×</a></div>
      </header>
      <div class="taxon-sheet-body" data-taxon-details tabindex="0" aria-label="Текст статьи"></div>
    </section>`;
  }

  function bindDrag(viewport, stage, nodeAt, moveNode) {
    let origin;
    let suppressClick = false;
    viewport.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || event.target.closest('.taxon-sheet')) return;
      const card = event.target.closest('[data-taxon-node]');
      const node = card && nodeAt(card.dataset.taxonNode);
      if (!node && (event.pointerType !== 'mouse' || event.target.closest('button, a'))) return;
      if (!stage.contains(event.target) && event.target !== viewport) return;
      const frame = viewport.getBoundingClientRect();
      if (event.clientX >= frame.left + viewport.clientWidth || event.clientY >= frame.top + viewport.clientHeight) return;
      suppressClick = false;
      origin = {id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop,
        card, node, nodeX: node?.x, nodeY: node?.y, dragging: false};
    });
    viewport.addEventListener('pointermove', event => {
      if (origin?.id !== event.pointerId) return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      if (!origin.dragging && Math.hypot(dx, dy) < 6) return;
      if (!origin.dragging) {
        origin.dragging = true;
        suppressClick = true;
        viewport.setPointerCapture(event.pointerId);
        viewport.classList.add('is-dragging');
        origin.card?.classList.add('is-moving');
      }
      event.preventDefault();
      if (origin.node) moveNode(origin, dx, dy);
      else {
        viewport.scrollLeft = origin.left - dx;
        viewport.scrollTop = origin.top - dy;
      }
    });
    const finish = event => {
      if (origin?.id !== event.pointerId) return;
      origin.card?.classList.remove('is-moving');
      origin = undefined;
      viewport.classList.remove('is-dragging');
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) viewport.addEventListener(type, finish);
    viewport.addEventListener('pointerleave', event => { if (!origin?.dragging) finish(event); });
    viewport.addEventListener('click', event => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    viewport.addEventListener('dragstart', event => {
      if (event.target.closest('[data-taxon-node]')) event.preventDefault();
    });
  }

  function create(articles, taxonomyOf) {
    const entries = [];
    for (const article of articles) {
      if (article.type !== 'resource' || !validId.test(article.id)) continue;
      const taxon = taxonomyOf(article);
      if (taxon?.species && taxon.order && taxon.family && taxon.genus) entries.push({article, taxon});
    }

    const orders = groupByRank(entries, 'order').map(([name, members]) => ({name, entries: members}));
    const featured = orders.find(order => order.name === 'Poales')
      ?? orders.reduce((largest, order) => !largest || order.entries.length > largest.entries.length ? order : largest, null);
    if (featured) orders.unshift(...orders.splice(orders.indexOf(featured), 1));
    const available = new Map(orders.map(order => [order.name, order]));
    const speciesOrders = new Map(entries.map(({article, taxon}) => [article.id, available.get(taxon.order)]));
    const offsets = new Map();
    let active = featured;
    let observer;
    let returnCamera;
    const orderFor = selected => speciesOrders.get(selected) ?? active;
    function hint(order, selected) {
      const taxon = order.entries.find(({article}) => article.id === selected)?.taxon;
      return taxon ? [taxon.order, taxon.family, taxon.genus].join(' → ') : mapHint;
    }

    function markup(options) {
      const {selected} = options;
      const selectedOrder = orderFor(selected);
      const graph = layout(orders, selectedOrder, selected, offsets);
      return `<section class="taxon-canvas taxon-tree deck-skin" aria-label="Таксономическое дерево">
        <div class="taxon-toolbar">
          <p class="taxon-map-hint" id="taxon-map-hint">${escape(hint(selectedOrder, selected))}</p>
          <div class="taxon-tools" role="group" aria-label="Масштаб карты">
            <button class="taxon-zoom" type="button" data-taxon-zoom="out" aria-label="Уменьшить">−</button>
            <span class="taxon-scale" data-taxon-scale>100%</span>
            <button class="taxon-zoom" type="button" data-taxon-zoom="in" aria-label="Увеличить">+</button>
            <button class="taxon-fit" type="button" data-taxon-zoom="fit">Обзор</button>
            <button class="taxon-reset" type="button" data-taxon-reset>Сбросить позиции</button>
          </div>
        </div>
        <div class="taxon-viewport" id="taxon-viewport" role="region" aria-label="Карта растений" aria-describedby="taxon-map-hint" tabindex="0">
          <div class="taxon-space" style="width:${stageWidth}px;height:${graph.height}px">
            <div class="taxon-stage" style="width:${stageWidth}px;height:${graph.height}px">${stageMarkup(graph, options)}</div>
          </div>
        </div>
      </section>`;
    }

    function bind(container, options) {
      const {selected, details} = options;
      const canvas = container.querySelector('.taxon-canvas');
      const viewport = canvas.querySelector('.taxon-viewport');
      const space = canvas.querySelector('.taxon-space');
      const stage = canvas.querySelector('.taxon-stage');
      const description = canvas.querySelector('.taxon-map-hint');
      const tools = canvas.querySelector('.taxon-tools');
      const scale = tools.querySelector('[data-taxon-scale]');
      const out = tools.querySelector('[data-taxon-zoom="out"]');
      const plus = tools.querySelector('[data-taxon-zoom="in"]');
      const reset = tools.querySelector('[data-taxon-reset]');
      active = orderFor(selected);
      let graph = layout(orders, active, selected, offsets);
      let width = stageWidth;
      let height = graph.height;
      const compact = () => viewport.clientWidth < 735;
      const fitWidth = () => Math.min(1, viewport.clientWidth / stageWidth);
      const overview = () => Math.min(1, viewport.clientWidth / width, viewport.clientHeight / height);
      const branchCamera = returnCamera?.order === active.name ? returnCamera : null;
      const previousCamera = !selected ? branchCamera : null;
      const enteringCamera = selected ? branchCamera : null;
      if (!selected) returnCamera = null;
      let zoom = selected ? 1 : previousCamera?.zoom ?? Math.max(.8, fitWidth());
      const sheet = stage.querySelector('.taxon-sheet');
      if (sheet) sheet.hidden = false;

      function applyZoom() {
        stage.style.transform = `scale(${zoom})`;
        space.style.width = `${width * zoom}px`;
        space.style.height = `${height * zoom}px`;
        scale.textContent = `${Math.round(zoom * 100)}%`;
        out.disabled = zoom <= Math.min(.65, overview()) + .001;
        plus.disabled = zoom >= maximumZoom - .001;
        reset.disabled = offsets.size === 0;
      }

      function syncScene() {
        let treeWidth = stageWidth;
        let treeHeight = graph.height;
        for (const node of graph.nodes.values()) {
          const column = columns[node.rank];
          treeWidth = Math.max(treeWidth, node.x + column.width + bottom);
          treeHeight = Math.max(treeHeight, node.y + column.height / 2 + bottom);
        }
        const drawing = stage.querySelector('.taxon-edges');
        drawing.setAttribute('width', treeWidth);
        drawing.setAttribute('height', treeHeight);
        drawing.setAttribute('viewBox', `0 0 ${treeWidth} ${treeHeight}`);
        stage.style.setProperty('--taxon-print-width', `${treeWidth}px`);
        stage.style.setProperty('--taxon-print-height', `${treeHeight}px`);
        stage.style.setProperty('--taxon-print-zoom', Math.min(.64, 680 / treeWidth, 870 / treeHeight));

        width = treeWidth;
        height = treeHeight;
        const node = graph.nodes.get(nodeKey('species', selected));
        if (sheet && node) {
          const small = compact();
          const card = columns.species;
          const sheetWidth = small ? Math.max(246, Math.min(440, viewport.clientWidth - 24))
            : Math.min(590, viewport.clientWidth - card.width - 58);
          const x = small ? Math.max(12, node.x + (card.width - sheetWidth) / 2) : node.x + card.width + 34;
          const y = node.y + (small ? card.height / 2 + 20 : -card.height / 2);
          sheet.classList.toggle('is-below', small);
          sheet.style.width = `${sheetWidth}px`;
          sheet.style.left = `${x}px`;
          sheet.style.top = `${y}px`;
          width = Math.max(width, x + sheetWidth + bottom);
          height = Math.max(height, y + sheet.offsetHeight + bottom);
        }
        stage.style.width = `${width}px`;
        stage.style.height = `${height}px`;
        applyZoom();
      }

      function focusSelection(behavior = 'instant') {
        const node = graph.nodes.get(nodeKey('species', selected));
        if (!sheet || !node) return;
        const card = columns.species;
        const left = Math.min(node.x, sheet.offsetLeft);
        const right = Math.max(node.x + card.width, sheet.offsetLeft + sheet.offsetWidth);
        viewport.scrollTo({left: (left + right) * zoom / 2 - viewport.clientWidth / 2,
          top: (node.y - card.height / 2 - 12) * zoom, behavior});
      }

      function focusZoom(next, x, y) {
        if (next === zoom) return;
        const anchorX = (viewport.scrollLeft + x) / zoom;
        const anchorY = (viewport.scrollTop + y) / zoom;
        zoom = next;
        applyZoom();
        viewport.scrollLeft = anchorX * zoom - x;
        viewport.scrollTop = anchorY * zoom - y;
      }

      function redraw() {
        graph = layout(orders, active, selected, offsets);
        stage.innerHTML = stageMarkup(graph, options);
        const newSheet = stage.querySelector('.taxon-sheet');
        if (sheet && newSheet) newSheet.replaceWith(sheet);
        window.NomadCollection.layoutTitles(stage);
        syncScene();
      }

      function moveNode({card, node, left, top: scrollTop, nodeX, nodeY}, dx, dy) {
        const column = columns[node.rank];
        node.x = Math.max(12, Math.round(nodeX + (dx + viewport.scrollLeft - left) / zoom));
        node.y = Math.max(top + column.height / 2, Math.round(nodeY + (dy + viewport.scrollTop - scrollTop) / zoom));
        offsets.set(node.key, {x: node.x - node.origin.x, y: node.y - node.origin.y});
        card.style.left = `${node.x}px`;
        card.style.top = `${node.y - column.height / 2}px`;
        stage.querySelectorAll('.taxon-edges path').forEach((path, index) => {
          const edge = graph.edges[index];
          if (edge.includes(node)) path.setAttribute('d', edgePath(edge));
        });
        syncScene();
      }

      const clampZoom = value => Math.min(maximumZoom, Math.max(Math.min(.65, overview()), value));
      const saveCamera = () => ({order: active.name, left: viewport.scrollLeft, top: viewport.scrollTop, zoom});
      syncScene();
      window.NomadCollection.layoutTitles(stage);
      const startingCamera = previousCamera ?? enteringCamera;
      if (startingCamera) viewport.scrollTo(startingCamera.left * zoom / startingCamera.zoom, startingCamera.top * zoom / startingCamera.zoom);
      else focusSelection();
      if (sheet) {
        let moved = false;
        const rememberMotion = () => { moved = true; };
        const signals = ['pointerdown', 'wheel', 'keydown'];
        signals.forEach(type => canvas.addEventListener(type, rememberMotion, true));
        const settle = () => {
          signals.forEach(type => canvas.removeEventListener(type, rememberMotion, true));
          if (!viewport.isConnected) return;
          syncScene();
          if (!moved) {
            const smooth = enteringCamera && !compact() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
            focusSelection(smooth ? 'smooth' : 'instant');
          }
          sheet.classList.add('is-unfolded');
        };
        Promise.resolve(details?.(sheet.querySelector('[data-taxon-details]'), selected)).then(settle, settle);
      }
      observer?.disconnect();
      if ('ResizeObserver' in window) {
        let wasCompact = compact();
        const resize = new ResizeObserver(() => {
          if (!viewport.isConnected) {
            resize.disconnect();
            return;
          }
          const changedPlacement = wasCompact !== compact();
          wasCompact = compact();
          syncScene();
          if (changedPlacement) focusSelection();
        });
        resize.observe(viewport);
        if (sheet) resize.observe(sheet);
        observer = resize;
      }

      viewport.addEventListener('wheel', event => {
        if (event.shiftKey || (!event.ctrlKey && (event.target.closest('.taxon-sheet') || Math.abs(event.deltaX) > Math.abs(event.deltaY)))) return;
        const frame = viewport.getBoundingClientRect();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
        if (!delta) return;
        event.preventDefault();
        focusZoom(clampZoom(zoom * Math.exp(-delta * .002)), event.clientX - frame.left, event.clientY - frame.top);
      }, {passive: false});

      if (sheet) viewport.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        returnCamera ??= saveCamera();
        location.hash = 'taxonomy';
      });

      tools.addEventListener('click', event => {
        if (event.target.closest('[data-taxon-reset]')) {
          offsets.clear();
          redraw();
          focusSelection();
          return;
        }
        const command = event.target.closest('[data-taxon-zoom]')?.dataset.taxonZoom;
        if (!command) return;
        if (command === 'fit') {
          zoom = overview();
          applyZoom();
          viewport.scrollTo(0, 0);
        } else {
          const ratio = command === 'in' ? 1.2 : 1 / 1.2;
          focusZoom(clampZoom(zoom * ratio), viewport.clientWidth / 2, viewport.clientHeight / 2);
        }
      });

      stage.addEventListener('click', event => {
        if (event.target.closest('.taxon-sheet-close')) returnCamera ??= saveCamera();
        if (!selected && event.target.closest('.taxon-species .deck-card')) returnCamera = saveCamera();
        const button = event.target.closest('[data-taxon-order]');
        const order = button && available.get(button.dataset.taxonOrder);
        if (!order || order === active) return;
        active = order;
        if (selected) {
          returnCamera = null;
          location.hash = 'taxonomy';
          return;
        }
        const restoreFocus = button === document.activeElement || event.detail === 0;
        const previousScroll = {left: viewport.scrollLeft, top: viewport.scrollTop};
        description.textContent = hint(active, selected);
        redraw();
        viewport.scrollLeft = previousScroll.left;
        viewport.scrollTop = previousScroll.top;
        const current = stage.querySelector('[data-taxon-order][aria-expanded="true"]');
        if (restoreFocus) current.focus({preventScroll: true});
      });
      bindDrag(viewport, stage, key => graph.nodes.get(key), moveNode);
    }

    return {size: entries.length, contains: id => speciesOrders.has(id), markup, bind};
  }

  window.NomadTaxonTree = {create};
})();
