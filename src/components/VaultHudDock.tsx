import {
  Armchair,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  FolderArchive,
  Footprints,
  Lock,
  Maximize,
  Minimize,
  MousePointerClick,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CameraMode, VaultMediaPreview } from '../types/vault';
import { formatTimecode } from '../utils/vaultMath';

interface VaultHudDockProps {
  cameraMode: CameraMode;
  pointerLocked: boolean;
  nearTerminal: boolean;
  dockCollapsed: boolean;
  activeMedia: VaultMediaPreview | null;
  mediaCount: number;
  activeIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isMuted: boolean;
  onToggleDock: () => void;
  onToggleCameraMode: () => void;
  onOpenTerminal: () => void;
  onRequestPointerLock: () => void;
  onTogglePlay: () => void;
  onPrevMedia: () => void;
  onNextMedia: () => void;
  onToggleMute: () => void;
  onLockVault: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onVirtualMove: (forward: number, right: number) => void;
}

export function VaultHudDock({
  cameraMode,
  pointerLocked,
  nearTerminal,
  dockCollapsed,
  activeMedia,
  mediaCount,
  activeIndex,
  isPlaying,
  currentTime,
  duration,
  isMuted,
  onToggleDock,
  onToggleCameraMode,
  onOpenTerminal,
  onRequestPointerLock,
  onTogglePlay,
  onPrevMedia,
  onNextMedia,
  onToggleMute,
  onLockVault,
  isFullscreen,
  onToggleFullscreen,
  onVirtualMove,
}: VaultHudDockProps) {
  const activeLabel = activeMedia
    ? `${activeIndex + 1}/${mediaCount} · ${activeMedia.title}`
    : 'Standby · No Signal';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4 md:p-5">
      {/* Top-Left Minimal Brand & Quiet Unboxed Metadata */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <div className="pointer-events-auto bg-[#090c11]/88 border border-white/10 px-3 py-2 sm:px-4 sm:py-2.5 shadow-lg min-w-0">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm sm:text-lg font-bold tracking-[0.12em] sm:tracking-[0.14em] text-slate-100 whitespace-nowrap">
              THE VAULT CINEMA
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-400 font-mono-tech">
            <span>{cameraMode === 'cinema' ? 'Cinema Seat' : 'Free Roam'}</span>
            <span aria-hidden="true">·</span>
            <span>{mediaCount} {mediaCount === 1 ? 'Item' : 'Items'}</span>
            {pointerLocked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">Pointer Lock (Esc)</span>
              </>
            )}
          </div>
        </div>

        {/* Top-Right Utility Controls (First-Person Look, Fullscreen, Lock) */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          {cameraMode === 'freeroam' && !pointerLocked && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRequestPointerLock();
              }}
              aria-label="Enable first-person pointer lock look"
              className="hidden sm:flex items-center gap-1.5 h-9 px-3 bg-[#090c11]/88 border border-white/10 text-xs font-medium text-slate-300 hover:border-amber-500/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MousePointerClick className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              First-Person Look
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            title={isFullscreen ? 'Exit Fullscreen [F]' : 'Fullscreen [F]'}
            className={`h-9 w-9 sm:w-auto sm:px-3 flex items-center justify-center gap-1.5 bg-[#090c11]/88 border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isFullscreen
                ? 'border-amber-500/60 text-amber-300'
                : 'border-white/10 text-slate-300 hover:border-amber-500/50 hover:text-white'
            }`}
          >
            {isFullscreen ? (
              <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onLockVault();
            }}
            aria-label="Lock Vault"
            title="Lock Vault"
            className="h-9 px-2.5 sm:px-3 flex items-center gap-1.5 bg-[#090c11]/88 border border-white/10 text-xs font-medium text-slate-300 hover:border-amber-500/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            Lock
          </button>
        </div>
      </div>

      {/* Bottom Dock Stack (Mobile Touch Pad + Proximity Cue + Collapsible Unified Control Bar) */}
      <div className="flex flex-col items-center gap-2">
        {/* Compact Touch Walk Pad for Helio G99 / Mobile Free-Roam */}
        {cameraMode === 'freeroam' && !dockCollapsed && (
          <div
            className="md:hidden pointer-events-auto self-start grid grid-cols-3 gap-1 touch-none select-none"
            role="group"
            aria-label="Touch movement controls"
          >
            <div />
            <button
              type="button"
              tabIndex={-1}
              aria-label="Walk forward"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onVirtualMove(1, 0);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="w-10 h-10 flex items-center justify-center bg-[#090c11]/88 border border-white/14 text-slate-200 active:border-amber-500 active:bg-amber-500/20 active:text-amber-300 touch-none"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <div />
            <button
              type="button"
              tabIndex={-1}
              aria-label="Strafe left"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onVirtualMove(0, -1);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="w-10 h-10 flex items-center justify-center bg-[#090c11]/88 border border-white/14 text-slate-200 active:border-amber-500 active:bg-amber-500/20 active:text-amber-300 touch-none"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Walk backward"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onVirtualMove(-1, 0);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="w-10 h-10 flex items-center justify-center bg-[#090c11]/88 border border-white/14 text-slate-200 active:border-amber-500 active:bg-amber-500/20 active:text-amber-300 touch-none"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Strafe right"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onVirtualMove(0, 1);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="w-10 h-10 flex items-center justify-center bg-[#090c11]/88 border border-white/14 text-slate-200 active:border-amber-500 active:bg-amber-500/20 active:text-amber-300 touch-none"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {nearTerminal && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenTerminal();
            }}
            className="pointer-events-auto px-3.5 py-2 bg-[#0b0f15]/95 border border-amber-500/60 text-xs font-mono-tech text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer shadow-lg"
          >
            Tap or Press [E] · Vault Terminal
          </button>
        )}

        {/* Collapse / Expand Handle */}
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDock();
          }}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed ? 'Show controls dock' : 'Hide controls dock'}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 bg-[#090c11]/92 border border-white/12 text-[11px] font-mono-tech text-slate-300 hover:text-amber-300 hover:border-amber-500/40 transition-colors cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              Show Controls <span className="hidden sm:inline">[H]</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              Hide Controls <span className="hidden sm:inline">[H]</span>
            </>
          )}
        </button>

        {/* Unified Horizontal Bottom Control Dock (Zero Viewport Occlusion) */}
        {!dockCollapsed && (
          <div
            role="toolbar"
            aria-label="Vault Cinema Controls"
            className="pointer-events-auto w-full max-w-[920px] bg-[#090c11]/94 border border-white/12 px-2.5 py-2 sm:px-3 sm:py-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.7)] flex flex-wrap items-center justify-between gap-2 sm:gap-3"
          >
            {/* Transport + Now Playing Readout */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onPrevMedia();
                  }}
                  disabled={mediaCount === 0}
                  aria-label="Previous media"
                  title="Previous [Left Arrow]"
                  className="w-9 h-9 flex items-center justify-center border border-white/10 bg-[#10141c] text-slate-200 hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePlay();
                  }}
                  disabled={mediaCount === 0}
                  aria-label={isPlaying ? 'Pause playback' : 'Play media'}
                  title="Play / Pause [Space]"
                  className="w-9 h-9 flex items-center justify-center border border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onNextMedia();
                  }}
                  disabled={mediaCount === 0}
                  aria-label="Next media"
                  title="Next [Right Arrow]"
                  className="w-9 h-9 flex items-center justify-center border border-white/10 bg-[#10141c] text-slate-200 hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              <div className="min-w-0 px-2">
                <div className="text-xs font-medium text-slate-100 truncate" title={activeLabel}>
                  {activeLabel}
                </div>
                <div className="text-[11px] font-mono-tech text-slate-400 truncate">
                  {activeMedia?.kind === 'video'
                    ? `${formatTimecode(currentTime)} / ${formatTimecode(duration || activeMedia.duration || 0)}`
                    : activeMedia
                      ? `${activeMedia.width}×${activeMedia.height} · WebP`
                      : 'WASD Walk · Drag Look'}
                </div>
              </div>
            </div>

            {/* Primary Mode & Terminal Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                title="Mute [M]"
                className={`w-9 h-9 flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                  isMuted
                    ? 'border-red-500/50 bg-red-950/30 text-red-300'
                    : 'border-white/10 bg-[#10141c] text-slate-300 hover:border-amber-500/50 hover:text-white'
                }`}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleCameraMode();
                }}
                aria-pressed={cameraMode === 'cinema'}
                className={`h-9 px-2.5 sm:px-3.5 flex items-center gap-1.5 sm:gap-2 border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  cameraMode === 'cinema'
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-white/12 bg-[#10141c] text-slate-200 hover:border-amber-500/50 hover:text-white'
                }`}
              >
                {cameraMode === 'cinema' ? (
                  <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Armchair className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{cameraMode === 'cinema' ? 'Free Roam' : 'Cinema Seat'}</span>
                <span className="hidden sm:inline">[C]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenTerminal();
                }}
                className="h-9 px-3 sm:px-4 flex items-center gap-1.5 sm:gap-2 bg-amber-500 text-[#07090c] text-xs font-semibold hover:bg-amber-400 active:bg-amber-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Vault Terminal</span>
                <span className="hidden sm:inline">[Tab]</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
