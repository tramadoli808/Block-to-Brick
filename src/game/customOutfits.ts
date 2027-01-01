import type { OutfitStyle } from './types';

export type OutfitToneRole =
  | 'base'
  | 'hi'
  | 'shade'
  | 'deep'
  | 'trim'
  | 'accent'
  | 'inner'
  | 'hardware'
  | 'skin'
  | 'skinShade';

export type OutfitToneValue = OutfitToneRole | `#${string}`;

export interface OutfitPixelSpan {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: OutfitToneValue;
}

export type CustomOutfitId = `customOutfit_${string}`;

export interface CustomOutfitDef {
  id: CustomOutfitId;
  name: string;
  spans: OutfitPixelSpan[];
  createdAt: number;
}

export const OUTFIT_GRID_SIZE = 48;
export const CUSTOM_OUTFITS_STORAGE_KEY = 'btb_custom_outfits_v1';

export type OutfitGrid = (OutfitToneValue | null)[][];

const VALID_ROLES = new Set<string>([
  'base',
  'hi',
  'shade',
  'deep',
  'trim',
  'accent',
  'inner',
  'hardware',
  'skin',
  'skinShade',
]);

export function isValidOutfitTone(val: unknown): val is OutfitToneValue {
  if (typeof val !== 'string') return false;
  if (VALID_ROLES.has(val)) return true;
  return /^#[0-9a-fA-F]{6}$/.test(val);
}

export function isCustomOutfitId(style: string | undefined | null): style is CustomOutfitId {
  return typeof style === 'string' && style.startsWith('customOutfit_');
}

export function createEmptyOutfitGrid(): OutfitGrid {
  return Array.from({ length: OUTFIT_GRID_SIZE }, () =>
    Array.from({ length: OUTFIT_GRID_SIZE }, () => null)
  );
}

export function cloneOutfitGrid(grid: OutfitGrid): OutfitGrid {
  return grid.map((row) => [...row]);
}

export function compressOutfitGridToSpans(grid: OutfitGrid): OutfitPixelSpan[] {
  const rowRuns: OutfitPixelSpan[] = [];
  for (let y = 0; y < OUTFIT_GRID_SIZE; y++) {
    const row = grid[y];
    if (!row) continue;
    let x = 0;
    while (x < OUTFIT_GRID_SIZE) {
      const tone = row[x];
      if (!tone) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < OUTFIT_GRID_SIZE && row[x + w] === tone) {
        w++;
      }
      rowRuns.push({ x, y, w, h: 1, tone });
      x += w;
    }
  }

  const merged: OutfitPixelSpan[] = [];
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

export function expandOutfitSpansToGrid(spans: OutfitPixelSpan[]): OutfitGrid {
  const grid = createEmptyOutfitGrid();
  for (const sp of spans) {
    const x0 = Math.max(0, Math.round(sp.x));
    const y0 = Math.max(0, Math.round(sp.y));
    const x1 = Math.min(OUTFIT_GRID_SIZE, Math.round(sp.x + sp.w));
    const y1 = Math.min(OUTFIT_GRID_SIZE, Math.round(sp.y + sp.h));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        grid[y][x] = sp.tone;
      }
    }
  }
  return grid;
}

export function sanitizeCustomOutfitDef(raw: unknown): CustomOutfitDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const idRaw = typeof obj.id === 'string' && obj.id.startsWith('customOutfit_') ? obj.id : '';
  const nameRaw = typeof obj.name === 'string' ? obj.name.trim().slice(0, 32) : '';
  if (!idRaw || !nameRaw || !Array.isArray(obj.spans)) return null;
  const spans: OutfitPixelSpan[] = [];
  for (const item of obj.spans) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    if (!isValidOutfitTone(s.tone)) continue;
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
      tone: s.tone,
    });
  }
  return {
    id: idRaw as CustomOutfitId,
    name: nameRaw,
    spans,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
  };
}

export function loadCustomOutfits(): CustomOutfitDef[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_OUTFITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeCustomOutfitDef)
      .filter((d): d is CustomOutfitDef => Boolean(d));
  } catch {
    return [];
  }
}

export function saveCustomOutfit(def: CustomOutfitDef): CustomOutfitDef[] {
  const existing = loadCustomOutfits().filter((d) => d.id !== def.id);
  const next = [def, ...existing].slice(0, 48);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_OUTFITS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadCustomOutfits();
    }
  }
  return next;
}

export function deleteCustomOutfit(id: string): CustomOutfitDef[] {
  const next = loadCustomOutfits().filter((d) => d.id !== id);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_OUTFITS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadCustomOutfits();
    }
  }
  return next;
}

export function getCustomOutfitById(id: string | undefined | null): CustomOutfitDef | null {
  if (!isCustomOutfitId(id)) return null;
  return loadCustomOutfits().find((d) => d.id === id) ?? null;
}

export function makeCustomOutfitId(name: string): CustomOutfitId {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18) || 'fit';
  const suffix = Math.floor(Date.now() % 100000).toString(36);
  return `customOutfit_${slug}_${suffix}`;
}

export function getCustomOutfitLabel(style: OutfitStyle): string {
  const found = getCustomOutfitById(style);
  if (found) return found.name;
  return style.replace(/^customOutfit_/, '').replace(/_/g, ' ');
}

export function exportCustomOutfitsJson(defs = loadCustomOutfits()): string {
  return JSON.stringify({ version: 1, outfits: defs }, null, 2);
}

export function importCustomOutfitsJson(raw: string):
  | { ok: true; outfits: CustomOutfitDef[]; addedCount: number }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).outfits)
        ? ((parsed as Record<string, unknown>).outfits as unknown[])
        : null;
    if (!list) return { ok: false, error: 'JSON must be an array or { outfits: [...] } object.' };
    const clean = list.map(sanitizeCustomOutfitDef).filter((d): d is CustomOutfitDef => Boolean(d));
    if (clean.length === 0) return { ok: false, error: 'No valid custom outfit definitions found.' };
    const current = loadCustomOutfits();
    const byId = new Map<string, CustomOutfitDef>(current.map((d) => [d.id, d]));
    let added = 0;
    for (const item of clean) {
      if (!byId.has(item.id)) added++;
      byId.set(item.id, item);
    }
    const merged = Array.from(byId.values()).slice(0, 48);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_OUTFITS_STORAGE_KEY, JSON.stringify(merged));
    }
    return { ok: true, outfits: merged, addedCount: added };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
}

export function exportCustomOutfitAsTs(def: CustomOutfitDef): string {
  const safeId = def.id.replace(/^customOutfit_/, '').replace(/_[a-z0-9]+$/, '') || 'custom_fit';
  return [
    `// Outfit Style: ${def.name} (${def.spans.length} spans)`,
    `if (effOutfit === '${safeId}') {`,
    ...def.spans.map((s) => `  opx(${s.x}, ${s.y}, ${s.w}, ${s.h}, '${s.tone}');`),
    `}`,
  ].join('\n');
}
