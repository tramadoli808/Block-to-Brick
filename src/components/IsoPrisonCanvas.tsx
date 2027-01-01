import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Dumbbell,
  Gavel,
  HeartPulse,
  LocateFixed,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Stethoscope,
  Swords,
  Wrench,
  X,
} from 'lucide-react';
import {
  MAX_GYM_SETS_PER_TURN,
  defaultBodyState,
} from '../game/bodyAndEncounters';
import { PRISON_GANGS, PRISON_JOBS } from '../game/data';
import {
  bayer01,
  computeGroundTileDrawRect,
  drawSkewedGroundShadow,
} from '../game/pixelCityFx';
import {
  drawPixelSkybox,
  drawTimeOfDayTint,
} from '../game/pixelSkybox';
import {
  PRISON_HALF_H,
  PRISON_HALF_W,
  PRISON_TILE_H,
  PRISON_TILE_W,
  getPrisonGroundSprite,
  getPrisonPropSprite,
  getPrisonTowerSprite,
  getPrisonWallSprite,
  getPrisonWingSprite,
} from '../game/pixelPrisonSprites';
import {
  getBakedVehicleSprite,
  type TrafficDir,
} from '../game/pixelVehicleSprites';
import {
  computePrisonMapSeed,
  findPrisonPath,
  generatePrisonCampus,
  type PrisonActivitySpotKind,
  type PrisonCampusMap,
  type PrisonPathPoint,
  type PrisonTile,
  type PrisonZone,
  type PrisonZoneId,
} from '../game/prisonMap';
import { hasPrisonShank, type PrisonActionId } from '../game/prisonAndCourt';
import { playSfx } from '../game/audio';
import type { GameState } from '../game/types';
import { canUseTurnAction, clamp, getTurnActionCount } from '../game/utils';

const PRISON_MIN_ZOOM = 0.52;
const PRISON_MAX_ZOOM = 2.0;

interface IsoPrisonCanvasProps {
  state: GameState;
  timeOfDay: 'day' | 'dusk' | 'night';
  onAction: (action: PrisonActionId) => void;
  paused?: boolean;
}

type PrisonNpcActivity =
  | PrisonActivitySpotKind
  | 'walk_to_spot'
  | 'patrol'
  | 'door_check'
  | 'alley_sweep';

interface PrisonNpc {
  id: number;
  kind: 'inmate' | 'co';
  col: number;
  row: number;
  facing: 'N' | 'S' | 'E' | 'W';
  activity: PrisonNpcActivity;
  homeActivity: PrisonActivitySpotKind;
  spotIdx: number;
  pairGroup?: string;
  timerSec: number;
  path: PrisonPathPoint[];
  nextActivity: PrisonNpcActivity;
  nextFacing: 'N' | 'S' | 'E' | 'W';
  speed: number;
  color: string;
  skin: string;
  phase: number;
  gangAccent?: string;
}

const INMATE_SKINS = ['#d8b190', '#b88662', '#8a5d3e', '#5d3e2b', '#c99c79'];

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  halfH: number,
  fill: string,
  stroke?: string,
  lineWidth = 1
): void {
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + halfW, sy + halfH);
  ctx.lineTo(sx, sy + halfH * 2);
  ctx.lineTo(sx - halfW, sy + halfH);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function buildPrisonNpcs(map: PrisonCampusMap): PrisonNpc[] {
  const npcs: PrisonNpc[] = [];
  let idCounter = 0;

  // 4 CO guards patrolling & pausing at door checks and alley sweep stops
  for (let i = 0; i < 4; i++) {
    const cpIdx = (i * 2) % Math.max(1, map.coCheckpoints.length);
    const cp = map.coCheckpoints[cpIdx] ?? { col: 8, row: 6, kind: 'door_check' as const, facing: 'S' as const };
    npcs.push({
      id: idCounter++,
      kind: 'co',
      col: cp.col,
      row: cp.row,
      facing: cp.facing,
      activity: i % 2 === 0 ? 'door_check' : 'alley_sweep',
      homeActivity: 'pod_loiter',
      spotIdx: cpIdx,
      timerSec: 2.5 + i * 1.1,
      path: [],
      nextActivity: cp.kind,
      nextFacing: cp.facing,
      speed: 2.0 + (i % 2) * 0.25,
      color: '#20314b',
      skin: INMATE_SKINS[i % INMATE_SKINS.length],
      phase: i * 1.4,
    });
  }

  // 16 inmates prioritized across authentic yard, iron rack, court, alley & bench stations
  const priorityOrder: PrisonActivitySpotKind[] = [
    'lift_iron',
    'hoop_play',
    'alley_deal',
    'bench_sit',
    'pod_loiter',
  ];
  const sortedSpots = [...map.activitySpots].sort(
    (a, b) => priorityOrder.indexOf(a.kind) - priorityOrder.indexOf(b.kind)
  );
  const gangBands = ['#b23a3a', '#4a7ba7', '#2e8b57', undefined, undefined];
  const count = Math.min(16, sortedSpots.length);

  for (let i = 0; i < count; i++) {
    const spot = sortedSpots[i];
    const origIdx = map.activitySpots.indexOf(spot);
    const jumpsuit =
      spot.kind === 'alley_deal'
        ? i % 2 === 0
          ? '#6a707a'
          : '#c96f32'
        : i % 3 === 0
          ? '#747a84'
          : '#d17130';
    npcs.push({
      id: idCounter++,
      kind: 'inmate',
      col: spot.col,
      row: spot.row,
      facing: spot.facing,
      activity: spot.kind,
      homeActivity: spot.kind,
      spotIdx: origIdx,
      pairGroup: spot.pairGroup,
      timerSec: 4.5 + (i % 5) * 1.8,
      path: [],
      nextActivity: spot.kind,
      nextFacing: spot.facing,
      speed: 1.7 + (i % 3) * 0.25,
      color: jumpsuit,
      skin: INMATE_SKINS[(i * 3) % INMATE_SKINS.length],
      phase: i * 0.95,
      gangAccent:
        spot.kind === 'lift_iron'
          ? '#b23a3a'
          : spot.kind === 'alley_deal'
            ? gangBands[i % gangBands.length]
            : i % 4 === 0
              ? gangBands[i % gangBands.length]
              : undefined,
    });
  }
  return npcs;
}

const ZONE_SHORT_LABEL: Record<PrisonZoneId, string> = {
  pod_b: 'POD B',
  yard: 'YARD',
  commissary: 'MESS / COMM',
  infirmary: 'MED',
  work_block: 'WORK',
  iron_block: 'IRON BLK',
  east_pod: 'EAST POD',
  admin_gate: 'GATE',
  solitary: 'HOLE',
};

export const IsoPrisonCanvas: React.FC<IsoPrisonCanvasProps> = React.memo(({
  state,
  timeOfDay,
  onAction,
  paused = false,
}) => {
  const pr = state.prison;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasPaintedOnceRef = useRef(false);

  const prisonSeed = useMemo(
    () => (pr ? computePrisonMapSeed(state.city.seed, pr) : state.city.seed),
    [state.city.seed, pr?.cellmateName, pr?.cellmateSkin, pr?.cellmateHair]
  );

  const campus = useMemo(() => generatePrisonCampus(prisonSeed), [prisonSeed]);
  const inSolitary = Boolean(pr && pr.solitaryMonths > 0);
  const isNightLockdown = timeOfDay === 'night' && !inSolitary;

  const camRef = useRef({
    x: 0,
    y: 0,
    zoom: 0.95,
    targetX: 0,
    targetY: 0,
    targetZoom: 0.95,
    easing: false,
    initialized: false,
  });

  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef({
    active: false,
    wasPinch: false,
    lastDist: 0,
    lastMidX: 0,
    lastMidY: 0,
  });
  const lastZoomPctRef = useRef(95);

  const pinRef = useRef<{
    col: number;
    row: number;
    path: PrisonPathPoint[];
    targetZone: PrisonZoneId | null;
    initializedKey: string;
  }>({
    col: campus.zones.pod_b.doorCol,
    row: campus.zones.pod_b.doorRow,
    path: [],
    targetZone: null,
    initializedKey: '',
  });

  const npcsRef = useRef<PrisonNpc[]>([]);
  const cruiserRef = useRef({ segIdx: 0, progress: 0.15 });
  const hoveredZoneRef = useRef<PrisonZoneId | null>(null);

  const [activeZoneId, setActiveZoneId] = useState<PrisonZoneId | null>(null);
  const [zoomPct, setZoomPct] = useState(95);
  const [solitaryWarning, setSolitaryWarning] = useState<string | null>(null);
  const solitaryTimerRef = useRef<number | null>(null);

  const flashSolitaryWarning = useCallback((msg: string, durationMs = 2600) => {
    setSolitaryWarning(msg);
    if (solitaryTimerRef.current !== null) window.clearTimeout(solitaryTimerRef.current);
    solitaryTimerRef.current = window.setTimeout(() => setSolitaryWarning(null), durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (solitaryTimerRef.current !== null) window.clearTimeout(solitaryTimerRef.current);
    };
  }, []);

  const commitZoomPct = useCallback((z: number) => {
    const pct = Math.round(z * 100);
    if (pct !== lastZoomPctRef.current) {
      lastZoomPctRef.current = pct;
      setZoomPct(pct);
    }
  }, []);

  // Sync stateful NPCs whenever campus regenerates
  useEffect(() => {
    npcsRef.current = buildPrisonNpcs(campus);
    cruiserRef.current = { segIdx: 0, progress: 0.15 };
  }, [campus]);

  // Initial placement & Night Lockdown forced snap back into Pod B
  const prevNightRef = useRef(isNightLockdown);
  useEffect(() => {
    const startZone = inSolitary ? campus.zones.solitary : campus.zones.pod_b;
    const key = `${campus.seed}:${inSolitary ? 'sol' : 'gen'}`;
    if (pinRef.current.initializedKey !== key) {
      pinRef.current = {
        col: startZone.doorCol,
        row: startZone.doorRow,
        path: [],
        targetZone: null,
        initializedKey: key,
      };
      if (inSolitary) {
        setActiveZoneId('solitary');
      }
    }

    if (isNightLockdown && (!prevNightRef.current || pinRef.current.targetZone !== null)) {
      pinRef.current.col = campus.zones.pod_b.doorCol;
      pinRef.current.row = campus.zones.pod_b.doorRow;
      pinRef.current.path = [];
      pinRef.current.targetZone = null;
      setActiveZoneId((cur) => {
        if (!cur || cur === 'pod_b') return cur;
        if (cur === 'infirmary' && state.player.hp <= 30) return cur;
        return null;
      });
      if (!prevNightRef.current) {
        flashSolitaryWarning('Night lockdown — returned to Pod B until Day Yard.', 2800);
      }
    }
    prevNightRef.current = isNightLockdown;
  }, [campus, inSolitary, isNightLockdown, state.player.hp, flashSolitaryWarning]);

  const centerOn = useCallback((col: number, row: number, zoom: number, smooth = true) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const halfW = PRISON_HALF_W * zoom;
    const halfH = PRISON_HALF_H * zoom;
    const isoX = (col - row) * halfW;
    const isoY = (col + row) * halfH + halfH;
    const tx = rect.width * 0.5 - isoX;
    const ty = rect.height * 0.5 - isoY;
    const cam = camRef.current;
    if (smooth) {
      cam.targetX = tx;
      cam.targetY = ty;
      cam.targetZoom = zoom;
      cam.easing = true;
    } else {
      cam.x = tx;
      cam.y = ty;
      cam.zoom = zoom;
      cam.targetX = tx;
      cam.targetY = ty;
      cam.targetZoom = zoom;
      cam.easing = false;
      commitZoomPct(zoom);
    }
  }, [commitZoomPct]);

  const recenterCompound = useCallback(
    (smooth = true) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spanW = campus.gridSize * PRISON_TILE_W;
      const spanH = campus.gridSize * PRISON_TILE_H + 140;
      const fitZ = clamp(Math.min(rect.width / spanW, rect.height / spanH) * 0.94, 0.56, 1.35);
      if (inSolitary) {
        const s = campus.zones.solitary;
        centerOn(s.centerCol, s.centerRow, clamp(fitZ * 1.38, 0.9, 1.48), smooth);
      } else if (isNightLockdown) {
        const pb = campus.zones.pod_b;
        centerOn(pb.centerCol, pb.centerRow, clamp(fitZ * 1.24, 0.84, 1.38), smooth);
      } else {
        centerOn((campus.gridSize - 1) * 0.5, (campus.gridSize - 1) * 0.5, fitZ, smooth);
      }
    },
    [campus, inSolitary, isNightLockdown, centerOn]
  );

  // Recenter smoothly when entering/leaving solitary or night lockdown
  useEffect(() => {
    if (camRef.current.initialized) {
      recenterCompound(true);
    }
  }, [inSolitary, isNightLockdown, recenterCompound]);

  const focusPin = useCallback(
    (smooth = true) => {
      const z = clamp(Math.max(camRef.current.zoom, 1.0), PRISON_MIN_ZOOM, PRISON_MAX_ZOOM);
      centerOn(pinRef.current.col, pinRef.current.row, z, smooth);
    },
    [centerOn]
  );

  const adjustZoom = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.width * 0.5;
      const cy = rect.height * 0.5;
      const cam = camRef.current;
      const prevZ = cam.zoom;
      const nextZ = clamp(prevZ * factor, PRISON_MIN_ZOOM, PRISON_MAX_ZOOM);
      const ratio = nextZ / prevZ;
      cam.x = cx - (cx - cam.x) * ratio;
      cam.y = cy - (cy - cam.y) * ratio;
      cam.zoom = nextZ;
      cam.targetX = cam.x;
      cam.targetY = cam.y;
      cam.targetZoom = nextZ;
      cam.easing = false;
      commitZoomPct(nextZ);
    },
    [commitZoomPct]
  );

  // Native non-passive wheel listener matching IsoCityCanvas (cursor-anchored + trackpad pinch)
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
      const cam = camRef.current;
      const prevZ = cam.zoom;
      const factor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY > 0
          ? 0.9
          : 1.1;
      const nextZ = clamp(prevZ * factor, PRISON_MIN_ZOOM, PRISON_MAX_ZOOM);
      const ratio = nextZ / prevZ;
      cam.x = mx - (mx - cam.x) * ratio;
      cam.y = my - (my - cam.y) * ratio;
      cam.zoom = nextZ;
      cam.targetX = cam.x;
      cam.targetY = cam.y;
      cam.targetZoom = nextZ;
      cam.easing = false;
      commitZoomPct(nextZ);
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, [commitZoomPct]);

  // Dismiss popup on Escape
  useEffect(() => {
    if (!activeZoneId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveZoneId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeZoneId]);

  const pickZoneAtScreen = useCallback(
    (clientX: number, clientY: number): { zoneId: PrisonZoneId | null; tile: PrisonTile | null } => {
      const el = containerRef.current;
      if (!el) return { zoneId: null, tile: null };
      const rect = el.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const cam = camRef.current;
      const halfW = PRISON_HALF_W * cam.zoom;
      const halfH = PRISON_HALF_H * cam.zoom;

      // Check buildings front-to-back accounting for roof height so roof clicks hit cleanly!
      let bestZone: PrisonZoneId | null = null;
      let bestDepth = -1;
      let bestTile: PrisonTile | null = null;
      const N = campus.gridSize;
      for (let i = 0; i < campus.tiles.length; i++) {
        const t = campus.tiles[i];
        const sx = (t.col - t.row) * halfW + cam.x;
        const sy = (t.col + t.row) * halfH + cam.y;
        const h = t.height * cam.zoom;
        // Check lifted top diamond + vertical box hit area
        const inVert = my >= sy - h && my <= sy + halfH * 2;
        const inHorz = Math.abs(mx - sx) <= halfW;
        if (!inVert || !inHorz) continue;

        const dyTop = my - (sy - h + halfH);
        const inTopDiamond = Math.abs(mx - sx) / halfW + Math.abs(dyTop) / halfH <= 1.05;
        const dyBase = my - (sy + halfH);
        const inBaseDiamond = Math.abs(mx - sx) / halfW + Math.abs(dyBase) / halfH <= 1.02;
        const inSideWall = h > 0 && Math.abs(mx - sx) <= halfW && my >= sy - h + halfH && my <= sy + halfH * 2;

        if (inTopDiamond || inBaseDiamond || inSideWall) {
          const d = t.col + t.row + (t.height > 0 ? 0.45 : 0);
          if (d >= bestDepth) {
            bestDepth = d;
            bestTile = t;
            bestZone = t.zoneId;
          }
        }
      }
      void N;
      return { zoneId: bestZone, tile: bestTile };
    },
    [campus]
  );

  const handleTap = useCallback(
    (clientX: number, clientY: number) => {
      const { zoneId, tile } = pickZoneAtScreen(clientX, clientY);
      if (!tile) {
        setActiveZoneId(null);
        return;
      }

      if (inSolitary) {
        if (zoneId === 'solitary' || zoneId === 'infirmary' || zoneId === 'admin_gate') {
          setActiveZoneId(zoneId);
          setSolitaryWarning(null);
          playSfx('click', state.settings.muted);
        } else if (zoneId) {
          setActiveZoneId(null);
          playSfx('click', state.settings.muted);
          flashSolitaryWarning('Locked during solitary confinement — only emergency med or escape.', 2600);
        }
        return;
      }

      if (isNightLockdown) {
        const allowed = zoneId === 'pod_b' || (zoneId === 'infirmary' && state.player.hp <= 30);
        if (allowed && zoneId) {
          setActiveZoneId(zoneId);
          setSolitaryWarning(null);
          playSfx('click', state.settings.muted);
        } else {
          setActiveZoneId(null);
          playSfx('click', state.settings.muted);
          flashSolitaryWarning('Night lockdown — locked in Pod B until Day Yard.', 2600);
        }
        return;
      }

      setSolitaryWarning(null);
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (zoneId) {
        const z = campus.zones[zoneId];
        const path = findPrisonPath(campus, pinRef.current.col, pinRef.current.row, z.doorCol, z.doorRow);
        if (reduced || path.length === 0) {
          pinRef.current.col = z.doorCol;
          pinRef.current.row = z.doorRow;
          pinRef.current.path = [];
          pinRef.current.targetZone = null;
        } else {
          pinRef.current.path = path;
          pinRef.current.targetZone = zoneId;
        }
        setActiveZoneId(zoneId);
        playSfx('click', state.settings.muted);
      } else if (tile.walkable) {
        const path = findPrisonPath(campus, pinRef.current.col, pinRef.current.row, tile.col, tile.row);
        if (reduced) {
          pinRef.current.col = tile.col;
          pinRef.current.row = tile.row;
          pinRef.current.path = [];
        } else {
          pinRef.current.path = path;
        }
        pinRef.current.targetZone = null;
        setActiveZoneId(null);
      } else {
        setActiveZoneId(null);
      }
    },
    [pickZoneAtScreen, inSolitary, isNightLockdown, state.player.hp, campus, state.settings.muted]
  );

  // Main render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let disposed = false;

    const scheduleNext = () => {
      if (disposed || rafId !== 0) return;
      if (paused && hasPaintedOnceRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = requestAnimationFrame(draw);
    };

    const draw = (now: number) => {
      rafId = 0;
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (paused && hasPaintedOnceRef.current) return;
      const dt = Math.min(85, Math.max(0, now - lastTime));
      const dtSec = dt / 1000;
      lastTime = now;

      const canvas = canvasRef.current;
      const el = containerRef.current;
      if (!canvas || !el) {
        scheduleNext();
        return;
      }

      const rect = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const tw = Math.max(1, Math.floor(rect.width * dpr));
      const th = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        scheduleNext();
        return;
      }

      if (!camRef.current.initialized && rect.width > 40) {
        camRef.current.initialized = true;
        recenterCompound(false);
      }

      const cam = camRef.current;
      if (cam.easing) {
        cam.x += (cam.targetX - cam.x) * 0.14;
        cam.y += (cam.targetY - cam.y) * 0.14;
        cam.zoom += (cam.targetZoom - cam.zoom) * 0.14;
        if (
          Math.abs(cam.x - cam.targetX) < 0.6 &&
          Math.abs(cam.y - cam.targetY) < 0.6 &&
          Math.abs(cam.zoom - cam.targetZoom) < 0.005
        ) {
          cam.x = cam.targetX;
          cam.y = cam.targetY;
          cam.zoom = cam.targetZoom;
          cam.easing = false;
        }
        commitZoomPct(cam.zoom);
      }

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      // Update player pin walkway movement
      const pin = pinRef.current;
      if (pin.path.length > 0) {
        const next = pin.path[0];
        const dc = next.col - pin.col;
        const dr = next.row - pin.row;
        const dist = Math.hypot(dc, dr);
        const step = 4.6 * dtSec;
        if (reduced || dist <= step) {
          pin.col = next.col;
          pin.row = next.row;
          pin.path.shift();
        } else {
          pin.col += (dc / dist) * step;
          pin.row += (dr / dist) * step;
        }
      }

      // Update perimeter cruiser circling outside the razor-wire wall
      const cr = cruiserRef.current;
      if (!reduced) {
        cr.progress += dtSec * 0.105;
        if (cr.progress >= 1) {
          cr.progress -= 1;
          cr.segIdx = (cr.segIdx + 1) % 4;
        }
      }

      // Update stateful prison NPCs (lifters, hoopers, alley deals, benchers, pod loiterers & CO checks)
      const activeInmates = timeOfDay === 'night' ? 1 : timeOfDay === 'dusk' ? 8 : 16;
      if (!reduced) {
        const npcs = npcsRef.current;
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          n.phase += dtSec * (n.activity === 'lift_iron' ? 3.2 : n.activity === 'hoop_play' ? 5.2 : 6.4);

          if (n.path.length > 0) {
            const next = n.path[0];
            const dc = next.col - n.col;
            const dr = next.row - n.row;
            const dist = Math.hypot(dc, dr);
            const step = n.speed * dtSec;
            if (dist <= step) {
              n.col = next.col;
              n.row = next.row;
              n.path.shift();
              if (n.path.length === 0) {
                n.activity = n.nextActivity;
                n.facing = n.nextFacing;
                n.timerSec = n.kind === 'co' ? 3.2 + (i % 3) * 1.1 : 6.0 + (i % 5) * 2.0;
              }
            } else {
              n.col += (dc / dist) * step;
              n.row += (dr / dist) * step;
            }
          } else {
            n.timerSec -= dtSec;
            if (n.timerSec <= 0) {
              if (n.kind === 'co' && campus.coCheckpoints.length > 0) {
                const nextIdx = (n.spotIdx + 1 + (Math.floor(now / 7000 + i) % 2)) % campus.coCheckpoints.length;
                const cp = campus.coCheckpoints[nextIdx];
                n.spotIdx = nextIdx;
                n.path = findPrisonPath(campus, n.col, n.row, cp.col, cp.row);
                n.nextActivity = cp.kind;
                n.nextFacing = cp.facing;
                n.activity = 'patrol';
                if (n.path.length === 0) {
                  n.activity = cp.kind;
                  n.timerSec = 3.5;
                }
              } else if (n.kind === 'inmate' && campus.activitySpots.length > 0) {
                // Keep paired alley deals and iron lifters mostly anchored; let loiterers & occasional inmates rotate!
                const shouldRotate =
                  n.homeActivity === 'pod_loiter' ||
                  (n.homeActivity !== 'alley_deal' && ((Math.floor(now / 5000) + i) % 3 === 0));
                if (shouldRotate) {
                  const candidateIdx = (n.spotIdx + 3 + (i % 4)) % campus.activitySpots.length;
                  const targetSpot = campus.activitySpots[candidateIdx];
                  if (targetSpot && !targetSpot.pairGroup) {
                    n.spotIdx = candidateIdx;
                    n.path = findPrisonPath(campus, n.col, n.row, targetSpot.col, targetSpot.row);
                    n.nextActivity = targetSpot.kind;
                    n.nextFacing = targetSpot.facing;
                    n.activity = 'walk_to_spot';
                    if (n.path.length === 0) {
                      n.activity = targetSpot.kind;
                      n.timerSec = 6.5;
                    }
                  } else {
                    n.timerSec = 5.5;
                  }
                } else {
                  n.timerSec = 6.5 + (i % 4) * 1.5;
                }
              }
            }
          }
        }
      }

      // Looming stepped-pixel city skyline backdrop behind the razor-wire wall
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;
      const zoom = cam.zoom;
      const halfW = PRISON_HALF_W * zoom;
      const halfH = PRISON_HALF_H * zoom;
      const camX = cam.x;
      const camY = cam.y;
      const hoverZ = hoveredZoneRef.current;

      drawPixelSkybox(ctx, rect.width, rect.height, timeOfDay, reduced ? 0 : now, camX, camY);

      // Ground pass: baked integer-pixel tiles + turf markings
      const N = campus.gridSize;
      // Solid compound underlay diamond so skybox never bleeds through subpixel seams
      ctx.beginPath();
      ctx.moveTo(camX, camY + 0.5);
      ctx.lineTo(N * halfW + camX - 0.5, N * halfH + camY);
      ctx.lineTo(camX, 2 * N * halfH + camY - 0.5);
      ctx.lineTo(-N * halfW + camX + 0.5, N * halfH + camY);
      ctx.closePath();
      ctx.fillStyle = '#1b1f26';
      ctx.fill();

      for (let i = 0; i < campus.tiles.length; i++) {
        const t = campus.tiles[i];
        const sx = (t.col - t.row) * halfW + camX;
        const sy = (t.col + t.row) * halfH + camY;
        if (sx < -halfW * 2.2 || sx > rect.width + halfW * 2.2 || sy < -halfH * 4 || sy > rect.height + halfH * 4) {
          continue;
        }

        const gTile: PrisonTile =
          t.height > 0 && t.kind !== 'wall_fence' && t.kind !== 'sally_gate' && t.kind !== 'tower'
            ? { ...t, kind: 'walkway' }
            : t.height > 0
              ? { ...t, kind: 'turf_dirt' }
              : t;
        const gSpr = getPrisonGroundSprite(gTile, campus.materialVariant, campus.seed);
        const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, halfH * 2, true);
        ctx.drawImage(gSpr.canvas, dx, dy, dw, dh);

        // Highlight hovered or active yard zone ground tiles
        if (t.zoneId && t.height === 0 && (hoverZ === t.zoneId || activeZoneId === t.zoneId)) {
          drawIsoDiamond(
            ctx,
            sx,
            sy,
            halfW,
            halfH,
            activeZoneId === t.zoneId ? 'rgba(255,146,60,0.22)' : 'rgba(236,235,228,0.12)',
            activeZoneId === t.zoneId ? '#ff923c' : '#d8d4c8',
            1.4
          );
        }
      }

      // Directional skewed hard-edge ground shadows (upper-left sun matching city renderer)
      const shadowAlpha = timeOfDay === 'night' ? 0.34 : timeOfDay === 'dusk' ? 0.42 : 0.48;
      for (let i = 0; i < campus.tiles.length; i++) {
        const t = campus.tiles[i];
        if (t.height <= 0 || t.kind === 'wall_fence' || t.kind === 'sally_gate') continue;
        const sx = (t.col - t.row) * halfW + camX;
        const sy = (t.col + t.row) * halfH + camY;
        if (sx < -halfW * 3 || sx > rect.width + halfW * 3 || sy < -halfH * 4 || sy > rect.height + halfH * 5) {
          continue;
        }
        drawSkewedGroundShadow(
          ctx,
          sx,
          sy,
          halfW,
          halfH * 2,
          (t.kind === 'tower' ? 60 : t.height) * zoom,
          t.kind === 'tower' ? 0.85 : 0.96,
          shadowAlpha
        );
      }

      // Crisp outer gang turf borders for South Yard, Iron Block, and East Pod
      for (const zid of ['yard', 'iron_block', 'east_pod'] as PrisonZoneId[]) {
        const z = campus.zones[zid];
        const gang = PRISON_GANGS.find((g) => g.id === z.gangId);
        if (!gang) continue;
        const set = new Set(z.tiles.map((p) => `${p.col},${p.row}`));
        ctx.strokeStyle = gang.color;
        ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        for (const pt of z.tiles) {
          const sx = (pt.col - pt.row) * halfW + camX;
          const sy = (pt.col + pt.row) * halfH + camY;
          if (!set.has(`${pt.col},${pt.row - 1}`)) {
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + halfW, sy + halfH);
          }
          if (!set.has(`${pt.col + 1},${pt.row}`)) {
            ctx.moveTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + halfH * 2);
          }
          if (!set.has(`${pt.col},${pt.row + 1}`)) {
            ctx.moveTo(sx, sy + halfH * 2);
            ctx.lineTo(sx - halfW, sy + halfH);
          }
          if (!set.has(`${pt.col - 1},${pt.row}`)) {
            ctx.moveTo(sx - halfW, sy + halfH);
            ctx.lineTo(sx, sy);
          }
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Depth-sorted world pass: baked wings, fences, 3-tier towers, props, cruiser & walkers
      interface RenderItem {
        depth: number;
        draw: () => void;
      }
      interface EmissiveDraw {
        canvas: HTMLCanvasElement;
        dx: number;
        dy: number;
        dw: number;
        dh: number;
      }
      const items: RenderItem[] = [];
      const emissiveDraws: EmissiveDraw[] = [];
      const towerBeacons: Array<{ x: number; y: number; phase: number }> = [];
      const towerLightHeads: Array<{ x: number; y: number; phase: number; baseAngle: number; col: number; row: number }> = [];
      const floodlightPools: Array<{ x: number; y: number }> = [];

      for (let i = 0; i < campus.tiles.length; i++) {
        const t = campus.tiles[i];
        if (t.height <= 0) continue;
        const sx = (t.col - t.row) * halfW + camX;
        const sy = (t.col + t.row) * halfH + camY;
        if (sx < -halfW * 2.6 || sx > rect.width + halfW * 2.6 || sy < -halfH * 6 || sy > rect.height + halfH * 4) {
          continue;
        }
        items.push({
          depth: t.col + t.row,
          draw: () => {
            const isDimmedByLock = Boolean(
              (inSolitary &&
                t.zoneId &&
                t.zoneId !== 'solitary' &&
                t.zoneId !== 'infirmary' &&
                t.zoneId !== 'admin_gate') ||
                (isNightLockdown &&
                  t.zoneId &&
                  t.zoneId !== 'pod_b' &&
                  !(t.zoneId === 'infirmary' && state.player.hp <= 30))
            );

            let spr;
            if (t.kind === 'tower') {
              spr = getPrisonTowerSprite(campus.materialVariant, timeOfDay);
            } else if (t.kind === 'wall_fence' || t.kind === 'sally_gate') {
              spr = getPrisonWallSprite(t, campus.materialVariant, timeOfDay);
            } else {
              spr = getPrisonWingSprite(
                t,
                campus.materialVariant,
                timeOfDay,
                campus.seed,
                isDimmedByLock
              );
            }

            const dx = Math.floor(sx - spr.anchorX * zoom);
            const dy = Math.floor(sy - spr.anchorY * zoom);
            const dx1 = Math.ceil(sx + (spr.w - spr.anchorX) * zoom);
            const dy1 = Math.ceil(sy + (spr.h - spr.anchorY) * zoom);
            const dw = Math.max(1, dx1 - dx);
            const dh = Math.max(1, dy1 - dy);
            ctx.drawImage(spr.canvas, dx, dy, dw, dh);

            if (spr.emissiveCanvas && !isDimmedByLock) {
              emissiveDraws.push({ canvas: spr.emissiveCanvas, dx, dy, dw, dh });
            }

            // Collect watchtower beacon & searchlight turret anchors
            if (t.kind === 'tower') {
              const twr = campus.towers.find((tw) => tw.col === t.col && tw.row === t.row);
              if (twr && spr.beaconOffset) {
                towerBeacons.push({
                  x: sx + spr.beaconOffset.x * zoom,
                  y: sy + spr.beaconOffset.y * zoom,
                  phase: twr.phaseOffset,
                });
              }
              if (twr && spr.lightOffset) {
                towerLightHeads.push({
                  x: sx + spr.lightOffset.x * zoom,
                  y: sy + spr.lightOffset.y * zoom,
                  phase: twr.phaseOffset,
                  baseAngle: twr.baseAngle,
                  col: twr.col,
                  row: twr.row,
                });
              }
            }

            // Crisp hover or active selection highlight diamond on roof crown
            if (t.zoneId && (hoverZ === t.zoneId || activeZoneId === t.zoneId)) {
              drawIsoDiamond(
                ctx,
                sx,
                sy - t.height * zoom,
                halfW,
                halfH,
                activeZoneId === t.zoneId ? 'rgba(255,146,60,0.16)' : 'rgba(236,235,228,0.10)',
                activeZoneId === t.zoneId ? '#ff923c' : '#ecebe4',
                1.4
              );
            }
          },
        });
      }

      // Depth-sorted yard props (basketball hoops, iron weight racks, benches, floodlight masts)
      for (let i = 0; i < campus.yardProps.length; i++) {
        const prop = campus.yardProps[i];
        const sx = (prop.col - prop.row) * halfW + camX;
        const sy = (prop.col + prop.row) * halfH + camY + halfH;
        if (sx < -halfW * 2 || sx > rect.width + halfW * 2 || sy < -halfH * 5 || sy > rect.height + halfH * 4) {
          continue;
        }
        items.push({
          depth: prop.col + prop.row + 0.12,
          draw: () => {
            const spr = getPrisonPropSprite(prop.kind, prop.facing, timeOfDay);
            const dx = Math.round(sx - spr.anchorX * zoom);
            const dy = Math.round(sy - spr.anchorY * zoom);
            const dw = Math.round(spr.w * zoom);
            const dh = Math.round(spr.h * zoom);
            ctx.drawImage(spr.canvas, dx, dy, dw, dh);
            if (spr.emissiveCanvas) {
              emissiveDraws.push({ canvas: spr.emissiveCanvas, dx, dy, dw, dh });
            }
            if (prop.kind === 'floodlight_mast') {
              floodlightPools.push({ x: sx, y: sy });
            }
          },
        });
      }

      // Perimeter Patrol Cruiser (reuses our low-detail chunky pixel cruiser sprite!)
      const wp = campus.cruiserWaypoints;
      const cA = wp[cr.segIdx];
      const cB = wp[(cr.segIdx + 1) % 4];
      const cCol = cA.col + (cB.col - cA.col) * cr.progress;
      const cRow = cA.row + (cB.row - cA.row) * cr.progress;
      const cDir: TrafficDir =
        cr.segIdx === 0 ? 'E' : cr.segIdx === 1 ? 'S' : cr.segIdx === 2 ? 'W' : 'N';
      items.push({
        depth: cCol + cRow + 0.15,
        draw: () => {
          const sx = (cCol - cRow) * halfW + camX;
          const sy = (cCol + cRow) * halfH + camY + halfH;
          const spr = getBakedVehicleSprite('cruiser', 0, cDir);
          const scale = clamp(zoom * 1.18, 0.55, 2.2);
          const dx = Math.round(sx - spr.anchorX * scale);
          const dy = Math.round(sy - spr.anchorY * scale);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(spr.canvas, dx, dy, Math.round(spr.w * scale), Math.round(spr.h * scale));
          // Headlights
          const lp = Math.max(1, Math.round(scale * 1.15));
          ctx.fillStyle = timeOfDay === 'day' ? 'rgba(255,250,230,0.34)' : 'rgba(255,244,198,0.92)';
          for (const hl of spr.headlights) {
            ctx.fillRect(Math.round(dx + hl.x * scale), Math.round(dy + hl.y * scale), lp, lp);
          }
          // Flashing red/blue roof tick
          if (spr.roofLight) {
            const flash = Math.floor(now / 180) % 2;
            ctx.fillStyle = flash === 0 ? '#ff4f4a' : '#4fa8ff';
            ctx.fillRect(
              Math.round(dx + spr.roofLight.x * scale),
              Math.round(dy + spr.roofLight.y * scale),
              Math.max(2, Math.round(scale * 1.5)),
              Math.max(1, Math.round(scale))
            );
          }
          ctx.restore();
        },
      });

      // Purposeful CO guards & inmates with station-specific postures & pixel activity cues
      const npcs = npcsRef.current;
      const coFlashlights: Array<{ x: number; y: number; facing: 'N' | 'S' | 'E' | 'W' }> = [];
      let inmatesDrawn = 0;

      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (n.kind === 'inmate') {
          if (inmatesDrawn >= activeInmates) continue;
          inmatesDrawn++;
        }
        items.push({
          depth: n.col + n.row + 0.14,
          draw: () => {
            const sx = Math.round((n.col - n.row) * halfW + camX);
            const sy = Math.round((n.col + n.row) * halfH + camY + halfH);
            const pw = Math.max(2, Math.round(3.1 * zoom));
            const isSitting = n.activity === 'bench_sit';
            const isLifting = n.activity === 'lift_iron';
            const isHooping = n.activity === 'hoop_play';
            const isAlley = n.activity === 'alley_deal';
            const isMoving = n.activity === 'walk_to_spot' || n.activity === 'patrol';
            const ph = Math.max(3, Math.round((isSitting ? 3.8 : 5.4) * zoom));
            const bob =
              reduced
                ? 0
                : isMoving
                  ? Math.sin(n.phase) > 0.3 ? -1 : 0
                  : isHooping
                    ? Math.abs(Math.sin(n.phase * 0.7)) > 0.85 ? -Math.max(1, Math.round(2 * zoom)) : 0
                    : 0;
            const px = Math.round(sx - pw / 2);

            // Contact shadow
            ctx.fillStyle = 'rgba(0,0,0,0.44)';
            ctx.fillRect(px - 1, sy, pw + 2, 2);
            // Torso / jumpsuit or CO navy uniform
            ctx.fillStyle = n.color;
            ctx.fillRect(px, sy - ph + bob, pw, ph);
            if (n.gangAccent && n.kind === 'inmate') {
              ctx.fillStyle = n.gangAccent;
              ctx.fillRect(px, sy - Math.round(ph * 0.62) + bob, pw, Math.max(1, Math.round(1.4 * zoom)));
            }
            // Head
            ctx.fillStyle = n.skin;
            ctx.fillRect(px, sy - ph - pw + 1 + bob, pw, Math.max(2, pw - 1));
            if (n.kind === 'co') {
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(px - 1, sy - ph - pw + bob, pw + 2, Math.max(1, Math.round(1.5 * zoom)));
              if ((n.activity === 'alley_sweep' || n.activity === 'door_check') && timeOfDay !== 'day') {
                coFlashlights.push({ x: sx, y: sy - Math.round(ph * 0.7), facing: n.facing });
              }
            }

            // Activity cue: pumping barbell above lifter's shoulders
            if (isLifting) {
              const rep = reduced ? 0 : Math.round((Math.sin(n.phase) * 0.5 + 0.5) * 3 * zoom);
              const barY = sy - ph - pw - Math.round(1 * zoom) - rep;
              const barHalf = Math.max(3, Math.round(4.5 * zoom));
              ctx.fillStyle = '#e2e8f0';
              ctx.fillRect(sx - barHalf, barY, barHalf * 2, Math.max(1, Math.round(zoom)));
              ctx.fillStyle = '#181c22';
              ctx.fillRect(sx - barHalf - 1, barY - 1, Math.max(2, Math.round(1.5 * zoom)), Math.max(3, Math.round(3 * zoom)));
              ctx.fillRect(sx + barHalf - 1, barY - 1, Math.max(2, Math.round(1.5 * zoom)), Math.max(3, Math.round(3 * zoom)));
            }

            // Activity cue: bouncing orange pixel basketball arc on the court
            if (isHooping && !reduced && n.id % 2 === 0) {
              const bounceH = Math.round(Math.abs(Math.sin(n.phase * 0.85)) * 7 * zoom);
              const offX = Math.round(Math.cos(n.phase * 0.4) * 3 * zoom);
              const bs = Math.max(2, Math.round(2.4 * zoom));
              ctx.fillStyle = '#1a0f08';
              ctx.fillRect(sx + offX + Math.round(2.5 * zoom), sy - bs - bounceH, bs, bs);
              ctx.fillStyle = '#f27824';
              ctx.fillRect(sx + offX + Math.round(2.5 * zoom), sy - bs - bounceH, Math.max(1, bs - 1), Math.max(1, bs - 1));
            }

            // Activity cue: subtle smoke/hand-off glint in narrow alley deals
            if (isAlley && !reduced && Math.sin(now * 0.005 + n.id * 2.1) > 0.72) {
              ctx.fillStyle = timeOfDay === 'day' ? 'rgba(220,224,235,0.65)' : 'rgba(255,152,82,0.88)';
              ctx.fillRect(sx + Math.round(2 * zoom), sy - ph - Math.round(2 * zoom), Math.max(1, Math.round(1.5 * zoom)), Math.max(1, Math.round(1.5 * zoom)));
            }
          },
        });
      }

      items.sort((a, b) => a.depth - b.depth);
      for (let i = 0; i < items.length; i++) items[i].draw();

      // Match the city's exact atmospheric time-of-day tint & vignette before additive glow pass
      drawTimeOfDayTint(ctx, rect.width, rect.height, timeOfDay);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Crisp emissive window slits, tower cab glass, solitary slit, infirmary cross, floodlight heads
      for (let i = 0; i < emissiveDraws.length; i++) {
        const em = emissiveDraws[i];
        ctx.drawImage(em.canvas, em.dx, em.dy, em.dw, em.dh);
      }

      const lightPx = Math.max(2, Math.round(zoom * 2.2));
      const gridOriginX = Math.round(camX);
      const gridOriginY = Math.round(camY);

      // Stepped pixel sodium pools underneath yard floodlight masts at dusk/night
      if (timeOfDay !== 'day' && floodlightPools.length > 0) {
        const poolAlpha = timeOfDay === 'night' ? 0.19 : 0.09;
        const rad = 58 * zoom;
        const radY = rad * 0.52;
        const hotPts: number[] = [];
        const midPts: number[] = [];
        const edgePts: number[] = [];

        for (let i = 0; i < floodlightPools.length; i++) {
          const fp = floodlightPools[i];
          const cMin = Math.floor((fp.x - rad - gridOriginX) / lightPx);
          const cMax = Math.ceil((fp.x + rad - gridOriginX) / lightPx);
          const rMin = Math.floor((fp.y - radY - gridOriginY) / lightPx);
          const rMax = Math.ceil((fp.y + radY - gridOriginY) / lightPx);

          for (let gr = rMin; gr <= rMax; gr++) {
            const gy = gridOriginY + gr * lightPx + lightPx * 0.5;
            const dyNorm = (gy - fp.y) / radY;
            const dySq = dyNorm * dyNorm;
            if (dySq >= 1) continue;
            for (let gc = cMin; gc <= cMax; gc++) {
              const gx = gridOriginX + gc * lightPx + lightPx * 0.5;
              const dxNorm = (gx - fp.x) / rad;
              const dSq = dxNorm * dxNorm + dySq;
              if (dSq >= 1) continue;
              const v = 1 - Math.sqrt(dSq);
              const pxX = gridOriginX + gc * lightPx;
              const pxY = gridOriginY + gr * lightPx;
              const b = bayer01(gc, gr);
              if (v > 0.62) {
                hotPts.push(pxX, pxY);
              } else if (v > 0.34 || (v > 0.24 && b < 0.5)) {
                midPts.push(pxX, pxY);
              } else if (v * 1.28 > b) {
                edgePts.push(pxX, pxY);
              }
            }
          }
        }

        if (edgePts.length > 0) {
          ctx.fillStyle = `rgba(255, 186, 92, ${(poolAlpha * 0.38).toFixed(3)})`;
          for (let j = 0; j < edgePts.length; j += 2) ctx.fillRect(edgePts[j], edgePts[j + 1], lightPx, lightPx);
        }
        if (midPts.length > 0) {
          ctx.fillStyle = `rgba(255, 200, 108, ${(poolAlpha * 0.7).toFixed(3)})`;
          for (let j = 0; j < midPts.length; j += 2) ctx.fillRect(midPts[j], midPts[j + 1], lightPx, lightPx);
        }
        if (hotPts.length > 0) {
          ctx.fillStyle = `rgba(255, 228, 156, ${(poolAlpha * 1.25).toFixed(3)})`;
          for (let j = 0; j < hotPts.length; j += 2) ctx.fillRect(hotPts[j], hotPts[j + 1], lightPx, lightPx);
        }
      }

      // Animated pixel cross warning beacons on corner watchtowers
      const beaconU = Math.max(1, Math.round(zoom));
      for (let i = 0; i < towerBeacons.length; i++) {
        const tb = towerBeacons[i];
        const pulse = reduced ? 0.85 : Math.sin(now * 0.0042 + tb.phase * 1.7) * 0.5 + 0.5;
        if (pulse > 0.35 || timeOfDay !== 'day') {
          const bx = Math.round(tb.x);
          const by = Math.round(tb.y);
          const span = timeOfDay === 'day' ? 2 : 4;
          const haloA = (timeOfDay === 'day' ? 0.24 : 0.34) * pulse;
          ctx.fillStyle = `rgba(255, 68, 62, ${haloA.toFixed(2)})`;
          ctx.fillRect(bx - span * beaconU, by - beaconU, (span * 2 + 1) * beaconU, beaconU * 2);
          ctx.fillRect(bx - beaconU, by - span * beaconU, beaconU * 2, (span * 2 + 1) * beaconU);
          if (timeOfDay !== 'day') {
            ctx.fillRect(bx - 2 * beaconU, by - 2 * beaconU, 4 * beaconU, 4 * beaconU);
          }

          ctx.fillStyle = `rgba(255, 108, 96, ${(0.82 * pulse).toFixed(2)})`;
          ctx.fillRect(bx - beaconU, by - beaconU, beaconU * 3, beaconU * 2);
          ctx.fillRect(bx, by - 2 * beaconU, beaconU, beaconU * 4);

          if (pulse > 0.65) {
            ctx.fillStyle = `rgba(255, 206, 188, ${(0.9 * pulse).toFixed(2)})`;
            ctx.fillRect(bx, by - beaconU, beaconU, beaconU);
          }
        }
      }

      // Sweeping pixel-stepped & Bayer-dithered watchtower searchlight cones at dusk/night
      if (timeOfDay !== 'day' && towerLightHeads.length > 0) {
        const alpha = timeOfDay === 'night' ? 0.22 : 0.10;
        const spread = 42 * zoom;
        const spotRx = spread * 0.78;
        const spotRy = spread * 0.40;
        const coneHot: number[] = [];
        const coneMid: number[] = [];
        const coneEdge: number[] = [];

        for (let i = 0; i < towerLightHeads.length; i++) {
          const twr = towerLightHeads[i];
          const sweep = reduced ? 0 : Math.sin(now * 0.00055 + twr.phase) * 0.42;
          const aim = twr.baseAngle + sweep;
          const targetCol = twr.col + Math.cos(aim) * 7.2;
          const targetRow = twr.row + Math.sin(aim) * 7.2;
          const bx = (targetCol - targetRow) * halfW + camX;
          const by = (targetCol + targetRow) * halfH + camY + halfH;

          const dx = bx - twr.x;
          const dy = by - twr.y;
          const beamLen = Math.hypot(dx, dy) || 1;
          const fx = dx / beamLen;
          const fy = dy / beamLen;

          const minX = Math.min(twr.x, bx - spread) - lightPx;
          const maxX = Math.max(twr.x, bx + spread) + lightPx;
          const minY = Math.min(twr.y, by - spread * 0.65) - lightPx;
          const maxY = Math.max(twr.y, by + spread * 0.65) + lightPx;

          const cMin = Math.floor((minX - gridOriginX) / lightPx);
          const cMax = Math.ceil((maxX - gridOriginX) / lightPx);
          const rMin = Math.floor((minY - gridOriginY) / lightPx);
          const rMax = Math.ceil((maxY - gridOriginY) / lightPx);

          for (let gr = rMin; gr <= rMax; gr++) {
            const gy = gridOriginY + gr * lightPx + lightPx * 0.5;
            const relY = gy - twr.y;
            const spotDy = (gy - by) / spotRy;
            const spotDySq = spotDy * spotDy;
            for (let gc = cMin; gc <= cMax; gc++) {
              const gx = gridOriginX + gc * lightPx + lightPx * 0.5;
              const relX = gx - twr.x;
              const proj = relX * fx + relY * fy;
              const t = proj / beamLen;
              let coneVal = 0;
              if (t >= 0 && t <= 1.04) {
                const halfBeam = 1.8 * zoom + t * spread;
                const perp = Math.abs(-relX * fy + relY * fx);
                if (perp <= halfBeam) {
                  const radial = 1 - perp / halfBeam;
                  coneVal = Math.pow(1 - Math.min(1, t) * 0.62, 1.05) * Math.min(1, radial * 1.42);
                }
              }

              let poolVal = 0;
              if (spotDySq < 1) {
                const spotDx = (gx - bx) / spotRx;
                const dSq = spotDx * spotDx + spotDySq;
                if (dSq < 1) {
                  poolVal = (1 - Math.sqrt(dSq)) * 0.78;
                }
              }

              const v = Math.max(coneVal, poolVal);
              if (v <= 0.08) continue;

              const pxX = gridOriginX + gc * lightPx;
              const pxY = gridOriginY + gr * lightPx;
              const b = bayer01(gc, gr);
              if (v > 0.66) {
                coneHot.push(pxX, pxY);
              } else if (v > 0.36 || (v > 0.28 && b < 0.45)) {
                coneMid.push(pxX, pxY);
              } else if (v * 1.35 > b) {
                coneEdge.push(pxX, pxY);
              }
            }
          }

          // Crisp pixel turret flare on top of the tower searchlight housing
          ctx.fillStyle = `rgba(255, 248, 224, ${Math.min(0.95, alpha * 3.8).toFixed(2)})`;
          ctx.fillRect(Math.round(twr.x) - beaconU, Math.round(twr.y) - beaconU, beaconU * 3, beaconU * 2);
        }

        if (coneEdge.length > 0) {
          ctx.fillStyle = `rgba(210, 232, 255, ${(alpha * 0.5).toFixed(3)})`;
          for (let j = 0; j < coneEdge.length; j += 2) ctx.fillRect(coneEdge[j], coneEdge[j + 1], lightPx, lightPx);
        }
        if (coneMid.length > 0) {
          ctx.fillStyle = `rgba(226, 240, 255, ${(alpha * 0.88).toFixed(3)})`;
          for (let j = 0; j < coneMid.length; j += 2) ctx.fillRect(coneMid[j], coneMid[j + 1], lightPx, lightPx);
        }
        if (coneHot.length > 0) {
          ctx.fillStyle = `rgba(255, 245, 214, ${(alpha * 1.45).toFixed(3)})`;
          for (let j = 0; j < coneHot.length; j += 2) ctx.fillRect(coneHot[j], coneHot[j + 1], lightPx, lightPx);
        }
      }

      // CO guard directional pixel flashlight beams during dusk/night alley sweeps & door checks
      if (coFlashlights.length > 0) {
        const isoVec: Record<'N' | 'S' | 'E' | 'W', [number, number]> = {
          E: [1, 0.5],
          W: [-1, -0.5],
          S: [-1, 0.5],
          N: [1, -0.5],
        };
        const flHot: number[] = [];
        const flEdge: number[] = [];
        for (let i = 0; i < coFlashlights.length; i++) {
          const fl = coFlashlights[i];
          const [vx, vy] = isoVec[fl.facing];
          const tx = fl.x + vx * 24 * zoom;
          const ty = fl.y + vy * 24 * zoom;
          const beamLen = Math.hypot(tx - fl.x, ty - fl.y) || 1;
          const fx = (tx - fl.x) / beamLen;
          const fy = (ty - fl.y) / beamLen;
          const endSpread = 7 * zoom;
          const cMin = Math.floor((Math.min(fl.x, tx - endSpread) - gridOriginX) / lightPx);
          const cMax = Math.ceil((Math.max(fl.x, tx + endSpread) - gridOriginX) / lightPx);
          const rMin = Math.floor((Math.min(fl.y, ty - endSpread) - gridOriginY) / lightPx);
          const rMax = Math.ceil((Math.max(fl.y, ty + endSpread) - gridOriginY) / lightPx);
          for (let gr = rMin; gr <= rMax; gr++) {
            const gy = gridOriginY + gr * lightPx + lightPx * 0.5;
            const relY = gy - fl.y;
            for (let gc = cMin; gc <= cMax; gc++) {
              const gx = gridOriginX + gc * lightPx + lightPx * 0.5;
              const relX = gx - fl.x;
              const t = (relX * fx + relY * fy) / beamLen;
              if (t < 0 || t > 1.02) continue;
              const halfBeam = 1.2 * zoom + t * endSpread;
              const perp = Math.abs(-relX * fy + relY * fx);
              if (perp > halfBeam) continue;
              const val = (1 - t * 0.72) * (1 - perp / halfBeam);
              const pxX = gridOriginX + gc * lightPx;
              const pxY = gridOriginY + gr * lightPx;
              if (val > 0.42) flHot.push(pxX, pxY);
              else if (val * 1.4 > bayer01(gc, gr)) flEdge.push(pxX, pxY);
            }
          }
        }
        if (flEdge.length > 0) {
          ctx.fillStyle = 'rgba(255, 240, 190, 0.16)';
          for (let j = 0; j < flEdge.length; j += 2) ctx.fillRect(flEdge[j], flEdge[j + 1], lightPx, lightPx);
        }
        if (flHot.length > 0) {
          ctx.fillStyle = 'rgba(255, 244, 204, 0.34)';
          for (let j = 0; j < flHot.length; j += 2) ctx.fillRect(flHot[j], flHot[j + 1], lightPx, lightPx);
        }
      }
      ctx.restore();

      // Crisp floating rooftop zone labels (minimal VT323 tags, zero pills)
      ctx.font = `400 ${Math.max(12, Math.round(14 * clamp(zoom, 0.85, 1.25)))}px "VT323", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const z of campus.zoneList) {
        const zTile = campus.tiles[Math.round(z.centerRow) * N + Math.round(z.centerCol)];
        const zh = zTile ? zTile.height * zoom : 0;
        const lx = Math.round((z.centerCol - z.centerRow) * halfW + camX);
        const ly = Math.round((z.centerCol + z.centerRow) * halfH + camY - zh + halfH);
        const isLocked =
          (inSolitary && z.id !== 'solitary' && z.id !== 'infirmary' && z.id !== 'admin_gate') ||
          (isNightLockdown && z.id !== 'pod_b' && !(z.id === 'infirmary' && state.player.hp <= 30));
        const isAct = activeZoneId === z.id;
        const lbl = ZONE_SHORT_LABEL[z.id];
        ctx.fillStyle = 'rgba(0,0,0,0.82)';
        ctx.fillText(lbl, lx + 1, ly + 1);
        ctx.fillStyle = isAct ? '#ff923c' : isLocked ? 'rgba(152,150,163,0.40)' : z.accentColor;
        ctx.fillText(lbl, lx, ly);
      }
      ctx.textBaseline = 'alphabetic';

      // Click-to-move pixel destination tick
      if (pin.path.length > 0) {
        const dest = pin.path[pin.path.length - 1];
        const dx = Math.round((dest.col - dest.row) * halfW + camX);
        const dy = Math.round((dest.col + dest.row) * halfH + camY + halfH);
        drawIsoDiamond(ctx, dx, dy - halfH, halfW * 0.55, halfH * 0.55, 'rgba(255,146,60,0.16)', '#ff923c', 1.4);
      }

      // Unoccluded pixel-art YOU • JAIL beacon (orange + steel cell bars matching city map!)
      const u = 2;
      const bob = reduced ? 0 : Math.round(Math.sin(now * 0.0052) * 1.4) * u;
      const ax = Math.round((pin.col - pin.row) * halfW + camX);
      const ay = Math.round((pin.col + pin.row) * halfH + camY + halfH);
      const tipY = ay - 4 * u + bob;
      const topY = tipY - 16 * u;

      // Ground pulse pixel diamond
      ctx.fillStyle = 'rgba(255, 146, 60, 0.25)';
      ctx.fillRect(ax - u * 4, ay - u, u * 8, u * 2);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(ax - u * 2, ay - u, u * 4, u * 2);
      ctx.fillStyle = '#ff923c';
      ctx.fillRect(ax - u, ay - u, u * 2, u * 2);

      const pinMap = [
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
      const ox = Math.round(ax - (13 * u) / 2);
      const oy = Math.round(topY);
      for (let r = 0; r < pinMap.length; r++) {
        for (let c = 0; c < pinMap[r].length; c++) {
          const ch = pinMap[r][c];
          if (ch === '.') {
            if (r >= 4 && r <= 9 && c >= 4 && c <= 8) {
              ctx.fillStyle = '#0d0d12';
              ctx.fillRect(ox + c * u, oy + r * u, u, u);
            }
            continue;
          }
          ctx.fillStyle = ch === '#' ? '#09090b' : ch === 'H' ? '#ffd6ae' : ch === 'A' ? '#ff923c' : '#b85814';
          ctx.fillRect(ox + c * u, oy + r * u, u, u);
        }
      }
      // White bust + cell bars
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(ox + 5 * u, oy + 5 * u, 3 * u, 2 * u);
      ctx.fillRect(ox + 6 * u, oy + 7 * u, u, u);
      ctx.fillRect(ox + 5 * u, oy + 8 * u, 3 * u, u);
      ctx.fillRect(ox + 4 * u, oy + 9 * u, 5 * u, u);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(ox + 4 * u, oy + 4 * u, 1, 6 * u);
      ctx.fillRect(ox + 8 * u + 1, oy + 4 * u, 1, 6 * u);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(ox + 4 * u, oy + 4 * u, 5 * u, 1);

      // Chamfered pixel YOU • JAIL / LOCKDOWN / SOLITARY tag
      const tagText = inSolitary ? 'SOLITARY' : isNightLockdown ? 'LOCKDOWN' : 'YOU • JAIL';
      ctx.font = '400 15px "VT323", monospace';
      const tagW = Math.ceil((ctx.measureText(tagText).width + 20) / u) * u;
      const tagH = 20;
      const tx = Math.round(ax - tagW / 2);
      const ty = Math.round(topY - 24);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(tx + u, ty + u * 2, tagW - u * 2, tagH);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(tx + u, ty, tagW - u * 2, tagH);
      ctx.fillRect(tx, ty + u, tagW, tagH - u * 2);
      ctx.fillStyle = '#ff923c';
      ctx.fillRect(tx + u, ty, tagW - u * 2, u);
      ctx.fillRect(tx + u, ty + tagH - u, tagW - u * 2, u);
      ctx.fillRect(tx, ty + u, u, tagH - u * 2);
      ctx.fillRect(tx + tagW - u, ty + u, u, tagH - u * 2);
      ctx.fillStyle = '#0a0a0d';
      ctx.fillRect(tx + u, ty + u, tagW - u * 2, tagH - u * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, ax, ty + tagH / 2 + 1);
      ctx.textBaseline = 'alphabetic';

      ctx.restore();
      hasPaintedOnceRef.current = true;
      scheduleNext();
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        lastTime = performance.now();
        scheduleNext();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (!paused || !hasPaintedOnceRef.current) {
      scheduleNext();
    }

    return () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, [campus, timeOfDay, inSolitary, isNightLockdown, state.player.hp, activeZoneId, recenterCompound, commitZoomPct, paused]);

  if (!pr) return null;

  const p = state.player;
  const b = p.body ?? defaultBodyState();
  const isIron = pr.gangId === 'iron_block';
  const foodCost = isIron ? 11 : 15;
  const freshCost = isIron ? 8 : 12;
  const rehabCost = isIron ? 16 : 20;
  const armedShank = hasPrisonShank(p, pr);
  const emergencyTriage = p.hp <= 45;
  const solitaryEmergency = p.hp <= 30;
  const crisisPsych = p.stress >= 70;
  const activeInjuries = (p.injuries ?? []).filter((i) => i.monthsLeft > 0);
  const yardUsed = getTurnActionCount(state, 'body:train');
  const yardCapped = yardUsed >= MAX_GYM_SETS_PER_TURN || b.fatigue >= 95;
  const commFoodUsed = getTurnActionCount(state, 'prison:comm_food');

  const canTalkMate = canUseTurnAction(state, 'prison:cellmate_talk', 1);
  const canFightMate = canUseTurnAction(state, 'prison:cellmate_fight', 1);
  const canCraftShank = canUseTurnAction(state, 'prison:craft_shank', 1);
  const canInfVisit = canUseTurnAction(state, 'prison:infirmary_visit', 1);
  const canInfPsych = canUseTurnAction(state, 'prison:infirmary_psych', 1);
  const canInfRehab = canUseTurnAction(state, 'prison:infirmary_rehab', 1);
  const canCommFresh = canUseTurnAction(state, 'prison:comm_fresh', 1);
  const canJobSwitch = canUseTurnAction(state, 'prison:job_switch', 1);
  const canGangSwitch = canUseTurnAction(state, 'prison:gang_switch', 1);

  const activeZone: PrisonZone | null = activeZoneId ? campus.zones[activeZoneId] : null;
  const phaseLabel =
    timeOfDay === 'day' ? 'Day Yard' : timeOfDay === 'dusk' ? 'Dusk Count' : 'Night Lockdown';

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
      const midX = (p1.x + p2.x) * 0.5 - rect.left;
      const midY = (p1.y + p2.y) * 0.5 - rect.top;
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
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size >= 2 && pinchRef.current.active) {
      const pts = Array.from(pointersRef.current.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const rect = e.currentTarget.getBoundingClientRect();
      const newDist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) * 0.5 - rect.left;
      const midY = (p1.y + p2.y) * 0.5 - rect.top;
      const cam = camRef.current;

      cam.x += midX - pinchRef.current.lastMidX;
      cam.y += midY - pinchRef.current.lastMidY;

      if (pinchRef.current.lastDist > 10) {
        const prevZ = cam.zoom;
        const nextZ = clamp(prevZ * (newDist / pinchRef.current.lastDist), PRISON_MIN_ZOOM, PRISON_MAX_ZOOM);
        const ratio = nextZ / prevZ;
        cam.x = midX - (midX - cam.x) * ratio;
        cam.y = midY - (midY - cam.y) * ratio;
        cam.zoom = nextZ;
        cam.targetX = cam.x;
        cam.targetY = cam.y;
        cam.targetZoom = nextZ;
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
    hoveredZoneRef.current = pickZoneAtScreen(e.clientX, e.clientY).zoneId;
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
      handleTap(e.clientX, e.clientY);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden touch-none bg-[#07090d]"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          hoveredZoneRef.current = null;
        }}
        className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
      />

      {/* Minimal brutalist facility header (no city peek toggle) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 max-w-[74%]">
        <div className="pointer-events-auto border border-[#262632] bg-[#0a0a0c]/92 px-3 py-1.5 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-sm text-[#ecebe4]" style={{ fontFamily: '"VT323", monospace', letterSpacing: '0.04em' }}>
            <Lock className="h-3.5 w-3.5 text-[#ff923c]" />
            <span>{campus.facilityName}</span>
          </div>
          <div className="text-[10px] text-[#9896a3] tabular-nums">
            {phaseLabel} ·{' '}
            {campus.materialVariant === 'red_brick'
              ? 'Red Brick'
              : campus.materialVariant === 'steel_block'
                ? 'Steel Block'
                : 'Concrete'}{' '}
            · {pr.monthsLeft}m left · Comm ${pr.commissaryBalance}
            {inSolitary ? ' · Solitary Lock-Down' : isNightLockdown ? ' · Locked in Pod B' : ''}
          </div>
        </div>
      </div>

      {/* Matching city-map zoom & camera controls */}
      <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1">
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
          onClick={() => focusPin(true)}
          aria-label="Center on player"
          className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#111115]/95 text-[#ecebe4] hover:bg-[#18181f]"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => recenterCompound(true)}
          aria-label="Fit entire prison"
          className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#111115]/95 text-[10px] text-[#9896a3] hover:bg-[#18181f] hover:text-[#ecebe4] tabular-nums"
        >
          {zoomPct}%
        </button>
      </div>

      {/* Transient solitary lock warning */}
      {solitaryWarning && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 border border-[#ff7b2e]/70 bg-[#1a110b]/95 px-3 py-1.5 text-[11px] text-[#ffd6ae] whitespace-nowrap">
          {solitaryWarning}
        </div>
      )}

      {/* Compact Zone Action Popup */}
      {activeZone && (
        <div className="absolute right-2.5 bottom-2.5 left-2.5 z-30 border border-[#262632] bg-[#0a0a0c]/96 p-3 backdrop-blur-sm sm:left-auto sm:w-[340px]">
          <div className="flex items-start justify-between gap-2 border-b border-[#262632] pb-2">
            <div>
              <div
                className="flex items-center gap-1.5 text-lg leading-none text-[#ecebe4]"
                style={{ fontFamily: '"VT323", monospace', letterSpacing: '0.03em' }}
              >
                <span className="inline-block h-2.5 w-2.5 shrink-0" style={{ backgroundColor: activeZone.accentColor }} />
                <span>{activeZone.label}</span>
              </div>
              <div className="mt-1 text-[10px] text-[#9896a3]">{activeZone.subtitle}</div>
            </div>
            <button
              type="button"
              aria-label="Close zone popup"
              onClick={() => setActiveZoneId(null)}
              className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#14141a] text-[#9896a3] hover:text-[#ecebe4]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 space-y-2 text-[11px]">
            {activeZone.id === 'pod_b' && (
              <>
                <div className="text-[10px] text-[#9896a3]">
                  Cellmate: <span className="text-[#ecebe4]">{pr.cellmateName}</span> · Bond {pr.cellmateBond} ·{' '}
                  {armedShank ? 'Shank hidden' : 'Unarmed'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={inSolitary || !canTalkMate}
                    onClick={() => onAction('cellmate_talk')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[#ecebe4] hover:border-[#d8d4c8] disabled:opacity-40"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Talk
                  </button>
                  <button
                    type="button"
                    disabled={inSolitary || !canFightMate}
                    onClick={() => onAction('cellmate_fight')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#b23a3a]/60 bg-[#1e1212] px-2 text-[#f0a3a3] hover:border-[#b23a3a] disabled:opacity-40"
                  >
                    <Swords className="h-3.5 w-3.5" /> Press
                  </button>
                  <button
                    type="button"
                    disabled={inSolitary || armedShank || !canCraftShank}
                    onClick={() => onAction('craft_shank')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#d6a754]/60 bg-[#1c1710] px-2 text-[#e8c47a] hover:border-[#d6a754] disabled:opacity-40"
                  >
                    <Wrench className="h-3.5 w-3.5" /> {armedShank ? 'Ready' : 'Shank'}
                  </button>
                </div>
              </>
            )}

            {activeZone.id === 'yard' && (
              <>
                <div className="flex items-center justify-between text-[10px] text-[#9896a3] tabular-nums">
                  <span>Iron sets: {Math.max(0, MAX_GYM_SETS_PER_TURN - yardUsed)}/{MAX_GYM_SETS_PER_TURN} left</span>
                  <span>Fatigue {b.fatigue}%</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      ['yard_chest', 'Chest'],
                      ['yard_lats', 'Lats'],
                      ['yard_arms', 'Arms'],
                      ['yard_legs', 'Legs'],
                      ['yard_core', 'Core'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      disabled={inSolitary || yardCapped}
                      onClick={() => onAction(id)}
                      className="flex h-8 items-center justify-center whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={inSolitary || pr.gangId === 'south_yard' || !canGangSwitch}
                  onClick={() => onAction('gang_south')}
                  className="flex h-8 w-full items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#b23a3a]/60 bg-[#1b1212] text-[10px] font-semibold text-[#ecebe4] disabled:opacity-40"
                >
                  <Dumbbell className="h-3 w-3 text-[#b23a3a]" />
                  {pr.gangId === 'south_yard' ? 'Repping South Yard' : 'Rep South Yard (+gym / +fight)'}
                </button>
              </>
            )}

            {activeZone.id === 'commissary' && (
              <>
                <div className="text-[10px] text-[#9896a3] tabular-nums">
                  Balance: <span className="text-[#4fb477]">${pr.commissaryBalance}</span> · Job: {PRISON_JOBS.find((j) => j.id === pr.jobId)?.label ?? 'None'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={inSolitary || pr.commissaryBalance < foodCost || commFoodUsed >= 2 || (p.food >= 100 && p.hp >= p.maxHp)}
                    onClick={() => onAction('commissary_food')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#6fa2d4] disabled:opacity-40"
                  >
                    <ShoppingBag className="h-3 w-3 text-[#6fa2d4]" /> Tray ${foodCost}
                  </button>
                  <button
                    type="button"
                    disabled={inSolitary || pr.commissaryBalance < freshCost || !canCommFresh}
                    onClick={() => onAction('commissary_fresh')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#a385e0] disabled:opacity-40"
                  >
                    Fresh ${freshCost}
                  </button>
                  <button
                    type="button"
                    disabled={inSolitary || pr.jobId === 'kitchen' || !canJobSwitch}
                    onClick={() => onAction('job_kitchen')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                  >
                    <Briefcase className="h-3 w-3 text-[#4fb477]" /> {pr.jobId === 'kitchen' ? 'Working' : 'Kitchen'}
                  </button>
                </div>
              </>
            )}

            {activeZone.id === 'infirmary' && (
              <>
                <div className="text-[10px] text-[#9896a3] tabular-nums">
                  HP {p.hp}/{p.maxHp} · Stress {p.stress} · {activeInjuries.length} active injur{activeInjuries.length === 1 ? 'y' : 'ies'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={!canInfVisit || ((inSolitary || isNightLockdown) && !solitaryEmergency) || (!emergencyTriage && pr.commissaryBalance < 15)}
                    onClick={() => onAction('infirmary_visit')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#d96363] disabled:opacity-40"
                  >
                    <Stethoscope className="h-3 w-3 text-[#d96363]" /> {emergencyTriage ? 'Triage' : 'Med $15'}
                  </button>
                  <button
                    type="button"
                    disabled={!canInfPsych || inSolitary || isNightLockdown || (!crisisPsych && pr.commissaryBalance < 10)}
                    onClick={() => onAction('infirmary_psych')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#a385e0] disabled:opacity-40"
                  >
                    {crisisPsych ? 'Psych Free' : 'Psych $10'}
                  </button>
                  <button
                    type="button"
                    disabled={!canInfRehab || inSolitary || isNightLockdown || activeInjuries.length === 0 || pr.commissaryBalance < rehabCost}
                    onClick={() => onAction('infirmary_rehab')}
                    className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                  >
                    <HeartPulse className="h-3 w-3 text-[#4fb477]" /> Rehab ${rehabCost}
                  </button>
                </div>
              </>
            )}

            {activeZone.id === 'work_block' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={inSolitary || pr.jobId === 'laundry' || !canJobSwitch}
                  onClick={() => onAction('job_laundry')}
                  className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                >
                  <Briefcase className="h-3 w-3" /> {pr.jobId === 'laundry' ? 'Laundry ✓' : 'Laundry ($22/m)'}
                </button>
                <button
                  type="button"
                  disabled={inSolitary || pr.jobId === 'library' || !canJobSwitch}
                  onClick={() => onAction('job_library')}
                  className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                >
                  <Briefcase className="h-3 w-3" /> {pr.jobId === 'library' ? 'Library ✓' : 'Library ($18/m)'}
                </button>
              </div>
            )}

            {activeZone.id === 'iron_block' && (
              <button
                type="button"
                disabled={inSolitary || pr.gangId === 'iron_block' || !canGangSwitch}
                onClick={() => onAction('gang_iron')}
                className="flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#4a7ba7]/70 bg-[#121922] text-[11px] font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                {pr.gangId === 'iron_block' ? 'Repping Iron Block (-$4 comm)' : 'Rep Iron Block (-$4 comm / smuggling)'}
              </button>
            )}

            {activeZone.id === 'east_pod' && (
              <button
                type="button"
                disabled={inSolitary || pr.gangId === 'east_pod' || !canGangSwitch}
                onClick={() => onAction('gang_east')}
                className="flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#2e8b57]/70 bg-[#111f18] text-[11px] font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                {pr.gangId === 'east_pod' ? 'Repping East Pod (+$8/m)' : 'Rep East Pod (+$8/m / +6 beh)'}
              </button>
            )}

            {activeZone.id === 'admin_gate' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={inSolitary || pr.appealUsed}
                  onClick={() => onAction('file_appeal')}
                  className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#4a7ba7]/70 bg-[#121922] px-2 text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Gavel className="h-3.5 w-3.5 text-[#6fa2d4]" /> {pr.appealUsed ? 'Appeal Used' : 'File Appeal'}
                </button>
                <button
                  type="button"
                  onClick={() => onAction('attempt_escape')}
                  className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border border-[#b23a3a]/80 bg-[#241212] px-2 text-[11px] font-semibold text-[#f5b4b4] hover:border-[#ff5a52]"
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Attempt Escape
                </button>
              </div>
            )}

            {activeZone.id === 'solitary' && (
              <div className="space-y-2">
                <div className="text-[10px] text-[#ffb884]">
                  {inSolitary
                    ? `Isolated lock-down · ${pr.solitaryMonths} month${pr.solitaryMonths === 1 ? '' : 's'} remaining. Advance turn or gamble an escape.`
                    : 'Isolation block. Stay clean to keep out of the Hole.'}
                </div>
                {inSolitary && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!solitaryEmergency || !canInfVisit}
                      onClick={() => onAction('infirmary_visit')}
                      className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#d96363]/70 bg-[#1d1212] px-2 text-[10px] text-[#ecebe4] disabled:opacity-40"
                    >
                      <Stethoscope className="h-3.5 w-3.5 text-[#d96363]" /> Emergency Med
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction('attempt_escape')}
                      className="flex h-9 items-center justify-center gap-1 whitespace-nowrap shrink-0 border border-[#b23a3a]/80 bg-[#241212] px-2 text-[10px] font-semibold text-[#f5b4b4]"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" /> Escape Gamble
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
