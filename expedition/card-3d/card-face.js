const width = 950;
const height = 1520;
const art = { x: 44, y: 120, width: 862, height: 953 };
export const levelBounds = { x: .862, y: .031, width: .092, height: .039 };
const ribbon = { x: art.x, y: 47, width: levelBounds.x * width - art.x - 10, height: 59 };
const artCorners = [27, 27, 3, 3];
const normalise = (box) => ({ x: box.x / width, y: box.y / height, width: box.width / width, height: box.height / height });
export const cardArtBounds = normalise(art);
export const cardRibbonBounds = normalise(ribbon);
const paperURL = new URL('../../assets/design/card-3d/studio-stock.webp', import.meta.url).href;
const fontURL = new URL('../../assets/type/oswald-variable.ttf', import.meta.url).href;
const categories = {
  resource: { label: 'Растения', color: '#4b5c3c' },
  bird: { label: 'Птицы', color: '#416369' },
  technology: { label: 'Технологии', color: '#86513b' },
  substance: { label: 'Вещества', color: '#5b5277' },
};
let paperPromise;
let grainPromise;
let fontPromise;

function loadImage(source) {
  if (!source) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });
}

export function loadStudioStock() {
  paperPromise ??= loadImage(paperURL);
  return paperPromise;
}

function loadHeadingFont() {
  if (typeof FontFace === 'undefined') return Promise.resolve(false);
  fontPromise ??= new FontFace('NomadCardHeading', `url("${fontURL}")`, { weight: '200 700' })
    .load()
    .then((font) => { document.fonts.add(font); return true; })
    .catch(() => false);
  return fontPromise;
}

function canvas(scale = 1) {
  const surface = document.createElement('canvas');
  surface.width = Math.round(width * scale);
  surface.height = Math.round(height * scale);
  const context = surface.getContext('2d');
  context.scale(surface.width / width, surface.height / height);
  return { surface, context };
}

function prepareGrain(image) {
  if (!image) return {};
  const stock = document.createElement('canvas');
  const relief = document.createElement('canvas');
  stock.width = relief.width = image.naturalWidth;
  stock.height = relief.height = image.naturalHeight;
  const stockContext = stock.getContext('2d', { willReadFrequently: true });
  const reliefContext = relief.getContext('2d');
  stockContext.drawImage(image, 0, 0);
  const color = stockContext.getImageData(0, 0, stock.width, stock.height);
  const mask = reliefContext.createImageData(stock.width, stock.height);
  for (let pixel = 0; pixel < color.data.length; pixel += 4) {
    // Match the card stock's ivory color while retaining the ImageGen paper fibers.
    const fiber = (color.data[pixel] * .2126 + color.data[pixel + 1] * .7152 + color.data[pixel + 2] * .0722) - 213.25;
    color.data[pixel] = 239 + fiber * 1.21;
    color.data[pixel + 1] = 228 + fiber * 1.21;
    color.data[pixel + 2] = 212 + fiber * 1.21;
    const depth = 128 + fiber * 1.98;
    mask.data[pixel] = mask.data[pixel + 1] = mask.data[pixel + 2] = depth;
    mask.data[pixel + 3] = 255;
  }
  stockContext.putImageData(color, 0, 0);
  reliefContext.putImageData(mask, 0, 0);
  return { stock, relief };
}

function drawGrain(ctx, source, fallback) {
  const pattern = source && ctx.createPattern(source, 'repeat');
  pattern?.setTransform(new DOMMatrix().translate(98, -34).rotate(12).scale(.94));
  ctx.fillStyle = pattern || fallback;
  ctx.fillRect(0, 0, width, height);
}

function drawCutFibers(ctx, palette) {
  let seed = 81623;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.lineCap = 'round';
  for (let index = 0; index < 1150; index += 1) {
    const side = index % 4;
    const across = side < 2;
    const distance = 5 + random() ** 1.7 * 23;
    const along = random();
    const x = across ? along * width : side === 2 ? distance : width - distance;
    const y = across ? side === 0 ? distance : height - distance : along * height;
    const length = 1 + random() ** 2 * 4.7;
    const drift = (random() - .5) * 2.3;
    ctx.strokeStyle = palette[index % palette.length];
    ctx.lineWidth = .45 + random() * .83;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (across ? drift : length / 2), y + (across ? length / 2 : drift),
      x + (across ? drift * .7 : length), y + (across ? length : drift * .7));
    ctx.stroke();
  }
}

function strokeFrame(ctx, offset, thickness, color) {
  ctx.beginPath();
  ctx.roundRect(28 + offset, 28 + offset, width - 56, height - 56, 34);
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.stroke();
}

function drawStock(ctx, grain) {
  drawGrain(ctx, grain, '#f0e9db');
  drawCutFibers(ctx, ['#5e524234', '#8a7e6852', '#fffdf2ae', '#fffdf27a']);
  strokeFrame(ctx, 0, 6, '#7569581b');
  strokeFrame(ctx, 2.1, 3.1, '#fffdf4c2');
  strokeFrame(ctx, 0, 1.6, '#5a524685');
}

function coverPath(ctx) {
  ctx.beginPath();
  ctx.roundRect(art.x, art.y, art.width, art.height, artCorners);
}

function drawCover(ctx, image) {
  ctx.save();
  coverPath(ctx);
  ctx.clip();
  if (image) {
    const scale = Math.max(art.width / image.naturalWidth, art.height / image.naturalHeight);
    const imageWidth = image.naturalWidth * scale;
    const imageHeight = image.naturalHeight * scale;
    ctx.drawImage(image, art.x + (art.width - imageWidth) / 2, art.y + (art.height - imageHeight) / 2, imageWidth, imageHeight);
  } else {
    ctx.fillStyle = '#d6cfc2';
    ctx.fillRect(art.x, art.y, art.width, art.height);
  }
  ctx.restore();
  ctx.strokeStyle = '#413d3890';
  ctx.lineWidth = 2.4;
  ctx.stroke();
}

function drawRibbon(ctx, category, strongPrint) {
  if (!category.label) return;
  ctx.fillStyle = category.color;
  ctx.beginPath();
  ctx.roundRect(ribbon.x, ribbon.y, ribbon.width, ribbon.height, 8);
  ctx.fill();
  ctx.fillStyle = strongPrint ? '#fffdf0' : '#faf5e9';
  ctx.font = strongPrint ? '760 45px system-ui, sans-serif' : '650 34px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(category.label.toLocaleUpperCase('ru'), ribbon.x + 18, ribbon.y + ribbon.height / 2 + .5, ribbon.width - 36);
}

function titleLines(ctx, text, family) {
  const words = text.trim().split(/\s+/u);
  const available = art.width - 13;
  for (let size = 106; size >= 62; size -= 2) {
    ctx.font = `550 ${size}px ${family}`;
    if (ctx.measureText(text).width <= available) return { lines: [text], size };
    for (let index = 1; index < words.length; index += 1) {
      const first = words.slice(0, index).join(' ');
      const second = words.slice(index).join(' ');
      if (Math.max(ctx.measureText(first).width, ctx.measureText(second).width) <= available) {
        return { lines: [first, second], size };
      }
    }
  }
  return { lines: [text], size: 62 };
}

function drawIdentification(ctx, title, latin, nameLines, family) {
  const { lines, size } = titleLines(ctx, title, family);
  ctx.font = `550 ${size}px ${family}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#302b25';
  const lineHeight = size * .94;
  const firstBaseline = lines.length > 1 ? 1191 : 1237;
  lines.forEach((line, index) => ctx.fillText(line, art.x + 3, firstBaseline + index * lineHeight, art.width - 13));

  if (latin) {
    ctx.font = `italic ${nameLines.length ? 47 : 63}px Georgia, serif`;
    ctx.fillStyle = '#4b443a';
    ctx.fillText(latin, art.x + 6, nameLines.length ? 1300 : 1383, art.width - 127);
  }
  ctx.fillStyle = '#544b3d';
  ctx.font = '43px system-ui, sans-serif';
  nameLines.forEach((name, index) => ctx.fillText(name, art.x + 6, (latin ? 1351 : 1300) + index * 46, art.width - 35));
  ctx.fillStyle = '#6d63558f';
  ctx.fillRect(art.x, 1429, art.width, 2);
  ctx.fillStyle = '#fffaf098';
  ctx.fillRect(art.x, 1431, art.width, 2);
}

function drawLevel(ctx, level, strongPrint) {
  const grade = `L ${Number(level) >= 1 ? '1' : '0'}`;
  const x = levelBounds.x * width;
  const y = levelBounds.y * height;
  const w = levelBounds.width * width;
  const h = levelBounds.height * height;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 11);
  ctx.fillStyle = '#7166591c';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#72645094';
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, h - 7, 8);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fffaf0aa';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = strongPrint ? '750 42px system-ui, sans-serif' : '650 33px Georgia, serif';
  if (!strongPrint) {
    ctx.fillStyle = '#fff9efad';
    ctx.fillText(grade, x + w / 2 + 1, y + h / 2 + 2);
  }
  ctx.fillStyle = strongPrint ? '#3d3024' : '#5a4e40';
  ctx.fillText(grade, x + w / 2, y + h / 2 + 1);
}

function roughnessCanvas() {
  const { surface, context: ctx } = canvas(.5);
  ctx.fillStyle = '#e6e6e6';
  ctx.fillRect(0, 0, width, height);
  const finish = ctx.createLinearGradient(art.x, art.y, art.x + art.width, art.y + art.height);
  finish.addColorStop(0, '#484848');
  finish.addColorStop(1, '#565656');
  ctx.fillStyle = finish;
  coverPath(ctx);
  ctx.fill();
  return surface;
}

function reliefCanvas(grain) {
  const { surface, context: ctx } = canvas();
  drawGrain(ctx, grain, '#808080');
  drawCutFibers(ctx, ['#53535350', '#5d5d5d50', '#a5a5a580', '#96969680']);
  strokeFrame(ctx, 0, 8, '#69696980');
  strokeFrame(ctx, 0, 3.6, '#484848b0');
  coverPath(ctx);
  ctx.fillStyle = '#818181';
  ctx.fill();
  return surface;
}

function loadCardGrain() {
  grainPromise ??= loadStudioStock().then(prepareGrain);
  return grainPromise;
}

export async function makeCardPrint(THREE, { title, latin, category, categoryLabel, nameLines = [], illustration, level = 0, printScale = 1.5, strongPrint = false, requireArtwork = false }) {
  const [grain, image, oswald] = await Promise.all([loadCardGrain(), loadImage(illustration), loadHeadingFont()]);
  if (requireArtwork && illustration && !image) throw new Error('Card artwork could not be loaded');
  const style = typeof category === 'object' && category !== null ? { ...categories.resource, ...category }
    : categories[category] ?? Object.values(categories).find(({ label }) => label.toLowerCase() === String(category).toLowerCase())
    ?? { ...categories.resource, label: category || '' };
  const scale = Number.isFinite(printScale) ? Math.min(1.5, Math.max(.5, printScale)) : 1.5;
  const { surface, context } = canvas(scale);
  context.imageSmoothingQuality = 'high';
  drawStock(context, grain.stock);
  drawRibbon(context, categoryLabel ? {...style, label:categoryLabel} : style, strongPrint);
  drawCover(context, image);
  drawIdentification(context, String(title ?? ''), latin, nameLines, oswald ? 'NomadCardHeading, Georgia, serif' : 'Georgia, serif');
  drawLevel(context, level, strongPrint);

  const color = new THREE.CanvasTexture(surface);
  color.colorSpace = THREE.SRGBColorSpace;
  color.anisotropy = 8;
  return color;
}

export async function makeCardMasks(THREE) {
  const grain = await loadCardGrain();
  const roughness = new THREE.CanvasTexture(roughnessCanvas());
  roughness.colorSpace = THREE.NoColorSpace;
  const relief = new THREE.CanvasTexture(reliefCanvas(grain.relief));
  relief.colorSpace = THREE.NoColorSpace;
  relief.anisotropy = 8;
  return { roughness, relief };
}

export async function makeCardFace(THREE, options) {
  const [color, masks] = await Promise.all([makeCardPrint(THREE, options), makeCardMasks(THREE)]);
  return { color, ...masks };
}
