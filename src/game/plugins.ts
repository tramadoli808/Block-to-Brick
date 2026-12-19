import { JOBS, PRISON_JOBS, STREET_RANKS, WORLD_NEWS_POOL } from './data';
import type { GamePlugin, GameState, PendingAmbush, PendingEvent, PluginContext, ReminderItem, Tile } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

export const worldNewsPlugin: GamePlugin = {
  id: 'world_news',
  name: 'World News & Modifiers',
  description: 'Local & global headlines that actively shift bank APY, sweep heat, stress, and hustle pay.',
  defaultEnabled: true,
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
    const recMod = state.city.activeModifier === 'recession' ? 0.88 : 1;

    let totalRent = 0;
    for (const prop of state.properties) {
      const mult = prop.upgradeLevel === 0 ? 1 : prop.upgradeLevel === 1 ? 1.3 : prop.upgradeLevel === 2 ? 1.65 : 2.1;
      totalRent += Math.round(prop.rent * mult * recMod);
    }

    let jobPay = 0;
    let jobName = '';
    if (p.jobId && !jailed) {
      const job = JOBS.find((j) => j.id === p.jobId);
      if (job) {
        if (p.heat > job.maxHeat + 18 || p.wantedFugitive) {
          p.jobId = null;
          addFeed({
            category: 'law',
            location: job.title,
            title: `Let Go From ${job.title}`,
            body: 'HR pulled you aside after seeing unmarked cruisers linger outside the lot.',
            deltas: [{ label: 'fired', tone: 'neg' }],
          });
          addBanner({ title: 'Job Lost', detail: `${job.title} dropped you over heat.`, tone: 'brick' });
        } else {
          jobPay = Math.round(job.pay * (state.city.activeModifier === 'studio_boom' && job.id === 'producer' ? 1.25 : 1));
          jobName = job.title;
          p.bank += jobPay;
          p.stress = clamp(p.stress + 4, 0, 100);
        }
      }
    }

    let streetCut = 0;
    if (p.gangId && p.streetRankIndex >= 2 && !jailed) {
      streetCut = STREET_RANKS[p.streetRankIndex].taxBonus;
      p.cash += streetCut;
    }

    const apyRate = (state.city.bankApyPct || 1) / 100;
    const interest = Math.floor(p.bank * apyRate);
    p.bank += interest;

    if (totalRent > 0) p.cash += totalRent;
    p.peakCash = Math.max(p.peakCash, p.cash + p.bank);

    if (totalRent > 0 || jobPay > 0 || streetCut > 0) {
      const deltas: Array<{ label: string; tone: 'pos' | 'gold' | 'blue' }> = [];
      if (jobPay > 0) deltas.push({ label: `+$${jobPay} bank`, tone: 'blue' });
      if (totalRent > 0) deltas.push({ label: `+$${totalRent} rent`, tone: 'pos' });
      if (streetCut > 0) deltas.push({ label: `+$${streetCut} cut`, tone: 'gold' });
      if (interest > 0) deltas.push({ label: `+$${interest} int`, tone: 'blue' });

      addFeed({
        category: 'money',
        location: jobPay > 0 ? jobName : 'Your Blocks',
        title: 'Monthly Cash Flow',
        body: `Books closed.${jobPay > 0 ? ` Paycheck from ${jobName} cleared.` : ''}${totalRent > 0 ? ` Rent collected across ${state.properties.length} block${state.properties.length === 1 ? '' : 's'}.` : ''}`,
        deltas,
      });
    }
  },
};

export const gangWarPlugin: GamePlugin = {
  id: 'gangs',
  name: 'Autonomous Gang Wars',
  description: 'Crews earn treasury, drift diplomacy, flip turf on war, raid on high heat, and run coups.',
  defaultEnabled: true,
  onGangTick: ({ state, rng, addFeed, addBanner }) => {
    const activeGangs = state.gangs.filter((g) => g.isActive);
    if (activeGangs.length === 0) return;

    const econMod = state.city.activeModifier === 'recession' ? -40 : 0;
    const polAgg = clamp(state.city.heatLevel / 100, 0.2, 0.85);

    for (const g of activeGangs) {
      const turfTiles = state.tiles.filter((t) => !t.isRoad && t.gangId === g.id);
      // 1. Income
      g.treasury = Math.max(0, (g.treasury ?? 1800) + turfTiles.length * (180 + econMod));
      // 2. Heat decay
      g.heat = clamp(Math.round(g.heat - 6 * (1 - polAgg)), 0, 100);
      // 3. Power vacuum check
      const gangNpcs = state.npcs.filter((n) => n.alive && n.gangId === g.id);
      const leaderFree = gangNpcs.some((n) => !n.inPrison && n.name === g.leaderName);
      if (!leaderFree && gangNpcs.length > 0) {
        g.shotCallerTurnsDown = (g.shotCallerTurnsDown ?? 0) + 1;
        if (g.shotCallerTurnsDown >= 4) {
          const candidates = gangNpcs.filter((n) => !n.inPrison).sort((a, b) => b.crewRank - a.crewRank);
          if (candidates.length > 0) {
            g.leaderName = candidates[0].name;
            g.shotCallerTurnsDown = 0;
            g.cohesion = clamp((g.cohesion ?? 0.8) - 0.15, 0.2, 1);
            addFeed({
              category: 'gang',
              location: state.city.name,
              title: `${g.name} Power Shift`,
              body: `With the old seat locked down, ${candidates[0].name} stepped up to claim ${g.tag}'s top spot.`,
              deltas: [{ label: g.tag, tone: 'purple' }],
            });
          }
        }
      } else {
        g.shotCallerTurnsDown = 0;
      }
      // 5. High-heat police raid check
      if (g.heat > 75 && rng() < (g.heat - 65) / 100) {
        const freeMembers = gangNpcs.filter((n) => !n.inPrison);
        const nabbed = freeMembers.slice(0, 1 + Math.floor(rng() * 2));
        for (const m of nabbed) {
          m.inPrison = true;
          m.prisonMonths = 4 + Math.floor(rng() * 6);
        }
        g.heat = Math.max(0, g.heat - 30);
        if (nabbed.length > 0) {
          addFeed({
            category: 'law',
            location: `${g.name} Turf`,
            title: `Raid Hits ${g.name}`,
            body: `Unmarked units rolled through and picked up ${nabbed.map((x) => x.name).join(' & ')}.`,
            deltas: [{ label: `${g.tag} -30 heat`, tone: 'blue' }],
          });
        }
      }
    }

    if (state.city.activeModifier === 'truce' && rng() < 0.72) return;

    // 4. Diplomacy drift & turf strike
    const actor = pick(activeGangs, rng);
    const gangTiles = state.tiles.filter((t) => !t.isRoad && t.gangId === actor.id);
    if (gangTiles.length === 0) return;
    if (!actor.relations) actor.relations = {};

    const origin = pick(gangTiles, rng);
    const adj = state.tiles.filter(
      (t) =>
        !t.isRoad &&
        t.gangId !== actor.id &&
        t.zone !== 'suburbs' &&
        t.landmark !== 'home' &&
        t.landmark !== 'precinct' &&
        t.landmark !== 'courthouse' &&
        t.landmark !== 'bank' &&
        t.landmark !== 'park' &&
        Math.abs(t.col - origin.col) + Math.abs(t.row - origin.row) <= 2
    );

    if (adj.length > 0) {
      const target = pick(adj, rng);
      const prevGang = target.gangId ? state.gangs.find((g) => g.id === target.gangId) : null;
      if (prevGang) {
        const rel = (actor.relations[prevGang.id] ?? -15) - Math.round(rng() * 6 * (actor.aggression ?? 0.6));
        actor.relations[prevGang.id] = clamp(rel, -100, 100);
        const canStrike = rel < -50 && (actor.treasury ?? 0) > 1500 && actor.heat < 75;
        if (canStrike || rng() < 0.34) {
          target.gangId = actor.id;
          target.hasGraffiti = true;
          actor.strength = clamp(actor.strength + 3, 10, 100);
          actor.heat = clamp(actor.heat + 8, 0, 100);
          prevGang.strength = clamp(prevGang.strength - 3, 10, 100);
          actor.lastMove = `Flipped ${target.label} from ${prevGang.name}.`;
          addFeed({
            category: 'gang',
            location: target.label,
            title: `Turf Flip on ${target.label}`,
            body: `${actor.name} pushed ${prevGang.name} off ${target.label} after a late standoff.`,
            deltas: [
              { label: `${actor.tag} +1`, tone: 'gold' },
              { label: `${prevGang.tag} -1`, tone: 'neg' },
            ],
          });
          if (prevGang.id === state.player.gangId) {
            addBanner({ title: 'Turf Lost', detail: `${actor.name} took ${target.label}.`, tone: 'brick' });
          }
          return;
        }
      } else if (rng() < 0.45) {
        target.gangId = actor.id;
        target.hasGraffiti = true;
        actor.lastMove = `Claimed open block ${target.label}.`;
        return;
      }
    }
    actor.lastMove = 'Held existing blocks steady.';
  },
};

export const policeAndPrisonPlugin: GamePlugin = {
  id: 'police',
  name: 'Precinct, Trials & County',
  description: 'Sweeps check your Carry weapon slot, open Court Trials, and tick County sentences & solitary.',
  defaultEnabled: true,
  onTurnTick: ({ state, rng, addFeed, addBanner }) => {
    const p = state.player;

    // NPC prison release countdown
    for (const npc of state.npcs) {
      if (npc.alive && npc.inPrison) {
        npc.prisonMonths -= 1;
        if (npc.prisonMonths <= 0) {
          npc.inPrison = false;
          npc.prisonMonths = 0;
          addFeed({
            category: 'law',
            location: 'County Gates',
            title: `${npc.name} Released From County`,
            body: npc.grudge === 'blood' ? `${npc.name} walked free swearing blood payback.` : `${npc.name} got dropped off near Commercial.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [npc.grudge === 'blood' ? { label: 'blood threat', tone: 'neg' } : { label: 'released', tone: 'neutral' }],
          });
          if (npc.grudge === 'blood') {
            addBanner({ title: 'Nemesis Released', detail: `${npc.name} is out with a Blood grudge.`, tone: 'brick' });
          }
        }
      }
    }

    // Active player county sentence
    if (state.prison && state.prison.monthsLeft > 0) {
      const pr = state.prison;
      if (pr.solitaryMonths > 0) {
        pr.solitaryMonths -= 1;
        pr.goodBehavior = clamp(pr.goodBehavior - 4, 0, 100);
      } else if (pr.jobId !== 'none') {
        const jobDef = PRISON_JOBS.find((j) => j.id === pr.jobId);
        if (jobDef) {
          pr.commissaryBalance += jobDef.pay;
          pr.goodBehavior = clamp(pr.goodBehavior + jobDef.behavior, 0, 100);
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

      p.prisonMonths = pr.monthsLeft;
      if (pr.monthsLeft <= 0) {
        state.prison = null;
        p.prisonMonths = 0;
        p.wantedFugitive = false;
        p.heat = clamp(p.heat - 28, 0, 100);
        p.fresh = 32;
        addFeed({
          category: 'law',
          location: 'County Release Gate',
          title: 'Walked Out Free',
          body: 'Collected your envelope at the gate and stepped back out onto the avenue.',
          deltas: [{ label: 'released', tone: 'pos' }, { label: '-28 heat', tone: 'pos' }],
        });
        addBanner({ title: 'Released', detail: 'Served your time cleanly.', tone: 'emerald' });
      }
      return;
    }

    // Do not stack another arrest while trial is already pending
    if (state.pendingTrial) return;

    const sweepBonus = state.city.activeModifier === 'taskforce' ? 0.14 : 0;
    const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
    const wepHeat = carryWep && carryWep.illegal ? 0.12 : 0;
    const arrestThreshold = p.wantedFugitive ? 30 : 72;

    state.city.policeSweepActive = state.city.heatLevel > 48 || state.city.activeModifier === 'taskforce';
    state.city.heatLevel = clamp(Math.round(p.heat * 0.65 + (state.city.policeSweepActive ? 14 : 6)), 10, 95);

    if (p.heat >= arrestThreshold && rng() < (p.heat - arrestThreshold + 18) / 100 + sweepBonus + wepHeat) {
      let weaponFoundName: string | undefined;
      let severity: 'misdemeanor' | 'felony' | 'weapons' | 'violent' = 'felony';
      let baseMonths = 3 + Math.floor(rng() * 5);
      let charge = 'Street Disturbance & Warrants';

      if (carryWep && carryWep.illegal) {
        weaponFoundName = carryWep.name;
        severity = 'weapons';
        baseMonths += 3;
        charge = `Unlawful Carry (${carryWep.name})`;
        // Confiscate illegal weapon caught in Carry slot
        p.weapons = p.weapons.filter((w) => w.id !== carryWep.id);
        p.carryWeaponId = null;
      } else if (p.wantedFugitive) {
        severity = 'violent';
        baseMonths += 6;
        charge = 'Escape & Flight From County';
      } else if (p.kills > 0 && rng() < 0.45) {
        severity = 'violent';
        baseMonths += 5;
        charge = 'Aggravated Felony Assault';
      }

      const bail = Math.max(180, Math.round(baseMonths * 95 + p.heat * 2));
      state.pendingTrial = {
        id: `tr_${state.turn}`,
        charge,
        severity,
        evidence: clamp(Math.round(35 + p.heat * 0.55 + (weaponFoundName ? 22 : 0)), 25, 95),
        bailAmount: bail,
        baseMonths,
        weaponFoundName,
      };
      addFeed({
        category: 'law',
        location: 'County Courthouse',
        title: `Arrested — ${charge}`,
        body: weaponFoundName
          ? `Units tossed you on the hood and pulled your ${weaponFoundName} from your Carry slot. Your court date is up.`
          : 'Units ran your name during the sweep and hauled you downtown for a hearing.',
        deltas: [
          { label: 'court trial', tone: 'heat' },
          ...(weaponFoundName ? [{ label: `${weaponFoundName} seized`, tone: 'neg' as const }] : []),
        ],
      });
      addBanner({ title: 'Court Hearing', detail: charge, tone: 'brick' });
    }
  },
};

export const nemesisHuntPlugin: GamePlugin = {
  id: 'nemesis',
  name: 'Nemesis Retaliation',
  description: 'Free blood rivals track you across zones—even driving out into the quiet suburbs.',
  defaultEnabled: true,
  onTurnTick: ({ state, rng, addFeed }) => {
    const p = state.player;
    if (state.prison || p.dead) return;
    const hunters = state.npcs.filter((n) => n.alive && !n.inPrison && n.grudge === 'blood');
    if (hunters.length === 0) return;

    const tile = state.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
    const chance = tile?.zone === 'suburbs' ? 0.14 : 0.24;
    if (rng() < chance) {
      const hunter = pick(hunters, rng);
      const dmg = 14 + Math.floor(rng() * 14);
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      p.bruises = Math.min(3, p.bruises + 1);
      if (p.hp < 55 && p.scars < 3) p.scars += 1;

      addFeed({
        category: 'conflict',
        location: tile?.label ?? 'Your Street',
        title: `${hunter.name} Found You`,
        body: `${hunter.name} rolled slowly past ${tile?.label ?? 'your block'} and fired off warnings.`,
        quote: 'Told you there’s nowhere far enough in this city.',
        speakerName: hunter.name,
        speakerId: hunter.id,
        deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+bruise', tone: 'neg' }],
      });

      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = `Hunted down by ${hunter.name} (Blood grudge)`;
      }
    }
  },
};

export const eventsPlugin: GamePlugin = {
  id: 'events',
  name: 'Street Choice Events',
  description: 'Data-driven events with 18-turn cooldowns, origin/family hooks, career & suburb encounters.',
  defaultEnabled: true,
  onEventRoll: ({ state, rng }): PendingEvent | null => {
    if (state.pendingEvent || state.pendingTrial || state.prison || state.player.dead) return null;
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

    const livingHomie = state.npcs.find((n) => n.alive && !n.inPrison && (n.group === 'homie' || n.group === 'crew'));
    const livingFam = state.npcs.find((n) => n.alive && !n.inPrison && n.group === 'family');
    const momNpc = state.npcs.find((n) => n.alive && n.role === 'Mother');
    const dadNpc = state.npcs.find((n) => n.alive && n.role === 'Father');
    const sibNpc = state.npcs.find((n) => n.alive && (n.role.toLowerCase().includes('sibling') || n.role.toLowerCase().includes('brother') || n.role.toLowerCase().includes('sister')));
    const elderNpc = state.npcs.find((n) => n.alive && (n.role === 'Grandma' || n.role === 'Aunty'));
    const livingRival = state.npcs.find((n) => n.alive && !n.inPrison && (n.grudge === 'blood' || n.grudge === 'beef' || n.group === 'rival'));
    const bloodNem = state.npcs.find((n) => n.alive && !n.inPrison && n.grudge === 'blood');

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

    if (tile?.zone === 'hood') {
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

    // Career / Property / Lifestyle events
    if (job) {
      push(1.4, {
        id: `legit_promotion_offer_${state.turn}`,
        templateId: 'legit_promotion_offer',
        title: 'Overtime & Promotion Talk',
        location: job.title,
        category: 'money',
        body: `Your supervisor at ${job.title} offers a bump if you stay late all week and keep your record squeaky clean.`,
        quote: 'Keep your heat down and the next chair is yours.',
        speakerName: 'Supervisor',
        choices: [
          { id: 'grind', label: 'Take Overtime Shifts', preview: '+$140 bank · +8 stress', risk: 'low' },
          { id: 'pass', label: 'Keep Regular Hours', preview: '-6 stress', risk: 'low' },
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
          { id: 'crew', label: 'Send Crew to Collect', preview: '+$130 · +12 heat', risk: 'high' },
          { id: 'evict', label: 'Serve Notice', preview: '+$80 · +10 stress', risk: 'med' },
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

    push(1.2, {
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
        { id: 'sell_info', label: 'Sell Tip to Crew', preview: '+$95 · +clout', risk: 'med' },
        { id: 'leave', label: 'Walk Straight Past', preview: '-heat · -stress', risk: 'low' },
      ],
    });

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
  onTransitCheck: ({ state, rng }, tile: Tile): PendingAmbush | null => {
    if (tile.isRoad || state.prison) return null;
    if (!tile.gangId || tile.gangId === state.player.gangId) return null;

    const gang = state.gangs.find((g) => g.id === tile.gangId);
    if (!gang) return null;

    const homeTile = state.tiles.find((t) => t.id === state.player.homeTileId);
    const maxRivalGrudge = state.npcs
      .filter((n) => n.alive && !n.inPrison && n.gangId === gang.id)
      .reduce((m, n) => Math.max(m, n.grudgeScore), gang.grudge === 'blood' ? 85 : gang.grudge === 'beef' ? 50 : 15);

    const chance = clamp(
      (gang.aggression ?? 0.55) * 0.18 +
        maxRivalGrudge / 250 +
        state.player.heat * 0.002 -
        (homeTile?.zone === 'suburbs' ? 0.08 : 0) -
        (state.player.hasCar ? 0.06 : 0),
      0.04,
      0.65
    );
    if (rng() >= chance) return null;

    const crewNpc = state.npcs.find((n) => n.alive && !n.inPrison && n.gangId === gang.id);
    const tollCost = Math.min(Math.max(25, Math.round((state.player.cash || 40) * 0.14)), 110);

    return {
      tileId: tile.id,
      col: tile.col,
      row: tile.row,
      location: tile.label,
      gangId: gang.id,
      gangName: gang.name,
      gangColor: gang.color,
      attackerNpcId: crewNpc?.id,
      attackerName: crewNpc?.name ?? `${gang.tag} Lookouts`,
      reason: gang.grudge === 'blood' ? 'Blood grudge — they spotted you immediately.' : gang.grudge === 'beef' ? 'Unfinished beef on their corner.' : 'Taxing outsiders cutting across turf.',
      tollCost,
      remainingPath: [],
      prevCol: state.player.tileCol,
      prevRow: state.player.tileRow,
    };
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
];

export function isPluginActive(state: GameState, pluginId: string): boolean {
  const val = state.settings.enabledPlugins[pluginId];
  if (val === undefined) {
    const def = ALL_PLUGINS.find((p) => p.id === pluginId);
    return def ? def.defaultEnabled : false;
  }
  return val;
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
    items.push({
      id: 'rem_food',
      label: `Food low (${Math.round(p.food)})`,
      detail: 'Grab a plate before HP drains',
      severity: 'urgent',
      targetTab: 'map',
      targetTile: { col: 2, row: 5 },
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
      targetSelfSubTab: 'armory',
    });
  }
  const carry = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : null;
  if (carry && carry.maxAmmo > 0 && carry.ammo === 0) {
    items.push({
      id: 'rem_ammo',
      label: `${carry.name} out of ammo`,
      detail: 'Reload inside Armory',
      severity: 'warn',
      targetTab: 'self',
      targetSelfSubTab: 'armory',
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
  return items;
}
