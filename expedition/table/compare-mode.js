'use strict';

(() => {
  const active = new URLSearchParams(location.search).get('compare') === '1';
  const key = name => active ? `nomad101.compare.v1.${name}` : name;
  const storage = {
    getItem: name => localStorage.getItem(key(name)),
    setItem: (name,value) => localStorage.setItem(key(name),value),
    removeItem: name => localStorage.removeItem(key(name)),
  };
  const variants = { 'foxtail-palm':'hinge', coconut:'loose' };
  window.NomadTableCompare = {
    active,key,storage,
    article: id => active ? variants[id] : undefined,
  };
  if (active) document.documentElement.dataset.tableCompare = '';
})();
