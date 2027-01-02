export function makeWoodBoard(THREE, rect, invalidate=()=>{}) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 512;
  const height = canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, '#b18758');
  base.addColorStop(.52, '#bb9266');
  base.addColorStop(1, '#a77a50');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  let seed = 139;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 200; i++) {
    const y = noise() * height;
    const shift = (noise() - .5) * 24;
    const start = noise() < .72 ? -6 : noise() * width * .88;
    const travel = width * (.22 + noise() * .8);
    ctx.strokeStyle = i % 3 ? 'rgba(80,52,36,.17)' : 'rgba(247,219,176,.24)';
    ctx.lineWidth = .28 + noise() * .7;
    ctx.beginPath();
    ctx.moveTo(start, y);
    ctx.bezierCurveTo(start + travel * .37, y + shift, start + travel * .68, y - shift * .3,
      start + travel, y + shift * .2);
    ctx.stroke();
  }
  const grain = new THREE.CanvasTexture(canvas);
  grain.colorSpace = THREE.SRGBColorSpace;
  grain.anisotropy = 4;
  grain.wrapS = grain.wrapT = THREE.MirroredRepeatWrapping;
  const reference = rect.stockSize ?? rect;
  const edge = new THREE.MeshStandardMaterial({color: 0xa27954, roughness: .86});
  const end = new THREE.MeshStandardMaterial({color: 0x8b6042, roughness: .86});
  const top = new THREE.MeshStandardMaterial({map: grain, roughness: .77});
  const depth = rect.thickness ?? rect.elevation - .1;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(rect.width, rect.height, depth), [end, end, edge, edge, top, end]);
  const original=mesh.material;
  const uv=mesh.geometry.attributes.uv;
  const baseUV=uv.array.slice();
  let current,requested,finish,revision=0,dead=false;
  function discard(material){
    if(!material)return;
    for(const key of ['map','normalMap','roughnessMap'])material[key]?.dispose();
    material.dispose();
  }
  // Keep full resolution maps only for the current finish. Changing stock
  // mid-download must never paint a stale material over the new selection.
  async function request(id){
    requested=id;
    const loadRevision=++revision;
    if(!id){
      mesh.material=original;
      discard(finish);finish=null;
      uv.array.set(baseUV);uv.needsUpdate=true;
      invalidate();return;
    }
    const loader=new THREE.TextureLoader();
    const files=await Promise.allSettled(['albedo','normal','roughness'].map(key=>
      loader.loadAsync(new URL('./materials/'+id+'/'+key+'.webp',import.meta.url).href)));
    if(dead||loadRevision!==revision||files.some(file=>file.status==='rejected')){
      for(const file of files)file.value?.dispose();
      if(!dead&&loadRevision===revision)console.warn('Surface texture unavailable',id);
      return;
    }
    const [map,normalMap,roughnessMap]=files.map(({value})=>{
      value.wrapS=value.wrapT=THREE.RepeatWrapping;
      value.anisotropy=4;
      return value;
    });
    map.colorSpace=THREE.SRGBColorSpace;
    const metal=id==='steel'||id==='brass';
    discard(finish);
    finish=new THREE.MeshStandardMaterial({map,normalMap,roughnessMap,roughness:1,metalness:metal?.78:0});
    finish.normalScale.setScalar(.65);
    mesh.material=finish;
    fit(current);invalidate();
  }
  function fit({width,height,thickness,grainX=0,grainY=0}){
    // Six faces share one texture triplet. Preserve grain scale on cuts.
    const tile=840;
    for(let i=0;i<uv.count;i++){
      const side=i<8,cap=i>=16;
      const u=(baseUV[i*2]-.5)*(side?height:width)+(side?grainY:grainX);
      const v=cap?(baseUV[i*2+1]-.5)*height-grainY:baseUV[i*2+1]*thickness;
      uv.setXY(i,.5+u/tile,.5+v/tile);
    }
    uv.needsUpdate=true;
  }
  function set(next) {
    const thickness=next.thickness??next.elevation-.1;
    current={...next,thickness};
    if(next.material!==requested)request(next.material);
    if(finish)fit(current);
    mesh.scale.set(next.width/rect.width,next.height/rect.height,thickness/depth);
    grain.repeat.set(next.width/reference.width,next.height/reference.height);
    grain.offset.set((reference.width/2+(next.grainX??0)-next.width/2)/reference.width,
      (reference.height/2-(next.grainY??0)-next.height/2)/reference.height);
    mesh.position.set(next.x+next.width/2,-next.y-next.height/2,next.elevation-thickness/2);
    mesh.rotation.z = -(next.angle ?? 0)*Math.PI/180;
  }
  set(rect);
  mesh.castShadow = mesh.receiveShadow = true;
  return {mesh,set,dispose() { dead=true;discard(finish);grain.dispose(); edge.dispose(); end.dispose(); top.dispose(); mesh.geometry.dispose(); }};
}
