'use strict';

(() => {
  const catalog = window.NOMAD_CONTENT;
  if (catalog.articles.some(item => item.id === 'nomad101')) return;
  const lesson = (title, start, summary, ...topics) => ({
    title, start, summary, topics:topics.map(([label,body]) => ({label,body}))
  });
  const ru = lesson('Энциклопедия Nomad101','Первый шаг',
    'Добро пожаловать в визуальную энциклопедию! У каждой карточки на столе есть статья. Потяни за хлястик, чтобы открыть следующий лист.',
    ['Осмотрись','Потяни стол за свободное место, чтобы увидеть другие карточки.'],
    ['Приблизь лист','Разведи два пальца на столе или прокрути колесо мыши вперёд.'],
    ['Открой книгу','Нажми на значок книги внизу. В книге у каждой карточки есть свой карман.'],
    ['Найди карточку','Нажми на лупу внизу и введи «соль». В списке появятся подходящие карточки.']);
  const en = lesson('Nomad101 Encyclopedia','First steps',
    'Welcome to the visual encyclopedia! Each card on the table has an article. Pull the tab to open the next sheet.',
    ['Look around','Drag an empty part of the table to see more cards.'],
    ['Zoom in','Spread two fingers on the table or scroll the mouse wheel up.'],
    ['Open the book','Select the book icon at the bottom. Each card has its own pocket in the book.'],
    ['Find a card','Select the magnifying glass at the bottom and type “salt” to see matching cards.']);
  const id = lesson('Ensiklopedia Nomad101','Langkah awal',
    'Selamat datang di ensiklopedia visual! Setiap kartu di meja memiliki artikel. Tarik tab untuk membuka lembar berikutnya.',
    ['Lihat sekeliling','Geser bagian meja yang kosong untuk melihat kartu lain.'],
    ['Perbesar lembar','Rentangkan dua jari di atas meja atau putar roda tetikus ke atas.'],
    ['Buka buku','Pilih ikon buku di bagian bawah. Setiap kartu memiliki kantong sendiri di dalam buku.'],
    ['Cari kartu','Pilih kaca pembesar di bagian bawah dan ketik “garam” untuk melihat kartu yang cocok.']);
  const es = lesson('Enciclopedia Nomad101','Primeros pasos',
    '¡Te damos la bienvenida a la enciclopedia visual! Cada ficha de la mesa tiene un artículo. Tira de la pestaña para abrir la siguiente hoja.',
    ['Explora la mesa','Arrastra una zona libre de la mesa para ver más fichas.'],
    ['Amplía la hoja','Separa dos dedos sobre la mesa o gira la rueda del ratón hacia arriba.'],
    ['Abre el libro','Pulsa el icono del libro en la barra inferior. Cada ficha tiene su propio bolsillo en el libro.'],
    ['Busca una ficha','Pulsa la lupa de la barra inferior y escribe «sal» para ver las fichas que coinciden.']);
  // Append only on the table, preserving the order of every existing home slot.
  catalog.articles.push({
    ...ru, id:'nomad101', type:'technology', english:en.title, indonesian:id.title, spanish:es.title,
    translations:{en,id,es}, aliases:['жесты','книга','помощь','gestures','help','bantuan','ayuda'],
    images:['assets/birds/chestnut-headed-bee-eater.jpg'], thumbnail:'assets/thumbs/chestnut-headed-bee-eater.jpg'
  });
})();
