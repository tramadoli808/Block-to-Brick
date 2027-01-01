import React from 'react';
import { Award, Play, RotateCcw } from 'lucide-react';
import { PixelPortrait } from './PixelPortrait';
import { MONTHS } from '../game/data';
import { formatPersonName, getZodiacSign, normalizeBirthMonth } from '../game/engine';
import { getEligibleHeirs } from '../game/lineage';
import type { GameState, Gang } from '../game/types';

interface VictoryScreenProps {
  state: GameState;
  playerGang: Gang | null;
  onContinueAsHeir: (heirId: string) => void;
  onSameTimeline: () => void;
  onWipeNewCity: () => void;
  onKeepPlaying: () => void;
}

export const VictoryScreen: React.FC<VictoryScreenProps> = ({
  state,
  playerGang,
  onContinueAsHeir,
  onSameTimeline,
  onWipeNewCity,
  onKeepPlaying,
}) => {
  const info = state.player.retirementInfo;
  const candidates = getEligibleHeirs(state);
  const hasBloodline = candidates.some((c) => c.tier === 'child' || c.tier === 'family');
  const accent =
    info?.pathId === 'mogul'
      ? '#4fb477'
      : info?.pathId === 'kingmaker'
        ? '#6fa2d4'
        : '#d6a754';

  return (
    <div className="safe-screen flex h-full w-full flex-col overflow-y-auto bg-[#0a0a0c]">
      <div className="mx-auto my-auto w-full max-w-xl shrink-0 border border-[#262632] bg-[#111115] p-5 text-center sm:p-6">
        <div className="mx-auto mb-3 flex justify-center">
          <PixelPortrait
            skinTone={state.player.skinTone}
            gender={state.player.gender}
            hairStyle={state.player.hairStyle}
            hairColor={state.player.hairColor}
            hairDyed={state.player.hairDyed}
            tattoo={state.player.tattoo}
            facialHair={state.player.facialHair}
            earrings={state.player.earrings}
            goldChain={state.player.goldChain}
            bandanaColor={playerGang?.color ?? null}
            shirtColor={state.player.shirtColor}
            outfitStyle={state.player.outfitStyle}
            gangAccessory={state.player.gangAccessory}
            eyeColor={state.player.eyeColor}
            eyeExpr={state.player.eyeExpr}
            browStyle={state.player.browStyle}
            mouthExpr="slight_smile"
            scars={state.player.scars}
            size={96}
            seed={state.player.name}
          />
        </div>

        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase" style={{ color: accent }}>
          <Award className="h-3.5 w-3.5" />
          Victory · Archived to Hall of Fame
        </p>
        <h1 className="font-pixel mt-1 text-4xl text-[#ecebe4]">{info?.title ?? 'Retired Legend'}</h1>
        <p className="mt-1 text-xs text-[#9896a3]">
          {formatPersonName(state.player)} · {state.city.name} · Gen {state.player.timelineGen} · {info?.year ?? state.timeline_year}
        </p>
        <p className="mt-3 border-y border-[#262632] py-3 text-sm text-[#d8d4c8]">
          {info?.summary ?? 'Stepped away on your own terms with the whole city remembering your name.'}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-px bg-[#262632] text-left text-xs tabular-nums sm:grid-cols-3">
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Net Worth</div>
            <div className="font-semibold text-[#4fb477]">${(info?.netWorth ?? 0).toLocaleString()}</div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Legacy Score</div>
            <div className="font-semibold text-[#d6a754]">{(info?.legacyScore ?? 0).toLocaleString()}</div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Age</div>
            <div className="font-semibold text-[#ecebe4]">
              {state.player.ageYears}y {state.player.ageMonths}m · {MONTHS[normalizeBirthMonth(state.player.birthMonth) - 1]} {getZodiacSign(state.player.birthMonth).symbol}
            </div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Regional Homes</div>
            <div className="font-semibold text-[#ecebe4]">{info?.homeCount ?? 0}/9</div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Properties</div>
            <div className="font-semibold text-[#ecebe4]">{info?.propertiesCount ?? state.properties.length}</div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Clout / Sectors</div>
            <div className="font-semibold text-[#ecebe4]">
              {info?.clout ?? state.player.clout} · {info?.sectorCount ?? 1}/9
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onKeepPlaying}
          className="mt-4 flex h-10 w-full items-center justify-center gap-1.5 border border-[#4fb477] bg-[#132118] text-xs font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
        >
          <Play className="h-3.5 w-3.5" />
          Keep Playing in Sandbox
        </button>

        {candidates.length > 0 && (
          <div className="mt-5 text-left">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#d8d4c8]">
              <span>{hasBloodline ? 'Pass the Torch (Continue as Heir)' : 'Pass the Torch (Trusted Ally)'}</span>
              <span className="font-normal text-[10px] text-[#9896a3]">Keeps properties &amp; cars</span>
            </div>
            <div className="space-y-1.5">
              {candidates.map((cand) => (
                <button
                  key={cand.npc.id}
                  type="button"
                  onClick={() => onContinueAsHeir(cand.npc.id)}
                  className="flex w-full items-center justify-between gap-2 border border-[#c8963e]/70 bg-[#1a1610] px-3 py-2 text-left hover:border-[#d6a754]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[#ecebe4]">
                      {cand.npc.name} <span className="font-normal text-[#d6a754]">· {cand.relationLabel}</span>
                    </div>
                    <div className="text-[10px] text-[#9896a3] tabular-nums">
                      Age {cand.npc.age} · Bond {cand.npc.bond}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold text-[#4fb477]">Take Over →</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={onSameTimeline}
            className="flex h-10 items-center justify-center gap-1.5 border border-[#262632] bg-[#18181f] text-xs font-medium text-[#ecebe4] hover:border-[#d6a754]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Next Generation
          </button>
          <button
            type="button"
            onClick={onWipeNewCity}
            className="h-10 border border-[#5a2828] bg-[#1a1111] text-xs font-medium text-[#e08282] hover:border-[#b23a3a]"
          >
            New Fresh City
          </button>
        </div>
      </div>
    </div>
  );
};
