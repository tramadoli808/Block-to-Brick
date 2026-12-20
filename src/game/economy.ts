import {
  VEHICLE_CATALOG,
  WEAPON_CATALOG,
} from './data';
import { clamp, cloneGameState, uid } from './utils';
import type {
  GameState,
  WeaponInstance,
} from './types';

export function createWeaponInstance(defId: string, origin: WeaponInstance['origin'] = 'pawn'): WeaponInstance | null {
  const def = WEAPON_CATALOG.find((w) => w.id === defId);
  if (!def) return null;
  return {
    id: uid('wep'),
    defId: def.id,
    name: def.name,
    kind: def.kind,
    damage: def.damage,
    ammo: def.maxAmmo,
    maxAmmo: def.maxAmmo,
    ammoCost: def.ammoCost,
    heatPenalty: def.heatPenalty,
    illegal: def.illegal,
    durability: 100,
    resale: def.resale,
    origin,
  };
}

export function getCarryWeapon(state: GameState): WeaponInstance | null {
  if (!state.player.carryWeaponId) return null;
  return state.player.weapons.find((w) => w.id === state.player.carryWeaponId) ?? null;
}

export function getKarmaPrice(base: number, karma: number, kind: 'clean' | 'plug'): number {
  if (kind === 'clean' && karma >= 25) return Math.max(10, Math.round(base * 0.8));
  if (kind === 'plug' && karma <= -25) return Math.max(20, Math.round(base * 0.85));
  return base;
}

export function damageCarryWeapon(
  state: GameState,
  wear: number,
  rng: () => number
): { jammed: boolean; broke: boolean; name?: string } {
  const w = getCarryWeapon(state);
  if (!w) return { jammed: false, broke: false };
  w.durability = clamp((w.durability ?? 100) - wear, 0, 100);
  const jammed = w.durability < 30 && rng() < 0.35;
  if (w.durability <= 0) {
    const brokenName = w.name;
    state.player.weapons = state.player.weapons.filter((x) => x.id !== w.id);
    state.player.carryWeaponId = null;
    return { jammed: true, broke: true, name: brokenName };
  }
  return { jammed, broke: false, name: w.name };
}

export function damageActiveVehicle(state: GameState, wear: number): void {
  const v = state.player.vehicles.find((x) => x.id === state.player.activeVehicleId && !x.impounded);
  if (!v) return;
  v.condition = clamp((v.condition ?? 100) - wear, 0, 100);
}

export function buyWeapon(prev: GameState, defId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No street armory access while locked up.' };
  const def = WEAPON_CATALOG.find((w) => w.id === defId);
  if (!def || def.source === 'prison') return { state: prev, ok: false, msg: 'Unavailable.' };
  const price = getKarmaPrice(def.price, prev.player.karma ?? 0, def.source === 'plug' ? 'plug' : 'clean');
  if (prev.player.cash < price) return { state: prev, ok: false, msg: `Need $${price} street cash.` };
  const next = cloneGameState(prev);
  const inst = createWeaponInstance(defId, def.source === 'plug' ? 'plug' : 'pawn');
  if (!inst) return { state: prev, ok: false, msg: 'Error creating item.' };
  next.player.cash -= price;
  next.player.weapons.push(inst);
  if (!next.player.carryWeaponId) next.player.carryWeaponId = inst.id;
  if (def.illegal) next.player.heat = clamp(next.player.heat + 6, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: def.source === 'plug' ? 'Back-Alley Plug' : 'Goldline Pawn Shop',
    title: `Picked Up ${def.name}`,
    body: def.illegal
      ? `Wrapped in a dark rag behind the freight door${price < def.price ? ' (street rep discount)' : ''}. Careful keeping it in Carry during sweeps.`
      : `Bought over the glass counter at Goldline Pawn.`,
    deltas: [{ label: `-$${price}`, tone: 'neg' }, { label: `dmg ${def.damage}`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Acquired ${def.name}.` };
}

export function repairWeapon(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No armory bench inside county.' };
  const w = prev.player.weapons.find((x) => x.id === weaponId);
  if (!w) return { state: prev, ok: false, msg: 'Weapon not found.' };
  const dur = w.durability ?? 100;
  if (dur >= 100) return { state: prev, ok: false, msg: 'Already at 100% condition.' };
  const baseFee = Math.max(15, Math.round((100 - dur) * 0.45));
  const fee = getKarmaPrice(baseFee, prev.player.karma ?? 0, 'clean');
  if (prev.player.cash < fee) return { state: prev, ok: false, msg: `Need $${fee} cash to clean & repair.` };
  const next = cloneGameState(prev);
  const nw = next.player.weapons.find((x) => x.id === weaponId)!;
  next.player.cash -= fee;
  nw.durability = 100;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Goldline Pawn Bench',
    title: `Serviced ${nw.name}`,
    body: 'Cleaned barrel, oiled springs, and restored reliability to 100%.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '100% cond', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nw.name} restored to 100%.` };
}

export function sellWeapon(prev: GameState, weaponId: string): GameState {
  if (prev.prison) return prev;
  const next = cloneGameState(prev);
  const w = next.player.weapons.find((x) => x.id === weaponId);
  if (!w) return prev;
  const payout = Math.max(10, Math.round(w.resale * clamp((w.durability ?? 100) / 100, 0.35, 1)));
  next.player.weapons = next.player.weapons.filter((x) => x.id !== weaponId);
  if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;
  next.player.cash += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Goldline Pawn Shop',
    title: `Sold ${w.name}`,
    body: 'Counter clerk slid bills under the tray, no ID asked.',
    deltas: [{ label: `+$${payout}`, tone: 'pos' }],
  });
  return next;
}

export function reloadWeapon(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No ammo reloading while locked up.' };
  const next = cloneGameState(prev);
  const w = next.player.weapons.find((x) => x.id === weaponId);
  if (!w || w.maxAmmo <= 0) return { state: prev, ok: false, msg: 'No ammo needed.' };
  if (w.ammo >= w.maxAmmo) return { state: prev, ok: false, msg: 'Already loaded.' };
  if (next.player.cash < w.ammoCost) return { state: prev, ok: false, msg: `Need $${w.ammoCost} for shells.` };
  next.player.cash -= w.ammoCost;
  w.ammo = w.maxAmmo;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Back Room',
    title: `Reloaded ${w.name}`,
    body: `Loaded ${w.maxAmmo} fresh rounds.`,
    deltas: [{ label: `-$${w.ammoCost}`, tone: 'neg' }, { label: `${w.ammo}/${w.maxAmmo} ammo`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: 'Reloaded.' };
}

export function setCarryWeapon(prev: GameState, weaponId: string | null): GameState {
  if (prev.prison) return prev;
  const next = cloneGameState(prev);
  next.player.carryWeaponId = weaponId;
  return next;
}

/* ============================================================================
   VEHICLES GARAGE & BUSINESS FRONTS ENGINE
   ============================================================================ */

export function buyVehicle(prev: GameState, defId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot buy vehicles while locked up.' };
  const def = VEHICLE_CATALOG.find((v) => v.id === defId);
  if (!def) return { state: prev, ok: false, msg: 'Unknown vehicle.' };
  const funds = prev.player.cash + prev.player.bank;
  if (funds < def.price) return { state: prev, ok: false, msg: `Need $${def.price - funds} more.` };
  const next = cloneGameState(prev);
  const fromBank = Math.min(next.player.bank, def.price);
  next.player.bank -= fromBank;
  next.player.cash -= def.price - fromBank;
  const vRec = {
    id: uid('veh'),
    defId: def.id,
    name: def.name,
    value: def.resale,
    speedBonus: def.speedBonus,
    escapeBonus: def.escapeBonus,
    cloutBonus: def.cloutBonus,
    condition: 100,
    tuneLevel: 0,
    impounded: false,
  };
  next.player.vehicles.push(vRec);
  next.player.activeVehicleId = vRec.id;
  next.player.hasCar = true;
  next.player.clout += def.cloutBonus;
  next.banners.unshift({ id: uid('bn'), title: 'New Whip', detail: def.name, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Main St Auto Shop',
    title: `Bought ${def.name}`,
    body: 'Picked up keys and fresh plates. Faster transit and stronger ambush escapes.',
    deltas: [{ label: `-$${def.price}`, tone: 'neg' }, { label: `+${def.cloutBonus} clout`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Bought ${def.name}.` };
}

export function repairVehicle(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first ($240).' };
  const cond = v.condition ?? 100;
  if (cond >= 100) return { state: prev, ok: false, msg: 'Vehicle already mint.' };
  const fee = Math.max(25, Math.round((100 - cond) * 0.95));
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} for auto bay repair.` };
  const next = cloneGameState(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.condition = 100;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Main St Auto Shop',
    title: `Repaired ${nv.name}`,
    body: 'Pulled dents, swapped fresh tires, and restored the frame cleanly.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '100% cond', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nv.name} fixed to 100%.` };
}

export function tuneVehicle(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first.' };
  const lvl = v.tuneLevel ?? 0;
  if (lvl >= 2) return { state: prev, ok: false, msg: 'Engine & exhaust already maxed (Stage 2).' };
  const fee = 220;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} for Stage ${lvl + 1} tune.` };
  const next = cloneGameState(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.tuneLevel = (nv.tuneLevel ?? 0) + 1;
  nv.speedBonus += 1;
  nv.escapeBonus += 7;
  nv.cloutBonus += 8;
  nv.value += 95;
  next.player.clout += 8;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Main St Auto Shop',
    title: `Tuned ${nv.name} (Stage ${nv.tuneLevel})`,
    body: 'Bolted intake, fresh injectors, and staggered rubber. Faster corner exits and race odds.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '+1 speed', tone: 'blue' }, { label: '+7% esc', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nv.name} tuned to Stage ${nv.tuneLevel}!` };
}

export function reclaimImpound(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot clear impound while locked up.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v || !v.impounded) return { state: prev, ok: false, msg: 'Vehicle not impounded.' };
  const fee = 240;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} tow & lot release fee.` };
  const next = cloneGameState(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.impounded = false;
  next.player.activeVehicleId = nv.id;
  next.player.hasCar = true;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'City Impound / Main St Auto',
    title: `Reclaimed ${nv.name} From Impound`,
    body: 'Paid off the tow boot and drove back onto Commercial.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'keys restored', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Reclaimed ${nv.name}!` };
}

export function sellVehicle(prev: GameState, vehicleId: string): GameState {
  if (prev.prison) return prev;
  const next = cloneGameState(prev);
  const v = next.player.vehicles.find((x) => x.id === vehicleId);
  if (!v || v.impounded) return prev;
  const payout = Math.max(50, Math.round(v.value * clamp((v.condition ?? 100) / 100, 0.4, 1)));
  next.player.vehicles = next.player.vehicles.filter((x) => x.id !== vehicleId);
  next.player.cash += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  if (next.player.activeVehicleId === vehicleId) {
    const validNext = next.player.vehicles.find((x) => !x.impounded);
    next.player.activeVehicleId = validNext?.id ?? null;
    next.player.hasCar = Boolean(next.player.activeVehicleId);
  }
  return next;
}


export function togglePropertyFront(prev: GameState, tileId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const pr = prev.properties.find((x) => x.tileId === tileId);
  if (!pr) return { state: prev, ok: false, msg: 'Property not owned.' };
  if (pr.isFront) return { state: prev, ok: false, msg: 'Already operating as a Business Front.' };
  const fee = 180;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} setup filing fee.` };
  const next = cloneGameState(prev, { tiles: true });
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  const nPr = next.properties.find((x) => x.tileId === tileId)!;
  const nTile = next.tiles.find((t) => t.id === tileId);
  nPr.isFront = true;
  if (nTile) nTile.isFront = true;
  next.banners.unshift({ id: uid('bn'), title: 'Business Front Live', detail: `${nPr.label}: clean bank deposits unlocked`, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: nPr.label,
    title: `Opened Front: ${nPr.label}`,
    body: 'Registered an LLC and cash register receipts. Bank deposits waive the 12% clean fee and shave -3 heat/mo.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'clean deposits', tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `${nPr.label} is now an active Business Front!` };
}

