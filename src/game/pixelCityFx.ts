/**
 * Shared visual utilities for the Beta Pixel City renderer:
 *  - 4x4 ordered Bayer dithering matrix for subtle shadow & fade transitions
 *  - Three-plane directional lighting math (fixed upper-left sun)
 *  - Seam-free integer ground tile snapping (eliminates fractional-zoom cracks)
 *  - Skewed hard-edge directional ground shadows (fixed upper-left sun)
 *  - Interactive screen-space Color Grade presets (zero sprite-cache rebuild)
 */

export type PixelColorGradePreset =
  | 'off'
  | 'clean'
  | 'warm_dusk'
  | 'cold_noir'
  | 'emerald'
  | 'vintage';

export interface PixelColorGradeSpec {
  id: PixelColorGradePreset;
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

/** Picks a deterministic random default Color Grade preset per city seed. */
export function pickDefaultCityColorGrade(citySeed: number): Exclude<PixelColorGradePreset, 'off'> {
  let h = (Math.floor(citySeed) * 374761393 + 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  const idx = ((h ^ (h >> 16)) >>> 0) % CITY_DEFAULT_GRADE_POOL.length;
  return CITY_DEFAULT_GRADE_POOL[idx];
}

/** Resolves effective color grade: follows per-city default when 'auto'/unset, else player pick. */
export function resolveEffectiveColorGrade(
  setting: 'auto' | PixelColorGradePreset | undefined,
  citySeed: number
): PixelColorGradePreset {
  if (!setting || setting === 'auto') {
    return pickDefaultCityColorGrade(citySeed);
  }
  return setting;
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

  ctx.save();

  if (spec.shadowHex && spec.shadowAlpha) {
    ctx.globalCompositeOperation = spec.shadowOp ?? 'multiply';
    ctx.globalAlpha = spec.shadowAlpha * s;
    ctx.fillStyle = spec.shadowHex;
    ctx.fillRect(0, 0, width, height);
  }

  if (spec.tintAlpha > 0) {
    ctx.globalCompositeOperation = spec.tintOp;
    ctx.globalAlpha = spec.tintAlpha * s;
    ctx.fillStyle = spec.tintHex;
    ctx.fillRect(0, 0, width, height);
  }

  if (spec.highlightHex && spec.highlightAlpha) {
    ctx.globalCompositeOperation = spec.highlightOp ?? 'screen';
    ctx.globalAlpha = spec.highlightAlpha * s;
    ctx.fillStyle = spec.highlightHex;
    ctx.fillRect(0, 0, width, height);
  }

  if (spec.vignetteAlpha && spec.vignetteAlpha > 0) {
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
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = spec.vignetteAlpha * s;
    ctx.drawImage(gradeVignetteCache.canvas, 0, 0, width, height);
  }

  ctx.restore();
}
