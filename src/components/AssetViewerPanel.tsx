import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Layers, Search, Sun, Moon, Sunset, ZapOff } from 'lucide-react';
import { ASSET_REGISTRY, type AssetCategory, type AssetDefinition } from '../game/assetRegistry';
import {
  BIOME_STRUCTURE_KEYS,
  getBiomeGroundSprite,
  getBiomeStructureSprite,
  type BiomeGroundKind,
} from '../game/biomeSprites';
import { getPixelBuildingSprite } from '../game/pixelBuildingSprites';
import {
  getPixelHillSprite,
  getPixelLandGroundSprite,
  getPixelMiniTreeSprite,
  getPixelTreeClusterSprite,
  getPixelVacantPropSprite,
  type PixelLandKind,
} from '../game/pixelLandSprites';
import {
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
import {
  PIXEL_ROAD_FAR_H,
  PIXEL_ROAD_FAR_W,
  PIXEL_ROAD_NEAR_H,
  PIXEL_ROAD_NEAR_W,
  getPixelRoadSprite,
  type PixelRoadLod,
  type PixelRoadMask,
} from '../game/pixelRoadSprites';
import { getPixelDockSprite, getPixelWaterSprite, type PixelWaterKind } from '../game/pixelWaterSprites';
import type { CityBiome, GameState } from '../game/types';

interface AssetViewerPanelProps {
  state: GameState;
  onStatus: (msg: string) => void;
}

type ViewerCategoryFilter = 'all' | 'building' | 'poi' | 'biome' | 'prop' | 'road_terrain';
type TurfPreviewMode = 'none' | 'player' | 'gang';
type BackdropMode = 'dark' | 'checker' | 'lot';

interface ViewerEntry {
  key: string;
  label: string;
  category: AssetCategory | 'terrain';
  group: Exclude<ViewerCategoryFilter, 'all'>;
  def?: AssetDefinition;
  groundKind?: BiomeGroundKind | PixelLandKind;
  tags: string[];
}

interface RenderOpts {
  timeOfDay: 'day' | 'dusk' | 'night';
  blackout: boolean;
  cityBiome: CityBiome;
  lod: PixelRoadLod;
  lightingAo: boolean;
  turfMode: TurfPreviewMode;
  variant: number;
  gangPrimary: string | null;
  gangSecondary: string | null;
  showGroundUnderlay: boolean;
}

const ALL_TRUE_MASK: PixelRoadMask = { left: true, right: true, up: true, down: true };
const STRAIGHT_MASK: PixelRoadMask = { left: true, right: true, up: false, down: false };
const NO_MASK: PixelRoadMask = { left: false, right: false, up: false, down: false };

function renderSpriteComposite(entry: ViewerEntry, opts: RenderOpts): HTMLCanvasElement {
  const {
    timeOfDay,
    blackout,
    cityBiome,
    lod,
    lightingAo,
    turfMode,
    variant,
    gangPrimary,
    gangSecondary,
    showGroundUnderlay,
  } = opts;
  const key = entry.key;

  let mainCanvas: HTMLCanvasElement | null = null;
  let emissiveCanvas: HTMLCanvasElement | undefined;
  let needsGroundUnderlay = false;

  if (entry.groundKind) {
    if (
      entry.groundKind === 'desert' ||
      entry.groundKind === 'woods' ||
      entry.groundKind === 'beach' ||
      entry.groundKind === 'meadow' ||
      entry.groundKind === 'rural'
    ) {
      mainCanvas = getBiomeGroundSprite({
        kind: entry.groundKind,
        seamMask: ALL_TRUE_MASK,
        roadMask: NO_MASK,
        variant,
        lod,
      });
    } else {
      mainCanvas = getPixelLandGroundSprite({
        kind: entry.groundKind,
        roadMask: NO_MASK,
        variant,
        lod,
      });
    }
  } else if (BIOME_STRUCTURE_KEYS.has(key)) {
    const res = getBiomeStructureSprite(key, {
      variant,
      lod,
      timeOfDay,
      blackout,
      lightingAo,
      isPlayerOwned: turfMode === 'player',
      gangPrimary: turfMode === 'gang' ? gangPrimary : null,
      gangSecondary: turfMode === 'gang' ? gangSecondary : null,
      showTurfFlag: turfMode === 'gang',
    });
    mainCanvas = res.canvas;
    emissiveCanvas = res.emissiveCanvas;
  } else if (entry.def) {
    const def = entry.def;
    const shape = def.procedural.shape;

    if (def.category === 'prop') {
      needsGroundUnderlay = true;
      const lampMode: LampLightMode = blackout ? 'blackout' : timeOfDay;
      switch (key) {
        case 'prop_streetlight':
          mainCanvas = getPixelStreetlightSprite(lampMode, lod);
          break;
        case 'prop_tree':
          mainCanvas = getPixelMiniTreeSprite({ variant, lod, cityBiome });
          break;
        case 'prop_bench':
          mainCanvas = getPixelTreeClusterSprite({ variant, lod, hasBench: true, cityBiome });
          break;
        case 'prop_shipping_container':
          mainCanvas = getPixelContainerSprite(variant, lod);
          break;
        case 'prop_smokestack':
          mainCanvas = getPixelSmokestackSprite(lod);
          break;
        case 'prop_dumpster':
          mainCanvas = getPixelDumpsterSprite(lod);
          break;
        case 'prop_hydrant':
          mainCanvas = getPixelHydrantSprite(lod);
          break;
        case 'prop_fence_wood':
          mainCanvas = getPixelWoodFenceSprite(lod);
          break;
        case 'prop_fence_chain':
          mainCanvas = getPixelChainFenceSprite(lod);
          break;
        case 'prop_propane_tank':
          mainCanvas = getPixelPropaneTankSprite(lod);
          break;
        case 'prop_roadside_sign':
          mainCanvas = getPixelRoadsideSignSprite(variant, lod);
          break;
        case 'prop_hay_bale':
          mainCanvas = getPixelHayBaleSprite(lod);
          break;
        case 'prop_rusted_wreck':
          mainCanvas = getPixelRustedWreckSprite(variant, lod);
          break;
        case 'prop_utility_pole':
          mainCanvas = getPixelUtilityPoleSprite(lod);
          break;
        default:
          mainCanvas = getPixelVacantPropSprite({ variant, lod });
          break;
      }
    } else if (shape === 'dock') {
      const res = getPixelDockSprite({
        variant,
        lod,
        isCargoPier: key === 'poi_dock_pier',
        timeOfDay,
        blackout,
      });
      mainCanvas = res.canvas;
      emissiveCanvas = res.emissiveCanvas;
    } else if (shape === 'water') {
      const waterKind: PixelWaterKind =
        key === 'env_park_pond' ? 'pond' : key === 'env_water_lake' ? 'lake' : 'river';
      mainCanvas = getPixelWaterSprite({
        waterKind,
        mask: waterKind === 'river' ? STRAIGHT_MASK : ALL_TRUE_MASK,
        variant,
        lod,
      });
    } else if (shape === 'road' || shape === 'bridge') {
      mainCanvas = getPixelRoadSprite({
        roadType: def.roadHint ?? 'street',
        mask: STRAIGHT_MASK,
        variant,
        bridge: shape === 'bridge',
        lod,
      });
    } else if (shape === 'court') {
      mainCanvas = getPixelCourtSprite(variant, lod);
    } else if (shape === 'hill') {
      mainCanvas = getPixelHillSprite({ variant, lod, cityBiome });
    } else if (shape === 'park') {
      mainCanvas =
        key === 'env_park_lot'
          ? getPixelVacantPropSprite({ variant, lod })
          : getPixelTreeClusterSprite({ variant, lod, hasBench: true, cityBiome });
      needsGroundUnderlay = true;
    } else {
      const res = getPixelBuildingSprite({
        assetKey: key,
        shape,
        zone: def.zoneHint ?? 'commercial',
        poi: def.poiHint ?? null,
        cityBiome,
        heightUnits: Math.round(20 * (def.procedural.heightScale ?? 1)),
        lotScale: 1,
        variant,
        timeOfDay,
        blackout,
        isPlayerOwned: turfMode === 'player',
        upgradeLevel: 0,
        isFront: false,
        isHome: def.poiHint === 'home',
        hasGraffiti: turfMode === 'gang',
        gangPrimary: turfMode === 'gang' ? gangPrimary : null,
        gangSecondary: turfMode === 'gang' ? gangSecondary : null,
        showTurfFlag: turfMode === 'gang',
        hasMemorial: false,
        lightingAo,
        lod,
      });
      mainCanvas = res.canvas;
      emissiveCanvas = res.emissiveCanvas;
      needsGroundUnderlay = true;
    }
  }

  const baseW = lod === 'near' ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = lod === 'near' ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const outW = mainCanvas ? Math.max(mainCanvas.width, showGroundUnderlay ? baseW : 1) : baseW;
  const outH = mainCanvas ? Math.max(mainCanvas.height, showGroundUnderlay ? baseH : 1) : baseH;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  if (!ctx || !mainCanvas) return out;
  ctx.imageSmoothingEnabled = false;

  if (showGroundUnderlay && (needsGroundUnderlay || !entry.groundKind)) {
    const padCanvas =
      entry.def?.zoneHint === 'park'
        ? getPixelLandGroundSprite({ kind: 'park', roadMask: NO_MASK, variant, lod })
        : getPixelLotPadSprite({
            zoneType: entry.def?.zoneHint ?? 'commercial',
            baseColor: entry.def?.procedural.baseColor ?? '#1b1d24',
            groundColor: entry.def?.procedural.groundColor ?? '#252830',
            sameLot: NO_MASK,
            roadMask: NO_MASK,
            variant,
            lod,
          });
    const px = Math.floor((outW - padCanvas.width) / 2);
    const py = outH - padCanvas.height;
    ctx.drawImage(padCanvas, px, py);
  }

  const drawX = Math.floor((outW - mainCanvas.width) / 2);
  const drawY = outH - mainCanvas.height;
  ctx.drawImage(mainCanvas, drawX, drawY);

  if (emissiveCanvas && !blackout && timeOfDay !== 'day') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(emissiveCanvas, drawX, drawY);
    ctx.restore();
  }

  return out;
}

const ScaledSpriteCanvas: React.FC<{
  sprite: HTMLCanvasElement;
  displayWidth: number;
  displayHeight: number;
  backdrop: BackdropMode;
}> = ({ sprite, displayWidth, displayHeight, backdrop }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = displayWidth;
    c.height = displayHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, displayWidth, displayHeight);

    if (backdrop === 'checker') {
      const cell = 8;
      for (let y = 0; y < displayHeight; y += cell) {
        for (let x = 0; x < displayWidth; x += cell) {
          ctx.fillStyle = ((x / cell + y / cell) & 1) === 0 ? '#16161d' : '#101015';
          ctx.fillRect(x, y, cell, cell);
        }
      }
    }

    const scale = Math.max(1, Math.floor(Math.min(displayWidth / sprite.width, displayHeight / sprite.height)));
    const dw = sprite.width * scale;
    const dh = sprite.height * scale;
    const dx = Math.floor((displayWidth - dw) / 2);
    const dy = displayHeight - dh - Math.max(2, Math.floor((displayHeight - dh) / 4));
    ctx.drawImage(sprite, dx, dy, dw, dh);
  }, [sprite, displayWidth, displayHeight, backdrop]);

  return (
    <canvas
      ref={ref}
      width={displayWidth}
      height={displayHeight}
      className="pixelated block border border-[#262632] bg-[#0a0a0c]"
    />
  );
};

export const AssetViewerPanel: React.FC<AssetViewerPanelProps> = ({ state, onStatus }) => {
  const [category, setCategory] = useState<ViewerCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [timeOfDay, setTimeOfDay] = useState<'day' | 'dusk' | 'night'>('day');
  const [blackout, setBlackout] = useState(false);
  const [cityBiome, setCityBiome] = useState<CityBiome>(state.city.biome ?? 'temperate');
  const [lod, setLod] = useState<PixelRoadLod>('near');
  const [lightingAo, setLightingAo] = useState(true);
  const [turfMode, setTurfMode] = useState<TurfPreviewMode>('none');
  const [variant, setVariant] = useState(0);
  const [showGroundUnderlay, setShowGroundUnderlay] = useState(true);
  const [backdrop, setBackdrop] = useState<BackdropMode>('dark');
  const [zoomScale, setZoomScale] = useState<3 | 4 | 5>(4);

  const entries = useMemo<ViewerEntry[]>(() => {
    const out: ViewerEntry[] = [];
    for (const def of Object.values(ASSET_REGISTRY)) {
      const isBiomeStruct =
        BIOME_STRUCTURE_KEYS.has(def.key) ||
        def.key.startsWith('env_desert_') ||
        def.key.startsWith('env_pine_') ||
        def.key.startsWith('env_beach_') ||
        def.key.startsWith('env_dune_') ||
        def.key.startsWith('env_meadow_') ||
        def.key.startsWith('env_dirt_') ||
        def.key.startsWith('env_rock_');

      let group: ViewerEntry['group'] = 'building';
      if (isBiomeStruct) {
        group = 'biome';
      } else if (def.category === 'prop') {
        group = 'prop';
      } else if (def.category === 'road' || def.procedural.shape === 'water' || def.procedural.shape === 'hill' || def.procedural.shape === 'park') {
        group = 'road_terrain';
      } else if (def.category === 'poi' || def.procedural.shape === 'dock' || def.procedural.shape === 'court') {
        group = 'poi';
      }

      out.push({
        key: def.key,
        label: def.label,
        category: def.category,
        group,
        def,
        tags: [def.key, def.label, def.zoneHint ?? '', def.poiHint ?? '', ...(def.tags ?? [])],
      });
    }

    const groundItems: Array<{ key: string; label: string; kind: BiomeGroundKind | PixelLandKind }> = [
      { key: 'ground_biome_desert', label: 'Ground Tile: Desert Sand', kind: 'desert' },
      { key: 'ground_biome_woods', label: 'Ground Tile: Timber Woods', kind: 'woods' },
      { key: 'ground_biome_beach', label: 'Ground Tile: Coastal Sand', kind: 'beach' },
      { key: 'ground_biome_meadow', label: 'Ground Tile: Meadow Turf', kind: 'meadow' },
      { key: 'ground_biome_rural', label: 'Ground Tile: Rural Dirt', kind: 'rural' },
      { key: 'ground_tile_park', label: 'Ground Tile: City Park', kind: 'park' },
      { key: 'ground_tile_vacant', label: 'Ground Tile: Vacant Lot', kind: 'vacant' },
    ];
    for (const g of groundItems) {
      out.push({
        key: g.key,
        label: g.label,
        category: 'terrain',
        group: 'road_terrain',
        groundKind: g.kind,
        tags: [g.key, g.label, g.kind, 'ground'],
      });
    }

    return out;
  }, []);

  const cityCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of state.tiles) {
      if (t.assetKey) map.set(t.assetKey, (map.get(t.assetKey) ?? 0) + 1);
      if (t.propKeys) {
        for (const pk of t.propKeys) {
          map.set(pk, (map.get(pk) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [state.tiles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (category !== 'all' && e.group !== category) return false;
      if (!q) return true;
      return e.tags.some((t) => t.toLowerCase().includes(q));
    });
  }, [entries, category, query]);

  const [selectedKey, setSelectedKey] = useState<string>(entries[0]?.key ?? 'bldg_downtown_tower_01');
  const selectedEntry = useMemo(
    () => filtered.find((e) => e.key === selectedKey) ?? entries.find((e) => e.key === selectedKey) ?? filtered[0] ?? entries[0],
    [filtered, entries, selectedKey]
  );

  const gangSample = state.gangs[0];
  const renderOpts: RenderOpts = useMemo(
    () => ({
      timeOfDay,
      blackout,
      cityBiome,
      lod,
      lightingAo,
      turfMode,
      variant,
      gangPrimary: gangSample?.palette?.primary ?? gangSample?.color ?? '#b23a3a',
      gangSecondary: gangSample?.palette?.secondary ?? '#e8c458',
      showGroundUnderlay,
    }),
    [timeOfDay, blackout, cityBiome, lod, lightingAo, turfMode, variant, gangSample, showGroundUnderlay]
  );

  const renderedSprites = useMemo(() => {
    const cache = new Map<string, HTMLCanvasElement>();
    for (const e of filtered) {
      cache.set(e.key, renderSpriteComposite(e, renderOpts));
    }
    if (selectedEntry && !cache.has(selectedEntry.key)) {
      cache.set(selectedEntry.key, renderSpriteComposite(selectedEntry, renderOpts));
    }
    return cache;
  }, [filtered, selectedEntry, renderOpts]);

  const selectedSprite = selectedEntry ? renderedSprites.get(selectedEntry.key) : undefined;

  const handleDownloadPng = () => {
    if (!selectedEntry || !selectedSprite) return;
    const link = document.createElement('a');
    link.download = `${selectedEntry.key}_${lod}_${timeOfDay}_v${variant}.png`;
    link.href = selectedSprite.toDataURL('image/png');
    link.click();
    onStatus(`Exported ${selectedEntry.key} (${selectedSprite.width}×${selectedSprite.height}) PNG.`);
  };

  const tabBtn = (active: boolean) =>
    `h-7 whitespace-nowrap shrink-0 border px-2.5 text-[10px] font-semibold transition-colors ${
      active
        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
        : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
    }`;

  return (
    <div className="space-y-3">
      {/* FILTER & LIGHTING CONTROLS */}
      <div className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: `All (${entries.length})` },
                { id: 'building', label: 'Buildings' },
                { id: 'poi', label: 'POIs & Docks' },
                { id: 'biome', label: 'Biome & Utility' },
                { id: 'prop', label: 'Props' },
                { id: 'road_terrain', label: 'Roads & Terrain' },
              ] as const
            ).map((t) => (
              <button key={t.id} type="button" onClick={() => setCategory(t.id)} className={tabBtn(category === t.id)}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[180px] flex-1 sm:max-w-[240px]">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6c6a76]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter key, zone, tag..."
              className="h-7 w-full border border-[#262632] bg-[#111115] pl-7 pr-2 text-[11px] text-[#ecebe4] placeholder-[#6c6a76] focus:border-[#d6a754] focus:outline-none"
            />
          </div>
        </div>

        {/* ENVIRONMENT STRIP */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[#1e1e26] pt-2 text-[10px]">
          <div className="flex items-center gap-1">
            <span className="text-[#9896a3]">Time</span>
            {(
              [
                { id: 'day', label: 'Day', Icon: Sun },
                { id: 'dusk', label: 'Dusk', Icon: Sunset },
                { id: 'night', label: 'Night', Icon: Moon },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTimeOfDay(id)}
                className={`flex h-7 items-center gap-1 whitespace-nowrap shrink-0 border px-2 font-medium ${
                  timeOfDay === id
                    ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                    : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                }`}
              >
                <Icon className="h-3 w-3" /> {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setBlackout((b) => !b)}
              className={`flex h-7 items-center gap-1 whitespace-nowrap shrink-0 border px-2 font-medium ${
                blackout
                  ? 'border-[#d96363] bg-[#2a1414] text-[#f0a3a3]'
                  : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              <ZapOff className="h-3 w-3" /> Blackout
            </button>
          </div>

          <label className="flex items-center gap-1 text-[#9896a3]">
            <span>Biome</span>
            <select
              value={cityBiome}
              onChange={(e) => setCityBiome(e.target.value as CityBiome)}
              className="h-7 border border-[#262632] bg-[#111115] px-1.5 text-[10px] text-[#ecebe4]"
            >
              <option value="temperate">Temperate</option>
              <option value="forest">Forest</option>
              <option value="desert">Desert</option>
              <option value="coastal">Coastal</option>
              <option value="mixed">Mixed</option>
            </select>
          </label>

          <div className="flex items-center gap-1">
            <span className="text-[#9896a3]">LOD</span>
            {(['near', 'far'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setLod(tier)}
                className={tabBtn(lod === tier)}
              >
                {tier === 'near' ? '64px' : '32px'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[#9896a3]">Turf</span>
            {(
              [
                { id: 'none', label: 'None' },
                { id: 'player', label: 'Player' },
                { id: 'gang', label: 'Gang' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTurfMode(t.id)}
                className={tabBtn(turfMode === t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[#9896a3]">Var</span>
            <button
              type="button"
              onClick={() => setVariant((v) => (v + 15) & 15)}
              title="Previous variant (0–15)"
              className="h-7 w-6 shrink-0 border border-[#262632] bg-[#111115] text-[10px] font-semibold text-[#9896a3] hover:text-[#ecebe4]"
            >
              ‹
            </button>
            {[0, 1, 2, 3].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVariant(v)}
                className={`h-7 w-6 shrink-0 border text-[10px] tabular-nums font-semibold ${
                  variant === v
                    ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                    : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                }`}
              >
                {v}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setVariant((v) => (v + 1) & 15)}
              title="Next variant (0–15)"
              className="h-7 w-6 shrink-0 border border-[#262632] bg-[#111115] text-[10px] font-semibold text-[#9896a3] hover:text-[#ecebe4]"
            >
              ›
            </button>
            <span className="min-w-[34px] text-center text-[10px] tabular-nums text-[#d6a754]">
              v{variant}/15
            </span>
          </div>

          <button
            type="button"
            onClick={() => setLightingAo((a) => !a)}
            className={tabBtn(lightingAo)}
          >
            AO {lightingAo ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => setShowGroundUnderlay((u) => !u)}
            className={tabBtn(showGroundUnderlay)}
          >
            Pad {showGroundUnderlay ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* MAIN SPLIT: GALLERY GRID + INSPECTOR */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT GALLERY */}
        <div className="lg:col-span-8">
          {filtered.length === 0 ? (
            <div className="border border-[#262632] bg-[#0a0a0c] p-6 text-center text-[11px] text-[#9896a3]">
              No matching assets for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid max-h-[52dvh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
              {filtered.map((entry) => {
                const sprite = renderedSprites.get(entry.key);
                const isSel = selectedEntry?.key === entry.key;
                const cityCount = cityCounts.get(entry.key) ?? 0;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => setSelectedKey(entry.key)}
                    className={`flex flex-col items-center border p-2 text-left transition-colors ${
                      isSel
                        ? 'border-[#d6a754] bg-[#1b1710]'
                        : 'border-[#262632] bg-[#0a0a0c] hover:border-[#4b4a58] hover:bg-[#111115]'
                    }`}
                  >
                    <div className="flex h-[92px] w-full items-center justify-center overflow-hidden bg-[#070709]">
                      {sprite && (
                        <ScaledSpriteCanvas
                          sprite={sprite}
                          displayWidth={128}
                          displayHeight={88}
                          backdrop="dark"
                        />
                      )}
                    </div>
                    <div className="mt-1.5 w-full truncate text-[11px] font-semibold text-[#ecebe4]">
                      {entry.label}
                    </div>
                    <div className="mt-0.5 flex w-full items-center justify-between text-[9px] tabular-nums text-[#9896a3]">
                      <span className="truncate">{entry.def?.procedural.shape ?? entry.groundKind}</span>
                      <span className="shrink-0">{cityCount > 0 ? `${cityCount}×` : '—'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT INSPECTOR */}
        <div className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3 lg:col-span-4">
          {selectedEntry && selectedSprite ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#d6a754]">
                    <Layers className="h-3 w-3 shrink-0" />
                    <span>{selectedEntry.category}</span>
                  </div>
                  <h4 className="mt-0.5 truncate text-sm font-semibold text-[#ecebe4]">
                    {selectedEntry.label}
                  </h4>
                  <div className="truncate font-mono text-[10px] text-[#9896a3]">{selectedEntry.key}</div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap border border-[#d6a754] bg-[#211a10] px-2.5 text-[10px] font-semibold text-[#ecebe4] hover:bg-[#2c2214]"
                >
                  <Download className="h-3 w-3" /> PNG
                </button>
              </div>

              <div className="flex items-center justify-center border border-[#262632] bg-[#070709] p-2">
                <ScaledSpriteCanvas
                  sprite={selectedSprite}
                  displayWidth={selectedSprite.width * zoomScale}
                  displayHeight={selectedSprite.height * zoomScale}
                  backdrop={backdrop}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[10px]">
                <div className="flex items-center gap-1">
                  <span className="text-[#9896a3]">Backdrop</span>
                  {(['dark', 'checker'] as const).map((b) => (
                    <button key={b} type="button" onClick={() => setBackdrop(b)} className={tabBtn(backdrop === b)}>
                      {b === 'dark' ? 'Dark' : 'Checker'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[#9896a3]">Zoom</span>
                  {([3, 4, 5] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setZoomScale(z)}
                      className={`h-7 w-7 shrink-0 border text-[10px] tabular-nums font-semibold ${
                        zoomScale === z
                          ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                          : 'border-[#262632] bg-[#111115] text-[#9896a3]'
                      }`}
                    >
                      {z}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 border-t border-[#1e1e26] pt-2 text-[10px] tabular-nums">
                <div className="border border-[#1e1e26] bg-[#111115] px-2 py-1">
                  <div className="text-[9px] text-[#9896a3]">Sprite Size</div>
                  <div className="font-semibold text-[#ecebe4]">
                    {selectedSprite.width} × {selectedSprite.height} px
                  </div>
                </div>
                <div className="border border-[#1e1e26] bg-[#111115] px-2 py-1">
                  <div className="text-[9px] text-[#9896a3]">Active In City</div>
                  <div className="font-semibold text-[#ecebe4]">
                    {cityCounts.get(selectedEntry.key) ?? 0} tiles
                  </div>
                </div>
                <div className="border border-[#1e1e26] bg-[#111115] px-2 py-1">
                  <div className="text-[9px] text-[#9896a3]">Shape / Kind</div>
                  <div className="font-semibold text-[#ecebe4]">
                    {selectedEntry.def?.procedural.shape ?? selectedEntry.groundKind}
                  </div>
                </div>
                <div className="border border-[#1e1e26] bg-[#111115] px-2 py-1">
                  <div className="text-[9px] text-[#9896a3]">Zone / POI Hint</div>
                  <div className="truncate font-semibold text-[#ecebe4]">
                    {selectedEntry.def?.zoneHint ?? selectedEntry.def?.poiHint ?? selectedEntry.groundKind ?? '—'}
                  </div>
                </div>
              </div>

              {selectedEntry.def && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-[#1e1e26] pt-2 text-[9px] text-[#9896a3]">
                  <span>Palette:</span>
                  {[
                    selectedEntry.def.procedural.topColor,
                    selectedEntry.def.procedural.leftColor,
                    selectedEntry.def.procedural.rightColor,
                    selectedEntry.def.procedural.accentColor,
                  ]
                    .filter((c): c is string => Boolean(c))
                    .map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        className="inline-flex items-center gap-1 border border-[#262632] bg-[#111115] px-1.5 py-0.5 font-mono text-[#d8d4c8]"
                      >
                        <span className="h-2.5 w-2.5 border border-black/40" style={{ backgroundColor: hex }} />
                        {hex}
                      </span>
                    ))}
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center text-[11px] text-[#9896a3]">Select an asset to inspect.</div>
          )}
        </div>
      </div>
    </div>
  );
};
