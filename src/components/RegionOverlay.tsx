import React, { useState } from 'react';
import { Anchor, Compass, Navigation, Package, ShieldAlert, Ship, TrainFront, Waves, X } from 'lucide-react';
import {
  connectorLabel,
  findConnector,
  getActiveBoat,
  getActiveSector,
  getActiveSectorKey,
  getCoastalLandSectors,
  getCrossingOptions,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getSectorCommodityQuote,
  getSectorCommodityQuotes,
  getSectorSummaryLine,
  isWaterSector,
  regionHasWater,
  REGION_BOAT_CATALOG,
  REGION_KEY_GRID,
  type CheckpointChoice,
} from '../game/region';
import { getSaturationLabel, getSectorUnlockInfo } from '../game/presenceAndLeads';
import { canUseTurnAction } from '../game/utils';
import type {
  GameState,
  PendingCheckpoint,
  RegionCommodityId,
  RegionCrossingMethod,
  RegionSeaAction,
  RegionSectorKey,
} from '../game/types';

interface BorderCheckpointSheetProps {
  state: GameState;
  checkpoint: PendingCheckpoint;
  onResolve: (choice: CheckpointChoice) => void;
}

export const BorderCheckpointSheet: React.FC<BorderCheckpointSheetProps> = ({
  state,
  checkpoint,
  onResolve,
}) => {
  const canBribe = state.player.cash >= checkpoint.bribeCost;
  const hasUnloadable = checkpoint.hasContraband || checkpoint.hasHotWeapon;
  const severityLabel =
    checkpoint.severity === 'dragnet'
      ? 'Dragnet'
      : checkpoint.severity === 'targeted'
        ? 'Targeted Stop'
        : 'Routine Check';

  return (
    <div className="absolute inset-x-2.5 bottom-2.5 z-30 max-h-[62vh] overflow-y-auto border border-[#b23a3a]/70 bg-[#111115]/96 p-2.5 shadow-2xl backdrop-blur-sm lg:inset-x-auto lg:bottom-3 lg:left-3 lg:w-[340px]">
      <div className="flex items-start justify-between gap-2 border-b border-[#262632] pb-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#d96363]" />
            <span className="truncate">{checkpoint.location}</span>
          </div>
          <p className="mt-0.5 text-[10px] text-[#9896a3] tabular-nums">
            {severityLabel} · Crossing: {checkpoint.method.replace('_', ' ')}
          </p>
        </div>
        <span className="shrink-0 text-[10px] font-semibold text-[#d96363] whitespace-nowrap">
          Stopped
        </span>
      </div>

      <p className="mt-2 text-[11px] leading-snug text-[#d8d4c8]">{checkpoint.reason}</p>

      {(checkpoint.hasContraband || checkpoint.hasHotWeapon || checkpoint.wantedFugitive) && (
        <p className="mt-1 text-[10px] text-[#f0a3a3]">
          Risk items:{' '}
          {[
            checkpoint.wantedFugitive ? 'Active Warrant' : '',
            checkpoint.hasHotWeapon ? 'Hot Weapon' : '',
            checkpoint.hasContraband ? 'Smuggled Cargo' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}

      <div className="mt-3 flex flex-col gap-1.5">
        <button
          type="button"
          disabled={!canBribe}
          onClick={() => onResolve('bribe')}
          className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-left hover:border-[#d6a754] disabled:opacity-40"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#ecebe4]">Slide Bribe</div>
            <div className="truncate text-[10px] text-[#9896a3]">
              {canBribe ? 'Clear barrier quietly with cash in pocket' : `Need $${checkpoint.bribeCost} cash`}
            </div>
          </div>
          <span className="shrink-0 text-[11px] font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">
            -${checkpoint.bribeCost}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onResolve('bluff')}
          className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-left hover:border-[#d8d4c8]"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#ecebe4]">Bluff &amp; Paperwork</div>
            <div className="truncate text-[10px] text-[#9896a3]">
              {state.properties.some((p) => p.isFront)
                ? 'Front business receipts boost odds'
                : 'Business skill & clean karma help odds'}
            </div>
          </div>
          <span className="shrink-0 text-[10px] text-[#6fa2d4] whitespace-nowrap">Talk Past</span>
        </button>

        {hasUnloadable && (
          <button
            type="button"
            onClick={() => onResolve('ditch_cargo')}
            className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-left hover:border-[#d6a754]"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#ecebe4]">Ditch Cargo &amp; Hot Gear</div>
              <div className="truncate text-[10px] text-[#9896a3]">
                Toss contraband off shoulder so inspection clears clean
              </div>
            </div>
            <span className="shrink-0 text-[10px] text-[#d96363] whitespace-nowrap">Dump All</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onResolve('outrun')}
          className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-left hover:border-[#b23a3a]"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#ecebe4]">Punch It &amp; Outrun</div>
            <div className="truncate text-[10px] text-[#9896a3]">
              Speed-based escape · High heat or arrest if boxed
            </div>
          </div>
          <span className="shrink-0 text-[10px] text-[#d96363] whitespace-nowrap">Run Line</span>
        </button>

        <button
          type="button"
          onClick={() => onResolve('submit')}
          className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-left hover:border-[#d8d4c8]"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#ecebe4]">Submit to Search</div>
            <div className="truncate text-[10px] text-[#9896a3]">
              {checkpoint.wantedFugitive || checkpoint.hasHotWeapon
                ? 'Warning: warrant or hot piece risks County booking'
                : checkpoint.hasContraband
                  ? 'Cargo seized + fine; clean otherwise'
                  : 'Clean pockets pass straight through'}
            </div>
          </div>
          <span className="shrink-0 text-[10px] text-[#9896a3] whitespace-nowrap">Comply</span>
        </button>
      </div>
    </div>
  );
};

interface RegionCrossingSheetProps {
  state: GameState;
  targetKey: RegionSectorKey;
  onClose: () => void;
  onTravel: (targetKey: RegionSectorKey, method: RegionCrossingMethod) => void;
  onSeaAction: (waterKey: RegionSectorKey, action: RegionSeaAction, targetCoastalKey?: RegionSectorKey) => void;
  onBuyCargo?: (commodityId: RegionCommodityId, qty?: number) => void;
  onSellCargo?: (commodityId: RegionCommodityId, qty?: number) => void;
  onBuyBoat?: (boatDefId: string) => void;
  onSetActiveBoat?: (boatId: string) => void;
  onSellBoat?: (boatId: string) => void;
  regionTipsSeen?: { borders?: boolean; sea?: boolean; toggleNote?: boolean };
  onDismissRegionTip?: (tip: 'borders' | 'sea' | 'toggleNote') => void;
}

export const RegionCrossingSheet: React.FC<RegionCrossingSheetProps> = ({
  state,
  targetKey,
  onClose,
  onTravel,
  onSeaAction,
  onBuyCargo,
  onSellCargo,
  onBuyBoat,
  onSetActiveBoat,
  onSellBoat,
  regionTipsSeen,
  onDismissRegionTip,
}) => {
  const [tab, setTab] = useState<'cross' | 'cargo' | 'boats'>('cross');
  const region = state.region;
  if (!region) return null;
  const active = getActiveSector(region);
  const target = region.sectors[targetKey];
  if (!target || target.key === active.key) return null;

  const isWater = isWaterSector(target);
  const hasWater = regionHasWater(state);
  const connector = findConnector(region, active.key, target.key);
  const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
  const tradeLocked = isJailed || Boolean(state.pendingCheckpoint);
  const options = isWater ? [] : getCrossingOptions(state, targetKey);
  const coastalTargets = isWater ? getCoastalLandSectors(region, true) : [];
  const hasHotWeapon = state.player.weapons.some((w) => w.hot);
  const activeBoat = getActiveBoat(state);
  const cargoUsed = getPlayerCargoUsed(state);
  const cargoCap = getPlayerCargoCapacity(state);
  const activeQuotes = getSectorCommodityQuotes(state, active.key);
  const showTradeTabs = Boolean(onBuyCargo && onSellCargo && onBuyBoat);
  const effectiveTab = tab === 'boats' && !hasWater ? 'cross' : tab;
  const layLowCost = activeBoat ? 12 : 40;
  const dumpCost = activeBoat ? 18 : 55;
  const charterCost = activeBoat ? 15 : 85;

  return (
    <div className="absolute inset-x-2.5 bottom-2.5 z-30 max-h-[60vh] overflow-y-auto border border-[#262632] bg-[#111115]/96 p-2.5 shadow-2xl backdrop-blur-sm lg:inset-x-auto lg:bottom-3 lg:left-3 lg:w-[340px]">
      <div className="flex items-start justify-between gap-2 border-b border-[#262632] pb-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
            {isWater ? (
              <Waves className="h-3 w-3 shrink-0 text-[#6fa2d4]" />
            ) : (
              <Navigation className="h-3 w-3 shrink-0 text-[#d6a754]" />
            )}
            <span className="truncate">{target.name}</span>
            <span className="text-[10px] font-normal text-[#9896a3]">· {target.key}</span>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-[#9896a3] tabular-nums">
            {getSectorSummaryLine(target)}
            {connector ? ` · ${connectorLabel(connector.kind)}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close region panel"
          className="flex h-6 w-6 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:border-[#d8d4c8] hover:text-[#ecebe4]"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      {!isWater && onDismissRegionTip && !regionTipsSeen?.borders && (
        <div className="mt-2 flex items-start justify-between gap-2 border border-[#d6a754]/55 bg-[#19150d] px-2.5 py-2 text-[10px]">
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-[#e8c784]">Beyond City Limits</div>
            <p className="text-[#c4c1b8]">
              Your city sits in a 3×3 ring of towns, cities, and open water. Each sector tracks its own heat, economy, gangs, and housing—warrants still follow you.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDismissRegionTip('borders')}
            className="shrink-0 border border-[#d6a754]/70 bg-[#2a2110] px-2 py-0.5 text-[10px] font-semibold text-[#f0d08a] hover:bg-[#382c15] whitespace-nowrap"
          >
            Got it
          </button>
        </div>
      )}

      {isWater && hasWater && onDismissRegionTip && !regionTipsSeen?.sea && (
        <div className="mt-2 flex items-start justify-between gap-2 border border-[#6fa2d4]/55 bg-[#101822] px-2.5 py-2 text-[10px]">
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-[#9ecbf0]">Harbor &amp; Sea Runs</div>
            <p className="text-[#c4c1b8]">
              Private boats dodge bridge checkpoints and cut smuggling risk. Once per month you can Lay Low offshore (-14 Heat, -16 Stress) or Dump Evidence (-18 Heat).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDismissRegionTip('sea')}
            className="shrink-0 border border-[#6fa2d4]/70 bg-[#172434] px-2 py-0.5 text-[10px] font-semibold text-[#c6e2fa] hover:bg-[#1e2f42] whitespace-nowrap"
          >
            Got it
          </button>
        </div>
      )}

      {showTradeTabs && !isJailed && (
        <div className="mt-1.5 flex items-center gap-3 border-b border-[#262632] text-[10px]">
          <button
            type="button"
            onClick={() => setTab('cross')}
            className={`pb-1.5 font-semibold whitespace-nowrap ${
              effectiveTab === 'cross' ? 'border-b-2 border-[#d8d4c8] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
            }`}
          >
            Crossing
          </button>
          <button
            type="button"
            onClick={() => setTab('cargo')}
            className={`pb-1.5 font-semibold tabular-nums whitespace-nowrap ${
              effectiveTab === 'cargo' ? 'border-b-2 border-[#d6a754] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
            }`}
          >
            Cargo ({cargoUsed}/{cargoCap})
          </button>
          {hasWater && (
            <button
              type="button"
              onClick={() => setTab('boats')}
              className={`pb-1.5 font-semibold tabular-nums whitespace-nowrap ${
                effectiveTab === 'boats' ? 'border-b-2 border-[#6fa2d4] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              Boats ({(state.player.boats ?? []).length})
            </button>
          )}
        </div>
      )}

      {effectiveTab === 'cross' && (() => {
        const targetUnlock = getSectorUnlockInfo(target.kind);
        const targetSat = getSaturationLabel(target.saturation ?? 0);
        const targetLeads = (state.monthlyLeads ?? []).filter((l) => !l.claimed && l.sectorKey === targetKey);
        return (
        <>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
            <span className="min-w-0 truncate text-[#c4c1b8]">
              <span className="font-semibold text-[#ecebe4]">{targetUnlock.badge}</span> · {targetUnlock.perks[0]}
            </span>
            {!isWater && (
              <span
                className={`shrink-0 font-semibold tabular-nums whitespace-nowrap ${
                  targetSat.tone === 'sat'
                    ? 'text-[#d96363]'
                    : targetSat.tone === 'warm'
                      ? 'text-[#d6a754]'
                      : 'text-[#4fb477]'
                }`}
              >
                {targetSat.label} {targetSat.pct}%
              </span>
            )}
          </div>

          {target.borderRaid && !isWater && (
            <div className="mt-2 flex items-center justify-between gap-2 border border-[#b23a3a]/70 bg-[#211313] px-2.5 py-1.5 text-[10px] text-[#f0a3a3]">
              <span className="min-w-0 truncate font-medium">
                Border Raid: {target.borderRaid.summary}
              </span>
              <span className="shrink-0 font-semibold text-[#d96363] whitespace-nowrap">Hot</span>
            </div>
          )}

          {!isWater && target.snapshot?.gangSummaries && target.snapshot.gangSummaries.length > 0 && (
            <div className="mt-1.5 border-t border-[#262632] pt-1.5 text-[10px] space-y-0.5">
              {target.snapshot.gangSummaries.slice(0, 3).map((gs) => {
                const isAlly =
                  gs.regionalPosture === 'allied' ||
                  (state.player.gangId && gs.parentRegionalGangId === state.player.gangId);
                const isHostile = gs.regionalPosture === 'hostile';
                return (
                  <div key={gs.id} className="flex items-center justify-between gap-2 text-[#c4c1b8]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="inline-block h-2 w-2 shrink-0"
                        style={{ backgroundColor: gs.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-[#ecebe4]">{gs.name}</span>
                      <span className="shrink-0 text-[#9896a3]">[{gs.tag}]</span>
                    </span>
                    <span
                      className={`shrink-0 tabular-nums whitespace-nowrap ${
                        isAlly ? 'text-[#4fb477]' : isHostile ? 'text-[#d96363]' : 'text-[#9896a3]'
                      }`}
                    >
                      {isAlly ? 'Ally' : isHostile ? 'Hostile' : gs.isSatellite ? 'Set' : 'Local'} · {gs.strength}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {targetLeads.map((ld) => (
            <div
              key={ld.id}
              className="mt-2 flex items-center justify-between gap-2 border border-[#c8963e]/75 bg-[#1b160e] px-2.5 py-1.5 text-[10px]"
            >
              <span className="min-w-0 truncate font-medium text-[#ecebe4]">
                <span className="text-[#d6a754]">◆</span> {ld.title}
              </span>
              <span className="shrink-0 font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">{ld.rewardHint}</span>
            </div>
          ))}

          {state.player.wantedFugitive && !isWater && (
            <div className="mt-2 flex items-center gap-1.5 border border-[#b23a3a]/60 bg-[#211313] px-2.5 py-1.5 text-[10px] text-[#f0a3a3]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              {hasWater
                ? 'Active warrant follows you across borders. Private boat cuts checkpoint risk.'
                : 'Active warrant follows you across borders. Backroad routes cut checkpoint risk.'}
            </div>
          )}

          {isJailed ? (
            <p className="mt-3 text-[11px] text-[#d96363]">
              You are locked up in county. Regional crossings and boat charters are blocked.
            </p>
          ) : isWater ? (
            <div className="mt-3 flex flex-col gap-1.5">
              <button
                type="button"
                disabled={state.player.cash < layLowCost || !canUseTurnAction(state, 'sea:lay_low', 1)}
                onClick={() => onSeaAction(targetKey, 'lay_low')}
                className="flex items-center justify-between border border-[#262632] bg-[#0a0a0c] px-2.5 py-2 text-left hover:border-[#6fa2d4] disabled:opacity-40"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                    <Anchor className="h-3 w-3 text-[#6fa2d4]" /> {canUseTurnAction(state, 'sea:lay_low', 1) ? 'Lay Low at Sea' : 'Lay Low at Sea (Done)'}
                  </div>
                  <div className="text-[10px] text-[#9896a3]">
                    {activeBoat ? `Anchor ${activeBoat.name} · -14 Heat · -16 Stress` : 'Drift past the breakwater · -14 Heat · -16 Stress'}
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">${layLowCost}</span>
              </button>

              <button
                type="button"
                disabled={state.player.cash < dumpCost || !canUseTurnAction(state, 'sea:dump_evidence', 1)}
                onClick={() => onSeaAction(targetKey, 'dump_hot_evidence')}
                className="flex items-center justify-between border border-[#262632] bg-[#0a0a0c] px-2.5 py-2 text-left hover:border-[#b23a3a] disabled:opacity-40"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                    <Waves className="h-3 w-3 text-[#d96363]" /> {canUseTurnAction(state, 'sea:dump_evidence', 1) ? 'Dump Hot Evidence Offshore' : 'Dump Evidence (Done)'}
                  </div>
                  <div className="text-[10px] text-[#9896a3]">
                    {hasHotWeapon ? 'Drops a hot weapon into deep water · -18 Heat' : 'Clears loose trace evidence · -18 Heat'}
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">${dumpCost}</span>
              </button>

              {coastalTargets.length > 0 && (
                <div className="mt-1 border-t border-[#262632] pt-2">
                  <div className="mb-1.5 flex items-center gap-1 text-[10px] text-[#9896a3]">
                    <Ship className="h-3 w-3 text-[#6fa2d4]" /> {activeBoat ? `Run ${activeBoat.name} to coastal harbor ($${charterCost})` : `Charter around to coastal neighbor ($${charterCost})`}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {coastalTargets.map((dest) => (
                      <button
                        key={dest.key}
                        type="button"
                        disabled={state.player.cash < charterCost}
                        onClick={() => onSeaAction(targetKey, 'charter_around', dest.key)}
                        className="truncate border border-[#262632] bg-[#0a0a0c] px-2 py-1.5 text-left text-[10px] text-[#d8d4c8] hover:border-[#6fa2d4] disabled:opacity-40"
                      >
                        {dest.name} · <span className="text-[#9896a3]">{dest.kind}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-2 flex flex-col gap-1">
              {options.map((opt) => (
                <button
                  key={opt.method}
                  type="button"
                  disabled={!opt.available}
                  onClick={() => onTravel(targetKey, opt.method)}
                  className={`flex items-center justify-between gap-2 border px-2 py-1.5 text-left disabled:opacity-40 ${
                    opt.method === 'rail'
                      ? 'border-[#3a4e42] bg-[#0e1411] hover:border-[#4fb477]'
                      : 'border-[#262632] bg-[#0a0a0c] hover:border-[#d8d4c8]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                      {opt.method === 'rail' && <TrainFront className="h-3 w-3 shrink-0 text-[#4fb477]" />}
                      <span className="truncate">{opt.label}</span>
                    </div>
                    <div className="truncate text-[10px] text-[#9896a3]">
                      {opt.reason ? opt.reason : opt.note}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[11px] font-semibold text-[#d6a754] whitespace-nowrap">
                      {opt.cost > 0 ? `$${opt.cost}` : 'Free'}
                    </div>
                    <div className={`text-[10px] whitespace-nowrap ${opt.riskPct >= 35 ? 'text-[#d96363]' : 'text-[#9896a3]'}`}>
                      Risk {opt.riskPct}%
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
        );
      })()}

      {effectiveTab === 'cargo' && onBuyCargo && onSellCargo && (
        <div className="mt-2 max-h-[210px] space-y-1 overflow-y-auto pr-1">
          <div className="flex items-center justify-between text-[10px] text-[#9896a3] tabular-nums">
            <span className="flex items-center gap-1">
              <Package className="h-3 w-3 text-[#d6a754]" /> Local Dock Market ({active.name})
            </span>
            <span>
              Hold {cargoUsed}/{cargoCap}u
            </span>
          </div>
          {activeQuotes.map((q) => {
            const held = state.player.cargoManifest?.[q.def.id];
            const heldQty = held?.qty ?? 0;
            const destQuote = !isWater ? getSectorCommodityQuote(state, targetKey, q.def.id) : null;
            const spread = destQuote ? destQuote.sellPrice - q.buyPrice : 0;
            const ratio = destQuote ? destQuote.sellPrice / Math.max(1, q.buyPrice) : 1;
            const isHotSpread = Boolean(destQuote && ratio >= 1.25);
            const canBuy = state.player.cash >= q.buyPrice && cargoUsed + q.def.unitWeight <= cargoCap;
            return (
              <div
                key={q.def.id}
                className={`flex items-center justify-between gap-2 border px-2.5 py-1.5 ${
                  isHotSpread ? 'border-[#c8963e]/75 bg-[#17130e]' : 'border-[#262632] bg-[#0a0a0c]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                    <span className="truncate">{q.def.shortName}</span>
                    <span className="text-[10px] font-normal text-[#9896a3] tabular-nums whitespace-nowrap">
                      {q.def.unitWeight}u · {q.trend}
                    </span>
                    {isHotSpread && (
                      <span className="text-[10px] font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">
                        {ratio.toFixed(1)}× Hot
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#9896a3] tabular-nums">
                    Buy ${q.buyPrice} · Sell ${q.sellPrice}
                    {destQuote ? (
                      <span className={isHotSpread ? ' text-[#d6a754]' : spread > 0 ? ' text-[#4fb477]' : ' text-[#9896a3]'}>
                        {' '}· {target.name.split(' ')[0]} ${destQuote.sellPrice} ({spread >= 0 ? `+$${spread}` : `-$${Math.abs(spread)}`})
                      </span>
                    ) : null}
                    {heldQty > 0 && held ? ` · Held ${heldQty} (@$${held.avgBuyPrice})` : ''}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={tradeLocked || !canBuy}
                    onClick={() => onBuyCargo(q.def.id, 1)}
                    className="border border-[#262632] bg-[#14141a] px-2 py-1 text-[10px] text-[#ecebe4] hover:border-[#d6a754] disabled:opacity-35 whitespace-nowrap"
                  >
                    Buy
                  </button>
                  {heldQty > 0 && (
                    <button
                      type="button"
                      disabled={tradeLocked}
                      onClick={() => onSellCargo(q.def.id, heldQty)}
                      className="border border-[#365a44] bg-[#132018] px-2 py-1 text-[10px] text-[#8fe0ab] hover:border-[#4fb477] disabled:opacity-35 whitespace-nowrap"
                    >
                      Sell {heldQty}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {effectiveTab === 'boats' && hasWater && onBuyBoat && (
        <div className="mt-2 max-h-[210px] space-y-1.5 overflow-y-auto pr-1">
          {(state.player.boats ?? []).length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold text-[#9896a3]">Your Slip</div>
              {(state.player.boats ?? []).map((b) => {
                const isEquipped = b.id === activeBoat?.id;
                return (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 border border-[#2a3b4e] bg-[#0e151d] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-[#ecebe4]">
                        {b.name} {isEquipped ? '· Active' : ''}
                      </div>
                      <div className="text-[10px] text-[#9896a3] tabular-nums">
                        +{b.cargoBonus}u hold · -{b.riskReduction}% patrol risk · resale ~${b.value}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!isEquipped && onSetActiveBoat && (
                        <button
                          type="button"
                          disabled={tradeLocked}
                          onClick={() => onSetActiveBoat(b.id)}
                          className="border border-[#262632] bg-[#0a0a0c] px-2 py-1 text-[10px] text-[#d8d4c8] hover:border-[#6fa2d4] disabled:opacity-35 whitespace-nowrap"
                        >
                          Use
                        </button>
                      )}
                      {onSellBoat && (
                        <button
                          type="button"
                          disabled={tradeLocked}
                          onClick={() => onSellBoat(b.id)}
                          className="border border-[#472525] bg-[#191012] px-2 py-1 text-[10px] text-[#e09393] hover:border-[#b23a3a] disabled:opacity-35 whitespace-nowrap"
                        >
                          Sell
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-1">
            <div className="text-[10px] font-semibold text-[#9896a3]">Harbor Slip Yard</div>
            {REGION_BOAT_CATALOG.map((def) => {
              const owned = (state.player.boats ?? []).some((b) => b.defId === def.id);
              const canAfford = state.player.cash + state.player.bank >= def.price;
              return (
                <div
                  key={def.id}
                  className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{def.name}</div>
                    <div className="text-[10px] text-[#9896a3] tabular-nums">
                      +${def.cargoBonus}u hold · -{def.riskReduction}% risk · ${def.price}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={tradeLocked || owned || !canAfford}
                    onClick={() => onBuyBoat(def.id)}
                    className="shrink-0 border border-[#262632] bg-[#14141a] px-2.5 py-1 text-[10px] text-[#ecebe4] hover:border-[#6fa2d4] disabled:opacity-40 whitespace-nowrap"
                  >
                    {owned ? 'Owned' : `$${def.price}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface RegionCompassPanelProps {
  state: GameState;
  onSelectNeighbor: (key: RegionSectorKey) => void;
}

export const RegionCompassPanel: React.FC<RegionCompassPanelProps> = ({
  state,
  onSelectNeighbor,
}) => {
  const region = state.region;
  if (!region) return null;
  const activeKey = getActiveSectorKey(state);
  const activeBoat = getActiveBoat(state);
  const cargoUsed = getPlayerCargoUsed(state);
  const cargoCap = getPlayerCargoCapacity(state);

  return (
    <section className="border border-[#262632] bg-[#111115] p-4 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
          <Compass className="h-4 w-4 text-[#6fa2d4]" /> Regional Compass (3×3)
        </h2>
        <span className="text-[10px] text-[#6c6a76] tabular-nums">
          Active: {region.sectors[activeKey].name} · Crossings {region.travelCount ?? 0} · Hold {cargoUsed}/{cargoCap}u
          {activeBoat ? ` · ${activeBoat.name}` : ''}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {REGION_KEY_GRID.flat().map((key) => {
          const sec = region.sectors[key];
          const isActive = key === activeKey;
          const isWater = isWaterSector(sec);
          const propCount = state.properties.filter((pr) => (pr.sectorKey ?? 'C') === key).length;
          const contactCount = state.npcs.filter(
            (n) => n.alive && !n.cutOff && !n.inPrison && getNpcSectorKey(n) === key
          ).length;
          const satMeta = getSaturationLabel(sec.saturation ?? 0);
          const hasLead = (state.monthlyLeads ?? []).some((l) => !l.claimed && l.sectorKey === key);
          const hasRaid = Boolean(sec.borderRaid);
          const hasAlly = Boolean(
            sec.snapshot?.gangSummaries?.some(
              (gs) => gs.regionalPosture === 'allied' || (state.player.gangId && gs.parentRegionalGangId === state.player.gangId)
            )
          );
          const fleeingHere = state.npcs.filter(
            (n) => n.alive && !n.cutOff && n.travelState?.kind === 'fleeing' && getNpcSectorKey(n) === key
          ).length;

          return (
            <button
              key={key}
              type="button"
              disabled={isActive}
              onClick={() => onSelectNeighbor(key)}
              className={`flex min-h-[68px] flex-col justify-between border p-2 text-left transition-colors duration-150 ${
                isActive
                  ? 'border-[#d8d4c8] bg-[#1a1a22] text-[#ecebe4]'
                  : hasRaid
                    ? 'border-[#b23a3a]/85 bg-[#1c1113] text-[#ecebe4] hover:border-[#d96363]'
                    : hasLead
                      ? 'border-[#c8963e]/80 bg-[#19140d] text-[#ecebe4] hover:border-[#d6a754]'
                      : isWater
                        ? 'border-[#25364a] bg-[#0f1822] text-[#a9c8e2] hover:border-[#6fa2d4]'
                        : sec.policeSweepActive
                          ? 'border-[#612c2c] bg-[#1a1112] text-[#d8d4c8] hover:border-[#b23a3a]'
                          : sec.kind === 'town'
                            ? 'border-[#28332c] bg-[#111613] text-[#d8d4c8] hover:border-[#4fb477]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[11px] font-semibold">
                  {hasLead && <span className="mr-1 text-[#d6a754]">◆</span>}
                  {sec.name}
                </span>
                <span className="shrink-0 text-[10px] text-[#9896a3]">{key}</span>
              </div>
              <div className="space-y-0.5 text-[10px] text-[#9896a3] tabular-nums">
                <div>
                  {isActive
                    ? `Current · ${satMeta.label}`
                    : isWater
                      ? `${sec.kind === 'ocean' ? 'Ocean' : 'Lake'} · Sea ops`
                      : `${sec.kind === 'city' ? 'City' : 'Town'} · H${sec.heatLevel} · ${satMeta.label}${sec.policeSweepActive ? ' · Sweep' : sec.crisisHint ? ` · ${sec.crisisHint.charAt(0).toUpperCase()}${sec.crisisHint.slice(1)}` : ''}`}
                </div>
                {!isWater && (propCount > 0 || contactCount > 0 || hasRaid || hasAlly || fleeingHere > 0) && (
                  <div className="text-[#c4c1b8]">
                    {[
                      hasRaid ? `Raid ${sec.borderRaid?.aggressorTag ?? ''}` : '',
                      !hasRaid && hasAlly ? 'Ally' : '',
                      fleeingHere > 0 ? `${fleeingHere} fled` : '',
                      propCount > 0 ? `${propCount} props` : '',
                      contactCount > 0 ? `${contactCount} contacts` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
