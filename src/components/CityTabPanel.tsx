import React from 'react';
import { Anchor, Building2, Crosshair, Package, Skull } from 'lucide-react';
import { PixelPortrait } from './PixelPortrait';
import { BIOME_META, INITIATION_LABELS, MONTHS, ZONE_META } from '../game/data';
import {
  exportGangPoliticsJson,
  getActiveBoat,
  getGangPoliticsSummary,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getSectorDisplayName,
  isRecordInActiveSector,
  normalizeBirthMonth,
} from '../game/engine';
import { REGION_COMMODITIES } from '../game/region';
import { RegionCompassPanel } from './RegionOverlay';
import type { GameState, PropertyRecord, RegionSectorKey } from '../game/types';

interface CityTabPanelProps {
  state: GameState;
  totalMonthlyRent: number;
  onJumpToTile: (col: number, row: number) => void;
  onToggleFront: (tileId: string, sectorKey?: RegionSectorKey) => void;
  onUpgradeProperty: (tileId: string, sectorKey?: RegionSectorKey) => void;
  onToast: (msg: string) => void;
  regionEnabled?: boolean;
  onSelectNeighbor?: (key: RegionSectorKey) => void;
}

export const CityTabPanel: React.FC<CityTabPanelProps> = ({
  state,
  totalMonthlyRent,
  onJumpToTile,
  onToggleFront,
  onUpgradeProperty,
  onToast,
  regionEnabled = false,
  onSelectNeighbor,
}) => {
  const summary = getGangPoliticsSummary(state);
  const localProps = regionEnabled
    ? state.properties.filter((pr) => isRecordInActiveSector(state, pr.sectorKey))
    : state.properties;
  const remoteProps = regionEnabled
    ? state.properties.filter((pr) => !isRecordInActiveSector(state, pr.sectorKey))
    : [];
  const activeBoat = regionEnabled ? getActiveBoat(state) : null;
  const cargoUsed = regionEnabled ? getPlayerCargoUsed(state) : 0;
  const cargoCap = regionEnabled ? getPlayerCargoCapacity(state) : 0;
  const cargoItems = regionEnabled
    ? REGION_COMMODITIES.map((c) => ({
        def: c,
        lot: state.player.cargoManifest?.[c.id],
      })).filter((x) => x.lot && x.lot.qty > 0)
    : [];

  const renderPropertyRow = (pr: PropertyRecord, isRemote: boolean) => {
    const [c, r] = pr.tileId.split(',').map(Number);
    const cityLabel = isRemote ? getSectorDisplayName(state, pr.sectorKey) : null;
    return (
      <div key={`${pr.sectorKey ?? 'C'}:${pr.tileId}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
        <button
          type="button"
          onClick={() => {
            if (isRemote && pr.sectorKey && onSelectNeighbor) {
              onSelectNeighbor(pr.sectorKey);
            } else {
              onJumpToTile(c, r);
            }
          }}
          className="flex items-center gap-1.5 text-left text-[#ecebe4] hover:text-[#4fb477]"
        >
          <Crosshair className="h-3 w-3 shrink-0 text-[#6c6a76]" />
          <span>
            {pr.label} <span className="text-[10px] text-[#c8963e]">L{pr.upgradeLevel}</span>
            {pr.isFront && <span className="ml-1 text-[10px] text-[#6fa2d4]">[Front]</span>}
            {cityLabel && <span className="ml-1.5 text-[10px] text-[#9896a3]">· {cityLabel}</span>}
          </span>
        </button>
        <div className="flex gap-1.5">
          {!pr.isFront && (
            <button
              type="button"
              disabled={Boolean(state.prison)}
              onClick={() => onToggleFront(pr.tileId, pr.sectorKey)}
              className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40 whitespace-nowrap"
            >
              Front $180
            </button>
          )}
          {pr.upgradeLevel < 3 && (
            <button
              type="button"
              disabled={Boolean(state.prison)}
              onClick={() => onUpgradeProperty(pr.tileId, pr.sectorKey)}
              className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d8d4c8] tabular-nums disabled:opacity-40 whitespace-nowrap"
            >
              +L{pr.upgradeLevel + 1} (${(pr.upgradeLevel + 1) * 180})
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="touch-scroll h-full overflow-y-auto px-3 pt-3.5 pb-8 sm:px-5 sm:py-4">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 md:grid-cols-2">
        {regionEnabled && state.region && onSelectNeighbor && (
          <RegionCompassPanel state={state} onSelectNeighbor={onSelectNeighbor} />
        )}
        <section className="border border-[#262632] bg-[#111115] p-4">
          <div className="flex items-center justify-between border-b border-[#262632] pb-2">
            <h2 className="text-sm font-semibold text-[#ecebe4]">{state.city.name} Crews</h2>
            <span className="text-[10px] text-[#6c6a76] tabular-nums">
              {BIOME_META[state.city.biome ?? 'temperate'].shortLabel} · Heat {state.city.heatLevel} · {state.city.policeSweepActive ? 'Sweep Active' : 'Calm'}
            </span>
          </div>
          {state.city.activeModifierLabel && (
            <p className="mt-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-[10px] text-[#6fa2d4]">
              {state.city.activeModifierLabel}
            </p>
          )}
          <div className="mt-2 divide-y divide-[#262632]">
            {state.gangs.map((g) => {
              const turf = state.tiles.filter((t) => t.gangId === g.id).length;
              const activeCrew = state.npcs.filter((n) => n.alive && n.gangId === g.id).length;
              const wars = state.gangs
                .filter((o) => o.id !== g.id && (g.treaties?.[o.id]?.status === 'war' || g.treaties?.[o.id]?.status === 'blood'))
                .map((o) => o.tag);
              const truces = state.gangs
                .filter((o) => o.id !== g.id && (g.treaties?.[o.id]?.status === 'ceasefire' || g.treaties?.[o.id]?.status === 'truce'))
                .map((o) => o.tag);
              const satLabel =
                regionEnabled && g.isSatellite && g.originSectorKey
                  ? `Satellite · ${getSectorDisplayName(state, g.originSectorKey)}`
                  : null;
              return (
                <div key={g.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ecebe4]">
                      <span className="h-2.5 w-2.5" style={{ backgroundColor: g.color }} />
                      {g.name} <span className="text-[10px] font-normal text-[#6c6a76]">[{g.tag}]</span>
                      {satLabel && <span className="text-[9px] font-normal text-[#a385e0]">· {satLabel}</span>}
                      {g.cavalryActive && (
                        <span className="border border-[#b23a3a] bg-[#211313] px-1 text-[9px] text-[#f0a3a3]">CAVALRY</span>
                      )}
                    </span>
                    <span className="text-[10px] text-[#9896a3] tabular-nums">
                      {turf} blk · {activeCrew} mbr · str {g.strength} · ${g.treasury ?? 0}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#9896a3]">
                    Lead: {g.leaderName || 'Vacant'} · {INITIATION_LABELS[g.initiationType].name} · {g.lastMove}
                  </p>
                  {(wars.length > 0 || truces.length > 0) && (
                    <div className="mt-1 flex flex-wrap gap-2 text-[9px]">
                      {wars.length > 0 && <span className="text-[#d96363]">War: {wars.join(', ')}</span>}
                      {truces.length > 0 && <span className="text-[#4fb477]">Cease-Fire: {truces.join(', ')}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex flex-col gap-4">
          {regionEnabled && (activeBoat || cargoUsed > 0) && (
            <section className="border border-[#262632] bg-[#111115] p-4">
              <div className="flex items-center justify-between border-b border-[#262632] pb-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
                  <Anchor className="h-4 w-4 text-[#6fa2d4]" /> Harbor &amp; Transit Hold
                </h2>
                <span className="text-[10px] text-[#9896a3] tabular-nums">
                  {cargoUsed}/{cargoCap}u
                </span>
              </div>
              <div className="mt-2 space-y-1.5 text-xs">
                {activeBoat && (
                  <div className="flex items-center justify-between text-[#d8d4c8]">
                    <span className="font-medium">{activeBoat.name}</span>
                    <span className="text-[10px] text-[#6fa2d4] tabular-nums">
                      +{activeBoat.cargoBonus}u hold · -{activeBoat.riskReduction}% sea risk
                    </span>
                  </div>
                )}
                {cargoItems.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#9896a3] tabular-nums">
                    <span className="flex items-center gap-1 text-[#d6a754]">
                      <Package className="h-3 w-3" /> Hold:
                    </span>
                    {cargoItems.map(({ def, lot }) => (
                      <span key={def.id}>
                        {lot!.qty}× {def.shortName} (@${lot!.avgBuyPrice})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="border border-[#262632] bg-[#111115] p-4">
            <div className="flex items-center justify-between border-b border-[#262632] pb-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
                <Building2 className="h-4 w-4 text-[#4fb477]" /> Properties &amp; Fronts
              </h2>
              <span className="text-xs font-semibold text-[#4fb477] tabular-nums">+${totalMonthlyRent}/mo</span>
            </div>
            {state.properties.length === 0 ? (
              <p className="mt-3 text-xs text-[#9896a3]">Buy affordable blocks on the Map tab to build passive income and upgrade facades.</p>
            ) : !regionEnabled ? (
              <div className="mt-2 divide-y divide-[#262632]">
                {localProps.map((pr) => renderPropertyRow(pr, false))}
              </div>
            ) : (
              <div className="mt-2 space-y-3">
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#4fb477]">
                    Here · {state.city.name} ({localProps.length})
                  </div>
                  {localProps.length === 0 ? (
                    <p className="text-[11px] text-[#6c6a76]">No holdings in {state.city.name} yet.</p>
                  ) : (
                    <div className="divide-y divide-[#262632]">
                      {localProps.map((pr) => renderPropertyRow(pr, false))}
                    </div>
                  )}
                </div>
                {remoteProps.length > 0 && (
                  <div className="border-t border-[#262632] pt-2">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#6fa2d4]">
                      Other Cities ({remoteProps.length})
                    </div>
                    <div className="divide-y divide-[#262632]">
                      {remoteProps.map((pr) => renderPropertyRow(pr, true))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="border border-[#262632] bg-[#111115] p-4">
            <div className="flex items-center justify-between border-b border-[#262632] pb-2">
              <h2 className="text-sm font-semibold text-[#ecebe4]">City Districts ({state.districts.length})</h2>
              <span className="text-[10px] text-[#6c6a76] tabular-nums">
                Seed #{state.city.seed} · {state.city.geographyType ? `${state.city.geographyType} · ` : ''}
                {state.city.gridSize ?? 24}×{state.city.gridSize ?? 24}
              </span>
            </div>
            <div className="mt-2 divide-y divide-[#262632]">
              {state.districts.map((d) => {
                const domGang = d.dominantGangId ? state.gangs.find((g) => g.id === d.dominantGangId) : null;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onJumpToTile(d.seedCol, d.seedRow)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:bg-[#18181f]/60"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#ecebe4]">{d.name}</div>
                      <div className="text-[10px] text-[#9896a3] tabular-nums">
                        {ZONE_META[d.zoneType].label} · {d.tileCount} tiles · heat {d.avgHeat}
                      </div>
                    </div>
                    {domGang ? (
                      <span className="shrink-0 text-[10px] font-semibold" style={{ color: domGang.color }}>
                        {domGang.tag}
                      </span>
                    ) : (
                      <span className="shrink-0 text-[10px] text-[#6c6a76]">Neutral</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-3 border border-[#262632] bg-[#111115] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
              <h2 className="text-sm font-semibold text-[#ecebe4]">
                Street Politics &amp; Lineages ({summary.totalActive})
              </h2>
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (!navigator.clipboard?.writeText) {
                      throw new Error('Clipboard unavailable');
                    }
                    await navigator.clipboard.writeText(exportGangPoliticsJson(state));
                    onToast('Copied gang politics JSON!');
                  } catch {
                    onToast('Clipboard unavailable in this view.');
                  }
                }}
                className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
              >
                Copy JSON
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[10px] tabular-nums sm:grid-cols-5">
              <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                <div className="text-[#6c6a76]">Umbrellas</div>
                <div className="font-semibold text-[#ecebe4]">{summary.umbrellas}</div>
              </div>
              <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                <div className="text-[#6c6a76]">Sets</div>
                <div className="font-semibold text-[#a385e0]">{summary.sets}</div>
              </div>
              <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                <div className="text-[#6c6a76]">Blood Wars</div>
                <div className="font-semibold text-[#d96363]">{summary.bloodWars.length}</div>
              </div>
              <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                <div className="text-[#6c6a76]">Active Beefs</div>
                <div className="font-semibold text-[#c8963e]">{summary.activeBeefs.length}</div>
              </div>
              <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                <div className="text-[#6c6a76]">Alliances</div>
                <div className="font-semibold text-[#6fa2d4]">{summary.alliances.length}</div>
              </div>
            </div>
            <div className="divide-y divide-[#262632]">
              {summary.colorLineages.map((l) => (
                <div key={l.id} className={`flex items-center justify-between gap-2 py-1.5 text-[11px] ${l.parentGangId ? 'pl-4' : ''}`}>
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-3 w-3 shrink-0 overflow-hidden border border-[#0a0a0c]">
                      <span className="h-full w-2/3" style={{ backgroundColor: l.palette.primary }} />
                      <span className="h-full w-1/3" style={{ backgroundColor: l.palette.accent }} />
                    </span>
                    <span className="truncate font-semibold text-[#ecebe4]">{l.name}</span>
                    <span className="text-[10px] text-[#6c6a76]">[{l.tag}]</span>
                    {l.kind === 'set' && (
                      <span className={`text-[9px] uppercase ${l.betrayedParent ? 'text-[#d96363]' : 'text-[#9896a3]'}`}>
                        {l.betrayedParent ? 'betrayed' : 'set'}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] text-[#9896a3] tabular-nums">{l.turfCount} blks</span>
                </div>
              ))}
            </div>
            {summary.eventsLog.length > 0 && (
              <div className="space-y-1 border-t border-[#262632] pt-2">
                <div className="text-[10px] uppercase text-[#6c6a76]">Recent Politics Log</div>
                {summary.eventsLog.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="text-[11px] text-[#9896a3]">
                    <span className="font-medium text-[#ecebe4]">{ev.title}</span> · T{ev.turn}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="border border-[#262632] bg-[#111115] p-4">
            <h2 className="flex items-center gap-1.5 border-b border-[#262632] pb-2 text-sm font-semibold text-[#ecebe4]">
              <Skull className="h-4 w-4 text-[#c8963e]" /> Graveyard / Memorial Wall
            </h2>
            {state.graveyard.length === 0 ? (
              <p className="mt-3 text-xs text-[#9896a3]">No fallen legends yet. Past runs paint glowing murals right on the city walls.</p>
            ) : (
              <div className="mt-2 divide-y divide-[#262632]">
                {state.graveyard.map((g) => (
                  <div key={g.id} className="flex items-center gap-3 py-2 text-xs">
                    <PixelPortrait
                      skinTone={g.skinTone}
                      gender={g.gender}
                      hairStyle={g.hairStyle}
                      hairColor={g.hairColor}
                      facialHair={g.facialHair}
                      earrings={g.earrings}
                      bandanaColor={g.bandanaColor}
                      shirtColor={g.shirtColor}
                      outfitStyle={g.outfitStyle}
                      gangAccessory={g.gangAccessory}
                      dead
                      size={36}
                      seed={g.id}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#ecebe4]">
                        {g.name} ({g.yearBorn}–{g.yearDied}){g.birthMonth ? ` · Born ${MONTHS[normalizeBirthMonth(g.birthMonth) - 1]}` : ''}
                      </div>
                      <div className="truncate text-[10px] text-[#9896a3]">
                        {g.rank} · Peak ${g.peakCash} · {g.causeOfDeath}
                        {regionEnabled && g.sectorKey ? ` · ${getSectorDisplayName(state, g.sectorKey)}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

