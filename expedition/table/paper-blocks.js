// View-only adapter for schema v1. No DOM references or measurements in article data.
const node=(tag,text)=>{
  const n=document.createElement(tag);
  if(text!=null)n.textContent=String(text);
  return n;
};
function image(src,alt) {
  const img=node('img');
  img.alt=alt;
  img.decoding='async';
  if(typeof src==='string' && !/^(?:[a-z]+:|[/\\])|\.\.|\\/i.test(src))
    img.src=new URL(src,new URL('../../',location.href)).href;
  return img;
}
const types={
  text:{min:196, draw:({text})=>node('p',text)},
  image:{min:146, draw:({src,alt})=>{
    const fig=node('figure');
    fig.append(image(src,alt),node('figcaption',alt));
    return fig;
  }},
  list:{min:170, draw:({items})=>{
    const list=node('dl');
    for(const {label,body} of items)list.append(node('dt',label),node('dd',body));
    return list;
  }},
  procedure:{min:240,wide:true,draw:({steps})=>{
    const list=node('ol');
    for(const step of steps) {
      const li=node('li');
      li.append(node('strong',step.title),node('p',step.action),node('p',step.why));
      if(step.image)li.append(image(step.image,step.title));
      list.append(li);
    }
    return list;
  }},
  table:{min:260,wide:true,draw:({caption,columns,rows})=>{
    const table=node('table');
    table.createCaption().textContent=caption;
    const header=table.createTHead().insertRow();
    for(const column of columns)header.append(node('th',column.label));
    const body=table.createTBody();
    for(const row of rows){
      const tr=body.insertRow();
      for(const {id} of columns)tr.append(node('td',row.cells[id]));
    }
    return table;
  }},
  quiz:{min:218, draw:p=>{
    const group=node('section'),result=node('output');
    group.append(node('p',p.question));
    for(const choice of [p.answer,p.alternative]){
      const button=node('button',choice);
      button.type='button';
      button.onclick=()=>{result.textContent=choice===p.answer?p.feedback:p.hint||p.feedback;};
      group.append(button);
    }
    const reserve=node('div');
    reserve.className='paper-feedback';
    for(const text of [p.feedback,p.hint])if(text){
      const line=node('span',text);line.setAttribute('aria-hidden','true');reserve.append(line);
    }
    reserve.append(result);group.append(reserve);
    return group;
  }},
  model:{min:186,draw:(p,{tools})=>{
    const fig=node('figure'),slot=node('div');
    slot.className='paper-model-slot';
    slot.dataset.tool=p.toolId;
    const tool=Object.hasOwn(tools,p.toolId) && tools[p.toolId];
    if(tool) {
      const open=node('button','↗');
      open.type='button';open.setAttribute('aria-label',p.fallback);
      open.onclick=()=>tool.open?.(slot,p.parameters);
      slot.append(open);
      // Failed asynchronous previews keep the printed fallback in place.
      const fallback=()=>{slot.replaceChildren(node('span','◇'));};
      try { Promise.resolve(tool.preview?.(slot,p.parameters)).catch(fallback); }
      catch { fallback(); }
    }else slot.append(node('span','◇'));
    fig.append(slot,node('figcaption',p.fallback));
    return fig;
  }},
  legacy:{min:210,wide:true,draw:({value})=>node('div',typeof value==='string'?value:JSON.stringify(value))},
};

// A mounted slot keeps its live map, links, event listeners and model canvas.
export function mountBlocks(host,blocks,{locale='ru',defaultLocale='ru',level=4,layoutById={},slots=new Map(),tools={}}={}) {
  const ordered=blocks.filter(b=>b.minLevel<=level).sort((a,b)=>a.order-b.order);
  const items=ordered.map(block=>{
    const {id,type,translations}=block;
    const view=types[type];
    const lang=translations[locale]?locale:defaultLocale;
    const payload=translations[lang].payload;
    const slot=slots.get(id);
    const element=slot?.element || view.draw(payload,{tools});
    element.dataset.blockId=id;
    element.dataset.blockType=type;
    element.lang=lang;
    element.classList.add('paper-block');
    const hint=Object.hasOwn(layoutById,id)?layoutById[id]:{};
    const full=hint.span==='full' || (hint.span!=='half' && (slot?.wide??view.wide));
    return {element,full,min:slot?.min??view.min,keep:hint.keepWithNext===true};
  });
  const fragment=document.createDocumentFragment();
  for(let i=0;i<items.length;i++){
    const a=items[i],b=items[i+1];
    const pair=b&&!a.full&&!b.full&&(a.keep||!b.keep||i+2===items.length);
    if(!pair){fragment.append(a.element);continue;}
    const row=node('div');
    row.className='paper-pair';
    row.style.setProperty('--pair-min',Math.max(188,a.min,b.min)+'px');
    row.append(a.element,b.element);fragment.append(row);i++;
  }
  host.classList.add('paper-flow');
  host.replaceChildren(fragment);
  return host;
}

// Convert the existing live reader without serialising its interactive DOM.
export function arrangeReader(host,locale,layoutById={}) {
  const slots=new Map(),blocks=[];
  const bind=(element,id,type,payload,wide=true,min=188)=>{
    slots.set(id,{element,wide,min});
    blocks.push({id,type,order:blocks.length,minLevel:0,sourceIds:[],citationStatus:'unassigned',
      translations:{[locale]:{payload,status:'imported',basedOnRevision:1}}});
  };
  for(const element of [...host.children]){
    const key=element.dataset.articleBlock?.replaceAll('.','-');
    if(element.matches('.growth-root-intro')){
      bind(element,'overview-body','text',{text:element.textContent});
    }else if(element.matches('.table-paper-map')){
      bind(element,'overview-map','legacy',{value:element.textContent},false,198);
    }else if(element.matches('.sheet-height-facts')){
      bind(element,'overview-height','legacy',{value:element.textContent},false,175);
    }else if(element.matches('.module-citations')){
      bind(element,'overview-sources','legacy',{value:element.textContent});
    }else if(element.matches('.table-paper-relatives')){
      bind(element,'overview-links','legacy',{value:element.textContent});
    }else if(element.matches('[data-paper-map]')){
      bind(element,'overview-range','legacy',{value:element.textContent});
    }else bind(element,key||'reader-'+blocks.length,'legacy',{value:element.textContent});
  }
  return mountBlocks(host,blocks,{slots,locale,defaultLocale:locale,layoutById});
}
