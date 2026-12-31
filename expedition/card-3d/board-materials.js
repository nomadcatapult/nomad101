import { loadTabLeather, paintTabLeather } from './tab-leather.js?v=104';
import { createCardFlex } from './card-flex.js?v=58';
import { makeBoard } from './card-geometry.js?v=2.0.17';
import { cardArtBounds, cardRibbonBounds, loadStudioStock, makeCardMasks, makeCardPrint } from './card-face.js?v=2037';

const tabStamps = {
  kinship: 'M9 3h6v5H9zM12 8v4M5 16v-4h14v4M2 16h6v5H2zM16 16h6v5h-6z',
  periodic: 'M3 17V6h4v5h10V6h4v11zm4-6v6m5-6v6m5-6v6',
  inspect: 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  'map-return': 'M10 6l-6 6 6 6M4 12h11a5 5 0 0 0 0-10',
  article: 'M3 5c4-2 7-1 9 1v15c-2-2-5-3-9-1V5zm9 1c2-2 5-3 9-1v15c-4-2-7-1-9 1',
  branch: 'M7 16l5-5m2-2 4-4m-4 5 4 3M7 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8-8a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm6-6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  imprint: 'M5 3h14v18H5zM10 16h4m-3 0v-7l-2 1.5',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  align: 'M14.6 6.4l1.6 .5m1.7 .55 1.6 .5m1.6 1.15-.5 1.55m-.55 1.7-.5 1.55m-.55 1.7-.5 1.55m-.55 1.7-.46 1.46m-1.28 .23-1.55-.5m-1.7-.55-1.55-.5m-1.7-.55-1.55-.5M6 3h8.5v14.5H6z',
  plant: 'M12 21v-9m0 4C6 16 4 12 4 7c5 0 8 3 8 7m0-2c1-6 4-8 8-8 0 5-3 8-8 8M7 21h10',
};

const tabCategory = {
  resource: 'plant', plant: 'plant', bird: 'bird', animal: 'animal', substance: 'element', element: 'element',
};
const plainLeather = { face: '#b0835b', dark: '#573820', light: '#e9b986ab', edge: '#805532' };

function loadLeatherColors(THREE) {
  const style = getComputedStyle(document.documentElement);
  const blend = (first, second, amount) => new THREE.Color(first)
    .lerp(new THREE.Color(second), amount).getStyle(THREE.SRGBColorSpace);
  const colors = new Map([['leather', plainLeather]]);
  for (const category of new Set(Object.values(tabCategory))) {
    const token = style.getPropertyValue(`--nomad-category-${category}`).trim();
    if (!token) continue;
    colors.set(category, {
      face: blend(token, '#a49b8c', .26), dark: blend(token, '#161515', .69),
      light: blend(token, '#f6e9d4', .69), edge: blend(token, '#201d19', .36), tint: true,
    });
  }
  return colors;
}

function surface(width, height, readback=false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', {willReadFrequently:readback});
}

function texture(THREE, context, { color = true, anisotropy = 1 } = {}) {
  const map = new THREE.CanvasTexture(context.canvas);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.anisotropy = anisotropy;
  return map;
}

function edgeStock(THREE, stock, anisotropy) {
  const ctx = surface(1536, 96);
  ctx.fillStyle = '#dbcbb3';
  ctx.fillRect(0, 0, 1536, 96);
  if (stock) {
    ctx.drawImage(stock, 47, 172, 1154, 192, 0, 0, 1536, 96);
    ctx.fillStyle = '#e5d9c790';
    ctx.fillRect(0, 0, 1536, 96);
  }

  // Follow the perimeter with broken fibers and a few uneven, compressed strata.
  for (const [y, weight] of [[5, .13], [18, .08], [38, .15], [61, .09], [85, .11]]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 64; x <= 1536; x += 64) {
      ctx.lineTo(x, y + Math.sin(x / 72 + y) * 1.3 + Math.sin(x / 29) * .45);
    }
    ctx.strokeStyle = `rgba(105, 88, 69, ${weight})`;
    ctx.lineWidth = 1.15;
    ctx.stroke();
  }
  let seed = 184;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let index = 0; index < 1350; index++) {
    const x = rand() * 1536;
    const y = rand() * 96;
    const length = 1.2 + rand() * 12;
    ctx.strokeStyle = index % 3 ? 'rgba(89, 70, 51, .18)' : 'rgba(255, 250, 229, .34)';
    ctx.lineWidth = .32 + rand() * .88;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y + (rand() - .5) * 3.2);
    ctx.stroke();
  }
  return {
    map: texture(THREE, ctx, { anisotropy }),
    bumpMap: texture(THREE, ctx, { color: false, anisotropy }),
  };
}

function leatherPrint(THREE, stamp, { width, height, leftSide, align, tone, disabled, label }, anisotropy) {
  const face = surface(Math.ceil(width * 8), Math.ceil(height * 8));
  const relief = surface(face.canvas.width, face.canvas.height);
  const iconScale = Math.min(21, height * .67, width * .5) / 24;
  const center = width / 2 + (align==='top'||align==='flat'?0:leftSide ? -1 : 1) * (align === 'center' ? 3 : width * .16);

  function prepare(context, color, options) {
    context.scale(context.canvas.width / width, context.canvas.height / height);
    paintTabLeather(context, width, height, color, options);
    if (label) {
      context.font = `bold ${Math.min(9, height * .44)}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      return;
    }
    context.translate(center - 12 * iconScale, height / 2 - 12 * iconScale - (align==='top'?3:0));
    context.scale(iconScale, iconScale);
    context.lineCap = 'round';
    context.lineJoin = 'round';
  }

  function imprint(context, color, dx = 0, dy = 0) {
    if (label) {
      context.fillStyle = color;
      context.fillText(label, width / 2 + dx, height / 2 + dy, width - 5);
    } else {
      context.strokeStyle = color;
      context.stroke(stamp);
    }
  }

  prepare(face, tone.face, { tint: Boolean(tone.tint) });
  face.lineWidth = 2.05;
  face.save();
  face.translate(.3, .46);
  const impression = disabled ? .36 : 1;
  face.globalAlpha = (tone.tint ? .66 : 1) * impression;
  imprint(face, tone.light, .15, .24);
  face.restore();
  face.lineWidth = 1.8;
  face.globalAlpha = impression;
  imprint(face, tone.dark);

  prepare(relief, '#999', { relief: true });
  relief.lineWidth = 2.25;
  relief.globalAlpha = impression;
  imprint(relief, '#595959');
  return {
    map: texture(THREE, face, { anisotropy }),
    bumpMap: texture(THREE, relief, { color: false, anisotropy }),
  };
}

function varnishMask(THREE, roughness) {
  const ctx = surface(238, 380, true);
  ctx.drawImage(roughness.image, 0, 0, 238, 380);
  const pixels = ctx.getImageData(0, 0, 238, 380);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const reflectance = Math.min(255, Math.max(0, (161 - pixels.data[i + 1]) * 2.6));
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = reflectance;
  }
  ctx.putImageData(pixels, 0, 0);
  return texture(THREE, ctx, { color: false });
}

function keepInkColors(THREE, material) {
  material.tableEffect = {kind:'print', bounds:cardRibbonBounds};
  if (material.isNodeMaterial) return;
  material.onBeforeCompile = shader => {
    const { x, y, width, height } = cardRibbonBounds;
    shader.uniforms.pressRibbon = { value: new THREE.Vector4(x, y, x + width, y + height) };
    shader.fragmentShader = `uniform vec4 pressRibbon;\n${shader.fragmentShader}`.replace(
      '#include <tonemapping_fragment>', `
        #include <tonemapping_fragment>
        #if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
          vec2 paperUV = vec2(vMapUv.x, 1.0 - vMapUv.y);
          vec2 ribbonDistance = min(paperUV - pressRibbon.xy, pressRibbon.zw - paperUV);
          float ribbon = smoothstep(.0, .004, min(ribbonDistance.x, ribbonDistance.y));
          float artwork = 1.0 - smoothstep(.36, .58, texture2D(roughnessMap, vRoughnessMapUv).g);
          vec3 ink = texture2D(map, vMapUv).rgb * diffuse;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, ink, max(.94 * ribbon, .91 * artwork));
        #endif
      `);
  };
  material.customProgramCacheKey = () => 'nomad-paper-board-calibrated-ink';
}

function foilTexture(THREE) {
  const ctx = surface(256, 256);
  const shine = ctx.createLinearGradient(21, 16, 174, 196);
  shine.addColorStop(.23, '#fffdfa00');
  shine.addColorStop(.35, '#fffdfa1b');
  shine.addColorStop(.41, '#fffdfa68');
  shine.addColorStop(.464, '#fffdf4ef');
  shine.addColorStop(.493, '#fffdf6c4');
  shine.addColorStop(.54, '#fffdfa45');
  shine.addColorStop(.64, '#fffdfa00');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createRadialGradient(103, 103, 22, 103, 103, 110);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(.58, '#fffdf2d5');
  fade.addColorStop(1, '#fff0');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  return texture(THREE, ctx);
}

/** Meshes face +Z. Callers position them and set board.scale.z in scene units. */
export async function createBoardMaterials(THREE, renderer, options) {
  const [stock, { relief, roughness }] = await Promise.all([
    loadStudioStock(), makeCardMasks(THREE, options), loadTabLeather(),
  ]);
  const anisotropy = Math.min(12, renderer?.getMaxAnisotropy?.() ?? renderer?.capabilities?.getMaxAnisotropy() ?? 8);
  const side = edgeStock(THREE, stock, anisotropy);
  const edge = new THREE.MeshStandardMaterial({
    ...side, color: 0xf5efe7, bumpScale: .34, roughness: .96, emissive: 0x665b51, emissiveIntensity: .25,
  });
  const leatherColors = loadLeatherColors(THREE);
  const tabEdges = new Map();
  const varnish = varnishMask(THREE, roughness);
  const foilMap = foilTexture(THREE);
  const tabPrints = new Map();
  const tabShapes = new Map();
  const cards = new Set();
  let disposed = false;

  function tabMaterials(action, { width = 43, height = 41, leftSide = false, align, kind, disabled = false, glyph, label } = {}) {
    const stamp = glyph ?? tabStamps[action];
    if (!stamp) throw new RangeError(`Unknown card tab: ${action}`);
    const category = leatherColors.has(tabCategory[kind]) ? tabCategory[kind] : 'leather';
    const tone = leatherColors.get(category);
    const key = JSON.stringify([action, width, height, leftSide, align, category, disabled, glyph, label]);
    if (!tabPrints.has(key)) {
      if (!tabEdges.has(category)) tabEdges.set(category, new THREE.MeshStandardMaterial({ color: tone.edge, roughness: .94 }));
      const leatherFace = leatherPrint(THREE, new Path2D(stamp), { width, height, leftSide, align, tone, disabled, label }, anisotropy);
      const print = new THREE.MeshStandardMaterial({ ...leatherFace, bumpScale: .24, roughness: .87 });
      tabPrints.set(key, [print, tabEdges.get(category)]);
    }
    return tabPrints.get(key);
  }

  function makeTab(action, { width = 43, height = 41, leftSide = false, align, kind, disabled, glyph, label } = {}) {
    const materials = tabMaterials(action, { width, height, leftSide, align, kind, disabled, glyph, label });
    const key = `${action}/${width}/${height}`;
    if (!tabShapes.has(key)) {
      const size = Math.min(width, height);
      tabShapes.set(key, makeBoard(THREE, {
        width, height, radius: .14 * size, irregularity: .008 * size, fineEdge: true, seed: action,
      }));
    }
    const mesh = new THREE.Mesh(tabShapes.get(key), materials);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { action, role: 'tab' };
    return mesh;
  }

  async function card(data) {
    const { id, width = 190, height = 304, level = 0, printScale = 1.5 } = data;
    const map = data.initialPrint
      ? new THREE.CanvasTexture(data.initialPrint)
      : await makeCardPrint(THREE, { ...data, level, printScale });
    if (data.initialPrint) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
    }
    if (disposed) {
      map.dispose();
      throw new Error('Card materials have been disposed.');
    }
    const scale = width / 190;
    const shape = {
      width, height, radius: 7.7 * scale, seed: id, irregularity: .52 * scale, fineEdge: true,
    };
    const boardGeometry = makeBoard(THREE, shape);
    const print = new (THREE.MeshPhysicalNodeMaterial ?? THREE.MeshPhysicalMaterial)({
      map, roughnessMap: roughness, roughness: 1, bumpMap: relief, bumpScale: .47 * scale,
      specularIntensity: .35, clearcoat: .33, clearcoatMap: varnish, clearcoatRoughness: .32,
    });
    keepInkColors(THREE, print);
    const board = new THREE.Mesh(boardGeometry, [print, edge]);
    board.castShadow = board.receiveShadow = true;
    board.userData = { id, role: 'card' };

    const art = cardArtBounds;
    // Each card can move the glint independently while sharing one texture source.
    const glint = foilMap.clone();
    const foil = new THREE.Mesh(new THREE.PlaneGeometry(width * (art.width - .016), height * (art.height - .012)),
      new (THREE.MeshBasicNodeMaterial ?? THREE.MeshBasicMaterial)({ map: glint, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    foil.renderOrder = 3;
    foil.position.y = height * (.5 - art.y - art.height / 2);
    foil.position.z = .501;

    const flex = createCardFlex(THREE, board, foil, shape);
    let requested = { level, printScale, illustration: data.illustration };
    let applied = requested;
    let revision = 0;
    let removed = false;

    // Keep a ready-to-draw face when a large print leaves the camera. Never
    // resize the source canvas, which may still belong to another card.
    function compactPrint(printScale) {
      if (removed || applied.printScale <= printScale) return false;
      const previous = print.map;
      const ctx = surface(Math.round(950 * printScale), Math.round(1520 * printScale));
      if (!ctx) return false;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(previous.image, 0, 0, ctx.canvas.width, ctx.canvas.height);
      print.map = texture(THREE, ctx, {anisotropy:previous.anisotropy});
      revision++;
      applied = requested = {...applied, printScale};
      previous.dispose();
      return true;
    }

    async function update(changes) {
      if (removed) return false;
      const request = ++revision;
      requested = { ...requested, ...changes };
      const next = requested;
      if (next.level === applied.level && next.printScale === applied.printScale && next.illustration === applied.illustration) return false;
      const nextMap = await makeCardPrint(THREE, { ...data, ...next });
      if (request !== revision || removed) {
        nextMap.dispose();
        return false;
      }
      print.map.dispose();
      print.map = nextMap;
      applied = next;
      return true;
    }

    function dispose() {
      if (removed) return;
      removed = true;
      cards.delete(dispose);
      board.removeFromParent();
      foil.removeFromParent();
      flex(null);
      board.dispose();
      foil.dispose();
      boardGeometry.dispose();
      print.map.dispose();
      print.dispose();
      foil.geometry.dispose();
      foil.material.dispose();
      glint.dispose();
    }

    cards.add(dispose);
    return { board, foil, print, update, compactPrint, dispose, flex };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const remove of cards) remove();
    for (const [print] of tabPrints.values()) {
      print.map.dispose();
      print.bumpMap.dispose();
      print.dispose();
    }
    for (const geometry of tabShapes.values()) geometry.dispose();
    for (const material of tabEdges.values()) material.dispose();
    [side.map, side.bumpMap, edge, relief, roughness, varnish, foilMap].forEach(item => item.dispose());
    tabPrints.clear();
    tabShapes.clear();
    tabEdges.clear();
  }

  return { card, makeTab, tabMaterials, dispose };
}
