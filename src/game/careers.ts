import {
  BOXER_OPPONENTS,
  CAREER_FAMILY_MOVES,
  CHEF_SIGNATURE_DISHES,
  JOBS,
  MUSIC_GIG_CATALOG,
  MUSIC_LABEL_CATALOG,
} from './data';
import { computeStrength } from './bodyAndEncounters';
import { getInterviewFamily, getJobRegionStatus } from './interviews';
import { defaultSkills } from './lifeSim';
import { getActiveSectorKind } from './presenceAndLeads';
import { getActiveSectorKey, isRegionActive } from './region';
import { applyColonizationShift, getReleaseMeta, isMusicReduxActive } from './musicRedux';
import { recordSubstanceUse } from './addictionAndNightlife';
import type {
  GameState,
  InterviewFamily,
  JobDef,
  MusicGigTier,
  MusicLabelContract,
  MusicLabelId,
  StatDelta,
} from './types';
import { canUseTurnAction, clamp, cloneGameState, recordTurnAction, uid } from './utils';

function makeLocalRng(state: GameState, salt: number): () => number {
  let s = ((state.turn + 1) * 2654435761 + state.city.seed + salt * 97) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getJobFamilyMoves(job: JobDef | null | undefined) {
  if (!job) return CAREER_FAMILY_MOVES.general;
  const fam = getInterviewFamily(job);
  return CAREER_FAMILY_MOVES[fam] ?? CAREER_FAMILY_MOVES.general;
}

export function getCareerPerformanceBonus(perf: number | undefined): { mult: number; pct: number; label: string } {
  const val = clamp(Math.round(perf ?? 50), 0, 100);
  if (val >= 85) return { mult: 1.16, pct: 16, label: 'MVP (+16%)' };
  if (val >= 65) return { mult: 1.08, pct: 8, label: 'Top Perf (+8%)' };
  if (val < 40) return { mult: 0.94, pct: -6, label: 'Probation (-6%)' };
  return { mult: 1.0, pct: 0, label: 'Steady' };
}

export function getPlayerArtistName(state: GameState): string {
  const custom = state.player.artistName?.trim();
  if (custom && custom.length >= 2) return custom;
  return state.player.nickname || state.player.name;
}

export function getBeltRankLabel(rank: 'unranked' | 'contender' | 'city_champ' | undefined): string {
  if (rank === 'city_champ') return 'City Champion';
  if (rank === 'contender') return 'Ranked Contender';
  return 'Club Fighter';
}

export function setArtistAlias(
  prev: GameState,
  rawAlias: string
): { ok: boolean; msg: string; state: GameState } {
  const cleaned = rawAlias.trim().slice(0, 28);
  if (cleaned.length < 2) {
    return { ok: false, msg: 'Artist alias must be at least 2 characters.', state: prev };
  }
  if (cleaned === getPlayerArtistName(prev)) {
    return { ok: false, msg: `Already releasing under "${cleaned}".`, state: prev };
  }
  const next = cloneGameState(prev);
  next.player.artistName = cleaned;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Midnight Sound Studio',
    title: `Claimed Stage Name: ${cleaned}`,
    body: `Registered "${cleaned}" across studio flyers, streaming credits, and local press.`,
    deltas: [{ label: cleaned, tone: 'purple' }],
  });
  return { ok: true, msg: `Artist name set to "${cleaned}".`, state: next };
}

export function setChefSignatureDish(
  prev: GameState,
  rawDish?: string
): { ok: boolean; msg: string; state: GameState } {
  const next = cloneGameState(prev);
  if (!next.player.chefStats) {
    next.player.chefStats = {
      kitchenStars: 0,
      signatureDish: CHEF_SIGNATURE_DISHES[0],
      servicesRun: 0,
      cateringCount: 0,
      criticPassed: 0,
    };
  }
  const cleaned = (rawDish ?? '').trim().slice(0, 32);
  let nextDish = cleaned;
  if (nextDish.length < 3) {
    const cur = next.player.chefStats.signatureDish;
    const idx = CHEF_SIGNATURE_DISHES.indexOf(cur);
    nextDish = CHEF_SIGNATURE_DISHES[(idx + 1) % CHEF_SIGNATURE_DISHES.length];
  }
  next.player.chefStats.signatureDish = nextDish;
  return { ok: true, msg: `Signature dish updated: ${nextDish}.`, state: next };
}

export function executeCareerMove(
  prev: GameState,
  moveId: string
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Cannot work regular shifts from County.', state: prev };
  const job = prev.player.jobId ? JOBS.find((j) => j.id === prev.player.jobId) : null;
  if (!job) return { ok: false, msg: 'Get hired at a legit job first.', state: prev };
  const reg = getJobRegionStatus(prev, job);
  if (reg.paused) {
    return { ok: false, msg: `${job.title} is paused while you are away from ${reg.sectorName ?? 'your home city'}.`, state: prev };
  }
  if (!canUseTurnAction(prev, 'career:move', 1)) {
    return { ok: false, msg: 'Already used your monthly career move.', state: prev };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'career:move');
  const p = next.player;
  if (!p.skills) p.skills = defaultSkills();
  const rng = makeLocalRng(next, 709);
  const fam: InterviewFamily = getInterviewFamily(job);
  const perf = p.jobPerformance ?? 50;
  p.jobMovesCount = (p.jobMovesCount ?? 0) + 1;

  let title = `${job.title}: Shift Move`;
  let body = '';
  let toast = '';
  const deltas: StatDelta[] = [];

  if (fam === 'kitchen') {
    if (!p.chefStats) {
      p.chefStats = {
        kitchenStars: 0,
        signatureDish: CHEF_SIGNATURE_DISHES[0],
        servicesRun: 0,
        cateringCount: 0,
        criticPassed: 0,
      };
    }
    const cs = p.chefStats;
    const biz = p.skills.business ?? 8;
    if (moveId === 'catering') {
      const pay = Math.round(210 + cs.kitchenStars * 115 + biz * 3.2 + (job.tier ?? 1) * 45);
      p.bank += pay;
      p.clout += 4;
      p.karma = clamp(p.karma + 5, 0, 100);
      p.stress = clamp(p.stress + 7, 0, 100);
      p.jobPerformance = clamp(perf + 6, 0, 100);
      cs.cateringCount += 1;
      title = `Catered Private Event (${cs.signatureDish})`;
      body = `Prepped trays of ${cs.signatureDish} for a late private buyout in ${next.city.name}. Paid $${pay} straight to bank.`;
      toast = `Catering cleared +$${pay} bank`;
      deltas.push({ label: `+$${pay} bank`, tone: 'pos' }, { label: '+4 clout', tone: 'gold' }, { label: '+6 perf', tone: 'blue' });
    } else {
      const tips = Math.round(115 + cs.kitchenStars * 80 + biz * 2.2 + perf * 0.8 + (job.tier ?? 1) * 35);
      p.bank += tips;
      p.skills.business = clamp(biz + 2, 0, 100);
      p.clout += 3;
      p.karma = clamp(p.karma + 4, 0, 100);
      p.food = clamp(p.food + 8, 0, 100);
      p.stress = clamp(p.stress + 5, 0, 100);
      p.jobPerformance = clamp(perf + 7, 0, 100);
      cs.servicesRun += 1;

      const prevStars = cs.kitchenStars;
      if (cs.kitchenStars === 0 && cs.servicesRun >= 2) cs.kitchenStars = 1;
      else if (cs.kitchenStars === 1 && cs.servicesRun >= 5 && p.skills.business >= 18) cs.kitchenStars = 2;
      else if (cs.kitchenStars === 2 && cs.servicesRun >= 9 && p.skills.business >= 32) cs.kitchenStars = 3;

      title = `Ran Dinner Rush: ${cs.signatureDish}`;
      body = `Sent clean plates off the pass all night.${cs.kitchenStars > prevStars ? ` Earned Kitchen Star ${cs.kitchenStars}/3!` : ''}`;
      toast = cs.kitchenStars > prevStars
        ? `Service +$${tips} · Earned ${cs.kitchenStars}-Star Rating!`
        : `Dinner service cleared +$${tips} bank`;
      deltas.push({ label: `+$${tips} bank`, tone: 'pos' }, { label: '+2 biz', tone: 'blue' }, { label: '+7 perf', tone: 'blue' });
      if (cs.kitchenStars > prevStars) {
        next.banners.unshift({ id: uid('bn'), title: `${cs.kitchenStars}-Star Kitchen`, detail: `${cs.signatureDish} turned heads across town.`, tone: 'gold' });
      }
    }
  } else if (fam === 'combat') {
    if (!p.boxerStats) {
      p.boxerStats = { wins: 0, losses: 0, kos: 0, beltRank: 'unranked', campReady: false };
    }
    const bs = p.boxerStats;
    const str = computeStrength(p.body, p.injuries ?? []);
    const street = p.skills.street ?? 12;
    if (moveId === 'bout') {
      if (job.id === 'boxer') {
        const oppIdx = Math.min(BOXER_OPPONENTS.length - 1, Math.floor(bs.wins / 2));
        const opp = BOXER_OPPONENTS[oppIdx];
        const campBonus = bs.campReady ? 14 : 0;
        const playerScore = str * 0.44 + street * 0.42 + (p.body?.core ?? 24) * 0.28 + campBonus + rng() * 24;
        const oppScore = opp.rating + rng() * 18;
        bs.campReady = false;
        bs.lastBoutTurn = next.turn;
        if (playerScore >= oppScore) {
          const isKo = playerScore - oppScore >= 13;
          const purse = Math.round(opp.purse + p.clout * 4 + (bs.beltRank === 'city_champ' ? 600 : 0));
          bs.wins += 1;
          if (isKo) bs.kos += 1;
          if (opp.tier === 'city_champ') bs.beltRank = 'city_champ';
          else if (bs.wins >= 3 && bs.beltRank === 'unranked') bs.beltRank = 'contender';

          p.bank += purse;
          p.clout += opp.cloutGain + (isKo ? 4 : 0);
          p.skills.street = clamp(street + 2, 0, 100);
          p.hp = clamp(p.hp - (isKo ? 5 : 9), 15, p.maxHp);
          p.stress = clamp(p.stress + 8, 0, 100);
          p.jobPerformance = clamp(perf + 10, 0, 100);

          title = isKo ? `KO Win Over ${opp.name}` : `Decision Win vs. ${opp.name}`;
          body = `${isKo ? 'Put him down clean in the 4th round.' : 'Outboxed him down the stretch for the judges.'} Collected $${purse} fight purse (${bs.wins}-${bs.losses}, ${bs.kos} KO).`;
          toast = `${isKo ? 'KO' : 'Win'} vs. ${opp.name} (+$${purse})`;
          deltas.push({ label: `+$${purse} bank`, tone: 'pos' }, { label: `+${opp.cloutGain} clout`, tone: 'gold' }, { label: '+10 perf', tone: 'blue' });
          if (opp.tier === 'city_champ') {
            next.banners.unshift({ id: uid('bn'), title: 'City Belt Champion!', detail: `Stopped ${opp.name} to take the belt.`, tone: 'gold' });
          }
        } else {
          const showPay = Math.round(opp.purse * 0.35);
          bs.losses += 1;
          p.bank += showPay;
          p.hp = clamp(p.hp - 14, 10, p.maxHp);
          p.bruises = Math.min(5, p.bruises + 1);
          p.skills.street = clamp(street + 2, 0, 100);
          p.stress = clamp(p.stress + 11, 0, 100);
          p.jobPerformance = clamp(perf - 2, 0, 100);
          title = `Dropped Bout to ${opp.name}`;
          body = `Got caught clean late and dropped the card (${bs.wins}-${bs.losses}). Walked with $${showPay} show money.`;
          toast = `Lost vs. ${opp.name} (+$${showPay} show pay)`;
          deltas.push({ label: `+$${showPay} bank`, tone: 'bone' }, { label: '-14 HP', tone: 'neg' }, { label: '+2 street', tone: 'gold' });
        }
      } else {
        const pay = Math.round(145 + street * 2.2 + p.clout * 1.1);
        p.bank += pay;
        p.skills.street = clamp(street + 2, 0, 100);
        p.heat = clamp(p.heat - 4, 0, 100);
        p.stress = clamp(p.stress + 5, 0, 100);
        p.jobPerformance = clamp(perf + 7, 0, 100);
        title = 'Cleared Lobby Incident';
        body = 'De-escalated a tense doorway confrontation cleanly and logged the overtime patrol.';
        toast = `Patrol cleared +$${pay} bank`;
        deltas.push({ label: `+$${pay} bank`, tone: 'pos' }, { label: '-4 heat', tone: 'pos' }, { label: '+7 perf', tone: 'blue' });
      }
    } else {
      bs.campReady = true;
      p.body.arms = clamp((p.body.arms ?? 22) + 3, 0, 100);
      p.body.chest = clamp((p.body.chest ?? 22) + 2, 0, 100);
      p.body.core = clamp((p.body.core ?? 24) + 3, 0, 100);
      p.skills.street = clamp(street + 3, 0, 100);
      p.clout += 2;
      p.stress = clamp(p.stress + 6, 0, 100);
      p.food = clamp(p.food - 4, 0, 100);
      p.jobPerformance = clamp(perf + 6, 0, 100);
      title = job.id === 'boxer' ? 'Sharp Sparring Camp' : 'Heavy Bag & Footwork';
      body = 'Put in roadwork and hard rounds with trainers—sharp and ready for the next purse card.';
      toast = 'Camp locked in (+3 str, +3 street, fight-ready)';
      deltas.push({ label: '+3 str', tone: 'gold' }, { label: '+3 street', tone: 'gold' }, { label: '+6 perf', tone: 'blue' });
    }
  } else if (fam === 'music') {
    const mus = p.skills.music ?? 8;
    if (moveId === 'showcase') {
      const payout = Math.round(175 + mus * 4.5 + p.clout * 1.4);
      p.bank += payout;
      p.clout += 6;
      p.skills.music = clamp(mus + 2, 0, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      p.jobPerformance = clamp(perf + 7, 0, 100);
      for (const rel of p.musicReleases ?? []) {
        if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 10, 0, 100);
      }
      title = `${getPlayerArtistName(next)}: Live Booth Set`;
      body = `Worked the room with a packed crowd and stacked $${payout} off the door.`;
      toast = `Stage run cleared +$${payout} bank`;
      deltas.push({ label: `+$${payout} bank`, tone: 'pos' }, { label: '+6 clout', tone: 'gold' }, { label: '+10 buzz', tone: 'purple' });
    } else {
      const fee = Math.round(140 + mus * 3.2 + (job.tier ?? 1) * 35);
      p.bank += fee;
      p.skills.music = clamp(mus + 3, 0, 100);
      p.stress = clamp(p.stress + 4, 0, 100);
      p.jobPerformance = clamp(perf + 8, 0, 100);
      for (const rel of p.musicReleases ?? []) {
        if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 8, 0, 100);
      }
      title = `${getPlayerArtistName(next)}: Beat Pack & Promo`;
      body = 'Cleared stems, cut two clean hooks, and sent promos to local DJs.';
      toast = `Session booked +$${fee} bank (+3 music)`;
      deltas.push({ label: `+$${fee} bank`, tone: 'pos' }, { label: '+3 music', tone: 'purple' }, { label: '+8 perf', tone: 'blue' });
    }
  } else if (fam === 'tech') {
    const tech = p.skills.tech ?? 8;
    if (moveId === 'bounty') {
      const bounty = Math.round(235 + tech * 5.2);
      p.bank += bounty;
      p.skills.tech = clamp(tech + 2, 0, 100);
      p.heat = clamp(p.heat - 4, 0, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      p.jobPerformance = clamp(perf + 7, 0, 100);
      title = 'Patched Critical Exploit';
      body = `Closed a clean vulnerability ticket before production felt it (+$${bounty} bounty).`;
      toast = `Bug bounty +$${bounty} bank (-4 heat)`;
      deltas.push({ label: `+$${bounty} bank`, tone: 'pos' }, { label: '+2 tech', tone: 'blue' }, { label: '-4 heat', tone: 'pos' });
    } else {
      const bonus = Math.round(180 + tech * 4.0);
      p.bank += bonus;
      p.skills.tech = clamp(tech + 3, 0, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      p.jobPerformance = clamp(perf + 9, 0, 100);
      title = 'Shipped Production Release';
      body = 'Delivered the sprint early with clean automated checks—leadership took notice.';
      toast = `Sprint shipped +$${bonus} bank (+9 perf)`;
      deltas.push({ label: `+$${bonus} bank`, tone: 'pos' }, { label: '+3 tech', tone: 'blue' }, { label: '+9 perf', tone: 'blue' });
    }
  } else if (fam === 'law') {
    const law = p.skills.law ?? 8;
    if (moveId === 'probono') {
      p.karma = clamp(p.karma + 8, 0, 100);
      p.heat = clamp(p.heat - 8, 0, 100);
      p.clout += 6;
      p.skills.law = clamp(law + 2, 0, 100);
      p.stress = clamp(p.stress + 4, 0, 100);
      p.jobPerformance = clamp(perf + 6, 0, 100);
      title = 'Pro Bono Docket Clinic';
      body = 'Helped neighborhood families clear old municipal warrants and built serious goodwill.';
      toast = 'Pro bono clinic (-8 heat, +8 karma)';
      deltas.push({ label: '+8 karma', tone: 'pos' }, { label: '-8 heat', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
    } else {
      const ret = Math.round(210 + law * 4.8);
      p.bank += ret;
      p.skills.law = clamp(law + 3, 0, 100);
      p.clout += 4;
      p.stress = clamp(p.stress + 6, 0, 100);
      p.jobPerformance = clamp(perf + 9, 0, 100);
      title = 'Won Pretrial Motion';
      body = `Pressed a razor-sharp brief on the morning docket and billed $${ret} in retainers.`;
      toast = `Motion won +$${ret} bank (+3 law)`;
      deltas.push({ label: `+$${ret} bank`, tone: 'pos' }, { label: '+3 law', tone: 'blue' }, { label: '+9 perf', tone: 'blue' });
    }
  } else if (fam === 'trade') {
    const biz = p.skills.business ?? 8;
    const street = p.skills.street ?? 12;
    if (moveId === 'side_fix') {
      const cash = Math.round(140 + street * 2.2 + biz * 1.8);
      p.cash += cash;
      p.skills.street = clamp(street + 2, 0, 100);
      p.clout += 4;
      p.stress = clamp(p.stress + 5, 0, 100);
      p.jobPerformance = clamp(perf + 6, 0, 100);
      title = 'Off-Clock Yard Ticket';
      body = `Handled an after-hours rig repair cash-in-hand (+$${cash}).`;
      toast = `Side ticket +$${cash} cash`;
      deltas.push({ label: `+$${cash}`, tone: 'pos' }, { label: '+2 street', tone: 'gold' });
    } else {
      const bonus = Math.round(170 + biz * 3.0 + (p.jobTenureMonths ?? 0) * 5);
      p.bank += bonus;
      p.skills.business = clamp(biz + 2, 0, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      p.jobPerformance = clamp(perf + 9, 0, 100);
      title = 'Double-Manifest Run';
      body = `Cleared two tight dispatch windows cleanly without a single damaged pallet (+$${bonus} bank).`;
      toast = `Run bonus +$${bonus} bank`;
      deltas.push({ label: `+$${bonus} bank`, tone: 'pos' }, { label: '+2 biz', tone: 'blue' }, { label: '+9 perf', tone: 'blue' });
    }
  } else if (fam === 'business') {
    const biz = p.skills.business ?? 8;
    if (moveId === 'audit') {
      p.bank += 120;
      p.heat = clamp(p.heat - 10, 0, 100);
      p.karma = clamp(p.karma + 6, 0, 100);
      p.skills.business = clamp(biz + 2, 0, 100);
      p.stress = clamp(p.stress + 4, 0, 100);
      p.jobPerformance = clamp(perf + 8, 0, 100);
      title = 'Cleaned Quarterly Ledgers';
      body = 'Balanced compliance logs cleanly before auditors knocked (-10 heat).';
      toast = 'Ledger audit clean (-10 heat, +$120 bank)';
      deltas.push({ label: '-10 heat', tone: 'pos' }, { label: '+$120 bank', tone: 'pos' }, { label: '+8 perf', tone: 'blue' });
    } else {
      const comm = Math.round(225 + biz * 5.2);
      p.bank += comm;
      p.skills.business = clamp(biz + 3, 0, 100);
      p.clout += 4;
      p.stress = clamp(p.stress + 6, 0, 100);
      p.jobPerformance = clamp(perf + 9, 0, 100);
      title = 'Closed Executive Account';
      body = `Signed a multi-quarter client retainer and locked in $${comm} commission.`;
      toast = `Account closed +$${comm} bank`;
      deltas.push({ label: `+$${comm} bank`, tone: 'pos' }, { label: '+3 biz', tone: 'blue' }, { label: '+9 perf', tone: 'blue' });
    }
  } else if (fam === 'nightlife') {
    const isStripper = job.id === 'female_stripper' || job.id === 'male_stripper';
    const str = computeStrength(p.body, p.injuries ?? []);
    if (moveId === 'vip_private') {
      const tips = Math.round(290 + p.fresh * 2.2 + p.clout * 1.6 + (job.id === 'male_stripper' ? str * 1.5 : 40));
      p.cash += tips;
      p.clout += 6;
      p.stress = clamp(p.stress + 8, 0, 100);
      p.jobPerformance = clamp(perf + 8, 0, 100);
      title = isStripper ? `${job.title}: VIP Champagne Room` : 'High-Roller VIP Bottle Turn';
      body = `Worked a private high-roller booking in the back room and stacked $${tips} cash tips straight in your bag.`;
      toast = `VIP booking +$${tips} cash`;
      deltas.push({ label: `+$${tips}`, tone: 'pos' }, { label: '+6 clout', tone: 'gold' }, { label: '+8 perf', tone: 'blue' });
      // VIP patron / backstage drink temptation hazard
      if (rng() < 0.28) {
        recordSubstanceUse(next, rng() < 0.5 ? 'alcohol' : 'lean', { intensity: 0.7, sourceLabel: job.title });
        body += ' Patrons poured heavy cups backstage while counting fifties.';
        deltas.push({ label: 'drink habit', tone: 'heat' });
      }
      if (rng() < 0.14) {
        p.hp = clamp(p.hp - 6, 5, p.maxHp);
        p.heat = clamp(p.heat + 5, 0, 100);
        body += ' Had to stiff-arm a sloppy patron till bouncers dragged them out (-6 HP).';
        deltas.push({ label: '-6 hp', tone: 'neg' });
      }
    } else {
      const tips = Math.round(175 + p.fresh * 1.7 + p.clout * 1.2 + perf * 0.9);
      p.cash += tips;
      p.clout += 5;
      p.fresh = clamp(p.fresh + 3, 0, 100);
      p.stress = clamp(p.stress + 5, 0, 100);
      p.jobPerformance = clamp(perf + 7, 0, 100);
      title = isStripper ? `${job.title}: Main Stage Set` : `${job.title}: Packed Floor Shift`;
      body = `Commanded the spotlight under neon lights all night and walked with $${tips} folded in your duffel.`;
      toast = `Main floor tips +$${tips} cash`;
      deltas.push({ label: `+$${tips}`, tone: 'pos' }, { label: '+5 clout', tone: 'gold' }, { label: '+7 perf', tone: 'blue' });
    }
  } else {
    if (moveId === 'regulars') {
      p.cash += 95;
      p.karma = clamp(p.karma + 6, 0, 100);
      p.stress = clamp(p.stress - 5, 0, 100);
      p.jobPerformance = clamp(perf + 7, 0, 100);
      title = 'Built Neighborhood Regulars';
      body = 'Kept faces smiling all week and built a loyal tip jar.';
      toast = 'Regulars tipped +$95 (-5 stress)';
      deltas.push({ label: '+$95', tone: 'pos' }, { label: '+6 karma', tone: 'pos' }, { label: '-5 stress', tone: 'pos' });
    } else {
      const cash = Math.round(125 + p.clout * 1.3);
      p.cash += cash;
      p.clout += 4;
      p.stress = clamp(p.stress + 5, 0, 100);
      p.jobPerformance = clamp(perf + 8, 0, 100);
      title = 'Covered Peak Rush Shift';
      body = `Carried the busy Friday rush solo and walked out with $${cash} in hand.`;
      toast = `Peak shift +$${cash} cash`;
      deltas.push({ label: `+$${cash}`, tone: 'pos' }, { label: '+4 clout', tone: 'gold' }, { label: '+8 perf', tone: 'blue' });
    }
  }

  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: job.title,
    title,
    body,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return { ok: true, msg: toast, state: next };
}

export function workOvertimeAction(prev: GameState): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Cannot clock overtime from County.', state: prev };
  const job = prev.player.jobId ? JOBS.find((j) => j.id === prev.player.jobId) : null;
  if (!job) return { ok: false, msg: 'No active job for overtime.', state: prev };
  const reg = getJobRegionStatus(prev, job);
  if (reg.paused) return { ok: false, msg: `${job.title} is paused while away from ${reg.sectorName ?? 'home'}.`, state: prev };
  if (!canUseTurnAction(prev, 'career:overtime', 1)) {
    return { ok: false, msg: 'Already clocked overtime this month.', state: prev };
  }
  if (prev.player.stress >= 92) {
    return { ok: false, msg: 'Too burned out (stress 92+) for extra overtime shifts.', state: prev };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'career:overtime');
  const p = next.player;
  const bonusPay = Math.round(job.pay * 0.24);
  p.bank += bonusPay;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  p.stress = clamp(p.stress + 13, 0, 100);
  p.food = clamp(p.food - 5, 0, 100);
  p.clout += 1;
  p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: job.title,
    title: `Overtime Grind at ${job.title}`,
    body: `Put in double closes and weekend hours for an extra $${bonusPay} bank check.`,
    deltas: [
      { label: `+$${bonusPay} bank`, tone: 'pos' },
      { label: '+10 perf', tone: 'blue' },
      { label: '+13 stress', tone: 'neg' },
    ],
  });
  return { ok: true, msg: `Overtime paid +$${bonusPay} bank (+10 perf, +13 stress)`, state: next };
}

export function triggerVenueWorkBonus(
  prev: GameState,
  landmark: JobDef['tileLandmark'] | string | undefined
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Unavailable while locked down.', state: prev };
  const job = prev.player.jobId ? JOBS.find((j) => j.id === prev.player.jobId) : null;
  if (!job || !landmark || job.tileLandmark !== landmark) {
    return { ok: false, msg: 'Stand on your workplace venue to claim an on-site shift bonus.', state: prev };
  }
  const reg = getJobRegionStatus(prev, job);
  if (reg.paused) {
    return { ok: false, msg: `Your job is anchored in ${reg.sectorName ?? 'another city'}.`, state: prev };
  }
  if (!canUseTurnAction(prev, 'career:venue', 1)) {
    return { ok: false, msg: 'Already claimed on-site workplace bonus this month.', state: prev };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'career:venue');
  const p = next.player;
  if (!p.skills) p.skills = defaultSkills();
  const fam = getInterviewFamily(job);
  const stipend = Math.round(90 + job.pay * 0.06);
  p.bank += stipend;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  p.jobPerformance = clamp((p.jobPerformance ?? 50) + 8, 0, 100);
  const deltas: StatDelta[] = [
    { label: `+$${stipend} bank`, tone: 'pos' },
    { label: '+8 perf', tone: 'blue' },
  ];

  let extra = '';
  if (fam === 'kitchen') {
    p.food = clamp(p.food + 14, 0, 100);
    p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
    extra = ' Ate a free staff meal (+14 food, +2 biz).';
    deltas.push({ label: '+14 food', tone: 'pos' });
  } else if (fam === 'combat') {
    if (!p.boxerStats) p.boxerStats = { wins: 0, losses: 0, kos: 0, beltRank: 'unranked', campReady: false };
    p.boxerStats.campReady = true;
    p.body.core = clamp((p.body.core ?? 24) + 3, 0, 100);
    p.body.legs = clamp((p.body.legs ?? 26) + 2, 0, 100);
    extra = ' Locked in free ring conditioning.';
    deltas.push({ label: 'camp ready', tone: 'gold' });
  } else if (fam === 'music') {
    p.skills.music = clamp((p.skills.music ?? 8) + 2, 0, 100);
    for (const rel of p.musicReleases ?? []) {
      if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 6, 0, 100);
    }
    extra = ' Tuned mixes in the room (+2 music, +6 buzz).';
    deltas.push({ label: '+2 music', tone: 'purple' });
  } else if (fam === 'law') {
    p.skills.law = clamp((p.skills.law ?? 8) + 2, 0, 100);
    p.heat = clamp(p.heat - 5, 0, 100);
    extra = ' Squared away docket filings (-5 heat, +2 law).';
    deltas.push({ label: '-5 heat', tone: 'pos' });
  } else if (fam === 'tech') {
    p.skills.tech = clamp((p.skills.tech ?? 8) + 2, 0, 100);
    extra = ' Cleared priority tickets on-site (+2 tech).';
    deltas.push({ label: '+2 tech', tone: 'blue' });
  } else {
    p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
    extra = ' Checked in with management (+2 biz).';
    deltas.push({ label: '+2 biz', tone: 'blue' });
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: job.title,
    title: `On-Site Check-In: ${job.title}`,
    body: `Showed up at your workplace venue for a $${stipend} on-site stipend.${extra}`,
    deltas,
  });
  return { ok: true, msg: `On-site shift +$${stipend} bank.${extra}`, state: next };
}

export function signMusicLabel(
  prev: GameState,
  labelId: MusicLabelId
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Cannot sign label contracts from County.', state: prev };
  if (prev.player.musicLabel) {
    return { ok: false, msg: `Already signed to ${prev.player.musicLabel.labelName}.`, state: prev };
  }
  const offer = MUSIC_LABEL_CATALOG.find((l) => l.id === labelId);
  if (!offer) return { ok: false, msg: 'Unknown record label offer.', state: prev };
  if (offer.requiresCityHub && getActiveSectorKind(prev) !== 'city') {
    return { ok: false, msg: `${offer.name} only signs inside full City hubs.`, state: prev };
  }
  const musicSkill = prev.player.skills?.music ?? 0;
  const relCount = prev.player.musicReleases?.length ?? 0;
  if (musicSkill < offer.minMusicSkill || relCount < offer.minReleases) {
    return {
      ok: false,
      msg: `Need Music ${offer.minMusicSkill}+ and ${offer.minReleases}+ release${offer.minReleases === 1 ? '' : 's'} for ${offer.name}.`,
      state: prev,
    };
  }

  const next = cloneGameState(prev);
  const p = next.player;
  const advance = Math.round(offer.advanceBase + musicSkill * 12 + relCount * 150);
  const contract: MusicLabelContract = {
    labelId: offer.id,
    labelName: offer.name,
    tier: offer.tier,
    advanceTotal: advance,
    advanceRemaining: Math.round(advance * 0.65),
    royaltyPct: offer.royaltyPct,
    promoBoostPct: offer.promoBoostPct,
    releasesRequired: offer.releasesRequired,
    releasesDelivered: 0,
    signedTurn: next.turn,
    expiryTurn: next.turn + offer.termMonths,
  };
  p.musicLabel = contract;
  p.labelDealActive = true;
  p.labelDealAdvanceTurn = next.turn;
  p.bank += advance;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  p.clout += 10 + offer.tier * 6;

  const alias = getPlayerArtistName(next);
  next.banners.unshift({
    id: uid('bn_lbl'),
    title: `Signed to ${offer.name}`,
    detail: `$${advance} advance · ${offer.royaltyPct}% royalties · ${offer.releasesRequired} drop quota`,
    tone: 'gold',
  });
  next.feed.unshift({
    id: uid('lbl'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
    location: next.city.name,
    title: `${alias} Inked ${offer.name} Deal`,
    body: `Banked $${advance} advance at ${offer.royaltyPct}% royalty split (+${offer.promoBoostPct}% promo push). Quota: ${offer.releasesRequired} drops over ${offer.termMonths} months.`,
    deltas: [{ label: `+$${advance} bank`, tone: 'gold' }, { label: `+${10 + offer.tier * 6} clout`, tone: 'gold' }],
  });
  return { ok: true, msg: `Signed with ${offer.name} (+$${advance} advance)!`, state: next };
}

export function buyoutMusicLabel(prev: GameState): { ok: boolean; msg: string; state: GameState } {
  const lbl = prev.player.musicLabel;
  if (!lbl) return { ok: false, msg: 'Currently independent (no active label deal).', state: prev };
  const buyoutCost = Math.max(150, lbl.advanceRemaining + 180);
  const p0 = prev.player;
  if (Math.max(0, p0.cash) + Math.max(0, p0.bank) < buyoutCost) {
    return { ok: false, msg: `Need $${buyoutCost} liquid to buy out ${lbl.labelName}.`, state: prev };
  }

  const next = cloneGameState(prev);
  const p = next.player;
  const fromBank = Math.min(Math.max(0, p.bank), buyoutCost);
  p.bank -= fromBank;
  p.cash -= buyoutCost - fromBank;
  p.musicLabel = null;
  p.labelDealActive = false;
  p.clout += 6;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: 'Midnight Sound Studio',
    title: `Bought Out ${lbl.labelName} Deal`,
    body: `Settled $${buyoutCost} to walk clean as a 100% Independent artist again.`,
    deltas: [{ label: `-$${buyoutCost}`, tone: 'neg' }, { label: '100% indie', tone: 'purple' }],
  });
  return { ok: true, msg: `Bought out ${lbl.labelName} for $${buyoutCost} — now 100% Indie.`, state: next };
}

export function performMusicGig(
  prev: GameState,
  tier: MusicGigTier
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Cannot book live shows from County.', state: prev };
  if (!canUseTurnAction(prev, 'music:gig', 1)) {
    return { ok: false, msg: 'Already played a live gig or tour leg this month.', state: prev };
  }
  const spec = MUSIC_GIG_CATALOG[tier];
  const musicSkill = prev.player.skills?.music ?? 0;
  const relCount = prev.player.musicReleases?.length ?? 0;
  if (musicSkill < spec.minMusic || relCount < spec.minReleases) {
    return {
      ok: false,
      msg: `Need Music ${spec.minMusic}+ and ${spec.minReleases}+ release${spec.minReleases === 1 ? '' : 's'} for ${spec.label}.`,
      state: prev,
    };
  }
  if (spec.requiresMultiCity && !isRegionActive(prev)) {
    return { ok: false, msg: 'Regional Bus Tour unlocks with Neighboring Regions enabled.', state: prev };
  }
  const p0 = prev.player;
  if (Math.max(0, p0.cash) + Math.max(0, p0.bank) < spec.cost) {
    return { ok: false, msg: `Need $${spec.cost} upfront for ${spec.label}.`, state: prev };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'music:gig');
  const p = next.player;
  if (!p.skills) p.skills = defaultSkills();
  const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), spec.cost));
  p.cash -= fromCash;
  p.bank -= spec.cost - fromCash;

  const activeReleases = (p.musicReleases ?? []).filter((r) => r.monthsLeft > 0);
  const avgBuzz =
    activeReleases.length > 0
      ? Math.round(activeReleases.reduce((s, r) => s + r.buzz, 0) / activeReleases.length)
      : 15;
  const labelBonus = p.musicLabel ? 1 + p.musicLabel.promoBoostPct / 160 : 1;
  const gross = Math.round((spec.basePayout + musicSkill * 10 + avgBuzz * 4.5 + p.clout * 1.4) * labelBonus);

  p.bank += gross;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  p.clout += spec.cloutGain;
  p.skills.music = clamp(musicSkill + (tier === 'tour' ? 4 : 2), 0, 100);
  p.stress = clamp(p.stress + spec.stressCost, 0, 100);
  if (tier === 'tour') p.musicToursCount = (p.musicToursCount ?? 0) + 1;

  for (const rel of activeReleases) {
    rel.buzz = clamp(rel.buzz + spec.buzzGain, 0, 100);
  }
  if (isMusicReduxActive(next) && activeReleases.length > 0) {
    const latestMeta = getReleaseMeta(next, activeReleases[0].id);
    if (latestMeta?.subgenre) {
      applyColonizationShift(next, latestMeta.subgenre, tier === 'tour' ? 28 : tier === 'venue' ? 16 : 9);
    }
  }

  const alias = getPlayerArtistName(next);
  const netProfit = gross - spec.cost;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: tier === 'tour' ? '3-City Tour Route' : next.city.name,
    title: `${alias}: ${spec.label} Sold Out`,
    body: `Packed house pushed ${activeReleases.length || 'live'} records. Grossed $${gross} (net +$${netProfit}) and spiked stream buzz.`,
    deltas: [
      { label: `+$${gross} bank`, tone: 'pos' },
      { label: `+${spec.cloutGain} clout`, tone: 'gold' },
      { label: `+${spec.buzzGain} buzz`, tone: 'purple' },
    ],
  });
  return { ok: true, msg: `${spec.label} cleared +$${gross} bank (net +$${netProfit})!`, state: next };
}
