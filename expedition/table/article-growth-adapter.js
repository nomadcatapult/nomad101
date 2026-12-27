export const growthLocales = ['ru', 'en', 'id', 'es'];

const sodiumSectionIds = [
  ['shaker', 'table-salt'], ['elements', 'sources-of-salt'],
  ['formula-and-charges', 'layer-and-lattice'], ['ion-ratio', 'product-standard'], ['crystallography'],
];
const animalSectionIds = ['identification', 'habitat', 'regional-example'];
const maizeSectionIds = ['botany', 'observation', 'composition'];
const directions = ['right', 'down', 'right', 'left'];
const russianPonds = {
  ponds: 'Солнечные соляные пруды',
  pondsBody: 'В прудах рассол постепенно сгущается и соль осаждается. В Амеде используют грунт и деревянные лотки.',
};
const present = value => typeof value === 'string' && value.trim().length > 0;
const sourceLine = ({ label, body }) => `${/[.!?…:]$/u.test(label.trim()) ? label : `${label}.`} ${body}`;

function matchesRows(base, next, fields) {
  return Array.isArray(base) && Array.isArray(next) && next.length === base.length &&
    next.every(row => fields.every(field => present(row?.[field])));
}

function complete(base, copy) {
  if (!copy || ![copy.title, copy.summary].every(present)) return false;
  if (base.format==='atlas-levels-v1') return present(copy.habitat) && matchesRows(base.features,copy.features,['label','body']);
  if (base.id === 'nomad101') return matchesRows(base.topics,copy.topics,['label','body']);
  if (base.atomicNumber) {
    return present(copy.imageAlt) && copy.levels?.[0]?.sections?.[0]?.paragraphs?.every(present);
  }
  if (base.type === 'substance') {
    return present(copy.displayTitle) && copy.levels?.length === sodiumSectionIds.length && copy.levels.every((level, index) =>
      base.levels[index]?.level === index && (level.level === undefined || level.level === index) &&
      level.sections?.length === sodiumSectionIds[index].length && level.sections.every((section, slot) =>
        present(section.title) && section.paragraphs?.length === base.levels[index].sections[slot].paragraphs.length &&
        section.paragraphs.every(present)));
  }
  if (base.type === 'technology') {
    return [copy.region, copy.explanation, copy.warning].every(present) &&
      matchesRows(base.steps, copy.steps, ['title', 'action', 'why']) &&
      matchesRows(base.principle, copy.principle, ['label', 'body']) &&
      matchesRows(base.materials, copy.materials, ['label', 'body']);
  }
  return matchesRows(base.features, copy.features, ['label', 'body']) && (base.type === 'animal' ?
    copy.features.length === animalSectionIds.length :
    [copy.compare, copy.habitat, copy.region, copy.warning].every(present) &&
    matchesRows(base.uses, copy.uses, ['label', 'body']));
}

/** Read the existing level markup before it is mounted to avoid duplicating its facts. */
export function maizeFromReader(reader) {
  const beginner = reader.querySelector('.reader-summary')?.textContent.trim();
  const levels = [...reader.querySelectorAll('[data-depth-level]')].map(block => {
    const heading = block.querySelector('h2')?.cloneNode(true);
    heading?.querySelector('.plant-depth-label')?.remove();
    const nodes = [...block.querySelectorAll('h3,p,dt,dd,caption,tr')];
    const lines = nodes.map(node => {
      const cells = node.tagName === 'TR' && [...node.cells];
      return cells ? cells.map(cell => cell.textContent.trim()).join(' · ') : node.textContent.trim();
    });
    // Preserve the canonical text offsets for existing extracted sheets.
    // Structured data accompanies, rather than replaces, those saved ranges.
    const references=[...block.querySelectorAll('.plant-depth-sources a[href]')].map(a=>({label:a.textContent.trim(),url:a.href}));
    const table=block.querySelector('table');
    const overviewParagraphs=[];
    for(const [i,node] of nodes.entries()){
      if(node.closest('.reader-region')||!present(lines[i]))continue;
      if(node.tagName==='DD' && nodes[i-1]?.tagName==='DT' && overviewParagraphs.length){
        overviewParagraphs[overviewParagraphs.length-1]+=' — '+lines[i];
      }else overviewParagraphs.push(lines[i]);
    }
    return { title: heading?.textContent.trim(), paragraphs: lines.filter(present), references,
      overviewParagraphs,
      ...(table ? {table:{caption:table.caption?.textContent.trim(),rows:[...table.rows].map(row=>[...row.cells].map(c=>c.textContent.trim()))}}:{}) };
  });
  return { beginner, levels };
}

/** Plain print sections. Keep the live article reader for links, tables and 3D actions. */
export function articleGrowthSections(article, requestedLanguage = 'ru', { languageData, maizeForLocale } = {}) {
  const requestedLocale = String(requestedLanguage).toLowerCase().split(/[-_]/u)[0];
  const translated = growthLocales.includes(requestedLocale) && article.translations?.[requestedLocale];
  function suitable(copy, language) {
    if (!complete(article, copy)) return false;
    if (article.id === 'sea-salt' && language !== 'ru') {
      const reader = languageData?.extras?.[article.id]?.[language]?.reader;
      if (![reader?.ponds, reader?.pondsBody, reader?.stages].every(present)) return false;
    }
    if (article.id !== 'maize') return true;
    const depth = maizeForLocale?.(language);
    return present(depth?.beginner) && depth.levels?.length === maizeSectionIds.length && depth.levels.every(level =>
      present(level.title) && level.paragraphs?.length && level.paragraphs.every(present));
  }
  const locale = suitable(translated, requestedLocale) ? requestedLocale : 'ru';
  const copy = locale === 'ru' ? article : translated;
  if (!suitable(copy, locale)) return null;
  const label = name => {
    const title = languageData?.labels?.[name]?.[growthLocales.indexOf(locale)];
    if (!present(title)) throw new TypeError(`Incomplete headings: ${name}/${locale}`);
    return title;
  };
  const maize = article.id === 'maize' ? maizeForLocale(locale) : null;
  const coconut = article.id === 'coconut' ? languageData?.extras?.coconut?.overview?.[locale] : null;
  const overview = {
    id: 'overview', kind: 'overview', stage: 0, directionHint: 'root', artwork: Boolean(article.images?.[0]),
    title: copy.displayTitle || coconut?.heading || copy.title,
    paragraphs: [maize?.beginner || coconut?.summary || copy.summary, ...(article.atomicNumber ? copy.levels[0].sections[0].paragraphs : [])],
    ...(article.scientific || article.formula ? { eyebrow: article.scientific || article.formula } : {}),
  };
  const sections = [overview];
  function add(id, kind, title, paragraphs, stage = sections.length) {
    if (!present(title) || !paragraphs.length || !paragraphs.every(present)) throw new TypeError(`Incomplete article section: ${article.id}/${id}/${locale}`);
    sections.push({ id, kind, title, paragraphs, stage, directionHint: directions[(sections.length - 1) % directions.length] });
  }
  const extra = languageData?.extras?.[article.id]?.[locale];
  if (article.id === 'nomad101') {
    overview.title = 'Nomad101';
    overview.artwork = false;
    copy.topics.forEach(({label,body},i) => add('intro-'+i,'explanation',label,[body]));
  } else if (maize) {
    maize.levels.forEach((level, index) => {
      add(maizeSectionIds[index], 'study-level', level.title, level.paragraphs, index + 1);
      const section=sections.at(-1);
      if(level.references?.length){
        section.references=level.references;
        section.referenceEnd=level.paragraphs.join('\n').length;
      }
      if(level.table)section.table=level.table;
      if(level.overviewParagraphs)section.overviewParagraphs=level.overviewParagraphs;
    });
  } else if (article.atomicNumber) {
    return {locale, requestedLocale, sections};
  } else if (article.type === 'substance') {
    if(article.id==='sodium-chloride')overview.tool='ionic-lattice';
    for (const [stage, level] of copy.levels.entries()) for (const [slot, section] of level.sections.entries()) {
      const id=sodiumSectionIds[stage][slot];
      add(id, 'study-level', section.title, section.paragraphs, stage);
      const image = id==='shaker' ? article.images?.[0] : id==='layer-and-lattice' ? article.images?.[1] : null;
      if(image) sections.at(-1).illustrations=[{src:image,alt:section.title}];
    }
  } else if (article.type === 'technology') {
    const middle = Math.ceil(copy.steps.length / 2);
    for (const [start, end] of [[0, middle], [middle, copy.steps.length]]) {
      add(`steps-${start + 1}-${end}`, 'procedure', `${label('stages')} ${start + 1}–${end}`,
        copy.steps.slice(start, end).flatMap((row, index) => [`${start + index + 1}. ${sourceLine({ label: row.title, body: row.action })}`, row.why]));
      sections.at(-1).illustrations=article.steps.slice(start,end).flatMap((step,index)=>step.image ?
        [{src:step.image,alt:copy.steps[start+index].title}] : []);
    }
    add('process-context', 'explanation', label('principle'), [copy.explanation, ...copy.principle.map(sourceLine)]);
    const ponds = locale === 'ru' ? russianPonds : extra.reader;
    add('solar-ponds', 'context', ponds.ponds, [ponds.pondsBody]);
    add('materials', 'materials', label('materials'), copy.materials.map(sourceLine));
    add('regional-example', 'context', extra?.reader?.stages || label('amed'), [copy.region]);
    add('warning', 'warning', label('warning'), [copy.warning]);
    sections.at(-1).referenceEnd=copy.warning.length;
    sections.at(-1).references=article.sources.map((source,i)=>({...source,label:copy.sources?.[i]?.label ?? source.label}));
  } else if (article.format==='atlas-levels-v1') {
    add('identification','identification',label('identify'),[...copy.features.map(sourceLine),copy.compare].filter(present));
    add('habitat','context',label('plantRange'),[copy.habitat]);
    if(present(copy.warning))add('warning','warning',label('warning'),[copy.warning]);
  } else if (article.type === 'animal') {
    copy.features.forEach((feature, index) => add(animalSectionIds[index], 'observations', feature.label, [feature.body]));
  } else {
    add('identification', 'identification', label('identify'), [...copy.features.map(sourceLine), copy.compare]);
    add('habitat', 'context', label(article.type === 'bird' ? 'birdRange' : 'plantRange'), [copy.habitat, copy.region]);
    add('uses', 'applications', label(article.type === 'bird' ? 'lifestyle' : 'plantUses'), [...copy.uses.map(sourceLine), copy.warning]);
  }
  return { locale, requestedLocale, sections };
}
