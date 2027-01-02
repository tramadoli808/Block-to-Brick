import { applyBiomeAndSettlementShaping, pickCityBiome } from './biomeGen';
import { GRID_SIZE } from './data';
import { generateRealisticCityName, loadCustomPacks, resolveNamePool } from './customPacks';
import type {
  CityBiome,
  CityRailLine,
  District,
  GameState,
  GangId,
  PoiRecord,
  PoiType,
  RailCorridorShape,
  RailEdge,
  RailStopRef,
  RailWaypoint,
  RoadRecord,
  RoadType,
  Tile,
  ZoneType,
} from './types';

export type GeographyArchetype =
  | 'horizontal_river'
  | 'vertical_river'
  | 'diagonal_river'
  | 'coastal_bay'
  | 'split_confluence'
  | 'central_lake'
  | 'inland_corridor';

export interface GenerateCityOptions {
  biome?: CityBiome;
  settlementKind?: 'city' | 'town';
  forceDry?: boolean;
  preferredGeography?: GeographyArchetype;
  /** true = force rail on, false = force rail off, null/undefined = roll naturally */
  forceRail?: boolean | null;
  /** Optional pre-planned/visited rail corridor to preserve exact shape and waypoints across previews & reloads. */
  pinnedRailLine?: CityRailLine | null;
  /** Optional hint from adjacent sector(s) so rail lines align across the 3x3 seam. */
  edgeRailHint?: {
    axis: 'row' | 'col';
    index: number;
    preferredEdges?: Partial<Record<RailEdge, number>>;
  } | null;
  neighborWaterEdges?: {
    n?: boolean;
    s?: boolean;
    e?: boolean;
    w?: boolean;
  };
  /** Exact per-edge water profile from adjacent land sectors ('0'=land, '1'=river, '2'=lake). */
  edgeWaterProfiles?: {
    n?: string;
    s?: string;
    e?: string;
    w?: string;
  };
}

export interface GeneratedCity {
  gridSize: number;
  cityName: string;
  geographyType: GeographyArchetype;
  geographyLabel: string;
  biome: CityBiome;
  waterName: string;
  railLine?: CityRailLine | null;
  tiles: Tile[];
  districts: District[];
  pois: PoiRecord[];
  roads: RoadRecord[];
  homeTileId: string;
}

const GEOGRAPHY_LABELS: Record<GeographyArchetype, string> = {
  horizontal_river: 'River Divide',
  vertical_river: 'North-South Channel',
  diagonal_river: 'Diagonal Crossing',
  coastal_bay: 'Coastal Harbor',
  split_confluence: 'Twin Fork Confluence',
  central_lake: 'Basin Lagoon',
  inland_corridor: 'Inland Corridor',
};

/* ============================================================================
   DETERMINISTIC PRNG, SEED MIXING & 2D NOISE
   ============================================================================ */

function mixSeed(seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) || 0x9e3779b9;
}

function createSeededRng(seed: number): () => number {
  let s = mixSeed(seed);
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2d(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2d(seed: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smoothstep(x - xi);
  const yf = smoothstep(y - yi);

  const n00 = hash2d(seed, xi, yi);
  const n10 = hash2d(seed, xi + 1, yi);
  const n01 = hash2d(seed, xi, yi + 1);
  const n11 = hash2d(seed, xi + 1, yi + 1);

  return lerp(lerp(n00, n10, xf), lerp(n01, n11, xf), yf);
}

function fbm2d(seed: number, x: number, y: number): number {
  return (
    valueNoise2d(seed, x, y) * 0.6 +
    valueNoise2d(mixSeed(seed + 101), x * 2, y * 2) * 0.28 +
    valueNoise2d(mixSeed(seed + 211), x * 4, y * 4) * 0.12
  );
}

import { clamp, pick } from './utils';

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/* ============================================================================
   PUBLIC SPATIAL, DISTRICT & GANG TURF HELPER API
   ============================================================================ */

function resolveTilesAndSize(
  gridOrState: GameState | Tile[],
  explicitSize?: number
): { tiles: Tile[]; size: number } {
  if (Array.isArray(gridOrState)) {
    const inferred = explicitSize ?? Math.max(1, Math.round(Math.sqrt(gridOrState.length)));
    return { tiles: gridOrState, size: inferred };
  }
  return {
    tiles: gridOrState.tiles,
    size: gridOrState.city.gridSize || Math.max(1, Math.round(Math.sqrt(gridOrState.tiles.length))),
  };
}

export function getTile(
  gridOrState: GameState | Tile[],
  col: number,
  row: number,
  explicitSize?: number
): Tile | null {
  const { tiles, size } = resolveTilesAndSize(gridOrState, explicitSize);
  if (col < 0 || col >= size || row < 0 || row >= size) return null;
  const idx = row * size + col;
  const candidate = tiles[idx];
  if (candidate && candidate.col === col && candidate.row === row) return candidate;
  return tiles.find((t) => t.col === col && t.row === row) ?? null;
}

export function getNeighbors(
  gridOrState: GameState | Tile[],
  col: number,
  row: number,
  includeDiagonals = false
): Tile[] {
  const { tiles, size } = resolveTilesAndSize(gridOrState);
  const dirs = includeDiagonals
    ? [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ]
    : [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
  const out: Tile[] = [];
  for (const [dc, dr] of dirs) {
    const t = getTile(tiles, col + dc, row + dr, size);
    if (t) out.push(t);
  }
  return out;
}

export function getDistrict(state: GameState, districtId: string): District | null {
  return state.districts?.find((d) => d.id === districtId) ?? null;
}

export function getBorderTiles(gridOrState: GameState | Tile[], districtId: string): Tile[] {
  const { tiles } = resolveTilesAndSize(gridOrState);
  const out: Tile[] = [];
  for (const t of tiles) {
    if (t.districtId !== districtId) continue;
    const nbrs = getNeighbors(tiles, t.col, t.row, false);
    const touchesOther = nbrs.length < 4 || nbrs.some((n) => n.districtId !== districtId || n.isWater);
    if (touchesOther) out.push(t);
  }
  return out;
}

/** Returns all tiles currently owned by a gang (turfOwnerId === gangId). */
export function getGangTurfTiles(gridOrState: GameState | Tile[], gangId: GangId): Tile[] {
  const { tiles } = resolveTilesAndSize(gridOrState);
  return tiles.filter((t) => (t.turfOwnerId ?? t.gangId) === gangId);
}

/** Returns turf tiles belonging to gangId that touch another gang, neutral block, road frontier, or water edge. */
export function getGangBorderTiles(gridOrState: GameState | Tile[], gangId: GangId): Tile[] {
  const { tiles } = resolveTilesAndSize(gridOrState);
  return tiles.filter((t) => {
    if ((t.turfOwnerId ?? t.gangId) !== gangId) return false;
    const nbrs = getNeighbors(tiles, t.col, t.row, false);
    return nbrs.some((n) => {
      const nOwner = n.turfOwnerId ?? n.gangId ?? null;
      return !n.isWater && nOwner !== gangId;
    });
  });
}

/** Returns turf tiles sitting within 1–2 steps of a rival crew's territory — natural turf-war flashpoints. */
export function getContestedBorderTiles(gridOrState: GameState | Tile[]): Tile[] {
  const { tiles } = resolveTilesAndSize(gridOrState);
  return tiles.filter((t) => {
    const owner = t.turfOwnerId ?? t.gangId ?? null;
    if (!owner || t.isWater || t.isRoad) return false;
    const near = getNeighbors(tiles, t.col, t.row, true);
    if (near.some((n) => {
      const no = n.turfOwnerId ?? n.gangId ?? null;
      return no !== null && no !== owner;
    })) {
      return true;
    }
    // Also detect across a 1-tile road street divider
    const dirs = [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ];
    return dirs.some(([dc, dr]) => {
      const across = getTile(tiles, t.col + dc, t.row + dr);
      const ao = across?.turfOwnerId ?? across?.gangId ?? null;
      return ao !== null && ao !== owner;
    });
  });
}

/** Returns rival GangIds sharing a direct or across-street border with gangId. */
export function getAdjacentGangs(gridOrState: GameState | Tile[], gangId: GangId): GangId[] {
  const { tiles } = resolveTilesAndSize(gridOrState);
  const rivals = new Set<GangId>();
  const myTiles = getGangTurfTiles(tiles, gangId);
  const offsets = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [2, 0], [-2, 0], [0, 2], [0, -2],
  ];
  for (const t of myTiles) {
    for (const [dc, dr] of offsets) {
      const nbr = getTile(tiles, t.col + dc, t.row + dr);
      const other = nbr?.turfOwnerId ?? nbr?.gangId ?? null;
      if (other && other !== gangId) rivals.add(other);
    }
  }
  return Array.from(rivals);
}

/** Strategic turf value heuristic (0..100) for upcoming dynamic gang war AI & raid targeting. */
export function getTurfValueScore(tile: Tile): number {
  if (tile.isWater || tile.isRoad) return 0;
  let score = tile.footTraffic * 0.35 + tile.rep * 0.55 + Math.round((tile.rent || 0) * 0.25);
  if (tile.poiType === 'stash_house' || tile.poiType === 'warehouse' || tile.poiType === 'dock') score += 32;
  else if (tile.poiType === 'strip_club' || tile.poiType === 'nightclub') score += 30;
  else if (tile.poiType === 'liquor' || tile.poiType === 'bar' || tile.poiType === 'corner' || tile.poiType === 'pawn') score += 24;
  else if (tile.poiType === 'strip_mall' || tile.poiType === 'autoshop' || tile.poiType === 'studio' || tile.poiType === 'factory') score += 28;
  else if (tile.poiType === 'diner' || tile.poiType === 'laundromat' || tile.poiType === 'gas_station') score += 18;
  else if (tile.poiType === 'precinct' || tile.poiType === 'courthouse' || tile.poiType === 'bank' || tile.poiType === 'home') return 0;
  if (tile.zoneType === 'commercial' || tile.zoneType === 'projects') score += 12;
  if (tile.zoneType === 'waterfront' || tile.zoneType === 'industrial') score += 10;
  return clamp(Math.round(score), 5, 100);
}

const NON_RESIDENTIAL_HOME_ASSET_KEYS = new Set<string>([
  'env_dirt_track',
  'env_park_lot',
  'env_park_trees',
  'env_park_pond',
  'env_greenbelt_hill',
  'env_meadow_field',
  'env_desert_sand',
  'env_desert_mesa',
  'env_desert_cactus',
  'env_desert_solar',
  'env_pine_woods',
  'env_rock_outcrop',
  'env_dune_grass',
  'env_beach_boardwalk',
  'env_beach_sand',
  'env_water_tower',
  'env_power_substation',
  'env_pump_house',
  'env_water_river',
  'env_water_lake',
  'env_dock_pier',
]);

const OPEN_TERRAIN_ZONES = new Set<ZoneType>(['park', 'desert', 'woods', 'beach', 'meadow']);

export function isValidResidentialHomeTile(tile: Tile | undefined | null): boolean {
  if (!tile) return false;
  if (!tile.isWalkable || tile.isRoad || tile.isWater || tile.rail || tile.railStopFacing) return false;
  if (NON_RESIDENTIAL_HOME_ASSET_KEYS.has(tile.assetKey)) return false;
  const poi = tile.poiType ?? tile.landmark;
  if (poi === 'strip_club' || poi === 'nightclub' || poi === 'precinct' || poi === 'bank' || poi === 'courthouse' || poi === 'clinic') {
    return false;
  }
  const z = tile.zoneType ?? tile.zone;
  if (OPEN_TERRAIN_ZONES.has(z) && tile.poiType !== 'home' && tile.landmark !== 'home' && tile.owner !== 'player') {
    return false;
  }
  return true;
}

export function getFallbackHomeTileId(state: GameState): string {
  const homePoi = state.pois?.find((p) => p.poiType === 'home');
  if (homePoi) {
    const t = getTile(state, homePoi.col, homePoi.row);
    if (isValidResidentialHomeTile(t)) return homePoi.tileId;
  }
  const homeLandmark = state.tiles.find(
    (t) => (t.landmark === 'home' || t.poiType === 'home') && isValidResidentialHomeTile(t)
  );
  if (homeLandmark) return homeLandmark.id;
  const residential = state.tiles.find(
    (t) => isValidResidentialHomeTile(t) && (t.zoneType === 'projects' || t.zoneType === 'hood')
  );
  return (
    residential?.id ??
    state.tiles.find((t) => isValidResidentialHomeTile(t))?.id ??
    state.tiles.find((t) => t.isWalkable && !t.isRoad && !t.isWater && !t.rail)?.id ??
    state.tiles.find((t) => t.isWalkable && !t.isWater)?.id ??
    '1,1'
  );
}

export function getPoiTile(state: GameState, poiType: PoiType): Tile | undefined {
  const rec = state.pois?.find((p) => p.poiType === poiType);
  if (rec) {
    const found = getTile(state, rec.col, rec.row);
    if (found) return found;
  }
  return state.tiles.find((t) => t.poiType === poiType || t.landmark === poiType);
}

/* ============================================================================
   PROCEDURAL NAMING POOLS
   ============================================================================ */

const WATER_NAMES_RIVER = [
  'Redbank River',
  'Cedar River',
  'Millbrook Creek',
  'St. Clair River',
  'Blackwater River',
  'Westbank Channel',
  'Broadwater Creek',
  'Oak Run',
  'Clearwater River',
  'Mercer River',
];

const WATER_NAMES_BAY = [
  'Harbor Bay',
  'Bayside Sound',
  'Mariner Cove',
  'Cypress Bay',
  'Pelican Basin',
  'Westport Bay',
  'North Harbor',
  'Clearwater Bay',
];

const WATER_NAMES_POND = [
  'Willow Pond',
  'Mirror Lake',
  'Cedar Lake',
  'Silverlake',
  'Meadow Pond',
];

const DISTRICT_PREFIXES: Record<ZoneType, string[]> = {
  downtown: ['Civic', 'Grand', 'Central', 'Metro', 'Harbor', 'Beacon', 'Union', 'Capital', 'Summit', 'Market'],
  commercial: ['4th Ave', 'Mercer', 'Broad St', 'Canal', 'Midtown', 'Arcade', 'Junction', 'Beacon', 'Union', 'Market'],
  projects: ['Oak Ct', 'Bramwell', 'Kensington', 'Hillside', 'Lowline', 'Stonybrook', 'Tanner', 'Grove', 'Lincoln', 'Alder'],
  hood: ['Cedar', 'Parkside', 'Linden', 'Elmhurst', 'Sycamore', 'Walnut', 'Magnolia', 'Hollis', 'Marlow', 'Burnside'],
  suburbs: ['Cedar Ridge', 'Ridgecrest', 'Birchwood', 'Fairview', 'Maple Hill', 'Oakmeadow', 'Westbrook', 'Hawthorne', 'Briarcliff', 'Suncrest'],
  industrial: ['Railside', 'Eastport', 'Bramwell', 'Creekside', 'Railhead', 'Millbrook', 'Cargo', 'Stockyard', 'Dockside', 'Canal'],
  waterfront: ['Harbor', 'Quayside', 'Dockside', 'Marina', 'Pierpoint', 'Seawall', 'Tidewater', 'Breakwater'],
  park: ['Willow', 'Greenbelt', 'Pinecrest', 'Laurel', 'Parkview', 'Fernwood', 'Highland', 'Meadowbrook'],
  desert: ['Red Rock', 'Mojave', 'Silver', 'Sagebrush', 'Alkali', 'Mesa', 'Cinder', 'Ironwood'],
  woods: ['Cedar', 'Pine', 'Hemlock', 'Spruce', 'Blackbark', 'Briar', 'Timberline', 'Wolf Creek'],
  beach: ['Salt Cove', 'Driftwood', 'Sandbar', 'Shellbank', 'Tidewater', 'Breakwater', 'Oyster'],
  meadow: ['Mill', 'Clover', 'Broadleaf', 'Haywire', 'Orchard', 'Foxglove', 'Long Grass'],
  rural: ['County Line', 'Route 9', 'Gravel Spur', 'Outpost', 'Backroad', 'Freight Siding'],
};

const DISTRICT_SUFFIXES: Record<ZoneType, string[]> = {
  downtown: ['Financial Core', 'Glass Exchange', 'Plaza', 'District', 'Skyline', 'Center'],
  commercial: ['Market Strip', 'Corridor', 'Commons', 'Promenade', 'Crossings', 'Row'],
  projects: ['Projects', 'Tiers', 'Homes', 'Commons', 'Terraces', 'Courts'],
  hood: ['Flats', 'Stoops', 'Heights', 'Blocks', 'Ward', 'Corner'],
  suburbs: ['Estates', 'Cul-de-Sacs', 'Oaks', 'Hollow', 'Knolls', 'Acres'],
  industrial: ['Freight & Mills', 'Yards', 'Annex', 'Docks & Rail', 'Foundry', 'Works'],
  waterfront: ['Docks', 'Slip', 'Piers', 'Quay', 'Landing'],
  park: ['Greenbelt', 'Commons', 'Park', 'Preserve', 'Gardens'],
  desert: ['Basin', 'Flats', 'Mesa', 'Wash', 'Dunes'],
  woods: ['Timberland', 'Ridge', 'Woods', 'Hollow', 'Tract'],
  beach: ['Shore', 'Beach', 'Dunes', 'Point', 'Sands'],
  meadow: ['Pasture', 'Meadow', 'Fields', 'Range', 'Hollow'],
  rural: ['Outskirts', 'Strip', 'Crossing', 'Siding', 'Lot'],
};

const APT_LABELS = [
  'Oak Ct Apt 2B',
  'Brickline Apt 3A',
  'Linden Ct Apt 1D',
  'Cinder Walk Apt 4B',
  'Redbrick Apt 2F',
  'Bramwell Apt 3C',
  'Elmhurst Apt 2A',
  'Tanner Block 5B',
];

const ZONE_BUILDING_KEYS: Record<ZoneType, string[]> = {
  downtown: [
    'bldg_downtown_tower_01',
    'bldg_downtown_tower_02',
    'bldg_downtown_plaza_01',
    'bldg_art_deco_tower',
    'bldg_parking_deck',
    'bldg_clocktower',
  ],
  commercial: [
    'bldg_comm_strip_01',
    'bldg_comm_strip_02',
    'bldg_parking_deck',
    'bldg_corner_bodega',
  ],
  projects: [
    'bldg_project_midrise_01',
    'bldg_project_midrise_02',
    'bldg_project_courtyard_01',
    'bldg_corner_bodega',
  ],
  hood: [
    'bldg_hood_rowhouse_01',
    'bldg_hood_rowhouse_02',
    'bldg_corner_bodega',
    'bldg_church_steeple',
  ],
  suburbs: [
    'bldg_suburb_house_01',
    'bldg_suburb_house_02',
    'bldg_church_steeple',
  ],
  industrial: ['bldg_industrial_factory_01', 'bldg_industrial_warehouse_01'],
  waterfront: ['bldg_waterfront_boathouse_01', 'bldg_waterfront_container_01'],
  park: ['env_park_trees', 'env_park_lot'],
  desert: ['env_desert_sand', 'env_desert_cactus', 'env_desert_mesa'],
  woods: ['env_pine_woods', 'env_rock_outcrop'],
  beach: ['env_beach_sand', 'env_dune_grass'],
  meadow: ['env_meadow_field', 'env_dirt_track'],
  rural: ['env_barn_silo', 'env_trailer_park', 'env_scrap_yard', 'env_motel_strip', 'env_power_substation', 'env_pump_house'],
};

const ZONE_STREET_NAMES: Record<ZoneType, string[]> = {
  downtown: ['Glass Exchange', 'Civic Plaza', 'Metro Tower', 'Harbor Spire', 'Exchange Ct', 'Sterling Block'],
  commercial: ['Market Strip', 'Canal Ave Shop', 'Neon Arcade', 'Midtown Mart', 'Storefront Row', 'Mercer Shop'],
  projects: ['Oak Ct Block', 'Section-8 Tier', 'Lowline Brick', 'Cinder Walk', 'Redbrick Flats', 'Bramwell Tier'],
  hood: ['Brick Row', 'Ash Walk Flat', 'Stoop Rowhouse', 'Linden Corner', 'Elm Terrace', 'Hollis Flat'],
  suburbs: ['Cedar Lawn', 'Ridgecrest Dr', 'Maple Cul-de-Sac', 'Quiet Birch', 'Fairview Manor', 'Oakmeadow Ln'],
  industrial: ['Freight Depot', 'Foundry Spur', 'Ironworks Shed', 'Rail Yard Lot', 'Cargo Annex', 'Steel Works'],
  waterfront: ['Pier Slip', 'Harbor Boathouse', 'Dockside Lot', 'Container Quay', 'Canal Slip', 'Wharf Shed'],
  park: ['Willow Lawn', 'Greenbelt Grove', 'Pebble Clearing', 'Oak Meadow', 'Park Commons', 'Fern Glade'],
  desert: ['Red Rock Flats', 'Silver Dunes', 'Mojave Wash', 'Alkali Basin', 'Sagebrush Ridge'],
  woods: ['Cedar Timber', 'Pine Ridge', 'Hemlock Hollow', 'Spruce Run', 'Blackbark Woods'],
  beach: ['Salt Cove', 'Driftwood Sand', 'Sandbar Point', 'Tidewater Shore', 'Shellbank'],
  meadow: ['Mill Pasture', 'Clover Field', 'Broadleaf Lot', 'Haywire Range', 'Orchard Trail'],
  rural: ['County Line', 'Old Route 9', 'Gravel Spur', 'Backroad Shed', 'Outpost Lot'],
};

const POI_ASSET_MAP: Record<PoiType, { assetKey: string; label: string; height: number; price: number; rent: number; owner: 'city' | null; isIndoor: boolean }> = {
  home: { assetKey: 'poi_home_apt', label: 'Oak Ct Apt 2B', height: 20, price: 0, rent: 0, owner: 'city', isIndoor: true },
  diner: { assetKey: 'poi_restaurant_diner', label: 'Diner & Grill', height: 15, price: 18500, rent: 860, owner: 'city', isIndoor: true },
  liquor: { assetKey: 'poi_liquor_store', label: 'Corner Liquor & Lotto', height: 14, price: 13500, rent: 640, owner: null, isIndoor: true },
  bar: { assetKey: 'poi_bar_lounge', label: 'Midnight Lounge & Bar', height: 16, price: 21000, rent: 980, owner: null, isIndoor: true },
  strip_club: { assetKey: 'poi_strip_club', label: 'The Velvet Room', height: 17, price: 45000, rent: 1950, owner: null, isIndoor: true },
  nightclub: { assetKey: 'poi_nightclub', label: 'Pulse Ultra-Lounge', height: 22, price: 65000, rent: 2650, owner: null, isIndoor: true },
  gas_station: { assetKey: 'poi_gas_station', label: 'Metro Gas & Mini-Mart', height: 11, price: 17500, rent: 820, owner: null, isIndoor: true },
  strip_mall: { assetKey: 'poi_strip_mall', label: 'Avenue Strip Mall', height: 14, price: 28000, rent: 1320, owner: null, isIndoor: true },
  transit_hub: { assetKey: 'poi_transit_hub', label: 'Central Train Station', height: 14, price: 0, rent: 0, owner: 'city', isIndoor: true },
  rail_stop: { assetKey: 'poi_rail_stop', label: 'Rail Platform Stop', height: 9, price: 0, rent: 0, owner: 'city', isIndoor: false },
  clinic: { assetKey: 'poi_clinic_medical', label: 'Mercy Clinic & DNA Lab', height: 20, price: 0, rent: 0, owner: 'city', isIndoor: true },
  courthouse: { assetKey: 'poi_courthouse', label: 'County Courthouse', height: 34, price: 0, rent: 0, owner: 'city', isIndoor: true },
  precinct: { assetKey: 'poi_precinct_pd', label: 'Central Police Precinct', height: 28, price: 0, rent: 0, owner: 'city', isIndoor: true },
  bank: { assetKey: 'poi_bank_civic', label: 'First Civic Bank', height: 38, price: 0, rent: 0, owner: 'city', isIndoor: true },
  pawn: { assetKey: 'poi_pawn_shop', label: 'Goldline Pawn & Armory', height: 16, price: 16500, rent: 760, owner: null, isIndoor: true },
  stash_house: { assetKey: 'poi_stash_house', label: 'Alley Plug & Stash', height: 14, price: 12000, rent: 540, owner: null, isIndoor: true },
  gym: { assetKey: 'poi_gym_boxing', label: 'Ironhouse Boxing Gym', height: 18, price: 15500, rent: 690, owner: null, isIndoor: true },
  studio: { assetKey: 'poi_studio_rec', label: 'Midnight Sound Studio', height: 28, price: 34000, rent: 1650, owner: null, isIndoor: true },
  barber: { assetKey: 'poi_barber_shop', label: 'Fade Lab Barbershop', height: 16, price: 14500, rent: 660, owner: 'city', isIndoor: true },
  laundromat: { assetKey: 'poi_laundromat', label: 'Spin Cycle Laundromat', height: 15, price: 13000, rent: 590, owner: null, isIndoor: true },
  autoshop: { assetKey: 'poi_autoshop', label: 'Main St Auto Shop', height: 17, price: 19500, rent: 910, owner: null, isIndoor: true },
  warehouse: { assetKey: 'poi_stash_house', label: 'Old Freight Warehouse', height: 17, price: 14000, rent: 630, owner: null, isIndoor: true },
  factory: { assetKey: 'poi_factory_plant', label: 'Foundry & Freight Plant', height: 22, price: 24500, rent: 1120, owner: null, isIndoor: true },
  corner: { assetKey: 'poi_corner_store', label: '24/7 Corner Store', height: 13, price: 9500, rent: 440, owner: null, isIndoor: true },
  dock: { assetKey: 'poi_dock_pier', label: 'Harbor Cargo Pier', height: 8, price: 18000, rent: 820, owner: null, isIndoor: false },
  mansion: { assetKey: 'bldg_suburb_mansion_01', label: 'Ridgecrest Mansion', height: 22, price: 58000, rent: 2600, owner: null, isIndoor: true },
  court: { assetKey: 'env_park_court', label: 'Streetball Court', height: 3, price: 0, rent: 0, owner: 'city', isIndoor: false },
  park: { assetKey: 'env_park_trees', label: 'City Park', height: 4, price: 0, rent: 0, owner: 'city', isIndoor: false },
};

/* ============================================================================
   PASS 1 HELPER: 6 DISTINCT GEOGRAPHY ARCHETYPES
   ============================================================================ */

const ARCHETYPES: GeographyArchetype[] = [
  'horizontal_river',
  'vertical_river',
  'diagonal_river',
  'coastal_bay',
  'split_confluence',
  'central_lake',
  'inland_corridor',
];

const RAIL_LINE_NAMES_FREIGHT = [
  'Ironbelt Freight',
  'Central Haul',
  'Crossline Spur',
  'Prairie Freight',
  'Midwest Belt',
  'Heartland Rail',
  'High Plains Line',
  'Valley Spur',
];

const RAIL_LINE_NAMES_COMMUTER = [
  'Metro Express',
  'Crosstown Line',
  'Transit Corridor',
  'Union Commuter',
  'City Link',
  'North-South Rail',
];

function carveWaterGeography(
  citySeed: number,
  N: number,
  rng: () => number,
  isWater: Uint8Array,
  waterKind: Array<'river' | 'lake' | 'pond' | null>,
  elevation: Float32Array,
  neighborWaterEdges?: { n?: boolean; s?: boolean; e?: boolean; w?: boolean },
  edgeWaterProfiles?: { n?: string; s?: string; e?: string; w?: string },
  options?: { forceDry?: boolean; preferredGeography?: GeographyArchetype }
): {
  archetype: GeographyArchetype;
  bayCol: number;
  bayRow: number;
} {
  const idxOf = (c: number, r: number) => r * N + c;
  const archetype: GeographyArchetype = options?.forceDry
    ? 'inland_corridor'
    : options?.preferredGeography ?? pick(ARCHETYPES, rng);
  const phase1 = rng() * Math.PI * 2;
  const phase2 = rng() * Math.PI * 2;
  const amp = 1.6 + rng() * 2.1;
  const freq = 0.24 + rng() * 0.16;
  const riverHalfWidth = 0.78 + rng() * 0.34;
  const elevSeed = mixSeed(citySeed + 17);
  const noiseSeedA = mixSeed(citySeed + 59);
  const noiseSeedB = mixSeed(citySeed + 137);

  let bayCol = Math.round(N * (0.28 + rng() * 0.44));
  let bayRow = Math.round(N * (0.28 + rng() * 0.44));

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      elevation[idxOf(c, r)] = fbm2d(elevSeed, c * 0.14, r * 0.14);
    }
  }

  if (options?.forceDry) {
    return { archetype: 'inland_corridor', bayCol, bayRow };
  }

  if (archetype === 'inland_corridor') {
    // Dry core grid: skip interior rivers/lakes (seam edges below still apply only if watered neighbor exists)
  } else if (archetype === 'horizontal_river') {
    const baseRow = N * (0.28 + rng() * 0.44);
    const slope = (rng() - 0.5) * 0.38;
    const hasBay = rng() < 0.75;
    bayCol = Math.round(N * (0.25 + rng() * 0.5));
    const baySide = rng() < 0.5 ? 1 : -1;
    bayRow = clamp(Math.round(baseRow + baySide * 1.4), 2, N - 3);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        const meander = Math.sin(c * freq + phase1) * amp + (fbm2d(noiseSeedA, c * 0.18, r * 0.18) - 0.5) * 2.2;
        const riverY = baseRow + (c - N * 0.5) * slope + meander;
        if (Math.abs(r - riverY) <= riverHalfWidth) {
          isWater[i] = 1;
          waterKind[i] = 'river';
        }
        if (hasBay) {
          const dBay = Math.hypot((c - bayCol) * 0.85, (r - bayRow) * 1.1);
          if (dBay <= 2.1 + rng() * 0.08 && (baySide > 0 ? r >= riverY - 0.5 : r <= riverY + 0.5)) {
            isWater[i] = 1;
            waterKind[i] = 'lake';
          }
        }
      }
    }
  } else if (archetype === 'vertical_river') {
    const baseCol = N * (0.28 + rng() * 0.44);
    const slope = (rng() - 0.5) * 0.38;
    const hasBay = rng() < 0.75;
    bayRow = Math.round(N * (0.25 + rng() * 0.5));
    const baySide = rng() < 0.5 ? 1 : -1;
    bayCol = clamp(Math.round(baseCol + baySide * 1.4), 2, N - 3);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        const meander = Math.sin(r * freq + phase1) * amp + (fbm2d(noiseSeedA, c * 0.18, r * 0.18) - 0.5) * 2.2;
        const riverX = baseCol + (r - N * 0.5) * slope + meander;
        if (Math.abs(c - riverX) <= riverHalfWidth) {
          isWater[i] = 1;
          waterKind[i] = 'river';
        }
        if (hasBay) {
          const dBay = Math.hypot((c - bayCol) * 1.1, (r - bayRow) * 0.85);
          if (dBay <= 2.1 && (baySide > 0 ? c >= riverX - 0.5 : c <= riverX + 0.5)) {
            isWater[i] = 1;
            waterKind[i] = 'lake';
          }
        }
      }
    }
  } else if (archetype === 'diagonal_river') {
    const flip = rng() < 0.5;
    const offset = (rng() - 0.5) * N * 0.34;
    bayCol = clamp(Math.round(N * 0.5 + (rng() - 0.5) * N * 0.3), 3, N - 4);
    bayRow = clamp(Math.round(N * 0.5 + (rng() - 0.5) * N * 0.3), 3, N - 4);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        const x = flip ? N - 1 - c : c;
        const along = (x + r) * 0.5;
        const meander = Math.sin(along * (freq * 1.15) + phase1) * amp + (fbm2d(noiseSeedA, c * 0.16, r * 0.16) - 0.5) * 2.1;
        const dist = Math.abs((x - r) - offset + meander) / Math.SQRT2;
        if (dist <= riverHalfWidth) {
          isWater[i] = 1;
          waterKind[i] = 'river';
        }
      }
    }
  } else if (archetype === 'coastal_bay') {
    // Ocean shoreline on a random cardinal edge (N, S, E, or W) + small tidal inlet
    const edge = pick(['north', 'south', 'east', 'west'] as const, rng);
    const coastDepth = 2.6 + rng() * 1.8;
    const coveCenter = N * (0.28 + rng() * 0.44);
    const hasInlet = rng() < 0.7;
    const inletPos = N * (0.26 + rng() * 0.48);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        const coord = edge === 'north' || edge === 'south' ? c : r;
        const edgeDist = edge === 'north' ? r : edge === 'south' ? N - 1 - r : edge === 'west' ? c : N - 1 - c;
        const wave =
          Math.sin(coord * 0.32 + phase1) * 1.15 +
          (fbm2d(noiseSeedA, c * 0.2, r * 0.2) - 0.5) * 2.2;
        const coveBoost = Math.exp(-Math.pow((coord - coveCenter) / 4.2, 2)) * 2.1;
        if (edgeDist <= coastDepth + wave + coveBoost) {
          isWater[i] = 1;
          waterKind[i] = 'lake';
        } else if (hasInlet && edgeDist <= coastDepth + 8.5) {
          const inletMeander = Math.sin(edgeDist * 0.45 + phase2) * 1.25;
          if (Math.abs(coord - (inletPos + inletMeander)) <= 0.72) {
            isWater[i] = 1;
            waterKind[i] = 'river';
          }
        }
      }
    }
    bayCol = edge === 'west' ? 3 : edge === 'east' ? N - 4 : Math.round(coveCenter);
    bayRow = edge === 'north' ? 3 : edge === 'south' ? N - 4 : Math.round(coveCenter);
  } else if (archetype === 'split_confluence') {
    // Two tributaries meeting in a harbor basin
    const jx = N * (0.34 + rng() * 0.32);
    const jy = N * (0.34 + rng() * 0.32);
    const angleBase = rng() * Math.PI * 2;
    const angles = [angleBase, angleBase + 1.8 + rng() * 0.6, angleBase + 4.0 + rng() * 0.6];
    bayCol = Math.round(jx);
    bayRow = Math.round(jy);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        const dx = c - jx;
        const dy = r - jy;
        const distJ = Math.hypot(dx, dy);
        if (distJ <= 2.1 + (fbm2d(noiseSeedA, c * 0.25, r * 0.25) - 0.5) * 1.1) {
          isWater[i] = 1;
          waterKind[i] = 'lake';
          continue;
        }
        for (const a of angles) {
          const ux = Math.cos(a);
          const uy = Math.sin(a);
          const proj = dx * ux + dy * uy;
          if (proj < 0) continue;
          const perp = -dx * uy + dy * ux;
          const wobble = Math.sin(proj * 0.35 + phase1 + a) * 1.2;
          if (Math.abs(perp - wobble) <= 0.72) {
            isWater[i] = 1;
            waterKind[i] = 'river';
          }
        }
      }
    }
  } else {
    // central_lake: organic sculpted lake/lagoon + narrow outlet channel
    const lx = N * (0.36 + rng() * 0.28);
    const ly = N * (0.36 + rng() * 0.28);
    const rx = 3.2 + rng() * 1.4;
    const ry = 2.7 + rng() * 1.3;
    const outletAngle = rng() * Math.PI * 2;
    const ux = Math.cos(outletAngle);
    const uy = Math.sin(outletAngle);
    const hasIsland = rng() < 0.35;
    bayCol = Math.round(lx);
    bayRow = Math.round(ly);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        const dx = c - lx;
        const dy = r - ly;
        const normD = Math.hypot(dx / rx, dy / ry);
        const warp = (fbm2d(noiseSeedB, c * 0.22, r * 0.22) - 0.5) * 0.6;
        const insideLake = normD + warp <= 1.0;
        const insideIsland = hasIsland && normD <= 0.28;
        if (insideLake && !insideIsland) {
          isWater[i] = 1;
          waterKind[i] = 'lake';
          continue;
        }
        // Single narrow outlet channel out to the edge
        const proj = dx * ux + dy * uy;
        if (proj > Math.min(rx, ry) * 0.65) {
          const perp = -dx * uy + dy * ux;
          const wobble = Math.sin(proj * 0.4 + phase2) * 1.15;
          if (Math.abs(perp - wobble) <= 0.68) {
            isWater[i] = 1;
            waterKind[i] = 'river';
          }
        }
      }
    }
  }

  // If neighboring macrotile sectors are ocean/lake water, carve continuous coastal water
  // right up to those shared borders so water flows seamlessly across the 3x3 seam.
  if (neighborWaterEdges) {
    const activeEdges: Array<'north' | 'south' | 'west' | 'east'> = [];
    if (neighborWaterEdges.n) activeEdges.push('north');
    if (neighborWaterEdges.s) activeEdges.push('south');
    if (neighborWaterEdges.w) activeEdges.push('west');
    if (neighborWaterEdges.e) activeEdges.push('east');
    if (activeEdges.length > 0) {
      // Keep shorelines shallower when multiple edges face water so inland city stays spacious
      const baseDepth = activeEdges.length >= 3 ? 1.6 : activeEdges.length === 2 ? 2.1 : 2.6;
      for (const edge of activeEdges) {
        const coveCenter = N * (0.28 + rng() * 0.44);
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const coord = edge === 'north' || edge === 'south' ? c : r;
            const edgeDist =
              edge === 'north' ? r : edge === 'south' ? N - 1 - r : edge === 'west' ? c : N - 1 - c;
            const wave =
              Math.sin(coord * 0.34 + phase1) * 0.9 +
              (fbm2d(noiseSeedA, c * 0.22, r * 0.22) - 0.5) * 1.6;
            const coveBoost = Math.exp(-Math.pow((coord - coveCenter) / 4.4, 2)) * 1.5;
            if (edgeDist <= baseDepth + wave + coveBoost || edgeDist === 0) {
              const i = idxOf(c, r);
              isWater[i] = 1;
              waterKind[i] = 'lake';
            }
          }
        }
      }
      const primary = activeEdges[0];
      bayCol = primary === 'west' ? 2 : primary === 'east' ? N - 3 : Math.round(N * 0.5);
      bayRow = primary === 'north' ? 2 : primary === 'south' ? N - 3 : Math.round(N * 0.5);
    }
  }

  // Continue exact lakes and rivers from adjacent land sectors across shared borders
  // so no lake or river gets abruptly cut off when traveling into the next city/town.
  if (edgeWaterProfiles) {
    interface WaterSpan {
      start: number;
      end: number;
      kind: 'river' | 'lake';
    }
    const parseSpans = (prof?: string): WaterSpan[] => {
      if (!prof || prof.length === 0) return [];
      const spans: WaterSpan[] = [];
      let i = 0;
      while (i < Math.min(N, prof.length)) {
        const ch = prof[i];
        if (ch === '1' || ch === '2') {
          const kind: 'river' | 'lake' = ch === '2' ? 'lake' : 'river';
          const start = i;
          while (i + 1 < Math.min(N, prof.length) && prof[i + 1] === ch) i++;
          spans.push({ start, end: i, kind });
        }
        i++;
      }
      return spans;
    };

    const setWaterCell = (c: number, r: number, kind: 'river' | 'lake') => {
      if (c < 0 || r < 0 || c >= N || r >= N) return;
      const idx = idxOf(c, r);
      isWater[idx] = 1;
      if (kind === 'lake' || waterKind[idx] !== 'lake') {
        waterKind[idx] = kind;
      }
    };

    const edges: Array<{ key: 'n' | 's' | 'w' | 'e'; prof?: string; oppProf?: string }> = [
      { key: 'n', prof: edgeWaterProfiles.n, oppProf: edgeWaterProfiles.s },
      { key: 's', prof: edgeWaterProfiles.s, oppProf: edgeWaterProfiles.n },
      { key: 'w', prof: edgeWaterProfiles.w, oppProf: edgeWaterProfiles.e },
      { key: 'e', prof: edgeWaterProfiles.e, oppProf: edgeWaterProfiles.w },
    ];

    const carveRunIntoEdge = (
      edge: 'n' | 's' | 'w' | 'e',
      span: WaterSpan,
      oppositeSpans: WaterSpan[]
    ) => {
      const horizEdge = edge === 'n' || edge === 's';
      const mid = (span.start + span.end) * 0.5;
      const halfSpan = Math.max(0.75, (span.end - span.start + 1) * 0.5);

      // Always match the exact shared border edge tiles so the seam never breaks
      for (let p = span.start; p <= span.end; p++) {
        if (edge === 'n') setWaterCell(p, 0, span.kind);
        else if (edge === 's') setWaterCell(p, N - 1, span.kind);
        else if (edge === 'w') setWaterCell(0, p, span.kind);
        else setWaterCell(N - 1, p, span.kind);
      }

      if (span.kind === 'lake') {
        // Organic rounded lake/bay lobe continuing inland across the shared edge
        const depth = Math.min(8.5, Math.max(3.6, halfSpan * 1.35 + 1.2));
        const rx = Math.max(1.5, halfSpan + 0.85);
        for (let d = 0; d <= Math.ceil(depth + 1.5); d++) {
          for (let p = Math.max(0, Math.floor(mid - rx - 2)); p <= Math.min(N - 1, Math.ceil(mid + rx + 2)); p++) {
            const c = horizEdge ? p : edge === 'w' ? d : N - 1 - d;
            const r = horizEdge ? (edge === 'n' ? d : N - 1 - d) : p;
            const normP = (p - mid) / rx;
            const normD = d / depth;
            const warp = (fbm2d(noiseSeedB, c * 0.24, r * 0.24) - 0.5) * 0.36;
            if (Math.hypot(normP, normD) + warp <= 1.0) {
              setWaterCell(c, r, 'lake');
            }
          }
        }
        if (horizEdge) {
          bayCol = clamp(Math.round(mid), 2, N - 3);
          bayRow = edge === 'n' ? 2 : N - 3;
        } else {
          bayCol = edge === 'w' ? 2 : N - 3;
          bayRow = clamp(Math.round(mid), 2, N - 3);
        }
      } else {
        // Meandering river continuation flowing inland (or all the way across if opposite edge also has a river)
        const matchingOpp = oppositeSpans.find((o) => o.kind === 'river');
        const targetPos = matchingOpp
          ? (matchingOpp.start + matchingOpp.end) * 0.5
          : clamp(mid + (rng() - 0.5) * 6, 4, N - 5);
        const reach = matchingOpp ? N - 1 : Math.round(N * (0.48 + rng() * 0.24));
        const chHalfW = clamp(halfSpan, 0.78, 1.85);
        for (let d = 0; d <= reach; d++) {
          const t = reach > 0 ? d / reach : 0;
          const basePos = mid + (targetPos - mid) * t;
          // Pin sine envelope to 0 at border endpoints so the river aligns flush with neighboring edge tiles
          const env = matchingOpp ? Math.sin(t * Math.PI) : Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
          const meander = Math.sin(d * 0.32 + phase1) * 1.65 * env;
          const centerPos = basePos + meander;
          for (let p = Math.max(0, Math.floor(centerPos - chHalfW - 1)); p <= Math.min(N - 1, Math.ceil(centerPos + chHalfW + 1)); p++) {
            if (Math.abs(p - centerPos) <= chHalfW) {
              const c = horizEdge ? p : edge === 'w' ? d : N - 1 - d;
              const r = horizEdge ? (edge === 'n' ? d : N - 1 - d) : p;
              setWaterCell(c, r, 'river');
            }
          }
        }
      }
    };

    const parsed = {
      n: parseSpans(edgeWaterProfiles.n),
      s: parseSpans(edgeWaterProfiles.s),
      w: parseSpans(edgeWaterProfiles.w),
      e: parseSpans(edgeWaterProfiles.e),
    };
    for (const item of edges) {
      if (neighborWaterEdges?.[item.key]) continue; // Full ocean/lake edge already carved
      const spans = parsed[item.key];
      const oppKey = item.key === 'n' ? 's' : item.key === 's' ? 'n' : item.key === 'w' ? 'e' : 'w';
      for (const span of spans) {
        carveRunIntoEdge(item.key, span, parsed[oppKey]);
      }
    }
  }

  return { archetype, bayCol, bayRow };
}

/* ============================================================================
   PASS 3 HELPER: BLOCK-FIRST URBAN ROAD & COASTAL PLANNER
   ============================================================================ */

interface UrbanRoadPlanInput {
  N: number;
  rng: () => number;
  citySeed: number;
  settlementKind: 'city' | 'town';
  archetype: GeographyArchetype;
  alleyChance: number;
  isWater: Uint8Array;
  waterKind: Array<'river' | 'lake' | 'pond' | null>;
  zoneGrid: ZoneType[];
  majorCols: number[];
  majorRows: number[];
  landCoords: Array<[number, number]>;
}

interface UrbanRoadPlanOutput {
  roadGrid: Array<RoadType | null>;
  culDeSacGrid: Uint8Array;
}

const CARDINAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function isDrivableRoadType(rt: RoadType | null | undefined): boolean {
  return rt === 'arterial' || rt === 'street' || rt === 'bridge';
}

function planUrbanRoadNetwork(input: UrbanRoadPlanInput): UrbanRoadPlanOutput {
  const { N, rng, citySeed, settlementKind, archetype, alleyChance, isWater, waterKind, zoneGrid, majorCols, majorRows, landCoords } =
    input;
  const idxOf = (c: number, r: number) => r * N + c;
  const roadGrid: Array<RoadType | null> = new Array(N * N).fill(null);
  const culDeSacGrid = new Uint8Array(N * N);

  const inBounds = (c: number, r: number) => c >= 0 && r >= 0 && c < N && r < N;
  const isBorder = (c: number, r: number) => c === 0 || c === N - 1 || r === 0 || r === N - 1;

  const drivableDeg = (c: number, r: number): number => {
    let d = 0;
    for (const [dc, dr] of CARDINAL_DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (inBounds(nc, nr) && isDrivableRoadType(roadGrid[idxOf(nc, nr)])) d++;
    }
    return d;
  };

  const totalRoadDeg = (c: number, r: number): number => {
    let d = 0;
    for (const [dc, dr] of CARDINAL_DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (inBounds(nc, nr) && roadGrid[idxOf(nc, nr)]) d++;
    }
    return d;
  };

  const isBorderExit = (c: number, r: number): boolean => {
    const rt = roadGrid[idxOf(c, r)];
    if (rt !== 'arterial' && rt !== 'street') return false;
    if (c === 0) return isDrivableRoadType(roadGrid[idxOf(1, r)]);
    if (c === N - 1) return isDrivableRoadType(roadGrid[idxOf(N - 2, r)]);
    if (r === 0) return isDrivableRoadType(roadGrid[idxOf(c, 1)]);
    if (r === N - 1) return isDrivableRoadType(roadGrid[idxOf(c, N - 2)]);
    return false;
  };

  const wouldMake2x2Blob = (c: number, r: number, grid: Array<RoadType | null> = roadGrid): boolean => {
    for (const [oc, or] of [
      [-1, -1],
      [0, -1],
      [-1, 0],
      [0, 0],
    ]) {
      const c0 = c + oc;
      const r0 = r + or;
      if (c0 < 0 || r0 < 0 || c0 + 1 >= N || r0 + 1 >= N) continue;
      let filled = 0;
      for (let dr = 0; dr <= 1; dr++) {
        for (let dc = 0; dc <= 1; dc++) {
          const cc = c0 + dc;
          const rr = r0 + dr;
          if ((cc === c && rr === r) || isDrivableRoadType(grid[idxOf(cc, rr)])) filled++;
        }
      }
      if (filled === 4) return true;
    }
    return false;
  };

  // Validate a straight 1..3-tile narrow river crossing anchored cleanly on both banks
  const canBridgeRiverSpan = (
    axis: 'row' | 'col',
    fixed: number,
    start: number,
    end: number
  ): boolean => {
    const len = end - start + 1;
    if (len < 1 || len > 3) return false;
    if (start < 2 || end > N - 3) return false;

    for (let k = start; k <= end; k++) {
      const c = axis === 'row' ? k : fixed;
      const r = axis === 'row' ? fixed : k;
      const i = idxOf(c, r);
      if (!isWater[i] || waterKind[i] !== 'river') return false;
      // Avoid grazing lakes or ponds beside bridge decks
      for (const [dc, dr] of CARDINAL_DIRS) {
        const nc = c + dc;
        const nr = r + dr;
        if (!inBounds(nc, nr)) continue;
        const wk = waterKind[idxOf(nc, nr)];
        if (wk === 'lake' || wk === 'pond') return false;
      }
    }

    // Require dry banks at both approaches (2 tiles deep where in interior bounds)
    for (const offset of [-1, -2]) {
      const k = start + offset;
      if (k < 0) return false;
      const c = axis === 'row' ? k : fixed;
      const r = axis === 'row' ? fixed : k;
      if (isWater[idxOf(c, r)]) return false;
    }
    for (const offset of [1, 2]) {
      const k = end + offset;
      if (k >= N) return false;
      const c = axis === 'row' ? k : fixed;
      const r = axis === 'row' ? fixed : k;
      if (isWater[idxOf(c, r)]) return false;
    }

    // Keep >= 3 tiles perpendicular clearance from parallel bridges
    for (let dPerp = -2; dPerp <= 2; dPerp++) {
      if (dPerp === 0) continue;
      const pf = fixed + dPerp;
      if (pf < 0 || pf >= N) continue;
      for (let k = start - 1; k <= end + 1; k++) {
        if (k < 0 || k >= N) continue;
        const c = axis === 'row' ? k : pf;
        const r = axis === 'row' ? pf : k;
        if (roadGrid[idxOf(c, r)] === 'bridge') return false;
      }
    }
    return true;
  };

  // Pre-score axis lines so arterials naturally align with district hubs and valid narrow river bridges
  const axisCrossScore = (axis: 'row' | 'col', fixed: number): number => {
    let dryCount = 0;
    let lakeHits = 0;
    let validRiverBridges = 0;
    let invalidRiverSpan = 0;
    let k = 0;
    while (k < N) {
      const c = axis === 'row' ? k : fixed;
      const r = axis === 'row' ? fixed : k;
      const i = idxOf(c, r);
      if (!isWater[i]) {
        dryCount++;
        k++;
        continue;
      }
      const start = k;
      let hasLake = waterKind[i] === 'lake' || waterKind[i] === 'pond';
      while (k + 1 < N) {
        const nc = axis === 'row' ? k + 1 : fixed;
        const nr = axis === 'row' ? fixed : k + 1;
        const ni = idxOf(nc, nr);
        if (!isWater[ni]) break;
        if (waterKind[ni] === 'lake' || waterKind[ni] === 'pond') hasLake = true;
        k++;
      }
      const end = k;
      if (hasLake) {
        lakeHits += end - start + 1;
      } else if (canBridgeRiverSpan(axis, fixed, start, end)) {
        validRiverBridges++;
      } else {
        invalidRiverSpan++;
      }
      k++;
    }
    return dryCount * 1.0 - lakeHits * 0.45 + validRiverBridges * 5.0 - invalidRiverSpan * 4.0;
  };

  const buildPrimaryArterials = (
    preferred: number[],
    axis: 'row' | 'col',
    targetCount: number,
    minGap: number
  ): number[] => {
    const chosen: number[] = [];
    const candScores: Array<{ coord: number; score: number }> = [];
    for (let x = 3; x <= N - 4; x++) {
      let sc = axisCrossScore(axis, x);
      for (const p of preferred) {
        const d = Math.abs(x - p);
        if (d <= 2) sc += 3.5 - d;
      }
      // Slight balance bias away from very corners
      sc -= Math.abs(x - (N - 1) * 0.5) * 0.08;
      candScores.push({ coord: x, score: sc + rng() * 1.6 });
    }
    candScores.sort((a, b) => b.score - a.score);

    for (const cand of candScores) {
      if (chosen.length >= targetCount) break;
      if (chosen.every((v) => Math.abs(v - cand.coord) >= minGap)) {
        chosen.push(cand.coord);
      }
    }

    // Ensure broad coverage across the 24x24 grid if large gaps remain
    chosen.sort((a, b) => a - b);
    for (let pass = 0; pass < 4; pass++) {
      const pts = [0, ...chosen, N - 1];
      let bestStart = 0;
      let bestEnd = N - 1;
      let worstGap = -1;
      for (let i = 0; i < pts.length - 1; i++) {
        const g = pts[i + 1] - pts[i];
        if (g > worstGap) {
          worstGap = g;
          bestStart = pts[i];
          bestEnd = pts[i + 1];
        }
      }
      if (worstGap < minGap * 1.75 && chosen.length >= 2) break;
      const targetMid = Math.round(lerp(bestStart, bestEnd, 0.45 + rng() * 0.1));
      let bestPick = -1;
      let bestPickScore = -Infinity;
      for (let dx = -2; dx <= 2; dx++) {
        const x = clamp(targetMid + dx, 3, N - 4);
        if (!chosen.every((v) => Math.abs(v - x) >= minGap)) continue;
        const sc = axisCrossScore(axis, x) - Math.abs(dx) * 0.5;
        if (sc > bestPickScore) {
          bestPickScore = sc;
          bestPick = x;
        }
      }
      if (bestPick < 0) break;
      chosen.push(bestPick);
      chosen.sort((a, b) => a - b);
    }

    return chosen.sort((a, b) => a - b);
  };

  // Subdivide arterial spans cleanly into 3..4 tile center-to-center spacing (2..3 buildable tiles)
  const buildBlockCollectors = (arterials: number[], axis: 'row' | 'col'): number[] => {
    const collectors: number[] = [];
    const sorted = [...arterials].sort((a, b) => a - b);
    if (sorted.length === 0) return collectors;

    // Outer West/North band [0 .. sorted[0]]
    let cur = sorted[0];
    while (cur >= 6) {
      const step = cur >= 7 && rng() < 0.48 ? 4 : 3;
      const next = cur - step;
      if (next < 2) break;
      collectors.push(next);
      cur = next;
    }

    // Interior bands between consecutive arterials (all gaps >= 6)
    for (let i = 0; i < sorted.length - 1; i++) {
      let a = sorted[i];
      const b = sorted[i + 1];
      while (b - a >= 6) {
        const rem = b - a;
        let step: number;
        if (rem === 6) step = 3;
        else if (rem === 7) step = rng() < 0.5 ? 3 : 4;
        else if (rem === 8) step = 4;
        else if (rem === 9) step = 3;
        else step = rng() < 0.55 ? 4 : 3;
        const candidate = a + step;
        // Prefer dry/bridgeable spot +/-0 if valid
        if (candidate <= b - 3) {
          collectors.push(candidate);
          a = candidate;
        } else {
          break;
        }
      }
    }

    // Outer East/South band [sorted[last] .. N - 1]
    cur = sorted[sorted.length - 1];
    while (N - 1 - cur >= 6) {
      const rem = N - 1 - cur;
      const step = rem >= 7 && rng() < 0.48 ? 4 : 3;
      const next = cur + step;
      if (next > N - 3) break;
      collectors.push(next);
      cur = next;
    }

    // Avoid duplicate coordinates with arterials and enforce strict minGap >= 3
    const artSet = new Set(sorted);
    const out: number[] = [];
    for (const c of Array.from(new Set(collectors)).sort((a, b) => a - b)) {
      if (artSet.has(c)) continue;
      if (out.some((o) => Math.abs(o - c) < 3)) continue;
      if (sorted.some((a) => Math.abs(a - c) < 3)) continue;
      // Skip degenerate collector lines that sit mostly under ocean/lake
      if (axisCrossScore(axis, c) <= -N * 0.3) continue;
      out.push(c);
    }
    return out;
  };

  // Trace an orthogonal line segment across dry land & approved 1..3-tile river bridges
  const tracePlannedLine = (
    axis: 'row' | 'col',
    fixed: number,
    spanStart: number,
    spanEnd: number,
    kind: 'arterial' | 'street',
    allowBridge: boolean
  ) => {
    let k = spanStart;
    while (k <= spanEnd) {
      const c = axis === 'row' ? k : fixed;
      const r = axis === 'row' ? fixed : k;
      const i = idxOf(c, r);
      if (!isWater[i]) {
        if (!roadGrid[i]) {
          if (!wouldMake2x2Blob(c, r)) {
            roadGrid[i] = kind;
          }
        } else if (kind === 'arterial' && roadGrid[i] === 'street') {
          roadGrid[i] = 'arterial';
        }
        k++;
        continue;
      }

      // Contiguous water span
      const wStart = k;
      while (k + 1 <= spanEnd) {
        const nc = axis === 'row' ? k + 1 : fixed;
        const nr = axis === 'row' ? fixed : k + 1;
        if (!isWater[idxOf(nc, nr)]) break;
        k++;
      }
      const wEnd = k;

      if (allowBridge && canBridgeRiverSpan(axis, fixed, wStart, wEnd)) {
        for (let b = wStart; b <= wEnd; b++) {
          const bc = axis === 'row' ? b : fixed;
          const br = axis === 'row' ? fixed : b;
          roadGrid[idxOf(bc, br)] = 'bridge';
        }
      }
      k++;
    }
  };

  /* ---- Step 1 & 2: Block-First Arterials & Collectors ---- */
  let artColList: number[] = [];
  let artRowList: number[] = [];
  let strColList: number[] = [];
  let strRowList: number[] = [];

  if (settlementKind === 'town') {
    const mid = Math.floor(N / 2);
    let hubC = mid;
    let hubR = mid;
    let bestHubScore = -Infinity;
    for (let r = mid - 3; r <= mid + 3; r++) {
      for (let c = mid - 3; c <= mid + 3; c++) {
        if (!inBounds(c, r) || isWater[idxOf(c, r)]) continue;
        const sc =
          axisCrossScore('col', c) +
          axisCrossScore('row', r) -
          Math.hypot(c - mid, r - mid) * 1.1;
        if (sc > bestHubScore) {
          bestHubScore = sc;
          hubC = c;
          hubR = r;
        }
      }
    }

    artColList = [hubC];
    artRowList = [hubR];

    const colStepW = rng() < 0.5 ? 3 : 4;
    const colStepE = rng() < 0.5 ? 3 : 4;
    const rowStepN = rng() < 0.5 ? 3 : 4;
    const rowStepS = rng() < 0.5 ? 3 : 4;
    strColList = [hubC - colStepW, hubC + colStepE].filter((x) => x >= 3 && x <= N - 4);
    strRowList = [hubR - rowStepN, hubR + rowStepS].filter((y) => y >= 3 && y <= N - 4);

    // Optional outer second ring in larger towns
    if (rng() < 0.45 && hubC - colStepW - 3 >= 3) strColList.unshift(hubC - colStepW - 3);
    if (rng() < 0.45 && hubC + colStepE + 3 <= N - 4) strColList.push(hubC + colStepE + 3);

    const minCoreC = Math.min(...strColList, hubC - 3);
    const maxCoreC = Math.max(...strColList, hubC + 3);
    const minCoreR = Math.min(...strRowList, hubR - 3);
    const maxCoreR = Math.max(...strRowList, hubR + 3);

    for (const c of artColList) tracePlannedLine('col', c, 0, N - 1, 'arterial', true);
    for (const r of artRowList) tracePlannedLine('row', r, 0, N - 1, 'arterial', true);
    for (const c of strColList) tracePlannedLine('col', c, Math.max(2, minCoreR), Math.min(N - 3, maxCoreR), 'street', true);
    for (const r of strRowList) tracePlannedLine('row', r, Math.max(2, minCoreC), Math.min(N - 3, maxCoreC), 'street', true);
  } else {
    const targetCols = archetype === 'coastal_bay' ? 2 + (rng() < 0.5 ? 1 : 0) : rng() < 0.72 ? 3 : 2;
    const targetRows = archetype === 'coastal_bay' ? 2 + (rng() < 0.5 ? 1 : 0) : rng() < 0.72 ? 3 : 2;

    artColList = buildPrimaryArterials(majorCols, 'col', targetCols, 6);
    artRowList = buildPrimaryArterials(majorRows, 'row', targetRows, 6);
    strColList = buildBlockCollectors(artColList, 'col');
    strRowList = buildBlockCollectors(artRowList, 'row');

    // Trace arterials first (priority bridge claims), then local collectors
    for (const c of artColList) tracePlannedLine('col', c, 0, N - 1, 'arterial', true);
    for (const r of artRowList) tracePlannedLine('row', r, 0, N - 1, 'arterial', true);
    for (const c of strColList) tracePlannedLine('col', c, 2, N - 3, 'street', true);
    for (const r of strRowList) tracePlannedLine('row', r, 2, N - 3, 'street', true);
  }

  /* ---- Step 3: Coastal / Waterfront Boulevard Connector ---- */
  // Any non-border road tile with drivableDeg === 1 near 'lake' (ocean/bay/lagoon) is a shore stop.
  // Link adjacent shore stops along dry coastal land so waterfront drives hug the shoreline cleanly.
  const findCoastalRoute = (startC: number, startR: number, goalC: number, goalR: number): Array<[number, number]> | null => {
    const total = N * N;
    const bestCost = new Float32Array(total).fill(Infinity);
    const parent = new Int32Array(total).fill(-1);
    const startIdx = idxOf(startC, startR);
    const goalIdx = idxOf(goalC, goalR);
    bestCost[startIdx] = 0;

    // Lightweight priority queue
    const open: number[] = [startIdx];
    const lakeAdj = (c: number, r: number): boolean =>
      CARDINAL_DIRS.some(([dc, dr]) => {
        const nc = c + dc;
        const nr = r + dr;
        return inBounds(nc, nr) && isWater[idxOf(nc, nr)] && waterKind[idxOf(nc, nr)] === 'lake';
      });

    while (open.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (bestCost[open[i]] < bestCost[open[bestPos]]) bestPos = i;
      }
      const cur = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();

      if (cur === goalIdx) {
        const path: Array<[number, number]> = [];
        let trace = goalIdx;
        while (trace !== -1) {
          path.push([trace % N, Math.floor(trace / N)]);
          if (trace === startIdx) break;
          trace = parent[trace];
        }
        path.reverse();
        return path;
      }

      const cc = cur % N;
      const cr = Math.floor(cur / N);
      const prev = parent[cur];
      const prevC = prev >= 0 ? prev % N : -1;
      const prevR = prev >= 0 ? Math.floor(prev / N) : -1;

      for (const [dc, dr] of CARDINAL_DIRS) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 1 || nr < 1 || nc >= N - 1 || nr >= N - 1) continue;
        const ni = idxOf(nc, nr);
        if (isWater[ni]) continue;

        if (ni !== goalIdx) {
          if (roadGrid[ni]) continue; // Stay off existing roads until target
          if (wouldMake2x2Blob(nc, nr)) continue;
          // Avoid parallel road hugging or touching an existing intersection
          let touchesNonAnchorRoad = false;
          for (const [ac, ar] of CARDINAL_DIRS) {
            const tc = nc + ac;
            const tr = nr + ar;
            if (!inBounds(tc, tr)) continue;
            const ti = idxOf(tc, tr);
            if (ti === startIdx || ti === goalIdx) continue;
            if (isDrivableRoadType(roadGrid[ti])) {
              touchesNonAnchorRoad = true;
              break;
            }
          }
          if (touchesNonAnchorRoad) continue;
        }

        const turning = prev >= 0 && (cc - prevC !== dc || cr - prevR !== dr);
        const onCoast = lakeAdj(nc, nr);
        const stepCost = 1 + (turning ? 0.55 : 0) + (onCoast ? 0 : 1.45);
        const nextCost = bestCost[cur] + stepCost;
        if (nextCost > 18) continue;
        if (nextCost < bestCost[ni]) {
          bestCost[ni] = nextCost;
          parent[ni] = cur;
          open.push(ni);
        }
      }
    }
    return null;
  };

  const shoreStops: Array<[number, number]> = [];
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      const i = idxOf(c, r);
      if (!isDrivableRoadType(roadGrid[i]) || drivableDeg(c, r) !== 1) continue;
      const nearLake = CARDINAL_DIRS.some(([dc, dr]) => {
        const nc = c + dc;
        const nr = r + dr;
        return inBounds(nc, nr) && isWater[idxOf(nc, nr)] && waterKind[idxOf(nc, nr)] === 'lake';
      });
      if (nearLake) shoreStops.push([c, r]);
    }
  }

  for (let a = 0; a < shoreStops.length; a++) {
    const [ac, ar] = shoreStops[a];
    if (drivableDeg(ac, ar) !== 1) continue;
    let bestPartner = -1;
    let bestDist = Infinity;
    for (let b = 0; b < shoreStops.length; b++) {
      if (a === b) continue;
      const [bc, br] = shoreStops[b];
      if (drivableDeg(bc, br) !== 1) continue;
      const d = Math.abs(ac - bc) + Math.abs(ar - br);
      if (d >= 3 && d <= 14 && d < bestDist) {
        bestDist = d;
        bestPartner = b;
      }
    }
    if (bestPartner < 0) continue;
    const [bc, br] = shoreStops[bestPartner];
    const route = findCoastalRoute(ac, ar, bc, br);
    if (route && route.length >= 3) {
      for (let k = 1; k < route.length - 1; k++) {
        const [rc, rr] = route[k];
        if (!wouldMake2x2Blob(rc, rr)) {
          roadGrid[idxOf(rc, rr)] = 'street';
        }
      }
    }
  }

  // Prune any dangling lake/water stubs before adding alleys/cul-de-sacs so blocks have clean edges
  const pruneOrphanedDryStubs = (allowValidCulDeSac: boolean) => {
    let changed = true;
    while (changed) {
      changed = false;
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const i = idxOf(c, r);
          const rt = roadGrid[i];
          if (!rt) continue;
          if (rt === 'alley' || rt === 'footpath') {
            if (totalRoadDeg(c, r) <= 1) {
              roadGrid[i] = null;
              culDeSacGrid[i] = 0;
              changed = true;
            }
            continue;
          }
          const deg = drivableDeg(c, r);
          if (deg === 0) {
            roadGrid[i] = null;
            culDeSacGrid[i] = 0;
            changed = true;
            continue;
          }
          if (deg === 1) {
            if (isBorderExit(c, r)) continue;
            if (allowValidCulDeSac && rt === 'street' && culDeSacGrid[i] === 1 && !isBorder(c, r)) continue;
            roadGrid[i] = null;
            culDeSacGrid[i] = 0;
            changed = true;
          }
        }
      }
    }
  };
  pruneOrphanedDryStubs(false);

  /* ---- Step 4A: Mid-Block Through-Alleys (Street-to-Street Only) ---- */
  const allCols = Array.from(new Set([...artColList, ...strColList])).sort((a, b) => a - b);
  const allRows = Array.from(new Set([...artRowList, ...strRowList])).sort((a, b) => a - b);
  const alleyHashSeed = mixSeed(citySeed + 701);

  const canAttachJunctionAt = (c: number, r: number): boolean => {
    if (!inBounds(c, r)) return false;
    const rt = roadGrid[idxOf(c, r)];
    if (rt !== 'street' && rt !== 'arterial') return false;
    if (totalRoadDeg(c, r) !== 2) return false;
    // Must stay >= 2 tiles clear of any existing intersection
    for (const [dc, dr] of CARDINAL_DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (inBounds(nc, nr) && roadGrid[idxOf(nc, nr)] && totalRoadDeg(nc, nr) >= 3) {
        return false;
      }
    }
    return true;
  };

  for (let ri = 0; ri < allRows.length - 1; ri++) {
    for (let ci = 0; ci < allCols.length - 1; ci++) {
      const cA = allCols[ci];
      const cB = allCols[ci + 1];
      const rA = allRows[ri];
      const rB = allRows[ri + 1];
      const wSpan = cB - cA;
      const hSpan = rB - rA;

      const tryHorizontal = wSpan >= 3 && wSpan <= 5 && hSpan >= 4;
      const tryVertical = hSpan >= 3 && hSpan <= 5 && wSpan >= 4;
      if (!tryHorizontal && !tryVertical) continue;
      if (hash2d(alleyHashSeed, cA, rA) > alleyChance * 0.9) continue;

      const preferHoriz = tryHorizontal && (!tryVertical || hash2d(alleyHashSeed + 31, cA, rA) < 0.5);

      if (preferHoriz) {
        const rM = rA + Math.floor(hSpan / 2);
        if (rM - rA < 2 || rB - rM < 2) continue;
        if (!canAttachJunctionAt(cA, rM) || !canAttachJunctionAt(cB, rM)) continue;
        let ok = true;
        let denseCount = 0;
        for (let c = cA + 1; c < cB; c++) {
          const i = idxOf(c, rM);
          if (isWater[i] || roadGrid[i]) {
            ok = false;
            break;
          }
          // Keep alley interior 1 tile clear of parallel roads or perpendicular alley junctions
          if (roadGrid[idxOf(c, rM - 1)] || roadGrid[idxOf(c, rM + 1)]) {
            ok = false;
            break;
          }
          const z = zoneGrid[i];
          if (z === 'projects' || z === 'hood' || z === 'commercial' || z === 'downtown' || z === 'industrial') {
            denseCount++;
          }
        }
        if (ok && denseCount >= Math.max(1, Math.floor((wSpan - 1) * 0.6))) {
          for (let c = cA + 1; c < cB; c++) roadGrid[idxOf(c, rM)] = 'alley';
        }
      } else {
        const cM = cA + Math.floor(wSpan / 2);
        if (cM - cA < 2 || cB - cM < 2) continue;
        if (!canAttachJunctionAt(cM, rA) || !canAttachJunctionAt(cM, rB)) continue;
        let ok = true;
        let denseCount = 0;
        for (let r = rA + 1; r < rB; r++) {
          const i = idxOf(cM, r);
          if (isWater[i] || roadGrid[i]) {
            ok = false;
            break;
          }
          if (roadGrid[idxOf(cM - 1, r)] || roadGrid[idxOf(cM + 1, r)]) {
            ok = false;
            break;
          }
          const z = zoneGrid[i];
          if (z === 'projects' || z === 'hood' || z === 'commercial' || z === 'downtown' || z === 'industrial') {
            denseCount++;
          }
        }
        if (ok && denseCount >= Math.max(1, Math.floor((hSpan - 1) * 0.6))) {
          for (let r = rA + 1; r < rB; r++) roadGrid[idxOf(cM, r)] = 'alley';
        }
      }
    }
  }

  /* ---- Step 4B: Intentional Interior Cul-de-Sacs (Suburbs / Quiet Blocks) ---- */
  const culCandidates: Array<{ hc: number; hr: number; dc: number; dr: number; score: number }> = [];
  for (let hr = 2; hr < N - 2; hr++) {
    for (let hc = 2; hc < N - 2; hc++) {
      const hi = idxOf(hc, hr);
      if (roadGrid[hi] !== 'street') continue;
      if (!canAttachJunctionAt(hc, hr)) continue;

      for (const [dc, dr] of CARDINAL_DIRS) {
        const c1 = hc + dc;
        const r1 = hr + dr;
        const c2 = hc + dc * 2;
        const r2 = hr + dr * 2;
        if (c1 < 1 || r1 < 1 || c1 >= N - 1 || r1 >= N - 1) continue;
        if (c2 < 1 || r2 < 1 || c2 >= N - 1 || r2 >= N - 1) continue;
        const i1 = idxOf(c1, r1);
        const i2 = idxOf(c2, r2);
        if (isWater[i1] || isWater[i2] || roadGrid[i1] || roadGrid[i2]) continue;

        // Require buffer around cul-de-sac bulb so tip never crowds another road or lake
        let clear = true;
        for (const [ac, ar] of CARDINAL_DIRS) {
          const nc1 = c1 + ac;
          const nr1 = r1 + ar;
          if (inBounds(nc1, nr1)) {
            const ni1 = idxOf(nc1, nr1);
            if (ni1 !== hi && ni1 !== i2 && (roadGrid[ni1] || isWater[ni1])) {
              clear = false;
              break;
            }
          }
          const nc2 = c2 + ac;
          const nr2 = r2 + ar;
          if (inBounds(nc2, nr2)) {
            const ni2 = idxOf(nc2, nr2);
            if (ni2 !== i1 && (roadGrid[ni2] || isWater[ni2])) {
              clear = false;
              break;
            }
          }
        }
        if (!clear) continue;

        const z1 = zoneGrid[i1];
        const z2 = zoneGrid[i2];
        const zScore =
          z1 === 'suburbs' || z2 === 'suburbs'
            ? 4.0
            : z1 === 'hood' || z2 === 'hood'
              ? 2.2
              : z1 === 'waterfront' || z2 === 'waterfront'
                ? 1.5
                : z1 === 'park' || z2 === 'park'
                  ? -4.0
                  : 0.4;
        if (zScore < 0) continue;

        culCandidates.push({
          hc,
          hr,
          dc,
          dr,
          score: zScore + hash2d(citySeed + 1103, c2, r2) * 2.0,
        });
      }
    }
  }

  culCandidates.sort((a, b) => b.score - a.score);
  const placedCulTips: Array<[number, number]> = [];
  const maxCuls = settlementKind === 'town' ? 2 : 5;
  for (const cand of culCandidates) {
    if (placedCulTips.length >= maxCuls) break;
    const c1 = cand.hc + cand.dc;
    const r1 = cand.hr + cand.dr;
    const c2 = cand.hc + cand.dc * 2;
    const r2 = cand.hr + cand.dr * 2;
    if (!canAttachJunctionAt(cand.hc, cand.hr)) continue;
    if (roadGrid[idxOf(c1, r1)] || roadGrid[idxOf(c2, r2)]) continue;
    if (placedCulTips.some(([tc, tr]) => Math.abs(tc - c2) + Math.abs(tr - r2) < 5)) continue;
    // Re-check buffer against previously placed cul-de-sacs
    let bufferOk = true;
    for (const [ac, ar] of CARDINAL_DIRS) {
      if (roadGrid[idxOf(c1 + ac, r1 + ar)] && !(c1 + ac === cand.hc && r1 + ar === cand.hr)) bufferOk = false;
      if (roadGrid[idxOf(c2 + ac, r2 + ar)]) bufferOk = false;
    }
    if (!bufferOk) continue;

    roadGrid[idxOf(c1, r1)] = 'street';
    roadGrid[idxOf(c2, r2)] = 'street';
    culDeSacGrid[idxOf(c2, r2)] = 1;
    placedCulTips.push([c2, r2]);
  }

  /* ---- Step 4C: Continuous Park Footpaths (No Isolated Stubs) ---- */
  for (let ri = 0; ri < allRows.length - 1; ri++) {
    for (let ci = 0; ci < allCols.length - 1; ci++) {
      const cA = allCols[ci];
      const cB = allCols[ci + 1];
      const rA = allRows[ri];
      const rB = allRows[ri + 1];
      if (cB - cA < 3 || rB - rA < 4) continue;
      const rM = rA + Math.floor((rB - rA) / 2);
      if (rM - rA < 2 || rB - rM < 2) continue;
      if (!canAttachJunctionAt(cA, rM) || !canAttachJunctionAt(cB, rM)) continue;
      let allParkDry = true;
      for (let c = cA + 1; c < cB; c++) {
        const i = idxOf(c, rM);
        if (isWater[i] || roadGrid[i] || zoneGrid[i] !== 'park') {
          allParkDry = false;
          break;
        }
        if (roadGrid[idxOf(c, rM - 1)] || roadGrid[idxOf(c, rM + 1)]) {
          allParkDry = false;
          break;
        }
      }
      if (allParkDry) {
        for (let c = cA + 1; c < cB; c++) roadGrid[idxOf(c, rM)] = 'footpath';
      }
    }
  }

  /* ---- Step 5: Validation, Connectivity & Cleanup Pass ---- */
  const drivableComponents = (): Array<Array<[number, number]>> => {
    const seen = new Uint8Array(N * N);
    const comps: Array<Array<[number, number]>> = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const startI = idxOf(c, r);
        if (seen[startI] || !isDrivableRoadType(roadGrid[startI])) continue;
        const comp: Array<[number, number]> = [];
        const q: Array<[number, number]> = [[c, r]];
        seen[startI] = 1;
        let head = 0;
        while (head < q.length) {
          const [cc, cr] = q[head++];
          comp.push([cc, cr]);
          for (const [dc, dr] of CARDINAL_DIRS) {
            const nc = cc + dc;
            const nr = cr + dr;
            if (!inBounds(nc, nr)) continue;
            const ni = idxOf(nc, nr);
            if (seen[ni] || !isDrivableRoadType(roadGrid[ni])) continue;
            seen[ni] = 1;
            q.push([nc, nr]);
          }
        }
        comps.push(comp);
      }
    }
    comps.sort((a, b) => b.length - a.length);
    return comps;
  };

  // Strip any adjacent junctions involving alleys/footpaths cleanly
  let adjClean = true;
  while (adjClean) {
    adjClean = false;
    for (let r = 1; r < N - 1; r++) {
      for (let c = 1; c < N - 1; c++) {
        const i = idxOf(c, r);
        const rt = roadGrid[i];
        if (rt !== 'alley' && rt !== 'footpath') continue;
        const touchesInvalidJunction = CARDINAL_DIRS.some(([dc, dr]) => {
          const nc = c + dc;
          const nr = r + dr;
          if (!inBounds(nc, nr) || !isDrivableRoadType(roadGrid[idxOf(nc, nr)])) return false;
          if (totalRoadDeg(nc, nr) < 3) return false;
          return CARDINAL_DIRS.some(([ac, ar]) => {
            const jc = nc + ac;
            const jr = nr + ar;
            return inBounds(jc, jr) && roadGrid[idxOf(jc, jr)] && totalRoadDeg(jc, jr) >= 3;
          });
        });
        if (touchesInvalidJunction) {
          roadGrid[i] = null;
          adjClean = true;
        }
      }
    }
    pruneOrphanedDryStubs(true);
  }

  // Enforce single connected drivable road component using dry connectors or valid 1..3-tile river bridges
  for (let pass = 0; pass < 6; pass++) {
    const comps = drivableComponents();
    if (comps.length <= 1) break;
    const mainSet = new Set(comps[0].map(([c, r]) => idxOf(c, r)));
    const sec = comps[1];
    const secSet = new Set(sec.map(([c, r]) => idxOf(c, r)));

    // Try straight orthogonal connection along row or col between secondary and main
    let linked = false;
    let bestSpan: { axis: 'row' | 'col'; fixed: number; start: number; end: number; cost: number } | null = null;

    for (const [sc, sr] of sec) {
      for (const axis of ['row', 'col'] as const) {
        const fixed = axis === 'row' ? sr : sc;
        const startCoord = axis === 'row' ? sc : sr;
        for (const stepDir of [-1, 1] as const) {
          let cur = startCoord + stepDir;
          let steps = 0;
          let riverRun = 0;
          let valid = true;
          while (cur >= 1 && cur < N - 1 && steps <= 10) {
            const cc = axis === 'row' ? cur : fixed;
            const cr = axis === 'row' ? fixed : cur;
            const ci = idxOf(cc, cr);
            if (mainSet.has(ci)) {
              const s = Math.min(startCoord, cur) + 1;
              const e = Math.max(startCoord, cur) - 1;
              if (steps >= 1 && (!bestSpan || steps < bestSpan.cost)) {
                bestSpan = { axis, fixed, start: s, end: e, cost: steps };
              }
              break;
            }
            if (secSet.has(ci)) {
              valid = false;
              break;
            }
            if (isWater[ci]) {
              if (waterKind[ci] !== 'river') {
                valid = false;
                break;
              }
              riverRun++;
              if (riverRun > 3) {
                valid = false;
                break;
              }
            } else {
              riverRun = 0;
            }
            cur += stepDir;
            steps++;
          }
          if (!valid) continue;
        }
      }
    }

    if (bestSpan) {
      // Verify any river sub-runs inside bestSpan are genuine narrow bridgeable river crossings
      let spanOk = true;
      let k = bestSpan.start;
      while (k <= bestSpan.end) {
        const cc = bestSpan.axis === 'row' ? k : bestSpan.fixed;
        const cr = bestSpan.axis === 'row' ? bestSpan.fixed : k;
        if (isWater[idxOf(cc, cr)]) {
          const wStart = k;
          while (k + 1 <= bestSpan.end) {
            const nc = bestSpan.axis === 'row' ? k + 1 : bestSpan.fixed;
            const nr = bestSpan.axis === 'row' ? bestSpan.fixed : k + 1;
            if (!isWater[idxOf(nc, nr)]) break;
            k++;
          }
          if (!canBridgeRiverSpan(bestSpan.axis, bestSpan.fixed, wStart, k)) {
            spanOk = false;
            break;
          }
        }
        k++;
      }

      if (spanOk) {
        for (let p = bestSpan.start; p <= bestSpan.end; p++) {
          const cc = bestSpan.axis === 'row' ? p : bestSpan.fixed;
          const cr = bestSpan.axis === 'row' ? bestSpan.fixed : p;
          const ci = idxOf(cc, cr);
          roadGrid[ci] = isWater[ci] ? 'bridge' : 'street';
          culDeSacGrid[ci] = 0;
        }
        linked = true;
      }
    }

    if (!linked) {
      // Isolated pocket separated by wide lake/ocean: remove unbridgeable orphan road tiles
      for (const [sc, sr] of sec) {
        const si = idxOf(sc, sr);
        roadGrid[si] = null;
        culDeSacGrid[si] = 0;
      }
    }
  }

  // Final pass: eliminate any residual 2x2 drivable blobs, dangling bridges, and sync culDeSacGrid
  for (let r = 0; r < N - 1; r++) {
    for (let c = 0; c < N - 1; c++) {
      const quad = [idxOf(c, r), idxOf(c + 1, r), idxOf(c, r + 1), idxOf(c + 1, r + 1)];
      if (quad.every((qi) => isDrivableRoadType(roadGrid[qi]))) {
        // Drop the lowest-priority non-bridge tile in the quad
        const candidate = quad.find((qi) => roadGrid[qi] === 'street') ?? quad.find((qi) => roadGrid[qi] === 'arterial');
        if (candidate !== undefined) {
          roadGrid[candidate] = null;
          culDeSacGrid[candidate] = 0;
        }
      }
    }
  }

  // Clear unanchored bridges on water edges
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      if (roadGrid[i] === 'bridge' && (!isWater[i] || waterKind[i] !== 'river' || drivableDeg(c, r) < 2)) {
        roadGrid[i] = null;
      }
    }
  }

  pruneOrphanedDryStubs(true);

  // If the largest component doesn't have at least one drivable road on tiny water-heavy seeds, fall back cleanly
  if (landCoords.length > 0 && roadGrid.every((r) => !isDrivableRoadType(r))) {
    const [lc, lr] = landCoords[Math.floor(landCoords.length / 2)];
    roadGrid[idxOf(lc, lr)] = 'street';
  }

  // Sync final cul-de-sac flags strictly to interior deg-1 'street' tips (never borders, bridges, or arterials)
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const isValidInteriorTip =
        roadGrid[i] === 'street' &&
        !isBorder(c, r) &&
        drivableDeg(c, r) === 1 &&
        culDeSacGrid[i] === 1;
      culDeSacGrid[i] = isValidInteriorTip ? 1 : 0;
    }
  }

  return { roadGrid, culDeSacGrid };
}

/* ============================================================================
   5-PASS PROCEDURAL CITY PIPELINE
   ============================================================================ */

export function generateProceduralCity(
  citySeed: number,
  gridSize = GRID_SIZE,
  activeGangIds?: GangId[],
  options?: GenerateCityOptions
): GeneratedCity {
  const rng = createSeededRng(citySeed);
  const N = gridSize;
  const idxOf = (c: number, r: number) => r * N + c;
  const customCityPools = loadCustomPacks().cityPools;

  // Per-seed architectural mood knobs
  const towerDensity = 0.34 + rng() * 0.32;
  const alleyChance = 0.32 + rng() * 0.30;
  const lot2x1Chance = 0.30 + rng() * 0.24;
  const lot1x2Chance = 0.25 + rng() * 0.22;

  // Working buffers
  const isWater = new Uint8Array(N * N);
  const waterKind: Array<'river' | 'lake' | 'pond' | null> = new Array(N * N).fill(null);
  const elevation = new Float32Array(N * N);
  const districtIdx = new Int16Array(N * N).fill(-1);
  const zoneGrid: ZoneType[] = new Array(N * N).fill('hood');
  const roadGrid: Array<RoadType | null> = new Array(N * N).fill(null);

  /* ---------------- PASS 1: NATURAL GEOGRAPHY & WATER ---------------- */
  const { archetype, bayCol, bayRow } = carveWaterGeography(
    citySeed,
    N,
    rng,
    isWater,
    waterKind,
    elevation,
    options?.forceDry ? undefined : options?.neighborWaterEdges,
    options?.forceDry ? undefined : options?.edgeWaterProfiles,
    { forceDry: options?.forceDry, preferredGeography: options?.preferredGeography }
  );
  const hasAnyWaterTile = isWater.some((v) => v === 1);
  const isDryCity = Boolean(options?.forceDry || !hasAnyWaterTile);

  const riverPool = resolveNamePool(WATER_NAMES_RIVER, customCityPools.waterNames, customCityPools.mode);
  const bayPool = resolveNamePool(WATER_NAMES_BAY, customCityPools.waterNames, customCityPools.mode);
  const pondPool = resolveNamePool(WATER_NAMES_POND, customCityPools.waterNames, customCityPools.mode);
  const riverName = isDryCity ? '' : pick(riverPool, rng);
  const bayName = isDryCity ? '' : pick(bayPool, rng);
  const pondName = isDryCity ? '' : pick(pondPool, rng);

  // Collect all dry land tiles for randomized seeding
  const landCoords: Array<[number, number]> = [];
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      if (!isWater[idxOf(c, r)]) landCoords.push([c, r]);
    }
  }

  /* ---------------- PASS 2: FULLY RANDOMIZED DISTRICT SEEDING ---------------- */
  interface PlacedSeed {
    id: string;
    name: string;
    zoneType: ZoneType;
    weight: number;
    seedCol: number;
    seedRow: number;
  }

  const usedDistrictNames = new Set<string>();
  const shuffledCustomDistricts =
    customCityPools.districtNames.length > 0 ? shuffle([...customCityPools.districtNames], rng) : [];
  let customDistrictCursor = 0;

  const makeDistrictName = (z: ZoneType): string => {
    if (customCityPools.mode === 'override' && shuffledCustomDistricts.length > 0) {
      while (customDistrictCursor < shuffledCustomDistricts.length) {
        const pickCustom = shuffledCustomDistricts[customDistrictCursor++];
        if (!usedDistrictNames.has(pickCustom)) {
          usedDistrictNames.add(pickCustom);
          return pickCustom;
        }
      }
    } else if (shuffledCustomDistricts.length > 0 && customDistrictCursor < shuffledCustomDistricts.length && rng() < 0.6) {
      const pickCustom = shuffledCustomDistricts[customDistrictCursor++];
      if (!usedDistrictNames.has(pickCustom)) {
        usedDistrictNames.add(pickCustom);
        return pickCustom;
      }
    }
    const prefs = DISTRICT_PREFIXES[z];
    const suffs = DISTRICT_SUFFIXES[z];
    for (let tries = 0; tries < 25; tries++) {
      const candidate = `${pick(prefs, rng)} ${pick(suffs, rng)}`;
      if (!usedDistrictNames.has(candidate)) {
        usedDistrictNames.add(candidate);
        return candidate;
      }
    }
    return `${pick(prefs, rng)} ${z.charAt(0).toUpperCase() + z.slice(1)}`;
  };

  // Randomized district quota (always keeps all playable biomes represented!)
  const zoneSequence: ZoneType[] = [
    'downtown',
    'downtown',
    'commercial',
    'commercial',
    'projects',
    'projects',
    'hood',
    'hood',
    'industrial',
    'suburbs',
    'suburbs',
    'park',
  ];
  if (rng() < 0.55) zoneSequence.push(pick(['industrial', 'park', 'hood'] as ZoneType[], rng));

  const seeds: PlacedSeed[] = [];
  const sampleBestCandidate = (
    scoreFn: (c: number, r: number) => number,
    samples = 28
  ): [number, number] => {
    if (landCoords.length === 0) return [Math.floor(N / 2), Math.floor(N / 2)];
    let bestCoord = pick(landCoords, rng);
    let bestScore = -Infinity;
    for (let k = 0; k < samples; k++) {
      const [c, r] = pick(landCoords, rng);
      const score = scoreFn(c, r);
      if (score > bestScore) {
        bestScore = score;
        bestCoord = [c, r];
      }
    }
    return bestCoord;
  };

  const touchesWaterAt = (c: number, r: number, radius = 2): boolean => {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc >= 0 && nc < N && nr >= 0 && nr < N && isWater[idxOf(nc, nr)]) return true;
      }
    }
    return false;
  };

  // Randomize anchor rotation/location for the city center each seed
  const coreColBias = Math.round(N * (0.24 + rng() * 0.52));
  const coreRowBias = Math.round(N * (0.24 + rng() * 0.52));

  for (let zi = 0; zi < zoneSequence.length; zi++) {
    const z = zoneSequence[zi];
    const [sc, sr] = sampleBestCandidate((c, r) => {
      // Base spacing from existing seeds
      let minDist = Infinity;
      for (const s of seeds) {
        const d = Math.hypot(c - s.seedCol, r - s.seedRow);
        if (d < minDist) minDist = d;
      }
      if (!Number.isFinite(minDist)) minDist = 12;

      let score = minDist * 1.15 + rng() * 2.2;
      const dtSeeds = seeds.filter((s) => s.zoneType === 'downtown');
      const indSeeds = seeds.filter((s) => s.zoneType === 'industrial');
      const edgeDist = Math.min(c, r, N - 1 - c, N - 1 - r);

      if (z === 'downtown') {
        if (dtSeeds.length === 0) {
          score -= Math.hypot(c - coreColBias, r - coreRowBias) * 0.9;
        } else {
          // Keep 2nd downtown near the 1st downtown (3..6 tiles)
          const d0 = Math.hypot(c - dtSeeds[0].seedCol, r - dtSeeds[0].seedRow);
          score -= Math.abs(d0 - 4.5) * 1.4;
        }
      } else if (z === 'commercial') {
        if (dtSeeds.length > 0) {
          const dCore = Math.hypot(c - dtSeeds[0].seedCol, r - dtSeeds[0].seedRow);
          score -= Math.abs(dCore - 6.5) * 0.7;
        }
      } else if (z === 'industrial') {
        // Industrial likes waterfront access or outer edges, away from suburbs/core
        if (touchesWaterAt(c, r, 2)) score += 3.0;
        score += (N * 0.25 - edgeDist) * 0.45;
        if (dtSeeds.length > 0) {
          score += Math.min(8, Math.hypot(c - dtSeeds[0].seedCol, r - dtSeeds[0].seedRow)) * 0.35;
        }
      } else if (z === 'suburbs') {
        // Suburbs prefer outer rings and stay away from industrial
        score += (N * 0.3 - edgeDist) * 0.65;
        for (const ind of indSeeds) {
          score += Math.min(10, Math.hypot(c - ind.seedCol, r - ind.seedRow)) * 0.4;
        }
      } else if (z === 'park') {
        // Parks like slightly elevated or scenic inland tiles
        score += elevation[idxOf(c, r)] * 2.5;
      } else if (z === 'projects' || z === 'hood') {
        // Urban residential clusters sit comfortably near commercial/industrial access
        if (touchesWaterAt(c, r, 1)) score += 0.6;
      }

      return score;
    }, 36);

    const weight =
      z === 'downtown'
        ? 0.96 + rng() * 0.22
        : z === 'park'
          ? 0.78 + rng() * 0.22
          : z === 'commercial'
            ? 0.94 + rng() * 0.24
            : 0.88 + rng() * 0.26;

    seeds.push({
      id: `dist_${z}_${zi + 1}`,
      name: makeDistrictName(z),
      zoneType: z,
      weight,
      seedCol: sc,
      seedRow: sr,
    });
  }

  // Waterfront Docks descriptor (claimed dynamically along water borders)
  const waterfrontDistrictIndex = seeds.length;
  const allDistrictDefs: PlacedSeed[] = [
    ...seeds,
    {
      id: 'dist_waterfront_docks',
      name: makeDistrictName('waterfront'),
      zoneType: 'waterfront',
      weight: 1,
      seedCol: clamp(bayCol, 1, N - 2),
      seedRow: clamp(bayRow, 1, N - 2),
    },
  ];

  // Organic warped Voronoi assignment
  const warpSeed = mixSeed(citySeed + 313);
  const warpStrength = 1.9 + rng() * 1.4;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const warp = (fbm2d(warpSeed, c * 0.22, r * 0.22) - 0.5) * warpStrength;
      let bestIdx = 0;
      let bestScore = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const d = Math.hypot(c - seeds[s].seedCol, r - seeds[s].seedRow) / seeds[s].weight + warp * 0.38;
        if (d < bestScore) {
          bestScore = d;
          bestIdx = s;
        }
      }
      districtIdx[i] = bestIdx;
      zoneGrid[i] = seeds[bestIdx].zoneType;
    }
  }

  // Smooth district borders (2 cellular majority passes on land)
  for (let pass = 0; pass < 2; pass++) {
    const copy = new Int16Array(districtIdx);
    for (let r = 1; r < N - 1; r++) {
      for (let c = 1; c < N - 1; c++) {
        const i = idxOf(c, r);
        if (isWater[i]) continue;
        const counts = new Map<number, number>();
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const ni = idxOf(c + dc, r + dr);
            if (isWater[ni]) continue;
            const dId = copy[ni];
            counts.set(dId, (counts.get(dId) ?? 0) + (dc === 0 && dr === 0 ? 1.5 : 1));
          }
        }
        let topId = copy[i];
        let topCnt = -1;
        for (const [k, cnt] of counts.entries()) {
          if (cnt > topCnt) {
            topCnt = cnt;
            topId = k;
          }
        }
        districtIdx[i] = topId;
        zoneGrid[i] = allDistrictDefs[topId].zoneType;
      }
    }
  }

  // Waterfront / Docks auto-placement along land-water edges (skip on pure dry cities)
  if (hasAnyWaterTile && !isDryCity) {
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        if (isWater[i]) continue;
        const touchesWater =
          (c > 0 && isWater[idxOf(c - 1, r)]) ||
          (c < N - 1 && isWater[idxOf(c + 1, r)]) ||
          (r > 0 && isWater[idxOf(c, r - 1)]) ||
          (r < N - 1 && isWater[idxOf(c, r + 1)]);
        if (!touchesWater) continue;
        const z = zoneGrid[i];
        if (z === 'industrial' || z === 'commercial' || z === 'hood' || z === 'projects') {
          districtIdx[i] = waterfrontDistrictIndex;
          zoneGrid[i] = 'waterfront';
        }
      }
    }

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        if (isWater[i]) {
          zoneGrid[i] = 'waterfront';
          districtIdx[i] = waterfrontDistrictIndex;
        }
      }
    }
  }

  // Scenic pond inside a park district (skip on dry inland cities)
  let pondPlaced = isDryCity;
  const parkTiles: Array<[number, number]> = [];
  if (!isDryCity) {
    for (let r = 2; r < N - 2; r++) {
      for (let c = 2; c < N - 2; c++) {
        if (!isWater[idxOf(c, r)] && zoneGrid[idxOf(c, r)] === 'park') parkTiles.push([c, r]);
      }
    }
  }
  for (const [c, r] of shuffle(parkTiles, rng)) {
    if (pondPlaced) break;
    const i = idxOf(c, r);
    const allPark =
      zoneGrid[idxOf(c + 1, r)] === 'park' &&
      zoneGrid[idxOf(c, r + 1)] === 'park' &&
      zoneGrid[idxOf(c + 1, r + 1)] === 'park';
    if (allPark) {
      isWater[i] = 1;
      waterKind[i] = 'pond';
      zoneGrid[i] = 'park';
      if (rng() < 0.8) {
        const right = idxOf(c + 1, r);
        isWater[right] = 1;
        waterKind[right] = 'pond';
        zoneGrid[right] = 'park';
      }
      if (rng() < 0.4) {
        const down = idxOf(c, r + 1);
        isWater[down] = 1;
        waterKind[down] = 'pond';
        zoneGrid[down] = 'park';
      }
      pondPlaced = true;
    }
  }

  /* ---------------- PASS 3: BLOCK-FIRST URBAN ROAD & TRANSIT HIERARCHY ---------------- */
  const preSettlementKind = options?.settlementKind ?? 'city';
  const majorCols = seeds
    .filter((s) => s.zoneType === 'downtown' || s.zoneType === 'commercial' || s.zoneType === 'projects')
    .map((s) => s.seedCol);
  const majorRows = seeds
    .filter((s) => s.zoneType === 'downtown' || s.zoneType === 'commercial' || s.zoneType === 'projects')
    .map((s) => s.seedRow);

  const urbanRoadPlan = planUrbanRoadNetwork({
    N,
    rng,
    citySeed,
    settlementKind: preSettlementKind,
    archetype,
    alleyChance,
    isWater,
    waterKind,
    zoneGrid,
    majorCols,
    majorRows,
    landCoords,
  });

  for (let i = 0; i < N * N; i++) {
    roadGrid[i] = urbanRoadPlan.roadGrid[i];
  }
  const culDeSacGrid = urbanRoadPlan.culDeSacGrid;

  const hasCulDeSacOrIntersection = (c: number, r: number): boolean => {
    const i = idxOf(c, r);
    if (culDeSacGrid[i]) return true;
    const isCulStem = CARDINAL_DIRS.some(([dc, dr]) => {
      const nc = c + dc;
      const nr = r + dr;
      return nc >= 0 && nr >= 0 && nc < N && nr < N && culDeSacGrid[idxOf(nc, nr)] === 1;
    });
    if (isCulStem) return true;
    let deg = 0;
    for (const [dc, dr] of CARDINAL_DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc >= 0 && nr >= 0 && nc < N && nr < N && isDrivableRoadType(roadGrid[idxOf(nc, nr)])) {
        deg++;
      }
    }
    return deg >= 3;
  };

  /* ---------------- PASS 3.5: PRE-LOT PROCEDURAL RAIL RIGHT-OF-WAY ---------------- */
  const railPlan = planRailCorridor(
    N,
    rng,
    (c, r) => {
      const i = idxOf(c, r);
      const rt = roadGrid[i];
      return {
        isWater: Boolean(isWater[i]),
        isRoad: Boolean(rt && rt !== 'alley' && rt !== 'footpath'),
        roadType: rt,
        zone: zoneGrid[i],
        isProtected: hasCulDeSacOrIntersection(c, r),
      };
    },
    {
      archetype,
      settlementKind: preSettlementKind,
      forceRail: options?.forceRail ?? null,
      pinnedRailLine: options?.pinnedRailLine,
      edgeRailHint: options?.edgeRailHint ?? null,
      districtNameAt: (c, r) => allDistrictDefs[districtIdx[idxOf(c, r)]]?.name ?? 'District',
    }
  );

  const railWaypointGrid: Array<RailWaypoint | null> = new Array(N * N).fill(null);
  const railStopGrid: Array<{ poi: 'transit_hub' | 'rail_stop'; facing: RailEdge; label: string } | null> = new Array(N * N).fill(null);
  if (railPlan) {
    let railClearedAlleyOrPath = false;
    for (const wp of railPlan.waypoints) {
      const i = idxOf(wp.col, wp.row);
      railWaypointGrid[i] = wp;
      if (roadGrid[i] === 'alley' || roadGrid[i] === 'footpath') {
        roadGrid[i] = null;
        railClearedAlleyOrPath = true;
      }
    }
    for (const st of railPlan.stations) {
      const i = idxOf(st.col, st.row);
      railStopGrid[i] = { poi: st.isMain ? 'transit_hub' : 'rail_stop', facing: st.facing, label: st.label };
      if (roadGrid[i] === 'alley' || roadGrid[i] === 'footpath') {
        roadGrid[i] = null;
        railClearedAlleyOrPath = true;
      }
    }
    if (railClearedAlleyOrPath) {
      let pruned = true;
      while (pruned) {
        pruned = false;
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const i = idxOf(c, r);
            const rt = roadGrid[i];
            if (rt !== 'alley' && rt !== 'footpath') continue;
            let deg = 0;
            for (const [dc, dr] of CARDINAL_DIRS) {
              const nc = c + dc;
              const nr = r + dr;
              if (nc >= 0 && nr >= 0 && nc < N && nr < N && roadGrid[idxOf(nc, nr)]) deg++;
            }
            if (deg <= 1) {
              roadGrid[i] = null;
              pruned = true;
            }
          }
        }
      }
    }
  }

  // Open-water adjacency must exclude road bridges over rivers and small park ponds
  const hasAdjacentOpenWater = (c: number, r: number): boolean => {
    for (const [dc, dr] of CARDINAL_DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue;
      const ni = idxOf(nc, nr);
      if (isWater[ni] === 1 && waterKind[ni] !== 'pond' && !roadGrid[ni]) return true;
    }
    return false;
  };

  // Demote any dry 'waterfront' tile whose only water neighbor became a bridge deck (or pond)
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      if (isWater[i] || zoneGrid[i] !== 'waterfront') continue;
      if (hasAdjacentOpenWater(c, r)) continue;
      let replacementIdx = -1;
      for (const [dc, dr] of CARDINAL_DIRS) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue;
        const ni = idxOf(nc, nr);
        if (!isWater[ni] && zoneGrid[ni] !== 'waterfront' && districtIdx[ni] >= 0 && districtIdx[ni] < seeds.length) {
          replacementIdx = districtIdx[ni];
          break;
        }
      }
      if (replacementIdx < 0) {
        let bestS = 0;
        let bestDist = Infinity;
        for (let s = 0; s < seeds.length; s++) {
          const d = Math.hypot(c - seeds[s].seedCol, r - seeds[s].seedRow);
          if (d < bestDist) {
            bestDist = d;
            bestS = s;
          }
        }
        replacementIdx = bestS;
      }
      districtIdx[i] = replacementIdx;
      zoneGrid[i] = allDistrictDefs[replacementIdx]?.zoneType ?? 'industrial';
    }
  }

  // Pick safe starting land coordinate AFTER roads and rail corridor are finalized
  const pickSafeStartLand = (): [number, number] => {
    for (const [c, r] of landCoords) {
      const i = idxOf(c, r);
      if (!isWater[i] && !roadGrid[i] && !railWaypointGrid[i] && !railStopGrid[i] && (zoneGrid[i] === 'projects' || zoneGrid[i] === 'hood')) {
        return [c, r];
      }
    }
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        if (!isWater[i] && !roadGrid[i] && !railWaypointGrid[i] && !railStopGrid[i]) return [c, r];
      }
    }
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        if (!isWater[i] && !roadGrid[i]) return [c, r];
      }
    }
    return landCoords[0] ?? [Math.floor(N / 2), Math.floor(N / 2)];
  };
  const startLand = pickSafeStartLand();

  /* ---------------- PASS 4: LOT SUBDIVISION & POI PLACEMENT ---------------- */
  const lotIdGrid: Array<string | undefined> = new Array(N * N).fill(undefined);
  const lotWGrid = new Uint8Array(N * N).fill(1);
  const lotHGrid = new Uint8Array(N * N).fill(1);
  const lotAnchorGrid = new Uint8Array(N * N).fill(1);

  const lot2x2Seed = mixSeed(citySeed + 907);
  const lot2x1Seed = mixSeed(citySeed + 941);
  const lot1x2Seed = mixSeed(citySeed + 977);
  let lotCounter = 1;

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      if (isWater[i] || roadGrid[i] || railWaypointGrid[i] || railStopGrid[i] || lotIdGrid[i]) continue;
      const z = zoneGrid[i];
      const canMulti =
        z === 'downtown' || z === 'industrial' || z === 'projects' || z === 'commercial' || z === 'park';

      const can2x2 =
        canMulti &&
        c + 1 < N &&
        r + 1 < N &&
        !isWater[idxOf(c + 1, r)] &&
        !isWater[idxOf(c, r + 1)] &&
        !isWater[idxOf(c + 1, r + 1)] &&
        !roadGrid[idxOf(c + 1, r)] &&
        !roadGrid[idxOf(c, r + 1)] &&
        !roadGrid[idxOf(c + 1, r + 1)] &&
        !railWaypointGrid[idxOf(c + 1, r)] &&
        !railWaypointGrid[idxOf(c, r + 1)] &&
        !railWaypointGrid[idxOf(c + 1, r + 1)] &&
        !railStopGrid[idxOf(c + 1, r)] &&
        !railStopGrid[idxOf(c, r + 1)] &&
        !railStopGrid[idxOf(c + 1, r + 1)] &&
        !lotIdGrid[idxOf(c + 1, r)] &&
        !lotIdGrid[idxOf(c, r + 1)] &&
        !lotIdGrid[idxOf(c + 1, r + 1)] &&
        zoneGrid[idxOf(c + 1, r)] === z &&
        zoneGrid[idxOf(c, r + 1)] === z &&
        zoneGrid[idxOf(c + 1, r + 1)] === z &&
        hash2d(lot2x2Seed, c, r) < (z === 'downtown' || z === 'industrial' ? towerDensity + 0.14 : towerDensity);

      if (can2x2) {
        const lid = `lot_${lotCounter++}`;
        const members = [idxOf(c, r), idxOf(c + 1, r), idxOf(c, r + 1), idxOf(c + 1, r + 1)];
        for (const mi of members) {
          lotIdGrid[mi] = lid;
          lotWGrid[mi] = 2;
          lotHGrid[mi] = 2;
          lotAnchorGrid[mi] = mi === i ? 1 : 0;
        }
        continue;
      }

      const can2x1 =
        c + 1 < N &&
        !isWater[idxOf(c + 1, r)] &&
        !roadGrid[idxOf(c + 1, r)] &&
        !railWaypointGrid[idxOf(c + 1, r)] &&
        !railStopGrid[idxOf(c + 1, r)] &&
        !lotIdGrid[idxOf(c + 1, r)] &&
        zoneGrid[idxOf(c + 1, r)] === z &&
        hash2d(lot2x1Seed, c, r) < lot2x1Chance;

      if (can2x1) {
        const lid = `lot_${lotCounter++}`;
        const right = idxOf(c + 1, r);
        lotIdGrid[i] = lid;
        lotWGrid[i] = 2;
        lotHGrid[i] = 1;
        lotAnchorGrid[i] = 1;
        lotIdGrid[right] = lid;
        lotWGrid[right] = 2;
        lotHGrid[right] = 1;
        lotAnchorGrid[right] = 0;
        continue;
      }

      const can1x2 =
        r + 1 < N &&
        !isWater[idxOf(c, r + 1)] &&
        !roadGrid[idxOf(c, r + 1)] &&
        !railWaypointGrid[idxOf(c, r + 1)] &&
        !railStopGrid[idxOf(c, r + 1)] &&
        !lotIdGrid[idxOf(c, r + 1)] &&
        zoneGrid[idxOf(c, r + 1)] === z &&
        hash2d(lot1x2Seed, c, r) < lot1x2Chance;

      if (can1x2) {
        const lid = `lot_${lotCounter++}`;
        const down = idxOf(c, r + 1);
        lotIdGrid[i] = lid;
        lotWGrid[i] = 1;
        lotHGrid[i] = 2;
        lotAnchorGrid[i] = 1;
        lotIdGrid[down] = lid;
        lotWGrid[down] = 1;
        lotHGrid[down] = 2;
        lotAnchorGrid[down] = 0;
        continue;
      }

      lotIdGrid[i] = `lot_${lotCounter++}`;
      lotWGrid[i] = 1;
      lotHGrid[i] = 1;
      lotAnchorGrid[i] = 1;
    }
  }

  // POI placement onto road-adjacent lots matching zone preferences
  const poiGrid: Array<PoiType | null> = new Array(N * N).fill(null);
  const railStopFacingGrid: Array<RailEdge | undefined> = new Array(N * N).fill(undefined);
  const railStopLabelGrid: Array<string | undefined> = new Array(N * N).fill(undefined);
  for (let i = 0; i < N * N; i++) {
    const st = railStopGrid[i];
    if (st) {
      poiGrid[i] = st.poi;
      railStopFacingGrid[i] = st.facing;
      railStopLabelGrid[i] = st.label;
    }
  }

  const hasAdjacentRoad = (c: number, r: number) =>
    (c > 0 && Boolean(roadGrid[idxOf(c - 1, r)])) ||
    (c < N - 1 && Boolean(roadGrid[idxOf(c + 1, r)])) ||
    (r > 0 && Boolean(roadGrid[idxOf(c, r - 1)])) ||
    (r < N - 1 && Boolean(roadGrid[idxOf(c, r + 1)]));

  const pickPoiSpot = (
    preferredZones: ZoneType[],
    preferRoadAdj = true,
    opts?: { requireOpenWater?: boolean }
  ): number => {
    const requireOpenWater = Boolean(opts?.requireOpenWater);
    const filterCandidates = (zones: ZoneType[] | null, reqRoad: boolean) => {
      const list: number[] = [];
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const i = idxOf(c, r);
          if (isWater[i] || roadGrid[i] || railWaypointGrid[i] || railStopGrid[i] || poiGrid[i]) continue;
          if (zones && !zones.includes(zoneGrid[i])) continue;
          if (reqRoad && !hasAdjacentRoad(c, r)) continue;
          if (requireOpenWater && !hasAdjacentOpenWater(c, r)) continue;
          list.push(i);
        }
      }
      return list;
    };

    for (const z of preferredZones) {
      const roadPool = filterCandidates([z], preferRoadAdj);
      if (roadPool.length > 0) return pick(roadPool, rng);
      const anyPool = filterCandidates([z], false);
      if (anyPool.length > 0) return pick(anyPool, rng);
    }
    if (requireOpenWater) {
      const anyOpenWaterRoad = filterCandidates(null, true);
      if (anyOpenWaterRoad.length > 0) return pick(anyOpenWaterRoad, rng);
      const anyOpenWater = filterCandidates(null, false);
      if (anyOpenWater.length > 0) return pick(anyOpenWater, rng);
      return -1;
    }
    const fallback = filterCandidates(
      ['commercial', 'hood', 'projects', 'downtown', 'industrial', 'suburbs', 'park', 'waterfront'],
      false
    );
    if (fallback.length > 0) return pick(fallback, rng);
    const anyLand = tilesIdxFallback();
    return anyLand >= 0 ? anyLand : idxOf(startLand[0], startLand[1]);
  };

  const tilesIdxFallback = (): number => {
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        if (!isWater[i] && !roadGrid[i] && !railWaypointGrid[i] && !railStopGrid[i] && !poiGrid[i]) return i;
      }
    }
    return -1;
  };

  const poiSchedule: Array<{ poi: PoiType; zones: ZoneType[] }> = [
    { poi: 'home', zones: ['projects', 'hood'] },
    { poi: 'corner', zones: ['projects', 'hood'] },
    { poi: 'court', zones: ['projects', 'park', 'hood'] },
    { poi: 'clinic', zones: ['commercial', 'hood'] },
    { poi: 'barber', zones: ['hood', 'commercial'] },
    { poi: 'diner', zones: ['commercial', 'hood'] },
    { poi: 'laundromat', zones: ['commercial', 'projects'] },
    { poi: 'autoshop', zones: ['commercial', 'industrial'] },
    { poi: 'pawn', zones: ['commercial', 'hood'] },
    { poi: 'liquor', zones: ['hood', 'commercial', 'projects'] },
    { poi: 'bar', zones: ['commercial', 'downtown'] },
    { poi: 'strip_club', zones: ['commercial', 'industrial', 'hood'] },
    { poi: 'nightclub', zones: ['downtown', 'commercial', 'waterfront'] },
    { poi: 'gas_station', zones: ['commercial', 'industrial'] },
    { poi: 'strip_mall', zones: ['commercial'] },
    { poi: 'stash_house', zones: ['projects', 'industrial', 'hood'] },
    { poi: 'gym', zones: ['hood', 'projects', 'commercial'] },
    { poi: 'warehouse', zones: ['industrial', 'waterfront'] },
    { poi: 'factory', zones: ['industrial'] },
    { poi: 'dock', zones: ['waterfront', 'industrial'] },
    { poi: 'precinct', zones: ['downtown', 'commercial'] },
    { poi: 'bank', zones: ['downtown'] },
    { poi: 'courthouse', zones: ['downtown'] },
    { poi: 'studio', zones: ['downtown', 'commercial'] },
    { poi: 'mansion', zones: ['suburbs'] },
    { poi: 'park', zones: ['park', 'suburbs'] },
    // Secondary district flavor POIs
    { poi: 'strip_club', zones: ['waterfront', 'commercial'] },
    { poi: 'nightclub', zones: ['commercial', 'downtown'] },
    { poi: 'diner', zones: ['downtown', 'projects'] },
    { poi: 'liquor', zones: ['projects', 'waterfront'] },
    { poi: 'corner', zones: ['hood', 'commercial'] },
    { poi: 'stash_house', zones: ['hood', 'waterfront'] },
    { poi: 'gas_station', zones: ['suburbs', 'downtown'] },
    { poi: 'factory', zones: ['industrial'] },
    { poi: 'dock', zones: ['waterfront'] },
    { poi: 'park', zones: ['park'] },
  ];

  for (const item of poiSchedule) {
    const chosenIdx = pickPoiSpot(item.zones, true, item.poi === 'dock' ? { requireOpenWater: true } : undefined);
    if (chosenIdx >= 0 && !poiGrid[chosenIdx]) {
      poiGrid[chosenIdx] = item.poi;
    }
  }

  /* ---------------- PASS 5: RANDOMIZED GANG TURF & METADATA ---------------- */
  const PROTECTED_POIS = new Set<PoiType>([
    'home',
    'precinct',
    'courthouse',
    'bank',
    'clinic',
    'park',
    'court',
    'mansion',
    'transit_hub',
    'rail_stop',
  ]);

  const isEligibleForGangTurf = (c: number, r: number): boolean => {
    const i = idxOf(c, r);
    if (isWater[i] || roadGrid[i] || railWaypointGrid[i] || railStopGrid[i]) return false;
    const poi = poiGrid[i];
    if (poi && PROTECTED_POIS.has(poi)) return false;
    const z = zoneGrid[i];
    if (z === 'suburbs' || z === 'park') return false;
    return true;
  };

  // Shuffle gang IDs so crews never lock into the same neighborhoods across seeds
  const baseGangIds: GangId[] =
    activeGangIds && activeGangIds.length > 0 ? activeGangIds : ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  const gangIds = shuffle<GangId>(baseGangIds, rng);
  const turfEligible: Array<[number, number]> = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (isEligibleForGangTurf(c, r)) turfEligible.push([c, r]);
    }
  }

  // Spread the 6 gang headquarters far apart using best-candidate spacing
  interface GangHq {
    id: GangId;
    col: number;
    row: number;
    strengthWeight: number;
    targetBias: ZoneType;
  }
  const gangHqs: GangHq[] = [];
  const preferredZonesOrder = shuffle<ZoneType>(
    ['projects', 'hood', 'commercial', 'industrial', 'waterfront', 'projects'],
    rng
  );

  for (let gi = 0; gi < gangIds.length; gi++) {
    const gid = gangIds[gi];
    const targetBias = preferredZonesOrder[gi % preferredZonesOrder.length];
    let bestTile: [number, number] = turfEligible.length > 0 ? pick(turfEligible, rng) : startLand;
    let bestScore = -Infinity;

    for (let s = 0; s < 42 && turfEligible.length > 0; s++) {
      const [c, r] = pick(turfEligible, rng);
      let minHqDist = Infinity;
      for (const hq of gangHqs) {
        const d = Math.hypot(c - hq.col, r - hq.row);
        if (d < minHqDist) minHqDist = d;
      }
      if (!Number.isFinite(minHqDist)) minHqDist = 14;
      const zBonus = zoneGrid[idxOf(c, r)] === targetBias ? 2.4 : 0;
      const sc = minHqDist + zBonus + rng() * 1.4;
      if (sc > bestScore) {
        bestScore = sc;
        bestTile = [c, r];
      }
    }

    gangHqs.push({
      id: gid,
      col: bestTile[0],
      row: bestTile[1],
      strengthWeight: 0.84 + rng() * 0.34,
      targetBias,
    });
  }

  // Assign each eligible tile to nearest gang HQ with organic noise warp,
  // leaving downtown core blocks and select neutral buffer tiles unclaimed
  const turfWarpSeed = mixSeed(citySeed + 1231);
  const turfOwnerGrid: Array<GangId | null> = new Array(N * N).fill(null);

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (!isEligibleForGangTurf(c, r)) continue;
      const i = idxOf(c, r);
      const z = zoneGrid[i];
      const warp = (fbm2d(turfWarpSeed, c * 0.25, r * 0.25) - 0.5) * 2.2;

      let bestGang: GangHq | null = null;
      let bestDist = Infinity;
      let secondDist = Infinity;
      for (const hq of gangHqs) {
        const d = Math.hypot(c - hq.col, r - hq.row) / hq.strengthWeight + warp * 0.4;
        if (d < bestDist) {
          secondDist = bestDist;
          bestDist = d;
          bestGang = hq;
        } else if (d < secondDist) {
          secondDist = d;
        }
      }

      if (!bestGang) continue;
      // Leave deep downtown corporate blocks mostly neutral (outer edges contested)
      if (z === 'downtown' && bestDist > 4.2) continue;
      // Natural neutral buffer gap on ultra-contested razor boundaries (~22% chance)
      if (secondDist - bestDist < 0.45 && hash2d(turfWarpSeed + 77, c, r) < 0.28) continue;
      // Outer far-flung blocks beyond gang reach stay unclaimed for player/expansion
      if (bestDist > 6.8 + rng() * 0.4) continue;

      turfOwnerGrid[i] = bestGang.id;
    }
  }

  // Build final tile, POI, and road records
  const tiles: Tile[] = [];
  const pois: PoiRecord[] = [];
  const roads: RoadRecord[] = [];
  let homeTileId = `${startLand[0]},${startLand[1]}`;
  const aptPool = resolveNamePool(APT_LABELS, customCityPools.aptLabels, customCityPools.mode);
  const homeAptLabel = pick(aptPool, rng);

  const bldgHashSeed = mixSeed(citySeed + 601);
  const dockHashSeed = mixSeed(citySeed + 631);
  const nameHashSeed = mixSeed(citySeed + 647);

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const id = `${c},${r}`;
      const z = zoneGrid[i];
      const dDef = allDistrictDefs[districtIdx[i]] ?? allDistrictDefs[0];
      const roadType = roadGrid[i];
      const water = Boolean(isWater[i]);
      const wk = waterKind[i];
      const bridgeOverWater = Boolean(water && roadType === 'bridge');
      const poi = !roadType && !water ? poiGrid[i] : null;
      const isRoad = Boolean(roadType);
      const isWalkable = !water || bridgeOverWater;

      let assetKey = 'bldg_hood_rowhouse_01';
      const propKeys: string[] = [];
      let label = '';
      let height = 14;
      let price = 260;
      let rent = 44;
      let heat = 12;
      let rep = 10;
      let footTraffic = 40;
      let visibility = 60;
      let isIndoor = false;
      let owner: Tile['owner'] = null;
      let gangId: GangId | null = null;

      if (water && !bridgeOverWater) {
        assetKey = wk === 'pond' ? 'env_park_pond' : wk === 'lake' ? 'env_water_lake' : 'env_water_river';
        label = wk === 'pond' ? pondName || 'Park Pond' : wk === 'lake' ? bayName || 'Harbor Bay' : riverName || 'River';
        owner = 'city';
        height = 0;
        price = 0;
        rent = 0;
        heat = 2;
        footTraffic = 4;
        visibility = 90;
        isIndoor = false;
      } else if (isRoad && roadType) {
        assetKey = `road_${roadType}`;
        const bridgeWaterLabel = riverName || bayName || 'River';
        label =
          roadType === 'bridge'
            ? `${bridgeWaterLabel} Bridge`
            : roadType === 'arterial'
              ? `${dDef.name.split(' ')[0]} Ave`
              : roadType === 'alley'
                ? 'Back Alley'
                : roadType === 'footpath'
                  ? 'Park Trail'
                  : 'Cross Street';
        owner = 'city';
        height = 0;
        price = 0;
        rent = 0;
        heat = roadType === 'alley' ? 24 : roadType === 'arterial' ? 14 : 10;
        footTraffic = roadType === 'arterial' ? 88 : roadType === 'street' ? 66 : roadType === 'bridge' ? 74 : 28;
        visibility = roadType === 'alley' ? 22 : roadType === 'footpath' ? 48 : 88;
        isIndoor = false;
        if (roadType === 'arterial' && (c + r) % 3 === 0) propKeys.push('prop_streetlight');
        if (roadType === 'street' && (c + r) % 5 === 0) propKeys.push('prop_hydrant');
        if (roadType === 'alley' && hash2d(citySeed + 419, c, r) < 0.45) propKeys.push('prop_dumpster');
        roads.push({
          tileId: id,
          col: c,
          row: r,
          roadType,
          districtId: dDef.id,
          bridgeOverWater,
        });
      } else if (poi) {
        const meta = POI_ASSET_MAP[poi];
        const variantPick = Math.abs(c * 7 + r * 13 + citySeed) & 3;
        const STRIP_CLUB_NAMES = ['The Velvet Room', 'Club Onyx', 'Neon Peach Cabaret', 'Showgirl Palace'];
        const NIGHTCLUB_NAMES = ['Warehouse 9 Rave', 'Pulse Ultra-Lounge', 'The Afterhours', 'Skyline Club'];
        assetKey =
          poi === 'strip_club'
            ? variantPick % 2 === 1
              ? 'poi_strip_club_02'
              : 'poi_strip_club'
            : poi === 'nightclub'
              ? variantPick % 2 === 1
                ? 'poi_nightclub_02'
                : 'poi_nightclub'
              : meta.assetKey;
        const shortDist = dDef.name.split(' ')[0];
        const stopCustomLabel = railStopLabelGrid[i];
        label =
          stopCustomLabel
            ? stopCustomLabel
            : poi === 'home'
              ? homeAptLabel
              : poi === 'strip_club'
                ? STRIP_CLUB_NAMES[variantPick]
                : poi === 'nightclub'
                  ? NIGHTCLUB_NAMES[variantPick]
                  : poi === 'diner'
                    ? `${shortDist} Diner`
                    : poi === 'park'
                      ? `${shortDist} Park`
                      : poi === 'court'
                        ? `${shortDist} Court`
                        : poi === 'transit_hub'
                          ? `${shortDist} Station`
                          : poi === 'rail_stop'
                            ? `${shortDist} Stop`
                            : meta.label;
        height =
          poi === 'nightclub' && variantPick === 0
            ? 16
            : poi === 'strip_club' && variantPick === 3
              ? 20
              : meta.height;
        price = meta.price;
        rent = meta.rent;
        owner = meta.owner;
        isIndoor = meta.isIndoor;
        if (poi === 'home') homeTileId = id;

        if (z === 'projects' || z === 'hood') {
          heat = 28 + Math.floor(rng() * 20);
          footTraffic = 58 + Math.floor(rng() * 24);
          visibility = poi === 'stash_house' ? 22 : 52;
        } else if (z === 'downtown') {
          heat = 18 + Math.floor(rng() * 14);
          footTraffic = 85 + Math.floor(rng() * 14);
          visibility = 84;
        } else if (z === 'commercial') {
          heat = 16 + Math.floor(rng() * 14);
          footTraffic = 76 + Math.floor(rng() * 18);
          visibility = 74;
        } else if (z === 'suburbs') {
          heat = 4 + Math.floor(rng() * 6);
          footTraffic = 22 + Math.floor(rng() * 14);
          visibility = 68;
        } else {
          heat = 14 + Math.floor(rng() * 14);
          footTraffic = 44 + Math.floor(rng() * 24);
          visibility = poi === 'park' || poi === 'court' ? 78 : 48;
        }

        gangId = turfOwnerGrid[i];
        if (!owner && gangId) owner = gangId;

        if (poi === 'park') propKeys.push('prop_tree', 'prop_bench');
        if (poi === 'factory') propKeys.push('prop_smokestack');
        if (poi === 'dock') propKeys.push('prop_shipping_container');

        pois.push({
          id: `poi_${poi}_${c}_${r}`,
          tileId: id,
          col: c,
          row: r,
          poiType: poi,
          label,
          districtId: dDef.id,
          zoneType: z,
          assetKey,
        });
      } else {
        const pool = ZONE_BUILDING_KEYS[z];
        const bKey = pool[Math.floor(hash2d(bldgHashSeed, c, r) * pool.length) % pool.length];
        assetKey =
          z === 'park' && elevation[i] > 0.64
            ? 'env_greenbelt_hill'
            : z === 'waterfront' && hasAdjacentOpenWater(c, r) && hash2d(dockHashSeed, c, r) < 0.35
              ? 'env_dock_pier'
              : bKey;

        const namePool = resolveNamePool(ZONE_STREET_NAMES[z], customCityPools.streetNames, customCityPools.mode);
        label = `${namePool[Math.floor(hash2d(nameHashSeed, c, r) * namePool.length) % namePool.length]} ${c}${r}`;
        isIndoor = z !== 'park' && assetKey !== 'env_dock_pier';

        if (z === 'projects') {
          price = 5500 + Math.floor(rng() * 3500);
          rent = 260 + Math.floor(rng() * 170);
          height = 17 + Math.floor(rng() * 12);
          heat = 32 + Math.floor(rng() * 26);
          rep = 22 + Math.floor(rng() * 18);
          footTraffic = 62 + Math.floor(rng() * 24);
          visibility = 36 + Math.floor(rng() * 20);
        } else if (z === 'hood') {
          price = 7500 + Math.floor(rng() * 4500);
          rent = 340 + Math.floor(rng() * 210);
          height = 12 + Math.floor(rng() * 9);
          heat = 26 + Math.floor(rng() * 22);
          rep = 18 + Math.floor(rng() * 18);
          footTraffic = 52 + Math.floor(rng() * 22);
          visibility = 46 + Math.floor(rng() * 22);
        } else if (z === 'commercial') {
          price = 14500 + Math.floor(rng() * 8500);
          rent = 680 + Math.floor(rng() * 390);
          height = 14 + Math.floor(rng() * 12);
          heat = 16 + Math.floor(rng() * 16);
          rep = 14 + Math.floor(rng() * 16);
          footTraffic = 74 + Math.floor(rng() * 20);
          visibility = 72 + Math.floor(rng() * 18);
        } else if (z === 'downtown') {
          price = 28000 + Math.floor(rng() * 16000);
          rent = 1280 + Math.floor(rng() * 720);
          height = 30 + Math.floor(rng() * 30);
          heat = 16 + Math.floor(rng() * 18);
          rep = 20 + Math.floor(rng() * 18);
          footTraffic = 84 + Math.floor(rng() * 14);
          visibility = 80 + Math.floor(rng() * 16);
        } else if (z === 'industrial') {
          const isSubstationRoll = !poi && hash2d(citySeed + 709, c, r) < 0.08;
          const isPumpRoll = !poi && !isSubstationRoll && hash2d(citySeed + 713, c, r) < 0.07;
          if (isSubstationRoll) {
            assetKey = 'env_power_substation';
            label = 'Power Substation';
            owner = 'city';
            price = 0;
            rent = 0;
            height = 11;
            heat = 6;
            rep = 5;
            footTraffic = 14;
            visibility = 62;
            propKeys.push('prop_fence_chain', 'prop_utility_pole');
          } else if (isPumpRoll) {
            assetKey = 'env_pump_house';
            label = 'Water Pump House';
            owner = 'city';
            price = 0;
            rent = 0;
            height = 9;
            heat = 5;
            rep = 5;
            footTraffic = 12;
            visibility = 58;
            propKeys.push('prop_fence_chain');
          } else {
            price = 11500 + Math.floor(rng() * 6500);
            rent = 510 + Math.floor(rng() * 290);
            height = 15 + Math.floor(rng() * 10);
            heat = 18 + Math.floor(rng() * 16);
            rep = 14 + Math.floor(rng() * 12);
            footTraffic = 34 + Math.floor(rng() * 20);
            visibility = 34 + Math.floor(rng() * 18);
            if (hash2d(citySeed + 719, c, r) < 0.35) propKeys.push('prop_smokestack');
            else if (hash2d(citySeed + 727, c, r) < 0.25) propKeys.push('prop_fence_chain');
          }
        } else if (z === 'waterfront') {
          price = 13500 + Math.floor(rng() * 7500);
          rent = 600 + Math.floor(rng() * 330);
          height = assetKey === 'env_dock_pier' ? 4 : 11 + Math.floor(rng() * 8);
          heat = 20 + Math.floor(rng() * 18);
          rep = 14 + Math.floor(rng() * 14);
          footTraffic = 46 + Math.floor(rng() * 22);
          visibility = 50 + Math.floor(rng() * 20);
          if (hash2d(citySeed + 733, c, r) < 0.5) propKeys.push('prop_shipping_container');
        } else if (z === 'park') {
          price = 0;
          rent = 0;
          owner = 'city';
          height = assetKey === 'env_greenbelt_hill' ? 5 : 2;
          heat = 6 + Math.floor(rng() * 8);
          rep = 6;
          footTraffic = 32 + Math.floor(rng() * 20);
          visibility = 72 + Math.floor(rng() * 18);
          propKeys.push('prop_tree');
        } else {
          price = 26000 + Math.floor(rng() * 15000);
          rent = 1120 + Math.floor(rng() * 640);
          height = 10 + Math.floor(rng() * 7);
          heat = 4 + Math.floor(rng() * 7);
          rep = 6 + Math.floor(rng() * 10);
          footTraffic = 20 + Math.floor(rng() * 16);
          visibility = 70 + Math.floor(rng() * 18);
          if (hash2d(citySeed + 751, c, r) < 0.55) propKeys.push('prop_tree');
        }

        if ((lotWGrid[i] === 2 || lotHGrid[i] === 2) && lotAnchorGrid[i]) {
          height = Math.round(height * 1.18);
          if (price > 0) {
            price = Math.round(price * 1.25);
            rent = Math.round(rent * 1.28);
          }
        }

        gangId = turfOwnerGrid[i];
        if (!owner && gangId) owner = gangId;
      }

      const wp = railWaypointGrid[i];
      const stopFacing = railStopFacingGrid[i];
      const railAxisVal: 'row' | 'col' | undefined = wp
        ? (wp.entry === 'w' || wp.entry === 'e') && (wp.exit === 'w' || wp.exit === 'e')
          ? 'row'
          : (wp.entry === 'n' || wp.entry === 's') && (wp.exit === 'n' || wp.exit === 's')
            ? 'col'
            : wp.entry === 'w' || wp.entry === 'e'
              ? 'row'
              : 'col'
        : undefined;
      const isRailTile = Boolean(wp);
      const isRailTrestle = Boolean(wp && water && !bridgeOverWater);
      const isRailCrossing = Boolean(wp && isRoad && !bridgeOverWater);
      if (wp) {
        wp.trestle = isRailTrestle;
        wp.crossing = isRailCrossing;
      }

      tiles.push({
        id,
        col: c,
        row: r,
        zone: z,
        zoneType: z,
        districtId: dDef.id,
        isRoad,
        roadType,
        ...(culDeSacGrid[i] && roadType === 'street' ? { isCulDeSac: true } : {}),
        bridgeOverWater,
        isWater: water,
        ...(isRailTile
          ? {
              rail: true,
              railAxis: railAxisVal,
              railEntry: wp!.entry,
              railExit: wp!.exit,
              ...(wp!.portal ? { railPortal: wp!.portal } : {}),
              ...(isRailCrossing ? { railCrossing: true } : {}),
              ...(isRailTrestle ? { railTrestle: true } : {}),
            }
          : {}),
        ...(stopFacing ? { railStopFacing: stopFacing } : {}),
        isWalkable: isRailTile && !water ? true : isWalkable,
        isIndoor: isRailTile ? false : isIndoor,
        footTraffic: poi === 'transit_hub' ? 84 : poi === 'rail_stop' ? 68 : footTraffic,
        visibility: isRailTile && !isRoad ? 76 : visibility,
        heatLevel: heat,
        turfOwnerId: isRailTile || stopFacing ? null : gangId,
        poiType: poi,
        landmark: poi,
        assetKey: isRailTile && !isRoad && !water ? 'env_park_lot' : assetKey,
        propKeys: isRailTile || stopFacing ? undefined : propKeys.length > 0 ? propKeys : undefined,
        rotation: ((c + r) % 4) as 0 | 1 | 2 | 3,
        lotId: isRailTile ? undefined : lotIdGrid[i],
        lotWidth: isRailTile ? 1 : lotWGrid[i],
        lotHeight: isRailTile ? 1 : lotHGrid[i],
        isLotAnchor: isRailTile ? true : Boolean(lotAnchorGrid[i]),
        elevation: Number(elevation[i].toFixed(2)),
        label:
          isRailTile && !isRoad && !water && railPlan
            ? `${railPlan.railLine.name ?? 'Rail'} Track`
            : label,
        owner: isRailTile ? 'city' : owner,
        gangId: isRailTile || stopFacing ? null : gangId,
        price: isRailTile ? 0 : price,
        rent: isRailTile ? 0 : rent,
        heat,
        rep,
        height: isRailTile ? 0 : height,
        upgradeLevel: 0,
        isFront: false,
        hasGraffiti: isRailTile || stopFacing ? false : Boolean(gangId && rng() < 0.65),
        isHome: id === homeTileId,
        variant: Math.floor(rng() * 4),
      });
    }
  }

  // Reconcile isHome now that homeTileId may have updated mid-loop when visiting the 'home' POI
  for (const t of tiles) {
    t.isHome = t.id === homeTileId;
  }

  // Compute District Summaries & Bounds
  const districts: District[] = [];
  for (let di = 0; di < allDistrictDefs.length; di++) {
    const def = allDistrictDefs[di];
    const members = tiles.filter((t) => t.districtId === def.id);
    if (members.length === 0) continue;

    let minCol = N;
    let maxCol = 0;
    let minRow = N;
    let maxRow = 0;
    let sumHeat = 0;
    let sumTraffic = 0;
    const gangCounts = new Map<GangId, number>();

    for (const t of members) {
      if (t.col < minCol) minCol = t.col;
      if (t.col > maxCol) maxCol = t.col;
      if (t.row < minRow) minRow = t.row;
      if (t.row > maxRow) maxRow = t.row;
      sumHeat += t.heatLevel;
      sumTraffic += t.footTraffic;
      if (t.turfOwnerId) {
        gangCounts.set(t.turfOwnerId, (gangCounts.get(t.turfOwnerId) ?? 0) + 1);
      }
    }

    let dominantGangId: GangId | null = null;
    let maxGangTiles = 0;
    for (const [gid, count] of gangCounts.entries()) {
      if (count > maxGangTiles) {
        maxGangTiles = count;
        dominantGangId = gid;
      }
    }

    districts.push({
      id: def.id,
      name: def.name,
      zoneType: def.zoneType,
      seedCol: def.seedCol,
      seedRow: def.seedRow,
      tileCount: members.length,
      avgHeat: Math.round(sumHeat / members.length),
      avgFootTraffic: Math.round(sumTraffic / members.length),
      dominantGangId,
      bounds: { minCol, maxCol, minRow, maxRow },
    });
  }

  const packs = loadCustomPacks();
  const cityName = generateRealisticCityName(archetype, rng, packs);
  const resolvedBiome: CityBiome = options?.biome ?? pickCityBiome(citySeed, archetype, rng);
  const settlementKind = options?.settlementKind ?? 'city';

  applyBiomeAndSettlementShaping(tiles, N, citySeed, {
    biome: resolvedBiome,
    settlementKind,
  });

  // Sync final rail crossing & trestle metadata after biome/town shaping
  let railLine: CityRailLine | null = railPlan ? railPlan.railLine : null;
  if (railLine && railLine.waypoints) {
    const byCoord = new Map<string, Tile>();
    for (const t of tiles) byCoord.set(`${t.col},${t.row}`, t);
    for (const wp of railLine.waypoints) {
      const t = byCoord.get(`${wp.col},${wp.row}`);
      if (!t) continue;
      wp.trestle = Boolean(t.isWater && !t.bridgeOverWater);
      wp.crossing = Boolean(t.isRoad && !t.bridgeOverWater);
      if (wp.trestle) {
        t.railTrestle = true;
        delete t.railCrossing;
      } else if (wp.crossing) {
        t.railCrossing = true;
        delete t.railTrestle;
      } else {
        delete t.railCrossing;
        delete t.railTrestle;
        if (!t.poiType && !t.isHome) {
          t.label = `${railLine.name ?? 'Rail'} Track`;
        }
      }
    }
  }

  const finalRoads: RoadRecord[] = tiles
    .filter((t) => t.isRoad && t.roadType)
    .map((t) => ({
      tileId: t.id,
      col: t.col,
      row: t.row,
      roadType: t.roadType!,
      districtId: t.districtId,
      bridgeOverWater: Boolean(t.bridgeOverWater),
    }));

  const finalPois: PoiRecord[] = pois.filter((p) => {
    const match = tiles.find((t) => t.id === p.tileId);
    return Boolean(match && match.poiType);
  });

  return {
    gridSize: N,
    cityName,
    geographyType: archetype,
    geographyLabel: GEOGRAPHY_LABELS[archetype],
    biome: resolvedBiome,
    waterName: isDryCity ? '' : archetype === 'coastal_bay' || archetype === 'central_lake' ? bayName : riverName,
    railLine,
    tiles,
    districts,
    pois: finalPois,
    roads: finalRoads,
    homeTileId,
  };
}

interface RailCellQuery {
  isWater: boolean;
  isRoad: boolean;
  roadType: RoadType | null;
  zone: ZoneType;
  isProtected: boolean;
}

interface RailStationPlacement {
  col: number;
  row: number;
  facing: RailEdge;
  isMain: boolean;
  label: string;
  sPos: number;
}

interface PlannedRailResult {
  railLine: CityRailLine;
  waypoints: RailWaypoint[];
  stations: RailStationPlacement[];
}

function oppositeEdge(e: RailEdge): RailEdge {
  if (e === 'w') return 'e';
  if (e === 'e') return 'w';
  if (e === 'n') return 's';
  return 'n';
}

function edgeBetween(fromCol: number, fromRow: number, toCol: number, toRow: number): RailEdge {
  if (toCol > fromCol) return 'e';
  if (toCol < fromCol) return 'w';
  if (toRow > fromRow) return 's';
  return 'n';
}

function borderEdgeForCell(c: number, r: number, N: number, fallback: RailEdge): RailEdge {
  if (c === 0) return 'w';
  if (c === N - 1) return 'e';
  if (r === 0) return 'n';
  if (r === N - 1) return 's';
  return fallback;
}

/**
 * Shared corridor planner supporting straight, L-bend, and S-curve rail lines,
 * trackside Main Station + Platform Stops, and zero parallel road/corner overlap.
 */
function planRailCorridor(
  N: number,
  rng: () => number,
  queryCell: (c: number, r: number) => RailCellQuery | null,
  opts: {
    archetype: GeographyArchetype;
    settlementKind: 'city' | 'town';
    forceRail?: boolean | null;
    pinnedRailLine?: CityRailLine | null;
    edgeRailHint?: {
      axis: 'row' | 'col';
      index: number;
      preferredEdges?: Partial<Record<RailEdge, number>>;
    } | null;
    districtNameAt?: (c: number, r: number) => string;
  }
): PlannedRailResult | null {
  let shouldHaveRail: boolean;
  if (opts.pinnedRailLine === null) {
    shouldHaveRail = false;
  } else if (opts.pinnedRailLine) {
    shouldHaveRail = true;
  } else if (opts.forceRail === true) {
    shouldHaveRail = true;
  } else if (opts.forceRail === false) {
    shouldHaveRail = false;
  } else {
    let prob =
      opts.archetype === 'inland_corridor'
        ? opts.settlementKind === 'city'
          ? 0.9
          : 0.55
        : opts.settlementKind === 'city'
          ? 0.74
          : 0.4;
    if (opts.edgeRailHint) {
      prob = Math.max(prob, 0.85);
    }
    shouldHaveRail = rng() < prob;
  }

  if (!shouldHaveRail) return null;

  interface CandidatePath {
    shape: RailCorridorShape;
    cells: Array<[number, number]>;
    entryEdge: RailEdge;
    entryCoord: number;
    exitEdge: RailEdge;
    exitCoord: number;
  }

  const candidates: CandidatePath[] = [];

  // 1) Straight corridors (W->E and N->S)
  for (let idx = 3; idx <= N - 4; idx++) {
    const hCells: Array<[number, number]> = [];
    const vCells: Array<[number, number]> = [];
    for (let k = 0; k < N; k++) {
      hCells.push([k, idx]);
      vCells.push([idx, k]);
    }
    candidates.push({ shape: 'straight', cells: hCells, entryEdge: 'w', entryCoord: idx, exitEdge: 'e', exitCoord: idx });
    candidates.push({ shape: 'straight', cells: vCells, entryEdge: 'n', entryCoord: idx, exitEdge: 's', exitCoord: idx });
  }

  // 2) L-bend corridors (entering one edge, turning 90 deg at (tc, tr) onto perpendicular edge)
  const stepMin = 5;
  const stepMax = N - 6;
  for (let tc = stepMin; tc <= stepMax; tc += 2) {
    for (let tr = stepMin; tr <= stepMax; tr += 2) {
      // W -> S
      {
        const cells: Array<[number, number]> = [];
        for (let c = 0; c <= tc; c++) cells.push([c, tr]);
        for (let r = tr + 1; r < N; r++) cells.push([tc, r]);
        candidates.push({ shape: 'l_bend', cells, entryEdge: 'w', entryCoord: tr, exitEdge: 's', exitCoord: tc });
      }
      // W -> N
      {
        const cells: Array<[number, number]> = [];
        for (let c = 0; c <= tc; c++) cells.push([c, tr]);
        for (let r = tr - 1; r >= 0; r--) cells.push([tc, r]);
        candidates.push({ shape: 'l_bend', cells, entryEdge: 'w', entryCoord: tr, exitEdge: 'n', exitCoord: tc });
      }
      // N -> E
      {
        const cells: Array<[number, number]> = [];
        for (let r = 0; r <= tr; r++) cells.push([tc, r]);
        for (let c = tc + 1; c < N; c++) cells.push([c, tr]);
        candidates.push({ shape: 'l_bend', cells, entryEdge: 'n', entryCoord: tc, exitEdge: 'e', exitCoord: tr });
      }
      // S -> E
      {
        const cells: Array<[number, number]> = [];
        for (let r = N - 1; r >= tr; r--) cells.push([tc, r]);
        for (let c = tc + 1; c < N; c++) cells.push([c, tr]);
        candidates.push({ shape: 'l_bend', cells, entryEdge: 's', entryCoord: tc, exitEdge: 'e', exitCoord: tr });
      }
    }
  }

  // 3) S-curve corridors (entry edge -> bend 1 -> transverse jog -> bend 2 -> opposite edge)
  const jogDeltas = [-6, -4, 4, 6];
  for (let startCoord = 4; startCoord <= N - 5; startCoord += 2) {
    for (const delta of jogDeltas) {
      const endCoord = startCoord + delta;
      if (endCoord < 3 || endCoord > N - 4) continue;
      for (let pivot = 6; pivot <= N - 7; pivot += 3) {
        // Horizontal S: W(startCoord) -> (pivot, startCoord) -> (pivot, endCoord) -> E(endCoord)
        {
          const cells: Array<[number, number]> = [];
          for (let c = 0; c <= pivot; c++) cells.push([c, startCoord]);
          const rStep = endCoord > startCoord ? 1 : -1;
          for (let r = startCoord + rStep; r !== endCoord + rStep; r += rStep) cells.push([pivot, r]);
          for (let c = pivot + 1; c < N; c++) cells.push([c, endCoord]);
          candidates.push({ shape: 's_curve', cells, entryEdge: 'w', entryCoord: startCoord, exitEdge: 'e', exitCoord: endCoord });
        }
        // Vertical S: N(startCoord) -> (startCoord, pivot) -> (endCoord, pivot) -> S(endCoord)
        {
          const cells: Array<[number, number]> = [];
          for (let r = 0; r <= pivot; r++) cells.push([startCoord, r]);
          const cStep = endCoord > startCoord ? 1 : -1;
          for (let c = startCoord + cStep; c !== endCoord + cStep; c += cStep) cells.push([c, pivot]);
          for (let r = pivot + 1; r < N; r++) cells.push([endCoord, r]);
          candidates.push({ shape: 's_curve', cells, entryEdge: 'n', entryCoord: startCoord, exitEdge: 's', exitCoord: endCoord });
        }
      }
    }
  }

  interface ScoredCandidate extends CandidatePath {
    score: number;
    waypoints: RailWaypoint[];
    industrialCount: number;
    stationCands: Array<{ col: number; row: number; facing: RailEdge; sPos: number; score: number }>;
  }

  const scored: ScoredCandidate[] = [];

  for (const cand of candidates) {
    const M = cand.cells.length;
    const pathSet = new Set(cand.cells.map(([c, r]) => `${c},${r}`));
    const waypoints: RailWaypoint[] = [];
    let valid = true;
    let waterCount = 0;
    let waterRun = 0;
    let maxWaterRun = 0;
    let crossingCount = 0;
    let prevWasRoad = false;
    let industrialCount = 0;
    let score = 0;

    for (let k = 0; k < M; k++) {
      const [c, r] = cand.cells[k];
      const cell = queryCell(c, r);
      if (!cell || cell.isProtected) {
        valid = false;
        break;
      }

      const prev = k > 0 ? cand.cells[k - 1] : null;
      const next = k < M - 1 ? cand.cells[k + 1] : null;
      const exitEdge: RailEdge = next
        ? edgeBetween(c, r, next[0], next[1])
        : borderEdgeForCell(c, r, N, oppositeEdge(edgeBetween(prev![0], prev![1], c, r)));
      const entryEdge: RailEdge = prev
        ? edgeBetween(c, r, prev[0], prev[1])
        : borderEdgeForCell(c, r, N, oppositeEdge(exitEdge));

      if (entryEdge === exitEdge) {
        valid = false;
        break;
      }
      const isCurve = exitEdge !== oppositeEdge(entryEdge);

      // Border portal cells must always rest on solid non-road ground
      if ((k === 0 || k === M - 1) && (cell.isWater || cell.isRoad)) {
        valid = false;
        break;
      }
      // Curves cannot sit inside rivers or street intersections
      if (isCurve && (cell.isWater || cell.isRoad)) {
        valid = false;
        break;
      }

      // Reject running along roads (only single-tile perpendicular road crossings allowed!)
      if (cell.isRoad) {
        if (prevWasRoad) {
          valid = false;
          break;
        }
        prevWasRoad = true;
        crossingCount++;
        if (crossingCount > 6) {
          valid = false;
          break;
        }
      } else {
        prevWasRoad = false;
      }

      if (cell.isWater) {
        waterCount++;
        waterRun++;
        if (waterRun > maxWaterRun) maxWaterRun = waterRun;
        if (waterCount > 5 || maxWaterRun > 3) {
          valid = false;
          break;
        }
        if (opts.archetype === 'coastal_bay' && maxWaterRun >= 3) {
          valid = false;
          break;
        }
      } else {
        waterRun = 0;
      }

      if (cell.zone === 'industrial' || cell.zone === 'waterfront') {
        industrialCount++;
        score += 3.5;
      } else if (cell.zone === 'park' || cell.zone === 'meadow' || cell.zone === 'rural') {
        score += 2.0;
      } else if (cell.zone === 'commercial') {
        score += 1.6;
      } else if (cell.zone === 'downtown') {
        score += 0.4;
      } else if (cell.zone === 'suburbs') {
        score -= 1.0;
      }

      waypoints.push({
        col: c,
        row: r,
        entry: entryEdge,
        exit: exitEdge,
        curve: isCurve,
        crossing: cell.isRoad,
        trestle: cell.isWater,
        ...(k === 0 ? { portal: 'start' as const } : k === M - 1 ? { portal: 'end' as const } : {}),
      });
    }

    if (!valid) continue;

    // Collect valid straight trackside station/platform candidates (never on curve/water/road/border)
    const stationCands: ScoredCandidate['stationCands'] = [];
    for (let k = 3; k <= M - 4; k++) {
      const wp = waypoints[k];
      if (wp.curve || wp.trestle || wp.crossing) continue;
      // Also avoid putting a station platform right next to a curve so platforms hug straight track
      if (waypoints[k - 1]?.curve || waypoints[k + 1]?.curve) continue;
      const dirs: Array<[number, number, RailEdge]> =
        wp.entry === 'w' || wp.entry === 'e'
          ? [[0, -1, 's'], [0, 1, 'n']]
          : [[-1, 0, 'e'], [1, 0, 'w']];
      for (const [dc, dr, facing] of dirs) {
        const sc = wp.col + dc;
        const sr = wp.row + dr;
        if (sc < 1 || sc >= N - 1 || sr < 1 || sr >= N - 1) continue;
        if (pathSet.has(`${sc},${sr}`)) continue;
        const adj = queryCell(sc, sr);
        if (!adj || adj.isWater || adj.isRoad || adj.isProtected) continue;
        // Prefer central commercial/downtown/hood spots with slight road accessibility nearby
        const centerBonus = 1 - Math.abs(k / (M - 1) - 0.5) * 1.4;
        const zScore =
          adj.zone === 'commercial' || adj.zone === 'downtown'
            ? 14
            : adj.zone === 'hood' || adj.zone === 'industrial'
              ? 10
              : adj.zone === 'projects'
                ? 7
                : 3;
        const nearRoad =
          queryCell(sc + 1, sr)?.isRoad ||
          queryCell(sc - 1, sr)?.isRoad ||
          queryCell(sc, sr + 1)?.isRoad ||
          queryCell(sc, sr - 1)?.isRoad;
        const backSideBonus = facing === 's' || facing === 'e' ? 11 : 0;
        stationCands.push({
          col: sc,
          row: sr,
          facing,
          sPos: k + 0.5,
          score: zScore + centerBonus * 10 + (nearRoad ? 5 : 0) + backSideBonus,
        });
      }
    }

    if (stationCands.length === 0) continue;

    score -= waterCount * 2.5;
    score -= crossingCount * 1.4;
    if (cand.entryCoord <= 2 || cand.entryCoord >= N - 3) score -= 8;
    if (cand.exitCoord <= 2 || cand.exitCoord >= N - 3) score -= 8;

    // Regional 3x3 seam alignment hint (exact edge alignment prioritized, plus axis fallback)
    if (opts.edgeRailHint) {
      const pref = opts.edgeRailHint.preferredEdges;
      let edgeMatched = false;
      if (pref) {
        const entryTarget = pref[cand.entryEdge];
        if (entryTarget !== undefined) {
          const d = Math.abs(cand.entryCoord - entryTarget);
          if (d === 0) score += 130;
          else if (d <= 1) score += 68;
          else if (d <= 2) score += 26;
          edgeMatched = true;
        }
        const exitTarget = pref[cand.exitEdge];
        if (exitTarget !== undefined) {
          const d = Math.abs(cand.exitCoord - exitTarget);
          if (d === 0) score += 130;
          else if (d <= 1) score += 68;
          else if (d <= 2) score += 26;
          edgeMatched = true;
        }
      }
      if (!edgeMatched) {
        const hintAxis = opts.edgeRailHint.axis;
        const candEntryAxis: 'row' | 'col' = cand.entryEdge === 'w' || cand.entryEdge === 'e' ? 'row' : 'col';
        const candExitAxis: 'row' | 'col' = cand.exitEdge === 'w' || cand.exitEdge === 'e' ? 'row' : 'col';
        if (candEntryAxis === hintAxis) {
          const d = Math.abs(cand.entryCoord - opts.edgeRailHint.index);
          if (d === 0) score += 85;
          else if (d <= 1) score += 42;
        } else if (candExitAxis === hintAxis) {
          const d = Math.abs(cand.exitCoord - opts.edgeRailHint.index);
          if (d === 0) score += 60;
          else if (d <= 1) score += 28;
        }
      }
    }

    scored.push({
      ...cand,
      score,
      waypoints,
      industrialCount,
      stationCands,
    });
  }

  if (scored.length === 0) return null;

  const pinned = opts.pinnedRailLine;
  let chosen: ScoredCandidate | undefined;
  if (pinned?.waypoints && pinned.waypoints.length >= 2) {
    const pw = pinned.waypoints;
    chosen = scored.find(
      (cand) =>
        cand.waypoints.length === pw.length &&
        cand.waypoints.every((w, i) => w.col === pw[i].col && w.row === pw[i].row)
    );
  }
  if (!chosen) {
    // Probabilistically choose shape variety: straight (~36%), l_bend (~34%), s_curve (~30%)
    const shapeRoll = rng();
    const preferredShape: RailCorridorShape =
      shapeRoll < 0.36 ? 'straight' : shapeRoll < 0.70 ? 'l_bend' : 's_curve';
    const shapePool = scored.filter((s) => s.shape === preferredShape);
    const maxAllScore = scored.reduce((m, s) => (s.score > m ? s.score : m), -Infinity);
    const maxShapeScore = shapePool.reduce((m, s) => (s.score > m ? s.score : m), -Infinity);
    const preferAllForHint = Boolean(opts.edgeRailHint && maxAllScore - maxShapeScore > 20);
    const activePool = (shapePool.length > 0 && !preferAllForHint ? shapePool : scored).sort(
      (a, b) => b.score - a.score
    );
    const topScore = activePool[0].score;
    const topTier = activePool.filter((c) => c.score >= topScore - 7).slice(0, 6);
    chosen = topTier[Math.floor(rng() * topTier.length)] ?? activePool[0];
  }

  const isFreight =
    pinned?.kind
      ? pinned.kind === 'freight'
      : opts.archetype === 'inland_corridor'
        ? rng() < 0.72
        : chosen.industrialCount >= 3
          ? rng() < 0.72
          : rng() < 0.54;
  const kind: CityRailLine['kind'] = isFreight ? 'freight' : 'commuter';
  const lineName = pinned?.name ?? pick(isFreight ? RAIL_LINE_NAMES_FREIGHT : RAIL_LINE_NAMES_COMMUTER, rng);

  // Pick Main Station + up to 2 spaced Platform Stops (cities)
  const sortedStations = [...chosen.stationCands].sort((a, b) => b.score - a.score);
  const mainSt = sortedStations[0];
  const stations: RailStationPlacement[] = [];
  const mainDist = opts.districtNameAt ? opts.districtNameAt(mainSt.col, mainSt.row).split(' ')[0] : 'Central';
  stations.push({
    col: mainSt.col,
    row: mainSt.row,
    facing: mainSt.facing,
    isMain: true,
    label: `${mainDist} Station`,
    sPos: mainSt.sPos,
  });

  if (opts.settlementKind === 'city') {
    const usedCoords = new Set<string>([`${mainSt.col},${mainSt.row}`]);
    const stopPositions: number[] = [mainSt.sPos];
    for (const sc of chosen.stationCands) {
      if (stations.length >= 3) break;
      if (usedCoords.has(`${sc.col},${sc.row}`)) continue;
      if (stopPositions.some((p) => Math.abs(p - sc.sPos) < 6)) continue;
      usedCoords.add(`${sc.col},${sc.row}`);
      stopPositions.push(sc.sPos);
      const dShort = opts.districtNameAt ? opts.districtNameAt(sc.col, sc.row).split(' ')[0] : 'District';
      stations.push({
        col: sc.col,
        row: sc.row,
        facing: sc.facing,
        isMain: false,
        label: `${dShort} Stop`,
        sPos: sc.sPos,
      });
    }
  }

  stations.sort((a, b) => a.sPos - b.sPos);
  const stops: RailStopRef[] = stations.map((s) => ({
    tileId: `${s.col},${s.row}`,
    col: s.col,
    row: s.row,
    label: s.label,
    isMain: s.isMain,
    sPos: s.sPos,
  }));

  const matchedExitHint = Boolean(
    opts.edgeRailHint &&
      (chosen.entryEdge === 'w' || chosen.entryEdge === 'e' ? 'row' : 'col') !== opts.edgeRailHint.axis &&
      (chosen.exitEdge === 'w' || chosen.exitEdge === 'e' ? 'row' : 'col') === opts.edgeRailHint.axis
  );
  const primaryAxis: 'row' | 'col' = matchedExitHint
    ? opts.edgeRailHint!.axis
    : chosen.entryEdge === 'w' || chosen.entryEdge === 'e'
      ? 'row'
      : 'col';
  const primaryIndex = matchedExitHint ? chosen.exitCoord : chosen.entryCoord;
  return {
    railLine: {
      axis: primaryAxis,
      index: primaryIndex,
      kind,
      name: lineName,
      shape: chosen.shape,
      entryEdge: chosen.entryEdge,
      entryCoord: chosen.entryCoord,
      exitEdge: chosen.exitEdge,
      exitCoord: chosen.exitCoord,
      waypoints: chosen.waypoints,
      stationStopPos: mainSt.sPos,
      stops,
    },
    waypoints: chosen.waypoints,
    stations,
  };
}

/**
 * Probabilistically lays down or rerolls a straight / L-bend / S-curve rail corridor
 * on an existing tile grid (used by DevTools rail toggle & reroll).
 */
export function applyProceduralRailCorridor(
  tiles: Tile[],
  N: number,
  rng: () => number,
  opts: {
    archetype: GeographyArchetype;
    settlementKind: 'city' | 'town';
    homeTileId: string;
    forceRail?: boolean | null;
    edgeRailHint?: {
      axis: 'row' | 'col';
      index: number;
      preferredEdges?: Partial<Record<RailEdge, number>>;
    } | null;
  }
): CityRailLine | null {
  // Always clear any previous rail flags & dynamic rail stops first so DevTools rerolls are clean
  for (const t of tiles) {
    if (t.rail) {
      delete t.rail;
      delete t.railAxis;
      delete t.railEntry;
      delete t.railExit;
      delete t.railPortal;
      delete t.railCrossing;
      delete t.railTrestle;
    }
    if (t.railStopFacing) {
      delete t.railStopFacing;
      if (t.poiType === 'transit_hub' || t.poiType === 'rail_stop') {
        t.poiType = null;
        t.landmark = null;
        t.assetKey = 'env_park_lot';
        t.label = 'Cleared Platform Lot';
      }
    }
  }

  const byCoord = new Map<string, Tile>();
  for (const t of tiles) byCoord.set(`${t.col},${t.row}`, t);
  const PROTECTED_POIS = new Set<PoiType>(['home', 'courthouse', 'bank', 'clinic', 'mansion', 'precinct']);

  const plan = planRailCorridor(
    N,
    rng,
    (c, r) => {
      const t = byCoord.get(`${c},${r}`);
      if (!t) return null;
      let adjDrivable = 0;
      let adjCulDeSac = false;
      for (const [dc, dr] of CARDINAL_DIRS) {
        const nb = byCoord.get(`${c + dc},${r + dr}`);
        if (nb?.isRoad && isDrivableRoadType(nb.roadType)) adjDrivable++;
        if (nb?.isCulDeSac) adjCulDeSac = true;
      }
      const isProt =
        t.id === opts.homeTileId ||
        t.isHome ||
        Boolean(t.isCulDeSac) ||
        adjCulDeSac ||
        (t.isRoad && adjDrivable >= 3) ||
        Boolean(t.poiType && PROTECTED_POIS.has(t.poiType));
      return {
        isWater: Boolean(t.isWater),
        isRoad: Boolean(t.isRoad && t.roadType !== 'alley' && t.roadType !== 'footpath'),
        roadType: t.roadType,
        zone: t.zoneType ?? t.zone,
        isProtected: isProt,
      };
    },
    {
      archetype: opts.archetype,
      settlementKind: opts.settlementKind,
      forceRail: opts.forceRail,
      edgeRailHint: opts.edgeRailHint,
    }
  );

  if (!plan) return null;

  for (const wp of plan.waypoints) {
    const t = byCoord.get(`${wp.col},${wp.row}`);
    if (!t) continue;
    t.rail = true;
    t.railAxis =
      (wp.entry === 'w' || wp.entry === 'e') && (wp.exit === 'w' || wp.exit === 'e')
        ? 'row'
        : (wp.entry === 'n' || wp.entry === 's') && (wp.exit === 'n' || wp.exit === 's')
          ? 'col'
          : wp.entry === 'w' || wp.entry === 'e'
            ? 'row'
            : 'col';
    t.railEntry = wp.entry;
    t.railExit = wp.exit;
    if (wp.portal) t.railPortal = wp.portal;
    if (t.isWater && !t.bridgeOverWater) {
      t.railTrestle = true;
      wp.trestle = true;
    } else if (t.isRoad) {
      t.railCrossing = true;
      wp.crossing = true;
    } else {
      t.isWalkable = true;
      t.isIndoor = false;
      t.height = 0;
      t.lotId = undefined;
      t.lotWidth = 1;
      t.lotHeight = 1;
      t.isLotAnchor = true;
      t.poiType = null;
      t.landmark = null;
      t.assetKey = 'env_park_lot';
      t.label = `${plan.railLine.name ?? 'Rail'} Track`;
    }
  }

  for (const st of plan.stations) {
    const t = byCoord.get(`${st.col},${st.row}`);
    if (!t) continue;
    const poi: PoiType = st.isMain ? 'transit_hub' : 'rail_stop';
    const meta = POI_ASSET_MAP[poi];
    t.poiType = poi;
    t.landmark = poi;
    t.assetKey = meta.assetKey;
    t.height = meta.height;
    t.owner = 'city';
    t.price = 0;
    t.rent = 0;
    t.isWalkable = true;
    t.railStopFacing = st.facing;
    t.label = st.label;
  }

  return plan.railLine;
}

/**
 * Re-applies active custom City Pools (city name, water name, districts, street labels, home apt)
 * onto an existing GameState without altering ownership, props, or coordinates.
 */
export function applyCustomCityLabelsToState(prev: GameState, rollCityName = false): GameState {
  const rng = createSeededRng(prev.city.seed + Date.now() % 10000);
  const packs = loadCustomPacks();
  const cp = packs.cityPools;
  const labelToArch = (Object.entries(GEOGRAPHY_LABELS) as Array<[GeographyArchetype, string]>).find(
    ([, lbl]) => lbl === prev.city.geographyType
  )?.[0];
  const nextCityName = rollCityName ? generateRealisticCityName(labelToArch, rng, packs) : prev.city.name;

  const baseWaterList =
    labelToArch === 'coastal_bay'
      ? WATER_NAMES_BAY
      : labelToArch === 'central_lake'
        ? WATER_NAMES_POND
        : WATER_NAMES_RIVER;
  const waterPool = resolveNamePool(baseWaterList, cp.waterNames, cp.mode);
  const hasWaterTiles = prev.tiles.some((t) => t.isWater);
  const nextWaterName =
    !hasWaterTiles && (labelToArch === 'inland_corridor' || prev.city.geographyType === 'inland_corridor')
      ? ''
      : pick(waterPool, rng);

  const usedDistricts = new Set<string>();
  const shuffledCustomDists = cp.districtNames.length > 0 ? shuffle([...cp.districtNames], rng) : [];
  let dCursor = 0;

  const nextDistricts = prev.districts.map((d) => {
    let nextName = d.name;
    if (cp.mode === 'override' && shuffledCustomDists.length > 0) {
      while (dCursor < shuffledCustomDists.length) {
        const cand = shuffledCustomDists[dCursor++];
        if (!usedDistricts.has(cand)) {
          usedDistricts.add(cand);
          nextName = cand;
          break;
        }
      }
    } else if (shuffledCustomDists.length > 0 && dCursor < shuffledCustomDists.length) {
      nextName = shuffledCustomDists[dCursor++];
      usedDistricts.add(nextName);
    } else {
      const prefs = DISTRICT_PREFIXES[d.zoneType] ?? DISTRICT_PREFIXES.hood;
      const suffs = DISTRICT_SUFFIXES[d.zoneType] ?? DISTRICT_SUFFIXES.hood;
      nextName = `${pick(prefs, rng)} ${pick(suffs, rng)}`;
      usedDistricts.add(nextName);
    }
    return { ...d, name: nextName };
  });

  const districtById = new Map(nextDistricts.map((d) => [d.id, d]));
  const aptPool = resolveNamePool(APT_LABELS, cp.aptLabels, cp.mode);
  const nextApt = pick(aptPool, rng);
  const nameHashSeed = mixSeed(prev.city.seed + 647 + Math.floor(rng() * 500));

  const nextTiles = prev.tiles.map((t) => {
    const dDef = districtById.get(t.districtId);
    const shortDist = dDef ? dDef.name.split(' ')[0] : 'District';
    if (t.isWater && !t.bridgeOverWater) {
      return { ...t, label: nextWaterName };
    }
    if (t.isRoad) {
      if (t.roadType === 'bridge') return { ...t, label: `${nextWaterName} Bridge` };
      if (t.roadType === 'arterial') return { ...t, label: `${shortDist} Ave` };
      return t;
    }
    if (t.poiType) {
      if (t.poiType === 'home' && t.isHome) return { ...t, label: nextApt };
      if (t.poiType === 'diner') return { ...t, label: `${shortDist} Diner` };
      if (t.poiType === 'park') return { ...t, label: `${shortDist} Park` };
      if (t.poiType === 'court') return { ...t, label: `${shortDist} Court` };
      return t;
    }
    const z = t.zoneType ?? t.zone;
    const pool = resolveNamePool(ZONE_STREET_NAMES[z] ?? ZONE_STREET_NAMES.hood, cp.streetNames, cp.mode);
    const picked = pool[Math.floor(hash2d(nameHashSeed, t.col, t.row) * pool.length) % pool.length];
    return { ...t, label: `${picked} ${t.col}${t.row}` };
  });

  const tileById = new Map(nextTiles.map((t) => [t.id, t]));
  const nextPois = prev.pois.map((p) => ({
    ...p,
    label: tileById.get(p.tileId)?.label ?? p.label,
  }));

  return {
    ...prev,
    city: {
      ...prev.city,
      name: nextCityName,
      waterName: nextWaterName,
    },
    districts: nextDistricts,
    tiles: nextTiles,
    pois: nextPois,
  };
}

