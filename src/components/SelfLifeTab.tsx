import React, { useState } from 'react';
import { BookOpen, Flame, GraduationCap, Landmark, Plus, Receipt, ShieldCheck, Star, X } from 'lucide-react';
import { playSfx } from '../game/audio';
import {
  buyoutMusicLabel,
  getPlayerArtistName,
  performMusicGig,
  setArtistAlias,
  signMusicLabel,
} from '../game/careers';
import { EDUCATION_PROGRAMS, MUSIC_GIG_CATALOG, MUSIC_LABEL_CATALOG, SKILL_META } from '../game/data';
import {
  FOCUS_HABITS,
  FOCUS_HABIT_MAP,
  MAX_FOCUS_SLOTS,
  ensureFocusState,
  getFocusLoadLabel,
  getFocusTier,
} from '../game/focusSlots';
import {
  MOTEL_MONTHLY_COST,
  computeMonthlyBills,
  defaultSkills,
  getEligibleCouchHosts,
  getHousingLabel,
  getLoanCap,
  getPrimaryCommittedPartner,
  getSectorHomesList,
  hasPermanentHome,
  meetsEducation,
  resolveHousingStatus,
} from '../game/lifeSim';
import { isMusicReduxActive } from '../game/musicRedux';
import { getActiveSectorKind } from '../game/presenceAndLeads';
import { isRegionActive } from '../game/region';
import type { EducationLevel, FocusHabitId, GameState, MusicGigTier, RegionSectorKey, SkillKey } from '../game/types';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';
import { MusicReduxHubPanel } from './MusicReduxHubPanel';

interface SelfLifeTabProps {
  state: GameState;
  onEnroll: (prog: Exclude<EducationLevel, 'none'>) => void;
  onPracticeSkill: (key: SkillKey) => void;
  onLoan: (mode: 'borrow' | 'repay', amount: number) => void;
  onExpunge: () => void;
  onQuashWarrant: () => void;
  onSetHousing?: (mode: 'street' | 'shelter' | 'car' | 'motel' | 'couch_surf', hostNpcId?: string) => void;
  onSetFocusSlot?: (slotIndex: number, habitId: FocusHabitId | null) => void;
  onJumpToHome?: (sectorKey: RegionSectorKey, tileId: string) => void;
  onSetState?: React.Dispatch<React.SetStateAction<GameState>>;
  onToast?: (msg: string) => void;
}

export const SelfLifeTab: React.FC<SelfLifeTabProps> = ({
  state,
  onEnroll,
  onPracticeSkill,
  onLoan,
  onExpunge,
  onQuashWarrant,
  onSetHousing,
  onSetFocusSlot,
  onJumpToHome,
  onSetState,
  onToast,
}) => {
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasDraft, setAliasDraft] = useState('');
  const p = state.player;
  const focus = ensureFocusState(state);
  const activeCount = focus.slots.filter(Boolean).length;
  const hasRestSlot = focus.slots.includes('mind_rest');
  const loadInfo = getFocusLoadLabel(activeCount, hasRestSlot);
  const bills = computeMonthlyBills(state);
  const housingStatus = resolveHousingStatus(state);
  const housingLabel = getHousingLabel(state);
  const sectorHomesList = getSectorHomesList(state);
  const permanentHome = hasPermanentHome(state);
  const cleanCar = p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) ?? p.vehicles.find((v) => !v.impounded);
  const bestCouchHost = getEligibleCouchHosts(state)[0] ?? null;
  const skills = p.skills ?? defaultSkills();
  const edu = p.education ?? 'none';
  const record = p.criminalRecord ?? [];
  const kids = state.npcs.filter((n) => n.alive && n.isChild);
  const spouse = state.npcs.find((n) => n.alive && n.married);
  const committed = getPrimaryCommittedPartner(state);
  const affairsCount = state.npcs.filter((n) => n.alive && n.affairWithPlayer && n.id !== committed?.id).length;
  const loanCap = getLoanCap(state);

  const groupedRecord = record.reduce<Array<{ charge: string; count: number }>>((acc, charge) => {
    const existing = acc.find((item) => item.charge === charge);
    if (existing) existing.count += 1;
    else acc.push({ charge, count: 1 });
    return acc;
  }, []);

  return (
    <div className="space-y-4">
      {/* 4-Slot Monthly Focus / Grind Routines */}
      {onSetFocusSlot && (
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
              <Flame className="h-4 w-4 text-[#d6a754]" /> Monthly Focus ({activeCount}/{MAX_FOCUS_SLOTS})
            </h3>
            <span
              className={`text-[10px] font-semibold tabular-nums ${
                loadInfo.overloaded ? 'text-[#e08282]' : activeCount === MAX_FOCUS_SLOTS ? 'text-[#4fb477]' : 'text-[#9896a3]'
              }`}
            >
              {loadInfo.label}
              {focus.totalGrindMonths > 0 ? ` · ${focus.totalGrindMonths}m logged` : ''}
            </span>
          </div>
          <p className="text-[10px] text-[#8c8a96]">
            Runs automatically every month. Streaks hit <span className="text-[#6fa2d4]">1.25× (3m)</span>,{' '}
            <span className="text-[#4fb477]">1.5× &amp; half cost (6m)</span>, and{' '}
            <span className="text-[#d6a754]">Mastered perks (12m)</span>. Unslotted habits decay slowly (-1m/mo).
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {focus.slots.map((habitId, idx) => {
              const meta = habitId ? FOCUS_HABIT_MAP[habitId] : null;
              const prog = habitId ? focus.progress[habitId] : null;
              const streak = prog?.streak ?? 0;
              const tier = getFocusTier(streak);
              const pausedInJail = Boolean(meta && state.prison && !meta.jailCompatible);
              return (
                <button
                  key={`focus_slot_${idx}`}
                  type="button"
                  onClick={() => setEditingSlot(editingSlot === idx ? null : idx)}
                  className={`flex min-h-[60px] flex-col items-start justify-center border p-2.5 text-left transition-colors ${
                    editingSlot === idx
                      ? 'border-[#d6a754] bg-[#1a160f]'
                      : meta
                        ? 'border-[#262632] bg-[#0a0a0c] hover:border-[#4b4a5e]'
                        : 'border-dashed border-[#2c2c3a] bg-[#0a0a0c] hover:border-[#d6a754]/70'
                  }`}
                >
                  {meta ? (
                    <>
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                          <span className="h-2 w-2 shrink-0" style={{ backgroundColor: meta.accent }} />
                          {state.prison ? meta.prisonLabel : meta.label}
                          {streak >= 12 && <Star className="h-3 w-3 text-[#d6a754]" />}
                        </span>
                        <span
                          className={`text-[10px] font-semibold tabular-nums ${
                            pausedInJail
                              ? 'text-[#6fa2d4]'
                              : tier.id === 'mastered'
                                ? 'text-[#d6a754]'
                                : tier.id === 'second_nature'
                                  ? 'text-[#4fb477]'
                                  : tier.id === 'locked'
                                    ? 'text-[#6fa2d4]'
                                    : 'text-[#9896a3]'
                          }`}
                        >
                          {pausedInJail ? 'Paused (County)' : `${streak}m · ${tier.label}`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#9896a3]">
                        {meta.shortGain} · <span className="text-[#6c6a76]">{meta.shortCost}</span>
                      </div>
                    </>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[11px] text-[#8c8a96]">
                      <Plus className="h-3.5 w-3.5" /> Assign Slot {idx + 1}
                      {idx === 3 && activeCount === 3 && !hasRestSlot && (
                        <span className="text-[10px] text-[#e08282]">(+5 stress unless Mind &amp; Rest)</span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {editingSlot !== null && (
            <div className="space-y-2 border border-[#d6a754]/60 bg-[#0a0a0c] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#ecebe4]">
                  Choose Habit for Slot {editingSlot + 1}
                </span>
                <div className="flex items-center gap-2">
                  {focus.slots[editingSlot] && (
                    <button
                      type="button"
                      onClick={() => {
                        onSetFocusSlot(editingSlot, null);
                        setEditingSlot(null);
                      }}
                      className="text-[10px] font-semibold text-[#e08282] hover:underline"
                    >
                      Clear Slot
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingSlot(null)}
                    aria-label="Close habit picker"
                    className="flex h-6 w-6 items-center justify-center border border-[#262632] text-[#9896a3] hover:text-[#ecebe4]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {FOCUS_HABITS.map((h) => {
                  const prog = focus.progress[h.id];
                  const streak = prog?.streak ?? 0;
                  const alreadyInSlot = focus.slots.indexOf(h.id);
                  const isCurrent = alreadyInSlot === editingSlot;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        onSetFocusSlot(editingSlot, h.id);
                        setEditingSlot(null);
                      }}
                      className={`flex flex-col items-start border p-2 text-left transition-colors ${
                        isCurrent
                          ? 'border-[#d6a754] bg-[#1a160f]'
                          : 'border-[#262632] bg-[#111115] hover:border-[#4b4a5e]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                          <span className="h-1.5 w-1.5 shrink-0" style={{ backgroundColor: h.accent }} />
                          {state.prison && h.jailCompatible ? h.prisonLabel : h.label}
                        </span>
                        <span className="text-[9px] tabular-nums text-[#9896a3]">
                          {isCurrent
                            ? 'Active here'
                            : alreadyInSlot >= 0
                              ? `Move from #${alreadyInSlot + 1}`
                              : streak > 0
                                ? `${streak}m saved`
                                : !h.jailCompatible
                                  ? 'Outside only'
                                  : 'New'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#9896a3]">{h.shortGain}</div>
                      <div className="text-[9px] text-[#6c6a76]">
                        {h.shortCost} · <span className="text-[#d6a754]">12m: {h.perkLabel}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Bills, Housing & Debt */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
              <Receipt className="h-4 w-4 text-[#c8963e]" /> Monthly Cost of Living
            </h3>
            <span className="text-xs font-semibold text-[#d96363] tabular-nums">-${bills.total}/mo</span>
          </div>
          <div className="divide-y divide-[#262632] text-[11px] tabular-nums">
            <div className="flex justify-between gap-2 py-1">
              <span className="text-[#9896a3]">Housing</span>
              <span
                className={`text-right font-medium ${
                  housingStatus === 'street'
                    ? 'text-[#d96363]'
                    : housingStatus === 'shelter' || housingStatus === 'car' || housingStatus === 'couch_surf'
                      ? 'text-[#d6a754]'
                      : 'text-[#ecebe4]'
                }`}
              >
                {housingLabel}
                {!permanentHome && housingStatus !== 'motel' && (p.homelessMonths ?? 0) > 0
                  ? ` · ${p.homelessMonths}m`
                  : ''}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#9896a3]">
                {bills.housingStatus === 'owned'
                  ? 'Property Tax'
                  : bills.housingStatus === 'leased'
                    ? 'Rent (Leased)'
                    : bills.housingStatus === 'starter'
                      ? 'Rent'
                      : bills.housingStatus === 'motel'
                        ? 'Motel Room'
                        : 'Rent (Unhoused)'}
              </span>
              <span className="text-[#ecebe4]">${bills.housing}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#9896a3]">Utilities</span>
              <span className="text-[#ecebe4]">${bills.utils}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#9896a3]">Vehicle Upkeep ({p.vehicles.length})</span>
              <span className="text-[#ecebe4]">${bills.vehicles}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#9896a3]">Child Care ({kids.filter((k) => k.age < 18).length} under 18)</span>
              <span className="text-[#ecebe4]">${bills.children}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#9896a3]">Min Loan Payment</span>
              <span className="text-[#ecebe4]">${bills.loanMin}</span>
            </div>
            {bills.awayLeases > 0 && (
              <div className="flex justify-between py-1">
                <span className="text-[#9896a3]">Away Regional Leases</span>
                <span className="text-[#ecebe4]">${bills.awayLeases}</span>
              </div>
            )}
            {bills.retainers > 0 && (
              <div className="flex justify-between py-1">
                <span className="text-[#9896a3]">Security &amp; Legal Retainers</span>
                <span className="text-[#6fa2d4]">${bills.retainers}</span>
              </div>
            )}
            {bills.hoa > 0 && (
              <div className="flex justify-between py-1">
                <span className="text-[#9896a3]">Penthouse HOA</span>
                <span className="text-[#d6a754]">${bills.hoa}</span>
              </div>
            )}
            {bills.overhead > 0 && (
              <div className="flex justify-between py-1">
                <span className="text-[#9896a3]">Empire Overhead</span>
                <span className="text-[#d6a754]">${bills.overhead}</span>
              </div>
            )}
          </div>

          {sectorHomesList.length > 0 && (
            <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#ecebe4]">Regional Residences</span>
                <span className="text-[#d6a754] tabular-nums">{sectorHomesList.length}/9 homes</span>
              </div>
              <div className="space-y-1">
                {sectorHomesList.map((home) => (
                  <div key={`${home.sectorKey}:${home.tileId}`} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[#9896a3]">
                      <span className={home.isActive ? 'font-semibold text-[#4fb477]' : 'text-[#ecebe4]'}>
                        {home.cityName}
                      </span>
                      {' · '}
                      {home.label} ({home.kind})
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[#9896a3] tabular-nums">${home.monthlyCost}/m</span>
                      {onJumpToHome && home.isActive && (
                        <button
                          type="button"
                          onClick={() => onJumpToHome(home.sectorKey, home.tileId)}
                          className="border border-[#262632] bg-[#111115] px-1.5 py-0.5 text-[9px] text-[#ecebe4] hover:border-[#d6a754]"
                        >
                          Focus
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!permanentHome && (
            <div className="space-y-2 border border-[#b23a3a]/60 bg-[#1a1112] p-2.5 text-[10px]">
              <div className="text-[#e08282]">
                {housingStatus === 'motel'
                  ? `Temporary motel stay ($${MOTEL_MONTHLY_COST}/mo). Lease or buy a residential tile on the map for permanent housing.`
                  : 'No permanent home. Sleeping rough drains HP, mood, and clout each month — grab temporary shelter or lease/buy a unit on the map.'}
              </div>
              {onSetHousing && !state.prison && (
                <div className="flex flex-wrap gap-1.5">
                  {housingStatus !== 'motel' && (
                    <button
                      type="button"
                      onClick={() => onSetHousing('motel')}
                      className="h-7 whitespace-nowrap border border-[#6fa2d4] bg-[#121c26] px-2 text-[10px] font-medium text-[#ecebe4]"
                    >
                      Motel (${MOTEL_MONTHLY_COST}/mo)
                    </button>
                  )}
                  {bestCouchHost && housingStatus !== 'couch_surf' && (
                    <button
                      type="button"
                      onClick={() => onSetHousing('couch_surf', bestCouchHost.id)}
                      className="h-7 whitespace-nowrap border border-[#4fb477] bg-[#132118] px-2 text-[10px] font-medium text-[#4fb477]"
                    >
                      Crash w/ {bestCouchHost.name.split(' ')[0]}
                    </button>
                  )}
                  {cleanCar && housingStatus !== 'car' && (
                    <button
                      type="button"
                      onClick={() => onSetHousing('car')}
                      className="h-7 whitespace-nowrap border border-[#d6a754] bg-[#211a10] px-2 text-[10px] font-medium text-[#d6a754]"
                    >
                      Sleep in Car
                    </button>
                  )}
                  {housingStatus !== 'shelter' && (
                    <button
                      type="button"
                      onClick={() => onSetHousing('shelter')}
                      className="h-7 whitespace-nowrap border border-[#262632] bg-[#18181f] px-2 text-[10px] font-medium text-[#d8d4c8]"
                    >
                      City Shelter ($0)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {permanentHome && (p.evictionStrikes ?? 0) > 0 && (
            <div className="border border-[#b23a3a] bg-[#241313] px-2.5 py-1.5 text-[10px] text-[#e08282]">
              Eviction warning: {p.evictionStrikes}/3 missed months on {housingLabel}. Cover bills before being put out on the street.
            </div>
          )}
          {(p.evictionHistory ?? 0) > 0 && (
            <div className="text-[10px] text-[#d6a754]">
              Prior evictions: {p.evictionHistory} (+25% deposit on new residential leases)
            </div>
          )}
          <div className="text-[10px] text-[#6c6a76]">
            {spouse ? `Spouse ${spouse.name} adds +$110–200/mo household support.` : 'No spouse income yet.'} · {kids.length} kid{kids.length === 1 ? '' : 's'}
          </div>
          {committed && (
            <div className="text-[10px] text-[#9896a3]">
              Partner: <span className="text-[#ecebe4]">{committed.name}</span>
              {(committed.suspicion ?? 0) > 0 && (
                <span className={(committed.suspicion ?? 0) >= 60 ? 'ml-2 text-[#d96363] font-semibold' : 'ml-2 text-[#c8963e]'}>
                  Suspicion {committed.suspicion}%
                </span>
              )}
              {affairsCount > 0 && <span className="ml-2 text-[#d96363]">· {affairsCount} side affair{affairsCount === 1 ? '' : 's'}</span>}
            </div>
          )}
          {(state.pregnancies ?? []).filter((pr) => pr.discovered).map((pr) => (
            <div key={pr.id} className="border border-[#c8963e]/50 bg-[#1a1711] px-2.5 py-1.5 text-[10px] text-[#d8d4c8]">
              {pr.carrier === 'player'
                ? `Pregnant (${pr.monthsElapsed}/9 mo)${pr.status === 'solo' ? ' · Solo' : ` · w/ ${pr.partnerName}`}`
                : pr.status === 'denied'
                  ? `Denied pregnancy · ${pr.partnerName} (${pr.monthsElapsed}/9 mo)`
                  : `Expecting w/ ${pr.partnerName} (${pr.monthsElapsed}/9 mo)`}
            </div>
          ))}
        </section>

        {/* Loans & Criminal Record */}
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                <Landmark className="h-4 w-4 text-[#6fa2d4]" /> Credit &amp; Loans
              </h3>
              <span className={`text-xs font-semibold tabular-nums ${(p.loanDebt ?? 0) > 0 ? 'text-[#d96363]' : 'text-[#4fb477]'}`}>
                Debt ${p.loanDebt ?? 0}
              </span>
            </div>
            <p className="mt-0.5 text-[10px] text-[#9896a3]">
              3% monthly interest · ${loanCap} cap{(p.debtMonths ?? 0) > 0 ? ` · ${p.debtMonths}m overdue` : ''}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={(p.loanDebt ?? 0) >= loanCap || Boolean(state.prison)}
                onClick={() => onLoan('borrow', 300)}
                className="h-8 border border-[#6fa2d4] bg-[#141d26] text-[10px] text-[#ecebe4] disabled:opacity-40"
              >
                Borrow $300
              </button>
              <button
                type="button"
                disabled={(p.loanDebt ?? 0) >= loanCap || Boolean(state.prison)}
                onClick={() => onLoan('borrow', 800)}
                className="h-8 border border-[#6fa2d4] bg-[#141d26] text-[10px] text-[#ecebe4] disabled:opacity-40"
              >
                Borrow $800
              </button>
              <button
                type="button"
                disabled={(p.loanDebt ?? 0) <= 0 || Boolean(state.prison)}
                onClick={() => onLoan('repay', 200)}
                className="h-8 border border-[#2e8b57] bg-[#132118] text-[10px] text-[#4fb477] disabled:opacity-40"
              >
                Pay $200
              </button>
              <button
                type="button"
                disabled={(p.loanDebt ?? 0) <= 0 || Boolean(state.prison)}
                onClick={() => onLoan('repay', Math.max(100, p.loanDebt ?? 0))}
                className="h-8 border border-[#2e8b57] bg-[#132118] text-[10px] text-[#4fb477] disabled:opacity-40"
              >
                Pay All Debt
              </button>
            </div>
          </div>

          <div className="border-t border-[#262632] pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                <ShieldCheck className="h-4 w-4 text-[#d6a754]" /> Criminal Record &amp; Warrants
              </h3>
              <span className={`text-[10px] font-semibold ${record.length === 0 && !p.wantedFugitive ? 'text-[#4fb477]' : 'text-[#d96363]'}`}>
                {p.wantedFugitive
                  ? `Fugitive · ${record.length} conv.`
                  : record.length === 0
                    ? 'Clean'
                    : `${record.length} conviction${record.length === 1 ? '' : 's'}`}
              </span>
            </div>
            {p.wantedFugitive && (
              <div className="space-y-1.5 border border-[#b23a3a]/70 bg-[#241313] p-2">
                <p className="text-[10px] text-[#e08282]">
                  Active County Escape Warrant — street bribes will not erase it. Lower heat under 35 to file a recall.
                </p>
                <button
                  type="button"
                  onClick={onQuashWarrant}
                  className="h-8 w-full border border-[#d96363] bg-[#361616] text-[11px] font-semibold text-[#ecebe4]"
                >
                  Quash Escape Warrant ($750 · Heat &lt; 35)
                </button>
              </div>
            )}
            {record.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[10px] text-[#9896a3]">
                  {groupedRecord.map((g) => (g.count > 1 ? `${g.charge} (×${g.count})` : g.charge)).join(' · ')} — stacks on sentencing &amp; blocks corporate jobs.
                </p>
                <button
                  type="button"
                  onClick={onExpunge}
                  className="h-8 w-full border border-[#d6a754] bg-[#211a10] text-[11px] font-semibold text-[#ecebe4]"
                >
                  Expunge Record ($650 · Heat &lt; 30)
                </button>
              </div>
            ) : !p.wantedFugitive ? (
              <p className="text-[10px] text-[#6c6a76]">No convictions on file. Corporate doors open once qualified.</p>
            ) : null}
          </div>
        </section>
      </div>

      {/* Education & Skills */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
              <GraduationCap className="h-4 w-4 text-[#a385e0]" /> Education
            </h3>
            <span className="text-[10px] text-[#d8d4c8] uppercase">
              {edu === 'none' ? 'No Diploma' : EDUCATION_PROGRAMS.find((e) => e.id === edu)?.label ?? edu}
            </span>
          </div>
          {p.enrolled && (
            <div className="border border-[#7c5cbf] bg-[#1b1628] px-3 py-2 text-[11px] text-[#ecebe4] tabular-nums">
              Enrolled: <span className="font-semibold">{p.enrolled.label}</span> — {p.enrolled.monthsLeft}/{p.enrolled.totalMonths}m left (${p.enrolled.tuitionPerMonth}/mo)
            </div>
          )}
          <div className="grid grid-cols-1 gap-2">
            {EDUCATION_PROGRAMS.map((prog) => {
              const done = meetsEducation(edu, prog.id);
              const active = p.enrolled?.program === prog.id;
              return (
                <div key={prog.id} className={`border p-2.5 text-xs ${done ? 'border-[#2e8b57]/60 bg-[#121e17]' : 'border-[#262632] bg-[#0a0a0c]'}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-[#ecebe4]">{prog.label}</span>
                    <span className="text-[10px] text-[#6fa2d4] tabular-nums">{prog.months}m · ${prog.tuitionPerMonth}/m</span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#9896a3]">{prog.blurb}</p>
                  <div className="mt-1.5">
                    {done ? (
                      <span className="text-[10px] font-semibold text-[#4fb477]">Completed</span>
                    ) : active ? (
                      <span className="text-[10px] font-semibold text-[#a385e0]">In Progress</span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(p.enrolled)}
                        onClick={() => onEnroll(prog.id)}
                        className="h-7 border border-[#7c5cbf] bg-[#1e182b] px-2.5 text-[10px] font-semibold text-[#ecebe4] disabled:opacity-40"
                      >
                        Enroll
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          {(() => {
            const studyUsed = getTurnActionCount(state, 'skill:practice');
            const studyLeft = Math.max(0, 2 - studyUsed);
            return (
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                  <BookOpen className="h-4 w-4 text-[#6fa2d4]" /> Skills &amp; Craft
                </h3>
                <span className="text-[10px] text-[#9896a3] tabular-nums">{studyLeft}/2 sessions left</span>
              </div>
            );
          })()}
          <div className="space-y-2.5">
            {SKILL_META.map((s) => {
              const val = skills[s.key] ?? 0;
              const skillDone = !canUseTurnAction(state, `skill:${s.key}`, 1);
              const studyCapped = getTurnActionCount(state, 'skill:practice') >= 2 || val >= 100 || skillDone || Boolean(state.prison);
              return (
                <div key={s.key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <div>
                      <span className="text-[#ecebe4] font-medium">{s.label}</span>
                      <span className="ml-1.5 text-[10px] text-[#6c6a76]">{s.desc}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[#6fa2d4] tabular-nums">{val}/100</span>
                      <button
                        type="button"
                        disabled={studyCapped}
                        onClick={() => onPracticeSkill(s.key)}
                        className="h-6 border border-[#262632] bg-[#0a0a0c] px-2 text-[9px] text-[#d8d4c8] hover:border-[#6fa2d4] disabled:opacity-40"
                      >
                        {val >= 100
                          ? 'Max'
                          : skillDone
                            ? 'Done'
                            : s.practiceCost > 0
                              ? `Train $${s.practiceCost}`
                              : 'Train Free'}
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 bg-[#0a0a0c] border border-[#262632]/70">
                    <div className="h-full bg-[#6fa2d4]" style={{ width: `${Math.min(100, val)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Music Catalog, Labels, Gigs & Diss Beefs */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-3">
        {(() => {
          const releases = p.musicReleases ?? [];
          const beefs = p.musicBeefs ?? [];
          const artistAlias = getPlayerArtistName(state);
          const lbl = p.musicLabel ?? null;
          const musicSkill = skills.music ?? 8;
          const regionOn = isRegionActive(state);
          const inCityHub = getActiveSectorKind(state) === 'city';
          const canGig = canUseTurnAction(state, 'music:gig', 1) && !state.prison;
          const reduxOn = isMusicReduxActive(state) && Boolean(onSetState);
          const dynLbl = reduxOn ? state.musicRedux?.activeDynamicLabel ?? null : null;
          const promoMult = dynLbl
            ? 1 + dynLbl.promoBoostPct / 100
            : lbl
              ? 1 + lbl.promoBoostPct / 100
              : p.labelDealActive
                ? 1.45
                : 1;
          const artistSplit = dynLbl ? dynLbl.royaltyPct / 100 : lbl ? lbl.royaltyPct / 100 : 1;
          const estateEst = reduxOn
            ? (state.musicRedux?.estateCatalog ?? [])
                .filter((e) => e.monthsLeft > 0)
                .reduce((s, e) => s + e.monthlyEstateRoyalty, 0)
            : 0;
          const activeEst =
            releases
              .filter((r) => r.monthsLeft > 0)
              .reduce(
                (s, r) =>
                  s +
                  Math.max(
                    8,
                    Math.round(
                      Math.max(12, Math.round(r.monthlyBase * (0.45 + r.buzz / 105) * (r.dissTargetName ? 1.25 : 1) * promoMult)) *
                        artistSplit
                    )
                  ),
                0
              ) + estateEst;
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#ecebe4]">
                  {reduxOn ? 'Music Redux · Labels & Touring' : 'Music, Labels & Touring'}
                </h3>
                <span className="text-[11px] text-[#6fa2d4] tabular-nums">
                  {releases.filter((r) => r.monthsLeft > 0).length} active · est. +${activeEst}/mo · streak {p.cypherStreak ?? 0} · tours {p.musicToursCount ?? 0}
                </span>
              </div>

              <div className="border border-[#262632] bg-[#0a0a0c] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#9896a3]">
                    Stage Alias: <span className="font-semibold text-[#d5c6f2]">{artistAlias}</span>
                  </span>
                  {onSetState && (
                    <button
                      type="button"
                      onClick={() => {
                        setAliasDraft(artistAlias);
                        setEditingAlias((v) => !v);
                      }}
                      className="border border-[#262632] bg-[#141419] px-2 py-0.5 text-[10px] font-medium text-[#d5c6f2] hover:border-[#7c5cbf] whitespace-nowrap"
                    >
                      {editingAlias ? 'Cancel' : 'Edit Alias'}
                    </button>
                  )}
                </div>

                {editingAlias && onSetState && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={28}
                      value={aliasDraft}
                      onChange={(e) => setAliasDraft(e.target.value)}
                      placeholder="Stage / artist name"
                      className="h-7 min-w-0 flex-1 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4] focus:border-[#7c5cbf] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const res = setArtistAlias(state, aliasDraft);
                        onSetState(res.state);
                        onToast?.(res.msg);
                        if (res.ok) setEditingAlias(false);
                        playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
                      }}
                      className="h-7 border border-[#7c5cbf] bg-[#231b35] px-2.5 text-[10px] font-semibold text-[#ecebe4] whitespace-nowrap"
                    >
                      Save Alias
                    </button>
                  </div>
                )}

                {!reduxOn && (lbl ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262632] pt-2 text-[10px]">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-[#d6a754]">{lbl.labelName} (Tier {lbl.tier})</div>
                      <div className="text-[#9896a3] tabular-nums">
                        {lbl.royaltyPct}% split · +{lbl.promoBoostPct}% promo · ${lbl.advanceRemaining} unrecouped · {lbl.releasesDelivered}/{lbl.releasesRequired} drops · {Math.max(0, lbl.expiryTurn - state.turn)}m left
                      </div>
                    </div>
                    {onSetState && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = buyoutMusicLabel(state);
                          onSetState(res.state);
                          onToast?.(res.msg);
                          playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                        }}
                        className="border border-[#b23a3a]/70 bg-[#221213] px-2 py-1 text-[10px] font-semibold text-[#e08282] hover:border-[#d96363] tabular-nums whitespace-nowrap"
                      >
                        Buy Out (${Math.max(150, lbl.advanceRemaining + 180)})
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="border-t border-[#262632] pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-[#4fb477]">100% Independent (Keeps All Royalties)</span>
                      <span className="text-[#9896a3] tabular-nums">Music {musicSkill} · {releases.length} release{releases.length === 1 ? '' : 's'}</span>
                    </div>
                    {onSetState && (
                      <div className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
                        {MUSIC_LABEL_CATALOG.map((offer) => {
                          const estAdv = Math.round(offer.advanceBase + musicSkill * 12 + releases.length * 150);
                          const eligible =
                            musicSkill >= offer.minMusicSkill &&
                            releases.length >= offer.minReleases &&
                            (!offer.requiresCityHub || inCityHub) &&
                            !state.prison;
                          return (
                            <button
                              key={offer.id}
                              type="button"
                              disabled={!eligible}
                              onClick={() => {
                                const res = signMusicLabel(state, offer.id);
                                onSetState(res.state);
                                onToast?.(res.msg);
                                playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
                              }}
                              className="flex flex-col items-start justify-between border border-[#262632] bg-[#111115] px-2 py-1.5 text-left hover:border-[#d6a754] disabled:opacity-45"
                            >
                              <span className="text-[10px] font-semibold text-[#d6a754]">{offer.name}</span>
                              <span className="text-[10px] text-[#ecebe4] tabular-nums">+${estAdv} adv · {offer.royaltyPct}% split · {offer.releasesRequired} drops</span>
                              <span className="text-[9px] text-[#9896a3]">
                                Req: Music {offer.minMusicSkill}+ · {offer.minReleases} rel{offer.requiresCityHub ? ' · City Hub' : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}

                {onSetState && (
                  <div className="border-t border-[#262632] pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-[#d5c6f2]">Live Gigs &amp; Tours (1/mo)</span>
                      <span className="text-[#9896a3]">Spikes clout, cash &amp; active catalog buzz</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                      {(['club', 'venue', 'tour'] as MusicGigTier[]).map((tier) => {
                        const spec = MUSIC_GIG_CATALOG[tier];
                        const needsRegion = spec.requiresMultiCity && !regionOn;
                        const meetsReq = musicSkill >= spec.minMusic && releases.length >= spec.minReleases && !needsRegion;
                        return (
                          <button
                            key={tier}
                            type="button"
                            disabled={!canGig || !meetsReq}
                            onClick={() => {
                              const res = performMusicGig(state, tier);
                              onSetState(res.state);
                              onToast?.(res.msg);
                              playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                            }}
                            className="flex flex-col items-start border border-[#7c5cbf]/50 bg-[#15111f] px-2 py-1.5 text-left hover:border-[#7c5cbf] disabled:opacity-45"
                          >
                            <span className="text-[10px] font-semibold text-[#ecebe4]">
                              {canUseTurnAction(state, 'music:gig', 1) ? spec.label : `${spec.label} (Done)`}
                            </span>
                            <span className="text-[10px] text-[#4fb477] tabular-nums">Cost ${spec.cost} · +${spec.basePayout}+ · +{spec.buzzGain} buzz</span>
                            <span className="text-[9px] text-[#9896a3]">
                              {needsRegion ? 'Needs Multi-City Regions' : `Music ${spec.minMusic}+ · ${spec.minReleases} rel`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {reduxOn && onSetState ? (
                <MusicReduxHubPanel state={state} onSetState={onSetState} onToast={onToast} />
              ) : releases.length === 0 && beefs.length === 0 ? (
                <p className="text-[11px] text-[#9896a3]">
                  Visit Midnight Sound Studio to cut named singles, mixtapes, EPs, or albums for monthly royalties, or run free cyphers at Parks &amp; Courts.
                </p>
              ) : (
                <div className="divide-y divide-[#262632]">
                  {releases.slice(0, 5).map((rel) => (
                    <div key={rel.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#ecebe4] truncate">
                          {rel.title}
                          {rel.featuredName ? <span className="font-normal text-[#9896a3]"> ft. {rel.featuredName}</span> : null}
                        </div>
                        <div className="text-[10px] text-[#9896a3] tabular-nums">
                          {rel.artistName ? `${rel.artistName} · ` : ''}
                          {rel.format.toUpperCase()} · Qual {rel.quality}/100 · Buzz {rel.buzz}%
                          {rel.labelName ? ` · ${rel.labelName}` : ' · Indie'}
                          {rel.dissTargetName ? ` · Diss: ${rel.dissTargetName}` : ''}
                        </div>
                      </div>
                      <div className="text-right text-[10px] tabular-nums">
                        <div className={rel.monthsLeft > 0 ? 'text-[#4fb477] font-semibold' : 'text-[#6c6a76]'}>
                          {rel.monthsLeft > 0 ? `${rel.monthsLeft}m left` : 'Catalog ended'}
                        </div>
                        <div className="text-[#6c6a76]">Earned ${rel.totalEarned}</div>
                      </div>
                    </div>
                  ))}
                  {beefs.length > 0 && (
                    <div className="pt-2 text-[10px] text-[#d96363]">
                      Active Wax Beefs:{' '}
                      {beefs.slice(0, 3).map((b, idx) => (
                        <span key={b.id}>
                          {idx > 0 ? ' · ' : ''}
                          {b.artistName} (Tier {b.intensity}, {b.tracksDropped} track{b.tracksDropped === 1 ? '' : 's'})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </section>
    </div>
  );
};

