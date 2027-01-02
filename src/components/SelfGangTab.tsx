import React, { useState } from 'react';
import {
  Crosshair,
  DollarSign,
  Flag,
  GitBranch,
  Handshake,
  Shield,
  ShieldAlert,
  Swords,
  UserPlus,
  Users,
} from 'lucide-react';
import { getAdjacentGangs, getGangTurfTiles } from '../game/cityGenerator';
import { INITIATION_LABELS, STREET_RANKS } from '../game/data';
import { dropRacket, getDiplomacyAccess, runGangOperation, squeezeRacket, type CreateNpcFn, type GangOpId } from '../game/gangOps';
import {
  getGangPalette,
  getPairTreaty,
  getParentGang,
  getRankLabel,
  getSetTransferRelation,
  type FoundGangOptions,
} from '../game/gangPolitics';
import { getRegionalGangLinks, getSectorDisplayName, isRecordInActiveSector, isRegionActive } from '../game/engine';
import { ensureTrackedNpcStats } from '../game/npcStats';
import type { Gang, GangId, GameState, Npc, RegionSectorKey } from '../game/types';
import { canUseTurnAction } from '../game/utils';
import { ColorWheelPicker } from './ColorWheelPicker';
import { MusicImprintPanel } from './MusicImprintPanel';
import { PixelPortrait } from './PixelPortrait';

function PaletteSwatch({ gang, size = 'md' }: { gang: Gang; size?: 'sm' | 'md' }) {
  const pal = getGangPalette(gang);
  const dim = size === 'sm' ? 'h-3 w-3' : 'h-4 w-4';
  return (
    <span className={`relative inline-flex shrink-0 ${dim} border border-[#0a0a0c] overflow-hidden`} title={`${pal.primary} / ${pal.secondary} / ${pal.accent}`}>
      <span className="h-full w-2/3" style={{ backgroundColor: pal.primary }} />
      <span className="flex h-full w-1/3 flex-col">
        <span className="h-1/2 w-full" style={{ backgroundColor: pal.secondary }} />
        <span className="h-1/2 w-full" style={{ backgroundColor: pal.accent }} />
      </span>
    </span>
  );
}

interface SelfGangTabProps {
  state: GameState;
  onAttemptJoin: (gangId: GangId) => void;
  onFoundGang: (opts: FoundGangOptions) => void;
  onStepDown: () => void;
  onMeetCrew: () => void;
  onGangOp: (op: GangOpId, targetGangId?: GangId, targetNpcId?: string, targetTileId?: string) => void;
  onSqueezeRacket?: (tileId: string, sectorKey?: RegionSectorKey) => void;
  onDropRacket?: (tileId: string, sectorKey?: RegionSectorKey) => void;
  onOpenNpc: (npcId: string) => void;
  onJumpToTile: (col: number, row: number) => void;
  onSyncRoster: () => void;
  onReinforceSatellite?: (sectorKey: RegionSectorKey, gangId: GangId) => void;
  onBrokerPact?: (sectorKey: RegionSectorKey, gangId: GangId) => void;
  onBorderRaid?: (sectorKey: RegionSectorKey, gangId: GangId) => void;
  onOpenRegionSector?: (sectorKey: RegionSectorKey) => void;
  onSetState?: React.Dispatch<React.SetStateAction<GameState>>;
  onToast?: (msg: string) => void;
}

export const SelfGangTab: React.FC<SelfGangTabProps> = ({
  state,
  onAttemptJoin,
  onFoundGang,
  onStepDown,
  onMeetCrew,
  onGangOp,
  onSqueezeRacket,
  onDropRacket,
  onOpenNpc,
  onJumpToTile,
  onSyncRoster,
  onReinforceSatellite,
  onBrokerPact,
  onBorderRaid,
  onOpenRegionSector,
  onSetState,
  onToast,
}) => {
  const p = state.player;
  const gang = p.gangId ? state.gangs.find((g) => g.id === p.gangId && g.isActive) ?? null : null;

  const [showFoundForm, setShowFoundForm] = useState(false);
  const [foundName, setFoundName] = useState('');
  const [foundTag, setFoundTag] = useState('');
  const [foundPrimary, setFoundPrimary] = useState(
    () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`
  );
  const [foundAccent, setFoundAccent] = useState(
    () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`
  );
  const [foundParentId, setFoundParentId] = useState<string>('');
  const [foundBetrayal, setFoundBetrayal] = useState(false);
  const [hitTargetGangId, setHitTargetGangId] = useState<string>('');
  const [showFallen, setShowFallen] = useState(false);

  const activeGangs = state.gangs.filter((g) => g.isActive);

  const submitFoundForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (foundName.trim().length < 3) return;
    onFoundGang({
      name: foundName.trim(),
      tag: foundTag.trim() || undefined,
      primaryColor: foundPrimary,
      accentColor: foundAccent,
      kind: foundParentId ? 'set' : 'umbrella',
      parentGangId: foundParentId || null,
      isBetrayal: Boolean(gang && !foundParentId && foundBetrayal),
    });
    setShowFoundForm(false);
    setFoundName('');
    setFoundTag('');
  };

  const renderFoundForm = (isInGang: boolean) => (
    <form onSubmit={submitFoundForm} className="border border-[#c8963e]/70 bg-[#141210] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#d6a754]">
          <GitBranch className="h-3.5 w-3.5" />
          {isInGang ? 'Break Away / Spin Off a Set ($180)' : 'Found New Gang or Set ($180)'}
        </h4>
        <button
          type="button"
          onClick={() => setShowFoundForm(false)}
          className="text-[10px] text-[#9896a3] hover:text-[#ecebe4]"
        >
          Cancel
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <input
          type="text"
          value={foundName}
          onChange={(e) => setFoundName(e.target.value)}
          placeholder="Crew name (e.g. Canal Youngins)"
          maxLength={28}
          className="h-9 border border-[#262632] bg-[#0a0a0c] px-2.5 text-xs text-[#ecebe4] sm:col-span-2"
        />
        <input
          type="text"
          value={foundTag}
          onChange={(e) => setFoundTag(e.target.value.toUpperCase())}
          placeholder="Tag (CY)"
          maxLength={4}
          className="h-9 border border-[#262632] bg-[#0a0a0c] px-2.5 text-xs text-[#ecebe4] uppercase"
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <ColorWheelPicker
          label="Primary Hue"
          value={foundPrimary}
          onChange={setFoundPrimary}
        />
        <ColorWheelPicker
          label="Accent Trim"
          value={foundAccent}
          onChange={setFoundAccent}
        />
      </div>
      <div className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0d0d11] px-3 py-2 text-[11px]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-5 w-8 shrink-0 overflow-hidden border border-[#ecebe4]/30">
            <span className="h-full w-2/3" style={{ backgroundColor: foundPrimary }} />
            <span className="h-full w-1/3" style={{ backgroundColor: foundAccent }} />
          </span>
          <span className="truncate font-semibold text-[#ecebe4]">
            {foundName.trim() || 'Your Set'}
          </span>
          <span className="text-[10px] text-[#9896a3]">
            [{foundTag.trim() || 'TAG'}]
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase text-[#6c6a76]">
          {foundPrimary} / {foundAccent}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262632] pt-2.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#d8d4c8]">
          <label className="text-[10px] uppercase text-[#9896a3]">Lineage:</label>
          <select
            value={foundParentId}
            onChange={(e) => setFoundParentId(e.target.value)}
            className="h-8 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
          >
            <option value="">Independent Umbrella</option>
            {activeGangs.map((g) => (
              <option key={g.id} value={g.id}>
                Set under {g.name} [{g.tag}]
              </option>
            ))}
          </select>
          {isInGang && !foundParentId && (
            <label className="inline-flex items-center gap-1.5 text-[10px] text-[#e08282]">
              <input
                type="checkbox"
                checked={foundBetrayal}
                onChange={(e) => setFoundBetrayal(e.target.checked)}
              />
              Betray {gang?.tag} (blood war + flipped colors)
            </label>
          )}
        </div>
        <button
          type="submit"
          disabled={foundName.trim().length < 3 || p.cash < 180}
          className="h-8 border border-[#d6a754] bg-[#211a10] px-3 text-[11px] font-semibold text-[#ecebe4] disabled:opacity-40"
        >
          Claim Anchor Block ($180)
        </button>
      </div>
    </form>
  );

  // If NOT in a gang, show Crews, Lineages & Founding Hub
  if (!gang) {
    return (
      <div className="space-y-4">
        <section className="border border-[#262632] bg-[#111115] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Flag className="h-4 w-4 text-[#a385e0]" />
                <h3 className="text-sm font-semibold text-[#ecebe4]">
                  Unaffiliated · {activeGangs.length} Active Crews &amp; Sets
                </h3>
              </div>
              <p className="mt-1 text-[11px] text-[#9896a3]">
                Join an existing faction or put up $180 to start your own banner (or affiliated set) right on the map.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFoundForm((v) => !v)}
              className="h-8 border border-[#d6a754] bg-[#211a10] px-3 text-[11px] font-semibold text-[#d6a754] hover:border-[#ecebe4]"
            >
              + Found Crew ($180)
            </button>
          </div>
          {p.activeInitiation && (
            <div className="mt-2.5 border border-[#c8963e]/60 bg-[#1e1810] px-3 py-2 text-[11px] text-[#d6a754]">
              Active Initiation: {p.activeInitiation.label} ({p.activeInitiation.progress}/{p.activeInitiation.target})
            </div>
          )}
        </section>

        {showFoundForm && renderFoundForm(false)}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {activeGangs.map((g) => {
            const turf = getGangTurfTiles(state, g.id).length;
            const info = INITIATION_LABELS[g.initiationType];
            const parent = getParentGang(state, g);
            const pal = getGangPalette(g);
            return (
              <section key={g.id} className="border border-[#262632] bg-[#111115] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PaletteSwatch gang={g} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#ecebe4] truncate">
                        {g.name} <span className="text-[10px] font-normal text-[#6c6a76]">[{g.tag}]</span>
                      </div>
                      <div className="text-[10px] text-[#9896a3] truncate">
                        {parent ? (g.betrayedParent ? `Betrayed ${parent.tag} · ` : `Set of ${parent.tag} · `) : ''}
                        {g.vibe}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] text-[#9896a3] tabular-nums shrink-0">{turf} blks · str {g.strength}</span>
                </div>
                <div className="border-t border-[#262632] pt-2 text-[10px] text-[#d8d4c8]">
                  Entry: <span className="text-[#ecebe4] font-medium">{info.name}</span> — {info.req}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] text-[#6c6a76] truncate">
                    {getRankLabel(g, 5)}: {g.leaderName || 'Vacant'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAttemptJoin(g.id)}
                    className="h-8 border px-3 text-[11px] font-semibold text-[#ecebe4] hover:bg-[#18181f]"
                    style={{ borderColor: pal.primary }}
                  >
                    Seek Entry
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  const crewMembers: Npc[] = state.npcs
    .filter((n) => n.alive && n.gangId === gang.id)
    .sort((a, b) => b.crewRank - a.crewRank || b.bond - a.bond);
  const turfTiles = getGangTurfTiles(state, gang.id);
  const rankMeta = STREET_RANKS[p.streetRankIndex] ?? STREET_RANKS[1];
  const nextRank = STREET_RANKS[p.streetRankIndex + 1];
  const mission = p.activeMission;
  const rivals = activeGangs.filter((g) => g.id !== gang.id);
  const adjSet = new Set(getAdjacentGangs(state, gang.id));
  const alliesCount = crewMembers.filter((n) => !n.inPrison && n.bond >= 20).length;
  const isShotCaller = gang.leaderName === p.name;
  const parent = getParentGang(state, gang);
  const pal = getGangPalette(gang);
  const leaders = (gang.leaders ?? []).filter((l) => l.status !== 'dead');
  const fallenLeaders = gang.fallenLeaders ?? [];
  const rackets = state.rackets ?? [];
  const resolvedTargetGangId = hitTargetGangId && rivals.some((r) => r.id === hitTargetGangId) ? hitTargetGangId : rivals[0]?.id ?? '';
  const canReqMission = canUseTurnAction(state, 'gang:request_mission', 1);
  const canRunMission = canUseTurnAction(state, 'gang:execute_mission', 1);
  const canHitTurf = canUseTurnAction(state, 'gang:hit_turf', 1);
  const canClaimBlock = canUseTurnAction(state, 'gang:claim_block', 1);
  const canBossHit = canUseTurnAction(state, 'gang:boss_hit', 1);
  const canShakedown = canUseTurnAction(state, 'gang:squad_shakedown', 1);
  const canCollectCut = canUseTurnAction(state, 'gang:collect_cut', 1);
  const canDonate = canUseTurnAction(state, 'gang:donate_treasury', 1);
  const canCoolHeat = canUseTurnAction(state, 'gang:cool_heat', 1);
  const canMeetCrew = canUseTurnAction(state, 'gang:meet_member', 1);
  const canChallenge = canUseTurnAction(state, 'gang:challenge_leader', 1);
  const canOrderCrewHit = canUseTurnAction(state, 'gang:order_crew_hit', 1);
  const canSqueezeRacket = canUseTurnAction(state, 'racket:squeeze', 1);

  return (
    <div className="space-y-4">
      {/* Gang Header */}
      <section className="border bg-[#111115] p-4" style={{ borderColor: pal.primary }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <PaletteSwatch gang={gang} />
              <h3 className="text-sm font-semibold text-[#ecebe4]">
                {gang.name} <span className="text-[11px] font-normal text-[#9896a3]">[{gang.tag}]</span>
              </h3>
              <span className="border border-[#262632] bg-[#0a0a0c] px-1.5 py-0.5 text-[9px] uppercase text-[#9896a3]">
                {gang.kind === 'set' ? 'Set' : 'Umbrella'}
              </span>
              {parent && (
                <span
                  className={`border px-1.5 py-0.5 text-[9px] uppercase ${
                    gang.betrayedParent
                      ? 'border-[#b23a3a] bg-[#211313] text-[#f0a3a3]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8]'
                  }`}
                >
                  {gang.betrayedParent ? `Betrayed ${parent.tag}` : `Of ${parent.tag}`}
                </span>
              )}
              {isShotCaller && (
                <span className="border border-[#d6a754]/70 bg-[#211a10] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#d6a754]">
                  {getRankLabel(gang, 5)}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[#9896a3]">
              Your Rank: <span className="text-[#ecebe4] font-medium">{getRankLabel(gang, Math.max(1, p.streetRankIndex))}</span>
              {nextRank ? ` (next: ${nextRank.title} at ${nextRank.cloutReq} clout)` : ' (Top Seat)'} · {getRankLabel(gang, 5)}:{' '}
              <span className={gang.leaderName ? 'text-[#d6a754]' : 'text-[#d96363]'}>
                {gang.leaderName || 'Vacant'}
              </span>
            </p>
            <p className="mt-0.5 text-[10px] text-[#6c6a76]">
              Cohesion {Math.round((gang.cohesion ?? 0.8) * 100)}% · Backups (+20 bond): {alliesCount}
              {gang.cavalryActive ? ' · Cavalry Active' : ''} · {gang.lastMove}
            </p>
            {gang.legacyAccents && gang.legacyAccents.length > 0 && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[9px] uppercase text-[#6c6a76]">
                Merged colors:
                {gang.legacyAccents.map((hex) => (
                  <span key={hex} className="h-2.5 w-2.5 border border-[#262632]" style={{ backgroundColor: hex }} />
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setShowFoundForm((v) => !v)}
              className="h-8 border border-[#c8963e]/70 bg-[#1e1810] px-2.5 text-[10px] font-medium text-[#d6a754]"
            >
              Spin Off Set
            </button>
            <button
              type="button"
              onClick={onStepDown}
              className="h-8 border border-[#b23a3a]/70 bg-[#1f1313] px-2.5 text-[10px] font-medium text-[#e08282]"
            >
              Step Down
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs tabular-nums sm:grid-cols-4">
          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
            <div className="text-[9px] uppercase text-[#6c6a76]">Turf</div>
            <div className="font-semibold text-[#ecebe4]">{turfTiles.length} blocks</div>
          </div>
          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
            <div className="text-[9px] uppercase text-[#6c6a76]">Strength</div>
            <div className="font-semibold text-[#4fb477]">{gang.strength}/100</div>
          </div>
          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
            <div className="text-[9px] uppercase text-[#6c6a76]">Treasury</div>
            <div className="font-semibold text-[#d6a754]">${gang.treasury ?? 0}</div>
          </div>
          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
            <div className="text-[9px] uppercase text-[#6c6a76]">Crew Heat</div>
            <div className={gang.heat >= 65 ? 'font-semibold text-[#d96363]' : 'font-semibold text-[#6fa2d4]'}>{gang.heat}/100</div>
          </div>
        </div>
      </section>

      {showFoundForm && renderFoundForm(true)}

      {/* Active Order / Mission */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <Swords className="h-3.5 w-3.5 text-[#d6a754]" /> {getRankLabel(gang, 5)} Orders
          </h4>
          {!mission && (
            <button
              type="button"
              disabled={!canReqMission}
              onClick={() => onGangOp('request_mission')}
              className="h-7 border border-[#d6a754] bg-[#211a10] px-2.5 text-[10px] font-semibold text-[#ecebe4] disabled:opacity-40"
            >
              {canReqMission ? 'Get New Order' : 'Order Requested (Done)'}
            </button>
          )}
        </div>
        {mission ? (
          <div className="border border-[#c8963e]/60 bg-[#1c160e] p-3 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-xs font-semibold text-[#ecebe4]">{mission.title}</div>
              <div className="text-[10px] text-[#d6a754] tabular-nums">
                +${mission.rewardCash} · +{mission.rewardClout} clout · +${mission.rewardTreasury} box
              </div>
            </div>
            <p className="text-[11px] text-[#9896a3]">{mission.detail}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canRunMission}
                onClick={() => onGangOp('execute_mission')}
                className="h-8 border border-[#4fb477] bg-[#132018] px-3 text-[11px] font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                {canRunMission ? 'Run Order' : 'Order Done This Month'}
              </button>
              {mission.targetTileId && (() => {
                const [c, r] = mission.targetTileId.split(',').map(Number);
                return (
                  <button
                    type="button"
                    onClick={() => onJumpToTile(c, r)}
                    className="inline-flex h-8 items-center gap-1 border border-[#262632] bg-[#0a0a0c] px-2.5 text-[10px] text-[#d8d4c8]"
                  >
                    <Crosshair className="h-3 w-3" /> View Block
                  </button>
                );
              })()}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-[#6c6a76]">No active mission. Request an order to earn cash, clout, and crew trust.</p>
        )}
      </section>

      {/* Core Gang Operations */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[#ecebe4]">Crew Operations</h4>
          {rivals.length > 0 && (
            <label className="flex items-center gap-1.5 text-[10px] text-[#9896a3]">
              Target:
              <select
                value={resolvedTargetGangId}
                onChange={(e) => setHitTargetGangId(e.target.value)}
                className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#ecebe4]"
              >
                {rivals.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} [{r.tag}]{r.leaderName ? ` · ${r.leaderName}` : ' · Vacant'}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            disabled={!canClaimBlock}
            onClick={() => onGangOp('claim_block')}
            className="flex flex-col items-start border border-[#4fb477]/70 bg-[#132018] p-2.5 text-left hover:border-[#ecebe4] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <Flag className="h-3 w-3 text-[#4fb477]" /> Claim Open Block ($60){!canClaimBlock && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">Expand turf onto unclaimed ground</span>
          </button>
          <button
            type="button"
            disabled={!canHitTurf || !resolvedTargetGangId}
            onClick={() => onGangOp('hit_turf', resolvedTargetGangId || undefined)}
            className="flex flex-col items-start border border-[#b23a3a]/70 bg-[#1f1313] p-2.5 text-left hover:border-[#d96363] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <Flag className="h-3 w-3 text-[#d96363]" /> Hit Rival Turf{!canHitTurf && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">Flip a targeted rival block</span>
          </button>
          <button
            type="button"
            disabled={!canBossHit || !resolvedTargetGangId}
            onClick={() => onGangOp('boss_hit', resolvedTargetGangId || undefined)}
            className="flex flex-col items-start border border-[#d96363]/80 bg-[#251113] p-2.5 text-left hover:border-[#ecebe4] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#f0a3a3]">
              <Crosshair className="h-3 w-3 text-[#d96363]" /> Hit Rival Boss{!canBossHit && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">Wipe leader · triggers blood war</span>
          </button>
          <button
            type="button"
            disabled={!canCollectCut}
            onClick={() => onGangOp('collect_cut')}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <DollarSign className="h-3 w-3 text-[#4fb477]" /> Collect Cut{!canCollectCut && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">Sweep envelopes ({turfTiles.length} blocks)</span>
          </button>
          <button
            type="button"
            disabled={!canDonate}
            onClick={() => onGangOp('donate_treasury')}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <Shield className="h-3 w-3 text-[#d6a754]" /> Kick In $500{!canDonate && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">+treasury · +clout · +lead bond</span>
          </button>
          <button
            type="button"
            disabled={!canCoolHeat}
            onClick={() => onGangOp('cool_heat')}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#6fa2d4] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <ShieldAlert className="h-3 w-3 text-[#6fa2d4]" /> Cool Crew Heat ($650 box){!canCoolHeat && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">-22 gang heat · lowers raid risk</span>
          </button>
          <button
            type="button"
            disabled={!canMeetCrew}
            onClick={onMeetCrew}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#a385e0] disabled:opacity-40"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <UserPlus className="h-3 w-3 text-[#a385e0]" /> Link Up New Member{!canMeetCrew && ' · Done'}
            </span>
            <span className="text-[10px] text-[#9896a3]">Adds new crew NPC to People</span>
          </button>
          {!isShotCaller && (
            <button
              type="button"
              disabled={!canChallenge}
              onClick={() => onGangOp('challenge_leader')}
              className="flex flex-col items-start border border-[#c8963e]/70 bg-[#211a10] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
            >
              <span className="text-xs font-semibold text-[#d6a754]">
                Challenge {getRankLabel(gang, 5)}{!canChallenge && ' · Done'}
              </span>
              <span className="text-[10px] text-[#9896a3]">Rank 3+ &amp; 110 clout coup</span>
            </button>
          )}
        </div>
      </section>

      {isShotCaller && (
        <section className="border border-[#d6a754]/70 bg-[#17130d] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#d6a754]">
              <Swords className="h-3.5 w-3.5" /> {getRankLabel(gang, 5)} Command Deck
            </h4>
            <span className="text-[10px] text-[#9896a3]">You hold the top seat in {gang.name}</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              disabled={!canOrderCrewHit || !resolvedTargetGangId}
              onClick={() => onGangOp('order_crew_hit', resolvedTargetGangId || undefined)}
              className="flex flex-col items-start border border-[#b23a3a]/70 bg-[#1f1313] p-2.5 text-left hover:border-[#d96363] disabled:opacity-40"
            >
              <span className="text-xs font-semibold text-[#ecebe4]">
                Order Crew Turf Hit{!canOrderCrewHit && ' · Done'}
              </span>
              <span className="text-[10px] text-[#9896a3]">Dispatch soldiers on rival block</span>
            </button>
            <button
              type="button"
              disabled={!canBossHit || !resolvedTargetGangId || (gang.treasury ?? 0) < 220}
              onClick={() => onGangOp('crew_boss_hit', resolvedTargetGangId || undefined)}
              className="flex flex-col items-start border border-[#d96363]/80 bg-[#251113] p-2.5 text-left hover:border-[#ecebe4] disabled:opacity-40"
            >
              <span className="text-xs font-semibold text-[#f0a3a3]">
                Crew Boss Hit ($220 box){!canBossHit && ' · Done'}
              </span>
              <span className="text-[10px] text-[#9896a3]">Send squad to wipe rival leader</span>
            </button>
            <button
              type="button"
              disabled={!canShakedown || !resolvedTargetGangId}
              onClick={() => onGangOp('squad_shakedown', resolvedTargetGangId || undefined)}
              className="flex flex-col items-start border border-[#c8963e]/70 bg-[#211a10] p-2.5 text-left hover:border-[#ecebe4] disabled:opacity-40"
            >
              <span className="text-xs font-semibold text-[#d6a754]">
                Squad Shakedown{!canShakedown && ' · Done'}
              </span>
              <span className="text-[10px] text-[#9896a3]">Tax rival corners for cash + box</span>
            </button>
            <button
              type="button"
              disabled={Boolean(gang.cavalryActive) || (gang.treasury ?? 0) < 450}
              onClick={() => onGangOp('call_cavalry')}
              className="flex flex-col items-start border border-[#d6a754]/70 bg-[#211a10] p-2.5 text-left hover:border-[#ecebe4] disabled:opacity-40"
            >
              <span className="text-xs font-semibold text-[#d6a754]">
                {gang.cavalryActive ? 'Cavalry Mobilized' : 'Call Cavalry ($450 box)'}
              </span>
              <span className="text-[10px] text-[#9896a3]">+8 gang str · +12% cohesion · war boost</span>
            </button>
          </div>
        </section>
      )}

      {/* Protection Rackets */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <DollarSign className="h-3.5 w-3.5 text-[#d6a754]" /> Protection Rackets ({rackets.length}/4)
          </h4>
          <span className="text-[10px] text-[#6c6a76]">Set rackets on storefronts from the City Map inspector</span>
        </div>
        {rackets.length === 0 ? (
          <p className="text-[11px] text-[#6c6a76]">No active protection rackets yet. Tap a commercial/downtown block on the map to lean on the shop.</p>
        ) : (
          <div className="divide-y divide-[#262632]">
            {rackets.map((r) => {
              const [c, row] = r.tileId.split(',').map(Number);
              const inActive = isRecordInActiveSector(state, r.sectorKey);
              const remoteCity = isRegionActive(state) && !inActive ? getSectorDisplayName(state, r.sectorKey) : null;
              return (
                <div key={`${r.sectorKey ?? 'C'}:${r.tileId}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-[#ecebe4]">{r.label}</span>
                    {remoteCity && <span className="ml-1.5 text-[10px] text-[#6fa2d4]">· {remoteCity}</span>}
                    <span className="ml-2 text-[10px] text-[#4fb477] tabular-nums">+${r.monthlyCut}/mo</span>
                    <span className="ml-2 text-[10px] text-[#6c6a76]">heat {r.heat}%</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {onSqueezeRacket && (
                      <button
                        type="button"
                        disabled={!canSqueezeRacket}
                        onClick={() => onSqueezeRacket(r.tileId, r.sectorKey)}
                        className="h-7 border border-[#d6a754] bg-[#211a10] px-2 text-[10px] text-[#d6a754] disabled:opacity-40"
                      >
                        {canSqueezeRacket ? 'Squeeze Early' : 'Squeezed'}
                      </button>
                    )}
                    {inActive && (
                      <button
                        type="button"
                        onClick={() => onJumpToTile(c, row)}
                        className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#d8d4c8]"
                      >
                        View Block
                      </button>
                    )}
                    {onDropRacket && (
                      <button
                        type="button"
                        onClick={() => onDropRacket(r.tileId, r.sectorKey)}
                        className="h-7 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
                      >
                        Drop
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tier 5 -> 1 Active Leadership Chain */}
      {(leaders.length > 0 || fallenLeaders.length > 0) && (
        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
              <GitBranch className="h-3.5 w-3.5 text-[#c8963e]" /> Hierarchy &amp; Chain of Command
            </h4>
            {fallenLeaders.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFallen((v) => !v)}
                className="h-6 border border-[#262632] bg-[#0a0a0c] px-2 text-[9px] uppercase text-[#9896a3] hover:text-[#ecebe4]"
              >
                {showFallen ? 'Hide' : 'Show'} Fallen ({fallenLeaders.length})
              </button>
            )}
          </div>
          <div className="divide-y divide-[#262632]">
            {leaders.slice(0, 6).map((l, idx) => (
              <div key={`${l.npcId ?? l.name}_${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[11px] tabular-nums">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="border border-[#262632] bg-[#0a0a0c] px-1.5 py-0.5 text-[9px] font-semibold text-[#d6a754]">
                    T{l.tier}
                  </span>
                  <span className="truncate font-semibold text-[#ecebe4]">{l.name}</span>
                  <span className="text-[10px] text-[#9896a3]">{getRankLabel(gang, l.tier)}</span>
                  {l.status !== 'active' && (
                    <span className="text-[9px] uppercase text-[#d96363]">[{l.status}]</span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 text-[10px]">
                  <span className={l.loyalty >= 65 ? 'text-[#4fb477]' : l.loyalty < 45 ? 'text-[#d96363]' : 'text-[#d8d4c8]'}>
                    Loy {l.loyalty}
                  </span>
                  <span className={l.ambition >= 70 && l.loyalty < 60 ? 'text-[#c8963e]' : 'text-[#9896a3]'}>
                    Amb {l.ambition}
                  </span>
                  <span className="text-[#6c6a76]">Rsp {l.respect}</span>
                </div>
              </div>
            ))}
          </div>
          {showFallen && fallenLeaders.length > 0 && (
            <div className="mt-2 border-t border-[#262632] pt-2">
              <div className="mb-1 text-[10px] font-semibold uppercase text-[#6c6a76]">Fallen Leaders (Permanent)</div>
              <div className="divide-y divide-[#262632]">
                {fallenLeaders.map((f, idx) => (
                  <div key={`${f.npcId ?? f.name}_fallen_${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-1 text-[10px] text-[#6c6a76]">
                    <span className="line-through">{f.name} · T{f.tier}</span>
                    <span className="truncate">{f.cause ?? 'Eliminated'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Crew Roster (Synced directly with People tab!) */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <Users className="h-3.5 w-3.5 text-[#a385e0]" /> Crew Roster ({crewMembers.length} synced in People)
          </h4>
          {crewMembers.length < 6 && (
            <button
              type="button"
              onClick={onSyncRoster}
              className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#d8d4c8]"
            >
              Fill Roster
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {crewMembers.map((m) => (
            <div
              key={m.id}
              className="flex items-center gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5 hover:border-[#d8d4c8]"
            >
              <button
                type="button"
                onClick={() => onOpenNpc(m.id)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <PixelPortrait
                  skinTone={m.skinTone}
                  gender={m.gender}
                  hairStyle={m.hairStyle}
                  hairColor={m.hairColor}
                  facialHair={m.facialHair}
                  earrings={m.earrings}
                  goldChain={m.goldChain}
                  bandanaColor={pal.primary}
                  shirtColor={m.shirtColor}
                  outfitStyle={m.outfitStyle}
                  gangAccessory={m.gangAccessory}
                  scars={m.scars}
                  bruises={m.bruises}
                  age={m.age}
                  inPrison={m.inPrison}
                  traits={m.traits}
                  grudge={m.grudge}
                  stress={m.stress}
                  npcMood={m.mood}
                  lowHp={m.hp <= 30}
                  size={42}
                  seed={m.id}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#ecebe4]">{m.name}</div>
                  <div className="truncate text-[10px] text-[#9896a3]">
                    {m.role} · T{m.crewRank} · {m.inPrison ? `County ${m.prisonMonths}m` : `${m.age}y`}
                  </div>
                  <div className="text-[10px] tabular-nums">
                    <span className={m.bond >= 20 ? 'text-[#4fb477]' : m.bond < 0 ? 'text-[#d96363]' : 'text-[#d8d4c8]'}>
                      Bond {m.bond >= 0 ? `+${m.bond}` : m.bond}
                    </span>
                    {m.grudge !== 'none' && <span className="ml-1.5 text-[#c8963e] uppercase">{m.grudge}</span>}
                  </div>
                  {m.alive && (() => {
                    const cStats = ensureTrackedNpcStats(m);
                    const hpCol = cStats.hp < 35 ? '#e04848' : cStats.hp < 65 ? '#c8963e' : '#4fb477';
                    const moodCol = cStats.mood <= 28 ? '#d96363' : cStats.mood >= 74 ? '#6fa2d4' : '#9896a3';
                    return (
                      <div className="mt-1 grid grid-cols-3 gap-1.5 text-[9px] tabular-nums">
                        <div>
                          <div className="flex justify-between text-[#7c7a86]">
                            <span>HP</span>
                            <span style={{ color: hpCol }}>{cStats.hp}</span>
                          </div>
                          <div className="mt-0.5 h-1 w-full bg-[#15151c]">
                            <div className="h-full" style={{ width: `${cStats.hp}%`, backgroundColor: hpCol }} />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-[#7c7a86]">
                            <span>STR</span>
                            <span className="text-[#f2f2f0]">{cStats.stress}</span>
                          </div>
                          <div className="mt-0.5 h-1 w-full bg-[#15151c]">
                            <div className="h-full bg-[#f2f2f0]" style={{ width: `${cStats.stress}%` }} />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-[#7c7a86]">
                            <span>MOOD</span>
                            <span style={{ color: moodCol }}>{cStats.mood}</span>
                          </div>
                          <div className="mt-0.5 h-1 w-full bg-[#15151c]">
                            <div className="h-full" style={{ width: `${cStats.mood}%`, backgroundColor: moodCol }} />
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </button>
              {isShotCaller && m.name !== p.name && (
                <button
                  type="button"
                  onClick={() => onGangOp('kick_member', undefined, m.id)}
                  className="h-7 shrink-0 border border-[#5a2828] bg-[#1f1313] px-2 text-[9px] font-semibold text-[#e08282] hover:border-[#d96363]"
                >
                  Kick
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Regional Crew Network (Border Raids, Sister Sets & Cross-Sector Pacts) */}
      {isRegionActive(state) && (() => {
        const links = getRegionalGangLinks(state);
        const reinforceCd = gang.lastReinforceTurn !== undefined ? Math.max(0, 2 - (state.turn - gang.lastReinforceTurn)) : 0;
        const raidCd = gang.lastBorderRaidTurn !== undefined ? Math.max(0, 3 - (state.turn - gang.lastBorderRaidTurn)) : 0;
        const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
        return (
          <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                <GitBranch className="h-3.5 w-3.5 text-[#d6a754]" /> Regional Crew Network
              </h4>
              <span className="text-[10px] text-[#9896a3] tabular-nums">
                {links.length > 0 ? `${links.length} scouted crew${links.length === 1 ? '' : 's'}` : 'No neighbors scouted'}
                {reinforceCd > 0 ? ` · Runners ${reinforceCd}m` : ''}
                {raidCd > 0 ? ` · Raid cd ${raidCd}m` : ''}
              </span>
            </div>
            {links.length === 0 ? (
              <p className="text-[11px] text-[#9896a3]">
                Visit a neighboring city or town to reveal rival crews, back a sister set, or run cross-border raids.
              </p>
            ) : (
              <div className="divide-y divide-[#262632]">
                {links.map((lk) => {
                  const isSister = lk.parentRegionalGangId === gang.id;
                  const canReinforce = !isJailed && reinforceCd === 0 && state.player.cash >= 150 && (isSister || lk.posture === 'allied');
                  const canPact = !isJailed && state.player.cash >= 120 && lk.posture !== 'allied';
                  const canRaid = !isJailed && lk.adjacent && !isSister && gang.strength >= 35 && raidCd === 0;
                  const postureText =
                    isSister
                      ? 'Sister Set'
                      : lk.posture === 'allied'
                        ? 'Ally · Peace'
                        : lk.posture === 'hostile'
                          ? 'Hostile'
                          : lk.posture === 'strained'
                            ? 'Strained'
                            : 'Neutral';
                  const postureTone =
                    isSister || lk.posture === 'allied'
                      ? 'text-[#4fb477]'
                      : lk.posture === 'hostile'
                        ? 'text-[#d96363]'
                        : lk.posture === 'strained'
                          ? 'text-[#d6a754]'
                          : 'text-[#9896a3]';
                  return (
                    <div key={`${lk.sectorKey}_${lk.gangId}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 shrink-0 border border-[#0a0a0c]"
                            style={{ backgroundColor: lk.color }}
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-[#ecebe4]">{lk.name}</span>
                          <span className="text-[10px] text-[#9896a3]">[{lk.tag}]</span>
                          <span className={`text-[10px] font-medium ${postureTone}`}>{postureText}</span>
                        </div>
                        <div className="text-[10px] text-[#9896a3] tabular-nums">
                          {lk.sectorName} ({lk.sectorKey}){lk.adjacent ? ' · Border' : ''} · Str {lk.strength} · {lk.turfCount} blocks
                          {lk.borderRaid ? (
                            <span className="text-[#d96363]"> · Raid Alert ({lk.borderRaid.aggressorTag})</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onOpenRegionSector && (
                          <button
                            type="button"
                            onClick={() => onOpenRegionSector(lk.sectorKey)}
                            className="h-8 border border-[#262632] bg-[#0a0a0c] px-2.5 text-[10px] text-[#d8d4c8] hover:border-[#d8d4c8] whitespace-nowrap"
                          >
                            Map
                          </button>
                        )}
                        {onReinforceSatellite && (isSister || lk.posture === 'allied') && (
                          <button
                            type="button"
                            disabled={!canReinforce}
                            onClick={() => onReinforceSatellite(lk.sectorKey, lk.gangId)}
                            className="h-8 border border-[#2e8b57] bg-[#132118] px-2.5 text-[10px] font-medium text-[#4fb477] hover:border-[#4fb477] disabled:opacity-40 whitespace-nowrap"
                          >
                            Back $150
                          </button>
                        )}
                        {onBrokerPact && !isSister && lk.posture !== 'allied' && (
                          <button
                            type="button"
                            disabled={!canPact}
                            onClick={() => onBrokerPact(lk.sectorKey, lk.gangId)}
                            className="h-8 border border-[#4a7ba7] bg-[#121c26] px-2.5 text-[10px] font-medium text-[#6fa2d4] hover:border-[#6fa2d4] disabled:opacity-40 whitespace-nowrap"
                          >
                            Pact $120
                          </button>
                        )}
                        {onBorderRaid && !isSister && (
                          <button
                            type="button"
                            disabled={!canRaid}
                            title={!lk.adjacent ? 'Must be an adjacent sector' : gang.strength < 35 ? 'Requires 35+ strength' : undefined}
                            onClick={() => onBorderRaid(lk.sectorKey, lk.gangId)}
                            className="h-8 border border-[#b23a3a] bg-[#1f1313] px-2.5 text-[10px] font-medium text-[#e08282] hover:border-[#d96363] disabled:opacity-40 whitespace-nowrap"
                          >
                            Border Raid
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* 5-State Diplomacy Matrix */}
      {(() => {
        const diploAccess = getDiplomacyAccess(state, gang);
        return (
          <section className="border border-[#262632] bg-[#111115] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                <Handshake className="h-3.5 w-3.5 text-[#6fa2d4]" /> Street Diplomacy ({rivals.length} active factions)
              </h4>
              <span className="text-[10px] text-[#9896a3]">
                {diploAccess.canBloodWar
                  ? 'Full Authority (Shot Caller)'
                  : diploAccess.canDiplo
                    ? `${STREET_RANKS[diploAccess.rankIndex]?.title ?? 'Lieutenant'} · Blood/Merge: Shot Caller`
                    : `Requires ${diploAccess.requiredRankLabel}+ or Shot Caller`}
              </span>
            </div>
            {!diploAccess.canDiplo && (
              <div className="border border-[#3a3220] bg-[#16130e] px-3 py-2 text-[11px] text-[#c8963e]">
                Locked — you are currently <strong>{STREET_RANKS[diploAccess.rankIndex]?.title ?? 'Nobody'}</strong>. Climb to{' '}
                <strong>{diploAccess.requiredRankLabel}</strong> ({STREET_RANKS[4]?.cloutReq ?? 175} clout) or take the Shot Caller seat to negotiate truces, alliances, or beef.
              </div>
            )}
            <div className="divide-y divide-[#262632]">
              {rivals.map((r) => {
                const tr = getPairTreaty(gang, r.id);
                const turnsLeft = tr.untilTurn ? Math.max(0, tr.untilTurn - state.turn) : 0;
                const sharesBorder = adjSet.has(r.id);
                const rParent = getParentGang(state, r);
                const setRel = getSetTransferRelation(gang, r);
                const canDiplo = diploAccess.canDiplo && canUseTurnAction(state, `gang:diplo:${r.id}`, 1);
                const canBlood = diploAccess.canBloodWar && canUseTurnAction(state, `gang:diplo:${r.id}`, 1);
                return (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                      <PaletteSwatch gang={r} size="sm" />
                      <span className="font-semibold text-[#ecebe4]">{r.name}</span>
                      <span className="text-[10px] text-[#9896a3]">[{r.tag}]</span>
                      {rParent && (
                        <span className="text-[10px] text-[#9896a3]">
                          · {r.betrayedParent ? `ex-${rParent.tag}` : `set/${rParent.tag}`}
                        </span>
                      )}
                      {setRel.isOnGoodTerms && (
                        <span className="text-[10px] text-[#4fb477]">
                          · {setRel.relationLabel}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-semibold capitalize ${
                          tr.status === 'blood'
                            ? 'text-[#d96363]'
                            : tr.status === 'alliance'
                              ? 'text-[#6fa2d4]'
                              : tr.status === 'truce'
                                ? 'text-[#4fb477]'
                                : tr.status === 'beef'
                                  ? 'text-[#c8963e]'
                                  : 'text-[#9896a3]'
                        }`}
                      >
                        {tr.status === 'truce'
                          ? `Truce${turnsLeft > 0 ? ` (${turnsLeft}m)` : ''}`
                          : tr.status}
                      </span>
                      {tr.disrespect > 0 && (
                        <span className="text-[10px] text-[#9896a3] tabular-nums">· Dis {tr.disrespect}%</span>
                      )}
                      {sharesBorder && (
                        <span className="text-[10px] text-[#d6a754]">· Border</span>
                      )}
                      {r.cavalryActive && (
                        <span className="text-[10px] font-medium text-[#f0a3a3]">
                          · Cavalry
                        </span>
                      )}
                      {diploAccess.canDiplo && !canUseTurnAction(state, `gang:diplo:${r.id}`, 1) && (
                        <span className="text-[10px] text-[#9896a3]">· Done</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {setRel.isOnGoodTerms && (
                        <button
                          type="button"
                          onClick={() => onAttemptJoin(r.id)}
                          className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] font-semibold text-[#4fb477] hover:border-[#ecebe4]"
                        >
                          Transfer
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canDiplo}
                        title={!diploAccess.canDiplo ? `Requires ${diploAccess.requiredRankLabel}+ or Shot Caller` : undefined}
                        onClick={() => onGangOp('truce', r.id)}
                        className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                      >
                        Truce ${tr.status === 'blood' ? '1,200' : '600'}
                      </button>
                      {tr.status !== 'alliance' && tr.status !== 'blood' && tr.status !== 'beef' && (
                        <button
                          type="button"
                          disabled={!canDiplo}
                          title={!diploAccess.canDiplo ? `Requires ${diploAccess.requiredRankLabel}+ or Shot Caller` : undefined}
                          onClick={() => onGangOp('propose_alliance', r.id)}
                          className="h-7 border border-[#4a7ba7] bg-[#121c26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                        >
                          Ally
                        </button>
                      )}
                      {isShotCaller && tr.status === 'alliance' && (
                        <button
                          type="button"
                          disabled={!canBlood}
                          onClick={() => onGangOp('merge_set', r.id)}
                          className="h-7 border border-[#d6a754] bg-[#211a10] px-2 text-[10px] text-[#d6a754] disabled:opacity-40"
                        >
                          Merge
                        </button>
                      )}
                      {tr.status !== 'beef' && tr.status !== 'blood' && (
                        <button
                          type="button"
                          disabled={!canDiplo}
                          title={!diploAccess.canDiplo ? `Requires ${diploAccess.requiredRankLabel}+ or Shot Caller` : undefined}
                          onClick={() => onGangOp('declare_beef', r.id)}
                          className="h-7 border border-[#c8963e]/80 bg-[#211a10] px-2 text-[10px] text-[#c8963e] disabled:opacity-40"
                        >
                          Beef
                        </button>
                      )}
                      {tr.status !== 'blood' && (
                        <button
                          type="button"
                          disabled={!canBlood}
                          title={!diploAccess.canBloodWar ? 'Shot Caller seat required' : undefined}
                          onClick={() => onGangOp('declare_blood', r.id)}
                          className="h-7 border border-[#b23a3a] bg-[#1f1313] px-2 text-[10px] text-[#e08282] disabled:opacity-40"
                        >
                          Blood
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}
      {onSetState && (
        <MusicImprintPanel state={state} onSetState={onSetState} onToast={onToast} context="crews" />
      )}
    </div>
  );
};

// Re-export convenience types
export type { CreateNpcFn };
export { dropRacket, runGangOperation, squeezeRacket };
