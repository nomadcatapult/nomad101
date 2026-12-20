'use strict';
window.NomadInspect = (() => {
  const label = lang => ({ru:'Рассмотреть',id:'Amati',es:'Examinar'}[lang] || 'Inspect')+' (F)';
  const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
  const distance = (a,b) => Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);

  function install({getCard,getNode,getPrint,cardPrintData,catalogueRoot,locale,viewport,busy}) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const stage = document.createElement('section');
    stage.className='desk-inspect';
    stage.hidden=true;
    stage.innerHTML='<div class="desk-inspect-card"><canvas></canvas></div>'+
      '<button type="button"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M10 5 3 12l7 7M3 12h12q6 0 6 6"/></svg></button>';
    document.body.append(stage);
    const face=stage.firstElementChild, back=stage.lastElementChild;
    let state;
    function origin(s) {
      const rect=s.node.getBoundingClientRect();
      const x=rect.x+rect.width/2-stage.clientWidth/2;
      const y=rect.y+rect.height/2-stage.clientHeight/2;
      const scale=Math.max(.01,Math.min(rect.width/face.offsetWidth,rect.height/face.offsetHeight));
      return 'translate('+x+'px,'+y+'px) rotate('+s.angle+'deg) scale('+scale+')';
    }
    function pose(s) {
      face.style.transform='scale('+s.scale+') rotateX('+s.x+'deg) rotateY('+s.y+'deg)';
      face.style.setProperty('--glint-x', (38+s.y*2.5)+'%');
      face.style.setProperty('--glint-y', (31-s.x*2.6)+'%');
      face.style.setProperty('--sheen',Math.min(.53,.14+Math.hypot(s.x,s.y)*.012));
    }
    function close(instant=false) {
      const s=state;
      if (!s) return;
      function finish() {
        if (state!==s) return;
        state=undefined;
        stage.hidden=true;
        stage.classList.remove('is-up');
        viewport.inert=s.inert;
        face.firstElementChild.replaceWith(document.createElement('canvas'));
        if (s.focus?.isConnected) s.focus.focus({preventScroll:true});
      }
      if (instant || reduced.matches) return finish();
      if (s.closing) return;
      s.closing=true;
      stage.classList.remove('is-up');
      face.animate([{transform:getComputedStyle(face).transform},{transform:origin(s)}],
        {duration:280,easing:'cubic-bezier(.5,0,.4,1)'}).finished.then(finish,finish);
    }
    function open() {
      const card=getCard();
      if (!card || busy() || state || document.querySelector('dialog[open]')) return false;
      const node=getNode(card.id);
      if (!node?.isConnected || !node.getClientRects().length || node.hidden) return false;
      const lang=locale.current().primary;
      const data=cardPrintData(card.id);
      const s=state={node,angle:card.angle||0,x:0,y:0,scale:1,fingers:new Map(),inert:viewport.inert,focus:document.activeElement};
      stage.setAttribute('aria-label',data.title);
      back.setAttribute('aria-label',({ru:'Вернуть на стол',id:'Kembali ke meja',es:'Volver a la mesa'}[lang]||'Return to desk'));
      const print=getPrint(card.id) || node.querySelector('.board-card-face canvas');
      if (print?.width) {
        const copy=face.firstElementChild;
        copy.width=print.width;
        copy.height=print.height;
        copy.getContext('2d').drawImage(print,0,0);
      }
      stage.hidden=false;
      viewport.inert=true;
      pose(s);
      const start=origin(s);
      stage.classList.add('is-up');
      back.focus({preventScroll:true});
      if (!reduced.matches) face.animate([{transform:start},
        {transform:'rotateX(-5deg) rotateY(11deg) scale(.96)',offset:.7},{transform:'none'}],
        {duration:420,easing:'cubic-bezier(.24,.66,.28,1)'});
      // Only one close print. Never move a live texture canvas out of its owner.
      const printScale=clamp(face.offsetWidth*devicePixelRatio/950,.5,1);
      async function detail() {
        let illustration=data.illustration;
        if (window.NOMAD_CONTENT.articleFiles?.[card.id]) {
          const article=await window.NomadExpeditionArticle.load(card.id).catch(()=>null);
          const cover=article?.type==='technology'?article.images.at(-1):article?.images?.[0];
          if (cover) illustration=new URL(cover,catalogueRoot).href;
        }
        if (state!==s || s.closing || (illustration===data.illustration && print?.width>=950*printScale)) return;
        const canvas=await window.NomadCardPrint.render({...data,illustration,printScale,strongPrint:true,requireArtwork:true});
        if (state===s && !s.closing) face.firstElementChild.replaceWith(canvas);
      }
      detail().catch(()=>{if (!print?.width && state===s) close(true);});
      return true;
    }
    document.getElementById('table-tabs').addEventListener('click',event=>{
      if (!event.target.closest('[data-inspect]')) return;
      event.stopPropagation();
      open();
    });
    window.addEventListener('keydown',event=>{
      if (event.ctrlKey||event.altKey||event.metaKey||event.isComposing) return;
      const focusKey=event.code==='KeyF';
      if (!state) {
        if (!focusKey || event.repeat || event.target.closest?.('input,select,textarea,[contenteditable]') || !open()) return;
      } else if ((focusKey || event.key==='Escape') && !event.repeat) close();
      else if (event.key.startsWith('Arrow')) {
        state.x=clamp(state.x+(event.key==='ArrowUp'?5:event.key==='ArrowDown'?-5:0),-30,30);
        state.y=clamp(state.y+(event.key==='ArrowLeft'?-5:event.key==='ArrowRight'?5:0),-36,36);
        pose(state);
      } else if (event.key==='Enter' || event.key===' ') {
        event.stopImmediatePropagation();
        return;
      }
      event.stopImmediatePropagation();
      event.preventDefault();
    },true);
    back.addEventListener('click',()=>close());
    stage.addEventListener('pointerdown',e=>{
      const s=state;
      if (!s || s.closing || e.button!==0 || back.contains(e.target)) return;
      stage.setPointerCapture(e.pointerId);
      s.outside=s.fingers.size===0 && e.target===stage ? e : undefined;
      s.fingers.set(e.pointerId,e);
      for(const a of face.getAnimations()) a.cancel();
    });
    stage.addEventListener('pointermove',e=>{
      const s=state, prev=s?.fingers.get(e.pointerId);
      if (!prev || s.closing) return;
      if (s.outside && distance(e,s.outside)>7) s.outside=undefined;
      if (s.fingers.size===2) {
        const other=[...s.fingers.values()].find(p=>p.pointerId!==e.pointerId);
        s.scale=clamp(s.scale*distance(e,other)/Math.max(1,distance(prev,other)),.75,1.65);
      } else if (!s.outside) {
        s.x=clamp(s.x-(e.clientY-prev.clientY)*.24,-30,30);
        s.y=clamp(s.y+(e.clientX-prev.clientX)*.24,-36,36);
      }
      s.fingers.set(e.pointerId,e);
      pose(s);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(name,e=>{
      const s=state;
      if (!s?.fingers.delete(e.pointerId)) return;
      if (e.type==='pointerup' && s.outside && distance(e,s.outside)<=7 &&
          e.timeStamp-s.outside.timeStamp<420 && document.elementFromPoint(e.clientX,e.clientY)===stage) close();
      s.outside=undefined;
    });
    stage.addEventListener('wheel',e=>{
      e.preventDefault();
      if (state) {
        state.scale=clamp(state.scale*Math.exp(-e.deltaY*.001),.75,1.65);
        pose(state);
      }
    },{passive:false});
    window.addEventListener('pagehide',()=>close(true));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)close(true);});
  }
  return {install,label};
})();
