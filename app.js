'use strict';
const $=s=>document.querySelector(s);
const data=window.NOMAD_CONTENT;
if(!data?.articles?.length){
  const fatal=$('#fatal');fatal.hidden=false;fatal.textContent='Контент ещё не собран. Запусти npm run build в папке Nomad101.';
}else start(data);
function start(data){
 const articleLanguage=window.NomadArticleLanguage;
 const {ui, localized, contentLanguage, extra, coconut:coconutText}=articleLanguage;
 const edition=()=>ui(data.mode==='release'?'publicEdition':'localEdition');
 function readerChrome(){
   document.documentElement.lang=articleLanguage.primary();
   $('#edition').textContent=edition();
   $('#edition').parentNode.firstChild.textContent=ui('personalStudy')+' · ';
   for(const [selector,key] of [
     ['.brand small','illustratedEncyclopedia'],['.catalog-label','encyclopedia'],
     ['.location-label','place'],['.theme-label','nightTheme'],['.header-actions a','languageSettings'],
     ['#read-tab','read'],['#learn-tab','study'],['#print-btn','printPDF'],['#poster-btn','cardPNG'],
     ['#print-title','printTitle'],['#print-dialog form > p','printIntro'],['#print-confirm','printOpen'],
     ['#poster-title','collectionCard'],['#poster-dialog form > p','pngIntro'],['#poster-confirm','downloadPNG'],
     ['.page-footer a[href="expedition/table/"]','collectionDesk'],['.page-footer a[href="contribute.html"]','contribute'],
     ['.page-footer a[href="credits.html"]','attribution'],
   ])$(selector).textContent=ui(key);
   for(const [selector,key] of [
     ['.brand','catalogue'],['.catalog','catalogue'],['#location-settings','location'],['#theme-toggle','nightTheme'],
     ['.mode-tabs','mode'],['#print-btn','printPDF'],['#poster-btn','downloadPNG'],
     ['#print-dialog .close','close'],['#poster-dialog .close','close'],['#poster-preview','previewPNG'],['#lesson','miniLesson'],
   ])$(selector).setAttribute('aria-label',ui(key));
   $('#location-settings').title=ui('location');
   $('#theme-toggle').title=ui('nightTheme');
 }
 readerChrome();
 const state={id:null,collection:null,collectionBack:null,articleBack:null,mode:'read',returnToArticle:null,articleError:false};
 const all=data.articles;
 const byId=new Map(all.map(a=>[a.id,a]));
 const groups=new Map((data.groups??[]).map(group=>[group.id,group]));
 const articleFiles=data.articleFiles;
 const loadedArticles=new Map();
 const articleRequests=new Map();
 let pageRevision=0;
 const featuredIds=['coconut','ornate-sunbird','sea-salt'];
 const catalogEntries=featuredIds.flatMap(id=>all.filter(a=>a.id===id))
   .concat(all.filter(a=>!featuredIds.includes(a.id)));
 const lessons=new Map();
 const names=window.NomadLanguages;
 const locale=window.NomadLocale;
 const readerName=a=>{
   const code=a.summary?contentLanguage(a):articleLanguage.primary();
   const name=a.summary?a.displayTitle||a.title:locale.name(a)?.name??a.title;
   const label=new Intl.DisplayNames([code],{type:'language'}).of(code);
   return {name,code,label};
 };
 const readerLanguage=article=>{
   const {primary}=locale.current();
   return !article.summary||primary===contentLanguage(article)?'':'<p class="article-language-note" lang="'+primary+'">'+esc(locale.t('reader.fallback'))+'</p>';
 };
 const plantDepth=window.NomadPlantDepth;
 const maps=window.NomadRangeMap;
 const deck=window.NomadCollection;
 let locations=window.NomadLocations;
 const deferredMapScripts=data.deferredMapScripts;
 const mapScripts=new Map();
 let mapRequest;
 let mapError=false;
 const deckViews=new Map();
 const levels=['new','seen','learned','verified'];
 const collectionKey='nomad101.collection.progress';
 let collectionProgress={};
 try{
   const saved=JSON.parse(localStorage.getItem(collectionKey));
   if(saved&&typeof saved==='object'&&!Array.isArray(saved))collectionProgress=saved;
 }catch{}
 const cardLevel=id=>levels.includes(collectionProgress[id])?collectionProgress[id]:'new';
 function advanceCard(id,level){
   if(levels.indexOf(level)<=levels.indexOf(cardLevel(id)))return false;
   collectionProgress[id]=level;
   try{localStorage.setItem(collectionKey,JSON.stringify(collectionProgress));}catch{}
   return true;
 }
 const leafQuiz={
   question:'Как отличить кокос от лонтара по листу?',
   prompt:'У обеих пальм видны узкие зелёные кончики. На какую часть листа стоит посмотреть?',
   alternative:'На внешний край листа, где видны кончики.',
   answer:'На места, где узкие части крепятся к листу.',
   feedback:'У кокоса отдельные листочки прикреплены вдоль длинной оси. У лонтара листовая пластинка разделена на сегменты и раскрывается веером.',
   hint:'У обеих пальм край может выглядеть похожим. Сравни, как устроен весь лист.',
   answerFirst:false,
 };
 const coconutObservations=[
   {part:'leaf',alt:'Фрагмент перистого листа с центральной осью и узкими листочками по обе стороны'},
   {part:'fruit',prompt:'Какой слой на разрезе дал бы волокно для верёвки?',explanation:'Волокно берут из бурой волокнистой оболочки. Под ней видна тёмная скорлупа, а ещё глубже — белая мякоть.',alt:'Разрез кокоса с бурым волокнистым слоем, тёмной скорлупой и белой мякотью'},
   {part:'trunk',prompt:'Какие следы на стволе остаются на месте старых листьев?',alt:'Участок ствола пальмы с поперечными кольцами'}
 ];
 const articleFor=id=>localized(articleFiles?loadedArticles.get(id):byId.get(id));
 const current=()=>articleFor(state.id);
 function progress(){
   if(!lessons.has(state.id))lessons.set(state.id,{step:0,visited:new Set(),revealed:new Set(),answers:new Map(),answerFirst:Math.random()<.5,water:100});
   return lessons.get(state.id);
 }
 function loadArticle(id){
   if(articleRequests.has(id))return articleRequests.get(id);
   if(!Object.hasOwn(articleFiles,id))return Promise.reject(new Error('Article path missing'));
   const request=fetch(articleFiles[id],{cache:'no-cache'}).then(response=>{
     if(!response.ok)throw new Error('Article request failed: '+response.status);
     return response.json();
   }).then(article=>{
     const summary=byId.get(id);
     const content=summary.type==='substance'?article?.levels:isSpecies(summary)?article?.features:article?.steps;
     if(article?.id!==id||article.type!==summary.type||!Array.isArray(content)){
       throw new Error('Unexpected article payload: '+id);
     }
     loadedArticles.set(id,article);
   }).finally(()=>articleRequests.delete(id));
   articleRequests.set(id,request);
   return request;
 }
 function loadMapScript(src){
   if(!mapScripts.has(src))mapScripts.set(src,new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.src=src;
     script.onload=()=>resolve();
     script.onerror=()=>{
       mapScripts.delete(src);
       script.remove();
       reject(new Error('Map script unavailable'));
     };
     document.head.append(script);
   }));
   return mapScripts.get(src);
 }
 function ensureLocations(){
   if(locations)return Promise.resolve();
   if(mapRequest)return mapRequest;
   if(!deferredMapScripts?.length)return Promise.reject(new Error('Map scripts not configured'));
   if(mapError){mapError=false;refreshMapView();}
   mapRequest=Promise.all(deferredMapScripts.slice(0,-1).map(loadMapScript))
     .then(()=>loadMapScript(deferredMapScripts.at(-1)))
     .then(()=>{
       const api=window.NomadLocations;
       if(!api)throw new Error('Location settings unavailable');
       api.init(onLocationChange);
       locations=api;
     }).catch(error=>{
       mapError=true;
       throw error;
     }).finally(()=>{
       mapRequest=undefined;
       refreshMapView();
     });
   return mapRequest;
 }
 function needsLocations(){
   return state.collection?.id==='nearby'||Boolean(state.collection?.selected)||
     (!state.collection&&byId.get(state.id)?.type==='resource');
 }
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const image=(src,alt,cls='')=>'<img class="'+cls+'" src="'+esc(src)+'" alt="'+esc(alt)+'">';
 const category=a=>a.atomicNumber?ui('elementSheet'):a.type==='substance'?locale.t('category.substances'):
   a.type==='animal'?locale.t('category.animals'):ui('category.'+a.type);
 const hasLesson=a=>a?.format!=='atlas-levels-v1'&&a?.type!=='animal'&&!a?.atomicNumber;
 const isSpecies=a=>a.type==='resource'||a.type==='bird'||a.type==='animal';
 const langTag=entry=>'<span class="language-tag" title="'+esc(entry.label)+'">'+esc(entry.code.toUpperCase())+'</span>';
 const formatTaken=a=>isSpecies(a)?a.images?.[0]:a.images?.at(-1);
 const taxonomyOf=a=>a.taxonomy??(a.id==='coconut'?{
   order:'Arecales',family:'Arecaceae',genus:'Cocos',species:'Cocos nucifera'
 }:null);
 const taxonTree=window.NomadTaxonTree?.create(all,taxonomyOf);
 const scientificOf=a=>a.scientific||taxonomyOf(a)?.species;
 const scientificName=a=>{
   if(a.formula)return '<span class="scientific-name article-formula">'+esc(a.formula)+'</span>';
   const name=scientificOf(a);
   return name?'<a class="scientific-name" href="https://en.wikipedia.org/wiki/'+encodeURIComponent(name.replaceAll(' ','_'))+'" target="_blank" rel="noreferrer noopener" title="Википедия"><i lang="la">'+esc(name)+'</i> <span aria-hidden="true">↗</span></a>':'';
 };
 const familyRoute=family=>'family-'+family.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-');
 function collectionFor(id){
   if(id==='catalog')return {id,title:'Коллекция',entries:catalogEntries};
   if(taxonTree?.size&&(id==='taxonomy'||id.startsWith('taxonomy/'))){
     const selected=id.slice('taxonomy/'.length);
     return {id:'taxonomy',title:'Дерево растений',selected:taxonTree.contains(selected)?selected:null};
   }
   if(id==='nearby'){
     const location=locations?.current();
     const entries=location?['local','regional'].flatMap(kind=>catalogEntries.filter(a=>locations.match(a)===kind)):[];
     return {id,title:'Вокруг меня',entries,location};
   }
   if(id==='lawn'){
     const group=groups.get(id);
     if(!group)return null;
     const entries=group.articleIds.map(articleId=>byId.get(articleId)).filter(Boolean);
     return {id,title:group.title,entries};
   }
   if(!id.startsWith('family-'))return null;
   const entries=all.filter(a=>{
     const family=taxonomyOf(a)?.family;
     return family&&familyRoute(family)===id;
   });
   return entries.length?{id,title:taxonomyOf(entries[0]).family,entries,family:true}:null;
 }
 const articleHref=a=>'#'+encodeURIComponent(a.id);
 function articleLink(a,inTree=false){
   const primary=names.primary(a);
   const href=inTree&&taxonTree.contains(a.id)?'#taxonomy/'+encodeURIComponent(a.id):articleHref(a);
   return '<a href="'+href+'" lang="'+primary.code+'">'+esc(primary.name)+'</a>';
 }
 function nav(){
   const pinned=state.collection?[]:all.filter(a=>a.id==='coconut'||a.id==='sea-salt');
   const shortcuts=[['catalog','catalogue'],['nearby','nearby']];
   if(groups.has('lawn'))shortcuts.push(['lawn','lawnPlants']);
   if(taxonTree?.size)shortcuts.push(['taxonomy','taxonomyTree']);
   const links=shortcuts.map(([id,key])=>
     '<a href="#'+id+'" aria-current="'+(state.collection?.id===id?'page':'false')+'">'+esc(ui(key))+'</a>'
   ).join('');
   $('#catalog-nav').innerHTML=pinned.map(a=>{
     const primary=names.primary(a);
     const art=formatTaken(a);
     return '<a class="catalog-card'+(art?'':' text-only')+'" data-id="'+esc(a.id)+'" href="'+articleHref(a)+'" aria-current="'+(!state.collection&&a.id===state.id?'page':'false')+'">'+(art?image(art,''):'')+'<span><small>'+category(a)+'</small><strong lang="'+primary.code+'">'+esc(primary.name)+'</strong></span></a>';
   }).join('')+'<div class="catalog-shortcuts">'+links+'<a href="contribute.html">'+esc(ui('contribute'))+'</a></div>';
 }
  function focusPage({focus,sectionId}){
    const section=sectionId&&document.getElementById(sectionId);
    if(section)section.scrollIntoView();
    else if(focus)$(state.mode==='learn'&&current()?'#lesson h1':'#reading h1')?.focus({preventScroll:true});
  }
  function showPage(id,collection,destination={}){
    const revision=++pageRevision;
    for(const dialog of [$('#print-dialog'),$('#poster-dialog')])if(dialog.open)dialog.close();
   if(collection){
     if(!state.collection)state.articleBack=state.id;
   }else{
     if(state.collection)state.collectionBack=state.collection;
     else if(state.id!==id)state.collectionBack=null;
     state.id=id;
   }
   state.collection=collection;
   state.mode=!hasLesson(byId.get(id))?'read':destination.mode??'read';
   state.returnToArticle=null;
    state.articleError=false;
    const ready=Boolean(collection||current());
    if(collection?.selected&&articleFor(collection.selected))advanceCard(collection.selected,'seen');
    else if(ready&&!collection)advanceCard(id,'seen');
   nav();render();
   window.scrollTo({top:0,left:0,behavior:collection?.selected?'instant':'auto'});
    const sheet=collection?.selected&&$('#reading [data-taxon-details]');
    if(sheet&&destination.focus)sheet.focus({preventScroll:true});
    else focusPage(destination);
    if(!locations&&deferredMapScripts&&needsLocations())ensureLocations().catch(()=>{});
    if(ready)return;
    loadArticle(id).then(()=>{
      if(revision!==pageRevision)return;
      const hadFocus=$('#reading').contains(document.activeElement)||document.activeElement===document.body;
      advanceCard(id,'seen');
      render();
      focusPage({...destination,focus:destination.focus&&hadFocus});
    },()=>{
      if(revision!==pageRevision)return;
      const hadFocus=$('#reading').contains(document.activeElement);
      state.articleError=true;
      render();
      if(hadFocus)$('#reading [data-retry-article]')?.focus({preventScroll:true});
    });
 }
 function selectFromHash(event){
   const id=location.hash.slice(1)||'catalog';
   const collection=collectionFor(id);
   const lessonId=id.startsWith('learn/')&&id.slice('learn/'.length);
   if(lessonId&&byId.has(lessonId)){
     showPage(lessonId,null,{focus:Boolean(event),mode:'learn'});
     return;
   }
   const article=byId.get(id);
   showPage(article?.id||all[0].id,collection,{focus:Boolean(event)});
 }
 function readSources(a){
   if(!a.sources?.length)return '';
   const links=a.sources.map(s=>'<li><a href="'+esc(s.url)+'" target="_blank" rel="noreferrer noopener">'+esc(s.label)+'</a></li>').join('');
   const note=(formatTaken(a)?ui('illustration')+'. ':'')+'NOMAD101 · '+edition()+'.';
   return '<section class="sources"><h3>'+ui('sources')+'</h3><ul>'+links+'</ul><p class="source-note">'+note+'</p></section>';
 }
 function backLink(href,label){
   return '<a class="page-back" href="'+href+'">← '+esc(label)+'</a>';
 }
 function collectionTiles(entries){
   return '<ul class="collection-tiles">'+entries.map(a=>{
     const primary=names.primary(a);
     const latin=scientificOf(a);
     const detail=latin?'<i lang="la">'+esc(latin)+'</i>':'<span>'+category(a)+'</span>';
     return '<li><a href="'+articleHref(a)+'"><strong lang="'+primary.code+'">'+esc(primary.name)+'</strong>'+detail+'</a></li>';
   }).join('')+'</ul>';
 }
 function locationNote(a){
   return 'Запись по ботаническому району';
 }
  function mapNotice(target){
    return mapError
      ?'<p role="alert">Не удалось загрузить '+target+'.</p><button type="button" class="outline" data-retry-map>Повторить</button>'
      :'<p role="status">Загружаем '+target+'…</p>';
  }
  function collectionPage(collection,deckMarkup){
    const from=byId.get(state.articleBack);
   const back=collection.id==='catalog'?''
     :from?backLink(articleHref(from),names.primary(from).name):backLink('#catalog','К коллекции');
   const title=collection.family?'Семейство '+collection.title:collection.title;
   const related=collection.examples?.length
     ?'<section class="section"><h2>Связанные статьи</h2>'+collectionTiles(collection.examples)+'</section>':'';
   const nearby=collection.id==='nearby';
   let note='';
    if(collection.id==='lawn')note='<p class="lead collection-intro">Виды, которые можно искать на лужайках и по краям садов. Присутствие в конкретном месте уточняют по наблюдениям.</p>';
    const locationPending=nearby&&deferredMapScripts&&!locations;
    if(nearby&&!locationPending) {
     const region=collection.location;
     const description=region
       ?'<strong>'+esc(region.label)+'</strong>. На карточках указан ботанический район. Район может включать несколько островов или территорий.'
       :'Выбери место, чтобы увидеть связанные с ним материалы.';
     note='<p class="lead collection-intro">'+description+'</p>';
   }
    const content=locationPending?'<div class="nearby-empty">'+mapNotice('данные районов')+'</div>':nearby&&!collection.entries.length
     ?'<div class="nearby-empty">'+(collection.location?'<p>Для выбранного места пока нет карточек с географической привязкой. <a href="#catalog">Открыть общую коллекцию</a>.</p>':'')+
       '<button type="button" class="outline" data-pick-location>'+ (collection.location?'Выбрать другое место':'Выбрать место') +'</button></div>'
      :deckMarkup;
   const treeClass=collection.id==='taxonomy'?' taxonomy-page':'';
   const desk=collection.id==='catalog'?'<p class="article-links"><a href="expedition/table/">Открыть стол коллекционера →</a><a href="expedition/table/?scene=sea-salt">Соляные пруды →</a></p>':'';
   return '<article class="article collection'+treeClass+'"><header class="article-head">'+back+'<h1 tabindex="-1">'+esc(title)+'</h1>'+note+desk+'</header>'+
     '<div class="article-body">'+content+related+'</div></article>';
 }
 const overviewEdition=a=>window.NOMAD_ARTICLE_LANGUAGES?.extras?.[a.id]?.overview?.[contentLanguage(a)];
 function header(a,inTree=false,depth=null){
   const primary=readerName(a);
   const scientific=a.formula?'':scientificName(a);
   const parent=state.collectionBack;
   const parentRoute=parent?.id==='taxonomy'&&parent.selected?'taxonomy/'+encodeURIComponent(parent.selected):parent?.id;
   const back=parent&&!inTree?backLink('#'+parentRoute,parent.id==='catalog'?ui('catalogue'):parent.title):'';
   const label=formatTaken(a)?category(a):ui('draft');
   const edition=overviewEdition(a);
   const brief=edition?.summary ?? (depth!==null?plantDepth.summary(a.id):a.summary);
   const lead=(depth!==null?'<p class="plant-depth-label">'+ui('levelZero')+'</p>':'')+
     (brief?'<p class="lead">'+esc(edition?.full??brief)+'</p>':'')+(depth!==null?plantDepth.controls(depth):'');
   return '<header class="article-head">'+back+'<div class="eyebrow"><span>'+label+'</span>'+langTag(primary)+'</div><h1 tabindex="-1" lang="'+primary.code+'">'+esc(primary.name)+'</h1>'+
       (a.formula && !(a.atomicNumber && (edition?.full??brief)?.startsWith(a.formula+' '))?'<p class="substance-formula">'+scientificName(a)+'</p>':'')+
       (scientific?'<div class="subnames">'+scientific+'</div>':'')+readerLanguage(a)+lead+'</header>';
 }
 const useCards=items=>items.map(x=>'<div class="use"><h3>'+esc(x.label)+'</h3><p>'+esc(x.body)+'</p></div>').join('');
 function banner(a,inTree=false){
   if(!hasLesson(a))return '';
   const label=ui(a.id==='coconut'?'identifyPalm':isSpecies(a)?'studyFeatures':
     a.type==='substance'?'studyLattice':'studyEvaporation');
   const action=inTree?'<a class="start-lesson" href="#learn/'+encodeURIComponent(a.id)+'">'+label+' →</a>'
     :'<button type="button" class="start-lesson">'+label+' →</button>';
   return '<div class="learn-banner">'+action+'</div>';
 }
 function warnings(a){return a.warning?'<div class="warning"><strong>'+ui('warning')+'</strong>'+esc(a.warning)+'</div>':'';}
 function taxonomyMarkup(a){
   const taxonomy=taxonomyOf(a);
   if(!taxonomy)return '';
   const ranks=['order','family','genus','species'];
   const fields=ranks.filter(key=>taxonomy[key]).map(key=>{
     const value=esc(taxonomy[key]);
     const name=key==='family'?'<a href="#'+familyRoute(taxonomy.family)+'">'+value+'</a>'
       :key==='genus'||key==='species'?'<i>'+value+'</i>':value;
     return '<div><dt>'+ui('taxon.'+key)+'</dt><dd lang="la">'+name+'</dd></div>';
   });
   return '<dl class="taxonomy" aria-label="'+ui('taxonomy')+'">'+fields.join('')+'</dl>';
 }
 function resourceArt(a){
   const art=formatTaken(a);
   if(!art)return '';
   const alt=a.imageAlt||ui('illustrationLabel',{title:a.title});
   const caption=a.illustration?.rightsStatus==='local-preview-only'
     ? locale.t('reader.previewArt')+' · '+a.illustration.credit : ui('illustration');
   return '<figure class="hero-art">'+image(art,alt)+'<figcaption>'+esc(caption)+'</figcaption></figure>';
 }
 function resourceUses(a){
   if(!a.uses?.length)return '';
    const lawn=groups.get('lawn')?.articleIds.includes(a.id);
    const title=esc(overviewEdition(a)?.usesLabel)||ui(a.type==='bird'?'lifestyle':lawn?'observation':a.id==='coconut'?'palmUses':'plantUses');
   const uses=a.uses.map(x=>'<div><dt>'+esc(x.label)+'</dt><dd>'+esc(x.body)+'</dd></div>').join('');
   return '<section class="section"><h2>'+title+'</h2><dl class="resource-uses">'+uses+'</dl></section>';
 }
 function resourceRegion(a){
   if(!a.region)return '';
   const title=a.regionTitle||ui('regionalExample');
   const sample=a.localSample?'<p class="bird-sample">'+esc(ui('localRecords',{count:a.localSample.records}))+'</p>':'';
   return '<section class="region"><h2>'+esc(title)+'</h2><p>'+esc(a.region)+'</p>'+sample+'</section>';
 }
 function resourceRelations(a,inTree){
   const related=all.filter(other=>isSpecies(other)&&other.id!==a.id&&a.relatedIds?.includes(other.id));
   if(!related.length)return '';
   return '<section class="section"><h2>'+ui('relatedArticles')+'</h2><ul class="related-list">'+related.map(other=>'<li>'+articleLink(other,inTree)+'</li>').join('')+'</ul></section>';
 }
  function rangeMarkup(a){
    if(deferredMapScripts&&!locations)return '<div class="article-request">'+mapNotice('карту')+'</div>';
    return maps.markup(a.id,locations?.mapView(a));
  }
  function retryMap(){
    ensureLocations().catch(()=>{});
  }
  function bindRange(article,replace=false){
    const host=$('#reading [data-article-range]');
    if(!host)return;
    const hadFocus=host.contains(document.activeElement);
    if(replace)host.innerHTML=rangeMarkup(article);
    maps.bind(host.querySelector('.range-map'));
    host.querySelector('[data-retry-map]')?.addEventListener('click',retryMap);
    if(replace&&hadFocus){
      const button=host.querySelector('button');
      const title=host.closest('section')?.querySelector('h2');
      if(!button&&title)title.tabIndex=-1;
      (button||title)?.focus({preventScroll:true});
    }
  }
  function refreshMapView(){
    if(state.collection?.id==='nearby'){
      const hadFocus=$('#reading').contains(document.activeElement);
      state.collection=collectionFor('nearby');
      render();
      if(hadFocus)($('#reading [data-retry-map]')||$('#reading h1'))?.focus({preventScroll:true});
    }else{
      const article=state.collection?articleFor(state.collection.selected):current();
      if(article?.type==='resource')bindRange(article,true);
    }
  }
  function onLocationChange(){
    deckViews.delete('nearby');
    refreshMapView();
  }
 function printOverview(a){
   const lang=contentLanguage(a);
   const edition=overviewEdition(a);
   if(!edition)return '';
   const facts=[...new Set(edition.facts??[])].filter(t=>t && t!==(edition.full??edition.summary));
   const sizes=window.NOMAD_TABLE_PLANT_MODELS?.[a.id]?.facts;
   const number=new Intl.NumberFormat(lang);
   const readings=sizes?.measurements??[];
   const print=readings.map(m=>{
     const context=m.context?.[lang]??articleLanguage.heightContext(a.id,m.id);
     if(m.form==='can_reach_or_exceed' && context)return esc(context.replace(/\.$/u,''));
     const label=ui(m.kind==='stem_length'?'shootLength':'height');
     const value=Number.isFinite(m.min) ? number.format(m.min)+'–'+number.format(m.max) :
       ui(m.form==='exceptional_upper'?'exceptionalHeight':'upTo')+' '+number.format(m.value);
     if(m.form==='exceptional_upper' && !context && readings.some(row=>row.kind===m.kind && row!==m)){
       return value[0].toLocaleUpperCase(lang)+value.slice(1)+'&nbsp;'+ui('heightUnit');
     }
     return esc(context??label)+' — '+(m.approximate?'≈ ':'')+value+'&nbsp;'+ui('heightUnit');
   });
   const sources=(sizes?.sources??[]).filter(s=>readings.some(row=>row.sourceIds.includes(s.id))&&s.url.startsWith('https://'))
     .map(s=>'<a href="'+esc(s.url)+'">'+esc(s.title.split(',')[0])+'</a>');
   return '<section class="print-overview"><p>'+facts.map(esc).join(' ')+'</p>'+
     (print.length?'<p>'+print.join('. ')+'. '+sources.join(' · ')+'</p>':'')+'</section>';
 }
 function resource(a,inTree=false){
   const art=resourceArt(a);
   const features=a.features.map((x,i)=>'<div class="feature"><span class="badge" aria-hidden="true">'+String(i+1).padStart(2,'0')+'</span><div><h3>'+esc(x.label)+'</h3><p>'+esc(x.body)+'</p></div></div>').join('');
   const featureList='<div class="feature-list">'+features+'</div>';
   const comparison=a.compare?'<div class="note">'+esc(a.compare)+'</div>':'';
   const habitat=a.habitat?'<section class="section habitat"><h2>'+ui(a.type==='bird'?'birdRange':'plantRange')+'</h2><p class="intro">'+esc(a.habitat)+'</p>'+
     (a.type==='resource'?'<div data-article-range>'+rangeMarkup(a)+'</div>':'')+'</section>':'';
   const depth=plantDepth?.summary(a.id)?plantDepth.selected(a.id):null;
   const treeLink=!inTree&&taxonTree?.contains(a.id)?'<p class="taxon-entry-link"><a href="#taxonomy/'+encodeURIComponent(a.id)+'">'+ui('plantTree')+' →</a>'+(a.id==='maize'?' · <a href="expedition/table/?card=maize">'+ui('onDesk')+' →</a>':'')+'</p>':'';
   const uses=resourceUses(a),warning=warnings(a);
   // A depth reader hides the botany section at its lowest setting. Keep
   // its screen warning independent, but print it next to the uses.
   const inlineNotice=depth===null?warning:warning?'<div class="depth-print-notice">'+warning+'</div>':'';
   const applications=uses && warning?'<div class="application-notice">'+uses+inlineNotice+'</div>':uses+inlineNotice;
   const context=taxonomyMarkup(a)+(depth===null?treeLink:'')+applications;
   const fieldNotes=habitat+resourceRegion(a)+resourceRelations(a,inTree);
   const lesson=banner(a,inTree);
   const sources=readSources(a);
   const body=depth===null
     ?'<div class="resource-hero'+(art?'':' text-only')+'">'+art+'<section><h2>'+ui('identify')+'</h2>'+featureList+comparison+lesson+'</section></div>'+printOverview(a)+context+fieldNotes+sources
     :printOverview(a)+'<div class="plant-depth-overview">'+art+treeLink+'</div>'+plantDepth.markup(depth,{
       botany:{features:featureList,context},observation:{comparison,context:fieldNotes+sources},
     })+(warning?'<div class="depth-screen-notice">'+warning+'</div>':'')+lesson;
   return '<article class="article">'+header(a,inTree,depth)+'<div class="article-body" lang="'+contentLanguage(a)+'">'+body+'</div></article>';
 }
 function animal(a){
   const blocks=a.features.map(({id,label,body})=>'<section class="section" data-fauna-block="'+esc(id)+'"><h2>'+esc(label)+'</h2><p>'+esc(body)+'</p></section>').join('');
   return '<article class="article">'+header(a)+'<div class="article-body" lang="'+contentLanguage(a)+'">'+
     '<div class="resource-hero">'+resourceArt(a)+'<div>'+blocks+'</div></div>'+readSources(a)+'</div></article>';
 }
 function element(a){
   const section=a.levels[0].sections[0];
   const edition=overviewEdition(a);
   const paragraphs=edition?.facts??section.paragraphs;
   const topics=(edition?.topics??[]).map(topic=>
     '<section class="section"><h2>'+esc(topic.title)+'</h2>'+
     topic.paragraphs.map(line=>'<p>'+esc(line)+'</p>').join('')+'</section>').join('');
   const world='expedition/table/?card='+encodeURIComponent(a.id)+'&article=1';
   const art=formatTaken(a);
   return '<article class="article substance-article">'+header(a)+'<div class="article-body" lang="'+contentLanguage(a)+'">'+
     '<p class="article-links"><a href="'+world+'">'+ui('onDesk')+' →</a></p>'+
     '<div class="substance-overview'+(topics?' with-topics':'')+'"><figure class="hero-art">'+image(art,a.imageAlt)+(topics?'':'<figcaption>'+esc(a.imageAlt)+'</figcaption>')+'</figure>'+
     '<section class="section">'+(edition?'':'<p class="kicker">'+locale.t('reader.level',{number:0})+'</p><h2>'+esc(section.title)+'</h2>')+
     paragraphs.map(line=>'<p>'+esc(line)+'</p>').join('')+'</section></div>'+topics+readSources(a)+'</div></article>';
 }
 function substance(a){
   const world='expedition/table/?card='+encodeURIComponent(a.id);
   const links='<p class="article-links"><a href="'+world+'">'+ui('onDesk')+' →</a><a href="#sea-salt">'+esc(locale.name(byId.get('sea-salt')).name)+' →</a></p>';
   const scheme='<figure class="hero-art substance-art">'+image(formatTaken(a),a.imageAlt)+
     '<figcaption>'+ui('schemeCaption')+'</figcaption></figure>';
   const [overview,...levels]=a.levels.map(({level,sections})=>'<section class="section"><p class="kicker">'+locale.t('reader.level',{number:level})+'</p>'+
     sections.map(({title,paragraphs})=>'<h2>'+esc(title)+'</h2>'+paragraphs.map(text=>'<p>'+esc(text)+'</p>').join('')).join('')+'</section>');
   const elements='<section class="section"><h2>'+ui('elements')+'</h2><dl class="resource-uses">'+a.elements.map(element=>
     '<div><dt>'+esc(element.title)+' · '+esc(element.symbol)+'</dt><dd>'+ui('elementPosition',{number:element.atomicNumber,group:element.group,period:element.period})+
     '. '+esc(element.description)+'</dd></div>').join('')+'</dl></section>';
   return '<article class="article substance-article">'+header(a)+'<div class="article-body">'+links+
     '<div class="substance-overview">'+scheme+overview+'</div>'+levels.join('')+elements+banner(a)+readSources(a)+'</div></article>';
 }
 function salt(a){
   const copy=extra('sea-salt');
   const steps=a.steps.map((x,i)=>'<section class="step-card"><div class="step-photo">'+image(x.image,x.title)+'</div><div class="step-copy"><p class="step-number">'+ui('step',{step:String(i+1).padStart(2,'0')})+'</p><h3>'+esc(x.title)+'</h3><p>'+esc(x.action)+'</p><p class="why"><b>'+ui('why')+':</b> '+esc(x.why)+'</p></div></section>').join('');
   const compoundHref=byId.has('sodium-chloride')?'expedition/table/?card=sodium-chloride':'chemistry/index.html#sodium-chloride';
   const ponds='<section class="section"><h2>'+esc(copy?.reader.ponds??'Солнечные соляные пруды')+'</h2><p class="intro">'+esc(copy?.reader.pondsBody??'В прудах рассол последовательно сгущается, затем соль кристаллизуется.')+'</p><p class="article-links"><a href="expedition/table/?scene=sea-salt">'+esc(copy?.foldout.sceneLink??'Открыть пруды на столе')+' →</a><a href="'+compoundHref+'">'+esc(copy?.reader.saltLink??'Хлорид натрия (NaCl)')+' →</a></p></section>';
   return '<article class="article">'+header(a)+'<div class="article-body"><h2>'+ui('principle')+'</h2><div class="principle">'+useCards(a.principle)+'</div><p class="intro">'+esc(a.explanation)+'</p>'+banner(a)+ponds+'<section class="section"><h2>'+esc(copy?.reader.stages??ui('stages'))+'</h2>'+(a.region?'<p class="intro">'+esc(a.region)+'</p>':'')+'<div class="steps">'+steps+'</div></section><section class="section"><h2>'+ui('materials')+'</h2><div class="use-grid">'+useCards(a.materials)+'</div></section>'+warnings(a)+readSources(a)+'</div></article>';
 }
 async function taxonDetails(host,id){
   try{
     if(!articleFor(id)){
       host.innerHTML='<p class="taxon-sheet-status" role="status">Загружаем статью…</p>';
       await loadArticle(id);
     }
   }catch{
     if(!host.isConnected)return;
     host.innerHTML='<div class="taxon-sheet-status"><p role="alert">Не удалось загрузить статью.</p><button type="button" class="outline">Повторить</button></div>';
     host.querySelector('button').addEventListener('click',()=>taxonDetails(host,id));
     return;
   }
   if(!host.isConnected)return;
   const article=articleFor(id);
   if(advanceCard(id,'seen')){
     const card=document.getElementById('taxon-'+id);
     if(card)deck.updateCardStatus(card,cardLevel(id));
   }
   host.innerHTML=resource(article,true);
   bindRange(article);
   plantDepth?.bind(host,id);
 }
 function render(){
    const reading=$('#reading');
    const a=state.collection?null:current();
    document.body.classList.toggle('is-collection',Boolean(state.collection));
    document.body.classList.toggle('is-taxonomy',state.collection?.id==='taxonomy');
    $('.toolbar').hidden=!a;
   if(state.collection){
      const {id,entries,title}=state.collection;
      const collectionDeck=id==='taxonomy'?null:deck.create({articles:entries,primary:names.primary,progress:cardLevel,
        locationNote:id==='nearby'?locationNote:undefined,...deckViews.get(id)});
      document.title=title+' · Nomad101';
      const treeView=id==='taxonomy'?{primary:names.primary,progress:cardLevel,selected:state.collection.selected,details:taxonDetails}:null;
      const markup=collectionDeck?.markup??taxonTree.markup(treeView);
      reading.innerHTML=collectionPage(state.collection,markup);
      collectionDeck?.bind(reading,{onChange:filters=>deckViews.set(id,filters)});
      reading.querySelector('[data-pick-location]')?.addEventListener('click',()=>$('#location-settings').click());
      reading.querySelector('[data-retry-map]')?.addEventListener('click',retryMap);
      reading.hidden=false;
      if(treeView)taxonTree.bind(reading,treeView);
     $('#lesson').hidden=true;
     return;
   }
    if(!a){
      const summary=byId.get(state.id);
      document.title=readerName(summary).name+' · Nomad101';
      const status=state.articleError
        ?'<p role="alert">'+ui('loadError')+(location.protocol==='file:'?' '+ui('localHTTP'):'')+'</p><button type="button" class="outline" data-retry-article>'+ui('retry')+'</button>'
        :'<p role="status">'+ui('loadingArticle')+'</p>';
      reading.innerHTML='<article class="article">'+header(summary)+'<div class="article-body article-request">'+status+'</div></article>';
      reading.querySelector('[data-retry-article]')?.addEventListener('click',()=>showPage(summary.id,null,{focus:true,mode:state.mode}));
      reading.hidden=false;
      $('#lesson').hidden=true;
      return;
    }
   document.title=readerName(a).name+' · Nomad101';
    reading.innerHTML=a.atomicNumber?element(a):a.type==='substance'?substance(a):a.type==='animal'?animal(a):isSpecies(a)?resource(a):salt(a);
    bindRange(a);
    plantDepth?.bind(reading,a.id);
    reading.querySelector('.start-lesson')?.addEventListener('click',()=>mode('learn',true));
   $('#poster-btn').hidden=!formatTaken(a);
   $('#read-tab').classList.toggle('active',state.mode==='read');
   $('#learn-tab').classList.toggle('active',state.mode==='learn');
   $('#learn-tab').hidden=!hasLesson(a);
   $('#read-tab').setAttribute('aria-pressed',String(state.mode==='read'));
   $('#learn-tab').setAttribute('aria-pressed',String(state.mode==='learn'));
    reading.hidden=state.mode!=='read';$('#lesson').hidden=state.mode!=='learn';
   if(state.mode==='learn') renderLesson();
 }
 function mode(m,fromArticle=false){
    if(m===state.mode||state.collection||!current()||(m==='learn'&&!hasLesson(current())))return;
   if(m==='learn')state.returnToArticle=fromArticle?window.scrollY:null;
   if(m==='read'&&location.hash==='#learn/'+encodeURIComponent(state.id))history.replaceState(null,'',articleHref(current()));
   state.mode=m;render();
   if(m==='learn'){
     $('#lesson h1').focus({preventScroll:true});
     window.scrollTo(0,0);
     return;
   }
   const from=state.returnToArticle;
   const target=from===null?$('#read-tab'):$('#reading .start-lesson');
   target.focus({preventScroll:true});
   window.scrollTo(0,from??0);
   state.returnToArticle=null;
 }
 function quizChoices(q){
   const options=[{text:q.alternative,correct:false},{text:q.answer,correct:true}];
   if(q.answerFirst)options.reverse();
   return '<div class="choices">'+options.map(x=>'<button class="choice" type="button" data-correct="'+x.correct+'" aria-pressed="false">'+esc(x.text)+'</button>').join('')+'</div><div class="feedback" role="status"></div>';
 }
 function quizBlock(q){
   return '<h2>'+esc(q.question)+'</h2>'+quizChoices(q);
 }
 function bindQuiz(q,step){
   const host=$('#lesson'),buttons=[...host.querySelectorAll('.choice')],fb=host.querySelector('.feedback');
   const lesson=progress();
   function showAnswer(){
     const answer=lesson.answers.get(step);
     if(answer===undefined)return;
     for(const button of buttons){
       const selected=button.dataset.correct===String(answer);
       button.setAttribute('aria-pressed',String(selected));
       button.classList.toggle('correct',selected&&answer);
       button.classList.toggle('wrong',selected&&!answer);
     }
     fb.textContent=answer?ui('correct')+' '+q.feedback:q.hint;
   }
   for(const button of buttons)button.addEventListener('click',()=>{
     lesson.answers.set(step,button.dataset.correct==='true');
     showAnswer();
     if(trackStudy())fb.textContent+=' '+ui('mastered');
   });
   showAnswer();
 }
 function modelBlock(){
   const dots=Array.from({length:18},(_,i)=>'<span class="salt-dot" style="left:'+((i%6+.65)*16)+'%;bottom:'+((Math.floor(i/6)+.6)*30)+'%"></span>').join('');
   return '<p class="kicker">'+ui('discover')+'</p><h2>'+ui('evaporationTitle')+'</h2><p class="lesson-lead">'+ui('evaporationIntro')+'</p><div class="model"><div class="vessel-wrap"><div class="vessel" aria-hidden="true"><div class="water" id="water-fill">'+dots+'</div></div><span class="legend">● '+ui('evaporationParticles')+'</span></div><div><label for="water-input">'+ui('evaporationWater')+': <output id="water-label">100%</output></label><input id="water-input" type="range" min="25" max="100" step="5" value="100"><p class="readout">×<output id="density-label">'+new Intl.NumberFormat(articleLanguage.primary(),{minimumFractionDigits:2}).format(1)+'</output></p><p>'+ui('evaporationDensity')+'</p><small>'+ui('evaporationNote')+'</small></div></div><div class="note" style="margin-top:16px" aria-live="polite" id="model-message">'+ui('evaporationStart')+'</div>';
 }
 function bindModel(){
   const range=$('#water-input');
   const lesson=progress();
   const ratio=new Intl.NumberFormat(articleLanguage.primary(),{minimumFractionDigits:2,maximumFractionDigits:2});
   function updateModel(){
     const v=Number(range.value);lesson.water=v;$('#water-fill').style.height=v+'%';$('#water-label').value=v+'%';$('#density-label').value=ratio.format(100/v);
     $('#model-message').textContent=ui(v===100?'evaporationStart':'evaporationChange');
   }
   range.value=lesson.water;
   range.addEventListener('input',updateModel);
   if(lesson.water!==100)updateModel();
 }
 function lessonCount(a){
   if(a.type==='substance')return a.questions.length;
   return isSpecies(a)?a.features.length+1:a.steps.length+2;
 }
 function trackStudy(){
   const a=current(),lesson=progress(),size=lessonCount(a);
   if(lesson.visited.size!==size)return false;
   advanceCard(a.id,'learned');
   const allAnswered=Array.from({length:size},(_,index)=>index)
     .every(index=>!lessonQuiz(a,index)||lesson.answers.get(index)===true);
   return allAnswered&&advanceCard(a.id,'verified');
 }
 function lessonQuiz(a,i){
   if(a.type==='substance')return {...a.questions[i],answerFirst:lessons.get(a.id).answerFirst};
   const coconutLesson=coconutText('lesson');
   if(a.id==='coconut'&&i===0)return {...leafQuiz,...coconutLesson?.leafQuiz};
   if(i!==lessonCount(a)-1)return null;
   if(a.id==='coconut')return {...a.quiz,answerFirst:true,hint:coconutLesson?.finalQuizHint??'Перистые листья и рубцы на стволе встречаются у разных пальм. Поищи дополнительный признак.'};
   const hint=a.id==='sea-salt'?ui('evaporationHint'):a.quiz.hint||a.quiz.feedback||ui('reviewFeatures');
   return {...a.quiz,answerFirst:lessons.get(a.id).answerFirst,hint};
 }
 function lessonScene(a,i,q){
   if(a.type==='substance')return '<figure class="hero-art substance-art">'+image(formatTaken(a),a.imageAlt)+'</figure>'+quizBlock(q);
   if(isSpecies(a)){
     if(i===a.features.length)return quizBlock(q);
     const x=a.features[i];
     const observation=a.id==='coconut'&&formatTaken(a)?{...coconutObservations[i],...coconutText('lesson')?.coconutObservations[i]}:null;
     if(!observation)return '<section class="lesson-feature"><h2>'+esc(x.label)+'</h2><p>'+esc(x.body)+'</p></section>';
     const answer=q?'<div class="observation-options">'+quizChoices(q)+'</div>':'<details class="observation-answer"'+(progress().revealed.has(i)?' open':'')+'><summary>'+ui('explanation')+'</summary><p>'+esc(observation.explanation||x.body)+'</p></details>';
     return '<div class="observation"><div class="observation-prompt"><h2>'+esc(q?.question||x.label)+'</h2><p>'+esc(q?.prompt||observation.prompt)+'</p></div><figure class="lesson-art observation-art '+observation.part+'">'+image(a.images[0],observation.alt)+'</figure>'+answer+'</div>';
   }
   if(i===0)return modelBlock();
   if(q)return quizBlock(q);
   const x=a.steps[i-1];
   return '<div class="lesson-action"><figure class="lesson-art">'+image(x.image,x.title)+'</figure><div class="lesson-copy"><p class="kicker">'+ui('step',{step:String(i).padStart(2,'0')})+'</p><h2>'+esc(x.title)+'</h2><p>'+esc(x.action)+'</p><div class="note"><b>'+ui('why')+':</b> '+esc(x.why)+'</div></div></div>';
 }
 function renderLesson(focusStep=false){
   const a=current(),n=lessonCount(a),lesson=progress(),i=lesson.step;
   const q=lessonQuiz(a,i), primary=readerName(a);
   lesson.visited.add(i);
   trackStudy();
   const bar=Array.from({length:n},(_,j)=>'<button type="button" aria-label="'+ui('step',{step:j+1})+(lesson.visited.has(j)&&j!==i?', '+ui('visited'):'')+'" data-step="'+j+'" class="'+(lesson.visited.has(j)?'passed':'')+'" aria-current="'+(j===i?'step':'false')+'"></button>').join('');
   $('#lesson').innerHTML='<div class="lesson"><div class="lesson-head"><div class="eyebrow"><span>'+ui('miniLesson')+'</span><span>'+ui('stepOf',{step:i+1,total:n})+'</span></div><div class="lesson-identity"><h1 tabindex="-1" lang="'+primary.code+'">'+esc(primary.name)+'</h1>'+scientificName(a)+'</div>'+readerLanguage(a)+'<div class="progress-bar" role="group" aria-label="'+ui('lessonNav')+'">'+bar+'</div></div><div class="lesson-body" lang="'+contentLanguage(a)+'">'+lessonScene(a,i,q)+'</div><div class="lesson-nav"><button type="button" id="prev-step" class="outline" '+(i===0?'disabled':'')+'>← '+ui('back')+'</button><button type="button" id="next-step" class="primary">'+(i===n-1?ui('toArticle'):ui('next')+' →')+'</button></div></div>';
   function goToStep(step){lesson.step=step;renderLesson(true);}
   $('#lesson').querySelectorAll('[data-step]').forEach(b=>b.addEventListener('click',()=>goToStep(Number(b.dataset.step))));
   $('#prev-step').addEventListener('click',()=>goToStep(i-1));
   $('#next-step').addEventListener('click',()=>{if(i===n-1)mode('read');else goToStep(i+1);});
   const explanation=$('#lesson details');
   if(explanation)explanation.addEventListener('toggle',()=>{
     if(explanation.open)lesson.revealed.add(i);
     else lesson.revealed.delete(i);
   });
   if(q)bindQuiz(q,i);
   if(a.id==='sea-salt'&&i===0)bindModel();
   if(focusStep){
     const heading=$('#lesson h2');
     heading.tabIndex=-1;
     heading.focus({preventScroll:true});
     const top=$('#lesson').getBoundingClientRect().top;
     if(top<0||top>window.innerHeight)$('#lesson').scrollIntoView({block:'start'});
   }
 }
 $('#read-tab').addEventListener('click',()=>mode('read'));
 $('#learn-tab').addEventListener('click',()=>mode('learn'));
 $('#catalog-nav').addEventListener('click',event=>{
   const link=event.target.closest('.catalog-card');
   if(link?.dataset.id===state.id&&link.hash===location.hash&&state.mode==='learn')mode('read');
 });
 window.addEventListener('hashchange',selectFromHash);
 $('#print-btn').addEventListener('click',()=>$('#print-dialog').showModal());
 $('#print-confirm').addEventListener('click',async()=>{
   const revision=pageRevision;
   const dialog=$('#print-dialog');
   if(!locations&&deferredMapScripts&&needsLocations()){
     const button=$('#print-confirm');
     button.disabled=true;
     try{await ensureLocations();}catch{}finally{button.disabled=false;}
   }
   if(revision!==pageRevision||!dialog.open)return;
   const paper=$('#print-dialog input[name=paper]:checked').value;
   $('#print-sheet').textContent='@page{size:'+paper+' portrait;margin:12mm}';
   dialog.close();
   setTimeout(()=>{if(revision===pageRevision)window.print();},60);
 });
 let posterSerial=0;
 async function drawPoster(){
   const serial=++posterSerial,a=current(),canvas=$('#poster-preview'),ctx=canvas.getContext('2d');
   if(!a||state.collection||!formatTaken(a))return;
   const square=$('#poster-dialog input[name=ratio]:checked').value==='square';
   canvas.width=1080;canvas.height=square?1080:1350;
   $('#poster-confirm').disabled=true;$('#poster-status').textContent=ui('preparing');
   const img=new Image();img.src=formatTaken(a);
   try{await img.decode()}catch{if(serial===posterSerial)$('#poster-status').textContent=ui('pngError');return}
   if(serial!==posterSerial||!$('#poster-dialog').open)return;
   try{
     const layout=window.NomadPoster.draw(ctx,{article:a,primary:names.primary(a),secondary:names.secondary(a),image:img,category:category(a)});
     $('#poster-status').textContent=canvas.width+' × '+canvas.height+' px'+(layout.suggestedFormat?' · '+ui('pngLong'):'');
   }catch(error){
     $('#poster-status').textContent=ui(error instanceof RangeError?'pngSize':'pngError');
     if(!(error instanceof RangeError))console.error(error);
     return;
   }
   $('#poster-confirm').disabled=false;
 }
 $('#poster-btn').addEventListener('click',()=>{$('#poster-dialog').showModal();drawPoster()});
 $('#poster-dialog').querySelectorAll('input[name=ratio]').forEach(r=>r.addEventListener('change',drawPoster));
 $('#poster-confirm').addEventListener('click',()=>{
   const id=state.id;
   try{$('#poster-preview').toBlob(blob=>{if(!blob){$('#poster-status').textContent=ui('pngError');return}const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='nomad101-'+id+'.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);$('#poster-status').textContent=ui('pngReady');},'image/png')}catch{$('#poster-status').textContent=ui('pngError');}
 });
 names.init(()=>{readerChrome();nav();render();});
 if(locations)locations.init(onLocationChange);
 else $('#location-settings').addEventListener('click',async event=>{
   const button=event.currentTarget;
   const notice=$('#location-availability');
   if(locations||button.getAttribute('aria-busy')==='true')return;
   const revision=pageRevision;
   button.setAttribute('aria-busy','true');
   notice.hidden=false;
   notice.textContent='Загружаем данные районов…';
   try{
     await ensureLocations();
     notice.hidden=true;
     if(revision===pageRevision)button.click();
   }catch{
     notice.textContent='Не удалось загрузить данные районов. Нажми «Место» ещё раз.';
   }finally{
     button.removeAttribute('aria-busy');
   }
 });
 selectFromHash();
}

