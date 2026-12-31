import { createInjury, defaultBodyState, getPerceptionBonus } from './bodyAndEncounters';
import { getFallbackHomeTileId, getPoiTile } from './cityGenerator';
import { HAIR_COLORS, STREET_RANKS, ZONE_META } from './data';
import { damageActiveVehicle, damageCarryWeapon, getCarryWeapon, markActiveVehicleHot, markCarryWeaponHot, rollConflictLethality } from './economy';
import { recordDeath } from './legacy';
import type { CreateNpcFn } from './gangOps';
import { setPairTreaty } from './gangPolitics';
import { recordPlayerCrime } from './prisonAndCourt';
import { getActiveSectorKey, isRecordInActiveSector, isRegionActive } from './region';
import { hasPermanentHome } from './lifeSim';
import { getEffectivePropertyPrice } from './achievements';
import {
  getCustomFacialLabel,
  getCustomHairLabel,
  isCustomFacialHairId,
  isCustomHairStyleId,
} from './customHairs';
import { canUseTurnAction, clamp, cloneGameState, createRng, recordTurnAction, uid } from './utils';
import type { FacialHair, GameState, Gender, HairStyle, RegionSectorKey, StatDelta, Tile } from './types';

export type AmbushChoice = 'fight' | 'dump' | 'flee' | 'backup' | 'talk';

export function resolveAmbushAction(
  prev: GameState,
  choice: AmbushChoice
): { state: GameState; resumePath: Array<{ col: number; row: number }> } {
  const a = prev.pendingAmbush;
  if (!a) return { state: prev, resumePath: [] };
  let resumePath: Array<{ col: number; row: number }> = [];

  const next = cloneGameState(prev);
  const p = next.player;
  const g = next.gangs.find((x) => x.id === a.gangId);
  const w = getCarryWeapon(next);
  const v = next.player.vehicles.find((x) => x.id === p.activeVehicleId && !x.impounded) ?? null;
  const deltas: StatDelta[] = [];
  let title = '';
  let body = '';
  let quote = '';

  if (choice === 'fight') {
    const perc = getPerceptionBonus(p);
    const hasLoaded = w && (w.maxAmmo === 0 || w.ammo > 0);
    const wepBonus = hasLoaded ? Math.min(0.32, w.damage * 0.0055) : 0;
    if (w && w.maxAmmo > 0 && w.ammo > 0) w.ammo -= 1;
    if (w && w.kind !== 'melee') markCarryWeaponHot(next, 1);
    if (v && Math.random() < 0.5) markActiveVehicleHot(next);
    const wear = damageCarryWeapon(next, 7, () => Math.random());

    const win =
      !wear.jammed &&
      Math.random() < clamp(0.42 + p.clout * 0.003 + wepBonus + perc.fightBonus + (v ? 0.06 : 0), 0.25, 0.92);
    const dmg = win
      ? Math.max(3, 10 + Math.floor(Math.random() * 12) - (hasLoaded ? 5 : 0))
      : 22 + Math.floor(Math.random() * 18);
    p.hp = clamp(p.hp - dmg, 0, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 1);
    if (p.hp < 55 && p.scars < 3) p.scars += 1;
    p.heat = clamp(p.heat + 16 + (w?.illegal ? 8 : 0), 0, 100);
    deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: `+${16 + (w?.illegal ? 8 : 0)} heat`, tone: 'heat' });
    if (wear.broke && wear.name) deltas.push({ label: `${wear.name} broke`, tone: 'neg' });
    if (win) {
      const cash = 55 + Math.floor(Math.random() * 65);
      p.cash += cash;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.clout += 18;
      const roundsFired = Boolean(hasLoaded && w && w.kind !== 'melee');
      const attackerNpc = a.attackerNpcId
        ? next.npcs.find((n) => n.id === a.attackerNpcId && n.alive)
        : undefined;
      const targetHpAfter = attackerNpc ? clamp(attackerNpc.hp - (hasLoaded ? (w!.damage + 18) : 34), 0, 100) : 12;
      const lethal = rollConflictLethality({
        weapon: hasLoaded ? w : null,
        roundsFired,
        targetHpAfter,
        context: 'ambush',
        rng: () => Math.random(),
      });

      if (attackerNpc) {
        attackerNpc.hp = lethal.fatal ? 0 : targetHpAfter;
        attackerNpc.bruises = Math.min(3, attackerNpc.bruises + 2);
        attackerNpc.lastSeenTurn = next.turn;
      }

      if (lethal.fatal) {
        p.kills += 1;
        // Returning fire during a gang ambush carries lower heat than cold-blooded murder,
        // but shooting somebody still leaves a body & ballistics trail!
        p.heat = clamp(p.heat + (roundsFired ? 14 : 9), 0, 100);
        if (Math.random() < 0.45) recordPlayerCrime(p, roundsFired ? 'murder' : 'assault');
        if (attackerNpc) {
          attackerNpc.alive = false;
          attackerNpc.inPrison = false;
          attackerNpc.prisonMonths = 0;
          attackerNpc.married = false;
          attackerNpc.engaged = false;
          if (p.partnerNpcId === attackerNpc.id) p.partnerNpcId = null;
          if (next.prison?.podNpcIds) {
            next.prison.podNpcIds = next.prison.podNpcIds.filter((id) => id !== attackerNpc.id);
          }
          next.memorials.unshift({
            id: uid('mem'),
            name: attackerNpc.name,
            tileId: a.tileId,
            col: a.col,
            row: a.row,
            sectorKey: getActiveSectorKey(next),
            yearDied: next.timeline_year,
            cause: `Dropped during ambush (${w?.name ?? 'brawl'})`,
            rank: attackerNpc.role,
            gangColor: g?.color ?? a.gangColor ?? null,
            gangTag: g?.tag ?? null,
            deceasedRole: attackerNpc.crewRank >= 5 ? 'rival_boss' : undefined,
          });
        }
        if (g) {
          g.strength = Math.max(10, g.strength - 6);
          g.relation = clamp(g.relation - 24, -100, 100);
          g.grudge = 'blood';
        }
        title = `FATAL · Dropped ${attackerNpc?.name ?? a.attackerName}`;
        body = roundsFired
          ? `You returned fire with your ${w!.name} at ${a.location} and put ${attackerNpc?.name ?? a.attackerName} down for good.${w?.hot ? ' Your iron is hot — stash or wipe it.' : ''}`
          : `The ambush turned deadly at ${a.location} — ${attackerNpc?.name ?? a.attackerName} never got back up.`;
        deltas.push(
          { label: `+$${cash}`, tone: 'pos' },
          { label: '+18 clout', tone: 'gold' },
          { label: '+1 kill', tone: 'heat' },
          { label: roundsFired ? 'iron hot' : 'body dropped', tone: 'neg' }
        );
      } else {
        title = hasLoaded ? `Cleared ${a.gangName} (${w?.name})` : `Broke Through ${a.gangName}`;
        body = `You cleared the curb at ${a.location} before backup rounded the corner.${attackerNpc && attackerNpc.hp <= 20 ? ` Left ${attackerNpc.name} bleeding badly.` : ''}`;
        deltas.push({ label: `+$${cash}`, tone: 'pos' }, { label: '+18 clout', tone: 'gold' });
      }
      resumePath = a.remainingPath;
    } else {
      p.tileCol = a.prevCol;
      p.tileRow = a.prevRow;
      if (Math.random() < 0.45) {
        if (!p.injuries) p.injuries = [];
        const inj = createInjury('ambush', () => Math.random());
        p.injuries.push(inj);
        deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
      }
      title = wear.jammed ? `${wear.name ?? 'Weapon'} Jammed on ${a.location}` : `Dropped on ${a.location}`;
      body = wear.jammed
        ? `Your ${wear.name ?? 'piece'} locked up mid-draw and ${a.attackerName}'s crew shoved you back a block.`
        : `${a.attackerName}'s crew overwhelmed you fast and sent you stumbling back a block.`;
      deltas.push({ label: 'retreated', tone: 'neg' });
    }
    if (g) {
      g.grudge = 'beef';
      g.relation = clamp(g.relation - 18, -100, 100);
    }
  } else if (choice === 'dump') {
    const esc = v ? v.escapeBonus : 0;
    const tossed = Math.min(p.cash, Math.round(p.cash * clamp(0.22 - esc * 0.004, 0.08, 0.22)));
    p.cash -= tossed;
    p.heat = clamp(p.heat - 10, 0, 100);
    p.clout = Math.max(0, p.clout - 2);
    title = 'Dumped Heat & Skated';
    body = `Tossed loose cash out toward the gutter at ${a.location}${v ? ` and punched the ${v.name}` : ''} while they scooped bills.`;
    deltas.push({ label: `-$${tossed}`, tone: 'neg' }, { label: '-10 heat', tone: 'pos' });
    resumePath = a.remainingPath;
  } else if (choice === 'flee') {
    const perc = getPerceptionBonus(p);
    p.tileCol = a.prevCol;
    p.tileRow = a.prevRow;
    p.food = clamp(p.food - 8, 0, 100);
    if (v) damageActiveVehicle(next, 6);
    const condPenalty = v && (v.condition ?? 100) < 45 ? 0.14 : 0;
    const tuneBonus = v ? (v.tuneLevel ?? 0) * 0.05 : 0;
    const scrapeChance = clamp(
      0.42 + perc.fleePenalty + condPenalty - (v ? v.escapeBonus * 0.012 : 0) - tuneBonus,
      0.06,
      0.88
    );
    const scrape = Math.random() < scrapeChance ? 9 : 0;
    p.hp = clamp(p.hp - scrape, 0, p.maxHp);
    title = v ? `Reversed Out in ${v.name}` : perc.limp ? 'Limped Back Down the Alley' : 'Cut Back Down the Alley';
    body =
      scrape > 0
        ? 'Cleared the chain-link fence with a torn sleeve and scraped ribs.'
        : 'Outran lookouts straight back to the avenue light.';
    deltas.push({ label: '-8 food', tone: 'neutral' });
    if (scrape > 0) deltas.push({ label: `-${scrape} hp`, tone: 'neg' });
  } else if (choice === 'backup') {
    const ally = next.npcs.find((n) => n.alive && !n.inPrison && (n.group === 'crew' || (n.group === 'homie' && n.bond >= 20)));
    if (ally) {
      p.clout += 14;
      p.stress = clamp(p.stress - 8, 0, 100);
      title = `${ally.name} Pulled Up`;
      body = `${ally.name} slammed a sedan sideways into ${a.location}, forcing ${a.attackerName} to back down fast.`;
      quote = 'Touch one hair and the whole avenue lights up.';
      deltas.push({ label: '+14 clout', tone: 'gold' }, { label: 'backed up', tone: 'pos' });
      resumePath = a.remainingPath;
    } else {
      const hit = 14;
      p.hp = clamp(p.hp - hit, 0, p.maxHp);
      title = 'Nobody Picked Up';
      body = 'Your phone rang straight to voicemail. You took a hard shove before breaking free.';
      deltas.push({ label: `-${hit} hp`, tone: 'neg' });
      p.tileCol = a.prevCol;
      p.tileRow = a.prevRow;
    }
  } else {
    const smooth = p.fresh >= 50 || p.clout >= 45;
    if (smooth && Math.random() < 0.68) {
      title = 'Talked Your Way Clear';
      body = `Kept your voice steady at ${a.location}, dropped the right street names, and walked past clean.`;
      quote = 'Alright—keep moving then. Don’t linger.';
      deltas.push({ label: '+4 clout', tone: 'bone' });
      resumePath = a.remainingPath;
    } else {
      const paid = Math.min(p.cash, a.tollCost);
      p.cash -= paid;
      title = 'Paid Off the Corner';
      body = `Talking stalled out, so you handed over $${paid} to pass without throwing hands.`;
      deltas.push({ label: `-$${paid}`, tone: 'neg' });
      resumePath = a.remainingPath;
    }
  }

  if (p.hp <= 0) {
    p.dead = true;
    p.causeOfDeath = `Killed in an ambush by ${a.gangName} at ${a.location}`;
    recordDeath(next);
  }

  next.pendingAmbush = null;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'conflict',
    title,
    location: a.location,
    body,
    quote: quote || undefined,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return { state: next, resumePath };
}

export function buyPropertyAction(
  prev: GameState,
  tile: Tile,
  opts?: { requirePresence?: boolean }
): GameState {
  if (opts?.requirePresence && (prev.player.tileCol !== tile.col || prev.player.tileRow !== tile.row)) {
    return prev;
  }
  const pct = prev.player.nextPropDiscountPct ?? 0;
  const { finalPrice, totalDiscountPct } = getEffectivePropertyPrice(tile.price, pct);
  if (prev.prison || tile.owner === 'player' || prev.player.cash + prev.player.bank < finalPrice) return prev;
  const next = cloneGameState(prev, { tiles: true });
  const fromBank = Math.min(next.player.bank, finalPrice);
  next.player.bank -= fromBank;
  next.player.cash -= finalPrice - fromBank;
  next.player.clout += 10;
  next.player.nextPropDiscountPct = 0;

  const t = next.tiles.find((x) => x.id === tile.id);
  if (t) t.owner = 'player';
  const activeKey = getActiveSectorKey(next);
  next.properties.push({
    tileId: tile.id,
    sectorKey: activeKey,
    label: tile.label,
    zone: tile.zone,
    purchasePrice: finalPrice,
    rent: tile.rent,
    upgradeLevel: 0,
    isFront: false,
    acquiredTurn: next.turn,
  });
  const wasUnhoused = !hasPermanentHome(prev) || prev.player.housingStatus === 'motel';
  if (wasUnhoused) {
    next.tiles.forEach((x) => { x.isHome = x.id === tile.id; });
    next.player.homeTileId = tile.id;
    next.player.rentedTileId = null;
    next.player.rentedSectorKey = null;
    next.player.housingStatus = 'owned';
    next.player.couchHostNpcId = null;
    next.player.evictionStrikes = 0;
    next.player.homelessMonths = 0;
    next.player.sectorHomes = { ...(next.player.sectorHomes ?? {}), [activeKey]: tile.id };
    next.player.primaryHomeInfo = {
      sectorKey: activeKey,
      tileId: tile.id,
      label: tile.label,
      zone: tile.zone,
      rent: tile.rent,
    };
    next.player.stress = clamp(next.player.stress - 18, 0, 100);
  }
  next.banners.unshift({
    id: uid('bn'),
    title: wasUnhoused ? 'Off the Streets!' : 'Property Bought',
    detail: wasUnhoused ? `Moved into ${tile.label}.` : `${tile.label} (+$${tile.rent}/mo)`,
    tone: 'emerald',
  });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    title: `Closed Deed: ${tile.label}`,
    location: tile.label,
    body:
      pct > 0
        ? `Used your street finder's tip (${totalDiscountPct}% total off) to sign keys to ${tile.label} in ${ZONE_META[tile.zone].label}. Passive rent lands every month.`
        : `You signed keys to ${tile.label} in ${ZONE_META[tile.zone].label}. Passive rent lands every month.`,
    deltas: [
      { label: `-$${finalPrice}`, tone: 'neg' },
      { label: `+$${tile.rent}/mo`, tone: 'pos' },
      { label: '+10 clout', tone: 'gold' },
    ],
  });
  return next;
}

export function upgradePropertyAction(
  prev: GameState,
  tileId: string,
  cost: number,
  sectorKey?: RegionSectorKey
): GameState {
  const targetKey = sectorKey ?? getActiveSectorKey(prev);
  const existingProp =
    prev.properties.find((p) => p.tileId === tileId && (p.sectorKey ?? 'C') === targetKey) ??
    prev.properties.find((p) => p.tileId === tileId && isRecordInActiveSector(prev, p.sectorKey)) ??
    prev.properties.find((p) => p.tileId === tileId);
  if (prev.prison || !existingProp || existingProp.upgradeLevel >= 3 || prev.player.cash + prev.player.bank < cost) {
    return prev;
  }
  const propKey = existingProp.sectorKey ?? targetKey;
  const inActive = isRecordInActiveSector(prev, propKey);
  const next = cloneGameState(prev, inActive ? { tiles: true } : undefined);
  const fromBank = Math.min(next.player.bank, cost);
  next.player.bank -= fromBank;
  next.player.cash -= cost - fromBank;
  const pr =
    next.properties.find((p) => p.tileId === tileId && (p.sectorKey ?? 'C') === propKey) ??
    next.properties.find((p) => p.tileId === tileId);
  if (pr) {
    pr.upgradeLevel = (pr.upgradeLevel + 1) as 1 | 2 | 3;
    const t = inActive ? next.tiles.find((x) => x.id === tileId) : undefined;
    if (t) {
      t.upgradeLevel = pr.upgradeLevel;
    } else if (!inActive && next.region?.sectors[propKey]?.snapshot) {
      const snap = next.region.sectors[propKey].snapshot!;
      const patch = snap.tilePatches.find((pt) => pt.id === tileId);
      if (patch) patch.upgradeLevel = pr.upgradeLevel;
    }
    next.player.clout += 6;
    const label = pr.upgradeLevel === 1 ? 'Steel Doors' : pr.upgradeLevel === 2 ? 'Security Cameras' : 'Iron Fence & Facade';
    next.banners.unshift({ id: uid('bn'), title: `Upgraded Lvl ${pr.upgradeLevel}`, detail: `${pr.label}: ${label}`, tone: 'gold' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      sectorKey: isRegionActive(next) ? propKey : undefined,
      title: `Upgraded ${pr.label} (Lvl ${pr.upgradeLevel})`,
      location: pr.label,
      body: `Installed ${label}. Rent yield jumped and the facade now stands out on the isometric map.`,
      deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label, tone: 'gold' }],
    });
  }
  return next;
}

export function moveHomeAction(prev: GameState, tile: Tile): GameState {
  if (prev.prison || tile.owner !== 'player' || prev.player.homeTileId === tile.id) return prev;
  const next = cloneGameState(prev, { tiles: true });
  const activeKey = getActiveSectorKey(next);
  const prevLeaseKey =
    next.player.rentedSectorKey ??
    (next.player.housingStatus === 'starter' || next.player.housingStatus === 'leased'
      ? next.player.primaryHomeInfo?.sectorKey
      : undefined);
  const nextSectorHomes = { ...(next.player.sectorHomes ?? {}) };
  if (prevLeaseKey && prevLeaseKey !== activeKey) {
    const prevTileId = nextSectorHomes[prevLeaseKey];
    const isOwnedPrev = Boolean(
      prevTileId &&
        next.properties.some((pr) => (pr.sectorKey ?? 'C') === prevLeaseKey && pr.tileId === prevTileId)
    );
    if (!isOwnedPrev) {
      delete nextSectorHomes[prevLeaseKey];
      const snap = next.region?.sectors[prevLeaseKey]?.snapshot;
      if (snap) delete snap.homeTileId;
    }
  }
  next.tiles.forEach((t) => (t.isHome = t.id === tile.id));
  next.player.homeTileId = tile.id;
  next.player.rentedTileId = null;
  next.player.rentedSectorKey = null;
  next.player.housingStatus = 'owned';
  next.player.couchHostNpcId = null;
  next.player.evictionStrikes = 0;
  next.player.homelessMonths = 0;
  nextSectorHomes[activeKey] = tile.id;
  next.player.sectorHomes = nextSectorHomes;
  next.player.primaryHomeInfo = {
    sectorKey: activeKey,
    tileId: tile.id,
    label: tile.label,
    zone: tile.zone,
    rent: tile.rent,
  };
  next.player.tileCol = tile.col;
  next.player.tileRow = tile.row;
  const perkAllowed = canUseTurnAction(next, 'tile:move_home', 1);
  if (perkAllowed) {
    recordTurnAction(next, 'tile:move_home');
    next.player.stress = clamp(next.player.stress - 15, 0, 100);
    next.banners.unshift({
      id: uid('bn'),
      title: tile.zone === 'suburbs' ? 'Made It Out' : 'Moved Home',
      detail: `Living at ${tile.label}.`,
      tone: 'emerald',
    });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'milestone',
      title: `Moved Home to ${tile.label}`,
      location: tile.label,
      body:
        tile.zone === 'suburbs'
          ? 'Unpacked quiet boxes beneath green trees and porch lights. Just remember—blood rivals still own cars.'
          : `Shifted your primary address to ${tile.label}.`,
      deltas: [{ label: '-15 stress', tone: 'pos' }],
    });
  }
  return next;
}

export function dnaTestAction(prev: GameState, cost: number, createNpcFn: CreateNpcFn): GameState {
  if (prev.prison || prev.player.dnaTestDone || prev.player.cash + prev.player.bank < cost) return prev;
  const next = cloneGameState(prev);
  const fromBank = Math.min(next.player.bank, cost);
  next.player.bank -= fromBank;
  next.player.cash -= cost - fromBank;
  next.player.dnaTestDone = true;
  next.player.heritageRevealed = true;
  const rng = createRng(next.city.seed + 909);
  const bioGender: Gender = rng() < 0.5 ? 'woman' : 'man';
  const clinicTileId = getPoiTile(next, 'clinic')?.id ?? getFallbackHomeTileId(next);
  const bio = createNpcFn(
    uid('bio'),
    'Secret Bio-Sibling',
    'family',
    null,
    clinicTileId,
    next.player.ageYears + 2,
    48,
    rng,
    {
      gender: bioGender,
      heritage: next.player.heritage,
      skinTone: next.player.skinTone,
      isSecretBio: true,
      motherNpcId: next.player.bioMotherId ?? undefined,
      sectorKey: getActiveSectorKey(next),
      homeSectorKey: getActiveSectorKey(next),
    }
  );
  next.npcs.unshift(bio);
  next.banners.unshift({ id: uid('bn'), title: 'DNA Results Ready', detail: `Found match: ${bio.name}.`, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    title: 'Clinic DNA Report Unlocked',
    location: 'Mercy Clinic & DNA Lab',
    body: `Your full ancestry mix unlocked—and a close biological match popped up: ${bio.name} lives right inside ${next.city.name}.`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: 'relative found', tone: 'blue' }],
  });
  return next;
}

export function barberCutAction(
  prev: GameState,
  cost: number,
  style: HairStyle,
  facial?: FacialHair,
  toggleEarrings?: boolean,
  toggleGoldChain?: boolean
): GameState {
  if (prev.prison || prev.player.cash < cost) return prev;
  const next = cloneGameState(prev);
  next.player.cash -= cost;
  next.player.hairStyle = style;
  if (facial && next.player.gender === 'man') next.player.facialHair = facial;
  if (toggleEarrings) next.player.earrings = !next.player.earrings;
  if (toggleGoldChain) next.player.goldChain = !next.player.goldChain;
  next.player.fresh = 100;
  const barberPerk = canUseTurnAction(next, 'barber:perk', 1);
  if (barberPerk) {
    recordTurnAction(next, 'barber:perk');
    next.player.stress = clamp(next.player.stress - 6, 0, 100);
    next.player.clout += 2;
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    title: 'Fresh Out the Chair',
    location: 'Fade Lab Barbershop',
    body: `Spinning red-white-blue pole outside while you walked out sharp (${isCustomHairStyleId(style) ? getCustomHairLabel(style) : style}${facial && next.player.gender === 'man' ? ` & ${isCustomFacialHairId(facial) ? getCustomFacialLabel(facial) : facial}` : ''}${toggleEarrings ? ', studs updated' : ''}${toggleGoldChain ? ', chain updated' : ''}).`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: 'fresh 100', tone: 'pos' }],
  });
  return next;
}

export function dyeHairAction(prev: GameState, cost: number, hex: string, dyed: boolean): GameState {
  if (prev.prison || prev.player.cash < cost) return prev;
  const label = HAIR_COLORS.find((c) => c.hex === hex)?.label ?? 'Custom';
  const next = cloneGameState(prev);
  next.player.cash -= cost;
  next.player.hairColor = hex;
  next.player.hairDyed = dyed;
  next.player.fresh = 100;
  if (canUseTurnAction(next, 'barber:perk', 1)) {
    recordTurnAction(next, 'barber:perk');
    next.player.clout += dyed ? 4 : 2;
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    title: `Dyed Hair ${label}`,
    location: 'Fade Lab Barbershop',
    body: `Sat under the cape for a ${label.toLowerCase()} color job. Heads turned on the walk out.`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: 'fresh 100', tone: 'pos' }],
  });
  return next;
}

export function toggleTattooAction(prev: GameState, removing: boolean, cost: number): GameState {
  if (prev.prison || prev.player.cash < cost) return prev;
  const next = cloneGameState(prev);
  next.player.cash -= cost;
  next.player.tattoo = !removing;
  let gainedClout = false;
  if (!removing && canUseTurnAction(next, 'tattoo:perk', 1)) {
    recordTurnAction(next, 'tattoo:perk');
    next.player.clout += 6;
    gainedClout = true;
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    title: removing ? 'Lasered Off Street Ink' : 'Fresh Neck & Cheek Ink',
    location: 'East Side Ink Parlor',
    body: removing
      ? 'Stung through three passes under the laser.'
      : 'Sat through the buzz for permanent ink that talks before you do.',
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, ...(gainedClout ? [{ label: '+6 clout', tone: 'gold' as const }] : [])],
  });
  return next;
}

export function bankTransferAction(prev: GameState, mode: 'deposit' | 'withdraw', amount: number): GameState {
  if (!Number.isFinite(amount) || amount <= 0) return prev;
  if (prev.city.activeCrisis?.kind === 'solar_emp') {
    const next = cloneGameState(prev);
    next.banners.unshift({
      id: uid('bn'),
      title: 'Bank Grid Down (EMP)',
      detail: 'ATMs & wires fried by geomagnetic storm — cash only.',
      tone: 'purple',
    });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      title: 'Bank Network Offline (EMP Storm)',
      location: 'First Civic Bank',
      body: 'Dead terminals and fried routing servers froze all deposits and ATM withdrawals until power systems recover.',
      deltas: [{ label: 'EMP LOCKOUT', tone: 'purple' }],
    });
    return next;
  }
  const next = cloneGameState(prev);
  if (mode === 'deposit') {
    const amt = Math.min(next.player.cash, amount);
    if (amt <= 0) return prev;
    const hasFront = next.properties.some((pr) => pr.isFront);
    const fee = !hasFront && next.player.heat > 40 ? Math.round(amt * 0.12) : 0;
    next.player.cash -= amt;
    next.player.bank += amt - fee;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      title: hasFront ? 'Cleaned Deposit via Business Front' : fee > 0 ? 'Cleaned & Deposited Cash' : 'Deposited at First Civic Bank',
      location: 'First Civic Bank',
      body: hasFront
        ? `Deposited $${amt} smoothly under your Business Front receipts — $0 laundering fee.`
        : fee > 0
          ? `Ran $${amt} quietly through side receipts (-$${fee} cut).`
          : `Moved $${amt} safely into checking.`,
      deltas: [{ label: `+$${amt - fee} bank`, tone: 'blue' }],
    });
  } else {
    const amt = Math.min(next.player.bank, amount);
    if (amt <= 0) return prev;
    next.player.bank -= amt;
    next.player.cash += amt;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      title: 'Withdrew Street Cash',
      location: 'First Civic Bank',
      body: `Pulled $${amt} fresh twenties out of the teller slot.`,
      deltas: [{ label: `+$${amt} cash`, tone: 'pos' }],
    });
  }
  return next;
}

export function taxCornerAction(prev: GameState, tile: Tile, isOwn: boolean, gangName: string): GameState {
  if (prev.prison) return prev;
  if (!canUseTurnAction(prev, `tile:tax:${tile.id}`, 1) || !canUseTurnAction(prev, 'tile:tax_total', 2)) {
    return prev;
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, `tile:tax:${tile.id}`);
  recordTurnAction(next, 'tile:tax_total');
  const p = next.player;
  const gang = next.gangs.find((x) => x.id === tile.gangId);
  const pGang = p.gangId ? next.gangs.find((x) => x.id === p.gangId) : null;
  const cash = 220 + Math.floor(Math.random() * 260) + (isOwn ? STREET_RANKS[p.streetRankIndex].taxBonus * 0.4 : 0);
  p.cash += Math.round(cash);
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  p.heat = clamp(p.heat + (isOwn ? 8 : 16), 0, 100);
  p.clout += isOwn ? 8 : 14;
  if (!isOwn && gang) {
    gang.grudge = 'beef';
    gang.relation = clamp(gang.relation - 16, -100, 100);
    if (pGang && pGang.id !== gang.id) {
      setPairTreaty(pGang, gang, 'beef', next.turn, { disrespect: 35, reason: `Spun corner on ${tile.label}` });
    }
    const dmg = Math.random() < 0.45 ? 12 : 0;
    p.hp = clamp(p.hp - dmg, 0, p.maxHp);
    if (dmg > 0) p.bruises = Math.min(3, p.bruises + 1);
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Killed spinning ${gang.name} turf on ${tile.label}`;
      recordDeath(next);
    }
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    title: isOwn ? `Taxed Corner on ${tile.label}` : `Spun ${gangName} on ${tile.label}`,
    location: tile.label,
    body: isOwn
      ? 'Collected envelopes off the stoop and checked lookouts.'
      : 'Hit their corner hard, grabbed street paper, and peeled out.',
    deltas: [{ label: `+$${Math.round(cash)}`, tone: 'pos' }, { label: `+${isOwn ? 8 : 16} heat`, tone: 'heat' }],
  });
  return next;
}

export function pickupBallAction(prev: GameState): GameState {
  if (prev.prison || !canUseTurnAction(prev, 'tile:ball', 1)) return prev;
  const next = cloneGameState(prev);
  recordTurnAction(next, 'tile:ball');
  if (!next.player.body) next.player.body = defaultBodyState();
  next.player.body.pending.arms = Number(((next.player.body.pending.arms ?? 0) + 0.6).toFixed(1));
  next.player.stress = clamp(next.player.stress - 10, 0, 100);
  next.player.food = clamp(next.player.food - 4, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    title: 'Ran Full-Court at East Elm',
    location: 'East Elm Court',
    body: 'Played 3s on hot asphalt until streetlights hummed on.',
    deltas: [{ label: '-10 stress', tone: 'pos' }, { label: '+0.6 arms stim', tone: 'pos' }],
  });
  return next;
}

export function gasStationAction(prev: GameState): GameState {
  if (prev.prison || prev.player.cash < 45 || !canUseTurnAction(prev, 'tile:gas', 1)) return prev;
  const next = cloneGameState(prev);
  recordTurnAction(next, 'tile:gas');
  next.player.cash -= 45;
  next.player.food = clamp(next.player.food + 20, 0, 100);
  const v = next.player.vehicles.find((x) => x.id === next.player.activeVehicleId && !x.impounded);
  if (v) v.condition = clamp(v.condition + 8, 0, 100);
  return next;
}

export function laborShiftAction(prev: GameState, kind: 'dock' | 'factory', locationLabel: string): GameState {
  if (prev.prison || !canUseTurnAction(prev, 'tile:labor', 1)) return prev;
  const basePay = kind === 'dock' ? 580 : 490;
  const activeSec = prev.region?.sectors[prev.region.activeSectorKey];
  const satVal = clamp(activeSec?.saturation ?? 0, 0, 100);
  const satMult = satVal <= 20 ? 1 : 1 - ((satVal - 20) / 80) * 0.32;
  const pay = Math.round(basePay * satMult);
  const heatGain = kind === 'dock' ? 9 : 2;
  const next = cloneGameState(prev);
  recordTurnAction(next, 'tile:labor');
  if (next.region?.sectors[next.region.activeSectorKey]) {
    next.region.sectors[next.region.activeSectorKey].saturation = clamp(satVal + 10, 0, 100);
  }
  next.player.cash += pay;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  next.player.food = clamp(next.player.food - 10, 0, 100);
  next.player.stress = clamp(next.player.stress + 6, 0, 100);
  next.player.heat = clamp(next.player.heat + heatGain, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    title: kind === 'dock' ? 'Harbor Cargo Shift' : 'Foundry Floor Shift',
    location: locationLabel,
    body:
      kind === 'dock'
        ? 'Unloaded unmarked shipping crates down at the pier before dawn patrol rolled past.'
        : 'Worked double pallets along the steel line and walked out with cash.',
    deltas: [{ label: `+$${pay}`, tone: 'pos' }, ...(heatGain > 4 ? [{ label: `+${heatGain} heat`, tone: 'heat' as const }] : [])],
  });
  return next;
}

export function liquorScratchAction(prev: GameState): { state: GameState; ok: boolean; msg: string; won: number } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.', won: 0 };
  if (!canUseTurnAction(prev, 'poi:liquor', 1)) {
    return { state: prev, ok: false, msg: 'Already played a scratcher here this month.', won: 0 };
  }
  if (prev.player.cash < 35) return { state: prev, ok: false, msg: 'Need $35 cash.', won: 0 };
  const next = cloneGameState(prev);
  recordTurnAction(next, 'poi:liquor');
  next.player.cash -= 35;
  next.player.stress = clamp(next.player.stress - 12, 0, 100);
  next.player.food = clamp(next.player.food + 8, 0, 100);
  const roll = Math.random();
  const won = roll < 0.08 ? 250 : roll < 0.34 ? 75 : 0;
  next.player.cash += won;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  return {
    state: next,
    ok: true,
    won,
    msg: won > 0 ? `Scratch-off hit +$${won}! (-12 stress)` : 'Bottle & snack (-12 stress)',
  };
}

export function barPourAction(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  if (!canUseTurnAction(prev, 'poi:bar', 1)) {
    return { state: prev, ok: false, msg: 'Already grabbed a pour at the lounge this month.' };
  }
  if (prev.player.cash < 45) return { state: prev, ok: false, msg: 'Need $45 cash.' };
  const next = cloneGameState(prev);
  recordTurnAction(next, 'poi:bar');
  next.player.cash -= 45;
  next.player.stress = clamp(next.player.stress - 16, 0, 100);
  next.player.clout += 3;
  return { state: next, ok: true, msg: 'Lounge pour (-16 stress, +3 clout)' };
}

export function stashCoolHeatAction(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  if (!canUseTurnAction(prev, 'poi:stash_heat', 1)) {
    return { state: prev, ok: false, msg: 'Already tucked gear at the safe spot this month.' };
  }
  if (prev.player.cash < 450) return { state: prev, ok: false, msg: 'Need $450 cash.' };
  const next = cloneGameState(prev);
  recordTurnAction(next, 'poi:stash_heat');
  next.player.cash -= 450;
  next.player.heat = clamp(next.player.heat - 18, 0, 100);
  next.player.stress = clamp(next.player.stress - 8, 0, 100);
  return { state: next, ok: true, msg: 'Stashed heat cleanly (-18 heat)' };
}

export function stripMallAction(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  if (!canUseTurnAction(prev, 'poi:strip_mall', 1)) {
    return { state: prev, ok: false, msg: 'Already updated your fit at the Strip Mall this month.' };
  }
  if (prev.player.cash < 180) return { state: prev, ok: false, msg: 'Need $180 cash.' };
  const next = cloneGameState(prev);
  recordTurnAction(next, 'poi:strip_mall');
  next.player.cash -= 180;
  next.player.fresh = clamp(next.player.fresh + 16, 0, 100);
  next.player.stress = clamp(next.player.stress - 8, 0, 100);
  return { state: next, ok: true, msg: 'New streetwear (+16 fresh).' };
}
