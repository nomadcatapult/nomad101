// Estimated texture storage only. Excludes renderbuffers, swap chains, geometry,
// driver alignment, decode buffers and CPU canvases. No synchronous GPU queries.
const glFormats = new Map([
  [0x1908,'rgba8unorm'], [0x8058,'rgba8unorm'], [0x8c43,'rgba8unorm-srgb'],
  [0x8229,'r8unorm'], [0x822b,'rg8unorm'], [0x881a,'rgba16float'],
  [0x8814,'rgba32float'], [0x822d,'r16float'], [0x822e,'r32float'],
  [0x822f,'rg16float'], [0x8230,'rg32float'], [0x81a5,'depth16unorm'],
  [0x81a6,'depth24plus'], [0x88f0,'depth24plus-stencil8'], [0x8cac,'depth32float'],
]);
const sizes = {
  r8unorm:1, rg8unorm:2, r16float:2, depth16unorm:2,
  rgba8unorm:4, 'rgba8unorm-srgb':4, bgra8unorm:4, 'bgra8unorm-srgb':4,
  rg16float:4, r32float:4, depth24plus:4, 'depth24plus-stencil8':4, depth32float:4,
  rgba16float:8, rg32float:8, 'depth32float-stencil8':8, rgba32float:16,
};

function texels(w,h,levels,d,volume) {
  let total = 0;
  for (let i=0; i<levels; i++) {
    total += w*h*d;
    w = Math.max(1,w>>1);
    h = Math.max(1,h>>1);
    if (volume) d = Math.max(1,d>>1);
  }
  return total;
}

export function createTextureBudget({renderer,gpu,mobile,limitBytes=(mobile ? 64 : 160)*1048576}) {
  const signal = {backend:gpu?'webgpu':'webgl2',limitBytes,bytes:0,peakBytes:0,
    formats:{},pressure:'normal',unknownBytes:0,tracked:true};
  const undo = [];
  let records = new WeakMap();
  const bound = new Map();
  let unit = 0;
  function release(record) {
    if (!record?.bytes) return;
    const {bytes,format} = record;
    signal.bytes -= bytes;
    if (!sizes[format]) signal.unknownBytes -= bytes;
    signal.formats[format] -= bytes;
    if (!signal.formats[format]) delete signal.formats[format];
    record.bytes = 0;
  }
  function allocate(record,format,w,h,levels,d=1,volume=false,samples=1) {
    if (!record || !w || !h) return;
    release(record);
    const bytes = texels(w,h,levels,d,volume)*samples*(sizes[format] || 4);
    Object.assign(record,{bytes,format,w,h,d,volume});
    signal.bytes += bytes;
    if (!sizes[format]) signal.unknownBytes += bytes;
    signal.formats[format] = (signal.formats[format] || 0)+bytes;
    signal.peakBytes = Math.max(signal.bytes,signal.peakBytes);
  }
  function hook(object,key,wrap) {
    const descriptor = Object.getOwnPropertyDescriptor(object,key);
    const wrapped = wrap(object[key]);
    object[key] = wrapped;
    undo.push(() => {
      if (object[key] !== wrapped) return;
      if (descriptor) Object.defineProperty(object,key,descriptor);
      else delete object[key];
    });
  }
  function observeGL(gl) {
    // Store only numeric allocation records in texture slots. Keep the hot
    // bind / active paths free of variadic argument and string allocations.
    hook(gl,'activeTexture',original => function(value) {
      original.call(this,value);
      unit = (value-0x84c0)*65536;
    });
    hook(gl,'bindTexture',original => function(target,texture) {
      original.call(this,target,texture);
      let record = records.get(texture);
      if (texture && !record) records.set(texture,record={});
      bound.set(unit+target,record);
    });
    hook(gl,'deleteTexture',original => function(texture) {
      original.call(this,texture);
      release(records.get(texture));
      records.delete(texture);
    });
    function storage(target,levels,format,w,h,d,mutable=false) {
      if (target>=0x8515 && target<=0x851a) target=0x8513;
      const record = bound.get(unit+target);
      if (!record) return;
      record.mutable = mutable;
      allocate(record,glFormats.get(format) || 'gl-'+format,
        w,h,Math.floor(levels),target===0x8513 ? 6 : d,target===0x806f);
    }
    for (const key of ['texStorage2D','texStorage3D']) {
      hook(gl,key,original => function(...args) {
        original.apply(this,args);
        storage(...args);
      });
    }
    hook(gl,'texImage2D',original => function(...args) {
      original.apply(this,args);
      const [target,level,format,w,h,source] = args;
      if (!level) {
        if (args.length===6) storage(target,1,format,source?.width,source?.height,1,true);
        else storage(target,1,format,w,h,1,true);
      }
    });
    hook(gl,'generateMipmap',original => function(target) {
      original.call(this,target);
      const r = bound.get(unit+target);
      if (r?.mutable && r.bytes) allocate(r,r.format,r.w,r.h,1+Math.floor(Math.log2(Math.max(r.w,r.h))),r.d);
    });
  }
  function observeGPU(device) {
    hook(device,'createTexture',original => function(descriptor) {
      const texture = original.call(this,descriptor);
      try {
        const destroy = texture.destroy;
        // Owned by the texture, never retained in the teardown list.
        texture.destroy = function() {
          destroy.call(this);
          release(records.get(this));
          records.delete(this);
        };
        const record = {};
        records.set(texture,record);
        allocate(record,texture.format,texture.width,texture.height,texture.mipLevelCount,
          texture.depthOrArrayLayers,texture.dimension==='3d',texture.sampleCount);
      } catch { signal.tracked = false; }
      return texture;
    });
  }
  function commit() {
    const previous = signal.pressure;
    // Keep cache eviction ahead of transient journal and zoom allocations.
    const reserve = mobile && gpu ? 7 * 1048576 : 0;
    const ratio = (signal.bytes + reserve)/limitBytes;
    // Only change policy between frames. Leave space for new prints before
    // reopening speculative work, even if the last release crossed a limit.
    signal.pressure = ratio>=1 || (previous==='critical' && ratio>=.9) ? 'critical'
      : ratio>=.85 || (previous!=='normal' && ratio>=.72) ? 'high' : 'normal';
    return previous !== signal.pressure;
  }
  function reset() {
    records = new WeakMap();
    bound.clear();
    unit = 0;
    Object.assign(signal,{bytes:0,formats:{},pressure:'normal',unknownBytes:0});
  }
  function dispose() {
    while (undo.length) undo.pop()();
    reset();
  }
  try {
    if (gpu) observeGPU(renderer.backend.device);
    else observeGL(renderer.getContext());
  } catch {
    dispose();
    signal.tracked = false;
  }
  return {signal,commit,reset,dispose};
}
