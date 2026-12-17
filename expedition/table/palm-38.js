// Z up, unit height. One indexed batch, including the opaque parts of the palm.
function frondMap(T) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0,0,32,32); // solid swatch for stem and fruit
  for (const side of [-1,1]) {
    for (let i = 0; i < 26; i++) {
      const t = i / 26;
      const x = 50 + t * 429 + (side > 0 ? 4 : 0);
      const h = side * (104 + 9*Math.sin(23*i+side)) * Math.min(1, .26+6*t, (1-t)*5);
      const end = Math.min(507, x + 22 + Math.abs(h)*(.14+.33*t) + 6*Math.sin(i*7));
      c.fillStyle = ['#c6d8ad','#f1fac9','#dae6bc','#fff'][i%4];
      c.beginPath();
      c.moveTo(x,128);
      c.quadraticCurveTo(x+10,128+h*.52,end,128+h);
      c.quadraticCurveTo(x+16,128+h*.46,x+11,128);
      c.fill();
    }
  }
  c.fillStyle = '#fff4b0';
  c.beginPath();
  c.moveTo(0,122); c.lineTo(511,128); c.lineTo(0,134); c.fill();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function createPalm38(T, ghost) {
  const positions = [], colors = [], uv = [], indices = [];
  function point(x,y,z,tint,u=1/32,v=15/16) {
    positions.push(x,y,z);
    colors.push(...new T.Color(tint).toArray());
    uv.push(u,v);
  }
  function strip(start, n, wrap) {
    for (let i=0; i<(wrap?n:n-1); i++) {
      const a=start+i, b=start+(i+1)%n;
      indices.push(a,b,a+n,b,b+n,a+n);
    }
  }
  function ring(x,y,z,r,tint,first,n=7) {
    const start = positions.length/3;
    for (let i=0;i<n;i++) {
      const a=2*Math.PI*i/n;
      point(x+r*Math.cos(a),y+r*Math.sin(a),z,tint);
    }
    if (!first) strip(start-n,n,true);
  }

  const bow = t => .095*t*t - .034*Math.sin(Math.PI*t);
  for (let i=0;i<12;i++) {
    for (const f of [0,.83]) {
      const t=(i+f)/12;
      const r=.014+.009*(1-t)+.019*Math.exp(-16*t);
      ring(bow(t),0,t*.738,r*(f?1.055:1),f?'#c89a62':'#795038',!i&&!f);
    }
  }
  ring(bow(1),0,.74,0,'#82712e',false);
  for (let i=0;i<5;i++) {
    const a=i*2.4;
    for (let j=0;j<=3;j++) {
      const b=Math.PI*j/3;
      ring(.095+.033*Math.cos(a),.033*Math.sin(a),.701+.014*Math.sin(3*a)-.035*Math.cos(b),
        .026*Math.sin(b),i%2?'#bfa133':'#849532',!j,5);
    }
  }
  // Each row bends around the rachis, each rail arches away from the crown.
  for (let i=0;i<17;i++) {
    const a=i*2.39996, c=Math.cos(a), s=Math.sin(a);
    const tier=Math.floor(i/7);
    const length=[.354,.322,.19][tier]*(1+.09*Math.sin(13*i));
    const lift=[.32,.52,.57][tier]+.048*Math.sin(i*4);
    const fall=[.52,.51,.318][tier];
    const green=['#396738','#4c8436','#85aa36'][tier];
    for (let j=0;j<=6;j++) {
      const t=j/6, d=length*t;
      const start=positions.length/3;
      for (const side of [-1,0,1]) {
        const w=side*.06*Math.min(1,.16+t*4,2.55*(1-t)+.18);
        point(.095+c*d-s*w,s*d+c*w,.735+lift*t-fall*t*t-Math.abs(w)*.61+w*.31*Math.sin(a),
          side?green:['#588539','#7fa437','#a9c449'][tier],.067+.933*t,.5+side*.5);
      }
      if (j) strip(start-3,3,false);
    }
  }
  const geometry=new T.BufferGeometry();
  for (const [name,array,size] of [['position',positions,3],['color',colors,3],['uv',uv,2]]) {
    geometry.setAttribute(name,new T.Float32BufferAttribute(array,size));
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const h=geometry.boundingBox.max.z;
  geometry.scale(1/h,1/h,1/h);
  const map=frondMap(T);
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map,alphaTest:.36});
  const preview=ghost.clone();
  preview.map=map;
  preview.alphaTest=.17;
  return {geometry,material,preview,dispose(){
    map.dispose(); material.dispose(); preview.dispose();
  }};
}
