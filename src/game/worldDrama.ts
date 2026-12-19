import { STREET_RANKS } from './data';
import { createInjury, getPerceptionBonus } from './bodyAndEncounters';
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function simpleRng(seed: number): () => number {
  let s = (seed >>> 0) || 4099;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  if (!a.treaties) a.treaties = {};
  if (!b.treaties) b.treaties = {};
  const payload = {
    status,
    untilTurn: durationTurns ? turn + durationTurns : undefined,
    lastChangeTurn: turn,
  };
  a.treaties[b.id] = { ...payload };
  b.treaties[a.id] = { ...payload };
}

export function getGangTreatyStatus(a: Gang, bId: GangId): GangTreatyStatus {
  return a.treaties?.[bId]?.status ?? 'neutral';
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
          rel <= -52 ? 'war' : rel <= -20 ? 'beef' : 'neutral';
        setGangTreaty(a, b, initStatus, state.turn);
      }
    }
  }

  for (const g of activeGangs) {
    const gangTiles = state.tiles.filter((t) => !t.isRoad && !t.isWater && t.gangId === g.id);
    const turfId = gangTiles[0]?.id ?? state.player.homeTileId;
    const isPlayerGang = state.player.gangId === g.id;
    const isHostile = !isPlayerGang && (g.grudge === 'beef' || g.grudge === 'blood' || g.relation < -10);
    const defaultGroup: Npc['group'] = isPlayerGang ? 'crew' : isHostile ? 'rival' : 'homie';

    const members = state.npcs.filter((n) => n.alive && n.gangId === g.id);
    // Ensure Shot Caller NPC matching g.leaderName exists (unless leader is the player)
    if (g.leaderName && g.leaderName !== state.player.name) {
      const hasLeaderNpc = members.some((m) => m.name === g.leaderName);
      if (!hasLeaderNpc) {
        const existingNamed = state.npcs.find((n) => n.name === g.leaderName && n.alive);
        if (existingNamed) {
          existingNamed.gangId = g.id;
          existingNamed.crewRank = Math.max(existingNamed.crewRank, 5);
          existingNamed.role = `${g.name} Shot Caller`;
          existingNamed.group = defaultGroup;
        } else {
          const leader = createNpcFn(
            uid(`gang_${g.id}_lead`),
            `${g.name} Shot Caller`,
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
            }
          );
          state.npcs.push(leader);
          members.push(leader);
        }
      }
    }

    const needed = Math.max(0, minPerGang - members.length);
    const roleSpecs: Array<{ role: string; rank: number; age: number }> = [
      { role: `${g.name} Lieutenant`, rank: 4, age: 25 + Math.floor(rng() * 7) },
      { role: `${g.name} Enforcer`, rank: 3, age: 22 + Math.floor(rng() * 6) },
      { role: `${g.name} Soldier`, rank: 2, age: 19 + Math.floor(rng() * 5) },
      { role: `${g.name} Runner`, rank: 1, age: 18 + Math.floor(rng() * 4) },
    ];

    for (let k = 0; k < needed; k++) {
      const spec = roleSpecs[(members.length + k) % roleSpecs.length];
      const npc = createNpcFn(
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
        }
      );
      state.npcs.push(npc);
      members.push(npc);
    }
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

  // Reset cavalry banners for this turn before resolving new moves
  for (const g of activeGangs) g.cavalryActive = false;

  // 1. Resolve treaty expirations (cease-fires cooling down)
  for (let i = 0; i < activeGangs.length; i++) {
    const a = activeGangs[i];
    if (!a.treaties) continue;
    for (let j = i + 1; j < activeGangs.length; j++) {
      const b = activeGangs[j];
      const tr = a.treaties[b.id];
      if (tr && tr.status === 'ceasefire' && tr.untilTurn && state.turn >= tr.untilTurn) {
        setGangTreaty(a, b, 'neutral', state.turn);
        addFeed({
          category: 'gang',
          location: state.city.name,
          title: `Cease-Fire Expired: ${a.tag} & ${b.tag}`,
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

    if (!leaderFree && freeMembers.length > 0) {
      const coupThreshold = g.leaderName === state.player.name ? 4 : 3;
      g.shotCallerTurnsDown = (g.shotCallerTurnsDown ?? 0) + 1;
      if (g.shotCallerTurnsDown >= coupThreshold && (g.leaderName !== state.player.name || (g.cohesion ?? 0.8) < 0.88)) {
        const candidates = [...freeMembers].sort((a, b) => b.crewRank - a.crewRank);
        const successor = candidates[0];
        if (successor) {
          const wasPlayer = g.leaderName === state.player.name;
          g.leaderName = successor.name;
          successor.crewRank = 5;
          successor.role = `${g.name} Shot Caller`;
          g.shotCallerTurnsDown = 0;
          g.cohesion = clamp((g.cohesion ?? 0.8) - 0.14, 0.25, 1);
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

    // High-heat police raids targeting real named gang NPCs
    if (g.heat > 72 && rng() < (g.heat - 60) / 100 && freeMembers.length > 0) {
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

    // Rookie replacement if crew took losses
    if (freeMembers.length < 3 && (g.treasury ?? 0) > 650 && rng() < 0.35 && turfTiles.length > 0) {
      const rookie = createNpcFn(
        uid(`rook_${g.id}`),
        `${g.name} Runner`,
        state.player.gangId === g.id ? 'crew' : g.relation < -10 ? 'rival' : 'homie',
        g.id,
        pick(turfTiles, rng).id,
        18 + Math.floor(rng() * 4),
        state.player.gangId === g.id ? 14 : -10,
        rng,
        { crewRank: 1 }
      );
      state.npcs.push(rookie);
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

    if ((curStatus === 'war' || curStatus === 'beef') && (g1.heat >= 44 || g2.heat >= 44 || g1.treasury < 1100)) {
      // Broker a 4-month cease-fire
      setGangTreaty(g1, g2, 'ceasefire', state.turn, 4);
      g1.relations[g2.id] = clamp((g1.relations[g2.id] ?? -30) + 28, -100, 100);
      g2.relations[g1.id] = g1.relations[g2.id];
      g1.heat = Math.max(0, g1.heat - 10);
      g2.heat = Math.max(0, g2.heat - 10);
      const repA = state.npcs.find((n) => n.alive && !n.inPrison && n.gangId === g1.id);
      const repB = state.npcs.find((n) => n.alive && !n.inPrison && n.gangId === g2.id);
      g1.lastMove = `Cease-fire agreed with ${g2.tag} (4m).`;
      g2.lastMove = `Cease-fire agreed with ${g1.tag} (4m).`;
      addFeed({
        category: 'gang',
        location: '4th St Diner',
        title: `Cease-Fire: ${g1.name} & ${g2.name}`,
        body: `${repA?.name ?? g1.leaderName} and ${repB?.name ?? g2.leaderName} locked hands over black coffee. Corners go quiet between ${g1.tag} and ${g2.tag} for 4 months.`,
        speakerName: repA?.name,
        speakerId: repA?.id,
        deltas: [{ label: '4m cease-fire', tone: 'pos' }, { label: '-10 heat', tone: 'pos' }],
      });
    } else if (curStatus === 'neutral' && rng() < (g1.aggression ?? 0.55) * 0.45) {
      setGangTreaty(g1, g2, 'beef', state.turn);
      g1.relations[g2.id] = clamp((g1.relations[g2.id] ?? 0) - 24, -100, 100);
      g2.relations[g1.id] = g1.relations[g2.id];
      g1.lastMove = `Static flaring with ${g2.name}.`;
    } else if (curStatus === 'beef' && rng() < (g1.aggression ?? 0.55) * 0.48) {
      setGangTreaty(g1, g2, 'war', state.turn);
      g1.relations[g2.id] = clamp((g1.relations[g2.id] ?? -30) - 30, -100, 100);
      g2.relations[g1.id] = g1.relations[g2.id];
      g1.lastMove = `Open turf war with ${g2.name}!`;
      g2.lastMove = `Open turf war with ${g1.name}!`;
      addFeed({
        category: 'conflict',
        location: state.city.name,
        title: `Open War: ${g1.tag} vs ${g2.tag}`,
        body: `Negotiations collapsed overnight. ${g1.leaderName} green-lit open smoke against ${g2.name} across bordering avenues.`,
        deltas: [{ label: `${g1.tag} vs ${g2.tag}`, tone: 'heat' }],
      });
    }
  }

  // 4. Cavalry Convoy Raid OR Standard Turf Skirmish
  const actor = pick(activeGangs, rng);
  const actorTiles = state.tiles.filter((t) => !t.isRoad && t.gangId === actor.id);
  if (actorTiles.length === 0) return;

  const actorFree = state.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === actor.id);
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
      actorTiles.some((o) => Math.abs(t.col - o.col) + Math.abs(t.row - o.row) <= 2)
  );

  if (candidateAdj.length > 0) {
    const target = pick(candidateAdj, rng);
    const prevGang = target.gangId ? state.gangs.find((g) => g.id === target.gangId) : null;

    if (prevGang) {
      const treaty = getGangTreatyStatus(actor, prevGang.id);
      if (treaty === 'ceasefire' || treaty === 'allied') {
        actor.lastMove = `Honored ${treaty} pact with ${prevGang.tag}.`;
        return;
      }

      const rel = (actor.relations?.[prevGang.id] ?? -15) - Math.round(rng() * 7 * (actor.aggression ?? 0.6));
      if (!actor.relations) actor.relations = {};
      actor.relations[prevGang.id] = clamp(rel, -100, 100);

      // Cavalry Convoy roll if at war / high treasury / intense beef
      const isCavalry = (treaty === 'war' || rel <= -45) && (actor.treasury ?? 0) >= 1100 && actor.heat < 74 && rng() < 0.42;
      if (isCavalry) {
        actor.cavalryActive = true;
        actor.treasury = Math.max(0, actor.treasury - 280);
        setGangTreaty(actor, prevGang, 'war', state.turn);
        target.gangId = actor.id;
        target.turfOwnerId = actor.id;
        target.hasGraffiti = true;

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
        const defender = state.npcs.find((n) => n.alive && !n.inPrison && n.gangId === prevGang.id);
        let casualtyText = '';
        if (defender) {
          const outcomeRoll = rng();
          if (outcomeRoll < 0.25) {
            defender.alive = false;
            defender.hp = 0;
            state.memorials.push({
              id: uid('mur'),
              name: defender.name,
              tileId: target.id,
              col: target.col,
              row: target.row,
              yearDied: state.timeline_year,
              cause: `Fell defending ${target.label} from ${actor.name} cavalry.`,
              rank: defender.role,
            });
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
        return;
      }

      if ((rel < -40 && (actor.treasury ?? 0) > 1200 && actor.heat < 75) || rng() < 0.34) {
        target.gangId = actor.id;
        target.turfOwnerId = actor.id;
        target.hasGraffiti = true;
        actor.strength = clamp(actor.strength + 3, 10, 100);
        actor.heat = clamp(actor.heat + 8, 0, 100);
        prevGang.strength = clamp(prevGang.strength - 3, 10, 100);
        actor.lastMove = `${leadRider?.name ?? actor.leaderName} took ${target.label} from ${prevGang.tag}.`;
        addFeed({
          category: 'gang',
          location: target.label,
          title: `Turf Flip: ${target.label}`,
          body: `${leadRider?.name ?? actor.leaderName} & ${actor.tag} tagged over ${prevGang.name} walls after midnight.`,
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
        return;
      }
    } else if (rng() < 0.45) {
      target.gangId = actor.id;
      target.turfOwnerId = actor.id;
      target.hasGraffiti = true;
      actor.lastMove = `Claimed open block ${target.label}.`;
      return;
    }
  }

  actor.lastMove = 'Patrolled corners quietly.';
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

  const livingFam = state.npcs.filter((n) => n.alive && !n.inPrison && !n.cutOff && n.group === 'family' && n.age >= 15);
  const adultFam = livingFam.filter((n) => n.age >= 18);
  const livingRivals = state.npcs.filter(
    (n) => n.alive && !n.inPrison && !n.cutOff && (n.group === 'rival' || n.grudge === 'beef' || n.grudge === 'blood')
  );
  const crewPeers = pGang
    ? state.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === pGang.id && n.name !== p.name)
    : [];
  const otherGangRecruiters = !pGang
    ? state.npcs.filter((n) => n.alive && !n.inPrison && n.gangId && n.crewRank >= 3)
    : [];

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
        { id: 'hide', label: 'Tuck Iron Behind Vent', preview: pr.hasShank ? 'Risk +2m solitary' : 'Clean toss', risk: pr.hasShank ? 'high' : 'low' },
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

    // 2. Named rival / nemesis confronts you, sets you up, or springs a war ambush
    if (livingRivals.length > 0) {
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

    const activeWar = pGang && state.gangs.some((g) => g.isActive && g.id !== pGang.id && getGangTreatyStatus(pGang, g.id) === 'war');
    if (activeWar || livingRivals.some((r) => r.grudge === 'blood')) {
      const shooter = livingRivals.find((r) => r.grudge === 'blood') ?? livingRivals[0];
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
      state.npcs.find((n) => n.alive && !n.inPrison && n.married) ??
      state.npcs.find((n) => n.alive && !n.inPrison && n.engaged) ??
      (p.partnerNpcId ? state.npcs.find((n) => n.alive && !n.inPrison && n.id === p.partnerNpcId && n.group === 'partner') : undefined);
    const sideAffair = committed
      ? state.npcs.find(
          (n) => n.alive && n.id !== committed.id && (n.affairWithPlayer || (n.romance >= 35 && n.group === 'partner'))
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

    const youthKid = state.npcs.find((n) => n.alive && n.isChild && !n.inPrison && n.age >= 7 && n.age < 18);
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
    push(1.6, {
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
        if (pr.hasShank && rng() < caughtOdds) {
          pr.hasShank = false;
          p.weapons = p.weapons.filter((w) => w.defId !== 'shank');
          if (carry?.defId === 'shank') p.carryWeaponId = null;
          pr.solitaryMonths = 2;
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
        const win = rng() < clamp(0.48 + perc.fightBonus + yardBonus + (pr.hasShank ? 0.2 : 0), 0.2, 0.9);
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
      if (choiceId === 'hold') {
        if (rng() < 0.25) {
          pr.goodBehavior = clamp(pr.goodBehavior - 12, 0, 100);
          pr.cellmateBond = clamp(pr.cellmateBond + 14, -100, 100);
          deltas.push({ label: '-12 behavior', tone: 'heat' }, { label: '+14 mate bond', tone: 'pos' });
          return 'Caught a minor write-up during laundry swap, though your cellmate swore loyalty.';
        }
        pr.cellmateBond = clamp(pr.cellmateBond + 22, -100, 100);
        pr.commissaryBalance += 18;
        deltas.push({ label: '+22 mate bond', tone: 'pos' }, { label: '+$18 comm', tone: 'pos' });
        return `${pr.cellmateName} slipped eighteen commissary credits onto your sheet by Friday.`;
      }
      if (choiceId === 'share') {
        p.food = clamp(p.food + 14, 0, 100);
        pr.cellmateBond = clamp(pr.cellmateBond + 10, -100, 100);
        deltas.push({ label: '+14 food', tone: 'pos' }, { label: '+10 mate bond', tone: 'pos' });
        return 'Mixed crushed chips and noodles in a hot cup while talking outside plans.';
      }
      pr.cellmateBond = clamp(pr.cellmateBond - 10, -100, 100);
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
        const months = 4 + Math.floor(rng() * 5);
        next.pendingTrial = {
          id: `tr_setup_${next.turn}`,
          charge: carry?.illegal ? `Sting Arrest & Unlawful ${carry.name}` : 'Conspiracy & Street Sting Warrant',
          severity: carry?.illegal ? 'weapons' : 'felony',
          evidence: clamp(58 + Math.round(p.heat * 0.35), 45, 95),
          bailAmount: Math.max(250, months * 110),
          baseMonths: months,
          weaponFoundName: carry?.illegal ? carry.name : undefined,
        };
        if (carry?.illegal) {
          p.weapons = p.weapons.filter((w) => w.id !== carry.id);
          p.carryWeaponId = null;
        }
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

    default:
      return null;
  }
}
