import { stockFor, moduleUnit, candidates } from './module-paper-grid.js?v=compact-release1';

export const layoutFor = unit => unit === 38 ? 'fibonacci-2' : 'fibonacci-compact-1';
const continued = {ru:'Продолжение',en:'Continued',id:'Lanjutan',es:'Continuación'};
const areaOrder = (a,b) => a.width*a.height-b.width*b.height;
const maxExtra = format => Math.floor(format.height * .125);
const readingStock = unit => stockFor(unit).filter(f => f.columns>=5 && f.columns*f.rows>=20 && f.columns*f.rows<=273);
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
      || (flow==='stack' ? ranges.length<2 || ranges.length>=sections.length : ranges.length!==(flow==='pair' ? 2 : 1))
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

// Printed topics disappear from the menu. Bundle the remaining topics in
// reading order, stopping before a second fragment of the same subject.
export function sequentialRanges(available,first) {
  const start=available.findIndex(r=>r.sourceId===first.sourceId && r.from===first.from);
  if(start<0)return [];
  let end=start+1;
  while(end<available.length && available[end].order>available[end-1].order)end++;
  return available.slice(start,end);
}

const preferred=new Set(['5x8','8x5','8x13','13x8','13x21','21x13']);
function rank(fit) {
  // A familiar aspect only breaks close calls. Charge for unused paper.
  return score(fit)*(1+(fit.height-fit.ink)/fit.height)*(preferred.has(fit.format.id) ? .92 : 1);
}

export function moduleChoices({anchor,side,rows,sections,available,locale,stage,measure,unit=moduleUnit,bundle,orientation}) {
  const stock=readingStock(unit);
  const widths=[...new Set(stock.map(f=>f.width))];
  return (bundle?[bundle]:available.map(range=>[range])).flatMap(ranges=>{
    const blocks=ranges.map(r=>paperContent(sections.find(s=>s.id===r.sourceId),r.from,r.to,locale));
    const flow=blocks.length===1?'one':'stack';
    const fits=widths.flatMap(width=>{
      const flows=blocks.length===2 && width>=13*unit-4 ? [flow,'pair'] : [flow];
      return flows.flatMap(mode=>{
        const ink=Math.ceil(measure(blocks,width,mode))+8;
        const sizes=stock.filter(f=>f.width===width && ink<=f.height+maxExtra(f)).sort(areaOrder);
        if(!sizes.length)return [];
        // Short text can fit square stock at every narrow width. Keep the
        // smallest portrait alternative for rotation, plus the original fit.
        const heightOf=f=>Math.max(ink,f.height-maxExtra(f));
        const portrait=orientation==='tall' && sizes.find(f=>heightOf(f)>width);
        const choices=portrait && portrait!==sizes[0] ? [portrait,sizes[0]] : [sizes[0]];
        return choices.map(format=>({format,width,ink,flow:mode,height:heightOf(format)}));
      });
    });
    const format=longFormat(unit);
    const ink=Math.ceil(measure(blocks,format.width,flow))+8;
    // For long runs compare a continuous, exact-height page with oversized stock.
    if(!fits.length || ink>=format.height)fits.push({format,width:format.width,height:ink,ink,flow});
    return fits.sort((a,b)=>rank(a)-rank(b)).flatMap(({format,height,flow})=>{
      const page=modulePage(sections,locale,{ranges,flow,format:format.id,extraHeight:height-format.height},
        stage,available,unit);
      if(!page)return [];
      const shape={...format,id:page.id,height,soft:true};
      return candidates(anchor,side,rows,[shape],unit).map(choice=>({...choice,page,options:[page]}));
    });
  });
}
