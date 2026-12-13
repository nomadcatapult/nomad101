import { stockFor, moduleUnit, candidates } from './module-paper-grid.js?v=compact-release1';

export const layoutFor = unit => unit === 38 ? 'fibonacci-2' : 'fibonacci-compact-1';
const continued = {ru:'Продолжение',en:'Continued',id:'Lanjutan',es:'Continuación'};
const areaOrder = (a,b) => a.width*a.height-b.width*b.height;
const maxExtra = format => Math.floor(format.height * .125);
const readingStock = unit => stockFor(unit).filter(f => f.columns>=5 && f.columns*f.rows>=20 && f.columns*f.rows<=160);
const longFormat = unit => ({id:'whole',width:13*unit-4,height:12*unit-4,soft:true});
const sizingOrder = (a,b) => areaOrder(a,b) || a.width-b.width;
export function overviewFormat(measure, unit = moduleUnit) {
  const heights=new Map();
  const needed=width=>{
    if(!heights.has(width)) heights.set(width,Math.ceil(measure(width)+8*unit/38));
    return heights.get(width);
  };
  const fits=readingStock(unit).filter(f=>f.columns>=10)
    .map(f=>({...f,height:Math.max(Math.ceil(f.height*.875),needed(f.width)),limit:f.height+maxExtra(f)}))
    .filter(f=>f.height<=f.limit).sort(sizingOrder);
  if(fits.length) return fits[0];
  // An unusually long overview stays a single sheet, sized to the actual ink.
  return [13,16].map(n=>({id:'whole-'+n,width:n*unit-4,height:needed(n*unit-4)}))
    .sort((a,b)=>a.height/a.width-b.height/b.width)[0];
}

function paperContent(section, from, to, locale) {
  return {...section, title:from ? continued[locale] ?? continued.ru : section.title,
    from,to,
    artwork:from ? false : section.artwork,
    illustrations:from ? undefined : section.illustrations,
    paragraphs:section.paragraphs.join('\n').slice(from,to).split('\n').map(text=>text.trim()).filter(Boolean)};
}

export function availableModuleRanges(sections, pages) {
  const used=pages.flatMap(page=>page.ranges);
  return sections.slice(1).flatMap((section,order)=>{
    const text=section.paragraphs.join('\n');
    const taken=used.filter(range=>range.sourceId===section.id).sort((a,b)=>a.from-b.from);
    const available=[];
    let from=0;
    for(const {from:start,to} of taken) {
      if(start>from && text.slice(from,start).trim()) available.push({sourceId:section.id,from,to:start,order});
      from=Math.max(from,to);
    }
    if(from<text.length && text.slice(from).trim()) available.push({sourceId:section.id,from,to:text.length,order});
    return available;
  });
}

export function modulePage(sections,locale,info,stage,available,unit=moduleUnit) {
  if(!info) return;
  const {sourceId,from,to,format:formatId,extraHeight=0,flow='one'}=info;
  const ranges=info.ranges ?? [{sourceId,from,to}];
  const format=formatId==='whole' ? longFormat(unit) : stockFor(unit).find(row=>row.id===formatId);
  if(!format || !Number.isInteger(extraHeight) || extraHeight<0 || extraHeight>(formatId==='whole' ? 20000 : Math.max(maxExtra(format),Math.floor(unit*.8))) || !['one','split','pair','stack'].includes(flow) || !Array.isArray(ranges)
      || (flow==='stack' ? ranges.length<2 || ranges.length>3 : ranges.length!==(flow==='pair' ? 2 : 1))
      || (['split','pair'].includes(flow) && format.width<13*unit-4)
      || new Set(ranges.map(range=>range?.sourceId)).size!==ranges.length) return;
  const blocks=[];
  for(const range of ranges) {
    if(!range || !Number.isInteger(range.from) || !Number.isInteger(range.to) || range.to<=range.from) return;
    const section=sections.find(row=>row.id===range.sourceId);
    if(!section || !available.some(row=>row.sourceId===range.sourceId && row.from<=range.from && row.to>=range.to)) return;
    const spec=paperContent(section,range.from,range.to,locale);
    if(!spec.paragraphs.length) return;
    blocks.push(spec);
  }
  const first=ranges[0];
  return {id:`${first.sourceId}-${first.from}`,sourceId:first.sourceId,stage,format:format.id,
    ranges:ranges.map(({sourceId,from,to})=>({sourceId,from,to})),flow,blocks,spec:blocks[0],direction:blocks[0].directionHint,x:0,y:0,
    width:format.width,height:format.height+extraHeight,extraHeight};
}

export function compactTopicFormats(formats,normal) {
  const area=({page})=>page.width*page.height;
  const rangeKey=({sourceId,from,to})=>`${sourceId}/${from}/${to}`;
  const smallest=new Map();
  const ranked=[...formats].sort((a,b)=>area(a)-area(b) || a.page[normal]-b.page[normal]);
  return ranked.flatMap(format=>{
    const plans=format.options.map(page=>{
      const ranges=page.ranges.map(rangeKey);
      return {page,ranges,key:ranges.slice().sort().join(',')};
    });
    const options=plans.filter(({ranges,key})=>{
      if ((smallest.get(key) ?? Infinity)<area(format)) return false;
      // A sheet that fits this topic together with another only offers the fuller choice.
      return !plans.some(other=>other.ranges.length>ranges.length && ranges.every(range=>other.ranges.includes(range)));
    }).map(({page})=>page);
    for (const {key} of plans) if(!smallest.has(key)) smallest.set(key,area(format));
    return options.length ? [{...format,page:options[0],options}] : [];
  });
}

export function moduleChoices({anchor,side,rows,sections,available,locale,stage,measure,topics=false,unit=moduleUnit}) {
  if(!available.length) return [];
  const formats=new Map();
  const stock=readingStock(unit);
  const placements=candidates(anchor,side,rows,stock.map(f=>({...f,soft:true})),unit);
  const clearance=8*unit/38, wideStock=13*unit-4;
  const sidePadding=36*unit/38, columnGap=18*unit/38;
  const blocks=available.map(range=>{
    const section=sections.find(row=>row.id===range.sourceId);
    return {range,section,spec:paperContent(section,range.from,range.to,locale)};
  });
  // Measure whole ranges before ranking. A long topic never requires a second pull.
  const large=longFormat(unit);
  for(const block of blocks) {
    if(stock.some(f=>measure([block.spec],f.width,'one')+clearance<=f.height+maxExtra(f))) continue;
    const extraHeight=Math.max(0,Math.ceil(measure([block.spec],large.width,'one')+clearance-large.height));
    const page=modulePage(sections,locale,{ranges:[block.range],flow:'one',format:large.id,extraHeight},stage,available,unit);
    if(!page) continue;
    const id='whole-'+extraHeight;
    const existing=formats.get(id);
    if(existing) { existing.options.push(page); continue; }
    formats.set(id,{page,options:[page],score:.97});
    placements.push(...candidates(anchor,side,rows,[{...large,id,height:page.height}],unit));
  }
  for(const {format} of placements){
    if(formats.has(format.id)) continue;
    formats.set(format.id,fitPlans(format));
  }
  return placements.flatMap(placement=>{
    const set=formats.get(placement.format.id);
    if(!set)return [];
    const groups=new Map();
    for(const page of set.options??[set.page]){
      if(!groups.has(page.height))groups.set(page.height,[]);
      groups.get(page.height).push(page);
    }
    return [...groups].map(([height,options])=>{
      const {rect,format}=placement;
      const extra=height-format.height;
      return {...placement,...set,page:options[0],options,
        format:{...format,id:extra?format.id+"+"+extra:format.id,height},
        rect:{...rect,y:side==='top'?rect.y-extra:rect.y,height}};
    });
  })
    .sort((a,b)=>b.score-a.score || areaOrder(a.format,b.format) || Number(b.fit==='exact')-Number(a.fit==='exact'));

  function fitPlans(format) {
    const {width,height}=format;
    const limit=height-clearance;
    const wide=width>=wideStock;
    const plans=[];
    const columnWidth=(width-sidePadding-columnGap)/2+sidePadding;
    // Follow the editorial order when two layouts use the paper equally well.
    const orderPenalty=range=>Math.min(range.order,8)*.038;
    function add(ranges,flow,score,needed) {
      const extraHeight=Math.max(0,Math.ceil(needed-limit));
      if(extraHeight>maxExtra(format))return;
      const page=modulePage(sections,locale,{ranges,flow,format:format.id,extraHeight},stage,available,unit);
      if(page) plans.push({page,score});
    }
    for(const {range,spec} of blocks) for(const flow of wide && columnWidth-sidePadding>=200 && !spec.illustrations?.length ? ['one','split'] : ['one']) {
      const measured=measure([spec],width,flow);
      add([range],flow,measured/height-orderPenalty(range),measured);
    }
    if(wide && columnWidth-sidePadding>=200) {
      const columns=blocks.map(block=>({...block,height:measure([block.spec],columnWidth,'one')}));
      for(const [index,a] of columns.entries()) for(const b of columns.slice(index+1)) {
        if(topics && blocks.length>3 && b.range.order!==a.range.order+1) continue;
        if(a.range.sourceId===b.range.sourceId || (!topics && Math.min(a.height,b.height)<height*.46)) continue;
        const measured=measure([a.spec,b.spec],width,'pair');
        add([a.range,b.range],'pair',(a.height+b.height)/(2*height)+.15-orderPenalty(a.range),measured);
      }
    }
    if (topics && height>=8*unit-4) {
      // Long procedures and level sequences keep contiguous groups in reading order.
      for (const [index, first] of blocks.entries()) {
        for (const second of blocks.slice(index+1,blocks.length>3 ? index+2 : undefined)) stack([first,second]);
        if(index+2<blocks.length) stack(blocks.slice(index,index+3));
      }
    }
    plans.sort((a,b)=>b.score-a.score);
    if (!topics || !plans.length) return plans[0];
    const distinct=new Map();
    for (const {page} of plans) {
      const key=page.ranges.map(({sourceId,from,to})=>`${sourceId}/${from}/${to}`).join(',');
      if (!distinct.has(key)) distinct.set(key,page);
    }
    return {...plans[0],options:[...distinct.values()]};

    function stack(members) {
      if (new Set(members.map(({range})=>range.sourceId)).size!==members.length) return;
      const measured=measure(members.map(({spec})=>spec),width,'stack');
      add(members.map(({range})=>range),'stack',measured/height + .15 - orderPenalty(members[0].range),measured);
    }
  }
}
