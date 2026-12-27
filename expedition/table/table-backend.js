function surface() {
  const canvas = document.createElement('canvas');
  canvas.className = 'table-webgl';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {position:'absolute', inset:'0', width:'100%', height:'100%', pointerEvents:'none'});
  return canvas;
}

// Select once per scene. Never bind two graphics contexts to a canvas.
export async function createBackend(ios, allowGPU, attempt) {
  const attributes = {antialias:!ios, stencil:true, alpha:true, powerPreference:ios ? 'default' : 'high-performance'};
  const requested = new URLSearchParams(location.search).get('renderer');
  const forcedGL = requested === 'webgl2' || requested === 'webgl';
  if (allowGPU && forcedGL) window.NomadSceneFPS?.graphicsEvent?.('forced-gl');
  else if (allowGPU && !navigator.gpu) window.NomadSceneFPS?.graphicsEvent?.('no-gpu');
  if (allowGPU && !forcedGL && navigator.gpu) {
    attempt?.select(true);
    let renderer;
    try {
      const [THREE, {adaptScene}] = await Promise.all([
        import('../card-3d/vendor/three.webgpu.js'),
        import('./table-tsl.js?v=58'),
      ]);
      attempt?.check();
      const canvas = surface();
      renderer = new THREE.WebGPURenderer({
        canvas, ...attributes,
        // The high-density WebGPU colour/depth targets are already supersampled.
        antialias: !ios && devicePixelRatio < 1.5,
        powerPreference:ios ? undefined : attributes.powerPreference,
      });
      await renderer.init();
      attempt?.check();
      if (renderer.backend.isWebGPUBackend) {
        let lost = false;
        const notifyLoss = info => {
          if (lost) return;
          lost = true;
          window.NomadDiagnostics?.mark('device-lost',{reason:info?.reason==='destroyed'?'destroyed':'unknown'});
          canvas.dispatchEvent(new Event('nomaddevicelost'));
        };
        renderer.onDeviceLost = notifyLoss;
        const errors = new Set();
        renderer.backend.device.addEventListener('uncapturederror', event => {
          if (lost || !canvas.isConnected) return;
          const name = event.error?.constructor?.name;
          const type = ['GPUOutOfMemoryError','GPUValidationError','GPUInternalError'].includes(name) ? name : 'GPUError';
          if (errors.has(type)) return;
          errors.add(type);
          window.NomadDiagnostics?.mark('gpu-error',{type});
        });
        // Three ignores explicit device destruction. Treat it as a loss while
        // the scene is mounted. Teardown detaches its listener before dispose.
        renderer.backend.device.lost.then(info => {
          if (info.reason === 'destroyed' && canvas.isConnected) notifyLoss(info);
        });
        return {THREE, canvas, renderer, gpu:true, isLost:() => lost, adapt:scene => adaptScene(THREE, scene)};
      }
    } catch (error) {
      console.warn('WebGPU initialization failed', error);
    }
    if (renderer?.initialized) renderer.dispose();
    attempt?.check();
    if (window.NomadSceneFPS) window.NomadSceneFPS.graphicsEvent?.('gpu-init-failed');
    else window.NomadLocalJournal?.mark('gpu-init-failed',{api:'webgpu',phase:'renderer'});
  }
  attempt?.check();
  attempt?.select(false);
  const GL = await import('../card-3d/vendor/three.module.js');
  attempt?.check();
  const canvas = surface();
  let context = canvas.getContext('webgl2', attributes);
  if (!context) {
    attributes.antialias = false;
    attributes.powerPreference = 'default';
    context = canvas.getContext('webgl2', attributes);
  }
  if (!context) throw new Error('WebGL2 unavailable');
  const renderer = new GL.WebGLRenderer({canvas, context, ...attributes});
  return {THREE:GL, canvas, renderer, gpu:false, isLost:() => context.isContextLost()};
}
