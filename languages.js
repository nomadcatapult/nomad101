'use strict';

(() => {
  const locale = window.NomadLocale;
  window.NomadLanguages = {
    init: locale.subscribe,
    primary: locale.name,
    secondary: locale.secondaryNames,
  };
})();
