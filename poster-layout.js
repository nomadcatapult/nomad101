'use strict';

(() => {
  const paper = '#faf3e4';
  const ink = '#213b31';
  const muted = '#52665b';
  const rule = '#cfc6b2';
  const forest = '#174d42';
  const serif = 'Georgia, serif';
  const sans = 'Segoe UI, sans-serif';
  const sentences = new Intl.Segmenter('ru', {granularity:'sentence'});

  function textBlock(ctx, value, width, { size, leading, face = sans, weight = 400, color = ink }) {
    const font = `${weight} ${size}px ${face}`;
    ctx.font = font;
    const lines = [];
    let line = '';
    for (const word of String(value ?? '').trim().split(/\s+/u)) {
      if (!word) continue;
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      // Keep a long unbroken name inside the column as well as ordinary prose.
      for (const letter of word) {
        if (line && ctx.measureText(line + letter).width > width) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
    if (line) lines.push(line);
    return { lines, font, color, leading, height: lines.length * leading };
  }

  function write(ctx, block, x, y) {
    ctx.font = block.font;
    ctx.fillStyle = block.color;
    block.lines.forEach((line, index) => ctx.fillText(line, x, y + index * block.leading));
  }

  function stroke(ctx, x1, y1, x2, y2, color = rule) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function capitalize(text) {
    return text ? text[0].toLocaleUpperCase('ru') + text.slice(1) : '';
  }

  function digest(text, targetLength) {
    let excerpt = '';
    for (const {segment} of sentences.segment(text)) {
      if (excerpt && excerpt.length + segment.length > targetLength) break;
      excerpt += segment;
    }
    return excerpt.trim();
  }

  function editorial(article) {
    const language = window.NomadArticleLanguage;
    const label = (key, ru) => language?.ui(key) ?? ru;
    if (article.type === 'animal') {
      const [identification,topic,context] = article.features;
      return {
        accent:'#754d56',
        section:identification.label,
        facts:[identification,topic].map(({label,body}) => ({label,body:digest(body,120)})),
        context:{label:context.label,body:digest(context.body,155)},
        caption:window.NomadLocale.t('reader.previewArt'),
      };
    }
    if (article.atomicNumber) {
      const edition = window.NOMAD_ARTICLE_LANGUAGES?.extras?.[article.id]?.overview?.[language?.contentLanguage?.(article) ?? 'ru'];
      if (edition?.topics?.length && edition.facts?.length) {
        return {
          accent:'#734a3e',
          summary:edition.full ?? edition.summary,
          section:label('overview','Обзор'),
          facts:edition.facts.map(body => ({label:'',body})),
          context:{label:'',body:''},
          caption:article.imageAlt,
        };
      }
      const {title, paragraphs} = article.levels[0].sections[0];
      return {
        accent:'#734a3e',
        section:title,
        facts:[{label:'',body:paragraphs[0]}],
        context:{label:'',body:''},
        caption:article.imageAlt,
      };
    }
    if (article.type === 'substance') {
      const structure = article.levels[2].sections;
      const food = article.levels[0].sections[1];
      return {
        accent: '#734a3e',
        section: structure[0].title,
        facts: structure.map(({title, paragraphs}) => ({label:title, body:digest(paragraphs[0],140)})),
        context: {label:food.title, body:food.paragraphs[0]},
        caption: label('schemeCaption','Учебная схема · срез решётки NaCl'),
        caution: label('latticeCaution','Модель показывает конечный фрагмент кристалла. Часть соседей у его границ находится за пределами модели.'),
      };
    }
    if (article.type !== 'technology') {
      const coconut = article.id === 'coconut';
      return {
        accent: article.type==='bird'?'#765036':'#306556',
        section: label('identify','Как узнать'),
        facts: coconut ? article.features : article.features.map(({label,body}) => ({label,body:digest(body,115)})),
        context: { label: article.type==='bird'?label('birdRange','Где встречается'):label('plantRange','Где растёт'), body: coconut?article.habitat:digest(article.habitat,150) },
        caption: label('illustration','Учебная иллюстрация'),
        caution: coconut ? label('coconutCaution','Под кроной могут упасть тяжёлые плоды. Съедобность по рисунку не определяют.') : article.warning,
      };
    }
    return {
      accent: '#89502d',
      section: language?.extra('sea-salt')?.reader.stages ?? 'Как получают соль',
      facts: article.principle,
      context: { label: label('stages','Этапы'), body: article.steps?.at(-2)?.action },
      caption: label('illustration','Учебная иллюстрация'),
      caution: label('saltCaution','Фильтрация и испарение сами по себе не подтверждают пищевую безопасность соли.'),
    };
  }

  function prepare(ctx, input, copy, scale, factLimit) {
    const { canvas } = ctx;
    const portrait = canvas.height > canvas.width;
    const margin = 48;
    const width = canvas.width - 2 * margin;
    const gap = portrait ? 44 : 42;
    const defaultArtWidth = portrait ? 586 : 522;
    const artRatio = input.image.naturalWidth / input.image.naturalHeight;
    const artWidth = input.article.id === 'coconut' || input.article.type === 'technology'
      ? defaultArtWidth : Math.min(defaultArtWidth, (portrait ? 570 : 490) * artRatio);
    const columnWidth = width - artWidth - gap;
    const columnX = margin + artWidth + gap;
    const factColumnGap = 28;
    const factsData = copy.facts.slice(0, factLimit);
    const factWidth = portrait
      ? (width - (factsData.length - 1) * factColumnGap) / factsData.length
      : columnWidth;
    const block = (value, lineWidth, size, leading, style = {}) =>
      textBlock(ctx, value, lineWidth, { size: size * scale, leading: leading * scale, ...style });

    const title = block(input.primary.name, width, 66, 74, { face: serif, weight: 700 });
    const alternateNames = input.secondary.map(entry => `${entry.code.toUpperCase()} ${entry.name}`);
    const identifier = input.article.formula || input.article.scientific;
    if (identifier && !copy.summary?.startsWith(identifier + ' ')) alternateNames.push(identifier);
    const names = block(alternateNames.join('   ·   '), width, 22, 30, { color: muted });
    const titleY = 97;
    const namesY = titleY + title.height + 8;
    const headerEdge = namesY + names.height + 16;
    const top = headerEdge + 24;

    const artHeight = artWidth * input.image.naturalHeight / input.image.naturalWidth;
    const caption = block(copy.caption, artWidth, 20, 25, { color: muted, weight: 500 });
    const captionY = top + artHeight + 11;
    const artEnd = captionY + caption.height;
    const summary = block(copy.summary ?? input.article.summary, columnWidth, portrait ? 30 : 29, portrait ? 42 : 39, {
      face: serif,
      weight: 400,
    });
    const contextWidth = portrait ? columnWidth : artWidth;
    const contextHead = block(copy.context.label, contextWidth, 22, 28, { color: copy.accent, weight: 700 });
    const contextBody = block(copy.context.body, contextWidth, 23, 31, { color: muted });
    const contextY = (portrait ? top + summary.height : artEnd) + (portrait ? 37 : 27);
    const contextEnd = contextBody.height ? contextY + contextHead.height + 4 + contextBody.height : 0;

    const section = block(copy.section, portrait ? width : columnWidth, 30, 36, { face: serif, weight: 700 });
    const sectionY = portrait ? Math.max(artEnd, contextEnd, top + summary.height) + 35 : top + summary.height + 32;
    const factY = sectionY + section.height + 11;
    const facts = factsData.map(({ label, body }) => ({
      label: block(label, factWidth, 22, 28, { color: copy.accent, weight: 700 }),
      body: block(capitalize(body), factWidth, 24, 31),
    }));
    const factsHeight = facts.map(fact => fact.label.height + 3 + fact.body.height);
    const factsEnd = portrait ? factY + Math.max(0, ...factsHeight)
      : factY + factsHeight.reduce((total, height) => total + height, 0) + 15 * (facts.length - 1);

    const caution = block(copy.caution, width - 112, 22, 29, { color: '#fff6df' });
    const footerTop = caution.lines.length
      ? canvas.height - Math.max(73, caution.height + 36)
      : canvas.height - 24;

    return {
      portrait, margin, artWidth, columnWidth, columnX, factWidth, factColumnGap,
      title, titleY, names, namesY, headerEdge, top, artHeight, caption, captionY, artEnd,
      summary, contextHead, contextBody, contextY, contextEnd, section, sectionY, factY,
      facts, factsHeight, factsEnd, caution, footerTop,
      fits: Math.max(artEnd, contextEnd, factsEnd) <= footerTop - 23,
    };
  }

  function paint(ctx, input, layout, copy) {
    const { canvas } = ctx;
    const {
      portrait, margin, artWidth, columnWidth, columnX, factWidth, factColumnGap,
      title, titleY, names, namesY, headerEdge, top, artHeight, caption, captionY,
      summary, contextHead, contextBody, contextY, contextEnd, section, sectionY, factY,
      facts, factsHeight, factsEnd, caution, footerTop,
    } = layout;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = forest;
    ctx.font = `800 28px ${sans}`;
    ctx.fillText('NOMAD101', margin, 29);
    ctx.textAlign = 'right';
    ctx.font = `700 18px ${sans}`;
    ctx.fillStyle = copy.accent;
    ctx.fillText(input.category, canvas.width - margin, 37);
    ctx.textAlign = 'left';
    stroke(ctx, margin, 75.5, canvas.width - margin, 75.5, copy.accent);

    write(ctx, title, margin, titleY);
    write(ctx, names, margin, namesY);
    stroke(ctx, margin, headerEdge, canvas.width - margin, headerEdge);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(input.image, margin, top, artWidth, artHeight);
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.strokeRect(margin + 0.5, top + 0.5, artWidth - 1, artHeight - 1);
    write(ctx, caption, margin, captionY);

    const columnRule = (margin + artWidth + columnX) / 2;
    const columnBottom = portrait ? Math.max(contextEnd, top + summary.height) : factsEnd;
    stroke(ctx, columnRule, top, columnRule, columnBottom);
    write(ctx, summary, columnX, top - 3);
    if (contextBody.height) {
      const x = portrait ? columnX : margin;
      const w = portrait ? columnWidth : artWidth;
      stroke(ctx, x, contextY - 10, x + w, contextY - 10);
      write(ctx, contextHead, x, contextY);
      write(ctx, contextBody, x, contextY + contextHead.height + 4);
    }

    const sectionX = portrait ? margin : columnX;
    stroke(ctx, sectionX, sectionY - 13, canvas.width - margin, sectionY - 13, copy.accent);
    write(ctx, section, sectionX, sectionY);
    let factTop = factY;
    for (const [index, fact] of facts.entries()) {
      const x = portrait ? margin + index * (factWidth + factColumnGap) : columnX;
      if (index > 0) {
        if (portrait) stroke(ctx, x - factColumnGap / 2, factY, x - factColumnGap / 2, factsEnd);
        else stroke(ctx, x, factTop - 7, x + factWidth, factTop - 7);
      }
      write(ctx, fact.label, x, factTop);
      write(ctx, fact.body, x, factTop + fact.label.height + 3);
      if (!portrait) factTop += factsHeight[index] + 15;
    }

    if (caution.lines.length) {
    ctx.fillStyle = forest;
    ctx.fillRect(0, footerTop, canvas.width, canvas.height - footerTop);
    const footerY = footerTop + (canvas.height - footerTop - caution.height) / 2;
    ctx.font = `800 18px ${sans}`;
    ctx.fillStyle = '#f2cb91';
    ctx.fillText((window.NomadArticleLanguage?.ui('warning') ?? 'Важно').toLocaleUpperCase(window.NomadArticleLanguage?.primary()), margin, footerY + 3);
    write(ctx, caution, margin + 112, footerY);
    }
  }

  function draw(ctx, input) {
    const copy = editorial(input.article);
    copy.caution = String(copy.caution ?? input.article.warning ?? '').trim();
    const factCount = Math.min(copy.facts.length, 3);
    const portrait = ctx.canvas.height > ctx.canvas.width;
    ctx.save();
    try {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const preferred = prepare(ctx, input, copy, 1, factCount);
      const reduced = preferred.fits ? preferred : prepare(ctx, input, copy, 0.91, factCount);
      const compact = reduced.fits ? reduced : prepare(ctx, input, copy, 0.84, factCount);
      const canMoveFact = !compact.fits && !portrait && factCount > 2;
      const layout = canMoveFact ? prepare(ctx, input, copy, 0.84, 2) : compact;
      if (!layout.fits) throw new RangeError('Текст не помещается на карточке.');
      paint(ctx, input, layout, copy);
      return { suggestedFormat: canMoveFact ? 'portrait' : null };
    } finally {
      ctx.restore();
    }
  }

  window.NomadPoster = { draw };
})();
