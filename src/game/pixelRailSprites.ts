/**
 * Crisp dual-LOD integer-pixel sprite bakery for the rail network & trains:
 * - Railroad ballast, timber trestle pilings, road grade crossings, sleepers & dual rails (64x32 near / 32x16 far)
 * - Raised trackside concrete station platforms with yellow tactile safety curbs
 * - Brick masonry border tunnel portal mouths & overhead arch parapets
 * - Software Z-buffered 3D pixel-art rolling stock (diesel & commuter engines, coaches, boxcars, tankers, containers, cabooses)
 */

import {
  PIXEL_BRIDGE_EXTRA_H,
  PIXEL_BRIDGE_FAR_EXTRA_H,
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  type PixelRoadLod,
} from './pixelRoadSprites';
import type { RailEdge } from './types';

export type RailTileSurface = 'ballast' | 'crossing' | 'trestle';
export type PixelCarRole =
  | 'freight_engine'
  | 'commuter_engine'
  | 'coach'
  | 'boxcar'
  | 'tanker'
  | 'container'
  | 'caboose';

const spriteCache = new Map<string, HTMLCanvasElement>();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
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

function parseHex(hex: string): [number, number, number] {
  if (!hex.startsWith('#') || hex.length < 7) return [36, 38, 46];
  const n = parseInt(hex.slice(1, 7), 16);
  if (Number.isNaN(n)) return [36, 38, 46];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  hex: string,
  alpha = 255
): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const [r, g, b] = parseHex(hex);
  const idx = (y * w + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

function setRgbPx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  alpha = 255
): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const idx = (y * w + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

function shiftHex(hex: string, delta: number): string {
  const [r, g, b] = parseHex(hex);
  const nr = clamp(Math.round(r + delta), 0, 255);
  const ng = clamp(Math.round(g + delta), 0, 255);
  const nb = clamp(Math.round(b + delta), 0, 255);
  return `#${((1 << 24) | (nr << 16) | (ng << 8) | nb).toString(16).slice(1)}`;
}

function canonicalEdgePair(a: RailEdge, b: RailEdge): string {
  const order: Record<RailEdge, number> = { n: 0, e: 1, s: 2, w: 3 };
  return order[a] <= order[b] ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Evaluates signed lateral offset `dist` (in tile units, signed left/right) and normalized
 * track progress `tAlong` in [0, 1] for any tile-local coordinate `(gc, gr)` in [0, 1]^2.
 */
function evalTrackField(pair: string, gc: number, gr: number): { dist: number; tAlong: number } {
  if (pair === 'e-w') {
    return { dist: gr - 0.5, tAlong: gc };
  }
  if (pair === 'n-s') {
    return { dist: 0.5 - gc, tAlong: gr };
  }
  // Exact quarter-circle curve centered at shared corner vertex (radius = 0.5)
  let cornerC = 1;
  let cornerR = 0;
  let a0 = Math.PI;
  if (pair === 'n-e') {
    cornerC = 1;
    cornerR = 0;
    a0 = Math.PI; // (0.5, 0) -> pi, (1, 0.5) -> pi/2
  } else if (pair === 'e-s') {
    cornerC = 1;
    cornerR = 1;
    a0 = -Math.PI / 2;
  } else if (pair === 's-w') {
    cornerC = 0;
    cornerR = 1;
    a0 = 0;
  } else {
    // n-w
    cornerC = 0;
    cornerR = 0;
    a0 = 0;
  }

  const dx = gc - cornerC;
  const dy = gr - cornerR;
  const rad = Math.hypot(dx, dy);
  const dist = rad - 0.5;
  let tAlong = 0.5;
  if (pair === 'n-e') {
    tAlong = clamp(Math.atan2(dy, -dx) / (Math.PI / 2), 0, 1);
  } else if (pair === 'e-s') {
    tAlong = clamp(Math.atan2(-dy, -dx) / (Math.PI / 2), 0, 1);
  } else if (pair === 's-w') {
    tAlong = clamp(Math.atan2(-dy, dx) / (Math.PI / 2), 0, 1);
  } else {
    // n-w
    tAlong = clamp(Math.atan2(dy, dx) / (Math.PI / 2), 0, 1);
  }
  void a0;
  return { dist, tAlong };
}

/**
 * Generates crisp integer-pixel railroad tile sprite matching pixelRoadSprites dimensions.
 * Transparent outside track footprint on crossings so underlying road pixels show through cleanly.
 */
export function getPixelRailTileSprite(opts: {
  entry: RailEdge;
  exit: RailEdge;
  surface: RailTileSurface;
  variant: number;
  lod: PixelRoadLod;
}): HTMLCanvasElement {
  const pair = canonicalEdgePair(opts.entry, opts.exit);
  const v = opts.variant & 3;
  const key = `railTile:${opts.lod}:${opts.surface}:${pair}:${v}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const isNear = opts.lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const extraH = opts.surface === 'trestle' ? (isNear ? PIXEL_BRIDGE_EXTRA_H : PIXEL_BRIDGE_FAR_EXTRA_H) : 0;
  const h = baseH + extraH;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const centerBiasX = w - 1;
  const centerBiasY = baseH - 1;
  const maxSpan = w;
  const isTrestle = opts.surface === 'trestle';
  const isCrossing = opts.surface === 'crossing';

  for (let py = 0; py < baseH; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      if (Math.abs(du) > maxSpan || Math.abs(dv) > maxSpan) continue;

      const gc = (du / maxSpan + 1) * 0.5;
      const gr = (dv / maxSpan + 1) * 0.5;
      const { dist, tAlong } = evalTrackField(pair, gc, gr);
      const absD = Math.abs(dist);
      const hv = hash2(px, py, v * 37 + pair.charCodeAt(0) * 13);

      const bedLimit = isTrestle ? 0.30 : isCrossing ? 0.25 : 0.29;
      if (absD > bedLimit) {
        // Draw small crossbuck signal post on crossing tile edge
        if (isCrossing && isNear && Math.abs(gc - 0.16) < 0.04 && Math.abs(gr - 0.20) < 0.04) {
          setPx(data, w, h, px, py, '#32363e');
        }
        continue;
      }

      // 1. Track bed (crushed cinder ballast / timber trestle / crossing plank pad)
      if (isTrestle) {
        if (absD >= 0.24) {
          // Timber side girder curb (sunlit upper-left vs darker lower-right)
          setPx(data, w, h, px, py, dist < 0 ? '#74563c' : '#3a2a1d');
        } else {
          setPx(data, w, h, px, py, hv % 5 === 0 ? '#3e2d20' : '#4b3727');
        }
      } else if (isCrossing) {
        const inCaution =
          (tAlong >= 0.06 && tAlong <= 0.14) || (tAlong >= 0.86 && tAlong <= 0.94);
        if (inCaution && absD <= 0.24) {
          setPx(data, w, h, px, py, (px + py) % 2 === 0 ? '#d8ad46' : '#8a6b24');
        } else if (absD <= 0.22) {
          setPx(data, w, h, px, py, hv % 4 === 0 ? '#272629' : '#333135');
        } else {
          setPx(data, w, h, px, py, '#1d1c20');
        }
      } else {
        // Ballast shoulder + speckled granite gravel
        if (absD >= 0.24) {
          setPx(data, w, h, px, py, dist < 0 ? '#554e48' : '#2a2623');
        } else {
          const speck = hv & 7;
          const col =
            speck === 0
              ? '#5a534c'
              : speck <= 2
                ? '#4a443e'
                : speck <= 5
                  ? '#3d3833'
                  : '#2f2b27';
          setPx(data, w, h, px, py, col);
        }
      }

      // 2. Wooden sleepers (ties) — 5 crisp crossbars per tile
      const tiePhase = (tAlong * 5) % 1;
      if (absD <= (isCrossing ? 0.18 : 0.215) && tiePhase >= 0.28 && tiePhase <= 0.64) {
        const isTieEdge = tiePhase > 0.56;
        setPx(data, w, h, px, py, isCrossing ? '#242224' : isTieEdge ? '#291c13' : '#533926');
      }

      // 3. Twin brushed steel rails
      const railDelta = Math.abs(absD - 0.115);
      if (railDelta <= 0.026) {
        const isHighlight = absD < 0.115;
        setPx(data, w, h, px, py, isHighlight ? '#c4cbd4' : '#3a404a');
      }
    }
  }

  // Timber bridge skirt & pilings below front edges for trestles over water
  if (isTrestle) {
    const midX = Math.floor(w / 2);
    const halfSpan = Math.floor(w / 2);
    for (let px = 4; px < w - 4; px++) {
      const dxMid = Math.abs(px - midX);
      const edgeY = Math.round(baseH - 1 - (halfSpan - dxMid) * 0.5);
      const gcApprox = px / w;
      const onDeckBand =
        pair === 'e-w'
          ? Math.abs(gcApprox - 0.5) < 0.45
          : pair === 'n-s'
            ? Math.abs(gcApprox - 0.5) < 0.45
            : true;
      if (!onDeckBand) continue;
      for (let dy = 1; dy <= extraH; dy++) {
        const isPiling = (px - 6) % (isNear ? 12 : 6) <= (isNear ? 1 : 0);
        if (dy <= (isNear ? 3 : 2)) {
          setPx(data, w, h, px, edgeY + dy, px < midX ? '#4c3828' : '#302319');
        } else if (isPiling) {
          setPx(data, w, h, px, edgeY + dy, '#241a12');
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(key, canvas);
  return canvas;
}

/**
 * Generates crisp integer-pixel raised concrete platform apron hugging a station/stop edge.
 */
export function getPixelPlatformSprite(opts: {
  facing: RailEdge;
  isMain: boolean;
  lod: PixelRoadLod;
}): HTMLCanvasElement {
  const key = `platform:${opts.lod}:${opts.facing}:${opts.isMain ? 1 : 0}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const isNear = opts.lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const centerBiasX = w - 1;
  const centerBiasY = h - 1;
  const maxSpan = w;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const cx2 = 2 * px - centerBiasX;
      const cy2 = 2 * py - centerBiasY;
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      if (Math.abs(du) > maxSpan || Math.abs(dv) > maxSpan) continue;

      const gc = (du / maxSpan + 1) * 0.5;
      const gr = (dv / maxSpan + 1) * 0.5;

      let inPad = false;
      let onCurb = false;
      let onRim = false;
      if (opts.facing === 's') {
        inPad = gr >= 0.58 && gc >= 0.04 && gc <= 0.96;
        onCurb = gr >= 0.91;
        onRim = gr < 0.63;
      } else if (opts.facing === 'n') {
        inPad = gr <= 0.42 && gc >= 0.04 && gc <= 0.96;
        onCurb = gr <= 0.09;
        onRim = gr > 0.37;
      } else if (opts.facing === 'e') {
        inPad = gc >= 0.58 && gr >= 0.04 && gr <= 0.96;
        onCurb = gc >= 0.91;
        onRim = gc < 0.63;
      } else {
        inPad = gc <= 0.42 && gr >= 0.04 && gr <= 0.96;
        onCurb = gc <= 0.09;
        onRim = gc > 0.37;
      }
      if (!inPad) continue;

      const hv = hash2(px, py, opts.facing.charCodeAt(0));
      if (onCurb) {
        setPx(data, w, h, px, py, opts.isMain ? '#eab848' : '#d2a246');
      } else if (onRim) {
        setPx(data, w, h, px, py, '#343740');
      } else {
        setPx(data, w, h, px, py, hv % 6 === 0 ? '#656a74' : '#767b86');
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(key, canvas);
  return canvas;
}

/**
 * Generates brick & limestone border tunnel portal sprites (drawn over track/train on buildingsCanvas).
 */
export function getPixelPortalArchSprite(opts: {
  edge: RailEdge;
  lod: PixelRoadLod;
}): { canvas: HTMLCanvasElement; baseH: number; totalH: number } {
  const key = `portal:${opts.lod}:${opts.edge}`;
  const isNear = opts.lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const topPad = isNear ? 16 : 8;
  const totalH = baseH + topPad;

  const existing = spriteCache.get(key);
  if (existing) return { canvas: existing, baseH, totalH };

  const canvas = makeCanvas(w, totalH);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, baseH, totalH };

  const img = ctx.createImageData(w, totalH);
  const data = img.data;
  const unit = isNear ? 32 : 16;
  const ax = unit;
  const ay = topPad;

  // Center & axis on border edge
  const edgePts: Record<RailEdge, { ec: number; er: number; oc: number; or: number }> = {
    n: { ec: 0.5, er: 0.0, oc: 0, or: -1 },
    e: { ec: 1.0, er: 0.5, oc: 1, or: 0 },
    s: { ec: 0.5, er: 1.0, oc: 0, or: 1 },
    w: { ec: 0.0, er: 0.5, oc: -1, or: 0 },
  };
  const { ec, er, oc, or } = edgePts[opts.edge];
  const tc = -or;
  const tr = oc;

  const zBuf = new Float32Array(w * totalH).fill(-9999);
  const solid = new Uint8Array(w * totalH);
  const zScale = isNear ? 1 : 0.5;

  const plot = (c: number, r: number, zPx: number, hex: string) => {
    const px = Math.round(ax + (c - r) * unit);
    const py = Math.round(ay + (c + r) * (unit * 0.5) - zPx * zScale);
    if (px < 0 || px >= w || py < 0 || py >= totalH) return;
    const depth = c + r + zPx / (isNear ? 32 : 16);
    const idx = py * w + px;
    if (depth >= zBuf[idx]) {
      zBuf[idx] = depth;
      solid[idx] = 1;
      setPx(data, w, hCheck(totalH), px, py, hex);
    }
  };
  function hCheck(val: number) {
    return val;
  }

  const step = isNear ? 0.015 : 0.03;
  const zStep = isNear ? 0.5 : 1.0;

  // Rasterize brick portal masonry wall with central rounded arch cutout
  for (let u = -0.36; u <= 0.36; u += step) {
    for (let v = -0.09; v <= 0.05; v += step) {
      const c = ec + tc * u + oc * v;
      const r = er + tr * u + or * v;
      const archH = Math.abs(u) <= 0.21 ? 6.2 + Math.sqrt(Math.max(0, 1 - (u / 0.21) ** 2)) * 3.4 : 0;

      for (let z = 0; z <= 11.5; z += zStep) {
        if (Math.abs(u) <= 0.21 && z < archH) continue; // Hollow arch opening for train!
        const isStoneTop = z >= 10.2;
        const isKeystone = Math.abs(u) <= 0.05 && z >= archH && z <= archH + 2.0;
        const isArchRim = !isStoneTop && Math.abs(u) <= 0.24 && z >= archH && z <= archH + 1.2;
        const isFront = v <= -0.05;
        const isBrickRow = Math.floor(z / 2) % 2 === 0;
        const hv = hash2(Math.round(u * 40), Math.round(z), 71);

        let col = '#6b4239';
        if (isStoneTop) {
          col = z >= 11.0 ? '#aeb2b8' : '#7a7e86';
        } else if (isKeystone) {
          col = '#cac6ba';
        } else if (isArchRim) {
          col = '#9498a0';
        } else if (!isFront) {
          col = '#4c2d27';
        } else if (isBrickRow && hv % 4 === 0) {
          col = '#5a352e';
        } else if (hv % 5 === 0) {
          col = '#7a4d42';
        }
        plot(c, r, z, col);
      }
    }
  }

  // Dark crisp 1px outer pixel outline
  const out = new Uint8ClampedArray(data);
  for (let y = 1; y < totalH - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (solid[idx]) continue;
      if (solid[idx - 1] || solid[idx + 1] || solid[idx - w] || solid[idx + w]) {
        setPx(out, w, totalH, x, y, '#141216');
      }
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
  spriteCache.set(key, canvas);
  return { canvas, baseH, totalH };
}

export interface PixelCarSpriteSpec {
  role: PixelCarRole;
  bodyColor: string;
  trimColor: string;
  roofColor: string;
  qIdx: number; // 0..23 quantized heading angle
  timeOfDay: 'day' | 'dusk' | 'night';
  isGridOut: boolean;
  lod: PixelRoadLod;
}

export interface PixelCarSpriteResult {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  baseTileW: number;
}

const carSpriteCache = new Map<string, PixelCarSpriteResult>();

/**
 * Software Z-buffered 3D voxel-pixel train car sprite bakery (`64x48` near / `32x24` far).
 * Produces crisp 1px ink outlines, fixed upper-left directional sun lighting, bogies,
 * windows, hazard chevrons, cylindrical tank shading, containers, and cupola cabooses.
 */
export function getPixelTrainCarSprite(spec: PixelCarSpriteSpec): PixelCarSpriteResult {
  const litTag = spec.isGridOut ? 'out' : spec.timeOfDay;
  const key = `car:${spec.lod}:${spec.role}:${spec.bodyColor}:${spec.trimColor}:${spec.roofColor}:${spec.qIdx}:${litTag}`;
  const existing = carSpriteCache.get(key);
  if (existing) return existing;

  const isNear = spec.lod === 'near';
  const w = isNear ? 64 : 32;
  const h = isNear ? 48 : 24;
  const unit = isNear ? 32 : 16; // matches 64px wide tile diamond!
  const ax = isNear ? 32 : 16;
  const ay = isNear ? 32 : 16;
  const zScale = isNear ? 1 : 0.5;

  const theta = (spec.qIdx / 24) * Math.PI * 2;
  const fc = Math.cos(theta);
  const fr = Math.sin(theta);
  const nc = -fr;
  const nr = fc;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, w, h, anchorX: ax, anchorY: ay, baseTileW: isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W };
  }

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const zBuf = new Float32Array(w * h).fill(-9999);
  const solid = new Uint8Array(w * h);
  const shadow = new Uint8Array(w * h);

  const halfL = spec.role === 'freight_engine' || spec.role === 'commuter_engine' ? 0.37 : 0.35;
  const halfW = 0.155;

  const bodyLit = spec.bodyColor;
  const bodyShade = shiftHex(spec.bodyColor, -22);
  const roofLit = spec.roofColor;
  const roofAlt = shiftHex(spec.roofColor, -12);
  const trimLit = spec.trimColor;
  const trimShade = shiftHex(spec.trimColor, -18);

  const plotVoxel = (
    uFwd: number,
    vSide: number,
    zPx: number,
    colHex: string
  ) => {
    const gc = fc * uFwd + nc * vSide;
    const gr = fr * uFwd + nr * vSide;
    const px = Math.round(ax + (gc - gr) * unit);
    const py = Math.round(ay + (gc + gr) * (unit * 0.5) - zPx * zScale);
    if (px < 1 || px >= w - 1 || py < 1 || py >= h - 1) return;
    const depth = gc + gr + zPx / unit;
    const idx = py * w + px;
    if (depth >= zBuf[idx]) {
      zBuf[idx] = depth;
      solid[idx] = 1;
      setPx(data, w, h, px, py, colHex);
    }
  };

  const markShadow = (uFwd: number, vSide: number) => {
    const gc = fc * uFwd + nc * vSide + 0.05;
    const gr = fr * uFwd + nr * vSide + 0.05;
    const px = Math.round(ax + (gc - gr) * unit);
    const py = Math.round(ay + (gc + gr) * (unit * 0.5));
    if (px >= 0 && px < w && py >= 0 && py < h) shadow[py * w + px] = 1;
  };

  const uStep = isNear ? 0.022 : 0.044;
  const vStep = isNear ? 0.022 : 0.044;
  const zStep = isNear ? 0.5 : 1.0;

  // Shadow footprint
  for (let u = -halfL; u <= halfL; u += uStep) {
    for (let v = -halfW - 0.02; v <= halfW + 0.02; v += vStep) {
      markShadow(u, v);
    }
  }

  // Helper to rasterize an oriented box [u0..u1, v0..v1, z0..z1] with directional sun shading
  const rasterBox = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    z0: number,
    z1: number,
    colorFn: (u: number, v: number, z: number, isRoof: boolean, isSunSide: boolean) => string
  ) => {
    for (let u = u0; u <= u1; u += uStep) {
      for (let v = v0; v <= v1; v += vStep) {
        const gc = fc * u + nc * v;
        const gr = fr * u + nr * v;
        const isSun = gc - gr <= 0;
        for (let z = z0; z <= z1; z += zStep) {
          const onShell =
            u - u0 < uStep * 1.1 ||
            u1 - u < uStep * 1.1 ||
            v - v0 < vStep * 1.1 ||
            v1 - v < vStep * 1.1 ||
            z - z0 < zStep * 1.1 ||
            z1 - z < zStep * 1.1;
          if (!onShell) continue;
          const isRoof = z1 - z < zStep * 1.1;
          plotVoxel(u, v, z, colorFn(u, v, z, isRoof, isSun));
        }
      }
    }
  };

  // 1. Undercarriage & wheel bogie trucks
  rasterBox(-halfL * 0.92, halfL * 0.92, -halfW * 0.85, halfW * 0.85, 0.5, 2.0, (u, v, z, isRoof) => {
    if (isRoof) return '#2c3038';
    const isWheel =
      Math.abs(Math.abs(u) - 0.21) < 0.06 && Math.abs(v) > halfW * 0.55 && z <= 1.5;
    return isWheel ? '#59606c' : '#1b1d24';
  });

  // 2. Role-specific superstructure
  if (spec.role === 'freight_engine') {
    // Main long hood + frame walkway
    rasterBox(-halfL, halfL, -halfW, halfW, 2.0, 7.6, (u, v, z, isRoof, isSun) => {
      if (isRoof) return Math.floor((u + 1) * 14) % 2 === 0 ? roofLit : roofAlt;
      // Amber hazard nose chevrons on front buffer/pilot
      if (u > halfL - 0.045 && z <= 4.5) {
        return Math.floor(z * 1.5) % 2 === 0 ? '#e4b74c' : '#262930';
      }
      // Amber safety stripe along waist
      if (Math.abs(z - 3.6) <= 0.4) return '#d6a754';
      // Side engine vents
      if (u < 0.04 && u > -0.26 && z >= 4.8 && z <= 6.2 && Math.floor((u + 1) * 16) % 2 === 0) {
        return '#1b1e24';
      }
      return isSun ? bodyLit : bodyShade;
    });
    // Raised forward cab
    rasterBox(0.05, 0.26, -halfW * 0.94, halfW * 0.94, 7.6, 10.2, (u, _v, z, isRoof, isSun) => {
      if (isRoof) return '#d6a754';
      if (z >= 8.2 && z <= 9.3 && (u > 0.21 || Math.abs(u - 0.14) < 0.05)) {
        return spec.isGridOut ? '#2b323d' : '#96c2e4';
      }
      return isSun ? bodyLit : bodyShade;
    });
    // Nose headlight lens
    plotVoxel(halfL + 0.02, 0, 5.2, spec.isGridOut ? '#595d68' : '#fff4c6');
  } else if (spec.role === 'commuter_engine') {
    rasterBox(-halfL, halfL, -halfW, halfW, 2.0, 8.6, (u, _v, z, isRoof, isSun) => {
      if (isRoof) return Math.abs(u) < 0.28 ? roofLit : roofAlt;
      if (u > halfL - 0.08 && z >= 5.2 && z <= 7.2) {
        return spec.isGridOut ? '#2b323d' : '#9ec8eb';
      }
      if (Math.abs(z - 4.4) <= 0.45) return '#d6a754';
      return isSun ? (z > 6.6 ? roofLit : bodyLit) : (z > 6.6 ? trimLit : bodyShade);
    });
    plotVoxel(halfL + 0.02, 0, 4.6, spec.isGridOut ? '#595d68' : '#fff4c6');
  } else if (spec.role === 'coach') {
    const winLit = spec.isGridOut
      ? '#262b34'
      : spec.timeOfDay === 'day'
        ? '#8cb6d6'
        : '#ffe29a';
    rasterBox(-halfL, halfL, -halfW, halfW, 2.0, 8.2, (u, _v, z, isRoof, isSun) => {
      if (isRoof) return Math.abs(u * 10) % 2 < 1 ? roofLit : roofAlt;
      if (Math.abs(z - 3.6) <= 0.4) return trimLit;
      const winBay = Math.abs(u) < 0.28 && Math.floor((u + 0.3) * 10) % 2 === 0;
      if (winBay && z >= 4.8 && z <= 6.4) return winLit;
      return isSun ? bodyLit : bodyShade;
    });
  } else if (spec.role === 'tanker') {
    // Cylindrical cross-section via vertical oval bounds on |v| and z!
    const radV = halfW * 0.94;
    const midZ = 5.0;
    const radZ = 2.8;
    for (let u = -halfL * 0.92; u <= halfL * 0.92; u += uStep) {
      for (let v = -radV; v <= radV; v += vStep) {
        const vn = v / radV;
        const zSpan = Math.sqrt(Math.max(0, 1 - vn * vn)) * radZ;
        for (let z = midZ - zSpan; z <= midZ + zSpan; z += zStep) {
          const isTopBand = z >= midZ + radZ * 0.55;
          const isBand = Math.abs(u) < 0.04;
          const gc = fc * u + nc * v;
          const gr = fr * u + nr * v;
          const col = isBand ? '#d6a754' : isTopBand ? roofLit : gc - gr <= 0 ? bodyLit : bodyShade;
          plotVoxel(u, v, z, col);
        }
      }
    }
    // Top manway dome
    rasterBox(-0.08, 0.08, -0.06, 0.06, 7.6, 8.8, (_u, _v, _z, isRoof, isSun) =>
      isRoof ? '#d4d0c5' : isSun ? '#9ba0aa' : '#646974'
    );
  } else if (spec.role === 'container') {
    // Flatbed frame + stacked intermodal cargo container
    rasterBox(-halfL, halfL, -halfW, halfW, 2.0, 3.2, (_u, _v, _z, isRoof, isSun) =>
      isRoof ? '#565c68' : isSun ? '#444a55' : '#2d313a'
    );
    rasterBox(-halfL * 0.85, halfL * 0.85, -halfW * 0.88, halfW * 0.88, 3.2, 8.0, (u, _v, _z, isRoof, isSun) => {
      if (isRoof) return roofLit;
      const rib = Math.floor((u + 1) * 18) % 2 === 0;
      return isSun ? (rib ? bodyLit : shiftHex(bodyLit, -10)) : (rib ? bodyShade : shiftHex(bodyShade, -8));
    });
  } else if (spec.role === 'caboose') {
    rasterBox(-halfL * 0.88, halfL * 0.88, -halfW * 0.94, halfW * 0.94, 2.0, 7.2, (u, _v, z, isRoof, isSun) => {
      if (isRoof) return roofLit;
      if (Math.abs(u) < 0.08 && z >= 4.4 && z <= 5.8) return '#ffe09a';
      return isSun ? bodyLit : bodyShade;
    });
    // Raised cupola watch tower
    rasterBox(-0.12, 0.12, -halfW * 0.72, halfW * 0.72, 7.2, 9.6, (_u, _v, z, isRoof, isSun) => {
      if (isRoof) return roofLit;
      if (z >= 7.8 && z <= 8.8) return '#ffd782';
      return isSun ? bodyLit : trimLit;
    });
    // Tail marker lantern
    plotVoxel(-halfL * 0.9, 0, 5.2, '#ff4d42');
  } else {
    // Boxcar with ribbed sliding center door
    rasterBox(-halfL, halfL, -halfW, halfW, 2.0, 8.0, (u, _v, z, isRoof, isSun) => {
      if (isRoof) return Math.floor((u + 1) * 12) % 2 === 0 ? roofLit : roofAlt;
      const isDoor = Math.abs(u) <= 0.11 && z >= 2.8 && z <= 7.2;
      if (isDoor) return isSun ? trimLit : trimShade;
      return isSun ? bodyLit : bodyShade;
    });
  }

  // 3. Apply crisp 1px pixel ink outline pass & ground drop shadow
  const out = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (solid[idx]) continue;
      if (solid[idx - 1] || solid[idx + 1] || solid[idx - w] || solid[idx + w]) {
        setPx(out, w, h, x, y, '#111318');
      } else if (shadow[idx]) {
        setRgbPx(out, w, h, x, y, 8, 10, 14, 92);
      }
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);

  const res: PixelCarSpriteResult = {
    canvas,
    w,
    h,
    anchorX: ax,
    anchorY: ay,
    baseTileW: isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W,
  };
  carSpriteCache.set(key, res);
  return res;
}
