// The stock mobile floor drops its shadow sampler during camera flight and folds.
// Project the book's existing cover, page and strap surfaces onto that floor.
export function createCollectionBookShadow(THREE, scene, light) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const drawing = canvas.getContext('2d', {willReadFrequently:true});
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const geometry = new THREE.PlaneGeometry(1,1);
  const material = new THREE.MeshBasicMaterial({
    map:texture, transparent:true, depthWrite:false, toneMapped:false,
  });
  const shadow = new THREE.Mesh(geometry,material);
  shadow.name = 'Live collection journal ground shadow';
  shadow.visible = false;
  scene.add(shadow);
  let lastLayout;
  let lastStrapPull;
  let lastLightX;
  let lastLightY;

  function update(layout, visible, strapPull = 0) {
    shadow.visible = visible;
    if (!visible) return;
    const lx=light.x/light.z, ly=light.y/light.z;
    if (lastLayout?.open===layout.open && lastLayout.x===layout.x && lastLayout.y===layout.y
      && lastLayout.scale===layout.scale && lastLayout.elevation===layout.elevation && lastLayout.yaw===layout.yaw
      && lastLayout.binding?.offset===layout.binding?.offset
      && lastLightX===lx && lastLightY===ly && lastStrapPull===strapPull) return;
    lastLayout = layout;
    lastLightX=lx;
    lastLightY=ly;
    lastStrapPull = strapPull;
    const surfaces = globalThis.NomadCollectionBookLayout.supportSurfaces(layout,layout.open,strapPull);
    const yaw = (layout.yaw ?? 0)*Math.PI/180;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const patches = surfaces.map(({x,y,width,height,elevation,bottom,slopeX}) => {
      const topRight=elevation+(slopeX ?? 0)*width;
      return hull([[x,y,elevation],[x+width,y,topRight],[x+width,y+height,topRight],[x,y+height,elevation],
        [x,y,bottom],[x+width,y,bottom],[x+width,y+height,bottom],[x,y+height,bottom]]
        .map(([x,y,z])=> {
          const dx = x-layout.x, dy = y-layout.y;
          return [layout.x+dx*cos-dy*sin-lx*z,layout.y+dx*sin+dy*cos+ly*z];
        }));
    });
    const points=patches.flat();
    const left=Math.min(...points.map(p=>p[0]))-45, right=Math.max(...points.map(p=>p[0]))+45;
    const top=Math.min(...points.map(p=>p[1]))-45, bottom=Math.max(...points.map(p=>p[1]))+45;
    const width=right-left, height=bottom-top;
    shadow.position.set((left+right)/2,-(top+bottom)/2,.008);
    shadow.scale.set(width,height,1);
    drawing.clearRect(0,0,size,size);
    drawing.beginPath();
    for (const patch of patches) {
      patch.forEach(([x,y],index) => {
        drawing[index?'lineTo':'moveTo']((x-left)/width*size,(y-top)/height*size);
      });
      drawing.closePath();
    }
    drawing.shadowBlur = 2.6;
    drawing.shadowColor = '#30281450';
    drawing.fillStyle = '#30281437';
    drawing.fill();
    texture.needsUpdate = true;
  }

  function restoreContext() {
    // Force a fresh alpha mask even for a stationary, fully open book.
    canvas.width = size;
    lastLayout = undefined;
  }

  function dispose() {
    shadow.removeFromParent();
    geometry.dispose();
    material.dispose();
    texture.dispose();
  }
  return {update,restoreContext,dispose};
}

function hull(points) {
  const sort = points.sort(([ax,ay],[bx,by])=>ax-bx||ay-by);
  const cross = ([ax,ay],[bx,by],[cx,cy]) => (bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  function side(ordered) {
    const edge=[];
    for (const point of ordered) {
      while (edge.length>1 && cross(edge.at(-2),edge.at(-1),point)<=0) edge.pop();
      edge.push(point);
    }
    return edge.slice(0,-1);
  }
  return [...side(sort),...side(sort.reverse())];
}
