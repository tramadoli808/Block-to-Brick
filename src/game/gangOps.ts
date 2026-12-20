import { getPerceptionBonus } from './bodyAndEncounters';
import { NATURAL_HAIR_COLORS, STREET_RANKS } from './data';
import { getPairTreaty, mergeFactions, setPairTreaty } from './gangPolitics';
import { recordPlayerCrime } from './prisonAndCourt';
import type { GangId, GangMission, Gender, Npc, NpcGroup, GameState } from './types';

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
    { role: `${gang.tag} Shot Caller`, rank: 4, ageMin: 30, ageMax: 48 },
    { role: `${gang.tag} Lieutenant`, rank: 3, ageMin: 24, ageMax: 37 },
    { role: `${gang.tag} Enforcer`, rank: 3, ageMin: 22, ageMax: 34 },
    { role: `${gang.tag} Soldier`, rank: 2, ageMin: 19, ageMax: 29 },
    { role: `${gang.tag} Lookout`, rank: 1, ageMin: 18, ageMax: 24 },
    { role: `${gang.tag} Runner`, rank: 1, ageMin: 18, ageMax: 23 },
  ];

  // Ensure leader exists in npcs if possible
  const hasLeader = next.npcs.some((n) => n.alive && n.gangId === gId && n.name === gang.leaderName);
  let needed = minMembers - next.npcs.filter((n) => n.alive && n.gangId === gId).length;
  let i = 0;
  while (needed > 0 && i < roles.length) {
    const template = roles[i];
    i += 1;
    const g: Gender = rng() < 0.72 ? 'man' : rng() < 0.94 ? 'woman' : 'non-binary';
    const tile = turfTiles.length > 0 ? pick(turfTiles, rng).id : homeTile;
    const age = template.ageMin + Math.floor(rng() * (template.ageMax - template.ageMin));
    const useLeaderName = !hasLeader && i === 1;
    const npc = createNpcFn(
      uid('crew'),
      template.role,
      'crew',
      gId,
      tile,
      age,
      10 + Math.floor(rng() * 24),
      rng,
      {
        gender: g,
        crewRank: template.rank,
        hairColor: pick(NATURAL_HAIR_COLORS, rng),
        goldChain: template.rank >= 3 || rng() < 0.35,
        ...(useLeaderName ? { name: gang.leaderName } : {}),
      }
    );
    next.npcs.unshift(npc);
    needed -= 1;
  }

  return next;
}

export function meetNewGangMember(prev: GameState, createNpcFn: CreateNpcFn): { state: GameState; ok: boolean; msg: string } {
  const gId = prev.player.gangId;
  if (!gId) return { state: prev, ok: false, msg: 'Join a gang first.' };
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
  const role = pick([`${gang.tag} Soldier`, `${gang.tag} Runner`, `${gang.tag} Lookout`, `${gang.tag} Plug`], rng);
  const npc = createNpcFn(uid('crew'), role, 'crew', gId, tile, 18 + Math.floor(rng() * 14), 16, rng, {
    gender: g,
    crewRank: 1 + Math.floor(rng() * 2),
    hairColor: pick(NATURAL_HAIR_COLORS, rng),
    goldChain: rng() < 0.3,
  });
  next.npcs.unshift(npc);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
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

export function runGangOperation(
  prev: GameState,
  op: GangOpId,
  targetGangId?: GangId,
  targetNpcId?: string
): { state: GameState; ok: boolean; msg: string } {
  const gId = prev.player.gangId;
  if (!gId) return { state: prev, ok: false, msg: 'Join a gang first.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Handle street gang ops outside county.' };

  const next = cloneGameState(prev);
  const p = next.player;
  const gang = next.gangs.find((g) => g.id === gId);
  if (!gang) return { state: prev, ok: false, msg: 'Crew not found.' };
  const rng = () => Math.random();
  const perc = getPerceptionBonus(p);
  const carry = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
  const wepBoost = carry && (carry.maxAmmo === 0 || carry.ammo > 0) ? carry.damage * 0.004 : 0;
  const streetBonus = ((p.skills?.street ?? 12) * 0.0025);
  const allies = next.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === gId && n.bond >= 20).length;

  const boostLeaderBond = (delta: number) => {
    const leader = next.npcs.find((n) => n.alive && n.gangId === gId && n.name === gang.leaderName);
    if (leader) leader.bond = clamp(leader.bond + delta, -100, 100);
  };

  if (op === 'order_crew_hit' || op === 'call_cavalry' || op === 'kick_member') {
    if (gang.leaderName !== p.name) {
      return { state: prev, ok: false, msg: 'Shot Caller seat required.' };
    }

    if (op === 'order_crew_hit') {
      if (!canUseTurnAction(prev, 'gang:order_crew_hit', 1)) {
        return { state: prev, ok: false, msg: 'Already sent a crew hit squad this month.' };
      }
      const freeCrew = next.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === gId);
      if (freeCrew.length < 2) {
        return { state: prev, ok: false, msg: 'Need at least 2 active soldiers outside County.' };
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
          t.landmark !== 'transit_hub'
      );
      const rivalTiles = allRivalTiles.filter((t) => {
        const tr = t.gangId ? getPairTreaty(gang, t.gangId).status : 'neutral';
        return tr !== 'truce' && tr !== 'ceasefire' && tr !== 'alliance' && tr !== 'allied';
      });
      const target = rivalTiles.length > 0 ? pick(rivalTiles, rng) : null;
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
    target.bond = clamp(target.bond - 40, -100, 100);
    target.grudge = 'beef';
    target.grudgeScore = clamp(Math.max(target.grudgeScore ?? 0, 55), 0, 100);
    gang.cohesion = clamp((gang.cohesion ?? 0.8) - 0.05, 0.2, 1);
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
        t.landmark !== 'transit_hub'
    );
    const rivals = allRivals.filter((t) => {
      const tr = t.gangId ? getPairTreaty(gang, t.gangId).status : 'neutral';
      return tr !== 'truce' && tr !== 'ceasefire' && tr !== 'alliance' && tr !== 'allied';
    });
    const target = rivals.length > 0 ? pick(rivals, rng) : null;
    if (!target) {
      return {
        state: prev,
        ok: false,
        msg: allRivals.length > 0 ? 'All neighboring rival blocks are covered by truce or alliance.' : 'No rival blocks left to flip!',
      };
    }
    recordTurnAction(next, 'gang:hit_turf');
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
    const cost = 100;
    if (p.cash < cost) return { state: prev, ok: false, msg: 'Need $100 street cash.' };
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
      title: 'Kicked In $100 to Crew',
      body: `Built trust with the shot caller and strengthened ${gang.name}.`,
      deltas: [{ label: '-$100', tone: 'neg' }, { label: '+10 clout', tone: 'gold' }, { label: '+3 gang str', tone: 'purple' }],
    });
    return { state: next, ok: true, msg: 'Donated $100 to gang treasury (+10 clout).' };
  }

  if (op === 'cool_heat') {
    if (!canUseTurnAction(prev, 'gang:cool_heat', 1)) {
      return { state: prev, ok: false, msg: 'Already ran crew heat cover this month.' };
    }
    const cost = 120;
    if ((gang.treasury ?? 0) < cost) return { state: prev, ok: false, msg: 'Crew treasury needs $120.' };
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
      body: `Spent $120 from the crew box on clean plates and lookout rotations.`,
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
    if (!canUseTurnAction(prev, `gang:diplo:${other.id}`, 1)) {
      return { state: prev, ok: false, msg: `Already shifted diplomacy with ${other.tag} this month.` };
    }
    const cur = getPairTreaty(gang, other.id);

    if (op === 'truce') {
      const cost = cur.status === 'blood' ? 160 : 80;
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
      if (cur.score < 12 && p.cash < 150) {
        return { state: prev, ok: false, msg: 'Need better standing or $150 goodwill tribute.' };
      }
      recordTurnAction(next, `gang:diplo:${other.id}`);
      if (cur.score < 12) p.cash -= 150;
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
