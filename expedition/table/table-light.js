'use strict';

(() => {
  const key = Object.freeze({x:338, y:356, z:690});

  // Three.js world north is positive Y. On the paper, positive Y points down.
  function shadowOffset(height, angle = 0) {
    const x = -height * key.x / key.z;
    const y = height * key.y / key.z;
    const radians = angle * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    return {x:x * cos + y * sin, y:y * cos - x * sin};
  }

  function applyPaperDirection(element, angle) {
    const {x,y} = shadowOffset(1,angle);
    element.style.setProperty('--table-light-shadow-x',x.toFixed(5));
    element.style.setProperty('--table-light-shadow-y',y.toFixed(5));
  }

  window.NomadTableLight = Object.freeze({key, shadowOffset, applyPaperDirection});
})();
