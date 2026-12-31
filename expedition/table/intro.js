'use strict';

(() => {
  const catalog = window.NOMAD_CONTENT;
  if (catalog.articles.some(item => item.id === 'nomad101')) return;
  const lesson = (title, start, summary, ...topics) => ({
    title, start, summary, topics:topics.map(([label,body]) => ({label,body}))
  });
  const ru = lesson('Энциклопедия Nomad101','Первый шаг',
    'Нажми на лист. Внизу появятся вкладки. Нажми на вкладку или вытяни её на стол, чтобы открыть раздел.',
    ['Стол','Проведи пальцем по свободному месту, чтобы осмотреться. Рядом с Nomad101 есть колода. Перетащи верхнюю карточку на стол или положи целиком на дверцу слева, чтобы отправить её вниз колоды.'],
    ['Масштаб','Разведи два пальца, чтобы приблизить стол. Сведи их, чтобы отдалить. Мышью прокрути колёсико.'],
    ['Лист','Потяни за заголовок, чтобы подвинуть лист. Дважды нажми на заголовок, чтобы свернуть его. Чтобы написать свой текст, выбери «＋» внизу экрана и нажми «Лист».'],
    ['Поиск','Нажми на лупу в нижней панели. Введи «соль» и выбери карточку в списке.']);
  const en = lesson('Nomad101 Encyclopedia','First steps',
    'Tap this sheet to reveal the tabs below it. Tap a tab or pull it onto the table to open a section.',
    ['Table','Drag the table between cards to look around. Find the deck beside Nomad101. Drag the top card onto the table or place it fully on the left hatch to send it to the bottom of the deck.'],
    ['Zoom','Spread two fingers to zoom in. Pinch to zoom out. With a mouse, use the scroll wheel.'],
    ['Sheet','Drag the title to move this sheet. Double-tap the title to close it. To write your own sheet, tap ＋ in the bottom toolbar and choose Sheet.'],
    ['Search','Tap the magnifying glass in the bottom toolbar. Type “salt” and choose a card from the results.']);
  const id = lesson('Ensiklopedia Nomad101','Langkah awal',
    'Ketuk lembar ini untuk melihat tab di bawahnya. Ketuk tab atau tarik ke meja untuk membuka bagian.',
    ['Meja','Usap bagian meja yang kosong untuk melihat sekeliling. Di samping Nomad101 ada tumpukan kartu. Tarik kartu teratas ke meja atau letakkan seluruh kartu di atas pintu kiri agar masuk ke bawah tumpukan.'],
    ['Zoom','Renggangkan dua jari untuk memperbesar tampilan. Rapatkan untuk memperkecilnya. Jika memakai tetikus, gunakan roda gulir.'],
    ['Lembar','Seret judul untuk memindahkan lembar ini. Ketuk judul dua kali untuk menutupnya. Untuk menulis, ketuk ＋ di bilah bawah lalu pilih Lembar.'],
    ['Cari','Ketuk ikon kaca pembesar di bilah bawah. Ketik “garam” dan pilih kartu dari daftar.']);
  const es = lesson('Enciclopedia Nomad101','Primeros pasos',
    'Toca esta hoja para ver las pestañas de abajo. Toca una pestaña o arrástrala a la mesa para abrir una sección.',
    ['Mesa','Arrastra una zona libre de la mesa para mirar alrededor. Busca el mazo junto a Nomad101. Lleva la ficha superior a la mesa o colócala entera sobre la compuerta izquierda para enviarla al fondo del mazo.'],
    ['Zoom','Separa dos dedos para acercarte y júntalos para alejarte. Con el ratón, usa la rueda.'],
    ['Hoja','Arrastra el título para mover la hoja. Tócalo dos veces para cerrarla. Para escribir, toca ＋ en la barra inferior y elige Hoja.'],
    ['Buscar','Toca la lupa en la barra inferior. Escribe «sal» y elige una ficha de la lista.']);
  // Append only on the table, preserving the order of every existing home slot.
  catalog.articles.push({
    ...ru, id:'nomad101', type:'technology', english:en.title, indonesian:id.title, spanish:es.title,
    translations:{en,id,es}, aliases:['жесты','помощь','gestures','help','bantuan','ayuda'],
    images:['assets/birds/chestnut-headed-bee-eater.jpg'], thumbnail:'assets/thumbs/chestnut-headed-bee-eater.jpg'
  });
})();
