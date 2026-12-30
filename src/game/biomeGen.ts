import type { CityBiome, Tile, ZoneType } from './types';

export interface BiomeShapeOptions {
  biome: CityBiome;
  settlementKind: 'city' | 'town';
}

const NATURAL_PATCH_ZONES = new Set<ZoneType>(['desert', 'woods', 'beach', 'meadow', 'rural']);

const PATCH_NAMES: Record<'desert' | 'woods' | 'beach' | 'meadow' | 'rural', string[]> = {
  desert: [
    'Red Rock Flats',
    'Silver Dunes',
    'Mojave Wash',
    'Dry Alkali Basin',
    'Sagebrush Mesa',
    'Cinder Arroyos',
    'Ironwood Flats',
    'Dustbowl Reach',
  ],
  woods: [
    'Cedar Timberline',
    'Pine Ridge',
    'Blackbark Woods',
    'North Hemlocks',
    'Spruce Hollow',
    'Briar Forest',
    'Iron Pine Tract',
    'Wolf Creek Timber',
  ],
  beach: [
    'Salt Cove Dunes',
    'Driftwood Shore',
    'South Sandbar',
    'Tidewater Beach',
    'Shellbank Point',
    'Breakwater Sands',
    'Oyster Flats',
  ],
  meadow: [
    'Mill Pasture',
    'Clover Fields',
    'Broadleaf Meadow',
    'Haywire Flats',
    'Old Orchard Range',
    'Long Grass Hollow',
    'Foxglove Field',
  ],
  rural: [
    'County Line',
    'Backroad Strip',
    'Old Route 9',
    'Gravel Spur',
    'Freight Siding',
    'Outpost Crossing',
  ],
};

interface RuralStructSpec {
  assetKey: string;
  label: string;
  price: number;
  rent: number;
  height: number;
  heat: number;
  rep: number;
  buyable: boolean;
  isIndoor: boolean;
}

const RURAL_STRUCT_SPECS: Record<string, RuralStructSpec> = {
  env_barn_silo: {
    assetKey: 'env_barn_silo',
    label: 'Old Barn & Silo',
    price: 7800,
    rent: 360,
    height: 11,
    heat: 8,
    rep: 8,
    buyable: true,
    isIndoor: true,
  },
  env_trailer_park: {
    assetKey: 'env_trailer_park',
    label: 'Single-Wide Trailer Lot',
    price: 5400,
    rent: 290,
    height: 7,
    heat: 14,
    rep: 10,
    buyable: true,
    isIndoor: true,
  },
  env_scrap_yard: {
    assetKey: 'env_scrap_yard',
    label: 'Auto Scrapyard',
    price: 8200,
    rent: 390,
    height: 9,
    heat: 16,
    rep: 12,
    buyable: true,
    isIndoor: true,
  },
  env_water_tower: {
    assetKey: 'env_water_tower',
    label: 'County Water Tower',
    price: 0,
    rent: 0,
    height: 16,
    heat: 6,
    rep: 4,
    buyable: false,
    isIndoor: false,
  },
  env_motel_strip: {
    assetKey: 'env_motel_strip',
    label: 'Route 9 Motor Inn',
    price: 11200,
    rent: 540,
    height: 9,
    heat: 18,
    rep: 12,
    buyable: true,
    isIndoor: true,
  },
  env_desert_outpost: {
    assetKey: 'env_desert_outpost',
    label: 'Dry-Heat Outpost',
    price: 6800,
    rent: 330,
    height: 8,
    heat: 12,
    rep: 9,
    buyable: true,
    isIndoor: true,
  },
  env_desert_solar: {
    assetKey: 'env_desert_solar',
    label: 'Solar Relay Array',
    price: 0,
    rent: 0,
    height: 7,
    heat: 4,
    rep: 5,
    buyable: false,
    isIndoor: false,
  },
  env_forest_cabin: {
    assetKey: 'env_forest_cabin',
    label: 'Woodland Cabin',
    price: 6900,
    rent: 320,
    height: 9,
    heat: 6,
    rep: 8,
    buyable: true,
    isIndoor: true,
  },
  env_logging_yard: {
    assetKey: 'env_logging_yard',
    label: 'Timber & Sawmill Lot',
    price: 9400,
    rent: 440,
    height: 10,
    heat: 10,
    rep: 10,
    buyable: true,
    isIndoor: true,
  },
  env_bait_shack: {
    assetKey: 'env_bait_shack',
    label: 'Bait & Tackle Shack',
    price: 6200,
    rent: 310,
    height: 8,
    heat: 8,
    rep: 9,
    buyable: true,
    isIndoor: true,
  },
  env_power_substation: {
    assetKey: 'env_power_substation',
    label: 'Power Substation',
    price: 0,
    rent: 0,
    height: 11,
    heat: 6,
    rep: 5,
    buyable: false,
    isIndoor: false,
  },
  env_pump_house: {
    assetKey: 'env_pump_house',
    label: 'Water Pump House',
    price: 0,
    rent: 0,
    height: 9,
    heat: 5,
    rep: 5,
    buyable: false,
    isIndoor: true,
  },
};

function hash2d(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(seed: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const ux = xf * xf * (3 - 2 * xf);
  const uy = yf * yf * (3 - 2 * yf);
  const n00 = hash2d(seed, xi, yi);
  const n10 = hash2d(seed, xi + 1, yi);
  const n01 = hash2d(seed, xi, yi + 1);
  const n11 = hash2d(seed, xi + 1, yi + 1);
  const a = n00 + (n10 - n00) * ux;
  const b = n01 + (n11 - n01) * ux;
  return a + (b - a) * uy;
}

/**
 * Deterministically picks a balanced city biome from the seed, gently
 * informed by geography so coastal bays favor coastal/mixed and basins
 * have a realistic chance of Nevada-style desert cities.
 */
export function pickCityBiome(
  citySeed: number,
  geographyType: string,
  rng: () => number
): CityBiome {
  const roll = rng();
  if (geographyType === 'coastal_bay') {
    if (roll < 0.44) return 'coastal';
    if (roll < 0.72) return 'mixed';
    if (roll < 0.90) return 'temperate';
    return 'forest';
  }
  if (geographyType === 'central_lake') {
    if (roll < 0.28) return 'desert';
    if (roll < 0.56) return 'forest';
    if (roll < 0.78) return 'mixed';
    return 'temperate';
  }
  if (geographyType === 'inland_corridor') {
    if (roll < 0.34) return 'desert';
    if (roll < 0.64) return 'temperate';
    if (roll < 0.84) return 'forest';
    return 'mixed';
  }
  // Rivers & confluences: even variety across all 5 biomes
  if (roll < 0.24) return 'temperate';
  if (roll < 0.46) return 'desert';
  if (roll < 0.68) return 'forest';
  if (roll < 0.86) return 'mixed';
  return 'coastal';
}

function getBiomeRuralPool(biome: CityBiome): string[] {
  switch (biome) {
    case 'desert':
      return ['env_desert_outpost', 'env_motel_strip', 'env_trailer_park', 'env_scrap_yard', 'env_desert_solar', 'env_water_tower', 'env_power_substation'];
    case 'forest':
      return ['env_forest_cabin', 'env_logging_yard', 'env_barn_silo', 'env_water_tower', 'env_pump_house', 'env_trailer_park'];
    case 'coastal':
      return ['env_bait_shack', 'env_motel_strip', 'env_trailer_park', 'env_water_tower', 'env_pump_house', 'env_scrap_yard'];
    case 'mixed':
      return ['env_barn_silo', 'env_desert_outpost', 'env_forest_cabin', 'env_trailer_park', 'env_scrap_yard', 'env_motel_strip', 'env_power_substation', 'env_pump_house'];
    default:
      return ['env_barn_silo', 'env_trailer_park', 'env_scrap_yard', 'env_water_tower', 'env_motel_strip', 'env_power_substation', 'env_pump_house'];
  }
}

function applyRuralStructure(tile: Tile, key: string): void {
  const spec = RURAL_STRUCT_SPECS[key];
  if (!spec) return;
  tile.zone = 'rural';
  tile.zoneType = 'rural';
  tile.assetKey = spec.assetKey;
  tile.label = spec.label;
  tile.poiType = null;
  tile.landmark = null;
  tile.lotId = undefined;
  tile.lotWidth = 1;
  tile.lotHeight = 1;
  tile.isLotAnchor = true;
  tile.isIndoor = spec.isIndoor;
  tile.price = spec.price;
  tile.rent = spec.rent;
  tile.owner = spec.buyable ? null : 'city';
  tile.gangId = null;
  tile.turfOwnerId = null;
  tile.height = spec.height;
  tile.heatLevel = spec.heat;
  tile.heat = spec.heat;
  tile.rep = spec.rep;
  tile.footTraffic = spec.buyable ? 22 : 10;
  tile.visibility = 56;
  const ruralProps: string[] = [];
  const pRoll = (tile.col * 17 + tile.row * 31) & 7;
  if (key === 'env_barn_silo') {
    ruralProps.push('prop_fence_wood');
    if (pRoll < 4) ruralProps.push('prop_hay_bale');
  } else if (key === 'env_trailer_park') {
    ruralProps.push('prop_propane_tank');
    if (pRoll % 2 === 0) ruralProps.push('prop_utility_pole');
  } else if (key === 'env_scrap_yard') {
    ruralProps.push('prop_fence_chain', 'prop_rusted_wreck');
  } else if (key === 'env_motel_strip') {
    if (pRoll < 5) ruralProps.push('prop_utility_pole');
  } else if (key === 'env_power_substation' || key === 'env_pump_house' || key === 'env_water_tower') {
    ruralProps.push('prop_fence_chain');
    if (pRoll % 2 === 0) ruralProps.push('prop_utility_pole');
  } else if (key === 'env_desert_outpost') {
    ruralProps.push('prop_propane_tank');
    if (pRoll < 4) ruralProps.push('prop_roadside_sign');
  }
  tile.propKeys = ruralProps.length > 0 ? ruralProps : undefined;
}

function applyOpenTerrainTile(
  tile: Tile,
  zone: 'desert' | 'woods' | 'beach' | 'meadow',
  nVal: number,
  hVal: number
): void {
  tile.zone = zone;
  tile.zoneType = zone;
  tile.poiType = null;
  tile.landmark = null;
  tile.lotId = undefined;
  tile.lotWidth = 1;
  tile.lotHeight = 1;
  tile.isLotAnchor = true;
  tile.isIndoor = false;
  tile.price = 0;
  tile.rent = 0;
  tile.owner = 'city';
  tile.gangId = null;
  tile.turfOwnerId = null;
  tile.propKeys = undefined;
  tile.footTraffic = zone === 'beach' ? 28 : 10;
  tile.visibility = zone === 'woods' ? 32 : 76;
  tile.heatLevel = zone === 'beach' ? 9 : 4;
  tile.heat = tile.heatLevel;
  tile.rep = 2;

  if (zone === 'desert') {
    if (nVal > 0.76) {
      tile.assetKey = 'env_desert_mesa';
      tile.label = 'Red Rock Mesa';
      tile.height = 9;
    } else if (hVal < 0.28) {
      tile.assetKey = 'env_desert_cactus';
      tile.label = 'Saguaro & Scrub';
      tile.height = 4;
    } else if (hVal > 0.90) {
      tile.assetKey = 'env_desert_solar';
      tile.label = 'Solar Relay Array';
      tile.height = 5;
      tile.propKeys = ['prop_fence_chain'];
    } else {
      tile.assetKey = 'env_desert_sand';
      tile.label = 'Desert Sand Flats';
      tile.height = 2;
      if (hVal > 0.72 && hVal < 0.80) tile.propKeys = ['prop_roadside_sign'];
    }
  } else if (zone === 'woods') {
    if (nVal > 0.79) {
      tile.assetKey = 'env_rock_outcrop';
      tile.label = 'Granite Outcrop';
      tile.height = 7;
    } else {
      tile.assetKey = 'env_pine_woods';
      tile.label = 'Pine Timber Woods';
      tile.height = 5;
    }
  } else if (zone === 'beach') {
    if (hVal < 0.28) {
      tile.assetKey = 'env_dune_grass';
      tile.label = 'Dune Grass';
      tile.height = 3;
    } else if (hVal > 0.85) {
      tile.assetKey = 'env_beach_boardwalk';
      tile.label = 'Weathered Boardwalk';
      tile.height = 3;
    } else {
      tile.assetKey = 'env_beach_sand';
      tile.label = 'Sandy Shore';
      tile.height = 2;
    }
  } else {
    if (hVal > 0.80) {
      tile.assetKey = 'env_dirt_track';
      tile.label = 'Backcountry Dirt Strip';
      tile.height = 2;
      if (hVal > 0.88) tile.propKeys = ['prop_roadside_sign'];
      else if (hVal > 0.84) tile.propKeys = ['prop_fence_wood'];
    } else {
      tile.assetKey = 'env_meadow_field';
      tile.label = 'Open Pasture';
      tile.height = 2;
      if (hVal > 0.62 && hVal < 0.70) tile.propKeys = ['prop_hay_bale'];
      else if (hVal < 0.14) tile.propKeys = ['prop_fence_wood'];
    }
  }
}

function chooseOutskirtZone(
  biome: CityBiome,
  col: number,
  row: number,
  seed: number,
  nearWater: boolean
): 'desert' | 'woods' | 'beach' | 'meadow' {
  if (nearWater && (biome === 'coastal' || biome === 'mixed')) return 'beach';
  const patchN = smoothNoise(seed + 409, col * 0.24, row * 0.24);
  if (biome === 'desert') {
    return patchN > 0.22 ? 'desert' : 'meadow';
  }
  if (biome === 'forest') {
    return patchN > 0.28 ? 'woods' : 'meadow';
  }
  if (biome === 'coastal') {
    if (nearWater || patchN > 0.6) return 'beach';
    return patchN > 0.28 ? 'meadow' : 'woods';
  }
  if (biome === 'mixed') {
    // Contrasting pockets: e.g. desert flats vs pine woods/meadow
    const split = smoothNoise(seed + 887, col * 0.14, row * 0.14);
    if (split > 0.56) return 'desert';
    if (split > 0.30) return 'woods';
    return 'meadow';
  }
  // temperate
  return patchN > 0.54 ? 'woods' : 'meadow';
}

function assignContiguousPatchNames(tiles: Tile[], gridSize: number, seed: number): void {
  const byPos = new Map<string, Tile>();
  for (const t of tiles) byPos.set(`${t.col},${t.row}`, t);
  const visited = new Set<string>();
  const usedCounters: Record<string, number> = {};

  for (const start of tiles) {
    if (!NATURAL_PATCH_ZONES.has(start.zone) || visited.has(start.id)) continue;
    const z = start.zone as 'desert' | 'woods' | 'beach' | 'meadow' | 'rural';
    const queue: Tile[] = [start];
    const group: Tile[] = [];
    visited.add(start.id);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      group.push(cur);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = cur.col + dc;
        const nr = cur.row + dr;
        if (nc < 0 || nr < 0 || nc >= gridSize || nr >= gridSize) continue;
        const nb = byPos.get(`${nc},${nr}`);
        if (!nb || visited.has(nb.id) || nb.zone !== z) continue;
        visited.add(nb.id);
        queue.push(nb);
      }
    }

    const pool = PATCH_NAMES[z];
    const idx = ((usedCounters[z] ?? 0) + Math.floor(hash2d(seed, start.col, start.row) * pool.length)) % pool.length;
    usedCounters[z] = (usedCounters[z] ?? 0) + 1;
    const pName = pool[idx];

    for (const member of group) {
      member.patchName = pName;
      // Keep natural structure labels specific, only unify plain terrain names
      if (
        member.assetKey === 'env_desert_sand' ||
        member.assetKey === 'env_pine_woods' ||
        member.assetKey === 'env_beach_sand' ||
        member.assetKey === 'env_meadow_field'
      ) {
        member.label = pName;
      }
    }
  }
}

/**
 * Unifies biome terrain batching, outer-ring shaping, and rural structures
 * across both normal cities and neighboring towns.
 */
export function applyBiomeAndSettlementShaping(
  tiles: Tile[],
  gridSize: number,
  citySeed: number,
  opts: BiomeShapeOptions
): void {
  const { biome, settlementKind } = opts;
  const mid = (gridSize - 1) / 2;
  const byPos = new Map<string, Tile>();
  for (const t of tiles) byPos.set(`${t.col},${t.row}`, t);

  const hasAdjRoad = (c: number, r: number) =>
    Boolean(
      byPos.get(`${c - 1},${r}`)?.isRoad ||
      byPos.get(`${c + 1},${r}`)?.isRoad ||
      byPos.get(`${c},${r - 1}`)?.isRoad ||
      byPos.get(`${c},${r + 1}`)?.isRoad
    );
  const hasAdjWater = (c: number, r: number) =>
    Boolean(
      byPos.get(`${c - 1},${r}`)?.isWater ||
      byPos.get(`${c + 1},${r}`)?.isWater ||
      byPos.get(`${c},${r - 1}`)?.isWater ||
      byPos.get(`${c},${r + 1}`)?.isWater
    );

  const ruralPool = getBiomeRuralPool(biome);

  for (const t of tiles) {
    if (t.isWater || t.isHome || t.rail || t.railStopFacing) continue;
    const nearWater = hasAdjWater(t.col, t.row);
    const nearRoad = hasAdjRoad(t.col, t.row);
    const dist = Math.hypot(t.col - mid, t.row - mid);
    const nVal = smoothNoise(citySeed + 911, t.col * 0.28, t.row * 0.28);
    const hVal = hash2d(citySeed + 613, t.col, t.row);
    const isProtectedPoi = Boolean(t.poiType && t.poiType !== 'park');

    if (settlementKind === 'town') {
      const coreRadius = 6.2;
      const isMainCross = (t.col === Math.floor(mid) || t.row === Math.floor(mid)) && t.isRoad;
      if (isMainCross) {
        t.heatLevel = Math.max(2, Math.round(t.heatLevel * 0.5));
        t.footTraffic = Math.max(12, Math.round(t.footTraffic * 0.6));
        continue;
      }
      // Keep town core tight and lower-rise
      if (dist <= coreRadius) {
        if (!t.isRoad) {
          t.height = Math.min(t.height, 14);
          t.heatLevel = Math.max(4, Math.round(t.heatLevel * 0.55));
        }
        // Coastal/desert towns still swap plain water-edge or park edges naturally
        if (t.zone === 'park' && !t.poiType && biome === 'desert') {
          applyOpenTerrainTile(t, 'desert', nVal, hVal);
        } else if (nearWater && !t.isRoad && !t.poiType && biome === 'coastal') {
          applyOpenTerrainTile(t, 'beach', nVal, hVal);
        }
        continue;
      }

      // Preserve planned connected outer-town highway/road spurs cleanly without chopping them into stubs
      if (t.isRoad) {
        t.heatLevel = Math.max(2, Math.round(t.heatLevel * 0.55));
        continue;
      }

      if (isProtectedPoi) continue;

      // Place authentic rural buildings along roads or outskirts (never on rail corridor)
      if (!t.rail && nearRoad && hVal < 0.34 && dist < coreRadius + 4.4) {
        const structKey = ruralPool[Math.floor(hash2d(citySeed + 227, t.col, t.row) * ruralPool.length)];
        applyRuralStructure(t, structKey);
      } else if (!t.rail && hVal > 0.88 && dist < coreRadius + 5.2) {
        const structKey = ruralPool[Math.floor(hash2d(citySeed + 313, t.col, t.row) * ruralPool.length)];
        applyRuralStructure(t, structKey);
      } else {
        const oz = chooseOutskirtZone(biome, t.col, t.row, citySeed, nearWater);
        applyOpenTerrainTile(t, oz, nVal, hVal);
        if (t.rail) t.label = 'Rail Corridor';
      }
      continue;
    }

    // ---------------- NORMAL CITY ----------------
    if (t.isRoad || isProtectedPoi) continue;

    // 1. Waterline beaches for coastal & mixed cities
    if (nearWater && t.zone !== 'waterfront' && (biome === 'coastal' || (biome === 'mixed' && nVal > 0.45))) {
      if (hVal < 0.14 && nearRoad) {
        applyRuralStructure(t, 'env_bait_shack');
      } else {
        applyOpenTerrainTile(t, 'beach', nVal, hVal);
      }
      continue;
    }

    // 2. Replace generic outer 'park' sprawl with cohesive biome terrain patches
    //    while keeping real manicured parks (poiType === 'park', courts, ponds) intact
    const isOuterEdge = dist >= gridSize * 0.39 || t.col <= 1 || t.col >= gridSize - 2 || t.row <= 1 || t.row >= gridSize - 2;
    if (t.zone === 'park' && !t.poiType && t.assetKey !== 'env_park_pond') {
      if (biome === 'desert') {
        applyOpenTerrainTile(t, 'desert', nVal, hVal);
      } else if (biome === 'forest') {
        applyOpenTerrainTile(t, 'woods', nVal, hVal);
      } else if (biome === 'coastal') {
        applyOpenTerrainTile(t, nearWater ? 'beach' : 'meadow', nVal, hVal);
      } else if (biome === 'mixed') {
        const oz = chooseOutskirtZone('mixed', t.col, t.row, citySeed, nearWater);
        applyOpenTerrainTile(t, oz, nVal, hVal);
      } else if (isOuterEdge || nVal > 0.56) {
        // Temperate: keep some true inner parks, swap outer/wild ones to woods or meadow
        applyOpenTerrainTile(t, nVal > 0.62 ? 'woods' : 'meadow', nVal, hVal);
      }
      continue;
    }

    // 3. Give desert, forest, coastal, and mixed normal cities authentic outer pockets + rural landmarks
    if (isOuterEdge && biome !== 'temperate' && !t.turfOwnerId && (t.zone === 'suburbs' || t.zone === 'industrial' || t.zone === 'hood')) {
      const pocketThreshold = biome === 'desert' ? 0.50 : biome === 'forest' ? 0.54 : biome === 'mixed' ? 0.56 : 0.62;
      if (nVal > pocketThreshold) {
        if (!t.rail && nearRoad && hVal < 0.24) {
          const structKey = ruralPool[Math.floor(hash2d(citySeed + 193, t.col, t.row) * ruralPool.length)];
          applyRuralStructure(t, structKey);
        } else {
          const oz = chooseOutskirtZone(biome, t.col, t.row, citySeed, nearWater);
          applyOpenTerrainTile(t, oz, nVal, hVal);
          if (t.rail) t.label = 'Rail Corridor';
        }
      }
    }
  }

  // Reconcile any multi-tile lots that lost a tile to rural/open terrain shaping
  const lots = new Map<string, Tile[]>();
  for (const t of tiles) {
    if (!t.lotId) continue;
    const arr = lots.get(t.lotId);
    if (arr) arr.push(t);
    else lots.set(t.lotId, [t]);
  }
  for (const members of lots.values()) {
    const anchor = members.find((m) => m.isLotAnchor);
    const expected = anchor ? (anchor.lotWidth ?? 1) * (anchor.lotHeight ?? 1) : 1;
    if (!anchor || expected <= 1 || members.length !== expected) {
      for (const m of members) {
        m.lotId = undefined;
        m.lotWidth = 1;
        m.lotHeight = 1;
        m.isLotAnchor = true;
      }
    }
  }

  // Group contiguous same-zone natural tiles into shared named patches
  assignContiguousPatchNames(tiles, gridSize, citySeed);
}
