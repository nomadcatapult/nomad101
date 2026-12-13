'use strict';

(() => {
  const catalog = window.NOMAD_CONTENT;
  if (catalog.articles.some(item => item.id === 'nomad101')) return;
  const lesson = (title, start, summary, ...topics) => ({
    title, start, summary, topics:topics.map(([label,body]) => ({label,body}))
  });
  const ru = lesson('Энциклопедия Nomad101','Первый шаг',
    'Потяни за край листа. Найди в поиске «щурка» и сравни птицу с обложкой. Чтобы вернуться сюда, найди Nomad101.',
    ['Осмотрись','Потяни свободное место на столе. Разведи два пальца или прокрути колесо, чтобы рассмотреть клюв птицы. Правой кнопкой мыши можно менять ракурс.'],
    ['Открой статью','Коснись карточки и выбери хлястик с книгой. Потяни край листа, чтобы прочесть следующую тему. Сверни лист и перетащи карточку.'],
    ['Собери коллекцию','Открой книгу на нижней панели. Подержи карточку, перенеси её в свой карман и отпусти. Вытяни карточку обратно на стол.']);
  const en = lesson('Nomad101 Encyclopedia','First steps',
    'Pull the sheet edge. Search for “bee-eater” and compare the bird with the cover. Search for Nomad101 to return.',
    ['Look around','Drag an empty part of the table. Spread two fingers or use the wheel to inspect the beak. Drag with the right mouse button to tilt the view.'],
    ['Read a card','Tap a card and choose the book tab. Pull the sheet edge to read another topic. Fold the sheet and drag the card.'],
    ['Build a collection','Open the book on the bottom bar. Hold a card, drag it into its pocket and release it. Pull the card back onto the table.']);
  const id = lesson('Ensiklopedia Nomad101','Langkah awal',
    'Tarik tepi lembar. Cari “kirik-kirik” dan bandingkan burung itu dengan sampul. Cari Nomad101 untuk kembali ke sini.',
    ['Lihat sekeliling','Geser bagian meja yang kosong. Rentangkan dua jari atau putar roda tetikus untuk melihat paruhnya. Seret dengan tombol kanan untuk mengubah sudut pandang.'],
    ['Buka artikel','Ketuk kartu dan pilih tab bergambar buku. Tarik tepi lembar untuk membaca topik lain. Lipat lembar lalu geser kartu.'],
    ['Kumpulkan kartu','Buka buku di bilah bawah. Tahan kartu, seret ke kantongnya lalu lepaskan. Tarik kartu kembali ke meja.']);
  const es = lesson('Enciclopedia Nomad101','Primeros pasos',
    'Tira del borde de la hoja. Busca «abejaruco» y compara el ave con la portada. Busca Nomad101 para volver aquí.',
    ['Explora la mesa','Arrastra una zona libre. Separa dos dedos o gira la rueda para observar el pico. Arrastra con el botón derecho para inclinar la vista.'],
    ['Abre un artículo','Toca una ficha y elige la pestaña del libro. Tira del borde de la hoja para leer otro tema. Pliega la hoja y mueve la ficha.'],
    ['Forma tu colección','Abre el libro de la barra inferior. Mantén pulsada una ficha, llévala a su bolsillo y suéltala. Sácala de nuevo a la mesa.']);
  // Append only on the table, preserving the order of every existing home slot.
  catalog.articles.push({
    ...ru, id:'nomad101', type:'technology', english:en.title, indonesian:id.title, spanish:es.title,
    translations:{en,id,es}, aliases:['жесты','книга','помощь','gestures','help','bantuan','ayuda'],
    images:['assets/birds/chestnut-headed-bee-eater.jpg'], thumbnail:'assets/thumbs/chestnut-headed-bee-eater.jpg'
  });
})();
