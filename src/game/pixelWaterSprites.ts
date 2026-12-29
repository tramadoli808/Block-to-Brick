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
  isCargoPier?: boolean;
  timeOfDay?: 'day' | 'dusk' | 'night';
  blackout?: boolean;
}

export interface PixelDockResult {
  canvas: HTMLCanvasElement;
  emissiveCanvas?: HTMLCanvasElement;
  baseH: number;
  topPad: number;
  totalH: number;
}

export const PIXEL_DOCK_NEAR_TOP_PAD = 12;
export const PIXEL_DOCK_FAR_TOP_PAD = 6;
export const PIXEL_DOCK_NEAR_EXTRA_H = 6;
export const PIXEL_DOCK_FAR_EXTRA_H = 3;

const waterCache = new Map<string, HTMLCanvasElement>();
const dockCache = new Map<string, PixelDockResult>();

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
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

function addEmissivePx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  hex: string,
  alpha: number
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h || alpha <= 0) return;
  const [r, g, b] = parseHex(hex);
  const idx = (iy * w + ix) * 4;
  const a = Math.min(255, Math.round(alpha));
  if (a > data[idx + 3]) {
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  }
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
      ripple: '#1d4a69',
      foam: '#4280a6',
      bridgeShadow: '#07131d',
      bankCapLit: '#424c5c',
      bankCapShade: '#1d222b',
      wallUpper: '#262d38',
      wallLower: '#141922',
      seShadow: '#081520',
    };
  }
  if (kind === 'pond') {
    return {
      deep: '#132a2d',
      mid: '#173236',
      shallow: '#1e3e42',
      ripple: '#2c5a60',
      foam: '#50898c',
      bridgeShadow: '#0b1b1d',
      bankCapLit: '#3a5442',
      bankCapShade: '#1a2920',
      wallUpper: '#27382c',
      wallLower: '#152019',
      seShadow: '#0d1d20',
    };
  }
  // River channel
  return {
    deep: '#0f2636',
    mid: '#132f42',
    shallow: '#193d54',
    ripple: '#26597a',
    foam: '#4e8fb8',
    bridgeShadow: '#081722',
    bankCapLit: '#464f60',
    bankCapShade: '#212630',
    wallUpper: '#29303d',
    wallLower: '#151922',
    seShadow: '#0a1924',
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
 * Generates (or returns cached) crisp pixel-art wooden pier / cargo dock tile.
 */
export function getPixelDockSprite(key: PixelDockSpriteKey): PixelDockResult {
  const {
    variant,
    lod = 'near',
    isCargoPier = false,
    timeOfDay = 'day',
    blackout = false,
  } = key;
  const v = variant & 3;
  const isLit = !blackout && (timeOfDay === 'dusk' || timeOfDay === 'night');
  const cacheId = `${lod}:dock:${v}:${isCargoPier ? 1 : 0}:${timeOfDay}:${blackout ? 1 : 0}`;
  const existing = dockCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const topPad = isNear ? PIXEL_DOCK_NEAR_TOP_PAD : PIXEL_DOCK_FAR_TOP_PAD;
  const extraH = isNear ? PIXEL_DOCK_NEAR_EXTRA_H : PIXEL_DOCK_FAR_EXTRA_H;
  const h = topPad + baseH + extraH;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, baseH, topPad, totalH: h };

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const emCanvas = isLit ? makeCanvas(w, h) : undefined;
  const emCtx = emCanvas ? emCanvas.getContext('2d') : null;
  const emImg = emCtx ? emCtx.createImageData(w, h) : null;
  const emData = emImg ? emImg.data : null;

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

      const outY = topPad + py;
      const hval = hash2(px, py, v * 17 + (isNear ? 9 : 3));
      const onRim = adu >= deckSpan - 2 * scale || adv >= deckSpan - 2 * scale;
      if (onRim) {
        const lit = du < 0 || dv < 0;
        setPx(data, w, h, px, outY, lit ? '#785b42' : '#36281c');
      } else {
        // Timber planks along dv with subtle weathering & salt bleach
        const plankPeriod = 4 * scale;
        const seam = ((dv + maxSpan) % plankPeriod) < scale;
        if (seam) {
          setPx(data, w, h, px, outY, '#261b13');
        } else {
          const plankIdx = Math.floor((dv + maxSpan) / plankPeriod);
          const col =
            ((plankIdx + hval) & 7) === 0
              ? '#664d38'
              : ((plankIdx + hval) & 3) === 0
                ? '#4a3626'
                : '#57412e';
          setPx(data, w, h, px, outY, col);
        }
      }
    }
  }

  // Front wooden deck skirt & timber pilings dropping into water
  const halfW = w / 2;
  const halfH = baseH / 2;
  const pilingStep = isNear ? 10 : 5;
  for (let px = Math.round(w * 0.16); px < Math.round(w * 0.84); px++) {
    const nx = (px + 0.5 - halfW) / halfW;
    const rimY = topPad + Math.round(halfH + (0.68 - Math.abs(nx)) * halfH);
    for (let d = 1; d <= extraH; d++) {
      const by = rimY + d;
      if (by >= h || by < 0) continue;
      if (d <= Math.ceil(extraH * 0.45)) {
        setPx(data, w, h, px, by, px < halfW ? '#413022' : '#2a1e15');
      } else if (px % pilingStep <= 1) {
        const isWaterline = d === extraH;
        setPx(data, w, h, px, by, isWaterline ? '#162936' : px < halfW ? '#291e14' : '#1c140d');
      }
    }
  }

  // Mooring bollards + coiled rope + pier lantern post
  if (isNear) {
    const drawPost = (ox: number, oy: number) => {
      const y = topPad + oy;
      setPx(data, w, h, ox, y, '#c8963e');
      setPx(data, w, h, ox + 1, y, '#997028');
      setPx(data, w, h, ox, y + 1, '#3b2b1e');
      setPx(data, w, h, ox + 1, y + 1, '#291e14');
    };
    drawPost(16, 13);
    drawPost(46, 13);
    // Coiled hemp mooring rope on lower front lip
    setPx(data, w, h, 24, topPad + 19, '#9e8254');
    setPx(data, w, h, 25, topPad + 19, '#b59765');
    setPx(data, w, h, 24, topPad + 20, '#78603c');
    setPx(data, w, h, 25, topPad + 20, '#8f7449');

    // Timber pier lantern post on NW edge
    const lx = 22;
    const ly = topPad + 11;
    for (let k = 0; k < 6; k++) {
      setPx(data, w, h, lx, ly - k, k === 5 ? '#4e5563' : '#3a2b1e');
    }
    setPx(data, w, h, lx + 1, ly - 5, '#4e5563');
    const bulbCol = isLit ? '#ffe18c' : blackout ? '#1f232b' : '#8aa2b5';
    setPx(data, w, h, lx + 1, ly - 4, bulbCol);
    if (emData && isLit) {
      const ca = timeOfDay === 'night' ? 195 : 135;
      const ha = timeOfDay === 'night' ? 85 : 52;
      addEmissivePx(emData, w, h, lx + 1, ly - 4, '#ffd275', ca);
      addEmissivePx(emData, w, h, lx, ly - 4, '#ffd275', ha);
      addEmissivePx(emData, w, h, lx + 2, ly - 4, '#ffd275', ha);
      addEmissivePx(emData, w, h, lx + 1, ly - 5, '#ffd275', ha * 0.8);
      addEmissivePx(emData, w, h, lx + 1, ly - 3, '#ffd275', ha);
      addEmissivePx(emData, w, h, lx + 1, ly, '#ffbe5c', ha * 0.55);
    }
  } else {
    setPx(data, w, h, 11, topPad + 5, isLit ? '#ffe18c' : '#3a2b1e');
    if (emData && isLit) {
      addEmissivePx(emData, w, h, 11, topPad + 5, '#ffd275', 165);
    }
  }

  // Cargo pier details: stacked isometric wooden shipping crates + steel loading hoist arm
  if (isCargoPier) {
    if (isNear) {
      // Isometric wooden cargo crate cluster on NE rear quadrant
      const drawCrate = (cx: number, by: number, rad: number, ch: number, litTop: string, litL: string, shadeR: string) => {
        for (let dx = -rad; dx <= rad; dx++) {
          const rise = Math.round((rad - Math.abs(dx)) * 0.5);
          for (let z = 0; z < ch; z++) {
            const col = dx < 0 ? litL : shadeR;
            setPx(data, w, h, cx + dx, by - rise - z, col);
          }
          // Top face diamond
          for (let dy = -rise; dy <= rise; dy++) {
            if (Math.abs(dx) + 2 * Math.abs(dy) <= rad) {
              setPx(data, w, h, cx + dx, by - ch - Math.round(rad * 0.5) + dy, litTop);
            }
          }
        }
        // Dark contact AO line beneath crate
        for (let dx = -rad; dx <= rad + 1; dx++) {
          const rise = Math.round((rad - Math.abs(dx)) * 0.5);
          setPx(data, w, h, cx + dx, by - rise + 1, '#1c150f');
        }
      };
      drawCrate(37, topPad + 14, 4, 4, '#b58d59', '#8a693e', '#594124');
      drawCrate(30, topPad + 17, 3, 3, '#638096', '#465d70', '#2d3d4a');
      drawCrate(37, topPad + 10, 3, 3, '#c79f67', '#997546', '#63492a');

      // Steel loading davit / hoist post on SE corner
      const hx = 41;
      const hy = topPad + 18;
      for (let z = 0; z <= 10; z++) {
        setPx(data, w, h, hx, hy - z, z % 2 === 0 ? '#6e7785' : '#535b66');
        setPx(data, w, h, hx + 1, hy - z, '#373d47');
      }
      // Boom arm reaching left over crate
      for (let k = 1; k <= 5; k++) {
        setPx(data, w, h, hx - k, hy - 10 + Math.floor(k * 0.4), '#808999');
      }
      setPx(data, w, h, hx - 5, hy - 7, '#cfa14e'); // pulley hook
      setPx(data, w, h, hx - 5, hy - 6, '#3b404a'); // hoist cable
    } else {
      // Far LOD compact cargo stack + crane mast
      for (let dx = -2; dx <= 2; dx++) {
        setPx(data, w, h, 19 + dx, topPad + 6, dx < 0 ? '#8a693e' : '#594124');
        setPx(data, w, h, 19 + dx, topPad + 5, '#b58d59');
      }
      for (let z = 0; z <= 5; z++) {
        setPx(data, w, h, 21, topPad + 8 - z, '#6e7785');
      }
      setPx(data, w, h, 20, topPad + 3, '#808999');
      setPx(data, w, h, 19, topPad + 4, '#cfa14e');
    }
  }

  ctx.putImageData(img, 0, 0);
  if (emCtx && emImg && emCanvas) {
    emCtx.putImageData(emImg, 0, 0);
  }
  const result: PixelDockResult = {
    canvas,
    emissiveCanvas: emCanvas,
    baseH,
    topPad,
    totalH: h,
  };
  dockCache.set(cacheId, result);
  return result;
}
