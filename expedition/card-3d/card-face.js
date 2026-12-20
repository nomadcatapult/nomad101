import './card-print.js?v=57';

const print = globalThis.NomadCardPrint;
print.bindAssets(import.meta.url);

export const { cardArtBounds, cardRibbonBounds, levelBounds, loadStudioStock, layoutIdentification } = print;

export async function makeCardPrint(THREE, options) {
  const texture = new THREE.CanvasTexture(await print.render(options));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export async function makeCardMasks(THREE, options) {
  const {roughness:stockRoughness, relief:stockRelief} = await print.masks(options);
  const roughness = new THREE.CanvasTexture(stockRoughness);
  roughness.colorSpace = THREE.NoColorSpace;
  // Bump mapping samples only red. Keep the CanvasTexture orientation and filtering.
  const {width, height} = stockRelief;
  const pixels = stockRelief.getContext('2d').getImageData(0, 0, width, height).data;
  const red = new Uint8Array(width * height);
  for (let i = 0; i < red.length; i++) red[i] = pixels[i * 4];
  const relief = new THREE.DataTexture(red, width, height, THREE.RedFormat, THREE.UnsignedByteType);
  relief.magFilter = THREE.LinearFilter;
  relief.minFilter = THREE.LinearMipmapLinearFilter;
  relief.flipY = true;
  relief.generateMipmaps = true;
  relief.needsUpdate = true;
  relief.colorSpace = THREE.NoColorSpace;
  relief.anisotropy = 8;
  return { roughness, relief };
}

export async function makeCardFace(THREE, options) {
  const [color, masks] = await Promise.all([makeCardPrint(THREE, options), makeCardMasks(THREE)]);
  return { color, ...masks };
}
