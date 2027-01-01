import {
  getAdjacentGangs,
  getGangBorderTiles,
  getGangTurfTiles,
  getNeighbors,
  getTurfValueScore,
} from './cityGenerator';
import { getActiveSectorKey, isNpcInActiveSector } from './region';
import {
  deriveGangTag,
  generateDistrictAnchoredGangName,
  loadCustomPacks,
  pickPaletteForGangName,
} from './customPacks';
import type { CreateNpcFn } from './gangOps';
import type {
  CanonicalTreatyStatus,
  FeedEntry,
  GameState,
  Gang,
  GangId,
  GangKind,
  GangLeaderRecord,
  GangLeaderStatus,
  GangPalette,
  GangPoliticsEvent,
  GangRankTier,
  GangTreaty,
  GangTreatyStatus,
  MilestoneBanner,
  Npc,
  Tile,
} from './types';

type FeedAddFn = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
type BannerAddFn = (banner: Omit<MilestoneBanner, 'id'>) => void;

import { clamp, cloneGameState, pick } from './utils';

function makeDeterministicId(prefix: string, seed: number, turn: number, seq: number): string {
  return `${prefix}_${(seed >>> 0).toString(36)}_${turn}_${seq}`;
}

/* ============================================================================
   COLOR SYSTEM & PALETTE INHERITANCE VARIANCE
   ============================================================================ */

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round(clamp((v + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function buildBasePalette(
  primaryHex: string,
  tagStyle: GangPalette['tagStyle'] = 'solid',
  explicitAccent?: string
): GangPalette {
  const { h, s, l } = hexToHsl(primaryHex);
  const secondary = hslToHex(h + 10, clamp(s * 0.72, 12, 70), clamp(l - 16, 16, 78));
  const accent = explicitAccent || hslToHex(h - 14, clamp(s * 1.05, 18, 86), clamp(l + 20, 42, 86));
  return {
    primary: primaryHex,
    secondary,
    accent,
    tagStyle,
  };
}

/**
 * Inheritance & Variance Rule:
 * - Child sets keep the parent's primary hue closely recognizable.
 * - Secondary / accent drift in a controlled band so sets read as lineage cousins.
 * - Hostile betrayal splinters (blood vs parent) flip/invert secondary & mark tagStyle: 'flipped'.
 */
export function inheritPalette(
  parentPalette: GangPalette,
  variantIndex: number,
  isBetrayal = false
): GangPalette {
  const p = hexToHsl(parentPalette.primary);
  const sign = variantIndex % 2 === 0 ? 1 : -1;

  if (isBetrayal) {
    // High-contrast flipped betrayal trim while keeping trace primary lineage
    const primary = hslToHex(p.h + sign * 8, clamp(p.s * 0.9, 18, 88), clamp(p.l - 4, 24, 62));
    const secondary = hslToHex(p.h + 180, clamp(p.s * 0.65, 22, 76), clamp(p.l < 50 ? 74 : 28, 22, 82));
    const accent = '#d94848';
    return { primary, secondary, accent, tagStyle: 'flipped' };
  }

  const hueShift = sign * (4 + ((variantIndex * 5) % 8));
  const primary = hslToHex(p.h + hueShift, clamp(p.s + sign * 4, 10, 88), clamp(p.l + (variantIndex % 3 === 0 ? 5 : -4), 24, 78));
  const secondary = hslToHex(p.h + sign * (22 + ((variantIndex * 7) % 14)), clamp(p.s * 0.78, 12, 72), clamp(p.l + (variantIndex % 2 === 0 ? -12 : 12), 18, 80));
  const accent = hslToHex(p.h - sign * (18 + ((variantIndex * 9) % 18)), clamp(p.s * 0.95, 18, 84), clamp(p.l + 18, 46, 88));
  const styles: GangPalette['tagStyle'][] = ['split', 'outline', 'slash', 'ring'];
  return {
    primary,
    secondary,
    accent,
    tagStyle: styles[variantIndex % styles.length],
  };
}

export function getGangPalette(gang: Gang): GangPalette {
  if (gang.palette && gang.palette.primary) return gang.palette;
  return buildBasePalette(gang.color || '#7c5cbf', gang.betrayedParent ? 'flipped' : 'solid');
}

/* ============================================================================
   DEFAULT RANK LABELS & CANONICAL HIERARCHY
   ============================================================================ */

export const CANONICAL_RANK_LABELS: Record<GangRankTier, string> = {
  5: 'Shotcaller',
  4: 'Underboss',
  3: 'Captain',
  2: 'Enforcer',
  1: 'Soldier',
};

const FACTION_RANK_FLAVORS: Array<Record<GangRankTier, string>> = [
  { 5: 'Shotcaller', 4: 'Right Hand', 3: 'Set Lead', 2: 'Shooter', 1: 'Corner Boy' },
  { 5: 'Boss', 4: 'Underboss', 3: 'Capo', 2: 'Enforcer', 1: 'Soldier' },
  { 5: 'Head Honcho', 4: 'Co-Sign', 3: 'Block Captain', 2: 'Heavy', 1: 'Runner' },
  { 5: 'Top Seat', 4: 'Treasurer', 3: 'District Lead', 2: 'Gunner', 1: 'Lookout' },
];

export function getRankLabel(gang: Gang, tier: number): string {
  const safeTier = clamp(Math.round(tier), 1, 5) as GangRankTier;
  return gang.rankLabels?.[safeTier] ?? CANONICAL_RANK_LABELS[safeTier];
}

/* ============================================================================
   5-STATE NORMALIZED DIPLOMACY MATRIX
   ============================================================================ */

export function normalizeTreatyStatus(raw?: GangTreatyStatus | null): CanonicalTreatyStatus {
  if (!raw) return 'neutral';
  if (raw === 'ceasefire') return 'truce';
  if (raw === 'war') return 'blood';
  if (raw === 'allied') return 'alliance';
  if (raw === 'truce' || raw === 'alliance' || raw === 'beef' || raw === 'blood') return raw;
  return 'neutral';
}

export function getPairTreaty(a: Gang, bId: GangId): Required<Pick<GangTreaty, 'status' | 'score' | 'disrespect'>> & Pick<GangTreaty, 'untilTurn' | 'lastChangeTurn' | 'reason'> {
  const raw = a.treaties?.[bId];
  const score = raw?.score ?? a.relations?.[bId] ?? 0;
  const status = normalizeTreatyStatus(raw?.status);
  const disrespect = raw?.disrespect ?? (status === 'blood' ? 85 : status === 'beef' ? 48 : 0);
  return {
    status,
    score,
    disrespect,
    untilTurn: raw?.untilTurn,
    lastChangeTurn: raw?.lastChangeTurn,
    reason: raw?.reason,
  };
}

export function setPairTreaty(
  a: Gang,
  b: Gang,
  status: CanonicalTreatyStatus,
  turn: number,
  options?: {
    score?: number;
    disrespect?: number;
    durationTurns?: number;
    reason?: string;
  }
): void {
  if (!a.treaties) a.treaties = {};
  if (!b.treaties) b.treaties = {};
  if (!a.relations) a.relations = {};
  if (!b.relations) b.relations = {};

  const prev = getPairTreaty(a, b.id);
  const nextScore = clamp(
    options?.score ??
      (status === 'alliance'
        ? Math.max(prev.score, 62)
        : status === 'truce'
          ? Math.max(prev.score, 5)
          : status === 'beef'
            ? Math.min(prev.score, -28)
            : status === 'blood'
              ? Math.min(prev.score, -72)
              : prev.score),
    -100,
    100
  );
  const nextDisrespect = clamp(
    options?.disrespect ??
      (status === 'blood'
        ? Math.max(prev.disrespect, 78)
        : status === 'beef'
          ? Math.max(prev.disrespect, 35)
          : status === 'truce' || status === 'alliance'
            ? 0
            : Math.max(0, prev.disrespect - 10)),
    0,
    100
  );

  const payload: GangTreaty = {
    status,
    score: nextScore,
    disrespect: nextDisrespect,
    untilTurn: options?.durationTurns ? turn + options.durationTurns : undefined,
    lastChangeTurn: turn,
    reason: options?.reason ?? prev.reason,
  };
  a.treaties[b.id] = { ...payload };
  b.treaties[a.id] = { ...payload };
  a.relations[b.id] = nextScore;
  b.relations[a.id] = nextScore;
}

export function shiftPairRelation(
  a: Gang,
  b: Gang,
  delta: number,
  turn: number,
  options?: { escalate?: boolean; reason?: string }
): void {
  const cur = getPairTreaty(a, b.id);
  const nextScore = clamp(cur.score + delta, -100, 100);
  let nextStatus = normalizeTreatyStatus(cur.status);
  let nextDisrespect = cur.disrespect;

  if (options?.escalate !== false) {
    if (nextStatus === 'beef' && nextScore <= -72) {
      nextStatus = 'blood';
      nextDisrespect = Math.max(nextDisrespect, 82);
    } else if (nextStatus === 'neutral' && nextScore <= -72) {
      nextStatus = 'blood';
      nextDisrespect = Math.max(nextDisrespect, 80);
    } else if (nextStatus === 'neutral' && nextScore <= -28) {
      nextStatus = 'beef';
      nextDisrespect = Math.max(nextDisrespect, 40);
    }
  }

  setPairTreaty(a, b, nextStatus, turn, {
    score: nextScore,
    disrespect: nextDisrespect,
    durationTurns: cur.untilTurn && cur.untilTurn > turn ? cur.untilTurn - turn : undefined,
    reason: options?.reason ?? cur.reason,
  });
}

export function isFallenLeaderName(state: GameState, gang: Gang, name: string): boolean {
  const low = name.trim().toLowerCase();
  if (!low) return true;
  if ((gang.fallenLeaders ?? []).some((l) => l.name.trim().toLowerCase() === low)) return true;
  if (state.npcs.some((n) => !n.alive && n.gangId === gang.id && n.name.trim().toLowerCase() === low)) {
    return true;
  }
  return false;
}

export function getUsedGangNames(state: GameState, gang: Gang): Set<string> {
  const used = new Set<string>();
  for (const l of gang.leaders ?? []) used.add(l.name.trim().toLowerCase());
  for (const l of gang.fallenLeaders ?? []) used.add(l.name.trim().toLowerCase());
  for (const n of state.npcs) {
    if (n.gangId === gang.id) used.add(n.name.trim().toLowerCase());
  }
  return used;
}

export function addFallenLeaderRecord(gang: Gang, rec: GangLeaderRecord): void {
  if (!gang.fallenLeaders) gang.fallenLeaders = [];
  const lowName = rec.name.trim().toLowerCase();
  const exists = gang.fallenLeaders.some(
    (f) => (rec.npcId && f.npcId === rec.npcId) || f.name.trim().toLowerCase() === lowName
  );
  if (!exists) {
    gang.fallenLeaders.unshift({ ...rec, status: 'dead' });
  }
}

export function eliminateGangLeader(
  state: GameState,
  gang: Gang,
  target: Npc | string,
  cause: string,
  opts?: {
    strengthPenalty?: number;
    cohesionPenalty?: number;
    vacancyTurns?: number;
    skipWipeCheck?: boolean;
  }
): { wipedOut: boolean; wasBoss: boolean; name: string } {
  const targetNpc = typeof target === 'string'
    ? state.npcs.find((n) => n.gangId === gang.id && n.name.trim().toLowerCase() === target.trim().toLowerCase()) ?? null
    : target;
  const name = targetNpc?.name ?? (typeof target === 'string' ? target : gang.leaderName);
  const lowName = name.trim().toLowerCase();

  if (targetNpc && targetNpc.alive) {
    targetNpc.alive = false;
    targetNpc.married = false;
    targetNpc.engaged = false;
    targetNpc.affairWithPlayer = false;
    if (state.player.partnerNpcId === targetNpc.id) state.player.partnerNpcId = null;
  }

  const prevRec = (gang.leaders ?? []).find(
    (l) => (targetNpc && l.npcId === targetNpc.id) || l.name.trim().toLowerCase() === lowName
  );
  const wasBoss = Boolean(
    (gang.leaderName && gang.leaderName.trim().toLowerCase() === lowName) ||
      (prevRec && prevRec.tier >= 5) ||
      (targetNpc && targetNpc.crewRank >= 5)
  );

  // Remove from active roster and archive into fallenLeaders
  gang.leaders = (gang.leaders ?? []).filter(
    (l) => !(targetNpc && l.npcId === targetNpc.id) && l.name.trim().toLowerCase() !== lowName
  );
  addFallenLeaderRecord(gang, {
    npcId: targetNpc?.id ?? prevRec?.npcId,
    name,
    tier: (wasBoss ? 5 : prevRec?.tier ?? clamp(targetNpc?.crewRank ?? 3, 1, 5)) as GangRankTier,
    loyalty: prevRec?.loyalty ?? 70,
    ambition: prevRec?.ambition ?? 65,
    respect: prevRec?.respect ?? 75,
    heat: prevRec?.heat ?? gang.heat,
    status: 'dead',
    assignedDistrictId: prevRec?.assignedDistrictId ?? gang.anchorDistrictId ?? undefined,
    diedTurn: state.turn,
    cause,
  });

  if (wasBoss) {
    if (gang.leaderName.trim().toLowerCase() === lowName) {
      gang.leaderName = '';
    }
    gang.leaderDeaths = (gang.leaderDeaths ?? 0) + 1;
    gang.shotCallerTurnsDown = 0;
    gang.leaderVacancyUntilTurn = Math.max(
      gang.leaderVacancyUntilTurn ?? 0,
      state.turn + (opts?.vacancyTurns ?? 2)
    );
    gang.cohesion = clamp((gang.cohesion ?? 0.78) - (opts?.cohesionPenalty ?? 0.16), 0.15, 1);
    gang.strength = clamp(gang.strength - (opts?.strengthPenalty ?? 12), 5, 100);
    gang.lastMove = `${name} eliminated — top seat vacant.`;
  } else {
    gang.strength = clamp(gang.strength - Math.round((opts?.strengthPenalty ?? 8) * 0.5), 5, 100);
  }

  let wipedOut = false;
  if (!opts?.skipWipeCheck && gang.id !== state.player.gangId && gang.isActive) {
    const turfCount = getGangTurfTiles(state, gang.id).length;
    const livingMembers = state.npcs.filter((n) => n.alive && n.gangId === gang.id);
    if (
      (turfCount === 0 && (gang.treasury < 750 || livingMembers.length === 0)) ||
      (wasBoss && livingMembers.length === 0 && turfCount <= 1) ||
      (wasBoss && gang.strength <= 10 && turfCount <= 1)
    ) {
      gang.isActive = false;
      gang.cavalryActive = false;
      gang.lastMove = 'Leadership wiped — crew collapsed.';
      wipedOut = true;
      recordPoliticsEvent(state, {
        kind: 'wipeout',
        title: `Wiped Out: ${gang.name} [${gang.tag}]`,
        detail: `${name}'s elimination finished ${gang.name} off across ${state.city.name}.`,
        primaryGangId: gang.id,
      });
    }
  }

  return { wipedOut, wasBoss, name };
}

export function promoteSuccessorFromMembers(
  state: GameState,
  gang: Gang,
  rng: () => number
): Npc | null {
  if (!gang.isActive) return null;
  if (state.turn < (gang.leaderVacancyUntilTurn ?? 0)) return null;

  const candidates = state.npcs
    .filter(
      (n) =>
        n.alive &&
        n.gangId === gang.id &&
        n.name !== state.player.name &&
        !isFallenLeaderName(state, gang, n.name)
    )
    .sort((a, b) => {
      if (Number(a.inPrison) !== Number(b.inPrison)) return Number(a.inPrison) - Number(b.inPrison);
      const aHere = Number(isNpcInActiveSector(state, a));
      const bHere = Number(isNpcInActiveSector(state, b));
      if (aHere !== bHere) return bHere - aHere;
      if (b.crewRank !== a.crewRank) return b.crewRank - a.crewRank;
      return b.bond - a.bond;
    });

  const successor = candidates[0];
  if (!successor) return null;

  const prevRank = clamp(successor.crewRank, 1, 4);
  successor.crewRank = 5;
  successor.role = `${gang.tag} ${getRankLabel(gang, 5)}`;
  gang.leaderName = successor.name;
  gang.leaderVacancyUntilTurn = 0;
  gang.shotCallerTurnsDown = 0;
  gang.cohesion = clamp((gang.cohesion ?? 0.7) - (prevRank >= 4 ? 0.04 : 0.1), 0.2, 1);
  gang.lastMove = `${successor.name} stepped up to lead ${gang.tag}.`;
  syncGangLeadersFromNpcs(state, gang, rng);
  return successor;
}

export function getChildSets(state: GameState, parentId: GangId): Gang[] {
  return state.gangs.filter((g) => g.isActive && g.parentGangId === parentId);
}

export function getParentGang(state: GameState, gang: Gang): Gang | null {
  if (!gang.parentGangId) return null;
  return state.gangs.find((g) => g.id === gang.parentGangId) ?? null;
}

export interface SetTransferRelation {
  sameLineage: boolean;
  relationType: 'parent' | 'child' | 'sibling' | null;
  relationLabel: string | null;
  treatyStatus: CanonicalTreatyStatus;
  isOnGoodTerms: boolean;
}

export function getSetTransferRelation(a: Gang, b: Gang): SetTransferRelation {
  const treaty = getPairTreaty(a, b.id);
  const treatyStatus = normalizeTreatyStatus(treaty.status);
  const rootA = a.rootGangId ?? a.parentGangId ?? a.id;
  const rootB = b.rootGangId ?? b.parentGangId ?? b.id;
  const isParent = b.id === a.parentGangId;
  const isChild = a.id === b.parentGangId;
  const isSibling = Boolean(
    !isParent &&
      !isChild &&
      ((a.parentGangId && a.parentGangId === b.parentGangId) || (rootA === rootB && a.id !== b.id))
  );
  const sameLineage = isParent || isChild || isSibling;
  if (!sameLineage) {
    return {
      sameLineage: false,
      relationType: null,
      relationLabel: null,
      treatyStatus,
      isOnGoodTerms: false,
    };
  }

  const relationType: SetTransferRelation['relationType'] = isParent
    ? 'parent'
    : isChild
      ? 'child'
      : 'sibling';
  const relationLabel = isParent
    ? 'Parent Umbrella'
    : isChild
      ? 'Child Set'
      : 'Sister Set';

  const directlyBetrayed =
    (isParent && Boolean(a.betrayedParent)) || (isChild && Boolean(b.betrayedParent));
  const reconciled = treatyStatus === 'alliance' || treatyStatus === 'truce';
  const hostiles =
    treatyStatus === 'beef' ||
    treatyStatus === 'blood' ||
    treaty.score < -10 ||
    a.grudge === 'blood' ||
    b.grudge === 'blood';

  const isOnGoodTerms = !hostiles && (!directlyBetrayed || reconciled);

  return {
    sameLineage: true,
    relationType,
    relationLabel,
    treatyStatus,
    isOnGoodTerms,
  };
}

export function recordPoliticsEvent(
  state: GameState,
  evt: Omit<GangPoliticsEvent, 'id' | 'turn' | 'month' | 'year'>
): void {
  if (!state.gangPoliticsLog) state.gangPoliticsLog = [];
  const id = makeDeterministicId('gp', state.city.seed, state.turn, state.gangPoliticsLog.length + 1);
  state.gangPoliticsLog.unshift({
    id,
    turn: state.turn,
    month: state.month,
    year: state.timeline_year,
    ...evt,
  });
  if (state.gangPoliticsLog.length > 80) state.gangPoliticsLog.length = 80;
}

/* ============================================================================
   NAMING POOLS FOR DYNAMIC VACUUM CREWS & SPLINTER SETS
   ============================================================================ */

const TAG_STYLE_CYCLE: GangPalette['tagStyle'][] = ['solid', 'split', 'outline', 'slash', 'ring'];

function makeTag(name: string, existingTags: Set<string>, fallbackIdx: number): string {
  return deriveGangTag(name, existingTags, fallbackIdx);
}

function makeUniqueGangId(state: GameState, prefix: 'set' | 'vac' | 'plr'): GangId {
  let seq = state.gangs.length + 1;
  while (state.gangs.some((g) => g.id === `${prefix}_${seq}`)) seq += 1;
  return `${prefix}_${seq}`;
}

/* ============================================================================
   HYDRATE LEADERSHIP & METADATA FOR ANY LEGACY OR NEW GANG
   ============================================================================ */

export function syncGangLeadersFromNpcs(state: GameState, gang: Gang, rng: () => number): void {
  if (!gang.fallenLeaders) gang.fallenLeaders = [];
  const members = state.npcs.filter((n) => n.gangId === gang.id);
  const existingMap = new Map<string, GangLeaderRecord>();
  for (const l of gang.leaders ?? []) {
    if (l.status === 'dead') {
      addFallenLeaderRecord(gang, l);
      continue;
    }
    existingMap.set(l.npcId ?? l.name, l);
  }

  // Archive dead members with rank >= 3 or matching leaderName into fallenLeaders
  for (const n of members) {
    if (n.alive) continue;
    const isBossOrOfficer =
      n.crewRank >= 3 ||
      (gang.leaderName && n.name.trim().toLowerCase() === gang.leaderName.trim().toLowerCase());
    if (isBossOrOfficer) {
      const prev = existingMap.get(n.id) ?? existingMap.get(n.name);
      addFallenLeaderRecord(gang, {
        npcId: n.id,
        name: n.name,
        tier: clamp(n.name === gang.leaderName ? 5 : n.crewRank, 1, 5) as GangRankTier,
        loyalty: prev?.loyalty ?? 70,
        ambition: prev?.ambition ?? 60,
        respect: prev?.respect ?? 70,
        heat: prev?.heat ?? gang.heat,
        status: 'dead',
        assignedDistrictId: prev?.assignedDistrictId ?? gang.anchorDistrictId ?? undefined,
        diedTurn: prev?.diedTurn ?? state.turn,
        cause: prev?.cause ?? 'Eliminated in street conflict.',
      });
    }
  }

  // If gang.leaderName refers to a fallen leader (and isn't the living player), clear it to prevent revival clones!
  if (
    gang.leaderName &&
    !(gang.leaderName === state.player.name && !state.player.dead) &&
    isFallenLeaderName(state, gang, gang.leaderName)
  ) {
    gang.leaderName = '';
    if (!gang.leaderVacancyUntilTurn) {
      gang.leaderVacancyUntilTurn = state.turn + 2;
    }
  }

  const nextLeaders: GangLeaderRecord[] = [];
  const turfTiles = getGangTurfTiles(state, gang.id);
  const defaultDist = gang.anchorDistrictId ?? turfTiles[0]?.districtId;

  // Player leader slot if player is living Shotcaller
  if (gang.leaderName === state.player.name && !state.player.dead) {
    nextLeaders.push({
      name: state.player.name,
      tier: 5,
      loyalty: 100,
      ambition: 90,
      respect: clamp(Math.round(state.player.clout * 0.6), 20, 100),
      heat: clamp(state.player.heat, 0, 100),
      status: state.prison ? 'jailed' : 'active',
      assignedDistrictId: defaultDist,
    });
  }

  const seenNames = new Set<string>(nextLeaders.map((l) => l.name.trim().toLowerCase()));
  const aliveMembers = members
    .filter((n) => n.alive && n.name !== state.player.name)
    .sort((a, b) => b.crewRank - a.crewRank || b.bond - a.bond);

  for (const n of aliveMembers) {
    const lowName = n.name.trim().toLowerCase();
    if (seenNames.has(lowName)) continue;
    if (nextLeaders.length >= 6 && n.crewRank < 3) continue;
    const prev = existingMap.get(n.id) ?? existingMap.get(n.name);
    const tier = clamp(n.name === gang.leaderName ? 5 : n.crewRank, 1, 5) as GangRankTier;
    const status: GangLeaderStatus = n.inPrison ? 'jailed' : 'active';
    const baseLoyalty = prev?.loyalty ?? (tier === 5 ? 92 : n.traits?.includes('loyal') ? 78 : n.traits?.includes('hothead') ? 48 : 62 + Math.floor(rng() * 18));
    const baseAmbition = prev?.ambition ?? (tier >= 4 ? 58 + Math.floor(rng() * 28) : tier === 3 ? 42 + Math.floor(rng() * 34) : 25 + Math.floor(rng() * 30));
    const baseRespect = prev?.respect ?? clamp(30 + tier * 13 + Math.floor(rng() * 12), 15, 98);
    nextLeaders.push({
      npcId: n.id,
      name: n.name,
      tier,
      loyalty: clamp(baseLoyalty, 0, 100),
      ambition: clamp(baseAmbition, 0, 100),
      respect: clamp(baseRespect, 0, 100),
      heat: clamp(prev?.heat ?? gang.heat, 0, 100),
      status,
      assignedDistrictId: prev?.assignedDistrictId ?? state.tiles.find((t) => t.id === n.tileId)?.districtId ?? defaultDist,
    });
    seenNames.add(lowName);
  }

  // Only allow fallback boss record while active, non-empty, not fallen, and not in vacancy
  if (
    gang.isActive &&
    gang.leaderName &&
    !isFallenLeaderName(state, gang, gang.leaderName) &&
    !nextLeaders.some((l) => l.name.trim().toLowerCase() === gang.leaderName.trim().toLowerCase())
  ) {
    nextLeaders.unshift({
      name: gang.leaderName,
      tier: 5,
      loyalty: 95,
      ambition: 75,
      respect: 72,
      heat: gang.heat,
      status: gang.shotCallerTurnsDown >= 3 ? 'jailed' : 'active',
      assignedDistrictId: defaultDist,
    });
  }

  gang.leaders = nextLeaders.sort((a, b) => b.tier - a.tier || b.respect - a.respect);
}

export function hydrateGangPolitics(state: GameState, rng: () => number): GameState {
  if (!state.gangPoliticsLog) state.gangPoliticsLog = [];

  for (let i = 0; i < state.gangs.length; i++) {
    const g = state.gangs[i];
    if (!g.kind) g.kind = g.parentGangId ? 'set' : 'umbrella';
    if (!g.rootGangId) g.rootGangId = g.parentGangId ?? g.id;
    if (!g.palette) {
      const baseStyle = TAG_STYLE_CYCLE[i % TAG_STYLE_CYCLE.length];
      g.palette = buildBasePalette(g.color, g.betrayedParent ? 'flipped' : baseStyle);
    }
    if (!g.color) g.color = g.palette.primary;
    if (!g.rankLabels) g.rankLabels = { ...FACTION_RANK_FLAVORS[i % FACTION_RANK_FLAVORS.length] };
    if (g.foundedTurn === undefined) g.foundedTurn = 1;
    if (!g.foundedReason) g.foundedReason = 'origin';
    if (g.splinterCount === undefined) g.splinterCount = 0;
    if (!Array.isArray(g.fallenLeaders)) g.fallenLeaders = [];
    if (g.leaderVacancyUntilTurn === undefined) g.leaderVacancyUntilTurn = 0;
    if (g.leaderDeaths === undefined) g.leaderDeaths = 0;
    if (!g.isActive) g.cavalryActive = false;

    if (!g.anchorTileId || !g.anchorDistrictId) {
      const turf = getGangTurfTiles(state, g.id);
      if (turf.length > 0) {
        const best = [...turf].sort((a, b) => getTurfValueScore(b) - getTurfValueScore(a))[0];
        g.anchorTileId = best.id;
        g.anchorDistrictId = best.districtId;
      }
    }

    if (!g.treaties) g.treaties = {};
    if (!g.relations) g.relations = {};
    syncGangLeadersFromNpcs(state, g, rng);
  }

  // Reconcile relations <-> treaties symmetrically across all gangs to prevent drift
  for (let i = 0; i < state.gangs.length; i++) {
    const a = state.gangs[i];
    for (let j = i + 1; j < state.gangs.length; j++) {
      const b = state.gangs[j];
      const ta = a.treaties?.[b.id];
      const tb = b.treaties?.[a.id];
      const hasAny = Boolean(ta || tb || a.relations?.[b.id] !== undefined || b.relations?.[a.id] !== undefined);
      if (!hasAny) continue;

      let status = normalizeTreatyStatus(ta?.status ?? tb?.status);
      // Prefer extreme status if symmetric copies disagreed
      const rankStatus = (s: CanonicalTreatyStatus) =>
        s === 'blood' ? 4 : s === 'beef' ? 3 : s === 'alliance' ? 2 : s === 'truce' ? 1 : 0;
      if (ta && tb && rankStatus(normalizeTreatyStatus(tb.status)) > rankStatus(status)) {
        status = normalizeTreatyStatus(tb.status);
      }

      const scores = [a.relations?.[b.id], b.relations?.[a.id], ta?.score, tb?.score].filter(
        (v): v is number => typeof v === 'number' && !Number.isNaN(v)
      );
      let score = scores.length > 0 ? scores.reduce((acc, v) => (Math.abs(v) > Math.abs(acc) ? v : acc), scores[0]) : 0;
      score = clamp(Math.round(score), -100, 100);

      let disrespect = Math.max(
        ta?.disrespect ?? 0,
        tb?.disrespect ?? 0,
        status === 'blood' ? 82 : status === 'beef' ? 44 : 0
      );

      // Heal status/score contradictions (e.g., relations = -100 while status = 'beef')
      if (status === 'beef' && score <= -72) {
        status = 'blood';
        disrespect = Math.max(disrespect, 82);
      } else if (status === 'neutral' && score <= -72) {
        status = 'blood';
        disrespect = Math.max(disrespect, 80);
      } else if (status === 'neutral' && score <= -28) {
        status = 'beef';
        disrespect = Math.max(disrespect, 40);
      } else if (status === 'blood' && score > -50) {
        score = -72;
      } else if (status === 'beef' && score > -10) {
        score = -28;
      } else if (status === 'alliance' && score < 35) {
        score = 62;
      } else if (status === 'truce' && score < -20) {
        score = 5;
      }

      const merged: GangTreaty = {
        status,
        score,
        disrespect: clamp(disrespect, 0, 100),
        untilTurn: ta?.untilTurn ?? tb?.untilTurn,
        lastChangeTurn: Math.max(ta?.lastChangeTurn ?? 0, tb?.lastChangeTurn ?? 0) || undefined,
        reason: ta?.reason ?? tb?.reason,
      };
      a.treaties = a.treaties ?? {};
      b.treaties = b.treaties ?? {};
      a.treaties[b.id] = { ...merged };
      b.treaties[a.id] = { ...merged };
      a.relations[b.id] = score;
      b.relations[a.id] = score;
    }
  }

  return state;
}

/* ============================================================================
   DYNAMIC FACTION CREATION (VACUUM, SPLINTER, SET, PLAYER)
   ============================================================================ */

export interface FoundGangOptions {
  name: string;
  tag?: string;
  primaryColor: string;
  accentColor?: string;
  vibe?: string;
  kind?: GangKind;
  parentGangId?: GangId | null;
  anchorTileId?: string;
  isBetrayal?: boolean;
}

export function foundPlayerGang(
  prev: GameState,
  opts: FoundGangOptions,
  createNpcFn: CreateNpcFn
): { state: GameState; ok: boolean; msg: string; gangId?: GangId } {
  const cleanName = opts.name.trim();
  if (cleanName.length < 3) return { state: prev, ok: false, msg: 'Name must be at least 3 characters.' };
  const p = prev.player;
  if (p.dead) return { state: prev, ok: false, msg: 'Dead players cannot found a crew.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot claim street blocks while locked up.' };

  const foundCost = 180;
  if (p.cash < foundCost) {
    return { state: prev, ok: false, msg: `Need $${foundCost} cash for paint, burner phones, and corner buy-in.` };
  }

  const next = cloneGameState(prev, { tiles: true });
  const rng = () => Math.random();
  const existingTags = new Set(next.gangs.map((g) => g.tag.toUpperCase()));
  const cleanTag = (opts.tag?.trim().toUpperCase() || makeTag(cleanName, existingTags, next.gangs.length + 1)).slice(0, 4);

  // Pick anchor block: requested tile, player's current block if buildable, or nearest walkable non-civic block
  const isClaimable = (t: Tile | undefined) =>
    Boolean(
      t &&
        !t.isWater &&
        !t.isRoad &&
        t.zoneType !== 'suburbs' &&
        t.zoneType !== 'park' &&
        t.poiType !== 'precinct' &&
        t.poiType !== 'courthouse' &&
        t.poiType !== 'bank' &&
        t.poiType !== 'clinic' &&
        t.poiType !== 'home'
    );

  let anchorTile = opts.anchorTileId ? next.tiles.find((t) => t.id === opts.anchorTileId) : undefined;
  if (!isClaimable(anchorTile)) {
    const playerTile = next.tiles.find((t) => t.col === next.player.tileCol && t.row === next.player.tileRow);
    if (isClaimable(playerTile)) anchorTile = playerTile;
    else {
      const nbrs = getNeighbors(next, next.player.tileCol, next.player.tileRow, true);
      anchorTile = nbrs.find((n) => isClaimable(n));
    }
  }
  if (!anchorTile) {
    anchorTile = next.tiles.find((t) => isClaimable(t) && !t.turfOwnerId) ?? next.tiles.find((t) => isClaimable(t));
  }
  if (!anchorTile) return { state: prev, ok: false, msg: 'No claimable anchor block found.' };

  const parent = opts.parentGangId ? next.gangs.find((g) => g.id === opts.parentGangId) ?? null : null;
  const oldGangId = next.player.gangId;
  const oldGang = oldGangId ? next.gangs.find((g) => g.id === oldGangId) ?? null : null;
  const isBreakaway = Boolean(oldGang && !parent && opts.isBetrayal);
  const kind: GangKind = parent ? 'set' : opts.kind ?? 'umbrella';

  const palette: GangPalette = parent
    ? inheritPalette(getGangPalette(parent), (parent.splinterCount ?? 0) + 1, Boolean(opts.isBetrayal))
    : buildBasePalette(opts.primaryColor, 'solid', opts.accentColor);
  if (opts.accentColor && !opts.isBetrayal) palette.accent = opts.accentColor;

  const newId = makeUniqueGangId(next, parent ? 'set' : 'plr');
  const distName = next.districts.find((d) => d.id === anchorTile?.districtId)?.name ?? 'The Block';

  const newGang: Gang = {
    id: newId,
    name: cleanName,
    tag: cleanTag,
    vibe: opts.vibe?.trim() || (parent ? `Set under ${parent.tag} · ${distName}` : `Player-founded · ${distName}`),
    color: palette.primary,
    palette,
    pattern: parent?.pattern ?? 'slash',
    initiationType: 'vouch',
    strength: 34,
    treasury: 320,
    aggression: 0.62,
    cohesion: 0.88,
    relations: {},
    treaties: {},
    heat: 14,
    relation: 100,
    grudge: 'none',
    lastMove: `Claimed anchor block ${anchorTile.label}.`,
    leaderName: next.player.name,
    shotCallerTurnsDown: 0,
    isActive: true,
    kind,
    parentGangId: parent?.id ?? null,
    rootGangId: parent ? parent.rootGangId ?? parent.id : newId,
    anchorDistrictId: anchorTile.districtId,
    anchorTileId: anchorTile.id,
    rankLabels: { ...FACTION_RANK_FLAVORS[next.gangs.length % FACTION_RANK_FLAVORS.length] },
    splinterCount: 0,
    foundedTurn: next.turn,
    foundedReason: isBreakaway ? 'splinter' : 'player',
    betrayedParent: isBreakaway,
  };

  if (parent) parent.splinterCount = (parent.splinterCount ?? 0) + 1;

  // Claim anchor tile + up to 1 unclaimed/former-parent neighbor block
  const prevOwnerId = anchorTile.turfOwnerId ?? anchorTile.gangId;
  anchorTile.turfOwnerId = newId;
  anchorTile.gangId = newId;
  if (anchorTile.owner !== 'player') anchorTile.owner = newId;
  anchorTile.hasGraffiti = true;

  const extraNbr = getNeighbors(next, anchorTile.col, anchorTile.row, true).find(
    (n) => isClaimable(n) && (!n.turfOwnerId || (isBreakaway && n.turfOwnerId === oldGangId))
  );
  if (extraNbr) {
    extraNbr.turfOwnerId = newId;
    extraNbr.gangId = newId;
    if (extraNbr.owner !== 'player') extraNbr.owner = newId;
    extraNbr.hasGraffiti = true;
  }

  // Push new gang into uncapped roster & initialize 5-state treaties
  next.gangs.push(newGang);
  for (const other of next.gangs) {
    if (other.id === newId || !other.isActive) continue;
    if (parent && other.id === parent.id && !opts.isBetrayal) {
      setPairTreaty(newGang, other, 'alliance', next.turn, { score: 80, disrespect: 0, reason: 'Parent set bond' });
    } else if (isBreakaway && oldGang && other.id === oldGang.id) {
      setPairTreaty(newGang, other, 'blood', next.turn, { score: -82, disrespect: 88, reason: 'Hostile breakaway' });
    } else if (prevOwnerId && other.id === prevOwnerId) {
      setPairTreaty(newGang, other, 'beef', next.turn, { score: -42, disrespect: 50, reason: 'Stole anchor block' });
    } else {
      setPairTreaty(newGang, other, 'neutral', next.turn, { score: 0, disrespect: 0 });
    }
  }

  // Bring over loyal old-gang buddies if breaking away, plus seed 2 starter soldiers
  if (oldGang && isBreakaway) {
    const loyalists = next.npcs.filter((n) => n.alive && !n.inPrison && n.gangId === oldGang.id && n.bond >= 25).slice(0, 2);
    for (const l of loyalists) {
      l.gangId = newId;
      l.group = 'crew';
      l.role = `${cleanTag} ${getRankLabel(newGang, l.crewRank >= 3 ? 4 : 3)}`;
    }
  }

  for (let k = 0; k < 2; k++) {
    const npc = createNpcFn(
      makeDeterministicId('crew', next.city.seed, next.turn, next.npcs.length + k + 1),
      `${cleanTag} ${k === 0 ? getRankLabel(newGang, 4) : getRankLabel(newGang, 2)}`,
      'crew',
      newId,
      anchorTile.id,
      20 + k * 4,
      36 - k * 8,
      rng,
      { crewRank: k === 0 ? 4 : 2, goldChain: k === 0, sectorKey: getActiveSectorKey(next), homeSectorKey: getActiveSectorKey(next) }
    );
    next.npcs.unshift(npc);
  }

  next.player.cash -= foundCost;
  next.player.gangId = newId;
  next.player.streetRankIndex = 5;
  next.player.clout += 22;
  next.player.heat = clamp(next.player.heat + 10, 0, 100);
  syncGangLeadersFromNpcs(next, newGang, rng);

  recordPoliticsEvent(next, {
    kind: isBreakaway ? 'splinter' : 'creation',
    title: isBreakaway ? `Breakaway Set: ${cleanName}` : `New Crew Founded: ${cleanName}`,
    detail: parent
      ? `${next.player.name} spun off ${cleanName} [${cleanTag}] as a set under ${parent.name} on ${anchorTile.label}.`
      : isBreakaway && oldGang
        ? `${next.player.name} broke out of ${oldGang.name} with ${cleanName} [${cleanTag}] and flipped ${anchorTile.label} into blood war.`
        : `${next.player.name} claimed ${anchorTile.label} in ${distName} and raised the ${cleanTag} banner.`,
    primaryGangId: newId,
    secondaryGangId: parent?.id ?? oldGang?.id,
    districtId: anchorTile.districtId,
    tileId: anchorTile.id,
  });

  next.banners.unshift({
    id: makeDeterministicId('bn', next.city.seed, next.turn, next.banners.length + 1),
    title: isBreakaway ? `Broke Away: ${cleanTag}` : `Founded ${cleanTag}`,
    detail: `${cleanName} holds ${anchorTile.label}.`,
    tone: 'gold',
  });
  next.feed.unshift({
    id: makeDeterministicId('f', next.city.seed, next.turn, next.feed.length + 1),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    location: anchorTile.label,
    title: isBreakaway ? `Splinter War: ${cleanName} [${cleanTag}]` : `New Banner: ${cleanName} [${cleanTag}]`,
    body: parent
      ? `You opened ${cleanName} as an official ${parent.name} set on ${anchorTile.label}.`
      : isBreakaway && oldGang
        ? `You walked out on ${oldGang.name}, flipped ${anchorTile.label}, and kicked off a blood feud.`
        : `Paid $${foundCost} for paint and street buy-in. ${cleanName} is live on the map.`,
    deltas: [
      { label: `-$${foundCost}`, tone: 'neg' },
      { label: '+22 clout', tone: 'gold' },
      { label: cleanTag, tone: 'purple' },
    ],
  });

  return { state: next, ok: true, msg: `${cleanName} [${cleanTag}] is live on ${anchorTile.label}!`, gangId: newId };
}

/* ============================================================================
   AUTONOMOUS POLITICS TICK: SUCCESSION, SPLINTER, VACUUM, MERGE, DIPLOMACY
   ============================================================================ */

function triggerSplinterSet(
  state: GameState,
  parent: Gang,
  rebel: Npc | null,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn,
  reason: string
): Gang | null {
  const parentTurf = getGangTurfTiles(state, parent.id);
  if (parentTurf.length < 5) return null;

  const border = getGangBorderTiles(state, parent.id);
  const seedTile = (border.length > 0 ? pick(border, rng) : pick(parentTurf, rng));
  const splitTiles: Tile[] = [seedTile];
  const maxTake = clamp(Math.floor(parentTurf.length * 0.3), 2, 4);

  const frontier = [...getNeighbors(state, seedTile.col, seedTile.row, true)];
  while (splitTiles.length < maxTake && frontier.length > 0) {
    const candidate = frontier.shift()!;
    if (candidate.turfOwnerId === parent.id && !splitTiles.some((t) => t.id === candidate.id)) {
      splitTiles.push(candidate);
      frontier.push(...getNeighbors(state, candidate.col, candidate.row, false));
    }
  }
  if (splitTiles.length < 2) return null;

  const distName = state.districts.find((d) => d.id === seedTile.districtId)?.name ?? 'Border';
  const shortDist = distName.split(' ')[0];
  const existingNames = new Set(state.gangs.map((g) => g.name.toLowerCase()));
  const existingTags = new Set(state.gangs.map((g) => g.tag.toUpperCase()));
  const name = generateDistrictAnchoredGangName(distName, existingNames, rng, 'splinter');
  const tag = makeTag(name, existingTags, state.gangs.length + 1);
  const newId = makeUniqueGangId(state, 'set');
  const isBetrayal = rng() < 0.48 || parent.cohesion < 0.42;

  parent.splinterCount = (parent.splinterCount ?? 0) + 1;
  const parentPalette = getGangPalette(parent);
  const palette = inheritPalette(parentPalette, parent.splinterCount, isBetrayal);

  const leaderNpc =
    rebel ??
    state.npcs.find((n) => n.alive && !n.inPrison && n.gangId === parent.id && n.name !== parent.leaderName);
  const leaderName = leaderNpc?.name ?? `Lil ${shortDist}`;

  const childSet: Gang = {
    id: newId,
    name,
    tag,
    vibe: isBetrayal ? `Betrayed ${parent.tag} · ${distName}` : `${parent.tag} splinter set · ${distName}`,
    color: palette.primary,
    palette,
    pattern: isBetrayal ? 'slash' : parent.pattern,
    initiationType: parent.initiationType,
    strength: clamp(Math.round(parent.strength * 0.68), 22, 68),
    treasury: Math.max(420, Math.round(parent.treasury * 0.28)),
    aggression: clamp(parent.aggression + (isBetrayal ? 0.14 : 0.04), 0.35, 0.92),
    cohesion: 0.72,
    relations: {},
    treaties: {},
    heat: clamp(parent.heat + 8, 10, 100),
    relation: isBetrayal ? -24 : parent.relation,
    grudge: isBetrayal ? 'beef' : 'none',
    lastMove: `Split from ${parent.tag} over ${reason}.`,
    leaderName,
    shotCallerTurnsDown: 0,
    isActive: true,
    kind: 'set',
    parentGangId: parent.id,
    rootGangId: parent.rootGangId ?? parent.id,
    anchorDistrictId: seedTile.districtId,
    anchorTileId: seedTile.id,
    rankLabels: parent.rankLabels ? { ...parent.rankLabels } : { ...CANONICAL_RANK_LABELS },
    splinterCount: 0,
    foundedTurn: state.turn,
    foundedReason: 'splinter',
    betrayedParent: isBetrayal,
  };

  parent.treasury = Math.max(200, parent.treasury - childSet.treasury);
  parent.cohesion = clamp(parent.cohesion + 0.12, 0.25, 0.95);
  parent.strength = clamp(parent.strength - 6, 14, 100);

  for (const t of splitTiles) {
    t.turfOwnerId = newId;
    t.gangId = newId;
    if (t.owner !== 'player') t.owner = newId;
    t.hasGraffiti = true;
  }

  // Move rebel + 1 loyalist to new set
  if (leaderNpc) {
    leaderNpc.gangId = newId;
    leaderNpc.crewRank = 5;
    leaderNpc.role = `${childSet.tag} ${getRankLabel(childSet, 5)}`;
    leaderNpc.tileId = seedTile.id;
    if (isBetrayal) {
      leaderNpc.grudge = 'blood';
      leaderNpc.grudgeScore = 76;
    }
  }
  const follower = state.npcs.find(
    (n) => n.alive && !n.inPrison && n.gangId === parent.id && n.id !== leaderNpc?.id && n.name !== parent.leaderName && n.name !== state.player.name
  );
  if (follower) {
    follower.gangId = newId;
    follower.crewRank = Math.max(3, follower.crewRank);
    follower.role = `${childSet.tag} ${getRankLabel(childSet, follower.crewRank)}`;
    follower.tileId = splitTiles[1]?.id ?? seedTile.id;
  } else {
    state.npcs.push(
      createNpcFn(
        makeDeterministicId('setnpc', state.city.seed, state.turn, state.npcs.length + 1),
        `${childSet.tag} ${getRankLabel(childSet, 3)}`,
        state.player.gangId === newId ? 'crew' : isBetrayal ? 'rival' : 'homie',
        newId,
        seedTile.id,
        21 + Math.floor(rng() * 8),
        isBetrayal ? -20 : 4,
        rng,
        { crewRank: 3, sectorKey: getActiveSectorKey(state), homeSectorKey: getActiveSectorKey(state) }
      )
    );
  }

  state.gangs.push(childSet);

  // Set treaties: either hostile blood betrayal or autonomous allied/neutral set
  for (const other of state.gangs) {
    if (other.id === newId || !other.isActive) continue;
    if (other.id === parent.id) {
      setPairTreaty(childSet, parent, isBetrayal ? 'blood' : 'truce', state.turn, {
        score: isBetrayal ? -84 : 18,
        disrespect: isBetrayal ? 88 : 10,
        durationTurns: isBetrayal ? undefined : 5,
        reason: isBetrayal ? `Betrayed parent (${reason})` : `Autonomous split (${reason})`,
      });
    } else {
      const parentRel = getPairTreaty(parent, other.id);
      const inheritStatus = normalizeTreatyStatus(isBetrayal && parentRel.status === 'blood' ? 'neutral' : parentRel.status);
      setPairTreaty(childSet, other, inheritStatus, state.turn, {
        score: Math.round(parentRel.score * (isBetrayal ? 0.35 : 0.75)),
        disrespect: Math.round(parentRel.disrespect * 0.5),
      });
    }
  }

  syncGangLeadersFromNpcs(state, childSet, rng);
  syncGangLeadersFromNpcs(state, parent, rng);

  recordPoliticsEvent(state, {
    kind: 'splinter',
    title: isBetrayal ? `Betrayal Split: ${name} Leaves ${parent.tag}` : `New Set: ${name} [${tag}]`,
    detail: `${leaderName} split ${splitTiles.length} blocks in ${distName} away from ${parent.name} (${reason}). ${isBetrayal ? 'Flips secondary colors — immediate blood war.' : 'Keeps lineage colors under uneasy truce.'}`,
    primaryGangId: newId,
    secondaryGangId: parent.id,
    districtId: seedTile.districtId,
    tileId: seedTile.id,
  });

  addFeed({
    category: isBetrayal ? 'conflict' : 'gang',
    location: seedTile.label,
    title: isBetrayal ? `Splinter Betrayal: ${name} [${tag}]` : `Set Split: ${name} [${tag}]`,
    body: `${leaderName} pulled ${splitTiles.length} blocks out of ${parent.name} after ${reason}. ${isBetrayal ? `Colors flipped — it's blood between ${tag} and ${parent.tag}.` : `They still fly ${parent.tag}'s base hue as a separate set.`}`,
    speakerName: leaderName,
    speakerId: leaderNpc?.id,
    deltas: [
      { label: `${tag} formed`, tone: 'purple' },
      { label: isBetrayal ? 'blood split' : 'parent lineage', tone: isBetrayal ? 'heat' : 'neutral' },
    ],
  });

  if (parent.id === state.player.gangId) {
    addBanner({
      title: isBetrayal ? 'Crew Betrayed!' : 'Set Splintered',
      detail: `${leaderName} left with ${name} (${splitTiles.length} blocks).`,
      tone: isBetrayal ? 'brick' : 'gold',
    });
  }

  return childSet;
}

function tryVacuumFillSpawn(
  state: GameState,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  addFeed: FeedAddFn
): Gang | null {
  // Keep uncapped but paced cleanly so the city doesn't flood with micro-crews every single turn
  const activeCount = state.gangs.filter((g) => g.isActive).length;
  if (activeCount >= 16) return null; // soft ecology pace threshold (NOT a hard roster cap — player & splinters bypass this!)

  const highZones = new Set(['projects', 'hood', 'commercial', 'industrial', 'waterfront']);
  for (const dist of state.districts) {
    if (!highZones.has(dist.zoneType)) continue;
    const unclaimed = state.tiles.filter(
      (t) =>
        t.districtId === dist.id &&
        !t.isWater &&
        !t.isRoad &&
        !t.turfOwnerId &&
        t.poiType !== 'home' &&
        t.poiType !== 'precinct' &&
        t.poiType !== 'courthouse' &&
        t.poiType !== 'bank' &&
        t.poiType !== 'clinic'
    );
    if (unclaimed.length < 4) continue;
    const avgTraffic = unclaimed.reduce((s, t) => s + t.footTraffic, 0) / unclaimed.length;
    if (avgTraffic < 42 && state.city.heatLevel < 28) continue;

    // Found a vacuum pocket — pick highest-value anchor tile
    const anchor = [...unclaimed].sort((a, b) => getTurfValueScore(b) - getTurfValueScore(a))[0];
    const cluster = [anchor];
    for (const n of getNeighbors(state, anchor.col, anchor.row, true)) {
      if (cluster.length >= 3) break;
      if (!n.isWater && !n.isRoad && !n.turfOwnerId && n.districtId === dist.id) cluster.push(n);
    }
    if (cluster.length < 2) continue;

    const existingNames = new Set(state.gangs.map((g) => g.name.toLowerCase()));
    const existingTags = new Set(state.gangs.map((g) => g.tag.toUpperCase()));
    const usedHexes = new Set(state.gangs.map((g) => g.color.toLowerCase()));
    const name = generateDistrictAnchoredGangName(dist.name, existingNames, rng, 'vacuum');
    const tag = makeTag(name, existingTags, state.gangs.length + 1);
    const newId = makeUniqueGangId(state, 'vac');

    const strictHueMatch = loadCustomPacks().gangPools.strictHueMatch !== false;
    const { primary, accent } = pickPaletteForGangName(name, rng, usedHexes, strictHueMatch);
    const palette = buildBasePalette(primary, pick(TAG_STYLE_CYCLE, rng), accent);

    const newCrew: Gang = {
      id: newId,
      name,
      tag,
      vibe: `Vacuum crew · ${dist.name}`,
      color: palette.primary,
      palette,
      pattern: pick(['diag', 'dot', 'cross', 'grid', 'slash', 'ring'] as const, rng),
      initiationType: pick(['jump_in', 'vouch', 'clout', 'tax_run'] as const, rng),
      strength: 28 + Math.floor(rng() * 14),
      treasury: 680 + Math.floor(rng() * 520),
      aggression: Number((0.46 + rng() * 0.34).toFixed(2)),
      cohesion: Number((0.68 + rng() * 0.22).toFixed(2)),
      relations: {},
      treaties: {},
      heat: 16,
      relation: 0,
      grudge: 'none',
      lastMove: `Moved into unclaimed ${dist.name}.`,
      leaderName: 'Unknown Lead',
      shotCallerTurnsDown: 0,
      isActive: true,
      kind: 'umbrella',
      parentGangId: null,
      rootGangId: newId,
      anchorDistrictId: dist.id,
      anchorTileId: anchor.id,
      rankLabels: { ...FACTION_RANK_FLAVORS[state.gangs.length % FACTION_RANK_FLAVORS.length] },
      splinterCount: 0,
      foundedTurn: state.turn,
      foundedReason: 'vacuum',
    };

    for (const t of cluster) {
      t.turfOwnerId = newId;
      t.gangId = newId;
      if (t.owner !== 'player') t.owner = newId;
      t.hasGraffiti = true;
    }

    const bossNpc = createNpcFn(
      makeDeterministicId('vacboss', state.city.seed, state.turn, state.npcs.length + 1),
      `${name} ${getRankLabel(newCrew, 5)}`,
      'homie',
      newId,
      anchor.id,
      23 + Math.floor(rng() * 11),
      2,
      rng,
      { crewRank: 5, goldChain: true, sectorKey: getActiveSectorKey(state), homeSectorKey: getActiveSectorKey(state) }
    );
    newCrew.leaderName = bossNpc.name;
    state.npcs.push(bossNpc);
    for (let k = 0; k < 2; k++) {
      state.npcs.push(
        createNpcFn(
          makeDeterministicId('vacnpc', state.city.seed, state.turn, state.npcs.length + 1),
          `${name} ${getRankLabel(newCrew, k === 0 ? 3 : 1)}`,
          'homie',
          newId,
          cluster[k % cluster.length].id,
          19 + Math.floor(rng() * 7),
          0,
          rng,
          { crewRank: k === 0 ? 3 : 1, sectorKey: getActiveSectorKey(state), homeSectorKey: getActiveSectorKey(state) }
        )
      );
    }

    state.gangs.push(newCrew);
    for (const other of state.gangs) {
      if (other.id === newId || !other.isActive) continue;
      setPairTreaty(newCrew, other, 'neutral', state.turn, { score: -4 + Math.floor(rng() * 14), disrespect: 0 });
    }
    syncGangLeadersFromNpcs(state, newCrew, rng);

    recordPoliticsEvent(state, {
      kind: 'creation',
      title: `Vacuum Crew Formed: ${name} [${tag}]`,
      detail: `Unclaimed blocks in ${dist.name} pulled heat and traffic — ${bossNpc.name} staked out ${cluster.length} corners.`,
      primaryGangId: newId,
      districtId: dist.id,
      tileId: anchor.id,
    });
    addFeed({
      category: 'gang',
      location: anchor.label,
      title: `New Crew on the Map: ${name} [${tag}]`,
      body: `${bossNpc.name} moved into unclaimed corners of ${dist.name} and claimed ${cluster.length} blocks.`,
      speakerName: bossNpc.name,
      speakerId: bossNpc.id,
      deltas: [{ label: `${tag} formed`, tone: 'purple' }],
    });
    return newCrew;
  }

  return null;
}

export function mergeFactions(
  state: GameState,
  dominant: Gang,
  absorbed: Gang,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn,
  reason = 'Border pact consolidation'
): void {
  const absorbedTiles = getGangTurfTiles(state, absorbed.id);
  for (const t of absorbedTiles) {
    t.turfOwnerId = dominant.id;
    t.gangId = dominant.id;
    if (t.owner !== 'player') t.owner = dominant.id;
  }

  dominant.treasury = (dominant.treasury ?? 0) + (absorbed.treasury ?? 0);
  dominant.strength = clamp(dominant.strength + Math.round(absorbed.strength * 0.3), 20, 100);
  dominant.legacyAccents = Array.from(
    new Set([...(dominant.legacyAccents ?? []), getGangPalette(absorbed).primary])
  ).slice(-3);

  // Move surviving absorbed NPCs into dominant; former boss demoted to high-ambition Captain (future splinter risk!)
  for (const n of state.npcs) {
    if (n.gangId !== absorbed.id) continue;
    n.gangId = dominant.id;
    if (n.name === absorbed.leaderName && n.name !== state.player.name) {
      n.crewRank = Math.min(n.crewRank, 3);
      n.role = `${dominant.tag} ${getRankLabel(dominant, 3)} (ex-${absorbed.tag})`;
    }
  }

  if (state.player.gangId === absorbed.id) {
    state.player.gangId = dominant.id;
    state.player.streetRankIndex = Math.min(state.player.streetRankIndex, 4);
    addBanner({
      title: `Merged Into ${dominant.tag}`,
      detail: `${absorbed.name} consolidated under ${dominant.name}.`,
      tone: 'purple',
    });
  }

  absorbed.isActive = false;
  absorbed.cavalryActive = false;
  absorbed.mergedIntoId = dominant.id;
  absorbed.lastMove = `Merged into ${dominant.name} [${dominant.tag}].`;
  dominant.lastMove = `Absorbed ${absorbed.name} [${absorbed.tag}] (${absorbedTiles.length} blocks).`;
  syncGangLeadersFromNpcs(state, dominant, rng);

  // Keep dominant's former-boss leader flagged with elevated ambition for future splinter drama
  const exBossRec = dominant.leaders?.find((l) => l.name === absorbed.leaderName);
  if (exBossRec) {
    exBossRec.loyalty = clamp(exBossRec.loyalty - 18, 15, 95);
    exBossRec.ambition = clamp(exBossRec.ambition + 22, 40, 99);
  }

  recordPoliticsEvent(state, {
    kind: 'merge',
    title: `Merged: ${absorbed.tag} → ${dominant.tag}`,
    detail: `${absorbed.name} pooled ${absorbedTiles.length} blocks & treasury into ${dominant.name} (${reason}). Former ${absorbed.tag} leads remain potential splinter risks.`,
    primaryGangId: dominant.id,
    secondaryGangId: absorbed.id,
  });

  addFeed({
    category: 'gang',
    location: dominant.anchorTileId ? state.tiles.find((t) => t.id === dominant.anchorTileId)?.label ?? state.city.name : state.city.name,
    title: `Faction Merge: ${absorbed.name} Joins ${dominant.name}`,
    body: `${absorbed.name} folded ${absorbedTiles.length} blocks into ${dominant.name}. ${dominant.tag} keeps its main banner with a nod to ${absorbed.tag}'s colors.`,
    deltas: [
      { label: `${dominant.tag} +${absorbedTiles.length} blocks`, tone: 'gold' },
      { label: `${absorbed.tag} merged`, tone: 'purple' },
    ],
  });
}

export function tickDynamicGangPolitics(
  state: GameState,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  hydrateGangPolitics(state, rng);
  const activeGangs = state.gangs.filter((g) => g.isActive);

  // 1. Wipeout check for gangs reduced to 0 blocks & low treasury
  for (const g of activeGangs) {
    const turfCount = getGangTurfTiles(state, g.id).length;
    if (turfCount === 0 && (g.treasury ?? 0) < 600 && g.id !== state.player.gangId) {
      g.isActive = false;
      g.cavalryActive = false;
      g.lastMove = 'Driven off the map.';
      recordPoliticsEvent(state, {
        kind: 'wipeout',
        title: `Wiped Out: ${g.name} [${g.tag}]`,
        detail: `${g.name} lost their last block and disbanded across ${state.city.name}.`,
        primaryGangId: g.id,
      });
      addFeed({
        category: 'gang',
        location: state.city.name,
        title: `Crew Folded: ${g.name}`,
        body: `${g.name} [${g.tag}] ran out of corners and cash — their banner is off the streets.`,
        deltas: [{ label: `${g.tag} wiped`, tone: 'neg' }],
      });
    }
  }

  const aliveGangs = state.gangs.filter((g) => g.isActive);

  // 2. Border Friction & Disrespect Matrix across adjacent gangs
  for (let i = 0; i < aliveGangs.length; i++) {
    const a = aliveGangs[i];
    const adjIds = getAdjacentGangs(state, a.id);
    for (let j = i + 1; j < aliveGangs.length; j++) {
      const b = aliveGangs[j];
      if (!adjIds.includes(b.id)) continue;
      const tr = getPairTreaty(a, b.id);
      if (tr.status === 'neutral' && rng() < 0.28) {
        const nextDis = clamp(tr.disrespect + 8, 0, 100);
        const nextScore = clamp(tr.score - 5, -100, 100);
        setPairTreaty(a, b, nextDis >= 36 ? 'beef' : 'neutral', state.turn, {
          score: nextScore,
          disrespect: nextDis,
          reason: nextDis >= 36 ? 'Border corner friction' : tr.reason,
        });
        if (nextDis >= 36) {
          recordPoliticsEvent(state, {
            kind: 'beef',
            title: `Border Beef: ${a.tag} vs ${b.tag}`,
            detail: `Overlapping corners pushed disrespect past the tipping point between ${a.name} and ${b.name}.`,
            primaryGangId: a.id,
            secondaryGangId: b.id,
          });
        }
      } else if (tr.status === 'beef' && rng() < 0.24 * ((a.aggression + b.aggression) * 0.6)) {
        const nextDis = clamp(tr.disrespect + 12, 0, 100);
        const escalateToBlood = nextDis >= 76;
        setPairTreaty(a, b, escalateToBlood ? 'blood' : 'beef', state.turn, {
          score: clamp(tr.score - 12, -100, 100),
          disrespect: nextDis,
          reason: escalateToBlood ? 'Disrespect exploded on sight' : tr.reason,
        });
        if (escalateToBlood) {
          recordPoliticsEvent(state, {
            kind: 'blood',
            title: `BLOOD WAR: ${a.tag} vs ${b.tag}`,
            detail: `Repeated disrespect turned ${a.name} vs ${b.name} into full on-sight blood war.`,
            primaryGangId: a.id,
            secondaryGangId: b.id,
          });
          addFeed({
            category: 'conflict',
            location: state.city.name,
            title: `Blood War: ${a.tag} & ${b.tag}`,
            body: `No more talk — ${a.name} and ${b.name} are on sight across every bordering avenue.`,
            deltas: [{ label: 'blood war', tone: 'heat' }],
          });
        }
      }
    }
  }

  // 3. Splinter Risk Check (overstretched turf, low cohesion, high-ambition captain)
  if (aliveGangs.length >= 2 && rng() < 0.14) {
    const candidate = aliveGangs.find((g) => {
      const turfCount = getGangTurfTiles(state, g.id).length;
      const rebel = (g.leaders ?? []).find((l) => l.tier >= 3 && l.tier <= 4 && l.status === 'active' && l.ambition - l.loyalty >= 14);
      return turfCount >= 6 && (g.cohesion < 0.56 || Boolean(rebel) || turfCount >= 18);
    });
    if (candidate) {
      const rebelRec = (candidate.leaders ?? []).find(
        (l) => l.tier >= 3 && l.tier <= 4 && l.status === 'active' && l.name !== candidate.leaderName
      );
      const rebelNpc = rebelRec?.npcId ? state.npcs.find((n) => n.id === rebelRec.npcId) ?? null : null;
      const reason =
        candidate.cohesion < 0.56
          ? 'dropping cohesion'
          : getGangTurfTiles(state, candidate.id).length >= 18
            ? 'overstretched turf'
            : 'ambitious lieutenant push';
      triggerSplinterSet(state, candidate, rebelNpc, rng, createNpcFn, addFeed, addBanner, reason);
    }
  }

  // 4. Vacuum Fill Spawn in unclaimed high-value districts
  if (rng() < 0.18) {
    tryVacuumFillSpawn(state, rng, createNpcFn, addFeed);
  }

  // 5. Merge Check between weakened/allied border-sharing sets with low ego friction
  if (rng() < 0.16) {
    const current = state.gangs.filter((g) => g.isActive);
    for (let i = 0; i < current.length; i++) {
      const a = current[i];
      const adj = getAdjacentGangs(state, a.id);
      const aTurf = getGangTurfTiles(state, a.id).length;
      let merged = false;
      for (const bId of adj) {
        const b = current.find((g) => g.id === bId && g.isActive);
        if (!b || b.id === a.id) continue;
        const tr = getPairTreaty(a, b.id);
        const bTurf = getGangTurfTiles(state, b.id).length;
        const compatible = tr.status === 'alliance' || (tr.status === 'truce' && (a.strength < 32 || b.strength < 32));
        if (!compatible) continue;
        const [dom, abs] = a.strength + aTurf * 2 >= b.strength + bTurf * 2 ? [a, b] : [b, a];
        if (abs.id === state.player.gangId && abs.leaderName === state.player.name) continue;
        mergeFactions(state, dom, abs, rng, addFeed, addBanner, tr.status === 'alliance' ? 'Allied consolidation' : 'Weakened set absorbed');
        merged = true;
        break;
      }
      if (merged) break;
    }
  }

  // 6. Succession check if a boss is jailed/vacant/recently fallen — split if two ambitious captains collide
  for (const g of state.gangs.filter((x) => x.isActive)) {
    syncGangLeadersFromNpcs(state, g, rng);
    const activeCaptains = (g.leaders ?? []).filter(
      (l) => l.status === 'active' && l.tier >= 3 && l.tier <= 4 && l.name !== g.leaderName
    );
    const bossRec = g.leaderName ? (g.leaders ?? []).find((l) => l.name === g.leaderName) : null;
    const bossUnavailable = !g.leaderName || (bossRec && bossRec.status === 'jailed');
    if (bossUnavailable && activeCaptains.length >= 2) {
      const [c1, c2] = [...activeCaptains].sort((x, y) => y.ambition - x.ambition);
      if (c1.ambition >= 65 && c2.ambition >= 62 && c2.loyalty < 65 && rng() < 0.45) {
        const npc2 = c2.npcId ? state.npcs.find((n) => n.id === c2.npcId) ?? null : null;
        triggerSplinterSet(state, g, npc2, rng, createNpcFn, addFeed, addBanner, `succession feud after ${g.leaderName || 'fallen leadership'}`);
      }
    }
  }
}

/* ============================================================================
   READ-ONLY SUMMARY & EXTERNAL DEVTOOLS JSON EXPORT
   ============================================================================ */

export interface GangPoliticsSummary {
  totalFactions: number;
  totalActive: number;
  umbrellas: number;
  sets: number;
  defunct: number;
  activeBeefs: Array<{ a: string; b: string; disrespect: number; score: number }>;
  bloodWars: Array<{ a: string; b: string; disrespect: number; score: number }>;
  alliances: Array<{ a: string; b: string; score: number }>;
  truces: Array<{ a: string; b: string; untilTurn?: number }>;
  recentSplinters: GangPoliticsEvent[];
  recentMerges: GangPoliticsEvent[];
  colorLineages: Array<{
    id: GangId;
    name: string;
    tag: string;
    kind: GangKind;
    parentGangId: GangId | null;
    betrayedParent: boolean;
    palette: GangPalette;
    legacyAccents: string[];
    turfCount: number;
  }>;
  eventsLog: GangPoliticsEvent[];
}

export function getGangPoliticsSummary(state: GameState): GangPoliticsSummary {
  const active = state.gangs.filter((g) => g.isActive);
  const activeBeefs: GangPoliticsSummary['activeBeefs'] = [];
  const bloodWars: GangPoliticsSummary['bloodWars'] = [];
  const alliances: GangPoliticsSummary['alliances'] = [];
  const truces: GangPoliticsSummary['truces'] = [];

  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      const tr = getPairTreaty(a, b.id);
      if (tr.status === 'beef') activeBeefs.push({ a: a.tag, b: b.tag, disrespect: tr.disrespect, score: tr.score });
      else if (tr.status === 'blood') bloodWars.push({ a: a.tag, b: b.tag, disrespect: tr.disrespect, score: tr.score });
      else if (tr.status === 'alliance') alliances.push({ a: a.tag, b: b.tag, score: tr.score });
      else if (tr.status === 'truce') truces.push({ a: a.tag, b: b.tag, untilTurn: tr.untilTurn });
    }
  }

  const log = state.gangPoliticsLog ?? [];
  return {
    totalFactions: state.gangs.length,
    totalActive: active.length,
    umbrellas: active.filter((g) => (g.kind ?? 'umbrella') === 'umbrella').length,
    sets: active.filter((g) => g.kind === 'set').length,
    defunct: state.gangs.filter((g) => !g.isActive).length,
    activeBeefs,
    bloodWars,
    alliances,
    truces,
    recentSplinters: log.filter((e) => e.kind === 'splinter').slice(0, 8),
    recentMerges: log.filter((e) => e.kind === 'merge').slice(0, 8),
    colorLineages: active.map((g) => ({
      id: g.id,
      name: g.name,
      tag: g.tag,
      kind: g.kind ?? (g.parentGangId ? 'set' : 'umbrella'),
      parentGangId: g.parentGangId ?? null,
      betrayedParent: Boolean(g.betrayedParent),
      palette: getGangPalette(g),
      legacyAccents: g.legacyAccents ?? [],
      turfCount: getGangTurfTiles(state, g.id).length,
    })),
    eventsLog: log.slice(0, 24),
  };
}

export function exportGangPoliticsJson(state: GameState): string {
  const payload = {
    city: state.city.name,
    seed: state.city.seed,
    turn: state.turn,
    gangs: state.gangs.filter((g) => (g.kind ?? 'umbrella') === 'umbrella'),
    sets: state.gangs.filter((g) => g.kind === 'set'),
    summary: getGangPoliticsSummary(state),
    eventsLog: state.gangPoliticsLog ?? [],
  };
  return JSON.stringify(payload, null, 2);
}
