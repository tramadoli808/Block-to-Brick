import {
  JOBS,
  NATURAL_HAIR_COLORS,
  PRISON_GANGS,
  PRISON_JOBS,
  hairPoolForGender,
} from './data';
import { createInjury, defaultBodyState, getPerceptionBonus } from './bodyAndEncounters';
import { createWeaponInstance, getKarmaPrice } from './economy';
import { generateHeritage, nameFromHeritage } from './heritage';
import { recordDeath } from './legacy';
import { clamp, cloneGameState, createRng, pick, uid } from './utils';
import type {
  GameState,
  Gender,
  PrisonGangId,
  PrisonJobId,
  PrisonState,
  StatDelta,
} from './types';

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
  const recordPenalty = Math.min(0.2, (p.criminalRecord?.length ?? 0) * 0.04);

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

  p.arrests += 1;
  p.prisonMonths = months;
  if (!Array.isArray(p.criminalRecord)) p.criminalRecord = [];
  if (!p.criminalRecord.includes(trial.charge)) p.criminalRecord.push(trial.charge);
  next.prison = createPrisonState(months, rng, p.gender);
  next.banners.unshift({ id: uid('bn'), title: 'Sentenced', detail: `${months} months County Pod B`, tone: 'brick' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'Courtroom 4B',
    title: `Gavel Dropped — ${months} Months`,
    body: `Judge stamped ${months} months on ${trial.charge}. Orange jumpsuit issued downstairs.`,
    deltas: [{ label: `${months}m county`, tone: 'heat' }, ...(fee ? [{ label: `-$${fee}`, tone: 'neg' as const }] : [])],
  });
  return next;
}

export type PrisonActionId =
  | 'yard_gym'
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
  const next = cloneGameState(prev);
  const pr = next.prison!;
  const p = next.player;
  const rng = createRng(next.city.seed + next.turn * 61 + Math.floor(Math.random() * 999));
  const emergencyTriage = action === 'infirmary_visit' && p.hp <= 30;

  if (pr.solitaryMonths > 0 && action !== 'attempt_escape' && !emergencyTriage) {
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'Solitary Box',
      title: 'Locked in Solitary',
      body: `Steel slot stays shut for ${pr.solitaryMonths} more month(s). Advance turns, wait for emergency medical triage (HP ≤ 30), or risk a fence run.`,
      deltas: [{ label: 'restricted', tone: 'heat' }],
    });
    return next;
  }

  let title = '';
  let body = '';
  const deltas: StatDelta[] = [];
  const isSouth = pr.gangId === 'south_yard';
  const isIron = pr.gangId === 'iron_block';
  const isEast = pr.gangId === 'east_pod';

  if (action === 'yard_gym') {
    if (!p.body) p.body = defaultBodyState();
    const mGroup = pick(['chest', 'lats', 'arms', 'legs', 'core'] as const, rng);
    const stim = isSouth ? 3.4 : 2.4;
    p.body.pending[mGroup] = Number(((p.body.pending[mGroup] ?? 0) + stim).toFixed(1));
    p.body.fatigue = clamp(p.body.fatigue + 12, 0, 100);
    p.maxHp = Math.min(130, p.maxHp + 1);
    p.hp = clamp(p.hp + 4, 0, p.maxHp);
    p.clout += 4;
    p.food = clamp(p.food - 8, 0, 100);
    title = 'Pushed Iron on the Yard';
    body = `Worked ${mGroup} on dip bars in the cold drizzle${isSouth ? ' with South Yard heavyweights spotting' : ''} until guards blew the whistle.`;
    deltas.push({ label: `+${mGroup} stim`, tone: 'pos' }, { label: '+4 clout', tone: 'gold' });
  } else if (action === 'commissary_food') {
    const cost = isIron ? 11 : 15;
    if (pr.commissaryBalance < cost) return prev;
    pr.commissaryBalance -= cost;
    p.food = clamp(p.food + 35, 0, 100);
    p.stress = clamp(p.stress - 10, 0, 100);
    title = 'Commissary Ramen & Honeybuns';
    body = `Hot water cup inside the cell eased the night hunger${isIron ? ' (Iron Block discount)' : ''}.`;
    deltas.push({ label: `-$${cost} comm`, tone: 'neg' }, { label: '+35 food', tone: 'pos' });
  } else if (action === 'commissary_fresh') {
    const cost = isIron ? 8 : 12;
    if (pr.commissaryBalance < cost) return prev;
    pr.commissaryBalance -= cost;
    p.fresh = 85;
    title = 'Soap & Deodorant Pack';
    body = `Kept yourself sharp inside Pod B${isIron ? ' (Iron Block discount)' : ''}.`;
    deltas.push({ label: `-$${cost} comm`, tone: 'neg' }, { label: 'fresh 85', tone: 'blue' });
  } else if (action === 'infirmary_visit') {
    const isEmergency = p.hp <= 45;
    const fee = isEmergency ? 0 : 15;
    if (!isEmergency && pr.commissaryBalance < fee) return prev;
    pr.commissaryBalance -= fee;
    const heal = isEmergency ? 34 : 26;
    p.hp = clamp(p.hp + heal, 0, p.maxHp);
    p.bruises = Math.max(0, p.bruises - 2);
    const phys = (p.conditions ?? []).filter((c) => c.kind === 'physical');
    let treatedNames: string[] = [];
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
    const fee = p.stress >= 70 ? 0 : 10;
    if (fee > 0 && pr.commissaryBalance < fee) return prev;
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
    if (!p.injuries) p.injuries = [];
    const active = p.injuries.filter((i) => i.monthsLeft > 0);
    if (active.length === 0) return prev;
    const fee = isIron ? 16 : 20;
    if (pr.commissaryBalance < fee) return prev;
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
    if (rng() < (isIron ? 0.16 : 0.34)) {
      pr.solitaryMonths = 2;
      pr.monthsLeft += 2;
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
    pr.cellmateBond = clamp(pr.cellmateBond + 16, -100, 100);
    p.stress = clamp(p.stress - 8, 0, 100);
    if (isEast) pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
    title = `Talked With ${pr.cellmateName}`;
    body = 'Traded stories about outside neighborhoods while lights buzzed low.';
    deltas.push({ label: '+16 bond', tone: 'pos' });
  } else if (action === 'cellmate_fight') {
    const win = rng() < 0.55 + (pr.hasShank ? 0.25 : 0) + (isSouth ? 0.18 : 0);
    p.hp = clamp(p.hp - (win ? 10 : 22), 0, p.maxHp);
    if (!win && rng() < 0.4) {
      if (!p.injuries) p.injuries = [];
      const inj = createInjury('fight', rng);
      p.injuries.push(inj);
      deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
    }
    pr.cellmateBond = -60;
    p.clout += win ? 14 : 2;
    pr.solitaryMonths = win && rng() < 0.5 ? 1 : 0;
    title = win ? `Dropped ${pr.cellmateName}` : 'Brawl on Pod Floor';
    body = 'COs broke it up fast with pepper spray hanging in the air.';
    deltas.push({ label: win ? '+14 clout' : '-22 hp', tone: win ? 'gold' : 'neg' });
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Killed in a County pod brawl with ${pr.cellmateName}`;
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
      p.heat = clamp(p.heat - 20, 0, 100);
      const cw = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
      if (cw && cw.defId === 'shank' && cw.origin === 'crafted') p.carryWeaponId = null;
      p.weapons = p.weapons.filter((w) => !(w.defId === 'shank' && w.origin === 'crafted'));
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
    const escOdds = 0.26 + (pr.hasShank ? 0.08 : 0) + (isSouth ? 0.12 : 0) + (isIron ? 0.1 : 0);
    if (rng() < escOdds) {
      next.prison = null;
      p.prisonMonths = 0;
      p.wantedFugitive = true;
      p.heat = 90;
      p.clout += 35;
      next.banners.unshift({ id: uid('bn'), title: 'ESCAPED!', detail: 'Wanted fugitive across the city!', tone: 'brick' });
      title = 'Slipped the Fence!';
      body = 'Ducked inside the morning laundry truck and rolled out past the south tower. Every cruiser knows your face now.';
      deltas.push({ label: 'escaped', tone: 'gold' }, { label: 'wanted', tone: 'heat' });
    } else {
      pr.solitaryMonths = 3;
      pr.monthsLeft += 5;
      p.hp = clamp(p.hp - 18, 1, p.maxHp);
      title = 'Escape Blown!';
      body = 'Tower light caught you halfway over razor wire. Dragged straight into Solitary (+5m sentence).';
      deltas.push({ label: '+5m sentence', tone: 'neg' }, { label: '3m solitary', tone: 'heat' });
    }
  } else if (action.startsWith('job_')) {
    const jid = action.replace('job_', '') as PrisonJobId;
    pr.jobId = jid;
    const def = PRISON_JOBS.find((j) => j.id === jid);
    title = `Took ${def?.label ?? jid} Job`;
    body = `Pays +$${def?.pay ?? 20}/mo commissary & boosts good behavior.`;
    deltas.push({ label: def?.label ?? jid, tone: 'blue' });
  } else if (action.startsWith('gang_')) {
    const gid: PrisonGangId = action === 'gang_south' ? 'south_yard' : action === 'gang_iron' ? 'iron_block' : 'east_pod';
    pr.gangId = gid;
    const gDef = PRISON_GANGS.find((x) => x.id === gid);
    p.clout += 8;
    title = `Ran With ${gDef?.name ?? gid}`;
    body = gDef?.perk ?? 'Yard protection active.';
    deltas.push({ label: gDef?.name ?? gid, tone: 'purple' });
  }

  p.prisonMonths = next.prison?.monthsLeft ?? 0;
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

