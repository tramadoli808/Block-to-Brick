import React from 'react';
import { Dumbbell } from 'lucide-react';
import {
  MAX_GYM_SETS_PER_TURN,
  STEROID_SOURCE_SPEC,
  computeBodyFrame,
  computeStrength,
  defaultBodyState,
  frameLabel,
  getGearRiskLevel,
  getPerceptionBonus,
} from '../game/bodyAndEncounters';
import {
  ALL_SUBSTANCES,
  SUBSTANCE_META,
  ensureAddictionState,
} from '../game/addictionAndNightlife';
import { MUSCLE_META } from '../game/data';
import { getKarmaPrice, getMealActionCost, type LifeActivityId } from '../game/engine';
import { getTotalStashUnits } from '../game/hoodCulture';
import type { GameState, HealthConditionId, MuscleGroup } from '../game/types';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';
import { PixelStatIcon } from './PixelStatIcons';

export interface SelfBodyTabProps {
  state: GameState;
  onBodyAction: (
    action: 'protein' | 'creatine' | 'meal_prep' | 'rest' | 'rehab_clinic' | 'rehab_pt' | 'cardio_bag' | 'quick_meal'
  ) => void;
  onTrainMuscle: (muscle: MuscleGroup, intensity: 'cali' | 'form' | 'heavy' | 'ego') => void;
  onSteroidDeal: (source: 'locker' | 'plug') => void;
  onLifeActivity: (act: LifeActivityId) => void;
  onTreatCondition: (condId: HealthConditionId) => void;
  onDetoxAction: (kind: 'church' | 'clinic') => void;
}

export const SelfBodyTab: React.FC<SelfBodyTabProps> = React.memo(({
  state,
  onBodyAction,
  onTrainMuscle,
  onSteroidDeal,
  onLifeActivity,
  onTreatCondition,
  onDetoxAction,
}) => {
  const b = state.player.body ?? defaultBodyState();
  const injs = state.player.injuries ?? [];
  const conds = state.player.conditions ?? [];
  const str = computeStrength(b, injs);
  const frame = computeBodyFrame(b);
  const perc = getPerceptionBonus(state.player);
  const tankLow = state.player.food < 38;
  const liftUsed = getTurnActionCount(state, 'body:train');
  const liftCapped = liftUsed >= MAX_GYM_SETS_PER_TURN || b.fatigue >= 95;
  const canBag = canUseTurnAction(state, 'body:cardio_bag', 1);
  const mealLeft = Math.max(0, 2 - getTurnActionCount(state, 'body:quick_meal'));
  const canMeal = mealLeft > 0 && !(state.player.food >= 100 && state.player.hp >= state.player.maxHp);
  const canRest = canUseTurnAction(state, 'body:rest', 1);
  const canProtein = canUseTurnAction(state, 'body:protein', 1);
  const canCreatine = canUseTurnAction(state, 'body:creatine', 1);
  const canMealPrep = canUseTurnAction(state, 'body:meal_prep', 1);
  const canDoctor = canUseTurnAction(state, 'life:doctor', 1);
  const canTherapy = canUseTurnAction(state, 'life:therapy', 1);
  const canRehab = canUseTurnAction(state, 'body:rehab', 1);

  return (
    <div className="space-y-4">
      <section className="border border-[#262632] bg-[#111115] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
              <Dumbbell className="h-4 w-4 text-[#4fb477]" /> Ironhouse Body, Workouts &amp; Medical
            </h3>
            <p className="mt-0.5 text-[11px] text-[#9896a3]">
              Frame: <span className="text-[#ecebe4] font-medium">{frameLabel(frame)}</span> · Strength{' '}
              <span className="text-[#4fb477] font-semibold tabular-nums">{str}/100</span> · Intimidate{' '}
              <span className="text-[#d6a754] tabular-nums">{perc.intimidateBonus >= 0 ? `+${perc.intimidateBonus}` : perc.intimidateBonus}</span>{' '}
              · Gym sets left <span className="text-[#ecebe4] tabular-nums">{Math.max(0, MAX_GYM_SETS_PER_TURN - liftUsed)}/{MAX_GYM_SETS_PER_TURN}</span>
            </p>
            {perc.reactionHint && <p className="mt-1 text-[10px] italic text-[#c8963e]">{perc.reactionHint}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
            <button
              type="button"
              disabled={!canBag}
              onClick={() => onBodyAction('cardio_bag')}
              className="border border-[#4fb477]/70 bg-[#132018] px-2.5 py-1.5 text-left hover:border-[#4fb477] disabled:opacity-40"
            >
              <div className="text-[10px] font-semibold text-[#ecebe4]">
                Heavy Bag ($18){!canBag && ' · Done'}
              </div>
              <div className="text-[9px] text-[#4fb477]">+2 maxHP · -14 stress</div>
            </button>
            <div className="border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-center">
              <div className="text-[9px] uppercase text-[#6c6a76]">Fatigue</div>
              <div className={b.fatigue > 70 ? 'text-[#d96363] font-semibold' : 'text-[#ecebe4]'}>{b.fatigue}%</div>
            </div>
            <div className="border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-center">
              <div className="text-[9px] uppercase text-[#6c6a76]">Food Tank</div>
              <div className={tankLow ? 'text-[#d96363] font-semibold' : 'text-[#4fb477]'}>{Math.round(state.player.food)}%</div>
            </div>
          </div>
        </div>
        {tankLow && (
          <div className="mt-2.5 border border-[#b23a3a]/60 bg-[#241313] px-3 py-1.5 text-[10px] text-[#e08282]">
            Food below 38% — hypertrophy gains are blocked until you eat or meal prep.
          </div>
        )}
        {(b.proteinBoost > 0 || b.creatineTurns > 0 || (b.gearTurns ?? 0) > 0 || (b.gearStack ?? 0) > 0) && (() => {
          const risk = getGearRiskLevel(b);
          return (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
              {b.proteinBoost > 0 && <span className="text-[#4fb477]">Protein Active ({b.proteinBoost}m)</span>}
              {b.creatineTurns > 0 && <span className="text-[#6fa2d4]">Creatine Loaded ({b.creatineTurns}m)</span>}
              {(b.gearTurns ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 font-semibold text-[#e0457b]">
                  <PixelStatIcon id="gear" color="#e0457b" size={12} />
                  Gear Boost ({b.gearTurns}m · Stack {b.gearStack ?? 1} · {risk.toUpperCase()} OD)
                </span>
              )}
              {(b.gearTurns ?? 0) === 0 && (b.gearStack ?? 0) > 0 && (
                <span className="text-[#c8963e]">
                  Heart Strain Cooling (Stack {b.gearStack})
                </span>
              )}
            </div>
          );
        })()}
      </section>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {MUSCLE_META.map((m) => {
          const val = b[m.id];
          const pend = b.pending[m.id] ?? 0;
          return (
            <section key={m.id} className="border border-[#262632] bg-[#111115] p-3 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#ecebe4]">{m.label}</div>
                  <div className="text-[10px] text-[#6c6a76]">{m.exercise} · {m.caliExercise}</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs font-semibold text-[#4fb477]">{val.toFixed(1)}</div>
                  {pend > 0 && <div className="text-[9px] text-[#d6a754]">+{pend.toFixed(1)} queued</div>}
                </div>
              </div>
              <div className="h-2 bg-[#0a0a0c] border border-[#262632]/70">
                <div className="h-full bg-[#4fb477]" style={{ width: `${Math.min(100, val)}%` }} />
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  disabled={liftCapped}
                  onClick={() => onTrainMuscle(m.id, 'cali')}
                  className="h-7 border border-[#2e8b57]/80 bg-[#132018] text-[10px] text-[#4fb477] hover:border-[#4fb477] disabled:opacity-40"
                >
                  Cali $0
                </button>
                <button
                  type="button"
                  disabled={liftCapped}
                  onClick={() => onTrainMuscle(m.id, 'form')}
                  className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                >
                  Form $10
                </button>
                <button
                  type="button"
                  disabled={liftCapped}
                  onClick={() => onTrainMuscle(m.id, 'heavy')}
                  className="h-7 border border-[#c8963e]/70 bg-[#1e1810] text-[10px] text-[#d6a754] hover:border-[#d6a754] disabled:opacity-40"
                >
                  Heavy $15
                </button>
                <button
                  type="button"
                  disabled={liftCapped}
                  onClick={() => onTrainMuscle(m.id, 'ego')}
                  className="h-7 border border-[#b23a3a]/70 bg-[#241313] text-[10px] text-[#e08282] hover:border-[#d96363] disabled:opacity-40"
                >
                  Ego $15
                </button>
              </div>
            </section>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <h3 className="text-xs font-semibold text-[#ecebe4]">Nutrition &amp; Recovery</h3>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!canMeal}
              onClick={() => onBodyAction('quick_meal')}
              className="border border-[#d8d4c8]/60 bg-[#0a0a0c] p-2.5 text-left hover:border-[#d8d4c8] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Hot Meal (${getMealActionCost(15)}) · {mealLeft}/2
              </div>
              <div className="text-[10px] text-[#9896a3]">+35 food · +6 HP</div>
            </button>
            <button
              type="button"
              disabled={!canRest}
              onClick={() => onBodyAction('rest')}
              className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#d8d4c8] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Rest Day (Free){!canRest && ' · Done'}
              </div>
              <div className="text-[10px] text-[#9896a3]">-38 fatigue · -14 stress</div>
            </button>
            <button
              type="button"
              disabled={!canProtein}
              onClick={() => onBodyAction('protein')}
              className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Protein Shake (${getMealActionCost(18)}){!canProtein && ' · Done'}
              </div>
              <div className="text-[10px] text-[#9896a3]">+16 food · 2m gain boost</div>
            </button>
            <button
              type="button"
              disabled={!canCreatine}
              onClick={() => onBodyAction('creatine')}
              className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#6fa2d4] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Creatine (${getMealActionCost(35)}){!canCreatine && ' · Done'}
              </div>
              <div className="text-[10px] text-[#9896a3]">+25% hypertrophy (4m)</div>
            </button>
            <button
              type="button"
              disabled={!canMealPrep}
              onClick={() => onBodyAction('meal_prep')}
              className="col-span-2 border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Full Meal Prep (${getMealActionCost(45)}){!canMealPrep && ' · Done'}
              </div>
              <div className="text-[10px] text-[#9896a3]">100 food · 3m protein boost · -6 stress</div>
            </button>
            <button
              type="button"
              disabled={!canUseTurnAction(state, 'body:gear', 2)}
              onClick={() => onSteroidDeal('locker')}
              className="col-span-2 border border-[#b23a3a]/70 bg-[#1d1115] p-2.5 text-left hover:border-[#e0457b] disabled:opacity-40"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#f2a6ba]">
                <span className="inline-flex items-center gap-1.5">
                  <PixelStatIcon id="gear" color="#e0457b" size={12} />
                  Locker Deal Vial (${STEROID_SOURCE_SPEC.locker.cost})
                </span>
                <span className="text-[10px] text-[#d6a754] tabular-nums">
                  Stack {b.gearStack ?? 0} · {getGearRiskLevel(b) === 'none' ? 'Shady' : `${getGearRiskLevel(b).toUpperCase()} OD`}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-[#c995a3]">
                +STR &amp; 1.65× gains ({STEROID_SOURCE_SPEC.locker.durationMonths}m) · -8 HP, +10 stress · dirty vial / OD risk
              </div>
            </button>
          </div>
        </section>

        <section className="border border-[#262632] bg-[#111115] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#ecebe4]">Medical, Mind &amp; Injury Care</h3>
            {(state.player.karma ?? 0) >= 25 && (
              <span className="text-[10px] text-[#4fb477]">Good Karma: -20% Medical</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!canDoctor}
              onClick={() => onLifeActivity('doctor')}
              className="border border-[#4a7ba7]/70 bg-[#141d26] p-2 text-left hover:border-[#6fa2d4] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Doctor (${getKarmaPrice(65, state.player.karma ?? 0, 'clean')}){!canDoctor && ' · Done'}
              </div>
              <div className="text-[10px] text-[#9896a3]">Full HP · treats body &amp; -1m inj</div>
            </button>
            <button
              type="button"
              disabled={!canTherapy}
              onClick={() => onLifeActivity('therapy')}
              className="border border-[#7c5cbf]/70 bg-[#181326] p-2 text-left hover:border-[#a385e0] disabled:opacity-40"
            >
              <div className="text-xs font-semibold text-[#ecebe4]">
                Therapy (${getKarmaPrice(80, state.player.karma ?? 0, 'clean')}){!canTherapy && ' · Done'}
              </div>
              <div className="text-[10px] text-[#9896a3]">Stress 0 · treats mind</div>
            </button>
          </div>

          {((state.player.drugTolerance ?? 0) > 0 || conds.length > 0) && (
            <div className="space-y-1.5 border-t border-[#262632] pt-2">
              {(state.player.drugTolerance ?? 0) > 0 && (
                <div className="flex items-center justify-between text-[10px] text-[#c8963e] tabular-nums">
                  <span>Substance Tolerance · {state.player.drugTolerance}%</span>
                  <span>{getTotalStashUnits(state)}u in stash</span>
                </div>
              )}
              {conds.length > 0 && (
                <div className="text-[10px] uppercase tracking-wider text-[#d96363]">Health &amp; Mind Conditions ({conds.length})</div>
              )}
              {conds.map((c) => {
                const cost = c.kind === 'mental' ? 95 : 60;
                const canTreat = canUseTurnAction(state, `cond:treat:${c.id}`, 1);
                return (
                  <div key={c.id} className="flex items-center justify-between gap-2 border border-[#5a2828] bg-[#1a1111] p-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#ecebe4]">
                        {c.label} <span className="text-[9px] uppercase text-[#c8963e]">{c.kind}</span>
                      </div>
                      <div className="text-[10px] text-[#9896a3]">
                        {c.effect} {c.treated ? '· Treated' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canTreat}
                      onClick={() => onTreatCondition(c.id)}
                      className="h-7 shrink-0 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                    >
                      {canTreat ? `Care $${cost}` : 'Done'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {(() => {
            const ad = ensureAddictionState({
              ...state.player,
              conditions: conds,
            });
            const activeSubs = ALL_SUBSTANCES.map((k) => ({
              spec: SUBSTANCE_META[k],
              st: ad.substances[k],
            })).filter((x) => x.st && (x.st.dependency > 0 || x.st.tolerance > 0));
            const canDetox = canUseTurnAction(state, 'body:detox', 1) && (ad.rehabMonthsLeft ?? 0) === 0;
            const hasRehabCash = state.player.cash + state.player.bank >= 2500 && !state.prison;
            return (
              <div className="space-y-2 border-t border-[#262632] pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] tabular-nums">
                  <span className="uppercase tracking-wider text-[#ecebe4]">
                    Addiction &amp; Recovery · {ad.overallDependencyScore}% Dep
                  </span>
                  <span className="text-[#9896a3]">
                    {ad.hasSoberClarityPerk ? (
                      <span className="font-semibold text-[#4fb477]">Sober Clarity · </span>
                    ) : null}
                    Clean Streak {ad.soberStreakTurns}m
                  </span>
                </div>

                {(ad.rehabMonthsLeft ?? 0) > 0 && (
                  <div className="border border-[#4a7ba7]/70 bg-[#121c26] px-2.5 py-1.5 text-[10px] text-[#8fc1f0] tabular-nums">
                    Inpatient Rehab Active · {ad.rehabMonthsLeft} month{ad.rehabMonthsLeft === 1 ? '' : 's'} remaining
                  </div>
                )}

                {ad.promisedQuitUntilTurn && state.turn <= ad.promisedQuitUntilTurn && (
                  <div className="border border-[#c8963e]/60 bg-[#1e1810] px-2.5 py-1 text-[10px] text-[#d6a754] tabular-nums">
                    Sobriety Promise Active ({ad.promisedQuitUntilTurn - state.turn + 1}m left) — one slip breaks trust
                  </div>
                )}

                {activeSubs.length === 0 ? (
                  <p className="text-[10px] text-[#6c6a76]">System clean. No active substance hooks.</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeSubs.map(({ spec, st }) => {
                      const dep = st?.dependency ?? 0;
                      const tol = st?.tolerance ?? 0;
                      const wth = Boolean(st?.withdrawalActive);
                      return (
                        <div key={spec.id} className="border border-[#262632] bg-[#0a0a0c] p-2 text-[10px] tabular-nums">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#ecebe4]">
                              {spec.shortLabel}
                              {wth && <span className="ml-1.5 text-[#d96363]">· Withdrawal</span>}
                            </span>
                            <span className="text-[#9896a3]">
                              Dep {dep}% · Tol {tol}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 bg-[#18181f]">
                            <div
                              className="h-full"
                              style={{
                                width: `${Math.min(100, dep)}%`,
                                backgroundColor: wth || dep >= 60 ? '#d96363' : dep >= 35 ? '#c8963e' : '#6fa2d4',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!canDetox || activeSubs.length === 0}
                    onClick={() => onDetoxAction('church')}
                    className="h-8 border border-[#4fb477]/70 bg-[#132018] px-2 text-[10px] font-medium text-[#4fb477] hover:border-[#4fb477] disabled:opacity-40"
                  >
                    {canUseTurnAction(state, 'body:detox', 1) ? 'Church Detox ($0 · -28%)' : 'Detox Logged (Done)'}
                  </button>
                  <button
                    type="button"
                    disabled={!canDetox || !hasRehabCash || activeSubs.length === 0}
                    onClick={() => onDetoxAction('clinic')}
                    className="h-8 border border-[#4a7ba7]/70 bg-[#141d26] px-2 text-[10px] font-medium text-[#6fa2d4] hover:border-[#6fa2d4] disabled:opacity-40"
                  >
                    {(ad.rehabMonthsLeft ?? 0) > 0
                      ? `Rehab (${ad.rehabMonthsLeft}m left)`
                      : 'Private Rehab ($2,500 · 2m)'}
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="space-y-1.5 border-t border-[#262632] pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-[#d6a754]">Active Injuries ({injs.length})</span>
              {injs.length > 0 && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={!canRehab}
                    onClick={() => onBodyAction('rehab_clinic')}
                    className="h-6 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                  >
                    {canRehab ? 'Clinic $85' : 'Done'}
                  </button>
                  <button
                    type="button"
                    disabled={!canRehab}
                    onClick={() => onBodyAction('rehab_pt')}
                    className="h-6 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                  >
                    {canRehab ? 'Full PT $140' : 'Done'}
                  </button>
                </div>
              )}
            </div>
            {injs.length === 0 ? (
              <p className="text-[10px] text-[#6c6a76]">No active injuries. Don&apos;t ego lift on high fatigue.</p>
            ) : (
              injs.map((inj) => (
                <div key={inj.id} className="flex items-center justify-between border border-[#5a2828] bg-[#1a1111] px-2.5 py-1.5 text-[11px]">
                  <div>
                    <div className="font-semibold text-[#ecebe4]">{inj.label}</div>
                    <div className="text-[10px] text-[#9896a3] capitalize">
                      {inj.location} · {inj.severity} · from {inj.source}
                    </div>
                  </div>
                  <div className="text-right text-[10px] tabular-nums">
                    {inj.permanent ? (
                      <span className="text-[#d96363] font-semibold">Permanent Wear</span>
                    ) : (
                      <span className={inj.rehabbed ? 'text-[#4fb477]' : 'text-[#c8963e]'}>
                        {inj.monthsLeft}m {inj.rehabbed ? '(rehab)' : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
});
