import { createInjury } from './bodyAndEncounters';
import { reclaimOrDropNpcWeapons } from './economy';
import { eliminateGangLeader, getPairTreaty, recordPoliticsEvent } from './gangPolitics';
import { applyBereavementShock } from './npcStats';
import { getActiveSectorKey, isNpcInActiveSector, isRegionActive } from './region';
import type { FeedEntry, GameState, Gang, MilestoneBanner, Npc, Tile } from './types';
import { clamp, pick, uid } from './utils';

type FeedAddFn = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
type BannerAddFn = (banner: Omit<MilestoneBanner, 'id'>) => void;

export interface KillNpcOptions {
  cause: string;
  title?: string;
  body?: string;
  location?: string;
  category?: FeedEntry['category'];
  paintMemorial?: boolean;
  tile?: Tile | null;
  deltaLabel?: string;
  deltaTone?: NonNullable<FeedEntry['deltas']>[number]['tone'];
  bannerTitle?: string;
}

/**
 * Shared helper to cleanly kill an NPC, sever partner/marriage links,
 * stress loved ones, optionally paint a street memorial mural, and post feed/banner logs.
 */
export function killNpc(
  state: GameState,
  npc: Npc,
  opts: KillNpcOptions,
  addFeed: FeedAddFn,
  addBanner?: BannerAddFn
): void {
  if (!npc.alive) return;
  const p = state.player;
  npc.alive = false;
  npc.hp = 0;
  npc.inPrison = false;
  npc.prisonMonths = 0;
  npc.married = false;
  npc.engaged = false;
  npc.affairWithPlayer = false;
  npc.cheatedOnPlayer = false;
  npc.suspicion = 0;
  if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
  reclaimOrDropNpcWeapons(state, npc, 'death_friendly', addFeed);
  applyBereavementShock(state, npc);

  const isLovedOne = npc.group === 'family' || npc.group === 'partner';
  const isPlayerCrew = Boolean(p.gangId && npc.gangId === p.gangId);
  const gang = npc.gangId ? state.gangs.find((g) => g.id === npc.gangId) : null;
  const isBoss = Boolean(gang && (npc.name === gang.leaderName || npc.crewRank >= 5));

  if (isLovedOne && !p.dead) {
    p.stress = clamp(p.stress + 24, 0, 100);
  } else if (isPlayerCrew && !p.dead) {
    p.stress = clamp(p.stress + 10, 0, 100);
  }

  const npcInCurrentSector = isNpcInActiveSector(state, npc);
  const refTile = npcInCurrentSector
    ? (opts.tile ??
        state.tiles.find((t) => t.id === npc.tileId) ??
        state.tiles.find((t) => !t.isRoad && !t.isWater && gang && t.gangId === gang.id) ??
        state.tiles.find((t) => t.id === p.homeTileId))
    : undefined;

  if (opts.paintMemorial && refTile) {
    state.memorials.push({
      id: uid('mur'),
      name: npc.name,
      tileId: refTile.id,
      col: refTile.col,
      row: refTile.row,
      sectorKey: isRegionActive(state) ? (npc.sectorKey ?? getActiveSectorKey(state)) : undefined,
      yearDied: state.timeline_year,
      cause: opts.cause,
      rank: npc.role,
      gangColor: gang?.color ?? null,
      gangTag: gang?.tag ?? null,
      deceasedRole: isLovedOne ? 'player_family' : isPlayerCrew ? 'crew' : isBoss ? 'rival_boss' : undefined,
    });
  }

  const location = opts.location ?? refTile?.label ?? (npcInCurrentSector ? state.city.name : 'Another City');
  addFeed({
    category: opts.category ?? (isLovedOne ? 'milestone' : 'conflict'),
    location,
    title: opts.title ?? `${npc.name} Died`,
    body: opts.body ?? `${npc.role} — ${opts.cause}`,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas: [
      {
        label: opts.deltaLabel ?? (isBoss ? 'boss down' : 'deceased'),
        tone: opts.deltaTone ?? (isLovedOne || isPlayerCrew ? 'neg' : 'neutral'),
      },
    ],
  });

  if (addBanner) {
    if (opts.bannerTitle) {
      addBanner({ title: opts.bannerTitle, detail: `${npc.name} — ${opts.cause}`, tone: 'brick' });
    } else if (isLovedOne) {
      addBanner({ title: 'Family Loss', detail: `${npc.name} (${npc.age}) passed.`, tone: 'brick' });
    } else if (isPlayerCrew) {
      addBanner({ title: 'Crew Member Down', detail: `${npc.name} was killed.`, tone: 'brick' });
    } else if (isBoss && gang) {
      addBanner({ title: `${gang.tag} Boss Killed`, detail: `${npc.name} went down — power vacuum!`, tone: 'brick' });
    }
  }

  if (gang && (isBoss || npc.crewRank >= 3)) {
    const elim = eliminateGangLeader(state, gang, npc, opts.cause);
    if (elim.wipedOut && addBanner) {
      addBanner({ title: `${gang.tag} Wiped Out`, detail: `${gang.name} collapsed after losing leadership.`, tone: 'gold' });
    }
  }
}

/**
 * Passive city-wide & gang-driven NPC mortality rolled once per turn.
 * Covers: prison violence, blood-war street hits, personal blood revenge,
 * stray bullets during active blood wars, traffic accidents, overdoses,
 * and mid-life illness (45-67, checked on birthday).
 */
export function tickNpcMortality(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  const isBirthday = state.player.ageMonths === 0;
  const activeGangs = state.gangs.filter((g) => g.isActive);

  // Build active blood-war pairs once
  const bloodPairs: Array<[Gang, Gang]> = [];
  for (let i = 0; i < activeGangs.length; i++) {
    for (let j = i + 1; j < activeGangs.length; j++) {
      const tr = getPairTreaty(activeGangs[i], activeGangs[j].id);
      if (tr.status === 'blood') bloodPairs.push([activeGangs[i], activeGangs[j]]);
    }
  }

  // 1. Mid-life natural illness / heart attack (ages 45–67, annual on birthday)
  //    (68+ elder mortality stays in lifeSim.ts)
  if (isBirthday) {
    for (const npc of state.npcs) {
      if (!npc.alive || npc.age < 45 || npc.age >= 68) continue;
      // 0.6% at age 45 scaling up to ~2.2% at age 67
      const risk = clamp(0.006 + (npc.age - 45) * 0.00072, 0.006, 0.022);
      if (rng() < risk) {
        const illness = pick(
          ['sudden heart attack', 'stroke at home', 'late-stage organ failure', 'severe pneumonia'],
          rng
        );
        killNpc(
          state,
          npc,
          {
            cause: `Died of a ${illness} at age ${npc.age}.`,
            title: `${npc.name} Passed Suddenly`,
            body: `${npc.role} suffered a ${illness} at age ${npc.age}. Neighbors lit candles on the stoop.`,
            category: 'milestone',
            deltaLabel: `age ${npc.age}`,
            deltaTone: 'neutral',
          },
          addFeed,
          addBanner
        );
      }
    }
  }

  // 2. Prison violence (jailed NPCs can be killed on the tier or yard)
  const jailedNpcs = state.npcs.filter((n) => n.alive && n.inPrison);
  for (const npc of jailedNpcs) {
    const baseRisk = npc.grudge === 'blood' ? 0.036 : npc.gangId ? 0.02 : 0.007;
    if (rng() < baseRisk) {
      const method = pick(
        ['ambushed with a shank in the shower blind spot', 'caught in a Pod B yard riot', 'struck down over an old debt on the tier'],
        rng
      );
      killNpc(
        state,
        npc,
        {
          cause: `Killed inside County — ${method}.`,
          title: `County Homicide: ${npc.name}`,
          body: `Lockdown sirens echoed across the pod after ${npc.name} was ${method}.`,
          location: 'County Pod B',
          category: 'conflict',
          paintMemorial: true,
          deltaLabel: 'prison death',
          deltaTone: 'heat',
        },
        addFeed,
        addBanner
      );
      break; // max 1 prison fatality per turn
    }
  }

  // 3. Targeted blood-war street hits (can take out Soldiers, Captains, or even Bosses!)
  if (bloodPairs.length > 0 && rng() < clamp(0.14 + bloodPairs.length * 0.03, 0.14, 0.3)) {
    const [gA, gB] = pick(bloodPairs, rng);
    const [attacker, victimGang] = rng() < 0.5 ? [gA, gB] : [gB, gA];
    const targetPool = state.npcs.filter(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === victimGang.id && n.age >= 15
    );
    if (targetPool.length > 0) {
      // Slight bias toward active street soldiers/captains, still possible to hit a Boss
      const weighted = targetPool.map((n) => ({
        npc: n,
        w: n.crewRank >= 5 ? 0.55 : n.crewRank >= 3 ? 1.15 : 1.4,
      }));
      const totalW = weighted.reduce((s, x) => s + x.w, 0);
      let roll = rng() * totalW;
      let victim = weighted[0].npc;
      for (const item of weighted) {
        roll -= item.w;
        if (roll <= 0) {
          victim = item.npc;
          break;
        }
      }
      const turfTiles = state.tiles.filter((t) => !t.isRoad && !t.isWater && t.gangId === victimGang.id);
      const hitTile = turfTiles.length > 0 ? pick(turfTiles, rng) : null;
      const hitMethod = pick(
        ['gunned down in a late-night drive-by', 'ambushed leaving the corner store', 'caught slipping beside a dark alley'],
        rng
      );
      attacker.heat = clamp(attacker.heat + 12, 0, 100);
      victimGang.strength = clamp(victimGang.strength - 5, 10, 100);

      recordPoliticsEvent(state, {
        kind: 'blood',
        title: `Blood Hit: ${attacker.tag} Kills ${victim.name}`,
        detail: `${victim.name} (${victimGang.tag}) was ${hitMethod} by ${attacker.name}.`,
        primaryGangId: attacker.id,
        secondaryGangId: victimGang.id,
        tileId: hitTile?.id,
      });

      killNpc(
        state,
        victim,
        {
          cause: `${hitMethod} by ${attacker.name}.`,
          title: `Street Hit: ${victim.name} Killed`,
          body: `${victim.name} (${victimGang.tag}) was ${hitMethod}${hitTile ? ` near ${hitTile.label}` : ''}. ${attacker.tag} shooters dipped before units arrived.`,
          tile: hitTile,
          category: 'conflict',
          paintMemorial: true,
          deltaLabel: `${attacker.tag} hit`,
          deltaTone: 'heat',
        },
        addFeed,
        addBanner
      );
    }
  }

  // 4. Personal blood-grudge NPC-on-NPC retaliation (only targets actual hostile rival gangs)
  if (state.city.heatLevel >= 32 && rng() < 0.05) {
    const revengers = state.npcs.filter(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.grudge === 'blood' && n.age >= 16 && n.gangId
    );
    if (revengers.length > 0) {
      const killer = pick(revengers, rng);
      const killerGang = state.gangs.find((g) => g.id === killer.gangId);
      const prey = state.npcs.filter((n) => {
        if (!n.alive || n.inPrison || !isNpcInActiveSector(state, n) || n.id === killer.id || n.age < 16 || !n.gangId || n.gangId === killer.gangId) {
          return false;
        }
        if (!killerGang) return false;
        const status = getPairTreaty(killerGang, n.gangId).status;
        return status === 'blood' || status === 'beef';
      });
      if (prey.length > 0) {
        const victim = pick(prey, rng);
        killer.inPrison = rng() < 0.25;
        if (killer.inPrison) {
          killer.prisonMonths = 8 + Math.floor(rng() * 12);
          reclaimOrDropNpcWeapons(state, killer, 'prison', addFeed);
        }
        killNpc(
          state,
          victim,
          {
            cause: `Shot down in retaliation by ${killer.name}.`,
            title: `Revenge Killing: ${victim.name}`,
            body: `Personal smoke boiled over—${killer.name} caught ${victim.name} outside a laundromat and unloaded.${killer.inPrison ? ` Patrols caught ${killer.name} two blocks over.` : ''}`,
            category: 'conflict',
            paintMemorial: true,
            deltaLabel: 'retaliation',
            deltaTone: 'heat',
          },
          addFeed,
          addBanner
        );
      }
    }
  }

  // 5. Stray bullet / wrong-place-wrong-time during active blood wars
  if (bloodPairs.length > 0 && rng() < 0.018) {
    const bystanders = state.npcs.filter(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.age >= 15 && !n.cutOff
    );
    if (bystanders.length > 0) {
      const victim = pick(bystanders, rng);
      killNpc(
        state,
        victim,
        {
          cause: 'Hit by a stray bullet during a street shootout.',
          title: `Stray Bullet Claims ${victim.name}`,
          body: `${victim.name} (${victim.role}) walked into crossfire outside a bodega and never made it to the ambulance.`,
          category: 'conflict',
          paintMemorial: true,
          deltaLabel: 'crossfire',
          deltaTone: 'heat',
        },
        addFeed,
        addBanner
      );
    }
  }

  // 6. Fatal car wreck / hit-and-run accident (16+ free NPCs)
  if (rng() < 0.009) {
    const drivers = state.npcs.filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.age >= 16);
    if (drivers.length > 0) {
      const victim = pick(drivers, rng);
      const accident = pick(
        ['a high-speed highway wreck', 'a late-night hit-and-run crossing the avenue', 'a rainy-road spinout into a guardrail'],
        rng
      );
      killNpc(
        state,
        victim,
        {
          cause: `Killed in ${accident}.`,
          title: `Fatal Accident: ${victim.name}`,
          body: `Traffic backed up for miles after ${victim.name} was lost in ${accident}.`,
          category: 'milestone',
          deltaLabel: 'accident',
          deltaTone: 'neg',
        },
        addFeed,
        addBanner
      );
    }
  }

  // 7. Accidental overdose / bad batch (18+ free street/crew/stressed NPCs)
  const odCityChance = state.city.activeModifier === 'recession' || state.city.heatLevel >= 55 ? 0.015 : 0.007;
  if (rng() < odCityChance) {
    const atRisk = state.npcs.filter(
      (n) =>
        n.alive &&
        !n.inPrison &&
        isNpcInActiveSector(state, n) &&
        n.age >= 18 &&
        !n.isChild &&
        (n.group === 'rival' || n.group === 'crew' || n.group === 'homie' || Boolean(n.gangId))
    );
    if (atRisk.length > 0) {
      const victim = pick(atRisk, rng);
      killNpc(
        state,
        victim,
        {
          cause: 'Died from a bad batch / accidental overdose.',
          title: `Overdose Loss: ${victim.name}`,
          body: `A laced batch swept the strip overnight—paramedics couldn’t bring ${victim.name} back in time.`,
          category: 'life',
          deltaLabel: 'overdose',
          deltaTone: 'neg',
        },
        addFeed,
        addBanner
      );
    }
  }
}

/**
 * Additional telegraphed lethal hazards for the player:
 * - Extreme stress cardiac arrest / stroke (warned at 85+, lethal roll at 95+)
 * - Addiction overdose (non-lethal scare or fatal bad batch)
 * - Rare reckless driving wreck when stressed/hot with an active car
 */
export function tickPlayerLethalRisks(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  const p = state.player;
  if (p.dead) return;
  const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
  const conds = p.conditions ?? [];
  const hasHyp = conds.some((c) => c.id === 'hypertension' && !c.treated);
  const addiction = conds.find((c) => c.id === 'addiction');

  // 1. Extreme stress warning & fatal cardiac event / stroke
  if (p.stress >= 85 && p.stress < 95 && state.turn % 2 === 0) {
    addFeed({
      category: 'life',
      location: isJailed ? 'County Pod B' : 'Body Check',
      title: 'Chest Tightness Warning',
      body: 'Your pulse is hammering hard from nonstop stress. Rest, hang out, or visit Mercy Clinic before it gives out.',
      deltas: [{ label: `stress ${Math.round(p.stress)}`, tone: 'heat' }],
    });
  } else if (p.stress >= 95) {
    const cardiacRisk = 0.04 + (hasHyp ? 0.04 : 0) + (p.ageYears >= 50 ? 0.03 : 0);
    if (rng() < cardiacRisk) {
      const eventName = rng() < 0.55 ? 'massive heart attack' : 'stroke';
      p.hp = 0;
      p.dead = true;
      p.causeOfDeath = `Suffered a fatal ${eventName} from extreme stress (age ${p.ageYears}).`;
      addFeed({
        category: 'milestone',
        location: isJailed ? 'County Infirmary' : 'ER Bay',
        title: `Fatal ${eventName === 'stroke' ? 'Stroke' : 'Heart Attack'}`,
        body: `Months of red-line stress finally caught up to your heart before medics could stabilize you.`,
        deltas: [{ label: 'fatal', tone: 'neg' }],
      });
      return;
    }
  }

  // 2. Addiction overdose risk
  if (addiction && !isJailed) {
    const odChance = addiction.treated ? 0.008 : 0.055;
    if (rng() < odChance) {
      if (!addiction.treated && (p.hp <= 38 || rng() < 0.35)) {
        p.hp = 0;
        p.dead = true;
        p.causeOfDeath = 'Fatal accidental overdose from a laced batch.';
        addFeed({
          category: 'milestone',
          location: 'Your Apartment',
          title: 'Fatal Overdose',
          body: 'Nobody found you in time after a bad batch shut down your breathing.',
          deltas: [{ label: 'overdose', tone: 'neg' }],
        });
        return;
      }
      const dmg = 34;
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      p.stress = clamp(p.stress + 12, 0, 100);
      addBanner({ title: 'Overdose Scare!', detail: 'Barely pulled through at the ER.', tone: 'brick' });
      addFeed({
        category: 'life',
        location: 'Mercy ER',
        title: 'Non-Fatal Overdose Scare',
        body: 'Woke up under bright hospital lights with medics pumping your chest. Get treated at the Clinic immediately.',
        deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: 'warning', tone: 'heat' }],
      });
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Fatal accidental overdose from a laced batch.';
        return;
      }
    }
  }

  // 3. Rare fatal car wreck while driving stressed or fleeing hot
  const activeVeh = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) : undefined;
  if (!isJailed && activeVeh && (p.stress >= 65 || p.heat >= 55) && rng() < 0.009) {
    const fatalRoll = rng() < (p.hp <= 40 ? 0.65 : 0.25);
    const dmg = fatalRoll ? p.hp : 36;
    p.hp = clamp(p.hp - dmg, 0, p.maxHp);
    activeVeh.condition = clamp(activeVeh.condition - 45, 5, 100);
    if (!p.injuries) p.injuries = [];
    if (!fatalRoll) p.injuries.push(createInjury('ambush', rng));
    addFeed({
      category: 'conflict',
      location: 'City Highway',
      title: fatalRoll ? `Fatal Wreck in ${activeVeh.name}` : `Brutal Crash in ${activeVeh.name}`,
      body: fatalRoll
        ? `Lost traction at speed on wet asphalt and slammed head-on into the concrete divider.`
        : `Spun across two lanes into a light pole—airbags barely saved your life.`,
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: 'car wrecked', tone: 'heat' }],
    });
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Killed in a high-speed wreck driving a ${activeVeh.name}.`;
    }
  }
}
