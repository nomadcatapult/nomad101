const tabTop = -.22;
const tabDepth = 2.41;

// Screen projections and picking share one raycaster per renderer. Keep the
// current viewport and late-loaded scene objects live across resize and restore.
export function createRenderLayout({
  THREE, scene, view, camera, cards, boards, tabs, salt, cardSurfaceAngles,
  mapRect, mapPose, getMapPose, frame, markShadowsDirty,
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
    if (paperTabs.visible !== visible) markShadowsDirty();
    paperTabs.visible = visible;
    tabs.classList.toggle('has-webgl-tabs', visible);
  }

  function layoutTabs() {
    if (!paperTabs) return;
    const state = frame.tabFrame;
    const entry = state && cards.get(state.id);
    if (!entry?.pivot?.visible || !state.amount) {
      showTabs(false);
      return;
    }

    const slots = state.slots;
    const kind = entry.snapshot.category;
    const shape = `${kind}/${slots.map(({action, disabled}) => `${action}:${disabled}`).join('|')}`;
    if (shape !== tabStock) {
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
    slots.forEach(({x, y, width, height, side}, index) => {
      const tab = paperTabs.children[index];
      const slide = (width - 6) * (1 - state.amount);
      const localX = x + width * .5 + (side === 'left' ? slide : -slide);
      const localY = -y - height * .5;
      if (tab.position.x !== localX || tab.position.y !== localY) markShadowsDirty();
      tab.position.set(localX, localY, tabTop - tabDepth * .5);
      tab.scale.z = tabDepth;
    });
    showTabs(true);
  }

  function pickTab(point) {
    const {renderWidth, renderHeight, tabFrame} = frame;
    if (!renderWidth || !renderHeight || !paperTabs?.visible || !tabFrame?.expanded || tabs.inert) return undefined;
    castAt(point, renderWidth, renderHeight);
    const hit = tabRay.intersectObjects(paperTabs.children, false).find(candidate => candidate.face?.materialIndex === 0);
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
    return action;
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

  function mapCordAt(point) {
    const {renderWidth, renderHeight, foldingMap} = frame;
    if (!foldingMap?.group.visible || !renderWidth || !renderHeight) return;
    const anchor = foldingMap.getCordAnchor();
    if (!anchor) return;
    const screen = camera.toScreen(anchor, anchor.z);
    if (Math.abs(screen.x - point.x) > 25 || Math.abs(screen.y - point.y) > 24) return;
    castAt(point, renderWidth, renderHeight);
    const blockers = [];
    for (const {pivot,model} of cards.values()) if (pivot?.visible) blockers.push(model.board);
    const occlusion = tabRay.intersectObjects(blockers,false)[0];
    const distance = tabRay.ray.origin.distanceTo(new THREE.Vector3(anchor.x,-anchor.y,anchor.z));
    if (occlusion && occlusion.distance < distance) return;
    const tip = camera.toScreen({x:anchor.x+60*anchor.direction.x,y:anchor.y+60*anchor.direction.y},anchor.z);
    const dx=tip.x-screen.x, dy=tip.y-screen.y;
    const length=Math.hypot(dx,dy);
    if (length > 1) return {x:dx/length,y:dy/length, distance:Math.max(28,length)};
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

  return {paperTabs, layoutTabs, pickTab, pickPlant, pickSalt, mapCordAt, mapFraming};
}
