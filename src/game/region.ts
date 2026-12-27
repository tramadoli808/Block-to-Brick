import { pickCityBiome } from './biomeGen';
import { generateProceduralCity, type GeneratedCity, type GeographyArchetype } from './cityGenerator';
import { GRID_SIZE } from './data';
import type {
  CityBiome,
  CityCrisisKind,
  FeedEntry,
  GameState,
  GangId,
  RegionConnector,
  RegionConnectorKind,
  RegionCrossingMethod,
  RegionSeaAction,
  RegionSector,
  RegionSectorKey,
  RegionSectorKind,
  RegionSectorSnapshot,
  RegionState,
  RegionTilePatch,
  Tile,
} from './types';
import { clamp } from './utils';

export const REGION_PLUGIN_ID = 'neighbor_region';
export const REGION_BUFFER_TILES = 0;

/** Effective layout gap between 3x3 sectors (always 0 for seamless flush tiling, including legacy saves). */
export function getRegionBufferTiles(_region?: RegionState | null): number {
  return 0;
}

export interface RegionSlotDef {
  key: RegionSectorKey;
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
  label: string;
}

export const REGION_SLOTS: RegionSlotDef[] = [
  { key: 'NW', dx: -1, dy: -1, label: 'Northwest' },
  { key: 'N', dx: 0, dy: -1, label: 'North' },
  { key: 'NE', dx: 1, dy: -1, label: 'Northeast' },
  { key: 'W', dx: -1, dy: 0, label: 'West' },
  { key: 'C', dx: 0, dy: 0, label: 'Center' },
  { key: 'E', dx: 1, dy: 0, label: 'East' },
  { key: 'SW', dx: -1, dy: 1, label: 'Southwest' },
  { key: 'S', dx: 0, dy: 1, label: 'South' },
  { key: 'SE', dx: 1, dy: 1, label: 'Southeast' },
];

export const REGION_KEY_GRID: RegionSectorKey[][] = [
  ['NW', 'N', 'NE'],
  ['W', 'C', 'E'],
  ['SW', 'S', 'SE'],
];

export const NEIGHBOR_SECTOR_KEYS: RegionSectorKey[] = ['NW', 'N', 'NE', 'W', 'E', 'SW', 'S', 'SE'];

const CITY_NAMES = [
  'Harborview',
  'Port Mercer',
  'Eastgate',
  'Redbrook',
  'Bayside',
  'Ironport',
  'Kensington',
  'Clearport',
  'Southwick',
  'Bridgehaven',
  'New Camden',
  'Westfall',
  'Lindenberg',
  'Oakbridge',
  'Marrow Bay',
];

const TOWN_NAMES = [
  'Millford',
  'Pine Crossing',
  'Bell Creek',
  'Harbor Point',
  'Cedar Hollow',
  'Alder Town',
  'Briar Run',
  'Marshfield',
  'Stonebridge',
  'Wrenfield',
  'Copper Mill',
  'Salt Flats',
  'Elmhurst',
  'Ferryville',
  'Lowell Ridge',
];

const OCEAN_NAMES = [
  'Outer Reach',
  'Graywater Bay',
  'South Channel',
  'Blacktide Sound',
  'Mariner Strait',
  'East Coast Shelf',
];

const LAKE_NAMES = [
  'Mirror Basin',
  'Cinder Lake',
  'North Reservoir',
  'Coldwater Lake',
  'Silver Reach',
];

const CITY_VIBES = [
  'Heavy port & corner hustle',
  'Tight mid-rise grids & precinct patrols',
  'Old brick industrial sprawl',
  'Busy commercial strips & transit lanes',
];

const TOWN_VIBES = [
  'Quiet main street & open woods',
  'Low heat county road & diner strip',
  'Small mill settlement & backroads',
  'Sleepy lakeside blocks & sparse eyes',
];

const WATER_VIBES = [
  'Open chop, gulls & channel buoys',
  'Deep shipping lane past the breakwater',
  'Calm flats with ferry wakes',
];

function makeSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(base: number, salt: number): number {
  let h = (base ^ Math.imul(salt, 2654435761)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) || 1;
}

function pickUnique(pool: string[], used: Set<string>, rng: () => number): string {
  const candidates = pool.filter((n) => !used.has(n));
  const list = candidates.length > 0 ? candidates : pool;
  const chosen = list[Math.floor(rng() * list.length)] ?? pool[0];
  used.add(chosen);
  return chosen;
}

function isWaterKind(kind: RegionSectorKind): boolean {
  return kind === 'ocean' || kind === 'lake';
}

export function isWaterSector(sector: RegionSector): boolean {
  return isWaterKind(sector.kind);
}

export function getSectorByKey(region: RegionState, key: RegionSectorKey): RegionSector {
  return region.sectors[key];
}

export function getActiveSector(region: RegionState): RegionSector {
  return region.sectors[region.activeSectorKey];
}

export function getSectorById(region: RegionState, sectorId: string): RegionSector | null {
  for (const slot of REGION_SLOTS) {
    const s = region.sectors[slot.key];
    if (s.id === sectorId) return s;
  }
  return null;
}

export function getSlotForKey(key: RegionSectorKey): RegionSlotDef {
  return REGION_SLOTS.find((s) => s.key === key) ?? REGION_SLOTS[4];
}

export function getRelativeOffset(
  activeKey: RegionSectorKey,
  targetKey: RegionSectorKey
): { dx: number; dy: number } {
  const sa = getSlotForKey(activeKey);
  const st = getSlotForKey(targetKey);
  return { dx: st.dx - sa.dx, dy: st.dy - sa.dy };
}

export function isAdjacentKeys(a: RegionSectorKey, b: RegionSectorKey): boolean {
  if (a === b) return false;
  const sa = getSlotForKey(a);
  const sb = getSlotForKey(b);
  return Math.abs(sa.dx - sb.dx) <= 1 && Math.abs(sa.dy - sb.dy) <= 1;
}

export function getConnectorBetween(
  a: RegionSector,
  b: RegionSector,
  seed: number
): RegionConnectorKind {
  const aWater = isWaterKind(a.kind);
  const bWater = isWaterKind(b.kind);
  if (aWater && bWater) return 'boat_lane';
  if (aWater || bWater) {
    const land = aWater ? b : a;
    if (land.kind === 'city') return 'ferry';
    return hashSeed(seed, a.seed ^ b.seed) % 2 === 0 ? 'ferry' : 'shore';
  }
  const diagonal = Math.abs(a.dx - b.dx) === 1 && Math.abs(a.dy - b.dy) === 1;
  if (a.kind === 'city' && b.kind === 'city') {
    if (diagonal) return 'highway';
    const hasRiver =
      (a.geographyType ?? '').includes('river') ||
      (b.geographyType ?? '').includes('river') ||
      (a.geographyType ?? '').includes('bay') ||
      (b.geographyType ?? '').includes('bay');
    return hasRiver && hashSeed(seed, a.seed + b.seed) % 2 === 0 ? 'bridge' : 'highway';
  }
  if (a.kind === 'town' && b.kind === 'town') {
    return hashSeed(seed, a.seed + b.seed) % 3 === 0 ? 'highway' : 'woods';
  }
  // City <-> Town
  return diagonal ? 'woods' : hashSeed(seed, a.seed + b.seed) % 3 === 0 ? 'bridge' : 'highway';
}

export function connectorLabel(kind: RegionConnectorKind): string {
  switch (kind) {
    case 'highway':
      return 'Highway';
    case 'bridge':
      return 'Bridge';
    case 'ferry':
      return 'Ferry Lane';
    case 'boat_lane':
      return 'Channel';
    case 'woods':
      return 'Backroad';
    case 'shore':
      return 'Shoreline';
  }
}

export function buildRegionConnectors(
  sectors: Record<RegionSectorKey, RegionSector>,
  clusterSeed: number
): RegionConnector[] {
  const out: RegionConnector[] = [];
  for (let i = 0; i < REGION_SLOTS.length; i++) {
    for (let j = i + 1; j < REGION_SLOTS.length; j++) {
      const a = sectors[REGION_SLOTS[i].key];
      const b = sectors[REGION_SLOTS[j].key];
      const distX = Math.abs(a.dx - b.dx);
      const distY = Math.abs(a.dy - b.dy);
      if (distX + distY !== 1 && !(distX === 1 && distY === 1)) continue;
      // Keep diagonal connectors light (only between adjacent land or water edges touching center)
      if (distX === 1 && distY === 1 && a.key !== 'C' && b.key !== 'C') continue;
      const kind = getConnectorBetween(a, b, clusterSeed);
      out.push({
        fromKey: a.key,
        toKey: b.key,
        kind,
        label: connectorLabel(kind),
      });
    }
  }
  return out;
}

export function findConnector(
  region: RegionState,
  fromKey: RegionSectorKey,
  toKey: RegionSectorKey
): RegionConnector | null {
  return (
    region.connectors.find(
      (c) =>
        (c.fromKey === fromKey && c.toKey === toKey) ||
        (c.fromKey === toKey && c.toKey === fromKey)
    ) ?? null
  );
}

/**
 * Generates a realistic 3x3 ring of neighboring cities, smaller towns,
 * and ocean/lake water around the player's current city without modifying
 * any existing save data when disabled.
 */
export function ensureRegionState(state: GameState): RegionState {
  if (state.region && state.region.version === 1 && state.region.sectors?.C) {
    // Keep active sector synced with live city meta
    const active = state.region.sectors[state.region.activeSectorKey];
    if (active) {
      active.name = state.city.name;
      active.economy = state.city.economy;
      active.heatLevel = state.city.heatLevel;
      active.policeSweepActive = state.city.policeSweepActive;
      active.playerHeat = state.player.heat;
      active.crisisHint = state.city.activeCrisis?.kind ?? null;
    }
    return state.region;
  }

  const clusterSeed = hashSeed(state.city.seed || 4242, 7719);
  const rng = makeSeededRng(clusterSeed);
  const usedNames = new Set<string>([state.city.name]);

  const homeGeo = state.city.geographyType ?? 'horizontal_river';
  const coastalHome = homeGeo === 'coastal_bay';
  const lakeHome = homeGeo === 'central_lake';

  // Choose sector kinds for the 8 outer slots:
  // Target balanced mix: 2-3 cities, 3-4 towns, 2-3 water sectors
  const slotPlan: Record<Exclude<RegionSectorKey, 'C'>, RegionSectorKind> = {
    NW: 'town',
    N: 'city',
    NE: 'town',
    W: 'town',
    E: 'city',
    SW: 'town',
    S: 'ocean',
    SE: 'ocean',
  };

  if (coastalHome) {
    slotPlan.E = 'ocean';
    slotPlan.SE = 'ocean';
    slotPlan.S = 'ocean';
    slotPlan.N = 'city';
    slotPlan.W = 'city';
    slotPlan.NW = 'town';
    slotPlan.NE = 'town';
    slotPlan.SW = 'town';
  } else if (lakeHome) {
    slotPlan.NE = 'lake';
    slotPlan.E = 'lake';
    slotPlan.N = 'city';
    slotPlan.W = 'town';
    slotPlan.S = 'city';
    slotPlan.SW = 'town';
    slotPlan.NW = 'town';
    slotPlan.SE = 'town';
  } else {
    // Rotate template deterministically for variety per seed
    const basePool: RegionSectorKind[] =
      rng() < 0.5
        ? ['city', 'city', 'town', 'town', 'town', 'ocean', 'ocean', 'lake']
        : ['city', 'city', 'city', 'town', 'town', 'town', 'lake', 'ocean'];
    // Shuffle
    for (let i = basePool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [basePool[i], basePool[j]] = [basePool[j], basePool[i]];
    }
    NEIGHBOR_SECTOR_KEYS.forEach((k, idx) => {
      slotPlan[k as Exclude<RegionSectorKey, 'C'>] = basePool[idx];
    });
  }

  const sectors = {} as Record<RegionSectorKey, RegionSector>;
  const geoChoices: GeographyArchetype[] = [
    'horizontal_river',
    'vertical_river',
    'diagonal_river',
    'coastal_bay',
    'central_lake',
    'split_confluence',
  ];

  for (const slot of REGION_SLOTS) {
    if (slot.key === 'C') {
      sectors.C = {
        id: `sec_C_${state.city.seed}`,
        key: 'C',
        dx: 0,
        dy: 0,
        name: state.city.name,
        kind: 'city',
        seed: state.city.seed,
        geographyType: state.city.geographyType,
        biome: state.city.biome ?? 'temperate',
        waterName: state.city.waterName,
        economy: state.city.economy,
        heatLevel: state.city.heatLevel,
        policeSweepActive: state.city.policeSweepActive,
        crisisHint: state.city.activeCrisis?.kind ?? null,
        playerHeat: state.player.heat,
        populationLabel: 'Home Metro',
        vibe: 'Your starting city grid',
        lastVisitedTurn: state.turn,
        snapshot: null,
      };
      continue;
    }

    const kind = slotPlan[slot.key as Exclude<RegionSectorKey, 'C'>];
    const seed = hashSeed(clusterSeed, (slot.dx + 2) * 31 + (slot.dy + 2) * 97 + 13);
    const econ =
      kind === 'city'
        ? clamp(Math.round(45 + rng() * 40), 25, 95)
        : kind === 'town'
          ? clamp(Math.round(35 + rng() * 35), 20, 80)
          : 50;
    const heat =
      kind === 'city'
        ? clamp(Math.round(28 + rng() * 46), 15, 85)
        : kind === 'town'
          ? clamp(Math.round(10 + rng() * 28), 5, 45)
          : 5;
    const sweep = kind === 'city' && heat >= 66 && rng() < 0.45;
    const name =
      kind === 'city'
        ? pickUnique(CITY_NAMES, usedNames, rng)
        : kind === 'town'
          ? pickUnique(TOWN_NAMES, usedNames, rng)
          : kind === 'ocean'
            ? pickUnique(OCEAN_NAMES, usedNames, rng)
            : pickUnique(LAKE_NAMES, usedNames, rng);
    const popLabel =
      kind === 'city'
        ? `${Math.floor(180 + rng() * 620)}k`
        : kind === 'town'
          ? `${Math.floor(4 + rng() * 28)}k`
          : kind === 'ocean'
            ? 'Open Sea'
            : 'Inland Water';
    const vibePool = kind === 'city' ? CITY_VIBES : kind === 'town' ? TOWN_VIBES : WATER_VIBES;
    const geo =
      kind === 'ocean'
        ? 'coastal_bay'
        : kind === 'lake'
          ? 'central_lake'
          : geoChoices[Math.floor(rng() * geoChoices.length)];

    const secBiome: CityBiome | undefined =
      kind === 'ocean' || kind === 'lake' ? undefined : pickCityBiome(seed, geo, rng);

    sectors[slot.key] = {
      id: `sec_${slot.key}_${seed}`,
      key: slot.key,
      dx: slot.dx,
      dy: slot.dy,
      name,
      kind,
      seed,
      geographyType: geo,
      biome: secBiome,
      waterName: kind === 'ocean' || kind === 'lake' ? name : undefined,
      economy: econ,
      heatLevel: heat,
      policeSweepActive: sweep,
      crisisHint: sweep && rng() < 0.45 ? 'crackdown' : null,
      playerHeat: kind === 'town' ? Math.max(0, Math.round(state.player.heat * 0.25)) : Math.max(0, Math.round(state.player.heat * 0.45)),
      populationLabel: popLabel,
      vibe: vibePool[Math.floor(rng() * vibePool.length)],
      snapshot: null,
    };
  }

  const region: RegionState = {
    version: 1,
    clusterSeed,
    activeSectorKey: 'C',
    bufferTiles: REGION_BUFFER_TILES,
    sectors,
    connectors: buildRegionConnectors(sectors, clusterSeed),
    travelCount: 0,
  };

  // Seed home city's exact border water profile so adjacent cities/towns continue its lakes & rivers seamlessly
  if (state.tiles && state.tiles.length > 0) {
    region.sectors.C.edgeWaterProfiles = extractEdgeWaterProfiles(state.tiles, state.city.gridSize || GRID_SIZE);
  }

  state.region = region;
  return region;
}

/**
 * Encodes a sector's 4 outer borders as compact 24-char strings:
 * '0' = land, '1' = river/bridge, '2' = lake/bay.
 */
export function extractEdgeWaterProfiles(
  tiles: Tile[],
  gridSize: number
): { n: string; s: string; e: string; w: string } {
  const N = Math.max(1, gridSize);
  const charAt = (c: number, r: number): string => {
    const t = getTileAt(tiles, c, r, N);
    if (!t || (!t.isWater && !t.bridgeOverWater)) return '0';
    if (t.assetKey === 'env_water_lake') return '2';
    return '1';
  };
  let n = '';
  let s = '';
  let e = '';
  let w = '';
  for (let i = 0; i < N; i++) {
    n += charAt(i, 0);
    s += charAt(i, N - 1);
    w += charAt(0, i);
    e += charAt(N - 1, i);
  }
  return { n, s, e, w };
}

/**
 * Returns the incoming border water profiles facing `sector` from its 4 cardinal neighbors.
 * My N edge aligns with North neighbor's S edge, my S with South's N, my W with West's E, my E with East's W.
 */
export function getIncomingEdgeWaterProfiles(
  region: RegionState,
  sector: RegionSector
): { n?: string; s?: string; e?: string; w?: string } {
  const findAt = (dx: number, dy: number): RegionSector | undefined => {
    for (const slot of REGION_SLOTS) {
      if (slot.dx === dx && slot.dy === dy) return region.sectors[slot.key];
    }
    return undefined;
  };
  const nNbr = findAt(sector.dx, sector.dy - 1);
  const sNbr = findAt(sector.dx, sector.dy + 1);
  const eNbr = findAt(sector.dx + 1, sector.dy);
  const wNbr = findAt(sector.dx - 1, sector.dy);
  const full = '2'.repeat(GRID_SIZE);
  const pickEdge = (nbr: RegionSector | undefined, oppEdge: 'n' | 's' | 'e' | 'w'): string | undefined => {
    if (!nbr) return undefined;
    if (isWaterSector(nbr)) return full;
    return nbr.edgeWaterProfiles?.[oppEdge];
  };
  return {
    n: pickEdge(nNbr, 's'),
    s: pickEdge(sNbr, 'n'),
    e: pickEdge(eNbr, 'w'),
    w: pickEdge(wNbr, 'e'),
  };
}

/** Returns which cardinal neighbors of a sector in the 3x3 region are water (ocean/lake). */
export function getSectorNeighborWaterEdges(
  region: RegionState,
  sector: RegionSector
): { n: boolean; s: boolean; e: boolean; w: boolean } {
  const findAt = (dx: number, dy: number): RegionSector | undefined => {
    for (const slot of REGION_SLOTS) {
      if (slot.dx === dx && slot.dy === dy) return region.sectors[slot.key];
    }
    return undefined;
  };
  return {
    n: Boolean(findAt(sector.dx, sector.dy - 1) && isWaterSector(findAt(sector.dx, sector.dy - 1)!)),
    s: Boolean(findAt(sector.dx, sector.dy + 1) && isWaterSector(findAt(sector.dx, sector.dy + 1)!)),
    e: Boolean(findAt(sector.dx + 1, sector.dy) && isWaterSector(findAt(sector.dx + 1, sector.dy)!)),
    w: Boolean(findAt(sector.dx - 1, sector.dy) && isWaterSector(findAt(sector.dx - 1, sector.dy)!)),
  };
}

/**
 * Generates a 24x24 tile layout for either a full neighboring city or a
 * compact biome-aware town with rural outskirts and real registered sprites.
 * When `region` is provided for a non-home sector, coastal edges and incoming
 * lake/river spans from adjacent sectors continue seamlessly across borders.
 */
export function generateSectorCity(
  sector: RegionSector,
  gangIds: GangId[],
  region?: RegionState
): GeneratedCity {
  const neighborWaterEdges =
    region && sector.key !== 'C' ? getSectorNeighborWaterEdges(region, sector) : undefined;
  const edgeWaterProfiles =
    region && sector.key !== 'C' ? getIncomingEdgeWaterProfiles(region, sector) : undefined;
  const generated = generateProceduralCity(sector.seed, GRID_SIZE, gangIds, {
    settlementKind: sector.kind === 'town' ? 'town' : 'city',
    biome: sector.biome,
    neighborWaterEdges,
    edgeWaterProfiles,
  });
  generated.cityName = sector.name;
  return generated;
}

export interface RegionExitInfo {
  targetKey: RegionSectorKey;
  target: RegionSector;
  connectorKind: RegionConnectorKind;
  edge: 'N' | 'S' | 'E' | 'W' | 'dock';
  col: number;
  row: number;
  tileId: string;
}

function getTileAt(tiles: Tile[], col: number, row: number, gridSize: number): Tile | undefined {
  return tiles.find((t) => t.col === col && t.row === row && col >= 0 && row >= 0 && col < gridSize && row < gridSize);
}

/**
 * Picks one clear road/border exit tile for each cardinal neighbor and
 * one dock/waterfront tile pointing toward any adjacent water sector.
 */
export function getActiveRegionExits(state: GameState): RegionExitInfo[] {
  const region = state.region;
  if (!region) return [];
  const activeKey = region.activeSectorKey;
  const activeSlot = getSlotForKey(activeKey);
  const N = state.city.gridSize || GRID_SIZE;
  const mid = Math.floor(N / 2);
  const exits: RegionExitInfo[] = [];

  const cardinalDirs: Array<{ edge: 'N' | 'S' | 'E' | 'W'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }> = [
    { edge: 'N', dx: 0, dy: -1 },
    { edge: 'S', dx: 0, dy: 1 },
    { edge: 'W', dx: -1, dy: 0 },
    { edge: 'E', dx: 1, dy: 0 },
  ];

  for (const dir of cardinalDirs) {
    const nx = activeSlot.dx + dir.dx;
    const ny = activeSlot.dy + dir.dy;
    if (nx < -1 || nx > 1 || ny < -1 || ny > 1) continue;
    const targetKey = REGION_KEY_GRID[ny + 1][nx + 1];
    const target = region.sectors[targetKey];
    if (!target) continue;
    const conn = findConnector(region, activeKey, targetKey);
    const kind: RegionConnectorKind = conn?.kind ?? getConnectorBetween(region.sectors[activeKey], target, region.clusterSeed);

    let bestTile: Tile | undefined;
    if (dir.edge === 'N') {
      bestTile =
        state.tiles
          .filter((t) => t.row === 0 && (t.isRoad || !t.isWater))
          .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0];
    } else if (dir.edge === 'S') {
      bestTile =
        state.tiles
          .filter((t) => t.row === N - 1 && (t.isRoad || !t.isWater))
          .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0];
    } else if (dir.edge === 'W') {
      bestTile =
        state.tiles
          .filter((t) => t.col === 0 && (t.isRoad || !t.isWater))
          .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0];
    } else {
      bestTile =
        state.tiles
          .filter((t) => t.col === N - 1 && (t.isRoad || !t.isWater))
          .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0];
    }

    if (bestTile) {
      exits.push({
        targetKey,
        target,
        connectorKind: kind,
        edge: isWaterKind(target.kind) ? 'dock' : dir.edge,
        col: bestTile.col,
        row: bestTile.row,
        tileId: bestTile.id,
      });
    }
  }

  // Also allow launching sea travel from any city dock/waterfront pier tile
  const dockTile = state.tiles.find((t) => t.poiType === 'dock' || t.landmark === 'dock');
  if (dockTile && !exits.some((e) => e.tileId === dockTile.id)) {
    const waterTarget = NEIGHBOR_SECTOR_KEYS.map((k) => region.sectors[k]).find((s) => isWaterKind(s.kind));
    if (waterTarget) {
      exits.push({
        targetKey: waterTarget.key,
        target: waterTarget,
        connectorKind: 'ferry',
        edge: 'dock',
        col: dockTile.col,
        row: dockTile.row,
        tileId: dockTile.id,
      });
    }
  }

  return exits;
}

export function getBorderExitForTile(state: GameState, tile: Tile | null | undefined): RegionExitInfo | null {
  if (!tile || !state.region) return null;
  const exits = getActiveRegionExits(state);
  const exact = exits.find((e) => e.tileId === tile.id);
  if (exact) return exact;
  const N = state.city.gridSize || GRID_SIZE;
  if (tile.poiType === 'dock' || tile.landmark === 'dock') {
    const waterExit = exits.find((e) => isWaterKind(e.target.kind));
    if (waterExit) return waterExit;
  }
  if (tile.row === 0) return exits.find((e) => e.edge === 'N') ?? null;
  if (tile.row === N - 1) return exits.find((e) => e.edge === 'S') ?? null;
  if (tile.col === 0) return exits.find((e) => e.edge === 'W') ?? null;
  if (tile.col === N - 1) return exits.find((e) => e.edge === 'E') ?? null;
  return null;
}

export interface CrossingOptionQuote {
  method: RegionCrossingMethod;
  label: string;
  cost: number;
  riskPct: number;
  available: boolean;
  reason?: string;
  note: string;
}

export function getCrossingOptions(state: GameState, targetKey: RegionSectorKey): CrossingOptionQuote[] {
  const region = ensureRegionState(state);
  const active = getActiveSector(region);
  const target = region.sectors[targetKey];
  const conn = findConnector(region, active.key, target.key);
  const activeCoastal = REGION_SLOTS.some((slot) => {
    const other = region.sectors[slot.key];
    return isWaterKind(other.kind) && isAdjacentKeys(active.key, other.key);
  });
  const targetCoastal = REGION_SLOTS.some((slot) => {
    const other = region.sectors[slot.key];
    return isWaterKind(other.kind) && isAdjacentKeys(target.key, other.key);
  });
  const isSea = isWaterKind(target.kind) || conn?.kind === 'ferry' || conn?.kind === 'boat_lane';
  const hasCar = Boolean(state.player.activeVehicleId || state.player.hasCar);
  const wantedBoost = state.player.wantedFugitive ? 32 : 0;
  const heatBase = Math.round(state.player.heat * 0.38 + (active.policeSweepActive ? 14 : 0));

  if (isWaterKind(target.kind)) {
    return [
      {
        method: 'ferry',
        label: 'Public Ferry',
        cost: 25,
        riskPct: clamp(Math.round(heatBase * 0.45 + wantedBoost * 0.4), 2, 48),
        available: state.player.cash >= 25,
        reason: state.player.cash < 25 ? 'Need $25' : undefined,
        note: 'Cheap harbor crossing out to the channel',
      },
      {
        method: 'charter_boat',
        label: 'Charter Boat',
        cost: 85,
        riskPct: clamp(Math.round(heatBase * 0.15 + wantedBoost * 0.18), 1, 25),
        available: state.player.cash >= 85,
        reason: state.player.cash < 85 ? 'Need $85' : undefined,
        note: 'Private hull, skips harbor checkpoints',
      },
    ];
  }

  const options: CrossingOptionQuote[] = [];
  if (isSea) {
    options.push({
      method: 'ferry',
      label: 'Public Ferry',
      cost: 25,
      riskPct: clamp(Math.round(heatBase * 0.55 + wantedBoost * 0.55), 3, 62),
      available: state.player.cash >= 25,
      reason: state.player.cash < 25 ? 'Need $25' : undefined,
      note: 'Crosses water straight to the pier',
    });
    options.push({
      method: 'charter_boat',
      label: 'Private Boat',
      cost: 85,
      riskPct: clamp(Math.round(heatBase * 0.16 + wantedBoost * 0.2), 1, 28),
      available: state.player.cash >= 85,
      reason: state.player.cash < 85 ? 'Need $85' : undefined,
      note: 'Bypasses bridge stops & highway plates',
    });
  } else {
    options.push({
      method: 'drive',
      label: hasCar ? 'Drive Out' : 'Drive (No Car)',
      cost: hasCar ? 10 : 0,
      riskPct: clamp(Math.round(heatBase * 0.78 + wantedBoost * 0.75), 4, 78),
      available: hasCar && state.player.cash >= 10,
      reason: !hasCar ? 'No vehicle' : state.player.cash < 10 ? 'Need $10 gas' : undefined,
      note: 'Fast highway crossing in your whip',
    });
    options.push({
      method: 'bus',
      label: 'Regional Bus',
      cost: 15,
      riskPct: clamp(Math.round(heatBase * 0.5 + wantedBoost * 0.5), 3, 60),
      available: state.player.cash >= 15,
      reason: state.player.cash < 15 ? 'Need $15' : undefined,
      note: 'Steady line, lighter profile than hot plates',
    });
    options.push({
      method: 'walk',
      label: 'Walk / Hitch',
      cost: 0,
      riskPct: clamp(Math.round(heatBase * 0.65 + wantedBoost * 0.55), 5, 70),
      available: true,
      note: 'Free crossing, adds a little wear & stress',
    });
    if (activeCoastal && targetCoastal) {
      options.push({
        method: 'charter_boat',
        label: 'Private Boat',
        cost: 85,
        riskPct: clamp(Math.round(heatBase * 0.16 + wantedBoost * 0.2), 1, 28),
        available: state.player.cash >= 85,
        reason: state.player.cash < 85 ? 'Need $85' : undefined,
        note: 'Runs the waterline to skip highway checkpoints',
      });
    }
  }
  return options;
}

export interface TravelResult {
  ok: boolean;
  msg: string;
  state: GameState;
  arrivalTileId?: string;
  checkpointTriggered?: boolean;
  feedEntry?: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>;
}

function buildSectorSnapshot(state: GameState): RegionSectorSnapshot {
  const tilePatches: RegionTilePatch[] = state.tiles
    .filter((t) => t.owner !== null || t.gangId !== null || t.upgradeLevel > 0 || t.isFront || t.hasGraffiti || t.heat > 0)
    .slice(0, 180)
    .map((t) => ({
      id: t.id,
      owner: t.owner,
      gangId: t.gangId,
      turfOwnerId: t.turfOwnerId,
      upgradeLevel: t.upgradeLevel,
      isFront: t.isFront,
      hasGraffiti: t.hasGraffiti,
      heat: t.heat,
      rep: t.rep,
    }));

  const gangSummaries = state.gangs.map((g) => ({
    id: g.id,
    name: g.name,
    tag: g.tag,
    color: g.color,
    strength: g.strength,
    treasury: g.treasury,
    turfCount: state.tiles.filter((t) => t.gangId === g.id).length,
  }));

  const prevCount = state.region?.sectors[state.region.activeSectorKey]?.snapshot?.visitedCount ?? 0;
  return {
    city: { ...state.city },
    playerHeat: state.player.heat,
    lastVisitedTurn: state.turn,
    tilePatches,
    gangSummaries,
    visitedCount: prevCount + 1,
  };
}

function findArrivalTile(tiles: Tile[], fromKey: RegionSectorKey, toKey: RegionSectorKey, gridSize: number): Tile {
  const sf = getSlotForKey(fromKey);
  const st = getSlotForKey(toKey);
  const dx = sf.dx - st.dx;
  const dy = sf.dy - st.dy;
  const mid = Math.floor(gridSize / 2);

  // If entering from water direction, prefer a dock tile if present
  const dock = tiles.find((t) => t.poiType === 'dock' || t.landmark === 'dock');
  if (dock && Math.abs(dx) === 1 && Math.abs(dy) === 1) return dock;

  const candidates = tiles.filter((t) => t.isRoad || (!t.isWater && t.isWalkable));
  if (Math.abs(dy) >= Math.abs(dx) && dy < 0) {
    return (
      candidates
        .filter((t) => t.row <= 2)
        .sort((a, b) => a.row - b.row || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0] ??
      tiles[0]
    );
  }
  if (Math.abs(dy) >= Math.abs(dx) && dy > 0) {
    return (
      candidates
        .filter((t) => t.row >= gridSize - 3)
        .sort((a, b) => b.row - a.row || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0] ??
      tiles[0]
    );
  }
  if (dx < 0) {
    return (
      candidates
        .filter((t) => t.col <= 2)
        .sort((a, b) => a.col - b.col || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0] ??
      tiles[0]
    );
  }
  if (dx > 0) {
    return (
      candidates
        .filter((t) => t.col >= gridSize - 3)
        .sort((a, b) => b.col - a.col || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0] ??
      tiles[0]
    );
  }
  return getTileAt(tiles, mid, mid, gridSize) ?? tiles[0];
}

export function travelToNeighborSector(
  state: GameState,
  targetKey: RegionSectorKey,
  method: RegionCrossingMethod,
  rng: () => number = Math.random
): TravelResult {
  if (state.player.dead) {
    return { ok: false, msg: 'Cannot travel while dead.', state };
  }
  if (state.prison && state.prison.monthsLeft > 0) {
    return { ok: false, msg: 'Locked up — county border crossings are closed.', state };
  }

  const next: GameState = {
    ...state,
    player: { ...state.player },
    city: { ...state.city },
    feed: [...state.feed],
  };
  const region = ensureRegionState({ ...next, region: next.region ? { ...next.region, sectors: { ...next.region.sectors } } : undefined });
  next.region = region;

  const fromKey = region.activeSectorKey;
  if (targetKey === fromKey) {
    return { ok: false, msg: 'Already in that sector.', state };
  }
  const target = region.sectors[targetKey];
  if (!target) {
    return { ok: false, msg: 'Sector not found.', state };
  }
  if (isWaterKind(target.kind)) {
    return { ok: false, msg: 'Open water — use sea excursion options.', state };
  }

  const quote = getCrossingOptions(next, targetKey).find((o) => o.method === method);
  if (!quote || !quote.available) {
    return { ok: false, msg: quote?.reason ?? 'Crossing option unavailable.', state };
  }

  // Charge fare / fuel
  next.player.cash = Math.max(0, next.player.cash - quote.cost);
  if (method === 'walk') {
    next.player.stress = clamp(next.player.stress + 6, 0, 100);
    next.player.food = clamp(next.player.food - 4, 0, 100);
  }

  // Roll border checkpoint inspection
  const roll = rng() * 100;
  let checkpointTriggered = false;
  let checkpointNote = '';
  if (roll < quote.riskPct) {
    checkpointTriggered = true;
    const fine = method === 'charter_boat' ? 40 : Math.min(next.player.cash, 45 + Math.round(next.player.heat * 0.8));
    next.player.cash = Math.max(0, next.player.cash - fine);
    next.player.stress = clamp(next.player.stress + 9, 0, 100);
    target.playerHeat = clamp(target.playerHeat + 8, 0, 100);
    checkpointNote = fine > 0 ? `Stopped at checkpoint (-$${fine}).` : 'Patched past a checkpoint shake-down.';
  }

  // Save snapshot & exact border water profile of sector we are leaving
  const leaving = { ...region.sectors[fromKey] };
  leaving.snapshot = buildSectorSnapshot(next);
  leaving.edgeWaterProfiles = extractEdgeWaterProfiles(next.tiles, next.city.gridSize || GRID_SIZE);
  leaving.heatLevel = next.city.heatLevel;
  leaving.economy = next.city.economy;
  leaving.policeSweepActive = next.city.policeSweepActive;
  leaving.playerHeat = next.player.heat;
  leaving.lastVisitedTurn = next.turn;
  region.sectors[fromKey] = leaving;

  // Build / restore target sector (inheriting exact water edges from leaving sector & neighbors)
  const gangIds = next.gangs.map((g) => g.id);
  const generated = generateSectorCity(target, gangIds, region);
  // Persist generated border water profile on target so its neighbors match too
  target.edgeWaterProfiles = extractEdgeWaterProfiles(generated.tiles, generated.gridSize || GRID_SIZE);

  if (target.snapshot) {
    const patchMap = new Map(target.snapshot.tilePatches.map((p) => [p.id, p]));
    for (const t of generated.tiles) {
      const p = patchMap.get(t.id);
      if (!p) continue;
      t.owner = p.owner;
      t.gangId = p.gangId;
      t.turfOwnerId = p.turfOwnerId;
      t.upgradeLevel = p.upgradeLevel;
      t.isFront = p.isFront;
      t.hasGraffiti = p.hasGraffiti;
      t.heat = p.heat;
      t.rep = p.rep;
    }
    next.city = {
      ...target.snapshot.city,
      name: target.name,
      seed: target.seed,
      biome: generated.biome,
      economy: target.economy,
      heatLevel: target.heatLevel,
      policeSweepActive: target.policeSweepActive,
    };
  } else {
    next.city = {
      ...next.city,
      name: target.name,
      seed: target.seed,
      gridSize: generated.gridSize,
      geographyType: generated.geographyType,
      biome: generated.biome,
      waterName: generated.waterName,
      economy: target.economy,
      heatLevel: target.heatLevel,
      policeSweepActive: target.policeSweepActive,
      activeCrisis: target.crisisHint
        ? {
            kind: target.crisisHint,
            title: `${target.name} ${target.crisisHint === 'crackdown' ? 'Crackdown' : 'Unrest'}`,
            summary: 'Regional tension spilled into this grid.',
            monthsLeft: 2,
            intensity: 1,
            startedTurn: next.turn,
          }
        : null,
    };
  }

  next.tiles = generated.tiles;
  next.districts = generated.districts;
  next.pois = generated.pois;
  next.roads = generated.roads;

  // Heat stays localized per sector, except serious fugitive warrants follow you
  const warrantFloor = next.player.wantedFugitive ? 42 : 0;
  next.player.heat = clamp(Math.max(warrantFloor, target.playerHeat), 0, 100);

  const arrival = findArrivalTile(next.tiles, fromKey, targetKey, generated.gridSize);
  next.player.tileCol = arrival.col;
  next.player.tileRow = arrival.row;

  region.activeSectorKey = targetKey;
  region.lastTravelTurn = next.turn;
  region.travelCount = (region.travelCount ?? 0) + 1;
  region.sectors[targetKey] = {
    ...target,
    lastVisitedTurn: next.turn,
  };

  const modeWord =
    method === 'drive'
      ? 'drove'
      : method === 'bus'
        ? 'rode the regional bus'
        : method === 'ferry'
          ? 'took the ferry'
          : method === 'charter_boat'
            ? 'chartered a boat'
            : 'crossed on foot';

  const feedEntry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'> = {
    category: checkpointTriggered ? 'law' : 'life',
    location: target.name,
    title: `Arrived in ${target.name}`,
    body: `You ${modeWord} from ${leaving.name} into ${target.name} (${target.kind}). ${checkpointNote}`.trim(),
    deltas: [
      ...(quote.cost > 0 ? [{ label: `-$${quote.cost}`, tone: 'neg' as const }] : []),
      { label: `Heat ${next.player.heat}`, tone: next.player.heat >= 50 ? 'heat' : 'bone' },
    ],
  };

  next.feed.unshift({
    ...feedEntry,
    id: `reg_${next.turn}_${Math.floor(rng() * 99999)}`,
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
  });
  next.feed = next.feed.slice(0, 120);

  return {
    ok: true,
    msg: checkpointTriggered
      ? `Crossed into ${target.name}. ${checkpointNote}`
      : `Arrived in ${target.name}.`,
    state: next,
    arrivalTileId: arrival.id,
    checkpointTriggered,
    feedEntry,
  };
}

export function getCoastalLandSectors(region: RegionState, excludeActive = true): RegionSector[] {
  return REGION_SLOTS.map((s) => region.sectors[s.key]).filter((sec) => {
    if (isWaterKind(sec.kind)) return false;
    if (excludeActive && sec.key === region.activeSectorKey) return false;
    // Coastal if adjacent to any water sector
    return REGION_SLOTS.some((slot) => {
      const other = region.sectors[slot.key];
      return isWaterKind(other.kind) && isAdjacentKeys(sec.key, other.key);
    });
  });
}

export function executeSeaAction(
  state: GameState,
  waterKey: RegionSectorKey,
  action: RegionSeaAction,
  targetCoastalKey?: RegionSectorKey,
  rng: () => number = Math.random
): TravelResult {
  if (state.prison && state.prison.monthsLeft > 0) {
    return { ok: false, msg: 'Cannot launch sea runs while locked up.', state };
  }
  const region = ensureRegionState(state);
  const water = region.sectors[waterKey];
  if (!water || !isWaterKind(water.kind)) {
    return { ok: false, msg: 'Select an ocean or lake sector.', state };
  }

  if (action === 'charter_around') {
    const destKey = targetCoastalKey;
    if (!destKey) {
      return { ok: false, msg: 'Pick a coastal destination.', state };
    }
    return travelToNeighborSector(state, destKey, 'charter_boat', rng);
  }

  const next: GameState = {
    ...state,
    player: {
      ...state.player,
      weapons: state.player.weapons.map((w) => ({ ...w })),
    },
    feed: [...state.feed],
  };

  if (action === 'lay_low') {
    const cost = 40;
    if (next.player.cash < cost) {
      return { ok: false, msg: 'Need $40 for harbor boat fuel.', state };
    }
    next.player.cash -= cost;
    next.player.heat = clamp(next.player.heat - 14, 0, 100);
    next.player.stress = clamp(next.player.stress - 16, 0, 100);
    next.player.food = clamp(next.player.food - 4, 0, 100);
    if (next.region) {
      const cur = next.region.sectors[next.region.activeSectorKey];
      if (cur) cur.playerHeat = next.player.heat;
    }
    next.feed.unshift({
      id: `sea_${next.turn}_${Math.floor(rng() * 99999)}`,
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: water.name,
      title: `Laid low on ${water.name}`,
      body: 'Cut the motor past the breakwater for a quiet afternoon. Word cooled down onshore.',
      deltas: [
        { label: '-$40', tone: 'neg' },
        { label: '-14 Heat', tone: 'pos' },
        { label: '-16 Stress', tone: 'pos' },
      ],
    });
    return { ok: true, msg: `Laid low on ${water.name} (-14 Heat, -16 Stress).`, state: next };
  }

  // dump_hot_evidence
  const cost = 55;
  if (next.player.cash < cost) {
    return { ok: false, msg: 'Need $55 for offshore run.', state };
  }
  const hotWeaponIdx = next.player.weapons.findIndex((w) => w.hot);
  next.player.cash -= cost;
  let detail = '';
  if (hotWeaponIdx >= 0) {
    const dropped = next.player.weapons.splice(hotWeaponIdx, 1)[0];
    if (next.player.carryWeaponId === dropped.id) {
      next.player.carryWeaponId = next.player.weapons[0]?.id ?? null;
    }
    detail = 'Dumped a hot piece into deep water.';
  } else {
    detail = 'Tossed loose evidence bags past the channel marker.';
  }
  next.player.heat = clamp(next.player.heat - 18, 0, 100);
  if (next.player.recentCrimes) {
    const nextCrimes = { ...next.player.recentCrimes };
    const firstKey = Object.keys(nextCrimes)[0] as keyof typeof nextCrimes | undefined;
    if (firstKey && (nextCrimes[firstKey] ?? 0) > 0) {
      nextCrimes[firstKey] = Math.max(0, (nextCrimes[firstKey] ?? 1) - 1);
      if (nextCrimes[firstKey] === 0) delete nextCrimes[firstKey];
    }
    next.player.recentCrimes = nextCrimes;
  }
  if (next.region) {
    const cur = next.region.sectors[next.region.activeSectorKey];
    if (cur) cur.playerHeat = next.player.heat;
  }
  next.feed.unshift({
    id: `sea_ev_${next.turn}_${Math.floor(rng() * 99999)}`,
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: water.name,
    title: 'Dumped hot evidence offshore',
    body: `${detail} Sinks deep past the buoys.`,
    deltas: [
      { label: '-$55', tone: 'neg' },
      { label: '-18 Heat', tone: 'pos' },
    ],
  });
  return { ok: true, msg: `${detail} (-18 Heat).`, state: next };
}

/**
 * Lightweight monthly drift for off-screen neighbor sectors (no full tile
 * simulation needed). Runs strictly inside the neighbor_region plugin tick.
 */
export function tickRegionMonthly(
  state: GameState,
  rng: () => number,
  addFeed?: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  const region = ensureRegionState(state);
  const activeKey = region.activeSectorKey;
  let headlinePosted = false;

  for (const slot of REGION_SLOTS) {
    const sec = region.sectors[slot.key];
    if (slot.key === activeKey || isWaterKind(sec.kind)) continue;

    // Economy drift
    sec.economy = clamp(sec.economy + Math.round((rng() - 0.48) * 6), 18, 95);
    // Heat drift toward city/town norm
    const heatNorm = sec.kind === 'city' ? 42 : 20;
    const pull = heatNorm > sec.heatLevel ? 1 : -1;
    sec.heatLevel = clamp(sec.heatLevel + pull * (rng() < 0.55 ? 2 : 0) + Math.round((rng() - 0.5) * 6), 5, 92);
    // Player's local heat slowly cools while out of town
    sec.playerHeat = clamp(sec.playerHeat - (sec.kind === 'town' ? 8 : 5), 0, 100);

    // Police sweep flips
    if (sec.heatLevel >= 68 && rng() < 0.28) {
      sec.policeSweepActive = true;
      sec.crisisHint = 'crackdown';
    } else if (sec.heatLevel < 52 && rng() < 0.35) {
      sec.policeSweepActive = false;
      sec.crisisHint = null;
    }

    // Subtle regional crisis hint
    if (!sec.crisisHint && sec.kind === 'city' && rng() < 0.06) {
      const kinds: CityCrisisKind[] = ['blackout', 'crackdown', 'riot'];
      sec.crisisHint = kinds[Math.floor(rng() * kinds.length)];
    } else if (sec.crisisHint && !sec.policeSweepActive && rng() < 0.35) {
      sec.crisisHint = null;
    }

    // Occasional regional wire line
    if (!headlinePosted && addFeed && sec.policeSweepActive && rng() < 0.14) {
      headlinePosted = true;
      addFeed({
        category: 'news',
        location: sec.name,
        title: `Regional wire: sweeps active in ${sec.name}`,
        body: `Checkpoints along the ${sec.kind === 'city' ? 'highway' : 'county road'} are running tighter this month.`,
        deltas: [{ label: `Heat ${sec.heatLevel}`, tone: 'blue' }],
      });
    }
  }
}

export function getSectorSummaryLine(sector: RegionSector): string {
  if (isWaterKind(sector.kind)) {
    return `${sector.kind === 'ocean' ? 'Ocean' : 'Lake'} · ${sector.populationLabel}`;
  }
  const type = sector.kind === 'city' ? 'City' : 'Town';
  const biomeLabel = sector.biome ? sector.biome.charAt(0).toUpperCase() + sector.biome.slice(1) : 'Temperate';
  const status = sector.policeSweepActive ? 'Sweep' : sector.crisisHint ? 'Alert' : 'Calm';
  return `${biomeLabel} ${type} · Heat ${sector.heatLevel} · Econ ${sector.economy} · ${status}`;
}
