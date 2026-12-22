/**
 * Crisp integer-pixel isometric water, shoreline, and wooden pier sprite bakery.
 * Uses the exact same dual-LOD (64x32 near, 32x16 far) doubled isometric lattice
 * as pixelRoadSprites.ts so water edges and roads lock together cleanly.
 *
 * Neighbor conventions (true = neighbor is also water / bridgeOverWater):
 * - left  (col - 1, row): top-left edge     (du < 0)
 * - right (col + 1, row): bottom-right edge (du > 0)
 * - up    (col, row - 1): top-right edge    (dv < 0)
 * - down  (col, row + 1): bottom-left edge  (dv > 0)
 */

import {
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  type PixelRoadLod,
  type PixelRoadMask,
} from './pixelRoadSprites';

export type PixelWaterKind = 'river' | 'lake' | 'pond';

export interface PixelWaterSpriteKey {
  waterKind: PixelWaterKind;
  mask: PixelRoadMask;
  variant: number;
  underBridge?: boolean;
  lod?: PixelRoadLod;
}

export interface PixelDockSpriteKey {
  variant: number;
  lod?: PixelRoadLod;
}

export const PIXEL_DOCK_NEAR_EXTRA_H = 6;
export const PIXEL_DOCK_FAR_EXTRA_H = 3;

const waterCache = new Map<string, HTMLCanvasElement>();
const dockCache = new Map<string, HTMLCanvasElement>();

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
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const [r, g, b] = parseHex(hex);
  const idx = (y * w + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

interface WaterPalette {
  deep: string;
  mid: string;
  shallow: string;
  ripple: string;
  foam: string;
  bridgeShadow: string;
  bankCapLit: string;
  bankCapShade: string;
  wallUpper: string;
  wallLower: string;
  seShadow: string;
}

function getWaterPalette(kind: PixelWaterKind): WaterPalette {
  if (kind === 'lake') {
    return {
      deep: '#0c1f2e',
      mid: '#0f2638',
      shallow: '#14334a',
      ripple: '#1b435e',
      foam: '#356c8e',
      bridgeShadow: '#081520',
      bankCapLit: '#2e3540',
      bankCapShade: '#1d222b',
      wallUpper: '#202630',
      wallLower: '#141922',
      seShadow: '#091722',
    };
  }
  if (kind === 'pond') {
    return {
      deep: '#132a2d',
      mid: '#173236',
      shallow: '#1e3e42',
      ripple: '#274f54',
      foam: '#457678',
      bridgeShadow: '#0d1e20',
      bankCapLit: '#2a3e31',
      bankCapShade: '#1a2920',
      wallUpper: '#223127',
      wallLower: '#16211a',
      seShadow: '#0e2022',
    };
  }
  // River channel
  return {
    deep: '#0f2636',
    mid: '#132f42',
    shallow: '#193d54',
    ripple: '#224f6b',
    foam: '#427ba0',
    bridgeShadow: '#091924',
    bankCapLit: '#323844',
    bankCapShade: '#212630',
    wallUpper: '#232833',
    wallLower: '#161a23',
    seShadow: '#0b1c28',
  };
}

export function getPixelWaterSprite(key: PixelWaterSpriteKey): HTMLCanvasElement {
  const { waterKind, mask, variant, underBridge = false, lod = 'near' } = key;
  const maskBits = (mask.left ? 1 : 0) | (mask.right ? 2 : 0) | (mask.up ? 4 : 0) | (mask.down ? 8 : 0);
  const v = variant & 7;
  const cacheId = `${lod}:${waterKind}:${maskBits}:${v}:${underBridge ? 1 : 0}`;
  const existing = waterCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const pal = getWaterPalette(waterKind);

  const scale = isNear ? 2 : 1;
  const maxSpan = w;
  const centerBiasX = w - 1;
  const centerBiasY = h - 1;

  // Shoreline widths in doubled lattice units (min 4 units in near = solid unbroken pixel line)
  const capBand = 29 * scale;       // outer land lip touching shore
  const wallMidBand = 26 * scale;   // upper seawall (NW edges only)
  const wallBaseBand = 23 * scale;  // lower seawall / waterline (NW edges only)
  const shallowBand = 16 * scale;   // coastal shallow tint near land

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      const adu = Math.abs(du);
      const adv = Math.abs(dv);

      if (adu > maxSpan || adv > maxSpan) continue;

      const hval = hash2(px, py, v * 23 + maskBits * 41 + (isNear ? 11 : 5));

      // Check closed (land) edges
      let nwDist = -1;
      let seDist = -1;
      if (!mask.left) nwDist = Math.max(nwDist, -du);
      if (!mask.up) nwDist = Math.max(nwDist, -dv);
      if (!mask.right) seDist = Math.max(seDist, du);
      if (!mask.down) seDist = Math.max(seDist, dv);

      const maxLandDist = Math.max(nwDist, seDist);

      // 1) Exposed NW shoreline embankment wall (looking into the river/lake basin)
      if (nwDist >= wallBaseBand) {
        if (nwDist >= capBand) {
          setPx(data, w, h, px, py, pal.bankCapLit);
        } else if (nwDist >= wallMidBand) {
          const seam = isNear && ((Math.abs(du) % 16 < 2 && !mask.up) || (Math.abs(dv) % 16 < 2 && !mask.left));
          setPx(data, w, h, px, py, seam ? pal.wallLower : pal.wallUpper);
        } else {
          setPx(data, w, h, px, py, pal.wallLower);
        }
        continue;
      }

      // 2) SE opposite bank rim & subtle shadow
      if (seDist >= wallMidBand) {
        if (seDist >= capBand) {
          setPx(data, w, h, px, py, pal.bankCapShade);
        } else {
          setPx(data, w, h, px, py, pal.seShadow);
        }
        continue;
      }

      // 3) Water body + shallow shore band + gentle current ripples
      let col = pal.mid;

      if (nwDist >= wallBaseBand - 3 * scale) {
        // Waterline foam / lapping edge right at seawall foot
        col = (hval & 3) === 0 ? pal.foam : pal.shallow;
      } else if (maxLandDist >= shallowBand) {
        col = pal.shallow;
      } else if (maxLandDist < 4 * scale && waterKind !== 'pond') {
        col = pal.deep;
      }

      // Under-bridge shadow cast onto water
      if (underBridge) {
        if (adu <= 18 * scale && adv <= 18 * scale) {
          col = pal.bridgeShadow;
        }
      } else if (isNear) {
        // Crisp 2:1 isometric ripple streaks (calm, never checkerboard noise)
        const rLane = ((py + v * 3) % 7 === 0) && ((px + v * 5) % 13 < 4);
        const rLane2 = ((py + v * 2 + 3) % 9 === 0) && ((px + v * 7 + 4) % 17 < 3);
        if (rLane || rLane2) {
          col = pal.ripple;
        }
      } else {
        // Subtle 1-pixel current glints at far zoom
        if ((py + v) % 5 === 0 && (px + v * 3) % 9 < 2) {
          col = pal.ripple;
        }
      }

      setPx(data, w, h, px, py, col);
    }
  }

  ctx.putImageData(img, 0, 0);
  waterCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Generates (or returns cached) crisp pixel-art wooden pier / dock tile.
 */
export function getPixelDockSprite(key: PixelDockSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near' } = key;
  const v = variant & 3;
  const cacheId = `${lod}:dock:${v}`;
  const existing = dockCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const extraH = isNear ? PIXEL_DOCK_NEAR_EXTRA_H : PIXEL_DOCK_FAR_EXTRA_H;
  const h = baseH + extraH;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const scale = isNear ? 2 : 1;
  const maxSpan = w;
  const centerBiasX = w - 1;
  const centerBiasY = baseH - 1;
  const deckSpan = 22 * scale; // recessed timber deck pad over water

  for (let py = 0; py < baseH; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      const adu = Math.abs(du);
      const adv = Math.abs(dv);

      if (adu > deckSpan || adv > deckSpan) continue;

      const hval = hash2(px, py, v * 17 + (isNear ? 9 : 3));
      const onRim = adu >= deckSpan - 2 * scale || adv >= deckSpan - 2 * scale;
      if (onRim) {
        const lit = du < 0 || dv < 0;
        setPx(data, w, h, px, py, lit ? '#694f39' : '#3a2b1e');
      } else {
        // Timber planks along dv
        const plankPeriod = 4 * scale;
        const seam = ((dv + maxSpan) % plankPeriod) < scale;
        if (seam) {
          setPx(data, w, h, px, py, '#2a1f16');
        } else {
          const plankIdx = Math.floor((dv + maxSpan) / plankPeriod);
          const col = ((plankIdx + hval) & 3) === 0 ? '#4d3929' : '#58422f';
          setPx(data, w, h, px, py, col);
        }
      }
    }
  }

  // Mooring bollards on NW/NE deck corners (near LOD)
  if (isNear) {
    const drawPost = (ox: number, oy: number) => {
      setPx(data, w, h, ox, oy, '#c8963e');
      setPx(data, w, h, ox + 1, oy, '#9e742c');
      setPx(data, w, h, ox, oy + 1, '#3b2b1e');
      setPx(data, w, h, ox + 1, oy + 1, '#291e14');
    };
    drawPost(16, 13);
    drawPost(46, 13);
  }

  // Front wooden deck skirt & timber pilings dropping into water
  const halfW = w / 2;
  const halfH = baseH / 2;
  const pilingStep = isNear ? 10 : 5;
  for (let px = Math.round(w * 0.16); px < Math.round(w * 0.84); px++) {
    const nx = (px + 0.5 - halfW) / halfW;
    const rimY = Math.round(halfH + (0.68 - Math.abs(nx)) * halfH);
    for (let d = 1; d <= extraH; d++) {
      const by = rimY + d;
      if (by >= h || by < 0) continue;
      if (d <= Math.ceil(extraH * 0.45)) {
        setPx(data, w, h, px, by, px < halfW ? '#3d2d20' : '#2c2016');
      } else if (px % pilingStep <= 1) {
        setPx(data, w, h, px, by, '#211810');
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  dockCache.set(cacheId, canvas);
  return canvas;
}
