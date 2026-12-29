import { BIOME_META } from './data';
import { edgeMidOffset } from './railRenderer';
import {
  findConnector,
  getIncomingEdgeWaterProfiles,
  getRegionBufferTiles,
  getSlotForKey,
  isWaterSector,
  REGION_SLOTS,
  type RegionExitInfo,
} from './region';
import type { RegionConnectorKind, RegionSector, RegionSectorKey, RegionState } from './types';

interface EdgeAdjacency {
  n: boolean;
  s: boolean;
  e: boolean;
  w: boolean;
}

interface GhostStamp {
  key: string;
  canvas: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
  originX: number;
  originY: number;
  halfW: number;
  halfH: number;
  gridSize: number;
  adjKey: string;
}

export interface RegionCanvasCache {
  clusterSeed: number;
  stamps: Map<string, GhostStamp>;
}

const STAMP_HALF_W = 8;
const STAMP_HALF_H = 4;

function seededRng(seed: number): () => number {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  halfH: number
): void {
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + halfW, sy + halfH);
  ctx.lineTo(sx, sy + halfH * 2);
  ctx.lineTo(sx - halfW, sy + halfH);
  ctx.closePath();
}

function getAdjWaterMask(adj: EdgeAdjacency): number {
  return (adj.n ? 1 : 0) | (adj.e ? 2 : 0) | (adj.s ? 4 : 0) | (adj.w ? 8 : 0);
}

function getNeighborWaterAdjacency(region: RegionState, sector: RegionSector): EdgeAdjacency {
  const findAt = (dx: number, dy: number): RegionSector | undefined => {
    for (const slot of REGION_SLOTS) {
      if (slot.dx === dx && slot.dy === dy) return region.sectors[slot.key];
    }
    return undefined;
  };
  const nSec = findAt(sector.dx, sector.dy - 1);
  const sSec = findAt(sector.dx, sector.dy + 1);
  const eSec = findAt(sector.dx + 1, sector.dy);
  const wSec = findAt(sector.dx - 1, sector.dy);
  return {
    n: Boolean(nSec && isWaterSector(nSec)),
    s: Boolean(sSec && isWaterSector(sSec)),
    e: Boolean(eSec && isWaterSector(eSec)),
    w: Boolean(wSec && isWaterSector(wSec)),
  };
}

function bakeGhostStamp(
  sector: RegionSector,
  gridSize: number,
  adjWater: EdgeAdjacency,
  incomingWater: { n?: string; s?: string; e?: string; w?: string },
  adjKey: string
): GhostStamp {
  const halfW = STAMP_HALF_W;
  const halfH = STAMP_HALF_H;
  // Tight padding with zero drop-slab cliffs so all 9 macrotiles sit flush on one flat plane
  const padX = 2;
  const padTop = 28;
  const padBottom = 4;
  const spanW = gridSize * halfW * 2;
  const spanH = gridSize * halfH * 2;
  const logicalW = spanW + padX * 2;
  const logicalH = spanH + padTop + padBottom;
  const originX = logicalW / 2;
  const originY = padTop;

  const canvas = document.createElement('canvas');
  canvas.width = logicalW;
  canvas.height = logicalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { key: sector.id, canvas, logicalW, logicalH, originX, originY, halfW, halfH, gridSize, adjKey };
  }

  const rng = seededRng(sector.seed);
  const baseX = (c: number, r: number) => (c - r) * halfW + originX;
  const baseY = (c: number, r: number) => (c + r) * halfH + originY;

  // Main surface footprint diamond (expand by 0.6px to seal hairline cracks on fractional zooms)
  const totalHW = gridSize * halfW;
  const totalHH = gridSize * halfH;
  const topX = originX;
  const topY = originY;
  const rightX = originX + totalHW;
  const rightY = originY + totalHH;
  const botX = originX;
  const botY = originY + totalHH * 2;
  const leftX = originX - totalHW;
  const leftY = originY + totalHH;

  ctx.beginPath();
  ctx.moveTo(topX, topY - 0.6);
  ctx.lineTo(rightX + 0.6, rightY);
  ctx.lineTo(botX, botY + 0.6);
  ctx.lineTo(leftX - 0.6, leftY);
  ctx.closePath();
  const biomeMeta = BIOME_META[sector.biome ?? 'temperate'];
  if (isWaterSector(sector)) {
    // Exact midtone match to pixelWaterSprites.ts so active city water flows seamlessly into neighbor water
    ctx.fillStyle = sector.kind === 'ocean' ? '#0f2636' : '#0f2638';
  } else {
    ctx.fillStyle = biomeMeta.ghostFill;
  }
  ctx.fill();

  // Interior subtle texture per sector type
  if (isWaterSector(sector)) {
    // Continuous edge-to-edge contour waves that align across neighboring water sectors
    ctx.strokeStyle = sector.kind === 'ocean' ? 'rgba(38, 89, 122, 0.42)' : 'rgba(29, 74, 105, 0.46)';
    ctx.lineWidth = 1;
    for (let r = 1; r < gridSize; r += 3) {
      ctx.beginPath();
      const sx1 = baseX(0, r);
      const sy1 = baseY(0, r) + halfH;
      const sx2 = baseX(gridSize, r);
      const sy2 = baseY(gridSize, r) + halfH;
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }
    // Channel buoys kept softly inside open water
    ctx.fillStyle = 'rgba(170, 200, 224, 0.30)';
    for (let i = 0; i < 6; i++) {
      const bc = 4 + Math.floor(rng() * (gridSize - 8));
      const br = 4 + Math.floor(rng() * (gridSize - 8));
      ctx.fillRect(Math.round(baseX(bc, br)), Math.round(baseY(bc, br) + halfH), 2, 2);
    }
  } else if (sector.kind === 'town') {
    const mid = (gridSize - 1) / 2;
    // Main cross roads cutting through woods
    for (let i = 0; i < gridSize; i++) {
      drawDiamond(ctx, baseX(Math.floor(mid), i), baseY(Math.floor(mid), i), halfW, halfH);
      ctx.fillStyle = 'rgba(66, 70, 78, 0.65)';
      ctx.fill();
      drawDiamond(ctx, baseX(i, Math.floor(mid)), baseY(i, Math.floor(mid)), halfW, halfH);
      ctx.fillStyle = 'rgba(66, 70, 78, 0.65)';
      ctx.fill();
    }
    // Compact low-rise town center + woods outside
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        if (c === Math.floor(mid) || r === Math.floor(mid)) continue;
        const dist = Math.hypot(c - mid, r - mid);
        const sx = baseX(c, r);
        const sy = baseY(c, r);
        if (dist <= 6.2) {
          drawDiamond(ctx, sx, sy, halfW, halfH);
          ctx.fillStyle = rng() < 0.35 ? 'rgba(62, 65, 74, 0.55)' : 'rgba(38, 42, 46, 0.65)';
          ctx.fill();
          if (rng() < 0.58) {
            const bh = 3 + rng() * 6;
            ctx.fillStyle = 'rgba(104, 108, 120, 0.42)';
            ctx.fillRect(Math.round(sx - 3), Math.round(sy + halfH - bh), 6, bh);
            ctx.fillStyle = 'rgba(140, 144, 158, 0.25)';
            ctx.fillRect(Math.round(sx - 3), Math.round(sy + halfH - bh), 6, 1.5);
          }
        } else if (rng() < 0.62) {
          // Biome-tinted outer nature pixel cluster
          if (sector.biome === 'desert') {
            ctx.fillStyle = rng() < 0.5 ? 'rgba(98, 76, 52, 0.56)' : 'rgba(78, 62, 42, 0.52)';
          } else if (sector.biome === 'coastal') {
            ctx.fillStyle = rng() < 0.5 ? 'rgba(92, 86, 66, 0.52)' : 'rgba(66, 78, 56, 0.50)';
          } else {
            ctx.fillStyle = rng() < 0.5 ? 'rgba(46, 62, 50, 0.58)' : 'rgba(35, 50, 40, 0.55)';
          }
          ctx.fillRect(Math.round(sx - 2), Math.round(sy + halfH - 2), 4, 3);
        }
      }
    }
  } else {
    // Full desaturated ghost city grid
    const riverAxis = Math.floor(gridSize * (0.3 + rng() * 0.4));
    const hasRiver = (sector.geographyType ?? '').includes('river');
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const sx = baseX(c, r);
        const sy = baseY(c, r);
        const isRoad = c % 4 === 0 || r % 4 === 0;
        const isRiver = hasRiver && Math.abs(r - riverAxis) <= 1;
        if (isRiver) {
          drawDiamond(ctx, sx, sy, halfW, halfH);
          ctx.fillStyle = 'rgba(26, 48, 66, 0.78)';
          ctx.fill();
          continue;
        }
        if (isRoad) {
          drawDiamond(ctx, sx, sy, halfW, halfH);
          ctx.fillStyle = 'rgba(54, 56, 64, 0.7)';
          ctx.fill();
          continue;
        }
        const distCenter = Math.hypot(c - gridSize / 2, r - gridSize / 2);
        const downtown = distCenter < gridSize * 0.26;
        if (rng() < (downtown ? 0.85 : 0.64)) {
          const bh = downtown ? 8 + rng() * 14 : 3 + rng() * 7;
          const bw = downtown ? 7 : 6;
          // Left face
          ctx.fillStyle = downtown ? 'rgba(92, 95, 108, 0.48)' : 'rgba(72, 74, 84, 0.42)';
          ctx.fillRect(Math.round(sx - bw / 2), Math.round(sy + halfH - bh), bw / 2, bh);
          // Right face (darker)
          ctx.fillStyle = downtown ? 'rgba(58, 60, 70, 0.54)' : 'rgba(46, 48, 56, 0.48)';
          ctx.fillRect(Math.round(sx), Math.round(sy + halfH - bh), bw / 2, bh);
          // Roof highlight
          ctx.fillStyle = downtown ? 'rgba(136, 138, 152, 0.36)' : 'rgba(104, 106, 118, 0.26)';
          ctx.fillRect(Math.round(sx - bw / 2), Math.round(sy + halfH - bh), bw, 1.5);
          // Occasional faint pale window speck
          if (downtown && rng() < 0.35) {
            ctx.fillStyle = 'rgba(205, 198, 178, 0.3)';
            ctx.fillRect(Math.round(sx - 2), Math.round(sy + halfH - bh + 3), 1.5, 1.5);
          }
        }
      }
    }
  }

  // Paint ghost rail corridor & station pad across neighboring land sector stamps
  if (!isWaterSector(sector) && sector.hasRail) {
    const railLine = sector.snapshot?.city.railLine ?? sector.previewRailLine;
    const waypoints = railLine?.waypoints;

    if (waypoints && waypoints.length >= 2) {
      const traceSpline = () => {
        ctx.beginPath();
        for (let k = 0; k < waypoints.length; k++) {
          const wp = waypoints[k];
          const [ec0, er0] = edgeMidOffset(wp.entry);
          const [ec1, er1] = edgeMidOffset(wp.exit);
          const x0 = baseX(wp.col + ec0, wp.row + er0);
          const y0 = baseY(wp.col + ec0, wp.row + er0);
          const x1 = baseX(wp.col + 0.5, wp.row + 0.5);
          const y1 = baseY(wp.col + 0.5, wp.row + 0.5);
          const x2 = baseX(wp.col + ec1, wp.row + er1);
          const y2 = baseY(wp.col + ec1, wp.row + er1);
          if (k === 0) ctx.moveTo(x0, y0);
          if (wp.curve) ctx.quadraticCurveTo(x1, y1, x2, y2);
          else ctx.lineTo(x2, y2);
        }
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(54, 48, 42, 0.78)';
      ctx.lineWidth = 3.6;
      traceSpline();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(156, 166, 180, 0.68)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([2.5, 2.5]);
      traceSpline();
      ctx.stroke();
      ctx.setLineDash([]);

      const stops = railLine?.stops;
      if (stops && stops.length > 0) {
        for (const st of stops) {
          const stX = baseX(st.col + 0.5, st.row + 0.5);
          const stY = baseY(st.col + 0.5, st.row + 0.5);
          if (st.isMain) {
            ctx.fillStyle = 'rgba(32, 42, 56, 0.85)';
            ctx.fillRect(Math.round(stX - 3.5), Math.round(stY - 2.5), 7, 5);
            ctx.fillStyle = 'rgba(118, 178, 232, 0.88)';
            ctx.fillRect(Math.round(stX - 2.5), Math.round(stY - 1.5), 5, 3);
          } else {
            ctx.fillStyle = 'rgba(111, 162, 212, 0.68)';
            ctx.fillRect(Math.round(stX - 1.5), Math.round(stY - 1.5), 3, 3);
          }
        }
      } else {
        const midWp = waypoints[Math.floor(waypoints.length / 2)];
        const stX = baseX(midWp.col + 0.5, midWp.row + 0.5);
        const stY = baseY(midWp.col + 0.5, midWp.row + 0.5);
        ctx.fillStyle = 'rgba(111, 162, 212, 0.72)';
        ctx.fillRect(Math.round(stX - 2.5), Math.round(stY - 2), 5, 4);
      }
      ctx.restore();
    } else {
      const portals: Array<{ edge: 'n' | 's' | 'w' | 'e'; c: number; r: number }> = [];
      if (sector.edgeRailCols?.n?.length) portals.push({ edge: 'n', c: sector.edgeRailCols.n[0], r: 0 });
      if (sector.edgeRailCols?.s?.length) portals.push({ edge: 's', c: sector.edgeRailCols.s[0], r: gridSize - 1 });
      if (sector.edgeRailRows?.w?.length) portals.push({ edge: 'w', c: 0, r: sector.edgeRailRows.w[0] });
      if (sector.edgeRailRows?.e?.length) portals.push({ edge: 'e', c: gridSize - 1, r: sector.edgeRailRows.e[0] });

      if (portals.length >= 2) {
        const pA = portals[0];
        const pB = portals[1];
        const [eA0, eA1] = edgeMidOffset(pA.edge);
        const [eB0, eB1] = edgeMidOffset(pB.edge);
        const ax = baseX(pA.c + eA0, pA.r + eA1);
        const ay = baseY(pA.c + eA0, pA.r + eA1);
        const bx = baseX(pB.c + eB0, pB.r + eB1);
        const by = baseY(pB.c + eB0, pB.r + eB1);
        const isPerp =
          ((pA.edge === 'n' || pA.edge === 's') && (pB.edge === 'w' || pB.edge === 'e')) ||
          ((pB.edge === 'n' || pB.edge === 's') && (pA.edge === 'w' || pA.edge === 'e'));
        const isAlignedOpp = !isPerp && ((pA.edge === 'n' || pA.edge === 's') ? pA.c === pB.c : pA.r === pB.r);

        const traceFallback = () => {
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          if (isPerp) {
            const cornerC = pA.edge === 'n' || pA.edge === 's' ? pA.c : pB.c;
            const cornerR = pA.edge === 'n' || pA.edge === 's' ? pB.r : pA.r;
            ctx.lineTo(baseX(cornerC + 0.5, cornerR + 0.5), baseY(cornerC + 0.5, cornerR + 0.5));
          } else if (!isAlignedOpp) {
            const mid = Math.floor(gridSize / 2);
            if (pA.edge === 'w' || pA.edge === 'e') {
              ctx.lineTo(baseX(mid + 0.5, pA.r + 0.5), baseY(mid + 0.5, pA.r + 0.5));
              ctx.lineTo(baseX(mid + 0.5, pB.r + 0.5), baseY(mid + 0.5, pB.r + 0.5));
            } else {
              ctx.lineTo(baseX(pA.c + 0.5, mid + 0.5), baseY(pA.c + 0.5, mid + 0.5));
              ctx.lineTo(baseX(pB.c + 0.5, mid + 0.5), baseY(pB.c + 0.5, mid + 0.5));
            }
          }
          ctx.lineTo(bx, by);
        };

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(54, 48, 42, 0.72)';
        ctx.lineWidth = 3.6;
        traceFallback();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(138, 146, 158, 0.56)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([2.5, 2.5]);
        traceFallback();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  // Paint snapshot turf & player-owned blocks from previously visited cities
  if (!isWaterSector(sector) && sector.snapshot && sector.snapshot.tilePatches.length > 0) {
    const gangColorMap = new Map<string, string>();
    for (const gs of sector.snapshot.gangSummaries ?? []) {
      gangColorMap.set(gs.id, gs.color);
    }
    for (const lg of sector.snapshot.localGangs ?? []) {
      if (!gangColorMap.has(lg.id)) gangColorMap.set(lg.id, lg.color);
    }
    for (const patch of sector.snapshot.tilePatches) {
      const parts = patch.id.split(',');
      if (parts.length !== 2) continue;
      const c = Number(parts[0]);
      const r = Number(parts[1]);
      if (!Number.isFinite(c) || !Number.isFinite(r) || c < 0 || r < 0 || c >= gridSize || r >= gridSize) continue;
      const sx = baseX(c, r);
      const sy = baseY(c, r);
      if (patch.owner === 'player') {
        drawDiamond(ctx, sx, sy, halfW, halfH);
        ctx.fillStyle = 'rgba(214, 167, 84, 0.36)';
        ctx.fill();
        ctx.fillStyle = 'rgba(236, 200, 120, 0.78)';
        ctx.fillRect(Math.round(sx - 1), Math.round(sy + halfH - 2), 2, 2);
      } else {
        const gId = patch.gangId ?? patch.turfOwnerId;
        const gColor = gId ? gangColorMap.get(gId) : undefined;
        if (gColor) {
          ctx.save();
          ctx.globalAlpha = 0.24;
          drawDiamond(ctx, sx, sy, halfW, halfH);
          ctx.fillStyle = gColor;
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // Blackout crisis dims sector skyline; active police sweep adds faint cruiser markers
  if (!isWaterSector(sector) && sector.crisisHint === 'blackout') {
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, rightY);
    ctx.lineTo(botX, botY);
    ctx.lineTo(leftX, leftY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(5, 7, 12, 0.42)';
    ctx.fill();
  }
  if (!isWaterSector(sector) && sector.policeSweepActive) {
    const mid = Math.floor(gridSize / 2);
    const patrolSpots: Array<[number, number]> = [
      [4, mid],
      [mid, 4],
      [gridSize - 5, mid],
      [mid, gridSize - 5],
    ];
    patrolSpots.forEach(([pc, pr], idx) => {
      const px = baseX(pc, pr);
      const py = baseY(pc, pr) + halfH;
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(220, 72, 72, 0.75)' : 'rgba(92, 162, 232, 0.75)';
      ctx.fillRect(Math.round(px - 1.5), Math.round(py - 1), 3, 2);
    });
  }

  // Paint subtle matching lake/river continuations onto ghost land stamps from adjacent sectors
  if (!isWaterSector(sector)) {
    const paintInlet = (edge: 'n' | 's' | 'w' | 'e', prof?: string) => {
      if (!prof) return;
      for (let i = 0; i < Math.min(gridSize, prof.length); i++) {
        const ch = prof[i];
        if (ch !== '1' && ch !== '2') continue;
        const depth = ch === '2' ? 4 : 5;
        for (let d = 0; d < depth; d++) {
          const c = edge === 'n' || edge === 's' ? i : edge === 'w' ? d : gridSize - 1 - d;
          const r = edge === 'w' || edge === 'e' ? i : edge === 'n' ? d : gridSize - 1 - d;
          drawDiamond(ctx, baseX(c, r), baseY(c, r), halfW, halfH);
          ctx.fillStyle = ch === '2' ? '#0f2638' : '#0f2636';
          ctx.fill();
        }
      }
    };
    paintInlet('n', incomingWater.n);
    paintInlet('s', incomingWater.s);
    paintInlet('w', incomingWater.w);
    paintInlet('e', incomingWater.e);
  }

  // Seamless edge seams: suppress internal border between touching water sectors;
  // draw soft coastal shore rim on water<->land edges and faint hairline on land<->land edges.
  const selfWater = isWaterSector(sector);
  const drawEdge = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    neighborIsWater: boolean
  ) => {
    if (selfWater && neighborIsWater) return; // Continuous merged water expanse!
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    if (selfWater || neighborIsWater) {
      ctx.strokeStyle = 'rgba(110, 158, 196, 0.22)';
      ctx.lineWidth = 1.2;
    } else {
      ctx.strokeStyle = 'rgba(216, 212, 200, 0.14)';
      ctx.lineWidth = 0.9;
    }
    ctx.stroke();
  };
  // Isometric edge mapping: N (row=0) top->right, E (col=N-1) right->bot, S (row=N-1) bot->left, W (col=0) left->top
  drawEdge(topX, topY, rightX, rightY, adjWater.n);
  drawEdge(rightX, rightY, botX, botY, adjWater.e);
  drawEdge(botX, botY, leftX, leftY, adjWater.s);
  drawEdge(leftX, leftY, topX, topY, adjWater.w);

  return { key: sector.id, canvas, logicalW, logicalH, originX, originY, halfW, halfH, gridSize, adjKey };
}

function getOrBakeStamp(
  cache: RegionCanvasCache,
  region: RegionState,
  sector: RegionSector,
  gridSize: number
): GhostStamp {
  const adjWater = getNeighborWaterAdjacency(region, sector);
  const incomingWater = getIncomingEdgeWaterProfiles(region, sector);
  const snapCount = sector.snapshot?.tilePatches?.length ?? 0;
  const gangCount = sector.snapshot?.gangSummaries?.length ?? 0;
  const railLine = sector.snapshot?.city.railLine ?? sector.previewRailLine;
  const wpCount = railLine?.waypoints?.length ?? 0;
  const midWp = wpCount > 0 ? railLine!.waypoints![Math.floor(wpCount / 2)] : undefined;
  const stopSig = (railLine?.stops ?? []).map((s) => `${s.col},${s.row},${s.isMain ? 1 : 0}`).join(';');
  const railSig = sector.hasRail
    ? `1:${sector.edgeRailCols?.n?.[0] ?? ''},${sector.edgeRailCols?.s?.[0] ?? ''},${sector.edgeRailRows?.w?.[0] ?? ''},${sector.edgeRailRows?.e?.[0] ?? ''}:${railLine?.shape ?? ''}:${wpCount}:${midWp ? `${midWp.col},${midWp.row}` : ''}:${stopSig}`
    : '0';
  const adjKey = `${getAdjWaterMask(adjWater)}:${incomingWater.n ?? ''}:${incomingWater.e ?? ''}:${incomingWater.s ?? ''}:${incomingWater.w ?? ''}:${sector.lastVisitedTurn ?? 0}:${sector.crisisHint ?? ''}:${sector.policeSweepActive ? 1 : 0}:${snapCount}:${gangCount}:${railSig}`;
  const existing = cache.stamps.get(sector.id);
  if (existing && existing.gridSize === gridSize && existing.adjKey === adjKey) return existing;
  const baked = bakeGhostStamp(sector, gridSize, adjWater, incomingWater, adjKey);
  cache.stamps.set(sector.id, baked);
  return baked;
}

function pickNearestCoord(coords: number[] | undefined, fallback: number): number {
  if (!coords || coords.length === 0) return fallback;
  let best = coords[0];
  let bestDist = Math.abs(best - fallback);
  for (let i = 1; i < coords.length; i++) {
    const d = Math.abs(coords[i] - fallback);
    if (d < bestDist) {
      best = coords[i];
      bestDist = d;
    }
  }
  return best;
}

function drawConnectorStrip(
  ctx: CanvasRenderingContext2D,
  activeDx: number,
  activeDy: number,
  gridSize: number,
  bufferTiles: number,
  kind: RegionConnectorKind,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  now: number,
  alphaScale: number,
  activeSector?: RegionSector,
  targetSector?: RegionSector
): void {
  const mid = Math.floor(gridSize / 2);
  // With flush macrotiles (bufferTiles === 0), draw a subtle cross-border stitch straddling the shared edge
  const reach = Math.max(1.8, bufferTiles > 0 ? bufferTiles : 2.2);
  let c1 = mid;
  let r1 = mid;
  let c2 = mid;
  let r2 = mid;

  if (activeDx === 0 && activeDy === -1) {
    const colA = pickNearestCoord(activeSector?.edgeRoadCols?.n, mid);
    const colB = pickNearestCoord(targetSector?.edgeRoadCols?.s, colA);
    c1 = colA;
    c2 = colB;
    r1 = 0.6;
    r2 = -reach;
  } else if (activeDx === 0 && activeDy === 1) {
    const colA = pickNearestCoord(activeSector?.edgeRoadCols?.s, mid);
    const colB = pickNearestCoord(targetSector?.edgeRoadCols?.n, colA);
    c1 = colA;
    c2 = colB;
    r1 = gridSize - 1.6;
    r2 = gridSize - 1 + reach;
  } else if (activeDx === -1 && activeDy === 0) {
    const rowA = pickNearestCoord(activeSector?.edgeRoadRows?.w, mid);
    const rowB = pickNearestCoord(targetSector?.edgeRoadRows?.e, rowA);
    r1 = rowA;
    r2 = rowB;
    c1 = 0.6;
    c2 = -reach;
  } else if (activeDx === 1 && activeDy === 0) {
    const rowA = pickNearestCoord(activeSector?.edgeRoadRows?.e, mid);
    const rowB = pickNearestCoord(targetSector?.edgeRoadRows?.w, rowA);
    r1 = rowA;
    r2 = rowB;
    c1 = gridSize - 1.6;
    c2 = gridSize - 1 + reach;
  } else {
    c1 = activeDx < 0 ? 0.5 : gridSize - 1.5;
    r1 = activeDy < 0 ? 0.5 : gridSize - 1.5;
    c2 = activeDx < 0 ? -reach * 0.75 : gridSize - 1 + reach * 0.75;
    r2 = activeDy < 0 ? -reach * 0.75 : gridSize - 1 + reach * 0.75;
  }

  const x1 = (c1 - r1) * halfW + camX;
  const y1 = (c1 + r1) * halfH + camY + halfH;
  const x2 = (c2 - r2) * halfW + camX;
  const y2 = (c2 + r2) * halfH + camY + halfH;

  ctx.save();
  ctx.globalAlpha = Math.max(0.22, Math.min(0.88, alphaScale));

  if (kind === 'highway') {
    ctx.strokeStyle = '#2d3038';
    ctx.lineWidth = Math.max(3, 10 * zoom);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(204, 184, 128, 0.42)';
    ctx.lineWidth = Math.max(0.8, 1.4 * zoom);
    ctx.setLineDash([4 * zoom, 5 * zoom]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving faint headlights
    const t1 = (now * 0.00018) % 1;
    const t2 = (1 - ((now * 0.00014 + 0.4) % 1)) % 1;
    ctx.fillStyle = 'rgba(240, 224, 170, 0.65)';
    ctx.fillRect(x1 + (x2 - x1) * t1 - 1.5, y1 + (y2 - y1) * t1 - 1.5, 3, 3);
    ctx.fillStyle = 'rgba(218, 98, 92, 0.55)';
    ctx.fillRect(x1 + (x2 - x1) * t2 - 1.5, y1 + (y2 - y1) * t2 - 1.5, 3, 3);
  } else if (kind === 'bridge') {
    // Water under bridge
    ctx.strokeStyle = 'rgba(22, 42, 60, 0.65)';
    ctx.lineWidth = Math.max(6, 20 * zoom);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Concrete deck
    ctx.strokeStyle = '#4c515d';
    ctx.lineWidth = Math.max(3, 9 * zoom);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Deck rail accent
    ctx.strokeStyle = 'rgba(182, 188, 202, 0.45)';
    ctx.lineWidth = Math.max(0.8, 1.2 * zoom);
    ctx.setLineDash([3 * zoom, 3 * zoom]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    const tb = (now * 0.00022) % 1;
    ctx.fillStyle = 'rgba(235, 224, 186, 0.72)';
    ctx.fillRect(x1 + (x2 - x1) * tb - 1.5, y1 + (y2 - y1) * tb - 1.5, 3, 3);
  } else if (kind === 'ferry' || kind === 'boat_lane') {
    ctx.strokeStyle = 'rgba(92, 152, 198, 0.46)';
    ctx.lineWidth = Math.max(1, 2.2 * zoom);
    ctx.setLineDash([5 * zoom, 6 * zoom]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving ferry marker
    const tf = (Math.sin(now * 0.00045) + 1) * 0.5;
    const fx = x1 + (x2 - x1) * tf;
    const fy = y1 + (y2 - y1) * tf;
    ctx.fillStyle = 'rgba(196, 224, 246, 0.8)';
    ctx.fillRect(fx - 2.5, fy - 2, 5, 4);
  } else if (kind === 'woods') {
    ctx.strokeStyle = 'rgba(68, 76, 62, 0.65)';
    ctx.lineWidth = Math.max(2, 6 * zoom);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else {
    // shoreline
    ctx.strokeStyle = 'rgba(122, 128, 122, 0.38)';
    ctx.lineWidth = Math.max(2, 8 * zoom);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawRegionGhostLayer(
  ctx: CanvasRenderingContext2D,
  region: RegionState,
  cache: RegionCanvasCache,
  gridSize: number,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  viewW: number,
  viewH: number,
  now: number,
  hoveredSectorKey: RegionSectorKey | null,
  leadSectorKeys?: Set<RegionSectorKey>
): void {
  if (cache.clusterSeed !== region.clusterSeed) {
    cache.clusterSeed = region.clusterSeed;
    cache.stamps.clear();
  }

  const activeSlot = getSlotForKey(region.activeSectorKey);
  const bufferTiles = getRegionBufferTiles(region);
  // Slightly stronger ghost visibility as player zooms out to inspect the region
  const zoomAlpha = Math.max(0.32, Math.min(0.72, 0.72 - zoom * 0.36));

  // 1. Draw all 8 neighbor ghost stamps sorted back-to-front in iso order (flush edge-to-edge)
  const drawList = REGION_SLOTS.filter((s) => s.key !== region.activeSectorKey)
    .map((slot) => {
      const rdx = slot.dx - activeSlot.dx;
      const rdy = slot.dy - activeSlot.dy;
      return { slot, rdx, rdy, depth: rdx + rdy };
    })
    .sort((a, b) => a.depth - b.depth);

  for (const item of drawList) {
    const sector = region.sectors[item.slot.key];
    if (!sector) continue;
    const colOff = item.rdx * (gridSize + bufferTiles);
    const rowOff = item.rdy * (gridSize + bufferTiles);
    const stampTopX = (colOff - rowOff) * halfW + camX;
    const stampTopY = (colOff + rowOff) * halfH + camY;

    const spanW = gridSize * halfW * 2;
    const spanH = gridSize * halfH * 2;
    if (
      stampTopX + spanW < -120 ||
      stampTopX - spanW > viewW + 120 ||
      stampTopY + spanH < -120 ||
      stampTopY > viewH + 120
    ) {
      continue;
    }

    const stamp = getOrBakeStamp(cache, region, sector, gridSize);
    const scaleX = halfW / stamp.halfW;
    const scaleY = halfH / stamp.halfH;
    const drawX = stampTopX - stamp.originX * scaleX;
    const drawY = stampTopY - stamp.originY * scaleY;
    const isHovered = hoveredSectorKey === sector.key;

    ctx.save();
    ctx.globalAlpha = isHovered ? Math.min(0.86, zoomAlpha + 0.28) : zoomAlpha;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(stamp.canvas, drawX, drawY, stamp.logicalW * scaleX, stamp.logicalH * scaleY);
    ctx.restore();

    const centerX = stampTopX;
    const centerY = stampTopY + gridSize * halfH;

    // Subtle red/amber haze for sweeps, active border raids, or crisis hints on off-screen land sectors
    const hasRaid = Boolean(sector.borderRaid);
    const hasAlly = Boolean(
      sector.snapshot?.gangSummaries?.some(
        (gs) => gs.isSatellite || gs.regionalPosture === 'allied'
      )
    );
    if (sector.policeSweepActive || sector.crisisHint || hasRaid) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(stampTopX, stampTopY);
      ctx.lineTo(stampTopX + gridSize * halfW, stampTopY + gridSize * halfH);
      ctx.lineTo(stampTopX, stampTopY + gridSize * halfH * 2);
      ctx.lineTo(stampTopX - gridSize * halfW, stampTopY + gridSize * halfH);
      ctx.closePath();
      ctx.fillStyle = hasRaid || sector.policeSweepActive
        ? 'rgba(178, 58, 58, 0.16)'
        : 'rgba(200, 150, 62, 0.12)';
      ctx.fill();
      ctx.restore();
    }

    // Gentle animated water shimmer specks on ocean/lake neighbors
    if (isWaterSector(sector)) {
      ctx.save();
      const pulse = 0.25 + 0.2 * Math.sin(now * 0.002 + sector.seed * 0.01);
      ctx.fillStyle = `rgba(148, 204, 240, ${pulse.toFixed(2)})`;
      for (let i = 0; i < 6; i++) {
        const ox = ((i * 53 + sector.seed) % 13 - 6) * halfW * 1.4;
        const oy = ((i * 29 + sector.seed) % 9 - 4) * halfH * 1.8;
        ctx.fillRect(Math.round(centerX + ox), Math.round(centerY + oy), Math.max(2, 5 * zoom), Math.max(1, 2 * zoom));
      }
      ctx.restore();
    }

    const hasLead = Boolean(leadSectorKeys?.has(sector.key));

    // Hover, border-raid, or active-lead outline diamond (crisp unboxed feedback)
    if (isHovered || hasLead || hasRaid) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(stampTopX, stampTopY);
      ctx.lineTo(stampTopX + gridSize * halfW, stampTopY + gridSize * halfH);
      ctx.lineTo(stampTopX, stampTopY + gridSize * halfH * 2);
      ctx.lineTo(stampTopX - gridSize * halfW, stampTopY + gridSize * halfH);
      ctx.closePath();
      ctx.strokeStyle = isHovered
        ? isWaterSector(sector)
          ? 'rgba(111, 162, 212, 0.92)'
          : 'rgba(236, 235, 228, 0.9)'
        : hasRaid
          ? `rgba(217, 99, 99, ${(0.48 + 0.26 * Math.sin(now * 0.005)).toFixed(2)})`
          : `rgba(214, 167, 84, ${(0.42 + 0.25 * Math.sin(now * 0.004)).toFixed(2)})`;
      ctx.lineWidth = isHovered ? 1.8 : 1.3;
      ctx.stroke();
      ctx.restore();
    }

    // Floating unboxed sector label with zoom-gated detail (avoids text soup when zoomed far out)
    if (zoom <= 0.9 || isHovered || hasLead || hasRaid) {
      const fontSize = Math.max(10, Math.min(13, Math.round(11 + (0.6 - zoom) * 4)));
      const showSubLine = zoom >= 0.28 || isHovered || hasLead || hasRaid;
      const biomeShort = sector.biome ? BIOME_META[sector.biome].shortLabel : '';
      const satVal = sector.saturation ?? 0;
      const satTag = satVal >= 60 ? ' · Sat' : satVal >= 25 ? ' · Warm' : ' · Fresh';
      const raidTag = hasRaid ? ` · Raid ${sector.borderRaid?.aggressorTag ?? ''}` : '';
      const allyTag = !hasRaid && hasAlly ? ' · Ally' : '';
      const crisisTag = sector.crisisHint ? ` · ${sector.crisisHint.charAt(0).toUpperCase()}${sector.crisisHint.slice(1)}` : '';
      const subText = isWaterSector(sector)
        ? `${sector.kind === 'ocean' ? 'Ocean' : 'Lake'} · ${sector.populationLabel}`
        : `${biomeShort ? `${biomeShort} ` : ''}${sector.kind === 'city' ? 'City' : 'Town'} · H${sector.heatLevel}${sector.hasRail ? ' · Rail' : ''}${sector.policeSweepActive ? ' · Sweep' : crisisTag}${raidTag}${allyTag}${satTag}`;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (hasLead || hasRaid) {
        const bob = Math.sin(now * 0.005 + sector.seed * 0.02) * 2.5;
        const dx = Math.round(centerX);
        const dy = Math.round(centerY - fontSize - 10 + bob);
        const r = Math.max(4.5, Math.min(7, fontSize * 0.52));
        ctx.beginPath();
        ctx.moveTo(dx, dy - r);
        ctx.lineTo(dx + r, dy);
        ctx.lineTo(dx, dy + r);
        ctx.lineTo(dx - r, dy);
        ctx.closePath();
        ctx.fillStyle = hasLead ? '#d6a754' : '#d96363';
        ctx.fill();
        ctx.strokeStyle = '#0a0a0c';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillText(sector.name, centerX + 1, centerY - 5);
      ctx.fillStyle = isHovered
        ? '#ecebe4'
        : hasRaid
          ? '#f0a3a3'
          : hasLead
            ? '#f0d28b'
            : isWaterSector(sector)
              ? 'rgba(176, 214, 242, 0.88)'
              : 'rgba(224, 220, 208, 0.84)';
      ctx.fillText(sector.name, centerX, centerY - 6);

      if (showSubLine) {
        const subFontSize = Math.max(9.5, fontSize - 1.5);
        ctx.font = `500 ${subFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = 'rgba(0,0,0,0.82)';
        ctx.fillText(subText, centerX + 1, centerY + 9);
        ctx.fillStyle = hasRaid || sector.policeSweepActive
          ? 'rgba(232, 134, 134, 0.94)'
          : sector.crisisHint || hasLead || isHovered
            ? '#e2ba6e'
            : hasAlly
              ? 'rgba(116, 204, 150, 0.88)'
              : 'rgba(172, 170, 184, 0.88)';
        ctx.fillText(subText, centerX, centerY + 8);
      }
      ctx.restore();
    }
  }

  // 2. Draw subtle flush cross-border connector stitches (roads, bridges, ferries, backroads) across the shared seams
  const activeSector = region.sectors[region.activeSectorKey];
  for (const slot of REGION_SLOTS) {
    if (slot.key === region.activeSectorKey) continue;
    const sec = region.sectors[slot.key];
    if (!sec) continue;
    const rdx = slot.dx - activeSlot.dx;
    const rdy = slot.dy - activeSlot.dy;
    if (Math.abs(rdx) > 1 || Math.abs(rdy) > 1) continue;
    const conn = findConnector(region, region.activeSectorKey, slot.key);
    if (!conn) continue;
    drawConnectorStrip(
      ctx,
      rdx,
      rdy,
      gridSize,
      bufferTiles,
      conn.kind,
      camX,
      camY,
      halfW,
      halfH,
      zoom,
      now,
      hoveredSectorKey === slot.key ? 0.9 : zoomAlpha + 0.12,
      activeSector,
      sec
    );

    // Cross-border rail connector stitch & animated pixel shuttle train when both cardinal neighbors carry rail
    const isCardinal = Math.abs(rdx) + Math.abs(rdy) === 1;
    if (isCardinal && activeSector?.hasRail && sec?.hasRail && !isWaterSector(activeSector) && !isWaterSector(sec)) {
      const reach = Math.max(1.8, bufferTiles > 0 ? bufferTiles : 2.2);
      let rc1 = 0;
      let rr1 = 0;
      let rc2 = 0;
      let rr2 = 0;
      let hasPair = false;
      if (rdx === 0 && rdy === -1) {
        const a = activeSector.edgeRailCols?.n?.[0];
        const b = sec.edgeRailCols?.s?.[0];
        if (a !== undefined && b !== undefined) {
          rc1 = a; rr1 = 0.6;
          rc2 = b; rr2 = -reach;
          hasPair = true;
        }
      } else if (rdx === 0 && rdy === 1) {
        const a = activeSector.edgeRailCols?.s?.[0];
        const b = sec.edgeRailCols?.n?.[0];
        if (a !== undefined && b !== undefined) {
          rc1 = a; rr1 = gridSize - 1.6;
          rc2 = b; rr2 = gridSize - 1 + reach;
          hasPair = true;
        }
      } else if (rdx === -1 && rdy === 0) {
        const a = activeSector.edgeRailRows?.w?.[0];
        const b = sec.edgeRailRows?.e?.[0];
        if (a !== undefined && b !== undefined) {
          rc1 = 0.6; rr1 = a;
          rc2 = -reach; rr2 = b;
          hasPair = true;
        }
      } else {
        const a = activeSector.edgeRailRows?.e?.[0];
        const b = sec.edgeRailRows?.w?.[0];
        if (a !== undefined && b !== undefined) {
          rc1 = gridSize - 1.6; rr1 = a;
          rc2 = gridSize - 1 + reach; rr2 = b;
          hasPair = true;
        }
      }
      if (hasPair) {
        const rx1 = (rc1 - rr1) * halfW + camX;
        const ry1 = (rc1 + rr1) * halfH + camY + halfH;
        const rx2 = (rc2 - rr2) * halfW + camX;
        const ry2 = (rc2 + rr2) * halfH + camY + halfH;
        const alpha = Math.max(0.38, Math.min(0.92, hoveredSectorKey === slot.key ? 0.94 : zoomAlpha + 0.22));
        ctx.save();
        ctx.globalAlpha = alpha;
        // Ballast bed
        ctx.strokeStyle = '#38322c';
        ctx.lineWidth = Math.max(3, 6.5 * zoom);
        ctx.beginPath();
        ctx.moveTo(rx1, ry1);
        ctx.lineTo(rx2, ry2);
        ctx.stroke();

        // Wooden sleepers/ties along seam
        ctx.strokeStyle = '#5c4632';
        ctx.lineWidth = Math.max(1.4, 3.6 * zoom);
        ctx.setLineDash([Math.max(1.5, 2 * zoom), Math.max(2, 3 * zoom)]);
        ctx.beginPath();
        ctx.moveTo(rx1, ry1);
        ctx.lineTo(rx2, ry2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Dual steel rails
        const len = Math.hypot(rx2 - rx1, ry2 - ry1) || 1;
        const nx = (-(ry2 - ry1) / len) * Math.max(0.8, 1.4 * zoom);
        const ny = ((rx2 - rx1) / len) * Math.max(0.8, 1.4 * zoom);
        ctx.strokeStyle = '#b4bcc6';
        ctx.lineWidth = Math.max(0.8, 1.1 * zoom);
        ctx.beginPath();
        ctx.moveTo(rx1 + nx, ry1 + ny);
        ctx.lineTo(rx2 + nx, ry2 + ny);
        ctx.moveTo(rx1 - nx, ry1 - ny);
        ctx.lineTo(rx2 - nx, ry2 - ny);
        ctx.stroke();

        // Animated pixel shuttle train gliding smoothly across the border seam
        const rawPhase = ((now * 0.00014 + Math.abs(slot.dx * 0.29 + slot.dy * 0.17)) % 1);
        const travelT = rawPhase < 0.5 ? rawPhase * 2 : 2 - rawPhase * 2;
        const tx = rx1 + (rx2 - rx1) * travelT;
        const ty = ry1 + (ry2 - ry1) * travelT;
        const ux = (rx2 - rx1) / len;
        const uy = (ry2 - ry1) / len;
        const carLen = Math.max(3, 5.2 * zoom);
        const carWid = Math.max(2, 3.2 * zoom);
        for (let ci = -1; ci <= 1; ci++) {
          const px = Math.round(tx + ux * ci * (carLen * 1.15) - carWid * 0.5);
          const py = Math.round(ty + uy * ci * (carLen * 1.15) - carWid * 0.5);
          ctx.fillStyle = ci === 1 ? '#36587a' : '#8a443a';
          ctx.fillRect(px, py, Math.round(carWid), Math.round(carWid));
        }
        // Tiny warm pixel headlight at front of shuttle
        const dirSign = rawPhase < 0.5 ? 1 : -1;
        ctx.fillStyle = 'rgba(255, 240, 176, 0.85)';
        ctx.fillRect(
          Math.round(tx + ux * dirSign * carLen * 1.75 - 1),
          Math.round(ty + uy * dirSign * carLen * 1.75 - 1),
          Math.max(2, Math.round(2 * zoom)),
          Math.max(2, Math.round(2 * zoom))
        );
        ctx.restore();
      }
    }
  }
}

export function drawActiveRegionExits(
  ctx: CanvasRenderingContext2D,
  exits: RegionExitInfo[],
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  zoom: number,
  now: number
): void {
  if (exits.length === 0) return;
  const pulse = 0.55 + 0.35 * Math.sin(now * 0.004);
  for (const ex of exits) {
    const sx = (ex.col - ex.row) * halfW + camX;
    const sy = (ex.col + ex.row) * halfH + camY + halfH;
    const isDock = ex.edge === 'dock';
    ctx.save();
    ctx.strokeStyle = isDock
      ? `rgba(111, 162, 212, ${pulse.toFixed(2)})`
      : `rgba(214, 167, 84, ${pulse.toFixed(2)})`;
    ctx.lineWidth = Math.max(1.2, 2 * zoom);
    ctx.beginPath();
    ctx.moveTo(sx, sy - halfH * 0.8);
    ctx.lineTo(sx + halfW * 0.8, sy);
    ctx.lineTo(sx, sy + halfH * 0.8);
    ctx.lineTo(sx - halfW * 0.8, sy);
    ctx.closePath();
    ctx.stroke();

    if (zoom >= 0.45) {
      const label = isDock ? `Ferry → ${ex.target.name}` : `Exit → ${ex.target.name}`;
      ctx.font = `600 ${Math.max(10, Math.round(9.5 * zoom + 2.5))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillText(label, sx + 1, sy - halfH - 6);
      ctx.fillStyle = isDock ? '#96caf6' : '#ecc574';
      ctx.fillText(label, sx, sy - halfH - 7);
    }
    ctx.restore();
  }
}

export function hitTestNeighborSector(
  mx: number,
  my: number,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  gridSize: number,
  region: RegionState
): RegionSector | null {
  const dx = mx - camX;
  const dy = my - camY;
  const col = (dx / halfW + dy / halfH) * 0.5;
  const row = (dy / halfH - dx / halfW) * 0.5;
  const activeSlot = getSlotForKey(region.activeSectorKey);
  const bufferTiles = getRegionBufferTiles(region);

  for (const slot of REGION_SLOTS) {
    if (slot.key === region.activeSectorKey) continue;
    const rdx = slot.dx - activeSlot.dx;
    const rdy = slot.dy - activeSlot.dy;
    const colStart = rdx * (gridSize + bufferTiles);
    const rowStart = rdy * (gridSize + bufferTiles);
    if (
      col >= colStart &&
      col < colStart + gridSize &&
      row >= rowStart &&
      row < rowStart + gridSize
    ) {
      return region.sectors[slot.key] ?? null;
    }
  }
  return null;
}
