import { createInjury } from './bodyAndEncounters';
import { getPairTreaty, normalizeTreatyStatus, setPairTreaty } from './gangPolitics';
import { getActiveSectorKey, isNpcInActiveSector, isRecordInActiveSector, isRegionActive } from './region';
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

export const CATACLYSMS_PLUGIN_ID = 'cataclysms';

export const CATACLYSM_KINDS: CityCrisisKind[] = [
  'tsunami',
  'zombie',
  'quake',
  'solar_emp',
  'asteroid',
];

export function isCataclysmKind(kind?: CityCrisisKind | null): boolean {
  return Boolean(kind && CATACLYSM_KINDS.includes(kind));
}

export function isCataclysmsEnabled(state: GameState): boolean {
  return state.settings.enabledPlugins?.[CATACLYSMS_PLUGIN_ID] === true;
}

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
  tsunami: {
    title: 'Mega-Tsunami Flood',
    shortLabel: 'TSUNAMI',
    tone: 'blue',
    accent: '#38bdf8',
    summary: 'A towering surge spilled over the seawall. Waterfront & lower blocks flood unguarded, ferry lanes stall, and salvage washes ashore.',
  },
  zombie: {
    title: 'Zombie Outbreak',
    shortLabel: 'ZOMBIE',
    tone: 'emerald',
    accent: '#84cc16',
    summary: 'Biting runners swarmed alleys and urgent clinics. Loaded carry weapons keep you standing while unarmed runs risk infection.',
  },
  quake: {
    title: 'Major Earthquake',
    shortLabel: 'QUAKE',
    tone: 'gold',
    accent: '#d97706',
    summary: 'Deep fault lines snapped under downtown. Aftershocks fracture unfortified upgraded storefronts and rattle County cellblock locks.',
  },
  solar_emp: {
    title: 'Solar Flare / EMP Storm',
    shortLabel: 'EMP STORM',
    tone: 'purple',
    accent: '#a855f7',
    summary: 'Geomagnetic surge fried ATMs, cell networks, wire transfers, plate-readers, and high-tech car ignitions. Cash-in-hand rules the street.',
  },
  asteroid: {
    title: 'Extinction Asteroid',
    shortLabel: 'ASTEROID',
    tone: 'brick',
    accent: '#f97316',
    summary: 'A city-killer comet blazes across the horizon. A 2-month countdown begins toward unavoidable total city wipeout.',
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
    kind === 'tsunami'
      ? state.districts.find((d) => d.zoneType === 'waterfront' || d.zoneType === 'industrial') ?? state.districts[0]
      : state.districts.find((d) => d.zoneType === 'hood' || d.zoneType === 'projects' || d.zoneType === 'commercial') ??
        state.districts[0];
  const baseMonths =
    kind === 'asteroid'
      ? 2
      : kind === 'zombie'
        ? 3 + (rng() < 0.45 ? 1 : 0)
        : kind === 'tsunami' || kind === 'quake' || kind === 'solar_emp'
          ? 2 + (rng() < 0.55 ? 1 : 0)
          : kind === 'armageddon'
            ? 3 + (rng() < 0.45 ? 1 : 0)
            : kind === 'crackdown'
              ? 2 + Math.floor(rng() * 3)
              : 2 + (rng() < 0.55 ? 1 : 0);
  const intensity: 1 | 2 | 3 =
    kind === 'armageddon' || kind === 'asteroid'
      ? 3
      : isCataclysmKind(kind)
        ? (state.city.chaosScore ?? 20) >= 60
          ? 3
          : 2
        : (state.city.chaosScore ?? 20) >= 75
          ? 2
          : 1;
  return {
    kind,
    title: CRISIS_META[kind].title,
    summary: CRISIS_META[kind].summary,
    monthsLeft: kind === 'asteroid' ? (monthsOverride ?? 2) : (monthsOverride ?? baseMonths),
    epicenterDistrictId: hotDistrict?.id,
    intensity,
    startedTurn: state.turn,
    isCataclysm: isCataclysmKind(kind),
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
  if (isCataclysmKind(kind)) {
    next.city.lastCataclysmTurn = next.turn;
  }
  if (kind === 'asteroid') {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 98);
    next.city.policeSweepActive = false;
  } else if (kind === 'armageddon') {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 94);
    next.city.policeSweepActive = true;
  } else if (kind === 'crackdown') {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 62);
    next.city.policeSweepActive = true;
  } else if (kind === 'solar_emp') {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 72);
    next.city.policeSweepActive = false;
  } else if (isCataclysmKind(kind)) {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 78);
  } else {
    next.city.chaosScore = Math.max(next.city.chaosScore ?? 0, 66);
  }
  const meta = CRISIS_META[kind];
  next.banners.unshift({
    id: uid('bn'),
    title: meta.title,
    detail:
      reason ||
      (kind === 'asteroid'
        ? `2m until impact — ${next.city.name} watches the sky burn.`
        : `${crisis.monthsLeft}m crisis alert across ${next.city.name}.`),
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
    deltas: [
      {
        label: `${meta.shortLabel} (${crisis.monthsLeft}m)`,
        tone:
          kind === 'blackout' || kind === 'quake'
            ? 'gold'
            : kind === 'crackdown' || kind === 'tsunami'
              ? 'blue'
              : kind === 'solar_emp'
                ? 'purple'
                : 'heat',
      },
    ],
  });
  return next;
}

export function clearCityCrisis(prev: GameState): GameState {
  const next = cloneGameState(prev);
  next.city.activeCrisis = null;
  next.city.chaosScore = Math.min(next.city.chaosScore ?? 14, 24);
  return next;
}

export function clearCataclysmIfDisabled(prev: GameState): GameState {
  const hasActiveCataclysm = Boolean(prev.city.activeCrisis && isCataclysmKind(prev.city.activeCrisis.kind));
  const hasSectorCataclysm = Boolean(
    prev.region &&
      Object.values(prev.region.sectors).some(
        (sec) =>
          isCataclysmKind(sec.crisisHint) ||
          isCataclysmKind(sec.snapshot?.city.activeCrisis?.kind)
      )
  );
  if (!hasActiveCataclysm && !hasSectorCataclysm) return prev;
  const next = cloneGameState(prev);
  if (next.city.activeCrisis && isCataclysmKind(next.city.activeCrisis.kind)) {
    next.city.activeCrisis = null;
    next.city.chaosScore = Math.min(next.city.chaosScore ?? 14, 32);
  }
  if (next.region) {
    for (const sec of Object.values(next.region.sectors)) {
      if (isCataclysmKind(sec.crisisHint)) sec.crisisHint = null;
      if (sec.snapshot?.city.activeCrisis && isCataclysmKind(sec.snapshot.city.activeCrisis.kind)) {
        sec.snapshot.city.activeCrisis = null;
      }
    }
  }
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
    pr.damageReason = undefined;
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

function rollCataclysmKind(state: GameState, rng: () => number): CityCrisisKind {
  const biome = state.city.biome ?? 'temperate';
  const chaos = state.city.chaosScore ?? 14;
  const isDry =
    state.city.geographyType === 'inland_corridor' ||
    state.city.geographyType === 'Inland Corridor' ||
    Boolean(state.region?.isLandlocked);
  const rawWeights: Array<{ kind: CityCrisisKind; w: number }> = [
    { kind: 'tsunami', w: isDry ? 0 : biome === 'coastal' ? 0.36 : 0.14 },
    { kind: 'zombie', w: 0.22 + (chaos >= 60 ? 0.06 : 0) },
    { kind: 'quake', w: biome === 'coastal' || biome === 'desert' ? 0.25 : 0.22 },
    { kind: 'solar_emp', w: 0.22 },
    { kind: 'asteroid', w: 0.12 },
  ];
  const weights = rawWeights.filter((item) => item.w > 0);
  const total = weights.reduce((s, item) => s + item.w, 0);
  let r = rng() * total;
  for (const item of weights) {
    r -= item.w;
    if (r <= 0) return item.kind;
  }
  return 'quake';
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
    if ((pr.damagedMonths ?? 0) > 0) {
      pr.damagedMonths = Math.max(0, (pr.damagedMonths ?? 0) - 1);
      if (pr.damagedMonths === 0) pr.damageReason = undefined;
    }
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
    if (current.kind === 'asteroid') {
      current.monthsLeft -= 1;
      if (current.monthsLeft <= 0) {
        // Inevitable extinction impact: wipes out city, NPCs, gangs & ends the timeline permanently
        state.city.activeCrisis = null;
        state.city.chaosScore = 100;
        state.city.policeSweepActive = false;
        state.prison = null;
        state.pendingTrial = null;
        state.pendingAmbush = null;
        state.pendingEncounter = null;
        state.pendingCheckpoint = null;
        state.pendingEvent = null;

        for (const n of state.npcs) {
          if (n.alive) {
            n.alive = false;
            n.hp = 0;
            n.inPrison = false;
            n.prisonMonths = 0;
          }
        }
        for (const g of state.gangs) {
          g.isActive = false;
          g.cavalryActive = false;
        }
        p.hp = 0;
        p.prisonMonths = 0;
        p.dead = true;
        p.worldExtinct = true;
        p.causeOfDeath = `Extinction Asteroid Impact — ${state.city.name} obliterated.`;

        addBanner({
          title: 'EXTINCTION IMPACT',
          detail: `${state.city.name} erased in skyfire.`,
          tone: 'brick',
        });
        addFeed({
          category: 'news',
          location: state.city.name,
          title: `ASTEROID IMPACT OBLITERATES ${state.city.name.toUpperCase()}`,
          body: 'The sky split white over the harbor. Shockwave and fire erased every avenue, gang, and skyline in seconds.',
          deltas: [{ label: 'EXTINCTION', tone: 'heat' }],
        });
        return;
      }

      if (!jailed) p.stress = clamp(p.stress + 12, 0, 100);
      state.city.heatLevel = clamp(state.city.heatLevel - 10, 0, 100);
      const unguarded = state.properties.filter(
        (pr) => isRecordInActiveSector(state, pr.sectorKey) && (pr.fortifiedTurns ?? 0) <= 0 && (pr.damagedMonths ?? 0) <= 0
      );
      if (unguarded.length > 0 && rng() < 0.45) {
        const looted = pick(unguarded, rng);
        looted.damagedMonths = 1;
        looted.damageReason = 'Abandoned during asteroid panic';
      }
      addBanner({
        title: `IMPACT IN ${current.monthsLeft} MONTH!`,
        detail: `Comet dominates ${state.city.name}'s sky.`,
        tone: 'brick',
      });
      addFeed({
        category: 'news',
        location: state.city.name,
        title: `Skyfire Countdown: ${current.monthsLeft} Month Left`,
        body: 'Shattered storefronts, rooftop vigils, and bumper-to-bumper highway gridlock freeze the city as the asteroid fills half the horizon.',
        deltas: [{ label: `${current.monthsLeft}m to impact`, tone: 'heat' }, { label: '+12 stress', tone: 'neg' }],
      });
      return;
    }

    if (current.kind === 'tsunami') {
      if (!jailed) p.stress = clamp(p.stress + 6, 0, 100);
      const floodTargets = state.properties.filter(
        (pr) =>
          isRecordInActiveSector(state, pr.sectorKey) &&
          (pr.fortifiedTurns ?? 0) <= 0 &&
          (pr.damagedMonths ?? 0) <= 0 &&
          (pr.zone === 'waterfront' || pr.zone === 'industrial' || pr.zone === 'hood')
      );
      if (floodTargets.length > 0 && rng() < 0.42) {
        const hitProp = pick(floodTargets, rng);
        hitProp.damagedMonths = 1;
        hitProp.damageReason = 'Flooded by Mega-Tsunami surge';
        addFeed({
          category: 'news',
          location: hitProp.label,
          title: `Storm Surge Flooded ${hitProp.label}`,
          body: 'Brackish water breached sandbags and soaked lower storage rooms, pausing rent for 1 month.',
          deltas: [{ label: 'flooded 1m', tone: 'neg' }],
        });
      }
      for (const boat of p.boats ?? []) {
        if (boat.condition > 25 && rng() < 0.55) {
          boat.condition = clamp(boat.condition - (8 + Math.floor(rng() * 10)), 18, 100);
        }
      }
      if (!jailed) {
        const hasBoat = Boolean((p.boats ?? []).length > 0);
        const curTile = state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
        const floodExposed = curTile?.zone === 'waterfront' || curTile?.zone === 'industrial';
        if (rng() < (floodExposed ? 0.34 : 0.18) && !hasBoat && p.hp > 20) {
          const dmg = 10 + Math.floor(rng() * 9);
          p.hp = clamp(p.hp - dmg, 1, p.maxHp);
          if (rng() < 0.35) p.injuries.push(createInjury('street', rng));
          addFeed({
            category: 'life',
            location: curTile?.label ?? state.city.name,
            title: 'Swept by Harbor Surge Currents',
            body: 'Waist-deep water slammed debris across the avenue before you scrambled onto higher concrete.',
            deltas: [{ label: `-${dmg} hp`, tone: 'neg' }],
          });
        } else if (rng() < 0.22) {
          const haul = 65 + Math.floor(rng() * 85);
          p.cash += haul;
          addFeed({
            category: 'money',
            location: state.city.name,
            title: 'Washed-Up Harbor Salvage',
            body: 'Picked sealed waterproof crates off receding curb water before looters spotted them.',
            deltas: [{ label: `+$${haul}`, tone: 'pos' }],
          });
        }
      }
      const floodNpcs = state.npcs.filter(
        (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && !n.isChild && n.group !== 'family' && n.group !== 'partner'
      );
      if (floodNpcs.length > 0 && rng() < 0.12) {
        const victim = pick(floodNpcs, rng);
        victim.alive = false;
        victim.hp = 0;
        const t = state.tiles.find((x) => x.id === victim.tileId);
        state.memorials.unshift({
          id: uid('mem'),
          name: victim.name,
          tileId: victim.tileId,
          col: t?.col ?? p.tileCol,
          row: t?.row ?? p.tileRow,
          sectorKey: isRegionActive(state) ? getActiveSectorKey(state) : undefined,
          yearDied: state.timeline_year,
          cause: 'Swept away during Mega-Tsunami',
          rank: victim.role,
          deceasedRole: victim.group === 'crew' ? 'crew' : undefined,
        });
        addFeed({
          category: 'news',
          location: t?.label ?? state.city.name,
          title: `${victim.name} Lost in Flood Surge`,
          body: 'Neighborhood volunteers chalked a pier memorial once water levels dropped past the stairs.',
          deltas: [{ label: 'casualty', tone: 'neg' }],
        });
      }
    } else if (current.kind === 'zombie') {
      if (!jailed) p.stress = clamp(p.stress + 8, 0, 100);
      state.city.heatLevel = clamp(state.city.heatLevel + 4, 0, 100);
      const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
      const armed = Boolean(carryWep && (carryWep.maxAmmo === 0 || carryWep.ammo > 0));
      if (!jailed) {
        if (!armed && rng() < 0.34) {
          const dmg = 16 + Math.floor(rng() * 11);
          p.hp = clamp(p.hp - dmg, 1, p.maxHp);
          p.injuries.push(createInjury('ambush', rng));
          addFeed({
            category: 'conflict',
            location: state.city.name,
            title: 'Unarmed Close-Call With Runners!',
            body: 'Caught cornered by infected sprinters with no loaded carry piece—fought clear bleeding and rattled.',
            deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+injury', tone: 'heat' }],
          });
        } else if (armed && rng() < 0.32) {
          if (carryWep && carryWep.maxAmmo > 0 && carryWep.ammo > 0) carryWep.ammo -= 1;
          const loot = 45 + Math.floor(rng() * 70);
          p.cash += loot;
          p.clout += 6;
          addFeed({
            category: 'conflict',
            location: state.city.name,
            title: `Dropped Walkers With ${carryWep!.name}`,
            body: 'Held your stoop clear and pocketed emergency stash dropped by panicked couriers.',
            deltas: [{ label: `+$${loot}`, tone: 'pos' }, { label: '+6 clout', tone: 'gold' }],
          });
        }
      }
      const unguarded = state.properties.filter(
        (pr) => isRecordInActiveSector(state, pr.sectorKey) && (pr.fortifiedTurns ?? 0) <= 0 && (pr.damagedMonths ?? 0) <= 0
      );
      if (unguarded.length > 0 && rng() < 0.24) {
        const hitProp = pick(unguarded, rng);
        hitProp.damagedMonths = 1;
        hitProp.damageReason = 'Overrun during Zombie Outbreak';
        addFeed({
          category: 'conflict',
          location: hitProp.label,
          title: `Infected Swarm Broke Into ${hitProp.label}`,
          body: 'Tenants bolted shutters shut while runners smashed through unguarded front doors.',
          deltas: [{ label: 'closed 1m', tone: 'neg' }],
        });
      }
      const zomPool = state.npcs.filter(
        (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && !n.isChild && n.group !== 'family' && n.group !== 'partner'
      );
      if (zomPool.length > 0 && rng() < 0.18) {
        const victim = pick(zomPool, rng);
        victim.alive = false;
        victim.hp = 0;
        const t = state.tiles.find((x) => x.id === victim.tileId);
        state.memorials.unshift({
          id: uid('mem'),
          name: victim.name,
          tileId: victim.tileId,
          col: t?.col ?? p.tileCol,
          row: t?.row ?? p.tileRow,
          sectorKey: isRegionActive(state) ? getActiveSectorKey(state) : undefined,
          yearDied: state.timeline_year,
          cause: 'Turned during Zombie Outbreak',
          rank: victim.role,
          deceasedRole: victim.group === 'crew' ? 'crew' : undefined,
        });
        addFeed({
          category: 'conflict',
          location: t?.label ?? state.city.name,
          title: `${victim.name} Fell to Outbreak`,
          body: 'Quarantine squads sealed their staircase before dawn after frantic calls went silent.',
          deltas: [{ label: 'casualty', tone: 'neg' }],
        });
      }
    } else if (current.kind === 'quake') {
      if (!jailed) p.stress = clamp(p.stress + 5, 0, 100);
      const upgraded = state.properties.filter(
        (pr) =>
          isRecordInActiveSector(state, pr.sectorKey) &&
          (pr.fortifiedTurns ?? 0) <= 0 &&
          (pr.damagedMonths ?? 0) <= 0 &&
          pr.upgradeLevel >= 1
      );
      if (upgraded.length > 0 && rng() < 0.34) {
        const hitProp = pick(upgraded, rng);
        hitProp.damagedMonths = 1;
        hitProp.damageReason = 'Seismic fracture from Earthquake';
        addFeed({
          category: 'news',
          location: hitProp.label,
          title: `Aftershock Cracked ${hitProp.label}`,
          body: 'Upper masonry and neon awnings gave way along the fault ripple, halting rent for 1 month.',
          deltas: [{ label: 'damaged 1m', tone: 'neg' }],
        });
      }
      if (state.prison && state.prison.monthsLeft > 1 && rng() < 0.3) {
        state.prison.monthsLeft = Math.max(1, state.prison.monthsLeft - 1);
        p.prisonMonths = state.prison.monthsLeft;
        addFeed({
          category: 'law',
          location: 'County Pod B',
          title: 'Aftershock Slipped Cellblock Timers',
          body: 'Quake structural checks and overcrowded transfers shaved 1 month off pod time.',
          deltas: [{ label: '-1m sentence', tone: 'pos' }],
        });
      }
      if (!jailed && rng() < 0.2 && p.hp > 20) {
        const dmg = 10 + Math.floor(rng() * 7);
        p.hp = clamp(p.hp - dmg, 1, p.maxHp);
        if (rng() < 0.35) p.injuries.push(createInjury('street', rng));
        addFeed({
          category: 'life',
          location: state.city.name,
          title: 'Dodged Falling Cornice Bricks',
          body: 'Sidewalk concrete bucked under your boots as an aftershock shook loose brick.',
          deltas: [{ label: `-${dmg} hp`, tone: 'neg' }],
        });
      }
    } else if (current.kind === 'solar_emp') {
      state.city.policeSweepActive = false;
      if (!jailed) p.stress = clamp(p.stress + 5, 0, 100);
      const veh = p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded);
      if (veh && ((veh.tuneLevel ?? 0) > 0 || veh.value >= 2800) && rng() < 0.45) {
        veh.condition = clamp(veh.condition - 8, 25, 100);
        addFeed({
          category: 'life',
          location: state.city.name,
          title: `${veh.name} ECU Glitched in EMP`,
          body: 'Modern electronic ignition sputtered dead at a dark stoplight while rusted old beaters rolled right past.',
          deltas: [{ label: '-8% car cond', tone: 'neg' }],
        });
      }
    } else if (current.kind === 'blackout') {
      if (!jailed) p.stress = clamp(p.stress + 4, 0, 100);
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
      const policeOn = state.settings?.enabledPlugins?.police ?? true;
      if (policeOn) {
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
        if (state.settings?.enabledPlugins?.police ?? true) {
          state.city.policeSweepActive = true;
        }
        if (!jailed) p.stress = clamp(p.stress + 7, 0, 100);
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

    // Possible escalation from standard non-cataclysm crises straight to Armageddon
    if (!isCataclysmKind(current.kind) && current.kind !== 'armageddon' && chaos >= (freq === 'chaotic' ? 78 : 90) && rng() < 0.55) {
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
        body: isCataclysmKind(current.kind)
          ? `Emergency crews cleared debris and ${state.city.name} slowly exhaled after the ${endedTitle.toLowerCase()}.`
          : 'City crews cleared barricades and restored normal storefront operations.',
        deltas: [{ label: 'crisis cleared', tone: 'pos' }],
      });
    }
    return;
  }

  // No active crisis yet -> first check ultra-rare Cataclysm roll (strictly gated by 'cataclysms' plugin + turn>=12 + 36m cooldown)
  const canRollCataclysm =
    isCataclysmsEnabled(state) &&
    state.turn >= 12 &&
    (state.city.lastCataclysmTurn === undefined || state.turn - state.city.lastCataclysmTurn >= 36);
  const cataclysmChance = freq === 'chaotic' ? 0.015 : 0.006;

  if (canRollCataclysm && rng() < cataclysmChance) {
    const nextCat = rollCataclysmKind(state, rng);
    const started = makeCrisisState(nextCat, state, rng);
    state.city.activeCrisis = started;
    state.city.lastCataclysmTurn = state.turn;
    if (nextCat === 'solar_emp') {
      state.city.policeSweepActive = false;
    }
    const meta = CRISIS_META[nextCat];
    addBanner({
      title: meta.title,
      detail: nextCat === 'asteroid' ? '2m until unavoidable impact!' : `${started.monthsLeft}m cataclysm active`,
      tone: meta.tone,
    });
    addFeed({
      category: 'news',
      location: state.city.name,
      title: `RARE CATACLYSM: ${meta.title.toUpperCase()}`,
      body: meta.summary,
      deltas: [
        {
          label: `${meta.shortLabel} (${started.monthsLeft}m)`,
          tone: nextCat === 'tsunami' ? 'blue' : nextCat === 'solar_emp' ? 'purple' : nextCat === 'quake' ? 'gold' : 'heat',
        },
      ],
    });
    return;
  }

  // Evaluate standard crisis natural trigger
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
