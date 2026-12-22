// Local z-up coordinates. The three shared edges run clockwise around basin 48.
// Moving the bank only changes the end batter, never the sluice sill.
const R=38, H=53, half=Math.sqrt(3)/2;
const ends=[[half,-.5],[half,.5],[0,1],[-half,.5]];
export function damSection(cells,i,offset=0){
  const [dx,dy]=ends[i],r=R+offset/half;
  const bank=i===0?41:i===3?47:null;
  const z=bank===null?H:Math.max(H,38+15*cells[bank].h);
  return [cells[48].x+r*dx,-cells[48].y-r*dy,z];
}

export function createDam({THREE,group,cells}){
  // One fixed allocation. No new lights, material variants or render targets.
  const geo=new THREE.BufferGeometry(),capacity=2400;
  const position=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
  const color=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
  geo.setAttribute('position',position);
  geo.setAttribute('color',color);
  const clay=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.92,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geo,clay);
  mesh.name='Clay dike and lift sluice';
  mesh.visible=false;
  group.add(mesh);
  const pigment=new THREE.Color();
  let n=0,last,mask=0,gate=false;
  function quad(a,b,c,d,hex){
    pigment.setHex(hex);
    if(n+6>capacity)throw new RangeError('Dam vertex budget');
    for(const v of [a,b,c,a,c,d]){
      position.setXYZ(n,...v);
      color.setXYZ(n++,pigment.r,pigment.g,pigment.b);
    }
  }
  function shell(a,b,shades){
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      quad(a[j],b[j],b[k],a[k],shades[j]);
    }
    quad(...a,shades[0]);
    quad(b[3],b[2],b[1],b[0],shades[2]);
  }
  function update(flags){
    const {hints=false,preview=false}=flags;
    const key=[flags.mask,flags.gate,hints,preview,cells[41].h,cells[47].h,cells[48].h].join('/');
    if(last===key)return;
    last=key;mask=flags.mask;gate=flags.gate;n=0;
    for(let i=0;i<3;i++){
      const a=damSection(cells,i),b=damSection(cells,i+1);
      const ux=(b[0]-a[0])/R,uy=(b[1]-a[1])/R;
      const p=(s,t,z)=>[a[0]+s*ux-t*uy,a[1]+s*uy+t*ux,z];
      const plank=(s,t,z,w,d,h,tint)=>{
        const end=x=>[p(x,t-d/2,z-h/2),p(x,t-d/2,z+h/2),p(x,t+d/2,z+h/2),p(x,t+d/2,z-h/2)];
        shell(end(s-w/2),end(s+w/2),[tint,tint,tint,tint]);
      };
      if(!(mask&(1<<i))){
        if(hints){
          // Ivory guide cord between survey stakes, above the high water line.
          for(let j=0;j<4;j++){
            plank(4.75+j*9.5,0,39.6,7.4,5.2,1.6,0x844323);
            plank(4.75+j*9.5,0,41.2,6.5,3.8,1.7,0xffe293);
          }
          for(const s of [1,37]){
            if((s===1&&i>0&&!(mask&(1<<(i-1))))||(s===37&&i<2&&(mask&(1<<(i+1)))))continue;
            const tip=(i===0&&s===1)||(i===2&&s===37);
            plank(s,0,32,tip?4:2.7,tip?4:2.7,25,0x572c20);
            plank(s,0,45,tip?6.3:3.3,tip?6.3:3.3,4,0xe56325);
            if(tip)plank(s,0,47.7,4.8,4.8,1.5,0xffdf83);
          }
        }
        continue;
      }
      // Radial mitres on shared corners. The foot widens towards the basin
      // floor. Omit internal end faces to avoid coincident triangles.
      function profile(s,corner,z){
        function at(t,height){
          if(corner===null)return p(s,t,height);
          const [x,y]=damSection(cells,corner,-t);
          return [x,y,height];
        }
        return [at(-8,6),at(-6,37),at(-3.7,z-2),at(-2.7,z),at(2.7,z),at(3.7,z-2),at(6,37),at(8,6)];
      }
      const tones=[0x794532,0xa65331,0xcd7945,preview?0xffd484:0xe7a25e,0xd98a4b,0xb56538,0x894931];
      function span(f,g){
        for(let j=0;j<7;j++)quad(f[j],g[j],g[j+1],f[j+1],tones[j]);
      }
      function cap(f){
        for(let j=0;j<3;j++)quad(f[j],f[j+1],f[6-j],f[7-j],0x995032);
      }
      const start=profile(0,i,a[2]),finish=profile(R,i+1,b[2]);
      if(i===0||!(mask&(1<<(i-1))))cap(start);
      if(i===2||!(mask&(1<<(i+1))))cap(finish);
      if(i!==1){
        const mid=profile(19,null,H);
        span(start,mid);span(mid,finish);
        for(const s of [7,15,24,32]){
          const z=H+(s<19?a[2]-H:b[2]-H)*Math.abs(s-19)/19;
          plank(s,-.5,z+.16,3.4,1.8,.55,s%2?0xc07840:0xf1bd7c);
        }
        continue;
      }
      const west=profile(10,null,H),east=profile(28,null,H);
      span(start,west);span(east,finish);cap(west);cap(east);
      // Sill, squared posts with two iron collars and projecting oak lintel.
      plank(19,0,20,26,11,6,0x613624);
      for(const s of [9,29]){
        plank(s,0,46,4,8,51,0x663920);
        plank(s,-4.2,48,2.8,1,42,0xae6933);
        for(const z of [49,65])plank(s,0,z,4.6,9.6,2,0x3e3530);
      }
      plank(19,0,70,32,7,4,0x8e5129);
      plank(19,0,72.3,32,7,.8,0xe4ac5d);
      const bottom=gate?44:22;
      for(let k=0;k<5;k++)plank(19,0,bottom+2.7+k*5.4,16.4,3,5.25,k%2?0xaa5425:0xcb7337);
      for(const s of [13,25])plank(s,-1.85,bottom+13.5,2.4,1.2,26,0x673723);
      plank(19,0,(bottom+27+77)/2,2.8,2.8,77-bottom-27,0x473124);
      plank(19,0,77,12,3.6,3.3,0xf7bf52);
    }
    mesh.visible=Boolean(n);
    geo.setDrawRange(0,n);
    if(n){
      position.needsUpdate=color.needsUpdate=true;
      // Fixed conservative bounds cover raised banks and the open gate.
      if(!geo.boundingSphere)geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(cells[48].x,-cells[48].y,52),145);
    }
  }
  const start=new THREE.Vector3(),end=new THREE.Vector3();
  function pick(raycaster){
    const ray=raycaster.ray??raycaster;
    group.updateWorldMatrix(true,false);
    let best=14*14,result=null;
    for(let i=0;i<3;i++){
      const a=damSection(cells,i),b=damSection(cells,i+1);
      const built=mask&(1<<i);
      for(const z of built?(i===1?[39,53,67,76]:[40,53]):[40]){
        start.set(a[0],a[1],z).applyMatrix4(group.matrixWorld);
        end.set(b[0],b[1],z).applyMatrix4(group.matrixWorld);
        const d=ray.distanceSqToSegment(start,end);
        if(d<best){best=d;result=i;}
      }
    }
    return result;
  }
  function dispose(){
    group.remove(mesh);
    geo.dispose();
    clay.dispose();
  }
  return {update,pick,dispose};
}
