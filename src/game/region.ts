import { pickCityBiome } from './biomeGen';
import {
  getFallbackHomeTileId,
  generateProceduralCity,
  isValidResidentialHomeTile,
  type GeneratedCity,
  type GeographyArchetype,
} from './cityGenerator';
import { generateProceduralGangs } from './customPacks';
import {
  FACIAL_HAIRS,
  GRID_SIZE,
  hairPoolForGender,
  NATURAL_HAIR_COLORS,
  NPC_TRAITS,
  RUMOR_POOL,
} from './data';
import { getRankLabel, hydrateGangPolitics } from './gangPolitics';
import { generateHeritage, nameFromHeritage } from './heritage';
import { getCrossingFareCost } from './achievements';
import { createPrisonState, recordPlayerCrime } from './prisonAndCourt';
import type {
  BoatDef,
  BoatRecord,
  CityBiome,
  CityCrisisKind,
  FeedEntry,
  GameState,
  Gang,
  GangId,
  Gender,
  GeographyMode,
  Npc,
  NpcGroup,
  PendingCheckpoint,
  RailEdge,
  RegionCargoLot,
  RegionCommodityId,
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
import { canUseTurnAction, clamp, cloneGameState, pick, recordTurnAction, uid } from './utils';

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

/* ============================================================================
   SECTOR SCOPING & PLUGIN-OFF PARITY HELPERS
   ============================================================================ */

export function isRegionActive(state: GameState): boolean {
  return Boolean(state.settings?.enabledPlugins?.[REGION_PLUGIN_ID]);
}

export function getActiveSectorKey(state: GameState): RegionSectorKey {
  if (!isRegionActive(state)) {
    return state.region?.activeSectorKey ?? 'C';
  }
  return state.region?.activeSectorKey ?? 'C';
}

export function getNpcSectorKey(npc: Pick<Npc, 'sectorKey'>): RegionSectorKey {
  return npc.sectorKey ?? 'C';
}

/**
 * When Neighboring Region & Sea Travel is OFF, ALL records resolve as present
 * in the active city so single-city gameplay remains 100% uncluttered & unlocked.
 */
export function isRecordInActiveSector(
  state: GameState,
  recordSectorKey?: RegionSectorKey | null
): boolean {
  if (!isRegionActive(state)) return true;
  return (recordSectorKey ?? 'C') === getActiveSectorKey(state);
}

export function isNpcInActiveSector(
  state: GameState,
  npc: Pick<Npc, 'sectorKey'>
): boolean {
  if (!isRegionActive(state)) return true;
  return getNpcSectorKey(npc) === getActiveSectorKey(state);
}

export function getSectorDisplayName(
  state: GameState,
  sectorKey?: RegionSectorKey | null
): string {
  const key = sectorKey ?? getActiveSectorKey(state);
  return state.region?.sectors[key]?.name ?? state.city.name;
}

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

export function isDryGeographyType(val?: string | null): boolean {
  return val === 'inland_corridor' || val === 'Inland Corridor';
}

export function regionHasWater(state: GameState): boolean {
  if (!state.region || !state.region.sectors) {
    return !isDryGeographyType(state.city.geographyType);
  }
  if (state.region.isLandlocked) return false;
  return REGION_SLOTS.some((slot) => {
    const s = state.region!.sectors[slot.key];
    return Boolean(s && isWaterKind(s.kind));
  });
}

export function isRegionLandlocked(state: GameState): boolean {
  return !regionHasWater(state);
}

export function isCityDry(state: GameState): boolean {
  if (isDryGeographyType(state.city.geographyType)) return true;
  if (state.region?.isLandlocked) return true;
  return false;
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

/** Extracts road column/row indices along each of the 4 outer edges so connectors align with real streets. */
export function extractEdgeRoadCoords(
  tiles: Tile[],
  gridSize: number
): { cols: { n: number[]; s: number[] }; rows: { w: number[]; e: number[] } } {
  const N = Math.max(1, gridSize);
  const n: number[] = [];
  const s: number[] = [];
  const w: number[] = [];
  const e: number[] = [];
  for (const t of tiles) {
    if (!t.isRoad) continue;
    if (t.row === 0) n.push(t.col);
    if (t.row === N - 1) s.push(t.col);
    if (t.col === 0) w.push(t.row);
    if (t.col === N - 1) e.push(t.row);
  }
  n.sort((a, b) => a - b);
  s.sort((a, b) => a - b);
  w.sort((a, b) => a - b);
  e.sort((a, b) => a - b);
  return { cols: { n, s }, rows: { w, e } };
}

export function ensureRegionState(state: GameState): RegionState {
  if (state.region && state.region.version === 1 && state.region.sectors?.C) {
    const active = state.region.sectors[state.region.activeSectorKey];
    if (active) {
      active.name = state.city.name;
      active.economy = state.city.economy;
      active.heatLevel = state.city.heatLevel;
      active.policeSweepActive = state.city.policeSweepActive;
      active.playerHeat = state.player.heat;
      active.crisisHint = state.city.activeCrisis?.kind ?? null;
      active.hasRail = Boolean(state.city.railLine);
      active.previewRailLine = state.city.railLine ?? null;
      if (state.tiles && state.tiles.length > 0 && !active.edgeRoadCols) {
        const roads = extractEdgeRoadCoords(state.tiles, state.city.gridSize || GRID_SIZE);
        active.edgeRoadCols = roads.cols;
        active.edgeRoadRows = roads.rows;
      }
      if (state.tiles && state.tiles.length > 0 && !active.edgeRailCols) {
        const rails = extractEdgeRailCoords(state.tiles, state.city.gridSize || GRID_SIZE);
        active.edgeRailCols = rails.cols;
        active.edgeRailRows = rails.rows;
      }
    }
    const needsRailPlan = REGION_SLOTS.some((sl) => {
      const s = state.region!.sectors[sl.key];
      return (
        s &&
        !isWaterKind(s.kind) &&
        (s.hasRail === undefined ||
          (s.hasRail && (s.previewRailLine === undefined || (!s.edgeRailCols && !s.edgeRailRows))))
      );
    });
    if (needsRailPlan) {
      planRegionRailNetwork(state.region, state.city.gridSize || GRID_SIZE);
    }
    if (!state.player.sectorHomes) {
      state.player.sectorHomes = { [state.region.activeSectorKey]: state.player.homeTileId };
    }
    return state.region;
  }

  const clusterSeed = hashSeed(state.city.seed || 4242, 7719);
  const rng = makeSeededRng(clusterSeed);
  const usedNames = new Set<string>([state.city.name]);

  const homeGeo = state.city.geographyType ?? 'horizontal_river';
  const coastalHome = homeGeo === 'coastal_bay' || homeGeo === 'Coastal Harbor';
  const lakeHome = homeGeo === 'central_lake' || homeGeo === 'Basin Lagoon';
  const dryHome = isDryGeographyType(homeGeo);
  const geoMode: GeographyMode = state.city.geographyMode ?? 'auto';

  const isLandlocked =
    geoMode === 'landlocked'
      ? true
      : geoMode === 'watered'
        ? false
        : coastalHome || lakeHome
          ? false
          : dryHome
            ? rng() < 0.55
            : rng() < 0.25;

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

  if (isLandlocked) {
    const landPool: RegionSectorKind[] =
      rng() < 0.5
        ? ['city', 'city', 'city', 'town', 'town', 'town', 'town', 'town']
        : ['city', 'city', 'city', 'city', 'town', 'town', 'town', 'town'];
    for (let i = landPool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [landPool[i], landPool[j]] = [landPool[j], landPool[i]];
    }
    NEIGHBOR_SECTOR_KEYS.forEach((k, idx) => {
      slotPlan[k as Exclude<RegionSectorKey, 'C'>] = landPool[idx];
    });
  } else if (coastalHome) {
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
    const basePool: RegionSectorKind[] =
      rng() < 0.5
        ? ['city', 'city', 'town', 'town', 'town', 'ocean', 'ocean', 'lake']
        : ['city', 'city', 'city', 'town', 'town', 'town', 'lake', 'ocean'];
    for (let i = basePool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [basePool[i], basePool[j]] = [basePool[j], basePool[i]];
    }
    NEIGHBOR_SECTOR_KEYS.forEach((k, idx) => {
      slotPlan[k as Exclude<RegionSectorKey, 'C'>] = basePool[idx];
    });
  }

  const sectors = {} as Record<RegionSectorKey, RegionSector>;
  const geoChoices: GeographyArchetype[] = isLandlocked
    ? ['inland_corridor', 'inland_corridor', 'inland_corridor']
    : [
        'horizontal_river',
        'vertical_river',
        'diagonal_river',
        'coastal_bay',
        'central_lake',
        'split_confluence',
        'inland_corridor',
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
        hasRail: Boolean(state.city.railLine),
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
    const bordersWaterSector =
      !isLandlocked &&
      NEIGHBOR_SECTOR_KEYS.some((ok) => {
        const kindAt = slotPlan[ok as Exclude<RegionSectorKey, 'C'>];
        if (kindAt !== 'ocean' && kindAt !== 'lake') return false;
        const otherSlot = REGION_SLOTS.find((s) => s.key === ok);
        return Boolean(otherSlot && Math.abs(otherSlot.dx - slot.dx) + Math.abs(otherSlot.dy - slot.dy) === 1);
      });
    const bordersOceanSector =
      !isLandlocked &&
      NEIGHBOR_SECTOR_KEYS.some((ok) => {
        if (slotPlan[ok as Exclude<RegionSectorKey, 'C'>] !== 'ocean') return false;
        const otherSlot = REGION_SLOTS.find((s) => s.key === ok);
        return Boolean(otherSlot && Math.abs(otherSlot.dx - slot.dx) + Math.abs(otherSlot.dy - slot.dy) === 1);
      });
    const wateredChoices = geoChoices.filter((g) => g !== 'inland_corridor');
    const geo =
      kind === 'ocean'
        ? 'coastal_bay'
        : kind === 'lake'
          ? 'central_lake'
          : bordersWaterSector && wateredChoices.length > 0
            ? bordersOceanSector && rng() < 0.55
              ? 'coastal_bay'
              : wateredChoices[Math.floor(rng() * wateredChoices.length)]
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
    isLandlocked,
    sectors,
    connectors: buildRegionConnectors(sectors, clusterSeed),
    travelCount: 0,
  };

  if (state.tiles && state.tiles.length > 0) {
    const N = state.city.gridSize || GRID_SIZE;
    region.sectors.C.edgeWaterProfiles = isLandlocked
      ? { n: '0'.repeat(N), s: '0'.repeat(N), e: '0'.repeat(N), w: '0'.repeat(N) }
      : extractEdgeWaterProfiles(state.tiles, N);
    const roads = extractEdgeRoadCoords(state.tiles, N);
    region.sectors.C.edgeRoadCols = roads.cols;
    region.sectors.C.edgeRoadRows = roads.rows;
    const rails = extractEdgeRailCoords(state.tiles, N);
    region.sectors.C.edgeRailCols = rails.cols;
    region.sectors.C.edgeRailRows = rails.rows;
    region.sectors.C.hasRail = Boolean(state.city.railLine);
    region.sectors.C.previewRailLine = state.city.railLine ?? null;
  }
  planRegionRailNetwork(region, state.city.gridSize || GRID_SIZE);

  if (!state.player.sectorHomes) {
    state.player.sectorHomes = { C: state.player.homeTileId };
  }

  state.region = region;
  return region;
}

/**
 * Deterministically assigns regional `hasRail` flags and preliminary border rail portal
 * coordinates across unvisited 3x3 land sectors so cross-border tracks and rail crossings
 * are immediately coherent and playable from Turn 1.
 */
export function planRegionRailNetwork(region: RegionState, gridSize = GRID_SIZE): void {
  const N = Math.max(12, gridSize);
  const hasRealPortals = (sec: RegionSector): boolean =>
    Boolean(
      sec.edgeRailCols?.n?.length ||
      sec.edgeRailCols?.s?.length ||
      sec.edgeRailRows?.w?.length ||
      sec.edgeRailRows?.e?.length
    );

  const activeSec = region.sectors[region.activeSectorKey];

  // Pass 1: Decide which non-water unvisited sectors carry regional rail trunks
  for (const slot of REGION_SLOTS) {
    const sec = region.sectors[slot.key];
    if (!sec) continue;
    if (isWaterKind(sec.kind)) {
      sec.hasRail = false;
      sec.edgeRailCols = undefined;
      sec.edgeRailRows = undefined;
      sec.previewRailLine = null;
      continue;
    }
    if (sec.hasRail !== undefined) continue;

    const secRng = makeSeededRng(hashSeed(sec.seed, 9137));
    let prob =
      sec.kind === 'city'
        ? region.isLandlocked
          ? 0.88
          : 0.78
        : region.isLandlocked
          ? 0.56
          : 0.44;

    // Strongly continue active sector's real rail trunk across cardinal neighbor borders
    if (activeSec?.hasRail && Math.abs(sec.dx - activeSec.dx) + Math.abs(sec.dy - activeSec.dy) === 1) {
      const dr = sec.dy - activeSec.dy;
      const dc = sec.dx - activeSec.dx;
      const activeExitsToThis =
        (dr === -1 && Boolean(activeSec.edgeRailCols?.n?.length)) ||
        (dr === 1 && Boolean(activeSec.edgeRailCols?.s?.length)) ||
        (dc === -1 && Boolean(activeSec.edgeRailRows?.w?.length)) ||
        (dc === 1 && Boolean(activeSec.edgeRailRows?.e?.length));
      if (activeExitsToThis) prob = 0.94;
    }

    sec.hasRail = secRng() < prob;
  }

  // Pass 2: Run real corridor planning outward from active/visited rail sectors so preview rail shapes,
  // border portals, and station stops match the actual generated city 1:1.
  const orderedSlots = [...REGION_SLOTS].sort((a, b) => {
    const da = Math.abs(a.dx - (activeSec?.dx ?? 0)) + Math.abs(a.dy - (activeSec?.dy ?? 0));
    const db = Math.abs(b.dx - (activeSec?.dx ?? 0)) + Math.abs(b.dy - (activeSec?.dy ?? 0));
    return da - db;
  });

  for (const slot of orderedSlots) {
    const sec = region.sectors[slot.key];
    if (!sec || isWaterKind(sec.kind)) continue;
    if (sec.key === region.activeSectorKey) continue;
    if (sec.snapshot) {
      if (sec.previewRailLine === undefined && sec.snapshot.city.railLine !== undefined) {
        sec.previewRailLine = sec.snapshot.city.railLine;
      }
      continue;
    }
    if (!sec.hasRail) {
      sec.previewRailLine = null;
      sec.edgeRailCols = undefined;
      sec.edgeRailRows = undefined;
      continue;
    }
    if (sec.previewRailLine !== undefined && hasRealPortals(sec)) continue;

    sec.previewRailLine = undefined;
    const gen = generateSectorCity(sec, [], region);
    if (gen.railLine) {
      const rails = extractEdgeRailCoords(gen.tiles, gen.gridSize || N);
      sec.previewRailLine = gen.railLine;
      sec.hasRail = true;
      sec.edgeRailCols = rails.cols;
      sec.edgeRailRows = rails.rows;
    } else {
      sec.previewRailLine = null;
      sec.hasRail = false;
      sec.edgeRailCols = undefined;
      sec.edgeRailRows = undefined;
    }
  }
}

/** Extracts rail column/row indices along outer borders so neighboring sectors align rail tracks cleanly. */
export function extractEdgeRailCoords(
  tiles: Tile[],
  gridSize: number
): { cols: { n: number[]; s: number[] }; rows: { w: number[]; e: number[] } } {
  const N = Math.max(1, gridSize);
  const cols = { n: [] as number[], s: [] as number[] };
  const rows = { w: [] as number[], e: [] as number[] };
  for (let i = 0; i < N; i++) {
    if (getTileAt(tiles, i, 0, N)?.rail) cols.n.push(i);
    if (getTileAt(tiles, i, N - 1, N)?.rail) cols.s.push(i);
    if (getTileAt(tiles, 0, i, N)?.rail) rows.w.push(i);
    if (getTileAt(tiles, N - 1, i, N)?.rail) rows.e.push(i);
  }
  return { cols, rows };
}

export function getIncomingEdgeRailHint(
  region: RegionState,
  sector: RegionSector
): { axis: 'row' | 'col'; index: number; preferredEdges: Partial<Record<RailEdge, number>> } | null {
  const findAt = (dx: number, dy: number): RegionSector | undefined => {
    for (const slot of REGION_SLOTS) {
      if (slot.dx === dx && slot.dy === dy) return region.sectors[slot.key];
    }
    return undefined;
  };
  const preferredEdges: Partial<Record<RailEdge, number>> = {};
  const candidates: Array<{ edge: RailEdge; axis: 'row' | 'col'; index: number; weight: number }> = [];

  const checkNeighbor = (nbr: RegionSector | undefined, targetEdge: RailEdge, axis: 'row' | 'col', index: number | undefined) => {
    if (!nbr || !nbr.hasRail || index === undefined) return;
    preferredEdges[targetEdge] = index;
    const isStrong = nbr.key === region.activeSectorKey || Boolean(nbr.snapshot);
    candidates.push({ edge: targetEdge, axis, index, weight: isStrong ? 2 : 1 });
  };

  const wNbr = findAt(sector.dx - 1, sector.dy);
  checkNeighbor(wNbr, 'w', 'row', wNbr?.edgeRailRows?.e?.[0]);
  const eNbr = findAt(sector.dx + 1, sector.dy);
  checkNeighbor(eNbr, 'e', 'row', eNbr?.edgeRailRows?.w?.[0]);
  const nNbr = findAt(sector.dx, sector.dy - 1);
  checkNeighbor(nNbr, 'n', 'col', nNbr?.edgeRailCols?.s?.[0]);
  const sNbr = findAt(sector.dx, sector.dy + 1);
  checkNeighbor(sNbr, 's', 'col', sNbr?.edgeRailCols?.n?.[0]);

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.weight - a.weight);
  return {
    axis: candidates[0].axis,
    index: candidates[0].index,
    preferredEdges,
  };
}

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

export function generateSectorCity(
  sector: RegionSector,
  gangIds: GangId[],
  region?: RegionState
): GeneratedCity {
  const rawNeighborWaterEdges =
    region && !region.isLandlocked && sector.key !== 'C'
      ? getSectorNeighborWaterEdges(region, sector)
      : undefined;
  const rawEdgeWaterProfiles =
    region && !region.isLandlocked && sector.key !== 'C'
      ? getIncomingEdgeWaterProfiles(region, sector)
      : undefined;
  const hasBorderingWater = Boolean(
    (rawNeighborWaterEdges &&
      (rawNeighborWaterEdges.n ||
        rawNeighborWaterEdges.s ||
        rawNeighborWaterEdges.e ||
        rawNeighborWaterEdges.w)) ||
      (rawEdgeWaterProfiles &&
        Object.values(rawEdgeWaterProfiles).some((prof) => Boolean(prof && /[12]/.test(prof))))
  );
  const dryCluster = Boolean(
    region?.isLandlocked || (isDryGeographyType(sector.geographyType) && !hasBorderingWater)
  );
  const neighborWaterEdges = !dryCluster ? rawNeighborWaterEdges : undefined;
  const edgeWaterProfiles = !dryCluster ? rawEdgeWaterProfiles : undefined;
  const edgeRailHint =
    region && sector.key !== 'C' ? getIncomingEdgeRailHint(region, sector) : null;
  const pinnedRailLine =
    sector.snapshot
      ? (sector.snapshot.city.railLine !== undefined ? sector.snapshot.city.railLine : undefined)
      : sector.previewRailLine;
  const generated = generateProceduralCity(sector.seed, GRID_SIZE, gangIds, {
    settlementKind: sector.kind === 'town' ? 'town' : 'city',
    biome: sector.biome,
    forceDry: dryCluster,
    forceRail: sector.hasRail !== undefined ? sector.hasRail : undefined,
    pinnedRailLine,
    edgeRailHint,
    neighborWaterEdges,
    edgeWaterProfiles,
  });
  generated.cityName = sector.name;
  return generated;
}

/* ============================================================================
   SMUGGLING ARBITRAGE MARKET & CARGO HOLD
   ============================================================================ */

export interface RegionCommodityDef {
  id: RegionCommodityId;
  name: string;
  shortName: string;
  basePrice: number;
  unitWeight: number;
  heatPerUnit: number;
  cheapIn: ('city' | 'town' | CityBiome)[];
  priceyIn: ('city' | 'town' | CityBiome | CityCrisisKind)[];
  blurb: string;
}

export const REGION_COMMODITIES: RegionCommodityDef[] = [
  {
    id: 'cigars',
    name: 'Untaxed Cartons',
    shortName: 'Cartons',
    basePrice: 28,
    unitWeight: 1,
    heatPerUnit: 1,
    cheapIn: ['town', 'forest'],
    priceyIn: ['city', 'coastal'],
    blurb: 'County-line smokes moved across tax borders.',
  },
  {
    id: 'auto_parts',
    name: 'Hot Auto Parts',
    shortName: 'Parts',
    basePrice: 54,
    unitWeight: 2,
    heatPerUnit: 2,
    cheapIn: ['temperate', 'mixed'],
    priceyIn: ['desert', 'coastal'],
    blurb: 'Chop-yard turbos and doors priced high in dry/port markets.',
  },
  {
    id: 'bootleg_media',
    name: 'Studio Tapes & Vinyl',
    shortName: 'Tapes',
    basePrice: 40,
    unitWeight: 1,
    heatPerUnit: 1,
    cheapIn: ['coastal', 'temperate'],
    priceyIn: ['town', 'forest'],
    blurb: 'Unmixed studio crates sought out in county spots.',
  },
  {
    id: 'med_supplies',
    name: 'Diverted Med Kits',
    shortName: 'Meds',
    basePrice: 76,
    unitWeight: 1,
    heatPerUnit: 2,
    cheapIn: ['city', 'temperate'],
    priceyIn: ['blackout', 'riot', 'crackdown', 'desert'],
    blurb: 'Clinic pallets that spike hard during blackouts and riots.',
  },
  {
    id: 'electronics',
    name: 'Unboxed Electronics',
    shortName: 'Tech',
    basePrice: 92,
    unitWeight: 2,
    heatPerUnit: 2,
    cheapIn: ['city', 'coastal'],
    priceyIn: ['town', 'desert', 'blackout'],
    blurb: 'Port-dock crates flipping high in outlying towns.',
  },
  {
    id: 'spices',
    name: 'Luxury Reserves',
    shortName: 'Reserves',
    basePrice: 124,
    unitWeight: 2,
    heatPerUnit: 3,
    cheapIn: ['coastal', 'desert'],
    priceyIn: ['city', 'crackdown'],
    blurb: 'Top-shelf contraband bags; high margin and steeper search heat.',
  },
];

export interface SectorCommodityQuote {
  def: RegionCommodityDef;
  buyPrice: number;
  sellPrice: number;
  trend: 'LOW' | 'AVG' | 'HOT';
  stock: number;
}

export function getPlayerCargoUsed(state: GameState): number {
  const manifest = state.player.cargoManifest;
  if (!manifest) return 0;
  let total = 0;
  for (const c of REGION_COMMODITIES) {
    const lot = manifest[c.id];
    if (lot && lot.qty > 0) total += lot.qty * c.unitWeight;
  }
  return total;
}

export function getPlayerCargoCapacity(state: GameState): number {
  let cap = 4; // street duffle bag base
  const activeVeh = state.player.vehicles.find((v) => v.id === state.player.activeVehicleId && !v.impounded);
  if (activeVeh) cap += 6;
  else if (state.player.hasCar) cap += 4;
  const boat = getActiveBoat(state);
  if (boat) cap += boat.cargoBonus;
  return cap;
}

export function getSectorCommodityQuote(
  state: GameState,
  sectorKey: RegionSectorKey,
  commodityId: RegionCommodityId
): SectorCommodityQuote {
  const def = REGION_COMMODITIES.find((c) => c.id === commodityId) ?? REGION_COMMODITIES[0];
  const region = state.region;
  const sector = region?.sectors[sectorKey];
  if (!sector || isWaterSector(sector)) {
    return { def, buyPrice: def.basePrice, sellPrice: Math.round(def.basePrice * 0.85), trend: 'AVG', stock: 0 };
  }
  const cycleSeed = hashSeed(sector.seed, (state.month + state.timeline_year * 12) * 19 + commodityId.length * 41);
  const wave = ((cycleSeed % 29) - 14) / 100; // -0.14 .. +0.14
  let mult = 1 + wave;

  const biome = sector.biome ?? 'temperate';
  if (def.cheapIn.includes(sector.kind as 'town') || def.cheapIn.includes(biome)) {
    mult -= 0.22;
  }
  if (def.priceyIn.includes(sector.kind as 'city') || def.priceyIn.includes(biome)) {
    mult += 0.22;
  }
  const crisis = sector.key === region?.activeSectorKey ? state.city.activeCrisis?.kind : sector.crisisHint;
  if (crisis && def.priceyIn.includes(crisis)) {
    mult += 0.62;
  }
  if (sector.policeSweepActive) {
    mult += 0.18;
  }
  mult += (sector.economy - 50) * 0.0025;

  const biz = state.player.skills?.business ?? 0;
  const bizBuyMult = 1 - Math.min(0.08, biz * 0.0008);
  const rawBuy = Math.max(12, Math.round(def.basePrice * clamp(mult, 0.54, 2.55) * bizBuyMult));
  const baseSellRatio = sector.policeSweepActive ? 0.96 : 0.92;
  const bizSellRatio = clamp(baseSellRatio + Math.min(0.07, biz * 0.0007), 0.85, 0.99);
  const buyPrice = rawBuy;
  const sellPrice = Math.max(10, Math.min(buyPrice - 1, Math.round(buyPrice * bizSellRatio)));
  const trend: 'LOW' | 'AVG' | 'HOT' = mult <= 0.86 ? 'LOW' : mult >= 1.25 ? 'HOT' : 'AVG';
  const stock = sector.kind === 'town' ? 4 + (cycleSeed % 4) : 6 + (cycleSeed % 6);
  return { def, buyPrice, sellPrice, trend, stock };
}

export function getSectorCommodityQuotes(state: GameState, sectorKey: RegionSectorKey): SectorCommodityQuote[] {
  return REGION_COMMODITIES.map((c) => getSectorCommodityQuote(state, sectorKey, c.id));
}

export function buyRegionCargo(
  prev: GameState,
  commodityId: RegionCommodityId,
  qty = 1
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Regional trade requires Neighboring Region plugin.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot trade regional cargo from County.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  if (!Number.isFinite(qty) || qty <= 0) return { state: prev, ok: false, msg: 'Invalid cargo quantity.' };
  const amount = Math.max(1, Math.floor(qty));
  const activeKey = getActiveSectorKey(prev);
  const quote = getSectorCommodityQuote(prev, activeKey, commodityId);
  const neededWeight = quote.def.unitWeight * amount;
  const used = getPlayerCargoUsed(prev);
  const cap = getPlayerCargoCapacity(prev);
  if (used + neededWeight > cap) {
    return { state: prev, ok: false, msg: `Cargo hold full (${used}/${cap} units). Get a whip or boat for more room.` };
  }
  const totalCost = quote.buyPrice * amount;
  if (prev.player.cash < totalCost) {
    return { state: prev, ok: false, msg: `Need $${totalCost} street cash for ${amount}× ${quote.def.shortName}.` };
  }

  const next = cloneGameState(prev);
  next.player.cash -= totalCost;
  const manifest = { ...(next.player.cargoManifest ?? {}) };
  const cur = manifest[commodityId];
  const prevQty = cur?.qty ?? 0;
  const prevAvg = cur?.avgBuyPrice ?? quote.buyPrice;
  const newQty = prevQty + amount;
  manifest[commodityId] = {
    commodityId,
    qty: newQty,
    avgBuyPrice: Math.round((prevQty * prevAvg + totalCost) / newQty),
    originSectorKey: activeKey,
  };
  next.player.cargoManifest = manifest;
  next.feed.unshift({
    id: uid('cargo'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: activeKey,
    location: getSectorDisplayName(next, activeKey),
    title: `Loaded ${amount}× ${quote.def.shortName}`,
    body: `Picked up ${amount} ${quote.def.name.toLowerCase()} in ${getSectorDisplayName(next, activeKey)} at $${quote.buyPrice}/unit.`,
    deltas: [{ label: `-$${totalCost}`, tone: 'neg' }, { label: `${used + neededWeight}/${cap} hold`, tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `Bought ${amount}× ${quote.def.shortName} (-$${totalCost}).` };
}

export function sellRegionCargo(
  prev: GameState,
  commodityId: RegionCommodityId,
  qty = 1
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Regional trade requires Neighboring Region plugin.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot move cargo from County.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  const manifest = prev.player.cargoManifest ?? {};
  const lot = manifest[commodityId];
  if (!lot || lot.qty <= 0) {
    return { state: prev, ok: false, msg: 'None in your hold to sell.' };
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    return { state: prev, ok: false, msg: 'Invalid cargo quantity.' };
  }
  const amount = Math.min(lot.qty, Math.max(1, Math.floor(qty)));
  const activeKey = getActiveSectorKey(prev);
  const quote = getSectorCommodityQuote(prev, activeKey, commodityId);
  const payout = quote.sellPrice * amount;
  const costBasis = lot.avgBuyPrice * amount;
  const profit = payout - costBasis;

  const next = cloneGameState(prev);
  next.player.cash += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  const nextManifest = { ...(next.player.cargoManifest ?? {}) };
  const remaining = lot.qty - amount;
  if (remaining <= 0) {
    delete nextManifest[commodityId];
  } else {
    nextManifest[commodityId] = { ...lot, qty: remaining };
  }
  next.player.cargoManifest = nextManifest;
  if (profit > 0 && next.player.skills) {
    next.player.skills.business = clamp((next.player.skills.business ?? 8) + 1, 0, 100);
  }
  next.player.heat = clamp(next.player.heat + Math.min(6, amount * quote.def.heatPerUnit), 0, 100);
  if (next.region?.sectors[activeKey]) {
    next.region.sectors[activeKey].playerHeat = next.player.heat;
  }

  next.feed.unshift({
    id: uid('cargo_s'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: activeKey,
    location: getSectorDisplayName(next, activeKey),
    title: `Sold ${amount}× ${quote.def.shortName} (+$${payout})`,
    body: `Offloaded cargo in ${getSectorDisplayName(next, activeKey)} (${profit >= 0 ? `+$${profit} net profit` : `-$${Math.abs(profit)} loss`}).`,
    deltas: [
      { label: `+$${payout}`, tone: 'pos' },
      ...(profit > 0 ? [{ label: `+$${profit} margin`, tone: 'gold' as const }] : []),
    ],
  });
  return { state: next, ok: true, msg: `Sold ${amount}× ${quote.def.shortName} for $${payout} (${profit >= 0 ? `+$${profit}` : `-$${Math.abs(profit)}`} net).` };
}

/* ============================================================================
   HARBOR BOAT SLIP & PERSONAL WATERCRAFT
   ============================================================================ */

export const REGION_BOAT_CATALOG: BoatDef[] = [
  {
    id: 'jon_boat',
    name: '16ft Aluminum Skiff',
    price: 420,
    resale: 270,
    cargoBonus: 10,
    riskReduction: 25,
    speedBonus: 1,
    blurb: 'Quiet shallow-draft hull. Skips highway stops along any shoreline.',
  },
  {
    id: 'cabin_cruiser',
    name: 'Harbor Cabin Cruiser',
    price: 1150,
    resale: 760,
    cargoBonus: 16,
    riskReduction: 45,
    speedBonus: 2,
    blurb: 'False deck locker + heavy twin outboard for regional smuggling runs.',
  },
  {
    id: 'cig_speedboat',
    name: 'Midnight Offshore Cigarette',
    price: 2400,
    resale: 1600,
    cargoBonus: 24,
    riskReduction: 65,
    speedBonus: 4,
    blurb: 'Black-hull interceptor that outruns harbor patrol cutters cleanly.',
  },
];

export function getActiveBoat(state: GameState): BoatRecord | null {
  const boats = state.player.boats ?? [];
  if (boats.length === 0) return null;
  return boats.find((b) => b.id === state.player.activeBoatId) ?? boats[0];
}

export function buyBoat(
  prev: GameState,
  boatDefId: string
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Boats require Neighboring Region plugin.' };
  if (!regionHasWater(prev)) return { state: prev, ok: false, msg: 'No navigable water in this landlocked region.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot register watercraft from County.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  const def = REGION_BOAT_CATALOG.find((b) => b.id === boatDefId);
  if (!def) return { state: prev, ok: false, msg: 'Boat model unavailable.' };
  if (prev.player.cash + prev.player.bank < def.price) {
    return { state: prev, ok: false, msg: `Need $${def.price} total funds for ${def.name}.` };
  }
  const next = cloneGameState(prev);
  const fromBank = Math.min(next.player.bank, def.price);
  next.player.bank -= fromBank;
  next.player.cash -= def.price - fromBank;

  const activeKey = getActiveSectorKey(next);
  const rec: BoatRecord = {
    id: uid('boat'),
    defId: def.id,
    name: def.name,
    value: def.resale,
    condition: 100,
    cargoBonus: def.cargoBonus,
    riskReduction: def.riskReduction,
    speedBonus: def.speedBonus,
    dockedSectorKey: activeKey,
  };
  next.player.boats = [...(next.player.boats ?? []), rec];
  next.player.activeBoatId = rec.id;
  next.player.clout += 8;
  next.feed.unshift({
    id: uid('boat_buy'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: activeKey,
    location: `${getSectorDisplayName(next, activeKey)} Slip`,
    title: `Bought ${def.name}`,
    body: `Registered slip keys for a ${def.name}. +${def.cargoBonus} cargo slots & low sea fuel runs unlocked.`,
    deltas: [{ label: `-$${def.price}`, tone: 'neg' }, { label: `+${def.cargoBonus} cargo`, tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `Docked ${def.name} at ${getSectorDisplayName(next, activeKey)}!` };
}

export function setActiveBoat(prev: GameState, boatId: string): GameState {
  if (!isRegionActive(prev) || prev.prison || prev.pendingCheckpoint) return prev;
  const boats = prev.player.boats ?? [];
  if (!boats.some((b) => b.id === boatId)) return prev;
  return { ...prev, player: { ...prev.player, activeBoatId: boatId } };
}

export function sellBoat(
  prev: GameState,
  boatId: string
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Boats require Neighboring Region plugin.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot sell watercraft from County.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  const boats = prev.player.boats ?? [];
  const target = boats.find((b) => b.id === boatId);
  if (!target) return { state: prev, ok: false, msg: 'Boat not found.' };
  const next = cloneGameState(prev);
  next.player.boats = (next.player.boats ?? []).filter((b) => b.id !== boatId);
  if (next.player.activeBoatId === boatId) {
    next.player.activeBoatId = next.player.boats[0]?.id ?? null;
  }
  const cargoUsed = getPlayerCargoUsed(prev);
  const nextCap = getPlayerCargoCapacity(next);
  if (cargoUsed > nextCap) {
    return {
      state: prev,
      ok: false,
      msg: `Unload excess cargo before selling ${target.name} (${cargoUsed}/${nextCap}u left without it).`,
    };
  }
  const payout = Math.max(80, Math.round(target.value * clamp(target.condition / 100, 0.5, 1)));
  next.player.bank += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  return { state: next, ok: true, msg: `Sold ${target.name} for $${payout} (wired to bank).` };
}

/* ============================================================================
   EXITS, CROSSING QUOTES & SNAPSHOT SYNC
   ============================================================================ */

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

export function getActiveRegionExits(state: GameState): RegionExitInfo[] {
  const region = state.region;
  if (!region || !isRegionActive(state)) return [];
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
      bestTile = state.tiles
        .filter((t) => t.row === 0 && (t.isRoad || !t.isWater))
        .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0];
    } else if (dir.edge === 'S') {
      bestTile = state.tiles
        .filter((t) => t.row === N - 1 && (t.isRoad || !t.isWater))
        .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0];
    } else if (dir.edge === 'W') {
      bestTile = state.tiles
        .filter((t) => t.col === 0 && (t.isRoad || !t.isWater))
        .sort((a, b) => Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0];
    } else {
      bestTile = state.tiles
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

  const dockTile = state.tiles.find((t) => t.poiType === 'dock' || t.landmark === 'dock');
  if (dockTile && !exits.some((e) => e.tileId === dockTile.id)) {
    const waterTarget = NEIGHBOR_SECTOR_KEYS.map((k) => region.sectors[k]).find(
      (s) => isWaterKind(s.kind) && isAdjacentKeys(activeKey, s.key)
    );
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
  if (!tile || !state.region || !isRegionActive(state)) return null;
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
  const activeVeh = state.player.vehicles.find((v) => v.id === state.player.activeVehicleId && !v.impounded);
  const activeVehImpounded = state.player.vehicles.some(
    (v) => v.id === state.player.activeVehicleId && v.impounded
  );
  const hasCar = Boolean(activeVeh || (state.player.hasCar && !activeVehImpounded));
  const ownedBoat = getActiveBoat(state);
  const cargoUsed = getPlayerCargoUsed(state);
  const cargoHeat = Math.min(20, cargoUsed * 2);
  const wantedBoost = state.player.wantedFugitive ? 32 : 0;
  const sweepBoost = active.policeSweepActive || target.policeSweepActive ? 14 : 0;
  const heatBase = Math.round(state.player.heat * 0.38 + sweepBoost + cargoHeat * 0.65);
  const activeCrisisKind = state.city.activeCrisis?.kind;
  const empScale = activeCrisisKind === 'solar_emp' ? 0.35 : 1;
  const tsunamiSeaPenalty = activeCrisisKind === 'tsunami' ? (ownedBoat ? 6 : 14) : 0;

  const boatCost = getCrossingFareCost(ownedBoat ? 15 : 85);
  const ferryCost = getCrossingFareCost(25);
  const driveCost = hasCar ? getCrossingFareCost(10) : 0;
  const busCost = getCrossingFareCost(15);
  const boatRiskScale = ownedBoat ? Math.max(0.06, 0.16 * (1 - ownedBoat.riskReduction / 100)) : 0.16;
  const boatLabel = ownedBoat ? `Own Boat · ${ownedBoat.name.split(' ').slice(-1)[0]}` : 'Private Boat';

  if (isWaterKind(target.kind)) {
    return [
      {
        method: 'ferry',
        label: 'Public Ferry',
        cost: ferryCost,
        riskPct: clamp(Math.round(heatBase * 0.45 * empScale + wantedBoost * 0.4 + tsunamiSeaPenalty), 2, 68),
        available: state.player.cash >= ferryCost,
        reason: state.player.cash < ferryCost ? `Need $${ferryCost}` : undefined,
        note: tsunamiSeaPenalty > 0 ? 'Heavy tsunami swell across the channel' : 'Cheap harbor crossing out to the channel',
      },
      {
        method: 'charter_boat',
        label: ownedBoat ? `Launch ${ownedBoat.name.split(' ').slice(-1)[0]}` : 'Charter Boat',
        cost: boatCost,
        riskPct: clamp(Math.round(heatBase * boatRiskScale * empScale + wantedBoost * (ownedBoat ? 0.08 : 0.18) + Math.round(tsunamiSeaPenalty * 0.5)), 1, 35),
        available: state.player.cash >= boatCost,
        reason: state.player.cash < boatCost ? `Need $${boatCost}` : undefined,
        note: ownedBoat ? 'Owned slip — fuel only, low patrol profile' : 'Private hull, skips harbor checkpoints',
      },
    ];
  }

  const options: CrossingOptionQuote[] = [];
  if (isSea) {
    options.push({
      method: 'ferry',
      label: 'Public Ferry',
      cost: ferryCost,
      riskPct: clamp(Math.round(heatBase * 0.55 * empScale + wantedBoost * 0.55 + tsunamiSeaPenalty), 3, 72),
      available: state.player.cash >= ferryCost,
      reason: state.player.cash < ferryCost ? `Need $${ferryCost}` : undefined,
      note: tsunamiSeaPenalty > 0 ? 'Choppy tsunami surf along pier lanes' : 'Crosses water straight to the pier',
    });
    options.push({
      method: 'charter_boat',
      label: boatLabel,
      cost: boatCost,
      riskPct: clamp(Math.round(heatBase * boatRiskScale * empScale + wantedBoost * (ownedBoat ? 0.1 : 0.2) + Math.round(tsunamiSeaPenalty * 0.45)), 1, 35),
      available: state.player.cash >= boatCost,
      reason: state.player.cash < boatCost ? `Need $${boatCost}` : undefined,
      note: ownedBoat ? 'Owned hull — saves charter fees & dodges patrol cutters' : 'Bypasses bridge stops & highway plates',
    });
  } else {
    options.push({
      method: 'drive',
      label: hasCar ? 'Drive Out' : 'Drive (No Car)',
      cost: driveCost,
      riskPct: clamp(Math.round((heatBase * 0.78 + wantedBoost * 0.75) * empScale), 2, 80),
      available: hasCar && state.player.cash >= driveCost,
      reason: !hasCar ? 'No vehicle' : state.player.cash < driveCost ? `Need $${driveCost} gas` : undefined,
      note: activeCrisisKind === 'solar_emp' ? 'Plate scanners fried by EMP storm' : 'Fast highway crossing in your whip',
    });
    options.push({
      method: 'bus',
      label: 'Regional Bus',
      cost: busCost,
      riskPct: clamp(Math.round((heatBase * 0.5 + wantedBoost * 0.5) * empScale), 2, 64),
      available: state.player.cash >= busCost,
      reason: state.player.cash < busCost ? `Need $${busCost}` : undefined,
      note: activeCrisisKind === 'solar_emp' ? 'Cameras dark along expressway' : 'Steady line, lighter profile than hot plates',
    });
    options.push({
      method: 'walk',
      label: 'Walk / Hitch',
      cost: 0,
      riskPct: clamp(Math.round((heatBase * 0.65 + wantedBoost * 0.55) * empScale), 3, 72),
      available: true,
      note: 'Free crossing, adds a little wear & stress',
    });
    if (active.hasRail && target.hasRail) {
      const isCommuter = state.city.railLine?.kind === 'commuter';
      const isDirectCardinal = Math.abs(active.dx - target.dx) + Math.abs(active.dy - target.dy) === 1;
      const railCost = getCrossingFareCost(isCommuter ? 12 : 8);
      const railRiskScale = isCommuter ? 0.38 : 0.44;
      options.push({
        method: 'rail',
        label: isCommuter ? 'Regional Train' : 'Rail / Freight Hop',
        cost: railCost,
        riskPct: clamp(Math.round((heatBase * railRiskScale + wantedBoost * 0.42) * empScale), 2, 58),
        available: state.player.cash >= railCost,
        reason: state.player.cash < railCost ? `Need $${railCost}` : undefined,
        note: activeCrisisKind === 'solar_emp'
          ? 'Track signals dark — station-to-station clear run'
          : isCommuter
            ? isDirectCardinal
              ? 'Direct border-to-border station express'
              : 'Connecting regional passenger rail link'
            : isDirectCardinal
              ? 'Direct freight spur bypassing highway plate readers'
              : 'Connecting freight spur bypassing highway stops',
      });
    }
    if (activeCoastal && targetCoastal) {
      options.push({
        method: 'charter_boat',
        label: boatLabel,
        cost: boatCost,
        riskPct: clamp(Math.round(heatBase * boatRiskScale * empScale + wantedBoost * (ownedBoat ? 0.1 : 0.2) + Math.round(tsunamiSeaPenalty * 0.45)), 1, 35),
        available: state.player.cash >= boatCost,
        reason: state.player.cash < boatCost ? `Need $${boatCost}` : undefined,
        note: ownedBoat ? 'Runs your boat along the shoreline' : 'Runs the waterline to skip highway checkpoints',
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
  checkpointPending?: boolean;
  feedEntry?: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>;
}

export type SectorNpcFactory = (
  id: string,
  role: string,
  group: NpcGroup,
  gangId: GangId | null,
  tileId: string,
  age: number,
  bond: number,
  rng: () => number,
  overrides?: Partial<Npc>
) => Npc;

function fallbackCreateLocalNpc(
  id: string,
  role: string,
  group: NpcGroup,
  gangId: GangId | null,
  tileId: string,
  age: number,
  bond: number,
  rng: () => number,
  overrides: Partial<Npc> = {}
): Npc {
  const heritage = overrides.heritage ?? generateHeritage(rng);
  const gender: Gender = overrides.gender ?? (rng() < 0.6 ? 'man' : rng() < 0.92 ? 'woman' : 'non-binary');
  const { name, skinTone } = nameFromHeritage(heritage, rng, gender);
  const validHairs = hairPoolForGender(gender);
  return {
    id,
    name: overrides.name ?? name,
    gender,
    role,
    group,
    gangId,
    crewRank: overrides.crewRank ?? (gangId ? 1 + Math.floor(rng() * 3) : 0),
    skinTone,
    hairStyle: pick(validHairs, rng),
    hairColor: pick(NATURAL_HAIR_COLORS, rng),
    facialHair: gender === 'man' && age >= 16 ? pick(FACIAL_HAIRS, rng) : 'none',
    earrings: gender === 'woman' ? rng() < 0.7 : rng() < 0.2,
    goldChain: gangId ? rng() < 0.35 : false,
    heritage,
    traits: [pick(NPC_TRAITS, rng)],
    scars: 0,
    bruises: 0,
    bond,
    romance: 0,
    engaged: false,
    grudge: 'none',
    grudgeScore: 0,
    alive: true,
    inPrison: false,
    prisonMonths: 0,
    hp: 100,
    tileId,
    rumor: pick(RUMOR_POOL, rng),
    age,
    shirtColor: group === 'rival' ? '#382222' : '#2e313a',
    glasses: rng() < 0.16,
    suit: false,
    history: [],
    lastSeenTurn: 1,
    cutOff: false,
    isSecretBio: false,
    isChild: false,
    ...overrides,
  };
}

function buildSectorSnapshot(state: GameState): RegionSectorSnapshot {
  const tilePatches: RegionTilePatch[] = state.tiles
    .filter((t) => t.owner !== null || t.gangId !== null || t.turfOwnerId !== null || t.upgradeLevel > 0 || t.isFront || t.hasGraffiti || t.heat > 0)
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
    isSatellite: g.isSatellite,
    originSectorKey: g.originSectorKey,
    parentRegionalGangId: g.parentRegionalGangId ?? null,
    regionalPosture: g.regionalPosture,
  }));

  const activeKey = state.region?.activeSectorKey ?? 'C';
  const prevCount = state.region?.sectors[activeKey]?.snapshot?.visitedCount ?? 0;
  return {
    city: {
      ...state.city,
      autoLot: state.city.autoLot ? state.city.autoLot.map((l) => ({ ...l })) : undefined,
    },
    playerHeat: state.player.heat,
    lastVisitedTurn: state.turn,
    homeTileId: state.player.sectorHomes?.[activeKey] ?? state.player.homeTileId,
    tilePatches,
    localGangs: state.gangs.map((g) => ({
      ...g,
      relations: { ...g.relations },
      treaties: g.treaties ? { ...g.treaties } : undefined,
      leaders: g.leaders ? g.leaders.map((l) => ({ ...l })) : undefined,
      fallenLeaders: g.fallenLeaders ? g.fallenLeaders.map((l) => ({ ...l })) : undefined,
    })),
    gangSummaries,
    visitedCount: prevCount + 1,
  };
}

function buildSectorLocalGangsAndNpcs(
  next: GameState,
  target: RegionSector,
  fromKey: RegionSectorKey,
  fromGangs: Gang[],
  rng: () => number,
  npcFactory: SectorNpcFactory
): { gangs: Gang[]; newNpcs: Npc[] } {
  const rawGangs = generateProceduralGangs(rng, () => {
    const h = generateHeritage(rng);
    return nameFromHeritage(h, rng, 'man').name;
  });
  const count = target.kind === 'town' ? 2 : 3;
  const localGangs: Gang[] = rawGangs.slice(0, count).map((g, idx) => ({
    ...g,
    id: `reg_${target.key}_${g.id}_${idx}`,
    originSectorKey: target.key,
    isSatellite: false,
    strength: target.kind === 'town' ? clamp(Math.round(g.strength * 0.65), 25, 65) : g.strength,
  }));

  // Allow 1 strong neighboring gang (or player's own gang if respected) to establish a satellite set
  const strongCandidate =
    fromGangs.find((g) => g.id === next.player.gangId && g.strength >= 52) ??
    fromGangs
      .filter((g) => g.isActive && g.strength >= 64)
      .sort((a, b) => b.strength - a.strength)[0];
  if (strongCandidate && target.kind === 'city') {
    const satId = `sat_${target.key}_${strongCandidate.id}`;
    localGangs.push({
      ...strongCandidate,
      id: satId,
      name: `${target.name.split(' ')[0]} ${strongCandidate.name}`,
      tag: `${strongCandidate.tag.slice(0, 3)}${target.key.slice(0, 1)}`,
      vibe: `Regional satellite set of ${strongCandidate.name} (${getSectorDisplayName(next, fromKey)})`,
      strength: clamp(Math.round(strongCandidate.strength * 0.72), 38, 78),
      originSectorKey: fromKey,
      isSatellite: true,
      parentRegionalGangId: strongCandidate.id,
      regionalPosture: 'allied',
      treaties: {},
      relations: {},
      leaders: [],
      fallenLeaders: [],
      leaderName: nameFromHeritage(generateHeritage(rng), rng, 'man').name,
    });
  }

  hydrateGangPolitics({ ...next, gangs: localGangs }, rng);

  // Seed local street contacts & gang bosses for target sector (only if none present yet)
  const existingAtSector = next.npcs.filter((n) => n.alive && getNpcSectorKey(n) === target.key);
  const newNpcs: Npc[] = [];
  if (existingAtSector.length < 3) {
    for (const lg of localGangs) {
      if (!lg.leaderName) continue;
      newNpcs.push(
        npcFactory(
          uid(`npc_${target.key}`),
          `${lg.tag} ${getRankLabel(lg, 5)}`,
          lg.parentRegionalGangId === next.player.gangId ? 'crew' : 'homie',
          lg.id,
          '12,12',
          26 + Math.floor(rng() * 12),
          lg.parentRegionalGangId === next.player.gangId ? 24 : 4,
          rng,
          {
            name: lg.leaderName,
            crewRank: 5,
            sectorKey: target.key,
            homeSectorKey: target.key,
            goldChain: true,
          }
        )
      );
    }
    const streetCount = target.kind === 'town' ? 2 : 3;
    for (let i = 0; i < streetCount; i++) {
      const roles = target.kind === 'town'
        ? ['Diner Regular', 'County Mechanic', 'Dock Hand']
        : ['Corner Hustler', 'Studio Engineer', 'Store Clerk'];
      newNpcs.push(
        npcFactory(
          uid(`npc_${target.key}`),
          roles[i % roles.length],
          'homie',
          null,
          '10,10',
          20 + Math.floor(rng() * 16),
          5 + Math.floor(rng() * 12),
          rng,
          {
            sectorKey: target.key,
            homeSectorKey: target.key,
          }
        )
      );
    }
  }

  return { gangs: localGangs, newNpcs };
}

function findArrivalTile(
  tiles: Tile[],
  fromKey: RegionSectorKey,
  toKey: RegionSectorKey,
  gridSize: number,
  method?: RegionCrossingMethod
): Tile {
  const sf = getSlotForKey(fromKey);
  const st = getSlotForKey(toKey);
  const dx = sf.dx - st.dx;
  const dy = sf.dy - st.dy;
  const mid = Math.floor(gridSize / 2);

  if (method === 'rail') {
    const station =
      tiles.find((t) => t.poiType === 'transit_hub') ??
      tiles.find((t) => t.poiType === 'rail_stop') ??
      tiles.find((t) => t.rail && !t.isWater && t.isWalkable);
    if (station) return station;
  }

  const dock = tiles.find((t) => t.poiType === 'dock' || t.landmark === 'dock');
  if (dock && Math.abs(dx) === 1 && Math.abs(dy) === 1) return dock;

  const candidates = tiles.filter((t) => t.isRoad || (!t.isWater && t.isWalkable));
  const safeFallback =
    candidates[0] ?? tiles.find((t) => t.isWalkable && !t.isWater) ?? tiles[0];
  if (Math.abs(dy) >= Math.abs(dx) && dy < 0) {
    return (
      candidates
        .filter((t) => t.row <= 2)
        .sort((a, b) => a.row - b.row || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0] ??
      safeFallback
    );
  }
  if (Math.abs(dy) >= Math.abs(dx) && dy > 0) {
    return (
      candidates
        .filter((t) => t.row >= gridSize - 3)
        .sort((a, b) => b.row - a.row || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.col - mid) - Math.abs(b.col - mid))[0] ??
      safeFallback
    );
  }
  if (dx < 0) {
    return (
      candidates
        .filter((t) => t.col <= 2)
        .sort((a, b) => a.col - b.col || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0] ??
      safeFallback
    );
  }
  if (dx > 0) {
    return (
      candidates
        .filter((t) => t.col >= gridSize - 3)
        .sort((a, b) => b.col - a.col || Number(b.isRoad) - Number(a.isRoad) || Math.abs(a.row - mid) - Math.abs(b.row - mid))[0] ??
      safeFallback
    );
  }
  const midTile = getTileAt(tiles, mid, mid, gridSize);
  return midTile && midTile.isWalkable && !midTile.isWater ? midTile : safeFallback;
}

export function finalizeSectorArrival(
  next: GameState,
  fromKey: RegionSectorKey,
  targetKey: RegionSectorKey,
  method: RegionCrossingMethod,
  fareCost: number,
  extraNote: string,
  checkpointTriggered: boolean,
  rng: () => number,
  npcFactory: SectorNpcFactory = fallbackCreateLocalNpc
): TravelResult {
  const region = ensureRegionState(next);
  const leaving = { ...region.sectors[fromKey] };
  const target = { ...region.sectors[targetKey] };
  const preservedGlobalCrisis =
    next.city.activeCrisis?.kind === 'asteroid' ? { ...next.city.activeCrisis } : null;
  const preservedLastCataclysmTurn = next.city.lastCataclysmTurn;

  // Refresh primaryHomeInfo from the valid home we are leaving (and purge any bogus non-residential entry)
  const leavingHomeTile = next.player.homeTileId
    ? next.tiles.find((t) => t.id === next.player.homeTileId)
    : undefined;
  if (leavingHomeTile) {
    const validLeavingHome =
      leavingHomeTile.owner === 'player' ||
      (next.player.rentedTileId === leavingHomeTile.id && isValidResidentialHomeTile(leavingHomeTile)) ||
      (fromKey === 'C' && isValidResidentialHomeTile(leavingHomeTile));
    if (validLeavingHome) {
      next.player.primaryHomeInfo = {
        sectorKey: fromKey,
        tileId: leavingHomeTile.id,
        label: leavingHomeTile.label,
        zone: leavingHomeTile.zone,
        rent: leavingHomeTile.rent,
      };
    } else {
      leavingHomeTile.isHome = false;
      next.player.homeTileId = '';
      if (next.player.sectorHomes) {
        const cleanedHomes = { ...next.player.sectorHomes };
        delete cleanedHomes[fromKey];
        next.player.sectorHomes = cleanedHomes;
      }
    }
  }

  // Save full snapshot of the sector we are leaving
  const NLeave = next.city.gridSize || GRID_SIZE;
  leaving.snapshot = buildSectorSnapshot(next);
  leaving.edgeWaterProfiles = extractEdgeWaterProfiles(next.tiles, NLeave);
  const leaveRoads = extractEdgeRoadCoords(next.tiles, NLeave);
  leaving.edgeRoadCols = leaveRoads.cols;
  leaving.edgeRoadRows = leaveRoads.rows;
  const leaveRails = extractEdgeRailCoords(next.tiles, NLeave);
  leaving.edgeRailCols = leaveRails.cols;
  leaving.edgeRailRows = leaveRails.rows;
  leaving.hasRail = Boolean(next.city.railLine);
  leaving.previewRailLine = next.city.railLine ?? null;
  leaving.heatLevel = next.city.heatLevel;
  leaving.economy = next.city.economy;
  leaving.policeSweepActive = next.city.policeSweepActive;
  leaving.playerHeat = next.player.heat;
  leaving.crisisHint =
    next.city.activeCrisis?.kind === 'asteroid' ? null : (next.city.activeCrisis?.kind ?? null);
  leaving.lastVisitedTurn = next.turn;
  region.sectors[fromKey] = leaving;

  // Determine target city's gangs (restored from snapshot or freshly mixed local + satellite)
  let nextGangs: Gang[] = [];
  let seededNpcs: Npc[] = [];
  if (target.snapshot?.localGangs && target.snapshot.localGangs.length > 0) {
    nextGangs = target.snapshot.localGangs.map((g) => ({
      ...g,
      relations: { ...g.relations },
      treaties: g.treaties ? { ...g.treaties } : undefined,
      leaders: g.leaders ? g.leaders.map((l) => ({ ...l })) : undefined,
      fallenLeaders: g.fallenLeaders ? g.fallenLeaders.map((l) => ({ ...l })) : undefined,
    }));
  } else if (target.key === 'C' && fromKey === 'C') {
    nextGangs = next.gangs;
  } else {
    const built = buildSectorLocalGangsAndNpcs(next, target, fromKey, next.gangs, rng, npcFactory);
    nextGangs = built.gangs;
    seededNpcs = built.newNpcs;
  }

  const gangIds = nextGangs.map((g) => g.id);
  const generated = generateSectorCity(target, gangIds, region);
  const NTarget = generated.gridSize || GRID_SIZE;
  target.edgeWaterProfiles = extractEdgeWaterProfiles(generated.tiles, NTarget);
  const targetRoads = extractEdgeRoadCoords(generated.tiles, NTarget);
  target.edgeRoadCols = targetRoads.cols;
  target.edgeRoadRows = targetRoads.rows;

  // Apply owned/modified tile patches
  const sectorHomeId =
    next.player.sectorHomes?.[targetKey] ??
    target.snapshot?.homeTileId ??
    '';

  if (target.snapshot) {
    const patchMap = new Map(target.snapshot.tilePatches.map((p) => [p.id, p]));
    for (const t of generated.tiles) {
      const p = patchMap.get(t.id);
      if (p) {
        t.owner = p.owner;
        t.gangId = p.gangId;
        t.turfOwnerId = p.turfOwnerId;
        t.upgradeLevel = p.upgradeLevel;
        t.isFront = p.isFront;
        t.hasGraffiti = p.hasGraffiti;
        t.heat = p.heat;
        t.rep = p.rep;
      }
      t.isHome = Boolean(sectorHomeId && t.id === sectorHomeId);
    }
    const syncedCrisis = preservedGlobalCrisis
      ? preservedGlobalCrisis
      : target.crisisHint
        ? target.snapshot.city.activeCrisis?.kind === target.crisisHint
          ? target.snapshot.city.activeCrisis
          : {
              kind: target.crisisHint,
              title: `${target.name} ${target.crisisHint === 'crackdown' ? 'Crackdown' : target.crisisHint === 'blackout' ? 'Blackout' : 'Unrest'}`,
              summary: 'Regional pressure gripped the streets.',
              monthsLeft: 2,
              intensity: 1 as const,
              startedTurn: next.turn,
            }
        : null;

    next.city = {
      ...target.snapshot.city,
      name: target.name,
      seed: target.seed,
      biome: generated.biome,
      railLine: generated.railLine ?? null,
      economy: target.economy,
      heatLevel: target.heatLevel,
      policeSweepActive: target.policeSweepActive,
      lastCataclysmTurn: preservedLastCataclysmTurn ?? target.snapshot.city.lastCataclysmTurn,
      activeCrisis: syncedCrisis,
    };
  } else {
    for (const t of generated.tiles) {
      t.isHome = Boolean(sectorHomeId && t.id === sectorHomeId);
    }
    next.city = {
      ...next.city,
      name: target.name,
      seed: target.seed,
      gridSize: generated.gridSize,
      geographyType: generated.geographyType,
      geographyMode: undefined,
      biome: generated.biome,
      waterName: generated.waterName,
      railLine: generated.railLine ?? null,
      economy: target.economy,
      heatLevel: target.heatLevel,
      policeSweepActive: target.policeSweepActive,
      activeModifier: null,
      activeModifierLabel: null,
      chaosScore: 0,
      lastCataclysmTurn: preservedLastCataclysmTurn,
      autoLot: undefined,
      autoLotTurn: undefined,
      autoLotRerolls: undefined,
      activeCrisis: preservedGlobalCrisis
        ? preservedGlobalCrisis
        : target.crisisHint
          ? {
              kind: target.crisisHint,
              title: `${target.name} ${target.crisisHint === 'crackdown' ? 'Crackdown' : target.crisisHint === 'blackout' ? 'Blackout' : 'Unrest'}`,
              summary: 'Regional tension spilled into this grid.',
              monthsLeft: 2,
              intensity: 1,
              startedTurn: next.turn,
            }
          : null,
    };
  }

  // Assign newly generated local NPCs to actual non-road tiles on the target grid
  if (seededNpcs.length > 0) {
    const landTiles = generated.tiles.filter((t) => !t.isRoad && !t.isWater && t.isWalkable);
    for (const sn of seededNpcs) {
      const gangTile = sn.gangId ? generated.tiles.find((t) => t.gangId === sn.gangId && !t.isRoad) : null;
      sn.tileId = gangTile?.id ?? (landTiles.length > 0 ? pick(landTiles, rng).id : generated.tiles[0].id);
    }
    next.npcs = [...seededNpcs, ...next.npcs];
  }

  // Sync target city geometry & POIs BEFORE resolving home so fallback lookup never sees stale POIs
  next.gangs = nextGangs;
  next.tiles = generated.tiles;
  next.districts = generated.districts;
  next.pois = generated.pois;
  next.roads = generated.roads;

  // Option A multi-region housing:
  // Only assign a HOME tile in targetKey if the player actually owns/leases there or has their origin home in 'C'.
  // Never conjure a free fake HOME (or pick an outskirt dirt strip) when visiting a region with no residence.
  const currentlyUnhoused =
    next.player.housingStatus === 'street' ||
    next.player.housingStatus === 'shelter' ||
    next.player.housingStatus === 'car' ||
    next.player.housingStatus === 'couch_surf' ||
    next.player.housingStatus === 'motel';
  const candidateTile = sectorHomeId ? generated.tiles.find((t) => t.id === sectorHomeId) : undefined;
  const candidateIsOwned = Boolean(
    candidateTile &&
      (candidateTile.owner === 'player' ||
        next.properties.some((pr) => (pr.sectorKey ?? 'C') === targetKey && pr.tileId === candidateTile.id))
  );
  const sectorLeaseRecord = next.player.sectorLeases?.[targetKey];
  const sectorLeaseMatchesTarget = Boolean(
    candidateTile &&
      sectorLeaseRecord &&
      sectorLeaseRecord.tileId === candidateTile.id &&
      isValidResidentialHomeTile(candidateTile)
  );
  const activeLeaseMatchesTarget = Boolean(
    candidateTile &&
      next.player.rentedTileId === candidateTile.id &&
      (!next.player.rentedSectorKey || next.player.rentedSectorKey === targetKey) &&
      isValidResidentialHomeTile(candidateTile)
  );
  const originStarterMatchesTarget = Boolean(
    candidateTile &&
      targetKey === 'C' &&
      !currentlyUnhoused &&
      next.player.housingStatus !== 'owned' &&
      (!next.player.rentedTileId || next.player.rentedSectorKey === 'C') &&
      isValidResidentialHomeTile(candidateTile)
  );

  let resolvedHome = '';
  if (candidateIsOwned || sectorLeaseMatchesTarget || activeLeaseMatchesTarget || originStarterMatchesTarget) {
    resolvedHome = candidateTile!.id;
  } else if (
    targetKey === 'C' &&
    !currentlyUnhoused &&
    next.player.housingStatus === 'starter' &&
    !next.player.rentedTileId
  ) {
    resolvedHome = getFallbackHomeTileId(next);
  }

  next.player.homeTileId = resolvedHome;
  const updatedSectorHomes: Partial<Record<RegionSectorKey, string>> = { ...(next.player.sectorHomes ?? {}) };
  if (resolvedHome) {
    updatedSectorHomes[targetKey] = resolvedHome;
    const resolvedTile = generated.tiles.find((t) => t.id === resolvedHome);
    if (resolvedTile) {
      if (candidateIsOwned) {
        next.player.housingStatus = 'owned';
        next.player.rentedTileId = null;
        next.player.rentedSectorKey = null;
      } else if (sectorLeaseMatchesTarget || activeLeaseMatchesTarget) {
        next.player.housingStatus = 'leased';
        next.player.rentedTileId = resolvedTile.id;
        next.player.rentedSectorKey = targetKey;
      } else if (targetKey === 'C' && !currentlyUnhoused) {
        next.player.housingStatus = 'starter';
      }
      next.player.primaryHomeInfo = {
        sectorKey: targetKey,
        tileId: resolvedTile.id,
        label: resolvedTile.label,
        zone: resolvedTile.zone,
        rent: resolvedTile.rent,
      };
    }
  } else {
    delete updatedSectorHomes[targetKey];
    if (target.snapshot) {
      delete target.snapshot.homeTileId;
    }
  }
  next.player.sectorHomes = updatedSectorHomes;
  generated.tiles.forEach((t) => {
    t.isHome = Boolean(resolvedHome && t.id === resolvedHome);
  });
  next.pendingAmbush = null;
  next.pendingEncounter = null;
  next.pendingCheckpoint = null;

  // Move any boat if player arrived using their owned boat
  const boat = getActiveBoat(next);
  if (method === 'charter_boat' && boat && next.player.boats) {
    next.player.boats = next.player.boats.map((b) =>
      b.id === boat.id ? { ...b, dockedSectorKey: targetKey } : b
    );
  }

  const warrantFloor = next.player.wantedFugitive ? 42 : 0;
  next.player.heat = clamp(Math.max(warrantFloor, target.playerHeat), 0, 100);

  const arrival = findArrivalTile(next.tiles, fromKey, targetKey, generated.gridSize, method);
  next.player.tileCol = arrival.col;
  next.player.tileRow = arrival.row;

  const targetRails = extractEdgeRailCoords(next.tiles, generated.gridSize);
  region.activeSectorKey = targetKey;
  region.lastTravelTurn = next.turn;
  region.travelCount = (region.travelCount ?? 0) + 1;
  region.sectors[targetKey] = {
    ...target,
    hasRail: Boolean(next.city.railLine),
    edgeRailCols: targetRails.cols,
    edgeRailRows: targetRails.rows,
    previewRailLine: next.city.railLine ?? null,
    lastVisitedTurn: next.turn,
  };
  planRegionRailNetwork(region, generated.gridSize);

  const arrivalLineName = next.city.railLine?.name ?? 'regional train';
  const modeWord =
    method === 'drive'
      ? 'drove'
      : method === 'bus'
        ? 'rode the regional bus'
        : method === 'rail'
          ? `rode ${arrivalLineName}`
          : method === 'ferry'
            ? 'took the ferry'
            : method === 'charter_boat'
              ? boat ? 'piloted your boat' : 'chartered a boat'
              : 'crossed on foot';

  const feedEntry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'> = {
    category: checkpointTriggered ? 'law' : 'life',
    sectorKey: targetKey,
    location: target.name,
    title: method === 'rail' ? `Train Arrived at ${arrival.label}` : `Arrived in ${target.name}`,
    body: `You ${modeWord} from ${leaving.name} into ${target.name} (${target.kind}). ${extraNote}`.trim(),
    deltas: [
      ...(fareCost > 0 ? [{ label: `-$${fareCost}`, tone: 'neg' as const }] : []),
      { label: `Heat ${next.player.heat}`, tone: next.player.heat >= 50 ? 'heat' : 'bone' },
    ],
  };

  next.feed.unshift({
    ...feedEntry,
    id: uid('reg'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
  });
  next.feed = next.feed.slice(0, 120);

  return {
    ok: true,
    msg: extraNote ? `Crossed into ${target.name}. ${extraNote}` : `Arrived in ${target.name}.`,
    state: next,
    arrivalTileId: arrival.id,
    checkpointTriggered,
    feedEntry,
  };
}

export function travelToNeighborSector(
  state: GameState,
  targetKey: RegionSectorKey,
  method: RegionCrossingMethod,
  rng: () => number = Math.random,
  opts?: { interactiveCheckpoint?: boolean; createNpcFn?: SectorNpcFactory }
): TravelResult {
  if (!isRegionActive(state)) {
    return { ok: false, msg: 'Neighboring regions are turned off.', state };
  }
  if (state.player.dead) {
    return { ok: false, msg: 'Cannot travel while dead.', state };
  }
  if (state.prison && state.prison.monthsLeft > 0) {
    return { ok: false, msg: 'Locked up — county border crossings are closed.', state };
  }
  if (state.pendingCheckpoint) {
    return { ok: false, msg: 'Resolve your current border checkpoint first.', state };
  }

  const next = cloneGameState(state);
  const region = ensureRegionState(next);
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

  next.player.cash = Math.max(0, next.player.cash - quote.cost);
  if (method === 'walk') {
    next.player.stress = clamp(next.player.stress + 6, 0, 100);
    next.player.food = clamp(next.player.food - 4, 0, 100);
  }

  const roll = rng() * 100;
  const triggered = roll < quote.riskPct;
  const npcFactory = opts?.createNpcFn ?? fallbackCreateLocalNpc;

  if (triggered && opts?.interactiveCheckpoint) {
    const hasHotWeapon = next.player.weapons.some((w) => w.hot);
    const hasContraband = getPlayerCargoUsed(next) > 0;
    const wantedFugitive = Boolean(next.player.wantedFugitive);
    const severity: PendingCheckpoint['severity'] =
      wantedFugitive || (target.policeSweepActive && hasContraband)
        ? 'dragnet'
        : hasContraband || hasHotWeapon || next.player.heat >= 50
          ? 'targeted'
          : 'routine';
    const bribeCost = severity === 'dragnet' ? 190 : severity === 'targeted' ? 110 : 55;
    const reason = wantedFugitive
      ? 'Regional plate readers flagged your active warrant.'
      : hasContraband
        ? `Dogs & customs spotted cargo manifest approaching ${target.name}.`
        : hasHotWeapon
          ? 'Task force checking trunks for hot serials.'
          : `County highway checkpoint outside ${target.name}.`;

    next.pendingCheckpoint = {
      id: uid('chk'),
      fromKey,
      targetKey,
      method,
      fareCost: quote.cost,
      riskPct: quote.riskPct,
      reason,
      severity,
      hasContraband,
      hasHotWeapon,
      wantedFugitive,
      bribeCost,
      location: `${region.sectors[fromKey].name} → ${target.name} Line`,
    };
    return {
      ok: true,
      msg: `Stopped at ${target.name} border checkpoint!`,
      state: next,
      checkpointTriggered: true,
      checkpointPending: true,
    };
  }

  let checkpointNote = '';
  if (triggered) {
    const fine = method === 'charter_boat' ? 40 : Math.min(next.player.cash, 45 + Math.round(next.player.heat * 0.8));
    next.player.cash = Math.max(0, next.player.cash - fine);
    next.player.stress = clamp(next.player.stress + 9, 0, 100);
    target.playerHeat = clamp(target.playerHeat + 8, 0, 100);
    checkpointNote = fine > 0 ? `Stopped at checkpoint (-$${fine}).` : 'Patched past a checkpoint shake-down.';
  }

  return finalizeSectorArrival(next, fromKey, targetKey, method, quote.cost, checkpointNote, triggered, rng, npcFactory);
}

export type CheckpointChoice = 'bribe' | 'bluff' | 'ditch_cargo' | 'outrun' | 'submit';

export function resolveRegionCheckpoint(
  prev: GameState,
  choice: CheckpointChoice,
  rng: () => number = Math.random,
  createNpcFn?: SectorNpcFactory
): TravelResult {
  if (!isRegionActive(prev)) return { ok: false, msg: 'Neighboring regions are turned off.', state: prev };
  const chk = prev.pendingCheckpoint;
  if (!chk) return { ok: false, msg: 'No active checkpoint stop.', state: prev };
  const npcFactory = createNpcFn ?? fallbackCreateLocalNpc;
  const next = cloneGameState(prev);
  const p = next.player;
  const region = ensureRegionState(next);
  const target = region.sectors[chk.targetKey];

  if (choice === 'bribe') {
    if (p.cash < chk.bribeCost) {
      return { ok: false, msg: `Need $${chk.bribeCost} cash for the bribe.`, state: prev };
    }
    p.cash -= chk.bribeCost;
    p.stress = clamp(p.stress + 4, 0, 100);
    next.pendingCheckpoint = null;
    return finalizeSectorArrival(
      next,
      chk.fromKey,
      chk.targetKey,
      chk.method,
      chk.fareCost + chk.bribeCost,
      `Paid $${chk.bribeCost} under the barrier and waved through.`,
      true,
      rng,
      npcFactory
    );
  }

  if (choice === 'ditch_cargo') {
    const hadCargo = getPlayerCargoUsed(next) > 0;
    next.player.cargoManifest = {};
    if (chk.hasHotWeapon) {
      // Toss hot carry piece before trunk inspection
      const hotIdx = p.weapons.findIndex((w) => w.hot);
      if (hotIdx >= 0) {
        const dropped = p.weapons.splice(hotIdx, 1)[0];
        if (p.carryWeaponId === dropped.id) p.carryWeaponId = p.weapons[0]?.id ?? null;
      }
    }
    p.stress = clamp(p.stress + 10, 0, 100);
    next.pendingCheckpoint = null;
    return finalizeSectorArrival(
      next,
      chk.fromKey,
      chk.targetKey,
      chk.method,
      chk.fareCost,
      hadCargo
        ? 'Dumped cargo bags off the shoulder before inspection — cleared through empty.'
        : 'Tossed hot pocket items off the shoulder and cleared inspection.',
      true,
      rng,
      npcFactory
    );
  }

  if (choice === 'bluff') {
    const hasFront = next.properties.some((pr) => pr.isFront);
    const cleanLook = !chk.wantedFugitive && (p.karma ?? 0) >= 0;
    const odds = clamp(
      0.34 + (hasFront ? 0.22 : 0) + (cleanLook ? 0.14 : -0.1) + ((p.skills?.business ?? 10) * 0.003) - (chk.severity === 'dragnet' ? 0.18 : 0),
      0.15,
      0.85
    );
    next.pendingCheckpoint = null;
    if (rng() < odds) {
      return finalizeSectorArrival(
        next,
        chk.fromKey,
        chk.targetKey,
        chk.method,
        chk.fareCost,
        hasFront ? 'Showed LLC front receipts and talked clean past the line.' : 'Cool story held up — waved through.',
        true,
        rng,
        npcFactory
      );
    }
    // Failed bluff: fined & cargo seized
    const fine = Math.min(p.cash, 75 + Math.round(p.heat * 0.7));
    p.cash -= fine;
    if (chk.hasContraband) next.player.cargoManifest = {};
    if (target) target.playerHeat = clamp(target.playerHeat + 12, 0, 100);
    p.stress = clamp(p.stress + 12, 0, 100);
    return finalizeSectorArrival(
      next,
      chk.fromKey,
      chk.targetKey,
      chk.method,
      chk.fareCost + fine,
      `Bluff cracked under flashlight (-$${fine}${chk.hasContraband ? ', cargo seized' : ''}).`,
      true,
      rng,
      npcFactory
    );
  }

  if (choice === 'outrun') {
    const activeVeh = p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded);
    const boat = chk.method === 'charter_boat' ? getActiveBoat(next) : null;
    const speed = boat ? boat.speedBonus : activeVeh ? activeVeh.speedBonus : p.hasCar ? 1 : 0;
    const condMod = activeVeh && !boat ? (activeVeh.condition < 45 ? -0.12 : activeVeh.condition >= 85 ? 0.04 : 0) : 0;
    const tuneMod = activeVeh && !boat ? (activeVeh.tuneLevel ?? 0) * 0.06 : 0;
    const hotPenalty = activeVeh && !boat && activeVeh.hot ? -0.06 : 0;
    const odds = clamp(0.32 + speed * 0.14 + tuneMod + condMod + hotPenalty + ((p.skills?.street ?? 10) * 0.003) - (chk.severity === 'dragnet' ? 0.15 : 0), 0.15, 0.92);
    next.pendingCheckpoint = null;
    if (rng() < odds) {
      if (target) target.playerHeat = clamp(target.playerHeat + 18, 0, 100);
      p.clout += 8;
      return finalizeSectorArrival(
        next,
        chk.fromKey,
        chk.targetKey,
        chk.method,
        chk.fareCost,
        `Dropped gear and blew straight past the ${chk.method === 'charter_boat' ? 'patrol wake' : 'cones'} (+18 sector heat)!`,
        true,
        rng,
        npcFactory
      );
    }
    // Failed escape: crash/damaged & turned back with heat/HP loss
    const policeOn = next.settings?.enabledPlugins?.police ?? true;
    const dmg = 16 + Math.floor(rng() * 14);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.heat = clamp(p.heat + 22, 0, 100);
    p.stress = clamp(p.stress + 18, 0, 100);
    if (policeOn && (chk.wantedFugitive || chk.hasHotWeapon)) {
      p.wantedFugitive = true;
      next.prison = createPrisonState(5, rng, p.gender);
      p.prisonMonths = next.prison.monthsLeft;
      recordPlayerCrime(p, 'assault');
      next.feed.unshift({
        id: uid('chk_run_arr'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'law',
        sectorKey: chk.fromKey,
        location: chk.location,
        title: `Boxed In at ${target?.name ?? 'Border'} Checkpoint`,
        body: `Failed escape attempt outside ${target?.name ?? 'the next sector'} (-${dmg} HP). Booked into County for 5 months.`,
        deltas: [{ label: '5m County', tone: 'heat' }, { label: `-${dmg} HP`, tone: 'neg' }],
      });
      next.feed = next.feed.slice(0, 120);
      return {
        ok: true,
        msg: 'Boxed in after a failed checkpoint run — booked into County (5m)!',
        state: next,
        checkpointTriggered: true,
      };
    }
    const fine = Math.min(p.cash, 120);
    p.cash -= fine;
    next.player.cargoManifest = {};
    return {
      ok: true,
      msg: `Clipped a barrier trying to run (-${dmg} HP, -$${fine}) and forced back to ${region.sectors[chk.fromKey].name}.`,
      state: next,
      checkpointTriggered: true,
    };
  }

  // 'submit' — full trunk/bag search
  next.pendingCheckpoint = null;
  const policeOn = next.settings?.enabledPlugins?.police ?? true;
  const carryHot = chk.hasHotWeapon;
  const bustedFugitive = chk.wantedFugitive || (carryHot && chk.severity !== 'routine');
  if (policeOn && bustedFugitive) {
    next.player.cargoManifest = {};
    recordPlayerCrime(p, carryHot ? 'weapons' : 'robbery');
    const months = carryHot ? 6 : 4;
    next.prison = createPrisonState(months, rng, p.gender);
    p.prisonMonths = next.prison.monthsLeft;
    if (target) target.playerHeat = clamp(target.playerHeat + 14, 0, 100);
    next.feed.unshift({
      id: uid('chk_arr'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      sectorKey: chk.fromKey,
      location: chk.location,
      title: `Arrested at ${target?.name ?? 'Border'} Checkpoint`,
      body: `Search uncovered ${carryHot ? 'a hot firearm' : 'an active warrant'} before you could enter ${target?.name ?? 'the next sector'}. Sentenced to ${months} months in County.`,
      deltas: [{ label: `${months}m County`, tone: 'heat' }],
    });
    next.feed = next.feed.slice(0, 120);
    return {
      ok: true,
      msg: `Search uncovered ${carryHot ? 'a hot firearm' : 'an active warrant'} — hauled into County (${months}m)!`,
      state: next,
      checkpointTriggered: true,
    };
  }
  if (!policeOn && bustedFugitive) {
    const fine = Math.min(p.cash, 140 + getPlayerCargoUsed(next) * 14);
    p.cash -= fine;
    next.player.cargoManifest = {};
    p.heat = clamp(p.heat + 12, 0, 100);
    if (target) target.playerHeat = clamp(target.playerHeat + 12, 0, 100);
    return finalizeSectorArrival(
      next,
      chk.fromKey,
      chk.targetKey,
      chk.method,
      chk.fareCost + fine,
      `Security sweep seized contraband and fined -$${fine} (County/Police module paused).`,
      true,
      rng,
      npcFactory
    );
  }

  if (chk.hasContraband) {
    const fine = Math.min(p.cash, 65 + getPlayerCargoUsed(next) * 12);
    p.cash -= fine;
    next.player.cargoManifest = {};
    if (target) target.playerHeat = clamp(target.playerHeat + 10, 0, 100);
    return finalizeSectorArrival(
      next,
      chk.fromKey,
      chk.targetKey,
      chk.method,
      chk.fareCost + fine,
      `Submitted to search: contraband seized and fined -$${fine}.`,
      true,
      rng,
      npcFactory
    );
  }

  // Clean search! Passed with zero fine
  return finalizeSectorArrival(
    next,
    chk.fromKey,
    chk.targetKey,
    chk.method,
    chk.fareCost,
    'Papers and trunk checked clean — let right through.',
    false,
    rng,
    npcFactory
  );
}

/* ============================================================================
   SEA ACTIONS
   ============================================================================ */

export function getCoastalLandSectors(region: RegionState, excludeActive = true): RegionSector[] {
  return REGION_SLOTS.map((s) => region.sectors[s.key]).filter((sec) => {
    if (isWaterKind(sec.kind)) return false;
    if (excludeActive && sec.key === region.activeSectorKey) return false;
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
  rng: () => number = Math.random,
  createNpcFn?: SectorNpcFactory
): TravelResult {
  if (!isRegionActive(state)) {
    return { ok: false, msg: 'Neighboring regions are turned off.', state };
  }
  if (state.prison && state.prison.monthsLeft > 0) {
    return { ok: false, msg: 'Cannot launch sea runs while locked up.', state };
  }
  if (state.pendingCheckpoint) {
    return { ok: false, msg: 'Resolve your current border checkpoint first.', state };
  }
  const region = ensureRegionState(state);
  const water = region.sectors[waterKey];
  if (!water || !isWaterKind(water.kind)) {
    return { ok: false, msg: 'Select an ocean or lake sector.', state };
  }
  if (!isAdjacentKeys(getActiveSectorKey(state), waterKey)) {
    return { ok: false, msg: 'Move to a coastal city bordering that water first.', state };
  }

  if (action === 'charter_around') {
    const destKey = targetCoastalKey;
    if (!destKey) {
      return { ok: false, msg: 'Pick a coastal destination.', state };
    }
    return travelToNeighborSector(state, destKey, 'charter_boat', rng, { createNpcFn });
  }

  if (action === 'lay_low' && !canUseTurnAction(state, 'sea:lay_low', 1)) {
    return { ok: false, msg: 'Already laid low offshore this month.', state };
  }
  if (action === 'dump_hot_evidence' && !canUseTurnAction(state, 'sea:dump_evidence', 1)) {
    return { ok: false, msg: 'Already ran an offshore dump this month.', state };
  }

  const next = cloneGameState(state);
  const ownedBoat = getActiveBoat(next);
  const activeKey = getActiveSectorKey(next);

  if (action === 'lay_low') {
    const cost = ownedBoat ? 12 : 40;
    if (next.player.cash < cost) {
      return { ok: false, msg: `Need $${cost} for boat fuel.`, state };
    }
    next.player.cash -= cost;
    next.player.heat = clamp(next.player.heat - 14, 0, 100);
    next.player.stress = clamp(next.player.stress - 16, 0, 100);
    next.player.food = clamp(next.player.food - 4, 0, 100);
    recordTurnAction(next, 'sea:lay_low');
    if (next.region?.sectors[activeKey]) {
      next.region.sectors[activeKey].playerHeat = next.player.heat;
    }
    next.feed.unshift({
      id: uid('sea'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      sectorKey: activeKey,
      location: water.name,
      title: `Laid low on ${water.name}`,
      body: ownedBoat
        ? `Anchored your ${ownedBoat.name} past the breakwater for a quiet afternoon (-14 Heat).`
        : 'Cut the motor past the breakwater for a quiet afternoon. Word cooled down onshore.',
      deltas: [
        { label: `-$${cost}`, tone: 'neg' },
        { label: '-14 Heat', tone: 'pos' },
        { label: '-16 Stress', tone: 'pos' },
      ],
    });
    return { ok: true, msg: `Laid low on ${water.name} (-14 Heat, -16 Stress).`, state: next };
  }

  const cost = ownedBoat ? 18 : 55;
  if (next.player.cash < cost) {
    return { ok: false, msg: `Need $${cost} for offshore run.`, state };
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
  recordTurnAction(next, 'sea:dump_evidence');
  if (next.player.recentCrimes) {
    const nextCrimes = { ...next.player.recentCrimes };
    const firstKey = Object.keys(nextCrimes)[0] as keyof typeof nextCrimes | undefined;
    if (firstKey && (nextCrimes[firstKey] ?? 0) > 0) {
      nextCrimes[firstKey] = Math.max(0, (nextCrimes[firstKey] ?? 1) - 1);
      if (nextCrimes[firstKey] === 0) delete nextCrimes[firstKey];
    }
    next.player.recentCrimes = nextCrimes;
  }
  if (next.region?.sectors[activeKey]) {
    next.region.sectors[activeKey].playerHeat = next.player.heat;
  }
  next.feed.unshift({
    id: uid('sea_ev'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    sectorKey: activeKey,
    location: water.name,
    title: 'Dumped hot evidence offshore',
    body: `${detail} Sinks deep past the buoys.`,
    deltas: [
      { label: `-$${cost}`, tone: 'neg' },
      { label: '-18 Heat', tone: 'pos' },
    ],
  });
  return { ok: true, msg: `${detail} (-18 Heat).`, state: next };
}

/* ============================================================================
   NPC PERSISTENT LOCATION & MOBILITY (TRIPS & PERMANENT MOVES)
   ============================================================================ */

export function moveNpcToSector(
  prev: GameState,
  npcId: string,
  targetSectorKey: RegionSectorKey,
  options?: { permanent?: boolean; visitMonths?: number; reason?: string }
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Enable Neighboring Region plugin first.' };
  const region = ensureRegionState(prev);
  const targetSec = region.sectors[targetSectorKey];
  if (!targetSec || isWaterKind(targetSec.kind)) {
    return { state: prev, ok: false, msg: 'Pick a land city or town destination.' };
  }
  const npc = prev.npcs.find((n) => n.id === npcId && n.alive && !n.inPrison);
  if (!npc) return { state: prev, ok: false, msg: 'Contact unavailable for travel.' };

  const curKey = getNpcSectorKey(npc);
  if (curKey === targetSectorKey && !options?.permanent) {
    return { state: prev, ok: false, msg: `${npc.name} is already in ${targetSec.name}.` };
  }

  const next = cloneGameState(prev);
  const nNpc = next.npcs.find((n) => n.id === npcId)!;
  const permanent = options?.permanent ?? false;
  const originKey = nNpc.homeSectorKey ?? curKey;

  nNpc.sectorKey = targetSectorKey;
  if (permanent) {
    nNpc.homeSectorKey = targetSectorKey;
    nNpc.travelState = null;
  } else {
    const months = clamp(options?.visitMonths ?? 2, 1, 4);
    nNpc.homeSectorKey = originKey;
    nNpc.travelState = {
      kind: 'visiting',
      returnTurn: next.turn + months,
      originSectorKey: originKey,
    };
  }

  const note = options?.reason
    ? options.reason
    : permanent
      ? `Moved permanently to ${targetSec.name}.`
      : `Visiting ${targetSec.name} (${nNpc.travelState?.returnTurn ? nNpc.travelState.returnTurn - next.turn : 2}m trip).`;

  nNpc.history.unshift({
    turn: next.turn,
    date: `${next.month}/${next.timeline_year}`,
    note,
  });
  nNpc.history = nNpc.history.slice(0, 10);

  next.feed.unshift({
    id: uid('npc_mv'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    sectorKey: targetSectorKey,
    location: targetSec.name,
    title: permanent ? `${nNpc.name} Relocated to ${targetSec.name}` : `${nNpc.name} Visiting ${targetSec.name}`,
    body: note,
    speakerId: nNpc.id,
    speakerName: nNpc.name,
    deltas: [{ label: permanent ? `moved → ${targetSec.name}` : `trip → ${targetSec.name}`, tone: 'blue' }],
  });
  next.feed = next.feed.slice(0, 120);

  return { state: next, ok: true, msg: `${nNpc.name} ${permanent ? 'moved' : 'headed'} to ${targetSec.name}.` };
}

/* ============================================================================
   MONTHLY REGION DRIFT, NPC TRIPS/MOVES, GANG EXPANSION & WIRE BULLETINS
   ============================================================================ */

export function tickRegionMonthly(
  state: GameState,
  rng: () => number,
  addFeed?: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  const region = ensureRegionState(state);
  const activeKey = region.activeSectorKey;
  let headlinePosted = false;

  // 1) Sector economy, heat, crisis drift & regional smuggling tips
  for (const slot of REGION_SLOTS) {
    const sec = region.sectors[slot.key];
    if (slot.key === activeKey || isWaterKind(sec.kind)) continue;

    sec.economy = clamp(sec.economy + Math.round((rng() - 0.48) * 6), 18, 95);
    const heatNorm = sec.kind === 'city' ? 42 : 20;
    const pull = heatNorm > sec.heatLevel ? 1 : -1;
    sec.heatLevel = clamp(sec.heatLevel + pull * (rng() < 0.55 ? 2 : 0) + Math.round((rng() - 0.5) * 6), 5, 92);
    sec.playerHeat = clamp(sec.playerHeat - (sec.kind === 'town' ? 14 : 6), 0, 100);

    if (sec.heatLevel >= 68 && rng() < 0.28) {
      sec.policeSweepActive = true;
      sec.crisisHint = 'crackdown';
    } else if (sec.heatLevel < 52 && rng() < 0.35) {
      sec.policeSweepActive = false;
      sec.crisisHint = null;
    }

    if (!sec.crisisHint && sec.kind === 'city' && rng() < 0.06) {
      const kinds: CityCrisisKind[] = ['blackout', 'crackdown', 'riot'];
      sec.crisisHint = kinds[Math.floor(rng() * kinds.length)];
    } else if (sec.crisisHint && !sec.policeSweepActive && rng() < 0.35) {
      sec.crisisHint = null;
    }

    // Off-screen gang push/retreat on already-visited sector snapshots
    if (sec.snapshot?.localGangs && sec.snapshot.localGangs.length > 0) {
      for (const lg of sec.snapshot.localGangs) {
        const drift = Math.round((rng() - 0.46) * 6);
        lg.strength = clamp(lg.strength + drift, 18, 95);
        lg.treasury = Math.max(0, lg.treasury + Math.round((lg.strength - 35) * 4));
      }
      sec.snapshot.gangSummaries = sec.snapshot.localGangs.map((g) => ({
        id: g.id,
        name: g.name,
        tag: g.tag,
        color: g.color,
        strength: g.strength,
        treasury: g.treasury,
        turfCount: sec.snapshot?.tilePatches.filter((t) => t.gangId === g.id).length ?? 0,
        isSatellite: g.isSatellite,
        originSectorKey: g.originSectorKey,
        parentRegionalGangId: g.parentRegionalGangId ?? null,
        regionalPosture: g.regionalPosture,
      }));
    }

    // Expire old border raid alerts
    if (sec.borderRaid && state.turn >= sec.borderRaid.expiresTurn) {
      sec.borderRaid = null;
    }

    if (!headlinePosted && (sec.policeSweepActive || sec.crisisHint) && rng() < 0.16) {
      headlinePosted = true;
      if (addFeed) {
        addFeed({
          category: 'news',
          sectorKey: sec.key,
          location: sec.name,
          title: `Regional wire: ${sec.crisisHint ? sec.crisisHint : 'sweeps'} in ${sec.name}`,
          body: `Checkpoints along the ${sec.kind === 'city' ? 'highway' : 'county road'} tightened while supply quotes jumped.`,
          deltas: [{ label: `Heat ${sec.heatLevel}`, tone: 'blue' }],
        });
      }
      state.newsWire.unshift({
        id: uid('nw_reg'),
        turn: state.turn,
        month: state.month,
        year: state.timeline_year,
        scope: 'regional',
        sectorKey: sec.key,
        headline: `${sec.name} ${sec.policeSweepActive ? 'Task Force Sweeps' : `${sec.crisisHint?.toUpperCase()} Alert`}`,
        detail: `Smuggling margins surged inside ${sec.name}, though border heat sits at ${sec.heatLevel}.`,
        effectTag: `${sec.name} ${sec.policeSweepActive ? 'Crackdown' : 'Demand Spike'}`,
      });
      state.newsWire = state.newsWire.slice(0, 18);
    }
  }

  // 2) Cross-border gang expansion: strong active-city gangs occasionally establish a satellite set in a visited city
  const strongHome = state.gangs
    .filter((g) => g.isActive && !g.isSatellite && g.strength >= 74)
    .sort((a, b) => b.strength - a.strength)[0];
  if (strongHome && rng() < 0.1) {
    const dest = REGION_SLOTS.map((sl) => region.sectors[sl.key]).find(
      (sec) => sec.key !== activeKey && sec.kind === 'city' && sec.snapshot?.localGangs && !sec.snapshot.localGangs.some((lg) => lg.parentRegionalGangId === strongHome.id)
    );
    if (dest && dest.snapshot?.localGangs) {
      const satId = `sat_${dest.key}_${strongHome.id}`;
      dest.snapshot.localGangs.push({
        ...strongHome,
        id: satId,
        name: `${dest.name.split(' ')[0]} ${strongHome.name}`,
        tag: `${strongHome.tag.slice(0, 3)}${dest.key.slice(0, 1)}`,
        strength: clamp(Math.round(strongHome.strength * 0.65), 35, 72),
        leaderName: '',
        leaders: [],
        fallenLeaders: [],
        leaderVacancyUntilTurn: 0,
        leaderDeaths: 0,
        shotCallerTurnsDown: 0,
        grudge: 'none',
        relation: 0,
        cavalryActive: false,
        weaponStash: [],
        isSatellite: true,
        originSectorKey: activeKey,
        parentRegionalGangId: strongHome.id,
        regionalPosture: 'allied',
        treaties: {},
        relations: {},
      });
      syncSnapshotSummaries(dest);
      if (addFeed) {
        addFeed({
          category: 'gang',
          sectorKey: dest.key,
          location: dest.name,
          title: `${strongHome.tag} Set Spotted in ${dest.name}`,
          body: `${strongHome.name} opened a satellite block across the line in ${dest.name}.`,
          deltas: [{ label: `${strongHome.tag} expansion`, tone: 'purple' }],
        });
      }
    }
  }

  // 2b) Parent-satellite alliance reinforcement (keeps linked sets connected across county lines)
  for (const slot of REGION_SLOTS) {
    const sec = region.sectors[slot.key];
    if (slot.key === activeKey || !sec.snapshot?.localGangs) continue;
    for (const lg of sec.snapshot.localGangs) {
      if (!lg.isSatellite || !lg.parentRegionalGangId) continue;
      if (lg.regionalPosture === 'hostile') continue;
      const parent = state.gangs.find((g) => g.id === lg.parentRegionalGangId && g.isActive);
      if (!parent) continue;
      if (lg.strength < 48 && parent.strength >= 52 && (parent.treasury ?? 0) >= 180 && rng() < 0.25) {
        lg.strength = clamp(lg.strength + 6, 18, 95);
        lg.treasury = (lg.treasury ?? 0) + 120;
        lg.regionalPosture = 'allied';
        parent.treasury = Math.max(0, (parent.treasury ?? 0) - 120);
        syncSnapshotSummaries(sec);
        if (addFeed) {
          addFeed({
            category: 'gang',
            sectorKey: sec.key,
            location: sec.name,
            title: `${parent.tag} Backed Sister Set in ${sec.name}`,
            body: `${parent.name} wired runners and $120 across the border to stabilize ${lg.name}.`,
            deltas: [{ label: `${lg.tag} +6 str`, tone: 'pos' }],
          });
        }
      }
    }
  }

  // 2c) Autonomous cross-sector border raids between adjacent land sectors
  const activeSec = region.sectors[activeKey];
  if (activeSec && !isWaterKind(activeSec.kind) && rng() < 0.14) {
    const adjCities = REGION_SLOTS.map((sl) => region.sectors[sl.key]).filter(
      (sec) =>
        sec.key !== activeKey &&
        !isWaterKind(sec.kind) &&
        isAdjacentKeys(activeKey, sec.key) &&
        sec.snapshot?.localGangs &&
        sec.snapshot.localGangs.length > 0 &&
        !sec.borderRaid
    );
    const targetSec = adjCities[Math.floor(rng() * adjCities.length)];
    const aggressor = state.gangs
      .filter((g) => g.isActive && g.strength >= 58)
      .sort((a, b) => b.strength - a.strength)[0];
    if (targetSec && targetSec.snapshot?.localGangs && aggressor) {
      const rival = targetSec.snapshot.localGangs.find(
        (lg) =>
          lg.isActive &&
          lg.parentRegionalGangId !== aggressor.id &&
          lg.regionalPosture !== 'allied'
      );
      if (rival) {
        const hitAmt = 5 + Math.floor(rng() * 5);
        rival.strength = clamp(rival.strength - hitAmt, 16, 95);
        rival.treasury = Math.max(0, (rival.treasury ?? 0) - 140);
        rival.regionalPosture = 'hostile';
        targetSec.heatLevel = clamp(targetSec.heatLevel + 5, 5, 95);
        targetSec.borderRaid = {
          fromKey: activeKey,
          aggressorTag: aggressor.tag,
          targetTag: rival.tag,
          turn: state.turn,
          expiresTurn: state.turn + 2,
          summary: `${aggressor.tag} raided ${rival.tag} across the ${activeSec.name} line.`,
        };
        syncSnapshotSummaries(targetSec);
        if (addFeed) {
          addFeed({
            category: 'conflict',
            sectorKey: targetSec.key,
            location: targetSec.name,
            title: `Border Raid: ${aggressor.tag} → ${targetSec.name}`,
            body: `${aggressor.name} slipped across the line and hit ${rival.name} (${rival.tag} -${hitAmt} str).`,
            deltas: [{ label: 'border raid', tone: 'heat' }],
          });
        }
      }
    }
  }

  // 3) NPC temporary trip returns & autonomous regional mobility (including directed war/sweep flight)
  const landSectors = REGION_SLOTS.map((sl) => region.sectors[sl.key]).filter((s) => !isWaterKind(s.kind));
  const hasActiveWar = state.gangs.some((g) => g.isActive && Object.values(g.treaties ?? {}).some((t) => t.status === 'blood'));
  for (const npc of state.npcs) {
    if (!npc.alive || npc.inPrison || npc.age < 16) continue;

    // Return expired visiting or fleeing trips
    if (npc.travelState && state.turn >= npc.travelState.returnTurn) {
      const homeKey = npc.travelState.originSectorKey ?? npc.homeSectorKey ?? 'C';
      const homeSec = region.sectors[homeKey];
      const wasFleeing = npc.travelState.kind === 'fleeing';
      npc.sectorKey = homeKey;
      npc.travelState = null;
      if (homeSec && addFeed && (wasFleeing || npc.bond >= 20 || npc.group === 'crew' || npc.group === 'family')) {
        addFeed({
          category: 'social',
          sectorKey: homeKey,
          location: homeSec.name,
          title: `${npc.name} Returned to ${homeSec.name}`,
          body: wasFleeing
            ? `${npc.name} waited out the heat and slipped back into ${homeSec.name}.`
            : `${npc.name} wrapped up their trip and headed back to ${homeSec.name}.`,
          speakerId: npc.id,
          speakerName: npc.name,
          deltas: [{ label: `back in ${homeSec.name}`, tone: 'blue' }],
        });
      }
      continue;
    }

    // Autonomous temporary trip or directed flight away from heat/blood war
    if (!npc.travelState && npc.age >= 18 && !npc.isChild && landSectors.length > 1) {
      const curKey = getNpcSectorKey(npc);
      const curSec = region.sectors[curKey];
      const underSweep = Boolean(curSec?.policeSweepActive || curSec?.borderRaid);
      const inBloodWar = Boolean(npc.gangId && hasActiveWar);
      const isFleeCandidate = npc.grudge === 'blood' || inBloodWar || underSweep;
      const moveChance = npc.grudge === 'blood' ? 0.065 : underSweep ? 0.032 : inBloodWar ? 0.025 : 0.014;
      if (rng() < moveChance) {
        const choices = landSectors.filter((s) => s.key !== curKey);
        // When fleeing, prefer the lowest-heat safe neighbor
        const dest = isFleeCandidate
          ? [...choices].sort((a, b) => (a.heatLevel + (a.policeSweepActive ? 30 : 0)) - (b.heatLevel + (b.policeSweepActive ? 30 : 0)))[0]
          : choices[Math.floor(rng() * choices.length)];
        if (dest) {
          const isPermanent = npc.grudge === 'blood' ? rng() < 0.6 : rng() < 0.2;
          const fleeReason =
            npc.grudge === 'blood'
              ? 'blood grudge'
              : curSec?.borderRaid
                ? 'border raid'
                : curSec?.policeSweepActive
                  ? 'police sweep'
                  : inBloodWar
                    ? 'gang war'
                    : undefined;
          npc.sectorKey = dest.key;
          if (isPermanent) {
            npc.homeSectorKey = dest.key;
            npc.travelState = null;
          } else {
            const dur = isFleeCandidate ? 2 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 3);
            npc.homeSectorKey = npc.homeSectorKey ?? curKey;
            npc.travelState = {
              kind: isFleeCandidate && fleeReason ? 'fleeing' : 'visiting',
              returnTurn: state.turn + dur,
              originSectorKey: curKey,
              reason: fleeReason,
            };
          }
          const noteText =
            isFleeCandidate && fleeReason
              ? `Fled ${curSec?.name ?? 'town'} to ${dest.name} (${fleeReason}).`
              : isPermanent
                ? `Packed up and moved to ${dest.name}.`
                : `Took a short trip out to ${dest.name}.`;
          npc.history.unshift({
            turn: state.turn,
            date: `${state.month}/${state.timeline_year}`,
            note: noteText,
          });
          npc.history = npc.history.slice(0, 10);
          if (addFeed && (npc.bond >= 20 || npc.group === 'family' || npc.group === 'partner' || npc.group === 'crew' || isFleeCandidate)) {
            addFeed({
              category: isFleeCandidate ? 'conflict' : 'social',
              sectorKey: dest.key,
              location: dest.name,
              title: isFleeCandidate && fleeReason
                ? `${npc.name} Fled to ${dest.name}`
                : isPermanent
                  ? `${npc.name} Relocated to ${dest.name}`
                  : `${npc.name} Visiting ${dest.name}`,
              body: noteText,
              speakerId: npc.id,
              speakerName: npc.name,
              deltas: [{ label: isFleeCandidate ? `fled → ${dest.name}` : dest.name, tone: isFleeCandidate ? 'heat' : 'blue' }],
            });
          }
        }
      }
    }
  }
}

function syncSnapshotSummaries(sec: RegionSector): void {
  if (!sec.snapshot?.localGangs) return;
  sec.snapshot.gangSummaries = sec.snapshot.localGangs.map((g) => ({
    id: g.id,
    name: g.name,
    tag: g.tag,
    color: g.color,
    strength: g.strength,
    treasury: g.treasury,
    turfCount: sec.snapshot?.tilePatches.filter((t) => t.gangId === g.id).length ?? 0,
    isSatellite: g.isSatellite,
    originSectorKey: g.originSectorKey,
    parentRegionalGangId: g.parentRegionalGangId ?? null,
    regionalPosture: g.regionalPosture,
  }));
}

export interface RegionalGangNode {
  sectorKey: RegionSectorKey;
  sectorName: string;
  adjacent: boolean;
  gangId: GangId;
  name: string;
  tag: string;
  color: string;
  strength: number;
  treasury: number;
  turfCount: number;
  isSatellite: boolean;
  parentRegionalGangId: GangId | null;
  posture: 'allied' | 'strained' | 'hostile' | 'neutral';
  borderRaid: RegionSector['borderRaid'];
}

export function getRegionalGangLinks(state: GameState): RegionalGangNode[] {
  if (!isRegionActive(state)) return [];
  const region = ensureRegionState(state);
  const activeKey = region.activeSectorKey;
  const playerGangId = state.player.gangId;
  const out: RegionalGangNode[] = [];
  for (const slot of REGION_SLOTS) {
    if (slot.key === activeKey) continue;
    const sec = region.sectors[slot.key];
    if (!sec || isWaterKind(sec.kind) || !sec.snapshot) continue;
    const adj = isAdjacentKeys(activeKey, sec.key);
    for (const gs of sec.snapshot.gangSummaries) {
      const posture =
        gs.regionalPosture ??
        (playerGangId && gs.parentRegionalGangId === playerGangId ? 'allied' : 'neutral');
      out.push({
        sectorKey: sec.key,
        sectorName: sec.name,
        adjacent: adj,
        gangId: gs.id,
        name: gs.name,
        tag: gs.tag,
        color: gs.color,
        strength: gs.strength,
        treasury: gs.treasury ?? 0,
        turfCount: gs.turfCount,
        isSatellite: Boolean(gs.isSatellite),
        parentRegionalGangId: gs.parentRegionalGangId ?? null,
        posture,
        borderRaid: sec.borderRaid ?? null,
      });
    }
  }
  return out;
}

export function reinforceSatelliteGang(
  prev: GameState,
  targetSectorKey: RegionSectorKey,
  targetGangId: GangId
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Neighboring regions are turned off.' };
  if (prev.prison && prev.prison.monthsLeft > 0) return { state: prev, ok: false, msg: 'Cannot run border logistics from county.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  const playerGang = prev.gangs.find((g) => g.id === prev.player.gangId && g.isActive);
  if (!playerGang) return { state: prev, ok: false, msg: 'Join or found a crew first.' };
  const cost = 150;
  if (prev.player.cash < cost) return { state: prev, ok: false, msg: `Need $${cost} cash to reinforce across the border.` };
  if (playerGang.lastReinforceTurn !== undefined && prev.turn - playerGang.lastReinforceTurn < 2) {
    return { state: prev, ok: false, msg: 'Border runners are already en route (2m cooldown).' };
  }

  const next = cloneGameState(prev);
  const region = ensureRegionState(next);
  const sec = region.sectors[targetSectorKey];
  const lg = sec?.snapshot?.localGangs?.find((g) => g.id === targetGangId);
  if (!sec || !lg) return { state: prev, ok: false, msg: 'Sister set not found in that sector.' };
  if (lg.parentRegionalGangId !== playerGang.id && lg.regionalPosture !== 'allied') {
    return { state: prev, ok: false, msg: `${lg.name} isn't allied — broker a pact first.` };
  }

  const nGang = next.gangs.find((g) => g.id === playerGang.id)!;
  next.player.cash -= cost;
  nGang.lastReinforceTurn = next.turn;
  lg.strength = clamp(lg.strength + 8, 18, 95);
  lg.treasury = (lg.treasury ?? 0) + cost;
  lg.regionalPosture = 'allied';
  lg.parentRegionalGangId = lg.parentRegionalGangId ?? nGang.id;
  if (sec.borderRaid && sec.borderRaid.targetTag === lg.tag) {
    sec.borderRaid = null;
  }
  syncSnapshotSummaries(sec);

  next.feed.unshift({
    id: uid('reg_reinf'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    sectorKey: targetSectorKey,
    location: sec.name,
    title: `Reinforced ${lg.tag} in ${sec.name}`,
    body: `Wired $${cost} and crew backing from ${nGang.name} to strengthen ${lg.name}.`,
    deltas: [
      { label: `-$${cost}`, tone: 'neg' },
      { label: `${lg.tag} +8 str`, tone: 'pos' },
    ],
  });
  next.feed = next.feed.slice(0, 120);
  return { state: next, ok: true, msg: `Reinforced ${lg.name} (+8 strength).` };
}

export function brokerRegionalPact(
  prev: GameState,
  targetSectorKey: RegionSectorKey,
  targetGangId: GangId
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Neighboring regions are turned off.' };
  if (prev.prison && prev.prison.monthsLeft > 0) return { state: prev, ok: false, msg: 'Cannot negotiate pacts from county.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  const playerGang = prev.gangs.find((g) => g.id === prev.player.gangId && g.isActive);
  if (!playerGang) return { state: prev, ok: false, msg: 'Join or found a crew first.' };
  const pactKey = `region:pact:${targetSectorKey}:${targetGangId}`;
  if (!canUseTurnAction(prev, pactKey, 1)) {
    return { state: prev, ok: false, msg: 'Already sent pact envoys to this crew this month.' };
  }
  const cost = 120;
  if (prev.player.cash < cost) return { state: prev, ok: false, msg: `Need $${cost} cash for pact tribute.` };

  const next = cloneGameState(prev);
  const region = ensureRegionState(next);
  const sec = region.sectors[targetSectorKey];
  const lg = sec?.snapshot?.localGangs?.find((g) => g.id === targetGangId);
  if (!sec || !lg) return { state: prev, ok: false, msg: 'Crew not scouted in that sector.' };
  if (lg.regionalPosture === 'allied' || lg.parentRegionalGangId === playerGang.id) {
    return { state: prev, ok: false, msg: `${lg.name} is already allied with your crew.` };
  }

  recordTurnAction(next, pactKey);
  const lawSkill = next.player.skills?.law ?? 0;
  const streetSkill = next.player.skills?.street ?? 0;
  const chance = clamp(0.46 + lawSkill * 0.004 + streetSkill * 0.003 + (playerGang.strength - lg.strength) * 0.005, 0.22, 0.9);
  const roll = (Math.sin(next.turn * 17.3 + sec.seed) + 1) * 0.5;
  next.player.cash -= cost;
  const accepted = roll <= chance;

  if (accepted) {
    lg.regionalPosture = 'allied';
    if (sec.borderRaid && (sec.borderRaid.aggressorTag === playerGang.tag || sec.borderRaid.targetTag === lg.tag)) {
      sec.borderRaid = null;
    }
    syncSnapshotSummaries(sec);
    next.feed.unshift({
      id: uid('reg_pact'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      sectorKey: targetSectorKey,
      location: sec.name,
      title: `Border Pact Signed: ${playerGang.tag} & ${lg.tag}`,
      body: `Quiet truce sealed across the ${sec.name} line for $${cost} tribute.`,
      deltas: [{ label: 'allied', tone: 'pos' }],
    });
    next.feed = next.feed.slice(0, 120);
    return { state: next, ok: true, msg: `Sealed cross-sector pact with ${lg.name}.` };
  }

  lg.regionalPosture = 'strained';
  syncSnapshotSummaries(sec);
  next.feed.unshift({
    id: uid('reg_pact_rej'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    sectorKey: targetSectorKey,
    location: sec.name,
    title: `Border Pact Rejected by ${lg.tag}`,
    body: `${lg.name} pocketed the $${cost} envoy tribute and kept the line tense.`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: 'strained', tone: 'heat' }],
  });
  next.feed = next.feed.slice(0, 120);
  return { state: next, ok: false, msg: `${lg.name} rejected the pact (posture strained).` };
}

export function launchRegionalBorderRaid(
  prev: GameState,
  targetSectorKey: RegionSectorKey,
  targetGangId: GangId
): { state: GameState; ok: boolean; msg: string } {
  if (!isRegionActive(prev)) return { state: prev, ok: false, msg: 'Neighboring regions are turned off.' };
  if (prev.prison && prev.prison.monthsLeft > 0) return { state: prev, ok: false, msg: 'Cannot call border raids from county.' };
  if (prev.pendingCheckpoint) return { state: prev, ok: false, msg: 'Resolve your current border checkpoint first.' };
  const regionPrev = ensureRegionState(prev);
  if (!isAdjacentKeys(regionPrev.activeSectorKey, targetSectorKey)) {
    return { state: prev, ok: false, msg: 'Can only raid directly adjacent sectors.' };
  }
  const playerGang = prev.gangs.find((g) => g.id === prev.player.gangId && g.isActive);
  if (!playerGang) return { state: prev, ok: false, msg: 'Join or found a crew first.' };
  if (playerGang.strength < 35) return { state: prev, ok: false, msg: 'Crew needs at least 35 strength to raid across borders.' };
  if (playerGang.lastBorderRaidTurn !== undefined && prev.turn - playerGang.lastBorderRaidTurn < 3) {
    return { state: prev, ok: false, msg: 'Border raid crew cooling down (3m cooldown).' };
  }

  const next = cloneGameState(prev);
  const region = ensureRegionState(next);
  const sec = region.sectors[targetSectorKey];
  const lg = sec?.snapshot?.localGangs?.find((g) => g.id === targetGangId);
  if (!sec || !lg) return { state: prev, ok: false, msg: 'Target crew not found in that sector.' };
  if (lg.parentRegionalGangId === playerGang.id || lg.regionalPosture === 'allied') {
    return { state: prev, ok: false, msg: 'Cannot raid your own sister set or allied crew.' };
  }

  const nGang = next.gangs.find((g) => g.id === playerGang.id)!;
  nGang.lastBorderRaidTurn = next.turn;
  const winOdds = clamp(0.48 + (nGang.strength - lg.strength) * 0.008 + ((next.player.skills?.street ?? 0) * 0.002), 0.22, 0.88);
  const raidRoll = (Math.sin(next.turn * 23.7 + sec.seed + lg.strength) + 1) * 0.5;
  const succeeded = raidRoll <= winOdds;

  next.player.heat = clamp(next.player.heat + 6, 0, 100);
  sec.heatLevel = clamp(sec.heatLevel + 6, 5, 95);
  lg.regionalPosture = 'hostile';
  sec.borderRaid = {
    fromKey: region.activeSectorKey,
    aggressorTag: nGang.tag,
    targetTag: lg.tag,
    turn: next.turn,
    expiresTurn: next.turn + 2,
    summary: succeeded
      ? `${nGang.tag} struck ${lg.tag} inside ${sec.name}.`
      : `${lg.tag} pushed back a ${nGang.tag} border raid in ${sec.name}.`,
  };

  if (!succeeded) {
    nGang.strength = clamp(nGang.strength - 5, 10, 100);
    lg.strength = clamp(lg.strength + 3, 14, 95);
    syncSnapshotSummaries(sec);
    next.feed.unshift({
      id: uid('reg_raid_fail'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      sectorKey: targetSectorKey,
      location: sec.name,
      title: `Border Raid Repelled by ${lg.tag}`,
      body: `${lg.name} caught ${nGang.name} at the ${sec.name} line (-5 str, +6 heat).`,
      deltas: [
        { label: `${nGang.tag} -5 str`, tone: 'neg' },
        { label: '+6 heat', tone: 'heat' },
      ],
    });
    next.feed = next.feed.slice(0, 120);
    return { state: next, ok: false, msg: `Border raid repelled by ${lg.name} (-5 crew strength).` };
  }

  const loot = 180;
  lg.strength = clamp(lg.strength - 10, 14, 95);
  lg.treasury = Math.max(0, (lg.treasury ?? 0) - 220);
  nGang.strength = clamp(nGang.strength + 4, 10, 100);
  nGang.treasury = (nGang.treasury ?? 0) + loot;
  syncSnapshotSummaries(sec);

  // Directed flight: a rival contact in targetSec may flee to a safer land neighbor
  const landSafe = REGION_SLOTS.map((sl) => region.sectors[sl.key])
    .filter((s) => !isWaterKind(s.kind) && s.key !== targetSectorKey)
    .sort((a, b) => a.heatLevel - b.heatLevel)[0];
  const shakenNpc = next.npcs.find(
    (n) => n.alive && !n.inPrison && !n.isChild && getNpcSectorKey(n) === targetSectorKey && n.gangId === lg.id
  );
  if (shakenNpc && landSafe) {
    shakenNpc.sectorKey = landSafe.key;
    shakenNpc.homeSectorKey = shakenNpc.homeSectorKey ?? targetSectorKey;
    shakenNpc.travelState = {
      kind: 'fleeing',
      returnTurn: next.turn + 3,
      originSectorKey: targetSectorKey,
      reason: `${nGang.tag} border raid`,
    };
    shakenNpc.history.unshift({
      turn: next.turn,
      date: `${next.month}/${next.timeline_year}`,
      note: `Fled ${sec.name} to ${landSafe.name} after ${nGang.tag} raid.`,
    });
    shakenNpc.history = shakenNpc.history.slice(0, 10);
  }

  next.feed.unshift({
    id: uid('reg_raid'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'conflict',
    sectorKey: targetSectorKey,
    location: sec.name,
    title: `Border Raid Hit ${lg.tag} in ${sec.name}`,
    body: `${nGang.name} hit ${lg.name} (-10 str, +$${loot} crew stash).${shakenNpc && landSafe ? ` ${shakenNpc.name} fled to ${landSafe.name}.` : ''}`,
    deltas: [
      { label: `+$${loot} crew`, tone: 'pos' },
      { label: '+6 heat', tone: 'heat' },
    ],
  });
  next.feed = next.feed.slice(0, 120);
  return { state: next, ok: true, msg: `Raided ${lg.name} in ${sec.name} (+$${loot} crew stash).` };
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

/**
 * Safely consolidates player state and regional NPCs back into the main city ('C')
 * when the Neighborhood Region plugin is toggled off.
 */
export function consolidateRegionOnDisable(
  state: GameState,
  npcFactory?: SectorNpcFactory
): GameState {
  const next = state;
  next.pendingCheckpoint = null;

  const region = next.region;
  if (!region) {
    // Still normalize stray NPC sector tags so nothing stays hidden or mismatched
    for (const npc of next.npcs) {
      npc.sectorKey = 'C';
      npc.homeSectorKey = 'C';
    }
    return next;
  }

  const activeKey = region.activeSectorKey ?? 'C';
  if (activeKey !== 'C' && region.sectors.C) {
    // Unconditionally restore main city 'C' via finalizeSectorArrival so disabling works even if
    // the player has no car, $0 cash, is in County prison, or is separated by open water.
    const savedPrison = next.prison ? { ...next.prison } : null;
    const savedPrisonMonths = next.player.prisonMonths;
    const res = finalizeSectorArrival(
      next,
      activeKey,
      'C',
      'walk',
      0,
      'Returned to home city (region paused).',
      false,
      () => 0.5,
      npcFactory
    );
    const base = res.state;
    base.pendingCheckpoint = null;
    base.pendingAmbush = null;
    base.pendingEncounter = null;
    if (savedPrison) {
      base.prison = savedPrison;
      base.player.prisonMonths = savedPrisonMonths;
    }
    if (base.region) {
      base.region.activeSectorKey = 'C';
    }
    const validTileIds = new Set(base.tiles.map((t) => t.id));
    const fallbackTileId =
      base.tiles.find((t) => t.isHome)?.id ??
      base.tiles.find((t) => !t.isRoad && !t.isWater)?.id ??
      base.player.homeTileId;
    for (const npc of base.npcs) {
      npc.sectorKey = 'C';
      npc.homeSectorKey = 'C';
      npc.travelState = undefined;
      if (!validTileIds.has(npc.tileId)) npc.tileId = fallbackTileId;
    }
    return base;
  }

  const validTileIds = new Set(next.tiles.map((t) => t.id));
  const fallbackTileId =
    next.tiles.find((t) => t.isHome)?.id ??
    next.tiles.find((t) => !t.isRoad && !t.isWater)?.id ??
    next.player.homeTileId;
  for (const npc of next.npcs) {
    if (npc.sectorKey !== 'C' || npc.homeSectorKey !== 'C' || npc.travelState) {
      npc.sectorKey = 'C';
      npc.homeSectorKey = 'C';
      npc.travelState = undefined;
      if (!validTileIds.has(npc.tileId)) npc.tileId = fallbackTileId;
    }
  }
  region.activeSectorKey = 'C';
  return next;
}
