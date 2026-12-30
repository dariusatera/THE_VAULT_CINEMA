import type { AspectFitMode, CompressionSummary } from '../types/vault';

export interface AABB2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ScreenProjectionLayout {
  /** Normalized width fraction of the physical 3D screen (0..1] */
  quadScaleX: number;
  /** Normalized height fraction of the physical 3D screen (0..1] */
  quadScaleY: number;
  /** Texture UV repeat X (used in cover mode to crop without stretching) */
  uvRepeatX: number;
  /** Texture UV repeat Y */
  uvRepeatY: number;
  /** Texture UV offset X */
  uvOffsetX: number;
  /** Texture UV offset Y */
  uvOffsetY: number;
}

export const BUNKER_BOUNDS = {
  minX: -8.3,
  maxX: 8.3,
  minZ: -9.8,
  maxZ: 10.6,
  playerRadius: 0.55,
  eyeHeight: 1.72,
};

export const TERMINAL_DESK_POS = { x: -4.2, z: 2.6 };
export const TERMINAL_INTERACT_RADIUS = 3.2;

export const CINEMA_SEAT_POSE = {
  position: { x: 0, y: 1.58, z: 2.6 },
  lookAt: { x: 0, y: 3.6, z: -11.48 },
};

export const SPAWN_POSE = {
  position: { x: 0, y: BUNKER_BOUNDS.eyeHeight, z: 7.4 },
  yaw: 0, // facing -Z (toward the massive cinema screen)
  pitch: 0.05,
};

/** Static obstacle boxes inside the underground vault (pillars, racks, desk, stage) */
export const BUNKER_OBSTACLES: AABB2D[] = [
  // Left wall industrial storage racks & server cabinets
  { minX: -9.0, maxX: -6.55, minZ: -9.5, maxZ: 9.5 },
  // Right wall industrial storage racks & server cabinets
  { minX: 6.55, maxX: 9.0, minZ: -9.5, maxZ: 9.5 },
  // Front cinema stage plinth
  { minX: -7.0, maxX: 7.0, minZ: -12.0, maxZ: -9.6 },
  // Diegetic Vault Terminal Desk on left-center aisle
  { minX: -5.25, maxX: -3.2, minZ: 1.75, maxZ: 3.45 },
  // Concrete pillars (left row)
  { minX: -6.45, maxX: -5.25, minZ: -7.6, maxZ: -6.4 },
  { minX: -6.45, maxX: -5.25, minZ: -2.1, maxZ: -0.9 },
  { minX: -6.45, maxX: -5.25, minZ: 3.4, maxZ: 4.6 },
  { minX: -6.45, maxX: -5.25, minZ: 8.2, maxZ: 9.4 },
  // Concrete pillars (right row)
  { minX: 5.25, maxX: 6.45, minZ: -7.6, maxZ: -6.4 },
  { minX: 5.25, maxX: 6.45, minZ: -2.1, maxZ: -0.9 },
  { minX: 5.25, maxX: 6.45, minZ: 3.4, maxZ: 4.6 },
  { minX: 5.25, maxX: 6.45, minZ: 8.2, maxZ: 9.4 },
];

/**
 * Computes distortion-free screen quad scaling and UV crop coordinates
 * for any media aspect ratio projected onto the physical 3D cinema screen.
 */
export function computeScreenProjection(
  mediaWidth: number,
  mediaHeight: number,
  screenWidth: number,
  screenHeight: number,
  fitMode: AspectFitMode,
): ScreenProjectionLayout {
  const safeMediaW = Math.max(1, mediaWidth);
  const safeMediaH = Math.max(1, mediaHeight);
  const safeScreenW = Math.max(0.01, screenWidth);
  const safeScreenH = Math.max(0.01, screenHeight);

  const mediaAspect = safeMediaW / safeMediaH;
  const screenAspect = safeScreenW / safeScreenH;

  if (fitMode === 'contain') {
    if (mediaAspect > screenAspect) {
      // Wider than screen -> letterbox (top/bottom matte bars)
      return {
        quadScaleX: 1,
        quadScaleY: screenAspect / mediaAspect,
        uvRepeatX: 1,
        uvRepeatY: 1,
        uvOffsetX: 0,
        uvOffsetY: 0,
      };
    }
    // Taller than screen -> pillarbox (left/right matte bars)
    return {
      quadScaleX: mediaAspect / screenAspect,
      quadScaleY: 1,
      uvRepeatX: 1,
      uvRepeatY: 1,
      uvOffsetX: 0,
      uvOffsetY: 0,
    };
  }

  // 'cover' mode: fills the entire physical screen and crops cleanly via UVs without stretching
  if (mediaAspect > screenAspect) {
    const repeatX = screenAspect / mediaAspect;
    return {
      quadScaleX: 1,
      quadScaleY: 1,
      uvRepeatX: repeatX,
      uvRepeatY: 1,
      uvOffsetX: (1 - repeatX) * 0.5,
      uvOffsetY: 0,
    };
  }

  const repeatY = mediaAspect / screenAspect;
  return {
    quadScaleX: 1,
    quadScaleY: 1,
    uvRepeatX: 1,
    uvRepeatY: repeatY,
    uvOffsetX: 0,
    uvOffsetY: (1 - repeatY) * 0.5,
  };
}

/**
 * Resolves 2D circle-vs-AABB collisions and outer room walls so the player
 * glides smoothly along pillars, racks, and the terminal desk.
 */
export function resolvePlayerMovement(
  x: number,
  z: number,
  obstacles: AABB2D[] = BUNKER_OBSTACLES,
  radius: number = BUNKER_BOUNDS.playerRadius,
): { x: number; z: number } {
  let rx = Math.max(BUNKER_BOUNDS.minX + radius, Math.min(BUNKER_BOUNDS.maxX - radius, x));
  let rz = Math.max(BUNKER_BOUNDS.minZ + radius, Math.min(BUNKER_BOUNDS.maxZ - radius, z));

  for (let pass = 0; pass < 2; pass++) {
    for (const box of obstacles) {
      const closestX = Math.max(box.minX, Math.min(rx, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(rz, box.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          rx += (dx / dist) * overlap;
          rz += (dz / dist) * overlap;
        } else {
          // Inside AABB fallback: push out along shortest axis
          const penLeft = Math.abs(rx - box.minX);
          const penRight = Math.abs(box.maxX - rx);
          const penBack = Math.abs(rz - box.minZ);
          const penFront = Math.abs(box.maxZ - rz);
          const minPen = Math.min(penLeft, penRight, penBack, penFront);
          if (minPen === penLeft) rx = box.minX - radius;
          else if (minPen === penRight) rx = box.maxX + radius;
          else if (minPen === penBack) rz = box.minZ - radius;
          else rz = box.maxZ + radius;
        }
      }
    }
    rx = Math.max(BUNKER_BOUNDS.minX + radius, Math.min(BUNKER_BOUNDS.maxX - radius, rx));
    rz = Math.max(BUNKER_BOUNDS.minZ + radius, Math.min(BUNKER_BOUNDS.maxZ - radius, rz));
  }

  return { x: rx, z: rz };
}

export function isNearTerminalDesk(x: number, z: number): boolean {
  const dx = x - TERMINAL_DESK_POS.x;
  const dz = z - TERMINAL_DESK_POS.z;
  return dx * dx + dz * dz <= TERMINAL_INTERACT_RADIUS * TERMINAL_INTERACT_RADIUS;
}

export function computeSavingsPercent(originalBytes: number, compressedBytes: number): number {
  if (originalBytes <= 0) return 0;
  const saved = ((originalBytes - compressedBytes) / originalBytes) * 100;
  return Math.max(0, Math.min(99.9, Math.round(saved * 10) / 10));
}

export function summarizeCompression(
  items: Array<{ originalSize: number; compressedSize: number }>,
): CompressionSummary {
  const totalOriginalBytes = items.reduce((acc, it) => acc + Math.max(0, it.originalSize), 0);
  const totalCompressedBytes = items.reduce((acc, it) => acc + Math.max(0, it.compressedSize), 0);
  const totalSavedBytes = Math.max(0, totalOriginalBytes - totalCompressedBytes);
  const overallSavingsPercent = computeSavingsPercent(totalOriginalBytes, totalCompressedBytes);
  return {
    totalOriginalBytes,
    totalCompressedBytes,
    totalSavedBytes,
    overallSavingsPercent,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function verifyPin(input: string, expectedPin: string): boolean {
  return isValidPinFormat(input) && input === expectedPin;
}
