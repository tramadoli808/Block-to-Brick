import { EDUCATION_ORDER, EDUCATION_PROGRAMS, SKILL_META, ZONE_LIVING_COST } from './data';
import type {
  EducationLevel,
  FeedEntry,
  GameState,
  HealthCondition,
  HealthConditionId,
  JobDef,
  MilestoneBanner,
  SkillKey,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

export function defaultSkills(): Record<SkillKey, number> {
  return { tech: 8, business: 8, music: 8, law: 5, street: 12 };
}

export function ensureLifeFields(state: GameState): void {
  const p = state.player;
  if (!p.education) p.education = 'none';
  if (!p.skills) p.skills = defaultSkills();
  if (p.enrolled === undefined) p.enrolled = null;
  if (!Array.isArray(p.criminalRecord)) p.criminalRecord = [];
  if (!Array.isArray(p.conditions)) p.conditions = [];
  if (p.loanDebt === undefined) p.loanDebt = 0;
  if (p.evictionStrikes === undefined) p.evictionStrikes = 0;
  if (p.activeMission === undefined) p.activeMission = null;
}

export function meetsEducation(current: EducationLevel, req?: EducationLevel): boolean {
  if (!req || req === 'none') return true;
  return EDUCATION_ORDER.indexOf(current) >= EDUCATION_ORDER.indexOf(req);
}

export function checkJobEligibility(state: GameState, job: JobDef): { ok: boolean; reason?: string } {
  const p = state.player;
  if (p.wantedFugitive) return { ok: false, reason: 'Wanted fugitive' };
  if (p.heat > job.maxHeat) return { ok: false, reason: `Heat > ${job.maxHeat}` };
  if (p.clout < job.cloutReq) return { ok: false, reason: `Need ${job.cloutReq} clout` };
  if (job.cleanRecord && (p.criminalRecord?.length ?? 0) > 0) {
    return { ok: false, reason: 'Record must be expunged' };
  }
  if (!meetsEducation(p.education ?? 'none', job.reqEdu)) {
    const label = EDUCATION_PROGRAMS.find((e) => e.id === job.reqEdu)?.label ?? job.reqEdu;
    return { ok: false, reason: `Needs ${label}` };
  }
  if (job.reqSkill && (p.skills?.[job.reqSkill.key] ?? 0) < job.reqSkill.min) {
    const meta = SKILL_META.find((s) => s.key === job.reqSkill!.key);
    return { ok: false, reason: `${meta?.label ?? job.reqSkill.key} ${job.reqSkill.min}+` };
  }
  return { ok: true };
}

export function computeMonthlyBills(state: GameState): {
  housing: number;
  utils: number;
  vehicles: number;
  children: number;
  loanMin: number;
  total: number;
  ownsHome: boolean;
} {
  const p = state.player;
  const homeTile = state.tiles.find((t) => t.id === p.homeTileId);
  const zone = homeTile?.zone ?? 'hood';
  const base = ZONE_LIVING_COST[zone];
  const ownsHome = Boolean(homeTile && homeTile.owner === 'player');
  const housing = ownsHome ? base.propTax : base.rent;
  const utils = base.utils;
  const vehicles = (p.vehicles?.length ?? 0) * 25;
  const dependentKids = state.npcs.filter((n) => n.alive && n.isChild && n.age < 18).length;
  const children = dependentKids * 40;
  const loanMin = (p.loanDebt ?? 0) > 0 ? Math.max(25, Math.round((p.loanDebt ?? 0) * 0.08)) : 0;
  return {
    housing,
    utils,
    vehicles,
    children,
    loanMin,
    total: housing + utils + vehicles + children + loanMin,
    ownsHome,
  };
}

const CONDITION_META: Record<
  HealthConditionId,
  { label: string; kind: 'physical' | 'mental'; severity: 'mild' | 'moderate' | 'severe'; effect: string }
> = {
  cold: { label: 'Bad Cold', kind: 'physical', severity: 'mild', effect: '-3 HP/mo · fatigue faster' },
  flu: { label: 'Street Flu', kind: 'physical', severity: 'moderate', effect: '-6 HP/mo · -5 food/mo' },
  migraine: { label: 'Chronic Migraine', kind: 'physical', severity: 'mild', effect: '+6 stress/mo' },
  depression: { label: 'Depression', kind: 'mental', severity: 'moderate', effect: '+8 stress/mo · -15% job pay' },
  ptsd: { label: 'Trauma / PTSD', kind: 'mental', severity: 'severe', effect: '+10 stress after violence' },
  addiction: { label: 'Vice Dependency', kind: 'mental', severity: 'severe', effect: '-$45/mo drain · +8 stress' },
  hypertension: { label: 'High Blood Pressure', kind: 'physical', severity: 'moderate', effect: '-5 HP/mo at high stress' },
};

export function addHealthCondition(state: GameState, id: HealthConditionId): HealthCondition | null {
  ensureLifeFields(state);
  const p = state.player;
  if (p.conditions!.some((c) => c.id === id)) return null;
  const meta = CONDITION_META[id];
  const rec: HealthCondition = {
    id,
    label: meta.label,
    kind: meta.kind,
    severity: meta.severity,
    monthsActive: 0,
    treated: false,
    effect: meta.effect,
  };
  p.conditions!.push(rec);
  return rec;
}

export function tickAgingBillsAndHealth(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void,
  addBanner: (banner: Omit<MilestoneBanner, 'id'>) => void
): void {
  ensureLifeFields(state);
  const p = state.player;
  const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
  const isBirthday = p.ageMonths === 0;

  // 1. Annual aging, kid growth & natural mortality
  if (isBirthday) {
    for (const npc of state.npcs) {
      if (!npc.alive) continue;
      npc.age += 1;
      if (npc.isChild) {
        if (npc.age === 6 && npc.role.toLowerCase().includes('kid')) npc.role = 'Your Kid (School)';
        if (npc.age === 13) {
          npc.role = 'Your Teen';
          addFeed({
            category: 'milestone',
            location: 'Home',
            title: `${npc.name} Turned 13`,
            body: `Your kid just hit teenage years and started catching the block’s vibe.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [{ label: 'age 13', tone: 'blue' }],
          });
        }
        if (npc.age === 18) {
          npc.role = 'Your Adult Child';
          addBanner({ title: `${npc.name} Turned 18`, detail: 'Grown & eligible heir.', tone: 'emerald' });
          addFeed({
            category: 'milestone',
            location: 'Home',
            title: `${npc.name} Came of Age`,
            body: `No longer a dependent — ${npc.name} stepped into adulthood cleanly.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [{ label: 'age 18', tone: 'pos' }],
          });
        }
      }

      // Elder natural mortality (68+)
      if (npc.age >= 68) {
        const deathChance = clamp((npc.age - 66) * 0.032, 0.04, 0.45);
        if (rng() < deathChance) {
          npc.alive = false;
          npc.hp = 0;
          if (npc.group === 'family' || npc.group === 'partner') {
            p.stress = clamp(p.stress + 24, 0, 100);
          }
          addFeed({
            category: 'milestone',
            location: 'Memorial',
            title: `${npc.name} Passed Away`,
            body: `${npc.role} passed peacefully at age ${npc.age}. People dropped flowers outside the stoop.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [{ label: `age ${npc.age}`, tone: 'neutral' }],
          });
          if (npc.group === 'family' || npc.group === 'partner') {
            addBanner({ title: 'Family Loss', detail: `${npc.name} passed (${npc.age})`, tone: 'brick' });
          }
        }
      }
    }

    // Player natural wear & mortality
    if (p.ageYears >= 55) {
      p.maxHp = Math.max(55, p.maxHp - 1);
      if (p.ageYears >= 60 && rng() < 0.2 && !p.conditions!.some((c) => c.id === 'hypertension')) {
        const cond = addHealthCondition(state, 'hypertension');
        if (cond) {
          addFeed({
            category: 'life',
            location: 'Mercy Clinic',
            title: 'Age-Related Blood Pressure',
            body: 'Doctor flagged elevated blood pressure on your yearly checkup.',
            deltas: [{ label: cond.label, tone: 'neg' }],
          });
        }
      }
    }
    if (p.ageYears >= 72) {
      const mort = clamp((p.ageYears - 70) * 0.038, 0.05, 0.55);
      if (rng() < mort) {
        p.hp = 0;
        p.dead = true;
        p.causeOfDeath = `Passed peacefully of natural causes at age ${p.ageYears}.`;
        return;
      }
    }
  }

  // 2. Relationship decay if ignored for 6+ turns
  for (const npc of state.npcs) {
    if (!npc.alive || npc.grudge === 'blood') continue;
    if (state.turn - (npc.lastSeenTurn ?? 1) >= 6 && npc.bond > -30) {
      const drop = npc.group === 'family' ? 1 : npc.group === 'partner' ? 3 : 2;
      npc.bond = clamp(npc.bond - drop, -100, 100);
      if (npc.group === 'partner' && npc.romance > 0) npc.romance = clamp(npc.romance - 2, 0, 100);
    }
  }

  // 3. Married spouse monthly support
  const spouse = state.npcs.find((n) => n.alive && n.married && !n.inPrison);
  if (spouse && !isJailed) {
    const contrib = 110 + Math.floor(rng() * 90);
    p.bank += contrib;
    p.stress = clamp(p.stress - 5, 0, 100);
    if (state.turn % 2 === 0) {
      addFeed({
        category: 'money',
        location: 'Home',
        title: `Household Check (${spouse.name})`,
        body: `${spouse.name} dropped $${contrib} into the shared checking account.`,
        speakerName: spouse.name,
        speakerId: spouse.id,
        deltas: [{ label: `+$${contrib} bank`, tone: 'blue' }],
      });
    }
  }

  // 4. Education enrollment tick
  if (p.enrolled && !isJailed) {
    const en = p.enrolled;
    if (p.cash + p.bank >= en.tuitionPerMonth) {
      if (p.bank >= en.tuitionPerMonth) p.bank -= en.tuitionPerMonth;
      else {
        const rem = en.tuitionPerMonth - p.bank;
        p.bank = 0;
        p.cash -= rem;
      }
      en.monthsLeft -= 1;
      const prog = EDUCATION_PROGRAMS.find((x) => x.id === en.program);
      if (prog) {
        p.skills![prog.skillBoost.key] = clamp((p.skills![prog.skillBoost.key] ?? 0) + 3, 0, 100);
      }
      if (en.monthsLeft <= 0) {
        p.education = en.program;
        p.clout += 10;
        if (prog) {
          p.skills![prog.skillBoost.key] = clamp((p.skills![prog.skillBoost.key] ?? 0) + Math.round(prog.skillBoost.amount * 0.5), 0, 100);
        }
        const label = en.label;
        p.enrolled = null;
        addBanner({ title: `Graduated: ${label}`, detail: 'New careers unlocked!', tone: 'blue' });
        addFeed({
          category: 'milestone',
          location: 'Night Campus',
          title: `Completed ${label}`,
          body: `Walked out holding your stamped diploma. Better pay grades and clean doors just opened.`,
          deltas: [{ label: label, tone: 'blue' }, { label: '+10 clout', tone: 'gold' }],
        });
      }
    } else {
      addFeed({
        category: 'money',
        location: 'Night Campus',
        title: `Missed Tuition ($${en.tuitionPerMonth})`,
        body: `Progress paused on ${en.label} until you can cover this month’s tuition.`,
        deltas: [{ label: 'paused', tone: 'neg' }],
      });
    }
  }

  // 5. Living costs, bills, property tax & loans
  if (!isJailed) {
    const bills = computeMonthlyBills(state);
    // Compound loan interest gently
    if ((p.loanDebt ?? 0) > 0) {
      p.loanDebt = Math.round((p.loanDebt ?? 0) * 1.03);
    }

    const totalAvail = p.cash + p.bank;
    if (totalAvail >= bills.total) {
      let rem = bills.total;
      const fromBank = Math.min(p.bank, rem);
      p.bank -= fromBank;
      rem -= fromBank;
      p.cash -= rem;
      if (bills.loanMin > 0) p.loanDebt = Math.max(0, (p.loanDebt ?? 0) - bills.loanMin);
      p.evictionStrikes = Math.max(0, (p.evictionStrikes ?? 0) - 1);
      if (state.turn % 2 === 1 || bills.children > 0 || bills.loanMin > 0) {
        addFeed({
          category: 'money',
          location: 'Monthly Bills',
          title: `Bills Paid (-$${bills.total})`,
          body: `${bills.ownsHome ? 'Property tax' : 'Rent'} $${bills.housing} · Utils $${bills.utils}${bills.vehicles ? ` · Cars $${bills.vehicles}` : ''}${bills.children ? ` · Kids $${bills.children}` : ''}${bills.loanMin ? ` · Loan $${bills.loanMin}` : ''}.`,
          deltas: [{ label: `-$${bills.total}`, tone: 'neg' }],
        });
      }
    } else {
      const shortfall = bills.total - totalAvail;
      p.bank = 0;
      p.cash = 0;
      p.loanDebt = (p.loanDebt ?? 0) + shortfall + 15;
      p.evictionStrikes = (p.evictionStrikes ?? 0) + 1;
      p.stress = clamp(p.stress + 14, 0, 100);
      addFeed({
        category: 'money',
        location: 'Collections Notice',
        title: `Missed Monthly Bills!`,
        body: `Short $${shortfall} — rolled onto debt (+$15 late fee). Eviction strike ${p.evictionStrikes}/3.`,
        deltas: [{ label: `+$${shortfall + 15} debt`, tone: 'neg' }, { label: `strike ${p.evictionStrikes}/3`, tone: 'heat' }],
      });
      if (p.evictionStrikes >= 3) {
        p.homeTileId = '1,1';
        p.evictionStrikes = 0;
        p.clout = Math.max(0, p.clout - 10);
        addBanner({ title: 'Evicted!', detail: 'Sent back to Oak Ct Apt 2B.', tone: 'brick' });
        addFeed({
          category: 'law',
          location: 'Housing Court',
          title: 'Eviction Order Served',
          body: 'Sheriff padlocked your door after 3 missed months. Moved your boxes back to Oak Ct.',
          deltas: [{ label: 'evicted', tone: 'neg' }, { label: '-10 clout', tone: 'neg' }],
        });
      }
    }
  }

  // 6. Health & Mental conditions tick + onset
  for (const cond of [...(p.conditions ?? [])]) {
    cond.monthsActive += 1;
    if (cond.id === 'cold') {
      p.hp = clamp(p.hp - (cond.treated ? 1 : 3), 1, p.maxHp);
      if (cond.monthsActive >= (cond.treated ? 2 : 3)) {
        p.conditions = p.conditions!.filter((c) => c.id !== cond.id);
      }
    } else if (cond.id === 'flu') {
      p.hp = clamp(p.hp - (cond.treated ? 2 : 6), 1, p.maxHp);
      p.food = clamp(p.food - 4, 0, 100);
      if (cond.monthsActive >= (cond.treated ? 2 : 4)) {
        p.conditions = p.conditions!.filter((c) => c.id !== cond.id);
      }
    } else if (cond.id === 'migraine') {
      p.stress = clamp(p.stress + (cond.treated ? 2 : 6), 0, 100);
    } else if (cond.id === 'depression') {
      p.stress = clamp(p.stress + (cond.treated ? 2 : 8), 0, 100);
    } else if (cond.id === 'ptsd') {
      p.stress = clamp(p.stress + (cond.treated ? 2 : 5), 0, 100);
    } else if (cond.id === 'addiction') {
      const drain = Math.min(p.cash, cond.treated ? 15 : 45);
      p.cash -= drain;
      p.stress = clamp(p.stress + (cond.treated ? 2 : 8), 0, 100);
    } else if (cond.id === 'hypertension') {
      if (p.stress >= 55 && !cond.treated) {
        p.hp = clamp(p.hp - 5, 1, p.maxHp);
      }
    }
  }

  // Random onset from lifestyle factors
  if (p.food < 25 && rng() < 0.2 && !p.conditions!.some((c) => c.id === 'cold' || c.id === 'flu')) {
    const cond = addHealthCondition(state, rng() < 0.5 ? 'cold' : 'flu');
    if (cond) {
      addFeed({
        category: 'life',
        location: 'Body Check',
        title: `Came Down With ${cond.label}`,
        body: `Skipping meals dropped your immune system. Visit the Clinic under Life or Body.`,
        deltas: [{ label: cond.label, tone: 'neg' }],
      });
    }
  }
  if (p.stress >= 82 && rng() < 0.22 && !p.conditions!.some((c) => c.id === 'depression')) {
    const cond = addHealthCondition(state, 'depression');
    if (cond) {
      addFeed({
        category: 'life',
        location: 'Mind Check',
        title: 'Heavy Weight Set In',
        body: 'Months of nonstop stress tipped into Depression. Counseling or rest helps.',
        deltas: [{ label: 'Depression', tone: 'neg' }],
      });
    }
  }
  if ((state.prison?.solitaryMonths ?? 0) > 0 && rng() < 0.18 && !p.conditions!.some((c) => c.id === 'ptsd')) {
    const cond = addHealthCondition(state, 'ptsd');
    if (cond) {
      addFeed({
        category: 'life',
        location: 'Solitary Box',
        title: 'Solitary Trauma',
        body: 'Weeks staring at steel left you wired with PTSD.',
        deltas: [{ label: 'PTSD', tone: 'neg' }],
      });
    }
  }
}

export function enrollProgram(
  prev: GameState,
  programId: Exclude<EducationLevel, 'none'>
): { state: GameState; ok: boolean; msg: string } {
  const next = structuredClone(prev);
  ensureLifeFields(next);
  const p = next.player;
  if (next.prison) return { state: prev, ok: false, msg: 'Cannot enroll while locked up.' };
  const prog = EDUCATION_PROGRAMS.find((e) => e.id === programId);
  if (!prog) return { state: prev, ok: false, msg: 'Program not found.' };
  if (meetsEducation(p.education ?? 'none', programId)) {
    return { state: prev, ok: false, msg: `Already hold ${prog.label} or higher.` };
  }
  if (p.enrolled) {
    return { state: prev, ok: false, msg: `Already enrolled in ${p.enrolled.label}.` };
  }
  if (p.cash + p.bank < prog.tuitionPerMonth) {
    return { state: prev, ok: false, msg: `Need $${prog.tuitionPerMonth} for first month tuition.` };
  }
  p.enrolled = {
    program: programId,
    label: prog.label,
    monthsLeft: prog.months,
    totalMonths: prog.months,
    tuitionPerMonth: prog.tuitionPerMonth,
  };
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: 'Night Campus',
    title: `Enrolled: ${prog.label}`,
    body: `${prog.months} months at $${prog.tuitionPerMonth}/mo. Graduate to unlock higher-paying careers.`,
    deltas: [{ label: `${prog.months}m`, tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `Enrolled in ${prog.label}!` };
}

export function practiceSkill(prev: GameState, key: SkillKey): { state: GameState; ok: boolean; msg: string } {
  const next = structuredClone(prev);
  ensureLifeFields(next);
  const p = next.player;
  if (next.prison && key !== 'law' && key !== 'street') {
    return { state: prev, ok: false, msg: 'Only Law & Street skills available inside.' };
  }
  const meta = SKILL_META.find((s) => s.key === key);
  if (!meta) return { state: prev, ok: false, msg: 'Unknown skill.' };
  if (meta.practiceCost > 0 && p.cash < meta.practiceCost) {
    return { state: prev, ok: false, msg: `Need $${meta.practiceCost} cash.` };
  }
  p.cash -= meta.practiceCost;
  const gain = 5 + Math.floor(Math.random() * 6);
  p.skills![key] = clamp((p.skills![key] ?? 0) + gain, 0, 100);
  p.stress = clamp(p.stress + 4, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Skill Study',
    title: `Practiced ${meta.label} (+${gain})`,
    body: `Put real hours into leveling up ${meta.label}. Now at ${p.skills![key]}/100.`,
    deltas: [
      ...(meta.practiceCost > 0 ? [{ label: `-$${meta.practiceCost}`, tone: 'neg' as const }] : []),
      { label: `${meta.label} ${p.skills![key]}`, tone: 'blue' as const },
    ],
  });
  return { state: next, ok: true, msg: `${meta.label} +${gain} (${p.skills![key]}/100)` };
}

export function takeOrPayLoan(
  prev: GameState,
  mode: 'borrow' | 'repay',
  amount: number
): { state: GameState; ok: boolean; msg: string } {
  const next = structuredClone(prev);
  ensureLifeFields(next);
  const p = next.player;
  if (next.prison) return { state: prev, ok: false, msg: 'No bank loans inside county.' };
  if (mode === 'borrow') {
    if ((p.loanDebt ?? 0) + amount > 2500) {
      return { state: prev, ok: false, msg: 'Loan cap reached ($2,500 max).' };
    }
    p.loanDebt = (p.loanDebt ?? 0) + amount;
    p.bank += amount;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      location: 'First Civic Bank',
      title: `Borrowed $${amount} Loan`,
      body: `Cash deposited to checking. 3% monthly interest applies until repaid.`,
      deltas: [{ label: `+$${amount} bank`, tone: 'blue' }, { label: `debt $${p.loanDebt}`, tone: 'neg' }],
    });
    return { state: next, ok: true, msg: `Borrowed $${amount} into bank.` };
  }
  const pay = Math.min(amount, p.loanDebt ?? 0, p.cash + p.bank);
  if (pay <= 0) return { state: prev, ok: false, msg: 'Nothing owed or insufficient funds.' };
  const fromBank = Math.min(p.bank, pay);
  p.bank -= fromBank;
  p.cash -= pay - fromBank;
  p.loanDebt = Math.max(0, (p.loanDebt ?? 0) - pay);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'First Civic Bank',
    title: `Paid Down Loan (-$${pay})`,
    body: `Remaining debt balance: $${p.loanDebt}.`,
    deltas: [{ label: `-$${pay}`, tone: 'neg' }, { label: `debt $${p.loanDebt}`, tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Paid $${pay} toward loan.` };
}

export function expungeRecord(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'File an appeal from County Pod first.' };
  const next = structuredClone(prev);
  ensureLifeFields(next);
  const p = next.player;
  if ((p.criminalRecord?.length ?? 0) === 0) {
    return { state: prev, ok: false, msg: 'Record is already clean.' };
  }
  if (p.heat >= 30 || p.wantedFugitive) {
    return { state: prev, ok: false, msg: 'Heat must be under 30 (and not fugitive) to expunge.' };
  }
  const cost = 650;
  if (p.cash + p.bank < cost) {
    return { state: prev, ok: false, msg: 'Need $650 for attorney expungement.' };
  }
  const fromBank = Math.min(p.bank, cost);
  p.bank -= fromBank;
  p.cash -= cost - fromBank;
  p.criminalRecord = [];
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'County Courthouse',
    title: 'Criminal Record Expunged',
    body: 'Defense lawyer got your old convictions sealed. Corporate background checks clear clean.',
    deltas: [{ label: '-$650', tone: 'neg' }, { label: 'clean record', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: 'Record sealed cleanly!' };
}

export function treatCondition(prev: GameState, condId: HealthConditionId): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Use County Infirmary inside Pod B.' };
  const next = structuredClone(prev);
  ensureLifeFields(next);
  const p = next.player;
  const cond = p.conditions!.find((c) => c.id === condId);
  if (!cond) return { state: prev, ok: false, msg: 'Condition not found.' };
  const cost = cond.kind === 'mental' ? 95 : 60;
  if (p.cash + p.bank < cost) {
    return { state: prev, ok: false, msg: `Need $${cost} for treatment.` };
  }
  const fromBank = Math.min(p.bank, cost);
  p.bank -= fromBank;
  p.cash -= cost - fromBank;

  if (cond.id === 'cold' || cond.id === 'flu') {
    cond.treated = true;
    p.hp = clamp(p.hp + 15, 0, p.maxHp);
    return { state: next, ok: true, msg: `Treated ${cond.label} — clearing up faster.` };
  }
  if (cond.id === 'depression' || cond.id === 'ptsd' || cond.id === 'addiction') {
    if (cond.treated) {
      p.conditions = p.conditions!.filter((c) => c.id !== condId);
      p.stress = clamp(p.stress - 22, 0, 100);
      return { state: next, ok: true, msg: `Recovered from ${cond.label}!` };
    }
    cond.treated = true;
    p.stress = clamp(p.stress - 14, 0, 100);
    return { state: next, ok: true, msg: `Started care for ${cond.label}. One more session clears it.` };
  }
  cond.treated = true;
  p.stress = clamp(p.stress - 10, 0, 100);
  return { state: next, ok: true, msg: `Managed ${cond.label} with medication.` };
}
