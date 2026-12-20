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

export interface CustomPacksBundle {
  version: 1;
  packName: string;
  updatedAt: string | null;
  namePools: CustomNamePools;
  cityPools: CustomCityPools;
  gangPools: CustomGangPools;
  customGangs: CustomGangTemplate[] | null;
}

export const DEFAULT_GANG_FULL_NAMES = [
  'Violet Nine',
  'Bone Crew',
  'Verde Block',
  'Brick Row',
  'Steel Tide',
  'Gold Crown',
  'Cinder Mob',
  'Harbor Boyz',
  'Sable Syndicate',
  'Lowline Posse',
  'Iron Ward',
  'Crimson Circle',
];

export const DEFAULT_GANG_PREFIXES = [
  'Violet',
  'Bone',
  'Verde',
  'Brick',
  'Steel',
  'Gold',
  'Cinder',
  'Iron',
  'Velvet',
  'Sable',
  'Copper',
  'Ash',
  'Harbor',
  'North',
  'South',
  'West',
  'East',
  'Crown',
  'Shadow',
  'Metro',
  'Crimson',
  'Silver',
  'Redbrick',
  'Midnight',
];

export const DEFAULT_GANG_SUFFIXES = [
  'Nine',
  'Crew',
  'Block',
  'Row',
  'Tide',
  'Crown',
  'Syndicate',
  'Mob',
  'Ward',
  'Runners',
  'Kings',
  'Cartel',
  'Circle',
  'Unit',
  'Posse',
  'Collective',
  'Front',
  'Line',
  'Boyz',
  'Alliance',
];

export const DEFAULT_GANG_VIBES = [
  'Disciplined · commercial nights',
  'Old-school · quiet money',
  'Tight family · turf loyalists',
  'Heavy hitters · high heat',
  'Downtown runners · cars',
  'Flashy · pawn & dice',
  'Freight gates · dockside tolls',
  'Midnight corners · heavy iron',
  'Studio fronts · loud whips',
  'Cutthroat ambush runners · overpass',
  'Section-8 stoops · corner hustle',
  'High-margin strip drops · laundered cash',
];

export const GANG_COLOR_SWATCHES = [
  '#7c5cbf',
  '#b83a44',
  '#2d8b6b',
  '#c46e31',
  '#356ca8',
  '#9e8b36',
  '#c94b7c',
  '#3b9ab2',
  '#6a9e3b',
  '#d14d2e',
  '#5661b3',
  '#b8893a',
];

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
      fullNames: [],
      prefixes: [],
      suffixes: [],
      vibes: [],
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
      fullNames: sanitizeWordList(r.gangPools?.fullNames, 200, 30),
      prefixes: sanitizeWordList(r.gangPools?.prefixes, 150, 20),
      suffixes: sanitizeWordList(r.gangPools?.suffixes, 150, 20),
      vibes: sanitizeWordList(r.gangPools?.vibes, 120, 70),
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
  return `${bundle.packName}: ${gangCount} fixed gangs · ${gangPoolCount} gang pool entries · ${nameCount} names · ${cityCount} city entries`;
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
      'customGangs' in parsed ||
      'packName' in parsed;
    if (!looksLikePack) {
      return {
        ok: false,
        error: 'JSON does not contain namePools, cityPools, gangPools, or customGangs fields.',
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

export function getEffectiveCityNamePresets(bundle?: CustomPacksBundle): string[] {
  const b = bundle ?? loadCustomPacks();
  return resolveNamePool(CITY_NAME_PRESETS, b.cityPools.cityNames, b.cityPools.mode);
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
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let base = '';
  if (words.length >= 2) {
    base = words.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
  } else if (words.length === 1) {
    base = words[0].toUpperCase().slice(0, 3);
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

export function generateRandomGangName(
  packs: CustomPacksBundle,
  usedNames: Set<string>,
  rng: () => number
): string {
  const gp = packs.gangPools;
  const fullPool = resolveNamePool(DEFAULT_GANG_FULL_NAMES, gp.fullNames, gp.mode);
  const prefPool = resolveNamePool(DEFAULT_GANG_PREFIXES, gp.prefixes, gp.mode);
  const suffPool = resolveNamePool(DEFAULT_GANG_SUFFIXES, gp.suffixes, gp.mode);

  const hasCustomFullOnly = gp.mode === 'override' && gp.fullNames.length > 0 && gp.prefixes.length === 0 && gp.suffixes.length === 0;
  const hasCustomParts = gp.prefixes.length > 0 && gp.suffixes.length > 0;

  for (let tries = 0; tries < 40; tries++) {
    let candidate = '';
    if (hasCustomFullOnly || (fullPool.length > 0 && !hasCustomParts && rng() < (gp.fullNames.length > 0 ? 0.55 : 0.3))) {
      candidate = fullPool[Math.floor(rng() * fullPool.length)] ?? 'Street Crew';
    } else if (prefPool.length > 0 && suffPool.length > 0) {
      const p = prefPool[Math.floor(rng() * prefPool.length)];
      const s = suffPool[Math.floor(rng() * suffPool.length)];
      candidate = p.toLowerCase() === s.toLowerCase() ? `${p} Mob` : `${p} ${s}`;
    } else if (fullPool.length > 0) {
      candidate = fullPool[Math.floor(rng() * fullPool.length)];
    } else {
      candidate = `Block ${Math.floor(1 + rng() * 99)}`;
    }
    const key = candidate.toLowerCase();
    if (!usedNames.has(key)) {
      usedNames.add(key);
      return candidate;
    }
  }
  const fallback = `${prefPool[0] ?? 'City'} Unit ${usedNames.size + 1}`;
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
  const minCount = clamp(gp.minCount, 2, 10);
  const maxCount = clamp(Math.max(minCount, gp.maxCount), minCount, 12);
  const count = minCount + Math.floor(rng() * (maxCount - minCount + 1));

  const vibePool = resolveNamePool(DEFAULT_GANG_VIBES, gp.vibes, gp.mode);
  const shuffledSwatches = [...GANG_COLOR_SWATCHES].sort(() => rng() - 0.5);
  const shuffledPatterns = [...GANG_PATTERN_OPTIONS].sort(() => rng() - 0.5);
  const shuffledInits = [...GANG_INITIATION_OPTIONS].sort(() => rng() - 0.5);

  const usedNames = new Set<string>();
  const usedTags = new Set<string>();
  const gangs: Gang[] = [];

  for (let i = 0; i < count; i++) {
    const name = generateRandomGangName(packs, usedNames, rng);
    const tag = deriveGangTag(name, usedTags, i);
    const color = shuffledSwatches[i % shuffledSwatches.length];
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
    const explicitAccent =
      rng() < 0.35 ? shuffledSwatches[(i + 4) % shuffledSwatches.length] : undefined;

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
      palette: buildPaletteFromColors(color, 'solid', explicitAccent),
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
