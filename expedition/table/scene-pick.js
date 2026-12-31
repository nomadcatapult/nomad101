// Only after a positive hit on an actionable mesh, test depth against visible
// objects in the same scene. Never cast against detached or hidden subtrees.
export function createToolPicker({THREE,root,view,scene,viewport}) {
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  const targets=[],forward=new THREE.Vector3();
  const materialOf=hit=>{
    const m=hit.object.material;
    return Array.isArray(m)?m[hit.face?.materialIndex]:m;
  };
  const blocks=hit=>{
    const material=materialOf(hit);
    return material?.visible && material.opacity>0 && material.depthWrite;
  };
  function aim(x,y){
    const r=viewport.getBoundingClientRect();
    ndc.set(2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height);
    if(Math.abs(ndc.x)>1||Math.abs(ndc.y)>1)return;
    ray.layers.mask=view.layers.mask;
    ray.setFromCamera(ndc,view);
    const cosine=ray.ray.direction.dot(view.getWorldDirection(forward));
    ray.near=view.near/cosine;
    ray.far=view.far/cosine;
    return true;
  }
  function clear(distance,object,grip){
    ray.far=distance-.01;
    let blocked=false;
    scene.traverseVisible(obj=>{
      if(blocked||!obj.isMesh||obj===object||obj===grip||!obj.layers.test(view.layers))return;
      if(ray.intersectObject(obj,false).some(blocks))blocked=true;
    });
    return !blocked;
  }
  function pick(x,y,surface){
    targets.length=0;
    if(surface){
      for(let p=surface;p;p=p.parent)if(!p.visible)return;
      targets.push(surface);
    }else root.traverseVisible(obj=>{if(obj.isMesh && obj.layers.test(view.layers) && obj.userData.action!=null)targets.push(obj)});
    if(!targets.length||!aim(x,y))return;
    const hit=ray.intersectObjects(targets,false).find(h=>{const m=materialOf(h);return m?.visible && m.opacity>0;});
    if(!hit)return;
    let part=hit.object;
    if(!surface)while(part.parent!==root) part=part.parent;
    if(clear(hit.distance,hit.object))return {key:part.name,hit,action:hit.object.userData.action};
  }
  const intersection=new THREE.Vector3();
  pick.onPlane=(x,y,plane,accept,{surface,grip}={})=>{
    if(!aim(x,y))return;
    const stock=surface&&ray.intersectObject(surface,false).find(blocks);
    const position=stock?.point??ray.ray.intersectPlane(plane,intersection);
    if(!position)return;
    const distance=stock?.distance??ray.ray.origin.distanceTo(position);
    if(distance<ray.near||distance>ray.far)return;
    const hit=accept(position);
    if(hit!=null && clear(distance,stock?.object,grip?.(hit)))return hit;
  };
  return pick;
}
