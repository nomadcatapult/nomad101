const plantCredits = [
  {credit:'Royal Botanic Gardens, Kew. World Checklist of Vascular Plants v16.', url:'https://doi.org/10.34885/egs6-cp24',
    license:'CC-BY-3.0', licenseUrl:'https://creativecommons.org/licenses/by/3.0/'},
  {credit:'Flora Codex, LLC. WGSRPD GeoJSON v1.0.0.', url:'https://github.com/floracodex/wgsrpd-geojson/releases/tag/v1.0.0',
    license:'CC-BY-4.0', licenseUrl:'https://creativecommons.org/licenses/by/4.0/'},
];

export const newMapStyles = {
  modeled:{fill:'#356f9e82', stroke:'#2b586f'},
  pin:{fill:'#933e2c', stroke:'#f4e4c5', shape:'pin'},
};

function contains(ring, [x,y]) {
  let inside = false;
  for (let i=1; i<ring.length; i++) {
    const [a,b] = ring[i-1], [c,d] = ring[i];
    if ((b > y) !== (d > y) && x < (c-a)*(y-b)/(d-b)+a) inside = !inside;
  }
  return inside;
}

function plantGeometry(path) {
  // The atlas stores closed M/Z coordinate rings with north negated.
  // Restore WGS84 and assign each inner ring to its smallest enclosing ring.
  const rings = [...path.matchAll(/M([^Z]+)Z/g)].map(([,raw]) => {
    const ring = raw.trim().split(/\s+/).map(pair => {
      const [longitude, negativeLatitude] = pair.split(',').map(Number);
      return [longitude, -negativeLatitude];
    });
    const first = ring[0], last = ring.at(-1);
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
    let signedArea = 0;
    for (let i=1; i<ring.length; i++) signedArea += ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];
    return {ring, signedArea, area:Math.abs(signedArea), depth:0};
  }).filter(({ring, area}) => ring.length >= 4 && area > 1e-10).sort((a,b) => b.area-a.area);
  const polygons = [];
  for (const [i, record] of rings.entries()) {
    const {ring, signedArea} = record;
    const parent = rings.slice(0,i).findLast(candidate => contains(candidate.ring,ring[0]));
    record.depth = parent ? parent.depth + 1 : 0;
    const hole = record.depth % 2 !== 0;
    const oriented = (signedArea > 0) === hole ? [...ring].reverse() : ring;
    record.polygon = hole ? parent.polygon : [oriented];
    if (hole) record.polygon.push(oriented);
    else polygons.push(record.polygon);
  }
  return polygons.length === 1 ? {type:'Polygon', coordinates:polygons[0]} : {type:'MultiPolygon', coordinates:polygons};
}

export function createCardMaps({index, plantRanges, assetBase = new URL('./', import.meta.url), readAsset}) {
  if (index.version !== 1) throw new Error('Unsupported card map data version');
  const entries = index.entries;
  const areas = new Map();
  const loaded = new Map();
  const load = readAsset ?? (async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Map layer returned HTTP ${response.status}`);
    return response.json();
  });

  function lookup(id) {
    if (Object.hasOwn(entries, id)) {
      const entry = entries[id];
      return {...entry, layers:entry.layers.map(layer => ({...layer, credits:[index.sources[layer.source]]}))};
    }
    if (!plantRanges || !Object.hasOwn(plantRanges.species,id)) return null;
    const plant = plantRanges.species[id];
    const layers = ['native','introduced'].flatMap(key => {
      const legacyAreas = (plant.layers[key] ?? []).filter(code => Object.hasOwn(plantRanges.areas,code));
      return legacyAreas.length ? [{id:key, kind:'range', label:`range.${key}`, style:key,
        defaultVisible:true, legacyAreas, credits:plantCredits}] : [];
    });
    return layers.length ? {id, cardType:'plant', scientific:plant.name, layers} : null;
  }

  async function featuresFor(layer) {
    if (layer.legacyAreas) return layer.legacyAreas.map(code => {
      const legacySvgPath = plantRanges.areas[code];
      if (!areas.has(code)) areas.set(code,plantGeometry(legacySvgPath));
      return {type:'Feature', geometry:areas.get(code), properties:{areaCode:code, legacySvgPath}};
    });
    if (layer.geometry) return [{type:'Feature', geometry:layer.geometry, properties:{target:layer.target}}];
    const url = new URL(layer.asset,assetBase).href;
    if (!loaded.has(url)) loaded.set(url,Promise.resolve().then(() => load(url)).catch(error => {
      loaded.delete(url);
      throw error;
    }));
    const data = await loaded.get(url);
    return data.type === 'FeatureCollection' ? data.features : [data];
  }

  function mapHref(tableHref,id) {
    if (!lookup(id)) return null;
    const url = new URL(tableHref);
    url.searchParams.set('view','map');
    url.searchParams.set('card',id);
    for (const key of ['scene','panel','q','kind','group','article','paper']) url.searchParams.delete(key);
    return url.href;
  }

  return {lookup, featuresFor, mapHref};
}
