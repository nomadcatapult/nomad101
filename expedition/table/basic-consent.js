'use strict';
(() => {
  const el = id => document.getElementById(id);
  const panel = el('basic-consent');
  if (!panel) return;
  const title = el('diagnostics-title'), mode = el('diagnostics-mode');
  const tools = el('owner-tools');
  const words = {
    ru: {
      title: 'Диагностика', on: 'Отчёты включены', off: 'Отчёты выключены', owner: 'Журнал разработчика',
      intro: 'Чтобы находить сбои и длительные просадки FPS, Nomad Catapult может автоматически получать через Cloudflare версию приложения, тип устройства и браузера, события и показатели графики. Без содержимого доски.',
      terms: 'В активной базе — до 14 дней. Cloudflare видит IP и может обрабатывать данные за рубежом. Сними отметку, чтобы остановить отправку и очистить очередь.',
      age: 'Согласие даёт совершеннолетний пользователь или законный представитель ребёнка.',
      more: 'Данные, сроки, права и контакты', toggle: 'Делиться отчётами о сбоях',
      unavailable: 'Для отправки открой сайт Nomad101 и разреши хранение данных в браузере.',
      failed: 'Не удалось сохранить выбор. Проверь доступ к данным сайта.',
      enabled: 'Отправка автоматическая. Включать FPS не нужно.',
      disabled: 'Базовые отчёты не отправляются.', sent: 'Отчёт доставлен.', pending: 'В очереди на отправку'
    },
    en: {
      title: 'Diagnostics', on: 'Reports on', off: 'Reports off', owner: 'Developer log',
      intro: 'To investigate crashes and sustained frame rate drops, Nomad Catapult can automatically receive the app version, device and browser category, events and graphics metrics via Cloudflare. Board contents are excluded.',
      terms: 'Reports stay in the active database for up to 14 days. Cloudflare sees your IP address and may process data abroad. Uncheck to stop sharing and clear the queue.',
      age: 'Only adults may consent, for themselves or as a child’s legal representative.',
      more: 'Data, retention, rights and contact', toggle: 'Share crash reports',
      unavailable: 'Open the Nomad101 site and allow browser storage to share reports.',
      failed: 'Could not save your choice. Check site storage permissions.',
      enabled: 'Reports are sent automatically. The FPS counter is optional.',
      disabled: 'Basic reports are off.', sent: 'Report delivered.', pending: 'Queued for delivery'
    },
    es: {
      title: 'Diagnóstico', on: 'Envío activado', off: 'Envío desactivado', owner: 'Registro de desarrollo',
      intro: 'Para investigar fallos y caídas prolongadas de FPS, Nomad Catapult puede recibir automáticamente mediante Cloudflare la versión de la aplicación, el tipo de dispositivo y navegador, eventos y datos gráficos. Se excluye el contenido de la mesa.',
      terms: 'Hasta 14 días en la base activa. Cloudflare ve tu IP y puede procesar datos en otros países. Desmarca la casilla para detener el envío y vaciar la cola.',
      age: 'Solo los adultos pueden consentir por sí mismos o como representantes legales de un menor.',
      more: 'Datos, plazos, derechos y contacto', toggle: 'Compartir informes de fallos',
      unavailable: 'Abre el sitio de Nomad101 y permite el almacenamiento del navegador.',
      failed: 'No se pudo guardar la elección. Revisa los permisos de almacenamiento.',
      enabled: 'Envío automático. El contador de FPS es opcional.',
      disabled: 'No se envían informes básicos.', sent: 'Informe recibido.', pending: 'En cola'
    },
    id: {
      title: 'Diagnostik', on: 'Laporan aktif', off: 'Laporan nonaktif', owner: 'Log pengembang',
      intro: 'Untuk menelusuri gangguan dan penurunan FPS berkepanjangan, Nomad Catapult dapat menerima versi aplikasi, jenis perangkat dan peramban, peristiwa serta metrik grafis secara otomatis melalui Cloudflare. Isi papan tidak disertakan.',
      terms: 'Maksimal 14 hari di basis data aktif. Cloudflare melihat IP dan dapat memproses data di luar negeri. Hapus centang untuk berhenti mengirim dan mengosongkan antrean.',
      age: 'Persetujuan diberikan oleh orang dewasa untuk diri sendiri atau sebagai wali sah anak.',
      more: 'Data, masa simpan, hak dan kontak', toggle: 'Bagikan laporan gangguan',
      unavailable: 'Buka situs Nomad101 dan izinkan penyimpanan di peramban.',
      failed: 'Pilihan gagal disimpan. Periksa izin penyimpanan situs.',
      enabled: 'Pengiriman otomatis. Penghitung FPS tidak diperlukan.',
      disabled: 'Laporan dasar tidak dikirim.', sent: 'Laporan terkirim.', pending: 'Dalam antrean'
    }
  };

  function append(parent, tag, id) {
    const node = document.createElement(tag);
    if (id) node.id = id;
    parent.append(node);
    return node;
  }
  const intro = append(panel, 'p', 'basic-purpose');
  const terms = append(panel, 'p', 'basic-terms');
  const age = append(panel, 'p', 'basic-age');
  const more = append(panel, 'a', 'basic-notice');
  more.href = '../../credits.html#crash-reports';
  more.target = '_blank';
  more.rel = 'noopener noreferrer';
  more.hreflang = 'ru';
  const label = append(panel, 'label');
  const check = append(label, 'input', 'basic-toggle');
  check.type = 'checkbox';
  check.autocomplete = 'off';
  check.setAttribute('aria-describedby', 'basic-purpose basic-terms basic-age basic-notice');
  const caption = append(label, 'span');
  const status = append(panel, 'p', 'basic-status');
  status.setAttribute('role', 'status');

  const local = append(panel,'details','basic-local');
  const hint=document.createElement('p');
  panel.insertBefore(hint,local);
  const head = append(local,'summary');
  const source=append(local,'select','basic-source');
  const kinds=['report','previous','current'];
  for(const key of kinds)append(source,'option').value=key;
  source.style.cssText='display:block;width:100%;min-height:44px;font-size:16px;margin-bottom:8px;border:1px solid #927855;border-radius:8px;padding:6px;background:#fffaf1;color:#304638';
  const preview = append(local,'textarea');
  preview.readOnly=true;
  preview.spellcheck=false;
  const copy = append(local,'button','basic-copy');
  const save = append(local,'button','basic-save');
  copy.type=save.type='button';
  const result=append(local,'p');
  result.setAttribute('role','status');
  const messages={
    ru:['В этой тестовой версии отчёты остаются в браузере. На сервер ничего не отправляется.','Журнал хранит до трёх отчётов о сбоях на семь дней, включая тип устройства, версию приложения и события графики. Сними отметку, чтобы удалить их.','Записывать сбои в этом браузере','Запись включена','Запись выключена','Последний отчёт','Сохранить файл','Копировать','Скопировано','Текст выделен. Выбери «Скопировать».','Отчётов пока нет.','Условия отправки в публичной версии','Открой страницу отдельно и разреши сохранение данных сайта, затем перезагрузи её.','Журнал запусков','Открыть стол','Записи счётчика FPS','Для разработчиков','Страница работает без 3D. После резкого закрытия последние события могут потеряться.','Открыть отдельно','Попробовать снова'],
    en:['This test build keeps crash reports in this browser only. Nothing is uploaded.','The log keeps up to three reports for seven days, including the device category, app version and graphics events. Uncheck to clear them.','Record crashes in this browser','Local logging on','Local logging off','Latest report','Save file','Copy','Copied','Text selected. Choose Copy.','No reports yet.','Sharing policy for the public release','Open this page separately and allow site storage, then reload it.','Session log','Open table','FPS logs','Developer tools','This page works without 3D. A sudden shutdown can lose the last few events.','Open separately','Try again'],
    es:['En esta versión de prueba los informes solo se guardan en el navegador. No se envían al servidor.','Se conservan hasta tres informes durante siete días con el tipo de dispositivo, versión y eventos gráficos. Desmarca la casilla para borrarlos.','Registrar fallos en este navegador','Registro local activado','Registro local desactivado','Último informe','Guardar archivo','Copiar','Copiado','Texto seleccionado. Elige Copiar.','Aún no hay informes.','Envío en la versión pública','Abre esta página por separado, permite el almacenamiento y vuelve a cargarla.','Registro de sesiones','Abrir mesa','Registros FPS','Herramientas de desarrollo','Esta página funciona sin 3D. Un cierre inesperado puede hacer que se pierdan los últimos eventos.','Abrir por separado','Reintentar'],
    id:['Versi uji ini hanya menyimpan laporan di peramban. Tidak ada laporan yang dikirim.','Hingga tiga laporan disimpan selama tujuh hari, termasuk jenis perangkat, versi aplikasi dan peristiwa grafis. Hapus centang untuk menghapusnya.','Catat gangguan di peramban ini','Pencatatan lokal aktif','Pencatatan lokal nonaktif','Laporan terakhir','Simpan berkas','Salin','Disalin','Teks dipilih. Pilih Salin.','Belum ada laporan.','Kebijakan pengiriman versi publik','Buka halaman ini secara terpisah, izinkan penyimpanan dan muat ulang.','Riwayat sesi','Buka meja','Catatan FPS','Alat pengembang','Halaman ini berfungsi tanpa 3D. Jika ditutup mendadak, peristiwa terakhir mungkin hilang.','Buka terpisah','Coba lagi']
  };
  const open=append(panel,'a','basic-retry');
  open.rel='noopener noreferrer';
  const urlLang=tools && new URLSearchParams(location.search).get('lang');
  let failed=false,previousOwner,previousWords,previousLocal,m;
  function showReport(auto=false){
    const api=window.NomadBasicReports;
    if(!local.open||!api?.localOnly||!api.active)return;
    const data={report:api.report?.().at(-1),previous:api.previousTrace?.(),current:api.lastTrace?.()};
    for(const option of source.options)option.disabled=!data[option.value];
    if(auto||!data[source.value])source.value=kinds.find(key=>data[key])||'report';
    const last=data[source.value];
    const json=last?JSON.stringify(last,null,2):'';
    if(preview.value!==json)preview.value=json;
    preview.hidden=copy.hidden=save.hidden=!last;
    result.textContent=last?'':m[10];
  }
  local.addEventListener('toggle',()=>showReport(true));
  source.onchange=()=>showReport();
  copy.onclick=async()=>{
    if(!preview.value)return;
    try{await navigator.clipboard.writeText(preview.value);result.textContent=m[8];}
    catch{preview.focus();preview.select();result.textContent=m[9];}
  };
  save.onclick=()=>{
    if(!preview.value)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([preview.value],{type:'application/json'}));
    link.download='nomad101-'+source.value+'.json';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  function render() {
    const api=window.NomadBasicReports;
    const owner=!!api?.owner, paired=!!api?.paired, offline=!!api?.localOnly;
    const pref=urlLang||window.NomadLocale?.current()?.primary;
    const lang=Object.hasOwn(words,pref)?pref:'ru';
    const t=words[lang];
    m=messages[lang];
    if(previousWords!==t||previousLocal!==offline){
      if(title)title.textContent=t.title;
      intro.textContent=offline?m[0]:t.intro;
      terms.textContent=offline?m[1]:t.terms;
      age.textContent=t.age;
      age.hidden=offline;
      more.textContent=offline?m[11]:t.more;
      more.href='../../credits.html?lang='+lang+'#crash-reports';
      more.hreflang=lang;
      caption.textContent=offline?m[2]:t.toggle;
      head.textContent=m[5];
      const names={
        ru:['Отчёт о сбое','Предыдущий запуск','Текущий запуск'],
        en:['Crash report','Previous session','Current session'],
        es:['Informe de fallo','Sesión anterior','Sesión actual'],
        id:['Laporan gangguan','Sesi sebelumnya','Sesi saat ini']
      }[lang];
      source.setAttribute('aria-label',m[5]);
      names.forEach((name,i)=>source.options[i].textContent=name);
      hint.textContent=({
        ru:'После перезапуска открой «Последний отчёт» здесь или в журнале запусков. Если отчёта нет, проверь события запуска. При отключении записи история удаляется.',
        en:'After restarting, open Latest report here or in the session log. If there is no report, check session events. Turning logging off clears the history.',
        es:'Tras reiniciar, abre Último informe aquí o en el registro de sesiones. Si no hay informe, consulta los eventos. Desactivar el registro borra el historial.',
        id:'Setelah memulai ulang, buka Laporan terakhir di sini atau di riwayat sesi. Jika belum ada laporan, lihat peristiwa sesi. Menonaktifkan pencatatan menghapus riwayat.'
      })[lang];
      preview.setAttribute('aria-label',m[5]);
      save.textContent=m[6];copy.textContent=m[7];
      if(tools){
        document.documentElement.lang=lang;
        document.title=m[13]+' · Nomad101';
        document.querySelector('main h1').textContent=m[13];
        document.querySelector('main h1 + p').textContent=m[17];
        document.querySelector('main > p a').textContent=m[14];
        document.querySelector('#fps-archive > summary').textContent=m[15];
        tools.querySelector('summary').textContent=m[16];
      }
      previousWords=t;previousLocal=offline;
    }
    if(tools){
      tools.hidden=location.protocol!=='https:'||offline||window.top!==window;
      if(previousOwner!==owner)tools.open=owner&&!tools.hidden;
    }
    previousOwner=owner;
    panel.hidden=paired;
    check.checked=!paired && api?.choice==='yes';
    label.hidden=check.disabled=paired||!api||(!api.available&&!check.checked);
    const summary=paired?t.owner:offline?(api.active?m[3]:m[4]):api?.active?t.on:t.off;
    if(mode&&mode.textContent!==summary)mode.textContent=summary;
    local.hidden=paired||!offline||!api.active;
    hint.hidden=local.hidden;
    if(local.hidden){local.open=false;preview.value='';result.textContent='';}
    else if(local.open)showReport();
    if(paired)return;
    open.hidden=!!api?.available&&!failed;
    if(!open.hidden){
      open.href='diagnostics.html?lang='+lang;
      open.target=window.top===window?'_self':'_blank';
      open.textContent=window.top===window?m[19]:m[18];
    }
    const message=failed?t.failed:!api?.available?m[12]:offline?summary:
      !api.active?t.disabled:api.pending?t.pending+' · '+api.pending:api.sent?t.sent:t.enabled;
    if(status.textContent!==message)status.textContent=message;
  }
  check.addEventListener('change',()=>{
    const api=window.NomadBasicReports;
    try{failed=!api||api.paired||!api.setEnabled(check.checked);}
    catch{failed=true;}
    render();
  });
  window.addEventListener('nomad-basic-change',render);
  window.addEventListener('pageshow',render);
  document.addEventListener('nomad-languages-apply',render);
  render();
})();
