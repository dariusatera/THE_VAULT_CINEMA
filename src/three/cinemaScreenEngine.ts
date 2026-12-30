import * as THREE from 'three';
import type { AspectFitMode, VaultMediaItem } from '../types/vault';
import { computeScreenProjection } from '../utils/vaultMath';
import { SCREEN_PHYSICAL_HEIGHT, SCREEN_PHYSICAL_WIDTH } from './vaultEnvironment';

export interface BounceSample {
  color: THREE.Color;
  luminance: number;
}

export interface CinemaScreenCallbacks {
  onVideoTimeUpdate?: (currentTime: number, duration: number) => void;
  onVideoEnded?: () => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
}

export class CinemaScreenEngine {
  private screenMesh: THREE.Mesh;
  private screenMat: THREE.MeshBasicMaterial;
  private callbacks: CinemaScreenCallbacks;

  // Idle procedural CRT standby canvas
  private standbyCanvas: HTMLCanvasElement;
  private standbyCtx: CanvasRenderingContext2D;
  private standbyTexture: THREE.CanvasTexture;
  private lastStandbyDraw = 0;

  // Tiny offscreen bounce-light color sampler (24x14)
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;
  private sampleFrameCounter = 0;

  // Active media resources (explicitly disposed on switch/unmount)
  private activeKind: 'standby' | 'image' | 'video' = 'standby';
  private activeObjectUrl: string | null = null;
  private activeTexture: THREE.Texture | null = null;
  private activeImageSource: HTMLImageElement | null = null;
  private activeVideoEl: HTMLVideoElement | null = null;
  private activeMediaDims = { width: 1920, height: 1080 };
  private currentAspectFit: AspectFitMode = 'contain';
  private lastTimeEmit = 0;

  // Smoothed bounce color state
  public readonly targetBounceColor = new THREE.Color(0x4b5f7a);
  public readonly currentBounceColor = new THREE.Color(0x4b5f7a);
  public targetLuminance = 0.25;
  public currentLuminance = 0.25;

  constructor(screenMesh: THREE.Mesh, callbacks: CinemaScreenCallbacks = {}) {
    this.screenMesh = screenMesh;
    this.screenMat = screenMesh.material as THREE.MeshBasicMaterial;
    this.callbacks = callbacks;

    this.standbyCanvas = document.createElement('canvas');
    this.standbyCanvas.width = 640;
    this.standbyCanvas.height = 360;
    this.standbyCtx = this.standbyCanvas.getContext('2d')!;
    this.standbyTexture = new THREE.CanvasTexture(this.standbyCanvas);
    this.standbyTexture.colorSpace = THREE.SRGBColorSpace;
    this.standbyTexture.minFilter = THREE.LinearFilter;
    this.standbyTexture.magFilter = THREE.LinearFilter;

    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = 16;
    this.sampleCanvas.height = 10;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!;

    this.drawStandbyFrame(0);
    this.bindStandbyScreen();
  }

  private releaseActiveMediaResources() {
    if (this.activeVideoEl) {
      this.activeVideoEl.pause();
      this.activeVideoEl.removeAttribute('src');
      this.activeVideoEl.load();
      this.activeVideoEl = null;
    }
    if (this.activeTexture) {
      this.activeTexture.dispose();
      this.activeTexture = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
    this.activeImageSource = null;
  }

  private applyProjectionLayout(mediaWidth: number, mediaHeight: number, texture: THREE.Texture) {
    this.activeMediaDims = { width: mediaWidth, height: mediaHeight };
    const layout = computeScreenProjection(
      mediaWidth,
      mediaHeight,
      SCREEN_PHYSICAL_WIDTH,
      SCREEN_PHYSICAL_HEIGHT,
      this.currentAspectFit,
    );

    this.screenMesh.scale.set(layout.quadScaleX, layout.quadScaleY, 1);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.repeat.set(layout.uvRepeatX, layout.uvRepeatY);
    texture.offset.set(layout.uvOffsetX, layout.uvOffsetY);
    texture.needsUpdate = true;
  }

  public setAspectFit(mode: AspectFitMode) {
    this.currentAspectFit = mode;
    const tex = this.activeKind === 'standby' ? this.standbyTexture : this.activeTexture;
    if (tex) {
      this.applyProjectionLayout(this.activeMediaDims.width, this.activeMediaDims.height, tex);
    }
  }

  public bindStandbyScreen() {
    this.releaseActiveMediaResources();
    this.activeKind = 'standby';
    this.screenMat.map = this.standbyTexture;
    this.screenMat.needsUpdate = true;
    this.applyProjectionLayout(640, 360, this.standbyTexture);
    this.targetBounceColor.set(0x526b8c);
    this.targetLuminance = 0.28;
    this.callbacks.onVideoTimeUpdate?.(0, 0);
  }

  public async loadMediaItem(
    item: VaultMediaItem | null,
    options: { volume: number; muted: boolean; loop: boolean; autoPlay: boolean },
  ): Promise<void> {
    if (!item) {
      this.bindStandbyScreen();
      return;
    }

    this.releaseActiveMediaResources();
    const objectUrl = URL.createObjectURL(item.blob);
    this.activeObjectUrl = objectUrl;

    if (item.kind === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load archived image'));
        img.src = objectUrl;
      });

      // Guard if switched again while loading
      if (this.activeObjectUrl !== objectUrl) return;

      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;

      this.activeKind = 'image';
      this.activeTexture = tex;
      this.activeImageSource = img;
      this.screenMat.map = tex;
      this.screenMat.needsUpdate = true;
      this.applyProjectionLayout(img.naturalWidth || item.width, img.naturalHeight || item.height, tex);
      this.sampleSourceColor(img);
      this.callbacks.onVideoTimeUpdate?.(0, 0);
      return;
    }

    // Video playback via THREE.VideoTexture with audio support
    const video = document.createElement('video');
    video.src = objectUrl;
    video.crossOrigin = 'anonymous';
    video.playsInline = true;
    video.loop = options.loop;
    video.muted = options.muted;
    video.volume = THREE.MathUtils.clamp(options.volume, 0, 1);
    video.preload = 'auto';

    video.addEventListener('ended', () => {
      if (!video.loop) {
        this.callbacks.onPlayStateChange?.(false);
        this.callbacks.onVideoEnded?.();
      }
    });

    video.addEventListener('loadedmetadata', () => {
      if (this.activeVideoEl !== video) return;
      const w = video.videoWidth || item.width || 1280;
      const h = video.videoHeight || item.height || 720;
      if (this.activeTexture) {
        this.applyProjectionLayout(w, h, this.activeTexture);
      }
      this.callbacks.onVideoTimeUpdate?.(video.currentTime, video.duration || item.duration || 0);
    });

    const videoTex = new THREE.VideoTexture(video);
    videoTex.colorSpace = THREE.SRGBColorSpace;
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.magFilter = THREE.LinearFilter;

    this.activeKind = 'video';
    this.activeVideoEl = video;
    this.activeTexture = videoTex;
    this.screenMat.map = videoTex;
    this.screenMat.needsUpdate = true;
    this.applyProjectionLayout(item.width || 1280, item.height || 720, videoTex);

    if (options.autoPlay) {
      try {
        await video.play();
        this.callbacks.onPlayStateChange?.(true);
      } catch {
        // Autoplay with sound may be blocked before gesture -> fallback muted play
        video.muted = true;
        try {
          await video.play();
          this.callbacks.onPlayStateChange?.(true);
        } catch {
          this.callbacks.onPlayStateChange?.(false);
        }
      }
    }
  }

  public setVideoPlaying(playing: boolean) {
    if (!this.activeVideoEl) return;
    if (playing) {
      this.activeVideoEl.play().catch(() => {});
    } else {
      this.activeVideoEl.pause();
    }
  }

  public seekVideo(timeSeconds: number) {
    if (!this.activeVideoEl || !Number.isFinite(timeSeconds)) return;
    const dur = this.activeVideoEl.duration || 0;
    this.activeVideoEl.currentTime = THREE.MathUtils.clamp(timeSeconds, 0, Math.max(0, dur));
    this.callbacks.onVideoTimeUpdate?.(this.activeVideoEl.currentTime, dur);
  }

  public setAudioSettings(volume: number, muted: boolean, loop: boolean) {
    if (!this.activeVideoEl) return;
    this.activeVideoEl.volume = THREE.MathUtils.clamp(volume, 0, 1);
    this.activeVideoEl.muted = muted;
    this.activeVideoEl.loop = loop;
  }

  private drawStandbyFrame(elapsed: number) {
    const ctx = this.standbyCtx;
    const w = this.standbyCanvas.width;
    const h = this.standbyCanvas.height;

    // Deep phosphor slate background
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.62);
    bg.addColorStop(0, '#16202c');
    bg.addColorStop(0.55, '#0b1017');
    bg.addColorStop(1, '#040609');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle CRT static grain blocks (lightweight count for integrated GPUs)
    for (let i = 0; i < 160; i++) {
      const gx = Math.random() * w;
      const gy = Math.random() * h;
      const gw = 2 + Math.random() * 10;
      const alpha = 0.025 + Math.random() * 0.065;
      ctx.fillStyle = `rgba(180, 210, 245, ${alpha})`;
      ctx.fillRect(gx, gy, gw, 2);
    }

    // Rolling vertical sync bar
    const sweepY = ((elapsed * 52) % (h + 90)) - 45;
    const barGrad = ctx.createLinearGradient(0, sweepY - 26, 0, sweepY + 26);
    barGrad.addColorStop(0, 'rgba(148, 197, 255, 0)');
    barGrad.addColorStop(0.5, 'rgba(148, 197, 255, 0.09)');
    barGrad.addColorStop(1, 'rgba(148, 197, 255, 0)');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, sweepY - 26, w, 52);

    // Subtle calibration crosshair border
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 22, w - 48, h - 44);

    // Corner framing ticks
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 2.5;
    const tick = 18;
    const corners: Array<[number, number, number, number]> = [
      [24, 22, 1, 1],
      [w - 24, 22, -1, 1],
      [24, h - 22, 1, -1],
      [w - 24, h - 22, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tick);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tick, cy);
      ctx.stroke();
    }

    // Center CRT headline
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 32px "Barlow Condensed", sans-serif';
    ctx.fillText('VAULT STANDBY — NO SIGNAL', w * 0.5, h * 0.47);

    ctx.fillStyle = '#f59e0b';
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillText('OPEN VAULT TERMINAL [TAB] TO PROJECT ARCHIVE MEDIA', w * 0.5, h * 0.57);

    // Subtle bottom timecode line
    const mins = Math.floor(elapsed / 60);
    const secs = Math.floor(elapsed % 60);
    const frames = Math.floor((elapsed % 1) * 24);
    const tc = `CH-01  OPTICAL DECK IDLE   ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '400 10px "JetBrains Mono", monospace';
    ctx.fillText(tc, w * 0.5, h - 36);

    // Glowing CRT scanlines across entire canvas
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let y = 0; y < h; y += 3) {
      ctx.fillRect(0, y, w, 1);
    }

    this.standbyTexture.needsUpdate = true;
  }

  private sampleSourceColor(source: CanvasImageSource) {
    try {
      const ctx = this.sampleCtx;
      const w = this.sampleCanvas.width;
      const h = this.sampleCanvas.height;
      ctx.drawImage(source, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      const pixelCount = w * h;
      for (let i = 0; i < data.length; i += 4) {
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
      }

      const r = rSum / (pixelCount * 255);
      const g = gSum / (pixelCount * 255);
      const b = bSum / (pixelCount * 255);

      // Keep bounce light saturated yet restrained so bright photos bathe the bunker softly without washing out walls
      this.targetBounceColor.setRGB(r, g, b);
      const hsl = { h: 0, s: 0, l: 0 };
      this.targetBounceColor.getHSL(hsl);
      this.targetBounceColor.setHSL(
        hsl.h,
        Math.min(0.95, hsl.s * 1.25 + 0.06),
        Math.max(0.18, Math.min(0.46, hsl.l * 0.82)),
      );

      this.targetLuminance = THREE.MathUtils.clamp(0.2126 * r + 0.7152 * g + 0.0722 * b, 0.1, 0.78);
    } catch {
      // Ignore cross-origin or unready video frame sampling error
    }
  }

  public update(dt: number, elapsed: number): BounceSample {
    // Update standby CRT screen at ~10 fps to save 2D->WebGL texture upload bandwidth
    if (this.activeKind === 'standby') {
      if (elapsed - this.lastStandbyDraw > 0.1) {
        this.lastStandbyDraw = elapsed;
        this.drawStandbyFrame(elapsed);
        this.sampleSourceColor(this.standbyCanvas);
      }
    } else if (this.activeKind === 'video' && this.activeVideoEl) {
      if (this.activeVideoEl.readyState >= 2) {
        this.sampleFrameCounter++;
        if (this.sampleFrameCounter % 8 === 0) {
          this.sampleSourceColor(this.activeVideoEl);
        }
      }
      // Emit video playback progress to UI at ~5Hz (never 60Hz React setState)
      if (elapsed - this.lastTimeEmit > 0.2) {
        this.lastTimeEmit = elapsed;
        this.callbacks.onVideoTimeUpdate?.(
          this.activeVideoEl.currentTime,
          Number.isFinite(this.activeVideoEl.duration) ? this.activeVideoEl.duration : 0,
        );
      }
    } else if (this.activeKind === 'image' && this.activeImageSource) {
      this.sampleFrameCounter++;
      if (this.sampleFrameCounter % 30 === 0) {
        this.sampleSourceColor(this.activeImageSource);
      }
    }

    // Smoothly damp bounce color & intensity so lighting shifts cinematically
    const alpha = 1 - Math.exp(-3.4 * dt);
    this.currentBounceColor.lerp(this.targetBounceColor, alpha);
    this.currentLuminance = THREE.MathUtils.lerp(this.currentLuminance, this.targetLuminance, alpha);

    return {
      color: this.currentBounceColor,
      luminance: this.currentLuminance,
    };
  }

  public dispose() {
    this.releaseActiveMediaResources();
    this.standbyTexture.dispose();
  }
}
