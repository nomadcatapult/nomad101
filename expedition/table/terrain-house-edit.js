export function createHouseEdit({houses,panel,ru,signal,hint,commit,invalidate}){
  const labels=ru?['Уже','Шире','Этаж','Крыша','Крыло','Стык']:['Narrow','Widen','Floor','Roof','Wing','Join'];
  const titles=ru?['Уменьшить ширину','Увеличить ширину','Сменить число этажей','Сменить форму крыши','Пристроить соседнее крыло','Переставить соседний дом вплотную к выбранному']:
    ['Decrease width','Increase width','Cycle floor count','Cycle roof shape','Add an adjoining wing','Move another house next to this one'];
  let active=false,index=-1,joining=false,gesture=null;
  const controls=['narrow','widen','floor','roof','wing','join'].map((id,i)=>{
    const el=document.createElement('button');
    el.type='button';el.dataset.houseAction=id;
    el.setAttribute('aria-label',titles[i]);el.title=titles[i];
    el.append(document.createElement('span'),labels[i]);
    el.addEventListener('click',()=>act(id),{signal});
    panel.append(el);
    return el;
  });
  function render(){
    const h=houses.houses[index];
    panel.hidden=!active||!h;
    if(panel.hidden)return;
    const [,,,width=32,height=0,roof=0]=h;
    const glyphs=['−','+',String(height+1),['⌂','△','⌓'][roof],'⌂+','⇥⇤'];
    controls.forEach((b,i)=>{b.firstChild.textContent=glyphs[i];});
    controls[0].disabled=width<=32;
    controls[1].disabled=width>=68;
    controls[5].setAttribute('aria-pressed',String(joining));
  }
  function select(next){
    index=next;joining=false;
    houses.select(index);invalidate?.();render();
  }
  const blocked=()=>hint(ru?'Не хватает места. Выбери свободную сушу':'More space needed. Choose clear, dry land');
  function act(id){
    const h=houses.houses[index];
    if(!h||gesture)return;
    if(id==='join'){
      joining=!joining;
      hint(joining?(ru?'Коснись второго дома. Он переместится к выбранному':'Tap another house to move it next to this one'):'',joining);
      render();return;
    }
    const [,,,width=32,height=0,roof=0]=h;
    let ok=false;
    commit(()=>{
      ok=id==='wing'?houses.attach(index):houses.edit(index,id==='floor'?{height:(height+1)%3}:
        id==='roof'?{roof:(roof+1)%3}:{width:width+(id==='widen'?4:-4)});
      return ok;
    });
    if(!ok)blocked();
    else hint();
    if(ok&&id==='wing')select(houses.houses.length-1);
    joining=false;render();
  }
  function begin(hit){
    const {x,y}=hit.local,list=houses.houses;
    const target=list.findIndex(([u,v])=>u===x&&v===y);
    gesture={before:list,changed:false,previous:index};
    if(joining){
      joining=false;
      gesture.changed=target>=0&&houses.attach(index,target);
      if(gesture.changed){select(target);hint();}
      else{render();hint(ru?'Стык невозможен. Дома остались на месте':'Cannot join here. Houses stayed in place');}
      return;
    }
    if(target>=0){
      select(target);
      gesture.width=list[target][3]??32;
      hint(ru?'Проведи вдоль фасада или выбери действие':'Drag along the front or choose an action');
    }else{
      gesture.changed=houses.place(x,y);
      if(gesture.changed){select(list.length);hint();}
      else blocked();
    }
  }
  function move(hit){
    if(!hit||!gesture?.width||hit.house)return;
    const [,,turn]=gesture.before[index];
    const value=turn%2?hit.local.y:hit.local.x;
    gesture.anchor??=value;
    const width=Math.max(32,Math.min(68,gesture.width+4*Math.round((value-gesture.anchor)/6)));
    if(!houses.edit(index,{width}))return;
    gesture.changed=width!==gesture.width;
    render();invalidate?.();
  }
  function end(accept){
    if(!gesture)return false;
    const {before,previous,changed,width}=gesture;
    gesture=null;
    if(!accept||width&&!changed){
      houses.restore(before);
      select(accept?index:previous);
      return false;
    }
    return changed;
  }
  function clear(){gesture=null;select(-1);}
  function show(enabled){active=enabled;if(!enabled)clear();else render();}
  render();
  return {show,begin,move,end,clear};
}
