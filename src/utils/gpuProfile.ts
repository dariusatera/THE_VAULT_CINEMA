export type GraphicsPreset = 'auto' | 'mobile' | 'eco' | 'balanced' | 'high';

export type ResolvedQualityTier = 'software' | 'mobile' | 'eco' | 'balanced' | 'high';

export interface QualityConfig {
  tier: ResolvedQualityTier;
  label: string;
  maxPixelRatio: number;
  minDrsScale: number;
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
  isMobileGpu: boolean;
  isIntegratedGpu: boolean;
  isEntryDiscreteGpu: boolean;
  recommendedTier: ResolvedQualityTier;
}

const SOFTWARE_GL_PATTERN =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render|ANGLE.*Microsoft Basic/i;

// MediaTek Helio G99 (Mali-G57 MC2), mid/budget Mali, Adreno 5xx/6xx, PowerVR
const MOBILE_GPU_PATTERN =
  /Mali-G(31|51|52|57|68|71|72|76|77|78)|Mali-T\d+|PowerVR|Adreno \(TM\) [3456]\d{2}|Immortalis/i;

// Intel UHD / HD / Iris Xe & AMD Vega / Radeon(TM) integrated desktop/laptop GPUs
const INTEGRATED_GPU_PATTERN =
  /Intel.*(UHD|HD Graphics|Iris|Arc\(TM\) Graphics|Graphics \d{3,4})|AMD Radeon\(TM\) Graphics|Vega [3678]/i;

// Entry-level laptop discrete GPUs (RTX 2050 4GB 64-bit, RTX 3050, GTX 1650/1050, MX series, RX 6400/6500)
const ENTRY_DISCRETE_PATTERN =
  /RTX 2050|RTX 3050|GTX 1650|GTX 1050|GTX 1630|GeForce MX\d{3}|Radeon RX (6400|6500|5500|5300)/i;

// Mid-high & flagship discrete GPUs
const HIGH_DISCRETE_PATTERN =
  /RTX (20[6-9]0|30[6-9]0|40\d{2}|50\d{2})|GTX (10[6-8]0|1660)|Radeon RX ([6789][6-9]\d{2}|5[67]\d{2})|Radeon Pro|Quadro|A100|L4|T4|Apple M[234] (Pro|Max|Ultra)/i;

/**
 * Classifies a WebGL renderer string into an optimal performance tier.
 * Explicitly recognizes:
 * - MediaTek Helio G99 (Mali-G57 MC2) & mobile GPUs -> 'mobile'
 * - Intel UHD / integrated laptop GPUs -> 'eco'
 * - NVIDIA RTX 2050 / entry-level 4GB laptop GPUs -> 'balanced'
 * - Desktop / higher-tier RTX & RX GPUs -> 'high'
 */
export function classifyGpuRenderer(
  rendererName: string,
  isTouchMobileHint = false,
): GpuDetectionResult {
  const cleanName = (rendererName || '').trim() || 'Unknown GPU';
  const isSoftwareGl = SOFTWARE_GL_PATTERN.test(cleanName);
  if (isSoftwareGl) {
    return {
      rendererName: cleanName,
      isSoftwareGl: true,
      isMobileGpu: false,
      isIntegratedGpu: false,
      isEntryDiscreteGpu: false,
      recommendedTier: 'software',
    };
  }

  const isMobileGpu = MOBILE_GPU_PATTERN.test(cleanName) || (isTouchMobileHint && /Apple GPU|Adreno|Mali/i.test(cleanName));
  if (isMobileGpu) {
    return {
      rendererName: cleanName,
      isSoftwareGl: false,
      isMobileGpu: true,
      isIntegratedGpu: false,
      isEntryDiscreteGpu: false,
      recommendedTier: 'mobile',
    };
  }

  const isIntegratedGpu = INTEGRATED_GPU_PATTERN.test(cleanName);
  if (isIntegratedGpu) {
    return {
      rendererName: cleanName,
      isSoftwareGl: false,
      isMobileGpu: false,
      isIntegratedGpu: true,
      isEntryDiscreteGpu: false,
      recommendedTier: 'eco',
    };
  }

  const isEntryDiscreteGpu = ENTRY_DISCRETE_PATTERN.test(cleanName);
  if (isEntryDiscreteGpu) {
    return {
      rendererName: cleanName,
      isSoftwareGl: false,
      isMobileGpu: false,
      isIntegratedGpu: false,
      isEntryDiscreteGpu: true,
      recommendedTier: 'balanced',
    };
  }

  const isHighDiscrete = HIGH_DISCRETE_PATTERN.test(cleanName);
  return {
    rendererName: cleanName,
    isSoftwareGl: false,
    isMobileGpu: false,
    isIntegratedGpu: false,
    isEntryDiscreteGpu: false,
    recommendedTier: isHighDiscrete ? 'high' : 'balanced',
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
        minDrsScale: 1,
        antialias: false,
        shadowsEnabled: false,
        shadowMapSize: 512,
        bloomScale: 0,
        bloomDefaultEnabled: false,
        maxAnisotropy: 2,
        textureSize: 256,
        dustCount: 200,
        dualVolumetricCone: false,
        useSecondaryBounceSpot: false,
        standbyFps: 8,
      };
    case 'mobile':
      // Tuned for MediaTek Helio G99 (Mali-G57 MC2): 512px textures + zero-cost optical halos + auto DRS
      return {
        tier: 'mobile',
        label: 'Helio G99 / Mobile',
        maxPixelRatio: 0.9,
        minDrsScale: 0.62,
        antialias: false,
        shadowsEnabled: false,
        shadowMapSize: 512,
        bloomScale: 0.3,
        bloomDefaultEnabled: false, // optical halos handle LED/lens glow without tile-GPU FBO flushes
        maxAnisotropy: 2,
        textureSize: 512,
        dustCount: 160,
        dualVolumetricCone: false,
        useSecondaryBounceSpot: false,
        standbyFps: 8,
      };
    case 'eco':
      // Tuned for Intel UHD "Max Visuals / 60 FPS":
      // 512px PBR + static baked 1024px shadows (0ms/frame) + dual volumetric beam + 300 dust + optical glow halos + 60 FPS DRS
      return {
        tier: 'eco',
        label: 'Intel UHD · Max 60 FPS',
        maxPixelRatio: 1.0,
        minDrsScale: 0.68,
        antialias: false,
        shadowsEnabled: true, // baked ONCE on boot -> crisp shadows at 0ms/frame render cost!
        shadowMapSize: 1024,
        bloomScale: 0.35,
        bloomDefaultEnabled: false, // single-pass optical halos replace 12-pass FBO bloom for locked 60 FPS
        maxAnisotropy: 4,
        textureSize: 512,
        dustCount: 300,
        dualVolumetricCone: true,
        useSecondaryBounceSpot: false,
        standbyFps: 10,
      };
    case 'balanced':
      // Tuned for NVIDIA RTX 2050 Laptop (4GB 64-bit): 1.25x DPR, static 1024px soft shadows, selective HDR bloom + DRS
      return {
        tier: 'balanced',
        label: 'RTX 2050 / Balanced',
        maxPixelRatio: 1.25,
        minDrsScale: 0.8,
        antialias: true,
        shadowsEnabled: true,
        shadowMapSize: 1024,
        bloomScale: 0.5,
        bloomDefaultEnabled: true,
        maxAnisotropy: 8,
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
        minDrsScale: 0.88,
        antialias: true,
        shadowsEnabled: true,
        shadowMapSize: 1024,
        bloomScale: 0.5,
        bloomDefaultEnabled: true,
        maxAnisotropy: 8,
        textureSize: 512,
        dustCount: 400,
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
  const isTouchMobile =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return classifyGpuRenderer('Software', isTouchMobile);
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return classifyGpuRenderer(gpu, isTouchMobile);
  } catch {
    return classifyGpuRenderer('Software', isTouchMobile);
  }
}
