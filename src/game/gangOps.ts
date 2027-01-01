import { getPerceptionBonus } from './bodyAndEncounters';
import { NATURAL_HAIR_COLORS, STREET_RANKS } from './data';
import { markActiveVehicleHot, markCarryWeaponHot } from './economy';
import {
  eliminateGangLeader,
  getPairTreaty,
  getRankLabel,
  getUsedGangNames,
  isFallenLeaderName,
  mergeFactions,
  setPairTreaty,
  syncGangLeadersFromNpcs,
} from './gangPolitics';
import { getActiveSectorKey, isNpcInActiveSector, isRecordInActiveSector, isRegionActive } from './region';
import { recordPlayerCrime } from './prisonAndCourt';
import type { GameState, Gang, GangId, GangMission, Gender, Npc, NpcGroup, RacketRecord, RegionSectorKey, Tile } from './types';

import { canUseTurnAction, clamp, cloneGameState, pick, recordTurnAction, uid } from './utils';

export type CreateNpcFn = (
  id: string,
  role: string,
  group: NpcGroup,
  gangId: GangId | null,
  tileId: string,
  age: number,
  bond: number,
  rng: () => number,
  overrides?: Partial<Npc>,
  forcedSurname?: string
) => Npc;

export function ensureGangRoster(prev: GameState, createNpcFn: CreateNpcFn, minMembers = 6): GameState {
  const gId = prev.player.gangId;
  if (!gId) return prev;
  const existing = prev.npcs.filter((n) => n.alive && n.gangId === gId);
  if (existing.length >= minMembers) return prev;

  const next = cloneGameState(prev);
  const gang = next.gangs.find((g) => g.id === gId);
  if (!gang) return prev;
  const rng = () => Math.random();
  const turfTiles = next.tiles.filter((t) => !t.isRoad && t.gangId === gId);
  const homeTile = turfTiles[0]?.id ?? next.player.homeTileId;

  const roles: Array<{ role: string; rank: number; ageMin: number; ageMax: number }> = [
    { role: `${gang.tag} ${getRankLabel(gang, 4)}`, rank: 4, ageMin: 26, ageMax: 40 },
    { role: `${gang.tag} ${getRankLabel(gang, 3)}`, rank: 3, ageMin: 23, ageMax: 35 },
    { role: `${gang.tag} ${getRankLabel(gang, 3)}`, rank: 3, ageMin: 22, ageMax: 34 },
    { role: `${gang.tag} ${getRankLabel(gang, 2)}`, rank: 2, ageMin: 19, ageMax: 29 },
    { role: `${gang.tag} ${getRankLabel(gang, 1)}`, rank: 1, ageMin: 18, ageMax: 24 },
    { role: `${gang.tag} ${getRankLabel(gang, 1)}`, rank: 1, ageMin: 18, ageMax: 23 },
  ];

  // Never resurrect a fallen or empty leader name
  const canSeedLeaderName =
    Boolean(gang.leaderName) &&
    gang.leaderName !== next.player.name &&
    !isFallenLeaderName(next, gang, gang.leaderName) &&
    (gang.leaderDeaths ?? 0) === 0;
  const hasLeader =
    !canSeedLeaderName ||
    next.npcs.some((n) => n.alive && n.gangId === gId && n.name.trim().toLowerCase() === gang.leaderName.trim().toLowerCase());
  const usedNames = getUsedGangNames(next, gang);
  let needed = minMembers - next.npcs.filter((n) => n.alive && n.gangId === gId).length;
  let i = 0;
  while (needed > 0 && i < roles.length) {
    const template = roles[i];
    i += 1;
    const g: Gender = rng() < 0.72 ? 'man' : rng() < 0.94 ? 'woman' : 'non-binary';
    const tile = turfTiles.length > 0 ? pick(turfTiles, rng).id : homeTile;
    const age = template.ageMin + Math.floor(rng() * (template.ageMax - template.ageMin));
    const useLeaderName = !hasLeader && i === 1;
    let npc: Npc | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = createNpcFn(
        uid('crew'),
        useLeaderName ? `${gang.tag} ${getRankLabel(gang, 5)}` : template.role,
        'crew',
        gId,
        tile,
        age,
        10 + Math.floor(rng() * 24),
        rng,
        {
          gender: g,
          crewRank: useLeaderName ? 5 : template.rank,
          hairColor: pick(NATURAL_HAIR_COLORS, rng),
          goldChain: template.rank >= 3 || rng() < 0.35,
          sectorKey: getActiveSectorKey(next),
          homeSectorKey: getActiveSectorKey(next),
          ...(useLeaderName ? { name: gang.leaderName } : {}),
        }
      );
      if (useLeaderName || !usedNames.has(candidate.name.trim().toLowerCase())) {
        npc = candidate;
        break;
      }
    }
    if (npc) {
      next.npcs.unshift(npc);
      usedNames.add(npc.name.trim().toLowerCase());
    }
    needed -= 1;
  }

  return next;
}

export function meetNewGangMember(prev: GameState, createNpcFn: CreateNpcFn): { state: GameState; ok: boolean; msg: string } {
  const gId = prev.player.gangId;
  if (!gId) return { state: prev, ok: false, msg: 'Join a gang first.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Meet crew members outside County.' };
  if (!canUseTurnAction(prev, 'gang:meet_member', 1)) {
    return { state: prev, ok: false, msg: 'Already linked up with a crew member this month.' };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'gang:meet_member');
  const gang = next.gangs.find((g) => g.id === gId);
  if (!gang) return { state: prev, ok: false, msg: 'Crew not found.' };
  const rng = () => Math.random();
  const turfTiles = next.tiles.filter((t) => !t.isRoad && t.gangId === gId);
  const tile = turfTiles.length > 0 ? pick(turfTiles, rng).id : next.player.homeTileId;
  const g: Gender = rng() < 0.65 ? 'man' : rng() < 0.92 ? 'woman' : 'non-binary';
  const memberAge = rng() < 0.30 ? 15 + Math.floor(rng() * 3) : 18 + Math.floor(rng() * 14);
  const startRank = memberAge < 18 ? (rng() < 0.8 ? 1 : 2) : 1 + Math.floor(rng() * 2);
  const role = `${gang.tag} ${getRankLabel(gang, startRank)}`;
  const usedNames = getUsedGangNames(next, gang);
  let npc: Npc | null = null;
  const activeSec = getActiveSectorKey(next);
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = createNpcFn(uid('crew'), role, 'crew', gId, tile, memberAge, 16, rng, {
      gender: g,
      crewRank: startRank,
      hairColor: pick(NATURAL_HAIR_COLORS, rng),
      goldChain: memberAge >= 18 && rng() < 0.3,
      sectorKey: activeSec,
      homeSectorKey: activeSec,
    });
    if (!usedNames.has(candidate.name.trim().toLowerCase())) {
      npc = candidate;
      break;
    }
    if (attempt === 7) npc = candidate;
  }
  if (!npc) return { state: prev, ok: false, msg: 'No one around to link with.' };
  next.npcs.unshift(npc);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    sectorKey: isRegionActive(next) ? activeSec : undefined,
    location: `${gang.name} Spot`,
    title: `Linked Up With ${npc.name}`,
    body: `Dapped up ${npc.name} (${npc.role}) on the block. They’re now listed in People & Crew.`,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas: [{ label: '+16 bond', tone: 'pos' }, { label: gang.tag, tone: 'purple' }],
  });
  return { state: next, ok: true, msg: `Met ${npc.name} (${npc.role})!` };
}

export function generateGangMission(state: GameState): GangMission | null {
  const gId = state.player.gangId;
  if (!gId) return null;
  const rng = () => Math.random();
  const rivals = state.gangs.filter((g) => g.id !== gId && g.isActive);
  const rival = rivals.length > 0 ? pick(rivals, rng) : null;
  const rivalTiles = rival ? state.tiles.filter((t) => !t.isRoad && t.gangId === rival.id && t.zone !== 'suburbs') : [];
  const targetTile = rivalTiles.length > 0 ? pick(rivalTiles, rng) : undefined;

  const kinds: GangMission['kind'][] = ['turf_hit', 'tribute', 'stash_run', 'cool_heat'];
  const kind = pick(kinds, rng);

  if (kind === 'turf_hit' && rival && targetTile) {
    return {
      id: uid('msn'),
      kind,
      title: `Hit ${rival.tag} on ${targetTile.label}`,
      detail: `Push ${rival.name} lookouts off ${targetTile.label} and paint our tag.`,
      rewardCash: 160,
      rewardClout: 22,
      rewardTreasury: 260,
      targetTileId: targetTile.id,
      targetGangId: rival.id,
      expiresTurn: state.turn + 5,
    };
  }
  if (kind === 'tribute') {
    return {
      id: uid('msn'),
      kind,
      title: 'Corner Envelope Run',
      detail: 'Collect late-week envelopes from two storefront Stoops for the crew box.',
      rewardCash: 120,
      rewardClout: 14,
      rewardTreasury: 220,
      expiresTurn: state.turn + 4,
    };
  }
  if (kind === 'cool_heat') {
    return {
      id: uid('msn'),
      kind,
      title: 'Cool the Precinct Heat',
      detail: 'Move hot plates and stash loud gear so unmarked units ease off the strip.',
      rewardCash: 95,
      rewardClout: 12,
      rewardTreasury: 120,
      expiresTurn: state.turn + 4,
    };
  }
  return {
    id: uid('msn'),
    kind: 'stash_run',
    title: 'Midnight Stash Drop',
    detail: 'Run a taped duffel quietly from the warehouse block to Commercial.',
    rewardCash: 145,
    rewardClout: 16,
    rewardTreasury: 200,
    expiresTurn: state.turn + 4,
  };
}

export type GangOpId =
  | 'request_mission'
  | 'execute_mission'
  | 'hit_turf'
  | 'claim_block'
  | 'boss_hit'
  | 'crew_boss_hit'
  | 'squad_shakedown'
  | 'collect_cut'
  | 'donate_treasury'
  | 'cool_heat'
  | 'challenge_leader'
  | 'truce'
  | 'propose_alliance'
  | 'declare_beef'
  | 'declare_blood'
  | 'merge_set'
  | 'order_crew_hit'
  | 'call_cavalry'
  | 'kick_member';

export function isClaimableOpenTile(t: Tile): boolean {
  return Boolean(
    !t.isRoad &&
      !t.isWater &&
      t.isWalkable &&
      !t.gangId &&
      !t.turfOwnerId &&
      t.zone !== 'suburbs' &&
      t.zone !== 'park' &&
      t.landmark !== 'precinct' &&
      t.landmark !== 'courthouse' &&
      t.landmark !== 'bank' &&
      t.landmark !== 'park' &&
      t.landmark !== 'transit_hub' &&
      t.landmark !== 'rail_stop' &&
      t.landmark !== 'clinic'
  );
}

export function getDiplomacyAccess(
  state: GameState,
  gang: Gang
): {
  isBoss: boolean;
  canDiplo: boolean;
  canBloodWar: boolean;
  requiredRankLabel: string;
  rankIndex: number;
} {
  const rankIndex = state.player.streetRankIndex ?? 0;
  const isBoss = gang.leaderName === state.player.name;
  const canDiplo = isBoss || rankIndex >= 4;
  const canBloodWar = isBoss;
  return {
    isBoss,
    canDiplo,
    canBloodWar,
    requiredRankLabel: STREET_RANKS[4]?.title ?? 'Lieutenant',
    rankIndex,
  };
}

export function runGangOperation(
  prev: GameState,
  op: GangOpId,
  targetGangId?: GangId,
  targetNpcId?: string,
  targetTileId?: string
): { state: GameState; ok: boolean; msg: string } {
  const gId = prev.player.gangId;
  if (!gId) return { state: prev, ok: false, msg: 'Join a gang first.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Handle street gang ops outside county.' };

  const mutatesTiles =
    op === 'hit_turf' ||
    op === 'order_crew_hit' ||
    op === 'claim_block' ||
    op === 'execute_mission' ||
    op === 'merge_set' ||
    op === 'boss_hit' ||
    op === 'crew_boss_hit';
  const next = cloneGameState(prev, mutatesTiles ? { tiles: true } : undefined);
  const p = next.player;
  const gang = next.gangs.find((g) => g.id === gId);
  if (!gang) return { state: prev, ok: false, msg: 'Crew not found.' };
  const rng = () => Math.random();
  const perc = getPerceptionBonus(p);
  const carry = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
  const wepBoost = carry && (carry.maxAmmo === 0 || carry.ammo > 0) ? carry.damage * 0.004 : 0;
  const streetBonus = ((p.skills?.street ?? 12) * 0.0025);
  const allies = next.npcs.filter(
    (n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === gId && n.bond >= 20
  ).length;

  const boostLeaderBond = (delta: number) => {
    const leader = next.npcs.find((n) => n.alive && n.gangId === gId && n.name === gang.leaderName);
    if (leader) leader.bond = clamp(leader.bond + delta, -100, 100);
  };

  if (op === 'order_crew_hit' || op === 'call_cavalry' || op === 'kick_member' || op === 'crew_boss_hit' || op === 'squad_shakedown') {
    if (gang.leaderName !== p.name) {
      return { state: prev, ok: false, msg: 'Shot Caller seat required.' };
    }

    if (op === 'order_crew_hit') {
      if (!canUseTurnAction(prev, 'gang:order_crew_hit', 1)) {
        return { state: prev, ok: false, msg: 'Already sent a crew hit squad this month.' };
      }
      const freeCrew = next.npcs.filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === gId);
      if (freeCrew.length < 2) {
        return { state: prev, ok: false, msg: 'Need at least 2 active soldiers in this city outside County.' };
      }
      const allRivalTiles = next.tiles.filter(
        (t) =>
          !t.isRoad &&
          !t.isWater &&
          t.gangId &&
          t.gangId !== gId &&
          t.zone !== 'suburbs' &&
          t.zone !== 'park' &&
          t.landmark !== 'precinct' &&
          t.landmark !== 'courthouse' &&
          t.landmark !== 'bank' &&
          t.landmark !== 'transit_hub' &&
          t.landmark !== 'rail_stop'
      );
      const rivalTiles = allRivalTiles.filter((t) => {
        const rg = next.gangs.find((g) => g.id === t.gangId && g.isActive);
        if (!rg) return false;
        const tr = getPairTreaty(gang, rg.id).status;
        return tr !== 'truce' && tr !== 'ceasefire' && tr !== 'alliance' && tr !== 'allied';
      });
      const targetedTile = targetTileId ? rivalTiles.find((t) => t.id === targetTileId) : null;
      const gangScoped = targetGangId ? rivalTiles.filter((t) => t.gangId === targetGangId) : [];
      const target =
        targetedTile ??
        (gangScoped.length > 0 ? pick(gangScoped, rng) : rivalTiles.length > 0 ? pick(rivalTiles, rng) : null);
      if (!target) {
        return {
          state: prev,
          ok: false,
          msg: allRivalTiles.length > 0 ? 'All rival blocks are under truce or alliance.' : 'No rival blocks left to hit!',
        };
      }
      recordTurnAction(next, 'gang:order_crew_hit');
      const rival = next.gangs.find((g) => g.id === target.gangId);
      const winChance = clamp(0.45 + freeCrew.length * 0.06 + (gang.cavalryActive ? 0.08 : 0), 0.35, 0.9);
      const pointMan = pick(freeCrew, rng);
      if (rng() < winChance) {
        target.gangId = gId;
        target.turfOwnerId = gId;
        target.hasGraffiti = true;
        gang.treasury = (gang.treasury ?? 1500) + 200;
        gang.strength = clamp(gang.strength + 4, 10, 100);
        gang.heat = clamp(gang.heat + 14, 0, 100);
        p.clout += 12;
        if (rival) {
          rival.strength = clamp(rival.strength - 4, 10, 100);
          rival.grudge = 'beef';
          rival.relation = clamp(rival.relation - 18, -100, 100);
          setPairTreaty(gang, rival, 'beef', next.turn, { disrespect: 35, reason: 'Crew hit claimed block' });
        }
        let pinchedNote = '';
        if (rng() < 0.25) {
          pointMan.inPrison = true;
          pointMan.prisonMonths = 3 + Math.floor(rng() * 5);
          pointMan.bond = clamp(pointMan.bond - 10, -100, 100);
          pinchedNote = ` ${pointMan.name} got picked up on the getaway (${pointMan.prisonMonths}m).`;
        }
        next.banners.unshift({ id: uid('bn'), title: `Crew Flipped ${target.label}`, detail: `${gang.tag} soldiers claimed the block!`, tone: 'purple' });
        next.feed.unshift({
          id: uid('f'),
          turn: next.turn,
          month: next.month,
          year: next.timeline_year,
          category: 'gang',
          location: target.label,
          title: `Ordered Crew Hit on ${target.label}`,
          body: `Sent ${freeCrew.length} ${gang.tag} soldiers led by ${pointMan.name} to push ${rival?.name ?? 'rivals'} off ${target.label}.${pinchedNote}`,
          speakerName: pointMan.name,
          speakerId: pointMan.id,
          deltas: [{ label: `${gang.tag} +1 block`, tone: 'purple' }, { label: '+$200 box', tone: 'gold' }, { label: '+12 clout', tone: 'gold' }],
        });
        return { state: next, ok: true, msg: `Crew hit flipped ${target.label} for ${gang.tag}!${pinchedNote}` };
      }
      gang.heat = clamp(gang.heat + 16, 0, 100);
      gang.cohesion = clamp((gang.cohesion ?? 0.8) - 0.08, 0.2, 1);
      pointMan.bruises = Math.min(3, pointMan.bruises + 2);
      if (rng() < 0.45) {
        pointMan.inPrison = true;
        pointMan.prisonMonths = 4 + Math.floor(rng() * 6);
        pointMan.bond = clamp(pointMan.bond - 18, -100, 100);
      }
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'conflict',
        location: target.label,
        title: `Crew Hit Repelled on ${target.label}`,
        body: `Your hit squad walked into ${rival?.name ?? 'rival'} crossfire. ${pointMan.inPrison ? `${pointMan.name} caught a bid (${pointMan.prisonMonths}m).` : `${pointMan.name} limped back empty-handed.`}`,
        speakerName: pointMan.name,
        speakerId: pointMan.id,
        deltas: [{ label: '+16 crew heat', tone: 'heat' }, { label: '-8% cohesion', tone: 'neg' }],
      });
      return { state: next, ok: false, msg: `Crew hit failed on ${target.label}!` };
    }

    if (op === 'crew_boss_hit') {
      if (!canUseTurnAction(prev, 'gang:boss_hit', 1)) {
        return { state: prev, ok: false, msg: 'Already authorized a leadership hit this month.' };
      }
      const rival = next.gangs.find((g) => g.id === targetGangId && g.id !== gId && g.isActive);
      if (!rival) return { state: prev, ok: false, msg: 'Select an active rival gang first.' };
      const freeCrew = next.npcs.filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === gId);
      if (freeCrew.length < 2) {
        return { state: prev, ok: false, msg: 'Need at least 2 active soldiers in this city outside County.' };
      }
      if ((gang.treasury ?? 0) < 220) {
        return { state: prev, ok: false, msg: 'Crew treasury needs $220 for a boss hit squad.' };
      }
      const bossNpc =
        (targetNpcId
          ? next.npcs.find((n) => n.id === targetNpcId && n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === rival.id)
          : null) ??
        next.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === rival.id && n.name === rival.leaderName) ??
        next.npcs
          .filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === rival.id)
          .sort((a, b) => b.crewRank - a.crewRank)[0] ??
        null;
      const bossLabel = bossNpc?.name ?? (rival.leaderName || `${rival.tag} leadership`);
      if (!bossNpc && !rival.leaderName) {
        return { state: prev, ok: false, msg: `${rival.name} has no active leader on these streets right now.` };
      }
      recordTurnAction(next, 'gang:boss_hit');
      gang.treasury = Math.max(0, (gang.treasury ?? 0) - 220);
      const pointMan = pick(freeCrew, rng);
      const odds = clamp(0.36 + freeCrew.length * 0.06 + (gang.cavalryActive ? 0.1 : 0) + streetBonus * 0.6, 0.25, 0.84);
      setPairTreaty(gang, rival, 'blood', next.turn, { score: -92, disrespect: 96, reason: 'Ordered leadership hit' });
      rival.grudge = 'blood';
      rival.relation = clamp(rival.relation - 45, -100, 100);
      if (rng() < odds) {
        const elim = eliminateGangLeader(next, rival, bossNpc ?? bossLabel, `Assassinated by ${gang.name} hit squad.`);
        const turfTile = next.tiles.find((t) => !t.isRoad && t.gangId === rival.id);
        if (turfTile) {
          next.memorials.push({
            id: uid('mur'),
            name: elim.name,
            tileId: turfTile.id,
            col: turfTile.col,
            row: turfTile.row,
            sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
            yearDied: next.timeline_year,
            cause: `Hit ordered by ${gang.name}`,
            rank: bossNpc?.role ?? `${rival.tag} Shot Caller`,
            gangColor: rival.color,
            gangTag: rival.tag,
            deceasedRole: 'rival_boss',
          });
        }
        p.clout += elim.wasBoss ? 28 : 16;
        gang.heat = clamp(gang.heat + 22, 0, 100);
        gang.strength = clamp(gang.strength + 8, 10, 100);
        next.banners.unshift({
          id: uid('bn'),
          title: elim.wipedOut ? `${rival.tag} Wiped Out!` : `${rival.tag} Boss Eliminated`,
          detail: `${pointMan.name} & crew removed ${elim.name}.`,
          tone: 'purple',
        });
        next.feed.unshift({
          id: uid('f'),
          turn: next.turn,
          month: next.month,
          year: next.timeline_year,
          category: 'conflict',
          location: turfTile?.label ?? `${rival.name} Turf`,
          title: `Crew Hit Eliminated ${elim.name}`,
          body: `${pointMan.name} led ${gang.tag} shooters on ${rival.name}'s top seat.${elim.wipedOut ? ` ${rival.name} collapsed off the map!` : ` ${rival.tag} is reeling in a power vacuum.`}`,
          speakerName: pointMan.name,
          speakerId: pointMan.id,
          deltas: [
            { label: `${rival.tag} -lead`, tone: 'purple' },
            { label: `+$0 (-$220 box)`, tone: 'neg' },
            { label: '+28 clout', tone: 'gold' },
          ],
        });
        return {
          state: next,
          ok: true,
          msg: elim.wipedOut ? `${elim.name} eliminated — ${rival.name} wiped out!` : `${elim.name} permanently eliminated from ${rival.tag}.`,
        };
      }
      gang.heat = clamp(gang.heat + 20, 0, 100);
      pointMan.bruises = Math.min(3, pointMan.bruises + 2);
      if (rng() < 0.45) {
        pointMan.inPrison = true;
        pointMan.prisonMonths = 5 + Math.floor(rng() * 6);
      }
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'conflict',
        location: `${rival.name} Turf`,
        title: `Boss Hit Missed (${bossLabel})`,
        body: `${rival.name}'s security spotted ${pointMan.name} early. Blood war is officially lit.`,
        speakerName: pointMan.name,
        speakerId: pointMan.id,
        deltas: [{ label: '-$220 box', tone: 'neg' }, { label: 'blood war', tone: 'heat' }],
      });
      return { state: next, ok: false, msg: `Boss hit on ${bossLabel} missed — blood war started!` };
    }

    if (op === 'squad_shakedown') {
      if (!canUseTurnAction(prev, 'gang:squad_shakedown', 1)) {
        return { state: prev, ok: false, msg: 'Already sent a shakedown squad this month.' };
      }
      const rival = next.gangs.find((g) => g.id === targetGangId && g.id !== gId && g.isActive);
      if (!rival) return { state: prev, ok: false, msg: 'Select an active rival gang to shake down.' };
      const freeCrew = next.npcs.filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === gId);
      if (freeCrew.length < 1) return { state: prev, ok: false, msg: 'Need at least 1 active crew member in this city.' };
      recordTurnAction(next, 'gang:squad_shakedown');
      const rivalTurf = next.tiles.filter((t) => !t.isRoad && t.gangId === rival.id);
      const haul = 140 + Math.min(220, rivalTurf.length * 28) + Math.floor(rng() * 90);
      const boxCut = Math.round(haul * 0.55);
      const playerCut = haul - boxCut;
      gang.treasury = (gang.treasury ?? 0) + boxCut;
      p.cash += playerCut;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.clout += 10;
      p.heat = clamp(p.heat + 12, 0, 100);
      gang.heat = clamp(gang.heat + 12, 0, 100);
      const curTr = getPairTreaty(gang, rival.id);
      const nextScore = clamp(curTr.score - 16, -100, 100);
      const nextStatus = curTr.status === 'blood' || nextScore <= -72 ? 'blood' : 'beef';
      setPairTreaty(gang, rival, nextStatus, next.turn, {
        score: nextScore,
        disrespect: clamp(curTr.disrespect + 22, 0, 100),
        reason: 'Corner shakedown tax',
      });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: rivalTurf[0]?.label ?? `${rival.name} Strip`,
        title: `Shook Down ${rival.tag} Corners`,
        body: `Your crew taxed ${rival.name}'s border strip for $${haul} without burning a full blood war.`,
        deltas: [{ label: `+$${playerCut} cash`, tone: 'pos' }, { label: `+$${boxCut} box`, tone: 'gold' }, { label: '+22 disresp', tone: 'heat' }],
      });
      return { state: next, ok: true, msg: `Collected $${haul} shakedown tax from ${rival.tag}!` };
    }

    if (op === 'call_cavalry') {
      if (gang.cavalryActive) {
        return { state: prev, ok: false, msg: 'Cavalry convoy is already mobilized!' };
      }
      if ((gang.treasury ?? 0) < 450) {
        return { state: prev, ok: false, msg: 'Crew treasury needs $450 for cavalry.' };
      }
      gang.treasury = (gang.treasury ?? 0) - 450;
      gang.cavalryActive = true;
      gang.strength = clamp(gang.strength + 8, 10, 100);
      gang.cohesion = clamp((gang.cohesion ?? 0.8) + 0.12, 0.2, 1);
      gang.lastMove = 'Shot Caller mobilized Cavalry Convoy!';
      next.banners.unshift({ id: uid('bn'), title: `${gang.tag} Cavalry Out`, detail: 'Reinforcements rolling on every turf push.', tone: 'gold' });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: `${gang.name} HQ`,
        title: `Mobilized ${gang.tag} Cavalry`,
        body: `Dropped $450 out the crew box to call in out-of-district heavy hitters and armored whips.`,
        deltas: [{ label: '-$450 box', tone: 'neg' }, { label: '+8 str', tone: 'purple' }, { label: 'Cavalry Active', tone: 'gold' }],
      });
      return { state: next, ok: true, msg: 'Cavalry convoy mobilized (+8 str, +cohesion)!' };
    }

    // kick_member
    const candidates = next.npcs.filter((n) => n.alive && n.gangId === gId && n.name !== p.name);
    const target = targetNpcId
      ? candidates.find((n) => n.id === targetNpcId)
      : [...candidates].sort((a, b) => a.bond - b.bond)[0];
    if (!target) {
      return { state: prev, ok: false, msg: 'No crew member available to kick.' };
    }
    target.gangId = null;
    target.group = 'homie';
    target.crewRank = 0;
    target.role = `Ex-${gang.tag} Member`;
    target.bond = clamp(target.bond - 40, -100, 100);
    target.grudge = 'beef';
    target.grudgeScore = clamp(Math.max(target.grudgeScore ?? 0, 55), 0, 100);
    gang.cohesion = clamp((gang.cohesion ?? 0.8) - 0.05, 0.2, 1);
    syncGangLeadersFromNpcs(next, gang, rng);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${gang.name} Spot`,
      title: `Kicked ${target.name} Out of ${gang.tag}`,
      body: `Stripped ${target.name}'s bandana on the spot and revoked crew standing. ${target.name} walked off holding heavy beef.`,
      speakerName: target.name,
      speakerId: target.id,
      deltas: [{ label: '-40 bond', tone: 'neg' }, { label: 'beef', tone: 'heat' }],
    });
    return { state: next, ok: true, msg: `Kicked ${target.name} out of ${gang.name}.` };
  }

  if (op === 'request_mission') {
    if (!canUseTurnAction(prev, 'gang:request_mission', 1)) {
      return { state: prev, ok: false, msg: 'Already pulled a gang order this month.' };
    }
    const m = generateGangMission(next);
    p.activeMission = m;
    recordTurnAction(next, 'gang:request_mission');
    return { state: next, ok: true, msg: m ? `Order received: ${m.title}` : 'No orders right now.' };
  }

  if (op === 'execute_mission') {
    if (!canUseTurnAction(prev, 'gang:execute_mission', 1)) {
      return { state: prev, ok: false, msg: 'Already ran a gang order this month.' };
    }
    const m = p.activeMission;
    if (!m) return { state: prev, ok: false, msg: 'No active gang order.' };
    recordTurnAction(next, 'gang:execute_mission');
    if (m.kind === 'cool_heat') {
      p.heat = clamp(p.heat + 4, 0, 100);
      gang.heat = clamp(gang.heat - 20, 0, 100);
      p.cash += m.rewardCash;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.clout += m.rewardClout;
      gang.treasury = (gang.treasury ?? 1500) + m.rewardTreasury;
      p.activeMission = null;
      boostLeaderBond(14);
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: `${gang.name} Turf`,
        title: `Completed: ${m.title}`,
        body: `Cleared eyes off the corner. Crew heat cooled by 20.`,
        deltas: [{ label: `+$${m.rewardCash}`, tone: 'pos' }, { label: `+${m.rewardClout} clout`, tone: 'gold' }, { label: '-20 crew heat', tone: 'blue' }],
      });
      return { state: next, ok: true, msg: `Order done! +$${m.rewardCash}, +${m.rewardClout} clout.` };
    }

    const winChance = clamp(0.55 + perc.fightBonus + wepBoost + streetBonus + allies * 0.05, 0.35, 0.94);
    if (rng() < winChance) {
      p.cash += m.rewardCash;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.clout += m.rewardClout;
      p.heat = clamp(p.heat + 12, 0, 100);
      if (m.kind === 'stash_run') recordPlayerCrime(p, 'drugs');
      else if (m.kind === 'tribute') recordPlayerCrime(p, 'robbery');
      else if (m.kind === 'turf_hit') recordPlayerCrime(p, 'assault');
      gang.treasury = (gang.treasury ?? 1500) + m.rewardTreasury;
      gang.strength = clamp(gang.strength + 4, 10, 100);
      if (p.skills) p.skills.street = clamp((p.skills.street ?? 12) + 4, 0, 100);
      let flippedNote = '';
      if (m.kind === 'turf_hit' && m.targetTileId) {
        const t = next.tiles.find((x) => x.id === m.targetTileId);
        if (t && t.gangId !== gId) {
          const prevOwner = t.gangId ? next.gangs.find((g) => g.id === t.gangId) : null;
          t.gangId = gId;
          t.turfOwnerId = gId;
          t.hasGraffiti = true;
          if (prevOwner) {
            prevOwner.strength = clamp(prevOwner.strength - 3, 10, 100);
            prevOwner.grudge = 'beef';
            setPairTreaty(gang, prevOwner, 'beef', next.turn, { disrespect: 35, reason: 'Gang order took block' });
          }
          flippedNote = ` Flipped ${t.label} to ${gang.tag}!`;
        }
      }
      boostLeaderBond(16);
      p.activeMission = null;
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: `${gang.name} Op`,
        title: `Mission Passed: ${m.title}`,
        body: `Executed cleanly with ${allies} loyal backup${allies === 1 ? '' : 's'}.${flippedNote}`,
        deltas: [{ label: `+$${m.rewardCash}`, tone: 'pos' }, { label: `+${m.rewardClout} clout`, tone: 'gold' }, { label: '+4 str', tone: 'purple' }],
      });
      return { state: next, ok: true, msg: `Mission cleared! +$${m.rewardCash}${flippedNote}` };
    }

    const dmg = 14 + Math.floor(rng() * 14);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 1);
    p.heat = clamp(p.heat + 16, 0, 100);
    p.activeMission = null;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: `${gang.name} Op`,
      title: `Mission Blown: ${m.title}`,
      body: 'Caught opposition ready and had to peel back bruised.',
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+16 heat', tone: 'heat' }],
    });
    return { state: next, ok: false, msg: `Mission failed (-${dmg} HP).` };
  }

  if (op === 'claim_block') {
    if (!canUseTurnAction(prev, 'gang:claim_block', 1)) {
      return { state: prev, ok: false, msg: 'Already claimed an open block this month.' };
    }
    const fee = 60;
    if (Math.max(0, p.cash) + Math.max(0, p.bank) < fee) {
      return { state: prev, ok: false, msg: `Need $${fee} for paint, lookout fees, and corner buy-in.` };
    }
    const openTiles = next.tiles.filter(isClaimableOpenTile);
    const targeted = targetTileId ? openTiles.find((t) => t.id === targetTileId) : null;
    if (targetTileId && !targeted) {
      return { state: prev, ok: false, msg: 'That block cannot be claimed (civic, water, or already held).' };
    }
    const ownTiles = next.tiles.filter((t) => !t.isRoad && t.gangId === gId);
    const adjacentOpen = openTiles.filter((t) =>
      ownTiles.some((o) => Math.abs(t.col - o.col) + Math.abs(t.row - o.row) <= 2)
    );
    const target = targeted ?? (adjacentOpen.length > 0 ? pick(adjacentOpen, rng) : openTiles.length > 0 ? pick(openTiles, rng) : null);
    if (!target) {
      return { state: prev, ok: false, msg: 'No unclaimed blocks left on the map!' };
    }
    recordTurnAction(next, 'gang:claim_block');
    const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), fee));
    p.bank -= fromBank;
    p.cash -= fee - fromBank;
    target.gangId = gId;
    target.turfOwnerId = gId;
    target.hasGraffiti = true;
    gang.strength = clamp(gang.strength + 3, 10, 100);
    gang.treasury = (gang.treasury ?? 0) + 120;
    p.clout += 12;
    p.heat = clamp(p.heat + 8, 0, 100);
    boostLeaderBond(8);
    next.banners.unshift({ id: uid('bn'), title: `Claimed ${target.label}`, detail: `Expanded ${gang.tag} turf!`, tone: 'purple' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: target.label,
      title: `Claimed Open Block: ${target.label}`,
      body: `Put ${gang.tag} paint up on ${target.label} and posted lookouts along the avenue.`,
      deltas: [{ label: `${gang.tag} +1 block`, tone: 'purple' }, { label: `-$${fee}`, tone: 'neg' }, { label: '+12 clout', tone: 'gold' }],
    });
    return { state: next, ok: true, msg: `Claimed ${target.label} for ${gang.name}!` };
  }

  if (op === 'boss_hit') {
    if (!canUseTurnAction(prev, 'gang:boss_hit', 1)) {
      return { state: prev, ok: false, msg: 'Already attempted a boss hit this month.' };
    }
    const rival = next.gangs.find((g) => g.id === targetGangId && g.id !== gId && g.isActive);
    if (!rival) return { state: prev, ok: false, msg: 'Select an active rival gang.' };
    const bossNpc =
      (targetNpcId
        ? next.npcs.find((n) => n.id === targetNpcId && n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === rival.id)
        : null) ??
      next.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === rival.id && n.name === rival.leaderName) ??
      next.npcs
        .filter((n) => n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.gangId === rival.id)
        .sort((a, b) => b.crewRank - a.crewRank)[0] ??
      null;
    const bossLabel = bossNpc?.name ?? (rival.leaderName || '');
    if (!bossLabel) return { state: prev, ok: false, msg: `${rival.name} has no active boss right now.` };
    recordTurnAction(next, 'gang:boss_hit');
    p.karma = clamp((p.karma ?? 0) - 24, -100, 100);
    recordPlayerCrime(p, 'murder');
    if (carry && carry.kind !== 'melee') markCarryWeaponHot(next, 2);
    markActiveVehicleHot(next);
    setPairTreaty(gang, rival, 'blood', next.turn, { score: -95, disrespect: 98, reason: 'Player hit rival leadership' });
    rival.grudge = 'blood';
    rival.relation = clamp(rival.relation - 50, -100, 100);
    const odds = clamp(0.32 + perc.fightBonus + wepBoost + streetBonus + allies * 0.05 + p.streetRankIndex * 0.04, 0.18, 0.85);
    if (rng() < odds) {
      const elim = eliminateGangLeader(next, rival, bossNpc ?? bossLabel, `Killed by ${p.name} in a targeted hit.`);
      const turfTile = next.tiles.find((t) => !t.isRoad && t.gangId === rival.id);
      if (turfTile) {
        next.memorials.push({
          id: uid('mur'),
          name: elim.name,
          tileId: turfTile.id,
          col: turfTile.col,
          row: turfTile.row,
          sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
          yearDied: next.timeline_year,
          cause: `Killed by ${p.name}`,
          rank: bossNpc?.role ?? `${rival.tag} Shot Caller`,
          gangColor: rival.color,
          gangTag: rival.tag,
          deceasedRole: 'rival_boss',
        });
      }
      p.kills += 1;
      p.clout += elim.wasBoss ? 34 : 18;
      p.heat = clamp(p.heat + 34, 0, 100);
      boostLeaderBond(16);
      next.banners.unshift({
        id: uid('bn'),
        title: elim.wipedOut ? `${rival.tag} Wiped Out!` : `${rival.tag} Boss Down`,
        detail: `${elim.name} permanently eliminated.`,
        tone: 'brick',
      });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'conflict',
        location: turfTile?.label ?? `${rival.name} Turf`,
        title: `Eliminated ${elim.name} (${rival.tag})`,
        body: elim.wipedOut
          ? `Dropped ${elim.name} and broke the back of ${rival.name} — their banner is off the map.`
          : `Dropped ${elim.name} permanently. ${rival.name} dropped into a leadership vacuum.`,
        deltas: [{ label: `${rival.tag} boss wiped`, tone: 'purple' }, { label: '+34 clout', tone: 'gold' }, { label: '+34 heat', tone: 'heat' }],
      });
      return {
        state: next,
        ok: true,
        msg: elim.wipedOut ? `Eliminated ${elim.name} and wiped out ${rival.name}!` : `Permanently eliminated ${elim.name} from ${rival.tag}.`,
      };
    }
    const dmg = 22 + Math.floor(rng() * 18);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.heat = clamp(p.heat + 32, 0, 100);
    p.bruises = Math.min(3, p.bruises + 2);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: `${rival.name} Turf`,
      title: `Boss Hit Failed on ${bossLabel}`,
      body: `Security returned heavy fire and drove you off the block. ${rival.name} is on sight.`,
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+32 heat', tone: 'heat' }],
    });
    return { state: next, ok: false, msg: `Boss hit failed on ${bossLabel} (-${dmg} HP).` };
  }

  if (op === 'hit_turf') {
    if (!canUseTurnAction(prev, 'gang:hit_turf', 1)) {
      return { state: prev, ok: false, msg: 'Already ran a turf hit this month.' };
    }
    const allRivals = next.tiles.filter(
      (t) =>
        !t.isRoad &&
        !t.isWater &&
        t.gangId &&
        t.gangId !== gId &&
        t.zone !== 'suburbs' &&
        t.zone !== 'park' &&
        t.landmark !== 'precinct' &&
        t.landmark !== 'courthouse' &&
        t.landmark !== 'bank' &&
        t.landmark !== 'transit_hub' &&
        t.landmark !== 'rail_stop'
    );
    const rivals = allRivals.filter((t) => {
      const rg = next.gangs.find((g) => g.id === t.gangId && g.isActive);
      if (!rg) return false;
      const tr = getPairTreaty(gang, rg.id).status;
      return tr !== 'truce' && tr !== 'ceasefire' && tr !== 'alliance' && tr !== 'allied';
    });
    const targetedTile = targetTileId ? rivals.find((t) => t.id === targetTileId) : null;
    const gangScoped = targetGangId ? rivals.filter((t) => t.gangId === targetGangId) : [];
    const target =
      targetedTile ??
      (gangScoped.length > 0 ? pick(gangScoped, rng) : rivals.length > 0 ? pick(rivals, rng) : null);
    if (!target) {
      return {
        state: prev,
        ok: false,
        msg: allRivals.length > 0 ? 'All neighboring rival blocks are covered by truce or alliance.' : 'No rival blocks left to flip!',
      };
    }
    recordTurnAction(next, 'gang:hit_turf');
    if (carry && carry.kind !== 'melee') markCarryWeaponHot(next, 1);
    markActiveVehicleHot(next);
    const rival = next.gangs.find((g) => g.id === target.gangId);
    const winChance = clamp(0.42 + perc.fightBonus + wepBoost + streetBonus + allies * 0.06 + (p.streetRankIndex * 0.04), 0.28, 0.9);
    if (rng() < winChance) {
      target.gangId = gId;
      target.turfOwnerId = gId;
      target.hasGraffiti = true;
      gang.strength = clamp(gang.strength + 4, 10, 100);
      gang.treasury = (gang.treasury ?? 1500) + 180;
      p.clout += 18;
      p.heat = clamp(p.heat + 18, 0, 100);
      recordPlayerCrime(p, 'assault');
      p.cash += 95;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      if (rival) {
        rival.strength = clamp(rival.strength - 4, 10, 100);
        rival.grudge = 'beef';
        rival.relation = clamp(rival.relation - 18, -100, 100);
        setPairTreaty(gang, rival, 'beef', next.turn, { disrespect: 35, reason: 'Player hit rival block' });
      }
      boostLeaderBond(12);
      next.banners.unshift({ id: uid('bn'), title: `Flipped ${target.label}`, detail: `Claimed for ${gang.name}!`, tone: 'purple' });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: target.label,
        title: `Took Over ${target.label}`,
        body: `Rolled deep with ${gang.tag} and pushed ${rival?.name ?? 'rivals'} right off ${target.label}.`,
        deltas: [{ label: `${gang.tag} +1 block`, tone: 'purple' }, { label: '+$95', tone: 'pos' }, { label: '+18 clout', tone: 'gold' }],
      });
      return { state: next, ok: true, msg: `Claimed ${target.label} for ${gang.name}!` };
    }
    const dmg = 16 + Math.floor(rng() * 16);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 1);
    p.heat = clamp(p.heat + 20, 0, 100);
    if (rival) {
      rival.grudge = 'beef';
      rival.relation = clamp(rival.relation - 14, -100, 100);
      setPairTreaty(gang, rival, 'beef', next.turn, { disrespect: 25, reason: 'Failed hit on rival block' });
    }
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: target.label,
      title: `Repelled on ${target.label}`,
      body: `${rival?.name ?? 'Rivals'} held the corners tight and drove your push back.`,
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+20 heat', tone: 'heat' }],
    });
    return { state: next, ok: false, msg: `Push failed on ${target.label} (-${dmg} HP).` };
  }

  if (op === 'collect_cut') {
    if (!canUseTurnAction(prev, 'gang:collect_cut', 1)) {
      return { state: prev, ok: false, msg: 'Already collected block cuts this month.' };
    }
    recordTurnAction(next, 'gang:collect_cut');
    const blocks = next.tiles.filter((t) => !t.isRoad && t.gangId === gId).length;
    const rankBonus = STREET_RANKS[p.streetRankIndex]?.taxBonus ?? 20;
    const take = Math.max(40, Math.round(blocks * 12 + rankBonus * 0.6));
    p.cash += take;
    p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
    p.heat = clamp(p.heat + 7, 0, 100);
    p.clout += 6;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${gang.name} Blocks`,
      title: `Collected Gang Cut (+$${take})`,
      body: `Swept ${blocks} active ${gang.tag} blocks for weekly envelopes.`,
      deltas: [{ label: `+$${take}`, tone: 'pos' }, { label: '+7 heat', tone: 'heat' }],
    });
    return { state: next, ok: true, msg: `Collected $${take} from ${blocks} blocks.` };
  }

  if (op === 'donate_treasury') {
    if (!canUseTurnAction(prev, 'gang:donate_treasury', 1)) {
      return { state: prev, ok: false, msg: 'Already kicked in to the crew box this month.' };
    }
    const cost = 500;
    if (p.cash < cost) return { state: prev, ok: false, msg: 'Need $500 street cash.' };
    recordTurnAction(next, 'gang:donate_treasury');
    p.cash -= cost;
    gang.treasury = (gang.treasury ?? 1500) + cost;
    gang.strength = clamp(gang.strength + 3, 10, 100);
    gang.cohesion = clamp((gang.cohesion ?? 0.8) + 0.06, 0.2, 1);
    p.clout += 10;
    boostLeaderBond(15);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${gang.name} Box`,
      title: 'Kicked In $500 to Crew',
      body: `Built trust with the shot caller and strengthened ${gang.name}.`,
      deltas: [{ label: '-$500', tone: 'neg' }, { label: '+10 clout', tone: 'gold' }, { label: '+3 gang str', tone: 'purple' }],
    });
    return { state: next, ok: true, msg: 'Donated $500 to gang treasury (+10 clout).' };
  }

  if (op === 'cool_heat') {
    if (!canUseTurnAction(prev, 'gang:cool_heat', 1)) {
      return { state: prev, ok: false, msg: 'Already ran crew heat cover this month.' };
    }
    const cost = 650;
    if ((gang.treasury ?? 0) < cost) return { state: prev, ok: false, msg: 'Crew treasury needs $650.' };
    recordTurnAction(next, 'gang:cool_heat');
    gang.treasury -= cost;
    gang.heat = clamp(gang.heat - 22, 0, 100);
    p.heat = clamp(p.heat - 8, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: `${gang.name} Turf`,
      title: 'Cooled Crew Heat',
      body: `Spent $650 from the crew box on clean plates and lookout rotations.`,
      deltas: [{ label: '-22 crew heat', tone: 'blue' }, { label: '-8 heat', tone: 'pos' }],
    });
    return { state: next, ok: true, msg: 'Crew heat dropped -22!' };
  }

  if (op === 'challenge_leader') {
    if (!canUseTurnAction(prev, 'gang:challenge_leader', 1)) {
      return { state: prev, ok: false, msg: 'Already challenged the Shot Caller this month.' };
    }
    if (p.streetRankIndex < 3 || p.clout < 110) {
      return { state: prev, ok: false, msg: 'Need Rank 3 (Enforcer+) & 110+ clout to challenge the Shot Caller.' };
    }
    recordTurnAction(next, 'gang:challenge_leader');
    const winChance = clamp(0.4 + perc.fightBonus + wepBoost + allies * 0.08, 0.25, 0.85);
    if (rng() < winChance) {
      const oldLeader = next.npcs.find((n) => n.alive && n.gangId === gId && n.name === gang.leaderName);
      if (oldLeader) {
        oldLeader.crewRank = 2;
        oldLeader.grudge = 'beef';
        oldLeader.bond = clamp(oldLeader.bond - 45, -100, 100);
      }
      gang.leaderName = p.name;
      p.streetRankIndex = 5;
      p.clout += 35;
      next.banners.unshift({ id: uid('bn'), title: `Shot Caller: ${gang.tag}`, detail: `You run ${gang.name}!`, tone: 'gold' });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'milestone',
        location: `${gang.name} HQ`,
        title: `Took Over ${gang.name}`,
        body: `Everyone in the room bowed out. You’re officially calling shots for ${gang.name}.`,
        deltas: [{ label: 'Shot Caller', tone: 'gold' }, { label: '+35 clout', tone: 'gold' }],
      });
      return { state: next, ok: true, msg: `You took over as Shot Caller of ${gang.name}!` };
    }
    const dmg = 22;
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.clout = Math.max(0, p.clout - 15);
    boostLeaderBond(-35);
    return { state: next, ok: false, msg: 'Coup failed! Took -22 HP & lost face.' };
  }

  if (
    (op === 'truce' ||
      op === 'propose_alliance' ||
      op === 'declare_beef' ||
      op === 'declare_blood' ||
      op === 'merge_set') &&
    targetGangId
  ) {
    const other = next.gangs.find((g) => g.id === targetGangId && g.isActive);
    if (!other) return { state: prev, ok: false, msg: 'Target gang not found.' };
    const diploAccess = getDiplomacyAccess(prev, gang);
    if (!diploAccess.canDiplo) {
      return {
        state: prev,
        ok: false,
        msg: `${diploAccess.requiredRankLabel} rank (Rank 4+) or Shot Caller seat required for Street Diplomacy.`,
      };
    }
    if ((op === 'declare_blood' || op === 'merge_set') && !diploAccess.canBloodWar) {
      return {
        state: prev,
        ok: false,
        msg:
          op === 'merge_set'
            ? 'Shot Caller seat required to merge factions.'
            : 'Shot Caller seat required to declare Blood War.',
      };
    }
    if (!canUseTurnAction(prev, `gang:diplo:${other.id}`, 1)) {
      return { state: prev, ok: false, msg: `Already shifted diplomacy with ${other.tag} this month.` };
    }
    const cur = getPairTreaty(gang, other.id);

    if (op === 'truce') {
      const cost = cur.status === 'blood' ? 1200 : 600;
      if (p.cash < cost) return { state: prev, ok: false, msg: `Need $${cost} parley money (${cur.status === 'blood' ? 'blood war sit-down' : 'truce tab'}).` };
      recordTurnAction(next, `gang:diplo:${other.id}`);
      p.cash -= cost;
      other.relation = clamp(other.relation + 30, -100, 100);
      other.grudge = other.relation >= 0 ? 'none' : 'tension';
      setPairTreaty(gang, other, 'truce', next.turn, {
        score: clamp(cur.score + 38, -100, 100),
        disrespect: 0,
        durationTurns: 4,
        reason: `Parley payout ($${cost})`,
      });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: 'Neutral Diner',
        title: `Truce Sit-Down: ${other.name}`,
        body: `Paid $${cost} to lock a 4-month truce between ${gang.tag} and ${other.tag}.`,
        deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: `${other.tag} 4m truce`, tone: 'pos' }],
      });
      return { state: next, ok: true, msg: `4-month truce settled with ${other.name}!` };
    }

    if (op === 'propose_alliance') {
      if (cur.status === 'blood' || cur.status === 'beef') {
        return { state: prev, ok: false, msg: 'Settle beef/blood war with a truce before proposing an alliance.' };
      }
      if (cur.score < 12 && p.cash < 900) {
        return { state: prev, ok: false, msg: 'Need better standing or $900 goodwill tribute.' };
      }
      recordTurnAction(next, `gang:diplo:${other.id}`);
      if (cur.score < 12) p.cash -= 900;
      setPairTreaty(gang, other, 'alliance', next.turn, {
        score: Math.max(cur.score + 30, 68),
        disrespect: 0,
        reason: 'Mutual turf alliance',
      });
      other.relation = clamp(other.relation + 35, -100, 100);
      other.grudge = 'none';
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: 'Neutral Diner',
        title: `Alliance Formed: ${gang.tag} + ${other.tag}`,
        body: `${gang.name} and ${other.name} locked in shared defense and safe passage across bordering districts.`,
        deltas: [{ label: `${other.tag} alliance`, tone: 'pos' }],
      });
      return { state: next, ok: true, msg: `Allied with ${other.name}!` };
    }

    if (op === 'merge_set') {
      if (gang.leaderName !== p.name) {
        return { state: prev, ok: false, msg: 'Shot Caller seat required to merge factions.' };
      }
      if (cur.status !== 'alliance') {
        return { state: prev, ok: false, msg: 'Form an alliance first before consolidating sets.' };
      }
      recordTurnAction(next, `gang:diplo:${other.id}`);
      mergeFactions(
        next,
        gang,
        other,
        rng,
        (entry) => next.feed.unshift({ id: uid('f'), turn: next.turn, month: next.month, year: next.timeline_year, ...entry }),
        (bn) => next.banners.unshift({ id: uid('bn'), ...bn }),
        'Player-led consolidation'
      );
      return { state: next, ok: true, msg: `${other.name} merged into ${gang.name}!` };
    }

    if (op === 'declare_beef') {
      recordTurnAction(next, `gang:diplo:${other.id}`);
      other.relation = clamp(other.relation - 24, -100, 100);
      other.grudge = 'beef';
      setPairTreaty(gang, other, 'beef', next.turn, {
        score: clamp(cur.score - 28, -100, 100),
        disrespect: clamp(cur.disrespect + 35, 35, 100),
        reason: 'Player called static',
      });
      p.clout += 6;
      p.heat = clamp(p.heat + 6, 0, 100);
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'conflict',
        location: `${other.name} Turf`,
        title: `Beef Started With ${other.name}`,
        body: `Static flared — ${gang.tag} and ${other.tag} are pressing each other's corners.`,
        deltas: [{ label: '+6 clout', tone: 'gold' }, { label: `${other.tag} beef`, tone: 'heat' }],
      });
      return { state: next, ok: true, msg: `Beef started with ${other.name}.` };
    }

    // declare_blood
    recordTurnAction(next, `gang:diplo:${other.id}`);
    other.relation = clamp(other.relation - 45, -100, 100);
    other.grudge = 'blood';
    setPairTreaty(gang, other, 'blood', next.turn, {
      score: clamp(cur.score - 52, -100, 100),
      disrespect: 90,
      reason: 'Player green-lit on-sight blood war',
    });
    p.clout += 12;
    p.heat = clamp(p.heat + 14, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: `${other.name} Turf`,
      title: `BLOOD WAR: ${gang.tag} vs ${other.tag}`,
      body: `Word hit the whole avenue — ${gang.tag} and ${other.tag} are officially on sight.`,
      deltas: [{ label: '+12 clout', tone: 'gold' }, { label: `${other.tag} blood war`, tone: 'heat' }],
    });
    return { state: next, ok: true, msg: `Blood war declared on ${other.name}!` };
  }

  return { state: prev, ok: false, msg: 'Operation unavailable.' };
}

/* ============================================================================
   PROTECTION RACKETS
   ============================================================================ */

export function isRacketEligibleTile(t: Tile): boolean {
  if (t.isRoad || t.isWater || !t.isWalkable) return false;
  if (t.landmark === 'precinct' || t.landmark === 'courthouse' || t.landmark === 'bank' || t.landmark === 'clinic' || t.landmark === 'park') {
    return false;
  }
  return t.zone === 'commercial' || t.zone === 'downtown' || t.zone === 'industrial' || Boolean(t.landmark);
}

export function establishRacket(
  prev: GameState,
  tileId: string
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot run protection rackets from County.' };
  if (!canUseTurnAction(prev, 'racket:setup', 1)) {
    return { state: prev, ok: false, msg: 'Already leaned on a storefront this month.' };
  }
  const tile = prev.tiles.find((t) => t.id === tileId);
  if (!tile || !isRacketEligibleTile(tile)) {
    return { state: prev, ok: false, msg: 'That block has no commercial storefront to tax.' };
  }
  const activeKey = getActiveSectorKey(prev);
  const existing = prev.rackets ?? [];
  const activeExisting = existing.filter((r) => isRecordInActiveSector(prev, r.sectorKey));
  if (activeExisting.some((r) => r.tileId === tileId)) {
    return { state: prev, ok: false, msg: 'Already running a protection racket on this block.' };
  }
  if (activeExisting.length >= 4) {
    return {
      state: prev,
      ok: false,
      msg: isRegionActive(prev) ? 'Max 4 active protection rackets in this city.' : 'Max 4 active protection rackets at once.',
    };
  }
  const ownerGang = tile.turfOwnerId ?? tile.gangId ?? null;
  if (ownerGang && ownerGang !== prev.player.gangId) {
    return { state: prev, ok: false, msg: 'Block is held by a rival gang — flip it first.' };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'racket:setup');
  const p = next.player;
  const monthlyCut = clamp(Math.round(55 + (tile.footTraffic ?? 45) * 0.85 + (tile.zone === 'downtown' ? 28 : 0)), 65, 165);
  const rec: RacketRecord = {
    tileId: tile.id,
    sectorKey: activeKey,
    label: tile.label,
    zone: tile.zone,
    gangId: next.player.gangId ?? null,
    monthlyCut,
    heatPerTurn: 3,
    heat: 10,
    establishedTurn: next.turn,
    monthsActive: 0,
  };
  next.rackets = [...(next.rackets ?? []), rec];
  if (next.region?.sectors[activeKey]) {
    next.region.sectors[activeKey].saturation = clamp((next.region.sectors[activeKey].saturation ?? 0) + 12, 0, 100);
  }
  p.karma = clamp((p.karma ?? 0) - 10, -100, 100);
  p.clout += 10;
  p.heat = clamp(p.heat + 12, 0, 100);
  recordPlayerCrime(p, 'robbery');
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: isRegionActive(next) ? activeKey : undefined,
    location: tile.label,
    title: `Protection Racket Set: ${tile.label}`,
    body: `Walked the counter and locked down a $${monthlyCut}/mo envelope for keeping windows intact.`,
    deltas: [{ label: `+$${monthlyCut}/mo`, tone: 'gold' }, { label: '+10 clout', tone: 'gold' }, { label: '+12 heat', tone: 'heat' }],
  });
  return { state: next, ok: true, msg: `Locked in $${monthlyCut}/mo racket at ${tile.label}.` };
}

export function squeezeRacket(
  prev: GameState,
  tileId: string,
  sectorKey?: RegionSectorKey
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot squeeze shops from County.' };
  if (!canUseTurnAction(prev, 'racket:squeeze', 1)) {
    return { state: prev, ok: false, msg: 'Already squeezed a racket this month.' };
  }
  const targetKey = sectorKey ?? getActiveSectorKey(prev);
  const r =
    (prev.rackets ?? []).find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === targetKey) ??
    (prev.rackets ?? []).find((x) => x.tileId === tileId && isRecordInActiveSector(prev, x.sectorKey)) ??
    (prev.rackets ?? []).find((x) => x.tileId === tileId);
  if (!r) return { state: prev, ok: false, msg: 'Racket not found.' };
  const rKey = r.sectorKey ?? targetKey;
  const next = cloneGameState(prev);
  recordTurnAction(next, 'racket:squeeze');
  const nr =
    (next.rackets ?? []).find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === rKey) ??
    (next.rackets ?? []).find((x) => x.tileId === tileId)!;
  const activeSec = next.region?.sectors[rKey];
  const satVal = clamp(activeSec?.saturation ?? 0, 0, 100);
  const satMult = satVal <= 20 ? 1 : 1 - ((satVal - 20) / 80) * 0.32;
  const payout = Math.round(nr.monthlyCut * 1.45 * satMult);
  if (activeSec) {
    activeSec.saturation = clamp(satVal + 14, 0, 100);
  }
  next.player.cash += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  next.player.heat = clamp(next.player.heat + 14, 0, 100);
  nr.heat = clamp(nr.heat + 18, 0, 100);
  recordPlayerCrime(next.player, 'robbery');
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: isRegionActive(next) ? rKey : undefined,
    location: nr.label,
    title: `Squeezed ${nr.label} Early`,
    body: `Pulled an extra $${payout} envelope ahead of month-end. Owners looked rattled.`,
    deltas: [{ label: `+$${payout}`, tone: 'gold' }, { label: '+14 heat', tone: 'heat' }],
  });
  return { state: next, ok: true, msg: `Squeezed $${payout} from ${nr.label} (+14 heat).` };
}

export function dropRacket(
  prev: GameState,
  tileId: string,
  sectorKey?: RegionSectorKey
): { state: GameState; ok: boolean; msg: string } {
  const targetKey = sectorKey ?? getActiveSectorKey(prev);
  const r =
    (prev.rackets ?? []).find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === targetKey) ??
    (prev.rackets ?? []).find((x) => x.tileId === tileId && isRecordInActiveSector(prev, x.sectorKey)) ??
    (prev.rackets ?? []).find((x) => x.tileId === tileId);
  if (!r) return { state: prev, ok: false, msg: 'Racket not found.' };
  const rKey = r.sectorKey ?? targetKey;
  const next = cloneGameState(prev);
  next.rackets = (next.rackets ?? []).filter((x) => !(x.tileId === tileId && (x.sectorKey ?? 'C') === rKey));
  next.player.heat = clamp(next.player.heat - 4, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    sectorKey: isRegionActive(next) ? rKey : undefined,
    location: r.label,
    title: `Dropped Racket: ${r.label}`,
    body: `Walked away from ${r.label} before patrol cameras pinned you to the register.`,
    deltas: [{ label: '-4 heat', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Dropped protection racket at ${r.label}.` };
}

