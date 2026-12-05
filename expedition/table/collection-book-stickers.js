// All paper coordinates are in millimetres. Local X follows the top edge,
// local Y points from the page seam towards the free end of the slip.
let fibreTile;
function paperFibres() {
  if (fibreTile) return fibreTile;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const ctx = tile.getContext('2d');
  const grain = ctx.createImageData(tile.width,tile.height);
  let seed = 1873;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i=0; i<grain.data.length; i+=4) {
    const sample = random() + random() - 1;
    const value = sample > 0 ? 255 : 30;
    grain.data[i] = grain.data[i+1] = grain.data[i+2] = value;
    grain.data[i+3] = Math.abs(sample) * 36;
  }
  ctx.putImageData(grain,0,0);
  ctx.lineCap = 'round';
  for (let i=0; i<600; i++) {
    const x = random()*tile.width, y = random()*tile.height;
    const angle = (random()-.5)*2.8, length = 1+random()*4;
    ctx.strokeStyle = i%3 ? 'rgba(255,248,222,.10)' : 'rgba(71,57,38,.09)';
    ctx.lineWidth = .35 + random()*.5;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(x+length*Math.cos(angle), y+length*Math.sin(angle));
    ctx.stroke();
  }
  fibreTile = tile;
  return tile;
}

// A single material and draw range include the face, its fine bevel, the cut
// stock and the back. Edge UVs sample an unprinted margin of the same sheet.
function cutSheet(THREE, width, reach, inset, reliefAt) {
  const positions=[], uv=[], colors=[], indices=[];
  const half=width/2, length=reach+inset, mid=(reach-inset)/2;
  function vertex(x,y,z,shade,front) {
    positions.push(x,y,z+reliefAt(x,y));
    colors.push(shade,shade,shade);
    uv.push(front ? (x+half)/width : .018, (y+inset)/length);
    return positions.length/3-1;
  }
  function rim(trim,z,shade,front) {
    const x=half-trim, low=-inset+trim, high=reach-trim;
    const r=.38-trim;
    const outline=[[-x+r,low],[-x/2,low],[0,low],[x/2,low],[x-r,low],[x-.28*r,low+.28*r],[x,low+r],
      [x,high-r],[x-.28*r,high-.28*r],[x-r,high],[x/2,high],[0,high],[-x/2,high],[-x+r,high],
      [-x+.28*r,high-.28*r],[-x,high-r],[-x,low+r],[-x+.28*r,low+.28*r]];
    return outline.map(([u,v])=>vertex(u,v,z,shade,front));
  }
  const front=rim(.11,0,1,true);
  const shoulder=rim(0,-.075,1.075,false);
  const body=rim(0,-.25,.84,false);
  const back=rim(.055,-.31,.77,false);
  const faceCenter=vertex(0,mid,0,1,true), backCenter=vertex(0,mid,-.31,.77,false);
  for (let i=0;i<front.length;i++) {
    const j=(i+1)%front.length;
    indices.push(faceCenter,front[i],front[j],backCenter,back[j],back[i]);
    for (const [upper,lower] of [[front,shoulder],[shoulder,body],[body,back]]) {
      indices.push(upper[i],lower[i],lower[j], upper[i],lower[j],upper[j]);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.addGroup(0,indices.length,0);
  g.computeVertexNormals();
  return g;
}

// The tape consists of one thin matte surface. It follows the actual leaf and
// the step onto the dyed stock; its two torn cuts vary by fractions of a mm.
function tapeGeometry(THREE, glue, inset, tapeAt) {
  const positions=[], colors=[], uvs=[], indices=[];
  const across=[0,.035,.18,.34,.51,.67,.83,.965,1];
  const depths=[-glue.inset,-glue.inset+.38,-inset-.46,-inset-.12,-inset,
    -inset+.16,glue.reach-.18,glue.reach];
  const shade=new THREE.Color();
  for (const [row,d] of depths.entries()) {
    for (const [col,u] of across.entries()) {
      const x=glue.across+(u-.5)*glue.width;
      const nick=.14*Math.sin(17.9*u)+.09*Math.sin(48*u+.8);
      const y=d+(row===0 ? nick : row===depths.length-1 ? -.72*nick : 0);
      positions.push(x,y,tapeAt(x,y));
      uvs.push(u,(y+glue.inset)/(glue.reach+glue.inset));
      const foot=row===0, tip=row===depths.length-1;
      const edge=col===0||col===across.length-1;
      const seam=row===3;
      // The cut on the leaf shows a little compacted fibre. The other edges
      // stay near the colour of the linen, so the strip has no drawn outline.
      shade.set(foot ? '#a58c65' : tip ? '#dfcfaa' : seam ? '#a18a64' : edge ? '#c1ab81' : '#c6b187');
      shade.multiplyScalar(.99+.012*Math.sin(25*u+row*.8));
      const alpha=foot ? .65 : tip ? .55 : seam ? .68 : edge ? .54 : .64+.025*Math.sin(col*1.9+row);
      colors.push(shade.r,shade.g,shade.b,alpha);
      if (row+1===depths.length||col+1===across.length) continue;
      const a=row*across.length+col, b=a+1, c=a+across.length, e=c+1;
      indices.push(a,b,e,a,e,c);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function makeSticker(THREE,spec,paper,surfaceHeight) {
  const layout=globalThis.NomadCollectionBookLayout;
  const symbol=new Path2D(layout.tabIconPaths[spec.id]);
  const side=spec.edge==='right';
  const root=new THREE.Group(), layer=new THREE.Group();
  root.name='paper-index-'+spec.id;
  root.userData.bookCategory=spec.id;
  root.position.set(spec.x-layout.pivots[spec.side],-spec.y,0);
  root.add(layer);
  layer.rotation.z=side ? -Math.PI/2 : 0;

  const canvas=document.createElement('canvas');
  canvas.width=384;
  canvas.height=288;
  const ctx=canvas.getContext('2d',{alpha:false});
  const fibres=ctx.createPattern(paperFibres(),'repeat');
  const texture=new THREE.CanvasTexture(canvas);
  texture.name='Category symbol printed on paper: '+spec.id;
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const stock=new THREE.MeshStandardMaterial({
    name:'Dyed index paper and ink', map:texture, roughness:.98, vertexColors:true,
  });
  const tapeStock=new THREE.MeshStandardMaterial({
    name:'Matte paper tape', roughness:1, vertexColors:true, transparent:true,
    map:paper.map || null, normalMap:paper.normalMap || null, normalScale:new THREE.Vector2(.12,.12),
    depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
  });
  const sheet=new THREE.Mesh(new THREE.BufferGeometry(),[stock]);
  sheet.name='Printed index slip';
  sheet.castShadow=sheet.receiveShadow=true;
  const tape=new THREE.Mesh(new THREE.BufferGeometry(),tapeStock);
  tape.name='Translucent adhesive strip';
  tape.renderOrder=2;
  layer.add(sheet,tape);
  function marker(name) {
    const node=new THREE.Object3D();
    node.name=name;
    layer.add(node);
    return node;
  }
  const inkMark=marker('sticker-ink-center');
  const tipMark=marker('sticker-tip');
  const glueMark=marker('sticker-glue-center');
  function leafAt(x,y,fraction=1) {
    const stockX=side ? y : x, stockY=side ? -x : y;
    return surfaceHeight(root.position.x+layer.position.x+stockX,root.position.y+layer.position.y+stockY,fraction);
  }
  function replaceGeometry(mesh,geometry) {
    mesh.geometry.dispose();
    mesh.geometry=geometry;
  }
  function print(p) {
    ctx.setTransform(1,0,0,1,0,0);
    ctx.fillStyle=p.color;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    if (paper.map?.image) {
      ctx.save();
      ctx.globalCompositeOperation='multiply';
      ctx.globalAlpha=.16;
      ctx.drawImage(paper.map.image,0,0,canvas.width,canvas.height);
      ctx.restore();
    }
    ctx.fillStyle=fibres;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    const icon=p.icon;
    ctx.setTransform(canvas.width/p.width,0,0,canvas.height/(p.reach+p.inset),0,0);
    ctx.translate(icon.x,icon.y);
    ctx.scale(icon.size/24,icon.size/24);
    ctx.fillStyle=icon.color;
    ctx.fill(symbol,'evenodd');
    texture.needsUpdate=true;
  }

  let lastPrint,lastPlacement,lastTape;
  root.userData.setStickerState=({active=false,label='',language='ru',compact=false,...options}={})=>{
    const p=layout.stickerProfile(spec,active,{...options,label,language,compact});
    const {icon}=p;
    const printKey=JSON.stringify([p.color,p.width,p.reach,p.inset,icon.x,icon.y,icon.size,icon.color]);
    const placementKey=JSON.stringify([p.width,p.reach,p.inset,p.paperFraction,p.faceZ,p.across,p.inkDepth,p.glue]);
    root.userData.sticker={active,label,sourceLabel:label,language,compact,icon};
    if (lastPrint===printKey && lastPlacement===placementKey) return false;
    if (lastPlacement!==placementKey) {
      const across=p.across||0;
      layer.position.set(side?0:across,side?across:0,0);
      const seamHeight=leafAt(0,-p.inset,p.paperFraction);
      const reliefAt=(x,y)=>leafAt(x,y,p.paperFraction)-seamHeight;
      const faceAt=(x,y)=>p.faceZ+reliefAt(x,y);
      replaceGeometry(sheet,cutSheet(THREE,p.width,p.reach,p.inset,reliefAt));
      layer.name=active?'sticker-active':'sticker-inactive';
      sheet.position.z=p.faceZ;
      inkMark.position.set(0,p.inkDepth,faceAt(0,p.inkDepth));
      tipMark.position.set(0,p.reach,faceAt(0,p.reach));
      tape.visible=Boolean(p.glue);
      if (p.glue) {
        const glue={...p.glue,across:side ? -p.glue.across : p.glue.across};
        // Follow the page up to the actual cut and the fitted slip past it.
        const tapeAt=(x,y)=>{
          const t=Math.max(0,Math.min(1,(y+p.inset+.36)/.36));
          const pageZ=leafAt(x,y);
          return pageZ+(faceAt(x,y)-pageZ)*t+.04;
        };
        if (lastTape!==placementKey) {
          replaceGeometry(tape,tapeGeometry(THREE,glue,p.inset,tapeAt));
          lastTape=placementKey;
        }
        const middle=(glue.reach-glue.inset)/2;
        glueMark.position.set(glue.across,middle,tapeAt(glue.across,middle));
      } else glueMark.position.set(0,-p.inset,p.faceZ);
      lastPlacement=placementKey;
    }
    if (lastPrint!==printKey) {
      print(p);
      lastPrint=printKey;
    }
    return true;
  };
  root.userData.disposeSticker=()=>{
    sheet.geometry.dispose();
    tape.geometry.dispose();
    stock.dispose();
    tapeStock.dispose();
    texture.dispose();
  };
  root.userData.setStickerState();
  return root;
}
