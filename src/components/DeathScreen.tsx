import React from 'react';
import { RotateCcw } from 'lucide-react';
import { PixelPortrait } from './PixelPortrait';
import { MONTHS } from '../game/data';
import { formatPersonName, getBirthYear, getZodiacSign, normalizeBirthMonth } from '../game/engine';
import { getTopMasteredHabit } from '../game/focusSlots';
import { getEligibleHeirs } from '../game/lineage';
import type { GameState, Gang } from '../game/types';

interface DeathScreenProps {
  state: GameState;
  playerGang: Gang | null;
  onContinueAsHeir: (heirId: string) => void;
  onSameTimeline: () => void;
  onWipeNewCity: () => void;
}

export const DeathScreen: React.FC<DeathScreenProps> = ({
  state,
  playerGang,
  onContinueAsHeir,
  onSameTimeline,
  onWipeNewCity,
}) => {
  const isExtinct = Boolean(state.player.worldExtinct);
  const candidates = isExtinct ? [] : getEligibleHeirs(state);
  const hasBloodline = candidates.some((c) => c.tier === 'child' || c.tier === 'family');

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
            mouthExpr={state.player.mouthExpr}
            scars={state.player.scars}
            dead
            size={96}
            seed={state.player.name}
          />
        </div>
        <p className="text-[11px] text-[#b23a3a]">
          {isExtinct ? 'Extinction Impact · City Obliterated' : `Memorial Mural Painted · ${state.city.name}`}
        </p>
        <h1 className="font-pixel mt-1 text-4xl text-[#ecebe4]">{formatPersonName(state.player)}</h1>
        <p className="mt-1 text-xs text-[#9896a3]">
          {getBirthYear(state.timeline_year, state.month, state.player.ageYears, state.player.birthMonth ?? 1)}–{state.timeline_year} · Born {MONTHS[normalizeBirthMonth(state.player.birthMonth) - 1]} ({getZodiacSign(state.player.birthMonth).symbol} {getZodiacSign(state.player.birthMonth).name}) · Gen {state.player.timelineGen}
        </p>
        <p className="mt-3 border-y border-[#262632] py-3 text-sm text-[#d8d4c8]">{state.player.causeOfDeath}</p>

        <div className="mt-4 grid grid-cols-3 gap-px bg-[#262632] text-left text-xs tabular-nums">
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Age</div>
            <div className="font-semibold text-[#ecebe4]">
              {state.player.ageYears}y {state.player.ageMonths}m
            </div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Peak Worth</div>
            <div className="font-semibold text-[#4fb477]">${state.player.peakCash}</div>
          </div>
          <div className="bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Kills</div>
            <div className="font-semibold text-[#d96363]">{state.player.kills}</div>
          </div>
          {(state.player.focus?.totalGrindMonths ?? 0) > 0 && (() => {
            const top = getTopMasteredHabit(state);
            return (
              <>
                <div className="col-span-3 border-t border-[#262632] bg-[#0a0a0c] px-2.5 py-2 flex items-center justify-between text-[11px]">
                  <span className="text-[#9896a3]">Monthly Focus Logged</span>
                  <span className="font-semibold text-[#d6a754]">
                    {state.player.focus?.totalGrindMonths ?? 0}m
                    {top ? ` · Best: ${top.meta.label} (${top.progress.bestStreak}m)` : ''}
                  </span>
                </div>
              </>
            );
          })()}
        </div>

        {candidates.length > 0 && (
          <div className="mt-5 text-left">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#d8d4c8]">
              <span>{hasBloodline ? 'Continue Your Bloodline (Heir)' : 'Fallback: Take Over Trusted Ally'}</span>
              <span className="font-normal text-[10px] text-[#9896a3]">Keeps properties, cars &amp; true parents</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {candidates.map(({ npc: h, tier, relationLabel, ageJump, startAge, parentsPreview }) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onContinueAsHeir(h.id)}
                  className="flex flex-col items-start border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#c8963e]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[#ecebe4]">{h.name}</span>
                    <span
                      className={`shrink-0 text-[9px] font-semibold uppercase ${
                        tier === 'child' ? 'text-[#4fb477]' : tier === 'family' ? 'text-[#c8963e]' : 'text-[#9896a3]'
                      }`}
                    >
                      {relationLabel}
                    </span>
                  </div>
                  <span className="mt-0.5 text-[10px] text-[#9896a3]">
                    {h.age < 18 ? `Age ${h.age} → ${startAge} (+${ageJump} yrs)` : `Age ${h.age} → ${startAge}`}
                    {' · Born '}
                    {MONTHS[normalizeBirthMonth(h.birthMonth) - 1]}
                    {h.inPrison ? ' · Freed on time-skip' : ''}
                  </span>
                  {parentsPreview && <span className="mt-0.5 truncate text-[10px] text-[#7e9cc4]">{parentsPreview}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className={isExtinct ? 'mt-5' : 'mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2'}>
          {!isExtinct && (
            <button
              type="button"
              onClick={onSameTimeline}
              className="flex min-h-11 flex-col items-center justify-center border border-[#c8963e] bg-[#211a10] px-2 py-1.5 text-xs font-semibold text-[#d8d4c8] hover:bg-[#2d2316]"
            >
              <span>Start Fresh Stranger (+5–10 yrs)</span>
              <span className="font-normal text-[9px] text-[#9896a3]">New unrelated parents · keeps city turf</span>
            </button>
          )}
          <button
            type="button"
            onClick={onWipeNewCity}
            className={`flex min-h-11 items-center justify-center gap-1.5 border border-[#d8d4c8] bg-[#d8d4c8] px-2 text-xs font-semibold text-[#0a0a0c] hover:bg-[#ecebe4] ${
              isExtinct ? 'w-full' : ''
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New City (Fresh Seed)
          </button>
        </div>
      </div>
    </div>
  );
};
