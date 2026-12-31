import { CITY_NAME_PRESETS, DEFAULT_GANGS } from './data';
import type { Gang, GangInitiationType, GangPalette } from './types';
import { clamp } from './utils';

export const CUSTOM_PACKS_STORAGE_KEY = 'block_to_brick_custom_packs_v1';

export type PoolMode = 'merge' | 'override';

export interface CustomNamePools {
  mode: PoolMode;
  maleFirst: string[];
  femaleFirst: string[];
  neutralFirst: string[];
  lastNames: string[];
  nicknames: string[];
  scarNicknames: string[];
}

export interface CustomCityPools {
  mode: PoolMode;
  cityNames: string[];
  waterNames: string[];
  districtNames: string[];
  streetNames: string[];
  aptLabels: string[];
}

export interface CustomGangPools {
  mode: PoolMode;
  rosterMode: 'random' | 'fixed';
  minCount: number;
  maxCount: number;
  /** When true (default), color words in crew names lock to matching hue families. */
  strictHueMatch?: boolean;
  fullNames: string[];
  prefixes: string[];
  suffixes: string[];
  vibes: string[];
}

export interface CustomGangTemplate {
  id: string;
  name: string;
  tag: string;
  vibe: string;
  color: string;
  accentColor?: string;
  pattern: Gang['pattern'];
  initiationType: GangInitiationType;
  aggression: number;
  heat?: number;
  leaderName?: string;
}

export interface CustomDialoguePools {
  mode: PoolMode;
  quotes: string[];
  rumors: string[];
  memories: string[];
  slangBro: string[];
  slangMoney: string[];
  slangCops: string[];
  slangBlock: string[];
  slangFight: string[];
  slangRespect: string[];
}

export interface CustomPacksBundle {
  version: 1;
  packName: string;
  updatedAt: string | null;
  namePools: CustomNamePools;
  cityPools: CustomCityPools;
  gangPools: CustomGangPools;
  dialoguePools?: CustomDialoguePools;
  customGangs: CustomGangTemplate[] | null;
}

export const DEFAULT_GANG_FULL_NAMES = [
  'Grape Street',
  'Black Mob',
  'Green Ave',
  'Red Block',
  'Navy Crew',
  'Gold Coast',
  'Westside Playas',
  'Eastside Mob',
  'Northside Crew',
  'Southside Boyz',
  'Harborline',
  '700 Block',
  '4th Ave Hustlers',
  '8th Street Kings',
  '3rd Ward Mob',
  'Dockside Crew',
  'Parkway Clique',
  'Mercer Family',
];

export const DEFAULT_GANG_PREFIXES = [
  'Grape',
  'Black',
  'Red',
  'Blue',
  'Green',
  'Gold',
  'Navy',
  'Royal',
  'Silver',
  'White',
  'Orange',
  'Pink',
  'Westside',
  'Eastside',
  'Northside',
  'Southside',
  'Harbor',
  'Dockside',
  'Parkway',
  'Mercer',
  'Hollis',
  'Oakside',
  'Midtown',
  'Lowline',
];

export const DEFAULT_GANG_SUFFIXES = [
  'Street',
  'Block',
  'Ave',
  'Mob',
  'Crew',
  'Boyz',
  'Family',
  'Clique',
  'Syndicate',
  'Cartel',
  'Kings',
  'Hustlers',
  'Runners',
  'Outfit',
  'Section',
  'Posse',
  'Nine',
  'Ward',
];

export const DEFAULT_GANG_VIBES = [
  'Disciplined · late nights',
  'Old-school · quiet money',
  'Tight family · turf loyalists',
  'Heavy hitters · high heat',
  'Downtown runners · cars',
  'Flashy · pawn & dice',
  'Freight gates · dockside tolls',
  'Late corners · heavy iron',
  'Studio fronts · loud whips',
  'Overpass runners · fast hands',
  'Project stoops · corner hustle',
  'Strip fronts · clean books',
];

export const GANG_COLOR_SWATCHES = [
  '#7e4bb8', // grape / purple
  '#b83a44', // red
  '#2d8a5b', // green
  '#c79232', // gold
  '#305a8c', // navy / blue
  '#c9587a', // pink
  '#cf6a2c', // orange
  '#2f323a', // black (high-contrast dark charcoal)
  '#7c8491', // grey / silver
  '#d2d4dc', // white (readable light neutral)
  '#2f8596', // teal blue
  '#9e2f3d', // maroon
];

export type ColorFamilyId =
  | 'red'
  | 'blue'
  | 'green'
  | 'purple'
  | 'black'
  | 'white'
  | 'grey'
  | 'gold'
  | 'orange'
  | 'pink';

export const SIMPLE_COLOR_HUE_FAMILIES: Record<ColorFamilyId, { keywords: string[]; swatches: string[] }> = {
  red: {
    keywords: ['red', 'crimson', 'maroon', 'blood', 'brick', 'ruby'],
    swatches: ['#b83a44', '#a82c38', '#9c2635', '#c84245'],
  },
  blue: {
    keywords: ['blue', 'navy', 'royal', 'cobalt', 'sky', 'teal'],
    swatches: ['#2e66a8', '#2c4f82', '#3568bd', '#2d7a8f'],
  },
  green: {
    keywords: ['green', 'pine', 'olive', 'emerald', 'mint', 'kelly'],
    swatches: ['#2d8a5b', '#2b7349', '#3f8a4b', '#28916a'],
  },
  purple: {
    keywords: ['grape', 'purple', 'plum', 'violet'],
    swatches: ['#7e4bb8', '#6c3fa3', '#8c52c9', '#6e3b82'],
  },
  black: {
    keywords: ['black', 'jet', 'midnight'],
    swatches: ['#2f323a', '#262930', '#383c47'],
  },
  white: {
    keywords: ['white', 'snow', 'ghost'],
    swatches: ['#d2d4dc', '#c5c9d4', '#dedfe5'],
  },
  grey: {
    keywords: ['grey', 'gray', 'silver', 'steel', 'iron', 'chrome', 'slate'],
    swatches: ['#7c8491', '#6a7482', '#8e96a3', '#5f6b7a'],
  },
  gold: {
    keywords: ['gold', 'yellow', 'amber'],
    swatches: ['#c79232', '#d1a334', '#b88228', '#cca03c'],
  },
  orange: {
    keywords: ['orange', 'rust', 'burnt'],
    swatches: ['#cf6a2c', '#d47431', '#bd5626'],
  },
  pink: {
    keywords: ['pink', 'rose'],
    swatches: ['#c9587a', '#d16b8c', '#b8496c'],
  },
};

const COLOR_TOKEN_TO_FAMILY = new Map<string, ColorFamilyId>();
for (const [fam, cfg] of Object.entries(SIMPLE_COLOR_HUE_FAMILIES) as Array<
  [ColorFamilyId, { keywords: string[]; swatches: string[] }]
>) {
  for (const kw of cfg.keywords) COLOR_TOKEN_TO_FAMILY.set(kw, fam);
}

/** Words excluded from default procedural generation to keep names grounded and non-corny. */
export const BANNED_SLOP_WORDS = new Set([
  'verde',
  'bone',
  'ash',
  'ivory',
  'sable',
  'copper',
  'cinder',
  'velvet',
  'obsidian',
  'onyx',
  'redbrick',
  'pewter',
  'ochre',
  'cerulean',
  'champagne',
  'alabaster',
  'ebony',
  'garnet',
  'amethyst',
  'terracotta',
  'sienna',
  'marrow',
  'halcyon',
  'caldera',
  'brim',
  'foundry',
]);

const GANG_STREET_NUMBERS = [
  '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th',
  '14th', '16th', '18th', '21st', '24th', '28th', '32nd', '35th', '42nd',
  '52nd', '63rd', '79th', '83rd', '92nd', '103rd', '112th', '125th',
];
const GANG_BLOCK_NUMBERS = ['100', '200', '300', '400', '500', '600', '700', '800', '900'];
const GANG_NUMBERED_NOUNS = ['Street', 'Ave', 'Block', 'Ward', 'Corner', 'Side', 'Mob', 'Crew', 'Boyz', 'Kings', 'Clique'];
const GANG_DIRECTION_ROOTS = ['Westside', 'Eastside', 'Northside', 'Southside', 'Uptown', 'Downtown', 'Midtown', 'Lowside'];
const GANG_LANDMARK_ROOTS = ['Harbor', 'Dockside', 'Parkway', 'Railside', 'Crosstown', 'Bridgeport', 'Broad St', 'Canal St', 'Oak Ct', 'Mercer Ave', 'Riverbank', 'Bayside', 'Hillside', 'Station'];
const GANG_DIR_NOUNS = ['Mob', 'Crew', 'Boyz', 'Playas', 'Family', 'Clique', 'Hustlers', 'Runners', 'Kings', 'Syndicate', 'Posse', 'Locs'];
const GANG_SIMPLE_COLORS = ['Red', 'Blue', 'Green', 'Grape', 'Black', 'Gold', 'Navy', 'Silver', 'Orange', 'Pink', 'White', 'Grey', 'Maroon', 'Royal'];
const GANG_COLOR_NOUNS = ['Street', 'Block', 'Ave', 'Mob', 'Crew', 'Side', 'Line', 'Nine', 'Family', 'Clique', 'Boyz'];
const GANG_HERITAGE_NAMES = ['Delgado', 'Vargas', 'Moretti', 'Reyes', 'Mercer', 'Hollis', 'Brooks', 'Navarro', 'Romano', 'Callahan', 'Sato', 'Bramwell', 'Kowalski', 'Vance', 'Salazar'];
const GANG_HERITAGE_NOUNS = ['Family', 'Cartel', 'Mob', 'Outfit', 'Syndicate', 'Crew', 'Collective'];
const GANG_SINGLE_IDENTITIES = ['Lowline', 'Harborline', 'Eastgate', 'Westgate', 'Southport', 'Northgate', 'Ironworks', 'Bridgeview', 'Railhead', 'Crossroad'];
const GANG_SPLINTER_SUFFIXES = ['Youngins', 'Section', 'Clique', 'Crew', 'Mob', 'Side', 'Boyz', 'Line', 'Set', 'Block'];

export function detectColorFamily(name: string): ColorFamilyId | null {
  const tokens = name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  for (const token of tokens) {
    const fam = COLOR_TOKEN_TO_FAMILY.get(token);
    if (fam) return fam;
  }
  return null;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, '#7e4bb8');
  const n = parseInt(clean.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

function computeHarmoniousAccent(primaryHex: string): string {
  const [r, g, b] = hexToRgbTuple(primaryHex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < 0.34) {
    // Dark colors (e.g. Black Mob) get crisp lighter steel/silver trim
    return rgbTupleToHex(r + (232 - r) * 0.45, g + (234 - g) * 0.45, b + (240 - b) * 0.45);
  }
  if (lum > 0.72) {
    // Bright colors (e.g. White crew) get crisp slate trim
    return rgbTupleToHex(r * 0.58, g * 0.58, b * 0.62);
  }
  // Mid tones get clean warm-lifted highlight inside the same family
  return rgbTupleToHex(r + (255 - r) * 0.34, g + (255 - g) * 0.34, b + (255 - b) * 0.34);
}

export function pickPaletteForGangName(
  name: string,
  rng: () => number,
  usedHexes: Set<string>,
  strictHueMatch = true,
  fallbackHex?: string
): { primary: string; accent: string; colorFamily: ColorFamilyId | null } {
  const fam = strictHueMatch ? detectColorFamily(name) : null;
  if (fam) {
    const swatches = SIMPLE_COLOR_HUE_FAMILIES[fam].swatches;
    const available = swatches.filter((s) => !usedHexes.has(s.toLowerCase()));
    const pool = available.length > 0 ? available : swatches;
    const primary = pool[Math.floor(rng() * pool.length)] ?? swatches[0];
    usedHexes.add(primary.toLowerCase());
    return {
      primary,
      accent: computeHarmoniousAccent(primary),
      colorFamily: fam,
    };
  }

  // No color keyword match (or strictHueMatch disabled): pick an unused high-contrast swatch
  const available = GANG_COLOR_SWATCHES.filter((s) => !usedHexes.has(s.toLowerCase()));
  const primary =
    available.length > 0
      ? available[Math.floor(rng() * available.length)]
      : fallbackHex
        ? normalizeHexColor(fallbackHex)
        : GANG_COLOR_SWATCHES[Math.floor(rng() * GANG_COLOR_SWATCHES.length)];
  usedHexes.add(primary.toLowerCase());
  return {
    primary,
    accent: computeHarmoniousAccent(primary),
    colorFamily: null,
  };
}

export function autoMatchTemplateColors(templates: CustomGangTemplate[]): {
  templates: CustomGangTemplate[];
  matchedCount: number;
} {
  const used = new Set<string>();
  let matchedCount = 0;
  const next = templates.map((tpl, idx) => {
    const fam = detectColorFamily(tpl.name);
    if (!fam) {
      used.add(normalizeHexColor(tpl.color).toLowerCase());
      return tpl;
    }
    const swatches = SIMPLE_COLOR_HUE_FAMILIES[fam].swatches;
    const available = swatches.filter((s) => !used.has(s.toLowerCase()));
    const primary = (available[0] ?? swatches[idx % swatches.length]).toLowerCase();
    used.add(primary);
    matchedCount++;
    return {
      ...tpl,
      color: primary,
      accentColor: computeHarmoniousAccent(primary),
    };
  });
  return { templates: next, matchedCount };
}

export const GANG_PATTERN_OPTIONS: Array<{ id: Gang['pattern']; label: string }> = [
  { id: 'diag', label: 'Diagonal' },
  { id: 'dot', label: 'Dots' },
  { id: 'cross', label: 'Cross' },
  { id: 'grid', label: 'Grid' },
  { id: 'slash', label: 'Slash' },
  { id: 'ring', label: 'Ring' },
];

export const GANG_INITIATION_OPTIONS: Array<{ id: GangInitiationType; label: string }> = [
  { id: 'jump_in', label: 'Jump-In' },
  { id: 'vouch', label: 'Vouch' },
  { id: 'clout', label: 'Clout' },
  { id: 'tax_run', label: 'Tax Run' },
];

let memoryPacksCache: CustomPacksBundle | null = null;

function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function normalizeHexColor(val: unknown, fallback = '#7c5cbf'): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeWordList(input: unknown, maxItems = 250, maxLen = 40): string[] {
  const rawArr = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[\n,;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawArr) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeLineList(input: unknown, maxItems = 200, maxLen = 160): string[] {
  const rawArr = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/\r?\n/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawArr) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function defaultCustomPacks(): CustomPacksBundle {
  return {
    version: 1,
    packName: 'Default Street Pack',
    updatedAt: null,
    namePools: {
      mode: 'merge',
      maleFirst: [],
      femaleFirst: [],
      neutralFirst: [],
      lastNames: [],
      nicknames: [],
      scarNicknames: [],
    },
    cityPools: {
      mode: 'merge',
      cityNames: [],
      waterNames: [],
      districtNames: [],
      streetNames: [],
      aptLabels: [],
    },
    gangPools: {
      mode: 'merge',
      rosterMode: 'random',
      minCount: 4,
      maxCount: 9,
      strictHueMatch: true,
      fullNames: [],
      prefixes: [],
      suffixes: [],
      vibes: [],
    },
    dialoguePools: {
      mode: 'merge',
      quotes: [],
      rumors: [],
      memories: [],
      slangBro: [],
      slangMoney: [],
      slangCops: [],
      slangBlock: [],
      slangFight: [],
      slangRespect: [],
    },
    customGangs: null,
  };
}

function normalizeGangTemplate(raw: unknown, idx: number): CustomGangTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Partial<CustomGangTemplate>;
  const name = typeof g.name === 'string' ? g.name.replace(/\s+/g, ' ').trim().slice(0, 28) : '';
  if (!name) return null;
  const rawTag = typeof g.tag === 'string' ? g.tag.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) : '';
  const tag = rawTag || name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || `G${idx + 1}`;
  const validPatterns: Gang['pattern'][] = ['diag', 'dot', 'cross', 'grid', 'slash', 'ring'];
  const pattern = validPatterns.includes(g.pattern as Gang['pattern'])
    ? (g.pattern as Gang['pattern'])
    : validPatterns[idx % validPatterns.length];
  const validInits: GangInitiationType[] = ['jump_in', 'vouch', 'clout', 'tax_run'];
  const initiationType = validInits.includes(g.initiationType as GangInitiationType)
    ? (g.initiationType as GangInitiationType)
    : 'vouch';
  const rawId = typeof g.id === 'string' ? g.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) : '';
  const id = rawId || `g${idx + 1}`;
  const color = normalizeHexColor(g.color, GANG_COLOR_SWATCHES[idx % GANG_COLOR_SWATCHES.length]);
  const accentColor = isValidHexColor(g.accentColor) ? normalizeHexColor(g.accentColor, color) : undefined;
  const aggression = typeof g.aggression === 'number' && Number.isFinite(g.aggression)
    ? clamp(Number(g.aggression.toFixed(2)), 0.1, 0.98)
    : 0.55;
  const heat = typeof g.heat === 'number' && Number.isFinite(g.heat)
    ? clamp(Math.round(g.heat), 0, 80)
    : undefined;
  const vibe = typeof g.vibe === 'string' ? g.vibe.trim().slice(0, 90) : 'Custom city crew.';
  const leaderName = typeof g.leaderName === 'string' && g.leaderName.trim()
    ? g.leaderName.trim().slice(0, 28)
    : undefined;

  return {
    id,
    name,
    tag,
    vibe: vibe || 'Custom city crew.',
    color,
    accentColor,
    pattern,
    initiationType,
    aggression,
    ...(heat !== undefined ? { heat } : {}),
    ...(leaderName ? { leaderName } : {}),
  };
}

export function normalizeCustomPacks(raw: unknown): CustomPacksBundle {
  const base = defaultCustomPacks();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<CustomPacksBundle>;

  const nameMode: PoolMode = r.namePools?.mode === 'override' ? 'override' : 'merge';
  const cityMode: PoolMode = r.cityPools?.mode === 'override' ? 'override' : 'merge';

  let customGangs: CustomGangTemplate[] | null = null;
  if (Array.isArray(r.customGangs)) {
    const seenIds = new Set<string>();
    const parsed: CustomGangTemplate[] = [];
    for (let i = 0; i < r.customGangs.length && parsed.length < 12; i++) {
      const tpl = normalizeGangTemplate(r.customGangs[i], i);
      if (!tpl) continue;
      let uniqueId = tpl.id;
      let suffix = 2;
      while (seenIds.has(uniqueId)) {
        uniqueId = `${tpl.id}_${suffix++}`;
      }
      seenIds.add(uniqueId);
      parsed.push({ ...tpl, id: uniqueId });
    }
    if (parsed.length > 0) customGangs = parsed;
  }

  const rawMin = typeof r.gangPools?.minCount === 'number' && Number.isFinite(r.gangPools.minCount)
    ? clamp(Math.round(r.gangPools.minCount), 2, 10)
    : 4;
  const rawMax = typeof r.gangPools?.maxCount === 'number' && Number.isFinite(r.gangPools.maxCount)
    ? clamp(Math.round(r.gangPools.maxCount), rawMin, 12)
    : clamp(Math.max(rawMin, 9), rawMin, 12);

  return {
    version: 1,
    packName: typeof r.packName === 'string' && r.packName.trim()
      ? r.packName.trim().slice(0, 40)
      : base.packName,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null,
    namePools: {
      mode: nameMode,
      maleFirst: sanitizeWordList(r.namePools?.maleFirst),
      femaleFirst: sanitizeWordList(r.namePools?.femaleFirst),
      neutralFirst: sanitizeWordList(r.namePools?.neutralFirst),
      lastNames: sanitizeWordList(r.namePools?.lastNames),
      nicknames: sanitizeWordList(r.namePools?.nicknames),
      scarNicknames: sanitizeWordList(r.namePools?.scarNicknames),
    },
    cityPools: {
      mode: cityMode,
      cityNames: sanitizeWordList(r.cityPools?.cityNames, 120, 32),
      waterNames: sanitizeWordList(r.cityPools?.waterNames, 120, 32),
      districtNames: sanitizeWordList(r.cityPools?.districtNames, 160, 36),
      streetNames: sanitizeWordList(r.cityPools?.streetNames, 200, 32),
      aptLabels: sanitizeWordList(r.cityPools?.aptLabels, 120, 36),
    },
    gangPools: {
      mode: r.gangPools?.mode === 'override' ? 'override' : 'merge',
      rosterMode: r.gangPools?.rosterMode === 'fixed' ? 'fixed' : 'random',
      minCount: rawMin,
      maxCount: rawMax,
      strictHueMatch: typeof r.gangPools?.strictHueMatch === 'boolean' ? r.gangPools.strictHueMatch : true,
      fullNames: sanitizeWordList(r.gangPools?.fullNames, 200, 30),
      prefixes: sanitizeWordList(r.gangPools?.prefixes, 150, 20),
      suffixes: sanitizeWordList(r.gangPools?.suffixes, 150, 20),
      vibes: sanitizeWordList(r.gangPools?.vibes, 120, 70),
    },
    dialoguePools: {
      mode: r.dialoguePools?.mode === 'override' ? 'override' : 'merge',
      quotes: sanitizeLineList(r.dialoguePools?.quotes, 200, 140),
      rumors: sanitizeLineList(r.dialoguePools?.rumors, 200, 150),
      memories: sanitizeLineList(r.dialoguePools?.memories, 100, 150),
      slangBro: sanitizeWordList(r.dialoguePools?.slangBro, 40, 24),
      slangMoney: sanitizeWordList(r.dialoguePools?.slangMoney, 40, 24),
      slangCops: sanitizeWordList(r.dialoguePools?.slangCops, 40, 24),
      slangBlock: sanitizeWordList(r.dialoguePools?.slangBlock, 40, 24),
      slangFight: sanitizeWordList(r.dialoguePools?.slangFight, 40, 24),
      slangRespect: sanitizeWordList(r.dialoguePools?.slangRespect, 40, 24),
    },
    customGangs,
  };
}

export function loadCustomPacks(): CustomPacksBundle {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CUSTOM_PACKS_STORAGE_KEY);
      if (raw) {
        const parsed = normalizeCustomPacks(JSON.parse(raw));
        memoryPacksCache = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore storage/parse failures
  }
  if (memoryPacksCache) return memoryPacksCache;
  const fresh = defaultCustomPacks();
  memoryPacksCache = fresh;
  return fresh;
}

export function saveCustomPacks(bundle: CustomPacksBundle): CustomPacksBundle {
  const normalized = normalizeCustomPacks({
    ...bundle,
    updatedAt: new Date().toISOString(),
  });
  memoryPacksCache = normalized;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_PACKS_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // ignore quota errors
  }
  return normalized;
}

export function resetCustomPacks(): CustomPacksBundle {
  const fresh = defaultCustomPacks();
  memoryPacksCache = fresh;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CUSTOM_PACKS_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  return fresh;
}

export function exportCustomPacksJson(bundle?: CustomPacksBundle): string {
  const target = bundle ?? loadCustomPacks();
  return JSON.stringify(target, null, 2);
}

export function summarizeCustomPacks(bundle: CustomPacksBundle): string {
  const np = bundle.namePools;
  const cp = bundle.cityPools;
  const gp = bundle.gangPools;
  const nameCount =
    np.maleFirst.length +
    np.femaleFirst.length +
    np.neutralFirst.length +
    np.lastNames.length +
    np.nicknames.length +
    np.scarNicknames.length;
  const cityCount =
    cp.cityNames.length +
    cp.waterNames.length +
    cp.districtNames.length +
    cp.streetNames.length +
    cp.aptLabels.length;
  const gangPoolCount = gp.fullNames.length + gp.prefixes.length + gp.suffixes.length + gp.vibes.length;
  const gangCount = bundle.customGangs ? bundle.customGangs.length : 0;
  const dp = bundle.dialoguePools;
  const dialogueCount = dp
    ? dp.quotes.length +
      dp.rumors.length +
      dp.memories.length +
      dp.slangBro.length +
      dp.slangMoney.length +
      dp.slangCops.length +
      dp.slangBlock.length +
      dp.slangFight.length +
      dp.slangRespect.length
    : 0;
  return `${bundle.packName}: ${gangCount} fixed gangs · ${gangPoolCount} gang pool entries · ${nameCount} names · ${cityCount} city entries${dialogueCount > 0 ? ` · ${dialogueCount} dialogue lines` : ''}`;
}

export function importCustomPacksJson(
  rawJson: string
): { ok: true; bundle: CustomPacksBundle; summary: string } | { ok: false; error: string } {
  try {
    const trimmed = rawJson.trim();
    if (!trimmed) return { ok: false, error: 'Pack JSON is empty.' };
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Expected a JSON object for custom pack.' };
    }
    const looksLikePack =
      'namePools' in parsed ||
      'cityPools' in parsed ||
      'gangPools' in parsed ||
      'dialoguePools' in parsed ||
      'customGangs' in parsed ||
      'packName' in parsed;
    if (!looksLikePack) {
      return {
        ok: false,
        error: 'JSON does not contain namePools, cityPools, gangPools, dialoguePools, or customGangs fields.',
      };
    }
    const bundle = saveCustomPacks(normalizeCustomPacks(parsed));
    return { ok: true, bundle, summary: summarizeCustomPacks(bundle) };
  } catch {
    return { ok: false, error: 'Could not parse JSON text.' };
  }
}

export function resolveNamePool(defaults: string[], custom: string[], mode: PoolMode): string[] {
  if (mode === 'override' && custom.length > 0) return custom;
  if (custom.length === 0) return defaults;
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const item of [...defaults, ...custom]) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

export const GEOGRAPHY_CITY_POOLS: Record<string, string[]> = {
  coastal_bay: [
    'Port Camden', 'Harborview', 'Bayview', 'Westport', 'Cape Harlow',
    'Port Mercer', 'Saltbrook', 'Bayside', 'Mariners Point', 'Eastport',
    'Southport', 'North Harbor', 'New Bedford', 'Point Claire', 'Harbor Springs',
    'Bay Harbor', 'San Mateo', 'Port Laurel',
  ],
  horizontal_river: [
    'Millbrook', 'Cedar Falls', 'Bridgeport', 'Redbank', 'Riverdale',
    'Oak Crossing', 'St. Clair', 'Westbank', 'Rockford', 'Plainview',
    'Ashford', 'Fort Mercer', 'Riverview', 'Broadwater', 'Southbridge',
    'Grand Crossing', 'Fairview', 'Brookside',
  ],
  vertical_river: [
    'Riverdale', 'Bridgeport', 'Westbank', 'Redbank', 'Millbrook',
    'Cedar Falls', 'Fort Mercer', 'Northbridge', 'Eastbank', 'Oak Crossing',
    'Plainview', 'Rockford', 'Brookside', 'Riverbend', 'Broadwater',
    'St. Clair', 'Grand Crossing', 'Springbank',
  ],
  diagonal_river: [
    'Oak Crossing', 'Redbank', 'Bridgeport', 'Millbrook', 'Riverbend',
    'Cedar Falls', 'Westbank', 'Ashford', 'Fort Mercer', 'Plainview',
    'Riverdale', 'Broadwater', 'Southbridge', 'Brookside', 'St. Clair',
    'Rockford', 'Fairview', 'Bridgewater',
  ],
  split_confluence: [
    'Twin Forks', 'Union Springs', 'Bridgewater', 'Fairmount', 'Crossroads',
    'Junction City', 'Two Creeks', 'Forkland', 'River Bend', 'Tri-City',
    'Mill Crossing', 'West Fork', 'South Fork', 'Grand Junction', 'Clear Fork',
    'Cedar Junction', 'Confluence', 'Oak Junction',
  ],
  central_lake: [
    'Silverlake', 'Clearwater', 'Lakeshore', 'Alder Basin', 'Mirror Lake',
    'Springdale', 'Pinehurst', 'Briarwood', 'Greenfield', 'Lakeview',
    'Cedar Lake', 'Oak Basin', 'Westlake', 'Northlake', 'Parkside',
    'Meadowbrook', 'Willow Creek', 'Lakewood',
  ],
  inland_corridor: [
    'Midland', 'Junction City', 'Crossroads', 'Plainview', 'Oakridge',
    'Highland', 'Railhead', 'Cedar Junction', 'Mesa Ridge', 'Granite City',
    'Prairie View', 'Red Rock', 'Centerville', 'Ironwood', 'Heartland',
    'Sunburst', 'Summit Park', 'Union City',
  ],
};

export function generateRealisticCityName(
  archetype: string | undefined,
  rng: () => number,
  bundle?: CustomPacksBundle
): string {
  const b = bundle ?? loadCustomPacks();
  const cp = b.cityPools;
  if (cp.mode === 'override' && cp.cityNames.length > 0) {
    return cp.cityNames[Math.floor(rng() * cp.cityNames.length)] ?? CITY_NAME_PRESETS[0];
  }
  const geoKey =
    archetype && archetype in GEOGRAPHY_CITY_POOLS
      ? archetype
      : Object.keys(GEOGRAPHY_CITY_POOLS)[Math.floor(rng() * Object.keys(GEOGRAPHY_CITY_POOLS).length)];
  const basePool = GEOGRAPHY_CITY_POOLS[geoKey] ?? CITY_NAME_PRESETS;
  const merged = resolveNamePool(basePool, cp.cityNames, cp.mode);
  const cleanPool = merged.filter((name) => {
    const tokens = name.toLowerCase().split(/\s+/);
    return !tokens.some((t) => BANNED_SLOP_WORDS.has(t));
  });
  const finalPool = cleanPool.length > 0 ? cleanPool : CITY_NAME_PRESETS;
  return finalPool[Math.floor(rng() * finalPool.length)] ?? CITY_NAME_PRESETS[0];
}

export function getEffectiveCityNamePresets(bundle?: CustomPacksBundle): string[] {
  const b = bundle ?? loadCustomPacks();
  const allGeo = Array.from(new Set(Object.values(GEOGRAPHY_CITY_POOLS).flat()));
  return resolveNamePool(allGeo.length > 0 ? allGeo : CITY_NAME_PRESETS, b.cityPools.cityNames, b.cityPools.mode);
}

export function buildPaletteFromColors(
  primaryHex: string,
  tagStyle: GangPalette['tagStyle'] = 'solid',
  explicitAccent?: string
): GangPalette {
  const clean = normalizeHexColor(primaryHex, '#7c5cbf');
  const n = parseInt(clean.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const toHex = (nr: number, ng: number, nb: number) =>
    `#${[nr, ng, nb]
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')}`;
  const secondary = toHex(r * 0.72, g * 0.72, b * 0.72);
  const accent = isValidHexColor(explicitAccent)
    ? normalizeHexColor(explicitAccent, clean)
    : toHex(r + (255 - r) * 0.35, g + (255 - g) * 0.35, b + (255 - b) * 0.35);
  return {
    primary: clean,
    secondary,
    accent,
    tagStyle,
  };
}

export function gangsToTemplates(gangs: Gang[]): CustomGangTemplate[] {
  return gangs.map((g, idx) => ({
    id: g.id || `g${idx + 1}`,
    name: g.name,
    tag: g.tag,
    vibe: g.vibe,
    color: normalizeHexColor(g.color, GANG_COLOR_SWATCHES[idx % GANG_COLOR_SWATCHES.length]),
    accentColor: g.palette?.accent ? normalizeHexColor(g.palette.accent, g.color) : undefined,
    pattern: g.pattern,
    initiationType: g.initiationType,
    aggression: clamp(Number((g.aggression ?? 0.55).toFixed(2)), 0.1, 0.98),
    heat: clamp(Math.round(g.heat ?? 15), 0, 80),
    leaderName: g.leaderName,
  }));
}

export function defaultGangTemplates(): CustomGangTemplate[] {
  return DEFAULT_GANGS.map((g) => ({
    id: g.id,
    name: g.name,
    tag: g.tag,
    vibe: g.vibe,
    color: g.color,
    pattern: g.pattern,
    initiationType: g.initiationType,
    aggression: 0.55,
    heat: 15,
  }));
}

export function deriveGangTag(name: string, usedTags: Set<string>, index: number): string {
  const rawWords = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const words = rawWords.filter((w, i) => !(i === 0 && w.toLowerCase() === 'the' && rawWords.length > 1));

  let base = '';
  if (words.length >= 2 && /^\d{3}$/.test(words[0])) {
    // e.g. "700 Block" -> "700"
    base = words[0];
  } else if (words.length >= 2 && /^\d+(st|nd|rd|th)$/i.test(words[0])) {
    // e.g. "14th Ave Locs" -> "14AL", "8th Street" -> "8S"
    const num = words[0].replace(/\D/g, '').slice(0, 2);
    const rest = words.slice(1).map((w) => w[0]).join('').toUpperCase();
    base = `${num}${rest}`.slice(0, 4);
  } else if (words.length >= 2) {
    base = words.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
  } else if (words.length === 1) {
    const w = words[0].toUpperCase();
    base = w.length <= 4 ? w : w.slice(0, 3);
  }
  if (!base || base.length < 2) base = `G${index + 1}`;
  let candidate = base.slice(0, 4);
  let suffix = 2;
  while (usedTags.has(candidate)) {
    candidate = `${base.slice(0, 2)}${suffix++}`.slice(0, 4);
  }
  usedTags.add(candidate);
  return candidate;
}

type GangNameTemplateKind = 'numbered' | 'directional' | 'color' | 'heritage' | 'single' | 'custom_full' | 'custom_pair';

interface RosterScoreContext {
  usedNames: Set<string>;
  usedFirstWords: Set<string>;
  suffixCounts: Map<string, number>;
  kindCounts: Map<GangNameTemplateKind, number>;
  strictCustomOnly: boolean;
}

function createRosterContext(usedNames: Set<string>, strictCustomOnly = false): RosterScoreContext {
  const usedFirstWords = new Set<string>();
  const suffixCounts = new Map<string, number>();
  for (const n of usedNames) {
    const parts = n.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (parts.length > 0) usedFirstWords.add(parts[0]);
    if (parts.length >= 2) {
      const last = parts[parts.length - 1];
      suffixCounts.set(last, (suffixCounts.get(last) ?? 0) + 1);
    }
  }
  return {
    usedNames,
    usedFirstWords,
    suffixCounts,
    kindCounts: new Map(),
    strictCustomOnly,
  };
}

function scoreGangNameCandidate(
  candidate: string,
  kind: GangNameTemplateKind,
  ctx: RosterScoreContext
): number {
  const cleaned = candidate.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length < 4 || cleaned.length > 24) return -1000;

  const lower = cleaned.toLowerCase();
  if (ctx.usedNames.has(lower)) return -1000;

  const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 3) return -1000;

  // Reject duplicate or near-duplicate tokens inside one name (e.g. "Crown Crown", "Street Ave")
  const uniqueTokens = new Set(tokens);
  if (uniqueTokens.size < tokens.length) return -1000;
  const roadTypes = new Set(['street', 'st', 'ave', 'avenue', 'blvd', 'block', 'road', 'rd']);
  let roadCount = 0;
  for (const t of tokens) if (roadTypes.has(t)) roadCount++;
  if (roadCount > 1) return -1000;

  // Reject banned slop words in non-override default generation
  if (!ctx.strictCustomOnly && tokens.some((t) => BANNED_SLOP_WORDS.has(t))) {
    return -1000;
  }

  let score = 60;

  // Crisp cadence bonus (2 words sweet spot; 1 or 3 words fine sparingly)
  if (tokens.length === 2) score += 16;
  else if (tokens.length === 3) score += 8;
  else score += 4;

  // Readable length bonus for map badges and mobile pills
  if (cleaned.length >= 7 && cleaned.length <= 16) score += 12;
  else if (cleaned.length > 20) score -= 14;

  // Prevent repeated first word inside the same city roster
  const firstWord = tokens[0];
  if (ctx.usedFirstWords.has(firstWord)) score -= 55;

  // Prevent overusing the same trailing word across a city
  if (tokens.length >= 2) {
    const lastWord = tokens[tokens.length - 1];
    const lastCount = ctx.suffixCounts.get(lastWord) ?? 0;
    if (lastCount >= 2) score -= 45;
    else if (lastCount === 1) score -= 16;
  }

  // Enforce versatile regional diversity across templates
  const kindCount = ctx.kindCounts.get(kind) ?? 0;
  if (kind === 'color' && kindCount >= 2) score -= 36;
  else if (kind === 'numbered' && kindCount >= 2) score -= 28;
  else if (kind === 'single' && kindCount >= 1) score -= 35;
  else if (kind === 'heritage' && kindCount >= 2) score -= 32;
  else if (kind === 'directional' && kindCount >= 2) score -= 24;
  else if (kindCount === 0) score += 14;

  // Bonus when a color word is paired with a natural street noun (not heritage clash)
  const fam = detectColorFamily(cleaned);
  if (fam && !ctx.strictCustomOnly) {
    if (kind === 'color') score += 10;
    if (tokens.length === 1) score -= 25;
  }

  return score;
}

function recordCandidateInContext(candidate: string, kind: GangNameTemplateKind, ctx: RosterScoreContext) {
  const lower = candidate.toLowerCase();
  ctx.usedNames.add(lower);
  const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.length > 0) ctx.usedFirstWords.add(tokens[0]);
  if (tokens.length >= 2) {
    const last = tokens[tokens.length - 1];
    ctx.suffixCounts.set(last, (ctx.suffixCounts.get(last) ?? 0) + 1);
  }
  ctx.kindCounts.set(kind, (ctx.kindCounts.get(kind) ?? 0) + 1);
}

function rollRawGangCandidate(
  packs: CustomPacksBundle,
  rng: () => number
): { name: string; kind: GangNameTemplateKind } {
  const gp = packs.gangPools;
  const isOverride = gp.mode === 'override';
  const hasCustomFull = gp.fullNames.length > 0;
  const hasCustomParts = gp.prefixes.length > 0 && gp.suffixes.length > 0;

  if (isOverride) {
    if (hasCustomFull && !hasCustomParts) {
      return {
        name: gp.fullNames[Math.floor(rng() * gp.fullNames.length)] ?? 'Street Crew',
        kind: 'custom_full',
      };
    }
    if (hasCustomParts && !hasCustomFull) {
      const p = gp.prefixes[Math.floor(rng() * gp.prefixes.length)];
      const s = gp.suffixes[Math.floor(rng() * gp.suffixes.length)];
      return { name: `${p} ${s}`, kind: 'custom_pair' };
    }
    if (hasCustomFull && hasCustomParts) {
      if (rng() < 0.55) {
        return {
          name: gp.fullNames[Math.floor(rng() * gp.fullNames.length)],
          kind: 'custom_full',
        };
      }
      const p = gp.prefixes[Math.floor(rng() * gp.prefixes.length)];
      const s = gp.suffixes[Math.floor(rng() * gp.suffixes.length)];
      return { name: `${p} ${s}`, kind: 'custom_pair' };
    }
  }

  // Merge mode: fold custom pack words cleanly into candidate rolls
  if (hasCustomFull && rng() < 0.28) {
    return {
      name: gp.fullNames[Math.floor(rng() * gp.fullNames.length)],
      kind: 'custom_full',
    };
  }
  if (hasCustomParts && rng() < 0.24) {
    const p = gp.prefixes[Math.floor(rng() * gp.prefixes.length)];
    const s = gp.suffixes[Math.floor(rng() * gp.suffixes.length)];
    return { name: `${p} ${s}`, kind: 'custom_pair' };
  }

  const roll = rng();
  if (roll < 0.26) {
    // Numbered street / block set (East/West/Midwest staple)
    if (rng() < 0.28) {
      const block = GANG_BLOCK_NUMBERS[Math.floor(rng() * GANG_BLOCK_NUMBERS.length)];
      const tail = rng() < 0.65 ? 'Block' : rng() < 0.5 ? 'Crew' : 'Boyz';
      return { name: `${block} ${tail}`, kind: 'numbered' };
    }
    const ord = GANG_STREET_NUMBERS[Math.floor(rng() * GANG_STREET_NUMBERS.length)];
    const noun = GANG_NUMBERED_NOUNS[Math.floor(rng() * GANG_NUMBERED_NOUNS.length)];
    if ((noun === 'Street' || noun === 'Ave') && rng() < 0.45) {
      const tagTail = ['Mob', 'Crew', 'Kings', 'Boyz', 'Locs'][Math.floor(rng() * 5)];
      return { name: `${ord} ${noun} ${tagTail}`, kind: 'numbered' };
    }
    return { name: `${ord} ${noun}`, kind: 'numbered' };
  }
  if (roll < 0.52) {
    // Directional / landmark crew
    const useDir = rng() < 0.52;
    const root = useDir
      ? GANG_DIRECTION_ROOTS[Math.floor(rng() * GANG_DIRECTION_ROOTS.length)]
      : GANG_LANDMARK_ROOTS[Math.floor(rng() * GANG_LANDMARK_ROOTS.length)];
    const noun = GANG_DIR_NOUNS[Math.floor(rng() * GANG_DIR_NOUNS.length)];
    return { name: `${root} ${noun}`, kind: 'directional' };
  }
  if (roll < 0.74) {
    // Simple color-named set (hue locked when strictHueMatch is true!)
    const col = GANG_SIMPLE_COLORS[Math.floor(rng() * GANG_SIMPLE_COLORS.length)];
    const noun = GANG_COLOR_NOUNS[Math.floor(rng() * GANG_COLOR_NOUNS.length)];
    return { name: `${col} ${noun}`, kind: 'color' };
  }
  if (roll < 0.90) {
    // Heritage / organized syndicate / family
    const fam = GANG_HERITAGE_NAMES[Math.floor(rng() * GANG_HERITAGE_NAMES.length)];
    const noun = GANG_HERITAGE_NOUNS[Math.floor(rng() * GANG_HERITAGE_NOUNS.length)];
    return { name: `${fam} ${noun}`, kind: 'heritage' };
  }
  // Rare punchy single-word identity
  return {
    name: GANG_SINGLE_IDENTITIES[Math.floor(rng() * GANG_SINGLE_IDENTITIES.length)],
    kind: 'single',
  };
}

export function generateRandomGangName(
  packs: CustomPacksBundle,
  usedNames: Set<string>,
  rng: () => number,
  sharedCtx?: RosterScoreContext
): string {
  const gp = packs.gangPools;
  const strictCustomOnly = gp.mode === 'override' && (gp.fullNames.length > 0 || (gp.prefixes.length > 0 && gp.suffixes.length > 0));
  const ctx = sharedCtx ?? createRosterContext(usedNames, strictCustomOnly);

  const candidates: Array<{ name: string; kind: GangNameTemplateKind; score: number }> = [];
  for (let i = 0; i < 20; i++) {
    const raw = rollRawGangCandidate(packs, rng);
    const score = scoreGangNameCandidate(raw.name, raw.kind, ctx);
    if (score > -500) {
      candidates.push({ ...raw, score });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const topScore = candidates[0].score;
    const topTier = candidates.filter((c) => c.score >= topScore - 10).slice(0, 5);
    const chosen = topTier[Math.floor(rng() * topTier.length)] ?? candidates[0];
    recordCandidateInContext(chosen.name, chosen.kind, ctx);
    return chosen.name;
  }

  // Safe fallback if a tiny custom override pool is exhausted
  const fallbackBase =
    gp.mode === 'override' && gp.fullNames.length > 0
      ? gp.fullNames[Math.floor(rng() * gp.fullNames.length)]
      : `${GANG_BLOCK_NUMBERS[Math.floor(rng() * GANG_BLOCK_NUMBERS.length)]} Block`;
  let fallback = fallbackBase;
  let seq = 2;
  while (usedNames.has(fallback.toLowerCase())) {
    fallback = `${fallbackBase} ${seq++}`;
  }
  recordCandidateInContext(fallback, 'numbered', ctx);
  return fallback;
}

export function generateDistrictAnchoredGangName(
  districtName: string,
  usedNames: Set<string>,
  rng: () => number,
  mode: 'splinter' | 'vacuum'
): string {
  const cleanDist = districtName.replace(/\s+(District|Projects|Estates|Commons|Yards|Flats|Core|Plaza|Strip)$/i, '').trim();
  const shortDist = cleanDist.split(/\s+/).slice(0, 2).join(' ') || 'Central';
  const leadWord = shortDist.split(/\s+/)[0] || 'Central';
  const ctx = createRosterContext(usedNames, false);
  const dirs = ['North', 'South', 'East', 'West'];
  const vacuumNouns = ['Crew', 'Mob', 'Hustlers', 'Boyz', 'Clique', 'Block', 'Syndicate', 'Runners'];

  const candidates: Array<{ name: string; kind: GangNameTemplateKind; score: number }> = [];
  for (let i = 0; i < 16; i++) {
    let cand = '';
    if (mode === 'splinter') {
      const r = rng();
      if (r < 0.45) {
        cand = `${leadWord} ${GANG_SPLINTER_SUFFIXES[Math.floor(rng() * GANG_SPLINTER_SUFFIXES.length)]}`;
      } else if (r < 0.78) {
        cand = `${dirs[Math.floor(rng() * dirs.length)]} ${leadWord}`;
      } else {
        cand = `${shortDist} ${GANG_SPLINTER_SUFFIXES[Math.floor(rng() * GANG_SPLINTER_SUFFIXES.length)]}`;
      }
    } else {
      const r = rng();
      if (r < 0.55) {
        cand = `${leadWord} ${vacuumNouns[Math.floor(rng() * vacuumNouns.length)]}`;
      } else if (r < 0.85) {
        cand = `${shortDist} ${vacuumNouns[Math.floor(rng() * vacuumNouns.length)]}`;
      } else {
        cand = `${GANG_BLOCK_NUMBERS[Math.floor(rng() * GANG_BLOCK_NUMBERS.length)]} Block`;
      }
    }
    const score = scoreGangNameCandidate(cand, 'directional', ctx);
    if (score > -500) candidates.push({ name: cand, kind: 'directional', score });
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[Math.floor(rng() * Math.min(3, candidates.length))];
    usedNames.add(chosen.name.toLowerCase());
    return chosen.name;
  }
  const fallback = `${leadWord} Set ${usedNames.size + 1}`;
  usedNames.add(fallback.toLowerCase());
  return fallback;
}

export function generateProceduralGangs(
  rng: () => number,
  rollLeaderFn: () => string,
  explicitPacks?: CustomPacksBundle
): Gang[] {
  const packs = explicitPacks ?? loadCustomPacks();
  const gp = packs.gangPools;
  const strictHueMatch = gp.strictHueMatch !== false;
  const minCount = clamp(gp.minCount, 2, 10);
  const maxCount = clamp(Math.max(minCount, gp.maxCount), minCount, 12);
  const count = minCount + Math.floor(rng() * (maxCount - minCount + 1));

  const vibePool = resolveNamePool(DEFAULT_GANG_VIBES, gp.vibes, gp.mode);
  const shuffledPatterns = [...GANG_PATTERN_OPTIONS].sort(() => rng() - 0.5);
  const shuffledInits = [...GANG_INITIATION_OPTIONS].sort(() => rng() - 0.5);

  const usedNames = new Set<string>();
  const usedTags = new Set<string>();
  const usedHexes = new Set<string>();
  const strictCustomOnly = gp.mode === 'override' && (gp.fullNames.length > 0 || (gp.prefixes.length > 0 && gp.suffixes.length > 0));
  const ctx = createRosterContext(usedNames, strictCustomOnly);
  const gangs: Gang[] = [];

  for (let i = 0; i < count; i++) {
    const name = generateRandomGangName(packs, usedNames, rng, ctx);
    const tag = deriveGangTag(name, usedTags, i);
    const { primary: color, accent: matchedAccent } = pickPaletteForGangName(
      name,
      rng,
      usedHexes,
      strictHueMatch
    );
    const pattern = shuffledPatterns[i % shuffledPatterns.length].id;
    const initiationType = shuffledInits[Math.floor(rng() * shuffledInits.length)].id;
    const aggression = Number((0.25 + rng() * 0.65).toFixed(2));
    const cohesion = Number((0.52 + rng() * 0.42).toFixed(2));
    const strength = 34 + Math.floor(rng() * 44);
    const treasury = 1200 + Math.floor(rng() * 2600);
    const heat = 6 + Math.floor(rng() * 34);
    const relationRoll = rng();
    const relation = relationRoll < 0.2 ? 12 + Math.floor(rng() * 14) : relationRoll > 0.72 ? -(12 + Math.floor(rng() * 22)) : Math.floor((rng() - 0.5) * 14);
    const grudge = relation <= -18 ? 'beef' : relation <= -10 ? 'tension' : 'none';
    const vibe = vibePool[Math.floor(rng() * vibePool.length)] ?? 'Holding corners.';

    gangs.push({
      id: `g${i + 1}`,
      name,
      tag,
      vibe,
      color,
      pattern,
      initiationType,
      strength,
      treasury,
      aggression,
      cohesion,
      relations: {},
      heat,
      relation,
      grudge,
      lastMove: 'Holding blocks steady.',
      leaderName: rollLeaderFn(),
      shotCallerTurnsDown: 0,
      isActive: true,
      palette: buildPaletteFromColors(color, 'solid', matchedAccent),
    });
  }

  return gangs;
}

export function hydrateTemplatesToGangs(
  templates: CustomGangTemplate[],
  rng: () => number,
  rollLeaderFn: () => string
): Gang[] {
  return templates.map((tpl, i) => {
    const color = normalizeHexColor(tpl.color, GANG_COLOR_SWATCHES[i % GANG_COLOR_SWATCHES.length]);
    return {
      id: tpl.id || `g${i + 1}`,
      name: tpl.name,
      tag: tpl.tag,
      vibe: tpl.vibe || 'Street crew.',
      color,
      pattern: tpl.pattern,
      initiationType: tpl.initiationType,
      strength: 42 + Math.floor(rng() * 32),
      treasury: 1800 + Math.floor(rng() * 1800),
      aggression: clamp(Number((tpl.aggression ?? 0.55).toFixed(2)), 0.1, 0.98),
      cohesion: Number((0.65 + rng() * 0.28).toFixed(2)),
      relations: {},
      heat: tpl.heat ?? 10 + Math.floor(rng() * 18),
      relation: i === 2 ? 12 : i === 3 ? -16 : 0,
      grudge: i === 3 ? 'beef' : 'none',
      lastMove: 'Holding blocks steady.',
      leaderName: tpl.leaderName?.trim() || rollLeaderFn(),
      shotCallerTurnsDown: 0,
      isActive: true,
      palette: buildPaletteFromColors(color, 'solid', tpl.accentColor),
    };
  });
}
