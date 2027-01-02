import { getTurfValueScore } from './cityGenerator';
import { getActiveSectorKey, isNpcInActiveSector } from './region';
import { STREET_RANKS } from './data';
import { createInjury, getPerceptionBonus } from './bodyAndEncounters';
import {
  getPairTreaty,
  getRankLabel,
  getUsedGangNames,
  hydrateGangPolitics,
  isFallenLeaderName,
  normalizeTreatyStatus,
  promoteSuccessorFromMembers,
  recordPoliticsEvent,
  setPairTreaty,
  shiftPairRelation,
  syncGangLeadersFromNpcs,
  tickDynamicGangPolitics,
} from './gangPolitics';
import { killNpc } from './mortality';
import {
  CRISIS_META,
  adjustCityChaos,
  makeCrisisState,
} from './cityCrises';
import {
  buildTrialFromCrimes,
  getCellmateNpc,
  hasPrisonShank,
  stripPrisonShanks,
} from './prisonAndCourt';
import { maybeRollSpiralEvent } from './hoodCulture';
import { maybeRollInterventionEvent } from './addictionAndNightlife';
import type { CreateNpcFn } from './gangOps';
import type {
  FeedEntry,
  GameState,
  Gang,
  GangId,
  GangTreatyStatus,
  MilestoneBanner,
  Npc,
  PendingEvent,
  StatDelta,
} from './types';

type FeedAddFn = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
type BannerAddFn = (banner: Omit<MilestoneBanner, 'id'>) => void;

import { clamp, createRng as simpleRng, pick, uid } from './utils';

function bumpGrudge(npc: Npc, delta: number): void {
  npc.grudgeScore = clamp(npc.grudgeScore + delta, 0, 100);
  if (npc.grudgeScore >= 75) npc.grudge = 'blood';
  else if (npc.grudgeScore >= 42) npc.grudge = 'beef';
  else if (npc.grudgeScore >= 16) npc.grudge = 'tension';
  else npc.grudge = 'none';
}

export function setGangTreaty(
  a: Gang,
  b: Gang,
  status: GangTreatyStatus,
  turn: number,
  durationTurns?: number
): void {
  const canonical = normalizeTreatyStatus(status);
  setPairTreaty(a, b, canonical, turn, { durationTurns });
}

export function getGangTreatyStatus(a: Gang, bId: GangId): GangTreatyStatus {
  return getPairTreaty(a, bId).status;
}

/* ============================================================================
   NAMED BACKGROUND GANG ROSTERS & TREATIES SEEDING
   ============================================================================ */

export function seedAllGangNpcs(state: GameState, createNpcFn: CreateNpcFn, minPerGang = 3): GameState {
  const rng = simpleRng(state.city.seed + state.turn * 71 + state.npcs.length * 13);
  const activeGangs = state.gangs.filter((g) => g.isActive);

  // Initialize mutual treaties if missing
  for (let i = 0; i < activeGangs.length; i++) {
    const a = activeGangs[i];
    if (!a.treaties) a.treaties = {};
    if (!a.relations) a.relations = {};
    for (let j = i + 1; j < activeGangs.length; j++) {
      const b = activeGangs[j];
      if (!b.treaties) b.treaties = {};
      if (!b.relations) b.relations = {};
      if (!a.treaties[b.id]) {
        const rel = a.relations[b.id] ?? Math.round((rng() - 0.58) * 60);
        a.relations[b.id] = rel;
        b.relations[a.id] = rel;
        const initStatus: GangTreatyStatus =
          rel <= -52 ? 'blood' : rel <= -20 ? 'beef' : 'neutral';
        setGangTreaty(a, b, initStatus, state.turn);
      }
    }
  }
  hydrateGangPolitics(state, rng);

  for (const g of activeGangs) {
    const gangTiles = state.tiles.filter((t) => !t.isRoad && !t.isWater && t.gangId === g.id);
    const turfId = gangTiles[0]?.id ?? state.player.homeTileId;
    const isPlayerGang = state.player.gangId === g.id;
    const isHostile =
      Boolean(state.player.gangId) &&
      !isPlayerGang &&
      (g.grudge === 'beef' || g.grudge === 'blood' || g.relation < -10);
    const defaultGroup: Npc['group'] = isPlayerGang ? 'crew' : isHostile ? 'rival' : 'homie';
    const usedNames = getUsedGangNames(state, g);

    const members = state.npcs.filter((n) => n.alive && n.gangId === g.id);

    // Never resurrect a fallen leader name!
    if (
      g.leaderName &&
      !(g.leaderName === state.player.name && !state.player.dead) &&
      isFallenLeaderName(state, g, g.leaderName)
    ) {
      g.leaderName = '';
      if (!g.leaderVacancyUntilTurn) g.leaderVacancyUntilTurn = state.turn + 2;
    }

    const inVacancy = state.turn < (g.leaderVacancyUntilTurn ?? 0);

    // If boss slot is vacant and cooldown elapsed, promote highest-tier living member instead of cloning a tier-5 boss
    if (!g.leaderName && !inVacancy && members.length > 0) {
      const promoted = promoteSuccessorFromMembers(state, g, rng);
      if (promoted) usedNames.add(promoted.name.trim().toLowerCase());
    }

    // Ensure Shot Caller NPC matching a NON-FALLEN g.leaderName exists (unless leader is the player)
    if (g.leaderName && g.leaderName !== state.player.name && !isFallenLeaderName(state, g, g.leaderName)) {
      const hasLeaderNpc = members.some((m) => m.name.trim().toLowerCase() === g.leaderName.trim().toLowerCase());
      if (!hasLeaderNpc) {
        const existingNamed = state.npcs.find(
          (n) => n.alive && n.name.trim().toLowerCase() === g.leaderName.trim().toLowerCase()
        );
        if (existingNamed) {
          existingNamed.gangId = g.id;
          existingNamed.crewRank = Math.max(existingNamed.crewRank, 5);
          existingNamed.role = `${g.tag} ${getRankLabel(g, 5)}`;
          existingNamed.group = defaultGroup;
          members.push(existingNamed);
        } else if (!inVacancy && (g.leaderDeaths ?? 0) === 0) {
          // Only materialize initial world-gen leader if no leader has been assassinated yet
          const leader = createNpcFn(
            uid(`gang_${g.id}_lead`),
            `${g.tag} ${getRankLabel(g, 5)}`,
            defaultGroup,
            g.id,
            turfId,
            27 + Math.floor(rng() * 11),
            isPlayerGang ? 26 : isHostile ? -22 : 6,
            rng,
            {
              name: g.leaderName,
              crewRank: 5,
              goldChain: true,
              scars: rng() < 0.5 ? 1 : 0,
              grudge: isHostile ? 'tension' : 'none',
              grudgeScore: isHostile ? 24 : 0,
              sectorKey: getActiveSectorKey(state),
              homeSectorKey: getActiveSectorKey(state),
            }
          );
          state.npcs.push(leader);
          members.push(leader);
          usedNames.add(leader.name.trim().toLowerCase());
        } else if (!inVacancy && members.length === 0 && gangTiles.length > 0) {
          // Total wipeout recovery only if still active with turf — generate brand-new unique name
          let newBoss: Npc | null = null;
          for (let attempt = 0; attempt < 6; attempt++) {
            const candidate = createNpcFn(
              uid(`gang_${g.id}_lead`),
              `${g.tag} ${getRankLabel(g, 4)}`,
              defaultGroup,
              g.id,
              turfId,
              25 + Math.floor(rng() * 10),
              isPlayerGang ? 22 : isHostile ? -20 : 6,
              rng,
              {
                crewRank: 4,
                goldChain: true,
                grudge: isHostile ? 'tension' : 'none',
                grudgeScore: isHostile ? 20 : 0,
                sectorKey: getActiveSectorKey(state),
                homeSectorKey: getActiveSectorKey(state),
              }
            );
            if (!usedNames.has(candidate.name.trim().toLowerCase())) {
              newBoss = candidate;
              break;
            }
          }
          if (newBoss) {
            state.npcs.push(newBoss);
            members.push(newBoss);
            usedNames.add(newBoss.name.trim().toLowerCase());
            g.leaderName = newBoss.name;
          }
        }
      }
    }

    const needed = Math.max(0, minPerGang - members.length);
    const roleSpecs: Array<{ role: string; rank: number; age: number }> = [
      { role: `${g.tag} ${getRankLabel(g, 4)}`, rank: 4, age: 25 + Math.floor(rng() * 7) },
      { role: `${g.tag} ${getRankLabel(g, 3)}`, rank: 3, age: 22 + Math.floor(rng() * 6) },
      { role: `${g.tag} ${getRankLabel(g, 2)}`, rank: 2, age: rng() < 0.25 ? 16 + Math.floor(rng() * 2) : 18 + Math.floor(rng() * 6) },
      { role: `${g.tag} ${getRankLabel(g, 1)}`, rank: 1, age: rng() < 0.40 ? 15 + Math.floor(rng() * 3) : 18 + Math.floor(rng() * 4) },
    ];

    for (let k = 0; k < needed; k++) {
      const spec = roleSpecs[(members.length + k) % roleSpecs.length];
      let npc: Npc | null = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = createNpcFn(
          uid(`gang_${g.id}`),
          spec.role,
          defaultGroup,
          g.id,
          gangTiles[(members.length + k) % Math.max(1, gangTiles.length)]?.id ?? turfId,
          spec.age,
          isPlayerGang ? 18 + Math.floor(rng() * 14) : isHostile ? -18 - Math.floor(rng() * 18) : 4 + Math.floor(rng() * 14),
          rng,
          {
            crewRank: spec.rank,
            goldChain: spec.rank >= 3,
            grudge: isHostile ? 'tension' : 'none',
            grudgeScore: isHostile ? 22 : 0,
            sectorKey: getActiveSectorKey(state),
            homeSectorKey: getActiveSectorKey(state),
          }
        );
        if (!usedNames.has(candidate.name.trim().toLowerCase())) {
          npc = candidate;
          break;
        }
      }
      if (npc) {
        state.npcs.push(npc);
        members.push(npc);
        usedNames.add(npc.name.trim().toLowerCase());
      }
    }

    syncGangLeadersFromNpcs(state, g, rng);
  }

  return state;
}

/* ============================================================================
   LIVING BACKGROUND GANG WARS, CAVALRIES, CEASE-FIRES & CITY LIFE
   ============================================================================ */

export function tickLivingGangWars(
  state: GameState,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  const activeGangs = state.gangs.filter((g) => g.isActive);
  if (activeGangs.length === 0) return;

  // Backfill if any crew fell short after deaths/jail
  seedAllGangNpcs(state, createNpcFn, 3);

  const econMod = state.city.activeModifier === 'recession' ? -40 : 0;
  const polAgg = clamp(state.city.heatLevel / 100, 0.2, 0.85);

  // Reset cavalry banners for all gangs (including defunct) before resolving new moves
  for (const g of state.gangs) g.cavalryActive = false;

  // 1. Resolve treaty expirations (truces cooling down; blood wars never decay passively!)
  for (let i = 0; i < activeGangs.length; i++) {
    const a = activeGangs[i];
    if (!a.treaties) continue;
    for (let j = i + 1; j < activeGangs.length; j++) {
      const b = activeGangs[j];
      const tr = getPairTreaty(a, b.id);
      if (tr.status === 'truce' && tr.untilTurn && state.turn >= tr.untilTurn) {
        setGangTreaty(a, b, 'neutral', state.turn);
        recordPoliticsEvent(state, {
          kind: 'truce',
          title: `Truce Ended: ${a.tag} & ${b.tag}`,
          detail: `The temporary truce expired between ${a.name} and ${b.name}.`,
          primaryGangId: a.id,
          secondaryGangId: b.id,
        });
        addFeed({
          category: 'gang',
          location: state.city.name,
          title: `Truce Expired: ${a.tag} & ${b.tag}`,
          body: `The handshake between ${a.name} and ${b.name} ran its course. Lookouts are back on edge along bordering corners.`,
          deltas: [{ label: 'truce ended', tone: 'neutral' }],
        });
      }
    }
  }

  // 2. Per-gang treasury, heat, coups, raids & rookie recruitment
  for (const g of activeGangs) {
    const turfTiles = state.tiles.filter((t) => !t.isRoad && t.gangId === g.id);
    g.treasury = Math.max(0, (g.treasury ?? 1800) + turfTiles.length * (180 + econMod));
    g.heat = clamp(Math.round(g.heat - 6 * (1 - polAgg)), 0, 100);

    const gangNpcs = state.npcs.filter((n) => n.alive && n.gangId === g.id);
    const freeMembers = gangNpcs.filter((n) => !n.inPrison);
    const leaderFree =
      g.leaderName === state.player.name
        ? !state.prison
        : freeMembers.some((n) => n.name === g.leaderName);

    if (!g.leaderName) {
      // Vacant top seat after leader death: wait out cooldown, then promote from existing ranks
      if (state.turn >= (g.leaderVacancyUntilTurn ?? 0) && freeMembers.length > 0) {
        const successor = promoteSuccessorFromMembers(state, g, rng);
        if (successor) {
          addFeed({
            category: 'gang',
            location: turfTiles[0]?.label ?? state.city.name,
            title: `${g.name} Names New Shot Caller`,
            body: `After a power vacuum, ${successor.name} stepped up from the ranks to run ${g.tag}.`,
            speakerName: successor.name,
            speakerId: successor.id,
            deltas: [{ label: `${g.tag} promoted`, tone: 'purple' }],
          });
        }
      }
    } else if (!leaderFree && freeMembers.length > 0) {
      const coupThreshold = g.leaderName === state.player.name ? 4 : 3;
      g.shotCallerTurnsDown = (g.shotCallerTurnsDown ?? 0) + 1;
      if (g.shotCallerTurnsDown >= coupThreshold && (g.leaderName !== state.player.name || (g.cohesion ?? 0.8) < 0.88)) {
        const candidates = [...freeMembers].sort((a, b) => b.crewRank - a.crewRank);
        const successor = candidates[0];
        if (successor) {
          const wasPlayer = g.leaderName === state.player.name;
          g.leaderName = successor.name;
          successor.crewRank = 5;
          successor.role = `${g.tag} ${getRankLabel(g, 5)}`;
          g.shotCallerTurnsDown = 0;
          g.cohesion = clamp((g.cohesion ?? 0.8) - 0.14, 0.25, 1);
          syncGangLeadersFromNpcs(state, g, rng);
          if (wasPlayer) {
            state.player.streetRankIndex = Math.min(state.player.streetRankIndex, 4);
            addBanner({ title: 'Seat Taken!', detail: `${successor.name} claimed ${g.tag} Shot Caller.`, tone: 'brick' });
          }
          addFeed({
            category: 'gang',
            location: turfTiles[0]?.label ?? state.city.name,
            title: `${g.name} Power Shift`,
            body: wasPlayer
              ? `While you sat inside County, ${successor.name} froze the block and took ${g.tag}'s Shot Caller seat.`
              : `With the top seat locked away, ${successor.name} stepped up to claim ${g.tag}'s Shot Caller spot.`,
            speakerName: successor.name,
            speakerId: successor.id,
            deltas: [{ label: `${g.tag} new lead`, tone: 'purple' }],
          });
        }
      }
    } else {
      g.shotCallerTurnsDown = 0;
    }

    // High-heat police raids targeting real named gang NPCs (12% chance of a fatal shootout!)
    if (g.heat > 72 && rng() < (g.heat - 60) / 100 && freeMembers.length > 0) {
      const raidShot = freeMembers[0];
      if (raidShot && rng() < 0.12) {
        g.heat = clamp(g.heat + 12, 0, 100);
        state.city.heatLevel = clamp(state.city.heatLevel + 8, 0, 100);
        killNpc(
          state,
          raidShot,
          {
            cause: `Killed in a taskforce raid shootout against ${g.name}.`,
            title: `Raid Shootout: ${raidShot.name} Down`,
            body: `Unmarked vans boxed ${turfTiles[0]?.label ?? g.name}. ${raidShot.name} reached for iron during the breach and officers opened fire.`,
            tile: turfTiles[0] ?? null,
            location: turfTiles[0]?.label ?? `${g.name} Turf`,
            category: 'law',
            paintMemorial: true,
            deltaLabel: 'raid fatality',
            deltaTone: 'heat',
          },
          addFeed,
          addBanner
        );
      } else {
        const nabbed = freeMembers.slice(0, 1 + Math.floor(rng() * 2));
        for (const m of nabbed) {
          m.inPrison = true;
          m.prisonMonths = 4 + Math.floor(rng() * 6);
        }
        g.heat = Math.max(0, g.heat - 28);
        addFeed({
          category: 'law',
          location: turfTiles[0]?.label ?? `${g.name} Turf`,
          title: `Taskforce Raid Hits ${g.name}`,
          body: `Unmarked vans boxed the block and picked up ${nabbed.map((x) => x.name).join(' & ')}.`,
          speakerName: nabbed[0]?.name,
          speakerId: nabbed[0]?.id,
          deltas: [{ label: `${g.tag} -28 heat`, tone: 'blue' }],
        });
      }
    }

    // Rookie replacement if crew took losses (deduped against fallen names)
    if (freeMembers.length < 3 && (g.treasury ?? 0) > 650 && rng() < 0.35 && turfTiles.length > 0) {
      const usedNames = getUsedGangNames(state, g);
      for (let attempt = 0; attempt < 5; attempt++) {
        const rookie = createNpcFn(
          uid(`rook_${g.id}`),
          `${g.tag} ${getRankLabel(g, 1)}`,
          state.player.gangId === g.id
            ? 'crew'
            : state.player.gangId && g.relation < -10
              ? 'rival'
              : 'homie',
          g.id,
          pick(turfTiles, rng).id,
          rng() < 0.42 ? 15 + Math.floor(rng() * 3) : 18 + Math.floor(rng() * 4),
          state.player.gangId === g.id ? 14 : -10,
          rng,
          { crewRank: 1, sectorKey: getActiveSectorKey(state), homeSectorKey: getActiveSectorKey(state) }
        );
        if (!usedNames.has(rookie.name.trim().toLowerCase())) {
          state.npcs.push(rookie);
          break;
        }
      }
    }
  }

  // City truce modifier cools hostilities
  if (state.city.activeModifier === 'truce' && rng() < 0.65) {
    return;
  }

  // 3. Autonomous Cease-Fire or War Escalation check between two gangs
  if (activeGangs.length >= 2 && rng() < 0.34) {
    const g1 = pick(activeGangs, rng);
    const others = activeGangs.filter((x) => x.id !== g1.id);
    const g2 = pick(others, rng);
    const curStatus = getGangTreatyStatus(g1, g2.id);

    if ((curStatus === 'blood' || curStatus === 'beef') && curStatus !== 'blood' && (g1.heat >= 44 || g2.heat >= 44 || g1.treasury < 1100)) {
      // Broker a 4-month truce from beef (blood wars require explicit parley/wipeout!)
      const nextScore = clamp((getPairTreaty(g1, g2.id).score ?? -30) + 28, -100, 100);
      setPairTreaty(g1, g2, 'truce', state.turn, { score: nextScore, durationTurns: 4, reason: 'Brokered street truce' });
      g1.heat = Math.max(0, g1.heat - 10);
      g2.heat = Math.max(0, g2.heat - 10);
      const repA = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === g1.id);
      const repB = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === g2.id);
      g1.lastMove = `Truce agreed with ${g2.tag} (4m).`;
      g2.lastMove = `Truce agreed with ${g1.tag} (4m).`;
      recordPoliticsEvent(state, {
        kind: 'truce',
        title: `Truce Settled: ${g1.tag} & ${g2.tag}`,
        detail: `${g1.name} and ${g2.name} cooled a beef for 4 months.`,
        primaryGangId: g1.id,
        secondaryGangId: g2.id,
      });
      addFeed({
        category: 'gang',
        location: '4th St Diner',
        title: `Truce: ${g1.name} & ${g2.name}`,
        body: `${repA?.name ?? g1.leaderName} and ${repB?.name ?? g2.leaderName} locked hands over black coffee. Corners go quiet between ${g1.tag} and ${g2.tag} for 4 months.`,
        speakerName: repA?.name,
        speakerId: repA?.id,
        deltas: [{ label: '4m truce', tone: 'pos' }, { label: '-10 heat', tone: 'pos' }],
      });
    } else if (curStatus === 'neutral' && rng() < (g1.aggression ?? 0.55) * 0.45) {
      shiftPairRelation(g1, g2, -28, state.turn, { reason: 'Corner static flared' });
      if (getGangTreatyStatus(g1, g2.id) === 'neutral') {
        setGangTreaty(g1, g2, 'beef', state.turn);
      }
      g1.lastMove = `Static flaring with ${g2.name}.`;
    } else if (curStatus === 'beef' && rng() < (g1.aggression ?? 0.55) * 0.48) {
      const nextScore = clamp(Math.min(getPairTreaty(g1, g2.id).score - 30, -75), -100, -72);
      setPairTreaty(g1, g2, 'blood', state.turn, { score: nextScore, disrespect: 85, reason: 'Talks collapsed into blood war' });
      g1.lastMove = `Blood war with ${g2.name}!`;
      g2.lastMove = `Blood war with ${g1.name}!`;
      recordPoliticsEvent(state, {
        kind: 'blood',
        title: `Blood War: ${g1.tag} vs ${g2.tag}`,
        detail: `Negotiations collapsed overnight between ${g1.name} and ${g2.name}.`,
        primaryGangId: g1.id,
        secondaryGangId: g2.id,
      });
      addFeed({
        category: 'conflict',
        location: state.city.name,
        title: `Blood War: ${g1.tag} vs ${g2.tag}`,
        body: `Negotiations collapsed overnight. ${g1.leaderName} green-lit on-sight smoke against ${g2.name} across bordering avenues.`,
        deltas: [{ label: `${g1.tag} vs ${g2.tag}`, tone: 'heat' }],
      });
    }
  }

  // 4. Cavalry Convoy Raid OR Standard Turf Skirmish
  const actor = pick(activeGangs, rng);
  const actorTiles = state.tiles.filter((t) => !t.isRoad && t.gangId === actor.id);
  if (actorTiles.length === 0) return;

  const actorFree = state.npcs.filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === actor.id);
  const leadRider = actorFree.sort((a, b) => b.crewRank - a.crewRank)[0];

  const candidateAdj = state.tiles.filter(
    (t) =>
      !t.isRoad &&
      !t.isWater &&
      t.gangId !== actor.id &&
      t.zone !== 'suburbs' &&
      t.zone !== 'park' &&
      t.landmark !== 'home' &&
      t.landmark !== 'precinct' &&
      t.landmark !== 'courthouse' &&
      t.landmark !== 'bank' &&
      t.landmark !== 'park' &&
      t.landmark !== 'court' &&
      t.landmark !== 'transit_hub' &&
      t.landmark !== 'rail_stop' &&
      actorTiles.some((o) => Math.abs(t.col - o.col) + Math.abs(t.row - o.row) <= 2)
  );

  if (candidateAdj.length > 0) {
    // Prioritize highest-value POI / high footTraffic border blocks
    const rankedTargets = [...candidateAdj].sort((a, b) => getTurfValueScore(b) - getTurfValueScore(a));
    const topPool = rankedTargets.slice(0, Math.min(4, rankedTargets.length));
    const target = pick(topPool, rng);
    const prevGang = target.gangId ? state.gangs.find((g) => g.id === target.gangId && g.isActive) : null;

    if (prevGang) {
      const treaty = getGangTreatyStatus(actor, prevGang.id);
      if (treaty === 'truce' || treaty === 'ceasefire' || treaty === 'alliance' || treaty === 'allied') {
        actor.lastMove = `Honored ${treaty} pact with ${prevGang.tag}.`;
        tickDynamicGangPolitics(state, rng, createNpcFn, addFeed, addBanner);
        return;
      }

      const relDelta = -Math.round(rng() * 7 * (actor.aggression ?? 0.6));
      if (relDelta !== 0) {
        shiftPairRelation(actor, prevGang, relDelta, state.turn, { reason: 'Border pressure' });
      }
      const rel = getPairTreaty(actor, prevGang.id).score;

      // Cavalry Convoy roll if at blood war / high treasury / intense beef
      const updatedTreaty = getGangTreatyStatus(actor, prevGang.id);
      const isCavalry = (updatedTreaty === 'blood' || updatedTreaty === 'war' || rel <= -45) && (actor.treasury ?? 0) >= 1100 && actor.heat < 74 && rng() < 0.42;
      if (isCavalry) {
        actor.cavalryActive = true;
        actor.treasury = Math.max(0, actor.treasury - 280);
        setGangTreaty(actor, prevGang, 'blood', state.turn);
        target.gangId = actor.id;
        target.turfOwnerId = actor.id;
        target.hasGraffiti = true;

        // Joint Alliance Retaliation: allies of prevGang step into beef/blood against actor!
        for (const ally of state.gangs) {
          if (!ally.isActive || ally.id === prevGang.id || ally.id === actor.id) continue;
          if (getPairTreaty(prevGang, ally.id).status === 'alliance') {
            setPairTreaty(ally, actor, 'beef', state.turn, { disrespect: 58, reason: `Retaliated for ally ${prevGang.tag}` });
          }
        }

        // Try taking a second adjacent block owned by same enemy
        const secondBlock = candidateAdj.find((t) => t.id !== target.id && t.gangId === prevGang.id);
        if (secondBlock && rng() < 0.55) {
          secondBlock.gangId = actor.id;
          secondBlock.turfOwnerId = actor.id;
          secondBlock.hasGraffiti = true;
        }

        actor.strength = clamp(actor.strength + 5, 10, 100);
        actor.heat = clamp(actor.heat + 14, 0, 100);
        prevGang.strength = clamp(prevGang.strength - 6, 10, 100);

        // Named defender casualty/injury during cavalry clash
        const defender = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === prevGang.id);
        let casualtyText = '';
        if (defender) {
          const outcomeRoll = rng();
          if (outcomeRoll < 0.25) {
            killNpc(
              state,
              defender,
              {
                cause: `Fell defending ${target.label} from ${actor.name} cavalry.`,
                title: `Fallen Defender: ${defender.name}`,
                body: `${defender.name} went down near the storefront lights trying to hold ${target.label} against ${actor.name}.`,
                tile: target,
                category: 'conflict',
                paintMemorial: true,
                deltaLabel: `${prevGang.tag} loss`,
                deltaTone: 'heat',
              },
              addFeed,
              addBanner
            );
            casualtyText = ` ${defender.name} went down near the storefront lights.`;
          } else if (outcomeRoll < 0.65) {
            defender.inPrison = true;
            defender.prisonMonths = 3 + Math.floor(rng() * 4);
            casualtyText = ` ${defender.name} got boxed in by patrol units responding to the shots.`;
          } else {
            defender.scars = Math.min(3, defender.scars + 1);
            defender.bruises = Math.min(3, defender.bruises + 2);
            casualtyText = ` ${defender.name} limped out through the back alley.`;
          }
        }

        const flippedLabels = secondBlock && secondBlock.gangId === actor.id ? `${target.label} & ${secondBlock.label}` : target.label;
        actor.lastMove = `Cavalry swept ${flippedLabels} (${leadRider?.name ?? actor.leaderName}).`;
        addFeed({
          category: 'conflict',
          location: target.label,
          title: `Cavalry Convoy: ${actor.name} Rolls Deep`,
          body: `${leadRider?.name ?? actor.leaderName} led three cars of ${actor.tag} riders across ${flippedLabels}, pushing ${prevGang.name} out.${casualtyText}`,
          speakerName: leadRider?.name,
          speakerId: leadRider?.id,
          deltas: [
            { label: `${actor.tag} cavalry`, tone: 'purple' },
            { label: `${prevGang.tag} -turf`, tone: 'neg' },
            { label: '+14 heat', tone: 'heat' },
          ],
        });
        if (prevGang.id === state.player.gangId) {
          addBanner({ title: 'Cavalry Hit Our Turf', detail: `${actor.name} swept ${flippedLabels}!`, tone: 'brick' });
        } else if (actor.id === state.player.gangId) {
          addBanner({ title: 'Crew Cavalry Score', detail: `${leadRider?.name ?? 'Crew'} took ${flippedLabels}!`, tone: 'gold' });
        }
        tickDynamicGangPolitics(state, rng, createNpcFn, addFeed, addBanner);
        return;
      }

      if ((rel < -40 && (actor.treasury ?? 0) > 1200 && actor.heat < 75) || rng() < 0.34) {
        target.gangId = actor.id;
        target.turfOwnerId = actor.id;
        target.hasGraffiti = true;
        actor.strength = clamp(actor.strength + 3, 10, 100);
        actor.heat = clamp(actor.heat + 8, 0, 100);
        prevGang.strength = clamp(prevGang.strength - 3, 10, 100);
        const skirmishDef = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === prevGang.id);
        let skirmishLoss = '';
        if (skirmishDef && rng() < (treaty === 'blood' ? 0.14 : treaty === 'beef' ? 0.08 : 0.05)) {
          killNpc(
            state,
            skirmishDef,
            {
              cause: `Killed during a turf clash on ${target.label} against ${actor.name}.`,
              title: `Turf Fatality: ${skirmishDef.name}`,
              body: `Shots popped off over paint on ${target.label}—${skirmishDef.name} didn’t make it off the corner.`,
              tile: target,
              category: 'conflict',
              paintMemorial: true,
              deltaLabel: 'block fatality',
              deltaTone: 'heat',
            },
            addFeed,
            addBanner
          );
          skirmishLoss = ` ${skirmishDef.name} caught a fatal round in the scuffle.`;
        }
        actor.lastMove = `${leadRider?.name ?? actor.leaderName} took ${target.label} from ${prevGang.tag}.`;
        addFeed({
          category: 'gang',
          location: target.label,
          title: `Turf Flip: ${target.label}`,
          body: `${leadRider?.name ?? actor.leaderName} & ${actor.tag} tagged over ${prevGang.name} walls after midnight.${skirmishLoss}`,
          speakerName: leadRider?.name,
          speakerId: leadRider?.id,
          deltas: [
            { label: `${actor.tag} +1`, tone: 'gold' },
            { label: `${prevGang.tag} -1`, tone: 'neg' },
          ],
        });
        if (prevGang.id === state.player.gangId) {
          addBanner({ title: 'Turf Lost', detail: `${actor.name} took ${target.label}.`, tone: 'brick' });
        }
        tickDynamicGangPolitics(state, rng, createNpcFn, addFeed, addBanner);
        return;
      }
    } else if (rng() < 0.45) {
      target.gangId = actor.id;
      target.turfOwnerId = actor.id;
      target.hasGraffiti = true;
      actor.lastMove = `Claimed open block ${target.label}.`;
      tickDynamicGangPolitics(state, rng, createNpcFn, addFeed, addBanner);
      return;
    }
  }

  actor.lastMove = 'Patrolled corners quietly.';
  tickDynamicGangPolitics(state, rng, createNpcFn, addFeed, addBanner);
}

/* ============================================================================
   BITLIFE-STYLE AUTOMATIC PER-TURN PROGRESSION DRAMA (FREE + PRISON)
   ============================================================================ */

export function rollAutoProgressionEvent(state: GameState, rng: () => number): PendingEvent | null {
  if (state.pendingEvent || state.pendingTrial || state.player.dead) return null;
  if (!state.eventCooldowns) state.eventCooldowns = {};

  // ~86% chance per turn something unprompted happens (free life OR inside County!)
  if (rng() > 0.86) return null;

  const onCooldown = (tpl: string, minGap = 5) => {
    const last = state.eventCooldowns[tpl];
    return last !== undefined && state.turn - last < minGap;
  };

  const p = state.player;
  const tile = state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
  const tileLabel = tile?.label ?? state.city.name;
  const pGang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) : null;

  const livingFam = state.npcs.filter(
    (n) => n.alive && !n.inPrison && !n.cutOff && n.group === 'family' && n.age >= 15 && isNpcInActiveSector(state, n)
  );
  const adultFam = livingFam.filter((n) => n.age >= 18);
  const livingRivals = state.npcs.filter(
    (n) =>
      n.alive &&
      !n.inPrison &&
      !n.cutOff &&
      n.age >= 15 &&
      isNpcInActiveSector(state, n) &&
      (n.grudge === 'beef' || n.grudge === 'blood' || (Boolean(pGang) && n.group === 'rival'))
  );
  const crewPeers = pGang
    ? state.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === pGang.id && n.name !== p.name && isNpcInActiveSector(state, n))
    : [];
  const otherGangRecruiters = !pGang
    ? state.npcs.filter((n) => n.alive && !n.inPrison && n.gangId && n.crewRank >= 3 && isNpcInActiveSector(state, n))
    : [];
  const homeTile = state.tiles.find((t) => t.id === p.homeTileId) ?? state.tiles.find((t) => t.isHome);
  const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
  const hasFirearm = Boolean(carryWep && carryWep.kind !== 'melee') || p.weapons.some((w) => w.kind !== 'melee');
  const activeHomies = state.npcs.filter(
    (n) =>
      n.alive &&
      !n.inPrison &&
      !n.cutOff &&
      n.age >= 15 &&
      isNpcInActiveSector(state, n) &&
      (n.group === 'homie' || (n.group === 'crew' && n.bond >= 0)) &&
      n.bond >= 0
  );

  const candidates: Array<{ weight: number; evt: PendingEvent }> = [];
  const push = (weight: number, evt: PendingEvent, gap = 5) => {
    if (!onCooldown(evt.templateId, gap)) candidates.push({ weight, evt });
  };

  /* ---------------- INSIDE COUNTY PRISON DRAMA ---------------- */
  if (state.prison) {
    const pr = state.prison;
    if (pr.solitaryMonths > 0) return null;

    push(2.2, {
      id: `auto_prison_shakedown_${state.turn}`,
      templateId: 'auto_prison_shakedown',
      title: 'Sudden Pod Shakedown',
      location: 'County Pod B',
      category: 'law',
      body: 'Boot steps echo down the tier before the meal hatch slams open. Two COs start flipping mattresses.',
      quote: 'Everybody hands on the wall right now!',
      speakerName: 'Correctional Officer',
      choices: [
        { id: 'hide', label: 'Tuck Iron Behind Vent', preview: hasPrisonShank(state.player, pr) ? 'Risk +2m solitary' : 'Clean toss', risk: hasPrisonShank(state.player, pr) ? 'high' : 'low' },
        { id: 'bribe', label: 'Pass $20 Commissary', preview: '-$20 comm · guards look away', risk: 'low' },
        { id: 'cooperate', label: 'Stand Quietly & Comply', preview: '+8 behavior · safe', risk: 'low' },
      ],
    }, 4);

    push(2.1, {
      id: `auto_prison_yard_${state.turn}`,
      templateId: 'auto_prison_yard',
      title: 'Yard Crew Checks Your Shoes',
      location: 'County Yard',
      category: 'conflict',
      body: `Two big-frame pod regulars corner you beside the pull-up bars.${pr.gangId !== 'none' ? ' Your yard banner eases some pressure.' : ''}`,
      quote: 'New faces pay ramen tax on Tuesdays.',
      speakerName: 'Pod Heavy',
      choices: [
        { id: 'pay', label: 'Hand Over $15 Commissary', preview: '-$15 comm · keep peace', risk: 'low' },
        { id: 'stand', label: 'Swing First', preview: '+12 clout · injury/solitary risk', risk: 'high' },
        { id: 'gang_check', label: pr.gangId !== 'none' ? 'Call Your Yard Crew' : 'Talk Smooth & Walk', preview: pr.gangId !== 'none' ? 'Backed up · +6 clout' : 'Respect check', risk: 'med' },
      ],
    }, 4);

    push(1.8, {
      id: `auto_prison_cellmate_${state.turn}`,
      templateId: 'auto_prison_cellmate',
      title: `${pr.cellmateName} Slides a Note`,
      location: 'Cell B-14',
      category: 'social',
      body: `${pr.cellmateName} whispers past count time—asking you to hold an extra burner battery until Tuesday.`,
      quote: 'Hold this till laundry rotation and I owe you one.',
      speakerName: pr.cellmateName,
      choices: [
        { id: 'hold', label: 'Tuck It for Them', preview: '+22 mate bond · +$18 comm', risk: 'med' },
        { id: 'refuse', label: 'Keep Bunk Clean', preview: '-10 mate bond · +6 behavior', risk: 'low' },
        { id: 'share', label: 'Split Late-Night Ramen', preview: '+12 food · +10 mate bond', risk: 'low' },
      ],
    }, 4);

    if (adultFam.length > 0) {
      const visitor = pick(adultFam, rng);
      push(2.0, {
        id: `auto_prison_visit_${state.turn}`,
        templateId: 'auto_prison_visit',
        title: `Visiting Day: ${visitor.name}`,
        location: 'County Glass Booth',
        category: 'social',
        body: `${visitor.name} showed up early with a visitor badge and picked up the scratched glass phone.`,
        quote: 'Keep your head clear in here. Everybody home is waiting on you.',
        speakerNpcId: visitor.id,
        speakerName: visitor.name,
        choices: [
          { id: 'books', label: 'Accept Commissary Drop', preview: '+$35 commissary · +16 bond', risk: 'low' },
          { id: 'news', label: 'Ask About the Streets', preview: '+4 clout · -10 stress', risk: 'low' },
        ],
      }, 4);
    }

    push(1.8, {
      id: `auto_prison_care_pkg_${state.turn}`,
      templateId: 'auto_prison_care_pkg',
      title: 'Mail Call: Care Package Arrived',
      location: 'County Mail Room',
      category: 'social',
      body: `The CO slid a taped box through the hatch — fresh thermal socks, snacks, and a stack of handwritten cards from outside.`,
      quote: 'Sign the slip and take it back to your bunk.',
      speakerName: adultFam[0]?.name ?? 'Family',
      speakerNpcId: adultFam[0]?.id,
      choices: [
        { id: 'keep', label: 'Keep Snacks & Read Cards', preview: '+$25 comm · +18 food · -16 stress', risk: 'low' },
        { id: 'share', label: 'Share Half With Cellmate', preview: '+18 mate bond · -12 stress · +6 karma', risk: 'low' },
      ],
    }, 5);

    push(1.7, {
      id: `auto_prison_hoops_${state.turn}`,
      templateId: 'auto_prison_hoops',
      title: 'Friendly Yard Run & Spades',
      location: 'County Yard',
      category: 'social',
      body: `The heavyweights kept the rim open and someone pulled a worn deck of cards onto the concrete table. For an hour, nobody’s trippin’.`,
      quote: 'You got next game or you running point?',
      speakerName: pr.cellmateName,
      choices: [
        { id: 'hoop', label: 'Run Full-Court Five', preview: '-16 stress · +8 clout · +4 behavior', risk: 'low' },
        { id: 'cards', label: 'Play Spades at the Bench', preview: '-14 stress · +14 mate bond', risk: 'low' },
      ],
    }, 4);

    // Partner steps out while you serve a bid
    const lockedCommitted =
      state.npcs.find((n) => n.alive && !n.inPrison && (n.married || n.engaged || n.id === p.partnerNpcId)) ?? null;
    if (lockedCommitted && (pr.totalSentence >= 4 || lockedCommitted.bond < 25)) {
      push(1.7, {
        id: `auto_partner_cheated_${state.turn}`,
        templateId: 'auto_partner_cheated',
        title: `Pod Phone Rumors: ${lockedCommitted.name}`,
        location: 'County Pod Phone',
        category: 'social',
        body: `Two homies from outside mentioned seeing ${lockedCommitted.name} stepping out at Midnight Lounge while you’re sitting in County.`,
        quote: 'Bro, everybody on 4th saw her sliding into a coupe.',
        speakerNpcId: lockedCommitted.id,
        speakerName: lockedCommitted.name,
        choices: [
          { id: 'confront_partner', label: 'Press Them on Phone', preview: 'Truth · breakup/divorce risk', risk: 'med' },
          { id: 'forgive', label: 'Swallow It Till Release', preview: 'Keep home · -10 clout · +14 stress', risk: 'low' },
          { id: 'press_dude', label: 'Send Word on the Dude', preview: '+8 clout · spawns blood/beef rival', risk: 'high' },
        ],
      }, 8);
    }
  } else {
    /* ---------------- FREE LIFE BITLIFE-STYLE AUTO DRAMA ---------------- */
    const spiralsOn = state.settings?.enabledPlugins?.npc_spirals ?? true;
    const spiralEvt = spiralsOn ? maybeRollSpiralEvent(state, rng) : null;
    if (spiralEvt) {
      push(2.7, spiralEvt, 3);
    }
    const intervEvt = maybeRollInterventionEvent(state, rng);
    if (intervEvt) {
      push(3.4, intervEvt, 4);
    }

    // 1. Family member pops up with a favor / bill / celebration
    if (livingFam.length > 0) {
      const fam = pick(livingFam, rng);
      const asksMoney = rng() < 0.65;
      if (asksMoney) {
        const reqAmt = 55 + Math.floor(rng() * 85);
        push(2.4, {
          id: `auto_fam_favor_${state.turn}`,
          templateId: 'auto_fam_favor',
          title: `${fam.name} Knocks on Your Door`,
          location: 'Front Porch',
          category: 'social',
          body: `${fam.name} (${fam.role}) pulled up looking worn out—asking if you can spot $${reqAmt} until next Friday.`,
          quote: 'I hate even asking you, things just piled up this week.',
          speakerNpcId: fam.id,
          speakerName: fam.name,
          choices: [
            { id: `pay_${reqAmt}`, label: `Help Out ($${reqAmt})`, preview: '+22 bond · +10 karma', risk: 'low' },
            { id: 'lunch', label: 'Buy Groceries Instead ($30)', preview: '+12 bond · +5 karma', risk: 'low' },
            { id: 'decline', label: 'Say Pockets Are Tight', preview: '-14 bond · keep cash', risk: 'low' },
          ],
        }, 5);
      } else {
        push(1.8, {
          id: `auto_fam_clash_${state.turn}`,
          templateId: 'auto_fam_clash',
          title: `${fam.name} Pulls You Aside`,
          location: 'Kitchen Table',
          category: p.heat >= 35 || p.gangId ? 'conflict' : 'social',
          body:
            p.heat >= 35 || p.gangId
              ? `${fam.name} spotted sirens near your corner twice this month and is pleading with you to cool out.`
              : `${fam.name} landed extra shift bonuses and offered to slip you a warm plate and fifty bucks.`,
          quote:
            p.heat >= 35 || p.gangId
              ? 'Don’t make me visit you behind scratched glass.'
              : 'Eat first, save your money.',
          speakerNpcId: fam.id,
          speakerName: fam.name,
          choices:
            p.heat >= 35 || p.gangId
              ? [
                  { id: 'listen', label: 'Promise to Lay Low', preview: '+14 bond · -8 heat · +4 karma', risk: 'low' },
                  { id: 'brush', label: 'Brush Off & Walk Out', preview: '-12 bond · +6 clout', risk: 'med' },
                ]
              : [
                  { id: 'accept', label: 'Eat & Take Gift (+$50)', preview: '+$50 · +24 food · +14 bond', risk: 'low' },
                  { id: 'insist', label: 'Tell Them Keep It', preview: '+18 bond · +10 karma', risk: 'low' },
                ],
        }, 5);
      }
    }

    const nemesisOn = state.settings?.enabledPlugins?.nemesis ?? true;
    const gangsOn = state.settings?.enabledPlugins?.gangs ?? true;

    // 2. Named rival / nemesis confronts you, sets you up, or springs a war ambush
    if (nemesisOn && livingRivals.length > 0) {
      const riv = pick(livingRivals, rng);
      const rivGang = riv.gangId ? state.gangs.find((g) => g.id === riv.gangId) : null;
      const hasBlood = riv.grudge === 'blood';
      push(2.3, {
        id: `auto_rival_confront_${state.turn}`,
        templateId: 'auto_rival_confront',
        title: `${riv.name} Steps Into Your Path`,
        location: tileLabel,
        category: 'conflict',
        body: `${riv.name}${rivGang ? ` (${rivGang.tag})` : ''} blocked the sidewalk right outside ${tileLabel}, hand tucked inside their jacket.`,
        quote: hasBlood ? 'Thought we forgot what you did?' : 'Fifty bucks corner tax or run the fade right here.',
        speakerNpcId: riv.id,
        speakerName: riv.name,
        choices: [
          { id: 'fade', label: 'Run the Fade', preview: '+clout · weapon/STR matters', risk: 'high' },
          { id: 'tax', label: hasBlood ? 'Throw Cash & Scramble (-$90)' : 'Slide $50 & Walk', preview: hasBlood ? '-$90 · may still swing' : '-$50 · -4 clout', risk: hasBlood ? 'med' : 'low' },
          { id: 'sitdown', label: 'Propose Quiet Sit-Down', preview: 'Uses clout/karma to cool beef', risk: 'med' },
        ],
      }, 4);

      if (riv.grudge === 'beef' || riv.grudge === 'blood') {
        push(hasBlood ? 2.4 : 1.8, {
          id: `auto_rival_setup_${state.turn}`,
          templateId: 'auto_rival_setup',
          title: `Set Up Near ${tileLabel}`,
          location: tileLabel,
          category: 'conflict',
          body: `${riv.name} baited a mutual contact to pull you onto ${tileLabel}—then unmarked cruisers AND two masked corner boys boxed both ends of the block.`,
          quote: 'Should’ve checked who made that phone call.',
          speakerNpcId: riv.id,
          speakerName: riv.name,
          choices: [
            { id: 'shoot_out', label: 'Break Through the Alley', preview: 'Heavy HP/injury risk · +heat', risk: 'high' },
            { id: 'ditch_gear', label: 'Ditch Bag & Duck Officers', preview: 'May lose Carry weapon · -cash', risk: 'med' },
            { id: 'surrender_cops', label: 'Hands Up for Cruisers', preview: 'Avoid gunfire · big heat/arrest risk', risk: 'high' },
          ],
        }, 5);
      }
    }

    const activeWar =
      gangsOn &&
      pGang &&
      state.gangs.some((g) => {
        if (!g.isActive || g.id === pGang.id) return false;
        const st = getGangTreatyStatus(pGang, g.id);
        return st === 'blood' || st === 'war';
      });
    const personalBloodRivals = livingRivals.filter((r) => r.grudge === 'blood');
    if (nemesisOn && ((Boolean(pGang) && activeWar) || personalBloodRivals.length > 0)) {
      const shooter = personalBloodRivals[0] ?? (pGang ? livingRivals[0] : undefined);
      push(2.1, {
        id: `auto_gang_war_hit_${state.turn}`,
        templateId: 'auto_gang_war_hit',
        title: 'Dark Sedan Kills Headlights',
        location: tileLabel,
        category: 'conflict',
        body: `Right as you step off the curb at ${tileLabel}, a tinted sedan coasts up slow with windows cracked half an inch.${shooter ? ` You catch ${shooter.name}'s eyes in the backseat.` : ''}`,
        quote: 'Get down! Somebody’s hanging out the window!',
        speakerNpcId: shooter?.id,
        speakerName: shooter?.name ?? 'Ambush Shooter',
        choices: [
          { id: 'fire_back', label: 'Draw Carry & Return Fire', preview: 'Uses Carry gun/ammo · lethal stakes', risk: 'high' },
          { id: 'dive_cover', label: 'Dive Behind Brick Planter', preview: 'Fitness/injuries matter · bruise/hit risk', risk: 'med' },
          { id: 'freeze', label: 'Dash Across Open Asphalt', preview: 'High shot risk · escape attempt', risk: 'high' },
        ],
      }, 4);
    }

    // 3. Shot Caller / Crew summons OR Recruiter pitch
    if (pGang && crewPeers.length > 0) {
      const caller = crewPeers.find((n) => n.name === pGang.leaderName) ?? crewPeers.sort((a, b) => b.crewRank - a.crewRank)[0];
      push(2.5, {
        id: `auto_shotcaller_summon_${state.turn}`,
        templateId: 'auto_shotcaller_summon',
        title: `${caller.name} Calls a Crew Meet`,
        location: `${pGang.name} HQ`,
        category: 'gang',
        body: `${caller.name} (${pGang.tag}) just hit the group line—${rng() < 0.5 ? 'rolling a quick cavalry convoy to press rival corners' : 'handing out envelope splits from block taxes'}.`,
        quote: 'Pull up in ten. We moving together tonight.',
        speakerNpcId: caller.id,
        speakerName: caller.name,
        choices: [
          { id: 'ride', label: 'Ride Out With Crew', preview: '+$130 · +16 clout · +14 heat', risk: 'high' },
          { id: 'fund', label: 'Kick $90 to Crew Treasury', preview: '+20 bond · crew treasury +$90', risk: 'low' },
          { id: 'skip', label: 'Sit This One Out', preview: '-12 bond · stay low heat', risk: 'low' },
        ],
      }, 5);
    } else if (!pGang && p.clout >= 20 && otherGangRecruiters.length > 0) {
      const rec = pick(otherGangRecruiters, rng);
      const rGang = state.gangs.find((g) => g.id === rec.gangId);
      if (rGang) {
        push(1.5, {
          id: `auto_crew_pitch_${state.turn}`,
          templateId: 'auto_crew_pitch',
          title: `${rec.name} Slides Over`,
          location: tileLabel,
          category: 'gang',
          body: `${rec.name} from ${rGang.name} noticed how you carry yourself around ${tileLabel} and slid a burner contact card across the hood.`,
          quote: `We got spots open in ${rGang.tag} if you tired of moving solo.`,
          speakerNpcId: rec.id,
          speakerName: rec.name,
          choices: [
            { id: 'connect', label: 'Link Up (+22 bond)', preview: 'Closer to Vouch / Initiation', risk: 'low' },
            { id: 'tip', label: 'Do Quick Favor (+$60)', preview: '+$60 · +8 heat · +8 clout', risk: 'med' },
            { id: 'solo', label: 'Stay Independent', preview: '+4 karma · stay clean', risk: 'low' },
          ],
        }, 7);
      }
    }

    // 4. Detective squeeze when heat is elevated
    if (p.heat >= 38 || p.wantedFugitive) {
      push(2.0, {
        id: `auto_cop_shakedown_${state.turn}`,
        templateId: 'auto_cop_shakedown',
        title: 'Unmarked Sedan Mirrors You',
        location: tileLabel,
        category: 'law',
        body: 'Two plainclothes detectives idle next to the curb, rolling the passenger tint halfway down with a notepad.',
        quote: 'Word on the radio got your name on three corners.',
        speakerName: 'Detective Vance',
        choices: [
          { id: 'grease', label: 'Pay Off Quiet ($110)', preview: '-$110 · -22 heat', risk: 'low' },
          { id: 'lawyer_talk', label: 'Cite Rights & Stay Calm', preview: 'Uses Street Law/Karma', risk: 'med' },
          { id: 'bolt', label: 'Hop the Fence & Bolt', preview: 'Uses car/fitness · heat risk', risk: 'high' },
        ],
      }, 6);
    }

    // 5. Infidelity caught / Partner steps out / Youth kids milestones
    const committed =
      state.npcs.find((n) => n.alive && !n.inPrison && n.married && isNpcInActiveSector(state, n)) ??
      state.npcs.find((n) => n.alive && !n.inPrison && n.engaged && isNpcInActiveSector(state, n)) ??
      (p.partnerNpcId
        ? state.npcs.find((n) => n.alive && !n.inPrison && n.id === p.partnerNpcId && n.group === 'partner' && isNpcInActiveSector(state, n))
        : undefined);
    const sideAffair = committed
      ? state.npcs.find(
          (n) =>
            n.alive &&
            !n.inPrison &&
            isNpcInActiveSector(state, n) &&
            n.id !== committed.id &&
            (n.affairWithPlayer || (n.romance >= 35 && n.group === 'partner'))
        )
      : undefined;

    if (committed && sideAffair && (committed.suspicion ?? 0) >= 35) {
      push(2.6, {
        id: `auto_infidelity_caught_${state.turn}`,
        templateId: 'auto_infidelity_caught',
        title: `${committed.name} Unlocked Your Burner`,
        location: 'Kitchen Counter',
        category: 'social',
        body: `${committed.name} holds your phone glowing with late-night threads from ${sideAffair.name}. Hands are shaking by the sink.`,
        quote: `Don’t lie to my face right now—who the hell is ${sideAffair.name}?`,
        speakerNpcId: committed.id,
        speakerName: committed.name,
        choices: [
          { id: 'confess', label: 'Come Clean & Apologize', preview: '-35 bond · end side affair?', risk: 'med' },
          { id: 'gaslight', label: 'Bluff & Flip Story', preview: 'Clout/Street check · huge blowup if caught', risk: 'high' },
          { id: 'choose_side', label: `Walk Out for ${sideAffair.name}`, preview: 'Breakup / 35% divorce split', risk: 'high' },
        ],
      }, 6);
    } else if (committed && ((committed.bond < 18 && rng() < 0.65) || ((committed.suspicion ?? 0) >= 45 && rng() < 0.5))) {
      push(1.8, {
        id: `auto_partner_cheated_${state.turn}`,
        templateId: 'auto_partner_cheated',
        title: `Caught ${committed.name} Moving Shady`,
        location: tileLabel,
        category: 'social',
        body: `Spotted ${committed.name} laughing outside a parked coupe two streets past midnight with someone unfamiliar.`,
        quote: 'Wait—you wasn’t supposed to come down 4th Street.',
        speakerNpcId: committed.id,
        speakerName: committed.name,
        choices: [
          { id: 'confront_partner', label: 'End It Right There', preview: 'Breakup / divorce · clear air', risk: 'med' },
          { id: 'forgive', label: 'Hash It Out & Stay', preview: '-18 bond · -6 clout · stay together', risk: 'low' },
          { id: 'press_dude', label: 'Check the Passenger', preview: '+10 clout · creates beef rival', risk: 'high' },
        ],
      }, 7);
    }

    const youthKid = state.npcs.find(
      (n) => n.alive && n.isChild && !n.inPrison && isNpcInActiveSector(state, n) && n.age >= 7 && n.age < 18
    );
    if (youthKid) {
      push(1.5, {
        id: `auto_kid_milestone_${state.turn}`,
        templateId: 'auto_kid_milestone',
        title: youthKid.age >= 13 ? `${youthKid.name} Wants Street Money` : `${youthKid.name}'s School Event`,
        location: 'Home',
        category: 'social',
        body:
          youthKid.age >= 13
            ? `${youthKid.name} (${youthKid.age}y) is asking for $45 sneakers money and hinting older kids offered a quick corner run.`
            : `${youthKid.name} (${youthKid.age}y) needs $35 for a school trip and new backpack.`,
        quote: youthKid.age >= 13 ? 'Everybody else already got theirs.' : 'Can you come watch on Friday?',
        speakerNpcId: youthKid.id,
        speakerName: youthKid.name,
        choices: [
          { id: 'provide', label: 'Pay & Mentor ($45)', preview: '-$45 · +20 kid bond · +8 karma', risk: 'low' },
          { id: 'talk_strict', label: 'Sit Down & Lecture', preview: '+8 kid bond · free', risk: 'low' },
          { id: 'brush_off', label: 'Not Right Now', preview: '-12 kid bond · +heat risk if teen', risk: 'med' },
        ],
      }, 7);
    }

    // 6. Classic BitLife moral / street luck dilemma
    push(1.4, {
      id: `auto_street_luck_${state.turn}`,
      templateId: 'auto_street_luck',
      title: 'Dropped Leather Wallet by the Curb',
      location: tileLabel,
      category: 'money',
      body: 'Walking past the bus shelter, you spot a fat bifold bulging with cash and an ID belonging to a retired nurse two blocks over.',
      quote: 'Nobody else saw it hit the concrete.',
      speakerName: 'Street Moment',
      choices: [
        { id: 'return', label: 'Walk It Back to Her Porch', preview: '+16 karma · +$40 reward', risk: 'low' },
        { id: 'keep', label: 'Pocket the $165 Quietly', preview: '+$165 · -14 karma · -4 stress', risk: 'med' },
        { id: 'leave', label: 'Leave It on the Bench', preview: '+2 karma · neutral', risk: 'low' },
      ],
    }, 8);

    /* ---------------- WHOLESOME / POSITIVE SLICE-OF-LIFE EVENTS ---------------- */
    const warmFam = livingFam.filter((n) => n.bond >= -5);
    const homies = activeHomies;

    if (warmFam.length > 0) {
      const fGift = pick(warmFam, rng);
      const giftPool = [
        { item: 'a crisp new pair of sneakers', cash: 75, fresh: 16 },
        { item: 'a clean silver chain & cologne box', cash: 90, fresh: 18 },
        { item: 'a folded envelope with gas & grocery money', cash: 120, fresh: 8 },
        { item: 'a fresh winter jacket right off the rack', cash: 85, fresh: 14 },
      ];
      const gPick = pick(giftPool, rng);
      push(2.4, {
        id: `auto_fam_gift_${state.turn}`,
        templateId: 'auto_fam_gift',
        title: `${fGift.name} Bought You a Gift`,
        location: 'Front Porch',
        category: 'social',
        body: `${fGift.name} (${fGift.role}) pulled up smiling with a retail bag — picked up ${gPick.item} just because they were thinking about you.`,
        quote: 'Don’t even ask what I spent. Just wear it and stay safe.',
        speakerNpcId: fGift.id,
        speakerName: fGift.name,
        choices: [
          {
            id: 'keep_gift',
            label: 'Hug Them & Keep It',
            preview: `+${gPick.fresh} fresh · +22 bond · -14 stress`,
            risk: 'low',
            payload: { fresh: gPick.fresh, cash: gPick.cash },
          },
          { id: 'share_back', label: 'Take Them Out to Eat (-$30)', preview: '-$30 · +30 bond · +12 karma', risk: 'low' },
          {
            id: 'cash_in',
            label: `Ask for Receipt Cash (+$${gPick.cash})`,
            preview: `+$${gPick.cash} · -6 bond`,
            risk: 'low',
            payload: { cash: gPick.cash },
          },
        ],
      }, 5);

      const fDin = pick(warmFam, rng);
      push(2.3, {
        id: `auto_fam_dinner_${state.turn}`,
        templateId: 'auto_fam_dinner',
        title: `Sunday Dinner With ${fDin.name}`,
        location: 'Kitchen Table',
        category: 'social',
        body: `The whole hallway smells like fried chicken, greens, and sweet tea. ${fDin.name} already set your favorite plate out on the table.`,
        quote: 'Pull up a chair before it gets cold — I packed leftovers too.',
        speakerNpcId: fDin.id,
        speakerName: fDin.name,
        choices: [
          { id: 'help_clean', label: 'Eat & Help Clean Up', preview: '+28 food · +22 bond · -18 stress', risk: 'low' },
          { id: 'bring_dessert', label: 'Bring Dessert (-$25)', preview: '+30 bond · +12 karma · +24 food', risk: 'low' },
          { id: 'chill', label: 'Grab a Plate & Watch TV', preview: '+24 food · +14 bond · -14 stress', risk: 'low' },
        ],
      }, 5);

      const fHang = pick(warmFam, rng);
      push(2.1, {
        id: `auto_fam_hangout_${state.turn}`,
        templateId: 'auto_fam_hangout',
        title: `${fHang.name} Wants to Hang Out`,
        location: 'Neighborhood Park',
        category: 'social',
        body: `${fHang.name} texted asking if you’re free to grab iced coffee, walk the greenbelt, and catch up away from street noise.`,
        quote: 'We never just kick it anymore. Come ride shotgun for an hour.',
        speakerNpcId: fHang.id,
        speakerName: fHang.name,
        choices: [
          { id: 'hang', label: 'Spend the Afternoon Together', preview: '+22 bond · -16 stress · +10 fresh', risk: 'low' },
          { id: 'treat', label: 'Pay for Coffee & Lunch (-$25)', preview: '+30 bond · +10 karma · -14 stress', risk: 'low' },
          { id: 'raincheck', label: 'Raincheck Till Next Week', preview: '+4 bond · quick call', risk: 'low' },
        ],
      }, 5);
    }

    if (homies.length > 0) {
      const hHang = pick(homies, rng);
      push(2.5, {
        id: `auto_homie_hangout_${state.turn}`,
        templateId: 'auto_homie_hangout',
        title: `${hHang.name} Texts to Link Up`,
        location: 'Streetball Court',
        category: 'social',
        body: `${hHang.name} hit your phone with two words — "hoop & diner?" The weather’s finally clean and nobody’s looking for static tonight.`,
        quote: 'Pull up to the court, loser buys fries.',
        speakerNpcId: hHang.id,
        speakerName: hHang.name,
        choices: [
          { id: 'hoop', label: 'Pull Up & Run Games', preview: '+20 bond · -16 stress · +8 clout', risk: 'low' },
          { id: 'diner', label: 'Split Late-Night Diner (-$20)', preview: '+26 bond · +24 food · -18 stress', risk: 'low' },
          { id: 'cruising', label: 'Cruise & Blast Music', preview: '+16 bond · -14 stress · +6 fresh', risk: 'low' },
        ],
      }, 4);

      const hGift = pick(homies, rng);
      push(2.1, {
        id: `auto_homie_gift_${state.turn}`,
        templateId: 'auto_homie_gift',
        title: `${hGift.name} Looks Out for You`,
        location: tileLabel,
        category: 'social',
        body: `${hGift.name} swung by with an extra takeout box, a fresh fitted cap, and $45 they owed from last summer — unprompted.`,
        quote: 'You always held it down for me. My turn.',
        speakerNpcId: hGift.id,
        speakerName: hGift.name,
        choices: [
          { id: 'accept', label: 'Appreciate It & Dap Up', preview: '+$45 · +20 food · +20 bond', risk: 'low' },
          { id: 'refuse_cash', label: 'Keep Food, Tell Em Keep Cash', preview: '+28 bond · +10 karma', risk: 'low' },
          { id: 'buy_drinks', label: 'Grab Drinks Next Round (-$20)', preview: '+30 bond · +6 clout · -12 stress', risk: 'low' },
        ],
      }, 6);
    }

    if (committed && committed.bond >= 10 && !sideAffair) {
      push(2.2, {
        id: `auto_partner_date_${state.turn}`,
        templateId: 'auto_partner_date',
        title: `${committed.name} Planned a Surprise Date`,
        location: 'Downtown Lounge',
        category: 'social',
        body: `${committed.name} booked a corner booth, dressed up sharp, and brought a small wrapped box just to celebrate making it through another month together.`,
        quote: 'Put your phone face-down tonight. It’s just us.',
        speakerNpcId: committed.id,
        speakerName: committed.name,
        choices: [
          { id: 'all_out', label: 'Go All Out & Enjoy It', preview: '+28 romance · +22 bond · -22 stress', risk: 'low' },
          { id: 'cozy', label: 'Takeout & Movie Night In', preview: '+22 romance · +18 food · -20 stress', risk: 'low' },
          { id: 'flowers', label: 'Stop for Flowers First (-$35)', preview: '+36 romance · +28 bond · +8 karma', risk: 'low' },
        ],
      }, 5);
    }

    if (state.month === (p.birthMonth ?? 1) && (warmFam.length > 0 || homies.length > 0 || committed)) {
      const host = committed ?? warmFam[0] ?? homies[0];
      push(3.8, {
        id: `auto_birthday_love_${state.turn}`,
        templateId: 'auto_birthday_love',
        title: `Birthday Surprise (${p.ageYears} Years Old!)`,
        location: 'Home',
        category: 'milestone',
        body: `You walked in to balloons on the ceiling, a store-bought cake with your name on it, and everybody dropping cards and envelopes on the counter.`,
        quote: 'Make a real wish this year — you deserve a good one.',
        speakerNpcId: host?.id,
        speakerName: host?.name ?? 'Loved Ones',
        choices: [
          { id: 'family_party', label: 'Celebrate With Everyone', preview: '+$85 gifts · +22 bond · -20 stress', risk: 'low' },
          { id: 'homie_night', label: 'Hit the Town With Crew', preview: '+$45 · +16 clout · -16 stress', risk: 'low' },
          { id: 'chill_day', label: 'Peaceful Day & Good Sleep', preview: '+24 hp · -24 stress · +15 fresh', risk: 'low' },
        ],
      }, 10);
    }

    push(p.karma >= 5 ? 2.2 : 1.5, {
      id: `auto_community_win_${state.turn}`,
      templateId: 'auto_community_win',
      title: 'Block Shows You Love',
      location: tileLabel,
      category: 'life',
      body: 'The barber waved off your fee and the corner store clerk tossed an extra cold drink in your bag — folks around here remember who treats people right.',
      quote: 'Your money’s no good today. Keep doing your thing.',
      speakerName: 'Neighborhood',
      choices: [
        { id: 'thank', label: 'Thank Them & Enjoy the Day', preview: '+24 food · +16 fresh · -14 stress', risk: 'low' },
        { id: 'pay_forward', label: 'Pay Next Kid’s Meal (-$20)', preview: '+18 karma · +10 clout · -10 stress', risk: 'low' },
        { id: 'shoutout', label: 'Shout Them Out on the Block', preview: '+12 clout · +10 karma', risk: 'low' },
      ],
    }, 6);

    push(1.7, {
      id: `auto_good_vibe_day_${state.turn}`,
      templateId: 'auto_good_vibe_day',
      title: 'Everything Hits Green Lights',
      location: tileLabel,
      category: 'money',
      body: 'Found forty-five crumpled inside an old coat pocket, hit a $60 scratch-off at the counter, and caught zero traffic or drama all afternoon.',
      quote: 'Sometimes the city actually lets you breathe.',
      speakerName: 'Good Day',
      choices: [
        { id: 'treat', label: 'Pocket Cash & Unwind', preview: '+$65 · -18 stress · +12 hp', risk: 'low' },
        { id: 'save', label: 'Stash Straight in Bank (+$85)', preview: '+$85 bank · -12 stress', risk: 'low' },
        { id: 'donate', label: 'Tip Local Pantry ($20)', preview: '+$45 · +14 karma · -14 stress', risk: 'low' },
      ],
    }, 6);

    /* ---------------- HIGH-STAKES LIFE-OR-DEATH EVENTS ---------------- */
    const activeVeh = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) : undefined;
    if (activeVeh) {
      push(p.stress >= 60 ? 1.8 : 1.0, {
        id: `auto_car_wreck_${state.turn}`,
        templateId: 'auto_car_wreck',
        title: 'Wrong-Way Headlights on the Bypass',
        location: 'City Bypass',
        category: 'conflict',
        body: `Rain glares across your windshield as a reckless sedan drifts straight into your lane at 65 mph inside your ${activeVeh.name}.`,
        quote: 'Half a second to react.',
        speakerName: 'Road Hazard',
        choices: [
          { id: 'brake_hard', label: 'Slam Brakes & Brace', preview: 'Safest · minor/mod crash risk', risk: 'med' },
          { id: 'swerve_shoulder', label: 'Whip Onto Wet Shoulder', preview: 'Uses low stress · rollover risk', risk: 'high' },
          { id: 'gun_past', label: 'Floor It Around the Gap', preview: '+clout if clean · fatal wreck risk', risk: 'high' },
        ],
      }, 9);
    }

    const anyBloodWar = state.gangs.some(
      (g, i) => g.isActive && state.gangs.slice(i + 1).some((o) => o.isActive && getGangTreatyStatus(g, o.id) === 'blood')
    );
    if (anyBloodWar || state.city.heatLevel >= 58) {
      push(1.4, {
        id: `auto_stray_crossfire_${state.turn}`,
        templateId: 'auto_stray_crossfire',
        title: 'Gunfire Erupts Outside the Bodega',
        location: tileLabel,
        category: 'conflict',
        body: 'Storefront glass shatters behind the snack aisle as two dark coupes trade rapid bursts right across the intersection.',
        quote: 'Everybody hit the tile!',
        speakerName: 'Corner Clerk',
        choices: [
          { id: 'hit_floor', label: 'Drop Flat Behind Cooler', preview: 'Safest cover · low stray risk', risk: 'low' },
          { id: 'bolt_back', label: 'Sprint for Rear Exit', preview: 'Fast escape · exposed hallway risk', risk: 'med' },
          { id: 'peek_shoot', label: 'Peek the Window / Grab Till', preview: '+$120 or +15 clout · lethal risk', risk: 'high' },
        ],
      }, 8);
    }

    push(p.fresh <= 65 || p.cash >= 140 ? 1.3 : 0.8, {
      id: `auto_armed_robbery_${state.turn}`,
      templateId: 'auto_armed_robbery',
      title: 'Cold Steel at the Late-Night ATM',
      location: tileLabel,
      category: 'conflict',
      body: 'A hooded stranger presses a dull barrel straight against your ribs the second the cash tray clicks open.',
      quote: 'Run the pockets and don’t turn around.',
      speakerName: 'Masked Stick-Up',
      choices: [
        { id: 'hand_over', label: 'Hand Over Cash Quietly', preview: 'Lose cash · stay alive', risk: 'low' },
        { id: 'fight_off', label: 'Elbow & Fight Back', preview: 'Strength/carry check · lethal risk', risk: 'high' },
        { id: 'sprint_away', label: 'Drop Card & Bolt', preview: 'Flee check · shot-in-back risk', risk: 'high' },
      ],
    }, 9);

    const hasAddiction = (p.conditions ?? []).some((c) => c.id === 'addiction');
    if (hasAddiction || p.stress >= 70) {
      push(hasAddiction ? 2.1 : 1.1, {
        id: `auto_botched_batch_${state.turn}`,
        templateId: 'auto_botched_batch',
        title: 'Sketchy Back-Booth Offer',
        location: 'After-Hours Spot',
        category: 'life',
        body: 'Someone slides two unmarked pressed pills across the sticky table promising they’ll wipe a whole month of stress out in twenty minutes.',
        quote: 'Strong batch tonight—half the block swore by ’em.',
        speakerName: 'Strip Plug',
        choices: [
          { id: 'walk_away', label: 'Wave It Off & Drink Water', preview: '+10 karma · +2 stress · safe', risk: 'low' },
          { id: 'half_dose', label: 'Take Half to Take Edge Off', preview: '-24 stress · OD/addiction risk', risk: 'med' },
          { id: 'full_send', label: 'Swallow Both Right Now', preview: '-50 stress · severe fatal OD risk', risk: 'high' },
        ],
      }, 9);
    }

    /* ---------------- CITY CRISIS SURVIVAL EVENTS ---------------- */
    const activeCk = state.city.activeCrisis?.kind ?? null;
    if (activeCk === 'blackout') {
      push(4.4, {
        id: `crisis_blk_elev_${state.turn}`,
        templateId: 'crisis_blackout_elevator',
        title: 'Pitch-Black Elevator Trap',
        location: tileLabel,
        category: 'life',
        body: 'The entire grid died between the third and fourth floor of the housing stack. Only red battery exit bulbs glow through the dust.',
        quote: 'Emergency bell just clicks—nobody on dispatch tonight.',
        speakerName: 'Stuck Commuter',
        choices: [
          { id: 'pry', label: 'Pry Doors & Climb Out', preview: 'Street check · +12 clout · scrape risk', risk: 'med' },
          { id: 'wait', label: 'Wait for Backup Generator', preview: '+6 stress · safe', risk: 'low' },
          { id: 'boost_cash', label: 'Crack Lobby Vending Box', preview: '+$95 · +8 heat · -6 karma', risk: 'med' },
        ],
      }, 4);
      push(4.2, {
        id: `crisis_blk_stand_${state.turn}`,
        templateId: 'crisis_blackout_standoff',
        title: 'Candlelight Stoop Standoff',
        location: tileLabel,
        category: 'conflict',
        body: 'Zero streetlights down the corridor—shadows gather along parked cars while silhouettes test apartment doors two buildings over.',
        quote: 'Who down there by the staircase?',
        speakerName: 'Block Watch',
        choices: [
          { id: 'flash_piece', label: 'Rack Iron & Claim the Porch', preview: '+14 clout · +12 heat · brawl risk', risk: 'high' },
          { id: 'share_candles', label: 'Share Flashlights & Water', preview: '+14 karma · -8 stress · -6 chaos', risk: 'low' },
          { id: 'slip_back', label: 'Bolt Deadbolts Inside', preview: 'Safe · zero loss', risk: 'low' },
        ],
      }, 4);
      push(4.0, {
        id: `crisis_blk_gen_${state.turn}`,
        templateId: 'crisis_blackout_generators',
        title: 'Generator Cord Hustle on 6th',
        location: tileLabel,
        category: 'money',
        body: 'Half the fridges on the block are thawing fast while someone drags a loud portable Honda generator down the driveway.',
        quote: 'Twenty bucks an hour for deep-freezer juice.',
        speakerName: 'Porch Mechanic',
        choices: [
          { id: 'sell_cut', label: 'Run Cords & Split Earnings ($40)', preview: '-$40 -> +$155 · +4 business', risk: 'low' },
          { id: 'wire_block', label: 'Splice Streetlight Feeder Free', preview: '+18 clout · +3 tech · +10 chaos', risk: 'high' },
          { id: 'pass', label: 'Keep Fuel Sealed at Home', preview: '-6 stress · calm', risk: 'low' },
        ],
      }, 4);
    } else if (activeCk === 'crackdown') {
      push(4.6, {
        id: `crisis_ck_check_${state.turn}`,
        templateId: 'crisis_crackdown_checkpoint',
        title: 'Martial Taskforce Barricade',
        location: 'Main Arterial',
        category: 'law',
        body: 'Concrete jersey barriers and four cruiser lightbars choke the whole avenue. Troopers are waving sedans into secondary search lanes.',
        quote: 'Hands on the dash. Pop the trunk now.',
        speakerName: 'Taskforce Sergeant',
        choices: [
          { id: 'comply', label: 'Step Out Slow & Show ID', preview: '-6 clout · dangerous if carrying iron', risk: 'med' },
          { id: 'bluff_badge', label: 'Talk Smooth & Flash Clean Paper', preview: 'Street/Biz check · +8 clout · -8 heat', risk: 'med' },
          { id: 'alley_reverse', label: 'Drop Reverse Through Alley', preview: '+10 clout · +18 heat · wreck risk', risk: 'high' },
        ],
      }, 4);
      push(4.0, {
        id: `crisis_ck_war_${state.turn}`,
        templateId: 'crisis_crackdown_warrant',
        title: 'Sweeper Boots in the Hallway',
        location: tileLabel,
        category: 'law',
        body: 'Heavy radio chatter crackles right outside apartment 2B during the midnight sweep—knocking doors without slowing down.',
        quote: 'Taskforce sweep! Step into the corridor!',
        speakerName: 'Hallway Raid',
        choices: [
          { id: 'stash_vent', label: 'Ditch Stash in Laundry Duct', preview: '-14 heat · +6 stress', risk: 'low' },
          { id: 'lawyer_up', label: 'Keep Chain On & Demand Warrant', preview: '+8 clout · -12 heat if Biz >= 15', risk: 'med' },
          { id: 'bolt_roof', label: 'Scale Fire Escape Across Roofs', preview: '+14 clout · +22 heat · fall risk', risk: 'high' },
        ],
      }, 4);
    } else if (activeCk === 'riot') {
      push(4.5, {
        id: `crisis_riot_march_${state.turn}`,
        templateId: 'crisis_riot_march',
        title: 'Overflow March Hits Commercial Strip',
        location: 'Commercial Strip',
        category: 'conflict',
        body: 'Hundreds flood past shuttered pawn shops waving signs and dragging trash bins into barricades as sirens wail three blocks east.',
        quote: 'Ain’t nobody going home tonight!',
        speakerName: 'Street Crowd',
        choices: [
          { id: 'guard_block', label: 'Stand Watch Outside Corner Shops', preview: '+14 clout · +10 karma · -8 chaos', risk: 'med' },
          { id: 'join_surge', label: 'Run With the Storefront Surge', preview: '+$135 · +14 heat · +12 chaos', risk: 'high' },
          { id: 'film_news', label: 'Document & Cut Side Street', preview: '+6 clout · +4 tech · safe', risk: 'low' },
        ],
      }, 4);
      push(4.2, {
        id: `crisis_riot_mol_${state.turn}`,
        templateId: 'crisis_riot_molotov',
        title: 'Bottle Flicker Outside Corner Market',
        location: tileLabel,
        category: 'conflict',
        body: 'A lit rag bottle slams against the rolled steel awning next door, throwing orange sparks across spilled crates.',
        quote: 'Grab a bucket before the whole roof goes!',
        speakerName: 'Shopkeeper',
        choices: [
          { id: 'douse', label: 'Grab Hose & Stamp Flames Out', preview: '+14 karma · +12 clout · -8 chaos', risk: 'med' },
          { id: 'loot_spill', label: 'Swipe Till While Clerk Runs', preview: '+$165 · +18 heat · -12 karma', risk: 'high' },
          { id: 'pull_away', label: 'Pull Elders Clear of Smoke', preview: '+8 karma · safe', risk: 'low' },
        ],
      }, 4);
    } else if (activeCk === 'armageddon') {
      push(5.5, {
        id: `crisis_arma_conv_${state.turn}`,
        templateId: 'crisis_arma_convoy',
        title: 'Three-Way Crossfire at the Overpass',
        location: tileLabel,
        category: 'conflict',
        body: 'Burning barrels light up the whole overpass. Rival pickups block one ramp while national guard trucks sit stalled behind flipped dumpsters.',
        quote: 'Everything on the avenue is wide open—move or get pinned!',
        speakerName: 'Armageddon Dispatch',
        choices: [
          { id: 'broker_cease', label: 'Call Parley Corridor (Clout>=25)', preview: '-20 chaos · -1m Armageddon · +18 clout', risk: 'med' },
          { id: 'ambush_convoy', label: 'Raid Stalled Supply Van', preview: '+$260 · +24 clout · heavy fire risk', risk: 'high' },
          { id: 'hunker_bunker', label: 'Drop Flat Behind Concrete Pier', preview: '-6 stress · survive safely', risk: 'low' },
        ],
      }, 4);
    } else if (activeCk === 'tsunami') {
      push(6.0, {
        id: `crisis_tsunami_${state.turn}`,
        templateId: 'crisis_tsunami_levee',
        title: 'Harbor Seawall Breach',
        location: tileLabel,
        category: 'news',
        body: 'Brackish harbor swell tore past timber bulkheads, surging thigh-deep around storefronts and bobbing shipping containers.',
        quote: 'Hold that sandbag line or the whole lower block washes out!',
        speakerName: 'Dock Foreman',
        choices: [
          { id: 'sandbag_levee', label: 'Stack Sandbags Along Lower Wall', preview: '+16 karma · +12 clout · -10 chaos', risk: 'low' },
          { id: 'dive_crates', label: 'Hook Sealed Cargo From Current', preview: '+$210 · flood hit risk', risk: 'high' },
          { id: 'haul_elders', label: 'Lift Neighbors Onto High Stoops', preview: '+18 karma · +8 clout', risk: 'low' },
        ],
      }, 2);
    } else if (activeCk === 'zombie') {
      push(6.0, {
        id: `crisis_zombie_${state.turn}`,
        templateId: 'crisis_zombie_bitten',
        title: 'Biting Pack Cornered Your Block',
        location: tileLabel,
        category: 'conflict',
        body: 'Pale sprinters spilled out of the side alley banging on rolled shutters while trapped neighbors waved from second-floor blinds.',
        quote: 'Do NOT step outside empty-handed—they move twice as fast in the dark!',
        speakerName: 'Rooftop Lookout',
        choices: [
          { id: 'clear_lane', label: 'Sweep Corridor With Carry Iron', preview: '+$145 · +20 clout · armed bonus', risk: 'med' },
          { id: 'barricade_clinic', label: 'Bolt Steel Gate & Grab Meds', preview: '+16 karma · +14 hp', risk: 'low' },
          { id: 'roof_sprint', label: 'Cut Across Gravel Roofs', preview: '-6 stress · risk without gun', risk: 'med' },
        ],
      }, 2);
    } else if (activeCk === 'quake') {
      push(6.0, {
        id: `crisis_quake_${state.turn}`,
        templateId: 'crisis_quake_collapse',
        title: 'Collapsed Pawnshop Aftershock',
        location: tileLabel,
        category: 'news',
        body: 'A 6.4 jolt split concrete lintels over Goldline Pawn—exposing a sprung vault door while a clerk yells beneath fallen shelving.',
        quote: 'Dust is pouring out the rafters—grab the jack or grab the cash!',
        speakerName: 'Street Paramedic',
        choices: [
          { id: 'pry_vault', label: 'Pry Jammed Vault Latch Open', preview: '+$240 · +14 clout · aftershock risk', risk: 'high' },
          { id: 'dig_clerk', label: 'Heave Shelving Off Clerk', preview: '+18 karma · +10 clout · -10 chaos', risk: 'low' },
          { id: 'brace_beam', label: 'Shore Door Frame & Step Clear', preview: '+6 biz · safe', risk: 'low' },
        ],
      }, 2);
    } else if (activeCk === 'solar_emp') {
      push(6.0, {
        id: `crisis_emp_${state.turn}`,
        templateId: 'crisis_emp_faraday',
        title: 'Faraday Basement Exchange',
        location: tileLabel,
        category: 'money',
        body: 'Every digital register and ATM on the avenue is dead black, but an old mechanic down in a copper-lined basement is running cash swaps on hand-crank power.',
        quote: 'Chips fried to dust upstairs—paper bills and analog radios own tonight.',
        speakerName: 'Grid Mechanic',
        choices: [
          { id: 'cash_swap', label: 'Broker Cash & Generator Parts', preview: '+$185 · +6 business', risk: 'low' },
          { id: 'burn_radios', label: 'Move Analog Walkies to Crews', preview: '+16 clout · +10 tech · +8 heat', risk: 'med' },
          { id: 'share_cells', label: 'Pass Spare Batteries to Elders', preview: '+14 karma · -8 stress', risk: 'low' },
        ],
      }, 2);
    } else if (activeCk === 'asteroid') {
      push(7.5, {
        id: `crisis_asteroid_${state.turn}`,
        templateId: 'crisis_asteroid_final',
        title: 'Skyfire Vigil Under the Comet',
        location: tileLabel,
        category: 'news',
        body: 'The orange comet tail stretches halfway across the sky, turning brick alleys twilight-amber while sirens go quiet and blocks gather on rooftops.',
        quote: 'Whatever time is left on the clock—spend it right.',
        speakerName: 'Block Elder',
        choices: [
          { id: 'rooftop_vigil', label: 'Lead Final Rooftop Block Vigil', preview: '-25 stress · +22 karma · +20 clout', risk: 'low' },
          { id: 'crack_vaults', label: 'Raid Deserted Downtown Vaults', preview: '+$600 · +30 clout', risk: 'med' },
          { id: 'hold_family', label: 'Keep Family & Crew Close Tonight', preview: '-30 stress · +25 bond', risk: 'low' },
        ],
      }, 1);
    }

    /* ---------------- PARODY / HOMAGE EVENTS ---------------- */
    // 1. New Jack City
    push(1.35, {
      id: `njc_brickhouse_${state.turn}`,
      templateId: 'njc_brickhouse',
      title: 'The Brickhouse Tenement Fortification',
      location: 'Brickhouse Court',
      category: 'gang',
      body: 'Steel hall doors and lookouts with walkie-talkies turned an entire four-story housing stack into a fortified cash machine.',
      quote: 'Rock-solid cash flow—and the Feds still don’t know which mailbox holds the books.',
      speakerName: 'Hallway Runner',
      choices: [
        { id: 'tax_lobby', label: 'Muscle Lobby Tribute Cut', preview: '+$160 · +16 clout · +18 heat', risk: 'high' },
        { id: 'tip_taskforce', label: 'Slide Blueprints to Taskforce', preview: '+$90 · -14 heat · rival gang slips', risk: 'med' },
        { id: 'walk_past', label: 'Keep Boots Off That Stairwell', preview: '+4 karma · clean hands', risk: 'low' },
      ],
    }, 9);

    if (hasFirearm && (Boolean(p.gangId) || p.heat >= 25)) {
      push(1.2, {
        id: `njc_keepers_${state.turn}`,
        templateId: 'njc_keepers',
        title: 'Am I My Brother’s Keeper?',
        location: 'Penthouse Balcony',
        category: 'social',
        body: 'Counted bills cover a glass coffee table while your paranoid lieutenant keeps one hand buried inside his shearling pocket.',
        quote: 'Funny how numbers come up short every time sirens pass downstairs.',
        speakerName: 'Tight Lieutenant',
        choices: [
          { id: 'talk_down', label: 'Lay Piece on Table & Split Fair', preview: '+$140 · +14 clout · -8 stress', risk: 'low' },
          { id: 'draw_first', label: 'Draw Before He Finishes Speaking', preview: '+22 clout · +24 heat · shootout risk', risk: 'high' },
          { id: 'back_out', label: 'Back Through Glass Doors Quiet', preview: '-6 clout · walk out alive', risk: 'low' },
        ],
      }, 10);
    }

    // 2. Boyz n the Hood
    push(1.4, {
      id: `bnth_lecture_${state.turn}`,
      templateId: 'bnth_lecture',
      title: 'Corner Lecture Under the Billboard',
      location: tileLabel,
      category: 'life',
      body: 'A razor-sharp old head leaning on an El Camino points past the liquor store sign—explaining redlining, deed sharks, and why buying your own block changes the whole equation.',
      quote: 'They want you burning each other out so the bank buys four lots for the price of one.',
      speakerName: 'Old Head Pops',
      choices: [
        { id: 'listen_up', label: 'Hear Him Out & Take Notes', preview: '+6 biz · +10 karma · 15% off next property', risk: 'low' },
        { id: 'buy_lunch', label: 'Buy Him a Hot Plate ($20)', preview: '-$20 · +14 karma · +8 street · 15% deed off', risk: 'low' },
        { id: 'brush_off', label: 'Nod Quick & Keep Moving', preview: '+8 clout · -4 karma', risk: 'low' },
      ],
    }, 8);

    if (activeHomies.length > 0) {
      push(1.3, {
        id: `bnth_burger_${state.turn}`,
        templateId: 'bnth_burger',
        title: 'Midnight Burger-Stand Shoulder Bump',
        location: 'Crenshaw Burger Stand',
        category: 'conflict',
        body: 'Under sodium parking-lot lights, your hot-headed homie locks eyes with three guys stepping toward a trunk full of chrome after a tray bump.',
        quote: 'Stop the car—let me out right here!',
        speakerName: 'Heated Homie',
        choices: [
          { id: 'pull_homie', label: 'Grab Collar & Pull Him Back Inside', preview: '-4 clout · +14 karma · saves lives', risk: 'low' },
          { id: 'step_out', label: 'Step to the Trunk Yourself', preview: '+18 clout · +18 heat · ambush risk', risk: 'high' },
          { id: 'peel_fast', label: 'Slam Drive & Spin Tires Out', preview: '-8 stress · +6 heat', risk: 'med' },
        ],
      }, 8);
    }

    push(1.15, {
      id: `bnth_scout_${state.turn}`,
      templateId: 'bnth_scout',
      title: 'Clean Ticket Out the Neighborhood',
      location: 'Community Desk',
      category: 'life',
      body: 'A faded acceptance flyer and clean community fellowship packet sit beside your apartment keys—demanding real hours and ditching late corners.',
      quote: 'Everybody talks about leaving. Hard part is walking past the porch.',
      speakerName: 'Program Advisor',
      choices: [
        { id: 'night_prep', label: 'Lock In Study & Paperwork ($35)', preview: '-$35 · +8 biz · +6 tech · +10 karma', risk: 'low' },
        { id: 'burn_flyer', label: 'Stay True to Your Own Block', preview: '+14 clout · +4 street', risk: 'low' },
        { id: 'stash_card', label: 'Tuck Contact Card in Wallet', preview: '+4 karma · -4 stress', risk: 'low' },
      ],
    }, 10);

    // 3. They Cloned Tyrone
    push(state.city.timeOfDay === 'night' || activeCk === 'blackout' ? 2.1 : 1.1, {
      id: `tct_elevator_${state.turn}`,
      templateId: 'tct_elevator',
      title: 'Freight Hatch Under the Chicken Spot',
      location: '24h Fried Chicken',
      category: 'money',
      body: 'Behind the walk-in fryer sits an unlabelled freight elevator humming three stories down into fluorescent labs, grape-flavored drums, and stacks of neighborhood folders.',
      quote: 'Why they got everybody on this block indexed by haircut and corner?',
      speakerName: 'Sharp Accomplice',
      choices: [
        { id: 'copy_ledger', label: 'Snap Cloning Ledgers for Hush $$', preview: '+$210 · +6 tech · +14 heat', risk: 'med' },
        { id: 'grab_vault', label: 'Raid "Extra-Crispy" Cash Drawer', preview: '+$150 · +12 stress · +10 chaos', risk: 'med' },
        { id: 'slam_hatch', label: 'Drop Freight Door & Dip Upstairs', preview: '+6 karma · -4 stress', risk: 'low' },
      ],
    }, 9);

    push(state.city.timeOfDay === 'night' || activeCk === 'blackout' ? 1.85 : 1.0, {
      id: `tct_broadcast_${state.turn}`,
      templateId: 'tct_broadcast',
      title: 'Eerie Synchronized Block Jingle',
      location: tileLabel,
      category: 'life',
      body: 'Even though half the streetlights are flickering, six neighbors across the crosswalk stop mid-sentence humming the exact same eerie soda commercial jingle.',
      quote: 'Tell me you hear that frequency buzzing off the transformer pole.',
      speakerName: 'Corner Regular',
      choices: [
        { id: 'trace_signal', label: 'Trace Rooftop Repeater Box', preview: '+8 tech · +$110 · +8 chaos', risk: 'med' },
        { id: 'smash_speaker', label: 'Crowbar Utility Pole Speaker', preview: '+12 clout · +12 heat · -8 chaos', risk: 'med' },
        { id: 'headphones_in', label: 'Blast Own Headphones & Walk', preview: '-8 stress · safe', risk: 'low' },
      ],
    }, 10);

    // 4. GTA: San Andreas
    push(1.35, {
      id: `gtasa_train_${state.turn}`,
      templateId: 'gtasa_train',
      title: 'Catch the Damn Freight Train',
      location: 'Freight Ditch Tracks',
      category: 'conflict',
      body: 'Four rival shooters crouch atop a rolling boxcar clicking off gravel sparks as your loudmouth partner screams from the back seat to stay tight along the ridge.',
      quote: 'All you had to do was follow the damn train down the embankment!',
      speakerName: 'Impatient Rider',
      choices: [
        { id: 'gun_bike', label: 'Pin Throttle Along Upper Ridge', preview: '+$220 · +20 clout · +16 heat · crash risk', risk: 'high' },
        { id: 'take_tunnel', label: 'Cut Underpass to Switchyard', preview: '+$135 · +10 clout · +8 heat', risk: 'med' },
        { id: 'abandon_chase', label: 'Brake Clear Before Signal Gate', preview: '-6 clout · keep bike clean', risk: 'low' },
      ],
    }, 9);

    if (Boolean(p.gangId) || p.heat >= 20) {
      push(1.3, {
        id: `gtasa_drivethru_${state.turn}`,
        templateId: 'gtasa_drivethru',
        title: 'Ten-Item Drive-Thru Ambush',
        location: 'Cluckin Drive-Thru',
        category: 'conflict',
        body: 'Right as your passenger rattles off two Number 9s, a Number 9 large, and extra dip, a rival four-door screeches sideways across the drive-thru exit.',
        quote: 'Finish reading my order—they blocking the speaker box!',
        speakerName: 'Hungry Partner',
        choices: [
          { id: 'return_fire', label: 'Lean Out Window Covering the Tray', preview: '+$95 · +18 clout · +20 heat · shootout risk', risk: 'high' },
          { id: 'floor_coupe', label: 'Hop Curb Over Shrubs Mid-Order', preview: '+8 clout · +8 heat · scrape risk', risk: 'med' },
          { id: 'duck_dash', label: 'Snatch the Bag & Bolt Alley', preview: '+22 food · +6 stress', risk: 'low' },
        ],
      }, 9);
    }

    push(1.25, {
      id: `gtasa_green_coupe_${state.turn}`,
      templateId: 'gtasa_green_coupe',
      title: 'Dusty Green Coupe & Officer Pendelton',
      location: 'Underpass Alley',
      category: 'law',
      body: 'A dirty precinct squad leader drops a black cassette on your hood linking half the taskforce to a dusty green coupe spotted on an old block hit.',
      quote: 'Walk smart, keep quiet, or the whole district lights up by Friday.',
      speakerName: 'Officer Pendelton',
      choices: [
        { id: 'leak_tape', label: 'Leak Tape Straight to City Radio', preview: '+25 clout · +34 chaos · sparks RIOTS!', risk: 'high' },
        { id: 'take_hush', label: 'Pocket $240 Hush & Burn Reel', preview: '+$240 · -14 karma · -12 heat', risk: 'med' },
        { id: 'stomp_tape', label: 'Crush Tape Under Heel & Leave', preview: '+6 karma · zero heat', risk: 'low' },
      ],
    }, 10);

    if (Boolean(p.gangId) && (Boolean(homeTile?.isCulDeSac) || homeTile?.zone === 'suburbs' || activeCk === 'armageddon' || activeCk === 'riot')) {
      push(activeCk === 'armageddon' || activeCk === 'riot' ? 2.4 : 1.15, {
        id: `gtasa_culdesac_${state.turn}`,
        templateId: 'gtasa_culdesac',
        title: 'Hold the Cul-de-Sac Circle',
        location: 'Home Circle',
        category: 'gang',
        body: 'Headlights flood the dead-end circle from two sides while neighbors lock porch gates and rival colors creep past the palm trees.',
        quote: 'Circle stays ours—nobody stepping past the hydrant tonight.',
        speakerName: 'Circle Captain',
        choices: [
          { id: 'hold_circle', label: 'Hold Front Porch Line Together', preview: '+26 clout · +$180 · +18 heat · combat risk', risk: 'high' },
          { id: 'flank_alley', label: 'Cut Side Fences to Break Flank', preview: '+16 clout · +12 heat · med risk', risk: 'med' },
          { id: 'evac_elders', label: 'Get Elders Inside First', preview: '+16 karma · +10 clout · -6 chaos', risk: 'low' },
        ],
      }, 8);
    }
  }

  if (candidates.length === 0) return null;
  const totalW = candidates.reduce((s, c) => s + c.weight, 0);
  let roll = rng() * totalW;
  let picked = candidates[0].evt;
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) {
      picked = c.evt;
      break;
    }
  }
  state.eventCooldowns[picked.templateId] = state.turn;
  return picked;
}

/* ============================================================================
   RESOLVE AUTO-PROGRESSION DRAMA CHOICES
   ============================================================================ */

export function resolveWorldDramaChoice(
  next: GameState,
  evt: PendingEvent,
  choiceId: string,
  rng: () => number,
  deltas: StatDelta[]
): string | null {
  const p = next.player;
  const sp = evt.speakerNpcId ? next.npcs.find((n) => n.id === evt.speakerNpcId) : undefined;
  const carry = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;

  switch (evt.templateId) {
    case 'auto_prison_shakedown': {
      const pr = next.prison;
      if (!pr) return 'Cell doors rattled shut.';
      if (choiceId === 'hide') {
        const caughtOdds = pr.gangId === 'east_pod' ? 0.2 : 0.42;
        if (hasPrisonShank(p, pr) && rng() < caughtOdds) {
          pr.hasShank = false;
          stripPrisonShanks(p);
          pr.solitaryMonths = Math.max(pr.solitaryMonths, 2);
          pr.goodBehavior = clamp(pr.goodBehavior - 20, 0, 100);
          deltas.push({ label: 'shank seized', tone: 'neg' }, { label: '2m solitary', tone: 'heat' });
          return 'Guards popped the air vent grille and dragged you down to Solitary.';
        }
        pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
        deltas.push({ label: '+4 behavior', tone: 'pos' });
        return pr.gangId === 'east_pod'
          ? 'East Pod lookouts tipped the sweep early—stashed cleanly before boots hit the door.'
          : 'Walked out clean while guards shook down the row.';
      }
      if (choiceId === 'bribe') {
        const pay = Math.min(pr.commissaryBalance, 20);
        pr.commissaryBalance -= pay;
        deltas.push({ label: `-$${pay} comm`, tone: 'neg' }, { label: 'skipped cell', tone: 'pos' });
        return 'Slid coffee packs to the tier officer; he glanced inside and moved to the next bunk.';
      }
      pr.goodBehavior = clamp(pr.goodBehavior + 8, 0, 100);
      deltas.push({ label: '+8 behavior', tone: 'pos' });
      return 'Stood facing the wall calmly until count cleared.';
    }

    case 'auto_prison_yard': {
      const pr = next.prison;
      if (!pr) return 'Whistle blew across the yard.';
      if (choiceId === 'pay') {
        const pay = Math.min(pr.commissaryBalance, 15);
        pr.commissaryBalance -= pay;
        p.stress = clamp(p.stress + 6, 0, 100);
        deltas.push({ label: `-$${pay} comm`, tone: 'neg' });
        return 'Tossed three soup packs on the bench and walked back toward the bleachers.';
      }
      if (choiceId === 'stand') {
        const perc = getPerceptionBonus(p);
        const yardBonus = pr.gangId === 'south_yard' ? 0.18 : 0;
        const win = rng() < clamp(0.48 + perc.fightBonus + yardBonus + (hasPrisonShank(p, pr) ? 0.2 : 0), 0.2, 0.9);
        if (win) {
          p.clout += 14;
          p.hp = clamp(p.hp - 10, 1, p.maxHp);
          pr.goodBehavior = clamp(pr.goodBehavior - 10, 0, 100);
          deltas.push({ label: '+14 clout', tone: 'gold' }, { label: '-10 hp', tone: 'neg' });
          return 'Dropped the biggest loudmouth right by the weight rack before yard whistles blew.';
        }
        p.hp = clamp(p.hp - 22, 1, p.maxHp);
        pr.solitaryMonths = 1;
        if (!p.injuries) p.injuries = [];
        if (rng() < 0.4) p.injuries.push(createInjury('fight', rng));
        deltas.push({ label: '-22 hp', tone: 'neg' }, { label: '1m solitary', tone: 'heat' });
        return 'Ate two heavy shots under the bleachers and caught a week in the box.';
      }
      if (pr.gangId !== 'none') {
        p.clout += 8;
        deltas.push({ label: '+8 clout', tone: 'purple' });
        return 'Two yard homies stepped straight off the handball wall—nobody touched a dime.';
      }
      p.clout += 3;
      deltas.push({ label: '+3 clout', tone: 'bone' });
      return 'Kept eye contact level and walked away without blinking.';
    }

    case 'auto_prison_cellmate': {
      const pr = next.prison;
      if (!pr) return 'Lights dimmed across Pod B.';
      const mate = getCellmateNpc(next);
      if (choiceId === 'hold') {
        if (rng() < 0.25) {
          pr.goodBehavior = clamp(pr.goodBehavior - 12, 0, 100);
          pr.cellmateBond = clamp(pr.cellmateBond + 14, -100, 100);
          if (mate) mate.bond = clamp(mate.bond + 14, -100, 100);
          deltas.push({ label: '-12 behavior', tone: 'heat' }, { label: '+14 mate bond', tone: 'pos' });
          return 'Caught a minor write-up during laundry swap, though your cellmate swore loyalty.';
        }
        pr.cellmateBond = clamp(pr.cellmateBond + 22, -100, 100);
        if (mate) mate.bond = clamp(mate.bond + 22, -100, 100);
        pr.commissaryBalance += 18;
        deltas.push({ label: '+22 mate bond', tone: 'pos' }, { label: '+$18 comm', tone: 'pos' });
        return `${pr.cellmateName} slipped eighteen commissary credits onto your sheet by Friday.`;
      }
      if (choiceId === 'share') {
        p.food = clamp(p.food + 14, 0, 100);
        pr.cellmateBond = clamp(pr.cellmateBond + 10, -100, 100);
        if (mate) mate.bond = clamp(mate.bond + 10, -100, 100);
        deltas.push({ label: '+14 food', tone: 'pos' }, { label: '+10 mate bond', tone: 'pos' });
        return 'Mixed crushed chips and noodles in a hot cup while talking outside plans.';
      }
      pr.cellmateBond = clamp(pr.cellmateBond - 10, -100, 100);
      if (mate) mate.bond = clamp(mate.bond - 10, -100, 100);
      pr.goodBehavior = clamp(pr.goodBehavior + 6, 0, 100);
      deltas.push({ label: '+6 behavior', tone: 'pos' });
      return 'Kept your mattress spotless and stayed off the CO radar.';
    }

    case 'auto_prison_visit': {
      const pr = next.prison;
      if (!pr) return 'Visitation ended cleanly.';
      if (choiceId === 'books') {
        pr.commissaryBalance += 35;
        if (sp) sp.bond = clamp(sp.bond + 16, -100, 100);
        deltas.push({ label: '+$35 comm', tone: 'pos' }, { label: '+16 bond', tone: 'pos' });
        return `${sp?.name ?? 'Family'} dropped thirty-five straight onto your commissary books.`;
      }
      p.clout += 4;
      p.stress = clamp(p.stress - 10, 0, 100);
      if (sp) sp.bond = clamp(sp.bond + 8, -100, 100);
      deltas.push({ label: '-10 stress', tone: 'pos' }, { label: '+4 clout', tone: 'gold' });
      return 'Hearing outside updates over the glass booth eased a month of cabin fever.';
    }

    case 'auto_fam_favor': {
      if (choiceId.startsWith('pay_')) {
        const reqAmt = Number(choiceId.split('_')[1]) || 75;
        const paid = Math.min(p.cash + p.bank, reqAmt);
        const fromCash = Math.min(p.cash, paid);
        p.cash -= fromCash;
        p.bank -= paid - fromCash;
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        if (sp) sp.bond = clamp(sp.bond + 22, -100, 100);
        deltas.push({ label: `-$${paid}`, tone: 'neg' }, { label: '+22 bond', tone: 'pos' }, { label: '+10 karma', tone: 'blue' });
        return `${sp?.name ?? 'Family'} hugged you tight on the stoop after you covered the $${paid} pinch.`;
      }
      if (choiceId === 'lunch') {
        const paid = Math.min(p.cash, 30);
        p.cash -= paid;
        p.karma = clamp((p.karma ?? 0) + 5, -100, 100);
        if (sp) sp.bond = clamp(sp.bond + 12, -100, 100);
        deltas.push({ label: `-$${paid}`, tone: 'neg' }, { label: '+12 bond', tone: 'pos' });
        return 'Brought two full grocery bags up the stairs so the kitchen stayed stocked.';
      }
      if (sp) sp.bond = clamp(sp.bond - 14, -100, 100);
      deltas.push({ label: '-14 bond', tone: 'neg' });
      return `${sp?.name ?? 'They'} nodded slowly and walked back down to the bus stop.`;
    }

    case 'auto_fam_clash': {
      if (choiceId === 'listen') {
        p.heat = clamp(p.heat - 8, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
        if (sp) sp.bond = clamp(sp.bond + 14, -100, 100);
        deltas.push({ label: '+14 bond', tone: 'pos' }, { label: '-8 heat', tone: 'pos' });
        return 'Sat down calmly and promised to keep drama away from the front yard.';
      }
      if (choiceId === 'brush') {
        if (sp) sp.bond = clamp(sp.bond - 12, -100, 100);
        p.clout += 6;
        deltas.push({ label: '-12 bond', tone: 'neg' }, { label: '+6 clout', tone: 'gold' });
        return 'Slammed the screen door behind you and headed back out toward Commercial.';
      }
      if (choiceId === 'accept') {
        p.cash += 50;
        p.food = clamp(p.food + 24, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 14, -100, 100);
        deltas.push({ label: '+$50', tone: 'pos' }, { label: '+24 food', tone: 'pos' });
        return 'Ate a hot home-cooked plate and tucked fifty clean bills into your pocket.';
      }
      p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
      if (sp) sp.bond = clamp(sp.bond + 18, -100, 100);
      deltas.push({ label: '+18 bond', tone: 'pos' }, { label: '+10 karma', tone: 'blue' });
      return 'Pushed the cash gently back across the table—respect went through the roof.';
    }

    case 'auto_rival_confront': {
      const perc = getPerceptionBonus(p);
      const isBlood = sp?.grudge === 'blood';
      if (choiceId === 'fade') {
        const wepMod = carry ? Math.min(0.28, carry.damage * 0.005) : 0;
        if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
        if (carry) carry.durability = clamp(carry.durability - 7, 0, 100);
        const win = rng() < clamp((isBlood ? 0.36 : 0.44) + perc.fightBonus + wepMod + p.clout * 0.0018, 0.16, 0.88);
        if (win) {
          const take = 45 + Math.floor(rng() * 55);
          p.cash += take;
          p.clout += 18;
          p.heat = clamp(p.heat + 14, 0, 100);
          p.hp = clamp(p.hp - (isBlood ? 15 : 9), 1, p.maxHp);
          if (sp) {
            sp.bruises = Math.min(3, sp.bruises + 2);
            bumpGrudge(sp, 22);
          }
          deltas.push({ label: `+$${take}`, tone: 'pos' }, { label: '+18 clout', tone: 'gold' }, { label: '+14 heat', tone: 'heat' });
          return `Dropped ${sp?.name ?? 'the rival'} clean on concrete before onlookers pulled phones out.`;
        }
        const dmg = (isBlood ? 28 : 20) + Math.floor(rng() * 14);
        const stolen = Math.min(p.cash, 35 + Math.floor(rng() * 65));
        p.cash -= stolen;
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 2);
        if (p.hp < 60 && p.scars < 3) p.scars += 1;
        p.heat = clamp(p.heat + 12, 0, 100);
        if (!p.injuries) p.injuries = [];
        if (rng() < 0.6) {
          const inj = createInjury('fight', rng);
          p.injuries.push(inj);
          deltas.push({ label: inj.label, tone: 'neg' });
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, ...(stolen > 0 ? [{ label: `-$${stolen}`, tone: 'neg' as const }] : []), { label: '+12 heat', tone: 'heat' });
        return `${sp?.name ?? 'Your rival'} got the better of you on the pavement and ran your pockets before sirens neared.`;
      }
      if (choiceId === 'tax') {
        const fee = isBlood ? 90 : 50;
        const pay = Math.min(p.cash, fee);
        p.cash -= pay;
        p.clout = Math.max(0, p.clout - (isBlood ? 8 : 4));
        if (isBlood && rng() < 0.45) {
          const dmg = 16 + Math.floor(rng() * 12);
          p.hp = clamp(p.hp - dmg, 0, p.maxHp);
          p.bruises = Math.min(3, p.bruises + 1);
          deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: `-${dmg} hp`, tone: 'neg' });
          return `${sp?.name ?? 'They'} took your $${pay} and still cracked your jaw across the hood as a reminder.`;
        }
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-4 clout', tone: 'neutral' });
        return `Slid $${pay} across to keep from getting stomped out on the strip.`;
      }
      if (isBlood && rng() < 0.68) {
        const dmg = 22 + Math.floor(rng() * 12);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 2);
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'blood ambush', tone: 'heat' });
        return `No talk with blood beef—${sp?.name ?? 'they'} swung straight mid-sentence and left you bleeding by the curb.`;
      }
      const talkScore = p.clout + (p.karma ?? 0) * 0.5 + (p.skills?.law ?? 0);
      if (talkScore >= 36 || rng() < 0.42) {
        if (sp) {
          sp.grudgeScore = Math.max(0, sp.grudgeScore - 18);
          sp.grudge = sp.grudgeScore >= 75 ? 'blood' : sp.grudgeScore >= 42 ? 'beef' : sp.grudgeScore >= 16 ? 'tension' : 'none';
        }
        p.clout += 6;
        deltas.push({ label: 'beef cooled', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
        return 'Talked it out cold behind the corner market and lowered the temperature.';
      }
      p.stress = clamp(p.stress + 14, 0, 100);
      deltas.push({ label: '+14 stress', tone: 'neutral' });
      return 'Talk went nowhere—both sides backed off glaring hard.';
    }

    case 'auto_rival_setup': {
      const perc = getPerceptionBonus(p);
      if (choiceId === 'shoot_out') {
        const hasGun = Boolean(carry && carry.ammo > 0);
        if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
        if (carry) carry.durability = clamp(carry.durability - 10, 0, 100);
        const escapeOk = rng() < clamp(0.32 + (hasGun ? 0.3 : 0) + perc.fightBonus, 0.15, 0.8);
        p.heat = clamp(p.heat + 22, 0, 100);
        if (escapeOk) {
          p.hp = clamp(p.hp - 16, 0, p.maxHp);
          p.clout += 14;
          deltas.push({ label: '-16 hp', tone: 'neg' }, { label: '+14 clout', tone: 'gold' }, { label: '+22 heat', tone: 'heat' });
          return 'Fought your way past the alley gate while flashlights swept concrete behind you.';
        }
        const dmg = 30 + Math.floor(rng() * 14);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 2);
        if (p.scars < 3) p.scars += 1;
        if (!p.injuries) p.injuries = [];
        const inj = createInjury('ambush', rng);
        p.injuries.push(inj);
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: inj.label, tone: 'neg' }, { label: '+22 heat', tone: 'heat' });
        return `${sp?.name ?? 'Your rival'}'s shooters clipped your shoulder as you scrambled over the chain-link fence.`;
      }
      if (choiceId === 'ditch_gear') {
        const dropCash = Math.min(p.cash, 65);
        p.cash -= dropCash;
        if (carry && carry.illegal) {
          const wName = carry.name;
          p.weapons = p.weapons.filter((w) => w.id !== carry.id);
          p.carryWeaponId = null;
          deltas.push({ label: `ditched ${wName}`, tone: 'neg' });
        }
        p.heat = clamp(p.heat + 10, 0, 100);
        deltas.push({ label: `-$${dropCash}`, tone: 'neg' }, { label: '+10 heat', tone: 'heat' });
        return 'Tossed dead weight under a parked delivery van and slipped out through the laundromat back door.';
      }
      // surrender_cops -> immediate heavy court trial or arrest squeeze
      p.heat = clamp(p.heat + 26, 0, 100);
      next.city.policeSweepActive = true;
      if (!next.pendingTrial) {
        const built = buildTrialFromCrimes(next, rng, { idPrefix: 'tr_setup', sting: true, carryWep: carry });
        next.pendingTrial = {
          id: built.id,
          charge: built.charge,
          severity: built.severity,
          evidence: built.evidence,
          bailAmount: built.bailAmount,
          baseMonths: built.baseMonths,
          weaponFoundName: built.weaponFoundName,
        };
      }
      deltas.push({ label: 'set up: court trial', tone: 'heat' }, { label: '+26 heat', tone: 'heat' });
      return `Detectives thanked ${sp?.name ?? 'an anonymous caller'} over the radio as cuffs clicked onto your wrists.`;
    }

    case 'auto_gang_war_hit': {
      const perc = getPerceptionBonus(p);
      if (choiceId === 'fire_back') {
        const loaded = Boolean(carry && carry.kind !== 'melee' && carry.ammo > 0);
        if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
        if (carry) carry.durability = clamp(carry.durability - 10, 0, 100);
        p.heat = clamp(p.heat + 20, 0, 100);
        if (loaded && rng() < clamp(0.55 + perc.fightBonus, 0.25, 0.85)) {
          p.clout += 20;
          p.hp = clamp(p.hp - 12, 0, p.maxHp);
          if (sp) sp.bruises = Math.min(3, sp.bruises + 2);
          deltas.push({ label: '+20 clout', tone: 'gold' }, { label: '-12 hp', tone: 'neg' }, { label: '+20 heat', tone: 'heat' });
          return `Shattered the sedan's back glass with your ${carry!.name} and chased them down the avenue.`;
        }
        const dmg = loaded ? 28 : 36 + Math.floor(rng() * 14);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        if (p.scars < 3) p.scars += 1;
        if (!p.injuries) p.injuries = [];
        const inj = createInjury('ambush', rng);
        p.injuries.push(inj);
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: inj.label, tone: 'neg' }, { label: '+20 heat', tone: 'heat' });
        return loaded
          ? 'Your shots went wide in the dark while muzzle flashes tore through the storefront glass behind you.'
          : 'You reached for empty air with no loaded piece—caught heavy gunfire before hitting the floor.';
      }
      if (choiceId === 'dive_cover') {
        const dmg = (perc.limp ? 24 : 14) + Math.floor(rng() * 12);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 2);
        p.stress = clamp(p.stress + 14, 0, 100);
        if (rng() < 0.45) {
          if (!p.injuries) p.injuries = [];
          const inj = createInjury('ambush', rng);
          p.injuries.push(inj);
          deltas.push({ label: inj.label, tone: 'neg' });
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: '+14 stress', tone: 'neutral' });
        return 'Brick dust exploded above your head as you rolled tight behind the concrete planter.';
      }
      if (rng() < (p.hasCar ? 0.55 : 0.34)) {
        p.stress = clamp(p.stress + 12, 0, 100);
        deltas.push({ label: 'narrow escape', tone: 'pos' }, { label: '+12 stress', tone: 'neutral' });
        return 'Sprinted blind around the bodega corner while glass rained behind you.';
      }
      const dmg = 32 + Math.floor(rng() * 14);
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      if (p.scars < 3) p.scars += 1;
      if (!p.injuries) p.injuries = [];
      const inj = createInjury('ambush', rng);
      p.injuries.push(inj);
      deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: inj.label, tone: 'neg' });
      return 'Caught a brutal graze crossing the open street before bystanders dragged you behind steel shutters.';
    }

    case 'auto_shotcaller_summon': {
      const pGang = p.gangId ? next.gangs.find((g) => g.id === p.gangId) : null;
      if (choiceId === 'ride') {
        const cut = 110 + (STREET_RANKS[p.streetRankIndex]?.taxBonus ?? 0);
        p.cash += cut;
        p.clout += 16;
        p.heat = clamp(p.heat + 14, 0, 100);
        p.karma = clamp((p.karma ?? 0) - 8, -100, 100);
        if (sp) sp.bond = clamp(sp.bond + 16, -100, 100);
        if (pGang) pGang.cavalryActive = true;
        deltas.push({ label: `+$${cut}`, tone: 'pos' }, { label: '+16 clout', tone: 'gold' }, { label: '+14 heat', tone: 'heat' });
        return `Rolled deep in the convoy with ${sp?.name ?? 'the Shot Caller'} and collected your envelope.`;
      }
      if (choiceId === 'fund') {
        const pay = Math.min(p.cash, 90);
        p.cash -= pay;
        if (pGang) pGang.treasury = (pGang.treasury ?? 1800) + pay;
        if (sp) sp.bond = clamp(sp.bond + 20, -100, 100);
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+20 bond', tone: 'pos' });
        return 'Dropped envelope funds into the crew kitty without catching extra street heat.';
      }
      if (sp) sp.bond = clamp(sp.bond - 12, -100, 100);
      deltas.push({ label: '-12 bond', tone: 'neg' });
      return 'Sent a quiet excuse text and stayed off the strip tonight.';
    }

    case 'auto_crew_pitch': {
      if (choiceId === 'connect') {
        if (sp) {
          sp.bond = clamp(sp.bond + 22, -100, 100);
          sp.group = 'homie';
        }
        deltas.push({ label: '+22 bond', tone: 'pos' });
        return 'Dapped up and swapped numbers—one step closer to getting vouched in.';
      }
      if (choiceId === 'tip') {
        p.cash += 60;
        p.heat = clamp(p.heat + 8, 0, 100);
        p.clout += 8;
        if (sp) sp.bond = clamp(sp.bond + 12, -100, 100);
        deltas.push({ label: '+$60', tone: 'pos' }, { label: '+8 clout', tone: 'gold' });
        return 'Ran a quiet drop down Commercial for sixty quick bills.';
      }
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      deltas.push({ label: '+4 karma', tone: 'blue' });
      return 'Told them you’re building on your own square first.';
    }

    case 'auto_cop_shakedown': {
      if (choiceId === 'grease') {
        const pay = Math.min(p.cash, 110);
        p.cash -= pay;
        p.heat = clamp(p.heat - 22, 0, 100);
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-22 heat', tone: 'pos' });
        return 'Tucked rolled bills beside the diner napkin—cruiser rolled away cleanly.';
      }
      if (choiceId === 'lawyer_talk') {
        const lawScore = (p.skills?.law ?? 0) + Math.max(0, p.karma ?? 0) * 0.4;
        if (lawScore >= 20 || rng() < 0.48) {
          p.heat = clamp(p.heat - 12, 0, 100);
          deltas.push({ label: '-12 heat', tone: 'pos' });
          return 'Quoted statute cold without flinching—detectives closed the notepad and dipped.';
        }
        p.heat = clamp(p.heat + 8, 0, 100);
        deltas.push({ label: '+8 heat', tone: 'heat' });
        return 'Stayed polite but they snapped plates anyway before pulling off.';
      }
      if (p.hasCar || rng() < 0.55) {
        p.heat = clamp(p.heat - 6, 0, 100);
        p.clout += 6;
        deltas.push({ label: '-6 heat', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
        return 'Cut through two yards and vanished before red lights even flashed.';
      }
      p.hp = clamp(p.hp - 12, 1, p.maxHp);
      p.heat = clamp(p.heat + 12, 0, 100);
      deltas.push({ label: '-12 hp', tone: 'neg' }, { label: '+12 heat', tone: 'heat' });
      return 'Scraped palms over the brick fence and drew extra dispatch radio traffic.';
    }

    case 'auto_street_luck': {
      if (choiceId === 'return') {
        p.karma = clamp((p.karma ?? 0) + 16, -100, 100);
        p.cash += 40;
        p.stress = clamp(p.stress - 8, 0, 100);
        deltas.push({ label: '+16 karma', tone: 'blue' }, { label: '+$40', tone: 'pos' });
        return 'Handed the wallet untouched at her screen door—she insisted you take forty for coffee.';
      }
      if (choiceId === 'keep') {
        p.cash += 165;
        p.karma = clamp((p.karma ?? 0) - 14, -100, 100);
        p.stress = clamp(p.stress - 4, 0, 100);
        deltas.push({ label: '+$165', tone: 'pos' }, { label: '-14 karma', tone: 'neg' });
        return 'Pocketed the crisp cash and tossed the ID down a storm drain.';
      }
      p.karma = clamp((p.karma ?? 0) + 2, -100, 100);
      deltas.push({ label: '+2 karma', tone: 'blue' });
      return 'Left it on the bus shelter bench and kept walking.';
    }

    case 'auto_infidelity_caught': {
      const side = next.npcs.find((n) => n.alive && n.id !== sp?.id && (n.affairWithPlayer || (n.romance >= 35 && n.group === 'partner')));
      if (choiceId === 'confess') {
        if (sp) {
          sp.bond = clamp(sp.bond - 36, -100, 100);
          sp.romance = clamp(sp.romance - 32, 0, 100);
          sp.suspicion = 25;
        }
        if (side) {
          side.affairWithPlayer = false;
          side.romance = Math.max(0, side.romance - 25);
        }
        p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
        p.stress = clamp(p.stress + 18, 0, 100);
        deltas.push({ label: '-36 bond', tone: 'neg' }, { label: '+18 stress', tone: 'neutral' });
        return `Owned up to seeing ${side?.name ?? 'someone else'} and blocked the side number right there. Tension hangs thick in the hallway.`;
      }
      if (choiceId === 'gaslight') {
        const bluffOk = rng() < clamp(0.28 + p.clout * 0.002 + (p.skills?.street ?? 0) * 0.003, 0.2, 0.68);
        if (bluffOk) {
          if (sp) sp.suspicion = Math.max(10, (sp.suspicion ?? 40) - 25);
          deltas.push({ label: 'bluff held', tone: 'bone' });
          return 'Kept a straight poker face and spun it as old street business—barely slid past the blowup.';
        }
        if (sp) {
          sp.bond = clamp(sp.bond - 62, -100, 100);
          sp.romance = 0;
          sp.suspicion = 0;
          bumpGrudge(sp, 35);
          if (sp.married) {
            const cut = Math.floor(p.bank * 0.35);
            p.bank -= cut;
            sp.married = false;
            sp.engaged = false;
            sp.group = 'homie';
            if (p.partnerNpcId === sp.id) p.partnerNpcId = null;
            deltas.push({ label: `-$${cut} divorce`, tone: 'neg' }, { label: 'beef grudge', tone: 'heat' });
            return `${sp.name} checked the timestamp—threw your keys onto the porch and filed divorce papers immediately.`;
          }
          sp.engaged = false;
          sp.group = 'homie';
          if (p.partnerNpcId === sp.id) p.partnerNpcId = null;
        }
        deltas.push({ label: '-62 bond', tone: 'neg' }, { label: 'dumped', tone: 'heat' });
        return `Caught red-handed lying—${sp?.name ?? 'they'} slammed the front door permanently.`;
      }
      // choose_side
      if (sp) {
        if (sp.married) {
          const cut = Math.floor(p.bank * 0.35);
          p.bank -= cut;
          sp.married = false;
          deltas.push({ label: `-$${cut} alimony`, tone: 'neg' });
        }
        sp.engaged = false;
        sp.romance = 0;
        sp.bond = clamp(sp.bond - 58, -100, 100);
        sp.group = 'homie';
        bumpGrudge(sp, 30);
      }
      if (side) {
        side.affairWithPlayer = false;
        side.group = 'partner';
        p.partnerNpcId = side.id;
      } else if (sp && p.partnerNpcId === sp.id) {
        p.partnerNpcId = null;
      }
      deltas.push({ label: 'switched up', tone: 'purple' });
      return `Packed a quick duffel and walked straight out to ${side?.name ?? 'the new flame'}.`;
    }

    case 'auto_partner_cheated': {
      if (choiceId === 'confront_partner') {
        if (sp) {
          if (sp.married) {
            const cut = Math.floor(p.bank * 0.15);
            p.bank -= cut;
            sp.married = false;
            deltas.push({ label: `-$${cut} fees`, tone: 'neg' });
          }
          sp.engaged = false;
          sp.romance = 0;
          sp.bond = clamp(sp.bond - 50, -100, 100);
          sp.group = 'homie';
          sp.cheatedOnPlayer = true;
          if (p.partnerNpcId === sp.id) p.partnerNpcId = null;
        }
        deltas.push({ label: 'ended', tone: 'heat' });
        return `Confronted ${sp?.name ?? 'your partner'} directly and cut ties clean.`;
      }
      if (choiceId === 'forgive') {
        if (sp) {
          sp.bond = clamp(sp.bond - 18, -100, 100);
          sp.cheatedOnPlayer = true;
        }
        p.clout = Math.max(0, p.clout - 8);
        p.stress = clamp(p.stress + 14, 0, 100);
        deltas.push({ label: '-18 bond', tone: 'neg' }, { label: '-8 clout', tone: 'neutral' });
        return 'Decided to patch things up quietly instead of blowing up the whole block.';
      }
      // press_dude
      p.clout += 10;
      p.heat = clamp(p.heat + 10, 0, 100);
      if (sp) {
        sp.bond = clamp(sp.bond - 26, -100, 100);
        sp.cheatedOnPlayer = true;
      }
      const existingRival = next.npcs.find((n) => n.alive && n.grudge === 'beef' && n.group === 'rival');
      if (existingRival) bumpGrudge(existingRival, 25);
      deltas.push({ label: '+10 clout', tone: 'gold' }, { label: '+10 heat', tone: 'heat' });
      return 'Put heavy pressure on the outside party—word hit the strip within an hour.';
    }

    case 'auto_kid_milestone': {
      if (choiceId === 'provide') {
        const pay = Math.min(p.cash + p.bank, 45);
        const fromBank = Math.min(p.bank, pay);
        p.bank -= fromBank;
        p.cash -= pay - fromBank;
        if (sp) sp.bond = clamp(sp.bond + 20, -100, 100);
        p.karma = clamp((p.karma ?? 0) + 8, -100, 100);
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+20 bond', tone: 'pos' }, { label: '+8 karma', tone: 'blue' });
        return `Handled ${sp?.name ?? 'your kid'}'s expenses cleanly and had a real talk at the kitchen table.`;
      }
      if (choiceId === 'talk_strict') {
        if (sp) sp.bond = clamp(sp.bond + 8, -100, 100);
        p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
        deltas.push({ label: '+8 bond', tone: 'pos' });
        return 'Laid down real street advice without needing to drop cash.';
      }
      if (sp) sp.bond = clamp(sp.bond - 12, -100, 100);
      if (sp && sp.age >= 13) p.heat = clamp(p.heat + 6, 0, 100);
      deltas.push({ label: '-12 bond', tone: 'neg' });
      return `${sp?.name ?? 'Your kid'} slammed the bedroom door and texted older kids down the block.`;
    }

    case 'auto_prison_care_pkg': {
      const pr = next.prison;
      if (!pr) return 'Mail room closed cleanly.';
      const mate = getCellmateNpc(next);
      if (choiceId === 'share') {
        pr.cellmateBond = clamp(pr.cellmateBond + 18, -100, 100);
        if (mate) mate.bond = clamp(mate.bond + 18, -100, 100);
        p.stress = clamp(p.stress - 12, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
        p.food = clamp(p.food + 12, 0, 100);
        deltas.push({ label: '+18 mate bond', tone: 'pos' }, { label: '-12 stress', tone: 'pos' });
        return 'Split the honey buns and coffee packs across the bunk—made a solid ally in Pod B.';
      }
      pr.commissaryBalance += 25;
      p.food = clamp(p.food + 18, 0, 100);
      p.stress = clamp(p.stress - 16, 0, 100);
      deltas.push({ label: '+$25 comm', tone: 'pos' }, { label: '+18 food', tone: 'pos' }, { label: '-16 stress', tone: 'pos' });
      return 'Read every card twice before lights out. Warm socks and snacks changed the whole week.';
    }

    case 'auto_prison_hoops': {
      const pr = next.prison;
      if (!pr) return 'Whistle called yard in.';
      const mate = getCellmateNpc(next);
      if (choiceId === 'cards') {
        if (pr) pr.cellmateBond = clamp(pr.cellmateBond + 14, -100, 100);
        if (mate) mate.bond = clamp(mate.bond + 14, -100, 100);
        p.stress = clamp(p.stress - 14, 0, 100);
        deltas.push({ label: '+14 mate bond', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
        return 'Ran three straight spades books laughing till guards blinked the lights.';
      }
      p.clout += 8;
      p.stress = clamp(p.stress - 16, 0, 100);
      if (pr) pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
      deltas.push({ label: '+8 clout', tone: 'gold' }, { label: '-16 stress', tone: 'pos' });
      return 'Hit the game-winning pull-up jumper on the concrete court—earned clean respect across the pod.';
    }

    case 'auto_fam_gift': {
      const selectedChoice = evt.choices.find((c) => c.id === choiceId);
      const payload = selectedChoice?.payload;
      if (choiceId === 'keep_gift' || choiceId.startsWith('keep_')) {
        const freshFromPayload = typeof payload?.fresh === 'number' ? payload.fresh : undefined;
        const freshGain = freshFromPayload ?? (Number(choiceId.split('_')[2]) || 14);
        p.fresh = clamp(p.fresh + freshGain, 0, 100);
        p.stress = clamp(p.stress - 14, 0, 100);
        p.clout += 4;
        if (sp) sp.bond = clamp(sp.bond + 22, -100, 100);
        deltas.push({ label: `+${freshGain} fresh`, tone: 'pos' }, { label: '+22 bond', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
        return `${sp?.name ?? 'Family'} beamed seeing how hyped you were—felt genuinely looked out for.`;
      }
      if (choiceId === 'share_back') {
        const paid = Math.min(p.cash, 30);
        p.cash -= paid;
        p.karma = clamp((p.karma ?? 0) + 12, -100, 100);
        p.stress = clamp(p.stress - 12, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 30, -100, 100);
        deltas.push({ label: `-$${paid}`, tone: 'neg' }, { label: '+30 bond', tone: 'pos' }, { label: '+12 karma', tone: 'blue' });
        return `Treated ${sp?.name ?? 'them'} to hot plates down the block—best mood they’ve been in all month.`;
      }
      const cashFromPayload = typeof payload?.cash === 'number' ? payload.cash : undefined;
      const cashAmt = cashFromPayload ?? (Number(choiceId.split('_')[2]) || 85);
      p.cash += cashAmt;
      if (sp) sp.bond = clamp(sp.bond - 6, -100, 100);
      deltas.push({ label: `+$${cashAmt}`, tone: 'pos' }, { label: '-6 bond', tone: 'neutral' });
      return `Swapped the gift back at the counter for $${cashAmt} cash—a little awkward, though pockets feel thicker.`;
    }

    case 'auto_fam_dinner': {
      if (choiceId === 'bring_dessert') {
        const paid = Math.min(p.cash, 25);
        p.cash -= paid;
        p.food = clamp(p.food + 24, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 12, -100, 100);
        p.stress = clamp(p.stress - 16, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 30, -100, 100);
        deltas.push({ label: '+30 bond', tone: 'pos' }, { label: '+24 food', tone: 'pos' }, { label: '+12 karma', tone: 'blue' });
        return 'Everyone cheered when the peach cobbler hit the table—left with two foil plates for the week.';
      }
      if (choiceId === 'help_clean') {
        p.food = clamp(p.food + 28, 0, 100);
        p.stress = clamp(p.stress - 18, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 8, -100, 100);
        if (sp) sp.bond = clamp(sp.bond + 22, -100, 100);
        deltas.push({ label: '+28 food', tone: 'pos' }, { label: '+22 bond', tone: 'pos' }, { label: '-18 stress', tone: 'pos' });
        return 'Washed dishes while trading old family stories—didn’t think about a single street worry all night.';
      }
      p.food = clamp(p.food + 24, 0, 100);
      p.stress = clamp(p.stress - 14, 0, 100);
      if (sp) sp.bond = clamp(sp.bond + 14, -100, 100);
      deltas.push({ label: '+24 food', tone: 'pos' }, { label: '+14 bond', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
      return 'Kicked back on the couch full as hell watching the late game.';
    }

    case 'auto_fam_hangout': {
      if (choiceId === 'treat') {
        const paid = Math.min(p.cash, 25);
        p.cash -= paid;
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        p.stress = clamp(p.stress - 14, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 30, -100, 100);
        deltas.push({ label: '+30 bond', tone: 'pos' }, { label: '+10 karma', tone: 'blue' }, { label: '-14 stress', tone: 'pos' });
        return `Picked up coffee and sandwiches—${sp?.name ?? 'they'} talked about how proud they are of you.`;
      }
      if (choiceId === 'raincheck') {
        if (sp) sp.bond = clamp(sp.bond + 4, -100, 100);
        deltas.push({ label: '+4 bond', tone: 'pos' });
        return 'Sent a warm voice note promising to catch up next weekend.';
      }
      p.stress = clamp(p.stress - 16, 0, 100);
      p.fresh = clamp(p.fresh + 10, 0, 100);
      if (sp) sp.bond = clamp(sp.bond + 22, -100, 100);
      deltas.push({ label: '+22 bond', tone: 'pos' }, { label: '-16 stress', tone: 'pos' }, { label: '+10 fresh', tone: 'pos' });
      return 'Walked two peaceful laps around the park pond catching up properly.';
    }

    case 'auto_homie_hangout': {
      if (choiceId === 'diner') {
        const paid = Math.min(p.cash, 20);
        p.cash -= paid;
        p.food = clamp(p.food + 24, 0, 100);
        p.stress = clamp(p.stress - 18, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 26, -100, 100);
        deltas.push({ label: '+26 bond', tone: 'pos' }, { label: '+24 food', tone: 'pos' }, { label: '-18 stress', tone: 'pos' });
        return `Closed down the diner booth laughing over fries and milkshakes with ${sp?.name ?? 'the homie'}.`;
      }
      if (choiceId === 'cruising') {
        p.stress = clamp(p.stress - 14, 0, 100);
        p.fresh = clamp(p.fresh + 6, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 16, -100, 100);
        deltas.push({ label: '+16 bond', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
        return 'Windows down, music loud, cruising the riverfront with zero stress.';
      }
      p.clout += 8;
      p.stress = clamp(p.stress - 16, 0, 100);
      p.hp = clamp(p.hp + 6, 0, p.maxHp);
      if (sp) sp.bond = clamp(sp.bond + 20, -100, 100);
      deltas.push({ label: '+20 bond', tone: 'pos' }, { label: '-16 stress', tone: 'pos' }, { label: '+8 clout', tone: 'gold' });
      return `Ran pickup games till streetlights kicked on—${sp?.name ?? 'they'} respected the hustle.`;
    }

    case 'auto_homie_gift': {
      if (choiceId === 'refuse_cash') {
        p.food = clamp(p.food + 20, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        if (sp) sp.bond = clamp(sp.bond + 28, -100, 100);
        deltas.push({ label: '+28 bond', tone: 'pos' }, { label: '+10 karma', tone: 'blue' });
        return 'Kept the food box and waved off the bills—real loyalty moves both ways.';
      }
      if (choiceId === 'buy_drinks') {
        const paid = Math.min(p.cash, 20);
        p.cash -= paid;
        p.clout += 6;
        p.stress = clamp(p.stress - 12, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 30, -100, 100);
        deltas.push({ label: '+30 bond', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
        return 'Covered the next round and capped off a genuinely solid evening.';
      }
      p.cash += 45;
      p.food = clamp(p.food + 20, 0, 100);
      p.stress = clamp(p.stress - 12, 0, 100);
      if (sp) sp.bond = clamp(sp.bond + 20, -100, 100);
      deltas.push({ label: '+$45', tone: 'pos' }, { label: '+20 food', tone: 'pos' }, { label: '+20 bond', tone: 'pos' });
      return `Took the plate, cap, and forty-five crisp bills—nice to remember who’s really in your corner.`;
    }

    case 'auto_partner_date': {
      if (choiceId === 'flowers') {
        const paid = Math.min(p.cash, 35);
        p.cash -= paid;
        p.karma = clamp((p.karma ?? 0) + 8, -100, 100);
        p.stress = clamp(p.stress - 22, 0, 100);
        if (sp) {
          sp.bond = clamp(sp.bond + 28, -100, 100);
          sp.romance = clamp(sp.romance + 36, 0, 100);
          sp.suspicion = Math.max(0, (sp.suspicion ?? 0) - 20);
        }
        deltas.push({ label: '+36 romance', tone: 'pos' }, { label: '+28 bond', tone: 'pos' }, { label: '-22 stress', tone: 'pos' });
        return `${sp?.name ?? 'Your partner'} lit up the second you stepped through the door with fresh flowers.`;
      }
      if (choiceId === 'cozy') {
        p.food = clamp(p.food + 18, 0, 100);
        p.stress = clamp(p.stress - 20, 0, 100);
        if (sp) {
          sp.bond = clamp(sp.bond + 18, -100, 100);
          sp.romance = clamp(sp.romance + 22, 0, 100);
        }
        deltas.push({ label: '+22 romance', tone: 'pos' }, { label: '+18 food', tone: 'pos' }, { label: '-20 stress', tone: 'pos' });
        return 'Takeout boxes, blankets, and zero drama—slept better than you have in months.';
      }
      p.stress = clamp(p.stress - 22, 0, 100);
      p.fresh = clamp(p.fresh + 12, 0, 100);
      if (sp) {
        sp.bond = clamp(sp.bond + 22, -100, 100);
        sp.romance = clamp(sp.romance + 28, 0, 100);
        sp.suspicion = Math.max(0, (sp.suspicion ?? 0) - 15);
      }
      deltas.push({ label: '+28 romance', tone: 'pos' }, { label: '+22 bond', tone: 'pos' }, { label: '-22 stress', tone: 'pos' });
      return `Spent the whole night laughing over dessert and remembering why you two click.`;
    }

    case 'auto_birthday_love': {
      if (choiceId === 'homie_night') {
        p.cash += 45;
        p.clout += 16;
        p.stress = clamp(p.stress - 16, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 16, -100, 100);
        deltas.push({ label: '+$45', tone: 'pos' }, { label: '+16 clout', tone: 'gold' }, { label: '-16 stress', tone: 'pos' });
        return 'Turned the block up right for your birthday without a single bad incident.';
      }
      if (choiceId === 'chill_day') {
        p.hp = clamp(p.hp + 24, 0, p.maxHp);
        p.stress = clamp(p.stress - 24, 0, 100);
        p.fresh = clamp(p.fresh + 15, 0, 100);
        deltas.push({ label: '+24 hp', tone: 'pos' }, { label: '-24 stress', tone: 'pos' }, { label: '+15 fresh', tone: 'pos' });
        return 'Ate cake at noon, silenced notifications, and gave yourself a real reset.';
      }
      p.cash += 85;
      p.stress = clamp(p.stress - 20, 0, 100);
      p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
      if (sp) sp.bond = clamp(sp.bond + 22, -100, 100);
      deltas.push({ label: '+$85 gifts', tone: 'pos' }, { label: '+22 bond', tone: 'pos' }, { label: '-20 stress', tone: 'pos' });
      return 'Opened envelopes, blew out every candle, and felt surrounded by genuine love.';
    }

    case 'auto_community_win': {
      if (choiceId === 'pay_forward') {
        const paid = Math.min(p.cash, 20);
        p.cash -= paid;
        p.karma = clamp((p.karma ?? 0) + 18, -100, 100);
        p.clout += 10;
        p.stress = clamp(p.stress - 10, 0, 100);
        deltas.push({ label: '+18 karma', tone: 'blue' }, { label: '+10 clout', tone: 'gold' });
        return 'Paid for a young kid’s lunch behind you—whole counter smiled wide.';
      }
      if (choiceId === 'shoutout') {
        p.clout += 12;
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        deltas.push({ label: '+12 clout', tone: 'gold' }, { label: '+10 karma', tone: 'blue' });
        return 'Brought them extra business all week and cemented neighborhood respect.';
      }
      p.food = clamp(p.food + 24, 0, 100);
      p.fresh = clamp(p.fresh + 16, 0, 100);
      p.stress = clamp(p.stress - 14, 0, 100);
      deltas.push({ label: '+24 food', tone: 'pos' }, { label: '+16 fresh', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
      return 'Walked down the avenue feeling sharp, fed, and genuinely appreciated.';
    }

    case 'auto_good_vibe_day': {
      if (choiceId === 'save') {
        p.bank += 85;
        p.stress = clamp(p.stress - 12, 0, 100);
        deltas.push({ label: '+$85 bank', tone: 'pos' }, { label: '-12 stress', tone: 'pos' });
        return 'Dropped the whole windfall straight into savings for a rainy month.';
      }
      if (choiceId === 'donate') {
        p.cash += 45;
        p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
        p.stress = clamp(p.stress - 14, 0, 100);
        deltas.push({ label: '+$45', tone: 'pos' }, { label: '+14 karma', tone: 'blue' });
        return 'Kept forty-five and passed twenty to the neighborhood pantry—karma beaming.';
      }
      p.cash += 65;
      p.hp = clamp(p.hp + 12, 0, p.maxHp);
      p.stress = clamp(p.stress - 18, 0, 100);
      deltas.push({ label: '+$65', tone: 'pos' }, { label: '-18 stress', tone: 'pos' }, { label: '+12 hp', tone: 'pos' });
      return 'Zero drama, clean skies, and sixty-five extra bills in your pocket.';
    }

    case 'auto_car_wreck': {
      const veh = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) : undefined;
      const condBonus = veh ? (veh.condition - 50) * 0.004 : 0;
      const stressPen = p.stress >= 70 ? -0.14 : 0;
      if (choiceId === 'brake_hard') {
        const clean = rng() < clamp(0.62 + condBonus + stressPen, 0.25, 0.85);
        if (veh) veh.condition = clamp(veh.condition - (clean ? 14 : 32), 5, 100);
        if (clean) {
          p.hp = clamp(p.hp - 6, 0, p.maxHp);
          p.stress = clamp(p.stress + 12, 0, 100);
          deltas.push({ label: '-6 hp', tone: 'neg' }, { label: '+12 stress', tone: 'neutral' });
          return 'Tires shrieked across the bypass—glanced the bumper hard and walked away shaking.';
        }
        const dmg = 26 + Math.floor(rng() * 14);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.stress = clamp(p.stress + 18, 0, 100);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Killed in a head-on bypass collision.';
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'airbag crash', tone: 'heat' });
        return 'Airbags exploded white across the cab as metal folded against the sedan.';
      }
      if (choiceId === 'swerve_shoulder') {
        if (rng() < clamp(0.5 + condBonus + stressPen, 0.2, 0.8)) {
          p.stress = clamp(p.stress + 10, 0, 100);
          p.clout += 6;
          deltas.push({ label: 'clean save', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
          return 'Kicked gravel across the wet shoulder and snapped back into your lane like a pro.';
        }
        if (veh) veh.condition = clamp(veh.condition - 55, 5, 100);
        const fatal = rng() < 0.28 || p.hp <= 40;
        const dmg = fatal ? p.hp : 34 + Math.floor(rng() * 14);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Killed in a highway rollover wreck.';
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'rollover', tone: 'heat' });
        return 'Hydroplaned sideways into the guardrail and flipped hard onto the wet grass.';
      }
      // gun_past
      if (rng() < clamp(0.32 + condBonus + stressPen, 0.12, 0.6)) {
        p.clout += 18;
        p.stress = clamp(p.stress + 10, 0, 100);
        deltas.push({ label: '+18 clout', tone: 'gold' }, { label: 'threaded gap', tone: 'pos' });
        return 'Threaded the needle inches off their mirror—dashcam footage hit the block chat in an hour.';
      }
      if (veh) veh.condition = 5;
      const fatal = rng() < 0.5 || p.hp <= 50;
      const dmg = fatal ? p.hp : 46 + Math.floor(rng() * 16);
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Killed in a fatal high-speed highway crash.';
      }
      deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'totaled', tone: 'heat' });
      return 'Clipped the fender at full throttle and slammed dead-center into the concrete pillar.';
    }

    case 'auto_stray_crossfire': {
      if (choiceId === 'hit_floor') {
        if (rng() < 0.9) {
          p.stress = clamp(p.stress + 10, 0, 100);
          deltas.push({ label: '+10 stress', tone: 'neutral' }, { label: 'unscathed', tone: 'pos' });
          return 'Kissed cold tile beside the milk jugs until sirens chased both coupes down the avenue.';
        }
        p.hp = clamp(p.hp - 16, 0, p.maxHp);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Struck by a fatal stray bullet inside a corner store.';
        }
        deltas.push({ label: '-16 hp', tone: 'neg' }, { label: 'glass/graze', tone: 'heat' });
        return 'A stray round blew through the cooler door and tore across your side before silence returned.';
      }
      if (choiceId === 'bolt_back') {
        if (rng() < 0.65) {
          p.stress = clamp(p.stress + 8, 0, 100);
          deltas.push({ label: 'slipped out', tone: 'pos' });
          return 'Vaulted two crates in the stockroom and slipped down the quiet back alley.';
        }
        const dmg = 28 + Math.floor(rng() * 16);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Caught in fatal gang crossfire fleeing a bodega.';
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'crossfire hit', tone: 'heat' });
        return 'Caught a ricochet bursting through the metal exit door.';
      }
      // peek_shoot
      if (rng() < 0.34) {
        p.cash += 120;
        p.clout += 15;
        p.karma = clamp((p.karma ?? 0) - 10, -100, 100);
        deltas.push({ label: '+$120', tone: 'pos' }, { label: '+15 clout', tone: 'gold' });
        return 'Swept dropped cash off the counter mid-chaos and ducked clean behind steel shutters.';
      }
      const fatal = rng() < 0.42 || p.hp <= 45;
      const dmg = fatal ? p.hp : 44 + Math.floor(rng() * 16);
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Shot dead in gang crossfire outside a bodega.';
      }
      deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'shot!', tone: 'heat' });
      return 'Popped your head above the register right as a burst ripped straight through the window glass.';
    }

    case 'auto_armed_robbery': {
      const perc = getPerceptionBonus(p);
      if (choiceId === 'hand_over') {
        const loss = Math.min(p.cash, Math.max(40, Math.round(p.cash * 0.55)));
        p.cash -= loss;
        p.stress = clamp(p.stress + 14, 0, 100);
        deltas.push({ label: `-$${loss}`, tone: 'neg' }, { label: '+14 stress', tone: 'neutral' });
        return 'Laid the bills calmly on the curb and kept breathing—money comes back, your life doesn’t.';
      }
      if (choiceId === 'fight_off') {
        const hasWeapon = Boolean(carry && (carry.kind === 'melee' || carry.ammo > 0));
        const win = rng() < clamp(0.32 + perc.fightBonus + (hasWeapon ? 0.25 : 0), 0.14, 0.78);
        if (win) {
          p.clout += 20;
          p.hp = clamp(p.hp - 12, 0, p.maxHp);
          deltas.push({ label: '+20 clout', tone: 'gold' }, { label: '-12 hp', tone: 'neg' });
          return 'Knocked the barrel wide, dropped them against the ATM, and kept every dollar.';
        }
        const fatal = rng() < 0.45 || p.hp <= 45;
        const dmg = fatal ? p.hp : 42 + Math.floor(rng() * 18);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.cash = 0;
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Shot dead during a late-night ATM robbery.';
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'robbed', tone: 'heat' });
        return 'A deafening flash lit the concrete wall—they ripped your wallet loose while sirens climbed.';
      }
      // sprint_away
      if (rng() < clamp(0.45 - perc.fleePenalty, 0.15, 0.75)) {
        p.stress = clamp(p.stress + 12, 0, 100);
        deltas.push({ label: 'escaped', tone: 'pos' }, { label: '+12 stress', tone: 'neutral' });
        return 'Cut sharp behind the corner mailbox and disappeared before they could line up a shot.';
      }
      const fatal = rng() < 0.38 || p.hp <= 40;
      const dmg = fatal ? p.hp : 38 + Math.floor(rng() * 18);
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Shot in the back fleeing an armed mugging.';
      }
      deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'grazed/shot', tone: 'heat' });
      return 'Caught a burning round across your back rounding the crosswalk before witnesses called 911.';
    }

    case 'auto_botched_batch': {
      if (choiceId === 'walk_away') {
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        p.stress = clamp(p.stress + 2, 0, 100);
        deltas.push({ label: '+10 karma', tone: 'blue' }, { label: 'stayed clean', tone: 'pos' });
        return 'Shook your head, bought a cold water instead, and walked out with a clear head.';
      }
      if (choiceId === 'half_dose') {
        if (rng() < 0.65) {
          p.stress = clamp(p.stress - 24, 0, 100);
          deltas.push({ label: '-24 stress', tone: 'pos' });
          return 'Edges blurred out warm and quiet for the night—dangerous habit starting to look tempting.';
        }
        if (!p.conditions) p.conditions = [];
        if (!p.conditions.some((c) => c.id === 'addiction')) {
          p.conditions.push({
            id: 'addiction',
            label: 'Substance Dependence',
            kind: 'mental',
            severity: 'severe',
            treated: false,
            monthsActive: 0,
            effect: 'Drains cash & spikes stress; overdose risk if untreated',
          });
        }
        const fatal = rng() < 0.2 || p.hp <= 28;
        const dmg = fatal ? p.hp : 28;
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Fatal accidental overdose from a laced pill.';
        }
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: 'laced batch', tone: 'heat' });
        return 'Room spun violent white—medics barely caught your breathing in the parking lot.';
      }
      // full_send
      if (rng() < 0.35) {
        p.stress = clamp(p.stress - 50, 0, 100);
        if (!p.conditions) p.conditions = [];
        if (!p.conditions.some((c) => c.id === 'addiction')) {
          p.conditions.push({
            id: 'addiction',
            label: 'Substance Dependence',
            kind: 'mental',
            severity: 'severe',
            treated: false,
            monthsActive: 0,
            effect: 'Drains cash & spikes stress; overdose risk if untreated',
          });
        }
        deltas.push({ label: '-50 stress', tone: 'pos' }, { label: 'hooked', tone: 'heat' });
        return 'Woke up sixteen hours later feeling weirdly numb—and craving another one instantly.';
      }
      p.hp = 0;
      p.dead = true;
      p.causeOfDeath = 'Fatal overdose from a lethal pressed-pill batch.';
      deltas.push({ label: 'fatal OD', tone: 'neg' });
      return 'Collapsed silent on the booth floor—the pills were laced way past what anyone could survive.';
    }

    /* ---------------- CRISIS SURVIVAL CHOICES ---------------- */
    case 'crisis_blackout_elevator': {
      if (choiceId === 'pry') {
        if (rng() < 0.72 + (p.skills?.street ?? 0) * 0.004) {
          p.clout += 12;
          p.stress = clamp(p.stress - 6, 0, 100);
          deltas.push({ label: '+12 clout', tone: 'gold' }, { label: '-6 stress', tone: 'pos' });
          return 'Forced the inner clutch latch open, hoisted two riders onto the fourth landing, and walked out steady.';
        }
        p.hp = clamp(p.hp - 14, 1, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        p.clout += 6;
        deltas.push({ label: '-14 hp', tone: 'neg' }, { label: '+6 clout', tone: 'gold' });
        return 'Ripped your palm climbing out above the steel trim, but made the landing intact.';
      }
      if (choiceId === 'boost_cash') {
        p.cash += 95;
        p.heat = clamp(p.heat + 8, 0, 100);
        p.karma = clamp((p.karma ?? 0) - 6, -100, 100);
        deltas.push({ label: '+$95', tone: 'pos' }, { label: '+8 heat', tone: 'heat' });
        return 'Once back down in the dark lobby, cracked the jammed coin dispenser clean before anyone spotted you.';
      }
      p.stress = clamp(p.stress + 6, 0, 100);
      deltas.push({ label: '+6 stress', tone: 'neutral' });
      return 'Sat calm on the floor for forty minutes till the building backup diesel coughed alive.';
    }
    case 'crisis_blackout_standoff': {
      if (choiceId === 'flash_piece') {
        if (carry || rng() < 0.65) {
          p.clout += 14;
          p.heat = clamp(p.heat + 12, 0, 100);
          deltas.push({ label: '+14 clout', tone: 'gold' }, { label: '+12 heat', tone: 'heat' });
          return 'Racked steel once into the dark courtyard. Every shadow stepped right back behind the fence.';
        }
        p.hp = clamp(p.hp - 16, 1, p.maxHp);
        p.heat = clamp(p.heat + 10, 0, 100);
        deltas.push({ label: '-16 hp', tone: 'neg' });
        return 'Thrown bottles cracked the brick trim when two figures rushed your bluff in the dark.';
      }
      if (choiceId === 'share_candles') {
        p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
        p.stress = clamp(p.stress - 8, 0, 100);
        adjustCityChaos(next, -6);
        deltas.push({ label: '+14 karma', tone: 'pos' }, { label: '-6 chaos', tone: 'pos' });
        return 'Handed batteries and cold bottled water across the stoop, turning tense shadows into a block watch.';
      }
      return 'Dropped the chain bolt silently and let the dark block quiet down around sunrise.';
    }
    case 'crisis_blackout_generators': {
      if (choiceId === 'sell_cut') {
        if (p.cash >= 40) {
          p.cash = p.cash - 40 + 155;
          if (p.skills) p.skills.business = clamp((p.skills.business ?? 8) + 4, 0, 100);
          deltas.push({ label: '+$115 net', tone: 'pos' }, { label: '+4 business', tone: 'blue' });
          return 'Co-funded two heavy extension reels and rented backup juice up the whole apartment row.';
        }
        p.cash += 45;
        deltas.push({ label: '+$45', tone: 'pos' });
        return 'Flagged customers to the porch generator for a tidy finder cut.';
      }
      if (choiceId === 'wire_block') {
        p.clout += 18;
        p.heat = clamp(p.heat + 14, 0, 100);
        if (p.skills) p.skills.tech = clamp((p.skills.tech ?? 8) + 3, 0, 100);
        adjustCityChaos(next, 10);
        deltas.push({ label: '+18 clout', tone: 'gold' }, { label: '+3 tech', tone: 'blue' }, { label: '+10 chaos', tone: 'heat' });
        return 'Jumped copper busbars straight off a municipal box—lit half the block till transformers tripped.';
      }
      p.stress = clamp(p.stress - 6, 0, 100);
      deltas.push({ label: '-6 stress', tone: 'pos' });
      return 'Kept your spare gas cans quiet inside the hall closet and slept through.';
    }
    case 'crisis_crackdown_checkpoint': {
      if (choiceId === 'comply') {
        p.clout = Math.max(0, p.clout - 6);
        if (carry?.illegal && rng() < 0.45) {
          p.heat = clamp(p.heat + 20, 0, 100);
          const built = buildTrialFromCrimes(next, rng, { idPrefix: 'tr_chk', sting: true, carryWep: carry });
          next.pendingTrial = {
            id: built.id,
            charge: built.charge,
            severity: built.severity,
            evidence: built.evidence,
            bailAmount: built.bailAmount,
            baseMonths: built.baseMonths,
            weaponFoundName: built.weaponFoundName,
          };
          deltas.push({ label: 'arrested at stop', tone: 'neg' });
          return `Patrol flashlight caught ${carry.name} under the mat during the crackdown sweep!`;
        }
        deltas.push({ label: '-6 clout', tone: 'neutral' });
        return 'Kept both hands visible on the wheel while troopers swept a mirror underneath the frame.';
      }
      if (choiceId === 'bluff_badge') {
        const pass = rng() < clamp(0.55 + ((p.skills?.street ?? 0) + (p.skills?.business ?? 0)) * 0.004, 0.4, 0.9);
        if (pass) {
          p.clout += 8;
          p.heat = clamp(p.heat - 8, 0, 100);
          deltas.push({ label: '+8 clout', tone: 'gold' }, { label: '-8 heat', tone: 'pos' });
          return 'Talked smooth past the clipboard sergeant and waved clean through the flares.';
        }
        p.heat = clamp(p.heat + 16, 0, 100);
        deltas.push({ label: '+16 heat', tone: 'heat' });
        return 'Sergeant didn’t buy the delivery slip and copied your plates onto the morning sheet.';
      }
      p.heat = clamp(p.heat + 18, 0, 100);
      p.clout += 10;
      if (rng() < 0.28) {
        p.hp = clamp(p.hp - 14, 1, p.maxHp);
        deltas.push({ label: '-14 hp', tone: 'neg' });
      }
      deltas.push({ label: '+10 clout', tone: 'gold' }, { label: '+18 heat', tone: 'heat' });
      return 'Whipped backward through a cinderblock alley dragging sparks off the bumper out of sight.';
    }
    case 'crisis_crackdown_warrant': {
      if (choiceId === 'stash_vent') {
        p.heat = clamp(p.heat - 14, 0, 100);
        p.stress = clamp(p.stress + 6, 0, 100);
        deltas.push({ label: '-14 heat', tone: 'pos' });
        return 'Dropped phones and loose packs behind the hallway dryer duct two seconds before heavy knocks landed.';
      }
      if (choiceId === 'lawyer_up') {
        p.clout += 8;
        if ((p.skills?.business ?? 0) >= 15) {
          p.heat = clamp(p.heat - 12, 0, 100);
          deltas.push({ label: '+8 clout', tone: 'gold' }, { label: '-12 heat', tone: 'pos' });
          return 'Quoted fourth-amendment number clean through the door chain until patrol backed off down the stairs.';
        }
        p.stress = clamp(p.stress + 8, 0, 100);
        deltas.push({ label: '+8 clout', tone: 'gold' });
        return 'Held the brass chain tight till hallway steps finally moved onto the third floor.';
      }
      p.clout += 14;
      p.heat = clamp(p.heat + 22, 0, 100);
      if (rng() < 0.3) {
        p.hp = clamp(p.hp - 12, 1, p.maxHp);
        deltas.push({ label: '-12 hp', tone: 'neg' });
      }
      deltas.push({ label: '+14 clout', tone: 'gold' }, { label: '+22 heat', tone: 'heat' });
      return 'Dropped silently onto the gravel roof two buildings over while searchlights swept the fire escape.';
    }
    case 'crisis_riot_march': {
      if (choiceId === 'guard_block') {
        p.clout += 14;
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        adjustCityChaos(next, -8);
        if (rng() < 0.25) {
          p.hp = clamp(p.hp - 10, 1, p.maxHp);
          deltas.push({ label: '-10 hp', tone: 'neg' });
        }
        deltas.push({ label: '+14 clout', tone: 'gold' }, { label: '+10 karma', tone: 'pos' }, { label: '-8 chaos', tone: 'pos' });
        return 'Stood shoulder-to-shoulder beneath your block awnings steering angry crowds past neighborhood-owned doors.';
      }
      if (choiceId === 'join_surge') {
        p.cash += 135;
        p.heat = clamp(p.heat + 14, 0, 100);
        p.karma = clamp((p.karma ?? 0) - 8, -100, 100);
        adjustCityChaos(next, 12);
        deltas.push({ label: '+$135', tone: 'pos' }, { label: '+14 heat', tone: 'heat' }, { label: '+12 chaos', tone: 'heat' });
        return 'Rushed past shattered glass along Commercial and hauled boxed gear into a side alley.';
      }
      p.clout += 6;
      if (p.skills) p.skills.tech = clamp((p.skills.tech ?? 8) + 4, 0, 100);
      deltas.push({ label: '+6 clout', tone: 'gold' }, { label: '+4 tech', tone: 'blue' });
      return 'Captured clean footage from a brick stoop before dipping clear ahead of teargas canisters.';
    }
    case 'crisis_riot_molotov': {
      if (choiceId === 'douse') {
        p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
        p.clout += 12;
        adjustCityChaos(next, -8);
        if (rng() < 0.22) {
          p.hp = clamp(p.hp - 10, 1, p.maxHp);
          deltas.push({ label: '-10 hp', tone: 'neg' });
        }
        deltas.push({ label: '+14 karma', tone: 'pos' }, { label: '+12 clout', tone: 'gold' }, { label: '-8 chaos', tone: 'pos' });
        return 'Yanked the alley wash hose around the corner and drowned burning crates before fire caught the sign.';
      }
      if (choiceId === 'loot_spill') {
        p.cash += 165;
        p.heat = clamp(p.heat + 18, 0, 100);
        p.karma = clamp((p.karma ?? 0) - 12, -100, 100);
        adjustCityChaos(next, 8);
        deltas.push({ label: '+$165', tone: 'pos' }, { label: '+18 heat', tone: 'heat' }, { label: '+8 chaos', tone: 'heat' });
        return 'Reached straight across the counter through black smoke and cleaned out the open register drawer.';
      }
      p.karma = clamp((p.karma ?? 0) + 8, -100, 100);
      deltas.push({ label: '+8 karma', tone: 'pos' });
      return 'Escorted two older residents upwind down the side block away from thick plastic smoke.';
    }
    case 'crisis_arma_convoy': {
      if (choiceId === 'broker_cease') {
        if (p.clout >= 25 || (p.karma ?? 0) >= 20) {
          adjustCityChaos(next, -20);
          p.clout += 18;
          p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
          if (next.city.activeCrisis && next.city.activeCrisis.monthsLeft > 1) {
            next.city.activeCrisis.monthsLeft -= 1;
          }
          deltas.push({ label: '-20 chaos', tone: 'pos' }, { label: '-1m crisis', tone: 'gold' }, { label: '+18 clout', tone: 'gold' });
          return 'Waved shooters back from the ramp rail long enough to carve an ambulance lane through Armageddon.';
        }
        p.hp = clamp(p.hp - 12, 1, p.maxHp);
        deltas.push({ label: '-12 hp', tone: 'neg' });
        return 'Nobody respected the call yet—caught ricochet sparks diving back behind the concrete barrier.';
      }
      if (choiceId === 'ambush_convoy') {
        if (rng() < 0.62 + (carry ? 0.14 : 0)) {
          p.cash += 260;
          p.clout += 24;
          p.heat = clamp(p.heat + 28, 0, 100);
          deltas.push({ label: '+$260', tone: 'pos' }, { label: '+24 clout', tone: 'gold' }, { label: '+28 heat', tone: 'heat' });
          return 'Cracked open two stranded commercial crates beneath overpass smoke and vanished heavy.';
        }
        p.hp = clamp(p.hp - 26, 0, p.maxHp);
        p.heat = clamp(p.heat + 30, 0, 100);
        deltas.push({ label: '-26 hp', tone: 'neg' }, { label: '+30 heat', tone: 'heat' });
        return 'Heavy tracer fire tore across the guardrail the moment boots hit the ramp!';
      }
      p.stress = clamp(p.stress - 6, 0, 100);
      deltas.push({ label: '-6 stress', tone: 'pos' });
      return 'Kept low behind two-foot concrete piers until tires screeched back off the overpass.';
    }
    case 'crisis_tsunami_levee': {
      if (choiceId === 'sandbag_levee') {
        p.karma = clamp((p.karma ?? 0) + 16, -100, 100);
        p.clout += 12;
        adjustCityChaos(next, -10);
        deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '+12 clout', tone: 'gold' }, { label: '-10 chaos', tone: 'pos' });
        return 'Formed a chest-deep sandbag chain along the bulkhead and kept dirty surge out of basement apartments.';
      }
      if (choiceId === 'dive_crates') {
        if (rng() < 0.72) {
          p.cash += 210;
          p.clout += 10;
          deltas.push({ label: '+$210', tone: 'pos' }, { label: '+10 clout', tone: 'gold' });
          return 'Waded out with tow rope and cracked two waterproof electronics crates clear of the docks.';
        }
        p.hp = clamp(p.hp - 16, 1, p.maxHp);
        deltas.push({ label: '-16 hp', tone: 'neg' });
        return 'Backwash slammed your ribs into a steel piling before you clawed back onto dry asphalt.';
      }
      p.karma = clamp((p.karma ?? 0) + 18, -100, 100);
      p.clout += 8;
      deltas.push({ label: '+18 karma', tone: 'pos' }, { label: '+8 clout', tone: 'gold' });
      return 'Carried stranded grandparents and kids up three brick flights until harbor sirens sounded all-clear.';
    }
    case 'crisis_zombie_bitten': {
      const armed = Boolean(carry && (carry.maxAmmo === 0 || carry.ammo > 0));
      if (choiceId === 'clear_lane') {
        if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
        if (rng() < (armed ? 0.8 : 0.34)) {
          p.cash += 145;
          p.clout += 20;
          deltas.push({ label: '+$145', tone: 'pos' }, { label: '+20 clout', tone: 'gold' });
          return 'Cut down the alley pack cleanly and scooped emergency lockbox cash left on the clinic desk.';
        }
        p.hp = clamp(p.hp - 22, 1, p.maxHp);
        deltas.push({ label: '-22 hp', tone: 'neg' });
        return 'Hands slipped in the rain before you forced the steel door shut with bloodied knuckles.';
      }
      if (choiceId === 'barricade_clinic') {
        p.karma = clamp((p.karma ?? 0) + 16, -100, 100);
        p.hp = clamp(p.hp + 14, 1, p.maxHp);
        deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '+14 hp', tone: 'pos' });
        return 'Slammed steel crossbars across Mercy Clinic doors and patched scrapes with fresh bandages.';
      }
      p.stress = clamp(p.stress - 6, 0, 100);
      if (!armed && rng() < 0.35) {
        p.hp = clamp(p.hp - 12, 1, p.maxHp);
        deltas.push({ label: '-12 hp', tone: 'neg' });
      }
      deltas.push({ label: '-6 stress', tone: 'pos' });
      return 'Vaulted two tarred gravel roofs to stay completely above street level.';
    }
    case 'crisis_quake_collapse': {
      if (choiceId === 'pry_vault') {
        if (rng() < 0.72) {
          p.cash += 240;
          p.clout += 14;
          deltas.push({ label: '+$240', tone: 'pos' }, { label: '+14 clout', tone: 'gold' });
          return 'Wedged an iron bar into the crooked pawn vault and walked out with rolled bills under dust.';
        }
        p.hp = clamp(p.hp - 15, 1, p.maxHp);
        deltas.push({ label: '-15 hp', tone: 'neg' });
        return 'Heavy aftershock rattled cracked cinderblocks down right on your shoulder!';
      }
      if (choiceId === 'dig_clerk') {
        p.karma = clamp((p.karma ?? 0) + 18, -100, 100);
        p.clout += 10;
        adjustCityChaos(next, -10);
        deltas.push({ label: '+18 karma', tone: 'pos' }, { label: '+10 clout', tone: 'gold' }, { label: '-10 chaos', tone: 'pos' });
        return 'Rolled collapsed display steel off the clerk’s leg and carried him out into clear avenue light.';
      }
      if (!p.skills) p.skills = defaultSkillsCompat(p);
      p.skills.business = clamp((p.skills.business ?? 8) + 6, 0, 100);
      deltas.push({ label: '+6 business', tone: 'blue' });
      return 'Braced the doorframe cleanly and helped catalog surviving deed records for block owners.';
    }
    case 'crisis_emp_faraday': {
      if (choiceId === 'cash_swap') {
        p.cash += 185;
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.business = clamp((p.skills.business ?? 8) + 6, 0, 100);
        deltas.push({ label: '+$185', tone: 'pos' }, { label: '+6 business', tone: 'blue' });
        return 'Settled handwritten paper IOUs and gas inverter swaps inside the copper-lined basement for crisp cash.';
      }
      if (choiceId === 'burn_radios') {
        p.clout += 16;
        p.heat = clamp(p.heat + 8, 0, 100);
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.tech = clamp((p.skills.tech ?? 8) + 10, 0, 100);
        deltas.push({ label: '+16 clout', tone: 'gold' }, { label: '+10 tech', tone: 'blue' });
        return 'Tuned analog CB walkies across three blocks so crews stayed linked while cell phones read zero signal.';
      }
      p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
      p.stress = clamp(p.stress - 8, 0, 100);
      deltas.push({ label: '+14 karma', tone: 'pos' }, { label: '-8 stress', tone: 'pos' });
      return 'Handed fresh D-cell flashlights down every unlit apartment stairwell on your block.';
    }
    case 'crisis_asteroid_final': {
      if (choiceId === 'rooftop_vigil') {
        p.stress = clamp(p.stress - 25, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 22, -100, 100);
        p.clout += 20;
        deltas.push({ label: '-25 stress', tone: 'pos' }, { label: '+22 karma', tone: 'pos' }, { label: '+20 clout', tone: 'gold' });
        return 'Lit candles across the tarred roof overlooking the harbor while strangers and rivals sang beneath the comet tail.';
      }
      if (choiceId === 'crack_vaults') {
        p.cash += 600;
        p.clout += 30;
        deltas.push({ label: '+$600', tone: 'pos' }, { label: '+30 clout', tone: 'gold' });
        return 'Walked straight into unguarded downtown marble vaults and tossed stacks off balconies to cheering crowds.';
      }
      p.stress = clamp(p.stress - 30, 0, 100);
      for (const n of next.npcs) {
        if (n.alive && !n.inPrison) n.bond = clamp(n.bond + 25, -100, 100);
      }
      deltas.push({ label: '-30 stress', tone: 'pos' }, { label: '+25 bond all', tone: 'blue' });
      return 'Turned off the sirens and spent quiet hours around the kitchen table with everyone you cared about.';
    }

    /* ---------------- PARODY / HOMAGE EVENTS ---------------- */
    case 'njc_brickhouse': {
      if (choiceId === 'tax_lobby') {
        p.cash += 160;
        p.clout += 16;
        p.heat = clamp(p.heat + 18, 0, 100);
        adjustCityChaos(next, 8);
        deltas.push({ label: '+$160', tone: 'pos' }, { label: '+16 clout', tone: 'gold' }, { label: '+18 heat', tone: 'heat' });
        return 'Collected folded envelopes right behind the steel hall door before the shift captain could protest.';
      }
      if (choiceId === 'tip_taskforce') {
        p.cash += 90;
        p.heat = clamp(p.heat - 14, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
        const targetG = next.gangs.find((g) => g.isActive && g.id !== p.gangId);
        if (targetG) targetG.strength = Math.max(15, targetG.strength - 10);
        deltas.push({ label: '+$90', tone: 'pos' }, { label: '-14 heat', tone: 'pos' });
        return 'Slipped hand-drawn stairwell locks into a taskforce envelope—next morning battering rams shook the Brickhouse.';
      }
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      deltas.push({ label: '+4 karma', tone: 'pos' });
      return 'Stepped around those steel vestibule doors and left that tower money untouched.';
    }
    case 'njc_keepers': {
      if (choiceId === 'talk_down') {
        p.cash += 140;
        p.clout += 14;
        p.stress = clamp(p.stress - 8, 0, 100);
        deltas.push({ label: '+$140', tone: 'pos' }, { label: '+14 clout', tone: 'gold' }, { label: '-8 stress', tone: 'pos' });
        return 'Set your piece calmly on the glass coffee table, squared the tally fair, and killed the tension in the penthouse.';
      }
      if (choiceId === 'draw_first') {
        p.clout += 22;
        p.heat = clamp(p.heat + 24, 0, 100);
        if (rng() < 0.35) {
          p.hp = clamp(p.hp - 20, 1, p.maxHp);
          deltas.push({ label: '-20 hp', tone: 'neg' });
        }
        deltas.push({ label: '+22 clout', tone: 'gold' }, { label: '+24 heat', tone: 'heat' });
        return 'Snapped first across shattered champagne crystal—word across town is nobody bluffs you twice.';
      }
      p.clout = Math.max(0, p.clout - 6);
      deltas.push({ label: '-6 clout', tone: 'neutral' });
      return 'Walked slowly out into the elevator corridor before fingers tightened inside pockets.';
    }
    case 'bnth_lecture': {
      if (choiceId === 'listen_up') {
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.business = clamp((p.skills.business ?? 8) + 6, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        p.nextPropDiscountPct = Math.max(p.nextPropDiscountPct ?? 0, 15);
        deltas.push({ label: '+6 biz', tone: 'blue' }, { label: '+10 karma', tone: 'pos' }, { label: '15% deed off', tone: 'gold' });
        return 'Stood under the billboard listening to every word about property deeds. He slid a broker contact number into your palm.';
      }
      if (choiceId === 'buy_lunch') {
        const pay = Math.min(p.cash, 20);
        p.cash -= pay;
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.street = clamp((p.skills.street ?? 8) + 8, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
        p.nextPropDiscountPct = Math.max(p.nextPropDiscountPct ?? 0, 15);
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+14 karma', tone: 'pos' }, { label: '+8 street', tone: 'gold' }, { label: '15% deed off', tone: 'gold' });
        return 'Ate hot plates off the El Camino hood while learning which landlords are desperate to sell clean.';
      }
      p.clout += 8;
      p.karma = clamp((p.karma ?? 0) - 4, -100, 100);
      deltas.push({ label: '+8 clout', tone: 'gold' });
      return 'Gave a tight nod past the liquor sign and kept pushing down the strip.';
    }
    case 'bnth_burger': {
      if (choiceId === 'pull_homie') {
        p.clout = Math.max(0, p.clout - 4);
        p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
        p.stress = clamp(p.stress - 10, 0, 100);
        deltas.push({ label: '+14 karma', tone: 'pos' }, { label: '-10 stress', tone: 'pos' });
        return 'Dragged your hothead homie back into the passenger seat and pulled out clean. Probably saved both lives tonight.';
      }
      if (choiceId === 'step_out') {
        p.clout += 18;
        p.heat = clamp(p.heat + 18, 0, 100);
        if (rng() < 0.42) {
          p.hp = clamp(p.hp - 18, 1, p.maxHp);
          deltas.push({ label: '-18 hp', tone: 'neg' });
        }
        deltas.push({ label: '+18 clout', tone: 'gold' }, { label: '+18 heat', tone: 'heat' });
        return 'Squared off under neon burger lamps before chrome clicked shut and patrol sirens broke the lot apart.';
      }
      p.stress = clamp(p.stress - 8, 0, 100);
      p.heat = clamp(p.heat + 6, 0, 100);
      deltas.push({ label: '-8 stress', tone: 'pos' }, { label: '+6 heat', tone: 'heat' });
      return 'Spun rubber past the menu board before anyone even popped a latch.';
    }
    case 'bnth_scout': {
      if (choiceId === 'night_prep') {
        const pay = Math.min(p.cash, 35);
        p.cash -= pay;
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.business = clamp((p.skills.business ?? 8) + 8, 0, 100);
        p.skills.tech = clamp((p.skills.tech ?? 8) + 6, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+8 biz', tone: 'blue' }, { label: '+6 tech', tone: 'blue' }, { label: '+10 karma', tone: 'pos' });
        return 'Spent quiet weeks stacking night-school files and clean essays while peers argued outside.';
      }
      if (choiceId === 'burn_flyer') {
        p.clout += 14;
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.street = clamp((p.skills.street ?? 8) + 4, 0, 100);
        deltas.push({ label: '+14 clout', tone: 'gold' }, { label: '+4 street', tone: 'gold' });
        return 'Left the packet by the curb—your roots and people right here come first.';
      }
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      p.stress = clamp(p.stress - 4, 0, 100);
      deltas.push({ label: '+4 karma', tone: 'pos' });
      return 'Folded the advisor’s card cleanly behind your ID for whenever the moment clicks.';
    }
    case 'tct_elevator': {
      if (choiceId === 'copy_ledger') {
        p.cash += 210;
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.tech = clamp((p.skills.tech ?? 8) + 6, 0, 100);
        p.heat = clamp(p.heat + 14, 0, 100);
        deltas.push({ label: '+$210', tone: 'pos' }, { label: '+6 tech', tone: 'blue' }, { label: '+14 heat', tone: 'heat' });
        return 'Snapped crisp phone shots of unmarked lab binders—an anonymous briefcase dropped $210 by dusk to keep quiet.';
      }
      if (choiceId === 'grab_vault') {
        p.cash += 150;
        p.stress = clamp(p.stress + 12, 0, 100);
        adjustCityChaos(next, 10);
        deltas.push({ label: '+$150', tone: 'pos' }, { label: '+10 chaos', tone: 'heat' });
        return 'Cleared suspiciously crisp sequential bills beside frosted grease vats before riding back upstairs.';
      }
      p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
      p.stress = clamp(p.stress - 4, 0, 100);
      deltas.push({ label: '+6 karma', tone: 'pos' });
      return 'Slammed the stainless hatch shut over the stairs and grabbed two biscuits on the way out.';
    }
    case 'tct_broadcast': {
      if (choiceId === 'trace_signal') {
        p.cash += 110;
        if (!p.skills) p.skills = defaultSkillsCompat(p);
        p.skills.tech = clamp((p.skills.tech ?? 8) + 8, 0, 100);
        adjustCityChaos(next, 8);
        deltas.push({ label: '+$110', tone: 'pos' }, { label: '+8 tech', tone: 'blue' }, { label: '+8 chaos', tone: 'heat' });
        return 'Climbed to an unpermitted rooftop transceiver and pulled valuable copper RF boards before sunrise.';
      }
      if (choiceId === 'smash_speaker') {
        p.clout += 12;
        p.heat = clamp(p.heat + 12, 0, 100);
        adjustCityChaos(next, -8);
        deltas.push({ label: '+12 clout', tone: 'gold' }, { label: '-8 chaos', tone: 'pos' });
        return 'Dropped a crowbar cleanly through the pole horn—everyone blinked awake simultaneously like snapping out of static.';
      }
      p.stress = clamp(p.stress - 8, 0, 100);
      deltas.push({ label: '-8 stress', tone: 'pos' });
      return 'Put your own bassline up to 10 and walked briskly past the humming streetlamps.';
    }
    case 'gtasa_train': {
      if (choiceId === 'gun_bike') {
        if (rng() < 0.68 + (p.hasCar ? 0.1 : 0)) {
          p.cash += 220;
          p.clout += 20;
          p.heat = clamp(p.heat + 16, 0, 100);
          deltas.push({ label: '+$220', tone: 'pos' }, { label: '+20 clout', tone: 'gold' }, { label: '+16 heat', tone: 'heat' });
          return 'Held line along the steep dirt ridge till your partner cleared the roof shooters clean before the tunnel!';
        }
        p.hp = clamp(p.hp - 16, 1, p.maxHp);
        p.stress = clamp(p.stress + 8, 0, 100);
        deltas.push({ label: '-16 hp', tone: 'neg' });
        return 'Clipped loose ballast rock beside the signal gate while your rider yelled from the back!';
      }
      if (choiceId === 'take_tunnel') {
        p.cash += 135;
        p.clout += 10;
        p.heat = clamp(p.heat + 8, 0, 100);
        deltas.push({ label: '+$135', tone: 'pos' }, { label: '+10 clout', tone: 'gold' });
        return 'Skipped the bumpy ditch completely, beat the freight to the switchyard overpass, and swept two dropped duffels.';
      }
      p.clout = Math.max(0, p.clout - 6);
      deltas.push({ label: '-6 clout', tone: 'neutral' });
      return 'Let the freight thunder past the crossing lights and saved your axles.';
    }
    case 'gtasa_drivethru': {
      if (choiceId === 'return_fire') {
        if (rng() < 0.66 + (carry ? 0.14 : 0)) {
          p.cash += 95;
          p.clout += 18;
          p.heat = clamp(p.heat + 20, 0, 100);
          deltas.push({ label: '+$95', tone: 'pos' }, { label: '+18 clout', tone: 'gold' }, { label: '+20 heat', tone: 'heat' });
          return 'Ran them clear off the menu board without spilling a single soda—partner didn’t stop chewing either.';
        }
        p.hp = clamp(p.hp - 18, 1, p.maxHp);
        p.heat = clamp(p.heat + 20, 0, 100);
        deltas.push({ label: '-18 hp', tone: 'neg' });
        return 'Glass rained across two combo trays before tires finally grabbed concrete out the lot.';
      }
      if (choiceId === 'floor_coupe') {
        p.clout += 8;
        p.heat = clamp(p.heat + 8, 0, 100);
        deltas.push({ label: '+8 clout', tone: 'gold' }, { label: '+8 heat', tone: 'heat' });
        return 'Climbed right over the brick planter knocking trash cans airborne straight back toward your block.';
      }
      p.food = clamp(p.food + 22, 0, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      deltas.push({ label: '+22 food', tone: 'pos' });
      return 'Snatched the grease-stained paper sack off the counter and sprinted cleanly down the side alley.';
    }
    case 'gtasa_green_coupe': {
      if (choiceId === 'leak_tape') {
        p.clout += 25;
        p.heat = clamp(p.heat + 20, 0, 100);
        adjustCityChaos(next, 34);
        if (!next.city.activeCrisis && next.settings.crisisFrequency !== 'off') {
          next.city.activeCrisis = makeCrisisState('riot', next, rng, 2);
          next.banners.unshift({ id: uid('bn'), title: CRISIS_META.riot.title, detail: 'Leaked Pendelton tape set off citywide riots!', tone: 'brick' });
        }
        deltas.push({ label: '+25 clout', tone: 'gold' }, { label: '+34 chaos', tone: 'heat' }, { label: 'RIOTS SPARKED', tone: 'heat' });
        return 'Dropped that Pendelton audio tape onto midnight talk radio. Within an hour the whole boulevard boiled over!';
      }
      if (choiceId === 'take_hush') {
        p.cash += 240;
        p.karma = clamp((p.karma ?? 0) - 14, -100, 100);
        p.heat = clamp(p.heat - 12, 0, 100);
        deltas.push({ label: '+$240', tone: 'pos' }, { label: '-14 karma', tone: 'neg' }, { label: '-12 heat', tone: 'pos' });
        return 'Traded the cracked cassette for a thick manila envelope under the overpass sodium light.';
      }
      p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
      deltas.push({ label: '+6 karma', tone: 'pos' });
      return 'Ground the cassette tape under your heel into the storm drain and walked away clean.';
    }
    case 'gtasa_culdesac': {
      if (choiceId === 'hold_circle') {
        p.clout += 26;
        p.cash += 180;
        p.heat = clamp(p.heat + 18, 0, 100);
        if (rng() < 0.35) {
          p.hp = clamp(p.hp - 16, 1, p.maxHp);
          deltas.push({ label: '-16 hp', tone: 'neg' });
        }
        deltas.push({ label: '+26 clout', tone: 'gold' }, { label: '+$180', tone: 'pos' }, { label: '+18 heat', tone: 'heat' });
        return 'Fought wave after wave around the hydrant circle until tailgates peeled clear out the neighborhood.';
      }
      if (choiceId === 'flank_alley') {
        p.clout += 16;
        p.heat = clamp(p.heat + 12, 0, 100);
        deltas.push({ label: '+16 clout', tone: 'gold' }, { label: '+12 heat', tone: 'heat' });
        return 'Hopped three backyard chain-links and broke the perimeter from behind with zero elders hurt.';
      }
      p.karma = clamp((p.karma ?? 0) + 16, -100, 100);
      p.clout += 10;
      adjustCityChaos(next, -6);
      deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '+10 clout', tone: 'gold' }, { label: '-6 chaos', tone: 'pos' });
      return 'Swept mothers and porch elders inside behind brick walls before a single window cracked.';
    }

    default:
      return null;
  }
}

function defaultSkillsCompat(p: GameState['player']): NonNullable<GameState['player']['skills']> {
  return p.skills ?? { tech: 8, business: 8, music: 8, law: 5, street: 12 };
}
