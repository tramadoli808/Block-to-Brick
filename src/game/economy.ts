import {
  VEHICLE_CATALOG,
  VEHICLE_COLORS,
  WEAPON_CATALOG,
} from './data';
import { canUseTurnAction, clamp, cloneGameState, createRng, pick, recordTurnAction, uid } from './utils';
import type {
  AutoLotListing,
  GameState,
  VehicleRecord,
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
    hot: false,
    hotCount: 0,
  };
}

export function getCarryWeapon(state: GameState): WeaponInstance | null {
  if (!state.player.carryWeaponId) return null;
  return state.player.weapons.find((w) => w.id === state.player.carryWeaponId) ?? null;
}

export function markCarryWeaponHot(state: GameState, incidents = 1): WeaponInstance | null {
  const w = getCarryWeapon(state);
  if (!w || w.maxAmmo <= 0) return null;
  w.hot = true;
  w.hotCount = (w.hotCount ?? 0) + Math.max(1, incidents);
  return w;
}

export function markActiveVehicleHot(state: GameState): VehicleRecord | null {
  const v = state.player.vehicles.find((x) => x.id === state.player.activeVehicleId && !x.impounded);
  if (!v) return null;
  v.hot = true;
  return v;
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

export function wipeWeaponSerial(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No back-room grinder inside county.' };
  const w = prev.player.weapons.find((x) => x.id === weaponId);
  if (!w) return { state: prev, ok: false, msg: 'Weapon not found.' };
  if (!w.hot) return { state: prev, ok: false, msg: `${w.name} has clean ballistics.` };
  if (!canUseTurnAction(prev, 'clean:wipe_wep', 2)) {
    return { state: prev, ok: false, msg: 'Workbench bench maxed out this month (2/2).' };
  }
  const fee = (prev.player.karma ?? 0) <= -25 ? 75 : 90;
  if (prev.player.cash < fee) return { state: prev, ok: false, msg: `Need $${fee} street cash to file serial & swap barrel.` };
  const next = cloneGameState(prev);
  recordTurnAction(next, 'clean:wipe_wep');
  const nw = next.player.weapons.find((x) => x.id === weaponId)!;
  next.player.cash -= fee;
  nw.hot = false;
  nw.hotCount = 0;
  next.player.heat = clamp(next.player.heat - 6, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'Back-Alley Plug',
    title: `Scrubbed Serial on ${nw.name}`,
    body: 'Ground down stamped digits, swapped firing pin, and acid-washed rifling clean.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'iron clean', tone: 'blue' }, { label: '-6 heat', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Wiped ${nw.name} clean (-6 heat).` };
}

export function dumpWeapon(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot dump iron inside county.' };
  const w = prev.player.weapons.find((x) => x.id === weaponId);
  if (!w) return { state: prev, ok: false, msg: 'Weapon not found.' };
  if (!w.hot && !w.illegal) {
    return { state: prev, ok: false, msg: 'Only hot or illegal pieces need dumping — sell legal gear at Pawn.' };
  }
  if (!canUseTurnAction(prev, 'clean:dump_wep', 2)) {
    return { state: prev, ok: false, msg: 'Dump drop limit reached (2/mo).' };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'clean:dump_wep');
  const wasHot = Boolean(w.hot);
  const hotCases = w.hotCount ?? (wasHot ? 1 : 0);
  next.player.weapons = next.player.weapons.filter((x) => x.id !== weaponId);
  if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;

  const heatDrop = wasHot ? 14 + Math.min(8, hotCases * 3) : 5;
  next.player.heat = clamp(next.player.heat - heatDrop, 0, 100);

  let clearedNote = '';
  if (wasHot && next.player.recentCrimes) {
    const crimes = next.player.recentCrimes;
    if ((crimes.assault ?? 0) > 0) {
      crimes.assault = (crimes.assault ?? 1) - 1;
      if (crimes.assault <= 0) delete crimes.assault;
      clearedNote = ' Ballistics link to open assault dropped.';
    } else if ((crimes.robbery ?? 0) > 0) {
      crimes.robbery = (crimes.robbery ?? 1) - 1;
      if (crimes.robbery <= 0) delete crimes.robbery;
      clearedNote = ' Ballistics link to armed robbery dropped.';
    }
  }
  if (wasHot && next.pendingTrial) {
    next.pendingTrial.evidence = clamp(next.pendingTrial.evidence - 10, 18, 96);
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'Canal Bridge / Storm Drain',
    title: wasHot ? `Dumped Hot Iron (${w.name})` : `Tossed ${w.name}`,
    body: `Wiped prints with lighter fluid and dropped the ${w.name} off the dark canal railing.${clearedNote}`,
    deltas: [
      { label: `-${heatDrop} heat`, tone: 'pos' },
      ...(wasHot ? [{ label: 'iron dumped', tone: 'blue' as const }] : []),
    ],
  });
  return { state: next, ok: true, msg: `Dumped ${w.name} (-${heatDrop} heat).` };
}

export function sellWeapon(prev: GameState, weaponId: string): GameState {
  if (prev.prison) return prev;
  const wCheck = prev.player.weapons.find((x) => x.id === weaponId);
  if (!wCheck || wCheck.hot) return prev;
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

export function generateAutoLot(
  seed: number,
  turn: number,
  currentYear: number,
  rerollOffset = 0,
  count = 6
): AutoLotListing[] {
  const rng = createRng(seed + turn * 313 + rerollOffset * 997);
  const listings: AutoLotListing[] = [];
  const usedKeys = new Set<string>();

  for (let i = 0; i < count; i++) {
    // Weighted slightly toward affordable street rides while always leaving high-end whips possible
    const roll = rng();
    let pool = VEHICLE_CATALOG;
    if (i === 0) {
      pool = VEHICLE_CATALOG.slice(0, 3);
    } else if (i === count - 1 && roll < 0.72) {
      pool = VEHICLE_CATALOG.slice(4);
    }
    const def = pick(pool, rng);
    const colorObj = pick(VEHICLE_COLORS, rng);
    const maxYear = Math.max(1992, currentYear);
    const minYear = Math.max(1982, maxYear - (def.id === 'sedan' || def.id === 'muscle' || def.id === 'lowrider' ? 18 : 11));
    const year = minYear + Math.floor(rng() * (maxYear - minYear + 1));

    // Condition roll: beaters cheaper, showroom mint pricier
    const condRoll = rng();
    const condition =
      condRoll < 0.22
        ? 58 + Math.floor(rng() * 14) // Beater 58..71
        : condRoll < 0.78
          ? 74 + Math.floor(rng() * 16) // Clean 74..89
          : 92 + Math.floor(rng() * 9); // Mint/Showroom 92..100

    // Slight stat variance per physical car on the lot
    const escapeVar = Math.floor(rng() * 7) - 3; // -3..+3
    const cloutVar = Math.floor(rng() * 7) - 2; // -2..+4
    const speedVar = rng() < 0.14 ? 1 : 0;

    const speedBonus = clamp(def.speedBonus + speedVar, 1, 5);
    const escapeBonus = clamp(def.escapeBonus + escapeVar, 5, 40);
    const cloutBonus = clamp(def.cloutBonus + cloutVar, 1, 60);

    const condMult = 0.76 + ((condition - 55) / 45) * 0.34;
    const statMult = 1 + (speedVar * 0.12) + (escapeVar * 0.015) + (cloutVar * 0.012);
    const price = Math.max(320, Math.round((def.price * condMult * statMult) / 10) * 10);
    const resale = Math.max(180, Math.round((price * (def.resale / def.price)) / 10) * 10);

    let tag: AutoLotListing['tag'] = 'Clean';
    if (condition >= 96 && speedVar > 0) tag = 'Showroom';
    else if (speedVar > 0 || escapeVar >= 2) tag = 'Sleeper';
    else if (condition >= 92) tag = 'Mint';
    else if (condition <= 70) tag = 'Beater';

    const dedupe = `${def.id}:${colorObj.name}:${year}`;
    const id = usedKeys.has(dedupe)
      ? `lot_${turn}_${rerollOffset}_${i}_${Math.floor(rng() * 999)}`
      : `lot_${turn}_${rerollOffset}_${i}_${def.id}`;
    usedKeys.add(dedupe);

    const blurb =
      tag === 'Sleeper'
        ? 'Stock exterior, tuned under the hood.'
        : tag === 'Showroom'
          ? 'Garage-kept paint, factory crisp pull.'
          : tag === 'Beater'
            ? 'Rough body & cheap tags — runs fine.'
            : def.blurb;

    listings.push({
      id,
      defId: def.id,
      name: def.name,
      color: colorObj.name,
      year,
      condition,
      price,
      resale,
      speedBonus,
      escapeBonus,
      cloutBonus,
      blurb,
      tag,
    });
  }

  return listings;
}

export function getCurrentAutoLot(state: GameState): AutoLotListing[] {
  if (state.city.autoLot && state.city.autoLotTurn === state.turn) {
    return state.city.autoLot;
  }
  return generateAutoLot(
    state.city.seed,
    state.turn,
    state.timeline_year,
    state.city.autoLotRerolls ?? 0
  );
}

export function refreshAutoLot(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot scout the lot from county.' };
  if (!canUseTurnAction(prev, 'auto:reroll', 2)) {
    return { state: prev, ok: false, msg: 'Lot scout limit reached this month (2/2).' };
  }
  const fee = 25;
  if (prev.player.cash + prev.player.bank < fee) {
    return { state: prev, ok: false, msg: `Need $${fee} to call in a fresh shipment.` };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'auto:reroll');
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  const nextReroll = (next.city.autoLotRerolls ?? 0) + 1;
  next.city.autoLotRerolls = nextReroll;
  next.city.autoLotTurn = next.turn;
  next.city.autoLot = generateAutoLot(next.city.seed, next.turn, next.timeline_year, nextReroll);
  return { state: next, ok: true, msg: 'Fresh shipment rolled onto Main St Auto Lot (-$25).' };
}

export function buyVehicle(prev: GameState, defOrListingId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot buy vehicles while locked up.' };

  const currentLot = getCurrentAutoLot(prev);
  const listing = currentLot.find((l) => l.id === defOrListingId);
  const def = listing
    ? VEHICLE_CATALOG.find((v) => v.id === listing.defId)
    : VEHICLE_CATALOG.find((v) => v.id === defOrListingId);
  if (!def && !listing) return { state: prev, ok: false, msg: 'Unknown vehicle.' };

  const price = listing ? listing.price : def!.price;
  const resale = listing ? listing.resale : def!.resale;
  const speedBonus = listing ? listing.speedBonus : def!.speedBonus;
  const escapeBonus = listing ? listing.escapeBonus : def!.escapeBonus;
  const cloutBonus = listing ? listing.cloutBonus : def!.cloutBonus;
  const condition = listing ? listing.condition : 100;

  const fallbackRng = createRng(prev.city.seed + prev.turn * 73 + prev.player.vehicles.length * 19);
  const color = listing ? listing.color : pick(VEHICLE_COLORS, fallbackRng).name;
  const year = listing
    ? listing.year
    : Math.max(1988, prev.timeline_year - Math.floor(fallbackRng() * 12));
  const baseName = listing ? listing.name : def!.name;

  const funds = prev.player.cash + prev.player.bank;
  if (funds < price) return { state: prev, ok: false, msg: `Need $${price - funds} more.` };
  const next = cloneGameState(prev);
  const fromBank = Math.min(next.player.bank, price);
  next.player.bank -= fromBank;
  next.player.cash -= price - fromBank;

  const vRec: VehicleRecord = {
    id: uid('veh'),
    defId: listing ? listing.defId : def!.id,
    name: baseName,
    color,
    year,
    value: resale,
    speedBonus,
    escapeBonus,
    cloutBonus,
    condition,
    tuneLevel: 0,
    impounded: false,
    hot: false,
  };
  next.player.vehicles.push(vRec);
  next.player.activeVehicleId = vRec.id;
  next.player.hasCar = true;
  next.player.clout += cloutBonus;

  // Remove the unique sold vehicle from the live lot
  if (listing) {
    next.city.autoLotTurn = next.turn;
    next.city.autoLot = currentLot.filter((l) => l.id !== listing.id);
  }

  const label = `${color} ${year} ${baseName}`;
  next.banners.unshift({ id: uid('bn'), title: 'New Whip', detail: label, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Main St Auto Shop',
    title: `Bought ${label}`,
    body: `Picked up keys and fresh plates (${condition}% cond, +${escapeBonus}% escape, +${speedBonus} spd).`,
    deltas: [{ label: `-$${price}`, tone: 'neg' }, { label: `+${cloutBonus} clout`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Bought ${label}.` };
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
  const check = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!check || check.impounded || check.hot) return prev;
  const next = cloneGameState(prev);
  const v = next.player.vehicles.find((x) => x.id === vehicleId);
  if (!v || v.impounded || v.hot) return prev;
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

export function replateVehicle(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot swap plates while locked up.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first.' };
  if (!v.hot) return { state: prev, ok: false, msg: `${v.name} already runs clean plates.` };
  if (!canUseTurnAction(prev, 'clean:replate', 1)) {
    return { state: prev, ok: false, msg: 'Already ran a plate swap this month.' };
  }
  const fee = 110;
  if (prev.player.cash + prev.player.bank < fee) {
    return { state: prev, ok: false, msg: `Need $${fee} for cold plates & paint touch-up.` };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'clean:replate');
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.hot = false;
  next.player.heat = clamp(next.player.heat - 8, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Main St Auto Shop',
    title: `Re-Plated ${nv.name}`,
    body: 'Pulled the hot plates, resprayed the trim, and stamped cold registration.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'clean plates', tone: 'pos' }, { label: '-8 heat', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nv.name} cleared with clean plates (-8 heat).` };
}

export function chopVehicle(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot chop rides while locked up.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Vehicle is sitting in Impound.' };
  if (!canUseTurnAction(prev, 'clean:chop', 1)) {
    return { state: prev, ok: false, msg: 'Chop shop bay already cleared one ride this month.' };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'clean:chop');
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const payout = Math.max(40, Math.round(nv.value * 0.74 * clamp((nv.condition ?? 100) / 100, 0.45, 1)));
  next.player.vehicles = next.player.vehicles.filter((x) => x.id !== vehicleId);
  next.player.cash += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  if (next.player.activeVehicleId === vehicleId) {
    const validNext = next.player.vehicles.find((x) => !x.impounded);
    next.player.activeVehicleId = validNext?.id ?? null;
    next.player.hasCar = Boolean(next.player.activeVehicleId);
  }
  const heatDrop = nv.hot ? 12 : 4;
  next.player.heat = clamp(next.player.heat - heatDrop, 0, 100);
  if (nv.hot && next.player.recentCrimes?.gta) {
    next.player.recentCrimes.gta = Math.max(0, next.player.recentCrimes.gta - 1);
    if (next.player.recentCrimes.gta === 0) delete next.player.recentCrimes.gta;
  }
  if (nv.hot && next.pendingTrial) {
    next.pendingTrial.evidence = clamp(next.pendingTrial.evidence - 10, 12, 98);
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Back-Alley Chop Shop',
    title: `Chopped ${nv.name}`,
    body: nv.hot
      ? 'Stripped the hot chassis to bare bolts and parted out the doors. Trail cooled fast.'
      : 'Broke the whip down for parts cash — no paper trail left behind.',
    deltas: [{ label: `+$${payout}`, tone: 'gold' }, { label: `-${heatDrop} heat`, tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Chopped ${nv.name} for $${payout} (-${heatDrop} heat).` };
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

