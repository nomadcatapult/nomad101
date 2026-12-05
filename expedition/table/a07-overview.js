(() => {
  'use strict';
  const comparison = window.NomadTableCompare;
  if (!comparison?.active) return;
  const labels = {
    ru: ['Сравнение и наблюдения','Ещё','Сложить','Переложить лист','К статье','Место занято или слишком далеко'],
    en: ['Comparison and observations','More','Fold back','Move leaf','Back to article','Place occupied or too far'],
    id: ['Perbandingan dan pengamatan','Lanjutkan','Lipat kembali','Pindahkan lembar','Ke artikel','Tempat terisi atau terlalu jauh'],
    es: ['Comparación y observaciones','Ampliar','Plegar','Mover hoja','Volver al artículo','Lugar ocupado o demasiado lejos'],
  };

  const node = (name, label, className) => {
    const el = document.createElement(name);
    if (label) el.textContent = label;
    if (className) el.className = className;
    return el;
  };
  function split(text, locale) {
    if (!text) return ['', ''];
    const sentences=typeof Intl.Segmenter==='function'
      ? Array.from(new Intl.Segmenter(locale,{granularity:'sentence'}).segment(text),part=>part.segment.trim())
      : text.trim().split(/(?<=[.!?])\s+/u);
    return [sentences[0],sentences.slice(1).join(' ')];
  }
  function block(title, paragraphs) {
    const group = node('section', '', 'a07-block');
    group.append(node('h3',title), ...paragraphs.map(paragraph => {
      if(typeof paragraph==='string') return node('p',paragraph);
      const row=node('p');
      row.append(node('strong',paragraph.label),` — ${paragraph.body}`);
      return row;
    }));
    return group;
  }

  function organize(article, sectionSet) {
    const variant=comparison.article(article.id);
    if (!variant) return;
    const {locale,sections} = sectionSet;
    const copy = locale === 'ru' ? article : article.translations?.[locale];
    const identify = sections.find(section => section.id === 'identification');
    const habitat = sections.find(section => section.id === 'habitat');
    const uses = sections.find(section => section.id === 'uses');
    if (!copy || !identify || !habitat) return;
    const [definition,moreIntro]=split(copy.summary,locale);
    const rest=[];
    const features = copy.features.map(row=>{
      const [first,extra]=split(row.body,locale);
      if(extra) rest.push(extra);
      return {...row,body:first};
    });
    const [range,moreRange]=split(copy.habitat,locale);
    const more = [moreIntro,...rest,copy.compare,moreRange,copy.region].filter(Boolean);
    const next = more.length ? [{id:'observations',kind:'context',title:labels[locale][0],paragraphs:more}] : [];
    if (uses) next.push(uses);
    return {
      variant,
      identify:{title:identify.title,paragraphs:features},
      habitat:{title:habitat.title,paragraphs:[range]},
      set:{...sectionSet,sections:[{...sections[0],paragraphs:[definition],artwork:false},...next.map((section,index)=>
        ({...section,stage:index+1,directionHint:index?'down':'right'}))]},
    };
  }

  function mount(content,{overview,article,plan,category,sourceLabel,minimap,measurements}) {
    const header = node('header','','reader-heading');
    const heading = node('h2',overview.title);
    heading.id=`table-paper-heading-${article.id}`;
    heading.dataset.paperHeading='';
    header.append(node('p',category,'reader-category'),heading);
    if (overview.eyebrow) {
      const names=node('p','','reader-names');
      const scientific=node('i',overview.eyebrow);
      scientific.lang='la';
      names.append(scientific);
      header.append(names);
    }
    const columns=node('div','','a07-columns');
    const habitat=node('div','','a07-habitat');
    habitat.append(block(plan.habitat.title,plan.habitat.paragraphs));
    habitat.insertAdjacentHTML('beforeend',minimap);
    columns.append(block(plan.identify.title,plan.identify.paragraphs),habitat);
    const sources=node('footer','','a07-sources');
    sources.append(node('strong',sourceLabel));
    const links=node('ul');
    const used=new Set();
    const facts=node('div');
    if(measurements) facts.innerHTML=measurements;
    const attribution=facts.querySelector('.sheet-height-source');
    const measurementSources=Array.from(attribution?.querySelectorAll('a')??[],link=>({label:link.textContent,url:link.href}));
    const citations=[...(article.sources??[]),...measurementSources];
    attribution?.remove();
    for (const source of citations) {
      if (!/^https:\/\//i.test(source.url) || used.has(source.url)) continue;
      used.add(source.url);
      const label=source.label||new URL(source.url).hostname;
      const short = label.split(/\s[—–]\s/u)[0];
      const link=node('a',short.length<=38?short:new URL(source.url).hostname.replace(/^www\./,''));
      link.href=source.url;
      link.title=label;
      link.setAttribute('aria-label',label);
      const item=node('li');
      item.append(link);
      links.append(item);
    }
    if (used.size) sources.append(links);
    content.replaceChildren(header,...overview.paragraphs.map(text=>node('p',text,'reader-summary a07-definition')),columns);
    if (measurements) content.append(...facts.children);
    if (used.size) content.append(sources);
  }

  window.NomadA07 = {labels,node,organize,mount};
})();
