/**
 * Crisp dual-LOD integer-pixel sprites for building lot ground pads and urban street/industrial props:
 * - Merged lot ground pads (concrete/paver yards, industrial tarmac slabs, suburban front-lawn strips)
 * - Streetlights (with day / dusk / night / blackout lamp state)
 * - Fire hydrants
 * - Alley dumpsters
 * - Industrial shipping containers
 * - Factory brick/steel smokestacks
 */

import {
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  type PixelRoadLod,
  type PixelRoadMask,
} from './pixelRoadSprites';
import type { ZoneType } from './types';

export interface PixelLotPadKey {
  zoneType: ZoneType;
  baseColor: string;
  groundColor: string;
  sameLot: PixelRoadMask;
  roadMask: PixelRoadMask;
  variant: number;
  lod?: PixelRoadLod;
}

export type LampLightMode = 'day' | 'dusk' | 'night' | 'blackout';

const spriteCache = new Map<string, HTMLCanvasElement>();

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
  if (!hex.startsWith('#') || hex.length < 7) return [32, 34, 42];
  const n = parseInt(hex.slice(1, 7), 16);
  if (Number.isNaN(n)) return [32, 34, 42];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function shiftHex(hex: string, delta: number): string {
  const [r, g, b] = parseHex(hex);
  const nr = clampByte(r + delta);
  const ng = clampByte(g + delta);
  const nb = clampByte(b + delta);
  return `#${((1 << 24) | (nr << 16) | (ng << 8) | nb).toString(16).slice(1)}`;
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

/**
 * Generates crisp pixel-art lot ground pad preserving asset base/ground colors
 * and merging cleanly across multi-tile lot neighbors.
 */
export function getPixelLotPadSprite(key: PixelLotPadKey): HTMLCanvasElement {
  const { zoneType, baseColor, groundColor, sameLot, roadMask, variant, lod = 'near' } = key;
  const lotBits =
    (sameLot.left ? 1 : 0) |
    (sameLot.right ? 2 : 0) |
    (sameLot.up ? 4 : 0) |
    (sameLot.down ? 8 : 0);
  const roadBits =
    (roadMask.left ? 1 : 0) |
    (roadMask.right ? 2 : 0) |
    (roadMask.up ? 4 : 0) |
    (roadMask.down ? 8 : 0);
  const v = variant & 3;
  const cacheId = `lot:${lod}:${zoneType}:${baseColor}:${groundColor}:${lotBits}:${roadBits}:${v}`;
  const existing = spriteCache.get(cacheId);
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

  const rimLit = shiftHex(baseColor, 20);
  const rimShade = shiftHex(baseColor, -10);
  const padDark = shiftHex(groundColor, -6);
  const padLight = shiftHex(groundColor, 9);
  const jointCol = shiftHex(groundColor, -9);

  const perimeterBand = 27 * scale;
  const innerLawnBand = 21 * scale;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      const adu = Math.abs(du);
      const adv = Math.abs(dv);
      if (adu > maxSpan || adv > maxSpan) continue;

      const hval = hash2(px, py, v * 31 + lotBits * 17 + (isNear ? 7 : 3));

      // Outer lot perimeter curb (skipped along edges merged with sameLot)
      const onOuterLeft = !sameLot.left && du < -perimeterBand;
      const onOuterUp = !sameLot.up && dv < -perimeterBand;
      const onOuterRight = !sameLot.right && du > perimeterBand;
      const onOuterDown = !sameLot.down && dv > perimeterBand;

      if (onOuterLeft || onOuterUp || onOuterRight || onOuterDown) {
        const lit = onOuterLeft || onOuterUp;
        setPx(data, w, h, px, py, lit ? rimLit : rimShade);
        continue;
      }

      // Subtle suburban / hood road-facing front lawn strip
      if (
        (zoneType === 'suburbs' || (zoneType === 'hood' && v % 2 === 0)) &&
        ((roadMask.left && du < -innerLawnBand) ||
          (roadMask.up && dv < -innerLawnBand) ||
          (roadMask.right && du > innerLawnBand) ||
          (roadMask.down && dv > innerLawnBand))
      ) {
        // Leave a small central concrete walkway step across the lawn
        const walkway =
          ((roadMask.left || roadMask.right) && adv <= 4 * scale) ||
          ((roadMask.up || roadMask.down) && adu <= 4 * scale);
        if (walkway) {
          setPx(data, w, h, px, py, padLight);
        } else {
          setPx(data, w, h, px, py, (hval & 3) === 0 ? '#1f3324' : '#18281c');
        }
        continue;
      }

      // Main pad interior texture by district character
      let col = groundColor;
      const innerCurbAo =
        isNear &&
        ((!sameLot.left && du >= -perimeterBand && du < -perimeterBand + 3) ||
          (!sameLot.up && dv >= -perimeterBand && dv < -perimeterBand + 3));
      if (innerCurbAo && ((px + py) & 1) === 0) {
        col = padDark;
      } else if (isNear) {
        if (zoneType === 'downtown' || zoneType === 'commercial' || zoneType === 'projects') {
          // Clean architectural concrete paver grid
          const paver = ((du + maxSpan) % 16 < 2) || ((dv + maxSpan) % 16 < 2);
          if (paver) {
            col = jointCol;
          } else if ((hval & 15) === 0) {
            col = padDark;
          }
        } else if (zoneType === 'industrial' || zoneType === 'waterfront') {
          // Heavy warehouse tarmac / dock slab seams + faint wear
          const seam = ((du + maxSpan) % 20 < 2) || ((dv + maxSpan) % 20 < 2);
          if (seam) {
            col = jointCol;
          } else if (v === 2 && Math.hypot(du - 6, dv + 4) < 10) {
            col = padDark;
          } else if ((hval & 15) === 0) {
            col = padLight;
          }
        } else {
          // Residential hood / suburbs concrete courtyard
          if ((hval & 15) === 0) col = padDark;
          else if ((hval & 31) === 1) col = padLight;
        }
      } else if ((hval & 7) === 0) {
        col = padDark;
      }

      setPx(data, w, h, px, py, col);
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art streetlight lamppost (12x22 near / 6x11 far).
 */
export function getPixelStreetlightSprite(mode: LampLightMode, lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `streetlight:${lod}:${mode}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 12 : 6;
  const h = isNear ? 22 : 11;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const bulbCol =
    mode === 'night'
      ? '#ffe194'
      : mode === 'dusk'
        ? '#ebb968'
        : mode === 'blackout'
          ? '#242730'
          : '#8f98a8';
  const haloCol = mode === 'night' ? '#b88d42' : mode === 'dusk' ? '#8c6932' : null;

  if (isNear) {
    // Base pedestal & cast shadow
    setPx(data, w, h, 3, 21, '#121419');
    setPx(data, w, h, 4, 21, '#121419');
    setPx(data, w, h, 5, 21, '#121419');
    setPx(data, w, h, 3, 20, '#3e4452');
    setPx(data, w, h, 4, 20, '#2a2e38');
    setPx(data, w, h, 3, 19, '#3e4452');
    setPx(data, w, h, 4, 19, '#2a2e38');
    // Pole shaft
    for (let y = 5; y <= 18; y++) {
      setPx(data, w, h, 3, y, '#4a5060');
      setPx(data, w, h, 4, y, '#292d36');
    }
    // Curved overhanging arm
    setPx(data, w, h, 4, 4, '#4a5060');
    setPx(data, w, h, 5, 3, '#4a5060');
    setPx(data, w, h, 6, 3, '#3b404d');
    setPx(data, w, h, 7, 3, '#292d36');
    setPx(data, w, h, 8, 4, '#292d36');
    // Lamp housing + glowing sodium bulb
    setPx(data, w, h, 7, 5, bulbCol);
    setPx(data, w, h, 8, 5, bulbCol);
    if (haloCol) {
      setPx(data, w, h, 7, 6, haloCol);
      setPx(data, w, h, 8, 6, haloCol);
    }
  } else {
    for (let y = 2; y <= 10; y++) {
      setPx(data, w, h, 2, y, '#3e4452');
    }
    setPx(data, w, h, 3, 1, '#3e4452');
    setPx(data, w, h, 4, 2, bulbCol);
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art red fire hydrant (8x10 near / 4x5 far).
 */
export function getPixelHydrantSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `hydrant:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 8 : 4;
  const h = isNear ? 10 : 5;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    // Shadow
    setPx(data, w, h, 2, 9, '#121419');
    setPx(data, w, h, 3, 9, '#121419');
    setPx(data, w, h, 4, 9, '#121419');
    setPx(data, w, h, 5, 9, '#121419');
    // Base flange
    setPx(data, w, h, 2, 8, '#7d2424');
    setPx(data, w, h, 3, 8, '#a63333');
    setPx(data, w, h, 4, 8, '#611919');
    // Barrel
    for (let y = 4; y <= 7; y++) {
      setPx(data, w, h, 2, y, '#bf3b3b');
      setPx(data, w, h, 3, y, '#a63333');
      setPx(data, w, h, 4, y, '#6e1d1d');
    }
    // Silver side nozzles
    setPx(data, w, h, 1, 5, '#9ea2ad');
    setPx(data, w, h, 5, 5, '#70747d');
    // Dome cap & top nut
    setPx(data, w, h, 2, 3, '#d95757');
    setPx(data, w, h, 3, 3, '#b83737');
    setPx(data, w, h, 4, 3, '#7d2424');
    setPx(data, w, h, 3, 2, '#9ea2ad');
  } else {
    setPx(data, w, h, 1, 4, '#6e1d1d');
    setPx(data, w, h, 2, 4, '#6e1d1d');
    setPx(data, w, h, 1, 3, '#bf3b3b');
    setPx(data, w, h, 2, 3, '#942828');
    setPx(data, w, h, 1, 2, '#d95757');
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art alley steel dumpster (14x12 near / 7x6 far).
 */
export function getPixelDumpsterSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `dumpster:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 14 : 7;
  const h = isNear ? 12 : 6;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    // Ground shadow
    for (let x = 2; x <= 12; x++) {
      setPx(data, w, h, x, 11, '#0f1014');
    }
    // Steel bin body (isometric slant)
    for (let x = 2; x <= 7; x++) {
      const yTop = 5 + Math.floor((x - 2) * 0.4);
      for (let y = yTop; y <= yTop + 4; y++) {
        setPx(data, w, h, x, y, x % 2 === 0 ? '#2b4a38' : '#233d2e');
      }
    }
    for (let x = 8; x <= 12; x++) {
      const yTop = 7 - Math.floor((x - 7) * 0.4);
      for (let y = yTop; y <= yTop + 4; y++) {
        setPx(data, w, h, x, y, '#182b20');
      }
    }
    // Black plastic slanted lids
    for (let x = 2; x <= 12; x++) {
      const lx = Math.abs(x - 7);
      const ly = 4 + Math.floor((5 - lx) * 0.35);
      setPx(data, w, h, x, ly, x < 7 ? '#24272e' : '#16181d');
      setPx(data, w, h, x, ly - 1, '#31353e');
    }
  } else {
    for (let x = 1; x <= 5; x++) {
      setPx(data, w, h, x, 4, x < 4 ? '#2b4a38' : '#182b20');
      setPx(data, w, h, x, 3, x < 4 ? '#24272e' : '#16181d');
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art corrugated steel shipping container (18x14 near / 9x7 far).
 */
export function getPixelContainerSprite(variant: number, lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const v = variant % 3;
  const cacheId = `container:${lod}:${v}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 18 : 9;
  const h = isNear ? 14 : 7;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const topCol = v === 0 ? '#3f6a91' : v === 1 ? '#873d33' : '#3d634b';
  const leftCol = v === 0 ? '#2c4c69' : v === 1 ? '#612a23' : '#2b4735';
  const leftRib = v === 0 ? '#233e57' : v === 1 ? '#4d201a' : '#213829';
  const rightCol = v === 0 ? '#1d3347' : v === 1 ? '#421c17' : '#1b2e22';

  if (isNear) {
    // 2:1 isometric rectangular crate
    for (let px = 2; px <= 15; px++) {
      // Top roof plane
      const roofTop = px < 9 ? 4 - Math.floor((px - 2) * 0.45) : 1 + Math.floor((px - 9) * 0.45);
      const roofBot = roofTop + 3;
      for (let py = roofTop; py <= roofBot; py++) {
        setPx(data, w, h, px, py, py % 2 === 0 ? topCol : leftCol);
      }
      // Front side walls
      for (let py = roofBot + 1; py <= roofBot + 5; py++) {
        if (px < 10) {
          setPx(data, w, h, px, py, px % 2 === 0 ? leftRib : leftCol);
        } else {
          setPx(data, w, h, px, py, rightCol);
        }
      }
    }
  } else {
    for (let px = 1; px <= 7; px++) {
      setPx(data, w, h, px, 2, topCol);
      setPx(data, w, h, px, 3, px < 5 ? leftCol : rightCol);
      setPx(data, w, h, px, 4, px < 5 ? leftCol : rightCol);
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art industrial brick/steel smokestack (10x24 near / 5x12 far).
 */
export function getPixelSmokestackSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `smokestack:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 10 : 5;
  const h = isNear ? 24 : 12;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    // Tapered brick chimney column
    for (let y = 2; y <= 22; y++) {
      const half = y > 15 ? 3 : y > 7 ? 2 : 2;
      const x0 = 5 - half;
      const x1 = 4 + half;
      for (let x = x0; x <= x1; x++) {
        let col = x < 5 ? '#4a4141' : '#2d2727';
        if (y === 4 || y === 5) {
          col = x < 5 ? '#9c413b' : '#692a26'; // hazard band
        } else if (y === 2) {
          col = '#171515'; // flue rim
        } else if (y % 4 === 0 && x === 4) {
          col = '#383131';
        }
        setPx(data, w, h, x, y, col);
      }
    }
  } else {
    for (let y = 1; y <= 11; y++) {
      setPx(data, w, h, 2, y, y === 2 ? '#9c413b' : '#4a4141');
      setPx(data, w, h, 3, y, y === 2 ? '#692a26' : '#2d2727');
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

export const PIXEL_COURT_NEAR_H = 40;
export const PIXEL_COURT_FAR_H = 20;

/**
 * Pixel-art isometric streetball court (64x40 near / 32x20 far, anchored to tile bottom).
 */
export function getPixelCourtSprite(variant: number, lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const v = variant & 1;
  const cacheId = `court:${lod}:${v}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const h = isNear ? PIXEL_COURT_NEAR_H : PIXEL_COURT_FAR_H;
  const topPad = h - baseH; // 8 near, 4 far
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const scale = isNear ? 2 : 1;
  const maxSpan = w;
  const centerBiasX = w - 1;
  const centerBiasY = baseH - 1;

  // Court surface colors (variant alternates slate-green vs warm dark asphalt court)
  const courtMain = v === 0 ? '#223d34' : '#242933';
  const courtWear = v === 0 ? '#1b312a' : '#1d2129';
  const keyFill = v === 0 ? '#693628' : '#734427';
  const chalkCol = isNear ? '#a6a399' : '#85837b';
  const chalkDim = '#6e6d67';

  // Court bounds inside diamond
  const halfLen = 23 * scale;  // du in [-halfLen, +halfLen]
  const halfWid = 17 * scale;  // dv in [-halfWid, +halfWid]
  const lineBand = 1.5 * scale;

  for (let py = 0; py < baseH; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      const adu = Math.abs(du);
      const adv = Math.abs(dv);
      if (adu > maxSpan - 4 * scale || adv > maxSpan - 4 * scale) continue;

      const outY = py + topPad;
      if (adu > halfLen || adv > halfWid) {
        // Outer blacktop border around court
        setPx(data, w, h, px, outY, '#181a20');
        continue;
      }

      let col = courtMain;

      // Painted free-throw keys at both baselines
      const inKey = adu >= 13 * scale && adv <= 6 * scale;
      if (inKey) {
        col = keyFill;
      }

      // Subtle scuffed blacktop wear near hoops
      if (isNear && adu >= 16 * scale && adv <= 4 * scale && ((px + py) & 3) === 0) {
        col = courtWear;
      }

      // Court chalk markings (locked to integer lattice)
      const onOuterLine = adu >= halfLen - lineBand || adv >= halfWid - lineBand;
      const onHalfLine = adu <= 1.2 * scale;
      const onKeyBorder =
        (adv <= 7 * scale && Math.abs(adu - 13 * scale) <= lineBand) ||
        (adu >= 13 * scale && Math.abs(adv - 6.5 * scale) <= lineBand);
      const centerDist = Math.hypot(du, dv);
      const onCenterRing = isNear
        ? centerDist >= 5 * scale && centerDist <= 7 * scale
        : centerDist <= 3.5;

      // Three-point arc
      const arcDistL = Math.hypot(du + 18 * scale, dv);
      const arcDistR = Math.hypot(du - 18 * scale, dv);
      const onThreeArc =
        isNear &&
        ((du <= -10 * scale && Math.abs(arcDistL - 12 * scale) <= 1.4) ||
          (du >= 10 * scale && Math.abs(arcDistR - 12 * scale) <= 1.4));

      if (onOuterLine || onHalfLine || onKeyBorder || onCenterRing || onThreeArc) {
        col = onThreeArc ? chalkDim : chalkCol;
      }

      setPx(data, w, h, px, outY, col);
    }
  }

  // Rear chain-link fence posts on top edges (near LOD)
  if (isNear) {
    for (const [fx, fy] of [
      [31, 9],
      [18, 15],
      [44, 15],
    ]) {
      for (let k = 0; k < 5; k++) {
        setPx(data, w, h, fx, fy - k, k === 4 ? '#6e7482' : '#464b56');
      }
    }
  }

  // Two pixel basketball hoops anchored at opposite baselines (left-top and right-bottom)
  const drawHoop = (hx: number, basePy: number, faceRight: boolean) => {
    const dir = faceRight ? 1 : -1;
    const postH = isNear ? 9 : 4;
    // Ground shadow
    setPx(data, w, h, hx + dir, basePy, '#111c17');
    if (isNear) setPx(data, w, h, hx + dir * 2, basePy, '#111c17');

    // Steel stanchion pole
    for (let y = 0; y < postH; y++) {
      setPx(data, w, h, hx, basePy - y, '#484e5c');
    }

    const topY = basePy - postH;
    // Backboard
    if (isNear) {
      for (let bx = -2; bx <= 1; bx++) {
        for (let by = -3; by <= 0; by++) {
          const px = hx + dir + bx;
          const py = topY + by;
          const isRimBox = bx === 0 && by === -1;
          setPx(data, w, h, px, py, isRimBox ? '#b53c3c' : '#d2cfc6');
        }
      }
      // Orange hoop rim & net
      setPx(data, w, h, hx + dir * 2, topY + 1, '#e06d26');
      setPx(data, w, h, hx + dir * 3, topY + 1, '#c45618');
      setPx(data, w, h, hx + dir * 2, topY + 2, '#9e9b93');
    } else {
      setPx(data, w, h, hx + dir, topY - 1, '#d2cfc6');
      setPx(data, w, h, hx + dir, topY, '#d2cfc6');
      setPx(data, w, h, hx + dir * 2, topY, '#e06d26');
    }
  };

  if (isNear) {
    drawHoop(15, 19, true);   // top-left baseline hoop
    drawHoop(48, 34, false);  // bottom-right baseline hoop
  } else {
    drawHoop(8, 10, true);
    drawHoop(23, 17, false);
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art isometric weathered split-rail wood fence (18x12 near / 9x6 far).
 */
export function getPixelWoodFenceSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `wood_fence:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 18 : 9;
  const h = isNear ? 12 : 6;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    // 2:1 diagonal split-rail cedar fence
    for (let x = 2; x <= 15; x++) {
      const baseY = 9 - Math.floor((x - 2) * 0.45);
      setPx(data, w, h, x + 1, baseY + 1, '#121417'); // ground shadow
      setPx(data, w, h, x, baseY - 2, x % 3 === 0 ? '#694a2f' : '#7d5a3b'); // lower rail
      setPx(data, w, h, x, baseY - 4, x % 3 === 0 ? '#785639' : '#8c6644'); // upper rail
    }
    // 3 vertical fence posts
    for (const [px, py] of [
      [2, 9],
      [8, 6],
      [15, 3],
    ]) {
      for (let z = 0; z <= 5; z++) {
        setPx(data, w, h, px, py - z, z === 5 ? '#946e4b' : '#6e4e33');
        setPx(data, w, h, px + 1, py - z, '#45301f');
      }
    }
  } else {
    for (let x = 1; x <= 7; x++) {
      const by = 4 - Math.floor((x - 1) * 0.45);
      setPx(data, w, h, x, by, '#6e4e33');
      setPx(data, w, h, x, by - 1, '#8c6644');
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art galvanized chain-link fence run (18x13 near / 9x7 far).
 */
export function getPixelChainFenceSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `chain_fence:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 18 : 9;
  const h = isNear ? 13 : 7;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    for (let x = 2; x <= 15; x++) {
      const baseY = 10 - Math.floor((x - 2) * 0.45);
      setPx(data, w, h, x + 1, baseY + 1, '#12151a');
      // Wire mesh diamond hatch
      for (let z = 1; z <= 5; z++) {
        if ((x + z) % 2 === 0) {
          setPx(data, w, h, x, baseY - z, '#697382');
        }
      }
      setPx(data, w, h, x, baseY - 6, '#9ba5b5'); // top rail
    }
    for (const [px, py] of [
      [2, 10],
      [8, 7],
      [15, 4],
    ]) {
      for (let z = 0; z <= 6; z++) {
        setPx(data, w, h, px, py - z, z === 6 ? '#c4cddb' : '#7b8594');
      }
    }
  } else {
    for (let x = 1; x <= 7; x++) {
      const by = 5 - Math.floor((x - 1) * 0.45);
      setPx(data, w, h, x, by - 1, '#697382');
      setPx(data, w, h, x, by - 2, '#9ba5b5');
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art rural horizontal propane tank on concrete saddles (14x11 near / 7x6 far).
 */
export function getPixelPropaneTankSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `propane:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 14 : 7;
  const h = isNear ? 11 : 6;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    // Ground shadow + concrete cradles
    for (let x = 2; x <= 11; x++) {
      setPx(data, w, h, x, 9, '#12151a');
    }
    setPx(data, w, h, 4, 8, '#555b66');
    setPx(data, w, h, 9, 6, '#434852');
    // Isometric pill tank body slanted along 2:1 edge
    for (let dx = 0; dx <= 7; dx++) {
      const px = 3 + dx;
      const py = 7 - Math.floor(dx * 0.45);
      setPx(data, w, h, px, py, '#7d7a70');
      setPx(data, w, h, px, py - 1, dx === 0 || dx === 7 ? '#9c988c' : '#bfbab0');
      setPx(data, w, h, px, py - 2, dx === 0 || dx === 7 ? '#b5b0a6' : '#e3dfd5');
      setPx(data, w, h, px, py - 3, dx > 0 && dx < 7 ? '#edeae1' : '#b5b0a6');
    }
    // Top regulator valve cap
    setPx(data, w, h, 7, 2, '#c9993a');
    setPx(data, w, h, 8, 2, '#8a6725');
  } else {
    for (let x = 1; x <= 5; x++) {
      setPx(data, w, h, x, 4 - Math.floor((x - 1) * 0.4), '#d4d0c5');
      setPx(data, w, h, x, 5 - Math.floor((x - 1) * 0.4), '#7d7a70');
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art roadside billboard / county route sign (12x16 near / 6x8 far).
 */
export function getPixelRoadsideSignSprite(variant: number, lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const v = variant % 3;
  const cacheId = `road_sign:${lod}:${v}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 12 : 6;
  const h = isNear ? 16 : 8;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const faceLit = v === 0 ? '#d19841' : v === 1 ? '#3e7351' : '#b8493e';
  const faceTrim = v === 0 ? '#ede4ce' : v === 1 ? '#e3e8e5' : '#ede4ce';

  if (isNear) {
    // Support posts
    for (let y = 7; y <= 14; y++) {
      setPx(data, w, h, 3, y, '#4e5563');
      setPx(data, w, h, 8, y - 1, '#343942');
    }
    setPx(data, w, h, 4, 14, '#111419');
    setPx(data, w, h, 9, 13, '#111419');
    // Slanted sign board
    for (let dx = 0; dx <= 7; dx++) {
      const px = 2 + dx;
      const pyTop = 5 - Math.floor(dx * 0.38);
      for (let zy = 0; zy <= 4; zy++) {
        const isBorder = dx === 0 || dx === 7 || zy === 0 || zy === 4;
        const isTextLine = zy === 2 && dx >= 2 && dx <= 5;
        setPx(data, w, h, px, pyTop + zy, isBorder ? '#3b3e47' : isTextLine ? faceTrim : faceLit);
      }
    }
  } else {
    setPx(data, w, h, 2, 6, '#4e5563');
    setPx(data, w, h, 4, 5, '#343942');
    for (let x = 1; x <= 4; x++) {
      setPx(data, w, h, x, 2, faceLit);
      setPx(data, w, h, x, 3, faceLit);
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art stacked golden hay bales (14x10 near / 7x5 far).
 */
export function getPixelHayBaleSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `hay_bale:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 14 : 7;
  const h = isNear ? 10 : 5;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const drawBale = (bx: number, by: number) => {
    for (let dx = -3; dx <= 3; dx++) {
      const col = dx < 0 ? '#bd9237' : '#7d5d20';
      setPx(data, w, h, bx + dx, by, col);
      setPx(data, w, h, bx + dx, by - 1, dx === -1 || dx === 1 ? '#5e4314' : col);
      setPx(data, w, h, bx + dx, by - 2, dx % 2 === 0 ? '#e0b858' : '#cfa346');
    }
  };

  if (isNear) {
    for (let x = 2; x <= 11; x++) setPx(data, w, h, x, 8, '#141714');
    drawBale(5, 8);
    drawBale(9, 7);
    drawBale(7, 5);
  } else {
    for (let x = 1; x <= 5; x++) {
      setPx(data, w, h, x, 3, x < 3 ? '#bd9237' : '#7d5d20');
      setPx(data, w, h, x, 2, '#e0b858');
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art rusted car/truck wreck chassis (18x12 near / 9x6 far).
 */
export function getPixelRustedWreckSprite(variant: number, lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const v = variant & 1;
  const cacheId = `rusted_wreck:${lod}:${v}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 18 : 9;
  const h = isNear ? 12 : 6;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const paintLit = v === 0 ? '#854630' : '#526373';
  const paintRust = '#6b3624';
  const paintShade = v === 0 ? '#4a2419' : '#313b45';

  if (isNear) {
    for (let x = 2; x <= 15; x++) {
      setPx(data, w, h, x, 10, '#111317');
    }
    // Lower chassis along 2:1 diagonal
    for (let dx = 0; dx <= 11; dx++) {
      const px = 3 + dx;
      const py = 9 - Math.floor(dx * 0.4);
      const isWheelWell = dx === 2 || dx === 8;
      setPx(data, w, h, px, py, isWheelWell ? '#1b1d24' : dx < 6 ? paintLit : paintShade);
      setPx(data, w, h, px, py - 1, dx % 3 === 0 ? paintRust : dx < 6 ? paintLit : paintShade);
      // Cab roof on mid section
      if (dx >= 3 && dx <= 7) {
        setPx(data, w, h, px, py - 2, dx === 3 || dx === 7 ? '#1d242e' : paintLit);
        setPx(data, w, h, px, py - 3, dx % 2 === 0 ? '#9e5c42' : paintLit);
      }
    }
  } else {
    for (let x = 1; x <= 7; x++) {
      const by = 4 - Math.floor((x - 1) * 0.35);
      setPx(data, w, h, x, by, x < 4 ? paintLit : paintShade);
      if (x >= 2 && x <= 5) setPx(data, w, h, x, by - 1, paintRust);
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Pixel-art wooden rural utility pole with crossarm & transformer (12x26 near / 6x13 far).
 */
export function getPixelUtilityPoleSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `utility_pole:${lod}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 12 : 6;
  const h = isNear ? 26 : 13;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  if (isNear) {
    // Ground shadow
    setPx(data, w, h, 7, 24, '#111419');
    setPx(data, w, h, 8, 24, '#111419');
    // Creosote timber pole
    for (let y = 3; y <= 24; y++) {
      setPx(data, w, h, 5, y, y % 4 === 0 ? '#473323' : '#5c432e');
      setPx(data, w, h, 6, y, '#302217');
    }
    // Diagonal wooden crossarm
    for (let dx = -3; dx <= 3; dx++) {
      const cx = 5 + dx;
      const cy = 6 - Math.floor(dx * 0.45);
      setPx(data, w, h, cx, cy, '#6e5138');
      setPx(data, w, h, cx, cy + 1, '#3d2c1e');
      if (dx === -3 || dx === 0 || dx === 3) {
        setPx(data, w, h, cx, cy - 1, '#79b3c4'); // glass insulator
      }
    }
    // Cylindrical pole-mounted transformer drum
    for (let zy = 9; zy <= 13; zy++) {
      setPx(data, w, h, 7, zy, zy === 9 ? '#7d8694' : '#575f6e');
      setPx(data, w, h, 8, zy, '#383e47');
    }
  } else {
    for (let y = 2; y <= 11; y++) {
      setPx(data, w, h, 3, y, '#543d2b');
    }
    setPx(data, w, h, 1, 3, '#6e5138');
    setPx(data, w, h, 2, 3, '#6e5138');
    setPx(data, w, h, 4, 3, '#3d2c1e');
    setPx(data, w, h, 4, 5, '#575f6e');
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}
