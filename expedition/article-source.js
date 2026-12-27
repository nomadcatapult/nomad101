'use strict';

(() => {
  const catalog = window.NOMAD_CONTENT;
  const root = new URL('../', document.currentScript.src);
  const entries = new Map(catalog.articles.map(article => [article.id, article]));
  const pending = new Map();

  function load(id) {
    if (!entries.has(id)) return Promise.reject(new Error('Unknown catalogue article'));
    if (id === 'nomad101' || !catalog.articleFiles) return Promise.resolve(entries.get(id));
    if (!pending.has(id)) {
      const path = catalog.articleFiles[id];
      if (path !== `articles/${id}.json`) return Promise.reject(new Error('Invalid article path'));
      const url = new URL(path, root);
      if (catalog.version) url.searchParams.set('v', catalog.version);
      pending.set(id, fetch(url).then(response => {
        if (!response.ok) throw new Error(`Article request failed: ${response.status}`);
        return response.json();
      }).then(article => {
        if (article.id !== id) throw new Error('Article ID differs from catalogue');
        return article;
      }).catch(error => {
        pending.delete(id);
        throw error;
      }));
    }
    return pending.get(id);
  }

  window.NomadExpeditionArticle = { load };
})();
