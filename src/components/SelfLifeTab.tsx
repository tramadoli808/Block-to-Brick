import React from 'react';
import { BookOpen, GraduationCap, HeartPulse, Landmark, Receipt, ShieldCheck } from 'lucide-react';
import { EDUCATION_PROGRAMS, SKILL_META } from '../game/data';
import { computeMonthlyBills, defaultSkills, getLoanCap, getPrimaryCommittedPartner, meetsEducation } from '../game/lifeSim';
import type { EducationLevel, GameState, HealthConditionId, SkillKey } from '../game/types';

interface SelfLifeTabProps {
  state: GameState;
  onEnroll: (prog: Exclude<EducationLevel, 'none'>) => void;
  onPracticeSkill: (key: SkillKey) => void;
  onLoan: (mode: 'borrow' | 'repay', amount: number) => void;
  onExpunge: () => void;
  onTreatCondition: (condId: HealthConditionId) => void;
}

export const SelfLifeTab: React.FC<SelfLifeTabProps> = ({
  state,
  onEnroll,
  onPracticeSkill,
  onLoan,
  onExpunge,
  onTreatCondition,
}) => {
  const p = state.player;
  const bills = computeMonthlyBills(state);
  const skills = p.skills ?? defaultSkills();
  const edu = p.education ?? 'none';
  const record = p.criminalRecord ?? [];
  const conds = p.conditions ?? [];
  const kids = state.npcs.filter((n) => n.alive && n.isChild);
  const spouse = state.npcs.find((n) => n.alive && n.married);
  const committed = getPrimaryCommittedPartner(state);
  const affairsCount = state.npcs.filter((n) => n.alive && n.affairWithPlayer && n.id !== committed?.id).length;
  const loanCap = getLoanCap(state);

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
            <div className="flex justify-between py-1">
              <span className="text-[#9896a3]">
                {bills.ownsHome ? 'Property Tax' : p.rentedTileId && p.homeTileId === p.rentedTileId ? 'Rent (Leased)' : 'Rent'}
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
          {(p.evictionStrikes ?? 0) > 0 && (
            <div className="border border-[#b23a3a] bg-[#241313] px-2.5 py-1.5 text-[10px] text-[#e08282]">
              Eviction warning: {p.evictionStrikes}/3 missed months. Cover bills before getting set back to Oak Ct.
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
              <button type="button" onClick={() => onLoan('borrow', 300)} className="h-8 border border-[#6fa2d4] bg-[#141d26] text-[10px] text-[#ecebe4]">
                Borrow $300
              </button>
              <button type="button" onClick={() => onLoan('borrow', 800)} className="h-8 border border-[#6fa2d4] bg-[#141d26] text-[10px] text-[#ecebe4]">
                Borrow $800
              </button>
              <button type="button" onClick={() => onLoan('repay', 200)} className="h-8 border border-[#2e8b57] bg-[#132118] text-[10px] text-[#4fb477]">
                Pay $200
              </button>
              <button type="button" onClick={() => onLoan('repay', Math.max(100, p.loanDebt ?? 0))} className="h-8 border border-[#2e8b57] bg-[#132118] text-[10px] text-[#4fb477]">
                Pay All Debt
              </button>
            </div>
          </div>

          <div className="border-t border-[#262632] pt-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                <ShieldCheck className="h-4 w-4 text-[#d6a754]" /> Criminal Record
              </h3>
              <span className={`text-[10px] font-semibold ${record.length === 0 ? 'text-[#4fb477]' : 'text-[#d96363]'}`}>
                {record.length === 0 ? 'Clean' : `${record.length} conviction${record.length === 1 ? '' : 's'}`}
              </span>
            </div>
            {record.length > 0 ? (
              <div className="mt-1.5 space-y-2">
                <p className="text-[10px] text-[#9896a3]">{record.join(' · ')} — blocks corporate jobs until sealed.</p>
                <button
                  type="button"
                  onClick={onExpunge}
                  className="h-8 w-full border border-[#d6a754] bg-[#211a10] text-[11px] font-semibold text-[#ecebe4]"
                >
                  Expunge Record ($650 · Heat &lt; 30)
                </button>
              </div>
            ) : (
              <p className="mt-1 text-[10px] text-[#6c6a76]">No convictions on file. Corporate doors open once qualified.</p>
            )}
          </div>
        </section>
      </div>

      {/* Education */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <GraduationCap className="h-4 w-4 text-[#a385e0]" /> Education
          </h3>
          <span className="text-[10px] text-[#d8d4c8] uppercase">
            Highest: {edu === 'none' ? 'No Diploma' : EDUCATION_PROGRAMS.find((e) => e.id === edu)?.label ?? edu}
          </span>
        </div>
        {p.enrolled && (
          <div className="border border-[#7c5cbf] bg-[#1b1628] px-3 py-2 text-[11px] text-[#ecebe4] tabular-nums">
            Enrolled: <span className="font-semibold">{p.enrolled.label}</span> — {p.enrolled.monthsLeft}/{p.enrolled.totalMonths}m left (${p.enrolled.tuitionPerMonth}/mo)
          </div>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EDUCATION_PROGRAMS.map((prog) => {
            const done = meetsEducation(edu, prog.id);
            const active = p.enrolled?.program === prog.id;
            return (
              <div key={prog.id} className={`border p-3 text-xs ${done ? 'border-[#2e8b57]/60 bg-[#121e17]' : 'border-[#262632] bg-[#0a0a0c]'}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-[#ecebe4]">{prog.label}</span>
                  <span className="text-[10px] text-[#6fa2d4] tabular-nums">{prog.months}m · ${prog.tuitionPerMonth}/m</span>
                </div>
                <p className="mt-0.5 text-[10px] text-[#9896a3]">{prog.blurb}</p>
                <div className="mt-2">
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

      {/* Skills & Health Conditions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <BookOpen className="h-4 w-4 text-[#6fa2d4]" /> Skills
          </h3>
          <div className="space-y-2">
            {SKILL_META.map((s) => {
              const val = skills[s.key] ?? 0;
              return (
                <div key={s.key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#ecebe4]">{s.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[#6fa2d4] tabular-nums">{val}/100</span>
                      <button
                        type="button"
                        onClick={() => onPracticeSkill(s.key)}
                        className="h-6 border border-[#262632] bg-[#0a0a0c] px-2 text-[9px] text-[#d8d4c8] hover:border-[#6fa2d4]"
                      >
                        Train {s.practiceCost > 0 ? `$${s.practiceCost}` : 'Free'}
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

        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <HeartPulse className="h-4 w-4 text-[#d96363]" /> Health &amp; Mind Conditions ({conds.length})
          </h3>
          {conds.length === 0 ? (
            <p className="text-[11px] text-[#6c6a76]">Clean bill of health. Keep food above 25% and stress under 80.</p>
          ) : (
            <div className="space-y-2">
              {conds.map((c) => {
                const cost = c.kind === 'mental' ? 95 : 60;
                return (
                  <div key={c.id} className="flex items-center justify-between gap-2 border border-[#5a2828] bg-[#1a1111] p-2.5 text-[11px]">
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
                      onClick={() => onTreatCondition(c.id)}
                      className="h-7 shrink-0 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477]"
                    >
                      Care ${cost}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
