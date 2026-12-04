'use strict';

(() => {
  const base = new URL('../../assets/design/elements/', document.currentScript.src);
  const definitions = [
    {number:11, group:1, period:3, id:'sodium', model:'sodium', name:'periodicSodium',
      phase:'periodicSpecimenSolid', alt:'periodicSodiumSpecimen'},
    {number:80, group:12, period:6, id:'mercury', model:'mercury', name:'periodicMercury',
      phase:'periodicSpecimenLiquid', alt:'periodicMercurySpecimen', fact:'periodicMercuryFact'},
  ];

  function catalog(t) {
    return new Map(definitions.map(({number, group, period, id, model, name, phase, alt, fact}) => [number, {
      number, group, period, id, model, image:new URL(`${id}.webp`, base).href,
      title:t(name), label:t(phase), alt:t(alt), condition:t('periodicSpecimenConditions'), fact:fact ? t(fact) : undefined,
    }]));
  }

  window.NomadElementSpecimens = {catalog};
})();
