import { getPerceptionBonus } from './bodyAndEncounters';
import { NATURAL_HAIR_COLORS, STREET_RANKS } from './data';
import type { Gang, GangId, GangMission, Gender, HairStyle, Npc, NpcGroup, GameState } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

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

  const next = structuredClone(prev);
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
  const next = structuredClone(prev);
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

export function runGangOperation(
  prev: GameState,
  op:
    | 'request_mission'
    | 'execute_mission'
    | 'hit_turf'
    | 'collect_cut'
    | 'donate_treasury'
    | 'cool_heat'
    | 'challenge_leader'
    | 'truce'
    | 'declare_beef',
  targetGangId?: GangId
): { state: GameState; ok: boolean; msg: string } {
  const gId = prev.player.gangId;
  if (!gId) return { state: prev, ok: false, msg: 'Join a gang first.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Handle street gang ops outside county.' };

  const next = structuredClone(prev);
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

  if (op === 'request_mission') {
    const m = generateGangMission(next);
    p.activeMission = m;
    return { state: next, ok: true, msg: m ? `Order received: ${m.title}` : 'No orders right now.' };
  }

  if (op === 'execute_mission') {
    const m = p.activeMission;
    if (!m) return { state: prev, ok: false, msg: 'No active gang order.' };
    if (m.kind === 'cool_heat') {
      p.heat = clamp(p.heat + 4, 0, 100);
      gang.heat = clamp(gang.heat - 20, 0, 100);
      p.cash += m.rewardCash;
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
      gang.treasury = (gang.treasury ?? 1500) + m.rewardTreasury;
      gang.strength = clamp(gang.strength + 4, 10, 100);
      if (p.skills) p.skills.street = clamp((p.skills.street ?? 12) + 4, 0, 100);
      let flippedNote = '';
      if (m.kind === 'turf_hit' && m.targetTileId) {
        const t = next.tiles.find((x) => x.id === m.targetTileId);
        if (t && t.gangId !== gId) {
          t.gangId = gId;
          t.hasGraffiti = true;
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
    const rivals = next.tiles.filter(
      (t) => !t.isRoad && t.gangId && t.gangId !== gId && t.zone !== 'suburbs' && t.landmark !== 'precinct' && t.landmark !== 'courthouse' && t.landmark !== 'bank'
    );
    const target = rivals.length > 0 ? pick(rivals, rng) : null;
    if (!target) return { state: prev, ok: false, msg: 'No rival blocks left to flip!' };
    const rival = next.gangs.find((g) => g.id === target.gangId);
    const winChance = clamp(0.42 + perc.fightBonus + wepBoost + streetBonus + allies * 0.06 + (p.streetRankIndex * 0.04), 0.28, 0.9);
    if (rng() < winChance) {
      target.gangId = gId;
      target.hasGraffiti = true;
      gang.strength = clamp(gang.strength + 4, 10, 100);
      gang.treasury = (gang.treasury ?? 1500) + 180;
      p.clout += 18;
      p.heat = clamp(p.heat + 18, 0, 100);
      p.cash += 95;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      if (rival) {
        rival.strength = clamp(rival.strength - 4, 10, 100);
        rival.grudge = 'beef';
        rival.relation = clamp(rival.relation - 18, -100, 100);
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
    const cost = 100;
    if (p.cash < cost) return { state: prev, ok: false, msg: 'Need $100 street cash.' };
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
    const cost = 120;
    if ((gang.treasury ?? 0) < cost) return { state: prev, ok: false, msg: 'Crew treasury needs $120.' };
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
    if (p.streetRankIndex < 3 || p.clout < 110) {
      return { state: prev, ok: false, msg: 'Need Rank 3 (Enforcer+) & 110+ clout to challenge the Shot Caller.' };
    }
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

  if ((op === 'truce' || op === 'declare_beef') && targetGangId) {
    const other = next.gangs.find((g) => g.id === targetGangId);
    if (!other) return { state: prev, ok: false, msg: 'Target gang not found.' };
    if (op === 'truce') {
      if (p.cash < 80) return { state: prev, ok: false, msg: 'Need $80 sit-down money.' };
      p.cash -= 80;
      other.relation = clamp(other.relation + 30, -100, 100);
      other.grudge = other.relation >= 0 ? 'none' : 'tension';
      gang.relations[other.id] = clamp((gang.relations[other.id] ?? -15) + 35, -100, 100);
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        location: 'Neutral Diner',
        title: `Truce Sit-Down: ${other.name}`,
        body: `Paid $80 tab to cool tensions between ${gang.tag} and ${other.tag}.`,
        deltas: [{ label: '-$80', tone: 'neg' }, { label: `${other.tag} calmer`, tone: 'pos' }],
      });
      return { state: next, ok: true, msg: `Truce settled with ${other.name}!` };
    }
    other.relation = clamp(other.relation - 35, -100, 100);
    other.grudge = 'beef';
    gang.relations[other.id] = clamp((gang.relations[other.id] ?? -15) - 40, -100, 100);
    p.clout += 8;
    p.heat = clamp(p.heat + 10, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: `${other.name} Turf`,
      title: `Declared Beef on ${other.name}`,
      body: `Word hit the whole avenue — ${gang.tag} and ${other.tag} are officially into it.`,
      deltas: [{ label: '+8 clout', tone: 'gold' }, { label: `${other.tag} beef`, tone: 'neg' }],
    });
    return { state: next, ok: true, msg: `Declared beef with ${other.name}!` };
  }

  return { state: prev, ok: false, msg: 'Operation unavailable.' };
}
