import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ClipboardCopy,
  Compass,
  Database,
  Flame,
  Layers,
  MapPin,
  RotateCcw,
  Save,
  Scissors,
  Shield,
  Sparkles,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
const AssetViewerPanel = lazy(() =>
  import('./AssetViewerPanel').then((m) => ({ default: m.AssetViewerPanel }))
);
const HairMakerPanel = lazy(() =>
  import('./HairMakerPanel').then((m) => ({ default: m.HairMakerPanel }))
);
import { CRISIS_META } from '../game/engine';
import {
  DEV_CATACLYSM_EVENTS,
  DEV_ENCOUNTERS,
  DEV_TELEPORT_TARGETS,
  type DevCataclysmEventTemplateId,
  type DevPlayerPreset,
  type DevSnapshotRecord,
  type DevSnapshotSlot,
  computeDevTelemetry,
  deleteDevSnapshot,
  devAddCargo,
  devAdjustSolitary,
  devAdvanceMonths,
  devApplyPreset,
  devClearCargo,
  devClearCheckpoint,
  devClearExtinction,
  devClearNpcTravel,
  devClearTrial,
  devForceAutoEvent,
  devForceLandlockedCluster,
  devGrantBoat,
  devMoveNpcCity,
  devPaintTurf,
  devPatchPlayer,
  devReleasePrison,
  devRerollActiveCityDry,
  devResetCataclysmCooldown,
  devSellBoat,
  devSendToPrison,
  devSetChaosScore,
  devSetGangTreaty,
  devSetMuscle,
  devSetSkill,
  devSetTimeOfDay,
  devSpawnAmbush,
  devSpawnCataclysmEvent,
  devSpawnEncounter,
  devSwitchBoat,
  devTeleportTo,
  devToggleActiveRail,
  devToggleRegionPlugin,
  devTravelToSector,
  devTriggerTrial,
  devUpdateGang,
  devUpdateNpc,
  devValidateAndParseState,
  loadDevSnapshots,
  saveDevSnapshot,
} from '../game/devtools';
import { getPairTreaty } from '../game/gangPolitics';
import {
  REGION_BOAT_CATALOG,
  REGION_COMMODITIES,
  REGION_SLOTS,
  getActiveSectorKey,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getSectorDisplayName,
  isRegionActive,
  isWaterSector,
  regionHasWater,
} from '../game/region';
import { cloneGameState } from '../game/utils';
import type {
  CanonicalTreatyStatus,
  CityCrisisKind,
  GameState,
  MuscleGroup,
  PendingTrial,
  RegionSectorKey,
  SkillKey,
  StreetEncounter,
} from '../game/types';

type DevSubTab = 'player' | 'spawner' | 'gangs' | 'world' | 'region' | 'assets' | 'hair' | 'save' | 'telemetry';

interface DevToolsPanelProps {
  state: GameState;
  selectedTileId?: string | null;
  onUpdateState: (next: GameState) => void;
  onFocusTile?: (col: number, row: number) => void;
  onTriggerCrisis?: (kind: CityCrisisKind | null) => void;
  onStatus: (msg: string) => void;
  onCloseAfterSpawn: () => void;
  onWipeNewCity: () => void;
  onSendTrain?: () => void;
}

const SLOTS: DevSnapshotSlot[] = [1, 2, 3];
const SKILL_KEYS: SkillKey[] = ['tech', 'business', 'music', 'law', 'street'];
const MUSCLE_GROUPS: Array<MuscleGroup | 'fatigue'> = ['chest', 'lats', 'arms', 'legs', 'core', 'fatigue'];
const TREATY_STATUSES: CanonicalTreatyStatus[] = ['alliance', 'truce', 'neutral', 'beef', 'blood'];

const subBtn = (active: boolean) =>
  `h-8 border px-2 text-[10px] font-semibold transition-colors ${
    active
      ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
  }`;

const chipBtn =
  'h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] font-medium text-[#d8d4c8] hover:border-[#d6a754] hover:text-[#ecebe4]';

export const DevToolsPanel: React.FC<DevToolsPanelProps> = ({
  state,
  selectedTileId,
  onUpdateState,
  onFocusTile,
  onTriggerCrisis,
  onStatus,
  onCloseAfterSpawn,
  onWipeNewCity,
  onSendTrain,
}) => {
  const [subTab, setSubTab] = useState<DevSubTab>('player');
  const [snapshots, setSnapshots] = useState<Partial<Record<DevSnapshotSlot, DevSnapshotRecord>>>(() => loadDevSnapshots());
  const [activeSlot, setActiveSlot] = useState<DevSnapshotSlot>(1);
  const autoUndoRef = useRef<GameState | null>(null);
  const [hasAutoUndo, setHasAutoUndo] = useState(false);

  // Confirm guards
  const [confirmKill, setConfirmKill] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);

  // Spawner state
  const [selectedEncounter, setSelectedEncounter] = useState<StreetEncounter['kind']>('godman_freeman');
  const [selectedCataclysmEvent, setSelectedCataclysmEvent] =
    useState<DevCataclysmEventTemplateId>('crisis_tsunami_levee');

  // Gang / Turf / NPC state
  const [gangAId, setGangAId] = useState<string>(state.gangs[0]?.id ?? '');
  const [gangBId, setGangBId] = useState<string>(state.gangs[1]?.id ?? state.gangs[0]?.id ?? '');
  const [turfGangId, setTurfGangId] = useState<string>(state.gangs[0]?.id ?? '__clear__');
  const [turfScope, setTurfScope] = useState<'tile' | 'radius1' | 'district'>('tile');
  const [npcSearch, setNpcSearch] = useState('');
  const [npcTargetSectors, setNpcTargetSectors] = useState<Record<string, RegionSectorKey>>({});

  // Region state
  const [forceCheckpointOnJump, setForceCheckpointOnJump] = useState(false);

  // World / Prison state
  const [prisonMonths, setPrisonMonths] = useState(12);

  // Save inspector state
  const [saveSection, setSaveSection] = useState<'full' | 'player' | 'city' | 'gangs' | 'npcs' | 'cooldowns'>('player');
  const [rawPaste, setRawPaste] = useState('');
  const [rawError, setRawError] = useState<string | null>(null);

  const commit = (next: GameState, msg?: string) => {
    if (!autoUndoRef.current) {
      autoUndoRef.current = cloneGameState(state, { tiles: true });
      setHasAutoUndo(true);
    }
    onUpdateState(next);
    if (msg) onStatus(msg);
  };

  const handleSaveSnapshot = (slot: DevSnapshotSlot) => {
    const res = saveDevSnapshot(slot, state);
    if (res.ok && res.record) {
      setSnapshots(loadDevSnapshots());
      onStatus(`Saved Snapshot #${slot}: ${res.record.label}`);
    } else {
      onStatus(res.error ?? 'Could not save snapshot.');
    }
  };

  const handleRestoreSnapshot = (slot: DevSnapshotSlot) => {
    const rec = snapshots[slot];
    if (!rec) return onStatus(`Snapshot #${slot} is empty.`);
    onUpdateState(cloneGameState(rec.state, { tiles: true }));
    onStatus(`Restored Snapshot #${slot} (${rec.label}).`);
  };

  const handleDeleteSnapshot = (slot: DevSnapshotSlot) => {
    deleteDevSnapshot(slot);
    setSnapshots(loadDevSnapshots());
    onStatus(`Deleted Snapshot #${slot}.`);
  };

  const handleUndoFirstEdit = () => {
    if (!autoUndoRef.current) return;
    onUpdateState(autoUndoRef.current);
    autoUndoRef.current = null;
    setHasAutoUndo(false);
    onStatus('Restored state from before your first dev edit.');
  };

  const applyPreset = (preset: DevPlayerPreset) => {
    const res = devApplyPreset(state, preset);
    commit(res.state, res.msg);
    setConfirmKill(false);
  };

  const runNpc = (npcId: string, action: Parameters<typeof devUpdateNpc>[2]) => {
    const res = devUpdateNpc(state, npcId, action);
    commit(res.state, res.msg);
  };

  const telemetry = useMemo(() => computeDevTelemetry(state, selectedTileId), [state, selectedTileId]);

  const activeTile = useMemo(
    () =>
      (selectedTileId ? state.tiles.find((t) => t.id === selectedTileId) : undefined) ??
      state.tiles.find((t) => t.col === state.player.tileCol && t.row === state.player.tileRow),
    [state.tiles, selectedTileId, state.player.tileCol, state.player.tileRow]
  );

  const gangA = state.gangs.find((g) => g.id === gangAId) ?? state.gangs[0];
  const gangB = state.gangs.find((g) => g.id === gangBId) ?? state.gangs[1] ?? state.gangs[0];
  const pairTreaty = gangA && gangB && gangA.id !== gangB.id ? getPairTreaty(gangA, gangB.id) : null;

  const filteredNpcs = useMemo(() => {
    const q = npcSearch.trim().toLowerCase();
    return state.npcs
      .filter((n) => !q || n.name.toLowerCase().includes(q) || n.role.toLowerCase().includes(q))
      .slice(0, 18);
  }, [state.npcs, npcSearch]);

  const inspectorJson = useMemo(() => {
    const target =
      saveSection === 'full'
        ? state
        : saveSection === 'player'
          ? state.player
          : saveSection === 'city'
            ? state.city
            : saveSection === 'gangs'
              ? state.gangs
              : saveSection === 'npcs'
                ? state.npcs
                : state.eventCooldowns;
    return JSON.stringify(target, null, 2);
  }, [state, saveSection]);

  const p = state.player;

  return (
    <div className="space-y-4">
      {/* PINNED SNAPSHOT SAFETY BAR */}
      <div className="space-y-2 border border-[#d6a754]/50 bg-[#17130d] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-[#d6a754]" />
            <span className="text-[11px] font-semibold text-[#ecebe4]">Snapshot Safety</span>
            <span className="text-[10px] text-[#9896a3]">
              (stored outside main autosave)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {hasAutoUndo && (
              <button
                type="button"
                onClick={handleUndoFirstEdit}
                className="flex h-7 items-center gap-1 border border-[#4a7ba7] bg-[#121c26] px-2 text-[10px] font-semibold text-[#6fa2d4]"
              >
                <RotateCcw className="h-3 w-3" /> Undo First Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSaveSnapshot(activeSlot)}
              className="flex h-7 items-center gap-1 border border-[#d6a754] bg-[#211a10] px-2 text-[10px] font-semibold text-[#d6a754]"
            >
              <Save className="h-3 w-3" /> Save Slot #{activeSlot}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {SLOTS.map((slot) => {
            const rec = snapshots[slot];
            const isSel = activeSlot === slot;
            return (
              <div
                key={slot}
                onClick={() => setActiveSlot(slot)}
                className={`cursor-pointer border p-2 ${
                  isSel ? 'border-[#d6a754] bg-[#111115]' : 'border-[#262632] bg-[#0a0a0c]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-[#ecebe4]">Slot #{slot}</span>
                  {rec && (
                    <span className="text-[9px] tabular-nums text-[#9896a3]">
                      {(rec.sizeBytes / 1024).toFixed(0)} KB
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-[#9896a3]">
                  {rec ? rec.label : 'Empty'}
                </div>
                {rec && (
                  <div className="mt-1.5 flex gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRestoreSnapshot(slot);
                      }}
                      className="h-6 flex-1 border border-[#2e8b57] bg-[#132118] text-[9px] font-semibold text-[#4fb477]"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSnapshot(slot);
                      }}
                      className="flex h-6 w-6 items-center justify-center border border-[#262632] bg-[#18181f] text-[#9896a3] hover:text-[#f0a3a3]"
                      title="Delete snapshot"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 9-SUITE SUB-TAB BAR */}
      <div className="grid grid-cols-3 gap-1 sm:grid-cols-5 lg:grid-cols-9">
        {(
          [
            { id: 'player', label: 'Player', Icon: Zap },
            { id: 'spawner', label: 'Spawner', Icon: Sparkles },
            { id: 'gangs', label: 'Gangs', Icon: Users },
            { id: 'world', label: 'World', Icon: MapPin },
            { id: 'region', label: 'Region', Icon: Compass },
            { id: 'assets', label: 'Assets', Icon: Layers },
            { id: 'hair', label: 'Style Studio', Icon: Scissors },
            { id: 'save', label: 'Save', Icon: Database },
            { id: 'telemetry', label: 'Telemetry', Icon: Activity },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`flex items-center justify-center gap-1 whitespace-nowrap ${subBtn(subTab === id)}`}
          >
            <Icon className="h-3 w-3 shrink-0" />
            {label}
          </button>
        ))}
      </div>

      {/* ===================== SUB-TAB: PLAYER & BUFFS ===================== */}
      {subTab === 'player' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => commit(devPatchPlayer(state, { cash: p.cash + 10000 }), '+$10,000 cash')} className={chipBtn}>
              +$10k Cash
            </button>
            <button type="button" onClick={() => applyPreset('full_heal')} className={chipBtn}>
              Full Heal
            </button>
            <button type="button" onClick={() => applyPreset('zero_heat')} className={chipBtn}>
              Zero Heat
            </button>
            <button type="button" onClick={() => applyPreset('max_skills')} className={chipBtn}>
              Max Skills
            </button>
            <button type="button" onClick={() => applyPreset('luck_shield')} className={chipBtn}>
              {p.scannerActiveTurn === state.turn ? 'Shield ON (toggle)' : '1m Luck Shield'}
            </button>
            <button type="button" onClick={() => applyPreset('clear_cooldowns')} className={chipBtn}>
              Clear Cooldowns
            </button>
            <button type="button" onClick={() => applyPreset('broke')} className={chipBtn}>
              Broke Preset
            </button>
            <button type="button" onClick={() => applyPreset('mid_tier')} className={chipBtn}>
              Mid-Tier Preset
            </button>
            <button type="button" onClick={() => applyPreset('kingpin')} className={chipBtn}>
              Kingpin Preset
            </button>
            {!confirmKill ? (
              <button
                type="button"
                onClick={() => setConfirmKill(true)}
                className="h-7 border border-[#b23a3a]/70 bg-[#241313] px-2 text-[10px] font-medium text-[#f0a3a3]"
              >
                Kill Player
              </button>
            ) : (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('kill_player');
                    onCloseAfterSpawn();
                  }}
                  className="h-7 border border-[#b23a3a] bg-[#b23a3a] px-2 text-[10px] font-semibold text-[#ecebe4]"
                >
                  Confirm Kill
                </button>
                <button type="button" onClick={() => setConfirmKill(false)} className={chipBtn}>
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(
              [
                ['cash', 'Cash ($)', p.cash, 500],
                ['bank', 'Bank ($)', p.bank, 500],
                ['hp', 'HP', p.hp, 1],
                ['maxHp', 'Max HP', p.maxHp, 5],
                ['food', 'Food', p.food, 1],
                ['stress', 'Stress', p.stress, 1],
                ['fresh', 'Fresh', p.fresh, 1],
                ['heat', 'Heat', p.heat, 1],
                ['clout', 'Clout', p.clout, 5],
                ['karma', 'Karma', p.karma, 5],
              ] as const
            ).map(([key, label, value, step]) => (
              <label key={key} className="space-y-1 border border-[#262632] bg-[#0a0a0c] p-2">
                <span className="block text-[10px] text-[#9896a3]">{label}</span>
                <input
                  type="number"
                  step={step}
                  value={Math.round(value)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) commit(devPatchPlayer(state, { [key]: v }));
                  }}
                  className="h-7 w-full border border-[#262632] bg-[#111115] px-1.5 text-[11px] tabular-nums text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-[#262632] pt-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Skills (0–100)</h4>
              {SKILL_KEYS.map((sk) => {
                const v = Math.round(p.skills?.[sk] ?? 0);
                return (
                  <div key={sk} className="flex items-center gap-2 text-[10px]">
                    <span className="w-16 capitalize text-[#9896a3]">{sk}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={v}
                      onChange={(e) => commit(devSetSkill(state, sk, Number(e.target.value)))}
                      className="flex-1 accent-[#d6a754]"
                    />
                    <span className="w-7 text-right tabular-nums text-[#ecebe4]">{v}</span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Body &amp; Fatigue (0–100)</h4>
              {MUSCLE_GROUPS.map((m) => {
                const v = Math.round(p.body?.[m] ?? 0);
                return (
                  <div key={m} className="flex items-center gap-2 text-[10px]">
                    <span className="w-16 capitalize text-[#9896a3]">{m}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={v}
                      onChange={(e) => commit(devSetMuscle(state, m, Number(e.target.value)))}
                      className={`flex-1 ${m === 'fatigue' ? 'accent-[#d96363]' : 'accent-[#4fb477]'}`}
                    />
                    <span className="w-7 text-right tabular-nums text-[#ecebe4]">{v}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================== SUB-TAB: SPAWNER ===================== */}
      {subTab === 'spawner' && (
        <div className="space-y-4">
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Street Encounter Spawner (8 Rare + 8 Classic)</h4>
            <div className="flex flex-wrap gap-2">
              <select
                value={selectedEncounter}
                onChange={(e) => setSelectedEncounter(e.target.value as StreetEncounter['kind'])}
                className="h-9 min-w-[210px] flex-1 border border-[#262632] bg-[#111115] px-2 text-xs text-[#ecebe4]"
              >
                <optgroup label="Rare Humorous Encounters">
                  {DEV_ENCOUNTERS.filter((e) => e.group === 'rare').map((e) => (
                    <option key={e.kind} value={e.kind}>
                      {e.label} {e.gateNote ? `(${e.gateNote})` : ''}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Classic Street Encounters">
                  {DEV_ENCOUNTERS.filter((e) => e.group === 'classic').map((e) => (
                    <option key={e.kind} value={e.kind}>
                      {e.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              <button
                type="button"
                onClick={() => {
                  const res = devSpawnEncounter(state, selectedEncounter);
                  commit(res.state, res.msg);
                  onCloseAfterSpawn();
                }}
                className="h-9 border border-[#d6a754] bg-[#211a10] px-4 text-xs font-semibold text-[#ecebe4]"
              >
                Spawn Now
              </button>
            </div>
            <p className="text-[10px] text-[#9896a3]">
              Spawning bypasses natural RNG and cooldowns and closes Settings so the card appears immediately.
            </p>
          </section>

          <section className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                const res = devSpawnAmbush(state, activeTile?.id);
                commit(res.state, res.msg);
                onCloseAfterSpawn();
              }}
              className="flex h-10 items-center justify-center gap-1.5 border border-[#b23a3a] bg-[#241313] text-xs font-semibold text-[#f0a3a3]"
            >
              <Flame className="h-3.5 w-3.5" /> Spawn Corner Ambush
            </button>
            <button
              type="button"
              onClick={() => {
                const res = devForceAutoEvent(state);
                if (res.ok) {
                  commit(res.state, res.msg);
                  onCloseAfterSpawn();
                } else {
                  onStatus(res.msg);
                }
              }}
              className="flex h-10 items-center justify-center gap-1.5 border border-[#4a7ba7] bg-[#121c26] text-xs font-semibold text-[#6fa2d4]"
            >
              <Sparkles className="h-3.5 w-3.5" /> Force Auto-Event Roll
            </button>
          </section>

          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">City Crises &amp; Chaos</h4>
              <span className="text-[10px] tabular-nums text-[#d6a754]">
                Chaos {Math.round(state.city.chaosScore ?? 0)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(state.city.chaosScore ?? 0)}
              onChange={(e) => commit(devSetChaosScore(state, Number(e.target.value)))}
              className="w-full accent-[#d6a754]"
            />
            {onTriggerCrisis && (
              <div className="flex flex-wrap gap-1.5">
                {(['blackout', 'crackdown', 'riot', 'armageddon'] as CityCrisisKind[]).map((ck) => (
                  <button
                    key={ck}
                    type="button"
                    onClick={() => onTriggerCrisis(ck)}
                    className={`h-8 whitespace-nowrap border px-2.5 text-[10px] font-semibold ${
                      state.city.activeCrisis?.kind === ck
                        ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#18181f] text-[#9896a3] hover:text-[#ecebe4]'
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
                    className={`h-8 whitespace-nowrap border px-2.5 text-[10px] font-semibold ${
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
                    className="h-8 whitespace-nowrap border border-[#2e8b57] bg-[#132118] px-2.5 text-[10px] font-semibold text-[#4fb477]"
                  >
                    Clear Crisis
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Cataclysm Lifecycle &amp; Story Events</h4>
              <span className="text-[10px] tabular-nums text-[#9896a3]">
                {telemetry.cataclysms.enabled ? 'Plugin On' : 'Plugin Off'} · Turn {state.turn}/12 · CD{' '}
                {telemetry.cataclysms.cooldownTurnsLeft}t
                {telemetry.cataclysms.worldExtinct ? ' · EXTINCT' : ''}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => commit(devResetCataclysmCooldown(state), 'Cataclysm cooldown reset.')}
                className={chipBtn}
              >
                Reset Cooldown
              </button>
              <button
                type="button"
                onClick={() => commit(devClearExtinction(state), 'Cleared extinction flag & revived player.')}
                className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] font-medium text-[#4fb477] hover:text-[#ecebe4]"
              >
                Clear Extinction
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <select
                value={selectedCataclysmEvent}
                onChange={(e) => setSelectedCataclysmEvent(e.target.value as DevCataclysmEventTemplateId)}
                className="h-8 min-w-[200px] flex-1 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4]"
              >
                {DEV_CATACLYSM_EVENTS.map((ev) => (
                  <option key={ev.templateId} value={ev.templateId}>
                    [{ev.crisisLabel}] {ev.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const res = devSpawnCataclysmEvent(state, selectedCataclysmEvent);
                  commit(res.state, res.msg);
                  onCloseAfterSpawn();
                }}
                className="h-8 whitespace-nowrap border border-[#b23a3a] bg-[#241114] px-3 text-[11px] font-semibold text-[#f0a3a3] hover:text-[#ecebe4]"
              >
                Spawn Event
              </button>
            </div>
          </section>

          <button
            type="button"
            onClick={() => applyPreset('clear_cooldowns')}
            className="h-9 w-full border border-[#262632] bg-[#18181f] text-xs font-medium text-[#d8d4c8] hover:border-[#d6a754]"
          >
            Clear All Event Cooldowns, Ambush Cooldown &amp; Monthly Action Caps
          </button>
        </div>
      )}

      {/* ===================== SUB-TAB: GANGS, TURF & NPCs ===================== */}
      {subTab === 'gangs' && (
        <div className="space-y-4">
          {/* Gang stats */}
          {gangA && (
            <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Gang Stats &amp; Pair Treaty</h4>
                <select
                  value={gangA.id}
                  onChange={(e) => setGangAId(e.target.value)}
                  className="h-7 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4]"
                >
                  {state.gangs.map((g) => (
                    <option key={g.id} value={g.id}>
                      [{g.tag}] {g.name} {!g.isActive ? '(wiped)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <label className="space-y-0.5 text-[10px] text-[#9896a3]">
                  Treasury ($)
                  <input
                    type="number"
                    step={500}
                    value={Math.round(gangA.treasury)}
                    onChange={(e) => commit(devUpdateGang(state, gangA.id, { treasury: Number(e.target.value) }))}
                    className="h-7 w-full border border-[#262632] bg-[#111115] px-1.5 text-[11px] tabular-nums text-[#ecebe4]"
                  />
                </label>
                <label className="space-y-0.5 text-[10px] text-[#9896a3]">
                  Relation (-100..100)
                  <input
                    type="number"
                    value={Math.round(gangA.relation)}
                    onChange={(e) => commit(devUpdateGang(state, gangA.id, { relation: Number(e.target.value) }))}
                    className="h-7 w-full border border-[#262632] bg-[#111115] px-1.5 text-[11px] tabular-nums text-[#ecebe4]"
                  />
                </label>
                <label className="space-y-0.5 text-[10px] text-[#9896a3]">
                  Heat (0..100)
                  <input
                    type="number"
                    value={Math.round(gangA.heat)}
                    onChange={(e) => commit(devUpdateGang(state, gangA.id, { heat: Number(e.target.value) }))}
                    className="h-7 w-full border border-[#262632] bg-[#111115] px-1.5 text-[11px] tabular-nums text-[#ecebe4]"
                  />
                </label>
                <label className="space-y-0.5 text-[10px] text-[#9896a3]">
                  Strength (0..100)
                  <input
                    type="number"
                    value={Math.round(gangA.strength)}
                    onChange={(e) => commit(devUpdateGang(state, gangA.id, { strength: Number(e.target.value) }))}
                    className="h-7 w-full border border-[#262632] bg-[#111115] px-1.5 text-[11px] tabular-nums text-[#ecebe4]"
                  />
                </label>
              </div>

              {/* Symmetric Pair Treaty */}
              <div className="space-y-1.5 border-t border-[#262632] pt-2">
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#9896a3]">
                  <span>{gangA.tag} ↔</span>
                  <select
                    value={gangB?.id ?? ''}
                    onChange={(e) => setGangBId(e.target.value)}
                    className="h-7 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4]"
                  >
                    {state.gangs
                      .filter((g) => g.id !== gangA.id)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          [{g.tag}] {g.name}
                        </option>
                      ))}
                  </select>
                  {pairTreaty && (
                    <span className="uppercase text-[#d6a754]">Now: {pairTreaty.status}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {TREATY_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={!gangB || gangA.id === gangB.id}
                      onClick={() => {
                        if (!gangB) return;
                        const res = devSetGangTreaty(state, gangA.id, gangB.id, st);
                        commit(res.state, res.msg);
                      }}
                      className={`h-7 border px-2 text-[10px] font-semibold capitalize ${
                        pairTreaty?.status === st
                          ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                          : 'border-[#262632] bg-[#18181f] text-[#9896a3] hover:text-[#ecebe4]'
                      } disabled:opacity-40`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Turf Painter */}
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <h4 className="text-[11px] font-semibold text-[#d8d4c8]">
              Turf Painter (target: {activeTile?.label ?? 'none'})
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={turfGangId}
                onChange={(e) => setTurfGangId(e.target.value)}
                className="h-8 flex-1 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4]"
              >
                {state.gangs.map((g) => (
                  <option key={g.id} value={g.id}>
                    [{g.tag}] {g.name}
                  </option>
                ))}
                <option value="__clear__">Unclaimed (Clear Turf)</option>
              </select>
              <select
                value={turfScope}
                onChange={(e) => setTurfScope(e.target.value as 'tile' | 'radius1' | 'district')}
                className="h-8 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4]"
              >
                <option value="tile">Single Tile</option>
                <option value="radius1">3×3 Block</option>
                <option value="district">Whole District</option>
              </select>
              <button
                type="button"
                disabled={!activeTile}
                onClick={() => {
                  if (!activeTile) return;
                  const res = devPaintTurf(state, activeTile.id, turfGangId === '__clear__' ? null : turfGangId, turfScope);
                  commit(res.state, res.msg);
                }}
                className="h-8 border border-[#d6a754] bg-[#211a10] px-3 text-[11px] font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                Paint
              </button>
            </div>
          </section>

          {/* NPC Editor */}
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">NPC Quick Editor ({state.npcs.length})</h4>
              <input
                type="text"
                value={npcSearch}
                onChange={(e) => setNpcSearch(e.target.value)}
                placeholder="Search name/role..."
                className="h-7 w-44 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#ecebe4] placeholder-[#595763]"
              />
            </div>
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {filteredNpcs.map((n) => {
                const regionOn = isRegionActive(state);
                const npcSecKey = getNpcSectorKey(n);
                const npcSecName = regionOn ? getSectorDisplayName(state, npcSecKey) : '';
                const landSectors =
                  regionOn && state.region
                    ? REGION_SLOTS.map((sl) => state.region!.sectors[sl.key]).filter(
                        (sec) => sec && !isWaterSector(sec)
                      )
                    : [];
                const targetKey = npcTargetSectors[n.id] ?? landSectors[0]?.key ?? npcSecKey;
                const monthsLeft =
                  n.travelState && n.travelState.kind === 'visiting'
                    ? Math.max(0, n.travelState.returnTurn - state.turn)
                    : 0;
                return (
                  <div key={n.id} className="border border-[#262632] bg-[#111115] p-2">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      <div>
                        <span className="font-semibold text-[#ecebe4]">{n.name}</span>{' '}
                        <span className="text-[#9896a3]">({n.role})</span>
                        {regionOn && (
                          <span className="text-[#6fa2d4]">
                            {' '}
                            · {npcSecName}
                            {n.travelState ? ` (visiting ${monthsLeft}m)` : ''}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2 tabular-nums text-[#9896a3]">
                        <span>bond {n.bond}</span>
                        <span>grudge {n.grudge}</span>
                        {!n.alive && <span className="text-[#d96363]">DEAD</span>}
                        {n.inPrison && <span className="text-[#d6a754]">JAIL</span>}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <button type="button" onClick={() => runNpc(n.id, 'bond_up')} className={chipBtn}>+25 Bond</button>
                      <button type="button" onClick={() => runNpc(n.id, 'bond_down')} className={chipBtn}>-25 Bond</button>
                      <button type="button" onClick={() => runNpc(n.id, 'clear_grudge')} className={chipBtn}>Clear Grudge</button>
                      <button type="button" onClick={() => runNpc(n.id, 'blood_grudge')} className={chipBtn}>Blood</button>
                      <button type="button" onClick={() => runNpc(n.id, 'recruit_crew')} className={chipBtn}>To Crew</button>
                      {n.inPrison ? (
                        <button type="button" onClick={() => runNpc(n.id, 'release')} className={chipBtn}>Release</button>
                      ) : (
                        <button type="button" onClick={() => runNpc(n.id, 'jail')} className={chipBtn}>Jail</button>
                      )}
                      {!n.alive ? (
                        <button type="button" onClick={() => runNpc(n.id, 'revive')} className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]">Revive</button>
                      ) : (
                        <button type="button" onClick={() => runNpc(n.id, 'kill')} className="h-7 border border-[#b23a3a]/70 bg-[#241313] px-2 text-[10px] text-[#f0a3a3]">Kill</button>
                      )}
                    </div>
                    {regionOn && landSectors.length > 0 && n.alive && !n.inPrison && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-[#262632] pt-1.5">
                        <select
                          value={targetKey}
                          onChange={(e) =>
                            setNpcTargetSectors((prev) => ({
                              ...prev,
                              [n.id]: e.target.value as RegionSectorKey,
                            }))
                          }
                          className="h-7 border border-[#262632] bg-[#0a0a0c] px-1.5 text-[10px] text-[#ecebe4]"
                        >
                          {landSectors.map((sec) => (
                            <option key={sec.key} value={sec.key}>
                              {sec.name} ({sec.key})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const res = devMoveNpcCity(state, n.id, targetKey, true);
                            if (res.ok) commit(res.state, res.msg);
                            else onStatus(res.msg);
                          }}
                          className={chipBtn}
                        >
                          Move
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = devMoveNpcCity(state, n.id, targetKey, false);
                            if (res.ok) commit(res.state, res.msg);
                            else onStatus(res.msg);
                          }}
                          className={chipBtn}
                        >
                          Visit 2m
                        </button>
                        {n.travelState && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = devClearNpcTravel(state, n.id);
                              if (res.ok) commit(res.state, res.msg);
                              else onStatus(res.msg);
                            }}
                            className={chipBtn}
                          >
                            Clear Travel
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ===================== SUB-TAB: WORLD, TIME, TELEPORT & JUSTICE ===================== */}
      {subTab === 'world' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Time of Day</h4>
              <div className="grid grid-cols-3 gap-1">
                {(['day', 'dusk', 'night'] as const).map((tod) => (
                  <button
                    key={tod}
                    type="button"
                    onClick={() => commit(devSetTimeOfDay(state, tod), `Time set to ${tod}.`)}
                    className={`capitalize ${subBtn(state.city.timeOfDay === tod)}`}
                  >
                    {tod}
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Fast-Forward Turns</h4>
              <div className="grid grid-cols-3 gap-1">
                {[1, 6, 12].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => commit(devAdvanceMonths(state, m), `Advanced +${m} month${m === 1 ? '' : 's'}.`)}
                    className={chipBtn}
                  >
                    +{m} Mo
                  </button>
                ))}
              </div>
            </section>
          </div>

          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Teleport Player</h4>
            <div className="flex flex-wrap gap-1.5">
              {DEV_TELEPORT_TARGETS.map((tgt) => (
                <button
                  key={tgt.id}
                  type="button"
                  onClick={() => {
                    const res = devTeleportTo(state, tgt);
                    commit(res.state, res.msg);
                    if (res.tile) onFocusTile?.(res.tile.col, res.tile.row);
                  }}
                  className={chipBtn}
                >
                  {tgt.label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <h4 className="text-[11px] font-semibold text-[#d8d4c8]">
              Prison &amp; Court ({state.prison ? `${state.prison.monthsLeft}m left · solitary ${state.prison.solitaryMonths}m` : 'Free'})
            </h4>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={120}
                value={prisonMonths}
                onChange={(e) => setPrisonMonths(Math.max(1, Number(e.target.value) || 1))}
                className="h-7 w-16 border border-[#262632] bg-[#111115] px-1.5 text-[11px] tabular-nums text-[#ecebe4]"
              />
              <button
                type="button"
                onClick={() => {
                  commit(devSendToPrison(state, prisonMonths), `Sent to prison (${prisonMonths}m).`);
                  onCloseAfterSpawn();
                }}
                className="h-7 border border-[#b23a3a] bg-[#241313] px-2 text-[10px] text-[#f0a3a3]"
              >
                Send to Prison
              </button>
              {state.prison && (
                <>
                  <button type="button" onClick={() => commit(devAdjustSolitary(state, 2), 'Added 2m solitary.')} className={chipBtn}>
                    +2m Solitary
                  </button>
                  <button type="button" onClick={() => commit(devAdjustSolitary(state, 0), 'Cleared solitary.')} className={chipBtn}>
                    Clear Solitary
                  </button>
                  <button
                    type="button"
                    onClick={() => commit(devReleasePrison(state), 'Released clean from prison.')}
                    className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]"
                  >
                    Release Clean
                  </button>
                </>
              )}
              {p.wantedFugitive && (
                <button
                  type="button"
                  onClick={() => commit(devPatchPlayer(state, { wantedFugitive: false }), 'Cleared fugitive warrant.')}
                  className={chipBtn}
                >
                  Clear Warrant
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-[#262632] pt-2">
              {(['misdemeanor', 'weapons', 'felony', 'violent'] as PendingTrial['severity'][]).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => {
                    commit(devTriggerTrial(state, sev), `Triggered ${sev} trial.`);
                    onCloseAfterSpawn();
                  }}
                  className={`${chipBtn} capitalize`}
                >
                  Trial: {sev}
                </button>
              ))}
              {state.pendingTrial && (
                <button type="button" onClick={() => commit(devClearTrial(state), 'Cleared pending trial.')} className={chipBtn}>
                  Clear Trial
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ===================== SUB-TAB: SAVE INSPECTOR ===================== */}
      {subTab === 'save' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {(['player', 'city', 'gangs', 'npcs', 'cooldowns', 'full'] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSaveSection(sec)}
                  className={`capitalize ${subBtn(saveSection === sec)}`}
                >
                  {sec}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(inspectorJson);
                  onStatus(`Copied ${saveSection} JSON (${inspectorJson.length} chars).`);
                } catch {
                  onStatus('Clipboard blocked — select text inside inspector.');
                }
              }}
              className="flex h-8 items-center gap-1 border border-[#262632] bg-[#18181f] px-2.5 text-[10px] font-semibold text-[#ecebe4]"
            >
              <ClipboardCopy className="h-3 w-3" /> Copy ({(inspectorJson.length / 1024).toFixed(1)} KB)
            </button>
          </div>

          <textarea
            readOnly
            rows={9}
            value={inspectorJson}
            className="w-full resize-y border border-[#262632] bg-[#0a0a0c] p-2.5 font-mono text-[10px] text-[#9896a3] focus:outline-none"
          />

          <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5">
            <span className="text-[11px] font-semibold text-[#d8d4c8]">Apply Full Raw Save JSON</span>
            <textarea
              rows={3}
              value={rawPaste}
              onChange={(e) => {
                setRawPaste(e.target.value);
                setRawError(null);
              }}
              placeholder="Paste full exported GameState JSON here..."
              className="w-full resize-y border border-[#262632] bg-[#111115] p-2 font-mono text-[10px] text-[#ecebe4] placeholder-[#595763]"
            />
            {rawError && <p className="text-[10px] text-[#f0a3a3]">{rawError}</p>}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = devValidateAndParseState(rawPaste);
                  if (res.ok) {
                    commit(res.state, 'Applied raw save JSON.');
                    setRawPaste('');
                  } else {
                    setRawError(res.error);
                  }
                }}
                className="h-8 border border-[#d6a754] bg-[#211a10] px-3 text-[10px] font-semibold text-[#ecebe4]"
              >
                Validate &amp; Apply
              </button>
              {!confirmWipe ? (
                <button
                  type="button"
                  onClick={() => setConfirmWipe(true)}
                  className="h-8 border border-[#b23a3a] bg-[#241313] px-3 text-[10px] font-semibold text-[#f0a3a3]"
                >
                  Wipe &amp; New City
                </button>
              ) : (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onWipeNewCity();
                      setConfirmWipe(false);
                      onCloseAfterSpawn();
                    }}
                    className="h-8 border border-[#b23a3a] bg-[#b23a3a] px-3 text-[10px] font-semibold text-[#ecebe4]"
                  >
                    Confirm Wipe
                  </button>
                  <button type="button" onClick={() => setConfirmWipe(false)} className={chipBtn}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== SUB-TAB: REGION, BOATS & CARGO ===================== */}
      {subTab === 'region' && (() => {
        const regionOn = isRegionActive(state);
        const activeKey = getActiveSectorKey(state);
        const boats = state.player.boats ?? [];
        const cargoUsed = getPlayerCargoUsed(state);
        const cargoCap = getPlayerCargoCapacity(state);

        if (!regionOn) {
          return (
            <section className="space-y-3 border border-[#262632] bg-[#0a0a0c] p-4 text-center">
              <h4 className="text-xs font-semibold text-[#ecebe4]">Neighboring Region Plugin is Off</h4>
              <p className="mx-auto max-w-md text-[11px] text-[#9896a3]">
                Enable the Neighboring Region plugin to inspect the 3×3 sector grid, jump cities, force border checkpoints, grant boats, and move NPCs across cities.
              </p>
              <button
                type="button"
                onClick={() => commit(devToggleRegionPlugin(state, true), 'Enabled Neighboring Region plugin.')}
                className="h-9 border border-[#4fb477] bg-[#132118] px-4 text-xs font-semibold text-[#4fb477] hover:text-[#ecebe4]"
              >
                Enable Neighboring Region
              </button>
            </section>
          );
        }

        const region = state.region;
        return (
          <div className="space-y-4">
            {/* 3x3 Sector Grid */}
            <section className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-[11px] font-semibold text-[#d8d4c8]">
                    3×3 Sector Grid · Active: {getSectorDisplayName(state, activeKey)} ({activeKey})
                  </h4>
                  <p className="text-[10px] text-[#9896a3]">Click any land sector to travel immediately.</p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-[#d8d4c8]">
                    <input
                      type="checkbox"
                      checked={forceCheckpointOnJump}
                      onChange={(e) => setForceCheckpointOnJump(e.target.checked)}
                      className="accent-[#d6a754]"
                    />
                    Force Checkpoint
                  </label>
                  <button
                    type="button"
                    onClick={() => commit(devToggleRegionPlugin(state, false), 'Disabled Neighboring Region plugin.')}
                    className="h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#9896a3] hover:text-[#f0a3a3]"
                  >
                    Turn Off
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {REGION_SLOTS.map((slot) => {
                  const sec = region?.sectors[slot.key];
                  const water = sec ? isWaterSector(sec) : false;
                  const isActive = slot.key === activeKey;
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      disabled={!sec || water || (isActive && !forceCheckpointOnJump)}
                      onClick={() => {
                        const res = devTravelToSector(state, slot.key, forceCheckpointOnJump);
                        if (res.ok) {
                          commit(res.state, res.msg);
                          if (forceCheckpointOnJump) onCloseAfterSpawn();
                        } else {
                          onStatus(res.msg);
                        }
                      }}
                      className={`min-h-[54px] border p-2 text-left transition-colors ${
                        isActive
                          ? 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                          : water
                            ? 'cursor-not-allowed border-[#1e2a38] bg-[#0d141d] text-[#5e7894]'
                            : 'border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d6a754]'
                      } disabled:opacity-65`}
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-mono font-semibold">{slot.key}</span>
                        <span className="text-[9px] uppercase text-[#9896a3]">
                          {isActive ? 'Here' : sec?.kind ?? '-'}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[11px] font-medium">
                        {sec?.name ?? slot.key}
                      </div>
                    </button>
                  );
                })}
              </div>

              {state.pendingCheckpoint && (
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[#d6a754] bg-[#211a10] px-2.5 py-2 text-[10px]">
                  <span className="text-[#ecebe4]">
                    Pending checkpoint: {state.pendingCheckpoint.location} ({state.pendingCheckpoint.severity})
                  </span>
                  <button
                    type="button"
                    onClick={() => commit(devClearCheckpoint(state), 'Cleared pending checkpoint.')}
                    className="h-6 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] font-semibold text-[#4fb477]"
                  >
                    Clear Checkpoint
                  </button>
                </div>
              )}
            </section>

            {/* Geography & Procedural Rail Controls */}
            <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Geography & Rail</h4>
                <span className="text-[10px] text-[#9896a3] tabular-nums">
                  {regionHasWater(state) ? 'Watered cluster' : 'Landlocked (0 water)'}
                  {' · '}
                  {state.city.railLine
                    ? `${state.city.railLine.name ?? 'Rail'} (${state.city.railLine.kind}${state.city.railLine.shape ? ` · ${state.city.railLine.shape.replace('_', '-')}` : ''}${state.city.railLine.stops?.length ? ` · ${state.city.railLine.stops.length} stops` : ''})`
                    : 'No rail line'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const res = devForceLandlockedCluster(state);
                    commit(res.state, res.msg);
                  }}
                  className={chipBtn}
                >
                  Force Landlocked Cluster
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = devRerollActiveCityDry(state);
                    commit(res.state, res.msg);
                  }}
                  className={chipBtn}
                >
                  Reroll Active City Dry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = devToggleActiveRail(state, 'on');
                    commit(res.state, res.msg);
                  }}
                  className={chipBtn}
                >
                  Rail On
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = devToggleActiveRail(state, 'off');
                    commit(res.state, res.msg);
                  }}
                  className={chipBtn}
                >
                  Rail Off
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = devToggleActiveRail(state, 'reroll');
                    commit(res.state, res.msg);
                  }}
                  className={chipBtn}
                >
                  Reroll Rail
                </button>
                {onSendTrain && state.city.railLine && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendTrain();
                      onStatus('Dispatched train onto active rail line.');
                      onCloseAfterSpawn();
                    }}
                    className="h-7 border border-[#d6a754] bg-[#211a10] px-2 text-[10px] font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
                  >
                    Send Train Now
                  </button>
                )}
              </div>
            </section>

            {/* Watercraft / Boats */}
            <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-semibold text-[#d8d4c8]">
                  Watercraft ({boats.length} owned){!regionHasWater(state) ? ' · inland cluster' : ''}
                </h4>
                <span className="text-[10px] text-[#9896a3]">Grant skips cash cost</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {REGION_BOAT_CATALOG.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      const res = devGrantBoat(state, b.id);
                      if (res.ok) commit(res.state, res.msg);
                      else onStatus(res.msg);
                    }}
                    className={chipBtn}
                  >
                    + {b.name} (+{b.cargoBonus})
                  </button>
                ))}
              </div>
              {boats.length > 0 && (
                <div className="space-y-1 border-t border-[#262632] pt-2">
                  {boats.map((b) => {
                    const isActiveBoat = state.player.activeBoatId === b.id;
                    return (
                      <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#111115] px-2 py-1.5 text-[10px]">
                        <span className="text-[#ecebe4]">
                          {b.name} · +{b.cargoBonus} cargo · cond {b.condition}%
                          {isActiveBoat ? ' · Active' : ''}
                        </span>
                        <div className="flex gap-1">
                          {!isActiveBoat && (
                            <button
                              type="button"
                              onClick={() => commit(devSwitchBoat(state, b.id), `Switched to ${b.name}.`)}
                              className={chipBtn}
                            >
                              Switch
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const res = devSellBoat(state, b.id);
                              if (res.ok) commit(res.state, res.msg);
                              else onStatus(res.msg);
                            }}
                            className="h-7 border border-[#b23a3a]/70 bg-[#241313] px-2 text-[10px] text-[#f0a3a3]"
                          >
                            Sell
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Commodity Cargo */}
            <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Cargo Manifest</h4>
                <span className="text-[10px] tabular-nums text-[#d6a754]">
                  {cargoUsed} / {cargoCap} wt
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {REGION_COMMODITIES.map((c) => {
                  const qty = state.player.cargoManifest?.[c.id]?.qty ?? 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        const res = devAddCargo(state, c.id, 2);
                        if (res.ok) commit(res.state, res.msg);
                        else onStatus(res.msg);
                      }}
                      className={chipBtn}
                    >
                      +2 {c.shortName} ({qty})
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => commit(devClearCargo(state), 'Cleared cargo manifest.')}
                  className="h-7 border border-[#b23a3a]/70 bg-[#241313] px-2 text-[10px] text-[#f0a3a3]"
                >
                  Clear Cargo
                </button>
              </div>
            </section>
          </div>
        );
      })()}

      {/* ===================== SUB-TAB: LIVE TELEMETRY ===================== */}
      {subTab === 'telemetry' && (
        <div className="space-y-3">
          {/* Ambush Odds */}
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">
                Ambush Odds — {telemetry.tileLabel} ({telemetry.tileZone} · turf: {telemetry.tileOwnerTag})
              </h4>
              <span className={`text-sm font-semibold tabular-nums ${telemetry.ambush.chancePct >= 20 ? 'text-[#d96363]' : telemetry.ambush.chancePct > 0 ? 'text-[#d6a754]' : 'text-[#4fb477]'}`}>
                {telemetry.ambush.chancePct}%
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#18181f]">
              <div
                className={`h-full ${telemetry.ambush.chancePct >= 20 ? 'bg-[#d96363]' : telemetry.ambush.chancePct > 0 ? 'bg-[#d6a754]' : 'bg-[#4fb477]'}`}
                style={{ width: `${Math.min(100, telemetry.ambush.chancePct)}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#9896a3]">
              <span>Mode: <strong className="text-[#ecebe4]">{telemetry.ambush.mode}</strong></span>
              <span>Treaty: <strong className="text-[#ecebe4]">{telemetry.ambush.treatyStatus}</strong></span>
              <span>Cooldown: <strong className="text-[#ecebe4]">{telemetry.ambush.cooldownTurnsLeft}t</strong></span>
              {telemetry.ambush.estimatedToll > 0 && (
                <span>Est. Toll: <strong className="text-[#d6a754]">${telemetry.ambush.estimatedToll}</strong></span>
              )}
            </div>
            <p className="text-[10px] text-[#9896a3]">{telemetry.ambush.reason}</p>
          </section>

          {/* Economy Snapshot */}
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Net Worth', `$${telemetry.economy.netWorth.toLocaleString()}`],
              ['Monthly Net', `${telemetry.economy.monthlyNet >= 0 ? '+' : ''}$${telemetry.economy.monthlyNet.toLocaleString()}`],
              ['Months → Corner ($' + telemetry.economy.cornerStorePrice.toLocaleString() + ')', telemetry.economy.monthsToCorner === null ? '∞' : `${telemetry.economy.monthsToCorner}m`],
              ['Months → Mansion ($' + telemetry.economy.mansionPrice.toLocaleString() + ')', telemetry.economy.monthsToMansion === null ? '∞' : `${telemetry.economy.monthsToMansion}m`],
              ['Job Pay', `$${telemetry.economy.monthlyJobPay.toLocaleString()}/mo`],
              ['Rent Income', `$${telemetry.economy.monthlyRentIncome.toLocaleString()}/mo`],
              ['Racket Income', `$${telemetry.economy.monthlyRacketIncome.toLocaleString()}/mo`],
              ['Living Cost', `$${telemetry.economy.monthlyLivingCost.toLocaleString()}/mo`],
            ].map(([label, val]) => (
              <div key={label} className="border border-[#262632] bg-[#0a0a0c] p-2">
                <div className="text-[9px] text-[#9896a3]">{label}</div>
                <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#ecebe4]">{val}</div>
              </div>
            ))}
          </section>

          {/* Rare Encounter Pool */}
          <section className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
            <div className="flex items-center justify-between text-[11px]">
              <h4 className="font-semibold text-[#d8d4c8]">
                Rare Encounter Pool ({telemetry.encounters.timeOfDay} · {telemetry.encounters.rarePoolChancePct}% roll)
              </h4>
              <button type="button" onClick={() => applyPreset('clear_cooldowns')} className="text-[10px] text-[#d6a754] hover:underline">
                Reset Cooldowns
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {telemetry.encounters.eligibleRare.map((r) => (
                <div key={r.kind} className="flex items-center justify-between border border-[#262632] bg-[#111115] px-2 py-1 text-[10px]">
                  <span className={r.eligible ? 'text-[#ecebe4]' : 'text-[#6c6a76]'}>{r.label}</span>
                  <span className={r.eligible ? 'text-[#4fb477]' : 'text-[#9896a3]'}>
                    {r.cooldownLeft > 0 ? `CD ${r.cooldownLeft}t` : r.eligible ? `OK · ${r.gate}` : `Gated (${r.gate})`}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Cataclysm Readiness & Region Snapshot */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <section className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-3 text-[10px]">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Cataclysm Readiness</h4>
              <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums text-[#9896a3]">
                <span>Plugin: <strong className={telemetry.cataclysms.enabled ? 'text-[#4fb477]' : 'text-[#9896a3]'}>{telemetry.cataclysms.enabled ? 'On' : 'Off'}</strong></span>
                <span>Turn Gate: <strong className={telemetry.cataclysms.turnGateMet ? 'text-[#4fb477]' : 'text-[#d6a754]'}>{telemetry.cataclysms.turnGateMet ? 'Met' : `Need ${12 - state.turn}t`}</strong></span>
                <span>Cooldown: <strong className="text-[#ecebe4]">{telemetry.cataclysms.cooldownTurnsLeft}t</strong></span>
                <span>Active: <strong className="text-[#ecebe4]">{telemetry.cataclysms.activeKind ?? 'None'}</strong></span>
                <span>Chaos: <strong className="text-[#d6a754]">{telemetry.cataclysms.chaosPct}%</strong></span>
                {telemetry.cataclysms.worldExtinct && (
                  <span className="font-semibold text-[#d96363]">EXTINCT</span>
                )}
              </div>
            </section>

            <section className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-3 text-[10px]">
              <h4 className="text-[11px] font-semibold text-[#d8d4c8]">Region Snapshot</h4>
              <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums text-[#9896a3]">
                <span>Plugin: <strong className={telemetry.region.enabled ? 'text-[#4fb477]' : 'text-[#9896a3]'}>{telemetry.region.enabled ? 'On' : 'Off'}</strong></span>
                <span>Sector: <strong className="text-[#ecebe4]">{telemetry.region.activeSectorName} ({telemetry.region.activeSectorKey})</strong></span>
                <span>Boat: <strong className="text-[#ecebe4]">{telemetry.region.boatName ?? 'None'}</strong></span>
                <span>Cargo: <strong className="text-[#d6a754]">{telemetry.region.cargoUsed}/{telemetry.region.cargoCap}</strong></span>
                <span>Away NPCs: <strong className="text-[#ecebe4]">{telemetry.region.outOfCityNpcs}</strong></span>
                <span>Checkpoint: <strong className={telemetry.region.pendingCheckpoint ? 'text-[#d6a754]' : 'text-[#ecebe4]'}>{telemetry.region.pendingCheckpoint ? 'Pending' : 'Clear'}</strong></span>
              </div>
            </section>
          </div>

          {/* World Counts */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 border border-[#262632] bg-[#0a0a0c] px-3 py-2 text-[10px] tabular-nums text-[#9896a3]">
            <span>NPCs: <strong className="text-[#ecebe4]">{telemetry.world.aliveNpcs}</strong> alive / {telemetry.world.jailedNpcs} jail / {telemetry.world.deadNpcs} dead</span>
            <span>Gangs: <strong className="text-[#ecebe4]">{telemetry.world.activeGangs}</strong> active / {telemetry.world.wipedGangs} wiped</span>
            <span>Blood Wars: <strong className="text-[#d96363]">{telemetry.world.bloodWars}</strong></span>
            <span>Chaos: <strong className="text-[#d6a754]">{telemetry.world.chaosScore}%</strong></span>
            <span>Active CDs: <strong className="text-[#ecebe4]">{telemetry.world.cooldownCount}</strong></span>
          </div>
        </div>
      )}

      {/* ===================== SUB-TAB: ASSET VIEWER ===================== */}
      {subTab === 'assets' && (
        <Suspense
          fallback={
            <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-6 text-center text-[11px] text-[#9896a3]">
              Loading asset viewer...
            </div>
          }
        >
          <AssetViewerPanel state={state} onStatus={onStatus} />
        </Suspense>
      )}

      {/* ===================== SUB-TAB: 48x48 HAIR MAKER ===================== */}
      {subTab === 'hair' && (
        <Suspense
          fallback={
            <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-6 text-center text-[11px] text-[#9896a3]">
              Loading Style Studio...
            </div>
          }
        >
          <HairMakerPanel state={state} onUpdateState={commit} onStatus={onStatus} />
        </Suspense>
      )}
    </div>
  );
};
