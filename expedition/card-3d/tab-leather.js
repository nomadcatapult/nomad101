const tabLeatherURL = new URL('../../assets/design/card-3d/tab-leather.webp', import.meta.url);
let tabLeather, tabLeatherReady;
export function loadTabLeather() {
  return tabLeatherReady ??= new Promise(resolve => {
    const image = new Image();
    image.onload = () => { tabLeather = image; resolve(image); };
    image.onerror = () => resolve(null);
    image.src = tabLeatherURL.href;
  });
}

// The board loads the hide before the journal can open. Burnish the edge
// directly into the existing albedo and height canvases, without another pass.
export function paintTabLeather(ctx, width, height, color, { tint = true, relief = false } = {}) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  if (tabLeather) {
    const scale = Math.min(tabLeather.width / width, tabLeather.height / height);
    if (tint) ctx.globalCompositeOperation = 'luminosity';
    ctx.globalAlpha = relief ? .75 : tint ? .72 : 1;
    ctx.drawImage(tabLeather, 0, 0, width * scale, height * scale, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  const unit = Math.min(width, height);
  const light = ctx.createLinearGradient(0, 0, width * .26, height);
  light.addColorStop(0, '#fff0c93b');
  light.addColorStop(.42, '#ffeac900');
  light.addColorStop(1, '#32130530');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  for (const [inset, thickness, ink] of [[.01,.045,'#32160470'], [.043,.022,'#fff2c961'],
    [.082,.017,'#391d0a70'], [.099,.014,'#ffeec74d']]) {
    const d = unit * inset;
    ctx.beginPath();
    ctx.roundRect(d, d, width - 2*d, height - 2*d, unit * (.155-inset));
    ctx.strokeStyle = ink;
    ctx.lineWidth = thickness * unit;
    ctx.stroke();
  }
  ctx.restore();
}

