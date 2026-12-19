import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { GRID_SIZE, ZONE_META } from '../game/data';
import type { GameSettings, Gang, GangId, MemorialRecord, PendingAmbush, PlayerState, Tile } from '../game/types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface AmbientCar {
  axis: 'col' | 'row';
  lane: number; // 3 or 7
  pos: number; // 0..GRID_SIZE
  dir: 1 | -1;
  speed: number;
  color: string;
}

interface IsoCityCanvasProps {
  tiles: Tile[];
  gangs: Gang[];
  player: PlayerState;
  memorials: MemorialRecord[];
  selectedTileId: string | null;
  pendingAmbush: PendingAmbush | null;
  settings: GameSettings;
  timeOfDay: 'day' | 'dusk' | 'night';
  policeSweepActive: boolean;
  focusRequest: { col: number; row: number; nonce: number } | null;
  onSelectTile: (tileId: string) => void;
}

export const IsoCityCanvas: React.FC<IsoCityCanvasProps> = ({
  tiles,
  gangs,
  player,
  memorials,
  selectedTileId,
  pendingAmbush,
  settings,
  timeOfDay,
  policeSweepActive,
  focusRequest,
  onSelectTile,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const camRef = useRef({ x: 0, y: 0, zoom: 1, targetX: 0, targetY: 0, easing: false, initialized: false });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const hoverTileRef = useRef<string | null>(null);
  const [zoomPct, setZoomPct] = useState(100);

  const carsRef = useRef<AmbientCar[]>([
    { axis: 'row', lane: 3, pos: 0.4, dir: 1, speed: 0.0014, color: '#d8d4c8' },
    { axis: 'row', lane: 7, pos: 8.8, dir: -1, speed: 0.0011, color: '#c8963e' },
    { axis: 'col', lane: 3, pos: 2.2, dir: 1, speed: 0.0012, color: '#4a7ba7' },
    { axis: 'col', lane: 7, pos: 9.5, dir: -1, speed: 0.0015, color: '#d8d4c8' },
    { axis: 'row', lane: 3, pos: 6.1, dir: -1, speed: 0.001, color: '#b23a3a' },
    { axis: 'col', lane: 7, pos: 1.5, dir: 1, speed: 0.0013, color: '#7c5cbf' },
  ]);

  const getTileGeom = useCallback(() => {
    const z = camRef.current.zoom;
    return { tileW: 66 * z, tileH: 33 * z };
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
      const ty = rect.height / 2 - isoY + 8;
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
    const fitZoom = clamp(Math.min(rect.width / 820, rect.height / 470), 0.56, 1.25);
    camRef.current.zoom = fitZoom;
    setZoomPct(Math.round(fitZoom * 100));
    const tileH = 33 * fitZoom;
    camRef.current.x = rect.width / 2;
    camRef.current.y = rect.height / 2 - (GRID_SIZE - 1) * (tileH / 2) + 8;
    camRef.current.easing = false;
    camRef.current.initialized = true;
  }, []);

  useEffect(() => {
    if (!focusRequest) return;
    focusTile(focusRequest.col, focusRequest.row, true);
  }, [focusRequest, focusTile]);

  // Snap camera straight to ambush corner when triggered
  useEffect(() => {
    if (!pendingAmbush) return;
    focusTile(pendingAmbush.col, pendingAmbush.row, true);
  }, [pendingAmbush, focusTile]);

  // Optional auto-follow camera during transit
  useEffect(() => {
    if (!settings.autoFollowCamera || !camRef.current.initialized) return;
    focusTile(player.tileCol, player.tileRow, true);
  }, [player.tileCol, player.tileRow, settings.autoFollowCamera, focusTile]);

  // Exact 2:1 dimetric inverse hit testing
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
      if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return null;
      return tiles.find((t) => t.col === col && t.row === row) ?? null;
    },
    [getTileGeom, tiles]
  );

  // Main render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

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
      // Left
      ctx.beginPath();
      ctx.moveTo(cx - bw, cy);
      ctx.lineTo(cx, cy + bh);
      ctx.lineTo(cx, cy + bh - h);
      ctx.lineTo(cx - bw, cy - h);
      ctx.closePath();
      ctx.fillStyle = leftColor;
      ctx.fill();
      ctx.strokeStyle = '#131318';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // Right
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
      const dt = Math.min(50, now - lastTime);
      lastTime = now;

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        rafId = requestAnimationFrame(draw);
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

      if (camRef.current.easing) {
        camRef.current.x += (camRef.current.targetX - camRef.current.x) * 0.14;
        camRef.current.y += (camRef.current.targetY - camRef.current.y) * 0.14;
        if (
          Math.abs(camRef.current.targetX - camRef.current.x) < 0.8 &&
          Math.abs(camRef.current.targetY - camRef.current.y) < 0.8
        ) {
          camRef.current.easing = false;
        }
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = timeOfDay === 'day' ? '#0f1014' : timeOfDay === 'dusk' ? '#0d0c10' : '#0a0a0c';
      ctx.fillRect(0, 0, rect.width, rect.height);

      // Faint sky-grid dots
      ctx.fillStyle = '#15151a';
      for (let gx = 14; gx < rect.width; gx += 32) {
        for (let gy = 14; gy < rect.height; gy += 32) {
          ctx.fillRect(gx, gy, 1, 1);
        }
      }

      const { tileW, tileH } = getTileGeom();
      const halfW = tileW / 2;
      const halfH = tileH / 2;
      const camX = camRef.current.x;
      const camY = camRef.current.y;
      const zoom = camRef.current.zoom;
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
      const policeFlash = Math.sin(now * 0.012) > 0;

      const gangMap = new Map<GangId, Gang>();
      for (const g of gangs) gangMap.set(g.id, g);
      const memorialMap = new Map<string, MemorialRecord>();
      for (const m of memorials) memorialMap.set(m.tileId, m);

      const sorted = [...tiles].sort((a, b) => a.col + a.row - (b.col + b.row) || a.col - b.col);

      // First pass: road asphalt, sidewalks, curbs, turf tints, streetlamps
      for (const tile of sorted) {
        const sx = (tile.col - tile.row) * halfW + camX;
        const sy = (tile.col + tile.row) * halfH + camY;
        const zm = ZONE_META[tile.zone];
        const isSelected = selectedTileId === tile.id;
        const isHovered = hoverTileRef.current === tile.id;
        const isAmbushHere = pendingAmbush?.tileId === tile.id;
        const gang = tile.gangId ? gangMap.get(tile.gangId) : undefined;

        // Diamond path
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + halfW, sy + halfH);
        ctx.lineTo(sx, sy + tileH);
        ctx.lineTo(sx - halfW, sy + halfH);
        ctx.closePath();

        if (tile.isRoad) {
          ctx.fillStyle = '#121216';
          ctx.fill();
          ctx.strokeStyle = '#1d1d24';
          ctx.lineWidth = 0.8;
          ctx.stroke();

          const isIntersection = (tile.col === 3 || tile.col === 7) && (tile.row === 3 || tile.row === 7);
          if (isIntersection) {
            // Subtle crosswalk stripes
            ctx.strokeStyle = 'rgba(216, 212, 200, 0.25)';
            ctx.lineWidth = Math.max(1, 1.3 * zoom);
            for (let i = -1; i <= 1; i++) {
              const off = i * 5 * zoom;
              ctx.beginPath();
              ctx.moveTo(sx - 8 * zoom + off, sy + halfH - 4 * zoom);
              ctx.lineTo(sx - 2 * zoom + off, sy + halfH - 1 * zoom);
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(sx + 2 * zoom + off, sy + halfH + 1 * zoom);
              ctx.lineTo(sx + 8 * zoom + off, sy + halfH + 4 * zoom);
              ctx.stroke();
            }
          } else if (tile.col === 3 || tile.col === 7) {
            // Dashed centerline along row direction
            ctx.strokeStyle = 'rgba(200, 150, 62, 0.42)';
            ctx.lineWidth = Math.max(1, 1.2 * zoom);
            ctx.setLineDash([4 * zoom, 4 * zoom]);
            ctx.beginPath();
            ctx.moveTo(sx - halfW * 0.5, sy + halfH * 0.5);
            ctx.lineTo(sx + halfW * 0.5, sy + halfH * 1.5);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            // Dashed centerline along col direction
            ctx.strokeStyle = 'rgba(200, 150, 62, 0.42)';
            ctx.lineWidth = Math.max(1, 1.2 * zoom);
            ctx.setLineDash([4 * zoom, 4 * zoom]);
            ctx.beginPath();
            ctx.moveTo(sx + halfW * 0.5, sy + halfH * 0.5);
            ctx.lineTo(sx - halfW * 0.5, sy + halfH * 1.5);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Streetlamp soft pool at dusk/night
          if (settings.ambientTraffic === 'on' && timeOfDay !== 'day' && (tile.col + tile.row) % 2 === 0) {
            const grad = ctx.createRadialGradient(sx, sy + halfH, 1, sx, sy + halfH, 22 * zoom);
            grad.addColorStop(0, timeOfDay === 'dusk' ? 'rgba(216, 174, 108, 0.14)' : 'rgba(216, 198, 148, 0.16)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(sx - 24 * zoom, sy + halfH - 24 * zoom, 48 * zoom, 48 * zoom);
          }
        } else {
          // Raised sidewalk / ground block
          ctx.fillStyle = tile.zone === 'suburbs' ? '#17251d' : zm.sidewalk;
          ctx.fill();

          // Inner recessed lot
          ctx.beginPath();
          ctx.moveTo(sx, sy + 2.5 * zoom);
          ctx.lineTo(sx + halfW - 5 * zoom, sy + halfH);
          ctx.lineTo(sx, sy + tileH - 2.5 * zoom);
          ctx.lineTo(sx - halfW + 5 * zoom, sy + halfH);
          ctx.closePath();
          ctx.fillStyle = zm.ground;
          ctx.fill();

          // Gang turf curb tint + optional color-blind pattern hatches
          if (gang) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx - halfW, sy + halfH);
            ctx.closePath();
            ctx.globalAlpha = 0.18;
            ctx.fillStyle = gang.color;
            ctx.fill();
            ctx.globalAlpha = 0.55;
            ctx.strokeStyle = gang.color;
            ctx.lineWidth = 1.4;
            ctx.stroke();

            if (settings.colorBlindPatterns) {
              ctx.clip();
              ctx.strokeStyle = gang.color;
              ctx.globalAlpha = 0.35;
              ctx.lineWidth = 1;
              if (gang.pattern === 'diag' || gang.pattern === 'slash') {
                for (let k = -halfW; k < halfW; k += 6 * zoom) {
                  ctx.beginPath();
                  ctx.moveTo(sx + k, sy);
                  ctx.lineTo(sx + k + (gang.pattern === 'diag' ? 12 : -12) * zoom, sy + tileH);
                  ctx.stroke();
                }
              } else {
                for (let dx = -halfW * 0.6; dx <= halfW * 0.6; dx += 7 * zoom) {
                  for (let dy = 4 * zoom; dy <= tileH - 4 * zoom; dy += 6 * zoom) {
                    ctx.fillStyle = gang.color;
                    ctx.fillRect(sx + dx, sy + dy, 1.8 * zoom, 1.8 * zoom);
                  }
                }
              }
            }
            ctx.restore();
          }

          // Block curb stroke / selection highlight
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + halfW, sy + halfH);
          ctx.lineTo(sx, sy + tileH);
          ctx.lineTo(sx - halfW, sy + halfH);
          ctx.closePath();
          ctx.strokeStyle = isAmbushHere
            ? `rgba(178,58,58,${0.6 + pulse * 0.4})`
            : isSelected
              ? '#ecebe4'
              : isHovered
                ? '#5a5a6e'
                : tile.owner === 'player'
                  ? '#4fb477'
                  : '#262632';
          ctx.lineWidth = isSelected || isAmbushHere ? 1.8 : tile.owner === 'player' ? 1.2 : 0.8;
          ctx.stroke();
        }

        // Outer map base slab
        if (tile.col === GRID_SIZE - 1 || tile.row === GRID_SIZE - 1) {
          const slab = 6 * zoom;
          if (tile.row === GRID_SIZE - 1) {
            ctx.beginPath();
            ctx.moveTo(sx - halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx, sy + tileH + slab);
            ctx.lineTo(sx - halfW, sy + halfH + slab);
            ctx.closePath();
            ctx.fillStyle = '#141418';
            ctx.fill();
          }
          if (tile.col === GRID_SIZE - 1) {
            ctx.beginPath();
            ctx.moveTo(sx + halfW, sy + halfH);
            ctx.lineTo(sx, sy + tileH);
            ctx.lineTo(sx, sy + tileH + slab);
            ctx.lineTo(sx + halfW, sy + halfH + slab);
            ctx.closePath();
            ctx.fillStyle = '#0e0e12';
            ctx.fill();
          }
        }
      }

      // Ambient cars moving smoothly along road grid
      if (settings.ambientTraffic === 'on') {
        for (const car of carsRef.current) {
          car.pos += car.dir * car.speed * dt;
          if (car.pos > GRID_SIZE - 0.1) car.pos = 0.1;
          if (car.pos < 0.1) car.pos = GRID_SIZE - 0.1;
          const col = car.axis === 'col' ? car.lane + (car.dir === 1 ? 0.15 : -0.15) : car.pos;
          const row = car.axis === 'row' ? car.lane + (car.dir === 1 ? -0.15 : 0.15) : car.pos;
          const cx = (col - row) * halfW + camX;
          const cy = (col + row) * halfH + camY + halfH;
          ctx.fillStyle = car.color;
          ctx.fillRect(cx - 2.2 * zoom, cy - 1.5 * zoom, 4.4 * zoom, 3 * zoom);
          // Tiny warm headlight glow
          ctx.fillStyle = 'rgba(255,244,210,0.45)';
          ctx.fillRect(cx + car.dir * 2.5 * zoom, cy - 1 * zoom, 2 * zoom, 2 * zoom);
        }
      }

      // Second pass: buildings, landmarks, turf details, upgrades, murals, player dot
      for (const tile of sorted) {
        if (tile.isRoad) continue;
        const sx = (tile.col - tile.row) * halfW + camX;
        const sy = (tile.col + tile.row) * halfH + camY;
        const zm = ZONE_META[tile.zone];
        const gang = tile.gangId ? gangMap.get(tile.gangId) : undefined;
        const bw = tileW * 0.34;
        const bh = tileH * 0.34;
        const cy = sy + halfH + 2 * zoom;
        const h = tile.height * zoom * 0.92;
        const roofStroke =
          tile.owner === 'player'
            ? '#58c083'
            : tile.landmark === 'barber'
              ? '#7c5cbf'
              : tile.landmark === 'diner'
                ? '#d8d4c8'
                : tile.landmark === 'clinic'
                  ? '#d96363'
                  : tile.landmark === 'precinct'
                    ? '#4a7ba7'
                    : gang
                      ? gang.color
                      : '#2d2d3a';

        if (tile.landmark === 'court') {
          // Fenced basketball court
          ctx.fillStyle = '#25313a';
          ctx.beginPath();
          ctx.moveTo(sx, sy + 5 * zoom);
          ctx.lineTo(sx + halfW * 0.72, sy + halfH);
          ctx.lineTo(sx, sy + tileH - 5 * zoom);
          ctx.lineTo(sx - halfW * 0.72, sy + halfH);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#d8d4c8';
          ctx.lineWidth = 0.8;
          ctx.stroke();
          // Tiny hoops
          ctx.fillStyle = '#c8963e';
          ctx.fillRect(sx - 10 * zoom, sy + halfH - 5 * zoom, 2 * zoom, 5 * zoom);
          ctx.fillRect(sx + 8 * zoom, sy + halfH - 1 * zoom, 2 * zoom, 5 * zoom);
        } else if (tile.landmark === 'park') {
          // Quiet park trees
          ctx.fillStyle = '#1f3e2b';
          ctx.fillRect(sx - 9 * zoom, sy + halfH - 5 * zoom, 6 * zoom, 6 * zoom);
          ctx.fillRect(sx + 5 * zoom, sy + halfH - 2 * zoom, 5 * zoom, 5 * zoom);
          ctx.fillStyle = '#2e5c40';
          ctx.fillRect(sx - 8 * zoom, sy + halfH - 6 * zoom, 4 * zoom, 3 * zoom);
        } else if (tile.zone === 'suburbs' && tile.landmark !== 'mansion') {
          // Pitched-roof suburban house with yard & tree
          drawBox(ctx, sx, cy, bw * 0.82, bh * 0.82, h * 0.65, zm.bldgTop, zm.bldgLeft, zm.bldgRight, roofStroke, 1);
          // Roof ridge triangle
          ctx.beginPath();
          ctx.moveTo(sx, cy - h * 0.65 - bh * 1.15);
          ctx.lineTo(sx + bw * 0.85, cy - h * 0.65);
          ctx.lineTo(sx - bw * 0.85, cy - h * 0.65);
          ctx.closePath();
          ctx.fillStyle = tile.owner === 'player' ? '#2e8b57' : '#26342c';
          ctx.fill();
          ctx.strokeStyle = '#18211c';
          ctx.stroke();
          // Tiny tree
          ctx.fillStyle = '#244732';
          ctx.fillRect(sx - bw * 1.05, cy - 4 * zoom, 4 * zoom, 4 * zoom);
        } else if (tile.landmark === 'mansion') {
          drawBox(ctx, sx, cy, bw * 1.05, bh * 1.05, h * 0.82, '#2d3a33', '#212b26', '#171f1b', '#c8963e', 1.3);
          // Aqua pool pixel tile
          ctx.fillStyle = '#3b8fb8';
          ctx.fillRect(sx - 6 * zoom, cy + 1 * zoom, 12 * zoom, 4 * zoom);
        } else {
          drawBox(
            ctx,
            sx,
            cy,
            bw,
            bh,
            h,
            tile.owner === 'player' ? '#244a34' : zm.bldgTop,
            tile.owner === 'player' ? '#193324' : zm.bldgLeft,
            tile.owner === 'player' ? '#13261b' : zm.bldgRight,
            roofStroke,
            tile.owner === 'player' || tile.landmark ? 1.25 : 0.75
          );
        }

        // Building zone details & windows
        if (tile.landmark !== 'court' && tile.landmark !== 'park' && zoom >= 0.62) {
          if (tile.zone === 'hood') {
            // AC unit on roof
            ctx.fillStyle = '#3d373a';
            ctx.fillRect(sx - 4 * zoom, cy - h - 2 * zoom, 5 * zoom, 3 * zoom);
            // Graffiti accent on turf wall
            if (tile.hasGraffiti && gang) {
              ctx.fillStyle = gang.color;
              ctx.fillRect(sx - bw * 0.7, cy - 5 * zoom, 4 * zoom, 2 * zoom);
              ctx.fillRect(sx - bw * 0.5, cy - 4 * zoom, 2 * zoom, 1.5 * zoom);
            }
            // Tiny idling stoop pixel person
            if (gang) {
              ctx.fillStyle = gang.color;
              ctx.fillRect(sx + bw * 0.4, cy + 2 * zoom, 2 * zoom, 3.5 * zoom);
            }
          }

          if (tile.zone === 'downtown') {
            // Reflective blue-grey skyscraper windows
            const rows = Math.max(2, Math.floor(h / (6 * zoom)));
            for (let wy = 0; wy < rows; wy++) {
              const py = cy - h + (4 + wy * 5.5) * zoom;
              if (py < cy - 2) {
                ctx.fillStyle = wy % 2 === 0 ? 'rgba(138, 178, 218, 0.38)' : 'rgba(216, 212, 200, 0.28)';
                ctx.fillRect(sx - bw * 0.66, py, 2.5 * zoom, 2 * zoom);
                ctx.fillRect(sx + bw * 0.28, py + 1, 2.5 * zoom, 2 * zoom);
              }
            }
          }

          // Specific landmark glowing pixel accents
          if (tile.landmark === 'barber') {
            const stripe = Math.floor(now * 0.008) % 3;
            ctx.fillStyle = stripe === 0 ? '#d9534f' : stripe === 1 ? '#ecebe4' : '#4a7ba7';
            ctx.fillRect(sx - bw * 0.8, cy - h * 0.55, 2.5 * zoom, 7 * zoom);
          } else if (tile.landmark === 'diner') {
            ctx.fillStyle = 'rgba(240, 198, 116, 0.75)';
            ctx.fillRect(sx - bw * 0.65, cy - 5 * zoom, 6 * zoom, 2.5 * zoom);
          } else if (tile.landmark === 'clinic') {
            ctx.fillStyle = '#d96363';
            ctx.fillRect(sx - 1 * zoom, cy - h - 4 * zoom, 2 * zoom, 5 * zoom);
            ctx.fillRect(sx - 2.5 * zoom, cy - h - 2.5 * zoom, 5 * zoom, 2 * zoom);
          } else if (tile.landmark === 'precinct' || (policeSweepActive && tile.zone === 'downtown' && tile.variant === 0)) {
            ctx.fillStyle = policeFlash ? '#d9534f' : '#4a7ba7';
            ctx.beginPath();
            ctx.arc(sx, cy - h - 4 * zoom, 2.8 * zoom, 0, Math.PI * 2);
            ctx.fill();
          }

          // Owned property upgrade visuals (Lvl 1 steel door, Lvl 2 blinking cam, Lvl 3 fence lights, Business Front sign)
          if (tile.owner === 'player') {
            if (tile.upgradeLevel >= 1) {
              ctx.fillStyle = '#9aa1ad';
              ctx.fillRect(sx - 2 * zoom, cy - 4 * zoom, 3 * zoom, 4 * zoom);
            }
            if (tile.upgradeLevel >= 2 && pulse > 0.45) {
              ctx.fillStyle = '#ff5a5a';
              ctx.fillRect(sx + bw * 0.55, cy - h + 2 * zoom, 2 * zoom, 2 * zoom);
            }
            if (tile.upgradeLevel >= 3) {
              ctx.strokeStyle = '#d8d4c8';
              ctx.lineWidth = 1;
              ctx.strokeRect(sx - bw * 0.9, cy - 2 * zoom, bw * 1.8, 3 * zoom);
            }
            if (tile.isFront) {
              ctx.fillStyle = '#6fa2d4';
              ctx.fillRect(sx - bw * 0.45, cy - h - 2.5 * zoom, bw * 0.9, 2.2 * zoom);
            }
          }

          if (gang?.cavalryActive && pulse > 0.4) {
            ctx.fillStyle = '#d96363';
            ctx.beginPath();
            ctx.arc(sx - bw * 0.55, cy - h - 2 * zoom, 2.2 * zoom, 0, Math.PI * 2);
            ctx.fill();
          }

          // Short crisp landmark label on roof
          const shortTag =
            tile.landmark === 'barber'
              ? 'BRB'
              : tile.landmark === 'diner'
                ? 'DNR'
                : tile.landmark === 'clinic'
                  ? 'DNA'
                  : tile.landmark === 'bank'
                    ? 'BNK'
                    : tile.landmark === 'precinct'
                      ? 'PD'
                      : tile.landmark === 'gym'
                        ? 'GYM'
                        : tile.landmark === 'pawn'
                          ? 'PWN'
                          : tile.landmark === 'autoshop'
                            ? 'AUTO'
                            : tile.landmark === 'laundromat'
                              ? 'WSH'
                              : tile.landmark === 'studio'
                                ? 'REC'
                                : tile.landmark === 'courthouse'
                                  ? 'CRT'
                                  : tile.isHome
                                    ? 'HOME'
                                    : null;
          if (shortTag) {
            ctx.font = `bold ${Math.max(8, Math.round(8.5 * zoom))}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.fillStyle = tile.isHome ? '#75b890' : '#ecebe4';
            ctx.fillText(shortTag, sx, cy - h - (tile.landmark === 'clinic' ? 6 : 3.5) * zoom);
          }
        }

        // Memorial mural glowing candle marker for past fallen players
        if (memorialMap.has(tile.id)) {
          ctx.fillStyle = `rgba(200, 150, 62, ${0.4 + pulse * 0.5})`;
          ctx.beginPath();
          ctx.arc(sx + bw * 0.7, cy - 3 * zoom, 3 * zoom, 0, Math.PI * 2);
          ctx.fill();
        }

        // Ambush marker pulse
        if (pendingAmbush?.tileId === tile.id) {
          ctx.beginPath();
          ctx.arc(sx, cy - h - 10 * zoom, (7 + pulse * 4) * zoom, 0, Math.PI * 2);
          ctx.strokeStyle = '#d96363';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        // Player sprite beacon
        if (player.tileCol === tile.col && player.tileRow === tile.row) {
          const py = cy - (tile.landmark === 'park' || tile.landmark === 'court' ? 6 : h + 11);
          ctx.beginPath();
          ctx.arc(sx, py, (7 + pulse * 3) * zoom, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(236, 235, 228, 0.18)';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(sx, py, 4.4 * zoom, 0, Math.PI * 2);
          ctx.fillStyle = player.prisonMonths > 0 ? '#c86a2b' : '#ecebe4';
          ctx.fill();
          ctx.strokeStyle = '#0a0a0c';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }

      // Edge zone orientation markers
      ctx.font = `${Math.max(9, Math.round(9.5 * zoom))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(152,150,163,0.52)';
      ctx.textAlign = 'center';
      ctx.fillText('HOOD', camX, camY - 10 * zoom);
      ctx.fillText('SUBURBS', camX, camY + GRID_SIZE * tileH + 14 * zoom);
      ctx.textAlign = 'right';
      ctx.fillText('COMM', camX - GRID_SIZE * halfW + 10 * zoom, camY + GRID_SIZE * halfH + 3);
      ctx.textAlign = 'left';
      ctx.fillText('DTWN', camX + GRID_SIZE * halfW - 10 * zoom, camY + GRID_SIZE * halfH + 3);

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [tiles, gangs, memorials, player, selectedTileId, pendingAmbush, settings, timeOfDay, policeSweepActive, getTileGeom, centerWholeCity]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    camRef.current.easing = false;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: camRef.current.x,
      origY: camRef.current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.active) {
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
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    dragRef.current.active = false;
    if (!d.moved) {
      const hit = hitTestTile(e.clientX, e.clientY);
      if (hit) onSelectTile(hit.id);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const prevZ = camRef.current.zoom;
    const nextZ = clamp(prevZ * (e.deltaY > 0 ? 0.9 : 1.1), 0.5, 1.9);
    const ratio = nextZ / prevZ;
    camRef.current.x = mx - (mx - camRef.current.x) * ratio;
    camRef.current.y = my - (my - camRef.current.y) * ratio;
    camRef.current.zoom = nextZ;
    setZoomPct(Math.round(nextZ * 100));
  };

  const adjustZoom = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const prevZ = camRef.current.zoom;
    const nextZ = clamp(prevZ * factor, 0.5, 1.9);
    const ratio = nextZ / prevZ;
    camRef.current.x = cx - (cx - camRef.current.x) * ratio;
    camRef.current.y = cy - (cy - camRef.current.y) * ratio;
    camRef.current.zoom = nextZ;
    setZoomPct(Math.round(nextZ * 100));
  };

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-[#0a0a0c] select-none touch-none">
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          hoverTileRef.current = null;
        }}
        onWheel={handleWheel}
      />

      {/* Gang legend */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 flex max-w-[78%] flex-wrap items-center gap-x-2.5 gap-y-1 border border-[#262632] bg-[#0a0a0c]/85 px-2.5 py-1.5 text-[10px] text-[#9896a3]">
        {gangs.map((g) => (
          <span key={g.id} className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="inline-block h-2 w-2" style={{ backgroundColor: g.color }} />
            {g.tag}
          </span>
        ))}
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2 w-2 border border-[#58c083] bg-[#2e8b57]" />
          You
        </span>
        <span className="capitalize text-[#c8963e]">{timeOfDay}</span>
      </div>

      {/* Subtle ambush red/blue edge tint */}
      {pendingAmbush && (
        <div className="pointer-events-none absolute inset-0 border-2 border-[#b23a3a]/70 shadow-[inset_0_0_60px_rgba(178,58,58,0.22)]" />
      )}

      {/* Zoom & camera controls */}
      <div className="absolute top-2.5 right-2.5 flex flex-col gap-1">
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
    </div>
  );
};
