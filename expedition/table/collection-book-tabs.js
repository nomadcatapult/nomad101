(() => {
  'use strict';
  const layout = globalThis.NomadCollectionBookLayout;
  const svgNS = 'http://www.w3.org/2000/svg';
  const meshTabs = new Map();
  const desktopPrint = matchMedia('(min-width: 661px) and (pointer: fine)');
  let sections = new Map(), currentId, currentLocale = 'ru';
  const languageCopy = {
    ru: {sections:'Разделы журнала', one:'карточка', few:'карточки', other:'карточек'},
    en: {sections:'Journal sections', one:'card', other:'cards'},
    id: {sections:'Bagian jurnal', other:'kartu'},
    es: {sections:'Secciones del diario', one:'tarjeta', other:'tarjetas'},
  };
  function updateMesh(spec, node) {
    const section = sections.get(spec.id);
    node.visible = Boolean(section);
    if (section) node.userData.setStickerState({
      active: spec.id === currentId, label: section.label,
      language: currentLocale, compact: !desktopPrint.matches,
    });
  }
  function bindMesh(spec, node) {
    // A renderer restored after context loss can replace its old collection.
    meshTabs.set(spec.id, {spec, ref:new WeakRef(node)});
    updateMesh(spec, node);
  }
  function syncMeshes() {
    for (const {spec, ref} of meshTabs.values()) {
      const node = ref.deref();
      if (node) updateMesh(spec, node);
    }
  }
  function element(tag, className) {
    const result = document.createElement(tag);
    result.className = className;
    return result;
  }
  function mount({root, spread, rect, language, onCategory}) {
    const [left, top, right] = layout.pageExtent;
    const unit = rect.width / (right - left);
    const px = mm => mm * unit + 'px';
    const holder = element('div', 'collection-book-index');
    const heading = element('div', 'collection-book-folio-heading');
    const title = element('span', 'collection-book-folio-title');
    heading.append(title);
    const count = element('div', 'collection-book-folio-count');
    const rule = element('i', 'collection-book-folio-rule');
    rule.setAttribute('aria-hidden', 'true');
    holder.setAttribute('role', 'group');
    root.style.setProperty('--book-mm', unit + 'px');
    spread.append(holder, heading, count, rule);
    const measure = document.createElement('canvas').getContext('2d');
    const ordered = [];
    for (const spec of layout.indexTabs) {
      const button = element('button', 'collection-book-index-tab');
      button.type = 'button';
      button.dataset.bookCategory = spec.id;
      button.dataset.boardInteractive = '';
      button.dataset.edge = spec.edge;
      button.style.setProperty('--tab-width', px(spec.width));
      button.style.left = px(spec.x - left);
      button.style.top = px(spec.y - top);
      const paper = element('i', 'collection-book-index-paper');
      paper.setAttribute('aria-hidden', 'true');
      const tape = element('i', 'collection-book-index-tape');
      tape.setAttribute('aria-hidden', 'true');
      const ink = document.createElementNS(svgNS, 'svg');
      ink.classList.add('collection-book-index-ink');
      ink.setAttribute('aria-hidden', 'true');
      const text = document.createElementNS(svgNS, 'text');
      text.setAttribute('text-anchor', 'start');
      ink.append(text);
      button.append(paper, tape, ink);
      button.addEventListener('click', () => onCategory?.(spec.id));
      button.addEventListener('keydown', event => {
        const available = ordered.filter(item => !item.button.hidden);
        const i = available.findIndex(item => item.button === button);
        const next = {ArrowRight:(i + 1) % available.length, ArrowDown:(i + 1) % available.length,
          ArrowLeft:(i + available.length - 1) % available.length, ArrowUp:(i + available.length - 1) % available.length,
          Home:0, End:available.length - 1}[event.key];
        if (next === undefined || !available[next]) return;
        event.preventDefault();
        event.stopPropagation();
        available[next].button.focus({preventScroll:true});
        onCategory?.(available[next].spec.id);
      });
      holder.append(button);
      ordered.push({button, spec, text, ink});
    }
    function fitHeading() {
      measure.font = '650 100px Georgia, serif';
      const titleWidth = measure.measureText(title.textContent).width * .161;
      const titleRoom = (right - left) * .41 - 3;
      title.style.setProperty('--book-title-span', String(Math.min(1, titleRoom / Math.max(1, titleWidth))));
    }
    let lastNav, lastOpen, lastLocale;
    function refreshType() {
      if (lastNav) render(lastNav, lastOpen, true);
    }
    desktopPrint.addEventListener('change', refreshType);
    document.fonts?.ready.then(refreshType);
    function render(nav, open, force = false) {
      const locale = globalThis.NomadLocale?.current().primary || language || 'ru';
      if (!force && nav === lastNav && open === lastOpen && locale === lastLocale) return;
      lastNav = nav;
      lastOpen = open;
      lastLocale = locale;
      const visible = Boolean(open && nav);
      holder.hidden = heading.hidden = count.hidden = rule.hidden = !visible;
      const copy = languageCopy[locale] || languageCopy.ru;
      holder.setAttribute('aria-label', copy.sections);
      holder.lang = heading.lang = count.lang = locale;
      currentId = nav?.category;
      currentLocale = locale;
      sections = new Map(visible ? nav.categories.map(item => [item.id, item]) : []);
      syncMeshes();
      if (!visible) return;
      const number = new Intl.NumberFormat(locale);
      const plurals = new Intl.PluralRules(locale);
      const cards = n => number.format(n) + ' ' + (copy[plurals.select(n)] || copy.other);
      title.textContent = nav.title;
      count.textContent = cards(nav.count);
      for (const {button, spec, text, ink} of ordered) {
        const category = nav.categories.find(item => item.id === spec.id);
        button.hidden = !category;
        if (!category) continue;
        const active = category.id === nav.category;
        const profile = layout.stickerProfile(spec, active, {
          label: category.label, language: locale, compact: !desktopPrint.matches,
        });
        const seat = active ? profile.inset : 0;
        const length = profile.reach + seat;
        const topEdge = spec.edge === 'top';
        const w = topEdge ? profile.width : length, h = topEdge ? length : profile.width;
        button.style.setProperty('--tab-paper', profile.color);
        button.style.setProperty('--color-inset', px(seat));
        button.style.setProperty('--color-length', px(length));
        button.style.setProperty('--color-width', px(profile.width));
        if (profile.glue) {
          button.style.setProperty('--tape-width', px(profile.glue.width));
          button.style.setProperty('--tape-length', px(profile.glue.inset + profile.glue.reach));
          button.style.setProperty('--tape-inset', px(profile.glue.inset));
          button.style.setProperty('--tape-across', px(profile.glue.across));
        }
        ink.setAttribute('viewBox', `0 0 ${w} ${h}`);
        const type = profile.type;
        const hiddenInset = topEdge ? 0 : profile.inset - seat;
        text.setAttribute('x', String(type.x - hiddenInset));
        text.setAttribute('y', String(type.baseline));
        text.style.fontFamily = type.family;
        text.style.fontSize = type.size + 'px';
        text.style.fontWeight = String(type.weight);
        text.textContent = type.text;
        const label = type.text + ' · ' + cards(category.count);
        button.setAttribute('aria-label', label);
        button.title = label;
        button.setAttribute('aria-pressed', String(active));
        button.tabIndex = active ? 0 : -1;
      }
      fitHeading();
    }
    render(undefined, false);
    return {render};
  }
  globalThis.NomadCollectionBookTabs = Object.freeze({mount, bindMesh});
})();
