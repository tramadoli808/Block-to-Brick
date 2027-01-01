import {
  CUSTOM_FACIALS_STORAGE_KEY,
  CUSTOM_HAIRS_STORAGE_KEY,
  loadBuiltInHairOverrides,
  loadCustomFacialHairs,
  loadCustomHairStyles,
  replaceAllBuiltInHairOverrides,
  sanitizeBuiltInHairOverride,
  sanitizeCustomFacialDef,
  sanitizeCustomHairDef,
  type BuiltInHairOverride,
  type CustomFacialHairDef,
  type CustomHairStyleDef,
} from './customHairs';
import {
  CUSTOM_OUTFITS_STORAGE_KEY,
  loadCustomOutfits,
  sanitizeCustomOutfitDef,
  type CustomOutfitDef,
} from './customOutfits';
import type { HairStyle } from './types';

export type ExportScope = 'item' | 'mode' | 'pack';
export type StudioCategory = 'hair' | 'facial' | 'outfit';

export interface StylePackV2 {
  version: 2;
  kind: 'btb_style_pack';
  meta: {
    name: string;
    author?: string;
    exportedAt: string;
    counts: {
      hairs: number;
      facialStyles: number;
      outfits: number;
      hairOverrides?: number;
    };
  };
  hairs: CustomHairStyleDef[];
  facialStyles: CustomFacialHairDef[];
  outfits: CustomOutfitDef[];
  builtInHairOverrides?: Partial<Record<HairStyle, BuiltInHairOverride>>;
}

export interface StylePackImportResult {
  ok: true;
  hairs: CustomHairStyleDef[];
  facialStyles: CustomFacialHairDef[];
  outfits: CustomOutfitDef[];
  hairOverrides: Partial<Record<HairStyle, BuiltInHairOverride>>;
  added: { hairs: number; facialStyles: number; outfits: number; hairOverrides: number };
  updated: { hairs: number; facialStyles: number; outfits: number; hairOverrides: number };
  packName?: string;
}

export type StylePackImportOutcome = StylePackImportResult | { ok: false; error: string };

export function slugifyFilename(name: string, fallback = 'style-pack'): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return clean || fallback;
}

function stringifyJson(value: unknown, pretty: boolean): string {
  return pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value);
}

export function buildStylePack(opts: {
  name: string;
  author?: string;
  hairs?: CustomHairStyleDef[];
  facialStyles?: CustomFacialHairDef[];
  outfits?: CustomOutfitDef[];
  builtInHairOverrides?: Partial<Record<HairStyle, BuiltInHairOverride>>;
}): StylePackV2 {
  const hairs = opts.hairs ?? [];
  const facialStyles = opts.facialStyles ?? [];
  const outfits = opts.outfits ?? [];
  const overrides = opts.builtInHairOverrides ?? {};
  const overrideCount = Object.keys(overrides).length;
  const trimmedAuthor = opts.author?.trim();
  return {
    version: 2,
    kind: 'btb_style_pack',
    meta: {
      name: opts.name.trim() || 'Custom Style Pack',
      ...(trimmedAuthor ? { author: trimmedAuthor } : {}),
      exportedAt: new Date().toISOString(),
      counts: {
        hairs: hairs.length,
        facialStyles: facialStyles.length,
        outfits: outfits.length,
        ...(overrideCount > 0 ? { hairOverrides: overrideCount } : {}),
      },
    },
    hairs,
    facialStyles,
    outfits,
    ...(overrideCount > 0 ? { builtInHairOverrides: overrides } : {}),
  };
}

export function exportStylePackJson(opts: {
  name: string;
  author?: string;
  hairs?: CustomHairStyleDef[];
  facialStyles?: CustomFacialHairDef[];
  outfits?: CustomOutfitDef[];
  builtInHairOverrides?: Partial<Record<HairStyle, BuiltInHairOverride>>;
  pretty?: boolean;
}): string {
  const pack = buildStylePack(opts);
  return stringifyJson(pack, opts.pretty ?? true);
}

export function exportSingleItemJson(opts: {
  category: StudioCategory;
  name: string;
  author?: string;
  hair?: CustomHairStyleDef;
  facial?: CustomFacialHairDef;
  outfit?: CustomOutfitDef;
  builtInHairOverrides?: Partial<Record<HairStyle, BuiltInHairOverride>>;
  pretty?: boolean;
}): string {
  const hairs = opts.category === 'hair' && opts.hair ? [opts.hair] : [];
  const facialStyles = opts.category === 'facial' && opts.facial ? [opts.facial] : [];
  const outfits = opts.category === 'outfit' && opts.outfit ? [opts.outfit] : [];
  return exportStylePackJson({
    name: opts.name || 'Custom Style',
    author: opts.author,
    hairs,
    facialStyles,
    outfits,
    builtInHairOverrides: opts.builtInHairOverrides,
    pretty: opts.pretty ?? true,
  });
}

export function downloadJsonFile(filename: string, content: string): void {
  const safeName = filename.endsWith('.json') ? filename : `${filename}.json`;
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 150);
}

function classifyAndSanitizeItem(
  item: unknown,
  hairs: CustomHairStyleDef[],
  facials: CustomFacialHairDef[],
  outfits: CustomOutfitDef[]
): void {
  if (!item || typeof item !== 'object') return;
  const obj = item as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id : '';
  if (id.startsWith('customOutfit_')) {
    const clean = sanitizeCustomOutfitDef(obj);
    if (clean) outfits.push(clean);
  } else if (id.startsWith('customFacial_')) {
    const clean = sanitizeCustomFacialDef(obj);
    if (clean) facials.push(clean);
  } else if (id.startsWith('custom_')) {
    const clean = sanitizeCustomHairDef(obj);
    if (clean) hairs.push(clean);
  }
}

export function importAnyStyleJson(raw: string): StylePackImportOutcome {
  try {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, error: 'Paste JSON or upload a .json pack file first.' };
    const parsed: unknown = JSON.parse(trimmed);

    const parsedHairs: CustomHairStyleDef[] = [];
    const parsedFacials: CustomFacialHairDef[] = [];
    const parsedOutfits: CustomOutfitDef[] = [];
    const parsedOverrides: Partial<Record<HairStyle, BuiltInHairOverride>> = {};
    let packName: string | undefined;

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        classifyAndSanitizeItem(item, parsedHairs, parsedFacials, parsedOutfits);
      }
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (obj.meta && typeof obj.meta === 'object') {
        const metaName = (obj.meta as Record<string, unknown>).name;
        if (typeof metaName === 'string' && metaName.trim()) packName = metaName.trim();
      }
      if (Array.isArray(obj.hairs)) {
        for (const item of obj.hairs) {
          const clean = sanitizeCustomHairDef(item);
          if (clean) parsedHairs.push(clean);
        }
      }
      if (Array.isArray(obj.styles)) {
        for (const item of obj.styles) {
          const clean = sanitizeCustomHairDef(item);
          if (clean) parsedHairs.push(clean);
        }
      }
      if (Array.isArray(obj.facialStyles)) {
        for (const item of obj.facialStyles) {
          const clean = sanitizeCustomFacialDef(item);
          if (clean) parsedFacials.push(clean);
        }
      }
      if (Array.isArray(obj.facials)) {
        for (const item of obj.facials) {
          const clean = sanitizeCustomFacialDef(item);
          if (clean) parsedFacials.push(clean);
        }
      }
      if (Array.isArray(obj.outfits)) {
        for (const item of obj.outfits) {
          const clean = sanitizeCustomOutfitDef(item);
          if (clean) parsedOutfits.push(clean);
        }
      }
      const rawOverrides = obj.builtInHairOverrides ?? obj.hairOverrides;
      if (rawOverrides && typeof rawOverrides === 'object' && !Array.isArray(rawOverrides)) {
        for (const [k, v] of Object.entries(rawOverrides as Record<string, unknown>)) {
          const clean = sanitizeBuiltInHairOverride(k, v);
          if (clean) parsedOverrides[clean.id] = clean;
        }
      }
      // Fallback: single item JSON object
      if (
        parsedHairs.length === 0 &&
        parsedFacials.length === 0 &&
        parsedOutfits.length === 0 &&
        Object.keys(parsedOverrides).length === 0 &&
        typeof obj.id === 'string'
      ) {
        const singleOverride = sanitizeBuiltInHairOverride(obj.id, obj);
        if (singleOverride) parsedOverrides[singleOverride.id] = singleOverride;
        else classifyAndSanitizeItem(obj, parsedHairs, parsedFacials, parsedOutfits);
      }
    } else {
      return { ok: false, error: 'JSON must be a style pack object, array, or single style item.' };
    }

    const parsedOverrideEntries = Object.values(parsedOverrides).filter(
      (v): v is BuiltInHairOverride => Boolean(v)
    );
    if (
      parsedHairs.length === 0 &&
      parsedFacials.length === 0 &&
      parsedOutfits.length === 0 &&
      parsedOverrideEntries.length === 0
    ) {
      return { ok: false, error: 'No valid hair, override, facial hair, or outfit items found in JSON.' };
    }

    const currentHairs = loadCustomHairStyles();
    const hairMap = new Map(currentHairs.map((d) => [d.id, d]));
    let addedHairs = 0;
    let updatedHairs = 0;
    for (const h of parsedHairs) {
      if (hairMap.has(h.id)) updatedHairs++;
      else addedHairs++;
      hairMap.set(h.id, h);
    }

    const currentFacials = loadCustomFacialHairs();
    const facialMap = new Map(currentFacials.map((d) => [d.id, d]));
    let addedFacials = 0;
    let updatedFacials = 0;
    for (const f of parsedFacials) {
      if (facialMap.has(f.id)) updatedFacials++;
      else addedFacials++;
      facialMap.set(f.id, f);
    }

    const currentOutfits = loadCustomOutfits();
    const outfitMap = new Map(currentOutfits.map((d) => [d.id, d]));
    let addedOutfits = 0;
    let updatedOutfits = 0;
    for (const o of parsedOutfits) {
      if (outfitMap.has(o.id)) updatedOutfits++;
      else addedOutfits++;
      outfitMap.set(o.id, o);
    }

    const nextOverrides: Partial<Record<HairStyle, BuiltInHairOverride>> = {
      ...loadBuiltInHairOverrides(),
    };
    let addedOverrides = 0;
    let updatedOverrides = 0;
    for (const ov of parsedOverrideEntries) {
      if (nextOverrides[ov.id]) updatedOverrides++;
      else addedOverrides++;
      nextOverrides[ov.id] = ov;
    }

    const nextHairs = Array.from(hairMap.values()).slice(0, 48);
    const nextFacials = Array.from(facialMap.values()).slice(0, 48);
    const nextOutfits = Array.from(outfitMap.values()).slice(0, 48);

    if (typeof localStorage !== 'undefined') {
      try {
        if (parsedHairs.length > 0) {
          localStorage.setItem(CUSTOM_HAIRS_STORAGE_KEY, JSON.stringify(nextHairs));
        }
        if (parsedFacials.length > 0) {
          localStorage.setItem(CUSTOM_FACIALS_STORAGE_KEY, JSON.stringify(nextFacials));
        }
        if (parsedOutfits.length > 0) {
          localStorage.setItem(CUSTOM_OUTFITS_STORAGE_KEY, JSON.stringify(nextOutfits));
        }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? `Browser storage full: ${err.message}` : 'Browser storage full — could not save imported pack.',
        };
      }
    }
    const savedOverrides =
      parsedOverrideEntries.length > 0
        ? replaceAllBuiltInHairOverrides(nextOverrides)
        : nextOverrides;

    return {
      ok: true,
      hairs: nextHairs,
      facialStyles: nextFacials,
      outfits: nextOutfits,
      hairOverrides: savedOverrides,
      added: {
        hairs: addedHairs,
        facialStyles: addedFacials,
        outfits: addedOutfits,
        hairOverrides: addedOverrides,
      },
      updated: {
        hairs: updatedHairs,
        facialStyles: updatedFacials,
        outfits: updatedOutfits,
        hairOverrides: updatedOverrides,
      },
      packName,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
}

export function formatImportSummary(res: StylePackImportResult): string {
  const parts: string[] = [];
  const addPart = (label: string, added: number, updated: number) => {
    if (added > 0 || updated > 0) {
      const sub: string[] = [];
      if (added > 0) sub.push(`${added} new`);
      if (updated > 0) sub.push(`${updated} updated`);
      parts.push(`${label}: ${sub.join(', ')}`);
    }
  };
  addPart('Hair', res.added.hairs, res.updated.hairs);
  addPart('Overrides', res.added.hairOverrides, res.updated.hairOverrides);
  addPart('Facial', res.added.facialStyles, res.updated.facialStyles);
  addPart('Outfits', res.added.outfits, res.updated.outfits);
  const prefix = res.packName ? `Imported "${res.packName}"` : 'Imported style JSON';
  return parts.length > 0 ? `${prefix} (${parts.join(' · ')})` : prefix;
}
