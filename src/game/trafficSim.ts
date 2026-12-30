/**
 * Lightweight directed road-graph traffic simulation for isometric city maps.
 * Supports:
 * - Right-hand lanes across arterial, local street, and bridge tiles
 * - Smooth intersection turning with arterial-straight preference
 * - Leader-following car spacing & braking queues across tile boundaries
 * - Full-length train clearance stops at rail grade crossings
 * - Deterministic timed green/amber/red signals with corridor green-wave offsets
 * - Time-of-day rush-hour waves & crisis traffic reductions
 * - Low-detail sidewalk pedestrian strolls on busy avenues
 */

import {
  getBakedVehicleSprite,
  VEHICLE_PALETTES,
  type TrafficDir,
  type VehicleArchetype,
} from './pixelVehicleSprites';
import type { AmbientTrafficSetting, CityCrisisKind, Tile } from './types';
import { clamp } from './utils';

export type TrafficSignalState = 'green' | 'amber' | 'red' | 'dark';

export interface TrafficNode {
  id: number;
  col: number;
  row: number;
  isArterial: boolean;
  isBridge: boolean;
  isSignal: boolean;
  isRailCrossing: boolean;
  crossingSPos?: number;
  isPortal: boolean;
  signalOffsetMs: number;
  outEdges: number[];
  inEdges: number[];
}

export interface TrafficEdge {
  id: number;
  from: number;
  to: number;
  dir: TrafficDir;
  axis: 'EW' | 'NS';
  isArterial: boolean;
  isBridge: boolean;
  laneOffCol: number;
  laneOffRow: number;
}

export interface SidewalkSegment {
  id: number;
  c0: number;
  r0: number;
  c1: number;
  r1: number;
  isBusy: boolean;
}

export interface TrafficGraph {
  nodes: TrafficNode[];
  edges: TrafficEdge[];
  sidewalks: SidewalkSegment[];
  signalNodes: TrafficNode[];
  crossingNodes: TrafficNode[];
  arterialEdgeIds: number[];
  drivableCount: number;
}

export interface TrafficVehicle {
  id: number;
  archetype: VehicleArchetype;
  colorIdx: number;
  edgeId: number;
  nextEdgeId: number;
  progress: number; // 0..1 from node[from] center to node[to] center
  speed: number; // tiles per second
  cruiseSpeed: number;
  braking: boolean;
  waitSec: number;
  lengthTiles: number;
}

export interface TrafficPedestrian {
  id: number;
  segId: number;
  progress: number;
  dir: 1 | -1;
  speed: number; // tiles per second
  coatColor: string;
  skinTone: string;
  bobPhase: number;
}

export interface TrafficSimState {
  vehicles: TrafficVehicle[];
  pedestrians: TrafficPedestrian[];
  nextId: number;
  seededKey: string;
  lastSpawnCheck: number;
  /** Scratch bucket map reused each tick to minimize GC churn */
  edgeBuckets: Map<number, TrafficVehicle[]>;
}

export interface TrainBlockWindow {
  active: boolean;
  minS: number;
  maxS: number;
}

const LANE_OFFSET = 0.16;
const SIGNAL_CYCLE_MS = 14000;

const DIR_DELTAS: Record<TrafficDir, { dc: number; dr: number; axis: 'EW' | 'NS'; opp: TrafficDir; laneCol: number; laneRow: number }> = {
  E: { dc: 1, dr: 0, axis: 'EW', opp: 'W', laneCol: 0, laneRow: LANE_OFFSET },
  W: { dc: -1, dr: 0, axis: 'EW', opp: 'E', laneCol: 0, laneRow: -LANE_OFFSET },
  S: { dc: 0, dr: 1, axis: 'NS', opp: 'N', laneCol: -LANE_OFFSET, laneRow: 0 },
  N: { dc: 0, dr: -1, axis: 'NS', opp: 'S', laneCol: LANE_OFFSET, laneRow: 0 },
};

const DIR_ORDER: TrafficDir[] = ['E', 'W', 'S', 'N'];

const ARCHETYPE_LENGTH: Record<VehicleArchetype, number> = {
  compact: 0.25,
  sedan: 0.29,
  taxi: 0.29,
  cruiser: 0.30,
  suv: 0.31,
  van: 0.33,
  truck: 0.42,
  bus: 0.48,
};

const PED_COATS = ['#3c4352', '#5b4c45', '#42574c', '#6e4b4b', '#877f70', '#2d313b', '#4d5d70', '#96876a'];
const PED_SKINS = ['#d8b190', '#b88662', '#8a5d3e', '#5d3e2b', '#c99c79'];

function hashInt(n: number): number {
  let x = (n ^ 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function tileIdx(col: number, row: number, gridSize: number): number {
  return row * gridSize + col;
}

function isDrivable(t: Tile | undefined): t is Tile {
  return Boolean(
    t && (t.roadType === 'arterial' || t.roadType === 'street' || t.roadType === 'bridge')
  );
}

export function buildTrafficGraph(
  tiles: Tile[],
  gridSize: number,
  railWaypoints: Array<{ col: number; row: number }> = []
): TrafficGraph {
  const nodes: TrafficNode[] = [];
  const nodeByTile = new Map<number, TrafficNode>();
  const tileByCoord = new Map<number, Tile>();

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const idx = tileIdx(t.col, t.row, gridSize);
    tileByCoord.set(idx, t);
    if (!isDrivable(t)) continue;

    let crossingSPos: number | undefined;
    if (t.railCrossing && railWaypoints.length > 0) {
      let bestDist = Infinity;
      let bestIdx = 0;
      for (let w = 0; w < railWaypoints.length; w++) {
        const wp = railWaypoints[w];
        const dc = wp.col - t.col;
        const dr = wp.row - t.row;
        const d = dc * dc + dr * dr;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = w;
        }
      }
      crossingSPos = bestIdx + 0.5;
    }

    const node: TrafficNode = {
      id: nodes.length,
      col: t.col,
      row: t.row,
      isArterial: t.roadType === 'arterial',
      isBridge: t.roadType === 'bridge',
      isSignal: false,
      isRailCrossing: Boolean(t.railCrossing),
      crossingSPos,
      isPortal: t.col === 0 || t.row === 0 || t.col === gridSize - 1 || t.row === gridSize - 1,
      signalOffsetMs: ((t.col * 7 + t.row * 13) & 15) * 900,
      outEdges: [],
      inEdges: [],
    };
    nodes.push(node);
    nodeByTile.set(idx, node);
  }

  const edges: TrafficEdge[] = [];
  const arterialEdgeIds: number[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const u = nodes[i];
    for (const dir of DIR_ORDER) {
      const d = DIR_DELTAS[dir];
      const nc = u.col + d.dc;
      const nr = u.row + d.dr;
      if (nc < 0 || nr < 0 || nc >= gridSize || nr >= gridSize) continue;
      const v = nodeByTile.get(tileIdx(nc, nr, gridSize));
      if (!v) continue;
      const isArt = u.isArterial && v.isArterial;
      const edge: TrafficEdge = {
        id: edges.length,
        from: u.id,
        to: v.id,
        dir,
        axis: d.axis,
        isArterial: isArt,
        isBridge: u.isBridge || v.isBridge,
        laneOffCol: d.laneCol,
        laneOffRow: d.laneRow,
      };
      edges.push(edge);
      u.outEdges.push(edge.id);
      v.inEdges.push(edge.id);
      if (isArt) arterialEdgeIds.push(edge.id);
    }
  }

  // Classify timed arterial intersections (avoid adjacent lights cluttering double-wide roads)
  const signalNodes: TrafficNode[] = [];
  const crossingNodes: TrafficNode[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.isRailCrossing) crossingNodes.push(n);
    if (!n.isArterial || n.isRailCrossing || n.isBridge || n.isPortal) continue;
    let hasEW = false;
    let hasNS = false;
    let artCount = 0;
    for (const eid of n.outEdges) {
      const e = edges[eid];
      if (e.axis === 'EW') hasEW = true;
      else hasNS = true;
      if (e.isArterial) artCount++;
    }
    if (hasEW && hasNS && n.outEdges.length >= 3 && artCount >= 2) {
      let tooClose = false;
      for (let s = 0; s < signalNodes.length; s++) {
        const sn = signalNodes[s];
        const dist = Math.abs(sn.col - n.col) + Math.abs(sn.row - n.row);
        if (dist <= 2) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        n.isSignal = true;
        signalNodes.push(n);
      }
    }
  }

  // Build sidewalk stroll segments flanking busy arterial/commercial streets
  const sidewalks: SidewalkSegment[] = [];
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.dir !== 'E' && e.dir !== 'S') continue; // one segment per undirected tile pair
    if (e.isBridge) continue;
    const u = nodes[e.from];
    const v = nodes[e.to];
    if (u.isRailCrossing || v.isRailCrossing) continue;
    const adjA = tileByCoord.get(tileIdx(u.col + (e.axis === 'EW' ? 0 : 1), u.row + (e.axis === 'EW' ? 1 : 0), gridSize));
    const adjB = tileByCoord.get(tileIdx(u.col + (e.axis === 'EW' ? 0 : -1), u.row + (e.axis === 'EW' ? -1 : 0), gridSize));
    const busyZone = (t?: Tile) =>
      Boolean(
        t &&
          (t.zoneType === 'downtown' ||
            t.zoneType === 'hood' ||
            t.zoneType === 'projects' ||
            t.zoneType === 'waterfront')
      );
    const commercialNear = busyZone(adjA) || busyZone(adjB);
    if (!e.isArterial && !commercialNear) continue;

    const offC = e.axis === 'EW' ? 0 : 0.42;
    const offR = e.axis === 'EW' ? 0.42 : 0;
    sidewalks.push({
      id: sidewalks.length,
      c0: u.col + offC,
      r0: u.row + offR,
      c1: v.col + offC,
      r1: v.row + offR,
      isBusy: e.isArterial && Boolean(commercialNear),
    });
    if (commercialNear && e.isArterial) {
      sidewalks.push({
        id: sidewalks.length,
        c0: u.col - offC,
        r0: u.row - offR,
        c1: v.col - offC,
        r1: v.row - offR,
        isBusy: true,
      });
    }
  }

  return {
    nodes,
    edges,
    sidewalks,
    signalNodes,
    crossingNodes,
    arterialEdgeIds,
    drivableCount: nodes.length,
  };
}

export function createTrafficSimState(): TrafficSimState {
  return {
    vehicles: [],
    pedestrians: [],
    nextId: 1,
    seededKey: '',
    lastSpawnCheck: 0,
    edgeBuckets: new Map(),
  };
}

export function getTrafficTargets(
  setting: AmbientTrafficSetting,
  roadCount: number,
  sidewalkCount: number,
  timeOfDay: 'day' | 'dusk' | 'night',
  crisisKind?: CityCrisisKind | null
): { cars: number; peds: number } {
  if (setting === 'off' || roadCount === 0) return { cars: 0, peds: 0 };

  let baseCars = 0;
  let basePeds = 0;
  if (setting === 'light') {
    baseCars = clamp(Math.round(roadCount * 0.12), 8, 18);
    basePeds = clamp(Math.round(sidewalkCount * 0.06), 0, 6);
  } else if (setting === 'normal') {
    baseCars = clamp(Math.round(roadCount * 0.24), 18, 38);
    basePeds = clamp(Math.round(sidewalkCount * 0.16), 8, 22);
  } else {
    // busy
    baseCars = clamp(Math.round(roadCount * 0.42), 34, 72);
    basePeds = clamp(Math.round(sidewalkCount * 0.30), 18, 42);
  }

  // Time-of-day rush hour wave
  const todCarMult = timeOfDay === 'dusk' ? 1.18 : timeOfDay === 'night' ? 0.66 : 1.0;
  const todPedMult = timeOfDay === 'dusk' ? 1.15 : timeOfDay === 'night' ? 0.45 : 1.0;

  // Existing crisis quiet-down behavior
  let crisisCarMult = 1.0;
  let crisisPedMult = 1.0;
  if (crisisKind === 'crackdown' || crisisKind === 'armageddon') {
    crisisCarMult = 0.52;
    crisisPedMult = 0.22;
  } else if (crisisKind === 'blackout') {
    crisisCarMult = 0.84;
    crisisPedMult = 0.52;
  }

  return {
    cars: Math.max(setting === 'light' ? 4 : 6, Math.round(baseCars * todCarMult * crisisCarMult)),
    peds: Math.round(basePeds * todPedMult * crisisPedMult),
  };
}

export function getSignalForAxis(
  node: TrafficNode,
  axis: 'EW' | 'NS',
  nowMs: number,
  isGridOut: boolean
): TrafficSignalState {
  if (isGridOut) return 'dark';
  const t = (nowMs + node.signalOffsetMs) % SIGNAL_CYCLE_MS;
  if (axis === 'EW') {
    if (t < 5200) return 'green';
    if (t < 6500) return 'amber';
    return 'red';
  }
  if (t >= 7200 && t < 12200) return 'green';
  if (t >= 12200 && t < 13500) return 'amber';
  return 'red';
}

function pickArchetype(
  seed: number,
  onArterial: boolean,
  policeSweepActive: boolean,
  setting: AmbientTrafficSetting
): VehicleArchetype {
  const r = (hashInt(seed) % 1000) / 1000;
  const cruiserChance = policeSweepActive ? 0.08 : 0.025;
  if (r < cruiserChance) return 'cruiser';
  if (onArterial) {
    if (setting === 'busy' && r < cruiserChance + 0.09) return 'bus';
    if (r < cruiserChance + 0.05) return 'bus';
    if (r < cruiserChance + 0.14) return 'truck';
    if (r < cruiserChance + 0.24) return 'taxi';
    if (r < cruiserChance + 0.36) return 'van';
  }
  const rest = (hashInt(seed + 77) % 100) / 100;
  if (rest < 0.24) return 'compact';
  if (rest < 0.56) return 'sedan';
  if (rest < 0.78) return 'suv';
  if (rest < 0.90) return 'van';
  return 'taxi';
}

function pickNextEdge(graph: TrafficGraph, edgeId: number, rngSeed: number): number {
  const edge = graph.edges[edgeId];
  const node = graph.nodes[edge.to];
  if (!node || node.outEdges.length === 0) return edgeId;
  const opp = DIR_DELTAS[edge.dir].opp;

  const nonUTurn: number[] = [];
  let straightId = -1;
  for (const outId of node.outEdges) {
    const oe = graph.edges[outId];
    if (oe.dir === opp) continue;
    nonUTurn.push(outId);
    if (oe.dir === edge.dir) straightId = outId;
  }

  if (nonUTurn.length === 0) {
    // Dead end or border turnaround
    return node.outEdges[0];
  }
  if (nonUTurn.length === 1) return nonUTurn[0];

  const r = (hashInt(rngSeed) % 100) / 100;
  const straightBias = edge.isArterial ? 0.68 : 0.52;
  if (straightId !== -1 && r < straightBias) return straightId;

  const turns = nonUTurn.filter((id) => id !== straightId);
  if (turns.length === 0) return straightId !== -1 ? straightId : nonUTurn[0];
  return turns[hashInt(rngSeed + 19) % turns.length];
}

function cruiseSpeedFor(archetype: VehicleArchetype, isArterial: boolean, seed: number): number {
  const base = isArterial ? 1.85 : 1.32;
  const mult =
    archetype === 'bus'
      ? 0.78
      : archetype === 'truck'
        ? 0.80
        : archetype === 'van'
          ? 0.92
          : archetype === 'cruiser'
            ? 1.08
            : 1.0;
  const jitter = 0.88 + ((hashInt(seed + 41) % 24) / 100);
  return base * mult * jitter;
}

function spawnVehicle(
  sim: TrafficSimState,
  graph: TrafficGraph,
  policeSweepActive: boolean,
  setting: AmbientTrafficSetting,
  seed: number,
  edgePool?: number[]
): TrafficVehicle | null {
  const pool = edgePool && edgePool.length > 0 ? edgePool : graph.edges.map((e) => e.id);
  if (pool.length === 0) return null;

  for (let attempt = 0; attempt < 8; attempt++) {
    const eid = pool[hashInt(seed + attempt * 31) % pool.length];
    const e = graph.edges[eid];
    if (!e) continue;
    const progress = ((hashInt(seed + attempt * 17) % 70) + 10) / 100;

    // Avoid spawning right on top of another vehicle on the same edge
    const existing = sim.edgeBuckets.get(eid);
    let clear = true;
    if (existing) {
      for (let i = 0; i < existing.length; i++) {
        if (Math.abs(existing[i].progress - progress) < 0.45) {
          clear = false;
          break;
        }
      }
    }
    if (!clear) continue;

    const archetype = pickArchetype(seed + attempt * 13, e.isArterial, policeSweepActive, setting);
    const paletteLen = VEHICLE_PALETTES[archetype].length;
    const v: TrafficVehicle = {
      id: sim.nextId++,
      archetype,
      colorIdx: hashInt(seed + attempt * 53) % paletteLen,
      edgeId: eid,
      nextEdgeId: pickNextEdge(graph, eid, seed + sim.nextId * 7),
      progress,
      speed: 0.65,
      cruiseSpeed: cruiseSpeedFor(archetype, e.isArterial, seed + sim.nextId),
      braking: false,
      waitSec: 0,
      lengthTiles: ARCHETYPE_LENGTH[archetype],
    };
    sim.vehicles.push(v);
    if (!existing) sim.edgeBuckets.set(eid, [v]);
    else existing.push(v);
    return v;
  }
  return null;
}

function spawnPedestrian(
  sim: TrafficSimState,
  graph: TrafficGraph,
  seed: number
): TrafficPedestrian | null {
  if (graph.sidewalks.length === 0) return null;
  const seg = graph.sidewalks[hashInt(seed) % graph.sidewalks.length];
  const p: TrafficPedestrian = {
    id: sim.nextId++,
    segId: seg.id,
    progress: (hashInt(seed + 11) % 90 + 5) / 100,
    dir: hashInt(seed + 23) % 2 === 0 ? 1 : -1,
    speed: 0.24 + ((hashInt(seed + 37) % 14) / 100),
    coatColor: PED_COATS[hashInt(seed + 59) % PED_COATS.length],
    skinTone: PED_SKINS[hashInt(seed + 71) % PED_SKINS.length],
    bobPhase: (hashInt(seed + 83) % 628) / 100,
  };
  sim.pedestrians.push(p);
  return p;
}

function rebuildBuckets(sim: TrafficSimState): void {
  sim.edgeBuckets.forEach((arr) => {
    arr.length = 0;
  });
  for (let i = 0; i < sim.vehicles.length; i++) {
    const v = sim.vehicles[i];
    let arr = sim.edgeBuckets.get(v.edgeId);
    if (!arr) {
      arr = [];
      sim.edgeBuckets.set(v.edgeId, arr);
    }
    arr.push(v);
  }
}

export function stepTrafficSim(
  sim: TrafficSimState,
  graph: TrafficGraph,
  opts: {
    dtMs: number;
    nowMs: number;
    setting: AmbientTrafficSetting;
    timeOfDay: 'day' | 'dusk' | 'night';
    crisisKind?: CityCrisisKind | null;
    isGridOut: boolean;
    policeSweepActive: boolean;
    prefersReducedMotion: boolean;
    trainBlock: TrainBlockWindow;
    citySeed: number;
  }
): void {
  const {
    dtMs,
    nowMs,
    setting,
    timeOfDay,
    crisisKind,
    isGridOut,
    policeSweepActive,
    prefersReducedMotion,
    trainBlock,
    citySeed,
  } = opts;

  const targets = getTrafficTargets(
    setting,
    graph.drivableCount,
    graph.sidewalks.length,
    timeOfDay,
    crisisKind
  );

  // Reset sim cleanly when road graph changes or traffic turns Off
  const graphKey = `${citySeed}:${graph.nodes.length}:${graph.edges.length}:${graph.sidewalks.length}`;
  if (sim.seededKey !== graphKey) {
    sim.seededKey = graphKey;
    sim.vehicles = [];
    sim.pedestrians = [];
    sim.edgeBuckets.clear();
    if (targets.cars > 0 && graph.edges.length > 0) {
      const preferArt = setting === 'busy' || setting === 'normal' ? graph.arterialEdgeIds : undefined;
      for (let i = 0; i < targets.cars; i++) {
        const useArt = preferArt && preferArt.length > 0 && i % 3 !== 0;
        spawnVehicle(sim, graph, policeSweepActive, setting, citySeed + i * 97 + 1, useArt ? preferArt : undefined);
      }
      for (let i = 0; i < targets.peds; i++) {
        spawnPedestrian(sim, graph, citySeed + i * 131 + 7);
      }
    }
    return;
  }

  if (targets.cars === 0) {
    if (sim.vehicles.length > 0) sim.vehicles = [];
    if (sim.pedestrians.length > 0) sim.pedestrians = [];
    return;
  }

  // Reconcile vehicle & pedestrian counts smoothly when setting / time / crisis changes
  if (sim.vehicles.length > targets.cars) {
    sim.vehicles.length = targets.cars;
  } else if (sim.vehicles.length < targets.cars && nowMs - sim.lastSpawnCheck > 120) {
    sim.lastSpawnCheck = nowMs;
    rebuildBuckets(sim);
    const addCount = Math.min(4, targets.cars - sim.vehicles.length);
    for (let k = 0; k < addCount; k++) {
      const useArt = graph.arterialEdgeIds.length > 0 && (sim.nextId + k) % 3 !== 0;
      spawnVehicle(
        sim,
        graph,
        policeSweepActive,
        setting,
        Math.floor(nowMs) + sim.nextId * 41 + k * 19,
        useArt ? graph.arterialEdgeIds : undefined
      );
    }
  }

  if (sim.pedestrians.length > targets.peds) {
    sim.pedestrians.length = targets.peds;
  } else if (sim.pedestrians.length < targets.peds) {
    const addP = Math.min(3, targets.peds - sim.pedestrians.length);
    for (let k = 0; k < addP; k++) {
      spawnPedestrian(sim, graph, Math.floor(nowMs) + sim.nextId * 29 + k * 13);
    }
  }

  if (prefersReducedMotion) return;

  const dtSec = Math.min(0.085, Math.max(0, dtMs / 1000));
  rebuildBuckets(sim);

  // Update vehicles
  for (let i = 0; i < sim.vehicles.length; i++) {
    const v = sim.vehicles[i];
    const edge = graph.edges[v.edgeId];
    if (!edge) continue;
    const toNode = graph.nodes[edge.to];
    if (!toNode) continue;
    const nextEdge = graph.edges[v.nextEdgeId] ?? edge;

    let targetSpeed = v.cruiseSpeed;
    let mustStop = false;

    // 1. Slow down gently before corner turns
    if (nextEdge.dir !== edge.dir && v.progress > 0.42) {
      targetSpeed = Math.min(targetSpeed, v.cruiseSpeed * 0.66);
    }

    // 2. Rail grade crossing stop — holds traffic while ANY part of the train spans the crossing
    if (toNode.isRailCrossing && toNode.crossingSPos !== undefined && trainBlock.active) {
      const blocked =
        toNode.crossingSPos >= trainBlock.minS - 2.1 &&
        toNode.crossingSPos <= trainBlock.maxS + 2.1;
      if (blocked && v.progress < 0.44) {
        const distToBar = 0.34 - v.progress;
        if (distToBar <= 0.04) {
          targetSpeed = 0;
          mustStop = true;
        } else {
          targetSpeed = Math.min(targetSpeed, distToBar * 3.8);
        }
      }
    }

    // 3. Timed arterial traffic signal (or cautious slow-yield during blackout)
    if (toNode.isSignal && v.progress < 0.48) {
      const sig = getSignalForAxis(toNode, edge.axis, nowMs, isGridOut);
      if (sig === 'red' || (sig === 'amber' && v.progress < 0.25)) {
        const distToLine = 0.36 - v.progress;
        if (distToLine <= 0.04) {
          targetSpeed = 0;
          mustStop = true;
        } else {
          targetSpeed = Math.min(targetSpeed, distToLine * 4.0);
        }
      } else if (sig === 'dark') {
        targetSpeed = Math.min(targetSpeed, v.cruiseSpeed * 0.45);
      }
    }

    // 4. Leader spacing & braking queues (same edge + next edge lookahead)
    const sameBucket = sim.edgeBuckets.get(v.edgeId);
    let minGap = Infinity;
    let leaderStopped = false;
    if (sameBucket) {
      for (let j = 0; j < sameBucket.length; j++) {
        const other = sameBucket[j];
        if (other.id === v.id || other.progress <= v.progress) continue;
        const centerDist = other.progress - v.progress;
        const clearance = centerDist - (v.lengthTiles * 0.5 + other.lengthTiles * 0.5);
        if (clearance < minGap) {
          minGap = clearance;
          leaderStopped = other.speed < 0.12;
        }
      }
    }
    if (v.progress > 0.15 && nextEdge.id !== edge.id) {
      const nextBucket = sim.edgeBuckets.get(nextEdge.id);
      if (nextBucket) {
        for (let j = 0; j < nextBucket.length; j++) {
          const other = nextBucket[j];
          const centerDist = (1 - v.progress) + other.progress;
          if (centerDist > 1.05) continue;
          const clearance = centerDist - (v.lengthTiles * 0.5 + other.lengthTiles * 0.5);
          if (clearance < minGap) {
            minGap = clearance;
            leaderStopped = other.speed < 0.12;
          }
        }
      }
    }

    const safeStopGap = 0.16;
    if (minGap <= safeStopGap) {
      targetSpeed = 0;
      mustStop = true;
    } else if (minGap < safeStopGap + 0.42) {
      const factor = (minGap - safeStopGap) / 0.42;
      targetSpeed = Math.min(targetSpeed, v.cruiseSpeed * factor * (leaderStopped ? 0.8 : 1.0));
    }

    // Smooth acceleration / braking kinematics
    const prevSpeed = v.speed;
    if (targetSpeed < v.speed) {
      const decel = mustStop ? 4.8 : 3.2;
      v.speed = Math.max(targetSpeed, v.speed - decel * dtSec);
      v.braking = v.speed < 0.18 || prevSpeed - v.speed > 0.015;
    } else {
      const accel = 1.95;
      v.speed = Math.min(targetSpeed, v.speed + accel * dtSec);
      v.braking = v.speed < 0.08;
    }

    // Anti-deadlock safeguard (ignores legitimate train crossing waits)
    if (v.speed < 0.05) {
      const blockedByTrain =
        toNode.isRailCrossing &&
        toNode.crossingSPos !== undefined &&
        trainBlock.active &&
        toNode.crossingSPos >= trainBlock.minS - 2.1 &&
        toNode.crossingSPos <= trainBlock.maxS + 2.1;
      if (!blockedByTrain) {
        v.waitSec += dtSec;
        if (v.waitSec > 18 && graph.edges.length > 0) {
          v.waitSec = 0;
          const pool = graph.arterialEdgeIds.length > 0 ? graph.arterialEdgeIds : graph.edges.map((e) => e.id);
          const nextStart = pool[hashInt(Math.floor(nowMs) + v.id * 97) % pool.length];
          v.edgeId = nextStart;
          v.nextEdgeId = pickNextEdge(graph, nextStart, Math.floor(nowMs) + v.id * 31);
          v.progress = 0.1;
          v.speed = 0.4;
          continue;
        }
      }
    } else {
      v.waitSec = 0;
    }

    v.progress += v.speed * dtSec;
    if (v.progress >= 1.0) {
      v.progress -= 1.0;
      const arrived = v.nextEdgeId;
      v.edgeId = arrived;
      v.nextEdgeId = pickNextEdge(graph, arrived, Math.floor(nowMs) + v.id * 23 + sim.nextId * 3);
      const eNew = graph.edges[arrived];
      if (eNew) {
        v.cruiseSpeed = cruiseSpeedFor(v.archetype, eNew.isArterial, v.id * 17 + arrived);
      }
    }
  }

  // Update sidewalk pedestrians
  for (let i = 0; i < sim.pedestrians.length; i++) {
    const p = sim.pedestrians[i];
    const seg = graph.sidewalks[p.segId];
    if (!seg) continue;
    p.progress += p.dir * p.speed * dtSec;
    if (p.progress >= 1) {
      p.progress = 1;
      p.dir = -1;
    } else if (p.progress <= 0) {
      p.progress = 0;
      p.dir = 1;
    }
    p.bobPhase += dtSec * 8.5;
  }
}

export function drawTrafficSignals(
  ctx: CanvasRenderingContext2D,
  graph: TrafficGraph,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  viewW: number,
  viewH: number,
  nowMs: number,
  isGridOut: boolean
): void {
  if (zoom < 0.46 || graph.signalNodes.length === 0) return;
  const px = Math.max(1, Math.round(1.6 * zoom));
  const poleH = Math.max(4, Math.round(6 * zoom));

  for (let i = 0; i < graph.signalNodes.length; i++) {
    const n = graph.signalNodes[i];
    const sx = (n.col - n.row) * halfW + camX;
    const sy = (n.col + n.row) * halfH + camY + halfH;
    if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;

    const ewSig = getSignalForAxis(n, 'EW', nowMs, isGridOut);
    const nsSig = getSignalForAxis(n, 'NS', nowMs, isGridOut);
    const colFor = (s: TrafficSignalState) =>
      s === 'green' ? '#49e083' : s === 'amber' ? '#f2b84b' : s === 'red' ? '#e84d48' : '#2a2e38';

    // Two opposing compact corner signal poles (keeps arterial intersections uncluttered)
    const p1x = Math.round(sx - halfW * 0.42);
    const p1y = Math.round(sy - halfH * 0.25);
    const p2x = Math.round(sx + halfW * 0.42);
    const p2y = Math.round(sy + halfH * 0.25);

    ctx.fillStyle = '#1b1d24';
    ctx.fillRect(p1x, p1y - poleH, px, poleH);
    ctx.fillRect(p2x, p2y - poleH, px, poleH);

    // Light lamps
    ctx.fillStyle = '#09090b';
    ctx.fillRect(p1x - 1, p1y - poleH - px - 1, px + 2, px + 2);
    ctx.fillRect(p2x - 1, p2y - poleH - px - 1, px + 2, px + 2);

    ctx.fillStyle = colFor(ewSig);
    ctx.fillRect(p1x, p1y - poleH - px, px, px);
    ctx.fillStyle = colFor(nsSig);
    ctx.fillRect(p2x, p2y - poleH - px, px, px);
  }
}

export function drawTrafficVehiclesAndPeds(
  ctx: CanvasRenderingContext2D,
  sim: TrafficSimState,
  graph: TrafficGraph,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  viewW: number,
  viewH: number,
  timeOfDay: 'day' | 'dusk' | 'night',
  isGridOut: boolean,
  nowMs: number,
  policeSweepActive: boolean
): void {
  const isLit = timeOfDay !== 'day' || isGridOut;
  const spriteScale = clamp(zoom * 1.12, 0.5, 2.2);

  // Depth-sorted visible vehicles
  const drawList: Array<{ v: TrafficVehicle; col: number; row: number; dir: TrafficDir; sx: number; sy: number; depth: number }> = [];
  for (let i = 0; i < sim.vehicles.length; i++) {
    const v = sim.vehicles[i];
    const e = graph.edges[v.edgeId];
    if (!e) continue;
    const u = graph.nodes[e.from];
    const to = graph.nodes[e.to];
    if (!u || !to) continue;

    // Smooth corner turn blend near end of edge
    let col = u.col + (to.col - u.col) * v.progress + e.laneOffCol;
    let row = u.row + (to.row - u.row) * v.progress + e.laneOffRow;
    let drawDir: TrafficDir = e.dir;

    const nextE = graph.edges[v.nextEdgeId];
    if (nextE && nextE.dir !== e.dir && v.progress > 0.68) {
      const bt = (v.progress - 0.68) / 0.32;
      const targetC = to.col + nextE.laneOffCol;
      const targetR = to.row + nextE.laneOffRow;
      col = col + (targetC - col) * (bt * bt);
      row = row + (targetR - row) * (bt * bt);
      if (bt > 0.55) drawDir = nextE.dir;
    }

    const sx = (col - row) * halfW + camX;
    const sy = (col + row) * halfH + camY + halfH;
    if (sx < -42 || sx > viewW + 42 || sy < -42 || sy > viewH + 42) continue;

    drawList.push({ v, col, row, dir: drawDir, sx, sy, depth: col + row });
  }

  drawList.sort((a, b) => a.depth - b.depth);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const lightPx = Math.max(1, Math.round(spriteScale * 1.15));

  for (let i = 0; i < drawList.length; i++) {
    const item = drawList[i];
    const spr = getBakedVehicleSprite(item.v.archetype, item.v.colorIdx, item.dir);
    const dw = Math.round(spr.w * spriteScale);
    const dh = Math.round(spr.h * spriteScale);
    const dx = Math.round(item.sx - spr.anchorX * spriteScale);
    const dy = Math.round(item.sy - spr.anchorY * spriteScale);

    ctx.drawImage(spr.canvas, dx, dy, dw, dh);

    // Subtle day headlights; crisp bright headlights at dusk/night/blackout
    ctx.fillStyle = isGridOut
      ? 'rgba(255, 244, 198, 0.92)'
      : timeOfDay === 'night'
        ? 'rgba(255, 242, 194, 0.85)'
        : timeOfDay === 'dusk'
          ? 'rgba(255, 238, 190, 0.62)'
          : 'rgba(255, 250, 232, 0.30)';
    for (let h = 0; h < spr.headlights.length; h++) {
      const hl = spr.headlights[h];
      ctx.fillRect(
        Math.round(dx + hl.x * spriteScale),
        Math.round(dy + hl.y * spriteScale),
        lightPx,
        lightPx
      );
    }

    // Crisp ruby-red brake lights flare when decelerating or queued
    if (item.v.braking) {
      ctx.fillStyle = isLit ? 'rgba(255, 76, 68, 0.95)' : 'rgba(232, 62, 54, 0.85)';
      for (let b = 0; b < spr.brakelights.length; b++) {
        const bl = spr.brakelights[b];
        ctx.fillRect(
          Math.round(dx + bl.x * spriteScale),
          Math.round(dy + bl.y * spriteScale),
          lightPx,
          lightPx
        );
      }
    }

    // Cruiser subtle red/blue roof strobe tick (stronger during active sweeps / night)
    if (item.v.archetype === 'cruiser' && spr.roofLight && (policeSweepActive || isLit)) {
      const flash = Math.floor(nowMs / 180 + item.v.id) % 2;
      ctx.fillStyle = flash === 0 ? '#ff4f4a' : '#4fa8ff';
      ctx.fillRect(
        Math.round(dx + spr.roofLight.x * spriteScale),
        Math.round(dy + spr.roofLight.y * spriteScale),
        Math.max(1, Math.round(spriteScale * 1.3)),
        Math.max(1, Math.round(spriteScale))
      );
    }
  }

  // Tiny crisp pixel sidewalk pedestrians (drawn only when zoomed in enough to read cleanly)
  if (zoom >= 0.50 && sim.pedestrians.length > 0) {
    const pw = Math.max(1, Math.round(1.7 * zoom));
    const ph = Math.max(2, Math.round(3.1 * zoom));
    for (let i = 0; i < sim.pedestrians.length; i++) {
      const p = sim.pedestrians[i];
      const seg = graph.sidewalks[p.segId];
      if (!seg) continue;
      const col = seg.c0 + (seg.c1 - seg.c0) * p.progress;
      const row = seg.r0 + (seg.r1 - seg.r0) * p.progress;
      const sx = Math.round((col - row) * halfW + camX);
      const sy = Math.round((col + row) * halfH + camY + halfH);
      if (sx < -20 || sx > viewW + 20 || sy < -20 || sy > viewH + 20) continue;
      const bob = Math.sin(p.bobPhase) > 0.35 ? -1 : 0;

      const px = Math.round(sx - pw * 0.5);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(px, sy, pw, 1);
      ctx.fillStyle = p.coatColor;
      ctx.fillRect(px, sy - ph + bob, pw, ph);
      ctx.fillStyle = p.skinTone;
      ctx.fillRect(px, sy - ph - pw + bob, pw, pw);
    }
  }

  ctx.restore();
}
