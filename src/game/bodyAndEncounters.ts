import { hairPoolForGender, MUSCLE_META, NATURAL_HAIR_COLORS } from './data';
import { getActiveSectorKey, isRegionActive } from './region';
import type {
  BodyFrame,
  BodyState,
  FeedEntry,
  GameState,
  GangId,
  Gender,
  InjuryLocation,
  InjuryRecord,
  InjurySeverity,
  MuscleGroup,
  Npc,
  PlayerState,
  StreetEncounter,
  Tile,
} from './types';

import { getMealActionCost } from './achievements';
import { recordDeath } from './legacy';
import { canUseTurnAction, clamp, cloneGameState, pick, recordTurnAction, uid } from './utils';

export function defaultBodyState(): BodyState {
  return {
    chest: 22,
    lats: 20,
    arms: 22,
    legs: 26,
    core: 24,
    pending: { chest: 0, lats: 0, arms: 0, legs: 0, core: 0 },
    fatigue: 8,
    proteinBoost: 0,
    creatineTurns: 0,
    gearTurns: 0,
    gearStack: 0,
    gearSource: null,
    lastTrainedTurn: 0,
  };
}

export function getGearRiskLevel(body?: BodyState | null): 'none' | 'low' | 'elevated' | 'danger' {
  const stack = body?.gearStack ?? 0;
  if (stack <= 0) return 'none';
  if (stack === 1) return 'low';
  if (stack === 2) return 'elevated';
  return 'danger';
}

export function getInjuryPenalties(injuries: InjuryRecord[]): {
  strengthPenalty: number;
  fleePenalty: number;
  hpCapPenalty: number;
  limp: boolean;
  activeCount: number;
} {
  let strengthPenalty = 0;
  let fleePenalty = 0;
  let hpCapPenalty = 0;
  let limp = false;
  let activeCount = 0;

  for (const inj of injuries) {
    if (inj.monthsLeft <= 0 && !inj.permanent) continue;
    activeCount += 1;
    const mult = inj.permanent ? 0.55 : inj.severity === 'severe' ? 1 : inj.severity === 'moderate' ? 0.65 : 0.35;
    if (inj.location === 'shoulder' || inj.location === 'wrist') {
      strengthPenalty += Math.round(12 * mult);
    } else if (inj.location === 'knee' || inj.location === 'ankle') {
      fleePenalty += Math.round(0.18 * mult * 100) / 100;
      strengthPenalty += Math.round(6 * mult);
      if (inj.severity !== 'mild' || inj.permanent) limp = true;
    } else if (inj.location === 'back') {
      strengthPenalty += Math.round(14 * mult);
      fleePenalty += Math.round(0.1 * mult * 100) / 100;
    } else if (inj.location === 'ribs') {
      hpCapPenalty += Math.round(14 * mult);
    } else if (inj.location === 'jaw') {
      hpCapPenalty += Math.round(6 * mult);
    }
  }

  return { strengthPenalty, fleePenalty, hpCapPenalty, limp, activeCount };
}

export function computeStrength(body: BodyState, injuries: InjuryRecord[] = []): number {
  const b = body ?? defaultBodyState();
  const base = b.chest * 0.22 + b.lats * 0.18 + b.arms * 0.2 + b.legs * 0.22 + b.core * 0.18;
  const gearBonus = (b.gearTurns ?? 0) > 0 ? Math.min(16, 10 + Math.max(0, (b.gearStack ?? 1) - 1) * 3) : 0;
  const pen = getInjuryPenalties(injuries);
  return Math.round(clamp(base + gearBonus - pen.strengthPenalty, 5, 100));
}

export function computeBodyFrame(body: BodyState): BodyFrame {
  const b = body ?? defaultBodyState();
  const avg = (b.chest + b.lats + b.arms + b.legs + b.core) / 5;
  if (avg >= 82) return 'hulking';
  if (avg >= 66) return 'unit';
  if (avg >= 50) return 'built';
  if (avg >= 36) return 'solid';
  if (avg >= 22) return 'average';
  return 'lean';
}

export function frameLabel(frame: BodyFrame): string {
  switch (frame) {
    case 'hulking': return 'Hulking';
    case 'unit': return 'Absolute Unit';
    case 'built': return 'Built';
    case 'solid': return 'Solid';
    case 'average': return 'Average';
    default: return 'Lean';
  }
}

export function getPerceptionBonus(player: PlayerState): {
  intimidateBonus: number;
  fightBonus: number;
  fleePenalty: number;
  frame: BodyFrame;
  limp: boolean;
  reactionHint: string | null;
} {
  const body = player.body ?? defaultBodyState();
  const injuries = player.injuries ?? [];
  const frame = computeBodyFrame(body);
  const strength = computeStrength(body, injuries);
  const pen = getInjuryPenalties(injuries);

  let intimidateBonus = Math.round((strength - 20) * 0.35);
  if (frame === 'unit') intimidateBonus += 8;
  if (frame === 'hulking') intimidateBonus += 15;
  if (player.scars >= 2) intimidateBonus += 6;
  if (pen.limp) intimidateBonus -= 6;

  let reactionHint: string | null = null;
  if (frame === 'hulking' || frame === 'unit') {
    reactionHint = pen.limp
      ? 'People clock your massive frame first—then notice the limp.'
      : 'Strangers give you extra shoulder room on the sidewalk.';
  } else if (pen.limp) {
    reactionHint = 'Folks notice the limp immediately—makes you look vulnerable.';
  } else if (player.scars >= 2) {
    reactionHint = 'Visible facial scars make corner regulars lower their voice.';
  } else if (player.karma >= 45) {
    reactionHint = 'Word around the avenue says you look out for regular folks.';
  } else if (player.karma <= -40) {
    reactionHint = 'People pull their kids closer when they recognize your face.';
  }

  return {
    intimidateBonus,
    fightBonus: (strength - 22) * 0.0035,
    fleePenalty: pen.fleePenalty,
    frame,
    limp: pen.limp,
    reactionHint,
  };
}

const INJURY_LABELS: Record<InjuryLocation, Record<InjurySeverity, string>> = {
  shoulder: { mild: 'Strained Shoulder', moderate: 'Torn Rotator Cuff', severe: 'Dislocated Shoulder' },
  knee: { mild: 'Tweaked Knee', moderate: 'Meniscus Tear', severe: 'Blown Knee Ligament' },
  ribs: { mild: 'Bruised Ribs', moderate: 'Cracked Rib', severe: 'Multiple Fractured Ribs' },
  wrist: { mild: 'Sprained Wrist', moderate: 'Hairline Wrist Fracture', severe: 'Snapped Wrist' },
  back: { mild: 'Lower Back Spasm', moderate: 'Bulging Disc', severe: 'Blown Lower Back' },
  ankle: { mild: 'Rolled Ankle', moderate: 'High Ankle Sprain', severe: 'Torn Ankle Tendon' },
  jaw: { mild: 'Sore Jaw', moderate: 'Cracked Cheekbone', severe: 'Wired Jaw' },
};

export function createInjury(
  source: InjuryRecord['source'],
  rng: () => number,
  forcedLocation?: InjuryLocation,
  forcedSeverity?: InjurySeverity
): InjuryRecord {
  const pool: InjuryLocation[] =
    source === 'gym'
      ? ['shoulder', 'back', 'knee', 'wrist', 'ribs']
      : source === 'fight' || source === 'ambush'
        ? ['ribs', 'jaw', 'shoulder', 'wrist', 'knee', 'ankle']
        : ['ankle', 'wrist', 'ribs', 'knee'];
  const location = forcedLocation ?? pick(pool, rng);
  const sevRoll = rng();
  const severity: InjurySeverity =
    forcedSeverity ?? (sevRoll < 0.56 ? 'mild' : sevRoll < 0.87 ? 'moderate' : 'severe');
  const monthsLeft = severity === 'mild' ? 2 : severity === 'moderate' ? 4 : 6;
  return {
    id: uid('inj'),
    location,
    severity,
    label: INJURY_LABELS[location][severity],
    monthsLeft,
    rehabbed: false,
    permanent: false,
    source,
  };
}

export const MAX_GYM_SETS_PER_TURN = 5;

export function trainMuscleState(
  prev: GameState,
  muscle: MuscleGroup,
  intensity: 'cali' | 'form' | 'heavy' | 'ego'
): { state: GameState; msg: string } {
  const isCali = intensity === 'cali';
  if (!isCali && prev.prison && prev.prison.solitaryMonths > 0) {
    return { state: prev, msg: 'Solitary lock-down — no Yard Iron access (use Cali on the cell floor).' };
  }
  if ((prev.player.body?.fatigue ?? 0) >= 95) {
    return { state: prev, msg: 'Exhausted (95%+ fatigue) — take a Rest Day or advance month.' };
  }
  if (!canUseTurnAction(prev, 'body:train', MAX_GYM_SETS_PER_TURN)) {
    return { state: prev, msg: `Hit your ${MAX_GYM_SETS_PER_TURN}-workout limit for this month. Rest or advance turn.` };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, 'body:train');
  const p = next.player;
  if (!p.body) p.body = defaultBodyState();
  if (!p.injuries) p.injuries = [];

  const meta = MUSCLE_META.find((m) => m.id === muscle)!;
  const moveName = isCali ? meta.caliExercise : meta.exercise;
  const rng = () => Math.random();
  const cost = next.prison || isCali ? 0 : intensity === 'form' ? 10 : 15;
  if (!next.prison && cost > 0 && p.cash < cost) {
    return { state: prev, msg: `Need $${cost} gym day pass (or run free Cali).` };
  }
  if (!next.prison && cost > 0) p.cash -= cost;

  const foodCost = isCali ? 4 : intensity === 'form' ? 6 : intensity === 'heavy' ? 10 : 14;
  const gearOn = (p.body.gearTurns ?? 0) > 0;
  const rawFatigueGain = isCali ? 7 : intensity === 'form' ? 12 : intensity === 'heavy' ? 22 : 34;
  const fatigueGain = gearOn ? Math.max(4, Math.round(rawFatigueGain * 0.65)) : rawFatigueGain;
  const lowTank = p.food < 35;
  const depleted = p.food < 20;

  let stim = isCali ? 1.9 : intensity === 'form' ? 2.6 : intensity === 'heavy' ? 4.4 : 6.8;
  if (p.body.proteinBoost > 0) stim *= 1.35;
  if (p.body.creatineTurns > 0) stim *= 1.25;
  if (gearOn) stim *= 1.65;
  if (p.body.fatigue >= 65) stim *= 0.65;

  const activeInjSameArea = p.injuries.some(
    (inj) =>
      (inj.monthsLeft > 0 || inj.permanent) &&
      ((muscle === 'chest' && (inj.location === 'shoulder' || inj.location === 'ribs')) ||
        (muscle === 'lats' && (inj.location === 'back' || inj.location === 'shoulder')) ||
        (muscle === 'arms' && (inj.location === 'wrist' || inj.location === 'shoulder')) ||
        (muscle === 'legs' && (inj.location === 'knee' || inj.location === 'ankle')) ||
        (muscle === 'core' && (inj.location === 'back' || inj.location === 'ribs')))
  );

  // Calisthenics carries minimal injury risk & lighter penalty when nursing an injury
  let injChance = isCali ? 0.01 : intensity === 'form' ? 0.03 : intensity === 'heavy' ? 0.14 : 0.34;
  if (lowTank) injChance += isCali ? 0.04 : 0.12;
  if (p.body.fatigue >= 60) injChance += isCali ? 0.06 : 0.18;
  if (activeInjSameArea) injChance += isCali ? 0.08 : 0.24;

  p.food = clamp(p.food - foodCost, 0, 100);
  p.body.fatigue = clamp(p.body.fatigue + fatigueGain, 0, 100);
  p.body.lastTrainedTurn = next.turn;
  p.stress = clamp(p.stress - (isCali ? 10 : 8), 0, 100);

  let bodyText = '';
  const deltas: FeedEntry['deltas'] = [];

  if (depleted) {
    bodyText = `Hit ${moveName} on an empty tank (Food ${Math.round(p.food)}). Zero hypertrophy stimulus—eat before training.`;
    deltas.push({ label: 'empty tank', tone: 'neg' }, { label: `+${fatigueGain} fatigue`, tone: 'neutral' });
  } else {
    const gatedStim = lowTank ? stim * 0.4 : stim;
    p.body.pending[muscle] = clamp((p.body.pending[muscle] ?? 0) + Number(gatedStim.toFixed(1)), 0, 18);
    p.body[muscle] = clamp(Number((p.body[muscle] + gatedStim * 0.25).toFixed(1)), 0, 100);
    bodyText = lowTank
      ? `Knocked out ${moveName} (${isCali ? 'bodyweight' : intensity}) low on food. Partial stimulus queued until you eat.`
      : isCali
        ? `Ran clean ${moveName} sets for free. +${gatedStim.toFixed(1)} lean stimulus queued, low joint wear.`
        : `Crushed ${moveName} (${intensity}). +${gatedStim.toFixed(1)} hypertrophy stimulus queued for next turn recovery.`;
    deltas.push(
      { label: `${meta.label} +${gatedStim.toFixed(1)} queued`, tone: 'pos' },
      { label: `+${fatigueGain} fatigue`, tone: 'neutral' }
    );
    // Bodyweight agile durability perk on legs / core when fueled
    if (isCali && !lowTank && (muscle === 'legs' || muscle === 'core') && p.maxHp < 130 && rng() < 0.4) {
      p.maxHp = Math.min(130, p.maxHp + 1);
      bodyText += ' Endurance kicked up (+1 max HP).';
      deltas.push({ label: '+1 maxHP', tone: 'blue' });
    }
  }

  let gotHurt: InjuryRecord | null = null;
  if (rng() < injChance) {
    const areaMap: Record<MuscleGroup, InjuryLocation[]> = {
      chest: ['shoulder', 'ribs'],
      lats: ['back', 'shoulder'],
      arms: ['wrist', 'shoulder'],
      legs: ['knee', 'ankle'],
      core: ['back', 'ribs'],
    };
    const loc = pick(areaMap[muscle], rng);
    const sev: InjurySeverity = isCali ? 'mild' : intensity === 'ego' && rng() < 0.45 ? 'severe' : rng() < 0.5 ? 'mild' : 'moderate';
    gotHurt = createInjury('gym', rng, loc, sev);
    p.injuries.unshift(gotHurt);
    p.hp = clamp(p.hp - (sev === 'severe' ? 18 : sev === 'moderate' ? 11 : 6), 1, p.maxHp);
    bodyText += ` SNAP! Suffered ${gotHurt.label} (${gotHurt.severity}).`;
    deltas.push({ label: gotHurt.label, tone: 'neg' });
    next.banners.unshift({ id: uid('bn'), title: isCali ? 'Training Strain' : 'Gym Injury!', detail: `${gotHurt.label} (${gotHurt.monthsLeft}m)`, tone: 'brick' });
  }

  if (!isCali) {
    p.clout += intensity === 'ego' && !gotHurt ? 3 : 1;
  }
  const locLabel = isCali
    ? next.prison
      ? next.prison.solitaryMonths > 0
        ? 'Solitary Cell Floor'
        : 'County Yard Bars'
      : 'Block Park Bars / Home Floor'
    : next.prison
      ? 'County Yard Iron'
      : 'Ironhouse Boxing Gym';

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: locLabel,
    title: `${moveName} (${isCali ? 'FREE' : intensity.toUpperCase()})`,
    body: bodyText,
    deltas,
  });

  const msg = gotHurt
    ? `Injured: ${gotHurt.label}!`
    : depleted
      ? 'Empty tank — eat first for gains!'
      : `${meta.label} stimulus queued (+${p.body.pending[muscle].toFixed(1)}). Advance turn to recover.`;

  return { state: next, msg };
}

export function bodyActionState(
  prev: GameState,
  action: 'protein' | 'creatine' | 'meal_prep' | 'rest' | 'rehab_clinic' | 'rehab_pt' | 'cardio_bag' | 'quick_meal'
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison && action !== 'rest' && action !== 'cardio_bag') {
    return { state: prev, ok: false, msg: 'Use County Infirmary / Commissary while locked up.' };
  }
  if (prev.prison && prev.prison.solitaryMonths > 0 && action === 'cardio_bag') {
    return { state: prev, ok: false, msg: 'Locked in Solitary — cannot hit the Yard.' };
  }
  const next = cloneGameState(prev);
  const p = next.player;
  if (!p.body) p.body = defaultBodyState();
  if (!p.injuries) p.injuries = [];

  if (action === 'cardio_bag') {
    if (!canUseTurnAction(prev, 'body:cardio_bag', 1)) {
      return { state: prev, ok: false, msg: 'Already ran bag/conditioning this month.' };
    }
    const cost = next.prison ? 0 : 18;
    if (p.cash < cost) return { state: prev, ok: false, msg: `Need $${cost} cash for heavy bag session.` };
    recordTurnAction(next, 'body:cardio_bag');
    p.cash -= cost;
    const maxGain = next.prison ? 1 : 2;
    p.maxHp = Math.min(140, p.maxHp + maxGain);
    p.hp = clamp(p.hp + 6, 0, p.maxHp);
    p.food = clamp(p.food - 6, 0, 100);
    p.stress = clamp(p.stress - 14, 0, 100);
    p.body.fatigue = clamp(p.body.fatigue + 9, 0, 100);
    p.clout += 1;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: next.prison ? 'County Yard Track' : 'Ironhouse Boxing Gym',
      title: next.prison ? 'Yard Conditioning & Shadowbox' : 'Heavy Bag & Conditioning',
      body: 'Worked footwork, six three-minute rounds, and core conditioning.',
      deltas: [
        ...(cost > 0 ? [{ label: `-$${cost}`, tone: 'neg' as const }] : []),
        { label: `+${maxGain} maxHP`, tone: 'pos' },
        { label: '-14 stress', tone: 'pos' },
      ],
    });
    return { state: next, ok: true, msg: `+${maxGain} maxHP, -14 stress!` };
  }
  if (action === 'quick_meal') {
    if (!canUseTurnAction(prev, 'body:quick_meal', 2)) {
      return { state: prev, ok: false, msg: 'Already grabbed two hot plates this month.' };
    }
    if (p.food >= 100 && p.hp >= p.maxHp) {
      return { state: prev, ok: false, msg: 'Already full and topped off on HP.' };
    }
    const mealCost = getMealActionCost(15);
    if (p.cash < mealCost) return { state: prev, ok: false, msg: `Need $${mealCost} cash.` };
    recordTurnAction(next, 'body:quick_meal');
    p.cash -= mealCost;
    p.food = clamp(p.food + 35, 0, 100);
    p.hp = clamp(p.hp + 6, 0, p.maxHp);
    return { state: next, ok: true, msg: 'Hot plate cleared (+35 food, +6 HP).' };
  }
  if (action === 'protein') {
    if (!canUseTurnAction(prev, 'body:protein', 1)) {
      return { state: prev, ok: false, msg: 'Already downed a protein shake this month.' };
    }
    const shakeCost = getMealActionCost(18);
    if (p.cash < shakeCost) return { state: prev, ok: false, msg: `Need $${shakeCost} cash.` };
    recordTurnAction(next, 'body:protein');
    p.cash -= shakeCost;
    p.food = clamp(p.food + 16, 0, 100);
    p.body.proteinBoost = Math.max(p.body.proteinBoost, 2);
    return { state: next, ok: true, msg: 'Protein shake down (+35% hypertrophy for 2 turns).' };
  }
  if (action === 'creatine') {
    if (!canUseTurnAction(prev, 'body:creatine', 1)) {
      return { state: prev, ok: false, msg: 'Already stocked creatine this month.' };
    }
    const creatineCost = getMealActionCost(35);
    if (Math.max(0, p.cash) + Math.max(0, p.bank) < creatineCost) return { state: prev, ok: false, msg: `Need $${creatineCost}.` };
    recordTurnAction(next, 'body:creatine');
    const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), creatineCost));
    p.cash -= fromCash;
    p.bank -= creatineCost - fromCash;
    p.body.creatineTurns = 4;
    return { state: next, ok: true, msg: 'Creatine cycle active (+25% gains for 4 turns).' };
  }
  if (action === 'meal_prep') {
    if (!canUseTurnAction(prev, 'body:meal_prep', 1)) {
      return { state: prev, ok: false, msg: 'Already cooked meal prep this month.' };
    }
    const prepCost = getMealActionCost(45);
    if (p.cash < prepCost) return { state: prev, ok: false, msg: `Need $${prepCost} cash.` };
    recordTurnAction(next, 'body:meal_prep');
    p.cash -= prepCost;
    p.food = 100;
    p.body.proteinBoost = Math.max(p.body.proteinBoost, 3);
    p.stress = clamp(p.stress - 6, 0, 100);
    return { state: next, ok: true, msg: 'Full meal prep locked in (Food 100 + protein boost 3m).' };
  }
  if (action === 'rest') {
    if (!canUseTurnAction(prev, 'body:rest', 1)) {
      return { state: prev, ok: false, msg: 'Already took a Rest Day this month.' };
    }
    recordTurnAction(next, 'body:rest');
    p.body.fatigue = clamp(p.body.fatigue - 38, 0, 100);
    p.stress = clamp(p.stress - 14, 0, 100);
    p.hp = clamp(p.hp + 10, 0, p.maxHp);
    return { state: next, ok: true, msg: 'Deep rest day (-38 fatigue, +10 HP).' };
  }
  if (action === 'rehab_clinic') {
    if (!canUseTurnAction(prev, 'body:rehab', 1)) {
      return { state: prev, ok: false, msg: 'Already did injury rehab this month.' };
    }
    const active = p.injuries.filter((i) => i.monthsLeft > 0);
    if (active.length === 0) return { state: prev, ok: false, msg: 'No active injuries.' };
    if (Math.max(0, p.cash) + Math.max(0, p.bank) < 85) return { state: prev, ok: false, msg: 'Need $85 for Mercy Clinic rehab.' };
    recordTurnAction(next, 'body:rehab');
    const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), 85));
    p.cash -= fromCash;
    p.bank -= 85 - fromCash;
    for (const inj of active) {
      inj.rehabbed = true;
      inj.monthsLeft = Math.max(0, inj.monthsLeft - 2);
    }
    p.injuries = p.injuries.filter((i) => i.monthsLeft > 0 || i.permanent);
    return { state: next, ok: true, msg: 'Clinic braced & rehabbed injuries (-2m recovery, prevents permanent wear).' };
  }
  // rehab_pt
  if (!canUseTurnAction(prev, 'body:rehab', 1)) {
    return { state: prev, ok: false, msg: 'Already did injury rehab this month.' };
  }
  const worst = p.injuries.find((i) => i.monthsLeft > 0);
  if (!worst) return { state: prev, ok: false, msg: 'No active injuries.' };
  if (Math.max(0, p.cash) + Math.max(0, p.bank) < 140) return { state: prev, ok: false, msg: 'Need $140 for Physical Therapy.' };
  recordTurnAction(next, 'body:rehab');
  const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), 140));
  p.cash -= fromCash;
  p.bank -= 140 - fromCash;
  worst.rehabbed = true;
  worst.monthsLeft = 0;
  worst.permanent = false;
  p.injuries = p.injuries.filter((i) => i.monthsLeft > 0 || i.permanent);
  return { state: next, ok: true, msg: `Full PT cleared your ${worst.label}.` };
}

export const STEROID_SOURCE_SPEC: Record<
  'locker' | 'plug',
  {
    label: string;
    cost: number;
    durationMonths: number;
    hpCost: number;
    stressGain: number;
    heatGain: number;
    dirtyVialChance: number;
    baseOdChance: number;
    stackOdStep: number;
  }
> = {
  locker: {
    label: 'Locker Deal Vial',
    cost: 65,
    durationMonths: 3,
    hpCost: 8,
    stressGain: 10,
    heatGain: 0,
    dirtyVialChance: 0.22,
    baseOdChance: 0.08,
    stackOdStep: 0.16,
  },
  plug: {
    label: 'Plug Grade Gear',
    cost: 120,
    durationMonths: 5,
    hpCost: 4,
    stressGain: 6,
    heatGain: 5,
    dirtyVialChance: 0.07,
    baseOdChance: 0.03,
    stackOdStep: 0.11,
  },
};

export function buyAndTakeSteroids(
  prev: GameState,
  source: 'locker' | 'plug',
  rng: () => number = Math.random
): { state: GameState; ok: boolean; msg: string; outcome?: 'boost' | 'dirty' | 'er' | 'fatal' } {
  if (prev.prison) {
    return { state: prev, ok: false, msg: 'No vials available inside County lockdown.' };
  }
  const spec = STEROID_SOURCE_SPEC[source];
  const funds = source === 'locker' ? prev.player.cash : Math.max(0, prev.player.cash) + Math.max(0, prev.player.bank);
  if (funds < spec.cost) {
    return {
      state: prev,
      ok: false,
      msg: source === 'locker' ? `Need $${spec.cost} cash for the locker deal.` : `Need $${spec.cost} for plug gear.`,
    };
  }
  if (!canUseTurnAction(prev, 'body:gear', 2)) {
    return { state: prev, ok: false, msg: 'Already pinned twice this month — heart is racing.' };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'body:gear');
  const p = next.player;
  if (!p.body) p.body = defaultBodyState();
  const b = p.body;

  if (source === 'locker') {
    p.cash -= spec.cost;
  } else {
    const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), spec.cost));
    p.cash -= fromCash;
    p.bank -= spec.cost - fromCash;
  }

  const prevStack = b.gearStack ?? 0;
  const newStack = Math.min(5, prevStack + 1);
  b.gearStack = newStack;
  b.gearSource = source;
  b.gearTurns = Math.max(b.gearTurns ?? 0, spec.durationMonths) + (prevStack > 0 ? 1 : 0);

  p.hp = clamp(p.hp - spec.hpCost, 1, p.maxHp);
  p.stress = clamp(p.stress + spec.stressGain, 0, 100);
  if (spec.heatGain > 0) p.heat = clamp(p.heat + spec.heatGain, 0, 100);

  const odChance = Math.min(0.85, spec.baseOdChance + Math.max(0, newStack - 1) * spec.stackOdStep);
  const rolledOd = rng() < odChance;

  if (rolledOd) {
    const fatalRisk = (newStack >= 3 && rng() < 0.36) || (p.hp <= 22 && rng() < 0.45);
    if (fatalRisk) {
      p.hp = 0;
      p.dead = true;
      p.causeOfDeath = `Fatal cardiac arrest after stacking ${spec.label.toLowerCase()} (stack ${newStack}).`;
      recordDeath(next);
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'conflict',
        location: source === 'locker' ? 'Ironhouse Locker Room' : 'Mercy Clinic ER',
        title: 'Fatal Cardiac Arrest (Gear Overdose)',
        body: `Your heart gave out after pushing stack ${newStack} on ${spec.label.toLowerCase()}.`,
        deltas: [{ label: 'FATAL OD', tone: 'heat' }],
      });
      return {
        state: next,
        ok: true,
        outcome: 'fatal',
        msg: 'Fatal cardiac arrest from steroid overdose.',
      };
    }

    // Emergency room scare: heavy bill + HP crash + resets boost
    const erBill = 220;
    const paid = Math.max(0, Math.min(Math.max(0, p.cash), erBill));
    p.cash -= paid;
    const rem = erBill - paid;
    if (rem > 0) {
      const availBank = Math.max(0, p.bank);
      if (availBank >= rem) {
        p.bank -= rem;
      } else {
        const left = rem - availBank;
        p.bank = Math.min(0, p.bank);
        p.loanDebt = (p.loanDebt ?? 0) + left;
      }
    }
    p.hp = clamp(Math.min(p.hp, 20), 10, p.maxHp);
    p.stress = clamp(p.stress + 18, 0, 100);
    b.gearTurns = 0;
    b.gearStack = Math.max(1, Math.floor(newStack / 2));
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: 'Mercy Clinic ER',
      title: 'Overdose Scare — Rushed to ER',
      body: `Bad spike after ${spec.label.toLowerCase()} (stack ${newStack}). Doctors stabilized your heart and flushed the cycle.`,
      deltas: [
        { label: `-$${erBill} ER`, tone: 'neg' },
        { label: `HP ${p.hp}`, tone: 'heat' },
        { label: 'boost cleared', tone: 'neg' },
      ],
    });
    return {
      state: next,
      ok: true,
      outcome: 'er',
      msg: `Overdose scare! ER bill $${erBill} — boost cleared, HP down to ${p.hp}.`,
    };
  }

  const dirtyHit = rng() < spec.dirtyVialChance;
  if (dirtyHit) {
    const extraHp = source === 'locker' ? 9 : 5;
    p.hp = clamp(p.hp - extraHp, 1, p.maxHp);
    p.stress = clamp(p.stress + 8, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: source === 'locker' ? 'Ironhouse Locker Room' : 'Back-Alley Pickup',
      title: `Sketchy Batch: ${spec.label}`,
      body: `The vial stung like battery acid — still boosted for ${b.gearTurns}m, but your chest is tight.`,
      deltas: [
        { label: `-$${spec.cost}`, tone: 'neg' },
        { label: `-${spec.hpCost + extraHp} HP`, tone: 'heat' },
        { label: `gear ${b.gearTurns}m`, tone: 'gold' },
      ],
    });
    return {
      state: next,
      ok: true,
      outcome: 'dirty',
      msg: `Dirty vial! Boosted ${b.gearTurns}m, but took -${spec.hpCost + extraHp} HP & +stress.`,
    };
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: source === 'locker' ? 'Ironhouse Locker Room' : 'Plug Meetup',
    title: `${spec.label} Active (${b.gearTurns}m)`,
    body: `Picked up shady gear (${source}). Strength, gym gains, and intimidation spiked — watch your stack (${newStack}) and heart.`,
    deltas: [
      { label: `-$${spec.cost}`, tone: 'neg' },
      { label: `-${spec.hpCost} HP`, tone: 'neg' },
      { label: `+gear ${b.gearTurns}m`, tone: 'gold' },
    ],
  });
  return {
    state: next,
    ok: true,
    outcome: 'boost',
    msg: `${spec.label} active (${b.gearTurns}m · stack ${newStack}). Strength & gains boosted!`,
  };
}

export function tickBodyRecovery(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  const p = state.player;
  if (!p.body) p.body = defaultBodyState();
  if (!p.injuries) p.injuries = [];

  const b = p.body;
  const wellFed = p.food >= 38;
  const starving = p.food < 22;

  let totalGained = 0;
  for (const m of ['chest', 'lats', 'arms', 'legs', 'core'] as MuscleGroup[]) {
    const queued = b.pending[m] ?? 0;
    if (queued > 0) {
      if (wellFed) {
        const bonus =
          (b.proteinBoost > 0 ? 1.2 : 1) *
          (b.creatineTurns > 0 ? 1.15 : 1) *
          ((b.gearTurns ?? 0) > 0 ? 1.25 : 1);
        const gain = Number(Math.min(queued, queued * 0.75 * bonus).toFixed(1));
        b[m] = clamp(Number((b[m] + gain).toFixed(1)), 0, 100);
        b.pending[m] = Math.max(0, Number((queued - gain).toFixed(1)));
        totalGained += gain;
      } else {
        // Lose queued gains when starving
        b.pending[m] = Math.max(0, Number((queued - 1.5).toFixed(1)));
      }
    } else if (starving) {
      b[m] = clamp(Number((b[m] - 0.8).toFixed(1)), 5, 100);
    }
  }

  if (totalGained >= 1.5) {
    addFeed({
      category: 'life',
      location: 'Mirror Check',
      title: 'Hypertrophy Recovery Paid Off',
      body: `Fed recovery locked in +${totalGained.toFixed(1)} muscle points across your frame. Strength is now ${computeStrength(b, p.injuries)}.`,
      deltas: [{ label: `+${totalGained.toFixed(1)} muscle`, tone: 'pos' }, { label: frameLabel(computeBodyFrame(b)), tone: 'gold' }],
    });
  }

  b.fatigue = clamp(b.fatigue - 24, 0, 100);
  if (b.proteinBoost > 0) b.proteinBoost -= 1;
  if (b.creatineTurns > 0) b.creatineTurns -= 1;

  // Steroid monthly strain, duration decay & irritability flavor
  if ((b.gearTurns ?? 0) > 0) {
    b.gearTurns = Math.max(0, (b.gearTurns ?? 0) - 1);
    const st = b.gearStack ?? 1;
    const hpDrain = st >= 2 ? 5 : 3;
    p.hp = clamp(p.hp - hpDrain, 1, p.maxHp);
    p.stress = clamp(p.stress + (st >= 2 ? 7 : 4), 0, 100);
    if (st >= 2 && rng() < 0.22) {
      addFeed({
        category: 'life',
        location: 'Body Check',
        title: 'Gear Side Effects',
        body: `Your temper stayed short and heart pounded late at night on stack ${st}.`,
        deltas: [
          { label: `-${hpDrain} HP`, tone: 'neg' },
          { label: 'short fuse', tone: 'gold' },
        ],
      });
    }
    if (b.gearTurns === 0) {
      addFeed({
        category: 'life',
        location: 'Body Check',
        title: 'Gear Boost Wore Off',
        body: 'The timed steroid boost ended. Your frame keeps the muscle you built, and your heart gets a breather.',
        deltas: [{ label: 'boost ended', tone: 'neutral' }],
      });
    }
  } else if ((b.gearStack ?? 0) > 0) {
    // Cool down stack safely once off-cycle
    b.gearStack = Math.max(0, (b.gearStack ?? 0) - 1);
    if (b.gearStack === 0) b.gearSource = null;
  }

  // Injury healing or permanent wear if ignored
  const kept: InjuryRecord[] = [];
  for (const inj of p.injuries) {
    if (inj.permanent) {
      kept.push(inj);
      continue;
    }
    const tick = inj.rehabbed ? 2 : 1;
    inj.monthsLeft = Math.max(0, inj.monthsLeft - tick);
    if (inj.monthsLeft <= 0) {
      if (!inj.rehabbed && inj.severity === 'severe' && rng() < 0.45) {
        inj.permanent = true;
        kept.push(inj);
        addFeed({
          category: 'life',
          location: 'Body Check',
          title: `Permanent Wear: ${inj.label}`,
          body: `Skipped rehab on a severe ${inj.location} injury. It healed crooked and leaves lasting stiffness.`,
          deltas: [{ label: 'permanent wear', tone: 'neg' }],
        });
      } else {
        addFeed({
          category: 'life',
          location: 'Body Check',
          title: `Healed: ${inj.label}`,
          body: `Your ${inj.location} finally feels solid again.`,
          deltas: [{ label: 'recovered', tone: 'pos' }],
        });
      }
    } else {
      kept.push(inj);
    }
  }
  p.injuries = kept;

  // Update dynamic HP ceiling slightly with muscle toughness minus active rib/jaw wear
  const pen = getInjuryPenalties(p.injuries);
  const strengthFloor = 100 + Math.floor((b.core + b.legs) / 14);
  p.maxHp = clamp(Math.max(p.maxHp, strengthFloor) - Math.min(20, pen.hpCapPenalty), 75, 145);
  p.hp = clamp(p.hp, 0, p.maxHp);
}

/* ============================================================================
   STRANGERS & STREET ENCOUNTERS ENGINE
   ============================================================================ */

type CreateNpcFn = (
  id: string,
  role: string,
  group: Npc['group'],
  gangId: GangId | null,
  tileId: string,
  age: number,
  bond: number,
  rng: () => number,
  overrides?: Partial<Npc>
) => Npc;

export function generateStreetEncounter(
  state: GameState,
  locationLabel: string,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  forcedKind?: StreetEncounter['kind']
): StreetEncounter {
  const perc = getPerceptionBonus(state.player);
  const kinds: StreetEncounter['kind'][] = [
    'fiend',
    'gang_check',
    'granny',
    'cat_rescue',
    'hustler',
    'lost_outsider',
    'busker',
    'stray_dog',
  ];
  const currentTile = state.tiles.find((t) => t.col === state.player.tileCol && t.row === state.player.tileRow);
  const isNight = state.city.timeOfDay === 'night';
  const isDuskOrNight = isNight || state.city.timeOfDay === 'dusk';
  const isParkOrGym =
    currentTile?.zone === 'park' ||
    currentTile?.poiType === 'park' ||
    currentTile?.poiType === 'gym' ||
    currentTile?.poiType === 'court';
  const isCornerStore = currentTile?.poiType === 'corner';

  const onRareCooldown = (k: StreetEncounter['kind'], gap = 10) => {
    const last = state.eventCooldowns?.[`enc:${k}`];
    return last !== undefined && state.turn - last < gap;
  };

  const rarePool: Array<{ kind: StreetEncounter['kind']; weight: number }> = [];
  const pushRare = (k: StreetEncounter['kind'], weight: number, gap = 10) => {
    if (!onRareCooldown(k, gap)) rarePool.push({ kind: k, weight });
  };
  pushRare('godman_freeman', 1.0);
  if (isNight) pushRare('late_night_ufo', 1.15);
  pushRare('bootleg_opus_plug', 1.0);
  if (isParkOrGym) pushRare('calisthenics_prophet', 1.4);
  if (isDuskOrNight) pushRare('calaveras_vampire', isNight ? 1.1 : 0.8);
  pushRare('corner_store_bigfoot', isCornerStore ? 1.6 : 0.85);
  pushRare('parked_car_philosophers', 1.0);
  pushRare('invisible_designer', 1.0);

  let kind: StreetEncounter['kind'];
  if (forcedKind) {
    kind = forcedKind;
  } else if (rarePool.length > 0 && rng() < 0.14) {
    const totalW = rarePool.reduce((sum, r) => sum + r.weight, 0);
    let r = rng() * totalW;
    kind = rarePool[0].kind;
    for (const item of rarePool) {
      r -= item.weight;
      if (r <= 0) {
        kind = item.kind;
        break;
      }
    }
  } else {
    kind = pick(kinds, rng);
  }

  const pickGender: Gender =
    kind === 'granny'
      ? 'woman'
      : kind === 'gang_check'
        ? rng() < 0.8
          ? 'man'
          : 'woman'
        : kind === 'godman_freeman' ||
            kind === 'bootleg_opus_plug' ||
            kind === 'calisthenics_prophet' ||
            kind === 'calaveras_vampire' ||
            kind === 'corner_store_bigfoot' ||
            kind === 'parked_car_philosophers' ||
            kind === 'invisible_designer'
          ? 'man'
          : rng() < 0.5
            ? 'man'
            : 'woman';
  const tempNpc = createNpcFn(
    'tmp_enc',
    kind,
    'homie',
    null,
    `${state.player.tileCol},${state.player.tileRow}`,
    kind === 'granny' || kind === 'godman_freeman' ? 72 : 24 + Math.floor(rng() * 18),
    10,
    rng,
    {
      gender: pickGender,
    }
  );

  const frameNote =
    perc.frame === 'hulking' || perc.frame === 'unit'
      ? `They take one look at your ${frameLabel(perc.frame)} frame and step back half a foot.`
      : perc.limp
        ? 'They clock your limp right away as you walk up.'
        : state.player.scars >= 2
          ? 'Their eyes flicker over your scars before speaking.'
          : undefined;

  if (kind === 'granny') {
    return {
      id: uid('enc'),
      kind,
      title: 'Elder Struggling With Grocery Bags',
      location: locationLabel,
      body: `An older neighbor dropped a torn paper bag near the curb outside ${locationLabel}. Oranges rolling slowly toward the drain.`,
      quote: 'Oh baby, my knees won’t let me catch all those before the light turns.',
      speakerName: tempNpc.name,
      speakerGender: 'woman',
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: '#8e9099',
      perceptionNote: state.player.karma >= 25 ? 'She recognizes you as somebody decent around here.' : frameNote,
      choices: [
        { id: 'help_carry', label: 'Carry Bags & Spot $15', preview: '+18 karma · +neighbor NPC · rumor+', risk: 'low' },
        { id: 'help_free', label: 'Help Pick Everything Up', preview: '+12 karma · +6 clout', risk: 'low' },
        { id: 'ignore', label: 'Walk Straight Past', preview: '-8 karma', risk: 'low' },
      ],
    };
  }

  if (kind === 'cat_rescue') {
    return {
      id: uid('enc'),
      kind,
      title: 'Stray Cat Stuck Under Fire Escape',
      location: locationLabel,
      body: `A wet tabby is howling loud on an iron grate while a small crowd watches with phones out outside ${locationLabel}.`,
      quote: 'Somebody tall grab him before he slips into traffic!',
      speakerName: tempNpc.name,
      speakerGender: tempNpc.gender,
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      perceptionNote: frameNote,
      choices: [
        { id: 'rescue', label: 'Climb & Rescue the Cat', preview: '+16 karma · +8 clout · recurring NPC', risk: 'med' },
        { id: 'call_help', label: 'Flag Animal Control', preview: '+4 karma · safe', risk: 'low' },
        { id: 'laugh', label: 'Keep Moving', preview: '-4 karma', risk: 'low' },
      ],
    };
  }

  if (kind === 'fiend') {
    return {
      id: uid('enc'),
      kind,
      title: 'Wired Regular Blocking the Sidewalk',
      location: locationLabel,
      body: `A twitchy street regular steps right across your path muttering about unmarked vans and asking for five bucks.`,
      quote: 'Yo yo—I just need a hot plate man, I seen who spun your block yesterday!',
      speakerName: tempNpc.name,
      speakerGender: tempNpc.gender,
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      perceptionNote: frameNote,
      choices: [
        { id: 'give_ten', label: 'Give $10 for Real Food', preview: '+10 karma · learn rumor', risk: 'low' },
        { id: 'shove', label: 'Muscle Past Hard', preview: '+clout · -10 karma · injury risk', risk: 'med' },
        { id: 'dodge', label: 'Cross the Street Clean', preview: 'Safe · zero heat', risk: 'low' },
      ],
    };
  }

  if (kind === 'gang_check') {
    const gang = pick(state.gangs, rng);
    return {
      id: uid('enc'),
      kind,
      title: `Corner Check — ${gang.tag} Lookouts`,
      location: locationLabel,
      body: `Two regulars wearing ${gang.name} accents slow down near the streetlight and look you head to toe.`,
      quote: 'Where you from around here? Never seen your face cutting through this lane.',
      speakerName: tempNpc.name,
      speakerGender: tempNpc.gender,
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      speakerBandana: gang.color,
      gangId: gang.id,
      perceptionNote:
        perc.frame === 'hulking' || perc.frame === 'unit'
          ? `Your ${frameLabel(perc.frame)} build clearly gave them pause.`
          : frameNote,
      choices: [
        { id: 'flex', label: 'Hold Ground / Flex Frame', preview: `Physique check (${perc.intimidateBonus >= 0 ? `+${perc.intimidateBonus}` : perc.intimidateBonus})`, risk: 'med' },
        { id: 'respect', label: 'Keep It Respectful', preview: 'Calm pass · minor link', risk: 'low' },
        { id: 'swing', label: 'Swing First', preview: '+clout · +heat · injury risk', risk: 'high' },
      ],
    };
  }

  if (kind === 'hustler') {
    return {
      id: uid('enc'),
      kind,
      title: 'Pop-Up Trunk Hustler',
      location: locationLabel,
      body: `A slick seller pops a hatchback open near ${locationLabel}: gold chains, sealed speakers, and fresh boxed sneakers.`,
      quote: 'Fell off the pallet twenty minutes ago. Sixty cash takes the box.',
      speakerName: tempNpc.name,
      speakerGender: tempNpc.gender,
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      perceptionNote: frameNote,
      choices: [
        { id: 'buy', label: 'Buy Mystery Box ($60)', preview: 'Flip for $110 / fake chain bust', risk: 'med' },
        { id: 'network', label: 'Trade Street Info', preview: '+recurring hustler NPC', risk: 'low' },
        { id: 'pass', label: 'Nah, I’m Straight', preview: 'No risk', risk: 'low' },
      ],
    };
  }

  if (kind === 'lost_outsider') {
    return {
      id: uid('enc'),
      kind,
      title: 'Lost Tourist Checking Phone Map',
      location: locationLabel,
      body: `An out-of-towner clutching a coffee cup and backpack wandered three blocks deep off the main avenue after dusk.`,
      quote: 'Excuse me—is this still close to the downtown hotel strip?',
      speakerName: tempNpc.name,
      speakerGender: tempNpc.gender,
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: '#b8944f',
      perceptionNote: frameNote,
      choices: [
        { id: 'escort', label: 'Point & Walk Them Out', preview: '+$25 tip · +12 karma · +NPC', risk: 'low' },
        { id: 'finesse', label: 'Charge $40 "Tour Guide"', preview: '+$40 · -12 karma · +4 heat', risk: 'med' },
        { id: 'warn', label: 'Tell Them Turn Back', preview: '+4 karma', risk: 'low' },
      ],
    };
  }

  if (kind === 'busker') {
    return {
      id: uid('enc'),
      kind,
      title: 'Late-Night Sidewalk Busker',
      location: locationLabel,
      body: `A young vocalist is singing into a battery amp beneath warm laundromat light. Guitar case mostly empty.`,
      quote: 'Appreciate anybody pausing for real music out here tonight.',
      speakerName: tempNpc.name,
      speakerGender: tempNpc.gender,
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      choices: [
        { id: 'tip', label: 'Drop $12 in Case', preview: '+10 karma · -10 stress · +NPC', risk: 'low' },
        { id: 'record', label: 'Hype & Share Clip', preview: '+6 clout · +4 karma', risk: 'low' },
        { id: 'walk', label: 'Keep Headphones On', preview: 'Zero change', risk: 'low' },
      ],
    };
  }

  if (kind === 'godman_freeman') {
    return {
      id: uid('enc'),
      kind,
      title: 'Godman Freeman',
      location: locationLabel,
      body: `A calm older man in an immaculate white suit is quietly sweeping the same four pebbles across the sidewalk outside ${locationLabel}.`,
      quote: 'Every block teaches the same lesson twice. Some folks just skip the homework.',
      speakerName: 'Godman Freeman',
      speakerGender: 'man',
      speakerSkin: '#5c3c28',
      speakerHair: 'buzz',
      speakerHairColor: '#e4e2da',
      choices: [
        { id: 'bless', label: 'Ask Him to Bless Your Next Move', preview: '+16 karma · -14 stress · 1m luck shield', risk: 'low' },
        { id: 'ask_money', label: 'Ask for Money', preview: '+$2 · +4 karma · dry lesson', risk: 'low' },
        { id: 'press_pockets', label: 'Try to Check His Pockets', preview: '-10 clout · -18 karma · bad omen', risk: 'high' },
      ],
    };
  }

  if (kind === 'late_night_ufo') {
    return {
      id: uid('enc'),
      kind,
      title: 'Late-Night UFO',
      location: `${locationLabel} Lot`,
      body: 'Every sound on the block drops to dead silence. A small silent disc hovers over the empty parking lot, lifting a shopping cart halfway up before gently setting it back down.',
      quote: 'No engine hum. Just two brake lights blinking in slow confusion.',
      speakerName: 'Silent Disc',
      speakerGender: 'non-binary',
      speakerSkin: '#9ea8b8',
      speakerHair: 'bald',
      speakerHairColor: '#cfd6e2',
      choices: [
        { id: 'step_in', label: 'Step Into the Beam', preview: '+22 hp · -35 fatigue · -20 stress', risk: 'low' },
        { id: 'record', label: 'Try to Record It', preview: '-6 clout · +4 stress · blurry clip', risk: 'low' },
      ],
    };
  }

  if (kind === 'bootleg_opus_plug') {
    return {
      id: uid('enc'),
      kind,
      title: 'Bootleg Opus Plug',
      location: locationLabel,
      body: 'A guy in an oversized trench coat eases out from the brick corner holding a scratched microSD wrapped in kitchen foil.',
      quote: 'Four thousand tracks. Compressed so hard it bends time. Listen in order.',
      speakerName: 'Coat Plug',
      speakerGender: 'man',
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      choices: [
        { id: 'buy_sd', label: 'Buy Foil microSD ($15)', preview: '-$15 · -18 stress · +6 music · +3 tech', risk: 'low' },
        { id: 'ask_flac', label: 'Ask for Lossless / FLAC', preview: '+4 clout · +2 tech · he panics', risk: 'low' },
      ],
    };
  }

  if (kind === 'calisthenics_prophet') {
    return {
      id: uid('enc'),
      kind,
      title: 'Alleyway Calisthenics Prophet',
      location: isParkOrGym ? locationLabel : 'Neighborhood Park',
      body: 'A shirtless guy hanging off a rusted burglar bar with a loaded backpack cranks slow bottom-half pushups without blinking.',
      quote: 'No lockout, all stretch. Gravity charges zero membership fee.',
      speakerName: 'Bar Prophet',
      speakerGender: 'man',
      speakerSkin: tempNpc.skinTone,
      speakerHair: 'buzz',
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      choices: [
        { id: 'match_reps', label: 'Match His Reps', preview: '+chest/arms stim · +8 fatigue · +8 clout', risk: 'med' },
        { id: 'ask_gym', label: 'Ask Where His Gym Membership Is', preview: '+18 food · -6 stress · rant', risk: 'low' },
      ],
    };
  }

  if (kind === 'calaveras_vampire') {
    return {
      id: uid('enc'),
      kind,
      title: 'Off-Duty Calaveras Vampire',
      location: locationLabel,
      body: 'A pale, overdressed stranger in an old leather duster stands under a flickering streetlight holding a warm carton of orange juice, staring at the asphalt like it betrayed him.',
      quote: 'These roads were dirt last time I missed the bus.',
      speakerName: 'Pale Stranger',
      speakerGender: 'man',
      speakerSkin: '#d8dce3',
      speakerHair: 'slick',
      speakerHairColor: '#1a1920',
      choices: [
        { id: 'ask_set', label: 'Ask What Set He Reps', preview: '+$45 coin · +6 clout', risk: 'low' },
        { id: 'offer_ride', label: 'Offer Him a Ride', preview: '-10 stress · +4 karma · weird exit', risk: 'low' },
        { id: 'phone_light', label: 'Flash Phone Light at Him', preview: '-4 clout · -2 karma', risk: 'low' },
      ],
    };
  }

  if (kind === 'corner_store_bigfoot') {
    return {
      id: uid('enc'),
      kind,
      title: 'Bigfoot at the Corner Store',
      location: isCornerStore ? locationLabel : 'Corner Store',
      body: 'An eight-foot-tall hairy cryptid calmly compares two bags of frozen peas in the freezer aisle. The cashier does not care and won’t even look up.',
      quote: '...crinkle... crinkle...',
      speakerName: 'Freezer Aisle Regular',
      speakerGender: 'man',
      speakerSkin: '#4f3a2a',
      speakerHair: 'afro',
      speakerHairColor: '#3a291e',
      choices: [
        { id: 'nod_mind', label: 'Nod & Mind Your Business', preview: '+14 food · -10 stress · +6 karma', risk: 'low' },
        { id: 'take_photo', label: 'Try to Take a Photo', preview: '-4 clout · +4 stress · blurry', risk: 'low' },
        { id: 'ask_cashier', label: 'Ask the Cashier About Him', preview: '-4 stress · honest reply', risk: 'low' },
      ],
    };
  }

  if (kind === 'parked_car_philosophers') {
    return {
      id: uid('enc'),
      kind,
      title: 'Parked Car Philosophers',
      location: locationLabel,
      body: 'Two guys sit inside a dead hatchback with no tires and both front doors swung wide, aggressively debating whether cereal counts as cold soup.',
      quote: 'Bro, broth is milk. Say it to my face.',
      speakerName: 'Doorless Debater',
      speakerGender: 'man',
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      choices: [
        { id: 'hot_take', label: 'Drop a Hot Take', preview: '+10 clout or get clowned (-6)', risk: 'med' },
        { id: 'sit_listen', label: 'Sit in the Back & Listen', preview: '-18 stress · -6 food · +3 fatigue', risk: 'low' },
      ],
    };
  }

  if (kind === 'invisible_designer') {
    return {
      id: uid('enc'),
      kind,
      title: 'Invisible Designer Seller',
      location: locationLabel,
      body: 'A guy leaning against a brick wall in plain shorts holds out two empty hands, insisting he’s got a one-of-one grail jacket only real taste can perceive.',
      quote: 'If you see air, that’s a personal taste issue.',
      speakerName: 'Avant-Garde Plug',
      speakerGender: 'man',
      speakerSkin: tempNpc.skinTone,
      speakerHair: tempNpc.hairStyle,
      speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
      choices: [
        { id: 'pretend_see', label: 'Pretend You See It', preview: '+6 clout · +4 fresh · nothing gained', risk: 'low' },
        { id: 'call_out', label: 'Call Him Out', preview: '+6 karma · -6 stress', risk: 'low' },
      ],
    };
  }

  // stray_dog
  return {
    id: uid('enc'),
    kind: 'stray_dog',
    title: 'Loose Pitbull Near Alley Gate',
    location: locationLabel,
    body: `A scarred brown dog trots out from beside a dumpster staring straight at your sneakers.`,
    quote: 'Watch out—he just tore past the gate!',
    speakerName: tempNpc.name,
    speakerGender: tempNpc.gender,
    speakerSkin: tempNpc.skinTone,
    speakerHair: tempNpc.hairStyle,
    speakerHairColor: tempNpc.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
    choices: [
      { id: 'calm', label: 'Share Food & Calm It', preview: '-8 food · +14 karma', risk: 'low' },
      { id: 'stand', label: 'Hold Still & Shout', preview: '50/50 bite injury risk', risk: 'high' },
      { id: 'back', label: 'Step Back Slowly', preview: 'Safe · -2 clout', risk: 'low' },
    ],
  };
}

export function resolveStreetEncounterState(
  prev: GameState,
  choiceId: string,
  createNpcFn: CreateNpcFn
): GameState {
  const enc = prev.pendingEncounter;
  if (!enc) return prev;
  const next = cloneGameState(prev);
  const p = next.player;
  if (!p.injuries) p.injuries = [];
  const rng = () => Math.random();
  const perc = getPerceptionBonus(p);
  let body = '';
  const deltas: FeedEntry['deltas'] = [];
  const tileId = `${p.tileCol},${p.tileRow}`;

  const spawnMinor = (role: string, group: Npc['group'], bond: number, gangId: GangId | null = null) => {
    const activeSec = getActiveSectorKey(next);
    const npc = createNpcFn(uid('encnpc'), role, group, gangId, tileId, enc.kind === 'granny' ? 72 : 24 + Math.floor(rng() * 14), bond, rng, {
      name: enc.speakerName,
      gender: enc.speakerGender,
      skinTone: enc.speakerSkin,
      hairStyle: enc.speakerHair,
      hairColor: enc.speakerHairColor,
      glasses: enc.kind === 'granny',
      sectorKey: activeSec,
      homeSectorKey: activeSec,
    });
    next.npcs.unshift(npc);
    return npc;
  };

  if (enc.kind === 'granny') {
    if (choiceId === 'help_carry') {
      const pay = Math.min(p.cash, 15);
      p.cash -= pay;
      p.karma = clamp((p.karma ?? 0) + 18, -100, 100);
      p.clout += 6;
      const g = spawnMinor('Neighborhood Granny', 'homie', 42);
      body = `Carried every bag up two flights and slipped ${g.name} $${pay}. She remembers your face—and the whole block heard.`;
      deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+18 karma', tone: 'pos' }, { label: `+${g.name}`, tone: 'blue' });
    } else if (choiceId === 'help_free') {
      p.karma = clamp((p.karma ?? 0) + 12, -100, 100);
      p.clout += 6;
      body = 'Scooped every orange cleanly into the spare tote. Warm smile before she headed inside.';
      deltas.push({ label: '+12 karma', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
    } else {
      p.karma = clamp((p.karma ?? 0) - 8, -100, 100);
      body = 'Stepped straight over the rolled cans and kept moving.';
      deltas.push({ label: '-8 karma', tone: 'neg' });
    }
  } else if (enc.kind === 'cat_rescue') {
    if (choiceId === 'rescue') {
      p.karma = clamp((p.karma ?? 0) + 16, -100, 100);
      p.clout += 8;
      if (rng() < 0.22) {
        const inj = createInjury('street', rng, 'ankle', 'mild');
        p.injuries.unshift(inj);
        deltas.push({ label: inj.label, tone: 'neg' });
      }
      const n = spawnMinor('Block Animal Lover', 'homie', 34);
      body = `Pulled the shivering cat off the grate cleanly. People clapped and ${n.name} grabbed your number.`;
      deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '+8 clout', tone: 'gold' });
    } else if (choiceId === 'call_help') {
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      body = 'Waited two minutes until a rescue van arrived.';
      deltas.push({ label: '+4 karma', tone: 'pos' });
    } else {
      p.karma = clamp((p.karma ?? 0) - 4, -100, 100);
      body = 'Ignored the crying and kept your pace.';
      deltas.push({ label: '-4 karma', tone: 'neutral' });
    }
  } else if (enc.kind === 'fiend') {
    if (choiceId === 'give_ten') {
      const pay = Math.min(p.cash, 10);
      p.cash -= pay;
      p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
      p.heat = clamp(p.heat - 6, 0, 100);
      body = `Bought a hot plate and coffee. In return they tipped you off about unmarked cruisers two streets east.`;
      deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+10 karma', tone: 'pos' }, { label: '-6 heat', tone: 'pos' });
    } else if (choiceId === 'shove') {
      p.karma = clamp((p.karma ?? 0) - 10, -100, 100);
      p.clout += 5;
      if (rng() < 0.28) {
        const inj = createInjury('street', rng, 'wrist', 'mild');
        p.injuries.unshift(inj);
        p.hp = clamp(p.hp - 8, 1, p.maxHp);
        deltas.push({ label: inj.label, tone: 'neg' });
      }
      body = 'Shoved past hard and sent cans clattering down the sidewalk.';
      deltas.push({ label: '+5 clout', tone: 'gold' }, { label: '-10 karma', tone: 'neg' });
    } else {
      body = 'Crossed cleanly to the opposite curb without breaking stride.';
      deltas.push({ label: 'safe pass', tone: 'neutral' });
    }
  } else if (enc.kind === 'gang_check') {
    if (choiceId === 'flex') {
      const pass = rng() < clamp(0.45 + perc.intimidateBonus * 0.02, 0.2, 0.88);
      if (pass) {
        p.clout += 14;
        body = `Held steady eyes until they stepped back muttering respect for your ${frameLabel(perc.frame)} frame.`;
        deltas.push({ label: '+14 clout', tone: 'gold' });
      } else {
        const inj = createInjury('fight', rng, 'ribs', 'mild');
        p.injuries.unshift(inj);
        p.hp = clamp(p.hp - 16, 1, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        body = `They didn’t buy the stare-down—caught a fast hook before breaking clear (${inj.label}).`;
        deltas.push({ label: '-16 hp', tone: 'neg' }, { label: inj.label, tone: 'neg' });
      }
    } else if (choiceId === 'respect') {
      const n = spawnMinor('Block Lookout', 'homie', 18, enc.gangId ?? null);
      body = `Nodded cool, kept hands out of pockets. ${n.name} let you walk through clean.`;
      deltas.push({ label: `+${n.name}`, tone: 'blue' });
    } else {
      p.clout += 18;
      p.heat = clamp(p.heat + 16, 0, 100);
      p.hp = clamp(p.hp - 14, 1, p.maxHp);
      p.bruises = Math.min(3, p.bruises + 1);
      body = 'Swung first under the buzz of the streetlamp and sent them scattering.';
      deltas.push({ label: '+18 clout', tone: 'gold' }, { label: '+16 heat', tone: 'heat' }, { label: '-14 hp', tone: 'neg' });
    }
  } else if (enc.kind === 'hustler') {
    if (choiceId === 'buy') {
      const pay = Math.min(p.cash, 60);
      p.cash -= pay;
      if (rng() < 0.56) {
        p.cash += 110;
        body = 'Legit sealed speakers inside—flipped them right outside the barbershop for $110.';
        deltas.push({ label: '+$50 net', tone: 'pos' });
      } else {
        body = 'Opened the box two blocks later: brick wrapped in bubble film. Classic.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' });
      }
    } else if (choiceId === 'network') {
      const n = spawnMinor('Sidewalk Hustler', 'homie', 26);
      body = `Swapped numbers with ${n.name} for future flips around Commercial.`;
      deltas.push({ label: `+${n.name}`, tone: 'blue' });
    } else {
      body = 'Passed on the trunk sales and stayed moving.';
      deltas.push({ label: 'passed', tone: 'neutral' });
    }
  } else if (enc.kind === 'lost_outsider') {
    if (choiceId === 'escort') {
      p.cash += 25;
      p.karma = clamp((p.karma ?? 0) + 12, -100, 100);
      const n = spawnMinor('Downtown Writer', 'homie', 30);
      body = `Walked them back under bright avenue signs. ${n.name} slipped you $25 for the help.`;
      deltas.push({ label: '+$25', tone: 'pos' }, { label: '+12 karma', tone: 'pos' }, { label: `+${n.name}`, tone: 'blue' });
    } else if (choiceId === 'finesse') {
      p.cash += 40;
      p.karma = clamp((p.karma ?? 0) - 12, -100, 100);
      p.heat = clamp(p.heat + 4, 0, 100);
      body = 'Charged $40 just to point three blocks straight east. Easy cash, cold karma.';
      deltas.push({ label: '+$40', tone: 'pos' }, { label: '-12 karma', tone: 'neg' });
    } else {
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      body = 'Pointed them straight back to the avenue before dusk got thicker.';
      deltas.push({ label: '+4 karma', tone: 'pos' });
    }
  } else if (enc.kind === 'busker') {
    if (choiceId === 'tip') {
      const pay = Math.min(p.cash, 12);
      p.cash -= pay;
      p.karma = clamp((p.karma ?? 0) + 10, -100, 100);
      p.stress = clamp(p.stress - 10, 0, 100);
      const n = spawnMinor('Street Musician', 'homie', 34);
      body = `Listened to two songs under neon rain. ${n.name} remembered your face right away.`;
      deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-10 stress', tone: 'pos' }, { label: `+${n.name}`, tone: 'blue' });
    } else if (choiceId === 'record') {
      p.clout += 6;
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      body = 'Posted a clean clip and gave the artist credit—block liked the energy.';
      deltas.push({ label: '+6 clout', tone: 'gold' }, { label: '+4 karma', tone: 'pos' });
    } else {
      body = 'Kept walking past the hum of the amp.';
      deltas.push({ label: 'moved on', tone: 'neutral' });
    }
  } else if (enc.kind === 'godman_freeman') {
    if (choiceId === 'bless') {
      p.karma = clamp((p.karma ?? 0) + 16, -100, 100);
      p.stress = clamp(p.stress - 14, 0, 100);
      p.scannerActiveTurn = next.turn;
      body = 'He rested one thumb on the broom handle and narrated your week like a documentary. Weirdly, the next turn feels lighter.';
      deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '-14 stress', tone: 'pos' }, { label: '1m luck shield', tone: 'gold' });
    } else if (choiceId === 'ask_money') {
      p.cash += 2;
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      body = 'He pressed two folded ones into your palm. “Wealth is just patience in a loud coat.” You still only have two dollars.';
      deltas.push({ label: '+$2', tone: 'pos' }, { label: '+4 karma', tone: 'neutral' });
    } else {
      p.clout = Math.max(0, p.clout - 10);
      p.karma = clamp((p.karma ?? 0) - 18, -100, 100);
      p.stress = clamp(p.stress + 14, 0, 100);
      p.hp = clamp(p.hp - 6, 1, p.maxHp);
      body = 'His pockets were completely empty. On the step back, you rolled your ankle on a single lone pebble while three birds laughed.';
      deltas.push({ label: '-10 clout', tone: 'neg' }, { label: '-18 karma', tone: 'neg' }, { label: '-6 hp', tone: 'neg' });
    }
  } else if (enc.kind === 'late_night_ufo') {
    if (choiceId === 'step_in') {
      if (!p.body) p.body = defaultBodyState();
      p.hp = clamp(p.hp + 22, 1, p.maxHp);
      p.body.fatigue = clamp(p.body.fatigue - 35, 0, 100);
      p.stress = clamp(p.stress - 20, 0, 100);
      p.food = clamp(p.food + 12, 0, 100);
      body = 'Forty seconds of lukewarm elevator music later, you woke up back on the curb feeling like you slept ten hours straight.';
      deltas.push({ label: '+22 hp', tone: 'pos' }, { label: '-35 fatigue', tone: 'pos' }, { label: '-20 stress', tone: 'pos' });
    } else {
      p.clout = Math.max(0, p.clout - 6);
      p.stress = clamp(p.stress + 4, 0, 100);
      body = 'Your phone recorded twelve seconds of glowing pixels and heavy breathing. Nobody on the group chat believes you.';
      deltas.push({ label: '-6 clout', tone: 'neg' }, { label: '+4 stress', tone: 'neutral' });
    }
  } else if (enc.kind === 'bootleg_opus_plug') {
    if (choiceId === 'buy_sd') {
      const pay = Math.min(p.cash, 15);
      p.cash -= pay;
      p.stress = clamp(p.stress - 18, 0, 100);
      if (!p.skills) p.skills = { tech: 8, business: 8, music: 8, law: 5, street: 12 };
      p.skills.music = clamp((p.skills.music ?? 8) + 6, 0, 100);
      p.skills.tech = clamp((p.skills.tech ?? 8) + 3, 0, 100);
      body = 'Audio sounds like it passed through two soup cans, yet somehow track #418 fixed your whole mood.';
      deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-18 stress', tone: 'pos' }, { label: '+6 music', tone: 'purple' }, { label: '+3 tech', tone: 'blue' });
    } else {
      p.clout += 4;
      if (!p.skills) p.skills = { tech: 8, business: 8, music: 8, law: 5, street: 12 };
      p.skills.tech = clamp((p.skills.tech ?? 8) + 2, 0, 100);
      body = 'He went dead pale muttering “you know how many gigabytes that is?” and sprinted straight into the dark alley.';
      deltas.push({ label: '+4 clout', tone: 'gold' }, { label: '+2 tech', tone: 'blue' });
    }
  } else if (enc.kind === 'calisthenics_prophet') {
    if (choiceId === 'match_reps') {
      if (!p.body) p.body = defaultBodyState();
      p.food = clamp(p.food - 5, 0, 100);
      p.body.fatigue = clamp(p.body.fatigue + 8, 0, 100);
      p.body.pending.chest = clamp((p.body.pending.chest ?? 0) + 2.2, 0, 18);
      p.body.pending.arms = clamp((p.body.pending.arms ?? 0) + 1.8, 0, 18);
      p.body.chest = clamp(Number((p.body.chest + 0.6).toFixed(1)), 0, 100);
      p.body.arms = clamp(Number((p.body.arms + 0.5).toFixed(1)), 0, 100);
      p.clout += 8;
      body = 'Matched him forty seconds in pure bottom-half misery. He gave you one solemn nod like you passed a rite of passage.';
      deltas.push({ label: '+chest/arms stim', tone: 'pos' }, { label: '+8 fatigue', tone: 'neutral' }, { label: '+8 clout', tone: 'gold' });
    } else {
      p.food = clamp(p.food + 18, 0, 100);
      p.stress = clamp(p.stress - 6, 0, 100);
      body = 'He delivered a four-minute sermon about iron being a subscription scam, then tossed you a warm boiled egg in a napkin.';
      deltas.push({ label: '+18 food', tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
    }
  } else if (enc.kind === 'calaveras_vampire') {
    if (choiceId === 'ask_set') {
      p.cash += 45;
      p.clout += 6;
      body = '“Before the interstate, before the bridge.” He dropped a heavy silver coin into your palm and vanished behind a dumpster.';
      deltas.push({ label: '+$45 coin', tone: 'gold' }, { label: '+6 clout', tone: 'gold' });
    } else if (choiceId === 'offer_ride') {
      p.stress = clamp(p.stress - 10, 0, 100);
      p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
      body = 'He folded into a remarkably clumsy bat, clipped the stop sign with a hollow clang, and wobbled off into the fog.';
      deltas.push({ label: '-10 stress', tone: 'pos' }, { label: '+4 karma', tone: 'pos' });
    } else {
      p.clout = Math.max(0, p.clout - 4);
      p.karma = clamp((p.karma ?? 0) - 2, -100, 100);
      body = 'He squinted hard, murmured “no manners this century,” and walked briskly off clutching his orange juice.';
      deltas.push({ label: '-4 clout', tone: 'neutral' }, { label: '-2 karma', tone: 'neutral' });
    }
  } else if (enc.kind === 'corner_store_bigfoot') {
    if (choiceId === 'nod_mind') {
      p.food = clamp(p.food + 14, 0, 100);
      p.stress = clamp(p.stress - 10, 0, 100);
      p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
      body = 'You gave the quiet upward chin nod. He silently set a cold fruit drink beside you and shuffled sideways out the glass door.';
      deltas.push({ label: '+14 food', tone: 'pos' }, { label: '-10 stress', tone: 'pos' }, { label: '+6 karma', tone: 'pos' });
    } else if (choiceId === 'take_photo') {
      p.clout = Math.max(0, p.clout - 4);
      p.stress = clamp(p.stress + 4, 0, 100);
      body = 'Auto-focus locked violently onto the linoleum tile. He exhaled slowly in disappointment and left with the crinkle-cut peas.';
      deltas.push({ label: '-4 clout', tone: 'neutral' }, { label: '+4 stress', tone: 'neutral' });
    } else {
      p.stress = clamp(p.stress - 4, 0, 100);
      body = 'The cashier didn’t even blink from the counter. “Pays exact change. Mind your business.”';
      deltas.push({ label: '-4 stress', tone: 'pos' });
    }
  } else if (enc.kind === 'parked_car_philosophers') {
    if (choiceId === 'hot_take') {
      if (rng() < 0.55) {
        p.clout += 10;
        p.stress = clamp(p.stress - 6, 0, 100);
        body = 'Dead silence inside the tire-less shell for three seconds. Then both men nodded hard. “That’s actually crazy.”';
        deltas.push({ label: '+10 clout', tone: 'gold' }, { label: '-6 stress', tone: 'pos' });
      } else {
        p.clout = Math.max(0, p.clout - 6);
        p.stress = clamp(p.stress + 4, 0, 100);
        body = 'They roasted your logic for ninety seconds straight and waved you off the curb without mercy.';
        deltas.push({ label: '-6 clout', tone: 'neg' }, { label: '+4 stress', tone: 'neutral' });
      }
    } else {
      if (!p.body) p.body = defaultBodyState();
      p.stress = clamp(p.stress - 18, 0, 100);
      p.food = clamp(p.food - 6, 0, 100);
      p.body.fatigue = clamp(p.body.fatigue + 3, 0, 100);
      body = 'Burned an hour in the backseat listening to fierce debates about escalator etiquette. Head feels strangely clear.';
      deltas.push({ label: '-18 stress', tone: 'pos' }, { label: '-6 food', tone: 'neutral' });
    }
  } else if (enc.kind === 'invisible_designer') {
    if (choiceId === 'pretend_see') {
      p.clout += 6;
      p.fresh = clamp(p.fresh + 4, 0, 100);
      body = '“Finally, somebody with real eyes.” He praised your vision loudly to an empty street. You leave holding literally nothing.';
      deltas.push({ label: '+6 clout', tone: 'gold' }, { label: '+4 fresh', tone: 'purple' });
    } else {
      p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
      p.stress = clamp(p.stress - 6, 0, 100);
      body = 'He immediately broke character, burst out laughing, said “fair enough,” and walked straight around the corner.';
      deltas.push({ label: '+6 karma', tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
    }
  } else {
    // stray_dog
    if (choiceId === 'calm') {
      p.food = clamp(p.food - 8, 0, 100);
      p.karma = clamp((p.karma ?? 0) + 14, -100, 100);
      body = 'Tossed a bite of sandwich low on concrete. Tail wagged once and it trotted back inside.';
      deltas.push({ label: '-8 food', tone: 'neutral' }, { label: '+14 karma', tone: 'pos' });
    } else if (choiceId === 'stand') {
      if (rng() < 0.5) {
        p.clout += 6;
        body = 'Held your ground loud enough it wheeled around and bolted.';
        deltas.push({ label: '+6 clout', tone: 'gold' });
      } else {
        const inj = createInjury('street', rng, 'ankle', 'moderate');
        p.injuries.unshift(inj);
        p.hp = clamp(p.hp - 18, 1, p.maxHp);
        body = `Dog lunged straight at your calf before an owner whistled it off (${inj.label}).`;
        deltas.push({ label: '-18 hp', tone: 'neg' }, { label: inj.label, tone: 'neg' });
      }
    } else {
      p.clout = Math.max(0, p.clout - 2);
      body = 'Backed off slow and let the gate swing shut.';
      deltas.push({ label: 'safe', tone: 'neutral' });
    }
  }

  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  if (!next.eventCooldowns) next.eventCooldowns = {};
  next.eventCooldowns[`enc:${enc.kind}`] = next.turn;
  next.pendingEncounter = null;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    location: enc.location,
    title: enc.title,
    body,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return next;
}

/* ============================================================================
   MEET NEW PEOPLE (AT PLACES, RANDOMLY, OR THROUGH CONNECTIONS)
   ============================================================================ */

export function triggerStreetEncounterState(
  prev: GameState,
  locationLabel: string,
  rng: () => number,
  createNpcFn: CreateNpcFn
): GameState {
  if (prev.prison || prev.pendingEncounter) return prev;
  if (!canUseTurnAction(prev, 'encounter:walk', 1)) return prev;
  const enc = generateStreetEncounter(prev, locationLabel, rng, createNpcFn);
  const next = cloneGameState(prev);
  next.pendingEncounter = enc;
  recordTurnAction(next, 'encounter:walk');
  return next;
}

export function meetPersonAtVenue(
  prev: GameState,
  tile: Tile | null,
  createNpcFn: CreateNpcFn
): { state: GameState; npc: Npc | null } {
  if (prev.prison) return { state: prev, npc: null };
  if (!canUseTurnAction(prev, 'tile:meet', 1)) return { state: prev, npc: null };
  const next = cloneGameState(prev);
  recordTurnAction(next, 'tile:meet');
  const rng = () => Math.random();
  const spot = tile?.label ?? 'East Elm Avenue';
  const tileId = tile?.id ?? `${next.player.tileCol},${next.player.tileRow}`;

  const roleMap: Record<string, { role: string; group: Npc['group'] }> = {
    gym: { role: 'Sparring Partner', group: 'homie' },
    barber: { role: 'Barbershop Regular', group: 'homie' },
    diner: { role: 'Diner Waitress / Regular', group: 'homie' },
    studio: { role: 'Independent Producer', group: 'coworker' },
    autoshop: { role: 'Auto Mechanic', group: 'coworker' },
    clinic: { role: 'Clinic Nurse', group: 'coworker' },
    park: { role: 'Willow Park Regular', group: 'homie' },
    court: { role: 'Blacktop Hooper', group: 'homie' },
    corner: { role: 'Corner Store Regular', group: 'homie' },
    pawn: { role: 'Pawn Broker Contact', group: 'coworker' },
    bank: { role: 'Bank Teller', group: 'coworker' },
    mansion: { role: 'Suburbs Neighbor', group: 'homie' },
    liquor: { role: 'Night Counter Regular', group: 'homie' },
    bar: { role: 'Midnight Bartender', group: 'homie' },
    strip_club: { role: 'Female Stripper', group: 'homie' },
    nightclub: { role: 'VIP Bottle Host', group: 'homie' },
    gas_station: { role: 'Night Attendant', group: 'coworker' },
    stash_house: { role: 'Back-Alley Plug', group: 'homie' },
    factory: { role: 'Plant Shift Foreman', group: 'coworker' },
    dock: { role: 'Harbor Dockhand', group: 'homie' },
    strip_mall: { role: 'Strip Mall Regular', group: 'homie' },
    transit_hub: { role: 'Station Commuter', group: 'homie' },
    rail_stop: { role: 'Rail Commuter', group: 'homie' },
  };
  let meta = tile?.landmark ? roleMap[tile.landmark] : undefined;
  if (!meta) {
    meta =
      tile?.zone === 'suburbs'
        ? { role: 'Suburbs Neighbor', group: 'homie' }
        : tile?.zone === 'downtown'
          ? { role: 'Downtown Professional', group: 'coworker' }
          : tile?.zone === 'industrial' || tile?.zone === 'waterfront'
            ? { role: 'Dock & Yard Worker', group: 'coworker' }
            : { role: 'Block Regular', group: 'homie' };
  }

  const isAdultVenue = tile?.landmark === 'strip_club' || tile?.landmark === 'nightclub' || tile?.poiType === 'strip_club' || tile?.poiType === 'nightclub';
  const g: Gender =
    tile?.landmark === 'strip_club'
      ? rng() < 0.62
        ? 'woman'
        : rng() < 0.94
          ? 'man'
          : 'non-binary'
      : meta.role.includes('Waitress')
        ? rng() < 0.85
          ? 'woman'
          : 'man'
        : rng() < 0.48
          ? 'man'
          : rng() < 0.96
            ? 'woman'
            : 'non-binary';
  const metAge = isAdultVenue
    ? 21 + Math.floor(rng() * 13)
    : rng() < 0.28
      ? 15 + Math.floor(rng() * 3)
      : 18 + Math.floor(rng() * 20);
  let displayRole = meta.role.includes('Waitress') && g === 'man' ? 'Diner Regular' : meta.role;
  if (tile?.landmark === 'strip_club') {
    displayRole =
      rng() < 0.22
        ? 'Club Bouncer'
        : g === 'man'
          ? 'Male Stripper'
          : g === 'woman'
            ? 'Female Stripper'
            : 'Exotic Entertainer';
  } else if (tile?.landmark === 'nightclub') {
    displayRole = rng() < 0.35 ? 'Club Bouncer' : rng() < 0.68 ? 'Nightclub Promoter' : 'VIP Bottle Host';
  }
  if (metAge < 18) {
    if (displayRole === 'Clinic Nurse') displayRole = 'Clinic Regular';
    else if (displayRole === 'Bank Teller') displayRole = 'Lobby Regular';
    else if (displayRole === 'Midnight Bartender') displayRole = 'Late-Night Regular';
    else if (displayRole === 'Plant Shift Foreman') displayRole = 'Yard Runner';
    else if (displayRole === 'Auto Mechanic') displayRole = 'Shop Helper';
  }
  const activeSec = getActiveSectorKey(next);
  const npc = createNpcFn(uid('met'), displayRole, meta.group, tile?.gangId ?? null, tileId, metAge, 20, rng, {
    gender: g,
    hairColor: pick(NATURAL_HAIR_COLORS, rng),
    sectorKey: activeSec,
    homeSectorKey: activeSec,
  });
  const perc = getPerceptionBonus(next.player);
  const introLine = perc.reactionHint ? `${npc.name} sized you up: "${perc.reactionHint}"` : `Struck up a real conversation outside ${spot}.`;

  next.npcs.unshift(npc);
  next.player.clout += 2;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    sectorKey: isRegionActive(next) ? activeSec : undefined,
    location: spot,
    title: `Met ${npc.name}`,
    body: `${introLine} (${npc.role}, age ${npc.age}).`,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas: [{ label: '+20 bond', tone: 'pos' }, { label: '+2 clout', tone: 'gold' }],
  });
  return { state: next, npc };
}

export function introduceThroughNpc(
  prev: GameState,
  sponsorId: string,
  createNpcFn: CreateNpcFn
): { state: GameState; ok: boolean; msg: string; npc?: Npc } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot link up through intros while locked up.' };
  if (!canUseTurnAction(prev, `npc:${sponsorId}:intro`, 1)) {
    return { state: prev, ok: false, msg: 'Already got an intro from them this month.' };
  }
  if (!canUseTurnAction(prev, 'npc:intro_total', 2)) {
    return { state: prev, ok: false, msg: 'Monthly intro limit reached (2/mo).' };
  }
  const sponsor = prev.npcs.find((n) => n.id === sponsorId);
  if (!sponsor || !sponsor.alive || sponsor.inPrison || sponsor.age < 15 || sponsor.bond < 20) {
    return { state: prev, ok: false, msg: 'Need +20 bond with an active contact (15+) for an intro.' };
  }
  const next = cloneGameState(prev);
  recordTurnAction(next, `npc:${sponsorId}:intro`);
  recordTurnAction(next, 'npc:intro_total');
  const rng = () => Math.random();
  const role =
    sponsor.group === 'crew'
      ? 'Crew Associate'
      : sponsor.group === 'family'
        ? 'Family Friend'
        : sponsor.group === 'coworker'
          ? 'Work Plug'
          : `${sponsor.name.split(' ')[0]}'s Homie`;
  const introAge = rng() < 0.28 ? 15 + Math.floor(rng() * 3) : 18 + Math.floor(rng() * 16);
  const npc = createNpcFn(
    uid('intro'),
    role,
    sponsor.group === 'crew' ? 'crew' : sponsor.group === 'coworker' ? 'coworker' : 'homie',
    sponsor.gangId,
    sponsor.tileId,
    introAge,
    24,
    rng,
    {
      hairColor: pick(NATURAL_HAIR_COLORS, rng),
      sectorKey: sponsor.sectorKey ?? 'C',
      homeSectorKey: sponsor.homeSectorKey ?? sponsor.sectorKey ?? 'C',
    }
  );
  // Subtle shared hair tint or vibe
  const validHairs = hairPoolForGender(npc.gender);
  if (!validHairs.includes(npc.hairStyle)) npc.hairStyle = pick(validHairs, rng);

  next.npcs.unshift(npc);
  next.player.clout += 3;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    sectorKey: sponsor.sectorKey,
    location: next.tiles.find((t) => t.id === sponsor.tileId)?.label ?? next.city.name,
    title: `${sponsor.name} Introduced ${npc.name}`,
    body: `Linked up through ${sponsor.name}'s circle. Started off on warm footing (+24 bond).`,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas: [{ label: '+24 bond', tone: 'pos' }, { label: '+3 clout', tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Met ${npc.name} through ${sponsor.name}!`, npc };
}
