import { computeGroundTileDrawRect } from './pixelCityFx';
import {
  getPixelPlatformSprite,
  getPixelPortalArchSprite,
  getPixelRailTileSprite,
  getPixelTrainCarSprite,
  type PixelCarRole,
} from './pixelRailSprites';
import {
  PIXEL_BRIDGE_EXTRA_H,
  PIXEL_BRIDGE_FAR_EXTRA_H,
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
} from './pixelRoadSprites';
import type { CityRailLine, RailEdge, RailWaypoint, Tile } from './types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function edgeMidOffset(edge: RailEdge): [number, number] {
  switch (edge) {
    case 'n':
      return [0.5, 0.0];
    case 'e':
      return [1.0, 0.5];
    case 's':
      return [0.5, 1.0];
    case 'w':
      return [0.0, 0.5];
  }
}

function rebuildWaypointsFromRailTiles(tiles: Tile[]): RailWaypoint[] {
  const railTiles = tiles.filter((t) => Boolean(t.rail));
  if (railTiles.length < 2) return [];
  const byCoord = new Map<string, Tile>();
  for (const t of railTiles) byCoord.set(`${t.col},${t.row}`, t);

  const neighborOf = (t: Tile, edge: RailEdge): Tile | undefined => {
    const dc = edge === 'e' ? 1 : edge === 'w' ? -1 : 0;
    const dr = edge === 's' ? 1 : edge === 'n' ? -1 : 0;
    return byCoord.get(`${t.col + dc},${t.row + dr}`);
  };
  const oppositeEdge = (edge: RailEdge): RailEdge =>
    edge === 'n' ? 's' : edge === 's' ? 'n' : edge === 'e' ? 'w' : 'e';

  const startTile =
    railTiles.find((t) => t.railPortal === 'start') ??
    railTiles.find((t) => {
      const e0 = t.railEntry ?? (t.railAxis === 'col' ? 'n' : 'w');
      return !neighborOf(t, e0);
    }) ??
    railTiles[0];

  const visited = new Set<string>();
  const out: RailWaypoint[] = [];
  let cur: Tile | undefined = startTile;
  let incoming: RailEdge | null = null;

  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    const rawEntry: RailEdge = cur.railEntry ?? (cur.railAxis === 'col' ? 'n' : 'w');
    const rawExit: RailEdge = cur.railExit ?? (cur.railAxis === 'col' ? 's' : 'e');
    let entry: RailEdge = rawEntry;
    let exit: RailEdge = rawExit;
    if (incoming && rawExit === incoming) {
      entry = rawExit;
      exit = rawEntry;
    } else if (incoming && rawEntry !== incoming) {
      entry = incoming;
      exit = rawExit === incoming ? rawEntry : rawExit;
    }
    const curve = !((entry === 'w' && exit === 'e') || (entry === 'e' && exit === 'w') || (entry === 'n' && exit === 's') || (entry === 's' && exit === 'n'));
    out.push({
      col: cur.col,
      row: cur.row,
      entry,
      exit,
      curve,
      crossing: Boolean(cur.railCrossing || cur.isRoad),
      trestle: Boolean(cur.railTrestle || (cur.isWater && !cur.bridgeOverWater)),
      ...(out.length === 0 ? { portal: 'start' as const } : {}),
    });
    const nextTile = neighborOf(cur, exit);
    if (!nextTile || visited.has(nextTile.id)) break;
    incoming = oppositeEdge(exit);
    cur = nextTile;
  }

  if (out.length >= 2) {
    out[out.length - 1].portal = 'end';
    return out;
  }
  return [];
}

export function buildNormalizedWaypoints(
  railLine: CityRailLine | null | undefined,
  gridSize: number,
  tiles?: Tile[]
): RailWaypoint[] {
  if (!railLine) return [];
  const byCoord = new Map<string, Tile>();
  let hasAnyRailTile = false;
  if (tiles && tiles.length > 0) {
    for (const t of tiles) {
      byCoord.set(`${t.col},${t.row}`, t);
      if (t.rail) hasAnyRailTile = true;
    }
  }

  if (railLine.waypoints && railLine.waypoints.length >= 2) {
    if (!tiles || tiles.length === 0) return railLine.waypoints;
    const allMatch =
      hasAnyRailTile &&
      railLine.waypoints.every((wp) => Boolean(byCoord.get(`${wp.col},${wp.row}`)?.rail));
    if (allMatch) return railLine.waypoints;
    return hasAnyRailTile ? rebuildWaypointsFromRailTiles(tiles) : [];
  }

  if (tiles && tiles.length > 0) {
    if (hasAnyRailTile) {
      const rebuilt = rebuildWaypointsFromRailTiles(tiles);
      if (rebuilt.length >= 2) return rebuilt;
    } else {
      return [];
    }
  }

  const out: RailWaypoint[] = [];
  for (let k = 0; k < gridSize; k++) {
    const col = railLine.axis === 'row' ? k : railLine.index;
    const row = railLine.axis === 'row' ? railLine.index : k;
    const t = byCoord.get(`${col},${row}`);
    out.push({
      col,
      row,
      entry: railLine.axis === 'row' ? 'w' : 'n',
      exit: railLine.axis === 'row' ? 'e' : 's',
      curve: false,
      crossing: Boolean(t?.railCrossing || t?.isRoad),
      trestle: Boolean(t?.railTrestle || (t?.isWater && !t?.bridgeOverWater)),
      ...(k === 0 ? { portal: 'start' as const } : k === gridSize - 1 ? { portal: 'end' as const } : {}),
    });
  }
  return out;
}

export interface RailSample {
  col: number;
  row: number;
  tc: number;
  tr: number;
  wp: RailWaypoint;
}

export function sampleRailSpline(waypoints: RailWaypoint[], s: number): RailSample | null {
  const M = waypoints.length;
  if (M === 0) return null;
  const clamped = clamp(s, 0, M - 0.0001);
  const k = Math.min(M - 1, Math.max(0, Math.floor(clamped)));
  const u = clamped - k;
  const wp = waypoints[k];
  const [e0c, e0r] = edgeMidOffset(wp.entry);
  const [e1c, e1r] = edgeMidOffset(wp.exit);
  const p0c = wp.col + e0c;
  const p0r = wp.row + e0r;
  const p1c = wp.col + 0.5;
  const p1r = wp.row + 0.5;
  const p2c = wp.col + e1c;
  const p2r = wp.row + e1r;

  let col: number;
  let row: number;
  let tc: number;
  let tr: number;

  if (!wp.curve) {
    col = p0c + (p2c - p0c) * u;
    row = p0r + (p2r - p0r) * u;
    tc = p2c - p0c;
    tr = p2r - p0r;
  } else {
    const mu = 1 - u;
    col = mu * mu * p0c + 2 * mu * u * p1c + u * u * p2c;
    row = mu * mu * p0r + 2 * mu * u * p1r + u * u * p2r;
    tc = 2 * mu * (p1c - p0c) + 2 * u * (p2c - p1c);
    tr = 2 * mu * (p1r - p0r) + 2 * u * (p2r - p1r);
  }

  const len = Math.hypot(tc, tr) || 1;
  return {
    col,
    row,
    tc: tc / len,
    tr: tr / len,
    wp,
  };
}

export interface CrossingSignalCoord {
  sx: number; // relative to originX
  sy: number; // relative to originY
  sPos: number;
}

/**
 * PASS A.75: Stamps pre-baked integer-pixel track sprites, timber trestles, crossing pads,
 * raised station platforms & portal dark mouths onto `groundCanvas` with crisp nearest-neighbor scaling.
 */
export function drawBakedRailAndPlatforms(
  ctx: CanvasRenderingContext2D,
  tiles: Tile[],
  railLine: CityRailLine | null | undefined,
  gridSize: number,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  _timeOfDay: 'day' | 'dusk' | 'night',
  visitDiagonal: (fn: (tile: Tile) => void) => void
): CrossingSignalCoord[] {
  const crossingCoords: CrossingSignalCoord[] = [];
  const waypoints = buildNormalizedWaypoints(railLine, gridSize, tiles);
  const wpByCoord = new Map<string, { wp: RailWaypoint; index: number }>();
  for (let i = 0; i < waypoints.length; i++) {
    wpByCoord.set(`${waypoints[i].col},${waypoints[i].row}`, { wp: waypoints[i], index: i });
  }

  const tileW = halfW * 2;
  const tileH = halfH * 2;
  const lod = tileW >= 56 ? 'near' : 'far';
  const baseSprH = lod === 'near' ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const extraTrestleH = lod === 'near' ? PIXEL_BRIDGE_EXTRA_H : PIXEL_BRIDGE_FAR_EXTRA_H;

  visitDiagonal((tile) => {
    const sx = (tile.col - tile.row) * halfW + camX;
    const sy = (tile.col + tile.row) * halfH + camY;

    // 1. Trackside raised concrete platform apron on Main Station & Rail Stop tiles
    if ((tile.poiType === 'transit_hub' || tile.poiType === 'rail_stop') && tile.railStopFacing) {
      const spr = getPixelPlatformSprite({
        facing: tile.railStopFacing,
        isMain: tile.poiType === 'transit_hub',
        lod,
      });
      const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spr, dx, dy, dw, dh);
      ctx.restore();
    }

    if (!tile.rail) return;

    const mapped = wpByCoord.get(`${tile.col},${tile.row}`);
    const entry: RailEdge =
      tile.railEntry ?? mapped?.wp.entry ?? (tile.railAxis === 'col' ? 'n' : 'w');
    const exit: RailEdge =
      tile.railExit ?? mapped?.wp.exit ?? (tile.railAxis === 'col' ? 's' : 'e');
    const surface = tile.railTrestle ? 'trestle' : tile.railCrossing ? 'crossing' : 'ballast';
    const spr = getPixelRailTileSprite({
      entry,
      exit,
      surface,
      variant: Math.abs(tile.col * 7 + tile.row * 13),
      lod,
    });

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (surface === 'trestle') {
      const lift = Math.round(2 * zoom);
      const dx0 = Math.round(sx - halfW);
      const dy0 = Math.round(sy - lift);
      const dx1 = Math.round(sx + halfW);
      const dw = Math.max(1, dx1 - dx0);
      const dh = Math.max(1, Math.round((tileH * (baseSprH + extraTrestleH)) / baseSprH));
      ctx.drawImage(spr, dx0, dy0, dw, dh);
    } else {
      const { dx, dy, dw, dh } = computeGroundTileDrawRect(sx, sy, halfW, tileH, true);
      ctx.drawImage(spr, dx, dy, dw, dh);
    }

    if (tile.railCrossing && zoom >= 0.45) {
      const postX = sx + (-0.34) * halfW;
      const postY = sy + (0.36) * halfH;
      const pSz = Math.max(1, Math.round((tileW / (lod === 'near' ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W)) * 1.4));
      ctx.fillStyle = '#d4d6de';
      ctx.fillRect(Math.round(postX), Math.round(postY - pSz * 4), pSz, pSz * 4);
      crossingCoords.push({
        sx: Math.round(postX) - camX,
        sy: Math.round(postY - pSz * 3) - camY,
        sPos: (mapped?.index ?? 0) + 0.5,
      });
    }

    // Dark recessed tunnel mouth floor pixels at border portal entry/exit
    const portalKind = tile.railPortal ?? mapped?.wp.portal;
    if (portalKind) {
      const pEdge = portalKind === 'start' ? entry : exit;
      const [ec, er] = edgeMidOffset(pEdge);
      const mx = (tile.col + ec - (tile.row + er)) * halfW + camX;
      const my = (tile.col + ec + tile.row + er) * halfH + camY;
      const mw = Math.max(4, Math.round(7 * zoom));
      const mh = Math.max(3, Math.round(4 * zoom));
      ctx.fillStyle = '#090a0e';
      ctx.fillRect(Math.round(mx - mw * 0.5), Math.round(my - mh * 0.5), mw, mh);
    }

    ctx.restore();
  });

  return crossingCoords;
}

/**
 * Stamps crisp integer-pixel brick & limestone arch portal on `buildingsCanvas` OVER track & train!
 */
export function drawBrickPortalArchTop(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  _zoom: number,
  _timeOfDay: 'day' | 'dusk' | 'night'
): void {
  if (!tile.rail || !tile.railPortal) return;
  const edge: RailEdge | undefined =
    tile.railPortal === 'start' ? tile.railEntry : tile.railExit;
  if (!edge) return;

  const tileW = halfW * 2;
  const tileH = halfH * 2;
  const lod = tileW >= 56 ? 'near' : 'far';
  const spr = getPixelPortalArchSprite({ edge, lod });
  const sx = (tile.col - tile.row) * halfW + camX;
  const sy = (tile.col + tile.row) * halfH + camY;
  const dx0 = Math.round(sx - halfW);
  const dx1 = Math.round(sx + halfW);
  const dw = Math.max(1, dx1 - dx0);
  const dh = Math.max(1, Math.round((tileH * spr.totalH) / spr.baseH));
  const dy0 = Math.round(sy + tileH - dh);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(spr.canvas, dx0, dy0, dw, dh);
  ctx.restore();
}

export function drawCrossbuckSignalsLive(
  ctx: CanvasRenderingContext2D,
  crossings: CrossingSignalCoord[],
  trainActive: boolean,
  trainS: number,
  camX: number,
  camY: number,
  cacheZoomScale: number,
  zoom: number,
  now: number,
  isGridOut: boolean
): void {
  if (isGridOut || crossings.length === 0 || zoom < 0.45) return;
  const phase = Math.floor(now / 260) % 2;
  const px = Math.max(1, Math.round(1.6 * zoom));
  for (let i = 0; i < crossings.length; i++) {
    const cr = crossings[i];
    const x = Math.round(cr.sx * cacheZoomScale + camX);
    const y = Math.round(cr.sy * cacheZoomScale + camY);
    const nearTrain = trainActive && Math.abs(trainS - cr.sPos) <= 4.8;
    if (nearTrain) {
      ctx.fillStyle = phase === 0 ? '#ff4a40' : '#4a1c1a';
      ctx.fillRect(x - px * 2, y, px, px);
      ctx.fillStyle = phase === 1 ? '#ff4a40' : '#4a1c1a';
      ctx.fillRect(x + px, y, px, px);
    } else {
      ctx.fillStyle = '#5a2624';
      ctx.fillRect(x - px * 2, y, px, px);
      ctx.fillRect(x + px, y, px, px);
    }
  }
}

/**
 * Draws the animated multi-car train using crisp Z-buffered integer-pixel car sprites
 * (`imageSmoothingEnabled = false`) aligned to the city's pixel grid.
 */
export function drawIso3DTrain(
  ctx: CanvasRenderingContext2D,
  waypoints: RailWaypoint[],
  railLine: CityRailLine,
  headS: number,
  dir: 1 | -1,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  viewW: number,
  viewH: number,
  timeOfDay: 'day' | 'dusk' | 'night',
  isGridOut: boolean,
  prefersReduced: boolean,
  now: number
): void {
  const M = waypoints.length;
  if (M < 2) return;

  const tileW = halfW * 2;
  const lod = tileW >= 56 ? 'near' : 'far';
  const isCommuter = railLine.kind === 'commuter';
  const carCount = isCommuter ? 4 : 6;
  const carSpacing = 0.82;

  const freightPalette: Array<{ role: PixelCarRole; body: string; trim: string; roof: string }> = [
    { role: 'boxcar', body: '#8a443a', trim: '#632e27', roof: '#a66257' },
    { role: 'tanker', body: '#363b45', trim: '#22262e', roof: '#697280' },
    { role: 'container', body: '#36658c', trim: '#264966', roof: '#5a8cb5' },
    { role: 'boxcar', body: '#45634e', trim: '#304737', roof: '#63856d' },
    { role: 'caboose', body: '#9a3830', trim: '#6e251f', roof: '#bc5248' },
  ];

  interface DrawableCar {
    ci: number;
    col: number;
    row: number;
    tc: number;
    tr: number;
    trestle: boolean;
    role: PixelCarRole;
    bodyColor: string;
    trimColor: string;
    roofColor: string;
  }

  const cars: DrawableCar[] = [];
  for (let ci = 0; ci < carCount; ci++) {
    const s = headS - dir * ci * carSpacing;
    if (s < 0.08 || s > M - 0.08) continue;
    const sample = sampleRailSpline(waypoints, s);
    if (!sample) continue;
    const sx = (sample.col - sample.row) * halfW + camX;
    const sy = (sample.col + sample.row) * halfH + camY;
    if (sx < -64 || sx > viewW + 64 || sy < -64 || sy > viewH + 64) continue;

    const isLoco = ci === 0;
    let role: PixelCarRole = isLoco
      ? isCommuter
        ? 'commuter_engine'
        : 'freight_engine'
      : isCommuter
        ? 'coach'
        : freightPalette[(ci - 1) % freightPalette.length].role;
    if (!isLoco && !isCommuter && ci === carCount - 1) role = 'caboose';

    let bodyColor = '#345275';
    let trimColor = '#213650';
    let roofColor = '#c8d0d8';
    if (isLoco && !isCommuter) {
      bodyColor = '#343842';
      trimColor = '#21242b';
      roofColor = '#555b69';
    } else if (isCommuter && !isLoco) {
      bodyColor = '#8c96a3';
      trimColor = '#2e4e72';
      roofColor = '#cdd4dc';
    } else if (!isLoco) {
      const f = role === 'caboose' ? freightPalette[4] : freightPalette[(ci - 1) % 4];
      bodyColor = f.body;
      trimColor = f.trim;
      roofColor = f.roof;
    }

    cars.push({
      ci,
      col: sample.col,
      row: sample.row,
      tc: sample.tc,
      tr: sample.tr,
      trestle: Boolean(sample.wp.trestle),
      role,
      bodyColor,
      trimColor,
      roofColor,
    });
  }

  // Painter's isometric depth sort across (col + row)
  cars.sort((a, b) => a.col + a.row - (b.col + b.row));

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (const car of cars) {
    const fc = car.tc * dir;
    const fr = car.tr * dir;
    const theta = Math.atan2(fr, fc);
    const step = (Math.PI * 2) / 24;
    const qIdx = ((Math.round(theta / step) % 24) + 24) % 24;

    const spr = getPixelTrainCarSprite({
      role: car.role,
      bodyColor: car.bodyColor,
      trimColor: car.trimColor,
      roofColor: car.roofColor,
      qIdx,
      timeOfDay,
      isGridOut,
      lod,
    });

    const scale = tileW / spr.baseTileW;
    const elevPx = car.trestle ? 2 * zoom : 0;
    const cx = (car.col - car.row) * halfW + camX;
    const cy = (car.col + car.row) * halfH + camY - elevPx;

    const dw = Math.max(1, Math.round(spr.w * scale));
    const dh = Math.max(1, Math.round(spr.h * scale));
    const dx = Math.round(cx - spr.anchorX * scale);
    const dy = Math.round(cy - spr.anchorY * scale);
    ctx.drawImage(spr.canvas, dx, dy, dw, dh);

    // Crisp pixel headlight cone & stepped square exhaust puffs on engine
    if (car.role === 'freight_engine' || car.role === 'commuter_engine') {
      if (!isGridOut) {
        const beamC = car.col + fc * 0.52;
        const beamR = car.row + fr * 0.52;
        const bx = Math.round((beamC - beamR) * halfW + camX);
        const by = Math.round((beamC + beamR) * halfH + camY - elevPx);
        const pw = Math.max(2, Math.round(3.5 * zoom));
        ctx.fillStyle = timeOfDay === 'day' ? 'rgba(255, 248, 208, 0.20)' : 'rgba(255, 238, 166, 0.32)';
        ctx.fillRect(bx - pw, by - Math.round(pw * 0.5), pw * 2, pw);
      }

      if (!prefersReduced) {
        const pxStep = Math.max(2, Math.round(2.2 * zoom));
        const puffPhase = (now * 0.0036) % 1;
        const stC = car.col - fc * (0.14 + puffPhase * 0.32);
        const stR = car.row - fr * (0.14 + puffPhase * 0.32);
        const sx = Math.round((stC - stR) * halfW + camX);
        const sy = Math.round((stC + stR) * halfH + camY - elevPx - (9 + puffPhase * 6) * zoom);
        ctx.fillStyle = `rgba(198, 202, 210, ${((1 - puffPhase) * 0.36).toFixed(2)})`;
        ctx.fillRect(sx - pxStep, sy - pxStep, pxStep * 2, pxStep * 2);
      }
    }
  }

  ctx.restore();
}
