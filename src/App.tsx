import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AspectFitMode,
  CameraMode,
  VaultMediaItem,
  VaultMediaPreview,
  VaultPlaybackState,
  VaultSettings,
} from './types/vault';
import {
  clearAllMediaItems,
  DEFAULT_VAULT_SETTINGS,
  deleteMediaItemById,
  loadAllMediaItems,
  loadVaultSettings,
  saveMediaItems,
  saveVaultSettings,
} from './utils/vaultStorage';
import { generateSampleArchiveReel, processUploadedFiles } from './utils/mediaProcessor';
import { vaultAudio } from './utils/audioSynth';
import { formatBytes, verifyPin } from './utils/vaultMath';
import {
  resolveQualityConfig,
  type GpuDetectionResult,
  type GraphicsPreset,
} from './utils/gpuProfile';
import { VaultViewport, type VaultViewportHandle } from './components/VaultViewport';
import { PinLockOverlay } from './components/PinLockOverlay';
import { VaultHudDock } from './components/VaultHudDock';
import { VaultTerminalModal } from './components/VaultTerminalModal';

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

export default function App() {
  const viewportRef = useRef<VaultViewportHandle | null>(null);
  const thumbUrlsRef = useRef<Map<string, string>>(new Map());

  const [locked, setLocked] = useState<boolean>(() => !shouldAutostart());
  const [cameraMode, setCameraMode] = useState<CameraMode>('freeroam');
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [nearTerminal, setNearTerminal] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [mediaItems, setMediaItems] = useState<VaultMediaPreview[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<VaultSettings>(DEFAULT_VAULT_SETTINGS);
  const [gpuInfo, setGpuInfo] = useState<GpuDetectionResult | null>(null);

  const [playback, setPlayback] = useState<VaultPlaybackState>({
    activeId: null,
    isPlaying: true,
    currentTime: 0,
    duration: 0,
    volume: 0.85,
    isMuted: false,
    loop: true,
    autoSlideshow: false,
    slideshowIntervalSec: 8,
    aspectFit: 'contain',
  });

  // Helper to attach managed thumbnail object URLs without leaking memory
  const attachThumbnailUrls = useCallback((items: VaultMediaItem[]): VaultMediaPreview[] => {
    return items.map((item) => {
      let url = thumbUrlsRef.current.get(item.id);
      if (!url) {
        url = URL.createObjectURL(item.thumbnailBlob);
        thumbUrlsRef.current.set(item.id, url);
      }
      return { ...item, thumbnailUrl: url };
    });
  }, []);

  // Load persisted IndexedDB archive & settings on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [storedItems, storedSettings] = await Promise.all([
          loadAllMediaItems(),
          loadVaultSettings(),
        ]);
        if (!active) return;
        setSettings(storedSettings);
        setPlayback((prev) => ({
          ...prev,
          slideshowIntervalSec: storedSettings.slideshowIntervalSec,
          activeId: storedItems.length > 0 ? storedItems[0].id : null,
        }));
        setMediaItems(attachThumbnailUrls(storedItems));
      } catch {
        // IndexedDB fallback safe silence
      }
    })();

    return () => {
      active = false;
      for (const url of thumbUrlsRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      thumbUrlsRef.current.clear();
    };
  }, [attachThumbnailUrls]);

  // Mirror state machine to document.body dataset for accessibility & verification
  useEffect(() => {
    document.body.dataset.state = locked ? 'title' : 'playing';
    document.body.dataset.cameraMode = cameraMode;
    document.body.dataset.terminal = terminalOpen ? 'open' : 'closed';
  }, [locked, cameraMode, terminalOpen]);

  // Keep Web Audio synth mute state synced
  useEffect(() => {
    vaultAudio.setMuted(playback.isMuted);
  }, [playback.isMuted]);

  // Sync browser fullscreen state (standard + WebKit prefix)
  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const currentlyFs = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
    vaultAudio.playRelaySwitch();
    if (currentlyFs) {
      Promise.resolve(
        document.exitFullscreen ? document.exitFullscreen() : doc.webkitExitFullscreen?.(),
      ).catch(() => {});
    } else {
      Promise.resolve(
        rootEl.requestFullscreen ? rootEl.requestFullscreen() : rootEl.webkitRequestFullscreen?.(),
      ).catch(() => {});
    }
  }, []);

  const activeIndex = useMemo(
    () => mediaItems.findIndex((m) => m.id === playback.activeId),
    [mediaItems, playback.activeId],
  );
  const activeMedia = activeIndex >= 0 ? mediaItems[activeIndex] : null;

  const stepMedia = useCallback(
    (delta: number) => {
      if (mediaItems.length === 0) return;
      vaultAudio.playRelaySwitch();
      setPlayback((prev) => {
        const idx = mediaItems.findIndex((m) => m.id === prev.activeId);
        const start = idx >= 0 ? idx : 0;
        const nextIdx = (start + delta + mediaItems.length) % mediaItems.length;
        return {
          ...prev,
          activeId: mediaItems[nextIdx].id,
          isPlaying: true,
          currentTime: 0,
          duration: mediaItems[nextIdx].duration ?? 0,
        };
      });
    },
    [mediaItems],
  );

  // Auto-slideshow interval for photos
  useEffect(() => {
    if (
      locked ||
      !playback.autoSlideshow ||
      !playback.isPlaying ||
      mediaItems.length <= 1 ||
      activeMedia?.kind === 'video'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      stepMedia(1);
    }, playback.slideshowIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [
    locked,
    playback.autoSlideshow,
    playback.isPlaying,
    playback.slideshowIntervalSec,
    mediaItems.length,
    activeMedia?.kind,
    stepMedia,
  ]);

  // Global keyboard shortcuts while inside the unlocked vault
  useEffect(() => {
    if (locked) return;

    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && terminalOpen) {
        e.preventDefault();
        setTerminalOpen(false);
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        vaultAudio.playRelaySwitch();
        setTerminalOpen((open) => !open);
        return;
      }

      if (isTypingTarget(e.target)) return;

      if (terminalOpen) return;

      const lower = e.key.toLowerCase();
      if (lower === 'e' && nearTerminal) {
        e.preventDefault();
        vaultAudio.playRelaySwitch();
        setTerminalOpen(true);
      } else if (lower === 'c') {
        e.preventDefault();
        vaultAudio.playRelaySwitch();
        setCameraMode((m) => (m === 'cinema' ? 'freeroam' : 'cinema'));
      } else if (lower === 'h') {
        e.preventDefault();
        setDockCollapsed((c) => !c);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (mediaItems.length > 0) {
          vaultAudio.playRelaySwitch();
          setPlayback((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepMedia(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepMedia(-1);
      } else if (lower === 'm') {
        e.preventDefault();
        setPlayback((prev) => ({ ...prev, isMuted: !prev.isMuted }));
      } else if (lower === 'f') {
        e.preventDefault();
        handleToggleFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locked, terminalOpen, nearTerminal, mediaItems.length, stepMedia, handleToggleFullscreen]);

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setIsUploading(true);
      setUploadNotice('Compressing & encrypting media into IndexedDB vault...');
      try {
        const { items, skipped } = await processUploadedFiles(files);
        if (items.length > 0) {
          await saveMediaItems(items);
          const previews = attachThumbnailUrls(items);
          setMediaItems((prev) => [...prev, ...previews]);
          setPlayback((prev) => ({
            ...prev,
            activeId: prev.activeId ?? previews[0].id,
            isPlaying: true,
          }));
          const savedBytes = items.reduce(
            (acc, it) => acc + Math.max(0, it.originalSize - it.compressedSize),
            0,
          );
          const skipSuffix = skipped.length > 0 ? ` (${skipped.length} unsupported skipped)` : '';
          setUploadNotice(
            `Archived ${items.length} file${items.length === 1 ? '' : 's'} · Saved ${formatBytes(savedBytes)} via WebP compression${skipSuffix}`,
          );
          vaultAudio.playRelaySwitch();
        } else {
          setUploadNotice('No supported JPG, PNG, WebP, MP4, or WebM files were detected.');
        }
      } catch {
        setUploadNotice('Failed to process uploaded files.');
      } finally {
        setIsUploading(false);
      }
    },
    [attachThumbnailUrls],
  );

  const handleLoadSampleReel = useCallback(async () => {
    setIsUploading(true);
    setUploadNotice('Synthesizing 3 archival cinema plates & running WebP compressor...');
    try {
      const items = await generateSampleArchiveReel();
      await saveMediaItems(items);
      const previews = attachThumbnailUrls(items);
      setMediaItems((prev) => [...prev, ...previews]);
      setPlayback((prev) => ({
        ...prev,
        activeId: previews[0].id,
        isPlaying: true,
      }));
      const savedBytes = items.reduce(
        (acc, it) => acc + Math.max(0, it.originalSize - it.compressedSize),
        0,
      );
      setUploadNotice(
        `Sample Cinema Reel loaded (${items.length} plates) · Saved ${formatBytes(savedBytes)} via WebP compression`,
      );
      vaultAudio.playRelaySwitch();
    } catch {
      setUploadNotice('Unable to synthesize sample reel.');
    } finally {
      setIsUploading(false);
    }
  }, [attachThumbnailUrls]);

  const handleDeleteMedia = useCallback(async (id: string) => {
    await deleteMediaItemById(id).catch(() => {});
    const oldUrl = thumbUrlsRef.current.get(id);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      thumbUrlsRef.current.delete(id);
    }
    setMediaItems((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      setPlayback((pb) => {
        if (pb.activeId !== id) return pb;
        return {
          ...pb,
          activeId: remaining.length > 0 ? remaining[0].id : null,
          currentTime: 0,
          duration: remaining[0]?.duration ?? 0,
        };
      });
      return remaining;
    });
    vaultAudio.playRelaySwitch();
  }, []);

  const handleClearArchive = useCallback(async () => {
    await clearAllMediaItems().catch(() => {});
    for (const url of thumbUrlsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    thumbUrlsRef.current.clear();
    setMediaItems([]);
    setPlayback((prev) => ({ ...prev, activeId: null, currentTime: 0, duration: 0 }));
    setUploadNotice('Local IndexedDB vault cleared.');
    vaultAudio.playRelaySwitch();
  }, []);

  const handleUpdatePin = useCallback(
    (currentPin: string, nextPin: string) => {
      if (!verifyPin(currentPin, settings.pin)) {
        vaultAudio.playPinError();
        return { ok: false, message: 'Current PIN does not match.' };
      }
      const updated: VaultSettings = { ...settings, pin: nextPin };
      setSettings(updated);
      saveVaultSettings(updated).catch(() => {});
      vaultAudio.playRelaySwitch();
      return { ok: true, message: 'Vault passcode updated and persisted.' };
    },
    [settings],
  );

  const handleToggleBloom = useCallback(() => {
    setSettings((prev) => {
      const updated = { ...prev, bloomEnabled: !prev.bloomEnabled };
      saveVaultSettings(updated).catch(() => {});
      return updated;
    });
  }, []);

  const handleGpuDetected = useCallback((info: GpuDetectionResult) => {
    setGpuInfo(info);
    if (!info.isSoftwareGl) {
      setSettings((prev) => {
        if (prev.graphicsPreset !== 'auto') return prev;
        const resolved = resolveQualityConfig('auto', info);
        return {
          ...prev,
          bloomEnabled: resolved.bloomDefaultEnabled,
          shadowsEnabled: resolved.shadowsEnabled,
        };
      });
    }
  }, []);

  const handleChangeGraphicsPreset = useCallback(
    (graphicsPreset: GraphicsPreset) => {
      setSettings((prev) => {
        const refDetection: GpuDetectionResult =
          graphicsPreset === 'auto' && gpuInfo
            ? gpuInfo
            : {
                rendererName: gpuInfo?.rendererName ?? '',
                isSoftwareGl: false,
                isMobileGpu: false,
                isIntegratedGpu: false,
                isEntryDiscreteGpu: false,
                recommendedTier: gpuInfo?.recommendedTier ?? 'balanced',
              };
        const resolved = resolveQualityConfig(graphicsPreset, refDetection);
        const updated: VaultSettings = {
          ...prev,
          graphicsPreset,
          bloomEnabled: resolved.bloomDefaultEnabled,
          shadowsEnabled: resolved.shadowsEnabled,
        };
        saveVaultSettings(updated).catch(() => {});
        return updated;
      });
      vaultAudio.playRelaySwitch();
    },
    [gpuInfo],
  );

  const handleToggleShadows = useCallback(() => {
    setSettings((prev) => {
      const updated = { ...prev, shadowsEnabled: !prev.shadowsEnabled };
      saveVaultSettings(updated).catch(() => {});
      return updated;
    });
    vaultAudio.playRelaySwitch();
  }, []);

  const handleVirtualMove = useCallback((forward: number, right: number) => {
    viewportRef.current?.setVirtualMove(forward, right);
  }, []);

  const handleChangeSlideshowInterval = useCallback((sec: number) => {
    setPlayback((prev) => ({ ...prev, slideshowIntervalSec: sec }));
    setSettings((prev) => {
      const updated = { ...prev, slideshowIntervalSec: sec };
      saveVaultSettings(updated).catch(() => {});
      return updated;
    });
  }, []);

  const handleVideoTimeUpdate = useCallback((currentTime: number, duration: number) => {
    setPlayback((prev) => ({ ...prev, currentTime, duration }));
  }, []);

  const handleVideoEnded = useCallback(() => {
    if (playback.autoSlideshow && mediaItems.length > 1) {
      stepMedia(1);
    }
  }, [playback.autoSlideshow, mediaItems.length, stepMedia]);

  const handlePlayStateChange = useCallback((isPlaying: boolean) => {
    setPlayback((prev) => ({ ...prev, isPlaying }));
  }, []);

  const handleRequestExitCinemaSeat = useCallback(() => {
    setCameraMode('freeroam');
  }, []);

  const handleUnlock = useCallback(() => {
    setLocked(false);
    setCameraMode('freeroam');
  }, []);

  const handleLockVault = useCallback(() => {
    viewportRef.current?.exitPointerLock();
    setTerminalOpen(false);
    setCameraMode('freeroam');
    setLocked(true);
    vaultAudio.playRelaySwitch();
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#06080b] select-none">
      {/* Persistent Isolated 3D WebGL Vault Viewport */}
      <VaultViewport
        ref={viewportRef}
        locked={locked}
        cameraMode={cameraMode}
        terminalOpen={terminalOpen}
        activeMedia={activeMedia}
        isPlaying={playback.isPlaying}
        volume={playback.volume}
        isMuted={playback.isMuted}
        loop={playback.loop}
        aspectFit={playback.aspectFit}
        bloomEnabled={settings.bloomEnabled}
        graphicsPreset={settings.graphicsPreset}
        shadowsEnabled={settings.shadowsEnabled}
        onGpuDetected={handleGpuDetected}
        onNearTerminalChange={setNearTerminal}
        onPointerLockChange={setPointerLocked}
        onRequestExitCinemaSeat={handleRequestExitCinemaSeat}
        onVideoTimeUpdate={handleVideoTimeUpdate}
        onVideoEnded={handleVideoEnded}
        onPlayStateChange={handlePlayStateChange}
      />

      {/* Startup Secret 4-Digit PIN Access Overlay */}
      {locked && <PinLockOverlay expectedPin={settings.pin} onUnlock={handleUnlock} />}

      {/* Unlocked Diegetic HUD & Collapsible Bottom Control Dock */}
      {!locked && !terminalOpen && (
        <VaultHudDock
          cameraMode={cameraMode}
          pointerLocked={pointerLocked}
          nearTerminal={nearTerminal && !terminalOpen}
          dockCollapsed={dockCollapsed}
          activeMedia={activeMedia}
          mediaCount={mediaItems.length}
          activeIndex={activeIndex}
          isPlaying={playback.isPlaying}
          currentTime={playback.currentTime}
          duration={playback.duration}
          isMuted={playback.isMuted}
          onToggleDock={() => setDockCollapsed((c) => !c)}
          onToggleCameraMode={() => {
            vaultAudio.playRelaySwitch();
            setCameraMode((m) => (m === 'cinema' ? 'freeroam' : 'cinema'));
          }}
          onOpenTerminal={() => {
            vaultAudio.playRelaySwitch();
            setTerminalOpen(true);
          }}
          onRequestPointerLock={() => viewportRef.current?.requestPointerLock()}
          onTogglePlay={() => {
            if (mediaItems.length === 0) return;
            vaultAudio.playRelaySwitch();
            setPlayback((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
          }}
          onPrevMedia={() => stepMedia(-1)}
          onNextMedia={() => stepMedia(1)}
          onToggleMute={() => setPlayback((prev) => ({ ...prev, isMuted: !prev.isMuted }))}
          onLockVault={handleLockVault}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          onVirtualMove={handleVirtualMove}
        />
      )}

      {/* Vault Archive Terminal Modal */}
      {!locked && terminalOpen && (
        <VaultTerminalModal
          mediaItems={mediaItems}
          playback={playback}
          settings={settings}
          gpuInfo={gpuInfo}
          isUploading={isUploading}
          uploadNotice={uploadNotice}
          onClose={() => setTerminalOpen(false)}
          onUploadFiles={handleUploadFiles}
          onLoadSampleReel={handleLoadSampleReel}
          onSelectMedia={(id) => {
            vaultAudio.playRelaySwitch();
            setPlayback((prev) => ({
              ...prev,
              activeId: id,
              isPlaying: true,
              currentTime: 0,
            }));
          }}
          onDeleteMedia={handleDeleteMedia}
          onClearArchive={handleClearArchive}
          onTogglePlay={() => {
            if (mediaItems.length === 0) return;
            vaultAudio.playRelaySwitch();
            setPlayback((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
          }}
          onPrevMedia={() => stepMedia(-1)}
          onNextMedia={() => stepMedia(1)}
          onSeekVideo={(sec) => {
            viewportRef.current?.seekVideo(sec);
            setPlayback((prev) => ({ ...prev, currentTime: sec }));
          }}
          onChangeVolume={(vol) =>
            setPlayback((prev) => ({ ...prev, volume: vol, isMuted: vol === 0 }))
          }
          onToggleMute={() => setPlayback((prev) => ({ ...prev, isMuted: !prev.isMuted }))}
          onToggleLoop={() => setPlayback((prev) => ({ ...prev, loop: !prev.loop }))}
          onToggleSlideshow={() =>
            setPlayback((prev) => ({ ...prev, autoSlideshow: !prev.autoSlideshow }))
          }
          onChangeSlideshowInterval={handleChangeSlideshowInterval}
          onChangeAspectFit={(fit: AspectFitMode) =>
            setPlayback((prev) => ({ ...prev, aspectFit: fit }))
          }
          onUpdatePin={handleUpdatePin}
          onToggleBloom={handleToggleBloom}
          onChangeGraphicsPreset={handleChangeGraphicsPreset}
          onToggleShadows={handleToggleShadows}
        />
      )}
    </main>
  );
}
