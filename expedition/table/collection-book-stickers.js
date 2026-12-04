/* Thin, straight-cut paper flags. One printed canvas is reused when either
   the language or the selected section changes. Dimensions are in millimetres. */
export function makeSticker(THREE, spec, paper, surfaceHeight) {
  const layout = globalThis.NomadCollectionBookLayout;
  const side = spec.edge === 'right';
  const root = new THREE.Group();
  root.name = 'paper-index-' + spec.id;
  root.userData.bookCategory = spec.id;
  root.position.set(spec.x - layout.pivots[spec.side], -spec.y, 0);

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 320;
  const context = canvas.getContext('2d', {alpha: false});
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'Category printed on paper: ' + spec.id;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const printed = new THREE.MeshStandardMaterial({name:'Dyed paper and ink', map:texture, roughness:.96});
  const reverse = new THREE.MeshStandardMaterial({name:'Unprinted paper', roughness:.98});
  const cut = new THREE.MeshStandardMaterial({name:'Fine paper edge', roughness:.94});
  const adhesive = new THREE.MeshStandardMaterial({
    name:'Translucent adhesive strip', vertexColors:true, roughness:.64, transparent:true,
    depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true
  });
  const contact = new THREE.MeshBasicMaterial({
    name:'Soft paper contact', vertexColors:true, transparent:true,
    depthWrite:false, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-1
  });

  function point(across, depth) {
    return side ? [depth, across] : [across, depth];
  }
  function leafAt(across, depth) {
    const [x, y] = point(across, depth);
    return surfaceHeight(root.position.x + x, root.position.y + y);
  }
  function marker(parent, name, across, depth, height) {
    const node = new THREE.Object3D();
    node.name = name;
    node.position.set(...point(across, depth), height);
    parent.add(node);
  }

  // The tape crosses from the actual endpaper onto the upper face of the
  // paper flag. Its clear centre and two narrow edge reflections share one mesh.
  function overlay(parent, name, acrossValues, depths, material, sample) {
    const positions = [], rgba = [], indices = [];
    for (const [row, depth] of depths.entries()) {
      for (const [col, across] of acrossValues.entries()) {
        const [z, color, alpha] = sample(across, depth, col, row);
        positions.push(...point(across, depth), z);
        rgba.push(color.r, color.g, color.b, alpha);
        if (row + 1 === depths.length || col + 1 === acrossValues.length) continue;
        const a = row * acrossValues.length + col;
        const b = a + 1, c = a + acrossValues.length, d = c + 1;
        if (side) indices.push(a, d, b, a, c, d);
        else indices.push(a, b, d, a, d, c);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  function attachTape(layer, profile, faceHeight) {
    const glue = profile.glue;
    const l = glue.across - glue.width / 2, r = glue.across + glue.width / 2;
    const start = -glue.inset, seam = -profile.inset;
    const shade = new THREE.Color(0x685b45);
    const shadow = overlay(layer, 'Pasted edge contact',
      [l - .7, l + .25, r - .25, r + .7], [start - .85, start + .25, -.7], contact,
      (x, y, col, row) => [leafAt(x,y) + .035, shade, row && col > 0 && col < 3 ? .20 : 0]);
    shadow.renderOrder = 1;

    const field = new THREE.Color(0xb6bbab), glint = new THREE.Color(0xfff9e7);
    const dark = new THREE.Color(0x999781);
    const tapeHeight = (x, y) => {
      const page = leafAt(x,y);
      const mix = Math.min(1, Math.max(0, (y - seam + .65) / .65));
      return page + (faceHeight - page) * mix + .075;
    };
    const tape = overlay(layer, 'Translucent adhesive strip',
      [l, l + .32, r - .24, r], [start, start + .34, seam - .65, seam, glue.reach - .24, glue.reach],
      adhesive, (x, y, col, row) => {
        if (row === 0 || col === 0) return [tapeHeight(x,y), glint, .59];
        if (row === 5 || col === 3) return [tapeHeight(x,y), dark, .34];
        return [tapeHeight(x,y), field, .34];
      });
    tape.renderOrder = 2;
    const middle = (start + glue.reach) / 2;
    marker(layer, 'sticker-glue-center', glue.across, middle, tapeHeight(glue.across,middle));
  }

  function createProfile(active, p) {
    const layer = new THREE.Group();
    layer.name = active ? 'sticker-active' : 'sticker-inactive';
    const length = p.reach + p.inset;
    const width = side ? length : p.width;
    const height = side ? p.width : length;
    const thickness = active ? .34 : .27;
    const support = Math.max(leafAt(-p.width/2,-p.inset), leafAt(0,-p.inset), leafAt(p.width/2,-p.inset),
      leafAt(-p.width/2,0), leafAt(0,0), leafAt(p.width/2,0));
    const seamHeight = layout.tabStockHeight + (side ? 0 : 1.5);
    const faceHeight = active ? support + thickness + .04 : seamHeight + thickness;
    const center = (p.reach - p.inset) / 2;
    const geometry = new THREE.BoxGeometry(width,height,thickness);
    for (const group of geometry.groups) {
      // BoxGeometry assigns +Z to group 4, -Z to group 5.
      group.materialIndex = group.materialIndex === 4 ? 0 : group.materialIndex === 5 ? 1 : 2;
    }
    const sheet = new THREE.Mesh(geometry,[printed,reverse,cut]);
    sheet.name = 'Printed index slip';
    sheet.position.set(...point(0,center), faceHeight - thickness/2);
    sheet.castShadow = sheet.receiveShadow = true;
    layer.add(sheet);
    marker(layer, 'sticker-ink-center', 0, p.inkDepth, faceHeight);
    marker(layer, 'sticker-tip', 0, p.reach, faceHeight);
    if (p.glue) attachTape(layer,p,faceHeight);
    else marker(layer, 'sticker-glue-center', 0, -p.inset, faceHeight);
    root.add(layer);
    return {layer, p, width, height};
  }

  function printLabel(state, active) {
    const {p, width, height} = state;
    context.setTransform(1,0,0,1,0,0);
    context.fillStyle = p.color;
    context.fillRect(0,0,canvas.width,canvas.height);
    if (paper.map?.image) {
      context.save();
      context.globalCompositeOperation = 'multiply';
      context.globalAlpha = active ? .16 : .23;
      context.drawImage(paper.map.image,0,0,canvas.width,canvas.height);
      context.restore();
    }
    context.setTransform(canvas.width / width,0,0,canvas.height / height,0,0);
    context.fillStyle = 'rgba(255,248,224,.37)';
    if (side) context.fillRect(width - .28,0,.28,height);
    else context.fillRect(0,0,width,.28);

    const type = p.type;
    context.font = type.weight + ' ' + type.size + 'px ' + type.family + ', "Arial Narrow", sans-serif';
    context.fillStyle = active ? '#252c24' : '#293226';
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(type.text,type.x,type.baseline);
    texture.needsUpdate = true;
  }

  let profiles = [], lastShapeKey, lastKey;
  root.userData.setStickerState = ({active=false,label='',language='',compact=false}={}) => {
    const options = {label,language,compact};
    const p = layout.stickerProfile(spec,active,options);
    const shapeKey = JSON.stringify([p.type.text,language,compact,p.type.fontLoaded]);
    const key = JSON.stringify([shapeKey,active]);
    if (key === lastKey) return false;
    if (shapeKey !== lastShapeKey) {
      for (const {layer} of profiles) {
        root.remove(layer);
        layer.traverse(node => node.geometry?.dispose());
      }
      profiles = [false,true].map(selected =>
        createProfile(selected, selected === active ? p : layout.stickerProfile(spec,selected,options)));
      lastShapeKey = shapeKey;
    }
    lastKey = key;
    profiles[0].layer.visible = !active;
    profiles[1].layer.visible = active;
    const state = profiles[Number(active)];
    printLabel(state,active);
    reverse.color.set(state.p.color).multiplyScalar(.83);
    cut.color.set(state.p.color).lerp(new THREE.Color(0xf2ddb8),.29);
    root.userData.sticker = {active, label:p.type.text, sourceLabel:label, language, compact,
      fontLoaded:p.type.fontLoaded, type:p.type};
    return true;
  };
  root.userData.disposeSticker = () => {
    for (const material of [printed,reverse,cut,adhesive,contact]) material.dispose();
    texture.dispose();
    root.traverse(node => node.geometry?.dispose());
  };
  root.userData.setStickerState();
  return root;
}
