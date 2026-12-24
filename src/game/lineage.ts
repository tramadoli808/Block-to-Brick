import { createRng } from './utils';
import type { GameState, Gender, Npc, OriginType } from './types';

export interface HeirCandidate {
  npc: Npc;
  tier: 'child' | 'family' | 'homie';
  relationLabel: string;
  ageJump: number;
  startAge: number;
  parentsPreview: string | null;
}

export function playerEntityId(timelineGen: number): string {
  return `player_gen_${Math.max(1, timelineGen)}`;
}

export function isMotherRole(role: string): boolean {
  return /\b(mother|mom|mama)\b/i.test(role) && !/grand|in-law|step/i.test(role);
}

export function isFatherRole(role: string): boolean {
  return /\b(father|dad|pops)\b/i.test(role) && !/grand|in-law|step/i.test(role);
}

export function isSiblingRole(role: string): boolean {
  return /\b(sister|brother|sibling)\b/i.test(role) || /secret bio/i.test(role);
}

export function isChildRoleLabel(role: string): boolean {
  return /\b(your kid|your teen|your adult child|outside child|estranged kid)\b/i.test(role);
}

export function isAnyKinRoleLabel(role: string): boolean {
  return /\b(mother|mom|mama|father|dad|pops|grandma|grandmother|grandpa|grandfather|sister|brother|sibling|aunt|aunty|uncle|niece|nephew|cousin|son|daughter|your kid|your teen|your adult child|outside child|estranged kid|secret bio)\b/i.test(
    role
  );
}

/**
 * Resolves any character ID (NPC, current player, or deceased graveyard ancestor) into a display name.
 */
export function resolveEntityName(state: GameState, id?: string | null): string | null {
  if (!id) return null;
  if (id === playerEntityId(state.player.timelineGen)) return state.player.name;
  const npc = state.npcs.find((n) => n.id === id);
  if (npc) return npc.name;
  const grave = state.graveyard.find(
    (g) => g.playerEntityId === id || playerEntityId(g.timelineGen) === id
  );
  return grave?.name ?? null;
}

/**
 * Collects known parent IDs stored on an NPC across both modern (`motherNpcId`/`fatherNpcId`)
 * and legacy (`parentNpcId`/`otherParentNpcId`) fields.
 */
export function getNpcParentIds(npc: Npc): string[] {
  const out: string[] = [];
  const push = (id?: string | null) => {
    if (id && !out.includes(id)) out.push(id);
  };
  push(npc.motherNpcId);
  push(npc.fatherNpcId);
  push(npc.parentNpcId);
  push(npc.otherParentNpcId);
  return out;
}

/**
 * Checks whether an NPC is biological/immediate family or kin of the active player.
 * Used as the single source of truth to block all romance, intimacy, proposals, and marriage—
 * even if a biological parent or half-sibling sits in a non-family group (e.g. coworker/homie).
 */
export function isBiologicalKin(state: GameState, npc: Npc): boolean {
  if (npc.group === 'family' || npc.isChild || npc.isSecretBio) return true;
  if (isAnyKinRoleLabel(npc.role)) return true;

  const p = state.player;
  const myEntityId = playerEntityId(p.timelineGen);
  const npcParents = getNpcParentIds(npc);

  // Direct parent or child of current player
  if (p.bioMotherId && npc.id === p.bioMotherId) return true;
  if (p.bioFatherId && npc.id === p.bioFatherId) return true;
  if (npcParents.includes(myEntityId)) return true;

  // Player's grandparents / great-grandparents
  const myParents = [p.bioMotherId, p.bioFatherId].filter((x): x is string => Boolean(x));
  for (const pid of myParents) {
    const parentNpc = state.npcs.find((x) => x.id === pid);
    if (parentNpc) {
      const grandIds = getNpcParentIds(parentNpc);
      if (grandIds.includes(npc.id)) return true;
      // Player's aunts/uncles (siblings of player's parents)
      const npcGrandOverlap = grandIds.some((gid) => npcParents.includes(gid));
      if (npcGrandOverlap) return true;
    }
  }

  // Siblings or half-siblings of current player (share at least one biological parent)
  for (const pid of myParents) {
    if (npcParents.includes(pid)) return true;
  }

  // Nieces / nephews / grandchildren (NPC's parent is player's sibling or player's child)
  for (const pid of npcParents) {
    const par = state.npcs.find((x) => x.id === pid);
    if (!par) continue;
    const parParents = getNpcParentIds(par);
    if (parParents.includes(myEntityId)) return true;
    if (myParents.some((mp) => parParents.includes(mp))) return true;
  }

  return false;
}

/**
 * Checks whether two NPCs are related to EACH OTHER (direct parent/child, full or half siblings,
 * grandparents/grandchildren, aunts/uncles/nieces/nephews, or same starting family household).
 * Unlike `isBiologicalKin`, this works even for world-born NPCs who share no relation to the player.
 */
export function areNpcsRelated(state: GameState, a: Npc, b: Npc): boolean {
  if (a.id === b.id) return true;
  if (a.group === 'family' && b.group === 'family') return true;

  const aParents = getNpcParentIds(a);
  const bParents = getNpcParentIds(b);

  // Direct parent/child in either direction
  if (aParents.includes(b.id) || bParents.includes(a.id)) return true;

  // Full or half siblings (share any parent ID)
  if (aParents.some((pid) => bParents.includes(pid))) return true;

  // Grandparent / grandchild or aunt / uncle / niece / nephew
  for (const pid of aParents) {
    const par = state.npcs.find((x) => x.id === pid);
    if (!par) continue;
    const grandIds = getNpcParentIds(par);
    if (grandIds.includes(b.id)) return true;
    if (grandIds.some((gid) => bParents.includes(gid))) return true;
  }
  for (const pid of bParents) {
    const par = state.npcs.find((x) => x.id === pid);
    if (!par) continue;
    const grandIds = getNpcParentIds(par);
    if (grandIds.includes(a.id)) return true;
    if (grandIds.some((gid) => aParents.includes(gid))) return true;
  }

  return false;
}

/**
 * Computes the accurate household Origin label from who actually survived into the heir's generation.
 */
export function deriveOriginForHeir(npcs: Npc[]): OriginType {
  const aliveFam = npcs.filter((n) => n.alive && n.group === 'family');
  const livingParents = aliveFam.filter((n) => isMotherRole(n.role) || isFatherRole(n.role)).length;
  if (livingParents >= 2) return 'two-parent';
  if (livingParents === 1) return 'single parent';
  const hasElderKin = aliveFam.some((n) =>
    /\b(grandma|grandmother|grandpa|grandfather|aunt|aunty|uncle)\b/i.test(n.role)
  );
  if (hasElderKin) return 'aunty/grandma';
  const hasOlderSib = aliveFam.some((n) => /\b(older brother|older sister|older sibling)\b/i.test(n.role));
  if (hasOlderSib) return 'older sibling only';
  return 'adopted/foster';
}

export function siblingRoleLabel(npcGender: Gender, npcAge: number, heirAge: number): string {
  const older = npcAge > heirAge;
  if (npcGender === 'woman') return older ? 'Older Sister' : 'Younger Sister';
  if (npcGender === 'man') return older ? 'Older Brother' : 'Younger Brother';
  return older ? 'Older Sibling' : 'Younger Sibling';
}

export function nieceNephewRoleLabel(npcGender: Gender, npcAge: number): string {
  if (npcAge >= 18) {
    if (npcGender === 'woman') return 'Adult Niece';
    if (npcGender === 'man') return 'Adult Nephew';
    return 'Adult Nibling';
  }
  if (npcGender === 'woman') return 'Niece';
  if (npcGender === 'man') return 'Nephew';
  return "Sibling's Kid";
}

function getOtherParentPreview(state: GameState, npc: Npc, deceasedEntityId: string): string | null {
  const parentIds = getNpcParentIds(npc).filter((id) => id !== deceasedEntityId);
  const names = parentIds
    .map((id) => resolveEntityName(state, id))
    .filter((name): name is string => Boolean(name));
  if (names.length > 0) return `Other parent: ${names.join(' & ')}`;
  return null;
}

/**
 * Returns prioritized Death Screen heir candidates:
 * 1. Biological / adopted kids first (oldest & highest bond first)
 * 2. Close family next (spouse -> siblings -> nieces/nephews -> younger relatives -> parents)
 * 3. Top homies / crew ONLY as fallback if zero kids and zero family remain
 */
export function getEligibleHeirs(state: GameState): HeirCandidate[] {
  const p = state.player;
  const deceasedId = playerEntityId(p.timelineGen);
  const aliveNpcs = state.npcs.filter((n) => n.alive);

  const kids = aliveNpcs
    .filter((n) => {
      const pars = getNpcParentIds(n);
      return n.isChild || pars.includes(deceasedId);
    })
    .sort((a, b) => b.age - a.age || b.bond - a.bond);

  const kidIds = new Set(kids.map((k) => k.id));

  const familyRankScore = (n: Npc): number => {
    if (n.married || n.engaged || n.id === p.partnerNpcId) return 100;
    if (isSiblingRole(n.role)) return 80;
    if (/\b(niece|nephew|cousin)\b/i.test(n.role)) return 60;
    if (isMotherRole(n.role) || isFatherRole(n.role)) return 40;
    return 20;
  };

  const family = aliveNpcs
    .filter(
      (n) =>
        !kidIds.has(n.id) &&
        (n.group === 'family' || n.married || n.engaged || n.id === p.partnerNpcId)
    )
    .sort((a, b) => familyRankScore(b) - familyRankScore(a) || b.bond - a.bond);

  const toCandidate = (npc: Npc, tier: HeirCandidate['tier']): HeirCandidate => {
    const ageJump = npc.age < 18 ? 18 - npc.age : 1;
    const startAge = Math.max(18, npc.age + 1);
    let relationLabel = npc.role;
    if (tier === 'child') {
      relationLabel = npc.gender === 'man' ? 'Your Son' : npc.gender === 'woman' ? 'Your Daughter' : 'Your Kid';
    } else if (npc.married) {
      relationLabel = 'Spouse';
    } else if (npc.engaged || npc.id === p.partnerNpcId) {
      relationLabel = 'Partner';
    } else if (tier === 'homie') {
      relationLabel = npc.gangId ? 'Crew Ally' : 'Day-One Homie';
    }
    return {
      npc,
      tier,
      relationLabel,
      ageJump,
      startAge,
      parentsPreview: tier === 'child' ? getOtherParentPreview(state, npc, deceasedId) : null,
    };
  };

  if (kids.length > 0) {
    const kidCands = kids.slice(0, 4).map((k) => toCandidate(k, 'child'));
    if (kidCands.length < 3) {
      const bonusFam = family
        .filter((f) => f.married || f.engaged || f.id === p.partnerNpcId || isSiblingRole(f.role))
        .slice(0, 3 - kidCands.length)
        .map((f) => toCandidate(f, 'family'));
      return [...kidCands, ...bonusFam];
    }
    return kidCands;
  }

  if (family.length > 0) {
    return family.slice(0, 4).map((f) => toCandidate(f, 'family'));
  }

  const homies = aliveNpcs
    .filter((n) => (n.group === 'homie' || n.group === 'crew') && !n.cutOff && n.bond >= 0)
    .sort((a, b) => b.bond - a.bond)
    .slice(0, 3);

  return homies.map((h) => toCandidate(h, 'homie'));
}

/**
 * Links Gen-1 starting parents and siblings cleanly so siblings & secret bio-siblings
 * share biological parentage from turn 1.
 */
export function stampInitialFamilyLineage(state: GameState): void {
  const p = state.player;
  const fam = state.npcs.filter((n) => n.group === 'family');
  const mom = fam.find((n) => isMotherRole(n.role));
  const dad = fam.find((n) => isFatherRole(n.role));
  const grandma = fam.find((n) => /\b(grandma|grandmother)\b/i.test(n.role));
  const grandpa = fam.find((n) => /\b(grandpa|grandfather)\b/i.test(n.role));

  if (p.bioMotherId === undefined) p.bioMotherId = mom?.id ?? null;
  if (p.bioFatherId === undefined) p.bioFatherId = dad?.id ?? null;

  if (mom && grandma && !mom.motherNpcId) mom.motherNpcId = grandma.id;
  if (dad && grandpa && !dad.fatherNpcId) dad.fatherNpcId = grandpa.id;

  // Link Gen-1 Mother & Father mutually when no status has been stamped yet.
  // Randomly married, dating, or separated co-parents (deterministic per city seed).
  if (mom && dad && mom.partnerStatus === undefined && dad.partnerStatus === undefined) {
    const rng = createRng((state.city?.seed ?? 1337) + 917);
    const roll = rng();
    const status: 'married' | 'dating' | 'separated' =
      roll < 0.45 ? 'married' : roll < 0.7 ? 'dating' : 'separated';
    mom.partnerNpcId = dad.id;
    dad.partnerNpcId = mom.id;
    mom.partnerStatus = status;
    dad.partnerStatus = status;
  }

  for (const n of fam) {
    if (isSiblingRole(n.role)) {
      if (mom && !n.motherNpcId) n.motherNpcId = mom.id;
      if (dad && !n.fatherNpcId && !n.isSecretBio) n.fatherNpcId = dad.id;
    }
    if (/\b(aunt|aunty|uncle)\b/i.test(n.role)) {
      if (grandma && !n.motherNpcId) n.motherNpcId = grandma.id;
      if (grandpa && !n.fatherNpcId) n.fatherNpcId = grandpa.id;
    }
  }
}

/**
 * Idempotent self-healing repair pass for loaded saves & active runs.
 * Fixes legacy broken saves where:
 * - A child's canon mother/father was left in a non-family group (e.g. Shop Contact) with romance/affair flags
 * - Remaining siblings stayed tagged `isChild: true` after a generational jump
 * - Any biological kin retained stale romance, affair, or suspicion flags
 */
export function repairLineageState(state: GameState): void {
  const p = state.player;
  const myEntityId = playerEntityId(p.timelineGen);

  if (p.timelineGen === 1) {
    stampInitialFamilyLineage(state);
  }

  // Ensure graveyard entries have playerEntityId populated
  for (const g of state.graveyard) {
    if (!g.playerEntityId) g.playerEntityId = playerEntityId(g.timelineGen);
  }

  // Heal broken Gen 2+ saves where prior generation kids remained marked `isChild: true`
  // or where siblings/parents/grandparents carried stale romance or non-family bio-parent roles.
  if (p.timelineGen > 1) {
    // 1) Fix bio-parents if recorded on PlayerState
    if (p.bioMotherId) {
      const bioMom = state.npcs.find((n) => n.id === p.bioMotherId);
      if (bioMom) {
        bioMom.group = 'family';
        if (!isMotherRole(bioMom.role) && !/grand/i.test(bioMom.role)) bioMom.role = 'Mother';
        bioMom.isChild = false;
        bioMom.romance = 0;
        bioMom.married = false;
        bioMom.engaged = false;
        bioMom.affairWithPlayer = false;
        bioMom.cheatedOnPlayer = false;
        bioMom.suspicion = 0;
        if (p.partnerNpcId === bioMom.id) p.partnerNpcId = null;
      }
    }
    if (p.bioFatherId) {
      const bioDad = state.npcs.find((n) => n.id === p.bioFatherId);
      if (bioDad) {
        bioDad.group = 'family';
        if (!isFatherRole(bioDad.role) && !/grand/i.test(bioDad.role)) bioDad.role = 'Father';
        bioDad.isChild = false;
        bioDad.romance = 0;
        bioDad.married = false;
        bioDad.engaged = false;
        bioDad.affairWithPlayer = false;
        bioDad.cheatedOnPlayer = false;
        bioDad.suspicion = 0;
        if (p.partnerNpcId === bioDad.id) p.partnerNpcId = null;
      }
    }

    // 2) Detect pre-patch sibling leak: NPCs tagged `isChild: true` who clearly belong to an earlier gen
    //    (e.g. their role is already Brother/Sister/Aunt/Uncle/Grandma, or their parentNpcId points to a previous gen).
    const priorGraveIds = new Set(
      state.graveyard.filter((g) => g.timelineGen < p.timelineGen).map((g) => g.playerEntityId ?? playerEntityId(g.timelineGen))
    );
    for (const n of state.npcs) {
      if (n.isChild) {
        const pars = getNpcParentIds(n);
        const belongsToPrevGen = pars.some((id) => priorGraveIds.has(id)) && !pars.includes(myEntityId);
        const impossibleChildAge = n.age >= p.ageYears - 10 && !pars.includes(myEntityId);
        if (belongsToPrevGen || impossibleChildAge || (isAnyKinRoleLabel(n.role) && !isChildRoleLabel(n.role))) {
          n.isChild = false;
          n.group = 'family';
          if (isChildRoleLabel(n.role)) {
            n.role = siblingRoleLabel(n.gender, n.age, p.ageYears);
          }
        }
      }
    }
  }

  // Always scrub accidental romance/affair/engagement flags from any biological kin
  for (const n of state.npcs) {
    if (isBiologicalKin(state, n)) {
      if (n.romance > 0 || n.married || n.engaged || n.affairWithPlayer || n.cheatedOnPlayer || p.partnerNpcId === n.id) {
        n.romance = 0;
        n.married = false;
        n.engaged = false;
        n.affairWithPlayer = false;
        n.cheatedOnPlayer = false;
        n.suspicion = 0;
        if (p.partnerNpcId === n.id) p.partnerNpcId = null;
      }
    }
  }
}
