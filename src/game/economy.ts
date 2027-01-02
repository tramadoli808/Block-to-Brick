import {
  VEHICLE_CATALOG,
  VEHICLE_COLORS,
  WEAPON_CATALOG,
} from './data';
import { getActiveSectorKey, getSectorDisplayName, isNpcInActiveSector, isRecordInActiveSector, isRegionActive } from './region';
import { canUseTurnAction, clamp, cloneGameState, createRng, pick, recordTurnAction, uid } from './utils';
import type {
  AutoLotListing,
  GameState,
  Npc,
  RegionSectorKey,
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
    tier: def.tier ?? 1,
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
    ownerId: 'player',
    custody: 'player',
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
    const ownerId = w.ownerId;
    state.player.weapons = state.player.weapons.filter((x) => x.id !== w.id);
    state.player.carryWeaponId = null;
    if (ownerId && ownerId !== 'player') {
      const owner = state.npcs.find((n) => n.id === ownerId && n.alive);
      if (owner) {
        owner.bond = clamp(owner.bond - 22, -100, 100);
        owner.grudgeScore = clamp(owner.grudgeScore + 28, 0, 100);
        owner.grudge = owner.grudgeScore >= 75 ? 'blood' : owner.grudgeScore >= 42 ? 'beef' : owner.grudgeScore >= 16 ? 'tension' : 'none';
      }
    }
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

export function isPlayerAtAutoshop(state: GameState): boolean {
  const tile = state.tiles.find((t) => t.col === state.player.tileCol && t.row === state.player.tileRow);
  return Boolean(tile && (tile.landmark === 'autoshop' || tile.poiType === 'autoshop'));
}

export function getVehicleRepairCost(state: GameState, cond: number): number {
  const base = Math.max(25, Math.round((100 - cond) * 0.95));
  const tech = state.player.skills?.tech ?? 0;
  const discount = Math.min(0.35, tech * 0.0035);
  return Math.max(18, Math.round(base * (1 - discount)));
}

export function getVehicleTuneCost(state: GameState): number {
  const tech = state.player.skills?.tech ?? 0;
  const discount = Math.min(0.35, tech * 0.0035);
  return Math.max(143, Math.round(220 * (1 - discount)));
}

export function repairVehicle(
  prev: GameState,
  vehicleId: string,
  opts?: { requirePresence?: boolean }
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  if (opts?.requirePresence && !isPlayerAtAutoshop(prev)) {
    return { state: prev, ok: false, msg: 'Go to the Auto Shop block first.' };
  }
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first ($240).' };
  const cond = v.condition ?? 100;
  if (cond >= 100) return { state: prev, ok: false, msg: 'Vehicle already mint.' };
  const fee = getVehicleRepairCost(prev, cond);
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} for auto bay repair.` };
  const next = cloneGameState(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.condition = 100;
  nv.vandalized = false;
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

export function tuneVehicle(
  prev: GameState,
  vehicleId: string,
  opts?: { requirePresence?: boolean }
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  if (opts?.requirePresence && !isPlayerAtAutoshop(prev)) {
    return { state: prev, ok: false, msg: 'Go to the Auto Shop block first.' };
  }
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first.' };
  const lvl = v.tuneLevel ?? 0;
  if (lvl >= 2) return { state: prev, ok: false, msg: 'Engine & exhaust already maxed (Stage 2).' };
  const fee = getVehicleTuneCost(prev);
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
  if (next.player.housingStatus === 'car' && !next.player.vehicles.some((x) => !x.impounded)) {
    next.player.housingStatus = 'street';
  }
  return next;
}

export function replateVehicle(
  prev: GameState,
  vehicleId: string,
  opts?: { requirePresence?: boolean }
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot swap plates while locked up.' };
  if (opts?.requirePresence && !isPlayerAtAutoshop(prev)) {
    return { state: prev, ok: false, msg: 'Go to the Auto Shop block first.' };
  }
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
  if (next.monthlyLeads) {
    for (const l of next.monthlyLeads) {
      if (l.kind === 'hot_car' && !l.claimed) l.claimed = true;
    }
  }
  return { state: next, ok: true, msg: `${nv.name} cleared with clean plates (-8 heat).` };
}

export function chopVehicle(
  prev: GameState,
  vehicleId: string,
  opts?: { requirePresence?: boolean }
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot chop rides while locked up.' };
  if (opts?.requirePresence && !isPlayerAtAutoshop(prev)) {
    return { state: prev, ok: false, msg: 'Go to the Auto Shop block first.' };
  }
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Vehicle is sitting in Impound.' };
  if (!canUseTurnAction(prev, 'clean:chop', 1)) {
    return { state: prev, ok: false, msg: 'Chop shop bay already cleared one ride this month.' };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'clean:chop');
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const townChopBonus = next.region && next.region.sectors[next.region.activeSectorKey]?.kind === 'town' ? 1.15 : 1;
  const payout = Math.max(40, Math.round(nv.value * 0.74 * townChopBonus * clamp((nv.condition ?? 100) / 100, 0.45, 1)));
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
  if (next.monthlyLeads) {
    for (const l of next.monthlyLeads) {
      if (l.kind === 'hot_car' && !l.claimed) l.claimed = true;
    }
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


export function togglePropertyFront(
  prev: GameState,
  tileId: string,
  sectorKey?: RegionSectorKey
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const targetKey = sectorKey ?? getActiveSectorKey(prev);
  const pr =
    prev.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === targetKey) ??
    prev.properties.find((x) => x.tileId === tileId && isRecordInActiveSector(prev, x.sectorKey)) ??
    prev.properties.find((x) => x.tileId === tileId);
  if (!pr) return { state: prev, ok: false, msg: 'Property not owned.' };
  if (pr.isFront) return { state: prev, ok: false, msg: 'Already operating as a Business Front.' };
  const fee = 180;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} setup filing fee.` };
  const propKey = pr.sectorKey ?? targetKey;
  const inActive = isRecordInActiveSector(prev, propKey);
  const next = cloneGameState(prev, inActive ? { tiles: true } : undefined);
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  const nPr =
    next.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === propKey) ??
    next.properties.find((x) => x.tileId === tileId)!;
  nPr.isFront = true;
  if (inActive) {
    const nTile = next.tiles.find((t) => t.id === tileId);
    if (nTile) {
      nTile.isFront = true;
      const pType = nTile.poiType ?? nTile.landmark;
      if (pType === 'strip_club' || pType === 'nightclub') {
        nPr.frontType = pType;
        nPr.washRatePct = nPr.washRatePct ?? 40;
        nPr.viceAuditRisk = nPr.viceAuditRisk ?? 0;
      }
    }
  } else if (next.region?.sectors[propKey]?.snapshot) {
    const patch = next.region.sectors[propKey].snapshot!.tilePatches.find((pt) => pt.id === tileId);
    if (patch) patch.isFront = true;
  }
  next.banners.unshift({ id: uid('bn'), title: 'Business Front Live', detail: `${nPr.label}: clean bank deposits unlocked`, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: isRegionActive(next) ? propKey : undefined,
    location: nPr.label,
    title: `Opened Front: ${nPr.label}`,
    body: 'Registered an LLC and cash register receipts. Bank deposits waive the 12% clean fee and shave -3 heat/mo.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'clean deposits', tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `${nPr.label} is now an active Business Front!` };
}

// ============================================================
// Weapon Sharing: Give / Lend / Borrow / Cool Hot / Gang Stash
// ============================================================

export function getWeaponTier(w: Pick<WeaponInstance, 'tier' | 'defId'>): 0 | 1 | 2 | 3 | 4 {
  if (w.tier !== undefined) return w.tier;
  const def = WEAPON_CATALOG.find((d) => d.id === w.defId);
  return def?.tier ?? 1;
}

export function canShareWeaponWithNpc(state: GameState, npcId: string): { ok: boolean; reason?: string } {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc || !npc.alive) return { ok: false, reason: 'Contact unavailable.' };
  if (npc.age < 15) return { ok: false, reason: 'Too young for iron.' };
  const isJailed = Boolean(state.prison);
  const npcJailed = Boolean(npc.inPrison);
  if (isJailed && !npcJailed) return { ok: false, reason: 'Cannot pass steel across the visiting glass.' };
  if (!isJailed && npcJailed) return { ok: false, reason: 'Cannot pass steel into County Pod B.' };
  if (!isJailed && !npcJailed && !isNpcInActiveSector(state, npc)) {
    return { ok: false, reason: `In ${getSectorDisplayName(state, npc.sectorKey)}` };
  }
  if (isJailed && npcJailed) return { ok: true };
  if (npc.grudge === 'blood' || npc.grudge === 'beef') return { ok: false, reason: 'Bad blood — too risky.' };
  if (npc.bond < 25) return { ok: false, reason: 'Need Bond +25 to trust with iron.' };
  return { ok: true };
}

function hashNpcKey(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getNpcWeaponOwnershipChance(npc: GameState['npcs'][number], isJailed: boolean): number {
  if (npc.age < 15) return 0;
  const isTeen = npc.age < 18;
  let chance: number;
  if (isJailed) {
    chance = isTeen ? 0.24 : 0.28;
    if (npc.gangId) chance += 0.22;
    if (npc.traits.includes('hothead') || npc.traits.includes('paranoid')) chance += 0.18;
    if (npc.traits.includes('straight-edge')) chance -= 0.16;
    return clamp(chance, 0.08, 0.72);
  }
  if (npc.gangId) {
    chance = isTeen
      ? 0.52 + Math.max(0, (npc.crewRank ?? 1) - 1) * 0.08
      : 0.62 + Math.max(0, (npc.crewRank ?? 1) - 1) * 0.12;
  } else if (npc.group === 'family') {
    // Family members aren't automatically unarmed or armed—realistic roll with light home-defense tilt.
    chance = isTeen ? 0.18 : 0.24;
    if (/(dad|pops|father|uncle|brother)/i.test(npc.role)) chance += isTeen ? 0.06 : 0.08;
  } else if (npc.group === 'rival' || npc.group === 'crew') {
    chance = isTeen ? 0.56 : 0.65;
  } else if (npc.group === 'homie') {
    chance = isTeen ? 0.30 : 0.42;
  } else if (npc.group === 'partner') {
    chance = isTeen ? 0.20 : 0.26;
  } else {
    chance = isTeen ? 0.10 : 0.14;
  }
  if (npc.traits.includes('hothead')) chance += 0.14;
  if (npc.traits.includes('paranoid')) chance += 0.14;
  if (npc.traits.includes('greedy')) chance += 0.05;
  if (npc.traits.includes('straight-edge')) chance -= 0.14;
  if (npc.age >= 68) chance -= 0.10;
  return clamp(chance, 0.06, isTeen ? 0.80 : 0.92);
}

function pickNpcPersonalWeaponPool(npc: GameState['npcs'][number], isJailed: boolean): string[] {
  if (isJailed) return ['shank', 'padlock_sock', 'box_cutter'];
  // 15–17 year olds carry lighter gear (rare 9mm is rolled separately for gang-affiliated teens only).
  if (npc.age < 18) return ['blade', 'crowbar', 'pistol22', 'snub38', 'pistol380'];
  if (npc.gangId && npc.crewRank >= 3) return ['pistol9', 'pistol45', 'revolver', 'pump12'];
  if (npc.gangId) return ['snub38', 'pistol380', 'pistol9', 'blade'];
  if (npc.group === 'family') return ['snub38', 'pistol22', 'pistol380', 'pump12', 'crowbar', 'blade'];
  if (npc.bond >= 55) return ['snub38', 'pistol380', 'pistol9'];
  return ['blade', 'crowbar', 'pistol22', 'snub38'];
}

export function giveOrLendWeaponToNpc(
  prev: GameState,
  weaponId: string,
  npcId: string,
  mode: 'give' | 'lend' | 'cool'
): { state: GameState; ok: boolean; msg: string } {
  const shareCheck = canShareWeaponWithNpc(prev, npcId);
  if (!shareCheck.ok) return { state: prev, ok: false, msg: shareCheck.reason ?? 'Cannot share weapon.' };

  const wSrc = prev.player.weapons.find((x) => x.id === weaponId);
  if (!wSrc) return { state: prev, ok: false, msg: 'Weapon not found.' };
  if (prev.prison && wSrc.kind !== 'melee') {
    return { state: prev, ok: false, msg: 'Only improvised/melee gear moves inside Pod B.' };
  }
  if (mode === 'cool' && !wSrc.hot) {
    return { state: prev, ok: false, msg: `${wSrc.name} is already clean.` };
  }
  if (mode === 'give' && wSrc.ownerId && wSrc.ownerId !== 'player') {
    return { state: prev, ok: false, msg: 'Cannot gift away someone else’s piece — return it instead.' };
  }

  const next = cloneGameState(prev);
  const npc = next.npcs.find((n) => n.id === npcId)!;
  const idx = next.player.weapons.findIndex((x) => x.id === weaponId);
  const [moved] = next.player.weapons.splice(idx, 1);
  if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;

  if (!npc.heldWeapons) npc.heldWeapons = [];

  const isFamilyTeen = npc.group === 'family' && npc.age < 18;
  if (isFamilyTeen) {
    next.player.stress = clamp(next.player.stress + 10, 0, 100);
    next.player.heat = clamp(next.player.heat + 4, 0, 100);
  }

  if (mode === 'give') {
    moved.ownerId = npc.id;
    moved.custody = 'npc';
    moved.custodyNpcId = npc.id;
    if (moved.hot) moved.coolMonthsLeft = 3;
    npc.heldWeapons.push(moved);
    const bondGain = moved.hot ? 4 : Math.min(20, 8 + getWeaponTier(moved) * 3);
    npc.bond = clamp(npc.bond + bondGain, -100, 100);
    const heatDrop = moved.hot ? 10 : 0;
    if (heatDrop > 0) next.player.heat = clamp(next.player.heat - heatDrop, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: moved.hot ? 'law' : 'social',
      location: next.prison ? 'County Pod B' : 'Back Alley Handoff',
      title: `Gave ${moved.name} to ${npc.name}`,
      body: moved.hot
        ? `Handed off the hot ${moved.name} for keeps. Off your person now — ballistics trail cooled a bit.${isFamilyTeen ? ' Putting heat on your own young family weighs heavy.' : ''}`
        : `Slid your ${moved.name} into ${npc.name}’s hands. Real trust built.${isFamilyTeen ? ' Putting iron in your own young family’s hands carries real risk.' : ''}`,
      speakerId: npc.id,
      speakerName: npc.name,
      deltas: [
        { label: `+${bondGain} bond`, tone: 'pos' },
        ...(heatDrop > 0 ? [{ label: `-${heatDrop} heat`, tone: 'blue' as const }] : []),
        ...(isFamilyTeen ? [{ label: '+10 stress', tone: 'neutral' as const }, { label: '+4 heat', tone: 'heat' as const }] : []),
      ],
    });
    return { state: next, ok: true, msg: `Gave ${moved.name} to ${npc.name}.` };
  }

  // lend or cool (player retains ownership, NPC holds custody)
  moved.ownerId = 'player';
  moved.custody = 'npc';
  moved.custodyNpcId = npc.id;
  if (moved.hot) {
    moved.coolMonthsLeft = 3;
    next.player.heat = clamp(next.player.heat - 8, 0, 100);
  }
  npc.heldWeapons.push(moved);
  const bondDelta = mode === 'cool' ? -3 : 3;
  npc.bond = clamp(npc.bond + bondDelta, -100, 100);

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: moved.hot ? 'law' : 'social',
    location: next.prison ? 'County Pod B' : 'Safe Drop',
    title: mode === 'cool' ? `Stashed Hot ${moved.name} w/ ${npc.name}` : `Lent ${moved.name} to ${npc.name}`,
    body: moved.hot
      ? `${npc.name} wrapped it in oilcloth to sit off-body. Cools clean in ${moved.coolMonthsLeft} month${moved.coolMonthsLeft === 1 ? '' : 's'} — watch out for sweeps.${isFamilyTeen ? ' Dragging young family into it adds stress and heat.' : ''}`
      : `${npc.name} is holding your ${moved.name} until you ask for it back.${isFamilyTeen ? ' Dragging young family into it adds stress and heat.' : ''}`,
    speakerId: npc.id,
    speakerName: npc.name,
    deltas: [
      ...(moved.hot ? [{ label: 'cooling 3m', tone: 'blue' as const }, { label: '-8 heat', tone: 'pos' as const }] : []),
      { label: `${bondDelta >= 0 ? '+' : ''}${bondDelta} bond`, tone: bondDelta >= 0 ? 'pos' : 'neutral' },
      ...(isFamilyTeen ? [{ label: '+10 stress', tone: 'neutral' as const }, { label: '+4 heat', tone: 'heat' as const }] : []),
    ],
  });
  return {
    state: next,
    ok: true,
    msg: mode === 'cool' ? `${moved.name} cooling with ${npc.name} (3m).` : `Lent ${moved.name} to ${npc.name}.`,
  };
}

export function retrieveWeaponFromNpc(
  prev: GameState,
  npcId: string,
  weaponId: string
): { state: GameState; ok: boolean; msg: string } {
  const npcSrc = prev.npcs.find((n) => n.id === npcId && n.alive);
  if (!npcSrc) return { state: prev, ok: false, msg: 'Contact unavailable.' };
  const isJailed = Boolean(prev.prison);
  if (isJailed !== Boolean(npcSrc.inPrison)) {
    return { state: prev, ok: false, msg: 'Not in the same spot to hand off iron.' };
  }
  if (!isJailed && !isNpcInActiveSector(prev, npcSrc)) {
    return { state: prev, ok: false, msg: `${npcSrc.name} is in ${getSectorDisplayName(prev, npcSrc.sectorKey)}.` };
  }
  const held = (npcSrc.heldWeapons ?? []).find((w) => w.id === weaponId);
  if (!held) return { state: prev, ok: false, msg: 'Weapon not held by contact.' };
  if (held.ownerId !== 'player') return { state: prev, ok: false, msg: 'You gifted that piece — use Borrow instead.' };

  const next = cloneGameState(prev);
  const npc = next.npcs.find((n) => n.id === npcId)!;
  npc.heldWeapons = (npc.heldWeapons ?? []).filter((w) => w.id !== weaponId);
  const returned: WeaponInstance = {
    ...held,
    custody: 'player',
    custodyNpcId: undefined,
    coolMonthsLeft: undefined,
  };
  next.player.weapons.push(returned);
  if (!next.player.carryWeaponId) next.player.carryWeaponId = returned.id;

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: next.prison ? 'County Pod B' : 'Curb Handoff',
    title: `Picked Up ${returned.name} From ${npc.name}`,
    body: returned.hot
      ? `Still warm (${returned.coolMonthsLeft ?? 1}m cooling left) — careful keeping it in Carry.`
      : `Got your ${returned.name} back clean and wiped down.`,
    speakerId: npc.id,
    speakerName: npc.name,
    deltas: [{ label: returned.hot ? 'still hot' : 'clean iron', tone: returned.hot ? 'heat' : 'pos' }],
  });
  return { state: next, ok: true, msg: `Retrieved ${returned.name} from ${npc.name}.` };
}

export function borrowWeaponFromNpc(prev: GameState, npcId: string): { state: GameState; ok: boolean; msg: string } {
  const shareCheck = canShareWeaponWithNpc(prev, npcId);
  if (!shareCheck.ok) return { state: prev, ok: false, msg: shareCheck.reason ?? 'Cannot borrow.' };
  const npcSrc = prev.npcs.find((n) => n.id === npcId)!;
  const alreadyBorrowed = prev.player.weapons.find((w) => w.ownerId === npcId);
  if (alreadyBorrowed) {
    return { state: prev, ok: false, msg: `Already holding ${npcSrc.name}’s ${alreadyBorrowed.name}.` };
  }
  const cdKey = `borrow:npc:${npcId}`;
  if (!canUseTurnAction(prev, cdKey, 1)) {
    return { state: prev, ok: false, msg: `Already asked ${npcSrc.name} for iron this month.` };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, cdKey);
  const npc = next.npcs.find((n) => n.id === npcId)!;
  const isJailed = Boolean(next.prison);

  // If NPC already holds a weapon they own, hand that exact item.
  const ownedHeld = (npc.heldWeapons ?? []).find((w) => w.ownerId === npc.id);
  let loaned: WeaponInstance | null = null;
  if (ownedHeld) {
    if (isJailed && ownedHeld.kind !== 'melee') {
      return { state: prev, ok: false, msg: 'No firearms inside Pod B.' };
    }
    npc.heldWeapons = (npc.heldWeapons ?? []).filter((w) => w.id !== ownedHeld.id);
    npc.hasOwnWeapon = true;
    loaned = { ...ownedHeld, ownerId: npc.id, custody: 'player', custodyNpcId: undefined, coolMonthsLeft: undefined };
  } else {
    // Persistent ownership roll — not every adult carries/owns a piece, and declining persists.
    const rng = createRng(next.city.seed + hashNpcKey(npc.id) * 97 + (isJailed ? 503 : 0));
    if (npc.hasOwnWeapon === undefined) {
      npc.hasOwnWeapon = rng() < getNpcWeaponOwnershipChance(npc, isJailed);
    }
    if (!npc.hasOwnWeapon) {
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'social',
        location: isJailed ? 'County Pod B' : 'Quick Ask',
        title: `${npc.name} Has No Piece`,
        body: isJailed
          ? `${npc.name} shook their head — nothing tucked under the bunk.`
          : `${npc.name} told you plainly they don’t keep a piece around.`,
        speakerId: npc.id,
        speakerName: npc.name,
        deltas: [{ label: 'no iron', tone: 'neutral' }],
      });
      return { state: next, ok: false, msg: `${npc.name} doesn’t keep a piece.` };
    }
    const pool = pickNpcPersonalWeaponPool(npc, isJailed);
    const defId = !isJailed && npc.age < 18 && npc.gangId && rng() < 0.14 ? 'pistol9' : pick(pool, rng);
    loaned = createWeaponInstance(defId, 'loot');
    if (loaned) {
      loaned.ownerId = npc.id;
      loaned.custody = 'player';
      loaned.durability = 75 + Math.floor(rng() * 25);
    }
  }

  if (!loaned) return { state: prev, ok: false, msg: 'Nothing spare to borrow.' };
  const isFamilyTeen = npc.group === 'family' && npc.age < 18;
  next.player.weapons.push(loaned);
  if (!next.player.carryWeaponId) next.player.carryWeaponId = loaned.id;
  npc.bond = clamp(npc.bond - 2, -100, 100);
  if (isFamilyTeen) {
    next.player.stress = clamp(next.player.stress + 8, 0, 100);
    next.player.heat = clamp(next.player.heat + 3, 0, 100);
  }
  if (isJailed && next.prison && loaned.kind === 'melee') next.prison.hasShank = true;

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    location: isJailed ? 'County Pod B' : 'Back Porch Loan',
    title: `Borrowed ${loaned.name} From ${npc.name}`,
    body: `${npc.name} spotted you their ${loaned.name}. Keep it clean and bring it back when you’re done.${isFamilyTeen ? ' Borrowing from young family sits heavy on your head.' : ''}`,
    speakerId: npc.id,
    speakerName: npc.name,
    deltas: [
      { label: `borrowed`, tone: 'blue' },
      { label: `dmg ${loaned.damage}`, tone: 'gold' },
      ...(isFamilyTeen ? [{ label: '+8 stress', tone: 'neutral' as const }, { label: '+3 heat', tone: 'heat' as const }] : []),
    ],
  });
  return { state: next, ok: true, msg: `Borrowed ${loaned.name} from ${npc.name}.` };
}

export function returnBorrowedWeapon(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  const wSrc = prev.player.weapons.find((x) => x.id === weaponId);
  if (!wSrc || !wSrc.ownerId || wSrc.ownerId === 'player') {
    return { state: prev, ok: false, msg: 'That weapon isn’t borrowed.' };
  }
  const ownerSrc = prev.npcs.find((n) => n.id === wSrc.ownerId);
  const next = cloneGameState(prev);
  const idx = next.player.weapons.findIndex((x) => x.id === weaponId);
  if (idx < 0) return { state: prev, ok: false, msg: 'Weapon not found.' };

  if (ownerSrc && !ownerSrc.alive) {
    const kept = next.player.weapons[idx];
    kept.ownerId = 'player';
    kept.custody = 'player';
    kept.custodyNpcId = undefined;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: 'Personal Stash',
      title: `Kept ${kept.name} After ${ownerSrc.name} Passed`,
      body: `${ownerSrc.name} is gone, so nobody came calling for ${kept.name}. It stays in your arsenal now.`,
      deltas: [{ label: 'ownership kept', tone: 'gold' }],
    });
    return { state: next, ok: true, msg: `${ownerSrc.name} passed away — you kept ${kept.name}.` };
  }

  if (ownerSrc) {
    if (!Boolean(prev.prison) && !Boolean(ownerSrc.inPrison) && !isNpcInActiveSector(prev, ownerSrc)) {
      return { state: prev, ok: false, msg: `${ownerSrc.name} is in ${getSectorDisplayName(prev, ownerSrc.sectorKey)}.` };
    }
    const owner = next.npcs.find((n) => n.id === ownerSrc.id);
    if (!owner) return { state: prev, ok: false, msg: 'Original owner unavailable.' };
    if (Boolean(next.prison) !== Boolean(owner.inPrison)) {
      return { state: prev, ok: false, msg: `${owner.name} isn’t in the same spot to take it back.` };
    }
    const [returned] = next.player.weapons.splice(idx, 1);
    if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;
    if (!owner.heldWeapons) owner.heldWeapons = [];
    returned.custody = 'npc';
    returned.custodyNpcId = owner.id;
    owner.heldWeapons.push(returned);
    const delta = returned.hot ? -10 : 8;
    owner.bond = clamp(owner.bond + delta, -100, 100);
    if (returned.hot) {
      owner.grudgeScore = clamp(owner.grudgeScore + 18, 0, 100);
      owner.grudge = owner.grudgeScore >= 75 ? 'blood' : owner.grudgeScore >= 42 ? 'beef' : owner.grudgeScore >= 16 ? 'tension' : 'none';
    }
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'social',
      location: next.prison ? 'County Pod B' : 'Curb Handoff',
      title: `Returned ${returned.name} to ${owner.name}`,
      body: returned.hot
        ? `${owner.name} wasn’t happy getting their piece back hot.`
        : `Handed back ${returned.name} clean. ${owner.name} respected the word.`,
      speakerId: owner.id,
      speakerName: owner.name,
      deltas: [{ label: `${delta >= 0 ? '+' : ''}${delta} bond`, tone: delta >= 0 ? 'pos' : 'neg' }],
    });
    return { state: next, ok: true, msg: `Returned ${returned.name} to ${owner.name}.` };
  }

  // Owner was a gang stash
  const g = next.gangs.find((x) => x.id === wSrc.ownerId);
  if (g) {
    const [returned] = next.player.weapons.splice(idx, 1);
    if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;
    if (!g.weaponStash) g.weaponStash = [];
    returned.custody = 'gang_stash';
    returned.custodyNpcId = undefined;
    if (returned.hot) returned.coolMonthsLeft = 2;
    g.weaponStash.push(returned);
    return { state: next, ok: true, msg: `Returned ${returned.name} to crew stash.` };
  }

  // Fallback if neither NPC nor gang record exists anymore: transfer ownership cleanly instead of destroying weapon
  const kept = next.player.weapons[idx];
  kept.ownerId = 'player';
  kept.custody = 'player';
  kept.custodyNpcId = undefined;
  return { state: next, ok: true, msg: `Original holder unavailable — kept ${kept.name} in your arsenal.` };
}

export function depositWeaponToGangStash(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No gang stash access from County.' };
  const gangId = prev.player.gangId;
  if (!gangId) return { state: prev, ok: false, msg: 'Join a crew to unlock the Gang Stash.' };
  const gangSrc = prev.gangs.find((g) => g.id === gangId);
  if (!gangSrc) return { state: prev, ok: false, msg: 'Gang not found.' };
  if ((gangSrc.weaponStash?.length ?? 0) >= 8) {
    return { state: prev, ok: false, msg: `${gangSrc.name} stash locker is full (8/8).` };
  }
  const wSrc = prev.player.weapons.find((x) => x.id === weaponId);
  if (!wSrc) return { state: prev, ok: false, msg: 'Weapon not found.' };

  const next = cloneGameState(prev);
  const gang = next.gangs.find((g) => g.id === gangId)!;
  if (!gang.weaponStash) gang.weaponStash = [];
  const idx = next.player.weapons.findIndex((x) => x.id === weaponId);
  const [moved] = next.player.weapons.splice(idx, 1);
  if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;

  moved.custody = 'gang_stash';
  moved.custodyNpcId = undefined;
  const coolTime = (gang.heat ?? 0) >= 65 ? 3 : 2;
  if (moved.hot) {
    moved.coolMonthsLeft = coolTime;
    gang.stashHeat = clamp((gang.stashHeat ?? 0) + 18, 0, 100);
    next.player.heat = clamp(next.player.heat - 10, 0, 100);
  } else {
    gang.stashHeat = clamp((gang.stashHeat ?? 0) + 4, 0, 100);
  }
  gang.weaponStash.push(moved);

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    location: `${gang.name} Stash`,
    title: moved.hot ? `Dropped Hot ${moved.name} in Stash` : `Stashed ${moved.name}`,
    body: moved.hot
      ? `Locked behind false paneling in ${gang.name}’s locker. Cools off in ${coolTime} months unless a raid hits.`
      : `Stored ${moved.name} in ${gang.name}’s shared armory locker.`,
    deltas: [
      { label: `${gang.tag} stash`, tone: 'purple' },
      ...(moved.hot ? [{ label: `cooling ${coolTime}m`, tone: 'blue' as const }, { label: '-10 heat', tone: 'pos' as const }] : []),
    ],
  });
  return { state: next, ok: true, msg: `Stored ${moved.name} in ${gang.name} stash.` };
}

export function withdrawWeaponFromGangStash(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No gang stash access from County.' };
  const gangId = prev.player.gangId;
  if (!gangId) return { state: prev, ok: false, msg: 'Not in a crew.' };
  const gangSrc = prev.gangs.find((g) => g.id === gangId);
  const wSrc = gangSrc?.weaponStash?.find((w) => w.id === weaponId);
  if (!gangSrc || !wSrc) return { state: prev, ok: false, msg: 'Weapon not in stash.' };

  const next = cloneGameState(prev);
  const gang = next.gangs.find((g) => g.id === gangId)!;
  gang.weaponStash = (gang.weaponStash ?? []).filter((w) => w.id !== weaponId);
  const pulled: WeaponInstance = {
    ...wSrc,
    custody: 'player',
    custodyNpcId: undefined,
    coolMonthsLeft: undefined,
  };
  next.player.weapons.push(pulled);
  if (!next.player.carryWeaponId) next.player.carryWeaponId = pulled.id;

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    location: `${gang.name} Stash`,
    title: `Pulled ${pulled.name} From Stash`,
    body: pulled.hot
      ? `Still hot (${wSrc.coolMonthsLeft ?? 1}m cooling left) — move smart.`
      : `Clean pull from ${gang.name}’s locker.`,
    deltas: [{ label: pulled.hot ? 'still hot' : 'clean iron', tone: pulled.hot ? 'heat' : 'pos' }],
  });
  return { state: next, ok: true, msg: `Pulled ${pulled.name} from ${gang.name} stash.` };
}

/**
 * Reclaims or strips player-owned weapons held by an NPC upon death, incarceration, or cut-off.
 * Prevents borrowed firearms from staying stranded forever on dead or jailed NPCs.
 */
export function reclaimOrDropNpcWeapons(
  state: GameState,
  npc: Npc,
  reason: 'death_friendly' | 'death_hostile' | 'prison' | 'cut_off',
  addFeed?: (entry: Omit<GameState['feed'][number], 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  if (!npc.heldWeapons || npc.heldWeapons.length === 0) return;
  const playerOwned = npc.heldWeapons.filter((w) => w.ownerId === 'player');
  npc.heldWeapons = [];
  if (playerOwned.length === 0) return;

  const canReturn = reason === 'death_friendly' && (npc.group === 'family' || npc.bond >= 30);
  if (canReturn) {
    for (const w of playerOwned) {
      w.custody = 'player';
      w.custodyNpcId = undefined;
      w.coolMonthsLeft = undefined;
      state.player.weapons.push(w);
    }
    if (addFeed) {
      addFeed({
        category: 'life',
        location: 'Family Return',
        title: `Recovered Held Gear (${npc.name})`,
        body: `Kin returned your ${playerOwned.map((w) => w.name).join(', ')} after ${npc.name} passed.`,
        speakerId: npc.id,
        speakerName: npc.name,
        deltas: [{ label: `+${playerOwned.length} gun`, tone: 'blue' }],
      });
    }
    return;
  }

  if (addFeed) {
    addFeed({
      category: 'law',
      location: reason === 'prison' ? 'Precinct Intake' : 'Street Word',
      title: reason === 'prison' ? `Iron Seized in Arrest (${npc.name})` : `Lost Stashed Iron (${npc.name})`,
      body:
        reason === 'prison'
          ? `Police booked ${npc.name} and confiscated your ${playerOwned.map((w) => w.name).join(', ')}.`
          : reason === 'cut_off'
            ? `${npc.name} cut ties and vanished with your ${playerOwned.map((w) => w.name).join(', ')}.`
            : `${npc.name} went down — your ${playerOwned.map((w) => w.name).join(', ')} vanished in the chaos.`,
      speakerId: npc.id,
      speakerName: npc.name,
      deltas: [{ label: `-${playerOwned.length} gun`, tone: 'neg' }],
    });
  }
}

export function tickWeaponCoolingAndStashes(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<GameState['feed'][number], 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  // 1) Cool hot weapons held by NPCs + reclaim/drop lost items if holder died, got jailed, or cut off
  for (const npc of state.npcs) {
    if (!npc.heldWeapons || npc.heldWeapons.length === 0) continue;
    if (!npc.alive || npc.cutOff || npc.inPrison) {
      reclaimOrDropNpcWeapons(
        state,
        npc,
        !npc.alive ? 'death_friendly' : npc.inPrison ? 'prison' : 'cut_off',
        addFeed
      );
      continue;
    }
    const kept: WeaponInstance[] = [];
    for (const w of npc.heldWeapons) {
      if (w.ownerId === 'player' && w.hot && (w.coolMonthsLeft ?? 0) > 0) {
        w.coolMonthsLeft = (w.coolMonthsLeft ?? 1) - 1;
        // Small police-sweep risk if NPC is hot or player heat is extreme
        if (rng() < (state.player.heat >= 80 ? 0.09 : 0.03)) {
          addFeed({
            category: 'law',
            location: 'Precinct Sweep',
            title: `Homie Pinched — Lost ${w.name}`,
            body: `Cops tossed ${npc.name}’s spot and seized your cooling ${w.name}.`,
            speakerId: npc.id,
            speakerName: npc.name,
            deltas: [{ label: 'iron seized', tone: 'neg' }, { label: '+6 heat', tone: 'heat' }],
          });
          state.player.heat = clamp(state.player.heat + 6, 0, 100);
          continue;
        }
        if (w.coolMonthsLeft <= 0) {
          w.hot = false;
          w.hotCount = 0;
          w.coolMonthsLeft = undefined;
          addFeed({
            category: 'life',
            location: 'Safe Drop',
            title: `${w.name} Cooled Off`,
            body: `${npc.name} says the ${w.name} is cold and wiped clean — ready for pickup whenever you want it.`,
            speakerId: npc.id,
            speakerName: npc.name,
            deltas: [{ label: 'iron clean', tone: 'blue' }],
          });
        }
      }
      kept.push(w);
    }
    npc.heldWeapons = kept;
  }

  // 2) Cool hot weapons inside Gang Stash lockers + high-heat raid chance
  for (const g of state.gangs) {
    if (!g.weaponStash || g.weaponStash.length === 0) continue;
    g.stashHeat = clamp((g.stashHeat ?? 0) - 5, 0, 100);
    const isPlayerGang = state.player.gangId === g.id;
    const raidChance =
      (state.city.activeCrisis?.kind === 'crackdown' ? 0.06 : 0) +
      ((g.stashHeat ?? 0) >= 60 ? 0.06 : (g.heat ?? 0) >= 75 ? 0.04 : 0.015);
    if (isPlayerGang && rng() < raidChance) {
      const hotIdx = g.weaponStash.findIndex((w) => w.hot);
      const dropIdx = hotIdx >= 0 ? hotIdx : 0;
      const [seized] = g.weaponStash.splice(dropIdx, 1);
      g.stashHeat = clamp((g.stashHeat ?? 0) - 20, 0, 100);
      addFeed({
        category: 'law',
        location: `${g.name} Stash`,
        title: `Stash Raided — Lost ${seized.name}`,
        body: `Taskforce busted into ${g.name}’s locker and bagged the ${seized.name}.`,
        deltas: [{ label: 'stash raided', tone: 'neg' }, { label: '+8 heat', tone: 'heat' }],
      });
      state.player.heat = clamp(state.player.heat + 8, 0, 100);
      if (g.weaponStash.length === 0) continue;
    }

    for (const w of g.weaponStash) {
      if (w.hot && (w.coolMonthsLeft ?? 0) > 0) {
        w.coolMonthsLeft = (w.coolMonthsLeft ?? 1) - 1;
        if (w.coolMonthsLeft <= 0) {
          w.hot = false;
          w.hotCount = 0;
          w.coolMonthsLeft = undefined;
          if (isPlayerGang) {
            addFeed({
              category: 'gang',
              location: `${g.name} Stash`,
              title: `${w.name} Cooled Off`,
              body: `Ballistics heat cleared inside ${g.name}’s locker — ${w.name} is clean to pull.`,
              deltas: [{ label: 'iron clean', tone: 'blue' }],
            });
          }
        }
      }
    }
  }
}

// ============================================================
// Shared Conflict Lethality Formula (Fights / Ambushes / Pod)
// ============================================================

export function rollConflictLethality(params: {
  weapon: WeaponInstance | null;
  roundsFired: boolean;
  targetHpAfter: number;
  context: 'ambush' | 'street_fight' | 'pod_fight';
  rng: () => number;
}): { fatal: boolean; chance: number } {
  const { weapon, roundsFired, targetHpAfter, context, rng } = params;
  if (targetHpAfter <= 0) return { fatal: true, chance: 1 };

  let chance = 0;
  if (weapon && weapon.kind !== 'melee' && roundsFired) {
    // Loaded firearm fired during conflict — serious real-world fatality risk
    const dmgScale = clamp((weapon.damage - 18) / 56, 0, 1);
    chance = 0.28 + dmgScale * 0.42; // 28% (.22) up to ~70% (ext rifle / shotgun)
    if (weapon.kind === 'shotgun' || weapon.kind === 'rifle') chance += 0.1;
    else if (weapon.kind === 'smg') chance += 0.06;
    if (context === 'ambush') chance += 0.04;
  } else if (weapon && weapon.kind === 'melee') {
    // Heavy blades / crowbars / shanks can kill
    if (weapon.damage >= 22 || weapon.defId === 'shank' || weapon.defId === 'box_cutter' || weapon.defId === 'blade') {
      chance = 0.14 + clamp((weapon.damage - 14) / 30, 0, 0.16);
    } else {
      chance = 0.06;
    }
  } else {
    // Bare hands / light scuffle
    chance = targetHpAfter <= 18 ? 0.08 : 0.02;
  }

  // Badly battered targets drop much faster
  if (targetHpAfter <= 12) chance += 0.25;
  else if (targetHpAfter <= 25) chance += 0.12;

  chance = clamp(chance, 0.02, 0.92);
  return { fatal: rng() < chance, chance };
}

