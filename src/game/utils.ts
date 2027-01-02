import { FULL_MONTHS, GENDERS, MONTH_ZODIAC_SIGNS, MONTHS } from './data';
import type { GameState, Gender } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createRng(seed: number): () => number {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function formatDate(month: number, year: number): string {
  return `${MONTHS[(month - 1) % 12]} ${year}`;
}

export function normalizeBirthMonth(month?: number): number {
  if (typeof month !== 'number' || !Number.isFinite(month)) return 1;
  const rounded = Math.round(month);
  return ((((rounded - 1) % 12) + 12) % 12) + 1;
}

export function computeAgeMonths(currentMonth: number, birthMonth: number): number {
  const cm = normalizeBirthMonth(currentMonth);
  const bm = normalizeBirthMonth(birthMonth);
  return (((cm - bm) % 12) + 12) % 12;
}

export function inferBirthMonthFromAge(currentMonth: number, ageMonths: number): number {
  const cm = normalizeBirthMonth(currentMonth);
  const am = typeof ageMonths === 'number' && Number.isFinite(ageMonths) ? Math.round(ageMonths) : 0;
  return ((((cm - 1 - am) % 12) + 12) % 12) + 1;
}

export function getBirthYear(
  currentYear: number,
  currentMonth: number,
  ageYears: number,
  birthMonth = 1
): number {
  const cm = normalizeBirthMonth(currentMonth);
  const bm = normalizeBirthMonth(birthMonth);
  return currentYear - ageYears - (cm < bm ? 1 : 0);
}

export function getZodiacSign(birthMonth?: number): { month: number; name: string; symbol: string } {
  const bm = normalizeBirthMonth(birthMonth);
  return MONTH_ZODIAC_SIGNS[bm - 1] ?? MONTH_ZODIAC_SIGNS[0];
}

export function formatBirthMonth(birthMonth?: number, full = false): string {
  const bm = normalizeBirthMonth(birthMonth);
  return full ? FULL_MONTHS[bm - 1] : MONTHS[bm - 1];
}

let uidCounter = 0;

export function uid(prefix: string): string {
  uidCounter = (uidCounter + 1) % 1000000;
  return `${prefix}_${Date.now()}_${uidCounter.toString(36)}_${Math.floor(Math.random() * 10000)}`;
}

export function pronouns(gender: Gender): { subj: string; obj: string; poss: string } {
  const g = GENDERS.find((x) => x.id === gender);
  return g ? { subj: g.subj, obj: g.obj, poss: g.poss } : { subj: 'they', obj: 'them', poss: 'their' };
}

export interface CloneGameStateOptions {
  /** Clone the tiles array (needed only when mutating tile properties). Defaults to false. */
  tiles?: boolean;
  /** Clone city metadata, districts, pois, and roads. Defaults to false. */
  city?: boolean;
  /** Deep-clone feed entries. Defaults to shallow array copy. */
  feed?: boolean;
}

/**
 * Targeted clone of GameState that isolates all mutable gameplay collections
 * while sharing the large static map structures (`tiles`, `districts`, `pois`, `roads`)
 * unless explicitly requested via options.
 */
export function cloneGameState(prev: GameState, opts: CloneGameStateOptions = {}): GameState {
  const p = prev.player;
  return {
    ...prev,
    city: {
      ...prev.city,
      activeCrisis: prev.city.activeCrisis ? { ...prev.city.activeCrisis } : prev.city.activeCrisis,
    },
    tiles: opts.tiles ? prev.tiles.map((t) => ({ ...t })) : prev.tiles,
    districts: opts.city ? prev.districts.map((d) => ({ ...d })) : prev.districts,
    pois: opts.city ? prev.pois.map((x) => ({ ...x })) : prev.pois,
    roads: opts.city ? prev.roads.map((r) => ({ ...r })) : prev.roads,
    player: {
      ...p,
      heritage: p.heritage.map((h) => ({ ...h })),
      activeInitiation: p.activeInitiation ? { ...p.activeInitiation } : null,
      body: structuredClone(p.body),
      injuries: p.injuries.map((inj) => ({ ...inj })),
      weapons: p.weapons.map((w) => ({ ...w })),
      vehicles: p.vehicles.map((v) => ({ ...v })),
      skills: p.skills ? { ...p.skills } : p.skills,
      enrolled: p.enrolled ? { ...p.enrolled } : p.enrolled,
      criminalRecord: p.criminalRecord ? [...p.criminalRecord] : p.criminalRecord,
      recentCrimes: p.recentCrimes ? { ...p.recentCrimes } : p.recentCrimes,
      conditions: p.conditions ? p.conditions.map((c) => ({ ...c })) : p.conditions,
      addiction: p.addiction ? structuredClone(p.addiction) : p.addiction,
      activeMission: p.activeMission ? { ...p.activeMission } : p.activeMission,
    },
    npcs: prev.npcs.map((n) => ({
      ...n,
      traits: [...n.traits],
      heritage: n.heritage ? n.heritage.map((h) => ({ ...h })) : n.heritage,
    })),
    gangs: prev.gangs.map((g) => ({
      ...g,
      palette: g.palette ? { ...g.palette } : g.palette,
      leaders: g.leaders ? g.leaders.map((l) => ({ ...l })) : g.leaders,
      treaties: g.treaties ? structuredClone(g.treaties) : g.treaties,
    })),
    gangPoliticsLog: prev.gangPoliticsLog ? [...prev.gangPoliticsLog] : prev.gangPoliticsLog,
    properties: prev.properties.map((pr) => ({ ...pr })),
    rackets: prev.rackets ? prev.rackets.map((rk) => ({ ...rk })) : [],
    pregnancies: prev.pregnancies ? prev.pregnancies.map((pr) => ({ ...pr })) : [],
    prison: prev.prison ? structuredClone(prev.prison) : null,
    pendingTrial: prev.pendingTrial ? structuredClone(prev.pendingTrial) : null,
    newsWire: prev.newsWire.map((nw) => ({ ...nw })),
    feed: opts.feed
      ? prev.feed.map((f) => ({ ...f, deltas: f.deltas.map((d) => ({ ...d })) }))
      : [...prev.feed],
    graveyard: prev.graveyard.map((g) => ({ ...g })),
    memorials: prev.memorials.map((m) => ({ ...m })),
    settings: {
      ...prev.settings,
      enabledPlugins: { ...prev.settings.enabledPlugins },
    },
    pendingEvent: prev.pendingEvent
      ? {
          ...prev.pendingEvent,
          choices: prev.pendingEvent.choices.map((c) => ({
            ...c,
            payload: c.payload ? { ...c.payload } : undefined,
          })),
        }
      : null,
    pendingAmbush: prev.pendingAmbush ? { ...prev.pendingAmbush } : null,
    pendingEncounter: prev.pendingEncounter ? structuredClone(prev.pendingEncounter) : null,
    eventCooldowns: { ...prev.eventCooldowns },
    turnActions: prev.turnActions ? { ...prev.turnActions } : {},
    banners: [...prev.banners],
    pendingAlerts: prev.pendingAlerts ? prev.pendingAlerts.map((a) => ({ ...a })) : [],
  };
}

export function getTurnActionCount(state: GameState, key: string): number {
  return state.turnActions?.[key] ?? 0;
}

export function canUseTurnAction(state: GameState, key: string, max = 1): boolean {
  return getTurnActionCount(state, key) < max;
}

export function recordTurnAction(state: GameState, key: string, count = 1): void {
  if (!state.turnActions) state.turnActions = {};
  state.turnActions[key] = (state.turnActions[key] ?? 0) + count;
}
