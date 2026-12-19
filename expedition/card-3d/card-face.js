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
  const relief = new THREE.CanvasTexture(stockRelief);
  relief.colorSpace = THREE.NoColorSpace;
  relief.anisotropy = 8;
  return { roughness, relief };
}

export async function makeCardFace(THREE, options) {
  const [color, masks] = await Promise.all([makeCardPrint(THREE, options), makeCardMasks(THREE)]);
  return { color, ...masks };
}
