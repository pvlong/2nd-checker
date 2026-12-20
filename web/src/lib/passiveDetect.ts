import type { InspectionPayload, PassiveSignals } from '../types/inspection';

export type { PassiveSignals };

function getWebGLRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return 'Unavailable';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim()) return unmasked.trim();
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return typeof fallback === 'string' ? fallback : 'Unknown GPU';
  } catch {
    return 'Unavailable';
  }
}

export function collectPassiveSignals(): PassiveSignals {
  const ua = navigator.userAgent || '';
  const navPlatform = navigator.platform || '';
  const isMac = /Mac/i.test(navPlatform) || /Macintosh/i.test(ua);
  const isWindows = /Win/i.test(navPlatform) || /Windows/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua);

  const gpuRenderer = getWebGLRenderer();
  const gpuMasked =
    /Apple GPU$/i.test(gpuRenderer) ||
    /ANGLE \(Apple, ANGLE Metal Renderer: Apple M/i.test(gpuRenderer) === false &&
      /Unavailable|Unknown|SwiftShader/i.test(gpuRenderer);

  const dpr = window.devicePixelRatio || 1;
  const physW = Math.round(window.screen.width * dpr);
  const physH = Math.round(window.screen.height * dpr);
  const cores = navigator.hardwareConcurrency || 0;
  const coresCapped = isSafari && cores === 8;

  const platform: InspectionPayload['platform'] = isMac
    ? 'macos'
    : isWindows
      ? 'windows'
      : 'linux';

  return {
    isMac,
    isSafari,
    platform,
    gpuRenderer,
    gpuMasked,
    screenPhysical: `${physW}×${physH} @${dpr}x`,
    dpr,
    cores,
    coresCapped,
    userAgent: ua,
  };
}
