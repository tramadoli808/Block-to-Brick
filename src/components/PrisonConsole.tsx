import React, { useState } from 'react';
import {
  Briefcase,
  Dumbbell,
  Gavel,
  HeartPulse,
  Lock,
  MessageSquare,
  ShieldAlert,
  ShoppingBag,
  Stethoscope,
  Swords,
  Wrench,
} from 'lucide-react';
import { computeStrength, defaultBodyState, frameLabel, computeBodyFrame, MAX_GYM_SETS_PER_TURN } from '../game/bodyAndEncounters';
import { PRISON_GANGS, PRISON_JOBS } from '../game/data';
import type { PrisonActionId } from '../game/engine';
import { getCellmateNpc, hasPrisonShank } from '../game/prisonAndCourt';
import type { GameState } from '../game/types';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';
import { PixelPortrait } from './PixelPortrait';

interface PrisonConsoleProps {
  state: GameState;
  onAction: (action: PrisonActionId) => void;
  headingFont: string;
}

export const PrisonConsole: React.FC<PrisonConsoleProps> = ({ state, onAction, headingFont }) => {
  const [confirmEscape, setConfirmEscape] = useState(false);
  const pr = state.prison;
  if (!pr) return null;

  const p = state.player;
  const inSolitary = pr.solitaryMonths > 0;
  const served = Math.max(0, pr.totalSentence - pr.monthsLeft);
  const pct = Math.min(100, Math.round((served / Math.max(1, pr.totalSentence)) * 100));
  const activeInjuries = (p.injuries ?? []).filter((i) => i.monthsLeft > 0);
  const activeConds = p.conditions ?? [];
  const emergencyTriage = p.hp <= 45;
  const solitaryEmergency = p.hp <= 30;
  const crisisPsych = p.stress >= 70;
  const isIron = pr.gangId === 'iron_block';
  const foodCost = isIron ? 11 : 15;
  const freshCost = isIron ? 8 : 12;
  const rehabCost = isIron ? 16 : 20;
  const armedShank = hasPrisonShank(p, pr);

  const mate = getCellmateNpc(state);
  const mateActive = !mate || (mate.alive && mate.inPrison);
  const mateGang = mate?.gangId ? state.gangs.find((g) => g.id === mate.gangId) : null;
  const releasedExMates = state.npcs.filter((n) => n.alive && !n.inPrison && n.role === 'Ex-Cellmate');

  const b = p.body ?? defaultBodyState();
  const str = computeStrength(b, p.injuries ?? []);
  const frame = frameLabel(computeBodyFrame(b));

  const canTalkMate = canUseTurnAction(state, 'prison:cellmate_talk', 1);
  const canFightMate = canUseTurnAction(state, 'prison:cellmate_fight', 1);
  const canInfVisit = canUseTurnAction(state, 'prison:infirmary_visit', 1);
  const canInfPsych = canUseTurnAction(state, 'prison:infirmary_psych', 1);
  const canInfRehab = canUseTurnAction(state, 'prison:infirmary_rehab', 1);
  const yardUsed = getTurnActionCount(state, 'body:train');
  const yardCapped = yardUsed >= MAX_GYM_SETS_PER_TURN || b.fatigue >= 95;
  const canCraftShank = canUseTurnAction(state, 'prison:craft_shank', 1);
  const commFoodUsed = getTurnActionCount(state, 'prison:comm_food');
  const canCommFresh = canUseTurnAction(state, 'prison:comm_fresh', 1);
  const canJobSwitch = canUseTurnAction(state, 'prison:job_switch', 1);
  const canGangSwitch = canUseTurnAction(state, 'prison:gang_switch', 1);

  const gangPerkLabel =
    pr.gangId === 'south_yard'
      ? 'South Yard (+gym/+fight/+escape)'
      : pr.gangId === 'iron_block'
        ? 'Iron Block (-$4 comm/-shank bust)'
        : pr.gangId === 'east_pod'
          ? 'East Pod (+$8/m/+6 beh/-shakedowns)'
          : null;

  const handleEscapeClick = () => {
    if (state.settings.confirmDangerous && !confirmEscape) {
      setConfirmEscape(true);
      return;
    }
    setConfirmEscape(false);
    onAction('attempt_escape');
  };

  return (
    <div className="space-y-3">
      {/* Header booking card */}
      <div className="border border-[#b23a3a]/60 bg-[#140e0e] p-3">
        <div className="flex items-start gap-3">
          <PixelPortrait
            skinTone={p.skinTone}
            gender={p.gender}
            hairStyle={p.hairStyle}
            hairColor={p.hairColor}
            hairDyed={p.hairDyed}
            tattoo={p.tattoo}
            facialHair={p.facialHair}
            earrings={p.earrings}
            scars={p.scars}
            bruises={p.bruises}
            age={p.ageYears}
            inPrison
            solitary={inSolitary}
            size={68}
            seed={p.name}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className={`${headingFont} text-xl leading-none text-[#ecebe4]`}>County Pod B</h2>
              <span className="text-[11px] font-semibold text-[#d96363] tabular-nums">
                {pr.monthsLeft}m left / {pr.totalSentence}m
              </span>
            </div>
            <p className="text-[11px] text-[#9896a3]">
              {p.name} · Commissary <span className="text-[#4fb477] tabular-nums">${pr.commissaryBalance}</span>
              {armedShank && <span className="ml-2 text-[#d6a754]">· Shank hidden</span>}
              {gangPerkLabel && <span className="ml-2 text-[#a385e0]">· {gangPerkLabel}</span>}
            </p>
            {inSolitary && (
              <div className="flex items-center gap-1.5 border border-[#b23a3a] bg-[#241313] px-2 py-1 text-[10px] text-[#e08282]">
                <Lock className="h-3 w-3 shrink-0" />
                <span>Solitary lock-down · {pr.solitaryMonths} month{pr.solitaryMonths === 1 ? '' : 's'} remaining. Advance turn or gamble an escape.</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <div className="flex justify-between text-[9px] text-[#9896a3]">
                  <span>Time Served</span>
                  <span className="tabular-nums">{pct}%</span>
                </div>
                <div className="mt-0.5 h-1.5 bg-[#0a0a0c]">
                  <div className="h-full bg-[#c86a2b]" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[9px] text-[#9896a3]">
                  <span>Good Behavior</span>
                  <span className="tabular-nums">{pr.goodBehavior}</span>
                </div>
                <div className="mt-0.5 h-1.5 bg-[#0a0a0c]">
                  <div className="h-full bg-[#4fb477]" style={{ width: `${pr.goodBehavior}%` }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Real NPC Cellmate Card */}
      <div className="border border-[#262632] bg-[#111115] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <PixelPortrait
              skinTone={mate?.skinTone ?? pr.cellmateSkin}
              gender={mate?.gender ?? pr.cellmateGender}
              hairStyle={mate?.hairStyle ?? pr.cellmateHair}
              hairColor={mate?.hairColor ?? pr.cellmateHairColor}
              facialHair={mate?.facialHair}
              scars={mate?.scars}
              bruises={mate?.bruises}
              inPrison={mateActive}
              size={44}
              seed={mate?.name ?? pr.cellmateName}
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#ecebe4] truncate">
                {mateActive ? `Cellmate: ${mate?.name ?? pr.cellmateName}` : 'Bunk Vacant (New Intake Pending)'}
              </div>
              <div className="text-[10px] text-[#9896a3] tabular-nums">
                {mateActive ? (
                  <>
                    Bond {mate ? (mate.bond >= 0 ? `+${mate.bond}` : mate.bond) : pr.cellmateBond >= 0 ? `+${pr.cellmateBond}` : pr.cellmateBond}
                    {mate && (
                      <>
                        {' · '}
                        {mate.age}y · <span className="text-[#d6a754]">{mate.prisonMonths}m bid</span>
                        {mateGang && <span style={{ color: mateGang.color }}> · {mateGang.tag}</span>}
                        {mate.grudge !== 'none' && <span className="text-[#d96363]"> · {mate.grudge}</span>}
                      </>
                    )}
                  </>
                ) : (
                  'Previous bunkie walked out or transferred. New bunkie arrives next turn.'
                )}
              </div>
            </div>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={inSolitary || !mateActive || !canTalkMate}
              onClick={() => onAction('cellmate_talk')}
              className="inline-flex h-8 items-center gap-1 border border-[#262632] bg-[#18181f] px-2.5 text-[10px] text-[#d8d4c8] disabled:opacity-40"
            >
              <MessageSquare className="h-3 w-3" /> {canTalkMate ? 'Talk' : 'Done'}
            </button>
            <button
              type="button"
              disabled={inSolitary || !mateActive || !canFightMate}
              onClick={() => onAction('cellmate_fight')}
              className="inline-flex h-8 items-center gap-1 border border-[#b23a3a]/60 bg-[#1f1313] px-2.5 text-[10px] text-[#e08282] disabled:opacity-40"
            >
              <Swords className="h-3 w-3" /> {canFightMate ? 'Fight' : 'Done'}
            </button>
          </div>
        </div>
        {releasedExMates.length > 0 && (
          <div className="border-t border-[#262632] pt-1.5 text-[10px] text-[#6fa2d4]">
            Outside Contacts ({releasedExMates.map((m) => m.name).join(', ')}): released early — check People after your bid to chop it up.
          </div>
        )}
      </div>

      {/* County Infirmary / Medical Bay */}
      <div className="border border-[#4a7ba7]/60 bg-[#0e151d] p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#6fa2d4]">
            <Stethoscope className="h-3.5 w-3.5" /> County Infirmary / Hospital
          </div>
          <span className="text-[10px] text-[#9896a3] tabular-nums">
            HP <span className={p.hp <= 45 ? 'font-semibold text-[#d96363]' : 'text-[#4fb477]'}>{Math.round(p.hp)}/{p.maxHp}</span>
            {activeConds.length > 0 && <span className="ml-2 text-[#e08282]">{activeConds.length} cond</span>}
            {activeInjuries.length > 0 && <span className="ml-2 text-[#d6a754]">{activeInjuries.length} inj</span>}
          </span>
        </div>
        {(activeConds.length > 0 || activeInjuries.length > 0) && (
          <div className="space-y-0.5 text-[10px] text-[#d8d4c8]">
            {activeConds.map((c) => (
              <div key={c.id}>
                • {c.label} <span className="text-[#9896a3]">({c.treated ? 'medicated' : 'untreated'})</span>
              </div>
            ))}
            {activeInjuries.map((inj) => (
              <div key={inj.id}>
                • {inj.label} <span className="text-[#9896a3]">({inj.monthsLeft}m left{inj.rehabbed ? ', braced' : ''})</span>
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <button
            type="button"
            disabled={!canInfVisit || (inSolitary && !solitaryEmergency) || (!emergencyTriage && pr.commissaryBalance < 15)}
            onClick={() => onAction('infirmary_visit')}
            className="flex items-center gap-1.5 border border-[#4a7ba7]/70 bg-[#141d26] p-2 text-left text-[11px] text-[#ecebe4] disabled:opacity-40"
          >
            <HeartPulse className="h-3.5 w-3.5 shrink-0 text-[#4fb477]" />
            <span className="truncate">
              {!canInfVisit ? 'Sick Call (Done)' : emergencyTriage ? 'Emergency Triage (Free)' : 'Sick Call / Meds ($15)'}
            </span>
          </button>
          <button
            type="button"
            disabled={!canInfPsych || inSolitary || (!crisisPsych && pr.commissaryBalance < 10)}
            onClick={() => onAction('infirmary_psych')}
            className="flex items-center gap-1.5 border border-[#7c5cbf]/70 bg-[#181326] p-2 text-left text-[11px] text-[#ecebe4] disabled:opacity-40"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#a385e0]" />
            <span className="truncate">
              {!canInfPsych ? 'Psych Check-In (Done)' : crisisPsych ? 'Psych Crisis (Free)' : 'Psych Check-In ($10)'}
            </span>
          </button>
          <button
            type="button"
            disabled={!canInfRehab || inSolitary || activeInjuries.length === 0 || pr.commissaryBalance < rehabCost}
            onClick={() => onAction('infirmary_rehab')}
            className="flex items-center gap-1.5 border border-[#c8963e]/70 bg-[#211a10] p-2 text-left text-[11px] text-[#ecebe4] disabled:opacity-40"
          >
            <Wrench className="h-3.5 w-3.5 shrink-0 text-[#d6a754]" />
            <span className="truncate">{!canInfRehab ? 'Rehab (Done)' : `Brace & Rehab ($${rehabCost})`}</span>
          </button>
        </div>
      </div>

      {/* Yard Iron (Body Hypertrophy) & Commissary */}
      <div className="border border-[#262632] bg-[#111115] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#9896a3]">
            <Dumbbell className="h-3.5 w-3.5 text-[#4fb477]" /> Yard Iron ({Math.max(0, MAX_GYM_SETS_PER_TURN - yardUsed)}/{MAX_GYM_SETS_PER_TURN} sets left)
          </div>
          <span className="text-[10px] text-[#9896a3] tabular-nums">
            {frame} · STR <span className="text-[#4fb477] font-semibold">{str}</span> · Fatigue {b.fatigue}% · Food {Math.round(p.food)}%
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              ['yard_chest', 'Chest', b.chest],
              ['yard_lats', 'Lats', b.lats],
              ['yard_arms', 'Arms', b.arms],
              ['yard_legs', 'Legs', b.legs],
              ['yard_core', 'Core', b.core],
            ] as Array<[PrisonActionId, string, number]>
          ).map(([id, label, val]) => (
            <button
              key={id}
              type="button"
              disabled={inSolitary || yardCapped}
              onClick={() => onAction(id)}
              className="border border-[#262632] bg-[#0a0a0c] px-1.5 py-1.5 text-center hover:border-[#4fb477] disabled:opacity-40"
            >
              <div className="text-[10px] font-semibold text-[#ecebe4]">{label}</div>
              <div className="text-[9px] text-[#4fb477] tabular-nums">{val.toFixed(0)}</div>
            </button>
          ))}
        </div>

        <div className="space-y-1.5 border-t border-[#262632]/70 pt-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#9896a3]">
            <span className="text-[#4fb477]">Bodyweight · Free</span>
            <span>{inSolitary ? 'Solitary Floor Safe' : 'Yard Bars / Cell Floor'}</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['cali_chest', 'Push-Ups'],
                ['cali_lats', 'Pull-Ups'],
                ['cali_arms', 'Diamonds'],
                ['cali_legs', 'Jumps'],
                ['cali_core', 'Raises'],
              ] as Array<[PrisonActionId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                disabled={yardCapped}
                onClick={() => onAction(id)}
                className="border border-[#2e8b57]/70 bg-[#132018] px-1 py-1.5 text-center hover:border-[#4fb477] disabled:opacity-40"
              >
                <div className="text-[10px] font-semibold text-[#4fb477] truncate">{label}</div>
                <div className="text-[9px] text-[#9896a3]">$0</div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 border-t border-[#262632] pt-2">
          <button
            type="button"
            disabled={inSolitary || armedShank || !canCraftShank}
            onClick={() => onAction('craft_shank')}
            className="flex items-center gap-1.5 border border-[#262632] bg-[#18181f] p-2 text-left text-[11px] text-[#d6a754] disabled:opacity-40"
          >
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {armedShank ? 'Shank Ready' : !canCraftShank ? 'Tried (Done)' : 'Craft Shank'}
            </span>
          </button>
          <button
            type="button"
            disabled={inSolitary || pr.commissaryBalance < foodCost || commFoodUsed >= 2 || (p.food >= 100 && p.hp >= p.maxHp)}
            onClick={() => onAction('commissary_food')}
            className="flex items-center gap-1.5 border border-[#262632] bg-[#18181f] p-2 text-left text-[11px] text-[#ecebe4] disabled:opacity-40"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#6fa2d4]" />
            <span className="truncate">
              {commFoodUsed >= 2 ? 'Ramen (2/2)' : `Ramen ($${foodCost})`}
            </span>
          </button>
          <button
            type="button"
            disabled={inSolitary || pr.commissaryBalance < freshCost || !canCommFresh}
            onClick={() => onAction('commissary_fresh')}
            className="flex items-center gap-1.5 border border-[#262632] bg-[#18181f] p-2 text-left text-[11px] text-[#ecebe4] disabled:opacity-40"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#a385e0]" />
            <span className="truncate">{canCommFresh ? `Fresh ($${freshCost})` : 'Fresh (Done)'}</span>
          </button>
        </div>
      </div>

      {/* Prison Jobs */}
      <div className="border border-[#262632] bg-[#111115] p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#9896a3]">
          <Briefcase className="h-3 w-3" /> County Work Detail{!canJobSwitch && ' · Assigned'}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {PRISON_JOBS.map((job) => {
            const active = pr.jobId === job.id;
            const actionId = `job_${job.id}` as PrisonActionId;
            return (
              <button
                key={job.id}
                type="button"
                disabled={inSolitary || active || !canJobSwitch}
                onClick={() => onAction(actionId)}
                className={`border p-2 text-left disabled:opacity-40 ${
                  active ? 'border-[#4fb477] bg-[#15211a] text-[#ecebe4] disabled:opacity-100' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                }`}
              >
                <div className="text-[11px] font-semibold truncate">{job.label}{active ? ' ✓' : ''}</div>
                <div className="text-[9px] tabular-nums">+${job.pay}/m · +{job.behavior} beh</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Prison Gangs */}
      <div className="border border-[#262632] bg-[#111115] p-3 space-y-2">
        <div className="text-[10px] uppercase tracking-wider text-[#9896a3]">
          Yard Politics{!canGangSwitch && ' · Locked this month'}
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {PRISON_GANGS.filter((g) => g.id !== 'none').map((g) => {
            const active = pr.gangId === g.id;
            const actionId =
              g.id === 'south_yard' ? 'gang_south' : g.id === 'iron_block' ? 'gang_iron' : 'gang_east';
            return (
              <button
                key={g.id}
                type="button"
                disabled={inSolitary || active || !canGangSwitch}
                onClick={() => onAction(actionId)}
                className={`border p-2 text-left disabled:opacity-40 ${
                  active ? 'border-[#ecebe4] bg-[#18181f] disabled:opacity-100' : 'border-[#262632] bg-[#0a0a0c]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                  <span className="h-2 w-2 shrink-0" style={{ backgroundColor: g.color }} />
                  {g.name}{active ? ' ✓' : ''}
                </div>
                <div className="mt-0.5 text-[9px] text-[#9896a3]">{g.perk}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Appeal & Escape */}
      <div className="border border-[#262632] bg-[#111115] p-3 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={inSolitary || pr.appealUsed}
            onClick={() => onAction('file_appeal')}
            className="flex h-10 items-center justify-center gap-1.5 border border-[#4a7ba7] bg-[#141d26] text-[11px] font-semibold text-[#6fa2d4] disabled:opacity-40"
          >
            <Gavel className="h-3.5 w-3.5" />
            {pr.appealUsed ? 'Appeal Used' : 'File Appeal'}
          </button>
          <button
            type="button"
            onClick={handleEscapeClick}
            className={`flex h-10 items-center justify-center gap-1.5 border text-[11px] font-semibold ${
              confirmEscape
                ? 'border-[#e08282] bg-[#3a1616] text-[#ecebe4]'
                : 'border-[#b23a3a] bg-[#1f1313] text-[#d96363]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {confirmEscape ? 'Confirm Fence Run' : 'Attempt Escape'}
          </button>
        </div>
        {confirmEscape && (
          <div className="flex items-center justify-between text-[10px] text-[#e08282]">
            <span>Caught = +5m sentence &amp; 3m Solitary. Success = Wanted Fugitive.</span>
            <button type="button" onClick={() => setConfirmEscape(false)} className="underline text-[#9896a3]">
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
