export const growthLocales = ['ru', 'en', 'id', 'es'];

const sodiumSectionIds = [
  ['shaker', 'table-salt'], ['elements', 'sources-of-salt'],
  ['formula-and-charges', 'layer-and-lattice'], ['ion-ratio', 'product-standard'], ['crystallography'],
];
// Tabs describe reading order only. Source IDs, offsets, translated headings
// and illustrations remain attached to the original printable sections.
const readingGroups = {
  'maize': [
    [['botany'], ['Растение','Plant','Tanaman','Planta']],
    [['observation'], ['Сорго и кукуруза','Sorghum and maize','Sorgum dan jagung','Sorgo y maíz']],
    [['composition'], ['Состав зерна','Kernel composition','Komposisi biji','Composición del grano']],
    [['uses'], ['Применение','Uses','Kegunaan','Usos']],
  ],
  'sodium-chloride': [
    [['shaker','table-salt','sources-of-salt','product-standard'], ['Пищевая соль','Food salt','Garam pangan','Sal alimentaria']],
    [['elements','formula-and-charges','ion-ratio'], ['Ионы','Ions','Ion','Iones']],
    [['layer-and-lattice','crystallography'], ['Кристалл','Crystal','Kristal','Cristal']],
  ],
  'sea-salt': [
    [['process-context','solar-ponds'], ['Принцип','Principle','Prinsip','Principio']],
    [['steps-1-3','materials'], ['Подготовка','Preparation','Persiapan','Preparación']],
    [['steps-4-6'], ['Лотки','Troughs','Palung','Canales']],
    [['warning'], ['Безопасность','Safety','Keamanan','Seguridad']],
  ],
};

export function readingTabs(articleId,locale,sections) {
  // Keep the old standalone warning addressable by saved ranges. A desk
  // with only an old observation already has that same notice attached.
  const attached=articleId==='maize' && sections.find(s=>s.id==='observation')?.notice;
  const rows=sections.slice(1).filter(s=>(s.authoredLevels || s.paragraphs.join('').trim()) &&
    !(attached && s.id==='warning' && s.paragraphs.length===1 && s.paragraphs[0]===attached));
  const tabs=readingGroups[articleId];
  const result=[];
  for(const [members,names] of tabs??[]){
    const ids=members.filter(id=>rows.some(s=>s.id===id));
    if(ids.length)result.push({id:ids[0],ids,title:names[growthLocales.indexOf(locale)]??names[0]});
  }
  for(const {id,title} of rows){
    if(!result.some(tab=>tab.ids?.includes(id)))result.push({id,title});
  }
  return result;
}
const animalSectionIds = ['identification', 'habitat', 'regional-example'];
const maizeSectionIds = ['botany', 'observation', 'composition'];
const directions = ['right', 'down', 'right', 'left'];
const russianPonds = {
  ponds: 'Солнечные соляные пруды',
  pondsBody: 'В прудах рассол постепенно сгущается и соль осаждается.',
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
    return [copy.explanation, copy.warning].every(present) &&
      matchesRows(base.steps, copy.steps, ['title', 'action', 'why']) &&
      matchesRows(base.principle, copy.principle, ['label', 'body']) &&
      matchesRows(base.materials, copy.materials, ['label', 'body']);
  }
  return matchesRows(base.features, copy.features, ['label', 'body']) && (base.type === 'animal' ?
    copy.features.length === animalSectionIds.length :
    [copy.compare, copy.habitat, copy.warning].every(present) &&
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
    const references=[...block.querySelectorAll('.plant-depth-sources a[href],.reader-sources a[href]')].map(a=>({label:a.textContent.trim(),url:a.href}));
    const table=block.querySelector('table');
    const overviewParagraphs=[];
    const region=[],universal=[],headings=[],terms=[];
    for(const [i,node] of nodes.entries()){
      if(!present(lines[i]))continue;
      if(node.closest('.reader-region')){region.push(lines[i]);continue;}
      universal.push(lines[i]);
      if(node.tagName==='H3'||node.tagName==='DT')headings.push(lines[i]);
      if(node.tagName==='DD' && nodes[i-1]?.tagName==='DT' && overviewParagraphs.length){
        terms.push({name:lines[i-1],value:lines[i]});
        overviewParagraphs[overviewParagraphs.length-1]+=' — '+lines[i];
      }else overviewParagraphs.push(lines[i]);
    }
    return { title: heading?.textContent.trim(), paragraphs: lines.filter(present), references,
      overviewParagraphs,region,universal,headings,terms,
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
      if (![reader?.ponds, reader?.pondsBody].every(present)) return false;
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
  const edition = languageData?.extras?.[article.id]?.overview?.[locale];
  const formula = article.atomicNumber && edition?.summary.startsWith(article.formula+' ') ? undefined : article.formula;
  const overview = {
    id: 'overview', kind: 'overview', stage: 0, directionHint: 'root', artwork: Boolean(article.images?.[0]),
    title: copy.displayTitle || edition?.heading || copy.title,
    paragraphs: [edition?.summary || maize?.beginner || copy.summary, ...(article.atomicNumber && !edition ? copy.levels[0].sections[0].paragraphs : [])],
    ...(present(edition?.full) ? {introduction:{short:edition.summary,full:edition.full}} : {}),
    ...(Array.isArray(edition?.facts) ? {facts:edition.facts.filter(present)} : {}),
    ...(article.scientific || formula ? { eyebrow: article.scientific || formula } : {}),
  };
  const sections = [overview];
  // Keep the original paragraph offsets used in saved ranges. The synthetic
  // full stop after a field name is a storage separator, not a sentence.
  const prints=new Map();
  const labelled=({label,body})=>{
    const raw=sourceLine({label,body});
    const join=/[.!?…:]$/u.test(label.trim()) ? ' ' : ' — ';
    prints.set(raw,label+join+body);
    return raw;
  };
  function add(id, kind, title, paragraphs, stage = sections.length) {
    if (!present(title) || !paragraphs.length || !paragraphs.every(present)) throw new TypeError(`Incomplete article section: ${article.id}/${id}/${locale}`);
    const print={};
    for(const line of paragraphs){
      const prefix=line.match(/^\d+\. /u)?.[0]??'';
      const display=prints.get(line.slice(prefix.length));
      if(display)print[line]=prefix+display;
    }
    sections.push({ id, kind, title, paragraphs, stage, directionHint: directions[(sections.length - 1) % directions.length],
      ...(Object.keys(print).length && {print}), ...(kind==='applications' && copy.warning && {warning:copy.warning}) });
  }
  const extra = languageData?.extras?.[article.id]?.[locale];
  if (article.id === 'nomad101') {
    overview.title = 'Nomad101';
    overview.artwork = false;
    copy.topics.forEach(({label,body},i) => add('intro-'+i,'explanation',label,[body]));
  } else if (maize) {
    maize.levels.forEach((level, index) => {
      add(maizeSectionIds[index], 'study-level', level.title, level.universal??level.paragraphs, index + 1);
      const section=sections.at(-1);
      section.startAtMinimum=true;
      if(level.terms?.length)section.terms=level.terms;
      if(section.id==='observation' && present(copy.warning))section.notice=copy.warning;
      if(level.region?.length)section.legacyParagraphs=level.paragraphs;
      if(level.headings)section.headings=level.headings;
      if(level.references?.length){
        section.references=level.references;
        section.referenceEnd=section.paragraphs.join('\n').length;
      }
      if(level.table){
        section.table=level.table;
        // Show the first two rows with the caption. Dietary fibre is
        // included in total carbohydrate and follows it immediately.
        section.tableGroups=[2,1,2,3];
        section.tableNote=extra?.levels?.[index]?.minerals;
      }
      if(level.overviewParagraphs)section.overviewParagraphs=level.overviewParagraphs;
    });
    // The printed article groups material by reading depth. At the desk
    // each sheet should answer one question and remain useful on its own.
    const [plant,observation]=maize.levels;
    if(extra?.levels && plant.terms?.length && observation.references?.length){
      const [plantText,grainText]=extra.levels;
      const [botany,comparison]=sections.slice(1);
      const names=plant.terms.filter(t=>Object.values(article.taxonomy).includes(t.value));
      const facts=names.map(t=>t.name+' — '+t.value).join(' · ');
      const endOfSection=(s,paragraphs,refs)=>{
        s.legacyParagraphs=s.paragraphs;
        s.paragraphs=paragraphs;
        s.references=refs;
        s.referenceEnd=paragraphs.join('\n').length;
        s.overviewParagraphs=paragraphs;
      };
      // Reader links place the illustrated kernel reference before the
      // bibliography for the whole plant. Keep all of them on the desk.
      const [kernel,...general]=observation.references;
      endOfSection(botany,[
        ...copy.features.flatMap(f=>[f.label,f.body]),
        plantText.heading,...plantText.paragraphs,
        grainText.heading,...grainText.paragraphs,
        ...(facts?[facts]:[]),
      ],[...plant.references,kernel]);
      botany.headings=[...copy.features.map(f=>f.label),plantText.heading,grainText.heading];
      endOfSection(comparison,[copy.compare],general);
      if(extra.briefComparison)comparison.introduction={short:extra.briefComparison,full:copy.compare};
      if(copy.habitat)overview.facts=[...(overview.facts??[]),copy.habitat];
      add('uses','study-level',label('plantUses'),copy.uses.map(labelled));
      sections.at(-1).startAtMinimum=true;
    }
    const region=maize.levels.find(level=>level.region?.length)?.region;
    if(region?.length>1)add('regional-example','context',region[0],region.slice(1));
    if(present(copy.warning))add('warning','warning',label('warning'),[copy.warning]);
  } else if (article.atomicNumber) {
    // The card owns the sample illustration. Only authored topics become
    // separate sheets; the standard-state line stays in the overview.
    for(const topic of edition?.topics??[]){
      add(topic.id,'study-level',topic.title,topic.paragraphs);
      sections.at(-1).startAtMinimum=true;
      if(topic.introduction)sections.at(-1).introduction=topic.introduction;
    }
  } else if (article.type === 'substance') {
    if(article.id==='sodium-chloride')overview.tool='ionic-lattice';
    for (const [stage, level] of copy.levels.entries()) for (const [slot, section] of level.sections.entries()) {
      const id=sodiumSectionIds[stage][slot];
      add(id, 'study-level', section.title, section.paragraphs, stage);
      if(section.introduction)sections.at(-1).introduction={short:section.introduction,full:section.paragraphs[0]};
      // The root owns the working lattice. Its static plate remains in the
      // print source without appearing a second time on the extracted leaf.
      const image = id==='shaker' ? article.images?.[0] : null;
      if(image) sections.at(-1).illustrations=[{src:image,alt:section.title}];
    }
  } else if (article.type === 'technology') {
    const middle = Math.ceil(copy.steps.length / 2);
    for (const [start, end] of [[0, middle], [middle, copy.steps.length]]) {
      add(`steps-${start + 1}-${end}`, 'procedure', `${label('stages')} ${start + 1}–${end}`,
        copy.steps.slice(start, end).flatMap((row, index) => [`${start + index + 1}. ${labelled({ label: row.title, body: row.action })}`, row.why]));
      sections.at(-1).illustrations=article.steps.slice(start,end).flatMap((step,index)=>step.image ?
        [{src:step.image,alt:copy.steps[start+index].title}] : []);
    }
    add('process-context', 'explanation', label('principle'), [copy.explanation, ...copy.principle.map(labelled)]);
    const ponds = locale === 'ru' ? russianPonds : extra.reader;
    add('solar-ponds', 'context', ponds.ponds, [ponds.pondsBody]);
    add('materials', 'materials', label('materials'), copy.materials.map(labelled));
    add('warning', 'warning', label('warning'), [copy.warning]);
    sections.at(-1).referenceEnd=copy.warning.length;
    sections.at(-1).references=article.sources.map((source,i)=>({...source,label:copy.sources?.[i]?.label ?? source.label}));
  } else if (article.format==='atlas-levels-v1') {
    add('identification','identification',label('identify'),[...copy.features.map(labelled),copy.compare].filter(present));
    add('habitat','context',label('plantRange'),copy.habitat.split(/\n\s*\n/u).map(line=>line.trim()).filter(Boolean));
    if(present(copy.warning))add('warning','warning',label('warning'),[copy.warning]);
  } else if (article.type === 'animal') {
    copy.features.forEach((feature, index) => add(animalSectionIds[index], 'observations', feature.label, [feature.body]));
  } else {
    add('identification', 'identification', label('identify'), [...copy.features.map(labelled), copy.compare]);
    add('habitat', 'context', label(article.type === 'bird' ? 'birdRange' : 'plantRange'), copy.habitat.split(/\n\s*\n/u).map(line=>line.trim()).filter(Boolean));
    add('uses', 'applications', edition?.usesLabel || label(article.type === 'bird' ? 'lifestyle' : article.id==='coconut' && languageData?.labels?.palmUses ? 'palmUses' : 'plantUses'), [...copy.uses.map(labelled), copy.warning]);
    if(present(copy.region))add('regional-example','context',copy.regionTitle||label('regionalExample'),[copy.region]);
  }
  return { locale, requestedLocale, sections };
}
