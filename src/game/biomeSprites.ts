/**
 * True 2:1 integer-pixel isometric terrain & rural/biome structure sprite baker for
 * Desert, Woods, Beach, Meadow, Rural, and Water/Power utility zones.
 *
 * Every structure is projected in exact 2:1 (u, v, z) tile-diamond coordinates with:
 *  - Three-plane directional lighting from a fixed upper-left sun
 *  - Ordered Bayer-dithered ground contact, under-eave, and stilt ambient occlusion
 *  - Paired day/dusk/night/blackout rendering with additive emissiveCanvas glow
 *  - Weathered retro detail (corrugated steel, rust streaks, wood planks, signage)
 *  - Optional player ownership & gang turf rooftop flags
 */

import {
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  type PixelRoadLod,
  type PixelRoadMask,
} from './pixelRoadSprites';
import { bayer01, mixHex, parseHexRgb, shiftHexRgb } from './pixelCityFx';

export type BiomeGroundKind = 'desert' | 'woods' | 'beach' | 'meadow' | 'rural';

export interface BiomeGroundKey {
  kind: BiomeGroundKind;
  seamMask: PixelRoadMask; // true where neighbor shares the same terrain kind (suppress seam!)
  roadMask: PixelRoadMask; // true where neighbor is a road (draws subtle dirt/curb rim)
  variant: number;
  lod?: PixelRoadLod;
}

export interface BiomeStructureOptions {
  variant: number;
  lod?: PixelRoadLod;
  timeOfDay?: 'day' | 'dusk' | 'night';
  blackout?: boolean;
  lightingAo?: boolean;
  isPlayerOwned?: boolean;
  gangPrimary?: string | null;
  gangSecondary?: string | null;
  showTurfFlag?: boolean;
}

export interface BiomeStructureResult {
  canvas: HTMLCanvasElement;
  emissiveCanvas?: HTMLCanvasElement;
  baseH: number;
  totalH: number;
  roofCrownPx: number;
  roofTopPx: number;
}

export const BIOME_STRUCT_NEAR_H = 72;
export const BIOME_STRUCT_FAR_H = 36;

const spriteCache = new Map<string, HTMLCanvasElement>();
const structCache = new Map<string, BiomeStructureResult>();

export const BIOME_STRUCTURE_KEYS = new Set<string>([
  'env_desert_mesa',
  'env_desert_cactus',
  'env_desert_outpost',
  'env_desert_solar',
  'env_pine_woods',
  'env_forest_cabin',
  'env_logging_yard',
  'env_rock_outcrop',
  'env_dune_grass',
  'env_beach_boardwalk',
  'env_bait_shack',
  'env_meadow_field',
  'env_dirt_track',
  'env_barn_silo',
  'env_trailer_park',
  'env_scrap_yard',
  'env_water_tower',
  'env_motel_strip',
  'env_power_substation',
  'env_pump_house',
]);

/** Flat terrain-level biome keys that should NOT cast tall building ground shadows. */
export const BIOME_LOW_SHADOW_KEYS = new Set<string>([
  'env_dirt_track',
  'env_dune_grass',
  'env_beach_boardwalk',
]);

/** Height-matched shadow length (in base 1x tile pixels) for varied natural formations. */
export function getBiomeStructureShadowHeight(assetKey: string, variant: number): number | null {
  const v = variant & 15;
  if (assetKey === 'env_pine_woods') {
    const mode = v & 3;
    if (mode === 1) return 22; // towering old-growth spruce grove
    if (mode === 2) return 11; // open windfall clearing with single pine
    return 16;
  }
  if (assetKey === 'env_desert_mesa') {
    const mode = v & 3;
    if (mode === 0) return 19;
    if (mode === 2) return 20; // tall eroded hoodoo spire
    if (mode === 3) return 11; // low sandstone plateau
    return 16;
  }
  if (assetKey === 'env_rock_outcrop') {
    const mode = v & 3;
    if (mode === 0) return 15; // tall granite spire
    if (mode === 1) return 6;  // low flat mossy shelf
    return 11;
  }
  if (assetKey === 'env_desert_cactus') {
    const mode = v & 3;
    if (mode === 2) return 4;  // squat barrel / prickly pear cluster
    if (mode === 3) return 11; // yucca / Joshua tree
    return 14;                 // towering saguaro
  }
  if (assetKey === 'env_meadow_field') {
    return (v & 3) === 1 ? 10 : 0; // only boundary-tree meadow tiles cast tree shadow
  }
  return null;
}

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

function setPx(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha = 255): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
  const [r, g, b] = parseHexRgb(hex);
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

function addEmissivePx(
  data: Uint8ClampedArray | null,
  w: number,
  h: number,
  x: number,
  y: number,
  hex: string,
  alpha: number
): void {
  if (!data || alpha <= 0) return;
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
  const [r, g, b] = parseHexRgb(hex);
  const idx = (iy * w + ix) * 4;
  const a = Math.min(255, Math.round(alpha));
  if (a > data[idx + 3]) {
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  } else if (data[idx + 3] > 0) {
    data[idx] = Math.min(255, Math.max(data[idx], Math.round((data[idx] + r) * 0.6)));
    data[idx + 1] = Math.min(255, Math.max(data[idx + 1], Math.round((data[idx + 1] + g) * 0.6)));
    data[idx + 2] = Math.min(255, Math.max(data[idx + 2], Math.round((data[idx + 2] + b) * 0.6)));
  }
}

function maskToBits(m: PixelRoadMask): number {
  return (m.left ? 1 : 0) | (m.right ? 2 : 0) | (m.up ? 4 : 0) | (m.down ? 8 : 0);
}

/**
 * Generates seamless batched ground diamond sprites for biome zones.
 * When adjacent tiles match (seamMask = true), interior borders disappear
 * and wave/ripple patterns align seamlessly across the patch.
 */
export function getBiomeGroundSprite(key: BiomeGroundKey): HTMLCanvasElement {
  const { kind, seamMask, roadMask, variant, lod = 'near' } = key;
  const seamBits = maskToBits(seamMask);
  const roadBits = maskToBits(roadMask);
  const v = variant & 15;
  const cacheId = `bg2:${lod}:${kind}:${seamBits}:${roadBits}:${v}`;
  const cached = spriteCache.get(cacheId);
  if (cached) return cached;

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
  const edgeBand = 27 * scale;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      if (Math.abs(du) > maxSpan || Math.abs(dv) > maxSpan) continue;

      const hval = hash2(px, py, v * 31 + seamBits * 7 + (isNear ? 5 : 1));
      const onLitEdge =
        ((roadMask.left || !seamMask.left) && du < -edgeBand) ||
        ((roadMask.up || !seamMask.up) && dv < -edgeBand);
      const onShadeEdge =
        ((roadMask.right || !seamMask.right) && du > edgeBand) ||
        ((roadMask.down || !seamMask.down) && dv > edgeBand);

      if (kind === 'desert') {
        if (onLitEdge || onShadeEdge) {
          const isRoad = (roadMask.left && du < -edgeBand) || (roadMask.up && dv < -edgeBand) || (roadMask.right && du > edgeBand) || (roadMask.down && dv > edgeBand);
          setPx(data, w, h, px, py, isRoad ? (onLitEdge ? '#524534' : '#332a1e') : (onLitEdge ? '#423626' : '#2a2218'));
          continue;
        }
        const ripple = Math.sin((du * 0.14 + dv * 0.08 + v * 0.45) + Math.sin(dv * 0.05) * 1.4);
        let col = '#352c20';
        if (ripple > 0.62) col = '#443828';
        else if (ripple < -0.68) col = '#2c241a';
        if (isNear && (hval & 31) === 0) col = '#4d402d';
        else if (isNear && (hval & 63) === 1) col = '#261f16';
        else if (isNear && (v % 3 === 1) && (hval & 127) === 7) col = '#5a633b'; // tiny creosote sprig
        else if (isNear && (v % 4 === 2) && (hval & 127) === 9) col = '#695742'; // pebble
        setPx(data, w, h, px, py, col);
      } else if (kind === 'beach') {
        if (onLitEdge || onShadeEdge) {
          setPx(data, w, h, px, py, onLitEdge ? '#494233' : '#2d281f');
          continue;
        }
        const drift = Math.sin((du * 0.11 - dv * 0.09) + v * 0.8);
        let col = '#342f24';
        if (drift > 0.58) col = '#443d2f';
        else if (drift < -0.62) col = '#2b271e';
        if (isNear && (hval & 31) === 0) col = '#534a39';
        else if (isNear && (hval & 63) === 2) col = '#665d49';
        else if (isNear && (v % 3 === 0) && (hval & 127) === 11) col = '#c4baab'; // bleached shell fleck
        setPx(data, w, h, px, py, col);
      } else if (kind === 'woods') {
        if (onLitEdge || onShadeEdge) {
          setPx(data, w, h, px, py, onLitEdge ? '#1d3023' : '#101b14');
          continue;
        }
        const floorWave = Math.sin((du + v * 4) * 0.13) + Math.cos((dv - v * 5) * 0.13);
        let col = '#132118';
        if (floorWave > 0.68) col = '#182b1f';
        else if (floorWave < -0.7) col = '#101b14';
        if (isNear && (hval & 31) === 0) col = '#262118'; // pine needle litter
        else if (isNear && (hval & 63) === 3) col = '#1e3828'; // moss tuft
        else if (isNear && (v & 3) === 2 && (hval & 127) === 5) col = '#3b4a2f'; // fern frond fleck
        setPx(data, w, h, px, py, col);
      } else if (kind === 'meadow') {
        if (onLitEdge || onShadeEdge) {
          setPx(data, w, h, px, py, onLitEdge ? '#2a3625' : '#182015');
          continue;
        }
        const swath = Math.sin((du * 0.1 + dv * 0.07) + v * 0.6);
        let col = '#1e281b';
        if (swath > 0.55) col = '#263322';
        else if (swath < -0.58) col = '#182116';
        if (isNear && (v === 6 || v === 13) && Math.hypot(du + 6, dv - 4) < 8) {
          col = '#192a2e'; // shallow meadow puddle
        } else if (isNear && (hval & 31) === 0) col = '#324029';
        else if (isNear && (hval & 63) === 5) col = '#3c4529';
        else if (isNear && (hval & 127) === 9) {
          col = (v & 1) === 0 ? '#b89f48' : (v & 2) === 0 ? '#9e7cb8' : '#cfcab8'; // wildflower flecks
        }
        setPx(data, w, h, px, py, col);
      } else {
        if (onLitEdge || onShadeEdge) {
          setPx(data, w, h, px, py, onLitEdge ? '#3a342a' : '#211e18');
          continue;
        }
        const grit = Math.sin((du + v * 3) * 0.15) * Math.cos((dv - v * 2) * 0.15);
        let col = '#26231c';
        if (grit > 0.45) col = '#2f2b22';
        else if (grit < -0.45) col = '#1f1d17';
        if (isNear && (hval & 15) === 0) col = '#353127';
        setPx(data, w, h, px, py, col);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Generates true 2:1 isometric pixel sprites for all biome features, rural landmarks,
 * and municipal water/power utilities with AO, weathered textures, and dusk/night glow.
 */
export function getBiomeStructureSprite(
  assetKey: string,
  variantOrOpts: number | BiomeStructureOptions,
  lodArg?: PixelRoadLod
): BiomeStructureResult {
  const opts: BiomeStructureOptions =
    typeof variantOrOpts === 'number'
      ? { variant: variantOrOpts, lod: lodArg ?? 'near' }
      : variantOrOpts;

  const v = opts.variant & 15;
  const lod = opts.lod ?? lodArg ?? 'near';
  const timeOfDay = opts.timeOfDay ?? 'day';
  const blackout = Boolean(opts.blackout);
  const lightingAo = opts.lightingAo !== false;
  const isPlayerOwned = Boolean(opts.isPlayerOwned);
  const gangPrimary = opts.gangPrimary ?? '';
  const gangSecondary = opts.gangSecondary ?? '';
  const showTurfFlag = Boolean(opts.showTurfFlag);

  const cacheId = [
    'bstruct3',
    lod,
    assetKey,
    v,
    timeOfDay,
    blackout ? 1 : 0,
    lightingAo ? 1 : 0,
    isPlayerOwned ? 1 : 0,
    gangPrimary,
    gangSecondary,
    showTurfFlag ? 1 : 0,
  ].join(':');

  const cached = structCache.get(cacheId);
  if (cached) return cached;

  const isNear = lod === 'near';
  const sc = isNear ? 1 : 0.5; // base near grid uses [-16..+16] along u and v!
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const totalH = isNear ? BIOME_STRUCT_NEAR_H : BIOME_STRUCT_FAR_H;
  const h = totalH;

  const canvas = makeCanvas(w, totalH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, baseH, totalH, roofCrownPx: 24, roofTopPx: 24 };
  }

  const img = ctx.createImageData(w, totalH);
  const data = img.data;

  const isLitTime = !blackout && (timeOfDay === 'dusk' || timeOfDay === 'night');
  const emCanvas = isLitTime ? makeCanvas(w, totalH) : undefined;
  const emCtx = emCanvas ? emCanvas.getContext('2d') : null;
  const emImg = emCtx ? emCtx.createImageData(w, totalH) : null;
  const emData = emImg ? emImg.data : null;

  // Center of ground diamond in sprite pixels
  const cx = w / 2; // 32 near, 16 far
  const baseCenterY = totalH - baseH / 2 - 1; // 55 near, 27 far

  /** Project near-scale (u, v, z) into integer sprite pixels */
  const proj = (u: number, vCoord: number, z: number): [number, number] => {
    const px = Math.round(cx + (u - vCoord) * sc);
    const py = Math.round(baseCenterY + (u + vCoord) * 0.5 * sc - z * sc);
    return [px, py];
  };

  const emitGlow = (px: number, py: number, hex: string, coreA: number, haloA: number) => {
    if (!emData) return;
    addEmissivePx(emData, w, h, px, py, hex, coreA);
    addEmissivePx(emData, w, h, px - 1, py, hex, haloA);
    addEmissivePx(emData, w, h, px + 1, py, hex, haloA);
    addEmissivePx(emData, w, h, px, py - 1, hex, haloA * 0.85);
    addEmissivePx(emData, w, h, px, py + 1, hex, haloA * 0.9);
  };

  const emitIsoGlow = (u: number, vc: number, z: number, hex: string, coreA: number, haloA: number) => {
    const [px, py] = proj(u, vc, z);
    emitGlow(px, py, hex, coreA, haloA);
  };

  let minYWritten = totalH - baseH;
  const plot = (px: number, py: number, hex: string, alpha = 255) => {
    if (py >= 0 && py < minYWritten) minYWritten = py;
    setPx(data, w, h, px, py, hex, alpha);
  };
  const plotIso = (u: number, vc: number, z: number, hex: string, alpha = 255) => {
    const [px, py] = proj(u, vc, z);
    plot(px, py, hex, alpha);
  };

  /** Paint a ground-plane diamond pad / yard apron at z = 0 */
  const drawApron = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    colFn: (u: number, vc: number, px: number, py: number, hval: number) => string | null
  ) => {
    const step = isNear ? 0.5 : 1.0;
    for (let u = u0; u <= u1; u += step) {
      for (let vc = v0; vc <= v1; vc += step) {
        const [px, py] = proj(u, vc, 0);
        const hval = hash2(px, py, v * 29 + 11);
        const c = colFn(u, vc, px, py, hval);
        if (c) setPx(data, w, h, px, py, c);
      }
    }
  };

  /** Paint directional contact AO shadow ellipse/rect at z = 0 */
  const drawContactShadow = (u0: number, u1: number, v0: number, v1: number, alpha = 150) => {
    const shiftU = lightingAo ? 1.5 : 0.8;
    const shiftV = lightingAo ? 0.6 : 0.5;
    const step = isNear ? 0.5 : 1.0;
    for (let u = u0 + shiftU; u <= u1 + shiftU + 1; u += step) {
      for (let vc = v0 + shiftV; vc <= v1 + shiftV + 0.5; vc += step) {
        const [px, py] = proj(u, vc, 0);
        setPx(data, w, h, px, py, '#0b0e16', alpha);
      }
    }
  };

  /**
   * Draws a true 2:1 isometric box spanning [u0..u1] x [v0..v1] x [z0..z1].
   * +v = front-left lit face (NW sun), +u = front-right shaded face, +z = sunlit top roof.
   */
  const drawPrism = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    z0: number,
    z1: number,
    pal: {
      top: string;
      topAlt?: string;
      left: string;
      leftAlt?: string;
      right: string;
      rightAlt?: string;
      trim?: string;
      trimShade?: string;
      foundation?: string;
    },
    optsPrism: {
      drawTop?: boolean;
      horizontalRibs?: boolean;
      verticalRibs?: boolean;
      rustChance?: number;
      eaveShadowZ?: number; // extra dark AO strip at top of walls
    } = {}
  ) => {
    const step = isNear ? 0.5 : 1.0;
    const zStep = isNear ? 0.5 : 1.0;
    const topLit = lightingAo ? shiftHexRgb(pal.top, 10, 9, 6) : pal.top;
    const leftLit = lightingAo ? shiftHexRgb(pal.left, 8, 7, 4) : pal.left;
    const rightShade = lightingAo ? shiftHexRgb(mixHex(pal.right, '#10182b', 0.22), -2, 0, 5) : pal.right;

    // 1) Front-left face (vc = v1, u from u0..u1)
    for (let u = u0; u <= u1; u += step) {
      for (let z = z0; z <= z1; z += zStep) {
        const [px, py] = proj(u, v1, z);
        const dither = bayer01(px, py);
        const hval = hash2(px, py, v * 17 + Math.round(z1));
        let col = leftLit;
        if (pal.foundation && z - z0 <= 1.2) {
          col = pal.foundation;
        } else if (optsPrism.eaveShadowZ && z1 - z <= optsPrism.eaveShadowZ) {
          col = mixHex(col, '#0c111d', 0.38);
        } else if (optsPrism.horizontalRibs && Math.floor(z) % 2 === 0 && pal.leftAlt) {
          col = pal.leftAlt;
        } else if (optsPrism.verticalRibs && Math.floor(u - u0) % 2 === 0 && pal.leftAlt) {
          col = pal.leftAlt;
        } else if (pal.leftAlt && (hval & 15) === 0) {
          col = pal.leftAlt;
        }
        if (optsPrism.rustChance && (hval % optsPrism.rustChance) === 0 && z < z1 - 1) {
          col = mixHex(col, '#753c27', 0.48);
        }
        if (lightingAo && z - z0 <= 2 && z0 <= 0.5 && dither > (z - z0) * 0.45) {
          col = mixHex(col, '#0b0f1c', 0.28);
        }
        if (Math.abs(u - u1) < 0.6 && pal.trim) {
          col = pal.trim; // crisp front corner highlight spine
        }
        plot(px, py, col);
      }
    }

    // 2) Front-right face (u = u1, vc from v0..v1)
    for (let vc = v0; vc <= v1; vc += step) {
      for (let z = z0; z <= z1; z += zStep) {
        const [px, py] = proj(u1, vc, z);
        const dither = bayer01(px, py);
        const hval = hash2(px, py, v * 23 + Math.round(z1));
        let col = rightShade;
        if (pal.foundation && z - z0 <= 1.2) {
          col = mixHex(pal.foundation, '#0a0d17', 0.32);
        } else if (optsPrism.eaveShadowZ && z1 - z <= optsPrism.eaveShadowZ) {
          col = mixHex(col, '#090d17', 0.42);
        } else if (optsPrism.horizontalRibs && Math.floor(z) % 2 === 0 && pal.rightAlt) {
          col = pal.rightAlt;
        } else if (optsPrism.verticalRibs && Math.floor(vc - v0) % 2 === 0 && pal.rightAlt) {
          col = pal.rightAlt;
        } else if (pal.rightAlt && (hval & 15) === 0) {
          col = pal.rightAlt;
        }
        if (optsPrism.rustChance && (hval % optsPrism.rustChance) === 0 && z < z1 - 1) {
          col = mixHex(col, '#542a1b', 0.45);
        }
        if (lightingAo && z - z0 <= 2 && z0 <= 0.5 && dither > (z - z0) * 0.45) {
          col = mixHex(col, '#090d18', 0.30);
        }
        if (Math.abs(vc - v1) < 0.6) {
          col = mixHex(col, '#090d17', 0.35);
        }
        plot(px, py, col);
      }
    }

    // 3) Sunlit Roof Top plane (z = z1)
    if (optsPrism.drawTop !== false) {
      for (let u = u0; u <= u1; u += step) {
        for (let vc = v0; vc <= v1; vc += step) {
          const [px, py] = proj(u, vc, z1);
          const onLitRim = u - u0 < 0.8 || vc - v0 < 0.8;
          const onShadeRim = u1 - u < 0.8 || v1 - vc < 0.8;
          let col = topLit;
          if (onLitRim && pal.trim) col = pal.trim;
          else if (onShadeRim && pal.trimShade) col = pal.trimShade;
          else if (pal.topAlt && ((Math.floor(u + vc) & 3) === 0)) col = pal.topAlt;
          plot(px, py, col);
        }
      }
    }
  };

  /**
   * Draws a 2:1 pitched gable or gambrel roof spanning [u0..u1] x [v0..v1] starting at zEave.
   * ridgeAxis='u' runs ridge parallel to u (eaves along v0 & v1, triangular gables on u0 & u1).
   */
  const drawGableRoof = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    zEave: number,
    peakH: number,
    ridgeAxis: 'u' | 'v',
    shingleLit: string,
    shingleShade: string,
    wallLeft: string,
    wallRight: string,
    ridgeTrim: string,
    gambrel = false
  ) => {
    const step = isNear ? 0.5 : 1.0;
    const mid = ridgeAxis === 'u' ? (v0 + v1) * 0.5 : (u0 + u1) * 0.5;
    const halfSpan = ridgeAxis === 'u' ? (v1 - v0) * 0.5 : (u1 - u0) * 0.5;

    const liftAt = (distRatio: number): number => {
      if (!gambrel) return peakH * (1 - distRatio);
      // Classic two-pitch barn gambrel profile
      if (distRatio < 0.45) return peakH * (1 - (distRatio / 0.45) * 0.36);
      return peakH * 0.64 * (1 - (distRatio - 0.45) / 0.55);
    };

    // Fill visible gable triangle end wall (u = u1 if ridgeAxis==='u', or v = v1 if ridgeAxis==='v')
    if (ridgeAxis === 'u') {
      for (let vc = v0; vc <= v1; vc += step) {
        const d = Math.min(1, Math.abs(vc - mid) / Math.max(0.5, halfSpan));
        const roofZ = zEave + liftAt(d);
        for (let z = zEave; z <= roofZ; z += step) {
          const [px, py] = proj(u1, vc, z);
          const eaveAo = lightingAo && roofZ - z <= 1.2;
          plot(px, py, eaveAo ? mixHex(wallRight, '#090d18', 0.42) : wallRight);
        }
      }
    } else {
      for (let u = u0; u <= u1; u += step) {
        const d = Math.min(1, Math.abs(u - mid) / Math.max(0.5, halfSpan));
        const roofZ = zEave + liftAt(d);
        for (let z = zEave; z <= roofZ; z += step) {
          const [px, py] = proj(u, v1, z);
          const eaveAo = lightingAo && roofZ - z <= 1.2;
          plot(px, py, eaveAo ? mixHex(wallLeft, '#090d18', 0.42) : wallLeft);
        }
      }
    }

    // Paint roof slopes over (u0 - overhang .. u1 + overhang)
    const ov = isNear ? 0.8 : 0.4;
    for (let u = u0 - ov; u <= u1 + ov; u += step) {
      for (let vc = v0 - ov; vc <= v1 + ov; vc += step) {
        const coord = ridgeAxis === 'u' ? vc : u;
        const d = Math.min(1.05, Math.abs(coord - mid) / Math.max(0.5, halfSpan));
        const roofZ = zEave + liftAt(Math.min(1, d)) - (d > 1 ? 0.5 : 0);
        const [px, py] = proj(u, vc, roofZ);
        const onRidge = Math.abs(coord - mid) <= 0.7;
        const isLitSlope = coord <= mid;
        let col = onRidge ? ridgeTrim : isLitSlope ? shingleLit : shingleShade;
        if (!onRidge && ((Math.floor(u * 2) + Math.floor(vc * 2)) & 3) === 0) {
          col = shiftHexRgb(col, isLitSlope ? 8 : -5, isLitSlope ? 7 : -5, isLitSlope ? 5 : -3);
        }
        plot(px, py, col);
      }
    }
  };

  /**
   * Draws a true 2:1 isometric vertical cylinder (Grain Silo, Water Tank, Surge Vessel).
   * Renders full front arc facing the camera with radial shading from NW sun to SE shadow.
   */
  const drawIsoCylinder = (
    uc: number,
    vc: number,
    rad: number,
    z0: number,
    z1: number,
    sideColFn: (angleNorm: number, z: number, hval: number) => string,
    capStyle: 'flat' | 'dome' | 'cone',
    capLit: string,
    capShade: string,
    capPeakH = 4
  ) => {
    const zStep = isNear ? 0.5 : 1.0;
    const angSteps = isNear ? Math.max(24, Math.round(rad * 8)) : Math.max(12, Math.round(rad * 4));
    // Front arc spans from West (-135deg? Wait: in (u,v) circle, +u is SE, +v is SW. Camera looks from (+u,+v))
    // Angle theta in [-PI/2 .. +PI] covers visible front half toward (+u, +v)
    for (let z = z0; z <= z1; z += zStep) {
      for (let i = 0; i <= angSteps; i++) {
        // Sweep from (-rad, +rad) West/left-edge around South (+rad, +rad) to (+rad, -rad) East/right-edge
        const t = i / angSteps; // 0 = left rim, 0.5 = front spine, 1 = right rim
        const theta = (0.75 - t) * Math.PI; // 3pi/4 (SW/W) -> pi/4 (South) -> -pi/4 (NE/E)
        const u = uc + Math.cos(theta) * rad;
        const vv = vc + Math.sin(theta) * rad;
        const [px, py] = proj(u, vv, z);
        const hval = hash2(px, py, v * 37 + Math.round(z));
        let col = sideColFn(t, z, hval);
        if (lightingAo && z - z0 <= 1.5 && z0 <= 0.5) {
          col = mixHex(col, '#0b0e18', 0.32);
        }
        plot(px, py, col);
      }
    }

    // Top cap
    const rStep = isNear ? 0.45 : 0.9;
    for (let du = -rad; du <= rad; du += rStep) {
      for (let dv = -rad; dv <= rad; dv += rStep) {
        const dist = Math.hypot(du, dv);
        if (dist > rad) continue;
        const normR = dist / Math.max(0.5, rad);
        let dz = 0;
        if (capStyle === 'cone') dz = capPeakH * (1 - normR);
        else if (capStyle === 'dome') dz = capPeakH * Math.sqrt(Math.max(0, 1 - normR * normR));
        const [px, py] = proj(uc + du, vc + dv, z1 + dz);
        const lit = du - dv < 0.8 || du + dv < 0;
        let col = lit ? capLit : capShade;
        if (capStyle !== 'flat' && normR > 0.85) col = mixHex(col, '#0d121f', 0.25);
        plot(px, py, col);
      }
    }
  };

  /** Draws a 3D pixel line / steel strut between two (u,v,z) points */
  const drawStrut = (
    u0: number,
    v0: number,
    z0: number,
    u1: number,
    v1: number,
    z1: number,
    col: string,
    thick = false
  ) => {
    const steps = Math.max(4, Math.ceil(Math.hypot(u1 - u0, v1 - v0, z1 - z0) * (isNear ? 2.5 : 1.2)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [px, py] = proj(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, z0 + (z1 - z0) * t);
      plot(px, py, col);
      if (thick && isNear) {
        plot(px + 1, py, shiftHexRgb(col, -16, -16, -12));
      }
    }
  };

  /** Draws a stylized isometric pine tree at (uc, vc) with configurable height, tiers, and foliage tone */
  const drawIsoPine = (
    uc: number,
    vc: number,
    tiers: number,
    shadeIdx: number,
    trunkH = 4,
    tierStep = 3.5,
    radScale = 1.0
  ) => {
    drawContactShadow(uc - 3 * radScale, uc + 3 * radScale, vc - 3 * radScale, vc + 3 * radScale, 120);
    drawStrut(uc, vc, 0, uc, vc, trunkH, shadeIdx === 2 ? '#4d3525' : '#3d2a1d', true);
    // shadeIdx: 0 = forest moss-pine, 1 = deep spruce, 2 = blue-spruce, 3 = sunlit cedar
    const lit =
      shadeIdx === 2
        ? '#33615b'
        : shadeIdx === 3
          ? '#396b45'
          : shadeIdx === 1
            ? '#264d33'
            : '#2f5c3e';
    const mid =
      shadeIdx === 2
        ? '#234743'
        : shadeIdx === 3
          ? '#274d31'
          : shadeIdx === 1
            ? '#1b3826'
            : '#20422c';
    const drk = shadeIdx === 2 ? '#122625' : '#102418';
    for (let tier = 0; tier < tiers; tier++) {
      const zBase = Math.max(2, trunkH - 1) + tier * tierStep;
      const rad = Math.max(1.6, ((tiers - tier) * 1.3 + 1.2) * radScale);
      drawIsoCylinder(
        uc,
        vc,
        rad,
        zBase,
        zBase + 1.5,
        (t) => (t < 0.42 ? lit : t < 0.7 ? mid : drk),
        'cone',
        lit,
        drk,
        2.8
      );
    }
  };

  let roofAnchorU = 0;
  let roofAnchorV = 0;
  let roofAnchorZ = 10;

  // =========================================================================
  // RENDER EACH OF THE 20 BIOME / RURAL / UTILITY STRUCTURES IN TRUE 2:1 ISO
  // =========================================================================
  if (assetKey === 'env_barn_silo') {
    // Rural farmyard dirt apron + ruts
    drawApron(-13, 13, -13, 13, (u, vc, _px, _py, hval) => {
      if (Math.abs(u) > 12.2 || Math.abs(vc) > 12.2) return (hval & 3) === 0 ? '#2d3b23' : '#222b1b';
      if (vc > 8 && Math.abs(u + 2) < 4) return '#2d261d';
      return (hval & 7) === 0 ? '#362e23' : '#2b251c';
    });
    drawContactShadow(-11, 4, -8, 10, 145);
    drawContactShadow(5, 13, -8, 2, 150);

    // Timber Red Barn
    drawPrism(-11, 3, -8, 9, 0, 9, {
      top: '#473028',
      left: '#7d3a32',
      leftAlt: '#692f28',
      right: '#54241f',
      rightAlt: '#451d19',
      trim: '#cfc5b4',
      trimShade: '#877f72',
      foundation: '#45474a',
    }, { verticalRibs: true, drawTop: false, eaveShadowZ: 1.0 });

    // Classic Gambrel Barn Roof
    drawGableRoof(-11, 3, -8, 9, 9, 8.5, 'v', '#453c38', '#292422', '#7d3a32', '#54241f', '#b5ada0', true);

    // Barn double doors + X-cross brace on front-left face (vc = 9)
    if (isNear) {
      for (let u = -7; u <= -1; u += 0.5) {
        for (let z = 1; z <= 6; z += 0.5) {
          const isFrame = Math.abs(u + 7) < 0.6 || Math.abs(u + 1) < 0.6 || z > 5.5 || Math.abs(u + 4) < 0.5;
          const isCross = Math.abs((u + 4) - (z - 3.5)) < 0.6 || Math.abs((u + 4) + (z - 3.5)) < 0.6;
          plotIso(u, 9.2, z, isFrame || isCross ? '#d6ccbc' : '#4a1e1a');
        }
      }
      // Hayloft window + warm glow at dusk/night
      for (let u = -5; u <= -3; u += 0.5) {
        for (let z = 10.5; z <= 12.5; z += 0.5) {
          plotIso(u, 9.2, z, isLitTime ? '#f2c56b' : '#241513');
        }
      }
      if (isLitTime) {
        emitIsoGlow(-4, 9.2, 11.5, '#ffba52', 148, 56);
        emitIsoGlow(-4, 9.2, 3.5, '#ffaa44', 96, 36);
      }
    } else {
      plotIso(-4, 9.1, 4, '#d6ccbc');
      if (isLitTime) emitIsoGlow(-4, 9.1, 10, '#ffba52', 120, 40);
    }

    // Connecting feed chute between barn and silo
    drawPrism(3, 6, -5, -1, 1, 7, {
      top: '#7c858c',
      left: '#687178',
      right: '#434a4f',
    });

    // Cylindrical Ribbed Galvanized Grain Silo
    drawIsoCylinder(
      8.5,
      -3.5,
      4.6,
      0,
      20,
      (t, z, hval) => {
        const isHoop = Math.floor(z) % 4 === 0;
        let base = t < 0.35 ? '#9aa3aa' : t < 0.68 ? '#778087' : '#4b5259';
        if (isHoop) base = shiftHexRgb(base, -18, -18, -16);
        else if ((hval & 31) === 0) base = mixHex(base, '#7d4a31', 0.45);
        return base;
      },
      'dome',
      '#b8c2c9',
      '#646e75',
      4.5
    );
    // Vertical access ladder up silo front-left face
    if (isNear) {
      for (let z = 1; z <= 19; z += 1) {
        plotIso(5.0, -0.2, z, z % 2 === 0 ? '#d8d4c8' : '#3a4047');
      }
    }
    roofAnchorU = -4;
    roofAnchorV = 0;
    roofAnchorZ = 18;
  } else if (assetKey === 'env_trailer_park') {
    // Cracked gravel & scrub dirt pad
    drawApron(-13, 13, -13, 13, (u, vc, _px, _py, hval) => {
      if (Math.abs(u) > 12 || Math.abs(vc) > 12) return '#272b21';
      return (hval & 7) === 0 ? '#3a362c' : '#2d2a22';
    });

    // Rear Single-Wide Trailer (cool faded steel blue)
    drawContactShadow(-10, 9, -11, -3, 135);
    drawPrism(-10, 9, -11, -4, 0, 1.5, {
      top: '#2e3036',
      left: '#3a3d45',
      right: '#21242b',
    });
    drawPrism(-10, 9, -11, -4, 1.5, 7.5, {
      top: '#8c9499',
      topAlt: '#777f85',
      left: '#6e7e85',
      leftAlt: '#5c6b73',
      right: '#475359',
      rightAlt: '#3b454a',
      trim: '#aeb5ba',
      trimShade: '#525a61',
    }, { horizontalRibs: true, rustChance: 17, eaveShadowZ: 0.6 });
    // Stripe + glowing window + roof vent
    for (let u = -9; u <= 8; u += 0.5) {
      plotIso(u, -4, 4.5, '#b86246');
    }
    if (isNear) {
      for (const wu of [-6, 1, 5]) {
        plotIso(wu, -4, 5, isLitTime && wu !== 1 ? '#f0c46b' : '#212a33');
        plotIso(wu + 0.5, -4, 5, isLitTime && wu !== 1 ? '#f0c46b' : '#212a33');
        if (isLitTime && wu !== 1) emitIsoGlow(wu, -4, 5, '#ffba52', 135, 45);
      }
      // Roof AC unit
      drawPrism(-3, 0, -9, -6, 7.5, 9.2, { top: '#b8bec4', left: '#878e96', right: '#555b63' });
    }

    // Front Single-Wide Trailer (sun-bleached beige with rust stripe + porch awning)
    drawContactShadow(-11, 10, 1, 9, 145);
    drawPrism(-11, 10, 1, 9, 0, 1.5, {
      top: '#2e3036',
      left: '#3c3e45',
      right: '#222429',
    });
    drawPrism(-11, 10, 1, 9, 1.5, 8.0, {
      top: '#a8a296',
      topAlt: '#8f897e',
      left: '#968f83',
      leftAlt: '#827b70',
      right: '#635e56',
      rightAlt: '#545049',
      trim: '#cfc9bc',
      trimShade: '#69645b',
    }, { horizontalRibs: true, rustChance: 15, eaveShadowZ: 0.6 });
    for (let u = -10; u <= 9; u += 0.5) {
      plotIso(u, 9, 4.8, '#3f6e66');
    }
    // Front wooden stoop & corrugated porch awning
    drawPrism(-2, 3, 9, 11.5, 0, 1.5, {
      top: '#6e563e',
      left: '#57422f',
      right: '#382a1e',
    });
    drawPrism(-3, 4, 9, 11.5, 6.2, 6.8, {
      top: '#8c9499',
      left: '#70777d',
      right: '#4b5054',
    });
    if (isNear) {
      for (const wu of [-8, -5, 5, 7]) {
        plotIso(wu, 9, 5.5, isLitTime ? '#f5cb73' : '#242d36');
        plotIso(wu, 9, 6.0, isLitTime ? '#f5cb73' : '#242d36');
        if (isLitTime) emitIsoGlow(wu, 9, 5.8, '#ffbe5c', 150, 52);
      }
      // Door + porch bulb
      plotIso(0.5, 9, 3.5, '#3b2b1e');
      plotIso(0.5, 9, 5.0, isLitTime ? '#ffe6a3' : '#635e56');
      if (isLitTime) emitIsoGlow(0.5, 9, 5.2, '#ffd478', 142, 48);
      // Roof AC & vent stack
      drawPrism(3, 6, 3, 6, 8.0, 9.8, { top: '#bfc4c9', left: '#8b9199', right: '#595f66' });
      drawStrut(-7, 4, 8, -7, 4, 11, '#7a8087', false);
    } else if (isLitTime) {
      emitIsoGlow(-6, 9, 5, '#ffbe5c', 120, 38);
      emitIsoGlow(5, 9, 5, '#ffbe5c', 120, 38);
    }
    roofAnchorU = 0;
    roofAnchorV = 5;
    roofAnchorZ = 10;
  } else if (assetKey === 'env_water_tower') {
    // Concrete & gravel utility lot
    drawApron(-11, 11, -11, 11, (u, vc, _px, _py, hval) => {
      if (Math.abs(u) > 9.5 || Math.abs(vc) > 9.5) return '#272a2e';
      return (hval & 7) === 0 ? '#30343a' : '#26292e';
    });
    // Cast dark under-trestle shadow pad
    drawContactShadow(-6, 6, -6, 6, 155);

    // 4 concrete pier footings
    for (const [pu, pv] of [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]]) {
      drawPrism(pu - 1, pu + 1, pv - 1, pv + 1, 0, 1.8, {
        top: '#8c9199',
        left: '#6e737a',
        right: '#45494f',
      });
    }

    // Central insulated standpipe
    drawStrut(0, 0, 0, 0, 0, 16, '#58626b', true);

    // Cross-braced steel lattice legs rising inward from (+-5.5) to (+-4.0) at z=16
    const b = 5.5;
    const t = 4.0;
    // Horizontal brace rings at z=7 & z=13
    const bMid = 4.85;
    drawStrut(-bMid, bMid, 7, bMid, bMid, 7, '#4c545c');
    drawStrut(bMid, bMid, 7, bMid, -bMid, 7, '#343a40');
    drawStrut(-t - 0.3, t + 0.3, 13, t + 0.3, t + 0.3, 13, '#4c545c');
    drawStrut(t + 0.3, t + 0.3, 13, t + 0.3, -t - 0.3, 13, '#343a40');
    // Diagonal X-bracing on front faces
    drawStrut(-b, b, 2, bMid, bMid, 7, '#3c434a');
    drawStrut(b, b, 2, -bMid, bMid, 7, '#3c434a');
    drawStrut(b, b, 2, bMid, -bMid, 7, '#2a2f36');
    drawStrut(b, -b, 2, bMid, bMid, 7, '#2a2f36');
    drawStrut(-bMid, bMid, 7, t, t, 15, '#3c434a');
    drawStrut(bMid, bMid, 7, -t, t, 15, '#3c434a');
    drawStrut(bMid, bMid, 7, bMid - 0.7, -bMid + 0.7, 15, '#2a2f36');
    // Main 4 steel leg columns
    drawStrut(-b, -b, 1.8, -t, -t, 16, '#4c545c', true);
    drawStrut(-b, b, 1.8, -t, t, 16, '#626c75', true);
    drawStrut(b, -b, 1.8, t, -t, 16, '#434a52', true);
    drawStrut(b, b, 1.8, t, t, 16, '#535c66', true);

    // Catwalk gallery ring under tank
    drawIsoCylinder(0, 0, 7.6, 15.0, 16.0, (ang) => (ang < 0.5 ? '#5c6670' : '#353b42'), 'flat', '#737e87', '#4a5259', 0);

    // Elevated Cylindrical Water Tank + Rust & Faded Town Stripe
    drawIsoCylinder(
      0,
      0,
      6.4,
      16.0,
      26.0,
      (ang, z, hval) => {
        const isStripe = z >= 19.5 && z <= 21.5;
        const isSeam = Math.floor(z) === 17 || Math.floor(z) === 23 || Math.floor(z) === 26;
        let col = ang < 0.36 ? '#9aa7b0' : ang < 0.68 ? '#76838c' : '#4a545c';
        if (isStripe) col = ang < 0.5 ? '#d8d4c8' : '#8a877e';
        if (isSeam) col = shiftHexRgb(col, -20, -20, -18);
        else if ((hval & 31) === 0 && z < 20) col = mixHex(col, '#7d4b32', 0.45);
        return col;
      },
      'cone',
      '#b2bfc9',
      '#616c75',
      5.2
    );

    // Aviation beacon light at apex (glows red at dusk/night)
    const apexZ = 32;
    plotIso(0, 0, apexZ, isLitTime ? '#ff5e5e' : '#8c3a3a');
    if (isLitTime) {
      emitIsoGlow(0, 0, apexZ, '#ff4d4d', 200, 82);
    }
    roofAnchorU = 0;
    roofAnchorV = 0;
    roofAnchorZ = 32;
  } else if (assetKey === 'env_power_substation') {
    // Crushed gravel industrial compound with yellow/black curb corners
    drawApron(-13, 13, -13, 13, (u, vc, _px, _py, hval) => {
      if (Math.abs(u) > 12.2 || Math.abs(vc) > 12.2) return '#42474f';
      return (hval & 7) === 0 ? '#31353b' : '#25282e';
    });
    drawContactShadow(-11, -3, -11, -2, 135);
    drawContactShadow(-1, 10, -10, 9, 140);

    // Control relay shed (NW corner)
    drawPrism(-11, -3, -11, -3, 0, 8, {
      top: '#5c636e',
      left: '#4c545e',
      leftAlt: '#404752',
      right: '#2f353d',
      rightAlt: '#262b33',
      trim: '#d6a754',
      trimShade: '#785d2e',
      foundation: '#2a2d33',
    }, { verticalRibs: true, eaveShadowZ: 0.7 });
    if (isNear) {
      // Louver door + status indicator LED
      plotIso(-7, -3, 3, '#1f2329');
      plotIso(-7, -3, 4, '#1f2329');
      plotIso(-5, -3, 6, isLitTime ? '#58f29c' : '#2d5c42');
      if (isLitTime) emitIsoGlow(-5, -3, 6, '#58f29c', 145, 48);
    }

    // Twin Heavy Step-Up Transformers with radiator fins & porcelain bushings
    for (const [tu, tv] of [[4, -5], [4, 5]]) {
      drawPrism(tu - 4, tu + 4, tv - 3.5, tv + 3.5, 0, 2, {
        top: '#666c75',
        left: '#4e545c',
        right: '#32363d',
      });
      drawPrism(tu - 3.5, tu + 3.5, tv - 3, tv + 3, 2, 8.5, {
        top: '#4e5761',
        left: '#3f4852',
        leftAlt: '#262c33',
        right: '#293038',
        rightAlt: '#1a1f26',
        trim: '#d6a754',
        trimShade: '#785d2e',
      }, { verticalRibs: true, rustChance: 22 });
      // Porcelain insulator bushings on top
      for (const bu of [-2, 0, 2]) {
        drawStrut(tu + bu, tv, 8.5, tu + bu, tv, 12.5, '#8cb0c4', false);
        plotIso(tu + bu, tv, 10.5, '#d8d4c8');
        plotIso(tu + bu, tv, 12.5, '#d8d4c8');
      }
    }

    // Overhead Steel Bus Gantry + Sagging High-Voltage Conductors
    drawStrut(-1, -10, 0, -1, -10, 17, '#6f7885', true);
    drawStrut(-1, 10, 0, -1, 10, 17, '#6f7885', true);
    drawStrut(9, -10, 0, 9, -10, 17, '#4f5661', true);
    drawStrut(9, 10, 0, 9, 10, 17, '#4f5661', true);
    drawStrut(-1, -10, 16, -1, 10, 16, '#8791a0');
    drawStrut(9, -10, 16, 9, 10, 16, '#5f6773');
    drawStrut(-1, 0, 16, 9, 0, 16, '#757e8c');
    // Yard sodium floodlight on gantry
    if (isLitTime) {
      plotIso(-1, 10, 15, '#ffe8a3');
      emitIsoGlow(-1, 10, 15, '#ffd478', 175, 72);
    }
    roofAnchorU = 4;
    roofAnchorV = 0;
    roofAnchorZ = 17;
  } else if (assetKey === 'env_pump_house') {
    // Concrete utility apron + wet sump grate
    drawApron(-12, 12, -12, 12, (u, vc, _px, _py, hval) => {
      if (u > 3 && u < 10 && vc > -8 && vc < -1) return (Math.floor(u + vc) & 1) === 0 ? '#18242e' : '#3d444d';
      return (hval & 7) === 0 ? '#32383d' : '#262b2e';
    });
    drawContactShadow(-10, 3, -9, 5, 145);

    // Brick & Concrete Municipal Pump Shed
    drawPrism(-10, 2, -9, 4, 0, 8, {
      top: '#525b61',
      left: '#6e4038',
      leftAlt: '#5c342d',
      right: '#472823',
      rightAlt: '#3b211c',
      trim: '#8c969e',
      trimShade: '#545b61',
      foundation: '#393e45',
    }, { horizontalRibs: true, drawTop: false, eaveShadowZ: 0.8 });
    drawGableRoof(-10, 2, -9, 4, 8, 4.5, 'u', '#4e6373', '#2e3c47', '#6e4038', '#472823', '#9aa6b0');

    // Steel door + glowing exterior sconce
    if (isNear) {
      for (let u = -6; u <= -2; u += 0.5) {
        for (let z = 1; z <= 5.5; z += 0.5) {
          plotIso(u, 4.1, z, '#34404a');
        }
      }
      plotIso(-4, 4.2, 6.8, isLitTime ? '#ffe49e' : '#78828a');
      if (isLitTime) emitIsoGlow(-4, 4.2, 6.8, '#ffc966', 155, 58);
      // Roof exhaust cowl
      drawPrism(-7, -4, -5, -2, 10, 13.5, { top: '#8c969e', left: '#6d7780', right: '#454c52' });
    } else if (isLitTime) {
      emitIsoGlow(-4, 4.1, 6, '#ffc966', 130, 42);
    }

    // Blue Pressure Surge Tank + Exposed Pipe Manifold + Red Valve Wheel
    drawContactShadow(3, 11, 0, 10, 120);
    drawPrism(4, 9, 1, 8, 0, 1.8, { top: '#596066', left: '#474c52', right: '#2f3338' });
    drawIsoCylinder(
      6.5,
      4.5,
      2.6,
      1.8,
      7.5,
      (ang, z) => (Math.floor(z) === 4 ? '#233b52' : ang < 0.45 ? '#4c88b8' : ang < 0.72 ? '#36648a' : '#234461'),
      'dome',
      '#5fa0d4',
      '#2c5475',
      2.0
    );
    // Blue manifold pipe entering shed
    drawStrut(2, -3, 3.5, 6, -3, 3.5, '#4c88b8', true);
    drawStrut(6, -3, 0, 6, -3, 3.5, '#36648a', true);
    plotIso(5, -3, 4.5, '#c4463b'); // red valve wheel
    roofAnchorU = -4;
    roofAnchorV = -2;
    roofAnchorZ = 13.5;
  } else if (assetKey === 'env_motel_strip') {
    // Asphalt/gravel roadside parking apron with faded yellow stall dashes
    drawApron(-14, 14, -14, 14, (u, vc, _px, _py, hval) => {
      if (vc > 5 && u > -10 && u < 8 && Math.floor(u + 12) % 4 === 0 && vc < 11) return '#8f7d47';
      return (hval & 7) === 0 ? '#272629' : '#1f1e21';
    });
    drawContactShadow(-13, 11, -11, 5, 155);

    // Main Motel Strip Wing (stepped L-wing + office corner)
    drawPrism(-12, 10, -10, 2, 0, 9.5, {
      top: '#473e39',
      topAlt: '#38312d',
      left: '#856b5a',
      leftAlt: '#70594b',
      right: '#59473b',
      rightAlt: '#4a3a30',
      trim: '#b8835a',
      trimShade: '#694a33',
      foundation: '#3d3734',
    }, { horizontalRibs: true, rustChance: 25, eaveShadowZ: 1.8 });

    // Overhanging breezeway canopy along front walkway + office bump
    drawPrism(-12, 10, 2, 4.2, 7.8, 9.5, {
      top: '#524640',
      left: '#96765d',
      right: '#634d3d',
      trim: '#d49a6a',
      trimShade: '#7a573b',
    });
    drawPrism(-12, -5, 2, 6, 0, 10.5, {
      top: '#4f433d',
      left: '#8f7361',
      right: '#5e4b3f',
      trim: '#d49a6a',
      trimShade: '#7a573b',
    }, { eaveShadowZ: 1.0 });

    // Repeating room doors, window AC units, and warm glowing motel windows
    const rooms = [-3, 1, 5, 8.5];
    for (let ri = 0; ri < rooms.length; ri++) {
      const ru = rooms[ri];
      const isLitRoom = isLitTime && ((ri + v) % 3 !== 1);
      // Room door
      if (isNear) {
        plotIso(ru - 1, 2.2, 1.5, '#30241d');
        plotIso(ru - 1, 2.2, 3.0, '#30241d');
        plotIso(ru - 1, 2.2, 4.5, '#30241d');
      }
      // Curtain window + AC box beneath
      const winCol = isLitRoom ? '#f2ba5e' : blackout ? '#12141a' : '#263440';
      plotIso(ru + 0.5, 2.2, 4.5, winCol);
      plotIso(ru + 0.5, 2.2, 5.5, winCol);
      if (isNear) plotIso(ru + 0.5, 2.2, 2.5, '#6d757d'); // AC grille
      if (isLitRoom) emitIsoGlow(ru + 0.5, 2.2, 5.0, '#ffae4a', 155, 58);
      if (isLitTime) emitIsoGlow(ru - 1, 2.2, 6.2, '#ffd68a', 95, 34); // breezeway walkway bulb
    }
    // Lobby window glow
    plotIso(-8.5, 6.1, 4.5, isLitTime ? '#ffcf73' : '#293947');
    plotIso(-7.5, 6.1, 4.5, isLitTime ? '#ffcf73' : '#293947');
    if (isLitTime) emitIsoGlow(-8, 6.1, 4.5, '#ffbe5c', 165, 62);

    // Towering Neon "INN / VACANCY" Pylon Sign at roadside corner
    drawStrut(9.5, 9.5, 0, 9.5, 9.5, 21, '#525761', true);
    drawPrism(7.5, 11.5, 8.5, 10.5, 14, 21, {
      top: '#b54a3a',
      left: isLitTime ? '#e85b48' : '#a84132',
      right: '#6e281e',
      trim: isLitTime ? '#ffe094' : '#d6c8ad',
      trimShade: '#8a7f6b',
    });
    if (isNear) {
      plotIso(8.5, 10.6, 17.5, isLitTime ? '#fff0b8' : '#e6dcc8');
      plotIso(9.5, 10.6, 17.5, isLitTime ? '#fff0b8' : '#e6dcc8');
      plotIso(10.5, 10.6, 17.5, isLitTime ? '#fff0b8' : '#e6dcc8');
      // Hanging neon "VACANCY" bar
      drawPrism(8.0, 11.0, 9.0, 10.0, 11.5, 13.2, {
        top: '#4a2626',
        left: isLitTime ? '#ff7361' : '#733128',
        right: '#451c17',
      });
    }
    if (isLitTime) {
      emitIsoGlow(9.5, 10.6, 17.5, '#ff6854', 210, 92);
      emitIsoGlow(9.5, 10.2, 12.2, '#ff594a', 175, 68);
    }
    roofAnchorU = -8;
    roofAnchorV = 0;
    roofAnchorZ = 11;
  } else if (assetKey === 'env_desert_mesa') {
    // 16 distinct Red-Rock / Ochre Canyon Mesas, Hoodoo Spires & Low Sandstone Plateaus
    const mode = v & 3;
    const palIdx = (v >> 2) & 3;
    const palettes = [
      { top: '#8f583e', topAlt: '#7a4832', left: '#804c35', leftAlt: '#6b3d29', right: '#4f2c1e', rightAlt: '#402217', trim: '#ad6d4e', trimShade: '#593323' },
      { top: '#a17142', topAlt: '#8c6036', left: '#8f6237', leftAlt: '#78502b', right: '#593b1f', rightAlt: '#472f18', trim: '#bf8a54', trimShade: '#664526' },
      { top: '#945f4f', topAlt: '#7d4e40', left: '#825143', leftAlt: '#6e4235', right: '#523128', rightAlt: '#42261e', trim: '#b37564', trimShade: '#5e392f' },
      { top: '#856547', topAlt: '#73563b', left: '#73563b', leftAlt: '#614830', right: '#473422', rightAlt: '#382819', trim: '#a37e5a', trimShade: '#523d28' },
    ];
    const p = palettes[palIdx];
    const offU = (v & 1) === 0 ? -1.5 : 1.5;
    const offV = (v & 2) === 0 ? -1.0 : 1.0;

    if (mode === 2) {
      // Slender eroded hoodoo spire + sandstone talus rocks
      drawContactShadow(-8, 9, -8, 8, 135);
      drawPrism(-8, 8, -7, 7, 0, 4.5, p, { horizontalRibs: true, eaveShadowZ: 0.7 });
      drawPrism(-4 + offU, 4 + offU, -4 + offV, 4 + offV, 4.5, 14.5, p, { horizontalRibs: true, eaveShadowZ: 0.8 });
      drawPrism(-2.2 + offU, 2.2 + offU, -2.2 + offV, 2.2 + offV, 14.5, 22.0, p, { horizontalRibs: true });
      drawPrism(6, 10, 4, 8, 0, 2.8, p);
      roofAnchorU = offU;
      roofAnchorV = offV;
      roofAnchorZ = 22.5;
    } else if (mode === 3) {
      // Wide low eroded sandstone plateau + desert scrub
      drawContactShadow(-12, 12, -11, 11, 130);
      drawPrism(-12, 12, -10, 10, 0, 5.0, p, { horizontalRibs: true, eaveShadowZ: 0.6 });
      drawPrism(-8 + offU, 7 + offU, -6 + offV, 6 + offV, 5.0, 10.0, p, { horizontalRibs: true });
      plotIso(-9, 7, 1.8, '#5f7044');
      plotIso(8, -6, 1.8, '#6e824f');
      roofAnchorU = offU;
      roofAnchorV = offV;
      roofAnchorZ = 10.5;
    } else {
      // Towering stepped mesa (tallest on mode === 0)
      const capTop = mode === 0 ? 21.5 : 17.5;
      drawContactShadow(-12, 12, -12, 12, 140);
      drawPrism(-12, 12, -11, 11, 0, 6.0, p, { horizontalRibs: true, eaveShadowZ: 0.7 });
      drawPrism(-8 + offU, 7 + offU, -7, 7, 6.0, 13.5, p, { horizontalRibs: true, eaveShadowZ: 0.8 });
      drawPrism(-4 + offU, 3 + offU, -3.5 + offV * 0.5, 3.5 + offV * 0.5, 13.5, capTop, p, { horizontalRibs: true });
      roofAnchorU = offU;
      roofAnchorV = offV * 0.5;
      roofAnchorZ = capTop + 0.5;
    }
  } else if (assetKey === 'env_desert_cactus') {
    // 16 Arid Flora Variants: towering 3-arm saguaros, Joshua trees, prickly-pear & barrel cactus clusters
    const mode = v & 3;
    const cu = (v & 1) === 0 ? -3 : 3;
    const cv = (v & 2) === 0 ? 2 : -2;
    if (mode === 2) {
      // Squat barrel cactus & prickly-pear cluster + sandstone slab
      drawContactShadow(-7, 7, -6, 6, 110);
      drawIsoCylinder(-4, 2, 2.2, 0, 4.2, (t) => (t < 0.45 ? '#5b8247' : '#3a572c'), 'dome', '#75a35d', '#314a25', 1.2);
      drawIsoCylinder(3, -3, 1.7, 0, 3.0, (t) => (t < 0.45 ? '#648f4e' : '#405e30'), 'dome', '#8cb86c', '#354f28', 0.9);
      plotIso(-4, 2, 5.6, '#e6b84c'); // barrel bloom
      drawPrism(2, 8, 3, 8, 0, 2.4, { top: '#785f46', left: '#634d38', right: '#3e2f22' });
      plotIso(0, -5, 1.5, '#596942');
      roofAnchorZ = 6;
    } else if (mode === 3) {
      // Branching Yucca / Joshua tree + dry deadwood
      drawContactShadow(cu - 3, cu + 4, cv - 3, cv + 3, 115);
      drawStrut(cu, cv, 0, cu, cv, 7.5, '#66513a', true);
      drawStrut(cu, cv, 7, cu - 3, cv + 1, 11, '#66513a');
      drawStrut(cu, cv, 6.5, cu + 3, cv - 1, 10.5, '#52402d');
      paintDiscSpiky: {
        const heads: Array<[number, number, number]> = [[cu, cv, 9.5], [cu - 3, cv + 1, 12], [cu + 3, cv - 1, 11.5]];
        for (const [hu, hv, hz] of heads) {
          for (let du = -1.5; du <= 1.5; du += 0.5) {
            for (let dv = -1.5; dv <= 1.5; dv += 0.5) {
              if (Math.abs(du) + Math.abs(dv) <= 2.0) {
                plotIso(hu + du, hv + dv, hz + (1.5 - Math.abs(du)) * 0.8, du < 0 ? '#688749' : '#445c2f');
              }
            }
          }
        }
        break paintDiscSpiky;
      }
      drawStrut(-cu - 2, -cv, 0, -cu + 3, -cv + 1, 1.5, '#8c7d68'); // bleached deadwood
      roofAnchorZ = 13;
    } else {
      // Tall multi-arm saguaro (mode 0 very tall, mode 1 twin saguaros)
      const hMain = mode === 0 ? 18 : 14.5;
      drawContactShadow(cu - 2.5, cu + 3.5, cv - 2.5, cv + 2.5, 115);
      drawStrut(cu, cv, 0, cu, cv, hMain, '#4e7041', true);
      drawStrut(cu - 3, cv, 6.5, cu, cv, 6.5, '#587d4a');
      drawStrut(cu - 3, cv, 6.5, cu - 3, cv, hMain - 3.5, '#587d4a', true);
      drawStrut(cu, cv, 8.5, cu + 3, cv, 8.5, '#39542f');
      drawStrut(cu + 3, cv, 8.5, cu + 3, cv, hMain - 2, '#4e7041', true);
      if (mode === 0) {
        drawStrut(cu - 2, cv + 1, 11, cu, cv, 11, '#4b6e3e');
      }
      const ru = -cu;
      const rv = -cv;
      if (mode === 1) {
        drawStrut(ru, rv, 0, ru, rv, 9.5, '#46663a', true);
        drawStrut(ru + 2, rv, 5, ru, rv, 5, '#587d4a');
        drawStrut(ru + 2, rv, 5, ru + 2, rv, 8.5, '#587d4a');
      } else {
        drawPrism(ru - 3.5, ru + 3.5, rv - 3, rv + 3, 0, 3.6, { top: '#785f46', left: '#634d38', right: '#3e2f22' });
      }
      plotIso(0, 5, 1.5, '#596942');
      plotIso(0.5, 5, 2.5, '#6d8050');
      roofAnchorZ = hMain;
    }
  } else if (assetKey === 'env_desert_outpost') {
    drawApron(-13, 13, -13, 13, (_u, _vc, _px, _py, hval) => ((hval & 7) === 0 ? '#3d3325' : '#30281d'));
    drawContactShadow(-12, 11, -10, 8, 145);
    // Sun-bleached trading shack
    drawPrism(-11, 1, -9, 4, 0, 9.5, {
      top: '#756049',
      left: '#8a7257',
      leftAlt: '#78624a',
      right: '#544433',
      rightAlt: '#47392b',
      trim: '#a88c6c',
      trimShade: '#665440',
      foundation: '#453b30',
    }, { eaveShadowZ: 1.0 });
    // Storefront window + glowing desert lantern/neon
    plotIso(-6, 4.1, 4.5, isLitTime ? '#ffca6b' : '#2c3942');
    plotIso(-4, 4.1, 4.5, isLitTime ? '#ffca6b' : '#2c3942');
    if (isLitTime) emitIsoGlow(-5, 4.1, 4.5, '#ffba52', 165, 58);

    // Corrugated steel fuel canopy & twin retro red pumps
    drawStrut(3, 6, 0, 3, 6, 8, '#544e47', true);
    drawStrut(10, -2, 0, 10, -2, 8, '#3c3732', true);
    drawPrism(2, 11, -5, 7, 8, 10, {
      top: '#948678',
      left: '#b55240',
      right: '#733125',
      trim: '#d9d0c1',
      trimShade: '#786f64',
    });
    // Twin fuel pumps under canopy
    drawPrism(5, 7, 0, 2, 0, 3.8, { top: '#e6dfd3', left: '#c44638', right: '#7d2a21' });
    drawPrism(7, 9, -4, -2, 0, 3.8, { top: '#e6dfd3', left: '#c44638', right: '#7d2a21' });
    if (isLitTime) emitIsoGlow(6.5, 1, 7.2, '#ffe69c', 150, 56);
    roofAnchorU = -5;
    roofAnchorV = -2;
    roofAnchorZ = 11;
  } else if (assetKey === 'env_desert_solar') {
    drawApron(-12, 12, -12, 12, (_u, _vc, _px, _py, hval) => ((hval & 7) === 0 ? '#3a3123' : '#2d261b'));
    // Twin tilted 2:1 photovoltaic racks
    for (const rv of [-5.5, 5.5]) {
      drawContactShadow(-9, 9, rv - 3, rv + 4, 130);
      drawStrut(-6, rv, 0, -6, rv, 4, '#5a6066', true);
      drawStrut(6, rv, 0, 6, rv, 4, '#43484d', true);
      // Angled panel rack tilted toward SW sun
      const step = isNear ? 0.5 : 1.0;
      for (let u = -9; u <= 9; u += step) {
        for (let dv = -3.2; dv <= 3.2; dv += step) {
          const z = 5.5 - dv * 0.55;
          const isRim = Math.abs(u) > 8.4 || Math.abs(dv) > 2.7;
          const isGrid = !isRim && (Math.abs(Math.floor(u)) % 4 === 0 || Math.abs(dv) < 0.35);
          const col = isRim ? '#9ba6b0' : isGrid ? '#6ea0d4' : ((Math.floor(u + dv) & 1) === 0 ? '#24456b' : '#2c5380');
          plotIso(u, rv + dv, z, col);
        }
      }
    }
    // Inverter box with status LED
    drawPrism(8, 11, -1, 2, 0, 3.5, { top: '#8c949e', left: '#646c75', right: '#3d424a' });
    if (isLitTime) {
      plotIso(9.5, 2.1, 2.2, '#58f29c');
      emitIsoGlow(9.5, 2.1, 2.2, '#58f29c', 145, 44);
    }
    roofAnchorZ = 9;
  } else if (assetKey === 'env_pine_woods') {
    // 16 distinct woodland densities, towering old-growth heights, clearings & palettes
    const mode = v & 3;
    const pal = (v >> 2) & 3;
    const altPal = (pal + 1) % 4;
    if (mode === 0) {
      // Dense 4-5 tree woodland with staggered saplings + tall anchor pine
      drawIsoPine(-7, -5, 5, pal, 5, 3.5, 1.0);
      drawIsoPine(5, -5, 3, altPal, 3, 3.0, 0.9);
      drawIsoPine(-4, 5, 3, pal, 3.5, 3.2, 0.95);
      drawIsoPine(6, 4, 4, altPal, 4, 3.2, 0.92);
      if (v >= 8) drawIsoPine(0, -1, 2, pal, 2, 2.6, 0.78);
      roofAnchorZ = 22;
    } else if (mode === 1) {
      // Towering old-growth spruce pair + boulder & fern cluster
      drawIsoPine(-5, -4, 6, pal, 6.5, 3.4, 1.05);
      drawIsoPine(5, 3, 5, altPal, 5.5, 3.3, 0.98);
      drawPrism(-2, 2, 5, 9, 0, 2.4, { top: '#68706e', left: '#525957', right: '#323736' });
      plotIso(-6, 5, 1.5, '#345e3e');
      plotIso(1, -6, 1.5, '#3f6e49');
      roofAnchorZ = 27;
    } else if (mode === 2) {
      // Open windfall clearing: lone pine + weathered stump + fallen mossy log + rocks
      drawIsoPine(-6, -5, 4, pal, 4, 3.4, 1.0);
      // Tree stump with pale sawn top
      drawIsoCylinder(3, 3, 1.8, 0, 2.5, (t) => (t < 0.45 ? '#593f2b' : '#362519'), 'flat', '#c79e72', '#8f6d4a', 0);
      // Fallen mossy log
      drawPrism(-6, 3, 5, 7, 0, 1.8, { top: '#43633c', left: '#593f2b', right: '#a6825b' });
      plotIso(6, -4, 1.5, '#355c3c');
      roofAnchorZ = 18;
    } else {
      // Mixed spruce + deadwood snag + sapling trio
      drawIsoPine(4, -5, 4, pal, 4.5, 3.4, 0.95);
      drawIsoPine(-2, 5, 3, altPal, 3, 3.0, 0.85);
      // Weathered bare timber snag
      drawStrut(-6, -2, 0, -6, -2, 13, '#6b6359', true);
      drawStrut(-6, -2, 8, -4, -3, 10.5, '#595249');
      drawStrut(-6, -2, 10, -8, -1, 12, '#6b6359');
      drawPrism(4, 8, 4, 8, 0, 2.0, { top: '#636b69', left: '#4c5250', right: '#2f3332' });
      roofAnchorZ = 19;
    }
  } else if (assetKey === 'env_forest_cabin') {
    drawIsoPine(-8, -7, 3, v % 3, 4, 3.4, 0.95);
    drawContactShadow(-4, 11, -4, 10, 145);
    // Log-and-timber woodland cabin
    drawPrism(-4, 10, -4, 9, 0, 8, {
      top: '#473021',
      left: '#6e4931',
      leftAlt: '#573926',
      right: '#472e1e',
      rightAlt: '#382417',
      trim: '#8c6042',
      foundation: '#45484a',
    }, { horizontalRibs: true, drawTop: false, eaveShadowZ: 1.0 });
    drawGableRoof(-4, 10, -4, 9, 8, 7.0, 'u', '#3d2c21', '#261b14', '#6e4931', '#472e1e', '#8c6042');
    // Stone chimney + warm hearth window
    drawPrism(5, 8, -3, 0, 10, 18, { top: '#78736c', left: '#69645e', right: '#403d39' });
    plotIso(2, 9.2, 4.0, isLitTime ? '#ffbe5c' : '#262d36');
    plotIso(3.5, 9.2, 4.0, isLitTime ? '#ffbe5c' : '#262d36');
    if (isLitTime) emitIsoGlow(2.8, 9.2, 4.0, '#ffb444', 165, 62);
    roofAnchorU = 3;
    roofAnchorV = 2;
    roofAnchorZ = 16;
  } else if (assetKey === 'env_logging_yard') {
    drawApron(-13, 13, -13, 13, (_u, _vc, _px, _py, hval) => ((hval & 7) === 0 ? '#3b2e21' : '#292118'));
    drawContactShadow(-11, 2, -10, 3, 145);
    // Timber saw shed
    drawPrism(-11, 1, -10, 3, 0, 8.5, {
      top: '#5e4c3b',
      left: '#6e523a',
      leftAlt: '#5c432e',
      right: '#453222',
      rightAlt: '#36271a',
      trim: '#8c6b4d',
      trimShade: '#4a3828',
    }, { verticalRibs: true, eaveShadowZ: 0.9 });
    if (isLitTime) emitIsoGlow(-5, 3.1, 6, '#ffc86b', 140, 48);

    // Stacked 2:1 cylindrical timber log bunks
    for (let tier = 0; tier < 3; tier++) {
      const z = 1.5 + tier * 2.3;
      const count = 3 - (tier > 1 ? 1 : 0);
      for (let li = 0; li < count; li++) {
        const vc = 2 + li * 3 + tier * 1.4;
        drawPrism(2, 11, vc - 1, vc + 1, z - 1, z + 1, {
          top: '#7d5636',
          left: '#6b472b',
          right: '#cfa172', // pale sawn end-grain rings!
        });
      }
    }
    roofAnchorU = -5;
    roofAnchorV = -3;
    roofAnchorZ = 10;
  } else if (assetKey === 'env_rock_outcrop') {
    // 16 Granite, Slate, & Sandstone Crags: tall spires, flat mossy shelves, boulder scree & split crags
    const mode = v & 3;
    const tint = (v >> 2) & 3;
    const rockPal =
      tint === 1
        ? { top: '#59636b', topAlt: '#485057', left: '#495259', right: '#292e33', trim: '#78848f', trimShade: '#363d42' }
        : tint === 2
          ? { top: '#807569', topAlt: '#6e6459', left: '#695f55', right: '#403932', trim: '#9e9183', trimShade: '#4f473f' }
          : { top: '#737c7a', topAlt: '#5e6664', left: '#5b6361', right: '#343837', trim: '#929e9b', trimShade: '#414746' };

    if (mode === 0) {
      // Tall jagged spire + flanking shoulder boulder
      drawContactShadow(-9, 10, -8, 9, 145);
      drawPrism(-9, 3, -7, 6, 0, 7.5, rockPal);
      drawPrism(-3, 7, -4, 4, 0, 16.5, rockPal);
      drawPrism(-1, 4, -2, 2, 16.5, 20.5, rockPal);
      drawApron(-7, -2, -5, 0, () => '#385c41');
      roofAnchorZ = 21;
    } else if (mode === 1) {
      // Low wide flat mossy shelf slab + fern cluster
      drawContactShadow(-11, 11, -9, 9, 130);
      drawPrism(-11, 10, -9, 8, 0, 4.2, rockPal);
      drawPrism(-5, 6, -5, 4, 4.2, 6.8, rockPal);
      drawApron(-9, 3, -7, 2, (_u, _vc, _px, _py, hv) => ((hv & 3) === 0 ? '#46704c' : '#35573c'));
      plotIso(-7, 7, 1.5, '#4c7a52');
      roofAnchorZ = 7;
    } else if (mode === 2) {
      // Twin split crags with mossy fern fissure
      drawContactShadow(-10, 10, -9, 9, 140);
      drawPrism(-10, -1, -8, 6, 0, 10.5, rockPal);
      drawPrism(2, 10, -6, 6, 0, 13.0, rockPal);
      plotIso(0, 1, 2.2, '#416b4b');
      plotIso(0.5, 2, 3.0, '#558760');
      roofAnchorZ = 13;
    } else {
      // Multi-boulder scree pile
      drawContactShadow(-10, 10, -8, 9, 135);
      drawPrism(-10, -2, -6, 3, 0, 6.0, rockPal);
      drawPrism(-3, 6, -8, 1, 0, 9.0, rockPal);
      drawPrism(2, 10, 1, 8, 0, 5.0, rockPal);
      drawPrism(-6, 1, 3, 9, 0, 3.8, rockPal);
      plotIso(1, -3, 9.2, '#3d6346');
      roofAnchorZ = 9.5;
    }
  } else if (assetKey === 'env_dune_grass') {
    // 16 Coastal Dune Variants: sculpted sand berms, dense/sparse sea oats, driftwood, tidepool rocks, young palms
    const mode = v & 3;
    const sandLift = mode === 1 ? 2.6 : mode === 3 ? 1.4 : 0;
    drawApron(-11, 11, -11, 11, (u, vc, _px, _py, hval) => {
      if (Math.sin((u + vc + v * 3) * 0.25) > 0.35) return '#4a4232';
      return (hval & 7) === 0 ? '#3d3629' : (v % 3 === 0 && (hval & 31) === 0) ? '#bfb3a1' : null;
    });
    if (sandLift > 0) {
      drawPrism(-7, 6, -6, 5, 0, sandLift, { top: '#59503d', left: '#4a4232', right: '#332d22' });
    }
    if (mode !== 2) {
      // Angled driftwood plank (varies orientation by v)
      if ((v & 4) === 0) {
        drawPrism(-7, 4, -1, 1, sandLift, sandLift + 2.0, { top: '#786955', left: '#635645', right: '#40372c' });
      } else {
        drawPrism(-2, 0, -6, 5, sandLift, sandLift + 1.8, { top: '#786955', left: '#635645', right: '#40372c' });
      }
    } else {
      // Coastal tidepool boulders
      drawPrism(-6, -1, -4, 1, 0, 2.8, { top: '#5f6361', left: '#4b4f4d', right: '#2f3332' });
      drawPrism(2, 6, 2, 6, 0, 2.0, { top: '#686b69', left: '#525452', right: '#343635' });
    }
    // Sea-oat tufts (density & heights vary across variants)
    const tufts: Array<[number, number, number]> =
      mode === 0
        ? [[-5, 5, 5.5], [3, -6, 6.5], [6, 4, 4.5], [-2, -4, 4], [7, -1, 5], [-8, -2, 3.8]]
        : mode === 1
          ? [[-4, 4, 5.0], [2, -3, 5.8], [5, 3, 4.2]]
          : [[-6, 6, 4.5], [4, -5, 5.5], [7, 2, 4.0], [-1, 5, 3.8]];
    for (const [gu, gv, gh] of tufts) {
      drawStrut(gu, gv, 0, gu, gv, gh, '#68784c', false);
      plotIso(gu, gv, gh + 0.5, '#b8bd86');
    }
    // Occasional wind-bent coastal shrub / sapling palm
    if (v % 5 === 0) {
      drawStrut(3, 3, 0, 5, 4, 8.5, '#69543e', true);
      for (const [fu, fv] of [[-2.5, 0], [2.5, 0], [0, -2.5], [0, 2.5]]) {
        drawStrut(5, 4, 8.5, 5 + fu, 4 + fv, 7.5, '#4b783c');
      }
      roofAnchorZ = 10;
    } else {
      roofAnchorZ = 7.5;
    }
  } else if (assetKey === 'env_beach_boardwalk') {
    drawContactShadow(-12, 12, -5, 5, 115);
    // Shaded timber pilings
    for (const [pu, pv] of [[-10, -4], [-10, 4], [0, -4], [0, 4], [10, -4], [10, 4]]) {
      drawStrut(pu, pv, 0, pu, pv, 3.5, '#3b2e21', true);
    }
    // 2:1 planked boardwalk deck
    drawPrism(-12, 12, -5, 5, 3, 4.2, {
      top: '#78634a',
      topAlt: '#5e4d39',
      left: '#5c4b37',
      right: '#382d21',
      trim: '#91785a',
      trimShade: '#4a3c2c',
    }, { verticalRibs: true });
    // Post lantern
    drawStrut(-8, 4.5, 4, -8, 4.5, 9, '#4a3b2c', false);
    if (isLitTime) {
      plotIso(-8, 4.5, 9.5, '#ffe69e');
      emitIsoGlow(-8, 4.5, 9.5, '#ffc966', 155, 58);
    }
    roofAnchorZ = 9;
  } else if (assetKey === 'env_bait_shack') {
    drawApron(-12, 12, -12, 12, (_u, _vc, _px, _py, hval) => ((hval & 7) === 0 ? '#4d4435' : '#3a3327'));
    drawContactShadow(-9, 9, -8, 9, 145);
    // Timber deck stilts
    drawPrism(-9, 8, -8, 8, 0, 2.0, { top: '#634f3a', left: '#4f3f2e', right: '#33281d' });
    // Seafoam weathered timber bait shack
    drawPrism(-7, 6, -6, 6, 2.0, 10.5, {
      top: '#47686b',
      left: '#547e82',
      leftAlt: '#466a6e',
      right: '#344f52',
      rightAlt: '#2a4042',
      trim: '#87b4b8',
      trimShade: '#476163',
    }, { horizontalRibs: true, drawTop: false, eaveShadowZ: 0.9 });
    drawGableRoof(-7, 6, -6, 6, 10.5, 5.5, 'u', '#576269', '#353d42', '#547e82', '#344f52', '#9cb2b8');
    // Ice chest & orange life ring + warm porch lantern
    drawPrism(-6, -3, 6.2, 8.2, 2.0, 4.2, { top: '#e6dfd3', left: '#b84639', right: '#782c23' });
    plotIso(2, 6.2, 5.5, isLitTime ? '#ffd078' : '#293a40');
    plotIso(4, 6.2, 7.5, isLitTime ? '#ffe6a3' : '#d68245');
    if (isLitTime) {
      emitIsoGlow(2, 6.2, 5.5, '#ffbe5c', 150, 52);
      emitIsoGlow(4, 6.2, 7.5, '#ffd478', 155, 55);
    }
    roofAnchorU = -1;
    roofAnchorV = 0;
    roofAnchorZ = 16;
  } else if (assetKey === 'env_meadow_field') {
    // 16 Meadow Variants: tall wheat/reeds, wildflowers, boundary shade trees, hay bales, stone walls vs wood fences
    const mode = v & 3;
    const tallReeds = mode === 0 || mode === 3;
    for (const [gu, gv] of [[-7, -4], [-2, 6], [5, -5], [7, 4], [0, 0], [-5, 3], [4, 2]]) {
      const gh = tallReeds ? 3.8 : 2.6;
      drawStrut(gu, gv, 0, gu, gv, gh, tallReeds ? '#6f8245' : '#536e40');
      plotIso(gu + 0.5, gv, gh - 0.5, tallReeds ? '#a6a856' : '#6c8c53');
    }
    // Wildflower accents
    if ((v & 1) === 1 || v >= 8) {
      const flowerCols = ['#deb84e', '#a987cc', '#e3decb'];
      for (const [fu, fv] of [[-3, -6], [2, 5], [-6, 1], [6, -2]]) {
        plotIso(fu, fv, 1.8, flowerCols[(Math.abs(fu + fv) + v) % flowerCols.length]);
      }
    }
    // Lone meadow boundary oak/birch on corner
    if (mode === 1) {
      drawContactShadow(-8, -2, -8, -2, 110);
      drawStrut(-5, -5, 0, -5, -5, 5.5, v >= 8 ? '#cfc9bc' : '#4d3726', true);
      drawIsoCylinder(-5, -5, 3.6, 5.0, 7.5, (t) => (t < 0.45 ? '#4c8045' : '#2a4d28'), 'dome', '#619e57', '#244222', 2.4);
      roofAnchorZ = 10;
    } else if (mode === 3 && v >= 8) {
      // Cylindrical hay bale sitting in meadow
      drawIsoCylinder(3, -3, 2.2, 0, 2.8, (t) => (t < 0.45 ? '#bfa154' : '#856d34'), 'flat', '#d9ba68', '#967c3b', 0);
      roofAnchorZ = 5;
    } else {
      roofAnchorZ = 5;
    }
    // Split-rail wood fence OR mossy low field stone wall
    if (mode === 2) {
      drawPrism(-9, 0, 6, 7.5, 0, 2.2, { top: '#6e7370', left: '#585c5a', right: '#383b3a' });
    } else if (v % 2 === 0) {
      drawStrut(-8, 6, 0, -8, 6, 4.5, '#594431');
      drawStrut(-1, 6, 0, -1, 6, 4.5, '#594431');
      drawStrut(-8, 6, 3.5, -1, 6, 3.5, '#735840');
      drawStrut(-8, 6, 2.0, -1, 6, 2.0, '#634c37');
    }
  } else if (assetKey === 'env_dirt_track') {
    // 16 Dirt Track Variants: curved/deep tire ruts, puddles, roadside rock/bush, wooden milepost/gate
    drawApron(-14, 14, -5, 5, (u, vc, _px, _py, hval) => {
      const rutWave = Math.sin((u + v * 4) * 0.22) * 0.6;
      if ((v % 3 === 1) && Math.hypot(u - 2, vc - 1) < 2.4) return '#273840'; // rainwater rut puddle
      if (Math.abs(Math.abs(vc + rutWave) - 2.2) < 1.1) return '#332a1d';
      return (hval & 7) === 0 ? '#4d412e' : '#3f3526';
    });
    if ((v & 1) === 0) {
      drawStrut(8, -6, 0, 8, -6, 5, '#594431');
      plotIso(8, -6, 4.5, '#c8963e');
    } else {
      drawPrism(-7, -3, -8, -5, 0, 2.0, { top: '#686b69', left: '#525452', right: '#333635' });
      plotIso(6, 7, 1.8, '#4e6b3d');
      plotIso(6.5, 7.5, 2.5, '#688c51');
    }
    roofAnchorZ = 5;
  } else if (assetKey === 'env_scrap_yard') {
    drawApron(-13, 13, -13, 13, (_u, _vc, _px, _py, hval) => ((hval & 7) === 0 ? '#302a24' : '#24201b'));
    drawContactShadow(-11, 1, -10, 2, 145);
    // Cinder & corrugated scrap office shed
    drawPrism(-11, 0, -10, 1, 0, 8.5, {
      top: '#524b42',
      left: '#595046',
      leftAlt: '#474038',
      right: '#38322c',
      rightAlt: '#2b2622',
      trim: '#7d7265',
      trimShade: '#423c35',
    }, { verticalRibs: true, rustChance: 10, eaveShadowZ: 0.8 });
    // Stacked crushed 2:1 car hulls in opposite quadrant
    const cars = [
      { z0: 0, z1: 3.0, top: '#8c4c3a', left: '#733b2c', right: '#4a251b' },
      { z0: 3.0, z1: 5.8, top: '#4e6c7d', left: '#3f5766', right: '#273742' },
      { z0: 5.8, z1: 8.4, top: '#947c45', left: '#786435', right: '#4d3f21' },
    ];
    for (const c of cars) {
      drawPrism(2, 11, 0, 6, c.z0, c.z1, {
        top: c.top,
        left: c.left,
        right: c.right,
      }, { rustChance: 8 });
    }
    // Tire stacks
    drawIsoCylinder(-3, 7, 2.2, 0, 4.5, (ang) => (ang < 0.5 ? '#24262b' : '#141518'), 'flat', '#2e3138', '#191b1f', 0);
    // Floodlight pole
    drawStrut(1, 2, 0, 1, 2, 12, '#4f545c');
    if (isLitTime) {
      plotIso(1, 2, 12, '#ffe8a8');
      emitIsoGlow(1, 2, 12, '#ffd478', 165, 65);
    }
    roofAnchorU = -5;
    roofAnchorV = -4;
    roofAnchorZ = 10;
  }

  // Optional player-owned emerald/gold banner OR gang turf pennant on buyable rural structures
  if (isPlayerOwned || (showTurfFlag && gangPrimary)) {
    const c1 = isPlayerOwned ? '#4fb477' : gangPrimary!;
    const c2 = isPlayerOwned ? '#d6a754' : (gangSecondary || gangPrimary!);
    const [fx, fy] = proj(roofAnchorU, roofAnchorV, roofAnchorZ);
    const mastH = isNear ? 6 : 3;
    for (let y = 0; y < mastH; y++) {
      plot(fx, fy - y, '#6e7685');
    }
    if (isNear) {
      plot(fx + 1, fy - mastH + 1, c1);
      plot(fx + 2, fy - mastH + 1, c1);
      plot(fx + 3, fy - mastH + 1, c2);
      plot(fx + 1, fy - mastH + 2, c2);
      plot(fx + 2, fy - mastH + 2, c1);
    } else {
      plot(fx + 1, fy - mastH + 1, c1);
      plot(fx + 2, fy - mastH + 1, c2);
    }
  }

  ctx.putImageData(img, 0, 0);
  if (emCtx && emImg && emCanvas) {
    emCtx.putImageData(emImg, 0, 0);
  }

  const roofTopPx = Math.max(0, minYWritten);
  const [, crownScreenY] = proj(roofAnchorU, roofAnchorV, roofAnchorZ);
  const roofCrownPx = Math.max(0, Math.min(roofTopPx + 4, crownScreenY));

  const res: BiomeStructureResult = {
    canvas,
    emissiveCanvas: emCanvas,
    baseH,
    totalH,
    roofCrownPx,
    roofTopPx,
  };
  structCache.set(cacheId, res);
  return res;
}
