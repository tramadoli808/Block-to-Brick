import React, { useEffect, useRef, useState } from 'react';

interface SplashScreenProps {
  hasSavedRun: boolean;
  devMode: boolean;
  onToggleDevMode: () => boolean;
  onContinue: () => void;
  onNewRun: () => void;
  children?: React.ReactNode;
}

const DEV_TAP_TARGET = 7;
const DEV_TAP_RESET_MS = 2200;

export const SplashScreen: React.FC<SplashScreenProps> = ({
  hasSavedRun,
  devMode: _devMode,
  onToggleDevMode,
  onContinue,
  onNewRun,
  children,
}) => {
  const [confirmNewRun, setConfirmNewRun] = useState(false);
  const [sweep, setSweep] = useState<{ mode: 'on' | 'off'; nonce: number } | null>(null);

  const tapCountRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);
  const sweepTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      if (sweepTimerRef.current !== null) window.clearTimeout(sweepTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && confirmNewRun) {
        setConfirmNewRun(false);
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && !confirmNewRun) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' || activeTag === 'INPUT') return;
        e.preventDefault();
        onContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmNewRun, onContinue]);

  const handleTitleTap = () => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);

    const nextCount = tapCountRef.current + 1;
    if (nextCount >= DEV_TAP_TARGET) {
      tapCountRef.current = 0;
      const nextEnabled = onToggleDevMode();
      setSweep({ mode: nextEnabled ? 'on' : 'off', nonce: Date.now() });
      if (sweepTimerRef.current !== null) window.clearTimeout(sweepTimerRef.current);
      sweepTimerRef.current = window.setTimeout(
        () => setSweep(null),
        nextEnabled ? 960 : 800
      );
      return;
    }

    tapCountRef.current = nextCount;
    resetTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, DEV_TAP_RESET_MS);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen items-center justify-center overflow-hidden bg-[#0a0a0c]"
      role="dialog"
      aria-modal="true"
      aria-label="Block to Brick"
    >
      {/* Live gently-panning pixel city backdrop */}
      <div className="pointer-events-none absolute inset-0">{children}</div>

      {/* Measured dark vignette scrim for effortless contrast over shifting city lights */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, rgba(10,10,12,0.74) 0%, rgba(10,10,12,0.52) 48%, rgba(10,10,12,0.88) 100%)',
        }}
      />

      {/* Minimal centered title lockup */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <div className="relative inline-block">
          <h1
            onClick={handleTitleTap}
            className="cursor-default text-[#ecebe4] select-none tracking-[0.04em]"
            style={{
              fontFamily: "'VT323', ui-monospace, monospace",
              fontSize: 'clamp(3.6rem, 9.5vw, 6.8rem)',
              lineHeight: 0.94,
              textShadow: '0 6px 28px rgba(0,0,0,0.88), 0 2px 0 rgba(10,10,12,0.95)',
              textWrap: 'balance',
            }}
          >
            Block to Brick
          </h1>
          {sweep && (
            <span
              key={sweep.nonce}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 select-none tracking-[0.04em] ${
                sweep.mode === 'on' ? 'splash-sweep-on' : 'splash-sweep-off'
              }`}
              style={{
                fontFamily: "'VT323', ui-monospace, monospace",
                fontSize: 'clamp(3.6rem, 9.5vw, 6.8rem)',
                lineHeight: 0.94,
                textWrap: 'balance',
              }}
            >
              Block to Brick
            </span>
          )}
        </div>

        <div className="mt-8 flex min-h-[48px] flex-wrap items-center justify-center gap-3">
          {!confirmNewRun ? (
            <>
              <button
                type="button"
                onClick={onContinue}
                className="h-11 min-w-[144px] border border-[#ecebe4] bg-[#ecebe4] px-7 font-mono text-[13px] font-semibold tracking-wide text-[#0a0a0c] transition-colors duration-150 hover:border-[#d6a754] hover:bg-[#d6a754] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d6a754] whitespace-nowrap"
              >
                {hasSavedRun ? 'Continue' : 'Play'}
              </button>
              {hasSavedRun && (
                <button
                  type="button"
                  onClick={() => setConfirmNewRun(true)}
                  className="h-11 min-w-[132px] border border-[#262632] bg-[#111115]/90 px-6 font-mono text-[13px] font-medium tracking-wide text-[#c4c1b8] transition-colors duration-150 hover:border-[#d8d4c8] hover:text-[#ecebe4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d8d4c8] whitespace-nowrap"
                >
                  New Run
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2.5 border border-[#262632] bg-[#111115]/95 px-4 py-2.5">
              <span className="font-mono text-[12px] text-[#d8d4c8] whitespace-nowrap">
                Replace current run?
              </span>
              <button
                type="button"
                onClick={() => {
                  setConfirmNewRun(false);
                  onNewRun();
                }}
                className="h-9 border border-[#b23a3a] bg-[#2a1414] px-4 font-mono text-[12px] font-semibold text-[#f4b0b0] transition-colors duration-150 hover:border-[#d96363] hover:bg-[#3a1a1a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d96363] whitespace-nowrap"
              >
                Start Fresh
              </button>
              <button
                type="button"
                onClick={() => setConfirmNewRun(false)}
                className="h-9 border border-[#262632] bg-[#0a0a0c] px-4 font-mono text-[12px] text-[#9896a3] transition-colors duration-150 hover:border-[#d8d4c8] hover:text-[#ecebe4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d8d4c8] whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
