// Compare decoded sRGB bytes with mip zero, never with lit or blended screen pixels.
// Four opaque, warm landmarks on the current 2400x1069 atlas distinguish R/B swaps.
const landmarks=[[201,219],[803,250],[1143,501],[1710,164]];

export function wrongMapChannels(reference,actual){
  let suspect=0;
  for(let p=0;p<16;p+=4){
    if(reference[p+3]!==255||actual[p+3]!==255)continue;
    if(Math.max(...[0,1,2].map(i=>Math.abs(reference[p+i]-actual[p+i])))>24)suspect++;
  }
  return suspect>=3;
}

function context(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently:true});
  if(!ctx)throw Error('Map colour reference unavailable');
  return ctx;
}

async function compare(device,target,image,flipY){
  const ref=context(4,1);
  const buffer=device.createBuffer({label:'Map print samples',size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  try{
    const encoder=device.createCommandEncoder();
    landmarks.forEach(([x,y],i)=>{
      ref.drawImage(image,x,y,1,1,i,0,1,1);
      encoder.copyTextureToBuffer({texture:target,origin:[x,flipY?target.height-1-y:y,0]},
        {buffer,offset:i*4},[1,1,1]);
    });
    device.queue.submit([encoder.finish()]);
    const rgba=ref.getImageData(0,0,4,1).data;
    await buffer.mapAsync(GPUMapMode.READ);
    return wrongMapChannels(rgba,new Uint8Array(buffer.getMappedRange()));
  }finally{buffer.destroy();}
}

// No replacement texture or persistent CPU atlas. Preserve alpha, orientation,
// texture identity, sampler and the original mip chain.
export function writeMapRows(backend,texture,target){
  const {width,height}=target,strip=64,ctx=context(width,strip);
  try{
    for(let y=0;y<height;y+=strip){
      const count=Math.min(strip,height-y);
      ctx.setTransform(1,0,0,texture.flipY?-1:1,0,texture.flipY?count:0);
      ctx.clearRect(0,0,width,count);
      ctx.drawImage(texture.image,0,texture.flipY?height-y-count:y,width,count,0,0,width,count);
      const {data}=ctx.getImageData(0,0,width,count);
      backend.device.queue.writeTexture({texture:target,origin:[0,y,0]},data,{bytesPerRow:width*4},[width,count,1]);
    }
    if(target.mipLevelCount>1)backend.generateMipmaps(texture);
  }finally{ctx.canvas.width=ctx.canvas.height=1;}
}

export function createMapColorGuard(renderer,invalidate){
  const backend=renderer.backend;
  if(!backend?.isWebGPUBackend)return;
  const device=backend.device,live=new Set(),fixed=new WeakSet();
  let stopped=false,checked=false,repair=false;
  function mark(kind){
    if(window.NomadSceneFPS?.graphicsEvent)window.NomadSceneFPS.graphicsEvent(kind);
    else window.NomadDiagnostics?.mark?.(kind);
  }
  function patch(texture){
    const target=backend.get(texture).texture;
    if(!target||fixed.has(target)||!['rgba8unorm','rgba8unorm-srgb'].includes(target.format))return;
    fixed.add(target);
    writeMapRows(backend,texture,target);
    return true;
  }
  async function uploaded(texture,primary){
    try{
      if(stopped||!live.has(texture))return;
      if(repair){if(patch(texture))invalidate();return;}
      if(!primary||checked)return;
      const target=backend.get(texture).texture,image=texture.image;
      if(!target||!['rgba8unorm','rgba8unorm-srgb'].includes(target.format)||
          target.width!==2400||target.height!==1069||image.naturalWidth!==2400||image.naturalHeight!==1069)return;
      checked=true;
      const wrong=await compare(device,target,image,texture.flipY);
      if(stopped||!live.has(texture)||backend.device!==device||backend.get(texture).texture!==target)return;
      if(!wrong){mark('map-checked');return;}
      repair=true;
      for(const current of live)patch(current);
      mark('map-repaired');invalidate();
    }catch{if(!stopped)mark('map-check-failed');}
  }
  function watch(texture,primary=false){
    if(stopped)return;
    live.add(texture);
    texture.addEventListener('dispose',()=>live.delete(texture));
    texture.onUpdate=()=>queueMicrotask(()=>uploaded(texture,primary));
  }
  function stop(){stopped=true;live.clear();}
  return {watch,stop};
}
