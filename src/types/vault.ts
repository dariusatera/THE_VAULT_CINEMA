import type { GraphicsPreset } from '../utils/gpuProfile';

export type MediaKind = 'image' | 'video';

export type AspectFitMode = 'contain' | 'cover';

export type CameraMode = 'freeroam' | 'cinema';

export interface VaultMediaItem {
  id: string;
  title: string;
  kind: MediaKind;
  mimeType: string;
  blob: Blob;
  thumbnailBlob: Blob;
  width: number;
  height: number;
  duration?: number; // seconds, for video
  originalSize: number;
  compressedSize: number;
  savingsPercent: number;
  createdAt: number;
}

export interface VaultMediaPreview extends VaultMediaItem {
  thumbnailUrl: string;
}

export interface VaultPlaybackState {
  activeId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  loop: boolean;
  autoSlideshow: boolean;
  slideshowIntervalSec: number;
  aspectFit: AspectFitMode;
}

export interface VaultSettings {
  pin: string;
  slideshowIntervalSec: number;
  bloomEnabled: boolean;
  graphicsPreset: GraphicsPreset;
  shadowsEnabled: boolean;
}

export interface CompressionSummary {
  totalOriginalBytes: number;
  totalCompressedBytes: number;
  totalSavedBytes: number;
  overallSavingsPercent: number;
}
