import { JOBS } from './data';
import { clamp } from './utils';
import type { GameState, JobDef, PlayerState } from './types';

export const LIFETIME_PROFILE_KEY = 'block_to_brick_lifetime_v1';

export type AchievementCategory = 'first' | 'career' | 'survival' | 'hustle' | 'crew' | 'legacy';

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
  | 'lineage'
  | 'dumbbell'
  | 'disc'
  | 'chef'
  | 'gloves'
  | 'car'
  | 'boat'
  | 'graduation'
  | 'ring'
  | 'baby'
  | 'music'
  | 'star'
  | 'flame';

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
  jobsHeldIds?: string[];
  maxJobTier?: number;
  maxJobTenure?: number;
  masteredHabitsTotal?: number;
  marriagesCount?: number;
  kidsHad?: number;
}

export interface UnlockedAchievementRecord {
  unlockedAt: string;
  byName: string;
  cityName: string;
  year: number;
}

export interface HallOfFameEntry {
  id: string;
  name: string;
  cityName: string;
  pathId: 'mogul' | 'sovereign' | 'kingmaker';
  pathTitle: string;
  year: number;
  ageYears: number;
  generation: number;
  netWorth: number;
  legacyScore: number;
  homeCount: number;
  propertiesCount: number;
  clout: number;
  recordedAt: string;
}

export interface RegionTipsSeen {
  borders?: boolean;
  sea?: boolean;
  toggleNote?: boolean;
}

export interface LifetimeProfile {
  version: 1;
  tutorialStatus: 'pending' | 'completed' | 'skipped';
  regionTipsSeen?: RegionTipsSeen;
  perksEnabled: boolean;
  unlocked: Record<string, UnlockedAchievementRecord>;
  hallOfFame?: HallOfFameEntry[];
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
    jobsHeldIds: [],
    maxJobTier: 0,
    maxJobTenure: 0,
    masteredHabitsTotal: 0,
    marriagesCount: 0,
    kidsHad: 0,
  };
}

export function defaultLifetimeProfile(): LifetimeProfile {
  return {
    version: 1,
    tutorialStatus: 'pending',
    regionTipsSeen: {},
    perksEnabled: true,
    unlocked: {},
    hallOfFame: [],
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
    const rawJobsHeld = Array.isArray((rawStats as Partial<LifetimeStats>).jobsHeldIds)
      ? Array.from(
          new Set(
            ((rawStats as Partial<LifetimeStats>).jobsHeldIds ?? []).filter(
              (k): k is string => typeof k === 'string' && k.length > 0
            )
          )
        )
      : [];
    const rawHall = Array.isArray(parsed.hallOfFame) ? parsed.hallOfFame : [];
    const hallOfFame: HallOfFameEntry[] = rawHall
      .filter(
        (h): h is HallOfFameEntry =>
          Boolean(h) &&
          typeof h === 'object' &&
          typeof h.id === 'string' &&
          typeof h.name === 'string' &&
          (h.pathId === 'mogul' || h.pathId === 'sovereign' || h.pathId === 'kingmaker')
      )
      .slice(0, 25);
    const rawTips = parsed.regionTipsSeen && typeof parsed.regionTipsSeen === 'object' ? parsed.regionTipsSeen : {};
    const regionTipsSeen: RegionTipsSeen = {
      borders: Boolean(rawTips.borders),
      sea: Boolean(rawTips.sea),
      toggleNote: Boolean(rawTips.toggleNote),
    };
    return {
      version: 1,
      tutorialStatus,
      regionTipsSeen,
      perksEnabled: parsed.perksEnabled !== false,
      unlocked,
      hallOfFame,
      stats: {
        ...base.stats,
        ...rawStats,
        visitedSectorKeys,
        jobsHeldIds: rawJobsHeld,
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

function getActiveJobDef(state: GameState | null): JobDef | null {
  const id = state?.player.jobId;
  if (!id) return null;
  return JOBS.find((j) => j.id === id) ?? null;
}

function countMasteredFocusHabits(state: GameState | null): number {
  const progress = state?.player.focus?.progress;
  if (!progress) return 0;
  let count = 0;
  for (const entry of Object.values(progress)) {
    if (entry && entry.bestStreak >= 12) count += 1;
  }
  return count;
}

function hasHeldJob(state: GameState | null, profile: LifetimeProfile, jobId: string): boolean {
  return state?.player.jobId === jobId || (profile.stats.jobsHeldIds ?? []).includes(jobId);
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
  {
    id: 'first_paycheck',
    title: 'Clocked In',
    description: 'Land your first legit job from the career lane.',
    category: 'first',
    icon: 'briefcase',
    goal: 1,
    perk: { kind: 'startCash', amount: 20, label: '+$20 start cash' },
    progress: (s, profile) =>
      Boolean(s?.player.jobId) || (profile.stats.jobsHeldIds?.length ?? 0) > 0 ? 1 : 0,
  },
  {
    id: 'first_wheels',
    title: 'Four Wheels',
    description: 'Own or get keys to a whip in town.',
    category: 'first',
    icon: 'car',
    goal: 1,
    perk: { kind: 'startClout', amount: 1, label: '+1 start clout' },
    progress: (s) => (s?.player.hasCar ? 1 : 0),
  },

  /* ---- CAREER & GRIND ---- */
  {
    id: 'interview_pass',
    title: 'Passed the Desk',
    description: 'Pass an interview for a Tier 2 or higher career role.',
    category: 'career',
    icon: 'briefcase',
    goal: 1,
    perk: { kind: 'startCash', amount: 30, label: '+$30 start cash' },
    progress: (s, profile) => {
      const liveTier = getActiveJobDef(s)?.tier ?? 0;
      return Math.max(profile.stats.maxJobTier ?? 0, liveTier) >= 2 ? 1 : 0;
    },
  },
  {
    id: 'tenure_6m',
    title: 'Probation Cleared',
    description: 'Stay at one job for 6 months and earn your first tenure raise.',
    category: 'career',
    icon: 'clock',
    goal: 6,
    unit: 'm',
    perk: { kind: 'startStressDelta', amount: -1, label: '-1 start stress' },
    progress: (s, profile) => Math.max(profile.stats.maxJobTenure ?? 0, s?.player.jobTenureMonths ?? 0),
  },
  {
    id: 'tenure_12m',
    title: 'One-Year Badge',
    description: 'Hit 12 months tenure at a single job (+12% raise).',
    category: 'career',
    icon: 'star',
    goal: 12,
    unit: 'm',
    perk: { kind: 'startCash', amount: 45, label: '+$45 start cash' },
    progress: (s, profile) => Math.max(profile.stats.maxJobTenure ?? 0, s?.player.jobTenureMonths ?? 0),
  },
  {
    id: 'tenure_24m',
    title: 'Company Pillar',
    description: 'Hit 24 months tenure at a single job (+20% raise).',
    category: 'career',
    icon: 'crown',
    goal: 24,
    unit: 'm',
    perk: { kind: 'startCash', amount: 65, label: '+$65 start cash' },
    progress: (s, profile) => Math.max(profile.stats.maxJobTenure ?? 0, s?.player.jobTenureMonths ?? 0),
  },
  {
    id: 'tier4_exec',
    title: 'Corner Office',
    description: 'Pass the 3-question interview for a Tier 4 executive or civic role.',
    category: 'career',
    icon: 'building',
    goal: 1,
    perk: { kind: 'startClout', amount: 2, label: '+2 start clout' },
    progress: (s, profile) => {
      const liveTier = getActiveJobDef(s)?.tier ?? 0;
      return Math.max(profile.stats.maxJobTier ?? 0, liveTier) >= 4 ? 1 : 0;
    },
  },
  {
    id: 'club_dj',
    title: 'Booth Legend',
    description: 'Work a gig as a Club DJ.',
    category: 'career',
    icon: 'disc',
    goal: 1,
    perk: { kind: 'startClout', amount: 1, label: '+1 start clout' },
    progress: (s, profile) => (hasHeldJob(s, profile, 'dj') ? 1 : 0),
  },
  {
    id: 'pro_boxer',
    title: 'Contender',
    description: 'Earn your spot as a Pro Boxer.',
    category: 'career',
    icon: 'gloves',
    goal: 1,
    perk: { kind: 'startHp', amount: 4, label: '+4 start max HP' },
    progress: (s, profile) => (hasHeldJob(s, profile, 'boxer') ? 1 : 0),
  },
  {
    id: 'head_chef',
    title: 'Yes, Chef',
    description: 'Run the pass as a Head Chef.',
    category: 'career',
    icon: 'chef',
    goal: 1,
    perk: { kind: 'foodDiscountPct', amount: 3, label: '-3% food costs' },
    progress: (s, profile) => (hasHeldJob(s, profile, 'head_chef') ? 1 : 0),
  },
  {
    id: 'degree_holder',
    title: 'Framed Diploma',
    description: 'Complete College or Law School.',
    category: 'career',
    icon: 'graduation',
    goal: 1,
    perk: { kind: 'startCash', amount: 40, label: '+$40 start cash' },
    progress: (s) => (s?.player.education === 'college' || s?.player.education === 'law' ? 1 : 0),
  },
  {
    id: 'habit_master',
    title: 'Locked In',
    description: 'Master any monthly focus habit with a 12-month streak.',
    category: 'career',
    icon: 'flame',
    goal: 1,
    perk: { kind: 'startStressDelta', amount: -1, label: '-1 start stress' },
    progress: (s, profile) => Math.max(profile.stats.masteredHabitsTotal ?? 0, countMasteredFocusHabits(s)),
  },
  {
    id: 'full_focus',
    title: 'All Four Burners',
    description: 'Fill all 4 monthly focus slots at once.',
    category: 'career',
    icon: 'mind',
    goal: 4,
    perk: { kind: 'startClout', amount: 1, label: '+1 start clout' },
    progress: (s) => (s?.player.focus?.slots ?? []).filter(Boolean).length,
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
    id: 'two_years',
    title: 'Two Winters Deep',
    description: 'Survive 24 full turns in a single run.',
    category: 'survival',
    icon: 'calendar',
    goal: 24,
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
    id: 'senior_60',
    title: 'OG Status',
    description: 'Reach age 60 and stay standing.',
    category: 'survival',
    icon: 'star',
    goal: 60,
    perk: { kind: 'startStressDelta', amount: -2, label: '-2 start stress' },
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
    id: 'gym_rat',
    title: 'Heavy Iron',
    description: 'Complete 10 gym workouts or heavy bag sessions.',
    category: 'survival',
    icon: 'dumbbell',
    goal: 10,
    perk: { kind: 'startHp', amount: 4, label: '+4 start max HP' },
    progress: (_s, profile) => profile.stats.workoutsCompleted,
  },
  {
    id: 'meal_prepper',
    title: 'Kitchen Regular',
    description: 'Eat 15 hot plates, protein shakes, or meal preps.',
    category: 'survival',
    icon: 'meal',
    goal: 15,
    perk: { kind: 'foodDiscountPct', amount: 4, label: '-4% food costs' },
    progress: (_s, profile) => profile.stats.mealsEaten,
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
  {
    id: 'repeat_offender',
    title: 'Revolving Door',
    description: 'Survive 2 separate prison stints across your career.',
    category: 'survival',
    icon: 'bars',
    goal: 2,
    perk: { kind: 'startHeatDelta', amount: -2, label: '-2 start heat' },
    progress: (_s, profile) => profile.stats.prisonStints,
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
    id: 'fifty_band',
    title: 'Fifty-Band Heavy',
    description: 'Reach $50,000 peak cash + bank in one run.',
    category: 'hustle',
    icon: 'vault',
    goal: 50000,
    unit: '$',
    perk: { kind: 'propertyDiscountPct', amount: 3, label: '-3% deed prices' },
    progress: (s, profile) => livePeakCash(s, profile),
  },
  {
    id: 'six_figures',
    title: 'Six-Figure Brick',
    description: 'Reach $100,000 peak cash + bank in one run.',
    category: 'hustle',
    icon: 'diamond',
    goal: 100000,
    unit: '$',
    perk: { kind: 'startCash', amount: 100, label: '+$100 start cash' },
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
    id: 'five_deeds',
    title: 'Monopoly Move',
    description: 'Own 5 properties at once.',
    category: 'hustle',
    icon: 'building',
    goal: 5,
    perk: { kind: 'propertyDiscountPct', amount: 3, label: '-3% deed prices' },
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
  {
    id: 'lead_hunter',
    title: 'Streets Talk',
    description: 'Complete 10 monthly city or border leads.',
    category: 'hustle',
    icon: 'compass',
    goal: 10,
    perk: { kind: 'startClout', amount: 2, label: '+2 start clout' },
    progress: (s, profile) => {
      const activeClaimed = (s?.monthlyLeads ?? []).filter((l) => l.claimed).length;
      return Math.max(profile.stats.leadsClaimed, activeClaimed);
    },
  },
  {
    id: 'racket_runner',
    title: 'Envelope Season',
    description: 'Control 2 protection rackets at once.',
    category: 'hustle',
    icon: 'cash',
    goal: 2,
    perk: { kind: 'startHeatDelta', amount: -1, label: '-1 start heat' },
    progress: (s) => (s?.rackets ?? []).length,
  },
  {
    id: 'signed_artist',
    title: 'Label Deal',
    description: 'Lock in a city-exclusive label distribution deal.',
    category: 'hustle',
    icon: 'music',
    goal: 1,
    perk: { kind: 'startClout', amount: 2, label: '+2 start clout' },
    progress: (s) => (s?.player.labelDealActive || Boolean(s?.player.musicLabel) ? 1 : 0),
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
    id: 'shot_caller',
    title: 'Shot Caller',
    description: 'Climb to the top crew rank (Rank 5).',
    category: 'crew',
    icon: 'crown',
    goal: 5,
    perk: { kind: 'startClout', amount: 3, label: '+3 start clout' },
    progress: (s) => (s?.player.gangId ? s.player.streetRankIndex : 0),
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
    id: 'ride_or_die',
    title: 'Ride or Die',
    description: 'Hit a max 100 bond with someone in town.',
    category: 'crew',
    icon: 'heart',
    goal: 100,
    perk: { kind: 'startStressDelta', amount: -2, label: '-2 start stress' },
    progress: (s, profile) => liveHighestBond(s, profile),
  },
  {
    id: 'put_a_ring',
    title: 'Locked Down',
    description: 'Tie the knot and get married.',
    category: 'crew',
    icon: 'ring',
    goal: 1,
    perk: { kind: 'startStressDelta', amount: -1, label: '-1 start stress' },
    progress: (s, profile) =>
      (profile.stats.marriagesCount ?? 0) > 0 ||
      Boolean(s?.npcs.some((n) => n.alive && (n.married || n.partnerStatus === 'married')))
        ? 1
        : 0,
  },
  {
    id: 'family_man',
    title: 'Next Generation',
    description: 'Welcome a child into your city timeline.',
    category: 'crew',
    icon: 'baby',
    goal: 1,
    perk: { kind: 'startFood', amount: 4, label: '+4 start food' },
    progress: (s, profile) =>
      (profile.stats.kidsHad ?? 0) > 0 || Boolean(s?.npcs.some((n) => n.isChild)) ? 1 : 0,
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
    id: 'heavy_name',
    title: 'Household Name',
    description: 'Reach 200 Clout across the city.',
    category: 'crew',
    icon: 'star',
    goal: 200,
    perk: { kind: 'startClout', amount: 4, label: '+4 start clout' },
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
    id: 'on_tour',
    title: 'Working the Road',
    description: 'Hold a Portable job while visiting another region.',
    category: 'legacy',
    icon: 'disc',
    goal: 1,
    perk: { kind: 'crossingDiscountPct', amount: 5, label: '-5% crossing fares' },
    progress: (s) => {
      if (!s?.settings?.enabledPlugins?.neighbor_region || !s.region) return 0;
      const job = getActiveJobDef(s);
      if (!job || (job.workMode ?? 'local') !== 'portable') return 0;
      const anchor = s.player.jobSectorKey ?? s.region.activeSectorKey;
      return s.region.activeSectorKey !== anchor ? 1 : 0;
    },
  },
  {
    id: 'captain',
    title: 'Own Vessel',
    description: 'Purchase a boat for sea crossings.',
    category: 'legacy',
    icon: 'boat',
    goal: 1,
    perk: { kind: 'crossingDiscountPct', amount: 5, label: '-5% crossing fares' },
    progress: (s) => ((s?.player.boats?.length ?? 0) > 0 ? 1 : 0),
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
    id: 'six_sectors',
    title: 'Coast to Coast',
    description: 'Set foot in 6 different map sectors.',
    category: 'legacy',
    icon: 'globe',
    goal: 6,
    perk: { kind: 'crossingDiscountPct', amount: 5, label: '-5% crossing fares' },
    progress: (s, profile) => liveVisitedSectorsCount(s, profile),
  },
  {
    id: 'all_sectors',
    title: 'Master of the Map',
    description: 'Visit all 9 sectors on the regional map.',
    category: 'legacy',
    icon: 'crown',
    goal: 9,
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
  {
    id: 'gen_five',
    title: 'Dynasty Era',
    description: 'Reach Generation 5 in a single city timeline.',
    category: 'legacy',
    icon: 'lineage',
    goal: 5,
    perk: { kind: 'startCash', amount: 100, label: '+$100 start cash' },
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
  const ps = profile.stats;
  let runsStarted = ps.runsStarted;
  let totalTurns = ps.totalTurns;
  let totalCashEarned = ps.totalCashEarned;
  let mealsEaten = ps.mealsEaten;
  let workoutsCompleted = ps.workoutsCompleted;
  let propertiesBought = ps.propertiesBought;
  let gangJoinedCount = ps.gangJoinedCount;
  let prisonStints = ps.prisonStints;
  let heirsContinued = ps.heirsContinued;
  let leadsClaimed = ps.leadsClaimed;

  if (prev) {
    if (!prev.player.hasStarted && next.player.hasStarted) {
      runsStarted += 1;
    }
    if (next.turn > prev.turn && next.player.hasStarted) {
      totalTurns += next.turn - prev.turn;
    }
    const prevFunds = (prev.player.cash ?? 0) + (prev.player.bank ?? 0);
    const nextFunds = (next.player.cash ?? 0) + (next.player.bank ?? 0);
    if (
      next.player.hasStarted &&
      prev.player.hasStarted &&
      nextFunds > prevFunds &&
      next.player.timelineGen === prev.player.timelineGen
    ) {
      totalCashEarned += nextFunds - prevFunds;
    }
    if (prev.turnActions !== next.turnActions) {
      const prevMeals =
        (prev.turnActions?.['body:quick_meal'] ?? 0) +
        (prev.turnActions?.['body:meal_prep'] ?? 0) +
        (prev.turnActions?.['body:protein'] ?? 0);
      const nextMeals =
        (next.turnActions?.['body:quick_meal'] ?? 0) +
        (next.turnActions?.['body:meal_prep'] ?? 0) +
        (next.turnActions?.['body:protein'] ?? 0);
      if (nextMeals > prevMeals) {
        mealsEaten += nextMeals - prevMeals;
      }

      const prevWorkouts =
        (prev.turnActions?.['body:train'] ?? 0) + (prev.turnActions?.['body:cardio_bag'] ?? 0);
      const nextWorkouts =
        (next.turnActions?.['body:train'] ?? 0) + (next.turnActions?.['body:cardio_bag'] ?? 0);
      if (nextWorkouts > prevWorkouts) {
        workoutsCompleted += nextWorkouts - prevWorkouts;
      }
    }

    if (next.properties.length > prev.properties.length && next.player.timelineGen === prev.player.timelineGen) {
      propertiesBought += next.properties.length - prev.properties.length;
    }

    if (!prev.player.gangId && next.player.gangId && next.player.hasStarted) {
      gangJoinedCount += 1;
    }

    if (prev.prison && !next.prison && !next.player.dead) {
      prisonStints += 1;
    }

    if (
      next.player.timelineGen > prev.player.timelineGen &&
      next.feed[0]?.id?.startsWith('f_heir')
    ) {
      heirsContinued += 1;
    }

    if (next.monthlyLeads !== prev.monthlyLeads && (next.monthlyLeads?.length ?? 0) > 0) {
      const hasClaimed = next.monthlyLeads!.some((l) => l.claimed);
      if (hasClaimed) {
        const prevClaimedIds = new Set((prev.monthlyLeads ?? []).filter((l) => l.claimed).map((l) => l.id));
        for (const l of next.monthlyLeads!) {
          if (l.claimed && !prevClaimedIds.has(l.id)) {
            leadsClaimed += 1;
          }
        }
      }
    }
  } else if (next.player.hasStarted) {
    runsStarted = Math.max(1, runsStarted);
    totalTurns = Math.max(totalTurns, Math.max(0, next.turn - 1));
  }

  const maxPeakCash = Math.max(
    ps.maxPeakCash,
    next.player.peakCash ?? 0,
    (next.player.cash ?? 0) + (next.player.bank ?? 0)
  );
  const maxPropertiesHeld = Math.max(ps.maxPropertiesHeld, next.properties.length);
  const maxGeneration = Math.max(ps.maxGeneration, next.player.timelineGen ?? 1);
  const maxClout = Math.max(ps.maxClout, next.player.clout ?? 0);
  const maxKills = Math.max(ps.maxKills, next.player.kills ?? 0);

  let highestBond = ps.highestBond;
  let marriagesCount = ps.marriagesCount ?? 0;
  let kidsHad = ps.kidsHad ?? 0;
  if (!prev || prev.npcs !== next.npcs) {
    for (const n of next.npcs) {
      if (n.alive) {
        if ((n.bond ?? 0) > highestBond) highestBond = n.bond;
        if (marriagesCount === 0 && (n.married || n.partnerStatus === 'married')) marriagesCount = 1;
      }
      if (kidsHad === 0 && n.isChild) kidsHad = 1;
    }
  }

  let visitedSectorKeys = ps.visitedSectorKeys;
  if (next.player.hasStarted && (!prev || prev.region !== next.region || !visitedSectorKeys.includes('C'))) {
    let addedVisited: string[] | null = null;
    const ensureAdd = (key: string) => {
      if (visitedSectorKeys.includes(key)) return;
      if (addedVisited?.includes(key)) return;
      if (!addedVisited) addedVisited = [...visitedSectorKeys];
      addedVisited.push(key);
    };
    ensureAdd('C');
    if (next.region) {
      ensureAdd(next.region.activeSectorKey);
      for (const [k, sec] of Object.entries(next.region.sectors)) {
        if ((sec.lastVisitedTurn ?? 0) > 0) ensureAdd(k);
      }
    }
    if (addedVisited) visitedSectorKeys = addedVisited;
  }
  const regionsVisited = Math.max(ps.regionsVisited, visitedSectorKeys.length);

  let jobsHeldIds = ps.jobsHeldIds ?? [];
  let maxJobTier = ps.maxJobTier ?? 0;
  const activeJob = getActiveJobDef(next);
  if (activeJob) {
    if (!jobsHeldIds.includes(activeJob.id)) {
      jobsHeldIds = [...jobsHeldIds, activeJob.id];
    }
    maxJobTier = Math.max(maxJobTier, activeJob.tier ?? 1);
  }
  const maxJobTenure = Math.max(ps.maxJobTenure ?? 0, next.player.jobTenureMonths ?? 0);
  const masteredHabitsTotal =
    !prev || prev.player.focus !== next.player.focus
      ? Math.max(ps.masteredHabitsTotal ?? 0, countMasteredFocusHabits(next))
      : (ps.masteredHabitsTotal ?? 0);

  const unchanged =
    runsStarted === ps.runsStarted &&
    totalTurns === ps.totalTurns &&
    totalCashEarned === ps.totalCashEarned &&
    maxPeakCash === ps.maxPeakCash &&
    mealsEaten === ps.mealsEaten &&
    workoutsCompleted === ps.workoutsCompleted &&
    propertiesBought === ps.propertiesBought &&
    maxPropertiesHeld === ps.maxPropertiesHeld &&
    regionsVisited === ps.regionsVisited &&
    visitedSectorKeys === ps.visitedSectorKeys &&
    gangJoinedCount === ps.gangJoinedCount &&
    heirsContinued === ps.heirsContinued &&
    maxGeneration === ps.maxGeneration &&
    prisonStints === ps.prisonStints &&
    maxClout === ps.maxClout &&
    maxKills === ps.maxKills &&
    highestBond === ps.highestBond &&
    leadsClaimed === ps.leadsClaimed &&
    jobsHeldIds === (ps.jobsHeldIds ?? jobsHeldIds) &&
    maxJobTier === (ps.maxJobTier ?? 0) &&
    maxJobTenure === (ps.maxJobTenure ?? 0) &&
    masteredHabitsTotal === (ps.masteredHabitsTotal ?? 0) &&
    marriagesCount === (ps.marriagesCount ?? 0) &&
    kidsHad === (ps.kidsHad ?? 0);

  if (unchanged) {
    return profile;
  }

  return {
    ...profile,
    stats: {
      ...ps,
      runsStarted,
      totalTurns,
      totalCashEarned,
      maxPeakCash,
      mealsEaten,
      workoutsCompleted,
      propertiesBought,
      maxPropertiesHeld,
      regionsVisited,
      visitedSectorKeys,
      gangJoinedCount,
      heirsContinued,
      maxGeneration,
      prisonStints,
      maxClout,
      maxKills,
      highestBond,
      leadsClaimed,
      jobsHeldIds,
      maxJobTier,
      maxJobTenure,
      masteredHabitsTotal,
      marriagesCount,
      kidsHad,
    },
  };
}

export function evaluateAchievements(
  state: GameState | null,
  profile: LifetimeProfile
): { profile: LifetimeProfile; newlyUnlocked: AchievementDefinition[] } {
  let nextUnlocked: Record<string, UnlockedAchievementRecord> | null = null;
  const newlyUnlocked: AchievementDefinition[] = [];
  let nowIso = '';

  for (const def of ACHIEVEMENT_CATALOG) {
    if (profile.unlocked[def.id]) continue;
    const isUnlocked = def.unlockedCheck
      ? def.unlockedCheck(state, profile)
      : def.progress(state, profile) >= def.goal;
    if (isUnlocked) {
      if (!nextUnlocked) {
        nextUnlocked = { ...profile.unlocked };
        nowIso = new Date().toISOString();
      }
      nextUnlocked[def.id] = {
        unlockedAt: nowIso,
        byName: state?.player.name || 'Street Legend',
        cityName: state?.city.name || 'The Block',
        year: state?.timeline_year || 2026,
      };
      newlyUnlocked.push(def);
    }
  }

  if (!nextUnlocked) {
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
