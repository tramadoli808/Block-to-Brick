import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Dices,
  Download,
  FileJson,
  MapPin,
  MessageSquareText,
  Package,
  RotateCcw,
  Save,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { exportAssetManifest, logAssetManifestToConsole } from '../game/assetRegistry';
import {
  PIXEL_COLOR_GRADE_LIST,
  PIXEL_COLOR_GRADE_PRESETS,
  isBuiltInGradePreset,
  pickDefaultCityColorGrade,
  resolveEffectiveColorGradeConfig,
} from '../game/pixelCityFx';
import {
  type CustomCityPools,
  type CustomDialoguePools,
  type CustomGangPools,
  type CustomNamePools,
  type CustomPacksBundle,
  autoMatchTemplateColors,
  buildPaletteFromColors,
  defaultGangTemplates,
  detectColorFamily,
  exportCustomPacksJson,
  gangsToTemplates,
  generateProceduralGangs,
  generateRealisticCityName,
  hydrateTemplatesToGangs,
  importCustomPacksJson,
  loadCustomPacks,
  resetCustomPacks,
  sanitizeLineList,
  sanitizeWordList,
  saveCustomPacks,
  summarizeCustomPacks,
} from '../game/customPacks';
import { buildContextualQuote, generateWorldRumor } from '../game/dialogue';
import { assignStreetNickname, generateHeritage, nameFromHeritage } from '../game/heritage';
import { ALL_PLUGINS } from '../game/plugins';
import { createRng } from '../game/utils';
import { DEFAULT_RADIO_SETTINGS, type RadioSnapshot, radioEngine } from '../game/radioEngine';
import { CRISIS_META, hydrateImportedGameState } from '../game/engine';
import type { CityCrisisKind, CrisisFrequencySetting, GameSettings, GameState, Gang, RadioSettings } from '../game/types';
import {
  type BuiltInHairOverride,
  type CustomFacialHairDef,
  type CustomHairStyleDef,
  deleteCustomFacialHair,
  deleteCustomHairStyle,
  loadBuiltInHairOverrides,
  loadCustomFacialHairs,
  loadCustomHairStyles,
  resetAllBuiltInHairOverrides,
  resetBuiltInHairOverride,
} from '../game/customHairs';
import {
  type CustomOutfitDef,
  deleteCustomOutfit,
  loadCustomOutfits,
} from '../game/customOutfits';
import {
  downloadJsonFile,
  exportStylePackJson,
  formatImportSummary,
  importAnyStyleJson,
  slugifyFilename,
} from '../game/stylePacks';
import { ColorGradeEditor } from './ColorGradeEditor';
const DevToolsPanel = lazy(() =>
  import('./DevToolsPanel').then((m) => ({ default: m.DevToolsPanel }))
);
import { GangCustomizerPanel } from './GangCustomizerPanel';
import { PixelPortrait } from './PixelPortrait';
import { PWAInstallButton } from './PWAControls';
import { RadioSettingsPanel } from './RadioSettingsPanel';

export type SettingsModalTab = 'general' | 'radio' | 'custom' | 'saves' | 'dev';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsModalTab;
  state: GameState;
  selectedTileId?: string | null;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onTogglePlugin: (pluginId: string) => void;
  onManualSave: () => boolean | void;
  onImportState: (imported: GameState) => void;
  onWipeNewCity: () => void;
  onApplyCityPools?: (rollCityName: boolean) => void;
  onSyncCustomGangs?: (gangs: Gang[]) => void;
  onCustomPacksChanged?: (bundle: CustomPacksBundle) => void;
  onTriggerCrisis?: (kind: CityCrisisKind | null) => void;
  onDevUpdateState?: (next: GameState) => void;
  onDevFocusTile?: (col: number, row: number) => void;
  onSendTrain?: () => void;
  onReplayTutorial?: () => void;
  onResetRegionTips?: () => void;
}

interface PoolFieldEditorProps {
  label: string;
  placeholder: string;
  items: string[];
  onCommit: (next: string[]) => void;
  multiline?: boolean;
  maxLen?: number;
  maxItems?: number;
}

const PoolFieldEditor: React.FC<PoolFieldEditorProps> = ({
  label,
  placeholder,
  items,
  onCommit,
  multiline = false,
  maxLen = 150,
  maxItems = 200,
}) => {
  const sep = multiline ? '\n' : ', ';
  const [text, setText] = useState(() => items.join(sep));

  useEffect(() => {
    setText(items.join(sep));
  }, [items, sep]);

  const commit = (raw: string) => {
    const cleaned = multiline ? sanitizeLineList(raw, maxItems, maxLen) : sanitizeWordList(raw);
    onCommit(cleaned);
    setText(cleaned.join(sep));
  };

  return (
    <div className="space-y-1 border border-[#262632] bg-[#0a0a0c] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#d8d4c8]">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] tabular-nums text-[#4fb477]">{items.length} custom</span>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setText('');
                onCommit([]);
              }}
              className="text-[10px] text-[#9896a3] hover:text-[#f0a3a3]"
            >
              Clear
            </button>
          )}
        </div>
      </div>
      <textarea
        rows={multiline ? 4 : 2}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        className="w-full resize-y border border-[#262632] bg-[#111115] px-2.5 py-1.5 text-[11px] text-[#ecebe4] placeholder-[#595763] focus:border-[#d8d4c8] focus:outline-none"
      />
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  state,
  selectedTileId,
  onClose,
  onUpdateSettings,
  onTogglePlugin,
  onManualSave,
  onImportState,
  onWipeNewCity,
  onApplyCityPools,
  onSyncCustomGangs,
  onCustomPacksChanged,
  onTriggerCrisis,
  onDevUpdateState,
  onDevFocusTile,
  onSendTrain,
  onReplayTutorial,
  onResetRegionTips,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const packFileRef = useRef<HTMLInputElement | null>(null);
  const styleFileRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsModalTab>(initialTab);
  const [customSubTab, setCustomSubTab] = useState<'names' | 'cities' | 'gangs' | 'dialogue' | 'styles'>('names');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [showManifestKeys, setShowManifestKeys] = useState(false);
  const [showColorGradeEditor, setShowColorGradeEditor] = useState(false);

  const [packs, setPacks] = useState<CustomPacksBundle>(() => loadCustomPacks());
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [copiedPack, setCopiedPack] = useState(false);
  const [testSample, setTestSample] = useState<string | null>(null);
  const [testDialogueSample, setTestDialogueSample] = useState<{ quote: string; rumor: string } | null>(null);
  const [testGangSample, setTestGangSample] = useState<Gang[] | null>(null);
  const [customHairs, setCustomHairs] = useState<CustomHairStyleDef[]>(() => loadCustomHairStyles());
  const [builtInOverrides, setBuiltInOverrides] = useState<Partial<Record<import('../game/types').HairStyle, BuiltInHairOverride>>>(() =>
    loadBuiltInHairOverrides()
  );
  const [customFacials, setCustomFacials] = useState<CustomFacialHairDef[]>(() => loadCustomFacialHairs());
  const [customOutfits, setCustomOutfits] = useState<CustomOutfitDef[]>(() => loadCustomOutfits());
  const [stylePackName, setStylePackName] = useState('My Style Pack');
  const [showStylePaste, setShowStylePaste] = useState(false);
  const [stylePasteText, setStylePasteText] = useState('');
  const [copiedStylePack, setCopiedStylePack] = useState(false);
  const [styleFeedback, setStyleFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [radioSnap, setRadioSnap] = useState<RadioSnapshot>(() => radioEngine.getSnapshot());
  const copiedPackTimerRef = useRef<number | null>(null);
  const copiedStyleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedPackTimerRef.current !== null) window.clearTimeout(copiedPackTimerRef.current);
      if (copiedStyleTimerRef.current !== null) window.clearTimeout(copiedStyleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmWipe) {
        setConfirmWipe(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmWipe, onClose]);

  useEffect(() => {
    if (!open || activeTab !== 'radio') return;
    setRadioSnap(radioEngine.getSnapshot());
    void radioEngine.ensureLibraryLoaded();
    return radioEngine.subscribe(setRadioSnap);
  }, [open, activeTab]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab === 'dev' && !onDevUpdateState ? 'general' : initialTab);
      setPacks(loadCustomPacks());
      setCustomHairs(loadCustomHairStyles());
      setCustomFacials(loadCustomFacialHairs());
      setCustomOutfits(loadCustomOutfits());
      setStyleFeedback(null);
    }
  }, [open, initialTab, onDevUpdateState]);

  useEffect(() => {
    if (activeTab === 'dev' && !onDevUpdateState) {
      setActiveTab('general');
    }
  }, [activeTab, onDevUpdateState]);

  const manifest = useMemo(() => exportAssetManifest(state.tiles, false), [state.tiles]);

  const customPanelGangs = useMemo<Gang[]>(() => {
    const rng = createRng(state.city.seed + 911);
    const tpls = packs.customGangs && packs.customGangs.length > 0 ? packs.customGangs : defaultGangTemplates();
    return hydrateTemplatesToGangs(tpls, rng, () => 'Shotcaller');
  }, [packs.customGangs, state.city.seed]);

  if (!open) return null;

  const s = state.settings;

  const updateAndPersistPacks = (next: CustomPacksBundle, message?: string) => {
    const saved = saveCustomPacks(next);
    setPacks(saved);
    onCustomPacksChanged?.(saved);
    if (message) setStatusMsg(message);
  };

  const updateNamePools = (patch: Partial<CustomNamePools>, msg?: string) => {
    updateAndPersistPacks(
      { ...packs, namePools: { ...packs.namePools, ...patch } },
      msg
    );
  };

  const updateCityPools = (patch: Partial<CustomCityPools>, msg?: string) => {
    updateAndPersistPacks(
      { ...packs, cityPools: { ...packs.cityPools, ...patch } },
      msg
    );
  };

  const updateGangPools = (patch: Partial<CustomGangPools>, msg?: string) => {
    updateAndPersistPacks(
      { ...packs, gangPools: { ...packs.gangPools, ...patch } },
      msg
    );
  };

  const emptyDialoguePools: CustomDialoguePools = {
    mode: 'merge',
    quotes: [],
    rumors: [],
    memories: [],
    slangBro: [],
    slangMoney: [],
    slangCops: [],
    slangBlock: [],
    slangFight: [],
    slangRespect: [],
  };

  const activeDialoguePools: CustomDialoguePools = {
    ...emptyDialoguePools,
    ...(packs.dialoguePools ?? {}),
  };

  const updateDialoguePools = (patch: Partial<CustomDialoguePools>, msg?: string) => {
    updateAndPersistPacks(
      { ...packs, dialoguePools: { ...activeDialoguePools, ...patch } },
      msg
    );
  };

  const handleExportManifest = () => {
    try {
      const fullManifest = exportAssetManifest(state.tiles, true);
      downloadJsonFile(`asset-manifest-seed-${state.city.seed}.json`, JSON.stringify(fullManifest, null, 2));
      setStatusMsg(`Exported asset manifest (${fullManifest.uniqueKeysUsed} active keys).`);
    } catch {
      setStatusMsg('Manifest export failed.');
    }
  };

  const handleLogManifest = () => {
    const logged = logAssetManifestToConsole(state.tiles);
    setStatusMsg(`Logged ${logged.uniqueKeysUsed} unique assetKeys to browser console.`);
  };

  const handleExport = () => {
    try {
      const citySlug = slugifyFilename(state.city.name, 'city');
      downloadJsonFile(`block-to-brick-${citySlug}-t${state.turn}.json`, JSON.stringify(state, null, 2));
      setStatusMsg('Backup JSON downloaded.');
    } catch {
      setStatusMsg('Export failed.');
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        const hydrated = hydrateImportedGameState(parsed);
        onImportState(hydrated);
        setStatusMsg('Save imported cleanly.');
      } catch {
        setStatusMsg('Invalid or corrupted save file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportCustomPack = () => {
    try {
      const json = exportCustomPacksJson(packs);
      const slug = slugifyFilename(packs.packName, 'custom-tings');
      downloadJsonFile(`b2b-pack-${slug}.json`, json);
      setStatusMsg(`Exported "${packs.packName}" pack JSON.`);
    } catch {
      setStatusMsg('Custom pack export failed.');
    }
  };

  const handleCopyCustomPack = async () => {
    try {
      const json = exportCustomPacksJson(packs);
      await navigator.clipboard.writeText(json);
      setCopiedPack(true);
      setStatusMsg('Custom pack JSON copied to clipboard.');
      if (copiedPackTimerRef.current !== null) window.clearTimeout(copiedPackTimerRef.current);
      copiedPackTimerRef.current = window.setTimeout(() => setCopiedPack(false), 1800);
    } catch {
      setShowPasteBox(true);
      setPasteText(exportCustomPacksJson(packs));
      setStatusMsg('Clipboard blocked — pack JSON placed in box below.');
    }
  };

  const handleImportPackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importCustomPacksJson(String(reader.result));
      if (res.ok) {
        setPacks(res.bundle);
        onCustomPacksChanged?.(res.bundle);
        setStatusMsg(`Imported ${res.summary}`);
      } else {
        setStatusMsg(res.error);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyPastedPack = () => {
    const res = importCustomPacksJson(pasteText);
    if (res.ok) {
      setPacks(res.bundle);
      onCustomPacksChanged?.(res.bundle);
      setShowPasteBox(false);
      setPasteText('');
      setStatusMsg(`Imported ${res.summary}`);
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleResetAllPacks = () => {
    const fresh = resetCustomPacks();
    setPacks(fresh);
    onCustomPacksChanged?.(fresh);
    setStatusMsg('All custom name, city, and gang packs reset to defaults.');
  };

  const handleTestRollSample = () => {
    const rng = createRng(Date.now());
    const h = generateHeritage(rng);
    const male = nameFromHeritage(h, rng, 'man').name;
    const female = nameFromHeritage(h, rng, 'woman').name;
    const nick = assignStreetNickname(male, [], rng, false);
    const geoOptions: Array<{ id: string; label: string }> = [
      { id: 'coastal_bay', label: 'Coastal Harbor' },
      { id: 'horizontal_river', label: 'River Divide' },
      { id: 'split_confluence', label: 'Twin Fork' },
      { id: 'central_lake', label: 'Basin Lake' },
    ];
    const geo = geoOptions[Math.floor(rng() * geoOptions.length)];
    const city = generateRealisticCityName(geo.id, rng, packs);
    setTestSample(`${male} ("${nick}") · ${female} · ${city} (${geo.label})`);
  };

  const btnCls = (active: boolean) =>
    `h-9 border px-2.5 text-[11px] transition-colors whitespace-nowrap ${
      active
        ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
        : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
    }`;

  return (
    <div className="safe-modal fixed inset-0 z-50 flex flex-col overflow-y-auto bg-black/75 backdrop-blur-sm">
      <div className={`mx-auto my-auto flex max-h-[88dvh] w-full flex-col border border-[#262632] bg-[#111115] ${activeTab === 'dev' ? 'max-w-5xl' : 'max-w-3xl'}`}>
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#262632] px-4 py-3">
          <div>
            <h2 className="font-pixel text-2xl leading-none text-[#ecebe4]">Settings &amp; Custom Tings</h2>
            <p className="mt-0.5 text-[11px] text-[#9896a3]">
              Gameplay rules, custom name/city pools, crew templates &amp; pack export/import.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Tabs */}
        <div className={`grid shrink-0 border-b border-[#262632] bg-[#0d0d11] ${onDevUpdateState ? 'grid-cols-5' : 'grid-cols-4'}`}>
          {(
            [
              { id: 'general', label: 'Gameplay & Look' },
              { id: 'radio', label: 'Radio' },
              { id: 'custom', label: 'Custom Tings' },
              { id: 'saves', label: 'Plugins & Saves' },
              ...(onDevUpdateState ? [{ id: 'dev' as const, label: 'Dev' }] : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`h-10 border-r border-[#262632] px-2 text-[11px] font-semibold last:border-r-0 ${
                activeTab === t.id
                  ? t.id === 'dev'
                    ? 'border-b-2 border-b-[#d6a754] bg-[#211a10] text-[#d6a754]'
                    : 'border-b-2 border-b-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                  : t.id === 'dev'
                    ? 'text-[#c8963e] hover:text-[#ecebe4]'
                    : 'text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="shrink-0 border-b border-[#2e8b57]/50 bg-[#101c15] px-4 py-1.5 text-[11px] text-[#7ed6a1]">
            {statusMsg}
          </div>
        )}

        <div className="touch-scroll flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          {/* ===================== TAB 1: GENERAL & DISPLAY ===================== */}
          {activeTab === 'general' && (
            <>
              <section className="space-y-3">
                <h3 className="text-xs font-semibold text-[#d8d4c8]">Gameplay &amp; pacing</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Text speed</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['instant', 'snappy', 'typewriter'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => onUpdateSettings({ textSpeed: v })}
                          className={btnCls(s.textSpeed === v)}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Event pop-up mode</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ eventPopupMode: 'full' })}
                        className={btnCls(s.eventPopupMode === 'full')}
                      >
                        Full cards
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ eventPopupMode: 'inline' })}
                        className={btnCls(s.eventPopupMode === 'inline')}
                      >
                        Compact inline
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Life alert popups</span>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ alertPopupMode: 'important' })}
                        className={btnCls((s.alertPopupMode ?? 'important') === 'important')}
                      >
                        Important
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ alertPopupMode: 'critical' })}
                        className={btnCls(s.alertPopupMode === 'critical')}
                      >
                        Critical
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ alertPopupMode: 'off' })}
                        className={btnCls(s.alertPopupMode === 'off')}
                      >
                        Off
                      </button>
                    </div>
                    <p className="text-[10px] text-[#7e7c8a]">
                      Dismissible popups for major turns (4+ bundle into a &ldquo;This Month&rdquo; card). Everything stays in Life Feed.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Auto-follow camera on transit</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ autoFollowCamera: true })}
                        className={btnCls(s.autoFollowCamera)}
                      >
                        On
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ autoFollowCamera: false })}
                        className={btnCls(!s.autoFollowCamera)}
                      >
                        Off
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <span className="text-[11px] text-[#9896a3]">Traffic density</span>
                    <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                      {(
                        [
                          { id: 'off', label: 'Off' },
                          { id: 'light', label: 'Light' },
                          { id: 'normal', label: 'Normal' },
                          { id: 'busy', label: 'Busy' },
                        ] as const
                      ).map((tier) => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => onUpdateSettings({ ambientTraffic: tier.id })}
                          className={`${btnCls(s.ambientTraffic === tier.id)} whitespace-nowrap shrink-0`}
                        >
                          {tier.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-[#7f7d8a]">
                      {s.ambientTraffic === 'off'
                        ? 'Empty roads and minimal idle redraws for battery savings.'
                        : s.ambientTraffic === 'light'
                          ? 'Sparse local cruising, quiet sidewalks, and active streetlamps.'
                          : s.ambientTraffic === 'normal'
                            ? 'Steady arterial flow, turning queues, timed lights, trains, and walkers.'
                            : 'Rush-hour avenues with fuller bus/truck traffic, longer rail queues, and busy sidewalks.'}
                    </p>
                  </div>

                  {onReplayTutorial && state.player.hasStarted && !state.player.dead && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <span className="text-[11px] text-[#9896a3]">Guided walkthrough</span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={onReplayTutorial}
                          className="h-9 border border-[#262632] bg-[#0a0a0c] px-3 text-[11px] text-[#d8d4c8] transition-colors hover:border-[#d6a754] hover:text-[#d6a754]"
                        >
                          Replay Spotlight Tutorial
                        </button>
                        {onResetRegionTips && (
                          <button
                            type="button"
                            onClick={onResetRegionTips}
                            className="h-9 border border-[#262632] bg-[#0a0a0c] px-3 text-[11px] text-[#9896a3] transition-colors hover:border-[#6fa2d4] hover:text-[#9ecbf0]"
                          >
                            Reset Region Tips
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 sm:col-span-2">
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#9896a3]">Pixel art city</span>
                      <div className="grid grid-cols-2 gap-1 sm:w-60">
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ pixelArtRoads: true })}
                          className={btnCls(Boolean(s.pixelArtRoads))}
                        >
                          On
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ pixelArtRoads: false })}
                          className={btnCls(!s.pixelArtRoads)}
                        >
                          Off
                        </button>
                      </div>
                    </div>

                    {/* Nested Pixel City visual controls — gated by the master switch above */}
                    {(() => {
                      const pixelCityOn = Boolean(s.pixelArtRoads);
                      const lightingAoOn = s.pixelLightingAo !== false;
                      const windowGlowOn = s.pixelWindowGlow !== false;
                      const cityDefaultGrade = pickDefaultCityColorGrade(state.city.seed, state.city.biome);
                      const resolvedGrade = resolveEffectiveColorGradeConfig(
                        s,
                        state.city.seed,
                        state.city.biome
                      );
                      const hasCityOverride = Boolean(
                        s.pixelColorGradeCityOverrides?.[String(state.city.seed)]
                      );
                      const rawPreset = hasCityOverride
                        ? s.pixelColorGradeCityOverrides?.[String(state.city.seed)]?.preset ?? 'auto'
                        : s.pixelColorGradePreset ?? 'auto';
                      const isAutoGrade = !hasCityOverride && (!rawPreset || rawPreset === 'auto');
                      const activeBuiltInId =
                        isBuiltInGradePreset(rawPreset) ? rawPreset : isAutoGrade ? cityDefaultGrade : null;
                      const customPresetName =
                        rawPreset === 'custom'
                          ? 'Custom'
                          : !isBuiltInGradePreset(rawPreset) && rawPreset !== 'auto'
                            ? s.pixelColorGradePresets?.find((p) => p.id === rawPreset)?.name ?? 'Custom'
                            : null;
                      const gradeStrength = resolvedGrade.strengthPct;
                      const applyQuickPreset = (presetId: string) => {
                        if (hasCityOverride) {
                          const overrides = { ...(s.pixelColorGradeCityOverrides ?? {}) };
                          const existing = overrides[String(state.city.seed)];
                          if (existing) {
                            overrides[String(state.city.seed)] = { ...existing, preset: presetId };
                            onUpdateSettings({ pixelColorGradeCityOverrides: overrides });
                            return;
                          }
                        }
                        onUpdateSettings({ pixelColorGradePreset: presetId });
                      };
                      const applyQuickStrength = (strength: number) => {
                        if (hasCityOverride) {
                          const overrides = { ...(s.pixelColorGradeCityOverrides ?? {}) };
                          const existing = overrides[String(state.city.seed)];
                          if (existing) {
                            overrides[String(state.city.seed)] = { ...existing, strength };
                            onUpdateSettings({ pixelColorGradeCityOverrides: overrides });
                            return;
                          }
                        }
                        onUpdateSettings({ pixelColorGradeStrength: strength });
                      };
                      return (
                        <div
                          aria-disabled={!pixelCityOn}
                          className={`ml-2 space-y-3 border-l-2 pl-3 py-1 transition-opacity ${
                            pixelCityOn
                              ? 'border-[#4fb477]/50 opacity-100'
                              : 'border-[#2d2d37] opacity-45 pointer-events-none select-none'
                          }`}
                        >
                          {!pixelCityOn && (
                            <p className="text-[10px] text-[#7c7b88]">
                              Turn Pixel art city on to enable these visual controls.
                            </p>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <span className="text-[11px] text-[#9896a3]">
                                Lighting &amp; AO
                              </span>
                              <div className="grid grid-cols-2 gap-1">
                                <button
                                  type="button"
                                  disabled={!pixelCityOn}
                                  onClick={() => onUpdateSettings({ pixelLightingAo: false })}
                                  className={btnCls(pixelCityOn && !lightingAoOn)}
                                >
                                  Off
                                </button>
                                <button
                                  type="button"
                                  disabled={!pixelCityOn}
                                  onClick={() => onUpdateSettings({ pixelLightingAo: true })}
                                  className={btnCls(pixelCityOn && lightingAoOn)}
                                >
                                  On
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <span className="text-[11px] text-[#9896a3]">
                                Window glow
                              </span>
                              <div className="grid grid-cols-2 gap-1">
                                <button
                                  type="button"
                                  disabled={!pixelCityOn}
                                  onClick={() => onUpdateSettings({ pixelWindowGlow: false })}
                                  className={btnCls(pixelCityOn && !windowGlowOn)}
                                >
                                  Off
                                </button>
                                <button
                                  type="button"
                                  disabled={!pixelCityOn}
                                  onClick={() => onUpdateSettings({ pixelWindowGlow: true })}
                                  className={btnCls(pixelCityOn && windowGlowOn)}
                                >
                                  On
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] text-[#9896a3]">Color grade</span>
                                {hasCityOverride ? (
                                  <span className="text-[10px] text-[#d6a754]">
                                    City Override{customPresetName ? ` · ${customPresetName}` : ''}
                                  </span>
                                ) : customPresetName ? (
                                  <span className="text-[10px] text-[#4fb477]">
                                    {customPresetName}
                                  </span>
                                ) : isAutoGrade ? (
                                  <span className="text-[10px] text-[#6fa2d4]">
                                    City default: {PIXEL_COLOR_GRADE_PRESETS[cityDefaultGrade].label}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!pixelCityOn}
                                    onClick={() => onUpdateSettings({ pixelColorGradePreset: 'auto' })}
                                    className="text-[10px] text-[#8f96a8] hover:text-[#ecebe4] underline underline-offset-2"
                                  >
                                    Reset to {PIXEL_COLOR_GRADE_PRESETS[cityDefaultGrade].label}
                                  </button>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={!pixelCityOn}
                                onClick={() => setShowColorGradeEditor((prev) => !prev)}
                                className={`h-7 whitespace-nowrap shrink-0 px-2.5 text-[10px] font-medium border transition-colors ${
                                  showColorGradeEditor
                                    ? 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                                    : 'border-[#2d2d37] bg-[#141419] text-[#d8d4c8] hover:border-[#4fb477] hover:text-[#ecebe4]'
                                } disabled:cursor-not-allowed`}
                              >
                                {showColorGradeEditor ? 'Hide Editor' : 'Advanced Editor'}
                              </button>
                            </div>

                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                              {PIXEL_COLOR_GRADE_LIST.map((preset) => (
                                <button
                                  key={preset.id}
                                  type="button"
                                  disabled={!pixelCityOn}
                                  onClick={() => applyQuickPreset(preset.id)}
                                  className={btnCls(pixelCityOn && activeBuiltInId === preset.id)}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-2.5 pt-0.5">
                              <span className="text-[10px] text-[#858492] shrink-0">Strength</span>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                disabled={!pixelCityOn || resolvedGrade.presetId === 'off'}
                                value={gradeStrength}
                                onChange={(e) => applyQuickStrength(Number(e.target.value))}
                                className="w-full accent-[#4fb477] h-1.5 bg-[#202028] cursor-pointer disabled:cursor-not-allowed"
                              />
                              <span className="text-[10px] font-mono tabular-nums text-[#c9c8d1] w-8 text-right shrink-0">
                                {resolvedGrade.presetId === 'off' ? '0%' : `${gradeStrength}%`}
                              </span>
                            </div>

                            {showColorGradeEditor && (
                              <ColorGradeEditor
                                settings={s}
                                citySeed={state.city.seed}
                                cityName={state.city.name}
                                cityBiome={state.city.biome}
                                pixelCityOn={pixelCityOn}
                                onUpdateSettings={onUpdateSettings}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <span className="text-[11px] text-[#9896a3]">
                      Confirm dangerous actions (kill, snitch, set up, wipe)
                    </span>
                    <div className="grid grid-cols-2 gap-1 sm:w-60">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ confirmDangerous: true })}
                        className={btnCls(s.confirmDangerous)}
                      >
                        Guard on
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ confirmDangerous: false })}
                        className={btnCls(!s.confirmDangerous)}
                      >
                        Instant
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <span className="text-[11px] text-[#9896a3]">
                      People interaction popups (show outcome &amp; quote card)
                    </span>
                    <div className="grid grid-cols-2 gap-1 sm:w-60">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ interactionPopups: true })}
                        className={btnCls((s.interactionPopups ?? true) === true)}
                      >
                        Popups on
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ interactionPopups: false })}
                        className={btnCls((s.interactionPopups ?? true) === false)}
                      >
                        Feed only
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">
                      City crises (Blackouts, Crackdowns, Riots, Armageddon)
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['standard', 'chaotic', 'off'] as CrisisFrequencySetting[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onUpdateSettings({ crisisFrequency: mode })}
                          className={`${btnCls((s.crisisFrequency ?? 'standard') === mode)} capitalize`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  {onTriggerCrisis && !onDevUpdateState && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#9896a3]">
                        Sandbox Crisis Trigger (Chaos {Math.round(state.city.chaosScore ?? 14)}%)
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {(['blackout', 'crackdown', 'riot', 'armageddon'] as CityCrisisKind[]).map((ck) => (
                          <button
                            key={ck}
                            type="button"
                            onClick={() => onTriggerCrisis(ck)}
                            className={`h-7 whitespace-nowrap border px-2 text-[10px] font-medium ${
                              state.city.activeCrisis?.kind === ck
                                ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
                            }`}
                          >
                            {CRISIS_META[ck].shortLabel}
                          </button>
                        ))}
                        {(['tsunami', 'zombie', 'quake', 'solar_emp', 'asteroid'] as CityCrisisKind[]).map((ck) => (
                          <button
                            key={ck}
                            type="button"
                            onClick={() => onTriggerCrisis(ck)}
                            className={`h-7 whitespace-nowrap border px-2 text-[10px] font-medium ${
                              state.city.activeCrisis?.kind === ck
                                ? 'border-[#b23a3a] bg-[#241114] text-[#ecebe4]'
                                : 'border-[#4a262c] bg-[#140c0f] text-[#d98c8c] hover:text-[#ecebe4]'
                            }`}
                          >
                            {CRISIS_META[ck].shortLabel}
                          </button>
                        ))}
                        {state.city.activeCrisis && (
                          <button
                            type="button"
                            onClick={() => onTriggerCrisis(null)}
                            className="h-7 whitespace-nowrap border border-[#2e8b57] bg-[#132118] px-2 text-[10px] font-medium text-[#4fb477]"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className="space-y-3 border-t border-[#262632] pt-4">
                <h3 className="text-xs font-semibold text-[#d8d4c8]">Display &amp; accessibility</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Font style</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ fontStyle: 'pixel_mono' })}
                        className={btnCls(s.fontStyle === 'pixel_mono')}
                      >
                        Pixel + Mono
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ fontStyle: 'clean_mono' })}
                        className={btnCls(s.fontStyle === 'clean_mono')}
                      >
                        Clean Mono
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">UI density</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ uiDensity: 'comfortable' })}
                        className={btnCls(s.uiDensity === 'comfortable')}
                      >
                        Comfortable
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ uiDensity: 'compact' })}
                        className={btnCls(s.uiDensity === 'compact')}
                      >
                        Compact
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Color-blind turf hatch patterns</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ colorBlindPatterns: true })}
                        className={btnCls(s.colorBlindPatterns)}
                      >
                        Enabled
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ colorBlindPatterns: false })}
                        className={btnCls(!s.colorBlindPatterns)}
                      >
                        Off
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9896a3]">Audio synth (Web Audio)</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ muted: false })}
                        className={btnCls(!s.muted)}
                      >
                        Sound On
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ muted: true })}
                        className={btnCls(s.muted)}
                      >
                        Muted
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-2.5 border-t border-[#262632] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#d8d4c8]">App Install &amp; Offline Play (PWA)</h3>
                    <p className="text-[10px] text-[#9896a3]">
                      Install directly on ChromeOS, Android, or iOS without GitHub or Android Studio.
                    </p>
                  </div>
                </div>
                <PWAInstallButton showStatusHint />
              </section>
            </>
          )}

          {/* ===================== TAB 2: CUSTOM TINGS ===================== */}
          {activeTab === 'custom' && (
            <div className="space-y-4">
              {/* Custom Pack Export / Import Bar */}
              <section className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                      <Sparkles className="h-3.5 w-3.5 text-[#c8963e]" />
                      Custom Tings Pack (Export / Import)
                    </h3>
                    <p className="text-[10px] text-[#9896a3]">{summarizeCustomPacks(packs)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetAllPacks}
                    className="flex h-8 items-center gap-1 border border-[#b23a3a]/60 bg-[#1d1112] px-2.5 text-[10px] text-[#f0a3a3] hover:border-[#b23a3a]"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset Packs
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={packs.packName}
                    maxLength={40}
                    onChange={(e) => setPacks((p) => ({ ...p, packName: e.target.value }))}
                    onBlur={(e) => updateAndPersistPacks({ ...packs, packName: e.target.value.trim() || 'Custom Pack' })}
                    placeholder="Pack Name..."
                    className="h-9 min-w-[160px] flex-1 border border-[#262632] bg-[#111115] px-2.5 text-xs text-[#ecebe4]"
                  />
                  <button
                    type="button"
                    onClick={handleExportCustomPack}
                    className="flex h-9 items-center gap-1.5 border border-[#4a7ba7] bg-[#141d26] px-2.5 text-[11px] text-[#ecebe4] hover:border-[#7fb1de]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#6fa2d4]" /> Export Pack
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCustomPack}
                    className="flex h-9 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-2.5 text-[11px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                  >
                    {copiedPack ? <Check className="h-3.5 w-3.5 text-[#4fb477]" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                    Copy JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => packFileRef.current?.click()}
                    className="flex h-9 items-center gap-1.5 border border-[#2e8b57] bg-[#121e17] px-2.5 text-[11px] text-[#9be0b7] hover:bg-[#192b21]"
                  >
                    <Upload className="h-3.5 w-3.5" /> Import .json
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="h-9 border border-[#262632] bg-[#111115] px-2.5 text-[11px] text-[#9896a3] hover:text-[#ecebe4]"
                  >
                    {showPasteBox ? 'Hide Paste' : 'Paste JSON'}
                  </button>
                  <input
                    ref={packFileRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportPackFile}
                    className="hidden"
                  />
                </div>

                {showPasteBox && (
                  <div className="space-y-2 border-t border-[#262632] pt-2">
                    <textarea
                      rows={4}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder='Paste exported custom pack JSON here...'
                      className="w-full border border-[#262632] bg-[#111115] p-2 font-mono text-[10px] text-[#ecebe4]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={handleApplyPastedPack}
                        className="h-8 border border-[#2e8b57] bg-[#121e17] px-3 text-[11px] font-semibold text-[#9be0b7]"
                      >
                        Apply Pasted Pack
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Sub-navigation for Name Pools / City Pools / Gangs / Dialogue / Style Packs */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {(() => {
                  const nameCount =
                    packs.namePools.maleFirst.length +
                    packs.namePools.femaleFirst.length +
                    packs.namePools.neutralFirst.length +
                    packs.namePools.lastNames.length +
                    packs.namePools.nicknames.length +
                    packs.namePools.scarNicknames.length;
                  const cityCount =
                    packs.cityPools.cityNames.length +
                    packs.cityPools.waterNames.length +
                    packs.cityPools.districtNames.length +
                    packs.cityPools.streetNames.length +
                    packs.cityPools.aptLabels.length;
                  const gangCount =
                    packs.gangPools.fullNames.length +
                    packs.gangPools.prefixes.length +
                    packs.gangPools.suffixes.length +
                    packs.gangPools.vibes.length +
                    (packs.customGangs?.length ?? 0);
                  const dialogueCount =
                    activeDialoguePools.quotes.length +
                    activeDialoguePools.rumors.length +
                    activeDialoguePools.memories.length +
                    activeDialoguePools.slangBro.length +
                    activeDialoguePools.slangMoney.length +
                    activeDialoguePools.slangCops.length +
                    activeDialoguePools.slangBlock.length +
                    activeDialoguePools.slangFight.length +
                    activeDialoguePools.slangRespect.length;
                  const styleCount =
                    customHairs.length +
                    Object.keys(builtInOverrides).length +
                    customFacials.length +
                    customOutfits.length;
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => setCustomSubTab('names')}
                        className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border text-[11px] font-semibold ${
                          customSubTab === 'names'
                            ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        <Users className="h-3.5 w-3.5" /> Names
                        {nameCount > 0 && <span className="text-[10px] text-[#c8963e] tabular-nums">({nameCount})</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomSubTab('cities')}
                        className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border text-[11px] font-semibold ${
                          customSubTab === 'cities'
                            ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        <MapPin className="h-3.5 w-3.5" /> Cities
                        {cityCount > 0 && <span className="text-[10px] text-[#c8963e] tabular-nums">({cityCount})</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomSubTab('gangs')}
                        className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border text-[11px] font-semibold ${
                          customSubTab === 'gangs'
                            ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Gangs
                        {gangCount > 0 && <span className="text-[10px] text-[#c8963e] tabular-nums">({gangCount})</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomSubTab('dialogue')}
                        className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border text-[11px] font-semibold ${
                          customSubTab === 'dialogue'
                            ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        <MessageSquareText className="h-3.5 w-3.5" /> Dialogue
                        {dialogueCount > 0 && <span className="text-[10px] text-[#c8963e] tabular-nums">({dialogueCount})</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomSubTab('styles')}
                        className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 border text-[11px] font-semibold ${
                          customSubTab === 'styles'
                            ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        <Package className="h-3.5 w-3.5" /> Styles
                        {styleCount > 0 && <span className="text-[10px] text-[#4fb477] tabular-nums">({styleCount})</span>}
                      </button>
                    </>
                  );
                })()}
              </div>

              {/* NAME POOLS */}
              {customSubTab === 'names' && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-[#ecebe4]">Person &amp; Nickname Pools</h4>
                      <p className="text-[10px] text-[#9896a3]">
                        Separate entries with commas or new lines. Persists across New City wipes.
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateNamePools({ mode: 'merge' }, 'Name pools set to Mix w/ Defaults.')}
                        className={btnCls(packs.namePools.mode === 'merge')}
                      >
                        Mix w/ Defaults
                      </button>
                      <button
                        type="button"
                        onClick={() => updateNamePools({ mode: 'override' }, 'Name pools set to Custom Only.')}
                        className={btnCls(packs.namePools.mode === 'override')}
                      >
                        Custom Only
                      </button>
                    </div>
                  </div>

                  {packs.namePools.mode === 'override' &&
                    packs.namePools.maleFirst.length === 0 &&
                    packs.namePools.femaleFirst.length === 0 &&
                    packs.namePools.neutralFirst.length === 0 &&
                    packs.namePools.lastNames.length === 0 && (
                      <div className="border border-[#c8963e]/50 bg-[#1f190f] px-3 py-2 text-[10px] text-[#e5be73]">
                        Custom Only is on, but Name Pools are empty — falling back to built-in names until you add entries.
                      </div>
                    )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <PoolFieldEditor
                      label="Male First Names"
                      placeholder="e.g. Tariq, Khalil, Damon, Vance..."
                      items={packs.namePools.maleFirst}
                      onCommit={(maleFirst) => updateNamePools({ maleFirst }, 'Saved Male First Names.')}
                    />
                    <PoolFieldEditor
                      label="Female First Names"
                      placeholder="e.g. Aaliyah, Nia, Serena, Kiera..."
                      items={packs.namePools.femaleFirst}
                      onCommit={(femaleFirst) => updateNamePools({ femaleFirst }, 'Saved Female First Names.')}
                    />
                    <PoolFieldEditor
                      label="Neutral First Names"
                      placeholder="e.g. River, Rowan, Sage, Onyx..."
                      items={packs.namePools.neutralFirst}
                      onCommit={(neutralFirst) => updateNamePools({ neutralFirst }, 'Saved Neutral First Names.')}
                    />
                    <PoolFieldEditor
                      label="Last Names / Surnames"
                      placeholder="e.g. Sterling, Mercer, Vance, Thorne..."
                      items={packs.namePools.lastNames}
                      onCommit={(lastNames) => updateNamePools({ lastNames }, 'Saved Last Names.')}
                    />
                    <PoolFieldEditor
                      label="Street Nicknames"
                      placeholder="e.g. Razor, Frost, Bricks, Ace..."
                      items={packs.namePools.nicknames}
                      onCommit={(nicknames) => updateNamePools({ nicknames }, 'Saved Street Nicknames.')}
                    />
                    <PoolFieldEditor
                      label="Scar / Battle Nicknames"
                      placeholder="e.g. Deadeye, Notch, Ironjaw..."
                      items={packs.namePools.scarNicknames}
                      onCommit={(scarNicknames) => updateNamePools({ scarNicknames }, 'Saved Scar Nicknames.')}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border border-[#262632] bg-[#0a0a0c] px-3 py-2">
                    <button
                      type="button"
                      onClick={handleTestRollSample}
                      className="flex h-8 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-2.5 text-[11px] text-[#ecebe4] hover:border-[#d8d4c8]"
                    >
                      <Dices className="h-3.5 w-3.5 text-[#c8963e]" /> Test Roll Name &amp; City
                    </button>
                    <span className="text-[11px] text-[#9896a3]">
                      {testSample ?? 'Click to preview random output from your active pools.'}
                    </span>
                  </div>
                </section>
              )}

              {/* CITY POOLS */}
              {customSubTab === 'cities' && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-[#ecebe4]">City, District &amp; Street Pools</h4>
                      <p className="text-[10px] text-[#9896a3]">
                        Used when generating new maps, rolling city names, or re-skinning the active city.
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateCityPools({ mode: 'merge' }, 'City pools set to Mix w/ Defaults.')}
                        className={btnCls(packs.cityPools.mode === 'merge')}
                      >
                        Mix w/ Defaults
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCityPools({ mode: 'override' }, 'City pools set to Custom Only.')}
                        className={btnCls(packs.cityPools.mode === 'override')}
                      >
                        Custom Only
                      </button>
                    </div>
                  </div>

                  {packs.cityPools.mode === 'override' &&
                    packs.cityPools.cityNames.length === 0 &&
                    packs.cityPools.districtNames.length === 0 &&
                    packs.cityPools.streetNames.length === 0 &&
                    packs.cityPools.waterNames.length === 0 && (
                      <div className="border border-[#c8963e]/50 bg-[#1f190f] px-3 py-2 text-[10px] text-[#e5be73]">
                        Custom Only is on, but all City Pools are empty — falling back to built-in US city defaults until you add entries.
                      </div>
                    )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <PoolFieldEditor
                      label="City Names"
                      placeholder="e.g. Port Camden, Millbrook, Cedar Falls..."
                      items={packs.cityPools.cityNames}
                      onCommit={(cityNames) => updateCityPools({ cityNames }, 'Saved City Names.')}
                    />
                    <PoolFieldEditor
                      label="District Names"
                      placeholder="e.g. Lower Docks, Parkside, Union Heights..."
                      items={packs.cityPools.districtNames}
                      onCommit={(districtNames) => updateCityPools({ districtNames }, 'Saved District Names.')}
                    />
                    <PoolFieldEditor
                      label="Street &amp; Block Names"
                      placeholder="e.g. Mercer Blvd, Canal St, Oak Crossing..."
                      items={packs.cityPools.streetNames}
                      onCommit={(streetNames) => updateCityPools({ streetNames }, 'Saved Street Names.')}
                    />
                    <PoolFieldEditor
                      label="Apartment / Starting Cribs"
                      placeholder="e.g. Harbor Lofts 4C, Parkside Arms 2A..."
                      items={packs.cityPools.aptLabels}
                      onCommit={(aptLabels) => updateCityPools({ aptLabels }, 'Saved Apartment Names.')}
                    />
                    <div className="sm:col-span-2">
                      <PoolFieldEditor
                        label="Waterway / River / Bay Names"
                        placeholder="e.g. Cedar River, Westport Bay, Silverlake..."
                        items={packs.cityPools.waterNames}
                        onCommit={(waterNames) => updateCityPools({ waterNames }, 'Saved Water Names.')}
                      />
                    </div>
                  </div>

                  {onApplyCityPools && (
                    <div className="flex flex-wrap items-center gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyCityPools(true);
                          setStatusMsg('Rolled new city name & re-skinned map labels from City Pools!');
                        }}
                        className="flex h-9 items-center gap-1.5 border border-[#4a7ba7] bg-[#141d26] px-3 text-[11px] font-semibold text-[#cfe4f7] hover:border-[#7fb1de]"
                      >
                        <Dices className="h-3.5 w-3.5" /> Rename &amp; Re-skin Active City
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyCityPools(false);
                          setStatusMsg('Updated active district, street, and river labels from City Pools!');
                        }}
                        className="h-9 border border-[#262632] bg-[#18181f] px-3 text-[11px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                      >
                        Re-skin Streets &amp; Districts Only
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* CUSTOM GANG POOLS & ROSTER */}
              {customSubTab === 'gangs' && (
                <section className="space-y-4">
                  {/* Procedural Gang Name & Count Generator Settings */}
                  <div className="space-y-3 border border-[#262632] bg-[#0a0a0c] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-[#ecebe4]">Gang Name Pool &amp; World Generation</h4>
                        <p className="text-[10px] text-[#9896a3]">
                          New cities randomly roll crew counts, tags, colors, initiations, and attributes from these pools.
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateGangPools({ mode: 'merge' }, 'Gang name pools set to Mix w/ Defaults.')}
                          className={btnCls(packs.gangPools.mode === 'merge')}
                        >
                          Mix w/ Defaults
                        </button>
                        <button
                          type="button"
                          onClick={() => updateGangPools({ mode: 'override' }, 'Gang name pools set to Custom Only.')}
                          className={btnCls(packs.gangPools.mode === 'override')}
                        >
                          Custom Only
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <span className="text-[10px] text-[#9896a3]">New World Gang Mode</span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateGangPools({ rosterMode: 'random' }, 'New cities will generate random crews.')
                            }
                            className={btnCls(packs.gangPools.rosterMode === 'random')}
                          >
                            Random Crews
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateGangPools({ rosterMode: 'fixed' }, 'New cities will use your Fixed Roster below.')
                            }
                            className={btnCls(packs.gangPools.rosterMode === 'fixed')}
                          >
                            Fixed Roster
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] text-[#9896a3]">
                          Random Crew Count Range ({packs.gangPools.minCount}–{packs.gangPools.maxCount})
                        </span>
                        <div className="flex items-center gap-2">
                          <label className="flex flex-1 items-center gap-1.5 text-[10px] text-[#9896a3]">
                            Min
                            <input
                              type="number"
                              min={2}
                              max={10}
                              value={packs.gangPools.minCount}
                              onChange={(e) => {
                                const minV = Math.max(2, Math.min(10, Number(e.target.value) || 2));
                                const maxV = Math.max(minV, packs.gangPools.maxCount);
                                updateGangPools({ minCount: minV, maxCount: maxV });
                              }}
                              className="h-9 w-full border border-[#262632] bg-[#111115] px-2 text-xs text-[#ecebe4] tabular-nums"
                            />
                          </label>
                          <label className="flex flex-1 items-center gap-1.5 text-[10px] text-[#9896a3]">
                            Max
                            <input
                              type="number"
                              min={packs.gangPools.minCount}
                              max={12}
                              value={packs.gangPools.maxCount}
                              onChange={(e) => {
                                const maxV = Math.max(packs.gangPools.minCount, Math.min(12, Number(e.target.value) || 9));
                                updateGangPools({ maxCount: maxV });
                              }}
                              className="h-9 w-full border border-[#262632] bg-[#111115] px-2 text-xs text-[#ecebe4] tabular-nums"
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    {packs.gangPools.mode === 'override' &&
                      packs.gangPools.fullNames.length === 0 &&
                      (packs.gangPools.prefixes.length === 0 || packs.gangPools.suffixes.length === 0) && (
                        <div className="border border-[#c8963e]/50 bg-[#1f190f] px-3 py-2 text-[10px] text-[#e5be73]">
                          Custom Only is on without Full Names or a Prefix + Suffix pair — falling back to built-in crews until you add entries.
                        </div>
                      )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#111115] px-2.5 py-2">
                      <div>
                        <div className="text-[11px] font-semibold text-[#ecebe4]">Strict hue matching</div>
                        <div className="text-[10px] text-[#9896a3]">
                          Locks color words (red, blue, green, grape, black, gold, white, grey, orange, pink) to matching turf colors.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !(packs.gangPools.strictHueMatch !== false);
                          updateGangPools(
                            { strictHueMatch: nextVal },
                            nextVal
                              ? 'Strict hue matching ON — color words lock to matching turf hues.'
                              : 'Strict hue matching OFF — crews pick colors freely.'
                          );
                        }}
                        className={btnCls(packs.gangPools.strictHueMatch !== false)}
                      >
                        {packs.gangPools.strictHueMatch !== false ? 'On' : 'Off'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <PoolFieldEditor
                        label="Full Crew Names"
                        placeholder="e.g. Grape Street, Black Mob, 8th Street Kings..."
                        items={packs.gangPools.fullNames}
                        onCommit={(fullNames) => updateGangPools({ fullNames }, 'Saved Full Crew Names.')}
                      />
                      <PoolFieldEditor
                        label="Crew Name Prefixes"
                        placeholder="e.g. Westside, Grape, Red, Black, Mercer..."
                        items={packs.gangPools.prefixes}
                        onCommit={(prefixes) => updateGangPools({ prefixes }, 'Saved Crew Prefixes.')}
                      />
                      <PoolFieldEditor
                        label="Crew Name Suffixes"
                        placeholder="e.g. Street, Block, Mob, Crew, Family..."
                        items={packs.gangPools.suffixes}
                        onCommit={(suffixes) => updateGangPools({ suffixes }, 'Saved Crew Suffixes.')}
                      />
                      <PoolFieldEditor
                        label="Crew Vibes / Mottos"
                        placeholder="e.g. Harbor drops & quiet money, Late corners..."
                        items={packs.gangPools.vibes}
                        onCommit={(vibes) => updateGangPools({ vibes }, 'Saved Crew Vibes.')}
                      />
                    </div>

                    <div className="space-y-2 border-t border-[#262632] pt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const rng = createRng(Date.now());
                            const rolled = generateProceduralGangs(
                              rng,
                              () => nameFromHeritage(generateHeritage(rng), rng, rng() < 0.78 ? 'man' : 'woman').name,
                              packs
                            );
                            setTestGangSample(rolled);
                          }}
                          className="flex h-8 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-2.5 text-[11px] text-[#ecebe4] hover:border-[#d8d4c8]"
                        >
                          <Dices className="h-3.5 w-3.5 text-[#c8963e]" /> Test Roll Gang Roster
                        </button>
                        {!testGangSample && (
                          <span className="text-[11px] text-[#9896a3]">
                            Preview crews, tags, and live color swatches from your current Gang Pool.
                          </span>
                        )}
                      </div>
                      {testGangSample && (
                        <div className="flex flex-wrap gap-1.5">
                          {testGangSample.map((g) => {
                            const matchedHue = packs.gangPools.strictHueMatch !== false ? detectColorFamily(g.name) : null;
                            return (
                              <span
                                key={g.id}
                                className="inline-flex items-center gap-1.5 border border-[#262632] bg-[#111115] px-2 py-1 text-[10px] text-[#ecebe4]"
                              >
                                <span
                                  className="inline-block h-2.5 w-2.5 shrink-0 border border-white/25"
                                  style={{ backgroundColor: g.color }}
                                />
                                <span className="font-semibold">{g.name}</span>
                                <span className="text-[#9896a3]">[{g.tag}]</span>
                                {matchedHue && (
                                  <span className="text-[9px] uppercase text-[#c8963e]">{matchedHue}</span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Fixed Roster Template Editor */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-[#ecebe4]">Fixed Gang Roster Templates</h4>
                      <p className="text-[10px] text-[#9896a3]">
                        Used in Fixed Roster mode or applied directly to your city. Editing switches mode to Fixed Roster.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const baseTpls =
                            packs.customGangs && packs.customGangs.length > 0
                              ? packs.customGangs
                              : defaultGangTemplates();
                          const { templates, matchedCount } = autoMatchTemplateColors(baseTpls);
                          updateAndPersistPacks(
                            { ...packs, customGangs: templates },
                            matchedCount > 0
                              ? `Auto-matched colors for ${matchedCount} color-named crew${matchedCount === 1 ? '' : 's'}.`
                              : 'No color keywords found in Fixed Roster names.'
                          );
                        }}
                        className="h-8 border border-[#c8963e]/60 bg-[#1a1610] px-2.5 text-[10px] font-semibold text-[#e5be73] hover:border-[#e5be73]"
                      >
                        Auto-match colors
                      </button>
                      {onSyncCustomGangs && (
                        <button
                          type="button"
                          onClick={() => {
                            onSyncCustomGangs(customPanelGangs);
                            setStatusMsg('Applied custom gang names, tags & colors to current city!');
                          }}
                          className="h-8 border border-[#2e8b57] bg-[#121e17] px-2.5 text-[10px] font-semibold text-[#9be0b7] hover:bg-[#192b21]"
                        >
                          Apply Styles to Current City
                        </button>
                      )}
                    </div>
                  </div>
                  <GangCustomizerPanel
                    gangs={customPanelGangs}
                    onChange={(nextGangs) => {
                      const hydrated = nextGangs.map((g) => ({
                        ...g,
                        palette: buildPaletteFromColors(
                          g.color,
                          g.palette?.tagStyle ?? 'solid',
                          g.palette?.accent
                        ),
                      }));
                      updateAndPersistPacks(
                        {
                          ...packs,
                          gangPools: { ...packs.gangPools, rosterMode: 'fixed' },
                          customGangs: gangsToTemplates(hydrated),
                        },
                        'Saved Fixed Roster template & switched mode to Fixed Roster.'
                      );
                    }}
                  />
                </section>
              )}

              {/* DIALOGUE & SLANG POOLS */}
              {customSubTab === 'dialogue' && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-[#ecebe4]">Dialogue, Rumors &amp; Street Slang</h4>
                      <p className="text-[10px] text-[#9896a3]">
                        One full line per row for quotes, rumors, and memory callbacks (commas are preserved). Slang fields accept comma-separated words.
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateDialoguePools({ mode: 'merge' }, 'Dialogue pools set to Mix w/ Defaults.')}
                        className={btnCls(activeDialoguePools.mode === 'merge')}
                      >
                        Mix w/ Defaults
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDialoguePools({ mode: 'override' }, 'Dialogue pools set to Custom Only.')}
                        className={btnCls(activeDialoguePools.mode === 'override')}
                      >
                        Custom Only
                      </button>
                    </div>
                  </div>

                  <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-2 text-[10px] text-[#9896a3]">
                    <span className="font-semibold text-[#d8d4c8]">Tokens: </span>
                    <span className="font-mono text-[#d6a754]">
                      {'{city} {name} {npc} {block} {crew} {diner} {pawn} {clinic} {courthouse} {bro} {money} {cops} {fight} {respect} {note} {date}'}
                    </span>
                  </div>

                  {activeDialoguePools.mode === 'override' &&
                    activeDialoguePools.quotes.length === 0 &&
                    activeDialoguePools.rumors.length === 0 && (
                      <div className="border border-[#c8963e]/50 bg-[#1f190f] px-3 py-2 text-[10px] text-[#e5be73]">
                        Custom Only is on, but Quotes and Rumors are empty — falling back to built-in lines until you add entries.
                      </div>
                    )}

                  <div className="grid grid-cols-1 gap-2.5">
                    <PoolFieldEditor
                      multiline
                      maxLen={140}
                      maxItems={200}
                      label="Custom NPC Quotes (one per line)"
                      placeholder={'e.g.\nWatch the {cops} near {diner}, {bro}.\nNobody respects quiet {money} on this {block} anymore.'}
                      items={activeDialoguePools.quotes}
                      onCommit={(quotes) => updateDialoguePools({ quotes }, 'Saved Custom Quotes.')}
                    />
                    <PoolFieldEditor
                      multiline
                      maxLen={150}
                      maxItems={200}
                      label="Custom Rumors (one per line)"
                      placeholder={'e.g.\nWord is {crew} got a warehouse stacked near {city}.\nHear {cops} swept {pawn} twice this week.'}
                      items={activeDialoguePools.rumors}
                      onCommit={(rumors) => updateDialoguePools({ rumors }, 'Saved Custom Rumors.')}
                    />
                    <PoolFieldEditor
                      multiline
                      maxLen={150}
                      maxItems={100}
                      label="Memory Callback Templates (use {date} and {note})"
                      placeholder={'e.g.\nStill thinking about {date} when {note}.\nI never forgot {date}, {bro}.'}
                      items={activeDialoguePools.memories}
                      onCommit={(memories) => updateDialoguePools({ memories }, 'Saved Memory Callbacks.')}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    <PoolFieldEditor
                      label="Slang: {bro}"
                      placeholder="e.g. homie, twin, cuz, fam"
                      items={activeDialoguePools.slangBro}
                      onCommit={(slangBro) => updateDialoguePools({ slangBro }, 'Saved {bro} slang.')}
                    />
                    <PoolFieldEditor
                      label="Slang: {money}"
                      placeholder="e.g. racks, bread, paper, bag"
                      items={activeDialoguePools.slangMoney}
                      onCommit={(slangMoney) => updateDialoguePools({ slangMoney }, 'Saved {money} slang.')}
                    />
                    <PoolFieldEditor
                      label="Slang: {cops}"
                      placeholder="e.g. 12, jakes, feds, boys"
                      items={activeDialoguePools.slangCops}
                      onCommit={(slangCops) => updateDialoguePools({ slangCops }, 'Saved {cops} slang.')}
                    />
                    <PoolFieldEditor
                      label="Slang: {block}"
                      placeholder="e.g. strip, corner, ave, hood"
                      items={activeDialoguePools.slangBlock}
                      onCommit={(slangBlock) => updateDialoguePools({ slangBlock }, 'Saved {block} slang.')}
                    />
                    <PoolFieldEditor
                      label="Slang: {fight}"
                      placeholder="e.g. fade, static, smoke, beef"
                      items={activeDialoguePools.slangFight}
                      onCommit={(slangFight) => updateDialoguePools({ slangFight }, 'Saved {fight} slang.')}
                    />
                    <PoolFieldEditor
                      label="Slang: {respect}"
                      placeholder="e.g. love, juice, props, credit"
                      items={activeDialoguePools.slangRespect}
                      onCommit={(slangRespect) => updateDialoguePools({ slangRespect }, 'Saved {respect} slang.')}
                    />
                  </div>

                  <div className="space-y-2 border border-[#262632] bg-[#0a0a0c] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const living = state.npcs.filter((n) => n.alive && n.age >= 6);
                          const sampleNpc = living.length > 0 ? living[Math.floor(Math.random() * living.length)] : state.npcs[0];
                          if (!sampleNpc) return;
                          const rng = createRng(Math.floor(Math.random() * 1e9) + state.turn * 17);
                          setTestDialogueSample({
                            quote: buildContextualQuote(state, sampleNpc, rng),
                            rumor: generateWorldRumor(state, sampleNpc, rng),
                          });
                        }}
                        className="flex h-8 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-2.5 text-[11px] text-[#ecebe4] hover:border-[#d8d4c8]"
                      >
                        <Dices className="h-3.5 w-3.5 text-[#c8963e]" /> Preview Quote &amp; Rumor
                      </button>
                      <span className="text-[10px] text-[#8c8a96]">
                        Pulls live context from {state.city.name}, active crews, heat &amp; your custom slang.
                      </span>
                    </div>
                    {testDialogueSample && (
                      <div className="space-y-1 border-t border-[#262632] pt-2 text-[11px]">
                        <p className="text-[#ecebe4]">
                          <span className="font-semibold text-[#c8963e]">Quote: </span>“{testDialogueSample.quote}”
                        </p>
                        <p className="italic text-[#b5b3bf]">
                          <span className="not-italic font-semibold text-[#6fa2d4]">Rumor: </span>“{testDialogueSample.rumor}”
                        </p>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* STYLE STUDIO PACKS (HAIR, FACIAL HAIR & OUTFITS) */}
              {customSubTab === 'styles' && (() => {
                const overrideList = Object.values(builtInOverrides).filter(
                  (v): v is BuiltInHairOverride => Boolean(v)
                );
                const overrideCount = overrideList.length;
                const totalStyles =
                  customHairs.length + overrideCount + customFacials.length + customOutfits.length;
                const previewSkin = state.player.skinTone || '#b07a52';
                const previewHairCol = state.player.hairColor || '#181414';
                const previewShirt = state.player.shirtColor || '#3a4a5e';
                const previewGender = state.player.gender || 'man';

                const applyStyleImportRaw = (raw: string, clearPaste = false) => {
                  const res = importAnyStyleJson(raw);
                  if (!res.ok) {
                    setStyleFeedback({ kind: 'err', text: res.error });
                    setStatusMsg(res.error);
                    return;
                  }
                  setCustomHairs(res.hairs);
                  setBuiltInOverrides(res.hairOverrides);
                  setCustomFacials(res.facialStyles);
                  setCustomOutfits(res.outfits);
                  const summary = formatImportSummary(res);
                  setStyleFeedback({ kind: 'ok', text: summary });
                  setStatusMsg(summary);
                  if (clearPaste) {
                    setStylePasteText('');
                    setShowStylePaste(false);
                  }
                };

                const handleStyleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    applyStyleImportRaw(String(reader.result ?? ''), false);
                  };
                  reader.onerror = () => {
                    setStyleFeedback({ kind: 'err', text: 'Could not read that .json file.' });
                  };
                  reader.readAsText(file);
                };

                const handleExportStylePack = () => {
                  if (totalStyles === 0) return;
                  const json = exportStylePackJson({
                    name: stylePackName.trim() || 'My Style Pack',
                    hairs: customHairs,
                    facialStyles: customFacials,
                    outfits: customOutfits,
                    builtInHairOverrides: overrideCount > 0 ? builtInOverrides : undefined,
                  });
                  const filename = `${slugifyFilename(stylePackName, 'style-pack')}.json`;
                  downloadJsonFile(filename, json);
                  const msg = `Exported ${totalStyles} style${totalStyles === 1 ? '' : 's'} to ${filename}.`;
                  setStyleFeedback({ kind: 'ok', text: msg });
                  setStatusMsg(msg);
                };

                const handleCopyStylePack = async () => {
                  if (totalStyles === 0) return;
                  const json = exportStylePackJson({
                    name: stylePackName.trim() || 'My Style Pack',
                    hairs: customHairs,
                    facialStyles: customFacials,
                    outfits: customOutfits,
                    builtInHairOverrides: overrideCount > 0 ? builtInOverrides : undefined,
                  });
                  try {
                    await navigator.clipboard.writeText(json);
                    setCopiedStylePack(true);
                    setStyleFeedback({ kind: 'ok', text: 'Copied Style Pack JSON to clipboard.' });
                    if (copiedStyleTimerRef.current !== null) window.clearTimeout(copiedStyleTimerRef.current);
                    copiedStyleTimerRef.current = window.setTimeout(() => setCopiedStylePack(false), 1800);
                  } catch {
                    setStyleFeedback({ kind: 'err', text: 'Clipboard unavailable — use Export Pack (.json) instead.' });
                  }
                };

                return (
                  <section className="space-y-3">
                    <div className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold text-[#ecebe4]">Style Studio Packs</h4>
                          <p className="text-[10px] text-[#9896a3]">
                            Import custom hair, built-in overrides, facial hair, or outfits from v2 packs, arrays, or single items.
                          </p>
                        </div>
                        <span className="text-[10px] tabular-nums text-[#4fb477] whitespace-nowrap shrink-0">
                          {customHairs.length} hair{overrideCount > 0 ? ` · ${overrideCount} ovr` : ''} · {customFacials.length} facial · {customOutfits.length} outfit
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={stylePackName}
                          maxLength={40}
                          onChange={(e) => setStylePackName(e.target.value)}
                          placeholder="Pack name for export..."
                          className="h-9 min-w-[140px] flex-1 border border-[#262632] bg-[#111115] px-2.5 text-xs text-[#ecebe4] placeholder-[#595763] focus:border-[#d8d4c8] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => styleFileRef.current?.click()}
                          className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 border border-[#2e8b57] bg-[#121e17] px-2.5 text-[11px] font-semibold text-[#9be0b7] hover:bg-[#192b21]"
                        >
                          <Upload className="h-3.5 w-3.5" /> Upload .json
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowStylePaste((v) => !v)}
                          className="h-9 whitespace-nowrap shrink-0 border border-[#262632] bg-[#111115] px-2.5 text-[11px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                        >
                          {showStylePaste ? 'Hide Paste' : 'Paste JSON'}
                        </button>
                        <button
                          type="button"
                          disabled={totalStyles === 0}
                          onClick={handleExportStylePack}
                          className={`flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 border px-2.5 text-[11px] ${
                            totalStyles > 0
                              ? 'border-[#4a7ba7] bg-[#141d26] text-[#ecebe4] hover:border-[#7fb1de]'
                              : 'cursor-not-allowed border-[#262632] bg-[#0f0f13] text-[#595763]'
                          }`}
                        >
                          <Download className="h-3.5 w-3.5" /> Export Pack
                        </button>
                        <button
                          type="button"
                          disabled={totalStyles === 0}
                          onClick={handleCopyStylePack}
                          className={`flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 border px-2.5 text-[11px] ${
                            totalStyles > 0
                              ? 'border-[#262632] bg-[#18181f] text-[#d8d4c8] hover:border-[#d8d4c8]'
                              : 'cursor-not-allowed border-[#262632] bg-[#0f0f13] text-[#595763]'
                          }`}
                        >
                          {copiedStylePack ? (
                            <Check className="h-3.5 w-3.5 text-[#4fb477]" />
                          ) : (
                            <ClipboardCopy className="h-3.5 w-3.5" />
                          )}
                          Copy JSON
                        </button>
                        <input
                          ref={styleFileRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={handleStyleFileChange}
                          className="hidden"
                        />
                      </div>

                      {showStylePaste && (
                        <div className="space-y-2 border-t border-[#262632] pt-2">
                          <textarea
                            rows={5}
                            value={stylePasteText}
                            onChange={(e) => setStylePasteText(e.target.value)}
                            placeholder='Paste a Style Studio v2 pack, legacy hair/facial/outfit JSON, array, or single item here...'
                            className="w-full resize-y border border-[#262632] bg-[#111115] p-2 font-mono text-[10px] text-[#ecebe4] placeholder-[#595763] focus:border-[#d8d4c8] focus:outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => applyStyleImportRaw(stylePasteText, true)}
                              className="h-8 whitespace-nowrap shrink-0 border border-[#2e8b57] bg-[#121e17] px-3 text-[11px] font-semibold text-[#9be0b7] hover:bg-[#192b21]"
                            >
                              Import JSON
                            </button>
                          </div>
                        </div>
                      )}

                      {styleFeedback && (
                        <div
                          className={`border px-2.5 py-1.5 text-[11px] ${
                            styleFeedback.kind === 'ok'
                              ? 'border-[#2e8b57]/70 bg-[#121e17] text-[#9be0b7]'
                              : 'border-[#b23a3a]/70 bg-[#1d1112] text-[#f0a3a3]'
                          }`}
                        >
                          {styleFeedback.text}
                        </div>
                      )}
                    </div>

                    {totalStyles === 0 ? (
                      <div className="border border-dashed border-[#262632] bg-[#0a0a0c] px-4 py-6 text-center">
                        <div className="text-xs font-semibold text-[#d8d4c8]">No custom styles installed yet</div>
                        <p className="mt-1 text-[10px] text-[#9896a3]">
                          Upload or paste a Style Studio .json pack above to unlock custom hair, facial hair, and outfits.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {overrideCount > 0 && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#d6a754]">
                              <span>Overwritten Built-In Hair ({overrideCount})</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setBuiltInOverrides(resetAllBuiltInHairOverrides());
                                  setStyleFeedback({ kind: 'ok', text: 'Reset all built-in hair styles to defaults.' });
                                }}
                                className="text-[10px] font-normal text-[#9896a3] hover:text-[#f0a3a3]"
                              >
                                Reset All
                              </button>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {overrideList.map((ov) => (
                                <div
                                  key={ov.id}
                                  className="flex items-center gap-2.5 border border-[#3a3120] bg-[#0a0a0c] p-2"
                                >
                                  <div className="h-9 w-9 shrink-0 overflow-hidden border border-[#262632] bg-[#14141a]">
                                    <PixelPortrait
                                      key={`${ov.id}:${ov.updatedAt}`}
                                      skinTone={previewSkin}
                                      gender={previewGender}
                                      hairStyle={ov.id}
                                      hairColor={previewHairCol}
                                      shirtColor={previewShirt}
                                      age={24}
                                      size={36}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{ov.id}</div>
                                    <div className="text-[10px] tabular-nums text-[#9896a3]">
                                      {ov.backSpans.length + ov.frontSpans.length} spans · edited
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBuiltInOverrides(resetBuiltInHairOverride(ov.id));
                                      setStyleFeedback({ kind: 'ok', text: `Reverted "${ov.id}" to default.` });
                                    }}
                                    className="h-7 shrink-0 border border-[#262632] bg-[#14141a] px-2 text-[10px] text-[#d8d4c8] hover:border-[#b23a3a] hover:text-[#f0a3a3]"
                                  >
                                    Revert
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {customHairs.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#d8d4c8]">
                              <span>Head Hair</span>
                              <span className="text-[10px] tabular-nums text-[#9896a3]">{customHairs.length}</span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {customHairs.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center gap-2.5 border border-[#262632] bg-[#0a0a0c] p-2"
                                >
                                  <div className="h-10 w-10 shrink-0 overflow-hidden border border-[#262632] bg-[#14141a]">
                                    <PixelPortrait
                                      skinTone={previewSkin}
                                      gender={item.genderPool === 'unisex' ? previewGender : item.genderPool}
                                      hairStyle="buzz"
                                      hairColor={previewHairCol}
                                      shirtColor={previewShirt}
                                      age={24}
                                      size={40}
                                      customHairOverride={{
                                        backSpans: item.backSpans,
                                        frontSpans: item.frontSpans,
                                        capBehavior: item.capBehavior,
                                      }}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{item.name}</div>
                                    <div className="text-[10px] text-[#9896a3] tabular-nums">
                                      {item.backSpans.length + item.frontSpans.length} spans · {item.genderPool}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${item.name}`}
                                    onClick={() => {
                                      setCustomHairs(deleteCustomHairStyle(item.id));
                                      setStyleFeedback({ kind: 'ok', text: `Removed hair "${item.name}".` });
                                    }}
                                    className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#14141a] text-[#9896a3] hover:border-[#b23a3a] hover:text-[#f0a3a3]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {customFacials.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#d8d4c8]">
                              <span>Facial Hair</span>
                              <span className="text-[10px] tabular-nums text-[#9896a3]">{customFacials.length}</span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {customFacials.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center gap-2.5 border border-[#262632] bg-[#0a0a0c] p-2"
                                >
                                  <div className="h-10 w-10 shrink-0 overflow-hidden border border-[#262632] bg-[#14141a]">
                                    <PixelPortrait
                                      skinTone={previewSkin}
                                      gender="man"
                                      hairStyle="buzz"
                                      hairColor={previewHairCol}
                                      shirtColor={previewShirt}
                                      age={26}
                                      size={40}
                                      customFacialOverride={{ spans: item.spans }}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{item.name}</div>
                                    <div className="text-[10px] text-[#9896a3] tabular-nums">
                                      {item.spans.length} spans
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${item.name}`}
                                    onClick={() => {
                                      setCustomFacials(deleteCustomFacialHair(item.id));
                                      setStyleFeedback({ kind: 'ok', text: `Removed facial hair "${item.name}".` });
                                    }}
                                    className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#14141a] text-[#9896a3] hover:border-[#b23a3a] hover:text-[#f0a3a3]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {customOutfits.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#d8d4c8]">
                              <span>Outfits</span>
                              <span className="text-[10px] tabular-nums text-[#9896a3]">{customOutfits.length}</span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {customOutfits.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center gap-2.5 border border-[#262632] bg-[#0a0a0c] p-2"
                                >
                                  <div className="h-10 w-10 shrink-0 overflow-hidden border border-[#262632] bg-[#14141a]">
                                    <PixelPortrait
                                      skinTone={previewSkin}
                                      gender={previewGender}
                                      hairStyle={state.player.hairStyle || 'buzz'}
                                      hairColor={previewHairCol}
                                      shirtColor={previewShirt}
                                      age={24}
                                      size={40}
                                      customOutfitOverride={{ spans: item.spans }}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{item.name}</div>
                                    <div className="text-[10px] text-[#9896a3] tabular-nums">
                                      {item.spans.length} spans
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${item.name}`}
                                    onClick={() => {
                                      setCustomOutfits(deleteCustomOutfit(item.id));
                                      setStyleFeedback({ kind: 'ok', text: `Removed outfit "${item.name}".` });
                                    }}
                                    className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#14141a] text-[#9896a3] hover:border-[#b23a3a] hover:text-[#f0a3a3]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })()}
            </div>
          )}

          {/* ===================== TAB 2: RADIO & SOUNDTRACK ===================== */}
          {activeTab === 'radio' && (
            <RadioSettingsPanel
              snap={radioSnap}
              radioSettings={{ ...DEFAULT_RADIO_SETTINGS, ...(s.radio ?? {}) }}
              sfxMuted={s.muted}
              ambientEnabled={s.ambientEnabled ?? true}
              ambientVolume={s.ambientVolume ?? 0.38}
              onUpdateRadio={(patch: Partial<RadioSettings>) => {
                const nextRadio: RadioSettings = {
                  ...DEFAULT_RADIO_SETTINGS,
                  ...(s.radio ?? {}),
                  ...patch,
                };
                onUpdateSettings({ radio: nextRadio });
              }}
              onUpdateAmbient={(patch) => onUpdateSettings(patch)}
              onToggleSfxMute={() => onUpdateSettings({ muted: !s.muted })}
            />
          )}

          {/* ===================== TAB 3: PLUGINS, MANIFEST & SAVES ===================== */}
          {activeTab === 'saves' && (
            <>
              <section className="space-y-2.5">
                <div>
                  <h3 className="text-xs font-semibold text-[#d8d4c8]">Simulation plugins</h3>
                  <p className="text-[11px] text-[#9896a3]">Toggle decoupled rule modules on or off cleanly mid-run.</p>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ALL_PLUGINS.map((plugin) => {
                    const enabled = s.enabledPlugins[plugin.id] ?? plugin.defaultEnabled;
                    return (
                      <button
                        key={plugin.id}
                        type="button"
                        onClick={() => onTogglePlugin(plugin.id)}
                        className={`flex flex-col items-start gap-0.5 border p-2.5 text-left transition-colors ${
                          enabled ? 'border-[#2e8b57] bg-[#121e17]' : 'border-[#262632] bg-[#0a0a0c] opacity-70'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#ecebe4]">{plugin.name}</span>
                          <span className={`text-[10px] ${enabled ? 'text-[#4fb477]' : 'text-[#6c6a76]'}`}>
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </div>
                        <span className="text-[10px] leading-snug text-[#9896a3]">{plugin.description}</span>
                        {enabled && plugin.disableNote && (
                          <span className="text-[9.5px] leading-snug text-[#6c6a76]">{plugin.disableNote}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2.5 border-t border-[#262632] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#d8d4c8]">Decoupled Asset Manifest</h3>
                    <p className="text-[11px] text-[#9896a3]">
                      {manifest.uniqueKeysUsed} unique assetKeys used across {manifest.totalTiles} tiles (seed #{state.city.seed}).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowManifestKeys((v) => !v)}
                    className="h-8 border border-[#262632] bg-[#0a0a0c] px-2.5 text-[10px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                  >
                    {showManifestKeys ? 'Hide Keys' : 'Inspect Keys'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportManifest}
                    className="flex h-9 items-center gap-1.5 border border-[#4a7ba7] bg-[#141d26] px-3 text-[11px] text-[#ecebe4] hover:border-[#6fa2d4]"
                  >
                    <FileJson className="h-3.5 w-3.5 text-[#6fa2d4]" />
                    Export Manifest JSON
                  </button>
                  <button
                    type="button"
                    onClick={handleLogManifest}
                    className="flex h-9 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-3 text-[11px] text-[#ecebe4] hover:border-[#d8d4c8]"
                  >
                    <Terminal className="h-3.5 w-3.5 text-[#c8963e]" />
                    Dump to Console
                  </button>
                </div>
                {showManifestKeys && (
                  <div className="max-h-48 divide-y divide-[#262632] overflow-y-auto border border-[#262632] bg-[#0a0a0c] text-[10px]">
                    {manifest.entries.map((entry) => (
                      <div key={entry.assetKey} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <div className="min-w-0">
                          <div className="truncate font-mono text-[#ecebe4]">{entry.assetKey}</div>
                          <div className="truncate text-[#6c6a76]">
                            {entry.category} · {entry.label}
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-[#4fb477]">{entry.count}×</div>
                          <div className="text-[9px] text-[#9896a3]">
                            {entry.hasCustomOverride ? 'custom' : 'procedural'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3 border-t border-[#262632] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#d8d4c8]">Save management</h3>
                  <span className="text-[10px] tabular-nums text-[#6c6a76]">
                    Last saved: {state.lastSavedAt ? new Date(state.lastSavedAt).toLocaleTimeString() : 'Never'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const ok = onManualSave();
                      setStatusMsg(ok === false ? 'Save failed — browser storage is full.' : 'Saved to local storage.');
                    }}
                    className="flex h-10 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-3 text-xs text-[#ecebe4] hover:border-[#d8d4c8]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Now
                  </button>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="flex h-10 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-3 text-xs text-[#ecebe4] hover:border-[#d8d4c8]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Save .json
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex h-10 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-3 text-xs text-[#ecebe4] hover:border-[#d8d4c8]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Save .json
                  </button>
                  <input ref={fileRef} type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
                </div>

                <div className="border-t border-[#262632] pt-3">
                  {!confirmWipe ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (s.confirmDangerous) setConfirmWipe(true);
                        else {
                          onWipeNewCity();
                          onClose();
                        }
                      }}
                      className="flex h-10 items-center gap-1.5 border border-[#b23a3a] bg-[#241313] px-3 text-xs text-[#f0a3a3] hover:bg-[#351818]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Wipe &amp; Start New City
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onWipeNewCity();
                          setConfirmWipe(false);
                          onClose();
                        }}
                        className="h-10 border border-[#b23a3a] bg-[#b23a3a] px-4 text-xs font-semibold text-[#ecebe4]"
                      >
                        Confirm Full Wipe
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmWipe(false)}
                        className="h-10 border border-[#262632] bg-[#0a0a0c] px-4 text-xs text-[#9896a3]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* ===================== TAB 5: DEV CONSOLE ===================== */}
          {activeTab === 'dev' && onDevUpdateState && (
            <Suspense
              fallback={
                <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-6 text-center text-[11px] text-[#9896a3]">
                  Loading dev console...
                </div>
              }
            >
              <DevToolsPanel
                state={state}
                selectedTileId={selectedTileId}
                onUpdateState={onDevUpdateState}
                onFocusTile={onDevFocusTile}
                onTriggerCrisis={onTriggerCrisis}
                onStatus={(msg) => setStatusMsg(msg)}
                onCloseAfterSpawn={onClose}
                onWipeNewCity={onWipeNewCity}
                onSendTrain={onSendTrain}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
};
