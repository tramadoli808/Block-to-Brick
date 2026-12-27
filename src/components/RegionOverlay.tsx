import React from 'react';
import { Anchor, Compass, Navigation, ShieldAlert, Ship, Waves, X } from 'lucide-react';
import {
  connectorLabel,
  findConnector,
  getActiveSector,
  getCoastalLandSectors,
  getCrossingOptions,
  getSectorSummaryLine,
  isWaterSector,
  REGION_KEY_GRID,
} from '../game/region';
import type {
  GameState,
  RegionCrossingMethod,
  RegionSeaAction,
  RegionSectorKey,
} from '../game/types';

interface RegionCrossingSheetProps {
  state: GameState;
  targetKey: RegionSectorKey;
  onClose: () => void;
  onTravel: (targetKey: RegionSectorKey, method: RegionCrossingMethod) => void;
  onSeaAction: (waterKey: RegionSectorKey, action: RegionSeaAction, targetCoastalKey?: RegionSectorKey) => void;
}

export const RegionCrossingSheet: React.FC<RegionCrossingSheetProps> = ({
  state,
  targetKey,
  onClose,
  onTravel,
  onSeaAction,
}) => {
  const region = state.region;
  if (!region) return null;
  const active = getActiveSector(region);
  const target = region.sectors[targetKey];
  if (!target || target.key === active.key) return null;

  const isWater = isWaterSector(target);
  const connector = findConnector(region, active.key, target.key);
  const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
  const options = isWater ? [] : getCrossingOptions(state, targetKey);
  const coastalTargets = isWater ? getCoastalLandSectors(region, true) : [];
  const hasHotWeapon = state.player.weapons.some((w) => w.hot);

  return (
    <div className="absolute inset-x-3 bottom-3 z-30 border border-[#262632] bg-[#111115]/98 p-3.5 shadow-2xl backdrop-blur-sm lg:inset-x-auto lg:bottom-4 lg:left-4 lg:w-[430px]">
      <div className="flex items-start justify-between gap-2 border-b border-[#262632] pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            {isWater ? (
              <Waves className="h-3.5 w-3.5 shrink-0 text-[#6fa2d4]" />
            ) : (
              <Navigation className="h-3.5 w-3.5 shrink-0 text-[#d6a754]" />
            )}
            <span className="truncate">{target.name}</span>
            <span className="text-[10px] font-normal text-[#6c6a76]">· {target.key}</span>
          </div>
          <p className="mt-0.5 text-[10px] text-[#9896a3] tabular-nums">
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
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="mt-2 text-[11px] leading-snug text-[#c4c1b8]">
        {target.vibe}
        {target.lastVisitedTurn ? ` · Last visited turn ${target.lastVisitedTurn}` : ''}
      </p>

      {state.player.wantedFugitive && !isWater && (
        <div className="mt-2 flex items-center gap-1.5 border border-[#b23a3a]/60 bg-[#211313] px-2.5 py-1.5 text-[10px] text-[#f0a3a3]">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          Active warrant follows you across borders. Private boat cuts checkpoint risk.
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
            disabled={state.player.cash < 40}
            onClick={() => onSeaAction(targetKey, 'lay_low')}
            className="flex items-center justify-between border border-[#262632] bg-[#0a0a0c] px-2.5 py-2 text-left hover:border-[#6fa2d4] disabled:opacity-40"
          >
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                <Anchor className="h-3 w-3 text-[#6fa2d4]" /> Lay Low at Sea
              </div>
              <div className="text-[10px] text-[#9896a3]">Drift past the breakwater · -14 Heat · -16 Stress</div>
            </div>
            <span className="text-[11px] font-semibold text-[#d6a754] tabular-nums">$40</span>
          </button>

          <button
            type="button"
            disabled={state.player.cash < 55}
            onClick={() => onSeaAction(targetKey, 'dump_hot_evidence')}
            className="flex items-center justify-between border border-[#262632] bg-[#0a0a0c] px-2.5 py-2 text-left hover:border-[#b23a3a] disabled:opacity-40"
          >
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
                <Waves className="h-3 w-3 text-[#d96363]" /> Dump Hot Evidence Offshore
              </div>
              <div className="text-[10px] text-[#9896a3]">
                {hasHotWeapon ? 'Drops a hot weapon into deep water · -18 Heat' : 'Clears loose trace evidence · -18 Heat'}
              </div>
            </div>
            <span className="text-[11px] font-semibold text-[#d6a754] tabular-nums">$55</span>
          </button>

          {coastalTargets.length > 0 && (
            <div className="mt-1 border-t border-[#262632] pt-2">
              <div className="mb-1.5 flex items-center gap-1 text-[10px] text-[#9896a3]">
                <Ship className="h-3 w-3 text-[#6fa2d4]" /> Charter around to coastal neighbor ($85)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {coastalTargets.map((dest) => (
                  <button
                    key={dest.key}
                    type="button"
                    disabled={state.player.cash < 85}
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
        <div className="mt-3 flex flex-col gap-1.5">
          {options.map((opt) => (
            <button
              key={opt.method}
              type="button"
              disabled={!opt.available}
              onClick={() => onTravel(targetKey, opt.method)}
              className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-2 text-left hover:border-[#d8d4c8] disabled:opacity-40"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#ecebe4]">{opt.label}</div>
                <div className="truncate text-[10px] text-[#9896a3]">
                  {opt.reason ? opt.reason : opt.note}
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <div className="text-[11px] font-semibold text-[#d6a754]">
                  {opt.cost > 0 ? `$${opt.cost}` : 'Free'}
                </div>
                <div className={`text-[9px] ${opt.riskPct >= 35 ? 'text-[#d96363]' : 'text-[#6c6a76]'}`}>
                  Risk {opt.riskPct}%
                </div>
              </div>
            </button>
          ))}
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

  return (
    <section className="border border-[#262632] bg-[#111115] p-4 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
          <Compass className="h-4 w-4 text-[#6fa2d4]" /> Regional Compass (3×3)
        </h2>
        <span className="text-[10px] text-[#6c6a76] tabular-nums">
          Active: {region.sectors[region.activeSectorKey].name} · Crossings {region.travelCount ?? 0}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {REGION_KEY_GRID.flat().map((key) => {
          const sec = region.sectors[key];
          const isActive = key === region.activeSectorKey;
          const isWater = isWaterSector(sec);
          return (
            <button
              key={key}
              type="button"
              disabled={isActive}
              onClick={() => onSelectNeighbor(key)}
              className={`flex min-h-[70px] flex-col justify-between border p-2 text-left transition-colors ${
                isActive
                  ? 'border-[#d8d4c8] bg-[#1a1a22] text-[#ecebe4]'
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
                <span className="truncate text-[11px] font-semibold">{sec.name}</span>
                <span className="shrink-0 text-[9px] text-[#6c6a76]">{key}</span>
              </div>
              <div className="text-[9px] text-[#9896a3] tabular-nums">
                {isActive
                  ? 'Current grid'
                  : isWater
                    ? `${sec.kind === 'ocean' ? 'Ocean' : 'Lake'} · Sea ops`
                    : `${sec.kind === 'city' ? 'City' : 'Town'} · H${sec.heatLevel} · E${sec.economy}${sec.policeSweepActive ? ' · Sweep' : ''}`}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
