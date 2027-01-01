import { HAIR_STYLES } from './data';
import type { FacialHair, Gender, HairStyle } from './types';

export type HairToneRole = 'dark' | 'mid' | 'hi' | 'deep' | 'fade' | 'gold' | 'goldHi' | 'tie' | 'tieHi';

export interface HairPixelSpan {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: HairToneRole;
}

export type CustomHairId = `custom_${string}`;

export interface CustomHairStyleDef {
  id: CustomHairId;
  name: string;
  genderPool: 'man' | 'woman' | 'unisex';
  capBehavior: 'hide_top' | 'keep';
  backSpans: HairPixelSpan[];
  frontSpans: HairPixelSpan[];
  createdAt: number;
}

export const PORTRAIT_GRID_SIZE = 48;
export const CUSTOM_HAIRS_STORAGE_KEY = 'btb_custom_hairs_v1';
export const CUSTOM_FACIALS_STORAGE_KEY = 'btb_custom_facials_v1';
export const BUILTIN_HAIR_OVERRIDES_STORAGE_KEY = 'btb_hair_overrides_v1';

export interface BuiltInHairOverride {
  id: HairStyle;
  capBehavior: 'hide_top' | 'keep';
  backSpans: HairPixelSpan[];
  frontSpans: HairPixelSpan[];
  updatedAt: number;
}

const BUILTIN_HAIR_ID_SET = new Set<string>(HAIR_STYLES);

export function isBuiltInHairStyleId(style: string | undefined | null): style is HairStyle {
  return typeof style === 'string' && BUILTIN_HAIR_ID_SET.has(style);
}

export type HairGrid = (HairToneRole | null)[][];

export function isCustomHairStyleId(style: string | undefined | null): style is CustomHairId {
  return typeof style === 'string' && style.startsWith('custom_');
}

export function createEmptyHairGrid(): HairGrid {
  return Array.from({ length: PORTRAIT_GRID_SIZE }, () =>
    Array.from({ length: PORTRAIT_GRID_SIZE }, () => null)
  );
}

export function cloneHairGrid(grid: HairGrid): HairGrid {
  return grid.map((row) => [...row]);
}

/**
 * Compresses a 48x48 HairGrid into compact rectangular HairPixelSpan strips
 * (row-merged horizontally, then stacked identically vertically).
 */
export function compressGridToSpans(grid: HairGrid): HairPixelSpan[] {
  const rowRuns: HairPixelSpan[] = [];
  for (let y = 0; y < PORTRAIT_GRID_SIZE; y++) {
    const row = grid[y];
    if (!row) continue;
    let x = 0;
    while (x < PORTRAIT_GRID_SIZE) {
      const tone = row[x];
      if (!tone) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < PORTRAIT_GRID_SIZE && row[x + w] === tone) {
        w++;
      }
      rowRuns.push({ x, y, w, h: 1, tone });
      x += w;
    }
  }

  // Merge vertically adjacent runs with identical x, w, and tone
  const merged: HairPixelSpan[] = [];
  for (const run of rowRuns) {
    const prev = merged.find(
      (m) => m.x === run.x && m.w === run.w && m.tone === run.tone && m.y + m.h === run.y
    );
    if (prev) {
      prev.h += 1;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

export function expandSpansToGrid(spans: HairPixelSpan[]): HairGrid {
  const grid = createEmptyHairGrid();
  for (const sp of spans) {
    const x0 = Math.max(0, Math.round(sp.x));
    const y0 = Math.max(0, Math.round(sp.y));
    const x1 = Math.min(PORTRAIT_GRID_SIZE, Math.round(sp.x + sp.w));
    const y1 = Math.min(PORTRAIT_GRID_SIZE, Math.round(sp.y + sp.h));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        grid[y][x] = sp.tone;
      }
    }
  }
  return grid;
}

function sanitizeHairSpans(arr: unknown): HairPixelSpan[] {
  if (!Array.isArray(arr)) return [];
  const out: HairPixelSpan[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const tone = s.tone;
    if (
      tone !== 'dark' &&
      tone !== 'mid' &&
      tone !== 'hi' &&
      tone !== 'deep' &&
      tone !== 'fade' &&
      tone !== 'gold' &&
      tone !== 'goldHi' &&
      tone !== 'tie' &&
      tone !== 'tieHi'
    ) continue;
    const x = Number(s.x);
    const y = Number(s.y);
    const w = Number(s.w);
    const h = Number(s.h);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) continue;
    if (w <= 0 || h <= 0) continue;
    out.push({
      x: Math.max(0, Math.min(47, Math.round(x))),
      y: Math.max(0, Math.min(47, Math.round(y))),
      w: Math.max(1, Math.min(48, Math.round(w))),
      h: Math.max(1, Math.min(48, Math.round(h))),
      tone,
    });
  }
  return out;
}

export function sanitizeBuiltInHairOverride(
  styleKey: string,
  raw: unknown
): BuiltInHairOverride | null {
  if (!isBuiltInHairStyleId(styleKey) || !raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const capBehavior = obj.capBehavior === 'keep' ? 'keep' : 'hide_top';
  const backSpans = sanitizeHairSpans(obj.backSpans);
  const frontSpans = sanitizeHairSpans(obj.frontSpans);
  if (backSpans.length === 0 && frontSpans.length === 0) return null;
  return {
    id: styleKey,
    capBehavior,
    backSpans,
    frontSpans,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };
}

let builtInOverridesCache: Partial<Record<HairStyle, BuiltInHairOverride>> | null = null;

function persistBuiltInOverrides(map: Partial<Record<HairStyle, BuiltInHairOverride>>): void {
  builtInOverridesCache = { ...map };
  if (typeof localStorage !== 'undefined') {
    try {
      if (Object.keys(map).length === 0) {
        localStorage.removeItem(BUILTIN_HAIR_OVERRIDES_STORAGE_KEY);
      } else {
        localStorage.setItem(BUILTIN_HAIR_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
      }
    } catch {
      // Ignore quota / restricted storage errors gracefully
    }
  }
}

export function loadBuiltInHairOverrides(): Partial<Record<HairStyle, BuiltInHairOverride>> {
  if (builtInOverridesCache !== null) return builtInOverridesCache;
  if (typeof localStorage === 'undefined') {
    builtInOverridesCache = {};
    return builtInOverridesCache;
  }
  try {
    const raw = localStorage.getItem(BUILTIN_HAIR_OVERRIDES_STORAGE_KEY);
    if (!raw) {
      builtInOverridesCache = {};
      return builtInOverridesCache;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      builtInOverridesCache = {};
      return builtInOverridesCache;
    }
    const clean: Partial<Record<HairStyle, BuiltInHairOverride>> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const entry = sanitizeBuiltInHairOverride(k, v);
      if (entry) clean[entry.id] = entry;
    }
    builtInOverridesCache = clean;
    return builtInOverridesCache;
  } catch {
    builtInOverridesCache = {};
    return builtInOverridesCache;
  }
}

export function getBuiltInHairOverride(style: HairStyle | undefined | null): BuiltInHairOverride | null {
  if (!style || !isBuiltInHairStyleId(style)) return null;
  return loadBuiltInHairOverrides()[style] ?? null;
}

export function saveBuiltInHairOverride(
  style: HairStyle,
  data: {
    capBehavior: 'hide_top' | 'keep';
    backSpans: HairPixelSpan[];
    frontSpans: HairPixelSpan[];
    updatedAt?: number;
  }
): Partial<Record<HairStyle, BuiltInHairOverride>> {
  if (!isBuiltInHairStyleId(style)) return loadBuiltInHairOverrides();
  const current = { ...loadBuiltInHairOverrides() };
  current[style] = {
    id: style,
    capBehavior: data.capBehavior,
    backSpans: data.backSpans,
    frontSpans: data.frontSpans,
    updatedAt: data.updatedAt ?? Date.now(),
  };
  persistBuiltInOverrides(current);
  return { ...current };
}

export function replaceAllBuiltInHairOverrides(
  map: Partial<Record<HairStyle, BuiltInHairOverride>>
): Partial<Record<HairStyle, BuiltInHairOverride>> {
  const clean: Partial<Record<HairStyle, BuiltInHairOverride>> = {};
  for (const [k, v] of Object.entries(map)) {
    const entry = sanitizeBuiltInHairOverride(k, v);
    if (entry) clean[entry.id] = entry;
  }
  persistBuiltInOverrides(clean);
  return { ...clean };
}

export function resetBuiltInHairOverride(style: HairStyle): Partial<Record<HairStyle, BuiltInHairOverride>> {
  const current = { ...loadBuiltInHairOverrides() };
  delete current[style];
  persistBuiltInOverrides(current);
  return { ...current };
}

export function resetAllBuiltInHairOverrides(): Partial<Record<HairStyle, BuiltInHairOverride>> {
  persistBuiltInOverrides({});
  return {};
}

export function sanitizeCustomHairDef(raw: unknown): CustomHairStyleDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const idRaw = typeof obj.id === 'string' && obj.id.startsWith('custom_') ? obj.id : '';
  const nameRaw = typeof obj.name === 'string' ? obj.name.trim().slice(0, 32) : '';
  if (!idRaw || !nameRaw) return null;
  const genderPool =
    obj.genderPool === 'man' || obj.genderPool === 'woman' || obj.genderPool === 'unisex'
      ? obj.genderPool
      : 'unisex';
  const capBehavior = obj.capBehavior === 'keep' ? 'keep' : 'hide_top';
  return {
    id: idRaw as CustomHairId,
    name: nameRaw,
    genderPool,
    capBehavior,
    backSpans: sanitizeHairSpans(obj.backSpans),
    frontSpans: sanitizeHairSpans(obj.frontSpans),
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
  };
}

export function loadCustomHairStyles(): CustomHairStyleDef[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_HAIRS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeCustomHairDef)
      .filter((d): d is CustomHairStyleDef => Boolean(d));
  } catch {
    return [];
  }
}

export function saveCustomHairStyle(def: CustomHairStyleDef): CustomHairStyleDef[] {
  const existing = loadCustomHairStyles().filter((d) => d.id !== def.id);
  const next = [def, ...existing].slice(0, 48);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_HAIRS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadCustomHairStyles();
    }
  }
  return next;
}

export function deleteCustomHairStyle(id: string): CustomHairStyleDef[] {
  const next = loadCustomHairStyles().filter((d) => d.id !== id);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_HAIRS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadCustomHairStyles();
    }
  }
  return next;
}

export function getCustomHairStyleById(id: string | undefined | null): CustomHairStyleDef | null {
  if (!isCustomHairStyleId(id)) return null;
  return loadCustomHairStyles().find((d) => d.id === id) ?? null;
}

export function makeCustomHairId(name: string): CustomHairId {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18) || 'cut';
  const suffix = Math.floor(Date.now() % 100000).toString(36);
  return `custom_${slug}_${suffix}`;
}

export function getCustomHairLabel(style: HairStyle): string {
  const found = getCustomHairStyleById(style);
  if (found) return found.name;
  return style.replace(/^custom_/, '').replace(/_/g, ' ');
}

export function customHairsForGender(gender: Gender): CustomHairStyleDef[] {
  return loadCustomHairStyles().filter(
    (d) => d.genderPool === 'unisex' || gender === 'non-binary' || d.genderPool === gender
  );
}

export function exportCustomHairsJson(defs = loadCustomHairStyles()): string {
  return JSON.stringify({ version: 1, styles: defs }, null, 2);
}

export function importCustomHairsJson(raw: string): {
  ok: true;
  styles: CustomHairStyleDef[];
  addedCount: number;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).styles)
        ? ((parsed as Record<string, unknown>).styles as unknown[])
        : null;
    if (!list) return { ok: false, error: 'JSON must be an array or { styles: [...] } object.' };
    const clean = list.map(sanitizeCustomHairDef).filter((d): d is CustomHairStyleDef => Boolean(d));
    if (clean.length === 0) return { ok: false, error: 'No valid custom hair definitions found.' };
    const current = loadCustomHairStyles();
    const byId = new Map<string, CustomHairStyleDef>(current.map((d) => [d.id, d]));
    let added = 0;
    for (const item of clean) {
      if (!byId.has(item.id)) added++;
      byId.set(item.id, item);
    }
    const merged = Array.from(byId.values()).slice(0, 48);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_HAIRS_STORAGE_KEY, JSON.stringify(merged));
    }
    return { ok: true, styles: merged, addedCount: added };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
}

export function exportCustomHairAsTs(def: CustomHairStyleDef): string {
  const safeId = def.id.replace(/^custom_/, '').replace(/_[a-z0-9]+$/, '') || 'custom_cut';
  const emitSpanLine = (s: HairPixelSpan) =>
    s.tone === 'gold'
      ? `  px(${s.x}, ${s.y}, ${s.w}, ${s.h}, cuffCol);`
      : s.tone === 'goldHi'
        ? `  px(${s.x}, ${s.y}, ${s.w}, ${s.h}, cuffHi);`
        : s.tone === 'tie'
          ? `  px(${s.x}, ${s.y}, ${s.w}, ${s.h}, tieCol);`
          : s.tone === 'tieHi'
            ? `  px(${s.x}, ${s.y}, ${s.w}, ${s.h}, tieHi);`
            : `  hpx(${s.x}, ${s.y}, ${s.w}, ${s.h}, '${s.tone}');`;
  const lines: string[] = [
    `// Style: ${def.name} (${def.genderPool}, capBehavior: ${def.capBehavior})`,
    `// Back Hair (${def.backSpans.length} spans)`,
    `if (hairStyle === '${safeId}') {`,
    ...def.backSpans.map(emitSpanLine),
    `}`,
    `// Front Hair (${def.frontSpans.length} spans)`,
    `if (hairStyle === '${safeId}') {`,
    ...def.frontSpans.map(emitSpanLine),
    `}`,
  ];
  return lines.join('\n');
}

// ---------------- CUSTOM FACIAL HAIRS ----------------

export type CustomFacialId = `customFacial_${string}`;

export interface CustomFacialHairDef {
  id: CustomFacialId;
  name: string;
  spans: HairPixelSpan[];
  createdAt: number;
}

export function isCustomFacialHairId(style: string | undefined | null): style is CustomFacialId {
  return typeof style === 'string' && style.startsWith('customFacial_');
}

export function sanitizeCustomFacialDef(raw: unknown): CustomFacialHairDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const idRaw = typeof obj.id === 'string' && obj.id.startsWith('customFacial_') ? obj.id : '';
  const nameRaw = typeof obj.name === 'string' ? obj.name.trim().slice(0, 32) : '';
  if (!idRaw || !nameRaw || !Array.isArray(obj.spans)) return null;
  const spans: HairPixelSpan[] = [];
  for (const item of obj.spans) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const tone = s.tone;
    if (
      tone !== 'dark' &&
      tone !== 'mid' &&
      tone !== 'hi' &&
      tone !== 'deep' &&
      tone !== 'fade' &&
      tone !== 'gold' &&
      tone !== 'goldHi' &&
      tone !== 'tie' &&
      tone !== 'tieHi'
    ) continue;
    const x = Number(s.x);
    const y = Number(s.y);
    const w = Number(s.w);
    const h = Number(s.h);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) continue;
    if (w <= 0 || h <= 0) continue;
    spans.push({
      x: Math.max(0, Math.min(47, Math.round(x))),
      y: Math.max(0, Math.min(47, Math.round(y))),
      w: Math.max(1, Math.min(48, Math.round(w))),
      h: Math.max(1, Math.min(48, Math.round(h))),
      tone,
    });
  }
  return {
    id: idRaw as CustomFacialId,
    name: nameRaw,
    spans,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
  };
}

export function loadCustomFacialHairs(): CustomFacialHairDef[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_FACIALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeCustomFacialDef)
      .filter((d): d is CustomFacialHairDef => Boolean(d));
  } catch {
    return [];
  }
}

export function saveCustomFacialHair(def: CustomFacialHairDef): CustomFacialHairDef[] {
  const existing = loadCustomFacialHairs().filter((d) => d.id !== def.id);
  const next = [def, ...existing].slice(0, 48);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_FACIALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadCustomFacialHairs();
    }
  }
  return next;
}

export function deleteCustomFacialHair(id: string): CustomFacialHairDef[] {
  const next = loadCustomFacialHairs().filter((d) => d.id !== id);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_FACIALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadCustomFacialHairs();
    }
  }
  return next;
}

export function getCustomFacialHairById(id: string | undefined | null): CustomFacialHairDef | null {
  if (!isCustomFacialHairId(id)) return null;
  return loadCustomFacialHairs().find((d) => d.id === id) ?? null;
}

export function makeCustomFacialId(name: string): CustomFacialId {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18) || 'beard';
  const suffix = Math.floor(Date.now() % 100000).toString(36);
  return `customFacial_${slug}_${suffix}`;
}

export function getCustomFacialLabel(style: FacialHair): string {
  const found = getCustomFacialHairById(style);
  if (found) return found.name;
  return style.replace(/^customFacial_/, '').replace(/_/g, ' ');
}

export function exportCustomFacialHairsJson(defs = loadCustomFacialHairs()): string {
  return JSON.stringify({ version: 1, facialStyles: defs }, null, 2);
}

export function importCustomFacialHairsJson(raw: string):
  | { ok: true; styles: CustomFacialHairDef[]; addedCount: number }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).facialStyles)
        ? ((parsed as Record<string, unknown>).facialStyles as unknown[])
        : null;
    if (!list) return { ok: false, error: 'JSON must be an array or { facialStyles: [...] } object.' };
    const clean = list.map(sanitizeCustomFacialDef).filter((d): d is CustomFacialHairDef => Boolean(d));
    if (clean.length === 0) return { ok: false, error: 'No valid custom facial hair definitions found.' };
    const current = loadCustomFacialHairs();
    const byId = new Map<string, CustomFacialHairDef>(current.map((d) => [d.id, d]));
    let added = 0;
    for (const item of clean) {
      if (!byId.has(item.id)) added++;
      byId.set(item.id, item);
    }
    const merged = Array.from(byId.values()).slice(0, 48);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_FACIALS_STORAGE_KEY, JSON.stringify(merged));
    }
    return { ok: true, styles: merged, addedCount: added };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
}

export function exportCustomFacialAsTs(def: CustomFacialHairDef): string {
  const safeId = def.id.replace(/^customFacial_/, '').replace(/_[a-z0-9]+$/, '') || 'custom_facial';
  return [
    `// Facial Style: ${def.name} (${def.spans.length} spans)`,
    `if (facialHair === '${safeId}') {`,
    ...def.spans.map((s) => `  fpx(${s.x}, ${s.y}, ${s.w}, ${s.h}, '${s.tone}');`),
    `}`,
  ].join('\n');
}

