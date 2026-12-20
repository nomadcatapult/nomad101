(() => {
  'use strict';

  const strings = {
    ru:{about:'О приложении',preview:'Тестовая',public:'Публичная',
      copy:'Копировать версию',copied:'Версия скопирована',failed:'Не удалось скопировать версию.'},
    en:{about:'About the app',preview:'Test',public:'Public',
      copy:'Copy version',copied:'Version copied',failed:'Could not copy the version.'},
    id:{about:'Tentang aplikasi',preview:'Uji coba',public:'Publik',
      copy:'Salin versi',copied:'Versi disalin',failed:'Versi tidak dapat disalin.'},
    es:{about:'Acerca de la aplicación',preview:'Prueba',public:'Pública',
      copy:'Copiar versión',copied:'Versión copiada',failed:'No se pudo copiar la versión.'},
  };
  const app = 'Nomad101 Web App';
  const build = window.NOMAD_BUILD;

  function copyFallback(text, container) {
    const input = document.createElement('textarea');
    input.value = text;
    input.readOnly = true;
    input.tabIndex = -1;
    Object.assign(input.style,{position:'fixed',left:'0',top:'0',width:'1px',height:'1px',opacity:'0',pointerEvents:'none'});
    container.append(input);
    try {
      input.focus({preventScroll:true});
      input.select();
      return document.execCommand?.('copy') === true;
    } finally { input.remove(); }
  }

  function mount(world, settings) {
    const locale = window.NomadLocale;
    const language = locale.current().primary;
    const t = strings[language] ?? strings.ru;
    const version = build?.version ? `v${build.version}` : '';
    const channel = t[build?.channel] ?? '';
    const aboutLine = [app,version,channel].filter(Boolean).join(' · ');
    // Keep the plaque below the exposed tabs of a card resting on the desk
    // (0.1 + 2.8 - 0.22). DOM, mesh and contact support share this height.
    const label = {x:-185,y:-1320,width:370,height:118,angle:-2,bottom:.1,elevation:1.7,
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
        try { copied = copyFallback(aboutLine,settings); }
        catch {}
      }
      status.textContent = copied ? t.copied : t.failed;
      copy.focus();
    });
    return label;
  }

  window.NomadBuildLabel = Object.freeze({mount});
})();
