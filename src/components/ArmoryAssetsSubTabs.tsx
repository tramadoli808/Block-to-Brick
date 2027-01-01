import React, { useState } from 'react';
import { Car } from 'lucide-react';
import { VEHICLE_COLORS, WEAPON_CATALOG, WEAPON_TIER_LABELS } from '../game/data';
import {
  buyVehicle,
  buyWeapon,
  chopVehicle,
  clamp,
  depositWeaponToGangStash,
  dumpWeapon,
  fortifySinglePropertyState,
  getCurrentAutoLot,
  getKarmaPrice,
  getSectorDisplayName,
  giveOrLendWeaponToNpc,
  isRecordInActiveSector,
  isRegionActive,
  refreshAutoLot,
  reloadWeapon,
  repairVehicle,
  repairWeapon,
  replateVehicle,
  retrieveWeaponFromNpc,
  returnBorrowedWeapon,
  sellVehicle,
  sellWeapon,
  setCarryWeapon,
  wipeWeaponSerial,
  withdrawWeaponFromGangStash,
} from '../game/engine';
import {
  CIVIC_DONATION_AMOUNTS,
  LEGAL_TIERS,
  PENTHOUSE_TIERS,
  SECURITY_TIERS,
  computeEmpireOverhead,
  computeNetWorth,
  donateCivicEndowment,
  getPenthouseSpec,
  setRetainerTier,
  upgradePenthouse,
} from '../game/empire';
import { playSfx } from '../game/audio';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';
import type { GameState, RegionSectorKey, Tile, WeaponInstance, WeaponTier } from '../game/types';

interface ArmorySubTabProps {
  state: GameState;
  carryWeapon: WeaponInstance | null;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast: (msg: string) => void;
}

export const ArmorySubTab: React.FC<ArmorySubTabProps> = ({
  state,
  carryWeapon,
  onSetState,
  onToast,
}) => {
  const [selectedHomieByWep, setSelectedHomieByWep] = useState<Record<string, string>>({});
  const isJailed = Boolean(state.prison);
  const trustedHomies = state.npcs.filter(
    (n) =>
      n.alive &&
      (isJailed ? Boolean(n.inPrison) : !n.inPrison && n.bond >= 25 && n.grudge !== 'beef' && n.grudge !== 'blood')
  );
  const playerGang = state.player.gangId ? state.gangs.find((g) => g.id === state.player.gangId) ?? null : null;
  const stashWeapons = playerGang?.weaponStash ?? [];
  const homiesHoldingPlayerIron = state.npcs
    .filter((n) => n.alive && (n.heldWeapons ?? []).some((w) => w.ownerId === 'player'))
    .flatMap((n) => (n.heldWeapons ?? []).filter((w) => w.ownerId === 'player').map((w) => ({ npc: n, weapon: w })));

  return (
    <div className="space-y-4">
      <section className="space-y-2.5 border border-[#262632] bg-[#111115] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#ecebe4]">Active Carry Slot vs Home Stash</h3>
          <span className="text-[10px] text-[#d96363]">
            {carryWeapon?.illegal ? 'Warning: illegal item in Carry — seized on police sweep!' : 'Carry slot clean'}
          </span>
        </div>
        {state.player.weapons.length === 0 ? (
          <p className="text-xs text-[#9896a3]">No weapons owned yet. Browse Goldline Pawn, Back-Alley Plug, or borrow from a trusted homie.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {state.player.weapons.map((w) => {
              const carried = state.player.carryWeaponId === w.id;
              const dur = w.durability ?? 100;
              const isBorrowed = Boolean(w.ownerId && w.ownerId !== 'player');
              const ownerNpc = isBorrowed ? state.npcs.find((n) => n.id === w.ownerId) : undefined;
              const repFee = getKarmaPrice(Math.max(15, Math.round((100 - dur) * 0.45)), state.player.karma ?? 0, 'clean');
              const defaultHomieId = trustedHomies[0]?.id ?? '';
              const chosenHomieId =
                selectedHomieByWep[w.id] && trustedHomies.some((h) => h.id === selectedHomieByWep[w.id])
                  ? selectedHomieByWep[w.id]
                  : defaultHomieId;
              const canPassToHomie = Boolean(chosenHomieId && (!isJailed || w.kind === 'melee'));

              return (
                <div key={w.id} className={`border p-3 text-xs ${carried ? 'border-[#d6a754] bg-[#1d1810]' : 'border-[#262632] bg-[#0a0a0c]'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#ecebe4]">
                      {w.name}
                      {w.hot && (
                        <span className="ml-1.5 border border-[#d96363] bg-[#2a1515] px-1 py-0.5 text-[9px] font-semibold uppercase text-[#f0a3a3]">
                          HOT{(w.hotCount ?? 0) > 1 ? ` ×${w.hotCount}` : ''}
                        </span>
                      )}
                      {isBorrowed && (
                        <span className="ml-1.5 border border-[#4a7ba7] bg-[#141d26] px-1 py-0.5 text-[9px] font-semibold uppercase text-[#6fa2d4]">
                          BORROWED
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] uppercase text-[#d6a754]">{carried ? 'CARRY' : 'STASH'}</span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#9896a3] tabular-nums">
                    DMG {w.damage} · {w.maxAmmo > 0 ? `Ammo ${w.ammo}/${w.maxAmmo}` : 'Melee'} · Cond{' '}
                    <span className={dur < 30 ? 'font-semibold text-[#d96363]' : dur < 65 ? 'text-[#c8963e]' : 'text-[#4fb477]'}>
                      {dur}%{dur < 30 ? ' (Jam risk)' : ''}
                    </span>
                    {ownerNpc && <span className="text-[#6fa2d4]"> · Owner: {ownerNpc.name}</span>}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSetState((p) => setCarryWeapon(p, carried ? null : w.id));
                        playSfx('metal', state.settings.muted);
                      }}
                      className="h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#ecebe4]"
                    >
                      {carried ? 'Move to Stash' : 'Equip Carry'}
                    </button>
                    {w.maxAmmo > 0 && w.ammo < w.maxAmmo && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = reloadWeapon(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'reload' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]"
                      >
                        Reload (${w.ammoCost})
                      </button>
                    )}
                    {dur < 100 && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = repairWeapon(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d6a754]"
                      >
                        Repair (${repFee})
                      </button>
                    )}
                    {isBorrowed ? (
                      <button
                        type="button"
                        onClick={() => {
                          const r = returnBorrowedWeapon(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]"
                      >
                        Return
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(w.hot)}
                        title={w.hot ? 'Wipe serial or cool off before selling to pawn' : 'Sell weapon'}
                        onClick={() => {
                          onSetState((p) => sellWeapon(p, w.id));
                          playSfx('coin', state.settings.muted);
                        }}
                        className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                      >
                        {w.hot ? 'Sell (Hot)' : `Sell ($${Math.max(10, Math.round(w.resale * clamp(dur / 100, 0.35, 1)))})`}
                      </button>
                    )}
                    {!isJailed && playerGang && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = depositWeaponToGangStash(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#7c5cbf] bg-[#191424] px-2 text-[10px] text-[#a385e0]"
                      >
                        {w.hot ? 'Cool in Stash' : 'Gang Stash'}
                      </button>
                    )}
                    {w.hot && (
                      <button
                        type="button"
                        disabled={!canUseTurnAction(state, 'clean:wipe_wep', 2)}
                        onClick={() => {
                          const r = wipeWeaponSerial(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#6fa2d4] bg-[#121c26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                      >
                        Wipe (${getKarmaPrice(90, state.player.karma ?? 0, 'plug')})
                      </button>
                    )}
                    {(w.hot || w.illegal) && (
                      <button
                        type="button"
                        disabled={!canUseTurnAction(state, 'clean:dump_wep', 2)}
                        onClick={() => {
                          const r = dumpWeapon(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx('click', state.settings.muted);
                        }}
                        className="h-7 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282] disabled:opacity-40"
                      >
                        Dump Iron
                      </button>
                    )}
                  </div>

                  {/* Give / Lend / Cool w/ trusted homie */}
                  {trustedHomies.length > 0 && canPassToHomie && (
                    <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-[#262632] pt-2">
                      <select
                        value={chosenHomieId}
                        onChange={(e) => setSelectedHomieByWep((prev) => ({ ...prev, [w.id]: e.target.value }))}
                        className="h-6 max-w-[130px] border border-[#262632] bg-[#111115] px-1 text-[10px] text-[#d8d4c8]"
                      >
                        {trustedHomies.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({h.bond >= 0 ? `+${h.bond}` : h.bond})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const r = giveOrLendWeaponToNpc(state, w.id, chosenHomieId, w.hot ? 'cool' : 'lend');
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-6 border border-[#4a7ba7]/70 bg-[#141d26] px-1.5 text-[10px] text-[#6fa2d4]"
                      >
                        {w.hot ? 'Drop Off (Cool)' : 'Lend'}
                      </button>
                      {!isBorrowed && (
                        <button
                          type="button"
                          onClick={() => {
                            const r = giveOrLendWeaponToNpc(state, w.id, chosenHomieId, 'give');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                          }}
                          className="h-6 border border-[#2e8b57]/70 bg-[#132118] px-1.5 text-[10px] text-[#4fb477]"
                        >
                          Give
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Gang Armory Stash & Homies Holding Your Iron */}
      {(playerGang || homiesHoldingPlayerIron.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {playerGang && (
            <section className="space-y-2 border border-[#7c5cbf]/50 bg-[#13101a] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#a385e0]">
                  {playerGang.name} Weapon Stash ({stashWeapons.length}/8)
                </h3>
                <span className="text-[10px] text-[#9896a3] tabular-nums">
                  Stash Heat {playerGang.stashHeat ?? 0}
                </span>
              </div>
              {stashWeapons.length === 0 ? (
                <p className="text-[10px] text-[#9896a3]">Empty locker. Drop hot pieces here to cool off-body in 2–3 months.</p>
              ) : (
                <div className="space-y-1.5">
                  {stashWeapons.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#ecebe4] truncate">
                          {w.name}
                          {w.hot ? (
                            <span className="ml-1.5 text-[9px] text-[#d96363]">
                              · COOLING {w.coolMonthsLeft ?? 1}m
                            </span>
                          ) : (
                            <span className="ml-1.5 text-[9px] text-[#4fb477]">· CLEAN</span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#9896a3] tabular-nums">
                          DMG {w.damage} · {w.maxAmmo > 0 ? `${w.ammo}/${w.maxAmmo}` : 'Melee'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isJailed}
                        onClick={() => {
                          const r = withdrawWeaponFromGangStash(state, w.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 shrink-0 border border-[#7c5cbf] bg-[#191424] px-2 text-[10px] text-[#d5c6f2] disabled:opacity-40"
                      >
                        Pull
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {homiesHoldingPlayerIron.length > 0 && (
            <section className="space-y-2 border border-[#4a7ba7]/50 bg-[#0e151d] p-4">
              <h3 className="text-xs font-semibold text-[#6fa2d4]">
                Homies Holding Your Iron ({homiesHoldingPlayerIron.length})
              </h3>
              <div className="space-y-1.5">
                {homiesHoldingPlayerIron.map(({ npc, weapon }) => {
                  const sameSpot = Boolean(state.prison) === Boolean(npc.inPrison);
                  return (
                    <div key={weapon.id} className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#ecebe4] truncate">
                          {weapon.name} <span className="text-[10px] font-normal text-[#9896a3]">w/ {npc.name}</span>
                        </div>
                        <div className="text-[10px] text-[#9896a3] tabular-nums">
                          {weapon.hot ? (
                            <span className="text-[#d96363]">COOLING {weapon.coolMonthsLeft ?? 1}m left</span>
                          ) : (
                            <span className="text-[#4fb477]">CLEAN · ready for pickup</span>
                          )}
                          {!sameSpot && <span className="ml-1.5 text-[#d6a754]">· different location</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!sameSpot}
                        onClick={() => {
                          const r = retrieveWeaponFromNpc(state, npc.id, weapon.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 shrink-0 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                      >
                        Pick Up
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Tiered 22-Weapon Catalog (Pawn & Plug) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(['pawn', 'plug'] as const).map((src) => {
          const items = WEAPON_CATALOG.filter((w) => w.source === src);
          const tiers = ([1, 2, 3, 4] as WeaponTier[]).filter((t) => items.some((w) => (w.tier ?? 1) === t));
          return (
            <section key={src} className="space-y-3 border border-[#262632] bg-[#111115] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className={`text-xs font-semibold ${src === 'plug' ? 'text-[#d96363]' : 'text-[#d6a754]'}`}>
                  {src === 'plug' ? 'Back-Alley Plug (Illegal Firearms)' : 'Goldline Pawn Shop (Counter Melee)'}
                </h3>
                {src === 'plug' && (state.player.karma ?? 0) <= -25 && <span className="text-[10px] text-[#4fb477]">-15% Rep</span>}
              </div>
              {tiers.map((tier) => (
                <div key={tier} className="space-y-1.5">
                  <div className="border-b border-[#262632] pb-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#6c6a76]">
                    {WEAPON_TIER_LABELS[tier]}
                  </div>
                  {items
                    .filter((w) => (w.tier ?? 1) === tier)
                    .map((def) => {
                      const price = getKarmaPrice(def.price, state.player.karma ?? 0, src === 'plug' ? 'plug' : 'clean');
                      return (
                        <div key={def.id} className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#ecebe4]">{def.name}</div>
                            <div className="truncate text-[10px] text-[#9896a3] tabular-nums">
                              DMG {def.damage}
                              {def.maxAmmo > 0 ? ` · ${def.maxAmmo}rd` : ''} · Heat {def.heatPenalty} · {def.blurb}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const r = buyWeapon(state, def.id);
                              onSetState(r.state);
                              onToast(r.msg);
                              playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                            }}
                            className="h-8 shrink-0 border border-[#d8d4c8] bg-[#18181f] px-2.5 text-[11px] font-semibold text-[#ecebe4] tabular-nums"
                          >
                            ${price}
                          </button>
                        </div>
                      );
                    })}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
};

interface AssetsSubTabProps {
  state: GameState;
  totalMonthlyRent: number;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast: (msg: string) => void;
  onReclaimImpound: (vehicleId: string) => void;
  onTuneVehicle: (vehicleId: string) => void;
  onLaunderCash: (amount: number) => void;
  onToggleFront: (tileId: string, sectorKey?: RegionSectorKey) => void;
  onMoveHome: (tile: Tile) => void;
  onUpgradeProperty: (tileId: string, sectorKey?: RegionSectorKey) => void;
  onSellProperty: (tileId: string, sectorKey?: RegionSectorKey) => void;
}

export const AssetsSubTab: React.FC<AssetsSubTabProps> = ({
  state,
  totalMonthlyRent,
  onSetState,
  onToast,
  onReclaimImpound,
  onTuneVehicle,
  onLaunderCash,
  onToggleFront,
  onMoveHome,
  onUpgradeProperty,
  onSellProperty,
}) => (
  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
    <section className="space-y-2.5 border border-[#262632] bg-[#111115] p-4">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
        <Car className="h-4 w-4 text-[#6fa2d4]" /> Owned Vehicles
      </h3>
      {state.player.vehicles.length === 0 ? (
        <p className="text-xs text-[#9896a3]">No whips parked yet. Buy one from Main St Auto below.</p>
      ) : (
        <div className="space-y-1.5">
          {state.player.vehicles.map((v) => {
            const active = state.player.activeVehicleId === v.id && !v.impounded;
            const cond = v.condition ?? 100;
            const tune = v.tuneLevel ?? 0;
            const repCost = Math.max(25, Math.round((100 - cond) * 0.95));
            return (
              <div
                key={v.id}
                className={`flex flex-wrap items-center justify-between gap-2 border p-2.5 text-xs ${
                  v.impounded ? 'border-[#b23a3a] bg-[#1b1111]' : active ? 'border-[#6fa2d4] bg-[#141d26]' : 'border-[#262632] bg-[#0a0a0c]'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ecebe4]">
                    {v.color && (
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 border border-[#3a3a48]"
                        title={v.color}
                        style={{
                          backgroundColor: VEHICLE_COLORS.find((c) => c.name === v.color)?.swatch ?? '#6c6a76',
                        }}
                      />
                    )}
                    <span>
                      {v.color ? `${v.color} ` : ''}
                      {v.year ? `${v.year} ` : ''}
                      {v.name}
                    </span>
                    {tune > 0 && <span className="text-[10px] text-[#d6a754]">[Stage {tune}]</span>}
                    {v.hot && (
                      <span className="border border-[#d96363] bg-[#2a1515] px-1 py-0.5 text-[9px] font-semibold uppercase text-[#f0a3a3]">
                        HOT
                      </span>
                    )}
                    {v.impounded && <span className="text-[10px] font-semibold text-[#d96363]">[IMPOUNDED]</span>}
                    {v.vandalized && cond < 100 && <span className="text-[10px] font-semibold text-[#d96363]">· Vandalized</span>}
                  </div>
                  <div className="text-[10px] text-[#9896a3] tabular-nums">
                    +{v.speedBonus} spd · +{v.escapeBonus}% escape · +{v.cloutBonus} clout · Cond{' '}
                    <span className={cond <= 20 ? 'font-semibold text-[#d96363]' : cond < 45 ? 'text-[#d96363]' : 'text-[#4fb477]'}>
                      {cond}%{cond <= 20 && !v.impounded ? ' (Crash risk!)' : ''}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {v.impounded ? (
                    <button
                      type="button"
                      onClick={() => onReclaimImpound(v.id)}
                      className="h-7 border border-[#d96363] bg-[#2a1515] px-2 text-[10px] font-semibold text-[#ecebe4]"
                    >
                      Reclaim $240
                    </button>
                  ) : (
                    <>
                      {!active && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetState((p) => ({
                              ...p,
                              player: { ...p.player, activeVehicleId: v.id, hasCar: true },
                            }))
                          }
                          className="h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#ecebe4]"
                        >
                          Drive
                        </button>
                      )}
                      {cond < 100 && (
                        <button
                          type="button"
                          onClick={() => {
                            const r = repairVehicle(state, v.id);
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                          }}
                          className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d6a754]"
                        >
                          Fix ${repCost}
                        </button>
                      )}
                      {tune < 2 && (
                        <button
                          type="button"
                          onClick={() => onTuneVehicle(v.id)}
                          className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]"
                        >
                          Tune S{tune + 1} ($220)
                        </button>
                      )}
                      {v.hot && (
                        <button
                          type="button"
                          disabled={!canUseTurnAction(state, 'clean:replate', 1)}
                          onClick={() => {
                            const r = replateVehicle(state, v.id);
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                          }}
                          className="h-7 border border-[#6fa2d4] bg-[#121c26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                        >
                          Re-Plate $110
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canUseTurnAction(state, 'clean:chop', 1)}
                        onClick={() => {
                          const r = chopVehicle(state, v.id);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754] disabled:opacity-40"
                      >
                        Chop ${Math.max(40, Math.round(v.value * 0.74 * clamp(cond / 100, 0.45, 1)))}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(v.hot)}
                        title={v.hot ? 'Re-plate before selling clean' : 'Sell vehicle'}
                        onClick={() => {
                          onSetState((p) => sellVehicle(p, v.id));
                          playSfx('coin', state.settings.muted);
                        }}
                        className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                      >
                        {v.hot ? 'Sell (Hot)' : `Sell $${Math.max(50, Math.round(v.value * clamp(cond / 100, 0.4, 1)))}`}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-1.5 border-t border-[#262632] pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-semibold text-[#d8d4c8]">Main St Auto Lot · Rotates Monthly</div>
          {(() => {
            const canRefresh = canUseTurnAction(state, 'auto:reroll', 2);
            const used = getTurnActionCount(state, 'auto:reroll');
            return (
              <button
                type="button"
                disabled={!canRefresh}
                onClick={() => {
                  const r = refreshAutoLot(state);
                  onSetState(r.state);
                  onToast(r.msg);
                  playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                }}
                className="h-6 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#9896a3] hover:border-[#6fa2d4] hover:text-[#ecebe4] disabled:opacity-40"
              >
                {canRefresh ? `New Stock $25 (${2 - used} left)` : 'Lot Scouted (0/2)'}
              </button>
            );
          })()}
        </div>
        {(() => {
          const lot = getCurrentAutoLot(state);
          if (lot.length === 0) {
            return (
              <p className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-[11px] text-[#9896a3]">
                Lot sold out this month. Scout a new shipment or advance the turn.
              </p>
            );
          }
          return lot.map((listing) => {
            const swatch = VEHICLE_COLORS.find((c) => c.name === listing.color)?.swatch ?? '#6c6a76';
            const tagColor =
              listing.tag === 'Showroom'
                ? 'text-[#d6a754]'
                : listing.tag === 'Sleeper'
                  ? 'text-[#6fa2d4]'
                  : listing.tag === 'Mint'
                    ? 'text-[#4fb477]'
                    : listing.tag === 'Beater'
                      ? 'text-[#c8963e]'
                      : 'text-[#9896a3]';
            return (
              <div key={listing.id} className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ecebe4]">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 border border-[#3a3a48]"
                      title={listing.color}
                      style={{ backgroundColor: swatch }}
                    />
                    <span className="truncate">
                      {listing.color} {listing.year} {listing.name}
                    </span>
                    {listing.tag && <span className={`text-[9px] uppercase ${tagColor}`}>[{listing.tag}]</span>}
                  </div>
                  <div className="truncate text-[10px] text-[#9896a3] tabular-nums">
                    +{listing.speedBonus} spd · +{listing.escapeBonus}% esc · +{listing.cloutBonus} clout · {listing.condition}% cond
                  </div>
                  <div className="truncate text-[10px] text-[#6c6a76]">{listing.blurb}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const r = buyVehicle(state, listing.id);
                    onSetState(r.state);
                    onToast(r.msg);
                    playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                  }}
                  className="h-8 shrink-0 border border-[#6fa2d4] bg-[#141d26] px-2.5 text-[11px] font-semibold text-[#ecebe4] tabular-nums hover:border-[#ecebe4]"
                >
                  ${listing.price}
                </button>
              </div>
            );
          });
        })()}
      </div>
    </section>

    <div className="flex flex-col gap-4">
      <section className="space-y-2 border border-[#262632] bg-[#111115] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#ecebe4]">Bank &amp; Cash Summary</h3>
          <span className="text-[10px] text-[#6fa2d4] tabular-nums">
            APY {state.city.bankApyPct}%/mo
            {state.properties.some((pr) => pr.isFront) && ' · Clean Fronts Active'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="border border-[#262632] bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">Street Cash</div>
            <div className="font-semibold text-[#4fb477]">${state.player.cash}</div>
          </div>
          <div className="border border-[#262632] bg-[#0a0a0c] p-2.5">
            <div className="text-[10px] text-[#9896a3]">First Civic Bank</div>
            <div className="font-semibold text-[#6fa2d4]">${state.player.bank}</div>
          </div>
        </div>
        {(() => {
          const launderUsed = getTurnActionCount(state, 'life:launder');
          return (
            <button
              type="button"
              disabled={launderUsed >= 2 || Boolean(state.prison)}
              onClick={() => onLaunderCash(150)}
              className="h-8 w-full border border-[#4a7ba7] bg-[#141d26] text-[10px] font-medium text-[#ecebe4] disabled:opacity-40"
            >
              {launderUsed >= 2
                ? 'Laundered 2/2 This Month'
                : `Launder $150 Street Cash (${2 - launderUsed}/2 left)`}
            </button>
          );
        })()}
      </section>

      <section className="space-y-2 border border-[#262632] bg-[#111115] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#ecebe4]">Properties &amp; Business Fronts</h3>
          <span className="text-xs text-[#4fb477] tabular-nums">+${totalMonthlyRent}/mo</span>
        </div>
        {state.properties.length === 0 ? (
          <p className="text-xs text-[#9896a3]">Buy affordable blocks on the Map tab to build passive income.</p>
        ) : (
          <div className="divide-y divide-[#262632]">
            {state.properties.map((pr) => {
              const inActive = isRecordInActiveSector(state, pr.sectorKey);
              const tile = inActive ? state.tiles.find((t) => t.id === pr.tileId) : undefined;
              const cityTag = isRegionActive(state) && !inActive ? getSectorDisplayName(state, pr.sectorKey) : null;
              return (
                <div key={`${pr.sectorKey ?? 'C'}:${pr.tileId}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <span className="text-[#ecebe4]">
                    {pr.label} <span className="text-[10px] text-[#c8963e]">L{pr.upgradeLevel}</span>
                    {pr.isFront && <span className="ml-1.5 text-[10px] text-[#6fa2d4]">[Front]</span>}
                    {cityTag && <span className="ml-1.5 text-[10px] text-[#9896a3]">· {cityTag}</span>}
                    {(pr.fortifiedTurns ?? 0) > 0 && (
                      <span className="ml-1.5 text-[10px] text-[#4fb477] tabular-nums">[Fortified {pr.fortifiedTurns}m]</span>
                    )}
                    {(pr.damagedMonths ?? 0) > 0 && (
                      <span className="ml-1.5 text-[10px] text-[#d96363] tabular-nums">
                        · {pr.damageReason ? `${pr.damageReason}` : 'Damaged'} ({pr.damagedMonths}m, rent paused)
                      </span>
                    )}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {((pr.fortifiedTurns ?? 0) <= 0 || (pr.damagedMonths ?? 0) > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = fortifySinglePropertyState(state, pr.tileId, pr.sectorKey);
                          onSetState(r.state);
                          onToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]"
                      >
                        Fortify $65
                      </button>
                    )}
                    {!pr.isFront && (
                      <button type="button" onClick={() => onToggleFront(pr.tileId, pr.sectorKey)} className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]">
                        Front $180
                      </button>
                    )}
                    {tile && !tile.isHome && inActive && (
                      <button type="button" onClick={() => onMoveHome(tile)} className="h-7 border border-[#4fb477] bg-[#132118] px-2 text-[10px] text-[#ecebe4]">
                        Move Home
                      </button>
                    )}
                    {pr.upgradeLevel < 3 && (
                      <button type="button" onClick={() => onUpgradeProperty(pr.tileId, pr.sectorKey)} className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d8d4c8]">
                        +L{pr.upgradeLevel + 1} (${(pr.upgradeLevel + 1) * 180})
                      </button>
                    )}
                    <button type="button" onClick={() => onSellProperty(pr.tileId, pr.sectorKey)} className="h-7 border border-[#5a2828] bg-[#1a1111] px-2 text-[10px] text-[#e08282]">
                      Sell
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Late-Game Money Sinks: Retainers, Penthouse & Civic Endowment */}
      {(() => {
        const secTier = state.player.securityDetailTier ?? 0;
        const legTier = state.player.legalRetainerTier ?? 0;
        const phLvl = state.player.penthouseLevel ?? 0;
        const phCur = getPenthouseSpec(state);
        const phNext = phLvl < 3 ? PENTHOUSE_TIERS[(phLvl + 1) as 1 | 2 | 3] : null;
        const emp = computeEmpireOverhead(state);
        const netWorth = computeNetWorth(state);
        const endowed = state.player.civicEndowment ?? 0;

        return (
          <section className="space-y-3 border border-[#262632] bg-[#111115] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#ecebe4]">Retainers, Estates &amp; Civic Sinks</h3>
              <span className="text-[10px] text-[#d6a754] tabular-nums">
                Net Worth ${netWorth.toLocaleString()} · Burn ${emp.total.toLocaleString()}/mo
              </span>
            </div>

            {/* Security Detail */}
            <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#ecebe4]">Security Detail</span>
                <span className="text-[10px] text-[#9896a3] tabular-nums">
                  {SECURITY_TIERS[secTier].name} (${SECURITY_TIERS[secTier].monthlyCost}/mo)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                {SECURITY_TIERS.map((s) => (
                  <button
                    key={s.tier}
                    type="button"
                    disabled={secTier === s.tier || Boolean(state.prison)}
                    onClick={() => {
                      const r = setRetainerTier(state, 'security', s.tier);
                      onSetState(r.state);
                      onToast(r.msg);
                      playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                    }}
                    className={`border px-2 py-1.5 text-left text-[10px] disabled:opacity-50 ${
                      secTier === s.tier
                        ? 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:border-[#d6a754]'
                    }`}
                  >
                    <div className="truncate font-semibold text-[#ecebe4]">T{s.tier} {s.tier === 0 ? 'None' : `$${s.monthlyCost}/m`}</div>
                    <div className="truncate text-[9px]">{s.tier > secTier ? `+$${s.setupCost.toLocaleString()} fee` : s.tier === 0 ? 'Drop' : 'Active'}</div>
                  </button>
                ))}
              </div>
              <div className="text-[10px] text-[#6c6a76]">{SECURITY_TIERS[secTier].benefit}</div>
            </div>

            {/* Legal Retainer */}
            <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#ecebe4]">Legal Retainer</span>
                <span className="text-[10px] text-[#9896a3] tabular-nums">
                  {LEGAL_TIERS[legTier].name} (${LEGAL_TIERS[legTier].monthlyCost}/mo)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                {LEGAL_TIERS.map((l) => (
                  <button
                    key={l.tier}
                    type="button"
                    disabled={legTier === l.tier || Boolean(state.prison)}
                    onClick={() => {
                      const r = setRetainerTier(state, 'legal', l.tier);
                      onSetState(r.state);
                      onToast(r.msg);
                      playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                    }}
                    className={`border px-2 py-1.5 text-left text-[10px] disabled:opacity-50 ${
                      legTier === l.tier
                        ? 'border-[#6fa2d4] bg-[#141d26] text-[#ecebe4]'
                        : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:border-[#6fa2d4]'
                    }`}
                  >
                    <div className="truncate font-semibold text-[#ecebe4]">T{l.tier} {l.tier === 0 ? 'None' : `$${l.monthlyCost}/m`}</div>
                    <div className="truncate text-[9px]">{l.tier > legTier ? `+$${l.setupCost.toLocaleString()} fee` : l.tier === 0 ? 'Drop' : 'Active'}</div>
                  </button>
                ))}
              </div>
              <div className="text-[10px] text-[#6c6a76]">{LEGAL_TIERS[legTier].benefit}</div>
            </div>

            {/* Penthouse Estate */}
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[11px]">
              <div className="min-w-0">
                <div className="font-semibold text-[#ecebe4]">
                  {phCur.name} <span className="text-[10px] font-normal text-[#d6a754]">L{phLvl}/3</span>
                </div>
                <div className="text-[10px] text-[#9896a3] tabular-nums">
                  Equity ${phCur.equity.toLocaleString()} · HOA ${phCur.hoaMonthly}/mo
                </div>
              </div>
              {phNext ? (
                <button
                  type="button"
                  disabled={Boolean(state.prison) || state.player.cash + state.player.bank < phNext.cost}
                  onClick={() => {
                    const r = upgradePenthouse(state);
                    onSetState(r.state);
                    onToast(r.msg);
                    playSfx(r.ok ? 'milestone' : 'click', state.settings.muted);
                  }}
                  className="h-8 shrink-0 border border-[#d6a754] bg-[#211a10] px-2.5 text-[10px] font-semibold text-[#ecebe4] disabled:opacity-40 tabular-nums"
                >
                  Buy L{phNext.level} (${phNext.cost.toLocaleString()})
                </button>
              ) : (
                <span className="text-[10px] font-semibold text-[#4fb477]">Max Estate</span>
              )}
            </div>

            {/* Civic Endowment */}
            <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#ecebe4]">Civic Endowment</span>
                <span className="text-[10px] text-[#4fb477] tabular-nums">Given ${endowed.toLocaleString()}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CIVIC_DONATION_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={Boolean(state.prison) || state.player.cash + state.player.bank < amt}
                    onClick={() => {
                      const r = donateCivicEndowment(state, amt);
                      onSetState(r.state);
                      onToast(r.msg);
                      playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                    }}
                    className="h-8 border border-[#4fb477]/70 bg-[#132118] text-[10px] font-semibold text-[#ecebe4] disabled:opacity-40 tabular-nums"
                  >
                    Give ${amt.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>
          </section>
        );
      })()}
    </div>
  </div>
);
