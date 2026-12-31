import {
  JOBS,
  NATURAL_HAIR_COLORS,
  STREET_RANKS,
  hairPoolForGender,
} from './data';
import { createInjury, getPerceptionBonus, introduceThroughNpc } from './bodyAndEncounters';
import { buildContextualQuote, generateWorldRumor } from './dialogue';
import { getFocusFightDmgMult } from './focusSlots';
import {
  assignStreetNickname,
  formatPersonName,
  generateHeritage,
  nameFromHeritage,
  upgradeGrudge,
} from './heritage';
import { recordDeath } from './legacy';
import { addHealthCondition, getPrimaryCommittedPartner } from './lifeSim';
import { isBiologicalKin } from './lineage';
import { applyBereavementShock, ensureTrackedNpcStats, isTrackedNpc, shiftNpcStats } from './npcStats';
import { maybeStartPregnancy } from './pregnancy';
import { damageActiveVehicle, damageCarryWeapon, getCarryWeapon, markActiveVehicleHot, markCarryWeaponHot, reclaimOrDropNpcWeapons, rollConflictLethality } from './economy';
import { eliminateGangLeader, getPairTreaty, getRankLabel, shiftPairRelation, syncGangLeadersFromNpcs } from './gangPolitics';
import { createPrisonState, recordPlayerCrime } from './prisonAndCourt';
import {
  getActiveSectorKey,
  getNpcSectorKey,
  getSectorDisplayName,
  isNpcInActiveSector,
  isRegionActive,
  isWaterSector,
  REGION_SLOTS,
} from './region';
import { canUseTurnAction, clamp, cloneGameState, createRng, formatDate, pick, pronouns, recordTurnAction, uid } from './utils';
import type { CreateNpcFn } from './gangOps';
import type {
  FeedCategory,
  GameState,
  Npc,
  RelationshipActionId,
  StatDelta,
} from './types';

export interface NpcActionMeta {
  id: RelationshipActionId;
  label: string;
  group: 'social' | 'support' | 'romance' | 'conflict' | 'crew';
  dangerous?: boolean;
}

export const RELATIONSHIP_ACTIONS: NpcActionMeta[] = [
  { id: 'talk', label: 'Talk', group: 'social' },
  { id: 'hang_out', label: 'Hang Out', group: 'social' },
  { id: 'compliment', label: 'Compliment', group: 'social' },
  { id: 'intro', label: 'Ask Intro', group: 'social' },
  { id: 'gift', label: 'Gift ($35)', group: 'support' },
  { id: 'wire_cash', label: 'Wire Cash ($75)', group: 'support' },
  { id: 'ask_cash', label: 'Ask Cash', group: 'support' },
  { id: 'crash_couch', label: 'Crash Couch', group: 'support' },
  { id: 'job_plug', label: 'Job Plug', group: 'support' },
  { id: 'borrow_car', label: 'Borrow Car', group: 'support' },
  { id: 'lay_low', label: 'Lay Low', group: 'support' },
  { id: 'post_bail', label: 'Post Bail', group: 'support' },
  { id: 'breakout_npc', label: 'Break Out', group: 'crew', dangerous: true },
  { id: 'invite_city', label: 'Invite Here ($60)', group: 'social' },
  { id: 'dispatch_city', label: 'Send on Run', group: 'crew' },
  { id: 'flirt', label: 'Flirt', group: 'romance' },
  { id: 'date', label: 'Date ($45)', group: 'romance' },
  { id: 'make_love', label: 'Intimate', group: 'romance' },
  { id: 'propose', label: 'Propose', group: 'romance' },
  { id: 'marry', label: 'Marry', group: 'romance' },
  { id: 'break_up', label: 'Break Up', group: 'romance' },
  { id: 'divorce', label: 'Divorce', group: 'romance', dangerous: true },
  { id: 'argue', label: 'Argue', group: 'conflict' },
  { id: 'intimidate', label: 'Intimidate', group: 'conflict' },
  { id: 'beat_up', label: 'Beat Up', group: 'conflict' },
  { id: 'rob', label: 'Rob', group: 'conflict' },
  { id: 'tax_npc', label: 'Tax', group: 'conflict' },
  { id: 'set_up', label: 'Set Up', group: 'conflict', dangerous: true },
  { id: 'hush_money', label: 'Hush ($95)', group: 'crew' },
  { id: 'contract_hit', label: 'Contract Hit', group: 'conflict', dangerous: true },
  { id: 'kill', label: 'Kill', group: 'conflict', dangerous: true },
  { id: 'recruit', label: 'Recruit', group: 'crew' },
  { id: 'promote', label: 'Promote', group: 'crew' },
  { id: 'demote', label: 'Demote', group: 'crew' },
  { id: 'call_backup', label: 'Call Backup', group: 'crew' },
  { id: 'snitch', label: 'Snitch', group: 'crew', dangerous: true },
  { id: 'cut_off', label: 'Cut Off', group: 'crew' },
];

const REPEATABLE_NPC_ACTIONS = new Set<RelationshipActionId>([
  'talk',
  'hang_out',
  'compliment',
  'intro',
  'gift',
  'wire_cash',
  'invite_city',
  'dispatch_city',
  'ask_cash',
  'crash_couch',
  'job_plug',
  'borrow_car',
  'lay_low',
  'flirt',
  'date',
  'make_love',
  'argue',
  'intimidate',
  'beat_up',
  'rob',
  'tax_npc',
  'hush_money',
  'recruit',
  'call_backup',
  'promote',
  'demote',
]);

const GLOBAL_NPC_CAPS: Partial<Record<RelationshipActionId, { key: string; max: number; reason: string }>> = {
  intro: { key: 'npc:intro_total', max: 2, reason: 'Monthly intro limit (2/mo)' },
  wire_cash: { key: 'npc:wire_cash_total', max: 3, reason: 'Monthly wire limit (3/mo)' },
  ask_cash: { key: 'npc:ask_cash_total', max: 2, reason: 'Monthly cash ask limit (2/mo)' },
  rob: { key: 'npc:rob_total', max: 2, reason: 'Monthly shakedown limit (2/mo)' },
  tax_npc: { key: 'npc:tax_total', max: 2, reason: 'Monthly tax limit (2/mo)' },
  hush_money: { key: 'npc:hush_total', max: 2, reason: 'Monthly hush money limit (2/mo)' },
  contract_hit: { key: 'npc:contract_hit_total', max: 1, reason: 'Already placed a contract hit this month' },
  intimidate: { key: 'npc:intimidate_total', max: 2, reason: 'Monthly pressure limit (2/mo)' },
  lay_low: { key: 'npc:lay_low_total', max: 1, reason: 'Already laid low this month' },
  crash_couch: { key: 'npc:crash_couch_total', max: 1, reason: 'Already crashed this month' },
  call_backup: { key: 'npc:call_backup_total', max: 1, reason: 'Already called backup this month' },
  job_plug: { key: 'npc:job_plug_total', max: 1, reason: 'Already took a job plug this month' },
  borrow_car: { key: 'npc:borrow_car_total', max: 1, reason: 'Already borrowed a whip this month' },
  snitch: { key: 'npc:snitch_total', max: 1, reason: 'Already dropped a tip this month' },
};

export function getRelationshipActionRule(
  state: GameState,
  npc: Npc,
  action: RelationshipActionId
): { visible: boolean; enabled: boolean; label?: string; reason?: string } {
  const baseRule = getBaseRelationshipActionRule(state, npc, action);
  if (!baseRule.visible || !baseRule.enabled) return baseRule;
  if (REPEATABLE_NPC_ACTIONS.has(action) && !canUseTurnAction(state, `npc:${npc.id}:${action}`, 1)) {
    return { ...baseRule, enabled: false, reason: 'Done this month' };
  }
  const gCap = GLOBAL_NPC_CAPS[action];
  if (gCap && !canUseTurnAction(state, gCap.key, gCap.max)) {
    return { ...baseRule, enabled: false, reason: gCap.reason };
  }
  return baseRule;
}

function getBaseRelationshipActionRule(
  state: GameState,
  npc: Npc,
  action: RelationshipActionId
): { visible: boolean; enabled: boolean; label?: string; reason?: string } {
  const meta = RELATIONSHIP_ACTIONS.find((a) => a.id === action);
  const baseLabel = meta?.label ?? action;
  if (!npc.alive) return { visible: false, enabled: false, reason: 'Deceased' };

  const p = state.player;
  const isJailed = Boolean(state.prison);
  const inSolitary = Boolean(state.prison && state.prison.solitaryMonths > 0);
  const npcJailed = Boolean(npc.inPrison);
  const isBaby = npc.age < 6;
  const isKid = npc.age < 15;
  const isMinor = npc.age < 18;
  const isStreetTeen = npc.age >= 15 && npc.age < 18;
    const isPartner = npc.group === 'partner';
    const isFamily = npc.group === 'family';
    const isKin = isBiologicalKin(state, npc);

  // Player locked in County Pod: in-person actions with pod inmates, phone/mail for outside contacts
  if (isJailed) {
    if (inSolitary && action !== 'cut_off') {
      const solAllowed: RelationshipActionId[] = ['compliment', 'break_up', 'divorce'];
      if (!solAllowed.includes(action)) {
        return { visible: false, enabled: false, reason: 'No phone in solitary' };
      }
    }
    if (npcJailed) {
      if (action === 'talk') {
        const ok = canUseTurnAction(state, `prison:talk:${npc.id}`, 1);
        return { visible: true, enabled: ok, label: ok ? 'Chop It Up' : 'Talk (Done)', reason: ok ? undefined : 'Already talked this month' };
      }
      if (action === 'compliment') return { visible: true, enabled: true, label: 'Pass Props' };
      if (action === 'flirt' && !isKin && !isMinor) {
        const ok = canUseTurnAction(state, `prison:romance:${npc.id}`, 1);
        return { visible: true, enabled: ok, label: ok ? 'Flirt (Yard)' : 'Flirt (Done)', reason: ok ? undefined : 'Already made a move this month' };
      }
      if (action === 'make_love' && !isKin && !isMinor) {
        const okRom = canUseTurnAction(state, `prison:romance:${npc.id}`, 1);
        return {
          visible: true,
          enabled: npc.romance >= 35 && okRom,
          label: okRom ? 'Sneak Away' : 'Romance (Done)',
          reason: npc.romance < 35 ? 'Need 35 romance' : !okRom ? 'Already spent time this month' : undefined,
        };
      }
      if (action === 'propose' && !isKin && !isMinor && !npc.engaged && !npc.married) {
        return {
          visible: true,
          enabled: npc.romance >= 70,
          label: 'Commit',
          reason: npc.romance < 70 ? 'Need 70 romance' : undefined,
        };
      }
      if (action === 'argue' && !isBaby) return { visible: true, enabled: true, label: 'Press / Argue' };
      if (action === 'beat_up' && !isMinor) {
        const ok = canUseTurnAction(state, `prison:fight:${npc.id}`, 1);
        return { visible: true, enabled: ok, label: ok ? 'Pod Fight' : 'Fight (Done)', reason: ok ? undefined : 'Already scrapped this month' };
      }
      if (action === 'rob' && !isMinor) {
        const ok = canUseTurnAction(state, `prison:tax:${npc.id}`, 1);
        return { visible: true, enabled: ok, label: ok ? 'Tax Commissary' : 'Taxed (Done)', reason: ok ? undefined : 'Already taxed this month' };
      }
      if (action === 'break_up') {
        return isPartner && !npc.married && !isMinor
          ? { visible: true, enabled: true, label: 'Break Up' }
          : { visible: false, enabled: false };
      }
      if (action === 'divorce') {
        return npc.married ? { visible: true, enabled: true, label: 'File Divorce' } : { visible: false, enabled: false };
      }
      if (action === 'cut_off') {
        if (isMinor && isFamily) return { visible: false, enabled: false };
        return { visible: true, enabled: true, label: 'Stop Speaking' };
      }
      return { visible: false, enabled: false, reason: 'Inside County' };
    }
    if (state.city.activeCrisis?.kind === 'solar_emp' && (action === 'talk' || action === 'ask_cash')) {
      return { visible: true, enabled: false, label: action === 'talk' ? 'Phone Call' : 'Ask Commissary', reason: 'Grid fried by solar storm' };
    }
    if (action === 'talk') return { visible: true, enabled: true, label: 'Phone Call' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Write Letter' };
    if (action === 'ask_cash') {
      if (isMinor) return { visible: false, enabled: false, reason: 'Too young' };
      return { visible: true, enabled: npc.bond >= 20, label: 'Ask Commissary', reason: npc.bond < 20 ? 'Need +20 bond' : undefined };
    }
    if (action === 'argue') {
      if (isBaby) return { visible: false, enabled: false, reason: 'Too young' };
      return { visible: true, enabled: true, label: 'Argue (Phone)' };
    }
    if (action === 'break_up') {
      return isPartner && !npc.married && !isMinor
        ? { visible: true, enabled: true, label: 'Break Up (Phone)' }
        : { visible: false, enabled: false };
    }
    if (action === 'divorce') {
      return npc.married ? { visible: true, enabled: true, label: 'File Divorce' } : { visible: false, enabled: false };
    }
    if (action === 'cut_off') {
      if (isMinor && isFamily) return { visible: false, enabled: false };
      return { visible: true, enabled: true, label: 'Cut Off' };
    }
    return { visible: false, enabled: false, reason: 'Locked in county' };
  }

  const empOut = state.city.activeCrisis?.kind === 'solar_emp';

  // NPC locked in County (player is free)
  if (npcJailed) {
    if (action === 'wire_cash' || action === 'invite_city' || action === 'dispatch_city') {
      return { visible: false, enabled: false };
    }
    if (action === 'talk') return { visible: true, enabled: true, label: 'Jail Visit' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Send Letter' };
    if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: 'Put $35 on Books', reason: p.cash < 35 ? 'Need $35 cash' : undefined };
    if (action === 'post_bail' && !isMinor) {
      const bailCost = Math.max(200, (npc.prisonMonths || 3) * 90);
      return {
        visible: true,
        enabled: p.cash + p.bank >= bailCost,
        label: `Bail ($${bailCost})`,
        reason: p.cash + p.bank < bailCost ? `Need $${bailCost} funds` : undefined,
      };
    }
    if (action === 'breakout_npc' && !isMinor) {
      const canBreak = (p.skills?.street ?? 0) >= 25 || Boolean(p.gangId) || Boolean(getCarryWeapon(state));
      return {
        visible: true,
        enabled: canBreak,
        label: 'Break Out',
        reason: !canBreak ? 'Need Street 25+, crew, or carry' : undefined,
      };
    }
    if (action === 'argue') return !isBaby ? { visible: true, enabled: true, label: 'Argue (Visit)' } : { visible: false, enabled: false };
    if (action === 'break_up') return isPartner && !npc.married && !isMinor ? { visible: true, enabled: true } : { visible: false, enabled: false };
    if (action === 'divorce') return npc.married ? { visible: true, enabled: true } : { visible: false, enabled: false };
    if (action === 'cut_off') return !(isMinor && isFamily) ? { visible: true, enabled: true } : { visible: false, enabled: false };
    return { visible: false, enabled: false, reason: 'They are in county' };
  }

  // Regional mobility & distance rules (only active when neighbor_region plugin is ON)
  const regionOn = isRegionActive(state);
  const isHere = !regionOn || isNpcInActiveSector(state, npc);
  if (!regionOn && (action === 'wire_cash' || action === 'invite_city' || action === 'dispatch_city')) {
    return { visible: false, enabled: false };
  }
  if (regionOn) {
    if (action === 'wire_cash') {
      if (isHere || isBaby || isKid || isStreetTeen) return { visible: false, enabled: false };
      if (empOut) {
        return { visible: true, enabled: false, label: 'Wire $75', reason: 'Grid fried by solar storm' };
      }
      return {
        visible: true,
        enabled: p.cash + p.bank >= 75,
        label: 'Wire $75',
        reason: p.cash + p.bank < 75 ? 'Need $75 funds' : undefined,
      };
    }
    if (action === 'invite_city') {
      if (isHere || npc.age < 16) return { visible: false, enabled: false };
      if (empOut) {
        return { visible: true, enabled: false, label: 'Invite Here ($60)', reason: 'Grid fried by solar storm' };
      }
      return {
        visible: true,
        enabled: npc.grudge !== 'blood' && p.cash + p.bank >= 60,
        label: 'Invite Here ($60)',
        reason: npc.grudge === 'blood' ? 'Blood grudge' : p.cash + p.bank < 60 ? 'Need $60 funds' : undefined,
      };
    }
    if (action === 'dispatch_city') {
      if (!isHere || npc.age < 18 || npc.isChild) return { visible: false, enabled: false };
      return {
        visible: true,
        enabled: npc.grudge !== 'blood',
        label: 'Send on Run',
        reason: npc.grudge === 'blood' ? 'Blood grudge' : undefined,
      };
    }
  }

  const normalRule = getFreeWorldRelationshipRule(state, npc, action, baseLabel);
  if (empOut && action === 'call_backup' && normalRule.visible) {
    return { ...normalRule, enabled: false, reason: 'Grid fried by solar storm' };
  }
  if (regionOn && !isHere) {
    const remoteCityName = getSectorDisplayName(state, npc.sectorKey);
    if (PHYSICAL_ONLY_ACTIONS.has(action)) {
      if (!normalRule.visible) return normalRule;
      return { ...normalRule, enabled: false, reason: `In ${remoteCityName}` };
    }
    if (empOut && normalRule.visible && (action === 'talk' || action === 'compliment' || action === 'gift' || action === 'ask_cash' || action === 'intro' || action === 'argue' || action === 'hush_money' || action === 'contract_hit')) {
      return { ...normalRule, enabled: false, reason: 'Grid fried by solar storm' };
    }
    if (action === 'talk' && normalRule.visible) {
      return { ...normalRule, label: npc.age < 15 ? 'Video Call' : 'Call / Check In' };
    }
    if (action === 'compliment' && normalRule.visible) {
      return { ...normalRule, label: 'Send Note' };
    }
    if (action === 'gift' && normalRule.visible) {
      return {
        ...normalRule,
        enabled: p.cash + p.bank >= 35,
        label: 'Wire $35',
        reason: p.cash + p.bank < 35 ? 'Need $35 funds' : undefined,
      };
    }
    if (action === 'ask_cash' && normalRule.visible) {
      const blood = npc.grudge === 'blood';
      return {
        ...normalRule,
        enabled: !blood && npc.bond >= 20,
        label: 'Ask Wire',
        reason: blood ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined,
      };
    }
    if (action === 'intro' && normalRule.visible) {
      return { ...normalRule, label: 'Phone Intro' };
    }
    if (action === 'argue' && normalRule.visible) {
      return { ...normalRule, label: 'Argue (Phone)' };
    }
    if (action === 'hush_money' && normalRule.visible) {
      return { ...normalRule, label: 'Wire Hush ($95)' };
    }
    if (action === 'contract_hit' && normalRule.visible) {
      const fee = p.gangId ? 140 : 320;
      return { ...normalRule, label: `Out-of-City Hit ($${fee})` };
    }
  }
  return normalRule;
}

const PHYSICAL_ONLY_ACTIONS = new Set<RelationshipActionId>([
  'hang_out',
  'crash_couch',
  'job_plug',
  'borrow_car',
  'lay_low',
  'flirt',
  'date',
  'make_love',
  'marry',
  'intimidate',
  'beat_up',
  'rob',
  'tax_npc',
  'set_up',
  'kill',
  'recruit',
  'promote',
  'demote',
  'snitch',
]);

function getFreeWorldRelationshipRule(
  state: GameState,
  npc: Npc,
  action: RelationshipActionId,
  baseLabel: string
): { visible: boolean; enabled: boolean; label?: string; reason?: string } {
  const p = state.player;
  const isBaby = npc.age < 6;
  const isKid = npc.age < 15;
  const isStreetTeen = npc.age >= 15 && npc.age < 18;
  const isPartner = npc.group === 'partner';
  const isFamily = npc.group === 'family';
  const isKin = isBiologicalKin(state, npc);

  // Age gates for babies, toddlers & minors
  if (isBaby) {
    if (action === 'talk') return { visible: true, enabled: true, label: 'Play / Check In' };
    if (action === 'hang_out') return { visible: true, enabled: true, label: 'Spend Time' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Encourage' };
    if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: 'Buy Toys ($35)', reason: p.cash < 35 ? 'Need $35 cash' : undefined };
    return { visible: false, enabled: false, reason: 'Too young' };
  }

  if (isKid) {
    if (action === 'talk') return { visible: true, enabled: true, label: 'Check In' };
    if (action === 'hang_out') return { visible: true, enabled: true, label: 'Take Out' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Encourage' };
    if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: 'Gift ($35)', reason: p.cash < 35 ? 'Need $35 cash' : undefined };
    if (action === 'argue' && npc.age >= 13) return { visible: true, enabled: true, label: 'Lecture / Argue' };
    return { visible: false, enabled: false, reason: 'Too young' };
  }

  // Strictly 18+ adult-only actions (romance, intimacy, marriage, vehicle loans, adult prison bail/breakout)
  if (
    isStreetTeen &&
    (action === 'flirt' ||
      action === 'date' ||
      action === 'make_love' ||
      action === 'propose' ||
      action === 'marry' ||
      action === 'break_up' ||
      action === 'divorce' ||
      action === 'borrow_car' ||
      action === 'crash_couch' ||
      action === 'ask_cash' ||
      action === 'post_bail' ||
      action === 'breakout_npc')
  ) {
    return { visible: false, enabled: false, reason: '18+ only' };
  }

  if (action === 'post_bail' || action === 'breakout_npc') {
    return { visible: false, enabled: false };
  }

  // Romance state gates (strictly 18+ and never biological kin)
  if (action === 'flirt' || action === 'date') {
    if (isKin) return { visible: false, enabled: false };
    return { visible: true, enabled: action !== 'date' || p.cash >= 0, label: baseLabel };
  }
  if (action === 'make_love') {
    if (isKin) return { visible: false, enabled: false };
    return { visible: true, enabled: npc.romance >= 35, label: baseLabel, reason: npc.romance < 35 ? 'Need 35 romance' : undefined };
  }
  if (action === 'propose') {
    if (isKin || npc.engaged || npc.married) return { visible: false, enabled: false };
    const alreadyCommitted = state.npcs.some((x) => x.alive && (x.married || x.engaged) && x.id !== npc.id);
    if (alreadyCommitted) {
      return { visible: true, enabled: false, label: baseLabel, reason: 'End current engagement/marriage first' };
    }
    return { visible: true, enabled: npc.romance >= 70, label: baseLabel, reason: npc.romance < 70 ? 'Need 70 romance' : undefined };
  }
  if (action === 'marry') {
    if (isKin || !npc.engaged || npc.married) return { visible: false, enabled: false };
    const alreadyMarried = state.npcs.some((x) => x.alive && x.married && x.id !== npc.id);
    if (alreadyMarried) return { visible: true, enabled: false, label: 'Marry', reason: 'Divorce current spouse first' };
    return { visible: true, enabled: true, label: 'Marry' };
  }
  if (action === 'break_up') {
    if (!isPartner || npc.married) return { visible: false, enabled: false };
    return { visible: true, enabled: true, label: 'Break Up' };
  }
  if (action === 'divorce') {
    if (!npc.married) return { visible: false, enabled: false };
    return { visible: true, enabled: true, label: 'Divorce' };
  }

  // Adult support & trust gates (locked under Blood grudge)
  const isBloodGrudge = npc.grudge === 'blood';
  if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: baseLabel, reason: p.cash < 35 ? 'Need $35 cash' : undefined };
  if (action === 'crash_couch') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 15, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 15 ? 'Need +15 bond' : undefined };
  if (action === 'job_plug') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 20, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined };
  if (action === 'borrow_car') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 25, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 25 ? 'Need +25 bond' : undefined };
  if (action === 'intro') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 20, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined };

  if (action === 'tax_npc') {
    if (isFamily || npc.inPrison) return { visible: false, enabled: false };
    return {
      visible: true,
      enabled: npc.bond < 50 && (p.clout >= 20 || Boolean(p.gangId)),
      label: baseLabel,
      reason: npc.bond >= 50 ? 'Too close to tax' : 'Need 20 clout or gang backing',
    };
  }
  if (action === 'hush_money') {
    if (isFamily || npc.inPrison) return { visible: false, enabled: false };
    const needHush = npc.grudge !== 'none' || p.heat >= 15 || Boolean(state.pendingTrial);
    return {
      visible: needHush,
      enabled: p.cash + p.bank >= 95,
      label: baseLabel,
      reason: p.cash + p.bank < 95 ? 'Need $95' : undefined,
    };
  }
  if (action === 'contract_hit') {
    if (isFamily) return { visible: false, enabled: false };
    const isCrewed = Boolean(p.gangId);
    const fee = isCrewed ? 140 : 320;
    return {
      visible: true,
      enabled: !state.prison && (p.cash + p.bank >= fee),
      label: `Contract Hit ($${fee})`,
      reason: state.prison ? 'Inside County' : p.cash + p.bank < fee ? `Need $${fee}` : undefined,
    };
  }

  // Crew gates (15+ allowed; family teens 15–17 allowed with extra stress & heat risk)
  if (action === 'recruit') {
    const canRecruitFamily = isFamily && isStreetTeen;
    if (!p.gangId || (isFamily && !canRecruitFamily) || npc.gangId === p.gangId) return { visible: false, enabled: false };
    return {
      visible: true,
      enabled: !isBloodGrudge && npc.bond >= 20,
      label: canRecruitFamily ? 'Recruit (Risky)' : baseLabel,
      reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined,
    };
  }
  if (action === 'promote') {
    if (!p.gangId || npc.gangId !== p.gangId || npc.crewRank >= 4) return { visible: false, enabled: false };
    const playerGang = state.gangs.find((g) => g.id === p.gangId);
    const isBoss = Boolean(playerGang && playerGang.leaderName === p.name);
    if (!isBoss || npc.name === playerGang?.leaderName) {
      return { visible: true, enabled: false, label: baseLabel, reason: 'Shot Caller seat required' };
    }
    return { visible: true, enabled: true, label: baseLabel };
  }
  if (action === 'demote') {
    if (!p.gangId || npc.gangId !== p.gangId || npc.crewRank <= 1) return { visible: false, enabled: false };
    const playerGang = state.gangs.find((g) => g.id === p.gangId);
    const isBoss = Boolean(playerGang && playerGang.leaderName === p.name);
    if (!isBoss || npc.name === playerGang?.leaderName) {
      return { visible: true, enabled: false, label: baseLabel, reason: 'Shot Caller seat required' };
    }
    return { visible: true, enabled: true, label: baseLabel };
  }
  if (action === 'call_backup') {
    return { visible: true, enabled: !isBloodGrudge && npc.bond >= 18, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 18 ? 'Need +18 bond' : undefined };
  }

  return { visible: true, enabled: true, label: baseLabel };
}

export function executeRelationshipActionWithFactory(prev: GameState, npcId: string, action: RelationshipActionId, createNpcFn: CreateNpcFn): GameState {
  const next: GameState = cloneGameState(prev);
  const p = next.player;
  const npc = next.npcs.find((n) => n.id === npcId);
  if (!npc || !npc.alive) return prev;

  const rule = getRelationshipActionRule(prev, npc, action);
  if (!rule.visible || !rule.enabled) return prev;

  npc.interactionCount = (npc.interactionCount ?? 0) + 1;
  if (isTrackedNpc(npc)) {
    ensureTrackedNpcStats(npc);
  }
  const npcWasLowMood = (npc.mood ?? 60) <= 35 || (npc.lastLossTurn !== undefined && next.turn - npc.lastLossTurn <= 3);
  const npcStressedHard = (npc.stress ?? 25) >= 65 || (npc.mood ?? 60) <= 30;
  const npcGrieving = npc.lastLossTurn !== undefined && next.turn - npc.lastLossTurn <= 3;

  const isJailed = Boolean(next.prison);
  const npcJailed = Boolean(npc.inPrison);
  const regionOn = isRegionActive(next);
  const isRemoteFree = !isJailed && !npcJailed && regionOn && !isNpcInActiveSector(next, npc);
  const remoteCityName = isRemoteFree ? getSectorDisplayName(next, npc.sectorKey) : null;
  if (isJailed && npcJailed) {
    if (action === 'talk') recordTurnAction(next, `prison:talk:${npc.id}`);
    else if (action === 'flirt' || action === 'make_love') recordTurnAction(next, `prison:romance:${npc.id}`);
    else if (action === 'beat_up') recordTurnAction(next, `prison:fight:${npc.id}`);
    else if (action === 'rob') recordTurnAction(next, `prison:tax:${npc.id}`);
  }
  const rng = createRng(next.city.seed + next.turn * 71 + npc.bond + npc.name.length * 13);
  const spot = isJailed
    ? npcJailed
      ? 'County Pod B'
      : 'County Pod Phone'
    : npcJailed
      ? 'County Visiting Glass'
      : remoteCityName
        ? `Phone (${remoteCityName})`
        : next.tiles.find((t) => t.id === npc.tileId)?.label ?? '4th St Diner';
  const gang = npc.gangId ? next.gangs.find((g) => g.id === npc.gangId) : null;
  const dStr = formatDate(next.month, next.timeline_year);
  const carry = getCarryWeapon(next);
  const pr = pronouns(npc.gender);

  const deltas: StatDelta[] = [];
  let title = '';
  let body = '';
  let quote = npc.age < 6 ? '...' : buildContextualQuote(next, npc, rng);
  let category: FeedCategory = 'social';
  let handledByGrudge = false;

  const grudgeFriendlyActions: RelationshipActionId[] = [
    'talk',
    'hang_out',
    'compliment',
    'gift',
    'ask_cash',
    'lay_low',
    'flirt',
    'date',
    'intro',
    'recruit',
  ];

  // Prison pod confrontation if both locked up with beef/blood
  if (isJailed && npcJailed && grudgeFriendlyActions.includes(action) && (npc.grudge === 'beef' || npc.grudge === 'blood')) {
    const blowChance = npc.grudge === 'blood' ? 0.65 : 0.45;
    if (rng() < blowChance) {
      handledByGrudge = true;
      category = 'conflict';
      const dmg = Math.max(1, Math.round(((npc.grudge === 'blood' ? 18 : 12) + Math.floor(rng() * 10)) * getFocusFightDmgMult(next)));
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      p.bruises = Math.min(3, p.bruises + 2);
      if (next.prison && rng() < 0.35) {
        next.prison.solitaryMonths = Math.max(next.prison.solitaryMonths, 1);
        deltas.push({ label: '1m solitary', tone: 'heat' });
      }
      title = `Pod Scrap With ${npc.name}`;
      body = `Tried talking to ${npc.name} by the tier phone—${pr.subj} swung straight off the wall instead.`;
      quote = npc.grudge === 'blood' ? 'Even behind bars it’s on sight.' : 'Keep my name out your mouth on this tier.';
      deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: npc.grudge, tone: 'heat' });
    }
  }

  // Free-world grudge cointoss (same-city only: phone calls/wires don't trigger in-person curb fights)
  if (!handledByGrudge && !isJailed && !npcJailed && isNpcInActiveSector(next, npc) && npc.age >= 15 && grudgeFriendlyActions.includes(action)) {
    const perc = getPerceptionBonus(p);
    if (npc.grudge === 'blood') {
      handledByGrudge = true;
      let giftCost = 0;
      if (action === 'gift') {
        if (p.cash < 35) return prev;
        p.cash -= 35;
        giftCost = 35;
      }
      const fadeChance = clamp(
        (action === 'gift' ? 0.48 : 0.64) -
          Math.min(0.14, p.clout * 0.0012) +
          (perc.limp ? 0.08 : 0) +
          (npcStressedHard ? 0.1 : 0),
        0.32,
        0.84
      );
      if (rng() < fadeChance) {
        category = 'conflict';
        const playerOffense = clamp(0.32 + perc.fightBonus + (carry ? Math.min(0.24, carry.damage * 0.004) : 0), 0.15, 0.8);
        if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
        if (carry) damageCarryWeapon(next, 6, rng);
        if (rng() < playerOffense) {
          const dmg = Math.max(1, Math.round((10 + Math.floor(rng() * 10)) * getFocusFightDmgMult(next)));
          p.hp = clamp(p.hp - dmg, 0, p.maxHp);
          p.clout += 10;
          p.heat = clamp(p.heat + 14, 0, 100);
          npc.bruises = Math.min(3, npc.bruises + 2);
          npc.bond = clamp(npc.bond - 6, -100, 100);
          shiftNpcStats(npc, { hp: -18, stress: 16, mood: -16 });
          title = `${npc.name} Swung — Scrap Outside ${spot}`;
          body = `You walked up to ${npc.name} despite blood beef. Hands flew immediately—you held your ground and clipped ${pr.obj} hard.`;
          quote = 'Don’t ever step within arms reach again!';
          deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: '+10 clout', tone: 'gold' }, { label: '+14 heat', tone: 'heat' });
        } else {
          const dmg = Math.max(1, Math.round((20 + Math.floor(rng() * 16)) * getFocusFightDmgMult(next)));
          const stolen = Math.min(p.cash, 25 + Math.floor(rng() * 55));
          p.cash -= stolen;
          p.hp = clamp(p.hp - dmg, 0, p.maxHp);
          p.bruises = Math.min(3, p.bruises + 2);
          if (p.hp < 65 && p.scars < 3) p.scars += 1;
          p.heat = clamp(p.heat + 10, 0, 100);
          npc.bond = clamp(npc.bond - 10, -100, 100);
          if (!p.injuries) p.injuries = [];
          if (rng() < 0.5) {
            const inj = createInjury('fight', rng);
            p.injuries.push(inj);
            deltas.push({ label: inj.label, tone: 'neg' });
          }
          title = `${npc.name} Ran the Fade on Sight`;
          body = `${npc.name} didn’t let you finish a syllable outside ${spot}—caught you slipping and stomped you out.`;
          quote = 'You knew what time it was walking over here!';
          deltas.push(
            { label: `-${dmg} hp`, tone: 'neg' },
            ...(stolen > 0 ? [{ label: `-$${stolen}`, tone: 'neg' as const }] : []),
            ...(giftCost > 0 ? [{ label: '-$35 gift lost', tone: 'neg' as const }] : [])
          );
        }
      } else {
        upgradeGrudge(npc, action === 'gift' ? -10 : -4);
        npc.bond = clamp(npc.bond + (action === 'gift' ? 4 : 1), -100, 100);
        p.stress = clamp(p.stress + 8, 0, 100);
        title = `Ice-Cold Standoff With ${npc.name}`;
        body = `${npc.name} kept one hand inside ${pr.poss} jacket the whole thirty seconds outside ${spot}. Nobody swung, barely.`;
        quote = action === 'gift' ? 'Keep your peace offering cheap—I still ain’t forgot.' : 'Say what you gotta say from across the hood.';
        deltas.push(
          ...(giftCost > 0 ? [{ label: `-$${giftCost}`, tone: 'neg' as const }] : []),
          { label: '+8 stress', tone: 'neutral' },
          { label: 'barely held peace', tone: 'bone' }
        );
      }
    } else if (npc.grudge === 'beef') {
      handledByGrudge = true;
      let giftCost = 0;
      if (action === 'gift') {
        if (p.cash < 35) return prev;
        p.cash -= 35;
        giftCost = 35;
      }
      const roll = rng() + (action === 'gift' ? 0.14 : 0) + (p.clout >= 50 ? 0.06 : 0) - (npcStressedHard ? 0.1 : 0);
      if (roll < 0.38) {
        category = 'conflict';
        const dmg = Math.max(1, Math.round((12 + Math.floor(rng() * 14)) * getFocusFightDmgMult(next)));
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        p.heat = clamp(p.heat + 10, 0, 100);
        npc.bond = clamp(npc.bond - 6, -100, 100);
        shiftNpcStats(npc, { hp: -8, stress: 12, mood: -12 });
        if (!p.injuries) p.injuries = [];
        if (rng() < 0.32) {
          const inj = createInjury('fight', rng);
          p.injuries.push(inj);
          deltas.push({ label: inj.label, tone: 'neg' });
        }
        title = `Beef Erupted With ${npc.name}`;
        body = `Tried squashing words outside ${spot}, but ${npc.name} snapped and ran the fade right by the curb.`;
        quote = 'Wrong day to step up like everything sweet.';
        deltas.push(
          { label: `-${dmg} hp`, tone: 'neg' },
          { label: '-6 bond', tone: 'neg' },
          { label: '+10 heat', tone: 'heat' },
          ...(giftCost > 0 ? [{ label: '-$35', tone: 'neg' as const }] : [])
        );
      } else if (roll < 0.64) {
        npc.bond = clamp(npc.bond - 3, -100, 100);
        p.stress = clamp(p.stress + 6, 0, 100);
        title = `${npc.name} Shut You Down`;
        body = `${npc.name} mugged you off hard outside ${spot} and turned ${pr.poss} back.`;
        quote = 'Save the fake love—we got real static.';
        deltas.push(
          { label: '-3 bond', tone: 'neg' },
          { label: '+6 stress', tone: 'neutral' },
          ...(giftCost > 0 ? [{ label: '-$35', tone: 'neg' as const }] : [])
        );
      } else {
        const gain = action === 'gift' ? 10 : 4;
        npc.bond = clamp(npc.bond + gain, -100, 100);
        upgradeGrudge(npc, action === 'gift' ? -14 : -7);
        shiftNpcStats(npc, { stress: action === 'gift' ? -8 : -4, mood: action === 'gift' ? 10 : 5 });
        title = `Tense Talk With ${npc.name}`;
        body = `Kept your tone steady outside ${spot}. ${npc.name} cooled down a notch, though the beef isn’t gone.`;
        quote = 'Alright. Keep moving smart and maybe we squash this later.';
        deltas.push(
          ...(giftCost > 0 ? [{ label: `-$${giftCost}`, tone: 'neg' as const }] : []),
          { label: `+${gain} bond`, tone: 'pos' },
          { label: 'beef cooled', tone: 'blue' }
        );
      }
    } else if ((npc.grudge === 'tension' || npc.bond <= -20) && action !== 'gift' && rng() < 0.34) {
      handledByGrudge = true;
      npc.bond = clamp(npc.bond - 2, -100, 100);
      p.stress = clamp(p.stress + 4, 0, 100);
      title = `${npc.name} Brushed You Off`;
      body = `Stepped up outside ${spot}, but ${npc.name} kept responses one-word cold.`;
      quote = 'Not really in the mood right now.';
      deltas.push({ label: '-2 bond', tone: 'neg' }, { label: '+4 stress', tone: 'neutral' });
    }
  }

  if (!handledByGrudge) switch (action) {
    case 'talk': {
      const rum = generateWorldRumor(next, npc, rng);
      npc.rumor = rum;
      const comfortBonus = npcWasLowMood ? 3 : 0;
      npc.bond = clamp(npc.bond + 8 + comfortBonus, -100, 100);
      shiftNpcStats(npc, { stress: -6, mood: 7 });
      p.clout += isJailed || npc.age < 18 ? 0 : 1;
      if (isJailed) {
        title = npcJailed ? `Wrote ${npc.name}` : `Phone Call With ${npc.name}`;
        body = npc.age < 6
          ? `${npc.name} babbled happily through the handset while family held it up.`
          : `Checked in on the pod line while ${pr.subj} passed word: "${rum}"`;
        p.stress = clamp(p.stress - 6, 0, 100);
        deltas.push({ label: `+${8 + comfortBonus} bond`, tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
      } else if (npcJailed) {
        title = `Visited ${npc.name} at County`;
        body = `Sat across scratched plexiglass trading updates on the outside block.`;
        deltas.push({ label: `+${8 + comfortBonus} bond`, tone: 'pos' });
      } else if (remoteCityName) {
        title = `Called ${npc.name} (${remoteCityName})`;
        body = npc.age < 6
          ? `Video-called ${npc.name} while they ran around back in ${remoteCityName}.`
          : `Checked in over the phone with ${npc.name} out in ${remoteCityName}: "${rum}"`;
        deltas.push({ label: `+${8 + comfortBonus} bond`, tone: 'pos' }, { label: npcWasLowMood ? 'comforted' : 'long distance', tone: 'blue' });
      } else if (npc.age < 6) {
        title = `Played With ${npc.name}`;
        body = `Spent quiet time at home making ${npc.name} laugh.`;
        p.stress = clamp(p.stress - 8, 0, 100);
        deltas.push({ label: `+${8 + comfortBonus} bond`, tone: 'pos' }, { label: '-8 stress', tone: 'pos' });
      } else {
        title = `Talked With ${npc.name}`;
        body = npcWasLowMood
          ? `Checked on ${npc.name} outside ${spot} while ${pr.subj} got things off ${pr.poss} chest: "${rum}"`
          : `You and ${npc.name} talked outside ${spot} and caught up on the word: "${rum}"`;
        deltas.push({ label: `+${8 + comfortBonus} bond`, tone: 'pos' }, { label: npcWasLowMood ? 'comforted' : 'rumor learned', tone: 'blue' });
      }
      break;
    }
    case 'hang_out': {
      const cost = Math.min(p.cash, npc.age < 18 ? 12 : 18);
      p.cash -= cost;
      p.stress = clamp(p.stress - 14, 0, 100);
      p.food = clamp(p.food + (npc.age < 6 ? 6 : 16), 0, 100);
      const liftBonus = npcWasLowMood ? 5 : 0;
      npc.bond = clamp(npc.bond + 12 + liftBonus, -100, 100);
      shiftNpcStats(npc, { stress: -11, mood: 14 });
      title = npc.age < 6 ? `Spent Time With ${npc.name}` : `Hung Out With ${npc.name}`;
      body =
        npc.age < 6
          ? `Read stories, fed snacks, and watched ${npc.name} crash out early.`
          : npc.group === 'family'
            ? `Brought groceries up to the apartment and hung out across the kitchen table while the game played muted.`
            : `You hung out with ${npc.name} behind ${spot} and split a warm box of wings watching taillights pass.`;
      deltas.push({ label: `+${12 + liftBonus} bond`, tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
      if (liftBonus > 0) deltas.push({ label: 'cheered up', tone: 'blue' });
      if (cost > 0) deltas.push({ label: `-$${cost}`, tone: 'neg' });
      break;
    }
    case 'compliment':
      npc.bond = clamp(npc.bond + 9, -100, 100);
      shiftNpcStats(npc, { stress: -6, mood: 9 });
      if (isJailed) {
        title = `Wrote a Letter to ${npc.name}`;
        body = `Folded lined notebook paper cleanly and dropped it into Pod B mail.`;
      } else if (npcJailed) {
        title = `Sent Mail to ${npc.name}`;
        body = `Told ${pr.obj} to keep ${pr.poss} head up inside County.`;
      } else if (remoteCityName) {
        title = `Sent Note to ${npc.name}`;
        body = `Sent a clean text and check-in out to ${remoteCityName}.`;
      } else if (npc.age < 18) {
        title = `Encouraged ${npc.name}`;
        body = npc.isChild
          ? `Hype talk and proud parent energy made ${npc.name} smile big.`
          : `Kind words and big-cousin energy made ${npc.name} smile big.`;
      } else {
        title = `Gave ${npc.name} Props`;
        body = `Backed ${npc.name}'s name openly near ${spot}.`;
      }
      deltas.push({ label: '+9 bond', tone: 'pos' });
      break;
    case 'gift': {
      if (remoteCityName) {
        if (p.cash + p.bank < 35) return prev;
        const fromBank = Math.min(p.bank, 35);
        p.bank -= fromBank;
        p.cash -= 35 - fromBank;
      } else {
        if (p.cash < 35) return prev;
        p.cash -= 35;
      }
      const liftBonus = npcWasLowMood ? 6 : 0;
      npc.bond = clamp(npc.bond + 22 + liftBonus, -100, 100);
      shiftNpcStats(npc, { stress: -14, mood: 18 });
      if (npc.grudge !== 'blood') upgradeGrudge(npc, -18);
      if (npcJailed) {
        title = `Put $35 on ${npc.name}'s Books`;
        body = `Dropped commissary credit through the county kiosk.`;
      } else if (remoteCityName) {
        title = `Wired $35 Gift to ${npc.name}`;
        body = `Sent a $35 mobile transfer to ${npc.name} out in ${remoteCityName}.`;
      } else if (npc.age < 6) {
        title = `Bought Toys & Supplies for ${npc.name}`;
        body = `Picked up fresh clothes, snacks, and a new toy from the strip.`;
      } else {
        title = `Gave ${npc.name} a Gift`;
        body = npcWasLowMood
          ? `You gave ${npc.name} a $35 gift outside ${spot} — it genuinely lifted ${pr.poss} spirits.`
          : `You gave ${npc.name} a $35 gift bag outside ${spot}.`;
      }
      deltas.push({ label: '-$35', tone: 'neg' }, { label: `+${22 + liftBonus} bond`, tone: 'pos' });
      if (liftBonus > 0) deltas.push({ label: 'lifted spirits', tone: 'blue' });
      break;
    }
    case 'wire_cash': {
      if (p.cash + p.bank < 75) return prev;
      const fromBank = Math.min(p.bank, 75);
      p.bank -= fromBank;
      p.cash -= 75 - fromBank;
      npc.bond = clamp(npc.bond + 24, -100, 100);
      if (npc.grudge !== 'blood') upgradeGrudge(npc, -18);
      shiftNpcStats(npc, { stress: -16, mood: 20 });
      title = `Wired $75 to ${npc.name}`;
      body = `Transferred $75 directly to ${npc.name}'s card in ${remoteCityName ?? getSectorDisplayName(next, npc.sectorKey)}.`;
      deltas.push({ label: '-$75', tone: 'neg' }, { label: '+24 bond', tone: 'pos' });
      break;
    }
    case 'invite_city': {
      if (p.cash + p.bank < 60) return prev;
      const fromBank = Math.min(p.bank, 60);
      p.bank -= fromBank;
      p.cash -= 60 - fromBank;
      const activeKey = getActiveSectorKey(next);
      const fromCity = getSectorDisplayName(next, npc.sectorKey);
      const permanent = npc.group === 'partner' || npc.married || npc.engaged || npc.bond >= 60;
      const originKey = npc.homeSectorKey ?? getNpcSectorKey(npc);
      npc.sectorKey = activeKey;
      if (permanent) {
        npc.homeSectorKey = activeKey;
        npc.travelState = null;
        title = `${npc.name} Moved to ${next.city.name}`;
        body = `Covered $60 fare from ${fromCity}. ${npc.name} packed up and relocated to ${next.city.name} with you.`;
        deltas.push({ label: '-$60', tone: 'neg' }, { label: `moved → ${next.city.name}`, tone: 'blue' });
      } else {
        npc.homeSectorKey = originKey;
        npc.travelState = { kind: 'visiting', returnTurn: next.turn + 2, originSectorKey: originKey };
        title = `${npc.name} Visiting ${next.city.name} (2m)`;
        body = `Sent $60 fare from ${fromCity}. ${npc.name} arrived in ${next.city.name} for a 2-month visit.`;
        deltas.push({ label: '-$60', tone: 'neg' }, { label: 'visiting 2m', tone: 'blue' });
      }
      npc.bond = clamp(npc.bond + 12, -100, 100);
      shiftNpcStats(npc, { stress: -10, mood: 14 });
      break;
    }
    case 'dispatch_city': {
      const curKey = getActiveSectorKey(next);
      const landChoices = REGION_SLOTS.map((sl) => next.region?.sectors[sl.key]).filter(
        (sec): sec is NonNullable<typeof sec> => Boolean(sec && !isWaterSector(sec) && sec.key !== curKey)
      );
      const dest = landChoices[Math.floor(rng() * landChoices.length)];
      if (!dest) return prev;
      npc.homeSectorKey = npc.homeSectorKey ?? curKey;
      npc.sectorKey = dest.key;
      npc.travelState = { kind: 'visiting', returnTurn: next.turn + 2, originSectorKey: curKey };
      p.clout += 6;
      const hustleCut = npc.group === 'crew' ? 45 + Math.floor(rng() * 45) : 0;
      if (hustleCut > 0) {
        p.cash += hustleCut;
        p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      }
      title = `Sent ${npc.name} to ${dest.name}`;
      body = hustleCut > 0
        ? `Dispatched ${npc.name} across county lines to ${dest.name} for 2 months to handle runs (+$${hustleCut} advance).`
        : `Sent ${npc.name} out to ${dest.name} on a 2-month errand.`;
      deltas.push({ label: `sent → ${dest.name}`, tone: 'blue' }, { label: '+6 clout', tone: 'gold' });
      if (hustleCut > 0) deltas.push({ label: `+$${hustleCut}`, tone: 'pos' });
      break;
    }
    case 'ask_cash':
      if ((npcGrieving || (npc.stress ?? 0) >= 82) && rng() < 0.7) {
        shiftNpcStats(npc, { stress: 5, mood: -4 });
        title = `${npc.name} Refused to Lend Cash`;
        body = npcGrieving
          ? `${npc.name} is still dealing with recent loss and isn't in a place to give cash right now.`
          : `${npc.name} has too much pressure on ${pr.poss} plate right now to give cash.`;
        break;
      }
      if (isJailed && next.prison) {
        if (npc.bond >= 20 && !npcJailed && npc.age >= 18) {
          const give = 25 + Math.floor(rng() * 35);
          next.prison.commissaryBalance += give;
          npc.bond = clamp(npc.bond - 6, -100, 100);
          shiftNpcStats(npc, { stress: 6, mood: -4 });
          title = `${npc.name} Sent $${give} Commissary`;
          body = `Dropped $${give} onto your County books for ramen, soap, and sick call.`;
          deltas.push({ label: `+$${give} comm`, tone: 'pos' }, { label: '-6 bond', tone: 'neutral' });
        } else {
          title = `${npc.name} Refused to Lend Cash`;
          body = `Said ${pr.subj} is tight on cash right now.`;
        }
      } else if (npc.bond >= (remoteCityName ? 20 : 28) && !npcJailed && npc.age >= 18) {
        const give = 40 + Math.floor(rng() * 55);
        if (remoteCityName) {
          p.bank += give;
        } else {
          p.cash += give;
        }
        p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
        npc.bond = clamp(npc.bond - 8, -100, 100);
        shiftNpcStats(npc, { stress: 7, mood: -5 });
        title = remoteCityName ? `${npc.name} Wired You $${give}` : `${npc.name} Gave You $${give}`;
        body = remoteCityName
          ? `${npc.name} sent $${give} to your checking account from ${remoteCityName}.`
          : `${npc.name} handed you $${give} in folded bills outside ${spot}.`;
        deltas.push({ label: remoteCityName ? `+$${give} bank` : `+$${give}`, tone: 'pos' }, { label: '-8 bond', tone: 'neutral' });
      } else {
        title = `${npc.name} Refused to Lend Cash`;
        body = `Said ${pr.subj} is tight on bills too.`;
      }
      break;
    case 'crash_couch':
      if (npc.bond < 15 || npc.age < 18 || isJailed || npcJailed) return prev;
      p.hp = clamp(p.hp + 14, 0, p.maxHp);
      p.heat = clamp(p.heat - 10, 0, 100);
      p.stress = clamp(p.stress - 12, 0, 100);
      title = `Crashed on ${npc.name}'s Couch`;
      body = `Slept off the grid at ${npc.name}'s place near ${spot}.`;
      deltas.push({ label: '+14 hp', tone: 'pos' }, { label: '-10 heat', tone: 'pos' });
      break;
    case 'job_plug':
      if (npc.bond < 20) return prev;
      const offer = JOBS.filter((j) => j.cloutReq <= p.clout + 18 && p.heat <= j.maxHeat + 10).pop() ?? JOBS[0];
      p.jobId = offer.id;
      p.jobTenureMonths = 0;
      p.jobSectorKey = getActiveSectorKey(prev);
      p.jobAwayMonths = 0;
      title = `Got a Job Through ${npc.name}`;
      body = `${npc.name} vouched you in as a ${offer.title} outside ${spot}.`;
      deltas.push({ label: offer.title, tone: 'blue' });
      break;
    case 'borrow_car':
      if (npc.bond < 25) return prev;
      p.hasCar = true;
      p.carLoanNpcId = npc.id;
      title = `Borrowed ${npc.name}'s Car`;
      body = `${npc.name} tossed you the keys across the table at ${spot}.`;
      deltas.push({ label: '+car (1 mo)', tone: 'blue' });
      break;
    case 'lay_low':
      p.heat = clamp(p.heat - 18, 0, 100);
      p.stress = clamp(p.stress - 14, 0, 100);
      title = `Laid Low With ${npc.name}`;
      body = `Phones off behind the blinds at ${spot}.`;
      deltas.push({ label: '-18 heat', tone: 'pos' });
      break;
    case 'post_bail': {
      const bailCost = Math.max(200, (npc.prisonMonths || 3) * 90);
      if (p.cash + p.bank < bailCost) return prev;
      const fromBank = Math.min(p.bank, bailCost);
      p.bank -= fromBank;
      p.cash -= bailCost - fromBank;
      npc.inPrison = false;
      npc.prisonMonths = 0;
      npc.bond = clamp(npc.bond + 28, -100, 100);
      upgradeGrudge(npc, -20);
      shiftNpcStats(npc, { stress: -26, mood: 28 });
      p.clout += 10;
      title = `Bailed Out ${npc.name} ($${bailCost})`;
      body = `Signed the bond desk slip at County Courthouse and picked up ${npc.name} outside Gate B.`;
      quote = 'You came through when nobody else answered the phone.';
      deltas.push({ label: `-$${bailCost}`, tone: 'neg' }, { label: '+28 bond', tone: 'pos' }, { label: 'released', tone: 'blue' });
      break;
    }
    case 'breakout_npc': {
      category = 'conflict';
      const odds = clamp(0.38 + (p.skills?.street ?? 0) * 0.004 + (p.gangId ? 0.14 : 0) + (carry ? 0.12 : 0), 0.25, 0.85);
      if (rng() < odds) {
        npc.inPrison = false;
        npc.prisonMonths = 0;
        npc.bond = clamp(npc.bond + 40, -100, 100);
        shiftNpcStats(npc, { stress: -20, mood: 24 });
        p.heat = clamp(p.heat + 34, 0, 100);
        p.clout += 26;
        p.wantedFugitive = true;
        title = `Broke ${npc.name} Out of Transfer Van!`;
        body = `Boxed the county transport van on Oak & 5th and pulled ${npc.name} into the back seat.`;
        quote = 'Drive! Don’t slow down till the highway!';
        deltas.push({ label: 'jailbreak!', tone: 'gold' }, { label: '+34 heat', tone: 'heat' }, { label: '+40 bond', tone: 'pos' });
      } else {
        const dmg = 20;
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.heat = clamp(p.heat + 36, 0, 100);
        p.bruises = Math.min(3, p.bruises + 2);
        title = `Jailbreak Attempt Blown (${npc.name})`;
        body = 'Escort deputies fired warning shots over the bumper; peeled out under sirens.';
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: '+36 heat', tone: 'heat' });
      }
      break;
    }
    case 'flirt': {
      if (isBiologicalKin(next, npc)) return prev;
      const committed = getPrimaryCommittedPartner(next);
      npc.romance = clamp(npc.romance + 16, 0, 100);
      shiftNpcStats(npc, { stress: -5, mood: 8 });
      if (committed && committed.id !== npc.id) {
        npc.affairWithPlayer = true;
        committed.suspicion = clamp((committed.suspicion ?? 0) + 12, 0, 100);
        shiftNpcStats(committed, { stress: 4, mood: -4 });
        p.cheatingCount = (p.cheatingCount ?? 0) + 1;
        deltas.push({ label: 'side flirt', tone: 'heat' });
      }
      title = `Flirted With ${npc.name}`;
      body =
        isJailed && npcJailed
          ? 'Shared quiet laughs by the dayroom bleachers inside County Pod B.'
          : `Shared quiet laughs under the warm awning outside ${spot}.`;
      deltas.push({ label: '+16 romance', tone: 'purple' });
      break;
    }
    case 'date': {
      if (isBiologicalKin(next, npc)) return prev;
      const committed = getPrimaryCommittedPartner(next);
      const pay = Math.min(p.cash, 45);
      p.cash -= pay;
      npc.romance = clamp(npc.romance + 22, 0, 100);
      npc.bond = clamp(npc.bond + 14, -100, 100);
      shiftNpcStats(npc, { stress: -10, mood: 15 });
      if (committed && committed.id !== npc.id) {
        npc.affairWithPlayer = true;
        committed.suspicion = clamp((committed.suspicion ?? 0) + 20, 0, 100);
        shiftNpcStats(committed, { stress: 6, mood: -6 });
        p.cheatingCount = (p.cheatingCount ?? 0) + 1;
        // Keep side affairs out of the primary `partner` group to enforce the single-partner invariant
        deltas.push({ label: 'affair secret', tone: 'heat' });
      } else if (npc.romance >= 40) {
        for (const x of next.npcs) {
          if (x.id !== npc.id && x.group === 'partner' && !x.married && !x.engaged) x.group = 'homie';
        }
        npc.group = 'partner';
        p.partnerNpcId = npc.id;
      }
      title = `Date Night With ${npc.name}`;
      body = `Corner booth by rain-slick glass at ${spot}.`;
      deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+22 romance', tone: 'purple' });
      break;
    }
    case 'make_love': {
      if (isBiologicalKin(next, npc) || npc.romance < 35) return prev;
      const committed = getPrimaryCommittedPartner(next);
      npc.romance = clamp(npc.romance + 15, 0, 100);
      shiftNpcStats(npc, { stress: -14, mood: 18 });
      p.stress = clamp(p.stress - 24, 0, 100);
      if (committed && committed.id !== npc.id) {
        npc.affairWithPlayer = true;
        committed.suspicion = clamp((committed.suspicion ?? 0) + 28, 0, 100);
        shiftNpcStats(committed, { stress: 8, mood: -8 });
        p.cheatingCount = (p.cheatingCount ?? 0) + 1;
        deltas.push({ label: 'cheated', tone: 'heat' });
      }
      title = isJailed && npcJailed ? `Hooked Up With ${npc.name}` : `Had Sex With ${npc.name}`;
      body =
        isJailed && npcJailed
          ? `You and ${npc.name} ducked into the laundry room blind spot after evening count.`
          : `You and ${npc.name} locked the door early and spent an intimate night together.`;
      deltas.push({ label: '-24 stress', tone: 'pos' });
      const wasAffair = Boolean(committed && committed.id !== npc.id);
      // Conception is strictly man + woman and stays hidden until discovery month (no spoiler delta).
      maybeStartPregnancy(next, npc, wasAffair, isJailed && npcJailed, rng);
      break;
    }
    case 'propose': {
      if (isBiologicalKin(next, npc) || npc.romance < 70 || npc.engaged || npc.married) return prev;
      if (next.npcs.some((x) => x.alive && (x.married || x.engaged) && x.id !== npc.id)) return prev;
      const committed = getPrimaryCommittedPartner(next);
      if (committed && committed.id !== npc.id) {
        committed.suspicion = clamp((committed.suspicion ?? 0) + 35, 0, 100);
      }
      for (const x of next.npcs) {
        if (x.id !== npc.id && x.group === 'partner' && !x.married && !x.engaged) x.group = 'homie';
      }
      npc.engaged = true;
      npc.affairWithPlayer = false;
      npc.group = 'partner';
      shiftNpcStats(npc, { stress: -12, mood: 20, forceTrack: true });
      p.partnerNpcId = npc.id;
      title = `Engaged to ${npc.name}`;
      body = `${npc.name} said yes under the streetlights outside ${spot}.`;
      deltas.push({ label: 'engaged', tone: 'gold' });
      break;
    }
    case 'marry': {
      if (isBiologicalKin(next, npc) || !npc.engaged || npc.married) return prev;
      if (next.npcs.some((x) => x.alive && x.married && x.id !== npc.id)) return prev;
      const cost = Math.min(p.cash, 180);
      p.cash -= cost;
      for (const x of next.npcs) {
        if (x.id !== npc.id && x.group === 'partner' && !x.married && !x.engaged) x.group = 'homie';
      }
      npc.married = true;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.group = 'partner';
      npc.bond = clamp(npc.bond + 24, -100, 100);
      npc.romance = 100;
      shiftNpcStats(npc, { stress: -22, mood: 28, forceTrack: true });
      p.partnerNpcId = npc.id;
      p.clout += 12;
      p.stress = clamp(p.stress - 20, 0, 100);
      title = `Married ${npc.name}!`;
      body = `Family pulled up, music played late, and you locked it in officially. Shared household income starts next month.`;
      next.banners.unshift({ id: uid('bn'), title: 'Married!', detail: `${p.name} & ${npc.name}`, tone: 'gold' });
      deltas.push({ label: 'married', tone: 'gold' }, { label: '+$110+/mo', tone: 'blue' });
      break;
    }
    case 'break_up':
      if (npc.group !== 'partner' || npc.married) return prev;
      npc.romance = 0;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.suspicion = 0;
      npc.group = 'homie';
      npc.bond = clamp(npc.bond - 32, -100, 100);
      shiftNpcStats(npc, { stress: 20, mood: -24 });
      if (p.partnerNpcId === npc.id) {
        const nextMain = next.npcs.find((x) => x.alive && x.id !== npc.id && x.group === 'partner');
        p.partnerNpcId = nextMain?.id ?? null;
      }
      p.stress = clamp(p.stress + 12, 0, 100);
      title = `Broke Up With ${npc.name}`;
      body = `Packed the extra hoodie by the door and called it quits.`;
      deltas.push({ label: 'single', tone: 'neutral' }, { label: '-32 bond', tone: 'neg' });
      break;
    case 'divorce': {
      if (!npc.married) return prev;
      const splitCash = Math.floor(p.cash * 0.35);
      const splitBank = Math.floor(p.bank * 0.35);
      p.cash -= splitCash;
      p.bank -= splitBank;
      npc.married = false;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.suspicion = 0;
      npc.romance = 0;
      npc.group = 'homie';
      npc.bond = clamp(npc.bond - 55, -100, 100);
      upgradeGrudge(npc, 30);
      shiftNpcStats(npc, { stress: 30, mood: -32 });
      if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
      p.stress = clamp(p.stress + 26, 0, 100);
      title = `Divorced ${npc.name}`;
      body = `Signed papers downtown. Split -$${splitCash + splitBank} across cash and checking.`;
      deltas.push({ label: `-$${splitCash + splitBank}`, tone: 'neg' }, { label: 'divorced', tone: 'heat' });
      break;
    }
    case 'argue':
      category = 'conflict';
      npc.bond = clamp(npc.bond - 22, -100, 100);
      upgradeGrudge(npc, 18);
      shiftNpcStats(npc, { stress: 14, mood: -16 });
      title = remoteCityName ? `Argued With ${npc.name} (Phone)` : `Argued With ${npc.name}`;
      body = remoteCityName
        ? `Arguments snapped back and forth over the phone across ${remoteCityName}.`
        : `Voices echoed hard across ${spot}.`;
      deltas.push({ label: '-22 bond', tone: 'neg' }, { label: `grudge: ${npc.grudge}`, tone: 'heat' });
      break;
    case 'intimidate': {
      category = 'conflict';
      const perc = getPerceptionBonus(p);
      if (p.clout + perc.intimidateBonus + (carry ? 22 : 0) >= 24 + rng() * 35) {
        p.clout += 10;
        p.heat = clamp(p.heat + 7, 0, 100);
        upgradeGrudge(npc, 20);
        shiftNpcStats(npc, { stress: 18, mood: -16 });
        title = `Backed ${npc.name} Down`;
        body = `${carry ? `Flashed your ${carry.name} under your coat at ${spot}.` : perc.frame === 'hulking' || perc.frame === 'unit' ? `Towered over ${pr.obj} at ${spot}.` : `Stepped into ${pr.poss} space at ${spot}.`} ${pr.subj} blinked first.`;
        deltas.push({ label: '+10 clout', tone: 'gold' });
      } else {
        p.clout = Math.max(0, p.clout - 4);
        shiftNpcStats(npc, { stress: 6, mood: -4 });
        title = `${npc.name} Held Ground`;
        body = perc.limp
          ? `${npc.name} clocked your limp and laughed you off.`
          : 'Stood square on concrete and laughed you off.';
        deltas.push({ label: '-4 clout', tone: 'neg' });
      }
      break;
    }
    case 'beat_up': {
      category = 'conflict';
      const perc = getPerceptionBonus(p);
      const wepBoost = carry ? Math.round(carry.damage * 0.45) : 0;
      const dmg = Math.max(2, (npc.group === 'rival' ? 14 : 6) - Math.round(wepBoost * 0.25) - Math.round(perc.intimidateBonus * 0.12));
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      p.bruises = Math.min(3, p.bruises + 1);
      if (p.hp < 55 && p.scars < 3) p.scars += 1;
      p.clout += 14;
      p.heat = clamp(p.heat + 16, 0, 100);
      p.karma = clamp((p.karma ?? 0) - 8, -100, 100);
      const hadAmmo = Boolean(carry && (carry.maxAmmo === 0 || carry.ammo > 0));
      const roundsFired = Boolean(carry && carry.kind !== 'melee' && carry.ammo > 0);
      if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
      if (roundsFired) markCarryWeaponHot(next, 1);
      const wear = damageCarryWeapon(next, 6, rng);
      if (wear.broke && wear.name) deltas.push({ label: `${wear.name} broke`, tone: 'neg' });

      const targetDmg = 36 + wepBoost + Math.max(0, Math.round(perc.intimidateBonus * 0.8));
      npc.hp = clamp(npc.hp - targetDmg, 0, 100);
      npc.bruises = Math.min(3, npc.bruises + 2);

      const lethal = rollConflictLethality({
        weapon: hadAmmo ? carry : null,
        roundsFired,
        targetHpAfter: npc.hp,
        context: isJailed && npcJailed ? 'pod_fight' : 'street_fight',
        rng,
      });

      if (lethal.fatal) {
        npc.hp = 0;
        npc.alive = false;
        npc.inPrison = false;
        npc.prisonMonths = 0;
        npc.married = false;
        npc.engaged = false;
        npc.affairWithPlayer = false;
        npc.cheatedOnPlayer = false;
        npc.suspicion = 0;
        if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
        reclaimOrDropNpcWeapons(next, npc, 'death_hostile');
        applyBereavementShock(next, npc);
        if (next.prison?.podNpcIds) {
          next.prison.podNpcIds = next.prison.podNpcIds.filter((id) => id !== npc.id);
        }
        p.kills += 1;
        p.heat = clamp(p.heat + (roundsFired ? 18 : 12), 0, 100);
        recordPlayerCrime(p, 'murder');
        if (isJailed && npcJailed && next.prison) {
          next.prison.solitaryMonths = Math.max(next.prison.solitaryMonths, 3);
          next.prison.monthsLeft += 4;
          next.prison.totalSentence += 4;
          p.prisonMonths = next.prison.monthsLeft;
          deltas.push({ label: '+4m sentence', tone: 'heat' }, { label: '3m solitary', tone: 'neg' });
        }
        title = `FATAL · Killed ${npc.name}`;
        body = roundsFired
          ? `Shots rang out ${isJailed && npcJailed ? 'inside County Pod B' : `outside ${spot}`} — ${npc.name} didn’t survive.`
          : `The beating turned fatal ${isJailed && npcJailed ? 'inside County Pod B' : `outside ${spot}`} — ${npc.name} never got back up.`;
        quote = '';
        deltas.push({ label: '+1 kill', tone: 'heat' }, { label: roundsFired ? 'iron hot' : 'manslaughter', tone: 'neg' });
        if (dmg >= 10 && rng() < 0.35) {
          if (!p.injuries) p.injuries = [];
          const inj = createInjury('fight', rng);
          p.injuries.push(inj);
          deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
        }
        break;
      }

      // Non-fatal outcome (no longer forced above 10 HP — can drop to critical 1–15)
      recordPlayerCrime(p, 'assault');
      upgradeGrudge(npc, 36);
      shiftNpcStats(npc, { stress: 24, mood: -26 });
      if (dmg >= 10 && rng() < 0.35) {
        if (!p.injuries) p.injuries = [];
        const inj = createInjury('fight', rng);
        p.injuries.push(inj);
        deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
      }
      if (isJailed && npcJailed && next.prison) {
        if (rng() < 0.45) {
          next.prison.solitaryMonths = Math.max(next.prison.solitaryMonths, 1);
          deltas.push({ label: '1m solitary', tone: 'heat' });
        }
      }
      title =
        isJailed && npcJailed
          ? `Pod Fight With ${npc.name}`
          : carry
            ? `Attacked ${npc.name} (${carry.name})`
            : `Beat Down ${npc.name}`;
      body = isJailed && npcJailed
        ? `Swung on ${npc.name} inside County Pod B${npc.hp <= 15 ? ' — left them critical.' : '.'}`
        : `Caught ${npc.name} outside ${spot}${npc.hp <= 15 ? ' — left them barely breathing.' : '.'}`;
      deltas.push({ label: '+14 clout', tone: 'gold' }, { label: `-${dmg} hp`, tone: 'neg' }, { label: `grudge: ${npc.grudge}`, tone: 'neg' });
      break;
    }
    case 'rob': {
      category = 'conflict';
      if (isJailed && npcJailed && next.prison) {
        const commHaul = 12 + Math.floor(rng() * 24);
        next.prison.commissaryBalance += commHaul;
        upgradeGrudge(npc, 40);
        shiftNpcStats(npc, { stress: 20, mood: -22 });
        if (rng() < 0.35) {
          next.prison.solitaryMonths = Math.max(next.prison.solitaryMonths, 1);
          deltas.push({ label: '1m solitary', tone: 'heat' });
        }
        title = `Taxed ${npc.name}'s Commissary`;
        body = `Pressed ${npc.name} near the kiosk and took $${commHaul} in ramen credit.`;
        deltas.push({ label: `+$${commHaul} comm`, tone: 'pos' }, { label: 'grudge +', tone: 'neg' });
        break;
      }
      const haul = 55 + Math.floor(rng() * 115) + (carry ? 40 : 0);
      p.cash += haul;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.heat = clamp(p.heat + 20, 0, 100);
      recordPlayerCrime(p, 'robbery');
      upgradeGrudge(npc, 44);
      shiftNpcStats(npc, { stress: 22, mood: -24 });
      title = `Ran ${npc.name}'s Pockets`;
      body = `Stripped $${haul} behind ${spot}.`;
      deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+20 heat', tone: 'heat' });
      break;
    }
    case 'set_up':
      category = 'law';
      npc.inPrison = true;
      npc.prisonMonths = 4 + Math.floor(rng() * 6);
      upgradeGrudge(npc, 65);
      shiftNpcStats(npc, { stress: 32, mood: -34 });
      reclaimOrDropNpcWeapons(next, npc, 'prison');
      title = `Set Up ${npc.name}`;
      body = `Tipped off the right plates outside ${spot}.`;
      quote = 'When I walk out of county, remember this.';
      deltas.push({ label: `${npc.prisonMonths}m county`, tone: 'blue' }, { label: 'blood grudge', tone: 'neg' });
      break;
    case 'tax_npc': {
      category = 'money';
      const haul = 45 + Math.floor(rng() * 75) + (npc.crewRank >= 3 ? 40 : 0) + (p.gangId ? 20 : 0);
      p.cash += haul;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.clout += 6;
      p.heat = clamp(p.heat + 10, 0, 100);
      npc.bond = clamp(npc.bond - 18, -100, 100);
      upgradeGrudge(npc, 22);
      shiftNpcStats(npc, { stress: 16, mood: -18 });
      recordPlayerCrime(p, 'robbery');
      title = `Taxed ${npc.name}`;
      body = `Collected $${haul} street tax off ${npc.name} near ${spot}.`;
      deltas.push({ label: `+$${haul}`, tone: 'gold' }, { label: '+10 heat', tone: 'heat' }, { label: '-18 bond', tone: 'neg' });
      break;
    }
    case 'hush_money': {
      category = 'law';
      const fee = 95;
      if (p.cash + p.bank < fee) return prev;
      const fromBank = Math.min(p.bank, fee);
      p.bank -= fromBank;
      p.cash -= fee - fromBank;
      npc.bond = clamp(npc.bond + 10, -100, 100);
      npc.grudgeScore = clamp(npc.grudgeScore - 26, 0, 100);
      if (npc.grudgeScore < 16) npc.grudge = 'none';
      else if (npc.grudgeScore < 42) npc.grudge = 'tension';
      else if (npc.grudgeScore < 75) npc.grudge = 'beef';
      p.heat = clamp(p.heat - 10, 0, 100);
      if (next.pendingTrial) {
        next.pendingTrial.evidence = clamp(next.pendingTrial.evidence - 10, 12, 98);
      }
      title = remoteCityName ? `Wired Hush Money to ${npc.name}` : `Paid Hush Money to ${npc.name}`;
      body = remoteCityName
        ? `Wired $${fee} to ${npc.name} in ${remoteCityName} to stay quiet when detectives ask questions.`
        : `Slid $${fee} to keep ${npc.name}'s lips zipped when detectives roll through ${spot}.`;
      quote = 'Didn’t see a thing.';
      deltas.push({ label: `-$${fee}`, tone: 'neg' }, { label: '-10 heat', tone: 'pos' }, { label: '-grudge', tone: 'pos' });
      break;
    }
    case 'contract_hit': {
      category = 'conflict';
      const isCrewed = Boolean(p.gangId);
      const fee = isCrewed ? 140 : 320;
      if (p.cash + p.bank < fee) return prev;
      const fromBank = Math.min(p.bank, fee);
      p.bank -= fromBank;
      p.cash -= fee - fromBank;
      p.karma = clamp((p.karma ?? 0) - 24, -100, 100);
      p.heat = clamp(p.heat + 20, 0, 100);
      recordPlayerCrime(p, 'murder');
      const odds = clamp((isCrewed ? 0.62 : 0.52) + (p.skills?.street ?? 12) * 0.002 + p.clout * 0.001, 0.35, 0.88);
      if (rng() < odds) {
        npc.alive = false;
        npc.hp = 0;
        npc.married = false;
        npc.engaged = false;
        npc.affairWithPlayer = false;
        npc.cheatedOnPlayer = false;
        npc.suspicion = 0;
        if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
        reclaimOrDropNpcWeapons(next, npc, 'death_hostile');
        applyBereavementShock(next, npc);
        p.clout += 22;
        if (gang) {
          const elim = eliminateGangLeader(next, gang, npc, `Contract hit paid by ${p.name}.`);
          if (elim.wipedOut) {
            deltas.push({ label: `${gang.tag} wiped out`, tone: 'purple' });
          }
          const playerGang = p.gangId ? next.gangs.find((g) => g.id === p.gangId) : null;
          if (playerGang && gang.id !== playerGang.id) {
            shiftPairRelation(playerGang, gang, -45, next.turn, { reason: 'Contract hit on member' });
          }
          gang.grudge = 'blood';
          gang.relation = clamp(gang.relation - 35, -100, 100);
        }
        const refTile = next.tiles.find((t) => t.id === npc.tileId) ?? next.tiles.find((t) => t.id === p.homeTileId);
        if (refTile) {
          next.memorials.push({
            id: uid('mur'),
            name: npc.name,
            tileId: refTile.id,
            col: refTile.col,
            row: refTile.row,
            yearDied: next.timeline_year,
            cause: 'Contract hit',
            rank: npc.role,
            gangColor: gang?.color ?? null,
            gangTag: gang?.tag ?? null,
            deceasedRole: npc.crewRank >= 5 ? 'rival_boss' : npc.group === 'family' ? 'player_family' : undefined,
            sectorKey: regionOn ? getNpcSectorKey(npc) : undefined,
          });
        }
        title = `Contract Fulfilled: ${npc.name}`;
        body = remoteCityName
          ? `Paid $${fee} out-of-city (${isCrewed ? 'crew runner' : 'solo broker'}) — ${npc.name} was caught slippin' in ${remoteCityName}.`
          : `Paid $${fee} (${isCrewed ? 'crew runner' : 'solo broker'}) — ${npc.name} never made it home from ${spot}.`;
        deltas.push({ label: `-$${fee}`, tone: 'neg' }, { label: '+22 clout', tone: 'gold' }, { label: '+20 heat', tone: 'heat' });
      } else {
        upgradeGrudge(npc, 70);
        p.heat = clamp(p.heat + 10, 0, 100);
        title = `Contract Hit Botched (${npc.name})`;
        body = `${npc.name} dodged the setup outside ${spot} and knows someone put money on ${pr.poss} head.`;
        deltas.push({ label: `-$${fee}`, tone: 'neg' }, { label: 'blood grudge', tone: 'neg' }, { label: '+30 heat', tone: 'heat' });
      }
      break;
    }
    case 'kill': {
      category = 'conflict';
      if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
      if (carry && carry.kind !== 'melee') markCarryWeaponHot(next, 2);
      markActiveVehicleHot(next);
      damageCarryWeapon(next, 9, rng);
      npc.alive = false;
      npc.hp = 0;
      npc.married = false;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.cheatedOnPlayer = false;
      npc.suspicion = 0;
      if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
      reclaimOrDropNpcWeapons(next, npc, 'death_hostile');
      applyBereavementShock(next, npc);
      npc.grudge = 'blood';
      npc.grudgeScore = 100;
      p.kills += 1;
      recordPlayerCrime(p, 'murder');
      p.clout += 28;
      p.heat = clamp(p.heat + 38, 0, 100);
      if (gang) {
        const elim = eliminateGangLeader(next, gang, npc, `Killed by ${p.name} outside ${spot}.`);
        if (elim.wipedOut) {
          deltas.push({ label: `${gang.tag} wiped out`, tone: 'purple' });
        }
        const playerGang = p.gangId ? next.gangs.find((g) => g.id === p.gangId) : null;
        if (playerGang && gang.id !== playerGang.id) {
          shiftPairRelation(playerGang, gang, -50, next.turn, { reason: `Player killed ${npc.name}` });
        }
        gang.grudge = 'blood';
        gang.relation = clamp(gang.relation - 50, -100, 100);
        for (const o of next.npcs) {
          if (o.alive && o.gangId === gang.id) {
            o.grudge = 'blood';
            o.grudgeScore = 95;
          }
        }
      }
      if (rng() < 0.25) {
        addHealthCondition(next, 'ptsd');
      }
      {
        const refTile = next.tiles.find((t) => t.id === npc.tileId) ?? next.tiles.find((t) => t.id === p.homeTileId);
        if (refTile) {
          next.memorials.push({
            id: uid('mur'),
            name: npc.name,
            tileId: refTile.id,
            col: refTile.col,
            row: refTile.row,
            yearDied: next.timeline_year,
            cause: `Killed by ${p.name}`,
            rank: npc.role,
            gangColor: gang?.color ?? null,
            gangTag: gang?.tag ?? null,
            deceasedRole: npc.crewRank >= 5 ? 'rival_boss' : npc.group === 'family' ? 'player_family' : undefined,
            sectorKey: regionOn ? getNpcSectorKey(npc) : undefined,
          });
        }
      }
      title = `${npc.name} Dead`;
      body = `Cold silence swept ${spot} after taillights vanished.`;
      quote = '…';
      deltas.push({ label: '+1 kill', tone: 'neg' }, { label: '+38 heat', tone: 'heat' }, { label: 'crew: blood', tone: 'neg' });
      break;
    }
    case 'recruit': {
      const isFamilyTeen = npc.group === 'family' && npc.age >= 15 && npc.age < 18;
      if (npc.age < 15 || !p.gangId || npc.bond < 20 || (npc.group === 'family' && !isFamilyTeen) || npc.gangId === p.gangId) return prev;
      const playerGang = next.gangs.find((g) => g.id === p.gangId);
      if (!playerGang) return prev;
      const oldGang = npc.gangId ? next.gangs.find((g) => g.id === npc.gangId) ?? null : null;
      const isLoyal = Boolean(npc.traits?.includes('loyal'));
      const isGreedy = Boolean(npc.traits?.includes('greedy'));
      const isHothead = Boolean(npc.traits?.includes('hothead'));
      const oldTreaty = oldGang ? getPairTreaty(playerGang, oldGang.id).status : 'neutral';

      let odds = 0.58 + (npc.bond - 20) * 0.008 + p.clout * 0.002 + p.streetRankIndex * 0.05;
      if (oldGang) {
        odds -= 0.26;
        if (npc.name === oldGang.leaderName) odds -= 0.35;
        else if (npc.crewRank >= 4) odds -= 0.18;
        else if (npc.crewRank >= 3) odds -= 0.12;
        if (oldTreaty === 'beef') odds -= 0.1;
        if (oldTreaty === 'blood' || oldTreaty === 'war') odds -= 0.24;
      }
      if (isLoyal) odds += oldGang ? -0.18 : 0.1;
      if (isGreedy) odds += p.clout >= 40 || p.streetRankIndex >= 2 ? 0.12 : -0.08;
      if (isHothead) odds -= 0.08;
      odds -= npc.grudgeScore * 0.006;
      odds = clamp(odds, 0.12, 0.92);

      if (rng() < odds) {
        const oldRoleLabel = npc.role;
        const oldGangTag = oldGang?.tag;
        if (oldGang) {
          if (oldGang.leaderName === npc.name) {
            oldGang.leaderName = '';
            oldGang.leaderVacancyUntilTurn = next.turn + 1;
          }
          oldGang.cohesion = clamp((oldGang.cohesion ?? 0.78) - 0.08, 0.2, 1);
          shiftPairRelation(playerGang, oldGang, -14, next.turn, { reason: `Poached ${npc.name}` });
        }
        const startRank = oldGang ? clamp(Math.max(1, Math.min(2, npc.crewRank - 1)), 1, 2) : 1;
        if (!isFamilyTeen) npc.group = 'crew';
        npc.gangId = p.gangId;
        npc.crewRank = startRank;
        npc.role = `${playerGang.tag} ${getRankLabel(playerGang, startRank)}`;
        npc.bond = clamp(npc.bond + 10, -100, 100);
        p.clout += oldGang ? 18 : 12;
        if (isFamilyTeen) {
          p.stress = clamp(p.stress + 14, 0, 100);
          p.heat = clamp(p.heat + 6, 0, 100);
        }
        if (oldGang) syncGangLeadersFromNpcs(next, oldGang, rng);
        syncGangLeadersFromNpcs(next, playerGang, rng);
        title = `Recruited ${npc.name}`;
        body = oldGang
          ? `Flipped ${npc.name} (ex-${oldGangTag} ${oldRoleLabel}) — now running as ${npc.role} under ${playerGang.name}.`
          : isFamilyTeen
            ? `Brought your own young blood into ${playerGang.name} as ${npc.role}. Household stress and precinct eyes jumped immediately.`
            : `Tied the bandana around ${pr.poss} collar behind ${spot}. Now repping ${npc.role}.`;
        deltas.push(
          { label: npc.role, tone: 'purple' },
          { label: `+${oldGang ? 18 : 12} clout`, tone: 'gold' },
          ...(isFamilyTeen ? [{ label: '+14 stress', tone: 'neutral' as const }, { label: '+6 heat', tone: 'heat' as const }] : [])
        );
      } else {
        npc.bond = clamp(npc.bond - (oldGang ? 10 : 6), -100, 100);
        if (oldGang) upgradeGrudge(npc, 10);
        if (isFamilyTeen) {
          p.stress = clamp(p.stress + 8, 0, 100);
        }
        const reason = oldGang
          ? isLoyal
            ? `Refused to flip on ${oldGang.tag} — stays loyal to ${pr.poss} old set.`
            : npc.crewRank >= 3
              ? `Not trading ${pr.poss} rank in ${oldGang.tag} for a fresh stripe.`
              : `Turned down the offer to leave ${oldGang.tag} right now.`
          : isGreedy
            ? `Shrugged off the pitch — wants more clout and money behind ${playerGang.tag} first.`
            : `Passed on wearing ${playerGang.tag} colors for now.`;
        title = `${npc.name} Declined Recruit`;
        body = `${reason} (${Math.round(odds * 100)}% odds)`;
        quote = oldGang ? `I already rep ${oldGang.tag}.` : 'Not ready to tie my name to a set yet.';
        deltas.push(
          { label: 'declined', tone: 'neg' },
          { label: `${oldGang ? '-10' : '-6'} bond`, tone: 'neg' },
          ...(isFamilyTeen ? [{ label: '+8 stress', tone: 'neutral' as const }] : [])
        );
      }
      break;
    }
    case 'promote': {
      if (npc.gangId !== p.gangId || !p.gangId || npc.crewRank >= 4) return prev;
      const playerGang = next.gangs.find((g) => g.id === p.gangId);
      if (!playerGang || playerGang.leaderName !== p.name || npc.name === playerGang.leaderName) return prev;
      npc.crewRank = clamp(npc.crewRank + 1, 1, 4);
      npc.role = `${playerGang.tag} ${getRankLabel(playerGang, npc.crewRank)}`;
      npc.bond = clamp(npc.bond + 18, -100, 100);
      shiftNpcStats(npc, { stress: -10, mood: 16 });
      syncGangLeadersFromNpcs(next, playerGang, rng);
      title = `Promoted ${npc.name}`;
      body = `Bumped ${pr.obj} up to ${npc.role}.`;
      deltas.push({ label: npc.role, tone: 'gold' });
      break;
    }
    case 'demote': {
      if (npc.gangId !== p.gangId || !p.gangId || npc.crewRank <= 1) return prev;
      const playerGang = next.gangs.find((g) => g.id === p.gangId);
      if (!playerGang || playerGang.leaderName !== p.name || npc.name === playerGang.leaderName) return prev;
      npc.crewRank = clamp(npc.crewRank - 1, 1, 4);
      npc.role = `${playerGang.tag} ${getRankLabel(playerGang, npc.crewRank)}`;
      npc.bond = clamp(npc.bond - 24, -100, 100);
      upgradeGrudge(npc, 26);
      shiftNpcStats(npc, { stress: 18, mood: -20 });
      syncGangLeadersFromNpcs(next, playerGang, rng);
      title = `Demoted ${npc.name}`;
      body = `Pulled ${pr.poss} corner keys — knocked back to ${npc.role}.`;
      deltas.push({ label: npc.role, tone: 'neg' });
      break;
    }
    case 'call_backup': {
      if (npc.bond < 18) return prev;
      p.clout += 8;
      p.stress = clamp(p.stress - 10, 0, 100);
      if (remoteCityName && npc.bond >= 45) {
        const activeKey = getActiveSectorKey(next);
        const originKey = npc.homeSectorKey ?? getNpcSectorKey(npc);
        npc.sectorKey = activeKey;
        npc.homeSectorKey = originKey;
        npc.travelState = { kind: 'visiting', returnTurn: next.turn + 1, originSectorKey: originKey };
        title = `${npc.name} Rode In From ${remoteCityName}`;
        body = `Picked up your SOS call and rolled into ${next.city.name} for the month.`;
        deltas.push({ label: '+8 clout', tone: 'gold' }, { label: 'arrived 1m', tone: 'blue' });
      } else if (remoteCityName) {
        title = `${npc.name} Backed You Remotely`;
        body = `Made calls from ${remoteCityName} to put weight behind your name.`;
        deltas.push({ label: '+8 clout', tone: 'gold' });
      } else {
        title = `${npc.name} Rolled Through`;
        body = `Stepped out beside you outside ${spot}.`;
        deltas.push({ label: '+8 clout', tone: 'gold' });
      }
      break;
    }
    case 'snitch':
      if (npc.inPrison) return prev;
      category = 'law';
      npc.inPrison = true;
      npc.prisonMonths = 6 + Math.floor(rng() * 6);
      upgradeGrudge(npc, 80);
      shiftNpcStats(npc, { stress: 34, mood: -36 });
      reclaimOrDropNpcWeapons(next, npc, 'prison');
      if (gang) {
        syncGangLeadersFromNpcs(next, gang, rng);
      }
      p.heat = clamp(p.heat - 30, 0, 100);
      p.clout = Math.max(0, p.clout - 18);
      title = `Snitched on ${npc.name}`;
      body = `Dropped names at Central Precinct to shave heat.`;
      deltas.push({ label: '-30 heat', tone: 'pos' }, { label: '-18 clout', tone: 'neg' });
      break;
    case 'intro': {
      const res = introduceThroughNpc(prev, npcId, createNpcFn);
      return res.state;
    }
    case 'cut_off':
      npc.cutOff = true;
      shiftNpcStats(npc, { stress: 16, mood: -20 });
      reclaimOrDropNpcWeapons(next, npc, 'cut_off');
      title = `Cut Off ${npc.name}`;
      body = `Blocked ${pr.poss} number.`;
      deltas.push({ label: 'cut off', tone: 'neutral' });
      break;
  }

  if (REPEATABLE_NPC_ACTIONS.has(action)) {
    recordTurnAction(next, `npc:${npc.id}:${action}`);
  }
  const gCap = GLOBAL_NPC_CAPS[action];
  if (gCap) {
    recordTurnAction(next, gCap.key);
  }
  npc.lastSeenTurn = next.turn;
  npc.history.unshift({ turn: next.turn, date: dStr, note: title });
  npc.history = npc.history.slice(0, 10);
  if (p.hp <= 0) {
    p.dead = true;
    p.causeOfDeath = `Fatally injured in conflict with ${npc.name}`;
    recordDeath(next);
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category,
    sectorKey: regionOn ? getActiveSectorKey(next) : undefined,
    title,
    location: spot,
    body,
    quote,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return next;
}

