import { areNpcsRelated } from './lineage';
import type { GameState, Npc } from './types';
import { clamp } from './utils';

/**
 * Qualifying filter for tracked NPC stats (Health, Stress, Mood).
 * Tracks Close circle, active Rivals, and contacts you interact with often
 * while skipping distant casual / filler city pedestrians.
 */
export function isTrackedNpc(npc: Npc): boolean {
  return (
    npc.group === 'family' ||
    npc.group === 'partner' ||
    npc.group === 'crew' ||
    npc.group === 'rival' ||
    Boolean(npc.isChild) ||
    Boolean(npc.married) ||
    Boolean(npc.engaged) ||
    npc.role === 'Cellmate' ||
    npc.role === 'Ex-Cellmate' ||
    npc.role === 'Ex-Inmate' ||
    npc.grudge === 'beef' ||
    npc.grudge === 'blood' ||
    npc.grudgeScore >= 35 ||
    (npc.alive && npc.bond >= 25) ||
    (npc.interactionCount ?? 0) >= 3
  );
}

/**
 * Derives realistic initial Stress and Mood values for a qualifying NPC
 * (or backfills older saves cleanly on first access).
 */
export function computeBaselineNpcStats(npc: Npc): { stress: number; mood: number } {
  let stress = 26;
  let mood = 62;

  if (npc.traits?.includes('paranoid')) stress += 16;
  if (npc.traits?.includes('hothead')) {
    stress += 10;
    mood -= 6;
  }
  if (npc.traits?.includes('straight-edge') || npc.traits?.includes('loyal')) {
    stress -= 6;
    mood += 4;
  }

  if (npc.inPrison) {
    stress += 26;
    mood -= 22;
  }
  if (npc.spiral) {
    stress += 18 + npc.spiral.severity * 8;
    mood -= 18 + npc.spiral.severity * 8;
  }
  if (npc.grudge === 'blood') {
    stress += 22;
    mood -= 24;
  } else if (npc.grudge === 'beef') {
    stress += 14;
    mood -= 14;
  } else if (npc.grudge === 'tension') {
    stress += 6;
    mood -= 6;
  }

  if (npc.hp < 50) {
    stress += 14;
    mood -= 14;
  } else if (npc.hp < 75) {
    stress += 6;
    mood -= 6;
  }

  if (npc.bond >= 50) {
    mood += 12;
    stress -= 6;
  } else if (npc.bond >= 20) {
    mood += 5;
  } else if (npc.bond <= -30) {
    mood -= 10;
  }

  return {
    stress: clamp(Math.round(stress), 4, 96),
    mood: clamp(Math.round(mood), 8, 96),
  };
}

/**
 * Ensures a tracked NPC has concrete `stress` and `mood` fields populated.
 * Returns normalized `{ hp, stress, mood }` without polluting filler NPCs.
 */
export function ensureTrackedNpcStats(npc: Npc): { hp: number; stress: number; mood: number } {
  const hp = clamp(Math.round(npc.hp ?? 100), 0, 100);
  if (npc.stress === undefined || npc.mood === undefined) {
    const base = computeBaselineNpcStats(npc);
    if (isTrackedNpc(npc)) {
      if (npc.stress === undefined) npc.stress = base.stress;
      if (npc.mood === undefined) npc.mood = base.mood;
    }
    return {
      hp,
      stress: npc.stress ?? base.stress,
      mood: npc.mood ?? base.mood,
    };
  }
  return {
    hp,
    stress: clamp(Math.round(npc.stress), 0, 100),
    mood: clamp(Math.round(npc.mood), 0, 100),
  };
}

export function shiftNpcStats(
  npc: Npc,
  delta: { hp?: number; stress?: number; mood?: number; forceTrack?: boolean }
): void {
  if (!npc.alive && delta.hp === undefined) return;
  const shouldHydrate = Boolean(delta.forceTrack) || isTrackedNpc(npc);
  if (shouldHydrate && (npc.stress === undefined || npc.mood === undefined)) {
    ensureTrackedNpcStats(npc);
  }
  if (delta.hp !== undefined) {
    npc.hp = clamp(Math.round((npc.hp ?? 100) + delta.hp), 0, 100);
  }
  if (delta.stress !== undefined && (shouldHydrate || npc.stress !== undefined)) {
    const curStress = npc.stress ?? computeBaselineNpcStats(npc).stress;
    npc.stress = clamp(Math.round(curStress + delta.stress), 0, 100);
  }
  if (delta.mood !== undefined && (shouldHydrate || npc.mood !== undefined)) {
    const curMood = npc.mood ?? computeBaselineNpcStats(npc).mood;
    npc.mood = clamp(Math.round(curMood + delta.mood), 0, 100);
  }
}

/**
 * Propagates bereavement / grief shock when an NPC dies so surviving family,
 * partners, and same-crew members react authentically in Stress, Mood, and history.
 */
export function applyBereavementShock(state: GameState, deceased: Npc): void {
  const dateStr = `${state.month}/${state.timeline_year}`;
  const isBoss = deceased.crewRank >= 4;

  for (const other of state.npcs) {
    if (!other.alive || other.id === deceased.id) continue;

    const isPartner = other.partnerNpcId === deceased.id || deceased.partnerNpcId === other.id;
    const isDirectKin =
      areNpcsRelated(state, deceased, other) ||
      (deceased.group === 'family' && other.group === 'family');
    const sameCrew = Boolean(deceased.gangId && other.gangId === deceased.gangId);

    if (!isPartner && !isDirectKin && !sameCrew) continue;

    if (isPartner || isDirectKin) {
      ensureTrackedNpcStats(other);
      shiftNpcStats(other, { stress: 28, mood: -32, forceTrack: true });
      other.lastLossTurn = state.turn;
      other.history.unshift({
        turn: state.turn,
        date: dateStr,
        note: `Grieving the loss of ${deceased.name}.`,
      });
      other.history = other.history.slice(0, 10);
    } else if (sameCrew && isTrackedNpc(other)) {
      const shock = isBoss ? 20 : 13;
      shiftNpcStats(other, { stress: shock, mood: -shock });
      if (isBoss) other.lastLossTurn = state.turn;
      other.history.unshift({
        turn: state.turn,
        date: dateStr,
        note: `Lost crewmate ${deceased.name}.`,
      });
      other.history = other.history.slice(0, 10);
    }
  }
}

export function getNpcStatusSummary(
  npc: Npc,
  currentTurn: number
): { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' } {
  if (!npc.alive) return { label: 'Deceased', tone: 'neutral' };
  const stats = ensureTrackedNpcStats(npc);

  if (npc.lastPressedTurn !== undefined && currentTurn - npc.lastPressedTurn <= 2) {
    return { label: 'Pressed on the block', tone: 'bad' };
  }
  if (npc.lastLossTurn !== undefined && currentTurn - npc.lastLossTurn <= 3) {
    return { label: 'Grieving recent loss', tone: 'bad' };
  }
  if (stats.hp <= 30) {
    return { label: 'Critically hurt', tone: 'bad' };
  }
  if (npc.spiral && !npc.spiral.inRehab) {
    return { label: 'Spiraling hard', tone: 'bad' };
  }
  if (npc.inPrison) {
    return { label: 'Locked in County', tone: 'warn' };
  }
  if (stats.stress >= 72) {
    return { label: 'Overstressed', tone: 'warn' };
  }
  if (stats.mood <= 28) {
    return { label: 'Low spirits', tone: 'warn' };
  }
  if (npc.grudge === 'blood') {
    return { label: 'Blood feud', tone: 'bad' };
  }
  if (npc.grudge === 'beef') {
    return { label: 'Holding beef', tone: 'warn' };
  }
  if (stats.mood >= 74 && stats.stress <= 35 && stats.hp >= 80) {
    return { label: 'High spirits', tone: 'good' };
  }
  if (stats.hp < 75) {
    return { label: 'Battered', tone: 'warn' };
  }
  return { label: 'Steady', tone: 'neutral' };
}

/**
 * Monthly upkeep for qualifying tracked NPCs:
 * - Lazy-hydrates stats for newly qualifying tracked NPCs
 * - Applies prison / spiral / grief pressure
 * - Gradually settles Stress & Mood toward trait baselines & recovers minor HP
 */
export function tickTrackedNpcStatsMonthly(state: GameState, rng: () => number): void {
  for (const npc of state.npcs) {
    if (!npc.alive || !isTrackedNpc(npc)) continue;
    const stats = ensureTrackedNpcStats(npc);

    let targetStress = 26;
    let targetMood = 62;

    if (npc.traits?.includes('paranoid')) targetStress += 16;
    if (npc.traits?.includes('hothead')) {
      targetStress += 10;
      targetMood -= 6;
    }
    if (npc.traits?.includes('straight-edge') || npc.traits?.includes('loyal')) {
      targetStress -= 5;
      targetMood += 4;
    }
    if (npc.bond >= 40) targetMood += 8;
    if (npc.grudge === 'beef') {
      targetStress += 14;
      targetMood -= 12;
    } else if (npc.grudge === 'blood') {
      targetStress += 22;
      targetMood -= 20;
    }

    let stressDelta = 0;
    let moodDelta = 0;

    if (npc.inPrison) {
      stressDelta += 4;
      moodDelta -= 4;
    }
    if (npc.spiral && !npc.spiral.inRehab) {
      stressDelta += 5 + npc.spiral.severity * 2;
      moodDelta -= 5 + npc.spiral.severity * 2;
    } else if (npc.spiral?.inRehab) {
      stressDelta -= 6;
      moodDelta += 7;
    }
    if (npc.lastLossTurn !== undefined && state.turn - npc.lastLossTurn <= 2) {
      stressDelta += 3;
      moodDelta -= 4;
    }

    // Gentle equilibrium drift back toward baseline
    if (stats.stress > targetStress) stressDelta -= Math.min(5, Math.ceil((stats.stress - targetStress) * 0.22));
    else if (stats.stress < targetStress) stressDelta += Math.min(4, Math.ceil((targetStress - stats.stress) * 0.18));

    if (stats.mood < targetMood) moodDelta += Math.min(5, Math.ceil((targetMood - stats.mood) * 0.22));
    else if (stats.mood > targetMood) moodDelta -= Math.min(4, Math.ceil((stats.mood - targetMood) * 0.18));

    // Tiny natural month-to-month variance
    stressDelta += rng() < 0.25 ? 2 : rng() > 0.78 ? -2 : 0;
    moodDelta += rng() < 0.25 ? 2 : rng() > 0.78 ? -2 : 0;

    // Natural minor HP healing when free, healthy-ish, and not overly stressed
    let hpDelta = 0;
    if (!npc.inPrison && !npc.spiral && stats.hp < 100) {
      hpDelta = stats.stress < 60 ? 5 : 2;
    } else if (npc.inPrison && stats.hp < 90 && rng() < 0.5) {
      hpDelta = 3;
    }

    shiftNpcStats(npc, { hp: hpDelta, stress: stressDelta, mood: moodDelta });
  }
}
