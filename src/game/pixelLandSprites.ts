/**
 * Crisp integer-pixel isometric terrain sprites for Parks, Vacant Lots, and Greenbelt Hills.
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
}

export const PIXEL_HILL_NEAR_H = 44;
export const PIXEL_HILL_FAR_H = 22;
export const PIXEL_TREE_NEAR_H = 46;
export const PIXEL_TREE_FAR_H = 23;
export const PIXEL_VACANT_PROP_NEAR_H = 38;
export const PIXEL_VACANT_PROP_FAR_H = 19;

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
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const [r, g, b] = parseHex(hex);
  const idx = (y * w + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

function paintDisc(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colFn: (dx: number, dy: number, distSq: number, px: number, py: number) => string | null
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
        if (col) setPx(data, w, h, px, py, col);
      }
    }
  }
}

/**
 * Ground diamond sprite for parks, vacant lots, and hill bases.
 */
export function getPixelLandGroundSprite(key: PixelLandGroundKey): HTMLCanvasElement {
  const { kind, roadMask, variant, lod = 'near' } = key;
  const maskBits =
    (roadMask.left ? 1 : 0) |
    (roadMask.right ? 2 : 0) |
    (roadMask.up ? 4 : 0) |
    (roadMask.down ? 8 : 0);
  const v = variant & 7;
  const cacheId = `ground:${lod}:${kind}:${maskBits}:${v}`;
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
        // Overgrown urban lot: packed dirt patches, dry scrub grass & cracked concrete
        let col = '#20221c';
        const weedNoise = Math.sin((du + v * 9) * 0.14) + Math.cos((dv - v * 7) * 0.16);
        if (weedNoise > 0.55) {
          col = (hval & 3) === 0 ? '#243423' : '#1d2b1c';
        } else if (weedNoise < -0.5) {
          col = '#1a1b17';
        }
        // Cracked concrete slab corner on select variants
        if ((v === 1 || v === 4 || v === 6) && du >= -18 * scale && du <= 4 * scale && dv >= -12 * scale && dv <= 8 * scale) {
          const crack = isNear && Math.abs(du - dv + 4) <= 1;
          col = crack ? '#141517' : '#2a2b2d';
        } else if (isNear && (hval & 31) === 0) {
          col = '#2a2d24';
        }
        setPx(data, w, h, px, py, col);
      } else {
        // Park lawn & greenbelt base
        let col = kind === 'hill' ? '#17281d' : '#192d20';
        const turfWave = Math.sin((du + v * 5) * 0.12) + Math.cos((dv + v * 11) * 0.12);
        if (turfWave > 0.65) {
          col = kind === 'hill' ? '#1c3123' : '#1e3526';
        } else if (turfWave < -0.75) {
          col = '#14241a';
        }
        if (isNear) {
          // Stepping-stone garden trail across select park lawns
          if (kind === 'park' && (v === 2 || v === 5) && adv <= 4 && (Math.abs(du) % 14) <= 6) {
            col = '#34383b';
          } else if ((hval & 31) === 0) {
            col = '#25412e';
          } else if ((hval & 63) === 1 && kind === 'park') {
            col = '#365c42';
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
 * Elevated pixel-art greenbelt hill ridge sprite.
 */
export function getPixelHillSprite(key: PixelPropSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near' } = key;
  const v = variant & 3;
  const cacheId = `hill:${lod}:${v}`;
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

  // Base isometric shadow lip (shifted slightly SE for upper-left sun)
  paintDisc(data, w, h, 16.8 * s, 14.4 * s, 12.6 * s, 6 * s, () => '#0c1710');

  // Lower rocky-earth terrace mound
  for (let layer = 0; layer < 5 * s; layer++) {
    const yOff = 13.5 * s - layer;
    const radScale = 1 - layer * (0.045 / s);
    paintDisc(data, w, h, 16 * s, yOff, 11.5 * s * radScale, 5.4 * s * radScale, (dx, dy, _d, px, py) => {
      const hval = hash2(px, py, v * 17 + layer);
      if (dy > 0.45) {
        // Front exposed cliff faces (NW left lit vs SE right shaded)
        if (dx < 0) return (hval & 3) === 0 ? '#3a4638' : '#2c3d2d';
        return (hval & 3) === 0 ? '#16201a' : '#101813';
      }
      if (layer >= 4 * s - 1) {
        return dx < -0.15 ? '#366847' : '#254730';
      }
      return dx < 0 ? '#2b5539' : '#183020';
    });
  }

  // Secondary upper crest shifted slightly by variant
  const crestX = (15 + (v % 2 === 0 ? 1 : -1)) * s;
  for (let layer = 0; layer < 3 * s; layer++) {
    const yOff = 9.5 * s - layer;
    const radScale = 1 - layer * (0.09 / s);
    paintDisc(data, w, h, crestX, yOff, 6.2 * s * radScale, 3.1 * s * radScale, (dx, dy, _d, px, py) => {
      const hval = hash2(px, py, v * 31 + layer);
      if (layer >= 2 * s) return dx < 0.1 ? '#417c54' : '#2a5337';
      if (dy > 0.35 && dx >= 0) return '#132319';
      return (hval & 3) === 0 ? '#376a48' : '#2a5237';
    });
  }

  // Tiny shrub tuft on crest (near LOD)
  if (isNear) {
    const sx = crestX + (v === 1 ? -4 : 3);
    const sy = 12;
    setPx(data, w, h, sx, sy, '#458459');
    setPx(data, w, h, sx + 1, sy, '#2b5539');
    setPx(data, w, h, sx, sy - 1, '#529a68');
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Elevated pixel-art park tree cluster + optional bench sprite.
 */
export function getPixelTreeClusterSprite(key: PixelPropSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near', hasBench = false } = key;
  const v = variant & 3;
  const cacheId = `trees:${lod}:${v}:${hasBench ? 1 : 0}`;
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

  const drawTree = (tx: number, baseY: number, rad: number, tintOffset: number) => {
    // Ground cast shadow
    paintDisc(data, w, h, tx + s, baseY, rad * 1.15, rad * 0.55, () => '#101f15');
    // Trunk
    for (let ty = 0; ty < Math.round(rad * 0.9); ty++) {
      setPx(data, w, h, tx, baseY - ty, '#3a2b1e');
      if (isNear) setPx(data, w, h, tx + 1, baseY - ty, '#271c13');
    }
    // Leaf canopy
    const cy = baseY - Math.round(rad * 1.05);
    paintDisc(data, w, h, tx, cy, rad, rad * 0.88, (dx, dy, distSq, px, py) => {
      const hval = hash2(px, py, v * 43 + tintOffset);
      if (distSq > 0.78 && (hval & 3) === 0) return null; // crisp organic pixel leaf edge
      if (dx + dy < -0.35) return (hval & 3) === 0 ? '#448258' : '#356a46';
      if (dx + dy > 0.45) return (hval & 3) === 0 ? '#152e1e' : '#1b3b27';
      return (hval & 3) === 0 ? '#2b583a' : '#234a31';
    });
  };

  // Back secondary tree + main foreground tree
  if (v % 2 === 0) {
    drawTree(20 * s, 15 * s, 3.6 * s, 3);
    drawTree(12 * s, 17.5 * s, 4.4 * s, 7);
  } else {
    drawTree(11 * s, 14.5 * s, 3.7 * s, 5);
    drawTree(20 * s, 17.5 * s, 4.3 * s, 9);
  }

  // Optional tiny wooden park bench on near LOD
  if (hasBench && isNear) {
    const bx = v % 2 === 0 ? 36 : 20;
    const by = 34;
    for (let i = 0; i < 6; i++) {
      setPx(data, w, h, bx + i, by - Math.floor(i / 2), '#59422f');
      setPx(data, w, h, bx + i, by + 1 - Math.floor(i / 2), '#33251a');
    }
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Low-profile pixel props for vacant lots (scrub weeds, rubble, pallets, fence posts).
 */
export function getPixelVacantPropSprite(key: PixelPropSpriteKey): HTMLCanvasElement {
  const { variant, lod = 'near' } = key;
  const v = variant & 3;
  const cacheId = `vacantprop:${lod}:${v}`;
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

  // Tall wild scrub bush
  const bx = (v % 2 === 0 ? 12 : 19) * s;
  const by = 13 * s;
  paintDisc(data, w, h, bx, by, 2.8 * s, 2.0 * s, (dx, dy, _d, px, py) => {
    const hval = hash2(px, py, v * 11);
    if (dx + dy < -0.2) return '#334d30';
    return (hval & 1) === 0 ? '#243822' : '#1b2b1a';
  });

  // Concrete cinderblock rubble / weathered pallet / stacked tires
  const rx = (v % 2 === 0 ? 18 : 11) * s;
  const ry = 14.5 * s;
  if (v === 0 || v === 2) {
    // Rubble pile
    paintDisc(data, w, h, rx, ry, 2.6 * s, 1.4 * s, (dx, dy) =>
      dy < 0 ? (dx < 0 ? '#494b52' : '#35373d') : '#222428'
    );
  } else {
    // Weathered wooden crate / pallet
    for (let dx = -2 * s; dx <= 2 * s; dx++) {
      for (let dy = -s; dy <= s; dy++) {
        setPx(data, w, h, rx + dx, ry + dy, dy < 0 ? '#4d3b2b' : '#31251b');
      }
    }
  }

  // Subtle corner chain-link fence posts on near LOD
  if (isNear) {
    const drawPost = (px: number, py: number) => {
      for (let k = 0; k < 5; k++) {
        setPx(data, w, h, px, py - k, k === 4 ? '#696d78' : '#454850');
      }
    };
    drawPost(18, 17);
    drawPost(45, 17);
  }

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}

/**
 * Tiny single pixel-art tree sprite for prop_tree on suburban/residential/park lots.
 */
export function getPixelMiniTreeSprite(lod: PixelRoadLod = 'near'): HTMLCanvasElement {
  const cacheId = `minitree:${lod}`;
  const existing = landCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? 16 : 8;
  const h = isNear ? 18 : 9;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const s = isNear ? 2 : 1;

  for (let ty = 0; ty < 3 * s; ty++) {
    setPx(data, w, h, 4 * s, h - 1 - ty, '#382a1e');
  }
  paintDisc(data, w, h, 4 * s, 4 * s, 3 * s, 2.8 * s, (dx, dy) => {
    if (dx + dy < -0.3) return '#3f7c54';
    if (dx + dy > 0.4) return '#1a3a26';
    return '#285639';
  });

  ctx.putImageData(img, 0, 0);
  landCache.set(cacheId, canvas);
  return canvas;
}
