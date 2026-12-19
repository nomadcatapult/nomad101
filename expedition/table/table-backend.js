import * as GL from '../card-3d/vendor/three.module.min.js';

function surface() {
  const canvas = document.createElement('canvas');
  canvas.className = 'table-webgl';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {position:'absolute', inset:'0', width:'100%', height:'100%', pointerEvents:'none'});
  return canvas;
}

// Select once per scene. Never bind two graphics contexts to a canvas.
export async function createBackend(ios, allowGPU) {
  const attributes = {antialias:!ios, stencil:true, alpha:false, powerPreference:ios ? 'default' : 'high-performance'};
  if (allowGPU && new URLSearchParams(location.search).get('renderer') === 'webgpu' && navigator.gpu) {
    let renderer;
    try {
      const [THREE, {adaptScene}] = await Promise.all([
        import('../card-3d/vendor/three.webgpu.min.js'),
        import('./table-tsl.js?v=58'),
      ]);
      const canvas = surface();
      renderer = new THREE.WebGPURenderer({canvas, ...attributes, powerPreference:ios ? undefined : attributes.powerPreference});
      await renderer.init();
      if (renderer.backend.isWebGPUBackend) {
        let lost = false;
        renderer.onDeviceLost = () => { lost = true; canvas.dispatchEvent(new Event('nomaddevicelost')); };
        return {THREE, canvas, renderer, gpu:true, isLost:() => lost, adapt:scene => adaptScene(THREE, scene)};
      }
    } catch (error) {
      console.warn('WebGPU initialization failed', error);
    }
    if (renderer?.initialized) renderer.dispose();
  }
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
