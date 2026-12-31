import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers, LocateFixed, Minus, Plus } from 'lucide-react';
import { getAsset, getGangTurfVisualTokens, getLoadedAssetImage } from '../game/assetRegistry';
import { getTile } from '../game/cityGenerator';
import { GRID_SIZE } from '../game/data';
import { drawPixelSkybox, drawTimeOfDayTint } from '../game/pixelSkybox';
import {
  applyPixelColorGradeSpecTransition,
  computeGroundTileDrawRect,
  drawSkewedGroundShadow,
  resolveEffectiveColorGradeConfig,
  type PixelColorGradeSpec,
} from '../game/pixelCityFx';
import {
  PIXEL_BRIDGE_EXTRA_H,
  PIXEL_BRIDGE_FAR_EXTRA_H,
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_NEAR_H,
  getPixelRoadSprite,
} from '../game/pixelRoadSprites';
import {
  getPixelDockSprite,
  getPixelWaterSprite,
} from '../game/pixelWaterSprites';
import {
  getActiveSector,
  getIncomingEdgeWaterProfiles,
  getSectorNeighborWaterEdges,
  type RegionExitInfo,
} from '../game/region';
import {
  drawActiveRegionExits,
  drawRegionGhostLayer,
  hitTestNeighborSector,
  type RegionCanvasCache,
} from '../game/regionCanvas';
import {
  BIOME_LOW_SHADOW_KEYS,
  BIOME_STRUCTURE_KEYS,
  getBiomeGroundSprite,
  getBiomeStructureShadowHeight,
  getBiomeStructureSprite,
  type BiomeGroundKind,
} from '../game/biomeSprites';
import type { CityBiome, CityRailLine, RegionSectorKey, RegionState } from '../game/types';
import {
  PIXEL_HILL_FAR_H,
  PIXEL_HILL_NEAR_H,
  PIXEL_TREE_FAR_H,
  PIXEL_TREE_NEAR_H,
  PIXEL_VACANT_PROP_FAR_H,
  PIXEL_VACANT_PROP_NEAR_H,
  getPixelHillSprite,
  getPixelLandGroundSprite,
  getPixelMiniTreeSprite,
  getPixelTreeClusterSprite,
  getPixelVacantPropSprite,
} from '../game/pixelLandSprites';
import {
  PIXEL_COURT_FAR_H,
  PIXEL_COURT_NEAR_H,
  getPixelChainFenceSprite,
  getPixelContainerSprite,
  getPixelCourtSprite,
  getPixelDumpsterSprite,
  getPixelHayBaleSprite,
  getPixelHydrantSprite,
  getPixelLotPadSprite,
  getPixelPropaneTankSprite,
  getPixelRoadsideSignSprite,
  getPixelRustedWreckSprite,
  getPixelSmokestackSprite,
  getPixelStreetlightSprite,
  getPixelUtilityPoleSprite,
  getPixelWoodFenceSprite,
  type LampLightMode,
} from '../game/pixelLotAndPropSprites';
import { getPixelBuildingSprite } from '../game/pixelBuildingSprites';
import { ambientAudio } from '../game/ambientAudio';
import {
  buildNormalizedWaypoints,
  drawBakedRailAndPlatforms,
  drawBrickPortalArchTop,
  drawCrossbuckSignalsLive,
  drawIso3DTrain,
  type CrossingSignalCoord,
} from '../game/railRenderer';
import {
  buildTerritorySignature,
  computeTerritoryOverlay,
  type TerritoryOverlayData,
} from '../game/territoryOverlay';
import {
  buildTrafficGraph,
  createTrafficSimState,
  drawTrafficSignals,
  drawTrafficVehiclesAndPeds,
  stepTrafficSim,
  type TrainBlockWindow,
} from '../game/trafficSim';
import { clamp } from '../game/utils';
import type {
  CityCrisisKind,
  District,
  GameSettings,
  Gang,
  GangId,
  MemorialRecord,
  MonthlyLead,
  PendingAmbush,
  PlayerState,
  RoadRecord,
  Tile,
} from '../game/types';

interface IsoCityCanvasProps {
  tiles: Tile[];
  districts?: District[];
  roads?: RoadRecord[];
  gangs: Gang[];
  player: PlayerState;
  memorials: MemorialRecord[];
  selectedTileId: string | null;
  pendingAmbush: PendingAmbush | null;
  settings: GameSettings;
  timeOfDay: 'day' | 'dusk' | 'night';
  policeSweepActive: boolean;
  crisisKind?: CityCrisisKind | null;
  chaosScore?: number;
  showTerritories: boolean;
  onToggleTerritories: () => void;
  focusRequest: { col: number; row: number; nonce: number } | null;
  citySeed?: number;
  cityBiome?: CityBiome;
  railLine?: CityRailLine | null;
  trainTriggerNonce?: number;
  onSelectTile: (tileId: string) => void;
  regionEnabled?: boolean;
  region?: RegionState;
  regionExits?: RegionExitInfo[];
  onSelectNeighbor?: (sectorKey: RegionSectorKey) => void;
  monthlyLeads?: MonthlyLead[];
  /** Read-only ambient panning showcase used behind the entry splash screen. */
  showcaseMode?: boolean;
  /** Pause continuous canvas animation frames when covered by a modal/overlay. */
  paused?: boolean;
}



interface IsoStaticCache {
  key: string;
  baseKey: string;
  bakedZoom: number;
  groundCanvas: HTMLCanvasElement;
  buildingsBackCanvas: HTMLCanvasElement;
  buildingsFrontCanvas: HTMLCanvasElement;
  emissiveBackCanvas: HTMLCanvasElement | null;
  emissiveFrontCanvas: HTMLCanvasElement | null;
  originX: number;
  originY: number;
  logicalW: number;
  logicalH: number;
  waterCoords: Array<{ col: number; row: number }>;
  bloodEdges: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  smokeCoords: Array<{ sx: number; cy: number; h: number; bw: number }>;
  barberCoords: Array<{ sx: number; cy: number; h: number; bw: number }>;
  precinctCoords: Array<{ sx: number; cy: number; h: number }>;
  upgradePulseCoords: Array<{ sx: number; cy: number; h: number; bw: number }>;
  cavalryCoords: Array<{ sx: number; cy: number; h: number; bw: number }>;
  memorialCoords: Array<{ sx: number; cy: number; bw: number }>;
  fireCoords: Array<{ sx: number; cy: number; h: number; bw: number }>;
  patrolCoords: Array<{ sx: number; sy: number }>;
  lampGlowCoords: Array<{ sx: number; sy: number }>;
  crossingCoords: CrossingSignalCoord[];
}

function mixNaturalVar(col: number, row: number, tileVariant: number, salt = 0): number {
  let h = ((col * 374761393) ^ (row * 668265263) ^ (tileVariant * 2147483647) ^ salt) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) & 15;
}

const IsoCityCanvasInner: React.FC<IsoCityCanvasProps> = ({
  tiles,
  districts = [],
  gangs,
  player,
  memorials,
  selectedTileId,
  pendingAmbush,
  settings,
  timeOfDay,
  policeSweepActive,
  crisisKind = null,
  chaosScore = 14,
  showTerritories,
  onToggleTerritories,
  focusRequest,
  citySeed = 1,
  cityBiome,
  railLine = null,
  trainTriggerNonce = 0,
  onSelectTile,
  regionEnabled = false,
  region,
  regionExits,
  onSelectNeighbor,
  monthlyLeads = [],
  showcaseMode = false,
  paused = false,
}) => {
  const minZoom = regionEnabled ? 0.18 : 0.34;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasPaintedOnceRef = useRef(false);
  const gradeTransitionRef = useRef<{
    fromSpec: PixelColorGradeSpec | null;
    toSpec: PixelColorGradeSpec | null;
    toSig: string;
    startedAt: number;
    initialized: boolean;
  }>({
    fromSpec: null,
    toSpec: null,
    toSig: '',
    startedAt: 0,
    initialized: false,
  });

  const gridSize = useMemo(
    () => Math.max(1, Math.round(Math.sqrt(tiles.length)) || GRID_SIZE),
    [tiles.length]
  );

  const railWaypoints = useMemo(
    () => buildNormalizedWaypoints(railLine, gridSize, tiles),
    [railLine, gridSize, tiles]
  );
  const trafficGraph = useMemo(
    () => buildTrafficGraph(tiles, gridSize, railWaypoints),
    [tiles, gridSize, railWaypoints]
  );

  const gangMap = useMemo(() => {
    const m = new Map<GangId, Gang>();
    for (const g of gangs) m.set(g.id, g);
    return m;
  }, [gangs]);

  const memorialMap = useMemo(() => {
    const m = new Map<string, MemorialRecord>();
    for (const mem of memorials) m.set(mem.tileId, mem);
    return m;
  }, [memorials]);

  const tileAssets = useMemo(() => {
    const m = new Map<string, ReturnType<typeof getAsset>>();
    for (const t of tiles) {
      m.set(t.id, getAsset(t.assetKey, t.zoneType ?? t.zone, t.poiType ?? t.landmark));
    }
    return m;
  }, [tiles]);

  const tileById = useMemo(() => {
    const m = new Map<string, Tile>();
    for (const t of tiles) m.set(t.id, t);
    return m;
  }, [tiles]);

  const tileVisualHash = useMemo(() => {
    let h = tiles.length | 0;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      h = Math.imul(h ^ (i + 1), 16777619);
      h = Math.imul(
        h ^
          ((t.upgradeLevel << 4) |
            (t.isFront ? 1 : 0) |
            (t.hasGraffiti ? 2 : 0) |
            (t.isHome ? 4 : 0) |
            (t.heat >= 70 ? 8 : 0) |
            (t.rail ? 256 : 0) |
            (t.railCrossing ? 512 : 0) |
            (t.railTrestle ? 1024 : 0) |
            (t.railPortal === 'start' ? 2048 : t.railPortal === 'end' ? 4096 : 0) |
            (t.railStopFacing ? t.railStopFacing.charCodeAt(0) << 13 : 0) |
            (t.railEntry ? t.railEntry.charCodeAt(0) << 17 : 0) |
            (t.railExit ? t.railExit.charCodeAt(0) << 21 : 0)),
        16777619
      );
      h = Math.imul(h ^ Math.round(t.height * 10), 16777619);
      const ownerCode = t.owner === 'player' ? 1 : t.owner === 'city' ? 2 : t.owner ? 3 : 0;
      h = Math.imul(h ^ ownerCode, 16777619);
      const ak = t.assetKey || '';
      if (ak.length > 0) {
        h = Math.imul(h ^ ak.charCodeAt(0) ^ (ak.charCodeAt(ak.length - 1) << 8), 16777619);
      }
      if (t.tint) {
        h = Math.imul(h ^ t.tint.charCodeAt(t.tint.length - 1), 16777619);
      }
    }
    return h >>> 0;
  }, [tiles]);

  const memorialKey = useMemo(() => {
    let h = memorials.length | 0;
    for (let i = 0; i < memorials.length; i++) {
      const tid = memorials[i].tileId;
      for (let j = 0; j < tid.length; j++) {
        h = Math.imul(h ^ tid.charCodeAt(j), 16777619);
      }
    }
    return h >>> 0;
  }, [memorials]);

  const staticCacheRef = useRef<IsoStaticCache | null>(null);
  const lampSpriteRef = useRef<{ tod: string; canvas: HTMLCanvasElement } | null>(null);
  const trainStateRef = useRef<{
    headPos: number;
    dir: 1 | -1;
    maxSpeed: number;
    curSpeed: number;
    carCount: number;
    pauseTimer: number;
    dwellTimer: number;
    dwelledStops: Set<string>;
    seedKey: string;
    lastTrigger: number;
    forceRun: boolean;
  }>({
    headPos: 2,
    dir: 1,
    maxSpeed: 1.5,
    curSpeed: 1.2,
    carCount: 4,
    pauseTimer: 0,
    dwellTimer: 0,
    dwelledStops: new Set(),
    seedKey: '',
    lastTrigger: 0,
    forceRun: false,
  });

  // Memoize outer border edges & cluster centroids; only recompute when turf ownership or diplomacy actually changes
  const territoryCacheRef = useRef<TerritoryOverlayData | null>(null);
  const territoryOverlay = useMemo<TerritoryOverlayData>(() => {
    const signature = buildTerritorySignature(tiles, gangs, gridSize);
    if (territoryCacheRef.current && territoryCacheRef.current.signature === signature) {
      return territoryCacheRef.current;
    }
    const computed = computeTerritoryOverlay(tiles, gangs, gridSize, signature);
    territoryCacheRef.current = computed;
    return computed;
  }, [tiles, gangs, gridSize]);

  const camRef = useRef({
    x: 0,
    y: 0,
    zoom: 0.72,
    targetX: 0,
    targetY: 0,
    easing: false,
    initialized: false,
  });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef({
    active: false,
    wasPinch: false,
    lastDist: 0,
    lastMidX: 0,
    lastMidY: 0,
  });
  const hoverTileRef = useRef<string | null>(null);
  const hoverSectorRef = useRef<RegionSectorKey | null>(null);
  const regionCacheRef = useRef<RegionCanvasCache>({ clusterSeed: -1, stamps: new Map() });
  const offscreenBtnRef = useRef({ active: false, x: 0, y: 0, r: 28 });
  const wheelZoomUntilRef = useRef(0);
  const wheelZoomCommitTimerRef = useRef<number | null>(null);
  const [zoomPct, setZoomPct] = useState(72);
  const lastZoomPctRef = useRef(72);

  const commitZoomPct = useCallback((z: number) => {
    const pct = Math.round(z * 100);
    if (pct !== lastZoomPctRef.current) {
      lastZoomPctRef.current = pct;
      setZoomPct(pct);
    }
  }, []);

  const scheduleWheelZoomPctCommit = useCallback(
    (z: number) => {
      if (wheelZoomCommitTimerRef.current !== null) {
        window.clearTimeout(wheelZoomCommitTimerRef.current);
      }
      wheelZoomCommitTimerRef.current = window.setTimeout(() => {
        wheelZoomCommitTimerRef.current = null;
        commitZoomPct(z);
      }, 90);
    },
    [commitZoomPct]
  );

  const trafficSimRef = useRef(createTrafficSimState());
  const trainBlockRef = useRef<TrainBlockWindow>({ active: false, minS: 0, maxS: 0 });

  const renderStateRef = useRef({
    tiles,
    gridSize,
    districts,
    trafficGraph,
    gangMap,
    memorialMap,
    memorialKey,
    tileAssets,
    tileById,
    tileVisualHash,
    player,
    selectedTileId,
    pendingAmbush,
    settings,
    timeOfDay,
    policeSweepActive,
    crisisKind,
    chaosScore,
    showTerritories,
    territoryOverlay,
    cityBiome,
    railLine,
    railWaypoints,
    trainTriggerNonce,
    regionEnabled,
    region,
    regionExits,
    monthlyLeads,
    citySeed,
    showcaseMode,
    paused,
  });
  renderStateRef.current = {
    tiles,
    gridSize,
    districts,
    trafficGraph,
    gangMap,
    memorialMap,
    memorialKey,
    tileAssets,
    tileById,
    tileVisualHash,
    player,
    selectedTileId,
    pendingAmbush,
    settings,
    timeOfDay,
    policeSweepActive,
    crisisKind,
    chaosScore,
    showTerritories,
    territoryOverlay,
    cityBiome,
    railLine,
    railWaypoints,
    trainTriggerNonce,
    regionEnabled,
    region,
    regionExits,
    monthlyLeads,
    citySeed,
    showcaseMode,
    paused,
  };

  const getTileGeom = useCallback(() => {
    const z = camRef.current.zoom;
    return { tileW: 62 * z, tileH: 31 * z };
  }, []);

  const focusTile = useCallback(
    (col: number, row: number, smooth = true) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const { tileW, tileH } = getTileGeom();
      const isoX = (col - row) * (tileW / 2);
      const isoY = (col + row) * (tileH / 2);
      const tx = rect.width / 2 - isoX;
      const ty = rect.height / 2 - isoY + 12;
      if (smooth) {
        camRef.current.targetX = tx;
        camRef.current.targetY = ty;
        camRef.current.easing = true;
      } else {
        camRef.current.x = tx;
        camRef.current.y = ty;
        camRef.current.easing = false;
      }
    },
    [getTileGeom]
  );

  const centerWholeCity = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const fitZoom = clamp(
      Math.min(rect.width / (gridSize * 64), rect.height / (gridSize * 34)),
      0.38,
      1.1
    );
    camRef.current.zoom = fitZoom;
    commitZoomPct(fitZoom);
    const tileH = 31 * fitZoom;
    camRef.current.x = rect.width / 2;
    camRef.current.y = rect.height / 2 - (gridSize - 1) * (tileH / 2) + 8;
    camRef.current.easing = false;
    camRef.current.initialized = true;
  }, [gridSize, commitZoomPct]);

  useEffect(() => {
    if (!focusRequest) return;
    focusTile(focusRequest.col, focusRequest.row, true);
  }, [focusRequest, focusTile]);

  useEffect(() => {
    if (!pendingAmbush) return;
    focusTile(pendingAmbush.col, pendingAmbush.row, true);
  }, [pendingAmbush, focusTile]);

  useEffect(() => {
    if (!settings.autoFollowCamera || !camRef.current.initialized) return;
    focusTile(player.tileCol, player.tileRow, true);
  }, [player.tileCol, player.tileRow, settings.autoFollowCamera, focusTile]);

  // O(1) inverse 2:1 dimetric hit testing
  const hitTestTile = useCallback(
    (clientX: number, clientY: number): Tile | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const { tileW, tileH } = getTileGeom();
      const dx = (mx - camRef.current.x) / (tileW / 2);
      const dy = (my - camRef.current.y) / (tileH / 2);
      const col = Math.floor((dx + dy) / 2);
      const row = Math.floor((dy - dx) / 2);
      return getTile(tiles, col, row, gridSize) ?? null;
    },
    [getTileGeom, tiles, gridSize]
  );

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastDrawAt = 0;
    let disposed = false;

    const scheduleNext = () => {
      if (disposed || rafId !== 0) return;
      if (paused && hasPaintedOnceRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = requestAnimationFrame(draw);
    };

    const drawBox = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      bw: number,
      bh: number,
      h: number,
      topColor: string,
      leftColor: string,
      rightColor: string,
      strokeColor: string,
      strokeW = 0.8
    ) => {
      // Left wall
      ctx.beginPath();
      ctx.moveTo(cx - bw, cy);
      ctx.lineTo(cx, cy + bh);
      ctx.lineTo(cx, cy + bh - h);
      ctx.lineTo(cx - bw, cy - h);
      ctx.closePath();
      ctx.fillStyle = leftColor;
      ctx.fill();
      ctx.strokeStyle = '#111216';
      ctx.lineWidth = 0.55;
      ctx.stroke();

      // Right wall
      ctx.beginPath();
      ctx.moveTo(cx + bw, cy);
      ctx.lineTo(cx, cy + bh);
      ctx.lineTo(cx, cy + bh - h);
      ctx.lineTo(cx + bw, cy - h);
      ctx.closePath();
      ctx.fillStyle = rightColor;
      ctx.fill();
      ctx.stroke();

      // Roof
      ctx.beginPath();
      ctx.moveTo(cx, cy - bh - h);
      ctx.lineTo(cx + bw, cy - h);
      ctx.lineTo(cx, cy + bh - h);
      ctx.lineTo(cx - bw, cy - h);
      ctx.closePath();
      ctx.fillStyle = topColor;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.stroke();
    };

    const draw = (now: number) => {
      rafId = 0;
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const {
        tiles,
        gridSize,
        districts,
        trafficGraph,
        gangMap,
        memorialMap,
        memorialKey,
        tileAssets,
        tileById,
        tileVisualHash,
        player,
        selectedTileId,
        pendingAmbush,
        settings,
        timeOfDay,
        policeSweepActive,
        crisisKind,
        chaosScore,
        showTerritories,
        territoryOverlay,
        cityBiome,
        railLine,
        railWaypoints,
        trainTriggerNonce,
        regionEnabled,
        region,
        regionExits,
        monthlyLeads,
        citySeed,
        showcaseMode,
        paused: isPausedNow,
      } = renderStateRef.current;
      if (isPausedNow && hasPaintedOnceRef.current) return;

      const isInteracting =
        showcaseMode ||
        dragRef.current.active ||
        pinchRef.current.active ||
        now < wheelZoomUntilRef.current ||
        camRef.current.easing;
      const minInterval = isInteracting
        ? showcaseMode
          ? 32
          : 0
        : settings.ambientTraffic !== 'off'
          ? 32
          : 80;
      if (minInterval > 0 && now - lastDrawAt < minInterval && hasPaintedOnceRef.current) {
        scheduleNext();
        return;
      }
      lastDrawAt = now;
      const dt = Math.min(85, Math.max(0, now - lastTime));
      lastTime = now;

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        scheduleNext();
        return;
      }

      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      if (!camRef.current.initialized && rect.width > 40) {
        centerWholeCity();
      }

      if (showcaseMode && rect.width > 40) {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const baseSpanW = Math.max(1, gridSize * 32);
        const baseSpanH = Math.max(1, gridSize * 16 + 90);
        const fitZ = Math.min(rect.width / baseSpanW, rect.height / baseSpanH);
        const targetZ = clamp(fitZ * 1.18, 0.56, 1.18);
        const driftX = reduced ? 0 : Math.sin(now * 0.00018) * Math.min(130, rect.width * 0.14);
        const driftY = reduced ? 0 : Math.sin(now * 0.00011 + 0.9) * Math.min(58, rect.height * 0.09);
        const cityCenterY = gridSize * (16 * targetZ) * 0.5;
        camRef.current.zoom = targetZ;
        camRef.current.x = rect.width * 0.5 + driftX;
        camRef.current.y = rect.height * 0.54 - cityCenterY + driftY;
        camRef.current.easing = false;
      } else if (camRef.current.easing) {
        camRef.current.x += (camRef.current.targetX - camRef.current.x) * 0.14;
        camRef.current.y += (camRef.current.targetY - camRef.current.y) * 0.14;
        if (
          Math.abs(camRef.current.targetX - camRef.current.x) < 0.8 &&
          Math.abs(camRef.current.targetY - camRef.current.y) < 0.8
        ) {
          camRef.current.easing = false;
        }
      }

      const screenCtx = canvas.getContext('2d');
      if (!screenCtx) return;

      screenCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPixelSkybox(screenCtx, rect.width, rect.height, timeOfDay, now, camRef.current.x, camRef.current.y, crisisKind);

      const { tileW, tileH } = getTileGeom();
      const halfW = tileW / 2;
      const halfH = tileH / 2;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const tremorPhase = crisisKind === 'quake' && !prefersReducedMotion ? now % 4800 : 9999;
      const tremorEnv = tremorPhase < 820 ? (1 - tremorPhase / 820) * 1.8 : 0;
      const tremorX = tremorEnv > 0 ? Math.sin(now * 0.085) * tremorEnv : 0;
      const tremorY = tremorEnv > 0 ? Math.cos(now * 0.112) * tremorEnv * 0.75 : 0;
      const screenCamX = camRef.current.x + tremorX;
      const screenCamY = camRef.current.y + tremorY;
      const zoom = camRef.current.zoom;
      if (regionEnabled && region) {
        const leadSectorKeys = new Set<RegionSectorKey>();
        if (!showcaseMode && !player.prisonMonths && monthlyLeads && monthlyLeads.length > 0) {
          for (const ld of monthlyLeads) {
            if (!ld.claimed && ld.sectorKey !== region.activeSectorKey) {
              leadSectorKeys.add(ld.sectorKey);
            }
          }
        }
        drawRegionGhostLayer(
          screenCtx,
          region,
          regionCacheRef.current,
          gridSize,
          screenCamX,
          screenCamY,
          halfW,
          halfH,
          zoom,
          rect.width,
          rect.height,
          now,
          hoverSectorRef.current,
          leadSectorKeys
        );
      }
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
      const policeFlash = Math.sin(now * 0.012) > 0;

      const pixelOn = Boolean(settings.pixelArtRoads);
      const pixelLightingAo = pixelOn && settings.pixelLightingAo !== false;
      const pixelWindowGlow = pixelOn && settings.pixelWindowGlow !== false;
      const gradeConfig = pixelOn
        ? resolveEffectiveColorGradeConfig(settings, citySeed, cityBiome)
        : null;
      const pixelColorGradeStrength = gradeConfig ? gradeConfig.strengthPct : 0;
      const isGridOut = crisisKind === 'blackout' || crisisKind === 'solar_emp';
      const isLitTime = !isGridOut && (timeOfDay === 'dusk' || timeOfDay === 'night');

      const regionWaterEdges =
        regionEnabled && region
          ? getSectorNeighborWaterEdges(region, getActiveSector(region))
          : { n: false, s: false, e: false, w: false };
      const incomingWaterProfiles =
        regionEnabled && region
          ? getIncomingEdgeWaterProfiles(region, getActiveSector(region))
          : {};
      const isExternalWaterAt = (edge: 'n' | 's' | 'e' | 'w', idx: number): boolean => {
        if (regionWaterEdges[edge]) return true;
        const prof = incomingWaterProfiles[edge];
        if (!prof || idx < 0 || idx >= prof.length) return false;
        const ch = prof[idx];
        return ch === '1' || ch === '2';
      };
      const regionWaterMaskKey =
        regionEnabled && region
          ? `${regionWaterEdges.n ? 1 : 0}${regionWaterEdges.e ? 1 : 0}${regionWaterEdges.s ? 1 : 0}${regionWaterEdges.w ? 1 : 0}:${incomingWaterProfiles.n ?? ''}:${incomingWaterProfiles.e ?? ''}:${incomingWaterProfiles.s ?? ''}:${incomingWaterProfiles.w ?? ''}`
          : 'off';

      const zoomKey = Math.round(zoom * 100);
      const activeCrisisKey = crisisKind ?? 'none';
      const railSig = railLine
        ? `${railLine.kind}:${railLine.shape ?? railLine.axis}:${railLine.index}:${railWaypoints.length}:${railLine.entryEdge ?? ''}${railLine.entryCoord ?? ''}:${railLine.exitEdge ?? ''}${railLine.exitCoord ?? ''}`
        : 'norail';
      const baseKey = `${dpr}:${cityBiome ?? 'temperate'}:${regionWaterMaskKey}:${railSig}:${timeOfDay}:${activeCrisisKey}:${showTerritories ? 1 : 0}:${settings.ambientTraffic}:${settings.colorBlindPatterns ? 1 : 0}:${pixelOn ? 1 : 0}:${pixelLightingAo ? 1 : 0}:${policeSweepActive ? 1 : 0}:${territoryOverlay.signature}:${tileVisualHash}:${memorialKey}:${districts.length}`;
      const cacheKey = `${zoomKey}:${baseKey}`;

      let cache = staticCacheRef.current;
      const isTransientZoom = pinchRef.current.active || now < wheelZoomUntilRef.current;
      const canScaleExistingCache = Boolean(isTransientZoom && cache && cache.baseKey === baseKey);
      const needsBake = !cache || (!canScaleExistingCache && cache.key !== cacheKey);

      let ctx: CanvasRenderingContext2D = screenCtx;
      let camX = screenCamX;
      let camY = screenCamY;
      let viewW = rect.width;
      let viewH = rect.height;

      const waterCoords: IsoStaticCache['waterCoords'] = [];
      const bloodEdges: IsoStaticCache['bloodEdges'] = [];
      const smokeCoords: IsoStaticCache['smokeCoords'] = [];
      const barberCoords: IsoStaticCache['barberCoords'] = [];
      const precinctCoords: IsoStaticCache['precinctCoords'] = [];
      const upgradePulseCoords: IsoStaticCache['upgradePulseCoords'] = [];
      const cavalryCoords: IsoStaticCache['cavalryCoords'] = [];
      const memorialCoords: IsoStaticCache['memorialCoords'] = [];
      const fireCoords: IsoStaticCache['fireCoords'] = [];
      const patrolCoords: IsoStaticCache['patrolCoords'] = [];
      const lampGlowCoords: IsoStaticCache['lampGlowCoords'] = [];
      let crossingCoords: IsoStaticCache['crossingCoords'] = [];

      // O(N) diagonal painter's order helper (used only during infrequent cache bakes)
      const visitDiagonal = (fn: (tile: Tile) => void) => {
        const maxDiag = 2 * (gridSize - 1);
        for (let sum = 0; sum <= maxDiag; sum++) {
          const cMin = Math.max(0, sum - (gridSize - 1));
          const cMax = Math.min(gridSize - 1, sum);
          for (let c = cMin; c <= cMax; c++) {
            const r = sum - c;
            const t = getTile(tiles, c, r, gridSize);
            if (!t) continue;
            const sx = (c - r) * halfW + camX;
            const sy = (c + r) * halfH + camY;
            if (
              sx + tileW < -60 ||
              sx - tileW > viewW + 60 ||
              sy + tileH + 80 < -60 ||
              sy - 110 > viewH + 60
            ) {
              continue;
            }
            fn(t);
          }
        }
      };

      if (needsBake) {
        const padX = Math.ceil(90 * zoom + 80);
        const padTop = Math.ceil(160 * zoom + 50);
        const padBot = Math.ceil(50 * zoom + 40);
        const logicalW = Math.ceil(gridSize * tileW + padX * 2);
        const logicalH = Math.ceil(gridSize * tileH + padTop + padBot);
        const originX = logicalW / 2;
        const originY = padTop;
        const maxCacheDim = 2800;
        const cacheScale = Math.min(dpr, maxCacheDim / Math.max(logicalW, logicalH, 1));
        const pxW = Math.max(1, Math.floor(logicalW * cacheScale));
        const pxH = Math.max(1, Math.floor(logicalH * cacheScale));

        const prepareCanvas = (existing?: HTMLCanvasElement | null): HTMLCanvasElement => {
          const cvs = existing ?? document.createElement('canvas');
          if (cvs.width !== pxW || cvs.height !== pxH) {
            cvs.width = pxW;
            cvs.height = pxH;
          } else {
            const c = cvs.getContext('2d');
            if (c) {
              c.setTransform(1, 0, 0, 1, 0, 0);
              c.clearRect(0, 0, pxW, pxH);
            }
          }
          return cvs;
        };

        const gCanvas = prepareCanvas(cache?.groundCanvas);
        const bBackCanvas = prepareCanvas(cache?.buildingsBackCanvas);
        const bFrontCanvas = prepareCanvas(cache?.buildingsFrontCanvas);
        const eBackCanvas = pixelOn && isLitTime ? prepareCanvas(cache?.emissiveBackCanvas) : null;
        const eFrontCanvas = pixelOn && isLitTime ? prepareCanvas(cache?.emissiveFrontCanvas) : null;

        const gCtx = gCanvas.getContext('2d');
        const bBackCtx = bBackCanvas.getContext('2d');
        const bFrontCtx = bFrontCanvas.getContext('2d');
        const eBackCtx = eBackCanvas ? eBackCanvas.getContext('2d') : null;
        const eFrontCtx = eFrontCanvas ? eFrontCanvas.getContext('2d') : null;
        if (!gCtx || !bBackCtx || !bFrontCtx) return;

        gCtx.setTransform(cacheScale, 0, 0, cacheScale, 0, 0);
        bBackCtx.setTransform(cacheScale, 0, 0, cacheScale, 0, 0);
        bFrontCtx.setTransform(cacheScale, 0, 0, cacheScale, 0, 0);
        if (eBackCtx) eBackCtx.setTransform(cacheScale, 0, 0, cacheScale, 0, 0);
        if (eFrontCtx) eFrontCtx.setTransform(cacheScale, 0, 0, cacheScale, 0, 0);

        cache = {
          key: cacheKey,
          baseKey,
          bakedZoom: zoom,
          groundCanvas: gCanvas,
          buildingsBackCanvas: bBackCanvas,
          buildingsFrontCanvas: bFrontCanvas,
          emissiveBackCanvas: eBackCanvas,
          emissiveFrontCanvas: eFrontCanvas,
          originX,
          originY,
          logicalW,
          logicalH,
          waterCoords,
          bloodEdges,
          smokeCoords,
          barberCoords,
          precinctCoords,
          upgradePulseCoords,
          cavalryCoords,
          memorialCoords,
          fireCoords,
          patrolCoords,
          lampGlowCoords,
          crossingCoords,
        };
        staticCacheRef.current = cache;

        ctx = gCtx;
        camX = originX;
        camY = originY;
        viewW = logicalW;
        viewH = logicalH;
      }

      if (needsBake && cache) {
      // PASS A: Ground, water, bridges, roads, lot beds, turf overlays
      visitDiagonal((tile) => {
        const sx = (tile.col - tile.row) * halfW + camX;
        const sy = (tile.col + tile.row) * halfH + camY;
        const asset = tileAssets.get(tile.id) ?? getAsset(tile.assetKey, tile.zoneType ?? tile.zone, tile.poiType ?? tile.landmark);
        const proc = asset.procedural;
        const ownerGangId = tile.turfOwnerId ?? tile.gangId;
        const gang = ownerGangId ? gangMap.get(ownerGangId) : undefined;

        const customImg = getLoadedAssetImage(asset.imageSrc);

        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + halfW, sy + halfH);
        ctx.lineTo(sx, sy + tileH);
        ctx.lineTo(sx - halfW, sy + halfH);
        ctx.closePath();

        if (tile.isWater && !tile.bridgeOverWater) {
          if (settings.pixelArtRoads) {
            const leftW =
              tile.col === 0
                ? isExternalWaterAt('w', tile.row)
                : (getTile(tiles, tile.col - 1, tile.row, gridSize)?.isWater ?? false);
            const rightW =
              tile.col === gridSize - 1
                ? isExternalWaterAt('e', tile.row)
                : (getTile(tiles, tile.col + 1, tile.row, gridSize)?.isWater ?? false);
            const upW =
              tile.row === 0
                ? isExternalWaterAt('n', tile.col)
                : (getTile(tiles, tile.col, tile.row - 1, gridSize)?.isWater ?? false);
            const downW =
              tile.row === gridSize - 1
                ? isExternalWaterAt('s', tile.col)
                : (getTile(tiles, tile.col, tile.row + 1, gridSize)?.isWater ?? false);
            const variant = Math.abs(tile.col * 11 + tile.row * 17) & 7;
            const waterLod = tileW >= 56 ? 'near' : 'far';
            const waterKind =
              tile.assetKey === 'env_park_pond'
                ? 'pond'
                : tile.assetKey === 'env_water_lake'
                  ? 'lake'
                  : 'river';
            const sprite = getPixelWaterSprite({
              waterKind,
              mask: { left: leftW, right: rightW, up: upW, down: downW },
              variant,
              lod: waterLod,
            });
            const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, dx, dy, dw, dh);
            ctx.restore();
          } else {
            ctx.fillStyle = proc.topColor;
            ctx.fill();
            ctx.strokeStyle = proc.strokeColor;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }

          // Record water tile for lightweight dynamic shimmer pass
          waterCoords.push({ col: tile.col, row: tile.row });
        } else if (tile.bridgeOverWater) {
          // Underlying water first
          if (settings.pixelArtRoads) {
            const leftW =
              tile.col === 0
                ? isExternalWaterAt('w', tile.row)
                : (getTile(tiles, tile.col - 1, tile.row, gridSize)?.isWater ?? false);
            const rightW =
              tile.col === gridSize - 1
                ? isExternalWaterAt('e', tile.row)
                : (getTile(tiles, tile.col + 1, tile.row, gridSize)?.isWater ?? false);
            const upW =
              tile.row === 0
                ? isExternalWaterAt('n', tile.col)
                : (getTile(tiles, tile.col, tile.row - 1, gridSize)?.isWater ?? false);
            const downW =
              tile.row === gridSize - 1
                ? isExternalWaterAt('s', tile.col)
                : (getTile(tiles, tile.col, tile.row + 1, gridSize)?.isWater ?? false);
            const waterLod = tileW >= 56 ? 'near' : 'far';
            const sprite = getPixelWaterSprite({
              waterKind: 'river',
              mask: { left: leftW, right: rightW, up: upW, down: downW },
              variant: Math.abs(tile.col * 11 + tile.row * 17) & 7,
              underBridge: true,
              lod: waterLod,
            });
            const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, dx, dy, dw, dh);
            ctx.restore();
          } else {
            ctx.fillStyle = '#0d2130';
            ctx.fill();
          }

          // Elevated bridge deck
          const lift = 3 * zoom;
          ctx.beginPath();
          ctx.moveTo(sx, sy - lift);
          ctx.lineTo(sx + halfW, sy + halfH - lift);
          ctx.lineTo(sx, sy + tileH - lift);
          ctx.lineTo(sx - halfW, sy + halfH - lift);
          ctx.closePath();
          const usePixelRoads = Boolean(settings.pixelArtRoads);
          if (usePixelRoads) {
            const leftR = getTile(tiles, tile.col - 1, tile.row, gridSize)?.isRoad ?? false;
            const rightR = getTile(tiles, tile.col + 1, tile.row, gridSize)?.isRoad ?? false;
            const upR = getTile(tiles, tile.col, tile.row - 1, gridSize)?.isRoad ?? false;
            const downR = getTile(tiles, tile.col, tile.row + 1, gridSize)?.isRoad ?? false;
            const variant = Math.abs(tile.col * 7 + tile.row * 13) & 7;
            const roadLod = tileW >= 56 ? 'near' : 'far';
            const sprite = getPixelRoadSprite({
              roadType: tile.roadType ?? 'arterial',
              mask: { left: leftR, right: rightR, up: upR, down: downR },
              variant,
              bridge: true,
              lod: roadLod,
            });
            const baseSprH = roadLod === 'near' ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
            const extraSprH = roadLod === 'near' ? PIXEL_BRIDGE_EXTRA_H : PIXEL_BRIDGE_FAR_EXTRA_H;
            const dx0 = Math.round(sx - halfW);
            const dy0 = Math.round(sy - lift);
            const dx1 = Math.round(sx + halfW);
            const dw = Math.max(1, dx1 - dx0);
            const dh = Math.max(1, Math.round((tileH * (baseSprH + extraSprH)) / baseSprH));
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, dx0, dy0, dw, dh);
            ctx.restore();
          } else {
            ctx.fillStyle = proc.topColor;
            ctx.fill();
            ctx.strokeStyle = proc.strokeColor;
            ctx.lineWidth = 1.0;
            ctx.stroke();

            // Bridge deck yellow center stripe along connected road axis
            const nRow =
              getTile(tiles, tile.col - 1, tile.row, gridSize)?.isRoad ||
              getTile(tiles, tile.col + 1, tile.row, gridSize)?.isRoad;
            ctx.strokeStyle = 'rgba(200, 150, 62, 0.72)';
            ctx.lineWidth = Math.max(1, 1.3 * zoom);
            ctx.setLineDash([3 * zoom, 3 * zoom]);
            ctx.beginPath();
            if (nRow) {
              ctx.moveTo(sx - halfW * 0.48, sy + halfH * 0.52 - lift);
              ctx.lineTo(sx + halfW * 0.48, sy + halfH * 1.48 - lift);
            } else {
              ctx.moveTo(sx + halfW * 0.48, sy + halfH * 0.52 - lift);
              ctx.lineTo(sx - halfW * 0.48, sy + halfH * 1.48 - lift);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }
        } else if (tile.isRoad) {
          const leftNb = getTile(tiles, tile.col - 1, tile.row, gridSize)?.isRoad ?? false;
          const rightNb = getTile(tiles, tile.col + 1, tile.row, gridSize)?.isRoad ?? false;
          const upNb = getTile(tiles, tile.col, tile.row - 1, gridSize)?.isRoad ?? false;
          const downNb = getTile(tiles, tile.col, tile.row + 1, gridSize)?.isRoad ?? false;
          const isExitRoad = tile.roadType !== 'alley' && tile.roadType !== 'footpath';
          const leftR = tile.col === 0 && isExitRoad && rightNb && !upNb && !downNb ? true : leftNb;
          const rightR = tile.col === gridSize - 1 && isExitRoad && leftNb && !upNb && !downNb ? true : rightNb;
          const upR = tile.row === 0 && isExitRoad && downNb && !leftNb && !rightNb ? true : upNb;
          const downR = tile.row === gridSize - 1 && isExitRoad && upNb && !leftNb && !rightNb ? true : downNb;
          const hasColAxis = leftR || rightR;
          const hasRowAxis = upR || downR;

          if (settings.pixelArtRoads) {
            const variant = Math.abs(tile.col * 7 + tile.row * 13) & 7;
            const roadLod = tileW >= 56 ? 'near' : 'far';
            const sprite = getPixelRoadSprite({
              roadType: tile.roadType ?? 'street',
              mask: { left: leftR, right: rightR, up: upR, down: downR },
              variant,
              culDeSac: Boolean(tile.isCulDeSac),
              lod: roadLod,
            });
            const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, dx, dy, dw, dh);
            ctx.restore();
          } else {
            ctx.fillStyle = proc.groundColor;
            ctx.fill();
            ctx.strokeStyle = proc.strokeColor;
            ctx.lineWidth = tile.roadType === 'arterial' ? 0.9 : 0.65;
            ctx.stroke();

            if (tile.roadType === 'footpath') {
              ctx.fillStyle = 'rgba(140, 160, 142, 0.35)';
              ctx.beginPath();
              ctx.arc(sx, sy + halfH, 1.5 * zoom, 0, Math.PI * 2);
              ctx.arc(sx - 5 * zoom, sy + halfH - 2 * zoom, 1.1 * zoom, 0, Math.PI * 2);
              ctx.arc(sx + 5 * zoom, sy + halfH + 2 * zoom, 1.1 * zoom, 0, Math.PI * 2);
              ctx.fill();
            } else if (hasColAxis && hasRowAxis) {
              // Intersection crosswalk accents
              ctx.strokeStyle =
                tile.roadType === 'arterial'
                  ? 'rgba(232, 226, 210, 0.35)'
                  : 'rgba(216, 212, 200, 0.2)';
              ctx.lineWidth = Math.max(0.8, 1.1 * zoom);
              for (let i = -1; i <= 1; i++) {
                const off = i * 4.2 * zoom;
                ctx.beginPath();
                ctx.moveTo(sx - 6 * zoom + off, sy + halfH - 3 * zoom);
                ctx.lineTo(sx - 2 * zoom + off, sy + halfH - 1 * zoom);
                ctx.stroke();
              }
            } else {
              ctx.strokeStyle =
                tile.roadType === 'arterial'
                  ? 'rgba(200, 150, 62, 0.58)'
                  : tile.roadType === 'alley'
                    ? 'rgba(92, 88, 102, 0.42)'
                    : 'rgba(160, 156, 168, 0.35)';
              ctx.lineWidth = Math.max(0.8, (tile.roadType === 'arterial' ? 1.4 : 1.0) * zoom);
              ctx.setLineDash(
                tile.roadType === 'arterial' ? [4 * zoom, 3 * zoom] : [3 * zoom, 4 * zoom]
              );
              ctx.beginPath();
              if (hasColAxis) {
                ctx.moveTo(sx - halfW * 0.48, sy + halfH * 0.52);
                ctx.lineTo(sx + halfW * 0.48, sy + halfH * 1.48);
              } else {
                ctx.moveTo(sx + halfW * 0.48, sy + halfH * 0.52);
                ctx.lineTo(sx - halfW * 0.48, sy + halfH * 1.48);
              }
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }

          // Streetlamp soft night glow (suppressed completely during Blackout / Solar EMP crisis)
          if (
            !isGridOut &&
            settings.ambientTraffic !== 'off' &&
            timeOfDay !== 'day' &&
            tile.roadType === 'arterial' &&
            (tile.col + tile.row) % 3 === 0
          ) {
            if (!lampSpriteRef.current || lampSpriteRef.current.tod !== timeOfDay) {
              const ls = document.createElement('canvas');
              ls.width = 48;
              ls.height = 48;
              const lctx = ls.getContext('2d');
              if (lctx) {
                const grad = lctx.createRadialGradient(24, 24, 1, 24, 24, 22);
                grad.addColorStop(
                  0,
                  timeOfDay === 'dusk' ? 'rgba(216, 174, 108, 0.14)' : 'rgba(216, 198, 148, 0.18)'
                );
                grad.addColorStop(1, 'rgba(0,0,0,0)');
                lctx.fillStyle = grad;
                lctx.fillRect(0, 0, 48, 48);
              }
              lampSpriteRef.current = { tod: timeOfDay, canvas: ls };
            }
            ctx.drawImage(lampSpriteRef.current.canvas, sx - 22 * zoom, sy + halfH - 22 * zoom, 44 * zoom, 44 * zoom);
          }
          if (
            (crisisKind === 'crackdown' || crisisKind === 'armageddon') &&
            tile.roadType === 'arterial' &&
            (tile.col * 3 + tile.row * 5) % 9 === 0
          ) {
            patrolCoords.push({ sx: sx - camX, sy: sy + halfH - camY });
          }
        } else {
          const zKind = tile.zoneType ?? tile.zone;
          const isBiomeLand =
            Boolean(settings.pixelArtRoads) &&
            !customImg &&
            (zKind === 'desert' ||
              zKind === 'woods' ||
              zKind === 'beach' ||
              zKind === 'meadow' ||
              zKind === 'rural');
          const isPixelLand =
            !isBiomeLand &&
            Boolean(settings.pixelArtRoads) &&
            !customImg &&
            (tile.assetKey === 'env_park_trees' ||
              tile.assetKey === 'env_park_lot' ||
              tile.assetKey === 'env_greenbelt_hill' ||
              proc.shape === 'park' ||
              proc.shape === 'hill');

          if (isBiomeLand) {
            const leftT = getTile(tiles, tile.col - 1, tile.row, gridSize);
            const rightT = getTile(tiles, tile.col + 1, tile.row, gridSize);
            const upT = getTile(tiles, tile.col, tile.row - 1, gridSize);
            const downT = getTile(tiles, tile.col, tile.row + 1, gridSize);
            const sameKind = (nt: Tile | null | undefined) => Boolean(nt && !nt.isWater && !nt.isRoad && (nt.zoneType ?? nt.zone) === zKind);
            const landLod = tileW >= 56 ? 'near' : 'far';
            const sprite = getBiomeGroundSprite({
              kind: zKind as BiomeGroundKind,
              seamMask: {
                left: sameKind(leftT),
                right: sameKind(rightT),
                up: sameKind(upT),
                down: sameKind(downT),
              },
              roadMask: {
                left: leftT?.isRoad ?? false,
                right: rightT?.isRoad ?? false,
                up: upT?.isRoad ?? false,
                down: downT?.isRoad ?? false,
              },
              variant: mixNaturalVar(tile.col, tile.row, tile.variant, 5),
              lod: landLod,
            });
            const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, dx, dy, dw, dh);
            ctx.restore();
          } else if (isPixelLand) {
            const landKind =
              tile.assetKey === 'env_park_lot'
                ? 'vacant'
                : proc.shape === 'hill' || tile.assetKey === 'env_greenbelt_hill'
                  ? 'hill'
                  : 'park';
            const leftRoad = getTile(tiles, tile.col - 1, tile.row, gridSize)?.isRoad ?? false;
            const rightRoad = getTile(tiles, tile.col + 1, tile.row, gridSize)?.isRoad ?? false;
            const upRoad = getTile(tiles, tile.col, tile.row - 1, gridSize)?.isRoad ?? false;
            const downRoad = getTile(tiles, tile.col, tile.row + 1, gridSize)?.isRoad ?? false;
            const landLod = tileW >= 56 ? 'near' : 'far';
            const sprite = getPixelLandGroundSprite({
              kind: landKind,
              roadMask: { left: leftRoad, right: rightRoad, up: upRoad, down: downRoad },
              variant: mixNaturalVar(tile.col, tile.row, tile.variant, 11),
              lod: landLod,
            });
            const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, dx, dy, dw, dh);
            ctx.restore();
          } else {
            const sameLotLeft = Boolean(
              tile.lotId && getTile(tiles, tile.col - 1, tile.row, gridSize)?.lotId === tile.lotId
            );
            const sameLotRight = Boolean(
              tile.lotId && getTile(tiles, tile.col + 1, tile.row, gridSize)?.lotId === tile.lotId
            );
            const sameLotUp = Boolean(
              tile.lotId && getTile(tiles, tile.col, tile.row - 1, gridSize)?.lotId === tile.lotId
            );
            const sameLotDown = Boolean(
              tile.lotId && getTile(tiles, tile.col, tile.row + 1, gridSize)?.lotId === tile.lotId
            );

            if (settings.pixelArtRoads && !(customImg && asset.category === 'env')) {
              const leftRoad = getTile(tiles, tile.col - 1, tile.row, gridSize)?.isRoad ?? false;
              const rightRoad = getTile(tiles, tile.col + 1, tile.row, gridSize)?.isRoad ?? false;
              const upRoad = getTile(tiles, tile.col, tile.row - 1, gridSize)?.isRoad ?? false;
              const downRoad = getTile(tiles, tile.col, tile.row + 1, gridSize)?.isRoad ?? false;
              const lotLod = tileW >= 56 ? 'near' : 'far';
              const sprite = getPixelLotPadSprite({
                zoneType: tile.zoneType ?? tile.zone,
                baseColor: proc.baseColor,
                groundColor: proc.groundColor,
                sameLot: { left: sameLotLeft, right: sameLotRight, up: sameLotUp, down: sameLotDown },
                roadMask: { left: leftRoad, right: rightRoad, up: upRoad, down: downRoad },
                variant: Math.abs(tile.col * 11 + tile.row * 17) & 3,
                lod: lotLod,
              });
              const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(sprite, dx, dy, dw, dh);
              ctx.restore();
            } else {
              // Non-road land / lot tile
              ctx.fillStyle = proc.baseColor;
              ctx.fill();

              const padX = sameLotLeft || sameLotRight ? 1.5 * zoom : 4 * zoom;
              const padY = sameLotUp || sameLotDown ? 0.8 * zoom : 2 * zoom;
              ctx.beginPath();
              ctx.moveTo(sx, sy + padY);
              ctx.lineTo(sx + halfW - padX, sy + halfH);
              ctx.lineTo(sx, sy + tileH - padY);
              ctx.lineTo(sx - halfW + padX, sy + halfH);
              ctx.closePath();
              ctx.fillStyle = proc.groundColor;
              ctx.fill();

              // Custom ground sprite override if asset pack defines an env/floor image
              if (customImg && asset.category === 'env') {
                ctx.drawImage(
                  customImg,
                  sx - halfW,
                  sy,
                  tileW,
                  tileH
                );
              }
            }
          }

          // Gang territory tinted wash & lineage stripes (only rendered when overlay toggle is ON)
          if (showTerritories && gang) {
            const tokens = getGangTurfVisualTokens(gang);
            const isSplinter = Boolean(gang.kind === 'set' || gang.parentGangId || tokens.isFlippedBetrayal);
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx - halfW, sy + halfH);
            ctx.closePath();
            ctx.globalAlpha = isSplinter ? 0.21 : 0.16;
            ctx.fillStyle = tokens.primary;
            ctx.fill();

            if (isSplinter && zoom >= 0.44) {
              ctx.clip();
              // Subtle diagonal corner stripes in mutated secondary/accent hue to show parent lineage
              ctx.strokeStyle = tokens.isFlippedBetrayal ? tokens.accent : tokens.secondary;
              ctx.globalAlpha = tokens.isFlippedBetrayal ? 0.46 : 0.34;
              ctx.lineWidth = Math.max(0.9, 1.3 * zoom);
              for (let k = -halfW; k < halfW; k += 8 * zoom) {
                ctx.beginPath();
                ctx.moveTo(sx + k, sy);
                ctx.lineTo(sx + k + (tokens.isFlippedBetrayal ? -14 : 14) * zoom, sy + tileH);
                ctx.stroke();
              }
            } else if (settings.colorBlindPatterns) {
              ctx.clip();
              ctx.strokeStyle = tokens.primary;
              ctx.globalAlpha = 0.28;
              ctx.lineWidth = 0.9;
              if (gang.pattern === 'diag' || gang.pattern === 'slash') {
                for (let k = -halfW; k < halfW; k += 7 * zoom) {
                  ctx.beginPath();
                  ctx.moveTo(sx + k, sy);
                  ctx.lineTo(sx + k + (gang.pattern === 'diag' ? 12 : -12) * zoom, sy + tileH);
                  ctx.stroke();
                }
              } else {
                for (let dx = -halfW * 0.55; dx <= halfW * 0.55; dx += 7 * zoom) {
                  for (let dy = 4 * zoom; dy <= tileH - 4 * zoom; dy += 6 * zoom) {
                    ctx.fillStyle = tokens.primary;
                    ctx.fillRect(sx + dx, sy + dy, 1.5 * zoom, 1.5 * zoom);
                  }
                }
              }
            }
            ctx.restore();
          }

          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + halfW, sy + halfH);
          ctx.lineTo(sx, sy + tileH);
          ctx.lineTo(sx - halfW, sy + halfH);
          ctx.closePath();
          ctx.strokeStyle = tile.owner === 'player' ? '#4fb477' : '#22222c';
          ctx.lineWidth = tile.owner === 'player' ? 1.2 : 0.7;
          ctx.stroke();
        }

        // Outer map base slab on edge tiles (only for standalone city view; hidden when flush 3x3 region is active)
        if (!(regionEnabled && region) && (tile.col === gridSize - 1 || tile.row === gridSize - 1)) {
          const slab = 6 * zoom;
          if (tile.row === gridSize - 1) {
            ctx.beginPath();
            ctx.moveTo(sx - halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx, sy + tileH + slab);
            ctx.lineTo(sx - halfW, sy + halfH + slab);
            ctx.closePath();
            ctx.fillStyle = tile.isWater ? '#08151f' : '#141418';
            ctx.fill();
          }
          if (tile.col === gridSize - 1) {
            ctx.beginPath();
            ctx.moveTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx, sy + tileH + slab);
            ctx.lineTo(sx + halfW, sy + halfH + slab);
            ctx.closePath();
            ctx.fillStyle = tile.isWater ? '#061018' : '#0e0e12';
            ctx.fill();
          }
        }
      });

      // PASS A.5: Cached outer-only gang territory borders (drawn beneath vehicles, buildings, POIs & labels)
      if (showTerritories && territoryOverlay.edges.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';

        for (const edge of territoryOverlay.edges) {
          const sx = (edge.col - edge.row) * halfW + camX;
          const sy = (edge.col + edge.row) * halfH + camY;
          if (
            sx + tileW < -60 ||
            sx - tileW > viewW + 60 ||
            sy + tileH + 40 < -60 ||
            sy - 40 > viewH + 60
          ) {
            continue;
          }

          let x1 = sx;
          let y1 = sy;
          let x2 = sx + halfW;
          let y2 = sy + halfH;
          if (edge.side === 'bottom_right') {
            x1 = sx + halfW;
            y1 = sy + halfH;
            x2 = sx;
            y2 = sy + tileH;
          } else if (edge.side === 'bottom_left') {
            x1 = sx;
            y1 = sy + tileH;
            x2 = sx - halfW;
            y2 = sy + halfH;
          } else if (edge.side === 'top_left') {
            x1 = sx - halfW;
            y1 = sy + halfH;
            x2 = sx;
            y2 = sy;
          }

          if (edge.borderKind === 'blood') {
            bloodEdges.push({ x1: x1 - camX, y1: y1 - camY, x2: x2 - camX, y2: y2 - camY });
          } else if (edge.borderKind === 'contested') {
            ctx.setLineDash([4 * Math.max(0.7, zoom), 3 * Math.max(0.7, zoom)]);
            ctx.strokeStyle = '#d6a754';
            ctx.lineWidth = clamp(2.1 * zoom, 1.5, 3.1);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            // Solid outer perimeter line in primary hue
            ctx.strokeStyle = edge.primaryColor;
            ctx.globalAlpha = 0.86;
            ctx.lineWidth = clamp(1.9 * zoom, 1.35, 2.8);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();

            // Splinter/betrayal secondary/accent inner edge trim for lineage clarity
            if (edge.isSplinter && zoom >= 0.45) {
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              const cx = sx;
              const cy = sy + halfH;
              const pull = 0.2;
              ctx.strokeStyle = edge.trimColor;
              ctx.globalAlpha = edge.isFlippedBetrayal ? 0.92 : 0.78;
              ctx.lineWidth = clamp(1.2 * zoom, 0.9, 1.9);
              ctx.beginPath();
              ctx.moveTo(x1 + (cx - mx) * pull, y1 + (cy - my) * pull);
              ctx.lineTo(x2 + (cx - mx) * pull, y2 + (cy - my) * pull);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
          }
        }
        ctx.restore();
      }

      // PASS A.5: Skewed hard-edge directional ground shadows (fixed upper-left sun)
      // Baked onto groundCanvas after all ground/road/water tiles so tall towers cast
      // crisp shade across adjacent streets & neighboring pads while keeping cars & roofs readable!
      if (pixelLightingAo) {
        const shadowAlphaScale = isGridOut
          ? 0.65
          : timeOfDay === 'day'
            ? 1.0
            : timeOfDay === 'dusk'
              ? 0.92
              : 0.72;
        visitDiagonal((tile) => {
          if (tile.isRoad || (tile.isWater && !tile.bridgeOverWater) || tile.bridgeOverWater || tile.rail) return;
          if (BIOME_LOW_SHADOW_KEYS.has(tile.assetKey)) return;
          const asset = tileAssets.get(tile.id) ?? getAsset(tile.assetKey, tile.zoneType ?? tile.zone, tile.poiType ?? tile.landmark);
          const proc = asset.procedural;
          if (proc.shape === 'court' || proc.shape === 'park' || proc.shape === 'dock' || proc.shape === 'hill') {
            return;
          }
          const customImg = getLoadedAssetImage(asset.imageSrc);
          if (customImg && asset.category !== 'env') return;
          const sx = (tile.col - tile.row) * halfW + camX;
          const sy = (tile.col + tile.row) * halfH + camY;
          const wingScale = tile.isLotAnchor === false ? 0.72 : 1.0;
          const shapeMult =
            proc.shape === 'plaza'
              ? 0.48
              : proc.shape === 'gable'
                ? 0.68
                : proc.shape === 'courtyard'
                  ? 0.8
                  : proc.shape === 'warehouse'
                    ? 0.85
                    : 1.0;
          const isBiomeTall = BIOME_STRUCTURE_KEYS.has(tile.assetKey);
          const naturalShadowH = isBiomeTall
            ? getBiomeStructureShadowHeight(tile.assetKey, mixNaturalVar(tile.col, tile.row, tile.variant, 17))
            : null;
          if (naturalShadowH === 0) return;
          const wallPx = isBiomeTall
            ? naturalShadowH !== null
              ? naturalShadowH * zoom
              : tile.assetKey === 'env_water_tower'
                ? 18 * zoom
                : tile.assetKey === 'env_barn_silo'
                  ? 16 * zoom
                  : Math.max(6, tile.height * zoom * 0.72 * (proc.heightScale ?? 1))
            : Math.max(4, tile.height * zoom * 0.88 * (proc.heightScale ?? 1) * wingScale * shapeMult);
          const footprintRatio =
            proc.shape === 'warehouse' || proc.shape === 'plaza' || proc.shape === 'courtyard'
              ? 0.72
              : proc.shape === 'tower' || tile.assetKey === 'env_water_tower'
                ? 0.62
                : 0.66;
          drawSkewedGroundShadow(ctx, sx, sy, halfW, tileH, wallPx, footprintRatio, shadowAlphaScale);
        });
      }

      // PASS A.75: Baked isometric curved/straight rail tracks, trestles, grade crossings, raised station platforms & portal mouths
      crossingCoords = drawBakedRailAndPlatforms(
        ctx,
        tiles,
        railLine,
        gridSize,
        camX,
        camY,
        halfW,
        halfH,
        zoom,
        timeOfDay,
        visitDiagonal
      );
      if (cache) cache.crossingCoords = crossingCoords;

      // Split baked structures into Back (behind rail, drawn before train) & Front (foreground south/east + portal tops, drawn after train)
      const bBackBakeCtx = cache.buildingsBackCanvas.getContext('2d');
      const bFrontBakeCtx = cache.buildingsFrontCanvas.getContext('2d');
      const eBackBakeCtx = cache.emissiveBackCanvas ? cache.emissiveBackCanvas.getContext('2d') : null;
      const eFrontBakeCtx = cache.emissiveFrontCanvas ? cache.emissiveFrontCanvas.getContext('2d') : null;
      const isTileInFrontOfRail = (bc: number, br: number, isPortal: boolean): boolean => {
        if (isPortal) return true;
        if (railWaypoints.length === 0) return false;
        const bDiff = bc - br;
        const bSum = bc + br;
        for (let wi = 0; wi < railWaypoints.length; wi++) {
          const wp = railWaypoints[wi];
          if (Math.abs(wp.col - wp.row - bDiff) <= 1.25) {
            const dSum = bSum - (wp.col + wp.row);
            if (dSum > 0 && dSum <= 7.0) return true;
          }
        }
        return false;
      };

      // PASS B: Structures, POIs, props, upgrades, murals, ambush & player beacons
      visitDiagonal((tile) => {
        const inFrontOfRail = isTileInFrontOfRail(tile.col, tile.row, Boolean(tile.railPortal));
        if (inFrontOfRail && bFrontBakeCtx) {
          ctx = bFrontBakeCtx;
        } else if (bBackBakeCtx) {
          ctx = bBackBakeCtx;
        }
        const eBakeCtx = inFrontOfRail ? eFrontBakeCtx : eBackBakeCtx;
        const sx = (tile.col - tile.row) * halfW + camX;
        const sy = (tile.col + tile.row) * halfH + camY;

        if (tile.isRoad) {
          if (!tile.bridgeOverWater && settings.pixelArtRoads && zoom >= 0.54 && tile.propKeys?.length) {
            const leftR = getTile(tiles, tile.col - 1, tile.row, gridSize)?.isRoad ?? false;
            const rightR = getTile(tiles, tile.col + 1, tile.row, gridSize)?.isRoad ?? false;
            const upR = getTile(tiles, tile.col, tile.row - 1, gridSize)?.isRoad ?? false;
            const downR = getTile(tiles, tile.col, tile.row + 1, gridSize)?.isRoad ?? false;
            const propLod = tileW >= 56 ? 'near' : 'far';

            // Anchor road props onto an adjacent non-road sidewalk edge (fallback top corner)
            let anchorX = sx - halfW * 0.42;
            let anchorY = sy + halfH * 0.58;
            if (!upR) {
              anchorX = sx + halfW * 0.36;
              anchorY = sy + halfH * 0.52;
            } else if (!leftR) {
              anchorX = sx - halfW * 0.42;
              anchorY = sy + halfH * 0.58;
            } else if (!downR) {
              anchorX = sx - halfW * 0.38;
              anchorY = sy + halfH * 1.46;
            } else if (!rightR) {
              anchorX = sx + halfW * 0.38;
              anchorY = sy + halfH * 1.46;
            }

            for (const pk of tile.propKeys) {
              if (pk === 'prop_streetlight') {
                const mode: LampLightMode = isGridOut
                  ? 'blackout'
                  : timeOfDay === 'night'
                    ? 'night'
                    : timeOfDay === 'dusk'
                      ? 'dusk'
                      : 'day';
                const spr = getPixelStreetlightSprite(mode, propLod);
                const sw = Math.max(4, Math.round(7.5 * zoom));
                const sh = Math.max(8, Math.round(14 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(anchorX - sw * 0.4), Math.round(anchorY - sh), sw, sh);
                ctx.restore();
                if (mode === 'night' || mode === 'dusk') {
                  lampGlowCoords.push({
                    sx: anchorX - camX + sw * 0.25,
                    sy: anchorY - sh * 0.76 - camY,
                  });
                }
              } else if (pk === 'prop_hydrant') {
                const spr = getPixelHydrantSprite(propLod);
                const sw = Math.max(3, Math.round(5.2 * zoom));
                const sh = Math.max(4, Math.round(6.5 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(anchorX - sw * 0.5), Math.round(anchorY - sh), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_dumpster') {
                const spr = getPixelDumpsterSprite(propLod);
                const sw = Math.max(6, Math.round(9.5 * zoom));
                const sh = Math.max(5, Math.round(8 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(anchorX - sw * 0.5), Math.round(anchorY - sh * 0.85), sw, sh);
                ctx.restore();
              }
            }
          }
          return;
        }
        if (tile.isWater && !tile.bridgeOverWater) {
          return;
        }
        // Keep rail corridor tiles clear of buildings, and bake brick arch portals strictly onto Front layer over train
        if (tile.rail) {
          if (tile.railPortal && bFrontBakeCtx) {
            drawBrickPortalArchTop(bFrontBakeCtx, tile, camX, camY, halfW, halfH, zoom, timeOfDay);
          }
          return;
        }

        const asset = tileAssets.get(tile.id) ?? getAsset(tile.assetKey, tile.zoneType ?? tile.zone, tile.poiType ?? tile.landmark);
        const proc = asset.procedural;
        const ownerGangId = tile.turfOwnerId ?? tile.gangId;
        const gang = ownerGangId ? gangMap.get(ownerGangId) : undefined;
        const poi = tile.poiType ?? tile.landmark;

        const lotScale = (tile.lotWidth ?? 1) > 1 || (tile.lotHeight ?? 1) > 1 ? 1.08 : 1.0;
        const wingHeightScale = tile.isLotAnchor === false ? 0.72 : 1.0;
        const bw = tileW * 0.32 * lotScale;
        const bh = tileH * 0.32 * lotScale;
        const cy = sy + halfH + 2 * zoom;
        const h = Math.max(
          2,
          tile.height * zoom * 0.88 * (proc.heightScale ?? 1) * wingHeightScale
        );

        const topCol = tile.owner === 'player' ? '#244a34' : proc.topColor;
        const leftCol = tile.owner === 'player' ? '#193324' : proc.leftColor;
        const rightCol = tile.owner === 'player' ? '#13261b' : proc.rightColor;
        const roofStroke =
          tile.owner === 'player'
            ? '#58c083'
            : showTerritories && gang
              ? getGangTurfVisualTokens(gang).roofStroke
              : proc.strokeColor;

        const customImg = getLoadedAssetImage(asset.imageSrc);
        let pixelRoofCrownY: number | null = null;
        let pixelRoofTopY: number | null = null;

        if (customImg && asset.category !== 'env') {
          const sprW = tileW * 0.95;
          const sprH = sprW * (customImg.naturalHeight / Math.max(1, customImg.naturalWidth));
          const anchorX = asset.spriteAnchor?.x ?? 0.5;
          const anchorY = asset.spriteAnchor?.y ?? 0.82;
          ctx.drawImage(customImg, sx - sprW * anchorX, cy - sprH * anchorY, sprW, sprH);
        } else if (settings.pixelArtRoads && BIOME_STRUCTURE_KEYS.has(tile.assetKey)) {
          const propLod = tileW >= 56 ? 'near' : 'far';
          const turfTokens = gang ? getGangTurfVisualTokens(gang) : null;
          const showTurfFlag = Boolean(
            gang &&
            tile.owner !== 'player' &&
            (showTerritories || poi === 'stash_house' || (tile.col + tile.row) % 5 === 0)
          );
          const spr = getBiomeStructureSprite(tile.assetKey, {
            variant: mixNaturalVar(tile.col, tile.row, tile.variant, 17),
            lod: propLod,
            timeOfDay,
            blackout: isGridOut,
            lightingAo: pixelLightingAo,
            isPlayerOwned: tile.owner === 'player',
            gangPrimary: gang?.color ?? null,
            gangSecondary: turfTokens?.secondary ?? gang?.color ?? null,
            showTurfFlag,
          });
          const dx0 = Math.round(sx - halfW);
          const dx1 = Math.round(sx + halfW);
          const dw = Math.max(1, dx1 - dx0);
          const dh = Math.max(1, Math.round((tileH * spr.totalH) / spr.baseH));
          const dy0 = Math.round(sy + tileH - dh);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(spr.canvas, dx0, dy0, dw, dh);
          ctx.restore();
          if (eBakeCtx && spr.emissiveCanvas) {
            eBakeCtx.save();
            eBakeCtx.imageSmoothingEnabled = false;
            eBakeCtx.drawImage(spr.emissiveCanvas, dx0, dy0, dw, dh);
            eBakeCtx.restore();
          }
          pixelRoofCrownY = dy0 + (dh * spr.roofCrownPx) / spr.totalH;
          pixelRoofTopY = dy0 + (dh * spr.roofTopPx) / spr.totalH;
        } else if (proc.shape === 'court') {
          if (settings.pixelArtRoads) {
            const courtLod = tileW >= 56 ? 'near' : 'far';
            const spr = getPixelCourtSprite(Math.abs(tile.col + tile.row), courtLod);
            const baseSprH = courtLod === 'near' ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
            const sprH = courtLod === 'near' ? PIXEL_COURT_NEAR_H : PIXEL_COURT_FAR_H;
            const dx0 = Math.round(sx - halfW);
            const dx1 = Math.round(sx + halfW);
            const dw = Math.max(1, dx1 - dx0);
            const dh = Math.max(1, Math.round((tileH * sprH) / baseSprH));
            const dy0 = Math.round(sy + tileH - dh);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(spr, dx0, dy0, dw, dh);
            ctx.restore();
          } else {
            ctx.fillStyle = proc.topColor;
            ctx.beginPath();
            ctx.moveTo(sx, sy + 5 * zoom);
            ctx.lineTo(sx + halfW * 0.72, sy + halfH);
            ctx.lineTo(sx, sy + tileH - 5 * zoom);
            ctx.lineTo(sx - halfW * 0.72, sy + halfH);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#d8d4c8';
            ctx.lineWidth = 0.85;
            ctx.stroke();
            ctx.fillStyle = proc.accentColor ?? '#c8963e';
            ctx.fillRect(sx - 9 * zoom, sy + halfH - 5 * zoom, 2 * zoom, 5 * zoom);
            ctx.fillRect(sx + 7 * zoom, sy + halfH - 1 * zoom, 2 * zoom, 5 * zoom);
          }
        } else if (proc.shape === 'park' || proc.shape === 'hill') {
          if (settings.pixelArtRoads) {
            const propLod = tileW >= 56 ? 'near' : 'far';
            const dx0 = Math.round(sx - halfW);
            const dx1 = Math.round(sx + halfW);
            const dw = Math.max(1, dx1 - dx0);
            const baseSprH = propLod === 'near' ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
            if (proc.shape === 'hill' || tile.assetKey === 'env_greenbelt_hill') {
              const sprite = getPixelHillSprite({
                variant: mixNaturalVar(tile.col, tile.row, tile.variant, 23),
                lod: propLod,
                cityBiome: cityBiome ?? 'temperate',
              });
              const sprH = propLod === 'near' ? PIXEL_HILL_NEAR_H : PIXEL_HILL_FAR_H;
              const dh = Math.max(1, Math.round((tileH * sprH) / baseSprH));
              const dy0 = Math.round(sy + tileH - dh);
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(sprite, dx0, dy0, dw, dh);
              ctx.restore();
            } else if (tile.assetKey === 'env_park_lot') {
              const sprite = getPixelVacantPropSprite({
                variant: mixNaturalVar(tile.col, tile.row, tile.variant, 31),
                lod: propLod,
              });
              const sprH = propLod === 'near' ? PIXEL_VACANT_PROP_NEAR_H : PIXEL_VACANT_PROP_FAR_H;
              const dh = Math.max(1, Math.round((tileH * sprH) / baseSprH));
              const dy0 = Math.round(sy + tileH - dh);
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(sprite, dx0, dy0, dw, dh);
              ctx.restore();
            } else {
              const sprite = getPixelTreeClusterSprite({
                variant: mixNaturalVar(tile.col, tile.row, tile.variant, 41),
                lod: propLod,
                hasBench: Boolean(tile.propKeys?.includes('prop_bench')),
                cityBiome: cityBiome ?? 'temperate',
              });
              const sprH = propLod === 'near' ? PIXEL_TREE_NEAR_H : PIXEL_TREE_FAR_H;
              const dh = Math.max(1, Math.round((tileH * sprH) / baseSprH));
              const dy0 = Math.round(sy + tileH - dh);
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(sprite, dx0, dy0, dw, dh);
              ctx.restore();
            }
          } else if (proc.shape === 'hill') {
            drawBox(ctx, sx, cy, bw * 0.95, bh * 0.95, Math.max(3, h * 0.38), proc.topColor, proc.leftColor, proc.rightColor, proc.strokeColor, 0.7);
          } else {
            ctx.fillStyle = '#1f422d';
            ctx.fillRect(sx - 8 * zoom, sy + halfH - 5 * zoom, 5.5 * zoom, 5.5 * zoom);
            ctx.fillRect(sx + 4 * zoom, sy + halfH - 2 * zoom, 4.5 * zoom, 4.5 * zoom);
            ctx.fillStyle = '#2e6141';
            ctx.fillRect(sx - 7 * zoom, sy + halfH - 6 * zoom, 4 * zoom, 3 * zoom);
          }
        } else if (proc.shape === 'dock') {
          if (settings.pixelArtRoads) {
            const dockLod = tileW >= 56 ? 'near' : 'far';
            const spr = getPixelDockSprite({
              variant: Math.abs(tile.col * 7 + tile.row * 11) & 3,
              lod: dockLod,
              isCargoPier: asset.key === 'poi_dock_pier',
              timeOfDay,
              blackout: isGridOut,
            });
            const lift = 2 * zoom;
            const topPadPx = Math.round((tileH * spr.topPad) / spr.baseH);
            const dx0 = Math.round(sx - halfW);
            const dy0 = Math.round(sy - lift - topPadPx);
            const dx1 = Math.round(sx + halfW);
            const dw = Math.max(1, dx1 - dx0);
            const dh = Math.max(1, Math.round((tileH * spr.totalH) / spr.baseH));
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(spr.canvas, dx0, dy0, dw, dh);
            ctx.restore();
            if (eBakeCtx && spr.emissiveCanvas) {
              eBakeCtx.save();
              eBakeCtx.imageSmoothingEnabled = false;
              eBakeCtx.drawImage(spr.emissiveCanvas, dx0, dy0, dw, dh);
              eBakeCtx.restore();
            }
          } else {
            drawBox(ctx, sx, cy, bw * 1.02, bh * 1.02, 3.5 * zoom, proc.topColor, proc.leftColor, proc.rightColor, proc.strokeColor, 0.85);
            // Mooring bollards
            ctx.fillStyle = proc.accentColor ?? '#c8963e';
            ctx.fillRect(sx - bw * 0.7, cy - 4 * zoom, 2 * zoom, 2 * zoom);
            ctx.fillRect(sx + bw * 0.6, cy - 4 * zoom, 2 * zoom, 2 * zoom);
          }
        } else if (settings.pixelArtRoads) {
          const bLod = tileW >= 56 ? 'near' : 'far';
          const baseUnits = tile.height * 0.88 * (proc.heightScale ?? 1) * wingHeightScale;
          const shapeMult =
            proc.shape === 'plaza'
              ? 0.48
              : proc.shape === 'gable'
                ? 0.68
                : proc.shape === 'courtyard'
                  ? 0.8
                  : proc.shape === 'warehouse'
                    ? 0.85
                    : 1.0;
          const rawUnits = Math.max(6, Math.min(48, baseUnits * shapeMult));
          const heightUnits = Math.max(6, Math.min(48, Math.round(rawUnits / 2) * 2));
          const turfTokens = gang ? getGangTurfVisualTokens(gang) : null;
          const showTurfFlag = Boolean(
            gang &&
            tile.owner !== 'player' &&
            (showTerritories || poi === 'stash_house' || (tile.col + tile.row) % 5 === 0)
          );
          const memRec = memorialMap.get(tile.id);
          const memorialColor = memRec
            ? memRec.gangColor ??
              (memRec.deceasedRole === 'player_family'
                ? '#4fb477'
                : memRec.deceasedRole === 'crew'
                  ? '#6fa2d4'
                  : '#d6a754')
            : null;
          const spr = getPixelBuildingSprite({
            assetKey: asset.key,
            shape: proc.shape,
            zone: tile.zoneType ?? tile.zone,
            poi,
            cityBiome: cityBiome ?? 'temperate',
            heightUnits,
            lotScale,
            variant: tile.variant & 3,
            timeOfDay,
            blackout: isGridOut,
            isPlayerOwned: tile.owner === 'player',
            upgradeLevel: tile.upgradeLevel,
            isFront: tile.isFront,
            isHome: tile.isHome,
            hasGraffiti: tile.hasGraffiti,
            gangPrimary: gang?.color ?? null,
            gangSecondary: turfTokens?.secondary ?? gang?.color ?? null,
            showTurfFlag,
            hasMemorial: Boolean(memRec),
            memorialColor,
            lightingAo: pixelLightingAo,
            lod: bLod,
          });
          const dx0 = Math.round(sx - halfW);
          const dx1 = Math.round(sx + halfW);
          const dw = Math.max(1, dx1 - dx0);
          const dh = Math.max(1, Math.round((tileH * spr.totalH) / spr.baseH));
          const dy0 = Math.round(sy + tileH - dh);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(spr.canvas, dx0, dy0, dw, dh);
          ctx.restore();
          if (eBakeCtx && spr.emissiveCanvas) {
            eBakeCtx.save();
            eBakeCtx.imageSmoothingEnabled = false;
            eBakeCtx.drawImage(spr.emissiveCanvas, dx0, dy0, dw, dh);
            eBakeCtx.restore();
          }
          pixelRoofCrownY = dy0 + (dh * spr.roofCrownPx) / spr.totalH;
          pixelRoofTopY = dy0 + (dh * spr.roofTopPx) / spr.totalH;
        } else if (proc.shape === 'gable') {
          drawBox(ctx, sx, cy, bw * 0.86, bh * 0.86, h * 0.68, topCol, leftCol, rightCol, roofStroke, 0.9);
          ctx.beginPath();
          ctx.moveTo(sx, cy - h * 0.68 - bh * 1.05);
          ctx.lineTo(sx + bw * 0.88, cy - h * 0.68);
          ctx.lineTo(sx - bw * 0.88, cy - h * 0.68);
          ctx.closePath();
          ctx.fillStyle = tile.owner === 'player' ? '#2e8b57' : proc.leftColor;
          ctx.fill();
          ctx.strokeStyle = proc.strokeColor;
          ctx.lineWidth = 0.75;
          ctx.stroke();
          if (poi === 'mansion') {
            ctx.fillStyle = '#3b8fb8';
            ctx.fillRect(sx - 5.5 * zoom, cy + 1 * zoom, 11 * zoom, 3.5 * zoom);
          }
        } else if (proc.shape === 'courtyard') {
          drawBox(ctx, sx, cy, bw * 0.98, bh * 0.98, h * 0.8, topCol, leftCol, rightCol, roofStroke, 0.9);
          // Open concrete interior courtyard cutout
          ctx.beginPath();
          ctx.moveTo(sx, cy - h * 0.8 - bh * 0.45);
          ctx.lineTo(sx + bw * 0.45, cy - h * 0.8);
          ctx.lineTo(sx, cy - h * 0.8 + bh * 0.45);
          ctx.lineTo(sx - bw * 0.45, cy - h * 0.8);
          ctx.closePath();
          ctx.fillStyle = '#18181f';
          ctx.fill();
        } else if (proc.shape === 'plaza') {
          drawBox(ctx, sx, cy, bw * 1.04, bh * 1.04, Math.max(4, h * 0.45), topCol, leftCol, rightCol, roofStroke, 0.9);
          if (poi === 'gas_station' || poi === 'transit_hub') {
            // Canopy stripe / rail deck band
            ctx.fillStyle = proc.accentColor ?? '#6fa2d4';
            ctx.fillRect(sx - bw * 0.65, cy - h * 0.45 - 1.5 * zoom, bw * 1.3, 2 * zoom);
          }
        } else if (proc.shape === 'tower') {
          drawBox(ctx, sx, cy, bw * 0.94, bh * 0.94, h, topCol, leftCol, rightCol, roofStroke, 0.9);
          // Stepped penthouse crown
          drawBox(
            ctx,
            sx,
            cy - h,
            bw * 0.56,
            bh * 0.56,
            Math.max(4, h * 0.22),
            topCol,
            leftCol,
            rightCol,
            proc.accentColor ?? roofStroke,
            0.7
          );
          if (zoom >= 0.52 && !isGridOut) {
            const rows = Math.max(2, Math.floor(h / (6 * zoom)));
            for (let wy = 0; wy < rows; wy++) {
              const py = cy - h + (4 + wy * 5.2) * zoom;
              if (py < cy - 2) {
                ctx.fillStyle =
                  wy % 2 === 0 ? 'rgba(138, 178, 218, 0.42)' : 'rgba(216, 212, 200, 0.28)';
                ctx.fillRect(sx - bw * 0.64, py, 2.2 * zoom, 1.8 * zoom);
                ctx.fillRect(sx + bw * 0.28, py + 0.8 * zoom, 2.2 * zoom, 1.8 * zoom);
              }
            }
          }
        } else if (proc.shape === 'warehouse') {
          drawBox(ctx, sx, cy, bw * 1.05, bh * 1.05, h * 0.85, topCol, leftCol, rightCol, roofStroke, 0.85);
          if (zoom >= 0.55) {
            // Loading bay door
            ctx.fillStyle = proc.accentColor ?? '#c8723e';
            ctx.fillRect(sx - bw * 0.5, cy - 3.5 * zoom, 5 * zoom, 3.5 * zoom);
          }
        } else {
          drawBox(ctx, sx, cy, bw, bh, h, topCol, leftCol, rightCol, roofStroke, tile.owner === 'player' || poi ? 1.15 : 0.75);
        }

        const effH = pixelRoofCrownY !== null ? Math.max(4, cy - pixelRoofCrownY) : h;

        // Urban & rural clutter props
        if (zoom >= 0.54 && tile.propKeys) {
          const propLod = tileW >= 56 ? 'near' : 'far';
          const tileSeed = Math.abs(tile.col * 11 + tile.row * 17 + tile.variant);
          for (const pk of tile.propKeys) {
            if (pk === 'prop_tree') {
              if (settings.pixelArtRoads) {
                if (proc.shape !== 'park' && proc.shape !== 'hill') {
                  const treeVar = mixNaturalVar(tile.col, tile.row, tile.variant, 53) % 12;
                  const spr = getPixelMiniTreeSprite({
                    variant: treeVar,
                    lod: propLod,
                    cityBiome: cityBiome ?? 'temperate',
                  });
                  const tw = Math.max(5, Math.round(10.5 * zoom));
                  const th = Math.max(6, Math.round(12.4 * zoom));
                  const sideMode = tileSeed % 3;
                  const offsetX = sideMode === 0 ? bw * 0.62 : sideMode === 1 ? -bw * 1.18 : -bw * 0.92;
                  const offsetY = sideMode === 0 ? 2.2 * zoom : sideMode === 1 ? 1.2 * zoom : 2.6 * zoom;
                  ctx.save();
                  ctx.imageSmoothingEnabled = false;
                  ctx.drawImage(spr, Math.round(sx + offsetX), Math.round(cy - th + offsetY), tw, th);
                  ctx.restore();
                }
              } else {
                ctx.fillStyle = '#244f34';
                ctx.fillRect(sx - bw * 1.05, cy - 3.5 * zoom, 3.6 * zoom, 3.6 * zoom);
                ctx.fillStyle = '#336e49';
                ctx.fillRect(sx - bw * 1.0, cy - 4.8 * zoom, 2.6 * zoom, 2.2 * zoom);
              }
            } else if (pk === 'prop_smokestack') {
              if (settings.pixelArtRoads) {
                const spr = getPixelSmokestackSprite(propLod);
                const sw = Math.max(3, Math.round(6 * zoom));
                const sh = Math.max(8, Math.round(14.5 * zoom));
                const stackBaseY = pixelRoofCrownY ?? cy - h;
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx + bw * 0.25), Math.round(stackBaseY - sh * 0.72), sw, sh);
                ctx.restore();
              } else {
                const stackX = sx + bw * 0.4;
                const stackTop = cy - h - 9 * zoom;
                ctx.fillStyle = '#3c3636';
                ctx.fillRect(stackX, stackTop, 2.8 * zoom, 9 * zoom);
              }
              smokeCoords.push({ sx: sx - camX, cy: cy - camY, h: effH, bw });
            } else if (pk === 'prop_shipping_container') {
              if (settings.pixelArtRoads) {
                const spr = getPixelContainerSprite(Math.abs(tile.col * 3 + tile.row * 7), propLod);
                const sw = Math.max(6, Math.round(12 * zoom));
                const sh = Math.max(5, Math.round(9.5 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx - bw * 0.95), Math.round(cy - sh * 0.55), sw, sh);
                ctx.restore();
              } else {
                ctx.fillStyle = '#2e5778';
                ctx.fillRect(sx - bw * 0.8, cy + 0.5 * zoom, 7 * zoom, 3.2 * zoom);
              }
            } else if (settings.pixelArtRoads) {
              if (pk === 'prop_fence_wood') {
                const spr = getPixelWoodFenceSprite(propLod);
                const sw = Math.max(6, Math.round(11.5 * zoom));
                const sh = Math.max(4, Math.round(7.5 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx - bw * 1.18), Math.round(cy - sh * 0.55), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_fence_chain') {
                const spr = getPixelChainFenceSprite(propLod);
                const sw = Math.max(6, Math.round(11.5 * zoom));
                const sh = Math.max(4, Math.round(8 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx + bw * 0.32), Math.round(cy - sh * 0.58), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_propane_tank') {
                const spr = getPixelPropaneTankSprite(propLod);
                const sw = Math.max(5, Math.round(9 * zoom));
                const sh = Math.max(4, Math.round(7 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx + bw * 0.38), Math.round(cy - sh * 0.52), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_roadside_sign') {
                const spr = getPixelRoadsideSignSprite(tileSeed, propLod);
                const sw = Math.max(4, Math.round(8 * zoom));
                const sh = Math.max(6, Math.round(10.5 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx - bw * 1.05), Math.round(cy - sh * 0.7), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_hay_bale') {
                const spr = getPixelHayBaleSprite(propLod);
                const sw = Math.max(5, Math.round(9 * zoom));
                const sh = Math.max(4, Math.round(6.5 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx + bw * 0.25), Math.round(cy - sh * 0.45), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_rusted_wreck') {
                const spr = getPixelRustedWreckSprite(tileSeed, propLod);
                const sw = Math.max(6, Math.round(12 * zoom));
                const sh = Math.max(4, Math.round(8 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx - bw * 0.85), Math.round(cy - sh * 0.48), sw, sh);
                ctx.restore();
              } else if (pk === 'prop_utility_pole') {
                const spr = getPixelUtilityPoleSprite(propLod);
                const sw = Math.max(4, Math.round(7.5 * zoom));
                const sh = Math.max(8, Math.round(16 * zoom));
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(spr, Math.round(sx - bw * 1.24), Math.round(cy - sh * 0.84), sw, sh);
                ctx.restore();
              }
            }
          }
        }

        // District & landmark visual accents
        if (zoom >= 0.58 && proc.shape !== 'court' && proc.shape !== 'park') {
          if (!settings.pixelArtRoads && tile.hasGraffiti && gang) {
            ctx.fillStyle = gang.color;
            ctx.fillRect(sx - bw * 0.68, cy - 4.5 * zoom, 3.6 * zoom, 1.8 * zoom);
          }

          if (poi === 'barber') {
            barberCoords.push({ sx: sx - camX, cy: cy - camY, h: effH, bw });
          } else if (poi === 'clinic') {
            if (!settings.pixelArtRoads) {
              ctx.fillStyle = '#e05a5a';
              ctx.fillRect(sx - 1 * zoom, cy - h - 4 * zoom, 2 * zoom, 4.5 * zoom);
              ctx.fillRect(sx - 2.3 * zoom, cy - h - 2.8 * zoom, 4.6 * zoom, 2 * zoom);
            }
          } else if (poi === 'precinct' || (policeSweepActive && tile.zone === 'downtown' && tile.variant === 0)) {
            precinctCoords.push({ sx: sx - camX, cy: cy - camY, h: pixelRoofCrownY !== null ? effH / 1.2 : h });
          }

          // Owned property upgrades
          if (tile.owner === 'player') {
            if (!settings.pixelArtRoads && tile.upgradeLevel >= 1) {
              ctx.fillStyle = '#9aa1ad';
              ctx.fillRect(sx - 2 * zoom, cy - 4 * zoom, 2.8 * zoom, 3.8 * zoom);
            }
            if (tile.upgradeLevel >= 2) {
              upgradePulseCoords.push({ sx: sx - camX, cy: cy - camY, h: effH, bw });
            }
            if (!settings.pixelArtRoads && tile.upgradeLevel >= 3) {
              ctx.strokeStyle = '#d8d4c8';
              ctx.lineWidth = 0.9;
              ctx.strokeRect(sx - bw * 0.85, cy - 2 * zoom, bw * 1.7, 2.8 * zoom);
            }
            if (!settings.pixelArtRoads && tile.isFront) {
              ctx.fillStyle = '#6fa2d4';
              ctx.fillRect(sx - bw * 0.42, cy - h - 2.2 * zoom, bw * 0.84, 2 * zoom);
            }
          }

          if (gang?.cavalryActive) {
            cavalryCoords.push({ sx: sx - camX, cy: cy - camY, h: effH, bw });
          }
        }

        // Crisp roof tag for POIs & Home
        const shortTag = tile.isHome ? 'HOME' : proc.tag ?? null;
        if (shortTag && zoom >= 0.45) {
          ctx.font = `bold ${Math.max(7.5, Math.round(8.2 * zoom))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.fillStyle = tile.isHome ? '#75b890' : proc.accentColor ?? '#ecebe4';
          const tagY =
            proc.shape === 'court' || proc.shape === 'park' || proc.shape === 'dock'
              ? sy + halfH - 7 * zoom
              : pixelRoofTopY !== null
                ? pixelRoofTopY - 4 * zoom
                : cy - h * (proc.shape === 'tower' ? 1.24 : 1.0) - 4 * zoom;
          ctx.fillText(shortTag, sx, tagY);
        }

        // Record memorial candle & crisis hotspots for animated overlay pass
        if (memorialMap.has(tile.id)) {
          memorialCoords.push({ sx: sx - camX, cy: cy - camY, bw });
        }
        if (
          (crisisKind === 'riot' || crisisKind === 'armageddon' || crisisKind === 'asteroid') &&
          (tile.zone === 'commercial' || tile.zone === 'hood' || tile.zone === 'projects') &&
          (tile.col * 7 + tile.row * 13) % (crisisKind === 'asteroid' ? 5 : crisisKind === 'armageddon' ? 6 : 11) === 0
        ) {
          fireCoords.push({ sx: sx - camX, cy: cy - camY, h: effH, bw });
        }

      });

      if (bFrontBakeCtx) ctx = bFrontBakeCtx;
      // Macro District Floating Labels when zoomed out or comfortably framed
      if (districts.length > 0 && zoom <= 0.92) {
        ctx.font = `600 ${clamp(Math.round(9.5 * zoom + 2), 8, 12)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const d of districts) {
          if (d.tileCount < 8) continue;
          const cc = (d.bounds.minCol + d.bounds.maxCol) / 2;
          const rr = (d.bounds.minRow + d.bounds.maxRow) / 2;
          const dx = (cc - rr) * halfW + camX;
          const dy = (cc + rr) * halfH + camY - 10 * zoom;
          if (dx < -40 || dx > viewW + 40 || dy < -20 || dy > viewH + 20) continue;
          const txt = d.name.toUpperCase();
          const metrics = ctx.measureText(txt);
          const pw = metrics.width + 10;
          ctx.fillStyle = 'rgba(10, 10, 12, 0.72)';
          ctx.fillRect(dx - pw / 2, dy - 7, pw, 14);
          ctx.fillStyle = 'rgba(236, 235, 228, 0.78)';
          ctx.fillText(txt, dx, dy);
        }
        ctx.textBaseline = 'alphabetic';
      }

      // Subtle non-blocking floating set labels over each gang/set's largest contiguous cluster (when overlay ON)
      if (showTerritories && territoryOverlay.labels.length > 0 && zoom >= 0.36 && zoom <= 1.38) {
        const fadeIn = clamp((zoom - 0.36) / 0.14, 0, 1);
        const fadeOut = clamp((1.38 - zoom) / 0.25, 0, 1);
        const labelAlpha = fadeIn * fadeOut * 0.88;
        if (labelAlpha > 0.05) {
          ctx.save();
          ctx.globalAlpha = labelAlpha;
          const fontSize = clamp(Math.round(8.5 * zoom + 2.5), 8, 12);
          ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const lbl of territoryOverlay.labels) {
            if (lbl.tileCount < 2 && zoom < 0.65) continue;
            const lx = (lbl.centerCol - lbl.centerRow) * halfW + camX;
            const ly = (lbl.centerCol + lbl.centerRow) * halfH + camY - 18 * zoom;
            if (lx < -50 || lx > viewW + 50 || ly < -24 || ly > viewH + 24) continue;
            const txt = lbl.isSplinter ? `${lbl.tag}*` : lbl.tag;
            const tw = ctx.measureText(txt).width;
            const pw = tw + 13;
            const ph = fontSize + 5;
            ctx.fillStyle = 'rgba(10, 10, 12, 0.62)';
            ctx.fillRect(lx - pw / 2, ly - ph / 2, pw, ph);
            // Two-tone left lineage bar (primary + mutated trim)
            ctx.fillStyle = lbl.primaryColor;
            ctx.fillRect(lx - pw / 2, ly - ph / 2, 2.5, ph / 2);
            ctx.fillStyle = lbl.isFlippedBetrayal ? lbl.accentColor : lbl.secondaryColor;
            ctx.fillRect(lx - pw / 2, ly, 2.5, ph / 2);
            ctx.strokeStyle = lbl.isFlippedBetrayal ? lbl.accentColor : lbl.primaryColor;
            ctx.lineWidth = 0.9;
            ctx.strokeRect(lx - pw / 2, ly - ph / 2, pw, ph);
            ctx.fillStyle = '#ecebe4';
            ctx.fillText(txt, lx + 1.5, ly + 0.5);
          }
          ctx.textBaseline = 'alphabetic';
          ctx.restore();
        }
      }
      } // end if (needsBake && cache)

      // Restore screen context & coordinates for blazing-fast blitted frame!
      ctx = screenCtx;
      camX = screenCamX;
      camY = screenCamY;
      viewW = rect.width;
      viewH = rect.height;

      if (cache) {
        const cacheZoomScale = cache.bakedZoom > 0 ? zoom / cache.bakedZoom : 1;
        const drawX = camX - cache.originX * cacheZoomScale;
        const drawY = camY - cache.originY * cacheZoomScale;

        // 1. BLIT cached ground, roads, lamp glows, lots & static borders
        ctx.save();
        if (settings.pixelArtRoads) {
          ctx.imageSmoothingEnabled = false;
        }
        ctx.drawImage(
          cache.groundCanvas,
          drawX,
          drawY,
          cache.logicalW * cacheZoomScale,
          cache.logicalH * cacheZoomScale
        );
        ctx.restore();

        // 2. Dynamic ground overlays (water shimmer, blood war dashes, hover, player pulse, ambient cars)
        if (zoom >= 0.44 && cache.waterCoords.length > 0) {
          if (settings.pixelArtRoads) {
            const pStep = Math.max(1, Math.round(zoom * 1.35));
            for (let i = 0; i < cache.waterCoords.length; i++) {
              const w = cache.waterCoords[i];
              const sx = (w.col - w.row) * halfW + camX;
              const sy = (w.col + w.row) * halfH + camY;
              if (sx + tileW < -40 || sx - tileW > viewW + 40 || sy + tileH < -40 || sy > viewH + 40) continue;
              const phase = Math.sin(now * 0.002 + w.col * 0.9 + w.row * 0.7);
              if (phase <= -0.15) continue;
              const alpha = 0.14 + 0.12 * Math.max(0, phase);
              ctx.fillStyle = `rgba(116, 178, 224, ${alpha.toFixed(2)})`;
              const gx1 = Math.round(sx - 6 * zoom);
              const gy1 = Math.round(sy + halfH - 2 * zoom);
              ctx.fillRect(gx1, gy1, pStep * 2, pStep);
              ctx.fillRect(gx1 + pStep * 2, gy1 + pStep, pStep * 2, pStep);
              const gx2 = Math.round(sx + 2 * zoom);
              const gy2 = Math.round(sy + halfH + 2 * zoom);
              ctx.fillRect(gx2, gy2, pStep * 2, pStep);
            }
          } else {
            ctx.lineWidth = Math.max(0.8, zoom * 1.0);
            for (let i = 0; i < cache.waterCoords.length; i++) {
              const w = cache.waterCoords[i];
              const sx = (w.col - w.row) * halfW + camX;
              const sy = (w.col + w.row) * halfH + camY;
              if (sx + tileW < -40 || sx - tileW > viewW + 40 || sy + tileH < -40 || sy > viewH + 40) continue;
              const wave = Math.sin(now * 0.0022 + w.col * 0.8 + w.row * 0.65);
              ctx.strokeStyle = `rgba(128, 186, 232, ${0.14 + 0.08 * wave})`;
              ctx.beginPath();
              ctx.moveTo(sx - 9 * zoom, sy + halfH - 2 * zoom);
              ctx.lineTo(sx + 2 * zoom, sy + halfH + 3 * zoom);
              ctx.moveTo(sx - 2 * zoom, sy + halfH + 4 * zoom);
              ctx.lineTo(sx + 9 * zoom, sy + halfH - 1 * zoom);
              ctx.stroke();
            }
          }
        }

        if (showTerritories && cache.bloodEdges.length > 0) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.setLineDash([4.5 * Math.max(0.75, zoom), 3.5 * Math.max(0.75, zoom)]);
          ctx.lineDashOffset = -(now * 0.018) % 16;
          ctx.strokeStyle = `rgba(229, 72, 72, ${0.72 + pulse * 0.28})`;
          ctx.lineWidth = clamp(2.6 * zoom, 2.0, 4.0);
          ctx.beginPath();
          for (const e of cache.bloodEdges) {
            ctx.moveTo(e.x1 * cacheZoomScale + camX, e.y1 * cacheZoomScale + camY);
            ctx.lineTo(e.x2 * cacheZoomScale + camX, e.y2 * cacheZoomScale + camY);
          }
          ctx.stroke();
          ctx.restore();
        }

        if (!showcaseMode && hoverTileRef.current) {
          const ht = tileById.get(hoverTileRef.current);
          if (ht) {
            const sx = (ht.col - ht.row) * halfW + camX;
            const sy = (ht.col + ht.row) * halfH + camY;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx - halfW, sy + halfH);
            ctx.closePath();
            ctx.strokeStyle = ht.isWater ? '#6fa2d4' : '#5a5a6e';
            ctx.lineWidth = ht.isWater ? 1.0 : 0.9;
            ctx.stroke();
          }
        }

        if (!showcaseMode && selectedTileId) {
          const st = tileById.get(selectedTileId);
          if (st) {
            const lift = st.bridgeOverWater ? 3 * zoom : 0;
            const sx = (st.col - st.row) * halfW + camX;
            const sy = (st.col + st.row) * halfH + camY - lift;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx - halfW, sy + halfH);
            ctx.closePath();
            ctx.strokeStyle = '#ecebe4';
            ctx.lineWidth = st.isWater || st.bridgeOverWater ? 1.6 : st.isRoad ? 1.5 : 1.8;
            ctx.stroke();
          }
        }

        if (pendingAmbush) {
          const sx = (pendingAmbush.col - pendingAmbush.row) * halfW + camX;
          const sy = (pendingAmbush.col + pendingAmbush.row) * halfH + camY;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + halfW, sy + halfH);
          ctx.lineTo(sx, sy + tileH);
          ctx.lineTo(sx - halfW, sy + halfH);
          ctx.closePath();
          ctx.strokeStyle = `rgba(178,58,58,${(0.6 + pulse * 0.4).toFixed(2)})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        if (regionEnabled && regionExits && regionExits.length > 0) {
          if (!showcaseMode) drawActiveRegionExits(ctx, regionExits, camX, camY, halfW, halfH, zoom, now);
        }

        // Subtle dashed route preview line from player to selected remote tile
        if (selectedTileId && !player.prisonMonths) {
          const destTile = tileById.get(selectedTileId);
          if (
            destTile &&
            destTile.isWalkable &&
            !destTile.isWater &&
            (destTile.col !== player.tileCol || destTile.row !== player.tileRow)
          ) {
            let rc = player.tileCol;
            let rr = player.tileRow;
            let hostileSteps = 0;
            const pts: Array<{ x: number; y: number }> = [
              {
                x: (rc - rr) * halfW + camX,
                y: (rc + rr) * halfH + camY + halfH,
              },
            ];
            let guard = 0;
            while ((rc !== destTile.col || rr !== destTile.row) && guard < gridSize * 2) {
              guard++;
              if (rc !== destTile.col) rc += rc < destTile.col ? 1 : -1;
              else if (rr !== destTile.row) rr += rr < destTile.row ? 1 : -1;
              const stepTile = tileById.get(`${rc},${rr}`);
              if (stepTile) {
                const own = stepTile.turfOwnerId ?? stepTile.gangId;
                if (own && own !== player.gangId) hostileSteps++;
              }
              pts.push({
                x: (rc - rr) * halfW + camX,
                y: (rc + rr) * halfH + camY + halfH,
              });
            }
            const routeCol =
              hostileSteps >= 4 || (hostileSteps >= 2 && policeSweepActive)
                ? 'rgba(217, 99, 99, 0.72)'
                : hostileSteps >= 1
                  ? 'rgba(214, 167, 84, 0.68)'
                  : 'rgba(79, 180, 119, 0.62)';
            ctx.save();
            ctx.strokeStyle = routeCol;
            ctx.lineWidth = Math.max(1.2, 2.1 * zoom);
            ctx.setLineDash([Math.max(3, 5 * zoom), Math.max(3, 4 * zoom)]);
            ctx.beginPath();
            pts.forEach((pt, idx) => {
              if (idx === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            });
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }

        // Pulsing pixel diamond beacons for active local "This Month's Leads"
        if (monthlyLeads && monthlyLeads.length > 0 && !player.prisonMonths) {
          const activeSecKey = region?.activeSectorKey ?? 'C';
          const leadBob = Math.sin(now * 0.005) * Math.max(2, 4 * zoom);
          for (const lead of monthlyLeads) {
            if (lead.claimed || lead.col === undefined || lead.row === undefined) continue;
            if (lead.sectorKey !== activeSecKey) continue;
            const lx = (lead.col - lead.row) * halfW + camX;
            const ly = (lead.col + lead.row) * halfH + camY;
            if (lx < -40 || lx > viewW + 40 || ly < -40 || ly > viewH + 40) continue;
            const beaconColor = lead.kind === 'dock_drop' ? '#6fa2d4' : '#d6a754';
            ctx.save();
            // Ground halo diamond
            ctx.beginPath();
            ctx.moveTo(lx, ly);
            ctx.lineTo(lx + halfW, ly + halfH);
            ctx.lineTo(lx, ly + tileH);
            ctx.lineTo(lx - halfW, ly + halfH);
            ctx.closePath();
            ctx.strokeStyle =
              lead.kind === 'dock_drop'
                ? `rgba(111, 162, 212, ${(0.45 + pulse * 0.45).toFixed(2)})`
                : `rgba(214, 167, 84, ${(0.45 + pulse * 0.45).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
            ctx.stroke();
            // Floating crisp marker diamond (kept slim so it doesn't crowd nearby turf labels)
            const my = ly - Math.max(10, 18 * zoom) + leadBob;
            const r = Math.max(3, 4.4 * zoom);
            ctx.fillStyle = '#0a0a0c';
            ctx.beginPath();
            ctx.moveTo(lx, my - r - 1);
            ctx.lineTo(lx + r + 1, my);
            ctx.lineTo(lx, my + r + 1);
            ctx.lineTo(lx - r - 1, my);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = beaconColor;
            ctx.beginPath();
            ctx.moveTo(lx, my - r);
            ctx.lineTo(lx + r, my);
            ctx.lineTo(lx, my + r);
            ctx.lineTo(lx - r, my);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }

        {
          const sx = (player.tileCol - player.tileRow) * halfW + camX;
          const sy = (player.tileCol + player.tileRow) * halfH + camY;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + halfW, sy + halfH);
          ctx.lineTo(sx, sy + tileH);
          ctx.lineTo(sx - halfW, sy + halfH);
          ctx.closePath();
          ctx.fillStyle =
            player.prisonMonths > 0
              ? `rgba(255, 146, 60, ${0.18 + pulse * 0.14})`
              : `rgba(88, 242, 156, ${0.16 + pulse * 0.14})`;
          ctx.fill();
          ctx.strokeStyle = player.prisonMonths > 0 ? '#ff923c' : '#58f29c';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        if (trafficGraph.nodes.length > 0) {
          stepTrafficSim(trafficSimRef.current, trafficGraph, {
            dtMs: dt,
            nowMs: now,
            setting: settings.ambientTraffic,
            timeOfDay,
            crisisKind,
            isGridOut,
            policeSweepActive,
            prefersReducedMotion,
            trainBlock: trainBlockRef.current,
            citySeed,
          });
          if (settings.ambientTraffic !== 'off') {
            drawTrafficSignals(
              ctx,
              trafficGraph,
              camX,
              camY,
              halfW,
              halfH,
              zoom,
              viewW,
              viewH,
              now,
              isGridOut
            );
            drawTrafficVehiclesAndPeds(
              ctx,
              trafficSimRef.current,
              trafficGraph,
              camX,
              camY,
              halfW,
              halfH,
              zoom,
              viewW,
              viewH,
              timeOfDay,
              isGridOut,
              now,
              policeSweepActive
            );
          }
        }

        // 2b. BLIT rear buildings & stations (north/west of the rail so train never drives under rear buildings!)
        ctx.save();
        if (settings.pixelArtRoads) {
          ctx.imageSmoothingEnabled = false;
        }
        ctx.drawImage(
          cache.buildingsBackCanvas,
          drawX,
          drawY,
          cache.logicalW * cacheZoomScale,
          cache.logicalH * cacheZoomScale
        );
        if (pixelWindowGlow && isLitTime && cache.emissiveBackCanvas) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = timeOfDay === 'night' ? 0.56 : 0.36;
          ctx.drawImage(
            cache.emissiveBackCanvas,
            drawX,
            drawY,
            cache.logicalW * cacheZoomScale,
            cache.logicalH * cacheZoomScale
          );
        }
        ctx.restore();

        // 2c. Animated true-isometric 3D multi-car train + realistic station dwell & approach crossing lights
        let trainActiveNow = false;
        let activeHeadS = 0;
        const tsRef = trainStateRef.current;
        const triggeredNow = trainTriggerNonce !== tsRef.lastTrigger;
        if (triggeredNow) {
          tsRef.lastTrigger = trainTriggerNonce;
          tsRef.pauseTimer = 0;
          tsRef.dwellTimer = 0;
          tsRef.dwelledStops = new Set();
          tsRef.forceRun = true;
          tsRef.curSpeed = Math.max(0.75, tsRef.maxSpeed * 0.65);
          tsRef.headPos = tsRef.dir === 1 ? 0.15 : Math.max(0.2, railWaypoints.length - 0.15);
        }
        if (
          railLine &&
          railWaypoints.length >= 2 &&
          (settings.ambientTraffic === 'normal' || settings.ambientTraffic === 'busy' || tsRef.forceRun) &&
          !isGridOut
        ) {
          const ts = tsRef;
          const M = railWaypoints.length;
          const isCommuter = railLine.kind === 'commuter';
          const carCount = isCommuter ? 4 : 6;
          const carSpacing = 0.82;
          const tailOffset = (carCount - 1) * carSpacing + 0.6;
          const mainStopS = railLine.stationStopPos ?? M * 0.5;
          const seedKey = `${citySeed}:${railLine.axis}:${railLine.index}:${railLine.kind}:${railLine.shape ?? ''}:${M}`;
          if (ts.seedKey !== seedKey) {
            ts.seedKey = seedKey;
            ts.dir = (citySeed % 2 === 0 ? 1 : -1) as 1 | -1;
            ts.maxSpeed = isCommuter ? 1.55 : 1.12;
            ts.carCount = carCount;
            ts.pauseTimer = 0;
            ts.dwellTimer = 0;
            ts.dwelledStops = new Set();
            if (triggeredNow) {
              ts.forceRun = true;
              ts.curSpeed = Math.max(0.75, ts.maxSpeed * 0.65);
              ts.headPos = ts.dir === 1 ? 0.15 : Math.max(0.2, M - 0.15);
            } else {
              ts.curSpeed = ts.maxSpeed * 0.85;
              ts.headPos = clamp(
                ts.dir === 1 ? mainStopS - 1.8 : mainStopS + 1.8,
                0.8,
                Math.max(1.2, M - 0.8)
              );
              ts.forceRun = false;
            }
          }

          const dtSec = dt / 1000;
          if (!prefersReducedMotion) {
            if (ts.pauseTimer > 0) {
              ts.pauseTimer = Math.max(0, ts.pauseTimer - dtSec);
            } else if (ts.dwellTimer > 0) {
              ts.dwellTimer = Math.max(0, ts.dwellTimer - dtSec);
              ts.curSpeed = 0;
            } else {
              // Check upcoming station/stop dwell
              const stopTargets: Array<{ key: string; sPos: number; dwellSec: number }> = [];
              if (railLine.stops && railLine.stops.length > 0) {
                for (const st of railLine.stops) {
                  if (!isCommuter && !st.isMain) continue;
                  stopTargets.push({
                    key: st.tileId,
                    sPos: st.sPos,
                    dwellSec: st.isMain ? (isCommuter ? 2.8 : 1.5) : 1.8,
                  });
                }
              } else if (railLine.stationStopPos !== undefined) {
                stopTargets.push({
                  key: 'main',
                  sPos: railLine.stationStopPos,
                  dwellSec: isCommuter ? 2.8 : 1.5,
                });
              }

              let nearestAheadDist = Infinity;
              let nearestStop: { key: string; sPos: number; dwellSec: number } | null = null;
              for (const st of stopTargets) {
                if (ts.dwelledStops.has(st.key)) continue;
                const d = (st.sPos - ts.headPos) * ts.dir;
                if (d >= -0.08 && d < nearestAheadDist) {
                  nearestAheadDist = d;
                  nearestStop = st;
                }
              }

              if (nearestStop && nearestAheadDist <= 0.14) {
                ts.headPos = nearestStop.sPos;
                ts.dwelledStops.add(nearestStop.key);
                ts.dwellTimer = nearestStop.dwellSec;
                ts.curSpeed = 0;
              } else {
                const targetSpeed =
                  nearestStop && nearestAheadDist < 2.2
                    ? Math.max(0.32, ts.maxSpeed * (nearestAheadDist / 2.2))
                    : ts.maxSpeed;
                ts.curSpeed += (targetSpeed - ts.curSpeed) * Math.min(1, dtSec * 3.5);
                ts.headPos += ts.dir * ts.curSpeed * dtSec;

                const passedEnd =
                  ts.dir === 1 ? ts.headPos - tailOffset > M + 0.25 : ts.headPos + tailOffset < -0.25;
                if (passedEnd) {
                  ts.dir = (ts.dir === 1 ? -1 : 1) as 1 | -1;
                  ts.headPos = ts.dir === 1 ? -0.1 : M + 0.1;
                  ts.curSpeed = ts.maxSpeed * 0.55;
                  ts.dwelledStops = new Set();
                  ts.forceRun = false;
                  ts.pauseTimer = 14 + (Math.abs(citySeed) % 9);
                }
              }
            }
          } else {
            // Reduced motion: showcase train neatly docked at the main station platform
            ts.pauseTimer = 0;
            ts.headPos = mainStopS;
          }

          if (ts.pauseTimer <= 0) {
            trainActiveNow = true;
            activeHeadS = ts.headPos;
            const spanA = ts.headPos;
            const spanB = ts.dir === 1 ? ts.headPos - tailOffset : ts.headPos + tailOffset;
            trainBlockRef.current = {
              active: true,
              minS: Math.min(spanA, spanB),
              maxS: Math.max(spanA, spanB),
            };
            drawIso3DTrain(
              ctx,
              railWaypoints,
              railLine,
              ts.headPos,
              ts.dir,
              camX,
              camY,
              halfW,
              halfH,
              zoom,
              viewW,
              viewH,
              timeOfDay,
              isGridOut,
              prefersReducedMotion,
              now
            );
          } else {
            trainBlockRef.current = { active: false, minS: 0, maxS: 0 };
          }
        } else {
          trainBlockRef.current = { active: false, minS: 0, maxS: 0 };
        }

        if (cache.crossingCoords.length > 0) {
          drawCrossbuckSignalsLive(
            ctx,
            cache.crossingCoords,
            trainActiveNow,
            activeHeadS,
            camX,
            camY,
            cacheZoomScale,
            zoom,
            now,
            isGridOut
          );
        }

        // 3. BLIT foreground buildings, brick tunnel portals, tags & floating district labels
        ctx.save();
        if (settings.pixelArtRoads) {
          ctx.imageSmoothingEnabled = false;
        }
        ctx.drawImage(
          cache.buildingsFrontCanvas,
          drawX,
          drawY,
          cache.logicalW * cacheZoomScale,
          cache.logicalH * cacheZoomScale
        );
        // 3b. Emissive dusk/night foreground window & storefront glow pass
        if (pixelWindowGlow && isLitTime && cache.emissiveFrontCanvas) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = timeOfDay === 'night' ? 0.56 : 0.36;
          ctx.drawImage(
            cache.emissiveFrontCanvas,
            drawX,
            drawY,
            cache.logicalW * cacheZoomScale,
            cache.logicalH * cacheZoomScale
          );
        }
        ctx.restore();

        if (pixelWindowGlow && isLitTime && cache.lampGlowCoords.length > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const pxSz = Math.max(2, Math.round(2.4 * zoom));
          const haloSz = Math.max(4, Math.round(5.2 * zoom));
          for (let li = 0; li < cache.lampGlowCoords.length; li++) {
            const lp = cache.lampGlowCoords[li];
            const lx = Math.round(lp.sx * cacheZoomScale + camX);
            const ly = Math.round(lp.sy * cacheZoomScale + camY);
            ctx.fillStyle = timeOfDay === 'night' ? 'rgba(255, 206, 118, 0.22)' : 'rgba(245, 184, 96, 0.14)';
            ctx.fillRect(lx - haloSz * 0.5, ly - haloSz * 0.5, haloSz, haloSz);
            ctx.fillStyle = timeOfDay === 'night' ? 'rgba(255, 232, 168, 0.44)' : 'rgba(255, 214, 138, 0.28)';
            ctx.fillRect(lx - pxSz * 0.5, ly - pxSz * 0.5, pxSz, pxSz);
          }
          ctx.restore();
        }

        // 4. Dynamic building overlays (only animated tiles!)
        if (cache.smokeCoords.length > 0) {
          ctx.fillStyle = 'rgba(180, 180, 190, 0.25)';
          const drift = (2 + (now * 0.008) % 6) * zoom;
          for (const s of cache.smokeCoords) {
            ctx.beginPath();
            ctx.arc(
              s.sx * cacheZoomScale + camX + s.bw * cacheZoomScale * 0.4 + 1.5 * zoom,
              s.cy * cacheZoomScale + camY - s.h * cacheZoomScale - 9 * zoom - drift,
              2.4 * zoom,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }
        if (cache.barberCoords.length > 0 && !isGridOut) {
          const stripe = Math.floor(now * 0.008) % 3;
          ctx.fillStyle = stripe === 0 ? '#d9534f' : stripe === 1 ? '#ecebe4' : '#4a7ba7';
          for (const b of cache.barberCoords) {
            ctx.fillRect(
              b.sx * cacheZoomScale + camX - b.bw * cacheZoomScale * 0.78,
              b.cy * cacheZoomScale + camY - b.h * cacheZoomScale * 0.55,
              2.2 * zoom,
              6.2 * zoom
            );
          }
        }
        if (cache.precinctCoords.length > 0) {
          ctx.fillStyle = policeFlash ? '#d9534f' : '#4a7ba7';
          for (const p of cache.precinctCoords) {
            ctx.beginPath();
            ctx.arc(p.sx * cacheZoomScale + camX, p.cy * cacheZoomScale + camY - p.h * cacheZoomScale * 1.2 - 3 * zoom, 2.6 * zoom, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (cache.patrolCoords.length > 0) {
          ctx.fillStyle = policeFlash ? '#e0534f' : '#58a6ff';
          for (let pi = 0; pi < cache.patrolCoords.length; pi++) {
            const pt = cache.patrolCoords[pi];
            ctx.fillRect(pt.sx * cacheZoomScale + camX - 2 * zoom, pt.sy * cacheZoomScale + camY - 2 * zoom, 2.6 * zoom, 2.2 * zoom);
          }
        }
        if (cache.fireCoords.length > 0) {
          for (let fi = 0; fi < cache.fireCoords.length; fi++) {
            const fc = cache.fireCoords[fi];
            const flick = 0.7 + 0.3 * Math.sin(now * 0.014 + fi * 1.7);
            const fx = fc.sx * cacheZoomScale + camX;
            const fy = fc.cy * cacheZoomScale + camY - fc.h * cacheZoomScale * 0.35;
            ctx.fillStyle = `rgba(255, 92, 36, ${0.75 * flick})`;
            ctx.fillRect(fx - 2.6 * zoom, fy - 4.5 * zoom * flick, 4.4 * zoom, 5.2 * zoom * flick);
            ctx.fillStyle = `rgba(255, 214, 78, ${0.88 * flick})`;
            ctx.fillRect(fx - 1.4 * zoom, fy - 2.8 * zoom * flick, 2.2 * zoom, 2.8 * zoom * flick);
          }
        }
        if (pulse > 0.45 && cache.upgradePulseCoords.length > 0) {
          ctx.fillStyle = '#ff5a5a';
          for (const u of cache.upgradePulseCoords) {
            ctx.fillRect(u.sx * cacheZoomScale + camX + u.bw * cacheZoomScale * 0.5, u.cy * cacheZoomScale + camY - u.h * cacheZoomScale + 2 * zoom, 2 * zoom, 2 * zoom);
          }
        }
        if (pulse > 0.4 && cache.cavalryCoords.length > 0) {
          ctx.fillStyle = '#d96363';
          for (const c of cache.cavalryCoords) {
            ctx.beginPath();
            ctx.arc(c.sx * cacheZoomScale + camX - c.bw * cacheZoomScale * 0.55, c.cy * cacheZoomScale + camY - c.h * cacheZoomScale - 2 * zoom, 2 * zoom, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (cache.memorialCoords.length > 0) {
          for (let mi = 0; mi < cache.memorialCoords.length; mi++) {
            const m = cache.memorialCoords[mi];
            const mx = m.sx * cacheZoomScale + camX + m.bw * cacheZoomScale * 0.52;
            const my = m.cy * cacheZoomScale + camY - 2.0 * zoom;
            const flick = 0.55 + 0.45 * Math.sin(now * 0.011 + mi * 2.1);
            const flick2 = 0.55 + 0.45 * Math.cos(now * 0.015 + mi * 1.4);
            // Warm glowing halo + two flickering votive candles
            ctx.fillStyle = `rgba(230, 186, 101, ${0.24 + flick * 0.28})`;
            ctx.beginPath();
            ctx.arc(mx, my, 4.4 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(255, 224, 130, ${0.65 + flick * 0.35})`;
            ctx.fillRect(mx - 1.4 * zoom, my - 1.4 * zoom, 2.0 * zoom, 2.2 * zoom);
            ctx.fillStyle = `rgba(255, 198, 92, ${0.6 + flick2 * 0.4})`;
            ctx.fillRect(mx + 1.6 * zoom, my - 0.6 * zoom, 1.8 * zoom, 2.0 * zoom);
          }
        }
        if (pendingAmbush) {
          const at = getTile(tiles, pendingAmbush.col, pendingAmbush.row, gridSize);
          if (at) {
            const sx = (at.col - at.row) * halfW + camX;
            const sy = (at.col + at.row) * halfH + camY;
            const cy = sy + halfH + 2 * zoom;
            const a = tileAssets.get(at.id);
            const h = Math.max(2, at.height * zoom * 0.88 * (a?.procedural.heightScale ?? 1));
            ctx.beginPath();
            ctx.arc(sx, cy - h - 9 * zoom, (6.5 + pulse * 3.5) * zoom, 0, Math.PI * 2);
            ctx.strokeStyle = '#d96363';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
        }
      }

      // Animated cataclysm atmospheric overlay pass (tsunami surge, zombie spores, EMP shimmer)
      if (crisisKind === 'tsunami' && cache && cache.waterCoords.length > 0 && zoom >= 0.4) {
        const surgeAlpha = 0.14 + 0.08 * Math.sin(now * 0.004);
        ctx.fillStyle = `rgba(68, 168, 212, ${surgeAlpha.toFixed(2)})`;
        const pStep = Math.max(2, Math.round(zoom * 2.2));
        for (let i = 0; i < cache.waterCoords.length; i++) {
          const w = cache.waterCoords[i];
          const sx = (w.col - w.row) * halfW + camX;
          const sy = (w.col + w.row) * halfH + camY;
          if (sx + tileW < -40 || sx - tileW > viewW + 40 || sy + tileH < -40 || sy > viewH + 40) continue;
          const drift = Math.sin(now * 0.005 + w.col * 0.8 + w.row * 0.6) * 4 * zoom;
          ctx.fillRect(sx - 10 * zoom + drift, sy + halfH - 2 * zoom, 20 * zoom, pStep);
        }
      } else if (crisisKind === 'zombie') {
        for (let si = 0; si < 22; si++) {
          const phase = ((now * (0.00012 + (si % 4) * 0.00004) + si * 0.37) % 1);
          const sx = ((si * 97 + Math.sin(now * 0.001 + si) * 28) % Math.max(1, rect.width));
          const sy = rect.height * (0.15 + phase * 0.78);
          ctx.fillStyle = `rgba(156, 208, 78, ${(0.22 + 0.2 * Math.sin(now * 0.003 + si)).toFixed(2)})`;
          ctx.fillRect(sx, sy, 3, 3);
        }
      } else if (crisisKind === 'solar_emp') {
        const shAlpha = 0.06 + 0.04 * Math.sin(now * 0.003);
        ctx.fillStyle = `rgba(92, 232, 198, ${shAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, rect.width, rect.height * 0.26);
      }

      // Subtle cached atmospheric tint & vignette before the unoccluded player beacon
      drawTimeOfDayTint(ctx, rect.width, rect.height, timeOfDay, crisisKind);

      // Interactive Beta Pixel City post-blit Color Grade pass (grades both ghosts & active city uniformly, 0 cache rebuilds)
      if (pixelOn && gradeConfig && pixelColorGradeStrength > 0) {
        const gt = gradeTransitionRef.current;
        const instantEdit = gradeConfig.isCustom || prefersReducedMotion;
        if (!gt.initialized || !gt.toSpec || instantEdit) {
          gt.fromSpec = gradeConfig.spec;
          gt.toSpec = gradeConfig.spec;
          gt.toSig = gradeConfig.signature;
          gt.startedAt = now;
          gt.initialized = true;
        } else if (gt.toSig !== gradeConfig.signature) {
          gt.fromSpec = gt.toSpec;
          gt.toSpec = gradeConfig.spec;
          gt.toSig = gradeConfig.signature;
          gt.startedAt = now;
        }
        const durationMs = 650;
        const rawProgress =
          !gt.fromSpec || gt.fromSpec === gt.toSpec
            ? 1
            : Math.min(1, Math.max(0, (now - gt.startedAt) / durationMs));
        const easedProgress = 1 - Math.pow(1 - rawProgress, 3);
        if ((gt.toSpec && gt.toSpec.id !== 'off') || rawProgress < 1) {
          applyPixelColorGradeSpecTransition(
            ctx,
            rect.width,
            rect.height,
            gt.fromSpec ?? gt.toSpec!,
            gt.toSpec!,
            easedProgress,
            pixelColorGradeStrength
          );
        }
      }

      // PASS C: Unoccluded Player Beacon & Off-Screen Edge Pointer
      const pTile = getTile(tiles, player.tileCol, player.tileRow, gridSize);
      const px = (player.tileCol - player.tileRow) * halfW + camX;
      const pyTileTop = (player.tileCol + player.tileRow) * halfH + camY;
      const pGroundY = pyTileTop + halfH;
      const isJailed = player.prisonMonths > 0;
      const accent = isJailed ? '#ff923c' : '#58f29c';
      const accentHi = isJailed ? '#ffd6ae' : '#b8ffd5';
      const accentShade = isJailed ? '#b85814' : '#1f9e59';
      const accentRgb = isJailed ? '255, 146, 60' : '88, 242, 156';

      // Compute exact top anchor above whatever tile/structure the player occupies
      let pAnchorY = pGroundY;
      if (pTile && !pTile.isRoad && !(pTile.isWater && !pTile.bridgeOverWater)) {
        const pAsset = getAsset(
          pTile.assetKey,
          pTile.zoneType ?? pTile.zone,
          pTile.poiType ?? pTile.landmark
        );
        const pProc = pAsset.procedural;
        const pLotScale = (pTile.lotWidth ?? 1) > 1 || (pTile.lotHeight ?? 1) > 1 ? 1.08 : 1.0;
        const pWingScale = pTile.isLotAnchor === false ? 0.72 : 1.0;
        const pBh = tileH * 0.32 * pLotScale;
        const pH = Math.max(2, pTile.height * zoom * 0.88 * (pProc.heightScale ?? 1) * pWingScale);
        const pCy = pGroundY + 2 * zoom;
        if (pProc.shape === 'court' || pProc.shape === 'park' || pProc.shape === 'dock') {
          pAnchorY = pGroundY - 2 * zoom;
        } else if (pProc.shape === 'hill') {
          pAnchorY = pCy - Math.max(3, pH * 0.38);
        } else if (pProc.shape === 'courtyard') {
          pAnchorY = pCy - pH * 0.8;
        } else if (pProc.shape === 'gable') {
          pAnchorY = pCy - pH * 0.68 - pBh * 0.7;
        } else if (pProc.shape === 'plaza') {
          pAnchorY = pCy - Math.max(4, pH * 0.45);
        } else if (pProc.shape === 'tower') {
          pAnchorY = pCy - pH * 1.22;
        } else if (pProc.shape === 'warehouse') {
          pAnchorY = pCy - pH * 0.85;
        } else {
          pAnchorY = pCy - pH;
        }
      } else if (pTile?.bridgeOverWater) {
        pAnchorY = pGroundY - 5 * zoom;
      }

      // Integer-snapped pixel-art beacon helpers (keeps free=green / jailed=orange razor crisp)
      const reduceBeaconMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const mScale = clamp(0.86 + zoom * 0.28, 0.94, 1.3);
      const u = 2; // strict 2px pixel grid for zero subpixel seam blur
      const bob = reduceBeaconMotion ? 0 : Math.round(Math.sin(now * 0.0052) * 1.4) * u;
      const sn = (v: number) => Math.round(v);
      const anchorX = sn(px);
      const anchorY = sn(pAnchorY);
      const pinTipY = anchorY - 4 * u + bob;
      const pinH = 16 * u;
      const pinTopY = pinTipY - pinH;
      const pinCenterY = pinTopY + 7 * u;

      const drawPixelIsoDiamond = (
        cx: number,
        cy: number,
        rx: number,
        ry: number,
        pxSize: number,
        color: string
      ) => {
        ctx.fillStyle = color;
        const steps = Math.max(4, Math.round(rx / pxSize));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const ox = Math.round((t * rx) / pxSize) * pxSize;
          const oy = Math.round(((1 - t) * ry) / pxSize) * pxSize;
          ctx.fillRect(cx + ox - pxSize / 2, cy - oy - pxSize / 2, pxSize, pxSize);
          ctx.fillRect(cx + ox - pxSize / 2, cy + oy - pxSize / 2, pxSize, pxSize);
          ctx.fillRect(cx - ox - pxSize / 2, cy - oy - pxSize / 2, pxSize, pxSize);
          ctx.fillRect(cx - ox - pxSize / 2, cy + oy - pxSize / 2, pxSize, pxSize);
        }
      };

      const drawChamferTag = (
        cx: number,
        topY: number,
        text: string,
        opts: { showStem?: boolean; jailed?: boolean; compact?: boolean } = {}
      ) => {
        const fontPx = opts.compact ? 14 : Math.round(15 * clamp(mScale, 0.95, 1.15));
        ctx.font = `400 ${fontPx}px "VT323", monospace`;
        const tw = Math.ceil(ctx.measureText(text).width);
        const pipSize = opts.compact ? 4 : 4;
        const pipGap = 4;
        const padX = opts.compact ? 5 : 6;
        const innerW = pipSize + pipGap + tw + padX * 2;
        const w = Math.ceil(innerW / u) * u;
        const h = opts.compact ? 18 : 20;
        const x = sn(cx - w / 2);
        const y = sn(topY);

        // Hard pixel drop shadow (offset down-right by 1 art pixel)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(x + u, y + u * 2, w - u * 2, h);
        ctx.fillRect(x, y + u * 3, w, h - u * 2);

        // Chamfered dark outer frame (cut 1-unit corners)
        ctx.fillStyle = '#09090b';
        ctx.fillRect(x + u, y, w - u * 2, h);
        ctx.fillRect(x, y + u, w, h - u * 2);

        // Crisp colored pixel border
        ctx.fillStyle = accent;
        ctx.fillRect(x + u, y, w - u * 2, u);
        ctx.fillRect(x + u, y + h - u, w - u * 2, u);
        ctx.fillRect(x, y + u, u, h - u * 2);
        ctx.fillRect(x + w - u, y + u, u, h - u * 2);

        // Top highlight lip & bottom shade lip for pixel bevel
        ctx.fillStyle = accentHi;
        ctx.fillRect(x + u * 2, y, Math.max(u, w - u * 4), u);
        ctx.fillStyle = accentShade;
        ctx.fillRect(x + u * 2, y + h - u, Math.max(u, w - u * 4), u);

        // Solid dark interior
        ctx.fillStyle = '#0a0a0d';
        ctx.fillRect(x + u, y + u, w - u * 2, h - u * 2);

        // Optional pixel corner notches inside border
        ctx.fillStyle = accent;
        ctx.fillRect(x + u, y + u, u, u);
        ctx.fillRect(x + w - u * 2, y + u, u, u);
        ctx.fillRect(x + u, y + h - u * 2, u, u);
        ctx.fillRect(x + w - u * 2, y + h - u * 2, u, u);

        // Downward connector stem pointing directly to the pin head
        if (opts.showStem) {
          ctx.fillStyle = '#09090b';
          ctx.fillRect(cx - u * 2, y + h, u * 4, u);
          ctx.fillStyle = accentShade;
          ctx.fillRect(cx - u, y + h, u * 2, u);
          ctx.fillStyle = '#09090b';
          ctx.fillRect(cx - u, y + h + u, u * 2, u);
        }

        // Status pip + crisp pixel font text
        const contentW = pipSize + pipGap + tw;
        const startX = sn(cx - contentW / 2);
        const pipY = sn(y + (h - pipSize) / 2);
        const pipBlink = reduceBeaconMotion || opts.jailed ? true : Math.sin(now * 0.008) > -0.35;
        ctx.fillStyle = pipBlink ? accent : accentShade;
        ctx.fillRect(startX, pipY, pipSize, pipSize);
        if (opts.jailed) {
          // Tiny vertical bar cut inside pip when jailed
          ctx.fillStyle = '#0a0a0d';
          ctx.fillRect(startX + 1, pipY, 1, pipSize);
          ctx.fillRect(startX + 3, pipY, 1, pipSize);
        } else {
          ctx.fillStyle = accentHi;
          ctx.fillRect(startX, pipY, 2, 1);
        }

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const tx = startX + pipSize + pipGap;
        const ty = sn(y + h / 2) + 1;
        ctx.fillStyle = '#000000';
        ctx.fillText(text, tx + 1, ty + 1);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(text, tx, ty);
        ctx.textBaseline = 'alphabetic';
      };

      const drawPixelPin = (cx: number, bottomTipY: number, jailed: boolean) => {
        const map = [
          '....#####....',
          '..##HHHHH##..',
          '.#HAAAAAAAH#.',
          '.#AA#####AA#.',
          '#HA##...##AH#',
          '#AA#.....#AA#',
          '#AA#.....#AA#',
          '#AA#.....#AA#',
          '#SA#.....#AS#',
          '#SS#.....#SS#',
          '.#SS#####SS#.',
          '..#SSSSSSS#..',
          '...#SSASS#...',
          '....#SAS#....',
          '.....#S#.....',
          '......#......',
        ];
        const ox = sn(cx - (13 * u) / 2);
        const oy = sn(bottomTipY - 16 * u);

        // Soft pixel shadow behind pin silhouette
        ctx.fillStyle = `rgba(${accentRgb}, 0.22)`;
        ctx.fillRect(ox - u, oy + u * 2, 15 * u, 9 * u);
        ctx.fillRect(ox + u, oy, 11 * u, 13 * u);

        for (let r = 0; r < map.length; r++) {
          const row = map[r];
          for (let c = 0; c < row.length; c++) {
            const ch = row[c];
            if (ch === '.') {
              // Dark inner medallion backing
              if (r >= 4 && r <= 9 && c >= 4 && c <= 8) {
                ctx.fillStyle = '#0d0d12';
                ctx.fillRect(ox + c * u, oy + r * u, u, u);
              }
              continue;
            }
            if (ch === '#') ctx.fillStyle = '#09090b';
            else if (ch === 'H') ctx.fillStyle = accentHi;
            else if (ch === 'A') ctx.fillStyle = accent;
            else ctx.fillStyle = accentShade;
            ctx.fillRect(ox + c * u, oy + r * u, u, u);
          }
        }

        // Crisp white pixel head-and-shoulders bust inside medallion
        const bust = [
          { x: 5, y: 5, w: 3, h: 2, c: '#f8fafc' },
          { x: 5, y: 5, w: 2, h: 1, c: '#ffffff' },
          { x: 6, y: 7, w: 1, h: 1, c: '#cbd5e1' },
          { x: 5, y: 8, w: 3, h: 1, c: '#e2e8f0' },
          { x: 4, y: 9, w: 5, h: 1, c: '#f8fafc' },
        ];
        for (const b of bust) {
          ctx.fillStyle = b.c;
          ctx.fillRect(ox + b.x * u, oy + b.y * u, b.w * u, b.h * u);
        }

        // Subtle prison cell bars framing the bust when jailed
        if (jailed) {
          ctx.fillStyle = '#64748b';
          ctx.fillRect(ox + 4 * u, oy + 4 * u, Math.max(1, u - 1), 6 * u);
          ctx.fillRect(ox + 8 * u + 1, oy + 4 * u, Math.max(1, u - 1), 6 * u);
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(ox + 4 * u, oy + 4 * u, 5 * u, 1);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(ox + 6 * u + 1, oy + 4 * u, 1, 6 * u);
        }
      };

      const isOffscreen =
        px < 20 ||
        px > rect.width - 20 ||
        pinTopY - 26 < 12 ||
        pGroundY + 12 > rect.height - 12;

      if (!isOffscreen) {
        offscreenBtnRef.current.active = false;
        ctx.save();

        // 1. Subtle tinted isometric tile fill + corner pixel outline
        ctx.beginPath();
        ctx.moveTo(px, pyTileTop);
        ctx.lineTo(px + halfW, pyTileTop + halfH);
        ctx.lineTo(px, pyTileTop + tileH);
        ctx.lineTo(px - halfW, pyTileTop + halfH);
        ctx.closePath();
        ctx.fillStyle = `rgba(${accentRgb}, ${0.09 + pulse * 0.08})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${accentRgb}, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 2;
        ctx.stroke();

        // 2. Dual animated stepped pixel isometric radar diamonds
        const wave1 = reduceBeaconMotion ? 0.32 : (now * 0.00078) % 1;
        const wave2 = (wave1 + 0.5) % 1;
        for (const w of [wave1, wave2]) {
          const rx = sn((12 + w * 26) * mScale);
          const ry = sn(rx * 0.52);
          drawPixelIsoDiamond(
            anchorX,
            anchorY,
            rx,
            ry,
            u,
            `rgba(${accentRgb}, ${(1 - w) * 0.8})`
          );
        }

        // 3. Stepped pixel vertical light column with rising data ticks
        const beamH = sn(Math.max(40, 48 * mScale) / u) * u;
        ctx.fillStyle = `rgba(${accentRgb}, 0.16)`;
        ctx.fillRect(anchorX - u * 2, anchorY - beamH, u * 4, beamH);
        ctx.fillStyle = `rgba(${accentRgb}, 0.30)`;
        ctx.fillRect(anchorX - u, anchorY - beamH + u * 2, u * 2, beamH - u * 2);
        if (!reduceBeaconMotion) {
          for (let k = 0; k < 3; k++) {
            const pTick = ((now * 0.0012 + k / 3) % 1);
            const ty = sn((anchorY - u * 2 - pTick * (beamH - u * 6)) / u) * u;
            ctx.fillStyle = `rgba(${accentRgb}, ${(1 - pTick) * 0.9})`;
            ctx.fillRect(anchorX - u, ty, u * 2, u);
          }
        }

        // 4. Crisp pixel diamond anchor on the ground
        ctx.fillStyle = '#09090b';
        ctx.fillRect(anchorX - u * 2, anchorY - u, u * 4, u * 2);
        ctx.fillRect(anchorX - u, anchorY - u * 2, u * 2, u * 4);
        ctx.fillStyle = accent;
        ctx.fillRect(anchorX - u, anchorY - u, u * 2, u * 2);
        ctx.fillStyle = accentHi;
        ctx.fillRect(anchorX - u, anchorY - u, u, u);

        // 5. Pixel-art drop pin sprite + chamfered pixel YOU / YOU • JAIL tag
        drawPixelPin(anchorX, pinTipY, isJailed);
        const tagText = isJailed ? 'YOU • JAIL' : 'YOU';
        drawChamferTag(anchorX, pinTopY - 24, tagText, { showStem: true, jailed: isJailed });

        ctx.restore();
      } else {
        // Off-screen clickable pixel edge pointer pointing back toward player
        const padLeft = 42;
        const padRight = 64;
        const padTop = 58;
        const padBottom = 38;
        const cxMid = rect.width / 2;
        const cyMid = rect.height / 2;
        const dx = px - cxMid;
        const dy = pinCenterY - cyMid;
        const angle = Math.atan2(dy, dx);
        const halfWBox = Math.max(40, (rect.width - padLeft - padRight) / 2);
        const halfHBox = Math.max(40, (rect.height - padTop - padBottom) / 2);
        const boxCenterX = padLeft + halfWBox;
        const boxCenterY = padTop + halfHBox;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const txEdge = Math.abs(cos) > 0.001 ? halfWBox / Math.abs(cos) : 9999;
        const tyEdge = Math.abs(sin) > 0.001 ? halfHBox / Math.abs(sin) : 9999;
        const tEdge = Math.min(txEdge, tyEdge);
        const ix = sn(boxCenterX + cos * tEdge);
        const iy = sn(boxCenterY + sin * tEdge);

        offscreenBtnRef.current = { active: true, x: ix, y: iy, r: 30 };

        ctx.save();
        // Pulsing stepped pixel diamond frame behind badge
        const ringR = sn(20 + (reduceBeaconMotion ? 2 : pulse * 5));
        drawPixelIsoDiamond(
          ix,
          iy,
          ringR,
          ringR,
          u,
          `rgba(${accentRgb}, ${0.38 + (reduceBeaconMotion ? 0.25 : pulse * 0.42)})`
        );

        // Stepped pixel directional arrow pointing toward player
        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(angle);
        const arrowCols = [
          { x: 20, half: 7 },
          { x: 22, half: 5 },
          { x: 24, half: 3 },
          { x: 26, half: 1 },
        ];
        ctx.fillStyle = '#09090b';
        for (const col of arrowCols) {
          ctx.fillRect(col.x - 2, -col.half - 2, 4, col.half * 2 + 4);
        }
        for (const col of arrowCols) {
          ctx.fillStyle = accent;
          ctx.fillRect(col.x, -col.half, 2, col.half * 2);
          ctx.fillStyle = accentHi;
          ctx.fillRect(col.x, -col.half, 2, 2);
        }
        ctx.restore();

        // Matching chamfered pixel badge box
        drawChamferTag(ix, iy - 9, 'YOU', { jailed: isJailed, compact: true });
        ctx.restore();
      }

      // Feed spatial proximity weights to procedural ambient synthesizer (~6 times/sec)
      if (now - lastAudioSampleAt >= 160 && rect.width > 40) {
        lastAudioSampleAt = now;
        const dxCenter = (rect.width * 0.5 - screenCamX) / Math.max(1, halfW);
        const dyCenter = (rect.height * 0.5 - screenCamY) / Math.max(1, halfH);
        const cCol = clamp(Math.round((dxCenter + dyCenter) * 0.5), 0, gridSize - 1);
        const cRow = clamp(Math.round((dyCenter - dxCenter) * 0.5), 0, gridSize - 1);
        let waterAcc = 0;
        let dockAcc = 0;
        let indAcc = 0;
        let courtAcc = 0;
        let roadAcc = 0;
        let parkAcc = 0;
        for (let dr = -4; dr <= 4; dr++) {
          for (let dc = -4; dc <= 4; dc++) {
            const t = getTile(tiles, cCol + dc, cRow + dr, gridSize);
            if (!t) continue;
            const dist = Math.abs(dc) + Math.abs(dr);
            const w = dist === 0 ? 1.0 : dist <= 2 ? 0.65 : dist <= 4 ? 0.35 : 0.16;
            const tPoi = t.poiType ?? t.landmark;
            if (t.isWater) waterAcc += w;
            if (tPoi === 'dock') dockAcc += w;
            if (t.zone === 'industrial' || tPoi === 'factory' || tPoi === 'warehouse') indAcc += w;
            if (tPoi === 'court') courtAcc += w * 1.45;
            if (t.isRoad) roadAcc += w;
            if (tPoi === 'park' || t.zone === 'suburbs' || t.assetKey.includes('park') || t.assetKey.includes('hill')) parkAcc += w;
          }
        }
        ambientAudio.updateScene({
          waterWeight: Math.min(1, waterAcc / 6.5),
          dockWeight: Math.min(1, dockAcc / 1.4),
          industrialWeight: Math.min(1, indAcc / 4.2),
          courtWeight: Math.min(1, courtAcc / 1.15),
          roadWeight: Math.min(1, roadAcc / 5.5),
          parkWeight: Math.min(1, parkAcc / 4.5),
          zoom,
          timeOfDay,
          crisisKind: crisisKind ?? null,
          policeSweepActive,
          inPrison: player.prisonMonths > 0,
          dead: false,
          isMapVisible: true,
        });
      }

      hasPaintedOnceRef.current = true;
      scheduleNext();
    };

    let lastAudioSampleAt = 0;
    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        ambientAudio.updateScene({ isMapVisible: false });
      } else {
        lastTime = performance.now();
        lastDrawAt = 0;
        scheduleNext();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    if (!paused || !hasPaintedOnceRef.current) {
      scheduleNext();
    } else {
      ambientAudio.updateScene({ isMapVisible: false });
    }

    return () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (rafId !== 0) cancelAnimationFrame(rafId);
      ambientAudio.updateScene({ isMapVisible: false });
    };
  }, [getTileGeom, centerWholeCity, paused]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      if (e.ctrlKey || e.cancelable) {
        e.preventDefault();
      }
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const prevZ = camRef.current.zoom;
      const factor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY > 0
          ? 0.9
          : 1.1;
      const nextZ = clamp(prevZ * factor, minZoom, 2.0);
      const ratio = nextZ / prevZ;
      camRef.current.x = mx - (mx - camRef.current.x) * ratio;
      camRef.current.y = my - (my - camRef.current.y) * ratio;
      camRef.current.zoom = nextZ;
      wheelZoomUntilRef.current = performance.now() + 160;
      scheduleWheelZoomPctCommit(nextZ);
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheelNative);
      if (wheelZoomCommitTimerRef.current !== null) {
        window.clearTimeout(wheelZoomCommitTimerRef.current);
        wheelZoomCommitTimerRef.current = null;
      }
    };
  }, [scheduleWheelZoomPctCommit, minZoom]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (showcaseMode) return;
    ambientAudio.wake();
    camRef.current.easing = false;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }

    if (pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const rect = e.currentTarget.getBoundingClientRect();
      const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      dragRef.current.active = false;
      dragRef.current.moved = true;
      pinchRef.current = {
        active: true,
        wasPinch: true,
        lastDist: dist,
        lastMidX: midX,
        lastMidY: midY,
      };
      return;
    }

    pinchRef.current.wasPinch = false;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: camRef.current.x,
      origY: camRef.current.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (showcaseMode) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size >= 2 && pinchRef.current.active) {
      const pts = Array.from(pointersRef.current.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const rect = e.currentTarget.getBoundingClientRect();
      const newDist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;

      camRef.current.x += midX - pinchRef.current.lastMidX;
      camRef.current.y += midY - pinchRef.current.lastMidY;

      if (pinchRef.current.lastDist > 10) {
        const prevZ = camRef.current.zoom;
        const nextZ = clamp(prevZ * (newDist / pinchRef.current.lastDist), minZoom, 2.0);
        const ratio = nextZ / prevZ;
        camRef.current.x = midX - (midX - camRef.current.x) * ratio;
        camRef.current.y = midY - (midY - camRef.current.y) * ratio;
        camRef.current.zoom = nextZ;
        commitZoomPct(nextZ);
      }

      pinchRef.current.lastDist = newDist;
      pinchRef.current.lastMidX = midX;
      pinchRef.current.lastMidY = midY;
      return;
    }

    const d = dragRef.current;
    if (d.active && !pinchRef.current.wasPinch) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 5) d.moved = true;
      if (d.moved) {
        camRef.current.x = d.origX + dx;
        camRef.current.y = d.origY + dy;
      }
      return;
    }
    const hit = hitTestTile(e.clientX, e.clientY);
    hoverTileRef.current = hit ? hit.id : null;
    if (!hit && regionEnabled && region && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const { tileW, tileH } = getTileGeom();
      const sec = hitTestNeighborSector(
        e.clientX - rect.left,
        e.clientY - rect.top,
        camRef.current.x,
        camRef.current.y,
        tileW / 2,
        tileH / 2,
        gridSize,
        region
      );
      hoverSectorRef.current = sec ? sec.key : null;
    } else {
      hoverSectorRef.current = null;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (pointersRef.current.size < 2) {
      pinchRef.current.active = false;
      if (pointersRef.current.size === 1) {
        const [rem] = Array.from(pointersRef.current.values());
        dragRef.current = {
          active: true,
          moved: true,
          startX: rem.x,
          startY: rem.y,
          origX: camRef.current.x,
          origY: camRef.current.y,
        };
        return;
      }
    }

    const d = dragRef.current;
    dragRef.current.active = false;
    const wasPinch = pinchRef.current.wasPinch;
    pinchRef.current.wasPinch = false;

    if (!d.moved && !wasPinch && e.type !== 'pointercancel') {
      const btn = offscreenBtnRef.current;
      const canvas = canvasRef.current;
      if (btn.active && canvas) {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        if (Math.hypot(mx - btn.x, my - btn.y) <= btn.r) {
          focusTile(player.tileCol, player.tileRow, true);
          return;
        }
      }
      const hit = hitTestTile(e.clientX, e.clientY);
      if (hit) {
        onSelectTile(hit.id);
      } else if (regionEnabled && region && onSelectNeighbor && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const { tileW, tileH } = getTileGeom();
        const sec = hitTestNeighborSector(
          e.clientX - rect.left,
          e.clientY - rect.top,
          camRef.current.x,
          camRef.current.y,
          tileW / 2,
          tileH / 2,
          gridSize,
          region
        );
        if (sec) onSelectNeighbor(sec.key);
      }
    }
  };

  const adjustZoom = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const prevZ = camRef.current.zoom;
    const nextZ = clamp(prevZ * factor, minZoom, 2.0);
    const ratio = nextZ / prevZ;
    camRef.current.x = cx - (cx - camRef.current.x) * ratio;
    camRef.current.y = cy - (cy - camRef.current.y) * ratio;
    camRef.current.zoom = nextZ;
    commitZoomPct(nextZ);
  };

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-[#0a0a0c] select-none touch-none">
      <canvas
        ref={canvasRef}
        className={`block h-full w-full touch-none ${showcaseMode ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={showcaseMode ? undefined : handlePointerUp}
        onPointerCancel={showcaseMode ? undefined : handlePointerUp}
        onPointerLeave={() => {
          hoverTileRef.current = null;
          hoverSectorRef.current = null;
        }}
      />

      {/* Gang & grid legend */}
      {!showcaseMode && (
      <div className="pointer-events-none absolute top-2.5 left-2.5 flex max-w-[76%] flex-wrap items-center gap-x-2.5 gap-y-1 border border-[#262632] bg-[#0a0a0c]/88 px-2.5 py-1.5 text-[10px] text-[#9896a3]">
        {showTerritories ? (
          gangs
            .filter((g) => g.isActive)
            .map((g) => {
              const tokens = getGangTurfVisualTokens(g);
              return (
                <span key={g.id} className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="inline-flex h-2 w-2.5 overflow-hidden border border-[#09090b]">
                    <span className="h-full w-2/3" style={{ backgroundColor: tokens.primary }} />
                    <span className="h-full w-1/3" style={{ backgroundColor: tokens.isFlippedBetrayal ? tokens.accent : tokens.secondary }} />
                  </span>
                  {g.tag}
                </span>
              );
            })
        ) : (
          <span className="text-[#6c6a76]">Turf Off</span>
        )}
        <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#ecebe4]">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full border border-[#09090b]"
            style={{ backgroundColor: player.prisonMonths > 0 ? '#ff923c' : '#58f29c' }}
          />
          You
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2 w-2 border border-[#58c083] bg-[#2e8b57]" />
          Owned
        </span>
        <span className="text-[#6fa2d4] tabular-nums">{gridSize}×{gridSize}</span>
        <span className="inline-flex items-center gap-1 capitalize text-[#ecebe4]">
          <span
            className="inline-block h-2 w-2 border border-[#09090b]"
            style={{
              backgroundColor:
                timeOfDay === 'day' ? '#ffe082' : timeOfDay === 'dusk' ? '#ff8547' : '#9ab6f5',
            }}
          />
          {timeOfDay}
        </span>
      </div>
      )}

      {/* Ambush perimeter warning */}
      {!showcaseMode && pendingAmbush && (
        <div className="pointer-events-none absolute inset-0 border-2 border-[#b23a3a]/70 shadow-[inset_0_0_60px_rgba(178,58,58,0.22)]" />
      )}

      {/* Map overlay, zoom & camera controls */}
      {!showcaseMode && (
      <div className="absolute top-2.5 right-2.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={onToggleTerritories}
          aria-pressed={showTerritories}
          aria-label="Toggle gang territory overlay"
          title={showTerritories ? 'Hide gang territories' : 'Show gang territories'}
          className={`flex h-9 min-w-9 flex-col items-center justify-center border px-1.5 text-[8px] font-bold leading-none transition-colors ${
            showTerritories
              ? 'border-[#d8d4c8] bg-[#2a2238] text-[#ecebe4]'
              : 'border-[#262632] bg-[#111115]/95 text-[#9896a3] hover:bg-[#18181f] hover:text-[#ecebe4]'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span className="mt-0.5 tracking-wider">TURF</span>
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(1.18)}
          aria-label="Zoom in"
          className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#111115]/95 text-[#ecebe4] hover:bg-[#18181f]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(0.84)}
          aria-label="Zoom out"
          className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#111115]/95 text-[#ecebe4] hover:bg-[#18181f]"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => focusTile(player.tileCol, player.tileRow, true)}
          aria-label="Center on player"
          className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#111115]/95 text-[#ecebe4] hover:bg-[#18181f]"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={centerWholeCity}
          aria-label="Fit entire city"
          className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#111115]/95 text-[10px] text-[#9896a3] hover:bg-[#18181f] hover:text-[#ecebe4] tabular-nums"
        >
          {zoomPct}%
        </button>
      </div>
      )}
    </div>
  );
};

export const IsoCityCanvas = React.memo(IsoCityCanvasInner);
