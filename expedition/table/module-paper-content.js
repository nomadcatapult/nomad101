import { stockFor, moduleUnit, candidates } from './module-paper-grid.js?v=compact-release1';

export const layoutFor = unit => unit === 38 ? 'fibonacci-2' : 'fibonacci-compact-1';
const continued = {ru:'Продолжение',en:'Continued',id:'Lanjutan',es:'Continuación'};
const areaOrder = (a,b) => a.width*a.height-b.width*b.height;
const maxExtra = format => Math.floor(format.height * .125);
const readingStock = unit => stockFor(unit).filter(f => f.columns>=5 && f.columns*f.rows>=20 && f.columns*f.rows<=160);
const longFormat = unit => ({id:'whole',width:13*unit-4,height:12*unit-4,soft:true});
// The print, including toolbar and references, is measured at each actual
// stock width. Never add paper to reserve space for a future topic.
function score({width,height}) {
  const ratio=height/width;
  return width*height*(1+.44*Math.abs(Math.log(ratio))) + Math.max(0,ratio-1.6)*50000;
}
export function overviewFormat(measure,unit=moduleUnit) {
  return [10,13,16].map(columns=>{
    const width=columns*unit-4;
    const height=Math.ceil(measure(width))+5;
    return {id:'overview-'+columns,width,height};
  }).sort((a,b)=>score(a)-score(b))[0];
}

function paperContent(section, from, to, locale) {
  return {...section,locale, title:from ? continued[locale] ?? continued.ru : section.title,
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
  if(!format || !Number.isInteger(extraHeight) || extraHeight < -maxExtra(format) || extraHeight>(formatId==='whole' ? 20000 : Math.max(maxExtra(format),Math.floor(unit*.8))) || !['one','split','pair','stack'].includes(flow) || !Array.isArray(ranges)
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

// One choice per stable subject, irrespective of how many stock sizes fit.
// Old pair/split/range records still decode through modulePage above.
export function moduleChoices({anchor,side,rows,sections,available,locale,stage,measure,unit=moduleUnit}) {
  const stock=readingStock(unit);
  return available.flatMap(range=>{
    const section=sections.find(s=>s.id===range.sourceId);
    const block=paperContent(section,range.from,range.to,locale);
    const widths=[...new Set(stock.map(f=>f.width))].filter(w=>w>=8*unit-4);
    const fits=widths.flatMap(width=>{
      const height=Math.ceil(measure([block],width,'one'))+8;
      const format=stock.filter(f=>f.width===width && height<=f.height+maxExtra(f))
        .sort(areaOrder)[0];
      if(!format) return [];
      return [{format,width,height:Math.max(height,format.height-maxExtra(format))}];
    });
    if(!fits.length) {
      const format=longFormat(unit);
      fits.push({format,width:format.width,height:Math.ceil(measure([block],format.width,'one'))+8});
    }
    return fits.sort((a,b)=>score(a)-score(b)).flatMap(({format,height})=>{
      const page=modulePage(sections,locale,{ranges:[range],format:format.id,extraHeight:height-format.height},
        stage,available,unit);
      if(!page)return [];
      const shape={...format,id:page.id,height,soft:true};
      return candidates(anchor,side,rows,[shape],unit).map(choice=>({...choice,page,options:[page]}));
    });
  });
}
