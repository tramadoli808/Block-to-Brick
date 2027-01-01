import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Brush,
  ClipboardCopy,
  Download,
  Eraser,
  FlipHorizontal2,
  Hand,
  Lock,
  Minus,
  Package,
  PaintBucket,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  FACIAL_HAIRS,
  GANG_ACCESSORIES,
  GENDERS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  SKIN_TONES,
  getHairColorEntry,
  getHairSwatchBackground,
} from '../game/data';
import {
  PORTRAIT_GRID_SIZE,
  cloneHairGrid,
  compressGridToSpans,
  createEmptyHairGrid,
  deleteCustomFacialHair,
  deleteCustomHairStyle,
  expandSpansToGrid,
  exportCustomFacialAsTs,
  exportCustomHairAsTs,
  loadBuiltInHairOverrides,
  loadCustomFacialHairs,
  loadCustomHairStyles,
  makeCustomFacialId,
  makeCustomHairId,
  resetAllBuiltInHairOverrides,
  resetBuiltInHairOverride,
  saveBuiltInHairOverride,
  saveCustomFacialHair,
  saveCustomHairStyle,
  type BuiltInHairOverride,
  type CustomFacialHairDef,
  type CustomFacialId,
  type CustomHairId,
  type CustomHairStyleDef,
  type HairGrid,
  type HairToneRole,
} from '../game/customHairs';
import {
  cloneOutfitGrid,
  compressOutfitGridToSpans,
  createEmptyOutfitGrid,
  deleteCustomOutfit,
  expandOutfitSpansToGrid,
  exportCustomOutfitAsTs,
  loadCustomOutfits,
  makeCustomOutfitId,
  saveCustomOutfit,
  type CustomOutfitDef,
  type CustomOutfitId,
  type OutfitGrid,
  type OutfitToneRole,
  type OutfitToneValue,
} from '../game/customOutfits';
import {
  downloadJsonFile,
  exportSingleItemJson,
  exportStylePackJson,
  formatImportSummary,
  importAnyStyleJson,
  slugifyFilename,
  type ExportScope,
} from '../game/stylePacks';
import type { FacialHair, GameState, GangAccessory, Gender, HairStyle, OutfitStyle } from '../game/types';
import {
  PixelPortrait,
  captureBuiltInFacialSpans,
  captureBuiltInHairSpans,
  captureBuiltInOutfitSpans,
} from './PixelPortrait';

interface HairMakerPanelProps {
  state: GameState;
  onUpdateState: (next: GameState, msg?: string) => void;
  onStatus: (msg: string) => void;
}

type StudioMode = 'hair' | 'facial' | 'outfit';
type ToolKind = 'brush' | 'eraser' | 'line' | 'fill' | 'eyedropper';
type LayerKind = 'front' | 'back';
type PixelGrid = (string | null)[][];

interface GridSnapshot {
  back: HairGrid;
  front: HairGrid;
  facial: HairGrid;
  outfit: OutfitGrid;
}

const EDITOR_PX = 384; // 48 * 8 exact integer pixels
const CELL_PX = EDITOR_PX / PORTRAIT_GRID_SIZE; // 8

const BUILTIN_FACIAL_TEMPLATES: FacialHair[] = ['beard', 'stubble', 'goatee', 'mustache'];

const TONE_LABELS: Array<{ id: HairToneRole; label: string; hint: string }> = [
  { id: 'dark', label: 'Base', hint: 'Primary silhouette' },
  { id: 'mid', label: 'Mid', hint: 'Lit waves / volume' },
  { id: 'hi', label: 'High', hint: 'Top edge sheen' },
  { id: 'deep', label: 'Deep', hint: 'Undercut / shadow' },
  { id: 'fade', label: 'Fade', hint: 'Scalp / stubble blend' },
  { id: 'gold', label: 'Gold', hint: 'Beads, cuffs & hair ties' },
  { id: 'goldHi', label: 'Shine', hint: 'Gold bead highlight' },
  { id: 'tie', label: 'Tie', hint: 'Gang-colored band / scrunchie' },
  { id: 'tieHi', label: 'TieHi', hint: 'Hair tie highlight / fold' },
];

const OUTFIT_TONE_LABELS: Array<{ id: OutfitToneRole; label: string; hint: string }> = [
  { id: 'base', label: 'Base', hint: 'Primary garment color' },
  { id: 'hi', label: 'Hi', hint: 'Collar & fold highlight' },
  { id: 'shade', label: 'Shade', hint: 'Sleeve & side shadow' },
  { id: 'deep', label: 'Deep', hint: 'Deep crease & lapel' },
  { id: 'trim', label: 'Trim', hint: 'Secondary gang trim' },
  { id: 'accent', label: 'Accent', hint: 'Stripes & set badge' },
  { id: 'inner', label: 'Inner', hint: 'Under-tee / drawcord' },
  { id: 'hardware', label: 'Metal', hint: 'Zipper & hardware' },
  { id: 'skin', label: 'Skin', hint: 'Exposed chest / arms' },
  { id: 'skinShade', label: 'SkShade', hint: 'Shaded skin contour' },
];

const PREVIEW_GANG_SWATCHES: Array<{ label: string; hex: string | null }> = [
  { label: 'Neutral', hex: null },
  { label: 'Gold', hex: '#d6a754' },
  { label: 'Crimson', hex: '#b53838' },
  { label: 'Cobalt', hex: '#386ea8' },
  { label: 'Forest', hex: '#368052' },
  { label: 'Violet', hex: '#7a49a6' },
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : '';
  if (clean.length !== 6) return [20, 18, 19];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [20, 18, 19];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${((1 << 24) + (cr << 16) + (cg << 8) + cb).toString(16).slice(1)}`;
}

function shiftHex(hex: string, amt: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return rgbToHex(r + amt, g + amt, b + amt);
}

function lerpHex(a: string, b: string, t: number): string {
  const ct = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  return rgbToHex(r1 + (r2 - r1) * ct, g1 + (g2 - g1) * ct, b1 + (b2 - b1) * ct);
}

function bresenhamLine(x0: number, y0: number, x1: number, y1: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    pts.push([cx, cy]);
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return pts;
}

function clonePixelGrid(grid: PixelGrid): PixelGrid {
  return grid.map((row) => [...row]);
}

function createEmptyPixelGrid(): PixelGrid {
  return Array.from({ length: PORTRAIT_GRID_SIZE }, () =>
    Array.from({ length: PORTRAIT_GRID_SIZE }, () => null)
  );
}

function floodFillGrid(
  grid: PixelGrid,
  startX: number,
  startY: number,
  replacement: string | null,
  clipOnly: boolean
): PixelGrid {
  if (startX < 0 || startY < 0 || startX >= PORTRAIT_GRID_SIZE || startY >= PORTRAIT_GRID_SIZE) {
    return grid;
  }
  const target = grid[startY][startX];
  if (clipOnly && target === null) return grid;
  if (target === replacement) return grid;
  const next = clonePixelGrid(grid);
  const queue: Array<[number, number]> = [[startX, startY]];
  const visited = new Set<number>([startY * PORTRAIT_GRID_SIZE + startX]);
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    next[y][x] = replacement;
    const neighbors: Array<[number, number]> = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= PORTRAIT_GRID_SIZE || ny >= PORTRAIT_GRID_SIZE) continue;
      const key = ny * PORTRAIT_GRID_SIZE + nx;
      if (visited.has(key)) continue;
      if (next[ny][nx] === target) {
        visited.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return next;
}

function nudgeGrid(grid: PixelGrid, dx: number, dy: number): PixelGrid {
  const next = createEmptyPixelGrid();
  for (let y = 0; y < PORTRAIT_GRID_SIZE; y++) {
    for (let x = 0; x < PORTRAIT_GRID_SIZE; x++) {
      const val = grid[y][x];
      if (!val) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < PORTRAIT_GRID_SIZE && ny < PORTRAIT_GRID_SIZE) {
        next[ny][nx] = val;
      }
    }
  }
  return next;
}

export const HairMakerPanel: React.FC<HairMakerPanelProps> = ({ state, onUpdateState, onStatus }) => {
  const [studioMode, setStudioMode] = useState<StudioMode>('hair');

  // Saved libraries
  const [savedStyles, setSavedStyles] = useState<CustomHairStyleDef[]>(() => loadCustomHairStyles());
  const [builtInOverrides, setBuiltInOverrides] = useState<Partial<Record<HairStyle, BuiltInHairOverride>>>(() =>
    loadBuiltInHairOverrides()
  );
  const [savedFacials, setSavedFacials] = useState<CustomFacialHairDef[]>(() => loadCustomFacialHairs());
  const [savedOutfits, setSavedOutfits] = useState<CustomOutfitDef[]>(() => loadCustomOutfits());

  // Head hair metadata
  const [editingHairId, setEditingHairId] = useState<CustomHairId | null>(null);
  const [overrideTargetStyle, setOverrideTargetStyle] = useState<HairStyle | null>(null);
  const [hairName, setHairName] = useState('Custom Cut');
  const [genderPool, setGenderPool] = useState<'man' | 'woman' | 'unisex'>('unisex');
  const [capBehavior, setCapBehavior] = useState<'hide_top' | 'keep'>('hide_top');
  const overrideCount = Object.keys(builtInOverrides).length;

  // Facial hair metadata
  const [editingFacialId, setEditingFacialId] = useState<CustomFacialId | null>(null);
  const [facialName, setFacialName] = useState('Custom Beard');

  // Outfit metadata
  const [editingOutfitId, setEditingOutfitId] = useState<CustomOutfitId | null>(null);
  const [outfitName, setOutfitName] = useState('Custom Fit');

  // Grids
  const initialHairTpl = useMemo(() => captureBuiltInHairSpans(state.player.hairStyle), [state.player.hairStyle]);
  const initialFacialTpl = useMemo(
    () =>
      captureBuiltInFacialSpans(
        state.player.facialHair !== 'none' ? state.player.facialHair : 'beard'
      ),
    [state.player.facialHair]
  );
  const initialOutfitTpl = useMemo(
    () => captureBuiltInOutfitSpans(state.player.outfitStyle ?? 'tee'),
    [state.player.outfitStyle]
  );

  const [backGrid, setBackGrid] = useState<HairGrid>(() => expandSpansToGrid(initialHairTpl.backSpans));
  const [frontGrid, setFrontGrid] = useState<HairGrid>(() => expandSpansToGrid(initialHairTpl.frontSpans));
  const [facialGrid, setFacialGrid] = useState<HairGrid>(() => expandSpansToGrid(initialFacialTpl));
  const [outfitGrid, setOutfitGrid] = useState<OutfitGrid>(() => expandOutfitSpansToGrid(initialOutfitTpl));

  const [undoStack, setUndoStack] = useState<GridSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<GridSnapshot[]>([]);

  const [activeLayer, setActiveLayer] = useState<LayerKind>('front');
  const [activeTool, setActiveTool] = useState<ToolKind>('brush');
  const [activeTone, setActiveTone] = useState<HairToneRole>('dark');
  const [activeOutfitTone, setActiveOutfitTone] = useState<OutfitToneValue>('base');
  const [customOutfitHex, setCustomOutfitHex] = useState<string>('#d6a754');
  const [nibSize, setNibSize] = useState<1 | 2>(1);
  const [clipLock, setClipLock] = useState(false);
  const [mirrorX, setMirrorX] = useState(true);
  const [showGridLines, setShowGridLines] = useState(true);
  const [highlightLayer, setHighlightLayer] = useState(false);

  // Live mannequin preview character settings
  const [previewGender, setPreviewGender] = useState<Gender>(state.player.gender);
  const [previewSkin, setPreviewSkin] = useState<string>(state.player.skinTone);
  const [previewHairColor, setPreviewHairColor] = useState<string>(state.player.hairColor ?? '#141213');
  const [previewShirtColor, setPreviewShirtColor] = useState<string>(state.player.shirtColor || '#2a2d34');
  const [previewGangTint, setPreviewGangTint] = useState<string | null>('#c8963e');
  const [previewAge, setPreviewAge] = useState<number>(() => Math.floor(state.player.ageMonths / 12));
  const [previewHairStyle, setPreviewHairStyle] = useState<HairStyle>(state.player.hairStyle);
  const [previewFacialHair, setPreviewFacialHair] = useState<FacialHair>(state.player.facialHair);
  const [previewAccessory, setPreviewAccessory] = useState<GangAccessory>('none');
  const [previewDead, setPreviewDead] = useState(false);

  // Template / NPC / JSON helpers
  const [hairTemplateKey, setHairTemplateKey] = useState<string>(
    HAIR_STYLES.includes(state.player.hairStyle) ? state.player.hairStyle : 'waves'
  );
  const [facialTemplateKey, setFacialTemplateKey] = useState<string>(
    BUILTIN_FACIAL_TEMPLATES.includes(state.player.facialHair) ? state.player.facialHair : 'beard'
  );
  const [outfitTemplateKey, setOutfitTemplateKey] = useState<string>(
    OUTFIT_STYLES.some((o) => o.id === state.player.outfitStyle) ? (state.player.outfitStyle as string) : 'tee'
  );
  const [targetNpcId, setTargetNpcId] = useState<string>(
    () => state.npcs.find((n) => n.alive)?.id ?? ''
  );
  const [showJsonBox, setShowJsonBox] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [exportScope, setExportScope] = useState<ExportScope>('pack');
  const [packName, setPackName] = useState('Custom Style Pack');
  const [packAuthor, setPackAuthor] = useState('');
  const [packIncludeHair, setPackIncludeHair] = useState(true);
  const [packIncludeFacial, setPackIncludeFacial] = useState(true);
  const [packIncludeOutfit, setPackIncludeOutfit] = useState(true);
  const [jsonPretty, setJsonPretty] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Viewport pinch-zoom & pan state (shared across Head Hair, Facial Hair & Outfit modes)
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panTool, setPanTool] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const zoomRef = useRef(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  zoomRef.current = zoom;
  panRef.current = pan;

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startPan: { x: number; y: number };
    startMid: { x: number; y: number };
  } | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPan: { x: number; y: number };
  } | null>(null);
  const lastPanTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const wasPinchingRef = useRef(false);

  // Pointer drawing state
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastCellRef = useRef<[number, number] | null>(null);
  const lineStartRef = useRef<[number, number] | null>(null);
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);
  const [lineEndCell, setLineEndCell] = useState<[number, number] | null>(null);
  const strokeSnapshotRef = useRef<GridSnapshot | null>(null);

  const makeSnapshot = useCallback(
    (): GridSnapshot => ({
      back: cloneHairGrid(backGrid),
      front: cloneHairGrid(frontGrid),
      facial: cloneHairGrid(facialGrid),
      outfit: cloneOutfitGrid(outfitGrid),
    }),
    [backGrid, frontGrid, facialGrid, outfitGrid]
  );

  const pushHistory = useCallback((snap: GridSnapshot) => {
    setUndoStack((prev) => [...prev.slice(-29), snap]);
    setRedoStack([]);
  }, []);

  const backSpans = useMemo(() => compressGridToSpans(backGrid), [backGrid]);
  const frontSpans = useMemo(() => compressGridToSpans(frontGrid), [frontGrid]);
  const facialSpans = useMemo(() => compressGridToSpans(facialGrid), [facialGrid]);
  const outfitSpans = useMemo(() => compressOutfitGridToSpans(outfitGrid), [outfitGrid]);

  const customHairOverride = useMemo(
    () => ({ backSpans, frontSpans, capBehavior }),
    [backSpans, frontSpans, capBehavior]
  );
  const customFacialOverride = useMemo(() => ({ spans: facialSpans }), [facialSpans]);
  const customOutfitOverride = useMemo(() => ({ spans: outfitSpans }), [outfitSpans]);

  const currentWorkingGrid: PixelGrid =
    studioMode === 'outfit'
      ? outfitGrid
      : studioMode === 'facial'
        ? facialGrid
        : activeLayer === 'front'
          ? frontGrid
          : backGrid;

  const setCurrentWorkingGrid = useCallback(
    (updater: PixelGrid | ((prev: PixelGrid) => PixelGrid)) => {
      if (studioMode === 'outfit') {
        setOutfitGrid((curr) =>
          (typeof updater === 'function' ? updater(curr) : updater) as OutfitGrid
        );
      } else if (studioMode === 'facial') {
        setFacialGrid((curr) =>
          (typeof updater === 'function' ? updater(curr) : updater) as HairGrid
        );
      } else if (activeLayer === 'front') {
        setFrontGrid((curr) =>
          (typeof updater === 'function' ? updater(curr) : updater) as HairGrid
        );
      } else {
        setBackGrid((curr) =>
          (typeof updater === 'function' ? updater(curr) : updater) as HairGrid
        );
      }
    },
    [studioMode, activeLayer]
  );

  // Compute exact hair/facial tone preview colors matching PixelPortrait logic
  const toneColors = useMemo<Record<HairToneRole, string>>(() => {
    if (previewDead) {
      return {
        dark: '#29292f',
        mid: '#3c3c44',
        hi: '#4b4b54',
        deep: '#202026',
        fade: '#424048',
        gold: '#5b5862',
        goldHi: '#706c78',
        tie: '#56545f',
        tieHi: '#6e6c78',
      };
    }
    const entry = getHairColorEntry(previewHairColor);
    const effectiveDyed = Boolean(entry?.dyed);
    const base =
      !effectiveDyed && previewAge >= 60
        ? '#7f8088'
        : entry?.gradient
          ? entry.gradient[0]
          : previewHairColor.startsWith('#')
            ? previewHairColor
            : entry?.hex ?? '#141213';
    const fBase = !effectiveDyed && previewAge >= 60 ? '#7f8088' : effectiveDyed ? '#1b1818' : base;
    const activeBase = studioMode === 'facial' ? fBase : base;
    const sShade = shiftHex(previewSkin, -24);
    const tieBase = previewGangTint ?? '#d8d4c8';
    return {
      dark: activeBase,
      mid: shiftHex(activeBase, studioMode === 'facial' ? 18 : 26),
      hi:
        studioMode === 'facial'
          ? shiftHex(activeBase, 34)
          : !effectiveDyed && previewAge >= 46 && previewAge < 60
            ? '#7b7c84'
            : shiftHex(activeBase, 44),
      deep: shiftHex(activeBase, -18),
      fade: lerpHex(sShade, activeBase, studioMode === 'facial' ? 0.35 : 0.55),
      gold: '#c9a959',
      goldHi: '#f0d98c',
      tie: tieBase,
      tieHi: shiftHex(tieBase, 28),
    };
  }, [previewHairColor, previewSkin, previewAge, previewDead, studioMode, previewGangTint]);

  // Compute exact outfit tone colors matching PixelPortrait logic
  const outfitRoleColors = useMemo<Record<OutfitToneRole, string>>(() => {
    const top = previewDead ? '#2a2a30' : previewShirtColor;
    const setAccent = previewGangTint ? (previewDead ? '#56545f' : previewGangTint) : null;
    return {
      base: top,
      hi: shiftHex(top, 16),
      shade: shiftHex(top, -22),
      deep: shiftHex(top, -36),
      trim: setAccent ? shiftHex(setAccent, -16) : shiftHex(top, 26),
      accent: setAccent ?? '#d8d4c8',
      inner: previewDead ? '#4d4d55' : '#d8d4c8',
      hardware: previewDead ? '#52525c' : '#989ba6',
      skin: previewDead ? '#706e76' : previewSkin,
      skinShade: previewDead ? '#525058' : shiftHex(previewSkin, -24),
    };
  }, [previewShirtColor, previewGangTint, previewSkin, previewDead]);

  const resolveActivePaintValue = useCallback(
    (): string => (studioMode === 'outfit' ? activeOutfitTone : activeTone),
    [studioMode, activeOutfitTone, activeTone]
  );

  const activePaintHex = useMemo(() => {
    if (studioMode !== 'outfit') return toneColors[activeTone];
    if (activeOutfitTone.startsWith('#')) return activeOutfitTone;
    return outfitRoleColors[activeOutfitTone as OutfitToneRole] ?? outfitRoleColors.base;
  }, [studioMode, toneColors, activeTone, outfitRoleColors, activeOutfitTone]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-29), makeSnapshot()]);
      setBackGrid(last.back);
      setFrontGrid(last.front);
      setFacialGrid(last.facial);
      setOutfitGrid(last.outfit);
      return prev.slice(0, -1);
    });
  }, [makeSnapshot]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-29), makeSnapshot()]);
      setBackGrid(next.back);
      setFrontGrid(next.front);
      setFacialGrid(next.facial);
      setOutfitGrid(next.outfit);
      return prev.slice(0, -1);
    });
  }, [makeSnapshot]);

  // Draw overlay (grid lines, mirror axis, cap/neck guides, active layer highlight, clip feedback, hover / line preview)
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, EDITOR_PX, EDITOR_PX);

    if (highlightLayer) {
      ctx.fillStyle =
        studioMode === 'outfit'
          ? 'rgba(111, 162, 212, 0.28)'
          : studioMode === 'facial'
            ? 'rgba(79, 180, 119, 0.28)'
            : activeLayer === 'front'
              ? 'rgba(214, 167, 84, 0.25)'
              : 'rgba(111, 162, 212, 0.25)';
      for (let y = 0; y < PORTRAIT_GRID_SIZE; y++) {
        for (let x = 0; x < PORTRAIT_GRID_SIZE; x++) {
          if (currentWorkingGrid[y][x]) {
            ctx.fillRect(x * CELL_PX, y * CELL_PX, CELL_PX, CELL_PX);
          }
        }
      }
    }

    if (showGridLines) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let i = 1; i < PORTRAIT_GRID_SIZE; i++) {
        const p = i * CELL_PX + 0.5;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, EDITOR_PX);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(EDITOR_PX, p);
        ctx.stroke();
      }
    }

    if (mirrorX) {
      ctx.strokeStyle = 'rgba(214, 167, 84, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(24 * CELL_PX + 0.5, 0);
      ctx.lineTo(24 * CELL_PX + 0.5, EDITOR_PX);
      ctx.stroke();
    }

    if (
      studioMode === 'hair' &&
      capBehavior === 'hide_top' &&
      (previewAccessory === 'cap' || previewAccessory === 'durag')
    ) {
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 99, 99, 0.7)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 13 * CELL_PX + 0.5);
      ctx.lineTo(EDITOR_PX, 13 * CELL_PX + 0.5);
      ctx.stroke();
      ctx.restore();
    }

    if (studioMode === 'outfit') {
      ctx.save();
      ctx.strokeStyle = 'rgba(111, 162, 212, 0.5)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 32 * CELL_PX + 0.5);
      ctx.lineTo(EDITOR_PX, 32 * CELL_PX + 0.5);
      ctx.stroke();
      ctx.restore();
    }

    if (activeTool === 'line' && lineStartRef.current && lineEndCell) {
      const pts = bresenhamLine(lineStartRef.current[0], lineStartRef.current[1], lineEndCell[0], lineEndCell[1]);
      ctx.fillStyle = activePaintHex;
      ctx.globalAlpha = 0.78;
      for (const [px, py] of pts) {
        if (!clipLock || currentWorkingGrid[py]?.[px] !== null) {
          ctx.fillRect(px * CELL_PX, py * CELL_PX, CELL_PX, CELL_PX);
        }
        if (mirrorX) {
          const mx = 47 - px;
          if (!clipLock || currentWorkingGrid[py]?.[mx] !== null) {
            ctx.fillRect(mx * CELL_PX, py * CELL_PX, CELL_PX, CELL_PX);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    if (hoverCell) {
      const [hx, hy] = hoverCell;
      const szCells = activeTool === 'brush' || activeTool === 'eraser' ? nibSize : 1;
      const sz = szCells * CELL_PX;
      let anyInside = true;
      if (clipLock && activeTool !== 'eraser' && activeTool !== 'eyedropper') {
        anyInside = false;
        for (let dy = 0; dy < szCells; dy++) {
          for (let dx = 0; dx < szCells; dx++) {
            const px = hx + dx;
            const py = hy + dy;
            if (currentWorkingGrid[py]?.[px] !== null) {
              anyInside = true;
              break;
            }
          }
          if (anyInside) break;
        }
      }

      ctx.save();
      if (clipLock && activeTool !== 'eraser' && activeTool !== 'eyedropper') {
        ctx.strokeStyle = anyInside ? '#4fb477' : 'rgba(152, 150, 163, 0.55)';
        if (!anyInside) ctx.setLineDash([2, 2]);
      } else {
        ctx.strokeStyle = '#ecebe4';
      }
      ctx.lineWidth = 1;
      ctx.strokeRect(hx * CELL_PX + 0.5, hy * CELL_PX + 0.5, sz - 1, sz - 1);
      if (mirrorX && activeTool !== 'eyedropper') {
        const mx = 47 - hx - (szCells - 1);
        ctx.strokeStyle =
          clipLock && activeTool !== 'eraser'
            ? anyInside
              ? 'rgba(79, 180, 119, 0.75)'
              : 'rgba(152, 150, 163, 0.35)'
            : 'rgba(214, 167, 84, 0.75)';
        ctx.strokeRect(mx * CELL_PX + 0.5, hy * CELL_PX + 0.5, sz - 1, sz - 1);
      }
      ctx.restore();
    }
  }, [
    studioMode,
    showGridLines,
    mirrorX,
    clipLock,
    capBehavior,
    previewAccessory,
    highlightLayer,
    activeLayer,
    currentWorkingGrid,
    activeTool,
    activePaintHex,
    nibSize,
    hoverCell,
    lineEndCell,
  ]);

  const paintCell = useCallback(
    (grid: PixelGrid, x: number, y: number, val: string | null) => {
      const size = activeTool === 'brush' || activeTool === 'eraser' ? nibSize : 1;
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (px < 0 || py < 0 || px >= PORTRAIT_GRID_SIZE || py >= PORTRAIT_GRID_SIZE) continue;
          if (!clipLock || val === null || grid[py][px] !== null) {
            grid[py][px] = val;
          }
          if (mirrorX) {
            const mx = 47 - px;
            if (mx >= 0 && mx < PORTRAIT_GRID_SIZE) {
              if (!clipLock || val === null || grid[py][mx] !== null) {
                grid[py][mx] = val;
              }
            }
          }
        }
      }
    },
    [activeTool, nibSize, mirrorX, clipLock]
  );

  const clampPanForZoom = useCallback((nextPan: { x: number; y: number }, z: number) => {
    if (z <= 1) return { x: 0, y: 0 };
    const vp = viewportRef.current;
    const size = vp ? Math.min(vp.clientWidth, vp.clientHeight) : EDITOR_PX;
    const maxOffset = Math.max(0, (size * (z - 1)) / 2 + size * 0.15);
    return {
      x: Math.max(-maxOffset, Math.min(maxOffset, nextPan.x)),
      y: Math.max(-maxOffset, Math.min(maxOffset, nextPan.y)),
    };
  }, []);

  const applyZoomAtPoint = useCallback(
    (targetZoom: number, clientX?: number, clientY?: number) => {
      const prevZoom = zoomRef.current;
      const nextZoom = Math.max(1, Math.min(6, Math.round(targetZoom * 100) / 100));
      if (nextZoom === 1) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }
      const vp = viewportRef.current;
      if (vp && clientX !== undefined && clientY !== undefined) {
        const rect = vp.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const relX = clientX - cx - panRef.current.x;
        const relY = clientY - cy - panRef.current.y;
        const ratio = nextZoom / prevZoom;
        const nextPan = {
          x: panRef.current.x - relX * (ratio - 1),
          y: panRef.current.y - relY * (ratio - 1),
        };
        setZoom(nextZoom);
        setPan(clampPanForZoom(nextPan, nextZoom));
      } else {
        setZoom(nextZoom);
        setPan(clampPanForZoom(panRef.current, nextZoom));
      }
    },
    [clampPanForZoom]
  );

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Spacebar hold for quick desktop panning
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      setSpaceHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Non-passive wheel & touch listeners on fixed viewport so mobile browsers never hijack pinch/pan
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || zoomRef.current > 1 || e.deltaY < 0) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        applyZoomAtPoint(zoomRef.current * factor, e.clientX, e.clientY);
      }
    };
    const onTouchPrevent = (e: TouchEvent) => {
      if (e.touches.length >= 2 || panTool || zoomRef.current > 1) {
        e.preventDefault();
      }
    };
    const onGlobalReset = () => {
      activePointersRef.current.clear();
      pinchStateRef.current = null;
      panDragRef.current = null;
      wasPinchingRef.current = false;
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    vp.addEventListener('touchstart', onTouchPrevent, { passive: false });
    vp.addEventListener('touchmove', onTouchPrevent, { passive: false });
    window.addEventListener('blur', onGlobalReset);
    return () => {
      vp.removeEventListener('wheel', onWheel);
      vp.removeEventListener('touchstart', onTouchPrevent);
      vp.removeEventListener('touchmove', onTouchPrevent);
      window.removeEventListener('blur', onGlobalReset);
    };
  }, [applyZoomAtPoint, panTool]);

  const cancelActiveStroke = useCallback(() => {
    if (drawingRef.current && strokeSnapshotRef.current) {
      const snap = strokeSnapshotRef.current;
      if (studioMode === 'outfit') {
        setOutfitGrid(snap.outfit);
      } else if (studioMode === 'facial') {
        setFacialGrid(snap.facial);
      } else if (activeLayer === 'back') {
        setBackGrid(snap.back);
      } else {
        setFrontGrid(snap.front);
      }
    }
    drawingRef.current = false;
    strokeSnapshotRef.current = null;
    lastCellRef.current = null;
    lineStartRef.current = null;
    setLineEndCell(null);
  }, [studioMode, activeLayer]);

  const cellFromPointer = (e: React.PointerEvent<HTMLElement>): [number, number] | null => {
    const canvas = overlayRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rx = ((e.clientX - rect.left) / rect.width) * PORTRAIT_GRID_SIZE;
    const ry = ((e.clientY - rect.top) / rect.height) * PORTRAIT_GRID_SIZE;
    const cx = Math.max(0, Math.min(47, Math.floor(rx)));
    const cy = Math.max(0, Math.min(47, Math.floor(ry)));
    return [cx, cy];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') e.preventDefault();
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    // Two-finger pinch-to-zoom & pan gesture (works in every mode regardless of tool)
    if (activePointersRef.current.size >= 2) {
      cancelActiveStroke();
      panDragRef.current = null;
      wasPinchingRef.current = true;
      const pts = Array.from(activePointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      pinchStateRef.current = {
        startDist: Math.max(12, Math.hypot(dx, dy)),
        startZoom: zoomRef.current,
        startPan: { ...panRef.current },
        startMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
      };
      return;
    }

    // Single-pointer pan (Pan tool, middle mouse button, or Space held)
    if (panTool || spaceHeld || e.button === 1) {
      if (panTool && e.pointerType === 'touch') {
        const now = Date.now();
        const prevTap = lastPanTapRef.current;
        if (prevTap && now - prevTap.time < 280 && Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 28) {
          lastPanTapRef.current = null;
          if (zoomRef.current > 1.2) {
            resetView();
          } else {
            applyZoomAtPoint(2, e.clientX, e.clientY);
          }
          return;
        }
        lastPanTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }
      panDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPan: { ...panRef.current },
      };
      return;
    }

    const cell = cellFromPointer(e);
    if (!cell) return;
    const [cx, cy] = cell;
    const isEraseBtn = e.button === 2;
    const effectiveTool: ToolKind = isEraseBtn ? 'eraser' : activeTool;

    if (effectiveTool === 'eyedropper') {
      if (studioMode === 'outfit') {
        const picked = outfitGrid[cy][cx];
        if (picked) {
          setActiveOutfitTone(picked);
          if (picked.startsWith('#')) setCustomOutfitHex(picked);
          setActiveTool('brush');
          onStatus(`Picked "${picked}" outfit color.`);
        }
        return;
      }
      const picked =
        studioMode === 'facial'
          ? facialGrid[cy][cx]
          : frontGrid[cy][cx] ?? backGrid[cy][cx];
      if (picked) {
        setActiveTone(picked);
        setActiveTool('brush');
        onStatus(`Picked "${picked}" tone.`);
      }
      return;
    }

    const paintVal = resolveActivePaintValue();

    if (effectiveTool === 'fill') {
      if (clipLock && currentWorkingGrid[cy][cx] === null) {
        onStatus('Clip is ON — click inside already-drawn pixels to fill.');
        return;
      }
      pushHistory(makeSnapshot());
      let filled = floodFillGrid(currentWorkingGrid, cx, cy, paintVal, clipLock);
      if (mirrorX) {
        filled = floodFillGrid(filled, 47 - cx, cy, paintVal, clipLock);
      }
      setCurrentWorkingGrid(filled);
      return;
    }

    strokeSnapshotRef.current = makeSnapshot();
    drawingRef.current = true;
    lastCellRef.current = cell;

    if (effectiveTool === 'line') {
      lineStartRef.current = cell;
      setLineEndCell(cell);
      return;
    }

    const next = clonePixelGrid(currentWorkingGrid);
    paintCell(next, cx, cy, effectiveTool === 'eraser' ? null : paintVal);
    setCurrentWorkingGrid(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Active two-finger pinch-to-zoom & pan
    if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const st = pinchStateRef.current;
      const nextZoom = Math.round(Math.max(1, Math.min(6, st.startZoom * (dist / st.startDist))) * 100) / 100;
      const vp = viewportRef.current;
      zoomRef.current = nextZoom;
      if (vp) {
        const rect = vp.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const ratio = nextZoom / st.startZoom;
        const rawPan = {
          x: st.startPan.x + (mid.x - st.startMid.x) - (st.startMid.x - cx - st.startPan.x) * (ratio - 1),
          y: st.startPan.y + (mid.y - st.startMid.y) - (st.startMid.y - cy - st.startPan.y) * (ratio - 1),
        };
        const clamped = clampPanForZoom(rawPan, nextZoom);
        panRef.current = clamped;
        setZoom(nextZoom);
        setPan(clamped);
      } else {
        setZoom(nextZoom);
      }
      setHoverCell(null);
      return;
    }

    // Active single-pointer pan drag
    if (panDragRef.current && panDragRef.current.pointerId === e.pointerId) {
      const d = panDragRef.current;
      const clamped = clampPanForZoom(
        {
          x: d.startPan.x + (e.clientX - d.startX),
          y: d.startPan.y + (e.clientY - d.startY),
        },
        zoomRef.current
      );
      panRef.current = clamped;
      setPan(clamped);
      setHoverCell(null);
      return;
    }

    if (wasPinchingRef.current) return;

    const cell = cellFromPointer(e);
    setHoverCell(panTool || spaceHeld ? null : cell);
    if (!drawingRef.current || !cell) return;
    const [cx, cy] = cell;

    if (activeTool === 'line') {
      setLineEndCell(cell);
      return;
    }

    const isEraseBtn = (e.buttons & 2) !== 0;
    const val = isEraseBtn || activeTool === 'eraser' ? null : resolveActivePaintValue();
    const prev = lastCellRef.current ?? cell;
    const linePts = bresenhamLine(prev[0], prev[1], cx, cy);
    lastCellRef.current = cell;

    setCurrentWorkingGrid((curr) => {
      const next = clonePixelGrid(curr);
      for (const [lx, ly] of linePts) {
        paintCell(next, lx, ly, val);
      }
      return next;
    });
  };

  const finishStroke = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
      if (panDragRef.current?.pointerId === e.pointerId) {
        panDragRef.current = null;
      }
    } else {
      activePointersRef.current.clear();
      panDragRef.current = null;
    }
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
      // Seamless handoff from 2-finger pinch to 1-finger pan with the remaining finger
      if (wasPinchingRef.current && activePointersRef.current.size === 1) {
        const [remId, remPos] = Array.from(activePointersRef.current.entries())[0];
        panDragRef.current = {
          pointerId: remId,
          startX: remPos.x,
          startY: remPos.y,
          startPan: { ...panRef.current },
        };
      } else if (activePointersRef.current.size === 0) {
        wasPinchingRef.current = false;
      }
    }
    if (!drawingRef.current) return;
    if (activeTool === 'line' && lineStartRef.current && lineEndCell) {
      const pts = bresenhamLine(lineStartRef.current[0], lineStartRef.current[1], lineEndCell[0], lineEndCell[1]);
      const val = resolveActivePaintValue();
      setCurrentWorkingGrid((curr) => {
        const next = clonePixelGrid(curr);
        for (const [lx, ly] of pts) {
          paintCell(next, lx, ly, val);
        }
        return next;
      });
    }
    if (strokeSnapshotRef.current) {
      pushHistory(strokeSnapshotRef.current);
      strokeSnapshotRef.current = null;
    }
    drawingRef.current = false;
    lastCellRef.current = null;
    lineStartRef.current = null;
    setLineEndCell(null);
  };

  const handleToggleClip = () => {
    setClipLock((prev) => {
      const next = !prev;
      if (next && (activeTool === 'eraser' || activeTool === 'eyedropper')) {
        setActiveTool('brush');
      }
      if (next) {
        const hasAny = currentWorkingGrid.some((row) => row.some((c) => c !== null));
        onStatus(
          hasAny
            ? 'Clip ON — paint, line, and fill stay strictly inside already-drawn pixels.'
            : 'Clip ON — draw base pixels with Clip off first so strokes have a mask.'
        );
      } else {
        onStatus('Clip OFF — freehand painting enabled.');
      }
      return next;
    });
  };

  const handleLoadHairTemplate = (key: string) => {
    pushHistory(makeSnapshot());
    const saved = savedStyles.find((s) => s.id === key);
    if (saved) {
      setBackGrid(expandSpansToGrid(saved.backSpans));
      setFrontGrid(expandSpansToGrid(saved.frontSpans));
      setEditingHairId(saved.id);
      setOverrideTargetStyle(null);
      setHairName(saved.name);
      setGenderPool(saved.genderPool);
      setCapBehavior(saved.capBehavior);
      onStatus(`Loaded custom cut "${saved.name}".`);
      return;
    }
    const styleKey = key as HairStyle;
    const existingOverride = builtInOverrides[styleKey];
    if (existingOverride) {
      setBackGrid(expandSpansToGrid(existingOverride.backSpans));
      setFrontGrid(expandSpansToGrid(existingOverride.frontSpans));
      setCapBehavior(existingOverride.capBehavior);
      setEditingHairId(null);
      setOverrideTargetStyle(styleKey);
      setHairName(`${key.replace(/_/g, ' ')} (Edited)`);
      onStatus(`Loaded edited override for "${key}". Use Revert to Default anytime.`);
      return;
    }
    const builtIn = captureBuiltInHairSpans(styleKey);
    setBackGrid(expandSpansToGrid(builtIn.backSpans));
    setFrontGrid(expandSpansToGrid(builtIn.frontSpans));
    setEditingHairId(null);
    setOverrideTargetStyle(styleKey);
    setHairName(`${key.replace(/_/g, ' ')} Edit`);
    onStatus(`Loaded "${key}" template onto 48×48 grid.`);
  };

  const handleLoadFacialTemplate = (key: string) => {
    pushHistory(makeSnapshot());
    const saved = savedFacials.find((s) => s.id === key);
    if (saved) {
      setFacialGrid(expandSpansToGrid(saved.spans));
      setEditingFacialId(saved.id);
      setFacialName(saved.name);
      onStatus(`Loaded custom facial style "${saved.name}".`);
      return;
    }
    const builtInSpans = captureBuiltInFacialSpans(key as FacialHair);
    setFacialGrid(expandSpansToGrid(builtInSpans));
    setEditingFacialId(null);
    setFacialName(`${key.replace(/_/g, ' ')} Edit`);
    onStatus(`Loaded "${key}" facial template onto 48×48 grid.`);
  };

  const handleLoadOutfitTemplate = (key: string) => {
    pushHistory(makeSnapshot());
    const saved = savedOutfits.find((s) => s.id === key);
    if (saved) {
      setOutfitGrid(expandOutfitSpansToGrid(saved.spans));
      setEditingOutfitId(saved.id);
      setOutfitName(saved.name);
      onStatus(`Loaded custom outfit "${saved.name}".`);
      return;
    }
    const builtInSpans = captureBuiltInOutfitSpans(key as OutfitStyle);
    setOutfitGrid(expandOutfitSpansToGrid(builtInSpans));
    setEditingOutfitId(null);
    setOutfitName(`${key.replace(/_/g, ' ')} Fit`);
    onStatus(`Loaded "${key}" outfit template onto 48×48 grid.`);
  };

  const handleClearLayer = () => {
    pushHistory(makeSnapshot());
    setCurrentWorkingGrid(createEmptyPixelGrid());
    if (studioMode === 'outfit') {
      onStatus('Cleared outfit layer.');
    } else if (studioMode === 'facial') {
      onStatus('Cleared facial hair layer.');
    } else {
      onStatus(`Cleared ${activeLayer} hair layer.`);
    }
  };

  const handleNudge = (dx: number, dy: number) => {
    pushHistory(makeSnapshot());
    setCurrentWorkingGrid((g) => nudgeGrid(g, dx, dy));
  };

  const saveCurrentHair = (forceNew = false): CustomHairStyleDef | null => {
    const cleanName = hairName.trim() || 'Custom Cut';
    if (backSpans.length === 0 && frontSpans.length === 0) {
      onStatus('Draw some hair pixels before saving.');
      return null;
    }
    const id = !forceNew && editingHairId ? editingHairId : makeCustomHairId(cleanName);
    const def: CustomHairStyleDef = {
      id,
      name: cleanName,
      genderPool,
      capBehavior,
      backSpans,
      frontSpans,
      createdAt: Date.now(),
    };
    const nextList = saveCustomHairStyle(def);
    setSavedStyles(nextList);
    setEditingHairId(id);
    setOverrideTargetStyle(null);
    onStatus(`Saved custom hair "${cleanName}" (${backSpans.length + frontSpans.length} spans).`);
    return def;
  };

  const handleOverwriteBuiltInHair = () => {
    if (!overrideTargetStyle) return;
    if (backSpans.length === 0 && frontSpans.length === 0) {
      onStatus('Draw some hair pixels before overwriting a built-in style.');
      return;
    }
    const nextOverrides = saveBuiltInHairOverride(overrideTargetStyle, {
      capBehavior,
      backSpans,
      frontSpans,
    });
    setBuiltInOverrides(nextOverrides);
    onStatus(
      `Overwrote built-in "${overrideTargetStyle}" (${backSpans.length + frontSpans.length} spans). Revert anytime.`
    );
  };

  const handleRevertBuiltInHair = (style: HairStyle, reloadOnGrid = true) => {
    const nextOverrides = resetBuiltInHairOverride(style);
    setBuiltInOverrides(nextOverrides);
    if (reloadOnGrid && overrideTargetStyle === style) {
      pushHistory(makeSnapshot());
      const factory = captureBuiltInHairSpans(style);
      setBackGrid(expandSpansToGrid(factory.backSpans));
      setFrontGrid(expandSpansToGrid(factory.frontSpans));
      setHairName(`${style.replace(/_/g, ' ')} Edit`);
    }
    onStatus(`Reverted "${style}" back to its factory default.`);
  };

  const handleResetAllBuiltInOverrides = () => {
    const nextOverrides = resetAllBuiltInHairOverrides();
    setBuiltInOverrides(nextOverrides);
    if (overrideTargetStyle) {
      pushHistory(makeSnapshot());
      const factory = captureBuiltInHairSpans(overrideTargetStyle);
      setBackGrid(expandSpansToGrid(factory.backSpans));
      setFrontGrid(expandSpansToGrid(factory.frontSpans));
      setHairName(`${overrideTargetStyle.replace(/_/g, ' ')} Edit`);
    }
    onStatus('Reset all overwritten built-in hair styles to factory defaults.');
  };

  const saveCurrentFacial = (forceNew = false): CustomFacialHairDef | null => {
    const cleanName = facialName.trim() || 'Custom Beard';
    if (facialSpans.length === 0) {
      onStatus('Draw some facial hair pixels before saving.');
      return null;
    }
    const id = !forceNew && editingFacialId ? editingFacialId : makeCustomFacialId(cleanName);
    const def: CustomFacialHairDef = {
      id,
      name: cleanName,
      spans: facialSpans,
      createdAt: Date.now(),
    };
    const nextList = saveCustomFacialHair(def);
    setSavedFacials(nextList);
    setEditingFacialId(id);
    onStatus(`Saved custom facial style "${cleanName}" (${facialSpans.length} spans).`);
    return def;
  };

  const saveCurrentOutfit = (forceNew = false): CustomOutfitDef | null => {
    const cleanName = outfitName.trim() || 'Custom Fit';
    if (outfitSpans.length === 0) {
      onStatus('Draw some outfit pixels before saving.');
      return null;
    }
    const id = !forceNew && editingOutfitId ? editingOutfitId : makeCustomOutfitId(cleanName);
    const def: CustomOutfitDef = {
      id,
      name: cleanName,
      spans: outfitSpans,
      createdAt: Date.now(),
    };
    const nextList = saveCustomOutfit(def);
    setSavedOutfits(nextList);
    setEditingOutfitId(id);
    onStatus(`Saved custom outfit "${cleanName}" (${outfitSpans.length} spans).`);
    return def;
  };

  const handleApplyToPlayer = () => {
    if (studioMode === 'outfit') {
      const saved = saveCurrentOutfit(false);
      if (!saved) return;
      onUpdateState(
        {
          ...state,
          player: {
            ...state.player,
            outfitStyle: saved.id,
            shirtColor: previewShirtColor,
          },
        },
        `Equipped "${saved.name}" on ${state.player.name}.`
      );
      return;
    }
    if (studioMode === 'facial') {
      const saved = saveCurrentFacial(false);
      if (!saved) return;
      onUpdateState(
        {
          ...state,
          player: {
            ...state.player,
            facialHair: saved.id,
          },
        },
        state.player.gender === 'woman'
          ? `Saved & assigned "${saved.name}" (renders on masculine frames age 16+).`
          : `Applied "${saved.name}" to ${state.player.name}.`
      );
      return;
    }
    const saved = saveCurrentHair(false);
    if (!saved) return;
    onUpdateState(
      {
        ...state,
        player: {
          ...state.player,
          hairStyle: saved.id,
        },
      },
      `Applied "${saved.name}" to ${state.player.name}.`
    );
  };

  const handleApplyToNpc = () => {
    const npc = state.npcs.find((n) => n.id === targetNpcId);
    if (!npc) return onStatus('Pick a living NPC first.');
    if (studioMode === 'outfit') {
      const saved = saveCurrentOutfit(false);
      if (!saved) return;
      onUpdateState(
        {
          ...state,
          npcs: state.npcs.map((n) =>
            n.id === npc.id ? { ...n, outfitStyle: saved.id, shirtColor: previewShirtColor } : n
          ),
        },
        `Equipped "${saved.name}" on ${npc.name}.`
      );
      return;
    }
    if (studioMode === 'facial') {
      const saved = saveCurrentFacial(false);
      if (!saved) return;
      onUpdateState(
        {
          ...state,
          npcs: state.npcs.map((n) => (n.id === npc.id ? { ...n, facialHair: saved.id } : n)),
        },
        `Applied "${saved.name}" to ${npc.name}.`
      );
      return;
    }
    const saved = saveCurrentHair(false);
    if (!saved) return;
    onUpdateState(
      {
        ...state,
        npcs: state.npcs.map((n) => (n.id === npc.id ? { ...n, hairStyle: saved.id } : n)),
      },
      `Applied "${saved.name}" to ${npc.name}.`
    );
  };

  const handleDeleteSavedHair = (id: string) => {
    const next = deleteCustomHairStyle(id);
    setSavedStyles(next);
    if (editingHairId === id) setEditingHairId(null);
    onStatus('Deleted saved custom hair style.');
  };

  const handleDeleteSavedFacial = (id: string) => {
    const next = deleteCustomFacialHair(id);
    setSavedFacials(next);
    if (editingFacialId === id) setEditingFacialId(null);
    onStatus('Deleted saved custom facial style.');
  };

  const handleDeleteSavedOutfit = (id: string) => {
    const next = deleteCustomOutfit(id);
    setSavedOutfits(next);
    if (editingOutfitId === id) setEditingOutfitId(null);
    onStatus('Deleted saved custom outfit.');
  };

  const handleCopyTs = async () => {
    const ts =
      studioMode === 'outfit'
        ? exportCustomOutfitAsTs({
            id: editingOutfitId ?? makeCustomOutfitId(outfitName || 'fit'),
            name: outfitName || 'Custom Fit',
            spans: outfitSpans,
            createdAt: Date.now(),
          })
        : studioMode === 'facial'
          ? exportCustomFacialAsTs({
              id: editingFacialId ?? makeCustomFacialId(facialName || 'beard'),
              name: facialName || 'Custom Beard',
              spans: facialSpans,
              createdAt: Date.now(),
            })
          : exportCustomHairAsTs({
              id: editingHairId ?? makeCustomHairId(hairName || 'cut'),
              name: hairName || 'Custom Cut',
              genderPool,
              capBehavior,
              backSpans,
              frontSpans,
              createdAt: Date.now(),
            });
    try {
      await navigator.clipboard.writeText(ts);
      onStatus(
        `Copied ${studioMode === 'outfit' ? 'opx(...)' : studioMode === 'facial' ? 'fpx(...)' : 'hpx(...)'} TypeScript code.`
      );
    } catch {
      setJsonInput(ts);
      setShowJsonBox(true);
      onStatus('Clipboard blocked — code shown in export box below.');
    }
  };

  const buildCurrentExportJson = useCallback((): { json: string; filename: string; summary: string } | null => {
    const baseName = packName.trim() || 'Custom Style Pack';
    if (exportScope === 'item') {
      if (studioMode === 'outfit') {
        if (outfitSpans.length === 0) {
          onStatus('Draw some outfit pixels before exporting.');
          return null;
        }
        const name = outfitName.trim() || 'Custom Fit';
        const json = exportSingleItemJson({
          category: 'outfit',
          name,
          author: packAuthor,
          pretty: jsonPretty,
          outfit: {
            id: editingOutfitId ?? makeCustomOutfitId(name),
            name,
            spans: outfitSpans,
            createdAt: Date.now(),
          },
        });
        return { json, filename: `${slugifyFilename(name, 'outfit')}-outfit.json`, summary: `1 outfit ("${name}")` };
      }
      if (studioMode === 'facial') {
        if (facialSpans.length === 0) {
          onStatus('Draw some facial hair pixels before exporting.');
          return null;
        }
        const name = facialName.trim() || 'Custom Beard';
        const json = exportSingleItemJson({
          category: 'facial',
          name,
          author: packAuthor,
          pretty: jsonPretty,
          facial: {
            id: editingFacialId ?? makeCustomFacialId(name),
            name,
            spans: facialSpans,
            createdAt: Date.now(),
          },
        });
        return { json, filename: `${slugifyFilename(name, 'facial')}-facial.json`, summary: `1 facial ("${name}")` };
      }
      if (backSpans.length === 0 && frontSpans.length === 0) {
        onStatus('Draw some hair pixels before exporting.');
        return null;
      }
      const name = hairName.trim() || 'Custom Cut';
      const json = exportSingleItemJson({
        category: 'hair',
        name,
        author: packAuthor,
        pretty: jsonPretty,
        hair: {
          id: editingHairId ?? makeCustomHairId(name),
          name,
          genderPool,
          capBehavior,
          backSpans,
          frontSpans,
          createdAt: Date.now(),
        },
      });
      return { json, filename: `${slugifyFilename(name, 'hair')}-hair.json`, summary: `1 hairstyle ("${name}")` };
    }

    if (exportScope === 'mode') {
      const hairs = studioMode === 'hair' ? savedStyles : [];
      const overridesToExport =
        studioMode === 'hair' && overrideCount > 0 ? builtInOverrides : undefined;
      const facialStyles = studioMode === 'facial' ? savedFacials : [];
      const outfits = studioMode === 'outfit' ? savedOutfits : [];
      const ovExportCount = overridesToExport ? Object.keys(overridesToExport).length : 0;
      const total = hairs.length + facialStyles.length + outfits.length + ovExportCount;
      if (total === 0) {
        onStatus(`Save at least one ${studioMode} style before exporting this mode.`);
        return null;
      }
      const label = studioMode === 'outfit' ? 'outfits' : studioMode === 'facial' ? 'facials' : 'hairs';
      const json = exportStylePackJson({
        name: `${baseName} (${label})`,
        author: packAuthor,
        hairs,
        facialStyles,
        outfits,
        builtInHairOverrides: overridesToExport,
        pretty: jsonPretty,
      });
      return {
        json,
        filename: `${slugifyFilename(baseName)}-${label}.json`,
        summary:
          ovExportCount > 0
            ? `${hairs.length} hair · ${ovExportCount} override(s)`
            : `${total} ${studioMode} item(s)`,
      };
    }

    // Full unified pack (any combination of hair, facial, outfit)
    const hairs = packIncludeHair ? savedStyles : [];
    const overridesToExport =
      packIncludeHair && overrideCount > 0 ? builtInOverrides : undefined;
    const ovExportCount = overridesToExport ? Object.keys(overridesToExport).length : 0;
    const facialStyles = packIncludeFacial ? savedFacials : [];
    const outfits = packIncludeOutfit ? savedOutfits : [];
    const total = hairs.length + facialStyles.length + outfits.length + ovExportCount;
    if (total === 0) {
      onStatus('Select at least one non-empty category to export a pack.');
      return null;
    }
    const json = exportStylePackJson({
      name: baseName,
      author: packAuthor,
      hairs,
      facialStyles,
      outfits,
      builtInHairOverrides: overridesToExport,
      pretty: jsonPretty,
    });
    return {
      json,
      filename: `${slugifyFilename(baseName)}-pack.json`,
      summary: `${hairs.length} hair${ovExportCount > 0 ? ` · ${ovExportCount} overrides` : ''} · ${facialStyles.length} facial · ${outfits.length} outfit`,
    };
  }, [
    exportScope,
    studioMode,
    packName,
    packAuthor,
    jsonPretty,
    packIncludeHair,
    packIncludeFacial,
    packIncludeOutfit,
    savedStyles,
    builtInOverrides,
    overrideCount,
    savedFacials,
    savedOutfits,
    outfitSpans,
    outfitName,
    editingOutfitId,
    facialSpans,
    facialName,
    editingFacialId,
    backSpans,
    frontSpans,
    hairName,
    editingHairId,
    genderPool,
    capBehavior,
    onStatus,
  ]);

  const handleExportJson = () => {
    const built = buildCurrentExportJson();
    if (!built) return;
    setJsonInput(built.json);
    setShowJsonBox(true);
    onStatus(`Generated JSON (${built.summary} · ${built.json.length.toLocaleString()} bytes).`);
  };

  const handleDownloadJson = () => {
    const built = buildCurrentExportJson();
    if (!built) return;
    setJsonInput(built.json);
    downloadJsonFile(built.filename, built.json);
    onStatus(`Downloaded ${built.filename} (${built.summary}).`);
  };

  const handleCopyJson = async () => {
    const built = buildCurrentExportJson();
    if (!built) return;
    setJsonInput(built.json);
    try {
      await navigator.clipboard.writeText(built.json);
      onStatus(`Copied JSON (${built.summary}) to clipboard.`);
    } catch {
      setShowJsonBox(true);
      onStatus('Clipboard blocked — JSON loaded in the box below.');
    }
  };

  const handleImportJson = (rawOverride?: string) => {
    const source = rawOverride ?? jsonInput;
    const res = importAnyStyleJson(source);
    if (!res.ok) return onStatus(res.error);
    setSavedStyles(res.hairs);
    setBuiltInOverrides(res.hairOverrides);
    setSavedFacials(res.facialStyles);
    setSavedOutfits(res.outfits);
    if (res.packName) setPackName(res.packName);
    onStatus(formatImportSummary(res));
  };

  const handleUploadJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setJsonInput(text);
      setShowJsonBox(true);
      handleImportJson(text);
    };
    reader.onerror = () => onStatus('Failed to read JSON file.');
    reader.readAsText(file);
  };

  const toolBtn = (active: boolean) =>
    `flex h-8 items-center gap-1 whitespace-nowrap shrink-0 border px-2 text-[10px] font-semibold transition-colors ${
      active
        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
        : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
    }`;

  const aliveNpcs = useMemo(() => state.npcs.filter((n) => n.alive).slice(0, 60), [state.npcs]);

  const effectiveBandanaColor =
    studioMode === 'outfit'
      ? previewGangTint
      : previewAccessory !== 'none'
        ? previewGangTint ?? '#c8963e'
        : null;

  return (
    <div className="space-y-3">
      {/* TOP BAR: MODE SWITCH + STYLE META + TEMPLATE LOADER */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* STUDIO MODE SWITCHER */}
          <div className="flex items-center border border-[#262632] bg-[#111115]">
            <button
              type="button"
              onClick={() => setStudioMode('hair')}
              className={`h-8 whitespace-nowrap shrink-0 px-2.5 text-[10px] font-semibold transition-colors ${
                studioMode === 'hair'
                  ? 'bg-[#211a10] text-[#ecebe4]'
                  : 'text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              Head Hair
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioMode('facial');
                if (previewGender === 'woman') setPreviewGender('man');
                if (previewAge < 16) setPreviewAge(22);
              }}
              className={`h-8 whitespace-nowrap shrink-0 border-l border-[#262632] px-2.5 text-[10px] font-semibold transition-colors ${
                studioMode === 'facial'
                  ? 'bg-[#211a10] text-[#ecebe4]'
                  : 'text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              Facial Hair
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('outfit')}
              className={`h-8 whitespace-nowrap shrink-0 border-l border-[#262632] px-2.5 text-[10px] font-semibold transition-colors ${
                studioMode === 'outfit'
                  ? 'bg-[#211a10] text-[#ecebe4]'
                  : 'text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              Outfit
            </button>
          </div>

          {studioMode === 'hair' ? (
            <>
              <input
                type="text"
                value={hairName}
                onChange={(e) => setHairName(e.target.value)}
                maxLength={32}
                placeholder="Hairstyle name"
                className="h-8 w-36 border border-[#262632] bg-[#111115] px-2 text-[11px] font-semibold text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
              />
              <select
                value={genderPool}
                onChange={(e) => setGenderPool(e.target.value as 'man' | 'woman' | 'unisex')}
                className="h-8 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4]"
              >
                <option value="unisex">Pool: Unisex</option>
                <option value="man">Pool: Men</option>
                <option value="woman">Pool: Women</option>
              </select>
              <select
                value={capBehavior}
                onChange={(e) => setCapBehavior(e.target.value as 'hide_top' | 'keep')}
                className="h-8 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4]"
              >
                <option value="hide_top">Under Cap: Tuck Top</option>
                <option value="keep">Under Cap: Keep All</option>
              </select>
            </>
          ) : studioMode === 'facial' ? (
            <input
              type="text"
              value={facialName}
              onChange={(e) => setFacialName(e.target.value)}
              maxLength={32}
              placeholder="Facial style name"
              className="h-8 w-44 border border-[#262632] bg-[#111115] px-2 text-[11px] font-semibold text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
            />
          ) : (
            <input
              type="text"
              value={outfitName}
              onChange={(e) => setOutfitName(e.target.value)}
              maxLength={32}
              placeholder="Outfit name"
              className="h-8 w-44 border border-[#262632] bg-[#111115] px-2 text-[11px] font-semibold text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {studioMode === 'hair' ? (
            <>
              <select
                value={hairTemplateKey}
                onChange={(e) => setHairTemplateKey(e.target.value)}
                className="h-8 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4]"
              >
                <optgroup label="Built-In Styles (23)">
                  {HAIR_STYLES.map((h) => (
                    <option key={h} value={h}>
                      {builtInOverrides[h] ? `${h} (edited)` : h}
                    </option>
                  ))}
                </optgroup>
                {savedStyles.length > 0 && (
                  <optgroup label="Saved Custom Cuts">
                    {savedStyles.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                onClick={() => handleLoadHairTemplate(hairTemplateKey)}
                className="h-8 whitespace-nowrap shrink-0 border border-[#262632] bg-[#18181f] px-2.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754]"
              >
                Load Template
              </button>
            </>
          ) : studioMode === 'facial' ? (
            <>
              <select
                value={facialTemplateKey}
                onChange={(e) => setFacialTemplateKey(e.target.value)}
                className="h-8 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4]"
              >
                <optgroup label="Built-In Facial Styles">
                  {BUILTIN_FACIAL_TEMPLATES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </optgroup>
                {savedFacials.length > 0 && (
                  <optgroup label="Saved Facial Cuts">
                    {savedFacials.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                onClick={() => handleLoadFacialTemplate(facialTemplateKey)}
                className="h-8 whitespace-nowrap shrink-0 border border-[#262632] bg-[#18181f] px-2.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754]"
              >
                Load Template
              </button>
            </>
          ) : (
            <>
              <select
                value={outfitTemplateKey}
                onChange={(e) => setOutfitTemplateKey(e.target.value)}
                className="h-8 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4]"
              >
                <optgroup label="Built-In Outfits (6)">
                  {OUTFIT_STYLES.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
                {savedOutfits.length > 0 && (
                  <optgroup label="Saved Custom Outfits">
                    {savedOutfits.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                onClick={() => handleLoadOutfitTemplate(outfitTemplateKey)}
                className="h-8 whitespace-nowrap shrink-0 border border-[#262632] bg-[#18181f] px-2.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754]"
              >
                Load Template
              </button>
            </>
          )}
        </div>
      </div>

      {/* STUDIO WORKSPACE */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT COLUMN: TOOLS + 48x48 CANVAS */}
        <div className="space-y-2.5 lg:col-span-7">
          {/* LAYER + TOOL ROW */}
          <div className="flex flex-wrap items-center gap-1.5 border border-[#262632] bg-[#0a0a0c] p-2">
            {studioMode === 'hair' && (
              <div className="flex items-center gap-1 border-r border-[#262632] pr-2">
                <button type="button" onClick={() => setActiveLayer('front')} className={toolBtn(activeLayer === 'front')}>
                  Front Layer
                </button>
                <button type="button" onClick={() => setActiveLayer('back')} className={toolBtn(activeLayer === 'back')}>
                  Back Layer
                </button>
              </div>
            )}

            <button type="button" onClick={() => setActiveTool('brush')} className={toolBtn(activeTool === 'brush')}>
              <Brush className="h-3 w-3" /> Brush
            </button>
            <button type="button" onClick={() => setActiveTool('eraser')} className={toolBtn(activeTool === 'eraser')}>
              <Eraser className="h-3 w-3" /> Erase
            </button>
            <button type="button" onClick={() => setActiveTool('line')} className={toolBtn(activeTool === 'line')}>
              <Minus className="h-3 w-3" /> Line
            </button>
            <button type="button" onClick={() => setActiveTool('fill')} className={toolBtn(activeTool === 'fill')}>
              <PaintBucket className="h-3 w-3" /> Fill
            </button>
            <button type="button" onClick={() => setActiveTool('eyedropper')} className={toolBtn(activeTool === 'eyedropper')}>
              <Pipette className="h-3 w-3" /> Pick
            </button>

            <button
              type="button"
              onClick={handleToggleClip}
              title="Clip to drawn pixels: paint/line/fill stay strictly inside existing pixels"
              className={`flex h-8 items-center gap-1 whitespace-nowrap shrink-0 border px-2 text-[10px] font-semibold transition-colors ${
                clipLock
                  ? 'border-[#4fb477] bg-[#132118] text-[#7ed6a1]'
                  : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              <Lock className="h-3 w-3" /> Clip
            </button>

            <div className="flex items-center gap-1 border-l border-[#262632] pl-2">
              <button type="button" onClick={() => setNibSize(1)} className={toolBtn(nibSize === 1)}>
                1px
              </button>
              <button type="button" onClick={() => setNibSize(2)} className={toolBtn(nibSize === 2)}>
                2px
              </button>
            </div>
          </div>

          {/* TONE ROLE / COLOR PALETTE */}
          <div className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2">
            {studioMode === 'outfit' ? (
              <div className="flex flex-1 flex-wrap items-center gap-1">
                {OUTFIT_TONE_LABELS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.hint}
                    onClick={() => {
                      setActiveOutfitTone(t.id);
                      if (activeTool === 'eraser' || activeTool === 'eyedropper') setActiveTool('brush');
                    }}
                    className={`flex h-7 items-center gap-1 whitespace-nowrap shrink-0 border px-1.5 text-[10px] font-semibold ${
                      activeOutfitTone === t.id && activeTool !== 'eraser'
                        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 border border-black/60"
                      style={{ backgroundColor: outfitRoleColors[t.id] }}
                    />
                    <span>{t.label}</span>
                  </button>
                ))}
                <label
                  title="Fixed RGB custom hex color (stays exact across all shirt colors)"
                  className={`flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 border px-1.5 text-[10px] font-semibold ${
                    activeOutfitTone.startsWith('#') && activeTool !== 'eraser'
                      ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                      : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                  }`}
                >
                  <input
                    type="color"
                    value={customOutfitHex}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setCustomOutfitHex(hex);
                      setActiveOutfitTone(hex as OutfitToneValue);
                      if (activeTool === 'eraser' || activeTool === 'eyedropper') setActiveTool('brush');
                    }}
                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>Hex</span>
                </label>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {TONE_LABELS.filter(
                  (t) =>
                    studioMode === 'hair' ||
                    (t.id !== 'gold' && t.id !== 'goldHi' && t.id !== 'tie' && t.id !== 'tieHi')
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.hint}
                    onClick={() => {
                      setActiveTone(t.id);
                      if (activeTool === 'eraser' || activeTool === 'eyedropper') setActiveTool('brush');
                    }}
                    className={`flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 border px-2 text-[10px] font-semibold ${
                      activeTone === t.id && activeTool !== 'eraser'
                        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 border border-black/60"
                      style={{ backgroundColor: toneColors[t.id] }}
                    />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 self-start">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Undo"
                className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Redo"
                className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] disabled:opacity-40"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 48x48 LAYERED MANNEQUIN + PINCH-ZOOM INTERACTIVE CANVAS */}
          <div className="flex flex-col items-center justify-center border border-[#262632] bg-[#070709] p-3">
            {/* ZOOM & PAN BAR */}
            <div className="mb-2 flex w-full max-w-[384px] flex-wrap items-center justify-between gap-1 text-[10px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyZoomAtPoint(zoom - 0.5)}
                  disabled={zoom <= 1}
                  title="Zoom out"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#ecebe4] hover:border-[#d6a754] disabled:opacity-40"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={resetView}
                  title="Reset zoom to 100%"
                  className="h-7 min-w-[44px] border border-[#262632] bg-[#111115] px-1.5 font-mono text-[10px] tabular-nums text-[#ecebe4] hover:border-[#d6a754]"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => applyZoomAtPoint(zoom + 0.5)}
                  disabled={zoom >= 6}
                  title="Zoom in"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#ecebe4] hover:border-[#d6a754] disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                </button>
                {[1, 2, 4].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => (preset === 1 ? resetView() : applyZoomAtPoint(preset))}
                    className={`h-7 border px-1.5 font-mono text-[10px] tabular-nums ${
                      Math.abs(zoom - preset) < 0.05
                        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                    }`}
                  >
                    {preset}×
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPanTool((v) => !v)}
                  title="Pan tool (drag canvas when zoomed in; also works with 2 fingers or holding Space)"
                  className={`flex h-7 items-center gap-1 whitespace-nowrap border px-2 text-[10px] font-semibold ${
                    panTool || spaceHeld
                      ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                      : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                  }`}
                >
                  <Hand className="h-3 w-3" /> Pan
                </button>
                {(zoom > 1 || pan.x !== 0 || pan.y !== 0) && (
                  <button
                    type="button"
                    onClick={resetView}
                    title="Reset zoom and pan"
                    className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#9896a3] hover:border-[#d6a754] hover:text-[#ecebe4]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div
              ref={viewportRef}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              onLostPointerCapture={finishStroke}
              onPointerLeave={(e) => {
                if (e.buttons === 0 && e.pointerType === 'mouse') setHoverCell(null);
              }}
              className={`relative aspect-square w-full max-w-[384px] overflow-hidden border border-[#262632] bg-[#111115] touch-none select-none ${
                panTool || spaceHeld ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
              }`}
            >
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
                className="pointer-events-none relative h-full w-full will-change-transform"
              >
                <PixelPortrait
                  skinTone={previewSkin}
                  gender={previewGender}
                  hairStyle={studioMode === 'hair' ? 'bald' : previewHairStyle}
                  hairColor={previewHairColor}
                  facialHair={studioMode === 'facial' ? 'none' : previewFacialHair}
                  shirtColor={previewShirtColor}
                  bandanaColor={effectiveBandanaColor}
                  gangAccessory={previewAccessory}
                  age={previewAge}
                  dead={previewDead}
                  size={EDITOR_PX}
                  seed="hair_maker_mannequin"
                  className="!border-0 h-full w-full"
                  customHairOverride={studioMode === 'hair' ? customHairOverride : undefined}
                  customFacialOverride={studioMode === 'facial' ? customFacialOverride : undefined}
                  customOutfitOverride={studioMode === 'outfit' ? customOutfitOverride : undefined}
                />
                <canvas
                  ref={overlayRef}
                  width={EDITOR_PX}
                  height={EDITOR_PX}
                  className="pixelated pointer-events-none absolute inset-0 h-full w-full"
                />
              </div>
            </div>

            {/* CANVAS CONTROLS & NUDGE */}
            <div className="mt-2.5 flex w-full max-w-[384px] flex-wrap items-center justify-between gap-1.5 text-[10px]">
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => setMirrorX((m) => !m)} className={toolBtn(mirrorX)}>
                  <FlipHorizontal2 className="h-3 w-3" /> Mirror
                </button>
                <button type="button" onClick={() => setShowGridLines((g) => !g)} className={toolBtn(showGridLines)}>
                  Grid
                </button>
                <button type="button" onClick={() => setHighlightLayer((h) => !h)} className={toolBtn(highlightLayer)}>
                  Mask
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleNudge(-1, 0)}
                  title="Nudge left"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d6a754]"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNudge(0, -1)}
                  title="Nudge up"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d6a754]"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNudge(0, 1)}
                  title="Nudge down"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d6a754]"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNudge(1, 0)}
                  title="Nudge right"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d6a754]"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={handleClearLayer}
                  className="h-7 whitespace-nowrap border border-[#8c2b2b] bg-[#211012] px-2 text-[10px] font-semibold text-[#f0a3a3]"
                >
                  {studioMode === 'outfit'
                    ? 'Clear Fit'
                    : studioMode === 'facial'
                      ? 'Clear Facial'
                      : `Clear ${activeLayer === 'front' ? 'Front' : 'Back'}`}
                </button>
              </div>
            </div>

            <div className="mt-1.5 flex w-full max-w-[384px] items-center justify-between text-[9px] tabular-nums text-[#9896a3]">
              <span>
                {hoverCell
                  ? `x:${hoverCell[0]} y:${hoverCell[1]}${clipLock ? ' · clip lock' : ''}`
                  : clipLock
                    ? 'Clip ON · pinch or scroll to zoom'
                    : studioMode === 'outfit'
                      ? 'Pinch/scroll zoom · dashed y:32 collar'
                      : 'Pinch or scroll to zoom · right-click erases'}
              </span>
              <span>
                {studioMode === 'outfit'
                  ? `Outfit ${outfitSpans.length} spans`
                  : studioMode === 'facial'
                    ? `Facial ${facialSpans.length} spans`
                    : `Back ${backSpans.length} · Front ${frontSpans.length} spans`}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE TESTER, SAVE/APPLY, SAVED LIBRARY */}
        <div className="space-y-2.5 lg:col-span-5">
          {/* LIVE SCALE PREVIEW + MANNEQUIN TESTER */}
          <section className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#ecebe4]">Live Portrait Preview</span>
              <span className="text-[10px] tabular-nums text-[#9896a3]">96px · 48px</span>
            </div>

            <div className="flex items-center gap-3">
              <PixelPortrait
                skinTone={previewSkin}
                gender={previewGender}
                hairStyle={studioMode === 'hair' ? 'bald' : previewHairStyle}
                hairColor={previewHairColor}
                facialHair={studioMode === 'facial' ? 'none' : previewFacialHair}
                shirtColor={previewShirtColor}
                bandanaColor={effectiveBandanaColor}
                gangAccessory={previewAccessory}
                age={previewAge}
                dead={previewDead}
                size={96}
                seed="hair_maker_mannequin"
                customHairOverride={studioMode === 'hair' ? customHairOverride : undefined}
                customFacialOverride={studioMode === 'facial' ? customFacialOverride : undefined}
                customOutfitOverride={studioMode === 'outfit' ? customOutfitOverride : undefined}
              />
              <PixelPortrait
                skinTone={previewSkin}
                gender={previewGender}
                hairStyle={studioMode === 'hair' ? 'bald' : previewHairStyle}
                hairColor={previewHairColor}
                facialHair={studioMode === 'facial' ? 'none' : previewFacialHair}
                shirtColor={previewShirtColor}
                bandanaColor={effectiveBandanaColor}
                gangAccessory={previewAccessory}
                age={previewAge}
                dead={previewDead}
                size={48}
                seed="hair_maker_mannequin"
                customHairOverride={studioMode === 'hair' ? customHairOverride : undefined}
                customFacialOverride={studioMode === 'facial' ? customFacialOverride : undefined}
                customOutfitOverride={studioMode === 'outfit' ? customOutfitOverride : undefined}
              />
              <div className="flex-1 space-y-1.5 text-[10px]">
                <div className="flex flex-wrap gap-1">
                  {SKIN_TONES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setPreviewSkin(hex)}
                      aria-label={`Skin ${hex}`}
                      className={`h-5 w-5 border ${previewSkin === hex ? 'border-[#ecebe4] ring-1 ring-[#d6a754]' : 'border-[#262632]'}`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                {studioMode === 'outfit' ? (
                  <>
                    <div className="flex flex-wrap gap-1">
                      {OUTFIT_COLORS.map((oc) => (
                        <button
                          key={oc.id}
                          type="button"
                          title={`Shirt: ${oc.label}`}
                          onClick={() => setPreviewShirtColor(oc.hex)}
                          className={`h-5 w-5 border ${previewShirtColor === oc.hex ? 'border-[#ecebe4] ring-1 ring-[#d6a754]' : 'border-[#262632]'}`}
                          style={{ backgroundColor: oc.hex }}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {PREVIEW_GANG_SWATCHES.map((gs) => (
                        <button
                          key={gs.label}
                          type="button"
                          title={`Set Accent: ${gs.label}`}
                          onClick={() => setPreviewGangTint(gs.hex)}
                          className={`h-4 w-4 border ${previewGangTint === gs.hex ? 'border-[#ecebe4] ring-1 ring-[#d6a754]' : 'border-[#262632]'}`}
                          style={{ backgroundColor: gs.hex ?? '#18181f' }}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {HAIR_COLORS.map((hc) => (
                      <button
                        key={hc.id}
                        type="button"
                        title={hc.label}
                        onClick={() => setPreviewHairColor(hc.hex)}
                        className={`h-5 w-5 border ${previewHairColor === hc.hex ? 'border-[#ecebe4] ring-1 ring-[#d6a754]' : 'border-[#262632]'}`}
                        style={{ background: getHairSwatchBackground(hc) }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 border-t border-[#1e1e26] pt-2 text-[10px]">
              <select
                value={previewGender}
                onChange={(e) => setPreviewGender(e.target.value as Gender)}
                className="h-7 border border-[#262632] bg-[#111115] px-1.5 text-[#ecebe4]"
              >
                {GENDERS.map((g) => (
                  <option key={g.id} value={g.id}>
                    Frame: {g.label}
                  </option>
                ))}
              </select>
              <select
                value={previewAccessory}
                onChange={(e) => setPreviewAccessory(e.target.value as GangAccessory)}
                className="h-7 border border-[#262632] bg-[#111115] px-1.5 text-[#ecebe4]"
              >
                {GANG_ACCESSORIES.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    Headgear: {acc.label}
                  </option>
                ))}
              </select>
              {studioMode === 'hair' ? (
                <select
                  value={previewFacialHair}
                  onChange={(e) => setPreviewFacialHair(e.target.value as FacialHair)}
                  className="h-7 border border-[#262632] bg-[#111115] px-1.5 text-[#ecebe4]"
                >
                  {FACIAL_HAIRS.map((fh) => (
                    <option key={fh} value={fh}>
                      Facial: {fh}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={previewHairStyle}
                  onChange={(e) => setPreviewHairStyle(e.target.value as HairStyle)}
                  className="h-7 border border-[#262632] bg-[#111115] px-1.5 text-[#ecebe4]"
                >
                  {HAIR_STYLES.map((hs) => (
                    <option key={hs} value={hs}>
                      Hair: {hs}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex gap-1">
                <select
                  value={previewAge}
                  onChange={(e) => setPreviewAge(Number(e.target.value))}
                  className="h-7 flex-1 border border-[#262632] bg-[#111115] px-1.5 text-[#ecebe4]"
                >
                  <option value={22}>Age 22</option>
                  <option value={50}>Age 50 (Gray)</option>
                  <option value={65}>Age 65 (Silver)</option>
                </select>
                <button
                  type="button"
                  onClick={() => setPreviewDead((d) => !d)}
                  className={`h-7 border px-2 font-semibold ${
                    previewDead
                      ? 'border-[#d96363] bg-[#2a1414] text-[#f0a3a3]'
                      : 'border-[#262632] bg-[#111115] text-[#9896a3]'
                  }`}
                >
                  RIP
                </button>
              </div>
            </div>
          </section>

          {/* SAVE & APPLY ACTIONS */}
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  studioMode === 'outfit'
                    ? saveCurrentOutfit(false)
                    : studioMode === 'facial'
                      ? saveCurrentFacial(false)
                      : saveCurrentHair(false)
                }
                className="flex h-8 items-center justify-center gap-1 whitespace-nowrap border border-[#d6a754] bg-[#211a10] px-2 text-[10px] font-semibold text-[#ecebe4] hover:bg-[#2c2214]"
              >
                <Save className="h-3.5 w-3.5" />{' '}
                {(studioMode === 'outfit'
                  ? editingOutfitId
                  : studioMode === 'facial'
                    ? editingFacialId
                    : editingHairId)
                  ? 'Update Saved'
                  : 'Save Custom'}
              </button>
              <button
                type="button"
                onClick={() =>
                  studioMode === 'outfit'
                    ? saveCurrentOutfit(true)
                    : studioMode === 'facial'
                      ? saveCurrentFacial(true)
                      : saveCurrentHair(true)
                }
                className="flex h-8 items-center justify-center gap-1 whitespace-nowrap border border-[#262632] bg-[#18181f] px-2 text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754]"
              >
                Save As New
              </button>
            </div>

            {studioMode === 'hair' && overrideTargetStyle && (
              <div className="flex flex-wrap items-center gap-1.5 border border-[#3a3120] bg-[#14110b] p-2">
                <button
                  type="button"
                  onClick={handleOverwriteBuiltInHair}
                  className="flex h-7 flex-1 items-center justify-center gap-1 whitespace-nowrap border border-[#d6a754] bg-[#211a10] px-2 text-[10px] font-semibold text-[#ecebe4] hover:bg-[#2c2214]"
                >
                  <Save className="h-3 w-3" /> Overwrite &ldquo;{overrideTargetStyle}&rdquo;
                </button>
                {builtInOverrides[overrideTargetStyle] && (
                  <button
                    type="button"
                    onClick={() => handleRevertBuiltInHair(overrideTargetStyle, true)}
                    className="flex h-7 items-center justify-center gap-1 whitespace-nowrap border border-[#262632] bg-[#18181f] px-2 text-[10px] font-medium text-[#d8d4c8] hover:border-[#b23a3a] hover:text-[#f0a3a3]"
                  >
                    <RotateCcw className="h-3 w-3" /> Revert Default
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleApplyToPlayer}
              className="flex h-8 w-full items-center justify-center gap-1.5 whitespace-nowrap border border-[#2e8b57] bg-[#132118] px-2 text-[10px] font-semibold text-[#7ed6a1] hover:bg-[#192b20]"
            >
              <UserCheck className="h-3.5 w-3.5" /> Save &amp; Equip on {state.player.name}
            </button>

            <div className="flex gap-1.5">
              <select
                value={targetNpcId}
                onChange={(e) => setTargetNpcId(e.target.value)}
                className="h-8 min-w-0 flex-1 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4]"
              >
                {aliveNpcs.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} ({n.role})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleApplyToNpc}
                className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap border border-[#4a7ba7] bg-[#121c26] px-2.5 text-[10px] font-semibold text-[#6fa2d4]"
              >
                <Users className="h-3 w-3" /> Apply NPC
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-[#1e1e26] pt-2">
              <button
                type="button"
                onClick={handleCopyTs}
                className="flex h-7 flex-1 items-center justify-center gap-1 whitespace-nowrap border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
              >
                <ClipboardCopy className="h-3 w-3" /> Copy TS
              </button>
              <button
                type="button"
                onClick={() => setShowJsonBox((v) => !v)}
                className={`flex h-7 flex-1 items-center justify-center gap-1 whitespace-nowrap border px-2 text-[10px] font-semibold ${
                  showJsonBox
                    ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                    : 'border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d6a754]'
                }`}
              >
                <Package className="h-3 w-3" /> Export / Pack
              </button>
            </div>

            {showJsonBox && (
              <div className="space-y-2 border-t border-[#1e1e26] pt-2 text-[10px]">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleUploadJsonFile}
                  className="hidden"
                />

                {/* Scope selector */}
                <div className="grid grid-cols-3 border border-[#262632] bg-[#111115]">
                  {(
                    [
                      { id: 'item', label: 'Current Item' },
                      { id: 'mode', label: 'This Mode' },
                      { id: 'pack', label: 'Full Pack' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setExportScope(sc.id)}
                      className={`h-7 whitespace-nowrap text-[10px] font-semibold transition-colors ${
                        exportScope === sc.id
                          ? 'bg-[#211a10] text-[#ecebe4]'
                          : 'text-[#9896a3] hover:text-[#ecebe4]'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                {/* Pack meta */}
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={packName}
                    onChange={(e) => setPackName(e.target.value)}
                    placeholder="Pack name"
                    maxLength={40}
                    className="h-7 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={packAuthor}
                    onChange={(e) => setPackAuthor(e.target.value)}
                    placeholder="Author (optional)"
                    maxLength={32}
                    className="h-7 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
                  />
                </div>

                {/* Category toggles for Full Pack */}
                {exportScope === 'pack' && (
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#d8d4c8]">
                    <label className="flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={packIncludeHair}
                        onChange={(e) => setPackIncludeHair(e.target.checked)}
                        className="accent-[#d6a754]"
                      />
                      <span className="tabular-nums">Hair ({savedStyles.length})</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={packIncludeFacial}
                        onChange={(e) => setPackIncludeFacial(e.target.checked)}
                        className="accent-[#d6a754]"
                      />
                      <span className="tabular-nums">Facial ({savedFacials.length})</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={packIncludeOutfit}
                        onChange={(e) => setPackIncludeOutfit(e.target.checked)}
                        className="accent-[#d6a754]"
                      />
                      <span className="tabular-nums">Outfits ({savedOutfits.length})</span>
                    </label>
                  </div>
                )}

                {/* Format + Export action strip */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setJsonPretty((p) => !p)}
                    className="h-7 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#9896a3] hover:text-[#ecebe4]"
                  >
                    {jsonPretty ? 'Pretty' : 'Minified'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754]"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="flex h-7 items-center gap-1 border border-[#262632] bg-[#18181f] px-2 text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754]"
                  >
                    <ClipboardCopy className="h-3 w-3" /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="flex h-7 flex-1 items-center justify-center gap-1 whitespace-nowrap border border-[#d6a754] bg-[#211a10] px-2 text-[10px] font-semibold text-[#ecebe4] hover:bg-[#2c2214]"
                  >
                    <Download className="h-3 w-3" /> Download .json
                  </button>
                </div>

                {/* JSON textarea */}
                <textarea
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  rows={5}
                  placeholder="Generated JSON appears here, or paste any v2 style pack / legacy hair, facial, or outfit JSON to import..."
                  className="w-full border border-[#262632] bg-[#111115] p-2 font-mono text-[10px] text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
                />

                {/* Import action strip */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[9px] tabular-nums text-[#9896a3]">
                    {jsonInput.length > 0 ? `${jsonInput.length.toLocaleString()} bytes` : 'Accepts packs or single items'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-7 items-center gap-1 whitespace-nowrap border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
                    >
                      <Upload className="h-3 w-3" /> File
                    </button>
                    <button
                      type="button"
                      onClick={() => handleImportJson()}
                      className="h-7 whitespace-nowrap border border-[#2e8b57] bg-[#132118] px-2.5 text-[10px] font-semibold text-[#7ed6a1]"
                    >
                      Import JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowJsonBox(false)}
                      className="h-7 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#9896a3]"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* SAVED CUSTOM STYLES LIBRARY */}
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#ecebe4]">
                {studioMode === 'outfit'
                  ? `Saved Outfits (${savedOutfits.length})`
                  : studioMode === 'facial'
                    ? `Saved Facial Cuts (${savedFacials.length})`
                    : `Saved Custom Cuts (${savedStyles.length})`}
              </span>
              <span className="text-[9px] text-[#9896a3]">
                {studioMode === 'outfit' ? 'Used in Wardrobe & Setup' : 'Used in Barber & Setup'}
              </span>
            </div>

            {studioMode === 'hair' ? (
              savedStyles.length === 0 ? (
                <div className="py-3 text-center text-[10px] text-[#9896a3]">
                  No custom cuts saved yet. Paint &amp; hit Save Custom.
                </div>
              ) : (
                <div className="grid max-h-[176px] grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                  {savedStyles.map((s) => (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between gap-2 border p-1.5 ${
                        editingHairId === s.id
                          ? 'border-[#d6a754] bg-[#1b1710]'
                          : 'border-[#262632] bg-[#111115]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadHairTemplate(s.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <PixelPortrait
                          skinTone={previewSkin}
                          gender={s.genderPool === 'woman' ? 'woman' : 'man'}
                          hairStyle={s.id}
                          hairColor={previewHairColor}
                          size={32}
                          seed={s.id}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{s.name}</div>
                          <div className="text-[9px] tabular-nums text-[#9896a3]">
                            {s.genderPool} · {s.backSpans.length + s.frontSpans.length} spans
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedHair(s.id)}
                        aria-label={`Delete ${s.name}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:border-[#8c2b2b] hover:text-[#f0a3a3]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : null}

            {studioMode === 'hair' && overrideCount > 0 && (
              <div className="mt-2 space-y-1.5 border-t border-[#262632] pt-2">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-[#d6a754]">
                    Overwritten Built-In ({overrideCount})
                  </span>
                  <button
                    type="button"
                    onClick={handleResetAllBuiltInOverrides}
                    className="text-[9px] text-[#9896a3] hover:text-[#f0a3a3]"
                  >
                    Reset All
                  </button>
                </div>
                <div className="grid max-h-[132px] grid-cols-1 gap-1 overflow-y-auto pr-1">
                  {(Object.values(builtInOverrides).filter(Boolean) as BuiltInHairOverride[]).map((ov) => (
                    <div
                      key={ov.id}
                      className={`flex items-center justify-between gap-2 border px-2 py-1 ${
                        overrideTargetStyle === ov.id
                          ? 'border-[#d6a754] bg-[#1b1710]'
                          : 'border-[#262632] bg-[#111115]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setHairTemplateKey(ov.id);
                          handleLoadHairTemplate(ov.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <PixelPortrait
                          key={`${ov.id}:${ov.updatedAt}`}
                          skinTone={previewSkin}
                          gender={previewGender}
                          hairStyle={ov.id}
                          hairColor={previewHairColor}
                          size={26}
                          seed={ov.id}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[10px] font-semibold text-[#ecebe4]">{ov.id}</div>
                          <div className="text-[9px] tabular-nums text-[#9896a3]">
                            {ov.backSpans.length + ov.frontSpans.length} spans · edited
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevertBuiltInHair(ov.id, true)}
                        aria-label={`Revert ${ov.id} to default`}
                        className="flex h-6 items-center gap-1 shrink-0 border border-[#262632] bg-[#0a0a0c] px-1.5 text-[9px] text-[#9896a3] hover:border-[#b23a3a] hover:text-[#f0a3a3]"
                      >
                        <RotateCcw className="h-2.5 w-2.5" /> Undo
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {studioMode === 'hair' ? null : studioMode === 'facial' ? (
              savedFacials.length === 0 ? (
                <div className="py-3 text-center text-[10px] text-[#9896a3]">
                  No custom facial cuts saved yet. Paint &amp; hit Save Custom.
                </div>
              ) : (
                <div className="grid max-h-[176px] grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                  {savedFacials.map((s) => (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between gap-2 border p-1.5 ${
                        editingFacialId === s.id
                          ? 'border-[#d6a754] bg-[#1b1710]'
                          : 'border-[#262632] bg-[#111115]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadFacialTemplate(s.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <PixelPortrait
                          skinTone={previewSkin}
                          gender="man"
                          hairStyle={previewHairStyle}
                          hairColor={previewHairColor}
                          facialHair={s.id}
                          age={24}
                          size={32}
                          seed={s.id}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{s.name}</div>
                          <div className="text-[9px] tabular-nums text-[#9896a3]">
                            facial · {s.spans.length} spans
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedFacial(s.id)}
                        aria-label={`Delete ${s.name}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:border-[#8c2b2b] hover:text-[#f0a3a3]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : savedOutfits.length === 0 ? (
              <div className="py-3 text-center text-[10px] text-[#9896a3]">
                No custom outfits saved yet. Paint &amp; hit Save Custom.
              </div>
            ) : (
              <div className="grid max-h-[176px] grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                {savedOutfits.map((s) => (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 border p-1.5 ${
                      editingOutfitId === s.id
                        ? 'border-[#d6a754] bg-[#1b1710]'
                        : 'border-[#262632] bg-[#111115]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadOutfitTemplate(s.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <PixelPortrait
                        skinTone={previewSkin}
                        gender={previewGender}
                        hairStyle={previewHairStyle}
                        hairColor={previewHairColor}
                        shirtColor={previewShirtColor}
                        outfitStyle={s.id}
                        bandanaColor={previewGangTint}
                        size={32}
                        seed={s.id}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{s.name}</div>
                        <div className="text-[9px] tabular-nums text-[#9896a3]">
                          outfit · {s.spans.length} spans
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedOutfit(s.id)}
                      aria-label={`Delete ${s.name}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:border-[#8c2b2b] hover:text-[#f0a3a3]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
