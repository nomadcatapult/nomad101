(() => {
  'use strict';
  const editable = 'input, select, textarea, [contenteditable]:not([contenteditable="false"])';
  document.addEventListener('selectstart', event => {
    const element = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!element?.closest(editable)) event.preventDefault();
  }, {capture:true});
})();
