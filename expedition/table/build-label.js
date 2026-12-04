(() => {
  'use strict';

  const strings = {
    ru:{about:'О приложении',preview:'Тестовая',public:'Публичная',build:'Сборка',source:'Исходник',dirty:'с изменениями',
      baseline:'базовый коммит',unknown:'неизвестен',copy:'Копировать версию',copied:'Версия скопирована',selected:'Строка выделена. Можно скопировать вручную.'},
    en:{about:'About the app',preview:'Test',public:'Public',build:'Build',source:'Source',dirty:'with changes',
      baseline:'baseline commit',unknown:'unknown',copy:'Copy version',copied:'Version copied',selected:'The text is selected for manual copying.'},
    id:{about:'Tentang aplikasi',preview:'Uji coba',public:'Publik',build:'Build',source:'Sumber',dirty:'dengan perubahan',
      baseline:'komit dasar',unknown:'tidak diketahui',copy:'Salin versi',copied:'Versi disalin',selected:'Teks dipilih untuk disalin secara manual.'},
    es:{about:'Acerca de la aplicación',preview:'Prueba',public:'Pública',build:'Compilación',source:'Código fuente',dirty:'con cambios',
      baseline:'commit base',unknown:'desconocido',copy:'Copiar versión',copied:'Versión copiada',selected:'Texto seleccionado para copiar manualmente.'},
  };
  const app = 'Nomad101 Web App';
  const build = window.NOMAD_BUILD;

  function copyFallback(field) {
    field.focus();
    const selection = getSelection();
    if (!selection) return false;
    const range = document.createRange();
    range.selectNodeContents(field);
    selection.removeAllRanges();
    selection.addRange(range);
    return document.execCommand?.('copy') === true;
  }

  function mount(world, settings, bookOrigin) {
    if (!build?.packageId || !bookOrigin) return undefined;
    const language = window.NomadLocale.current().primary;
    const t = strings[language] ?? strings.ru;
    const short = build.packageId.slice(0,12);
    const channel = t[build.channel];
    const source = build.source;
    const origin = source.revision
      ? [source.revision, source.kind === 'baseline' ? t.baseline : '', source.dirty ? t.dirty : ''].filter(Boolean).join(', ')
      : t.unknown;
    const text = [app,`v${build.version}`,channel,`${t.build} ${short}`].join(' · ');
    const aboutLine = `${text} · ${t.source}: ${origin}`;
    const rect = window.NomadCollectionBookLayout.motionFootprint(bookOrigin);
    const label = {x:rect.x+96,y:rect.y-75,width:339,height:55,angle:-3,
      title:app,version:`v${build.version}`,channel,short,public:build.channel === 'public'};

    const archive = document.createElement('div');
    archive.className = 'table-build-label';
    archive.setAttribute('aria-hidden','true');
    const title = document.createElement('strong');
    const marker = document.createElement('span');
    const line = document.createElement('span');
    title.textContent = app;
    marker.className = 'table-build-channel';
    marker.textContent = channel;
    line.textContent = `${label.version} · ${short}`;
    archive.append(title,marker,line);
    Object.assign(archive.style,{left:`${label.x}px`,top:`${label.y}px`,width:`${label.width}px`,height:`${label.height}px`,
      transform:`translateZ(1.2px) rotate(${label.angle}deg)`});
    world.append(archive);

    const about = document.createElement('section');
    about.className = 'table-build-about';
    const heading = document.createElement('h3');
    const field = document.createElement('code');
    const copy = document.createElement('button');
    const status = document.createElement('span');
    heading.textContent = t.about;
    field.textContent = aboutLine;
    field.tabIndex = 0;
    field.dir = 'auto';
    copy.textContent = t.copy;
    copy.type = 'button';
    status.setAttribute('role','status');
    status.className = 'screen-reader';
    about.append(heading,field,copy,status);
    settings.append(about);

    copy.addEventListener('click',async () => {
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(aboutLine);
          copied = true;
        }
      } catch {}
      if (!copied) {
        try { copied = copyFallback(field); }
        catch {}
      }
      status.textContent = copied ? t.copied : t.selected;
      if (copied) {
        getSelection()?.removeAllRanges();
        copy.focus();
      }
    });
    return label;
  }

  window.NomadBuildLabel = Object.freeze({mount});
})();
