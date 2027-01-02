import { MUSIC_RELEASE_CATALOG, MUSIC_TITLE_POOL } from './data';
import { getPlayerArtistName } from './careers';
import { upgradeGrudge } from './heritage';
import { shiftPairRelation } from './gangPolitics';
import { defaultSkills } from './lifeSim';
import { getActiveSectorKey } from './region';
import type {
  FeedEntry,
  GameState,
  MilestoneBanner,
  MusicArtistBlueprint,
  MusicArtistProfile,
  MusicArtistRole,
  MusicBeefStage,
  MusicCoverPaletteId,
  MusicCoverRecipe,
  MusicDynamicLabel,
  MusicEstateRelease,
  MusicHallOfFameEntry,
  MusicHostDj,
  MusicImprintRosterMember,
  MusicImprintType,
  MusicLabelBossArchetype,
  MusicReduxBeef,
  MusicReduxReleaseMeta,
  MusicReduxState,
  MusicRelease,
  MusicReleaseFormat,
  MusicSectorSceneBias,
  MusicSubgenreStyle,
  MusicVaultTrack,
  MusicVideoLocation,
  MusicVideoShootRecord,
  MusicWhammyCategory,
  MusicWhammyCeremony,
  MusicWhammyNominee,
  MusicWhammyPlaque,
  Npc,
  ReminderItem,
  StatDelta,
} from './types';
import { canUseTurnAction, clamp, cloneGameState, pick, recordTurnAction, uid } from './utils';

export const MUSIC_REDUX_PLUGIN_ID = 'music_redux';

type FeedAddFn = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
type BannerAddFn = (banner: Omit<MilestoneBanner, 'id'>) => void;

export function isMusicReduxActive(state: GameState): boolean {
  return Boolean(state.settings?.enabledPlugins?.[MUSIC_REDUX_PLUGIN_ID] === true);
}

function makeRng(state: GameState, salt: number): () => number {
  let s = ((state.turn + 1) * 2654435761 + (state.city?.seed ?? 1337) + salt * 4099) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ============================================================================
   STATIC CATALOGS: COVER PALETTES, HOST DJS, SUBGENRE PARTS, ERAS
   ============================================================================ */

export const COVER_PALETTES: Array<{
  id: MusicCoverPaletteId;
  label: string;
  bg1: string;
  bg2: string;
  accent: string;
  ink: string;
  chrome: string;
}> = [
  { id: 'gold_chrome', label: 'Gold Chrome', bg1: '#1a1208', bg2: '#5c3b0e', accent: '#f0b84b', ink: '#fff5d6', chrome: '#e8d094' },
  { id: 'crimson_ice', label: 'Crimson Ice', bg1: '#1d0b10', bg2: '#6b1523', accent: '#e05766', ink: '#f8ecec', chrome: '#d8e4f0' },
  { id: 'emerald_cash', label: 'Emerald Cash', bg1: '#071912', bg2: '#134c33', accent: '#4fb477', ink: '#ebfff1', chrome: '#b8e8c8' },
  { id: 'purple_haze', label: 'Purple Lean', bg1: '#120a1f', bg2: '#3f2269', accent: '#a87de8', ink: '#f4eeff', chrome: '#d5c6f2' },
  { id: 'midnight_matte', label: 'Midnight Matte', bg1: '#0b0b0f', bg2: '#23232f', accent: '#d6a754', ink: '#ecebe4', chrome: '#9896a3' },
  { id: 'bone_oxide', label: 'Bone & Oxide', bg1: '#e6e0d2', bg2: '#c9bfa9', accent: '#9e2a2b', ink: '#171513', chrome: '#3b3732' },
];

export const DEFAULT_COVER_RECIPE: MusicCoverRecipe = {
  template: 'pen_and_pixel',
  palette: 'gold_chrome',
  titlePos: 'bottom',
  titleAlign: 'center',
  advisory: true,
  motif: 0,
};

export function sanitizeCoverRecipe(input?: Partial<MusicCoverRecipe> | null): MusicCoverRecipe {
  const validPalettes = new Set<MusicCoverPaletteId>(COVER_PALETTES.map((p) => p.id));
  const palette: MusicCoverPaletteId = input?.palette && validPalettes.has(input.palette) ? input.palette : 'gold_chrome';
  const template = input?.template === 'abstract' ? 'abstract' : 'pen_and_pixel';
  const titlePos = input?.titlePos === 'top' || input?.titlePos === 'center' ? input.titlePos : 'bottom';
  const titleAlign = input?.titleAlign === 'left' || input?.titleAlign === 'right' ? input.titleAlign : 'center';
  const advisory = input?.advisory !== undefined ? Boolean(input.advisory) : true;
  const motif = clamp(Math.floor(input?.motif ?? 0), 0, 3);
  return { template, palette, titlePos, titleAlign, advisory, motif };
}

export const MIXTAPE_HOST_DJS: MusicHostDj[] = [
  { id: 'dj_drama_k', name: 'DJ Tapehead', dropLine: 'TAPEHEAD CERTIFIED — REAL STREET CLASSIC', cost: 45, buzzBoost: 10, streetBonus: 4 },
  { id: 'dj_static', name: 'DJ Sirenz', dropLine: 'SOUND THE ALARM — NO CAP ZONE', cost: 75, buzzBoost: 15, streetBonus: 6 },
  { id: 'dj_hellcat', name: 'DJ Hellcat', dropLine: 'TRUNK RATTLER EXCLUSIVE', cost: 110, buzzBoost: 20, streetBonus: 8 },
  { id: 'dj_voodoo', name: 'DJ Trapstar', dropLine: 'HOSTED BY THE STREETS — 24/7 SPIN', cost: 145, buzzBoost: 24, streetBonus: 10 },
  { id: 'dj_goldie', name: 'DJ Goldie Locks', dropLine: 'PURE WAX — STRAIGHT OUT THE BASEMENT', cost: 60, buzzBoost: 12, streetBonus: 5 },
  { id: 'dj_trauma', name: 'DJ Trauma', dropLine: 'AIRHORN! LOCK YOUR DOORS!', cost: 165, buzzBoost: 28, streetBonus: 12 },
];

/** Grounded hood/regional modifiers — zero generic filler words like "dark atmospheric". */
export const SUBGENRE_MODIFIERS = [
  'Nu-',
  'Deep',
  'Dub',
  'Raw',
  'Street',
  'Gutter',
  'Down-South',
  'Eastside',
  'Westside',
  'G-',
] as const;

export const SUBGENRE_SUFFIXES = [
  'Drill',
  'Trap',
  'Bounce',
  'Crunk',
  'Crank',
  'Phonk',
  'Boom-Bap',
  'Slump',
  'Jerk',
  'Plugg',
  'G-Funk',
] as const;

const BANNED_SUBGENRE_WORDS = ['dark', 'atmospheric', 'ambient', 'ethereal', 'moody', 'cinematic', 'dreamy'];

export function isValidHoodSubgenre(name: string): boolean {
  const low = name.toLowerCase();
  if (!name.trim()) return false;
  for (const banned of BANNED_SUBGENRE_WORDS) {
    if (low.includes(banned)) return false;
  }
  return SUBGENRE_SUFFIXES.some((s) => low.includes(s.toLowerCase()));
}

function cleanCityRoot(raw: string): string {
  const stripped = raw
    .replace(/\b(city|town|heights|gardens|point|harbor|port|bay|valley|county|district|metro)\b/gi, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim();
  const firstWord = stripped.split(/\s+/)[0] || raw.split(/\s+/)[0] || 'Brickton';
  return firstWord.slice(0, 14);
}

export function generateProceduralSubgenre(
  cityOrDistrictName: string,
  rng: () => number,
  opts?: { modifier?: string; suffix?: string }
): { modifier: string; cityRoot: string; suffix: string; subgenre: string } {
  const modifier = opts?.modifier ?? pick([...SUBGENRE_MODIFIERS], rng);
  const cityRoot = cleanCityRoot(cityOrDistrictName);
  const suffix = opts?.suffix ?? pick([...SUBGENRE_SUFFIXES], rng);
  const joiner = modifier.endsWith('-') ? `${modifier}${cityRoot}` : `${modifier} ${cityRoot}`;
  const subgenre = `${joiner} ${suffix}`.replace(/\s+/g, ' ').trim();
  return { modifier, cityRoot, suffix, subgenre };
}

/* ============================================================================
   BATCH 1: ERA-AWARE PROCEDURAL NPC ARTIST, PRODUCER & DJ NAMING ALGORITHM
   ============================================================================ */

export type EraTag = '80s_90s' | 'late90s_00s' | '10s_20s';

export function getEraTag(year: number): EraTag {
  if (year < 1996) return '80s_90s';
  if (year < 2010) return 'late90s_00s';
  return '10s_20s';
}

const ERA_PREFIXES: Record<EraTag, string[]> = {
  '80s_90s': ['MC', 'Kool', 'DJ', 'Big Daddy', 'Grand', 'Lord'],
  late90s_00s: ['Lil', 'Big', 'Young', 'Yung', 'Slim', 'Fat', 'Don'],
  '10s_20s': ['Baby', 'Trap Lord', 'Yung', 'Choppa', 'Lil', 'Big'],
};

const ERA_ROOTS: Record<EraTag, string[]> = {
  '80s_90s': ['Rock', 'Breeze', 'Chill', 'Fresh', 'Dee', 'Smooth', 'Tone', 'Kev', 'Wiz'],
  late90s_00s: ['Capone', 'Mane', 'Smalls', 'Gee', 'Boi', 'Dot', 'Mack', 'Jeezy', 'Flip', 'Flex'],
  '10s_20s': ['Glizzy', 'Da Menace', 'Slime', 'Draco', 'Shiesty', 'Wick', 'Fazo', 'Bandz', 'Melo', 'Stacks'],
};

const ERA_SUFFIXES: Record<EraTag, string[]> = {
  '80s_90s': ['Rock', 'D', 'Ski', 'One', 'Fresh', 'Star'],
  late90s_00s: ['Loc', 'Mane', 'Boi', 'G', 'Dot', 'Stacks'],
  '10s_20s': ['2x', '300', '4L', 'Da Menace', 'Wick', 'Bandz'],
};

const HEAVY_RANK_PREFIXES: Record<EraTag, string[]> = {
  '80s_90s': ['Grand', 'Lord', 'Big Daddy'],
  late90s_00s: ['Don', 'Big', 'King'],
  '10s_20s': ['Trap Lord', 'Big', 'Choppa'],
};

const PRODUCER_PREFIXES = ['808', 'Drum', 'Key', 'Bass', 'Tape', 'Zay', 'Metro', 'Vinyl'];
const PRODUCER_ROOTS = ['Chop', 'Keys', 'Cook', 'Snap', 'Loop', 'Wave', 'Spin', 'Banger'];
const PRODUCER_VERBS = ['MadeIt', 'OnDaTrack', 'WentCrazy', 'DidThat', 'CookedIt'];
const DJ_HANDLES = ['Trauma', 'Hellcat', 'Static', 'Cutthroat', 'Siren', 'Reaper', 'Flex', 'Vinyl', 'Drama', 'Scratch'];

function pickBlueprint(role: MusicArtistRole, rng: () => number): MusicArtistBlueprint {
  if (role === 'producer' || role === 'dj') return 'producer_dj';
  const r = rng();
  // Exact target mix: Mononym ~20%, Prefix+Root ~30%, Real Name Flip ~15%, Moniker+Suffix ~15%, Crew Tag ~10%, Producer/DJ ~10%
  if (r < 0.2) return 'mononym';
  if (r < 0.5) return 'prefix_root';
  if (r < 0.65) return 'name_flip';
  if (r < 0.8) return 'moniker_suffix';
  if (r < 0.9) return 'crew_tag';
  return 'producer_dj';
}

export function generateArtistStageName(
  opts: {
    year: number;
    role?: MusicArtistRole;
    realName?: string;
    nickname?: string | null;
    gangTag?: string | null;
    streetRankIndex?: number;
    kills?: number;
    seed: number;
    forceBlueprint?: MusicArtistBlueprint;
  }
): { stageName: string; blueprint: MusicArtistBlueprint; eraTag: EraTag; role: MusicArtistRole } {
  const rng = makeSeededRng(opts.seed);
  const eraTag = getEraTag(opts.year);
  const role: MusicArtistRole = opts.role ?? 'rapper';
  const blueprint = opts.forceBlueprint ?? pickBlueprint(role, rng);
  const isHeavy = (opts.streetRankIndex ?? 0) >= 3 || (opts.kills ?? 0) >= 2;

  const prefixes = isHeavy ? HEAVY_RANK_PREFIXES[eraTag] : ERA_PREFIXES[eraTag];
  const roots = ERA_ROOTS[eraTag];
  const suffixes = ERA_SUFFIXES[eraTag];

  const cleanNick = (opts.nickname ?? '').trim();
  const parts = (opts.realName ?? 'Marcus Carter').trim().split(/\s+/);
  const first = parts[0] || 'Marcus';
  const last = parts[parts.length - 1] || 'Carter';
  const tag = (opts.gangTag ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4);

  let stageName = '';
  if (role === 'dj') {
    stageName = `DJ ${pick(DJ_HANDLES, rng)}`;
  } else if (role === 'producer' || blueprint === 'producer_dj') {
    const mode = rng();
    if (mode < 0.36) {
      stageName = `${pick(PRODUCER_PREFIXES, rng)} ${pick(PRODUCER_ROOTS, rng)}`;
    } else if (mode < 0.7) {
      const base = cleanNick && cleanNick.length <= 7 ? cleanNick : first.slice(0, 5);
      stageName = `BeatsBy${base.replace(/\s+/g, '')}`;
    } else {
      const base = cleanNick && cleanNick.length <= 7 ? cleanNick : first.slice(0, 5);
      stageName = `${base.replace(/\s+/g, '')}${pick(PRODUCER_VERBS, rng)}`;
    }
  } else if (blueprint === 'mononym') {
    stageName = cleanNick && cleanNick.length >= 3 && rng() < 0.55 ? cleanNick : pick(roots, rng);
  } else if (blueprint === 'prefix_root') {
    const pref = pick(prefixes, rng);
    const root = cleanNick && cleanNick.length <= 8 && rng() < 0.3 ? cleanNick : pick(roots, rng);
    stageName = `${pref} ${root}`;
  } else if (blueprint === 'name_flip') {
    if (cleanNick && rng() < 0.45) {
      stageName = cleanNick;
    } else if (rng() < 0.5) {
      stageName = `${first[0].toUpperCase()}. ${last}`;
    } else {
      stageName = `${first.slice(0, 4)}${rng() < 0.5 ? `-${pick(['Mack', 'D', 'Loc', 'G'], rng)}` : ''}`;
    }
  } else if (blueprint === 'moniker_suffix') {
    const base = cleanNick && cleanNick.length <= 8 && rng() < 0.4 ? cleanNick : pick(roots, rng);
    const suf = pick(suffixes, rng);
    stageName = `${base} ${suf}`;
  } else {
    // crew_tag
    const base = cleanNick && cleanNick.length <= 8 && rng() < 0.4 ? cleanNick : pick(roots, rng);
    stageName = `${tag || (eraTag === '80s_90s' ? 'BX' : eraTag === 'late90s_00s' ? 'OBG' : 'WS')} ${base}`;
  }

  return { stageName: stageName.replace(/\s+/g, ' ').trim().slice(0, 26), blueprint, eraTag, role };
}

/* ============================================================================
   BATCH 1: CAP RAP VS. VERIFIED STREET RAP AUTHENTICITY ENGINE
   ============================================================================ */

export interface AuthenticityReport {
  score: number; // 0..100
  label: 'Verified Street' | 'Hood Respected' | 'Borderline' | 'Cap Rap';
  isCapRap: boolean;
  reasons: string[];
}

export function computeAuthenticityReport(state: GameState, claimsStreetViolence = false): AuthenticityReport {
  const p = state.player;
  const reasons: string[] = [];
  let score = 18;

  if (p.gangId) {
    score += 22;
    reasons.push('Active crew ties');
  }
  if ((p.streetRankIndex ?? 0) > 0) {
    score += Math.min(28, (p.streetRankIndex ?? 0) * 7);
    reasons.push(`Rank tier ${p.streetRankIndex}`);
  }
  if ((p.kills ?? 0) > 0) {
    score += Math.min(30, 18 + (p.kills - 1) * 6);
    reasons.push('Confirmed bodies');
  }
  const recLen = p.criminalRecord?.length ?? 0;
  if (recLen > 0) {
    score += Math.min(18, recLen * 6);
    reasons.push(`${recLen} record mark${recLen === 1 ? '' : 's'}`);
  }
  if ((p.prisonMonths ?? 0) > 0 || state.prison) {
    score += 12;
    reasons.push('Did county time');
  }

  // Commercial sellout erodes perceived authenticity
  const sellout = state.musicRedux?.selloutLevel ?? 0;
  if (sellout > 0) {
    score -= Math.round(sellout * 0.45);
    reasons.push(`Sellout drag (-${Math.round(sellout * 0.45)})`);
  }

  // Silver Spoon authenticity twist for a famous legend's heir until they earn street stripes
  const spoon = state.musicRedux?.silverSpoonDrag ?? 0;
  if (spoon > 0 && !(p.kills > 0 || (p.streetRankIndex ?? 0) >= 3 || (p.prisonMonths ?? 0) > 0)) {
    score -= spoon;
    reasons.push(`Legacy heir (-${spoon})`);
  }

  // Claiming violence without backing drops score hard
  const backing = Boolean(p.gangId || p.kills > 0 || recLen > 0 || (p.streetRankIndex ?? 0) >= 2);
  if (claimsStreetViolence && !backing) {
    score -= 18;
    reasons.push('Violent bars w/ no record');
  }

  score = clamp(Math.round(score), 5, 100);
  const isCapRap = claimsStreetViolence ? score < 46 : score < 36;
  const label: AuthenticityReport['label'] =
    score >= 76 ? 'Verified Street' : score >= 54 ? 'Hood Respected' : score >= 38 ? 'Borderline' : 'Cap Rap';

  return { score, label, isCapRap, reasons };
}

/* ============================================================================
   DYNAMIC PROCEDURAL LABELS & BOSS ARCHETYPES (BATCH 3 DATA BUILDERS)
   ============================================================================ */

const LABEL_PREFIX_BY_ERA: Record<EraTag, string[]> = {
  '80s_90s': ['Def', 'Uptown', 'Raw Wax', 'Strict', 'Grand', 'Platinum'],
  late90s_00s: ['Cashline', 'Murder Row', 'No Limit', 'Block Heavy', 'Dipset', 'Crown'],
  '10s_20s': ['OTF', '4L', 'TrapHouse', 'Slime', 'Motion', 'Heavyweight'],
};

const LABEL_SUFFIXES = ['Records', 'Ent.', 'Music Group', 'Mafia', 'Empire', 'Syndicate'];

function buildDynamicLabelOffer(
  state: GameState,
  tier: 1 | 2 | 3,
  archetype: MusicLabelBossArchetype,
  rng: () => number,
  salt: number
): MusicDynamicLabel {
  const eraTag = getEraTag(state.timeline_year);
  const name = `${pick(LABEL_PREFIX_BY_ERA[eraTag], rng)} ${pick(LABEL_SUFFIXES, rng)}`;
  const bossNpc =
    state.npcs.find((n) => n.alive && !n.isChild && n.age >= 24 && (archetype === 'hood_mogul' ? Boolean(n.gangId) : true)) ??
    null;
  const bossGen = generateArtistStageName({
    year: state.timeline_year,
    role: 'rapper',
    realName: bossNpc?.name,
    nickname: archetype === 'hood_mogul' ? 'Big Suge' : bossNpc?.nickname,
    streetRankIndex: archetype === 'hood_mogul' ? 5 : 2,
    kills: archetype === 'hood_mogul' ? 2 : 0,
    seed: hashSeed(`${state.city.seed}_${state.turn}_${salt}_${archetype}`),
    forceBlueprint: archetype === 'hood_mogul' ? 'prefix_root' : 'name_flip',
  });

  const musicSkill = state.player.skills?.music ?? 8;
  const relCount = state.player.musicReleases?.length ?? 0;
  const isPredatory360 = archetype !== 'indie_backer' && (archetype === 'corporate_vulture' ? rng() < 0.85 : rng() < 0.72);
  const advanceTotal = Math.round(
    (tier === 1 ? 650 : tier === 2 ? 1900 : 4800) +
      musicSkill * 14 +
      relCount * 180 +
      (isPredatory360 ? 350 : 0)
  );
  const royaltyPct = isPredatory360
    ? archetype === 'corporate_vulture'
      ? 14 + tier * 3
      : 18 + tier * 3
    : 34 + tier * 5;
  const promoBoostPct = archetype === 'corporate_vulture' ? 40 + tier * 16 : archetype === 'hood_mogul' ? 32 + tier * 14 : 24 + tier * 12;
  const releasesRequired = isPredatory360 ? tier + 2 : tier + 1;
  const monthsDuration = isPredatory360 ? 14 + tier * 4 : 10 + tier * 3;
  const buyoutCost = Math.round(advanceTotal * (isPredatory360 ? 1.35 : 0.8) + 250);
  const shakedownRiskPct = archetype === 'hood_mogul' ? (isPredatory360 ? 38 : 22) : archetype === 'corporate_vulture' ? 12 : 4;

  return {
    id: `dlbl_${state.turn}_${salt}_${Math.floor(rng() * 9999)}`,
    name,
    bossName: archetype === 'corporate_vulture' ? bossNpc?.name ?? 'Victor Vance' : bossGen.stageName,
    bossNpcId: bossNpc?.id ?? null,
    archetype,
    tier,
    isPredatory360,
    advanceTotal,
    advanceRemaining: advanceTotal,
    royaltyPct,
    promoBoostPct,
    releasesRequired,
    releasesDelivered: 0,
    buyoutCost,
    shakedownRiskPct,
    monthsDuration,
    eraTag,
  };
}

export function refreshDynamicLabelOffers(state: GameState, rng?: () => number): MusicDynamicLabel[] {
  const rx = ensureMusicReduxState(state);
  const localRng = rng ?? makeRng(state, 991);
  const offers: MusicDynamicLabel[] = [
    buildDynamicLabelOffer(state, 1, 'indie_backer', localRng, 1),
    buildDynamicLabelOffer(state, 2, 'hood_mogul', localRng, 2),
    buildDynamicLabelOffer(state, 3, 'corporate_vulture', localRng, 3),
  ];
  rx.dynamicLabelOffers = offers;
  rx.lastLabelOfferTurn = state.turn;
  return offers;
}

/* ============================================================================
   CORE LIFECYCLE: NAMESPACED INIT, HIBERNATE (OFF) & IDEMPOTENT WAKE (ON)
   ============================================================================ */

export function ensureMusicReduxState(state: GameState): MusicReduxState {
  if (!state.musicRedux || state.musicRedux.version !== 1) {
    const activeSector = getActiveSectorKey(state);
    const seedRng = makeSeededRng(hashSeed(`${state.city.seed}_${state.city.name}_mredux`));
    const baseScene = generateProceduralSubgenre(state.city.name, seedRng);
    const sectorBiases: Record<string, MusicSectorSceneBias> = {
      [activeSector]: {
        sectorKey: activeSector,
        ...baseScene,
        colonizationPct: 0,
        colonizedBySubgenre: null,
        lastShiftTurn: state.turn,
      },
    };
    for (const d of (state.districts ?? []).slice(0, 6)) {
      const k = `dist:${d.id}`;
      const dScene = generateProceduralSubgenre(d.name, seedRng);
      sectorBiases[k] = {
        sectorKey: k,
        ...dScene,
        colonizationPct: 0,
        colonizedBySubgenre: null,
        lastShiftTurn: state.turn,
      };
    }

    state.musicRedux = {
      version: 1,
      active: isMusicReduxActive(state),
      initializedTurn: state.turn,
      lastActiveTurn: state.turn,
      lastReconciledTurn: state.turn,
      sectorBiases,
      artistProfiles: [],
      vault: [],
      releaseMeta: {},
      dynamicLabelOffers: [],
      activeDynamicLabel: null,
      playerImprint: null,
      beefs: [],
      selloutLevel: 0,
      rootsCleansedCount: 0,
      daInvestigationMeter: 0,
      daRaidsCount: 0,
      daIndictmentsCount: 0,
      daLyricsEvidenceLog: [],
      whammyPlaques: [],
      appliedPlaqueIds: [],
      pendingWhammyCeremony: null,
      lastWhammyYear: 0,
      totalVideoShoots: 0,
      lastVideoResult: null,
      lastReleaseCoverDraft: { ...DEFAULT_COVER_RECIPE },
      lastLabelOfferTurn: -99,
      estateCatalog: [],
      silverSpoonDrag: 0,
      hallOfFame: [],
      lastLegacyHandoffNote: null,
    };
  }

  // Repair partial/older saved Redux structures lazily without overwriting existing data
  const rx = state.musicRedux;
  if (!rx.sectorBiases || typeof rx.sectorBiases !== 'object') rx.sectorBiases = {};
  if (!Array.isArray(rx.artistProfiles)) rx.artistProfiles = [];
  if (!Array.isArray(rx.vault)) rx.vault = [];
  if (!rx.releaseMeta || typeof rx.releaseMeta !== 'object') rx.releaseMeta = {};
  if (!Array.isArray(rx.dynamicLabelOffers)) rx.dynamicLabelOffers = [];
  if (!Array.isArray(rx.beefs)) rx.beefs = [];
  if (!Array.isArray(rx.daLyricsEvidenceLog)) rx.daLyricsEvidenceLog = [];
  if (!Array.isArray(rx.whammyPlaques)) rx.whammyPlaques = [];
  if (!Array.isArray(rx.appliedPlaqueIds)) rx.appliedPlaqueIds = [];
  if (!Array.isArray(rx.estateCatalog)) rx.estateCatalog = [];
  if (!Array.isArray(rx.hallOfFame)) rx.hallOfFame = [];
  if (typeof rx.silverSpoonDrag !== 'number' || !Number.isFinite(rx.silverSpoonDrag)) rx.silverSpoonDrag = 0;
  if (typeof rx.selloutLevel !== 'number' || !Number.isFinite(rx.selloutLevel)) rx.selloutLevel = 0;
  if (typeof rx.daInvestigationMeter !== 'number' || !Number.isFinite(rx.daInvestigationMeter)) rx.daInvestigationMeter = 0;
  if (typeof rx.lastWhammyYear !== 'number') rx.lastWhammyYear = 0;
  if (typeof rx.totalVideoShoots !== 'number') rx.totalVideoShoots = 0;
  if (typeof rx.lastLegacyHandoffNote !== 'string') rx.lastLegacyHandoffNote = null;
  rx.lastReleaseCoverDraft = sanitizeCoverRecipe(rx.lastReleaseCoverDraft);

  return rx;
}

/** Ensures every living eligible adult NPC who belongs to the music scene has a persistent era-aware artist profile. */
export function syncArtistProfiles(state: GameState): void {
  const rx = ensureMusicReduxState(state);
  const byNpcId = new Map<string, MusicArtistProfile>();
  for (const ap of rx.artistProfiles) {
    if (ap.npcId) byNpcId.set(ap.npcId, ap);
  }

  const npcMap = new Map(state.npcs.map((n) => [n.id, n]));
  // Update alive flag on existing profiles without ever re-rolling their stageName
  for (const ap of rx.artistProfiles) {
    if (ap.npcId) {
      const npc = npcMap.get(ap.npcId);
      ap.alive = Boolean(npc && npc.alive);
    }
  }

  const sectorKey = getActiveSectorKey(state);
  const sectorBias = getActiveSectorBias(state);
  const eligible = state.npcs.filter(
    (n) =>
      n.alive &&
      !n.isChild &&
      n.age >= 16 &&
      (n.group === 'homie' || n.group === 'rival' || n.group === 'crew' || Boolean(n.gangId))
  );

  // Seed up to 12 persistent NPC rappers/producers/DJs without duplicating existing ones
  let added = 0;
  for (const npc of eligible) {
    if (byNpcId.has(npc.id)) continue;
    if (rx.artistProfiles.filter((a) => a.npcId !== null && a.alive).length >= 12 && added >= 0) break;
    const gang = npc.gangId ? state.gangs.find((g) => g.id === npc.gangId) : null;
    const seed = hashSeed(`${state.city.seed}_${npc.id}_artist`);
    const roleRng = makeSeededRng(seed + 7);
    const roleRoll = roleRng();
    const role: MusicArtistRole = roleRoll < 0.72 ? 'rapper' : roleRoll < 0.88 ? 'producer' : 'dj';
    const generated = generateArtistStageName({
      year: state.timeline_year,
      role,
      realName: npc.name,
      nickname: npc.nickname,
      gangTag: gang?.tag ?? null,
      streetRankIndex: npc.group === 'rival' ? 2 : 1,
      kills: npc.grudge === 'blood' ? 2 : 0,
      seed,
    });
    const profile: MusicArtistProfile = {
      id: `ap_${npc.id}`,
      npcId: npc.id,
      stageName: generated.stageName,
      role,
      blueprint: generated.blueprint,
      eraTag: generated.eraTag,
      homeSectorKey: npc.sectorKey ?? sectorKey,
      subgenre: sectorBias.subgenre,
      clout: clamp(Math.round(18 + roleRng() * 55), 10, 95),
      alive: true,
    };
    rx.artistProfiles.push(profile);
    byNpcId.set(npc.id, profile);
    added += 1;
  }
}

/**
 * STRICT NON-DESTRUCTIVE HIBERNATE (ON -> OFF).
 * Preserves all saved Redux progress while cleanly pausing ticks, clearing Redux-only transient events/modals,
 * and leaving baseline music fields untouched.
 */
export function hibernateMusicRedux(state: GameState): GameState {
  if (state.musicRedux) {
    state.musicRedux.active = false;
    state.musicRedux.pendingWhammyCeremony = null;
    state.musicRedux.lastVideoResult = null;
  }
  if (state.pendingEvent?.templateId?.startsWith('evt_mredux_')) {
    state.pendingEvent = null;
  }
  return state;
}

/**
 * STRICT IDEMPOTENT WAKE & RECONCILE (OFF -> ON, or repeated ON -> OFF -> ON -> OFF).
 * Never duplicates artists, labels, imprints, covers, plaques, or bonuses; reconciles dead NPCs & new sectors cleanly.
 */
export function wakeAndReconcileMusicRedux(state: GameState): GameState {
  const rx = ensureMusicReduxState(state);
  rx.active = true;
  rx.lastReconciledTurn = state.turn;
  // Advance lastActiveTurn so time spent hibernated NEVER fires a backlog burst on wake
  rx.lastActiveTurn = state.turn;

  // 1) Reconcile active sector & districts without overwriting existing colonized biases
  const activeSector = getActiveSectorKey(state);
  if (!rx.sectorBiases[activeSector]) {
    const srng = makeSeededRng(hashSeed(`${state.city.seed}_${activeSector}_bias`));
    rx.sectorBiases[activeSector] = {
      sectorKey: activeSector,
      ...generateProceduralSubgenre(state.city.name, srng),
      colonizationPct: 0,
      colonizedBySubgenre: null,
      lastShiftTurn: state.turn,
    };
  }
  for (const d of (state.districts ?? []).slice(0, 6)) {
    const k = `dist:${d.id}`;
    if (!rx.sectorBiases[k]) {
      const srng = makeSeededRng(hashSeed(`${state.city.seed}_${k}_bias`));
      rx.sectorBiases[k] = {
        sectorKey: k,
        ...generateProceduralSubgenre(d.name, srng),
        colonizationPct: 0,
        colonizedBySubgenre: null,
        lastShiftTurn: state.turn,
      };
    }
  }

  // 2) Sync NPC artist profiles without re-rolling existing names
  syncArtistProfiles(state);

  // 3) Reconcile dead/deleted NPCs in player imprint roster
  const npcMap = new Map(state.npcs.map((n) => [n.id, n]));
  if (rx.playerImprint) {
    if (rx.playerImprint.type === 'gang_imprint' && rx.playerImprint.linkedGangId) {
      const g = state.gangs.find((x) => x.id === rx.playerImprint!.linkedGangId && x.isActive);
      if (!g) {
        rx.playerImprint.linkedGangId = null;
      }
    }
    for (const m of rx.playerImprint.roster) {
      if (!m.npcId) continue;
      const npc = npcMap.get(m.npcId);
      if (!npc || !npc.alive) {
        m.status = 'fallen';
      } else if (m.status === 'fallen' && npc.alive) {
        m.status = 'active';
      }
    }
  }

  // 4) Reconcile active dynamic label boss NPC reference safely
  if (rx.activeDynamicLabel?.bossNpcId) {
    const bNpc = npcMap.get(rx.activeDynamicLabel.bossNpcId);
    if (!bNpc || !bNpc.alive) {
      rx.activeDynamicLabel.bossNpcId = null;
    }
  }

  // 5) Reconcile beefs referencing dead NPCs
  for (const b of rx.beefs) {
    if (b.resolved || !b.targetNpcId) continue;
    const tNpc = npcMap.get(b.targetNpcId);
    if (!tNpc || !tNpc.alive) {
      b.resolved = true;
    }
  }

  // 6) Refresh dynamic offers only if empty
  if (rx.dynamicLabelOffers.length === 0) {
    refreshDynamicLabelOffers(state);
  }

  // 7) Idempotent plaque bonus sync (NEVER double-grants on repeated toggles)
  const applied = new Set(rx.appliedPlaqueIds);
  for (const plaque of rx.whammyPlaques) {
    if (!plaque.isPlayerWinner) continue;
    if (applied.has(plaque.id)) continue;
    state.player.clout += plaque.cloutBonus;
    applied.add(plaque.id);
  }
  rx.appliedPlaqueIds = Array.from(applied);

  return state;
}

function buildHallOfFameEntry(
  state: GameState,
  rx: MusicReduxState,
  prevPlayer: GameState['player'],
  prevArtistName: string,
  prevGen: number
): MusicHallOfFameEntry | null {
  const prevReleases = prevPlayer.musicReleases ?? [];
  const totalEarned = prevReleases.reduce((sum, r) => sum + Math.max(0, r.totalEarned || 0), 0);
  const plaquesCount = rx.whammyPlaques.filter((pl) => pl.isPlayerWinner && (pl.generation ?? prevGen) === prevGen).length;
  const hasFootprint = prevReleases.length > 0 || plaquesCount > 0 || Boolean(rx.playerImprint);
  if (!hasFootprint) return null;

  const sorted = [...prevReleases].sort((a, b) => (b.totalEarned || 0) - (a.totalEarned || 0));
  const topRel = sorted[0] ?? null;
  const topMeta = topRel ? rx.releaseMeta[topRel.id] : null;
  return {
    id: uid('hof'),
    artistName: prevArtistName || prevPlayer.name,
    generation: prevGen,
    year: state.timeline_year,
    plaquesCount,
    imprintName: rx.playerImprint?.name ?? null,
    signatureSubgenre: topMeta?.subgenre ?? null,
    totalEarned,
    topReleaseTitle: topRel?.title ?? null,
  };
}

function recordHallOfFame(rx: MusicReduxState, entry: MusicHallOfFameEntry | null): void {
  if (!entry) return;
  if (!Array.isArray(rx.hallOfFame)) rx.hallOfFame = [];
  const dup = rx.hallOfFame.some(
    (h) => h.generation === entry.generation && h.artistName.toLowerCase() === entry.artistName.toLowerCase()
  );
  if (dup) return;
  rx.hallOfFame.unshift(entry);
  rx.hallOfFame = rx.hallOfFame.slice(0, 12);
}

/**
 * Heir transition: transfers player imprint CEO seat, moves top/active releases into estateCatalog
 * (posthumous 1.5x streaming bump -> 50% monthly estate payout), marks parent Vault cuts as posthumous,
 * tags parent plaques with generation/isLegacyPlaque, records Hall of Fame, cools active blood/label feuds
 * into generational grudges, and applies silverSpoonDrag until the heir earns real street stripes.
 */
export function archiveMusicReduxOnHeir(
  state: GameState,
  prevPlayer: GameState['player'],
  prevArtistName: string,
  prevGen: number
): void {
  if (!state.musicRedux) return;
  const rx = ensureMusicReduxState(state);
  const artistLabel = prevArtistName || prevPlayer.nickname || prevPlayer.name;
  const npcMap = new Map(state.npcs.map((n) => [n.id, n]));

  // 1) Archive parent into city Hall of Fame
  const hofEntry = buildHallOfFameEntry(state, rx, prevPlayer, artistLabel, prevGen);
  recordHallOfFame(rx, hofEntry);

  // 2) Move active / top releases into estateCatalog with 1.5x posthumous bump (50% monthly estate cut)
  const prevReleases = prevPlayer.musicReleases ?? [];
  const eligible = [...prevReleases]
    .sort((a, b) => (b.monthsLeft > 0 ? 1 : 0) - (a.monthsLeft > 0 ? 1 : 0) || (b.totalEarned || 0) - (a.totalEarned || 0))
    .slice(0, 6);
  const nextEstate: MusicEstateRelease[] = Array.isArray(rx.estateCatalog) ? [...rx.estateCatalog] : [];
  let movedCount = 0;
  for (const rel of eligible) {
    if (nextEstate.some((e) => e.id === rel.id)) continue;
    const meta = rx.releaseMeta[rel.id];
    const baseEstateMonthly = Math.max(15, Math.round(rel.monthlyBase * 1.5 * 0.5));
    const monthsLeft = Math.max(rel.monthsLeft > 0 ? rel.monthsLeft + 6 : 8, 6);
    nextEstate.unshift({
      id: rel.id,
      title: rel.title,
      artistName: rel.artistName || artistLabel,
      format: rel.format,
      subgenre: meta?.subgenre ?? getActiveSectorBias(state).subgenre,
      coverRecipe: sanitizeCoverRecipe(meta?.coverRecipe ?? DEFAULT_COVER_RECIPE),
      quality: rel.quality,
      monthsLeft,
      monthlyEstateRoyalty: baseEstateMonthly,
      totalEstateEarned: 0,
      originGen: prevGen,
      posthumousBumpApplied: true,
    });
    movedCount += 1;
  }
  rx.estateCatalog = nextEstate.slice(0, 12);

  // 3) Tag parent's unreleased Vault cuts as posthumous for "From the Vault" LP drops
  let posthumousCuts = 0;
  rx.vault = rx.vault.map((cut) => {
    if (cut.isPosthumous) return cut;
    posthumousCuts += 1;
    return {
      ...cut,
      isPosthumous: true,
      originArtistName: cut.originArtistName || artistLabel,
      originGen: cut.originGen ?? prevGen,
    };
  });

  // 4) Tag existing plaques as Legacy Gen plaques (no double clout grant because appliedPlaqueIds stays intact)
  rx.whammyPlaques = rx.whammyPlaques.map((pl) => ({
    ...pl,
    generation: pl.generation ?? prevGen,
    isLegacyPlaque: true,
  }));

  // 5) Keep player imprint alive under heir CEO, pruning fallen NPC roster refs safely
  if (rx.playerImprint) {
    rx.playerImprint.roster = rx.playerImprint.roster.filter((m) => {
      if (!m.npcId) return true;
      const npc = npcMap.get(m.npcId);
      return Boolean(npc && npc.alive);
    });
  }

  // 6) Cool active blood feuds / label wars into generational grudges; resolve minor beefs
  rx.beefs = rx.beefs
    .filter((b) => !b.resolved && (b.stage === 'blood_feud' || b.stage === 'label_war'))
    .map((b) => {
      const aliveTarget = b.targetNpcId ? Boolean(npcMap.get(b.targetNpcId)?.alive) : true;
      return {
        ...b,
        stage: 'diss_track' as MusicBeefStage,
        intensity: 2,
        resolved: !aliveTarget,
        lastEscalatedTurn: state.turn,
      };
    });

  // 7) Silver Spoon authenticity drag for a famous legend's heir until they earn street stripes
  const wasLegend =
    hofEntry !== null &&
    (hofEntry.plaquesCount > 0 || hofEntry.totalEarned >= 800 || Boolean(rx.playerImprint) || movedCount >= 2);
  rx.silverSpoonDrag = wasLegend ? 18 : 0;

  // 8) Reset personal runtime trackers for the new generation
  rx.releaseMeta = {};
  rx.activeDynamicLabel = null;
  rx.selloutLevel = 0;
  rx.rootsCleansedCount = 0;
  rx.daInvestigationMeter = 0;
  rx.daRaidsCount = 0;
  rx.daIndictmentsCount = 0;
  rx.daLyricsEvidenceLog = [];
  rx.pendingWhammyCeremony = null;
  rx.lastVideoResult = null;
  rx.totalVideoShoots = 0;
  rx.lastActiveTurn = state.turn;

  const notes: string[] = [];
  if (rx.playerImprint) notes.push(`Inherited ${rx.playerImprint.name}`);
  if (movedCount > 0) notes.push(`${movedCount} estate release${movedCount === 1 ? '' : 's'} (1.5x bump)`);
  if (posthumousCuts > 0) notes.push(`${posthumousCuts} vault cut${posthumousCuts === 1 ? '' : 's'}`);
  if (wasLegend) notes.push('Silver Spoon -18 auth');
  rx.lastLegacyHandoffNote = notes.length > 0 ? `${artistLabel}'s legacy passed down: ${notes.join(' · ')}.` : null;
}

/**
 * Unrelated new stranger transition: does NOT inherit imprint, estate catalog, vault cuts, or plaques.
 * Keeps sectorBiases and artistProfiles as living city history and records the fallen legend in Hall of Fame.
 */
export function archiveMusicReduxOnNewStranger(
  state: GameState,
  prevPlayer: GameState['player'],
  prevArtistName: string,
  prevGen: number
): void {
  if (!state.musicRedux) return;
  const rx = ensureMusicReduxState(state);
  const artistLabel = prevArtistName || prevPlayer.nickname || prevPlayer.name;

  recordHallOfFame(rx, buildHallOfFameEntry(state, rx, prevPlayer, artistLabel, prevGen));

  rx.playerImprint = null;
  rx.estateCatalog = [];
  rx.vault = [];
  rx.whammyPlaques = [];
  rx.appliedPlaqueIds = [];
  rx.releaseMeta = {};
  rx.beefs = [];
  rx.activeDynamicLabel = null;
  rx.dynamicLabelOffers = [];
  rx.silverSpoonDrag = 0;
  rx.selloutLevel = 0;
  rx.rootsCleansedCount = 0;
  rx.daInvestigationMeter = 0;
  rx.daRaidsCount = 0;
  rx.daIndictmentsCount = 0;
  rx.daLyricsEvidenceLog = [];
  rx.pendingWhammyCeremony = null;
  rx.lastVideoResult = null;
  rx.totalVideoShoots = 0;
  rx.lastLegacyHandoffNote = null;
  rx.lastActiveTurn = state.turn;
}

export function resetMusicReduxForNewHeir(state: GameState): void {
  archiveMusicReduxOnHeir(
    state,
    state.player,
    state.player.artistName || state.player.nickname || state.player.name,
    Math.max(1, state.player.timelineGen - 1)
  );
}

/** Drops a posthumous "From the Vault" LP consuming 2-3 inherited posthumous Vault cuts. */
export function dropPosthumousAlbum(
  prev: GameState
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const rx0 = ensureMusicReduxState(prev);
  const postCuts0 = rx0.vault.filter((c) => c.isPosthumous);
  if (postCuts0.length < 2) {
    return { ok: false, msg: 'Need at least 2 posthumous Vault cuts to compile a Vault LP.', state: prev };
  }
  const cost = 220;
  if (prev.player.cash + prev.player.bank < cost) {
    return { ok: false, msg: `Need $${cost} to master a Posthumous Vault LP.`, state: prev };
  }
  if (prev.prison) {
    return { ok: false, msg: 'Cannot clear estate masters from behind bars.', state: prev };
  }

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const fromCash = Math.min(Math.max(0, next.player.cash), cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;

  const takeIds = new Set(rx.vault.filter((c) => c.isPosthumous).slice(0, 3).map((c) => c.id));
  const used = rx.vault.filter((c) => takeIds.has(c.id));
  rx.vault = rx.vault.filter((c) => !takeIds.has(c.id));

  const originArtist = used[0]?.originArtistName || 'The Legend';
  const originGen = used[0]?.originGen ?? Math.max(1, next.player.timelineGen - 1);
  const avgQual = clamp(Math.round(used.reduce((s, c) => s + c.quality, 0) / used.length + 12), 55, 99);
  const subgenre = used[0]?.subgenre || getActiveSectorBias(next).subgenre;
  const title = `${originArtist}: From the Vault`;
  const monthlyEstateRoyalty = Math.round(185 * (0.75 + avgQual / 100) * (1 + Math.min(0.6, next.player.clout * 0.002)));

  if (!Array.isArray(rx.estateCatalog)) rx.estateCatalog = [];
  rx.estateCatalog.unshift({
    id: uid('est'),
    title,
    artistName: originArtist,
    format: 'album',
    subgenre,
    coverRecipe: { ...DEFAULT_COVER_RECIPE, palette: 'gold_chrome', template: 'pen_and_pixel', advisory: true },
    quality: avgQual,
    monthsLeft: 14,
    monthlyEstateRoyalty,
    totalEstateEarned: 0,
    originGen,
    posthumousBumpApplied: true,
  });
  rx.estateCatalog = rx.estateCatalog.slice(0, 12);

  next.player.clout += 18;
  if (rx.playerImprint) {
    rx.playerImprint.reputation = clamp(rx.playerImprint.reputation + 10, 0, 100);
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: rx.playerImprint?.name || 'Estate Masters Vault',
    title: `Posthumous LP Released: "${title}"`,
    body: `Compiled ${used.length} unreleased cut${used.length === 1 ? '' : 's'} left behind by ${originArtist} (Gen ${originGen}). Paying ~$${monthlyEstateRoyalty}/mo to the estate for 14 months.`,
    deltas: [{ label: '+18 clout', tone: 'pos' }],
  });

  return {
    ok: true,
    msg: `Dropped "${title}" (+18 clout, ~$${monthlyEstateRoyalty}/mo estate checks)`,
    state: next,
  };
}

export function getActiveSectorBias(state: GameState): MusicSectorSceneBias {
  const rx = ensureMusicReduxState(state);
  const key = getActiveSectorKey(state);
  if (!rx.sectorBiases[key]) {
    const srng = makeSeededRng(hashSeed(`${state.city.seed}_${key}_bias`));
    rx.sectorBiases[key] = {
      sectorKey: key,
      ...generateProceduralSubgenre(state.city.name, srng),
      colonizationPct: 0,
      colonizedBySubgenre: null,
      lastShiftTurn: state.turn,
    };
  }
  return rx.sectorBiases[key];
}

export function getReleaseMeta(state: GameState, releaseId: string): MusicReduxReleaseMeta | null {
  return state.musicRedux?.releaseMeta?.[releaseId] ?? null;
}

/* ============================================================================
   BATCH 2: RELEASE STUDIO, STYLE PIVOTS, VAULT / DELUXE & VIDEO SHOOTS
   ============================================================================ */

export interface RecordMusicReduxOpts {
  format: MusicReleaseFormat;
  customTitle?: string;
  withFeature?: boolean;
  dissTargetGangId?: string | null;
  dissArtistName?: string | null;
  style?: MusicSubgenreStyle;
  subgenre?: string;
  hostDjId?: string | null;
  violentLyrics?: boolean;
  coverRecipe?: MusicCoverRecipe;
}

export function recordMusicReduxRelease(
  prev: GameState,
  opts: RecordMusicReduxOpts
): { ok: boolean; msg: string; state: GameState; releaseId?: string } {
  if (!isMusicReduxActive(prev)) {
    return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  }
  if (prev.prison) return { ok: false, msg: 'Cannot hit the studio from County.', state: prev };
  if (!canUseTurnAction(prev, 'music:release', 1)) {
    return { ok: false, msg: 'Already dropped a project this month.', state: prev };
  }

  const spec = MUSIC_RELEASE_CATALOG[opts.format];
  const dj = opts.hostDjId ? MIXTAPE_HOST_DJS.find((d) => d.id === opts.hostDjId) ?? null : null;
  const featureCost = opts.withFeature ? 110 : 0;
  const totalCost = spec.cost + featureCost + (dj ? dj.cost : 0);
  const p0 = prev.player;
  if (Math.max(0, p0.cash) + Math.max(0, p0.bank) < totalCost) {
    return { ok: false, msg: `Need $${totalCost} to book studio time.`, state: prev };
  }

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  syncArtistProfiles(next);
  recordTurnAction(next, 'music:release');

  const p = next.player;
  const rng = makeRng(next, 617);
  if (!Array.isArray(p.musicReleases)) p.musicReleases = [];
  if (!Array.isArray(p.musicBeefs)) p.musicBeefs = [];
  if (!p.skills) p.skills = defaultSkills();

  const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), totalCost));
  p.cash -= fromCash;
  p.bank -= totalCost - fromCash;

  const style: MusicSubgenreStyle = opts.style ?? 'street';
  const sectorBias = getActiveSectorBias(next);
  const activeSubgenre =
    opts.subgenre && isValidHoodSubgenre(opts.subgenre) ? opts.subgenre.trim() : sectorBias.subgenre;
  const violentLyrics = Boolean(opts.violentLyrics || opts.dissTargetGangId || opts.dissArtistName);
  const auth = computeAuthenticityReport(next, violentLyrics);

  // Scene match check (native subgenre vs outsider experimentation)
  const isNativeMatch =
    activeSubgenre.toLowerCase() === sectorBias.subgenre.toLowerCase() ||
    (sectorBias.colonizedBySubgenre &&
      activeSubgenre.toLowerCase() === sectorBias.colonizedBySubgenre.toLowerCase());
  const sceneMatchBonus = isNativeMatch ? 14 : style === 'melodic_pop' ? 10 : -8;

  // Pivot / Experimentation effects
  let selloutDelta = 0;
  let rootsNote = '';
  if (style === 'melodic_pop') {
    selloutDelta = opts.format === 'album' ? 30 : 22;
    rx.selloutLevel = clamp(rx.selloutLevel + selloutDelta, 0, 100);
    p.clout = Math.max(0, p.clout - (opts.format === 'album' ? 4 : 2));
  } else if (style === 'raw_roots') {
    if (rx.selloutLevel > 0) {
      const drop = Math.min(rx.selloutLevel, 35);
      rx.selloutLevel -= drop;
      rx.rootsCleansedCount += 1;
      rootsNote = ` Cleansed ${drop} sellout drag.`;
    }
    p.clout += 4;
  }

  // Pick NPC producer credit
  const producerPool = rx.artistProfiles.filter((a) => a.alive && a.role === 'producer');
  const producerName =
    producerPool.length > 0
      ? pick(producerPool, rng).stageName
      : generateArtistStageName({
          year: next.timeline_year,
          role: 'producer',
          seed: hashSeed(`${next.city.seed}_${next.turn}_prod`),
        }).stageName;

  // Pick NPC rapper feature
  const rapperPool = rx.artistProfiles.filter((a) => a.alive && a.role === 'rapper');
  const featuredName = opts.withFeature
    ? rapperPool.length > 0
      ? pick(rapperPool, rng).stageName
      : generateArtistStageName({
          year: next.timeline_year,
          role: 'rapper',
          seed: hashSeed(`${next.city.seed}_${next.turn}_feat`),
        }).stageName
    : undefined;

  const musicSkill = p.skills.music ?? 8;
  const studioBoom = next.city.activeModifier === 'studio_boom' ? 10 : 0;
  const quality = clamp(
    Math.round(
      28 +
        musicSkill * 0.52 +
        (p.jobId === 'producer' ? 12 : 0) +
        (opts.withFeature ? 14 : 0) +
        (dj ? 5 : 0) +
        studioBoom +
        (rng() - 0.35) * 20
    ),
    20,
    99
  );

  const cleanedTitle = (opts.customTitle ?? '').trim();
  const usedTitles = new Set((p.musicReleases ?? []).map((r) => r.title.toLowerCase()));
  const fallbackTitle =
    MUSIC_TITLE_POOL.find((t) => !usedTitles.has(t.toLowerCase())) ??
    `${pick(MUSIC_TITLE_POOL, rng)} Vol. ${(p.musicReleases?.length ?? 0) + 1}`;
  const title = cleanedTitle.length >= 2 ? cleanedTitle.slice(0, 32) : fallbackTitle;

  // Diss & staged beef creation
  let dissTargetId: string | undefined;
  let dissTargetName: string | undefined;
  let dissBuzz = 0;
  let dissClout = 0;
  let dissHeat = 0;
  if (opts.dissTargetGangId) {
    const targetGang = next.gangs.find((g) => g.id === opts.dissTargetGangId && g.isActive);
    if (targetGang && targetGang.id !== p.gangId) {
      dissTargetId = targetGang.id;
      dissTargetName = targetGang.name;
      dissBuzz = 22;
      dissClout = 9;
      dissHeat = 10;
      targetGang.relation = clamp(targetGang.relation - 16, -100, 100);
      const pGang = p.gangId ? next.gangs.find((g) => g.id === p.gangId) : null;
      if (pGang) {
        shiftPairRelation(pGang, targetGang, -18, next.turn, { escalate: true, reason: `Diss: "${title}"` });
      }
      upsertReduxBeef(rx, `${targetGang.tag} Camp`, null, targetGang.id, next.turn, 'diss_track');
    }
  } else if (opts.dissArtistName?.trim()) {
    const rawTarget = opts.dissArtistName.trim();
    dissTargetId = rawTarget.toLowerCase().replace(/\s+/g, '_');
    dissTargetName = rawTarget;
    dissBuzz = 18;
    dissClout = 7;
    dissHeat = 5;
    const matchAp = rx.artistProfiles.find((a) => a.stageName.toLowerCase() === rawTarget.toLowerCase());
    upsertReduxBeef(rx, rawTarget, matchAp?.npcId ?? null, null, next.turn, 'diss_track');
  }

  // Commercial / Pop streaming multiplier vs Raw Roots
  const styleMult = style === 'melodic_pop' ? 1.48 : style === 'raw_roots' ? 0.86 : 1.05;
  const authMult = auth.isCapRap && violentLyrics ? 0.78 : auth.score >= 70 ? 1.16 : 1.0;
  const djBuzz = dj?.buzzBoost ?? 0;

  const buzz = clamp(
    spec.buzzGain + (quality >= 75 ? 14 : 0) + (opts.withFeature ? 12 : 0) + dissBuzz + djBuzz + Math.max(0, sceneMatchBonus),
    15,
    100
  );
  const monthlyBase = Math.round(
    spec.baseRoyalty *
      (0.6 + quality / 92) *
      (1 + Math.min(0.9, p.clout * 0.003)) *
      (opts.withFeature ? 1.2 : 1) *
      styleMult *
      authMult *
      (1 + sceneMatchBonus / 100)
  );

  // Use dynamic label name if signed to one, otherwise baseline label
  const activeDyn = rx.activeDynamicLabel;
  const release: MusicRelease = {
    id: uid('rel'),
    title,
    artistName: getPlayerArtistName(next),
    labelName: activeDyn?.name ?? p.musicLabel?.labelName,
    format: opts.format,
    quality,
    buzz,
    monthsLeft: spec.durationMonths,
    monthlyBase: Math.max(18, monthlyBase),
    totalEarned: 0,
    featuredName,
    dissTargetId,
    dissTargetName,
    releasedTurn: next.turn,
  };
  p.musicReleases!.unshift(release);
  p.musicReleases = p.musicReleases!.slice(0, 14);
  if (activeDyn) activeDyn.releasesDelivered += 1;
  else if (p.musicLabel) p.musicLabel.releasesDelivered += 1;

  // RICO & Self-Snitching check
  let lyricalHeatAdded = 0;
  const hasRealExposure = p.heat >= 25 || Boolean(p.gangId) || (p.criminalRecord?.length ?? 0) > 0 || p.wantedFugitive || p.kills > 0;
  if (violentLyrics && hasRealExposure) {
    lyricalHeatAdded = (dissTargetName ? 14 : 8) + (!auth.isCapRap && p.kills > 0 ? 10 : 0);
    rx.daInvestigationMeter = clamp(rx.daInvestigationMeter + lyricalHeatAdded, 0, 100);
    const snippet = `"${title}" (${activeSubgenre}) — ${dissTargetName ? `direct shots at ${dissTargetName}` : 'verified street bars'}`;
    rx.daLyricsEvidenceLog.unshift(snippet);
    rx.daLyricsEvidenceLog = rx.daLyricsEvidenceLog.slice(0, 8);
  }

  // Cap Rap pressing warning or Verified cohesion boost
  let authNote = '';
  if (auth.isCapRap && violentLyrics) {
    authNote = ' Word on the block: Cap Rap. Rivals may press you.';
    p.clout = Math.max(0, p.clout - 2);
  } else if (auth.score >= 70 && p.gangId) {
    p.clout += 4;
    authNote = ' Verified street respect boosted crew fear.';
  }

  // Save compact cover recipe + release metadata
  const coverRecipe = sanitizeCoverRecipe(opts.coverRecipe ?? rx.lastReleaseCoverDraft);
  rx.lastReleaseCoverDraft = coverRecipe;
  const meta: MusicReduxReleaseMeta = {
    releaseId: release.id,
    subgenre: activeSubgenre,
    style,
    hostDjId: dj?.id ?? null,
    hostDjName: dj?.name ?? null,
    producerName,
    coverRecipe,
    authenticityScore: auth.score,
    isCapRap: auth.isCapRap,
    violentLyrics,
    deluxeCount: 0,
    deluxeBoostedMonthsLeft: 0,
    videoShoot: null,
    lyricalHeatAdded,
    yearReleased: next.timeline_year,
    sceneMatchBonus,
    sectorKey: sectorBias.sectorKey,
  };
  rx.releaseMeta[release.id] = meta;

  // Save 1–3 unreleased Vault cuts automatically from studio session
  const vaultCount = opts.format === 'album' ? 3 : opts.format === 'ep' ? 2 : 1;
  for (let i = 0; i < vaultCount; i++) {
    const cut: MusicVaultTrack = {
      id: uid('vlt'),
      title: `${title.slice(0, 18)} (Cut ${rx.vault.length + 1})`,
      subgenre: activeSubgenre,
      quality: clamp(quality + Math.floor((rng() - 0.5) * 14), 20, 99),
      violent: violentLyrics,
      recordedTurn: next.turn,
      producerName,
    };
    rx.vault.unshift(cut);
  }
  rx.vault = rx.vault.slice(0, 18);

  // Outsider sound slightly pushes regional colonization
  if (!isNativeMatch) {
    applyColonizationShift(
      next,
      activeSubgenre,
      opts.format === 'album' ? 22 : opts.format === 'ep' ? 14 : opts.format === 'mixtape' ? 10 : 6
    );
  }

  const cloutGain = spec.cloutGain + (quality >= 80 ? 5 : 0) + dissClout + (dj ? Math.round(dj.streetBonus / 2) : 0);
  const skillGain = opts.format === 'album' ? 7 : opts.format === 'ep' ? 5 : opts.format === 'mixtape' ? 4 : 3;
  p.clout += cloutGain;
  p.heat = clamp(p.heat + dissHeat, 0, 100);
  p.skills.music = clamp(musicSkill + skillGain, 0, 100);
  p.stress = clamp(p.stress - 6, 0, 100);

  const deltas: StatDelta[] = [
    { label: `-$${totalCost}`, tone: 'neg' },
    { label: `+${cloutGain} clout`, tone: 'gold' },
    { label: `+${skillGain} music`, tone: 'purple' },
    { label: `${activeSubgenre}`, tone: 'blue' },
  ];
  if (lyricalHeatAdded > 0) deltas.push({ label: `+${lyricalHeatAdded} DA`, tone: 'heat' });
  if (selloutDelta > 0) deltas.push({ label: 'Sellout +', tone: 'neg' });

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: dissTargetName ? 'conflict' : 'milestone',
    location: 'Midnight Sound Studio',
    title: `${release.artistName} Dropped "${title}" (${activeSubgenre})`,
    body: `Prod. ${producerName}${dj ? ` · Hosted by ${dj.name}` : ''}${featuredName ? ` · ft. ${featuredName}` : ''}. Auth ${auth.score}/100 (${auth.label}). Stored ${vaultCount} vault cut${vaultCount === 1 ? '' : 's'}.${rootsNote}${authNote}`,
    deltas,
  });

  return {
    ok: true,
    msg: `Dropped "${title}" · ${activeSubgenre} · ${auth.label}`,
    state: next,
    releaseId: release.id,
  };
}

export function applyColonizationShift(state: GameState, outsiderSubgenre: string, amount: number): boolean {
  const rx = ensureMusicReduxState(state);
  const bias = getActiveSectorBias(state);
  if (bias.subgenre.toLowerCase() === outsiderSubgenre.toLowerCase()) return false;
  bias.colonizationPct = clamp(bias.colonizationPct + amount, 0, 100);
  bias.lastShiftTurn = state.turn;
  if (bias.colonizationPct >= 100) {
    bias.subgenre = outsiderSubgenre;
    bias.colonizedBySubgenre = outsiderSubgenre;
    bias.colonizationPct = 0;
    return true;
  }
  return false;
}

export function packageDeluxeEdition(
  prev: GameState,
  releaseId: string
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const rx0 = ensureMusicReduxState(prev);
  const rel0 = prev.player.musicReleases?.find((r) => r.id === releaseId);
  if (!rel0) return { ok: false, msg: 'Release not found.', state: prev };
  if (rx0.vault.length < 2) return { ok: false, msg: 'Need at least 2 unreleased cuts in the Vault.', state: prev };
  const cost = 95;
  if (prev.player.cash + prev.player.bank < cost) {
    return { ok: false, msg: `Need $${cost} to master a Deluxe Edition.`, state: prev };
  }

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const rel = next.player.musicReleases?.find((r) => r.id === releaseId);
  if (!rel) return { ok: false, msg: 'Release not found.', state: prev };

  const fromCash = Math.min(Math.max(0, next.player.cash), cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;

  const packCount = Math.min(3, rx.vault.length);
  const cuts = rx.vault.splice(0, packCount);
  const avgCutQual = cuts.reduce((s, c) => s + c.quality, 0) / cuts.length;

  rel.monthsLeft = Math.max(rel.monthsLeft, 0) + 4;
  rel.buzz = clamp(rel.buzz + 26 + Math.round(avgCutQual * 0.1), 15, 100);
  rel.monthlyBase = Math.round(rel.monthlyBase * 1.18);
  if (!rel.title.includes('(Deluxe)')) {
    rel.title = `${rel.title} (Deluxe)`.slice(0, 42);
  }

  if (rx.releaseMeta[rel.id]) {
    rx.releaseMeta[rel.id].deluxeCount += 1;
    rx.releaseMeta[rel.id].deluxeBoostedMonthsLeft = 4;
  }

  next.player.clout += 6;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: 'The Vault',
    title: `Dropped Deluxe Edition: "${rel.title}"`,
    body: `Packaged ${packCount} unreleased vault cut${packCount === 1 ? '' : 's'} onto the release for a 4-month second wind on the charts.`,
    deltas: [
      { label: `-$${cost}`, tone: 'neg' },
      { label: '+4m chart run', tone: 'pos' },
      { label: '+6 clout', tone: 'gold' },
    ],
  });

  return { ok: true, msg: `Deluxe Edition live (+4m run · ${packCount} vault cuts).`, state: next };
}

export function shootMusicVideo(
  prev: GameState,
  releaseId: string,
  location: MusicVideoLocation
): { ok: boolean; msg: string; state: GameState; record?: MusicVideoShootRecord } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  if (prev.prison) return { ok: false, msg: 'Cannot shoot a video from County.', state: prev };
  if (!canUseTurnAction(prev, 'music:video', 1)) {
    return { ok: false, msg: 'Already shot a music video this month.', state: prev };
  }
  const rel0 = prev.player.musicReleases?.find((r) => r.id === releaseId);
  if (!rel0) return { ok: false, msg: 'Release not found.', state: prev };
  const cost = location === 'rival_hood' ? 180 : 120;
  if (prev.player.cash + prev.player.bank < cost) {
    return { ok: false, msg: `Need $${cost} for camera crew & lighting.`, state: prev };
  }

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  recordTurnAction(next, 'music:video');
  const rng = makeRng(next, 829);
  const p = next.player;
  const rel = p.musicReleases?.find((r) => r.id === releaseId)!;

  const fromCash = Math.min(Math.max(0, p.cash), cost);
  p.cash -= fromCash;
  p.bank -= cost - fromCash;

  let record: MusicVideoShootRecord;
  if (location === 'home_turf') {
    const buzzGain = 18 + Math.floor(rng() * 10);
    const cloutGain = 7;
    rel.buzz = clamp(rel.buzz + buzzGain, 0, 100);
    rel.monthsLeft = Math.max(rel.monthsLeft, 1) + 1;
    p.clout += cloutGain;
    p.stress = clamp(p.stress - 10, 0, 100);
    for (const n of next.npcs) {
      if (n.alive && n.gangId && n.gangId === p.gangId) {
        n.bond = clamp(n.bond + 4, 0, 100);
      }
    }
    record = {
      id: uid('vid'),
      releaseId: rel.id,
      releaseTitle: rel.title,
      location,
      multiplier: 1.4,
      buzzGain,
      cloutGain,
      outcome: 'block_love',
      summary: `Shot on home turf with the whole block out. Clean visuals, lifted crew morale, +${buzzGain} buzz.`,
      shotTurn: next.turn,
    };
  } else {
    // Rival Hood: 3x–4x viral buzz multiplier, real ambush/police sweep risk
    const mult = 3 + Math.round(rng() * 10) / 10;
    const roll = rng();
    const baseBuzz = 14 + Math.floor(rng() * 6);
    const buzzGain = Math.min(68, Math.round(baseBuzz * mult));
    rel.buzz = clamp(rel.buzz + buzzGain, 0, 100);
    rel.monthsLeft = Math.max(rel.monthsLeft, 1) + 2;
    p.heat = clamp(p.heat + 14, 0, 100);
    if (roll < 0.34) {
      // Ambushed during shoot — still goes ultra-viral!
      const dmg = 12 + Math.floor(rng() * 14);
      p.hp = clamp(p.hp - dmg, 12, p.maxHp);
      p.clout += 18;
      record = {
        id: uid('vid'),
        releaseId: rel.id,
        releaseTitle: rel.title,
        location,
        multiplier: mult,
        buzzGain,
        cloutGain: 18,
        outcome: 'ambushed',
        summary: `Shots popped off mid-take in rival territory (-${dmg} HP), camera caught everything. ${mult}x viral explosion (+${buzzGain} buzz)!`,
        shotTurn: next.turn,
      };
    } else if (roll < 0.6) {
      p.heat = clamp(p.heat + 12, 0, 100);
      rx.daInvestigationMeter = clamp(rx.daInvestigationMeter + 10, 0, 100);
      p.clout += 15;
      record = {
        id: uid('vid'),
        releaseId: rel.id,
        releaseTitle: rel.title,
        location,
        multiplier: mult,
        buzzGain,
        cloutGain: 15,
        outcome: 'police_sweep',
        summary: `PD swept the rival block mid-chorus. Clips leaked online before sunrise — ${mult}x viral buzz (+${buzzGain}).`,
        shotTurn: next.turn,
      };
    } else {
      p.clout += 22;
      record = {
        id: uid('vid'),
        releaseId: rel.id,
        releaseTitle: rel.title,
        location,
        multiplier: mult,
        buzzGain,
        cloutGain: 22,
        outcome: 'viral_clean',
        summary: `Pulled off a brazen daylight shoot in enemy turf untouched! ${mult}x viral wave (+${buzzGain} buzz, +22 clout).`,
        shotTurn: next.turn,
      };
    }
  }

  rx.totalVideoShoots += 1;
  rx.lastVideoResult = record;
  if (rx.releaseMeta[rel.id]) {
    rx.releaseMeta[rel.id].videoShoot = record;
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: location === 'rival_hood' ? 'conflict' : 'milestone',
    location: location === 'rival_hood' ? 'Rival Hood Block' : 'Home Turf',
    title: location === 'rival_hood' ? `Viral Rival-Turf Video: "${rel.title}"` : `Home-Turf Visual: "${rel.title}"`,
    body: record.summary,
    deltas: [
      { label: `-$${cost}`, tone: 'neg' },
      { label: `+${record.buzzGain} buzz`, tone: 'purple' },
      { label: `+${record.cloutGain} clout`, tone: 'gold' },
    ],
  });

  return { ok: true, msg: record.summary, state: next, record };
}

/* ============================================================================
   BATCH 3: DYNAMIC LABELS, SHAKEDOWNS, PLAYER IMPRINTS & ESCALATING BEEF WARS
   ============================================================================ */

export function signDynamicLabel(
  prev: GameState,
  labelId: string
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const rx0 = ensureMusicReduxState(prev);
  if (rx0.activeDynamicLabel) return { ok: false, msg: `Already signed to ${rx0.activeDynamicLabel.name}.`, state: prev };
  const offer = rx0.dynamicLabelOffers.find((o) => o.id === labelId);
  if (!offer) return { ok: false, msg: 'Label offer expired.', state: prev };

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const signed: MusicDynamicLabel = {
    ...offer,
    signedTurn: next.turn,
    expiryTurn: next.turn + offer.monthsDuration,
  };
  rx.activeDynamicLabel = signed;
  next.player.bank += signed.advanceTotal;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  next.player.clout += signed.tier * 6;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: signed.name,
    title: `Signed ${signed.isPredatory360 ? '360 Deal' : 'Contract'} with ${signed.name}`,
    body: `Boss ${signed.bossName} wired $${signed.advanceTotal} advance. Terms: ${signed.royaltyPct}% split · ${signed.releasesRequired} drops in ${signed.monthsDuration}m.${signed.archetype === 'hood_mogul' ? ' Word of advice: do not cross him.' : ''}`,
    deltas: [{ label: `+$${signed.advanceTotal} bank`, tone: 'gold' }],
  });
  return { ok: true, msg: `Signed with ${signed.name} (+$${signed.advanceTotal} advance).`, state: next };
}

export function buyoutDynamicLabel(prev: GameState): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const lbl = prev.musicRedux?.activeDynamicLabel;
  if (!lbl) return { ok: false, msg: 'Not signed to a dynamic label.', state: prev };
  const cost = Math.max(250, lbl.buyoutCost + Math.round(lbl.advanceRemaining * 0.4));
  if (prev.player.cash + prev.player.bank < cost) {
    return { ok: false, msg: `Need $${cost} to buy out your masters.`, state: prev };
  }
  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const fromCash = Math.min(Math.max(0, next.player.cash), cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;
  const old = rx.activeDynamicLabel!;
  rx.activeDynamicLabel = null;
  next.player.clout += 10;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: old.name,
    title: `Bought Out ${old.name} Contract`,
    body: `Paid $${cost} to walk free from ${old.bossName} with your masters intact.`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: '+10 clout', tone: 'gold' }],
  });
  return { ok: true, msg: `Walked free from ${old.name}!`, state: next };
}

export function resolveLabelShakedown(
  prev: GameState,
  action: 'pay' | 'refuse'
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const lbl0 = prev.musicRedux?.activeDynamicLabel;
  if (!lbl0 || !lbl0.activeShakedownAmount) return { ok: false, msg: 'No active shakedown.', state: prev };

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const lbl = rx.activeDynamicLabel!;
  const amt = lbl.activeShakedownAmount!;
  lbl.activeShakedownAmount = 0;

  if (action === 'pay') {
    if (next.player.cash + next.player.bank < amt) {
      next.player.hp = clamp(next.player.hp - 14, 10, next.player.maxHp);
      next.player.stress = clamp(next.player.stress + 12, 0, 100);
      return { ok: true, msg: `Came up short — ${lbl.bossName}'s goons roughed you up (-14 HP).`, state: next };
    }
    const fromCash = Math.min(Math.max(0, next.player.cash), amt);
    next.player.cash -= fromCash;
    next.player.bank -= amt - fromCash;
    next.player.clout = Math.max(0, next.player.clout - 4);
    return { ok: true, msg: `Paid $${amt} to ${lbl.bossName} to keep the studio quiet.`, state: next };
  }

  // Refuse shakedown -> escalates to label war beef!
  const rng = makeRng(next, 353);
  next.player.clout += 12;
  upsertReduxBeef(rx, lbl.bossName, lbl.bossNpcId ?? null, null, next.turn, 'label_war', lbl.id, lbl.name);
  if (rng() < 0.5) {
    next.player.hp = clamp(next.player.hp - 16, 12, next.player.maxHp);
    return { ok: true, msg: `Stood up to ${lbl.bossName}! Took -16 HP in the hallway — Label War started.`, state: next };
  }
  return { ok: true, msg: `Checked ${lbl.bossName} and kept your bread — Label War started.`, state: next };
}

export function foundPlayerImprint(
  prev: GameState,
  opts: { name: string; tag?: string; type: MusicImprintType }
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const rx0 = ensureMusicReduxState(prev);
  if (rx0.playerImprint) return { ok: false, msg: `Already running ${rx0.playerImprint.name}.`, state: prev };
  const cleaned = opts.name.trim().slice(0, 28);
  if (cleaned.length < 2) return { ok: false, msg: 'Imprint name must be at least 2 characters.', state: prev };
  if (opts.type === 'gang_imprint' && !prev.player.gangId) {
    return { ok: false, msg: 'Join or found a gang first for a Street Gang Imprint.', state: prev };
  }
  const cost = opts.type === 'independent_llc' ? 650 : 450;
  if (prev.player.cash + prev.player.bank < cost) {
    return { ok: false, msg: `Need $${cost} to incorporate your imprint.`, state: prev };
  }

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const fromCash = Math.min(Math.max(0, next.player.cash), cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;

  const tag = (opts.tag?.trim() || cleaned.split(/\s+/).map((w) => w[0]).join('')).toUpperCase().slice(0, 4) || 'IMP';
  rx.playerImprint = {
    id: uid('imp'),
    name: cleaned,
    tag,
    type: opts.type,
    linkedGangId: opts.type === 'gang_imprint' ? next.player.gangId : null,
    foundedTurn: next.turn,
    treasury: 150,
    dirtyCashWashed: 0,
    roster: [],
    totalEarned: 0,
    reputation: 25,
  };
  next.player.clout += 12;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: cleaned,
    title: `Founded ${opts.type === 'gang_imprint' ? 'Gang Imprint' : 'Independent LLC'}: ${cleaned}`,
    body: opts.type === 'gang_imprint'
      ? `Linked [${tag}] directly to your crew—sign street talent, run splits, and wash cash through studio invoices.`
      : `Registered [${tag}] as a clean LLC—wider commercial appeal and legitimate royalty splits.`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: '+12 clout', tone: 'gold' }],
  });
  return { ok: true, msg: `Founded ${cleaned} [${tag}]!`, state: next };
}

export function signNpcToImprint(
  prev: GameState,
  profileId: string
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const rx0 = ensureMusicReduxState(prev);
  const imp0 = rx0.playerImprint;
  if (!imp0) return { ok: false, msg: 'Found your own imprint first.', state: prev };
  if (imp0.roster.filter((m) => m.status === 'active' || m.status === 'beefing').length >= 6) {
    return { ok: false, msg: 'Roster full (6 active artists max).', state: prev };
  }
  const ap = rx0.artistProfiles.find((a) => a.id === profileId && a.alive);
  if (!ap) return { ok: false, msg: 'Artist unavailable.', state: prev };
  if (imp0.roster.some((m) => m.npcId && m.npcId === ap.npcId)) {
    return { ok: false, msg: `${ap.stageName} is already signed.`, state: prev };
  }
  const signFee = 220;
  if (prev.player.cash + prev.player.bank < signFee) {
    return { ok: false, msg: `Need $${signFee} signing bonus.`, state: prev };
  }

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const fromCash = Math.min(Math.max(0, next.player.cash), signFee);
  next.player.cash -= fromCash;
  next.player.bank -= signFee - fromCash;

  const member: MusicImprintRosterMember = {
    id: uid('irm'),
    npcId: ap.npcId,
    artistName: ap.stageName,
    role: ap.role,
    subgenre: ap.subgenre,
    cutPct: rx.playerImprint!.type === 'gang_imprint' ? 35 : 45,
    buzz: clamp(ap.clout, 20, 85),
    quality: clamp(45 + Math.round(ap.clout * 0.45), 35, 92),
    releasesCount: 0,
    loyalty: 70,
    status: 'active',
    signedTurn: next.turn,
    totalGenerated: 0,
  };
  rx.playerImprint!.roster.push(member);
  rx.playerImprint!.reputation = clamp(rx.playerImprint!.reputation + 6, 0, 100);
  next.player.clout += 6;
  return { ok: true, msg: `Signed ${ap.stageName} to ${rx.playerImprint!.name}!`, state: next };
}

export function fundImprintSession(
  prev: GameState,
  memberId: string
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const cost = 150;
  if (prev.player.cash + prev.player.bank < cost) return { ok: false, msg: `Need $${cost} to fund studio session.`, state: prev };
  const imp0 = prev.musicRedux?.playerImprint;
  if (!imp0 || !imp0.roster.some((m) => m.id === memberId && (m.status === 'active' || m.status === 'beefing'))) {
    return { ok: false, msg: 'Active artist not found.', state: prev };
  }
  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const m = rx.playerImprint!.roster.find((x) => x.id === memberId)!;
  const fromCash = Math.min(Math.max(0, next.player.cash), cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;

  m.buzz = clamp(m.buzz + 18, 0, 100);
  m.quality = clamp(m.quality + 6, 0, 99);
  m.loyalty = clamp(m.loyalty + 8, 0, 100);
  m.releasesCount += 1;
  rx.playerImprint!.reputation = clamp(rx.playerImprint!.reputation + 4, 0, 100);
  return { ok: true, msg: `Funded ${m.artistName}'s tape (+18 buzz, +6 quality).`, state: next };
}

export function washCashThroughImprint(
  prev: GameState,
  amount = 400
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const imp0 = prev.musicRedux?.playerImprint;
  if (!imp0 || imp0.type !== 'gang_imprint') {
    return { ok: false, msg: 'Requires a Street Gang Imprint to wash cash.', state: prev };
  }
  const cleanAmt = Math.min(amount, Math.max(0, Math.floor(prev.player.cash)));
  if (cleanAmt < 100) return { ok: false, msg: 'Need at least $100 street cash to wash.', state: prev };
  if (imp0.lastWashTurn === prev.turn) return { ok: false, msg: 'Already washed invoices this month.', state: prev };

  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const imp = rx.playerImprint!;
  const fee = Math.round(cleanAmt * 0.12);
  const netBank = cleanAmt - fee;
  next.player.cash -= cleanAmt;
  next.player.bank += netBank;
  next.player.heat = clamp(next.player.heat - 6, 0, 100);
  rx.daInvestigationMeter = clamp(rx.daInvestigationMeter + 5, 0, 100);
  imp.dirtyCashWashed += cleanAmt;
  imp.lastWashTurn = next.turn;
  imp.treasury += fee;
  return { ok: true, msg: `Washed $${cleanAmt} → +$${netBank} clean bank (-6 heat, +5 DA).`, state: next };
}

export function dropImprintMember(prev: GameState, memberId: string): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  if (!rx.playerImprint) return { ok: false, msg: 'No imprint found.', state: prev };
  rx.playerImprint.roster = rx.playerImprint.roster.filter((m) => m.id !== memberId);
  return { ok: true, msg: 'Released artist from imprint.', state: next };
}

const BEEF_STAGE_ORDER: MusicBeefStage[] = [
  'subliminals',
  'diss_track',
  'defaced_mural',
  'party_shooting',
  'blood_feud',
  'label_war',
];

export const BEEF_STAGE_LABELS: Record<MusicBeefStage, string> = {
  subliminals: 'Subliminals',
  diss_track: 'Diss Track',
  defaced_mural: 'Defaced Mural',
  party_shooting: 'Party Shooting',
  blood_feud: 'Blood Feud',
  label_war: 'Label War',
};

function upsertReduxBeef(
  rx: MusicReduxState,
  targetName: string,
  targetNpcId: string | null,
  gangId: string | null | undefined,
  turn: number,
  stage: MusicBeefStage,
  rivalLabelId?: string | null,
  rivalLabelName?: string | null
): MusicReduxBeef {
  const existing = rx.beefs.find(
    (b) => !b.resolved && b.targetName.toLowerCase() === targetName.toLowerCase()
  );
  const targetIdx = BEEF_STAGE_ORDER.indexOf(stage);
  if (existing) {
    existing.tracksDropped += 1;
    existing.lastActionTurn = turn;
    if (targetIdx > BEEF_STAGE_ORDER.indexOf(existing.stage)) {
      existing.stage = stage;
    }
    existing.intensity = Math.min(5, existing.intensity + 1) as 1 | 2 | 3 | 4 | 5;
    if (rivalLabelId) existing.rivalLabelId = rivalLabelId;
    if (rivalLabelName) existing.rivalLabelName = rivalLabelName;
    return existing;
  }
  const created: MusicReduxBeef = {
    id: uid('mrb'),
    targetName,
    targetNpcId,
    rivalLabelId: rivalLabelId ?? null,
    rivalLabelName: rivalLabelName ?? null,
    gangId: gangId ?? null,
    stage,
    intensity: Math.max(1, Math.min(5, targetIdx + 1)) as 1 | 2 | 3 | 4 | 5,
    startedTurn: turn,
    tracksDropped: 1,
    muralDefaced: stage === 'defaced_mural',
    shootingOccurred: stage === 'party_shooting',
    casualties: 0,
    lastActionTurn: turn,
    resolved: false,
  };
  rx.beefs.unshift(created);
  return created;
}

export function escalateMusicBeef(
  prev: GameState,
  beefId: string
): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const beef = rx.beefs.find((b) => b.id === beefId && !b.resolved);
  if (!beef) return { ok: false, msg: 'Active beef not found.', state: prev };

  const curIdx = BEEF_STAGE_ORDER.indexOf(beef.stage);
  const nextStage = BEEF_STAGE_ORDER[Math.min(BEEF_STAGE_ORDER.length - 1, curIdx + 1)];
  beef.stage = nextStage;
  beef.intensity = Math.min(5, beef.intensity + 1) as 1 | 2 | 3 | 4 | 5;
  beef.lastActionTurn = next.turn;

  const p = next.player;
  if (nextStage === 'defaced_mural') {
    beef.muralDefaced = true;
    p.clout += 6;
    p.heat = clamp(p.heat + 6, 0, 100);
  } else if (nextStage === 'party_shooting') {
    beef.shootingOccurred = true;
    p.clout += 12;
    p.heat = clamp(p.heat + 18, 0, 100);
    rx.daInvestigationMeter = clamp(rx.daInvestigationMeter + 16, 0, 100);
  } else if (nextStage === 'blood_feud' || nextStage === 'label_war') {
    beef.casualties += 1;
    p.clout += 16;
    p.heat = clamp(p.heat + 22, 0, 100);
    rx.daInvestigationMeter = clamp(rx.daInvestigationMeter + 20, 0, 100);
    if (beef.targetNpcId) {
      const targetNpc = next.npcs.find((n) => n.id === beef.targetNpcId && n.alive);
      if (targetNpc) upgradeGrudge(targetNpc, 35);
    }
  } else {
    p.clout += 5;
    p.heat = clamp(p.heat + 5, 0, 100);
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'conflict',
    location: 'Local Airwaves & Streets',
    title: `Beef Escalated → ${BEEF_STAGE_LABELS[nextStage]} vs ${beef.targetName}`,
    body: `Tension with ${beef.targetName} hit ${BEEF_STAGE_LABELS[nextStage]}. Streets watching closely.`,
    deltas: [{ label: BEEF_STAGE_LABELS[nextStage], tone: 'heat' }, { label: '+clout', tone: 'gold' }],
  });

  return { ok: true, msg: `Beef hit ${BEEF_STAGE_LABELS[nextStage]}!`, state: next };
}

export function squashMusicBeef(prev: GameState, beefId: string): { ok: boolean; msg: string; state: GameState } {
  if (!isMusicReduxActive(prev)) return { ok: false, msg: 'Music Redux plugin is paused.', state: prev };
  const cost = 200;
  if (prev.player.cash + prev.player.bank < cost) return { ok: false, msg: `Need $${cost} to broker peace.`, state: prev };
  const next = cloneGameState(prev);
  const rx = ensureMusicReduxState(next);
  const beef = rx.beefs.find((b) => b.id === beefId && !b.resolved);
  if (!beef) return { ok: false, msg: 'Beef not found.', state: prev };
  const fromCash = Math.min(Math.max(0, next.player.cash), cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;
  beef.resolved = true;
  next.player.heat = clamp(next.player.heat - 8, 0, 100);
  rx.daInvestigationMeter = clamp(rx.daInvestigationMeter - 10, 0, 100);
  return { ok: true, msg: `Squashed beef with ${beef.targetName}.`, state: next };
}

/* ============================================================================
   BATCH 4: RICO TRIAL EVIDENCE, THE WHAMMIES GALA, RAG & REMINDERS
   ============================================================================ */

export function getMusicReduxTrialEvidence(state: GameState): { bonus: number; note: string | null } {
  if (!isMusicReduxActive(state) || !state.musicRedux) return { bonus: 0, note: null };
  const meter = state.musicRedux.daInvestigationMeter;
  const latest = state.musicRedux.daLyricsEvidenceLog[0] ?? null;
  if (meter < 30 || !latest) return { bonus: 0, note: null };
  const bonus = clamp(Math.round(meter * 0.22), 6, 22);
  return { bonus, note: `DA entered lyrics as evidence: ${latest}` };
}

export const WHAMMY_CATEGORY_LABELS: Record<MusicWhammyCategory, string> = {
  street_tape: 'Street Tape of the Year',
  diss_of_year: 'Diss of the Year',
  rookie: 'Rookie of the Block',
  producer: 'Producer of the Year',
  mogul: 'Mogul of the Year',
};

export function runWhammiesCeremony(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): MusicWhammyCeremony | null {
  if (!isMusicReduxActive(state)) return null;
  const rx = ensureMusicReduxState(state);
  if (rx.lastWhammyYear === state.timeline_year) return null;

  const yearReleases = (state.player.musicReleases ?? []).filter((r) => {
    const meta = rx.releaseMeta[r.id];
    return meta ? meta.yearReleased === state.timeline_year : r.monthsLeft > 0;
  });
  const imprintActive = Boolean(rx.playerImprint && rx.playerImprint.roster.some((m) => m.releasesCount > 0));
  if (yearReleases.length === 0 && !imprintActive) return null;

  rx.lastWhammyYear = state.timeline_year;
  syncArtistProfiles(state);
  const pName = getPlayerArtistName(state);
  const npcRappers = rx.artistProfiles.filter((a) => a.alive && a.role === 'rapper');
  const npcProds = rx.artistProfiles.filter((a) => a.alive && a.role === 'producer');

  const topRel = [...yearReleases].sort((a, b) => b.quality + b.buzz * 0.6 - (a.quality + a.buzz * 0.6))[0];
  const topDiss = yearReleases.find((r) => Boolean(r.dissTargetName));
  const bestNpcRapper = npcRappers[0]?.stageName ?? 'Lil Capone';
  const bestNpcProd = npcProds[0]?.stageName ?? '808 Chop';

  const makeCat = (
    category: MusicWhammyCategory,
    playerScore: number,
    playerWork: string,
    npcA: MusicWhammyNominee,
    npcB: MusicWhammyNominee
  ) => {
    const nominees: MusicWhammyNominee[] = [
      { name: pName, workTitle: playerWork, score: Math.round(playerScore), isPlayer: true },
      npcA,
      npcB,
    ].sort((a, b) => b.score - a.score);
    const winner = nominees[0];
    return {
      category,
      categoryLabel: WHAMMY_CATEGORY_LABELS[category],
      winner,
      nominees,
      isPlayerWinner: winner.isPlayer,
    };
  };

  const results = [
    makeCat(
      'street_tape',
      topRel
        ? topRel.quality * 0.75 + topRel.buzz * 0.45 + (topRel.format === 'album' ? 14 : 0) + (rx.selloutLevel < 20 ? 10 : -5)
        : 0,
      topRel?.title ?? 'No Entry',
      { name: bestNpcRapper, workTitle: `${getActiveSectorBias(state).cityRoot} Nights`, score: Math.round(62 + rng() * 34), isPlayer: false },
      { name: npcRappers[1]?.stageName ?? 'Yung Draco', workTitle: 'Corner Gospel', score: Math.round(58 + rng() * 32), isPlayer: false }
    ),
    makeCat(
      'diss_of_year',
      topDiss ? topDiss.quality * 0.6 + topDiss.buzz * 0.55 + 15 : 0,
      topDiss?.title ?? 'No Diss Dropped',
      { name: bestNpcRapper, workTitle: 'No Truce Freestyle', score: Math.round(60 + rng() * 35), isPlayer: false },
      { name: npcRappers[2]?.stageName ?? 'Slime 2x', workTitle: 'Airhorn Talk', score: Math.round(55 + rng() * 32), isPlayer: false }
    ),
    makeCat(
      'rookie',
      (state.player.musicReleases?.length ?? 0) <= 3 && topRel ? topRel.buzz * 0.8 + 30 : 20,
      topRel?.title ?? 'Run',
      { name: npcRappers[1]?.stageName ?? 'Baby Shiesty', workTitle: 'First Tape', score: Math.round(62 + rng() * 30), isPlayer: false },
      { name: npcRappers[3]?.stageName ?? 'G-Loc', workTitle: 'Block Check', score: Math.round(54 + rng() * 28), isPlayer: false }
    ),
    makeCat(
      'producer',
      state.player.jobId === 'producer' ? (state.player.skills?.music ?? 20) * 1.1 + 28 : (state.player.skills?.music ?? 10) * 0.85,
      `${pName} Beats`,
      { name: bestNpcProd, workTitle: `${getActiveSectorBias(state).subgenre} Vol.`, score: Math.round(66 + rng() * 30), isPlayer: false },
      { name: npcProds[1]?.stageName ?? 'BeatsByTrell', workTitle: 'Trunk Kit', score: Math.round(58 + rng() * 28), isPlayer: false }
    ),
    makeCat(
      'mogul',
      rx.playerImprint ? 42 + rx.playerImprint.reputation * 0.6 + rx.playerImprint.roster.length * 8 : 15,
      rx.playerImprint?.name ?? 'Indie Run',
      { name: rx.activeDynamicLabel?.bossName ?? 'Victor Vance', workTitle: rx.activeDynamicLabel?.name ?? 'Crown Empire', score: Math.round(68 + rng() * 30), isPlayer: false },
      { name: 'Big Don', workTitle: 'Cashline Ent.', score: Math.round(60 + rng() * 28), isPlayer: false }
    ),
  ];

  const applied = new Set(rx.appliedPlaqueIds);
  let plaquesWonCount = 0;
  for (const r of results) {
    if (!r.isPlayerWinner) continue;
    plaquesWonCount += 1;
    const plaqueId = `${state.timeline_year}_${r.category}`;
    if (!rx.whammyPlaques.some((p) => p.id === plaqueId)) {
      const plaque: MusicWhammyPlaque = {
        id: plaqueId,
        year: state.timeline_year,
        category: r.category,
        categoryLabel: r.categoryLabel,
        winnerName: r.winner.name,
        workTitle: r.winner.workTitle,
        isPlayerWinner: true,
        cloutBonus: 12,
        charismaBonus: 6,
        generation: state.player.timelineGen,
        isLegacyPlaque: false,
      };
      rx.whammyPlaques.unshift(plaque);
      if (!applied.has(plaqueId)) {
        state.player.clout += plaque.cloutBonus;
        applied.add(plaqueId);
      }
    }
  }
  rx.appliedPlaqueIds = Array.from(applied);

  const ceremony: MusicWhammyCeremony = {
    year: state.timeline_year,
    turn: state.turn,
    results,
    plaquesWonCount,
  };
  rx.pendingWhammyCeremony = ceremony;

  addBanner({
    title: `The Whammies ${state.timeline_year}`,
    detail: plaquesWonCount > 0 ? `Won ${plaquesWonCount} Gold Plaque${plaquesWonCount === 1 ? '' : 's'}!` : 'Nominated — results inside Music Hub.',
    tone: 'gold',
  });
  addFeed({
    category: 'milestone',
    location: 'The Whammies Gala',
    title: `${state.timeline_year} Whammies Results`,
    body: plaquesWonCount > 0
      ? `Took home ${plaquesWonCount} plaque${plaquesWonCount === 1 ? '' : 's'} (${results.filter((x) => x.isPlayerWinner).map((x) => x.categoryLabel).join(', ')}).`
      : `Attended The Whammies — fell short this year, back to the booth.`,
    deltas: plaquesWonCount > 0 ? [{ label: `+${plaquesWonCount * 12} clout`, tone: 'gold' }] : [],
  });
  return ceremony;
}

export function dismissWhammiesCeremony(state: GameState): GameState {
  if (!state.musicRedux?.pendingWhammyCeremony) return state;
  const next = cloneGameState(state);
  next.musicRedux!.pendingWhammyCeremony = null;
  return next;
}

/* ============================================================================
   MONTHLY TURN TICK, CITY RAG BLURBS & REMINDERS (STRICTLY PLUGIN-GATED)
   ============================================================================ */

export function tickMusicReduxMonthly(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  if (!isMusicReduxActive(state)) return;
  const rx = ensureMusicReduxState(state);
  // Guard against backlog burst after hibernate/wake
  if (rx.lastActiveTurn === state.turn) return;
  rx.lastActiveTurn = state.turn;

  syncArtistProfiles(state);
  if (rx.dynamicLabelOffers.length === 0 || (rx.lastLabelOfferTurn ?? -99) < state.turn - 6) {
    refreshDynamicLabelOffers(state, rng);
  }

  const p = state.player;
  const jailed = Boolean(state.prison && state.prison.monthsLeft > 0);

  // 1) Deluxe second-wind boost decay
  for (const rel of p.musicReleases ?? []) {
    const meta = rx.releaseMeta[rel.id];
    if (meta && meta.deluxeBoostedMonthsLeft > 0) {
      meta.deluxeBoostedMonthsLeft -= 1;
      if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 5, 0, 100);
    }
  }

  // 1B) Estate catalog monthly posthumous royalty payouts (Heir legacy income)
  let estateTotal = 0;
  for (const est of rx.estateCatalog ?? []) {
    if (est.monthsLeft <= 0) continue;
    estateTotal += est.monthlyEstateRoyalty;
    est.totalEstateEarned += est.monthlyEstateRoyalty;
    est.monthsLeft -= 1;
  }
  if (estateTotal > 0) {
    p.bank += estateTotal;
    p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
    addFeed({
      category: 'money',
      location: 'Family Estate Catalog',
      title: `Estate Music Royalties (+$${estateTotal})`,
      body: `Collected posthumous legacy checks across ${(rx.estateCatalog ?? []).filter((e) => e.monthsLeft > 0).length} active catalog record(s).`,
      deltas: [{ label: `+$${estateTotal} bank`, tone: 'blue' }],
    });
  }

  // Silver spoon drag fades as heir earns real rank/record
  if ((rx.silverSpoonDrag ?? 0) > 0 && ((p.streetRankIndex ?? 0) >= 3 || (p.kills ?? 0) > 0 || (p.prisonMonths ?? 0) > 0)) {
    rx.silverSpoonDrag = 0;
  }

  // 2) Cap Rap pressing / extortion check (when recent violent cap rap drop)
  const latestRel = (p.musicReleases ?? [])[0];
  const latestMeta = latestRel ? rx.releaseMeta[latestRel.id] : null;
  if (
    latestMeta &&
    latestMeta.isCapRap &&
    latestMeta.violentLyrics &&
    !jailed &&
    (rx.lastPressingTurn ?? -99) < state.turn - 2 &&
    rng() < 0.25
  ) {
    rx.lastPressingTurn = state.turn;
    const extort = Math.min(Math.max(80, Math.round((p.cash || 150) * 0.12)), 260);
    p.cash = Math.max(0, p.cash - extort);
    p.clout = Math.max(0, p.clout - 5);
    addFeed({
      category: 'conflict',
      location: state.city.name,
      title: 'Pressed Over Cap Rap Bars',
      body: `Block heavies pulled up on "${latestRel.title}" checking your credentials. Paid $${extort} to walk away.`,
      deltas: [{ label: `-$${extort}`, tone: 'neg' }, { label: '-5 clout', tone: 'neg' }],
    });
  }

  // 3) Dynamic label shakedowns & contract expiration
  if (rx.activeDynamicLabel) {
    const lbl = rx.activeDynamicLabel;
    if (!jailed && !lbl.activeShakedownAmount && rng() < lbl.shakedownRiskPct / 100) {
      lbl.activeShakedownAmount = 180 + lbl.tier * 120;
      addFeed({
        category: 'conflict',
        location: lbl.name,
        title: `${lbl.bossName} Demanding Studio Tribute`,
        body: `Your boss wants $${lbl.activeShakedownAmount} "promo & protection fee". Settle or stand your ground in the Music Hub.`,
        deltas: [{ label: `$${lbl.activeShakedownAmount} demand`, tone: 'heat' }],
      });
    }
    if (lbl.expiryTurn && state.turn >= lbl.expiryTurn) {
      const met = lbl.releasesDelivered >= lbl.releasesRequired;
      rx.activeDynamicLabel = null;
      if (met) {
        const bonus = Math.round(350 + lbl.tier * 280);
        p.bank += bonus;
        p.clout += 10;
        addBanner({ title: `${lbl.name} Fulfilled`, detail: `+$${bonus} · Free agent`, tone: 'gold' });
      } else {
        p.clout = Math.max(0, p.clout - 8);
        addFeed({
          category: 'life',
          location: lbl.name,
          title: `Shelved & Dropped by ${lbl.name}`,
          body: `Missed quota (${lbl.releasesDelivered}/${lbl.releasesRequired}). Back to independent status.`,
          deltas: [{ label: '-8 clout', tone: 'neg' }],
        });
      }
    }
  }

  // 4) Player Imprint monthly roster royalties
  if (rx.playerImprint) {
    let impTotal = 0;
    for (const m of rx.playerImprint.roster) {
      if (m.status !== 'active' && m.status !== 'beefing') continue;
      if (m.npcId) {
        const npc = state.npcs.find((n) => n.id === m.npcId);
        if (!npc || !npc.alive) {
          m.status = 'fallen';
          continue;
        }
      }
      const gross = Math.round(32 + m.buzz * 1.15 + m.quality * 0.65);
      const labelShare = Math.round(gross * ((100 - m.cutPct) / 100));
      impTotal += labelShare;
      m.totalGenerated += labelShare;
      m.buzz = clamp(m.buzz - 4, 15, 100);
    }
    if (impTotal > 0) {
      p.bank += impTotal;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      rx.playerImprint.treasury += Math.round(impTotal * 0.15);
      rx.playerImprint.totalEarned += impTotal;
      addFeed({
        category: 'money',
        location: rx.playerImprint.name,
        title: `Imprint Roster Splits (+$${impTotal})`,
        body: `Collected royalty shares from ${rx.playerImprint.roster.filter((m) => m.status === 'active').length} signed artist(s).`,
        deltas: [{ label: `+$${impTotal} bank`, tone: 'blue' }],
      });
    }
  }

  // 5) DA Investigation Meter cooldown & RICO raids/indictments
  if (rx.daInvestigationMeter > 0) {
    if (p.heat < 20 && !p.wantedFugitive) {
      rx.daInvestigationMeter = Math.max(0, rx.daInvestigationMeter - 4);
    }
    if (rx.daInvestigationMeter >= 95 && !jailed) {
      rx.daIndictmentsCount += 1;
      rx.daInvestigationMeter = 50;
      p.heat = clamp(p.heat + 20, 0, 100);
      addBanner({ title: 'DA Grand Jury Alert', detail: 'Lyrics entered as RICO evidence!', tone: 'brick' });
      addFeed({
        category: 'conflict',
        location: 'District Attorney Office',
        title: 'RICO Indictment Warning — Self-Snitching',
        body: `Investigators subpoenaed studio stems and diss bars. Heat surged (+20). Any arrest now hits harder in court.`,
        deltas: [{ label: '+20 heat', tone: 'heat' }],
      });
    } else if (rx.daInvestigationMeter >= 75 && !jailed && rng() < 0.35) {
      rx.daRaidsCount += 1;
      rx.daInvestigationMeter = Math.max(40, rx.daInvestigationMeter - 12);
      const loss = Math.min(250, Math.max(0, Math.floor(p.cash * 0.15)));
      p.cash = Math.max(0, p.cash - loss);
      addFeed({
        category: 'conflict',
        location: 'Midnight Sound Studio',
        title: 'Studio Raided by DA Taskforce',
        body: `Hard drives seized during mixing.${loss > 0 ? ` Confiscated $${loss} studio cash.` : ''} Lay low on violent bars.`,
        deltas: loss > 0 ? [{ label: `-$${loss}`, tone: 'neg' }] : [],
      });
    }
  }

  // 6) Gradual sellout decay over time
  if (rx.selloutLevel > 0) {
    rx.selloutLevel = Math.max(0, rx.selloutLevel - 3);
  }

  // 7) Annual December The Whammies Awards Gala
  if (state.month === 12) {
    runWhammiesCeremony(state, rng, addFeed, addBanner);
  }
}

export function getMusicReduxRagBlurbs(state: GameState): Array<{ tag: string; text: string }> {
  if (!isMusicReduxActive(state) || !state.musicRedux) return [];
  const rx = state.musicRedux;
  const out: Array<{ tag: string; text: string }> = [];
  const bias = rx.sectorBiases[getActiveSectorKey(state)];
  if (bias) {
    out.push({ tag: 'SCENE', text: `${bias.cityRoot} sound wave: ${bias.subgenre} leads local trunks.` });
  }
  if (rx.daInvestigationMeter >= 60) {
    out.push({ tag: 'DA', text: `Rumors swirl that lyrics from ${getPlayerArtistName(state)} are on a prosecutor's desk.` });
  }
  if (rx.playerImprint && rx.playerImprint.roster.length > 0) {
    out.push({ tag: 'IMPRINT', text: `${rx.playerImprint.name} [${rx.playerImprint.tag}] pushing ${rx.playerImprint.roster.length} signed act(s).` });
  }
  if (rx.beefs.some((b) => !b.resolved && b.stage !== 'subliminals')) {
    const b = rx.beefs.find((x) => !x.resolved)!;
    out.push({ tag: 'BEEF', text: `${b.targetName} feud hits ${BEEF_STAGE_LABELS[b.stage]} — tensions boiling.` });
  }
  return out;
}

export function getMusicReduxReminders(state: GameState): ReminderItem[] {
  if (!isMusicReduxActive(state) || !state.musicRedux) return [];
  const rx = state.musicRedux;
  const items: ReminderItem[] = [];
  if (rx.pendingWhammyCeremony) {
    items.push({
      id: 'rem_mredux_whammies',
      label: `Whammies ${rx.pendingWhammyCeremony.year} results live`,
      detail: `${rx.pendingWhammyCeremony.plaquesWonCount} plaque(s) won`,
      severity: 'info',
      targetTab: 'self',
      targetSelfSubTab: 'ledger',
    });
  }
  if (rx.activeDynamicLabel?.activeShakedownAmount) {
    items.push({
      id: 'rem_mredux_shakedown',
      label: `Label shakedown ($${rx.activeDynamicLabel.activeShakedownAmount})`,
      detail: `${rx.activeDynamicLabel.bossName} waiting in Music Hub`,
      severity: 'warn',
      targetTab: 'self',
      targetSelfSubTab: 'ledger',
    });
  }
  if (rx.daInvestigationMeter >= 70) {
    items.push({
      id: 'rem_mredux_da',
      label: `DA lyrics meter high (${rx.daInvestigationMeter}%)`,
      detail: 'Cool off on violent diss bars',
      severity: 'warn',
      targetTab: 'self',
      targetSelfSubTab: 'ledger',
    });
  }
  return items;
}
