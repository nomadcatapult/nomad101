import {sampleGround} from './terrain-surface-grid.js?v=116c';

// Stitches are centred on the last editable vertices. Never extend picking
// into the translucent watercolor wash, even where its surface is invisible.
export function boundarySamples(grid,water){
  const result=[],a=grid.min,b=a+(grid.size-1)*grid.step;
  const xy=(side,u,d)=>[[a+u,a+d],[b-d,a+u],[b-u,b-d],[a+d,b-u]][side];
  function stitch(side,u,length,width,corner){
    const [x,y]=xy(side,u,0),[x1,y1]=xy(side,u+length,0);
    result.push({x,y,x1,y1,width,corner,
      z:Math.max(sampleGround(grid,x,y).groundZ,water.at(x,y)??0),
      z1:Math.max(sampleGround(grid,x1,y1).groundZ,water.at(x1,y1)??0)});
  }
  for(let side=0;side<4;side++){
    stitch(side,0,10,6.3,true);
    for(let j=1;j<32;j++){
      const u=j*20,w=5.9+Math.sin(11*j+side);
      stitch(side,u-w,w,3.1,false);
      stitch(side,u,w,3.1,false);
    }
    stitch(side,b-a-10,10,6.3,true);
  }
  return result;
}

export function createBoundary(THREE,group,grid,water){
  const geo=new THREE.BufferGeometry(),n=256*12;
  const pos=new THREE.BufferAttribute(new Float32Array(n*3),3);
  const col=new THREE.BufferAttribute(new Uint8Array(n*4),4,true);
  geo.setAttribute('position',pos);geo.setAttribute('color',col);
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,
    depthWrite:false,forceSinglePass:true});
  const mesh=new THREE.Mesh(geo,mat);mesh.renderOrder=4;mesh.frustumCulled=false;
  mesh.name='Landscape • editable boundary';group.add(mesh);
  const dark=new THREE.Color(0x594633),light=new THREE.Color(0xffefb5),cap=new THREE.Color(0xbe682d);
  let prev=[];
  function refresh(){
    const rows=boundarySamples(grid,water);
    if(prev.length&&rows.every((r,i)=>r.z===prev[i].z&&r.z1===prev[i].z1))return;
    let n=0;
    function pass(shadow){
      for(const {x,y,x1,y1,z,z1,width,corner} of rows){
        const d=(width+(shadow?1.6:0))/2,dx=Math.sign(y1-y)*d,dy=Math.sign(x-x1)*d;
        const c=shadow?dark:corner?cap:light;
        function vertex(a,b,h,s){
          if(!prev.length)col.setXYZW(n,c.r,c.g,c.b,corner?.98:shadow?.64:.91);
          pos.setXYZ(n++,a+s*dx,-b-s*dy,h+(shadow?.88:1.04));
        }
        vertex(x,y,z,-1);vertex(x,y,z,1);vertex(x1,y1,z1,1);
        vertex(x,y,z,-1);vertex(x1,y1,z1,1);vertex(x1,y1,z1,-1);
      }
    }
    pass(true);pass(false);pos.needsUpdate=true;prev=rows;
  }
  refresh();
  return {refresh,dispose(){mesh.removeFromParent();geo.dispose();mat.dispose();}};
}
