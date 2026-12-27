import { createInjury } from './bodyAndEncounters';
import { getPairTreaty, normalizeTreatyStatus, setPairTreaty } from './gangPolitics';
import { getActiveSectorKey, isRecordInActiveSector, isRegionActive } from './region';
import { buildTrialFromCrimes } from './prisonAndCourt';
import { canUseTurnAction, clamp, cloneGameState, pick, recordTurnAction, uid } from './utils';
import type {
  CityCrisisKind,
  CityCrisisState,
  FeedEntry,
  GameState,
  MilestoneBanner,
  RegionSectorKey,
} from './types';

type FeedAddFn = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
type BannerAddFn = (banner: Omit<MilestoneBanner, 'id'>) => void;

export const CRISIS_META: Record<
  CityCrisisKind,
  {
    title: string;
    shortLabel: string;
    tone: MilestoneBanner['tone'];
    accent: string;
    summary: string;
  }
> = {
  blackout: {
    title: 'Citywide Power Blackout',
    shortLabel: 'BLACKOUT',
    tone: 'gold',
    accent: '#d6a754',
    summary: 'Substation failures dropped blocks pitch black. Legit pay dips while stealth ops & generator hustles surge.',
  },
  crackdown: {
    title: 'Precinct Martial Crackdown',
    shortLabel: 'CRACKDOWN',
    tone: 'blue',
    accent: '#6fa2d4',
    summary: 'Taskforce checkpoints lock main avenues. Carrying iron is risky, bail climbs, and outdoor heat spikes +50%.',
  },
  riot: {
    title: 'East-Side Street Riots',
    shortLabel: 'RIOTS',
    tone: 'brick',
    accent: '#d96363',
    summary: 'Fires burn along commercial strips. Unfortified storefronts risk looting while street chaos explodes.',
  },
  armageddon: {
    title: 'Hood Armageddon',
    shortLabel: 'ARMAGEDDON',
    tone: 'brick',
    accent: '#ef4444',
    summary: 'All-out city meltdown. Blood wars surge across borders, stores loot unguarded, and tactical vans swarm avenues.',
  },
};

export function getChaosScore(state: GameState): number {
  return clamp(Math.round(state.city.chaosScore ?? 14), 0, 100);
}

export function getActiveCrisis(state: GameState): CityCrisisState | null {
  return state.city.activeCrisis ?? null;
}

export function adjustCityChaos(state: GameState, delta: number): number {
  const nextVal = clamp(Math.round((state.city.chaosScore ?? 14) + delta), 0, 100);
  state.city.chaosScore = nextVal;
  return nextVal;
}

export function makeCrisisState(
  kind: CityCrisisKind,
  state: GameState,
  rng: () => number,
  monthsOverride?: number
): CityCrisisState {
  const hotDistrict =
    state.districts.find((d) => d.zoneType === 'hood' || d.zoneType === 'projects' || d.zoneType === 'commercial') ??
    state.districts[0];
  const baseMonths =
    kind === 'armageddon'
      ? 3 + (rng() < 0.45 ? 1 : 0)
      : kind === 'crackdown'
        ? 2 + Math.floor(rng() * 3)
        : 2 + (rng() < 0.55 ? 1 : 0);
  const intensity: 1 | 2 | 3 = kind === 'armageddon' ? 3 : (state.city.chaosScore ?? 20) >= 75 ? 2 : 1;
  return {
    kind,
    title: CRISIS_META[kind].title,
    summary: CRISIS_META[kind].summary,
    monthsLeft: monthsOverride ?? baseMonths,
    epicenterDistrictId: hotDistrict?.id,
    intensity,
    startedTurn: state.turn,
  };
}

export function triggerManualCrisis(
  prev: GameState,
  kind: CityCrisisKind,
  reason?: string
): GameState {
  const next = cloneGameState(prev);
  const rng = () => Math.random();
  const crisis = makeCrisisState(kind, next, rng);
  next.city.activeCrisis = crisis;
  if (kind === 'armageddon') {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 94);
    next.city.policeSweepActive = true;
  } else if (kind === 'crackdown') {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 62);
    next.city.policeSweepActive = true;
  } else {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 66);
  }
  const meta = CRISIS_META[kind];
  next.banners.unshift({
    id: uid('bn'),
    title: meta.title,
    detail: reason || `${crisis.monthsLeft}m crisis alert across ${next.city.name}.`,
    tone: meta.tone,
  });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'news',
    location: next.city.name,
    title: meta.title,
    body: reason || meta.summary,
    deltas: [{ label: `${meta.shortLabel} (${crisis.monthsLeft}m)`, tone: kind === 'blackout' ? 'gold' : kind === 'crackdown' ? 'blue' : 'heat' }],
  });
  return next;
}

export function clearCityCrisis(prev: GameState): GameState {
  const next = cloneGameState(prev);
  next.city.activeCrisis = null;
  next.city.chaosScore = Math.min(next.city.chaosScore ?? 14, 24);
  return next;
}

export function fortifySinglePropertyState(
  prev: GameState,
  tileId: string,
  sectorKey?: RegionSectorKey
): { state: GameState; ok: boolean; msg: string } {
  const targetKey = sectorKey ?? getActiveSectorKey(prev);
  const pr =
    prev.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === targetKey) ??
    prev.properties.find((x) => x.tileId === tileId && isRecordInActiveSector(prev, x.sectorKey)) ??
    prev.properties.find((x) => x.tileId === tileId);
  if (!pr) return { state: prev, ok: false, msg: 'Property not found.' };
  const propKey = pr.sectorKey ?? targetKey;
  const cost = 65;
  if (prev.player.cash + prev.player.bank < cost) {
    return { state: prev, ok: false, msg: `Need $${cost} to fortify ${pr.label}.` };
  }
  const next = cloneGameState(prev);
  const target =
    next.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === propKey) ??
    next.properties.find((x) => x.tileId === tileId)!;
  const fromCash = Math.min(next.player.cash, cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;
  target.fortifiedTurns = Math.max(target.fortifiedTurns ?? 0, 3);
  target.damagedMonths = 0;
  target.damageReason = undefined;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    sectorKey: isRegionActive(next) ? propKey : undefined,
    location: target.label,
    title: `Fortified ${target.label}`,
    body: 'Installed steel roll-gates and hired night lookouts for the next 3 months.',
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: '3m protected', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${target.label} fortified for 3 months (-$${cost}).` };
}

export function fortifyAllPropertiesState(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  const activeProps = prev.properties.filter((pr) => isRecordInActiveSector(prev, pr.sectorKey));
  if (activeProps.length === 0) {
    return { state: prev, ok: false, msg: 'Own at least one property block in this city first.' };
  }
  if (!canUseTurnAction(prev, 'life:fortify_block', 1)) {
    return { state: prev, ok: false, msg: 'Already fortified blocks this month.' };
  }
  const cost = Math.min(180, activeProps.length * 65);
  if (prev.player.cash + prev.player.bank < cost) {
    return { state: prev, ok: false, msg: `Need $${cost} to board & guard your properties.` };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'life:fortify_block');
  const fromCash = Math.min(next.player.cash, cost);
  next.player.cash -= fromCash;
  next.player.bank -= cost - fromCash;
  for (const pr of next.properties) {
    if (!isRecordInActiveSector(next, pr.sectorKey)) continue;
    pr.fortifiedTurns = Math.max(pr.fortifiedTurns ?? 0, 3);
    pr.damagedMonths = 0;
  }
  next.player.clout += 6;
  adjustCityChaos(next, -4);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
    location: next.city.name,
    title: 'Fortified Owned Blocks & Fronts',
    body: `Put steel shutters and night watch across all ${activeProps.length} local owned properties for 3 months.`,
    deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: '+6 clout', tone: 'gold' }, { label: '-4 chaos', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Fortified ${activeProps.length} local block${activeProps.length === 1 ? '' : 's'} for 3 months (-$${cost}).` };
}

export function tickCityCrisis(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  const freq = state.settings.crisisFrequency ?? 'standard';
  if (state.city.chaosScore === undefined) state.city.chaosScore = 14;

  // Tick down property fortifications & temporary repair lockouts
  for (const pr of state.properties) {
    if ((pr.fortifiedTurns ?? 0) > 0) pr.fortifiedTurns = Math.max(0, (pr.fortifiedTurns ?? 0) - 1);
    if ((pr.damagedMonths ?? 0) > 0) pr.damagedMonths = Math.max(0, (pr.damagedMonths ?? 0) - 1);
  }

  if (freq === 'off') {
    state.city.activeCrisis = null;
    state.city.chaosScore = clamp(Math.round((state.city.chaosScore ?? 14) * 0.7), 0, 35);
    return;
  }

  // Compute monthly chaos delta
  let bloodWars = 0;
  let beefWars = 0;
  const activeGangs = state.gangs.filter((g) => g.isActive);
  for (let i = 0; i < activeGangs.length; i++) {
    for (let j = i + 1; j < activeGangs.length; j++) {
      const st = getPairTreaty(activeGangs[i], activeGangs[j].id).status;
      if (st === 'blood') bloodWars++;
      else if (st === 'beef') beefWars++;
    }
  }

  let delta = 0;
  delta += Math.min(20, bloodWars * 6 + beefWars * 2);
  if (state.city.heatLevel >= 65) delta += 7;
  else if (state.city.heatLevel >= 48) delta += 3;
  if (state.player.heat >= 70) delta += 4;
  if (state.city.activeModifier === 'heatwave') delta += 5;
  if (state.city.activeModifier === 'recession') delta += 4;
  if (state.city.activeModifier === 'taskforce') delta += 3;
  if (state.city.activeModifier === 'festival') delta -= 7;
  if (bloodWars === 0 && state.city.heatLevel < 42) delta -= 5;

  if (freq === 'chaotic' && delta > 0) {
    delta = Math.round(delta * 1.75) + 4;
  } else if (freq === 'chaotic') {
    delta += 4;
  }

  const chaos = adjustCityChaos(state, delta);
  const current = state.city.activeCrisis ?? null;
  const p = state.player;
  const jailed = Boolean(state.prison && state.prison.monthsLeft > 0);

  if (current) {
    // Active crisis monthly effects
    if (current.kind === 'blackout') {
      if (!jailed) p.stress = clamp(p.stress + 4, 0, 100);
      // Prison backup-generator dip boosts escape odds subtly by hurting behavior surveillance slightly
      if (state.prison && state.prison.monthsLeft > 1 && rng() < 0.25) {
        addFeed({
          category: 'news',
          location: 'County Pod B',
          title: 'Cellblock Backup Generators Flickered',
          body: 'City blackout dropped hallway floodlights to humming emergency red bulbs.',
          deltas: [{ label: 'blackout watch', tone: 'gold' }],
        });
      }
    } else if (current.kind === 'crackdown') {
      state.city.policeSweepActive = true;
      const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
      if (!jailed && !state.pendingTrial && carryWep?.illegal && rng() < 0.16 * current.intensity) {
        p.heat = clamp(p.heat + 14, 0, 100);
        if (p.heat >= 50) {
          const built = buildTrialFromCrimes(state, rng, { idPrefix: 'tr_ck', sting: true, carryWep });
          state.pendingTrial = {
            id: built.id,
            charge: built.charge,
            severity: built.severity,
            evidence: built.evidence,
            bailAmount: built.bailAmount,
            baseMonths: built.baseMonths,
            weaponFoundName: built.weaponFoundName,
          };
          addBanner({ title: 'Crackdown Checkpoint', detail: `${carryWep.name} spotted at barricade.`, tone: 'brick' });
        } else {
          addFeed({
            category: 'law',
            location: 'Crackdown Barricade',
            title: 'Tossed at Martial Checkpoint',
            body: `Taskforce officers flagged your block during the crackdown sweep.`,
            deltas: [{ label: '+14 heat', tone: 'heat' }],
          });
        }
      }
    } else if (current.kind === 'riot' || current.kind === 'armageddon') {
      const lootChance = current.kind === 'armageddon' ? 0.45 : 0.26;
      const unguarded = state.properties.filter(
        (pr) => isRecordInActiveSector(state, pr.sectorKey) && (pr.fortifiedTurns ?? 0) <= 0 && (pr.damagedMonths ?? 0) <= 0
      );
      if (unguarded.length > 0 && rng() < lootChance) {
        const hitProp = pick(unguarded, rng);
        hitProp.damagedMonths = 1;
        addFeed({
          category: 'conflict',
          location: hitProp.label,
          title: `Storefront Looted: ${hitProp.label}`,
          body: `Shattered glass during the ${current.kind === 'armageddon' ? 'Armageddon surge' : 'street riots'} froze ${hitProp.label}'s monthly rent. Fortify blocks in Actions or Assets to protect them.`,
          deltas: [{ label: 'rent halted 1m', tone: 'neg' }],
        });
        addBanner({ title: 'Property Looted!', detail: `${hitProp.label} needs boarding up.`, tone: 'brick' });
      }
      if (current.kind === 'armageddon') {
        state.city.policeSweepActive = true;
        if (!jailed) p.stress = clamp(p.stress + 7, 0, 100);
        // Escalate one beef pair to blood war during armageddon
        for (let i = 0; i < activeGangs.length; i++) {
          for (let j = i + 1; j < activeGangs.length; j++) {
            const st = getPairTreaty(activeGangs[i], activeGangs[j].id).status;
            if (st === 'beef' && rng() < 0.35) {
              setPairTreaty(activeGangs[i], activeGangs[j], normalizeTreatyStatus('blood'), state.turn);
              addFeed({
                category: 'gang',
                location: state.city.name,
                title: `${activeGangs[i].tag} × ${activeGangs[j].tag}: Total War`,
                body: `Armageddon street chaos snapped the last restraint between ${activeGangs[i].name} and ${activeGangs[j].name}.`,
                deltas: [{ label: 'blood war', tone: 'heat' }],
              });
              i = activeGangs.length;
              break;
            }
          }
        }
        if (!jailed && rng() < 0.14 && p.hp > 25) {
          const dmg = 8 + Math.floor(rng() * 8);
          p.hp = clamp(p.hp - dmg, 1, p.maxHp);
          if (rng() < 0.3) p.injuries.push(createInjury('street', rng));
          addFeed({
            category: 'conflict',
            location: state.city.name,
            title: 'Caught in Avenue Debris & Teargas',
            body: 'Dodged burning trash cans and rubber rounds crossing the boulevard.',
            deltas: [{ label: `-${dmg} hp`, tone: 'neg' }],
          });
        }
      }
    }

    // Possible escalation from Riot/Blackout straight to Armageddon if chaos crosses 90
    if (current.kind !== 'armageddon' && chaos >= (freq === 'chaotic' ? 78 : 90) && rng() < 0.55) {
      const arma = makeCrisisState('armageddon', state, rng);
      state.city.activeCrisis = arma;
      state.city.policeSweepActive = true;
      addBanner({ title: CRISIS_META.armageddon.title, detail: 'Chaos broke past breaking point!', tone: 'brick' });
      addFeed({
        category: 'news',
        location: state.city.name,
        title: 'THE HOOD WENT ARMAGEDDON',
        body: `City chaos boiled over into ${CRISIS_META.armageddon.title}. Fires line the avenue and every crew is shooting on sight.`,
        deltas: [{ label: 'ARMAGEDDON', tone: 'heat' }],
      });
      return;
    }

    current.monthsLeft -= 1;
    if (current.monthsLeft <= 0) {
      if (current.kind === 'armageddon') {
        if (rng() < 0.65) {
          const sweep = makeCrisisState('crackdown', state, rng, 2);
          state.city.activeCrisis = sweep;
          state.city.chaosScore = 52;
          state.city.policeSweepActive = true;
          addBanner({ title: 'Martial Sweep Restores Order', detail: 'Armageddon gave way to Precinct Crackdown.', tone: 'blue' });
          addFeed({
            category: 'law',
            location: state.city.name,
            title: 'Armageddon Ends in Martial Crackdown',
            body: 'State troopers and armored precinct units locked down every intersection after weeks of madness.',
            deltas: [{ label: 'CRACKDOWN (2m)', tone: 'blue' }],
          });
          return;
        }
        state.city.activeCrisis = null;
        state.city.chaosScore = 34;
        addBanner({ title: 'Exhaustion Street Truce', detail: 'City exhales after Armageddon.', tone: 'emerald' });
        addFeed({
          category: 'news',
          location: state.city.name,
          title: 'Smoke Clears Across the Block',
          body: 'After brutal weeks of Armageddon, community elders and burnt-out crews called an uneasy truce.',
          deltas: [{ label: 'chaos cooled', tone: 'pos' }],
        });
        return;
      }

      const endedTitle = current.title;
      state.city.activeCrisis = null;
      state.city.chaosScore = clamp(chaos - 28, 8, 55);
      addBanner({ title: `${CRISIS_META[current.kind].shortLabel} Ended`, detail: 'Streets slowly reopening.', tone: 'emerald' });
      addFeed({
        category: 'news',
        location: state.city.name,
        title: `${endedTitle} Subsided`,
        body: 'City crews cleared barricades and restored normal storefront operations.',
        deltas: [{ label: 'crisis cleared', tone: 'pos' }],
      });
    }
    return;
  }

  // No active crisis yet -> evaluate natural trigger
  const armThreshold = freq === 'chaotic' ? 74 : 88;
  const midThreshold = freq === 'chaotic' ? 42 : 60;
  const lowThreshold = freq === 'chaotic' ? 28 : 44;

  let nextKind: CityCrisisKind | null = null;
  if (chaos >= armThreshold && rng() < (freq === 'chaotic' ? 0.65 : 0.45)) {
    nextKind = 'armageddon';
  } else if (chaos >= midThreshold && rng() < (freq === 'chaotic' ? 0.48 : 0.28)) {
    if (state.city.heatLevel >= 58 || state.city.policeSweepActive) {
      nextKind = rng() < 0.55 ? 'crackdown' : 'riot';
    } else {
      nextKind = rng() < 0.55 ? 'riot' : 'blackout';
    }
  } else if (chaos >= lowThreshold && rng() < (freq === 'chaotic' ? 0.28 : 0.14)) {
    nextKind = state.city.activeModifier === 'heatwave' || rng() < 0.55 ? 'blackout' : 'crackdown';
  }

  if (nextKind) {
    const started = makeCrisisState(nextKind, state, rng);
    state.city.activeCrisis = started;
    if (nextKind === 'crackdown' || nextKind === 'armageddon') {
      state.city.policeSweepActive = true;
    }
    const meta = CRISIS_META[nextKind];
    addBanner({ title: meta.title, detail: `${started.monthsLeft}m crisis active`, tone: meta.tone });
    addFeed({
      category: 'news',
      location: state.city.name,
      title: meta.title,
      body: meta.summary,
      deltas: [{ label: `${meta.shortLabel} (${started.monthsLeft}m)`, tone: nextKind === 'blackout' ? 'gold' : nextKind === 'crackdown' ? 'blue' : 'heat' }],
    });
  }
}
