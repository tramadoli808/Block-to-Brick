import React, { useMemo, useState } from 'react';
import { Activity, Briefcase, Landmark, Scissors } from 'lucide-react';
import { playSfx } from '../game/audio';
import {
  computeBodyFrame,
  computeStrength,
  defaultBodyState,
  frameLabel,
  getPerceptionBonus,
} from '../game/bodyAndEncounters';
import { customHairsForGender, loadCustomFacialHairs } from '../game/customHairs';
import { getCustomOutfitLabel, loadCustomOutfits } from '../game/customOutfits';
import {
  FACIAL_HAIRS,
  FEMALE_HAIR_STYLES,
  GANG_ACCESSORIES,
  HAIR_COLORS,
  HERITAGE_META,
  JOBS,
  MALE_HAIR_STYLES,
  MONTHS,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  STREET_RANKS,
  UNISEX_HAIR_STYLES,
  getHairSwatchBackground,
} from '../game/data';
import {
  formatPersonName,
  getKarmaPrice,
  getMealActionCost,
  getZodiacSign,
  inferBirthMonthFromAge,
  normalizeBirthMonth,
  pronouns,
  stepDownFromGang,
  uid,
  type LifeActivityId,
} from '../game/engine';
import {
  getInterviewFamily,
  getJobCooldownMonths,
  getJobRegionStatus,
  getJobTenureBonus,
  getJobTier,
  getJobWorkMode,
  quitCurrentJob,
} from '../game/interviews';
import {
  executeCareerMove,
  getBeltRankLabel,
  getCareerPerformanceBonus,
  getJobFamilyMoves,
  setChefSignatureDish,
  workOvertimeAction,
} from '../game/careers';
import { checkJobEligibility } from '../game/lifeSim';
import { getActiveSectorKey } from '../game/region';
import { evaluateVictoryPaths } from '../game/empire';
import type {
  CityCrisisKind,
  FacialHair,
  GameState,
  Gang,
  GangAccessory,
  HairStyle,
  JobDef,
  OutfitStyle,
  VictoryPathId,
} from '../game/types';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';
import { PixelPortrait } from './PixelPortrait';

export interface SelfProfileTabProps {
  state: GameState;
  regionEnabled: boolean;
  displayRank: string;
  activeCrisisKind: CityCrisisKind | null;
  playerGang: Gang | null;
  playerJob: JobDef | null;
  onDnaTest: () => void;
  onBankTransfer: (mode: 'deposit' | 'withdraw', amount: number) => void;
  onBodyAction: (action: 'quick_meal') => void;
  onLifeActivity: (act: LifeActivityId) => void;
  onOpenGangHq: () => void;
  onBarberCut: (
    style: HairStyle,
    facial?: FacialHair,
    toggleEarrings?: boolean,
    toggleGoldChain?: boolean
  ) => void;
  onDyeHair: (hex: string, dyed: boolean) => void;
  onSetOutfit: (style: OutfitStyle) => void;
  onSetShirtColor: (hex: string) => void;
  onSetGangAccessory: (acc: GangAccessory) => void;
  onToggleTattoo: () => void;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast: (msg: string) => void;
  onStartInterview: (job: JobDef) => void;
  onRetire?: (pathId: VictoryPathId) => void;
}

export const SelfProfileTab: React.FC<SelfProfileTabProps> = React.memo(({
  state,
  regionEnabled,
  displayRank,
  activeCrisisKind,
  playerGang,
  playerJob,
  onDnaTest,
  onBankTransfer,
  onBodyAction,
  onLifeActivity,
  onOpenGangHq,
  onBarberCut,
  onDyeHair,
  onSetOutfit,
  onSetShirtColor,
  onSetGangAccessory,
  onToggleTattoo,
  onSetState,
  onToast,
  onStartInterview,
  onRetire,
}) => {
  const [jobFilter, setJobFilter] = useState<'all' | 'eligible' | 'locked'>('all');
  const [editingDish, setEditingDish] = useState(false);
  const [dishDraft, setDishDraft] = useState('');

  const b = state.player.body ?? defaultBodyState();
  const injs = state.player.injuries ?? [];
  const str = computeStrength(b, injs);
  const frm = frameLabel(computeBodyFrame(b));
  const perc = getPerceptionBonus(state.player);
  const k = state.player.karma ?? 0;

  const customHairs = customHairsForGender(state.player.gender);
  const customFacials = state.player.gender === 'man' ? loadCustomFacialHairs() : [];
  const customOutfits = loadCustomOutfits();

  const filteredJobs = useMemo(
    () =>
      JOBS.filter((j) => {
        if (jobFilter === 'all') return true;
        const ok = checkJobEligibility(state, j).ok && getJobCooldownMonths(state, j.id) === 0;
        return jobFilter === 'eligible' ? ok || state.player.jobId === j.id : !ok && state.player.jobId !== j.id;
      }),
    [state, jobFilter]
  );

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <section className="flex flex-col gap-3 border border-[#262632] bg-[#111115] p-4">
        <div className="flex items-start gap-4">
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
            scars={state.player.scars}
            bruises={state.player.bruises}
            age={state.player.ageYears}
            suit={Boolean(playerJob?.suit)}
            glasses={state.player.glasses || Boolean(playerJob?.glasses)}
            eyeColor={state.player.eyeColor}
            eyeExpr={state.player.eyeExpr}
            browStyle={state.player.browStyle}
            mouthExpr={state.player.mouthExpr}
            stress={state.player.stress}
            lowHp={state.player.hp <= Math.max(25, state.player.maxHp * 0.3)}
            size={92}
            seed={state.player.name}
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-[#ecebe4]">{formatPersonName(state.player)}</h2>
            {(() => {
              const bm = normalizeBirthMonth(
                state.player.birthMonth ?? inferBirthMonthFromAge(state.month, state.player.ageMonths)
              );
              const z = getZodiacSign(bm);
              return (
                <p className="text-xs text-[#9896a3] capitalize">
                  {state.player.gender} ({pronouns(state.player.gender).subj}/{pronouns(state.player.gender).obj}) · {state.player.origin} · {state.player.ageYears}y {state.player.ageMonths}m · Born {MONTHS[bm - 1]} ({z.symbol} {z.name})
                </p>
              );
            })()}
            <p className="mt-1 text-xs text-[#d8d4c8]">{displayRank}</p>
            <p className="mt-1 text-[10px] text-[#9896a3] tabular-nums">
              STR <span className="text-[#4fb477] font-semibold">{str}</span> ({frm}) · Karma{' '}
              <span className={k >= 10 ? 'text-[#4fb477]' : k <= -10 ? 'text-[#d96363]' : 'text-[#d8d4c8]'}>
                {k > 0 ? `+${k}` : k}
              </span>
              {injs.length > 0 && <span className="text-[#d96363]"> · {injs.length} inj</span>}
            </p>
            <p className="mt-0.5 text-[10px] text-[#6c6a76] tabular-nums">
              Scars {state.player.scars} · Kills {state.player.kills} · Arrests {state.player.arrests}
            </p>
            {perc.reactionHint && (
              <p className="mt-1 text-[10px] italic text-[#c8963e]">{perc.reactionHint}</p>
            )}
          </div>
        </div>

        <div className="border-t border-[#262632] pt-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#d8d4c8]">Heritage / DNA</span>
            {!state.player.dnaTestDone && (
              <button
                type="button"
                onClick={onDnaTest}
                className="h-7 border border-[#4a7ba7] bg-[#131e28] px-2 text-[10px] text-[#ecebe4]"
              >
                Clinic Test ($160)
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[#9896a3]">
            {state.player.heritageRevealed
              ? state.player.heritage.map((h) => `${HERITAGE_META[h.code].label} ${h.pct}%`).join(' · ')
              : 'Hidden / Adopted record — pay for a DNA test at Mercy Clinic to unlock exact roots & possible bio-relatives.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 border-t border-[#262632] pt-3 text-[11px]">
          {activeCrisisKind === 'solar_emp' && (
            <p className="col-span-2 text-[10px] text-[#9b7ce8]">
              Solar storm fried bank terminals — digital deposits &amp; withdrawals are offline until the storm passes.
            </p>
          )}
          <button
            type="button"
            disabled={activeCrisisKind === 'solar_emp'}
            onClick={() => onBankTransfer('deposit', 100)}
            className="flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#131e28] text-[#ecebe4] disabled:opacity-40"
          >
            <Landmark className="h-3.5 w-3.5" /> Deposit $100
          </button>
          <button
            type="button"
            disabled={activeCrisisKind === 'solar_emp'}
            onClick={() => onBankTransfer('withdraw', 100)}
            className="h-9 border border-[#262632] bg-[#18181f] text-[#ecebe4] disabled:opacity-40"
          >
            Withdraw $100
          </button>
          <button
            type="button"
            disabled={!canUseTurnAction(state, 'body:quick_meal', 2) || (state.player.food >= 100 && state.player.hp >= state.player.maxHp)}
            onClick={() => onBodyAction('quick_meal')}
            className="h-9 border border-[#d8d4c8] bg-[#18181f] text-[#ecebe4] disabled:opacity-40"
          >
            {getTurnActionCount(state, 'body:quick_meal') >= 2
              ? 'Grab Food (2/2)'
              : `Grab Food ($${getMealActionCost(15)} · ${2 - getTurnActionCount(state, 'body:quick_meal')}/2)`}
          </button>
          <button
            type="button"
            disabled={!canUseTurnAction(state, 'life:doctor', 1)}
            onClick={() => onLifeActivity('doctor')}
            className="flex h-9 items-center justify-center gap-1 border border-[#262632] bg-[#18181f] text-[#ecebe4] disabled:opacity-40"
          >
            <Activity className="h-3.5 w-3.5" />
            {canUseTurnAction(state, 'life:doctor', 1)
              ? `Doctor ($${getKarmaPrice(65, state.player.karma ?? 0, 'clean')})`
              : 'Doctor (Done)'}
          </button>
        </div>

        {/* Crews & Gang HQ Link (Deduplicated) */}
        <div className="border-t border-[#262632] pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#d8d4c8]">Street Crew Status</span>
            {playerGang && (
              <button
                type="button"
                onClick={() => {
                  onSetState((p) => stepDownFromGang(p));
                  playSfx('click', state.settings.muted);
                }}
                className="h-6 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
              >
                Step Down (-14 clout)
              </button>
            )}
          </div>
          {state.player.activeInitiation && (
            <div className="border border-[#c8963e]/60 bg-[#1a1610] px-2.5 py-1.5 text-[10px] text-[#d8d4c8]">
              Active lead: {state.player.activeInitiation.label}
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5 text-xs">
            <div className="min-w-0">
              <div className="font-semibold text-[#ecebe4]">
                {playerGang ? `${playerGang.name} [${playerGang.tag}]` : 'Independent / No Flag'}
              </div>
              <div className="text-[10px] text-[#9896a3]">
                {playerGang
                  ? `${STREET_RANKS[state.player.streetRankIndex]?.title ?? 'Runner'} · Missions, roster & diplomacy`
                  : 'Browse all 6 crews, initiation paths & vouches'}
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenGangHq}
              className="h-8 shrink-0 border border-[#7c5cbf] bg-[#1e182b] px-2.5 text-[11px] font-semibold text-[#ecebe4] hover:bg-[#2a223b]"
            >
              Open Gang HQ
            </button>
          </div>
        </div>

        {/* Victory & Retirement Paths */}
        {onRetire && (
          <div className="border-t border-[#262632] pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#d6a754]">v1 Victory &amp; Retirement Paths</span>
              <span className="text-[10px] text-[#9896a3]">Cash out anytime unlocked</span>
            </div>
            <div className="space-y-1.5">
              {evaluateVictoryPaths(state).map((vp) => (
                <div
                  key={vp.id}
                  className="border bg-[#0a0a0c] p-2.5 text-[11px]"
                  style={{ borderColor: vp.unlocked ? vp.accent : '#262632' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#ecebe4]">{vp.title}</span>
                    {vp.unlocked ? (
                      <button
                        type="button"
                        onClick={() => onRetire(vp.id)}
                        className="h-7 shrink-0 border px-2 text-[10px] font-semibold text-[#0a0a0c]"
                        style={{ borderColor: vp.accent, backgroundColor: vp.accent }}
                      >
                        Retire &amp; Claim
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#6c6a76]">Locked</span>
                    )}
                  </div>
                  <div className="mt-1 space-y-0.5 text-[10px] text-[#9896a3] tabular-nums">
                    {vp.requirements.map((r) => (
                      <div key={r.label} className="flex items-center justify-between gap-2">
                        <span>{r.label}</span>
                        <span className={r.met ? 'font-semibold text-[#4fb477]' : 'text-[#6c6a76]'}>
                          {r.goal === 1
                            ? r.met
                              ? 'Done'
                              : 'Needed'
                            : r.unit === '$'
                              ? `$${r.current.toLocaleString()} / $${r.goal.toLocaleString()}`
                              : `${r.current} / ${r.goal}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="flex flex-col gap-4">
        <section className="border border-[#262632] bg-[#111115] p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
              <Scissors className="h-4 w-4 text-[#a385e0]" /> Barber Chair ($25)
            </h3>
            <span className="text-[10px] text-[#6fa2d4] tabular-nums">Fresh {state.player.fresh}/100</span>
          </div>
          <div className="mt-2.5 space-y-2">
            {state.player.gender !== 'woman' && (
              <div>
                <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Masculine</div>
                <div className="grid grid-cols-5 gap-1">
                  {MALE_HAIR_STYLES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => onBarberCut(style)}
                      className={`h-7 border text-[10px] capitalize ${state.player.hairStyle === style ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Unisex</div>
              <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
                {UNISEX_HAIR_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => onBarberCut(style)}
                    className={`h-7 border text-[10px] capitalize ${state.player.hairStyle === style ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>
            {state.player.gender !== 'man' && (
              <div>
                <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Feminine</div>
                <div className="grid grid-cols-4 gap-1">
                  {FEMALE_HAIR_STYLES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => onBarberCut(style)}
                      className={`h-7 border text-[10px] capitalize ${state.player.hairStyle === style ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {customHairs.length > 0 && (
              <div>
                <div className="mb-1 text-[9px] uppercase tracking-wider text-[#d6a754]">Custom</div>
                <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
                  {customHairs.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onBarberCut(c.id)}
                      className={`h-7 truncate border px-1.5 text-[10px] ${state.player.hairStyle === c.id ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {state.player.gender === 'man' && (
            <div className="mt-2 space-y-1">
              <div className="grid grid-cols-5 gap-1">
                {FACIAL_HAIRS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onBarberCut(state.player.hairStyle, f)}
                    className={`h-7 border text-[9px] capitalize ${state.player.facialHair === f ? 'border-[#c8963e] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {customFacials.length > 0 && (
                <div className="grid grid-cols-3 gap-1">
                  {customFacials.map((cf) => (
                    <button
                      key={cf.id}
                      type="button"
                      onClick={() => onBarberCut(state.player.hairStyle, cf.id)}
                      className={`h-7 truncate border px-1.5 text-[9px] ${state.player.facialHair === cf.id ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                    >
                      {cf.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onBarberCut(state.player.hairStyle, undefined, true)}
              className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#d6a754]"
            >
              Ears ({state.player.earrings ? 'On' : 'Off'})
            </button>
            <button
              type="button"
              onClick={() => onBarberCut(state.player.hairStyle, undefined, false, true)}
              className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#d6a754]"
            >
              Chain ({state.player.goldChain ? 'On' : 'Off'})
            </button>
            <button
              type="button"
              onClick={onToggleTattoo}
              className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#ecebe4]"
            >
              Ink {state.player.tattoo ? 'Rm $90' : '$55'}
            </button>
          </div>
          <div className="mt-2.5 border-t border-[#262632] pt-2">
            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#6c6a76]">
              <span>Hair Color Dye ($35)</span>
              <span className="capitalize text-[#d8d4c8]">
                {HAIR_COLORS.find((c) => c.hex === state.player.hairColor)?.label ?? 'Jet Black'}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {HAIR_COLORS.map((hc) => (
                <button
                  key={hc.id}
                  type="button"
                  title={`${hc.label} ($35)`}
                  onClick={() => onDyeHair(hc.hex, hc.dyed)}
                  style={{ background: getHairSwatchBackground(hc) }}
                  className={`h-6 border ${state.player.hairColor === hc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-90 hover:opacity-100'}`}
                />
              ))}
            </div>
          </div>
          <div className="mt-2.5 border-t border-[#262632] pt-2">
            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#6c6a76]">
              <span>Outfit (Free)</span>
              <span className="capitalize text-[#d8d4c8]">
                {OUTFIT_STYLES.find((o) => o.id === (state.player.outfitStyle ?? 'tee'))?.label ??
                  getCustomOutfitLabel(state.player.outfitStyle ?? 'tee')}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
              {OUTFIT_STYLES.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onSetOutfit(o.id)}
                  className={`h-7 whitespace-nowrap border text-[9px] ${
                    (state.player.outfitStyle ?? 'tee') === o.id
                      ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {customOutfits.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {customOutfits.map((co) => (
                  <button
                    key={co.id}
                    type="button"
                    onClick={() => onSetOutfit(co.id)}
                    className={`h-7 whitespace-nowrap border px-2 text-[9px] ${
                      state.player.outfitStyle === co.id
                        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#0a0a0c] text-[#d6a754] hover:border-[#d6a754]'
                    }`}
                  >
                    {co.name}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-1.5 grid grid-cols-8 gap-1">
              {OUTFIT_COLORS.map((oc) => (
                <button
                  key={oc.id}
                  type="button"
                  title={oc.label}
                  onClick={() => onSetShirtColor(oc.hex)}
                  style={{ backgroundColor: oc.hex }}
                  className={`h-5 border ${state.player.shirtColor === oc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-85 hover:opacity-100'}`}
                />
              ))}
            </div>
          </div>
          <div className="mt-2.5 border-t border-[#262632] pt-2">
            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#6c6a76]">
              <span>Gang Rep Accessory</span>
              <span className="text-[#9896a3]">
                {playerGang ? playerGang.tag : 'When in a set'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-5">
              {GANG_ACCESSORIES.map((ga) => (
                <button
                  key={ga.id}
                  type="button"
                  onClick={() => onSetGangAccessory(ga.id)}
                  className={`h-7 whitespace-nowrap border text-[9px] ${
                    (state.player.gangAccessory ?? 'none') === ga.id
                      ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                  }`}
                >
                  {ga.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
              <Briefcase className="h-4 w-4 text-[#4fb477]" /> Legit Career Lane ({JOBS.length})
            </h3>
            {state.player.jobId && (() => {
              const tenureM = state.player.jobTenureMonths ?? 0;
              const tenureInfo = getJobTenureBonus(tenureM);
              const activeJob = JOBS.find((x) => x.id === state.player.jobId);
              const regStatus = getJobRegionStatus(state, activeJob);
              return (
                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                  {regionEnabled && activeJob && (
                    regStatus.paused ? (
                      <span className="border border-[#d6a754]/60 bg-[#211a0f] px-1.5 py-0.5 font-semibold text-[#e6be72] tabular-nums">
                        On Pause · {regStatus.awayMonths}/{regStatus.graceMonths}m · {regStatus.sectorName}
                      </span>
                    ) : regStatus.mode === 'portable' ? (
                      <span className="border border-[#4a90b8]/60 bg-[#101c24] px-1.5 py-0.5 font-semibold text-[#7ec4ea]">
                        Portable
                      </span>
                    ) : regStatus.sectorName ? (
                      <span className="border border-[#2e313d] bg-[#141419] px-1.5 py-0.5 text-[#9896a3]">
                        Home: {regStatus.sectorName}
                      </span>
                    ) : null
                  )}
                  <span className="text-[#4fb477] tabular-nums">
                    {tenureM}m tenure{tenureInfo.label ? ` (${tenureInfo.label})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onSetState((prev) => quitCurrentJob(prev));
                      onToast('Quit your job.');
                      playSfx('click', state.settings.muted);
                    }}
                    className="border border-[#b23a3a]/60 bg-[#221213] px-2 py-0.5 text-[10px] font-semibold text-[#e08282] hover:border-[#d96363]"
                  >
                    Quit Job
                  </button>
                </div>
              );
            })()}
          </div>

          {state.player.jobId && (() => {
            const activeJob = JOBS.find((x) => x.id === state.player.jobId);
            if (!activeJob) return null;
            const fam = getInterviewFamily(activeJob);
            const moves = getJobFamilyMoves(activeJob);
            const perf = state.player.jobPerformance ?? 50;
            const perfInfo = getCareerPerformanceBonus(perf);
            const tenureM = state.player.jobTenureMonths ?? 0;
            const nextRaise = tenureM < 3 ? '3m (+15%)' : tenureM < 6 ? '6m (+28%)' : tenureM < 12 ? '12m (+45%)' : 'Max Tier (+45%)';
            const regStatus = getJobRegionStatus(state, activeJob);
            const canMove = canUseTurnAction(state, 'career:move', 1) && !regStatus.paused && !state.prison;
            const canOvertime = canUseTurnAction(state, 'career:overtime', 1) && !regStatus.paused && !state.prison && state.player.stress < 92;
            const otPay = Math.round(activeJob.pay * 0.24);
            const bs = state.player.boxerStats;
            const cs = state.player.chefStats;
            return (
              <div className="border border-[#262632] bg-[#0a0a0c] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-[#ecebe4]">{activeJob.title}</span>
                  <span className="text-[#9896a3] tabular-nums">
                    Perf <span className={perf >= 65 ? 'text-[#4fb477]' : perf < 40 ? 'text-[#d96363]' : 'text-[#ecebe4]'}>{perf}/100</span> ({perfInfo.label}) · Next raise: {nextRaise}
                  </span>
                </div>

                {activeJob.id === 'boxer' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2e313d] bg-[#141419] px-2 py-1.5 text-[10px] tabular-nums">
                    <span className="font-semibold text-[#d6a754]">
                      Pro Card: {bs?.wins ?? 0}-{bs?.losses ?? 0} ({bs?.kos ?? 0} KO)
                    </span>
                    <span className="text-[#9896a3]">
                      {getBeltRankLabel(bs?.beltRank)} · {bs?.campReady ? <span className="text-[#4fb477]">Camp Ready</span> : 'No Camp Buff'}
                    </span>
                  </div>
                )}

                {fam === 'kitchen' && (
                  <div className="border border-[#2e313d] bg-[#141419] px-2 py-1.5 space-y-1.5 text-[10px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                      <span className="font-semibold text-[#d6a754]">
                        {'★'.repeat(cs?.kitchenStars ?? 0)}{'☆'.repeat(3 - (cs?.kitchenStars ?? 0))} ({cs?.kitchenStars ?? 0}/3 Stars)
                      </span>
                      <span className="text-[#9896a3]">
                        Services {cs?.servicesRun ?? 0} · Catering {cs?.cateringCount ?? 0}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[#d8d4c8] truncate">
                        Signature: <span className="font-medium text-[#ecebe4]">{cs?.signatureDish ?? 'House Special'}</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const res = setChefSignatureDish(state);
                            onSetState(res.state);
                            onToast(res.msg);
                            playSfx('click', state.settings.muted);
                          }}
                          className="border border-[#262632] bg-[#0a0a0c] px-1.5 py-0.5 text-[10px] text-[#9896a3] hover:text-[#ecebe4] whitespace-nowrap"
                        >
                          Cycle Dish
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDishDraft(cs?.signatureDish ?? '');
                            setEditingDish((v) => !v);
                          }}
                          className="border border-[#262632] bg-[#0a0a0c] px-1.5 py-0.5 text-[10px] text-[#d6a754] hover:border-[#d6a754] whitespace-nowrap"
                        >
                          {editingDish ? 'Cancel' : 'Rename'}
                        </button>
                      </div>
                    </div>
                    {editingDish && (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          maxLength={32}
                          value={dishDraft}
                          onChange={(e) => setDishDraft(e.target.value)}
                          placeholder="Custom signature plate"
                          className="h-7 min-w-0 flex-1 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const res = setChefSignatureDish(state, dishDraft);
                            onSetState(res.state);
                            onToast(res.msg);
                            setEditingDish(false);
                            playSfx('click', state.settings.muted);
                          }}
                          className="h-7 border border-[#4fb477] bg-[#132018] px-2 text-[10px] font-semibold text-[#ecebe4] whitespace-nowrap"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {moves.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!canMove}
                      onClick={() => {
                        const res = executeCareerMove(state, m.id);
                        onSetState(res.state);
                        onToast(res.msg);
                        playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                      }}
                      className="flex flex-col items-start justify-between border border-[#4fb477]/60 bg-[#121e17] px-2.5 py-1.5 text-left transition-colors hover:border-[#4fb477] disabled:opacity-40"
                    >
                      <span className="text-[11px] font-semibold text-[#ecebe4]">
                        {canUseTurnAction(state, 'career:move', 1) ? m.label : `${m.label} (Done)`}
                      </span>
                      <span className="text-[10px] text-[#9896a3]">{m.detail}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={!canOvertime}
                  onClick={() => {
                    const res = workOvertimeAction(state);
                    onSetState(res.state);
                    onToast(res.msg);
                    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                  }}
                  className="flex h-8 w-full items-center justify-between border border-[#c8963e]/60 bg-[#1d170f] px-2.5 text-[10px] text-[#e6be72] hover:border-[#d6a754] disabled:opacity-40"
                >
                  <span className="font-semibold">
                    {canUseTurnAction(state, 'career:overtime', 1)
                      ? state.player.stress >= 92
                        ? 'Overtime Blocked (Stress 92+)'
                        : 'Work Overtime Shift'
                      : 'Overtime Logged This Month'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap">+${otPay} bank · +10 perf · +13 stress</span>
                </button>
              </div>
            );
          })()}

          <div className="grid grid-cols-3 gap-1">
            {(['all', 'eligible', 'locked'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setJobFilter(f)}
                className={`h-7 border text-[10px] font-semibold capitalize ${
                  jobFilter === f
                    ? 'border-[#d6a754] bg-[#1a160f] text-[#ecebe4]'
                    : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
            {filteredJobs.map((j) => {
              const active = state.player.jobId === j.id;
              const check = checkJobEligibility(state, j);
              const cooldown = getJobCooldownMonths(state, j.id);
              const tier = getJobTier(j);
              const workMode = getJobWorkMode(j);
              const rowRegStatus = active ? getJobRegionStatus(state, j) : null;
              const qualified = check.ok && cooldown === 0;
              const statusNote = active
                ? rowRegStatus?.paused
                  ? `On Pause ${rowRegStatus.awayMonths}/${rowRegStatus.graceMonths}m · T${tier}`
                  : `Active · T${tier}`
                : cooldown > 0
                  ? `Retry in ${cooldown}m`
                  : qualified
                    ? tier === 1
                      ? `T1 · Instant hire`
                      : `T${tier} · Interview`
                    : check.reason;
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => {
                    if (active) return;
                    if (cooldown > 0) return onToast(`Re-apply in ${cooldown} month${cooldown === 1 ? '' : 's'}.`);
                    if (!check.ok) return onToast(check.reason ?? 'Not qualified yet.');
                    if (tier === 1) {
                      playSfx('milestone', state.settings.muted);
                      onSetState((prev) => ({
                        ...prev,
                        player: {
                          ...prev.player,
                          jobId: j.id,
                          jobTenureMonths: 0,
                          jobPerformance: 50,
                          jobSectorKey: getActiveSectorKey(prev),
                          jobAwayMonths: 0,
                        },
                        banners: [{ id: uid('bn'), title: 'Hired', detail: `${j.title} (+$${j.pay}/mo)`, tone: 'blue' }, ...prev.banners],
                      }));
                      onToast(`Hired as ${j.title}!`);
                    } else {
                      playSfx('click', state.settings.muted);
                      onStartInterview(j);
                    }
                  }}
                  className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-left text-[11px] ${
                    active
                      ? rowRegStatus?.paused
                        ? 'border-[#d6a754]/70 bg-[#1c170f] text-[#ecebe4]'
                        : 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                      : qualified
                        ? 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d6a754]'
                        : 'border-[#262632] bg-[#0a0a0c] text-[#6c6a76]'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 truncate font-medium">
                      <span className="truncate">{j.title}</span>
                      {regionEnabled && (
                        <span
                          className={`shrink-0 px-1 py-px text-[9px] font-semibold uppercase tracking-wide ${
                            workMode === 'portable'
                              ? 'border border-[#4a90b8]/50 bg-[#101c24] text-[#7ec4ea]'
                              : 'border border-[#2e313d] bg-[#15151b] text-[#8d8b98]'
                          }`}
                        >
                          {workMode === 'portable' ? 'Portable' : 'Local'}
                        </span>
                      )}
                    </span>
                    <span className={`block truncate text-[10px] ${active && rowRegStatus?.paused ? 'text-[#e6be72]' : cooldown > 0 ? 'text-[#e08282]' : qualified && tier > 1 ? 'text-[#d6a754]' : 'text-[#6c6a76]'}`}>
                      {statusNote} · {j.vibe}
                    </span>
                  </span>
                  <span className={`shrink-0 tabular-nums ${active && rowRegStatus?.paused ? 'text-[#e6be72]' : 'text-[#4fb477]'}`}>
                    {active && rowRegStatus?.paused ? 'PAUSED' : `+$${j.pay}/mo`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
});
