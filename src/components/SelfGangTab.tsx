import React from 'react';
import {
  Crosshair,
  DollarSign,
  Flag,
  Handshake,
  Shield,
  ShieldAlert,
  Swords,
  UserPlus,
  Users,
} from 'lucide-react';
import { INITIATION_LABELS, STREET_RANKS } from '../game/data';
import { runGangOperation, type CreateNpcFn, type GangOpId } from '../game/gangOps';
import type { GangId, GameState, Npc } from '../game/types';
import { PixelPortrait } from './PixelPortrait';

interface SelfGangTabProps {
  state: GameState;
  onAttemptJoin: (gangId: GangId) => void;
  onStepDown: () => void;
  onMeetCrew: () => void;
  onGangOp: (op: GangOpId, targetGangId?: GangId, targetNpcId?: string) => void;
  onOpenNpc: (npcId: string) => void;
  onJumpToTile: (col: number, row: number) => void;
  onSyncRoster: () => void;
}

export const SelfGangTab: React.FC<SelfGangTabProps> = ({
  state,
  onAttemptJoin,
  onStepDown,
  onMeetCrew,
  onGangOp,
  onOpenNpc,
  onJumpToTile,
  onSyncRoster,
}) => {
  const p = state.player;
  const gang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) ?? null : null;

  // If NOT in a gang, show full Crews & Initiation Hub
  if (!gang) {
    return (
      <div className="space-y-4">
        <section className="border border-[#262632] bg-[#111115] p-4">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-[#a385e0]" />
            <h3 className="text-sm font-semibold text-[#ecebe4]">Unaffiliated · Crews &amp; Initiations</h3>
          </div>
          <p className="mt-1 text-[11px] text-[#9896a3]">
            Join a street crew to unlock turf hits, weekly cuts, gang orders, treasury ops, diplomacy, and a full roster of crew members in <span className="text-[#ecebe4]">People</span>.
          </p>
          {p.activeInitiation && (
            <div className="mt-2.5 border border-[#c8963e]/60 bg-[#1e1810] px-3 py-2 text-[11px] text-[#d6a754]">
              Active Initiation: {p.activeInitiation.label} ({p.activeInitiation.progress}/{p.activeInitiation.target})
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {state.gangs.map((g) => {
            const turf = state.tiles.filter((t) => !t.isRoad && t.gangId === g.id).length;
            const info = INITIATION_LABELS[g.initiationType];
            return (
              <section key={g.id} className="border border-[#262632] bg-[#111115] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-3 w-3 shrink-0" style={{ backgroundColor: g.color }} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#ecebe4] truncate">
                        {g.name} <span className="text-[10px] font-normal text-[#6c6a76]">[{g.tag}]</span>
                      </div>
                      <div className="text-[10px] text-[#9896a3] truncate">{g.vibe}</div>
                    </div>
                  </div>
                  <span className="text-[10px] text-[#9896a3] tabular-nums shrink-0">{turf} blocks · str {g.strength}</span>
                </div>
                <div className="border-t border-[#262632] pt-2 text-[10px] text-[#d8d4c8]">
                  Entry: <span className="text-[#ecebe4] font-medium">{info.name}</span> — {info.req}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] text-[#6c6a76] truncate">Lead: {g.leaderName}</span>
                  <button
                    type="button"
                    onClick={() => onAttemptJoin(g.id)}
                    className="h-8 border px-3 text-[11px] font-semibold text-[#ecebe4] hover:bg-[#18181f]"
                    style={{ borderColor: g.color }}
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

  const crewMembers: Npc[] = state.npcs.filter((n) => n.alive && n.gangId === gang.id).sort((a, b) => b.crewRank - a.crewRank || b.bond - a.bond);
  const turfTiles = state.tiles.filter((t) => !t.isRoad && t.gangId === gang.id);
  const rankMeta = STREET_RANKS[p.streetRankIndex] ?? STREET_RANKS[1];
  const nextRank = STREET_RANKS[p.streetRankIndex + 1];
  const mission = p.activeMission;
  const rivals = state.gangs.filter((g) => g.id !== gang.id && g.isActive);
  const alliesCount = crewMembers.filter((n) => !n.inPrison && n.bond >= 20).length;
  const isShotCaller = gang.leaderName === p.name;

  return (
    <div className="space-y-4">
      {/* Gang Header */}
      <section className="border bg-[#111115] p-4" style={{ borderColor: gang.color }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 shrink-0" style={{ backgroundColor: gang.color }} />
              <h3 className="text-sm font-semibold text-[#ecebe4]">
                {gang.name} <span className="text-[11px] font-normal text-[#9896a3]">[{gang.tag}]</span>
              </h3>
              {isShotCaller && (
                <span className="border border-[#d6a754]/70 bg-[#211a10] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#d6a754]">
                  Shot Caller
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[#9896a3]">
              Your Rank: <span className="text-[#ecebe4] font-medium">{rankMeta.title}</span>
              {nextRank ? ` (next: ${nextRank.title} at ${nextRank.cloutReq} clout)` : ' (Top Seat)'} · Lead:{' '}
              <span className="text-[#d6a754]">{gang.leaderName}</span>
            </p>
            <p className="mt-0.5 text-[10px] text-[#6c6a76]">
              Loyal backups (+20 bond): {alliesCount}{gang.cavalryActive ? ' · Cavalry Active' : ''} · {gang.lastMove}
            </p>
          </div>
          <button
            type="button"
            onClick={onStepDown}
            className="h-8 border border-[#b23a3a]/70 bg-[#1f1313] px-2.5 text-[10px] font-medium text-[#e08282]"
          >
            Step Down
          </button>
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

      {/* Active Order / Mission */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <Swords className="h-3.5 w-3.5 text-[#d6a754]" /> Shot Caller Orders
          </h4>
          {!mission && (
            <button
              type="button"
              onClick={() => onGangOp('request_mission')}
              className="h-7 border border-[#d6a754] bg-[#211a10] px-2.5 text-[10px] font-semibold text-[#ecebe4]"
            >
              Get New Order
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
                onClick={() => onGangOp('execute_mission')}
                className="h-8 border border-[#4fb477] bg-[#132018] px-3 text-[11px] font-semibold text-[#ecebe4]"
              >
                Run Order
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
        <h4 className="text-xs font-semibold text-[#ecebe4]">Crew Operations</h4>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => onGangOp('hit_turf')}
            className="flex flex-col items-start border border-[#b23a3a]/70 bg-[#1f1313] p-2.5 text-left hover:border-[#d96363]"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <Flag className="h-3 w-3 text-[#d96363]" /> Hit Rival Turf
            </span>
            <span className="text-[10px] text-[#9896a3]">Flip a block on the map</span>
          </button>
          <button
            type="button"
            onClick={() => onGangOp('collect_cut')}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477]"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <DollarSign className="h-3 w-3 text-[#4fb477]" /> Collect Cut
            </span>
            <span className="text-[10px] text-[#9896a3]">Sweep envelopes ({turfTiles.length} blocks)</span>
          </button>
          <button
            type="button"
            onClick={() => onGangOp('donate_treasury')}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#d6a754]"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <Shield className="h-3 w-3 text-[#d6a754]" /> Kick In $100
            </span>
            <span className="text-[10px] text-[#9896a3]">+treasury · +clout · +lead bond</span>
          </button>
          <button
            type="button"
            onClick={() => onGangOp('cool_heat')}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#6fa2d4]"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <ShieldAlert className="h-3 w-3 text-[#6fa2d4]" /> Cool Crew Heat ($120 box)
            </span>
            <span className="text-[10px] text-[#9896a3]">-22 gang heat · lowers raid risk</span>
          </button>
          <button
            type="button"
            onClick={onMeetCrew}
            className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#a385e0]"
          >
            <span className="flex items-center gap-1 text-xs font-semibold text-[#ecebe4]">
              <UserPlus className="h-3 w-3 text-[#a385e0]" /> Link Up New Member
            </span>
            <span className="text-[10px] text-[#9896a3]">Adds new crew NPC to People</span>
          </button>
          {!isShotCaller && (
            <button
              type="button"
              onClick={() => onGangOp('challenge_leader')}
              className="flex flex-col items-start border border-[#c8963e]/70 bg-[#211a10] p-2.5 text-left hover:border-[#d6a754]"
            >
              <span className="text-xs font-semibold text-[#d6a754]">Challenge Shot Caller</span>
              <span className="text-[10px] text-[#9896a3]">Rank 3+ &amp; 110 clout coup</span>
            </button>
          )}
        </div>
      </section>

      {isShotCaller && (
        <section className="border border-[#d6a754]/70 bg-[#17130d] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#d6a754]">
              <Swords className="h-3.5 w-3.5" /> Shot Caller Command Deck
            </h4>
            <span className="text-[10px] text-[#9896a3]">You hold the top seat in {gang.name}</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onGangOp('order_crew_hit')}
              className="flex flex-col items-start border border-[#b23a3a]/70 bg-[#1f1313] p-2.5 text-left hover:border-[#d96363]"
            >
              <span className="text-xs font-semibold text-[#ecebe4]">Order Crew Turf Hit</span>
              <span className="text-[10px] text-[#9896a3]">Dispatch free soldiers to flip a block</span>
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
                  bandanaColor={gang.color}
                  scars={m.scars}
                  bruises={m.bruises}
                  age={m.age}
                  inPrison={m.inPrison}
                  size={42}
                  seed={m.id}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#ecebe4]">{m.name}</div>
                  <div className="truncate text-[10px] text-[#9896a3]">
                    {m.role} · R{m.crewRank} · {m.inPrison ? `County ${m.prisonMonths}m` : `${m.age}y`}
                  </div>
                  <div className="text-[10px] tabular-nums">
                    <span className={m.bond >= 20 ? 'text-[#4fb477]' : m.bond < 0 ? 'text-[#d96363]' : 'text-[#d8d4c8]'}>
                      Bond {m.bond >= 0 ? `+${m.bond}` : m.bond}
                    </span>
                    {m.grudge !== 'none' && <span className="ml-1.5 text-[#c8963e] uppercase">{m.grudge}</span>}
                  </div>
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

      {/* Diplomacy */}
      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
          <Handshake className="h-3.5 w-3.5 text-[#6fa2d4]" /> Rival Diplomacy
        </h4>
        <div className="divide-y divide-[#262632]">
          {rivals.map((r) => {
            const treaty = gang.treaties?.[r.id];
            const tStatus = treaty?.status ?? 'neutral';
            const turnsLeft = treaty?.untilTurn ? Math.max(0, treaty.untilTurn - state.turn) : 0;
            return (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="h-2.5 w-2.5 shrink-0" style={{ backgroundColor: r.color }} />
                  <span className="font-semibold text-[#ecebe4]">{r.name}</span>
                  <span
                    className={`text-[10px] font-semibold uppercase ${
                      tStatus === 'war' || r.grudge === 'blood'
                        ? 'text-[#d96363]'
                        : tStatus === 'ceasefire'
                          ? 'text-[#4fb477]'
                          : tStatus === 'beef' || r.grudge === 'beef'
                            ? 'text-[#c8963e]'
                            : 'text-[#6c6a76]'
                    }`}
                  >
                    {tStatus === 'ceasefire'
                      ? `cease-fire${turnsLeft > 0 ? ` (${turnsLeft}m)` : ''}`
                      : tStatus !== 'neutral'
                        ? tStatus
                        : r.grudge === 'none'
                          ? 'calm'
                          : r.grudge}
                  </span>
                  {r.cavalryActive && (
                    <span className="border border-[#b23a3a] bg-[#211313] px-1.5 py-0.5 text-[9px] text-[#f0a3a3]">
                      Cavalry
                    </span>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onGangOp('truce', r.id)}
                    className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]"
                  >
                    Cease-Fire $80
                  </button>
                  <button
                    type="button"
                    onClick={() => onGangOp('declare_beef', r.id)}
                    className="h-7 border border-[#b23a3a] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
                  >
                    War
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

// Re-export convenience types
export type { CreateNpcFn };
export { runGangOperation };
