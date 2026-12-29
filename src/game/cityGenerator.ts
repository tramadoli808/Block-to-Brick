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
  else if (tile.poiType === 'liquor' || tile.poiType === 'bar' || tile.poiType === 'corner' || tile.poiType === 'pawn') score += 24;
  else if (tile.poiType === 'strip_mall' || tile.poiType === 'autoshop' || tile.poiType === 'studio' || tile.poiType === 'factory') score += 28;
  else if (tile.poiType === 'diner' || tile.poiType === 'laundromat' || tile.poiType === 'gas_station') score += 18;
  else if (tile.poiType === 'precinct' || tile.poiType === 'courthouse' || tile.poiType === 'bank' || tile.poiType === 'home') return 0;
  if (tile.zoneType === 'commercial' || tile.zoneType === 'projects') score += 12;
  if (tile.zoneType === 'waterfront' || tile.zoneType === 'industrial') score += 10;
  return clamp(Math.round(score), 5, 100);
}

export function getFallbackHomeTileId(state: GameState): string {
  const homePoi = state.pois?.find((p) => p.poiType === 'home');
  if (homePoi) return homePoi.tileId;
  const homeLandmark = state.tiles.find((t) => t.landmark === 'home' || t.poiType === 'home');
  if (homeLandmark) return homeLandmark.id;
  const residential = state.tiles.find(
    (t) => t.isWalkable && !t.isRoad && !t.isWater && !t.rail && (t.zoneType === 'projects' || t.zoneType === 'hood')
  );
  return residential?.id ?? state.tiles.find((t) => t.isWalkable && !t.isWater && !t.rail)?.id ?? '1,1';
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
   PASS 3 HELPER: VARIABLE ARTERIAL & SECONDARY STREET LINES
   ============================================================================ */

function buildAxisLines(
  size: number,
  preferredCoords: number[],
  rng: () => number,
  minGap: number,
  maxGap: number,
  targetCount: number
): number[] {
  const chosen: number[] = [];
  const shuffledPrefs = shuffle(preferredCoords, rng);

  // Snap arterial candidates near major district seeds while obeying min spacing
  for (const p of shuffledPrefs) {
    if (chosen.length >= targetCount) break;
    const jittered = clamp(p + Math.round((rng() - 0.5) * 2), 2, size - 3);
    if (chosen.every((v) => Math.abs(v - jittered) >= minGap)) {
      chosen.push(jittered);
    }
  }

  // Fill any remaining large gaps across the map so no district is isolated
  chosen.sort((a, b) => a - b);
  for (let attempt = 0; attempt < 20; attempt++) {
    let worstStart = 0;
    let worstEnd = size - 1;
    let worstGap = -1;
    const points = [0, ...chosen, size - 1];
    for (let i = 0; i < points.length - 1; i++) {
      const gap = points[i + 1] - points[i];
      if (gap > worstGap) {
        worstGap = gap;
        worstStart = points[i];
        worstEnd = points[i + 1];
      }
    }
    if (worstGap <= maxGap && chosen.length >= 2) break;
    const mid = Math.round(lerp(worstStart, worstEnd, 0.38 + rng() * 0.24));
    const clampedMid = clamp(mid, 2, size - 3);
    if (chosen.every((v) => Math.abs(v - clampedMid) >= minGap)) {
      chosen.push(clampedMid);
      chosen.sort((a, b) => a - b);
    } else {
      break;
    }
  }

  return chosen.sort((a, b) => a - b);
}

function buildSecondaryLines(size: number, arterials: number[], rng: () => number): number[] {
  const points = [0, ...arterials, size - 1];
  const secondary: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    const gap = end - start;
    if (gap >= 5 && gap <= 8) {
      // Split gap into 2 uneven, authentic blocks (e.g. 2+3 or 3+4)
      const split = clamp(Math.round(lerp(start, end, 0.38 + rng() * 0.24)), start + 2, end - 2);
      secondary.push(split);
    } else if (gap > 8) {
      const s1 = clamp(start + 2 + Math.floor(rng() * 2), start + 2, end - 4);
      const s2 = clamp(s1 + 3 + Math.floor(rng() * 2), s1 + 2, end - 2);
      secondary.push(s1);
      if (end - s2 >= 2) secondary.push(s2);
    } else if (gap === 4 && rng() < 0.65) {
      secondary.push(start + 2);
    }
  }
  return Array.from(new Set(secondary)).sort((a, b) => a - b);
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
  const isDryCity = Boolean(options?.forceDry || archetype === 'inland_corridor');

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
  const hasAnyWaterTile = isWater.some((v) => v === 1);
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

  /* ---------------- PASS 3: DYNAMIC ROAD & TRANSIT HIERARCHY ---------------- */
  const majorCols = seeds
    .filter((s) => s.zoneType === 'downtown' || s.zoneType === 'commercial' || s.zoneType === 'projects')
    .map((s) => s.seedCol);
  const majorRows = seeds
    .filter((s) => s.zoneType === 'downtown' || s.zoneType === 'commercial' || s.zoneType === 'projects')
    .map((s) => s.seedRow);

  const targetArtCols = rng() < 0.55 ? 3 : 4;
  const targetArtRows = rng() < 0.55 ? 3 : 4;

  const artColList = buildAxisLines(N, majorCols, rng, 4, 8, targetArtCols);
  const artRowList = buildAxisLines(N, majorRows, rng, 4, 8, targetArtRows);
  const strColList = buildSecondaryLines(N, artColList, rng);
  const strRowList = buildSecondaryLines(N, artRowList, rng);

  const arterialCols = new Set(artColList);
  const arterialRows = new Set(artRowList);
  const streetCols = new Set(strColList);
  const streetRows = new Set(strRowList);

  const suburbBreakSeed = mixSeed(citySeed + 521);

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const isArt = arterialCols.has(c) || arterialRows.has(r);
      const isStr = !isArt && (streetCols.has(c) || streetRows.has(r));
      if (!isArt && !isStr) continue;

      if (isWater[i]) {
        if (waterKind[i] === 'pond') continue;
        // Arterials always bridge rivers/narrow channels; secondary streets bridge sparingly
        const prevColBridge = c > 0 && roadGrid[idxOf(c - 1, r)] === 'bridge';
        const prevRowBridge = r > 0 && roadGrid[idxOf(c, r - 1)] === 'bridge';
        const isRiver = waterKind[i] === 'river';
        if (
          isArt ||
          (isRiver && !prevColBridge && !prevRowBridge && (c + r) % 2 === 0 && rng() < 0.55)
        ) {
          // Don't draw absurdly long bridges across the middle of a giant ocean edge
          if (archetype === 'coastal_bay' && waterKind[i] === 'lake') continue;
          roadGrid[i] = 'bridge';
        }
        continue;
      }

      const z = zoneGrid[i];
      if (z === 'park' && !isArt) {
        roadGrid[i] = 'footpath';
      } else if (z === 'suburbs' && !isArt && hash2d(suburbBreakSeed, c, r) < 0.22) {
        // Organic suburban breaks / cul-de-sacs instead of a harsh urban grid
        continue;
      } else {
        roadGrid[i] = isArt ? 'arterial' : 'street';
      }
    }
  }

  // Dense project/hood/commercial blocks get select internal alleys & park footpaths
  const alleySeed = mixSeed(citySeed + 701);
  const pathSeed = mixSeed(citySeed + 809);
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      const i = idxOf(c, r);
      if (isWater[i] || roadGrid[i]) continue;
      const z = zoneGrid[i];
      if (z === 'projects' || z === 'hood' || z === 'commercial') {
        const adjRoad =
          roadGrid[idxOf(c - 1, r)] ||
          roadGrid[idxOf(c + 1, r)] ||
          roadGrid[idxOf(c, r - 1)] ||
          roadGrid[idxOf(c, r + 1)];
        if (adjRoad && hash2d(alleySeed, c, r) < alleyChance * 0.45) {
          roadGrid[i] = 'alley';
        }
      } else if (z === 'park' && hash2d(pathSeed, c, r) < 0.22) {
        roadGrid[i] = 'footpath';
      }
    }
  }

  // Enforce bridge continuity along arterial water crossings (avoiding ocean edge)
  if (archetype !== 'coastal_bay') {
    for (const r of artRowList) {
      let spanStart = -1;
      for (let c = 0; c <= N; c++) {
        const w = c < N && isWater[idxOf(c, r)] && waterKind[idxOf(c, r)] !== 'pond';
        if (w && spanStart < 0) spanStart = c;
        else if (!w && spanStart >= 0) {
          const spanLen = c - spanStart;
          if (spanLen <= 7) {
            for (let cc = spanStart; cc < c; cc++) roadGrid[idxOf(cc, r)] = 'bridge';
          }
          spanStart = -1;
        }
      }
    }
    for (const c of artColList) {
      let spanStart = -1;
      for (let r = 0; r <= N; r++) {
        const w = r < N && isWater[idxOf(c, r)] && waterKind[idxOf(c, r)] !== 'pond';
        if (w && spanStart < 0) spanStart = r;
        else if (!w && spanStart >= 0) {
          const spanLen = r - spanStart;
          if (spanLen <= 7) {
            for (let rr = spanStart; rr < r; rr++) roadGrid[idxOf(c, rr)] = 'bridge';
          }
          spanStart = -1;
        }
      }
    }
  }

  // BFS reachability guarantee: ensure EVERY dry land tile is reachable across bridges
  const startLand = landCoords[0] ?? [Math.floor(N / 2), Math.floor(N / 2)];
  const bfsReachable = () => {
    const seen = new Uint8Array(N * N);
    const q: Array<[number, number]> = [[startLand[0], startLand[1]]];
    seen[idxOf(startLand[0], startLand[1])] = 1;
    let head = 0;
    while (head < q.length) {
      const [cc, cr] = q[head++];
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= N || nr < 0 || nr >= N) continue;
        const ni = idxOf(nc, nr);
        if (seen[ni]) continue;
        if (isWater[ni] && roadGrid[ni] !== 'bridge') continue;
        seen[ni] = 1;
        q.push([nc, nr]);
      }
    }
    return seen;
  };

  for (let attempt = 0; attempt < 8; attempt++) {
    const reachable = bfsReachable();
    let strandedCol = -1;
    let strandedRow = -1;
    for (let r = 0; r < N && strandedCol < 0; r++) {
      for (let c = 0; c < N; c++) {
        const i = idxOf(c, r);
        if (!isWater[i] && !reachable[i]) {
          strandedCol = c;
          strandedRow = r;
          break;
        }
      }
    }
    if (strandedCol < 0) break;
    let bestC = startLand[0];
    let bestR = startLand[1];
    let bestDist = Infinity;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (!reachable[idxOf(c, r)] || isWater[idxOf(c, r)]) continue;
        const d = Math.abs(c - strandedCol) + Math.abs(r - strandedRow);
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
          bestR = r;
        }
      }
    }
    let cc = strandedCol;
    let cr = strandedRow;
    while (cc !== bestC || cr !== bestR) {
      const i = idxOf(cc, cr);
      if (isWater[i]) roadGrid[i] = 'bridge';
      if (cc !== bestC) cc += cc < bestC ? 1 : -1;
      else if (cr !== bestR) cr += cr < bestR ? 1 : -1;
    }
  }

  /* ---------------- PASS 3.5: PRE-LOT PROCEDURAL RAIL RIGHT-OF-WAY ---------------- */
  const preSettlementKind = options?.settlementKind ?? 'city';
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
        isProtected: false,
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
    for (const wp of railPlan.waypoints) {
      const i = idxOf(wp.col, wp.row);
      railWaypointGrid[i] = wp;
      if (roadGrid[i] === 'alley' || roadGrid[i] === 'footpath') {
        roadGrid[i] = null;
      }
    }
    for (const st of railPlan.stations) {
      const i = idxOf(st.col, st.row);
      railStopGrid[i] = { poi: st.isMain ? 'transit_hub' : 'rail_stop', facing: st.facing, label: st.label };
      if (roadGrid[i] === 'alley' || roadGrid[i] === 'footpath') {
        roadGrid[i] = null;
      }
    }
  }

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

  const pickPoiSpot = (preferredZones: ZoneType[], preferRoadAdj = true): number => {
    const filterCandidates = (zones: ZoneType[], reqRoad: boolean) => {
      const list: number[] = [];
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const i = idxOf(c, r);
          if (isWater[i] || roadGrid[i] || railWaypointGrid[i] || railStopGrid[i] || poiGrid[i]) continue;
          if (!zones.includes(zoneGrid[i])) continue;
          if (reqRoad && !hasAdjacentRoad(c, r)) continue;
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
        if (!isWater[i] && !railWaypointGrid[i] && !railStopGrid[i] && !poiGrid[i]) return i;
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
    const chosenIdx = pickPoiSpot(item.zones, true);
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
        label = wk === 'pond' ? pondName : wk === 'lake' ? bayName : riverName;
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
        label =
          roadType === 'bridge'
            ? `${riverName} Bridge`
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
        assetKey = meta.assetKey;
        const shortDist = dDef.name.split(' ')[0];
        const stopCustomLabel = railStopLabelGrid[i];
        label =
          stopCustomLabel
            ? stopCustomLabel
            : poi === 'home'
              ? homeAptLabel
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
        height = meta.height;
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
            : z === 'waterfront' && hash2d(dockHashSeed, c, r) < 0.35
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
    const activePool = (shapePool.length > 0 ? shapePool : scored).sort((a, b) => b.score - a.score);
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
      const isProt =
        t.id === opts.homeTileId ||
        t.isHome ||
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
  const nextWaterName =
    labelToArch === 'inland_corridor' || prev.city.geographyType === 'inland_corridor'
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

