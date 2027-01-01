/**
 * Low-detail, chunky isometric pixel-art vehicle sprite bakery.
 * Pre-renders simple flat-shaded box silhouettes across 4 isometric headings (E/W/S/N)
 * with zero fussy trim, wheel-well noise, or intricate shading so traffic reads cleanly
 * at city zoom and blits cheaply even at Busy density.
 */

export type VehicleArchetype =
  | 'compact'
  | 'sedan'
  | 'suv'
  | 'van'
  | 'taxi'
  | 'truck'
  | 'bus'
  | 'cruiser';

export type TrafficDir = 'E' | 'W' | 'S' | 'N';

export interface LightAnchor {
  x: number;
  y: number;
}

export interface BakedVehicleSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  headlights: LightAnchor[];
  brakelights: LightAnchor[];
  roofLight?: LightAnchor;
}

const spriteCache = new Map<string, BakedVehicleSprite>();

/** Grounded muted urban paint swatches per archetype */
export const VEHICLE_PALETTES: Record<VehicleArchetype, string[]> = {
  compact: ['#9e4742', '#4c6f8c', '#6e8061', '#c7c2b6', '#6b6d78', '#8d6e4c'],
  sedan: ['#b8b3a8', '#3c4a5c', '#636875', '#874843', '#4e6357', '#7a6d5a'],
  suv: ['#2f343c', '#575d66', '#5e4b40', '#3f524a', '#9ea3ab'],
  van: ['#c9c7be', '#5e6b78', '#8a5d42', '#4d5d53'],
  taxi: ['#cfa036'],
  truck: ['#cfc9be', '#b8bec4', '#8e9aa6'],
  bus: ['#44698c', '#5c7862', '#877858'],
  cruiser: ['#1e222a'],
};

const SPRITE_W = 28;
const SPRITE_H = 22;
const ORIGIN_X = 14;
const ORIGIN_Y = 14;

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor)})`;
}

/** Heading vectors in screen space for isometric grid axes (tileW:tileH = 2:1) */
function dirBasis(dir: TrafficDir): { fx: number; fy: number; rx: number; ry: number } {
  // E (+col): (+1, +0.5); right is S (+row): (-1, +0.5)
  // W (-col): (-1, -0.5); right is N (-row): (+1, -0.5)
  // S (+row): (-1, +0.5); right is W (-col): (-1, -0.5)
  // N (-row): (+1, -0.5); right is E (+col): (+1, +0.5)
  switch (dir) {
    case 'E':
      return { fx: 1, fy: 0.5, rx: -1, ry: 0.5 };
    case 'W':
      return { fx: -1, fy: -0.5, rx: 1, ry: -0.5 };
    case 'S':
      return { fx: -1, fy: 0.5, rx: -1, ry: -0.5 };
    case 'N':
      return { fx: 1, fy: -0.5, rx: 1, ry: 0.5 };
  }
}

interface BoxDef {
  a0: number;
  a1: number;
  w0: number;
  w1: number;
  z0: number;
  z1: number;
  color: string;
  topColor?: string;
  frontGlass?: boolean;
  rearGlass?: boolean;
}

function getArchetypeBoxes(archetype: VehicleArchetype, bodyColor: string): {
  boxes: BoxDef[];
  halfLen: number;
  halfWid: number;
  lightZ: number;
  roofZ?: number;
} {
  switch (archetype) {
    case 'compact':
      return {
        halfLen: 2.6,
        halfWid: 1.5,
        lightZ: 1.2,
        boxes: [
          { a0: -2.6, a1: 2.6, w0: -1.5, w1: 1.5, z0: 0, z1: 1.8, color: bodyColor },
          { a0: -1.8, a1: 1.0, w0: -1.25, w1: 1.25, z0: 1.8, z1: 3.2, color: bodyColor, topColor: shadeHex(bodyColor, 1.18), frontGlass: true, rearGlass: true },
        ],
      };
    case 'sedan':
      return {
        halfLen: 3.4,
        halfWid: 1.6,
        lightZ: 1.2,
        boxes: [
          { a0: -3.4, a1: 3.4, w0: -1.6, w1: 1.6, z0: 0, z1: 1.8, color: bodyColor },
          { a0: -1.8, a1: 1.3, w0: -1.3, w1: 1.3, z0: 1.8, z1: 3.2, color: bodyColor, topColor: shadeHex(bodyColor, 1.18), frontGlass: true, rearGlass: true },
        ],
      };
    case 'taxi':
      return {
        halfLen: 3.4,
        halfWid: 1.6,
        lightZ: 1.2,
        roofZ: 3.8,
        boxes: [
          { a0: -3.4, a1: 3.4, w0: -1.6, w1: 1.6, z0: 0, z1: 1.8, color: bodyColor },
          { a0: -1.8, a1: 1.3, w0: -1.3, w1: 1.3, z0: 1.8, z1: 3.2, color: bodyColor, topColor: shadeHex(bodyColor, 1.14), frontGlass: true, rearGlass: true },
          { a0: -0.5, a1: 0.4, w0: -0.6, w1: 0.6, z0: 3.2, z1: 3.9, color: '#e8c458', topColor: '#f5dc82' },
        ],
      };
    case 'cruiser':
      return {
        halfLen: 3.5,
        halfWid: 1.6,
        lightZ: 1.2,
        roofZ: 3.9,
        boxes: [
          { a0: -3.5, a1: 3.5, w0: -1.6, w1: 1.6, z0: 0, z1: 1.8, color: bodyColor },
          { a0: -1.7, a1: 1.3, w0: -1.3, w1: 1.3, z0: 1.8, z1: 3.2, color: '#dcdde2', topColor: '#eef0f4', frontGlass: true, rearGlass: true },
          { a0: -0.4, a1: 0.4, w0: -0.9, w1: 0.9, z0: 3.2, z1: 3.9, color: '#3b4a63', topColor: '#d94d4d' },
        ],
      };
    case 'suv':
      return {
        halfLen: 3.6,
        halfWid: 1.8,
        lightZ: 1.4,
        boxes: [
          { a0: -3.6, a1: 3.6, w0: -1.8, w1: 1.8, z0: 0, z1: 2.0, color: bodyColor },
          { a0: -3.0, a1: 1.7, w0: -1.55, w1: 1.55, z0: 2.0, z1: 3.8, color: bodyColor, topColor: shadeHex(bodyColor, 1.18), frontGlass: true, rearGlass: true },
        ],
      };
    case 'van':
      return {
        halfLen: 4.0,
        halfWid: 1.9,
        lightZ: 1.4,
        boxes: [
          { a0: -4.0, a1: 4.0, w0: -1.9, w1: 1.9, z0: 0, z1: 4.2, color: bodyColor, topColor: shadeHex(bodyColor, 1.16), frontGlass: true },
        ],
      };
    case 'truck':
      return {
        halfLen: 4.9,
        halfWid: 2.0,
        lightZ: 1.4,
        boxes: [
          // Boxy cargo cube (contrasting light grey/cream)
          { a0: -4.9, a1: 1.9, w0: -2.0, w1: 2.0, z0: 0.6, z1: 5.4, color: bodyColor, topColor: shadeHex(bodyColor, 1.12) },
          // Simple dark undercarriage rail
          { a0: -4.6, a1: 2.4, w0: -1.6, w1: 1.6, z0: 0, z1: 0.9, color: '#262930' },
          // Short cab
          { a0: 2.0, a1: 4.9, w0: -1.8, w1: 1.8, z0: 0, z1: 3.8, color: '#4c5969', topColor: '#69788b', frontGlass: true },
        ],
      };
    case 'bus':
      return {
        halfLen: 5.6,
        halfWid: 2.0,
        lightZ: 1.3,
        boxes: [
          { a0: -5.6, a1: 5.6, w0: -2.0, w1: 2.0, z0: 0, z1: 4.5, color: bodyColor, topColor: '#cfd3da', frontGlass: true, rearGlass: true },
          { a0: -2.6, a1: 2.2, w0: -1.1, w1: 1.1, z0: 4.5, z1: 5.1, color: '#9ea5b0', topColor: '#dce0e6' },
        ],
      };
  }
}

export function getBakedVehicleSprite(
  archetype: VehicleArchetype,
  colorIdx: number,
  dir: TrafficDir
): BakedVehicleSprite {
  const palette = VEHICLE_PALETTES[archetype];
  const safeIdx = ((colorIdx % palette.length) + palette.length) % palette.length;
  const key = `${archetype}:${safeIdx}:${dir}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const bodyColor = palette[safeIdx];
  const { boxes, halfLen, halfWid, lightZ, roofZ } = getArchetypeBoxes(archetype, bodyColor);
  const { fx, fy, rx, ry } = dirBasis(dir);

  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_W;
  canvas.height = SPRITE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      w: SPRITE_W,
      h: SPRITE_H,
      anchorX: ORIGIN_X,
      anchorY: ORIGIN_Y,
      headlights: [],
      brakelights: [],
    };
  }
  ctx.imageSmoothingEnabled = false;

  // Software Z-buffer so chunky stacked boxes overlap cleanly at exact integer pixels
  const depthBuf = new Float32Array(SPRITE_W * SPRITE_H);
  depthBuf.fill(-99999);
  const putIsoPx = (along: number, across: number, up: number, color: string) => {
    const sx = Math.round(ORIGIN_X + fx * along + rx * across);
    const sy = Math.round(ORIGIN_Y + fy * along + ry * across - up);
    if (sx < 0 || sx >= SPRITE_W || sy < 0 || sy >= SPRITE_H) return;
    // Viewer looks down from (+y, +up)
    const depth = (fy * along + ry * across) * 1.4 + up * 0.35;
    const idx = sy * SPRITE_W + sx;
    if (depth >= depthBuf[idx]) {
      depthBuf[idx] = depth;
      ctx.fillStyle = color;
      ctx.fillRect(sx, sy, 1, 1);
    }
  };

  // 1. Minimal flat ground contact shadow beneath vehicle footprint (single alpha pass)
  const shadowSeen = new Uint8Array(SPRITE_W * SPRITE_H);
  const step = 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  for (let a = -halfLen; a <= halfLen; a += step) {
    for (let w = -halfWid - 0.15; w <= halfWid + 0.15; w += step) {
      const sx = Math.round(ORIGIN_X + fx * a + rx * w);
      const sy = Math.round(ORIGIN_Y + fy * a + ry * w + 1);
      if (sx >= 0 && sx < SPRITE_W && sy >= 0 && sy < SPRITE_H) {
        const sIdx = sy * SPRITE_W + sx;
        if (!shadowSeen[sIdx]) {
          shadowSeen[sIdx] = 1;
          ctx.fillRect(sx, sy, 1, 1);
        }
      }
    }
  }

  // 2. Rasterize low-detail chunky boxes with 3-value flat shading (top / side A / side B)
  const glassColor = '#1c2430';
  const vStep = 0.42;
  for (const box of boxes) {
    const topCol = box.topColor ?? shadeHex(box.color, 1.2);
    const sidePosA = shadeHex(box.color, 0.92);
    const sideNegA = shadeHex(box.color, 0.72);
    const sidePosW = shadeHex(box.color, 0.78);
    const sideNegW = shadeHex(box.color, 1.02);

    // Top face
    for (let a = box.a0; a <= box.a1; a += vStep) {
      for (let w = box.w0; w <= box.w1; w += vStep) {
        putIsoPx(a, w, box.z1, topCol);
      }
    }
    // Front & rear faces
    for (let w = box.w0; w <= box.w1; w += vStep) {
      for (let z = box.z0; z <= box.z1 - 0.25; z += vStep) {
        const isFrontBand = box.frontGlass && z >= box.z1 - 1.25 && z <= box.z1 - 0.45 && Math.abs(w) < box.w1 - 0.25;
        const isRearBand = box.rearGlass && z >= box.z1 - 1.15 && z <= box.z1 - 0.5 && Math.abs(w) < box.w1 - 0.35;
        putIsoPx(box.a1, w, z, isFrontBand ? glassColor : sidePosA);
        putIsoPx(box.a0, w, z, isRearBand ? glassColor : sideNegA);
      }
    }
    // Side faces (clean solid flanks with zero noisy trim)
    for (let a = box.a0; a <= box.a1; a += vStep) {
      for (let z = box.z0; z <= box.z1 - 0.25; z += vStep) {
        putIsoPx(a, box.w1, z, sidePosW);
        putIsoPx(a, box.w0, z, sideNegW);
      }
    }
  }

  const projectPt = (along: number, across: number, up: number): LightAnchor => ({
    x: Math.round(ORIGIN_X + fx * along + rx * across),
    y: Math.round(ORIGIN_Y + fy * along + ry * across - up),
  });

  const baked: BakedVehicleSprite = {
    canvas,
    w: SPRITE_W,
    h: SPRITE_H,
    anchorX: ORIGIN_X,
    anchorY: ORIGIN_Y,
    headlights: [
      projectPt(halfLen + 0.1, -halfWid * 0.6, lightZ),
      projectPt(halfLen + 0.1, halfWid * 0.6, lightZ),
    ],
    brakelights: [
      projectPt(-halfLen - 0.1, -halfWid * 0.6, lightZ),
      projectPt(-halfLen - 0.1, halfWid * 0.6, lightZ),
    ],
    roofLight: roofZ !== undefined ? projectPt(0, 0, roofZ) : undefined,
  };

  spriteCache.set(key, baked);
  return baked;
}
