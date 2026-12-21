// Article ink is DOM above the main canvas. Only repeat opaque instances.
// A palm yielding to a held card is already blended in the main pass.
// Reuse the same camera, instanced geometry and graphics context. Copy only
// the overlap, with the frond texture's real holes, before drawing the desk.
export function createCanopy(T, renderer, canvas, viewport, scene) {
  const foreground = new T.Scene();
  const matrix = new T.Matrix4();
  const projection = new T.Matrix4(), previous = new T.Matrix4();
  const bounds = new T.Box3();
  let context, lastKey, disabled = false;
  function dispose() {
    if (!context) return;
    context.canvas.remove();
    context.canvas.width = context.canvas.height = 0;
    context = lastKey = undefined;
  }
  function update(view, plants, sheets, cards, width, height) {
    if (disabled || !plants || !sheets.length) return dispose();
    projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
    const regions = [];
    const add = (x,y,w,h,z) => {
      bounds.min.set(x,-y-h,z);
      bounds.max.set(x+w,-y,z);
      bounds.applyMatrix4(projection);
      // Intersection is in screen space. Depth differs by design.
      bounds.min.z = -Infinity;
      bounds.max.z = Infinity;
      regions.push(bounds.clone());
    };
    for (const sheet of sheets) {
      if (sheet.progress <= .002) continue;
      const {x,y,width:w,height:h} = sheet.sheetBounds;
      add(x-48,y-48,w+96,h+96,sheet.elevation);
      const card = cards.get(sheet.id)?.snapshot;
      if (card) add(card.x-195,card.y-195,390,390,card.elevation);
    }
    const area = new T.Box3();
    const meshes = [];
    for (const {mesh} of plants.batches.values()) {
      if (!mesh.visible || !mesh.count) continue;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      let hit = false;
      for (let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix);
        if (matrix.elements[10]<.0001) continue;
        matrix.premultiply(projection);
        bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
        for (const region of regions) if (region.intersectsBox(bounds)) {
          area.union(bounds.clone().intersect(region));
          hit = true;
        }
      }
      if (hit) meshes.push(mesh);
    }
    if (!meshes.length) return dispose();
    // Round outward so subpixel pans do not resize the backing store each frame.
    const down = n => Math.floor(n/64)*64;
    const up = n => Math.ceil(n/64)*64;
    const x = Math.max(0,down((area.min.x+1)*canvas.width/2));
    const y = Math.max(0,down((1-area.max.y)*canvas.height/2));
    const w = Math.min(canvas.width,up((area.max.x+1)*canvas.width/2))-x;
    const h = Math.min(canvas.height,up((1-area.min.y)*canvas.height/2))-y;
    if (w<=0 || h<=0) return dispose();
    const key = [x,y,w,h,width,height,canvas.width,canvas.height,...meshes.flatMap(m=>[m.id,m.count,m.instanceMatrix.version])].join('/');
    if (lastKey===key && previous.equals(projection)) return;
    if (!context) {
      const layer = document.createElement('canvas');
      layer.className = 'table-canopy';
      layer.setAttribute('aria-hidden','true');
      layer.style.cssText = 'position:absolute;pointer-events:none;z-index:1';
      context = layer.getContext('2d');
      if (!context) { disabled = true; return; }
      viewport.append(layer);
    }
    const layer = context.canvas;
    // A borrowed draw list. Never reparent live plants or include shadows,
    // previews, paper, or controls in the transparent layer.
    foreground.children.push(...scene.children.filter(o=>o.isLight), ...meshes);
    const dirty = renderer.shadowMap.needsUpdate;
    try {
      renderer.shadowMap.needsUpdate = false;
      renderer.render(foreground, view);
      if (layer.width!==w) layer.width=w;
      if (layer.height!==h) layer.height=h;
      Object.assign(layer.style,{left:x*width/canvas.width+'px',top:y*height/canvas.height+'px',
        width:w*width/canvas.width+'px',height:h*height/canvas.height+'px'});
      context.globalCompositeOperation = 'copy';
      context.drawImage(canvas,x,y,w,h,0,0,w,h);
      previous.copy(projection);
      lastKey=key;
      const {drawCalls,calls,triangles} = renderer.info.render;
      return {calls:drawCalls ?? calls, triangles};
    } catch (error) {
      disabled=true;
      dispose();
      console.warn('Canopy overlay unavailable',error);
    } finally {
      foreground.children.length=0;
      renderer.shadowMap.needsUpdate=dirty;
    }
  }
  return {update,dispose};
}
