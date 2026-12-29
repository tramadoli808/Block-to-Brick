import { clamp } from './utils';
import type { GameState, PlayerState } from './types';

export const LIFETIME_PROFILE_KEY = 'block_to_brick_lifetime_v1';

export type AchievementCategory = 'first' | 'survival' | 'hustle' | 'crew' | 'legacy';

export type AchievementIconId =
  | 'porch'
  | 'calendar'
  | 'meal'
  | 'briefcase'
  | 'clock'
  | 'heart'
  | 'crown'
  | 'mind'
  | 'bars'
  | 'cash'
  | 'vault'
  | 'key'
  | 'building'
  | 'diamond'
  | 'crew'
  | 'bond'
  | 'megaphone'
  | 'crosshair'
  | 'compass'
  | 'globe'
  | 'torch'
  | 'lineage';

export type PerkKind =
  | 'startCash'
  | 'foodDiscountPct'
  | 'propertyDiscountPct'
  | 'crossingDiscountPct'
  | 'startClout'
  | 'startHeatDelta'
  | 'startHp'
  | 'startFood'
  | 'startStressDelta';

export interface AchievementPerk {
  kind: PerkKind;
  amount: number;
  label: string;
}

export interface LifetimeStats {
  runsStarted: number;
  totalTurns: number;
  totalCashEarned: number;
  maxPeakCash: number;
  mealsEaten: number;
  workoutsCompleted: number;
  propertiesBought: number;
  maxPropertiesHeld: number;
  regionsVisited: number;
  visitedSectorKeys: string[];
  gangJoinedCount: number;
  heirsContinued: number;
  maxGeneration: number;
  prisonStints: number;
  maxClout: number;
  maxKills: number;
  highestBond: number;
  leadsClaimed: number;
}

export interface UnlockedAchievementRecord {
  unlockedAt: string;
  byName: string;
  cityName: string;
  year: number;
}

export interface LifetimeProfile {
  version: 1;
  tutorialStatus: 'pending' | 'completed' | 'skipped';
  perksEnabled: boolean;
  unlocked: Record<string, UnlockedAchievementRecord>;
  stats: LifetimeStats;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  icon: AchievementIconId;
  goal: number;
  unit?: '$' | '%' | 'm';
  perk: AchievementPerk;
  progress: (state: GameState | null, profile: LifetimeProfile) => number;
  unlockedCheck?: (state: GameState | null, profile: LifetimeProfile) => boolean;
}

export interface ComputedPerkTotals {
  startCash: number;
  foodDiscountPct: number;
  propertyDiscountPct: number;
  crossingDiscountPct: number;
  startClout: number;
  startHeatDelta: number;
  startHp: number;
  startFood: number;
  startStressDelta: number;
  summaryLabels: string[];
}

export const PERK_CAPS = {
  startCash: 350,
  foodDiscountPct: 10,
  propertyDiscountPct: 10,
  crossingDiscountPct: 15,
  startClout: 10,
  startHeatDelta: -6,
  startHp: 12,
  startFood: 8,
  startStressDelta: -4,
} as const;

export function defaultLifetimeStats(): LifetimeStats {
  return {
    runsStarted: 0,
    totalTurns: 0,
    totalCashEarned: 0,
    maxPeakCash: 0,
    mealsEaten: 0,
    workoutsCompleted: 0,
    propertiesBought: 0,
    maxPropertiesHeld: 0,
    regionsVisited: 0,
    visitedSectorKeys: [],
    gangJoinedCount: 0,
    heirsContinued: 0,
    maxGeneration: 1,
    prisonStints: 0,
    maxClout: 0,
    maxKills: 0,
    highestBond: 0,
    leadsClaimed: 0,
  };
}

export function defaultLifetimeProfile(): LifetimeProfile {
  return {
    version: 1,
    tutorialStatus: 'pending',
    perksEnabled: true,
    unlocked: {},
    stats: defaultLifetimeStats(),
  };
}

export function loadLifetimeProfile(): LifetimeProfile {
  if (typeof localStorage === 'undefined') {
    return defaultLifetimeProfile();
  }
  try {
    const raw = localStorage.getItem(LIFETIME_PROFILE_KEY);
    if (!raw) return defaultLifetimeProfile();
    const parsed = JSON.parse(raw) as Partial<LifetimeProfile>;
    if (!parsed || typeof parsed !== 'object') return defaultLifetimeProfile();
    const base = defaultLifetimeProfile();
    const tutorialStatus =
      parsed.tutorialStatus === 'completed' || parsed.tutorialStatus === 'skipped'
        ? parsed.tutorialStatus
        : 'pending';
    const rawStats = parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {};
    const visitedSectorKeys = Array.isArray((rawStats as Partial<LifetimeStats>).visitedSectorKeys)
      ? Array.from(
          new Set(
            ((rawStats as Partial<LifetimeStats>).visitedSectorKeys ?? []).filter(
              (k): k is string => typeof k === 'string' && k.length > 0
            )
          )
        )
      : [];
    const unlocked: Record<string, UnlockedAchievementRecord> = {};
    if (parsed.unlocked && typeof parsed.unlocked === 'object') {
      for (const [k, v] of Object.entries(parsed.unlocked)) {
        if (v && typeof v === 'object' && typeof v.unlockedAt === 'string') {
          unlocked[k] = {
            unlockedAt: v.unlockedAt,
            byName: typeof v.byName === 'string' ? v.byName : 'Unknown',
            cityName: typeof v.cityName === 'string' ? v.cityName : 'City',
            year: typeof v.year === 'number' && Number.isFinite(v.year) ? v.year : 2026,
          };
        }
      }
    }
    return {
      version: 1,
      tutorialStatus,
      perksEnabled: parsed.perksEnabled !== false,
      unlocked,
      stats: {
        ...base.stats,
        ...rawStats,
        visitedSectorKeys,
        regionsVisited: Math.max(
          Number((rawStats as Partial<LifetimeStats>).regionsVisited ?? 0),
          visitedSectorKeys.length
        ),
      },
    };
  } catch {
    return defaultLifetimeProfile();
  }
}

export function saveLifetimeProfile(profile: LifetimeProfile): LifetimeProfile {
  if (typeof localStorage === 'undefined') return profile;
  try {
    localStorage.setItem(LIFETIME_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
  return profile;
}

function livePeakCash(state: GameState | null, profile: LifetimeProfile): number {
  const sPeak = state ? Math.max(state.player.peakCash ?? 0, (state.player.cash ?? 0) + (state.player.bank ?? 0)) : 0;
  return Math.max(profile.stats.maxPeakCash, sPeak);
}

function liveHighestBond(state: GameState | null, profile: LifetimeProfile): number {
  let maxBond = profile.stats.highestBond;
  if (state) {
    for (const n of state.npcs) {
      if (n.alive && (n.bond ?? 0) > maxBond) maxBond = n.bond;
    }
  }
  return maxBond;
}

function liveVisitedSectorsCount(state: GameState | null, profile: LifetimeProfile): number {
  const set = new Set<string>(profile.stats.visitedSectorKeys);
  if (state?.region) {
    for (const [key, sec] of Object.entries(state.region.sectors)) {
      if (key === state.region.activeSectorKey || (sec.lastVisitedTurn ?? 0) > 0) {
        set.add(key);
      }
    }
  }
  return Math.max(profile.stats.regionsVisited, set.size);
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  /* ---- FIRST STEPS ---- */
  {
    id: 'off_the_porch',
    title: 'Off the Porch',
    description: 'Complete the Block to Brick walkthrough.',
    category: 'first',
    icon: 'porch',
    goal: 1,
    perk: { kind: 'startCash', amount: 25, label: '+$25 start cash' },
    progress: (_s, profile) => (profile.tutorialStatus === 'completed' ? 1 : 0),
  },
  {
    id: 'first_month',
    title: 'First Month Down',
    description: 'Survive your first monthly turn on the block.',
    category: 'first',
    icon: 'calendar',
    goal: 1,
    perk: { kind: 'startClout', amount: 1, label: '+1 start clout' },
    progress: (s, profile) =>
      Math.max(profile.stats.totalTurns, s && s.player.hasStarted ? Math.max(0, s.turn - 1) : 0),
  },
  {
    id: 'hot_meal',
    title: 'Stay Fed',
    description: 'Grab a hot plate, protein shake, or cook meal prep.',
    category: 'first',
    icon: 'meal',
    goal: 1,
    perk: { kind: 'foodDiscountPct', amount: 3, label: '-3% food costs' },
    progress: (s, profile) => {
      const turnMeals =
        (s?.turnActions?.['body:quick_meal'] ?? 0) +
        (s?.turnActions?.['body:meal_prep'] ?? 0) +
        (s?.turnActions?.['body:protein'] ?? 0);
      return Math.max(profile.stats.mealsEaten, turnMeals > 0 ? 1 : 0);
    },
  },
  {
    id: 'open_for_biz',
    title: 'Open for Business',
    description: 'Earn $500 lifetime cash or hold $500 total funds.',
    category: 'first',
    icon: 'briefcase',
    goal: 500,
    unit: '$',
    perk: { kind: 'startCash', amount: 35, label: '+$35 start cash' },
    progress: (s, profile) =>
      Math.max(profile.stats.totalCashEarned, livePeakCash(s, profile)),
  },

  /* ---- SURVIVAL & GRIT ---- */
  {
    id: 'long_year',
    title: 'Full Year Standing',
    description: 'Survive 12 full turns in a single run.',
    category: 'survival',
    icon: 'clock',
    goal: 12,
    unit: 'm',
    perk: { kind: 'startFood', amount: 4, label: '+4 start food' },
    progress: (s) => (s && s.player.hasStarted ? Math.max(0, s.turn - 1) : 0),
  },
  {
    id: 'survivor_30',
    title: 'Made It to Thirty',
    description: 'Reach age 30 in any run.',
    category: 'survival',
    icon: 'heart',
    goal: 30,
    perk: { kind: 'startHp', amount: 5, label: '+5 start max HP' },
    progress: (s) => s?.player.ageYears ?? 18,
  },
  {
    id: 'veteran_45',
    title: 'Concrete Veteran',
    description: 'Reach age 45 and still walk your block.',
    category: 'survival',
    icon: 'crown',
    goal: 45,
    perk: { kind: 'startHp', amount: 7, label: '+7 start max HP' },
    progress: (s) => s?.player.ageYears ?? 18,
  },
  {
    id: 'iron_mind',
    title: 'Cool Under Pressure',
    description: 'Reach month 6+ with Stress at or below 20.',
    category: 'survival',
    icon: 'mind',
    goal: 1,
    perk: { kind: 'startStressDelta', amount: -2, label: '-2 start stress' },
    progress: (s) =>
      s && s.player.hasStarted && !s.player.dead && s.turn >= 6 && s.player.stress <= 20 ? 1 : 0,
  },
  {
    id: 'clean_sheets',
    title: 'Did the Time',
    description: 'Finish a county stint and step back outside.',
    category: 'survival',
    icon: 'bars',
    goal: 1,
    perk: { kind: 'startHeatDelta', amount: -1, label: '-1 start heat' },
    progress: (s, profile) =>
      profile.stats.prisonStints > 0 ||
      (s && s.player.hasStarted && !s.prison && (s.player.arrests ?? 0) > 0 && s.turn > 1)
        ? 1
        : 0,
  },

  /* ---- HUSTLE & BRICK ---- */
  {
    id: 'stacking_paper',
    title: 'Stacking Paper',
    description: 'Hold $2,500 peak cash + bank in one run.',
    category: 'hustle',
    icon: 'cash',
    goal: 2500,
    unit: '$',
    perk: { kind: 'startCash', amount: 50, label: '+$50 start cash' },
    progress: (s, profile) => livePeakCash(s, profile),
  },
  {
    id: 'ten_band_club',
    title: 'Ten-Band Club',
    description: 'Reach $10,000 peak cash + bank in one run.',
    category: 'hustle',
    icon: 'vault',
    goal: 10000,
    unit: '$',
    perk: { kind: 'startCash', amount: 80, label: '+$80 start cash' },
    progress: (s, profile) => livePeakCash(s, profile),
  },
  {
    id: 'deed_holder',
    title: 'Deed Holder',
    description: 'Sign keys to your first property.',
    category: 'hustle',
    icon: 'key',
    goal: 1,
    perk: { kind: 'propertyDiscountPct', amount: 3, label: '-3% deed prices' },
    progress: (s, profile) =>
      Math.max(profile.stats.propertiesBought, profile.stats.maxPropertiesHeld, s?.properties.length ?? 0),
  },
  {
    id: 'block_landlord',
    title: 'Block Landlord',
    description: 'Own 3 properties at once.',
    category: 'hustle',
    icon: 'building',
    goal: 3,
    perk: { kind: 'propertyDiscountPct', amount: 4, label: '-4% deed prices' },
    progress: (s, profile) => Math.max(profile.stats.maxPropertiesHeld, s?.properties.length ?? 0),
  },
  {
    id: 'heavy_motion',
    title: 'Chasing Leads',
    description: 'Complete 3 monthly city or border leads.',
    category: 'hustle',
    icon: 'diamond',
    goal: 3,
    perk: { kind: 'startCash', amount: 40, label: '+$40 start cash' },
    progress: (s, profile) => {
      const activeClaimed = (s?.monthlyLeads ?? []).filter((l) => l.claimed).length;
      return Math.max(profile.stats.leadsClaimed, activeClaimed);
    },
  },

  /* ---- STREETS & CREW ---- */
  {
    id: 'tapped_in',
    title: 'Tapped In',
    description: 'Join or found a street crew.',
    category: 'crew',
    icon: 'crew',
    goal: 1,
    perk: { kind: 'startClout', amount: 2, label: '+2 start clout' },
    progress: (s, profile) =>
      profile.stats.gangJoinedCount > 0 || (s && s.player.hasStarted && Boolean(s.player.gangId)) ? 1 : 0,
  },
  {
    id: 'day_one_bond',
    title: 'Day One Loyalty',
    description: 'Build 75+ bond with someone in town.',
    category: 'crew',
    icon: 'bond',
    goal: 75,
    perk: { kind: 'startClout', amount: 2, label: '+2 start clout' },
    progress: (s, profile) => liveHighestBond(s, profile),
  },
  {
    id: 'rising_name',
    title: 'Word Around Town',
    description: 'Reach 80 Clout.',
    category: 'crew',
    icon: 'megaphone',
    goal: 80,
    perk: { kind: 'startClout', amount: 3, label: '+3 start clout' },
    progress: (s, profile) => Math.max(profile.stats.maxClout, s?.player.clout ?? 0),
  },
  {
    id: 'cold_operator',
    title: 'Street Legend',
    description: 'Survive 3 fatal encounters across your career.',
    category: 'crew',
    icon: 'crosshair',
    goal: 3,
    perk: { kind: 'startHeatDelta', amount: -2, label: '-2 start heat' },
    progress: (s, profile) => Math.max(profile.stats.maxKills, s?.player.kills ?? 0),
  },

  /* ---- LEGACY & WORLD ---- */
  {
    id: 'border_hopper',
    title: 'Out of Bounds',
    description: 'Cross the border into a neighboring sector.',
    category: 'legacy',
    icon: 'compass',
    goal: 1,
    perk: { kind: 'crossingDiscountPct', amount: 5, label: '-5% crossing fares' },
    progress: (s, profile) => {
      const nonHomeCount =
        profile.stats.visitedSectorKeys.filter((k) => k !== 'C').length +
        (s?.region && s.region.activeSectorKey !== 'C' ? 1 : 0);
      return nonHomeCount > 0 ? 1 : 0;
    },
  },
  {
    id: 'well_traveled',
    title: 'Regional Mover',
    description: 'Set foot in 3 different map sectors.',
    category: 'legacy',
    icon: 'globe',
    goal: 3,
    perk: { kind: 'crossingDiscountPct', amount: 5, label: '-5% crossing fares' },
    progress: (s, profile) => liveVisitedSectorsCount(s, profile),
  },
  {
    id: 'torch_bearer',
    title: 'Pass the Torch',
    description: 'Continue a dynasty as your chosen heir.',
    category: 'legacy',
    icon: 'torch',
    goal: 1,
    perk: { kind: 'startCash', amount: 60, label: '+$60 start cash' },
    progress: (s, profile) =>
      profile.stats.heirsContinued > 0 || (s?.player.timelineGen ?? 1) >= 2 ? 1 : 0,
  },
  {
    id: 'multi_gen',
    title: 'Bloodline Deep',
    description: 'Reach Generation 3 in a single city timeline.',
    category: 'legacy',
    icon: 'lineage',
    goal: 3,
    perk: { kind: 'startCash', amount: 75, label: '+$75 start cash' },
    progress: (s, profile) => Math.max(profile.stats.maxGeneration, s?.player.timelineGen ?? 1),
  },
];

export function computeActivePerks(
  unlockedIds: Iterable<string> | Record<string, unknown>,
  perksEnabled = true
): ComputedPerkTotals {
  const empty: ComputedPerkTotals = {
    startCash: 0,
    foodDiscountPct: 0,
    propertyDiscountPct: 0,
    crossingDiscountPct: 0,
    startClout: 0,
    startHeatDelta: 0,
    startHp: 0,
    startFood: 0,
    startStressDelta: 0,
    summaryLabels: [],
  };
  if (!perksEnabled) return empty;

  const unlockedSet = Array.isArray(unlockedIds) || unlockedIds instanceof Set
    ? new Set(unlockedIds)
    : typeof (unlockedIds as Iterable<string>)[Symbol.iterator] === 'function'
      ? new Set(unlockedIds as Iterable<string>)
      : new Set(Object.keys(unlockedIds as Record<string, unknown>));

  const totals = { ...empty };
  for (const def of ACHIEVEMENT_CATALOG) {
    if (!unlockedSet.has(def.id)) continue;
    switch (def.perk.kind) {
      case 'startCash':
        totals.startCash += def.perk.amount;
        break;
      case 'foodDiscountPct':
        totals.foodDiscountPct += def.perk.amount;
        break;
      case 'propertyDiscountPct':
        totals.propertyDiscountPct += def.perk.amount;
        break;
      case 'crossingDiscountPct':
        totals.crossingDiscountPct += def.perk.amount;
        break;
      case 'startClout':
        totals.startClout += def.perk.amount;
        break;
      case 'startHeatDelta':
        totals.startHeatDelta += def.perk.amount;
        break;
      case 'startHp':
        totals.startHp += def.perk.amount;
        break;
      case 'startFood':
        totals.startFood += def.perk.amount;
        break;
      case 'startStressDelta':
        totals.startStressDelta += def.perk.amount;
        break;
    }
  }

  totals.startCash = Math.min(PERK_CAPS.startCash, totals.startCash);
  totals.foodDiscountPct = Math.min(PERK_CAPS.foodDiscountPct, totals.foodDiscountPct);
  totals.propertyDiscountPct = Math.min(PERK_CAPS.propertyDiscountPct, totals.propertyDiscountPct);
  totals.crossingDiscountPct = Math.min(PERK_CAPS.crossingDiscountPct, totals.crossingDiscountPct);
  totals.startClout = Math.min(PERK_CAPS.startClout, totals.startClout);
  totals.startHeatDelta = Math.max(PERK_CAPS.startHeatDelta, totals.startHeatDelta);
  totals.startHp = Math.min(PERK_CAPS.startHp, totals.startHp);
  totals.startFood = Math.min(PERK_CAPS.startFood, totals.startFood);
  totals.startStressDelta = Math.max(PERK_CAPS.startStressDelta, totals.startStressDelta);

  const summaryLabels: string[] = [];
  if (totals.startCash > 0) summaryLabels.push(`+$${totals.startCash} Start Cash`);
  if (totals.startClout > 0) summaryLabels.push(`+${totals.startClout} Clout`);
  if (totals.startHp > 0) summaryLabels.push(`+${totals.startHp} Max HP`);
  if (totals.startFood > 0) summaryLabels.push(`+${totals.startFood} Food`);
  if (totals.startHeatDelta < 0) summaryLabels.push(`${totals.startHeatDelta} Heat`);
  if (totals.startStressDelta < 0) summaryLabels.push(`${totals.startStressDelta} Stress`);
  if (totals.foodDiscountPct > 0) summaryLabels.push(`-${totals.foodDiscountPct}% Eats`);
  if (totals.propertyDiscountPct > 0) summaryLabels.push(`-${totals.propertyDiscountPct}% Deeds`);
  if (totals.crossingDiscountPct > 0) summaryLabels.push(`-${totals.crossingDiscountPct}% Fares`);
  totals.summaryLabels = summaryLabels;

  return totals;
}

export function getLivePerkTotals(): ComputedPerkTotals {
  if (typeof localStorage === 'undefined') {
    return computeActivePerks([], false);
  }
  const prof = loadLifetimeProfile();
  return computeActivePerks(prof.unlocked, prof.perksEnabled);
}

export function getMealActionCost(baseCost: number, foodDiscountPct?: number): number {
  const pct = foodDiscountPct ?? getLivePerkTotals().foodDiscountPct;
  if (pct <= 0) return baseCost;
  return Math.max(5, Math.round(baseCost * (1 - clamp(pct, 0, PERK_CAPS.foodDiscountPct) / 100)));
}

export function getEffectivePropertyPrice(
  basePrice: number,
  nextPropDiscountPct = 0,
  lifePropDiscountPct?: number
): { finalPrice: number; totalDiscountPct: number } {
  const lifePct = lifePropDiscountPct ?? getLivePerkTotals().propertyDiscountPct;
  const totalDiscountPct = clamp((nextPropDiscountPct ?? 0) + lifePct, 0, 50);
  const finalPrice =
    totalDiscountPct > 0 ? Math.max(40, Math.round(basePrice * (1 - totalDiscountPct / 100))) : basePrice;
  return { finalPrice, totalDiscountPct };
}

export function getCrossingFareCost(baseCost: number, crossingDiscountPct?: number): number {
  if (baseCost <= 0) return 0;
  const pct = crossingDiscountPct ?? getLivePerkTotals().crossingDiscountPct;
  if (pct <= 0) return baseCost;
  return Math.max(5, Math.round(baseCost * (1 - clamp(pct, 0, PERK_CAPS.crossingDiscountPct) / 100)));
}

export function applyLifetimePerksToPlayer(
  player: PlayerState,
  profile?: LifetimeProfile
): PlayerState {
  const activeProfile = profile ?? (typeof localStorage !== 'undefined' ? loadLifetimeProfile() : defaultLifetimeProfile());
  const perks = computeActivePerks(activeProfile.unlocked, activeProfile.perksEnabled);
  if (perks.summaryLabels.length === 0) return player;

  const nextMaxHp = Math.max(50, player.maxHp + perks.startHp);
  const nextHp = clamp(player.hp + perks.startHp, 1, nextMaxHp);
  const nextCash = Math.max(0, player.cash + perks.startCash);

  return {
    ...player,
    cash: nextCash,
    peakCash: Math.max(player.peakCash, nextCash + player.bank),
    maxHp: nextMaxHp,
    hp: nextHp,
    food: clamp(player.food + perks.startFood, 0, 100),
    clout: Math.max(0, player.clout + perks.startClout),
    heat: clamp(player.heat + perks.startHeatDelta, 0, 100),
    stress: clamp(player.stress + perks.startStressDelta, 0, 100),
  };
}

export function syncStatsFromStateTransition(
  prev: GameState | null,
  next: GameState,
  profile: LifetimeProfile
): LifetimeProfile {
  const s: LifetimeStats = {
    ...profile.stats,
    visitedSectorKeys: [...profile.stats.visitedSectorKeys],
  };

  if (prev) {
    if (!prev.player.hasStarted && next.player.hasStarted) {
      s.runsStarted += 1;
    }
    if (next.turn > prev.turn && next.player.hasStarted) {
      s.totalTurns += next.turn - prev.turn;
    }
    const prevFunds = (prev.player.cash ?? 0) + (prev.player.bank ?? 0);
    const nextFunds = (next.player.cash ?? 0) + (next.player.bank ?? 0);
    if (next.player.hasStarted && prev.player.hasStarted && nextFunds > prevFunds && next.player.timelineGen === prev.player.timelineGen) {
      s.totalCashEarned += nextFunds - prevFunds;
    }
    const prevMeals =
      (prev.turnActions?.['body:quick_meal'] ?? 0) +
      (prev.turnActions?.['body:meal_prep'] ?? 0) +
      (prev.turnActions?.['body:protein'] ?? 0);
    const nextMeals =
      (next.turnActions?.['body:quick_meal'] ?? 0) +
      (next.turnActions?.['body:meal_prep'] ?? 0) +
      (next.turnActions?.['body:protein'] ?? 0);
    if (nextMeals > prevMeals) {
      s.mealsEaten += nextMeals - prevMeals;
    }

    const prevWorkouts =
      (prev.turnActions?.['body:train'] ?? 0) + (prev.turnActions?.['body:cardio_bag'] ?? 0);
    const nextWorkouts =
      (next.turnActions?.['body:train'] ?? 0) + (next.turnActions?.['body:cardio_bag'] ?? 0);
    if (nextWorkouts > prevWorkouts) {
      s.workoutsCompleted += nextWorkouts - prevWorkouts;
    }

    if (next.properties.length > prev.properties.length && next.player.timelineGen === prev.player.timelineGen) {
      s.propertiesBought += next.properties.length - prev.properties.length;
    }

    if (!prev.player.gangId && next.player.gangId && next.player.hasStarted) {
      s.gangJoinedCount += 1;
    }

    if (prev.prison && !next.prison && !next.player.dead) {
      s.prisonStints += 1;
    }

    if (
      next.player.timelineGen > prev.player.timelineGen &&
      next.feed[0]?.id?.startsWith('f_heir')
    ) {
      s.heirsContinued += 1;
    }

    const prevClaimedIds = new Set((prev.monthlyLeads ?? []).filter((l) => l.claimed).map((l) => l.id));
    for (const l of next.monthlyLeads ?? []) {
      if (l.claimed && !prevClaimedIds.has(l.id)) {
        s.leadsClaimed += 1;
      }
    }
  } else if (next.player.hasStarted) {
    s.runsStarted = Math.max(1, s.runsStarted);
    s.totalTurns = Math.max(s.totalTurns, Math.max(0, next.turn - 1));
  }

  s.maxPeakCash = Math.max(
    s.maxPeakCash,
    next.player.peakCash ?? 0,
    (next.player.cash ?? 0) + (next.player.bank ?? 0)
  );
  s.maxPropertiesHeld = Math.max(s.maxPropertiesHeld, next.properties.length);
  s.maxGeneration = Math.max(s.maxGeneration, next.player.timelineGen ?? 1);
  s.maxClout = Math.max(s.maxClout, next.player.clout ?? 0);
  s.maxKills = Math.max(s.maxKills, next.player.kills ?? 0);

  for (const n of next.npcs) {
    if (n.alive && (n.bond ?? 0) > s.highestBond) {
      s.highestBond = n.bond;
    }
  }

  const visitedSet = new Set(s.visitedSectorKeys);
  if (next.player.hasStarted) {
    visitedSet.add('C');
    if (next.region) {
      visitedSet.add(next.region.activeSectorKey);
      for (const [k, sec] of Object.entries(next.region.sectors)) {
        if ((sec.lastVisitedTurn ?? 0) > 0) visitedSet.add(k);
      }
    }
  }
  s.visitedSectorKeys = Array.from(visitedSet);
  s.regionsVisited = Math.max(s.regionsVisited, s.visitedSectorKeys.length);

  return {
    ...profile,
    stats: s,
  };
}

export function evaluateAchievements(
  state: GameState | null,
  profile: LifetimeProfile
): { profile: LifetimeProfile; newlyUnlocked: AchievementDefinition[] } {
  const nextUnlocked = { ...profile.unlocked };
  const newlyUnlocked: AchievementDefinition[] = [];
  const nowIso = new Date().toISOString();

  for (const def of ACHIEVEMENT_CATALOG) {
    if (nextUnlocked[def.id]) continue;
    const isUnlocked = def.unlockedCheck
      ? def.unlockedCheck(state, profile)
      : def.progress(state, profile) >= def.goal;
    if (isUnlocked) {
      nextUnlocked[def.id] = {
        unlockedAt: nowIso,
        byName: state?.player.name || 'Street Legend',
        cityName: state?.city.name || 'The Block',
        year: state?.timeline_year || 2026,
      };
      newlyUnlocked.push(def);
    }
  }

  if (newlyUnlocked.length === 0) {
    return { profile, newlyUnlocked: [] };
  }

  return {
    profile: {
      ...profile,
      unlocked: nextUnlocked,
    },
    newlyUnlocked,
  };
}
