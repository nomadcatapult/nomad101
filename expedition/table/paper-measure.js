import { mountBlocks } from './paper-blocks.js';
function contentFor(spec, legendTag = 'h3') {
  const content = document.createElement('div');
  content.className = 'world-growth-content';
  if (spec.eyebrow) append('p', spec.eyebrow, 'world-growth-eyebrow');
  append(legendTag, spec.title);
  for (const paragraph of spec.paragraphs) append('p', paragraph);
  return content;

  function append(tag, text, className) {
    const child = document.createElement(tag);
    if (className) child.className = className;
    child.textContent = text;
    content.append(child);
  }
}

function moduleContent(blocks,flow,layoutById) {
  const grid=document.createElement('div');
  grid.className='world-growth-content module-sheet-content';
  grid.dataset.moduleFlow=flow;
  for(const block of blocks) {
    const section=document.createElement('section');
    section.className='module-content-block';
    section.dataset.moduleSection=block.id;
    section.dataset.articleBlock=block.id;
    const prose=document.createElement('div');
    prose.className='module-prose';
    for(const child of [...contentFor(block).children]) {
      if(child.matches('p') && block.print?.[child.textContent])child.textContent=block.print[child.textContent];
      if(child.matches('p') && block.warning===child.textContent)child.dataset.warning='';
      (child.matches('.world-growth-eyebrow,h3') ? section : prose).append(child);
    }
    if(block.notice){
      const warning=document.createElement('p');
      warning.dataset.warning='';
      warning.textContent=block.notice;
      prose.append(warning);
    }
    // A complete table becomes one indivisible unit. Imported partial
    // ranges continue to print the exact text they originally contained.
    if(block.table) {
      const {caption,rows}=block.table;
      const lines=[caption,...rows.map(row=>row.join(' · '))];
      const children=[...prose.children];
      const start=children.findIndex(p=>p.textContent===caption);
      if(start>=0 && lines.every((line,i)=>children[start+i]?.textContent===line)){
        const unit=document.createElement('figure');
        unit.className='module-data-table';
        const table=document.createElement('table');
        table.createCaption().textContent=caption;
        const head=table.createTHead(), body=table.createTBody();
        rows.forEach((row,i)=>{
          const tr=(i?body:head).insertRow();
          row.forEach((value,j)=>{
            const cell=document.createElement(i&&j?'td':'th');
            if(!i||!j)cell.scope=i?'row':'col';
            cell.textContent=value;
            tr.append(cell);
          });
        });
        unit.append(table);
        children[start].before(unit);
        children.slice(start,start+lines.length).forEach(p=>p.remove());
      }
    }
    // Preserve the reader's inline links. Pictures use the same fixed
    // reservation and caption renderer as editor-supplied content.
    const lang=block.locale || 'ru';
    const descriptors=[];
    const add=(id,type,payload)=>descriptors.push({id,type,order:descriptors.length,minLevel:0,
      sourceIds:[],citationStatus:'unassigned',
      translations:{[lang]:{payload,status:'imported',basedOnRevision:1}}});
    for(const {src,alt} of block.illustrations || []) {
      const slug=src.toLowerCase().replace(/[^a-z0-9]+/g,'-');
      add(block.id+'-image-'+slug,'image',{src,alt});
    }
    const bodyId=block.id+'-body';
    const slot=document.createElement('div');
    slot.append(...prose.childNodes);
    add(bodyId,'text',{text:block.paragraphs.join('\n')});
    mountBlocks(prose,descriptors,{locale:lang,layoutById,slots:new Map([[bodyId,{element:slot,min:194}]])});
    for(const caption of prose.querySelectorAll('figure figcaption')){
      if(caption.textContent.trim()===block.title.trim())caption.remove();
    }
    section.append(prose);
    if(block.references?.length && block.to===block.referenceEnd) {
      const refs=document.createElement('div');
      refs.className='module-citations';
      for(const {label,url} of block.references) if(/^https?:\/\//i.test(url)) {
        const link=document.createElement('a');
        link.href=url;
        link.textContent=label;
        link.target='_blank';
        link.rel='noopener noreferrer';
        refs.append(link);
      }
      section.append(refs);
    }
    grid.append(section);
  }
  return grid;
}

function makeMeasure(layer, locale,a08,stockUnit,layoutById) {
  const probe = document.createElement('div');
  probe.toggleAttribute('data-compact-stock', stockUnit !== 38);
  probe.className = 'world-growth-measure';
  if (a08) probe.dataset.a08='';
  probe.lang = locale;
  probe.inert = true;
  probe.setAttribute('aria-hidden', 'true');
  layer.append(probe);
  return {
    measure(spec, width) {
      probe.style.width = `${width}px`;
      probe.replaceChildren(contentFor(spec));
      return probe.offsetHeight;
    },
    measureModule(blocks,width,flow) {
      probe.style.width=`${width}px`;
      probe.replaceChildren(moduleContent(blocks,flow,layoutById));
      return probe.firstElementChild.offsetHeight;
    },
    remove: () => probe.remove(),
  };
}

export {contentFor,moduleContent,makeMeasure};
