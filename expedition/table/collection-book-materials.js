const maps = [
  'cover', 'webbing', 'webbingNormal', 'spine', 'spineNormal', 'shoulder', 'shoulderNormal',
  'edge', 'edgeNormal', 'paper', 'paperNormal',
];

export async function createBookMaterials(THREE, renderer) {
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const settled = await Promise.allSettled(maps.map(async name => {
    const url = new URL(`./collection-book-assets/${name}.webp`, import.meta.url);
    const texture = await loader.loadAsync(url.href);
    texture.name = 'journal-' + name;
    texture.colorSpace = name.endsWith('Normal') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    if (name.startsWith('edge')) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(6, 8);
    }
    if (/^(webbing|spine|shoulder)/.test(name)) texture.wrapS = THREE.RepeatWrapping;
    return [name, texture];
  }));
  const textures = new Map(settled.filter(result => result.status === 'fulfilled').map(result => result.value));
  if (textures.size !== maps.length) {
    for (const texture of textures.values()) texture.dispose();
    throw settled.find(result => result.status === 'rejected').reason;
  }

  function cloth(name, color, normal, intensity) {
    return new THREE.MeshStandardMaterial({
      name, color:0xffffff, map:textures.get(color), normalMap:textures.get(normal),
      normalScale:new THREE.Vector2(intensity, intensity), roughness:.94,
    });
  }

  function paper(name, color, intensity) {
    return new THREE.MeshStandardMaterial({
      name, color, map:textures.get('paper'), normalMap:textures.get('paperNormal'),
      normalScale:new THREE.Vector2(intensity, intensity), roughness:.95,
    });
  }

  const materials = {
    cover:cloth('Переплётный холст', 'cover', 'edgeNormal', .28),
    coverEdge:cloth('Обрез переплётного холста', 'edge', 'edgeNormal', .32),
    spine:cloth('Льняной корешок', 'spine', 'spineNormal', .59),
    shoulder:cloth('Отворот корешка', 'shoulder', 'shoulderNormal', .59),
    webbing:cloth('Саржевая тесьма', 'webbing', 'webbingNormal', .69),
    paper:paper('Писчая бумага', 0xe9d8b1, .53),
    liner:paper('Форзац', 0xcfba90, .63),
    pocket:paper('Архивная бумага', 0xd6bf95, .73),
  };
  return {materials, textures:[...textures.values()], anisotropy};
}
