'use strict';

(() => {
  const storageKey = 'nomad101.locale.v1';
  const legacyKey = 'nomad101.article-name-languages';
  const languages = Object.freeze({ru: 'Русский', en: 'English', id: 'Bahasa Indonesia', es: 'Español'});
  const codes = Object.keys(languages);
  const legacyCodes = ['ru', 'en', 'id'];
  const nameFields = {ru: 'title', en: 'english', id: 'indonesian', es: 'spanish'};
  const defaults = {primary: 'ru', secondary: ['en', 'id'], order: codes};

  // Each UI string uses the same order as codes. Card content is stored separately.
  const macMouse = /^Mac/.test(globalThis.navigator?.platform);
  const windowsMouse = /^Win/.test(globalThis.navigator?.platform);
  const messages = {
    periodicAction: ['Таблица элементов', 'Element table', 'Tabel unsur', 'Tabla de elementos'],
    periodicHeading: ['Периодическая таблица элементов', 'Periodic table of the elements', 'Tabel periodik unsur', 'Tabla periódica de los elementos'],
    periodicBack: ['К карточке «Соль»', 'To the Salt card', 'Ke kartu Garam', 'Ir a la ficha de la sal'],
    periodicGrid: ['18 групп и 7 периодов, лантаноиды и актиноиды вынесены вниз', '18 groups and 7 periods, with the lanthanides and actinides below', '18 golongan dan 7 periode, dengan lantanida dan aktinida di bawah', '18 grupos y 7 períodos, con los lantánidos y los actínidos debajo'],
    periodicLanthanides: ['Лантаноиды', 'Lanthanides', 'Lantanida', 'Lantánidos'],
    periodicActinides: ['Актиноиды', 'Actinides', 'Aktinida', 'Actínidos'],
    periodicSodium: ['Натрий', 'Sodium', 'Natrium', 'Sodio'],
    periodicChlorine: ['Хлор', 'Chlorine', 'Klorin', 'Cloro'],
    periodicMercury: ['Ртуть', 'Mercury', 'Raksa', 'Mercurio'],
    periodicMercuryFact: ['Серебристый металл, жидкий при 20 °C. На образце ртуть в запаянной колбе.', 'A silvery metal that is liquid at 20 °C. The specimen is shown in a sealed vial.', 'Logam keperakan yang cair pada 20 °C. Sampel ditampilkan dalam vial tertutup.', 'Metal plateado, líquido a 20 °C. La muestra está en un frasco sellado.'],
    periodicSpecimenSolid: ['Твёрдый металл', 'Solid metal', 'Logam padat', 'Metal sólido'],
    periodicSpecimenLiquid: ['Жидкий металл', 'Liquid metal', 'Logam cair', 'Metal líquido'],
    periodicSpecimenHint: ['Образец на подложке под таблицей.', 'The specimen is on the mount below the chart.', 'Sampel terletak di alas di bawah bagan.', 'La muestra está sobre el soporte, debajo de la tabla.'],
    periodicSpecimenConditions: ['20 °C · 1 бар (100 кПа)', '20 °C · 1 bar (100 kPa)', '20 °C · 1 bar (100 kPa)', '20 °C · 1 bar (100 kPa)'],
    periodicSodiumSpecimen: ['Серебристый кусочек металлического натрия в закрытой стеклянной ампуле', 'A silvery piece of sodium metal in a sealed glass ampoule', 'Potongan logam natrium keperakan dalam ampul kaca tertutup', 'Trozo plateado de sodio metálico en una ampolla de vidrio sellada'],
    periodicMercurySpecimen: ['Жидкая серебристая ртуть на дне запаянной стеклянной колбы', 'Silvery liquid mercury at the bottom of a sealed glass vial', 'Raksa cair keperakan di dasar vial kaca tertutup', 'Mercurio líquido plateado en el fondo de un frasco de vidrio sellado'],
    periodicFactHeading: ['Натрий и хлор в соли', 'Sodium and chlorine in salt', 'Natrium dan klorin dalam garam', 'Sodio y cloro en la sal'],
    periodicFactHint: ['Выберите выделенный элемент на схеме.', 'Select a highlighted element on the chart.', 'Pilih unsur yang disorot pada bagan.', 'Selecciona un elemento destacado en la tabla.'],
    periodicElementFacts: ['Атомный номер {atomicNumber}, группа {group}, период {period}.', 'Atomic number {atomicNumber}, group {group}, period {period}.', 'Nomor atom {atomicNumber}, golongan {group}, periode {period}.', 'Número atómico {atomicNumber}, grupo {group}, período {period}.'],
    periodicElementLabel: ['{name} ({symbol}), атомный номер {atomicNumber}', '{name} ({symbol}), atomic number {atomicNumber}', '{name} ({symbol}), nomor atom {atomicNumber}', '{name} ({symbol}), número atómico {atomicNumber}'],
    'book.title': ['Журнал коллекции', 'Collection journal', 'Jurnal koleksi', 'Cuaderno de la colección'],
    'book.collect': ['Собрать все карты', 'Collect all cards', 'Kumpulkan semua kartu', 'Reunir todas las fichas'],
    'book.restore': ['Вернуть раскладку', 'Restore layout', 'Pulihkan tata letak', 'Restaurar posiciones'],
    'book.cancel': ['Отмена', 'Cancel', 'Batal', 'Cancelar'],
    'book.cardName': ['«{title}»', '“{title}”', '“{title}”', '«{title}»'],
    'book.empty-desk': ['На столе нет карточек.', 'There are no cards on the table.', 'Tidak ada kartu di meja.', 'No hay fichas en la mesa.'],
    'book.restore-pending': ['Сначала верни сохранённую раскладку.', 'Restore the saved layout first.', 'Pulihkan tata letak tersimpan dahulu.', 'Primero restaura las posiciones guardadas.'],
    'book.no-snapshot': ['Сохранённой раскладки нет.', 'There is no saved layout.', 'Belum ada tata letak tersimpan.', 'No hay posiciones guardadas.'],
    'book.card-on-desk': ['Сначала убери карточку{card} в журнал.', 'Put the card{card} back in the journal first.', 'Simpan kembali kartu{card} di jurnal dahulu.', 'Primero guarda la ficha{card} en el diario.'],
    'book.slot-conflict': ['В журнале место карточки{card} занято или изменилось.', 'The pocket for the card{card} is occupied or has changed.', 'Kantong untuk kartu{card} sudah terisi atau berubah.', 'El bolsillo de la ficha{card} está ocupado o ha cambiado.'],
    'book.stale': ['Раскладка изменилась. Обнови страницу.', 'The layout changed. Reload the page.', 'Tata letak berubah. Muat ulang halaman.', 'Las posiciones han cambiado. Recarga la página.'],
    'book.invalid-snapshot': ['Не удалось прочитать сохранённую раскладку.', 'Could not read the saved layout.', 'Tata letak tersimpan tidak dapat dibaca.', 'No se han podido leer las posiciones guardadas.'],
    'book.invalid-plan': ['Не удалось подготовить перенос. Попробуй ещё раз.', 'Could not prepare the move. Try again.', 'Gagal menyiapkan pemindahan kartu. Coba lagi.', 'No se ha podido preparar el movimiento. Inténtalo de nuevo.'],
    'book.storage': ['Браузеру не удалось сохранить раскладку.', 'The browser could not save the layout.', 'Peramban gagal menyimpan tata letak.', 'El navegador no ha podido guardar las posiciones.'],
    'book.article-open': ['Сначала сверни статью карточки{card}.', 'Close the article for the card{card} first.', 'Lipat artikel kartu{card} dahulu.', 'Primero cierra el artículo de la ficha{card}.'],
    'book.moving': ['Дождись, пока карточки остановятся.', 'Wait for the cards to stop moving.', 'Tunggu sampai kartu berhenti bergerak.', 'Espera a que se detengan las fichas.'],
    'book.book-blocked': ['Журнал занял место карточки{card}. Сдвинь его и повтори.', 'The journal is in the spot for the card{card}. Move the journal and try again.', 'Jurnal menutupi tempat kartu{card}. Geser jurnal dan coba lagi.', 'El diario ocupa el sitio de la ficha{card}. Muévelo e inténtalo de nuevo.'],
    'book.cancelled': ['Перенос отменён.', 'Move cancelled.', 'Pemindahan dibatalkan.', 'Movimiento cancelado.'],
    'book.collected': ['Все карточки в журнале. Раскладка сохранена.', 'All cards are in the journal. Layout saved.', 'Semua kartu ada di jurnal. Tata letak tersimpan.', 'Todas las fichas están en el diario. Posiciones guardadas.'],
    'book.restored': ['Карточки вернулись на свои места.', 'Cards returned to their places.', 'Kartu kembali ke tempat semula.', 'Las fichas han vuelto a su sitio.'],
    'book.failed': ['Не удалось перенести карточки. Попробуй ещё раз.', 'Could not move the cards. Try again.', 'Kartu gagal dipindahkan. Coba lagi.', 'No se han podido mover las fichas. Inténtalo de nuevo.'],
    'book.foldArticle': ['Сначала сверни статью карточки.', 'Fold the card’s article first.', 'Lipat artikel kartu terlebih dahulu.', 'Primero pliega el artículo de la ficha.'],
    'book.detachSalt': ['Сначала сложи соляные пруды.', 'Pack up the salt ponds first.', 'Lipat kolam garam terlebih dahulu.', 'Primero guarda los estanques salineros.'],
    'book.waitCard': ['Дождись, пока карточка остановится.', 'Wait for the card to stop.', 'Tunggu hingga kartu berhenti.', 'Espera a que la ficha se detenga.'],
    'book.clearCover': ['Освободи место у обложки журнала.', 'Clear some space beside the journal cover.', 'Kosongkan ruang di dekat sampul jurnal.', 'Deja espacio libre junto a la tapa del cuaderno.'],
    'book.occupied': ['Карман уже занят.', 'This pocket is occupied.', 'Kantong ini sudah terisi.', 'Este bolsillo está ocupado.'],
    'book.stored': ['Карточка в журнале.', 'Card stored in the journal.', 'Kartu disimpan di jurnal.', 'Ficha guardada en el cuaderno.'],
    'book.discovered': ['{title} — в коллекции', '{title} is in your collection', '{title} ada di koleksimu', '{title} está en tu colección'],
    'book.ownSlot': ['У каждой карточки свой карман.', 'Each card has its own pocket.', 'Setiap kartu memiliki kantong sendiri.', 'Cada ficha tiene su propio bolsillo.'],
    'book.noRoom': ['Здесь нет свободного места на столе.', 'There is no room here on the table.', 'Tidak ada ruang di sini.', 'Aquí no queda espacio libre en la mesa.'],
    'book.returned': ['Карточка вернулась на стол.', 'Card returned to the table.', 'Kartu dikembalikan ke meja.', 'La ficha ha vuelto a la mesa.'],
    'book.returnForScene': ['Верни карточку на стол, чтобы открыть пруды.', 'Return the card to the table to open the salt ponds.', 'Kembalikan kartu ke meja untuk membuka kolam garam.', 'Devuelve la ficha a la mesa para abrir los estanques salineros.'],
    'settings.languageOrder': ['Первый язык — основной. Следующие два добавляют названия на карточки. Перетащи строку, чтобы изменить порядок.', 'The first language is primary. The next two add names to cards. Drag a row to change the order.', 'Bahasa pertama adalah bahasa utama. Dua bahasa berikutnya menambahkan nama pada kartu. Geser baris untuk mengubah urutan.', 'El primer idioma es el principal. Los dos siguientes añaden nombres a las fichas. Arrastra una fila para cambiar el orden.'],
    'settings.languageKeyboard': ['В фокусе строки нажимай стрелки вверх и вниз для перемещения. Home и End переносят в начало и конец списка.', 'On a focused row, use the Up and Down arrows to move it. Home and End move it to the start or end of the list.', 'Saat baris dalam fokus, gunakan panah Atas dan Bawah untuk memindahkannya. Home dan End memindahkannya ke awal dan akhir daftar.', 'Con una fila enfocada, usa las flechas arriba y abajo para moverla. Inicio y Fin la llevan al principio o al final de la lista.'],
    'settings.languageReserve': ['В резерве', 'In reserve', 'Cadangan', 'En reserva'],
    'settings.selectedLanguages': ['Выбранные языки', 'Selected languages', 'Bahasa terpilih', 'Idiomas seleccionados'],
    'settings.availableLanguages': ['Доступные языки', 'Available languages', 'Bahasa yang tersedia', 'Idiomas disponibles'],
    'settings.allLanguagesSelected': ['Все языки уже выбраны', 'All languages are selected', 'Semua bahasa sudah dipilih', 'Ya están seleccionados todos los idiomas'],
    'settings.languagePrimary': ['Основной', 'Primary', 'Utama', 'Principal'],
    'settings.languageSecondary': ['На карточках', 'Card name', 'Nama kartu', 'Nombre en la ficha'],
    'settings.languageAdd': ['Добавить {name}', 'Add {name}', 'Tambah {name}', 'Añadir {name}'],
    'settings.languageRemove': ['Убрать {name}', 'Remove {name}', 'Hapus {name}', 'Quitar {name}'],
    'settings.languageUp': ['Поднять {name}', 'Move {name} up', 'Naikkan {name}', 'Subir {name}'],
    'settings.languageDown': ['Опустить {name}', 'Move {name} down', 'Turunkan {name}', 'Bajar {name}'],
    'settings.languageChanged': ['Порядок языков: {names}', 'Language order: {names}', 'Urutan bahasa: {names}', 'Orden de los idiomas: {names}'],
    'settings.apply': ['Применить языки', 'Apply languages', 'Terapkan bahasa', 'Aplicar idiomas'],
    'settings.retryWebGL': ['Включить 3D', 'Enable 3D', 'Aktifkan 3D', 'Activar 3D'],
    'boot.retry': ['Повторить запуск 3D','Retry 3D','Coba 3D lagi','Reintentar 3D'],
    'boot.previous': ['Предыдущий сбой','Earlier issue','Gangguan sebelumnya','Fallo anterior'],
    'boot.flat': ['Остаться в простом режиме','Stay in simple mode','Tetap di mode sederhana','Seguir en modo simple'],
    'boot.bootstrap-timeout': ['Долгая загрузка стола','Slow desk loading','Meja lambat dimuat','Carga lenta de la mesa'],
    'boot.interrupted-3d': ['Предыдущий запуск 3D прервался','Previous 3D session interrupted','Sesi 3D sebelumnya terputus','Se interrumpió la última sesión 3D'],
    'boot.startup-timeout': ['Запуск 3D занял слишком много времени','3D startup timed out','Waktu mulai 3D habis','Se agotó el tiempo de inicio de 3D'],
    'boot.book-timeout': ['Журнал не успел загрузиться','Journal loading timed out','Waktu memuat jurnal habis','Se agotó el tiempo de carga del diario'],
    'boot.book-mesh': ['Не удалось открыть 3D-журнал','Could not open the 3D journal','Gagal membuka jurnal 3D','No se pudo abrir el diario 3D'],
    'boot.module': ['Модуль 3D не загрузился','3D module failed to load','Modul 3D gagal dimuat','No se pudo cargar el módulo 3D'],
    'boot.context': ['Браузер не предоставил WebGL2','Browser could not provide WebGL2','Peramban tidak menyediakan WebGL2','El navegador no proporcionó WebGL2'],
    'boot.context-lost': ['Связь с графическим устройством потеряна','Graphics device disconnected','Perangkat grafis terputus','Se perdió la conexión con el dispositivo gráfico'],
    'boot.renderer': ['Не удалось подготовить графику 3D','Could not prepare 3D graphics','Gagal menyiapkan grafis 3D','No se pudieron preparar los gráficos 3D'],
    'boot.scene': ['Не удалось собрать сцену 3D','Could not create the 3D scene','Gagal membuat adegan 3D','No se pudo crear la escena 3D'],
    'boot.draw': ['Ошибка отрисовки 3D','3D drawing failed','Gagal menggambar 3D','Error al dibujar en 3D'],
    'settings.storage': ['Браузер запрещает сохранять настройки.', 'Browser settings prevent saving this choice.', 'Pengaturan peramban mencegah penyimpanan pilihan.', 'La configuración del navegador impide guardar esta selección.'],
    'table.viewport': ['Стол с карточками и картой мира', 'Table with cards and a world map', 'Meja dengan kartu dan peta dunia', 'Mesa con fichas y un mapa del mundo'],
    'table.ponds': ['Пруды', 'Salt ponds', 'Kolam garam', 'Estanques salineros'],
    'table.align': ['Выровнять карточку', 'Straighten card', 'Luruskan kartu', 'Enderezar la ficha'],
    'plant.action': ['Посадить растение', 'Plant a specimen', 'Tanam spesimen', 'Plantar un ejemplar'],
    'plant.button': ['Посадить', 'Plant', 'Tanam', 'Plantar'],
    'plant.finish': ['Закрыть', 'Close', 'Tutup', 'Cerrar'],
    'plant.loading': ['Загружается растение…', 'Loading plant…', 'Memuat tanaman…', 'Cargando planta…'],
    'plant.mouse': ['ЛКМ — посадить · ПКМ — выйти', 'Left click to plant · Right click to exit', 'Klik kiri tanam · Klik kanan keluar', 'Izq. plantar · Der. salir'],
    'plant.remove': ['ПКМ — убрать растение', 'Right click to remove plant', 'Klik kanan untuk menghapus tanaman', 'Clic derecho para retirar la planta'],
    'plant.removeFailed': ['Не удалось удалить растение.', 'Could not remove plant.', 'Tanaman gagal dihapus.', 'No se pudo eliminar la planta.'],
    'plant.place': ['Поставь на свободное место стола', 'Place it on a free area of the table', 'Letakkan di ruang kosong pada meja', 'Colócala en un espacio libre de la mesa'],
    'plant.blocked': ['Выбери свободное место на столе.', 'Choose a free area of the table.', 'Pilih ruang kosong pada meja.', 'Elige un espacio libre de la mesa.'],
    'plant.missing': ['Модель растения пока недоступна.', 'The plant model is unavailable.', 'Model tanaman belum tersedia.', 'El modelo de la planta aún no está disponible.'],
    'plant.saved': ['Растение посажено.', 'Specimen planted.', 'Spesimen ditanam.', 'Ejemplar plantado.'],
    'plant.notSaved': ['Растение посажено на эту сессию.', 'Specimen planted for this session.', 'Spesimen ditanam untuk sesi ini.', 'Ejemplar plantado durante esta sesión.'],
    'table.saved': ['В моей коллекции', 'In my collection', 'Di koleksi saya', 'En mi colección'],
    'table.autoPitch': ['На {number}% автоматический наклон достигает 22°.', 'Automatic tilt reaches 22° at {number}%.', 'Kemiringan otomatis mencapai 22° pada {number}%.', 'La inclinación automática alcanza 22° al {number} %.'],
    'category.plants': ['Растения', 'Plants', 'Tumbuhan', 'Plantas'],
    'category.birds': ['Птицы', 'Birds', 'Burung', 'Aves'],
    'category.animals': ['Животные', 'Animals', 'Satwa', 'Animales'],
    'category.technologies': ['Технологии', 'Technologies', 'Teknologi', 'Tecnologías'],
    'category.substances': ['Вещества', 'Substances', 'Zat', 'Sustancias'],
    'search.example': ['Например, пальма или kelapa', 'For example, coconut or kelapa', 'Misalnya, kelapa atau coconut', 'Por ejemplo, cocotero o kelapa'],
    'search.category': ['Категория', 'Category', 'Kategori', 'Categoría'],
    'search.group': ['Подборка', 'Group', 'Kelompok', 'Selección'],
    'search.all': ['Все', 'All', 'Semua', 'Todas'],
    'search.count': ['Карточек: {number}', 'Cards: {number}', 'Kartu: {number}', 'Fichas: {number}'],
    'search.emptyMine': ['Карточка появится здесь, когда свернёшь её статью.', 'Fold a card’s article to add it to your collection.', 'Lipat artikel kartu untuk menambahkannya ke koleksi.', 'La ficha aparecerá aquí cuando pliegues su artículo.'],
    'map.unavailable': ['Карта не загрузилась.', 'The map did not load.', 'Peta gagal dimuat.', 'No se pudo cargar el mapa.'],
    'map.pacific': ['Тихий океан', 'Pacific Ocean', 'Samudra Pasifik', 'Océano Pacífico'],
    'map.atlantic': ['Атлантический', 'Atlantic', 'Samudra', 'Océano'],
    'map.atlantic2': ['океан', 'Ocean', 'Atlantik', 'Atlántico'],
    'map.indian': ['Индийский океан', 'Indian Ocean', 'Samudra Hindia', 'Océano Índico'],
    'map.arctic': ['Северный Ледовитый океан', 'Arctic Ocean', 'Samudra Arktik', 'Océano Ártico'],
    'map.southern': ['Южный океан', 'Southern Ocean', 'Samudra Selatan', 'Océano Austral'],
    'map.north': ['С', 'N', 'U', 'N'],
    'map.credits': ['данные и лицензии', 'data and licenses', 'data dan lisensi', 'datos y licencias'],
    'reader.fold': ['Свернуть', 'Fold', 'Lipat', 'Plegar'],
    'reader.foldArrow': ['Свернуть →', 'Fold →', 'Lipat →', 'Plegar →'],
    'reader.swipe': ['Проведи вправо или нажми Enter', 'Swipe right or press Enter', 'Geser ke kanan atau tekan Enter', 'Desliza a la derecha o pulsa Intro'],
    'reader.swipeDirection': ['Проведи вправо, чтобы свернуть', 'Swipe right to fold', 'Geser ke kanan untuk melipat', 'Desliza a la derecha para plegar'],
    'reader.reading': ['Содержимое листа', 'Sheet contents', 'Isi lembar', 'Contenido de la hoja'],
    'reader.sections': ['Разделы листа', 'Sheet sections', 'Bagian lembar', 'Secciones de la hoja'],
    'reader.links': ['Связи', 'Links', 'Tautan', 'Relaciones'],
    'reader.onMap': ['На карте', 'On the map', 'Di peta', 'Ver en el mapa'],
    'reader.reference': ['Урок, печать и PNG', 'Lesson, print and PNG', 'Pelajaran, cetak, dan PNG', 'Lección, impresión y PNG'],
    'reader.russianReference': ['Полная статья, урок и печать на русском', 'Full article, lesson and print in Russian', 'Artikel lengkap, pelajaran, dan cetak dalam bahasa Rusia', 'Artículo completo, lección e impresión en ruso'],
    'settings.title': ['Настройки', 'Settings', 'Pengaturan', 'Ajustes'],
    'settings.close': ['Закрыть настройки', 'Close settings', 'Tutup pengaturan', 'Cerrar los ajustes'],
    'settings.languages': ['Языки', 'Languages', 'Bahasa', 'Idiomas'],
    'settings.primary': ['Основной язык', 'Primary language', 'Bahasa utama', 'Idioma principal'],
    'settings.primaryHint': ['Язык интерфейса и материалов, для которых есть перевод.', 'Language for the interface and translated content.', 'Bahasa antarmuka dan materi yang tersedia dalam terjemahan.', 'Idioma de la interfaz y del contenido traducido.'],
    'settings.secondary': ['Дополнительные языки', 'Additional languages', 'Bahasa tambahan', 'Idiomas adicionales'],
    'settings.secondarySlot': ['Дополнительный язык {number}', 'Additional language {number}', 'Bahasa tambahan {number}', 'Idioma adicional {number}'],
    'settings.secondaryHint': ['До двух языков для дополнительных строк названий на карточках.', 'Choose up to two languages for extra name lines on cards.', 'Pilih hingga dua bahasa untuk baris nama tambahan pada kartu.', 'Elige hasta dos idiomas para añadir nombres a las fichas.'],
    'settings.off': ['Не выбран', 'None', 'Tidak dipilih', 'Sin seleccionar'],
    'settings.contacts': ['Долёт и столкновения', 'Card momentum and collisions', 'Gerak lanjutan dan tumbukan kartu', 'Inercia y colisiones de las fichas'],
    'settings.friction': ['Трение карточек', 'Card friction', 'Gesekan kartu', 'Fricción de las fichas'],
    'settings.frictionHint': ['Чем выше значение, тем быстрее карта останавливается.', 'Higher values make cards stop sooner.', 'Nilai yang lebih tinggi membuat kartu lebih cepat berhenti.', 'Cuanto mayor sea el valor, antes se detendrán las fichas.'],
    'settings.tableFriction': ['По столу', 'On the table', 'Di atas meja', 'Sobre la mesa'],
    'settings.paperFriction': ['По бумаге', 'On paper', 'Di atas kertas', 'Sobre el papel'],
    'settings.resetFriction': ['Сбросить трение', 'Reset friction', 'Atur ulang gesekan', 'Restablecer la fricción'],
    'settings.binding': ['Переплёт', 'Book binding', 'Jilid buku', 'Encuadernación'],
    'settings.bindingSpine': ['Корешок', 'Spine', 'Punggung buku', 'Lomo'],
    'settings.bindingStrap': ['Ремень', 'Strap', 'Tali', 'Correa'],
    'settings.bindingPosition': ['Положение ремня', 'Strap position', 'Posisi tali', 'Posición de la correa'],
    'settings.bindingCenter': ['По центру', 'Centered', 'Di tengah', 'En el centro'],
    'settings.bindingUp': ['Выше на {n} мм', '{n} mm higher', '{n} mm ke atas', '{n} mm más arriba'],
    'settings.bindingDown': ['Ниже на {n} мм', '{n} mm lower', '{n} mm ke bawah', '{n} mm más abajo'],
    'settings.bindingReset': ['Сбросить переплёт', 'Reset binding', 'Atur ulang jilid', 'Restablecer encuadernación'],
    'table.title': ['Стол коллекционера', 'Collector’s table', 'Meja kolektor', 'Mesa de colección'],
    'table.desk': ['Стол', 'Table', 'Meja', 'Mesa'],
    'table.map': ['Карта мира', 'World map', 'Peta dunia', 'Mapa del mundo'],
    'table.collection': ['Коллекция', 'Collection', 'Koleksi', 'Colección'],
    'table.search': ['Поиск', 'Search', 'Cari', 'Buscar'],
    'table.mine': ['Мои', 'My cards', 'Kartu saya', 'Mis fichas'],
    'table.random': ['Наудачу', 'Random card', 'Kartu acak', 'Al azar'],
    'table.gestures': ['Жесты', 'Gestures', 'Gestur', 'Gestos'],
    'table.article': ['Статья', 'Article', 'Artikel', 'Artículo'],
    'kinship.open': ['Древо родства', 'Family tree', 'Pohon kekerabatan', 'Árbol de parentesco'],
    'kinship.visit': ['К карточке', 'Go to card', 'Ke kartu', 'Ir a la ficha'],
    'kinship.order': ['Порядок {order}', 'Order {order}', 'Ordo {order}', 'Orden {order}'],
    'kinship.one': ['1 признанный вид', '1 accepted species', '1 spesies diakui', '1 especie aceptada'],
    'kinship.five': ['5 признанных видов', '5 accepted species', '5 spesies diakui', '5 especies aceptadas'],
    'kinship.borassus': ['Другой вид этого рода — Borassus aethiopum', 'Another species in this genus — Borassus aethiopum', 'Spesies lain dalam genus ini — Borassus aethiopum', 'Otra especie de este género — Borassus aethiopum'],
    'kinship.more': ['Ещё 4 вида', '4 more species', '4 spesies lain', '4 especies más'],
    'kinship.family': ['В коллекции показаны 3 вида', '3 species in this collection', '3 spesies dalam koleksi', '3 especies en la colección'],
    'kinship.group': ['В коллекции показан 1 вид', '1 species in this collection', '1 spesies dalam koleksi', '1 especie en la colección'],
    'kinship.back': ['Назад · {name}', 'Back to {name}', 'Kembali ke {name}', 'Volver a {name}'],
    'kinship.choose': ['Выбери вид', 'Choose a species', 'Pilih spesies', 'Elige una especie'],
    'kinship.failed': ['Не удалось открыть древо родства', 'Cannot open the family tree', 'Pohon kekerabatan tidak dapat dibuka', 'No se pudo abrir el árbol de parentesco'],
    'table.branch': ['Ветка', 'Plant relatives', 'Kerabat tumbuhan', 'Parientes botánicos'],
    'table.save': ['Сохранить карточку', 'Save card', 'Simpan kartu', 'Guardar ficha'],
    'table.remove': ['Убрать из моих карточек', 'Remove from my cards', 'Hapus dari kartu saya', 'Quitar de mis fichas'],
    'table.close': ['Закрыть', 'Close', 'Tutup', 'Cerrar'],
    'table.back': ['Назад', 'Back', 'Kembali', 'Atrás'],
    'table.actions': ['Действия с карточкой', 'Card actions', 'Tindakan pada kartu', 'Acciones de la ficha'],
    'table.selected': ['Выбранная карточка', 'Selected card', 'Kartu terpilih', 'Ficha seleccionada'],
    'table.navigation': ['Навигация по столу', 'Table navigation', 'Navigasi meja', 'Navegación por la mesa'],
    'table.zoom': ['Масштаб', 'Zoom', 'Zum', 'Zoom'],
    'table.zoomIn': ['Приблизить', 'Zoom in', 'Perbesar', 'Acercar'],
    'table.zoomOut': ['Отдалить', 'Zoom out', 'Perkecil', 'Alejar'],
    'table.camera': ['Камера', 'Camera', 'Kamera', 'Cámara'],
    'table.topView': ['Вид сверху', 'Top view', 'Tampak atas', 'Vista desde arriba'],
    'table.perspective': ['Перспектива', 'Perspective', 'Perspektif', 'Perspectiva'],
    'table.fullscreen': ['На весь экран', 'Enter full screen', 'Masuk ke layar penuh', 'Ver a pantalla completa'],
    'table.exitFullscreen': ['Выйти из полноэкранного режима', 'Exit full screen', 'Keluar dari layar penuh', 'Salir de pantalla completa'],
    'table.fullscreenUnavailable': ['Полноэкранный режим недоступен в этом браузере.', 'Full screen is unavailable in this browser.', 'Layar penuh tidak tersedia di peramban ini.', 'La pantalla completa no está disponible en este navegador.'],
    'table.expandTools': ['Показать панель инструментов', 'Show toolbar', 'Tampilkan bilah alat', 'Mostrar la barra de herramientas'],
    'table.collapseTools': ['Свернуть панель инструментов', 'Hide toolbar', 'Sembunyikan bilah alat', 'Ocultar la barra de herramientas'],
    'table.expandZoom': ['Показать управление камерой', 'Show camera controls', 'Tampilkan kontrol kamera', 'Mostrar los controles de la cámara'],
    'table.collapseZoom': ['Свернуть управление камерой', 'Hide camera controls', 'Sembunyikan kontrol kamera', 'Ocultar los controles de la cámara'],
    'category.plant': ['Растение', 'Plant', 'Tumbuhan', 'Planta'],
    'category.bird': ['Птица', 'Bird', 'Burung', 'Ave'],
    'category.animal': ['Животное', 'Animal', 'Satwa', 'Animal'],
    'reader.previewArt': ['Иллюстрация для локального просмотра', 'Illustration for local preview', 'Ilustrasi untuk pratinjau lokal', 'Ilustración para la vista previa local'],
    'category.technology': ['Технология', 'Technology', 'Teknologi', 'Tecnología'],
    'category.substance': ['Вещество', 'Substance', 'Zat', 'Sustancia'],
    'category.element': ['Химический элемент', 'Chemical element', 'Unsur kimia', 'Elemento químico'],
    'search.heading': ['Найти карточку', 'Find a card', 'Cari kartu', 'Encontrar una ficha'],
    'search.placeholder': ['Название карточки', 'Card name', 'Nama kartu', 'Nombre de la ficha'],
    'search.empty': ['Карточки не найдены', 'No cards found', 'Tidak ada kartu yang ditemukan', 'No se encontraron fichas'],
    'search.mine': ['Моя коллекция', 'My collection', 'Koleksi saya', 'Mi colección'],
    'map.title': ['Карта ареалов', 'Range map', 'Peta persebaran', 'Mapa de distribución'],
    'map.world': ['Карта мира', 'World map', 'Peta dunia', 'Mapa del mundo'],
    'map.ocean.pacific': ['Тихий океан', 'Pacific Ocean', 'Samudra Pasifik', 'Océano Pacífico'],
    'map.ocean.atlantic': ['Атлантический океан', 'Atlantic Ocean', 'Samudra Atlantik', 'Océano Atlántico'],
    'map.ocean.indian': ['Индийский океан', 'Indian Ocean', 'Samudra Hindia', 'Océano Índico'],
    'map.ocean.arctic': ['Северный Ледовитый океан', 'Arctic Ocean', 'Samudra Arktik', 'Océano Ártico'],
    'map.ocean.southern': ['Южный океан', 'Southern Ocean', 'Samudra Selatan', 'Océano Austral'],
    'map.controls': ['Слои карты ареалов', 'Range map layers', 'Lapisan peta persebaran', 'Capas del mapa de distribución'],
    'map.native': ['Естественный', 'Native', 'Asli', 'Nativa'],
    'map.introduced': ['Заносный', 'Introduced', 'Introduksi', 'Introducida'],
    'map.modeledRange': ['Модель iNaturalist', 'iNaturalist model', 'Model iNaturalist', 'Modelo iNaturalist'],
    'map.nativeRange': ['Естественный ареал', 'Native range', 'Sebaran alami', 'Distribución nativa'],
    'map.introducedRange': ['Заносный ареал', 'Introduced range', 'Sebaran hasil introduksi', 'Distribución introducida'],
    'map.noRange': ['{name} · нет карты ареала', '{name} · range map unavailable', '{name} · peta persebaran tidak tersedia', '{name} · mapa de distribución no disponible'],
    'map.speciesRange': ['Карта мира. Ареал вида «{name}» по ботаническим районам.', 'World map showing the range of {name} by botanical region.', 'Peta dunia yang menunjukkan persebaran {name} menurut wilayah botani.', 'Mapa del mundo con la distribución de {name} por regiones botánicas.'],
    'reader.overview': ['Обзор', 'Overview', 'Ringkasan', 'Resumen'],
    'reader.close': ['Свернуть лист', 'Fold the sheet', 'Lipat lembar', 'Plegar la hoja'],
    'reader.level': ['Уровень {number}', 'Level {number}', 'Tingkat {number}', 'Nivel {number}'],
    'reader.print': ['Печать', 'Print', 'Cetak', 'Imprimir'],
    'reader.lesson': ['Урок', 'Lesson', 'Pelajaran', 'Lección'],
    'reader.unavailable': ['Статья пока недоступна. Попробуй открыть её ещё раз.', 'Article unavailable. Try opening it again.', 'Artikel belum tersedia. Coba buka lagi.', 'El artículo no está disponible. Intenta abrirlo de nuevo.'],
    'reader.fallback': ['На выбранном языке пока нет этого материала. Открыта русская версия.', 'This material is not yet available in your selected language. The Russian version is open.', 'Materi ini belum tersedia dalam bahasa yang dipilih. Versi bahasa Rusia ditampilkan.', 'Este contenido aún no está disponible en el idioma seleccionado. Se muestra la versión en ruso.'],
    'gesture.wheel': ["Колесо или щипок","Wheel or pinch","Roda gulir atau cubit","Rueda o pellizco"],
    'gesture.wheelAction': ["Приблизить точку под курсором","Zoom around the pointer","Perbesar di sekitar penunjuk","Acercar en el punto del cursor"],
    'gesture.pan': ["Потянуть пустое место","Drag the empty table","Seret area meja yang kosong","Arrastrar un espacio vacío"],
    'gesture.panMouse': windowsMouse ? ["Два пальца или средняя кнопка","Two fingers or middle drag","Dua jari atau seret tengah","Dos dedos o arrastre central"] : macMouse ? ["Два пальца или Shift + правая кнопка","Two fingers or Shift + right drag","Dua jari atau Shift + seret kanan","Dos dedos o Mayús + arrastre derecho"] : ["Два пальца или правая кнопка","Two fingers or right drag","Dua jari atau seret kanan","Dos dedos o arrastre derecho"],
    'gesture.panAction': ["Передвинуть камеру","Pan the camera","Geser kamera","Desplazar la cámara"],
    'gesture.orbitMouse': windowsMouse ? ["Правая кнопка, Alt + левая или Alt + прокрутка","Right drag, Alt + left drag or Alt + scroll","Seret tombol kanan, Alt + seret kiri atau Alt + gulir","Botón derecho, Alt + arrastre izquierdo o Alt + rueda"] : macMouse ? ["Потяни правой кнопкой или нажми двумя пальцами и веди","Right drag or press and drag with two fingers","Seret dengan tombol kanan atau tekan dan seret dengan dua jari","Arrastra con el botón derecho o pulsa y arrastra con dos dedos"] : ["Средняя кнопка, Alt + левая или Alt + прокрутка","Middle drag, Alt + left drag or Alt + scroll","Seret tombol tengah, Alt + seret kiri atau Alt + gulir","Botón central, Alt + arrastre izquierdo o Alt + rueda"],
    'gesture.orbitMouseAction': ["Вращай камеру. На выбранной модели правая кнопка вращает её. Для компаса и линейки удерживай ещё и левую.","Orbit the camera. Right-drag a selected model to rotate it. For the compass or ruler, also hold the left button.","Putar kamera. Seret tombol kanan pada model terpilih untuk memutarnya. Untuk kompas atau penggaris, tahan juga tombol kiri.","Gira la cámara. Arrastra con el botón derecho sobre el modelo seleccionado para girarlo. Para la brújula y la regla mantén también el izquierdo."],
    'gesture.rollMouse': macMouse ? ["Option + прокрутка или Option + левая кнопка","Option + scroll or Option + left drag","Option + gulir atau Option + seret kiri","Opción + rueda u Opción + arrastre izquierdo"] : ["Shift + правая кнопка","Shift + right drag","Shift + seret kanan","Mayús + arrastre derecho"],
    'gesture.rollMouseAction': ["Накренить изображение","Roll the view","Miringkan pandangan","Inclinar la vista"],
    'gesture.moveCard': ["Потянуть карточку","Drag a card","Seret kartu","Arrastrar una ficha"],
    'gesture.moveCardAction': ["Переложить её или вытащить из-под соседей","Move it or pull it out from under its neighbors","Pindahkan atau tarik dari bawah kartu lain","Moverla o sacarla de debajo de otras fichas"],
    'gesture.throwCard': ["Бросок","Flick","Lempar","Lanzar"],
    'gesture.throwCardAction': ["Быстро потяни карточку и отпусти, чтобы она проскользила дальше","Drag quickly and release to send a card gliding","Seret cepat lalu lepaskan agar kartu meluncur","Arrastra rápido y suelta la ficha para que se deslice"],
    'gesture.page': ["Лист статьи","Article sheet","Lembar artikel","Hoja del artículo"],
    'gesture.pageMouseAction': ["Нажми на лист и вытяни вкладку за нижний край. Дважды нажми на заголовок раздела, чтобы свернуть его.","Tap the sheet and pull a tab from its lower edge. Double-tap the section title to close it.","Ketuk lembar dan tarik tab dari tepi bawahnya. Ketuk judul bagian dua kali untuk menutupnya.","Toca la hoja y tira de una pestaña del borde inferior. Toca dos veces el título de la sección para cerrarla."],
    'gesture.pageTouchAction': ["Нажми на лист и вытяни вкладку за нижний край. Дважды нажми на заголовок раздела, чтобы свернуть его.","Tap the sheet and pull a tab from its lower edge. Double-tap the section title to close it.","Ketuk lembar dan tarik tab dari tepi bawahnya. Ketuk judul bagian dua kali untuk menutupnya.","Toca la hoja y tira de una pestaña del borde inferior. Toca dos veces el título de la sección para cerrarla."],
    'gesture.stack': ["Shift + колесо","Shift + wheel","Shift + roda gulir","Mayús + rueda"],
    'gesture.stackAction': ["Перебрать стопку. Клик выбирает карточку","Browse the stack. Click to select a card","Telusuri tumpukan. Klik untuk memilih kartu","Recorrer la pila. Haz clic para elegir una ficha"],
    'gesture.keys': ["+ / −, стрелки, Esc","+ / −, arrows, Esc","+ / −, tombol panah, Esc","+ / −, flechas, Esc"],
    'gesture.keysAction': ["Масштаб, перемещение, свернуть лист","Zoom, move or fold the sheet","Zum, geser, atau lipat lembar","Acercar, desplazar o plegar la hoja"],
    'gesture.reset': ["Сбросить ручной поворот и крен","Reset manual orbit and roll","Atur ulang orbit manual dan kemiringan","Restablecer la órbita manual y la inclinación"],
    'gesture.twoFingers': ["Два пальца","Two fingers","Dua jari","Dos dedos"],
    'gesture.twoFingersAction': ["Веди оба пальца вверх или вниз для наклона. Одновременно меняй масштаб и поворачивай вокруг точки между пальцами.","Slide both fingers up or down to tilt. Pinch and twist around the initial midpoint at the same time.","Geser dua jari ke atas atau ke bawah untuk mengatur kemiringan. Cubit dan putar bersamaan di sekitar titik tengah awal.","Desliza dos dedos hacia arriba o abajo para inclinar. Al mismo tiempo puedes ampliar y girar alrededor del punto medio inicial."],
    'gesture.camera': ["Камера","Camera","Kamera","Cámara"],
    'gesture.cameraAction': ["Включи камеру. Одним пальцем меняй поворот и наклон, двумя — крен, наклон и масштаб.","Enable camera mode. Drag one finger to orbit and tilt. Use two to roll, tilt and zoom.","Aktifkan mode kamera. Seret satu jari untuk mengorbit dan menunduk. Gunakan dua jari untuk memutar, memiringkan dan mengatur skala.","Activa la cámara. Con un dedo gira e inclina. Con dos, rota, inclina y ajusta el zoom."],
    'gesture.top': ["Вид сверху","Top view","Tampak atas","Vista superior"],
    'gesture.topAction': ["Сбросить поворот и крен","Reset orbit and roll","Atur ulang orbit dan kemiringan","Restablecer la órbita y la inclinación"],
    'gesture.tapCard': ["Коснуться карточки","Tap a card","Ketuk kartu","Tocar una ficha"],
    'gesture.tapCardAction': ["Показать действия","Show actions","Tampilkan tindakan","Mostrar las acciones"],
    'gesture.installTitle': ["На экран устройства","Add to your home screen","Tambahkan ke layar utama","Añadir a la pantalla de inicio"],
    'gesture.installSafari': ["Safari на iPhone: «Поделиться» → «На экран “Домой”» → «Открывать как веб‑приложение».","Safari on iPhone: Share → Add to Home Screen → Open as Web App.","Safari di iPhone: Bagikan → Tambahkan ke Layar Utama → Buka sebagai App Web.","Safari en iPhone: Compartir → Añadir a pantalla de inicio → Abrir como app web."],
    'gesture.installChrome': ["Chrome на Android: меню ⋮ → «Установить» или «Добавить на главный экран».","Chrome on Android: menu ⋮ → Install or Add to home screen.","Chrome di Android: menu ⋮ → Instal atau Tambahkan ke layar utama.","Chrome en Android: menú ⋮ → Instalar o Añadir a pantalla de inicio."],
    'gesture.contactLab': ["Стенд «Контакты карточек» →","Card contact demo →","Demo kontak kartu →","Demostración de contacto de fichas →"],
    'gesture.stackLab': ["Стопка и доска →","Stack and board →","Tumpukan dan papan →","Pila y tablero →"],
    'gesture.close': ["Закрыть подсказку","Close help","Tutup bantuan","Cerrar la ayuda"],
    'table.homeLink': ["Nomad101, к столу","Nomad101, to the table","Nomad101, ke meja","Nomad101, ir a la mesa"],
    'table.cardActions': ["Действия с карточкой","Card actions","Tindakan kartu","Acciones de la ficha"],
    'table.toolbox': ["Инструменты стола","Table tools","Alat meja","Herramientas de la mesa"],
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
    const ranked = Array.isArray(value.order) ? value.order.filter(supported) : [];
    return {primary, secondary, order: [...new Set([primary, ...secondary, ...ranked, ...codes])]};
  }

  function parse(value) {
    try { return JSON.parse(value); } catch { return null; }
  }

  function fromLegacy(order) {
    if (!Array.isArray(order) || ![legacyCodes.length, codes.length].includes(order.length) || !supported(order[0])) return null;
    if (!order.every(code => code === '' || supported(code))) return null;
    const enabled = order.filter(Boolean);
    if (new Set(enabled).size !== enabled.length) return null;
    return normalize({primary: enabled[0], secondary: enabled.slice(1), order: enabled});
  }

  function readPreference(migrate = false) {
    try {
      const saved = normalize(parse(localStorage.getItem(storageKey)));
      if (saved) return saved;
      const legacy = fromLegacy(parse(localStorage.getItem(legacyKey)));
      if (migrate && legacy) {
        try { localStorage.setItem(storageKey, JSON.stringify(legacy)); }
        catch { /* A readable legacy preference still works when saving is disabled. */ }
      }
      return legacy ?? defaults;
    } catch {
      return defaults;
    }
  }

  function current() {
    return {primary: selection.primary, secondary: [...selection.secondary], order: [...selection.order]};
  }

  function apply(next) {
    if (next.order.join(',') === selection.order.join(',') && next.secondary.join(',') === selection.secondary.join(',')) return false;
    selection = next;
    for (const notify of subscribers) notify(current());
    return true;
  }

  function set(value) {
    const next = normalize(value);
    if (!next) return current();
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      const enabled = [next.primary, ...next.secondary].filter(code => legacyCodes.includes(code));
      const padded = legacyCodes.map((_, index) => enabled[index] ?? '');
      localStorage.setItem(legacyKey, JSON.stringify(padded));
    } catch {
      // The current tab still uses the requested languages when storage is unavailable.
    }
    apply(next);
    return current();
  }

  function nameIn(article, code) {
    const value = (code === 'ru' && article?.displayTitle) || article?.[nameFields[code]]
      || (code === 'es' && article?.translations?.es?.title);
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
