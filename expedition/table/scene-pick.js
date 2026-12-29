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
  return (x,y,surface)=>{
    targets.length=0;
    // The narrow approach band is on the paper itself. It must pass the
    // same depth test as the projecting lip before a touch can use it.
    if(surface){
      for(let p=surface;p;p=p.parent)if(!p.visible)return;
      targets.push(surface);
    }else root.traverseVisible(obj=>{if(obj.isMesh && obj.layers.test(view.layers) && obj.userData.action!=null)targets.push(obj)});
    if(!targets.length)return;
    const r=viewport.getBoundingClientRect();
    ndc.set(2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height);
    if(Math.abs(ndc.x)>1||Math.abs(ndc.y)>1)return;
    ray.layers.mask=view.layers.mask;
    ray.setFromCamera(ndc,view);
    const cosine=ray.ray.direction.dot(view.getWorldDirection(forward));
    ray.near=view.near/cosine;
    ray.far=view.far/cosine;
    const hit=ray.intersectObjects(targets,false).find(h=>{const m=materialOf(h);return m?.visible && m.opacity>0;});
    if(!hit)return;
    let part=hit.object;
    if(!surface)while(part.parent!==root) part=part.parent;
    ray.far=hit.distance-.01;
    let blocked=false;
    scene.traverseVisible(obj=>{
      if(blocked||!obj.isMesh||obj===hit.object||!obj.layers.test(view.layers))return;
      if(ray.intersectObject(obj,false).some(blocks))blocked=true;
    });
    if(!blocked)return {key:part.name,hit,action:hit.object.userData.action};
  };
}
