import React, { useMemo, useRef, useState } from 'react';
import { Download, FileJson, RotateCcw, Save, Terminal, Upload, X } from 'lucide-react';
import { exportAssetManifest, logAssetManifestToConsole } from '../game/assetRegistry';
import { ALL_PLUGINS } from '../game/plugins';
import type { GameSettings, GameState } from '../game/types';

interface SettingsModalProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onTogglePlugin: (pluginId: string) => void;
  onManualSave: () => void;
  onImportState: (imported: GameState) => void;
  onWipeNewCity: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  state,
  onClose,
  onUpdateSettings,
  onTogglePlugin,
  onManualSave,
  onImportState,
  onWipeNewCity,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [showManifestKeys, setShowManifestKeys] = useState(false);

  const manifest = useMemo(() => exportAssetManifest(state.tiles, false), [state.tiles]);

  if (!open) return null;

  const s = state.settings;

  const handleExportManifest = () => {
    try {
      const fullManifest = exportAssetManifest(state.tiles, true);
      const blob = new Blob([JSON.stringify(fullManifest, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `asset-manifest-seed-${state.city.seed}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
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
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `block-to-brick-${state.city.name.toLowerCase().replace(/\s+/g, '-')}-t${state.turn}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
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
        const parsed = JSON.parse(String(reader.result)) as GameState;
        if (parsed && Array.isArray(parsed.tiles) && parsed.player && parsed.settings) {
          onImportState(parsed);
          setStatusMsg('Save imported cleanly.');
        } else {
          setStatusMsg('Invalid save file structure.');
        }
      } catch {
        setStatusMsg('Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const btnCls = (active: boolean) =>
    `h-9 border px-2.5 text-[11px] transition-colors whitespace-nowrap ${
      active
        ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
        : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col border border-[#262632] bg-[#111115]">
        <div className="flex items-center justify-between border-b border-[#262632] px-4 py-3">
          <div>
            <h2 className="font-pixel text-2xl leading-none text-[#ecebe4]">Settings & Modules</h2>
            <p className="mt-0.5 text-[11px] text-[#9896a3]">Every toggle takes effect live and persists locally.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          {/* Gameplay & Pacing */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#d8d4c8]">Gameplay & pacing</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Text speed</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['instant', 'snappy', 'typewriter'] as const).map((v) => (
                    <button key={v} type="button" onClick={() => onUpdateSettings({ textSpeed: v })} className={btnCls(s.textSpeed === v)}>
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Event pop-up mode</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ eventPopupMode: 'full' })} className={btnCls(s.eventPopupMode === 'full')}>
                    Full cards
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ eventPopupMode: 'inline' })} className={btnCls(s.eventPopupMode === 'inline')}>
                    Compact inline
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Auto-follow camera on transit</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ autoFollowCamera: true })} className={btnCls(s.autoFollowCamera)}>
                    On
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ autoFollowCamera: false })} className={btnCls(!s.autoFollowCamera)}>
                    Off
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Ambient traffic & streetlamps</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ ambientTraffic: 'on' })} className={btnCls(s.ambientTraffic === 'on')}>
                    On
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ ambientTraffic: 'low' })} className={btnCls(s.ambientTraffic === 'low')}>
                    Low
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <span className="text-[11px] text-[#9896a3]">Confirm dangerous actions (kill, snitch, set up, wipe)</span>
                <div className="grid grid-cols-2 gap-1 sm:w-60">
                  <button type="button" onClick={() => onUpdateSettings({ confirmDangerous: true })} className={btnCls(s.confirmDangerous)}>
                    Guard on
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ confirmDangerous: false })} className={btnCls(!s.confirmDangerous)}>
                    Instant
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Display & Accessibility */}
          <section className="space-y-3 border-t border-[#262632] pt-4">
            <h3 className="text-xs font-semibold text-[#d8d4c8]">Display & accessibility</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Font style</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ fontStyle: 'pixel_mono' })} className={btnCls(s.fontStyle === 'pixel_mono')}>
                    Pixel + Mono
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ fontStyle: 'clean_mono' })} className={btnCls(s.fontStyle === 'clean_mono')}>
                    Clean Mono
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">UI density</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ uiDensity: 'comfortable' })} className={btnCls(s.uiDensity === 'comfortable')}>
                    Comfortable
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ uiDensity: 'compact' })} className={btnCls(s.uiDensity === 'compact')}>
                    Compact
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Color-blind turf hatch patterns</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ colorBlindPatterns: true })} className={btnCls(s.colorBlindPatterns)}>
                    Enabled
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ colorBlindPatterns: false })} className={btnCls(!s.colorBlindPatterns)}>
                    Off
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9896a3]">Audio synth (Web Audio)</span>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onUpdateSettings({ muted: false })} className={btnCls(!s.muted)}>
                    Sound On
                  </button>
                  <button type="button" onClick={() => onUpdateSettings({ muted: true })} className={btnCls(s.muted)}>
                    Muted
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Plugin / Simulation Module Hooks */}
          <section className="space-y-2.5 border-t border-[#262632] pt-4">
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
                  </button>
                );
              })}
            </div>
          </section>

          {/* Decoupled Asset Registry & Manifest Exporter */}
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

          {/* Save Management */}
          <section className="space-y-3 border-t border-[#262632] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#d8d4c8]">Save management</h3>
              <span className="text-[10px] text-[#6c6a76] tabular-nums">
                Last saved: {state.lastSavedAt ? new Date(state.lastSavedAt).toLocaleTimeString() : 'Never'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onManualSave();
                  setStatusMsg('Saved to local storage.');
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
                Export .json
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-10 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-3 text-xs text-[#ecebe4] hover:border-[#d8d4c8]"
              >
                <Upload className="h-3.5 w-3.5" />
                Import .json
              </button>
              <input ref={fileRef} type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            </div>

            {statusMsg && <p className="text-[11px] text-[#4fb477]">{statusMsg}</p>}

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
                  Wipe & Start New City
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
        </div>
      </div>
    </div>
  );
};
