/**
 * City-grade integer-pixel isometric sprite bakery for the 18x18 Prison Campus.
 * Uses the exact shading, lighting, and ImageData pixel discipline of pixelBuildingSprites.ts:
 *  - Three-plane directional palette (warm sunlit roof & SW face, cool navy-shifted SE shadow face)
 *  - Crisp 1px center spine corner highlight/shadow crease
 *  - Bayer 4x4 dithered ground-contact AO, under-cornice shadow crease, back-corner AO,
 *    and recessed roof-basin AO
 *  - Dramatic multi-tier silhouettes: clerestory monitor ridges, stair control turrets,
 *    brutalist pilaster buttresses, boiler smokestacks, rooftop water tanks & radio masts
 *  - Dual output: crisp ImageData base canvas + additive emissive glow canvas
 */

import { bayer01, mixHex, parseHexRgb, rgbToHex, shiftHexRgb } from './pixelCityFx';
import type {
  PrisonMaterialVariant,
  PrisonTile,
  PrisonYardPropKind,
} from './prisonMap';

export type PrisonTimeOfDay = 'day' | 'dusk' | 'night';

export const PRISON_TILE_W = 62;
export const PRISON_TILE_H = 32;
export const PRISON_HALF_W = PRISON_TILE_W / 2; // 31
export const PRISON_HALF_H = PRISON_TILE_H / 2; // 16

export interface PrisonBakedSprite {
  canvas: HTMLCanvasElement;
  emissiveCanvas: HTMLCanvasElement | null;
  w: number;
  h: number;
  /** Offset from sprite top-left to the ground diamond's TOP vertex (sx, sy) */
  anchorX: number;
  anchorY: number;
  beaconOffset?: { x: number; y: number };
  lightOffset?: { x: number; y: number };
}

interface PrisonMaterialPalette {
  left: string;
  leftAlt: string;
  right: string;
  rightAlt: string;
  seam: string;
  roof: string;
  roofAlt: string;
  trim: string;
  trimShade: string;
  foundation: string;
}

const RAW_MATERIAL_PALETTES: Record<PrisonMaterialVariant, PrisonMaterialPalette> = {
  concrete: {
    left: '#6e7682',
    leftAlt: '#5f6773',
    right: '#474f5c',
    rightAlt: '#3b424d',
    seam: '#252a33',
    roof: '#565d68',
    roofAlt: '#484f59',
    trim: '#969eab',
    trimShade: '#545c68',
    foundation: '#2b3038',
  },
  red_brick: {
    left: '#85493f',
    leftAlt: '#703d34',
    right: '#592e28',
    rightAlt: '#4a2621',
    seam: '#2c1714',
    roof: '#49474c',
    roofAlt: '#3b3a3f',
    trim: '#a3978c',
    trimShade: '#5e554e',
    foundation: '#2b2829',
  },
  steel_block: {
    left: '#7d7564',
    leftAlt: '#6b6455',
    right: '#544e43',
    rightAlt: '#464137',
    seam: '#292620',
    roof: '#525049',
    roofAlt: '#44423c',
    trim: '#a69d8b',
    trimShade: '#5c574d',
    foundation: '#282724',
  },
};

/** Exact directional palette transform matching pixelBuildingSprites.ts */
function buildDirectionalPalette(base: PrisonMaterialPalette): PrisonMaterialPalette {
  const roofBase = mixHex(base.left, base.trim, 0.42);
  const roofLit = shiftHexRgb(roofBase, 22, 20, 14);
  const roofAlt = shiftHexRgb(roofLit, -12, -11, -8);
  const leftLit = shiftHexRgb(base.left, 18, 15, 10);
  const leftAlt = shiftHexRgb(base.leftAlt, 14, 12, 8);
  const rightCool = shiftHexRgb(mixHex(base.right, '#121c30', 0.24), -2, 0, 8);
  const rightCoolAlt = shiftHexRgb(mixHex(base.rightAlt, '#0f1829', 0.26), -3, -1, 7);
  const trimLit = shiftHexRgb(base.trim, 28, 25, 18);
  const trimShade = shiftHexRgb(mixHex(base.trimShade, '#161f33', 0.25), -2, 0, 6);
  const seamCool = shiftHexRgb(mixHex(base.seam, '#0e1424', 0.22), -3, -2, 3);
  const foundationAo = shiftHexRgb(mixHex(base.foundation, '#0b0e16', 0.34), -4, -3, 0);
  return {
    left: leftLit,
    leftAlt,
    right: rightCool,
    rightAlt: rightCoolAlt,
    seam: seamCool,
    roof: roofLit,
    roofAlt,
    trim: trimLit,
    trimShade,
    foundation: foundationAo,
  };
}

function tintPaletteForZone(
  base: PrisonMaterialPalette,
  tile: PrisonTile
): PrisonMaterialPalette {
  const tintMap: Partial<Record<PrisonTile['kind'], [string, number]>> = {
    east_pod: ['#2e8b57', 0.26],
    iron_block: ['#3b6b94', 0.28],
    mess_commissary: ['#8a6a42', 0.22],
    infirmary: ['#c8cfd9', 0.42],
    work_block: ['#565a6e', 0.20],
    admin_gate: ['#706662', 0.22],
    solitary: ['#1c1f26', 0.56],
  };
  const entry = tintMap[tile.kind];
  if (!entry) return base;
  const [hex, amt] = entry;
  return {
    left: mixHex(base.left, hex, amt * 0.56),
    leftAlt: mixHex(base.leftAlt, hex, amt * 0.52),
    right: mixHex(base.right, hex, amt * 0.46),
    rightAlt: mixHex(base.rightAlt, hex, amt * 0.42),
    seam: base.seam,
    roof: mixHex(base.roof, hex, amt * 0.62),
    roofAlt: mixHex(base.roofAlt, hex, amt * 0.58),
    trim: mixHex(base.trim, hex, amt * 0.28),
    trimShade: mixHex(base.trimShade, hex, amt * 0.36),
    foundation: base.foundation,
  };
}

const spriteCache = new Map<string, PrisonBakedSprite>();

export function clearPrisonSpriteCache(): void {
  spriteCache.clear();
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash3(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return (h ^ (h >> 16)) >>> 0;
}

function setPx(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha = 255): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || xi >= w || yi < 0 || yi >= h) return;
  const [r, g, b] = parseHexRgb(hex);
  const idx = (yi * w + xi) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

function setEmPx(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha: number): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || xi >= w || yi < 0 || yi >= h) return;
  const [r, g, b] = parseHexRgb(hex);
  const idx = (yi * w + xi) * 4;
  data[idx] = Math.max(data[idx], r);
  data[idx + 1] = Math.max(data[idx + 1], g);
  data[idx + 2] = Math.max(data[idx + 2], b);
  data[idx + 3] = Math.max(data[idx + 3], alpha);
}

/** Paint a 2:1 isometric prism using ImageData with exact city lighting, spine seam, cornice & Bayer AO */
function paintCityIsoBlock(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  centerX: number,
  baseBotY: number,
  halfSpan: number,
  wallH: number,
  pal: PrisonMaterialPalette,
  material: PrisonMaterialVariant,
  seed: number,
  opts: {
    hasN?: boolean;
    hasE?: boolean;
    hasS?: boolean;
    hasW?: boolean;
    isPenthouse?: boolean;
    pilasters?: boolean;
    tierLedges?: boolean;
    gangStripe?: string | null;
    rustStain?: boolean;
  } = {}
): number {
  const roofCenterY = baseBotY - Math.round(halfSpan * 0.5) - wallH;

  // 1) Left (SW, warm lit) & Right (SE, cool shadow) walls
  for (let dx = -halfSpan; dx <= halfSpan; dx++) {
    const px = centerX + dx;
    if (px < 0 || px >= w) continue;
    const isLeftFace = dx < 0;
    const distFromSpine = isLeftFace ? -dx - 1 : dx;
    const rise = Math.floor(distFromSpine * 0.5);
    const yBot = baseBotY - rise;
    const yTop = yBot - wallH;

    for (let py = yTop - 1; py <= yBot; py++) {
      if (py < 0 || py >= h) continue;
      const floorY = yBot - py;
      const hval = hash3(px, py, seed + wallH * 7);
      const wallFrac = py < yTop ? 1 : floorY / Math.max(1, wallH);
      const dither = bayer01(px, py);
      let col = isLeftFace ? pal.left : pal.right;

      if (floorY <= 1) {
        col = floorY === 0 ? shiftHexRgb(pal.foundation, -10, -10, -8) : pal.foundation;
      } else if (py <= yTop && !opts.isPenthouse) {
        // Sharp under-cornice shadow crease
        col = shiftHexRgb(pal.trimShade, -16, -16, -12);
      } else if (opts.tierLedges && wallH >= 20 && floorY > 4 && floorY < wallH - 3 && floorY % 10 === 0) {
        // Horizontal concrete cell-tier stringcourse ledge
        col = isLeftFace ? pal.trim : pal.trimShade;
      } else if (opts.tierLedges && wallH >= 20 && floorY > 4 && floorY < wallH - 3 && floorY % 10 === 9) {
        // Shadow crease immediately beneath tier ledge
        col = mixHex(col, '#0d1322', 0.34);
      } else if (opts.pilasters && distFromSpine > 0 && distFromSpine < halfSpan - 1 && distFromSpine % 9 === 0) {
        // Recessed vertical brutalist concrete buttress pilasters
        col = isLeftFace ? shiftHexRgb(pal.trim, -12, -10, -6) : shiftHexRgb(pal.trimShade, -10, -10, -6);
      } else if (material === 'red_brick') {
        if (floorY % 3 === 0 || ((floorY + Math.floor(px / 2)) & 3) === 0) {
          col = isLeftFace ? pal.leftAlt : pal.rightAlt;
        }
        if ((hval & 31) === 0) col = pal.seam;
      } else if (material === 'steel_block') {
        if (wallFrac > 0.56) {
          if (distFromSpine % 2 === 0) col = isLeftFace ? pal.leftAlt : pal.rightAlt;
        } else if (floorY % 5 === 0 || (distFromSpine + (Math.floor(floorY / 5) % 2) * 4) % 8 === 0) {
          col = pal.seam;
        }
      } else {
        // Brutalist poured concrete panel seams & tie-rod holes
        if (floorY % 6 === 0) col = pal.seam;
        else if (distFromSpine % 7 === 0) col = isLeftFace ? pal.leftAlt : pal.rightAlt;
        else if (floorY % 6 === 3 && distFromSpine % 7 === 3) col = shiftHexRgb(col, -16, -15, -13);
      }

      // Subtle rust / soot streak below parapet
      if (opts.rustStain && wallFrac > 0.65 && (hash3(px, 0, seed) % 7 === 0) && dither < (wallFrac - 0.55) * 1.4) {
        col = mixHex(col, '#3d2820', 0.28);
      }

      // Gang turf painted band on outer wall faces
      if (opts.gangStripe && floorY >= 5 && floorY <= 7 && !opts.isPenthouse) {
        if ((isLeftFace && !opts.hasS) || (!isLeftFace && !opts.hasE)) {
          col = mixHex(col, opts.gangStripe, isLeftFace ? 0.64 : 0.48);
        }
      }

      // City-grade Bayer-dithered wall AO (ground contact, under-cornice, vertical lift, back corner)
      const nearBaseAo = floorY <= 5 && floorY > 1 && dither > floorY / 5.4;
      const nearTopAo = py >= yTop + 1 && py <= yTop + 3 && dither < 0.44;
      const heightFadeLow = wallH >= 14 && wallFrac < 0.36 && dither > wallFrac * 2.4;
      const heightFadeHigh = isLeftFace && wallH >= 14 && wallFrac > 0.72 && dither < (wallFrac - 0.65) * 1.5;
      const backCornerAo = !isLeftFace && distFromSpine >= halfSpan - 3 && dither < 0.64;

      if (nearBaseAo || nearTopAo || backCornerAo) {
        col = mixHex(col, '#0b1120', nearBaseAo ? 0.34 : 0.26);
      } else if (heightFadeLow) {
        col = isLeftFace ? pal.leftAlt : pal.rightAlt;
      } else if (heightFadeHigh) {
        col = shiftHexRgb(col, 10, 9, 6);
      }

      // Crisp front vertical corner highlight / shadow crease on spine
      if (distFromSpine === 0) {
        col = isLeftFace ? pal.trim : pal.seam;
      }

      setPx(data, w, h, px, py, col);
    }
  }

  // 2) Roof diamond with neighbor-joined parapets & recessed roof-basin AO
  const roofSpan = halfSpan;
  for (let ry = -Math.ceil(roofSpan * 0.5) - 1; ry <= Math.ceil(roofSpan * 0.5) + 1; ry++) {
    for (let rx = -roofSpan; rx <= roofSpan; rx++) {
      const manhattan = Math.abs(rx) + 2 * Math.abs(ry);
      if (manhattan > roofSpan) continue;
      const px = centerX + rx;
      const py = roofCenterY + ry;
      const edgeDist = roofSpan - manhattan;
      const dither = bayer01(px, py);

      // Edge classification matching screen orientation:
      // NW edge (rx < 0, ry < 0) -> !hasW, NE edge (rx > 0, ry < 0) -> !hasN
      // SW edge (rx < 0, ry > 0) -> !hasS, SE edge (rx > 0, ry > 0) -> !hasE
      const isOuterParapet =
        edgeDist <= 2 &&
        ((rx <= 0 && ry <= 0 && !opts.hasW) ||
          (rx >= 0 && ry <= 0 && !opts.hasN) ||
          (rx <= 0 && ry >= 0 && !opts.hasS) ||
          (rx >= 0 && ry >= 0 && !opts.hasE));

      let col = pal.roof;
      if (isOuterParapet || (opts.isPenthouse && edgeDist <= 1)) {
        const onLitEdge = rx <= 0 && ry <= 0 ? true : rx + ry < 0;
        col = onLitEdge ? pal.trim : pal.trimShade;
      } else {
        const hval = hash3(px, py, seed + 17);
        if ((hval & 7) === 0) col = pal.roofAlt;
        // Recessed roof basin AO inside NW sun-facing parapet wall
        const innerNw =
          ((rx < 0 && !opts.hasW) || (ry < 0 && !opts.hasN)) && edgeDist <= 5;
        const innerSe = (rx > 0 || ry > 0) && edgeDist <= 4;
        if (innerNw && (edgeDist <= 3 || dither < 0.48)) {
          col = mixHex(col, '#0e1422', edgeDist <= 3 ? 0.38 : 0.20);
        } else if (innerSe && dither < 0.28) {
          col = shiftHexRgb(col, 8, 8, 6);
        } else if (dither < 0.14 && rx + ry < 0) {
          col = shiftHexRgb(col, 8, 7, 5);
        }
      }
      setPx(data, w, h, px, py, col);
    }
  }

  return roofCenterY;
}

/** Draw filled rect into ImageData buffer */
function fillRectPx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  rw: number,
  rh: number,
  hex: string,
  alpha = 255
): void {
  for (let yy = 0; yy < rh; yy++) {
    for (let xx = 0; xx < rw; xx++) {
      setPx(data, w, h, x + xx, y + yy, hex, alpha);
    }
  }
}

/** Bake flat ground tile (road, walkway, dirt, yard concrete, court, iron pit) */
export function getPrisonGroundSprite(
  tile: PrisonTile,
  material: PrisonMaterialVariant,
  seed: number
): PrisonBakedSprite {
  const mask = tile.neighborMask ?? 0;
  const key = `g3:${tile.kind}:${material}:${tile.isDoor ? 1 : 0}:${mask}:${(tile.col * 7 + tile.row * 13 + seed) & 7}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const canvas = makeCanvas(PRISON_TILE_W, PRISON_TILE_H);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      emissiveCanvas: null,
      w: PRISON_TILE_W,
      h: PRISON_TILE_H,
      anchorX: PRISON_HALF_W,
      anchorY: 0,
    };
  }
  const img = ctx.createImageData(PRISON_TILE_W, PRISON_TILE_H);
  const data = img.data;
  const v = (tile.col * 7 + tile.row * 13 + seed) & 7;
  const courtWarmth = material === 'red_brick' ? 0.10 : material === 'steel_block' ? 0.06 : 0;

  for (let y = 0; y < PRISON_TILE_H; y++) {
    for (let x = 0; x < PRISON_TILE_W; x++) {
      const nx = x - PRISON_HALF_W + 0.5;
      const ny = y - PRISON_HALF_H + 0.5;
      const normDist = Math.abs(nx) / PRISON_HALF_W + Math.abs(ny) / PRISON_HALF_H;
      if (normDist > 1.035) continue;
      const edgeDist = Math.max(0, 1 - normDist);
      const h = hash3(x + v * 17, y + v * 31, seed);
      const dither = bayer01(x, y);

      let c = '#2d323b';
      if (tile.kind === 'perimeter_road') {
        c = h % 11 === 0 ? '#232830' : h % 7 === 0 ? '#181c22' : '#1e232b';
        if (edgeDist < 0.13) c = '#3b424d'; // concrete curb highlight
        const onNS = (mask & 5) !== 0 && (mask & 10) === 0;
        const onEW = (mask & 10) !== 0 && (mask & 5) === 0;
        if (onEW && Math.abs(ny - nx * 0.5) < 1.15 && x % 12 < 6) c = '#c99b3c';
        else if (onNS && Math.abs(ny + nx * 0.5) < 1.15 && x % 12 < 6) c = '#c99b3c';
      } else if (tile.kind === 'walkway') {
        c = tile.isDoor ? '#4d5461' : '#383e4a';
        if (material === 'steel_block') c = mixHex(c, '#544e40', 0.24);
        if (material === 'red_brick') c = mixHex(c, '#4d3e3c', 0.18);
        const jA = (x + y * 2) % 24 === 0;
        const jB = (x - y * 2 + 120) % 24 === 0;
        if (jA || jB) c = shiftHexRgb(c, -12, -12, -10);
        else if (h % 8 === 0) {
          c = shiftHexRgb(c, dither > 0.5 ? 7 : -7, dither > 0.5 ? 7 : -7, dither > 0.5 ? 6 : -5);
        }
        if (tile.isDoor && edgeDist > 0.52) c = shiftHexRgb(c, 16, 13, 8);
        if (edgeDist < 0.08 && !tile.isDoor) c = shiftHexRgb(c, -8, -8, -6);
      } else if (tile.kind === 'turf_dirt') {
        c = (tile.col + tile.row) % 2 === 0 ? '#363029' : '#302a24';
        if (h % 13 === 0) c = '#4a4036';
        else if (h % 19 === 0) c = '#39452c';
        else if (h % 8 === 0) c = '#241f1a';
        if (edgeDist < 0.12) c = shiftHexRgb(c, -8, -7, -6);
      } else if (tile.kind === 'yard_concrete') {
        c = mixHex('#3f4552', '#9c3b3b', 0.12 + courtWarmth * 0.4);
        if ((x + y * 2) % 22 === 0) c = shiftHexRgb(c, -10, -10, -9);
        else if (h % 9 === 0) c = shiftHexRgb(c, 6, 5, 5);
        else if (h % 13 === 0) c = shiftHexRgb(c, -6, -6, -5);
      } else if (tile.kind === 'yard_court') {
        c = mixHex('#2e4742', '#5c413c', courtWarmth);
        const lineN = (mask & 1) === 0 && Math.abs((nx + 2 * ny) - (-PRISON_HALF_W + 4)) < 1.5;
        const lineS = (mask & 4) === 0 && Math.abs((nx + 2 * ny) - (PRISON_HALF_W - 4)) < 1.5;
        const lineW = (mask & 8) === 0 && Math.abs((nx - 2 * ny) - (-PRISON_HALF_W + 4)) < 1.5;
        const lineE = (mask & 2) === 0 && Math.abs((nx - 2 * ny) - (PRISON_HALF_W - 4)) < 1.5;
        if (lineN || lineS || lineW || lineE) c = '#e5e0d0';
        else if (edgeDist > 0.62 && edgeDist < 0.72 && (tile.col + tile.row) % 2 === 0) {
          c = mixHex(c, '#ded9c8', 0.48);
        } else if (h % 14 === 0) c = shiftHexRgb(c, -5, -5, -4);
      } else if (tile.kind === 'iron_pit') {
        c = '#262a33';
        if ((x % 8 === 0 && y % 2 === 0) || (y % 6 === 0 && x % 2 === 0)) c = '#191c22';
        else if (edgeDist < 0.14) c = mixHex(c, '#b83e3e', 0.38);
        else if (h % 12 === 0) c = '#353a45';
      }

      setPx(data, PRISON_TILE_W, PRISON_TILE_H, x, y, c);
    }
  }
  ctx.putImageData(img, 0, 0);

  const result: PrisonBakedSprite = {
    canvas,
    emissiveCanvas: null,
    w: PRISON_TILE_W,
    h: PRISON_TILE_H,
    anchorX: PRISON_HALF_W,
    anchorY: 0,
  };
  spriteCache.set(key, result);
  return result;
}

/** Bake multi-tier extruded prison building wing with city-grade directional lighting, AO & roof features */
export function getPrisonWingSprite(
  tile: PrisonTile,
  material: PrisonMaterialVariant,
  timeOfDay: PrisonTimeOfDay,
  seed: number,
  isDimmedBySolitary: boolean
): PrisonBakedSprite {
  const mask = tile.neighborMask ?? 0;
  const role = tile.tierRole ?? 'wing';
  const variantHash = hash3(tile.col, tile.row, seed) & 7;
  const key = `w3:${tile.kind}:${role}:${material}:${timeOfDay}:${mask}:${variantHash}:${tile.height}:${isDimmedBySolitary ? 1 : 0}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const h = Math.max(14, Math.round(tile.height));
  const extraTop = role === 'smokestack' || role === 'core' ? 32 : 20;
  const canvasH = h + PRISON_TILE_H + extraTop;
  const baseBotY = extraTop + h + PRISON_TILE_H - 1;
  const baseTopY = extraTop + h;

  const canvas = makeCanvas(PRISON_TILE_W, canvasH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      emissiveCanvas: null,
      w: PRISON_TILE_W,
      h: canvasH,
      anchorX: PRISON_HALF_W,
      anchorY: baseTopY,
    };
  }
  const img = ctx.createImageData(PRISON_TILE_W, canvasH);
  const data = img.data;

  const emCanvas = makeCanvas(PRISON_TILE_W, canvasH);
  const emCtx = emCanvas.getContext('2d');
  const emImg = emCtx ? emCtx.createImageData(PRISON_TILE_W, canvasH) : null;
  const emData = emImg ? emImg.data : new Uint8ClampedArray(PRISON_TILE_W * canvasH * 4);
  let hasEmissive = false;

  const litBase = tintPaletteForZone(buildDirectionalPalette(RAW_MATERIAL_PALETTES[material]), tile);
  const dim = isDimmedBySolitary ? 0.54 : 1;
  const sc = (hex: string): string => {
    const [r, g, b] = parseHexRgb(hex);
    return rgbToHex(r * dim, g * dim, b * dim);
  };
  const pal: PrisonMaterialPalette = {
    left: sc(litBase.left),
    leftAlt: sc(litBase.leftAlt),
    right: sc(litBase.right),
    rightAlt: sc(litBase.rightAlt),
    seam: sc(litBase.seam),
    roof: sc(litBase.roof),
    roofAlt: sc(litBase.roofAlt),
    trim: sc(litBase.trim),
    trimShade: sc(litBase.trimShade),
    foundation: sc(litBase.foundation),
  };

  const hasN = (mask & 1) !== 0;
  const hasE = (mask & 2) !== 0;
  const hasS = (mask & 4) !== 0;
  const hasW = (mask & 8) !== 0;
  const gangStripe =
    tile.gangId === 'east_pod'
      ? '#2e8b57'
      : tile.gangId === 'iron_block'
        ? '#4a7ba7'
        : tile.gangId === 'south_yard'
          ? '#b23a3a'
          : null;

  const isCellhouse = tile.kind === 'pod_b' || tile.kind === 'east_pod' || tile.kind === 'iron_block';
  const roofCenterY = paintCityIsoBlock(
    data,
    PRISON_TILE_W,
    canvasH,
    PRISON_HALF_W,
    baseBotY,
    PRISON_HALF_W - 1,
    h,
    pal,
    material,
    seed + tile.col * 13 + tile.row * 7,
    {
      hasN,
      hasE,
      hasS,
      hasW,
      pilasters: isCellhouse || tile.kind === 'admin_gate' || tile.kind === 'solitary',
      tierLedges: isCellhouse,
      gangStripe,
      rustStain: true,
    }
  );

  // Stacked barred cell windows + warm/cool emissive glow at dusk/night
  const drawBarredWindow = (
    cx: number,
    wy: number,
    winW: number,
    winH: number,
    lit: boolean,
    warm: boolean,
    sideSkew: number
  ) => {
    for (let dx = 0; dx < winW; dx++) {
      const sy = wy + Math.round((dx * sideSkew) / 2);
      // Deep recess frame + concrete sill underneath
      setPx(data, PRISON_TILE_W, canvasH, cx + dx, sy - 1, '#10141c');
      setPx(data, PRISON_TILE_W, canvasH, cx + dx, sy + winH, sideSkew > 0 ? pal.trim : pal.trimShade);
      for (let yy = 0; yy < winH; yy++) {
        if (lit && dx % 2 === 0) {
          const glowCol = warm ? '#ffd178' : '#8ed6ff';
          setPx(data, PRISON_TILE_W, canvasH, cx + dx, sy + yy, glowCol);
          setEmPx(
            emData,
            PRISON_TILE_W,
            canvasH,
            cx + dx,
            sy + yy,
            warm ? '#ffca68' : '#7acdff',
            timeOfDay === 'night' ? 235 : 165
          );
          hasEmissive = true;
        } else if (dx % 2 === 1) {
          setPx(data, PRISON_TILE_W, canvasH, cx + dx, sy + yy, '#262d38'); // jail bar
        } else {
          setPx(data, PRISON_TILE_W, canvasH, cx + dx, sy + yy, '#151c26');
        }
      }
    }
  };

  if (tile.hasWindowRow && h >= 18) {
    const canLit = timeOfDay !== 'day' && !isDimmedBySolitary;
    const rows =
      h >= 34
        ? [7, 17, 27]
        : h >= 24
          ? [7, 17]
          : [Math.round(h * 0.42)];

    for (let ri = 0; ri < rows.length; ri++) {
      const rowOff = rows[ri];
      if (!hasS) {
        for (let wi = 0; wi < 3; wi++) {
          const wx = 5 + wi * 8;
          const wy = baseBotY - Math.round((PRISON_HALF_W - 1 - wx) * 0.5) - rowOff - 4;
          const lit = canLit && hash3(tile.col + wi, tile.row + ri, seed) % 3 !== 0;
          const warm = hash3(tile.col, wi + ri, seed + 5) % 4 !== 0;
          drawBarredWindow(wx, wy, 5, 4, lit, warm, 1);
        }
      }
      if (!hasE) {
        for (let wi = 0; wi < 3; wi++) {
          const wx = PRISON_HALF_W + 4 + wi * 8;
          const dist = wx - PRISON_HALF_W;
          const wy = baseBotY - Math.round(dist * 0.5) - rowOff - 4;
          const lit = canLit && hash3(tile.col + wi + 9, tile.row + ri, seed) % 3 === 0;
          const warm = hash3(tile.col + 3, wi, seed + 11) % 3 !== 0;
          drawBarredWindow(wx, wy, 5, 4, lit, warm, -1);
        }
      }
    }
  }

  // Distinct prison architectural crowns & rooftop tiers
  const rcx = PRISON_HALF_W;
  const rcy = roofCenterY;

  if (tile.kind === 'solitary') {
    // Low brutalist blast bunker hatch + heavy corner ribs + glowing orange warning slit
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 8, rcy - 4, 16, 8, '#171a21');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 7, rcy - 3, 14, 6, '#39404d');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 5, rcy - 2, 2, 2, '#697385');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 3, rcy - 2, 2, 2, '#697385');
    const slitCol = timeOfDay === 'day' ? '#c9682e' : '#ff8c38';
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 3, rcy + 4, 6, 2, slitCol);
    fillRectPx(emData, PRISON_TILE_W, canvasH, rcx - 4, rcy + 3, 8, 4, '#ff8a36', timeOfDay === 'day' ? 70 : 240);
    hasEmissive = true;
  } else if (role === 'stair_tower') {
    // Raised prison control / stairwell penthouse turret with base AO & lookout slit!
    const phTopY = paintCityIsoBlock(
      data,
      PRISON_TILE_W,
      canvasH,
      rcx,
      rcy + 5,
      12,
      11,
      pal,
      material,
      seed + 99,
      { isPenthouse: true }
    );
    // Amber lookout slit
    const lit = timeOfDay !== 'day' && !isDimmedBySolitary;
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 7, phTopY + 5, 5, 3, lit ? '#ffd275' : '#18212e');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 2, phTopY + 5, 5, 3, lit ? '#d9a44a' : '#121822');
    if (lit) {
      fillRectPx(emData, PRISON_TILE_W, canvasH, rcx - 7, phTopY + 5, 5, 3, '#ffcb6b', 225);
      fillRectPx(emData, PRISON_TILE_W, canvasH, rcx + 2, phTopY + 5, 5, 3, '#ffba52', 195);
      hasEmissive = true;
    }
  } else if (role === 'monitor') {
    // Classic penitentiary clerestory monitor roof ridge with lit skylight strips
    const phTopY = paintCityIsoBlock(
      data,
      PRISON_TILE_W,
      canvasH,
      rcx,
      rcy + 6,
      14,
      7,
      pal,
      material,
      seed + 41,
      { isPenthouse: true }
    );
    const lit = timeOfDay !== 'day' && !isDimmedBySolitary;
    for (let sx = -8; sx <= 8; sx += 4) {
      if (sx === 0) continue;
      fillRectPx(data, PRISON_TILE_W, canvasH, rcx + sx - 1, phTopY + 4, 2, 2, lit ? '#ffca72' : '#4a627a');
      if (lit) {
        fillRectPx(emData, PRISON_TILE_W, canvasH, rcx + sx - 1, phTopY + 4, 2, 2, '#ffc462', 190);
        hasEmissive = true;
      }
    }
  } else if (role === 'smokestack') {
    // Tall industrial brick/steel boiler chimney stack with iron bands & soot crown
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 24, 9, 27, '#4c4643');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 24, 4, 27, '#6b625d'); // lit side
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 1, rcy - 24, 4, 27, '#34302e'); // shaded side
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 5, rcy - 25, 11, 2, '#1f1d1d'); // soot rim
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 18, 9, 1, '#252830');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 11, 9, 1, '#252830');
    // Subtle dark puff
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 2, rcy - 28, 4, 2, '#30343d', 150);
  } else if (role === 'core' && tile.kind === 'admin_gate') {
    // Formal command gatehouse cupola + radio lattice tower + blinking red aviation beacon
    const cupY = paintCityIsoBlock(
      data,
      PRISON_TILE_W,
      canvasH,
      rcx,
      rcy + 5,
      11,
      8,
      pal,
      material,
      seed + 77,
      { isPenthouse: true }
    );
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx, cupY - 18, 1, 18, '#8a94a6');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 3, cupY - 12, 7, 1, '#6c7585');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 2, cupY - 6, 5, 1, '#6c7585');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 1, cupY - 20, 3, 2, '#ff4d4d');
    fillRectPx(emData, PRISON_TILE_W, canvasH, rcx - 1, cupY - 20, 3, 2, '#ff4848', 245);
    hasEmissive = true;
  } else if (tile.kind === 'infirmary' && role === 'core') {
    // Raised medical elevator core with bright white pad & glowing red cross
    const padY = paintCityIsoBlock(
      data,
      PRISON_TILE_W,
      canvasH,
      rcx,
      rcy + 5,
      12,
      7,
      pal,
      material,
      seed + 31,
      { isPenthouse: true }
    );
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 6, padY - 3, 12, 7, '#e2e6ec');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, padY - 1, 8, 2, '#d94848');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 1, padY - 3, 2, 6, '#d94848');
    if (timeOfDay !== 'day' && !isDimmedBySolitary) {
      fillRectPx(emData, PRISON_TILE_W, canvasH, rcx - 4, padY - 1, 8, 2, '#ff5959', 220);
      fillRectPx(emData, PRISON_TILE_W, canvasH, rcx - 1, padY - 3, 2, 6, '#ff5959', 220);
      hasEmissive = true;
    }
  } else if (variantHash === 1 || variantHash === 4) {
    // Detailed rooftop HVAC chiller with side shadow & louvers
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy, 11, 5, '#191d24', 180);
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 6, rcy - 5, 11, 5, '#7e8694');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 6, rcy - 1, 5, 5, '#59616e');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 1, rcy - 1, 6, 5, '#343b46');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 3, 7, 2, '#202630');
  } else if (variantHash === 2 && !isDimmedBySolitary) {
    // Framed industrial roof skylight
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 6, rcy - 3, 12, 5, '#252a33');
    const skyGlass = timeOfDay === 'day' ? '#7ba2c4' : timeOfDay === 'dusk' ? '#c9935a' : '#4a5c78';
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 5, rcy - 2, 4, 3, skyGlass);
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 1, rcy - 2, 4, 3, skyGlass);
  } else if (variantHash === 5) {
    // Galvanized exhaust vent pipes
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 8, 3, 8, '#4e5663');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx - 4, rcy - 8, 1, 8, '#7c8696');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 2, rcy - 6, 3, 6, '#3e4552');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 2, rcy - 6, 1, 6, '#6e7888');
  }

  // Gang turf rooftop flag on outer NE corner of gang wings
  if (gangStripe && !hasN && !hasE && !isDimmedBySolitary) {
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 7, rcy - 13, 1, 13, '#252a33');
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 8, rcy - 12, 7, 4, gangStripe);
    fillRectPx(data, PRISON_TILE_W, canvasH, rcx + 8, rcy - 12, 7, 1, mixHex(gangStripe, '#ffffff', 0.35));
  }

  ctx.putImageData(img, 0, 0);
  if (hasEmissive && emCtx && emImg) emCtx.putImageData(emImg, 0, 0);

  const result: PrisonBakedSprite = {
    canvas,
    emissiveCanvas: hasEmissive && emCtx ? emCanvas : null,
    w: PRISON_TILE_W,
    h: canvasH,
    anchorX: PRISON_HALF_W,
    anchorY: baseTopY,
  };
  spriteCache.set(key, result);
  return result;
}

/** Bake sleek, seamlessly connected isometric perimeter fence (concrete curb + chain-link + Y-arms + razor coils) or orientation-aware sally port gate */
export function getPrisonWallSprite(
  tile: PrisonTile,
  material: PrisonMaterialVariant,
  timeOfDay: PrisonTimeOfDay
): PrisonBakedSprite {
  const mask = tile.neighborMask ?? 0;
  const isSally = tile.kind === 'sally_gate';
  const hasLight = !isSally && (tile.col + tile.row) % 4 === 0 && (mask === 10 || mask === 5);
  const key = `f3:${tile.kind}:${material}:${timeOfDay}:${mask}:${hasLight ? 1 : 0}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  // Generous top margin so tall razor coils & sally port gantry never clip
  const extraTop = isSally ? 34 : 30;
  const canvasH = PRISON_TILE_H + extraTop + 2;
  const baseTopY = extraTop;
  const cx = PRISON_HALF_W; // 31
  const cy = baseTopY + PRISON_HALF_H; // ground diamond center

  const canvas = makeCanvas(PRISON_TILE_W, canvasH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      emissiveCanvas: null,
      w: PRISON_TILE_W,
      h: canvasH,
      anchorX: PRISON_HALF_W,
      anchorY: baseTopY,
    };
  }
  const img = ctx.createImageData(PRISON_TILE_W, canvasH);
  const data = img.data;

  const emCanvas = makeCanvas(PRISON_TILE_W, canvasH);
  const emCtx = emCanvas.getContext('2d');
  const emImg = emCtx ? emCtx.createImageData(PRISON_TILE_W, canvasH) : null;
  const emData = emImg ? emImg.data : new Uint8ClampedArray(PRISON_TILE_W * canvasH * 4);
  let hasEmissive = false;

  const pal = buildDirectionalPalette(RAW_MATERIAL_PALETTES[material]);

  // Exact tile-edge midpoints so adjacent wall tiles connect pixel-perfectly with zero gaps:
  //   W edge midpoint: (cx - 15, cy - 8) = (16, cy - 8)
  //   E edge midpoint: (cx + 16, cy + 8) = (47, cy + 8)
  //   N edge midpoint: (cx + 16, cy - 8) = (47, cy - 8)
  //   S edge midpoint: (cx - 15, cy + 8) = (16, cy + 8)
  const ptW: [number, number] = [cx - 15, cy - 8];
  const ptE: [number, number] = [cx + 16, cy + 8];
  const ptN: [number, number] = [cx + 16, cy - 8];
  const ptS: [number, number] = [cx - 15, cy + 8];
  const ptC: [number, number] = [cx, cy];

  const isAlongEW = (mask & 10) !== 0 && (mask & 5) === 0;
  const isAlongNS = (mask & 5) !== 0 && (mask & 10) === 0;

  // Draw a sleek 3D isometric security wall + chain-link + Y-outrigger + razor-wire span between two points
  const drawFenceSegment = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    axis: 'EW' | 'NS',
    isFirstHalf: boolean
  ) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (steps === 0) return;

    // Facing plane lighting:
    //   EW fence shows warm sunlit SW face (down-right axis)
    //   NS fence shows cool navy-shifted SE shadow face (down-left axis)
    const wallMain = axis === 'EW' ? pal.left : pal.right;
    const wallAlt = axis === 'EW' ? pal.leftAlt : pal.rightAlt;
    const wallDeep = axis === 'EW' ? pal.right : shiftHexRgb(pal.rightAlt, -10, -10, -6);
    const curbCap = mixHex(pal.trim, axis === 'EW' ? '#ffffff' : '#9fb0cc', axis === 'EW' ? 0.2 : 0.08);
    const postLit = axis === 'EW' ? '#c2cbd8' : '#8b96a8';
    const postMid = axis === 'EW' ? '#6d7787' : '#4a5363';
    const postDark = '#1c222b';
    const wireMain = axis === 'EW' ? '#b8c3d4' : '#8591a3';
    const wireDark = axis === 'EW' ? '#5e6878' : '#3d4554';

    const curbH = 7;
    const fenceH = 15;

    // 1) Gravel apron & Bayer-dithered contact AO on both sides of the curb
    for (let s = 0; s <= steps; s++) {
      const px = Math.round(x0 + ((x1 - x0) * s) / steps);
      const py = Math.round(y0 + ((y1 - y0) * s) / steps);
      for (let off = -4; off <= 4; off++) {
        const ay = py + off;
        const dist = Math.abs(off);
        if (dist === 0 || dist === 1) {
          setPx(data, PRISON_TILE_W, canvasH, px, ay, '#111419', 190);
        } else if (dist === 2) {
          setPx(data, PRISON_TILE_W, canvasH, px, ay, '#14171d', bayer01(px, ay) < 0.72 ? 120 : 60);
        } else if (bayer01(px, ay) < 0.45) {
          setPx(data, PRISON_TILE_W, canvasH, px, ay, '#1b1d22', 65);
        }
      }
    }

    // 2) Sloped concrete Jersey curb plinth (narrow 3px top depth, clean 7px height)
    for (let s = 0; s <= steps; s++) {
      const px = Math.round(x0 + ((x1 - x0) * s) / steps);
      const py = Math.round(y0 + ((y1 - y0) * s) / steps);
      const isJoint = s % 8 === 0;
      const isRust = (s + tile.col * 3 + tile.row * 5) % 13 === 0;

      // Top angled concrete cap (2px thick in screen Y)
      setPx(data, PRISON_TILE_W, canvasH, px, py - curbH - 1, isJoint ? wallDeep : curbCap);
      setPx(data, PRISON_TILE_W, canvasH, px, py - curbH, mixHex(curbCap, wallMain, 0.35));

      // Vertical face with subtle grime/AO near base and expansion joints
      for (let hh = 1; hh <= curbH; hh++) {
        const fy = py - curbH + hh;
        let col = isJoint ? wallDeep : hh % 2 === 0 ? wallMain : wallAlt;
        if (hh === 1) {
          // Under-cap crisp shadow lip
          col = mixHex(col, '#0e131c', 0.34);
        } else if (hh === curbH) {
          // Ground contact AO band
          col = mixHex(col, '#0d1016', 0.56);
        } else if (hh === curbH - 1 && bayer01(px, fy) < 0.55) {
          col = mixHex(col, '#151921', 0.32);
        }
        if (isRust && hh >= 2 && hh <= curbH - 2) {
          col = mixHex(col, '#6c4936', 0.42);
        }
        setPx(data, PRISON_TILE_W, canvasH, px, fy, col);
      }

      // Back top ridge bevel for subtle 3D volume
      setPx(data, PRISON_TILE_W, canvasH, px, py - curbH - 2, mixHex(wallDeep, '#0f141d', 0.35));
    }

    // 3) Translucent diamond chain-link wire mesh + 3 horizontal tension rails
    for (let s = 1; s < steps; s++) {
      const px = Math.round(x0 + ((x1 - x0) * s) / steps);
      const py = Math.round(y0 + ((y1 - y0) * s) / steps);
      const meshBot = py - curbH - 1;

      for (let hh = 1; hh < fenceH; hh++) {
        const my = meshBot - hh;
        const diagA = (s + hh) % 4 === 0;
        const diagB = (s - hh + 32) % 4 === 0;
        if (diagA && diagB) {
          setPx(data, PRISON_TILE_W, canvasH, px, my, wireMain, 215);
        } else if (diagA || diagB) {
          setPx(data, PRISON_TILE_W, canvasH, px, my, diagA ? wireMain : wireDark, 155);
        } else if (bayer01(px, my) < 0.14) {
          // Faint backlit mesh sheen
          setPx(data, PRISON_TILE_W, canvasH, px, my, wireDark, 68);
        }
      }

      // Horizontal rails (bottom anchor, mid transom, heavy top rail)
      setPx(data, PRISON_TILE_W, canvasH, px, meshBot - 1, postDark);
      setPx(data, PRISON_TILE_W, canvasH, px, meshBot - Math.floor(fenceH * 0.5), wireDark);
      setPx(data, PRISON_TILE_W, canvasH, px, meshBot - fenceH, postDark);
      setPx(data, PRISON_TILE_W, canvasH, px, meshBot - fenceH + 1, postLit);
      setPx(data, PRISON_TILE_W, canvasH, px, meshBot - fenceH + 2, postMid);
    }

    // 4) Galvanized steel posts + bolted curb baseplates + Y-outrigger barbed arms
    const postStops = [0, steps];
    for (const ps of postStops) {
      // Skip duplicating center post when second half renders
      if (isFirstHalf && ps === steps) continue;
      const px = Math.round(x0 + ((x1 - x0) * ps) / steps);
      const py = Math.round(y0 + ((y1 - y0) * ps) / steps);
      const postBot = py - curbH - 1;
      const postTop = postBot - fenceH - 1;

      // Dark casing + sunlit steel core
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 1, postTop, 3, fenceH + 2, postDark);
      fillRectPx(data, PRISON_TILE_W, canvasH, px, postTop, 1, fenceH + 1, postLit);
      setPx(data, PRISON_TILE_W, canvasH, px + 1, postTop + 1, postMid);
      // Bolted steel baseplate on curb
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 1, postBot, 3, 2, postDark);
      setPx(data, PRISON_TILE_W, canvasH, px, postBot, postLit);

      // Angled Y-shaped outrigger security arms (classic high-security prison silhouette!)
      setPx(data, PRISON_TILE_W, canvasH, px - 1, postTop - 1, postMid);
      setPx(data, PRISON_TILE_W, canvasH, px - 2, postTop - 2, postLit);
      setPx(data, PRISON_TILE_W, canvasH, px - 3, postTop - 3, postDark);

      setPx(data, PRISON_TILE_W, canvasH, px + 1, postTop - 1, postMid);
      setPx(data, PRISON_TILE_W, canvasH, px + 2, postTop - 2, postDark);
      setPx(data, PRISON_TILE_W, canvasH, px + 3, postTop - 3, postDark);
    }

    // 5) Continuous coiled silver concertina razor-wire loops cresting the top rail
    for (let s = 0; s <= steps; s++) {
      const px = Math.round(x0 + ((x1 - x0) * s) / steps);
      const py = Math.round(y0 + ((y1 - y0) * s) / steps);
      const crestY = py - curbH - fenceH - 2;
      const p = (s + (isFirstHalf ? 0 : 2)) % 6;

      // Shadow underside loop
      if (p === 0 || p === 3 || p === 4) {
        setPx(data, PRISON_TILE_W, canvasH, px, crestY + 1, '#262d38', 200);
      }
      // Mid helical strand
      if (p === 0 || p === 1 || p === 3 || p === 5) {
        setPx(data, PRISON_TILE_W, canvasH, px, crestY - 1, '#9aa5b8');
      }
      // Crisp specular chrome razor coil crests
      if (p === 1 || p === 2) {
        setPx(data, PRISON_TILE_W, canvasH, px, crestY - 2, p === 1 ? '#f1f5f9' : '#cbd5e1');
        setPx(data, PRISON_TILE_W, canvasH, px, crestY - 3, p === 1 ? '#64748b' : '#94a3b8');
      } else if (p === 4 || p === 5) {
        setPx(data, PRISON_TILE_W, canvasH, px, crestY - 2, '#94a3b8');
        if (p === 4) setPx(data, PRISON_TILE_W, canvasH, px, crestY - 3, '#e2e8f0');
      } else {
        setPx(data, PRISON_TILE_W, canvasH, px, crestY, '#cbd5e1');
      }
    }
  };

  if (isSally) {
    // Orientation-aware armored double-gate sally port with heavy concrete piers, barred steel door & glowing warning gantry
    const pA = isAlongNS ? ptN : ptW;
    const pB = isAlongNS ? ptS : ptE;
    const axis: 'EW' | 'NS' = isAlongNS ? 'NS' : 'EW';
    const wallMain = axis === 'EW' ? pal.left : pal.right;
    const wallAlt = axis === 'EW' ? pal.leftAlt : pal.rightAlt;
    const lit = timeOfDay !== 'day';

    const drawPier = (px: number, py: number) => {
      // Ground AO under pier
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 4, py - 1, 9, 4, '#101318', 190);
      // Solid concrete gate pier (height 24)
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 3, py - 24, 7, 25, '#191d24');
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 2, py - 23, 3, 23, wallMain);
      fillRectPx(data, PRISON_TILE_W, canvasH, px + 1, py - 23, 2, 23, wallAlt);
      // Chamfered concrete cap
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 4, py - 26, 9, 3, '#222832');
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 3, py - 26, 7, 1, pal.trim);
      // Amber beacon bollard perched on top of pier
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 1, py - 29, 3, 3, '#171b22');
      fillRectPx(data, PRISON_TILE_W, canvasH, px - 1, py - 29, 3, 2, lit ? '#ffcb57' : '#c98234');
      if (lit) {
        fillRectPx(emData, PRISON_TILE_W, canvasH, px - 2, py - 30, 5, 4, '#ffab33', 240);
        hasEmissive = true;
      }
    };

    const steps = Math.max(Math.abs(pB[0] - pA[0]), Math.abs(pB[1] - pA[1]));

    // Roadway concrete threshold strip + contact AO
    for (let s = 0; s <= steps; s++) {
      const px = Math.round(pA[0] + ((pB[0] - pA[0]) * s) / steps);
      const py = Math.round(pA[1] + ((pB[1] - pA[1]) * s) / steps);
      fillRectPx(data, PRISON_TILE_W, canvasH, px, py - 1, 1, 4, '#14171c', 180);
      setPx(data, PRISON_TILE_W, canvasH, px, py, '#383d46');
    }

    // Back gate pier
    drawPier(pA[0], pA[1]);

    // Heavy barred steel sliding gate + diagonal red/white hazard lintel beam overhead
    const gateH = 22;
    for (let s = 2; s < steps - 1; s++) {
      const px = Math.round(pA[0] + ((pB[0] - pA[0]) * s) / steps);
      const py = Math.round(pA[1] + ((pB[1] - pA[1]) * s) / steps);

      // Vertical thick prison gate bars
      if (s % 3 === 0) {
        fillRectPx(data, PRISON_TILE_W, canvasH, px, py - gateH + 4, 1, gateH - 4, '#272e3a');
        setPx(data, PRISON_TILE_W, canvasH, px, py - gateH + 5, '#687386');
      }
      // Mid cross-brace & lower steel kickplate
      setPx(data, PRISON_TILE_W, canvasH, px, py - 11, '#1d232c');
      setPx(data, PRISON_TILE_W, canvasH, px, py - 10, '#4f5868');
      fillRectPx(data, PRISON_TILE_W, canvasH, px, py - 3, 1, 3, s % 4 === 0 ? '#cc3f39' : '#323945');

      // Overhead armored gantry beam with crisp red/white security stripes
      const gy = py - gateH;
      const stripe = Math.floor(s / 3) % 2 === 0 ? '#c93c36' : '#e8e5dc';
      setPx(data, PRISON_TILE_W, canvasH, px, gy - 2, '#1a1f28');
      setPx(data, PRISON_TILE_W, canvasH, px, gy - 1, '#7c8594');
      fillRectPx(data, PRISON_TILE_W, canvasH, px, gy, 1, 3, stripe);
      setPx(data, PRISON_TILE_W, canvasH, px, gy + 3, '#171b22');

      // Subtle razor strip across top of gantry
      if (s % 2 === 0) {
        setPx(data, PRISON_TILE_W, canvasH, px, gy - 3, '#cbd5e1');
      }
    }

    // Center lockbox on the sliding gate
    fillRectPx(data, PRISON_TILE_W, canvasH, cx - 2, cy - 13, 4, 5, '#191e26');
    fillRectPx(data, PRISON_TILE_W, canvasH, cx - 1, cy - 12, 2, 3, '#eab308');

    // Front gate pier
    drawPier(pB[0], pB[1]);
  } else {
    // Draw connected fence arms based on neighbor bitmask so straight runs & inner corners join perfectly
    const hasN = (mask & 1) !== 0;
    const hasE = (mask & 2) !== 0;
    const hasS = (mask & 4) !== 0;
    const hasW = (mask & 8) !== 0;

    if (isAlongEW) {
      drawFenceSegment(ptW[0], ptW[1], ptC[0], ptC[1], 'EW', true);
      drawFenceSegment(ptC[0], ptC[1], ptE[0], ptE[1], 'EW', false);
    } else if (isAlongNS) {
      drawFenceSegment(ptN[0], ptN[1], ptC[0], ptC[1], 'NS', true);
      drawFenceSegment(ptC[0], ptC[1], ptS[0], ptS[1], 'NS', false);
    } else {
      // Back-to-front painter order so foreground arms cleanly overlap rear arms at corners
      if (hasN) drawFenceSegment(ptN[0], ptN[1], ptC[0], ptC[1], 'NS', true);
      if (hasW) drawFenceSegment(ptW[0], ptW[1], ptC[0], ptC[1], 'EW', true);
      if (hasE) drawFenceSegment(ptC[0], ptC[1], ptE[0], ptE[1], 'EW', false);
      if (hasS) drawFenceSegment(ptC[0], ptC[1], ptS[0], ptS[1], 'NS', false);
    }

    // Periodic perimeter warning strobe mounted on every 4th straight fence post
    if (hasLight) {
      const lit = timeOfDay !== 'day';
      const ly = cy - 7 - 15 - 3;
      fillRectPx(data, PRISON_TILE_W, canvasH, cx - 1, ly - 1, 3, 2, '#181c22');
      setPx(data, PRISON_TILE_W, canvasH, cx, ly, lit ? '#ffbe4d' : '#a87434');
      if (lit) {
        fillRectPx(emData, PRISON_TILE_W, canvasH, cx - 2, ly - 2, 5, 4, '#ffaa38', 200);
        hasEmissive = true;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  if (hasEmissive && emCtx && emImg) emCtx.putImageData(emImg, 0, 0);

  const result: PrisonBakedSprite = {
    canvas,
    emissiveCanvas: hasEmissive && emCtx ? emCanvas : null,
    w: PRISON_TILE_W,
    h: canvasH,
    anchorX: PRISON_HALF_W,
    anchorY: baseTopY,
  };
  spriteCache.set(key, result);
  return result;
}

/** Bake soaring 3-tier corner watchtower with concrete bunker plinth, steel truss, lit glass cab & beacon */
export function getPrisonTowerSprite(
  material: PrisonMaterialVariant,
  timeOfDay: PrisonTimeOfDay
): PrisonBakedSprite {
  const key = `t2:${material}:${timeOfDay}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const totalLift = 72;
  const canvasH = totalLift + PRISON_TILE_H;
  const baseTopY = totalLift;
  const baseBotY = baseTopY + PRISON_TILE_H - 1;

  const canvas = makeCanvas(PRISON_TILE_W, canvasH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      emissiveCanvas: null,
      w: PRISON_TILE_W,
      h: canvasH,
      anchorX: PRISON_HALF_W,
      anchorY: baseTopY,
    };
  }
  const img = ctx.createImageData(PRISON_TILE_W, canvasH);
  const data = img.data;

  const emCanvas = makeCanvas(PRISON_TILE_W, canvasH);
  const emCtx = emCanvas.getContext('2d');
  const emImg = emCtx ? emCtx.createImageData(PRISON_TILE_W, canvasH) : null;
  const emData = emImg ? emImg.data : new Uint8ClampedArray(PRISON_TILE_W * canvasH * 4);
  const pal = buildDirectionalPalette(RAW_MATERIAL_PALETTES[material]);

  // 1) Heavy concrete bunker plinth with AO & recessed steel door
  const plinthTopCenterY = paintCityIsoBlock(
    data,
    PRISON_TILE_W,
    canvasH,
    PRISON_HALF_W,
    baseBotY,
    22,
    13,
    pal,
    material,
    11,
    { pilasters: true, rustStain: true }
  );
  // Steel access hatch on SW plinth face
  fillRectPx(data, PRISON_TILE_W, canvasH, PRISON_HALF_W - 10, baseBotY - 12, 5, 8, '#1a1f28');
  fillRectPx(data, PRISON_TILE_W, canvasH, PRISON_HALF_W - 9, baseBotY - 11, 3, 6, '#39404d');

  // 2) Open X-braced steel lattice legs (2 tiers!)
  const legBot = plinthTopCenterY + 5;
  const legTop = legBot - 30;
  const cx = PRISON_HALF_W;
  for (const x of [cx - 12, cx - 2, cx + 10]) {
    fillRectPx(data, PRISON_TILE_W, canvasH, x, legTop, 3, 31, '#3c4350');
    fillRectPx(data, PRISON_TILE_W, canvasH, x, legTop, 1, 31, '#8490a3'); // sunlit rim
  }
  for (let tier = 0; tier < 2; tier++) {
    const ty = legTop + tier * 15;
    fillRectPx(data, PRISON_TILE_W, canvasH, cx - 12, ty + 13, 25, 2, '#2a303b');
    for (let i = 0; i <= 20; i++) {
      const f = i / 20;
      const ly = Math.round(ty + 1 + f * 12);
      setPx(data, PRISON_TILE_W, canvasH, Math.round(cx - 10 + f * 20), ly, '#5e6878');
      setPx(data, PRISON_TILE_W, canvasH, Math.round(cx + 10 - f * 20), ly, '#454e5e');
    }
  }

  // 3) Cantilevered concrete/steel catwalk deck
  const deckCenterY = paintCityIsoBlock(
    data,
    PRISON_TILE_W,
    canvasH,
    cx,
    legTop + 8,
    18,
    4,
    pal,
    'concrete',
    21,
    { isPenthouse: true }
  );

  // 4) Wrap-around glass observation cab (glows warm amber at dusk/night!)
  const cabLit = timeOfDay !== 'day';
  const cabTopCenterY = paintCityIsoBlock(
    data,
    PRISON_TILE_W,
    canvasH,
    cx,
    deckCenterY + 5,
    13,
    13,
    pal,
    material,
    31,
    { isPenthouse: true }
  );
  // Paint crisp wrap-around glass windows & mullions
  const gLit = cabLit ? '#ffca6b' : '#2e455c';
  const gShade = cabLit ? '#dba042' : '#1e2e40';
  for (let dx = -10; dx < 10; dx++) {
    const isLeft = dx < 0;
    const dist = isLeft ? -dx - 1 : dx;
    const rise = Math.floor(dist * 0.5);
    const wy = cabTopCenterY + 10 - rise;
    if (dist === 0 || dist === 5 || dist === 9) {
      fillRectPx(data, PRISON_TILE_W, canvasH, cx + dx, wy, 1, 7, '#1d222b');
      continue;
    }
    fillRectPx(data, PRISON_TILE_W, canvasH, cx + dx, wy, 1, 7, isLeft ? gLit : gShade);
    if (cabLit) {
      fillRectPx(
        emData,
        PRISON_TILE_W,
        canvasH,
        cx + dx,
        wy,
        1,
        7,
        isLeft ? '#ffd175' : '#ffba52',
        timeOfDay === 'night' ? 235 : 170
      );
    }
  }

  // 5) Overhanging metal roof cap, searchlight turret & red blinking beacon antenna
  fillRectPx(data, PRISON_TILE_W, canvasH, cx - 3, cabTopCenterY - 4, 7, 5, '#252a33');
  fillRectPx(data, PRISON_TILE_W, canvasH, cx - 2, cabTopCenterY - 3, 5, 3, '#e2e8f0'); // lens
  fillRectPx(data, PRISON_TILE_W, canvasH, cx, cabTopCenterY - 14, 1, 11, '#7c8696');
  fillRectPx(data, PRISON_TILE_W, canvasH, cx - 1, cabTopCenterY - 15, 3, 2, '#ff4d4d');
  fillRectPx(emData, PRISON_TILE_W, canvasH, cx - 1, cabTopCenterY - 15, 3, 2, '#ff4a4a', 250);

  ctx.putImageData(img, 0, 0);
  if (emCtx && emImg) emCtx.putImageData(emImg, 0, 0);

  const result: PrisonBakedSprite = {
    canvas,
    emissiveCanvas: emCtx ? emCanvas : null,
    w: PRISON_TILE_W,
    h: canvasH,
    anchorX: PRISON_HALF_W,
    anchorY: baseTopY,
    beaconOffset: { x: 0, y: cabTopCenterY - 14 - baseTopY },
    lightOffset: { x: 0, y: cabTopCenterY - 2 - baseTopY },
  };
  spriteCache.set(key, result);
  return result;
}

/** Paint a compact 2:1 isometric box into ImageData (warm sunlit top & left, cool navy right shadow) */
function drawSmallIsoBox(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  botY: number,
  halfLenX: number, // extent along +col/-row
  halfLenY: number, // extent along +row/+col
  boxH: number,
  topCol: string,
  leftCol: string,
  rightCol: string,
  edgeHi?: string,
  edgeSh?: string
): void {
  // Iterate iso footprint coordinates (u along +col down-right, v along +row down-left)
  const drawFacePixel = (x: number, y: number, col: string) => setPx(data, w, h, x, y, col);
  const topBotY = botY - boxH;

  // Front-left face (v = +halfLenY, u from -halfLenX..+halfLenX) -> down-right
  for (let u = -halfLenX; u <= halfLenX; u++) {
    const px = Math.round(cx + u - halfLenY);
    const pyBot = Math.round(botY + (u + halfLenY) * 0.5);
    for (let hh = 0; hh < boxH; hh++) {
      let c = leftCol;
      if (hh === 0) c = mixHex(c, '#0b101d', 0.36);
      else if (hh === boxH - 1 && edgeHi) c = edgeHi;
      drawFacePixel(px, pyBot - hh, c);
    }
  }
  // Front-right face (u = +halfLenX, v from -halfLenY..+halfLenY) -> down-left
  for (let v = -halfLenY; v <= halfLenY; v++) {
    const px = Math.round(cx + halfLenX - v);
    const pyBot = Math.round(botY + (halfLenX + v) * 0.5);
    for (let hh = 0; hh < boxH; hh++) {
      let c = rightCol;
      if (hh === 0) c = mixHex(c, '#0b101d', 0.44);
      else if (v === halfLenY && edgeSh) c = edgeSh;
      drawFacePixel(px, pyBot - hh, c);
    }
  }
  // Top face
  for (let u = -halfLenX; u <= halfLenX; u++) {
    for (let v = -halfLenY; v <= halfLenY; v++) {
      const px = Math.round(cx + u - v);
      const py = Math.round(topBotY + (u + v) * 0.5);
      let c = topCol;
      if ((u === -halfLenX || v === -halfLenY) && edgeHi) c = edgeHi;
      else if ((u === halfLenX || v === halfLenY) && edgeSh) c = edgeSh;
      else if (bayer01(px, py) > 0.72) c = shiftHexRgb(c, -8, -7, -5);
      drawFacePixel(px, py, c);
    }
  }
}

/** Draw a crisp line into ImageData using Bresenham-like sampling */
function drawLinePx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  hex: string,
  alpha = 255
): void {
  const steps = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= steps; i++) {
    setPx(
      data,
      w,
      h,
      Math.round(x0 + ((x1 - x0) * i) / steps),
      Math.round(y0 + ((y1 - y0) * i) / steps),
      hex,
      alpha
    );
  }
}

/** Draw a Bayer-dithered isometric contact shadow diamond into ImageData */
function drawPropContactAo(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  strength = 135
): void {
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      const d = Math.abs(dx) / Math.max(1, rx) + Math.abs(dy) / Math.max(1, ry);
      if (d > 1.05) continue;
      if (d > 0.68 && bayer01(cx + dx, cy + dy) > 0.52) continue;
      setPx(data, w, h, cx + dx, cy + dy, '#070a10', d < 0.55 ? strength : Math.round(strength * 0.6));
    }
  }
}

/** Bake true 3D isometric ImageData yard props: hoop, power iron rack, concrete bench, floodlight mast */
export function getPrisonPropSprite(
  kind: PrisonYardPropKind,
  facing: 'N' | 'S' | 'E' | 'W',
  timeOfDay: PrisonTimeOfDay
): PrisonBakedSprite {
  const key = `p3:${kind}:${facing}:${timeOfDay}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const w = 48;
  const h = kind === 'floodlight_mast' ? 66 : kind === 'hoop' ? 48 : 34;
  const ax = 24;
  const ay = h - 10;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      emissiveCanvas: null,
      w,
      h,
      anchorX: ax,
      anchorY: ay,
    };
  }
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const emCanvas = makeCanvas(w, h);
  const emCtx = emCanvas.getContext('2d');
  const emImg = emCtx ? emCtx.createImageData(w, h) : null;
  const emData = emImg ? emImg.data : new Uint8ClampedArray(w * h * 4);
  let hasEmissive = false;
  let lightOffset: { x: number; y: number } | undefined;

  // Isometric direction vectors for facing (+col = (+1,+0.5), +row = (-1,+0.5))
  const isoDir: Record<'N' | 'S' | 'E' | 'W', [number, number]> = {
    E: [1, 0.5],
    W: [-1, -0.5],
    S: [-1, 0.5],
    N: [1, -0.5],
  };
  const [fx, fy] = isoDir[facing];
  // Perpendicular axis along the court/bench face
  const alongEW = facing === 'N' || facing === 'S';

  if (kind === 'hoop') {
    // Ground contact AO pad
    drawPropContactAo(data, w, h, ax, ay + 1, 9, 5, 145);
    // Heavy poured-concrete anchor footing
    drawSmallIsoBox(data, w, h, ax, ay, 4, 4, 4, '#8d96a4', '#636c7a', '#394252', '#b4bcc9', '#252c38');
    // Galvanized steel stanchion pole rising straight up
    fillRectPx(data, w, h, ax - 1, ay - 30, 3, 28, '#4a5464');
    fillRectPx(data, w, h, ax - 1, ay - 30, 1, 28, '#a0abbd'); // sunlit left rim
    fillRectPx(data, w, h, ax + 1, ay - 30, 1, 28, '#28303d'); // cool shadow edge

    // Angled steel gusset arm extending along exact 2:1 isometric facing vector!
    const armEndX = Math.round(ax + fx * 8);
    const armEndY = Math.round(ay - 28 + fy * 6);
    drawLinePx(data, w, h, ax, ay - 29, armEndX, armEndY, '#9aa5b7');
    drawLinePx(data, w, h, ax, ay - 28, armEndX, armEndY + 1, '#3b4454');
    drawLinePx(data, w, h, ax, ay - 23, Math.round(ax + fx * 5), Math.round(ay - 26 + fy * 4), '#596373');

    // Backboard aligned perpendicular to facing vector
    const bx = armEndX;
    const by = armEndY - 3;
    const slope = alongEW ? 0.5 : -0.5;
    for (let s = -5; s <= 5; s++) {
      const px = bx + s;
      const topY = Math.round(by + s * slope - 5);
      for (let yy = 0; yy <= 8; yy++) {
        const isBorder = Math.abs(s) === 5 || yy === 0 || yy === 8;
        const isSquare = Math.abs(s) <= 2 && yy >= 4 && yy <= 7 && (Math.abs(s) === 2 || yy === 4 || yy === 7);
        const col = isBorder
          ? '#262d38'
          : isSquare
            ? '#cc3c3c'
            : yy === 1 || s < 0
              ? '#f1f5f9'
              : '#cbd5e1';
        setPx(data, w, h, px, topY + yy, col);
      }
    }

    // Orange torus rim projecting outward in front of backboard + pixel chain net
    const rimX = Math.round(bx + fx * 3);
    const rimY = Math.round(by + 3 + fy * 2);
    fillRectPx(data, w, h, rimX - 2, rimY, 5, 1, '#ff7324');
    setPx(data, w, h, rimX - 2, rimY + 1, '#b84214');
    setPx(data, w, h, rimX + 2, rimY + 1, '#b84214');
    setPx(data, w, h, rimX - 1, rimY + 1, '#d1d5db');
    setPx(data, w, h, rimX + 1, rimY + 1, '#d1d5db');
    setPx(data, w, h, rimX, rimY + 2, '#e2e8f0');
    setPx(data, w, h, rimX - 1, rimY + 3, '#94a3b8');
    setPx(data, w, h, rimX + 1, rimY + 3, '#94a3b8');
  } else if (kind === 'iron_rack') {
    // Ground rubber pad contact AO
    drawPropContactAo(data, w, h, ax, ay + 2, 13, 7, 155);
    // Low rubber mat rim
    drawSmallIsoBox(data, w, h, ax, ay + 1, 9, 6, 1, '#313640', '#20242c', '#151920');

    // Heavy 3D isometric vinyl weight bench oriented along facing
    const bLx = alongEW ? 3 : 6;
    const bLy = alongEW ? 6 : 3;
    drawSmallIsoBox(data, w, h, ax, ay - 1, bLx, bLy, 3, '#4c5361', '#2b303a', '#1b2029', '#70798a', '#12151c');
    // Stitched dark leather cushion top
    drawSmallIsoBox(data, w, h, ax, ay - 4, Math.max(2, bLx - 1), Math.max(2, bLy - 1), 1, '#262930', '#181b21', '#12151a', '#595f6d');

    // Twin galvanized steel power-rack uprights flanking the bench
    const perpX = alongEW ? 6 : -3;
    const perpY = alongEW ? 3 : 3;
    const p1x = ax - perpX;
    const p1y = ay - perpY;
    const p2x = ax + perpX;
    const p2y = ay + perpY;

    // Uprights + rear cross-tie
    fillRectPx(data, w, h, p1x - 1, p1y - 13, 2, 13, '#475061');
    fillRectPx(data, w, h, p1x - 1, p1y - 13, 1, 13, '#9ca6b8');
    fillRectPx(data, w, h, p2x - 1, p2y - 13, 2, 13, '#394252');
    fillRectPx(data, w, h, p2x - 1, p2y - 13, 1, 13, '#7d889b');
    drawLinePx(data, w, h, p1x, p1y - 12, p2x, p2y - 12, '#6c7688'); // top tie bar

    // Knurled silver barbell resting across J-hooks + stacked 3D cast-iron weight plates!
    const b1x = Math.round(p1x + (p1x - ax) * 0.45);
    const b1y = Math.round(p1y - 10 + (p1y - ay) * 0.45);
    const b2x = Math.round(p2x + (p2x - ax) * 0.45);
    const b2y = Math.round(p2y - 10 + (p2y - ay) * 0.45);
    drawLinePx(data, w, h, b1x, b1y, b2x, b2y, '#e2e8f0');
    drawLinePx(data, w, h, b1x, b1y + 1, b2x, b2y + 1, '#64748b');

    // Heavy beveled 45lb plates on both ends
    for (const [ex, ey] of [[b1x, b1y], [b2x, b2y]]) {
      fillRectPx(data, w, h, ex - 2, ey - 3, 4, 7, '#181c22');
      fillRectPx(data, w, h, ex - 1, ey - 4, 2, 9, '#1f242d');
      fillRectPx(data, w, h, ex - 1, ey - 3, 1, 7, '#5c6473'); // metallic rim
      fillRectPx(data, w, h, ex, ey - 2, 1, 5, '#b83c3c'); // subtle painted plate band
    }
  } else if (kind === 'bench') {
    const lX = alongEW ? 8 : 3;
    const lY = alongEW ? 3 : 8;
    // Ground contact AO diamond
    drawPropContactAo(data, w, h, ax, ay + 1, alongEW ? 12 : 9, alongEW ? 6 : 8, 130);
    // Twin recessed poured-concrete pedestals
    const offX = alongEW ? 5 : -2;
    const offY = alongEW ? 2 : 4;
    drawSmallIsoBox(data, w, h, ax - offX, ay - offY, 2, 2, 3, '#636c7a', '#48505e', '#28303d');
    drawSmallIsoBox(data, w, h, ax + offX, ay + offY, 2, 2, 3, '#636c7a', '#48505e', '#28303d');
    // Thick beveled concrete slab seat with sunlit edge & cool navy shadow face
    drawSmallIsoBox(data, w, h, ax, ay - 3, lX, lY, 2, '#9ca5b3', '#737c8c', '#3c4557', '#cfd6e0', '#232936');
  } else if (kind === 'floodlight_mast') {
    // Ground AO skirt + octagonal concrete anchor footing with steel flange
    drawPropContactAo(data, w, h, ax, ay + 1, 9, 5, 150);
    drawSmallIsoBox(data, w, h, ax, ay, 4, 4, 5, '#8c95a3', '#606978', '#343c4c', '#b7bfcc', '#222834');
    // Steel base collar bolts
    setPx(data, w, h, ax - 2, ay - 5, '#252b36');
    setPx(data, w, h, ax + 2, ay - 5, '#252b36');
    // Tapered galvanized steel mast (3-plane light/mid/shadow)
    fillRectPx(data, w, h, ax - 2, ay - 20, 4, 15, '#465061');
    fillRectPx(data, w, h, ax - 2, ay - 20, 1, 15, '#a3aec2');
    fillRectPx(data, w, h, ax + 1, ay - 20, 1, 15, '#252d3b');
    fillRectPx(data, w, h, ax - 1, ay - 46, 3, 27, '#4c5669');
    fillRectPx(data, w, h, ax - 1, ay - 46, 1, 27, '#b0bacb');
    fillRectPx(data, w, h, ax + 1, ay - 46, 1, 27, '#273040');
    // Horizontal yoke crossbar & side braces
    drawLinePx(data, w, h, ax - 8, ay - 47, ax + 8, ay - 47, '#7e8899');
    drawLinePx(data, w, h, ax - 8, ay - 46, ax + 8, ay - 46, '#262d38');
    drawLinePx(data, w, h, ax, ay - 41, ax - 6, ay - 46, '#586273');
    drawLinePx(data, w, h, ax, ay - 41, ax + 6, ay - 46, '#394252');

    // Twin 3D boxed sodium lamp heads with dark rain visors
    const lit = timeOfDay !== 'day';
    const glassCol = lit ? '#ffeaad' : '#8592a6';
    for (const lx of [ax - 9, ax + 3]) {
      fillRectPx(data, w, h, lx, ay - 46, 6, 5, '#1e242e'); // housing
      fillRectPx(data, w, h, lx, ay - 46, 6, 1, '#6f798c'); // sunlit visor hood
      fillRectPx(data, w, h, lx + 1, ay - 44, 4, 2, glassCol);
      if (lit) {
        fillRectPx(
          emData,
          w,
          h,
          lx,
          ay - 45,
          6,
          4,
          '#ffe49e',
          timeOfDay === 'night' ? 248 : 195
        );
        hasEmissive = true;
      }
    }
    lightOffset = { x: 0, y: -43 };
  }

  ctx.putImageData(img, 0, 0);
  if (hasEmissive && emCtx && emImg) emCtx.putImageData(emImg, 0, 0);

  const result: PrisonBakedSprite = {
    canvas,
    emissiveCanvas: hasEmissive && emCtx ? emCanvas : null,
    w,
    h,
    anchorX: ax,
    anchorY: ay,
    lightOffset,
  };
  spriteCache.set(key, result);
  return result;
}

