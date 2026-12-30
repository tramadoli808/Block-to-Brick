/**
 * Crisp integer-pixel isometric terrain sprites for Parks, Vacant Lots, Greenbelt Hills,
 * and Street/Lot Mini-Trees.
 * Matches the dual-LOD (64px near / 32px far) doubled isometric lattice used by
 * pixelRoadSprites.ts and pixelWaterSprites.ts so every terrain seam locks cleanly.
 */

import {
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  type PixelRoadLod,
  type PixelRoadMask,
} from './pixelRoadSprites';
import type { CityBiome } from './types';

export type PixelLandKind = 'park' | 'vacant' | 'hill';

export interface PixelLandGroundKey {
  kind: PixelLandKind;
  roadMask: PixelRoadMask; // true where neighbor is a road (draws park curb/border)
  variant: number;
  lod?: PixelRoadLod;
}

export interface PixelPropSpriteKey {
  variant: number;
  lod?: PixelRoadLod;
  hasBench?: boolean;
  cityBiome?: CityBiome;
}

export interface PixelMiniTreeKey {
  variant?: number;
  lod?: PixelRoadLod;
  cityBiome?: CityBiome;
}

export const PIXEL_HILL_NEAR_H = 56;
export const PIXEL_HILL_FAR_H = 28;
export const PIXEL_TREE_NEAR_H = 56;
export const PIXEL_TREE_FAR_H = 28;
export const PIXEL_VACANT_PROP_NEAR_H = 44;
export const PIXEL_VACANT_PROP_FAR_H = 22;

const landCache = new Map<string, HTMLCanvasElement>();

function hash2(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return (h ^ (h >> 16)) >>> 0;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPx(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha = 255): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
  const [r, g, b] = parseHex(hex);
  const idx = (iy * w + ix) * 4;
  if (alpha >= 255 || data[idx + 3] === 0) {
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = alpha;
  } else {
    const a = alpha / 255;
    data[idx] = Math.round(data[idx] * (1 - a) + r * a);
    data[idx + 1] = Math.round(data[idx + 1] * (1 - a) + g * a);
    data[idx + 2] = Math.round(data[idx + 2] * (1 - a) + b * a);
    data[idx + 3] = Math.min(255, Math.max(data[idx + 3], alpha));
  }
}

function paintDisc(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colFn: (dx: number, dy: number, distSq: number, px: number, py: number) => string | null,
  alpha = 255
): void {
  const x0 = Math.max(0, Math.floor(cx - rx - 1));
  const x1 = Math.min(w - 1, Math.ceil(cx + rx + 1));
  const y0 = Math.max(0, Math.floor(cy - ry - 1));
  const y1 = Math.min(h - 1, Math.ceil(cy + ry + 1));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = (px + 0.5 - cx) / Math.max(0.5, rx);
      const dy = (py + 0.5 - cy) / Math.max(0.5, ry);
      const distSq = dx * dx + dy * dy;
      if (distSq <= 1.0) {
        const col = colFn(dx, dy, distSq, px, py);
        if (col) setPx(data, w, h, px, py, col, alpha);
      }
    }
  }
}

interface CanopyPalette {
  litHi: string;
  lit: string;
  mid: string;
  midAlt: string;
  shade: string;
  deep: string;
  trunkLit: string;
  trunkShade: string;
}

const CANOPY_PALETTES: Record<
  'emerald' | 'olive' | 'moss' | 'autumn' | 'birch' | 'spruce' | 'palm' | 'arid',
  CanopyPalette
> = {
  emerald: {
    litHi: '#529867',
    lit: '#3f7d52',
    mid: '#2c5c3c',
    midAlt: '#244d32',
    shade: '#1a3a25',
    deep: '#112819',
    trunkLit: '#4d3726',
    trunkShade: '#2e2015',
  },
  olive: {
    litHi: '#6b9450',
    lit: '#537a3d',
    mid: '#3c5e2d',
    midAlt: '#324f25',
    shade: '#233b1b',
    deep: '#172812',
    trunkLit: '#54402b',
    trunkShade: '#332619',
  },
  moss: {
    litHi: '#4a8f6f',
    lit: '#387559',
    mid: '#265742',
    midAlt: '#1f4937',
    shade: '#163628',
    deep: '#0f251b',
    trunkLit: '#473628',
    trunkShade: '#2b2017',
  },
  autumn: {
    litHi: '#cc8345',
    lit: '#b06933',
    mid: '#874c24',
    midAlt: '#6e3d1d',
    shade: '#4f2b14',
    deep: '#361c0c',
    trunkLit: '#473425',
    trunkShade: '#2b1f15',
  },
  birch: {
    litHi: '#78ad58',
    lit: '#5d8f44',
    mid: '#426b31',
    midAlt: '#365928',
    shade: '#26421d',
    deep: '#192d13',
    trunkLit: '#cfc9bc',
    trunkShade: '#7d786f',
  },
  spruce: {
    litHi: '#3d735b',
    lit: '#2d5c47',
    mid: '#1f4535',
    midAlt: '#19382b',
    shade: '#11291f',
    deep: '#0a1c14',
    trunkLit: '#402c1e',
    trunkShade: '#261910',
  },
  palm: {
    litHi: '#6ba854',
    lit: '#51873f',
    mid: '#39662d',
    midAlt: '#2e5424',
    shade: '#1f3b18',
    deep: '#14290f',
    trunkLit: '#705841',
    trunkShade: '#453526',
  },
  arid: {
    litHi: '#859c56',
    lit: '#6a8042',
    mid: '#4e6130',
    midAlt: '#415228',
    shade: '#2f3d1d',
    deep: '#1f2912',
    trunkLit: '#614d38',
    trunkShade: '#3d2f21',
  },
};

/**
 * Ground diamond sprite for parks, vacant lots, and hill bases (16 distinct variants).
 */
export function getPixelLandGroundSprite(key: PixelLandGroundKey): HTMLCanvasElement {
  const { kind, roadMask, variant, lod = 'near' } = key;
  const maskBits =
    (roadMask.left ? 1 : 0) |
    (roadMask.right ? 2 : 0) |
    (roadMask.up ? 4 : 0) |
    (roadMask.down ? 8 : 0);
  const v = variant & 15;
  const cacheId = `ground2:${lod}:${kind}:${maskBits}:${v}`;
  const existing = landCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const scale = isNear ? 2 : 1;
  const maxSpan = w;
  const centerBiasX = w - 1;
  const centerBiasY = h - 1;
  const borderBand = 27 * scale;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      const adu = Math.abs(du);
      const adv = Math.abs(dv);
      if (adu > maxSpan || adv > maxSpan) continue;

      const hval = hash2(px, py, v * 29 + maskBits * 13 + (isNear ? 7 : 3));

      // Crisp low border trim where lot meets road
      const onLitRoad = (roadMask.left && du < -borderBand) || (roadMask.up && dv < -borderBand);
      const onShadeRoad = (roadMask.right && du > borderBand) || (roadMask.down && dv > borderBand);
      if (onLitRoad || onShadeRoad) {
        if (kind === 'vacant') {
          setPx(data, w, h, px, py, onLitRoad ? '#34353a' : '#1f2024');
        } else {
          setPx(data, w, h, px, py, onLitRoad ? '#2d3b32' : '#19221c');
        }
        continue;
      }

      if (kind === 'vacant') {
        let col = '#20221c';
        const weedNoise = Math.sin((du + v * 9) * 0.14) + Math.cos((dv - v * 7) * 0.16);
        if (weedNoise > 0.5) {
          col = (hval & 3) === 0 ? '#273825' : '#1e2e1d';
        } else if (weedNoise < -0.5) {
          col = '#191a16';
        }
        // Cracked concrete slab in varied quadrants
        const slabShiftU = ((v & 3) - 1.5) * 6 * scale;
        const slabShiftV = (((v >> 2) & 3) - 1.5) * 5 * scale;
        if (
          v % 3 !== 0 &&
          du >= slabShiftU - 10 * scale &&
          du <= slabShiftU + 10 * scale &&
          dv >= slabShiftV - 8 * scale &&
          dv <= slabShiftV + 8 * scale
        ) {
          const crack = isNear && Math.abs(du - dv + (v & 7)) <= 1;
          col = crack ? '#141517' : (hval & 7) === 0 ? '#242528' : '#2c2d30';
        } else if (isNear && (hval & 31) === 0) {
          col = (v & 1) === 0 ? '#323629' : '#4a3d2a'; // pebbles or dry soil speck
        }
        setPx(data, w, h, px, py, col);
      } else {
        let col = kind === 'hill' ? '#17281d' : '#192d20';
        const turfWave = Math.sin((du + v * 5) * 0.12) + Math.cos((dv + v * 11) * 0.12);
        if (turfWave > 0.62) {
          col = kind === 'hill' ? '#1d3324' : '#203828';
        } else if (turfWave < -0.72) {
          col = '#132319';
        }

        if (isNear) {
          // Stepping-stone path across select park lawns (varied axis/angle)
          if (kind === 'park' && (v === 2 || v === 7 || v === 12)) {
            const axisVal = v === 7 ? du : dv;
            const alongVal = v === 7 ? dv : du;
            if (Math.abs(axisVal) <= 4 && Math.abs(alongVal) % 14 <= 6) {
              col = (hval & 3) === 0 ? '#3d4145' : '#32363a';
            }
          } else if (kind === 'park' && (v === 5 || v === 13) && Math.hypot(du + 4, dv - 2) < 9) {
            // Damp clover / muddy hollow
            col = '#15241c';
          } else if ((hval & 31) === 0) {
            col = '#25422e';
          } else if (kind === 'park' && (hval & 63) === 1) {
            // Scattered wildflowers or autumn fallen leaves depending on variant
            col = v === 4 || v === 11 ? '#7d5b2d' : v === 3 || v === 14 ? '#9e8e42' : '#386146';
          }
        }
        setPx(data, w, h, px, py, col);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Elevated pixel-art greenbelt hill ridge sprite (16 height/shape/biome-aware variants).
 */
export function getPixelHillSprite(key: PixelPropSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near', cityBiome = 'temperate' } = key;
  const v = variant & 15;
  const cacheId = `hill2:${lod}:${cityBiome}:${v}`;
  const existing = landCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? PIXEL_HILL_NEAR_H : PIXEL_HILL_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const s = isNear ? 2 : 1;

  // Base diamond center sits at y = 20 * s (40 near, 20 far) leaving 24px upper headroom
  const baseCY = 20 * s;

  // Biome-adapted hill palette
  const isArid = cityBiome === 'desert';
  const isCoast = cityBiome === 'coastal';
  const topLit = isArid ? '#7a5f3f' : isCoast ? '#4c6e46' : '#3a6e4b';
  const topHi = isArid ? '#94754f' : isCoast ? '#5d8455' : '#47855b';
  const topShade = isArid ? '#544029' : isCoast ? '#334d30' : '#264a32';
  const cliffLit = isArid ? '#6e4e35' : isCoast ? '#4d5246' : '#3c493c';
  const cliffShade = isArid ? '#3b291c' : '#16201a';
  const cliffDark = isArid ? '#2b1d14' : '#101813';

  const archetype = v & 3; // 0: stepped terrace, 1: tall twin bluff, 2: gentle knoll + path, 3: wooded knoll
  const baseLayers = archetype === 1 ? 6 * s : archetype === 2 ? 3 * s : 5 * s;

  // Ground cast shadow shifted SE
  paintDisc(data, w, h, 16.8 * s, baseCY + 0.4 * s, 12.6 * s, 6.0 * s, () => '#0c1710', 175);

  // Lower rocky-earth terrace mound
  for (let layer = 0; layer < baseLayers; layer++) {
    const yOff = baseCY - 0.5 * s - layer;
    const radScale = 1 - layer * (0.042 / s);
    paintDisc(data, w, h, 16 * s, yOff, 11.6 * s * radScale, 5.4 * s * radScale, (dx, dy, _d, px, py) => {
      const hval = hash2(px, py, v * 17 + layer);
      if (dy > 0.42) {
        if (dx < 0) return (hval & 3) === 0 ? topShade : cliffLit;
        return (hval & 3) === 0 ? cliffShade : cliffDark;
      }
      if (layer >= baseLayers - 1) {
        return dx < -0.15 ? topLit : topShade;
      }
      return dx < 0 ? ((hval & 7) === 0 ? topLit : '#2b5539') : '#183020';
    });
  }

  // Secondary upper crest shifted by variant
  const crestX = (15 + ((v & 1) === 0 ? 1.5 : -1.5)) * s;
  const crestLayers = archetype === 1 ? 4 * s : archetype === 2 ? 2 * s : 3 * s;
  const crestStartY = baseCY - 0.5 * s - baseLayers + 1.5 * s;
  for (let layer = 0; layer < crestLayers; layer++) {
    const yOff = crestStartY - layer;
    const radScale = 1 - layer * (0.095 / s);
    paintDisc(data, w, h, crestX, yOff, 6.4 * s * radScale, 3.2 * s * radScale, (dx, dy, _d, px, py) => {
      const hval = hash2(px, py, v * 31 + layer);
      if (layer >= crestLayers - 1) return dx < 0.1 ? topHi : topShade;
      if (dy > 0.35 && dx >= 0) return cliffShade;
      return (hval & 3) === 0 ? topLit : topShade;
    });
  }

  // Twin mini sub-crest or exposed granite boulder on tall/rocky ridges
  if ((archetype === 1 || (v >> 2) === 2) && isNear) {
    const bx = crestX + ((v & 1) === 0 ? -9 : 8);
    const by = baseCY - baseLayers + 2;
    paintDisc(data, w, h, bx, by, 4, 2.5, (dx, dy) =>
      dy > 0.2 ? '#2b302e' : dx < 0 ? '#69736f' : '#4a524f'
    );
  }

  // Winding dirt footpath up the gentle knoll
  if (archetype === 2 && isNear) {
    for (let k = -6; k <= 6; k++) {
      const fx = Math.round(16 * s + k * 1.4);
      const fy = Math.round(baseCY - 2 - (6 - Math.abs(k)) * 0.7 + Math.sin(k * 0.7) * 1.2);
      setPx(data, w, h, fx, fy, '#5c4d3b');
      setPx(data, w, h, fx, fy + 1, '#42372a');
    }
  }

  // Hilltop trees / pines / scrub depending on variant & biome
  const crestTopY = Math.round(crestStartY - crestLayers);
  if (archetype === 3 || v === 5 || v === 13) {
    const drawHillTree = (tx: number, ty: number, rad: number, isPine: boolean) => {
      const pal = isPine ? CANOPY_PALETTES.spruce : isArid ? CANOPY_PALETTES.arid : CANOPY_PALETTES.emerald;
      for (let k = 0; k < 2 * s; k++) setPx(data, w, h, tx, ty - k, pal.trunkLit);
      if (isPine) {
        for (let t = 0; t < 3; t++) {
          const rx = Math.max(1.5, (3 - t) * 1.15) * s;
          paintDisc(data, w, h, tx, ty - 2 * s - t * 2.2 * s, rx, 1.4 * s, (dx, dy) =>
            dy > 0.35 ? pal.deep : dx < 0 ? pal.lit : pal.shade
          );
        }
      } else {
        paintDisc(data, w, h, tx, ty - Math.round(rad * 1.1) - s, rad, rad * 0.85, (dx, dy, distSq, px, py) => {
          const hv = hash2(px, py, v * 19);
          if (distSq > 0.8 && (hv & 3) === 0) return null;
          if (dx + dy < -0.3) return pal.lit;
          if (dx + dy > 0.4) return pal.shade;
          return pal.mid;
        });
      }
    };
    const usePine = cityBiome === 'forest' || v === 7 || v === 15;
    drawHillTree(crestX + (v % 2 === 0 ? -3 : 3), crestTopY + s, 3.2 * s, usePine);
    if (v >= 8) {
      drawHillTree(crestX + (v % 2 === 0 ? 7 : -7), crestTopY + 3 * s, 2.3 * s, usePine);
    }
  } else if (isNear) {
    // Shrub tuft + wildflower speckles on crest
    const sx = crestX + (v % 2 === 0 ? 3 : -4);
    const sy = crestTopY + 2;
    paintDisc(data, w, h, sx, sy, 2.5, 1.8, (dx) => (dx < 0 ? topHi : topLit));
    if (v % 3 === 0) {
      setPx(data, w, h, sx - 6, sy + 3, '#c7b85a');
      setPx(data, w, h, sx + 5, sy + 2, '#9a7eb8');
    }
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Elevated pixel-art park tree cluster + optional bench sprite (16 distinct variants + biome support).
 */
export function getPixelTreeClusterSprite(key: PixelPropSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near', hasBench = false, cityBiome = 'temperate' } = key;
  const v = variant & 15;
  const cacheId = `trees2:${lod}:${cityBiome}:${v}:${hasBench ? 1 : 0}`;
  const existing = landCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? PIXEL_TREE_NEAR_H : PIXEL_TREE_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const s = isNear ? 2 : 1;
  // Ground diamond center sits at y = 20 * s (so y ranges roughly 16*s..24*s across diamond)
  const yShift = 5 * s;

  const drawDeciduous = (
    tx: number,
    baseY: number,
    trunkH: number,
    radX: number,
    radY: number,
    pal: CanopyPalette,
    tintOff: number,
    mulchRing = false
  ) => {
    // Ground contact shadow
    paintDisc(data, w, h, tx + s * 1.1, baseY, radX * 1.15, radX * 0.52, () => '#0e1d13', 180);
    if (mulchRing && isNear) {
      paintDisc(data, w, h, tx, baseY, 4.2, 2.2, (_dx, _dy, dsq) => (dsq > 0.65 ? '#595d61' : '#3a2d20'));
    }
    // Trunk
    const tH = Math.max(2, Math.round(trunkH));
    for (let ty = 0; ty < tH; ty++) {
      setPx(data, w, h, tx, baseY - ty, pal.trunkLit);
      if (isNear && (radX >= 4 * s || ty < tH * 0.65)) {
        setPx(data, w, h, tx + 1, baseY - ty, pal.trunkShade);
      }
    }
    // Leaf canopy (supports multi-lobe organic silhouette)
    const cy = baseY - tH - Math.round(radY * 0.62);
    paintDisc(data, w, h, tx, cy, radX, radY, (dx, dy, distSq, px, py) => {
      const hval = hash2(px, py, v * 43 + tintOff);
      if (distSq > 0.72 && (hval & 3) === 0) return null;
      if (dx + dy < -0.6) return (hval & 3) === 0 ? pal.litHi : pal.lit;
      if (dx + dy < -0.1) return pal.lit;
      if (dx + dy > 0.48) return (hval & 3) === 0 ? pal.deep : pal.shade;
      return (hval & 3) === 0 ? pal.mid : pal.midAlt;
    });
  };

  const drawPine = (tx: number, baseY: number, tiers: number, baseRad: number, pal: CanopyPalette) => {
    paintDisc(data, w, h, tx + s, baseY, baseRad * 1.15, baseRad * 0.5, () => '#0e1d13', 180);
    const trunkH = Math.max(3, Math.round(tiers * 1.1 * s));
    for (let ty = 0; ty < trunkH; ty++) {
      setPx(data, w, h, tx, baseY - ty, pal.trunkLit);
      if (isNear) setPx(data, w, h, tx + 1, baseY - ty, pal.trunkShade);
    }
    for (let t = 0; t < tiers; t++) {
      const tierY = baseY - Math.round((2.2 + t * 2.3) * s);
      const rad = Math.max(1.4 * s, baseRad * (1 - t / (tiers + 0.5)));
      paintDisc(data, w, h, tx, tierY, rad, rad * 0.68, (dx, dy, distSq, px, py) => {
        const hv = hash2(px, py, v * 29 + t);
        if (distSq > 0.76 && (hv & 2) === 0) return null;
        if (dx + dy < -0.35) return pal.litHi;
        if (dx + dy > 0.35) return pal.deep;
        return (hv & 1) === 0 ? pal.mid : pal.shade;
      });
    }
  };

  const drawPalm = (tx: number, baseY: number, heightPx: number, lean: number, pal: CanopyPalette) => {
    paintDisc(data, w, h, tx + lean + s, baseY, 3.6 * s, 1.8 * s, () => '#101f15', 165);
    let topX = tx;
    let topY = baseY;
    for (let k = 0; k < heightPx; k++) {
      const t = k / Math.max(1, heightPx - 1);
      const px = Math.round(tx + lean * t * t);
      const py = baseY - k;
      setPx(data, w, h, px, py, k % 2 === 0 ? pal.trunkLit : pal.trunkShade);
      topX = px;
      topY = py;
    }
    // Spreading palm fronds
    const fronds = [
      [-4.2 * s, -0.5 * s],
      [4.2 * s, -0.2 * s],
      [-2.8 * s, -2.5 * s],
      [2.8 * s, -2.2 * s],
      [-2.2 * s, 1.6 * s],
      [2.2 * s, 1.8 * s],
    ];
    for (const [fx, fy] of fronds) {
      const steps = Math.max(3, Math.round(4 * s));
      for (let step = 1; step <= steps; step++) {
        const r = step / steps;
        const droop = r * r * 1.4 * s;
        const x = Math.round(topX + fx * r);
        const y = Math.round(topY + fy * r + droop);
        setPx(data, w, h, x, y, fx < 0 ? pal.lit : pal.mid);
        if (isNear && step < steps) setPx(data, w, h, x, y + 1, pal.shade);
      }
    }
    setPx(data, w, h, topX, topY - 1, pal.litHi);
  };

  const drawBush = (bx: number, by: number, rad: number, pal: CanopyPalette, flowerCol?: string) => {
    paintDisc(data, w, h, bx + 1, by, rad * 1.1, rad * 0.55, () => '#101e14', 155);
    paintDisc(data, w, h, bx, by - s * 0.7, rad, rad * 0.78, (dx, dy, distSq, px, py) => {
      const hv = hash2(px, py, v * 17);
      if (flowerCol && isNear && (hv & 15) === 0) return flowerCol;
      if (distSq > 0.8 && (hv & 3) === 0) return null;
      return dx + dy < -0.2 ? pal.lit : dx + dy > 0.4 ? pal.shade : pal.mid;
    });
  };

  const drawBoulder = (rx: number, ry: number, rad: number) => {
    paintDisc(data, w, h, rx, ry, rad, rad * 0.65, (dx, dy) =>
      dy > 0.25 ? '#2b302e' : dx < 0 ? '#6e7875' : '#4b5250'
    );
  };

  const mainPal =
    cityBiome === 'desert'
      ? v % 3 === 0
        ? CANOPY_PALETTES.arid
        : CANOPY_PALETTES.olive
      : cityBiome === 'coastal'
        ? v % 2 === 0
          ? CANOPY_PALETTES.palm
          : CANOPY_PALETTES.emerald
        : cityBiome === 'forest'
          ? v % 3 === 0
            ? CANOPY_PALETTES.birch
            : CANOPY_PALETTES.spruce
          : v === 4 || v === 11
            ? CANOPY_PALETTES.autumn
            : v === 1 || v === 9
              ? CANOPY_PALETTES.birch
              : v % 2 === 0
                ? CANOPY_PALETTES.emerald
                : CANOPY_PALETTES.olive;

  const altPal =
    cityBiome === 'forest'
      ? CANOPY_PALETTES.moss
      : v === 11
        ? CANOPY_PALETTES.olive
        : v % 3 === 0
          ? CANOPY_PALETTES.moss
          : CANOPY_PALETTES.emerald;

  // 16 Distinct Silhouette & Height Compositions
  const pattern = v & 7;
  const mirrored = (v & 8) !== 0;
  const mx = (x: number) => (mirrored ? 32 * s - x : x);

  if (cityBiome === 'coastal' && (pattern === 2 || pattern === 6)) {
    // Coastal palm grove + flowering shrub
    drawPalm(mx(11 * s), 15.5 * s + yShift, 8.5 * s, (mirrored ? 1 : -1) * 2 * s, CANOPY_PALETTES.palm);
    drawPalm(mx(20 * s), 18 * s + yShift, 6.5 * s, (mirrored ? -1 : 1) * 1.5 * s, CANOPY_PALETTES.palm);
    drawBush(mx(15 * s), 19.5 * s + yShift, 2.2 * s, CANOPY_PALETTES.emerald, '#e39b78');
  } else if (cityBiome === 'forest' && (pattern === 1 || pattern === 5)) {
    // Towering forest conifers + mossy boulder
    drawPine(mx(12 * s), 16 * s + yShift, 5, 4.4 * s, CANOPY_PALETTES.spruce);
    drawPine(mx(21 * s), 18.5 * s + yShift, 3, 3.3 * s, CANOPY_PALETTES.moss);
    if (isNear) drawBoulder(mx(15 * s), 20 * s + yShift, 2.4 * s);
  } else if (pattern === 0) {
    // Towering hero specimen oak + stone mulch ring + side sapling
    drawDeciduous(mx(21.5 * s), 16.5 * s + yShift, 3.2 * s, 2.8 * s, 3.2 * s, altPal, 3);
    drawDeciduous(mx(13 * s), 18 * s + yShift, 6.2 * s, 5.2 * s, 5.2 * s, mainPal, 7, true);
  } else if (pattern === 1) {
    // Tall slender poplars / birches with elevated crowns
    drawDeciduous(mx(11 * s), 14.5 * s + yShift, 5.5 * s, 2.8 * s, 4.8 * s, mainPal, 11);
    drawDeciduous(mx(18.5 * s), 16.5 * s + yShift, 6.8 * s, 3.1 * s, 5.4 * s, mainPal, 15);
    drawDeciduous(mx(22.5 * s), 19 * s + yShift, 3.5 * s, 2.2 * s, 3.2 * s, altPal, 19);
  } else if (pattern === 2) {
    // Broad wide-canopy shade tree + flowering bush
    drawDeciduous(mx(15.5 * s), 17.2 * s + yShift, 4.0 * s, 6.2 * s, 4.2 * s, mainPal, 23, true);
    drawBush(mx(23 * s), 19.2 * s + yShift, 2.4 * s, altPal, '#d9ba57');
  } else if (pattern === 3) {
    // Dense 3-tree copse with stepped heights
    drawDeciduous(mx(11 * s), 15 * s + yShift, 4.5 * s, 3.6 * s, 3.8 * s, altPal, 27);
    drawDeciduous(mx(20.5 * s), 15.8 * s + yShift, 5.5 * s, 4.0 * s, 4.4 * s, mainPal, 31);
    drawDeciduous(mx(15 * s), 19 * s + yShift, 3.2 * s, 3.2 * s, 3.0 * s, mainPal, 35);
  } else if (pattern === 4) {
    // Mixed pine + broadleaf park corner
    drawPine(mx(11.5 * s), 15.5 * s + yShift, 4, 4.0 * s, CANOPY_PALETTES.spruce);
    drawDeciduous(mx(20.5 * s), 18 * s + yShift, 4.8 * s, 4.2 * s, 4.0 * s, mainPal, 39);
  } else if (pattern === 5) {
    // Open sunlit glade: medium maple + mossy rock + dual bushes
    drawDeciduous(mx(19 * s), 16 * s + yShift, 4.6 * s, 4.2 * s, 4.2 * s, mainPal, 43);
    drawBush(mx(10 * s), 17.5 * s + yShift, 2.5 * s, altPal, '#cfc3e8');
    if (isNear) drawBoulder(mx(14 * s), 19.5 * s + yShift, 2.2 * s);
  } else if (pattern === 6) {
    // Twin balanced medium-tall avenue trees
    drawDeciduous(mx(11.5 * s), 16.5 * s + yShift, 5.2 * s, 3.8 * s, 4.2 * s, mainPal, 47);
    drawDeciduous(mx(20.5 * s), 18 * s + yShift, 4.5 * s, 3.6 * s, 3.8 * s, altPal, 51);
  } else {
    // Desert / arid specimen scrub or autumn cluster + boulders
    if (cityBiome === 'desert') {
      drawPalm(mx(16 * s), 17.5 * s + yShift, 7.5 * s, (mirrored ? 1 : -1) * 1.5 * s, CANOPY_PALETTES.arid);
      drawBush(mx(10.5 * s), 18.5 * s + yShift, 2.2 * s, CANOPY_PALETTES.arid);
    } else {
      drawDeciduous(mx(13.5 * s), 16.5 * s + yShift, 5.4 * s, 4.4 * s, 4.6 * s, CANOPY_PALETTES.autumn, 55);
      drawBush(mx(21 * s), 18.5 * s + yShift, 2.3 * s, CANOPY_PALETTES.olive);
    }
  }

  // Optional tiny wooden park bench + bollard lantern on near LOD
  if (hasBench && isNear) {
    const bx = mirrored ? 20 : 35;
    const by = 44;
    for (let i = 0; i < 6; i++) {
      setPx(data, w, h, bx + i, by - Math.floor(i / 2), '#664c36');
      setPx(data, w, h, bx + i, by + 1 - Math.floor(i / 2), '#36271b');
    }
    if ((v & 1) === 0) {
      // Tiny iron park lantern post next to bench
      for (let ly = 0; ly < 6; ly++) setPx(data, w, h, bx + 7, by - ly, '#2a2e36');
      setPx(data, w, h, bx + 7, by - 6, '#e0b865');
    }
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Low-profile & overgrown props for vacant lots (volunteer saplings, weeds, rubble, crates, tires).
 */
export function getPixelVacantPropSprite(key: PixelPropSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near' } = key;
  const v = variant & 15;
  const cacheId = `vacantprop2:${lod}:${v}`;
  const existing = landCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? PIXEL_VACANT_PROP_NEAR_H : PIXEL_VACANT_PROP_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const s = isNear ? 2 : 1;
  const yBase = 16 * s; // matches +6px taller canvas headroom above bottom

  // Wild scrub bush / goldenrod cluster
  const bx = ((v % 2 === 0 ? 11.5 : 19.5) + ((v & 4) !== 0 ? 1.5 : -1.0)) * s;
  const by = yBase - 0.5 * s;
  paintDisc(data, w, h, bx, by, (2.4 + (v & 1) * 0.8) * s, 2.0 * s, (dx, dy, _d, px, py) => {
    const hval = hash2(px, py, v * 11);
    if (isNear && (v === 3 || v === 11) && (hval & 7) === 0) return '#b59d43'; // ragweed blooms
    if (dx + dy < -0.2) return '#385434';
    return (hval & 1) === 0 ? '#263b23' : '#1b2b1a';
  });

  // Volunteer wild sapling growing through cracked concrete on select lots
  if (v % 3 === 1) {
    const tx = (v % 2 === 0 ? 20 : 12) * s;
    for (let ty = 0; ty < 4 * s; ty++) setPx(data, w, h, tx, yBase - ty, '#453526');
    paintDisc(data, w, h, tx, yBase - 5 * s, 2.6 * s, 2.5 * s, (dx, dy, distSq, px, py) => {
      const hv = hash2(px, py, v * 23);
      if (distSq > 0.78 && (hv & 3) === 0) return null;
      return dx + dy < -0.2 ? '#4d7c49' : '#2a4a2b';
    });
  } else {
    // Rubble, weathered crate, or stacked tires
    const rx = (v % 2 === 0 ? 18.5 : 11.5) * s;
    const ry = yBase + 0.5 * s;
    if ((v & 3) === 0) {
      paintDisc(data, w, h, rx, ry, 2.8 * s, 1.5 * s, (dx, dy) =>
        dy < 0 ? (dx < 0 ? '#52545c' : '#383a40') : '#222428'
      );
    } else if ((v & 3) === 2) {
      // Stacked tires
      paintDisc(data, w, h, rx, ry, 1.9 * s, 1.1 * s, () => '#1b1d21');
      paintDisc(data, w, h, rx, ry - 1.4 * s, 1.7 * s, 0.9 * s, (_dx, _dy, dsq) =>
        dsq < 0.25 ? '#0d0e11' : '#272a30'
      );
    } else {
      // Wooden crate / pallet
      for (let dx = -2 * s; dx <= 2 * s; dx++) {
        for (let dy = -s; dy <= s; dy++) {
          setPx(data, w, h, rx + dx, ry + dy, dy < 0 ? '#54402f' : '#33271c');
        }
      }
    }
  }

  // Subtle corner chain-link fence posts on near LOD
  if (isNear && v % 5 !== 4) {
    const drawPost = (px: number, py: number) => {
      for (let k = 0; k < 5; k++) {
        setPx(data, w, h, px, py - k, k === 4 ? '#696d78' : '#454850');
      }
    };
    drawPost(18, 22);
    drawPost(45, 22);
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Varied single/dual pixel-art mini-tree sprite for prop_tree on residential/park/lot corners.
 * Supports backwards-compatible call styles:
 * - getPixelMiniTreeSprite('near')
 * - getPixelMiniTreeSprite({ variant, lod, cityBiome })
 */
export function getPixelMiniTreeSprite(
  arg: PixelRoadLod | PixelMiniTreeKey = 'near'
): HTMLCanvasElement {
  const opts: PixelMiniTreeKey = typeof arg === 'string' ? { lod: arg } : arg;
  const v = (opts.variant ?? 0) % 12;
  const lod = opts.lod ?? 'near';
  const cityBiome = opts.cityBiome ?? 'temperate';
  const cacheId = `minitree2:${lod}:${cityBiome}:${v}`;
  const existing = landCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 22 : 11;
  const h = isNear ? 26 : 13;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const s = isNear ? 2 : 1;
  const cx = Math.floor(w / 2);
  const footY = h - 1;

  const pal =
    cityBiome === 'coastal' && v % 3 === 0
      ? CANOPY_PALETTES.palm
      : cityBiome === 'desert'
        ? CANOPY_PALETTES.arid
        : cityBiome === 'forest' && v % 2 === 0
          ? CANOPY_PALETTES.spruce
          : v === 4 || v === 10
            ? CANOPY_PALETTES.autumn
            : v === 2 || v === 8
              ? CANOPY_PALETTES.birch
              : v % 2 === 0
                ? CANOPY_PALETTES.emerald
                : CANOPY_PALETTES.olive;

  const shapeKind = v % 6; // 0: classic, 1: tall cypress, 2: birch/poplar, 3: low shrub, 4: pine/palm, 5: dual saplings

  if (shapeKind === 1) {
    // Tall slim columnar cypress / poplar
    for (let ty = 0; ty < 3 * s; ty++) setPx(data, w, h, cx, footY - ty, pal.trunkLit);
    paintDisc(data, w, h, cx, footY - 6.5 * s, 2.2 * s, 5.2 * s, (dx, dy, dsq, px, py) => {
      const hv = hash2(px, py, v * 13);
      if (dsq > 0.78 && (hv & 3) === 0) return null;
      return dx + dy < -0.25 ? pal.lit : dx + dy > 0.35 ? pal.shade : pal.mid;
    });
  } else if (shapeKind === 2) {
    // Tall slender maple/birch with high airy canopy
    for (let ty = 0; ty < 5 * s; ty++) setPx(data, w, h, cx, footY - ty, pal.trunkLit);
    paintDisc(data, w, h, cx, footY - 7.5 * s, 3.4 * s, 3.4 * s, (dx, dy, dsq, px, py) => {
      const hv = hash2(px, py, v * 19);
      if (dsq > 0.75 && (hv & 3) === 0) return null;
      return dx + dy < -0.25 ? pal.litHi : dx + dy > 0.4 ? pal.shade : pal.mid;
    });
  } else if (shapeKind === 3) {
    // Low ornamental flowering shrub
    paintDisc(data, w, h, cx, footY - 2 * s, 3.2 * s, 2.2 * s, (dx, dy, dsq, px, py) => {
      const hv = hash2(px, py, v * 23);
      if (isNear && (hv & 15) === 0) return '#e3c468';
      if (dsq > 0.8 && (hv & 2) === 0) return null;
      return dx + dy < -0.2 ? pal.lit : pal.shade;
    });
  } else if (shapeKind === 4) {
    if (cityBiome === 'coastal' || (cityBiome === 'desert' && v >= 6)) {
      // Curved mini palm
      let tx = cx - s;
      for (let ty = 0; ty < 7 * s; ty++) {
        tx = Math.round(cx - s + (ty / (7 * s)) * 2 * s);
        setPx(data, w, h, tx, footY - ty, pal.trunkLit);
      }
      const topY = footY - 7 * s;
      for (const [fx, fy] of [[-3.5 * s, 0], [3.5 * s, 0], [-2.5 * s, -2 * s], [2.5 * s, -2 * s]]) {
        for (let k = 1; k <= 3 * s; k++) {
          const t = k / (3 * s);
          setPx(data, w, h, tx + fx * t, topY + fy * t + t * t * s, fx < 0 ? pal.lit : pal.mid);
        }
      }
    } else {
      // Tiered mini evergreen
      for (let ty = 0; ty < 3 * s; ty++) setPx(data, w, h, cx, footY - ty, pal.trunkLit);
      for (let tier = 0; tier < 3; tier++) {
        const ty = footY - (3 + tier * 2.4) * s;
        const rx = (3.4 - tier * 0.9) * s;
        paintDisc(data, w, h, cx, ty, rx, 1.8 * s, (dx, dy) =>
          dx + dy < -0.2 ? pal.litHi : dx + dy > 0.35 ? pal.deep : pal.mid
        );
      }
    }
  } else if (shapeKind === 5) {
    // Dual staggered yard saplings (one tall, one short)
    for (let ty = 0; ty < 4 * s; ty++) setPx(data, w, h, cx - 2 * s, footY - ty, pal.trunkLit);
    paintDisc(data, w, h, cx - 2 * s, footY - 6 * s, 2.5 * s, 2.6 * s, (dx, dy) =>
      dx + dy < -0.2 ? pal.lit : pal.shade
    );
    for (let ty = 0; ty < 2 * s; ty++) setPx(data, w, h, cx + 2.5 * s, footY - ty, pal.trunkShade);
    paintDisc(data, w, h, cx + 2.5 * s, footY - 3.5 * s, 2.0 * s, 1.8 * s, (dx, dy) =>
      dx + dy < -0.2 ? pal.litHi : pal.mid
    );
  } else {
    // Classic rounded yard tree (slightly taller/fuller)
    for (let ty = 0; ty < 3.5 * s; ty++) setPx(data, w, h, cx, footY - ty, pal.trunkLit);
    paintDisc(data, w, h, cx, footY - 5.5 * s, 3.6 * s, 3.2 * s, (dx, dy, dsq, px, py) => {
      const hv = hash2(px, py, v * 31);
      if (dsq > 0.78 && (hv & 3) === 0) return null;
      if (dx + dy < -0.3) return pal.litHi;
      if (dx + dy > 0.4) return pal.shade;
      return pal.mid;
    });
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}
