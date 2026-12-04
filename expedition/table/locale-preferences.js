'use strict';

(() => {
  const storageKey = 'nomad101.locale.v1';
  const legacyKey = 'nomad101.article-name-languages';
  const languages = Object.freeze({ru: 'Русский', en: 'English', id: 'Bahasa Indonesia'});
  const codes = Object.keys(languages);
  const nameFields = {ru: 'title', en: 'english', id: 'indonesian'};
  const defaults = {primary: 'ru', secondary: ['en', 'id']};

  // Each UI string uses the same order as codes. Card content is stored separately.
  const messages = {
    periodicAction: ['Таблица элементов', 'Element table', 'Tabel unsur'],
    periodicHeading: ['Периодическая таблица элементов', 'Periodic table of the elements', 'Tabel periodik unsur'],
    periodicBack: ['К карточке «Соль»', 'To the Salt card', 'Ke kartu Garam'],
    periodicGrid: ['18 групп и 7 периодов, лантаноиды и актиноиды вынесены вниз', '18 groups and 7 periods, with the lanthanides and actinides below', '18 golongan dan 7 periode, dengan lantanida dan aktinida di bawah'],
    periodicLanthanides: ['Лантаноиды', 'Lanthanides', 'Lantanida'],
    periodicActinides: ['Актиноиды', 'Actinides', 'Aktinida'],
    periodicSodium: ['Натрий', 'Sodium', 'Natrium'],
    periodicChlorine: ['Хлор', 'Chlorine', 'Klorin'],
    periodicMercury: ['Ртуть', 'Mercury', 'Raksa'],
    periodicMercuryFact: ['Серебристый металл, жидкий при 20 °C. На образце ртуть в запаянной колбе.', 'A silvery metal that is liquid at 20 °C. The specimen is shown in a sealed vial.', 'Logam keperakan yang cair pada 20 °C. Sampel ditampilkan dalam vial tertutup.'],
    periodicSpecimenSolid: ['Твёрдый металл', 'Solid metal', 'Logam padat'],
    periodicSpecimenLiquid: ['Жидкий металл', 'Liquid metal', 'Logam cair'],
    periodicSpecimenHint: ['Образец на подложке под таблицей.', 'The specimen is on the mount below the chart.', 'Sampel terletak di alas di bawah bagan.'],
    periodicSpecimenConditions: ['20 °C · 1 бар (100 кПа)', '20 °C · 1 bar (100 kPa)', '20 °C · 1 bar (100 kPa)'],
    periodicSodiumSpecimen: ['Серебристый кусочек металлического натрия в закрытой стеклянной ампуле', 'A silvery piece of sodium metal in a sealed glass ampoule', 'Potongan logam natrium keperakan dalam ampul kaca tertutup'],
    periodicMercurySpecimen: ['Жидкая серебристая ртуть на дне запаянной стеклянной колбы', 'Silvery liquid mercury at the bottom of a sealed glass vial', 'Raksa cair keperakan di dasar vial kaca tertutup'],
    periodicFactHeading: ['Натрий и хлор в соли', 'Sodium and chlorine in salt', 'Natrium dan klorin dalam garam'],
    periodicFactHint: ['Выберите выделенный элемент на схеме.', 'Select a highlighted element on the chart.', 'Pilih unsur yang disorot pada bagan.'],
    periodicElementFacts: ['Атомный номер {atomicNumber}, группа {group}, период {period}.', 'Atomic number {atomicNumber}, group {group}, period {period}.', 'Nomor atom {atomicNumber}, golongan {group}, periode {period}.'],
    periodicElementLabel: ['{name} ({symbol}), атомный номер {atomicNumber}', '{name} ({symbol}), atomic number {atomicNumber}', '{name} ({symbol}), nomor atom {atomicNumber}'],
    'book.title': ['Журнал коллекции', 'Collection journal', 'Jurnal koleksi'],
    'book.foldArticle': ['Сначала сверни статью карточки.', 'Fold the card’s article first.', 'Lipat artikel kartu terlebih dahulu.'],
    'book.detachSalt': ['Сначала сложи соляные пруды.', 'Pack up the salt ponds first.', 'Lipat kolam garam terlebih dahulu.'],
    'book.waitCard': ['Дождись, пока карточка остановится.', 'Wait for the card to stop.', 'Tunggu hingga kartu berhenti.'],
    'book.clearCover': ['Освободи место у обложки журнала.', 'Clear some space beside the journal cover.', 'Kosongkan ruang di dekat sampul jurnal.'],
    'book.occupied': ['Карман уже занят.', 'This pocket is occupied.', 'Kantong ini sudah terisi.'],
    'book.stored': ['Карточка в журнале.', 'Card stored in the journal.', 'Kartu disimpan di jurnal.'],
    'book.ownSlot': ['У каждой карточки свой карман.', 'Each card has its own pocket.', 'Setiap kartu memiliki kantong sendiri.'],
    'book.noRoom': ['Здесь нет свободного места на столе.', 'There is no room here on the table.', 'Tidak ada ruang di sini.'],
    'book.returned': ['Карточка вернулась на стол.', 'Card returned to the table.', 'Kartu dikembalikan ke meja.'],
    'book.returnForScene': ['Верни карточку на стол, чтобы открыть пруды.', 'Return the card to the table to open the salt ponds.', 'Kembalikan kartu ke meja untuk membuka kolam garam.'],
    'settings.languageOrder': ['Первый язык — основной. Следующие два добавляют названия на карточки.', 'The first language is primary. Up to two others add names to cards.', 'Bahasa pertama adalah bahasa utama. Hingga dua bahasa lain menambahkan nama pada kartu.'],
    'settings.selectedLanguages': ['Выбранные языки', 'Selected languages', 'Bahasa terpilih'],
    'settings.availableLanguages': ['Доступные языки', 'Available languages', 'Bahasa yang tersedia'],
    'settings.allLanguagesSelected': ['Все языки уже выбраны', 'All languages are selected', 'Semua bahasa sudah dipilih'],
    'settings.languagePrimary': ['Основной', 'Primary', 'Utama'],
    'settings.languageSecondary': ['На карточках', 'Card name', 'Nama kartu'],
    'settings.languageAdd': ['Добавить {name}', 'Add {name}', 'Tambah {name}'],
    'settings.languageRemove': ['Убрать {name}', 'Remove {name}', 'Hapus {name}'],
    'settings.languageUp': ['Поднять {name}', 'Move {name} up', 'Naikkan {name}'],
    'settings.languageDown': ['Опустить {name}', 'Move {name} down', 'Turunkan {name}'],
    'settings.languageChanged': ['Порядок языков: {names}', 'Language order: {names}', 'Urutan bahasa: {names}'],
    'settings.apply': ['Применить языки', 'Apply languages', 'Terapkan bahasa'],
    'settings.storage': ['Браузер запрещает сохранять настройки.', 'Browser settings prevent saving this choice.', 'Pengaturan peramban mencegah penyimpanan pilihan.'],
    'table.viewport': ['Стол с карточками и картой мира', 'Table with cards and a world map', 'Meja dengan kartu dan peta dunia'],
    'table.ponds': ['Пруды', 'Salt ponds', 'Kolam garam'],
    'table.align': ['Выровнять карточку', 'Straighten card', 'Luruskan kartu'],
    'table.saved': ['В моей коллекции', 'In my collection', 'Di koleksi saya'],
    'table.autoPitch': ['На {number}% автоматический наклон достигает 22°.', 'Automatic tilt reaches 22° at {number}%.', 'Kemiringan otomatis mencapai 22° pada {number}%.'],
    'category.plants': ['Растения', 'Plants', 'Tumbuhan'],
    'category.birds': ['Птицы', 'Birds', 'Burung'],
    'category.technologies': ['Технологии', 'Technologies', 'Teknologi'],
    'category.substances': ['Вещества', 'Substances', 'Zat'],
    'search.example': ['Например, пальма или kelapa', 'For example, coconut or kelapa', 'Misalnya, kelapa atau coconut'],
    'search.category': ['Категория', 'Category', 'Kategori'],
    'search.group': ['Подборка', 'Group', 'Kelompok'],
    'search.all': ['Все', 'All', 'Semua'],
    'search.count': ['Карточек: {number}', 'Cards: {number}', 'Kartu: {number}'],
    'search.emptyMine': ['Карточка появится здесь, когда свернёшь её статью.', 'Fold a card’s article to add it to your collection.', 'Lipat artikel kartu untuk menambahkannya ke koleksi.'],
    'map.unavailable': ['Карта не загрузилась.', 'The map did not load.', 'Peta gagal dimuat.'],
    'map.pacific': ['Тихий океан', 'Pacific Ocean', 'Samudra Pasifik'],
    'map.atlantic': ['Атлантический', 'Atlantic', 'Samudra'],
    'map.atlantic2': ['океан', 'Ocean', 'Atlantik'],
    'map.indian': ['Индийский океан', 'Indian Ocean', 'Samudra Hindia'],
    'map.arctic': ['Северный Ледовитый океан', 'Arctic Ocean', 'Samudra Arktik'],
    'map.southern': ['Южный океан', 'Southern Ocean', 'Samudra Selatan'],
    'map.north': ['С', 'N', 'U'],
    'map.credits': ['данные и лицензии', 'data and licenses', 'data dan lisensi'],
    'reader.fold': ['Свернуть', 'Fold', 'Lipat'],
    'reader.foldArrow': ['Свернуть →', 'Fold →', 'Lipat →'],
    'reader.swipe': ['Проведи вправо или нажми Enter', 'Swipe right or press Enter', 'Geser ke kanan atau tekan Enter'],
    'reader.swipeDirection': ['Проведи вправо, чтобы свернуть', 'Swipe right to fold', 'Geser ke kanan untuk melipat'],
    'reader.reading': ['Содержимое листа', 'Sheet contents', 'Isi lembar'],
    'reader.sections': ['Разделы листа', 'Sheet sections', 'Bagian lembar'],
    'reader.links': ['Связи', 'Links', 'Tautan'],
    'reader.onMap': ['На карте', 'On the map', 'Di peta'],
    'reader.reference': ['Урок, печать и PNG', 'Lesson, print and PNG', 'Pelajaran, cetak, dan PNG'],
    'reader.russianReference': ['Полная статья, урок и печать на русском', 'Full article, lesson and print in Russian', 'Artikel lengkap, pelajaran, dan cetak dalam bahasa Rusia'],
    'settings.title': ['Настройки', 'Settings', 'Pengaturan'],
    'settings.close': ['Закрыть настройки', 'Close settings', 'Tutup pengaturan'],
    'settings.languages': ['Языки', 'Languages', 'Bahasa'],
    'settings.primary': ['Основной язык', 'Primary language', 'Bahasa utama'],
    'settings.primaryHint': ['Язык интерфейса и материалов, для которых есть перевод.', 'Language for the interface and translated content.', 'Bahasa antarmuka dan materi yang tersedia dalam terjemahan.'],
    'settings.secondary': ['Дополнительные языки', 'Additional languages', 'Bahasa tambahan'],
    'settings.secondarySlot': ['Дополнительный язык {number}', 'Additional language {number}', 'Bahasa tambahan {number}'],
    'settings.secondaryHint': ['До двух языков для дополнительных строк названий на карточках.', 'Choose up to two languages for extra name lines on cards.', 'Pilih hingga dua bahasa untuk baris nama tambahan pada kartu.'],
    'settings.off': ['Не выбран', 'None', 'Tidak dipilih'],
    'settings.contacts': ['Долёт и столкновения', 'Card momentum and collisions', 'Gerak lanjutan dan tumbukan kartu'],
    'settings.friction': ['Трение карточек', 'Card friction', 'Gesekan kartu'],
    'settings.frictionHint': ['Чем выше значение, тем быстрее карта останавливается.', 'Higher values make cards stop sooner.', 'Nilai yang lebih tinggi membuat kartu lebih cepat berhenti.'],
    'settings.tableFriction': ['По столу', 'On the table', 'Di atas meja'],
    'settings.paperFriction': ['По бумаге', 'On paper', 'Di atas kertas'],
    'settings.resetFriction': ['Сбросить трение', 'Reset friction', 'Atur ulang gesekan'],
    'table.title': ['Стол коллекционера', 'Collector’s table', 'Meja kolektor'],
    'table.desk': ['Стол', 'Table', 'Meja'],
    'table.map': ['Карта мира', 'World map', 'Peta dunia'],
    'table.collection': ['Коллекция', 'Collection', 'Koleksi'],
    'table.search': ['Поиск', 'Search', 'Cari'],
    'table.mine': ['Мои', 'My cards', 'Kartu saya'],
    'table.random': ['Наудачу', 'Random card', 'Kartu acak'],
    'table.gestures': ['Жесты', 'Gestures', 'Gestur'],
    'table.article': ['Статья', 'Article', 'Artikel'],
    'table.branch': ['Ветка', 'Plant relatives', 'Kerabat tumbuhan'],
    'table.save': ['Сохранить карточку', 'Save card', 'Simpan kartu'],
    'table.remove': ['Убрать из моих карточек', 'Remove from my cards', 'Hapus dari kartu saya'],
    'table.close': ['Закрыть', 'Close', 'Tutup'],
    'table.back': ['Назад', 'Back', 'Kembali'],
    'table.actions': ['Действия с карточкой', 'Card actions', 'Tindakan pada kartu'],
    'table.selected': ['Выбранная карточка', 'Selected card', 'Kartu terpilih'],
    'table.navigation': ['Навигация по столу', 'Table navigation', 'Navigasi meja'],
    'table.zoom': ['Масштаб', 'Zoom', 'Zum'],
    'table.zoomIn': ['Приблизить', 'Zoom in', 'Perbesar'],
    'table.zoomOut': ['Отдалить', 'Zoom out', 'Perkecil'],
    'table.camera': ['Камера', 'Camera', 'Kamera'],
    'table.topView': ['Вид сверху', 'Top view', 'Tampak atas'],
    'table.perspective': ['Перспектива', 'Perspective', 'Perspektif'],
    'table.orbit': ['Поворот камеры', 'Rotate camera', 'Putar kamera'],
    'table.fullscreen': ['На весь экран', 'Enter full screen', 'Masuk ke layar penuh'],
    'table.exitFullscreen': ['Выйти из полноэкранного режима', 'Exit full screen', 'Keluar dari layar penuh'],
    'table.fullscreenUnavailable': ['Полноэкранный режим недоступен в этом браузере.', 'Full screen is unavailable in this browser.', 'Layar penuh tidak tersedia di peramban ini.'],
    'table.expandTools': ['Показать панель инструментов', 'Show toolbar', 'Tampilkan bilah alat'],
    'table.collapseTools': ['Свернуть панель инструментов', 'Hide toolbar', 'Sembunyikan bilah alat'],
    'table.expandZoom': ['Показать управление камерой', 'Show camera controls', 'Tampilkan kontrol kamera'],
    'table.collapseZoom': ['Свернуть управление камерой', 'Hide camera controls', 'Sembunyikan kontrol kamera'],
    'category.plant': ['Растение', 'Plant', 'Tumbuhan'],
    'category.bird': ['Птица', 'Bird', 'Burung'],
    'category.technology': ['Технология', 'Technology', 'Teknologi'],
    'category.substance': ['Вещество', 'Substance', 'Zat'],
    'category.element': ['Химический элемент', 'Chemical element', 'Unsur kimia'],
    'search.heading': ['Найти карточку', 'Find a card', 'Cari kartu'],
    'search.placeholder': ['Название карточки', 'Card name', 'Nama kartu'],
    'search.empty': ['Карточки не найдены', 'No cards found', 'Tidak ada kartu yang ditemukan'],
    'search.mine': ['Моя коллекция', 'My collection', 'Koleksi saya'],
    'search.amed': ['Карточки Амеда', 'Cards from Amed', 'Kartu dari Amed'],
    'map.title': ['Карта ареалов', 'Range map', 'Peta persebaran'],
    'map.world': ['Карта мира', 'World map', 'Peta dunia'],
    'map.ocean.pacific': ['Тихий океан', 'Pacific Ocean', 'Samudra Pasifik'],
    'map.ocean.atlantic': ['Атлантический океан', 'Atlantic Ocean', 'Samudra Atlantik'],
    'map.ocean.indian': ['Индийский океан', 'Indian Ocean', 'Samudra Hindia'],
    'map.ocean.arctic': ['Северный Ледовитый океан', 'Arctic Ocean', 'Samudra Arktik'],
    'map.ocean.southern': ['Южный океан', 'Southern Ocean', 'Samudra Selatan'],
    'map.controls': ['Слои карты ареалов', 'Range map layers', 'Lapisan peta persebaran'],
    'map.native': ['Естественный', 'Native', 'Asli'],
    'map.introduced': ['Заносный', 'Introduced', 'Introduksi'],
    'map.nativeRange': ['Естественный ареал', 'Native range', 'Sebaran alami'],
    'map.introducedRange': ['Заносное распространение', 'Introduced range', 'Sebaran hasil introduksi'],
    'map.amed': ['Амед', 'Amed', 'Amed'],
    'map.amedCollection': ['Амед, Бали · региональная подборка', 'Amed, Bali · regional collection', 'Amed, Bali · koleksi menurut wilayah'],
    'map.amedAction': ['Амед, Бали · открыть региональную подборку', 'Amed, Bali · open the regional collection', 'Amed, Bali · buka koleksi menurut wilayah'],
    'map.noRange': ['{name} · нет карты ареала', '{name} · range map unavailable', '{name} · peta persebaran tidak tersedia'],
    'map.speciesRange': ['Карта мира. Ареал вида «{name}» по ботаническим районам.', 'World map showing the range of {name} by botanical region.', 'Peta dunia yang menunjukkan persebaran {name} menurut wilayah botani.'],
    'reader.overview': ['Обзор', 'Overview', 'Ringkasan'],
    'reader.close': ['Свернуть лист', 'Fold the sheet', 'Lipat lembar'],
    'reader.level': ['Уровень {number}', 'Level {number}', 'Tingkat {number}'],
    'reader.print': ['Печать', 'Print', 'Cetak'],
    'reader.lesson': ['Урок', 'Lesson', 'Pelajaran'],
    'reader.fallback': ['На выбранном языке пока нет этого материала. Открыта русская версия.', 'This material is not yet available in your selected language. The Russian version is open.', 'Materi ini belum tersedia dalam bahasa yang dipilih. Versi bahasa Rusia ditampilkan.'],
  };

  const subscribers = new Set();
  let selection = readPreference(true);

  function supported(code) {
    return typeof code === 'string' && Object.hasOwn(languages, code);
  }

  function normalize(value) {
    if (!supported(value?.primary)) return null;
    const primary = value.primary;
    const requested = Array.isArray(value.secondary) ? value.secondary : [];
    const secondary = [...new Set(requested.filter(code => supported(code) && code !== primary))].slice(0, 2);
    return {primary, secondary};
  }

  function parse(value) {
    try { return JSON.parse(value); } catch { return null; }
  }

  function fromLegacy(order) {
    if (!Array.isArray(order) || order.length !== codes.length || !supported(order[0])) return null;
    if (!order.every(code => code === '' || supported(code))) return null;
    const enabled = order.filter(Boolean);
    if (new Set(enabled).size !== enabled.length) return null;
    return {primary: enabled[0], secondary: enabled.slice(1)};
  }

  function readPreference(migrate = false) {
    try {
      const saved = normalize(parse(window.localStorage.getItem(storageKey)));
      if (saved) return saved;
      const legacy = fromLegacy(parse(window.localStorage.getItem(legacyKey)));
      if (migrate && legacy) {
        try { window.localStorage.setItem(storageKey, JSON.stringify(legacy)); }
        catch { /* A readable legacy preference still works when saving is disabled. */ }
      }
      return legacy ?? defaults;
    } catch {
      return defaults;
    }
  }

  function current() {
    return {primary: selection.primary, secondary: [...selection.secondary]};
  }

  function apply(next) {
    if (next.primary === selection.primary && next.secondary.join(',') === selection.secondary.join(',')) return false;
    selection = next;
    for (const notify of subscribers) notify(current());
    return true;
  }

  function set(value) {
    const next = normalize(value);
    if (!next) return current();
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      const enabled = [next.primary, ...next.secondary];
      const padded = codes.map((_, index) => enabled[index] ?? '');
      window.localStorage.setItem(legacyKey, JSON.stringify(padded));
    } catch {
      // The current tab still uses the requested languages when storage is unavailable.
    }
    apply(next);
    return current();
  }

  function nameIn(article, code) {
    const value = (code === 'ru' && article?.displayTitle) || article?.[nameFields[code]];
    const name = typeof value === 'string' ? value.trim() : '';
    return name ? {code, name, label: languages[code]} : null;
  }

  function name(article) {
    return nameIn(article, selection.primary) ?? nameIn(article, 'ru');
  }

  function secondaryNames(article) {
    const displayed = name(article)?.code;
    return selection.secondary.filter(code => code !== displayed).map(code => nameIn(article, code)).filter(Boolean);
  }

  function t(key, params) {
    const translations = Object.hasOwn(messages, key) ? messages[key] : null;
    const message = translations?.[codes.indexOf(selection.primary)] ?? translations?.[0] ?? key;
    return message.replace(/\{(\w+)\}/g, (match, token) => Object.hasOwn(params ?? {}, token) ? String(params[token]) : match);
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) apply(readPreference());
  });

  window.NomadLocale = Object.freeze({languages, current, set, name, secondaryNames, t, subscribe});
})();
