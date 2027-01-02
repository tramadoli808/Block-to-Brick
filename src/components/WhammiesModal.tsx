import React from 'react';
import { Award, X } from 'lucide-react';
import { dismissWhammiesCeremony, isMusicReduxActive } from '../game/musicRedux';
import type { GameState } from '../game/types';

interface WhammiesModalProps {
  state: GameState;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
}

export const WhammiesModal: React.FC<WhammiesModalProps> = ({ state, onSetState }) => {
  if (!isMusicReduxActive(state)) return null;
  const cer = state.musicRedux?.pendingWhammyCeremony;
  if (!cer) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="The Whammies">
      <div className="w-full max-w-lg border border-[#d6a754]/70 bg-[#111115] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2 border-b border-[#262632] pb-2.5">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#d6a754]" />
            <div>
              <h3 className="text-sm font-semibold text-[#ecebe4]">The Whammies · {cer.year}</h3>
              <p className="text-[11px] text-[#d6a754] tabular-nums">
                {cer.plaquesWonCount > 0
                  ? `You won ${cer.plaquesWonCount} Gold Plaque${cer.plaquesWonCount === 1 ? '' : 's'} (+${cer.plaquesWonCount * 12} clout)`
                  : 'Nominations closed — back to the booth next year'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSetState((s) => dismissWhammiesCeremony(s))}
            className="border border-[#262632] bg-[#141419] p-1 text-[#9896a3] hover:text-[#ecebe4]"
            aria-label="Close Whammies"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="divide-y divide-[#262632] border border-[#262632] bg-[#0a0a0c]">
          {cer.results.map((r) => (
            <div key={r.category} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
              <div className="min-w-0">
                <div className="text-[10px] text-[#9896a3]">{r.categoryLabel}</div>
                <div className={`font-semibold ${r.isPlayerWinner ? 'text-[#d6a754]' : 'text-[#ecebe4]'}`}>
                  {r.winner.name} — <span className="font-normal text-[#9896a3]">{r.winner.workTitle}</span>
                </div>
              </div>
              <span className={`text-[10px] font-semibold tabular-nums whitespace-nowrap ${r.isPlayerWinner ? 'text-[#d6a754]' : 'text-[#6c6a76]'}`}>
                {r.isPlayerWinner ? 'GOLD PLAQUE' : `Score ${r.winner.score}`}
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onSetState((s) => dismissWhammiesCeremony(s))}
          className="h-8 w-full border border-[#d6a754] bg-[#211a10] text-[11px] font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
        >
          Collect Plaques &amp; Close
        </button>
      </div>
    </div>
  );
};
