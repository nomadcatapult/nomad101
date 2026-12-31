const tabTop = -(globalThis.NomadCardStock?.inset ?? .187);
const tabDepth = globalThis.NomadCardStock?.tabDepth ?? 2.0485;

// Screen projections and picking share one raycaster per renderer. Keep the
// current viewport and late-loaded scene objects live across resize and restore.
export function createRenderLayout({
  THREE, scene, view, camera, cards, boards, tabs, salt, cardSurfaceAngles,viewport,invalidate,
  mapRect, mapPose, getMapPose, frame, markShadowsDirty, pullStock,
}) {
  const paperTabs = tabs ? new THREE.Group() : null;
  if (paperTabs) {
    paperTabs.visible = false;
    scene.add(paperTabs);
  }
  let tabStock = '';
  const tabRay = new THREE.Raycaster();
  const tabRayPoint = new THREE.Vector2();
  const alignPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -tabTop);
  const alignRay = new THREE.Ray();
  const alignInverse = new THREE.Matrix4();
  const alignPoint = new THREE.Vector3();

  function castAt(point, renderWidth, renderHeight) {
    tabRayPoint.set(point.x * 2 / renderWidth - 1, 1 - point.y * 2 / renderHeight);
    tabRay.setFromCamera(tabRayPoint, view);
  }

  function showTabs(visible) {
    if(!visible)clearTabHover();
    if (paperTabs.visible !== visible) markShadowsDirty();
    paperTabs.visible = visible;
    tabs.classList.toggle('has-webgl-tabs', visible);
  }

  // The print and edge materials are cached across cards. Only replace the
  // front material of this instance, so the sweep obeys the leather outline,
  // perspective and depth, without creating a second mesh or hit target.
  let glint;
  function clearGlint() {
    if (!glint) return;
    glint.mesh.material = glint.stock;
    glint.face.emissiveMap.dispose();
    glint.face.dispose();
    glint = undefined;
  }
  function sweep(mesh, now) {
    if (glint?.mesh !== mesh) clearGlint();
    if (!mesh) return false;
    if (!glint) {
      const stock = mesh.material;
      const face = stock[0].clone();
      const pixels = new Uint8Array(128 * 4);
      for (let i=0; i<128; i++) {
        const light = Math.round(255 * Math.max(0, 1 - Math.abs(i-63.5)/14) ** 2);
        pixels.set([light, light, light, 255], i*4);
      }
      const band = new THREE.DataTexture(pixels,128,1);
      band.magFilter = band.minFilter = THREE.LinearFilter;
      band.rotation = -.32;
      band.repeat.x = .36;
      band.needsUpdate = true;
      face.emissiveMap = band;
      face.emissive.setHex(0xffedaa);
      face.emissiveIntensity = .84;
      mesh.material = [face, ...stock.slice(1)];
      glint = {mesh, stock, face, start:now};
    }
    const phase = ((now-glint.start) % 950) / 950;
    glint.face.emissiveMap.offset.x = .385 + .37 * Math.cos(Math.PI * phase);
    return true;
  }
  function layoutTabs(now) {
    if (!paperTabs) return;
    const state = frame.tabFrame;
    const entry = state && cards.get(state.id);
    const travel=state?.articleEdge;
    const moving=travel&&state.amount&&state.slots.some(slot=>slot.action==='article');
    pullStock?.(moving?travel:null);
    if ((!entry?.pivot?.visible&&!moving) || !entry || !state.amount) {
      clearGlint();
      showTabs(false);
      return;
    }

    const slots = state.slots;
    const kind = entry.snapshot.category;
    const shape = `${kind}/${slots.map(({action, disabled,side}) => `${action}:${disabled}:${side}`).join('|')}`;
    if (shape !== tabStock) {
      clearTabHover();
      clearGlint();
      tabStock = '';
      paperTabs.clear();
      try {
        const newTabs = slots.map(({action, width, height, side, disabled}) => boards.makeTab(action,
          {width, height, disabled, leftSide:side === 'left', align:'center', kind}));
        paperTabs.add(...newTabs);
      } catch {
        showTabs(false);
        return;
      }
      markShadowsDirty();
      tabStock = shape;
    }
    const {yaw, tiltX, tiltY} = cardSurfaceAngles(state);
    if (paperTabs.position.x !== state.x || paperTabs.position.y !== -state.y || paperTabs.position.z !== state.elevation
      || paperTabs.rotation.z !== -yaw || paperTabs.rotation.x !== -tiltX || paperTabs.rotation.y !== tiltY) markShadowsDirty();
    paperTabs.position.set(state.x, -state.y, state.elevation);
    paperTabs.rotation.set(-tiltX, tiltY, -yaw, 'ZXY');
    slots.forEach(({action, x, y, width, height, side}, index) => {
      const tab = paperTabs.children[index];
      const amount = state.amount * (action==='article' ? state.articleAmount??1 : 1);
      if(tab.visible!==(amount>0))markShadowsDirty();
      tab.visible=amount>0;
      const slide = (width - 6) * (1 - amount);
      const localX = x + width * .5 + (side === 'left' ? slide : -slide);
      const localY = -y - height * .5;
      if (tab.position.x !== localX || tab.position.y !== localY) markShadowsDirty();
      tab.position.set(localX, localY, tabTop - tabDepth * .5);
      tab.scale.z = tabDepth;
      if(action==='article'){
        if(moving){
          // Keep the same leather mesh and release the card's local tilt
          // while the hand is carrying the leading edge of the paper.
          tab.position.set(travel.x,-travel.y,travel.z-tabDepth*.5);
          paperTabs.worldToLocal(tab.position);
          tab.rotation.set(0,0,-(travel.angle||0));
          tab.quaternion.premultiply(paperTabs.quaternion.clone().invert());
        }else tab.quaternion.identity();
      }else if(!entry.pivot?.visible)tab.visible=false;
    });
    showTabs(true);
    if(!state.expanded||hovered&&!hovered.mesh.visible)clearTabHover();
    const lit = state.id === 'nomad101' && state.expanded && !state.articleBusy &&
      tabs.querySelector('[data-tab="article"].intro-glint');
    return sweep(lit ? paperTabs.children.find(mesh=>mesh.userData.action==='article') : undefined, now);
  }

  function pickTab(point) {
    const {renderWidth, renderHeight, tabFrame} = frame;
    if (!renderWidth || !renderHeight || !paperTabs?.visible || !tabFrame?.expanded || tabs.inert) return undefined;
    castAt(point, renderWidth, renderHeight);
    const hit = tabRay.intersectObjects(paperTabs.children, false).find(candidate =>
      candidate.object.visible && candidate.face?.materialIndex === 0 &&
      !(tabFrame.articleBusy && candidate.object.userData.action==='article'));
    let distance = hit?.distance;
    let action = hit?.object.userData.action;
    const align = tabFrame.slots.find(slot => slot.action === 'align');
    if (!hit && align && !align.disabled) {
      alignRay.copy(tabRay.ray).applyMatrix4(alignInverse.copy(paperTabs.matrixWorld).invert());
      if (alignRay.intersectPlane(alignPlane, alignPoint) && alignPoint.x >= align.x - 12 && alignPoint.x <= align.x + align.width
          && -alignPoint.y >= align.y - 11 && -alignPoint.y <= align.y + align.height + 11) {
        distance = tabRay.ray.origin.distanceTo(paperTabs.localToWorld(alignPoint));
        action = 'align';
      }
    }
    if (!action || tabFrame.slots.find(slot => slot.action === action)?.disabled) return undefined;
    const blockers = [];
    for (const {pivot, model} of cards.values()) if (pivot?.visible) blockers.push(model.board);
    const front = tabRay.intersectObjects(blockers, false)[0];
    if (front && front.distance < distance) return undefined;
    // Use the same depth-writing surfaces as the main draw, including
    // paper and objects that do not belong to the card collection.
    let covered=false;
    const far=tabRay.far;
    tabRay.far=distance-.01;
    scene.traverseVisible(object=>{
      if(covered||!object.isMesh||object.parent===paperTabs||!object.layers.test(view.layers))return;
      covered=tabRay.intersectObject(object,false).some(intersection=>{
        const m=Array.isArray(object.material)?object.material[intersection.face?.materialIndex]:object.material;
        return m?.visible && m.opacity>0 && m.depthWrite;
      });
    });
    tabRay.far=far;
    if(covered)return;
    return action;
  }

  let hovered;
  function clearTabHover(){
    if(!hovered)return;
    const {face,tone,hint,label,cursor}=hovered;
    face.emissive.copy(tone);
    if(hint?.textContent===label)hint.textContent='';
    if(viewport.style.cursor==='pointer')viewport.style.cursor=cursor;
    hovered=undefined;
    invalidate();
  }
  function hoverTab(e){
    if(e.buttons||e.pointerType!=='mouse'||e.target.closest?.('dialog,.glass-panel,#table-toolbox,.terrain-editor'))return clearTabHover();
    const r=viewport.getBoundingClientRect();
    const action=pickTab({x:e.clientX-r.left,y:e.clientY-r.top});
    if(hovered?.action===action)return;
    clearTabHover();
    if(!action)return;
    const mesh=paperTabs.children.find(m=>m.userData.action===action);
    const face=mesh?.material[0];
    if(!face?.emissive||glint?.mesh===mesh)return;
    const label=tabs.querySelector('[data-tab="'+action+'"]')?.getAttribute('aria-label');
    const hint=tabs.ownerDocument.querySelector('.dock-d03-hint');
    hovered={mesh,action,face,tone:face.emissive.clone(),cursor:viewport.style.cursor,hint,label};
    face.emissive.setHex(0x3e341c);
    viewport.style.cursor='pointer';
    if(hint&&label)hint.textContent=label;
    invalidate();
  }
  viewport?.addEventListener('pointermove',hoverTab,{passive:true});
  for(const name of ['pointerleave','pointerdown','pointercancel','wheel'])viewport?.addEventListener(name,clearTabHover,{passive:true});
  function disposeTabHover(){
    clearTabHover();
    viewport?.removeEventListener('pointermove',hoverTab);
    for(const name of ['pointerleave','pointerdown','pointercancel','wheel'])viewport?.removeEventListener(name,clearTabHover);
  }

  function pickPlant(point) {
    const {renderWidth, renderHeight, plantRenderer} = frame;
    if (!renderWidth || !renderHeight || !plantRenderer) return undefined;
    castAt(point, renderWidth, renderHeight);
    const hit = plantRenderer.pick(tabRay);
    if (!hit) return undefined;
    const targets = [];
    for (const {pivot, model} of cards.values()) if (pivot?.visible) targets.push(model.board);
    const blocker = targets.length && tabRay.intersectObjects(targets,false)[0];
    return !blocker || blocker.distance >= hit.distance ? hit.plant : undefined;
  }

  function pickSalt(point) {
    const {renderWidth, renderHeight} = frame;
    if (!renderWidth || !renderHeight || !salt.group.visible) return undefined;
    castAt(point, renderWidth, renderHeight);
    return salt.hit(tabRay);
  }

  function mapCornerCovered(anchor) {
    const {renderWidth,renderHeight}=frame;
    if (!anchor || !renderWidth || !renderHeight) return false;
    const screen=camera.toScreen(anchor,anchor.z);
    if (screen.x<0 || screen.y<0 || screen.x>renderWidth || screen.y>renderHeight) return false;
    castAt(screen,renderWidth,renderHeight);
    const blockers=[];
    for (const {pivot,model} of cards.values()) if (pivot?.visible) blockers.push(model.board);
    const hit=tabRay.intersectObjects(blockers,false)[0];
    return Boolean(hit && hit.distance<tabRay.ray.origin.distanceTo(new THREE.Vector3(anchor.x,-anchor.y,anchor.z)));
  }

  function mapFraming(width, height) {
    const activePose = getMapPose();
    const world = [{x:0,y:0}, {x:width,y:0}, {x:0,y:height}, {x:width,y:height}]
      .map(point => camera.toWorld(point,mapRect.elevation));
    const footprint = world.map(point => mapPose.toBase(point,activePose));
    const left = Math.min(...footprint.map(point => point.x));
    const right = Math.max(...footprint.map(point => point.x));
    const top = Math.min(...footprint.map(point => point.y));
    const bottom = Math.max(...footprint.map(point => point.y));
    const east = mapRect.x + mapRect.width;
    const south = mapRect.y + mapRect.height;
    return {
      left, right, top, bottom, corners:[footprint[0],footprint[1],footprint[3],footprint[2]], world:worldPaperFrame(world),
      visible: right > mapRect.x && left < east && bottom > mapRect.y && top < south,
      coversView: left > mapRect.x + 8 && right < east - 8 && top > mapRect.y + 8 && bottom < south - 8,
    };
  }

  function worldPaperFrame(points) {
    const x = Math.min(...points.map(point=>point.x)), y = Math.min(...points.map(point=>point.y));
    return {x,y,width:Math.max(...points.map(point=>point.x))-x,height:Math.max(...points.map(point=>point.y))-y};
  }

  return {paperTabs, layoutTabs, clearGlint, pickTab, pickPlant, pickSalt, mapCornerCovered, mapFraming,disposeTabHover};
}
