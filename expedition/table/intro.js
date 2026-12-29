'use strict';

(() => {
  const catalog = window.NOMAD_CONTENT;
  if (catalog.articles.some(item => item.id === 'nomad101')) return;
  const lesson = (title, start, summary, ...topics) => ({
    title, start, summary, topics:topics.map(([label,body]) => ({label,body}))
  });
  const ru = lesson('Энциклопедия Nomad101','Первый шаг',
    'Нажми на этот лист, и снизу появятся вкладки. Чтобы открыть раздел, потяни вкладку на стол или нажми на неё.',
    ['Стол','Потяни за свободное место на столе, чтобы увидеть другие карточки.'],
    ['Масштаб','Чтобы рассмотреть карточку, разведи два пальца на экране или прокрути колесо мыши вперёд.'],
    ['Лист','Перетащи этот лист за заголовок. Чтобы свернуть лист, дважды нажми на заголовок.'],
    ['Поиск','Нажми на лупу внизу экрана и введи «соль». Выбери карточку в списке.']);
  const en = lesson('Nomad101 Encyclopedia','First steps',
    'Tap this sheet to see the tabs along its bottom edge. Tap a tab or drag it onto the table to open a section.',
    ['Table','Drag an empty spot on the table to see more cards.'],
    ['Zoom','To take a closer look at a card, spread two fingers on the screen or scroll the mouse wheel up.'],
    ['Sheet','Drag this sheet by its title. Double-tap the title to put the sheet away.'],
    ['Search','Tap the magnifying glass at the bottom of the screen and type “salt”. Choose a card from the list.']);
  const id = lesson('Ensiklopedia Nomad101','Langkah awal',
    'Ketuk lembar ini untuk melihat tab di tepi bawahnya. Ketuk tab atau seret ke meja untuk membuka satu bagian.',
    ['Meja','Geser bagian meja yang kosong untuk melihat kartu lain.'],
    ['Zoom','Untuk memperbesar kartu, renggangkan dua jari di layar atau putar roda tetikus ke atas.'],
    ['Lembar','Seret judul untuk memindahkan lembar ini. Ketuk judul dua kali untuk menutupnya.'],
    ['Cari','Ketuk ikon kaca pembesar di bawah layar dan ketik “garam”. Pilih kartu dari daftar.']);
  const es = lesson('Enciclopedia Nomad101','Primeros pasos',
    'Toca esta hoja para ver las pestañas del borde inferior. Toca una pestaña o arrástrala a la mesa para abrir una sección.',
    ['Mesa','Arrastra una zona libre de la mesa para ver más fichas.'],
    ['Zoom','Para ampliar una ficha, separa dos dedos en la pantalla o gira la rueda del ratón hacia arriba.'],
    ['Hoja','Arrastra esta hoja por el título. Toca el título dos veces para cerrar la hoja.'],
    ['Buscar','Toca la lupa de la parte inferior de la pantalla y escribe «sal». Elige una ficha de la lista.']);
  // Append only on the table, preserving the order of every existing home slot.
  catalog.articles.push({
    ...ru, id:'nomad101', type:'technology', english:en.title, indonesian:id.title, spanish:es.title,
    translations:{en,id,es}, aliases:['жесты','помощь','gestures','help','bantuan','ayuda'],
    images:['assets/birds/chestnut-headed-bee-eater.jpg'], thumbnail:'assets/thumbs/chestnut-headed-bee-eater.jpg'
  });
})();
