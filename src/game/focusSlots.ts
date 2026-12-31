import { defaultSkills } from './lifeSim';
import type {
  FeedEntry,
  FocusHabitId,
  FocusHabitProgress,
  GameState,
  MilestoneBanner,
  PlayerFocusState,
  StatDelta,
} from './types';
import { clamp, uid } from './utils';

export const MAX_FOCUS_SLOTS = 4;

export type FocusTierId = 'warming' | 'locked' | 'second_nature' | 'mastered';

export interface FocusTierInfo {
  id: FocusTierId;
  label: string;
  gainMult: number;
  costMult: number;
  minStreak: number;
}

export interface FocusHabitMeta {
  id: FocusHabitId;
  label: string;
  prisonLabel: string;
  shortGain: string;
  shortCost: string;
  perkLabel: string;
  jailCompatible: boolean;
  accent: string;
}

export const FOCUS_HABITS: FocusHabitMeta[] = [
  {
    id: 'street_smarts',
    label: 'Street Smarts',
    prisonLabel: 'Pod Politics',
    shortGain: '+2 street · +1 clout',
    shortCost: '+3 stress · +2 heat',
    perkLabel: '+$35/mo street cut',
    jailCompatible: true,
    accent: '#d6a754',
  },
  {
    id: 'tech_grind',
    label: 'Tech Grind',
    prisonLabel: 'Tech Grind',
    shortGain: '+2 tech · gig chance',
    shortCost: '+3 stress',
    perkLabel: '+20% tech hustle take',
    jailCompatible: false,
    accent: '#6fa2d4',
  },
  {
    id: 'business_study',
    label: 'Business Study',
    prisonLabel: 'Business Study',
    shortGain: '+2 business',
    shortCost: '-$15 materials',
    perkLabel: '+$25/prop passive bonus',
    jailCompatible: false,
    accent: '#4fb477',
  },
  {
    id: 'studio_sessions',
    label: 'Studio Sessions',
    prisonLabel: 'Studio Sessions',
    shortGain: '+2 music · cypher floor',
    shortCost: '-$20 booth time',
    perkLabel: '+25% studio payouts',
    jailCompatible: false,
    accent: '#b79ee6',
  },
  {
    id: 'law_reading',
    label: 'Law Reading',
    prisonLabel: 'Law Library',
    shortGain: '+2 law · +1 karma',
    shortCost: '+2 stress',
    perkLabel: '-18% bail · -10% evidence',
    jailCompatible: true,
    accent: '#7eaad4',
  },
  {
    id: 'conditioning',
    label: 'Conditioning',
    prisonLabel: 'Yard Lift',
    shortGain: '+2 max HP · +6 HP',
    shortCost: '-8 food · +2 stress',
    perkLabel: '-18% fight damage',
    jailCompatible: true,
    accent: '#e08282',
  },
  {
    id: 'mind_rest',
    label: 'Mind & Rest',
    prisonLabel: 'Cell Breathwork',
    shortGain: '-12 stress · -2 heat',
    shortCost: 'Waives 4-slot overload',
    perkLabel: '-6 extra calm/mo',
    jailCompatible: true,
    accent: '#5bc0be',
  },
  {
    id: 'side_hustle',
    label: 'Side Hustle',
    prisonLabel: 'Commissary Flip',
    shortGain: '+$65–130 cash',
    shortCost: '+6 stress · +4 heat',
    perkLabel: '+20% take · less heat',
    jailCompatible: true,
    accent: '#d6a754',
  },
  {
    id: 'networking',
    label: 'Networking',
    prisonLabel: 'Yard Ties',
    shortGain: '+bond w/ close contacts',
    shortCost: '-$12 coffee/favors',
    perkLabel: 'No cold drift · +clout',
    jailCompatible: true,
    accent: '#4fb477',
  },
  {
    id: 'heist_prep',
    label: 'Heist Prep',
    prisonLabel: 'Heist Prep',
    shortGain: '+1 street · +1 tech',
    shortCost: '+4 stress · +3 heat',
    perkLabel: '+15% robbery/burglary haul',
    jailCompatible: false,
    accent: '#d96363',
  },
];

export const FOCUS_HABIT_MAP: Record<FocusHabitId, FocusHabitMeta> = Object.fromEntries(
  FOCUS_HABITS.map((h) => [h.id, h])
) as Record<FocusHabitId, FocusHabitMeta>;

export function defaultFocusState(): PlayerFocusState {
  return {
    slots: [null, null, null, null],
    progress: {},
    totalGrindMonths: 0,
  };
}

export function ensureFocusState(state: GameState): PlayerFocusState {
  const raw = state.player.focus;
  if (!raw) return defaultFocusState();
  const slots: Array<FocusHabitId | null> = [null, null, null, null];
  const seen = new Set<FocusHabitId>();
  for (let i = 0; i < MAX_FOCUS_SLOTS; i++) {
    const id = raw.slots?.[i] ?? null;
    if (id && FOCUS_HABIT_MAP[id] && !seen.has(id)) {
      slots[i] = id;
      seen.add(id);
    }
  }
  return {
    slots,
    progress: raw.progress ? { ...raw.progress } : {},
    totalGrindMonths: raw.totalGrindMonths ?? 0,
  };
}

export function getFocusTier(streak: number): FocusTierInfo {
  if (streak >= 12) {
    return { id: 'mastered', label: 'Mastered', gainMult: 1.5, costMult: 0.5, minStreak: 12 };
  }
  if (streak >= 6) {
    return { id: 'second_nature', label: '2nd Nature', gainMult: 1.5, costMult: 0.5, minStreak: 6 };
  }
  if (streak >= 3) {
    return { id: 'locked', label: 'Locked In', gainMult: 1.25, costMult: 1, minStreak: 3 };
  }
  return { id: 'warming', label: 'Warming', gainMult: 1, costMult: 1, minStreak: 0 };
}

export function getHabitProgress(state: GameState, id: FocusHabitId): FocusHabitProgress {
  const f = ensureFocusState(state);
  const p = f.progress[id];
  return p ? { ...p } : { streak: 0, totalMonths: 0, bestStreak: 0 };
}

export function hasActiveFocus(state: GameState, id: FocusHabitId): boolean {
  const f = ensureFocusState(state);
  if (state.prison && !FOCUS_HABIT_MAP[id].jailCompatible) return false;
  return f.slots.includes(id);
}

export function hasMasteredFocus(state: GameState, id: FocusHabitId): boolean {
  if (!hasActiveFocus(state, id)) return false;
  return getHabitProgress(state, id).streak >= 12;
}

export function getFocusLoadLabel(activeCount: number, hasRest: boolean): { label: string; overloaded: boolean } {
  if (activeCount >= 4 && !hasRest) return { label: 'Overloaded (+5 stress)', overloaded: true };
  if (activeCount >= 4) return { label: 'Balanced (Rest Waiver)', overloaded: false };
  if (activeCount === 3) return { label: 'Focused', overloaded: false };
  return { label: 'Balanced', overloaded: false };
}

export function getTopMasteredHabit(state: GameState): { meta: FocusHabitMeta; progress: FocusHabitProgress } | null {
  const f = ensureFocusState(state);
  let best: { meta: FocusHabitMeta; progress: FocusHabitProgress } | null = null;
  for (const h of FOCUS_HABITS) {
    const prog = f.progress[h.id];
    if (!prog || prog.totalMonths <= 0) continue;
    if (!best || prog.bestStreak > best.progress.bestStreak || (prog.bestStreak === best.progress.bestStreak && prog.totalMonths > best.progress.totalMonths)) {
      best = { meta: h, progress: prog };
    }
  }
  return best;
}

/** Perk helpers wired into real gameplay math */
export const getFocusTechBonus = (state: GameState): number => (hasMasteredFocus(state, 'tech_grind') ? 1.2 : 1);
export const getFocusStudioMult = (state: GameState): number => (hasMasteredFocus(state, 'studio_sessions') ? 1.25 : 1);
export const getFocusBailDiscount = (state: GameState): number => (hasMasteredFocus(state, 'law_reading') ? 0.82 : 1);
export const getFocusEvidenceReduction = (state: GameState): number => (hasMasteredFocus(state, 'law_reading') ? 10 : 0);
export const getFocusFightDmgMult = (state: GameState): number => (hasMasteredFocus(state, 'conditioning') ? 0.82 : 1);
export const getFocusHeistBonus = (state: GameState): number => (hasMasteredFocus(state, 'heist_prep') ? 1.15 : 1);

/**
 * Sets or clears one of the 4 focus slots. Prevents duplicate habits across slots.
 * Returns a fresh GameState (does not wipe progress; unslotted habits decay slowly each month).
 */
export function setPlayerFocusSlot(state: GameState, slotIndex: number, habitId: FocusHabitId | null): GameState {
  if (slotIndex < 0 || slotIndex >= MAX_FOCUS_SLOTS) return state;
  const focus = ensureFocusState(state);
  const nextSlots = [...focus.slots];
  if (habitId !== null) {
    if (!FOCUS_HABIT_MAP[habitId]) return state;
    // Remove duplicate if already assigned to another slot (moves it cleanly)
    for (let i = 0; i < MAX_FOCUS_SLOTS; i++) {
      if (i !== slotIndex && nextSlots[i] === habitId) nextSlots[i] = null;
    }
  }
  nextSlots[slotIndex] = habitId;
  return {
    ...state,
    player: {
      ...state.player,
      focus: {
        ...focus,
        slots: nextSlots,
      },
    },
  };
}

/**
 * Executes all slotted monthly habits during advanceTurnState.
 * - Unslotted habits decay streak by -1/mo (never wiped instantly).
 * - County prison pauses outside-only habits without decaying them.
 * - Burnout (stress >= 95 or solitary) pauses streak progression without punishing progress.
 * - 4 active habits apply +5 stress/mo overload unless Mind & Rest is one of the 4.
 */
export function applyMonthlyFocusSlots(
  next: GameState,
  rng: () => number,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void,
  addBanner: (banner: Omit<MilestoneBanner, 'id'>) => void
): void {
  const p = next.player;
  if (p.dead) return;
  const focus = ensureFocusState(next);
  if (!p.skills) p.skills = defaultSkills();

  const inPrison = Boolean(next.prison);
  const inSolitary = Boolean(next.prison && next.prison.solitaryMonths > 0);
  const burnedOut = p.stress >= 95 || inSolitary;

  const activeSet = new Set<FocusHabitId>();
  for (const id of focus.slots) {
    if (id) activeSet.add(id);
  }

  // Decay unslotted habits slowly (-1 streak per month, down to 0)
  for (const h of FOCUS_HABITS) {
    if (activeSet.has(h.id)) continue;
    const prog = focus.progress[h.id];
    if (prog && prog.streak > 0) {
      focus.progress[h.id] = { ...prog, streak: Math.max(0, prog.streak - 1) };
    }
  }

  if (activeSet.size === 0) {
    p.focus = focus;
    return;
  }

  const runningIds: FocusHabitId[] = [];
  const pausedIds: FocusHabitId[] = [];
  for (const id of focus.slots) {
    if (!id) continue;
    if (inPrison && !FOCUS_HABIT_MAP[id].jailCompatible) {
      pausedIds.push(id);
    } else {
      runningIds.push(id);
    }
  }

  const deltas: StatDelta[] = [];
  const ranLabels: string[] = [];
  let cashNet = 0;
  let stressNet = 0;
  let heatNet = 0;
  let foodNet = 0;
  let cloutNet = 0;
  let karmaNet = 0;

  if (!burnedOut && runningIds.length > 0) {
    const unlockedMasteries: string[] = [];
    for (const id of runningIds) {
      const meta = FOCUS_HABIT_MAP[id];
      const prevProg = focus.progress[id] ?? { streak: 0, totalMonths: 0, bestStreak: 0 };
      const nextStreak = prevProg.streak + 1;
      const nextProg: FocusHabitProgress = {
        streak: nextStreak,
        totalMonths: prevProg.totalMonths + 1,
        bestStreak: Math.max(prevProg.bestStreak, nextStreak),
      };
      focus.progress[id] = nextProg;
      focus.totalGrindMonths += 1;

      const tier = getFocusTier(nextStreak);
      const gm = tier.gainMult;
      const cm = tier.costMult;
      const mastered = nextStreak >= 12;

      if (prevProg.streak < 3 && nextStreak >= 3) {
        addBanner({ title: 'Locked In!', detail: `${meta.label} · 3m streak (1.25×)`, tone: 'blue' });
      } else if (prevProg.streak < 6 && nextStreak >= 6) {
        addBanner({ title: 'Second Nature!', detail: `${meta.label} · 6m streak (1.5×)`, tone: 'emerald' });
      } else if (prevProg.streak < 12 && nextStreak >= 12) {
        unlockedMasteries.push(meta.label);
        addBanner({ title: 'Habit Mastered!', detail: `${meta.label} · ${meta.perkLabel}`, tone: 'gold' });
      }

      ranLabels.push(inPrison ? meta.prisonLabel : meta.label);

      switch (id) {
        case 'street_smarts': {
          const sk = Math.round(2 * gm);
          p.skills.street = clamp((p.skills.street ?? 0) + sk, 0, 100);
          cloutNet += Math.round(1 * gm);
          stressNet += Math.round(3 * cm);
          heatNet += Math.round(2 * cm);
          if (mastered && !inPrison) cashNet += 35;
          break;
        }
        case 'tech_grind': {
          const sk = Math.round(2 * gm);
          p.skills.tech = clamp((p.skills.tech ?? 0) + sk, 0, 100);
          stressNet += Math.round(3 * cm);
          if (rng() < 0.25 + (mastered ? 0.15 : 0)) {
            const gig = Math.round((45 + (p.skills.tech ?? 0) * 0.9) * gm);
            cashNet += gig;
          }
          break;
        }
        case 'business_study': {
          const sk = Math.round(2 * gm);
          p.skills.business = clamp((p.skills.business ?? 0) + sk, 0, 100);
          cashNet -= Math.round(15 * cm);
          if (mastered) {
            const ownedProps = next.tiles.filter((t) => t.owner === 'player').length;
            if (ownedProps > 0) cashNet += ownedProps * 25;
          }
          break;
        }
        case 'studio_sessions': {
          const sk = Math.round(2 * gm);
          p.skills.music = clamp((p.skills.music ?? 0) + sk, 0, 100);
          cashNet -= Math.round(20 * cm);
          if ((p.cypherStreak ?? 0) < (mastered ? 2 : 1)) {
            p.cypherStreak = mastered ? 2 : 1;
          }
          break;
        }
        case 'law_reading': {
          const sk = Math.round(2 * gm);
          p.skills.law = clamp((p.skills.law ?? 0) + sk, 0, 100);
          karmaNet += Math.round(1 * gm);
          stressNet += Math.round(2 * cm);
          break;
        }
        case 'conditioning': {
          const hpCap = 125;
          if (p.maxHp < hpCap) {
            p.maxHp = Math.min(hpCap, p.maxHp + (nextStreak % 2 === 0 || gm >= 1.5 ? 2 : 1));
          }
          p.hp = clamp(p.hp + Math.round(6 * gm), 0, p.maxHp);
          foodNet -= Math.round(8 * cm);
          stressNet += Math.round(2 * cm);
          break;
        }
        case 'mind_rest': {
          stressNet -= Math.round(12 * gm) + (mastered ? 6 : 0);
          heatNet -= Math.round(2 * gm);
          karmaNet += 1;
          break;
        }
        case 'side_hustle': {
          const base = 65 + Math.floor(rng() * 65) + Math.round(((p.skills.business ?? 0) + (p.skills.street ?? 0)) * 0.45);
          const payout = Math.round(base * gm * (mastered ? 1.2 : 1));
          if (inPrison && next.prison) {
            next.prison.commissaryBalance += Math.round(payout * 0.45);
          } else {
            cashNet += payout;
          }
          stressNet += Math.round(6 * cm);
          heatNet += Math.max(1, Math.round(4 * cm) - (mastered ? 2 : 0));
          break;
        }
        case 'networking': {
          const targets = next.npcs
            .filter((n) => n.alive && !n.cutOff && n.grudge !== 'blood' && (inPrison ? n.inPrison : !n.inPrison))
            .sort((a, b) => b.bond - a.bond)
            .slice(0, mastered ? 4 : 2);
          const gain = Math.round(2 * gm);
          for (const t of targets) {
            t.bond = clamp(t.bond + gain, -100, 100);
          }
          if (!inPrison) cashNet -= Math.round(12 * cm);
          if (mastered) cloutNet += 2;
          break;
        }
        case 'heist_prep': {
          const g = Math.max(1, Math.round(1 * gm));
          p.skills.street = clamp((p.skills.street ?? 0) + g, 0, 100);
          p.skills.tech = clamp((p.skills.tech ?? 0) + g, 0, 100);
          stressNet += Math.round(4 * cm);
          heatNet += Math.round(3 * cm);
          break;
        }
      }
    }

    // Cognitive load: 4 active habits cause +5 stress/mo unless Mind & Rest is slotted
    const hasRest = runningIds.includes('mind_rest');
    const overloaded = runningIds.length >= MAX_FOCUS_SLOTS && !hasRest;
    if (overloaded) {
      stressNet += 5;
    }

    if (cashNet > 0) {
      p.cash += cashNet;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      deltas.push({ label: `+$${cashNet}`, tone: 'pos' });
    } else if (cashNet < 0) {
      const spend = Math.abs(cashNet);
      const fromCash = Math.min(p.cash, spend);
      p.cash -= fromCash;
      const rem = spend - fromCash;
      if (rem > 0) p.bank = Math.max(0, p.bank - rem);
      deltas.push({ label: `-$${spend}`, tone: 'neg' });
    }
    if (stressNet !== 0) {
      p.stress = clamp(p.stress + stressNet, 0, 100);
      deltas.push({ label: `${stressNet > 0 ? '+' : ''}${stressNet} stress`, tone: stressNet > 0 ? 'neutral' : 'pos' });
    }
    if (heatNet !== 0) {
      p.heat = clamp(p.heat + heatNet, 0, 100);
      if (heatNet > 0) deltas.push({ label: `+${heatNet} heat`, tone: 'heat' });
      else deltas.push({ label: `${heatNet} heat`, tone: 'pos' });
    }
    if (foodNet !== 0) {
      p.food = clamp(p.food + foodNet, 0, 100);
    }
    if (cloutNet > 0) {
      p.clout += cloutNet;
      deltas.push({ label: `+${cloutNet} clout`, tone: 'gold' });
    }
    if (karmaNet !== 0) {
      p.karma = clamp((p.karma ?? 0) + karmaNet, -100, 100);
    }

    const pausedNote = pausedIds.length > 0 ? ` (${pausedIds.length} paused in County)` : '';
    const overloadNote = overloaded ? ' Maxed out (4/4) added +5 stress.' : '';
    const masteryNote = unlockedMasteries.length > 0 ? ` Mastered: ${unlockedMasteries.join(', ')}!` : '';

    addFeed({
      category: 'life',
      location: inPrison ? 'County Routine' : 'Monthly Focus',
      title: `Routine: ${ranLabels.join(' · ')}`,
      body: `Kept your monthly grind moving${pausedNote}.${overloadNote}${masteryNote}`,
      deltas: deltas.slice(0, 5),
    });
  } else if (burnedOut && runningIds.length > 0) {
    addFeed({
      category: 'life',
      location: inPrison ? 'County Solitary' : 'Burnout',
      title: 'Focus Slots Paused',
      body: inSolitary
        ? 'Solitary lockdown froze your monthly routines without breaking your streaks.'
        : 'Stress hit the red zone — your habits paused for the month instead of wiping streaks.',
      deltas: [{ label: 'streaks frozen', tone: 'blue' }],
    });
  }

  p.focus = focus;
}
