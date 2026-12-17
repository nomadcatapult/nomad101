'use strict';

// A desk owns its notes. Only the anchor is in world units, so the editor
// remains readable at the overview zoom and during camera tilt.
window.NomadNotes = {
  mount({camera, world, storage, language}) {
    const labels = {
      ru:['Добавить стикер','Стикер','Личная карточка','Название','Запиши мысль…','В карточку','В стикер','Удалить','Переместить','Изменения стикеров только в этой вкладке. Скопируй текст перед выходом.','На столе уже 64 записи'],
      en:['Add note','Note','Personal card','Title','Write a thought…','Make card','Make note','Delete','Move','Changes only in this tab. Copy your notes before leaving.','64 notes on this table'],
      es:['Añadir nota','Nota','Ficha personal','Título','Escribe una idea…','Crear ficha','Crear nota','Eliminar','Mover','Cambios solo en esta pestaña. Copia el texto antes de salir.','Ya hay 64 notas'],
      id:['Tambah catatan','Catatan','Kartu pribadi','Judul','Tulis ide…','Jadikan kartu','Jadikan catatan','Hapus','Geser','Perubahan hanya di tab ini. Salin teks sebelum keluar.','Sudah ada 64 catatan']
    };
    const [add, sticky, card, title, body, promote, revert, remove, move, warning, limit] = labels[language] || labels.en;

    const key = 'nomad101.notes.v1';
    const layer = document.createElement('div');
    layer.className = 'notes-layer';
    const status = document.createElement('div');
    status.setAttribute('role','alert');
    layer.append(status);
    document.body.append(layer);
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'notes-add';
    button.title = add;
    button.setAttribute('aria-label',add);
    button.innerHTML = '<span class="tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 3h18v12l-6 6H3zM15 21v-6h6M7 10h8m-4-4v8"/></svg></span><span class="tool-caption"></span>';
    button.lastChild.textContent = sticky;
    document.querySelector('.dock-d03-rail [data-flight="desk"]').after(button);

    let raw, notes = [], blocked = false;
    const views = new Map();
    function unavailable() {
      blocked = true;
      status.textContent = warning;
    }
    try {
      raw = storage.getItem(key);
      const data = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(data) || data.length > 64 || !data.every(n =>
        n && Number.isFinite(n.x) && Number.isFinite(n.y) &&
        typeof n.title === 'string' && n.title.length <= 90 &&
        typeof n.body === 'string' && n.body.length <= 4000 &&
        typeof n.card === 'boolean')) throw Error('Invalid notes');
      notes = data;
    } catch { unavailable(); }

    function save() {
      if (blocked) return;
      try {
        if (storage.getItem(key) !== raw) return unavailable();
        const next = JSON.stringify(notes);
        storage.setItem(key,next);
        raw = next;
        status.textContent = '';
      } catch { unavailable(); }
    }
    function place(note, node) {
      const {x,y} = camera.toScreen(note);
      node.style.transform = 'translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)';
    }
    new MutationObserver(() => {
      for (const [note,node] of views) place(note,node);
    }).observe(world,{attributes:true,attributeFilter:['style']});

    function show(note) {
      const node = document.createElement('article');
      node.className = 'notes-paper';
      node.innerHTML = '<header><button type="button" class="notes-move"></button><button type="button" class="notes-delete">×</button></header><input maxlength="90" autocomplete="off"><textarea maxlength="4000"></textarea><footer><button type="button"></button></footer>';
      const handle = node.querySelector('.notes-move');
      const del = node.querySelector('.notes-delete');
      const name = node.querySelector('input');
      const text = node.querySelector('textarea');
      const convert = node.querySelector('footer button');
      handle.title = move;
      del.setAttribute('aria-label',remove);
      del.title = remove;
      name.placeholder = title;
      name.setAttribute('aria-label',title);
      text.placeholder = body;
      text.setAttribute('aria-label',body);
      name.value = note.title;
      text.value = note.body;
      function refresh() {
        node.classList.toggle('notes-card',note.card);
        handle.textContent = note.card ? card : sticky;
        convert.textContent = note.card ? revert : promote;
      }
      refresh();
      node.oninput = () => {
        note.title = name.value;
        note.body = text.value;
        save();
      };
      convert.onclick = () => {
        if (!note.card && !note.title.trim()) return name.focus({preventScroll:true});
        note.card = !note.card;
        refresh();
        save();
      };
      del.onclick = () => {
        if ((note.title || note.body) && !confirm(remove + ' «' + (note.title || note.body.slice(0,32)) + '»?')) return;
        notes.splice(notes.indexOf(note),1);
        views.delete(note);
        node.remove();
        save();
        button.focus({preventScroll:true});
      };
      let drag;
      handle.onpointerdown = e => {
        if (drag || e.button !== 0) return;
        const p = camera.toScreen(note);
        drag = {id:e.pointerId,x:p.x-e.clientX,y:p.y-e.clientY};
        handle.setPointerCapture(e.pointerId);
      };
      handle.onpointermove = e => {
        if (drag?.id !== e.pointerId) return;
        const x = Math.max(40,Math.min(innerWidth-40,e.clientX+drag.x));
        const y = Math.max(112,Math.min(innerHeight-110,e.clientY+drag.y));
        Object.assign(note,camera.toWorld({x,y}));
        place(note,node);
      };
      handle.onlostpointercapture = e => {
        if (drag?.id !== e.pointerId) return;
        drag = null;
        save();
      };
      node.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'Escape') button.focus({preventScroll:true});
        if (e.target !== handle || !e.key.startsWith('Arrow')) return;
        e.preventDefault();
        const p = camera.toScreen(note);
        p.x += 10*((e.key === 'ArrowRight')-(e.key === 'ArrowLeft'));
        p.y += 10*((e.key === 'ArrowDown')-(e.key === 'ArrowUp'));
        Object.assign(note,camera.toWorld(p));
        place(note,node);
        save();
      };
      views.set(note,node);
      layer.append(node);
      place(note,node);
      return text;
    }
    notes.forEach(show);
    button.onclick = () => {
      if (notes.length >= 64) {
        if (!blocked) status.textContent = limit;
        return;
      }
      camera.stop();
      const offset = (notes.length % 4)*24;
      const point = camera.toWorld({x:innerWidth/2+(innerWidth<600 ? -32 : offset/2),y:innerHeight*.42+offset});
      const note = {x:point.x,y:point.y,title:'',body:'',card:false};
      notes.push(note);
      show(note).focus({preventScroll:true});
      save();
    };
  }
};
