/** A dock can render these descriptors without moving the original controls.
 * Read state on demand. The sheet remains the sole owner of the handlers.
 */
export function paperActions(paper) {
  const selectors = {
    close:'[data-paper-close]', reference:'[data-paper-control="reference"]',
    lower:'[data-foldout-lower-toggle]', ponds:'[data-foldout-ponds]',
    insert:'.foldout-insert-tab', map:'[data-paper-map]',
    depth:'[data-depth-select],[data-nacl-depth]',
  };
  const actions=[];
  function register(key,node) {
    if(!node) return;
    actions.push({
      key, href:node.href,
      get label(){return node.ariaLabel || node.title || node.textContent.trim();},
      get disabled(){return !paper.isConnected || node.disabled || !!node.closest('[inert],[hidden]');},
      get expanded(){return node.getAttribute('aria-expanded');},
      get value(){return node.value;},
      get options(){return Array.from(node.options??[],o=>({label:o.label,value:o.value}));},
      run(value){
        if(this.disabled) return false;
        if(node.matches('select')) {
          if(!this.options.some(o=>o.value===String(value))) return false;
          node.value=String(value);
          node.dispatchEvent(new Event('change',{bubbles:true}));
        } else node.click();
        return true;
      },
    });
  }
  for(const [key,selector] of Object.entries(selectors)) register(key,paper.querySelector(selector));
  for(const node of paper.querySelectorAll('[data-nacl-action],[data-sheet-section],[data-paper-article]')) {
    const d=node.dataset;
    register(d.naclAction ? 'nacl/'+d.naclAction : d.sheetSection ? 'section/'+d.sheetSection : 'article/'+d.paperArticle,node);
  }
  return actions;
}
