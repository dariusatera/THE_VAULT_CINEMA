export type GraphicsPreset = 'auto' | 'eco' | 'balanced' | 'high';

export type ResolvedQualityTier = 'software' | 'eco' | 'balanced' | 'high';

export interface QualityConfig {
  tier: ResolvedQualityTier;
  label: string;
  maxPixelRatio: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  bloomScale: number;
  bloomDefaultEnabled: boolean;
  maxAnisotropy: number;
  textureSize: number;
  dustCount: number;
  dualVolumetricCone: boolean;
  useSecondaryBounceSpot: boolean;
  standbyFps: number;
}

export interface GpuDetectionResult {
  rendererName: string;
  isSoftwareGl: boolean;
  isIntegratedGpu: boolean;
  recommendedTier: ResolvedQualityTier;
}

const SOFTWARE_GL_PATTERN = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|ANGLE.*Microsoft Basic/i;

const INTEGRATED_GPU_PATTERN =
  /Intel.*(UHD|HD Graphics|Iris|Arc\(TM\) Graphics|Graphics \d{3,4})|AMD Radeon\(TM\) Graphics|Vega [3678]|Mali-|Adreno|Apple GPU/i;

const DISCRETE_HIGH_PATTERN =
  /RTX|GTX|Radeon RX|Radeon Pro|Quadro|A100|L4|T4|Apple M[234] (Pro|Max|Ultra)/i;

/**
 * Classifies a WebGL renderer string into an optimal performance tier.
 * Specifically detects Intel UHD / integrated GPUs so they get low-overhead
 * rendering automatically without manual tweaking.
 */
export function classifyGpuRenderer(rendererName: string): GpuDetectionResult {
  const cleanName = (rendererName || '').trim() || 'Unknown GPU';
  const isSoftwareGl = SOFTWARE_GL_PATTERN.test(cleanName);
  if (isSoftwareGl) {
    return {
      rendererName: cleanName,
      isSoftwareGl: true,
      isIntegratedGpu: false,
      recommendedTier: 'software',
    };
  }

  const isIntegratedGpu = INTEGRATED_GPU_PATTERN.test(cleanName);
  if (isIntegratedGpu) {
    return {
      rendererName: cleanName,
      isSoftwareGl: false,
      isIntegratedGpu: true,
      recommendedTier: 'eco',
    };
  }

  const isDiscreteHigh = DISCRETE_HIGH_PATTERN.test(cleanName);
  return {
    rendererName: cleanName,
    isSoftwareGl: false,
    isIntegratedGpu: false,
    recommendedTier: isDiscreteHigh ? 'high' : 'balanced',
  };
}

export function resolveQualityConfig(
  preset: GraphicsPreset,
  detection: GpuDetectionResult,
): QualityConfig {
  const tier: ResolvedQualityTier =
    detection.isSoftwareGl
      ? 'software'
      : preset === 'auto'
        ? detection.recommendedTier
        : preset;

  switch (tier) {
    case 'software':
      return {
        tier: 'software',
        label: 'Software WebGL',
        maxPixelRatio: 1,
        antialias: false,
        shadowsEnabled: false,
        shadowMapSize: 512,
        bloomScale: 0,
        bloomDefaultEnabled: false,
        maxAnisotropy: 2,
        textureSize: 256,
        dustCount: 220,
        dualVolumetricCone: false,
        useSecondaryBounceSpot: false,
        standbyFps: 8,
      };
    case 'eco':
      // Tuned specifically for Intel UHD / integrated GPUs (60 FPS target)
      return {
        tier: 'eco',
        label: 'Intel UHD / Eco',
        maxPixelRatio: 1.0,
        antialias: false,
        shadowsEnabled: false,
        shadowMapSize: 512,
        bloomScale: 0.35, // low-res bloom keeps glow at ~12% fragment cost
        bloomDefaultEnabled: true,
        maxAnisotropy: 2,
        textureSize: 256,
        dustCount: 220,
        dualVolumetricCone: false, // single FrontSide shader cone cuts overdraw 75%
        useSecondaryBounceSpot: false, // 1 wide screen bounce PointLight instead of 2
        standbyFps: 10,
      };
    case 'balanced':
      return {
        tier: 'balanced',
        label: 'Balanced',
        maxPixelRatio: 1.25,
        antialias: true,
        shadowsEnabled: true,
        shadowMapSize: 512,
        bloomScale: 0.5,
        bloomDefaultEnabled: true,
        maxAnisotropy: 4,
        textureSize: 512,
        dustCount: 320,
        dualVolumetricCone: true,
        useSecondaryBounceSpot: true,
        standbyFps: 12,
      };
    case 'high':
    default:
      return {
        tier: 'high',
        label: 'High',
        maxPixelRatio: 1.75,
        antialias: true,
        shadowsEnabled: true,
        shadowMapSize: 1024,
        bloomScale: 0.5,
        bloomDefaultEnabled: true,
        maxAnisotropy: 8,
        textureSize: 512,
        dustCount: 420,
        dualVolumetricCone: true,
        useSecondaryBounceSpot: true,
        standbyFps: 15,
      };
  }
}

export function detectBrowserGpu(): GpuDetectionResult {
  if (typeof document === 'undefined') {
    return classifyGpuRenderer('');
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return classifyGpuRenderer('Software');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return classifyGpuRenderer(gpu);
  } catch {
    return classifyGpuRenderer('Software');
  }
}
