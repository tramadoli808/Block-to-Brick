import { defaultBodyState, generateStreetEncounter } from './bodyAndEncounters';
import { isCataclysmsEnabled } from './cityCrises';
import {
  applyProceduralRailCorridor,
  generateProceduralCity,
  getFallbackHomeTileId,
  type GeographyArchetype,
} from './cityGenerator';
import { GRID_SIZE, JOBS } from './data';
import { advanceTurnState, createNpc } from './engine';
import { getPairTreaty, setPairTreaty } from './gangPolitics';
import { recordDeath } from './legacy';
import { computeMonthlyBills } from './lifeSim';
import { killNpc } from './mortality';
import { createPrisonState, finalizePrisonRelease } from './prisonAndCourt';
import {
  REGION_BOAT_CATALOG,
  REGION_COMMODITIES,
  REGION_PLUGIN_ID,
  buildRegionConnectors,
  ensureRegionState,
  extractEdgeRailCoords,
  finalizeSectorArrival,
  getActiveBoat,
  getActiveSectorKey,
  getIncomingEdgeRailHint,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getSectorDisplayName,
  isDryGeographyType,
  isRegionActive,
  isWaterSector,
  moveNpcToSector,
  planRegionRailNetwork,
  regionHasWater,
  sellBoat,
  setActiveBoat,
} from './region';
import { clamp, cloneGameState, createRng, uid } from './utils';
import { getGangTreatyStatus, rollAutoProgressionEvent } from './worldDrama';
import type {
  BoatRecord,
  CanonicalTreatyStatus,
  GameState,
  GangId,
  MuscleGroup,
  PendingAmbush,
  PendingEvent,
  PendingTrial,
  PoiType,
  RegionCommodityId,
  RegionSectorKey,
  SkillKey,
  StreetEncounter,
  Tile,
  ZoneType,
} from './types';

export const DEV_SNAPSHOT_STORAGE_KEY = 'block_to_brick_dev_snapshots_v1';

export type DevSnapshotSlot = 1 | 2 | 3;

export interface DevSnapshotRecord {
  slot: DevSnapshotSlot;
  label: string;
  savedAt: string;
  sizeBytes: number;
  state: GameState;
}

export interface DevEncounterMeta {
  kind: StreetEncounter['kind'];
  label: string;
  group: 'classic' | 'rare';
  gateNote?: string;
}

export const DEV_ENCOUNTERS: DevEncounterMeta[] = [
  { kind: 'godman_freeman', label: 'Godman Freeman', group: 'rare' },
  { kind: 'late_night_ufo', label: 'Late-Night UFO', group: 'rare', gateNote: 'night only' },
  { kind: 'bootleg_opus_plug', label: 'Bootleg Opus Plug', group: 'rare' },
  { kind: 'calisthenics_prophet', label: 'Calisthenics Prophet', group: 'rare', gateNote: 'park/gym/court' },
  { kind: 'calaveras_vampire', label: 'Calaveras Vampire', group: 'rare', gateNote: 'dusk/night' },
  { kind: 'corner_store_bigfoot', label: 'Corner Store Bigfoot', group: 'rare', gateNote: 'boosted at corner' },
  { kind: 'parked_car_philosophers', label: 'Parked Car Philosophers', group: 'rare' },
  { kind: 'invisible_designer', label: 'Invisible Designer Seller', group: 'rare' },
  { kind: 'granny', label: 'Elder Grocery Bags', group: 'classic' },
  { kind: 'cat_rescue', label: 'Stray Cat Rescue', group: 'classic' },
  { kind: 'fiend', label: 'Wired Regular', group: 'classic' },
  { kind: 'gang_check', label: 'Corner Gang Check', group: 'classic' },
  { kind: 'hustler', label: 'Trunk Hustler', group: 'classic' },
  { kind: 'lost_outsider', label: 'Lost Tourist', group: 'classic' },
  { kind: 'busker', label: 'Sidewalk Busker', group: 'classic' },
  { kind: 'stray_dog', label: 'Loose Pitbull', group: 'classic' },
];

export type DevTeleportTarget =
  | { id: string; label: string; kind: 'poi'; poi: PoiType }
  | { id: string; label: string; kind: 'zone'; zone: ZoneType }
  | { id: string; label: string; kind: 'home' };

export const DEV_TELEPORT_TARGETS: DevTeleportTarget[] = [
  { id: 'home', label: 'Home', kind: 'home' },
  { id: 'park', label: 'Park', kind: 'zone', zone: 'park' },
  { id: 'gym', label: 'Gym', kind: 'poi', poi: 'gym' },
  { id: 'corner', label: 'Corner Store', kind: 'poi', poi: 'corner' },
  { id: 'mansion', label: 'Mansion', kind: 'poi', poi: 'mansion' },
  { id: 'liquor', label: 'Liquor Store', kind: 'poi', poi: 'liquor' },
  { id: 'bar', label: 'Lounge / Bar', kind: 'poi', poi: 'bar' },
  { id: 'bank', label: 'Bank', kind: 'poi', poi: 'bank' },
  { id: 'courthouse', label: 'Courthouse', kind: 'poi', poi: 'courthouse' },
  { id: 'downtown', label: 'Downtown', kind: 'zone', zone: 'downtown' },
  { id: 'projects', label: 'Projects', kind: 'zone', zone: 'projects' },
  { id: 'hood', label: 'Hood', kind: 'zone', zone: 'hood' },
  { id: 'waterfront', label: 'Waterfront', kind: 'zone', zone: 'waterfront' },
  { id: 'suburbs', label: 'Suburbs', kind: 'zone', zone: 'suburbs' },
];

/* ============================================================================
   SNAPSHOT STORE (SEPARATE FROM MAIN AUTOSAVE)
   ============================================================================ */

export function loadDevSnapshots(): Partial<Record<DevSnapshotSlot, DevSnapshotRecord>> {
  try {
    const raw = localStorage.getItem(DEV_SNAPSHOT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<DevSnapshotSlot, DevSnapshotRecord>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDevSnapshot(
  slot: DevSnapshotSlot,
  state: GameState
): { ok: boolean; record?: DevSnapshotRecord; error?: string } {
  try {
    const all = loadDevSnapshots();
    const cloned = cloneGameState(state, { tiles: true });
    const tile = state.tiles.find((t) => t.col === state.player.tileCol && t.row === state.player.tileRow);
    const label = `T${state.turn} · $${Math.round(state.player.cash).toLocaleString()} · ${tile?.zone ?? 'city'}`;
    const sizeBytes = new Blob([JSON.stringify(cloned)]).size;
    const record: DevSnapshotRecord = {
      slot,
      label,
      savedAt: new Date().toISOString(),
      sizeBytes,
      state: cloned,
    };
    all[slot] = record;
    localStorage.setItem(DEV_SNAPSHOT_STORAGE_KEY, JSON.stringify(all));
    return { ok: true, record };
  } catch {
    return { ok: false, error: 'Snapshot storage full or blocked by browser.' };
  }
}

export function deleteDevSnapshot(slot: DevSnapshotSlot): void {
  try {
    const all = loadDevSnapshots();
    delete all[slot];
    localStorage.setItem(DEV_SNAPSHOT_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

/* ============================================================================
   PLAYER & BUFFS MUTATORS
   ============================================================================ */

export type DevPlayerPreset =
  | 'broke'
  | 'mid_tier'
  | 'kingpin'
  | 'full_heal'
  | 'zero_heat'
  | 'max_skills'
  | 'luck_shield'
  | 'clear_cooldowns'
  | 'kill_player';

export function devPatchPlayer(
  prev: GameState,
  patch: Partial<
    Pick<
      GameState['player'],
      'cash' | 'bank' | 'hp' | 'maxHp' | 'food' | 'stress' | 'fresh' | 'heat' | 'clout' | 'karma' | 'wantedFugitive'
    >
  >
): GameState {
  const next = cloneGameState(prev);
  const p = next.player;
  if (patch.maxHp !== undefined) p.maxHp = clamp(Math.round(patch.maxHp), 50, 200);
  if (patch.hp !== undefined) p.hp = clamp(Math.round(patch.hp), 1, p.maxHp);
  else p.hp = clamp(p.hp, 1, p.maxHp);
  if (patch.cash !== undefined && Number.isFinite(patch.cash)) p.cash = Math.max(0, Math.round(patch.cash));
  if (patch.bank !== undefined && Number.isFinite(patch.bank)) p.bank = Math.max(0, Math.round(patch.bank));
  if (patch.food !== undefined) p.food = clamp(Math.round(patch.food), 0, 100);
  if (patch.stress !== undefined) p.stress = clamp(Math.round(patch.stress), 0, 100);
  if (patch.fresh !== undefined) p.fresh = clamp(Math.round(patch.fresh), 0, 100);
  if (patch.heat !== undefined) p.heat = clamp(Math.round(patch.heat), 0, 100);
  if (patch.clout !== undefined && Number.isFinite(patch.clout)) p.clout = Math.max(0, Math.round(patch.clout));
  if (patch.karma !== undefined) p.karma = clamp(Math.round(patch.karma), -100, 100);
  if (patch.wantedFugitive !== undefined) p.wantedFugitive = patch.wantedFugitive;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  return next;
}

export function devSetSkill(prev: GameState, key: SkillKey, val: number): GameState {
  const next = cloneGameState(prev);
  if (!next.player.skills) {
    next.player.skills = { tech: 8, business: 8, music: 8, law: 5, street: 12 };
  }
  next.player.skills[key] = clamp(Math.round(val), 0, 100);
  return next;
}

export function devSetMuscle(prev: GameState, group: MuscleGroup | 'fatigue', val: number): GameState {
  const next = cloneGameState(prev);
  if (!next.player.body) next.player.body = defaultBodyState();
  const v = clamp(Math.round(val), 0, 100);
  if (group === 'fatigue') next.player.body.fatigue = v;
  else next.player.body[group] = v;
  return next;
}

export function devApplyPreset(prev: GameState, preset: DevPlayerPreset): { state: GameState; msg: string } {
  const next = cloneGameState(prev);
  const p = next.player;
  if (!p.body) p.body = defaultBodyState();
  if (!p.skills) p.skills = { tech: 8, business: 8, music: 8, law: 5, street: 12 };

  switch (preset) {
    case 'broke':
      p.cash = 150;
      p.bank = 0;
      return { state: next, msg: 'Preset: Broke ($150 cash, $0 bank).' };
    case 'mid_tier':
      p.cash = 15000;
      p.bank = 25000;
      p.clout = Math.max(p.clout, 60);
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      return { state: next, msg: 'Preset: Mid-Tier ($15k cash, $25k bank).' };
    case 'kingpin':
      p.cash = 75000;
      p.bank = 180000;
      p.clout = Math.max(p.clout, 220);
      p.fresh = 95;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      return { state: next, msg: 'Preset: Kingpin ($75k cash, $180k bank).' };
    case 'full_heal':
      p.hp = p.maxHp;
      p.food = 100;
      p.stress = 0;
      p.fresh = Math.max(p.fresh, 85);
      p.bruises = 0;
      p.injuries = [];
      p.conditions = [];
      p.body.fatigue = 0;
      return { state: next, msg: 'Fully healed vitals, injuries, conditions & fatigue.' };
    case 'zero_heat':
      p.heat = 0;
      p.wantedFugitive = false;
      p.recentCrimes = {};
      return { state: next, msg: 'Cleared heat, fugitive warrant & open crimes.' };
    case 'max_skills':
      p.skills = { tech: 100, business: 100, music: 100, law: 100, street: 100 };
      return { state: next, msg: 'All 5 skills set to 100.' };
    case 'luck_shield':
      p.scannerActiveTurn = p.scannerActiveTurn === next.turn ? undefined : next.turn;
      return {
        state: next,
        msg: p.scannerActiveTurn === next.turn ? '1m luck/ambush shield enabled.' : '1m luck/ambush shield cleared.',
      };
    case 'clear_cooldowns':
      next.eventCooldowns = {};
      next.turnActions = {};
      p.lastAmbushTurn = undefined;
      return { state: next, msg: 'Cleared event cooldowns, ambush cooldown & monthly action caps.' };
    case 'kill_player':
      p.hp = 0;
      p.dead = true;
      p.causeOfDeath = 'Dev console termination.';
      recordDeath(next);
      return { state: next, msg: 'Player marked deceased.' };
  }
}

/* ============================================================================
   SPAWNER (ENCOUNTERS, EVENTS, AMBUSHES, CRISES)
   ============================================================================ */

export function devSpawnEncounter(
  prev: GameState,
  kind: StreetEncounter['kind']
): { state: GameState; msg: string } {
  const next = cloneGameState(prev);
  const tile = next.tiles.find((t) => t.col === next.player.tileCol && t.row === next.player.tileRow);
  const enc = generateStreetEncounter(next, tile?.label ?? next.city.name, () => Math.random(), createNpc, kind);
  next.pendingEncounter = enc;
  next.pendingAmbush = null;
  next.pendingTrial = null;
  if (next.prison) {
    next.prison = null;
    next.player.prisonMonths = 0;
  }
  return { state: next, msg: `Spawned encounter: ${enc.title}` };
}

export function devSpawnAmbush(prev: GameState, tileId?: string): { state: GameState; msg: string } {
  const next = cloneGameState(prev);
  const tile =
    (tileId ? next.tiles.find((t) => t.id === tileId) : undefined) ??
    next.tiles.find((t) => t.col === next.player.tileCol && t.row === next.player.tileRow) ??
    next.tiles.find((t) => t.gangId && t.gangId !== next.player.gangId);
  const gang =
    (tile?.gangId && tile.gangId !== next.player.gangId
      ? next.gangs.find((g) => g.isActive && g.id === tile.gangId)
      : undefined) ??
    next.gangs.find((g) => g.isActive && g.id !== next.player.gangId) ??
    next.gangs[0];
  if (!tile || !gang) return { state: prev, msg: 'No active gang available for ambush.' };

  const crewNpc = next.npcs.find((n) => n.alive && !n.inPrison && n.gangId === gang.id);
  const tollCost = Math.min(Math.max(150, Math.round((next.player.cash || 250) * 0.14)), 850);
  const ambush: PendingAmbush = {
    tileId: tile.id,
    col: tile.col,
    row: tile.row,
    location: tile.label,
    gangId: gang.id,
    gangName: gang.name,
    gangColor: gang.color,
    attackerNpcId: crewNpc?.id,
    attackerName: crewNpc?.name ?? `${gang.tag} Lookouts`,
    reason: 'Dev-spawned corner ambush test.',
    tollCost,
    remainingPath: [],
    prevCol: next.player.tileCol,
    prevRow: next.player.tileRow,
  };
  next.pendingAmbush = ambush;
  next.pendingEncounter = null;
  next.pendingTrial = null;
  return { state: next, msg: `Spawned ${gang.tag} ambush at ${tile.label}.` };
}

export function devForceAutoEvent(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  const next = cloneGameState(prev);
  next.pendingEvent = null;
  next.pendingTrial = null;
  // Pass rng returning low value on the first 0.86 gate check, then pseudo-random for picking
  let call = 0;
  const rng = createRng(Date.now() + next.turn * 97);
  const evt = rollAutoProgressionEvent(next, () => (call++ === 0 ? 0.05 : rng()));
  if (!evt) return { state: prev, ok: false, msg: 'No eligible auto-event found (check cooldowns).' };
  next.pendingEvent = evt;
  return { state: next, ok: true, msg: `Spawned event: ${evt.title}` };
}

export function devSetChaosScore(prev: GameState, val: number): GameState {
  const next = cloneGameState(prev);
  next.city.chaosScore = clamp(Math.round(val), 0, 100);
  return next;
}

/* ============================================================================
   GANGS, TREATIES, TURF PAINTER & NPC EDITOR
   ============================================================================ */

export function devUpdateGang(
  prev: GameState,
  gangId: GangId,
  patch: Partial<Pick<GameState['gangs'][number], 'treasury' | 'heat' | 'strength' | 'relation' | 'grudge'>>
): GameState {
  const next = cloneGameState(prev);
  const g = next.gangs.find((x) => x.id === gangId);
  if (!g) return prev;
  if (patch.treasury !== undefined && Number.isFinite(patch.treasury)) g.treasury = Math.max(0, Math.round(patch.treasury));
  if (patch.heat !== undefined) g.heat = clamp(Math.round(patch.heat), 0, 100);
  if (patch.strength !== undefined) g.strength = clamp(Math.round(patch.strength), 0, 100);
  if (patch.relation !== undefined) g.relation = clamp(Math.round(patch.relation), -100, 100);
  if (patch.grudge !== undefined) g.grudge = patch.grudge;
  return next;
}

export function devSetGangTreaty(
  prev: GameState,
  gangAId: GangId,
  gangBId: GangId,
  status: CanonicalTreatyStatus
): { state: GameState; msg: string } {
  if (gangAId === gangBId) return { state: prev, msg: 'Pick two distinct gangs.' };
  const next = cloneGameState(prev);
  const a = next.gangs.find((g) => g.id === gangAId);
  const b = next.gangs.find((g) => g.id === gangBId);
  if (!a || !b) return { state: prev, msg: 'Gang not found.' };
  const scoreMap: Record<CanonicalTreatyStatus, number> = {
    alliance: 75,
    truce: 25,
    neutral: 0,
    beef: -45,
    blood: -88,
  };
  setPairTreaty(a, b, status, next.turn, {
    score: scoreMap[status],
    disrespect: status === 'blood' ? 90 : status === 'beef' ? 50 : 0,
    durationTurns: status === 'truce' ? 4 : undefined,
    reason: 'Dev console edit',
  });
  if (next.player.gangId === a.id) {
    b.relation = scoreMap[status];
    b.grudge = status === 'blood' ? 'blood' : status === 'beef' ? 'beef' : 'none';
  } else if (next.player.gangId === b.id) {
    a.relation = scoreMap[status];
    a.grudge = status === 'blood' ? 'blood' : status === 'beef' ? 'beef' : 'none';
  }
  return { state: next, msg: `Set ${a.tag} ↔ ${b.tag} to ${status.toUpperCase()}.` };
}

export function devPaintTurf(
  prev: GameState,
  targetTileId: string,
  gangId: GangId | null,
  scope: 'tile' | 'radius1' | 'district'
): { state: GameState; msg: string } {
  const next = cloneGameState(prev, { tiles: true });
  const center = next.tiles.find((t) => t.id === targetTileId);
  if (!center) return { state: prev, msg: 'Selected tile not found.' };

  let painted = 0;
  for (const t of next.tiles) {
    if (t.isWater || t.isRoad) continue;
    const match =
      scope === 'tile'
        ? t.id === center.id
        : scope === 'radius1'
          ? Math.abs(t.col - center.col) <= 1 && Math.abs(t.row - center.row) <= 1
          : t.districtId === center.districtId;
    if (!match) continue;
    t.gangId = gangId;
    t.turfOwnerId = gangId;
    if (t.owner !== 'player') t.owner = gangId;
    painted++;
  }
  const tag = gangId ? (next.gangs.find((g) => g.id === gangId)?.tag ?? gangId) : 'Unclaimed';
  return { state: next, msg: `Painted ${painted} tile${painted === 1 ? '' : 's'} → ${tag}.` };
}

export type DevNpcAction =
  | 'bond_up'
  | 'bond_down'
  | 'clear_grudge'
  | 'blood_grudge'
  | 'jail'
  | 'release'
  | 'revive'
  | 'kill'
  | 'recruit_crew';

export function devUpdateNpc(
  prev: GameState,
  npcId: string,
  action: DevNpcAction
): { state: GameState; msg: string } {
  const next = cloneGameState(prev);
  const npc = next.npcs.find((n) => n.id === npcId);
  if (!npc) return { state: prev, msg: 'NPC not found.' };

  switch (action) {
    case 'bond_up':
      npc.bond = clamp(npc.bond + 25, -100, 100);
      return { state: next, msg: `${npc.name} bond → ${npc.bond}.` };
    case 'bond_down':
      npc.bond = clamp(npc.bond - 25, -100, 100);
      return { state: next, msg: `${npc.name} bond → ${npc.bond}.` };
    case 'clear_grudge':
      npc.grudge = 'none';
      npc.grudgeScore = 0;
      return { state: next, msg: `Cleared grudge on ${npc.name}.` };
    case 'blood_grudge':
      npc.grudge = 'blood';
      npc.grudgeScore = 90;
      return { state: next, msg: `Set BLOOD grudge on ${npc.name}.` };
    case 'jail':
      npc.inPrison = true;
      npc.prisonMonths = Math.max(npc.prisonMonths ?? 0, 12);
      return { state: next, msg: `Jailed ${npc.name} (12m).` };
    case 'release':
      npc.inPrison = false;
      npc.prisonMonths = 0;
      return { state: next, msg: `Released ${npc.name}.` };
    case 'revive':
      npc.alive = true;
      npc.hp = 100;
      return { state: next, msg: `Revived ${npc.name}.` };
    case 'kill':
      killNpc(
        next,
        npc,
        { cause: 'Dev console removal.', paintMemorial: true, deltaLabel: 'dev kill', deltaTone: 'neutral' },
        (e) => {
          next.feed.unshift({
            ...e,
            id: uid('f'),
            turn: next.turn,
            month: next.month,
            year: next.timeline_year,
          });
        }
      );
      return { state: next, msg: `Killed ${npc.name}.` };
    case 'recruit_crew':
      if (!next.player.gangId) return { state: prev, msg: 'Join or found a gang first.' };
      npc.gangId = next.player.gangId;
      npc.group = 'crew';
      npc.grudge = 'none';
      npc.grudgeScore = 0;
      return { state: next, msg: `Moved ${npc.name} into your crew.` };
  }
}

/* ============================================================================
   WORLD, TIME, TELEPORT & JUSTICE
   ============================================================================ */

export function devSetTimeOfDay(prev: GameState, tod: 'day' | 'dusk' | 'night'): GameState {
  const next = cloneGameState(prev);
  next.city.timeOfDay = tod;
  return next;
}

export function devAdvanceMonths(prev: GameState, months: number): GameState {
  let curr = prev;
  const count = clamp(Math.round(months), 1, 24);
  for (let i = 0; i < count; i++) {
    if (curr.player.dead) break;
    curr = advanceTurnState(curr);
  }
  return curr;
}

export function devTeleportTo(
  prev: GameState,
  target: DevTeleportTarget
): { state: GameState; tile: Tile | null; msg: string } {
  const next = cloneGameState(prev);
  let tile: Tile | undefined;
  if (target.kind === 'home') {
    tile = next.tiles.find((t) => t.id === next.player.homeTileId);
  } else if (target.kind === 'poi') {
    tile = next.tiles.find((t) => t.poiType === target.poi);
  } else {
    tile = next.tiles.find((t) => !t.isRoad && !t.isWater && t.zone === target.zone);
  }
  if (!tile) return { state: prev, tile: null, msg: `No ${target.label} tile found on this map.` };
  next.player.tileCol = tile.col;
  next.player.tileRow = tile.row;
  return { state: next, tile, msg: `Teleported to ${tile.label} (${tile.col},${tile.row}).` };
}

export function devSendToPrison(prev: GameState, months: number): GameState {
  const next = cloneGameState(prev);
  const m = clamp(Math.round(months), 1, 120);
  next.prison = createPrisonState(m, createRng(Date.now()), next.player.gender);
  next.player.prisonMonths = m;
  next.pendingTrial = null;
  next.pendingEncounter = null;
  next.pendingAmbush = null;
  return next;
}

export function devAdjustSolitary(prev: GameState, months: number): GameState {
  if (!prev.prison) return prev;
  const next = cloneGameState(prev);
  if (next.prison) next.prison.solitaryMonths = clamp(Math.round(months), 0, 12);
  return next;
}

export function devReleasePrison(prev: GameState): GameState {
  const next = cloneGameState(prev);
  if (next.prison) finalizePrisonRelease(next, 'clean');
  next.player.prisonMonths = 0;
  return next;
}

export function devTriggerTrial(prev: GameState, severity: PendingTrial['severity']): GameState {
  const next = cloneGameState(prev);
  const presets: Record<PendingTrial['severity'], PendingTrial> = {
    misdemeanor: { id: uid('tr'), charge: 'Disorderly Conduct & Petty Larceny', severity: 'misdemeanor', evidence: 48, baseMonths: 6, bailAmount: 1500 },
    weapons: { id: uid('tr'), charge: 'Unlawful Possession of Firearm', severity: 'weapons', evidence: 65, baseMonths: 18, bailAmount: 4800 },
    felony: { id: uid('tr'), charge: 'Grand Theft Auto & Chop-Shop', severity: 'felony', evidence: 70, baseMonths: 22, bailAmount: 5500 },
    violent: { id: uid('tr'), charge: 'Armed Robbery & Aggravated Hold-Up', severity: 'violent', evidence: 76, baseMonths: 36, bailAmount: 9800 },
  };
  next.pendingTrial = presets[severity];
  next.pendingEncounter = null;
  next.pendingAmbush = null;
  return next;
}

export function devClearTrial(prev: GameState): GameState {
  const next = cloneGameState(prev);
  next.pendingTrial = null;
  return next;
}

/* ============================================================================
   SAVE VALIDATION
   ============================================================================ */

export function devValidateAndParseState(rawJson: string): { ok: true; state: GameState } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<GameState>;
    if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'Root value must be a JSON object.' };
    if (!parsed.player || typeof parsed.player !== 'object') return { ok: false, error: 'Missing "player" object.' };
    if (!Array.isArray(parsed.tiles) || parsed.tiles.length === 0) return { ok: false, error: 'Missing "tiles" array.' };
    if (!Array.isArray(parsed.gangs) || parsed.gangs.length === 0) return { ok: false, error: 'Missing "gangs" array.' };
    if (!parsed.city || typeof parsed.city !== 'object') return { ok: false, error: 'Missing "city" object.' };
    return { ok: true, state: parsed as GameState };
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }
}

/* ============================================================================
   CATACLYSM LIFECYCLE & STORY EVENT SPAWNERS
   ============================================================================ */

export type DevCataclysmEventTemplateId =
  | 'crisis_tsunami_levee'
  | 'crisis_zombie_bitten'
  | 'crisis_quake_collapse'
  | 'crisis_emp_faraday'
  | 'crisis_asteroid_final';

export interface DevCataclysmEventMeta {
  templateId: DevCataclysmEventTemplateId;
  label: string;
  crisisLabel: string;
}

export const DEV_CATACLYSM_EVENTS: DevCataclysmEventMeta[] = [
  { templateId: 'crisis_tsunami_levee', label: 'Harbor Seawall Breach', crisisLabel: 'Tsunami' },
  { templateId: 'crisis_zombie_bitten', label: 'Biting Pack Cornered Your Block', crisisLabel: 'Zombies' },
  { templateId: 'crisis_quake_collapse', label: 'Collapsed Pawnshop Aftershock', crisisLabel: 'Quake' },
  { templateId: 'crisis_emp_faraday', label: 'Faraday Basement Exchange', crisisLabel: 'Solar EMP' },
  { templateId: 'crisis_asteroid_final', label: 'Skyfire Vigil Under the Comet', crisisLabel: 'Asteroid' },
];

export function devResetCataclysmCooldown(prev: GameState): GameState {
  const next = cloneGameState(prev);
  delete next.city.lastCataclysmTurn;
  return next;
}

export function devClearExtinction(prev: GameState): GameState {
  const next = cloneGameState(prev);
  next.player.worldExtinct = false;
  next.player.dead = false;
  next.player.hp = Math.max(1, next.player.maxHp);
  next.player.causeOfDeath = '';
  return next;
}

export function devSpawnCataclysmEvent(
  prev: GameState,
  templateId: DevCataclysmEventTemplateId
): { state: GameState; msg: string } {
  const next = cloneGameState(prev);
  const tile =
    next.tiles.find((t) => t.col === next.player.tileCol && t.row === next.player.tileRow) ??
    next.tiles[0];
  const tileLabel = tile?.label ?? next.city.name;

  const events: Record<DevCataclysmEventTemplateId, PendingEvent> = {
    crisis_tsunami_levee: {
      id: `crisis_tsunami_${next.turn}_${uid('ev')}`,
      templateId: 'crisis_tsunami_levee',
      title: 'Harbor Seawall Breach',
      location: tileLabel,
      category: 'news',
      body: 'Brackish harbor swell tore past timber bulkheads, surging thigh-deep around storefronts and bobbing shipping containers.',
      quote: 'Hold that sandbag line or the whole lower block washes out!',
      speakerName: 'Dock Foreman',
      choices: [
        { id: 'sandbag_levee', label: 'Stack Sandbags Along Lower Wall', preview: '+16 karma · +12 clout · -10 chaos', risk: 'low' },
        { id: 'dive_crates', label: 'Hook Sealed Cargo From Current', preview: '+$210 · flood hit risk', risk: 'high' },
        { id: 'haul_elders', label: 'Lift Neighbors Onto High Stoops', preview: '+18 karma · +8 clout', risk: 'low' },
      ],
    },
    crisis_zombie_bitten: {
      id: `crisis_zombie_${next.turn}_${uid('ev')}`,
      templateId: 'crisis_zombie_bitten',
      title: 'Biting Pack Cornered Your Block',
      location: tileLabel,
      category: 'conflict',
      body: 'Pale sprinters spilled out of the side alley banging on rolled shutters while trapped neighbors waved from second-floor blinds.',
      quote: 'Do NOT step outside empty-handed—they move twice as fast in the dark!',
      speakerName: 'Rooftop Lookout',
      choices: [
        { id: 'clear_lane', label: 'Sweep Corridor With Carry Iron', preview: '+$145 · +20 clout · armed bonus', risk: 'med' },
        { id: 'barricade_clinic', label: 'Bolt Steel Gate & Grab Meds', preview: '+16 karma · +14 hp', risk: 'low' },
        { id: 'roof_sprint', label: 'Cut Across Gravel Roofs', preview: '-6 stress · risk without gun', risk: 'med' },
      ],
    },
    crisis_quake_collapse: {
      id: `crisis_quake_${next.turn}_${uid('ev')}`,
      templateId: 'crisis_quake_collapse',
      title: 'Collapsed Pawnshop Aftershock',
      location: tileLabel,
      category: 'news',
      body: 'A 6.4 jolt split concrete lintels over Goldline Pawn—exposing a sprung vault door while a clerk yells beneath fallen shelving.',
      quote: 'Dust is pouring out the rafters—grab the jack or grab the cash!',
      speakerName: 'Street Paramedic',
      choices: [
        { id: 'pry_vault', label: 'Pry Jammed Vault Latch Open', preview: '+$240 · +14 clout · aftershock risk', risk: 'high' },
        { id: 'dig_clerk', label: 'Heave Shelving Off Clerk', preview: '+18 karma · +10 clout · -10 chaos', risk: 'low' },
        { id: 'brace_beam', label: 'Shore Door Frame & Step Clear', preview: '+6 biz · safe', risk: 'low' },
      ],
    },
    crisis_emp_faraday: {
      id: `crisis_emp_${next.turn}_${uid('ev')}`,
      templateId: 'crisis_emp_faraday',
      title: 'Faraday Basement Exchange',
      location: tileLabel,
      category: 'money',
      body: 'Every digital register and ATM on the avenue is dead black, but an old mechanic down in a copper-lined basement is running cash swaps on hand-crank power.',
      quote: 'Chips fried to dust upstairs—paper bills and analog radios own tonight.',
      speakerName: 'Grid Mechanic',
      choices: [
        { id: 'cash_swap', label: 'Broker Cash & Generator Parts', preview: '+$185 · +6 business', risk: 'low' },
        { id: 'burn_radios', label: 'Move Analog Walkies to Crews', preview: '+16 clout · +10 tech · +8 heat', risk: 'med' },
        { id: 'share_cells', label: 'Pass Spare Batteries to Elders', preview: '+14 karma · -8 stress', risk: 'low' },
      ],
    },
    crisis_asteroid_final: {
      id: `crisis_asteroid_${next.turn}_${uid('ev')}`,
      templateId: 'crisis_asteroid_final',
      title: 'Skyfire Vigil Under the Comet',
      location: tileLabel,
      category: 'news',
      body: 'The orange comet tail stretches halfway across the sky, turning brick alleys twilight-amber while sirens go quiet and blocks gather on rooftops.',
      quote: 'Whatever time is left on the clock—spend it right.',
      speakerName: 'Block Elder',
      choices: [
        { id: 'rooftop_vigil', label: 'Lead Final Rooftop Block Vigil', preview: '-25 stress · +22 karma · +20 clout', risk: 'low' },
        { id: 'crack_vaults', label: 'Raid Deserted Downtown Vaults', preview: '+$600 · +30 clout', risk: 'med' },
        { id: 'hold_family', label: 'Keep Family & Crew Close Tonight', preview: '-30 stress · +25 bond', risk: 'low' },
      ],
    },
  };

  const ev = events[templateId];
  next.pendingEvent = ev;
  next.pendingEncounter = null;
  next.pendingAmbush = null;
  next.pendingTrial = null;
  next.pendingCheckpoint = null;
  return { state: next, msg: `Spawned event: ${ev.title}` };
}

/* ============================================================================
   NEIGHBORING REGION, BOATS, CARGO, CHECKPOINT & NPC MOBILITY
   ============================================================================ */

export function devToggleRegionPlugin(prev: GameState, enabled: boolean): GameState {
  const next = cloneGameState(prev);
  next.settings.enabledPlugins = {
    ...(next.settings.enabledPlugins ?? {}),
    [REGION_PLUGIN_ID]: enabled,
  };
  if (enabled) {
    next.region = ensureRegionState(next);
  } else {
    next.pendingCheckpoint = null;
  }
  return next;
}

export function devTravelToSector(
  prev: GameState,
  targetKey: RegionSectorKey,
  forceCheckpoint = false
): { state: GameState; ok: boolean; msg: string } {
  const next = cloneGameState(prev);
  next.settings.enabledPlugins = {
    ...(next.settings.enabledPlugins ?? {}),
    [REGION_PLUGIN_ID]: true,
  };
  const region = ensureRegionState(next);
  next.region = region;
  const fromKey = region.activeSectorKey;
  const target = region.sectors[targetKey];
  if (!target) return { state: prev, ok: false, msg: 'Sector not found.' };
  if (isWaterSector(target)) return { state: prev, ok: false, msg: 'Cannot land-travel into open water.' };
  if (targetKey === fromKey && !forceCheckpoint) {
    return { state: prev, ok: false, msg: `Already in ${target.name}.` };
  }

  if (forceCheckpoint) {
    const destKey = targetKey === fromKey ? (Object.keys(region.sectors).find((k) => k !== fromKey && !isWaterSector(region.sectors[k as RegionSectorKey])) as RegionSectorKey | undefined) ?? targetKey : targetKey;
    const dest = region.sectors[destKey];
    const hasHotWeapon = next.player.weapons.some((w) => w.hot);
    const hasContraband = getPlayerCargoUsed(next) > 0;
    const wantedFugitive = Boolean(next.player.wantedFugitive);
    const severity =
      wantedFugitive || hasContraband
        ? 'dragnet'
        : hasHotWeapon || next.player.heat >= 50
          ? 'targeted'
          : 'routine';
    next.pendingCheckpoint = {
      id: uid('chk'),
      fromKey,
      targetKey: destKey,
      method: 'drive',
      fareCost: 0,
      riskPct: 100,
      reason: `Dev-forced highway checkpoint outside ${dest.name}.`,
      severity,
      hasContraband,
      hasHotWeapon,
      wantedFugitive,
      bribeCost: severity === 'dragnet' ? 190 : severity === 'targeted' ? 110 : 55,
      location: `${region.sectors[fromKey].name} → ${dest.name} Line`,
    };
    next.pendingEncounter = null;
    next.pendingAmbush = null;
    next.pendingEvent = null;
    return { state: next, ok: true, msg: `Forced border checkpoint toward ${dest.name}.` };
  }

  const rng = createRng(next.city.seed + next.turn * 7919 + targetKey.charCodeAt(0) * 31);
  const res = finalizeSectorArrival(next, fromKey, targetKey, 'drive', 0, 'Dev jump.', false, rng);
  return { state: res.state, ok: res.ok, msg: res.msg };
}

export function devForceLandlockedCluster(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  const next = cloneGameState(prev);
  next.settings.enabledPlugins = {
    ...(next.settings.enabledPlugins ?? {}),
    [REGION_PLUGIN_ID]: true,
  };
  next.city.geographyMode = 'landlocked';
  const region = ensureRegionState(next);
  region.isLandlocked = true;
  const rng = createRng(region.clusterSeed + next.turn * 31 + 19);
  const landCityNames = ['Midland', 'Junction City', 'Crossroads', 'Plainview', 'Oakridge', 'Highland', 'Railhead', 'Mesa Ridge', 'Granite City', 'Red Rock'];
  const landTownNames = ['Cedar Gap', 'Dusty Mill', 'Silo Creek', 'Pine Flat', 'Crosswind', 'Flatrock', 'Dry Hollow', 'Oak Bend'];
  let converted = 0;

  for (const key of Object.keys(region.sectors) as RegionSectorKey[]) {
    const sec = region.sectors[key];
    if (!sec) continue;
    if (isWaterSector(sec)) {
      const toCity = rng() < 0.45;
      sec.kind = toCity ? 'city' : 'town';
      sec.name = toCity
        ? landCityNames[(converted + Math.floor(rng() * landCityNames.length)) % landCityNames.length]
        : landTownNames[(converted + Math.floor(rng() * landTownNames.length)) % landTownNames.length];
      sec.populationLabel = toCity ? `${Math.floor(180 + rng() * 480)}k` : `${Math.floor(6 + rng() * 22)}k`;
      sec.vibe = toCity ? 'Inland metro & freight hub' : 'Dry rural strip & county road';
      sec.waterName = undefined;
      sec.biome = rng() < 0.4 ? 'desert' : rng() < 0.72 ? 'temperate' : 'forest';
      sec.snapshot = null;
      converted++;
    }
    if (key !== region.activeSectorKey) {
      sec.geographyType = 'inland_corridor';
      sec.waterName = undefined;
      sec.edgeWaterProfiles = { n: '0'.repeat(GRID_SIZE), s: '0'.repeat(GRID_SIZE), e: '0'.repeat(GRID_SIZE), w: '0'.repeat(GRID_SIZE) };
      if (!sec.snapshot) {
        sec.previewRailLine = undefined;
        sec.edgeRailCols = undefined;
        sec.edgeRailRows = undefined;
      }
    }
  }
  region.connectors = buildRegionConnectors(region.sectors, region.clusterSeed);
  planRegionRailNetwork(region, next.city.gridSize || GRID_SIZE);
  if (next.city.activeCrisis?.kind === 'tsunami') {
    next.city.activeCrisis = null;
  }
  const hasWaterNow = regionHasWater(next);
  return {
    state: next,
    ok: !hasWaterNow,
    msg: converted > 0
      ? `Cluster locked dry: converted ${converted} water sector${converted === 1 ? '' : 's'} to land.`
      : 'Cluster marked landlocked (already all land).',
  };
}

export function devRerollActiveCityDry(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  const next = cloneGameState(prev);
  const newSeed = Math.floor(100000 + Math.random() * 899999);
  const gangIds = next.gangs.filter((g) => g.isActive !== false).map((g) => g.id);
  const generated = generateProceduralCity(newSeed, next.city.gridSize || GRID_SIZE, gangIds, {
    forceDry: true,
    biome: next.city.biome === 'coastal' ? 'desert' : next.city.biome,
  });
  const homeTileId = getFallbackHomeTileId({ ...next, tiles: generated.tiles });
  for (const t of generated.tiles) t.isHome = t.id === homeTileId;
  next.tiles = generated.tiles;
  next.districts = generated.districts;
  next.pois = generated.pois;
  next.roads = generated.roads;
  next.city.seed = newSeed;
  next.city.geographyType = generated.geographyLabel;
  next.city.geographyMode = 'landlocked';
  next.city.biome = generated.biome;
  next.city.waterName = '';
  next.city.railLine = generated.railLine ?? null;
  if (next.city.activeCrisis?.kind === 'tsunami') next.city.activeCrisis = null;
  next.player.homeTileId = homeTileId;
  const ht = generated.tiles.find((t) => t.id === homeTileId) ?? generated.tiles[0];
  if (ht) {
    next.player.tileCol = ht.col;
    next.player.tileRow = ht.row;
  }
  if (next.region) {
    const activeKey = next.region.activeSectorKey;
    const sec = next.region.sectors[activeKey];
    if (sec) {
      sec.seed = newSeed;
      sec.geographyType = 'inland_corridor';
      sec.biome = generated.biome;
      sec.waterName = undefined;
      sec.hasRail = Boolean(generated.railLine);
      sec.previewRailLine = generated.railLine ?? null;
      sec.edgeWaterProfiles = { n: '0'.repeat(generated.gridSize), s: '0'.repeat(generated.gridSize), e: '0'.repeat(generated.gridSize), w: '0'.repeat(generated.gridSize) };
      const rails = extractEdgeRailCoords(generated.tiles, generated.gridSize);
      sec.edgeRailCols = rails.cols;
      sec.edgeRailRows = rails.rows;
    }
    for (const s of Object.values(next.region.sectors)) {
      if (s && s.key !== activeKey && !s.snapshot && !isWaterSector(s)) {
        s.previewRailLine = undefined;
        s.edgeRailCols = undefined;
        s.edgeRailRows = undefined;
      }
    }
    planRegionRailNetwork(next.region, generated.gridSize);
  }
  return {
    state: next,
    ok: true,
    msg: `Rerolled ${next.city.name} dry (0 water${generated.railLine ? ` · ${generated.railLine.kind} rail` : ' · no rail'}).`,
  };
}

export function devToggleActiveRail(
  prev: GameState,
  mode: 'on' | 'off' | 'reroll'
): { state: GameState; ok: boolean; msg: string } {
  const next = cloneGameState(prev);
  const N = next.city.gridSize || GRID_SIZE;
  const rng = createRng(next.city.seed + Math.floor(Math.random() * 9973) + 17);
  const arch: GeographyArchetype = isDryGeographyType(next.city.geographyType)
    ? 'inland_corridor'
    : 'horizontal_river';
  const activeSec = next.region?.sectors[next.region.activeSectorKey];
  const edgeRailHint = next.region && activeSec ? getIncomingEdgeRailHint(next.region, activeSec) : null;
  const railLine = applyProceduralRailCorridor(next.tiles, N, rng, {
    archetype: arch,
    settlementKind: 'city',
    homeTileId: next.player.homeTileId,
    forceRail: mode === 'off' ? false : mode === 'on' ? true : null,
    edgeRailHint,
  });
  next.city.railLine = railLine;
  if (next.region) {
    const sec = next.region.sectors[next.region.activeSectorKey];
    if (sec) {
      sec.hasRail = Boolean(railLine);
      sec.previewRailLine = railLine ?? null;
      const rails = extractEdgeRailCoords(next.tiles, N);
      sec.edgeRailCols = rails.cols;
      sec.edgeRailRows = rails.rows;
    }
    for (const s of Object.values(next.region.sectors)) {
      if (s && s.key !== next.region.activeSectorKey && !s.snapshot && !isWaterSector(s)) {
        s.previewRailLine = undefined;
        s.edgeRailCols = undefined;
        s.edgeRailRows = undefined;
      }
    }
    planRegionRailNetwork(next.region, N);
  }
  return {
    state: next,
    ok: true,
    msg: railLine
      ? `${railLine.name ?? 'Rail'} (${railLine.kind}, ${railLine.axis} ${railLine.index}) active.`
      : 'Removed rail line from active city.',
  };
}

export function devGrantBoat(prev: GameState, boatDefId: string): { state: GameState; ok: boolean; msg: string } {
  const def = REGION_BOAT_CATALOG.find((b) => b.id === boatDefId);
  if (!def) return { state: prev, ok: false, msg: 'Boat model not found.' };
  const next = cloneGameState(prev);
  const activeKey = getActiveSectorKey(next);
  const rec: BoatRecord = {
    id: uid('boat'),
    defId: def.id,
    name: def.name,
    value: def.resale,
    condition: 100,
    cargoBonus: def.cargoBonus,
    riskReduction: def.riskReduction,
    speedBonus: def.speedBonus,
    dockedSectorKey: activeKey,
  };
  next.player.boats = [...(next.player.boats ?? []), rec];
  next.player.activeBoatId = rec.id;
  return { state: next, ok: true, msg: `Granted ${def.name} (+${def.cargoBonus} cargo).` };
}

export function devSwitchBoat(prev: GameState, boatId: string): GameState {
  return setActiveBoat(prev, boatId);
}

export function devSellBoat(prev: GameState, boatId: string): { state: GameState; ok: boolean; msg: string } {
  return sellBoat(prev, boatId);
}

export function devAddCargo(
  prev: GameState,
  commodityId: RegionCommodityId,
  qty = 2
): { state: GameState; ok: boolean; msg: string } {
  const def = REGION_COMMODITIES.find((c) => c.id === commodityId);
  if (!def) return { state: prev, ok: false, msg: 'Commodity not found.' };
  const next = cloneGameState(prev);
  const manifest = { ...(next.player.cargoManifest ?? {}) };
  const existing = manifest[commodityId];
  const addQty = Math.max(1, Math.round(qty));
  if (existing && existing.qty > 0) {
    manifest[commodityId] = { ...existing, qty: existing.qty + addQty };
  } else {
    manifest[commodityId] = {
      commodityId,
      qty: addQty,
      avgBuyPrice: def.basePrice,
      originSectorKey: getActiveSectorKey(next),
    };
  }
  next.player.cargoManifest = manifest;
  return { state: next, ok: true, msg: `Added +${addQty} ${def.shortName} to cargo.` };
}

export function devClearCargo(prev: GameState): GameState {
  const next = cloneGameState(prev);
  next.player.cargoManifest = {};
  return next;
}

export function devClearCheckpoint(prev: GameState): GameState {
  const next = cloneGameState(prev);
  next.pendingCheckpoint = null;
  return next;
}

export function devMoveNpcCity(
  prev: GameState,
  npcId: string,
  targetSectorKey: RegionSectorKey,
  permanent: boolean
): { state: GameState; ok: boolean; msg: string } {
  return moveNpcToSector(prev, npcId, targetSectorKey, {
    permanent,
    visitMonths: permanent ? undefined : 2,
    reason: permanent ? 'Dev-relocated permanently.' : 'Dev-dispatched on a 2m trip.',
  });
}

export function devClearNpcTravel(prev: GameState, npcId: string): { state: GameState; ok: boolean; msg: string } {
  const npc = prev.npcs.find((n) => n.id === npcId);
  if (!npc) return { state: prev, ok: false, msg: 'NPC not found.' };
  const next = cloneGameState(prev);
  const target = next.npcs.find((n) => n.id === npcId)!;
  const homeKey = target.homeSectorKey ?? getActiveSectorKey(next);
  target.sectorKey = homeKey;
  target.travelState = null;
  return { state: next, ok: true, msg: `${target.name} returned to ${getSectorDisplayName(next, homeKey)}.` };
}

/* ============================================================================
   LIVE ODDS & ECONOMY TELEMETRY (1:1 MIRROR OF ENGINE MATH)
   ============================================================================ */

export interface DevTelemetry {
  tileLabel: string;
  tileZone: string;
  tileOwnerTag: string;
  ambush: {
    chancePct: number;
    mode: string;
    reason: string;
    treatyStatus: string;
    cooldownTurnsLeft: number;
    estimatedToll: number;
  };
  encounters: {
    timeOfDay: string;
    isParkOrGym: boolean;
    isCornerStore: boolean;
    rarePoolChancePct: number;
    eligibleRare: Array<{ kind: string; label: string; eligible: boolean; gate: string; cooldownLeft: number }>;
  };
  economy: {
    netWorth: number;
    propertyEquity: number;
    monthlyJobPay: number;
    monthlyRentIncome: number;
    monthlyRacketIncome: number;
    monthlyLivingCost: number;
    monthlyNet: number;
    cornerStorePrice: number;
    mansionPrice: number;
    monthsToCorner: number | null;
    monthsToMansion: number | null;
  };
  world: {
    aliveNpcs: number;
    jailedNpcs: number;
    deadNpcs: number;
    activeGangs: number;
    wipedGangs: number;
    bloodWars: number;
    chaosScore: number;
    cooldownCount: number;
  };
  cataclysms: {
    enabled: boolean;
    turnGateMet: boolean;
    cooldownTurnsLeft: number;
    activeKind: string | null;
    chaosPct: number;
    worldExtinct: boolean;
  };
  region: {
    enabled: boolean;
    activeSectorKey: RegionSectorKey;
    activeSectorName: string;
    boatName: string | null;
    cargoUsed: number;
    cargoCap: number;
    outOfCityNpcs: number;
    pendingCheckpoint: boolean;
  };
}

export function computeDevTelemetry(state: GameState, selectedTileId?: string | null): DevTelemetry {
  const p = state.player;
  const tile =
    (selectedTileId ? state.tiles.find((t) => t.id === selectedTileId) : undefined) ??
    state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);

  // --- Ambush probability mirror (plugins.ts transitAmbushPlugin) ---
  let ambushChance = 0;
  let ambushMode = 'Safe';
  let ambushReason = 'No hostile gang turf on this tile.';
  let treatyStatus = 'none';
  const lastAmb = p.lastAmbushTurn;
  const ambushCdLeft = lastAmb !== undefined ? Math.max(0, 2 - (state.turn - lastAmb)) : 0;
  let estimatedToll = 0;

  if (!tile) {
    ambushReason = 'No tile selected.';
  } else if (tile.isRoad) {
    ambushReason = 'Road tiles never roll ambushes.';
  } else if (state.prison) {
    ambushReason = 'Inside prison.';
  } else if (!tile.gangId || tile.gangId === p.gangId) {
    ambushReason = tile.gangId === p.gangId ? 'Friendly home-set turf.' : 'Unclaimed / neutral lot.';
  } else {
    const gang = state.gangs.find((g) => g.id === tile.gangId);
    if (!gang || !gang.isActive) {
      ambushReason = 'Inactive / wiped gang.';
    } else {
      const playerGang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) : null;
      const tr = playerGang ? getGangTreatyStatus(playerGang, gang.id) : null;
      treatyStatus = tr ?? 'none';

      const gangNpcs = state.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === gang.id);
      const maxNpcGrudge = gangNpcs.reduce((m, n) => Math.max(m, n.grudgeScore), 0);
      const hasPersonalHostile = gangNpcs.some((n) => n.grudge === 'beef' || n.grudge === 'blood');
      const inBloodWar = tr === 'blood' || tr === 'war' || gang.grudge === 'blood';
      const hasBeef = tr === 'beef' || gang.grudge === 'beef' || hasPersonalHostile || maxNpcGrudge >= 40;
      const isHostile = inBloodWar || hasBeef;

      const roughZone = tile.zone === 'projects' || tile.zone === 'hood' || tile.zone === 'industrial' || tile.zone === 'waterfront';
      const crisis = state.city.activeCrisis?.kind;
      const highChaos = crisis === 'riot' || crisis === 'armageddon';
      const homeTile = state.tiles.find((t) => t.id === p.homeTileId);
      const scannerBonus = p.scannerActiveTurn === state.turn ? -0.14 : 0;
      const crisisMod = crisis === 'armageddon' ? 0.14 : crisis === 'riot' ? 0.08 : crisis === 'crackdown' ? -0.09 : 0;

      if (!isHostile && (tr === 'alliance' || tr === 'truce' || tr === 'ceasefire' || tr === 'allied')) {
        ambushMode = 'Protected';
        ambushReason = `Active treaty (${tr}) prevents ambush.`;
      } else if (!isHostile && gang.relation >= 20 && gang.grudge === 'none') {
        ambushMode = 'Friendly';
        ambushReason = `Positive relation (${gang.relation}) prevents ambush.`;
      } else if (!isHostile && ambushCdLeft > 0) {
        ambushMode = 'Cooldown';
        ambushReason = `${ambushCdLeft} turn${ambushCdLeft === 1 ? '' : 's'} remaining on ambush cooldown.`;
      } else if (!isHostile && !roughZone && !highChaos) {
        ambushMode = 'Safe Zone';
        ambushReason = `Civilians/neutral players safe in ${tile.zone} unless riot/armageddon.`;
      } else if (isHostile) {
        const baseHostile = inBloodWar ? 0.28 : 0.16;
        const grudgeBoost = Math.max(maxNpcGrudge, inBloodWar ? 85 : 50) / 230;
        ambushChance = clamp(
          baseHostile +
            (gang.aggression ?? 0.55) * 0.16 +
            grudgeBoost +
            p.heat * 0.002 +
            scannerBonus +
            crisisMod -
            (homeTile?.zone === 'suburbs' ? 0.06 : 0) -
            (p.hasCar ? 0.06 : 0),
          0.08,
          0.74
        );
        ambushMode = inBloodWar ? 'Blood War' : 'Active Beef';
        ambushReason = inBloodWar ? 'Full lethal war pressure (bypasses cooldown).' : 'Active beef or hostile NPC grudge.';
        estimatedToll = Math.min(Math.max(150, Math.round((p.cash || 250) * 0.14)), 850);
      } else if (!p.gangId) {
        const roughBase = tile.zone === 'projects' ? 0.04 : tile.zone === 'hood' ? 0.032 : 0.022;
        ambushChance = clamp(
          roughBase + p.heat * 0.0005 + (p.cash >= 2500 ? 0.015 : 0) + crisisMod * 0.4 + scannerBonus - (p.hasCar ? 0.02 : 0),
          0.01,
          0.065
        );
        ambushMode = 'Light Mugging';
        ambushReason = 'Unaffiliated rough-zone random mugging risk.';
        estimatedToll = Math.min(Math.max(60, Math.round((p.cash || 150) * 0.08)), 380);
      } else {
        ambushChance = clamp(
          0.05 + (gang.aggression ?? 0.55) * 0.08 + p.heat * 0.001 + crisisMod + scannerBonus - (p.hasCar ? 0.04 : 0),
          0.02,
          0.16
        );
        ambushMode = 'Rival Crossing';
        ambushReason = 'Affiliated crossing neutral rival turf.';
        estimatedToll = Math.min(Math.max(150, Math.round((p.cash || 250) * 0.14)), 850);
      }
    }
  }

  // --- Street encounter pool eligibility ---
  const curTile = state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
  const isNight = state.city.timeOfDay === 'night';
  const isDuskOrNight = isNight || state.city.timeOfDay === 'dusk';
  const isParkOrGym =
    curTile?.zone === 'park' ||
    curTile?.poiType === 'park' ||
    curTile?.poiType === 'gym' ||
    curTile?.poiType === 'court';
  const isCornerStore = curTile?.poiType === 'corner';

  const eligibleRare = DEV_ENCOUNTERS.filter((e) => e.group === 'rare').map((e) => {
    const last = state.eventCooldowns?.[`enc:${e.kind}`];
    const cooldownLeft = last !== undefined ? Math.max(0, 10 - (state.turn - last)) : 0;
    let gateOk = true;
    let gate = 'anytime';
    if (e.kind === 'late_night_ufo') {
      gateOk = isNight;
      gate = 'night';
    } else if (e.kind === 'calaveras_vampire') {
      gateOk = isDuskOrNight;
      gate = 'dusk/night';
    } else if (e.kind === 'calisthenics_prophet') {
      gateOk = isParkOrGym;
      gate = 'park/gym/court';
    } else if (e.kind === 'corner_store_bigfoot') {
      gate = isCornerStore ? 'corner (boosted)' : 'anytime';
    }
    return { kind: e.kind, label: e.label, eligible: gateOk && cooldownLeft === 0, gate, cooldownLeft };
  });

  // --- Economy snapshot ---
  const propertyEquity = state.properties.reduce((s, pr) => s + pr.purchasePrice, 0);
  const monthlyRentIncome = state.properties.reduce((s, pr) => s + ((pr.damagedMonths ?? 0) > 0 ? 0 : pr.rent), 0);
  const monthlyRacketIncome = (state.rackets ?? []).reduce((s, r) => s + r.monthlyCut, 0);
  const job = p.jobId ? JOBS.find((j) => j.id === p.jobId) : undefined;
  const monthlyJobPay = job?.pay ?? 0;
  const bills = computeMonthlyBills(state);
  const monthlyLivingCost = bills.housing + bills.utils;
  const monthlyNet = monthlyJobPay + monthlyRentIncome + monthlyRacketIncome - monthlyLivingCost;

  const cornerTile = state.tiles.find((t) => t.poiType === 'corner');
  const mansionTile = state.tiles.find((t) => t.poiType === 'mansion');
  const cornerStorePrice = cornerTile?.price ?? 9500;
  const mansionPrice = mansionTile?.price ?? 58000;
  const liquid = p.cash + p.bank;
  const monthsTo = (target: number): number | null => {
    if (liquid >= target) return 0;
    if (monthlyNet <= 0) return null;
    return Math.ceil((target - liquid) / monthlyNet);
  };

  // --- World counts ---
  const aliveNpcs = state.npcs.filter((n) => n.alive).length;
  const jailedNpcs = state.npcs.filter((n) => n.alive && n.inPrison).length;
  const deadNpcs = state.npcs.filter((n) => !n.alive).length;
  const activeGangs = state.gangs.filter((g) => g.isActive).length;
  const wipedGangs = state.gangs.length - activeGangs;
  let bloodWars = 0;
  for (let i = 0; i < state.gangs.length; i++) {
    const ga = state.gangs[i];
    if (!ga.isActive) continue;
    for (let j = i + 1; j < state.gangs.length; j++) {
      const gb = state.gangs[j];
      if (!gb.isActive) continue;
      if (getPairTreaty(ga, gb.id).status === 'blood') bloodWars++;
    }
  }

  return {
    tileLabel: tile?.label ?? 'None',
    tileZone: tile?.zone ?? '-',
    tileOwnerTag: tile?.gangId ? (state.gangs.find((g) => g.id === tile.gangId)?.tag ?? tile.gangId) : 'None',
    ambush: {
      chancePct: Number((ambushChance * 100).toFixed(1)),
      mode: ambushMode,
      reason: ambushReason,
      treatyStatus,
      cooldownTurnsLeft: ambushCdLeft,
      estimatedToll,
    },
    encounters: {
      timeOfDay: state.city.timeOfDay,
      isParkOrGym,
      isCornerStore,
      rarePoolChancePct: eligibleRare.some((r) => r.eligible) ? 14 : 0,
      eligibleRare,
    },
    economy: {
      netWorth: liquid + propertyEquity,
      propertyEquity,
      monthlyJobPay,
      monthlyRentIncome,
      monthlyRacketIncome,
      monthlyLivingCost,
      monthlyNet,
      cornerStorePrice,
      mansionPrice,
      monthsToCorner: monthsTo(cornerStorePrice),
      monthsToMansion: monthsTo(mansionPrice),
    },
    world: {
      aliveNpcs,
      jailedNpcs,
      deadNpcs,
      activeGangs,
      wipedGangs,
      bloodWars,
      chaosScore: Math.round(state.city.chaosScore ?? 0),
      cooldownCount: Object.keys(state.eventCooldowns ?? {}).length,
    },
    cataclysms: {
      enabled: isCataclysmsEnabled(state),
      turnGateMet: state.turn >= 12,
      cooldownTurnsLeft:
        state.city.lastCataclysmTurn !== undefined
          ? Math.max(0, 36 - (state.turn - state.city.lastCataclysmTurn))
          : 0,
      activeKind: state.city.activeCrisis?.kind ?? null,
      chaosPct: Math.round(state.city.chaosScore ?? 0),
      worldExtinct: Boolean(state.player.worldExtinct),
    },
    region: (() => {
      const enabled = isRegionActive(state);
      const activeKey = getActiveSectorKey(state);
      const boat = getActiveBoat(state);
      const outOfCityNpcs = enabled
        ? state.npcs.filter((n) => n.alive && getNpcSectorKey(n) !== activeKey).length
        : 0;
      return {
        enabled,
        activeSectorKey: activeKey,
        activeSectorName: getSectorDisplayName(state, activeKey),
        boatName: boat?.name ?? null,
        cargoUsed: getPlayerCargoUsed(state),
        cargoCap: getPlayerCargoCapacity(state),
        outOfCityNpcs,
        pendingCheckpoint: Boolean(state.pendingCheckpoint),
      };
    })(),
  };
}
