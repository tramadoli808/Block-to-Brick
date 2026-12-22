/**
 * Modular integer-pixel isometric building sprite compositor & cache.
 * Builds every structure from modular parts:
 *  1) Real-world architectural materials (brick, brownstone, concrete, limestone, glass, stucco, steel)
 *  2) Structural volumes (box, gable, tower, courtyard, plaza, warehouse)
 *  3) Modular ground-floor & upper-floor facade windows (with dusk/night/blackout lighting)
 *  4) Rooftop mechanical & POI signage kits (water towers, HVAC, chimneys, clinic cross, awnings)
 *  5) Diegetic gang turf (brick graffiti tags, alley murals, rooftop flags) & player ownership banners/upgrades
 */

import { PIXEL_ROAD_FAR_W, PIXEL_ROAD_NEAR_W, type PixelRoadLod } from './pixelRoadSprites';
import type { ProceduralShape } from './assetRegistry';
import type { PoiType, ZoneType } from './types';

export type BuildingMaterialId =
  | 'brick_red'
  | 'brick_brown'
  | 'concrete'
  | 'limestone'
  | 'glass_steel'
  | 'stucco_cream'
  | 'stucco_sage'
  | 'stucco_slate'
  | 'stucco_ochre'
  | 'steel_siding';

export interface PixelBuildingKey {
  assetKey: string;
  shape: ProceduralShape;
  zone: ZoneType;
  poi: PoiType | null;
  heightUnits: number; // quantized extrusion height (e.g. 6..44 in near px)
  lotScale: number;    // 1.0 or 1.08 for multi-tile lots
  variant: number;
  timeOfDay: 'day' | 'dusk' | 'night';
  blackout: boolean;
  isPlayerOwned: boolean;
  upgradeLevel: number;
  isFront: boolean;
  isHome: boolean;
  hasGraffiti: boolean;
  gangPrimary: string | null;
  gangSecondary: string | null;
  showTurfFlag: boolean;
  hasMemorial?: boolean;
  memorialColor?: string | null;
  lod: PixelRoadLod;
}

export interface PixelBuildingResult {
  canvas: HTMLCanvasElement;
  baseH: number;     // 32 (near) or 16 (far) tile base diamond height
  totalH: number;    // full sprite pixel height
  roofCrownPx: number; // pixel Y offset to building roof crown (without flags)
  roofTopPx: number;   // pixel Y offset from top of sprite to highest pixel (including flags/spires)
}

interface MaterialPalette {
  left: string;
  leftAlt: string;
  right: string;
  rightAlt: string;
  seam: string;
  roof: string;
  roofAlt: string;
  trim: string;
  trimShade: string;
  shingleLit: string;
  shingleShade: string;
  foundation: string;
}

const buildingCache = new Map<string, PixelBuildingResult>();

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
  if (!hex.startsWith('#') || hex.length < 7) return [64, 64, 72];
  const n = parseInt(hex.slice(1, 7), 16);
  if (Number.isNaN(n)) return [64, 64, 72];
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

const MATERIAL_PALETTES: Record<BuildingMaterialId, MaterialPalette> = {
  brick_red: {
    left: '#5c2e28',
    leftAlt: '#502621',
    right: '#3d1d19',
    rightAlt: '#341815',
    seam: '#2b1412',
    roof: '#222429',
    roofAlt: '#2a2d33',
    trim: '#736d65',
    trimShade: '#4a4641',
    shingleLit: '#3b2824',
    shingleShade: '#261a17',
    foundation: '#2a2b30',
  },
  brick_brown: {
    left: '#523e35',
    leftAlt: '#47352d',
    right: '#372822',
    rightAlt: '#2f221d',
    seam: '#241a16',
    roof: '#242321',
    roofAlt: '#2d2b28',
    trim: '#7a7064',
    trimShade: '#4f4840',
    shingleLit: '#362e29',
    shingleShade: '#241e1b',
    foundation: '#29292e',
  },
  concrete: {
    left: '#444852',
    leftAlt: '#3d414a',
    right: '#2d3038',
    rightAlt: '#272a31',
    seam: '#212329',
    roof: '#202228',
    roofAlt: '#282b32',
    trim: '#686e7a',
    trimShade: '#3e424a',
    shingleLit: '#353840',
    shingleShade: '#23252b',
    foundation: '#23262e',
  },
  limestone: {
    left: '#5c584e',
    leftAlt: '#524e45',
    right: '#3d3a33',
    rightAlt: '#34312b',
    seam: '#292722',
    roof: '#2b3036',
    roofAlt: '#343a42',
    trim: '#857f72',
    trimShade: '#545047',
    shingleLit: '#3e444d',
    shingleShade: '#282c33',
    foundation: '#302f2b',
  },
  glass_steel: {
    left: '#243547',
    leftAlt: '#2b4054',
    right: '#172330',
    rightAlt: '#1b2938',
    seam: '#384a5e',
    roof: '#1c222b',
    roofAlt: '#242c38',
    trim: '#526275',
    trimShade: '#2e3845',
    shingleLit: '#2c3947',
    shingleShade: '#1c252e',
    foundation: '#1c222b',
  },
  stucco_cream: {
    left: '#5e584b',
    leftAlt: '#554f43',
    right: '#3f3b32',
    rightAlt: '#38342c',
    seam: '#2e2b24',
    roof: '#2b2826',
    roofAlt: '#33302d',
    trim: '#7d776a',
    trimShade: '#4f4b42',
    shingleLit: '#42362d',
    shingleShade: '#2b231d',
    foundation: '#2d2f33',
  },
  stucco_sage: {
    left: '#3b4f41',
    leftAlt: '#344639',
    right: '#26342a',
    rightAlt: '#212d24',
    seam: '#1a241d',
    roof: '#242926',
    roofAlt: '#2c332e',
    trim: '#6e736b',
    trimShade: '#444a42',
    shingleLit: '#362e29',
    shingleShade: '#241e1b',
    foundation: '#292c2e',
  },
  stucco_slate: {
    left: '#3b4754',
    leftAlt: '#343f4a',
    right: '#262f38',
    rightAlt: '#212830',
    seam: '#1a2026',
    roof: '#23262b',
    roofAlt: '#2b2f36',
    trim: '#6d737d',
    trimShade: '#42474f',
    shingleLit: '#333840',
    shingleShade: '#21242b',
    foundation: '#272a30',
  },
  stucco_ochre: {
    left: '#594b34',
    leftAlt: '#4f422e',
    right: '#3b3121',
    rightAlt: '#332a1c',
    seam: '#292216',
    roof: '#292420',
    roofAlt: '#332d28',
    trim: '#7a705d',
    trimShade: '#4d463a',
    shingleLit: '#3d3027',
    shingleShade: '#29201a',
    foundation: '#2c2a29',
  },
  steel_siding: {
    left: '#393e47',
    leftAlt: '#31363e',
    right: '#24282e',
    rightAlt: '#1e2126',
    seam: '#191c21',
    roof: '#2a2e36',
    roofAlt: '#333842',
    trim: '#5b6270',
    trimShade: '#363b45',
    shingleLit: '#3a404a',
    shingleShade: '#262a30',
    foundation: '#212429',
  },
};

export function resolveBuildingMaterial(
  assetKey: string,
  zone: ZoneType,
  poi: PoiType | null,
  variant: number
): BuildingMaterialId {
  if (poi === 'courthouse' || poi === 'bank') return 'limestone';
  if (poi === 'precinct' || poi === 'studio' || assetKey.includes('downtown_tower') || assetKey.includes('downtown_plaza')) {
    return variant % 3 === 2 && !poi ? 'limestone' : 'glass_steel';
  }
  if (poi === 'clinic' || poi === 'transit_hub' || assetKey.includes('project_midrise_02') || assetKey.includes('courtyard')) {
    return 'concrete';
  }
  if (poi === 'factory' || poi === 'autoshop' || poi === 'stash_house' || assetKey.includes('industrial') || assetKey.includes('waterfront')) {
    return poi === 'factory' || poi === 'stash_house' ? (variant % 2 === 0 ? 'brick_red' : 'steel_siding') : 'steel_siding';
  }
  if (poi === 'diner' || poi === 'corner' || poi === 'home') {
    return variant % 2 === 0 ? 'brick_brown' : 'stucco_ochre';
  }
  if (poi === 'bar' || poi === 'barber' || poi === 'liquor' || poi === 'pawn' || poi === 'gym') {
    return variant % 2 === 0 ? 'brick_red' : 'brick_brown';
  }
  if (poi === 'mansion') {
    return variant % 2 === 0 ? 'stucco_cream' : 'limestone';
  }
  if (poi === 'gas_station' || poi === 'laundromat' || poi === 'strip_mall') {
    return variant % 2 === 0 ? 'concrete' : 'stucco_cream';
  }
  if (assetKey.includes('project_midrise_01') || zone === 'projects') {
    return variant === 1 ? 'brick_brown' : 'brick_red';
  }
  if (zone === 'hood') {
    return variant === 0 ? 'brick_red' : variant === 1 ? 'brick_brown' : variant === 2 ? 'stucco_ochre' : 'stucco_slate';
  }
  if (zone === 'suburbs') {
    return variant === 0 ? 'stucco_cream' : variant === 1 ? 'stucco_sage' : variant === 2 ? 'stucco_slate' : 'brick_brown';
  }
  if (zone === 'commercial') {
    return variant === 0 ? 'brick_brown' : variant === 1 ? 'stucco_ochre' : variant === 2 ? 'brick_red' : 'concrete';
  }
  if (zone === 'downtown') {
    return variant === 0 ? 'glass_steel' : variant === 1 ? 'limestone' : 'concrete';
  }
  return 'brick_brown';
}

function getPoiAwningColor(poi: PoiType | null, isFront: boolean): string | null {
  if (isFront) return '#4e7ea8';
  switch (poi) {
    case 'diner': return '#b84b3e';
    case 'barber': return '#9c3a44';
    case 'bar': return '#644899';
    case 'liquor': return '#8f3f67';
    case 'corner': return '#3c8559';
    case 'pawn': return '#a87d32';
    case 'strip_mall': return '#8a6c40';
    case 'laundromat': return '#487da3';
    case 'gas_station': return '#3d875a';
    case 'transit_hub': return '#4f7aa6';
    case 'home': return '#8c6b35';
    default: return null;
  }
}

export function getPixelBuildingSprite(key: PixelBuildingKey): PixelBuildingResult {
  const qH = Math.max(4, Math.min(48, Math.round(key.heightUnits)));
  const cacheId = [
    key.lod,
    key.assetKey,
    key.shape,
    key.zone,
    key.poi ?? 'none',
    qH,
    key.lotScale > 1.02 ? 1 : 0,
    key.variant & 3,
    key.timeOfDay,
    key.blackout ? 1 : 0,
    key.isPlayerOwned ? 1 : 0,
    key.upgradeLevel,
    key.isFront ? 1 : 0,
    key.isHome ? 1 : 0,
    key.hasGraffiti ? 1 : 0,
    key.gangPrimary ?? '',
    key.gangSecondary ?? '',
    key.showTurfFlag ? 1 : 0,
    key.hasMemorial ? 1 : 0,
    key.memorialColor ?? '',
  ].join(':');

  const cached = buildingCache.get(cacheId);
  if (cached) return cached;

  const isNear = key.lod === 'near';
  const s = isNear ? 2 : 1;
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W; // 64 or 32
  const baseH = w / 2; // 32 or 16
  const scaleRatio = key.lod === 'near' ? 1 : 0.5;

  const wallH = Math.max(isNear ? 6 : 3, Math.round(qH * scaleRatio));
  const topHeadroom = isNear ? 26 : 13; // extra pixels above roof for gables, penthouses, chimneys, water towers, flags
  const totalH = baseH + wallH + topHeadroom;
  const h = totalH;

  const canvas = makeCanvas(w, totalH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, baseH, totalH, roofCrownPx: topHeadroom, roofTopPx: topHeadroom };
  }

  const img = ctx.createImageData(w, totalH);
  const data = img.data;

  const matId = resolveBuildingMaterial(key.assetKey, key.zone, key.poi, key.variant);
  const pal = MATERIAL_PALETTES[matId];
  const v = key.variant & 3;
  const isLitTime = !key.blackout && (key.timeOfDay === 'dusk' || key.timeOfDay === 'night');

  // Isometric base footprint centered inside the ground tile diamond
  const cx = w / 2; // 32 near, 16 far
  const baseSpanRaw =
    key.shape === 'warehouse' || key.shape === 'plaza' || key.shape === 'courtyard'
      ? 22
      : key.shape === 'tower'
        ? 19
        : 20;
  const halfSpan = Math.min(w / 2 - 4 * s, Math.round((baseSpanRaw * (key.lotScale > 1.02 ? 1.06 : 1.0)) * scaleRatio));
  const baseBotY = totalH - Math.round((baseH - halfSpan) * 0.5) - 1;
  const baseCenterY = baseBotY - Math.round(halfSpan * 0.5);
  const roofCenterY = baseCenterY - wallH;

  // Helper to paint an extruded 2:1 isometric prism (reused for main body AND tower penthouse!)
  const drawIsoBlock = (
    bCenterX: number,
    bBaseBotY: number,
    bHalfSpan: number,
    bWallH: number,
    options: {
      isPenthouse?: boolean;
      flatRoof?: boolean;
      pavers?: boolean;
      courtyardCutout?: boolean;
      canopyAccent?: string | null;
    } = {}
  ) => {
    const bRoofCenterY = bBaseBotY - Math.round(bHalfSpan * 0.5) - bWallH;

    // 1) Left & Right walls
    for (let dx = -bHalfSpan; dx < bHalfSpan; dx++) {
      const px = bCenterX + dx;
      if (px < 0 || px >= w) continue;
      const isLeftFace = dx < 0;
      const distFromSpine = isLeftFace ? -dx - 1 : dx; // 0 at center spine, increases outward
      const rise = Math.floor(distFromSpine * 0.5);
      const yBot = bBaseBotY - rise;
      const yTop = yBot - bWallH;

      for (let py = yTop; py <= yBot; py++) {
        const floorY = yBot - py; // 0 = ground level, rises upward
        const hval = hash2(px, py, v * 17 + bWallH);
        let col = isLeftFace ? pal.left : pal.right;

        if (isNear) {
          if (floorY <= 1) {
            // Stone/concrete foundation course
            col = pal.foundation;
          } else if (py === yTop && !options.isPenthouse) {
            // Under-cornice trim shadow
            col = pal.trimShade;
          } else if (matId === 'brick_red' || matId === 'brick_brown') {
            if (floorY % 3 === 0) {
              col = isLeftFace ? pal.leftAlt : pal.rightAlt;
            } else if (((floorY + Math.floor(px / 2)) & 3) === 0) {
              col = isLeftFace ? pal.leftAlt : pal.rightAlt;
            }
            if ((hval & 31) === 0) col = pal.seam;
          } else if (matId === 'glass_steel') {
            const mullion = distFromSpine % 4 === 0;
            const spandrel = floorY % 6 === 0;
            if (mullion || spandrel) {
              col = pal.seam;
            } else {
              col = isLeftFace ? pal.leftAlt : pal.rightAlt;
            }
          } else if (matId === 'steel_siding') {
            if (distFromSpine % 2 === 0) {
              col = isLeftFace ? pal.leftAlt : pal.rightAlt;
            }
          } else if (matId === 'concrete' || matId === 'limestone') {
            if (floorY % 6 === 0) col = pal.seam;
            else if (distFromSpine % 7 === 0) col = isLeftFace ? pal.leftAlt : pal.rightAlt;
          } else {
            // Stucco / clapboard horizontal siding
            if (floorY % 3 === 0) col = isLeftFace ? pal.leftAlt : pal.rightAlt;
          }

          // Crisp front vertical corner highlight/shadow on spine
          if (distFromSpine === 0) {
            col = isLeftFace ? pal.trim : pal.seam;
          }
        } else {
          if (distFromSpine === 0) {
            col = isLeftFace ? pal.trimShade : pal.seam;
          }
        }

        setPx(data, w, h, px, py, col);
      }
    }

    // 2) Roof diamond
    const roofSpan = bHalfSpan;
    for (let ry = -Math.ceil(roofSpan * 0.5) - 1; ry <= Math.ceil(roofSpan * 0.5) + 1; ry++) {
      for (let rx = -roofSpan; rx <= roofSpan; rx++) {
        if (Math.abs(rx) + 2 * Math.abs(ry) > roofSpan) continue;
        const px = bCenterX + rx;
        const py = bRoofCenterY + ry;
        const edgeDist = roofSpan - (Math.abs(rx) + 2 * Math.abs(ry));

        let col = pal.roof;
        if (options.courtyardCutout && Math.abs(rx) + 2 * Math.abs(ry) <= Math.round(roofSpan * 0.44)) {
          col = '#121318';
        } else if (edgeDist <= (isNear ? 2 : 1)) {
          // Raised parapet coping rim
          if (options.canopyAccent && edgeDist <= 1 && (ry > 0 || rx < 0)) {
            col = options.canopyAccent;
          } else if (key.isPlayerOwned && key.upgradeLevel >= 3 && !options.isPenthouse) {
            col = rx < 0 || ry < 0 ? '#c8963e' : '#7a5d29';
          } else {
            col = rx + ry < 0 ? pal.trim : pal.trimShade;
          }
        } else if (isNear) {
          const hval = hash2(px, py, v * 23);
          if (key.shape === 'warehouse' && (rx + ry) % 4 === 0) {
            col = pal.roofAlt;
          } else if ((hval & 7) === 0) {
            col = pal.roofAlt;
          }
        }
        setPx(data, w, h, px, py, col);
      }
    }

    return bRoofCenterY;
  };

  // Draw ground cast shadow slightly to SE
  for (let rx = -halfSpan; rx <= halfSpan + 2 * s; rx++) {
    for (let ry = -Math.ceil(halfSpan * 0.5); ry <= Math.ceil(halfSpan * 0.5) + s; ry++) {
      if (Math.abs(rx - s) + 2 * Math.abs(ry - s) <= halfSpan) {
        const px = cx + rx;
        const py = baseCenterY + ry;
        if (py > baseCenterY) {
          setPx(data, w, h, px, py, '#0e1014', 180);
        }
      }
    }
  }

  // Draw main building block
  const plazaAccent =
    key.shape === 'plaza' && (key.poi === 'gas_station' || key.poi === 'transit_hub')
      ? key.poi === 'gas_station'
        ? '#4fb477'
        : '#6fa2d4'
      : null;

  let highestRoofY = drawIsoBlock(cx, baseBotY, halfSpan, wallH, {
    courtyardCutout: key.shape === 'courtyard',
    canopyAccent: plazaAccent,
  });
  let flagAnchorRoofY = highestRoofY;

  // Pitched gable roof for houses / duplexes / mansions
  if (key.shape === 'gable') {
    const gableH = isNear ? 8 : 4;
    const ridgeTopY = highestRoofY - gableH;
    const flagDistX = Math.round(halfSpan * 0.35);
    const flagLift = Math.round((gableH * Math.max(0, halfSpan - flagDistX)) / Math.max(1, halfSpan));
    flagAnchorRoofY = highestRoofY - Math.min(flagLift, gableH);

    for (let rx = -halfSpan; rx <= halfSpan; rx++) {
      const px = cx + rx;
      const distX = Math.abs(rx);
      const maxSpanY = Math.floor((halfSpan - distX) * 0.5);
      for (let ry = -maxSpanY; ry <= maxSpanY; ry++) {
        const distFromEdge = Math.min(halfSpan - distX - 2 * Math.abs(ry), halfSpan);
        const liftFromSide = Math.round((gableH * (halfSpan - distX)) / Math.max(1, halfSpan));
        const py = highestRoofY + ry - Math.min(liftFromSide, gableH);
        const isLitSlope = rx < 0;
        const shingleCol =
          distX <= 1
            ? pal.trim
            : isLitSlope
              ? ((px + py) % 3 === 0 ? pal.trimShade : pal.shingleLit)
              : pal.shingleShade;
        if (distFromEdge >= 0) {
          setPx(data, w, h, px, py, shingleCol);
        }
      }
      // Fill front triangular masonry gable face beneath slope
      const liftFront = Math.round((gableH * (halfSpan - distX)) / Math.max(1, halfSpan));
      const eaveY = highestRoofY + Math.floor((halfSpan - distX) * 0.5);
      const slopeY = eaveY - liftFront;
      for (let gy = slopeY + 1; gy <= eaveY; gy++) {
        setPx(data, w, h, px, gy, rx < 0 ? pal.left : pal.right);
      }
    }
    // Brick chimney stack
    const chX = cx + (v % 2 === 0 ? -4 * s : 3 * s);
    const chTop = ridgeTopY - (isNear ? 3 : 1);
    for (let cy2 = chTop; cy2 <= chTop + (isNear ? 5 : 2); cy2++) {
      setPx(data, w, h, chX, cy2, '#5c2e28');
      if (isNear) setPx(data, w, h, chX + 1, cy2, '#381b17');
    }
    highestRoofY = chTop;
  }

  // Stepped penthouse crown for towers
  if (key.shape === 'tower') {
    const pSpan = Math.max(isNear ? 10 : 5, Math.round(halfSpan * 0.56));
    const pWallH = Math.max(isNear ? 5 : 3, Math.round(wallH * 0.24));
    const pBaseBotY = highestRoofY + Math.round(pSpan * 0.5);
    highestRoofY = drawIsoBlock(cx, pBaseBotY, pSpan, pWallH, { isPenthouse: true });
    flagAnchorRoofY = highestRoofY;

    // Spire / elevator mast on tall towers
    if (isNear) {
      const mastH = key.poi === 'precinct' ? 5 : 7;
      for (let my = 1; my <= mastH; my++) {
        setPx(data, w, h, cx, highestRoofY - my, my === mastH ? '#9ea6b5' : '#4a5260');
      }
      highestRoofY -= mastH;
    }
  }

  // Rooftop furniture (HVAC, water tower, clinic cross, swimming pool)
  if (isNear && key.shape !== 'gable' && key.shape !== 'courtyard') {
    if (key.poi === 'clinic') {
      // Crisp red medical cross on roof center
      for (let k = -2; k <= 2; k++) {
        setPx(data, w, h, cx + k, highestRoofY, '#e05a5a');
        setPx(data, w, h, cx, highestRoofY + Math.round(k * 0.5), '#e05a5a');
      }
    } else if ((key.zone === 'projects' || key.zone === 'hood') && v === 0 && wallH >= 12) {
      // Classic NYC-style rooftop wooden water tower on stilts
      const wtX = cx - 4;
      const wtBaseY = highestRoofY - 1;
      setPx(data, w, h, wtX, wtBaseY, '#3a3d45');
      setPx(data, w, h, wtX + 3, wtBaseY, '#3a3d45');
      for (let wy = 1; wy <= 4; wy++) {
        for (let wx = 0; wx <= 3; wx++) {
          setPx(data, w, h, wtX + wx, wtBaseY - wy, wx < 2 ? '#5c4330' : '#3d2c1e');
        }
      }
      setPx(data, w, h, wtX + 1, wtBaseY - 5, '#42464f');
      setPx(data, w, h, wtX + 2, wtBaseY - 5, '#2b2e36');
    } else if (key.shape === 'box' || key.shape === 'warehouse' || key.shape === 'plaza') {
      // Steel HVAC chiller box
      const hx = cx + (v % 2 === 0 ? 2 : -5);
      const hy = highestRoofY;
      for (let dy = -2; dy <= 0; dy++) {
        for (let dx = 0; dx <= 3; dx++) {
          setPx(data, w, h, hx + dx, hy + dy, dy === -2 ? '#616875' : dx < 2 ? '#454b57' : '#2c3038');
        }
      }
    }
  }

  // Mansion pool terrace hint
  if (isNear && key.poi === 'mansion') {
    for (let px = cx + 8; px <= cx + 15; px++) {
      setPx(data, w, h, px, baseBotY - 2, '#3b8fb8');
      setPx(data, w, h, px, baseBotY - 1, '#2c6f91');
    }
  }

  // 3) Modular Facade Windows & Storefronts
  const paintWallWindows = (
    bCenterX: number,
    bBaseBotY: number,
    bHalfSpan: number,
    bWallH: number
  ) => {
    const floorStep = isNear ? 5 : 3;
    const winStartY = isNear ? 5 : 2;
    const colStep = isNear ? 4 : 3;

    // Upper floor apartment/office windows
    for (let floorBase = winStartY; floorBase <= bWallH - (isNear ? 3 : 2); floorBase += floorStep) {
      for (let side = -1; side <= 1; side += 2) {
        const isLeft = side < 0;
        for (let d = isNear ? 3 : 2; d <= bHalfSpan - (isNear ? 3 : 2); d += colStep) {
          const wx = isLeft ? bCenterX - 1 - d : bCenterX + d;
          const rise = Math.floor(d * 0.5);
          const wy = bBaseBotY - rise - floorBase;
          const wh = hash2(wx, floorBase, v * 19 + (key.zone.charCodeAt(0) || 7));

          let winCol = isLeft ? '#233242' : '#18232e';
          if (isLitTime) {
            const litChance = key.zone === 'downtown' ? (wh % 3 !== 0) : (wh % 2 === 0);
            if (litChance) {
              if (matId === 'glass_steel') {
                winCol = isLeft ? '#9ec6e8' : '#739bbd';
              } else {
                winCol = isLeft ? '#e6ba65' : '#bf8f3d';
              }
            } else {
              winCol = '#141922';
            }
          } else if (key.blackout) {
            winCol = '#11141c';
          }

          if (isNear) {
            setPx(data, w, h, wx, wy, winCol);
            setPx(data, w, h, wx, wy - 1, winCol);
            if (matId !== 'glass_steel') {
              // Stone sill pixel below window
              setPx(data, w, h, wx, wy + 1, isLeft ? pal.trim : pal.trimShade);
            }
            // Occasional tiny AC box on hood/project windows
            if ((key.zone === 'hood' || key.zone === 'projects') && isLeft && (wh & 15) === 0) {
              setPx(data, w, h, wx, wy + 1, '#79818f');
            }
          } else {
            setPx(data, w, h, wx, wy, winCol);
          }
        }
      }
    }

    // Ground Floor Storefront / Stoop / Bay Door (near LOD)
    if (isNear && bWallH >= 7) {
      const awningCol = getPoiAwningColor(key.poi, key.isFront);
      if (awningCol || key.zone === 'commercial') {
        const ac = awningCol ?? '#755c3c';
        // Shop display glass + fabric awning on front-left ground level
        for (let d = 3; d <= Math.min(bHalfSpan - 3, 13); d++) {
          const wx = bCenterX - 1 - d;
          const yGround = bBaseBotY - Math.floor(d * 0.5);
          const shopGlass = isLitTime ? '#dea852' : key.blackout ? '#13161c' : '#314759';
          setPx(data, w, h, wx, yGround - 2, shopGlass);
          setPx(data, w, h, wx, yGround - 3, shopGlass);
          setPx(data, w, h, wx, yGround - 4, d % 2 === 0 ? ac : pal.trim);
        }
      } else if (key.shape === 'warehouse' || key.poi === 'autoshop') {
        // Corrugated loading bay door
        for (let d = 4; d <= 10; d++) {
          const wx = bCenterX - 1 - d;
          const yGround = bBaseBotY - Math.floor(d * 0.5);
          for (let dy = 1; dy <= 4; dy++) {
            setPx(data, w, h, wx, yGround - dy, dy % 2 === 0 ? '#4d535e' : '#353a42');
          }
        }
      } else {
        // Concrete stoop & framed front doorway
        const dx = bCenterX - 5;
        const yGround = bBaseBotY - 2;
        setPx(data, w, h, dx, yGround, '#78736a');
        setPx(data, w, h, dx - 1, yGround, '#78736a');
        setPx(data, w, h, dx, yGround - 1, '#191b22');
        setPx(data, w, h, dx - 1, yGround - 1, '#191b22');
        setPx(data, w, h, dx, yGround - 2, '#191b22');
        setPx(data, w, h, dx - 1, yGround - 2, '#191b22');
        setPx(data, w, h, dx, yGround - 3, isLitTime ? '#e6ba65' : pal.trim);
      }

      // Upgrade L1 security shutter / camera box
      if (key.isPlayerOwned && key.upgradeLevel >= 1) {
        const sx = bCenterX + 3;
        const yS = bBaseBotY - 2;
        setPx(data, w, h, sx, yS - 2, '#8b93a1');
        setPx(data, w, h, sx + 1, yS - 2, '#5c6370');
        setPx(data, w, h, sx, yS - 3, '#c7ccd6');
      }
    }
  };

  paintWallWindows(cx, baseBotY, halfSpan, wallH);

  // 4) Gang Turf Graffiti Tags & Alley Murals (never paints over whole wall!)
  if (key.hasGraffiti && key.gangPrimary) {
    const g1 = key.gangPrimary;
    const g2 = key.gangSecondary || g1;
    if (isNear) {
      // Street-level spray-paint tag cluster along lower masonry
      const tagStart = 4;
      const tagLen = key.zone === 'projects' || key.shape === 'warehouse' ? 7 : 5;
      for (let i = 0; i < tagLen; i++) {
        const d = tagStart + i;
        const gx = cx + 2 + d; // lower right side alley wall
        const gy = baseBotY - Math.floor(d * 0.5) - 2;
        setPx(data, w, h, gx, gy, i % 2 === 0 ? g1 : g2);
        if (i > 0 && i < tagLen - 1) {
          setPx(data, w, h, gx, gy - 1, i % 3 === 0 ? g2 : g1);
        }
      }
    } else {
      setPx(data, w, h, cx + 3, baseBotY - 3, g1);
      setPx(data, w, h, cx + 4, baseBotY - 3, g2);
    }
  }

  // 4b) Street Memorial Mural ("R.I.P." Brick Wall Tribute + Sidewalk Candles/Flowers)
  if (key.hasMemorial) {
    const mCol = key.memorialColor || '#d6a754';
    if (isNear) {
      // Painted mural canvas on lower front-right/alley masonry so it never hides shop doorway
      const mStart = 3;
      const mLen = 7;
      for (let i = 0; i < mLen; i++) {
        const d = mStart + i;
        const mx = cx + 1 + d;
        const yFloor = baseBotY - Math.floor(d * 0.5);
        // Painted plaster backdrop (4px tall)
        for (let my = 2; my <= 6; my++) {
          const isBorder = i === 0 || i === mLen - 1 || my === 2 || my === 6;
          setPx(data, w, h, mx, yFloor - my, isBorder ? mCol : '#dfd7c5');
        }
        // Center silhouette portrait + halo inside mural frame
        if (i === 3) {
          setPx(data, w, h, mx, yFloor - 3, '#23252d');
          setPx(data, w, h, mx, yFloor - 4, '#2b2d38');
          setPx(data, w, h, mx, yFloor - 5, '#d6a754'); // halo crown
        } else if (i === 2 || i === 4) {
          setPx(data, w, h, mx, yFloor - 3, '#23252d');
        }
        // Sidewalk flowers & candle shrine along curb base
        if (i % 2 === 1) {
          setPx(data, w, h, mx, yFloor, i === 3 ? '#f0c762' : '#c94c5b');
        }
      }
      // Subtle extra wax candle cluster near front corner
      setPx(data, w, h, cx + 1, baseBotY, '#e6ba65');
      setPx(data, w, h, cx + 2, baseBotY - 1, '#c94c5b');
    } else {
      setPx(data, w, h, cx + 2, baseBotY - 2, mCol);
      setPx(data, w, h, cx + 3, baseBotY - 2, '#dfd7c5');
      setPx(data, w, h, cx + 2, baseBotY - 1, '#e6ba65');
    }
  }

  // 5) Rooftop Flags: Player Owned Emerald/Gold Banner OR Gang Turf Pennant
  const drawRooftopFlag = (fx: number, fy: number, c1: string, c2: string) => {
    const mastH = isNear ? 6 : 3;
    for (let y = 0; y < mastH; y++) {
      setPx(data, w, h, fx, fy - y, '#6e7685');
    }
    if (isNear) {
      setPx(data, w, h, fx + 1, fy - mastH + 1, c1);
      setPx(data, w, h, fx + 2, fy - mastH + 1, c1);
      setPx(data, w, h, fx + 3, fy - mastH + 1, c2);
      setPx(data, w, h, fx + 1, fy - mastH + 2, c2);
      setPx(data, w, h, fx + 2, fy - mastH + 2, c1);
    } else {
      setPx(data, w, h, fx + 1, fy - mastH + 1, c1);
      setPx(data, w, h, fx + 2, fy - mastH + 1, c2);
    }
    highestRoofY = Math.min(highestRoofY, fy - mastH);
  };

  const roofCrownPx = Math.max(0, highestRoofY);

  if (key.isPlayerOwned) {
    const flagOffset = key.shape === 'tower' ? Math.round(halfSpan * 0.24) : Math.round(halfSpan * 0.35);
    drawRooftopFlag(cx - flagOffset, flagAnchorRoofY + 1, '#4fb477', '#d6a754');
  } else if (key.showTurfFlag && key.gangPrimary) {
    const flagOffset = key.shape === 'tower' ? Math.round(halfSpan * 0.24) : Math.round(halfSpan * 0.35);
    drawRooftopFlag(cx + flagOffset, flagAnchorRoofY + 1, key.gangPrimary, key.gangSecondary || key.gangPrimary);
  }

  ctx.putImageData(img, 0, 0);
  const result: PixelBuildingResult = {
    canvas,
    baseH,
    totalH,
    roofCrownPx,
    roofTopPx: Math.max(0, highestRoofY),
  };
  buildingCache.set(cacheId, result);
  return result;
}
