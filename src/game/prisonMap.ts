/**
 * Deterministic procedural 18x18 isometric prison campus generator.
 * Guarantees every facility includes an outer patrol road, razor-wire fence,
 * 4 corner guard towers, central exercise yard / iron pit, 3 gang wings
 * (South Yard, Iron Block, East Pod), and all interactive prison buildings,
 * while rotating/shuffling layouts per seed for replayability.
 */

import type { PrisonGangId, PrisonState } from './types';

export const PRISON_GRID_SIZE = 18;

export type PrisonMaterialVariant = 'concrete' | 'red_brick' | 'steel_block';

export type PrisonYardPropKind = 'hoop' | 'iron_rack' | 'bench' | 'floodlight_mast';

export interface PrisonYardProp {
  id: string;
  kind: PrisonYardPropKind;
  col: number;
  row: number;
  facing: 'N' | 'S' | 'E' | 'W';
  seed: number;
}

export type PrisonActivitySpotKind =
  | 'lift_iron'
  | 'hoop_play'
  | 'alley_deal'
  | 'bench_sit'
  | 'pod_loiter';

export interface PrisonActivitySpot {
  id: string;
  kind: PrisonActivitySpotKind;
  col: number;
  row: number;
  facing: 'N' | 'S' | 'E' | 'W';
  /** Optional partner spot index for alley huddles or pickup basketball passes */
  pairGroup?: string;
}

export interface PrisonCoCheckpoint {
  col: number;
  row: number;
  kind: 'door_check' | 'alley_sweep';
  facing: 'N' | 'S' | 'E' | 'W';
}

export type PrisonTileKind =
  | 'perimeter_road'
  | 'wall_fence'
  | 'sally_gate'
  | 'tower'
  | 'walkway'
  | 'turf_dirt'
  | 'yard_concrete'
  | 'yard_court'
  | 'iron_pit'
  | 'pod_b'
  | 'iron_block'
  | 'east_pod'
  | 'mess_commissary'
  | 'infirmary'
  | 'work_block'
  | 'admin_gate'
  | 'solitary';

export type PrisonZoneId =
  | 'pod_b'
  | 'yard'
  | 'commissary'
  | 'infirmary'
  | 'work_block'
  | 'iron_block'
  | 'east_pod'
  | 'admin_gate'
  | 'solitary';

export interface PrisonTile {
  col: number;
  row: number;
  kind: PrisonTileKind;
  zoneId: PrisonZoneId | null;
  walkable: boolean;
  height: number; // isometric extrusion in logical px at zoom 1
  roofColor: string;
  wallColor: string;
  gangId?: PrisonGangId;
  hasWindowRow?: boolean;
  isDoor?: boolean;
  /** Architectural massing role for multi-tier silhouette variation */
  tierRole?: 'wing' | 'monitor' | 'core' | 'stair_tower' | 'smokestack';
  /** Bitmask: 1=N(r-1), 2=E(c+1), 4=S(r+1), 8=W(c-1) for matching wing or wall neighbors */
  neighborMask?: number;
}

export interface PrisonZone {
  id: PrisonZoneId;
  label: string;
  subtitle: string;
  gangId?: PrisonGangId;
  accentColor: string;
  doorCol: number;
  doorRow: number;
  centerCol: number;
  centerRow: number;
  tiles: Array<{ col: number; row: number }>;
}

export interface PrisonTowerAnchor {
  col: number;
  row: number;
  phaseOffset: number;
  baseAngle: number;
}

export interface PrisonPathPoint {
  col: number;
  row: number;
}

export interface PrisonCampusMap {
  seed: number;
  facilityName: string;
  materialVariant: PrisonMaterialVariant;
  yardVariant: 'square_court' | 'split_iron' | 'open_quad';
  gridSize: number;
  tiles: PrisonTile[];
  zones: Record<PrisonZoneId, PrisonZone>;
  zoneList: PrisonZone[];
  towers: PrisonTowerAnchor[];
  yardProps: PrisonYardProp[];
  activitySpots: PrisonActivitySpot[];
  coCheckpoints: PrisonCoCheckpoint[];
  coRoutes: PrisonPathPoint[][];
  inmateRoutes: PrisonPathPoint[][];
  podFrontSpots: PrisonPathPoint[];
  cruiserWaypoints: PrisonPathPoint[];
}

const FACILITY_PREFIXES = [
  'Blackwood',
  'Ironwater',
  'Redstone',
  'Oakridge',
  'Ashford',
  'Crossgate',
  'Coldhaven',
  'Millbrook',
];
const FACILITY_SUFFIXES = [
  'State Correctional',
  'County Annex',
  'Penitentiary',
  'Detention Complex',
  'Correctional Yard',
];

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable facility seed derived from city seed + persistent sentence traits */
export function computePrisonMapSeed(citySeed: number, pr: PrisonState): number {
  let h = citySeed | 0;
  const sig = `${pr.cellmateName}|${pr.cellmateSkin}|${pr.cellmateHair}`;
  for (let i = 0; i < sig.length; i++) {
    h = Math.imul(h ^ sig.charCodeAt(i), 16777619);
  }
  return (h ^ 0x5f3759df) >>> 0;
}

interface Rect {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

export function generatePrisonCampus(seed: number): PrisonCampusMap {
  const rng = mulberry32(seed);
  const N = PRISON_GRID_SIZE;
  const facilityName = `${FACILITY_PREFIXES[Math.floor(rng() * FACILITY_PREFIXES.length)]} ${
    FACILITY_SUFFIXES[Math.floor(rng() * FACILITY_SUFFIXES.length)]
  }`;

  const materialVariants: readonly PrisonMaterialVariant[] = [
    'concrete',
    'red_brick',
    'steel_block',
  ];
  const materialVariant = materialVariants[Math.floor(rng() * materialVariants.length)];

  const yardVariants: Array<PrisonCampusMap['yardVariant']> = [
    'square_court',
    'split_iron',
    'open_quad',
  ];
  const yardVariant = yardVariants[Math.floor(rng() * yardVariants.length)];
  const rot = Math.floor(rng() * 4);
  const flip = rng() < 0.5;

  const transformCoord = (c: number, r: number): { col: number; row: number } => {
    let x = c;
    let y = r;
    if (flip) x = N - 1 - x;
    for (let i = 0; i < rot; i++) {
      const nx = N - 1 - y;
      const ny = x;
      x = nx;
      y = ny;
    }
    return { col: x, row: y };
  };

  const transformRect = (rect: Rect): Rect => {
    const a = transformCoord(rect.c0, rect.r0);
    const b = transformCoord(rect.c1, rect.r1);
    return {
      c0: Math.min(a.col, b.col),
      r0: Math.min(a.row, b.row),
      c1: Math.max(a.col, b.col),
      r1: Math.max(a.row, b.row),
    };
  };

  // Initialize base 18x18 grid
  const tiles: PrisonTile[] = [];
  const getT = (c: number, r: number) => tiles[r * N + c];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const isRoad = c === 0 || r === 0 || c === N - 1 || r === N - 1;
      const isWall = !isRoad && (c === 1 || r === 1 || c === N - 2 || r === N - 2);
      const isTower =
        (c === 1 && r === 1) ||
        (c === N - 2 && r === 1) ||
        (c === 1 && r === N - 2) ||
        (c === N - 2 && r === N - 2);
      tiles.push({
        col: c,
        row: r,
        kind: isTower
          ? 'tower'
          : isRoad
            ? 'perimeter_road'
            : isWall
              ? 'wall_fence'
              : 'walkway',
        zoneId: null,
        walkable: !isRoad && !isWall,
        height: isTower ? 58 : isWall ? 16 : 0,
        roofColor: isTower ? '#4c5460' : isWall ? '#424852' : '#2c3038',
        wallColor: isTower ? '#2a2f37' : isWall ? '#242930' : '#252930',
      });
    }
  }

  // Slight dry dirt border inside the concrete compound
  for (let r = 2; r <= N - 3; r++) {
    for (let c = 2; c <= N - 3; c++) {
      if (c === 2 || r === 2 || c === N - 3 || r === N - 3) {
        const t = getT(c, r);
        t.kind = 'turf_dirt';
        t.roofColor = '#282622';
        t.wallColor = '#22201c';
      }
    }
  }

  // Base canonical layout inside 2..15 × 2..15 (guaranteed walkable cross spine + perimeter walkway)
  const zoneMeta: Record<
    PrisonZoneId,
    {
      label: string;
      subtitle: string;
      rect: Rect;
      kind: PrisonTileKind;
      height: number;
      roofColor: string;
      wallColor: string;
      accentColor: string;
      gangId?: PrisonGangId;
      hasWindowRow?: boolean;
      walkable: boolean;
      doorSide: 'N' | 'S' | 'E' | 'W';
    }
  > = {
    // NW Wing: Pod B (Player's home cell block — tall 3-tier max-security cell house)
    pod_b: {
      label: 'Pod B · Cell Block',
      subtitle: 'Your bunk, cellmate & shakedowns',
      rect: { c0: 3, r0: 3, c1: 6, r1: 5 },
      kind: 'pod_b',
      height: 30,
      roofColor: '#48505c',
      wallColor: '#313742',
      accentColor: '#ff923c',
      hasWindowRow: true,
      walkable: false,
      doorSide: 'S',
    },
    // NE Wing: East Pod (East Pod gang turf — stepped cellblock with guard stair turret)
    east_pod: {
      label: 'East Pod',
      subtitle: 'Tight loyalty · +$8/m & fewer sweeps',
      rect: { c0: 11, r0: 3, c1: 14, r1: 5 },
      kind: 'east_pod',
      height: 28,
      roofColor: '#3b4f45',
      wallColor: '#293830',
      accentColor: '#2e8b57',
      gangId: 'east_pod',
      hasWindowRow: true,
      walkable: false,
      doorSide: 'S',
    },
    // West flank: Infirmary & Psych (clean stepped medical pavilion)
    infirmary: {
      label: 'Infirmary & Psych',
      subtitle: 'Medical triage, psych & injury rehab',
      rect: { c0: 3, r0: 7, c1: 4, r1: 10 },
      kind: 'infirmary',
      height: 24,
      roofColor: '#565d68',
      wallColor: '#3c434d',
      accentColor: '#d96363',
      hasWindowRow: true,
      walkable: false,
      doorSide: 'E',
    },
    // East flank: Iron Block (massive brutalist lockdown tower)
    iron_block: {
      label: 'Iron Block',
      subtitle: 'Smuggling ties · cheaper commissary',
      rect: { c0: 13, r0: 7, c1: 14, r1: 10 },
      kind: 'iron_block',
      height: 36,
      roofColor: '#3a4a5e',
      wallColor: '#283442',
      accentColor: '#4a7ba7',
      gangId: 'iron_block',
      hasWindowRow: true,
      walkable: false,
      doorSide: 'W',
    },
    // SW Wing: Mess Hall & Commissary (wide low industrial hall)
    commissary: {
      label: 'Mess & Commissary',
      subtitle: 'Buy trays, fresh goods & kitchen shift',
      rect: { c0: 3, r0: 12, c1: 6, r1: 14 },
      kind: 'mess_commissary',
      height: 19,
      roofColor: '#574e44',
      wallColor: '#3b352e',
      accentColor: '#c8963e',
      walkable: false,
      doorSide: 'N',
    },
    // South Center: Admin & Sally Port Gate (formal command gatehouse tower)
    admin_gate: {
      label: 'Admin & Sally Port',
      subtitle: 'Appeals, legal desk & escape fence',
      rect: { c0: 8, r0: 13, c1: 10, r1: 14 },
      kind: 'admin_gate',
      height: 24,
      roofColor: '#4e484a',
      wallColor: '#363032',
      accentColor: '#d8d4c8',
      hasWindowRow: true,
      walkable: false,
      doorSide: 'N',
    },
    // SE Wing: Work Block (Laundry & Library + boiler smokestack)
    work_block: {
      label: 'Work Block',
      subtitle: 'Laundry room & law library shifts',
      rect: { c0: 12, r0: 12, c1: 14, r1: 14 },
      kind: 'work_block',
      height: 21,
      roofColor: '#454852',
      wallColor: '#30333b',
      accentColor: '#9896a3',
      walkable: false,
      doorSide: 'N',
    },
    // Central Yard & Iron Pit (South Yard gang turf)
    yard: {
      label: 'South Yard & Iron Pit',
      subtitle: 'Iron sets, calisthenics & yard crew',
      rect: { c0: 6, r0: 7, c1: 11, r1: 10 },
      kind: 'yard_concrete',
      height: 0,
      roofColor: '#333841',
      wallColor: '#282c34',
      accentColor: '#b23a3a',
      gangId: 'south_yard',
      walkable: true,
      doorSide: 'N',
    },
    // North Center: Stark Solitary Wing ("The Hole" — grim low concrete bunker)
    solitary: {
      label: 'Solitary · The Hole',
      subtitle: 'Lock-down isolation wing',
      rect: { c0: 8, r0: 3, c1: 9, r1: 4 },
      kind: 'solitary',
      height: 15,
      roofColor: '#2a2d33',
      wallColor: '#1d2026',
      accentColor: '#ff7b2e',
      hasWindowRow: false,
      walkable: false,
      doorSide: 'S',
    },
  };

  // Transform sally port wall opening aligned with admin_gate on outer wall
  const sallyA = transformCoord(8, 16);
  const sallyB = transformCoord(9, 16);
  for (const sc of [sallyA, sallyB]) {
    const wt = getT(sc.col, sc.row);
    wt.kind = 'sally_gate';
    wt.roofColor = '#3f3834';
    wt.wallColor = '#2b2624';
    wt.height = 11;
  }

  const zones = {} as Record<PrisonZoneId, PrisonZone>;
  const zoneIds: PrisonZoneId[] = [
    'pod_b',
    'yard',
    'commissary',
    'infirmary',
    'work_block',
    'iron_block',
    'east_pod',
    'admin_gate',
    'solitary',
  ];

  const dirVec: Record<'N' | 'S' | 'E' | 'W', [number, number]> = {
    N: [0, -1],
    S: [0, 1],
    E: [1, 0],
    W: [-1, 0],
  };

  // Stamp buildings & zones
  for (const zid of zoneIds) {
    const m = zoneMeta[zid];
    const r = transformRect(m.rect);
    const zTiles: Array<{ col: number; row: number }> = [];
    let sumC = 0;
    let sumR = 0;

    for (let row = r.r0; row <= r.r1; row++) {
      for (let col = r.c0; col <= r.c1; col++) {
        const t = getT(col, row);
        t.kind = m.kind;
        t.zoneId = zid;
        t.walkable = m.walkable;
        t.height = m.height;
        t.roofColor = m.roofColor;
        t.wallColor = m.wallColor;
        t.gangId = m.gangId;
        t.hasWindowRow = Boolean(m.hasWindowRow);
        t.tierRole = m.height > 0 ? 'wing' : undefined;
        zTiles.push({ col, row });
        sumC += col;
        sumR += row;
      }
    }

    // Apply dramatic stepped multi-tier heights & roles inside each wing
    if (!m.walkable && zTiles.length > 0) {
      const spanC = Math.max(1, r.c1 - r.c0);
      const spanR = Math.max(1, r.r1 - r.r0);
      const midC = (r.c0 + r.c1) * 0.5;
      const midR = (r.r0 + r.r1) * 0.5;
      for (let i = 0; i < zTiles.length; i++) {
        const { col, row } = zTiles[i];
        const t = getT(col, row);
        const isCenterC = Math.abs(col - midC) <= 0.55;
        const isCenterR = Math.abs(row - midR) <= 0.55;
        const isCornerNW = col === r.c0 && row === r.r0;
        const isCornerNE = col === r.c1 && row === r.r0;

        if (zid === 'pod_b') {
          if (isCornerNW) {
            t.height = 42;
            t.tierRole = 'stair_tower';
          } else if (isCenterR && spanC >= 2) {
            t.height = 36;
            t.tierRole = 'monitor';
          } else {
            t.height = 28;
            t.tierRole = 'wing';
          }
        } else if (zid === 'east_pod') {
          if (isCornerNE) {
            t.height = 40;
            t.tierRole = 'stair_tower';
          } else if (isCenterR) {
            t.height = 34;
            t.tierRole = 'monitor';
          } else {
            t.height = 26;
            t.tierRole = 'wing';
          }
        } else if (zid === 'iron_block') {
          if (isCenterC && isCenterR) {
            t.height = 44;
            t.tierRole = 'core';
          } else if (row === r.r0 || row === r.r1) {
            t.height = 32;
            t.tierRole = 'wing';
          } else {
            t.height = 40;
            t.tierRole = 'monitor';
          }
        } else if (zid === 'infirmary') {
          if (isCornerNW) {
            t.height = 33;
            t.tierRole = 'core';
          } else {
            t.height = 24;
            t.tierRole = 'wing';
          }
        } else if (zid === 'commissary') {
          if (isCenterR && isCenterC) {
            t.height = 24;
            t.tierRole = 'monitor';
          } else {
            t.height = 18;
            t.tierRole = 'wing';
          }
        } else if (zid === 'work_block') {
          if (isCornerNE) {
            t.height = 28;
            t.tierRole = 'smokestack';
          } else if (isCenterR) {
            t.height = 24;
            t.tierRole = 'monitor';
          } else {
            t.height = 19;
            t.tierRole = 'wing';
          }
        } else if (zid === 'admin_gate') {
          if (isCenterC && (spanC >= 2 || isCenterR)) {
            t.height = 35;
            t.tierRole = 'core';
          } else {
            t.height = 23;
            t.tierRole = 'wing';
          }
        } else if (zid === 'solitary') {
          t.height = i === 0 ? 17 : 15;
          t.tierRole = i === 0 ? 'core' : 'wing';
        }
        void spanR;
      }
    }

    // Apply procedural yard interior detail (court + iron pit)
    if (zid === 'yard') {
      for (let i = 0; i < zTiles.length; i++) {
        const { col, row } = zTiles[i];
        const t = getT(col, row);
        const relC = col - r.c0;
        const relR = row - r.r0;
        if (yardVariant === 'square_court') {
          if (relC <= 2) t.kind = 'yard_court';
          else if (relC >= 4 && relR >= 1 && relR <= 2) t.kind = 'iron_pit';
        } else if (yardVariant === 'split_iron') {
          if (relC >= 2 && relC <= 3) t.kind = 'iron_pit';
          else if (relR >= 1 && relR <= 2) t.kind = 'yard_court';
        } else {
          if (relC >= 1 && relC <= 4 && relR >= 1 && relR <= 2) t.kind = 'yard_court';
          if (relC === 0 && (relR === 0 || relR === 3)) t.kind = 'iron_pit';
          if (relC === 5 && (relR === 0 || relR === 3)) t.kind = 'iron_pit';
        }
      }
    }

    // Compute door tile right outside the transformed building face
    const midCanonC = Math.round((m.rect.c0 + m.rect.c1) * 0.5);
    const midCanonR = Math.round((m.rect.r0 + m.rect.r1) * 0.5);
    const [dvC, dvR] = dirVec[m.doorSide];
    let doorCanonC = midCanonC;
    let doorCanonR = midCanonR;
    if (m.doorSide === 'N') doorCanonR = m.rect.r0 - 1;
    else if (m.doorSide === 'S') doorCanonR = m.rect.r1 + 1;
    else if (m.doorSide === 'W') doorCanonC = m.rect.c0 - 1;
    else if (m.doorSide === 'E') doorCanonC = m.rect.c1 + 1;

    // Fallback to center for walkable yard
    const doorPt = m.walkable
      ? transformCoord(midCanonC, midCanonR)
      : transformCoord(doorCanonC, doorCanonR);
    void dvC;
    void dvR;

    const dt = getT(
      Math.max(2, Math.min(N - 3, doorPt.col)),
      Math.max(2, Math.min(N - 3, doorPt.row))
    );
    if (!m.walkable) {
      dt.isDoor = true;
      dt.walkable = true;
      if (dt.kind === 'turf_dirt') {
        dt.kind = 'walkway';
        dt.roofColor = '#2c3038';
      }
    }

    zones[zid] = {
      id: zid,
      label: m.label,
      subtitle: m.subtitle,
      gangId: m.gangId,
      accentColor: m.accentColor,
      doorCol: dt.col,
      doorRow: dt.row,
      centerCol: sumC / zTiles.length,
      centerRow: sumR / zTiles.length,
      tiles: zTiles,
    };
  }

  // Ensure 4 corner watchtower anchors with sweeping angles aimed into the compound
  const towers: PrisonTowerAnchor[] = [
    { col: 1, row: 1, phaseOffset: 0.0, baseAngle: Math.PI * 0.25 },
    { col: N - 2, row: 1, phaseOffset: 1.7, baseAngle: Math.PI * 0.75 },
    { col: N - 2, row: N - 2, phaseOffset: 3.1, baseAngle: -Math.PI * 0.75 },
    { col: 1, row: N - 2, phaseOffset: 4.6, baseAngle: -Math.PI * 0.25 },
  ];

  // Build deterministic patrol & inmate stroll routes around the quad ring (5..12)
  const mapRoute = (pts: Array<[number, number]>): PrisonPathPoint[] =>
    pts.map(([c, r]) => {
      const p = transformCoord(c, r);
      return { col: p.col, row: p.row };
    });

  const coRoutes: PrisonPathPoint[][] = [
    mapRoute([
      [5, 6],
      [12, 6],
      [12, 11],
      [5, 11],
    ]),
    mapRoute([
      [2, 6],
      [7, 6],
      [7, 11],
      [2, 11],
    ]),
    mapRoute([
      [15, 2],
      [15, 15],
      [11, 15],
      [11, 11],
      [12, 11],
      [12, 6],
      [15, 6],
    ]),
    mapRoute([
      [7, 11],
      [11, 11],
      [11, 12],
      [7, 12],
    ]),
  ];

  const inmateRoutes: PrisonPathPoint[][] = [
    mapRoute([
      [6.3, 7.2],
      [10.7, 7.2],
      [10.7, 9.8],
      [6.3, 9.8],
    ]),
    mapRoute([
      [7.0, 8.2],
      [9.5, 8.2],
      [9.5, 9.4],
      [7.0, 9.4],
    ]),
    mapRoute([
      [5.5, 6.0],
      [10.5, 6.0],
    ]),
    mapRoute([
      [5.5, 11.2],
      [11.5, 11.2],
    ]),
  ];

  const podFrontSpots: PrisonPathPoint[] = [
    zones.pod_b,
    zones.east_pod,
    zones.iron_block,
    zones.commissary,
  ].map((z) => ({ col: z.doorCol, row: z.doorRow }));

  // Outer perimeter road cruiser loop (exact tile centers of ring 0 / 17)
  const cruiserWaypoints: PrisonPathPoint[] = [
    { col: 0, row: 0 },
    { col: N - 1, row: 0 },
    { col: N - 1, row: N - 1 },
    { col: 0, row: N - 1 },
  ];

  // Compute neighbor bitmasks (1=N, 2=E, 4=S, 8=W) for seamless wing roofs & fence orientation
  const isWallGroup = (k: PrisonTileKind) => k === 'wall_fence' || k === 'sally_gate' || k === 'tower';
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const t = getT(c, r);
      let mask = 0;
      const checkNeighbor = (nc: number, nr: number): boolean => {
        if (nc < 0 || nr < 0 || nc >= N || nr >= N) return false;
        const nt = getT(nc, nr);
        if (isWallGroup(t.kind)) return isWallGroup(nt.kind);
        if (t.zoneId && t.height > 0) return nt.zoneId === t.zoneId && nt.height > 0;
        return nt.kind === t.kind;
      };
      if (checkNeighbor(c, r - 1)) mask |= 1;
      if (checkNeighbor(c + 1, r)) mask |= 2;
      if (checkNeighbor(c, r + 1)) mask |= 4;
      if (checkNeighbor(c - 1, r)) mask |= 8;
      t.neighborMask = mask;
    }
  }

  // Deterministic yard props (hoops, iron racks, benches, floodlight masts)
  const yardProps: PrisonYardProp[] = [];
  const transformFacing = (f: 'N' | 'S' | 'E' | 'W'): 'N' | 'S' | 'E' | 'W' => {
    const vec: Record<'N' | 'S' | 'E' | 'W', [number, number]> = {
      N: [0, -1],
      E: [1, 0],
      S: [0, 1],
      W: [-1, 0],
    };
    let [dx, dy] = vec[f];
    if (flip) dx = -dx;
    for (let i = 0; i < rot; i++) {
      const nx = -dy;
      const ny = dx;
      dx = nx;
      dy = ny;
    }
    if (dx > 0) return 'E';
    if (dx < 0) return 'W';
    if (dy > 0) return 'S';
    return 'N';
  };

  const pushProp = (
    id: string,
    kind: PrisonYardPropKind,
    canonC: number,
    canonR: number,
    facing: 'N' | 'S' | 'E' | 'W'
  ) => {
    const p = transformCoord(canonC, canonR);
    yardProps.push({
      id,
      kind,
      col: p.col,
      row: p.row,
      facing: transformFacing(facing),
      seed: Math.floor(rng() * 10000),
    });
  };

  // 4 tall twin-head yard floodlight masts around the central yard corners
  pushProp('mast_nw', 'floodlight_mast', 6, 7, 'S');
  pushProp('mast_ne', 'floodlight_mast', 11, 7, 'S');
  pushProp('mast_sw', 'floodlight_mast', 6, 10, 'N');
  pushProp('mast_se', 'floodlight_mast', 11, 10, 'N');

  if (yardVariant === 'square_court') {
    pushProp('hoop_n', 'hoop', 7, 7, 'S');
    pushProp('hoop_s', 'hoop', 7, 10, 'N');
    pushProp('iron_1', 'iron_rack', 10, 8, 'W');
    pushProp('iron_2', 'iron_rack', 10, 9, 'W');
    pushProp('bench_1', 'bench', 9, 7, 'S');
    pushProp('bench_2', 'bench', 9, 10, 'N');
  } else if (yardVariant === 'split_iron') {
    pushProp('hoop_w', 'hoop', 6, 8, 'E');
    pushProp('hoop_e', 'hoop', 11, 9, 'W');
    pushProp('iron_1', 'iron_rack', 8, 7, 'S');
    pushProp('iron_2', 'iron_rack', 9, 8, 'S');
    pushProp('iron_3', 'iron_rack', 8, 9, 'N');
    pushProp('bench_1', 'bench', 7, 10, 'N');
    pushProp('bench_2', 'bench', 10, 7, 'S');
  } else {
    pushProp('hoop_w', 'hoop', 7, 8, 'E');
    pushProp('hoop_e', 'hoop', 10, 8, 'W');
    pushProp('iron_1', 'iron_rack', 6, 10, 'E');
    pushProp('iron_2', 'iron_rack', 11, 7, 'W');
    pushProp('bench_1', 'bench', 8, 7, 'S');
    pushProp('bench_2', 'bench', 9, 10, 'N');
  }

  // Outer bench pairs near Pod B & Mess Hall walkways
  pushProp('bench_pod', 'bench', 4, 6, 'S');
  pushProp('bench_mess', 'bench', 4, 11, 'N');

  // Build deterministic purposeful NPC activity spots tied to props, court, benches, pods & narrow alleys
  const activitySpots: PrisonActivitySpot[] = [];
  const pushSpot = (
    id: string,
    kind: PrisonActivitySpotKind,
    canonC: number,
    canonR: number,
    facing: 'N' | 'S' | 'E' | 'W',
    pairGroup?: string
  ) => {
    const p = transformCoord(canonC, canonR);
    activitySpots.push({
      id,
      kind,
      col: p.col,
      row: p.row,
      facing: transformFacing(facing),
      pairGroup,
    });
  };

  // Match props with exact lifter / shooter / bench sitter coordinates
  for (const prop of yardProps) {
    const df: Record<'N' | 'S' | 'E' | 'W', [number, number]> = {
      N: [0, -0.32],
      S: [0, 0.32],
      E: [0.32, 0],
      W: [-0.32, 0],
    };
    const [ox, oy] = df[prop.facing];
    if (prop.kind === 'iron_rack') {
      activitySpots.push({
        id: `lift_${prop.id}`,
        kind: 'lift_iron',
        col: prop.col + ox * 0.55,
        row: prop.row + oy * 0.55,
        facing: prop.facing,
      });
    } else if (prop.kind === 'bench') {
      activitySpots.push({
        id: `sit_${prop.id}`,
        kind: 'bench_sit',
        col: prop.col + ox * 0.15,
        row: prop.row + oy * 0.15,
        facing: prop.facing,
      });
    } else if (prop.kind === 'hoop') {
      activitySpots.push({
        id: `shoot_${prop.id}`,
        kind: 'hoop_play',
        col: prop.col + ox * 2.2,
        row: prop.row + oy * 2.2,
        facing: prop.facing,
        pairGroup: prop.id,
      });
    }
  }

  // Extra court pickup players inside the central yard
  pushSpot('court_1', 'hoop_play', 8.0, 8.2, 'S', 'pickup_a');
  pushSpot('court_2', 'hoop_play', 8.6, 8.8, 'N', 'pickup_a');
  pushSpot('court_3', 'hoop_play', 7.4, 9.0, 'E', 'pickup_b');

  // Narrow alley hangouts & hushed deals tucked between prison buildings!
  pushSpot('alley_nb_1', 'alley_deal', 7.0, 3.8, 'E', 'deal_nb');
  pushSpot('alley_nb_2', 'alley_deal', 7.0, 4.4, 'W', 'deal_nb');
  pushSpot('alley_ne_1', 'alley_deal', 10.0, 3.9, 'E', 'deal_ne');
  pushSpot('alley_ne_2', 'alley_deal', 10.0, 4.5, 'W', 'deal_ne');
  pushSpot('alley_sw_1', 'alley_deal', 7.0, 13.0, 'E', 'deal_sw');
  pushSpot('alley_sw_2', 'alley_deal', 7.0, 13.6, 'W', 'deal_sw');
  pushSpot('alley_se_1', 'alley_deal', 11.0, 13.1, 'E', 'deal_se');
  pushSpot('alley_se_2', 'alley_deal', 11.0, 13.7, 'W', 'deal_se');
  pushSpot('alley_back_e', 'alley_deal', 15.0, 8.6, 'W');
  pushSpot('alley_back_w', 'alley_deal', 2.0, 8.4, 'E');

  // Pod-front loiterers outside cell blocks & commissary
  pushSpot('loiter_pod_b', 'pod_loiter', 5.2, 6.0, 'S');
  pushSpot('loiter_east', 'pod_loiter', 12.2, 6.0, 'S');
  pushSpot('loiter_iron', 'pod_loiter', 12.2, 8.8, 'W');
  pushSpot('loiter_mess', 'pod_loiter', 5.4, 11.1, 'N');

  // CO checkpoints for pausing to inspect doors & sweep narrow building alleys
  const coCheckpoints: PrisonCoCheckpoint[] = [];
  const pushCoStop = (
    canonC: number,
    canonR: number,
    kind: 'door_check' | 'alley_sweep',
    facing: 'N' | 'S' | 'E' | 'W'
  ) => {
    const p = transformCoord(canonC, canonR);
    coCheckpoints.push({ col: p.col, row: p.row, kind, facing: transformFacing(facing) });
  };
  pushCoStop(7, 5, 'alley_sweep', 'N');
  pushCoStop(10, 5, 'alley_sweep', 'N');
  pushCoStop(7, 12, 'alley_sweep', 'S');
  pushCoStop(11, 12, 'alley_sweep', 'S');
  pushCoStop(15, 9, 'alley_sweep', 'W');
  pushCoStop(2, 9, 'alley_sweep', 'E');
  pushCoStop(5, 6, 'door_check', 'N');
  pushCoStop(12, 6, 'door_check', 'N');
  pushCoStop(12, 9, 'door_check', 'E');
  pushCoStop(9, 12, 'door_check', 'S');

  return {
    seed,
    facilityName,
    materialVariant,
    yardVariant,
    gridSize: N,
    tiles,
    zones,
    zoneList: zoneIds.map((id) => zones[id]),
    towers,
    yardProps,
    activitySpots,
    coCheckpoints,
    coRoutes,
    inmateRoutes,
    podFrontSpots,
    cruiserWaypoints,
  };
}

/** Fast BFS shortest path along walkable tiles inside the 18x18 prison campus */
export function findPrisonPath(
  map: PrisonCampusMap,
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number
): PrisonPathPoint[] {
  const N = map.gridSize;
  const sc = Math.max(0, Math.min(N - 1, Math.round(fromCol)));
  const sr = Math.max(0, Math.min(N - 1, Math.round(fromRow)));
  const tc = Math.max(0, Math.min(N - 1, Math.round(toCol)));
  const tr = Math.max(0, Math.min(N - 1, Math.round(toRow)));
  if (sc === tc && sr === tr) return [];

  const start = sr * N + sc;
  const goal = tr * N + tc;
  const prev = new Int32Array(N * N);
  prev.fill(-1);
  const visited = new Uint8Array(N * N);
  visited[start] = 1;
  const q: number[] = [start];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let found = false;
  for (let head = 0; head < q.length; head++) {
    const cur = q[head];
    if (cur === goal) {
      found = true;
      break;
    }
    const cc = cur % N;
    const cr = (cur - cc) / N;
    for (let i = 0; i < 4; i++) {
      const nc = cc + dirs[i][0];
      const nr = cr + dirs[i][1];
      if (nc < 2 || nr < 2 || nc > N - 3 || nr > N - 3) continue;
      const ni = nr * N + nc;
      if (visited[ni]) continue;
      const t = map.tiles[ni];
      if (!t.walkable && ni !== goal) continue;
      visited[ni] = 1;
      prev[ni] = cur;
      q.push(ni);
    }
  }

  if (!found) {
    return [{ col: tc, row: tr }];
  }

  const path: PrisonPathPoint[] = [];
  let cur = goal;
  while (cur !== -1 && cur !== start) {
    const cc = cur % N;
    const cr = (cur - cc) / N;
    path.push({ col: cc, row: cr });
    cur = prev[cur];
  }
  path.reverse();
  return path;
}
