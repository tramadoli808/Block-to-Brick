/**
 * Shared visual utilities for the Beta Pixel City renderer:
 *  - 4x4 ordered Bayer dithering matrix for subtle shadow & fade transitions
 *  - Three-plane directional lighting math (fixed upper-left sun)
 *  - Seam-free integer ground tile snapping (eliminates fractional-zoom cracks)
 *  - Skewed hard-edge directional ground shadows (fixed upper-left sun)
 *  - Interactive screen-space Color Grade presets (zero sprite-cache rebuild)
 */

import type {
  CityBiome,
  ColorGradeBlendOp,
  CustomColorGradeSpec,
  GameSettings,
  SavedColorGradePreset,
} from './types';

export type PixelColorGradePreset =
  | 'off'
  | 'clean'
  | 'warm_dusk'
  | 'cold_noir'
  | 'emerald'
  | 'vintage';

export const ALLOWED_GRADE_BLEND_OPS: readonly ColorGradeBlendOp[] = [
  'soft-light',
  'multiply',
  'screen',
  'overlay',
  'color',
  'source-over',
];

export const MAX_CUSTOM_GRADE_PRESETS = 24;

export interface PixelColorGradeSpec {
  id: PixelColorGradePreset | 'custom';
  label: string;
  /** Subtle multiplicative/overlay wash color at full strength */
  tintHex: string;
  tintAlpha: number;
  tintOp: GlobalCompositeOperation;
  /** Optional shadow depth lift/crush layer at full strength */
  shadowHex?: string;
  shadowAlpha?: number;
  shadowOp?: GlobalCompositeOperation;
  /** Optional highlight sheen at full strength */
  highlightHex?: string;
  highlightAlpha?: number;
  highlightOp?: GlobalCompositeOperation;
  /** Optional subtle edge contrast vignette boost */
  vignetteAlpha?: number;
}

/**
 * Decoupled color grade preset table.
 * Future Advanced Editor custom overrides can merge directly onto these fields
 * without migrating persisted GameSettings.
 */
export const PIXEL_COLOR_GRADE_PRESETS: Record<PixelColorGradePreset, PixelColorGradeSpec> = {
  off: {
    id: 'off',
    label: 'Off',
    tintHex: '#000000',
    tintAlpha: 0,
    tintOp: 'source-over',
  },
  clean: {
    id: 'clean',
    label: 'Clean',
    tintHex: '#e6f0ff',
    tintAlpha: 0.08,
    tintOp: 'soft-light',
    highlightHex: '#fff9ea',
    highlightAlpha: 0.07,
    highlightOp: 'screen',
    vignetteAlpha: 0.08,
  },
  warm_dusk: {
    id: 'warm_dusk',
    label: 'Warm Dusk',
    tintHex: '#e88b48',
    tintAlpha: 0.18,
    tintOp: 'soft-light',
    shadowHex: '#241338',
    shadowAlpha: 0.18,
    shadowOp: 'multiply',
    highlightHex: '#ffd796',
    highlightAlpha: 0.10,
    highlightOp: 'screen',
    vignetteAlpha: 0.18,
  },
  cold_noir: {
    id: 'cold_noir',
    label: 'Cold Noir',
    tintHex: '#5c84b8',
    tintAlpha: 0.22,
    tintOp: 'color',
    shadowHex: '#0c1322',
    shadowAlpha: 0.26,
    shadowOp: 'multiply',
    highlightHex: '#cfe2ff',
    highlightAlpha: 0.08,
    highlightOp: 'screen',
    vignetteAlpha: 0.26,
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    tintHex: '#3fa876',
    tintAlpha: 0.19,
    tintOp: 'soft-light',
    shadowHex: '#0a1f1b',
    shadowAlpha: 0.22,
    shadowOp: 'multiply',
    highlightHex: '#b8f5d6',
    highlightAlpha: 0.08,
    highlightOp: 'screen',
    vignetteAlpha: 0.18,
  },
  vintage: {
    id: 'vintage',
    label: 'Vintage',
    tintHex: '#c79f68',
    tintAlpha: 0.24,
    tintOp: 'soft-light',
    shadowHex: '#2b2016',
    shadowAlpha: 0.20,
    shadowOp: 'multiply',
    highlightHex: '#f5e2bd',
    highlightAlpha: 0.11,
    highlightOp: 'screen',
    vignetteAlpha: 0.24,
  },
};

export const PIXEL_COLOR_GRADE_LIST: PixelColorGradeSpec[] = [
  PIXEL_COLOR_GRADE_PRESETS.off,
  PIXEL_COLOR_GRADE_PRESETS.clean,
  PIXEL_COLOR_GRADE_PRESETS.warm_dusk,
  PIXEL_COLOR_GRADE_PRESETS.cold_noir,
  PIXEL_COLOR_GRADE_PRESETS.emerald,
  PIXEL_COLOR_GRADE_PRESETS.vintage,
];

const CITY_DEFAULT_GRADE_POOL: readonly Exclude<PixelColorGradePreset, 'off'>[] = [
  'clean',
  'warm_dusk',
  'cold_noir',
  'emerald',
  'vintage',
];

/**
 * Curated pools of the 5 existing color grade presets per biome.
 * Keeps Settings unchanged (no new biome-locked presets) while ensuring
 * each city receives a fitting, deterministic look with natural variety.
 */
export const BIOME_COLOR_GRADE_POOLS: Record<
  'temperate' | 'desert' | 'forest' | 'coastal' | 'mixed',
  readonly Exclude<PixelColorGradePreset, 'off'>[]
> = {
  temperate: ['clean', 'cold_noir'],
  desert: ['warm_dusk', 'vintage'],
  forest: ['emerald', 'clean'],
  coastal: ['clean', 'cold_noir'],
  mixed: ['vintage', 'warm_dusk', 'emerald'],
};

/** Picks a deterministic default Color Grade preset per city seed (and biome pool when provided). */
export function pickDefaultCityColorGrade(
  citySeed: number,
  cityBiome?: 'temperate' | 'desert' | 'forest' | 'coastal' | 'mixed'
): Exclude<PixelColorGradePreset, 'off'> {
  let h = (Math.floor(citySeed) * 374761393 + 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  const pool = cityBiome ? BIOME_COLOR_GRADE_POOLS[cityBiome] : CITY_DEFAULT_GRADE_POOL;
  const idx = ((h ^ (h >> 16)) >>> 0) % pool.length;
  return pool[idx];
}

/** Resolves effective color grade: follows biome-appropriate existing preset pool when 'auto'/unset, else player pick. */
export function resolveEffectiveColorGrade(
  setting: 'auto' | PixelColorGradePreset | undefined,
  citySeed: number,
  cityBiome?: 'temperate' | 'desert' | 'forest' | 'coastal' | 'mixed'
): PixelColorGradePreset {
  if (!setting || setting === 'auto') {
    return pickDefaultCityColorGrade(citySeed, cityBiome);
  }
  return setting;
}

/** Smoothly interpolates RGB colors and layer alphas between two existing grade presets. */
export function blendPixelColorGradeSpecs(
  fromPreset: PixelColorGradePreset,
  toPreset: PixelColorGradePreset,
  rawT: number
): PixelColorGradeSpec {
  const t = Math.max(0, Math.min(1, rawT));
  const a = PIXEL_COLOR_GRADE_PRESETS[fromPreset] ?? PIXEL_COLOR_GRADE_PRESETS.off;
  const b = PIXEL_COLOR_GRADE_PRESETS[toPreset] ?? PIXEL_COLOR_GRADE_PRESETS.off;
  if (t <= 0) return a;
  if (t >= 1) return b;

  const mixAlpha = (x = 0, y = 0) => x + (y - x) * t;
  const mixColor = (hxA?: string, aA = 0, hxB?: string, aB = 0): string => {
    if (!hxA && !hxB) return '#000000';
    if (!hxA || aA <= 0) return hxB!;
    if (!hxB || aB <= 0) return hxA;
    return mixHex(hxA, hxB, t);
  };

  return {
    id: t < 0.5 ? a.id : b.id,
    label: t < 0.5 ? a.label : b.label,
    tintHex: mixColor(a.tintHex, a.tintAlpha, b.tintHex, b.tintAlpha),
    tintAlpha: mixAlpha(a.tintAlpha, b.tintAlpha),
    tintOp: t < 0.5 ? a.tintOp : b.tintOp,
    shadowHex: mixColor(a.shadowHex, a.shadowAlpha ?? 0, b.shadowHex, b.shadowAlpha ?? 0),
    shadowAlpha: mixAlpha(a.shadowAlpha ?? 0, b.shadowAlpha ?? 0),
    shadowOp: (t < 0.5 ? a.shadowOp : b.shadowOp) ?? 'multiply',
    highlightHex: mixColor(a.highlightHex, a.highlightAlpha ?? 0, b.highlightHex, b.highlightAlpha ?? 0),
    highlightAlpha: mixAlpha(a.highlightAlpha ?? 0, b.highlightAlpha ?? 0),
    highlightOp: (t < 0.5 ? a.highlightOp : b.highlightOp) ?? 'screen',
    vignetteAlpha: mixAlpha(a.vignetteAlpha ?? 0, b.vignetteAlpha ?? 0),
  };
}

/** Canonical 4x4 ordered Bayer threshold matrix (0..15). */
export const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

/** Normalized 4x4 Bayer threshold in [0.03125, 0.96875]. */
export function bayer01(x: number, y: number): number {
  const bx = ((x | 0) & 3);
  const by = ((y | 0) & 3);
  return (BAYER_4X4[by * 4 + bx] + 0.5) / 16;
}

export function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

export function parseHexRgb(hex: string): [number, number, number] {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return [64, 64, 72];
  const n = parseInt(hex.slice(1, 7), 16);
  if (Number.isNaN(n)) return [64, 64, 72];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${((1 << 24) | (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b)).toString(16).slice(1)}`;
}

/** Shifts RGB channels independently (great for warm sunlit roofs & cool shadowed walls). */
export function shiftHexRgb(hex: string, dr: number, dg: number, db: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return rgbToHex(r + dr, g + dg, b + db);
}

/** Mixes hexA toward hexB by factor t (0..1). */
export function mixHex(hexA: string, hexB: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

/**
 * Computes seam-sealed integer drawing bounds for an isometric ground tile diamond.
 * Expanding by +1px on the bottom/right eliminates fractional-zoom hairline cracks
 * between adjacent roads, parks, lot pads, and water without distorting alignment.
 */
export function computeGroundTileDrawRect(
  sx: number,
  sy: number,
  halfW: number,
  tileH: number,
  sealSeams: boolean
): { dx: number; dy: number; dw: number; dh: number } {
  const x0 = Math.floor(sx - halfW);
  const y0 = Math.floor(sy);
  const x1 = sealSeams ? Math.ceil(sx + halfW) : Math.round(sx + halfW);
  const y1 = sealSeams ? Math.ceil(sy + tileH) : Math.round(sy + tileH);
  return {
    dx: x0,
    dy: y0,
    dw: Math.max(1, x1 - x0 + (sealSeams ? 0 : 0)),
    dh: Math.max(1, y1 - y0 + (sealSeams ? 0 : 0)),
  };
}

// Reusable cached Bayer stipple pattern for hard-edge shadow tip fade
let cachedShadowDitherPattern: CanvasPattern | null = null;
function getShadowEdgeDitherPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (cachedShadowDitherPattern) return cachedShadowDitherPattern;
  if (typeof document === 'undefined') return null;
  const p = document.createElement('canvas');
  p.width = 4;
  p.height = 4;
  const pctx = p.getContext('2d');
  if (!pctx) return null;
  pctx.fillStyle = 'rgba(8, 12, 22, 0.36)';
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      if ((BAYER_4X4[y * 4 + x]) < 8) {
        pctx.fillRect(x, y, 1, 1);
      }
    }
  }
  cachedShadowDitherPattern = ctx.createPattern(p, 'repeat');
  return cachedShadowDitherPattern;
}

/**
 * Draws a crisp skewed hard-edge ground shadow cast down-and-right from a
 * fixed upper-left sun, proportional to building extrusion height.
 */
export function drawSkewedGroundShadow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  tileH: number,
  wallHeightPx: number,
  footprintRatio: number,
  alphaScale: number
): void {
  const halfH = tileH * 0.5;
  const rx = halfW * footprintRatio;
  const ry = halfH * footprintRatio;
  const cy = sy + halfH;

  // Fixed upper-left sun casts crisp shadow toward bottom-right (+X, +Y)
  const castX = Math.max(3, Math.round(wallHeightPx * 0.56));
  const castY = Math.max(2, Math.round(wallHeightPx * 0.24));

  // Footprint vertices of building base diamond (east, south, west, north)
  const eX = sx + rx;
  const eY = cy;
  const sX = sx;
  const sY = cy + ry;
  const nX = sx;
  const nY = cy - ry;

  ctx.save();
  ctx.beginPath();
  // Project from NW->NE->SE->SW base edge toward SE along sun ray (castX, castY)
  ctx.moveTo(nX, nY);
  ctx.lineTo(nX + castX, nY + castY);
  ctx.lineTo(eX + castX, eY + castY);
  ctx.lineTo(sX + castX, sY + castY);
  ctx.lineTo(sX, sY);
  ctx.lineTo(eX, eY);
  ctx.closePath();

  const a = Math.max(0.08, Math.min(0.55, 0.36 * alphaScale));
  ctx.fillStyle = `rgba(7, 10, 20, ${a.toFixed(3)})`;
  ctx.fill();

  // Subtle Bayer-dithered hard rim along the far cast edge for authentic pixel finish
  const pat = getShadowEdgeDitherPattern(ctx);
  if (pat && castX >= 6) {
    ctx.beginPath();
    ctx.moveTo(eX + castX - 2, eY + castY - 1);
    ctx.lineTo(eX + castX + 2, eY + castY + 1);
    ctx.lineTo(sX + castX + 2, sY + castY + 1);
    ctx.lineTo(sX + castX - 2, sY + castY - 1);
    ctx.closePath();
    ctx.fillStyle = pat;
    ctx.fill();
  }
  ctx.restore();
}

let gradeVignetteCache: { key: string; canvas: HTMLCanvasElement } | null = null;

/**
 * Draws a cached screen-space vignette layer scaled by alpha.
 */
function drawGradeVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number
): void {
  if (alpha <= 0.002) return;
  const rw = Math.max(1, Math.round(width));
  const rh = Math.max(1, Math.round(height));
  const key = `${rw}x${rh}`;
  if (!gradeVignetteCache || gradeVignetteCache.key !== key) {
    const cvs = document.createElement('canvas');
    cvs.width = rw;
    cvs.height = rh;
    const vctx = cvs.getContext('2d');
    if (vctx) {
      const g = vctx.createRadialGradient(
        rw * 0.5,
        rh * 0.48,
        Math.min(rw, rh) * 0.30,
        rw * 0.5,
        rh * 0.5,
        Math.max(rw, rh) * 0.72
      );
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(5,8,16,0.9)');
      vctx.fillStyle = g;
      vctx.fillRect(0, 0, rw, rh);
    }
    gradeVignetteCache = { key, canvas: cvs };
  }
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(gradeVignetteCache.canvas, 0, 0, width, height);
  ctx.restore();
}

function drawGradeSpecLayers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: PixelColorGradeSpec,
  scale: number
): void {
  if (scale <= 0.004) return;
  ctx.save();
  if (spec.shadowHex && spec.shadowAlpha) {
    ctx.globalCompositeOperation = spec.shadowOp ?? 'multiply';
    ctx.globalAlpha = spec.shadowAlpha * scale;
    ctx.fillStyle = spec.shadowHex;
    ctx.fillRect(0, 0, width, height);
  }
  if (spec.tintAlpha > 0) {
    ctx.globalCompositeOperation = spec.tintOp;
    ctx.globalAlpha = spec.tintAlpha * scale;
    ctx.fillStyle = spec.tintHex;
    ctx.fillRect(0, 0, width, height);
  }
  if (spec.highlightHex && spec.highlightAlpha) {
    ctx.globalCompositeOperation = spec.highlightOp ?? 'screen';
    ctx.globalAlpha = spec.highlightAlpha * scale;
    ctx.fillStyle = spec.highlightHex;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/**
 * Applies the active interactive Color Grade preset as a fast post-blit screen-space pass.
 * Zero sprite-cache invalidation occurs when switching presets or dragging Strength.
 */
export function applyPixelColorGrade(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: PixelColorGradePreset,
  strengthPct: number
): void {
  if (preset === 'off') return;
  const spec = PIXEL_COLOR_GRADE_PRESETS[preset];
  if (!spec) return;
  const s = Math.max(0, Math.min(100, strengthPct)) / 100;
  if (s <= 0.005) return;

  drawGradeSpecLayers(ctx, width, height, spec, s);
  if (spec.vignetteAlpha && spec.vignetteAlpha > 0) {
    drawGradeVignette(ctx, width, height, spec.vignetteAlpha * s);
  }
}

/**
 * Smoothly cross-fades between two existing Color Grade presets in screen space.
 * Avoids double-darkening the vignette and preserves differing composite ops cleanly.
 */
export function applyPixelColorGradeTransition(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fromPreset: PixelColorGradePreset,
  toPreset: PixelColorGradePreset,
  rawT: number,
  strengthPct: number
): void {
  const s = Math.max(0, Math.min(100, strengthPct)) / 100;
  if (s <= 0.005) return;
  const t = Math.max(0, Math.min(1, rawT));
  if (fromPreset === toPreset || t >= 0.999) {
    applyPixelColorGrade(ctx, width, height, toPreset, strengthPct);
    return;
  }
  if (t <= 0.001) {
    applyPixelColorGrade(ctx, width, height, fromPreset, strengthPct);
    return;
  }

  const fromSpec = PIXEL_COLOR_GRADE_PRESETS[fromPreset] ?? PIXEL_COLOR_GRADE_PRESETS.off;
  const toSpec = PIXEL_COLOR_GRADE_PRESETS[toPreset] ?? PIXEL_COLOR_GRADE_PRESETS.off;
  const vigA = fromSpec.vignetteAlpha ?? 0;
  const vigB = toSpec.vignetteAlpha ?? 0;
  const blendedVig = (vigA + (vigB - vigA) * t) * s;

  if (fromSpec.tintOp === toSpec.tintOp && fromPreset !== 'off' && toPreset !== 'off') {
    const blended = blendPixelColorGradeSpecs(fromPreset, toPreset, t);
    drawGradeSpecLayers(ctx, width, height, blended, s);
  } else {
    if (fromPreset !== 'off') drawGradeSpecLayers(ctx, width, height, fromSpec, s * (1 - t));
    if (toPreset !== 'off') drawGradeSpecLayers(ctx, width, height, toSpec, s * t);
  }
  drawGradeVignette(ctx, width, height, blendedVig);
}

/* ============================================================================
   CUSTOM COLOR GRADE EDITOR HELPERS (SANITIZE, RESOLVE, JSON IO, PREVIEW)
   ============================================================================ */

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim());
}

function clamp01(n: unknown, fallback = 0): number {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, num));
}

function sanitizeBlendOp(val: unknown, fallback: ColorGradeBlendOp): ColorGradeBlendOp {
  return typeof val === 'string' && (ALLOWED_GRADE_BLEND_OPS as readonly string[]).includes(val)
    ? (val as ColorGradeBlendOp)
    : fallback;
}

export function presetToCustomSpec(preset: PixelColorGradePreset): CustomColorGradeSpec {
  const p = PIXEL_COLOR_GRADE_PRESETS[preset] ?? PIXEL_COLOR_GRADE_PRESETS.clean;
  return {
    tintHex: isValidHexColor(p.tintHex) ? p.tintHex.toLowerCase() : '#e6f0ff',
    tintAlpha: clamp01(p.tintAlpha, 0),
    tintOp: sanitizeBlendOp(p.tintOp, 'soft-light'),
    shadowHex: isValidHexColor(p.shadowHex) ? p.shadowHex!.toLowerCase() : '#0c1322',
    shadowAlpha: clamp01(p.shadowAlpha ?? 0, 0),
    shadowOp: sanitizeBlendOp(p.shadowOp, 'multiply'),
    highlightHex: isValidHexColor(p.highlightHex) ? p.highlightHex!.toLowerCase() : '#fff9ea',
    highlightAlpha: clamp01(p.highlightAlpha ?? 0, 0),
    highlightOp: sanitizeBlendOp(p.highlightOp, 'screen'),
    vignetteAlpha: clamp01(p.vignetteAlpha ?? 0, 0),
  };
}

export function customSpecToGradeSpec(
  custom: CustomColorGradeSpec,
  label = 'Custom'
): PixelColorGradeSpec {
  return {
    id: 'custom',
    label,
    tintHex: custom.tintHex,
    tintAlpha: custom.tintAlpha,
    tintOp: custom.tintOp,
    shadowHex: custom.shadowHex,
    shadowAlpha: custom.shadowAlpha,
    shadowOp: custom.shadowOp,
    highlightHex: custom.highlightHex,
    highlightAlpha: custom.highlightAlpha,
    highlightOp: custom.highlightOp,
    vignetteAlpha: custom.vignetteAlpha,
  };
}

export function sanitizeCustomGradeSpec(
  raw: unknown,
  fallback: CustomColorGradeSpec = presetToCustomSpec('clean')
): CustomColorGradeSpec {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  return {
    tintHex: isValidHexColor(obj.tintHex) ? obj.tintHex.trim().toLowerCase() : fallback.tintHex,
    tintAlpha: clamp01(obj.tintAlpha, fallback.tintAlpha),
    tintOp: sanitizeBlendOp(obj.tintOp, fallback.tintOp),
    shadowHex: isValidHexColor(obj.shadowHex) ? obj.shadowHex.trim().toLowerCase() : fallback.shadowHex,
    shadowAlpha: clamp01(obj.shadowAlpha, fallback.shadowAlpha),
    shadowOp: sanitizeBlendOp(obj.shadowOp, fallback.shadowOp),
    highlightHex: isValidHexColor(obj.highlightHex)
      ? obj.highlightHex.trim().toLowerCase()
      : fallback.highlightHex,
    highlightAlpha: clamp01(obj.highlightAlpha, fallback.highlightAlpha),
    highlightOp: sanitizeBlendOp(obj.highlightOp, fallback.highlightOp),
    vignetteAlpha: clamp01(obj.vignetteAlpha, fallback.vignetteAlpha),
  };
}

export function isBuiltInGradePreset(id: unknown): id is PixelColorGradePreset {
  return typeof id === 'string' && id in PIXEL_COLOR_GRADE_PRESETS;
}

export function gradeSpecSignature(spec: PixelColorGradeSpec): string {
  return [
    spec.id,
    spec.tintHex,
    spec.tintAlpha.toFixed(3),
    spec.tintOp,
    spec.shadowHex ?? '',
    (spec.shadowAlpha ?? 0).toFixed(3),
    spec.shadowOp ?? '',
    spec.highlightHex ?? '',
    (spec.highlightAlpha ?? 0).toFixed(3),
    spec.highlightOp ?? '',
    (spec.vignetteAlpha ?? 0).toFixed(3),
  ].join('|');
}

export interface ResolvedColorGradeConfig {
  spec: PixelColorGradeSpec;
  strengthPct: number;
  signature: string;
  isCityOverride: boolean;
  presetId: string;
  isOff: boolean;
  isCustom: boolean;
}

/**
 * Resolves the effective grading configuration for a city:
 *   1. Per-city override keyed by String(citySeed)
 *   2. Global settings preset / custom spec
 *   3. Deterministic biome-appropriate city default
 */
export function resolveEffectiveColorGradeConfig(
  settings: Pick<
    GameSettings,
    | 'pixelColorGradePreset'
    | 'pixelColorGradeStrength'
    | 'pixelColorGradeCustomSpec'
    | 'pixelColorGradePresets'
    | 'pixelColorGradeCityOverrides'
  >,
  citySeed: number,
  cityBiome?: CityBiome
): ResolvedColorGradeConfig {
  const cityKey = String(citySeed);
  const override = settings.pixelColorGradeCityOverrides?.[cityKey];
  const savedPresets = Array.isArray(settings.pixelColorGradePresets)
    ? settings.pixelColorGradePresets
    : [];

  const resolveById = (
    presetId: string | undefined,
    customSpec: CustomColorGradeSpec | undefined,
    isCityOverride: boolean,
    strengthPct: number
  ): ResolvedColorGradeConfig => {
    if (!presetId || presetId === 'auto') {
      const defId = pickDefaultCityColorGrade(citySeed, cityBiome);
      const spec = PIXEL_COLOR_GRADE_PRESETS[defId];
      return {
        spec,
        strengthPct,
        signature: gradeSpecSignature(spec),
        isCityOverride,
        presetId: 'auto',
        isOff: false,
        isCustom: false,
      };
    }
    if (presetId === 'off') {
      const spec = PIXEL_COLOR_GRADE_PRESETS.off;
      return {
        spec,
        strengthPct: 0,
        signature: gradeSpecSignature(spec),
        isCityOverride,
        presetId: 'off',
        isOff: true,
        isCustom: false,
      };
    }
    if (presetId === 'custom') {
      const spec = customSpecToGradeSpec(sanitizeCustomGradeSpec(customSpec), 'Custom');
      return {
        spec,
        strengthPct,
        signature: gradeSpecSignature(spec),
        isCityOverride,
        presetId: 'custom',
        isOff: false,
        isCustom: true,
      };
    }
    const saved = savedPresets.find((p) => p.id === presetId);
    if (saved) {
      const spec = customSpecToGradeSpec(sanitizeCustomGradeSpec(saved.spec), saved.name);
      return {
        spec,
        strengthPct,
        signature: gradeSpecSignature(spec),
        isCityOverride,
        presetId: saved.id,
        isOff: false,
        isCustom: true,
      };
    }
    if (isBuiltInGradePreset(presetId)) {
      const spec = PIXEL_COLOR_GRADE_PRESETS[presetId];
      return {
        spec,
        strengthPct,
        signature: gradeSpecSignature(spec),
        isCityOverride,
        presetId,
        isOff: false,
        isCustom: false,
      };
    }
    const defId = pickDefaultCityColorGrade(citySeed, cityBiome);
    const spec = PIXEL_COLOR_GRADE_PRESETS[defId];
    return {
      spec,
      strengthPct,
      signature: gradeSpecSignature(spec),
      isCityOverride,
      presetId: 'auto',
      isOff: false,
      isCustom: false,
    };
  };

  const globalStrength = Math.max(0, Math.min(100, settings.pixelColorGradeStrength ?? 35));
  if (override) {
    const ovStrength =
      override.strength !== undefined
        ? Math.max(0, Math.min(100, override.strength))
        : globalStrength;
    return resolveById(
      override.preset,
      override.customSpec ?? settings.pixelColorGradeCustomSpec,
      true,
      ovStrength
    );
  }
  return resolveById(
    settings.pixelColorGradePreset,
    settings.pixelColorGradeCustomSpec,
    false,
    globalStrength
  );
}

export function applyPixelColorGradeSpec(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: PixelColorGradeSpec,
  strengthPct: number
): void {
  if (spec.id === 'off') return;
  const s = Math.max(0, Math.min(100, strengthPct)) / 100;
  if (s <= 0.005) return;
  drawGradeSpecLayers(ctx, width, height, spec, s);
  if (spec.vignetteAlpha && spec.vignetteAlpha > 0) {
    drawGradeVignette(ctx, width, height, spec.vignetteAlpha * s);
  }
}

export function blendGradeSpecs(
  fromSpec: PixelColorGradeSpec,
  toSpec: PixelColorGradeSpec,
  rawT: number
): PixelColorGradeSpec {
  const t = Math.max(0, Math.min(1, rawT));
  if (t <= 0) return fromSpec;
  if (t >= 1) return toSpec;
  const mixAlpha = (x = 0, y = 0) => x + (y - x) * t;
  const mixColor = (hxA?: string, aA = 0, hxB?: string, aB = 0): string => {
    if (!hxA && !hxB) return '#000000';
    if (!hxA || aA <= 0) return hxB!;
    if (!hxB || aB <= 0) return hxA;
    return mixHex(hxA, hxB, t);
  };
  return {
    id: t < 0.5 ? fromSpec.id : toSpec.id,
    label: t < 0.5 ? fromSpec.label : toSpec.label,
    tintHex: mixColor(fromSpec.tintHex, fromSpec.tintAlpha, toSpec.tintHex, toSpec.tintAlpha),
    tintAlpha: mixAlpha(fromSpec.tintAlpha, toSpec.tintAlpha),
    tintOp: t < 0.5 ? fromSpec.tintOp : toSpec.tintOp,
    shadowHex: mixColor(fromSpec.shadowHex, fromSpec.shadowAlpha ?? 0, toSpec.shadowHex, toSpec.shadowAlpha ?? 0),
    shadowAlpha: mixAlpha(fromSpec.shadowAlpha ?? 0, toSpec.shadowAlpha ?? 0),
    shadowOp: (t < 0.5 ? fromSpec.shadowOp : toSpec.shadowOp) ?? 'multiply',
    highlightHex: mixColor(fromSpec.highlightHex, fromSpec.highlightAlpha ?? 0, toSpec.highlightHex, toSpec.highlightAlpha ?? 0),
    highlightAlpha: mixAlpha(fromSpec.highlightAlpha ?? 0, toSpec.highlightAlpha ?? 0),
    highlightOp: (t < 0.5 ? fromSpec.highlightOp : toSpec.highlightOp) ?? 'screen',
    vignetteAlpha: mixAlpha(fromSpec.vignetteAlpha ?? 0, toSpec.vignetteAlpha ?? 0),
  };
}

export function applyPixelColorGradeSpecTransition(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fromSpec: PixelColorGradeSpec,
  toSpec: PixelColorGradeSpec,
  rawT: number,
  strengthPct: number
): void {
  const s = Math.max(0, Math.min(100, strengthPct)) / 100;
  if (s <= 0.005) return;
  const t = Math.max(0, Math.min(1, rawT));
  if (rawT >= 0.999) {
    applyPixelColorGradeSpec(ctx, width, height, toSpec, strengthPct);
    return;
  }
  if (t <= 0.001) {
    applyPixelColorGradeSpec(ctx, width, height, fromSpec, strengthPct);
    return;
  }
  const vigA = fromSpec.vignetteAlpha ?? 0;
  const vigB = toSpec.vignetteAlpha ?? 0;
  const blendedVig = (vigA + (vigB - vigA) * t) * s;

  if (fromSpec.tintOp === toSpec.tintOp && fromSpec.id !== 'off' && toSpec.id !== 'off') {
    drawGradeSpecLayers(ctx, width, height, blendGradeSpecs(fromSpec, toSpec, t), s);
  } else {
    if (fromSpec.id !== 'off') drawGradeSpecLayers(ctx, width, height, fromSpec, s * (1 - t));
    if (toSpec.id !== 'off') drawGradeSpecLayers(ctx, width, height, toSpec, s * t);
  }
  drawGradeVignette(ctx, width, height, blendedVig);
}

export function serializeColorGradeExport(payload: {
  name?: string;
  spec: CustomColorGradeSpec;
  presets?: SavedColorGradePreset[];
}): string {
  const data =
    payload.presets && payload.presets.length > 0
      ? {
          format: 'block-to-brick-color-grade-bundle-v1',
          presets: payload.presets.map((p) => ({
            id: p.id,
            name: p.name,
            spec: sanitizeCustomGradeSpec(p.spec),
          })),
        }
      : {
          format: 'block-to-brick-color-grade-v1',
          name: (payload.name || 'Custom Grade').trim().slice(0, 32),
          spec: sanitizeCustomGradeSpec(payload.spec),
        };
  return JSON.stringify(data, null, 2);
}

function validateSpecFields(obj: Record<string, unknown>): { ok: true; spec: CustomColorGradeSpec } | { ok: false; error: string } {
  const recognizedKeys = [
    'tintHex',
    'shadowHex',
    'highlightHex',
    'tintAlpha',
    'shadowAlpha',
    'highlightAlpha',
    'vignetteAlpha',
    'tintOp',
    'shadowOp',
    'highlightOp',
  ];
  if (!recognizedKeys.some((k) => k in obj)) {
    return { ok: false, error: 'JSON object does not contain any color grade fields.' };
  }
  const requiredHex = ['tintHex', 'shadowHex', 'highlightHex'] as const;
  for (const key of requiredHex) {
    if (obj[key] !== undefined && !isValidHexColor(obj[key])) {
      return { ok: false, error: `Invalid hex color for "${key}" (expected #RRGGBB).` };
    }
  }
  const requiredAlpha = ['tintAlpha', 'shadowAlpha', 'highlightAlpha', 'vignetteAlpha'] as const;
  for (const key of requiredAlpha) {
    if (obj[key] !== undefined) {
      const num = Number(obj[key]);
      if (!Number.isFinite(num) || num < 0 || num > 1) {
        return { ok: false, error: `Value for "${key}" must be a number between 0 and 1.` };
      }
    }
  }
  const opKeys = ['tintOp', 'shadowOp', 'highlightOp'] as const;
  for (const key of opKeys) {
    if (obj[key] !== undefined && (typeof obj[key] !== 'string' || !(ALLOWED_GRADE_BLEND_OPS as readonly string[]).includes(obj[key] as string))) {
      return { ok: false, error: `Invalid blend mode for "${key}".` };
    }
  }
  return { ok: true, spec: sanitizeCustomGradeSpec(obj) };
}

export function parseColorGradeImport(rawJson: string):
  | { ok: true; kind: 'single'; name: string; spec: CustomColorGradeSpec }
  | { ok: true; kind: 'bundle'; presets: SavedColorGradePreset[] }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Malformed JSON — check commas, quotes, and braces.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a JSON object describing a color grade or preset bundle.' };
  }
  const obj = parsed as Record<string, unknown>;

  if (Array.isArray(obj.presets)) {
    const out: SavedColorGradePreset[] = [];
    for (let i = 0; i < Math.min(obj.presets.length, MAX_CUSTOM_GRADE_PRESETS); i++) {
      const item = obj.presets[i];
      if (!item || typeof item !== 'object') {
        return { ok: false, error: `Preset entry #${i + 1} is not an object.` };
      }
      const rec = item as Record<string, unknown>;
      const specObj = (rec.spec && typeof rec.spec === 'object' ? rec.spec : rec) as Record<string, unknown>;
      const v = validateSpecFields(specObj);
      if (!v.ok) return { ok: false, error: `Preset #${i + 1}: ${v.error}` };
      const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 32) : `Imported ${i + 1}`;
      const id =
        typeof rec.id === 'string' && rec.id.trim().startsWith('cg_')
          ? rec.id.trim().slice(0, 48)
          : `cg_imp_${Date.now()}_${i}`;
      out.push({ id, name, spec: v.spec });
    }
    if (out.length === 0) {
      return { ok: false, error: 'Bundle contains zero presets.' };
    }
    return { ok: true, kind: 'bundle', presets: out };
  }

  const target = (obj.spec && typeof obj.spec === 'object' ? obj.spec : obj) as Record<string, unknown>;
  const v = validateSpecFields(target);
  if (!v.ok) return { ok: false, error: v.error };
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 32) : 'Imported Grade';
  return { ok: true, kind: 'single', name, spec: v.spec };
}

/**
 * Draws a crisp miniature pixel-city skyline/block preview inside Settings
 * and applies the exact same post-blit color grade pass as the main map.
 */
export function drawColorGradePreviewScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeOfDay: 'day' | 'dusk' | 'night',
  spec: PixelColorGradeSpec,
  strengthPct: number,
  splitBeforeAfter: boolean
): void {
  const skyBands =
    timeOfDay === 'day'
      ? ['#2a5f94', '#4d8ec9', '#8cc2e8', '#c8e3f5']
      : timeOfDay === 'dusk'
        ? ['#201134', '#5c2450', '#b24b44', '#ee9c56']
        : ['#070a18', '#0e142e', '#172045', '#252b54'];

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const bh = Math.ceil(height / skyBands.length);
  skyBands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * bh, width, bh + 1);
  });

  // Pixel sun / moon
  ctx.fillStyle = timeOfDay === 'day' ? '#fff3b0' : timeOfDay === 'dusk' ? '#ffd580' : '#e4ebfc';
  ctx.fillRect(Math.round(width * 0.78), Math.round(height * 0.14), 16, 16);

  // Far & near skyline silhouettes + warm/cool windows
  const blocks = [
    { x: 0.02, w: 0.11, h: 0.56, c: '#232c3d' },
    { x: 0.12, w: 0.1, h: 0.72, c: '#1b2230' },
    { x: 0.23, w: 0.13, h: 0.48, c: '#283142' },
    { x: 0.37, w: 0.1, h: 0.82, c: '#161b26' },
    { x: 0.48, w: 0.14, h: 0.58, c: '#252d3c' },
    { x: 0.63, w: 0.11, h: 0.68, c: '#1a202c' },
    { x: 0.75, w: 0.13, h: 0.45, c: '#2c3342' },
    { x: 0.88, w: 0.11, h: 0.64, c: '#1c2330' },
  ];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const bx = Math.round(b.x * width);
    const bw = Math.round(b.w * width);
    const rectH = Math.round(b.h * height * 0.78);
    const by = Math.round(height * 0.82) - rectH;
    ctx.fillStyle = timeOfDay === 'day' ? '#3d4c63' : b.c;
    ctx.fillRect(bx, by, bw, rectH);
    const litColor = timeOfDay === 'day' ? '#c8e4ff' : i % 2 === 0 ? '#ffd078' : '#7ec8f5';
    ctx.fillStyle = litColor;
    for (let wy = by + 6; wy < Math.round(height * 0.78); wy += 9) {
      for (let wx = bx + 5; wx < bx + bw - 6; wx += 9) {
        if ((wx + wy + i) % 3 !== 0) {
          ctx.fillRect(wx, wy, 4, 5);
        }
      }
    }
  }

  // Street strip, crosswalk, water edge & passing pixel car
  const roadY = Math.round(height * 0.82);
  ctx.fillStyle = timeOfDay === 'day' ? '#343844' : '#181922';
  ctx.fillRect(0, roadY, width, height - roadY);
  ctx.fillStyle = '#4fb477';
  ctx.fillRect(0, roadY - 4, Math.round(width * 0.35), 4);
  ctx.fillStyle = '#c8963e';
  ctx.fillRect(Math.round(width * 0.35), roadY - 4, Math.round(width * 0.32), 4);
  ctx.fillStyle = '#4a7ba7';
  ctx.fillRect(Math.round(width * 0.67), roadY - 4, width, 4);
  ctx.fillStyle = '#d8d4c8';
  for (let dx = 12; dx < width; dx += 28) {
    ctx.fillRect(dx, roadY + Math.round((height - roadY) * 0.45), 14, 2);
  }
  ctx.fillStyle = '#c94c38';
  ctx.fillRect(Math.round(width * 0.28), roadY + 4, 14, 6);
  ctx.fillStyle = '#ffeeb0';
  ctx.fillRect(Math.round(width * 0.28) + 14, roadY + 5, 4, 4);

  // Apply grade either across full preview or right half when Before/After split is active
  if (splitBeforeAfter) {
    const mid = Math.round(width / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(mid, 0, width - mid, height);
    ctx.clip();
    applyPixelColorGradeSpec(ctx, width, height, spec, strengthPct);
    ctx.restore();
    ctx.fillStyle = '#ecebe4';
    ctx.fillRect(mid, 0, 1, height);
  } else {
    applyPixelColorGradeSpec(ctx, width, height, spec, strengthPct);
  }
  ctx.restore();
}
