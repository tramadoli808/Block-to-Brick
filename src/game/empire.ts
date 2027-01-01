import type { GameState, RetirementInfo, VictoryPathId } from './types';
import type { HallOfFameEntry, LifetimeProfile } from './achievements';
import { clamp, cloneGameState, uid } from './utils';

export type RetainerTier = 0 | 1 | 2 | 3;

export interface RetainerSpec {
  tier: RetainerTier;
  name: string;
  setupCost: number;
  monthlyCost: number;
  benefit: string;
  mitigation: number; // 0..1 chance reduction
  damageCut?: number; // 0..1 damage reduction for security
  heatDecay?: number; // monthly passive heat drop for legal
}

export const SECURITY_TIERS: RetainerSpec[] = [
  { tier: 0, name: 'No Security Detail', setupCost: 0, monthlyCost: 0, benefit: 'Solo on the streets', mitigation: 0, damageCut: 0 },
  { tier: 1, name: 'Street Lookouts', setupCost: 1200, monthlyCost: 550, benefit: '-25% ambush odds · -20% hit damage', mitigation: 0.25, damageCut: 0.2 },
  { tier: 2, name: 'Armed Bodyguard', setupCost: 3500, monthlyCost: 1400, benefit: '-45% ambush odds · -35% hit damage', mitigation: 0.45, damageCut: 0.35 },
  { tier: 3, name: 'Executive Detail', setupCost: 9000, monthlyCost: 3200, benefit: '-70% ambush odds · -50% damage · raid shield', mitigation: 0.7, damageCut: 0.5 },
];

export const LEGAL_TIERS: RetainerSpec[] = [
  { tier: 0, name: 'No Legal Retainer', setupCost: 0, monthlyCost: 0, benefit: 'Public defender if caught', mitigation: 0, heatDecay: 0 },
  { tier: 1, name: 'On-Call Counsel', setupCost: 1000, monthlyCost: 450, benefit: '-20% arrest odds · -4 heat/mo', mitigation: 0.2, heatDecay: 4 },
  { tier: 2, name: 'Defense Law Firm', setupCost: 3000, monthlyCost: 1250, benefit: '-42% arrest odds · -8 heat/mo', mitigation: 0.42, heatDecay: 8 },
  { tier: 3, name: 'White-Shoe Syndicate', setupCost: 8000, monthlyCost: 3000, benefit: '-65% arrest odds · -12 heat/mo', mitigation: 0.65, heatDecay: 12 },
];

export const PENTHOUSE_TIERS: Array<{
  level: 0 | 1 | 2 | 3;
  name: string;
  cost: number;
  equity: number;
  hoaMonthly: number;
  cloutGain: number;
  blurb: string;
}> = [
  { level: 0, name: 'No Penthouse Estate', cost: 0, equity: 0, hoaMonthly: 0, cloutGain: 0, blurb: 'Build equity before buying skyline units.' },
  { level: 1, name: 'Midtown Loft Suite', cost: 12000, equity: 10500, hoaMonthly: 350, cloutGain: 10, blurb: 'Doorman entry · -$10k+ equity · -stress' },
  { level: 2, name: 'Skyline Corner Penthouse', cost: 32000, equity: 28000, hoaMonthly: 850, cloutGain: 22, blurb: 'Private elevator · high-end hospitality' },
  { level: 3, name: 'Full-Floor Trophy Estate', cost: 75000, equity: 68000, hoaMonthly: 1900, cloutGain: 40, blurb: 'Helipad roof · peak city prestige' },
];

export const CIVIC_DONATION_AMOUNTS = [2500, 10000, 25000] as const;

export function getSecuritySpec(state: GameState): RetainerSpec {
  const t = state.player.securityDetailTier ?? 0;
  return SECURITY_TIERS[Math.min(3, Math.max(0, t))] ?? SECURITY_TIERS[0];
}

export function getLegalSpec(state: GameState): RetainerSpec {
  const t = state.player.legalRetainerTier ?? 0;
  return LEGAL_TIERS[Math.min(3, Math.max(0, t))] ?? LEGAL_TIERS[0];
}

export function getPenthouseSpec(state: GameState) {
  const lvl = state.player.penthouseLevel ?? 0;
  return PENTHOUSE_TIERS[Math.min(3, Math.max(0, lvl))] ?? PENTHOUSE_TIERS[0];
}

export function computeMonthlyGrossPassive(state: GameState): number {
  const propIncome = state.properties.reduce((sum, pr) => {
    if ((pr.damagedMonths ?? 0) > 0) return sum;
    const mult = pr.upgradeLevel === 0 ? 1 : pr.upgradeLevel === 1 ? 1.3 : pr.upgradeLevel === 2 ? 1.65 : 2.1;
    return sum + Math.round(pr.rent * mult);
  }, 0);
  const racketIncome = (state.rackets ?? []).reduce((sum, r) => sum + Math.max(0, r.monthlyCut ?? 0), 0);
  return propIncome + racketIncome;
}

export function computeEmpireOverhead(state: GameState): {
  retainers: number;
  hoa: number;
  crewCut: number;
  total: number;
} {
  const sec = getSecuritySpec(state);
  const leg = getLegalSpec(state);
  const ph = getPenthouseSpec(state);
  const retainers = sec.monthlyCost + leg.monthlyCost;
  const hoa = ph.hoaMonthly;
  const gross = computeMonthlyGrossPassive(state);
  // Progressive overhead kicks in gently only for true late-game empires (> $3,500/mo passive)
  let crewCut = 0;
  if (gross > 3500) {
    const midBracket = Math.min(gross, 12000) - 3500;
    crewCut += Math.round(midBracket * 0.08);
  }
  if (gross > 12000) {
    crewCut += Math.round((gross - 12000) * 0.14);
  }
  return { retainers, hoa, crewCut, total: retainers + hoa + crewCut };
}

export function computeNetWorth(state: GameState): number {
  const p = state.player;
  const liquid = Math.max(0, (p.cash ?? 0) + (p.bank ?? 0));
  const propEquity = state.properties.reduce((sum, pr) => {
    const upg = pr.upgradeLevel === 1 ? 180 : pr.upgradeLevel === 2 ? 540 : pr.upgradeLevel === 3 ? 1080 : 0;
    return sum + Math.round((pr.purchasePrice + upg + (pr.isFront ? 120 : 0)) * 0.85);
  }, 0);
  const phEquity = getPenthouseSpec(state).equity;
  const boatEquity = (p.boats ?? []).reduce((sum, b) => sum + Math.round(b.value * 0.7), 0);
  const debt = Math.max(0, p.loanDebt ?? 0);
  return Math.max(0, liquid + propEquity + phEquity + boatEquity - debt);
}

export function countDeclaredHomes(state: GameState): number {
  const map = state.player.sectorHomes ?? {};
  const keys = new Set<string>();
  for (const [k, tileId] of Object.entries(map)) {
    if (tileId) keys.add(k);
  }
  return Math.min(9, keys.size);
}

export function countInfluencedSectors(state: GameState): number {
  const keys = new Set<string>();
  for (const pr of state.properties) keys.add(pr.sectorKey ?? 'C');
  if (state.player.sectorHomes) {
    for (const [k, id] of Object.entries(state.player.sectorHomes)) {
      if (id) keys.add(k);
    }
  }
  if (state.region?.sectors) {
    for (const [k, sec] of Object.entries(state.region.sectors)) {
      if (sec.lastVisitedTurn !== undefined) keys.add(k);
    }
  }
  return Math.min(9, keys.size);
}

export function setRetainerTier(
  prev: GameState,
  kind: 'security' | 'legal',
  tier: RetainerTier
): { state: GameState; ok: boolean; msg: string } {
  if (prev.player.dead || prev.player.retired) return { state: prev, ok: false, msg: 'Run has already ended.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot adjust retainers while locked up.' };
  const specs = kind === 'security' ? SECURITY_TIERS : LEGAL_TIERS;
  const currentTier = (kind === 'security' ? prev.player.securityDetailTier : prev.player.legalRetainerTier) ?? 0;
  if (tier === currentTier) return { state: prev, ok: false, msg: 'Already on this tier.' };
  const spec = specs[tier];
  const setupCost = tier > currentTier ? spec.setupCost : 0;
  if (setupCost > 0 && Math.max(0, prev.player.cash) + Math.max(0, prev.player.bank) < setupCost) {
    return { state: prev, ok: false, msg: `Need $${setupCost.toLocaleString()} retainer setup fee.` };
  }
  const next = cloneGameState(prev);
  if (setupCost > 0) {
    const fromBank = Math.max(0, Math.min(Math.max(0, next.player.bank), setupCost));
    next.player.bank -= fromBank;
    next.player.cash -= setupCost - fromBank;
  }
  if (kind === 'security') next.player.securityDetailTier = tier;
  else next.player.legalRetainerTier = tier;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: kind === 'security' ? 'Private Security' : 'Defense Counsel',
    title: tier === 0 ? `Ended ${kind === 'security' ? 'Security Detail' : 'Legal Retainer'}` : `Retained ${spec.name}`,
    body: tier === 0 ? 'Canceled recurring monthly retainer.' : `${spec.benefit}. Monthly fee: $${spec.monthlyCost.toLocaleString()}/mo.`,
    deltas: [
      ...(setupCost > 0 ? [{ label: `-$${setupCost.toLocaleString()}`, tone: 'neg' as const }] : []),
      { label: tier === 0 ? '$0/mo' : `$${spec.monthlyCost}/mo`, tone: 'blue' as const },
    ],
  });
  return {
    state: next,
    ok: true,
    msg: tier === 0 ? 'Retainer canceled.' : `Hired ${spec.name} ($${spec.monthlyCost}/mo).`,
  };
}

export function upgradePenthouse(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.player.dead || prev.player.retired) return { state: prev, ok: false, msg: 'Run has already ended.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot close on real estate from county.' };
  const currentLvl = prev.player.penthouseLevel ?? 0;
  if (currentLvl >= 3) return { state: prev, ok: false, msg: 'Already own the Trophy Estate.' };
  const targetLvl = (currentLvl + 1) as 1 | 2 | 3;
  const spec = PENTHOUSE_TIERS[targetLvl];
  if (Math.max(0, prev.player.cash) + Math.max(0, prev.player.bank) < spec.cost) {
    return { state: prev, ok: false, msg: `Need $${spec.cost.toLocaleString()} for ${spec.name}.` };
  }
  const next = cloneGameState(prev);
  const fromBank = Math.max(0, Math.min(Math.max(0, next.player.bank), spec.cost));
  next.player.bank -= fromBank;
  next.player.cash -= spec.cost - fromBank;
  next.player.penthouseLevel = targetLvl;
  next.player.clout += spec.cloutGain;
  next.player.stress = clamp(next.player.stress - 20, 0, 100);
  next.banners.unshift({
    id: uid('bn'),
    title: spec.name,
    detail: `+$${spec.equity.toLocaleString()} equity · +${spec.cloutGain} clout`,
    tone: 'gold',
  });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: 'Skyline Tower',
    title: `Closed on ${spec.name}`,
    body: `Signed the deed (-$${spec.cost.toLocaleString()}). HOA upkeep is $${spec.hoaMonthly}/mo.`,
    deltas: [
      { label: `-$${spec.cost.toLocaleString()}`, tone: 'neg' },
      { label: `+${spec.cloutGain} clout`, tone: 'gold' },
    ],
  });
  return { state: next, ok: true, msg: `Moved up to ${spec.name}!` };
}

export function donateCivicEndowment(prev: GameState, amount: number): { state: GameState; ok: boolean; msg: string } {
  if (prev.player.dead || prev.player.retired) return { state: prev, ok: false, msg: 'Run has already ended.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot wire endowments from inside.' };
  if (!Number.isFinite(amount) || amount <= 0 || Math.max(0, prev.player.cash) + Math.max(0, prev.player.bank) < amount) {
    return { state: prev, ok: false, msg: `Need $${(Number.isFinite(amount) ? Math.max(0, amount) : 0).toLocaleString()} liquid to endow.` };
  }
  const next = cloneGameState(prev);
  const fromBank = Math.max(0, Math.min(Math.max(0, next.player.bank), amount));
  next.player.bank -= fromBank;
  next.player.cash -= amount - fromBank;
  next.player.civicEndowment = (next.player.civicEndowment ?? 0) + amount;
  const karmaGain = Math.max(4, Math.round(amount / 1000) * 3);
  const cloutGain = Math.max(4, Math.round(amount / 1000) * 2);
  const heatDrop = Math.min(20, Math.max(3, Math.round(amount / 1200)));
  next.player.karma = clamp((next.player.karma ?? 0) + karmaGain, -100, 100);
  next.player.clout += cloutGain;
  next.player.heat = clamp(next.player.heat - heatDrop, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: 'Civic Hall',
    title: `Civic Donation ($${amount.toLocaleString()})`,
    body: `Endowed local schools & clinics. Total giving: $${next.player.civicEndowment.toLocaleString()}.`,
    deltas: [
      { label: `-$${amount.toLocaleString()}`, tone: 'neg' },
      { label: `+${karmaGain} karma`, tone: 'pos' },
      { label: `+${cloutGain} clout`, tone: 'gold' },
    ],
  });
  return { state: next, ok: true, msg: `Donated $${amount.toLocaleString()} (+${karmaGain} karma, +${cloutGain} clout).` };
}

export interface VictoryRequirement {
  label: string;
  current: number;
  goal: number;
  met: boolean;
  unit?: '$' | '';
}

export interface VictoryPathStatus {
  id: VictoryPathId;
  title: string;
  subtitle: string;
  unlocked: boolean;
  requirements: VictoryRequirement[];
  accent: string;
}

export function evaluateVictoryPaths(state: GameState): VictoryPathStatus[] {
  const p = state.player;
  const netWorth = computeNetWorth(state);
  const recordCount = p.criminalRecord?.length ?? 0;
  const noWarrant = !p.wantedFugitive;
  const cleanLaw = recordCount === 0 && noWarrant;
  const businessSkill = p.skills?.business ?? 0;
  const propsCount = state.properties.length;
  const influenced = countInfluencedSectors(state);
  const endowment = p.civicEndowment ?? 0;

  const mogulReqs: VictoryRequirement[] = [
    { label: 'Net Worth', current: netWorth, goal: 150000, met: netWorth >= 150000, unit: '$' },
    { label: 'Clean Record & No Warrant', current: cleanLaw ? 1 : 0, goal: 1, met: cleanLaw },
    { label: 'Business 40+ or 3+ Properties', current: Math.max(businessSkill >= 40 ? 1 : 0, propsCount >= 3 ? 1 : 0), goal: 1, met: businessSkill >= 40 || propsCount >= 3 },
  ];

  const sovReqs: VictoryRequirement[] = [
    { label: 'Rank 4+ or 220+ Clout', current: Math.max(p.streetRankIndex >= 4 ? 1 : 0, p.clout >= 220 ? 1 : 0), goal: 1, met: p.streetRankIndex >= 4 || p.clout >= 220 },
    { label: 'Regional Reach (4+ Sectors)', current: influenced, goal: 4, met: influenced >= 4 },
    { label: 'Empire Net Worth', current: netWorth, goal: 75000, met: netWorth >= 75000, unit: '$' },
  ];

  const kingReqs: VictoryRequirement[] = [
    { label: 'Clout', current: p.clout, goal: 140, met: p.clout >= 140 },
    { label: 'Positive Karma', current: Math.max(0, p.karma ?? 0), goal: 45, met: (p.karma ?? 0) >= 45 },
    { label: 'Clean Record & No Warrant', current: cleanLaw ? 1 : 0, goal: 1, met: cleanLaw },
    { label: 'Civic Endowment', current: endowment, goal: 15000, met: endowment >= 15000, unit: '$' },
  ];

  return [
    {
      id: 'mogul',
      title: 'Legit Mogul',
      subtitle: 'Step away clean into skyline wealth and generational real estate.',
      unlocked: mogulReqs.every((r) => r.met),
      requirements: mogulReqs,
      accent: '#4fb477',
    },
    {
      id: 'sovereign',
      title: 'Regional Sovereign',
      subtitle: 'Unite blocks across the region and retire untouched at the peak.',
      unlocked: sovReqs.every((r) => r.met),
      requirements: sovReqs,
      accent: '#d6a754',
    },
    {
      id: 'kingmaker',
      title: 'Community Kingmaker',
      subtitle: 'Turn street weight into civic legacy, peace, and public trust.',
      unlocked: kingReqs.every((r) => r.met),
      requirements: kingReqs,
      accent: '#6fa2d4',
    },
  ];
}

export function computeLegacyScore(state: GameState): number {
  const nw = computeNetWorth(state);
  const homes = countDeclaredHomes(state);
  const props = state.properties.length;
  const clout = state.player.clout;
  const karmaBonus = Math.max(0, state.player.karma ?? 0) * 15;
  const endowBonus = Math.round((state.player.civicEndowment ?? 0) * 0.08);
  return Math.round(nw / 50 + homes * 450 + props * 280 + clout * 12 + karmaBonus + endowBonus);
}

export function retireWithVictory(
  prev: GameState,
  pathId: VictoryPathId
): { state: GameState; entry: HallOfFameEntry; ok: boolean; msg: string } {
  const paths = evaluateVictoryPaths(prev);
  const chosen = paths.find((pt) => pt.id === pathId);
  const blockedReason = prev.player.dead
    ? 'Cannot retire after death.'
    : prev.player.retired
      ? 'Already retired.'
      : prev.prison
        ? 'Cannot retire while locked up in County.'
        : prev.pendingTrial
          ? 'Resolve your court trial before retiring.'
          : !chosen || !chosen.unlocked
            ? 'Requirements for this ending are not met yet.'
            : null;
  if (blockedReason || !chosen) {
    return {
      state: prev,
      entry: {
        id: '',
        name: prev.player.name,
        cityName: prev.city.name,
        pathId,
        pathTitle: chosen?.title ?? 'Retired',
        year: prev.timeline_year,
        ageYears: prev.player.ageYears,
        generation: prev.player.timelineGen,
        netWorth: computeNetWorth(prev),
        legacyScore: computeLegacyScore(prev),
        homeCount: countDeclaredHomes(prev),
        propertiesCount: prev.properties.length,
        clout: prev.player.clout,
        recordedAt: new Date().toISOString(),
      },
      ok: false,
      msg: blockedReason ?? 'Requirements for this ending are not met yet.',
    };
  }
  const next = cloneGameState(prev);
  const netWorth = computeNetWorth(next);
  const legacyScore = computeLegacyScore(next);
  const homeCount = countDeclaredHomes(next);
  const sectorCount = countInfluencedSectors(next);
  const info: RetirementInfo = {
    pathId,
    title: chosen.title,
    summary: chosen.subtitle,
    year: next.timeline_year,
    month: next.month,
    netWorth,
    legacyScore,
    sectorCount,
    homeCount,
    propertiesCount: next.properties.length,
    clout: next.player.clout,
    kills: next.player.kills,
  };
  next.player.retired = true;
  next.player.retirementInfo = info;
  next.pendingAmbush = null;
  next.pendingEncounter = null;
  next.pendingCheckpoint = null;
  next.pendingEvent = null;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: next.city.name,
    title: `Victory: ${chosen.title}`,
    body: `${next.player.name} cashed out at age ${next.player.ageYears} with $${netWorth.toLocaleString()} net worth (Legacy Score ${legacyScore.toLocaleString()}).`,
    deltas: [{ label: chosen.title, tone: 'gold' }],
  });

  const entry: HallOfFameEntry = {
    id: uid('hof'),
    name: next.player.name,
    cityName: next.city.name,
    pathId,
    pathTitle: chosen.title,
    year: next.timeline_year,
    ageYears: next.player.ageYears,
    generation: next.player.timelineGen,
    netWorth,
    legacyScore,
    homeCount,
    propertiesCount: next.properties.length,
    clout: next.player.clout,
    recordedAt: new Date().toISOString(),
  };

  return { state: next, entry, ok: true, msg: `Retired as ${chosen.title}!` };
}

export function appendHallOfFame(profile: LifetimeProfile, entry: HallOfFameEntry): LifetimeProfile {
  const existing = profile.hallOfFame ?? [];
  const deduped = existing.filter(
    (e) => !(e.name === entry.name && e.pathId === entry.pathId && e.year === entry.year && e.generation === entry.generation)
  );
  return {
    ...profile,
    hallOfFame: [entry, ...deduped].slice(0, 25),
  };
}
