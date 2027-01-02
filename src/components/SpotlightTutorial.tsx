import React, { useCallback, useEffect, useId, useLayoutEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';

export type TutorialTabId = 'feed' | 'map' | 'people' | 'self' | 'city';

export interface TutorialStep {
  id: string;
  tourId: string;
  tab: TutorialTabId;
  title: string;
  body: string;
}

export const CORE_TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'meters',
    tourId: 'tour-meters',
    tab: 'map',
    title: 'Your Pulse & Bread',
    body: 'Keep Food, HP, and Heat in check up top. Cash is what you carry on the street; Bank money stays safer from sweeps and stick-ups.',
  },
  {
    id: 'map',
    tourId: 'tour-map',
    tab: 'map',
    title: 'Work the City Grid',
    body: 'Tap any block on the map to walk there, clock a shift, buy property, or check neighborhood turf. Yellow ◆ markers point to active monthly leads.',
  },
  {
    id: 'self',
    tourId: 'tour-self',
    tab: 'self',
    title: 'Stay Fed, Armed & Tied In',
    body: 'Open Self to grab hot meals, hit the gym, manage carried weapons or stashes, and check your Crew tab for gang politics.',
  },
  {
    id: 'people',
    tourId: 'tour-people',
    tab: 'people',
    title: 'Bonds, Family & Rivals',
    body: 'Everyone in town keeps score. Build loyalty with family, partners, and homies—or track rival sets before beef spills over.',
  },
  {
    id: 'feed',
    tourId: 'tour-feed',
    tab: 'feed',
    title: 'The Monthly Wire',
    body: 'Street events, monthly drama, and breaking alerts land here whenever new choices hit your block.',
  },
  {
    id: 'city',
    tourId: 'tour-city',
    tab: 'city',
    title: 'Jobs, Deeds & Regions',
    body: 'Browse steady work, real estate listings, classes, and the Regional Compass when you are ready to cross neighboring borders.',
  },
  {
    id: 'next-turn',
    tourId: 'tour-next-turn',
    tab: 'map',
    title: 'Roll to Next Month',
    body: 'Tap Next Turn once your moves are done. Each turn advances one month—settling rent and shifts while rolling new world drama.',
  },
];

interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
  isLargeRegion: boolean;
}

interface SpotlightTutorialProps {
  open: boolean;
  stepIndex: number;
  activeTab: TutorialTabId;
  onRequestTab: (tab: TutorialTabId) => void;
  onStepChange: (nextIndex: number) => void;
  onComplete: () => void;
  onSkip: () => void;
  regionEnabled?: boolean;
}

export const SpotlightTutorial: React.FC<SpotlightTutorialProps> = ({
  open,
  stepIndex,
  activeTab,
  onRequestTab,
  onStepChange,
  onComplete,
  onSkip,
  regionEnabled = true,
}) => {
  const maskId = useId();
  const safeIndex = Math.max(0, Math.min(CORE_TUTORIAL_STEPS.length - 1, stepIndex));
  const rawStep = CORE_TUTORIAL_STEPS[safeIndex];
  const step =
    rawStep.id === 'city' && !regionEnabled
      ? {
          ...rawStep,
          title: 'Jobs, Deeds & School',
          body: 'Browse steady work, real estate listings, and classes to grow your income and clean your record across the city.',
        }
      : rawStep;
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (!open) return;
    if (activeTab !== step.tab) {
      onRequestTab(step.tab);
    }
  }, [open, step.tab, activeTab, onRequestTab]);

  const measure = useCallback(() => {
    if (!open || typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ w: vw, h: vh });

    const el = document.querySelector(`[data-tour-id="${step.tourId}"]`) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      setRect(null);
      return;
    }

    const isLargeRegion = r.height > vh * 0.5 && r.width > vw * 0.5;
    const pad = isLargeRegion ? -10 : 5;
    const left = Math.max(4, r.left - pad);
    const top = Math.max(4, r.top - pad);
    const right = Math.min(vw - 4, r.right + pad);
    const bottom = Math.min(vh - 4, r.bottom + pad);
    setRect({
      left,
      top,
      width: Math.max(24, right - left),
      height: Math.max(24, bottom - top),
      isLargeRegion,
    });
  }, [open, step.tourId]);

  useLayoutEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => measure());
    const t = window.setTimeout(measure, 90);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, activeTab, safeIndex, measure]);

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === CORE_TUTORIAL_STEPS.length - 1;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) onComplete();
        else onStepChange(safeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (!isFirst) onStepChange(safeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isFirst, isLast, safeIndex, onStepChange, onComplete, onSkip]);

  if (!open) return null;

  const cardWidth = Math.min(340, Math.max(260, viewport.w - 24));
  const estCardHeight = 196;

  let cardLeft = Math.round((viewport.w - cardWidth) / 2);
  let cardTop = Math.round((viewport.h - estCardHeight) / 2);

  if (rect) {
    if (rect.isLargeRegion) {
      // Frame the map canvas: keep card anchored cleanly near the bottom-left inside the canvas
      cardLeft = Math.max(14, Math.min(viewport.w - cardWidth - 14, rect.left + 16));
      cardTop = Math.max(14, Math.min(viewport.h - estCardHeight - 14, rect.top + rect.height - estCardHeight - 16));
    } else {
      const targetCenterX = rect.left + rect.width / 2;
      cardLeft = Math.max(12, Math.min(viewport.w - cardWidth - 12, Math.round(targetCenterX - cardWidth / 2)));

      const spaceBelow = viewport.h - (rect.top + rect.height);
      const spaceAbove = rect.top;
      if (spaceBelow >= estCardHeight + 18) {
        cardTop = Math.round(rect.top + rect.height + 12);
      } else if (spaceAbove >= estCardHeight + 18) {
        cardTop = Math.round(rect.top - estCardHeight - 12);
      } else {
        cardTop = Math.max(12, Math.min(viewport.h - estCardHeight - 12, Math.round((viewport.h - estCardHeight) / 2)));
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Walkthrough step ${safeIndex + 1} of ${CORE_TUTORIAL_STEPS.length}: ${step.title}`}
    >
      {/* Dimmed spotlight mask */}
      <svg className="pointer-events-auto fixed inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx="2"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(10, 10, 12, 0.78)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Crisp brass cutout frame */}
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed border border-[#d6a754] shadow-[0_0_0_1px_rgba(10,10,12,0.9),0_0_24px_rgba(214,167,84,0.22)] transition-all duration-150"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}

      {/* Compact editorial callout card */}
      <div
        className="fixed z-10 border border-[#d6a754] bg-[#111115] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.75)] transition-all duration-150"
        style={{
          left: cardLeft,
          top: cardTop,
          width: cardWidth,
        }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#d6a754] tabular-nums">
          <span>
            Walkthrough · {safeIndex + 1} of {CORE_TUTORIAL_STEPS.length}
          </span>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip walkthrough"
            className="flex h-6 items-center gap-1 px-1.5 text-[11px] text-[#9896a3] transition-colors hover:text-[#ecebe4] whitespace-nowrap"
          >
            <X className="h-3 w-3" />
            <span>Skip</span>
          </button>
        </div>

        <h2 className="mt-1.5 font-pixel text-2xl leading-none text-[#ecebe4]">{step.title}</h2>
        <p className="mt-2 font-mono text-[11px] leading-relaxed text-[#c4c1b8]">{step.body}</p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#262632] pt-3">
          <div className="flex items-center gap-1" aria-hidden="true">
            {CORE_TUTORIAL_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1.5 transition-all duration-150 ${
                  idx === safeIndex
                    ? 'w-4 bg-[#d6a754]'
                    : idx < safeIndex
                      ? 'w-1.5 bg-[#4fb477]'
                      : 'w-1.5 bg-[#262632]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => onStepChange(safeIndex - 1)}
                className="flex h-8 items-center gap-1 border border-[#262632] bg-[#0a0a0c] px-2.5 text-[11px] text-[#c4c1b8] transition-colors hover:border-[#d8d4c8] hover:text-[#ecebe4] whitespace-nowrap"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back</span>
              </button>
            )}
            {!isLast ? (
              <button
                type="button"
                onClick={() => onStepChange(safeIndex + 1)}
                className="flex h-8 items-center gap-1 border border-[#d6a754] bg-[#d6a754] px-3 text-[11px] font-semibold text-[#0a0a0c] transition-colors hover:bg-[#e3b96b] whitespace-nowrap"
              >
                <span>Next</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onComplete}
                className="flex h-8 items-center gap-1 border border-[#2e8b57] bg-[#2e8b57] px-3 text-[11px] font-semibold text-[#0a0a0c] transition-colors hover:bg-[#3aa568] whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Finish</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
