'use strict';

(() => {
  const messages = {
  'map.open': ['На карте', 'Show on map', 'Lihat di peta', 'Ver en el mapa'],
  'map.layers': ['Слои карты', 'Map layers', 'Lapisan peta', 'Capas del mapa'],
  'map.sources': ['Источники карты', 'Map sources', 'Sumber peta', 'Fuentes del mapa'],
  'map.unavailable': ['Для этой карточки пока нет данных карты.', 'This card has no map data yet.', 'Data peta untuk kartu ini belum tersedia.', 'Todavía no hay datos de mapa para esta ficha.'],
  'map.loadError': ['Не удалось загрузить слой карты.', 'The map layer could not load.', 'Lapisan peta tidak dapat dimuat.', 'No se pudo cargar la capa del mapa.'],
  'range.native': ['Естественный', 'Native', 'Asli', 'Nativo'],
  'range.introduced': ['Заносный', 'Introduced', 'Introduksi', 'Introducido'],
  'range.yearRound': ['Круглогодичный', 'Year-round', 'Sepanjang tahun', 'Todo el año'],
  'range.breeding': ['Гнездовой', 'Breeding', 'Musim berbiak', 'Reproducción'],
  'range.nonbreeding': ['Негнездовой', 'Nonbreeding', 'Di luar musim berbiak', 'Fuera de la reproducción'],
  'range.passage': ['Пролёт', 'Passage', 'Lintasan migrasi', 'Paso migratorio'],
  'range.modeled': ['Модель распространения (iNaturalist)', 'Modeled distribution (iNaturalist)', 'Model sebaran (iNaturalist)', 'Distribución modelada (iNaturalist)'],
  'range.modeledNote': [
    'Модель по наблюдениям. Границы приблизительные. Сезонного деления нет.',
    'A model based on observations. Boundaries are approximate. Seasons are not separated.',
    'Model berdasarkan pengamatan. Batasnya berupa perkiraan. Musim tidak dibedakan.',
    'Modelo basado en observaciones. Los límites son aproximados. No distingue estaciones.',
  ],
  'range.coarseNote': [
    'Для защиты мест обитания показаны ячейки 1°.',
    'Shown in 1° cells to protect sensitive locations.',
    'Ditampilkan dalam sel 1° untuk melindungi lokasi sensitif.',
    'Se muestra en celdas de 1° para proteger ubicaciones sensibles.',
  ],
  'observations.reported': ['Подтверждённые наблюдения', 'Documented observations', 'Pengamatan terdokumentasi', 'Observaciones documentadas'],
  'observations.note': [
    'Отмечены районы с записями. Пустые районы могли остаться без наблюдений.',
    'Cells show reported records. Unmarked cells may not have been surveyed.',
    'Sel menandai catatan pengamatan. Sel kosong mungkin belum disurvei.',
    'Las celdas muestran registros. Es posible que las celdas vacías no se hayan muestreado.',
  ],
  'place.location': ['Место на карте', 'Map location', 'Lokasi di peta', 'Ubicación en el mapa'],
  'place.openCollection': ['Открыть подборку', 'Open collection', 'Buka koleksi', 'Abrir colección'],
};

  window.NomadCardMapIndex = {index: {
  "version": 1,
  "sources": {
    "inat-modeled": {
      "credit": "iNaturalist. iNaturalist Open Range Map Dataset, Geomodel 2.35.",
      "url": "https://www.inaturalist.org/pages/range_maps",
      "license": "CC-BY-4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
      "licenseEvidence": "https://developers.google.com/earth-engine/datasets/catalog/iNaturalist_MULTI_SPECIES_LATEST",
      "version": "2.35",
      "accessed": "2026-12-04",
      "changes": "Nomad101 simplified geometry at 0.04° and rounded to 0.001°. Passer montanus instead uses a global 1° grid to honor a regional geoprivacy rule."
    },
    "amed-geonames": {
      "credit": "GeoNames, Amed (1651507).",
      "url": "https://www.geonames.org/1651507/amed.html",
      "license": "CC-BY-4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
      "licenseEvidence": "https://www.geonames.org/",
      "accessed": "2026-12-04",
      "changes": "Nomad101 added the map marker, localized label and collection link."
    }
  },
  "entries": {
    "yellow-vented-bulbul": {
      "id": "yellow-vented-bulbul",
      "cardType": "bird",
      "scientific": "Pycnonotus goiavier",
      "title": {
        "ru": "Белобровый бюльбюль",
        "en": "Yellow-vented Bulbul",
        "id": "Merbah cerukcuk"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/14623.geojson",
          "asset": "birds/yellow-vented-bulbul.json",
          "defaultVisible": true
        }
      ]
    },
    "spotted-dove": {
      "id": "spotted-dove",
      "cardType": "bird",
      "scientific": "Spilopelia chinensis",
      "title": {
        "ru": "Пятнистая горлица",
        "en": "Spotted Dove",
        "id": "Tekukur biasa"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/1455918.geojson",
          "asset": "birds/spotted-dove.json",
          "defaultVisible": true
        }
      ]
    },
    "white-breasted-woodswallow": {
      "id": "white-breasted-woodswallow",
      "cardType": "bird",
      "scientific": "Artamus leucorynchus",
      "title": {
        "ru": "Белобрюхий артам",
        "en": "White-breasted Woodswallow",
        "id": "Kekep babi"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/8078.geojson",
          "asset": "birds/white-breasted-woodswallow.json",
          "defaultVisible": true
        }
      ]
    },
    "chestnut-headed-bee-eater": {
      "id": "chestnut-headed-bee-eater",
      "cardType": "bird",
      "scientific": "Merops leschenaulti",
      "title": {
        "ru": "Буроголовая щурка",
        "en": "Chestnut-headed Bee-eater",
        "id": "Kirik-kirik senja"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/2208.geojson",
          "asset": "birds/chestnut-headed-bee-eater.json",
          "defaultVisible": true
        }
      ]
    },
    "tree-sparrow": {
      "id": "tree-sparrow",
      "cardType": "bird",
      "scientific": "Passer montanus",
      "title": {
        "ru": "Полевой воробей",
        "en": "Eurasian Tree Sparrow",
        "id": "Burung-gereja erasia"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/13851.geojson",
          "asset": "birds/tree-sparrow.json",
          "defaultVisible": true,
          "precisionNote": "range.coarseNote"
        }
      ]
    },
    "pink-necked-green-pigeon": {
      "id": "pink-necked-green-pigeon",
      "cardType": "bird",
      "scientific": "Treron vernans",
      "title": {
        "ru": "Розовошейный зелёный голубь",
        "en": "Pink-necked Green-Pigeon",
        "id": "Punai gading"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/3393.geojson",
          "asset": "birds/pink-necked-green-pigeon.json",
          "defaultVisible": true
        }
      ]
    },
    "white-breasted-waterhen": {
      "id": "white-breasted-waterhen",
      "cardType": "bird",
      "scientific": "Amaurornis phoenicurus",
      "title": {
        "ru": "Белогрудый погоныш",
        "en": "White-breasted Waterhen",
        "id": "Kareo padi"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/199.geojson",
          "asset": "birds/white-breasted-waterhen.json",
          "defaultVisible": true
        }
      ]
    },
    "javan-pond-heron": {
      "id": "javan-pond-heron",
      "cardType": "bird",
      "scientific": "Ardeola speciosa",
      "title": {
        "ru": "Малайская прудовая цапля",
        "en": "Javan Pond-Heron",
        "id": "Blekok sawah"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/4991.geojson",
          "asset": "birds/javan-pond-heron.json",
          "defaultVisible": true
        }
      ]
    },
    "ornate-sunbird": {
      "id": "ornate-sunbird",
      "cardType": "bird",
      "scientific": "Cinnyris ornatus",
      "title": {
        "ru": "Украшенная нектарница",
        "en": "Ornate Sunbird",
        "id": "Burung-madu sriganti"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/1505007.geojson",
          "asset": "birds/ornate-sunbird.json",
          "defaultVisible": true
        }
      ]
    },
    "freckle-breasted-woodpecker": {
      "id": "freckle-breasted-woodpecker",
      "cardType": "bird",
      "scientific": "Dendrocopos analis",
      "title": {
        "ru": "Крапчатогрудый дятел",
        "en": "Freckle-breasted Woodpecker",
        "id": "Caladi ulam"
      },
      "layers": [
        {
          "id": "modeled",
          "kind": "range",
          "style": "modeled",
          "label": "range.modeled",
          "note": "range.modeledNote",
          "source": "inat-modeled",
          "sourceUrl": "https://inaturalist-open-data.s3.us-east-1.amazonaws.com/geomodel/geojsons/2.35/339633.geojson",
          "asset": "birds/freckle-breasted-woodpecker.json",
          "defaultVisible": true
        }
      ]
    },
    "amed": {
      "id": "amed",
      "cardType": "landmark",
      "category": "locality",
      "title": {
        "en": "Amed",
        "id": "Amed",
        "es": "Amed",
        "ru": "Амед"
      },
      "layers": [
        {
          "id": "location",
          "kind": "place",
          "style": "pin",
          "label": "place.location",
          "defaultVisible": true,
          "source": "amed-geonames",
          "geometry": {
            "type": "Point",
            "coordinates": [
              115.64183,
              -8.33418
            ]
          },
          "target": {
            "kind": "collection",
            "id": "amed"
          }
        }
      ]
    }
  }
}
, messages};
})();
