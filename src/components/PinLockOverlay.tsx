import { useCallback, useEffect, useState } from 'react';
import { Delete, KeyRound, Lock } from 'lucide-react';
import { vaultAudio } from '../utils/audioSynth';
import { verifyPin } from '../utils/vaultMath';

interface PinLockOverlayProps {
  expectedPin: string;
  onUnlock: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['CLR', '0', 'DEL'],
];

export function PinLockOverlay({ expectedPin, onUnlock }: PinLockOverlayProps) {
  const [digits, setDigits] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const attemptUnlock = useCallback(
    (code: string) => {
      if (verifyPin(code, expectedPin)) {
        setErrorMsg(null);
        setUnlocking(true);
        vaultAudio.playVaultUnlock();
        window.setTimeout(() => {
          onUnlock();
        }, 320);
      } else {
        vaultAudio.playPinError();
        setErrorMsg('Access denied — invalid 4-digit passcode');
        setShaking(true);
        window.setTimeout(() => {
          setShaking(false);
          setDigits('');
        }, 380);
      }
    },
    [expectedPin, onUnlock],
  );

  const pushDigit = useCallback(
    (digit: string) => {
      if (unlocking) return;
      setErrorMsg(null);
      vaultAudio.playKeyClick(Number(digit) || 0);
      setDigits((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          window.setTimeout(() => attemptUnlock(next), 90);
        }
        return next;
      });
    },
    [attemptUnlock, unlocking],
  );

  const handleClear = useCallback(() => {
    if (unlocking) return;
    vaultAudio.playKeyClick(-2);
    setDigits('');
    setErrorMsg(null);
  }, [unlocking]);

  const handleBackspace = useCallback(() => {
    if (unlocking) return;
    vaultAudio.playKeyClick(-1);
    setDigits((prev) => prev.slice(0, -1));
    setErrorMsg(null);
  }, [unlocking]);

  const handlePrimarySubmit = useCallback(() => {
    if (unlocking) return;
    if (digits.length === 4) {
      attemptUnlock(digits);
    } else if (digits.length === 0 && expectedPin === '0000') {
      // Allow quick start with default factory PIN on Enter/Space or Unlock button click
      setDigits('0000');
      attemptUnlock('0000');
    } else {
      vaultAudio.playPinError();
      setErrorMsg('Enter all 4 passcode digits');
      setShaking(true);
      window.setTimeout(() => setShaking(false), 360);
    }
  }, [attemptUnlock, digits, expectedPin, unlocking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlePrimarySubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pushDigit, handleBackspace, handleClear, handlePrimarySubmit]);

  return (
    <div
      className={`fixed inset-0 z-30 flex flex-col justify-between p-6 md:p-10 transition-opacity duration-300 ${
        unlocking ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, rgba(6, 8, 12, 0.32) 0%, rgba(5, 7, 10, 0.88) 78%)',
      }}
    >
      {/* Top Safe Margin Brand Lockup */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <svg
            viewBox="0 0 36 36"
            className="w-8 h-8 text-amber-500 shrink-0"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="2"
              width="32"
              height="32"
              rx="3"
              fill="rgba(12, 15, 20, 0.9)"
              stroke="currentColor"
              strokeWidth="1.75"
            />
            <circle cx="18" cy="18" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
            <circle cx="18" cy="18" r="2.6" fill="currentColor" />
            <line x1="18" y1="8.5" x2="18" y2="14" stroke="currentColor" strokeWidth="1.75" />
            <line x1="18" y1="22" x2="18" y2="27.5" stroke="currentColor" strokeWidth="1.75" />
            <line x1="8.5" y1="18" x2="14" y2="18" stroke="currentColor" strokeWidth="1.75" />
            <line x1="22" y1="18" x2="27.5" y2="18" stroke="currentColor" strokeWidth="1.75" />
          </svg>
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-[0.14em] text-slate-100 leading-none">
              THE VAULT CINEMA
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Subterranean Archive · Private 3D Screening Chamber
            </p>
          </div>
        </div>
      </div>

      {/* Centered Minimalist Dark Terminal Keypad */}
      <div className="flex items-center justify-center my-auto">
        <section
          aria-label="Vault Passcode Entry"
          className={`w-full max-w-[360px] border border-white/12 bg-[#0a0d12]/94 shadow-[0_24px_64px_rgba(0,0,0,0.75)] p-6 ${
            shaking ? 'animate-pin-shake border-red-500/60' : ''
          }`}
        >
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-amber-500" aria-hidden="true" />
              <span className="font-display text-lg font-semibold tracking-wider text-slate-100">
                Vault Access Terminal
              </span>
            </div>
            <span className="font-mono-tech text-xs text-slate-400">
              {expectedPin === '0000' ? 'PIN 0000' : '4-DIGIT'}
            </span>
          </div>

          {/* 4-Digit Passcode Readout */}
          <div
            className="grid grid-cols-4 gap-3 my-5"
            aria-label="Entered passcode digits"
            data-testid="pin-slots"
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < digits.length;
              return (
                <div
                  key={idx}
                  className={`h-12 flex items-center justify-center border font-mono-tech text-xl transition-colors ${
                    errorMsg
                      ? 'border-red-500/60 bg-red-950/25 text-red-300'
                      : filled
                        ? 'border-amber-500/70 bg-amber-500/10 text-amber-300'
                        : 'border-white/12 bg-[#06080c] text-slate-600'
                  }`}
                >
                  {filled ? '•' : '—'}
                </div>
              );
            })}
          </div>

          {errorMsg ? (
            <p role="alert" className="text-xs text-red-400 text-center mb-4 min-h-[1rem]">
              {errorMsg}
            </p>
          ) : (
            <p className="text-xs text-slate-400 text-center mb-4 min-h-[1rem]">
              {expectedPin === '0000'
                ? 'Enter default passcode 0000 to disengage blast bolts'
                : 'Enter your 4-digit vault passcode'}
            </p>
          )}

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {KEYPAD_ROWS.flat().map((key) => {
              if (key === 'CLR') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear passcode"
                    className="h-12 border border-white/10 bg-[#10141c] text-xs font-mono-tech font-medium text-slate-300 hover:bg-[#171d28] hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-amber-500 cursor-pointer"
                  >
                    CLR
                  </button>
                );
              }
              if (key === 'DEL') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={handleBackspace}
                    aria-label="Delete last digit"
                    className="h-12 flex items-center justify-center border border-white/10 bg-[#10141c] text-slate-300 hover:bg-[#171d28] hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-amber-500 cursor-pointer"
                  >
                    <Delete className="w-4 h-4" />
                  </button>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => pushDigit(key)}
                  aria-label={`Digit ${key}`}
                  className="h-12 border border-white/10 bg-[#11161f] font-mono-tech text-lg font-medium text-slate-100 hover:border-amber-500/50 hover:bg-[#18202d] active:bg-amber-500/20 transition-colors focus-visible:outline-2 focus-visible:outline-amber-500 cursor-pointer"
                >
                  {key}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-start="true"
            onClick={handlePrimarySubmit}
            className="mt-4 w-full h-11 flex items-center justify-center gap-2 bg-amber-500 text-[#07090c] text-sm font-semibold tracking-wide hover:bg-amber-400 active:bg-amber-600 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            {digits.length === 0 && expectedPin === '0000' ? 'Unlock Vault (0000)' : 'Unlock Vault'}
          </button>
        </section>
      </div>

      {/* Bottom Safe Margin Single-Line Control Hint */}
      <div className="text-center text-xs text-slate-400 tracking-wide">
        WASD Move · Mouse Drag Look · C Cinema Seat · Tab Vault Terminal · Space Play/Pause
      </div>
    </div>
  );
}
