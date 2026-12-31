import { makeBoard } from '../card-3d/card-geometry.js';
import { createHabitatCurl } from './scene-curl.js?v=174';
import { createLeafHandles } from './scene-handles.js?v=191';
import { loadStudioStock } from '../card-3d/card-face.js?v=2037';
import { createToolPicker } from './scene-pick.js';

const stockDepth = 1.7;
// Raised ink stays below a second piece of paper lying on this one.
const controlDepth = .4;
const leadingWidth = 10;
export const paperContactHeight = 2.4;

/** Paper stock and live DOM print share the same coordinates on the table. */
export async function createWorldPaper(THREE, renderer, context) {
  const stock = await loadStudioStock();
  let grain;
  if (stock) {
    const print = document.createElement('canvas');
    print.width = print.height = 960;
    const ctx = print.getContext('2d');
    ctx.drawImage(stock, 0, 0, print.width, print.height);
    ctx.fillStyle = 'rgba(255, 253, 245, .48)';
    ctx.fillRect(0, 0, print.width, print.height);
    grain = new THREE.CanvasTexture(print);
    grain.colorSpace = THREE.SRGBColorSpace;
    grain.wrapS = grain.wrapT = THREE.MirroredRepeatWrapping;
    grain.anisotropy = Math.min(10, renderer?.getMaxAnisotropy?.() ?? renderer?.capabilities.getMaxAnisotropy() ?? 8);
    grain.needsUpdate = true;
  }
  const relief = grain?.clone();
  if (relief) { relief.colorSpace = THREE.NoColorSpace; relief.needsUpdate = true; }
  const stampGrain = grain?.clone() ?? null;
  if (stampGrain) stampGrain.needsUpdate = true;

  const face = new THREE.MeshStandardMaterial({ color: 0xfffcf1, map: grain ?? null, bumpMap: relief ?? null, bumpScale: .095, roughness: .99 });
  const edge = new THREE.MeshStandardMaterial({ color: 0xd4bfa0, roughness: .97 });
  const padFace = new THREE.MeshStandardMaterial({ color: 0xead1aa, map: stampGrain, roughness: .97 });
  const padEdge = new THREE.MeshStandardMaterial({ color: 0xc0a179, roughness: .97 });
  const foldFace = new THREE.MeshStandardMaterial({ color: 0xedd8b8, map: stampGrain, roughness: .97 });
  const group = new THREE.Group();
  const toolRoots = new THREE.Group();
  group.add(toolRoots);
  const pickTool=context&&createToolPicker({view:context.view,scene:context.scene,viewport:context.viewport,THREE,root:toolRoots});
  const papers = new Map();

  function makeMesh(geometry, materials) {
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function clearMesh(mesh) {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }

  function makeLeaf(width, height, key, bottom = false) {
    const geometry = makeBoard(THREE, {width, height, radius: 6, seed: key, irregularity: .8});
    const uv = geometry.attributes.uv;
    const yOffset = bottom ? .5 - height / 490 : .5;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / 490, uv.getY(i) * height / 490 + yOffset);
    const mesh = makeMesh(geometry, [face, edge]);
    mesh.position.set(width / 2, -height / 2, -stockDepth / 2);
    mesh.scale.z = stockDepth;
    return mesh;
  }

  // Expose only the stock already pulled past the cover. It uses the same
  // bevel, grain, thickness and lighting as the printed sheet it feeds.
  let travelLeaf;
  function pullStock(edgePose){
    if(!edgePose||edgePose.width<1||edgePose.tuck>0){
      if(travelLeaf)travelLeaf.visible=false;
      return;
    }
    if(!travelLeaf){
      travelLeaf=makeLeaf(360,280,'article-feed');
      travelLeaf.name='article-feed';
      group.add(travelLeaf);
    }
    travelLeaf.visible=true;
    const {x,y,z,width,height,inset,angle=0}=edgePose;
    const u=-14-width/2,v=height/2-inset,c=Math.cos(angle),s=Math.sin(angle);
    travelLeaf.position.set(x+u*c-v*s,-y-u*s-v*c,z+.24-stockDepth/2);
    travelLeaf.rotation.z=-angle;
    travelLeaf.scale.set(width/360,height/280,stockDepth);
  }

  function makePaper(snapshot, width, height) {
    const {id, mode, compact, foldout} = snapshot;
    const root = new THREE.Group();
    const spread = new THREE.Group();
    const pads = new THREE.Group();
    const hinge = foldout && new THREE.Group();
    const key = `${id}/${mode}`;
    const sheet = makeLeaf(width, height, key);
    group.add(root);
    root.add(spread);
    spread.add(sheet, pads);
    let lower;
    let edgeFold;
    if (hinge) {
      lower = makeLeaf(width, height, `${key}/lower`, true);
      hinge.position.y = -height;
      hinge.add(lower);
      spread.add(hinge);
    } else if (!snapshot.feed) {
      edgeFold = makeMesh(makeBoard(THREE, {
        width: compact ? width : leadingWidth, height: compact ? leadingWidth : height,
        radius: 3.2, seed: 'paper-fold', irregularity: .65,
      }), [foldFace, edge]);
      root.add(edgeFold);
    }
    return {root, spread, pads, hinge, sheet, lowerLeaf:lower && {sheet:lower}, edgeFold, width, height};
  }

  function updatePads(entry, controls, progress) {
    const {pads} = entry;
    const key = controls.map(box => `${box.key}:${box.x}/${box.y}/${box.width}/${box.height}`).join('|');
    if (key !== entry.padKey) {
      entry.padKey = key;
      for (const mesh of [...pads.children]) clearMesh(mesh);
      for (const { key: action, x, y, width, height } of controls) {
        const mesh = makeMesh(makeBoard(THREE, {
          width, height, radius: Math.min(4.2, width / 5, height / 5), seed: action, irregularity: .44,
        }), [padFace, padEdge]);
        mesh.position.set(x + width / 2, -y - height / 2, 0);
        pads.add(mesh);
      }
    }
    const reliefHeight = controlDepth * Math.max(0, (progress - .74) / .26);
    pads.visible = reliefHeight > .02;
    for (const pad of pads.children) {
      pad.scale.z = reliefHeight;
      pad.position.z = reliefHeight / 2 - .04;
    }
  }

  const cornerFace=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.94});
  // Mark the actual folded silhouette, including its edges. No extra pass.
  for (const material of [face, edge, foldFace, cornerFace, padFace, padEdge]) {
    material.stencilWrite = true;
    material.stencilRef = 1;
    material.stencilZPass = THREE.ReplaceStencilOp;
    material.stencilZFail = THREE.ReplaceStencilOp;
  }
  const curls = createHabitatCurl(THREE, {grain, face, edge, stockDepth,view:context?.view});
  let handles;
  const turnShadow=new THREE.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,
  });
  // Reflect the cut-off corner around its crease. Work on the original edge
  // vertices so the paper actually ends at the diagonal in the 3D pass.
  function foldCorner(entry, snapshot) {
    const {sheet,spread,width,height}=entry;
    const button=snapshot.ink?.parentElement?.querySelector('.module-fold-tab,.paper-turn');
    if(!button || !button.dataset.corner)return;
    const sx=button.dataset.corner==='left'?1:-1;
    const sy=button.dataset.vertical==='top'?-1:1;
    const curl=Number(button.parentElement.dataset.crease ?? 1);
    const key=sx+'/'+sy+'/'+curl;
    if(entry.corner===key)return;
    entry.corner=key;
    const size=8*Math.min(1,10*curl)+22*curl;
    if(entry.turn)entry.turn.visible=size>0;
    if(entry.shadow)entry.shadow.visible=size>0;
    const positions=sheet.geometry.attributes.position;
    entry.original ??= positions.array.slice();
    positions.array.set(entry.original);
    for(let i=0;i<positions.count;i++) {
      const u=width/2+sx*positions.getX(i),v=height/2+sy*positions.getY(i);
      if(u+v>=size)continue;
      const t=Math.max(0,Math.min(1,.5+(u-v)/12));
      positions.setXY(i,sx*(t*size-width/2),sy*((1-t)*size-height/2));
    }
    positions.needsUpdate=true;
    sheet.geometry.computeVertexNormals();

    if(!size)return;
    const points=[],colors=[];
    function point(t,end) {
      // Round the exposed tip and curl both loose edges above the sheet.
      const radius=size/6,run=t*(size-radius+radius*Math.SQRT1_2);
      const round=run<size-radius?0:radius-Math.sqrt(Math.max(0,radius**2-(run-size+radius)**2));
      const u=end?size-round:run,v=end?run:size-round;
      const z=.12+.1*curl+(.04+.96*curl)*(5*t+2.1*Math.sin(t*Math.PI));
      points.push((sx>0?0:width)+sx*u,(sy<0?0:-height)+sy*v,z);
      const shade=.49+.42*Math.sin(t*Math.PI*.9);
      colors.push(shade,shade*.86,shade*.58);
    }
    for(let i=0;i<16;i++){
      const a=i/16,b=(i+1)/16;
      point(a,0);point(a,1);point(b,0);
      if(i<15){point(b,0);point(a,1);point(b,1);}
    }
    // The crease has fixed topology. Reuse the buffers during a pull.
    function geometry(mesh,positions,colors,channels){
      if(!mesh){
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
        g.setAttribute('color',new THREE.Float32BufferAttribute(colors,channels));
        return g;
      }
      const g=mesh.geometry;
      g.attributes.position.array.set(positions);
      g.attributes.color.array.set(colors);
      g.attributes.position.needsUpdate=g.attributes.color.needsUpdate=true;
      g.boundingSphere=null;
      return g;
    }
    const g=geometry(entry.turn,points,colors,3);
    g.computeVertexNormals();
    if(!entry.turn)spread.add(entry.turn=makeMesh(g,cornerFace));
    // A soft contact shadow also works with renderer shadows disabled.
    const vertices=[],tints=[];
    function shade(u,v,opacity){
      vertices.push((sx>0?0:width)+sx*u,(sy<0?0:-height)+sy*v,.12);
      tints.push(.12,.07,.025,opacity);
    }
    for(const swap of [false,true]){
      const point=(u,v,a)=>swap?shade(v,u,a):shade(u,v,a);
      point(0,size,0);point(size,size,.04+.25*curl);point(size+size/5,size+size/5,0);
      point(0,size,0);point(size+size/5,size+size/5,0);point(0,size+size/15,0);
    }
    const shadow=geometry(entry.shadow,vertices,tints,4);
    if(!entry.shadow)spread.add(entry.shadow=new THREE.Mesh(shadow,turnShadow));
    button.dataset.meshFold='';
  }

  function updatePaper(entry, snapshot) {
    if(snapshot.progress===1) window.NomadLeafMotion.reset(entry);
    if(!snapshot.habitat && (snapshot.mode==='article-growth' || snapshot.mode==='article') && !entry.stroke) foldCorner(entry,snapshot);
    const {sheetBounds:{x, y, width, height}, compact, controls, elevation, progress, foldout} = snapshot;
    const {root, spread, hinge, edgeFold} = entry;
    root.position.set(x, -y, elevation ?? paperContactHeight);
    const {slopeX=0,slopeY=0}=snapshot.sheetBounds;
    root.matrixAutoUpdate=!(slopeX || slopeY);
    if (!root.matrixAutoUpdate) {
      // Desk Y points down, Three Y points up. Keep ink and paper coincident.
      root.matrix.set(1,0,0,x, 0,1,0,-y, slopeX,-slopeY,1,root.position.z, 0,0,0,1);
      root.matrixWorldNeedsUpdate=true;
    }
    root.visible = progress > .001;
    if (snapshot.habitat) {
      const angle=snapshot.rotation || 0;
      const c=Math.cos(angle), s=Math.sin(angle);
      spread.rotation.z=-angle;
      spread.position.set(((1-c)*width+s*height)/2, (s*width-(1-c)*height)/2, 0);
      if (context) handles ??= createLeafHandles(THREE, context, papers);
      handles?.update(entry,snapshot);
      if (curls.update(entry, snapshot)) return;
    }
    if (foldout) {
      hinge.visible = foldout.lower > .001;
      window.NomadLeafMotion.apply(THREE,entry,{
        progress:foldout.upper,feed:foldout.upperFeed,ink:snapshot.ink});
      window.NomadLeafMotion.apply(THREE,entry.lowerLeaf,{
        progress:foldout.lower,feed:foldout.lowerFeed,ink:foldout.lowerInk});
      return;
    }
    if (snapshot.feed) {
      window.NomadLeafMotion.apply(THREE,entry,snapshot);
      updatePads(entry,controls ?? [],Math.max(0,(progress-.88)/.12));
      return;
    }
    spread.scale.set(compact ? 1 : progress, compact ? progress : 1, 1);
    updatePads(entry, controls ?? [], progress);
    // A small turning lip casts its own shadow while the rest of the sheet settles.
    const bend = Math.sin(Math.PI * progress);
    edgeFold.visible = progress < .991 && bend > .03;
    if (edgeFold.visible) {
      const extension = (compact ? height : width) * progress;
      const lip = Math.min(leadingWidth, extension);
      edgeFold.scale.set(compact ? 1 : lip / leadingWidth, compact ? lip / leadingWidth : 1, .72);
      edgeFold.position.set(compact ? width / 2 : extension - lip / 2, compact ? lip / 2 - extension : -height / 2,
        bend * 3);
      edgeFold.rotation.set(compact ? -.58 * bend : 0, compact ? 0 : -.58 * bend, 0);
    }
  }

  function dropPencil(entry){
    if(!entry.pencil)return;
    entry.pencil.tools.dispose();
    entry.pencil.anchor.removeFromParent();
    entry.pencil=null;
  }

  // In sheet coordinates the printed face is at +.5 and the underside at -.5.
  // Keep the root of the leather under the paper. Limit every vertex by the
  // same sloping plane so even triangles straddling the edge stay tucked in.
  function seatPencil(tab,width){
    const pos=tab.geometry.attributes.position;
    const stock=pos.array.slice();
    let lastX;
    tab.userData.seat=()=>{
      if(lastX===tab.position.x)return;
      tab.userData.releaseBend?.();
      lastX=tab.position.x;
      const scale=tab.scale.z;
      for(let i=0;i<pos.count;i++){
        const outside=-width/2-lastX-pos.getX(i);
        const depth=Math.min(scale,.76+.024*outside);
        pos.setZ(i,(stock[3*i+2]+.5)*depth/scale-.5);
      }
      pos.needsUpdate=true;
      tab.geometry.computeVertexNormals();
      tab.geometry.computeBoundingSphere();
      tab.geometry.computeBoundingBox();
    };
  }

  function updatePencil(entry,now,updated){
    const {snapshot,width,height}=entry;
    const {personalOwner:owner,personalSection:section}=snapshot;
    const show=Boolean(snapshot.personalPencil&&snapshot.progress>.999&&!snapshot.moving);
    let pencil=entry.pencil;
    if(!pencil&&show&&context?.boards){
      const anchor=new THREE.Group();
      anchor.name='reading-pencil/'+owner;
      anchor.userData.tabStockDepth=stockDepth;
      anchor.matrixAutoUpdate=false;
      toolRoots.add(anchor);
      const tools=globalThis.NomadPersonalCard.createTools({
        boards:context.boards,mesh:anchor,row:{id:owner,kind:'article',width,height},readOnly:true,
      });
      tools.update(true,false);
      const tab=anchor.getObjectByName('personal-tool/edit');
      seatPencil(tab,width);
      tab.userData.readingOwner=owner;
      tab.userData.readingSection=section;
      pencil=entry.pencil={anchor,tools,tab,amount:0,time:now,show};
    }
    if(!pencil)return false;
    const {anchor,tab,amount}=pencil;
    if(pencil.show!==show){
      pencil.show=show;
      pencil.time=now;
    }
    const target=show?1:0;
    if(amount===target&&!updated){
      pencil.time=now;
      return false;
    }
    if(amount!==target){
      const step=context.reduced?.matches?1:Math.max(1,now-pencil.time)/(show?185:130);
      pencil.amount=show?Math.min(1,amount+step):Math.max(0,amount-step);
      if(pencil.amount!==target)context.invalidate();
    }
    pencil.time=now;
    if(!pencil.amount){
      dropPencil(entry);
      return true;
    }
    tab.userData.action=show?'personal-tool:edit:'+owner:null;
    const eased=pencil.amount*pencil.amount*(3-2*pencil.amount);
    tab.position.x=tab.userData.extendedX+(1-eased)*(tab.userData.travel+6);
    tab.userData.seat();
    entry.sheet.updateWorldMatrix(true,false);
    anchor.matrix.copy(entry.sheet.matrixWorld);
    anchor.matrixWorldNeedsUpdate=true;
    anchor.updateMatrixWorld(true);
    return true;
  }


  function removePaper(key, entry) {
    dropPencil(entry);
    handles?.drop(entry);
    curls.drop(entry);
    window.NomadLeafMotion.reset(entry);
    if(entry.lowerLeaf) window.NomadLeafMotion.reset(entry.lowerLeaf);
    entry.root.traverse(object => object.geometry?.dispose());
    entry.root.removeFromParent();
    papers.delete(key);
  }

  function layout(snapshots,now=performance.now()) {
    const live = new Set();
    let changed = false;
    for (const snapshot of snapshots) {
      const {id, mode, sheetBounds, foldout} = snapshot;
      const {width} = sheetBounds;
      const height = foldout?.height ?? sheetBounds.height;
      if (!height) continue;
      const key = `${id}/${mode}`;
      live.add(key);
      let entry = papers.get(key);
      if (entry && (entry.width !== width || entry.height !== height || !!entry.snapshot.habitat !== !!snapshot.habitat)) {
        removePaper(key, entry);
        entry = undefined;
      }
      if (!entry) papers.set(key, entry = makePaper(snapshot, width, height));
      const curlKey = snapshot.habitat ? JSON.stringify([snapshot.selected,snapshot.rotating,snapshot.rotation,snapshot.curl]) : '';
      const updated=entry.snapshot !== snapshot || entry.curlKey !== curlKey;
      if(updated){
        entry.curlKey = curlKey;
        entry.snapshot = snapshot;
        updatePaper(entry, snapshot);
      }
      if(updatePencil(entry,now,updated)||updated)changed=true;
    }
    for (const [key, entry] of papers) if (!live.has(key)) {
      removePaper(key, entry);
      changed = true;
    }
    handles?.refresh();
    return changed;
  }

  function dispose() {
    clearMesh(travelLeaf);
    group.removeFromParent();
    for (const [key, entry] of papers) removePaper(key, entry);
    handles?.dispose();
    for (const material of [face, edge, padFace, padEdge, foldFace, cornerFace, turnShadow]) material.dispose();
    grain?.dispose();
    relief?.dispose();
    stampGrain?.dispose();
  }

  function sheetMesh(snapshot) {
    return papers.get(`${snapshot.id}/${snapshot.mode}`)?.sheet;
  }
  function pickPersonalSheet(x,y,owner){
    for(const entry of papers.values()){
      const {snapshot,sheet}=entry;
      if(snapshot.personalOwner!==owner||snapshot.moving||snapshot.progress<.999)continue;
      if(pickTool?.(x,y,sheet))return snapshot.personalSection;
    }
  }
  return { group, layout, dispose, pullStock, sheetMesh, pickTool,pickPersonalSheet,toolRoots };
}
