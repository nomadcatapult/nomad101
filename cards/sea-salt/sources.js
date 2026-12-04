'use strict';

(() => {
  const language = window.NomadArticleLanguage;
  const copy = language?.extra('sea-salt-sources');
  if (!copy) return;
  document.documentElement.lang = language.primary();
  document.title = copy.title;
  document.querySelector('nav a').textContent = copy.back;
  document.querySelector('h1').textContent = copy.heading;
  const intro = document.querySelector('main p');
  const article = intro.querySelector('a');
  const [before,after] = copy.intro.split('{article}');
  article.textContent = copy.article;
  intro.replaceChildren(before,article,after);
  for (const [index,item] of [...document.querySelectorAll('main li')].entries()) {
    const anchor = item.querySelector('a');
    const translated = copy.entries[index];
    anchor.textContent = translated.label;
    item.replaceChildren(translated.body+' ',anchor,'.');
  }
})();
