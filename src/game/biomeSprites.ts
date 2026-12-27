/**
 * Integer-pixel isometric terrain & rural structure sprite baker for
 * Desert, Woods, Beach, Meadow, and Rural zones.
 *
 * Uses seamMask so adjacent same-terrain tiles merge into continuous,
 * batched landscapes (sweeping sand dunes, pine timberlands, beaches,
 * and open pastures) instead of repeating individual square tiles.
 */

import {
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  type PixelRoadLod,
  type PixelRoadMask,
} from './pixelRoadSprites';

export type BiomeGroundKind = 'desert' | 'woods' | 'beach' | 'meadow' | 'rural';

export interface BiomeGroundKey {
  kind: BiomeGroundKind;
  seamMask: PixelRoadMask; // true where neighbor shares the same terrain kind (suppress seam!)
  roadMask: PixelRoadMask; // true where neighbor is a road (draws subtle dirt/curb rim)
  variant: number;
  lod?: PixelRoadLod;
}

export const BIOME_STRUCT_NEAR_H = 54;
export const BIOME_STRUCT_FAR_H = 27;

const spriteCache = new Map<string, HTMLCanvasElement>();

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
]);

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

function fillRectPx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  rw: number,
  rh: number,
  hex: string
): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = x0 + Math.max(1, Math.round(rw));
  const y1 = y0 + Math.max(1, Math.round(rh));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      setPx(data, w, h, px, py, hex);
    }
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
  const v = variant & 7;
  const cacheId = `bg:${lod}:${kind}:${seamBits}:${roadBits}:${v}`;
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
        // Wind-rippled Nevada sand pattern (soft continuous wave lines)
        const ripple = Math.sin((du * 0.14 + dv * 0.08) + Math.sin(dv * 0.05) * 1.4);
        let col = '#352c20';
        if (ripple > 0.62) col = '#443828';
        else if (ripple < -0.68) col = '#2c241a';
        if (isNear && (hval & 31) === 0) col = '#4d402d';
        else if (isNear && (hval & 63) === 1) col = '#261f16';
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
        else if (isNear && (hval & 63) === 2) col = '#665d49'; // shell glint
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
        if (isNear && (hval & 31) === 0) col = '#232018'; // pine needles
        else if (isNear && (hval & 63) === 3) col = '#1e3828';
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
        if (isNear && (hval & 31) === 0) col = '#324029';
        else if (isNear && (hval & 63) === 5) col = '#3c4529'; // dry hay tuft
        setPx(data, w, h, px, py, col);
      } else {
        // rural hardpack dirt & gravel yard
        if (onLitEdge || onShadeEdge) {
          setPx(data, w, h, px, py, onLitEdge ? '#3a342a' : '#211e18');
          continue;
        }
        const grit = Math.sin(du * 0.15) * Math.cos(dv * 0.15);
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
 * Generates compact, readable integer-pixel isometric sprites for biome
 * features and rural buildings.
 */
export function getBiomeStructureSprite(
  assetKey: string,
  variant: number,
  lod: PixelRoadLod = 'near'
): HTMLCanvasElement {
  const v = variant & 3;
  const cacheId = `bstruct:${lod}:${assetKey}:${v}`;
  const cached = spriteCache.get(cacheId);
  if (cached) return cached;

  const isNear = lod === 'near';
  const s = isNear ? 2 : 1;
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const h = isNear ? BIOME_STRUCT_NEAR_H : BIOME_STRUCT_FAR_H;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const cx = Math.floor(w / 2);
  const baseY = h - 7 * s;

  const drawIsoBox = (
    ox: number,
    oy: number,
    bw: number,
    bh: number,
    topCol: string,
    leftCol: string,
    rightCol: string,
    trimCol?: string
  ) => {
    const hw = Math.round((bw * s) / 2);
    const height = Math.round(bh * s);
    const bx = Math.round(cx + ox * s);
    const by = Math.round(baseY + oy * s);

    // Shadow offset SE
    fillRectPx(data, w, h, bx - hw + s, by - 1, hw * 2 + s, 2 * s, '#14110f');
    // Left lit face
    fillRectPx(data, w, h, bx - hw, by - height, hw, height, leftCol);
    // Right shaded face
    fillRectPx(data, w, h, bx, by - height, hw, height, rightCol);
    // Flat roof top band
    fillRectPx(data, w, h, bx - hw, by - height - Math.max(1, s), hw * 2, Math.max(2, 2 * s), topCol);
    if (trimCol) {
      fillRectPx(data, w, h, bx - hw, by - height - Math.max(1, s), hw * 2, Math.max(1, s * 0.5), trimCol);
    }
  };

  const drawPine = (ox: number, oy: number, tiers: number, shade: number) => {
    const px = Math.round(cx + ox * s);
    const py = Math.round(baseY + oy * s);
    // Trunk
    fillRectPx(data, w, h, px - Math.max(1, Math.round(s * 0.5)), py - 3 * s, Math.max(1, s), 3 * s, '#3b291e');
    const cLit = shade === 0 ? '#274d35' : '#1f3f2b';
    const cMid = shade === 0 ? '#1b3826' : '#162f20';
    const cDrk = '#0f2217';
    for (let t = 0; t < tiers; t++) {
      const ty = py - (3 + t * 3) * s;
      const half = Math.max(1, Math.round((tiers - t + 1) * 1.15 * s));
      fillRectPx(data, w, h, px - half, ty - 2 * s, half, 2 * s + Math.max(1, Math.round(s * 0.5)), cLit);
      fillRectPx(data, w, h, px, ty - 2 * s, half, 2 * s + Math.max(1, Math.round(s * 0.5)), cDrk);
      fillRectPx(data, w, h, px - Math.round(half * 0.5), ty - 3 * s, Math.max(1, half), s, cMid);
    }
    setPx(data, w, h, px, py - (4 + tiers * 3) * s, '#2e5c3f');
  };

  if (assetKey === 'env_desert_mesa') {
    // Stepped red-rock Nevada butte
    drawIsoBox(0, 1, 20, 4, '#6b402d', '#543223', '#361f16', '#8a553d');
    drawIsoBox(v % 2 === 0 ? -1 : 1, -3, 13, 5, '#824f38', '#663c2a', '#42261b', '#a3684b');
    drawIsoBox(0, -8, 7, 3, '#9a6145', '#784832', '#4c2c1e');
  } else if (assetKey === 'env_desert_cactus') {
    // Saguaro + sage scrub + sandstone rock
    const sx = cx + (v % 2 === 0 ? -4 : 4) * s;
    const sy = baseY;
    fillRectPx(data, w, h, sx - s, sy - 10 * s, 2 * s, 10 * s, '#4c6940');
    fillRectPx(data, w, h, sx, sy - 10 * s, s, 10 * s, '#344a2c');
    // Cactus arms
    fillRectPx(data, w, h, sx - 3 * s, sy - 7 * s, 2 * s, s, '#4c6940');
    fillRectPx(data, w, h, sx - 3 * s, sy - 9 * s, s, 2 * s, '#5b7c4d');
    fillRectPx(data, w, h, sx + s, sy - 5 * s, 2 * s, s, '#344a2c');
    fillRectPx(data, w, h, sx + 2 * s, sy - 8 * s, s, 3 * s, '#4c6940');
    // Dry rock & sage tuft
    drawIsoBox(v % 2 === 0 ? 5 : -5, 1, 5, 2, '#69533e', '#524030', '#36291e');
    fillRectPx(data, w, h, cx + (v % 2 === 0 ? 1 : -2) * s, sy - 2 * s, 2 * s, 2 * s, '#525e3c');
  } else if (assetKey === 'env_desert_outpost') {
    // Sun-bleached gas shack + awning canopy
    drawIsoBox(-3, 0, 10, 6, '#7a634b', '#5e4c3a', '#403327', '#9c8062');
    fillRectPx(data, w, h, cx - 6 * s, baseY - 3 * s, 2 * s, 3 * s, '#2e241b'); // doorway
    fillRectPx(data, w, h, cx - 2 * s, baseY - 4 * s, 2 * s, s, '#e0a958'); // warm window
    // Fuel awning
    fillRectPx(data, w, h, cx + 2 * s, baseY - 5 * s, 7 * s, s, '#a64d3b');
    fillRectPx(data, w, h, cx + 3 * s, baseY - 4 * s, s, 4 * s, '#544e47');
    fillRectPx(data, w, h, cx + 7 * s, baseY - 4 * s, s, 4 * s, '#3c3732');
    fillRectPx(data, w, h, cx + 5 * s, baseY - 2 * s, s, 2 * s, '#c94f3e'); // gas pump
  } else if (assetKey === 'env_desert_solar') {
    // Twin angled blue-slate solar arrays
    for (const ox of [-5, 4]) {
      const bx = cx + ox * s;
      fillRectPx(data, w, h, bx, baseY - 3 * s, s, 3 * s, '#5a6066');
      fillRectPx(data, w, h, bx - 4 * s, baseY - 6 * s, 8 * s, 3 * s, '#2b4a6e');
      fillRectPx(data, w, h, bx - 4 * s, baseY - 6 * s, 8 * s, s, '#4c7cb0');
      fillRectPx(data, w, h, bx - s, baseY - 6 * s, 1, 3 * s, '#7ca8d6');
    }
  } else if (assetKey === 'env_pine_woods') {
    // Dense stepped pine grove
    drawPine(-6, -1, 3, 1);
    drawPine(4, -2, 4, 0);
    drawPine(-1, 2, 3, 0);
    if (v % 2 === 0) drawPine(7, 2, 2, 1);
  } else if (assetKey === 'env_forest_cabin') {
    drawPine(-8, -1, 3, 1);
    drawIsoBox(2, 1, 10, 5, '#473022', '#5c3f2c', '#3d291d', '#755039');
    // Pitched A-frame roof peak
    fillRectPx(data, w, h, cx - 2 * s, baseY - 7 * s, 8 * s, 2 * s, '#33241a');
    fillRectPx(data, w, h, cx, baseY - 9 * s, 4 * s, 2 * s, '#402c20');
    // Chimney & warm hearth window
    fillRectPx(data, w, h, cx + 4 * s, baseY - 10 * s, 2 * s, 4 * s, '#57534e');
    fillRectPx(data, w, h, cx - s, baseY - 3 * s, 2 * s, s, '#e8b361');
  } else if (assetKey === 'env_logging_yard') {
    // Stacked timber logs + saw shed
    drawIsoBox(-4, 0, 9, 5, '#544636', '#453528', '#2e231a', '#755f48');
    for (let r = 0; r < 3; r++) {
      fillRectPx(data, w, h, cx + 2 * s, baseY - (1 + r * 2) * s, 7 * s, 2 * s, r % 2 === 0 ? '#785436' : '#63442b');
      setPx(data, w, h, cx + 2 * s, baseY - (1 + r * 2) * s, '#b88c60');
    }
  } else if (assetKey === 'env_rock_outcrop') {
    drawIsoBox(-2, 1, 12, 4, '#5e6664', '#464d4b', '#2e3332', '#7d8784');
    drawIsoBox(3, -3, 7, 4, '#6b7370', '#505754', '#343937');
    fillRectPx(data, w, h, cx - 5 * s, baseY - 5 * s, 4 * s, s, '#34543d'); // moss cap
  } else if (assetKey === 'env_dune_grass') {
    // Weathered driftwood & sea-oat tufts
    fillRectPx(data, w, h, cx - 6 * s, baseY - 2 * s, 7 * s, 2 * s, '#635645');
    for (const [ox, hh] of [[-4, 4], [2, 5], [5, 3]]) {
      fillRectPx(data, w, h, cx + ox * s, baseY - hh * s, s, hh * s, '#68784c');
      setPx(data, w, h, cx + ox * s, baseY - (hh + 1) * s, '#a6ab7a');
    }
  } else if (assetKey === 'env_beach_boardwalk') {
    // Plank deck on pilings
    fillRectPx(data, w, h, cx - 10 * s, baseY - 2 * s, 20 * s, 2 * s, '#63523d');
    for (let i = -9; i < 10; i += 3) {
      fillRectPx(data, w, h, cx + i * s, baseY - 2 * s, 1, 2 * s, '#3d3225');
    }
    fillRectPx(data, w, h, cx - 9 * s, baseY, s, 2 * s, '#2e251b');
    fillRectPx(data, w, h, cx + 8 * s, baseY, s, 2 * s, '#2e251b');
  } else if (assetKey === 'env_bait_shack') {
    drawIsoBox(0, 0, 11, 6, '#385759', '#4a7073', '#2e4749', '#6e9a9e');
    fillRectPx(data, w, h, cx - 2 * s, baseY - 3 * s, 2 * s, 3 * s, '#261e16');
    fillRectPx(data, w, h, cx + 2 * s, baseY - 4 * s, 2 * s, s, '#e8bc72');
    fillRectPx(data, w, h, cx - 7 * s, baseY - 1 * s, 3 * s, 2 * s, '#755c42'); // crate
  } else if (assetKey === 'env_meadow_field') {
    // Tall olive grass tufts & split-rail post
    for (const ox of [-7, -2, 3, 7]) {
      fillRectPx(data, w, h, cx + ox * s, baseY - (2 + (Math.abs(ox + v) % 3)) * s, s, 3 * s, '#4c633b');
    }
    if (v % 2 === 0) {
      fillRectPx(data, w, h, cx - 6 * s, baseY - 4 * s, s, 4 * s, '#52402f');
      fillRectPx(data, w, h, cx + 2 * s, baseY - 4 * s, s, 4 * s, '#52402f');
      fillRectPx(data, w, h, cx - 6 * s, baseY - 3 * s, 9 * s, s, '#69523c');
    }
  } else if (assetKey === 'env_dirt_track') {
    fillRectPx(data, w, h, cx - 10 * s, baseY - 2 * s, 20 * s, 2 * s, '#4a3e2c');
    fillRectPx(data, w, h, cx - 8 * s, baseY - s, 16 * s, s, '#362d20');
  } else if (assetKey === 'env_barn_silo') {
    // Classic red-ochre timber barn + tall tin silo
    drawIsoBox(-3, 1, 12, 7, '#592924', '#7a3a33', '#4f241f', '#b8a898');
    fillRectPx(data, w, h, cx - 5 * s, baseY - 4 * s, 4 * s, 4 * s, '#331714'); // barn door
    fillRectPx(data, w, h, cx - 5 * s, baseY - 4 * s, 4 * s, s, '#d8d0c4'); // X lintel
    // Cylindrical grain silo
    drawIsoBox(6, 1, 5, 11, '#8c9499', '#757d82', '#4c5257', '#b5bec4');
  } else if (assetKey === 'env_trailer_park') {
    // Twin single-wide mobile homes
    drawIsoBox(-4, 2, 11, 4, '#87837a', '#6e6a62', '#4f4c46', '#ada89d');
    drawIsoBox(4, -3, 10, 4, '#6b7578', '#565e61', '#3b4142', '#909ca0');
    fillRectPx(data, w, h, cx - 2 * s, baseY - 1 * s, s, s, '#e3be76');
    fillRectPx(data, w, h, cx + 3 * s, baseY - 6 * s, s, s, '#e3be76');
  } else if (assetKey === 'env_scrap_yard') {
    // Rusted stacked car hulls + cinder shed
    drawIsoBox(-5, 0, 8, 4, '#4f4840', '#3d3731', '#292521');
    fillRectPx(data, w, h, cx + 1 * s, baseY - 2 * s, 6 * s, 2 * s, '#7a4534');
    fillRectPx(data, w, h, cx + 2 * s, baseY - 4 * s, 5 * s, 2 * s, '#4c5e69');
    fillRectPx(data, w, h, cx + 3 * s, baseY - 6 * s, 4 * s, 2 * s, '#857041');
  } else if (assetKey === 'env_water_tower') {
    // Four stilted legs + elevated steel tank
    fillRectPx(data, w, h, cx - 4 * s, baseY - 10 * s, s, 10 * s, '#474f54');
    fillRectPx(data, w, h, cx + 3 * s, baseY - 10 * s, s, 10 * s, '#31373b');
    fillRectPx(data, w, h, cx - 4 * s, baseY - 5 * s, 8 * s, s, '#3d4449');
    drawIsoBox(0, -10, 10, 6, '#7a8790', '#636e75', '#42494f', '#d8d4c8');
  } else if (assetKey === 'env_motel_strip') {
    // Low highway motor inn + glowing sign pole
    drawIsoBox(-1, 1, 16, 5, '#54433a', '#6e584b', '#473830', '#a37252');
    for (const wx of [-6, -2, 2, 5]) {
      fillRectPx(data, w, h, cx + wx * s, baseY - 3 * s, 2 * s, 2 * s, wx === 2 ? '#edb35e' : '#30241d');
    }
    // Tall roadside motel sign
    fillRectPx(data, w, h, cx + 9 * s, baseY - 10 * s, s, 10 * s, '#4f5259');
    fillRectPx(data, w, h, cx + 7 * s, baseY - 11 * s, 4 * s, 3 * s, '#cc523f');
    fillRectPx(data, w, h, cx + 8 * s, baseY - 10 * s, 2 * s, s, '#f2d491');
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}
