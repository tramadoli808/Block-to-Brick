import { GRID_SIZE } from './data';
import type {
  District,
  GameState,
  GangId,
  PoiRecord,
  PoiType,
  RoadRecord,
  RoadType,
  Tile,
  ZoneType,
} from './types';

export interface GeneratedCity {
  gridSize: number;
  tiles: Tile[];
  districts: District[];
  pois: PoiRecord[];
  roads: RoadRecord[];
  homeTileId: string;
}

/* ============================================================================
   DETERMINISTIC PRNG & 2D NOISE
   ============================================================================ */

function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1337;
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
    valueNoise2d(seed + 101, x * 2, y * 2) * 0.28 +
    valueNoise2d(seed + 211, x * 4, y * 4) * 0.12
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

/* ============================================================================
   PUBLIC SPATIAL & DISTRICT HELPER API
   ============================================================================ */

function resolveTilesAndSize(gridOrState: GameState | Tile[], explicitSize?: number): { tiles: Tile[]; size: number } {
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
  const { tiles, size } = resolveTilesAndSize(gridOrState);
  const out: Tile[] = [];
  for (const t of tiles) {
    if (t.districtId !== districtId) continue;
    const nbrs = getNeighbors(tiles, t.col, t.row, false);
    const touchesOther = nbrs.length < 4 || nbrs.some((n) => n.districtId !== districtId || n.isWater);
    if (touchesOther) out.push(t);
  }
  // Suppress unused warning on size if needed
  void size;
  return out;
}

export function getFallbackHomeTileId(state: GameState): string {
  const homePoi = state.pois?.find((p) => p.poiType === 'home');
  if (homePoi) return homePoi.tileId;
  const homeLandmark = state.tiles.find((t) => t.landmark === 'home' || t.poiType === 'home');
  if (homeLandmark) return homeLandmark.id;
  const residential = state.tiles.find(
    (t) => t.isWalkable && !t.isRoad && !t.isWater && (t.zoneType === 'projects' || t.zoneType === 'hood')
  );
  return residential?.id ?? state.tiles.find((t) => t.isWalkable && !t.isWater)?.id ?? '1,1';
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
   5-PASS PROCEDURAL CITY PIPELINE
   ============================================================================ */

interface DistrictSeedSpec {
  id: string;
  name: string;
  zoneType: ZoneType;
  nx: number; // 0..1 normalized coord
  ny: number;
  weight: number;
}

const DISTRICT_TEMPLATES: DistrictSeedSpec[] = [
  { id: 'dist_projects_west', name: 'Oak Ct Projects', zoneType: 'projects', nx: 0.16, ny: 0.18, weight: 1.0 },
  { id: 'dist_projects_south', name: 'Marrow Concrete Tiers', zoneType: 'projects', nx: 0.14, ny: 0.50, weight: 0.92 },
  { id: 'dist_hood_north', name: 'Brick Row Flats', zoneType: 'hood', nx: 0.36, ny: 0.16, weight: 1.0 },
  { id: 'dist_hood_low', name: 'Ash Walk Stoops', zoneType: 'hood', nx: 0.25, ny: 0.78, weight: 0.98 },
  { id: 'dist_park_central', name: 'Willow Greenbelt', zoneType: 'park', nx: 0.52, ny: 0.20, weight: 0.85 },
  { id: 'dist_comm_strip', name: '4th Ave Market Strip', zoneType: 'commercial', nx: 0.40, ny: 0.45, weight: 1.08 },
  { id: 'dist_comm_canal', name: 'Canal Corridor', zoneType: 'commercial', nx: 0.56, ny: 0.58, weight: 0.96 },
  { id: 'dist_downtown_core', name: 'Civic Financial Core', zoneType: 'downtown', nx: 0.74, ny: 0.30, weight: 1.12 },
  { id: 'dist_downtown_mid', name: 'Midtown Glass Exchange', zoneType: 'downtown', nx: 0.84, ny: 0.52, weight: 0.98 },
  { id: 'dist_industrial_yard', name: 'Marrow Freight & Mills', zoneType: 'industrial', nx: 0.56, ny: 0.84, weight: 1.04 },
  { id: 'dist_suburbs_north', name: 'Cedar Ridge Estates', zoneType: 'suburbs', nx: 0.87, ny: 0.14, weight: 0.95 },
  { id: 'dist_suburbs_south', name: 'Ridgecrest Cul-de-Sacs', zoneType: 'suburbs', nx: 0.84, ny: 0.85, weight: 1.06 },
];

const ZONE_BUILDING_KEYS: Record<ZoneType, string[]> = {
  downtown: ['bldg_downtown_tower_01', 'bldg_downtown_tower_02', 'bldg_downtown_plaza_01'],
  commercial: ['bldg_comm_strip_01', 'bldg_comm_strip_02'],
  projects: ['bldg_project_midrise_01', 'bldg_project_midrise_02', 'bldg_project_courtyard_01'],
  hood: ['bldg_hood_rowhouse_01', 'bldg_hood_rowhouse_02'],
  suburbs: ['bldg_suburb_house_01', 'bldg_suburb_house_02'],
  industrial: ['bldg_industrial_factory_01', 'bldg_industrial_warehouse_01'],
  waterfront: ['bldg_waterfront_boathouse_01', 'bldg_waterfront_container_01'],
  park: ['env_park_trees', 'env_park_lot'],
};

const ZONE_STREET_NAMES: Record<ZoneType, string[]> = {
  downtown: ['Glass Exchange', 'Civic Plaza', 'Metro Tower', 'Harbor Spire', 'Exchange Ct'],
  commercial: ['Market Strip', 'Canal Ave Shop', 'Neon Arcade', 'Midtown Mart', '4th Ave Storefront'],
  projects: ['Oak Ct Block', 'Section-8 Tier', 'Lowline Brick', 'Cinder Walk', 'Redbrick Flats'],
  hood: ['Brick Row', 'Ash Walk Flat', 'Stoop Rowhouse', 'Marrow Corner', 'Elm Terrace'],
  suburbs: ['Cedar Lawn', 'Ridgecrest Dr', 'Maple Cul-de-Sac', 'Quiet Birch', 'Willow Manor'],
  industrial: ['Freight Depot', 'Foundry Spur', 'Ironworks Shed', 'Rail Yard Lot', 'Cargo Annex'],
  waterfront: ['Pier Slip', 'Harbor Boathouse', 'Dockside Lot', 'Container Quay', 'Canal Slip'],
  park: ['Willow Lawn', 'Greenbelt Grove', 'Pebble Clearing', 'Oak Meadow', 'Park Commons'],
};

const POI_ASSET_MAP: Record<PoiType, { assetKey: string; label: string; height: number; price: number; rent: number; owner: 'city' | null; isIndoor: boolean }> = {
  home: { assetKey: 'poi_home_apt', label: 'Oak Ct Apt 2B', height: 20, price: 0, rent: 0, owner: 'city', isIndoor: true },
  diner: { assetKey: 'poi_restaurant_diner', label: '4th St Diner', height: 15, price: 420, rent: 78, owner: 'city', isIndoor: true },
  liquor: { assetKey: 'poi_liquor_store', label: 'Corner Liquor & Lotto', height: 14, price: 320, rent: 64, owner: null, isIndoor: true },
  bar: { assetKey: 'poi_bar_lounge', label: 'Midnight Lounge & Bar', height: 16, price: 460, rent: 88, owner: null, isIndoor: true },
  gas_station: { assetKey: 'poi_gas_station', label: 'Metro Gas & Mini-Mart', height: 11, price: 390, rent: 74, owner: null, isIndoor: true },
  strip_mall: { assetKey: 'poi_strip_mall', label: 'Avenue Strip Mall', height: 14, price: 540, rent: 102, owner: null, isIndoor: true },
  transit_hub: { assetKey: 'poi_transit_hub', label: 'Metro Rail Transit Hub', height: 18, price: 0, rent: 0, owner: 'city', isIndoor: true },
  clinic: { assetKey: 'poi_clinic_medical', label: 'Mercy Clinic & DNA Lab', height: 20, price: 0, rent: 0, owner: 'city', isIndoor: true },
  courthouse: { assetKey: 'poi_courthouse', label: 'County Courthouse', height: 34, price: 0, rent: 0, owner: 'city', isIndoor: true },
  precinct: { assetKey: 'poi_precinct_pd', label: 'Central Police Precinct', height: 28, price: 0, rent: 0, owner: 'city', isIndoor: true },
  bank: { assetKey: 'poi_bank_civic', label: 'First Civic Bank', height: 38, price: 0, rent: 0, owner: 'city', isIndoor: true },
  pawn: { assetKey: 'poi_pawn_shop', label: 'Goldline Pawn & Armory', height: 16, price: 380, rent: 70, owner: null, isIndoor: true },
  stash_house: { assetKey: 'poi_stash_house', label: 'Alley Plug & Stash', height: 14, price: 310, rent: 54, owner: null, isIndoor: true },
  gym: { assetKey: 'poi_gym_boxing', label: 'Ironhouse Boxing Gym', height: 18, price: 360, rent: 62, owner: null, isIndoor: true },
  studio: { assetKey: 'poi_studio_rec', label: 'Midnight Sound Studio', height: 28, price: 680, rent: 132, owner: null, isIndoor: true },
  barber: { assetKey: 'poi_barber_shop', label: 'Fade Lab Barbershop', height: 16, price: 360, rent: 64, owner: 'city', isIndoor: true },
  laundromat: { assetKey: 'poi_laundromat', label: 'Spin Cycle Laundromat', height: 15, price: 320, rent: 56, owner: null, isIndoor: true },
  autoshop: { assetKey: 'poi_autoshop', label: 'Main St Auto Shop', height: 17, price: 440, rent: 82, owner: null, isIndoor: true },
  warehouse: { assetKey: 'poi_stash_house', label: 'Old Freight Warehouse', height: 17, price: 340, rent: 60, owner: null, isIndoor: true },
  factory: { assetKey: 'poi_factory_plant', label: 'Foundry & Freight Plant', height: 22, price: 520, rent: 96, owner: null, isIndoor: true },
  corner: { assetKey: 'poi_corner_store', label: '24/7 Corner Store', height: 13, price: 240, rent: 44, owner: null, isIndoor: true },
  dock: { assetKey: 'poi_dock_pier', label: 'Harbor Cargo Pier', height: 8, price: 410, rent: 76, owner: null, isIndoor: false },
  mansion: { assetKey: 'bldg_suburb_mansion_01', label: 'Ridgecrest Mansion', height: 22, price: 1450, rent: 245, owner: null, isIndoor: true },
  court: { assetKey: 'env_park_court', label: 'East Elm Court', height: 3, price: 0, rent: 0, owner: 'city', isIndoor: false },
  park: { assetKey: 'env_park_trees', label: 'Willow Park', height: 4, price: 0, rent: 0, owner: 'city', isIndoor: false },
};

export function generateProceduralCity(citySeed: number, gridSize = GRID_SIZE): GeneratedCity {
  const rng = createSeededRng(citySeed);
  const N = gridSize;

  // Per-cell working buffers (row-major: idx = r * N + c)
  const isWater = new Uint8Array(N * N);
  const waterKind: Array<'river' | 'lake' | 'pond' | null> = new Array(N * N).fill(null);
  const setWaterKind = (cellIdx: number, kind: 'river' | 'lake' | 'pond') => {
    waterKind[cellIdx] = kind;
  };
  const elevation = new Float32Array(N * N);
  const districtIdx = new Int16Array(N * N).fill(-1);
  const zoneGrid: ZoneType[] = new Array(N * N).fill('hood');
  const roadGrid: Array<RoadType | null> = new Array(N * N).fill(null);

  const idxOf = (c: number, r: number) => r * N + c;

  /* ---------------- PASS 1: NATURAL GEOGRAPHY & WATER ---------------- */
  // Meandering river crossing from West-South-West toward East-Center/South-East bay
  const riverBaseRow = N * (0.58 + (rng() - 0.5) * 0.14);
  const riverSlope = (rng() - 0.5) * 0.22;
  const phase = rng() * Math.PI * 2;
  const bayCol = Math.round(N * (0.34 + rng() * 0.28));
  const bayRow = Math.round(N * 0.68);

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const elev = fbm2d(citySeed + 17, c * 0.14, r * 0.14);
      elevation[i] = elev;

      const meander = Math.sin(c * 0.34 + phase) * 2.1 + (fbm2d(citySeed + 59, c * 0.18, r * 0.18) - 0.5) * 2.2;
      const riverY = riverBaseRow + (c - N * 0.5) * riverSlope + meander;
      const distToRiver = Math.abs(r - riverY);

      if (distToRiver <= 0.88) {
        isWater[i] = 1;
        setWaterKind(i, 'river');
      }

      // Small coastal/harbor basin along the lower curve of the river
      const distToBay = Math.hypot((c - bayCol) * 0.85, (r - bayRow) * 1.15);
      if (distToBay <= 2.35 && r >= riverY - 0.4) {
        isWater[i] = 1;
        setWaterKind(i, 'lake');
      }
    }
  }

  /* ---------------- PASS 2: DISTRICT SEEDING (VORONOI MACRO ZONES) ---------------- */
  const seeds = DISTRICT_TEMPLATES.map((tpl) => {
    const jitterC = (rng() - 0.5) * 1.8;
    const jitterR = (rng() - 0.5) * 1.8;
    let sc = clamp(Math.round(tpl.nx * (N - 1) + jitterC), 1, N - 2);
    let sr = clamp(Math.round(tpl.ny * (N - 1) + jitterR), 1, N - 2);
    // Push seed off water if it landed inside river
    if (isWater[idxOf(sc, sr)]) {
      for (let rad = 1; rad <= 4; rad++) {
        if (sr - rad >= 1 && !isWater[idxOf(sc, sr - rad)]) {
          sr -= rad;
          break;
        }
        if (sr + rad <= N - 2 && !isWater[idxOf(sc, sr + rad)]) {
          sr += rad;
          break;
        }
      }
    }
    return { ...tpl, seedCol: sc, seedRow: sr };
  });

  // Add 13th Waterfront Docks district descriptor (allocated dynamically along land-water edges)
  const waterfrontDistrictIndex = seeds.length;
  const allDistrictDefs = [
    ...seeds,
    {
      id: 'dist_waterfront_docks',
      name: 'Harbor & Docks',
      zoneType: 'waterfront' as ZoneType,
      nx: 0.45,
      ny: 0.65,
      weight: 1,
      seedCol: bayCol,
      seedRow: clamp(bayRow - 3, 1, N - 2),
    },
  ];

  // Assign each tile to nearest Voronoi seed with organic fbm warp
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const warp = (fbm2d(citySeed + 313, c * 0.22, r * 0.22) - 0.5) * 2.4;
      let bestIdx = 0;
      let bestScore = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const d = Math.hypot(c - seeds[s].seedCol, r - seeds[s].seedRow) / seeds[s].weight + warp * 0.35;
        if (d < bestScore) {
          bestScore = d;
          bestIdx = s;
        }
      }
      districtIdx[i] = bestIdx;
      zoneGrid[i] = seeds[bestIdx].zoneType;
    }
  }

  // Smooth district borders (2 cellular majority passes on land) so blocks cohere cleanly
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

  // Waterfront / Docks auto-placement on land-water borders adjacent to Industrial / Commercial / Hood
  const waterfrontBorderIndices: number[] = [];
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
        waterfrontBorderIndices.push(i);
      }
    }
  }
  for (const wi of waterfrontBorderIndices) {
    districtIdx[wi] = waterfrontDistrictIndex;
    zoneGrid[wi] = 'waterfront';
  }
  // Ensure water tiles carry waterfront/park zone tagging appropriately
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      if (isWater[i]) {
        zoneGrid[i] = 'waterfront';
        districtIdx[i] = waterfrontDistrictIndex;
      }
    }
  }

  // Carve a small scenic pond inside central park if possible
  for (let r = 2; r < N - 2; r++) {
    for (let c = 2; c < N - 2; c++) {
      const i = idxOf(c, r);
      if (!isWater[i] && zoneGrid[i] === 'park' && waterKind.every((wk) => wk !== 'pond')) {
        const allPark =
          zoneGrid[idxOf(c + 1, r)] === 'park' &&
          zoneGrid[idxOf(c, r + 1)] === 'park' &&
          zoneGrid[idxOf(c + 1, r + 1)] === 'park';
        if (allPark) {
          isWater[i] = 1;
          setWaterKind(i, 'pond');
          isWater[idxOf(c + 1, r)] = 1;
          setWaterKind(idxOf(c + 1, r), 'pond');
          zoneGrid[i] = 'park';
          zoneGrid[idxOf(c + 1, r)] = 'park';
        }
      }
    }
  }

  /* ---------------- PASS 3: ROAD & TRANSIT HIERARCHY ---------------- */
  // Arterials at clean spaced avenues connecting districts north-south & east-west
  const arterialCols = new Set([5, 11, 18].filter((v) => v < N - 1));
  const arterialRows = new Set([5, 11, 18].filter((v) => v < N - 1));

  // Secondary streets dividing blocks into ~2-3 tile sections
  const streetCols = new Set([2, 8, 14, 21].filter((v) => v < N - 1));
  const streetRows = new Set([2, 8, 14, 21].filter((v) => v < N - 1));

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      const isArt = arterialCols.has(c) || arterialRows.has(r);
      const isStr = !isArt && (streetCols.has(c) || streetRows.has(r));

      if (!isArt && !isStr) continue;

      if (isWater[i]) {
        // Auto-place bridges along arterial crossings + widely spaced streets (avoid adjacent bridge spam)
        const prevColBridge = c > 0 && roadGrid[idxOf(c - 1, r)] === 'bridge';
        const prevRowBridge = r > 0 && roadGrid[idxOf(c, r - 1)] === 'bridge';
        if (isArt || (!prevColBridge && !prevRowBridge && (c === 2 || c === 14 || r === 8 || r === 14))) {
          roadGrid[i] = 'bridge';
        }
        continue;
      }

      if (zoneGrid[i] === 'park' && !isArt) {
        roadGrid[i] = 'footpath';
      } else {
        roadGrid[i] = isArt ? 'arterial' : 'street';
      }
    }
  }

  // Dense project/hood/commercial blocks get select internal alleys & park footpaths
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      const i = idxOf(c, r);
      if (isWater[i] || roadGrid[i]) continue;
      const z = zoneGrid[i];
      if ((z === 'projects' || z === 'hood' || z === 'commercial') && c % 3 === 1 && r % 3 === 0) {
        // Add alley connector between streets if adjacent to a street/arterial
        const adjRoad =
          roadGrid[idxOf(c - 1, r)] ||
          roadGrid[idxOf(c + 1, r)] ||
          roadGrid[idxOf(c, r - 1)] ||
          roadGrid[idxOf(c, r + 1)];
        if (adjRoad && hash2d(citySeed + 701, c, r) < 0.45) {
          roadGrid[i] = 'alley';
        }
      } else if (z === 'park' && (c + r) % 4 === 0 && hash2d(citySeed + 809, c, r) < 0.35) {
        roadGrid[i] = 'footpath';
      }
    }
  }

  // Enforce bridge continuity: if any bridge tile touches water on an axis where a road stops, bridge the remaining 1-2 water tiles across that road line
  for (let r = 0; r < N; r++) {
    if (arterialRows.has(r) || streetRows.has(r)) {
      const hasAnyBridge = Array.from({ length: N }, (_, c) => roadGrid[idxOf(c, r)] === 'bridge').some(Boolean);
      if (hasAnyBridge || arterialRows.has(r)) {
        for (let c = 0; c < N; c++) {
          const i = idxOf(c, r);
          if (isWater[i] && waterKind[i] !== 'pond' && (arterialRows.has(r) || c === 2 || c === 14)) {
            roadGrid[i] = 'bridge';
          }
        }
      }
    }
  }
  for (let c = 0; c < N; c++) {
    if (arterialCols.has(c) || streetCols.has(c)) {
      const hasAnyBridge = Array.from({ length: N }, (_, r) => roadGrid[idxOf(c, r)] === 'bridge').some(Boolean);
      if (hasAnyBridge || arterialCols.has(c)) {
        for (let r = 0; r < N; r++) {
          const i = idxOf(c, r);
          if (isWater[i] && waterKind[i] !== 'pond' && (arterialCols.has(c) || r === 8 || r === 14)) {
            roadGrid[i] = 'bridge';
          }
        }
      }
    }
  }

  // Flood-fill walkability check from central arterial intersection -> ensure every non-water land pocket is connected via bridges
  const centerSeedCol = 5;
  const centerSeedRow = 5;
  const bfsReachable = () => {
    const seen = new Uint8Array(N * N);
    const q: Array<[number, number]> = [[centerSeedCol, centerSeedRow]];
    seen[idxOf(centerSeedCol, centerSeedRow)] = 1;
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
        const walkable = !isWater[ni] || roadGrid[ni] === 'bridge';
        if (!walkable) continue;
        seen[ni] = 1;
        q.push([nc, nr]);
      }
    }
    return seen;
  };

  for (let attempt = 0; attempt < 6; attempt++) {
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
    // Find nearest reachable tile and bridge straight across water between them
    let bestC = centerSeedCol;
    let bestR = centerSeedRow;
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

  /* ---------------- PASS 4: LOT SUBDIVISION & POI PLACEMENT ---------------- */
  const lotIdGrid: Array<string | undefined> = new Array(N * N).fill(undefined);
  const lotWGrid = new Uint8Array(N * N).fill(1);
  const lotHGrid = new Uint8Array(N * N).fill(1);
  const lotAnchorGrid = new Uint8Array(N * N).fill(1);

  let lotCounter = 1;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idxOf(c, r);
      if (isWater[i] || roadGrid[i] || lotIdGrid[i]) continue;
      const z = zoneGrid[i];
      const canMulti = z === 'downtown' || z === 'industrial' || z === 'projects' || z === 'commercial' || z === 'park';

      // Attempt 2x2 lot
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
        !lotIdGrid[idxOf(c + 1, r)] &&
        !lotIdGrid[idxOf(c, r + 1)] &&
        !lotIdGrid[idxOf(c + 1, r + 1)] &&
        zoneGrid[idxOf(c + 1, r)] === z &&
        zoneGrid[idxOf(c, r + 1)] === z &&
        zoneGrid[idxOf(c + 1, r + 1)] === z &&
        hash2d(citySeed + 907, c, r) < (z === 'downtown' || z === 'industrial' ? 0.55 : 0.38);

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

      // Attempt 2x1 horizontal lot
      const can2x1 =
        c + 1 < N &&
        !isWater[idxOf(c + 1, r)] &&
        !roadGrid[idxOf(c + 1, r)] &&
        !lotIdGrid[idxOf(c + 1, r)] &&
        zoneGrid[idxOf(c + 1, r)] === z &&
        hash2d(citySeed + 941, c, r) < 0.42;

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

      // Attempt 1x2 vertical lot
      const can1x2 =
        r + 1 < N &&
        !isWater[idxOf(c, r + 1)] &&
        !roadGrid[idxOf(c, r + 1)] &&
        !lotIdGrid[idxOf(c, r + 1)] &&
        zoneGrid[idxOf(c, r + 1)] === z &&
        hash2d(citySeed + 977, c, r) < 0.35;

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

      // Fallback 1x1 lot
      lotIdGrid[i] = `lot_${lotCounter++}`;
      lotWGrid[i] = 1;
      lotHGrid[i] = 1;
      lotAnchorGrid[i] = 1;
    }
  }

  // POI placement onto road-adjacent lots matching zone preferences
  const poiGrid: Array<PoiType | null> = new Array(N * N).fill(null);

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
          if (isWater[i] || roadGrid[i] || poiGrid[i]) continue;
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
    const fallback = filterCandidates(['commercial', 'hood', 'projects', 'downtown', 'industrial', 'suburbs', 'park', 'waterfront'], false);
    return fallback.length > 0 ? pick(fallback, rng) : 0;
  };

  // Guaranteed primary POIs + secondary urban density POIs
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
    { poi: 'transit_hub', zones: ['downtown', 'commercial'] },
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

  /* ---------------- PASS 5: GANG TURF & TILE METADATA BUILD ---------------- */
  // Map gang territories to contiguous land districts/clusters (never suburbs, park, civic POIs, roads, or water)
  const assignGangForTile = (c: number, r: number, z: ZoneType, poi: PoiType | null): GangId | null => {
    if (poi === 'home' || poi === 'precinct' || poi === 'courthouse' || poi === 'bank' || poi === 'clinic' || poi === 'park' || poi === 'court' || poi === 'mansion') {
      return null;
    }
    if (z === 'suburbs' || z === 'park') return null;

    if (z === 'projects') return r < N * 0.42 ? 'g4' : 'g3';
    if (z === 'hood') return r < N * 0.48 ? 'g4' : 'g3';
    if (z === 'waterfront') return 'g6';
    if (z === 'industrial') return c < N * 0.56 ? 'g6' : 'g5';
    if (z === 'commercial') return c < N * 0.5 ? 'g1' : 'g2';
    if (z === 'downtown') {
      // Only outer edge downtown blocks hold crew presence
      return c < N * 0.72 && r > N * 0.42 ? 'g5' : null;
    }
    return null;
  };

  const tiles: Tile[] = [];
  const pois: PoiRecord[] = [];
  const roads: RoadRecord[] = [];
  let homeTileId = '1,1';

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

      // Determine semantic assetKey + props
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
        label = wk === 'pond' ? 'Willow Park Pond' : wk === 'lake' ? 'Harbor Bay' : 'Marrow River';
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
            ? 'River Steel Bridge'
            : roadType === 'arterial'
              ? `${dDef.name} Ave`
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
        label = meta.label;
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

        gangId = assignGangForTile(c, r, z, poi);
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
        // Standard zone building or park/greenbelt tile
        const pool = ZONE_BUILDING_KEYS[z];
        const bKey = pool[Math.floor(hash2d(citySeed + 601, c, r) * pool.length) % pool.length];
        assetKey =
          z === 'park' && elevation[i] > 0.64
            ? 'env_greenbelt_hill'
            : z === 'waterfront' && hash2d(citySeed + 631, c, r) < 0.35
              ? 'env_dock_pier'
              : bKey;

        const namePool = ZONE_STREET_NAMES[z];
        label = `${namePool[Math.floor(hash2d(citySeed + 647, c, r) * namePool.length) % namePool.length]} ${c}${r}`;
        isIndoor = z !== 'park' && assetKey !== 'env_dock_pier';

        if (z === 'projects') {
          price = 175 + Math.floor(rng() * 115);
          rent = 32 + Math.floor(rng() * 22);
          height = 17 + Math.floor(rng() * 12);
          heat = 32 + Math.floor(rng() * 26);
          rep = 22 + Math.floor(rng() * 18);
          footTraffic = 62 + Math.floor(rng() * 24);
          visibility = 36 + Math.floor(rng() * 20);
        } else if (z === 'hood') {
          price = 210 + Math.floor(rng() * 130);
          rent = 38 + Math.floor(rng() * 24);
          height = 12 + Math.floor(rng() * 9);
          heat = 26 + Math.floor(rng() * 22);
          rep = 18 + Math.floor(rng() * 18);
          footTraffic = 52 + Math.floor(rng() * 22);
          visibility = 46 + Math.floor(rng() * 22);
        } else if (z === 'commercial') {
          price = 360 + Math.floor(rng() * 190);
          rent = 65 + Math.floor(rng() * 36);
          height = 14 + Math.floor(rng() * 12);
          heat = 16 + Math.floor(rng() * 16);
          rep = 14 + Math.floor(rng() * 16);
          footTraffic = 74 + Math.floor(rng() * 20);
          visibility = 72 + Math.floor(rng() * 18);
        } else if (z === 'downtown') {
          price = 640 + Math.floor(rng() * 360);
          rent = 120 + Math.floor(rng() * 62);
          height = 30 + Math.floor(rng() * 30);
          heat = 16 + Math.floor(rng() * 18);
          rep = 20 + Math.floor(rng() * 18);
          footTraffic = 84 + Math.floor(rng() * 14);
          visibility = 80 + Math.floor(rng() * 16);
        } else if (z === 'industrial') {
          price = 290 + Math.floor(rng() * 160);
          rent = 52 + Math.floor(rng() * 28);
          height = 15 + Math.floor(rng() * 10);
          heat = 18 + Math.floor(rng() * 16);
          rep = 14 + Math.floor(rng() * 12);
          footTraffic = 34 + Math.floor(rng() * 20);
          visibility = 34 + Math.floor(rng() * 18);
          if (hash2d(citySeed + 719, c, r) < 0.35) propKeys.push('prop_smokestack');
        } else if (z === 'waterfront') {
          price = 340 + Math.floor(rng() * 160);
          rent = 62 + Math.floor(rng() * 30);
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
          // suburbs
          price = 520 + Math.floor(rng() * 280);
          rent = 88 + Math.floor(rng() * 44);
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

        gangId = assignGangForTile(c, r, z, null);
        if (!owner && gangId) owner = gangId;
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
        isWalkable,
        isIndoor,
        footTraffic,
        visibility,
        heatLevel: heat,
        turfOwnerId: gangId,
        poiType: poi,
        landmark: poi,
        assetKey,
        propKeys: propKeys.length > 0 ? propKeys : undefined,
        rotation: ((c + r) % 4) as 0 | 1 | 2 | 3,
        lotId: lotIdGrid[i],
        lotWidth: lotWGrid[i],
        lotHeight: lotHGrid[i],
        isLotAnchor: Boolean(lotAnchorGrid[i]),
        elevation: Number(elevation[i].toFixed(2)),
        label,
        owner,
        gangId,
        price,
        rent,
        heat,
        rep,
        height,
        upgradeLevel: 0,
        isFront: false,
        hasGraffiti: Boolean(gangId && rng() < 0.65),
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

  return {
    gridSize: N,
    tiles,
    districts,
    pois,
    roads,
    homeTileId,
  };
}
