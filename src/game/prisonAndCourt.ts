import {
  FACIAL_HAIRS,
  NATURAL_HAIR_COLORS,
  NPC_TRAITS,
  PRISON_GANGS,
  PRISON_JOBS,
  RUMOR_POOL,
  hairPoolForGender,
} from './data';
import { createInjury, getPerceptionBonus, trainMuscleState } from './bodyAndEncounters';
import { createWeaponInstance, getKarmaPrice } from './economy';
import { generateHeritage, nameFromHeritage } from './heritage';
import { recordDeath } from './legacy';
import { canUseTurnAction, clamp, cloneGameState, createRng, formatDate, pick, recordTurnAction, uid } from './utils';
import type {
  CrimeType,
  GameState,
  Gender,
  MuscleGroup,
  Npc,
  NpcTrait,
  PendingTrial,
  PlayerState,
  PrisonGangId,
  PrisonJobId,
  PrisonState,
  StatDelta,
  WeaponInstance,
} from './types';

export function recordPlayerCrime(p: PlayerState, crime: CrimeType, count = 1): void {
  if (!p.recentCrimes) p.recentCrimes = {};
  p.recentCrimes[crime] = (p.recentCrimes[crime] ?? 0) + count;
}

export function hasPrisonShank(p: PlayerState, pr?: PrisonState | null): boolean {
  return Boolean(pr?.hasShank || p.weapons.some((w) => w.defId === 'shank'));
}

export function stripPrisonShanks(p: PlayerState): void {
  const carryW = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
  if (carryW && carryW.defId === 'shank') {
    p.carryWeaponId = null;
  }
  p.weapons = p.weapons.filter((w) => w.defId !== 'shank');
}

export function syncPrisonState(state: GameState): void {
  const p = state.player;
  if (!state.prison) {
    p.prisonMonths = 0;
    return;
  }
  const pr = state.prison;
  pr.totalSentence = Math.max(pr.totalSentence, pr.monthsLeft);
  pr.hasShank = p.weapons.some((w) => w.defId === 'shank') || pr.hasShank;
  p.prisonMonths = pr.monthsLeft;
}

export function addPrisonTime(pr: PrisonState, p: PlayerState, extraMonths: number): void {
  if (extraMonths <= 0) return;
  pr.monthsLeft += extraMonths;
  pr.totalSentence = Math.max(pr.totalSentence, pr.monthsLeft - extraMonths) + extraMonths;
  p.prisonMonths = pr.monthsLeft;
}

export function buildTrialFromCrimes(
  state: GameState,
  rng: () => number,
  options: { idPrefix?: string; sting?: boolean; carryWep?: WeaponInstance } = {}
): Omit<PendingTrial, 'bailAmount'> & { bailAmount: number; seizedName?: string } {
  const p = state.player;
  const crimes = p.recentCrimes ?? {};
  const carryWep =
    options.carryWep ?? (p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined);

  let severity: PendingTrial['severity'] = 'felony';
  let baseMonths = 3 + Math.floor(rng() * 4);
  let charge = 'Street Disturbance & Warrants';
  let evidenceBonus = 0;

  const consume = (key: CrimeType): boolean => {
    const count = crimes[key] ?? 0;
    if (count <= 0) return false;
    crimes[key] = count - 1;
    if ((crimes[key] ?? 0) <= 0) delete crimes[key];
    p.recentCrimes = crimes;
    return true;
  };

  if (consume('murder')) {
    severity = 'violent';
    baseMonths = 9 + Math.floor(rng() * 7);
    charge = rng() < 0.5 ? 'First-Degree Homicide' : 'Felony Murder';
    evidenceBonus = 14;
  } else if (p.wantedFugitive) {
    severity = 'violent';
    baseMonths = 7 + Math.floor(rng() * 5);
    charge = 'Escape & Flight From County';
    evidenceBonus = 18;
  } else if (consume('robbery')) {
    severity = 'violent';
    baseMonths = 5 + Math.floor(rng() * 5);
    charge = carryWep ? 'Armed Robbery & Aggravated Hold-Up' : 'Strong-Arm Street Robbery';
    evidenceBonus = 12;
  } else if (consume('gta')) {
    severity = 'felony';
    baseMonths = 4 + Math.floor(rng() * 5);
    charge = 'Grand Theft Auto & Chop-Shop';
    evidenceBonus = 10;
  } else if (consume('drugs')) {
    severity = 'felony';
    baseMonths = 4 + Math.floor(rng() * 5);
    charge = p.gangId ? 'Narcotics Trafficking & Distribution' : 'Possession w/ Intent to Distribute';
    evidenceBonus = 10;
  } else if (carryWep && carryWep.illegal) {
    severity = 'weapons';
    baseMonths = 5 + Math.floor(rng() * 4);
    charge = `Unlawful Carry (${carryWep.name})`;
    evidenceBonus = 20;
  } else if (consume('burglary')) {
    severity = 'felony';
    baseMonths = 4 + Math.floor(rng() * 4);
    charge = 'Felony Burglary & Trespass';
    evidenceBonus = 10;
  } else if (consume('fraud')) {
    severity = 'felony';
    baseMonths = 3 + Math.floor(rng() * 4);
    charge = 'Access Device & Wire Fraud';
    evidenceBonus = 10;
  } else if (consume('assault')) {
    severity = 'violent';
    baseMonths = 4 + Math.floor(rng() * 4);
    charge = 'Aggravated Felony Assault';
    evidenceBonus = 8;
  } else if (consume('misdemeanor')) {
    severity = 'misdemeanor';
    baseMonths = 1 + Math.floor(rng() * 2);
    charge = pick(['Petty Larceny & Shoplifting', 'Misdemeanor Theft & Trespass', 'Disorderly Conduct & Petty Theft'], rng);
    evidenceBonus = 4;
  } else if (p.kills > 0 && rng() < 0.45) {
    severity = 'violent';
    baseMonths = 6 + Math.floor(rng() * 5);
    charge = 'Voluntary Manslaughter / Felony Assault';
    evidenceBonus = 12;
  } else if (p.heat < 78 && !options.sting && rng() < 0.45) {
    severity = 'misdemeanor';
    baseMonths = 1 + Math.floor(rng() * 2);
    charge = 'Misdemeanor Disturbance & Loitering';
  } else if (options.sting) {
    severity = 'felony';
    baseMonths = 4 + Math.floor(rng() * 4);
    charge = 'Conspiracy & Street Sting Warrant';
    evidenceBonus = 12;
  }

  let seizedName: string | undefined;
  if (carryWep && carryWep.illegal) {
    seizedName = carryWep.name;
    if (!charge.includes(carryWep.name)) {
      baseMonths += 2;
      evidenceBonus = Math.max(evidenceBonus, 18);
    }
    if (carryWep.hot) {
      baseMonths += 1;
      evidenceBonus += 16;
    }
    p.weapons = p.weapons.filter((w) => w.id !== carryWep.id);
    p.carryWeaponId = null;
  }

  const activeVeh = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) : undefined;
  if (activeVeh?.hot) {
    evidenceBonus += 12;
  }

  const karmaEvMod = (p.karma ?? 0) >= 30 ? -10 : (p.karma ?? 0) <= -30 ? 8 : 0;
  const bailAmount = Math.max(160, Math.round(baseMonths * 105 + p.heat * 2));
  const evidence = clamp(Math.round(34 + p.heat * 0.48 + evidenceBonus + (options.sting ? 10 : 0) + karmaEvMod), 20, 96);

  return {
    id: `${options.idPrefix ?? 'tr'}_${state.turn}`,
    charge,
    severity,
    evidence,
    bailAmount,
    baseMonths,
    weaponFoundName: seizedName,
    seizedName,
  };
}

export function spawnCellmateNpc(state: GameState, playerMonths: number, rng: () => number): Npc {
  const playerGender = state.player.gender;
  const cellmateGender: Gender = playerGender === 'woman' ? 'woman' : 'man';
  const heritage = generateHeritage(rng);
  const mateLook = nameFromHeritage(heritage, rng, cellmateGender);
  const validHairs = hairPoolForGender(cellmateGender);
  const hairStyle = pick(validHairs, rng);
  const hairColor = pick(NATURAL_HAIR_COLORS, rng);
  const facialHair = cellmateGender === 'man' && rng() < 0.4 ? pick(FACIAL_HAIRS, rng) : 'none';

  // ~60% chance of a short sentence so they can walk out before you and hang out outside
  const hasShortTerm = rng() < 0.6;
  const prisonMonths = hasShortTerm
    ? playerMonths <= 2
      ? 1
      : 1 + Math.floor(rng() * (playerMonths - 1))
    : Math.max(playerMonths, 2) + Math.floor(rng() * 4);

  const activeGangs = state.gangs.filter((g) => g.isActive);
  const gang = activeGangs.length > 0 && rng() < 0.35 ? pick(activeGangs, rng) : null;
  const walkableTiles = state.tiles.filter((t) => !t.isRoad && !t.isWater);
  const homeTile = walkableTiles.length > 0 ? pick(walkableTiles, rng).id : state.player.homeTileId;
  const t1 = pick(NPC_TRAITS, rng);
  const traits: NpcTrait[] = rng() < 0.45 ? [t1, pick(NPC_TRAITS.filter((t) => t !== t1), rng)] : [t1];

  const npc: Npc = {
    id: uid('mate'),
    name: mateLook.name,
    role: 'Cellmate',
    group: 'homie',
    gangId: gang?.id ?? null,
    crewRank: gang ? 1 + Math.floor(rng() * 2) : 0,
    skinTone: mateLook.skinTone,
    heritage,
    traits,
    scars: rng() < 0.35 ? 1 : 0,
    bruises: 0,
    bond: 22,
    romance: 0,
    engaged: false,
    grudge: 'none',
    grudgeScore: 0,
    alive: true,
    inPrison: true,
    prisonMonths,
    hp: 100,
    tileId: homeTile,
    rumor: pick(RUMOR_POOL, rng),
    age: 19 + Math.floor(rng() * 24),
    gender: cellmateGender,
    hairStyle,
    hairColor,
    facialHair,
    earrings: cellmateGender === 'woman' ? rng() < 0.65 : rng() < 0.2,
    goldChain: Boolean(gang && rng() < 0.3),
    shirtColor: '#c86a2b',
    glasses: rng() < 0.14,
    suit: false,
    history: [
      {
        turn: state.turn,
        date: formatDate(state.month, state.timeline_year),
        note: `Bunked together in County Pod B (${prisonMonths}m bid).`,
      },
    ],
    lastSeenTurn: state.turn,
    cutOff: false,
    isSecretBio: false,
    isChild: false,
  };

  state.npcs.push(npc);
  return npc;
}

export function getCellmateNpc(state: GameState): Npc | null {
  const pr = state.prison;
  if (!pr || !pr.cellmateNpcId) return null;
  return state.npcs.find((n) => n.id === pr.cellmateNpcId) ?? null;
}

export function attachCellmateToPrison(state: GameState, pr: PrisonState, rng: () => number): Npc {
  const mate = spawnCellmateNpc(state, pr.monthsLeft, rng);
  pr.cellmateNpcId = mate.id;
  pr.cellmateName = mate.name;
  pr.cellmateGender = mate.gender;
  pr.cellmateBond = mate.bond;
  pr.cellmateSkin = mate.skinTone;
  pr.cellmateHair = mate.hairStyle;
  pr.cellmateHairColor = mate.hairColor;
  return mate;
}

export function createPrisonState(months: number, rng: () => number, playerGender: Gender = 'man'): PrisonState {
  const cellmateGender: Gender = playerGender === 'woman' ? 'woman' : 'man';
  const h = generateHeritage(rng);
  const mate = nameFromHeritage(h, rng, cellmateGender);
  return {
    monthsLeft: Math.max(1, months),
    totalSentence: Math.max(1, months),
    goodBehavior: 50,
    gangId: 'none',
    jobId: 'none',
    solitaryMonths: 0,
    hasShank: false,
    cellmateName: mate.name,
    cellmateGender,
    cellmateBond: 22,
    cellmateSkin: mate.skinTone,
    cellmateHair: pick(hairPoolForGender(cellmateGender), rng),
    cellmateHairColor: pick(NATURAL_HAIR_COLORS, rng),
    appealUsed: false,
    commissaryBalance: 35,
  };
}

export function resolveCourtTrial(
  prev: GameState,
  choice: 'public_defender' | 'private_lawyer' | 'bail' | 'plead_guilty'
): GameState {
  const trial = prev.pendingTrial;
  if (!trial) return prev;
  const next = cloneGameState(prev);
  const p = next.player;
  const rng = createRng(next.city.seed + next.turn * 179);

  if (choice === 'bail') {
    if (p.cash + p.bank < trial.bailAmount) return prev;
    const fromBank = Math.min(p.bank, trial.bailAmount);
    p.bank -= fromBank;
    p.cash -= trial.bailAmount - fromBank;
    p.heat = clamp(p.heat - 18, 0, 100);
    next.pendingTrial = null;
    next.banners.unshift({ id: uid('bn'), title: 'Posted Bail', detail: 'Walked out pending review.', tone: 'emerald' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'County Courthouse',
      title: 'Posted Bond',
      body: `Paid $${trial.bailAmount} bail and stepped down the marble steps free.`,
      deltas: [{ label: `-$${trial.bailAmount}`, tone: 'neg' }, { label: '-18 heat', tone: 'pos' }],
    });
    return next;
  }

  let months = trial.baseMonths;
  let beatCase = false;
  let fee = 0;
  const lawSkillBonus = (p.skills?.law ?? 0) * 0.0045;
  const karmaLawMod = (p.karma ?? 0) >= 25 ? 0.08 : (p.karma ?? 0) <= -30 ? -0.06 : 0;
  const recordPenalty = Math.min(0.24, (p.criminalRecord?.length ?? 0) * 0.04);

  if (choice === 'private_lawyer') {
    fee = getKarmaPrice(260, p.karma ?? 0, 'clean');
    if (p.cash + p.bank >= fee) {
      const fromBank = Math.min(p.bank, fee);
      p.bank -= fromBank;
      p.cash -= fee - fromBank;
      beatCase = rng() < clamp(0.75 - trial.evidence * 0.005 + lawSkillBonus + karmaLawMod - recordPenalty, 0.2, 0.86);
      months = Math.max(1, Math.round(months * 0.5));
    }
  } else if (choice === 'public_defender') {
    beatCase = rng() < clamp(0.32 - trial.evidence * 0.003 + lawSkillBonus * 0.8 + karmaLawMod - recordPenalty * 0.5, 0.08, 0.45);
  } else {
    months = Math.max(1, Math.round(months * 0.7));
  }

  next.pendingTrial = null;
  if (beatCase) {
    p.heat = clamp(p.heat - 24, 0, 100);
    next.banners.unshift({ id: uid('bn'), title: 'Case Dismissed', detail: 'Beat the charge!', tone: 'emerald' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'Courtroom 4B',
      title: 'Case Dismissed',
      body: choice === 'private_lawyer' ? 'Defense tore holes in the affidavit and the judge struck it out.' : 'Key witness never showed up. Charges dropped.',
      deltas: [...(fee ? [{ label: `-$${fee}`, tone: 'neg' as const }] : []), { label: 'free', tone: 'pos' }],
    });
    return next;
  }

  // Convicted: stack on criminalRecord, confiscate illegal weapons at booking, and assign real cellmate NPC
  p.arrests += 1;
  p.prisonMonths = months;
  if (!Array.isArray(p.criminalRecord)) p.criminalRecord = [];
  p.criminalRecord.push(trial.charge);

  const illegalGear = p.weapons.filter((w) => w.illegal);
  if (illegalGear.length > 0) {
    p.weapons = p.weapons.filter((w) => !w.illegal);
    if (p.carryWeaponId && illegalGear.some((w) => w.id === p.carryWeaponId)) {
      p.carryWeaponId = null;
    }
  }

  const pr = createPrisonState(months, rng, p.gender);
  next.prison = pr;
  const mate = attachCellmateToPrison(next, pr, rng);

  next.banners.unshift({ id: uid('bn'), title: 'Sentenced', detail: `${months} months County Pod B`, tone: 'brick' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'Courtroom 4B',
    title: `Gavel Dropped — ${months} Months`,
    body: `Judge stamped ${months} months on ${trial.charge}. Orange jumpsuit issued downstairs—bunked with ${mate.name} (${mate.prisonMonths}m bid).${
      illegalGear.length > 0 ? ` Property officers seized ${illegalGear.map((w) => w.name).join(', ')} at intake.` : ''
    }`,
    speakerName: mate.name,
    speakerId: mate.id,
    deltas: [
      { label: `${months}m county`, tone: 'heat' },
      ...(fee ? [{ label: `-$${fee}`, tone: 'neg' as const }] : []),
      ...(illegalGear.length > 0 ? [{ label: `${illegalGear.length} contraband seized`, tone: 'neg' as const }] : []),
    ],
  });
  return next;
}

export type PrisonActionId =
  | 'yard_gym'
  | 'yard_chest'
  | 'yard_lats'
  | 'yard_arms'
  | 'yard_legs'
  | 'yard_core'
  | 'cali_chest'
  | 'cali_lats'
  | 'cali_arms'
  | 'cali_legs'
  | 'cali_core'
  | 'commissary_food'
  | 'commissary_fresh'
  | 'infirmary_visit'
  | 'infirmary_psych'
  | 'infirmary_rehab'
  | 'craft_shank'
  | 'cellmate_talk'
  | 'cellmate_fight'
  | 'file_appeal'
  | 'attempt_escape'
  | 'job_kitchen'
  | 'job_laundry'
  | 'job_library'
  | 'gang_south'
  | 'gang_iron'
  | 'gang_east';

export function executePrisonAction(prev: GameState, action: PrisonActionId): GameState {
  if (!prev.prison) return prev;
  const rng = createRng(prev.city.seed + prev.turn * 61 + Math.floor(Math.random() * 999));
  const emergencyTriage = action === 'infirmary_visit' && prev.player.hp <= 30;
  const isCaliAction =
    action === 'cali_chest' ||
    action === 'cali_lats' ||
    action === 'cali_arms' ||
    action === 'cali_legs' ||
    action === 'cali_core';

  if (prev.prison.solitaryMonths > 0 && action !== 'attempt_escape' && !emergencyTriage && !isCaliAction) {
    const next = cloneGameState(prev);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'Solitary Box',
      title: 'Locked in Solitary',
      body: `Steel slot stays shut for ${next.prison!.solitaryMonths} more month(s). Advance turns, wait for emergency medical triage (HP ≤ 30), run cell calisthenics, or risk a fence run.`,
      deltas: [{ label: 'restricted', tone: 'heat' }],
    });
    return next;
  }

  // Cell / Yard bodyweight calisthenics (works even inside solitary!)
  if (isCaliAction) {
    const muscle = action.replace('cali_', '') as MuscleGroup;
    const res = trainMuscleState(prev, muscle, 'cali');
    if (res.state === prev) return prev;
    syncPrisonState(res.state);
    return res.state;
  }

  // Yard muscle workouts share the unified Body hypertrophy engine
  if (
    action === 'yard_gym' ||
    action === 'yard_chest' ||
    action === 'yard_lats' ||
    action === 'yard_arms' ||
    action === 'yard_legs' ||
    action === 'yard_core'
  ) {
    const muscle: MuscleGroup =
      action === 'yard_gym'
        ? pick(['chest', 'lats', 'arms', 'legs', 'core'] as const, rng)
        : (action.replace('yard_', '') as MuscleGroup);
    const isSouth = prev.prison.gangId === 'south_yard';
    const intensity = isSouth ? 'heavy' : 'form';
    const res = trainMuscleState(prev, muscle, intensity);
    if (res.state === prev) return prev;
    const next = res.state;
    const p = next.player;
    p.maxHp = Math.min(130, p.maxHp + 1);
    p.hp = clamp(p.hp + 3, 0, p.maxHp);
    p.clout += isSouth ? 4 : 2;
    syncPrisonState(next);
    return next;
  }

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const p = next.player;

  let title = '';
  let body = '';
  const deltas: StatDelta[] = [];
  const isSouth = pr.gangId === 'south_yard';
  const isIron = pr.gangId === 'iron_block';
  const isEast = pr.gangId === 'east_pod';
  const mate = getCellmateNpc(next);
  const armedWithShank = hasPrisonShank(p, pr);

  if (action === 'commissary_food') {
    if (!canUseTurnAction(prev, 'prison:comm_food', 2)) return prev;
    if (p.food >= 100 && p.stress === 0) return prev;
    const cost = isIron ? 11 : 15;
    if (pr.commissaryBalance < cost) return prev;
    recordTurnAction(next, 'prison:comm_food');
    pr.commissaryBalance -= cost;
    p.food = clamp(p.food + 35, 0, 100);
    p.stress = clamp(p.stress - 10, 0, 100);
    title = 'Commissary Ramen & Honeybuns';
    body = `Hot water cup inside the cell eased the night hunger${isIron ? ' (Iron Block discount)' : ''}.`;
    deltas.push({ label: `-$${cost} comm`, tone: 'neg' }, { label: '+35 food', tone: 'pos' });
  } else if (action === 'commissary_fresh') {
    if (!canUseTurnAction(prev, 'prison:comm_fresh', 1)) return prev;
    const cost = isIron ? 8 : 12;
    if (pr.commissaryBalance < cost) return prev;
    recordTurnAction(next, 'prison:comm_fresh');
    pr.commissaryBalance -= cost;
    p.fresh = 85;
    title = 'Soap & Deodorant Pack';
    body = `Kept yourself sharp inside Pod B${isIron ? ' (Iron Block discount)' : ''}.`;
    deltas.push({ label: `-$${cost} comm`, tone: 'neg' }, { label: 'fresh 85', tone: 'blue' });
  } else if (action === 'infirmary_visit') {
    if (!canUseTurnAction(prev, 'prison:infirmary_visit', 1)) return prev;
    const isEmergency = p.hp <= 45;
    const fee = isEmergency ? 0 : 15;
    if (!isEmergency && pr.commissaryBalance < fee) return prev;
    recordTurnAction(next, 'prison:infirmary_visit');
    pr.commissaryBalance -= fee;
    const heal = isEmergency ? 34 : 26;
    p.hp = clamp(p.hp + heal, 0, p.maxHp);
    p.bruises = Math.max(0, p.bruises - 2);
    const phys = (p.conditions ?? []).filter((c) => c.kind === 'physical');
    const treatedNames: string[] = [];
    if (phys.length > 0) {
      for (const c of phys) {
        if (c.treated && (c.id === 'cold' || c.id === 'flu')) {
          p.conditions = (p.conditions ?? []).filter((x) => x.id !== c.id);
          treatedNames.push(`${c.label} cleared`);
        } else {
          c.treated = true;
          treatedNames.push(`${c.label} medicated`);
        }
      }
    }
    title = isEmergency ? 'Emergency Triage at County Infirmary' : 'Sick Call — County Infirmary';
    body = treatedNames.length > 0
      ? `Nurse checked vitals, patched cuts, and dispensed meds (${treatedNames.join(', ')}).`
      : 'Infirmary nurse cleaned bruises, ran vitals, and handed over painkillers and gauze.';
    deltas.push(
      ...(fee > 0 ? [{ label: `-$${fee} comm`, tone: 'neg' as const }] : [{ label: 'emergency free', tone: 'blue' as const }]),
      { label: `+${heal} hp`, tone: 'pos' }
    );
    if (treatedNames.length > 0) deltas.push({ label: 'meds given', tone: 'blue' });
  } else if (action === 'infirmary_psych') {
    if (!canUseTurnAction(prev, 'prison:infirmary_psych', 1)) return prev;
    const fee = p.stress >= 70 ? 0 : 10;
    if (fee > 0 && pr.commissaryBalance < fee) return prev;
    recordTurnAction(next, 'prison:infirmary_psych');
    pr.commissaryBalance -= fee;
    p.stress = clamp(p.stress - 24, 0, 100);
    if (isEast) pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
    const mental = (p.conditions ?? []).find((c) => c.kind === 'mental');
    let note = 'Talked through the bid with the county pod counselor.';
    if (mental) {
      if (mental.treated) {
        p.conditions = (p.conditions ?? []).filter((c) => c.id !== mental.id);
        note = `Follow-up psych session helped you clear ${mental.label}.`;
        deltas.push({ label: `${mental.label} cleared`, tone: 'pos' });
      } else {
        mental.treated = true;
        note = `Counselor started a care plan for ${mental.label}. One more visit clears it.`;
        deltas.push({ label: `${mental.label} treated`, tone: 'blue' });
      }
    }
    title = 'County Psych / Counselor Check-In';
    body = note;
    deltas.unshift(
      ...(fee > 0 ? [{ label: `-$${fee} comm`, tone: 'neg' as const }] : [{ label: 'crisis free', tone: 'blue' as const }]),
      { label: '-24 stress', tone: 'pos' }
    );
  } else if (action === 'infirmary_rehab') {
    if (!canUseTurnAction(prev, 'prison:infirmary_rehab', 1)) return prev;
    if (!p.injuries) p.injuries = [];
    const active = p.injuries.filter((i) => i.monthsLeft > 0);
    if (active.length === 0) return prev;
    const fee = isIron ? 16 : 20;
    if (pr.commissaryBalance < fee) return prev;
    recordTurnAction(next, 'prison:infirmary_rehab');
    pr.commissaryBalance -= fee;
    for (const inj of active) {
      inj.rehabbed = true;
      inj.monthsLeft = Math.max(0, inj.monthsLeft - 2);
    }
    p.injuries = p.injuries.filter((i) => i.monthsLeft > 0 || i.permanent);
    title = 'Infirmary Brace & Injury Rehab';
    body = 'County medic braced active injuries and issued ice packs (-2m healing time, prevents permanent wear).';
    deltas.push({ label: `-$${fee} comm`, tone: 'neg' }, { label: '-2m injury recovery', tone: 'pos' });
  } else if (action === 'craft_shank') {
    if (armedWithShank || !canUseTurnAction(prev, 'prison:craft_shank', 1)) return prev;
    recordTurnAction(next, 'prison:craft_shank');
    if (rng() < (isIron ? 0.16 : 0.34)) {
      stripPrisonShanks(p);
      pr.hasShank = false;
      pr.solitaryMonths = Math.max(pr.solitaryMonths, 2);
      addPrisonTime(pr, p, 2);
      pr.goodBehavior = clamp(pr.goodBehavior - 22, 0, 100);
      title = 'Caught During Shakedown!';
      body = 'COs tossed the bunk and found sharpened metal under the mattress. Sent straight to Solitary (+2m).';
      deltas.push({ label: '2m solitary', tone: 'neg' }, { label: '+2m sentence', tone: 'heat' });
    } else {
      pr.hasShank = true;
      const shank = createWeaponInstance('shank', 'crafted');
      if (shank) {
        p.weapons.push(shank);
        p.carryWeaponId = shank.id;
      }
      title = 'Crafted Prison Shank';
      body = `Filed scrap metal down inside a rolled towel${isIron ? ' with Iron Block lookout cover' : ''} and tucked it tight.`;
      deltas.push({ label: '+Prison Shank', tone: 'gold' });
    }
  } else if (action === 'cellmate_talk') {
    if (mate && (!mate.alive || !mate.inPrison)) return prev;
    if (!canUseTurnAction(prev, 'prison:cellmate_talk', 1)) return prev;
    recordTurnAction(next, 'prison:cellmate_talk');
    pr.cellmateBond = clamp(pr.cellmateBond + 16, -100, 100);
    if (mate) {
      mate.bond = clamp(mate.bond + 16, -100, 100);
      mate.lastSeenTurn = next.turn;
      mate.history.unshift({
        turn: next.turn,
        date: formatDate(next.month, next.timeline_year),
        note: 'Chopped it up after lights-out in Pod B.',
      });
    }
    p.stress = clamp(p.stress - 8, 0, 100);
    if (isEast) pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
    title = `Talked With ${mate?.name ?? pr.cellmateName}`;
    body =
      mate && mate.bond >= 36 && mate.prisonMonths <= 2
        ? `Swapped outside blocks and spots—${mate.name} is due out in ${mate.prisonMonths}m and promised to slide you their line on the street.`
        : 'Traded stories about outside neighborhoods while lights buzzed low.';
    deltas.push({ label: '+16 bond', tone: 'pos' });
  } else if (action === 'cellmate_fight') {
    if (mate && (!mate.alive || !mate.inPrison)) return prev;
    if (!canUseTurnAction(prev, 'prison:cellmate_fight', 1)) return prev;
    recordTurnAction(next, 'prison:cellmate_fight');
    const perc = getPerceptionBonus(p);
    const win = rng() < clamp(0.54 + perc.fightBonus + (armedWithShank ? 0.25 : 0) + (isSouth ? 0.18 : 0), 0.2, 0.94);
    p.hp = clamp(p.hp - (win ? 10 : 22), 0, p.maxHp);
    if (!win && rng() < 0.4) {
      if (!p.injuries) p.injuries = [];
      const inj = createInjury('fight', rng);
      p.injuries.push(inj);
      deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
    }
    pr.cellmateBond = -60;
    p.clout += win ? 14 : 2;
    if (mate) {
      mate.bond = -60;
      mate.grudgeScore = clamp(mate.grudgeScore + (win ? 58 : 35), 0, 100);
      mate.grudge = mate.grudgeScore >= 75 ? 'blood' : mate.grudgeScore >= 42 ? 'beef' : 'tension';
      mate.bruises = Math.min(3, mate.bruises + (win ? 3 : 1));
      mate.hp = clamp(mate.hp - (armedWithShank ? 65 : win ? 40 : 16), 0, 100);
      mate.lastSeenTurn = next.turn;
      if (mate.hp <= 0) {
        mate.alive = false;
        mate.inPrison = false;
        mate.prisonMonths = 0;
        p.kills += 1;
        recordPlayerCrime(p, 'murder');
        pr.solitaryMonths = 3;
        addPrisonTime(pr, p, 4);
        pr.goodBehavior = clamp(pr.goodBehavior - 40, 0, 100);
        pr.cellmateNpcId = undefined;
        pr.cellmateName = 'Vacant Bunk';
        deltas.push({ label: '+4m sentence', tone: 'heat' }, { label: '3m solitary', tone: 'neg' });
      } else if (win && rng() < 0.5) {
        pr.solitaryMonths = Math.max(pr.solitaryMonths, 1);
      }
    } else if (win && rng() < 0.5) {
      pr.solitaryMonths = Math.max(pr.solitaryMonths, 1);
    }
    title = mate && !mate.alive
      ? `Killed ${mate.name} in Pod Brawl!`
      : win
        ? `Dropped ${mate?.name ?? pr.cellmateName}`
        : 'Brawl on Pod Floor';
    body = mate && !mate.alive
      ? `Fight escalated with ${armedWithShank ? 'steel' : 'bare hands'}—${mate.name} never got back up. Lockdown sirens immediately locked you in the box (+4m).`
      : 'COs broke it up fast with pepper spray hanging in the air.';
    deltas.push({ label: win ? '+14 clout' : '-22 hp', tone: win ? 'gold' : 'neg' });
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Killed in a County pod brawl with ${mate?.name ?? pr.cellmateName}`;
      recordDeath(next);
    }
  } else if (action === 'file_appeal') {
    if (pr.appealUsed) return prev;
    pr.appealUsed = true;
    const lawBonus = (p.skills?.law ?? 0) * 0.004;
    const karmaBonus = (p.karma ?? 0) >= 25 ? 0.08 : 0;
    const ok = rng() < clamp((pr.goodBehavior >= 60 ? 0.46 : 0.24) + lawBonus + karmaBonus, 0.15, 0.78);
    if (ok) {
      next.prison = null;
      p.prisonMonths = 0;
      p.wantedFugitive = false;
      p.heat = clamp(p.heat - 20, 0, 100);
      stripPrisonShanks(p);
      if (mate && mate.alive && mate.role === 'Cellmate') {
        mate.role = 'Ex-Cellmate';
      }
      next.banners.unshift({ id: uid('bn'), title: 'Appeal Won', detail: 'Walked free early!', tone: 'emerald' });
      title = 'Appeal Granted!';
      body = 'Appellate court tossed the sentencing enhancement and cleared you out through property gate.';
      deltas.push({ label: 'free', tone: 'pos' });
    } else {
      title = 'Appeal Denied';
      body = 'Stamped DENIED without a hearing. Finish out the bid.';
      deltas.push({ label: 'denied', tone: 'neg' });
    }
  } else if (action === 'attempt_escape') {
    const escOdds = 0.26 + (armedWithShank ? 0.08 : 0) + (isSouth ? 0.12 : 0) + (isIron ? 0.1 : 0);
    if (rng() < escOdds) {
      next.prison = null;
      p.prisonMonths = 0;
      p.wantedFugitive = true;
      p.heat = 90;
      p.clout += 35;
      if (mate && mate.alive && mate.role === 'Cellmate') {
        mate.role = 'Ex-Cellmate';
      }
      next.banners.unshift({ id: uid('bn'), title: 'ESCAPED!', detail: 'Wanted fugitive across the city!', tone: 'brick' });
      title = 'Slipped the Fence!';
      body = 'Ducked inside the morning laundry truck and rolled out past the south tower. Every cruiser knows your face now.';
      deltas.push({ label: 'escaped', tone: 'gold' }, { label: 'wanted', tone: 'heat' });
    } else {
      pr.solitaryMonths = 3;
      addPrisonTime(pr, p, 5);
      p.hp = clamp(p.hp - 18, 1, p.maxHp);
      title = 'Escape Blown!';
      body = 'Tower light caught you halfway over razor wire. Dragged straight into Solitary (+5m sentence).';
      deltas.push({ label: '+5m sentence', tone: 'neg' }, { label: '3m solitary', tone: 'heat' });
    }
  } else if (action.startsWith('job_')) {
    const jid = action.replace('job_', '') as PrisonJobId;
    if (pr.jobId === jid || !canUseTurnAction(prev, 'prison:job_switch', 1)) return prev;
    recordTurnAction(next, 'prison:job_switch');
    pr.jobId = jid;
    const def = PRISON_JOBS.find((j) => j.id === jid);
    title = `Took ${def?.label ?? jid} Job`;
    body = `Pays +$${def?.pay ?? 20}/mo commissary & boosts good behavior.`;
    deltas.push({ label: def?.label ?? jid, tone: 'blue' });
  } else if (action.startsWith('gang_')) {
    const gid: PrisonGangId = action === 'gang_south' ? 'south_yard' : action === 'gang_iron' ? 'iron_block' : 'east_pod';
    if (pr.gangId === gid || !canUseTurnAction(prev, 'prison:gang_switch', 1)) return prev;
    const wasUnaffiliated = !pr.gangId || pr.gangId === 'none';
    recordTurnAction(next, 'prison:gang_switch');
    pr.gangId = gid;
    const gDef = PRISON_GANGS.find((x) => x.id === gid);
    if (wasUnaffiliated) p.clout += 8;
    title = `Ran With ${gDef?.name ?? gid}`;
    body = gDef?.perk ?? 'Yard protection active.';
    deltas.push({ label: gDef?.name ?? gid, tone: 'purple' });
  }

  syncPrisonState(next);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: action.startsWith('infirmary_') ? 'County Infirmary' : 'County Pod B',
    title,
    body,
    deltas,
  });
  return next;
}
