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
import type { CityBiome, PoiType, ZoneType } from './types';
import { bayer01, mixHex, parseHexRgb, shiftHexRgb } from './pixelCityFx';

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
  | 'steel_siding'
  | 'terracotta'
  | 'adobe_sand'
  | 'coral_stucco'
  | 'seafoam_stucco'
  | 'bleached_drift';

export const ALL_BUILDING_MATERIAL_IDS: readonly BuildingMaterialId[] = [
  'brick_red',
  'brick_brown',
  'concrete',
  'limestone',
  'glass_steel',
  'stucco_cream',
  'stucco_sage',
  'stucco_slate',
  'stucco_ochre',
  'steel_siding',
  'terracotta',
  'adobe_sand',
  'coral_stucco',
  'seafoam_stucco',
  'bleached_drift',
] as const;

export interface PixelBuildingKey {
  assetKey: string;
  shape: ProceduralShape;
  zone: ZoneType;
  poi: PoiType | null;
  cityBiome?: CityBiome;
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
  lightingAo?: boolean;
  lod: PixelRoadLod;
}

export interface PixelBuildingResult {
  canvas: HTMLCanvasElement;
  emissiveCanvas?: HTMLCanvasElement;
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

/** Blends an additive emissive glow pixel keeping the brighter alpha/channel value. */
function addEmissivePx(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  hex: string,
  alpha: number
): void {
  if (x < 0 || y < 0 || x >= w || y >= h || alpha <= 0) return;
  const [r, g, b] = parseHexRgb(hex);
  const idx = (y * w + x) * 4;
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

/**
 * Derives true three-plane directional lighting from a fixed upper-left sun:
 *  - Roof / Top plane: brightest, warm sunlit stone lift (high zoomed-out legibility)
 *  - Left wall plane: mid-lit, gently warm
 *  - Right wall plane: deep cool-shifted shadow plane for crisp 3D volume
 */
function buildDirectionalPalette(base: MaterialPalette, lightingAo: boolean): MaterialPalette {
  if (!lightingAo) return base;
  const roofBase = mixHex(base.left, base.trim, 0.42);
  const roofLit = shiftHexRgb(roofBase, 22, 20, 14);
  const roofAlt = shiftHexRgb(roofLit, -11, -10, -8);
  const leftLit = shiftHexRgb(base.left, 18, 15, 10);
  const leftAlt = shiftHexRgb(base.leftAlt, 14, 12, 8);
  const rightCool = shiftHexRgb(mixHex(base.right, '#121c30', 0.24), -2, 0, 8);
  const rightCoolAlt = shiftHexRgb(mixHex(base.rightAlt, '#0f1829', 0.26), -3, -1, 7);
  const trimLit = shiftHexRgb(base.trim, 32, 28, 20);
  const trimShade = shiftHexRgb(mixHex(base.trimShade, '#161f33', 0.25), -2, 0, 6);
  const shingleLit = shiftHexRgb(mixHex(base.shingleLit, base.trim, 0.24), 24, 20, 14);
  const shingleShade = shiftHexRgb(mixHex(base.shingleShade, '#11192b', 0.28), -2, 0, 7);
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
    shingleLit,
    shingleShade,
    foundation: foundationAo,
  };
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
  terracotta: {
    left: '#8c4c36',
    leftAlt: '#7e432f',
    right: '#5e3022',
    rightAlt: '#52291d',
    seam: '#3d1e15',
    roof: '#472c24',
    roofAlt: '#56362c',
    trim: '#9e8d7d',
    trimShade: '#695c51',
    shingleLit: '#703d2c',
    shingleShade: '#4a271c',
    foundation: '#3b332e',
  },
  adobe_sand: {
    left: '#8f7756',
    leftAlt: '#826b4c',
    right: '#615038',
    rightAlt: '#544530',
    seam: '#403424',
    roof: '#4f4434',
    roofAlt: '#5d503e',
    trim: '#aba08b',
    trimShade: '#706858',
    shingleLit: '#75593f',
    shingleShade: '#4f3b29',
    foundation: '#423b31',
  },
  coral_stucco: {
    left: '#8c5c50',
    leftAlt: '#7e5247',
    right: '#5e3d35',
    rightAlt: '#52352e',
    seam: '#3d2621',
    roof: '#473632',
    roofAlt: '#57423d',
    trim: '#a69890',
    trimShade: '#6e635d',
    shingleLit: '#6e473e',
    shingleShade: '#4a2e28',
    foundation: '#3d3432',
  },
  seafoam_stucco: {
    left: '#5b7a73',
    leftAlt: '#516d67',
    right: '#3a504b',
    rightAlt: '#324540',
    seam: '#24332f',
    roof: '#313d3b',
    roofAlt: '#3c4a47',
    trim: '#a0a6a1',
    trimShade: '#686e69',
    shingleLit: '#485f5b',
    shingleShade: '#2e3e3b',
    foundation: '#313636',
  },
  bleached_drift: {
    left: '#8f887a',
    leftAlt: '#827b6e',
    right: '#635d53',
    rightAlt: '#565148',
    seam: '#423e36',
    roof: '#3d4248',
    roofAlt: '#4a5058',
    trim: '#aba69c',
    trimShade: '#706c65',
    shingleLit: '#515862',
    shingleShade: '#343940',
    foundation: '#383836',
  },
};

export function resolveBuildingMaterial(
  assetKey: string,
  zone: ZoneType,
  poi: PoiType | null,
  variant: number,
  cityBiome: CityBiome = 'temperate'
): BuildingMaterialId {
  const v = variant & 3;
  // Architectural landmarks & iconic civic/service structures
  if (assetKey.includes('parking_deck')) {
    return cityBiome === 'desert' && v === 3 ? 'bleached_drift' : 'concrete';
  }
  if (assetKey.includes('art_deco')) {
    if (cityBiome === 'desert') return v === 0 ? 'adobe_sand' : v === 1 ? 'terracotta' : v === 2 ? 'bleached_drift' : 'limestone';
    if (cityBiome === 'coastal') return v === 0 ? 'bleached_drift' : v === 1 ? 'seafoam_stucco' : v === 2 ? 'coral_stucco' : 'limestone';
    return v === 0 ? 'limestone' : v === 1 ? 'bleached_drift' : v === 2 ? 'terracotta' : 'adobe_sand';
  }
  if (assetKey.includes('church_steeple') || assetKey.includes('clocktower')) {
    if (cityBiome === 'desert') return v % 2 === 0 ? 'adobe_sand' : 'terracotta';
    if (cityBiome === 'coastal') return v % 2 === 0 ? 'bleached_drift' : 'coral_stucco';
    return v === 0 ? 'limestone' : v === 1 ? 'bleached_drift' : v === 2 ? 'brick_red' : 'adobe_sand';
  }
  if (assetKey.includes('corner_bodega')) {
    if (cityBiome === 'desert') return v % 2 === 0 ? 'terracotta' : 'adobe_sand';
    if (cityBiome === 'coastal') return v % 2 === 0 ? 'coral_stucco' : 'seafoam_stucco';
    if (cityBiome === 'mixed') return v === 0 ? 'terracotta' : v === 1 ? 'seafoam_stucco' : v === 2 ? 'brick_red' : 'coral_stucco';
    return v === 0 ? 'brick_red' : v === 1 ? 'brick_brown' : v === 2 ? 'terracotta' : 'stucco_ochre';
  }
  if (poi === 'courthouse' || poi === 'bank') return 'limestone';
  if (poi === 'precinct' || poi === 'studio' || assetKey.includes('downtown_tower') || assetKey.includes('downtown_plaza')) {
    if (cityBiome === 'desert' && !poi && v === 2) return 'bleached_drift';
    if (cityBiome === 'coastal' && !poi && v === 2) return 'seafoam_stucco';
    return v % 3 === 2 && !poi ? 'limestone' : 'glass_steel';
  }
  if (poi === 'clinic' || poi === 'transit_hub' || poi === 'rail_stop' || assetKey.includes('project_midrise_02') || assetKey.includes('courtyard')) {
    return cityBiome === 'desert' && !poi && v === 3 ? 'adobe_sand' : 'concrete';
  }
  if (poi === 'factory' || poi === 'autoshop' || poi === 'stash_house' || assetKey.includes('industrial') || assetKey.includes('waterfront')) {
    return poi === 'factory' || poi === 'stash_house' ? (v % 2 === 0 ? 'brick_red' : 'steel_siding') : 'steel_siding';
  }
  if (poi === 'diner' || poi === 'corner' || poi === 'home') {
    if (cityBiome === 'desert') return v % 2 === 0 ? 'terracotta' : 'adobe_sand';
    if (cityBiome === 'coastal') return v % 2 === 0 ? 'coral_stucco' : 'seafoam_stucco';
    return v % 2 === 0 ? 'brick_brown' : 'stucco_ochre';
  }
  if (poi === 'bar' || poi === 'barber' || poi === 'liquor' || poi === 'pawn' || poi === 'gym') {
    if (cityBiome === 'desert') return v % 2 === 0 ? 'terracotta' : 'brick_brown';
    if (cityBiome === 'coastal') return v % 2 === 0 ? 'coral_stucco' : 'brick_brown';
    return v % 2 === 0 ? 'brick_red' : 'brick_brown';
  }
  if (poi === 'mansion') {
    if (cityBiome === 'desert') return v % 2 === 0 ? 'bleached_drift' : 'adobe_sand';
    if (cityBiome === 'coastal') return v % 2 === 0 ? 'bleached_drift' : 'coral_stucco';
    return v % 2 === 0 ? 'stucco_cream' : 'limestone';
  }
  if (poi === 'gas_station' || poi === 'laundromat' || poi === 'strip_mall') {
    if (cityBiome === 'desert') return v % 2 === 0 ? 'bleached_drift' : 'adobe_sand';
    if (cityBiome === 'coastal') return v % 2 === 0 ? 'bleached_drift' : 'seafoam_stucco';
    return v % 2 === 0 ? 'concrete' : 'stucco_cream';
  }

  // Biome-weighted zone material pools
  if (cityBiome === 'desert') {
    if (zone === 'projects') return v === 0 ? 'terracotta' : v === 1 ? 'adobe_sand' : v === 2 ? 'brick_brown' : 'concrete';
    if (zone === 'hood') return v === 0 ? 'adobe_sand' : v === 1 ? 'terracotta' : v === 2 ? 'stucco_ochre' : 'coral_stucco';
    if (zone === 'suburbs') return v === 0 ? 'adobe_sand' : v === 1 ? 'bleached_drift' : v === 2 ? 'terracotta' : 'stucco_cream';
    if (zone === 'commercial') return v === 0 ? 'terracotta' : v === 1 ? 'adobe_sand' : v === 2 ? 'stucco_ochre' : 'coral_stucco';
    if (zone === 'downtown') return v === 0 ? 'glass_steel' : v === 1 ? 'bleached_drift' : v === 2 ? 'adobe_sand' : 'limestone';
  }
  if (cityBiome === 'coastal') {
    if (zone === 'projects') return v === 0 ? 'bleached_drift' : v === 1 ? 'seafoam_stucco' : v === 2 ? 'coral_stucco' : 'concrete';
    if (zone === 'hood') return v === 0 ? 'seafoam_stucco' : v === 1 ? 'coral_stucco' : v === 2 ? 'bleached_drift' : 'stucco_cream';
    if (zone === 'suburbs') return v === 0 ? 'seafoam_stucco' : v === 1 ? 'bleached_drift' : v === 2 ? 'coral_stucco' : 'stucco_cream';
    if (zone === 'commercial') return v === 0 ? 'coral_stucco' : v === 1 ? 'seafoam_stucco' : v === 2 ? 'bleached_drift' : 'stucco_cream';
    if (zone === 'downtown') return v === 0 ? 'glass_steel' : v === 1 ? 'bleached_drift' : v === 2 ? 'seafoam_stucco' : 'limestone';
  }
  if (cityBiome === 'mixed') {
    if (zone === 'projects') return v === 0 ? 'brick_red' : v === 1 ? 'terracotta' : v === 2 ? 'brick_brown' : 'concrete';
    if (zone === 'hood') return v === 0 ? 'brick_red' : v === 1 ? 'terracotta' : v === 2 ? 'seafoam_stucco' : 'stucco_ochre';
    if (zone === 'suburbs') return v === 0 ? 'adobe_sand' : v === 1 ? 'seafoam_stucco' : v === 2 ? 'bleached_drift' : 'stucco_sage';
    if (zone === 'commercial') return v === 0 ? 'coral_stucco' : v === 1 ? 'brick_brown' : v === 2 ? 'terracotta' : 'stucco_ochre';
    if (zone === 'downtown') return v === 0 ? 'glass_steel' : v === 1 ? 'limestone' : v === 2 ? 'bleached_drift' : 'concrete';
  }

  if (assetKey.includes('project_midrise_01') || zone === 'projects') {
    return v === 1 ? 'brick_brown' : 'brick_red';
  }
  if (zone === 'hood') {
    return v === 0 ? 'brick_red' : v === 1 ? 'brick_brown' : v === 2 ? 'stucco_ochre' : 'terracotta';
  }
  if (zone === 'suburbs') {
    return v === 0 ? 'stucco_cream' : v === 1 ? 'stucco_sage' : v === 2 ? 'stucco_slate' : 'bleached_drift';
  }
  if (zone === 'commercial') {
    return v === 0 ? 'brick_brown' : v === 1 ? 'stucco_ochre' : v === 2 ? 'brick_red' : 'concrete';
  }
  if (zone === 'downtown') {
    return v === 0 ? 'glass_steel' : v === 1 ? 'limestone' : 'concrete';
  }
  return 'brick_brown';
}

function getPoiAwningColor(poi: PoiType | null, isFront: boolean): string | null {
  if (isFront) return '#4e7ea8';
  switch (poi) {
    case 'diner': return '#b84b3e';
    case 'barber': return '#9c3a44';
    case 'bar': return '#644899';
    case 'strip_club': return '#a8246e';
    case 'nightclub': return '#1c6396';
    case 'liquor': return '#8f3f67';
    case 'corner': return '#3c8559';
    case 'pawn': return '#a87d32';
    case 'strip_mall': return '#8a6c40';
    case 'laundromat': return '#487da3';
    case 'gas_station': return '#3d875a';
    case 'transit_hub': return '#4f7aa6';
    case 'rail_stop': return '#b88b3a';
    case 'home': return '#8c6b35';
    default: return null;
  }
}

export function getPixelBuildingSprite(key: PixelBuildingKey): PixelBuildingResult {
  const qH = Math.max(4, Math.min(48, Math.round(key.heightUnits)));
  const lightingAo = key.lightingAo !== false;
  const cacheId = [
    key.lod,
    key.assetKey,
    key.shape,
    key.zone,
    key.poi ?? 'none',
    key.cityBiome ?? 'temperate',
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
    lightingAo ? 1 : 0,
  ].join(':');

  const cached = buildingCache.get(cacheId);
  if (cached) return cached;

  const isNear = key.lod === 'near';
  const s = isNear ? 2 : 1;
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W; // 64 or 32
  const baseH = w / 2; // 32 or 16
  const scaleRatio = key.lod === 'near' ? 1 : 0.5;

  const isArtDeco = key.assetKey.includes('art_deco');
  const isParkingDeck = key.assetKey.includes('parking_deck');
  const isChurchSteeple = key.assetKey.includes('church_steeple');
  const isClocktower = key.assetKey.includes('clocktower');
  const isGasStation = key.poi === 'gas_station' || key.assetKey.includes('gas_station');
  const isCornerBodega = key.assetKey.includes('corner_bodega');
  const isBoathouse = key.assetKey.includes('waterfront_boathouse');
  const isContainerLot = key.assetKey.includes('waterfront_container');
  const isCourthouse = key.poi === 'courthouse' || key.assetKey.includes('courthouse');
  const isBank = key.poi === 'bank' || key.assetKey.includes('bank_civic');
  const isClinic = key.poi === 'clinic' || key.assetKey.includes('clinic_medical');
  const isMansion = key.poi === 'mansion' || key.assetKey.includes('mansion');
  const isDiner = key.poi === 'diner' || key.assetKey.includes('restaurant_diner');
  const isBar = key.poi === 'bar' || key.assetKey.includes('bar_lounge');
  const isStripClub = key.poi === 'strip_club' || key.assetKey.includes('strip_club');
  const isNightclub = key.poi === 'nightclub' || key.assetKey.includes('nightclub');
  const isLiquor = key.poi === 'liquor' || key.assetKey.includes('liquor_store');
  const isLaundromat = key.poi === 'laundromat' || key.assetKey.includes('laundromat');
  const isAutoShop = key.poi === 'autoshop' || key.assetKey.includes('autoshop');
  const isPawn = key.poi === 'pawn' || key.assetKey.includes('pawn_shop');
  const isGym = key.poi === 'gym' || key.assetKey.includes('gym_boxing');
  const isStudio = key.poi === 'studio' || key.assetKey.includes('studio_rec');
  const isBarber = key.poi === 'barber' || key.assetKey.includes('barber_shop');
  const isTallLandmark = isArtDeco || isChurchSteeple || isClocktower || isCourthouse;

  const wallH = Math.max(
    isNear ? 6 : 3,
    isGasStation || isContainerLot
      ? Math.round((isNear ? 12 : 6))
      : Math.round(qH * scaleRatio)
  );
  const topHeadroom = isTallLandmark ? (isNear ? 38 : 19) : (isNear ? 26 : 13); // extra pixels for spires, domes, belfries, flags
  const totalH = baseH + wallH + topHeadroom;
  const h = totalH;

  const canvas = makeCanvas(w, totalH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, baseH, totalH, roofCrownPx: topHeadroom, roofTopPx: topHeadroom };
  }

  const img = ctx.createImageData(w, totalH);
  const data = img.data;

  const matId = resolveBuildingMaterial(key.assetKey, key.zone, key.poi, key.variant, key.cityBiome ?? 'temperate');
  const pal = buildDirectionalPalette(MATERIAL_PALETTES[matId], lightingAo);
  const v = key.variant & 3;
  const isLitTime = !key.blackout && (key.timeOfDay === 'dusk' || key.timeOfDay === 'night');
  const emCanvas = isLitTime ? makeCanvas(w, totalH) : undefined;
  const emCtx = emCanvas ? emCanvas.getContext('2d') : null;
  const emImg = emCtx ? emCtx.createImageData(w, totalH) : null;
  const emData = emImg ? emImg.data : null;

  const emitWindowGlow = (wx: number, wy: number, glowHex: string, coreAlpha: number, haloAlpha: number) => {
    if (!emData) return;
    addEmissivePx(emData, w, h, wx, wy, glowHex, coreAlpha);
    addEmissivePx(emData, w, h, wx - 1, wy, glowHex, haloAlpha);
    addEmissivePx(emData, w, h, wx + 1, wy, glowHex, haloAlpha);
    addEmissivePx(emData, w, h, wx, wy - 1, glowHex, haloAlpha * 0.8);
    addEmissivePx(emData, w, h, wx, wy + 1, glowHex, haloAlpha * 0.9);
    if (isNear) {
      addEmissivePx(emData, w, h, wx - 1, wy + 1, glowHex, haloAlpha * 0.45);
      addEmissivePx(emData, w, h, wx + 1, wy + 1, glowHex, haloAlpha * 0.45);
    }
  };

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

      for (let py = yTop - 1; py <= yBot; py++) {
        const floorY = yBot - py; // 0 = ground level, rises upward
        const hval = hash2(px, py, v * 17 + bWallH);
        const wallFrac = py < yTop ? 1 : (floorY / Math.max(1, bWallH));
        const dither = bayer01(px, py);
        let col = isLeftFace ? pal.left : pal.right;

        if (isNear) {
          if (floorY <= 1) {
            // Stone/concrete foundation course + base AO contact
            col = lightingAo && floorY === 0 ? shiftHexRgb(pal.foundation, -8, -8, -6) : pal.foundation;
          } else if (py <= yTop && !options.isPenthouse) {
            // Under-cornice trim shadow crease
            col = lightingAo ? shiftHexRgb(pal.trimShade, -14, -14, -10) : pal.trimShade;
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

          if (lightingAo) {
            // Subtle Bayer-dithered wall AO at ground contact, under-cornice, and tall-wall gradient
            const nearBaseAo = floorY <= 4 && floorY > 1 && dither > floorY / 4.8;
            const nearTopAo = py >= yTop + 1 && py <= yTop + 2 && dither < 0.42;
            const heightFadeLow = bWallH >= 14 && wallFrac < 0.36 && dither > wallFrac * 2.4;
            const heightFadeHigh = isLeftFace && bWallH >= 14 && wallFrac > 0.72 && dither < (wallFrac - 0.65) * 1.4;
            const backCornerAo = !isLeftFace && distFromSpine >= bHalfSpan - 2 && dither < 0.62;
            if (nearBaseAo || nearTopAo || backCornerAo) {
              col = mixHex(col, '#0d1322', nearBaseAo ? 0.30 : 0.24);
            } else if (heightFadeLow) {
              col = isLeftFace ? pal.leftAlt : pal.rightAlt;
            } else if (heightFadeHigh) {
              col = shiftHexRgb(col, 9, 8, 5);
            }
          }

          // Crisp front vertical corner highlight/shadow on spine
          if (distFromSpine === 0) {
            col = isLeftFace ? pal.trim : pal.seam;
          }
        } else {
          if (lightingAo) {
            if (floorY === 0) {
              col = mixHex(col, '#0b101d', 0.32);
            } else if (py <= yTop) {
              col = mixHex(col, '#0b101d', 0.24);
            } else if (wallFrac < 0.35 && dither > wallFrac * 2.3) {
              col = isLeftFace ? pal.leftAlt : pal.rightAlt;
            }
          }
          if (distFromSpine === 0) {
            col = isLeftFace ? pal.trimShade : pal.seam;
          }
        }

        setPx(data, w, h, px, py, col);
      }
    }

    // 2) Roof diamond (sealed to wall top edges so zero 1px corner seams appear)
    const roofSpan = bHalfSpan;
    for (let ry = -Math.ceil(roofSpan * 0.5) - 1; ry <= Math.ceil(roofSpan * 0.5) + 1; ry++) {
      for (let rx = -roofSpan; rx <= roofSpan; rx++) {
        const manhattan = Math.abs(rx) + 2 * Math.abs(ry);
        if (manhattan > roofSpan) continue;
        const px = bCenterX + rx;
        const py = bRoofCenterY + ry;
        const edgeDist = roofSpan - manhattan;
        const dither = bayer01(px, py);

        let col = pal.roof;
        if (options.courtyardCutout && manhattan <= Math.round(roofSpan * 0.44)) {
          col = '#101218';
        } else if (edgeDist <= (isNear ? 2 : 1)) {
          // Raised parapet coping rim with fixed upper-left sun bias
          if (options.canopyAccent && edgeDist <= 1 && (ry > 0 || rx < 0)) {
            col = options.canopyAccent;
          } else if (key.isPlayerOwned && key.upgradeLevel >= 3 && !options.isPenthouse) {
            col = rx < 0 || ry < 0 ? '#d9a84a' : '#7a5d29';
          } else {
            const onLitEdge = rx <= 0 && ry <= 0 ? true : rx + ry < 0;
            col = onLitEdge ? pal.trim : pal.trimShade;
          }
        } else if (isNear) {
          const hval = hash2(px, py, v * 23);
          if (key.shape === 'warehouse' && (rx + ry) % 4 === 0) {
            col = pal.roofAlt;
          } else if ((hval & 7) === 0) {
            col = pal.roofAlt;
          }
          if (lightingAo) {
            // Subtle recessed roof basin AO just inside NW sun-facing parapet wall
            const innerNw = (rx < 0 || ry < 0) && edgeDist <= 5;
            const innerSe = (rx > 0 || ry > 0) && edgeDist <= 4;
            if (innerNw && (edgeDist <= 3 || dither < 0.45)) {
              col = mixHex(col, '#111624', edgeDist <= 3 ? 0.34 : 0.18);
            } else if (innerSe && dither < 0.28) {
              col = shiftHexRgb(col, 8, 8, 6);
            } else if (dither < 0.16 && (rx + ry) < 0) {
              col = shiftHexRgb(col, 7, 6, 4);
            }
          }
        } else if (lightingAo && edgeDist <= 2 && (rx < 0 || ry < 0)) {
          col = mixHex(col, '#111624', 0.24);
        }
        setPx(data, w, h, px, py, col);
      }
    }

    return bRoofCenterY;
  };

  // Legacy soft ellipse shadow ONLY when Lighting & AO is off.
  // When Lighting & AO is on, IsoCityCanvas renders true skewed hard-edge
  // upper-left-sun ground shadows across neighboring lots & roads.
  if (!lightingAo) {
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
  }

  // Draw main building block (or specialized landmark/service silhouette)
  const plazaAccent =
    key.shape === 'plaza' && (key.poi === 'gas_station' || key.poi === 'transit_hub' || key.poi === 'rail_stop')
      ? key.poi === 'gas_station'
        ? '#4fb477'
        : key.poi === 'rail_stop'
          ? '#d6a754'
          : '#6fa2d4'
      : null;

  let highestRoofY = baseCenterY - wallH;
  let flagAnchorRoofY = highestRoofY;
  let skipGenericWindows = false;

  // Helper: draw a simple 4-sided pitched spire converging at (tipX, tipY)
  const drawPyramidalSpire = (
    spCx: number,
    spBaseY: number,
    spHalfW: number,
    spHeight: number,
    litCol: string,
    shadeCol: string,
    finialCol: string
  ) => {
    for (let dy = 0; dy <= spHeight; dy++) {
      const t = dy / Math.max(1, spHeight);
      const half = Math.max(0, Math.round(spHalfW * (1 - t)));
      const y = spBaseY - dy;
      for (let dx = -half; dx <= half; dx++) {
        const col =
          dx === 0 && half > 0
            ? shiftHexRgb(litCol, 14, 14, 12)
            : dx <= 0
              ? litCol
              : shadeCol;
        setPx(data, w, h, spCx + dx, y, col);
      }
    }
    setPx(data, w, h, spCx, spBaseY - spHeight - 1, finialCol);
  };

  if (isGasStation) {
    // Concrete forecourt slab + rear mini-mart kiosk + elevated canopy on 4 thin columns + pump islands
    skipGenericWindows = true;
    const apronH = isNear ? 2 : 1;
    highestRoofY = drawIsoBlock(cx, baseBotY, halfSpan, apronH, { flatRoof: true });

    // Subtle asphalt forecourt surface lines
    if (isNear) {
      for (let rx = -halfSpan + 3; rx <= halfSpan - 3; rx++) {
        for (let ry = -Math.floor(halfSpan * 0.42); ry <= Math.floor(halfSpan * 0.42); ry++) {
          if (Math.abs(rx) + 2 * Math.abs(ry) <= halfSpan - 3) {
            const c = (rx + ry) % 5 === 0 ? '#393e47' : '#2d3138';
            setPx(data, w, h, cx + rx, highestRoofY + ry, c);
          }
        }
      }
    }

    // Rear recessed convenience kiosk (tucked into NE rear corner)
    const kioskSpan = isNear ? 7 : 4;
    const kioskWallH = isNear ? 8 : 4;
    const kioskCx = cx + (isNear ? 3 : 2);
    const kioskBaseBotY = baseBotY - Math.round(halfSpan * 0.42) + Math.round(kioskSpan * 0.25) - apronH;
    drawIsoBlock(kioskCx, kioskBaseBotY, kioskSpan, kioskWallH, { flatRoof: true });
    if (isNear) {
      const kGlass = isLitTime ? '#f0c874' : key.blackout ? '#12161d' : '#314759';
      for (let d = 2; d <= kioskSpan - 2; d++) {
        const kx = kioskCx - 1 - d;
        const ky = kioskBaseBotY - Math.floor(d * 0.5) - 2;
        setPx(data, w, h, kx, ky, kGlass);
        setPx(data, w, h, kx, ky - 1, kGlass);
        if (isLitTime && d % 2 === 0) emitWindowGlow(kx, ky, '#ffbe5c', 148, 52);
      }
    }

    // Two pump islands in the open forecourt
    const pumpColor = key.cityBiome === 'coastal' ? '#c96250' : '#b84239';
    const pumpOffsets = isNear ? [-6, -1] : [-3, 0];
    for (const po of pumpOffsets) {
      const px = cx + po;
      const py = baseCenterY - apronH + (isNear ? 2 : 1) + Math.round(po * 0.25);
      setPx(data, w, h, px, py, '#6c727d');
      setPx(data, w, h, px + 1, py, '#4a4f57');
      setPx(data, w, h, px, py - 1, pumpColor);
      setPx(data, w, h, px, py - 2, isNear ? '#e2ddd2' : pumpColor);
      if (isNear) {
        setPx(data, w, h, px + 1, py - 1, '#313640');
        setPx(data, w, h, px + 1, py - 2, '#b8b3a8');
      }
    }

    // Four slim steel canopy columns
    const colTopLift = isNear ? 10 : 5;
    const colSpan = Math.max(isNear ? 10 : 5, halfSpan - (isNear ? 7 : 3));
    const colCoords = [
      [cx - colSpan + (isNear ? 2 : 1), baseCenterY - apronH],
      [cx, baseBotY - apronH - (isNear ? 2 : 1)],
      [cx + colSpan - (isNear ? 3 : 2), baseCenterY - apronH],
      [cx, baseCenterY - apronH - Math.round(colSpan * 0.45)],
    ];
    for (const [colX, colY] of colCoords) {
      for (let cy2 = 0; cy2 < colTopLift; cy2++) {
        setPx(data, w, h, colX, colY - cy2, cy2 % 2 === 0 ? '#a9b1bd' : '#7b8391');
        if (isNear && colX === cx) {
          setPx(data, w, h, colX + 1, colY - cy2, '#5a616e');
        }
      }
    }

    // Floating flat canopy roof with vivid striped fascia & dusk/night under-glow
    const fasciaCol =
      key.cityBiome === 'coastal'
        ? '#c76856'
        : key.cityBiome === 'desert'
          ? '#c78a42'
          : '#3d875a';
    const canopySpan = Math.max(isNear ? 13 : 7, halfSpan - (isNear ? 4 : 2));
    const canopyWallH = isNear ? 3 : 2;
    const canopyBaseBotY = baseBotY - apronH - colTopLift + Math.round((halfSpan - canopySpan) * 0.35);
    highestRoofY = drawIsoBlock(cx - (isNear ? 1 : 0), canopyBaseBotY, canopySpan, canopyWallH, {
      isPenthouse: true,
      canopyAccent: fasciaCol,
    });
    flagAnchorRoofY = highestRoofY;

    // Paint bright striped canopy fascia + white under-glow lights
    for (let dx = -canopySpan; dx < canopySpan; dx++) {
      const fx = cx - (isNear ? 1 : 0) + dx;
      const dist = dx < 0 ? -dx - 1 : dx;
      const fy = canopyBaseBotY - Math.floor(dist * 0.5);
      const isStripe = Math.abs(dx) % (isNear ? 3 : 2) === 0;
      setPx(data, w, h, fx, fy - 1, isStripe ? '#ebe6db' : fasciaCol);
      if (isNear) {
        setPx(data, w, h, fx, fy, isStripe ? fasciaCol : '#cfd6de');
      }
      if (isLitTime && Math.abs(dx) % (isNear ? 4 : 3) === 1) {
        const glowHex = '#fff0c4';
        emitWindowGlow(fx, fy + 1, glowHex, key.timeOfDay === 'night' ? 148 : 96, key.timeOfDay === 'night' ? 58 : 34);
      }
    }
  } else if (isParkingDeck) {
    // Open-ramp concrete parking garage with horizontal slab tiers, recessed dark bays, diagonal ramps, stair core
    skipGenericWindows = true;
    const deckH = Math.max(isNear ? 18 : 9, wallH);
    highestRoofY = drawIsoBlock(cx, baseBotY, halfSpan, deckH, { flatRoof: true });
    flagAnchorRoofY = highestRoofY;

    const slabStep = isNear ? 5 : 3;
    const bayDarkL = lightingAo ? '#181e29' : '#141820';
    const bayDarkR = lightingAo ? '#10141c' : '#0e1117';
    const slabLit = lightingAo ? shiftHexRgb(pal.trim, 10, 10, 8) : pal.trim;
    const slabShade = pal.trimShade;

    for (let level = 2; level <= deckH - (isNear ? 2 : 1); level += slabStep) {
      // Recessed dark parking bays with thin concrete columns
      for (let side = -1; side <= 1; side += 2) {
        const isLeft = side < 0;
        for (let d = 2; d <= halfSpan - 2; d++) {
          const px = isLeft ? cx - 1 - d : cx + d;
          const rise = Math.floor(d * 0.5);
          const py = baseBotY - rise - level;
          const isPillar = d % (isNear ? 5 : 4) === 0;
          if (isPillar) {
            setPx(data, w, h, px, py, isLeft ? pal.left : pal.right);
            if (isNear) setPx(data, w, h, px, py - 1, isLeft ? pal.left : pal.right);
          } else {
            setPx(data, w, h, px, py, isLeft ? bayDarkL : bayDarkR);
            if (isNear) {
              setPx(data, w, h, px, py - 1, isLeft ? bayDarkL : bayDarkR);
              // Tiny headlights/parked car hint in occasional bay
              if (d % 5 === 2 && (hash2(px, level, v) & 3) === 0) {
                setPx(data, w, h, px, py, '#5d6c7d');
                if (isLitTime && (hash2(px, level, v) & 7) === 0) {
                  setPx(data, w, h, px, py, '#f0d486');
                  emitWindowGlow(px, py, '#ffd97a', 92, 28);
                }
              }
            }
          }
          // Crisp horizontal floor slab overhang lip beneath bay
          setPx(data, w, h, px, py + 1, isLeft ? slabLit : slabShade);
        }
      }

      // Slanted internal ramp slashes connecting tiers on front-left open face
      if (isNear && level + slabStep <= deckH) {
        for (let ri = 0; ri < 5; ri++) {
          const d = 5 + ri;
          if (d < halfSpan - 2) {
            const rx = cx - 1 - d;
            const ry = baseBotY - Math.floor(d * 0.5) - level - Math.floor(ri * 0.8);
            setPx(data, w, h, rx, ry, slabLit);
            setPx(data, w, h, rx, ry + 1, '#262b36');
          }
        }
      }
    }

    // Corner stair/elevator core rising cleanly above top deck parapet
    const coreSpan = isNear ? 5 : 3;
    const coreH = isNear ? 6 : 3;
    const coreCx = cx + halfSpan - coreSpan - (isNear ? 3 : 1);
    const coreBaseBotY = highestRoofY + Math.round(coreSpan * 0.45);
    drawIsoBlock(coreCx, coreBaseBotY, coreSpan, coreH, { isPenthouse: true });

    // Top deck parking stall stripes & compact lamp dots
    if (isNear) {
      for (let st = -halfSpan + 5; st <= halfSpan - 8; st += 4) {
        setPx(data, w, h, cx + st, highestRoofY - 1, '#8c94a3');
        setPx(data, w, h, cx + st - 1, highestRoofY, '#8c94a3');
      }
      if (isLitTime) {
        emitWindowGlow(cx - 5, highestRoofY - 2, '#ffe09c', 120, 42);
        emitWindowGlow(coreCx, coreBaseBotY - coreH - 2, '#ffe09c', 110, 38);
      }
      // Subtle blue "P" parking sign on front spine
      setPx(data, w, h, cx - 2, baseBotY - deckH + 2, '#4a85c2');
      setPx(data, w, h, cx - 3, baseBotY - deckH + 2, '#4a85c2');
      setPx(data, w, h, cx - 2, baseBotY - deckH + 3, '#e8eef5');
    }
  } else if (isChurchSteeple) {
    // Stone nave with pitched gable roof + slender square belfry shaft + tall copper/slate spire + finial cross
    skipGenericWindows = true;
    const naveH = Math.max(isNear ? 12 : 6, Math.round(wallH * 0.56));
    const naveRoofY = drawIsoBlock(cx, baseBotY, halfSpan, naveH, { flatRoof: true });

    const spireLit = v % 2 === 0 ? '#4d7369' : '#4a5566';
    const spireShade = v % 2 === 0 ? '#2f4a43' : '#2d3540';

    // Compact pitched slate/copper gable over nave
    const gableH = isNear ? 7 : 4;
    for (let rx = -halfSpan; rx <= halfSpan; rx++) {
      const px = cx + rx;
      const distX = Math.abs(rx);
      const maxSpanY = Math.floor((halfSpan - distX) * 0.5);
      const lift = Math.round((gableH * (halfSpan - distX)) / Math.max(1, halfSpan));
      const eaveY = naveRoofY + Math.floor((halfSpan - distX) * 0.5);
      const slopeY = eaveY - lift;
      for (let gy = slopeY; gy <= eaveY + 1; gy++) {
        setPx(data, w, h, px, gy, rx < 0 ? pal.left : pal.right);
      }
      for (let ry = -maxSpanY - 1; ry <= maxSpanY; ry++) {
        if (halfSpan - distX - 2 * Math.abs(ry) < -1) continue;
        const py = naveRoofY + ry - Math.min(lift, gableH);
        setPx(data, w, h, px, py, distX <= 1 ? pal.trim : rx < 0 ? spireLit : spireShade);
      }
    }

    // Tall narrow arched stained-glass windows along nave sides
    const naveWinCount = isNear ? 3 : 2;
    for (let side = -1; side <= 1; side += 2) {
      for (let wi = 0; wi < naveWinCount; wi++) {
        const d = (isNear ? 5 : 3) + wi * (isNear ? 5 : 4);
        if (d > halfSpan - 2) continue;
        const wx = side < 0 ? cx - 1 - d : cx + d;
        const wy = baseBotY - Math.floor(d * 0.5) - (isNear ? 4 : 2);
        const wCol = isLitTime ? '#e8ba68' : key.blackout ? '#12151c' : '#3d5873';
        setPx(data, w, h, wx, wy, wCol);
        if (isNear) {
          setPx(data, w, h, wx, wy - 1, wCol);
          setPx(data, w, h, wx, wy - 2, wCol);
          if (isLitTime) emitWindowGlow(wx, wy - 1, '#ffcf70', 132, 46);
        }
      }
    }

    // Slender square belfry shaft rising cleanly from front-center nave
    const belfrySpan = isNear ? 6 : 3;
    const belfryH = isNear ? 12 : 6;
    const belfryBaseBotY = naveRoofY - gableH + Math.round(belfrySpan * 1.15);
    const belfryTopY = drawIsoBlock(cx, belfryBaseBotY, belfrySpan, belfryH, { isPenthouse: true });

    // Arched dark bell openings on both belfry faces
    for (let side = -1; side <= 1; side += 2) {
      const bx = side < 0 ? cx - (isNear ? 3 : 2) : cx + (isNear ? 2 : 1);
      const by = belfryBaseBotY - (isNear ? 4 : 2);
      setPx(data, w, h, bx, by, '#11151e');
      if (isNear) {
        setPx(data, w, h, bx, by - 1, '#11151e');
        setPx(data, w, h, bx, by - 2, '#11151e');
        setPx(data, w, h, bx + (side < 0 ? 1 : -1), by, '#11151e');
        setPx(data, w, h, bx + (side < 0 ? 1 : -1), by - 1, '#11151e');
        if (isLitTime) {
          setPx(data, w, h, bx, by - 1, '#d9ab5b');
          emitWindowGlow(bx, by - 1, '#ffcf70', 95, 32);
        }
      }
    }

    // Tall tapered spire + finial cross
    const spireH = isNear ? 15 : 8;
    const spireBaseY = belfryTopY + (isNear ? 1 : 0);
    drawPyramidalSpire(cx, spireBaseY, belfrySpan, spireH, spireLit, spireShade, '#d9c598');
    const tipY = spireBaseY - spireH - 1;
    setPx(data, w, h, cx, tipY - 1, '#d9c598');
    if (isNear) {
      setPx(data, w, h, cx, tipY - 2, '#f0e2be');
      setPx(data, w, h, cx - 1, tipY - 1, '#d9c598');
      setPx(data, w, h, cx + 1, tipY - 1, '#d9c598');
      highestRoofY = tipY - 2;
    } else {
      highestRoofY = tipY - 1;
    }
    flagAnchorRoofY = naveRoofY;
  } else if (isClocktower) {
    // Solid masonry plinth + slender shaft + upper clock chamber with glowing clockface dial + copper/slate spire
    skipGenericWindows = true;
    const plinthH = Math.max(isNear ? 10 : 5, Math.round(wallH * 0.38));
    const plinthTopY = drawIsoBlock(cx, baseBotY, halfSpan, plinthH, { flatRoof: true });

    // Arched entry portal on plinth
    if (isNear) {
      const dx = cx - 5;
      const dy = baseBotY - 2;
      for (let py = 0; py <= 4; py++) {
        setPx(data, w, h, dx, dy - py, '#161a24');
        setPx(data, w, h, dx - 1, dy - py, '#161a24');
      }
      setPx(data, w, h, dx, dy - 5, isLitTime ? '#f0c874' : pal.trim);
      if (isLitTime) emitWindowGlow(dx, dy - 5, '#ffbe5c', 135, 48);
    }

    // Slender vertical clocktower shaft
    const shaftSpan = isNear ? 9 : 5;
    const shaftH = Math.max(isNear ? 22 : 11, Math.round(wallH * 0.72));
    const shaftBaseBotY = plinthTopY + Math.round(shaftSpan * 0.5);
    if (lightingAo) {
      for (let dx = -shaftSpan; dx <= shaftSpan + s; dx++) {
        const px = cx + dx;
        const rise = Math.floor(Math.abs(dx) * 0.5);
        setPx(data, w, h, px, shaftBaseBotY - rise + 1, '#101521', 150);
      }
    }
    const shaftTopY = drawIsoBlock(cx, shaftBaseBotY, shaftSpan, shaftH, { isPenthouse: true });

    // Tall recessed slit windows along shaft mid-section
    if (isNear) {
      for (let wyOff = 5; wyOff <= shaftH - 10; wyOff += 5) {
        const lwCol = isLitTime && (wyOff % 2 === 1) ? '#e8bd6a' : '#1b2230';
        setPx(data, w, h, cx - 4, shaftBaseBotY - 2 - wyOff, lwCol);
        setPx(data, w, h, cx - 4, shaftBaseBotY - 3 - wyOff, lwCol);
        setPx(data, w, h, cx + 3, shaftBaseBotY - 2 - wyOff, lwCol);
        setPx(data, w, h, cx + 3, shaftBaseBotY - 3 - wyOff, lwCol);
      }
    }

    // Illuminated clockface dials on upper clock chamber (both faces near, front face far)
    const dialColor = isLitTime ? '#f7dfa0' : key.blackout ? '#252a36' : '#ddd6c5';
    const handColor = '#1c212b';
    const dialCenterY = shaftTopY + (isNear ? 8 : 4);
    const drawClockDial = (dcx: number, dcy: number) => {
      if (isNear) {
        for (let oy = -2; oy <= 2; oy++) {
          for (let ox = -2; ox <= 2; ox++) {
            if (Math.abs(ox) === 2 && Math.abs(oy) === 2) continue;
            const isRim = Math.abs(ox) === 2 || Math.abs(oy) === 2;
            setPx(data, w, h, dcx + ox, dcy + oy, isRim ? '#574e42' : dialColor);
          }
        }
        // Clock hands
        setPx(data, w, h, dcx, dcy, handColor);
        setPx(data, w, h, dcx, dcy - 1, handColor);
        setPx(data, w, h, dcx + 1, dcy, handColor);
        if (isLitTime) {
          emitWindowGlow(dcx, dcy, '#ffd97a', key.timeOfDay === 'night' ? 185 : 120, key.timeOfDay === 'night' ? 78 : 44);
        }
      } else {
        setPx(data, w, h, dcx, dcy, dialColor);
        setPx(data, w, h, dcx - 1, dcy, dialColor);
        if (isLitTime) {
          emitWindowGlow(dcx, dcy, '#ffd97a', key.timeOfDay === 'night' ? 160 : 102, 52);
        }
      }
    };
    drawClockDial(cx - (isNear ? 4 : 2), dialCenterY);
    if (isNear) {
      drawClockDial(cx + 3, dialCenterY);
    }

    // Tapered oxidized copper/slate pyramid spire
    const spireLit = v % 2 === 0 ? '#4d7369' : '#4a5566';
    const spireShade = v % 2 === 0 ? '#2f4a43' : '#2d3540';
    const spireH = isNear ? 12 : 6;
    drawPyramidalSpire(cx, shaftTopY + (isNear ? 1 : 0), shaftSpan - (isNear ? 1 : 0), spireH, spireLit, spireShade, '#e8cf90');
    highestRoofY = shaftTopY - spireH - (isNear ? 1 : 0);
    flagAnchorRoofY = shaftTopY;
  } else if (isBoathouse) {
    // Timber piling waterfront deck + weathered slate boathouse + boat-slip bay + gable tin roof + lantern
    skipGenericWindows = true;
    const deckH = isNear ? 3 : 2;
    drawIsoBlock(cx, baseBotY, halfSpan, deckH, { flatRoof: true });
    // Dark timber piling posts along front deck edge
    if (isNear) {
      for (let d = -halfSpan + 2; d <= halfSpan - 2; d += 5) {
        const px = cx + d;
        const py = baseBotY - Math.floor(Math.abs(d) * 0.5);
        setPx(data, w, h, px, py, '#291d14');
        setPx(data, w, h, px, py - 1, '#3d2c1e');
      }
    }

    // Main boathouse structure inset slightly on deck
    const houseSpan = Math.max(isNear ? 14 : 7, halfSpan - (isNear ? 3 : 2));
    const houseWallH = isNear ? 11 : 6;
    const houseBaseBotY = baseBotY - deckH;
    const eaveCenterY = drawIsoBlock(cx, houseBaseBotY, houseSpan, houseWallH, { flatRoof: true });

    // Weathered slate-blue timber siding overlay on front-left & front-right walls
    for (let dx = -houseSpan; dx < houseSpan; dx++) {
      const px = cx + dx;
      const isLeft = dx < 0;
      const d = isLeft ? -dx - 1 : dx;
      const yBot = houseBaseBotY - Math.floor(d * 0.5);
      for (let zy = 1; zy < houseWallH; zy++) {
        const plank = zy % 2 === 0;
        const col = isLeft ? (plank ? '#4f6d82' : '#435d70') : (plank ? '#334757' : '#293947');
        setPx(data, w, h, px, yBot - zy, col);
      }
    }

    // Dark recessed double boat-slip garage bay on front-left wall
    if (isNear) {
      for (let d = 3; d <= 10; d++) {
        const bx = cx - 1 - d;
        const by = houseBaseBotY - Math.floor(d * 0.5);
        for (let zy = 0; zy <= 6; zy++) {
          const isWaterLine = zy === 0;
          const isHeader = zy === 6;
          setPx(data, w, h, bx, by - zy, isWaterLine ? '#1c3a4f' : isHeader ? '#7d8591' : '#121821');
        }
      }
      // Small side porthole/window on right wall
      const wx = cx + 6;
      const wy = houseBaseBotY - 3 - 4;
      setPx(data, w, h, wx, wy, isLitTime ? '#f2c86b' : '#243442');
      setPx(data, w, h, wx, wy - 1, isLitTime ? '#f2c86b' : '#243442');
      if (isLitTime) emitWindowGlow(wx, wy, '#ffbe5c', 138, 46);
    }

    // Pitched corrugated tin gable roof + ridge vent + gable lantern
    const gableH = isNear ? 7 : 4;
    for (let rx = -houseSpan; rx <= houseSpan; rx++) {
      const px = cx + rx;
      const distX = Math.abs(rx);
      const maxSpanY = Math.floor((houseSpan - distX) * 0.5);
      const lift = Math.round((gableH * (houseSpan - distX)) / Math.max(1, houseSpan));
      const eaveY = eaveCenterY + Math.floor((houseSpan - distX) * 0.5);
      const slopeY = eaveY - lift;
      for (let gy = slopeY; gy <= eaveY + 1; gy++) {
        setPx(data, w, h, px, gy, rx < 0 ? '#5a768a' : '#354857');
      }
      for (let ry = -maxSpanY - 1; ry <= maxSpanY; ry++) {
        if (houseSpan - distX - 2 * Math.abs(ry) < -1) continue;
        const py = eaveCenterY + ry - Math.min(lift, gableH);
        const rib = (px + py) % 3 === 0;
        const col = distX <= 1 ? '#8c96a3' : rx < 0 ? (rib ? '#778896' : '#657582') : (rib ? '#424e59' : '#37424d');
        setPx(data, w, h, px, py, col);
      }
    }
    // Gable lantern over boat-slip door
    if (isNear) {
      const lx = cx - 7;
      const ly = houseBaseBotY - 11;
      setPx(data, w, h, lx, ly, isLitTime ? '#ffe08a' : '#85919e');
      if (isLitTime) emitWindowGlow(lx, ly, '#ffd275', 165, 58);
    }
    highestRoofY = eaveCenterY - gableH - (isNear ? 2 : 1);
    flagAnchorRoofY = highestRoofY + (isNear ? 2 : 1);
  } else if (isContainerLot) {
    // Tarmac dockyard slab + yard kiosk + stacked corrugated 20ft containers + floodlight pole
    skipGenericWindows = true;
    const slabH = isNear ? 2 : 1;
    highestRoofY = drawIsoBlock(cx, baseBotY, halfSpan, slabH, { flatRoof: true });

    // Tarmac apron & yellow hazard trim
    if (isNear) {
      for (let rx = -halfSpan + 2; rx <= halfSpan - 2; rx++) {
        for (let ry = -Math.floor(halfSpan * 0.44); ry <= Math.floor(halfSpan * 0.44); ry++) {
          const m = Math.abs(rx) + 2 * Math.abs(ry);
          if (m <= halfSpan - 2) {
            const isStripe = m >= halfSpan - 3 && (rx + ry) % 4 === 0;
            setPx(data, w, h, cx + rx, highestRoofY + ry, isStripe ? '#c9963b' : (rx + ry) % 5 === 0 ? '#2b2f38' : '#23272e');
          }
        }
      }
    }

    // Helper for small corrugated container prisms
    const drawMiniContainer = (
      ccx: number,
      cBotY: number,
      cSpan: number,
      cH: number,
      litTop: string,
      litL: string,
      ribL: string,
      shadeR: string
    ) => {
      for (let dx = -cSpan; dx < cSpan; dx++) {
        const px = ccx + dx;
        const isL = dx < 0;
        const d = isL ? -dx - 1 : dx;
        const yB = cBotY - Math.floor(d * 0.5);
        for (let zy = 0; zy < cH; zy++) {
          const col = isL ? (d % 2 === 0 ? ribL : litL) : shadeR;
          setPx(data, w, h, px, yB - zy, col);
        }
      }
      const rCenterY = cBotY - Math.round(cSpan * 0.5) - cH;
      for (let ry = -Math.ceil(cSpan * 0.5); ry <= Math.ceil(cSpan * 0.5); ry++) {
        for (let rx = -cSpan; rx <= cSpan; rx++) {
          if (Math.abs(rx) + 2 * Math.abs(ry) <= cSpan) {
            setPx(data, w, h, ccx + rx, rCenterY + ry, (rx + ry) % 2 === 0 ? litTop : litL);
          }
        }
      }
      return rCenterY;
    };

    // Rear stacked shipping containers (right side)
    const cSpan = isNear ? 7 : 4;
    const cH = isNear ? 6 : 3;
    const stackX = cx + (isNear ? 4 : 2);
    const stackBotY = baseBotY - slabH - (isNear ? 4 : 2);
    drawMiniContainer(stackX, stackBotY, cSpan, cH, '#4f82ad', '#3b658a', '#2d506e', '#223d54');
    const upperTopY = drawMiniContainer(stackX, stackBotY - cH, cSpan, cH, '#b85446', '#943e32', '#732e25', '#52201a');

    // Foreground angled container (front-left)
    const fgX = cx - (isNear ? 5 : 2);
    const fgBotY = baseBotY - slabH - (isNear ? 1 : 0);
    drawMiniContainer(fgX, fgBotY, isNear ? 6 : 3, isNear ? 5 : 3, '#4c7a5b', '#396146', '#2b4a35', '#1f3626');

    // Compact dispatch kiosk (rear-left)
    const kSpan = isNear ? 5 : 3;
    const kH = isNear ? 6 : 3;
    const kx = cx - (isNear ? 6 : 3);
    const kBotY = baseBotY - slabH - (isNear ? 7 : 3);
    drawIsoBlock(kx, kBotY, kSpan, kH, { isPenthouse: true });
    if (isNear) {
      const wCol = isLitTime ? '#f2cb72' : '#314759';
      setPx(data, w, h, kx - 2, kBotY - 3, wCol);
      setPx(data, w, h, kx - 3, kBotY - 3, wCol);
      if (isLitTime) emitWindowGlow(kx - 2, kBotY - 3, '#ffbe5c', 150, 52);
    }

    // Steel yard floodlight mast on NW corner
    const poleX = cx;
    const poleTopY = upperTopY - (isNear ? 6 : 3);
    for (let py = poleTopY; py <= stackBotY - 2; py++) {
      setPx(data, w, h, poleX, py, py % 2 === 0 ? '#858f9e' : '#58606e');
    }
    setPx(data, w, h, poleX - 1, poleTopY, isLitTime ? '#fff2b8' : '#b4becb');
    setPx(data, w, h, poleX + 1, poleTopY, isLitTime ? '#fff2b8' : '#b4becb');
    if (isLitTime) {
      emitWindowGlow(poleX, poleTopY, '#ffe9a6', 190, 74);
    }
    highestRoofY = poleTopY;
    flagAnchorRoofY = upperTopY;
  } else if (isCourthouse) {
    // Monumental limestone civic courthouse with fluted front colonnade + stepped copper dome cupola
    skipGenericWindows = true;
    const basePlinthH = Math.max(isNear ? 12 : 6, Math.round(wallH * 0.54));
    const mainRoofY = drawIsoBlock(cx, baseBotY, halfSpan, basePlinthH, { flatRoof: true });

    // Front stone portico steps + 4 fluted limestone pillars on front-left facade
    if (isNear) {
      for (let d = 3; d <= halfSpan - 3; d++) {
        const sx = cx - 1 - d;
        const sy = baseBotY - Math.floor(d * 0.5);
        setPx(data, w, h, sx, sy, '#918c7f');
        setPx(data, w, h, sx, sy + 1, '#666157');
        if (d % 4 === 0) {
          for (let py = 1; py <= basePlinthH - 2; py++) {
            setPx(data, w, h, sx, sy - py, '#dcd7c9');
            setPx(data, w, h, sx + 1, sy - py, '#999487');
          }
        } else if (d % 4 === 2) {
          const wCol = isLitTime ? '#f2cb72' : key.blackout ? '#12151c' : '#263645';
          for (let py = 4; py <= Math.min(basePlinthH - 3, 7); py++) {
            setPx(data, w, h, sx, sy - py, wCol);
          }
          if (isLitTime) emitWindowGlow(sx, sy - 5, '#ffbe5c', 135, 45);
        }
      }
      // Side facade tall arched windows
      for (let d = 3; d <= halfSpan - 3; d += 4) {
        const sx = cx + d;
        const sy = baseBotY - Math.floor(d * 0.5) - 5;
        const wCol = isLitTime ? '#cc9e49' : '#18222d';
        setPx(data, w, h, sx, sy, wCol);
        setPx(data, w, h, sx, sy - 1, wCol);
        if (isLitTime) emitWindowGlow(sx, sy, '#ffbe5c', 110, 36);
      }
    }

    // Upper stone rotunda drum
    const drumSpan = isNear ? 9 : 5;
    const drumH = isNear ? 7 : 4;
    const drumBotY = mainRoofY + Math.round(drumSpan * 0.5);
    if (lightingAo) {
      for (let dx = -drumSpan; dx <= drumSpan + s; dx++) {
        setPx(data, w, h, cx + dx, drumBotY - Math.floor(Math.abs(dx) * 0.5) + 1, '#101521', 150);
      }
    }
    const drumTopY = drawIsoBlock(cx, drumBotY, drumSpan, drumH, { isPenthouse: true });

    // Oxidized copper hemispherical/stepped dome + lantern cupola + brass finial
    const domeH = isNear ? 10 : 5;
    const domeSpan = isNear ? 7 : 4;
    for (let dy = 0; dy <= domeH; dy++) {
      const t = dy / Math.max(1, domeH);
      const rad = Math.max(1, Math.round(domeSpan * Math.cos(t * Math.PI * 0.48)));
      const y = drumTopY + 1 - dy;
      for (let dx = -rad; dx <= rad; dx++) {
        const isRib = Math.abs(dx) % 3 === 0;
        const col = dx < 0 ? (isRib ? '#5c8a7e' : '#4a7368') : (isRib ? '#29423b' : '#324f47');
        setPx(data, w, h, cx + dx, y, col);
      }
    }
    // Brass cupola spire
    const finialBaseY = drumTopY + 1 - domeH;
    setPx(data, w, h, cx, finialBaseY - 1, '#e8cf90');
    setPx(data, w, h, cx, finialBaseY - 2, '#d1b572');
    if (isLitTime) {
      emitWindowGlow(cx, drumTopY - 2, '#ffe099', 120, 44);
    }
    highestRoofY = finialBaseY - 2;
    flagAnchorRoofY = mainRoofY;
  } else if (isBank) {
    // Formal civic bank with limestone pilaster columns, arched vault windows, and illuminated rooftop skylight crown
    skipGenericWindows = true;
    const bankH = Math.max(isNear ? 16 : 8, wallH);
    const roofY = drawIsoBlock(cx, baseBotY, halfSpan, bankH, { flatRoof: true });

    // Heavy limestone pilasters & arched ground teller windows
    const step = isNear ? 4 : 3;
    for (let side = -1; side <= 1; side += 2) {
      const isLeft = side < 0;
      for (let d = 2; d <= halfSpan - 2; d++) {
        const px = isLeft ? cx - 1 - d : cx + d;
        const yBot = baseBotY - Math.floor(d * 0.5);
        if (d % step === 0) {
          // Fluted stone pilaster
          for (let py = 2; py < bankH; py++) {
            setPx(data, w, h, px, yBot - py, isLeft ? '#a8a293' : '#635f56');
          }
        } else if (d % step === 2) {
          // Tall arched ground window & upper floor window
          const gCol = isLitTime ? (isLeft ? '#f5d27a' : '#c99f49') : key.blackout ? '#12151d' : '#26394a';
          for (let py = 3; py <= Math.min(bankH - 4, isNear ? 7 : 4); py++) {
            setPx(data, w, h, px, yBot - py, gCol);
          }
          if (isLitTime) emitWindowGlow(px, yBot - 5, '#ffd473', 148, 48);
          if (isNear && bankH >= 14) {
            setPx(data, w, h, px, yBot - 10, gCol);
            setPx(data, w, h, px, yBot - 11, gCol);
            if (isLitTime) emitWindowGlow(px, yBot - 10, '#ffd473', 120, 38);
          }
        }
      }
    }

    // Brass bank pediment strip + illuminated rooftop vault skylight
    const vaultSpan = isNear ? 8 : 4;
    const vaultH = isNear ? 4 : 2;
    const vaultBotY = roofY + Math.round(vaultSpan * 0.5);
    const vaultTopY = drawIsoBlock(cx, vaultBotY, vaultSpan, vaultH, { isPenthouse: true });
    if (isNear) {
      const skCol = isLitTime ? '#99d4f2' : '#4a6e85';
      for (let rx = -4; rx <= 4; rx++) {
        setPx(data, w, h, cx + rx, vaultTopY, skCol);
        setPx(data, w, h, cx + rx, vaultTopY - 1, '#b5ac98');
      }
      if (isLitTime) emitWindowGlow(cx, vaultTopY, '#a6dcff', 135, 48);
    }
    highestRoofY = vaultTopY - (isNear ? 2 : 1);
    flagAnchorRoofY = roofY;
  } else if (isClinic) {
    // Concrete medical clinic + cantilevered ambulance bay canopy + glowing rooftop crimson cross
    const clinicH = Math.max(isNear ? 13 : 7, Math.round(wallH * 0.86));
    const roofY = drawIsoBlock(cx, baseBotY, halfSpan, clinicH, { flatRoof: true, canopyAccent: '#4888b0' });
    highestRoofY = roofY;
    flagAnchorRoofY = roofY;

    // Cantilevered emergency bay canopy protruding on front-left
    if (isNear) {
      for (let d = 3; d <= 11; d++) {
        const ax = cx - 1 - d;
        const ay = baseBotY - Math.floor(d * 0.5);
        setPx(data, w, h, ax, ay - 5, d % 2 === 0 ? '#e3e8ef' : '#cfd6e0');
        setPx(data, w, h, ax, ay - 6, '#4888b0');
        // Emergency sliding glass doors under canopy
        const eGlass = isLitTime ? '#a8ebff' : key.blackout ? '#12161d' : '#3a6278';
        setPx(data, w, h, ax, ay - 2, eGlass);
        setPx(data, w, h, ax, ay - 3, eGlass);
        if (isLitTime && d % 2 === 1) {
          emitWindowGlow(ax, ay - 2, '#99e4ff', 165, 58);
        }
      }
      // Canopy support posts
      setPx(data, w, h, cx - 4, baseBotY - 3, '#7a8391');
      setPx(data, w, h, cx - 11, baseBotY - 7, '#7a8391');
    }

    // Raised crimson medical cross sign on rooftop
    const crossCol = isLitTime ? '#ff6262' : '#d64545';
    if (isNear) {
      for (let k = -3; k <= 3; k++) {
        setPx(data, w, h, cx + k, roofY - 1, crossCol);
        setPx(data, w, h, cx + k, roofY, '#782222');
      }
      for (let k = -2; k <= 2; k++) {
        setPx(data, w, h, cx, roofY - 1 + Math.round(k * 0.5), crossCol);
      }
      if (isLitTime) emitWindowGlow(cx, roofY - 1, '#ff5c5c', 175, 68);
    } else {
      setPx(data, w, h, cx, roofY, crossCol);
      setPx(data, w, h, cx - 1, roofY, crossCol);
      setPx(data, w, h, cx + 1, roofY, crossCol);
      if (isLitTime) emitWindowGlow(cx, roofY, '#ff5c5c', 150, 48);
    }
    highestRoofY = roofY - (isNear ? 3 : 1);
  } else {
    // Standard extruded base volume (box, gable, warehouse, plaza, courtyard, tower, Art Deco, corner bodega)
    highestRoofY = drawIsoBlock(cx, baseBotY, halfSpan, wallH, {
      courtyardCutout: key.shape === 'courtyard',
      canopyAccent: plazaAccent,
    });
    flagAnchorRoofY = highestRoofY;

    // Pitched gable roof for houses / duplexes / mansions (gap-sealed slopes & eaves)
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
        const liftFront = Math.round((gableH * (halfSpan - distX)) / Math.max(1, halfSpan));
        const eaveY = highestRoofY + Math.floor((halfSpan - distX) * 0.5);
        const slopeY = eaveY - liftFront;

        // Fill front triangular masonry gable face beneath slope (sealed down to eaveY + 1)
        for (let gy = slopeY; gy <= eaveY + 1; gy++) {
          let gCol = rx < 0 ? pal.left : pal.right;
          if (lightingAo && gy <= slopeY + 1) {
            gCol = mixHex(gCol, '#0d1322', 0.34); // crisp eave overhang AO crease
          }
          setPx(data, w, h, px, gy, gCol);
        }

        // Paint sloped shingle planes cleanly overlapping side corners
        for (let ry = -maxSpanY - 1; ry <= maxSpanY; ry++) {
          const distFromEdge = halfSpan - distX - 2 * Math.abs(ry);
          if (distFromEdge < -1) continue;
          const py = highestRoofY + ry - Math.min(liftFront, gableH);
          const isLitSlope = rx < 0;
          const shingleCol =
            distX <= 1
              ? pal.trim
              : isLitSlope
                ? ((px + py) % 3 === 0 ? shiftHexRgb(pal.shingleLit, 12, 10, 8) : pal.shingleLit)
                : lightingAo && (ry === maxSpanY || bayer01(px, py) < 0.25)
                  ? mixHex(pal.shingleShade, '#0e1424', 0.28)
                  : pal.shingleShade;
          setPx(data, w, h, px, py, shingleCol);
        }
        // Seal eave edge lip with crisp shingle drip line
        setPx(data, w, h, px, slopeY, rx < 0 ? pal.shingleLit : pal.shingleShade);
      }
      // Brick chimney stack
      const chX = cx + (v % 2 === 0 ? -4 * s : 3 * s);
      const chTop = ridgeTopY - (isNear ? 3 : 1);
      for (let cy2 = chTop; cy2 <= chTop + (isNear ? 5 : 2); cy2++) {
        setPx(data, w, h, chX, cy2, lightingAo ? '#753d34' : '#5c2e28');
        if (isNear) setPx(data, w, h, chX + 1, cy2, '#311a18');
      }
      // Subtle angled satellite dish on opposite roof slope (near LOD)
      if (isNear && (key.zone === 'suburbs' || key.zone === 'hood') && v === 2) {
        const satX = cx + (v % 2 === 0 ? 5 : -5);
        const satY = ridgeTopY + 3;
        setPx(data, w, h, satX, satY, '#525866');
        setPx(data, w, h, satX, satY - 1, '#c9d0db');
        setPx(data, w, h, satX + 1, satY - 2, '#dfe5ed');
        setPx(data, w, h, satX - 1, satY - 1, '#8c94a3');
      }
      highestRoofY = chTop;
    }

    // Stepped Art Deco skyscraper setbacks + spire + aviation beacon
    if (isArtDeco) {
      const tiers = [
        { spanMult: 0.72, hMult: 0.30, minSpan: isNear ? 12 : 6, minH: isNear ? 7 : 4 },
        { spanMult: 0.46, hMult: 0.24, minSpan: isNear ? 8 : 4, minH: isNear ? 6 : 3 },
      ];
      for (let ti = 0; ti < tiers.length; ti++) {
        const tier = tiers[ti];
        const tSpan = Math.max(tier.minSpan, Math.round(halfSpan * tier.spanMult));
        const tWallH = Math.max(tier.minH, Math.round(wallH * tier.hMult));
        const tBaseBotY = highestRoofY + Math.round(tSpan * 0.5);
        if (lightingAo) {
          for (let dx = -tSpan; dx <= tSpan + s; dx++) {
            const px = cx + dx;
            const rise = Math.floor(Math.abs(dx) * 0.5);
            setPx(data, w, h, px, tBaseBotY - rise + 1, '#101521', 155);
          }
        }
        highestRoofY = drawIsoBlock(cx, tBaseBotY, tSpan, tWallH, { isPenthouse: true });
        // Vertical fluted pilaster accent ribs on Art Deco tiers
        if (isNear) {
          for (let d = 2; d <= tSpan - 2; d += 3) {
            for (let fy = 1; fy < tWallH; fy++) {
              setPx(data, w, h, cx - 1 - d, tBaseBotY - Math.floor(d * 0.5) - fy, pal.trim);
              setPx(data, w, h, cx + d, tBaseBotY - Math.floor(d * 0.5) - fy, pal.trimShade);
            }
          }
          // Brass/cream parapet corner finials on upper tier
          if (ti === tiers.length - 1) {
            setPx(data, w, h, cx - tSpan, highestRoofY, '#dfd0ab');
            setPx(data, w, h, cx + tSpan, highestRoofY, '#998b6d');
            setPx(data, w, h, cx, highestRoofY - Math.round(tSpan * 0.5), '#dfd0ab');
          }
        }
        flagAnchorRoofY = highestRoofY;
      }
      // Slender metallic Art Deco spire mast + aviation beacon pixel
      const mastH = isNear ? 10 : 5;
      for (let my = 1; my <= mastH; my++) {
        setPx(data, w, h, cx, highestRoofY - my, my === mastH ? '#e0e6ef' : my > mastH - 3 ? '#9ca6b8' : '#586274');
        if (isNear && my <= 3) {
          setPx(data, w, h, cx - 1, highestRoofY - my, '#6f7887');
          setPx(data, w, h, cx + 1, highestRoofY - my, '#444b57');
        }
      }
      if (isLitTime) {
        setPx(data, w, h, cx, highestRoofY - mastH, '#ff6868');
        emitWindowGlow(cx, highestRoofY - mastH, '#ff5f5f', 195, 78);
      }
      highestRoofY -= mastH;
    } else if (key.shape === 'tower') {
      // Standard stepped penthouse crown for towers (with base contact AO ring on roof!)
      const pSpan = Math.max(isNear ? 10 : 5, Math.round(halfSpan * 0.56));
      const pWallH = Math.max(isNear ? 5 : 3, Math.round(wallH * 0.24));
      const pBaseBotY = highestRoofY + Math.round(pSpan * 0.5);
      if (lightingAo) {
        for (let dx = -pSpan; dx <= pSpan + s; dx++) {
          const px = cx + dx;
          const rise = Math.floor(Math.abs(dx) * 0.5);
          setPx(data, w, h, px, pBaseBotY - rise + 1, '#101521', 155);
        }
      }
      highestRoofY = drawIsoBlock(cx, pBaseBotY, pSpan, pWallH, { isPenthouse: true });
      flagAnchorRoofY = highestRoofY;

      // Spire / elevator mast on tall towers
      if (isNear) {
        const mastH = key.poi === 'precinct' ? 5 : 7;
        for (let my = 1; my <= mastH; my++) {
          setPx(data, w, h, cx, highestRoofY - my, my === mastH ? '#b6c0cf' : '#586274');
        }
        if (isLitTime) {
          emitWindowGlow(cx, highestRoofY - mastH, '#ff5f5f', 180, 72);
        }
        highestRoofY -= mastH;
      }
    }

    // Subtle warm terracotta parapet accent rim on flat sun-washed mid-rises
    if (
      isNear &&
      (key.shape === 'box' || key.shape === 'plaza') &&
      (matId === 'terracotta' || matId === 'adobe_sand' || matId === 'coral_stucco')
    ) {
      for (let rx = -halfSpan + 1; rx <= halfSpan - 1; rx++) {
        const ry = Math.round((halfSpan - Math.abs(rx)) * 0.5);
        setPx(data, w, h, cx + rx, highestRoofY + ry, rx < 0 ? '#a85a40' : '#6e3827');
      }
    }

    // Rooftop furniture (HVAC, banded water tower, clinic cross, skylights, satellite dishes)
    if (isNear && key.shape !== 'gable' && key.shape !== 'courtyard' && !isArtDeco) {
      if (key.poi === 'clinic') {
        // Crisp red medical cross on roof center
        for (let k = -2; k <= 2; k++) {
          setPx(data, w, h, cx + k, highestRoofY, '#e05a5a');
          setPx(data, w, h, cx, highestRoofY + Math.round(k * 0.5), '#e05a5a');
        }
      } else if ((key.zone === 'projects' || key.zone === 'hood') && v === 0 && wallH >= 12) {
        // Classic NYC-style rooftop wooden water tower on stilts with banded iron hoops
        const wtX = cx - 4;
        const wtBaseY = highestRoofY - 1;
        setPx(data, w, h, wtX, wtBaseY, '#3a3d45');
        setPx(data, w, h, wtX + 3, wtBaseY, '#3a3d45');
        for (let wy = 1; wy <= 4; wy++) {
          const isHoop = wy === 2 || wy === 4;
          for (let wx = 0; wx <= 3; wx++) {
            setPx(data, w, h, wtX + wx, wtBaseY - wy, isHoop ? '#22262e' : wx < 2 ? '#6b4d36' : '#402e1f');
          }
        }
        setPx(data, w, h, wtX, wtBaseY - 5, '#3b3f47');
        setPx(data, w, h, wtX + 1, wtBaseY - 5, '#535863');
        setPx(data, w, h, wtX + 2, wtBaseY - 5, '#3b3f47');
        setPx(data, w, h, wtX + 3, wtBaseY - 5, '#2b2e36');
        setPx(data, w, h, wtX + 1, wtBaseY - 6, '#5c6270');
        setPx(data, w, h, wtX + 2, wtBaseY - 6, '#393d47');
      } else if (isCornerBodega || (key.shape === 'box' && key.zone === 'commercial' && v % 2 === 1)) {
        // Pale-blue/slate recessed skylight with soft glow at dusk/night
        const skCol = isLitTime ? '#8cb8d6' : '#53748c';
        for (let dx = -3; dx <= 2; dx++) {
          for (let dy = -1; dy <= 0; dy++) {
            const isFrame = dx === -3 || dx === 2;
            setPx(data, w, h, cx + dx, highestRoofY + dy, isFrame ? '#6f7785' : skCol);
          }
        }
        if (isLitTime) {
          emitWindowGlow(cx, highestRoofY - 1, '#85c4f0', 110, 38);
        }
        // Compact side AC unit
        for (let dy = -1; dy <= 0; dy++) {
          setPx(data, w, h, cx + 6, highestRoofY + dy, dy === -1 ? '#6b7280' : '#454b57');
          setPx(data, w, h, cx + 7, highestRoofY + dy, dy === -1 ? '#4f5561' : '#2c3038');
        }
      } else if (key.shape === 'box' || key.shape === 'warehouse' || key.shape === 'plaza') {
        // Compact twin HVAC chillers on mid-rises / single HVAC on smaller boxes
        const count = wallH >= 16 ? 2 : 1;
        for (let ci = 0; ci < count; ci++) {
          const hx = cx + (v % 2 === 0 ? 1 + ci * 5 : -6 + ci * 5);
          const hy = highestRoofY + (ci === 1 ? -1 : 0);
          for (let dy = -2; dy <= 0; dy++) {
            for (let dx = 0; dx <= 3; dx++) {
              setPx(data, w, h, hx + dx, hy + dy, dy === -2 ? '#616875' : dx < 2 ? '#454b57' : '#2c3038');
            }
          }
        }
        // Tiny angled satellite dish on residential/hood flat roofs
        if ((key.zone === 'hood' || key.zone === 'suburbs') && v === 3) {
          const satX = cx - 5;
          const satY = highestRoofY - 1;
          setPx(data, w, h, satX, satY, '#525866');
          setPx(data, w, h, satX, satY - 1, '#c9d0db');
          setPx(data, w, h, satX + 1, satY - 2, '#dfe5ed');
        }
      }
    }
  }

  // Suburban Estate Mansion: stepped second-story wing, twin brick chimneys & true 2:1 turquoise pool terrace
  if (isMansion) {
    // Stepped upper dormer/wing on rear-left
    const wingSpan = isNear ? 8 : 4;
    const wingH = isNear ? 5 : 3;
    const wingCx = cx - (isNear ? 4 : 2);
    const wingBotY = flagAnchorRoofY + Math.round(wingSpan * 0.45);
    const wingTopY = drawIsoBlock(wingCx, wingBotY, wingSpan, wingH, { isPenthouse: true });
    if (isNear) {
      // Twin brick chimneys
      for (const chOff of [-3, 6]) {
        const chx = cx + chOff;
        const chy = wingTopY - 2;
        for (let zy = 0; zy <= 4; zy++) {
          setPx(data, w, h, chx, chy + zy, '#753d34');
          setPx(data, w, h, chx + 1, chy + zy, '#381e1a');
        }
      }
      // 2:1 isometric turquoise swimming pool deck on front-right terrace
      const poolCx = cx + 9;
      const poolCy = baseBotY - 3;
      for (let ry = -2; ry <= 2; ry++) {
        for (let rx = -5; rx <= 5; rx++) {
          const m = Math.abs(rx) + 2 * Math.abs(ry);
          if (m > 6) continue;
          const isCoping = m >= 5;
          const waterCol = isLitTime
            ? '#52d4f7'
            : (rx + ry) % 2 === 0
              ? '#43a9d1'
              : '#348eb3';
          setPx(data, w, h, poolCx + rx, poolCy + ry, isCoping ? '#d9d3c3' : waterCol);
          if (!isCoping && isLitTime && (rx + ry) % 3 === 0) {
            emitWindowGlow(poolCx + rx, poolCy + ry, '#6be0ff', 112, 40);
          }
        }
      }
    }
    highestRoofY = Math.min(highestRoofY, wingTopY - (isNear ? 2 : 1));
  }

  // 3) Modular Facade Windows & Storefronts
  const paintWallWindows = (
    bCenterX: number,
    bBaseBotY: number,
    bHalfSpan: number,
    bWallH: number
  ) => {
    if (skipGenericWindows) return;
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
          let isWindowLit = false;
          let glowHex = '#ffd275';
          if (isLitTime) {
            const litChance = key.zone === 'downtown' ? (wh % 3 !== 0) : (wh % 2 === 0);
            if (litChance) {
              isWindowLit = true;
              if (matId === 'glass_steel') {
                winCol = isLeft ? '#b4dbf7' : '#85b3d9';
                glowHex = '#72c2f5';
              } else {
                winCol = isLeft ? '#f2cb72' : '#cc9c46';
                glowHex = '#ffbe5c';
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
            if (isWindowLit) {
              const coreA = key.timeOfDay === 'night' ? 168 : 115;
              const haloA = key.timeOfDay === 'night' ? 68 : 42;
              emitWindowGlow(wx, wy, glowHex, coreA, haloA);
              emitWindowGlow(wx, wy - 1, glowHex, coreA, haloA * 0.78);
            }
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
            if (isWindowLit) {
              const coreA = key.timeOfDay === 'night' ? 150 : 98;
              const haloA = key.timeOfDay === 'night' ? 48 : 30;
              emitWindowGlow(wx, wy, glowHex, coreA, haloA);
            }
          }
        }
      }
    }

    // Ground Floor Storefront / Corner Bodega Wraparound Awning / Stoop / Bay Door
    if (isNear && bWallH >= 7) {
      const awningCol = isCornerBodega
        ? (v === 0 ? '#c4533e' : v === 1 ? '#3c8559' : v === 2 ? '#4e7ea8' : '#b88332')
        : getPoiAwningColor(key.poi, key.isFront);
      if (awningCol || key.zone === 'commercial') {
        const ac = awningCol ?? '#755c3c';
        // Shop display glass + striped overhang awning on front-left ground level
        for (let d = 2; d <= Math.min(bHalfSpan - 2, isCornerBodega ? 15 : 13); d++) {
          const wx = bCenterX - 1 - d;
          const yGround = bBaseBotY - Math.floor(d * 0.5);
          const shopGlass = isLitTime ? '#ebba63' : key.blackout ? '#13161c' : '#314759';
          setPx(data, w, h, wx, yGround - 2, shopGlass);
          setPx(data, w, h, wx, yGround - 3, shopGlass);
          setPx(data, w, h, wx, yGround - 4, d % 2 === 0 ? ac : '#ede6d8');
          if (isCornerBodega) {
            setPx(data, w, h, wx, yGround - 5, d % 2 === 0 ? shiftHexRgb(ac, -22, -20, -18) : '#cbc3b4');
          }
          if (isLitTime && d % 2 === 0) {
            const coreA = key.timeOfDay === 'night' ? 160 : 105;
            const haloA = key.timeOfDay === 'night' ? 62 : 36;
            emitWindowGlow(wx, yGround - 2, '#ffbe5c', coreA, haloA);
            addEmissivePx(emData!, w, h, wx, yGround - 1, '#ffaf4a', haloA * 0.8);
          }
        }
        // Corner bodega wraparound striped awning on front-right face + lit corner fascia sign
        if (isCornerBodega) {
          for (let d = 1; d <= Math.min(bHalfSpan - 3, 12); d++) {
            const wx = bCenterX + d;
            const yGround = bBaseBotY - Math.floor(d * 0.5);
            const shopGlass = isLitTime ? '#d9a452' : key.blackout ? '#11141a' : '#263847';
            setPx(data, w, h, wx, yGround - 2, shopGlass);
            setPx(data, w, h, wx, yGround - 3, shopGlass);
            setPx(data, w, h, wx, yGround - 4, d % 2 === 0 ? shiftHexRgb(ac, -24, -22, -20) : '#c4bcb0');
            if (isLitTime && d % 3 === 0) {
              emitWindowGlow(wx, yGround - 2, '#ffbe5c', 120, 42);
            }
          }
          // Illuminated corner sign box
          const signCol = isLitTime ? '#f6d687' : '#d6ceb8';
          setPx(data, w, h, bCenterX - 1, bBaseBotY - 6, signCol);
          setPx(data, w, h, bCenterX, bBaseBotY - 6, signCol);
          if (isLitTime) emitWindowGlow(bCenterX - 1, bBaseBotY - 6, '#ffd275', 142, 46);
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
        setPx(data, w, h, dx, yGround - 3, isLitTime ? '#f2cb72' : pal.trim);
        if (isLitTime) {
          emitWindowGlow(dx, yGround - 3, '#ffbe5c', 150, 56);
        }
      }

      // Upgrade L1 security shutter / camera box
      if (key.isPlayerOwned && key.upgradeLevel >= 1) {
        const sx = bCenterX + 3;
        const yS = bBaseBotY - 2;
        setPx(data, w, h, sx, yS - 2, '#8b93a1');
        setPx(data, w, h, sx + 1, yS - 2, '#5c6370');
        setPx(data, w, h, sx, yS - 3, '#c7ccd6');
      }
    } else if (!isNear && isCornerBodega) {
      // Far LOD crisp awning stripe hint on corner bodega
      const ac = v === 0 ? '#c4533e' : v === 1 ? '#3c8559' : v === 2 ? '#4e7ea8' : '#b88332';
      for (let d = 1; d <= Math.min(bHalfSpan - 1, 6); d++) {
        setPx(data, w, h, bCenterX - 1 - d, bBaseBotY - Math.floor(d * 0.5) - 2, d % 2 === 0 ? ac : '#ede6d8');
      }
    }
  };

  paintWallWindows(cx, baseBotY, halfSpan, wallH);

  // 3b) Bespoke Commercial, Nightlife & Service POI Architectural Kits (neon signage, service bays, barber poles, pawn globes)
  if (isDiner) {
    // Brushed chrome lower fascia + rooftop glowing "DINER" neon marquee
    if (isNear) {
      for (let d = 2; d <= halfSpan - 2; d++) {
        const fx = cx - 1 - d;
        const fy = baseBotY - Math.floor(d * 0.5);
        setPx(data, w, h, fx, fy - 1, d % 2 === 0 ? '#cad3de' : '#9aa5b5');
      }
      // Rooftop retro neon marquee board
      const mY = flagAnchorRoofY - 1;
      for (let dx = -5; dx <= 4; dx++) {
        setPx(data, w, h, cx + dx, mY, '#2b242c');
        setPx(data, w, h, cx + dx, mY - 1, '#3c323d');
        const neonCol = isLitTime ? (dx % 2 === 0 ? '#ff6954' : '#ffe599') : '#b8685c';
        setPx(data, w, h, cx + dx, mY - 2, neonCol);
        if (isLitTime && dx % 2 === 0) emitWindowGlow(cx + dx, mY - 2, '#ff7354', 178, 66);
      }
      highestRoofY = Math.min(highestRoofY, mY - 3);
    } else if (isLitTime) {
      emitWindowGlow(cx, flagAnchorRoofY - 1, '#ff7354', 150, 48);
    }
  } else if (isBar || isLiquor) {
    // Vibrant neon window trim + glowing corner blade/rooftop marquee
    const neonCol = isBar ? '#d470ff' : '#ff5e96';
    if (isNear) {
      for (let zy = 2; zy <= 6; zy++) {
        setPx(data, w, h, cx - 2, baseBotY - zy, isLitTime ? neonCol : '#7d498f');
        if (isLitTime) emitWindowGlow(cx - 2, baseBotY - zy, neonCol, 170, 64);
      }
      // Rooftop neon bar sign
      const sy = flagAnchorRoofY - 1;
      for (let dx = -4; dx <= 2; dx++) {
        setPx(data, w, h, cx + dx, sy, '#251e2b');
        setPx(data, w, h, cx + dx, sy - 1, isLitTime ? neonCol : '#8f5299');
        if (isLitTime) emitWindowGlow(cx + dx, sy - 1, neonCol, 180, 68);
      }
      highestRoofY = Math.min(highestRoofY, sy - 2);
    } else if (isLitTime) {
      emitWindowGlow(cx - 1, baseBotY - 3, neonCol, 155, 50);
    }
  } else if (isLaundromat) {
    // Cyan glowing storefront + circular washer drum portholes + twin rooftop exhaust vents
    if (isNear) {
      for (let d = 3; d <= 10; d += 2) {
        const wx = cx - 1 - d;
        const wy = baseBotY - Math.floor(d * 0.5) - 2;
        const drumCol = isLitTime ? '#8ceeff' : '#4a7f91';
        setPx(data, w, h, wx, wy, drumCol);
        setPx(data, w, h, wx, wy - 1, '#20313d');
        if (isLitTime) emitWindowGlow(wx, wy, '#7ae8ff', 155, 54);
      }
      // Twin stainless rooftop dryer vents
      for (const vx of [cx - 3, cx + 2]) {
        setPx(data, w, h, vx, flagAnchorRoofY - 1, '#9ca6b5');
        setPx(data, w, h, vx + 1, flagAnchorRoofY - 1, '#687180');
        setPx(data, w, h, vx, flagAnchorRoofY - 2, '#c8d1de');
      }
    }
  } else if (isAutoShop) {
    // Twin corrugated garage bays + lit open bay at night + rooftop tire/service sign
    if (isNear) {
      for (const bayStart of [3, 9]) {
        for (let d = bayStart; d <= bayStart + 4 && d <= halfSpan - 2; d++) {
          const bx = cx - 1 - d;
          const by = baseBotY - Math.floor(d * 0.5);
          const isLitBay = bayStart === 3 && isLitTime;
          for (let zy = 1; zy <= 4; zy++) {
            const col = isLitBay && zy <= 2 ? '#f5cd73' : zy % 2 === 0 ? '#505866' : '#333842';
            setPx(data, w, h, bx, by - zy, col);
          }
          if (isLitBay) emitWindowGlow(bx, by - 1, '#ffbe5c', 142, 48);
        }
      }
      // Rooftop circular service sign
      const sx = cx - 2;
      const sy = flagAnchorRoofY - 2;
      setPx(data, w, h, sx, sy, isLitTime ? '#ffd978' : '#c9993a');
      setPx(data, w, h, sx + 1, sy, isLitTime ? '#ffd978' : '#c9993a');
      setPx(data, w, h, sx, sy - 1, isLitTime ? '#ff844b' : '#a84f32');
      setPx(data, w, h, sx + 1, sy - 1, isLitTime ? '#ff844b' : '#a84f32');
      if (isLitTime) emitWindowGlow(sx, sy, '#ffc45e', 160, 56);
    }
  } else if (isPawn) {
    // Three-gold-spheres pawn emblem on front corner spine + barred security glass
    if (isNear) {
      for (let d = 3; d <= 9; d += 2) {
        const px = cx - 1 - d;
        const py = baseBotY - Math.floor(d * 0.5) - 2;
        setPx(data, w, h, px, py, '#2c323d');
      }
      // Classic 3 gold pawn spheres on corner bracket
      setPx(data, w, h, cx - 1, baseBotY - 6, '#f2c952');
      setPx(data, w, h, cx + 1, baseBotY - 6, '#d4a83b');
      setPx(data, w, h, cx, baseBotY - 5, '#f2c952');
      if (isLitTime) emitWindowGlow(cx, baseBotY - 6, '#ffcf5c', 150, 50);
    }
  } else if (isGym || isStudio) {
    // Upper clerestory lit window band + rooftop acoustic dish / "ON AIR" beacon
    if (isNear) {
      const stripCol = isStudio ? (isLitTime ? '#a88cff' : '#4a3d75') : (isLitTime ? '#f2cb72' : '#4a5566');
      for (let d = 3; d <= halfSpan - 3; d += 2) {
        const wx = cx - 1 - d;
        const wy = baseBotY - Math.floor(d * 0.5) - Math.max(6, wallH - 3);
        setPx(data, w, h, wx, wy, stripCol);
        if (isLitTime) emitWindowGlow(wx, wy, isStudio ? '#a682ff' : '#ffbe5c', 130, 42);
      }
      if (isStudio) {
        // Rooftop recording beacon & acoustic dish
        const bx = cx + 3;
        const by = flagAnchorRoofY - 1;
        setPx(data, w, h, bx, by, '#525866');
        setPx(data, w, h, bx, by - 1, isLitTime ? '#ff4f64' : '#9c3643');
        if (isLitTime) emitWindowGlow(bx, by - 1, '#ff4f64', 180, 66);
      }
    }
  } else if (isStripClub) {
    // 4 Architectural Strip Club Variants (Velvet Lounge, Club Onyx, Neon Peach, Showgirl Palace)
    const variantIdx = (key.variant & 3) ^ (key.assetKey.endsWith('_02') ? 2 : 0);
    const pinkNeon = variantIdx === 2 ? '#ff84b8' : variantIdx === 1 ? '#ff47a3' : '#e040fb';
    const goldTrim = variantIdx === 1 || variantIdx === 3 ? '#ffd66b' : '#ff6eb4';
    if (isNear) {
      // Velvet rope stanchions flanking entrance
      for (const sx of [cx - 8, cx - 3]) {
        setPx(data, w, h, sx, baseBotY - 1, goldTrim);
        setPx(data, w, h, sx, baseBotY - 2, '#b8254d');
      }
      // Corner blade neon or chasing marquee crown depending on variant
      if (variantIdx === 0 || variantIdx === 2) {
        for (let zy = 2; zy <= 8; zy++) {
          setPx(data, w, h, cx - 1, baseBotY - zy, isLitTime ? (zy % 2 === 0 ? pinkNeon : goldTrim) : '#75315c');
          if (isLitTime && zy % 2 === 0) emitWindowGlow(cx - 1, baseBotY - zy, pinkNeon, 185, 68);
        }
        if (variantIdx === 2) {
          // Twin side-alley VIP lamp
          setPx(data, w, h, cx + 4, baseBotY - 4, isLitTime ? '#ff84b8' : '#7a3e58');
          if (isLitTime) emitWindowGlow(cx + 4, baseBotY - 4, '#ff84b8', 150, 48);
        }
      } else {
        // Chasing bulb rooftop marquee crown
        const sy = flagAnchorRoofY - 1;
        for (let dx = -5; dx <= 4; dx++) {
          setPx(data, w, h, cx + dx, sy, '#241422');
          const bulb = (dx & 1) === 0 ? pinkNeon : goldTrim;
          setPx(data, w, h, cx + dx, sy - 1, isLitTime ? bulb : '#7d3965');
          if (variantIdx === 3) {
            setPx(data, w, h, cx + dx, sy - 2, isLitTime ? ((dx & 1) === 0 ? goldTrim : pinkNeon) : '#592647');
          }
          if (isLitTime && dx % 2 === 0) emitWindowGlow(cx + dx, sy - 1, bulb, 190, 72);
        }
        highestRoofY = Math.min(highestRoofY, sy - (variantIdx === 3 ? 3 : 2));
      }
    } else if (isLitTime) {
      emitWindowGlow(cx - 1, baseBotY - 4, pinkNeon, 175, 58);
    }
  } else if (isNightclub) {
    // 4 Architectural Nightclub Variants (Warehouse Rave, Glass Cube, Afterhours, Skyline Rooftop)
    const variantIdx = (key.variant & 3) ^ (key.assetKey.endsWith('_02') ? 1 : 0);
    const cyanNeon = variantIdx === 2 ? '#ffb85c' : '#00e5ff';
    const uvNeon = variantIdx === 0 ? '#9d5cff' : '#7c4dff';
    if (isNear) {
      // Velvet queue stanchions
      for (const sx of [cx - 9, cx - 5, cx - 2]) {
        setPx(data, w, h, sx, baseBotY - 1, '#c8d1de');
      }
      if (variantIdx === 0) {
        // Rooftop laser sky-beams & rave vents
        const sy = flagAnchorRoofY - 1;
        for (let step = 0; step < 6; step++) {
          setPx(data, w, h, cx - 3 - step, sy - step, isLitTime ? (step % 2 === 0 ? cyanNeon : '#7ef3ff') : '#2a4a5e');
          setPx(data, w, h, cx + 2 + step, sy - step, isLitTime ? (step % 2 === 0 ? uvNeon : '#b894ff') : '#382a5e');
        }
        if (isLitTime) {
          emitWindowGlow(cx - 4, sy - 3, cyanNeon, 175, 68);
          emitWindowGlow(cx + 3, sy - 3, uvNeon, 175, 68);
        }
        highestRoofY = Math.min(highestRoofY, sy - 6);
      } else if (variantIdx === 1) {
        // Ultraviolet glass cube parapet light band
        for (let d = 2; d <= halfSpan - 2; d++) {
          const lx = cx - 1 - d;
          const ly = flagAnchorRoofY + Math.floor(d * 0.5);
          setPx(data, w, h, lx, ly, isLitTime ? (d % 2 === 0 ? cyanNeon : uvNeon) : '#2e3e5c');
          if (isLitTime && d % 3 === 0) emitWindowGlow(lx, ly, cyanNeon, 165, 58);
        }
      } else if (variantIdx === 2) {
        // Afterhours glowing sunken entrance + dual roof beacons
        for (let d = 3; d <= 8; d++) {
          setPx(data, w, h, cx - 1 - d, baseBotY - Math.floor(d * 0.5) - 1, isLitTime ? '#ffb85c' : '#5e4326');
        }
        for (const rx of [cx - 3, cx + 3]) {
          setPx(data, w, h, rx, flagAnchorRoofY - 1, '#323a4a');
          setPx(data, w, h, rx, flagAnchorRoofY - 2, isLitTime ? '#00e5ff' : '#2a566b');
          if (isLitTime) emitWindowGlow(rx, flagAnchorRoofY - 2, '#00e5ff', 175, 60);
        }
      } else {
        // Skyline twin vertical neon spine blades
        for (let zy = 2; zy <= Math.max(6, wallH - 1); zy++) {
          setPx(data, w, h, cx - 1, baseBotY - zy, isLitTime ? cyanNeon : '#28586e');
          setPx(data, w, h, cx + 1, baseBotY - zy, isLitTime ? uvNeon : '#422c73');
          if (isLitTime && zy % 3 === 0) {
            emitWindowGlow(cx, baseBotY - zy, cyanNeon, 175, 66);
          }
        }
      }
    } else if (isLitTime) {
      emitWindowGlow(cx, flagAnchorRoofY - 1, cyanNeon, 175, 56);
    }
  } else if (isBarber) {
    // Classic red-white-blue rotating barber pole accent on front spine
    if (isNear) {
      const px = cx - 1;
      for (let zy = 2; zy <= 6; zy++) {
        const c = zy % 3 === 0 ? '#e34848' : zy % 3 === 1 ? '#f2f2ef' : '#3a78c4';
        setPx(data, w, h, px, baseBotY - zy, c);
      }
      if (isLitTime) emitWindowGlow(px, baseBotY - 4, '#ffd9a8', 132, 42);
    }
  }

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
  if (emCtx && emImg && emCanvas) {
    emCtx.putImageData(emImg, 0, 0);
  }
  const result: PixelBuildingResult = {
    canvas,
    emissiveCanvas: emCanvas,
    baseH,
    totalH,
    roofCrownPx,
    roofTopPx: Math.max(0, highestRoofY),
  };
  buildingCache.set(cacheId, result);
  return result;
}
