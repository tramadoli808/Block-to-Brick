import React from 'react';
import { BookOpen, GraduationCap, Landmark, Receipt, ShieldCheck } from 'lucide-react';
import { EDUCATION_PROGRAMS, SKILL_META } from '../game/data';
import {
  MOTEL_MONTHLY_COST,
  computeMonthlyBills,
  defaultSkills,
  getEligibleCouchHosts,
  getHousingLabel,
  getLoanCap,
  getPrimaryCommittedPartner,
  hasPermanentHome,
  meetsEducation,
  resolveHousingStatus,
} from '../game/lifeSim';
import type { EducationLevel, GameState, SkillKey } from '../game/types';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';

interface SelfLifeTabProps {
  state: GameState;
  onEnroll: (prog: Exclude<EducationLevel, 'none'>) => void;
  onPracticeSkill: (key: SkillKey) => void;
  onLoan: (mode: 'borrow' | 'repay', amount: number) => void;
  onExpunge: () => void;
  onQuashWarrant: () => void;
  onSetHousing?: (mode: 'street' | 'shelter' | 'car' | 'motel' | 'couch_surf', hostNpcId?: string) => void;
}

export const SelfLifeTab: React.FC<SelfLifeTabProps> = ({
  state,
  onEnroll,
  onPracticeSkill,
  onLoan,
  onExpunge,
  onQuashWarrant,
  onSetHousing,
}) => {
  const p = state.player;
  const bills = computeMonthlyBills(state);
  const housingStatus = resolveHousingStatus(state);
  const housingLabel = getHousingLabel(state);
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
          </div>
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

      {/* Music Catalog, Royalties & Diss Beefs */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        {(() => {
          const releases = p.musicReleases ?? [];
          const beefs = p.musicBeefs ?? [];
          const activeEst = releases
            .filter((r) => r.monthsLeft > 0)
            .reduce((s, r) => s + Math.round(r.monthlyBase * (0.45 + r.buzz / 105) * (r.dissTargetName ? 1.25 : 1)), 0);
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#ecebe4]">Music Catalog &amp; Diss Beefs</h3>
                <span className="text-[11px] text-[#6fa2d4] tabular-nums">
                  {releases.filter((r) => r.monthsLeft > 0).length} active · est. +${activeEst}/mo · streak {p.cypherStreak ?? 0}
                </span>
              </div>
              {releases.length === 0 && beefs.length === 0 ? (
                <p className="text-[11px] text-[#9896a3]">
                  Visit Midnight Sound Studio to cut named singles, mixtapes, or EPs for monthly royalties, or run free cyphers at Parks &amp; Courts.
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
                          {rel.format.toUpperCase()} · Qual {rel.quality}/100 · Buzz {rel.buzz}%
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

