// Intersect the view ray through the crown with the plane of the carried card.
// Plant heights already include the scene's scale, including automatic growth.
const palms = new Set(['coconut','palmyra-palm','foxtail-palm']);
export function crownContact(plant, card, eye) {
  const h=plant.height, z=plant.z+.78*h;
  if (z<=card.elevation || eye.z<=z) return;
  const k=(eye.z-card.elevation)/(eye.z-z);
  const bow=plant.cardId==='coconut' ? h*.10 : 0;
  const yaw=plant.yaw*Math.PI/180;
  const x=eye.x+k*(plant.x+bow*Math.cos(yaw)-eye.x)-card.x;
  const y=-eye.y+k*(plant.y+bow*Math.sin(yaw)+eye.y)-card.y;
  const r=card.angle*Math.PI/180, c=Math.cos(r), s=Math.sin(r);
  const scale=card.scale??1;
  const dx=Math.max(0,Math.abs(c*x+s*y)-95*scale);
  const dy=Math.max(0,Math.abs(c*y-s*x)-152*scale);
  const depth=1-Math.hypot(dx,dy)/(.38*h*k);
  if (!(depth>0)) return;
  const length=Math.max(1,Math.hypot(x,y));
  return {depth,x:x/length,y:-y/length};
}

// A palm in contact borrows a separate transparent draw. Its siblings stay
// in the original opaque batch. Pool the draws; never clone textures or GLBs.
export function createPlantContact(T, group) {
  const pool=[];
  const active=new Map();
  const hide=new T.Matrix4().makeScale(.000001,.000001,.000001);
  let last;
  function acquire(mesh) {
    let copy=pool.find(m=>!m.visible && m.geometry===mesh.geometry);
    if (!copy) {
      const material=mesh.material.clone();
      material.transparent=true;
      material.forceSinglePass=true;
      // Keep only the nearest face, so overlapping fronds don't turn opaque.
      material.depthWrite=true;
      copy=new T.Mesh(mesh.geometry,material);
      copy.name=mesh.name+' contact';
      copy.matrixAutoUpdate=false;
      group.add(copy);
      pool.push(copy);
    }
    copy.visible=true;
    return {copy,level:0,dx:0,dy:0};
  }
  function react(view,cards,now,batches,reduced,plantMatrix) {
    let card;
    if (!batches.size) return false;
    for (const {snapshot} of cards.values()) {
      if (snapshot.held && !snapshot.inSleeve) { card=snapshot; break; }
    }
    if (!card && !active.size) { last=undefined; return false; }
    const dt=last===undefined ? 16 : Math.min(64,Math.max(1,now-last));
    last=now;
    let animating=false;
    const seen=new Set();
    for (const [species,{mesh,prior}] of batches) {
      if (!palms.has(species)) continue;
      for (const [i,plant] of prior.entries()) {
        const hit=card && crownContact(plant,card,view.position);
        let state=active.get(plant.id);
        if (!hit && !state) continue;
        if (!state) active.set(plant.id,state=acquire(mesh));
        seen.add(plant.id);
        const strength=hit ? Math.min(1,hit.depth*1.5) : 0;
        const blend=reduced ? 1 : -Math.expm1(-dt/(hit?55:85));
        const targetX=reduced ? 0 : (hit?.x??0)*strength*.057;
        const targetY=reduced ? 0 : (hit?.y??0)*strength*.057;
        state.level+=(strength-state.level)*blend;
        state.dx+=(targetX-state.dx)*blend;
        state.dy+=(targetY-state.dy)*blend;
        const {copy,level,dx,dy}=state;
        if (!hit && level<.005) {
          mesh.setMatrixAt(i,plantMatrix(plant));
          mesh.instanceMatrix.needsUpdate=true;
          mesh.boundingSphere=null;
          copy.visible=false;
          active.delete(plant.id);
          continue;
        }
        if (Math.abs(level-strength)>.004 || Math.hypot(dx-targetX,dy-targetY)>.0005) animating=true;
        // Pin the base and bend proportionally to height in world space.
        copy.matrix.copy(plantMatrix(plant));
        copy.matrix.elements[8]+=dx*plant.height;
        copy.matrix.elements[9]+=dy*plant.height;
        copy.matrixWorldNeedsUpdate=true;
        copy.material.opacity=1-.81*level;
        copy.material.alphaTest=mesh.material.alphaTest*copy.material.opacity;
        if (mesh.instanceMatrix.array[i*16+10]>.0001) {
          mesh.setMatrixAt(i,hide);
          mesh.instanceMatrix.needsUpdate=true;
          mesh.boundingSphere=null;
        }
      }
    }
    for (const [id,state] of active) if (!seen.has(id)) {
      state.copy.visible=false;
      active.delete(id);
    }
    return animating;
  }
  function dispose() {
    for (const mesh of pool) mesh.material.dispose();
    pool.length=0;
    active.clear();
  }
  return {react,dispose};
}
