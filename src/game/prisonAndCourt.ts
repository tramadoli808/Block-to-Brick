import {
  CONTRABAND_CATALOG,
  FACIAL_HAIRS,
  NATURAL_HAIR_COLORS,
  NPC_TRAITS,
  PRISON_GANGS,
  PRISON_JOBS,
  RUMOR_POOL,
  hairPoolForGender,
} from './data';
import { createInjury, getPerceptionBonus, trainMuscleState } from './bodyAndEncounters';
import { createWeaponInstance, getCarryWeapon, getKarmaPrice, rollConflictLethality } from './economy';
import { getMusicReduxTrialEvidence } from './musicRedux';
import { getFocusBailDiscount, getFocusEvidenceReduction } from './focusSlots';
import { generateHeritage, nameFromHeritage } from './heritage';
import { recordDeath } from './legacy';
import { isBiologicalKin } from './lineage';
import { applyBereavementShock, shiftNpcStats } from './npcStats';
import { canUseTurnAction, clamp, cloneGameState, createRng, formatDate, pick, recordTurnAction, uid } from './utils';
import type {
  ContrabandId,
  ContrabandTrend,
  CrimeType,
  GameState,
  Gender,
  MuscleGroup,
  Npc,
  NpcTrait,
  PendingTrial,
  PlayerState,
  PrisonContrabandState,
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
    baseMonths = 48 + Math.floor(rng() * 49); // 4-8 years
    charge = rng() < 0.5 ? 'First-Degree Homicide' : 'Felony Murder';
    evidenceBonus = 14;
  } else if (p.wantedFugitive) {
    severity = 'violent';
    baseMonths = 24 + Math.floor(rng() * 19); // 2-3.5 years
    charge = 'Escape & Flight From County';
    evidenceBonus = 18;
  } else if (consume('robbery')) {
    severity = 'violent';
    baseMonths = carryWep ? 24 + Math.floor(rng() * 19) : 18 + Math.floor(rng() * 13); // 1.5-3.5 years
    charge = carryWep ? 'Armed Robbery & Aggravated Hold-Up' : 'Strong-Arm Street Robbery';
    evidenceBonus = 12;
  } else if (consume('gta')) {
    severity = 'felony';
    baseMonths = 14 + Math.floor(rng() * 13); // 14-26m
    charge = 'Grand Theft Auto & Chop-Shop';
    evidenceBonus = 10;
  } else if (consume('drugs')) {
    severity = 'felony';
    baseMonths = p.gangId ? 24 + Math.floor(rng() * 19) : 18 + Math.floor(rng() * 13); // 1.5-3.5 years
    charge = p.gangId ? 'Narcotics Trafficking & Distribution' : 'Possession w/ Intent to Distribute';
    evidenceBonus = 10;
  } else if (consume('weapons') || (carryWep && carryWep.illegal)) {
    severity = 'weapons';
    baseMonths = 12 + Math.floor(rng() * 13); // 12-24m
    charge = carryWep ? `Unlawful Carry (${carryWep.name})` : 'Unlawful Firearms Possession';
    evidenceBonus = 20;
  } else if (consume('burglary')) {
    severity = 'felony';
    baseMonths = 12 + Math.floor(rng() * 13); // 12-24m
    charge = 'Felony Burglary & Trespass';
    evidenceBonus = 10;
  } else if (consume('fraud')) {
    severity = 'felony';
    baseMonths = 10 + Math.floor(rng() * 11); // 10-20m
    charge = 'Access Device & Wire Fraud';
    evidenceBonus = 10;
  } else if (consume('assault')) {
    severity = 'violent';
    baseMonths = 12 + Math.floor(rng() * 13); // 12-24m
    charge = 'Aggravated Felony Assault';
    evidenceBonus = 8;
  } else if (consume('misdemeanor')) {
    severity = 'misdemeanor';
    baseMonths = 2 + Math.floor(rng() * 4); // 2-5m
    charge = pick(['Petty Larceny & Shoplifting', 'Misdemeanor Theft & Trespass', 'Disorderly Conduct & Petty Theft'], rng);
    evidenceBonus = 4;
  } else if (p.kills > 0 && rng() < 0.45) {
    severity = 'violent';
    baseMonths = 30 + Math.floor(rng() * 25); // 2.5-4.5 years
    charge = 'Voluntary Manslaughter / Felony Assault';
    evidenceBonus = 12;
  } else if (p.heat < 78 && !options.sting && rng() < 0.45) {
    severity = 'misdemeanor';
    baseMonths = 1 + Math.floor(rng() * 3); // 1-3m
    charge = 'Misdemeanor Disturbance & Loitering';
  } else if (options.sting) {
    severity = 'felony';
    baseMonths = 16 + Math.floor(rng() * 15); // 16-30m
    charge = 'Conspiracy & Street Sting Warrant';
    evidenceBonus = 12;
  }

  let seizedName: string | undefined;
  if (carryWep && carryWep.illegal) {
    seizedName = carryWep.name;
    if (!charge.includes(carryWep.name)) {
      baseMonths += 6;
      evidenceBonus = Math.max(evidenceBonus, 18);
    }
    if (carryWep.hot) {
      baseMonths += 4;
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
  const bailBase =
    severity === 'misdemeanor'
      ? 750 + baseMonths * 180
      : severity === 'weapons'
        ? 2200 + baseMonths * 160
        : severity === 'violent'
          ? 5200 + Math.min(12000, baseMonths * 220)
          : 2400 + Math.min(6000, baseMonths * 180);
  const bailAmount = Math.max(600, Math.round((bailBase + p.heat * 18) * getFocusBailDiscount(state)));
  const lyricEv = getMusicReduxTrialEvidence(state);
  const evidence = clamp(
    Math.round(34 + p.heat * 0.48 + evidenceBonus + lyricEv.bonus + (options.sting ? 10 : 0) + karmaEvMod - getFocusEvidenceReduction(state)),
    20,
    98
  );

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

const POD_INMATE_ROLES: string[] = [
  'Pod Regular',
  'Yard Heavy',
  'Laundry Runner',
  'Tier Barber',
  'Library Clerk',
  'Kitchen Trustee',
  'Pod OG',
  'New Intake',
];

export const FORGET_JAIL_BOND_THRESHOLD = 35;

export function spawnCellmateNpc(
  state: GameState,
  playerMonths: number,
  rng: () => number,
  opts: { role?: string; initialBond?: number } = {}
): Npc {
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
  const roleLabel = opts.role ?? 'Cellmate';
  const initBond = opts.initialBond ?? (roleLabel === 'Cellmate' ? 22 : Math.floor(rng() * 28) - 8);

  const npc: Npc = {
    id: uid(roleLabel === 'Cellmate' ? 'mate' : 'pod'),
    name: mateLook.name,
    role: roleLabel,
    group: 'homie',
    gangId: gang?.id ?? null,
    crewRank: gang ? 1 + Math.floor(rng() * 2) : 0,
    skinTone: mateLook.skinTone,
    heritage,
    traits,
    scars: rng() < 0.35 ? 1 : 0,
    bruises: 0,
    bond: initBond,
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
        note:
          roleLabel === 'Cellmate'
            ? `Bunked together in County Pod B (${prisonMonths}m bid).`
            : `Met on County Pod B (${roleLabel}, ${prisonMonths}m bid).`,
      },
    ],
    lastSeenTurn: state.turn,
    cutOff: false,
    isSecretBio: false,
    isChild: false,
    podMet: true,
  };

  state.npcs.push(npc);
  return npc;
}

export function getCellmateNpc(state: GameState): Npc | null {
  const pr = state.prison;
  if (!pr || !pr.cellmateNpcId) return null;
  return state.npcs.find((n) => n.id === pr.cellmateNpcId) ?? null;
}

export function getPodInmates(state: GameState): Npc[] {
  const pr = state.prison;
  if (!pr) return [];
  const mateId = pr.cellmateNpcId;
  return state.npcs
    .filter((n) => n.alive && n.inPrison)
    .sort((a, b) => {
      if (a.id === mateId) return -1;
      if (b.id === mateId) return 1;
      const aPod = a.podMet ? 0 : 1;
      const bPod = b.podMet ? 0 : 1;
      if (aPod !== bPod) return aPod - bPod;
      return b.bond - a.bond;
    });
}

export function ensurePodInmates(
  state: GameState,
  pr: PrisonState,
  rng: () => number,
  targetRegulars = 4
): Npc[] {
  if (!Array.isArray(pr.podNpcIds)) pr.podNpcIds = [];
  const aliveRegulars = state.npcs.filter(
    (n) => n.alive && n.inPrison && n.podMet && n.id !== pr.cellmateNpcId
  );
  const created: Npc[] = [];
  const needed = Math.max(0, targetRegulars - aliveRegulars.length);
  for (let i = 0; i < needed; i++) {
    const usedRoles = new Set([...aliveRegulars, ...created].map((x) => x.role));
    const roleChoices = POD_INMATE_ROLES.filter((r) => !usedRoles.has(r));
    const role = roleChoices.length > 0 ? pick(roleChoices, rng) : pick(POD_INMATE_ROLES, rng);
    const inmate = spawnCellmateNpc(state, pr.monthsLeft, rng, { role });
    pr.podNpcIds.push(inmate.id);
    created.push(inmate);
  }
  pr.podNpcIds = state.npcs
    .filter((n) => n.alive && n.inPrison && n.podMet && n.id !== pr.cellmateNpcId)
    .map((n) => n.id);
  return created;
}

export function attachCellmateToPrison(state: GameState, pr: PrisonState, rng: () => number): Npc {
  const mate = spawnCellmateNpc(state, pr.monthsLeft, rng, { role: 'Cellmate', initialBond: 22 });
  pr.cellmateNpcId = mate.id;
  pr.cellmateName = mate.name;
  pr.cellmateGender = mate.gender;
  pr.cellmateBond = mate.bond;
  pr.cellmateSkin = mate.skinTone;
  pr.cellmateHair = mate.hairStyle;
  pr.cellmateHairColor = mate.hairColor;
  return mate;
}

export function shouldRememberPodNpc(npc: Npc): boolean {
  if (!npc.podMet) return true;
  if (npc.bond >= FORGET_JAIL_BOND_THRESHOLD) return true;
  if (npc.romance >= 30) return true;
  if (npc.group === 'partner' || npc.engaged || npc.married) return true;
  if (npc.grudge === 'beef' || npc.grudge === 'blood') return true;
  return false;
}

export function finalizePrisonRelease(
  state: GameState,
  mode: 'clean' | 'appeal' | 'escape'
): { keptNames: string[]; forgottenCount: number } {
  const keptNames: string[] = [];
  const forgetIds = new Set<string>();

  for (const npc of state.npcs) {
    if (!npc.podMet) continue;
    if (!npc.alive) continue;
    if (shouldRememberPodNpc(npc)) {
      if (npc.role === 'Cellmate') npc.role = 'Ex-Cellmate';
      else if (POD_INMATE_ROLES.includes(npc.role as (typeof POD_INMATE_ROLES)[number])) npc.role = 'Ex-Inmate';
      keptNames.push(npc.name);
    } else {
      forgetIds.add(npc.id);
    }
  }

  if (forgetIds.size > 0) {
    state.npcs = state.npcs.filter((n) => !forgetIds.has(n.id));
    if (state.player.partnerNpcId && forgetIds.has(state.player.partnerNpcId)) {
      state.player.partnerNpcId = null;
    }
  }

  state.prison = null;
  state.player.prisonMonths = 0;
  if (mode === 'clean' || mode === 'appeal') {
    state.player.wantedFugitive = false;
    stripPrisonShanks(state.player);
  }
  return { keptNames, forgottenCount: forgetIds.size };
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
    const lawyerFee = getKarmaPrice(260, p.karma ?? 0, 'clean');
    if (p.cash + p.bank >= lawyerFee) {
      fee = lawyerFee;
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
  ensurePodInmates(next, pr, rng, 4);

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

export type PodInmateActionId = 'talk' | 'flirt' | 'love' | 'fight';

export function executePodInmateAction(
  prev: GameState,
  npcId: string,
  action: PodInmateActionId
): GameState {
  if (!prev.prison) return prev;
  if (prev.prison.solitaryMonths > 0) return prev;
  const targetPrev = prev.npcs.find((n) => n.id === npcId && n.alive && n.inPrison);
  if (!targetPrev) return prev;

  const limitKey =
    action === 'talk'
      ? `prison:talk:${npcId}`
      : action === 'fight'
        ? `prison:fight:${npcId}`
        : `prison:romance:${npcId}`;
  if ((action === 'flirt' || action === 'love') && (isBiologicalKin(prev, targetPrev) || targetPrev.age < 18)) {
    return prev;
  }
  if (!canUseTurnAction(prev, limitKey, 1)) return prev;
  if (action === 'love' && targetPrev.romance < 35) return prev;

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const p = next.player;
  const npc = next.npcs.find((n) => n.id === npcId)!;
  const isMate = pr.cellmateNpcId === npc.id;
  const isSouth = pr.gangId === 'south_yard';
  const isEast = pr.gangId === 'east_pod';
  const armedWithShank = hasPrisonShank(p, pr);
  const rng = createRng(next.city.seed + next.turn * 83 + npc.name.length * 17 + Math.floor(Math.random() * 999));

  recordTurnAction(next, limitKey);
  npc.lastSeenTurn = next.turn;
  const deltas: StatDelta[] = [];
  let title = '';
  let body = '';
  let category: 'social' | 'conflict' | 'law' = 'social';

  if (action === 'talk') {
    const gain = isMate ? 16 : 14;
    npc.bond = clamp(npc.bond + gain, -100, 100);
    if (isMate) pr.cellmateBond = npc.bond;
    p.stress = clamp(p.stress - 6, 0, 100);
    if (isEast) pr.goodBehavior = clamp(pr.goodBehavior + 2, 0, 100);
    npc.history.unshift({
      turn: next.turn,
      date: formatDate(next.month, next.timeline_year),
      note: isMate ? 'Chopped it up after lights-out in Pod B.' : 'Talked on the dayroom benches in Pod B.',
    });
    title = `Talked With ${npc.name}`;
    body =
      npc.bond >= FORGET_JAIL_BOND_THRESHOLD
        ? `${npc.name} is locked in with you—even after county, you won’t forget each other.`
        : 'Traded stories about outside neighborhoods and kept the hour moving.';
    deltas.push({ label: `+${gain} bond`, tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
  } else if (action === 'flirt') {
    if (isBiologicalKin(next, npc)) return prev;
    const committed = next.npcs.find(
      (x) => x.alive && x.id !== npc.id && (x.married || x.engaged || (x.group === 'partner' && x.id === p.partnerNpcId))
    );
    npc.romance = clamp(npc.romance + 16, 0, 100);
    npc.bond = clamp(npc.bond + 6, -100, 100);
    if (isMate) pr.cellmateBond = npc.bond;
    if (committed) {
      npc.affairWithPlayer = true;
      committed.suspicion = clamp((committed.suspicion ?? 0) + 12, 0, 100);
      p.cheatingCount = (p.cheatingCount ?? 0) + 1;
      deltas.push({ label: 'side flirt', tone: 'heat' });
    }
    if (npc.romance >= 40 && !committed) {
      for (const x of next.npcs) {
        if (x.id !== npc.id && x.group === 'partner' && !x.married && !x.engaged) {
          x.group = 'homie';
        }
      }
      npc.group = 'partner';
      p.partnerNpcId = npc.id;
    }
    npc.history.unshift({
      turn: next.turn,
      date: formatDate(next.month, next.timeline_year),
      note: 'Passed quiet looks and notes by the dayroom bleachers.',
    });
    title = `Flirted With ${npc.name}`;
    body = 'Shared low laughs over instant coffee by the bleachers while COs watched the gate.';
    deltas.push({ label: '+16 romance', tone: 'purple' }, { label: '+6 bond', tone: 'pos' });
  } else if (action === 'love') {
    if (isBiologicalKin(next, npc)) return prev;
    const committed = next.npcs.find(
      (x) => x.alive && x.id !== npc.id && (x.married || x.engaged || (x.group === 'partner' && x.id === p.partnerNpcId))
    );
    npc.romance = clamp(npc.romance + 16, 0, 100);
    npc.bond = clamp(npc.bond + 10, -100, 100);
    if (isMate) pr.cellmateBond = npc.bond;
    p.stress = clamp(p.stress - 20, 0, 100);
    if (committed) {
      npc.affairWithPlayer = true;
      committed.suspicion = clamp((committed.suspicion ?? 0) + 24, 0, 100);
      p.cheatingCount = (p.cheatingCount ?? 0) + 1;
      deltas.push({ label: 'affair', tone: 'heat' });
    } else {
      for (const x of next.npcs) {
        if (x.id !== npc.id && x.group === 'partner' && !x.married && !x.engaged) {
          x.group = 'homie';
        }
      }
      npc.group = 'partner';
      p.partnerNpcId = npc.id;
    }
    npc.history.unshift({
      turn: next.turn,
      date: formatDate(next.month, next.timeline_year),
      note: 'Slipped behind the laundry curtain after evening count.',
    });
    title = `Night Close With ${npc.name}`;
    body = 'Ducked into the blind spot past the laundry curtain after count while the tier stayed quiet.';
    deltas.push({ label: '+16 romance', tone: 'purple' }, { label: '-20 stress', tone: 'pos' });
  } else if (action === 'fight') {
    category = 'conflict';
    const perc = getPerceptionBonus(p);
    const win = rng() < clamp(0.54 + perc.fightBonus + (armedWithShank ? 0.25 : 0) + (isSouth ? 0.18 : 0), 0.2, 0.94);
    p.hp = clamp(p.hp - (win ? 10 : 22), 0, p.maxHp);
    if (!win && rng() < 0.4) {
      if (!p.injuries) p.injuries = [];
      const inj = createInjury('fight', rng);
      p.injuries.push(inj);
      deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
    }
    npc.bond = clamp(npc.bond - 45, -100, 100);
    if (isMate) pr.cellmateBond = npc.bond;
    npc.grudgeScore = clamp(npc.grudgeScore + (win ? 58 : 35), 0, 100);
    npc.grudge = npc.grudgeScore >= 75 ? 'blood' : npc.grudgeScore >= 42 ? 'beef' : 'tension';
    npc.bruises = Math.min(3, npc.bruises + (win ? 3 : 1));
    const carryMelee = getCarryWeapon(next);
    const podWep = carryMelee?.kind === 'melee' ? carryMelee : armedWithShank ? p.weapons.find((w) => w.kind === 'melee') ?? null : null;
    npc.hp = clamp(npc.hp - (armedWithShank ? 65 : win ? 40 : 16), 0, 100);
    const podLethal = win
      ? rollConflictLethality({
          weapon: podWep,
          roundsFired: false,
          targetHpAfter: npc.hp,
          context: 'pod_fight',
          rng,
        })
      : { fatal: false, chance: 0 };
    if (podLethal.fatal) npc.hp = 0;
    p.clout += win ? 14 : 2;
    npc.history.unshift({
      turn: next.turn,
      date: formatDate(next.month, next.timeline_year),
      note: npc.hp <= 0 ? 'Killed in a deadly brawl in County Pod B.' : win ? 'Caught a beatdown in County Pod B.' : 'Ran the fade in County Pod B.',
    });
    if (npc.hp <= 0) {
      npc.alive = false;
      npc.inPrison = false;
      npc.prisonMonths = 0;
      npc.married = false;
      npc.engaged = false;
      if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
      if (Array.isArray(pr.podNpcIds)) {
        pr.podNpcIds = pr.podNpcIds.filter((id) => id !== npc.id);
      }
      p.kills += 1;
      recordPlayerCrime(p, 'murder');
      pr.solitaryMonths = 3;
      addPrisonTime(pr, p, 4);
      pr.goodBehavior = clamp(pr.goodBehavior - 40, 0, 100);
      if (isMate) {
        pr.cellmateNpcId = undefined;
        pr.cellmateName = 'Vacant Bunk';
      }
      applyBereavementShock(next, npc);
      deltas.push({ label: '+4m sentence', tone: 'heat' }, { label: '3m solitary', tone: 'neg' });
    } else {
      shiftNpcStats(npc, { stress: win ? 24 : 14, mood: win ? -26 : -14 });
      if (win && rng() < 0.45) {
        pr.solitaryMonths = Math.max(pr.solitaryMonths, 1);
        deltas.push({ label: '1m solitary', tone: 'heat' });
      }
    }
    title = !npc.alive ? `Killed ${npc.name} in Pod Brawl!` : win ? `Dropped ${npc.name}` : `Fought ${npc.name} on the Tier`;
    body = !npc.alive
      ? `Fight turned deadly with ${armedWithShank ? 'steel' : 'bare hands'}. Lockdown sirens buried you in the box (+4m).`
      : 'COs rushed the tier with pepper spray hanging in the air.';
    deltas.push({ label: win ? '+14 clout' : '-22 hp', tone: win ? 'gold' : 'neg' });
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Killed in a County pod brawl with ${npc.name}`;
      recordDeath(next);
    }
  }

  syncPrisonState(next);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category,
    location: 'County Pod B',
    title,
    body,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas,
  });
  return next;
}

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
    if (mate && !canUseTurnAction(prev, `prison:talk:${mate.id}`, 1)) return prev;
    recordTurnAction(next, 'prison:cellmate_talk');
    if (mate) recordTurnAction(next, `prison:talk:${mate.id}`);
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
    if (mate && !canUseTurnAction(prev, `prison:fight:${mate.id}`, 1)) return prev;
    recordTurnAction(next, 'prison:cellmate_fight');
    if (mate) recordTurnAction(next, `prison:fight:${mate.id}`);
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
      const carryMelee = getCarryWeapon(next);
      const podWep = carryMelee?.kind === 'melee' ? carryMelee : armedWithShank ? p.weapons.find((w) => w.kind === 'melee') ?? null : null;
      mate.hp = clamp(mate.hp - (armedWithShank ? 65 : win ? 40 : 16), 0, 100);
      const mateLethal = win
        ? rollConflictLethality({
            weapon: podWep,
            roundsFired: false,
            targetHpAfter: mate.hp,
            context: 'pod_fight',
            rng,
          })
        : { fatal: false, chance: 0 };
      if (mateLethal.fatal) mate.hp = 0;
      mate.lastSeenTurn = next.turn;
      if (mate.hp <= 0) {
        mate.alive = false;
        mate.inPrison = false;
        mate.prisonMonths = 0;
        mate.married = false;
        mate.engaged = false;
        if (p.partnerNpcId === mate.id) p.partnerNpcId = null;
        if (Array.isArray(pr.podNpcIds)) {
          pr.podNpcIds = pr.podNpcIds.filter((id) => id !== mate.id);
        }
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
      p.heat = clamp(p.heat - 20, 0, 100);
      const rel = finalizePrisonRelease(next, 'appeal');
      next.banners.unshift({ id: uid('bn'), title: 'Appeal Won', detail: 'Walked free early!', tone: 'emerald' });
      title = 'Appeal Granted!';
      body = `Appellate court tossed the sentencing enhancement and cleared you out through property gate.${
        rel.forgottenCount > 0 ? ` Lost touch with ${rel.forgottenCount} pod face${rel.forgottenCount === 1 ? '' : 's'}.` : ''
      }`;
      deltas.push({ label: 'free', tone: 'pos' });
    } else {
      title = 'Appeal Denied';
      body = 'Stamped DENIED without a hearing. Finish out the bid.';
      deltas.push({ label: 'denied', tone: 'neg' });
    }
  } else if (action === 'attempt_escape') {
    const escOdds = 0.26 + (armedWithShank ? 0.08 : 0) + (isSouth ? 0.12 : 0) + (isIron ? 0.1 : 0);
    if (rng() < escOdds) {
      p.wantedFugitive = true;
      p.heat = 90;
      p.clout += 35;
      const rel = finalizePrisonRelease(next, 'escape');
      next.banners.unshift({ id: uid('bn'), title: 'ESCAPED!', detail: 'Wanted fugitive across the city!', tone: 'brick' });
      title = 'Slipped the Fence!';
      body = `Ducked inside the morning laundry truck and rolled out past the south tower. Every cruiser knows your face now.${
        rel.forgottenCount > 0 ? ` Left ${rel.forgottenCount} low-bond pod face${rel.forgottenCount === 1 ? '' : 's'} behind.` : ''
      }`;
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

// ============================================================
// Pod B Contraband Market, Cell Stash, Hustles & CO Shakedowns
// ============================================================

export const CONTRABAND_STASH_CAP = 4;

export type PodHustleId = 'laundry_barber' | 'spades_book' | 'hold_gang_pack';

export function getContrabandCount(map: Partial<Record<ContrabandId, number>> | undefined): number {
  if (!map) return 0;
  return CONTRABAND_CATALOG.reduce((sum, item) => sum + Math.max(0, map[item.id] ?? 0), 0);
}

export function getPocketHeatWeight(c: PrisonContrabandState | undefined): number {
  if (!c) return 0;
  let total = 0;
  for (const def of CONTRABAND_CATALOG) {
    total += Math.max(0, c.pocket[def.id] ?? 0) * def.heatWeight;
  }
  return total;
}

export function ensurePodContraband(state: GameState, pr: PrisonState): PrisonContrabandState {
  if (pr.contraband && pr.contraband.lastMarketTurn === state.turn) {
    return pr.contraband;
  }
  const rng = createRng(state.city.seed + state.turn * 107 + pr.monthsLeft * 17 + 31);
  const marketPrices = {} as Record<ContrabandId, number>;
  const marketTrend = {} as Record<ContrabandId, ContrabandTrend>;
  for (const def of CONTRABAND_CATALOG) {
    const roll = rng();
    const trend: ContrabandTrend = roll < 0.3 ? 'LOW' : roll > 0.72 ? 'HOT' : 'AVG';
    const mult =
      trend === 'LOW' ? 0.65 + rng() * 0.16 : trend === 'HOT' ? 1.32 + rng() * 0.36 : 0.9 + rng() * 0.22;
    marketPrices[def.id] = Math.max(3, Math.round(def.basePrice * mult));
    marketTrend[def.id] = trend;
  }
  const prev = pr.contraband;
  pr.contraband = {
    pocket: prev?.pocket ?? {},
    stash: prev?.stash ?? {},
    marketPrices,
    marketTrend,
    hustleHeat: clamp((prev?.hustleHeat ?? 0) - 6, 0, 100),
    lastMarketTurn: state.turn,
  };
  return pr.contraband;
}

export function buyPodContraband(prev: GameState, id: ContrabandId): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  if (prev.prison.solitaryMonths > 0) return { state: prev, ok: false, msg: 'Solitary lockdown — no market access.' };
  const def = CONTRABAND_CATALOG.find((x) => x.id === id);
  if (!def) return { state: prev, ok: false, msg: 'Unknown item.' };

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const cb = ensurePodContraband(next, pr);
  const isIron = pr.gangId === 'iron_block';
  const rawPrice = cb.marketPrices[id];
  const price = Math.max(3, isIron ? Math.round(rawPrice * 0.88) : rawPrice);
  if (pr.commissaryBalance < price) return { state: prev, ok: false, msg: `Need $${price} commissary.` };
  const pocketCount = getContrabandCount(cb.pocket);
  if (pocketCount >= 8) return { state: prev, ok: false, msg: 'Pocket packed full (8/8) — stash or flip first.' };

  pr.commissaryBalance -= price;
  cb.pocket[id] = (cb.pocket[id] ?? 0) + 1;
  cb.hustleHeat = clamp(cb.hustleHeat + Math.max(2, Math.round(def.heatWeight * 0.45)), 0, 100);

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'County Pod B',
    title: `Copped ${def.name}`,
    body: `Picked up 1× ${def.shortName} (${cb.marketTrend[id]} market)${isIron ? ' with Iron Block discount' : ''}. Stash high-heat stock before CO count.`,
    deltas: [{ label: `-$${price} comm`, tone: 'neg' }, { label: `+1 ${def.shortName}`, tone: 'gold' }],
  });
  syncPrisonState(next);
  return { state: next, ok: true, msg: `Bought ${def.name} for $${price}.` };
}

export function sellPodContraband(prev: GameState, id: ContrabandId): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  if (prev.prison.solitaryMonths > 0) return { state: prev, ok: false, msg: 'Solitary lockdown — no flipping.' };
  const def = CONTRABAND_CATALOG.find((x) => x.id === id);
  if (!def) return { state: prev, ok: false, msg: 'Unknown item.' };
  const have = prev.prison.contraband?.pocket[id] ?? 0;
  if (have <= 0) return { state: prev, ok: false, msg: `No ${def.shortName} in pocket — unstash first.` };

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const cb = ensurePodContraband(next, pr);
  const unitPrice = Math.max(4, Math.round(cb.marketPrices[id] * 1.12)); // slight street flip spread
  cb.pocket[id] = Math.max(0, (cb.pocket[id] ?? 0) - 1);
  if (cb.pocket[id] === 0) delete cb.pocket[id];
  pr.commissaryBalance += unitPrice;
  cb.hustleHeat = clamp(cb.hustleHeat + Math.max(3, Math.round(def.heatWeight * 0.55)), 0, 100);
  next.player.clout += cb.marketTrend[id] === 'HOT' ? 3 : 1;

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'County Pod B',
    title: `Flipped ${def.name}`,
    body: `Slid ${def.shortName} across the rec table on a ${cb.marketTrend[id]} market.`,
    deltas: [{ label: `+$${unitPrice} comm`, tone: 'pos' }, { label: '+heat', tone: 'heat' }],
  });
  syncPrisonState(next);
  return { state: next, ok: true, msg: `Flipped ${def.shortName} for $${unitPrice}.` };
}

export function stashPodContraband(prev: GameState, id: ContrabandId): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  const def = CONTRABAND_CATALOG.find((x) => x.id === id);
  if (!def) return { state: prev, ok: false, msg: 'Unknown item.' };
  const have = prev.prison.contraband?.pocket[id] ?? 0;
  if (have <= 0) return { state: prev, ok: false, msg: `No ${def.shortName} in pocket.` };
  if (getContrabandCount(prev.prison.contraband?.stash) >= CONTRABAND_STASH_CAP) {
    return { state: prev, ok: false, msg: `Cell floorboard stash is full (${CONTRABAND_STASH_CAP}/${CONTRABAND_STASH_CAP}).` };
  }

  const next = cloneGameState(prev);
  const cb = ensurePodContraband(next, next.prison!);
  cb.pocket[id] = Math.max(0, (cb.pocket[id] ?? 0) - 1);
  if (cb.pocket[id] === 0) delete cb.pocket[id];
  cb.stash[id] = (cb.stash[id] ?? 0) + 1;
  syncPrisonState(next);
  return { state: next, ok: true, msg: `Tucked ${def.shortName} under the loose floorboard.` };
}

export function unstashPodContraband(prev: GameState, id: ContrabandId): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  const def = CONTRABAND_CATALOG.find((x) => x.id === id);
  if (!def) return { state: prev, ok: false, msg: 'Unknown item.' };
  const have = prev.prison.contraband?.stash[id] ?? 0;
  if (have <= 0) return { state: prev, ok: false, msg: `No ${def.shortName} stashed.` };

  const next = cloneGameState(prev);
  const cb = ensurePodContraband(next, next.prison!);
  cb.stash[id] = Math.max(0, (cb.stash[id] ?? 0) - 1);
  if (cb.stash[id] === 0) delete cb.stash[id];
  cb.pocket[id] = (cb.pocket[id] ?? 0) + 1;
  syncPrisonState(next);
  return { state: next, ok: true, msg: `Pulled ${def.shortName} into pocket.` };
}

export function useSmuggledBladeAsWeapon(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  const have = prev.prison.contraband?.pocket.blade ?? 0;
  if (have <= 0) return { state: prev, ok: false, msg: 'No Smuggled Blade in pocket.' };

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const cb = ensurePodContraband(next, pr);
  cb.pocket.blade = Math.max(0, (cb.pocket.blade ?? 0) - 1);
  if (cb.pocket.blade === 0) delete cb.pocket.blade;

  const inst = createWeaponInstance('box_cutter', 'loot');
  if (inst) {
    next.player.weapons.push(inst);
    next.player.carryWeaponId = inst.id;
  }
  pr.hasShank = true;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'County Pod B',
    title: 'Equipped Taped Box Cutter',
    body: 'Taped the smuggled blade handle tight and tucked it in your bunk sleeve. Ready to pass or fight.',
    deltas: [{ label: '+box cutter', tone: 'gold' }, { label: 'dmg 18', tone: 'heat' }],
  });
  syncPrisonState(next);
  return { state: next, ok: true, msg: 'Equipped Taped Box Cutter.' };
}

export function tradeContrabandToInmate(
  prev: GameState,
  npcId: string,
  id: ContrabandId
): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  if (prev.prison.solitaryMonths > 0) return { state: prev, ok: false, msg: 'Solitary lockdown.' };
  const def = CONTRABAND_CATALOG.find((x) => x.id === id);
  const npcSrc = prev.npcs.find((n) => n.id === npcId && n.alive && n.inPrison);
  if (!def || !npcSrc) return { state: prev, ok: false, msg: 'Inmate unavailable.' };
  const have = prev.prison.contraband?.pocket[id] ?? 0;
  if (have <= 0) return { state: prev, ok: false, msg: `No ${def.shortName} in pocket.` };

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const cb = ensurePodContraband(next, pr);
  const npc = next.npcs.find((n) => n.id === npcId)!;
  cb.pocket[id] = Math.max(0, (cb.pocket[id] ?? 0) - 1);
  if (cb.pocket[id] === 0) delete cb.pocket[id];

  const cash = Math.max(4, Math.round(cb.marketPrices[id] * 0.9));
  const bondGain = Math.min(20, 6 + Math.round(def.basePrice * 0.25));
  pr.commissaryBalance += cash;
  npc.bond = clamp(npc.bond + bondGain, -100, 100);
  if (pr.cellmateNpcId === npc.id) pr.cellmateBond = npc.bond;

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    location: 'County Pod B',
    title: `Hooked Up ${npc.name} (${def.shortName})`,
    body: `Slid ${def.shortName} under the tray — ${npc.name} tossed $${cash} commissary and remembered the favor.`,
    speakerId: npc.id,
    speakerName: npc.name,
    deltas: [{ label: `+$${cash} comm`, tone: 'pos' }, { label: `+${bondGain} bond`, tone: 'blue' }],
  });
  syncPrisonState(next);
  return { state: next, ok: true, msg: `Traded ${def.shortName} to ${npc.name} (+$${cash}, +${bondGain} bond).` };
}

export function executePodHustle(prev: GameState, hustle: PodHustleId): { state: GameState; ok: boolean; msg: string } {
  if (!prev.prison) return { state: prev, ok: false, msg: 'Not in County.' };
  if (prev.prison.solitaryMonths > 0) return { state: prev, ok: false, msg: 'Locked in Solitary.' };
  const cdKey = `prison:hustle:${hustle}`;
  if (!canUseTurnAction(prev, cdKey, 1)) return { state: prev, ok: false, msg: 'Already ran that hustle this month.' };

  const next = cloneGameState(prev);
  const pr = next.prison!;
  const cb = ensurePodContraband(next, pr);
  recordTurnAction(next, cdKey);
  const rng = createRng(next.city.seed + next.turn * 73 + hustle.length * 29 + Math.floor(Math.random() * 999));

  if (hustle === 'laundry_barber') {
    const pay = 14 + Math.floor(rng() * 14);
    pr.commissaryBalance += pay;
    pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
    cb.hustleHeat = clamp(cb.hustleHeat + 2, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      location: 'County Pod B',
      title: 'Laundry & Lineup Side Hustle',
      body: 'Pressed creased jumpers and lined up fades after dinner tray for quiet commissary stamps.',
      deltas: [{ label: `+$${pay} comm`, tone: 'pos' }, { label: '+4 beh', tone: 'blue' }],
    });
    syncPrisonState(next);
    return { state: next, ok: true, msg: `Earned $${pay} commissary.` };
  }

  if (hustle === 'spades_book') {
    const win = rng() < 0.68;
    const delta = win ? 24 + Math.floor(rng() * 24) : -Math.min(pr.commissaryBalance, 18);
    pr.commissaryBalance = Math.max(0, pr.commissaryBalance + delta);
    cb.hustleHeat = clamp(cb.hustleHeat + 14, 0, 100);
    next.player.clout += win ? 6 : 0;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      location: 'County Dayroom',
      title: win ? 'Ran the Spades Book' : 'Spades Table Soured',
      body: win
        ? 'Took rake on four straight tables before the tower CO even looked down.'
        : 'Shorted a payout on a tie-breaker and ate the difference to keep the pod calm.',
      deltas: [
        { label: `${delta >= 0 ? '+' : ''}$${delta} comm`, tone: delta >= 0 ? 'pos' : 'neg' },
        { label: '+14 pod heat', tone: 'heat' },
      ],
    });
    syncPrisonState(next);
    return { state: next, ok: true, msg: win ? `Booked +$${delta} at the card table.` : `Lost $${Math.abs(delta)} at cards.` };
  }

  // hold_gang_pack: high reward, high shakedown heat
  const pay = pr.gangId !== 'none' ? 42 + Math.floor(rng() * 26) : 30 + Math.floor(rng() * 20);
  pr.commissaryBalance += pay;
  cb.hustleHeat = clamp(cb.hustleHeat + 26, 0, 100);
  next.player.clout += 10;
  // Often slips a free bonus pack in pocket
  if (rng() < 0.45 && getContrabandCount(cb.pocket) < 8) {
    cb.pocket.cigs = (cb.pocket.cigs ?? 0) + 1;
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    location: 'County Pod B',
    title: 'Held Gang Pack Overnight',
    body: 'Tucked a wrapped pod drop behind your mattress till morning count cleared.',
    deltas: [{ label: `+$${pay} comm`, tone: 'gold' }, { label: '+10 clout', tone: 'purple' }, { label: '+26 pod heat', tone: 'heat' }],
  });
  syncPrisonState(next);
  return { state: next, ok: true, msg: `Held pack for +$${pay} commissary (+26 heat).` };
}

export function tickPodShakedown(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<GameState['feed'][number], 'id' | 'turn' | 'month' | 'year'>) => void
): boolean {
  const pr = state.prison;
  if (!pr || pr.monthsLeft <= 0) return false;
  const cb = ensurePodContraband(state, pr);
  const pocketHeat = getPocketHeatWeight(cb);
  const hasAny = getContrabandCount(cb.pocket) > 0 || getContrabandCount(cb.stash) > 0;
  if (!hasAny && cb.hustleHeat < 20) return false;

  const isEast = pr.gangId === 'east_pod';
  const isIron = pr.gangId === 'iron_block';
  const baseRisk =
    (pocketHeat * 0.0085) +
    (cb.hustleHeat * 0.0035) +
    (getContrabandCount(cb.stash) > 0 ? 0.02 : 0) -
    (isEast ? 0.07 : 0) -
    (isIron ? 0.05 : 0);
  const risk = clamp(baseRisk, 0.02, 0.62);

  if (rng() >= risk) return false;

  // CO Shakedown hits!
  const seizedPocket = getContrabandCount(cb.pocket);
  const hadSevere = Boolean(cb.pocket.burner || cb.pocket.blade || cb.pocket.pills);
  cb.pocket = {};

  let stashHit = false;
  const stashCount = getContrabandCount(cb.stash);
  if (stashCount > 0 && (cb.hustleHeat >= 50 || rng() < 0.25)) {
    cb.stash = {};
    stashHit = true;
  }

  cb.hustleHeat = clamp(cb.hustleHeat - 35, 0, 100);
  pr.goodBehavior = clamp(pr.goodBehavior - (hadSevere || stashHit ? 22 : 12), 0, 100);
  if (hadSevere || stashHit) {
    pr.solitaryMonths = Math.max(pr.solitaryMonths, 2);
    addPrisonTime(pr, state.player, 2);
  } else if (seizedPocket > 0) {
    pr.solitaryMonths = Math.max(pr.solitaryMonths, 1);
  }

  if (seizedPocket === 0 && !stashHit) {
    addFeed({
      category: 'law',
      location: 'County Pod B',
      title: 'CO Shakedown — Stash Held!',
      body: 'Guards tossed your mattress and boots before morning chow, but your loose floorboard stayed undetected.',
      deltas: [{ label: 'stash safe', tone: 'pos' }],
    });
    return false;
  }

  addFeed({
    category: 'law',
    location: 'County Pod B',
    title: hadSevere || stashHit ? 'Busted in CO Shakedown!' : 'Pod Shakedown Sweep',
    body: stashHit
      ? `Flashlights flipped your bunk AND pried the loose floorboard. Seized all ${seizedPocket + stashCount} contraband item(s).`
      : `COs patted down the cell block and bagged ${seizedPocket} pocket item(s)${stashCount > 0 ? ' — floorboard stash stayed hidden!' : '.'}`,
    deltas: [
      { label: `-${seizedPocket + (stashHit ? stashCount : 0)} items`, tone: 'neg' },
      { label: `${pr.solitaryMonths}m solitary`, tone: 'heat' },
      ...(hadSevere || stashHit ? [{ label: '+2m sentence', tone: 'neg' as const }] : []),
    ],
  });
  return true;
}
