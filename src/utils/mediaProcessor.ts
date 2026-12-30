import type { VaultMediaItem } from '../types/vault';
import { computeSavingsPercent } from './vaultMath';

const MAX_IMAGE_WIDTH = 1920;
const WEBP_QUALITY = 0.78;
const THUMB_MAX_WIDTH = 360;
const THUMB_QUALITY = 0.72;

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding returned empty blob'));
      },
      mimeType,
      quality,
    );
  });
}

function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').trim() || 'Untitled Archive';
}

function makeMediaId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `vault-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function loadHtmlImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode image file'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function compressImageFile(file: File): Promise<VaultMediaItem> {
  const img = await loadHtmlImageFromBlob(file);
  const srcWidth = img.naturalWidth || img.width || 1280;
  const srcHeight = img.naturalHeight || img.height || 720;

  // Resize if wider than 1920px while preserving exact aspect ratio
  const scale = srcWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / srcWidth : 1;
  const outWidth = Math.max(1, Math.round(srcWidth * scale));
  const outHeight = Math.max(1, Math.round(srcHeight * scale));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = outWidth;
  mainCanvas.height = outHeight;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) throw new Error('2D Canvas context unavailable');
  mainCtx.imageSmoothingEnabled = true;
  mainCtx.imageSmoothingQuality = 'high';
  mainCtx.drawImage(img, 0, 0, outWidth, outHeight);

  let compressedBlob = await canvasToBlob(mainCanvas, 'image/webp', WEBP_QUALITY);
  // Fallback if browser doesn't support webp encoding
  if (!compressedBlob || compressedBlob.type !== 'image/webp') {
    compressedBlob = await canvasToBlob(mainCanvas, 'image/jpeg', WEBP_QUALITY);
  }

  // Generate compact WebP thumbnail for the terminal grid
  const thumbScale = Math.min(1, THUMB_MAX_WIDTH / outWidth);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(outWidth * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(outHeight * thumbScale));
  const thumbCtx = thumbCanvas.getContext('2d');
  if (thumbCtx) {
    thumbCtx.imageSmoothingEnabled = true;
    thumbCtx.imageSmoothingQuality = 'medium';
    thumbCtx.drawImage(mainCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  const thumbnailBlob = await canvasToBlob(thumbCanvas, 'image/webp', THUMB_QUALITY);

  const originalSize = file.size;
  const compressedSize = compressedBlob.size;

  return {
    id: makeMediaId(),
    title: stripFileExtension(file.name),
    kind: 'image',
    mimeType: compressedBlob.type || 'image/webp',
    blob: compressedBlob,
    thumbnailBlob,
    width: outWidth,
    height: outHeight,
    originalSize,
    compressedSize,
    savingsPercent: computeSavingsPercent(originalSize, compressedSize),
    createdAt: Date.now() + Math.floor(Math.random() * 100),
  };
}

async function processVideoFile(file: File): Promise<VaultMediaItem> {
  const url = URL.createObjectURL(file);
  try {
    const metadata = await new Promise<{
      width: number;
      height: number;
      duration: number;
      thumbnailBlob: Blob;
    }>((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';

      let settled = false;
      const finishFallback = async () => {
        if (settled) return;
        settled = true;
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;
        const d = Number.isFinite(video.duration) ? video.duration : 0;
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = Math.max(1, Math.round((320 * h) / w));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0d1118';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = '#f59e0b';
          ctx.font = '600 18px monospace';
          ctx.fillText('VIDEO REEL', 24, canvas.height / 2 + 6);
        }
        const thumb = await canvasToBlob(canvas, 'image/webp', THUMB_QUALITY);
        resolve({ width: w, height: h, duration: d, thumbnailBlob: thumb });
      };

      const timeout = window.setTimeout(finishFallback, 4500);

      video.onloadeddata = () => {
        const targetSeek =
          Number.isFinite(video.duration) && video.duration > 0.6
            ? Math.min(1.5, video.duration * 0.2)
            : 0;
        try {
          video.currentTime = targetSeek;
        } catch {
          // If seeking fails, capture current frame directly
          window.clearTimeout(timeout);
          captureFrame();
        }
      };

      const captureFrame = async () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;
        const d = Number.isFinite(video.duration) ? video.duration : 0;

        const thumbScale = Math.min(1, THUMB_MAX_WIDTH / w);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * thumbScale));
        canvas.height = Math.max(1, Math.round(h * thumbScale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        }
        try {
          const thumb = await canvasToBlob(canvas, 'image/webp', THUMB_QUALITY);
          resolve({ width: w, height: h, duration: d, thumbnailBlob: thumb });
        } catch (err) {
          reject(err);
        }
      };

      video.onseeked = captureFrame;
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error(`Unable to decode video "${file.name}"`));
      };

      video.src = url;
      video.load();
    });

    return {
      id: makeMediaId(),
      title: stripFileExtension(file.name),
      kind: 'video',
      mimeType: file.type || 'video/mp4',
      blob: file,
      thumbnailBlob: metadata.thumbnailBlob,
      width: metadata.width,
      height: metadata.height,
      duration: metadata.duration,
      originalSize: file.size,
      compressedSize: file.size,
      savingsPercent: 0,
      createdAt: Date.now() + Math.floor(Math.random() * 100),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function processUploadedFiles(files: FileList | File[]): Promise<{
  items: VaultMediaItem[];
  skipped: string[];
}> {
  const fileArray = Array.from(files);
  const items: VaultMediaItem[] = [];
  const skipped: string[] = [];

  for (const file of fileArray) {
    const isImage =
      file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name);

    if (!isImage && !isVideo) {
      skipped.push(file.name);
      continue;
    }

    try {
      if (isImage) {
        const processed = await compressImageFile(file);
        items.push(processed);
      } else {
        const processed = await processVideoFile(file);
        items.push(processed);
      }
    } catch {
      skipped.push(file.name);
    }
  }

  return { items, skipped };
}

/**
 * Synthesizes 3 rich high-resolution archival plates as raw PNG Files,
 * then processes them through the exact same client-side WebP compression pipeline
 * so users can experience dynamic screen bounce lighting, aspect-ratio letterboxing,
 * and compression analytics immediately.
 */
export async function generateSampleArchiveReel(): Promise<VaultMediaItem[]> {
  const specs = [
    {
      name: 'Sector_07_Furnace_Core.png',
      width: 2400,
      height: 1080, // ultrawide 2.22:1 to demonstrate clean letterboxing
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 30, w * 0.5, h * 0.5, w * 0.65);
        bg.addColorStop(0, '#ffcf6e');
        bg.addColorStop(0.22, '#f97316');
        bg.addColorStop(0.55, '#7c2d12');
        bg.addColorStop(1, '#120805');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Brutalist concentric turbine rings
        ctx.strokeStyle = 'rgba(18, 8, 5, 0.72)';
        for (let i = 1; i <= 7; i++) {
          ctx.lineWidth = i * 4;
          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.5, i * 110, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Silhouette industrial catwalk & beams
        ctx.fillStyle = '#0c0706';
        ctx.fillRect(0, h * 0.72, w, h * 0.28);
        for (let x = 140; x < w; x += 260) {
          ctx.fillRect(x, 0, 26, h);
        }
        // Subtle film grain specks
        for (let i = 0; i < 6000; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,160,0.06)' : 'rgba(0,0,0,0.09)';
          ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
        }
      },
    },
    {
      name: 'Cryo_Horizon_Station.png',
      width: 1920,
      height: 1080, // native 16:9
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#041224');
        sky.addColorStop(0.45, '#0b3c5d');
        sky.addColorStop(0.62, '#38bdf8');
        sky.addColorStop(0.65, '#bae6fd');
        sky.addColorStop(1, '#071a2b');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);

        // Glowing arctic sun disc
        const sun = ctx.createRadialGradient(w * 0.62, h * 0.54, 10, w * 0.62, h * 0.54, 280);
        sun.addColorStop(0, '#e0f2fe');
        sun.addColorStop(0.4, 'rgba(56, 189, 248, 0.5)');
        sun.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);

        // Distant brutalist mountain ridges
        ctx.fillStyle = '#061826';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.66);
        const pts = [0.12, 0.52, 0.25, 0.62, 0.38, 0.44, 0.54, 0.6, 0.72, 0.49, 0.88, 0.58, 1.0, 0.54];
        for (let i = 0; i < pts.length; i += 2) {
          ctx.lineTo(w * pts[i], h * pts[i + 1]);
        }
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();

        // Ice water specular streak
        const refl = ctx.createLinearGradient(w * 0.45, h * 0.66, w * 0.78, h);
        refl.addColorStop(0, 'rgba(186, 230, 253, 0.45)');
        refl.addColorStop(1, 'rgba(14, 165, 233, 0.02)');
        ctx.fillStyle = refl;
        ctx.fillRect(w * 0.54, h * 0.66, 300, h * 0.34);
      },
    },
    {
      name: 'Archive_Monolith_Vertical.png',
      width: 1080,
      height: 1620, // portrait 2:3 to demonstrate clean pillarboxing
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#14060d');
        bg.addColorStop(0.5, '#6b1228');
        bg.addColorStop(0.82, '#e11d48');
        bg.addColorStop(1, '#18050b');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Tall geometric monolith tower
        ctx.fillStyle = '#09050a';
        ctx.fillRect(w * 0.34, h * 0.18, w * 0.32, h * 0.82);

        // Crimson vertical energy slit
        const slit = ctx.createLinearGradient(w * 0.48, h * 0.22, w * 0.52, h * 0.78);
        slit.addColorStop(0, '#fda4af');
        slit.addColorStop(0.5, '#fb7185');
        slit.addColorStop(1, '#be123c');
        ctx.fillStyle = slit;
        ctx.fillRect(w * 0.485, h * 0.24, w * 0.03, h * 0.54);

        // Brutalist horizontal stepped ribs
        ctx.fillStyle = 'rgba(10, 6, 12, 0.82)';
        for (let y = h * 0.28; y < h * 0.92; y += 72) {
          ctx.fillRect(w * 0.32, y, w * 0.36, 18);
        }
      },
    },
  ];

  const rawFiles: File[] = [];
  for (const spec of specs) {
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (ctx) spec.draw(ctx, spec.width, spec.height);
    const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
    rawFiles.push(new File([pngBlob], spec.name, { type: 'image/png' }));
  }

  const { items } = await processUploadedFiles(rawFiles);
  return items;
}
