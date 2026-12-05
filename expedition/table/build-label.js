(() => {
  'use strict';

  const strings = {
    ru:{about:'О приложении',preview:'Тестовая',public:'Публичная',
      copy:'Копировать версию',copied:'Версия скопирована',selected:'Строка выделена. Можно скопировать вручную.'},
    en:{about:'About the app',preview:'Test',public:'Public',
      copy:'Copy version',copied:'Version copied',selected:'The text is selected for manual copying.'},
    id:{about:'Tentang aplikasi',preview:'Uji coba',public:'Publik',
      copy:'Salin versi',copied:'Versi disalin',selected:'Teks dipilih untuk disalin secara manual.'},
    es:{about:'Acerca de la aplicación',preview:'Prueba',public:'Pública',
      copy:'Copiar versión',copied:'Versión copiada',selected:'Texto seleccionado para copiar manualmente.'},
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

  function mount(world, settings) {
    const locale = window.NomadLocale;
    const language = locale.current().primary;
    const t = strings[language] ?? strings.ru;
    const version = build?.version ? `v${build.version}` : '';
    const channel = t[build?.channel] ?? '';
    const aboutLine = [app,version,channel].filter(Boolean).join(' · ');
    const label = {x:-185,y:-1320,width:370,height:118,angle:-2,bottom:.1,elevation:3.1,
      title:'Nomad101',subtitle:locale.t('table.title'),line:version,
      channel,public:build?.channel === 'public'};

    const archive = document.createElement('div');
    archive.className = 'table-build-label';
    archive.setAttribute('aria-hidden','true');
    const title = document.createElement('strong');
    const subtitle = document.createElement('span');
    const edition = document.createElement('div');
    const marker = document.createElement('span');
    const line = document.createElement('span');
    title.textContent = label.title;
    subtitle.textContent = label.subtitle;
    subtitle.className = 'table-build-subtitle';
    edition.className = 'table-build-edition';
    marker.className = 'table-build-channel';
    marker.textContent = channel;
    line.className = 'table-build-line';
    line.textContent = label.line;
    edition.append(line,marker);
    archive.append(title,subtitle,edition);
    archive.toggleAttribute('data-public',label.public);
    Object.assign(archive.style,{left:`${label.x}px`,top:`${label.y}px`,width:`${label.width}px`,height:`${label.height}px`,
      transform:`translateZ(${label.elevation}px) rotate(${label.angle}deg)`});
    window.NomadTableLight.applyPaperDirection(archive,label.angle);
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
