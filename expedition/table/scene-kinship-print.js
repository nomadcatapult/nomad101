const copy={
  ru:['Древо родства','в коллекции','Семейство','Род','Вид','вида'],
  en:['Family tree','in the collection','Family','Genus','Species','species'],
  es:['Árbol de parentesco','en la colección','Familia','Género','Especie','especies'],
  id:['Pohon kekerabatan','dalam koleksi','Famili','Genus','Spesies','spesies'],
};
function surface({width,height},density){
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(width*density);canvas.height=Math.round(height*density);
  const c=canvas.getContext('2d');
  c.scale(canvas.width/width,canvas.height/height);
  c.imageSmoothingQuality='high';
  return c;
}
function box(c,x,y,w,h,r,fill,stroke){
  c.beginPath();c.roundRect(x,y,w,h,r);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.strokeStyle=stroke;c.stroke();}
}
function line(c,value,x,y,width,font,size,color){
  do{c.font=font.replace('@',String(size--));}while(c.measureText(value).width>width&&size>7);
  c.fillStyle=color;c.fillText(value,x,y);
}
function linen(layout,terms,density){
  const {cloth,cards,threads}=layout,w=cloth.width,h=cloth.height;
  const c=surface(cloth,density);
  c.fillStyle='#e5e2ce';c.fillRect(0,0,w,h);
  c.lineWidth=1.25;
  box(c,9,9,w-18,h-18,7,null,'#766f565c');
  const text='#314d40',font='600 @px NomadCardHeading, Georgia, serif';
  line(c,terms[0],34,52,248,font,31,text);
  c.textAlign='center';
  line(c,cards[0].path.orderLabel||cards[0].path.order,w/2,41,280,'@px Georgia, serif',21,text);
  c.textAlign='right';
  line(c,threads.length/2+' '+terms[5]+' '+terms[1],w-34,48,277,'italic @px Georgia, serif',21,text);
  return c.canvas;
}
function contact(dim){
  const c=surface({width:dim.width+26,height:dim.height+26},.7);
  c.shadowColor='#37210d83';c.shadowBlur=4;c.shadowOffsetY=1.8;c.shadowOffsetX=1;
  box(c,13,13,dim.width,dim.height,7,'#3920086b');
  return c.canvas;
}
function alternatives(names={},exclude){
  return [...new Set([names.ru,names.en,names.id,names.es])].filter(s=>s&&!exclude.includes(s)).slice(0,2);
}
function rankLabel(card,lang,terms,plate,stock,density){
  const {rank,path,width:w,height:h}=card;
  const family=rank==='family';
  const c=surface(card,density);
  c.fillStyle='#f6efdd';c.fillRect(0,0,w,h);
  if(stock){c.globalAlpha=.5;c.drawImage(stock,0,0,w,h);c.globalAlpha=1;}
  c.lineWidth=.65;
  box(c,5,5,w-10,h-10,6,null,'#6d513b8a');
  box(c,11,11,w-22,22,2,family?'#24534a':'#4b5c3c');
  line(c,terms[family?2:3].toUpperCase(),17,27,w-32,'700 @px system-ui, sans-serif',14,'#fffbec');
  c.save();box(c,11,39,96,110,4,'#f2e2bf');c.clip();
  if(plate){
    // The three palm plates have a leaf detail on the right. The family
    // swatch uses a crown, to avoid suggesting a single universal leaf form.
    const [x,y,w,h]=family?[0,0,.56,.585]:
      path.genus==='Cocos'?[.666,.025,.332,.35]:
      path.genus==='Wodyetia'?[.594,.044,.405,.415]:[.565,0,.435,.49];
    const art=globalThis.NomadCardPrint.cardArtBounds;
    const iw=plate.width*art.width,ih=plate.height*art.height;
    const scale=Math.max(96/(iw*w),110/(ih*h));
    const dw=iw*w*scale,dh=ih*h*scale;
    c.drawImage(plate,plate.width*art.x+x*iw,plate.height*art.y+y*ih,w*iw,h*ih,
      11+(96-dw)/2,39+(110-dh)/2,dw,dh);
  }else unavailable(c,lang,11,39,96,110);
  c.restore();box(c,11,39,96,110,4,null,'#5b47387d');
  const latin=path[rank],names=path[rank+'Names'];
  const title=names?.[lang]||latin;
  const extra=alternatives(names,[latin,title]);
  const note=family?null:path.genusNote;
  let y=(note?75:89)-(title===latin?0:14)-extra.length*7;
  line(c,title,116,y,w-129,'600 @px NomadCardHeading, Georgia, serif',25,'#302b25');
  if(title!==latin)line(c,latin,116,y+=24,w-129,'italic @px Georgia, serif',19,'#4b443a');
  if(extra.length){
    c.fillStyle='#89694361';c.fillRect(116,y+11,w-129,.8);y+=14;
    for(const label of extra)line(c,label,116,y+=18,w-129,'@px system-ui, sans-serif',13,'#514735');
  }
  if(note){
    line(c,note,116,121,w-129,'500 @px system-ui, sans-serif',13,'#344d3c');
    if(path.moreLabel){
      c.setLineDash([3,3]);c.strokeStyle='#4b5c3c';c.lineWidth=1.6;
      c.beginPath();c.moveTo(116,138);c.lineTo(136,138);c.stroke();
      line(c,path.moreLabel,141,143,w-154,'@px system-ui, sans-serif',13,'#344d3c');
    }
  }
  return c.canvas;
}

function unavailable(c,lang,x,y,w,h){
  const words={ru:'Нет изображения',en:'No image',es:'Sin imagen',id:'Tanpa gambar'};
  c.save();c.textAlign='center';
  box(c,x,y,w,h,3,'#e1d5bc');
  line(c,words[lang]||words.ru,x+w/2,y+h*.54,w*.86,'italic @px Georgia, serif',w*.105,'#554e41');
  c.restore();
}

// Validate the shared print once per species. Its art rectangle is also
// the source for every related crop, so they cannot race a second JPEG.
async function cover(print,path,terms,lang,density,signal){
  const options={title:path.title,latin:path.species,category:'resource',categoryLabel:terms[4],
    nameLines:alternatives(path.names,[path.title,path.species]),level:path.level,printScale:density/5,signal};
  try{
    if(!path.image)throw new Error('Missing thumbnail');
    const plate=await print.render({...options,illustration:path.image,
      alternateArtwork:path.alternateArtwork,requireArtwork:true});
    return {plate,face:plate};
  }catch(error){
    signal.throwIfAborted();
    // Two failed artwork requests must not disable the other branches.
    const face=await print.render(options);
    const c=face.getContext('2d'),r=print.cardArtBounds;
    c.save();c.resetTransform();
    unavailable(c,lang,r.x*face.width,r.y*face.height,r.width*face.width,r.height*face.height);
    c.restore();
    return {face};
  }
}

export async function kinshipPrints(T,layout,lang,mobile,signal){
  const print=globalThis.NomadCardPrint,terms=copy[lang]||copy.ru;
  const density=mobile?1.6:2.5;
  const species=layout.cards.filter(c=>c.rank==='species');
  const [stock,prints]=await Promise.all([print.loadStudioStock(),
    Promise.all(species.map(c=>cover(print,c.path,terms,lang,density,signal)))]);
  signal.throwIfAborted();
  function map(canvas){
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=4;
    return texture;
  }
  return {
    linen:map(linen(layout,terms,mobile?1:1.5)),
    contacts:[map(contact(layout.cards[0])),map(contact(species[0]))],
    faces:layout.cards.map(c=>{
      const item=prints[species.findIndex(s=>s.path===c.path)];
      return map(c.rank==='species'?item.face:rankLabel(c,lang,terms,item.plate,stock,density));
    })
  };
}
