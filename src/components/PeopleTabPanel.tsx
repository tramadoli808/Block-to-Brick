import React, { useMemo, useState } from 'react';
import { Footprints, UserPlus, X } from 'lucide-react';
import { playSfx } from '../game/audio';
import { INITIATION_LABELS, MONTHS } from '../game/data';
import {
  RELATIONSHIP_ACTIONS,
  borrowWeaponFromNpc,
  canShareWeaponWithNpc,
  formatPersonName,
  getKarmaPrice,
  getRelationshipActionRule,
  getZodiacSign,
  normalizeBirthMonth,
  pronouns,
  retrieveWeaponFromNpc,
} from '../game/engine';
import { getSetTransferRelation } from '../game/gangPolitics';
import { getRehabCost, getSpiralLabel, resolveNpcSpiralAction } from '../game/hoodCulture';
import { getNpcParentIds, playerEntityId, resolveEntityName } from '../game/lineage';
import { ensureTrackedNpcStats, getNpcStatusSummary, isTrackedNpc } from '../game/npcStats';
import {
  REGION_SLOTS,
  getNpcSectorKey,
  getSectorDisplayName,
  isNpcInActiveSector,
  isWaterSector,
} from '../game/region';
import type {
  GameState,
  GangId,
  Npc,
  NpcGroup,
  RegionSectorKey,
  RelationshipActionId,
  Tile,
} from '../game/types';
import { canUseTurnAction } from '../game/utils';
import { PixelPortrait } from './PixelPortrait';

function isCloseNpc(n: Npc): boolean {
  return (
    n.group === 'family' ||
    n.group === 'partner' ||
    n.group === 'crew' ||
    Boolean(n.isChild) ||
    Boolean(n.married) ||
    Boolean(n.engaged) ||
    n.role === 'Ex-Cellmate' ||
    n.role === 'Ex-Inmate' ||
    n.role === 'Cellmate' ||
    (n.alive && n.bond >= 25)
  );
}

export interface PeopleTabPanelProps {
  state: GameState;
  regionEnabled: boolean;
  selectedNpcId: string | null;
  onSelectNpc: (id: string | null) => void;
  currentTile: Tile | null;
  onMeetAtTile: (tile: Tile | null) => void;
  onTriggerEncounter: () => void;
  onAttemptJoinGang: (gangId: GangId) => void;
  onOpenRegionSector: (sectorKey: RegionSectorKey) => void;
  onNpcActionClick: (npc: Npc, action: RelationshipActionId) => void;
  onMoveNpcToSector: (npcId: string, targetKey: RegionSectorKey, permanent: boolean) => void;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast: (msg: string) => void;
}

export const PeopleTabPanel: React.FC<PeopleTabPanelProps> = React.memo(({
  state,
  regionEnabled,
  selectedNpcId,
  onSelectNpc,
  currentTile,
  onMeetAtTile,
  onTriggerEncounter,
  onAttemptJoinGang,
  onOpenRegionSector,
  onNpcActionClick,
  onMoveNpcToSector,
  onSetState,
  onToast,
}) => {
  const [peopleFilter, setPeopleFilter] = useState<'all' | NpcGroup | 'prison'>('all');
  const [peopleCloseness, setPeopleCloseness] = useState<'all' | 'close' | 'not_close'>('all');
  const [peopleLocationFilter, setPeopleLocationFilter] = useState<'all' | 'here'>('all');
  const [dossierMoveDest, setDossierMoveDest] = useState<RegionSectorKey>('E');

  const selectedNpc = useMemo(
    () => state.npcs.find((n) => n.id === selectedNpcId) ?? null,
    [state.npcs, selectedNpcId]
  );

  const filteredNpcs = useMemo(
    () =>
      state.npcs.filter((n) => {
        if (regionEnabled && peopleLocationFilter === 'here' && !isNpcInActiveSector(state, n)) return false;
        if (peopleFilter === 'prison') return n.alive && n.inPrison;
        if (peopleFilter !== 'all' && n.group !== peopleFilter) return false;
        return true;
      }),
    [state, regionEnabled, peopleLocationFilter, peopleFilter]
  );

  const closeNpcs = useMemo(() => filteredNpcs.filter(isCloseNpc), [filteredNpcs]);
  const notCloseNpcs = useMemo(() => filteredNpcs.filter((n) => !isCloseNpc(n)), [filteredNpcs]);
  const aliveCount = useMemo(() => state.npcs.filter((n) => n.alive).length, [state.npcs]);

  const gangById = useMemo(() => new Map(state.gangs.map((g) => [g.id, g])), [state.gangs]);

  const renderNpcCard = (npc: Npc) => {
    const gColor = npc.gangId ? gangById.get(npc.gangId)?.color ?? null : null;
    return (
      <button
        key={npc.id}
        type="button"
        onClick={() => {
          onSelectNpc(npc.id);
          playSfx('click', state.settings.muted);
        }}
        className={`flex items-center gap-3 border bg-[#111115] p-3 text-left transition-colors hover:bg-[#18181f] ${
          selectedNpcId === npc.id ? 'border-[#d8d4c8]' : 'border-[#262632]'
        }`}
      >
        <PixelPortrait
          skinTone={npc.skinTone}
          gender={npc.gender}
          hairStyle={npc.hairStyle}
          hairColor={npc.hairColor}
          facialHair={npc.facialHair}
          earrings={npc.earrings}
          goldChain={npc.goldChain}
          bandanaColor={gColor}
          shirtColor={npc.shirtColor}
          outfitStyle={npc.outfitStyle}
          gangAccessory={npc.gangAccessory}
          scars={npc.scars}
          bruises={npc.bruises}
          age={npc.age}
          inPrison={npc.inPrison}
          suit={npc.suit}
          glasses={npc.glasses}
          traits={npc.traits}
          grudge={npc.grudge}
          stress={npc.stress}
          npcMood={npc.mood}
          lowHp={npc.hp <= 30}
          dead={!npc.alive}
          size={48}
          seed={npc.id}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className={`truncate text-xs font-semibold ${npc.alive ? 'text-[#ecebe4]' : 'text-[#6c6a76] line-through'}`}>
              {formatPersonName(npc)}
            </span>
            {npc.grudge !== 'none' && (
              <span className={`text-[9px] font-semibold uppercase ${npc.grudge === 'blood' ? 'text-[#d96363]' : 'text-[#c8963e]'}`}>
                {npc.grudge}
              </span>
            )}
          </div>
          <p className="truncate text-[10px] text-[#9896a3]">
            {npc.role} · {npc.inPrison ? `County ${npc.prisonMonths}m` : npc.alive ? `${npc.age}y (${MONTHS[normalizeBirthMonth(npc.birthMonth) - 1]}) · ${npc.gender}` : 'Dead'}
            {regionEnabled && npc.alive && !npc.inPrison ? (
              <span
                className={
                  npc.travelState?.kind === 'fleeing'
                    ? 'text-[#d96363]'
                    : isNpcInActiveSector(state, npc)
                      ? 'text-[#9896a3]'
                      : 'text-[#6fa2d4]'
                }
              >
                {' '}
                · {npc.travelState?.kind === 'fleeing' ? 'Fled → ' : 'In '}
                {getSectorDisplayName(state, getNpcSectorKey(npc))}
                {npc.travelState
                  ? ` (${Math.max(1, npc.travelState.returnTurn - state.turn)}m)`
                  : ''}
              </span>
            ) : null}
            {(() => {
              const myId = playerEntityId(state.player.timelineGen);
              const parNames = getNpcParentIds(npc)
                .filter((id) => id !== myId)
                .map((id) => resolveEntityName(state, id))
                .filter((x): x is string => Boolean(x));
              return parNames.length > 0 ? ` · of ${parNames[0].split(' ')[0]}` : '';
            })()}
          </p>
          <p className="mt-0.5 text-[10px] tabular-nums">
            <span className={npc.bond >= 0 ? 'text-[#4fb477]' : 'text-[#d96363]'}>Bond {npc.bond > 0 ? `+${npc.bond}` : npc.bond}</span>
            {npc.romance > 0 && <span className="ml-2 text-[#a385e0]">Rom {npc.romance}</span>}
            {npc.affairWithPlayer && <span className="ml-2 text-[#d96363]">Affair</span>}
            {npc.cheatedOnPlayer && <span className="ml-2 text-[#e08282]">Cheated</span>}
            {(npc.suspicion ?? 0) > 0 && <span className="ml-2 text-[#c8963e]">Susp {npc.suspicion}%</span>}
            {npc.spiral && <span className="ml-2 text-[#d96363]">{getSpiralLabel(npc)}</span>}
            {!npc.spiral && npc.lastPressedTurn !== undefined && state.turn - npc.lastPressedTurn <= 2 && (
              <span className="ml-2 text-[#d96363]">Pressed</span>
            )}
            {npc.lastLossTurn !== undefined && state.turn - npc.lastLossTurn <= 3 && (
              <span className="ml-2 text-[#d96363]">Grieving</span>
            )}
          </p>
          {npc.alive && isTrackedNpc(npc) && (() => {
            const nStats = ensureTrackedNpcStats(npc);
            const hpCol = nStats.hp < 35 ? '#e04848' : nStats.hp < 65 ? '#c8963e' : '#4fb477';
            const moodCol = nStats.mood <= 28 ? '#d96363' : nStats.mood >= 74 ? '#6fa2d4' : '#9896a3';
            return (
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[9px] tabular-nums">
                <div>
                  <div className="flex justify-between text-[#7c7a86]">
                    <span>HP</span>
                    <span style={{ color: hpCol }}>{nStats.hp}</span>
                  </div>
                  <div className="mt-0.5 h-1 w-full bg-[#0e0e13]">
                    <div className="h-full" style={{ width: `${nStats.hp}%`, backgroundColor: hpCol }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[#7c7a86]">
                    <span>STR</span>
                    <span className="text-[#f2f2f0]">{nStats.stress}</span>
                  </div>
                  <div className="mt-0.5 h-1 w-full bg-[#0e0e13]">
                    <div className="h-full bg-[#f2f2f0]" style={{ width: `${nStats.stress}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[#7c7a86]">
                    <span>MOOD</span>
                    <span style={{ color: moodCol }}>{nStats.mood}</span>
                  </div>
                  <div className="mt-0.5 h-1 w-full bg-[#0e0e13]">
                    <div className="h-full" style={{ width: `${nStats.mood}%`, backgroundColor: moodCol }} />
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </button>
    );
  };

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className="touch-scroll flex-1 overflow-y-auto px-3 pt-3.5 pb-8 sm:px-5 sm:py-4">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-semibold text-[#ecebe4]">
                People · <span className="font-normal text-[#9896a3] tabular-nums">{aliveCount} alive</span>
              </h2>
              {!state.prison && (
                <>
                  <button
                    type="button"
                    disabled={!canUseTurnAction(state, 'tile:meet', 1)}
                    onClick={() => onMeetAtTile(currentTile)}
                    className="inline-flex h-7 items-center gap-1 border border-[#4fb477]/70 bg-[#132018] px-2 text-[10px] font-medium text-[#4fb477] hover:bg-[#1a2c21] disabled:opacity-40"
                  >
                    <UserPlus className="h-3 w-3" /> {canUseTurnAction(state, 'tile:meet', 1) ? 'Meet Local' : 'Meet Local (Done)'}
                  </button>
                  <button
                    type="button"
                    disabled={!canUseTurnAction(state, 'encounter:walk', 1)}
                    onClick={onTriggerEncounter}
                    className="inline-flex h-7 items-center gap-1 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] font-medium text-[#d6a754] hover:bg-[#2a2114] disabled:opacity-40"
                  >
                    <Footprints className="h-3 w-3" /> {canUseTurnAction(state, 'encounter:walk', 1) ? 'Walk Block' : 'Walk Block (Done)'}
                  </button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {regionEnabled && (
                <>
                  {(['all', 'here'] as const).map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setPeopleLocationFilter(loc)}
                      className={`h-7 border px-2 text-[10px] font-semibold ${
                        peopleLocationFilter === loc
                          ? 'border-[#c8963e] bg-[#211a10] text-[#d6a754]'
                          : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                      }`}
                    >
                      {loc === 'all' ? 'All Cities' : state.city.name}
                    </button>
                  ))}
                  <span className="mx-0.5 text-[#262632]">|</span>
                </>
              )}
              {(['all', 'family', 'homie', 'partner', 'crew', 'rival', 'prison'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setPeopleFilter(g)}
                  className={`h-7 border px-2 text-[10px] capitalize ${peopleFilter === g ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                >
                  {g === 'prison' ? 'In County' : g}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#262632] pb-2">
            {([
              { id: 'all', label: `All (${filteredNpcs.length})` },
              { id: 'close', label: `Close (${closeNpcs.length})` },
              { id: 'not_close', label: `Not Close (${notCloseNpcs.length})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeopleCloseness(tab.id)}
                className={`h-7 border px-2.5 text-[10px] font-semibold ${
                  peopleCloseness === tab.id
                    ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                    : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {(peopleCloseness === 'all' || peopleCloseness === 'close') && (
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#4fb477]">
                  Close · {closeNpcs.length}
                </h3>
                {closeNpcs.length === 0 ? (
                  <p className="text-[11px] text-[#6c6a76]">No close contacts matching this filter.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {closeNpcs.map(renderNpcCard)}
                  </div>
                )}
              </section>
            )}
            {(peopleCloseness === 'all' || peopleCloseness === 'not_close') && (
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#9896a3]">
                  Not Close · {notCloseNpcs.length}
                </h3>
                {notCloseNpcs.length === 0 ? (
                  <p className="text-[11px] text-[#6c6a76]">No distant contacts or rivals matching this filter.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {notCloseNpcs.map(renderNpcCard)}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>

      {selectedNpc && (() => {
        const nPr = pronouns(selectedNpc.gender);
        const nGang = selectedNpc.gangId ? gangById.get(selectedNpc.gangId) ?? null : null;
        return (
          <div className="z-30 max-h-[65%] overflow-y-auto border-t border-[#d8d4c8] bg-[#111115] p-4 shadow-[0_-12px_40px_rgba(0,0,0,0.65)]">
            <div className="mx-auto max-w-5xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <PixelPortrait
                    skinTone={selectedNpc.skinTone}
                    gender={selectedNpc.gender}
                    hairStyle={selectedNpc.hairStyle}
                    hairColor={selectedNpc.hairColor}
                    facialHair={selectedNpc.facialHair}
                    earrings={selectedNpc.earrings}
                    goldChain={selectedNpc.goldChain}
                    bandanaColor={nGang?.color ?? null}
                    shirtColor={selectedNpc.shirtColor}
                    outfitStyle={selectedNpc.outfitStyle}
                    gangAccessory={selectedNpc.gangAccessory}
                    scars={selectedNpc.scars}
                    bruises={selectedNpc.bruises}
                    age={selectedNpc.age}
                    inPrison={selectedNpc.inPrison}
                    suit={selectedNpc.suit}
                    glasses={selectedNpc.glasses}
                    traits={selectedNpc.traits}
                    grudge={selectedNpc.grudge}
                    stress={selectedNpc.stress}
                    npcMood={selectedNpc.mood}
                    lowHp={selectedNpc.hp <= 30}
                    dead={!selectedNpc.alive}
                    size={64}
                    seed={selectedNpc.id}
                  />
                  <div>
                    <h3 className="text-sm font-semibold text-[#ecebe4]">{formatPersonName(selectedNpc)}</h3>
                    <p className="text-[11px] text-[#9896a3]">
                      {selectedNpc.role} · {selectedNpc.gender} ({nPr.subj}/{nPr.obj}) · {selectedNpc.traits.join(', ')} · age {selectedNpc.age} · Born {MONTHS[normalizeBirthMonth(selectedNpc.birthMonth) - 1]} ({getZodiacSign(selectedNpc.birthMonth).symbol} {getZodiacSign(selectedNpc.birthMonth).name})
                      {regionEnabled && selectedNpc.alive && !selectedNpc.inPrison ? (
                        <span
                          className={
                            selectedNpc.travelState?.kind === 'fleeing'
                              ? 'text-[#d96363]'
                              : isNpcInActiveSector(state, selectedNpc)
                                ? 'text-[#c4c1b8]'
                                : 'text-[#6fa2d4]'
                          }
                        >
                          {' '}
                          · {selectedNpc.travelState?.kind === 'fleeing' ? 'Fled → ' : 'In '}
                          {getSectorDisplayName(state, getNpcSectorKey(selectedNpc))}
                          {selectedNpc.travelState
                            ? ` (${Math.max(1, selectedNpc.travelState.returnTurn - state.turn)}m${selectedNpc.travelState.reason ? ` · ${selectedNpc.travelState.reason}` : ''})`
                            : ''}
                        </span>
                      ) : null}
                    </p>
                    {(() => {
                      const parentNames = getNpcParentIds(selectedNpc)
                        .map((id) => resolveEntityName(state, id))
                        .filter((x): x is string => Boolean(x));
                      const npcKids = state.npcs.filter((x) =>
                        getNpcParentIds(x).includes(selectedNpc.id)
                      );
                      if (parentNames.length === 0 && npcKids.length === 0) return null;
                      return (
                        <p className="mt-0.5 text-[10px] text-[#8c8a96]">
                          {parentNames.length > 0 && `Parents: ${parentNames.join(' & ')}`}
                          {parentNames.length > 0 && npcKids.length > 0 ? ' · ' : ''}
                          {npcKids.length > 0 && `Kids: ${npcKids.map((k) => `${k.name.split(' ')[0]} (${k.age}y)`).join(', ')}`}
                        </p>
                      );
                    })()}
                    <p className="mt-0.5 text-[10px] text-[#6c6a76]">
                      Grudge: {selectedNpc.grudge} ({selectedNpc.grudgeScore}/100) · HP {selectedNpc.hp}
                      {selectedNpc.inPrison ? ` · County (${selectedNpc.prisonMonths}m left)` : ''}
                      {(selectedNpc.suspicion ?? 0) > 0 ? ` · Suspicion ${selectedNpc.suspicion}%` : ''}
                      {selectedNpc.affairWithPlayer ? ' · Side Affair' : ''}
                      {selectedNpc.cheatedOnPlayer ? ' · Cheated' : ''}
                      {selectedNpc.spiral && <span className="text-[#d96363]"> · {getSpiralLabel(selectedNpc)}</span>}
                      {selectedNpc.lastPressedTurn !== undefined && state.turn - selectedNpc.lastPressedTurn <= 2 && (
                        <span className="text-[#d96363]"> · Pressed by Opps</span>
                      )}
                      {selectedNpc.lastLossTurn !== undefined && state.turn - selectedNpc.lastLossTurn <= 3 && (
                        <span className="text-[#d96363]"> · Grieving</span>
                      )}
                    </p>
                    {selectedNpc.alive && selectedNpc.age >= 6 && selectedNpc.rumor && (
                      <p className="mt-1 max-w-md border-l-2 border-[#d6a754]/50 pl-2 text-[10px] italic text-[#b5b3bf]">
                        Heard: “{selectedNpc.rumor}”
                      </p>
                    )}
                    {selectedNpc.alive && isTrackedNpc(selectedNpc) && (() => {
                      const sStats = ensureTrackedNpcStats(selectedNpc);
                      const sSummary = getNpcStatusSummary(selectedNpc, state.turn);
                      const summaryColor =
                        sSummary.tone === 'good'
                          ? '#4fb477'
                          : sSummary.tone === 'warn'
                            ? '#c8963e'
                            : sSummary.tone === 'bad'
                              ? '#d96363'
                              : '#9896a3';
                      const hpCol = sStats.hp < 35 ? '#e04848' : sStats.hp < 65 ? '#c8963e' : '#4fb477';
                      const moodCol = sStats.mood <= 28 ? '#d96363' : sStats.mood >= 74 ? '#6fa2d4' : '#9896a3';
                      return (
                        <div className="mt-2 space-y-1.5">
                          <div className="text-[10px]">
                            <span className="text-[#6c6a76]">Condition: </span>
                            <span className="font-medium" style={{ color: summaryColor }}>{sSummary.label}</span>
                          </div>
                          <div className="grid max-w-sm grid-cols-3 gap-2.5 text-[10px] tabular-nums">
                            <div>
                              <div className="flex justify-between text-[#8c8a96]">
                                <span>Health</span>
                                <span style={{ color: hpCol }}>{sStats.hp}</span>
                              </div>
                              <div className="mt-0.5 h-1.5 w-full bg-[#0a0a0c]">
                                <div className="h-full" style={{ width: `${sStats.hp}%`, backgroundColor: hpCol }} />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[#8c8a96]">
                                <span>Stress</span>
                                <span className="text-[#f2f2f0]">{sStats.stress}</span>
                              </div>
                              <div className="mt-0.5 h-1.5 w-full bg-[#0a0a0c]">
                                <div className="h-full bg-[#f2f2f0]" style={{ width: `${sStats.stress}%` }} />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[#8c8a96]">
                                <span>Mood</span>
                                <span style={{ color: moodCol }}>{sStats.mood}</span>
                              </div>
                              <div className="mt-0.5 h-1.5 w-full bg-[#0a0a0c]">
                                <div className="h-full" style={{ width: `${sStats.mood}%`, backgroundColor: moodCol }} />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectNpc(null)}
                  aria-label="Close dossier"
                  className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {nGang && selectedNpc.alive && state.player.gangId !== nGang.id && !state.prison && (() => {
                const curG = state.player.gangId ? gangById.get(state.player.gangId) : undefined;
                const setRel = curG ? getSetTransferRelation(curG, nGang) : null;
                return (
                  <button
                    type="button"
                    onClick={() => onAttemptJoinGang(nGang.id)}
                    className="mt-2.5 flex h-9 w-full items-center justify-center gap-2 border text-[11px] font-semibold text-[#ecebe4]"
                    style={{
                      borderColor: setRel?.isOnGoodTerms ? '#2e8b57' : nGang.color,
                      backgroundColor: setRel?.isOnGoodTerms ? '#101c15' : '#16131f',
                    }}
                  >
                    {setRel?.isOnGoodTerms
                      ? `Transfer to ${nGang.name} (${setRel.relationLabel} · Safe)`
                      : `Ask to Vouch / Join ${nGang.name} (${INITIATION_LABELS[nGang.initiationType].name})`}
                  </button>
                );
              })()}

              {regionEnabled &&
                selectedNpc.alive &&
                !selectedNpc.inPrison &&
                !state.prison &&
                !isNpcInActiveSector(state, selectedNpc) && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#4a7ba7]/50 bg-[#121821] px-2.5 py-1.5 text-[10px] text-[#9ec4e6]">
                    <span className="min-w-0">
                      {selectedNpc.travelState?.kind === 'fleeing' ? (
                        <span className="font-semibold text-[#f0a3a3]">Fled to </span>
                      ) : (
                        'Currently in '
                      )}
                      {getSectorDisplayName(state, getNpcSectorKey(selectedNpc))}
                      {selectedNpc.travelState
                        ? ` (${selectedNpc.travelState.kind} · ${Math.max(1, selectedNpc.travelState.returnTurn - state.turn)}m${selectedNpc.travelState.reason ? ` · ${selectedNpc.travelState.reason}` : ''})`
                        : ''}{' '}
                      — remote calls &amp; wires active; curb actions require traveling there.
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenRegionSector(getNpcSectorKey(selectedNpc))}
                      className="shrink-0 border border-[#4a7ba7] bg-[#0e151d] px-2 py-1 text-[10px] font-medium text-[#dcebf9] hover:border-[#ecebe4] whitespace-nowrap"
                    >
                      View Sector
                    </button>
                  </div>
                )}

              {(state.prison || selectedNpc.inPrison || selectedNpc.age < 18) && (
                <div className="mt-2.5 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-[10px] text-[#9896a3]">
                  {state.prison
                    ? state.prison.solitaryMonths > 0
                      ? 'Solitary lockdown — letters & status changes only.'
                      : selectedNpc.inPrison
                        ? 'In the same pod — talk, romance, fight, or tax commissary in person.'
                        : 'Locked in County — phone calls, letters, and commissary requests only.'
                    : selectedNpc.inPrison
                      ? `${selectedNpc.name} is inside County — visits, mail, books, bail, and breakout options.`
                      : selectedNpc.age < 6
                        ? 'Young child — family care actions only.'
                        : selectedNpc.age < 15
                          ? 'Minor — limited age-appropriate actions only.'
                          : 'Street teen (15–17) — gang & iron unlocked; adult romance locked.'}
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
                {RELATIONSHIP_ACTIONS.map((a) => {
                  const rule = getRelationshipActionRule(state, selectedNpc, a.id);
                  if (!rule.visible) return null;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={!selectedNpc.alive || !rule.enabled}
                      title={rule.reason}
                      onClick={() => onNpcActionClick(selectedNpc, a.id)}
                      className={`h-9 border px-2 text-[10px] font-medium transition-colors whitespace-nowrap disabled:opacity-35 ${
                        a.group === 'conflict'
                          ? 'border-[#5a2828] bg-[#211313] text-[#e8b0b0] hover:border-[#b23a3a]'
                          : a.group === 'romance'
                            ? 'border-[#4a376e] bg-[#191424] text-[#d5c6f2] hover:border-[#7c5cbf]'
                            : a.group === 'crew'
                              ? 'border-[#333344] bg-[#16161d] text-[#d8d4c8] hover:border-[#c8963e]'
                              : 'border-[#262632] bg-[#18181f] text-[#ecebe4] hover:border-[#d8d4c8]'
                      }`}
                    >
                      {rule.label ?? a.label}
                    </button>
                  );
                })}
              </div>

              {/* Weapon Lending / Borrowing / Retrieval on Contact Profile */}
              {selectedNpc.alive && (() => {
                const heldFromPlayer = (selectedNpc.heldWeapons ?? []).filter((w) => w.ownerId === 'player');
                const hasOwnHeld = (selectedNpc.heldWeapons ?? []).some((w) => w.ownerId === selectedNpc.id);
                const alreadyHolding = state.player.weapons.some((w) => w.ownerId === selectedNpc.id);
                const knownUnarmed = selectedNpc.hasOwnWeapon === false && !hasOwnHeld;
                const shareCheck = canShareWeaponWithNpc(state, selectedNpc.id);
                const canAskCd = canUseTurnAction(state, `borrow:npc:${selectedNpc.id}`, 1);
                const canBorrow = shareCheck.ok && !alreadyHolding && !knownUnarmed && canAskCd;
                const sameSpot =
                  Boolean(state.prison) === Boolean(selectedNpc.inPrison) &&
                  isNpcInActiveSector(state, selectedNpc);
                if (!shareCheck.ok && heldFromPlayer.length === 0) return null;
                return (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#262632] pt-2">
                    <span className="text-[9px] uppercase tracking-wider text-[#6c6a76]">Iron:</span>
                    {shareCheck.ok && (
                      <button
                        type="button"
                        disabled={!canBorrow}
                        onClick={() => {
                          const r = borrowWeaponFromNpc(state, selectedNpc.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#4a7ba7]/70 bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                      >
                        {alreadyHolding
                          ? 'Holding Piece'
                          : knownUnarmed
                            ? 'No Piece'
                            : canAskCd
                              ? 'Borrow Iron'
                              : 'Borrowed (Done)'}
                      </button>
                    )}
                    {heldFromPlayer.map((hw) => (
                      <button
                        key={hw.id}
                        type="button"
                        disabled={!sameSpot}
                        onClick={() => {
                          const r = retrieveWeaponFromNpc(state, selectedNpc.id, hw.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754] disabled:opacity-40"
                      >
                        Pick Up {hw.name}{hw.hot ? ` (${hw.coolMonthsLeft ?? 1}m)` : ' (Clean)'}
                      </button>
                    ))}
                  </div>
                );
              })()}

              {/* City Mobility (Trips & Relocations when Neighboring Region is active) */}
              {regionEnabled &&
                state.region &&
                selectedNpc.alive &&
                !selectedNpc.inPrison &&
                !state.prison &&
                selectedNpc.age >= 16 &&
                !selectedNpc.isChild &&
                (() => {
                  const npcKey = getNpcSectorKey(selectedNpc);
                  const landOptions = REGION_SLOTS.map((sl) => state.region!.sectors[sl.key]).filter(
                    (sec) => sec && !isWaterSector(sec) && sec.key !== npcKey
                  );
                  if (landOptions.length === 0) return null;
                  const effectiveDest = landOptions.some((s) => s.key === dossierMoveDest)
                    ? dossierMoveDest
                    : landOptions[0].key;
                  return (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#262632] pt-2">
                      <span className="text-[9px] uppercase tracking-wider text-[#6c6a76]">City Mobility:</span>
                      <select
                        value={effectiveDest}
                        onChange={(e) => setDossierMoveDest(e.target.value as RegionSectorKey)}
                        aria-label="Destination city"
                        className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#ecebe4]"
                      >
                        {landOptions.map((sec) => (
                          <option key={sec.key} value={sec.key}>
                            {sec.name} ({sec.key})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => onMoveNpcToSector(selectedNpc.id, effectiveDest, false)}
                        className="h-7 border border-[#4a7ba7]/70 bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] hover:border-[#6fa2d4] whitespace-nowrap"
                      >
                        Send Visit (2m)
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveNpcToSector(selectedNpc.id, effectiveDest, true)}
                        className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754] hover:border-[#d6a754] whitespace-nowrap"
                      >
                        Relocate Permanently
                      </button>
                    </div>
                  );
                })()}

              {/* NPC Spiral Interventions & Post-Attack Clinic Care */}
              {selectedNpc.alive && !selectedNpc.inPrison && !state.prison && (selectedNpc.spiral || selectedNpc.hp < 85) && (() => {
                const sp = selectedNpc.spiral;
                const rehabCost = getRehabCost(state, selectedNpc);
                const clinicFee = getKarmaPrice(75, state.player.karma ?? 0, 'clean');
                const canTalk = canUseTurnAction(state, `npc:intervene:${selectedNpc.id}`, 1);
                const canClinic = canUseTurnAction(state, `npc:clinic:${selectedNpc.id}`, 1);
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#262632] pt-2">
                    <span className="text-[9px] uppercase tracking-wider text-[#d96363]">Street Aid:</span>
                    {sp && !sp.inRehab && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const r = resolveNpcSpiralAction(state, selectedNpc.id, 'rehab');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                          }}
                          className="h-7 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477]"
                        >
                          {sp.kind === 'debt' ? `Clear Debt ($${rehabCost})` : `Pay Rehab ($${rehabCost})`}
                        </button>
                        <button
                          type="button"
                          disabled={!canTalk}
                          onClick={() => {
                            const r = resolveNpcSpiralAction(state, selectedNpc.id, 'intervene');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx('click', state.settings.muted);
                          }}
                          className="h-7 border border-[#6fa2d4] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                        >
                          {canTalk ? 'Stage Intervention' : 'Talked (Done)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const r = resolveNpcSpiralAction(state, selectedNpc.id, 'enable');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx('click', state.settings.muted);
                          }}
                          className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754]"
                        >
                          Enable / Spot ($65)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const r = resolveNpcSpiralAction(state, selectedNpc.id, 'cut_off');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx('click', state.settings.muted);
                          }}
                          className="h-7 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
                        >
                          Cut Off
                        </button>
                      </>
                    )}
                    {selectedNpc.hp < 85 && (
                      <button
                        type="button"
                        disabled={!canClinic}
                        onClick={() => {
                          const r = resolveNpcSpiralAction(state, selectedNpc.id, 'clinic_care');
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#ecebe4] disabled:opacity-40"
                      >
                        {canClinic ? `Cover Clinic ($${clinicFee})` : 'Clinic Covered (Done)'}
                      </button>
                    )}
                  </div>
                );
              })()}

              {selectedNpc.history.length > 0 && (
                <div className="mt-3 border-t border-[#262632] pt-2 text-[10px] text-[#6c6a76]">
                  Recent: {selectedNpc.history.slice(0, 2).map((h) => `${h.date} — ${h.note}`).join(' · ')}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
});
