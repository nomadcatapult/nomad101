'use strict';
const $=s=>document.querySelector(s);
const data=window.NOMAD_CONTENT;
if(!data?.articles?.length){
  const fatal=$('#fatal');fatal.hidden=false;fatal.textContent='Контент ещё не собран. Запусти npm run build в папке Nomad101.';
}else start(data);
function start(data){
 const edition=data.mode==='release'?'открытая бета':'локальный прототип';
 $('#edition').textContent=edition;
 const state={id:null,collection:null,collectionBack:null,articleBack:null,mode:'read',returnToArticle:null};
 const all=data.articles;
 const featuredIds=['coconut','ornate-sunbird','sea-salt'];
 const catalogEntries=featuredIds.flatMap(id=>all.filter(a=>a.id===id))
   .concat(all.filter(a=>!featuredIds.includes(a.id)));
 const lessons=new Map(all.map(a=>[a.id,{step:0,visited:new Set(),revealed:new Set(),answers:new Map(),answerFirst:Math.random()<.5,water:100}]));
 const names=window.NomadLanguages;
 const maps=window.NomadRangeMap;
 const deck=window.NomadCollection;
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
 const current=()=>all.find(a=>a.id===state.id)||all[0];
 const progress=()=>lessons.get(state.id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const image=(src,alt,cls='')=>'<img class="'+cls+'" src="'+esc(src)+'" alt="'+esc(alt)+'">';
 const category=a=>({resource:'РАСТЕНИЯ',bird:'ПТИЦЫ',technology:'ТЕХНОЛОГИИ'})[a.type];
 const isSpecies=a=>a.type!=='technology';
 const langTag=entry=>'<span class="language-tag" title="'+esc(entry.label)+'">'+esc(entry.code.toUpperCase())+'</span>';
 const formatTaken=a=>isSpecies(a)?a.images?.[0]:a.images?.at(-1);
 const taxonomyOf=a=>a.taxonomy??(a.id==='coconut'?{
   order:'Arecales',family:'Arecaceae',genus:'Cocos',species:'Cocos nucifera'
 }:null);
 const scientificOf=a=>a.scientific||taxonomyOf(a)?.species;
 const scientificName=a=>{
   const name=scientificOf(a);
   return name?'<a class="scientific-name" href="https://en.wikipedia.org/wiki/'+encodeURIComponent(name.replaceAll(' ','_'))+'" target="_blank" rel="noreferrer noopener" title="Википедия"><i lang="la">'+esc(name)+'</i> <span aria-hidden="true">↗</span></a>':'';
 };
 const familyRoute=family=>'family-'+family.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-');
 const isAmed=a=>a.locality==='amed'||a.id==='coconut';
 function collectionFor(id){
   if(id==='catalog')return {id,title:'Коллекция',entries:catalogEntries};
   if(id==='amed-birds'){
     const group=data.groups?.find(group=>group.id===id);
     if(!group)return null;
     const entries=all.filter(a=>group.articleIds.includes(a.id))
       .sort((a,b)=>(a.localSample?.rank??Infinity)-(b.localSample?.rank??Infinity));
     return {id,title:group.title,entries};
   }
   if(id==='amed'){
     const group=data.groups?.find(group=>group.id===id);
     const entries=all.filter(a=>a.type==='resource'&&a.id!=='coconut'&&
       (group?group.articleIds.includes(a.id):isAmed(a)));
     return {id,title:group?.title||'Амед, Бали',entries,examples:all.filter(a=>a.id==='coconut'||a.id==='sea-salt')};
   }
   if(!id.startsWith('family-'))return null;
   const entries=all.filter(a=>{
     const family=taxonomyOf(a)?.family;
     return family&&familyRoute(family)===id;
   });
   return entries.length?{id,title:taxonomyOf(entries[0]).family,entries,family:true}:null;
 }
 const articleHref=a=>'#'+encodeURIComponent(a.id);
 function articleLink(a){
   const primary=names.primary(a);
   return '<a href="'+articleHref(a)+'" lang="'+primary.code+'">'+esc(primary.name)+'</a>';
 }
 function nav(){
   const pinned=state.collection?[]:all.filter(a=>a.id==='coconut'||a.id==='sea-salt');
   const shortcuts=[['catalog','Коллекция'],['amed','Растения Амеда'],['amed-birds','Птицы Амеда']]
     .filter(([id])=>Boolean(collectionFor(id))).map(([id,label])=>
     '<a href="#'+id+'" aria-current="'+(state.collection?.id===id?'page':'false')+'">'+label+'</a>'
   ).join('');
   $('#catalog-nav').innerHTML=pinned.map(a=>{
     const primary=names.primary(a);
     const art=formatTaken(a);
     return '<a class="catalog-card'+(art?'':' text-only')+'" data-id="'+esc(a.id)+'" href="'+articleHref(a)+'" aria-current="'+(!state.collection&&a.id===state.id?'page':'false')+'">'+(art?image(art,''):'')+'<span><small>'+category(a)+'</small><strong lang="'+primary.code+'">'+esc(primary.name)+'</strong></span></a>';
   }).join('')+'<div class="catalog-shortcuts">'+shortcuts+'</div>';
 }
 function showPage(id,collection){
   if(collection){
     if(!state.collection)state.articleBack=state.id;
   }else{
     if(state.collection)state.collectionBack=state.collection;
     else if(state.id!==id)state.collectionBack=null;
     state.id=id;
     advanceCard(id,'seen');
   }
   state.collection=collection;
   state.mode='read';
   state.returnToArticle=null;
   nav();render();
   window.scrollTo(0,0);
 }
 function selectFromHash(event){
   const id=location.hash.slice(1)||'catalog';
   if(id==='region-bali'||id==='range-region-amed'){
     const sectionId='range-region-amed';
     const oldBaliLink=id==='region-bali'&&state.id!=='coconut';
     if(oldBaliLink||state.collection||state.mode!=='read'||!document.getElementById(sectionId))showPage('coconut',null);
     document.getElementById(sectionId)?.scrollIntoView();
     return;
   }
   const collection=collectionFor(id);
   const article=all.find(a=>articleHref(a)==='#'+id);
   showPage(article?.id||all[0].id,collection);
   if(event)$('#reading h1')?.focus({preventScroll:true});
 }
 function readSources(a){
   if(!a.sources?.length)return '';
   const links=a.sources.map(s=>'<li><a href="'+esc(s.url)+'" target="_blank" rel="noreferrer noopener">'+esc(s.label)+'</a></li>').join('');
   const note=(formatTaken(a)?'Учебная иллюстрация. ':'')+'NOMAD101 · '+edition+'.';
   return '<section class="sources"><h3>Источники</h3><ul>'+links+'</ul><p class="source-note">'+note+'</p></section>';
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
 function collectionPage(collection){
   const from=all.find(a=>a.id===state.articleBack);
   const back=collection.id==='catalog'?''
     :from?backLink(articleHref(from),names.primary(from).name):backLink('#catalog','К коллекции');
   const title=collection.family?'Семейство '+collection.title:collection.title;
   const related=collection.examples?.length
     ?'<section class="section"><h2>Связанные статьи</h2>'+collectionTiles(collection.examples)+'</section>':'';
   const showSample=collection.id==='amed-birds';
   const note=showSample?'<p class="lead collection-intro">От чаще к реже отмеченным в местной выборке iNaturalist. Повторы одного автора за день объединены. На порядок влияют сезон, маршрут и усилие наблюдателей.</p>':'';
   const content=deck.markup({articles:collection.entries,title:'',primary:names.primary,progress:cardLevel,showSample,...deckViews.get(collection.id)});
   return '<article class="article collection"><header class="article-head">'+back+'<h1 tabindex="-1">'+esc(title)+'</h1>'+note+'</header>'+
     '<div class="article-body">'+content+related+'</div></article>';
 }
 function header(a){
   const primary=names.primary(a);
   const secondary=names.secondary(a).map(entry=>'<span class="translated-name">'+langTag(entry)+'<span lang="'+entry.code+'">'+esc(entry.name)+'</span></span>').join('');
   const scientific=scientificName(a);
   const parent=state.collectionBack;
   const back=parent?backLink('#'+parent.id,parent.id==='catalog'?'К коллекции':parent.title):'';
   const label=formatTaken(a)?category(a):'Текстовый черновик';
   return '<header class="article-head">'+back+'<div class="eyebrow"><span>'+label+'</span>'+langTag(primary)+'</div><h1 tabindex="-1" lang="'+primary.code+'">'+esc(primary.name)+'</h1>'+
     (secondary||scientific?'<div class="subnames">'+secondary+scientific+'</div>':'')+'<p class="lead">'+esc(a.summary)+'</p></header>';
 }
 const useCards=items=>items.map(x=>'<div class="use"><h3>'+esc(x.label)+'</h3><p>'+esc(x.body)+'</p></div>').join('');
 function banner(a){
   const label=a.id==='coconut'?'Научиться узнавать пальму':isSpecies(a)?'Изучить признаки':'Изучить испарение';
   return '<div class="learn-banner"><button type="button" class="start-lesson">'+label+' →</button></div>';
 }
 function warnings(a){return a.warning?'<div class="warning"><strong>Важно</strong>'+esc(a.warning)+'</div>':'';}
 function taxonomyMarkup(a){
   const taxonomy=taxonomyOf(a);
   if(!taxonomy)return '';
   const ranks=[['order','Порядок'],['family','Семейство'],['genus','Род'],['species','Вид']];
   const fields=ranks.filter(([key])=>taxonomy[key]).map(([key,label])=>{
     const value=esc(taxonomy[key]);
     const name=key==='family'?'<a href="#'+familyRoute(taxonomy.family)+'">'+value+'</a>'
       :key==='genus'||key==='species'?'<i>'+value+'</i>':value;
     return '<div><dt>'+label+'</dt><dd lang="la">'+name+'</dd></div>';
   });
   return '<dl class="taxonomy" aria-label="Классификация">'+fields.join('')+'</dl>';
 }
 function resourceArt(a){
   const art=formatTaken(a);
   if(!art)return '';
   const coconut=a.id==='coconut';
   const alt=coconut?'Кокосовая пальма с перистым листом, плод целиком и в разрезе':a.imageAlt||'Иллюстрация к статье «'+a.title+'»';
   const caption=coconut?'Общий вид, лист и плод · учебная иллюстрация':'Учебная иллюстрация';
   return '<figure class="hero-art">'+image(art,alt)+'<figcaption>'+caption+'</figcaption></figure>';
 }
 function resourceUses(a){
   if(!a.uses?.length)return '';
   const title=a.type==='bird'?'Образ жизни':a.id==='coconut'?'Что даёт пальма':'Что даёт растение';
   const uses=a.uses.map(x=>'<div><dt>'+esc(x.label)+'</dt><dd>'+esc(x.body)+'</dd></div>').join('');
   return '<section class="section"><h2>'+title+'</h2><dl class="resource-uses">'+uses+'</dl></section>';
 }
 function resourceRegion(a){
   if(!a.region)return '';
   const amed=isAmed(a)||a.locality==='amed-birds';
   const title=a.regionTitle||(amed?'Амед, Бали':'Региональный пример');
   const id=amed?' id="range-region-amed"':'';
   const amedLink=a.locality==='amed-birds'?'<a href="#amed-birds">Птицы Амеда →</a>'
     :amed?'<a href="#amed">Растения Амеда →</a>':'';
   const saltLink=a.id==='coconut'?'<a href="#sea-salt">Получение морской соли →</a>':'';
   const links=amedLink||saltLink?'<p class="article-links">'+amedLink+saltLink+'</p>':'';
   const sample=a.localSample?'<p class="bird-sample">Число записей после объединения повторов — <strong>'+esc(a.localSample.records)+'</strong>.</p>':'';
   return '<section class="region"'+id+'><h2>'+esc(title)+'</h2><p>'+esc(a.region)+'</p>'+sample+links+'</section>';
 }
 function resourceRelations(a){
   const related=all.filter(other=>isSpecies(other)&&other.id!==a.id&&a.relatedIds?.includes(other.id));
   if(!related.length)return '';
   return '<section class="section"><h2>Связанные статьи</h2><ul class="related-list">'+related.map(other=>'<li>'+articleLink(other)+'</li>').join('')+'</ul></section>';
 }
 function resource(a){
   const art=resourceArt(a);
   const features=a.features.map((x,i)=>'<div class="feature"><span class="badge" aria-hidden="true">'+String(i+1).padStart(2,'0')+'</span><div><h3>'+esc(x.label)+'</h3><p>'+esc(x.body)+'</p></div></div>').join('');
   const comparison=a.compare?'<div class="note">'+esc(a.compare)+'</div>':'';
   const habitat=a.habitat?'<section class="section habitat"><h2>'+(a.type==='bird'?'Где встречается':'Где растёт')+'</h2><p class="intro">'+esc(a.habitat)+'</p>'+maps.markup(a.id)+'</section>':'';
   return '<article class="article">'+header(a)+'<div class="article-body">'+
     '<div class="resource-hero'+(art?'':' text-only')+'">'+art+'<section><h2>Как узнать</h2><div class="feature-list">'+features+'</div>'+comparison+banner(a)+'</section></div>'+
     taxonomyMarkup(a)+resourceUses(a)+habitat+resourceRegion(a)+resourceRelations(a)+warnings(a)+readSources(a)+'</div></article>';
 }
 function salt(a){
   const steps=a.steps.map((x,i)=>'<section class="step-card"><div class="step-photo">'+image(x.image,x.title)+'</div><div class="step-copy"><p class="step-number">ШАГ '+String(i+1).padStart(2,'0')+'</p><h3>'+esc(x.title)+'</h3><p>'+esc(x.action)+'</p><p class="why"><b>Зачем:</b> '+esc(x.why)+'</p></div></section>').join('');
   return '<article class="article">'+header(a)+'<div class="article-body"><h2>Принцип</h2><div class="principle">'+useCards(a.principle)+'</div><p class="intro">'+esc(a.explanation)+'</p>'+banner(a)+'<section class="section"><p class="kicker">Один из региональных способов</p><h2>Амед, Бали</h2><p class="intro">'+esc(a.region)+'</p><div class="steps">'+steps+'</div></section><section class="section"><h2>Материалы и инструменты</h2><div class="use-grid">'+useCards(a.materials)+'</div><p class="article-links"><a href="#coconut">Кокосовая пальма →</a><a href="#amed">Растения Амеда →</a></p></section>'+warnings(a)+readSources(a)+'</div></article>';
 }
 function render(){
   document.body.classList.toggle('is-collection',Boolean(state.collection));
   $('.toolbar').hidden=Boolean(state.collection);
   if(state.collection){
     document.title=state.collection.title+' · Nomad101';
     $('#reading').innerHTML=collectionPage(state.collection);
     const viewId=state.collection.id;
     deck.bind($('#reading'),{onChange:filters=>deckViews.set(viewId,filters)});
     $('#reading').hidden=false;
     $('#lesson').hidden=true;
     return;
   }
   const a=current();
   document.title=names.primary(a).name+' · Nomad101';
   $('#reading').innerHTML=isSpecies(a)?resource(a):salt(a);
   maps.bind($('#reading .range-map'));
   $('#reading').querySelector('.start-lesson').addEventListener('click',()=>mode('learn',true));
   $('#poster-btn').hidden=!formatTaken(a);
   $('#read-tab').classList.toggle('active',state.mode==='read');
   $('#learn-tab').classList.toggle('active',state.mode==='learn');
   $('#read-tab').setAttribute('aria-pressed',String(state.mode==='read'));
   $('#learn-tab').setAttribute('aria-pressed',String(state.mode==='learn'));
   $('#reading').hidden=state.mode!=='read';$('#lesson').hidden=state.mode!=='learn';
   if(state.mode==='learn') renderLesson();
 }
 function mode(m,fromArticle=false){
   if(m===state.mode)return;
   if(m==='learn')state.returnToArticle=fromArticle?window.scrollY:null;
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
     fb.textContent=answer?'Верно! '+q.feedback:q.hint;
   }
   for(const button of buttons)button.addEventListener('click',()=>{
     lesson.answers.set(step,button.dataset.correct==='true');
     showAnswer();
     if(trackStudy())fb.textContent+=' Карточка отмечена как проверенная.';
   });
   showAnswer();
 }
 function modelBlock(){
   const dots=Array.from({length:18},(_,i)=>'<span class="salt-dot" style="left:'+((i%6+.65)*16)+'%;bottom:'+((Math.floor(i/6)+.6)*30)+'%"></span>').join('');
   return '<p class="kicker">Исследуй явление</p><h2>Что меняется при испарении?</h2><p class="lesson-lead">Передвинь ползунок. Белые точки обозначают растворённую соль, бирюзовая область — воду.</p><div class="model"><div class="vessel-wrap"><div class="vessel" aria-hidden="true"><div class="water" id="water-fill">'+dots+'</div></div><span class="legend">● 18 условных частиц соли</span></div><div><label for="water-input">Осталось воды: <output id="water-label">100%</output></label><input id="water-input" type="range" min="25" max="100" step="5" value="100"><p class="readout">×<output id="density-label">1,00</output></p><p>Концентрация относительно начала</p><small>Модель не показывает реальную концентрацию морской воды, насыщение или момент образования кристаллов.</small></div></div><div class="note" style="margin-top:16px" aria-live="polite" id="model-message">Соль остаётся в сосуде, даже когда воды становится меньше.</div>';
 }
 function bindModel(){
   const range=$('#water-input');
   const lesson=progress();
   function updateModel(){
     const v=Number(range.value);lesson.water=v;$('#water-fill').style.height=v+'%';$('#water-label').value=v+'%';$('#density-label').value=(100/v).toFixed(2).replace('.',',');
     $('#model-message').textContent=v===100?'Соль остаётся в сосуде, даже когда воды становится меньше.':'Воды меньше, условных частиц соли столько же. Концентрация растёт.';
   }
   range.value=lesson.water;
   range.addEventListener('input',updateModel);
   if(lesson.water!==100)updateModel();
 }
 function lessonCount(a){return isSpecies(a)?a.features.length+1:a.steps.length+2}
 function trackStudy(){
   const a=current(),lesson=progress(),size=lessonCount(a);
   if(lesson.visited.size!==size)return false;
   advanceCard(a.id,'learned');
   const allAnswered=Array.from({length:size},(_,index)=>index)
     .every(index=>!lessonQuiz(a,index)||lesson.answers.get(index)===true);
   return allAnswered&&advanceCard(a.id,'verified');
 }
 function lessonQuiz(a,i){
   if(a.id==='coconut'&&i===0)return leafQuiz;
   if(i!==lessonCount(a)-1)return null;
   if(a.id==='coconut')return {...a.quiz,answerFirst:true,hint:'Перистые листья и рубцы на стволе встречаются у разных пальм. Поищи дополнительный признак.'};
   const hint=a.id==='sea-salt'?'При испарении из сосуда уходит вода. Вспомни, что происходило с частицами соли в модели.'
     :a.quiz.hint||a.quiz.feedback||'Сравни ответ с признаками на предыдущих шагах.';
   return {...a.quiz,answerFirst:lessons.get(a.id).answerFirst,hint};
 }
 function lessonScene(a,i,q){
   if(isSpecies(a)){
     if(i===a.features.length)return quizBlock(q);
     const x=a.features[i];
     const observation=a.id==='coconut'&&formatTaken(a)?coconutObservations[i]:null;
     if(!observation)return '<section class="lesson-feature"><h2>'+esc(x.label)+'</h2><p>'+esc(x.body)+'</p></section>';
     const answer=q?'<div class="observation-options">'+quizChoices(q)+'</div>':'<details class="observation-answer"'+(progress().revealed.has(i)?' open':'')+'><summary>Объяснение</summary><p>'+esc(observation.explanation||x.body)+'</p></details>';
     return '<div class="observation"><div class="observation-prompt"><h2>'+esc(q?.question||x.label)+'</h2><p>'+esc(q?.prompt||observation.prompt)+'</p></div><figure class="lesson-art observation-art '+observation.part+'">'+image(a.images[0],observation.alt)+'</figure>'+answer+'</div>';
   }
   if(i===0)return modelBlock();
   if(q)return quizBlock(q);
   const x=a.steps[i-1];
   return '<div class="lesson-action"><figure class="lesson-art">'+image(x.image,x.title)+'</figure><div class="lesson-copy"><p class="kicker">АМЕД · ДЕЙСТВИЕ '+String(i).padStart(2,'0')+'</p><h2>'+esc(x.title)+'</h2><p>'+esc(x.action)+'</p><div class="note"><b>Зачем:</b> '+esc(x.why)+'</div></div></div>';
 }
 function renderLesson(focusStep=false){
   const a=current(),n=lessonCount(a),lesson=progress(),i=lesson.step;
   const q=lessonQuiz(a,i), primary=names.primary(a);
   lesson.visited.add(i);
   trackStudy();
   const bar=Array.from({length:n},(_,j)=>'<button type="button" aria-label="Шаг '+(j+1)+(lesson.visited.has(j)&&j!==i?', просмотрен':'')+'" data-step="'+j+'" class="'+(lesson.visited.has(j)?'passed':'')+'" aria-current="'+(j===i?'step':'false')+'"></button>').join('');
   $('#lesson').innerHTML='<div class="lesson"><div class="lesson-head"><div class="eyebrow"><span>Мини-урок</span><span>Шаг '+(i+1)+' из '+n+'</span></div><div class="lesson-identity"><h1 tabindex="-1" lang="'+primary.code+'">'+esc(primary.name)+'</h1>'+scientificName(a)+'</div><div class="progress-bar" role="group" aria-label="Шаги урока">'+bar+'</div></div><div class="lesson-body">'+lessonScene(a,i,q)+'</div><div class="lesson-nav"><button type="button" id="prev-step" class="outline" '+(i===0?'disabled':'')+'>← Назад</button><button type="button" id="next-step" class="primary">'+(i===n-1?'К статье':'Далее →')+'</button></div></div>';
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
 $('#print-confirm').addEventListener('click',()=>{
   const paper=$('#print-dialog input[name=paper]:checked').value;
   $('#print-sheet').textContent='@page{size:'+paper+' portrait;margin:12mm}';
   $('#print-dialog').close();
   setTimeout(()=>window.print(),60);
 });
 let posterSerial=0;
 async function drawPoster(){
   const serial=++posterSerial,a=current(),canvas=$('#poster-preview'),ctx=canvas.getContext('2d');
   const square=$('#poster-dialog input[name=ratio]:checked').value==='square';
   canvas.width=1080;canvas.height=square?1080:1350;
   $('#poster-confirm').disabled=true;$('#poster-status').textContent='Подготовка…';
   const img=new Image();img.src=formatTaken(a);
   try{await img.decode()}catch{if(serial===posterSerial)$('#poster-status').textContent='Не удалось загрузить иллюстрацию.';return}
   if(serial!==posterSerial)return;
   try{
     const layout=window.NomadPoster.draw(ctx,{article:a,primary:names.primary(a),secondary:names.secondary(a),image:img,category:category(a)});
     $('#poster-status').textContent=canvas.width+' × '+canvas.height+' px'+(layout.suggestedFormat?' · больше фактов в формате 4:5':'');
   }catch(error){
     $('#poster-status').textContent=error instanceof RangeError?'Текст не помещается. Выбери формат 4:5.':'Не удалось собрать карточку.';
     if(!(error instanceof RangeError))console.error(error);
     return;
   }
   $('#poster-confirm').disabled=false;
 }
 $('#poster-btn').addEventListener('click',()=>{$('#poster-dialog').showModal();drawPoster()});
 $('#poster-dialog').querySelectorAll('input[name=ratio]').forEach(r=>r.addEventListener('change',drawPoster));
 $('#poster-confirm').addEventListener('click',()=>{
   try{$('#poster-preview').toBlob(blob=>{if(!blob){$('#poster-status').textContent='Не удалось создать PNG.';return}const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='nomad101-'+state.id+'.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);$('#poster-status').textContent='PNG подготовлен.';},'image/png')}catch{$('#poster-status').textContent='Браузер заблокировал экспорт.';}
 });
 names.init(()=>{nav();render();});
 selectFromHash();
}

