import { addHealthCondition, defaultSkills } from './lifeSim';
import { getActiveSectorKey, isNpcInActiveSector, isRegionActive } from './region';
import type {
  FeedEntry,
  GameState,
  Npc,
  PendingEvent,
  PlayerAddictionState,
  PlayerState,
  PropertyRecord,
  StatDelta,
  SubstanceStatus,
  SubstanceType,
  Tile,
} from './types';
import { canUseTurnAction, clamp, cloneGameState, pick, recordTurnAction, uid } from './utils';

export const SUBSTANCE_META: Record<
  SubstanceType,
  {
    id: SubstanceType;
    label: string;
    shortLabel: string;
    depGainBase: number;
    tolGainBase: number;
    withdrawalHp: number;
    withdrawalStress: number;
    blurb: string;
  }
> = {
  alcohol: {
    id: 'alcohol',
    label: 'Liquor & Bottle Service',
    shortLabel: 'Alcohol',
    depGainBase: 9,
    tolGainBase: 10,
    withdrawalHp: 3,
    withdrawalStress: 8,
    blurb: 'Unwinds stress fast · feeds morning shakes & DUI/brawl risk',
  },
  lean: {
    id: 'lean',
    label: 'Lean & Cough Syrup',
    shortLabel: 'Lean',
    depGainBase: 15,
    tolGainBase: 14,
    withdrawalHp: 5,
    withdrawalStress: 11,
    blurb: 'Studio calm & euphoric drift · heavy gut cramps when dry',
  },
  painkillers: {
    id: 'painkillers',
    label: 'Prescription Painkillers',
    shortLabel: 'Pills',
    depGainBase: 17,
    tolGainBase: 15,
    withdrawalHp: 6,
    withdrawalStress: 12,
    blurb: 'Numbs injury ache · deep physical hook if chased daily',
  },
  weed: {
    id: 'weed',
    label: 'Loud / Heavy Smoke',
    shortLabel: 'Herb',
    depGainBase: 6,
    tolGainBase: 8,
    withdrawalHp: 0,
    withdrawalStress: 5,
    blurb: 'Lightest hook · irritability & restlessness when stopping cold',
  },
  uppers: {
    id: 'uppers',
    label: 'Street Uppers & Hard',
    shortLabel: 'Uppers',
    depGainBase: 22,
    tolGainBase: 19,
    withdrawalHp: 8,
    withdrawalStress: 15,
    blurb: 'Aggressive rush · paranoia, crash depression & severe dope sickness',
  },
};

export const ALL_SUBSTANCES: SubstanceType[] = ['alcohol', 'lean', 'painkillers', 'weed', 'uppers'];

export function defaultAddictionState(legacyTol = 0, hasCond = false): PlayerAddictionState {
  const baseScore = hasCond ? Math.max(42, Math.round(legacyTol * 0.75)) : Math.round(legacyTol * 0.5);
  return {
    substances:
      baseScore >= 18
        ? {
            painkillers: {
              tolerance: clamp(legacyTol, 0, 100),
              dependency: clamp(baseScore, 0, 100),
              daysSinceLastUse: 0,
              withdrawalActive: false,
            },
          }
        : {},
    overallDependencyScore: clamp(baseScore, 0, 100),
    soberStreakTurns: baseScore > 0 ? 0 : 1,
    interventionsCount: 0,
    hasSoberClarityPerk: false,
  };
}

export function ensureAddictionState(p: PlayerState): PlayerAddictionState {
  if (!p.addiction) {
    const hasCond = (p.conditions ?? []).some((c) => c.id === 'addiction');
    p.addiction = defaultAddictionState(p.drugTolerance ?? 0, hasCond);
  }
  if (!p.addiction.substances) p.addiction.substances = {};
  recomputeDependencyScore(p);
  return p.addiction;
}

export function recomputeDependencyScore(p: PlayerState): number {
  const ad = p.addiction;
  if (!ad) return 0;
  const entries = Object.values(ad.substances).filter((x): x is SubstanceStatus => Boolean(x && x.dependency > 0));
  if (entries.length === 0) {
    ad.overallDependencyScore = 0;
    return 0;
  }
  const peak = Math.max(...entries.map((e) => e.dependency));
  const avg = entries.reduce((sum, e) => sum + e.dependency, 0) / entries.length;
  const score = clamp(Math.round(peak * 0.72 + avg * 0.28), 0, 100);
  ad.overallDependencyScore = score;
  p.drugTolerance = Math.max(p.drugTolerance ?? 0, Math.round(Math.max(...entries.map((e) => e.tolerance))));
  return score;
}

export function recordSubstanceUse(
  state: GameState,
  substance: SubstanceType,
  opts?: { intensity?: number; sourceLabel?: string }
): { newlyHooked: boolean; brokePromise: boolean; dependencyScore: number } {
  const p = state.player;
  const ad = ensureAddictionState(p);
  const spec = SUBSTANCE_META[substance];
  const scale = clamp(opts?.intensity ?? 1, 0.4, 2.2);
  const prevEntry: SubstanceStatus = ad.substances[substance] ?? {
    tolerance: 0,
    dependency: 0,
    daysSinceLastUse: 0,
    withdrawalActive: false,
  };
  const clarityResistance = ad.hasSoberClarityPerk ? 0.75 : 1;
  const nextTol = clamp(Math.round(prevEntry.tolerance + spec.tolGainBase * scale), 0, 100);
  const nextDep = clamp(Math.round(prevEntry.dependency + spec.depGainBase * scale * clarityResistance), 0, 100);
  ad.substances[substance] = {
    tolerance: nextTol,
    dependency: nextDep,
    daysSinceLastUse: 0,
    withdrawalActive: false,
  };
  ad.soberStreakTurns = 0;
  const dependencyScore = recomputeDependencyScore(p);

  let newlyHooked = false;
  const hasCond = (p.conditions ?? []).some((c) => c.id === 'addiction');
  if (!hasCond && (nextDep >= 44 || dependencyScore >= 46)) {
    const cond = addHealthCondition(state, 'addiction');
    newlyHooked = Boolean(cond);
  }

  let brokePromise = false;
  if (ad.promisedQuitUntilTurn && state.turn <= ad.promisedQuitUntilTurn) {
    brokePromise = true;
    ad.promisedQuitUntilTurn = undefined;
    const promNpc = ad.promisedNpcId ? state.npcs.find((n) => n.id === ad.promisedNpcId && n.alive) : undefined;
    if (promNpc) {
      promNpc.bond = clamp(promNpc.bond - 24, -100, 100);
      promNpc.grudgeScore = clamp(promNpc.grudgeScore + 18, 0, 100);
      if (promNpc.grudge === 'none') promNpc.grudge = 'tension';
    }
    ad.promisedNpcId = null;
    p.stress = clamp(p.stress + 12, 0, 100);
    state.feed.unshift({
      id: uid('f'),
      turn: state.turn,
      month: state.month,
      year: state.timeline_year,
      category: 'life',
      location: opts?.sourceLabel ?? 'Late Night',
      title: 'Broke Sobriety Promise',
      body: `${promNpc ? promNpc.name : 'Your family'} caught wind of you slipping back into ${spec.shortLabel.toLowerCase()} after swearing you were done.`,
      deltas: [{ label: '-24 bond', tone: 'neg' }, { label: '+12 stress', tone: 'heat' }],
    });
  }

  return { newlyHooked, brokePromise, dependencyScore };
}

export function tickPlayerAddiction(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  const p = state.player;
  const ad = ensureAddictionState(p);

  // Active structured Rehab recovery countdown
  if ((ad.rehabMonthsLeft ?? 0) > 0) {
    ad.rehabMonthsLeft = Math.max(0, (ad.rehabMonthsLeft ?? 1) - 1);
    for (const k of ALL_SUBSTANCES) {
      const sub = ad.substances[k];
      if (!sub) continue;
      sub.dependency = clamp(sub.dependency - 36, 0, 100);
      sub.tolerance = clamp(sub.tolerance - 28, 0, 100);
      sub.withdrawalActive = false;
      sub.daysSinceLastUse += 30;
    }
    p.stress = clamp(p.stress - 18, 0, 100);
    p.hp = clamp(p.hp + 10, 1, p.maxHp);
    recomputeDependencyScore(p);

    if (ad.rehabMonthsLeft === 0) {
      ad.rehabKind = undefined;
      ad.hasSoberClarityPerk = true;
      ad.soberStreakTurns = Math.max(1, ad.soberStreakTurns + 1);
      p.conditions = (p.conditions ?? []).filter((c) => c.id !== 'addiction');
      p.drugTolerance = clamp(Math.round((p.drugTolerance ?? 0) * 0.25), 0, 100);
      state.banners.unshift({
        id: uid('bn'),
        title: 'Clean & Sober Clarity',
        detail: 'Completed recovery. Earned Sober Clarity (+willpower & family trust).',
        tone: 'emerald',
      });
      addFeed({
        category: 'life',
        location: 'Recovery Center',
        title: 'Graduated Clean Recovery',
        body: 'Walked out steady-handed with the Sober Clarity mindset—cravings and tolerance cut sharply.',
        deltas: [{ label: 'Sober Clarity', tone: 'pos' }, { label: '-18 stress', tone: 'pos' }],
      });
    }
    return;
  }

  let anyWithdrawal = false;
  let totalHpLoss = 0;
  let totalStressGain = 0;
  let maxDep = 0;
  let usedThisMonth = false;

  for (const k of ALL_SUBSTANCES) {
    const sub = ad.substances[k];
    if (!sub || sub.dependency <= 0) continue;
    const spec = SUBSTANCE_META[k];
    if (sub.daysSinceLastUse === 0) {
      usedThisMonth = true;
      sub.daysSinceLastUse = 15;
      sub.withdrawalActive = false;
    } else {
      sub.daysSinceLastUse += 30;
      // Clean decay over months without use
      sub.tolerance = clamp(sub.tolerance - 8, 0, 100);
      sub.dependency = clamp(sub.dependency - (sub.dependency >= 60 ? 6 : 9), 0, 100);
      if (sub.dependency >= 32) {
        sub.withdrawalActive = true;
        anyWithdrawal = true;
        totalHpLoss += spec.withdrawalHp;
        totalStressGain += spec.withdrawalStress;
      } else {
        sub.withdrawalActive = false;
      }
    }
    if (sub.dependency > maxDep) maxDep = sub.dependency;
  }

  const score = recomputeDependencyScore(p);

  if (!usedThisMonth && score <= 12) {
    ad.soberStreakTurns += 1;
    if (score === 0 && (p.conditions ?? []).some((c) => c.id === 'addiction')) {
      p.conditions = (p.conditions ?? []).filter((c) => c.id !== 'addiction');
    }
  } else if (!usedThisMonth) {
    ad.soberStreakTurns += 1;
  }

  if (anyWithdrawal && !p.dead) {
    const hpHit = Math.min(totalHpLoss, 12);
    const stressHit = Math.min(totalStressGain, 18);
    p.hp = clamp(p.hp - hpHit, 1, p.maxHp);
    p.stress = clamp(p.stress + stressHit, 0, 100);
    if (rng() < 0.55) {
      addFeed({
        category: 'life',
        location: 'Morning Cold Sweats',
        title: 'Withdrawal Shakes & Cravings',
        body: 'Hands shaking and head pounding from going dry too fast. Detoxing or tapering helps steady you out.',
        deltas: [
          ...(hpHit > 0 ? [{ label: `-${hpHit} hp`, tone: 'neg' as const }] : []),
          { label: `+${stressHit} stress`, tone: 'heat' },
        ],
      });
    }
  }
}

export function startDetoxOrRehab(
  prev: GameState,
  kind: 'church' | 'clinic'
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison && kind === 'clinic') {
    return { ok: false, msg: 'Private clinic passes require release from County.', state: prev };
  }
  if (!canUseTurnAction(prev, 'body:detox', 1)) {
    return { ok: false, msg: 'Already attended a recovery session this month.', state: prev };
  }
  const next = cloneGameState(prev);
  const p = next.player;
  const ad = ensureAddictionState(p);
  if ((ad.rehabMonthsLeft ?? 0) > 0) {
    return { ok: false, msg: `Already in recovery (${ad.rehabMonthsLeft}m left).`, state: prev };
  }

  const cost = kind === 'clinic' ? 2500 : 0;
  if (cost > 0 && p.cash + p.bank < cost) {
    return { ok: false, msg: `Private rehab intake costs $${cost.toLocaleString()}.`, state: prev };
  }

  recordTurnAction(next, 'body:detox');
  if (cost > 0) {
    const fromBank = Math.min(p.bank, cost);
    p.bank -= fromBank;
    p.cash -= cost - fromBank;
  }

  if (kind === 'clinic') {
    ad.rehabMonthsLeft = 2;
    ad.rehabKind = 'clinic';
    ad.soberStreakTurns = Math.max(1, ad.soberStreakTurns);
    p.stress = clamp(p.stress - 22, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: 'Cedarbrook Recovery Clinic',
      title: 'Checked Into Private Rehab ($2,500)',
      body: 'Locked into a 2-month structured detox and counseling program.',
      deltas: [{ label: '-$2,500', tone: 'neg' }, { label: '-22 stress', tone: 'pos' }],
    });
    return { ok: true, msg: 'Checked into 2-month Private Rehab.', state: next };
  }

  // Free Church / Community Detox
  for (const k of ALL_SUBSTANCES) {
    const sub = ad.substances[k];
    if (!sub) continue;
    sub.dependency = clamp(sub.dependency - 28, 0, 100);
    sub.tolerance = clamp(sub.tolerance - 20, 0, 100);
    sub.withdrawalActive = false;
  }
  recomputeDependencyScore(p);
  p.karma = clamp((p.karma ?? 0) + 6, 0, 100);
  p.stress = clamp(p.stress - 12, 0, 100);
  if (ad.overallDependencyScore <= 18) {
    p.conditions = (p.conditions ?? []).filter((c) => c.id !== 'addiction');
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Community Basement Circle',
    title: 'Church Basement Detox Session',
    body: 'Sat in folding chairs with coffee and neighbors who made it out. Cravings dialed down sharply.',
    deltas: [{ label: '-28 dependency', tone: 'pos' }, { label: '+6 karma', tone: 'pos' }],
  });
  return { ok: true, msg: 'Completed Church Detox session (-28 dependency).', state: next };
}

export function pickInterventionSpeaker(state: GameState): { npc: Npc; relationKind: 'parent' | 'partner' | 'homie' | 'family' } | null {
  const living = state.npcs.filter((n) => n.alive && !n.inPrison && !n.cutOff);
  if (living.length === 0) return null;

  const partner = state.player.partnerNpcId
    ? living.find((n) => n.id === state.player.partnerNpcId)
    : living.find((n) => n.married || n.engaged);
  if (partner && partner.bond >= 10) return { npc: partner, relationKind: 'partner' };

  const parent = living.find(
    (n) => n.id === state.player.bioMotherId || n.id === state.player.bioFatherId || /^(Mom|Mother|Mama|Dad|Father|Pops)\b/i.test(n.role)
  );
  if (parent) return { npc: parent, relationKind: 'parent' };

  const fam = living
    .filter((n) => n.group === 'family')
    .sort((a, b) => b.bond - a.bond)[0];
  if (fam) return { npc: fam, relationKind: 'family' };

  const homie = living
    .filter((n) => n.group === 'homie' && n.bond >= 35)
    .sort((a, b) => b.bond - a.bond)[0];
  if (homie) return { npc: homie, relationKind: 'homie' };

  return null;
}

export function maybeRollInterventionEvent(state: GameState, rng: () => number): PendingEvent | null {
  if (state.prison || state.pendingEvent || state.pendingTrial || state.player.dead) return null;
  const p = state.player;
  const ad = ensureAddictionState(p);
  if ((ad.rehabMonthsLeft ?? 0) > 0) return null;
  if ((ad.lastInterventionTurn ?? -99) >= state.turn - 4) return null;

  const peakSub = ALL_SUBSTANCES.map((k) => ({ k, dep: ad.substances[k]?.dependency ?? 0 })).sort((a, b) => b.dep - a.dep)[0];
  if (ad.overallDependencyScore < 52 && (peakSub?.dep ?? 0) < 58) return null;
  if (rng() > 0.58) return null;

  const speaker = pickInterventionSpeaker(state);
  if (!speaker) return null;

  const { npc, relationKind } = speaker;
  const subLabel = peakSub && peakSub.dep > 0 ? SUBSTANCE_META[peakSub.k].shortLabel.toLowerCase() : 'pills and bottles';

  const bodyByRel: Record<typeof relationKind, { title: string; location: string; body: string; quote: string }> = {
    parent: {
      title: `${npc.name} Knocks on Your Door`,
      location: 'Kitchen Table',
      body: `${npc.name} sits across from you holding unpaid receipts and an empty ${subLabel} cup, eyes red from crying all morning.`,
      quote: 'Look at your hands shaking. Please let us take you to get clean before I get a call from the coroner.',
    },
    partner: {
      title: `${npc.name} Gives You an Ultimatum`,
      location: 'Living Room',
      body: `Two packed duffle bags sit by the front door while ${npc.name} confronts you about the hidden ${subLabel} stash.`,
      quote: 'Check into rehab or church detox today, or I am walking out that door and not looking back.',
    },
    family: {
      title: `${npc.name} Stages a Living-Room Intervention`,
      location: 'Family Porch',
      body: `${npc.name} pulled half the block family together on the porch because word got around about how bad your ${subLabel} spiral got.`,
      quote: 'We ain’t burying you over pride. Take the help right now.',
    },
    homie: {
      title: `${npc.name} Pulls You Aside`,
      location: 'Parked Whip',
      body: `${npc.name} takes the keys out of the ignition after finding you nodded off slumped in the passenger seat.`,
      quote: 'You’re slipping bad, fam. Ops circling and you can barely hold your head up. Clean it up before you get us smoked.',
    },
  };

  const scene = bodyByRel[relationKind];
  const canAffordPrivate = p.cash + p.bank >= 1800;

  return {
    id: `evt_addiction_intervention_${state.turn}`,
    templateId: 'evt_addiction_intervention',
    title: scene.title,
    location: scene.location,
    category: 'life',
    body: scene.body,
    quote: scene.quote,
    speakerNpcId: npc.id,
    speakerName: npc.name,
    choices: [
      {
        id: 'rehab',
        label: canAffordPrivate ? 'Accept Help & Enter Rehab ($1,800)' : 'Accept Help & Church Detox (Free)',
        preview: canAffordPrivate ? '-$1,800 · 2m rehab · +24 bond' : 'Free detox · -32 dep · +20 bond',
        risk: 'low',
      },
      {
        id: 'bluff',
        label: 'Swear You Will Quit on Your Own',
        preview: 'Buys 5m grace · relapse breaks trust',
        risk: 'med',
      },
      {
        id: 'lash_out',
        label: 'Snap & Storm Out the Door',
        preview: '-32 bond · spouse/family fallout',
        risk: 'high',
      },
      {
        id: 'steal',
        label: 'Wait & Pawn Their Jewelry/Cash',
        preview: '+$240 cash · -48 bond · -18 karma',
        risk: 'high',
      },
    ],
  };
}

export function resolveInterventionChoice(
  next: GameState,
  evt: PendingEvent,
  choiceId: string,
  rng: () => number,
  deltas: StatDelta[]
): string | null {
  if (evt.templateId !== 'evt_addiction_intervention') return null;
  const p = next.player;
  const ad = ensureAddictionState(p);
  ad.lastInterventionTurn = next.turn;
  ad.interventionsCount = (ad.interventionsCount ?? 0) + 1;
  const npc = evt.speakerNpcId ? next.npcs.find((n) => n.id === evt.speakerNpcId) : undefined;

  if (choiceId === 'rehab') {
    const canAffordPrivate = p.cash + p.bank >= 1800;
    if (canAffordPrivate) {
      const fromBank = Math.min(p.bank, 1800);
      p.bank -= fromBank;
      p.cash -= 1800 - fromBank;
      ad.rehabMonthsLeft = 2;
      ad.rehabKind = 'clinic';
      p.stress = clamp(p.stress - 22, 0, 100);
      if (npc) npc.bond = clamp(npc.bond + 24, -100, 100);
      deltas.push({ label: '-$1,800', tone: 'neg' }, { label: '+24 bond', tone: 'pos' }, { label: '2m rehab', tone: 'blue' });
      return `Hugged ${npc?.name ?? 'them'} at the intake desk and signed into a 2-month recovery program.`;
    }
    for (const k of ALL_SUBSTANCES) {
      const s = ad.substances[k];
      if (!s) continue;
      s.dependency = clamp(s.dependency - 32, 0, 100);
      s.tolerance = clamp(s.tolerance - 24, 0, 100);
      s.withdrawalActive = false;
    }
    recomputeDependencyScore(p);
    p.karma = clamp((p.karma ?? 0) + 8, 0, 100);
    p.stress = clamp(p.stress - 14, 0, 100);
    if (npc) npc.bond = clamp(npc.bond + 20, -100, 100);
    deltas.push({ label: '+20 bond', tone: 'pos' }, { label: '-32 dep', tone: 'pos' }, { label: '+8 karma', tone: 'pos' });
    return `${npc?.name ?? 'They'} drove you straight to the church basement recovery group and stayed on the front bench all night.`;
  }

  if (choiceId === 'bluff') {
    ad.promisedQuitUntilTurn = next.turn + 5;
    ad.promisedNpcId = npc?.id ?? null;
    p.stress = clamp(p.stress + 6, 0, 100);
    if (npc) npc.bond = clamp(npc.bond - 4, -100, 100);
    deltas.push({ label: '5m promise', tone: 'neutral' }, { label: '+6 stress', tone: 'heat' });
    return `Looked ${npc?.name ?? 'them'} dead in the eye and swore off everything for five months—knowing one slip shatters trust.`;
  }

  if (choiceId === 'steal') {
    p.cash += 240;
    p.karma = clamp((p.karma ?? 0) - 18, 0, 100);
    p.stress = clamp(p.stress + 16, 0, 100);
    if (npc) {
      npc.bond = clamp(npc.bond - 48, -100, 100);
      npc.grudgeScore = clamp(npc.grudgeScore + 35, 0, 100);
      npc.grudge = 'beef';
      if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
    }
    deltas.push({ label: '+$240', tone: 'gold' }, { label: '-48 bond', tone: 'neg' }, { label: '-18 karma', tone: 'neg' });
    return `Grabbed folded billfolds and jewelry off the dresser while ${npc?.name ?? 'they'} stepped into the kitchen and ghosted down the block.`;
  }

  // lash_out
  p.stress = clamp(p.stress + 14, 0, 100);
  if (npc) {
    npc.bond = clamp(npc.bond - 32, -100, 100);
    npc.grudgeScore = clamp(npc.grudgeScore + 22, 0, 100);
    if (npc.grudge === 'none') npc.grudge = 'tension';
    if (p.partnerNpcId === npc.id && (npc.bond < 15 || rng() < 0.65)) {
      p.partnerNpcId = null;
      npc.engaged = false;
      deltas.push({ label: 'Split Up', tone: 'neg' });
    }
  }
  deltas.push({ label: '-32 bond', tone: 'neg' }, { label: '+14 stress', tone: 'heat' });
  return `Slammed the front door in ${npc?.name ?? 'their'} face and left the whole room dead silent.`;
}

// ============================================================================
// Nightlife Patron Actions, Front Laundering & Vice Risks
// ============================================================================

export type NightlifePatronActionId =
  | 'vip_lap'
  | 'make_it_rain'
  | 'bottle_service'
  | 'dance_floor'
  | 'network_promoters'
  | 'lean_cup_vip';

export function performClubPatronAction(
  prev: GameState,
  action: NightlifePatronActionId,
  tileId: string
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'No club nights from County.', state: prev };
  const tile = prev.tiles.find((t) => t.id === tileId);
  if (!tile || (tile.landmark !== 'strip_club' && tile.landmark !== 'nightclub' && tile.poiType !== 'strip_club' && tile.poiType !== 'nightclub')) {
    return { ok: false, msg: 'Stand outside a Strip Club or Nightclub first.', state: prev };
  }
  const onBlock =
    Math.abs(prev.player.tileCol - tile.col) <= 1 &&
    Math.abs(prev.player.tileRow - tile.row) <= 1;
  if (!onBlock) {
    return { ok: false, msg: `Walk to ${tile.label} first.`, state: prev };
  }
  if (!canUseTurnAction(prev, 'nightlife:patron', 2)) {
    return { ok: false, msg: 'Already hit two club nights this month.', state: prev };
  }

  const costMap: Record<NightlifePatronActionId, number> = {
    dance_floor: 25,
    vip_lap: 85,
    bottle_service: 210,
    make_it_rain: 260,
    network_promoters: 95,
    lean_cup_vip: 140,
  };
  const cost = costMap[action];
  if (prev.player.cash < cost) {
    return { ok: false, msg: `Need $${cost} pocket cash at the door.`, state: prev };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'nightlife:patron');
  const p = next.player;
  if (!p.skills) p.skills = defaultSkills();
  p.cash -= cost;
  const rng = (() => {
    let s = ((next.turn + 1) * 1664525 + next.city.seed + tile.col * 31 + tile.row * 17) >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();

  let title = `${tile.label}`;
  let body = '';
  let toast = '';
  const deltas: StatDelta[] = [{ label: `-$${cost}`, tone: 'neg' }];

  if (action === 'vip_lap') {
    p.stress = clamp(p.stress - 28, 0, 100);
    p.clout += 6;
    recordSubstanceUse(next, 'alcohol', { intensity: 0.7, sourceLabel: tile.label });
    title = `VIP Room at ${tile.label}`;
    body = 'Velvet curtains, neon lights, and champagne service melted a whole month of street pressure off your shoulders.';
    toast = `VIP Lounge (-28 stress, +6 clout)`;
    deltas.push({ label: '-28 stress', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
  } else if (action === 'make_it_rain') {
    p.stress = clamp(p.stress - 22, 0, 100);
    p.clout += 14;
    p.fresh = clamp(p.fresh + 6, 0, 100);
    recordSubstanceUse(next, 'alcohol', { intensity: 0.9, sourceLabel: tile.label });
    title = `Threw Stacks at ${tile.label}`;
    body = `Fanned fresh twenties across the main stage at ${tile.label} while the DJ yelled your name over the speakers.`;
    toast = `Made it rain (+14 clout, -22 stress)`;
    deltas.push({ label: '+14 clout', tone: 'gold' }, { label: '-22 stress', tone: 'pos' });
  } else if (action === 'bottle_service') {
    p.stress = clamp(p.stress - 30, 0, 100);
    p.clout += 12;
    for (const rel of p.musicReleases ?? []) {
      if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 6, 0, 100);
    }
    recordSubstanceUse(next, 'alcohol', { intensity: 1.25, sourceLabel: tile.label });
    title = `VIP Booth & Bottles at ${tile.label}`;
    body = 'Sparklers hit the booth with top-shelf bottles—everyone in the building clocked who paid for the section.';
    toast = `Bottle Service (+12 clout, -30 stress)`;
    deltas.push({ label: '+12 clout', tone: 'gold' }, { label: '-30 stress', tone: 'pos' });
  } else if (action === 'lean_cup_vip') {
    p.stress = clamp(p.stress - 34, 0, 100);
    p.clout += 8;
    p.skills.music = clamp((p.skills.music ?? 8) + 2, 0, 100);
    recordSubstanceUse(next, 'lean', { intensity: 1.2, sourceLabel: tile.label });
    title = `Double Cup in VIP (${tile.label})`;
    body = 'Poured purple syrup into crushed ice in the back booth while beats bumped overhead.';
    toast = `VIP Double Cup (-34 stress, +2 music)`;
    deltas.push({ label: '-34 stress', tone: 'pos' }, { label: '+2 music', tone: 'purple' });
  } else if (action === 'network_promoters') {
    p.clout += 9;
    p.skills.music = clamp((p.skills.music ?? 8) + 2, 0, 100);
    p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
    p.stress = clamp(p.stress - 12, 0, 100);
    for (const rel of p.musicReleases ?? []) {
      if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 9, 0, 100);
    }
    title = `DJ & Promoter Link-Up at ${tile.label}`;
    body = 'Worked the booth and green room trading numbers with club promoters, hosts, and A&R scouts.';
    toast = `Networked (+9 clout, +2 biz, +2 music)`;
    deltas.push({ label: '+9 clout', tone: 'gold' }, { label: '+2 biz/+2 mus', tone: 'blue' });
  } else {
    p.stress = clamp(p.stress - 18, 0, 100);
    p.clout += 4;
    recordSubstanceUse(next, 'alcohol', { intensity: 0.45, sourceLabel: tile.label });
    title = `Hit the Floor at ${tile.label}`;
    body = 'Stepped into heavy sub-bass and strobe smoke till 2 AM.';
    toast = `Dance floor (-18 stress, +4 clout)`;
    deltas.push({ label: '-18 stress', tone: 'pos' }, { label: '+4 clout', tone: 'gold' });
  }

  // Authentic nightlife hazards (lowered if player owns this front or has high street skill)
  const ownedProp = next.properties.find((pr) => pr.tileId === tile.id && (pr.sectorKey ?? 'C') === getActiveSectorKey(next));
  const secBoost = ownedProp ? (ownedProp.bouncerNpcId ? 0.55 : 0.75) : 1;
  const roll = rng();
  if (roll < 0.14 * secBoost) {
    // Parking-lot / bottle-section brawl
    const hpHit = 8 + Math.floor(rng() * 8);
    p.hp = clamp(p.hp - hpHit, 5, p.maxHp);
    p.heat = clamp(p.heat + 7, 0, 100);
    body += ` Someone stepped on kicks near exit doors—swung in a quick parking-lot scuffle (-${hpHit} HP, +7 heat).`;
    deltas.push({ label: `-${hpHit} hp`, tone: 'neg' }, { label: '+7 heat', tone: 'heat' });
  } else if (roll < 0.25 * secBoost && p.cash > 40) {
    // Pickpocket in packed crowd
    const stolen = Math.min(p.cash, 35 + Math.floor(rng() * 65));
    p.cash -= stolen;
    body += ` A slick hand dipped your jacket pocket near the bar (-$${stolen}).`;
    deltas.push({ label: `-$${stolen} stolen`, tone: 'neg' });
  } else if (roll < 0.34 * secBoost && p.heat >= 30) {
    // Undercover Vice Sting / ID sweep
    p.heat = clamp(p.heat + 10, 0, 100);
    p.stress = clamp(p.stress + 9, 0, 100);
    body += ' Undercover Vice plainclothes flashed badges by the coat check and logged faces (+10 heat).';
    deltas.push({ label: '+10 heat', tone: 'heat' });
  }

  next.feed.unshift({
    id: uid('nf'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
    location: tile.label,
    title,
    body,
    deltas,
  });

  return { ok: true, msg: toast, state: next };
}

export function getNightlifeFrontMetrics(state: GameState, pr: PropertyRecord, tile?: Tile) {
  const landmark = tile?.poiType ?? tile?.landmark;
  const frontType: 'strip_club' | 'nightclub' | 'standard' =
    pr.frontType ?? (landmark === 'strip_club' ? 'strip_club' : landmark === 'nightclub' ? 'nightclub' : 'standard');
  const washRatePct = clamp(pr.washRatePct ?? (frontType === 'standard' ? 35 : 40), 15, 85);
  const bouncer = pr.bouncerNpcId ? state.npcs.find((n) => n.id === pr.bouncerNpcId && n.alive && !n.inPrison) : undefined;
  const baseCap = frontType === 'nightclub' ? 950 : frontType === 'strip_club' ? 780 : 320;
  const biz = state.player.skills?.business ?? 8;
  const upgMult = 1 + pr.upgradeLevel * 0.35;
  const rateMult = washRatePct / 45;
  const washCap = Math.round((baseCap + biz * 9) * upgMult * rateMult);
  const viceRisk = clamp(pr.viceAuditRisk ?? 0, 0, 100);
  const securityRating = Math.min(5, 1 + pr.upgradeLevel + (bouncer ? 2 : 0));
  return { frontType, washRatePct, washCap, viceRisk, bouncer, securityRating };
}

export function updateNightlifeFrontSettings(
  prev: GameState,
  tileId: string,
  opts: { washRatePct?: number; bouncerNpcId?: string | null }
): { ok: boolean; msg: string; state: GameState } {
  const activeKey = getActiveSectorKey(prev);
  const pr = prev.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === activeKey);
  if (!pr || !pr.isFront) return { ok: false, msg: 'Open Business Front first.', state: prev };
  const next = cloneGameState(prev);
  const nPr = next.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === activeKey)!;
  if (opts.washRatePct !== undefined) {
    nPr.washRatePct = clamp(Math.round(opts.washRatePct), 15, 85);
  }
  if (opts.bouncerNpcId !== undefined) {
    nPr.bouncerNpcId = opts.bouncerNpcId;
  }
  return { ok: true, msg: `Updated ${nPr.label} front settings.`, state: next };
}

export function tickNightlifeFrontsMonthly(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  const p = state.player;
  for (const pr of state.properties) {
    if (!pr.isFront) continue;
    const tile = state.tiles.find((t) => t.id === pr.tileId);
    const ft = pr.frontType ?? (tile?.poiType === 'strip_club' ? 'strip_club' : tile?.poiType === 'nightclub' ? 'nightclub' : 'standard');
    if (ft !== 'strip_club' && ft !== 'nightclub') continue;
    pr.frontType = ft;

    const rate = clamp(pr.washRatePct ?? 40, 15, 85);
    const hasBouncer = Boolean(pr.bouncerNpcId && state.npcs.some((n) => n.id === pr.bouncerNpcId && n.alive && !n.inPrison));
    const law = p.skills?.law ?? 5;
    const biz = p.skills?.business ?? 8;

    // Gentle natural cooldown on conservative wash rates; creep on aggressive (>50%)
    const deltaRisk = rate > 50 ? Math.round((rate - 48) * 0.45 - law * 0.08) : -Math.max(3, Math.round(6 + biz * 0.06));
    pr.viceAuditRisk = clamp((pr.viceAuditRisk ?? 0) + deltaRisk, 0, 100);

    // Nightlife door bonus cash when active
    if (!pr.damagedMonths) {
      const doorTake = Math.round((ft === 'nightclub' ? 190 : 155) * (1 + pr.upgradeLevel * 0.25) * (hasBouncer ? 1.15 : 1));
      p.bank += doorTake;
    }

    // Vice / IRS Audit Roll if risk > 55%
    const auditChance = pr.viceAuditRisk >= 75 ? 0.38 : pr.viceAuditRisk >= 55 ? 0.16 : 0;
    if (auditChance > 0 && rng() < auditChance && !state.prison) {
      const fine = Math.min(p.bank + p.cash, Math.round(450 + pr.viceAuditRisk * 8));
      const fromBank = Math.min(p.bank, fine);
      p.bank -= fromBank;
      p.cash -= fine - fromBank;
      p.heat = clamp(p.heat + 12, 0, 100);
      pr.viceAuditRisk = clamp(pr.viceAuditRisk - 42, 0, 100);
      pr.damagedMonths = Math.max(pr.damagedMonths ?? 0, 1);
      pr.damageReason = 'Vice & Liquor Board Audit Freeze';
      addFeed({
        category: 'law',
        location: pr.label,
        title: `Vice & IRS Audit at ${pr.label}`,
        body: `Inspectors flagged oversized register deposits (${rate}% wash setting). Paid $${fine} compliance fine and shuttered doors for 1 month.`,
        deltas: [{ label: `-$${fine}`, tone: 'neg' }, { label: '+12 heat', tone: 'heat' }],
      });
    } else if (!hasBouncer && rng() < 0.08 && p.cash > 120) {
      // Unbounced till snatch
      const loss = Math.min(p.cash, 140);
      p.cash -= loss;
      addFeed({
        category: 'conflict',
        location: pr.label,
        title: `Door Brawl & Till Snatch at ${pr.label}`,
        body: `No head bouncer on the velvet rope—rowdy patrons busted a bar register (-$${loss}). Assign a crew bouncer from Front Controls.`,
        deltas: [{ label: `-$${loss}`, tone: 'neg' }],
      });
    }
  }
}

export function isClubTile(tile: Tile | undefined | null): boolean {
  if (!tile) return false;
  return (
    tile.poiType === 'strip_club' ||
    tile.poiType === 'nightclub' ||
    tile.landmark === 'strip_club' ||
    tile.landmark === 'nightclub'
  );
}

export function findAvailableBouncers(state: GameState): Npc[] {
  return state.npcs.filter(
    (n) =>
      n.alive &&
      !n.inPrison &&
      !n.cutOff &&
      n.age >= 18 &&
      isNpcInActiveSector(state, n) &&
      (n.group === 'crew' || n.group === 'homie' || /bouncer|security|enforcer/i.test(n.role))
  );
}
