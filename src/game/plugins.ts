import { createInjury } from './bodyAndEncounters';
import { adjustCityChaos, CATACLYSMS_PLUGIN_ID, clearCataclysmIfDisabled, tickCityCrisis } from './cityCrises';
import { getPoiTile } from './cityGenerator';
import { JOBS, PRISON_JOBS, STREET_RANKS, WORLD_NEWS_POOL } from './data';
import { getGangTreatyStatus, rollAutoProgressionEvent } from './worldDrama';
import { tickWeaponCoolingAndStashes } from './economy';
import { getCareerPerformanceBonus, getPlayerArtistName } from './careers';
import { getLegalSpec, getSecuritySpec } from './empire';
import { getInterviewFamily, getJobRegionStatus, getJobTenureBonus, getJobWorkMode, JOB_AWAY_GRACE_MONTHS } from './interviews';
import {
  attachCellmateToPrison,
  buildTrialFromCrimes,
  ensurePodContraband,
  ensurePodInmates,
  finalizePrisonRelease,
  getCellmateNpc,
  shouldRememberPodNpc,
  syncPrisonState,
  tickPodShakedown,
} from './prisonAndCourt';
import type { GamePlugin, GameState, PendingAmbush, PendingEvent, PluginContext, PluginToggleHelpers, ReminderItem, Tile } from './types';

import {
  consolidateRegionOnDisable,
  ensureRegionState,
  getActiveSectorKey,
  getSectorDisplayName,
  isNpcInActiveSector,
  isRecordInActiveSector,
  isRegionActive,
  REGION_PLUGIN_ID,
  tickRegionMonthly,
} from './region';
import {
  getMusicReduxReminders,
  hibernateMusicRedux,
  MUSIC_REDUX_PLUGIN_ID,
  tickMusicReduxMonthly,
  wakeAndReconcileMusicRedux,
} from './musicRedux';
import { clamp, cloneGameState, pick } from './utils';

export const worldNewsPlugin: GamePlugin = {
  id: 'world_news',
  name: 'World News & Modifiers',
  description: 'Local & global headlines that actively shift bank APY, sweep heat, stress, and hustle pay.',
  defaultEnabled: true,
  disableNote: 'Turning off resets active news modifiers and bank APY to baseline.',
  onDisable: (state) => {
    state.city.activeModifier = null;
    state.city.activeModifierLabel = null;
    state.city.bankApyPct = 1;
    return state;
  },
  onTurnTick: ({ state, rng, addFeed }) => {
    // Rotate headline roughly every 2 turns or if empty
    if (state.newsWire.length > 0 && rng() > 0.55) return;
    const picked = pick(WORLD_NEWS_POOL, rng);
    const item = {
      id: `nw_${state.turn}_${Math.floor(rng() * 9999)}`,
      turn: state.turn,
      month: state.month,
      year: state.timeline_year,
      scope: picked.scope,
      headline: picked.headline,
      detail: picked.detail,
      effectTag: picked.effectTag,
      modifier: picked.modifier,
    };
    state.newsWire.unshift(item);
    state.newsWire = state.newsWire.slice(0, 30);
    state.city.activeModifier = picked.modifier;
    state.city.activeModifierLabel = `${picked.headline} (${picked.effectTag})`;

    if (picked.modifier === 'rate_hike') state.city.bankApyPct = 3;
    else state.city.bankApyPct = 1;

    if (picked.modifier === 'heatwave') {
      state.player.stress = clamp(state.player.stress + 8, 0, 100);
    } else if (picked.modifier === 'festival') {
      state.player.stress = clamp(state.player.stress - 10, 0, 100);
      state.player.food = clamp(state.player.food + 8, 0, 100);
    } else if (picked.modifier === 'taskforce') {
      state.city.policeSweepActive = true;
    }

    addFeed({
      category: 'news',
      location: picked.scope === 'local' ? state.city.name : 'World Wire',
      title: picked.headline,
      body: `${picked.detail} [${picked.effectTag}]`,
      deltas: [{ label: picked.effectTag, tone: 'blue' }],
    });
  },
};

export const survivalPlugin: GamePlugin = {
  id: 'survival',
  name: 'Survival & Grooming',
  description: 'Monthly decay for food, fresh, heat, stress, bruise healing, and starvation penalty.',
  defaultEnabled: true,
  onTurnTick: ({ state, addFeed }) => {
    const p = state.player;
    const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
    const inSolitary = Boolean(state.prison && state.prison.solitaryMonths > 0);

    const foodLoss = isJailed ? 5 : 10;
    const freshLoss = isJailed ? 9 : 7;
    const heatLoss = isJailed ? 14 : 6;
    const stressShift = inSolitary ? 14 : isJailed ? 5 : -5;

    p.food = clamp(p.food - foodLoss, 0, 100);
    p.fresh = clamp(p.fresh - freshLoss, 0, 100);
    p.heat = clamp(p.heat - heatLoss, 0, 100);
    p.stress = clamp(p.stress + stressShift, 0, 100);
    if (p.bruises > 0) p.bruises = Math.max(0, p.bruises - 1);

    if (p.food <= 0) {
      p.hp = clamp(p.hp - 12, 0, p.maxHp);
      addFeed({
        category: 'life',
        location: isJailed ? 'County Pod B' : 'Your Room',
        title: 'Running on Empty',
        body: 'You skipped meals all month and your energy tanked hard.',
        deltas: [
          { label: '-12 hp', tone: 'neg' },
          { label: 'food 0', tone: 'neg' },
        ],
      });
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Starved after going weeks without food.';
        return;
      }
    }

    const activeInjCount = (p.injuries ?? []).filter((inj) => inj.monthsLeft > 0).length;
    if (activeInjCount >= 2 && p.hp > 0 && p.hp < 55) {
      p.hp = clamp(p.hp - 7, 0, p.maxHp);
      addFeed({
        category: 'life',
        location: isJailed ? 'County Pod B' : 'Your Room',
        title: 'Untreated Wounds Festering',
        body: 'Ignoring multiple injuries wore your body down even further.',
        deltas: [{ label: '-7 hp', tone: 'neg' }],
      });
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Succumbed to sepsis from untreated injuries.';
      }
    }
  },
};

export const economyPlugin: GamePlugin = {
  id: 'economy',
  name: 'Economy, Jobs & Rent',
  description: 'Monthly job paychecks, property rent (scaled by upgrades & recession news), and bank interest.',
  defaultEnabled: true,
  onTurnTick: ({ state, addFeed, addBanner }) => {
    const p = state.player;
    const jailed = Boolean(state.prison && state.prison.monthsLeft > 0);
    const newsOn = isPluginActive(state, 'world_news');
    const activeMod = newsOn ? state.city.activeModifier : null;
    const recMod = activeMod === 'recession' ? 0.88 : 1;
    const crisis = state.city.activeCrisis ?? null;
    const blackoutRentMod = crisis?.kind === 'blackout' ? 0.65 : 1;
    const bizRentMod = 1 + Math.min(0.45, (p.skills?.business ?? 0) * 0.0045);

    let totalRent = 0;
    for (const prop of state.properties) {
      if ((prop.damagedMonths ?? 0) > 0 && (prop.fortifiedTurns ?? 0) <= 0) continue;
      const mult = prop.upgradeLevel === 0 ? 1 : prop.upgradeLevel === 1 ? 1.3 : prop.upgradeLevel === 2 ? 1.65 : 2.1;
      totalRent += Math.round(prop.rent * mult * recMod * blackoutRentMod * bizRentMod);
    }

    let jobPay = 0;
    let jobName = '';
    if (p.jobId && !jailed) {
      const job = JOBS.find((j) => j.id === p.jobId);
      if (job) {
        const regionOn = isRegionActive(state);
        const activeSectorKey = getActiveSectorKey(state);
        if (regionOn && !p.jobSectorKey) {
          p.jobSectorKey = activeSectorKey;
        }
        const jobSectorKey = p.jobSectorKey ?? activeSectorKey;
        const jobSectorName = getSectorDisplayName(state, jobSectorKey);
        const isLocalAway = regionOn && getJobWorkMode(job) === 'local' && activeSectorKey !== jobSectorKey;

        if (p.heat > job.maxHeat + 18 || p.wantedFugitive) {
          p.jobId = null;
          p.jobTenureMonths = 0;
          p.jobSectorKey = null;
          p.jobAwayMonths = 0;
          addFeed({
            category: 'law',
            location: job.title,
            title: `Let Go From ${job.title}`,
            body: 'HR pulled you aside after seeing unmarked cruisers linger outside the lot.',
            deltas: [{ label: 'fired', tone: 'neg' }],
          });
          addBanner({ title: 'Job Lost', detail: `${job.title} dropped you over heat.`, tone: 'brick' });
        } else if (isLocalAway) {
          const away = (p.jobAwayMonths ?? 0) + 1;
          if (away > JOB_AWAY_GRACE_MONTHS) {
            p.jobId = null;
            p.jobTenureMonths = 0;
            p.jobSectorKey = null;
            p.jobAwayMonths = 0;
            addFeed({
              category: 'life',
              location: jobSectorName,
              title: `Replaced at ${job.title}`,
              body: `${job.title} filled your spot while you were away from ${jobSectorName} for over ${JOB_AWAY_GRACE_MONTHS} months.`,
              deltas: [{ label: 'job lost', tone: 'neg' }],
            });
            addBanner({ title: 'Spot Filled', detail: `${job.title} let you go (${jobSectorName}).`, tone: 'brick' });
          } else {
            p.jobAwayMonths = away;
            const remaining = JOB_AWAY_GRACE_MONTHS - away;
            addFeed({
              category: 'life',
              location: jobSectorName,
              title: `On Pause: ${job.title}`,
              body:
                remaining === 0
                  ? `Final month of unpaid leave from ${job.title} in ${jobSectorName} (${away}/${JOB_AWAY_GRACE_MONTHS}m). Head back next month to keep your spot.`
                  : `Unpaid leave from ${job.title} in ${jobSectorName} (${away}/${JOB_AWAY_GRACE_MONTHS}m). Tenure and payroll are frozen until you return.`,
              deltas: [{ label: `paused ${away}/${JOB_AWAY_GRACE_MONTHS}m`, tone: 'neutral' }],
            });
            if (remaining === 0) {
              addBanner({
                title: 'Job Warning',
                detail: `${job.title} holding your spot — 1 month left (${jobSectorName}).`,
                tone: 'gold',
              });
            }
          }
        } else {
          if ((p.jobAwayMonths ?? 0) > 0) {
            const wasAway = p.jobAwayMonths ?? 0;
            p.jobAwayMonths = 0;
            addFeed({
              category: 'life',
              location: jobSectorName,
              title: `Back on Shift: ${job.title}`,
              body: `Clocked back in at ${job.title} in ${jobSectorName} after ${wasAway} month${wasAway === 1 ? '' : 's'} away.`,
              deltas: [{ label: 'resumed', tone: 'pos' }],
            });
          }
          const prevTenure = p.jobTenureMonths ?? 0;
          const nextTenure = prevTenure + 1;
          p.jobTenureMonths = nextTenure;
          const tenureInfo = getJobTenureBonus(nextTenure);
          if (nextTenure === 6 || nextTenure === 12 || nextTenure === 24) {
            addBanner({ title: 'Pay Raise!', detail: `${job.title} · +${tenureInfo.pct}% (${nextTenure}m tenure)`, tone: 'emerald' });
            addFeed({
              category: 'money',
              location: job.title,
              title: `Tenure Raise at ${job.title}`,
              body: `Hit ${nextTenure} months on the roster — payroll bumped you to +${tenureInfo.pct}%.`,
              deltas: [{ label: `+${tenureInfo.pct}% pay`, tone: 'pos' }],
            });
          }
          const crisisJobMod = crisis?.kind === 'blackout' ? 0.65 : crisis?.kind === 'armageddon' ? 0.72 : 1;
          const boomMod = activeMod === 'studio_boom' && (job.id === 'producer' || job.id === 'dj') ? 1.25 : 1;
          const perfInfo = getCareerPerformanceBonus(p.jobPerformance);
          jobPay = Math.round(job.pay * boomMod * crisisJobMod * tenureInfo.mult * perfInfo.mult);
          jobName = job.title;
          p.bank += jobPay;
          p.stress = clamp(p.stress + 4, 0, 100);
          const curPerf = p.jobPerformance ?? 50;
          if (curPerf > 52) p.jobPerformance = curPerf - 1;
          else if (curPerf < 48) p.jobPerformance = curPerf + 1;
        }
      }
    }

    let streetCut = 0;
    if (p.gangId && p.streetRankIndex >= 2 && !jailed) {
      streetCut = STREET_RANKS[p.streetRankIndex].taxBonus;
      p.cash += streetCut;
    }

    const apyRate = (newsOn ? state.city.bankApyPct || 1 : 1) / 100;
    const interest = Math.floor(p.bank * apyRate);
    p.bank += interest;

    const frontCount = state.properties.filter((pr) => pr.isFront).length;
    const frontHeatCool = frontCount * 3;
    if (frontHeatCool > 0 && !jailed) {
      p.heat = clamp(p.heat - frontHeatCool, 0, 100);
    }

    if (totalRent > 0) p.cash += totalRent;

    // Protection rackets monthly collection
    let racketPay = 0;
    if (Array.isArray(state.rackets) && state.rackets.length > 0 && !jailed) {
      const kept: typeof state.rackets = [];
      for (const r of state.rackets) {
        const inActive = isRecordInActiveSector(state, r.sectorKey);
        let tileExists = true;
        let ownerGang: string | null = null;
        if (inActive) {
          const tile = state.tiles.find((t) => t.id === r.tileId);
          tileExists = Boolean(tile);
          ownerGang = tile?.turfOwnerId ?? tile?.gangId ?? null;
        } else if (state.region) {
          const sec = state.region.sectors[r.sectorKey ?? 'C'];
          const patch = sec?.snapshot?.tilePatches.find((t) => t.id === r.tileId);
          ownerGang = patch?.turfOwnerId ?? patch?.gangId ?? null;
        }
        if (!tileExists) {
          continue;
        }
        if (ownerGang && ownerGang !== p.gangId) {
          addFeed({
            category: 'gang',
            sectorKey: isRegionActive(state) ? (r.sectorKey ?? 'C') : undefined,
            location: r.label,
            title: `Lost Racket: ${r.label}`,
            body: `Rival turf pushed your collectors off ${r.label}.`,
            deltas: [{ label: 'racket lost', tone: 'neg' }],
          });
          continue;
        }
        const payout = Math.round(r.monthlyCut * recMod);
        racketPay += payout;
        r.monthsActive = (r.monthsActive ?? 0) + 1;
        kept.push(r);
      }
      state.rackets = kept;
      if (racketPay > 0) {
        p.cash += racketPay;
        p.heat = clamp(p.heat + Math.min(6, kept.length * 2), 0, 100);
      }
    }

    p.peakCash = Math.max(p.peakCash, p.cash + p.bank);

    if (totalRent > 0 || jobPay > 0 || streetCut > 0 || racketPay > 0 || frontHeatCool > 0) {
      const deltas: Array<{ label: string; tone: 'pos' | 'gold' | 'blue' }> = [];
      if (jobPay > 0) deltas.push({ label: `+$${jobPay} bank`, tone: 'blue' });
      if (totalRent > 0) deltas.push({ label: `+$${totalRent} rent`, tone: 'pos' });
      if (racketPay > 0) deltas.push({ label: `+$${racketPay} rackets`, tone: 'gold' });
      if (streetCut > 0) deltas.push({ label: `+$${streetCut} cut`, tone: 'gold' });
      if (interest > 0) deltas.push({ label: `+$${interest} int`, tone: 'blue' });
      if (frontHeatCool > 0) deltas.push({ label: `-${frontHeatCool} heat (front)`, tone: 'pos' });

      addFeed({
        category: 'money',
        location: jobPay > 0 ? jobName : 'Your Blocks',
        title: 'Monthly Cash Flow',
        body: `Books closed.${jobPay > 0 ? ` Paycheck from ${jobName} cleared.` : ''}${totalRent > 0 ? ` Rent collected across ${state.properties.length} block${state.properties.length === 1 ? '' : 's'}.` : ''}${racketPay > 0 ? ` Envelopes picked up from ${(state.rackets ?? []).length} protection racket${(state.rackets ?? []).length === 1 ? '' : 's'}.` : ''}${frontHeatCool > 0 ? ` Business front receipts cooled heat by ${frontHeatCool}.` : ''}`,
        deltas,
      });
    }
  },
};

export const gangWarPlugin: GamePlugin = {
  id: 'gangs',
  name: 'Autonomous Gang Wars',
  description: 'Named background crews, cavalry convoys, cease-fire pacts, high-heat raids, and leadership coups.',
  defaultEnabled: true,
  disableNote: 'Turning off pauses gang wars and clears war-triggered street ambushes.',
  onDisable: (state) => {
    if (state.pendingAmbush?.source === 'gangs') {
      state.pendingAmbush = null;
    }
    if (state.pendingEvent?.templateId === 'auto_gang_war_hit') {
      state.pendingEvent = null;
    }
    return state;
  },
  onGangTick: () => {
    // Executed via tickLivingGangWars in engine.ts with createNpc injection
  },
};

export const policeAndPrisonPlugin: GamePlugin = {
  id: 'police',
  name: 'Precinct, Trials & County',
  description: 'Sweeps check your Carry weapon slot, open Court Trials, and tick County sentences & solitary.',
  defaultEnabled: true,
  disableNote: 'Turning off releases active prison/trial locks and clears police sweeps.',
  onDisable: (state) => {
    if (state.prison) {
      finalizePrisonRelease(state, 'clean');
    }
    state.prison = null;
    state.player.prisonMonths = 0;
    state.pendingTrial = null;
    state.pendingCheckpoint = null;
    if (
      state.pendingEvent &&
      (state.pendingEvent.templateId === 'sweep' ||
        state.pendingEvent.templateId === 'auto_cop_shakedown' ||
        state.pendingEvent.templateId === 'evt_witness_corner')
    ) {
      state.pendingEvent = null;
    }
    state.player.wantedFugitive = false;
    state.city.policeSweepActive = false;
    if (state.region?.sectors) {
      for (const sec of Object.values(state.region.sectors)) {
        sec.policeSweepActive = false;
      }
    }
    state.player.heat = Math.min(state.player.heat, 35);
    return state;
  },
  onTurnTick: ({ state, rng, addFeed, addBanner }) => {
    const p = state.player;

    // Cool hot weapons sitting off-body (homies & gang stashes) + sweep/raid checks
    tickWeaponCoolingAndStashes(state, rng, addFeed);

    // NPC prison release countdown
    const forgottenPodIds = new Set<string>();
    for (const npc of state.npcs) {
      if (npc.alive && npc.inPrison) {
        npc.prisonMonths -= 1;
        if (npc.prisonMonths <= 0) {
          npc.inPrison = false;
          npc.prisonMonths = 0;
          const wasCellmate = Boolean(
            (state.prison && state.prison.cellmateNpcId === npc.id) || npc.role === 'Cellmate'
          );
          const remembered = shouldRememberPodNpc(npc);
          if (npc.role === 'Cellmate') {
            npc.role = 'Ex-Cellmate';
          } else if (npc.podMet && npc.role !== 'Ex-Cellmate') {
            npc.role = 'Ex-Inmate';
          }
          if (wasCellmate && state.prison) {
            state.prison.cellmateNpcId = undefined;
          }
          if (
            npc.podMet &&
            !wasCellmate &&
            !remembered &&
            !npc.isChild &&
            npc.group !== 'family' &&
            npc.group !== 'partner' &&
            !npc.married &&
            !npc.engaged
          ) {
            forgottenPodIds.add(npc.id);
          }
          addFeed({
            category: 'law',
            location: 'County Gates',
            title: wasCellmate ? `Cellmate Released: ${npc.name}` : `${npc.name} Released From County`,
            body: wasCellmate
              ? npc.grudge === 'blood' || npc.grudge === 'beef'
                ? `${npc.name} packed up their bunk and walked out glaring—swore you’d cross paths outside.`
                : remembered
                  ? `${npc.name} finished their bid, packed their sheets, and gave you their outside contact.`
                  : `${npc.name} finished their bid, packed their sheets, and walked out without trading numbers.`
              : npc.grudge === 'blood'
                ? `${npc.name} walked free swearing blood payback.`
                : `${npc.name} got dropped off near Commercial.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [
              npc.grudge === 'blood'
                ? { label: 'blood threat', tone: 'neg' }
                : wasCellmate
                  ? { label: remembered ? 'ex-cellmate free' : 'bunk vacated', tone: remembered ? 'blue' : 'neutral' }
                  : { label: 'released', tone: 'neutral' },
            ],
          });
          if (npc.grudge === 'blood') {
            addBanner({ title: 'Nemesis Released', detail: `${npc.name} is out with a Blood grudge.`, tone: 'brick' });
          } else if (wasCellmate && remembered) {
            addBanner({ title: 'Cellmate Walked Out', detail: `${npc.name} is free outside now.`, tone: 'blue' });
          }
        }
      }
    }
    if (forgottenPodIds.size > 0) {
      state.npcs = state.npcs.filter((n) => !forgottenPodIds.has(n.id));
    }

    // Active player county sentence
    if (state.prison && state.prison.monthsLeft > 0) {
      const pr = state.prison;
      if (pr.solitaryMonths > 0) {
        pr.solitaryMonths -= 1;
        pr.goodBehavior = clamp(pr.goodBehavior - 4, 0, 100);
      } else {
        if (pr.jobId !== 'none') {
          const jobDef = PRISON_JOBS.find((j) => j.id === pr.jobId);
          if (jobDef) {
            pr.commissaryBalance += jobDef.pay;
            pr.goodBehavior = clamp(pr.goodBehavior + jobDef.behavior, 0, 100);
          }
        }
        if (pr.gangId === 'east_pod') {
          pr.goodBehavior = clamp(pr.goodBehavior + 6, 0, 100);
          pr.commissaryBalance += 8;
        }
      }

      pr.monthsLeft -= 1;
      // Good behavior early release bonus
      if (pr.goodBehavior >= 88 && pr.monthsLeft > 1) {
        pr.monthsLeft -= 1;
        pr.goodBehavior = 45;
        addFeed({
          category: 'law',
          location: 'County Warden Office',
          title: 'Good Time Credit Applied',
          body: 'Clean conduct shaved an extra month off your county stay.',
          deltas: [{ label: '-1m sentence', tone: 'pos' }],
        });
      }

      // Assign a fresh cellmate if previous cellmate walked out and time remains
      if (pr.monthsLeft > 1 && !getCellmateNpc(state)) {
        const nextMate = attachCellmateToPrison(state, pr, rng);
        addFeed({
          category: 'law',
          location: 'County Pod B',
          title: `New Cellmate: ${nextMate.name}`,
          body: `Intake moved ${nextMate.name} (${nextMate.prisonMonths}m bid) onto the top bunk.`,
          speakerName: nextMate.name,
          speakerId: nextMate.id,
          deltas: [{ label: `${nextMate.prisonMonths}m bid`, tone: 'neutral' }],
        });
      }
      if (pr.monthsLeft > 1) {
        ensurePodInmates(state, pr, rng, 4);
      }

      ensurePodContraband(state, pr);
      tickPodShakedown(state, rng, addFeed);

      syncPrisonState(state);
      if (pr.monthsLeft <= 0) {
        const rel = finalizePrisonRelease(state, 'clean');
        p.heat = clamp(p.heat - 28, 0, 100);
        p.fresh = 32;
        const keptNote =
          rel.keptNames.length > 0
            ? ` Kept in touch with ${rel.keptNames.slice(0, 3).join(', ')}${rel.keptNames.length > 3 ? ` +${rel.keptNames.length - 3}` : ''}.`
            : '';
        const forgotNote =
          rel.forgottenCount > 0
            ? ` Lost touch with ${rel.forgottenCount} pod face${rel.forgottenCount === 1 ? '' : 's'} you barely knew.`
            : '';
        addFeed({
          category: 'law',
          location: 'County Release Gate',
          title: 'Walked Out Free',
          body: `Collected your envelope at the gate, turned in pod property, and stepped back out onto the avenue.${keptNote}${forgotNote}`,
          deltas: [
            { label: 'released', tone: 'pos' },
            { label: '-28 heat', tone: 'pos' },
            ...(rel.forgottenCount > 0 ? [{ label: `-${rel.forgottenCount} forgot`, tone: 'neutral' as const }] : []),
          ],
        });
        addBanner({ title: 'Released', detail: 'Served your time cleanly.', tone: 'emerald' });
      }
      return;
    }

    // Do not stack another arrest while trial is already pending
    if (state.pendingTrial) return;

    const activeCrisisKind = state.city.activeCrisis?.kind ?? null;
    const sweepBonus =
      (state.city.activeModifier === 'taskforce' ? 0.14 : 0) +
      (activeCrisisKind === 'crackdown' ? 0.22 : activeCrisisKind === 'armageddon' ? 0.1 : 0);
    const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
    const activeVehPre = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) : undefined;
    const wepHeat = carryWep && carryWep.illegal ? (activeCrisisKind === 'crackdown' ? 0.22 : 0.12) : 0;
    const hotWepRisk = carryWep?.hot ? 0.1 : 0;
    const hotVehRisk = activeVehPre?.hot ? 0.08 : 0;
    const karmaMod = (p.karma ?? 0) >= 30 ? -0.08 : (p.karma ?? 0) <= -30 ? 0.06 : 0;
    const arrestThreshold = p.wantedFugitive ? 30 : activeCrisisKind === 'crackdown' ? 56 : 72;

    state.city.policeSweepActive =
      state.city.heatLevel > 48 ||
      state.city.activeModifier === 'taskforce' ||
      activeCrisisKind === 'crackdown' ||
      activeCrisisKind === 'armageddon';
    state.city.heatLevel = clamp(Math.round(p.heat * 0.65 + (state.city.policeSweepActive ? 14 : 6)), 10, 95);

    const legSpec = getLegalSpec(state);
    const secSpec = getSecuritySpec(state);
    const baseArrestChance = clamp(
      (p.heat - arrestThreshold + 18) / 100 + sweepBonus + wepHeat + hotWepRisk + hotVehRisk + karmaMod,
      0.05,
      0.92
    );
    const arrestChance = baseArrestChance * (1 - legSpec.mitigation);
    if (p.heat >= arrestThreshold && rng() < arrestChance) {
      // High-heat armed raid shootout risk (fugitive or heat >= 85 with illegal firearm)
      const raidRollChance = secSpec.tier >= 3 ? 0.04 : 0.14;
      if ((p.heat >= 85 || p.wantedFugitive) && carryWep && carryWep.illegal && carryWep.kind !== 'melee' && rng() < raidRollChance) {
        const fatal = secSpec.tier >= 3 ? false : rng() < 0.45 || p.hp <= 42;
        const rawDmg = fatal ? p.hp : 34 + Math.floor(rng() * 14);
        const dmg = fatal ? rawDmg : Math.max(8, Math.round(rawDmg * (1 - (secSpec.damageCut ?? 0))));
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.heat = clamp(p.heat + 15, 0, 100);
        adjustCityChaos(state, 10);
        if (!fatal && !p.injuries) p.injuries = [];
        if (!fatal) p.injuries!.push(createInjury('ambush', rng));
        addFeed({
          category: 'conflict',
          location: 'Tactical Raid',
          title: fatal ? 'Fatal Police Shootout' : 'Shots Fired in Taskforce Raid',
          body: fatal
            ? `Taskforce officers breached while you reached for your ${carryWep.name}. Multiple rounds ended the standoff on the hallway floor.`
            : `Exchange of gunfire erupted during the breach—you caught heavy rounds before medics cuffed you to a stretcher.`,
          deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: 'raid shootout', tone: 'heat' }],
        });
        if (fatal || p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Killed in a shootout during a police taskforce raid.';
          return;
        }
      }

      const built = buildTrialFromCrimes(state, rng, { idPrefix: 'tr', carryWep });
      const weaponFoundName = built.weaponFoundName;

      const activeVeh = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) : undefined;
      let impoundedVehName: string | undefined;
      if (activeVeh && rng() < (activeVeh.hot ? 0.78 : 0.48)) {
        activeVeh.impounded = true;
        impoundedVehName = activeVeh.name;
        const backup = p.vehicles.find((v) => !v.impounded && v.id !== activeVeh.id);
        p.activeVehicleId = backup?.id ?? null;
        p.hasCar = Boolean(p.activeVehicleId);
      }

      state.pendingTrial = {
        id: built.id,
        charge: built.charge,
        severity: built.severity,
        evidence: built.evidence,
        bailAmount: built.bailAmount,
        baseMonths: built.baseMonths,
        weaponFoundName,
      };
      addFeed({
        category: 'law',
        location: 'County Courthouse',
        title: `Arrested — ${built.charge}`,
        body: weaponFoundName
          ? `Units tossed you on the hood and pulled your ${weaponFoundName} from your Carry slot.${impoundedVehName ? ` City tow hooked your ${impoundedVehName} too.` : ''} Your court date is up.`
          : `Units ran your name during the sweep and hauled you downtown for a hearing.${impoundedVehName ? ` ${impoundedVehName} towed to Impound.` : ''}`,
        deltas: [
          { label: 'court trial', tone: 'heat' },
          ...(weaponFoundName ? [{ label: `${weaponFoundName} seized`, tone: 'neg' as const }] : []),
          ...(impoundedVehName ? [{ label: `${impoundedVehName} impounded`, tone: 'neg' as const }] : []),
        ],
      });
      addBanner({ title: 'Court Hearing', detail: built.charge, tone: 'brick' });
    }
  },
};

export const nemesisHuntPlugin: GamePlugin = {
  id: 'nemesis',
  name: 'Rival Setups & Retaliation',
  description: 'Beef, Blood rivals, and enemy war crews actively hunt, ambush, and set you up with police.',
  defaultEnabled: true,
  disableNote: 'Turning off pauses rival hunts/vandalism and clears active rival ambushes.',
  onDisable: (state) => {
    if (state.pendingAmbush && (!state.pendingAmbush.source || state.pendingAmbush.source === 'nemesis')) {
      state.pendingAmbush = null;
    }
    if (
      state.pendingEvent &&
      (state.pendingEvent.templateId === 'nem_suburb_knock' ||
        state.pendingEvent.templateId === 'auto_rival_confront' ||
        state.pendingEvent.templateId === 'auto_rival_setup' ||
        state.pendingEvent.templateId === 'auto_gang_war_hit')
    ) {
      state.pendingEvent = null;
    }
    return state;
  },
  onTurnTick: ({ state, rng, addFeed, addBanner }) => {
    const p = state.player;
    if (p.dead) return;
    const activeSectorKey = isRegionActive(state) ? getActiveSectorKey(state) : undefined;

    // Inside County Prison: jailed beef/blood enemies can jump you on the tier
    if (state.prison) {
      if (state.prison.solitaryMonths > 0) return;
      const podEnemies = state.npcs.filter(
        (n) => n.alive && n.inPrison && (n.grudge === 'blood' || n.grudge === 'beef')
      );
      if (podEnemies.length > 0 && rng() < 0.28) {
        const foe = pick(podEnemies, rng);
        const dmg = foe.grudge === 'blood' ? 18 + Math.floor(rng() * 14) : 12 + Math.floor(rng() * 10);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 2);
        if (!p.injuries) p.injuries = [];
        if (rng() < 0.4) p.injuries.push(createInjury('fight', rng));
        addFeed({
          category: 'conflict',
          sectorKey: activeSectorKey,
          location: 'County Pod B',
          title: `Pod Jumping: ${foe.name}`,
          body: `${foe.name} caught you near the stairwell blind spot with a sock lock.`,
          speakerName: foe.name,
          speakerId: foe.id,
          deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: foe.grudge, tone: 'heat' }],
        });
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = `Killed inside County Pod B by ${foe.name}`;
        }
      }
      return;
    }

    const pGang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) : null;
    const gangsOn = isPluginActive(state, 'gangs');
    const policeOn = isPluginActive(state, 'police');

    // Only opps physically present in the active city can hunt or jump you here
    const bloodHunters = state.npcs.filter(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.grudge === 'blood'
    );
    const beefHunters = state.npcs.filter(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.grudge === 'beef'
    );
    const warGangIds = new Set(
      gangsOn && pGang
        ? state.gangs
            .filter((g) => {
              if (!g.isActive || g.id === pGang.id) return false;
              const st = getGangTreatyStatus(pGang, g.id);
              return st === 'blood' || st === 'war';
            })
            .map((g) => g.id)
        : []
    );
    const warHunters = state.npcs.filter(
      (n) =>
        n.alive &&
        !n.inPrison &&
        isNpcInActiveSector(state, n) &&
        n.gangId &&
        warGangIds.has(n.gangId)
    );

    const pool = [...bloodHunters, ...bloodHunters, ...beefHunters, ...warHunters];
    if (pool.length === 0) return;

    const tile = state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
    const secSpec = getSecuritySpec(state);
    const baseHitChance = clamp(
      bloodHunters.length * 0.14 +
        beefHunters.length * 0.08 +
        (warHunters.length > 0 ? 0.11 : 0) +
        p.heat * 0.002 -
        (tile?.zone === 'suburbs' ? 0.07 : 0),
      0.08,
      0.58
    );
    const hitChance = baseHitChance * (1 - secSpec.mitigation);
    if (rng() >= hitChance) return;

    const hunter = pick(pool, rng);
    const isSevere = hunter.grudge === 'blood' || (hunter.gangId ? warGangIds.has(hunter.gangId) : false);
    const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;

    // 1. Rival Sets You Up with Central Precinct (requires police plugin active)
    if (policeOn && (p.heat >= 22 || carryWep?.illegal) && rng() < 0.28) {
      p.heat = clamp(p.heat + 22, 0, 100);
      state.city.policeSweepActive = true;
      if (!state.pendingTrial && (p.heat >= 45 || carryWep?.illegal)) {
        const built = buildTrialFromCrimes(state, rng, { idPrefix: 'tr_tip', sting: true, carryWep });
        state.pendingTrial = {
          id: built.id,
          charge: built.charge,
          severity: built.severity,
          evidence: built.evidence,
          bailAmount: built.bailAmount,
          baseMonths: built.baseMonths,
          weaponFoundName: built.weaponFoundName,
        };
        addBanner({ title: 'You Got Set Up!', detail: `${hunter.name} dropped a dime.`, tone: 'brick' });
      }
      addFeed({
        category: 'law',
        sectorKey: activeSectorKey,
        location: tile?.label ?? 'Your Street',
        title: `${hunter.name} Set You Up`,
        body: `An anonymous burner tip tied to ${hunter.name} flooded your exact coordinates to precinct dispatch.`,
        speakerName: hunter.name,
        speakerId: hunter.id,
        deltas: [
          { label: '+22 heat', tone: 'heat' },
          ...(state.pendingTrial ? [{ label: 'sting arrest', tone: 'neg' as const }] : []),
        ],
      });
      return;
    }

    // 2. Live Corner Ambush Trap
    if (!state.pendingAmbush && rng() < 0.32) {
      const gang = hunter.gangId ? state.gangs.find((g) => g.id === hunter.gangId) : null;
      p.lastAmbushTurn = state.turn;
      state.pendingAmbush = {
        tileId: tile?.id ?? `${p.tileCol},${p.tileRow}`,
        col: p.tileCol,
        row: p.tileRow,
        location: tile?.label ?? 'Dark Corner',
        gangId: gang?.id ?? 'g4',
        gangName: gang?.name ?? 'Hostile Crew',
        gangColor: gang?.color ?? '#d96363',
        attackerNpcId: hunter.id,
        attackerName: hunter.name,
        reason: isSevere ? 'Blood retaliation ambush — boxed your exit.' : 'Unfinished beef — caught you slipping.',
        tollCost: Math.min(Math.max(180, Math.round((p.cash || 300) * 0.16)), 950),
        remainingPath: [],
        prevCol: p.tileCol,
        prevRow: p.tileRow,
        source: 'nemesis',
      };
      addFeed({
        category: 'conflict',
        sectorKey: activeSectorKey,
        location: tile?.label ?? 'Your Street',
        title: `Ambushed by ${hunter.name}`,
        body: `${hunter.name} stepped out from behind parked vans with backup blocking both sidewalks.`,
        speakerName: hunter.name,
        speakerId: hunter.id,
        deltas: [{ label: 'ambush!', tone: 'heat' }],
      });
      addBanner({ title: 'Ambushed!', detail: `${hunter.name} caught you slipping.`, tone: 'brick' });
      return;
    }

    // 3. Direct Street Attack / Shooting
    const hasLoadedGun = Boolean(carryWep && carryWep.kind !== 'melee' && carryWep.ammo > 0);
    let dmg = Math.max(
      4,
      Math.round(
        ((isSevere ? 22 : 14) + Math.floor(rng() * (isSevere ? 17 : 12))) * (1 - (secSpec.damageCut ?? 0))
      )
    );
    let returnFireText = secSpec.tier > 0 ? ` Your ${secSpec.name} intercepted part of the attack.` : '';
    if (hasLoadedGun && carryWep) {
      carryWep.ammo -= 1;
      carryWep.durability = clamp((carryWep.durability ?? 100) - 8, 0, 100);
      dmg = Math.max(4, dmg - 8);
      p.heat = clamp(p.heat + 14, 0, 100);
      hunter.bruises = Math.min(3, hunter.bruises + 2);
      if (rng() < 0.28) {
        hunter.hp = clamp(hunter.hp - 50, 0, 100);
        if (hunter.hp <= 0) hunter.alive = false;
      }
      returnFireText = ` Returned fire with your ${carryWep.name} through passenger glass.`;
    }
    p.hp = clamp(p.hp - dmg, 0, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 2);
    if (p.hp < 65 && p.scars < 3) p.scars += 1;
    if (!p.injuries) p.injuries = [];
    let injLabel = '';
    if (rng() < (isSevere ? 0.65 : 0.4)) {
      const inj = createInjury('ambush', rng);
      p.injuries.push(inj);
      injLabel = inj.label;
    }

    addFeed({
      category: 'conflict',
      sectorKey: activeSectorKey,
      location: tile?.label ?? 'Your Street',
      title: `${hunter.name} Caught You Slipping`,
      body: `${hunter.name} rolled slowly past ${tile?.label ?? 'your block'} and opened up before you reached cover.${returnFireText}`,
      quote: isSevere ? 'Told you nowhere in this city is safe.' : 'Keep looking over your shoulder.',
      speakerName: hunter.name,
      speakerId: hunter.id,
      deltas: [
        { label: `-${dmg} hp`, tone: 'neg' },
        ...(injLabel ? [{ label: injLabel, tone: 'neg' as const }] : []),
        ...(hasLoadedGun ? [{ label: '+14 heat', tone: 'heat' as const }] : []),
      ],
    });

    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Hunted down by ${hunter.name} (${hunter.grudge === 'blood' ? 'Blood grudge' : 'Street war'})`;
    }
  },
};

export const eventsPlugin: GamePlugin = {
  id: 'events',
  name: 'Street Choice Events',
  description: 'BitLife-style unprompted progression drama (family, rivals, shot callers, prison pod) + street choice events.',
  defaultEnabled: true,
  onEventRoll: ({ state, rng }): PendingEvent | null => {
    if (state.pendingEvent || state.pendingTrial || state.player.dead || state.player.retired) return null;

    // 1. High-frequency BitLife automatic progression drama (runs free & inside County!)
    const autoEvt = rollAutoProgressionEvent(state, rng);
    if (autoEvt) return autoEvt;

    if (state.prison) return null;
    if (rng() > 0.56) return null;

    if (!state.eventCooldowns) state.eventCooldowns = {};
    const onCooldown = (tpl: string) => {
      const last = state.eventCooldowns[tpl];
      return last !== undefined && state.turn - last < 18;
    };

    const p = state.player;
    const tile = state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
    const homeTile = state.tiles.find((t) => t.id === p.homeTileId);
    const pGang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) : null;
    const job = p.jobId ? JOBS.find((j) => j.id === p.jobId) : null;

    const livingHomie = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && (n.group === 'homie' || n.group === 'crew'));
    const livingFam = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.group === 'family');
    const momNpc = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.role === 'Mother');
    const dadNpc = state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.role === 'Father');
    const sibNpc = state.npcs.find(
      (n) =>
        n.alive &&
        !n.inPrison &&
        isNpcInActiveSector(state, n) &&
        (n.role.toLowerCase().includes('sibling') || n.role.toLowerCase().includes('brother') || n.role.toLowerCase().includes('sister'))
    );
    const elderNpc = state.npcs.find(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && (n.role === 'Grandma' || n.role === 'Aunty')
    );
    const nemesisOn = isPluginActive(state, 'nemesis');
    const policeOn = isPluginActive(state, 'police');
    const livingRival = nemesisOn
      ? state.npcs.find(
          (n) =>
            n.alive &&
            !n.inPrison &&
            isNpcInActiveSector(state, n) &&
            (n.grudge === 'blood' || n.grudge === 'beef' || (Boolean(p.gangId) && n.group === 'rival'))
        )
      : undefined;
    const hasBusiness = state.properties.some((pr) => pr.isFront) || state.properties.length > 0;
    const isStreetInvolved =
      Boolean(p.gangId) || p.heat >= 15 || (p.skills?.street ?? 0) >= 16 || Boolean(p.wantedFugitive);
    const bloodNem = nemesisOn
      ? state.npcs.find((n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.grudge === 'blood')
      : undefined;

    const tileLabel = tile?.label ?? 'East Elm Corner';
    const gangTag = pGang?.tag ?? 'local crew';
    const candidates: Array<{ weight: number; evt: PendingEvent }> = [];

    const push = (weight: number, evt: PendingEvent) => {
      if (!onCooldown(evt.templateId)) candidates.push({ weight, evt });
    };

    // Street & Turf events
    if (p.heat >= 10 || p.gangId) {
      push(p.gangId ? 2.2 : 1.3, {
        id: `evt_corner_squeeze_${state.turn}`,
        templateId: 'evt_corner_squeeze',
        title: 'Short Tape on the Corner',
        location: tileLabel,
        category: 'gang',
        body: 'Your count comes up two bills light after a rainy shift. Nobody wants to own the missing cash.',
        quote: 'Somebody pocketed it between the awning and the alley.',
        speakerNpcId: livingHomie?.id,
        speakerName: livingHomie?.name ?? 'Runner',
        choices: [
          { id: 'eat', label: 'Eat the Loss ($120)', preview: '+bond · +8 stress', risk: 'low' },
          { id: 'press', label: 'Press the Runner', preview: '+8 clout · +6 heat · grudge+', risk: 'high' },
          { id: 'check', label: 'Check the Camera First', preview: 'Safe · -4 clout', risk: 'low' },
        ],
      });
    }

    if (p.heat > 25) {
      push(1.8, {
        id: `evt_witness_corner_${state.turn}`,
        templateId: 'evt_witness_corner',
        title: 'Phone Recording Upstairs',
        location: tileLabel,
        category: 'law',
        body: `A neighbor cracked the blinds on a third-floor window filming the whole standoff outside ${tileLabel}.`,
        quote: 'Put that phone down before everybody eats a charge.',
        speakerName: 'Street Alert',
        choices: [
          { id: 'pay', label: 'Pay Them Off ($80)', preview: '-$80 · -14 heat', risk: 'low' },
          { id: 'intimidate', label: 'Press the Stoop', preview: '+6 clout · +12 heat', risk: 'high' },
          { id: 'vanish', label: 'Dip Out Clean', preview: '+8 stress · -6 heat', risk: 'med' },
        ],
      });
    }

    if (p.gangId && p.streetRankIndex >= 3) {
      push(2.0, {
        id: `evt_lieutenant_whisper_${state.turn}`,
        templateId: 'evt_lieutenant_whisper',
        title: 'Whisper About Skimming',
        location: `${gangTag} Backroom`,
        category: 'gang',
        body: `A soldier pulls you aside claiming ${livingHomie?.name ?? 'a runner'} is skimming from ${gangTag}'s treasury.`,
        quote: 'Check the folded receipts before the shot caller sees.',
        speakerNpcId: livingHomie?.id,
        speakerName: livingHomie?.name ?? 'Crew Member',
        choices: [
          { id: 'verify', label: 'Verify Books Quietly', preview: '+$95 · +6 heat', risk: 'med' },
          { id: 'confront', label: 'Call Out Publicly', preview: '+14 clout · beef grudge', risk: 'high' },
          { id: 'trap', label: 'Set a Quiet Trap', preview: '+18 clout · HP risk', risk: 'high' },
        ],
      });
    }

    if ((tile?.zone === 'hood' || tile?.zone === 'projects') && (Boolean(p.gangId) || p.heat >= 18 || (p.skills?.street ?? 0) >= 20)) {
      push(1.4, {
        id: `evt_bad_batch_${state.turn}`,
        templateId: 'evt_bad_batch',
        title: 'Loud Drop on the Block',
        location: tileLabel,
        category: 'conflict',
        body: 'An outside supplier pushes cheap product that is pulling extra eyes and cruisers onto your corner.',
        quote: 'Fast paper never stays quiet past Friday.',
        speakerName: 'Corner Lookout',
        choices: [
          { id: 'cut', label: 'Cut Them Off', preview: '-10 heat · rival tension', risk: 'med' },
          { id: 'move', label: 'Move It Fast', preview: '+$160 · +20 heat', risk: 'high' },
          { id: 'burn', label: 'Burn the Drop', preview: '-$60 · -18 heat', risk: 'low' },
        ],
      });
    }

    // Nemesis Suburb Retaliation
    if (homeTile?.zone === 'suburbs' && bloodNem) {
      push(2.6, {
        id: `nem_suburb_knock_${state.turn}`,
        templateId: 'nem_suburb_knock',
        title: 'Wrong Sedan in the Cul-de-Sac',
        location: homeTile.label,
        category: 'conflict',
        body: `Quiet porch lights, zero traffic — then ${bloodNem.name} idles right past your mailbox with headlights killed.`,
        quote: 'Thought green grass made you untouchable?',
        speakerNpcId: bloodNem.id,
        speakerName: bloodNem.name,
        choices: [
          { id: 'fortify', label: 'Lock Up & Call Police', preview: '-10 clout · safe tonight', risk: 'low' },
          { id: 'handle', label: 'Step Out & Handle It', preview: '+22 clout · +24 heat · fight', risk: 'high' },
          { id: 'hotel', label: 'Duck to a Motel ($90)', preview: '-$90 · -10 stress', risk: 'low' },
        ],
      });
    }

    // Origin / Family events
    if (p.origin === 'two-parent' && dadNpc) {
      push(1.8, {
        id: `fam_two_parent_curfew_${state.turn}`,
        templateId: 'fam_two_parent_curfew',
        title: 'Porch Light Late Check-In',
        location: 'Home Porch',
        category: 'social',
        body: `${dadNpc.name} is waiting on the front step smelling smoke on your hoodie past midnight.`,
        quote: 'Where were you really at till two in the morning?',
        speakerNpcId: dadNpc.id,
        speakerName: dadNpc.name,
        choices: [
          { id: 'apologize', label: 'Apologize & Own It', preview: '+16 bond · +6 stress', risk: 'low' },
          { id: 'lie', label: 'Brush It Off Smooth', preview: '+4 clout · heat risk', risk: 'med' },
          { id: 'walk', label: 'Step Back Out', preview: '-14 bond · +8 clout', risk: 'high' },
        ],
      });
    } else if (p.origin === 'single parent' && momNpc) {
      push(2.1, {
        id: `fam_single_parent_bill_${state.turn}`,
        templateId: 'fam_single_parent_bill',
        title: 'Shutoff Notice on the Fridge',
        location: 'Home Kitchen',
        category: 'social',
        body: `The electric shutoff slip is taped under a magnet. ${momNpc.name} pretends she didn't see you read it.`,
        quote: 'Don’t worry about it, baby—I’ll juggle it Friday.',
        speakerNpcId: momNpc.id,
        speakerName: momNpc.name,
        choices: [
          { id: 'bank', label: 'Cover Clean ($95 bank)', preview: '+26 bond · -stress', risk: 'low' },
          { id: 'street', label: 'Cover With Cash ($95)', preview: '+18 bond · +6 heat', risk: 'med' },
          { id: 'ignore', label: 'Act Like You Didn’t See', preview: '-18 bond · +10 stress', risk: 'low' },
        ],
      });
    } else if (p.origin === 'aunty/grandma' && elderNpc) {
      push(2.0, {
        id: `fam_aunty_gossip_${state.turn}`,
        templateId: 'fam_aunty_gossip',
        title: `${elderNpc.role} Already Heard`,
        location: 'Home Kitchen',
        category: 'social',
        body: `${elderNpc.name} knows what happened three blocks over before you even kick your shoes off.`,
        quote: 'Sit down and eat. This whole block talks too loud.',
        speakerNpcId: elderNpc.id,
        speakerName: elderNpc.name,
        choices: [
          { id: 'listen', label: 'Listen & Eat Plate', preview: '+28 food · -12 stress', risk: 'low' },
          { id: 'deflect', label: 'Change the Subject', preview: '-8 bond', risk: 'low' },
          { id: 'advice', label: 'Ask Old-Head Advice', preview: '+10 clout · -6 heat', risk: 'low' },
        ],
      });
    } else if (p.origin === 'older sibling only' && sibNpc) {
      push(2.0, {
        id: `fam_sibling_pull_${state.turn}`,
        templateId: 'fam_sibling_pull',
        title: `${sibNpc.name} Drops a Bag`,
        location: 'Home Hallway',
        category: 'conflict',
        body: `${sibNpc.name} asks you to tuck a zipped duffel under your bed for twenty minutes while they handle errands.`,
        quote: 'Don’t open it. Just don’t move till I text.',
        speakerNpcId: sibNpc.id,
        speakerName: sibNpc.name,
        choices: [
          { id: 'hold', label: 'Hold It Quietly', preview: '+20 bond · +12 heat', risk: 'med' },
          { id: 'refuse', label: 'Refuse Straight Up', preview: '-12 bond · tension', risk: 'low' },
          { id: 'flip', label: 'Peek & Flip Cash', preview: '+$180 · big grudge', risk: 'high' },
        ],
      });
    } else if (p.origin === 'giant household' && livingFam) {
      push(2.0, {
        id: `fam_giant_house_clash_${state.turn}`,
        templateId: 'fam_giant_house_clash',
        title: 'Six People, One Bathroom',
        location: 'Home Apartment',
        category: 'social',
        body: `${livingFam.name} borrowed your clean sneakers without asking right before you had somewhere to be.`,
        quote: 'They were sitting right by the door!',
        speakerNpcId: livingFam.id,
        speakerName: livingFam.name,
        choices: [
          { id: 'slide', label: 'Let It Slide', preview: '+8 stress · +6 bond', risk: 'low' },
          { id: 'argue', label: 'Argue in the Hall', preview: '-12 bond', risk: 'low' },
          { id: 'snap', label: 'Flip Over Everything', preview: '-16 household bond', risk: 'high' },
        ],
      });
    } else if (p.origin === 'adopted/foster' && !p.dnaTestDone) {
      push(2.2, {
        id: `fam_foster_file_${state.turn}`,
        templateId: 'fam_foster_file',
        title: 'Sealed Envelope From State',
        location: 'Home Mailbox',
        category: 'milestone',
        body: 'A brown state envelope arrives carrying a partial last name you never heard growing up.',
        quote: 'Some doors stay quiet until you turn the handle.',
        speakerName: 'State Record',
        choices: [
          { id: 'open', label: 'Read It Alone', preview: '+10 stress · +clout', risk: 'low' },
          { id: 'dna', label: 'Book Clinic DNA ($160)', preview: 'Reveals full roots', risk: 'low' },
          { id: 'burn', label: 'Burn It Tonight', preview: '-14 stress', risk: 'low' },
        ],
      });
    }

    // Career / Specialty Job / Music / Property events
    if (job && !getJobRegionStatus(state, job).paused) {
      const jobFam = getInterviewFamily(job);
      push(1.25, {
        id: `legit_promotion_offer_${state.turn}`,
        templateId: 'legit_promotion_offer',
        title: 'Overtime & Promotion Talk',
        location: job.title,
        category: 'money',
        body: `Your supervisor at ${job.title} offers a bump if you stay late all week and keep your record squeaky clean.`,
        quote: 'Keep your heat down and the next chair is yours.',
        speakerName: 'Supervisor',
        choices: [
          { id: 'grind', label: 'Take Overtime Shifts', preview: '+$140 bank · +10 perf · +8 stress', risk: 'low' },
          { id: 'pass', label: 'Keep Regular Hours', preview: '-6 stress', risk: 'low' },
        ],
      });

      if (jobFam === 'kitchen') {
        const dish = p.chefStats?.signatureDish ?? 'Blackened Ribeye & Grits';
        push(2.3, {
          id: `job_kitchen_critic_${state.turn}`,
          templateId: 'job_kitchen_critic',
          title: 'Anonymous Critic at Corner Table',
          location: job.title,
          category: 'life',
          body: `Your host spots the city paper's dining critic seated solo at Table 4 during Friday dinner rush.`,
          quote: 'Send the absolute cleanest plate off the pass.',
          speakerName: 'Expo Runner',
          choices: [
            { id: 'signature', label: `Send ${dish}`, preview: 'Biz/perf check · +Star & +$260 tips', risk: 'med' },
            { id: 'comp', label: 'Comp Dessert & Wine', preview: '-$45 · +karma · +8 perf', risk: 'low' },
            { id: 'steady', label: 'Run Normal Ticket', preview: '+$80 tips · low stress', risk: 'low' },
          ],
        });
        push(1.8, {
          id: `job_kitchen_walkout_${state.turn}`,
          templateId: 'job_kitchen_walkout',
          title: 'Friday Dish Pit Walkout',
          location: job.title,
          category: 'life',
          body: 'Two line hands walked out twenty minutes before the theater crowd hit.',
          quote: 'Ticket rail is stacking to the floor—what are we doing?',
          speakerName: 'Sous Cook',
          choices: [
            { id: 'double_station', label: 'Cover Both Stations', preview: '+$190 bank · +10 perf · +12 stress', risk: 'med' },
            { id: 'hire_cash', label: 'Call Cousin for $70 Cash', preview: '-$70 cash · +6 clout · -4 stress', risk: 'low' },
          ],
        });
      }

      if (jobFam === 'combat') {
        if (job.id === 'boxer') {
          push(2.5, {
            id: `job_boxer_shortnotice_${state.turn}`,
            templateId: 'job_boxer_shortnotice',
            title: 'Short-Notice Co-Main Offer',
            location: 'Metro Boxing Gym',
            category: 'conflict',
            body: 'An undefeated out-of-town contender lost his opponent at weigh-ins. Promoters want you on 48 hours notice.',
            quote: 'Double purse if you make weight tonight.',
            speakerName: 'Fight Promoter',
            choices: [
              { id: 'take_fight', label: 'Sign the Bout Tonight', preview: 'Str/street test · +$720+ purse · HP risk', risk: 'high' },
              { id: 'spar_instead', label: 'Stay in Gym Camp', preview: '+3 str · +6 perf · campReady', risk: 'low' },
            ],
          });
        } else {
          push(2.1, {
            id: `job_security_vip_${state.turn}`,
            templateId: 'job_security_vip',
            title: 'VIP Entourage at Side Door',
            location: job.title,
            category: 'law',
            body: 'An armed entourage presses past the velvet rope waving folded fifties to skip the wand check.',
            quote: 'Look the other way—we stay twenty minutes tops.',
            speakerName: 'VIP Handler',
            choices: [
              { id: 'bounce', label: 'Hold Line & Turn Away', preview: '+10 perf · +6 clout · -6 heat', risk: 'med' },
              { id: 'bribe', label: 'Pocket $160 & Look Away', preview: '+$160 cash · +10 heat', risk: 'high' },
            ],
          });
        }
      }

      if (jobFam === 'tech') {
        push(2.2, {
          id: `job_tech_ransom_${state.turn}`,
          templateId: 'job_tech_ransom',
          title: '2AM Staging Breach Ping',
          location: job.title,
          category: 'money',
          body: 'Alert monitors light up—someone left an unpatched API token exposed on staging.',
          quote: 'Lock the cluster before morning standup.',
          speakerName: 'On-Call Pager',
          choices: [
            { id: 'patch_clean', label: 'Pull All-Nighter Hotfix', preview: '+$320 bank · +3 tech · +10 perf · +10 stress', risk: 'med' },
            { id: 'escalate', label: 'Escalate & Rotate Keys', preview: '+6 perf · -4 heat · low stress', risk: 'low' },
          ],
        });
      }

      if (jobFam === 'law') {
        push(2.2, {
          id: `job_law_witness_${state.turn}`,
          templateId: 'job_law_witness',
          title: 'Key Witness Flips Pre-Docket',
          location: job.title,
          category: 'law',
          body: 'Your morning docket witness stops answering calls right before opening motions.',
          quote: 'Judge wants our motion papers by nine sharp.',
          speakerName: 'Senior Partner',
          choices: [
            { id: 'motion_suppress', label: 'File Suppression Brief', preview: '+3 law · +$340 bank · +10 perf', risk: 'med' },
            { id: 'plea_deal', label: 'Cut Quiet Settlement', preview: '-6 heat · +5 karma · +$150 bank', risk: 'low' },
          ],
        });
      }

      if (jobFam === 'trade') {
        push(2.2, {
          id: `job_trade_contraband_${state.turn}`,
          templateId: 'job_trade_contraband',
          title: 'Unmarked Crate on Manifest',
          location: job.title,
          category: 'gang',
          body: 'Late-shift crew rolls an unnumbered wooden crate off the flatbed with an envelope taped on top.',
          quote: 'Lose the barcode and it never hit your bay.',
          speakerName: 'Night Dispatcher',
          choices: [
            { id: 'refuse_log', label: 'Log Clean & Reject Crate', preview: '+10 perf · -6 heat · +6 karma', risk: 'low' },
            { id: 'look_away', label: 'Pocket $280 & Look Away', preview: '+$280 cash · +12 heat · +6 clout', risk: 'high' },
          ],
        });
      }

      if (jobFam === 'business') {
        push(2.2, {
          id: `job_biz_insider_${state.turn}`,
          templateId: 'job_biz_insider',
          title: 'Early Rezoning Whisper',
          location: job.title,
          category: 'money',
          body: 'A city planner slips a draft parcel map across the conference table before public bidding opens.',
          quote: 'Corner blocks near the rail line triple next quarter.',
          speakerName: 'Board Contact',
          choices: [
            { id: 'buy_note', label: 'Acquire Option Note ($180)', preview: '-$180 · +$430 bank · +8 clout · +8 heat', risk: 'med' },
            { id: 'file_clean', label: 'Decline & Log Disclosure', preview: '+10 perf · +8 karma · -6 heat', risk: 'low' },
          ],
        });
      }

      if (jobFam === 'general') {
        push(2.0, {
          id: `job_general_regular_${state.turn}`,
          templateId: 'job_general_regular',
          title: 'Envelope Left on the Counter',
          location: job.title,
          category: 'life',
          body: 'Closing up alone, you spot a fat unsealed bank envelope dropped under the waiting bench.',
          quote: 'No name on the flap—just $220 in twenties.',
          speakerName: 'Night Shift',
          choices: [
            { id: 'return_it', label: 'Hold in Safe for Regular', preview: '+12 karma · +10 perf · +$65 reward', risk: 'low' },
            { id: 'keep_cash', label: 'Slide It in Your Pocket', preview: '+$220 cash · -8 karma · +6 heat', risk: 'med' },
          ],
        });
      }
    }

    // Music / Label Monthly Drama (runs whether music job or active catalog)
    const hasMusicCareer =
      (p.musicReleases?.length ?? 0) > 0 || Boolean(p.musicLabel) || (job ? getInterviewFamily(job) === 'music' : false);
    if (hasMusicCareer) {
      const stageName = getPlayerArtistName(state);
      push(p.musicLabel ? 2.1 : 1.5, {
        id: `job_music_sample_${state.turn}`,
        templateId: 'job_music_sample',
        title: 'Uncleared Loop Legal Notice',
        location: p.musicLabel?.labelName ?? 'Midnight Sound Studio',
        category: 'money',
        body: `An old session guitarist claims your hottest hook lifts four bars of his 1998 tape. ${stageName}'s streams are climbing fast.`,
        quote: 'Clear the split cleanly or watch the distributor freeze payouts.',
        speakerName: p.musicLabel ? 'Label A&R' : 'Indie Distro',
        choices: [
          { id: 'clear_fee', label: 'Pay Clearance ($160)', preview: '-$160 · +18 buzz · +5 music', risk: 'low' },
          { id: 're_record', label: 'Re-Cut Instrumentation', preview: '+4 music · +8 stress · keeps rights', risk: 'low' },
          { id: 'duck', label: 'Push Leak & Stall', preview: '+10 clout · +10 heat · buzz swing', risk: 'high' },
        ],
      });
      push(1.7, {
        id: `job_music_festival_${state.turn}`,
        templateId: 'job_music_festival',
        title: 'Last-Minute Showcase Slot',
        location: `${state.city.name} Amphitheater`,
        category: 'social',
        body: `An opener missed their flight—promoters offer ${stageName} twenty minutes in front of 900 heads tonight.`,
        quote: 'Bring crisp stems and zero dead air.',
        speakerName: 'Stage Manager',
        choices: [
          { id: 'headline_set', label: 'Play Live Set', preview: 'Music test · +$340+ · +10 clout · +16 buzz', risk: 'med' },
          { id: 'pass_rest', label: 'Save Voice & Stay Home', preview: '-8 stress', risk: 'low' },
        ],
      });
    }

    if (state.properties.length > 0) {
      const prop = pick(state.properties, rng);
      push(1.6, {
        id: `prop_tenant_short_${state.turn}`,
        templateId: 'prop_tenant_short',
        title: 'Tenant Two Months Short',
        location: prop.label,
        category: 'money',
        body: `Your tenant at ${prop.label} slid a folded note under the door asking for two extra weeks.`,
        quote: 'My hours got sliced at the warehouse, I swear I got you.',
        speakerName: 'Tenant',
        choices: [
          { id: 'plan', label: 'Work Out a Plan', preview: '+$45 · -6 stress', risk: 'low' },
          {
            id: 'crew',
            label: p.gangId ? 'Send Crew to Collect' : 'Hire Debt Collector',
            preview: '+$130 · +12 heat',
            risk: 'high',
          },
          { id: 'evict', label: 'Serve Notice', preview: '+$80 · +10 stress', risk: 'med' },
        ],
      });
    }

    if (hasBusiness) {
      const bizProp = state.properties.find((pr) => pr.isFront) ?? state.properties[0];
      push(p.gangId ? 0.9 : 2.1, {
        id: `biz_supplier_deal_${state.turn}`,
        templateId: 'biz_supplier_deal',
        title: 'Bulk Vendor Offer',
        location: bizProp?.label ?? tileLabel,
        category: 'money',
        body: `A regional distributor dropped by ${bizProp?.label ?? 'your shop'} offering last-quarter stock at half price if you pay cash today.`,
        quote: 'First come, first served—my truck leaves the loop at five.',
        speakerName: 'Wholesale Rep',
        choices: [
          { id: 'buy', label: 'Lock In Bulk Stock ($120)', preview: '-$120 · +$215 bank margin', risk: 'low' },
          { id: 'negotiate', label: 'Counter-Offer Lower', preview: 'Uses biz/clout · +$110 cash', risk: 'med' },
          { id: 'pass', label: 'Stick to Regular Vendor', preview: '-4 stress · +4 karma', risk: 'low' },
        ],
      });
      push(p.gangId ? 0.8 : 1.9, {
        id: `biz_customer_buzz_${state.turn}`,
        templateId: 'biz_customer_buzz',
        title: 'Local Paper Spotlight',
        location: bizProp?.label ?? tileLabel,
        category: 'social',
        body: `A neighborhood reviewer loved how clean ${bizProp?.label ?? 'your business'} ran this week and wants to run a short weekend feature.`,
        quote: 'People around here are tired of shady spots—you earned the shoutout.',
        speakerName: 'City Reporter',
        choices: [
          { id: 'feature', label: 'Host Photo Shoot', preview: '+$165 bank · +8 clout · +4 karma', risk: 'low' },
          { id: 'discount', label: 'Run Neighbor Discount', preview: '+14 karma · +$95 cash · -6 stress', risk: 'low' },
          { id: 'quiet', label: 'Keep It Low-Key', preview: '-10 heat · -6 stress', risk: 'low' },
        ],
      });
    }

    // Always-available lifestyle & street classics
    push(1.1, {
      id: `barber_botched_lineup_${state.turn}`,
      templateId: 'barber_botched_lineup',
      title: 'Rush-Hour Barber Slip',
      location: 'Fade Lab Barbershop',
      category: 'life',
      body: 'New chair guy bumped your hairline half an inch back while watching the game.',
      quote: 'My bad bro—I can taper it out!',
      speakerName: 'Apprentice Barber',
      choices: [
        { id: 'hat', label: 'Wear a Cap & Eat It', preview: '-16 fresh · +$20 comp', risk: 'low' },
        { id: 'bald', label: 'Go Clean Bald', preview: 'fresh 85 · +4 clout', risk: 'low' },
        { id: 'refund', label: 'Demand Full Refund', preview: '+$30 · +6 stress', risk: 'med' },
      ],
    });

    if (isStreetInvolved || tile?.zone === 'hood' || tile?.zone === 'projects') {
      push(1.1, {
        id: `evt_dice_${state.turn}`,
        templateId: 'dice',
        title: 'Late-Night Dice Game',
        location: 'Behind the 4th St Laundromat',
        category: 'money',
        body: 'Four regulars crouched around a warm dryer vent shooting seven-eleven. Crisp twenties folded on concrete.',
        quote: 'You scared money or you throwing forty in the ring?',
        speakerNpcId: livingHomie?.id,
        speakerName: livingHomie?.name ?? 'Local Regular',
        choices: [
          { id: 'play_big', label: 'Throw $80 In', preview: 'High swing · +clout', risk: 'high' },
          { id: 'play_small', label: 'Bet $30 Light', preview: 'Balanced cash roll', risk: 'med' },
          { id: 'walk', label: 'Watch & Leave', preview: '+2 clout · zero risk', risk: 'low' },
        ],
      });
    }

    if (Boolean(p.gangId) || p.heat >= 12 || (p.skills?.street ?? 0) >= 14 || Boolean(p.carryWeaponId)) {
      push(1.1, {
        id: `evt_drop_${state.turn}`,
        templateId: 'drop',
        title: 'Unmarked Duffel Behind Warehouse',
        location: 'Old Freight Alley',
        category: 'conflict',
        body: 'A black zipper bag sits tucked behind a green dumpster. No plates nearby, only buzzing streetlights.',
        quote: 'Nobody leaves tape on a zipper by accident.',
        speakerName: 'Street Instinct',
        choices: [
          { id: 'grab', label: 'Take It & Split', preview: 'Cash haul / ambush', risk: 'high' },
          {
            id: 'sell_info',
            label: p.gangId ? 'Sell Tip to Crew' : 'Pass Tip to Contact',
            preview: '+$95 · +clout',
            risk: 'med',
          },
          { id: 'leave', label: 'Walk Straight Past', preview: '-heat · -stress', risk: 'low' },
        ],
      });
    }

    if (policeOn && (p.heat >= 15 || Boolean(p.gangId) || Boolean(p.wantedFugitive) || state.city.policeSweepActive)) {
      push(1.1, {
        id: `evt_sweep_${state.turn}`,
        templateId: 'sweep',
        title: 'Two Units Blocking Commercial',
        location: 'Diner Intersection',
        category: 'law',
        body: 'Red and blue reflections splash off laundromat glass. Officers are running IDs on everybody on the sidewalk.',
        quote: 'Keep walking normal or duck inside before they shine the beam.',
        speakerName: 'Street Alert',
        choices: [
          { id: 'diner', label: 'Duck Into Diner ($15)', preview: '-16 heat · +food', risk: 'low' },
          { id: 'alley', label: 'Cut Through Alley', preview: 'Escape · +clout', risk: 'med' },
          { id: 'calm', label: 'Walk Straight Through', preview: 'Safe if clean Carry & heat < 35', risk: 'high' },
        ],
      });
    }

    if (nemesisOn && (Boolean(p.gangId) || Boolean(livingRival) || p.heat >= 18)) {
      push(1.0, {
        id: `evt_press_${state.turn}`,
        templateId: 'rival_press',
        title: 'Auto Shop Stare-Down',
        location: 'Main St Auto Shop',
        category: 'conflict',
        body: `${livingRival?.name ?? 'A rival runner'} steps past the garage bay wiping grease off knuckles. Phones tilt upward.`,
        quote: 'You really wanna test your luck while the whole strip is watching?',
        speakerNpcId: livingRival?.id,
        speakerName: livingRival?.name ?? 'Rival Lookout',
        choices: [
          { id: 'swing', label: 'Swing First', preview: '+clout · +heat · HP risk', risk: 'high' },
          { id: 'talk', label: 'Cold Talk Down', preview: 'Defuse or lose face', risk: 'med' },
          { id: 'dip', label: 'Back Off Clean', preview: '-clout · keep HP', risk: 'low' },
        ],
      });
    }

    if (candidates.length === 0) return null;
    const totalWeight = candidates.reduce((s, c) => s + c.weight, 0);
    let roll = rng() * totalWeight;
    let chosen = candidates[0].evt;
    for (const c of candidates) {
      roll -= c.weight;
      if (roll <= 0) {
        chosen = c.evt;
        break;
      }
    }
    state.eventCooldowns[chosen.templateId] = state.turn;
    return chosen;
  },
};

export const transitAmbushPlugin: GamePlugin = {
  id: 'transit_ambush',
  name: 'Mid-Transit Ambushes',
  description: 'Crossing rival turf or hunting territory rolls corner ambush encounters using gang aggression & grudge scores.',
  defaultEnabled: true,
  disableNote: 'Turning off clears any blocking mid-transit ambush.',
  onDisable: (state) => {
    if (state.pendingAmbush && (!state.pendingAmbush.source || state.pendingAmbush.source === 'transit')) {
      state.pendingAmbush = null;
    }
    return state;
  },
  onTransitCheck: ({ state, rng }, tile: Tile): PendingAmbush | null => {
    if (tile.isRoad || state.prison) return null;
    if (!tile.gangId || tile.gangId === state.player.gangId) return null;

    const gang = state.gangs.find((g) => g.id === tile.gangId);
    if (!gang || !gang.isActive) return null;

    const p = state.player;
    const playerGang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) : null;
    const treatyStatus = playerGang ? getGangTreatyStatus(playerGang, gang.id) : null;

    // 1. Check direct hostility: blood wars, beef, or local hostile NPCs in this crew
    const gangNpcs = state.npcs.filter(
      (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.gangId === gang.id
    );
    const maxNpcGrudge = gangNpcs.reduce((m, n) => Math.max(m, n.grudgeScore), 0);
    const hasPersonalHostile = gangNpcs.some((n) => n.grudge === 'beef' || n.grudge === 'blood');
    const inBloodWar = treatyStatus === 'blood' || treatyStatus === 'war' || gang.grudge === 'blood';
    const hasBeef = treatyStatus === 'beef' || gang.grudge === 'beef' || hasPersonalHostile || maxNpcGrudge >= 40;
    const isHostile = inBloodWar || hasBeef;

    // 2. Skip allied, truce, or positively bonded turf unless personally beefing
    if (!isHostile) {
      if (treatyStatus === 'alliance' || treatyStatus === 'truce' || treatyStatus === 'ceasefire' || treatyStatus === 'allied') {
        return null;
      }
      if (gang.relation >= 20 && gang.grudge === 'none') {
        return null;
      }
      // Cooldown prevents unaffiliated / neutral civilians from getting chain-mugged on adjacent tiles
      if (p.lastAmbushTurn !== undefined && state.turn - p.lastAmbushTurn < 2) {
        return null;
      }
    }

    const roughZone = tile.zone === 'projects' || tile.zone === 'hood' || tile.zone === 'industrial' || tile.zone === 'waterfront';
    const crisis = state.city.activeCrisis?.kind;
    const highChaos = crisis === 'riot' || crisis === 'armageddon';

    // 3. Unaffiliated civilians with zero beef only face light random muggings in rough hoods (or chaos crises)
    if (!isHostile && !roughZone && !highChaos) {
      return null;
    }

    const homeTile = state.tiles.find((t) => t.id === p.homeTileId);
    const scannerBonus = p.scannerActiveTurn === state.turn ? -0.14 : 0;
    const crisisMod =
      crisis === 'armageddon'
        ? 0.14
        : crisis === 'riot'
          ? 0.08
          : crisis === 'crackdown'
            ? -0.09
            : 0;

    let chance = 0;
    if (isHostile) {
      // Blood wars and real beef keep their brutal pressure intact
      const baseHostile = inBloodWar ? 0.28 : 0.16;
      const grudgeBoost = Math.max(maxNpcGrudge, inBloodWar ? 85 : 50) / 230;
      chance = clamp(
        baseHostile +
          (gang.aggression ?? 0.55) * 0.16 +
          grudgeBoost +
          p.heat * 0.002 +
          scannerBonus +
          crisisMod -
          (homeTile?.zone === 'suburbs' ? 0.06 : 0) -
          (p.hasCar ? 0.06 : 0),
        0.08,
        0.74
      );
    } else if (!p.gangId) {
      // Light random street mugging risk for unaffiliated civilians in rough hoods (~2%–5%)
      const roughBase = tile.zone === 'projects' ? 0.04 : tile.zone === 'hood' ? 0.032 : 0.022;
      chance = clamp(
        roughBase +
          p.heat * 0.0005 +
          (p.cash >= 2500 ? 0.015 : 0) +
          crisisMod * 0.4 +
          scannerBonus -
          (p.hasCar ? 0.02 : 0),
        0.01,
        0.065
      );
    } else {
      // Affiliated member crossing neutral rival hood without active beef: tense but manageable
      chance = clamp(
        0.05 +
          (gang.aggression ?? 0.55) * 0.08 +
          p.heat * 0.001 +
          crisisMod +
          scannerBonus -
          (p.hasCar ? 0.04 : 0),
        0.02,
        0.16
      );
    }
    chance *= 1 - getSecuritySpec(state).mitigation;

    if (rng() >= chance) return null;

    const crewNpc =
      gangNpcs.find((n) => n.grudge === 'blood' || n.grudge === 'beef') ??
      gangNpcs[0];
    const isMugging = !isHostile && !p.gangId;
    const tollCost = isMugging
      ? Math.min(Math.max(60, Math.round((p.cash || 150) * 0.08)), 380)
      : Math.min(Math.max(150, Math.round((p.cash || 250) * 0.14)), 850);

    return {
      tileId: tile.id,
      col: tile.col,
      row: tile.row,
      location: tile.label,
      gangId: gang.id,
      gangName: isMugging ? `${gang.name} Corner Crew` : gang.name,
      gangColor: gang.color,
      attackerNpcId: crewNpc?.id,
      attackerName: crewNpc?.name ?? (isMugging ? 'Corner Muggers' : `${gang.tag} Lookouts`),
      reason: inBloodWar
        ? 'Blood war — they spotted you immediately.'
        : hasBeef
          ? 'Unfinished beef on their corner.'
          : isMugging
            ? 'Wrong block after dark — demanding pocket cash.'
            : 'Taxing rival colors cutting across turf.',
      tollCost,
      remainingPath: [],
      prevCol: p.tileCol,
      prevRow: p.tileRow,
      source: 'transit',
    };
  },
};

export const musicCulturePlugin: GamePlugin = {
  id: 'music',
  name: 'Music Career & Beefs',
  description: 'Streaming royalties, charting releases, and rival diss response tracks.',
  defaultEnabled: true,
};

export const drugTrapPlugin: GamePlugin = {
  id: 'drug_trap',
  name: 'Drug Trap & Stash Risk',
  description: 'Monthly trap heat cooldown, drug tolerance drift, and stash raids.',
  defaultEnabled: true,
};

export const npcSpiralsPlugin: GamePlugin = {
  id: 'npc_spirals',
  name: 'NPC Spirals & Addiction',
  description: 'Family and homies developing dependency, street debt, or crash spirals.',
  defaultEnabled: true,
  disableNote: 'Turning off pauses spiral triggers without wiping NPC history.',
  onDisable: (state) => {
    if (state.pendingEvent?.templateId?.startsWith('evt_spiral_')) {
      state.pendingEvent = null;
    }
    return state;
  },
};

export const worldPregnanciesPlugin: GamePlugin = {
  id: 'world_pregnancies',
  name: 'World NPC Pregnancies',
  description: 'Autonomous city births and new town locals across generations.',
  defaultEnabled: true,
};

export const neighborRegionPlugin: GamePlugin = {
  id: REGION_PLUGIN_ID,
  name: 'Neighboring Region & Sea Travel',
  description: '8-sector ring of neighboring cities, towns, bridges, ferries, and open water around your city.',
  defaultEnabled: true,
  disableNote: 'Turning off returns you and regional NPCs safely to your home city.',
  onEnable: (state) => {
    ensureRegionState(state);
    return state;
  },
  onDisable: (state, helpers) => consolidateRegionOnDisable(state, helpers?.createNpc),
  onTurnTick: ({ state, rng, addFeed }) => {
    ensureRegionState(state);
    tickRegionMonthly(state, rng, addFeed);
  },
};

export const cataclysmsPlugin: GamePlugin = {
  id: CATACLYSMS_PLUGIN_ID,
  name: 'Rare Cataclysms',
  description: 'Ultra-rare multi-turn disasters: Mega-Tsunami, Zombie Outbreak, Major Quake, Solar EMP, and run-ending Asteroid.',
  defaultEnabled: false,
  disableNote: 'Turning off clears any active cataclysm immediately.',
  onDisable: (state) => clearCataclysmIfDisabled(state),
};

export const musicReduxPlugin: GamePlugin = {
  id: MUSIC_REDUX_PLUGIN_ID,
  name: 'Music Redux',
  description: 'Era-aware NPC rappers & producers, regional subgenres, cover art studio, video shoots, dynamic 360 labels, player imprints, beef wars, RICO self-snitching & The Whammies.',
  defaultEnabled: false,
  disableNote: 'Safely hibernates Redux progress without wiping artists, covers, imprints, or plaques.',
  onEnable: (state) => wakeAndReconcileMusicRedux(state),
  onDisable: (state) => hibernateMusicRedux(state),
  onTurnTick: ({ state, rng, addFeed, addBanner }) => {
    tickMusicReduxMonthly(state, rng, addFeed, addBanner);
  },
};

export const ALL_PLUGINS: GamePlugin[] = [
  worldNewsPlugin,
  survivalPlugin,
  economyPlugin,
  gangWarPlugin,
  policeAndPrisonPlugin,
  nemesisHuntPlugin,
  eventsPlugin,
  transitAmbushPlugin,
  musicCulturePlugin,
  musicReduxPlugin,
  drugTrapPlugin,
  npcSpiralsPlugin,
  worldPregnanciesPlugin,
  neighborRegionPlugin,
  cataclysmsPlugin,
];

export function isPluginActive(state: GameState, pluginId: string): boolean {
  const val = state.settings.enabledPlugins[pluginId];
  if (val === undefined) {
    const def = ALL_PLUGINS.find((p) => p.id === pluginId);
    return def ? def.defaultEnabled : false;
  }
  return val;
}

export function togglePluginSafe(
  prev: GameState,
  pluginId: string,
  nextEnabled: boolean,
  helpers?: PluginToggleHelpers
): { state: GameState; toast?: string } {
  const plugin = ALL_PLUGINS.find((p) => p.id === pluginId);
  let next: GameState = cloneGameState(prev);
  next.settings.enabledPlugins = { ...next.settings.enabledPlugins, [pluginId]: nextEnabled };
  if (nextEnabled) {
    if (plugin?.onEnable) next = plugin.onEnable(next, helpers);
    if (pluginId === CATACLYSMS_PLUGIN_ID && next.settings.crisisFrequency === 'off') {
      return {
        state: next,
        toast: `${plugin?.name ?? 'Rare Cataclysms'} enabled (set Crisis Frequency above Off to allow natural spawns).`,
      };
    }
    return { state: next, toast: plugin ? `${plugin.name} enabled.` : undefined };
  }

  let note = '';
  if (pluginId === 'police' && (prev.prison || prev.pendingTrial || prev.player.wantedFugitive)) {
    note = ' Active sentence/warrant cleared.';
  } else if (pluginId === REGION_PLUGIN_ID && prev.region && prev.region.activeSectorKey !== 'C') {
    note = ' Returned safely to home city.';
  } else if (
    prev.pendingAmbush &&
    ((pluginId === 'nemesis' && (!prev.pendingAmbush.source || prev.pendingAmbush.source === 'nemesis')) ||
      (pluginId === 'transit_ambush' && (!prev.pendingAmbush.source || prev.pendingAmbush.source === 'transit')) ||
      (pluginId === 'gangs' && prev.pendingAmbush.source === 'gangs'))
  ) {
    note = ' Active ambush cleared.';
  }
  if (plugin?.onDisable) next = plugin.onDisable(next, helpers);
  return { state: next, toast: plugin ? `${plugin.name} paused.${note}` : undefined };
}

export function runTurnPlugins(ctx: PluginContext): void {
  for (const plugin of ALL_PLUGINS) {
    if (!isPluginActive(ctx.state, plugin.id)) continue;
    plugin.onTurnTick?.(ctx);
  }
  for (const plugin of ALL_PLUGINS) {
    if (!isPluginActive(ctx.state, plugin.id)) continue;
    plugin.onGangTick?.(ctx);
  }
  tickCityCrisis(ctx.state, ctx.rng, ctx.addFeed, ctx.addBanner);
  if (!ctx.state.pendingEvent && !ctx.state.pendingTrial && !ctx.state.player.dead) {
    for (const plugin of ALL_PLUGINS) {
      if (!isPluginActive(ctx.state, plugin.id)) continue;
      const evt = plugin.onEventRoll?.(ctx);
      if (evt) {
        ctx.state.pendingEvent = evt;
        break;
      }
    }
  }
}

export function runTransitPlugins(ctx: PluginContext, tile: Tile): PendingAmbush | null {
  for (const plugin of ALL_PLUGINS) {
    if (!isPluginActive(ctx.state, plugin.id)) continue;
    const hit = plugin.onTransitCheck?.(ctx, tile);
    if (hit) return hit;
  }
  return null;
}

/* ============================================================================
   ACTIONABLE REMINDERS GENERATOR (Derived live from GameState)
   ============================================================================ */

export function computeReminders(state: GameState): ReminderItem[] {
  const items: ReminderItem[] = [];
  const p = state.player;

  if (state.pendingTrial) {
    items.push({
      id: 'rem_trial',
      label: 'Court hearing waiting',
      detail: state.pendingTrial.charge,
      severity: 'urgent',
      targetTab: 'self',
      targetSelfSubTab: 'profile',
    });
  }
  if (state.prison) {
    items.push({
      id: 'rem_prison',
      label: `${state.prison.monthsLeft}m left in county`,
      detail: state.prison.solitaryMonths > 0 ? `Solitary (${state.prison.solitaryMonths}m)` : 'Open pod console in Self',
      severity: 'urgent',
      targetTab: 'self',
      targetSelfSubTab: 'profile',
    });
    const activeInj = (p.injuries ?? []).some((i) => i.monthsLeft > 0);
    const activeCond = (p.conditions ?? []).length > 0;
    if (p.hp <= 45 || activeInj || activeCond) {
      items.push({
        id: 'rem_infirmary',
        label: p.hp <= 45 ? `HP low (${Math.round(p.hp)}) — Infirmary` : 'Medical bay available',
        detail: 'Visit County Infirmary inside Self → Pod',
        severity: p.hp <= 45 ? 'urgent' : 'warn',
        targetTab: 'self',
        targetSelfSubTab: 'profile',
      });
    }
    return items;
  }
  if (state.pendingCheckpoint && isRegionActive(state)) {
    items.push({
      id: 'rem_checkpoint',
      label: 'Border checkpoint stop',
      detail: state.pendingCheckpoint.location,
      severity: 'urgent',
      targetTab: 'map',
    });
  }
  if (state.pendingAmbush) {
    items.push({
      id: 'rem_ambush',
      label: 'Ambush in progress',
      detail: state.pendingAmbush.location,
      severity: 'urgent',
      targetTab: 'map',
      targetTile: { col: state.pendingAmbush.col, row: state.pendingAmbush.row },
    });
  }
  if (p.food <= 24) {
    const diner = getPoiTile(state, 'diner') ?? getPoiTile(state, 'corner');
    items.push({
      id: 'rem_food',
      label: `Food low (${Math.round(p.food)})`,
      detail: 'Grab a plate before HP drains',
      severity: 'urgent',
      targetTab: 'map',
      targetTile: diner ? { col: diner.col, row: diner.row } : { col: p.tileCol, row: p.tileRow },
    });
  }
  if (p.hp <= 45) {
    items.push({
      id: 'rem_hp',
      label: `HP critical (${Math.round(p.hp)})`,
      detail: 'Visit Mercy Clinic or patch up',
      severity: 'urgent',
      targetTab: 'self',
      targetSelfSubTab: 'profile',
    });
  }
  if (p.heat >= 62) {
    items.push({
      id: 'rem_heat',
      label: `Heat high (${Math.round(p.heat)})`,
      detail: 'Stash illegal iron & lay low',
      severity: 'warn',
      targetTab: 'self',
      targetSelfSubTab: 'gear',
    });
  }
  const carry = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : null;
  if (carry && carry.maxAmmo > 0 && carry.ammo === 0) {
    items.push({
      id: 'rem_ammo',
      label: `${carry.name} out of ammo`,
      detail: 'Reload inside Gear',
      severity: 'warn',
      targetTab: 'self',
      targetSelfSubTab: 'gear',
    });
  }
  if (carry && (carry.durability ?? 100) < 35) {
    items.push({
      id: 'rem_wep_wear',
      label: `${carry.name} worn (${carry.durability}%)`,
      detail: 'Repair in Gear to prevent jams',
      severity: 'warn',
      targetTab: 'self',
      targetSelfSubTab: 'gear',
    });
  }
  const activeVeh = p.activeVehicleId ? p.vehicles.find((v) => v.id === p.activeVehicleId) : null;
  if (activeVeh && (activeVeh.condition ?? 100) < 45) {
    items.push({
      id: 'rem_veh_wear',
      label: `${activeVeh.name} damaged (${activeVeh.condition}%)`,
      detail: 'Repair at Auto Shop / Gear',
      severity: 'info',
      targetTab: 'self',
      targetSelfSubTab: 'gear',
    });
  }
  if (p.fresh <= 28) {
    items.push({
      id: 'rem_fresh',
      label: `Fresh low (${Math.round(p.fresh)})`,
      detail: 'Hit Fade Lab Barber ($25)',
      severity: 'info',
      targetTab: 'self',
      targetSelfSubTab: 'profile',
    });
  }
  if (p.activeInitiation) {
    items.push({
      id: 'rem_init',
      label: 'Gang initiation open',
      detail: p.activeInitiation.label,
      severity: 'info',
      targetTab: 'self',
      targetSelfSubTab: 'profile',
    });
  }
  if (state.pendingEvent) {
    items.push({
      id: 'rem_evt',
      label: 'Choice event waiting',
      detail: state.pendingEvent.title,
      severity: 'info',
      targetTab: 'feed',
    });
  }
  const latePreg = (state.pregnancies ?? []).find((pr) => pr.discovered && pr.monthsElapsed >= 7);
  if (latePreg) {
    const dueIn = Math.max(1, 9 - latePreg.monthsElapsed);
    items.push({
      id: `rem_preg_${latePreg.id}`,
      label: latePreg.carrier === 'player' ? `Baby due in ${dueIn}m` : `${latePreg.partnerName} due in ${dueIn}m`,
      detail: latePreg.status === 'denied' ? 'Denied pregnancy nearing term' : 'Final trimester — Self → Ledger',
      severity: dueIn <= 1 ? 'warn' : 'info',
      targetTab: 'self',
      targetSelfSubTab: 'ledger',
    });
  }
  const upgradeable = state.properties.find((pr) => pr.upgradeLevel < 3 && p.cash + p.bank >= (pr.upgradeLevel + 1) * 180);
  if (upgradeable) {
    items.push({
      id: 'rem_upg',
      label: `Upgrade ready: ${upgradeable.label}`,
      detail: `Lvl ${upgradeable.upgradeLevel + 1} boosts passive rent`,
      severity: 'info',
      targetTab: 'city',
    });
  }
  const freeBlood = state.npcs.find((n) => n.alive && !n.inPrison && n.grudge === 'blood');
  if (freeBlood) {
    items.push({
      id: 'rem_blood',
      label: `Blood rival active: ${freeBlood.name}`,
      detail: 'Watch corners — stay armed or lay low',
      severity: 'warn',
      targetTab: 'people',
    });
  }
  const mReduxRems = getMusicReduxReminders(state);
  if (mReduxRems.length > 0) items.push(...mReduxRems);
  return items;
}
