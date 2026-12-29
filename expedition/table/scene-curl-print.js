// A single texture for the moving print, made once when a corner leaves the desk.
// A minimum sheet with a protected warning can cross the stock tile boundary.
export function printTexture(THREE, grain, ink, width, height) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(3, 1024 / Math.max(width, height));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (grain) {
    const tile = grain.image;
    // Align both edges of each mirrored tile to the same physical pixels.
    // At fractional sheet scales two antialiased edges leave a pale seam.
    const px=Math.round(490*canvas.width/width),py=Math.round(490*canvas.height/height);
    const origin=canvas.height-Math.round(py/2);
    for(let row=Math.floor(-origin/py);origin+row*py<canvas.height;row++){
      for(let col=0;col*px<canvas.width;col++){
        ctx.save();
        ctx.translate((col+(col&1))*px,origin+(row+(row&1))*py);
        ctx.scale(col&1?-1:1,row&1?-1:1);
        ctx.drawImage(tile,0,0,px,py);
        ctx.restore();
      }
    }
  }
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.textBaseline = 'middle';
  printInk(ctx,ink);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = grain?.anisotropy ?? 1;
  return texture;
}

// Walk the actual printed text, not a list of editorial classes. A label in
// <strong> and its following explanation share the same line box. Range
// fragments tell us where the browser wrapped it, even in a tilted scene.
// Never use the projected screen width to rewrap the original typography.
function localBox(block,ink){
  let x=0,top=0;
  for(let p=block;p && p!==ink && ink.contains(p);p=p.offsetParent){
    x+=p.offsetLeft;top+=p.offsetTop;
  }
  return {x,top};
}
function printInk(ctx,ink){
  const blocks=new Map();
  for(const el of ink.querySelectorAll('*')){
    if(!el.offsetHeight || el.closest?.('[hidden],[data-receding-ink],script,style'))continue;
    const runs=Array.from(el.childNodes).filter(n=>n.nodeType===3 && n.data.trim());
    const style=getComputedStyle(el);
    if(style.visibility==='hidden')continue;
    const rule=parseFloat(style.borderBottomWidth);
    if(rule>0 && style.borderBottomStyle==='solid'){
      const {x,top}=localBox(el,ink);
      ctx.fillStyle=style.borderBottomColor;
      ctx.fillRect(x,top+el.offsetHeight-rule,el.offsetWidth,rule);
    }
    if(!runs.length)continue;
    let block=el;
    while(block.parentElement && block.parentElement!==ink && getComputedStyle(block).display==='inline')block=block.parentElement;
    if(!block.clientWidth)continue;
    if(!blocks.has(block))blocks.set(block,[]);
    for(const run of runs)blocks.get(block).push({run,el});
  }
  for(const [block,runs] of blocks){
    // A parent's tail text can be visited before its inline children.
    runs.sort((a,b)=>a.run.compareDocumentPosition(b.run)&4?-1:1);
    const {x,top}=localBox(block,ink);
    const box=getComputedStyle(block);
    const left=x+(parseFloat(box.paddingLeft)||0);
    const leading=parseFloat(box.lineHeight)||1.2*parseFloat(box.fontSize);
    let dx=0,y=top+(parseFloat(box.paddingTop)||0)+leading/2;
    ctx.save();
    ctx.beginPath();ctx.rect(x,top,block.clientWidth,block.offsetHeight);ctx.clip();
    for(const {el,run} of runs){
      const style=getComputedStyle(el);
      ctx.font=[style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(' ');
      if('letterSpacing' in ctx)ctx.letterSpacing=style.letterSpacing==='normal'?'0px':style.letterSpacing;
      if('wordSpacing' in ctx)ctx.wordSpacing=style.wordSpacing==='normal'?'0px':style.wordSpacing;
      ctx.fillStyle=style.color;
      const text=run.data;
      const range=run.ownerDocument.createRange();
      let start=0;
      while(start<text.length){
        let end=text.length;
        range.setStart(run,start);range.setEnd(run,end);
        if(range.getClientRects().length>1){
          let lo=start+1,hi=end;
          while(hi-lo>1){
            const mid=(lo+hi)>>1;
            range.setEnd(run,mid);
            if(range.getClientRects().length>1)hi=mid;else lo=mid;
          }
          end=lo;
        }
        let line=text.slice(start,end).replace(/[\t\n\r ]+/g,' ');
        if(!dx)line=line.trimStart();
        if(style.textTransform==='uppercase')line=line.toUpperCase();
        if(style.textTransform==='lowercase')line=line.toLowerCase();
        if(line){
          ctx.fillText(line,left+dx,y);
          dx+=ctx.measureText(line).width;
        }
        if(end<text.length){dx=0;y+=leading;}
        start=end;
      }
    }
    ctx.restore();
  }
}
