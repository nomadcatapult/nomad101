'use strict';

(() => {
  const languages = ['ru', 'en', 'id', 'es'];
  const data = window.NOMAD_ARTICLE_LANGUAGES ?? {};
  const interfaceLabels = {
    publicEdition:['открытая бета','open beta','beta terbuka','beta abierta'],
    localEdition:['локальный прототип','local preview','pratinjau lokal','vista previa local'],
    draft:['Текстовый черновик','Text draft','Draf teks','Borrador de texto'],
    catalogue:['Коллекция','Collection','Koleksi','Colección'],
    nearby:['Вокруг меня','Near me','Di sekitar saya','Cerca de mí'],
    read:['Читать','Read','Baca','Leer'],
    study:['Изучать','Learn','Pelajari','Aprender'],
    mode:['Режим','Mode','Mode','Modo'],
    printPDF:['Печать / PDF','Print / PDF','Cetak / PDF','Imprimir / PDF'],
    cardPNG:['Карточка PNG','PNG card','Kartu PNG','Ficha PNG'],
    printTitle:['Печатная статья','Print article','Cetak artikel','Imprimir el artículo'],
    printIntro:['В печатной версии есть все этапы, справочные сведения и источники. Выбери бумагу; в диалоге браузера можно сохранить PDF.','The printed version includes every stage, reference details and sources. Select the paper size. The browser print dialog can also save a PDF.','Versi cetak memuat semua tahap, informasi rujukan, dan sumber. Pilih ukuran kertas. Dialog cetak peramban juga dapat menyimpan PDF.','La versión impresa incluye todas las etapas, información de referencia y fuentes. Elige el tamaño del papel. El diálogo del navegador también permite guardar un PDF.'],
    printOpen:['Открыть печать','Open print dialog','Buka dialog cetak','Abrir diálogo de impresión'],
    close:['Закрыть','Close','Tutup','Cerrar'],
    pngIntro:['Краткая версия с иллюстрацией для заметки или поста. Для полной статьи выбери печать / PDF.','A short illustrated version for a note or post. Select Print / PDF for the full article.','Versi ilustrasi singkat untuk catatan atau kiriman. Pilih Cetak / PDF untuk artikel lengkap.','Versión breve e ilustrada para una nota o publicación. Elige Imprimir / PDF para el artículo completo.'],
    downloadPNG:['Скачать PNG','Download PNG','Unduh PNG','Descargar PNG'],
    previewPNG:['Предпросмотр изображения','Image preview','Pratinjau gambar','Vista previa de la imagen'],
    preparing:['Подготовка…','Preparing…','Menyiapkan…','Preparando…'],
    pngReady:['PNG подготовлен.','PNG is ready.','PNG siap.','El PNG está listo.'],
    pngError:['Не удалось собрать карточку.','Could not create the card.','Kartu tidak dapat dibuat.','No se pudo crear la ficha.'],
    pngSize:['Текст не помещается. Выбери формат 4:5.','The text does not fit. Choose 4:5.','Teks tidak muat. Pilih format 4:5.','El texto no cabe. Elige el formato 4:5.'],
    pngLong:['больше фактов в формате 4:5','more facts in 4:5 format','lebih banyak fakta dalam format 4:5','más datos en formato 4:5'],
    loadingArticle:['Загружаем статью…','Loading article…','Memuat artikel…','Cargando el artículo…'],
    loadError:['Не удалось загрузить статью.','Could not load the article.','Artikel tidak dapat dimuat.','No se pudo cargar el artículo.'],
    localHTTP:['Для веб-сборки открой гид через локальный сервер.','Open the web build through a local server.','Buka versi web melalui server lokal.','Abre la versión web mediante un servidor local.'],
    retry:['Повторить','Try again','Coba lagi','Reintentar'],
    illustration:['Учебная иллюстрация','Educational illustration','Ilustrasi pembelajaran','Ilustración didáctica'],
    languageSettings:['Языки','Languages','Bahasa','Idiomas'],
    place:['Место','Place','Lokasi','Lugar'],
    location:['Местоположение','Location','Lokasi','Ubicación'],
    nightTheme:['Ночная тема','Dark theme','Tema gelap','Tema oscuro'],
    encyclopedia:['Энциклопедия','Encyclopaedia','Ensiklopedia','Enciclopedia'],
    illustratedEncyclopedia:['Иллюстрированная энциклопедия','Illustrated encyclopaedia','Ensiklopedia bergambar','Enciclopedia ilustrada'],
    personalStudy:['Знания для самостоятельного изучения','Knowledge for independent study','Pengetahuan untuk belajar mandiri','Conocimientos para aprender por tu cuenta'],
    contribute:['Предложить карточку','Suggest a card','Usulkan kartu','Proponer una ficha'],
    attribution:['Лицензии и атрибуция','Licences and attribution','Lisensi dan atribusi','Licencias y atribución'],
    worldMap:['Карта мира','World map','Peta dunia','Mapa del mundo'],
    zoomPlace:['Увеличить · {place}','Zoom in · {place}','Perbesar · {place}','Ampliar · {place}'],
    mapControls:['Управление картой','Map controls','Kontrol peta','Controles del mapa'],
    mapScale:['Масштаб','Scale','Skala','Escala'],
    baliLink:['Бали — открыть подборку растений Амеда','Bali — open the Amed plant collection','Bali — buka koleksi tumbuhan Amed','Bali — abrir la colección de plantas de Amed'],
    baliNote:['Бали входит в ботанический район Малых Зондских островов. Пунктирный контур ведёт к подборке.','Bali is in the Lesser Sunda Islands botanical region. The dashed outline leads to the collection.','Bali berada di wilayah botani Kepulauan Sunda Kecil. Garis putus-putus menuju koleksi.','Bali pertenece a la región botánica de las islas menores de la Sonda. El contorno discontinuo lleva a la colección.'],
    botanicalSummary:['Штриховка показывает статус вида в ботаническом районе (WGSRPD, уровень 3). При увеличении точность остаётся прежней. Данные для отдельных островов и мест уточняют по местным наблюдениям.','Hatching shows the species status in each botanical region (WGSRPD level 3). Zoom does not change precision. Local observations help resolve the status of individual islands and localities.','Arsiran menunjukkan status spesies di setiap wilayah botani (WGSRPD tingkat 3). Pembesaran tidak mengubah ketelitian. Pengamatan setempat membantu memperjelas status di pulau dan lokasi tertentu.','El rayado indica el estado de la especie en cada región botánica (WGSRPD, nivel 3). Ampliar no cambia la precisión. Las observaciones locales permiten precisar el estado en islas y lugares concretos.'],
    mapData:['Данные','Data','Data','Datos'],
    mapBoundaries:['Границы','Boundaries','Batas','Límites'],
    simplifiedGeometry:['геометрия упрощена','geometry simplified','geometri disederhanakan','geometría simplificada'],
    mapBase:['Основа','Base map','Peta dasar','Mapa base'],
    collectionDesk:['Стол коллекционера','Collector’s table','Meja kolektor','Mesa del coleccionista'],
    onDesk:['Карточка на столе','Card on the table','Kartu di meja','Ficha en la mesa'],
    miniLesson:['Мини-урок','Mini-lesson','Pelajaran singkat','Minilección'],
    step:['Шаг {step}','Step {step}','Langkah {step}','Paso {step}'],
    stepOf:['Шаг {step} из {total}','Step {step} of {total}','Langkah {step} dari {total}','Paso {step} de {total}'],
    visited:['просмотрен','visited','sudah dibuka','visitado'],
    lessonNav:['Шаги урока','Lesson steps','Langkah pelajaran','Pasos de la lección'],
    back:['Назад','Back','Kembali','Atrás'],
    next:['Далее','Next','Berikutnya','Siguiente'],
    toArticle:['К статье','Back to article','Kembali ke artikel','Volver al artículo'],
    correct:['Верно!','Correct!','Benar!','¡Correcto!'],
    mastered:['Карточка отмечена как проверенная.','The card is marked as verified.','Kartu ditandai sudah diperiksa.','La ficha se ha marcado como verificada.'],
    explanation:['Объяснение','Explanation','Penjelasan','Explicación'],
    identifyPalm:['Научиться узнавать пальму','Learn to identify the palm','Belajar mengenali palem','Aprender a identificar la palmera'],
    studyFeatures:['Изучить признаки','Explore identification features','Pelajari ciri pengenal','Explorar los rasgos de identificación'],
    studyLattice:['Найти соседей в решётке','Find neighbours in the lattice','Cari tetangga dalam kisi','Encuentra los vecinos de la red'],
    studyEvaporation:['Изучить испарение','Explore evaporation','Pelajari penguapan','Explorar la evaporación'],
    plantTree:['Показать в дереве растений','Show in the plant tree','Lihat di pohon tumbuhan','Ver en el árbol de las plantas'],
    taxonomyTree:['Дерево растений','Plant tree','Pohon tumbuhan','Árbol de plantas'],
    amedBirds:['Птицы Амеда','Birds of Amed','Burung Amed','Aves de Amed'],
    amedPlants:['Растения Амеда','Plants of Amed','Tumbuhan Amed','Plantas de Amed'],
    lawnPlants:['Растения лужаек и садов','Lawn and garden plants','Tumbuhan padang rumput dan kebun','Plantas de céspedes y jardines'],
    regionalMethod:['Один из региональных способов','One regional method','Salah satu metode setempat','Un método regional'],
    schemeCaption:['Учебная схема среза кристалла · Nomad101. Цвета и размеры ионов условны.','Educational crystal cross-section · Nomad101. Ion colours and sizes are symbolic.','Diagram irisan kristal · Nomad101. Warna dan ukuran ion bersifat simbolis.','Corte didáctico de un cristal · Nomad101. Los colores y tamaños de los iones son simbólicos.'],
    latticeCaution:['Модель показывает конечный фрагмент кристалла. Часть соседей у его границ находится за пределами модели.','The model shows a finite crystal fragment. Some neighbours at the edges lie outside the model.','Model menampilkan bagian terbatas dari kristal. Beberapa tetangga di tepinya berada di luar model.','El modelo muestra un fragmento finito del cristal. Algunos vecinos de los bordes quedan fuera del modelo.'],
    coconutCaution:['Под кроной могут упасть тяжёлые плоды. Съедобность по рисунку не определяют.','Heavy coconuts may fall from the crown. An illustration cannot establish edibility.','Buah kelapa yang berat dapat jatuh dari tajuk. Ilustrasi saja tidak cukup untuk menentukan apakah tumbuhan dapat dimakan.','Pueden caer cocos pesados de la copa. Una ilustración no basta para determinar si una planta es comestible.'],
    saltCaution:['Фильтрация и испарение сами по себе не подтверждают пищевую безопасность соли.','Filtration and evaporation alone do not establish that salt is safe to eat.','Penyaringan dan penguapan saja tidak menjamin garam aman dikonsumsi.','La filtración y la evaporación por sí solas no garantizan que la sal sea apta para el consumo.'],
    elements:['Элементы','Elements','Unsur','Elementos'],
    elementPosition:['№ {number} · группа {group} · период {period}','No. {number} · group {group} · period {period}','No. {number} · golongan {group} · periode {period}','N.º {number} · grupo {group} · período {period}'],
    discover:['Исследуй явление','Investigate the phenomenon','Selidiki gejalanya','Explora el fenómeno'],
    evaporationTitle:['Что меняется при испарении?','What changes during evaporation?','Apa yang berubah saat terjadi penguapan?','¿Qué cambia con la evaporación?'],
    evaporationIntro:['Передвинь ползунок. Белые точки обозначают растворённую соль, бирюзовая область — воду.','Move the slider. White dots represent dissolved salt and the turquoise area represents water.','Geser penggeser. Titik putih mewakili garam terlarut. Bagian biru kehijauan adalah air.','Mueve el control. Los puntos blancos representan la sal disuelta y la zona turquesa representa el agua.'],
    evaporationParticles:['18 условных частиц соли','18 representative salt particles','18 partikel perwakilan garam','18 partículas representativas de sal'],
    evaporationWater:['Осталось воды','Water remaining','Air tersisa','Agua restante'],
    evaporationDensity:['Концентрация относительно начала','Concentration relative to the start','Konsentrasi dibandingkan dengan awal','Concentración respecto al inicio'],
    evaporationNote:['Модель не показывает реальную концентрацию морской воды, насыщение или момент образования кристаллов.','The model does not show actual seawater concentration, saturation or when crystals form.','Model tidak menunjukkan konsentrasi air laut yang sebenarnya, keadaan jenuh, atau awal pembentukan kristal.','El modelo no muestra la concentración real del agua de mar, la saturación ni cuándo se forman cristales.'],
    evaporationStart:['Соль остаётся в сосуде, даже когда воды становится меньше.','Salt stays in the vessel even as the amount of water decreases.','Garam tetap berada di wadah meski air berkurang.','La sal permanece en el recipiente aunque disminuya la cantidad de agua.'],
    evaporationChange:['Воды меньше, условных частиц соли столько же. Концентрация растёт.','There is less water and the same number of salt particles. The concentration increases.','Air berkurang, jumlah partikel garam tetap sama, dan konsentrasi meningkat.','Hay menos agua y el mismo número de partículas de sal. La concentración aumenta.'],
    evaporationHint:['При испарении из сосуда уходит вода. Вспомни, что происходило с частицами соли в модели.','Water leaves the vessel during evaporation. Recall what happened to the salt particles in the model.','Air keluar dari wadah saat menguap. Ingat apa yang terjadi dengan partikel garam dalam model.','El agua sale del recipiente al evaporarse. Recuerda qué les pasó a las partículas de sal en el modelo.'],
    reviewFeatures:['Сравни ответ с признаками на предыдущих шагах.','Compare your answer with the features from the previous steps.','Bandingkan jawaban dengan ciri pada langkah sebelumnya.','Compara tu respuesta con los rasgos de los pasos anteriores.'],
    saltSlot:['Место для карточки','Card position','Tempat kartu','Posición de la ficha'],
    saltReturnCard:['Вернуть карточку в слот','Return card to its position','Kembalikan kartu ke tempatnya','Devolver la ficha a su posición'],
    saltPin:['Закрепить','Pin','Sematkan','Fijar'],
    saltPinHere:['Закрепить здесь','Pin here','Sematkan di sini','Fijar aquí'],
    saltUnpin:['Снять','Remove','Lepas','Retirar'],
    saltUnpinCard:['Снять карточку','Remove the card','Lepas kartu','Retirar la ficha'],
    saltReturn:['В слот','To its position','Ke tempatnya','A su posición'],
    saltPack:['Сложить','Fold','Lipat','Plegar'],
    saltPackPonds:['Сложить пруды','Fold the ponds','Lipat tambak','Plegar los estanques'],
    saltBack:['К прудам','Back to the ponds','Kembali ke tambak','Volver a los estanques'],
    saltReferences:['Источники схемы','Diagram sources','Sumber diagram','Fuentes del esquema'],
  };
  const articleLanguage = Symbol('language of article content');
  const cache = new WeakMap();
  const primary = () => {
    const language = window.NomadLocale?.current().primary;
    return languages.includes(language) ? language : 'ru';
  };

  function merge(content, overlay) {
    if (overlay === undefined) return content;
    if (Array.isArray(content)) return content.map((item, i) => merge(item, overlay[i]));
    if (content && typeof content === 'object') {
      return Object.fromEntries(Object.entries(content).map(([key, item]) => [key, merge(item, overlay[key])]));
    }
    return overlay;
  }

  function localized(article, lang = primary()) {
    if (!article || article[articleLanguage]) return article;
    const overlay = article.translations?.[lang];
    let results = cache.get(article);
    if (!results) cache.set(article, results = new Map());
    if (!results.has(lang)) {
      const translated = overlay ? merge(article, overlay) : {...article};
      Object.defineProperty(translated, articleLanguage, {value:overlay ? lang : 'ru'});
      results.set(lang, translated);
    }
    return results.get(lang);
  }

  function contentLanguage(article) { return article?.[articleLanguage] ?? 'ru'; }

  function ui(key, values = {}) {
    const variants = data.labels?.[key] ?? interfaceLabels[key];
    return variants ? fill(variants[languages.indexOf(primary())], values) : key;
  }

  function fill(message, values) {
    return message.replace(/\{(\w+)\}/gu, (token, key) => values[key] ?? token);
  }

  function extra(id, lang = primary()) { return data.extras?.[id]?.[lang]; }
  function coconut(section, lang = primary()) { return data.extras?.coconut?.[section]?.[lang]; }
  const heightContext = (id, measurement) => primary() === 'es' ? data.plantHeight?.[id]?.[measurement] : undefined;

  window.NomadArticleLanguage = {primary, localized, contentLanguage, ui, fill, extra, coconut, heightContext};
})();
