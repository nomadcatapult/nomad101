const studioStock = new URL('../../assets/design/card-3d/studio-stock.webp', import.meta.url);
const archiveStock = new URL('../../assets/design/paper-fiber.webp', import.meta.url);

const toolingShader = /* glsl */ `
  uniform float uStudioTooling;
  uniform float uStudioGrid;
  varying vec2 vStudioPosition;

  vec2 studioFingerprint(vec2 line) {
    return fract(sin(line * vec2(127.1, 93.7)) * 43758.5453);
  }

  vec2 studioProfile(vec2 distanceToLine, vec2 width, vec2 pixelFootprint) {
    vec2 radius = sqrt(width * width + pixelFootprint * pixelFootprint * .22);
    vec2 offset = distanceToLine / radius;
    return exp(-offset * offset) * width / radius;
  }

  vec2 studioImpression(vec2 position, vec2 pixelFootprint, bool sparse) {
    // The shared middle line separates the cards. The horizontal lines sit
    // half a cell away so Y=0 is the center of both neighboring squares.
    vec2 shiftedPosition = position - vec2(0., uStudioGrid * .5);
    vec2 line = floor(shiftedPosition / uStudioGrid + .5);
    vec2 distanceToLine = shiftedPosition - line * uStudioGrid;
    // Beyond four effective profile radii the emboss cannot affect an 8-bit pixel.
    if (sparse && all(greaterThan(abs(distanceToLine), 8. + 2. * pixelFootprint))) return vec2(0.);
    vec2 phase = studioFingerprint(line) * 6.2831853;
    vec2 along = position.yx;
    float toolingSpan = sqrt(max(1., uStudioGrid / 48.));
    vec2 pressure = 1. + .15 * sin(along * (.024 / toolingSpan) + phase)
      + .069 * sin(along * (.067 / toolingSpan) + phase * 2.71);
    float wide = smoothstep(48., 360., uStudioGrid);
    vec2 major = (1. - step(vec2(.5), mod(line, 5.))) * (1. - .78 * wide);
    vec2 width = mix(vec2(1.04 + .19 * wide), vec2(1.28 + .19 * wide), major);
    vec2 weight = pressure * (1. + .12 * major);

    vec2 groove = studioProfile(distanceToLine, width, pixelFootprint) * weight;
    vec2 lightLip = studioProfile(distanceToLine + width * 1.12, width * .61, pixelFootprint) * weight;
    vec2 darkLip = studioProfile(distanceToLine - width * .91, width * .64, pixelFootprint) * weight;
    float height = -(.39 + .042 * wide) * min(1.6, groove.x + groove.y) + .095 * (lightLip.x + lightLip.y);
    float color = -(.082 + .011 * wide) * min(1.5, groove.x + groove.y)
      + .119 * (lightLip.x + lightLip.y) - .038 * (darkLip.x + darkLip.y);
    return vec2(height, color);
  }
`;

const tableStockShader = /* glsl */ `
  uniform vec2 uStudioStockRate;

  vec2 studioGrainTurn(vec2 point, float turn) {
    if (turn >= 4.) point.x = -point.x;
    float quarter = mod(turn, 4.);
    if (quarter == 1.) return vec2(-point.y, point.x);
    if (quarter == 2.) return -point;
    if (quarter == 3.) return vec2(point.y, -point.x);
    return point;
  }

  vec4 studioTableStock(vec2 dpdx, vec2 dpdy) {
    vec2 tilePosition = vStudioPosition / uStudioGrid - vec2(0., .5);
    vec2 cell = floor(tilePosition);
    vec2 local = fract(tilePosition);
    vec2 edge = min(local, 1. - local);
    float blend = .82 * smoothstep(.035, .34, min(edge.x, edge.y));
    vec2 randomUV = studioFingerprint(cell + vec2(14.83, -8.21) + cell.yx * .196);
    float turn = floor(studioFingerprint(cell.yx + vec2(4.31, 19.42)).x * 8.);
    vec2 grainUV = studioGrainTurn((local - .5) * uStudioGrid, turn) * uStudioStockRate + randomUV;
    vec4 stock = texture2D(map, vMapUv);
    vec4 rotated = textureGrad(map, grainUV, studioGrainTurn(dpdx, turn) * uStudioStockRate,
      studioGrainTurn(dpdy, turn) * uStudioStockRate);
    vec4 paper = mix(stock, rotated, blend);
    vec2 slow = vStudioPosition / (uStudioGrid * 1.37);
    float cloud = sin(dot(slow, vec2(1.71, .87))) * sin(dot(slow, vec2(-.94, 1.35)))
      + .29 * sin(dot(slow, vec2(.41, 2.28)) + 1.5);
    paper.rgb *= 1. + .022 * cloud + .036 * (randomUV.y - .5) * blend;
    return paper;
  }
`;

function seamWeights(size) {
  const feather = Math.max(1, size * .115);
  return Float32Array.from({length: size}, (_, index) => {
    const distance = Math.min(index, size - 1 - index);
    const p = Math.min(1, distance / feather);
    return 1 - p * p * (3 - 2 * p);
  });
}

function joinStockEdges(THREE, stock, compact) {
  const scale = compact ? .5 : 1;
  const width = Math.ceil(stock.image.width * scale);
  const height = Math.ceil(stock.image.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(stock.image, 0, 0, width, height);

  let output;
  try {
    output = context.getImageData(0, 0, width, height);
  } catch (error) {
    if (error.name !== 'SecurityError') throw error;
    stock.wrapS = stock.wrapT = THREE.MirroredRepeatWrapping;
    return stock;
  }

  // At each edge, replace the
  // grain with a feathered sample from the middle so neighboring tiles meet.
  const original = new Uint8ClampedArray(output.data);
  const horizontal = seamWeights(width);
  const vertical = seamWeights(height);
  const shiftX = Math.floor(width / 2);
  const shiftY = Math.floor(height / 2);
  for (let y = 0; y < height; y += 1) {
    const shiftedY = (y + shiftY) % height;
    const wy = vertical[y];
    for (let x = 0; x < width; x += 1) {
      const wx = horizontal[x];
      if (!wx && !wy) continue;
      const shiftedX = (x + shiftX) % width;
      const pixel = (y * width + x) * 4;
      const acrossX = (y * width + shiftedX) * 4;
      const acrossY = (shiftedY * width + x) * 4;
      const acrossBoth = (shiftedY * width + shiftedX) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const source = original[pixel + channel] * (1 - wx) + original[acrossX + channel] * wx;
        const shifted = original[acrossY + channel] * (1 - wx) + original[acrossBoth + channel] * wx;
        output.data[pixel + channel] = source * (1 - wy) + shifted * wy;
      }
    }
  }
  context.putImageData(output, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  stock.dispose();
  return texture;
}

async function loadStock(THREE, compact) {
  const loader = new THREE.TextureLoader();
  function prepare(stock, color, unitsPerPixel) {
    const originalWidth = stock.image.width;
    const texture = joinStockEdges(THREE, stock, compact);
    return {texture, color, unitsPerPixel: unitsPerPixel * originalWidth / texture.image.width};
  }
  const generated = await loader.loadAsync(studioStock.href).catch(() => null);
  if (generated) return prepare(generated, '#f1f1ef', .64);

  const archive = await loader.loadAsync(archiveStock.href).catch(() => null);
  if (archive) return prepare(archive, '#f3e7cf', .95);

  const pixels = new Uint8Array([244, 241, 234, 255]);
  const texture = new THREE.DataTexture(pixels, 1, 1);
  texture.needsUpdate = true;
  return {texture, color: '#f3e7cf', unitsPerPixel: 32};
}

function setTexture(THREE, texture, width, height, unitsPerPixel, colorSpace) {
  const image = texture.image;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 8;
  texture.repeat.set(width / (image.width * unitsPerPixel), height / (image.height * unitsPerPixel));
  texture.offset.set(.42 - texture.repeat.x * .5, .56 - texture.repeat.y * .5);
  texture.needsUpdate = true;
  return texture;
}

function studioEmboss(material, dimensions, grid, {persistent, stockRate, colorOnly = false}) {
  const tooling = {value: persistent ? 1 : 0};
  material.tableEffect = {kind:'paper', tooling, dimensions, grid, persistent, stockRate, colorOnly};
  if (!material.isNodeMaterial) installStudioShader(material, tooling, dimensions, grid, persistent, stockRate, colorOnly);

  return function setScale(zoom) {
    if (persistent || !Number.isFinite(zoom)) return;
    const progress = Math.max(0, Math.min(1, (zoom - .72) / .24));
    tooling.value = 1 - progress * progress * (3 - 2 * progress);
  };
}

function installStudioShader(material, tooling, dimensions, grid, persistent, stockRate, colorOnly) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uStudioTooling = tooling;
    shader.uniforms.uStudioGrid = {value: grid};
    shader.uniforms.uStudioPlane = {value: dimensions};
    if (persistent && !colorOnly) shader.uniforms.uStudioStockRate = {value: stockRate};

    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nuniform vec2 uStudioPlane;\nvarying vec2 vStudioPosition;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvStudioPosition = (uv - .5) * uStudioPlane;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${toolingShader}${persistent && !colorOnly ? tableStockShader : ''}`)
      .replace('#include <map_fragment>', `
        ${persistent && !colorOnly ? `
        vec2 stockDx = dFdx(vStudioPosition);
        vec2 stockDy = dFdy(vStudioPosition);
        vec4 studioStockColor = studioTableStock(stockDx, stockDy);
        diffuseColor *= studioStockColor;
        ` : `
        #include <map_fragment>
        `}
        vec2 studioRelief = vec2(0.);
        if (uStudioTooling > .0001) {
          vec2 dx = dFdx(vStudioPosition);
          vec2 dy = dFdy(vStudioPosition);
          vec2 footprint = sqrt(dx * dx + dy * dy);
          studioRelief = studioImpression(vStudioPosition, footprint, ${colorOnly}) * uStudioTooling;
          diffuseColor.rgb *= 1. + studioRelief.y;
        }
      `)
      .replace('#include <normal_fragment_maps>', `
        ${persistent ? `
        float stockHeight = dot(studioStockColor.rgb, vec3(.2126, .7152, .0722)) * bumpScale;
        vec2 stockAndTooling = vec2(dFdx(stockHeight + studioRelief.x), dFdy(stockHeight + studioRelief.x));
        normal = perturbNormalArb(-vViewPosition, normal, stockAndTooling, faceDirection);
        ` : `
        #include <normal_fragment_maps>
        #ifdef USE_BUMPMAP
          if (uStudioTooling > .0001) {
            vec2 toolGradient = vec2(dFdx(studioRelief.x), dFdy(studioRelief.x));
            normal = perturbNormalArb(-vViewPosition, normal, toolGradient, faceDirection);
          }
        #endif
        `}
      `);
  };
  material.customProgramCacheKey = () => colorOnly ? 'nomad-table-stock-ink-1'
    : persistent ? 'nomad-table-stock-1' : 'nomad-studio-paper-emboss-1';
}

export function makeStudioOverviewPaper(THREE, map, {width, height, grid}) {
  // Match the lit stock's base tint with the table's fixed lights.
  const material = new (THREE.MeshBasicNodeMaterial ?? THREE.MeshBasicMaterial)({color:0xf6edde, map, toneMapped:false});
  studioEmboss(material, new THREE.Vector2(width, height), grid, {persistent:true, colorOnly:true});
  return material;
}

export async function makeStudioPaper(THREE, {width = 2800, height = 2400, grid = 48, persistent = false} = {}) {
  const compact = persistent && (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const {texture, color, unitsPerPixel} = await loadStock(THREE, compact);
  const map = setTexture(THREE, texture, width, height, unitsPerPixel, THREE.SRGBColorSpace);
  // The persistent shader derives height from studioStockColor. Keep USE_BUMPMAP
  // for its normal helper without allocating a second copy of the stock on iOS.
  if (compact) map.anisotropy = 2;
  const bumpMap = compact ? map : setTexture(THREE, texture.clone(), width, height, unitsPerPixel, THREE.NoColorSpace);
  const material = new (THREE.MeshStandardNodeMaterial ?? THREE.MeshStandardMaterial)({color, map, bumpMap, bumpScale: .23, roughness: .91, metalness: 0});
  const stockRate = new THREE.Vector2(1 / (texture.image.width * unitsPerPixel), 1 / (texture.image.height * unitsPerPixel));
  const setScale = studioEmboss(material, new THREE.Vector2(width, height), grid, {persistent, stockRate});
  return {material, setScale};
}
