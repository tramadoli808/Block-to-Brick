import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import {
  ALLOWED_GRADE_BLEND_OPS,
  MAX_CUSTOM_GRADE_PRESETS,
  PIXEL_COLOR_GRADE_LIST,
  PIXEL_COLOR_GRADE_PRESETS,
  customSpecToGradeSpec,
  drawColorGradePreviewScene,
  isBuiltInGradePreset,
  parseColorGradeImport,
  pickDefaultCityColorGrade,
  presetToCustomSpec,
  resolveEffectiveColorGradeConfig,
  sanitizeCustomGradeSpec,
  serializeColorGradeExport,
} from '../game/pixelCityFx';
import type {
  CityBiome,
  ColorGradeBlendOp,
  CustomColorGradeSpec,
  GameSettings,
  SavedColorGradePreset,
} from '../game/types';

interface ColorGradeEditorProps {
  settings: GameSettings;
  citySeed: number;
  cityName: string;
  cityBiome?: CityBiome;
  pixelCityOn: boolean;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
}

const BLEND_LABELS: Record<ColorGradeBlendOp, string> = {
  'soft-light': 'Soft Light',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  color: 'Color',
  'source-over': 'Normal',
};

const chipCls = (active: boolean) =>
  `h-8 whitespace-nowrap shrink-0 border px-2.5 text-[10px] font-medium transition-colors ${
    active
      ? 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
  }`;

export const ColorGradeEditor: React.FC<ColorGradeEditorProps> = ({
  settings,
  citySeed,
  cityName,
  cityBiome,
  pixelCityOn,
  onUpdateSettings,
}) => {
  const cityKey = String(citySeed);
  const hasCityOverride = Boolean(settings.pixelColorGradeCityOverrides?.[cityKey]);
  const [scope, setScope] = useState<'global' | 'city'>(hasCityOverride ? 'city' : 'global');
  const [previewTod, setPreviewTod] = useState<'day' | 'dusk' | 'night'>('dusk');
  const [splitCompare, setSplitCompare] = useState(true);
  const [presetName, setPresetName] = useState('');
  const [showJsonIo, setShowJsonIo] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const savedPresets = useMemo(
    () => (Array.isArray(settings.pixelColorGradePresets) ? settings.pixelColorGradePresets : []),
    [settings.pixelColorGradePresets]
  );

  const cityDefaultId = useMemo(
    () => pickDefaultCityColorGrade(citySeed, cityBiome),
    [citySeed, cityBiome]
  );

  // Resolve the currently edited scope cleanly
  const scopeConfig = useMemo(() => {
    if (scope === 'city') {
      const ov = settings.pixelColorGradeCityOverrides?.[cityKey];
      if (ov) {
        return resolveEffectiveColorGradeConfig(settings, citySeed, cityBiome);
      }
      // Show inherited global config when no override is pinned yet
      return resolveEffectiveColorGradeConfig(
        { ...settings, pixelColorGradeCityOverrides: undefined },
        citySeed,
        cityBiome
      );
    }
    return resolveEffectiveColorGradeConfig(
      { ...settings, pixelColorGradeCityOverrides: undefined },
      citySeed,
      cityBiome
    );
  }, [scope, settings, cityKey, citySeed, cityBiome]);

  const workingSpec: CustomColorGradeSpec = useMemo(() => {
    if (scopeConfig.spec.id === 'custom') {
      return sanitizeCustomGradeSpec(scopeConfig.spec);
    }
    return presetToCustomSpec(scopeConfig.spec.id);
  }, [scopeConfig.spec]);

  const workingStrength = scopeConfig.strengthPct;

  // Render live miniature pixel-city preview using the exact same grading pass as IsoCityCanvas
  useEffect(() => {
    const cvs = previewRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const previewSpec = scopeConfig.isOff
      ? PIXEL_COLOR_GRADE_PRESETS.off
      : customSpecToGradeSpec(workingSpec, scopeConfig.spec.label);
    drawColorGradePreviewScene(
      ctx,
      cvs.width,
      cvs.height,
      previewTod,
      previewSpec,
      scopeConfig.isOff ? 0 : workingStrength,
      splitCompare
    );
  }, [previewTod, workingSpec, workingStrength, splitCompare, scopeConfig.isOff, scopeConfig.spec.label]);

  const flash = (tone: 'ok' | 'err', text: string) => {
    setFeedback({ tone, text });
  };

  const applyToScope = (nextPreset: string, nextSpec?: CustomColorGradeSpec, nextStrength?: number) => {
    if (scope === 'city') {
      const prevOverrides = settings.pixelColorGradeCityOverrides ?? {};
      const prevOv = prevOverrides[cityKey];
      onUpdateSettings({
        pixelColorGradeCityOverrides: {
          ...prevOverrides,
          [cityKey]: {
            preset: nextPreset,
            strength: nextStrength ?? prevOv?.strength ?? workingStrength,
            customSpec: nextSpec ?? (nextPreset === 'custom' ? workingSpec : prevOv?.customSpec),
          },
        },
      });
    } else {
      const patch: Partial<GameSettings> = {
        pixelColorGradePreset: nextPreset,
      };
      if (nextSpec) patch.pixelColorGradeCustomSpec = nextSpec;
      if (nextStrength !== undefined) patch.pixelColorGradeStrength = nextStrength;
      onUpdateSettings(patch);
    }
  };

  const updateLayer = (patch: Partial<CustomColorGradeSpec>) => {
    const nextSpec = sanitizeCustomGradeSpec({ ...workingSpec, ...patch }, workingSpec);
    applyToScope('custom', nextSpec, workingStrength === 0 ? 50 : workingStrength);
  };

  const resetCityOverride = () => {
    const prevOverrides = { ...(settings.pixelColorGradeCityOverrides ?? {}) };
    delete prevOverrides[cityKey];
    onUpdateSettings({
      pixelColorGradeCityOverrides: Object.keys(prevOverrides).length > 0 ? prevOverrides : undefined,
    });
    setScope('global');
    flash('ok', `Cleared override for ${cityName}.`);
  };

  const handleSavePreset = () => {
    const trimmed = presetName.trim().slice(0, 32);
    if (!trimmed) {
      flash('err', 'Enter a preset name first.');
      return;
    }
    const existing = savedPresets.find((p) => p.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      const nextList = savedPresets.map((p) =>
        p.id === existing.id ? { ...p, name: trimmed, spec: { ...workingSpec } } : p
      );
      onUpdateSettings({ pixelColorGradePresets: nextList });
      applyToScope(existing.id, undefined, workingStrength);
      flash('ok', `Updated preset "${trimmed}".`);
      return;
    }
    if (savedPresets.length >= MAX_CUSTOM_GRADE_PRESETS) {
      flash('err', `Limit reached (${MAX_CUSTOM_GRADE_PRESETS} presets). Delete one first.`);
      return;
    }
    const id = `cg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const nextPreset: SavedColorGradePreset = { id, name: trimmed, spec: { ...workingSpec } };
    onUpdateSettings({ pixelColorGradePresets: [...savedPresets, nextPreset] });
    applyToScope(id, undefined, workingStrength);
    setPresetName('');
    flash('ok', `Saved "${trimmed}".`);
  };

  const handleDeletePreset = (preset: SavedColorGradePreset) => {
    const nextList = savedPresets.filter((p) => p.id !== preset.id);
    const patch: Partial<GameSettings> = { pixelColorGradePresets: nextList };
    if (settings.pixelColorGradePreset === preset.id) {
      patch.pixelColorGradePreset = 'custom';
      patch.pixelColorGradeCustomSpec = { ...preset.spec };
    }
    if (settings.pixelColorGradeCityOverrides) {
      const nextOv = { ...settings.pixelColorGradeCityOverrides };
      for (const key of Object.keys(nextOv)) {
        if (nextOv[key]?.preset === preset.id) {
          nextOv[key] = { ...nextOv[key], preset: 'custom', customSpec: { ...preset.spec } };
        }
      }
      patch.pixelColorGradeCityOverrides = nextOv;
    }
    onUpdateSettings(patch);
    flash('ok', `Deleted "${preset.name}".`);
  };

  const handleCopyJson = async (bundle: boolean) => {
    const json = serializeColorGradeExport({
      name: scopeConfig.spec.label || 'Custom Grade',
      spec: workingSpec,
      presets: bundle ? savedPresets : undefined,
    });
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
      flash('ok', bundle ? 'Copied preset bundle JSON.' : 'Copied active grade JSON.');
    } catch {
      setJsonInput(json);
      setShowJsonIo(true);
      flash('ok', 'JSON placed in box below — copy manually.');
    }
  };

  const handleDownloadJson = (bundle: boolean) => {
    const json = serializeColorGradeExport({
      name: scopeConfig.spec.label || 'Custom Grade',
      spec: workingSpec,
      presets: bundle ? savedPresets : undefined,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = bundle ? 'block-to-brick-grade-presets.json' : 'block-to-brick-color-grade.json';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 150);
    flash('ok', 'Downloaded JSON file.');
  };

  const handleImportJson = (raw: string) => {
    const res = parseColorGradeImport(raw);
    if (!res.ok) {
      flash('err', res.error);
      return;
    }
    if (res.kind === 'bundle') {
      const merged = [...savedPresets];
      for (const imp of res.presets) {
        const idx = merged.findIndex((p) => p.name.toLowerCase() === imp.name.toLowerCase());
        if (idx >= 0) merged[idx] = { ...merged[idx], spec: imp.spec };
        else if (merged.length < MAX_CUSTOM_GRADE_PRESETS) merged.push(imp);
      }
      onUpdateSettings({ pixelColorGradePresets: merged });
      flash('ok', `Imported ${res.presets.length} preset${res.presets.length === 1 ? '' : 's'}.`);
      setJsonInput('');
      return;
    }
    applyToScope('custom', res.spec, workingStrength === 0 ? 50 : workingStrength);
    setPresetName(res.name);
    flash('ok', `Loaded "${res.name}" into editor.`);
    setJsonInput('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') handleImportJson(reader.result);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const layers: Array<{
    key: 'tint' | 'shadow' | 'highlight';
    label: string;
    hex: string;
    alpha: number;
    op: ColorGradeBlendOp;
  }> = [
    {
      key: 'tint',
      label: 'Tint Wash',
      hex: workingSpec.tintHex,
      alpha: workingSpec.tintAlpha,
      op: workingSpec.tintOp,
    },
    {
      key: 'shadow',
      label: 'Shadow Depth',
      hex: workingSpec.shadowHex,
      alpha: workingSpec.shadowAlpha,
      op: workingSpec.shadowOp,
    },
    {
      key: 'highlight',
      label: 'Highlight Sheen',
      hex: workingSpec.highlightHex,
      alpha: workingSpec.highlightAlpha,
      op: workingSpec.highlightOp,
    },
  ];

  return (
    <div className="space-y-3 border border-[#262632] bg-[#0e0e13] p-3">
      {/* Scope Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={() => setScope('global')}
            className={chipCls(scope === 'global')}
          >
            Global Default
          </button>
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={() => setScope('city')}
            className={chipCls(scope === 'city')}
          >
            This City Only
          </button>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-[#9896a3] tabular-nums">
          <span>
            {cityName} · Seed {citySeed}
          </span>
          {hasCityOverride && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                disabled={!pixelCityOn}
                onClick={resetCityOverride}
                className="inline-flex items-center gap-1 text-[#d6a754] hover:text-[#ecebe4] whitespace-nowrap"
              >
                <RotateCcw className="h-2.5 w-2.5" /> Reset City
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Miniature Preview Strip */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(['day', 'dusk', 'night'] as const).map((tod) => (
              <button
                key={tod}
                type="button"
                disabled={!pixelCityOn}
                onClick={() => setPreviewTod(tod)}
                className={`h-7 capitalize whitespace-nowrap border px-2 text-[10px] ${
                  previewTod === tod
                    ? 'border-[#6fa2d4] bg-[#131e28] text-[#ecebe4]'
                    : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
                }`}
              >
                {tod}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={() => setSplitCompare((v) => !v)}
            className={`h-7 whitespace-nowrap border px-2 text-[10px] ${
              splitCompare
                ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
            }`}
          >
            {splitCompare ? 'Split: Before / After' : 'Full Preview'}
          </button>
        </div>
        <div className="relative border border-[#262632] bg-[#0a0a0c]">
          <canvas
            ref={previewRef}
            width={420}
            height={112}
            className="block h-28 w-full"
            style={{ imageRendering: 'pixelated' }}
          />
          {splitCompare && (
            <div className="pointer-events-none flex items-center justify-between px-2 py-0.5 text-[9px] font-mono text-[#9896a3]">
              <span>Ungraded</span>
              <span>Graded ({scopeConfig.isOff ? 'Off' : `${workingStrength}%`})</span>
            </div>
          )}
        </div>
      </div>

      {/* Quick Seed From Built-in Preset */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#262632] pb-2">
        <span className="mr-1 text-[10px] text-[#9896a3]">Base:</span>
        {PIXEL_COLOR_GRADE_LIST.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={!pixelCityOn}
            onClick={() =>
              applyToScope(
                preset.id,
                preset.id === 'off' || preset.id === 'custom'
                  ? undefined
                  : presetToCustomSpec(preset.id),
                preset.id === 'off' ? 0 : workingStrength === 0 ? 35 : workingStrength
              )
            }
            className={`h-7 whitespace-nowrap border px-2 text-[10px] ${
              scopeConfig.presetId === preset.id ||
              (scopeConfig.presetId === 'auto' && preset.id === cityDefaultId)
                ? 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Layer Sliders */}
      <div className="divide-y divide-[#20202b]">
        {layers.map((layer) => (
          <div key={layer.key} className="py-2 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-24 shrink-0 text-[11px] font-medium text-[#d8d4c8]">
                {layer.label}
              </span>
              <input
                type="color"
                aria-label={`${layer.label} color`}
                disabled={!pixelCityOn}
                value={layer.hex}
                onChange={(e) =>
                  updateLayer({ [`${layer.key}Hex`]: e.target.value } as Partial<CustomColorGradeSpec>)
                }
                className="h-7 w-9 shrink-0 cursor-pointer border border-[#262632] bg-[#0a0a0c] p-0.5"
              />
              <input
                type="text"
                aria-label={`${layer.label} hex`}
                disabled={!pixelCityOn}
                value={layer.hex}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^#[0-9a-fA-F]{6}$/.test(val)) {
                    updateLayer({ [`${layer.key}Hex`]: val } as Partial<CustomColorGradeSpec>);
                  }
                }}
                className="h-7 w-20 shrink-0 border border-[#262632] bg-[#0a0a0c] px-1.5 font-mono text-[10px] text-[#ecebe4]"
              />
              <select
                aria-label={`${layer.label} blend mode`}
                disabled={!pixelCityOn}
                value={layer.op}
                onChange={(e) =>
                  updateLayer({ [`${layer.key}Op`]: e.target.value as ColorGradeBlendOp } as Partial<CustomColorGradeSpec>)
                }
                className="h-7 border border-[#262632] bg-[#0a0a0c] px-1.5 text-[10px] text-[#ecebe4]"
              >
                {ALLOWED_GRADE_BLEND_OPS.map((op) => (
                  <option key={op} value={op}>
                    {BLEND_LABELS[op]}
                  </option>
                ))}
              </select>
              <div className="flex min-w-[120px] flex-1 items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={!pixelCityOn}
                  value={Math.round(layer.alpha * 100)}
                  onChange={(e) =>
                    updateLayer({
                      [`${layer.key}Alpha`]: Number(e.target.value) / 100,
                    } as Partial<CustomColorGradeSpec>)
                  }
                  className="h-1.5 w-full cursor-pointer bg-[#202028] accent-[#4fb477]"
                />
                <span className="w-8 shrink-0 text-right font-mono text-[10px] tabular-nums text-[#c9c8d1]">
                  {Math.round(layer.alpha * 100)}%
                </span>
              </div>
            </div>
          </div>
        ))}

        {/* Edge Vignette & Master Strength */}
        <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-2">
          <div className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-[11px] text-[#d8d4c8]">Vignette</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!pixelCityOn}
              value={Math.round(workingSpec.vignetteAlpha * 100)}
              onChange={(e) => updateLayer({ vignetteAlpha: Number(e.target.value) / 100 })}
              className="h-1.5 w-full cursor-pointer bg-[#202028] accent-[#d6a754]"
            />
            <span className="w-8 shrink-0 text-right font-mono text-[10px] tabular-nums text-[#c9c8d1]">
              {Math.round(workingSpec.vignetteAlpha * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-[11px] text-[#d8d4c8]">Strength</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!pixelCityOn || scopeConfig.isOff}
              value={workingStrength}
              onChange={(e) =>
                applyToScope(
                  scopeConfig.presetId,
                  scopeConfig.isCustom ? workingSpec : undefined,
                  Number(e.target.value)
                )
              }
              className="h-1.5 w-full cursor-pointer bg-[#202028] accent-[#4fb477]"
            />
            <span className="w-8 shrink-0 text-right font-mono text-[10px] tabular-nums text-[#c9c8d1]">
              {scopeConfig.isOff ? '0%' : `${workingStrength}%`}
            </span>
          </div>
        </div>
      </div>

      {/* Custom Preset Library */}
      <div className="space-y-2 border-t border-[#262632] pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            maxLength={32}
            placeholder="Custom preset name..."
            className="h-8 min-w-[160px] flex-1 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4] placeholder-[#595763]"
          />
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={handleSavePreset}
            className="inline-flex h-8 whitespace-nowrap items-center gap-1 border border-[#4fb477] bg-[#132118] px-3 text-[10px] font-semibold text-[#ecebe4] hover:bg-[#1a2e22]"
          >
            <Save className="h-3 w-3" /> Save Preset
          </button>
          <span className="text-[10px] tabular-nums text-[#7c7b88]">
            {savedPresets.length}/{MAX_CUSTOM_GRADE_PRESETS}
          </span>
        </div>

        {savedPresets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {savedPresets.map((pr) => {
              const active = scopeConfig.presetId === pr.id;
              return (
                <div
                  key={pr.id}
                  className={`inline-flex h-7 items-center border ${
                    active ? 'border-[#4fb477] bg-[#132118]' : 'border-[#262632] bg-[#0a0a0c]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!pixelCityOn}
                    onClick={() => {
                      applyToScope(pr.id, undefined, workingStrength === 0 ? 50 : workingStrength);
                      setPresetName(pr.name);
                    }}
                    className="h-full whitespace-nowrap px-2 text-[10px] text-[#ecebe4]"
                  >
                    {pr.name}
                  </button>
                  <button
                    type="button"
                    disabled={!pixelCityOn}
                    onClick={() => handleDeletePreset(pr)}
                    aria-label={`Delete preset ${pr.name}`}
                    className="flex h-full w-6 items-center justify-center border-l border-[#262632] text-[#9896a3] hover:text-[#f0a3a3]"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* JSON Export / Import Bar */}
      <div className="space-y-2 border-t border-[#262632] pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={() => handleCopyJson(false)}
            className="inline-flex h-7 whitespace-nowrap items-center gap-1 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
          >
            {copied ? <Check className="h-3 w-3 text-[#4fb477]" /> : <Copy className="h-3 w-3" />}
            Copy Grade JSON
          </button>
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={() => handleDownloadJson(false)}
            className="inline-flex h-7 whitespace-nowrap items-center gap-1 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
          >
            <Download className="h-3 w-3" /> Export Grade
          </button>
          {savedPresets.length > 0 && (
            <button
              type="button"
              disabled={!pixelCityOn}
              onClick={() => handleDownloadJson(true)}
              className="inline-flex h-7 whitespace-nowrap items-center gap-1 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
            >
              <Download className="h-3 w-3" /> Export Bundle
            </button>
          )}
          <button
            type="button"
            disabled={!pixelCityOn}
            onClick={() => setShowJsonIo((v) => !v)}
            className="inline-flex h-7 whitespace-nowrap items-center gap-1 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#d8d4c8] hover:border-[#4fb477]"
          >
            <Upload className="h-3 w-3" /> Import JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {showJsonIo && (
          <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2">
            <textarea
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              rows={4}
              placeholder="Paste a single color grade JSON or preset bundle JSON..."
              className="w-full border border-[#262632] bg-[#111115] p-2 font-mono text-[10px] text-[#ecebe4] placeholder-[#595763]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleImportJson(jsonInput)}
                className="h-7 whitespace-nowrap border border-[#4fb477] bg-[#132118] px-3 text-[10px] font-semibold text-[#ecebe4]"
              >
                Apply JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="h-7 whitespace-nowrap border border-[#262632] bg-[#18181f] px-2.5 text-[10px] text-[#d8d4c8]"
              >
                Load .json File
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowJsonIo(false);
                  setJsonInput('');
                }}
                className="h-7 whitespace-nowrap border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#9896a3]"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <p
            className={`text-[10px] ${
              feedback.tone === 'ok' ? 'text-[#4fb477]' : 'text-[#d96363]'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* Note about built-in reset when viewing Global */}
      {scope === 'global' && !isBuiltInGradePreset(settings.pixelColorGradePreset) && settings.pixelColorGradePreset !== 'auto' && (
        <p className="text-[10px] text-[#9896a3]">
          Active global look: {scopeConfig.spec.label} · {workingStrength}%
        </p>
      )}
    </div>
  );
};
