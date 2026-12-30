import { useRef, useState } from 'react';
import {
  Film,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AspectFitMode,
  VaultMediaPreview,
  VaultPlaybackState,
  VaultSettings,
} from '../types/vault';
import type { GpuDetectionResult, GraphicsPreset } from '../utils/gpuProfile';
import { resolveQualityConfig } from '../utils/gpuProfile';
import {
  formatBytes,
  formatTimecode,
  isValidPinFormat,
  summarizeCompression,
} from '../utils/vaultMath';

type TerminalTab = 'archive' | 'playback' | 'security';

interface VaultTerminalModalProps {
  mediaItems: VaultMediaPreview[];
  playback: VaultPlaybackState;
  settings: VaultSettings;
  gpuInfo: GpuDetectionResult | null;
  isUploading: boolean;
  uploadNotice: string | null;
  onClose: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onLoadSampleReel: () => void;
  onSelectMedia: (id: string | null) => void;
  onDeleteMedia: (id: string) => void;
  onClearArchive: () => void;
  onTogglePlay: () => void;
  onPrevMedia: () => void;
  onNextMedia: () => void;
  onSeekVideo: (seconds: number) => void;
  onChangeVolume: (volume: number) => void;
  onToggleMute: () => void;
  onToggleLoop: () => void;
  onToggleSlideshow: () => void;
  onChangeSlideshowInterval: (sec: number) => void;
  onChangeAspectFit: (fit: AspectFitMode) => void;
  onUpdatePin: (currentPin: string, nextPin: string) => { ok: boolean; message: string };
  onToggleBloom: () => void;
  onChangeGraphicsPreset: (preset: GraphicsPreset) => void;
  onToggleShadows: () => void;
}

export function VaultTerminalModal({
  mediaItems,
  playback,
  settings,
  gpuInfo,
  isUploading,
  uploadNotice,
  onClose,
  onUploadFiles,
  onLoadSampleReel,
  onSelectMedia,
  onDeleteMedia,
  onClearArchive,
  onTogglePlay,
  onPrevMedia,
  onNextMedia,
  onSeekVideo,
  onChangeVolume,
  onToggleMute,
  onToggleLoop,
  onToggleSlideshow,
  onChangeSlideshowInterval,
  onChangeAspectFit,
  onUpdatePin,
  onToggleBloom,
  onChangeGraphicsPreset,
  onToggleShadows,
}: VaultTerminalModalProps) {
  const [activeTab, setActiveTab] = useState<TerminalTab>('archive');
  const [isDragOver, setIsDragOver] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinFeedback, setPinFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeMedia = mediaItems.find((m) => m.id === playback.activeId) ?? null;
  const summary = summarizeCompression(mediaItems);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPinFormat(currentPinInput) || !isValidPinFormat(newPinInput)) {
      setPinFeedback({ ok: false, text: 'Both current and new PINs must be exactly 4 digits.' });
      return;
    }
    const result = onUpdatePin(currentPinInput, newPinInput);
    setPinFeedback({ ok: result.ok, text: result.message });
    if (result.ok) {
      setCurrentPinInput('');
      setNewPinInput('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 md:p-6 bg-black/72"
      role="dialog"
      aria-modal="true"
      aria-label="Vault Archive Terminal"
    >
      <div className="w-full max-w-[960px] max-h-[88vh] flex flex-col bg-[#0a0d13]/98 border border-white/14 shadow-[0_28px_80px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Terminal Header Bar */}
        <header className="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-5 sm:py-4 border-b border-white/10 bg-[#0d1118]">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-2xl font-bold tracking-[0.1em] sm:tracking-[0.12em] text-slate-100 leading-none truncate">
              VAULT ARCHIVE TERMINAL
            </h2>
            <p className="mt-1 text-[11px] sm:text-xs text-slate-400 font-mono-tech truncate">
              IndexedDB Local Vault · {mediaItems.length} Stored ·{' '}
              {formatBytes(summary.totalCompressedBytes)} Used
              {summary.totalSavedBytes > 0 && (
                <span className="text-amber-400">
                  {' '}
                  · {summary.overallSavingsPercent}% Compressed
                </span>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Vault Terminal"
            className="h-9 px-2.5 sm:px-3 flex items-center gap-1.5 border border-white/12 bg-[#131822] text-xs font-medium text-slate-300 hover:border-amber-500/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Close</span>
            <span className="hidden sm:inline">[Esc]</span>
          </button>
        </header>

        {/* Functional Tab Navigation */}
        <div
          role="tablist"
          aria-label="Terminal Sections"
          className="flex items-center gap-1 px-3.5 sm:px-5 py-2.5 border-b border-white/10 bg-[#0b0e14] overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'archive'}
            onClick={() => setActiveTab('archive')}
            className={`px-3.5 py-2 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'archive'
                ? 'bg-amber-500/18 text-amber-300 border border-amber-500/50'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            Archive Media ({mediaItems.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'playback'}
            onClick={() => setActiveTab('playback')}
            className={`px-3.5 py-2 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'playback'
                ? 'bg-amber-500/18 text-amber-300 border border-amber-500/50'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            Playback Deck
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            onClick={() => setActiveTab('security')}
            className={`px-3.5 py-2 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'security'
                ? 'bg-amber-500/18 text-amber-300 border border-amber-500/50'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Vault Security
          </button>
        </div>

        {/* Scrollable Content Pane */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5">
          {activeTab === 'archive' && (
            <>
              {/* Multi-File Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                className={`border border-dashed p-5 transition-colors ${
                  isDragOver
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-white/18 bg-[#0e121a]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                      <Upload className="w-4 h-4 text-amber-500" aria-hidden="true" />
                      <span>Upload Photos & Videos to Private Vault</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Drop multiple JPG, PNG, WebP, MP4, or WebM files. Photos auto-resize (max
                      1920px) and compress to WebP 0.78 quality in IndexedDB.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          onUploadFiles(e.target.files);
                          e.target.value = '';
                        }
                      }}
                      className="hidden"
                      aria-label="Select media files to upload"
                    />
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-4 bg-amber-500 text-[#07090c] text-xs font-semibold hover:bg-amber-400 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {isUploading ? 'Compressing...' : 'Select Files'}
                    </button>

                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={onLoadSampleReel}
                      className="h-9 px-3.5 flex items-center gap-1.5 border border-white/15 bg-[#141a24] text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      Load Sample Reel
                    </button>
                  </div>
                </div>

                {uploadNotice && (
                  <p className="mt-3 text-xs font-mono-tech text-amber-300">{uploadNotice}</p>
                )}
              </div>

              {/* Compression Analytics Row */}
              {mediaItems.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-white/10 py-3.5">
                  <div>
                    <div className="text-[11px] text-slate-400">Original Footprint</div>
                    <div className="mt-0.5 font-mono-tech text-sm font-semibold text-slate-200">
                      {formatBytes(summary.totalOriginalBytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Vault Stored Size</div>
                    <div className="mt-0.5 font-mono-tech text-sm font-semibold text-slate-100">
                      {formatBytes(summary.totalCompressedBytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Space Saved</div>
                    <div className="mt-0.5 font-mono-tech text-sm font-semibold text-amber-400">
                      {formatBytes(summary.totalSavedBytes)} ({summary.overallSavingsPercent}%)
                    </div>
                  </div>
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => onSelectMedia(null)}
                      disabled={playback.activeId === null}
                      className="h-8 px-3 flex items-center gap-1.5 border border-white/12 bg-[#121721] text-xs text-slate-300 hover:border-amber-500/50 hover:text-white disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Tv className="w-3.5 h-3.5" aria-hidden="true" />
                      Standby Screen
                    </button>
                  </div>
                </div>
              )}

              {/* Media Gallery Grid */}
              {mediaItems.length === 0 ? (
                <div className="py-12 text-center border border-white/8 bg-[#0c1017]">
                  <Film className="w-8 h-8 text-slate-600 mx-auto mb-3" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-200">
                    Vault Storage Empty — Screen in CRT Standby
                  </p>
                  <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
                    Upload local photos or videos above, or generate the 3-plate Sample Cinema Reel
                    to test live WebP compression and dynamic 3D room bounce lighting.
                  </p>
                </div>
              ) : (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                  data-testid="vault-media-grid"
                >
                  {mediaItems.map((item) => {
                    const isSelected = item.id === playback.activeId;
                    return (
                      <article
                        key={item.id}
                        className={`border transition-colors bg-[#0d1118] flex flex-col overflow-hidden ${
                          isSelected
                            ? 'border-amber-500 shadow-[0_0_0_1px_rgba(245,158,11,0.35)]'
                            : 'border-white/10 hover:border-white/25'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectMedia(item.id)}
                          aria-label={`Project ${item.title} onto cinema screen`}
                          className="relative aspect-video w-full bg-[#06080c] overflow-hidden cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-amber-500"
                        >
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-2.5 py-2 flex items-center justify-between text-[11px] font-mono-tech text-slate-200">
                            <span className="flex items-center gap-1">
                              {item.kind === 'video' ? (
                                <Film className="w-3 h-3 text-amber-400" aria-hidden="true" />
                              ) : (
                                <ImageIcon className="w-3 h-3 text-amber-400" aria-hidden="true" />
                              )}
                              {item.kind === 'video'
                                ? formatTimecode(item.duration || 0)
                                : `${item.width}×${item.height}`}
                            </span>
                            {isSelected && (
                              <span className="text-amber-400 font-semibold">ON SCREEN</span>
                            )}
                          </div>
                        </button>

                        <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3
                              className="text-xs font-semibold text-slate-100 truncate"
                              title={item.title}
                            >
                              {item.title}
                            </h3>
                            <button
                              type="button"
                              onClick={() => onDeleteMedia(item.id)}
                              aria-label={`Delete ${item.title}`}
                              className="p-1 text-slate-400 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-[11px] font-mono-tech text-slate-400 flex items-center justify-between gap-2">
                            <span>
                              {formatBytes(item.originalSize)} → {formatBytes(item.compressedSize)}
                            </span>
                            {item.kind === 'image' ? (
                              <span className="text-amber-400">-{item.savingsPercent}%</span>
                            ) : (
                              <span>Video Blob</span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'playback' && (
            <div className="space-y-6">
              {/* Now Playing Deck */}
              <div className="border border-white/10 bg-[#0d1118] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400">Active 3D Projection</div>
                    <div className="mt-0.5 text-base font-semibold text-slate-100">
                      {activeMedia ? activeMedia.title : 'Vault Standby — No Signal'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onPrevMedia}
                      disabled={mediaItems.length === 0}
                      aria-label="Previous archive item"
                      className="h-9 px-3 border border-white/12 bg-[#131822] text-slate-200 hover:border-amber-500/50 disabled:opacity-40 cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      disabled={mediaItems.length === 0}
                      aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                      className="h-9 px-4 flex items-center gap-2 bg-amber-500 text-[#07090c] text-xs font-semibold hover:bg-amber-400 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      {playback.isPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" aria-hidden="true" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" /> Play
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onNextMedia}
                      disabled={mediaItems.length === 0}
                      aria-label="Next archive item"
                      className="h-9 px-3 border border-white/12 bg-[#131822] text-slate-200 hover:border-amber-500/50 disabled:opacity-40 cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Video Seek Bar */}
                {activeMedia?.kind === 'video' ? (
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    <div className="flex justify-between text-xs font-mono-tech text-slate-400">
                      <span>{formatTimecode(playback.currentTime)}</span>
                      <span>{formatTimecode(playback.duration || activeMedia.duration || 0)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.1, playback.duration || activeMedia.duration || 1)}
                      step={0.1}
                      value={Math.min(
                        playback.currentTime,
                        playback.duration || activeMedia.duration || 1,
                      )}
                      onChange={(e) => onSeekVideo(Number(e.target.value))}
                      aria-label="Seek video timeline"
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 pt-2 border-t border-white/10">
                    {activeMedia
                      ? 'Displaying high-resolution WebP photograph directly on the 3D screen. Enable Auto-Slideshow below to cycle through the archive.'
                      : 'Select any photo or video from Archive Media to activate the 3D cinema screen.'}
                  </p>
                )}
              </div>

              {/* Audio, Loop, Slideshow & Aspect Ratio Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-white/10 bg-[#0d1118] p-4 space-y-4">
                  <h3 className="text-xs font-semibold text-slate-200">Audio & Transport</h3>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onToggleMute}
                      aria-label={playback.isMuted ? 'Unmute volume' : 'Mute volume'}
                      className="w-9 h-9 flex items-center justify-center border border-white/12 bg-[#131822] text-slate-200 hover:border-amber-500/50 cursor-pointer shrink-0"
                    >
                      {playback.isMuted ? (
                        <VolumeX className="w-4 h-4 text-red-400" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-amber-400" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={playback.isMuted ? 0 : playback.volume}
                      onChange={(e) => onChangeVolume(Number(e.target.value))}
                      aria-label="Master volume"
                      className="flex-1 accent-amber-500 cursor-pointer"
                    />
                    <span className="font-mono-tech text-xs text-slate-300 w-10 text-right">
                      {Math.round((playback.isMuted ? 0 : playback.volume) * 100)}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/8">
                    <span className="text-xs text-slate-300">Loop Current Video</span>
                    <button
                      type="button"
                      onClick={onToggleLoop}
                      aria-pressed={playback.loop}
                      className={`h-8 px-3 flex items-center gap-1.5 border text-xs font-medium cursor-pointer transition-colors ${
                        playback.loop
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-white/12 bg-[#131822] text-slate-400 hover:text-white'
                      }`}
                    >
                      <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                      {playback.loop ? 'Loop On' : 'Loop Off'}
                    </button>
                  </div>
                </div>

                <div className="border border-white/10 bg-[#0d1118] p-4 space-y-4">
                  <h3 className="text-xs font-semibold text-slate-200">
                    Projection Framing & Slideshow
                  </h3>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-300">3D Screen Aspect Ratio</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onChangeAspectFit('contain')}
                        aria-pressed={playback.aspectFit === 'contain'}
                        className={`h-8 px-3 flex items-center gap-1.5 border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                          playback.aspectFit === 'contain'
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-white/12 bg-[#131822] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Letterbox Fit
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeAspectFit('cover')}
                        aria-pressed={playback.aspectFit === 'cover'}
                        className={`h-8 px-3 flex items-center gap-1.5 border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                          playback.aspectFit === 'cover'
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-white/12 bg-[#131822] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Crop Fill
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/8">
                    <div>
                      <div className="text-xs text-slate-300">Auto-Slideshow</div>
                      <div className="text-[11px] font-mono-tech text-slate-400">
                        Advance every {playback.slideshowIntervalSec}s
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={playback.slideshowIntervalSec}
                        onChange={(e) => onChangeSlideshowInterval(Number(e.target.value))}
                        aria-label="Slideshow interval in seconds"
                        className="h-8 px-2 bg-[#131822] border border-white/12 text-xs font-mono-tech text-slate-200 cursor-pointer"
                      >
                        <option value={5}>5s</option>
                        <option value={8}>8s</option>
                        <option value={12}>12s</option>
                        <option value={20}>20s</option>
                      </select>
                      <button
                        type="button"
                        onClick={onToggleSlideshow}
                        aria-pressed={playback.autoSlideshow}
                        className={`h-8 px-3 border text-xs font-medium cursor-pointer transition-colors ${
                          playback.autoSlideshow
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-white/12 bg-[#131822] text-slate-400 hover:text-white'
                        }`}
                      >
                        {playback.autoSlideshow ? 'Active' : 'Off'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Change Vault Passcode Form */}
              <form
                onSubmit={handlePinSubmit}
                className="border border-white/10 bg-[#0d1118] p-5 space-y-4"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Update Vault Passcode</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Change the 4-digit PIN required to unlock the underground cinema door.
                  </p>
                </div>

                <div className="space-y-3">
                  <label className="block">
                    <span className="text-xs text-slate-300">Current 4-Digit PIN</span>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={currentPinInput}
                      onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="mt-1.5 w-full h-10 px-3 bg-[#070a0f] border border-white/14 font-mono-tech text-sm tracking-[0.4em] text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs text-slate-300">New 4-Digit PIN</span>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPinInput}
                      onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="mt-1.5 w-full h-10 px-3 bg-[#070a0f] border border-white/14 font-mono-tech text-sm tracking-[0.4em] text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </label>
                </div>

                {pinFeedback && (
                  <p
                    role="status"
                    className={`text-xs ${pinFeedback.ok ? 'text-amber-300' : 'text-red-400'}`}
                  >
                    {pinFeedback.text}
                  </p>
                )}

                <button
                  type="submit"
                  className="h-9 px-4 bg-amber-500 text-[#07090c] text-xs font-semibold hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  Save New Passcode
                </button>
              </form>

              {/* Visual Post-Processing, Intel UHD GPU Optimization & Storage Hygiene */}
              <div className="border border-white/10 bg-[#0d1118] p-5 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      GPU Performance & Optical Rig
                    </h3>
                    {gpuInfo && (
                      <p className="mt-1 text-[11px] font-mono-tech text-slate-400 truncate" title={gpuInfo.rendererName}>
                        Active Tier: {resolveQualityConfig(settings.graphicsPreset, gpuInfo).label}
                      </p>
                    )}
                  </div>

                  {/* Graphics Quality Preset Selector */}
                  <div className="space-y-2 pt-1">
                    <div className="text-xs text-slate-300">Graphics Profile</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'mobile', label: 'Helio G99' },
                          { id: 'eco', label: 'Intel UHD' },
                          { id: 'balanced', label: 'RTX 2050' },
                          { id: 'high', label: 'High' },
                        ] as Array<{ id: GraphicsPreset; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeGraphicsPreset(opt.id)}
                          aria-pressed={settings.graphicsPreset === opt.id}
                          className={`h-8 px-2.5 border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                            settings.graphicsPreset === opt.id
                              ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                              : 'border-white/12 bg-[#131822] text-slate-400 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {settings.graphicsPreset === 'mobile'
                        ? 'Helio G99 (Mali-G57): 512px PBR textures, zero-cost optical LED/lens halos (no FBO flushes), 160 dust motes, and auto 60 FPS DRS.'
                        : settings.graphicsPreset === 'eco'
                          ? 'Intel UHD Max 60 FPS: 512px PBR textures, static baked 1024px shadows (0ms/frame), dual volumetric beam, optical glow halos, and auto 60 FPS DRS.'
                          : settings.graphicsPreset === 'balanced'
                            ? 'RTX 2050 (4GB): 1.25x pixel cap, static baked 1024px soft shadows, selective HDR bloom (glare-free), and auto DRS.'
                            : settings.graphicsPreset === 'high'
                              ? 'High: 1.75x pixel ratio, static soft shadows, selective HDR bloom, dual volumetric beams, and 400 drifting dust motes.'
                              : 'Auto detects Helio G99, Intel UHD, RTX 2050, or desktop GPUs and maximizes visual quality while keeping 60 FPS via DRS.'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-2 border-y border-white/8">
                    <div>
                      <div className="text-xs text-slate-200">Full Post-Process Bloom</div>
                      <div className="text-[11px] text-slate-400">
                        Optical halos stay active at 0ms when off (fastest 60 FPS on Intel UHD & Helio G99)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleBloom}
                      aria-pressed={settings.bloomEnabled}
                      className={`h-8 px-3 border text-xs font-medium cursor-pointer transition-colors shrink-0 ${
                        settings.bloomEnabled
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-white/12 bg-[#131822] text-slate-400'
                      }`}
                    >
                      {settings.bloomEnabled ? 'Enabled' : 'Optical Only'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/8">
                    <div>
                      <div className="text-xs text-slate-200">Static Baked Soft Shadows</div>
                      <div className="text-[11px] text-slate-400">
                        Rendered once (0ms/frame) — crisp shadows even on Intel UHD & RTX 2050
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleShadows}
                      aria-pressed={settings.shadowsEnabled}
                      className={`h-8 px-3 border text-xs font-medium cursor-pointer transition-colors shrink-0 ${
                        settings.shadowsEnabled
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-white/12 bg-[#131822] text-slate-400'
                      }`}
                    >
                      {settings.shadowsEnabled ? 'Enabled' : 'Off'}
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10">
                  <div className="text-xs font-medium text-slate-200">Purge Local Vault</div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Permanently deletes all archived photos and videos from IndexedDB on this
                    browser.
                  </p>
                  {!confirmClear ? (
                    <button
                      type="button"
                      disabled={mediaItems.length === 0}
                      onClick={() => setConfirmClear(true)}
                      className="mt-3 h-8 px-3 border border-red-500/40 bg-red-950/25 text-xs font-medium text-red-300 hover:bg-red-950/45 disabled:opacity-40 cursor-pointer"
                    >
                      Clear All Stored Media
                    </button>
                  ) : (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClearArchive();
                          setConfirmClear(false);
                        }}
                        className="h-8 px-3 bg-red-600 text-white text-xs font-semibold hover:bg-red-500 cursor-pointer"
                      >
                        Confirm Purge ({mediaItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="h-8 px-3 border border-white/12 text-xs text-slate-300 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
