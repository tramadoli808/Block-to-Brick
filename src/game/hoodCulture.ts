import { DRUG_TIER_CATALOG, LOCAL_ARTIST_POOL, MUSIC_RELEASE_CATALOG, MUSIC_TITLE_POOL } from './data';
import { getKarmaPrice } from './economy';
import { getPairTreaty, shiftPairRelation } from './gangPolitics';
import { upgradeGrudge } from './heritage';
import { addHealthCondition, defaultSkills } from './lifeSim';
import { recordDeath } from './legacy';
import { killNpc } from './mortality';
import { ensureTrackedNpcStats, shiftNpcStats } from './npcStats';
import { buildTrialFromCrimes, recordPlayerCrime } from './prisonAndCourt';
import { getActiveSectorKey, isNpcInActiveSector, isRecordInActiveSector, isRegionActive } from './region';
import { getPlayerArtistName } from './careers';
import { recordSubstanceUse } from './addictionAndNightlife';
import type {
  DrugStashMap,
  DrugTierId,
  FeedEntry,
  GameState,
  MilestoneBanner,
  MusicRelease,
  MusicReleaseFormat,
  Npc,
  NpcSpiralKind,
  PendingEvent,
  StatDelta,
} from './types';
import { canUseTurnAction, clamp, cloneGameState, getTurnActionCount, pick, recordTurnAction, uid } from './utils';

type FeedAddFn = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
type BannerAddFn = (banner: Omit<MilestoneBanner, 'id'>) => void;

const EMPTY_STASH: DrugStashMap = { herb: 0, pills: 0, hard: 0 };

export function ensureHoodCultureFields(state: GameState): void {
  const p = state.player;
  if (!Array.isArray(p.musicReleases)) p.musicReleases = [];
  if (!Array.isArray(p.musicBeefs)) p.musicBeefs = [];
  if (p.cypherStreak === undefined) p.cypherStreak = 0;
  if (!p.drugStash) {
    p.drugStash = { ...EMPTY_STASH };
  } else {
    p.drugStash = {
      herb: Math.max(0, Math.floor(p.drugStash.herb ?? 0)),
      pills: Math.max(0, Math.floor(p.drugStash.pills ?? 0)),
      hard: Math.max(0, Math.floor(p.drugStash.hard ?? 0)),
    };
  }
  if (p.drugTolerance === undefined) p.drugTolerance = 0;
  if (p.trapHeat === undefined) p.trapHeat = 0;
}

export function getTotalStashUnits(state: GameState): number {
  const st = state.player.drugStash;
  if (!st) return 0;
  return (st.herb ?? 0) + (st.pills ?? 0) + (st.hard ?? 0);
}

/* ============================================================================
   1. MUSIC EXPANSION (RELEASES, ROYALTIES, CYPHERS & DISS BEEFS)
   ============================================================================ */

export interface RecordMusicOpts {
  format: MusicReleaseFormat;
  customTitle?: string;
  withFeature?: boolean;
  dissTargetGangId?: string | null;
  dissArtistName?: string | null;
}

export function recordMusicRelease(
  prev: GameState,
  opts: RecordMusicOpts
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Cannot hit the studio from County.', state: prev };
  if (!canUseTurnAction(prev, 'music:release', 1)) {
    return { ok: false, msg: 'Already dropped a project this month.', state: prev };
  }

  const spec = MUSIC_RELEASE_CATALOG[opts.format];
  const featureCost = opts.withFeature ? 110 : 0;
  const totalCost = spec.cost + featureCost;
  const p0 = prev.player;
  if (Math.max(0, p0.cash) + Math.max(0, p0.bank) < totalCost) {
    return { ok: false, msg: `Need $${totalCost} to book studio time.`, state: prev };
  }

  const next = cloneGameState(prev);
  ensureHoodCultureFields(next);
  recordTurnAction(next, 'music:release');

  const p = next.player;
  const rng = createLocalRng(next, 313);
  const fromCash = Math.max(0, Math.min(Math.max(0, p.cash), totalCost));
  p.cash -= fromCash;
  p.bank -= totalCost - fromCash;

  if (!p.skills) p.skills = defaultSkills();
  const musicSkill = p.skills.music ?? 8;
  const studioBoom = next.city.activeModifier === 'studio_boom' ? 10 : 0;
  const producerBonus = p.jobId === 'producer' ? 12 : 0;
  const featureBonus = opts.withFeature ? 14 : 0;
  const quality = clamp(
    Math.round(26 + musicSkill * 0.54 + producerBonus + featureBonus + studioBoom + (rng() - 0.35) * 20),
    18,
    99
  );

  const cleanedTitle = (opts.customTitle ?? '').trim();
  const usedTitles = new Set((p.musicReleases ?? []).map((r) => r.title.toLowerCase()));
  const fallbackTitle =
    MUSIC_TITLE_POOL.find((t) => !usedTitles.has(t.toLowerCase())) ??
    `${pick(MUSIC_TITLE_POOL, rng)} Vol. ${(p.musicReleases?.length ?? 0) + 1}`;
  const title = cleanedTitle.length >= 2 ? cleanedTitle.slice(0, 32) : fallbackTitle;

  const featuredName = opts.withFeature ? pick(LOCAL_ARTIST_POOL, rng) : undefined;

  let dissTargetId: string | undefined;
  let dissTargetName: string | undefined;
  let dissClout = 0;
  let dissBuzz = 0;
  let dissHeat = 0;

  if (opts.dissTargetGangId) {
    const targetGang = next.gangs.find((g) => g.id === opts.dissTargetGangId && g.isActive);
    if (targetGang && targetGang.id !== p.gangId) {
      dissTargetId = targetGang.id;
      dissTargetName = targetGang.name;
      dissBuzz = 22;
      dissClout = 9;
      dissHeat = 10;
      targetGang.relation = clamp(targetGang.relation - 18, -100, 100);
      if (targetGang.relation <= -45) targetGang.grudge = 'blood';
      else if (targetGang.relation <= -15 && targetGang.grudge !== 'blood') targetGang.grudge = 'beef';

      const pGang = p.gangId ? next.gangs.find((g) => g.id === p.gangId) : null;
      if (pGang) {
        shiftPairRelation(pGang, targetGang, -22, next.turn, {
          escalate: true,
          reason: `Diss track: "${title}"`,
        });
      }
      for (const npc of next.npcs) {
        if (npc.alive && npc.gangId === targetGang.id && rng() < 0.45) {
          upgradeGrudge(npc, 20);
        }
      }

      const existingBeef = p.musicBeefs!.find((b) => b.gangId === targetGang.id);
      if (existingBeef) {
        existingBeef.tracksDropped += 1;
        existingBeef.intensity = Math.min(3, existingBeef.intensity + 1) as 1 | 2 | 3;
      } else {
        p.musicBeefs!.unshift({
          id: uid('mbeef'),
          artistName: `${targetGang.tag} Camp`,
          gangId: targetGang.id,
          intensity: 1,
          startedTurn: next.turn,
          tracksDropped: 1,
        });
      }
    }
  } else if (opts.dissArtistName) {
    const artist = opts.dissArtistName.trim();
    if (artist.length > 0) {
      dissTargetId = artist.toLowerCase().replace(/\s+/g, '_');
      dissTargetName = artist;
      dissBuzz = 18;
      dissClout = 7;
      dissHeat = 5;
      const existingBeef = p.musicBeefs!.find((b) => b.artistName.toLowerCase() === artist.toLowerCase());
      if (existingBeef) {
        existingBeef.tracksDropped += 1;
        existingBeef.intensity = Math.min(3, existingBeef.intensity + 1) as 1 | 2 | 3;
      } else {
        p.musicBeefs!.unshift({
          id: uid('mbeef'),
          artistName: artist,
          gangId: null,
          intensity: 1,
          startedTurn: next.turn,
          tracksDropped: 1,
        });
      }
    }
  }

  const buzz = clamp(spec.buzzGain + (quality >= 75 ? 16 : 0) + (opts.withFeature ? 14 : 0) + dissBuzz, 15, 100);
  const monthlyBase = Math.round(
    spec.baseRoyalty * (0.58 + quality / 95) * (1 + Math.min(0.85, p.clout * 0.003)) * (opts.withFeature ? 1.2 : 1)
  );

  const release: MusicRelease = {
    id: uid('rel'),
    title,
    artistName: getPlayerArtistName(next),
    labelName: p.musicLabel?.labelName,
    format: opts.format,
    quality,
    buzz,
    monthsLeft: spec.durationMonths,
    monthlyBase,
    totalEarned: 0,
    featuredName,
    dissTargetId,
    dissTargetName,
    releasedTurn: next.turn,
  };
  p.musicReleases!.unshift(release);
  p.musicReleases = p.musicReleases!.slice(0, 12);
  if (p.musicLabel) {
    p.musicLabel.releasesDelivered += 1;
  }

  const cloutGain = spec.cloutGain + (quality >= 80 ? 5 : 0) + dissClout;
  const skillGain = opts.format === 'ep' ? 5 : opts.format === 'mixtape' ? 4 : 3;
  p.clout += cloutGain;
  p.heat = clamp(p.heat + dissHeat, 0, 100);
  p.skills.music = clamp(musicSkill + skillGain, 0, 100);
  p.stress = clamp(p.stress - 6, 0, 100);

  const deltas: StatDelta[] = [
    { label: `-$${totalCost}`, tone: 'neg' },
    { label: `+${cloutGain} clout`, tone: 'gold' },
    { label: `+${skillGain} music`, tone: 'purple' },
  ];
  if (dissHeat > 0) deltas.push({ label: `+${dissHeat} heat`, tone: 'heat' });

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: dissTargetName ? 'conflict' : 'milestone',
    location: 'Midnight Sound Studio',
    title: `${release.artistName} Dropped ${spec.label}: "${title}"`,
    body: `Mastered at ${quality}/100 quality${featuredName ? ` featuring ${featuredName}` : ''}${release.labelName ? ` via ${release.labelName}` : ''}${dissTargetName ? ` taking direct shots at ${dissTargetName}` : ''}. Streaming & street checks run ${spec.durationMonths} months.`,
    deltas,
  });

  return {
    ok: true,
    msg: `Dropped "${title}" (${quality} qual · +${cloutGain} clout)`,
    state: next,
  };
}

export function runStreetCypher(
  prev: GameState,
  locationLabel = 'Park Concrete Circle'
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'No outside cyphers in County.', state: prev };
  if (!canUseTurnAction(prev, 'music:cypher', 1)) {
    return { ok: false, msg: 'Already stepped into a cypher this month.', state: prev };
  }

  const next = cloneGameState(prev);
  ensureHoodCultureFields(next);
  recordTurnAction(next, 'music:cypher');

  const p = next.player;
  const rng = createLocalRng(next, 521);
  if (!p.skills) p.skills = defaultSkills();
  const musicSkill = p.skills.music ?? 8;
  const streetSkill = p.skills.street ?? 12;
  const streak = p.cypherStreak ?? 0;

  const score = musicSkill * 0.72 + streetSkill * 0.28 + streak * 4 + rng() * 48;
  const won = score >= 36;

  if (won) {
    const skillUp = 3 + (score >= 66 ? 2 : 1);
    const cloutUp = 5 + Math.min(7, streak * 2) + (score >= 70 ? 3 : 0);
    p.skills.music = clamp(musicSkill + skillUp, 0, 100);
    p.clout += cloutUp;
    p.stress = clamp(p.stress - 8, 0, 100);
    p.cypherStreak = streak + 1;

    // Pump buzz on active catalog releases
    let pumped = 0;
    for (const rel of p.musicReleases ?? []) {
      if (rel.monthsLeft > 0) {
        rel.buzz = clamp(rel.buzz + 12, 0, 100);
        pumped += 1;
      }
    }

    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'social',
      location: locationLabel,
      title: p.cypherStreak >= 3 ? `Ran the Cypher (${p.cypherStreak}x Streak)` : 'Held Down the Street Cypher',
      body: `Phones came out while you traded 32 bars over a trunk beat.${pumped > 0 ? ` Streams jumped across ${pumped} active release${pumped === 1 ? '' : 's'}.` : ''}`,
      deltas: [
        { label: `+${skillUp} music`, tone: 'purple' },
        { label: `+${cloutUp} clout`, tone: 'gold' },
        { label: '-8 stress', tone: 'pos' },
      ],
    });
    return { ok: true, msg: `Torched the cypher (+${cloutUp} clout, +${skillUp} music)`, state: next };
  }

  p.skills.music = clamp(musicSkill + 2, 0, 100);
  p.clout = Math.max(0, p.clout - 2);
  p.stress = clamp(p.stress + 5, 0, 100);
  p.cypherStreak = 0;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'social',
    location: locationLabel,
    title: 'Choked on the Beat',
    body: 'Lost the pocket mid-verse in front of the crowd. Learned from it, even if clips made the rounds.',
    deltas: [
      { label: '+2 music', tone: 'purple' },
      { label: '-2 clout', tone: 'neg' },
    ],
  });
  return { ok: true, msg: 'Stumbled on the beat (+2 music, -2 clout)', state: next };
}

export function tickMusicCatalogMonthly(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  ensureHoodCultureFields(state);
  const p = state.player;
  const releases = p.musicReleases ?? [];
  const jailed = Boolean(state.prison && state.prison.monthsLeft > 0);

  let totalRoyalty = 0;
  let activeCount = 0;
  const studioMod = state.city.activeModifier === 'studio_boom' ? 1.32 : state.city.activeModifier === 'recession' ? 0.86 : 1;

  const promoMult = p.musicLabel
    ? 1 + p.musicLabel.promoBoostPct / 100
    : p.labelDealActive
      ? 1.45
      : 1;
  const artistSplit = p.musicLabel ? p.musicLabel.royaltyPct / 100 : 1;

  for (const rel of releases) {
    if (rel.monthsLeft <= 0) continue;
    activeCount += 1;
    const dissBoost = rel.dissTargetName ? 1.25 : 1;
    const buzzFactor = 0.45 + rel.buzz / 105;
    const gross = Math.max(12, Math.round(rel.monthlyBase * buzzFactor * studioMod * dissBoost * promoMult));
    const payout = Math.max(8, Math.round(gross * artistSplit));
    totalRoyalty += payout;
    rel.totalEarned += payout;
    rel.monthsLeft -= 1;
    rel.buzz = clamp(rel.buzz - (9 + Math.floor(rng() * 8)), 6, 100);
  }

  let recoupedAmt = 0;
  if (totalRoyalty > 0 && p.musicLabel && p.musicLabel.advanceRemaining > 0) {
    recoupedAmt = Math.min(p.musicLabel.advanceRemaining, Math.round(totalRoyalty * 0.5));
    p.musicLabel.advanceRemaining -= recoupedAmt;
    totalRoyalty -= recoupedAmt;
  }

  if (totalRoyalty > 0) {
    p.bank += totalRoyalty;
    p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
    addFeed({
      category: 'money',
      location: 'Streaming & Royalties',
      title: `Music Checks Cleared (+$${totalRoyalty})`,
      body: `Collected royalties across ${activeCount} charting release${activeCount === 1 ? '' : 's'}${p.musicLabel ? ` (${p.musicLabel.royaltyPct}% split${recoupedAmt > 0 ? `, $${recoupedAmt} recouped` : ''})` : ' (100% Indie)'}${jailed ? ' while locked down' : ''}.`,
      deltas: [{ label: `+$${totalRoyalty} bank`, tone: 'blue' }],
    });
  } else if (recoupedAmt > 0) {
    addFeed({
      category: 'money',
      location: p.musicLabel?.labelName ?? 'Record Label',
      title: `Advance Recoupment ($${recoupedAmt})`,
      body: `Applied $${recoupedAmt} in streaming checks toward your remaining label advance ($${p.musicLabel?.advanceRemaining ?? 0} left).`,
      deltas: [{ label: `$${recoupedAmt} recouped`, tone: 'neutral' }],
    });
  }

  // Handle label contract completion or expiration
  if (p.musicLabel && state.turn >= p.musicLabel.expiryTurn) {
    const expired = p.musicLabel;
    const metQuota = expired.releasesDelivered >= expired.releasesRequired;
    p.musicLabel = null;
    p.labelDealActive = false;
    if (metQuota) {
      const completionBonus = Math.round(250 + expired.tier * 220);
      p.bank += completionBonus;
      p.clout += 10;
      addBanner({ title: `${expired.labelName} Deal Complete!`, detail: `+$${completionBonus} bonus · Free agent`, tone: 'gold' });
      addFeed({
        category: 'milestone',
        location: expired.labelName,
        title: `Completed ${expired.labelName} Contract`,
        body: `Delivered ${expired.releasesDelivered}/${expired.releasesRequired} releases on time and cleared a $${completionBonus} completion bonus. You're now a free agent.`,
        deltas: [{ label: `+$${completionBonus} bank`, tone: 'gold' }],
      });
    } else {
      p.clout = Math.max(0, p.clout - 6);
      addFeed({
        category: 'life',
        location: expired.labelName,
        title: `Dropped by ${expired.labelName}`,
        body: `Contract expired at ${expired.releasesDelivered}/${expired.releasesRequired} required drops. Back to indie distribution.`,
        deltas: [{ label: '-6 clout', tone: 'neg' }],
      });
    }
  }

  // Rival response track in active music beefs
  const beefs = p.musicBeefs ?? [];
  if (beefs.length > 0 && !jailed && rng() < 0.34) {
    const beef = pick(beefs, rng);
    if ((beef.lastReplyTurn ?? -99) < state.turn - 1) {
      beef.lastReplyTurn = state.turn;
      const beefArtistNorm = beef.artistName.trim().toLowerCase();
      const beefArtistSlug = beefArtistNorm.replace(/\s+/g, '_');
      const dissRel = releases.find((r) => {
        if (r.monthsLeft <= 0 || !r.dissTargetName) return false;
        if (beef.gangId && r.dissTargetId === beef.gangId) return true;
        if (r.dissTargetId && r.dissTargetId === beefArtistSlug) return true;
        return r.dissTargetName.trim().toLowerCase() === beefArtistNorm;
      });
      if (dissRel) dissRel.buzz = clamp(dissRel.buzz + 18, 0, 100);
      p.clout += 4;
      p.heat = clamp(p.heat + 5, 0, 100);
      addFeed({
        category: 'conflict',
        location: 'Local Airwaves',
        title: `${beef.artistName} Dropped a Response Track`,
        body: `${beef.artistName} shot back over a clipped beat talking reckless—views spiked across every feed in ${state.city.name}.`,
        deltas: [{ label: '+4 clout', tone: 'gold' }, { label: '+5 heat', tone: 'heat' }],
      });
      if (beef.intensity >= 2) {
        addBanner({ title: 'Track War Heating Up', detail: `${beef.artistName} answered on wax.`, tone: 'gold' });
      }
    }
  }
}

/* ============================================================================
   2. TIERED DRUG STASH, CORNER FLIPPING & PERSONAL USE
   ============================================================================ */

export function getDrugWholesalePrice(state: GameState, tier: DrugTierId): number {
  const base = DRUG_TIER_CATALOG[tier].wholesaleCost;
  const streetDiscount = Math.min(0.14, ((state.player.skills?.street ?? 12) * 0.002));
  const gangDiscount = state.player.gangId ? 0.06 : 0;
  const townDiscount = state.region && state.region.sectors[state.region.activeSectorKey]?.kind === 'town' ? 0.18 : 0;
  return Math.max(38, Math.round(getKarmaPrice(base, state.player.karma ?? 0, 'plug') * (1 - streetDiscount - gangDiscount - townDiscount)));
}

export function buyDrugWholesale(
  prev: GameState,
  tier: DrugTierId
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Cannot re-up from County.', state: prev };
  if (!canUseTurnAction(prev, 'drug:buy', 3)) {
    return { ok: false, msg: 'Plug tapped out for this month (3/3 re-ups).', state: prev };
  }

  const price = getDrugWholesalePrice(prev, tier);
  if (prev.player.cash < price) {
    return { ok: false, msg: `Plug only takes $${price} cash.`, state: prev };
  }

  const next = cloneGameState(prev);
  ensureHoodCultureFields(next);
  recordTurnAction(next, 'drug:buy');

  const p = next.player;
  const spec = DRUG_TIER_CATALOG[tier];
  p.cash -= price;
  p.drugStash![tier] += spec.packUnits;
  p.trapHeat = clamp((p.trapHeat ?? 0) + (tier === 'hard' ? 9 : tier === 'pills' ? 5 : 3), 0, 100);
  if (!p.skills) p.skills = defaultSkills();
  p.skills.street = clamp(p.skills.street + 1, 0, 100);

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Alley Plug & Stash',
    title: `Re-Upped ${spec.packUnits}x ${spec.shortName}`,
    body: `Counted $${price} cash behind the steel door and tucked ${spec.packUnits} ${spec.shortName.toLowerCase()} units into your stash.`,
    deltas: [
      { label: `-$${price}`, tone: 'neg' },
      { label: `+${spec.packUnits} ${spec.shortName}`, tone: 'gold' },
    ],
  });

  return { ok: true, msg: `Bought ${spec.packUnits}x ${spec.shortName} ($${price})`, state: next };
}

export function flipDrugStash(
  prev: GameState,
  tier: DrugTierId,
  mode: 'corner' | 'bulk' = 'corner'
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'Use County contraband system inside.', state: prev };
  ensureHoodCultureFields(prev);
  const avail = prev.player.drugStash?.[tier] ?? 0;
  const units = mode === 'bulk' ? Math.min(3, avail) : 1;
  if (mode === 'bulk' && avail < 2) {
    return { ok: false, msg: 'Need at least 2 units for a bulk flip.', state: prev };
  }
  if (avail < units || units <= 0) {
    return { ok: false, msg: `No ${DRUG_TIER_CATALOG[tier].shortName} left in stash.`, state: prev };
  }

  const actionKey = mode === 'bulk' ? 'drug:bulk' : 'drug:corner';
  const maxUses = mode === 'bulk' ? 1 : 2;
  if (!canUseTurnAction(prev, actionKey, maxUses)) {
    return { ok: false, msg: mode === 'bulk' ? 'Already ran a bulk drop this month.' : 'Corner shifts maxed this month (2/2).', state: prev };
  }

  const next = cloneGameState(prev);
  ensureHoodCultureFields(next);
  recordTurnAction(next, actionKey);

  const p = next.player;
  const rng = createLocalRng(next, 643);
  const spec = DRUG_TIER_CATALOG[tier];
  const tile = next.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
  const zoneBonus = tile?.zone === 'hood' || tile?.zone === 'projects' ? 1.15 : tile?.zone === 'suburbs' ? 0.88 : 1;
  if (!p.skills) p.skills = defaultSkills();

  p.drugStash![tier] = Math.max(0, (p.drugStash![tier] ?? 0) - units);
  p.karma = clamp((p.karma ?? 0) - (tier === 'hard' ? 10 : tier === 'pills' ? 6 : 3), -100, 100);
  recordPlayerCrime(p, 'drugs');

  const stingMod =
    (next.city.policeSweepActive ? 0.08 : 0) +
    (p.heat > 55 ? 0.08 : 0) +
    (mode === 'bulk' ? 0.07 : 0) -
    (p.skills.street ?? 12) * 0.0012;
  const busted = rng() < clamp(spec.stingRisk + stingMod, 0.02, 0.45);

  if (busted) {
    const heatAdd = spec.flipHeat + (mode === 'bulk' ? 14 : 8);
    p.heat = clamp(p.heat + heatAdd, 0, 100);
    p.trapHeat = clamp((p.trapHeat ?? 0) + 18, 0, 100);
    p.stress = clamp(p.stress + 14, 0, 100);

    if (!next.pendingTrial && (tier !== 'herb' || p.heat >= 60)) {
      const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
      const built = buildTrialFromCrimes(next, rng, { idPrefix: 'tr_trap', sting: true, carryWep });
      next.pendingTrial = {
        id: built.id,
        charge: built.charge,
        severity: built.severity,
        evidence: built.evidence,
        bailAmount: built.bailAmount,
        baseMonths: built.baseMonths,
        weaponFoundName: built.weaponFoundName,
      };
    }

    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: tile?.label ?? 'Corner Strip',
      title: `Undercover Sting on ${spec.shortName} Flip`,
      body: `Unmarked units jumped the curb mid-handoff—lost ${units}x ${spec.shortName}${next.pendingTrial ? ' and caught a court charge.' : ' sprinting through the alley.'}`,
      deltas: [
        { label: `-${units} ${spec.shortName}`, tone: 'neg' },
        { label: `+${heatAdd} heat`, tone: 'heat' },
      ],
    });
    return { ok: true, msg: `Sting! Lost ${units}x ${spec.shortName} (+${heatAdd} heat)`, state: next };
  }

  const unitPrice =
    spec.streetPriceMin + Math.floor(rng() * (spec.streetPriceMax - spec.streetPriceMin + 1));
  const streetMult = 1 + Math.min(0.28, (p.skills.street ?? 12) * 0.004) + (p.gangId ? 0.08 : 0);
  const activeSec = next.region ? next.region.sectors[next.region.activeSectorKey] : undefined;
  const satVal = clamp(activeSec?.saturation ?? 0, 0, 100);
  const satMult = satVal <= 20 ? 1 : 1 - ((satVal - 20) / 80) * 0.32;
  const payout = Math.round(unitPrice * units * zoneBonus * streetMult * satMult * (mode === 'bulk' ? 0.94 : 1));
  if (activeSec) {
    activeSec.saturation = clamp(satVal + (mode === 'bulk' ? 14 : 8), 0, 100);
  }
  const heatGain = Math.round(spec.flipHeat * (mode === 'bulk' ? 1.55 : 1));

  p.cash += payout;
  p.heat = clamp(p.heat + heatGain, 0, 100);
  p.trapHeat = clamp((p.trapHeat ?? 0) + (tier === 'hard' ? 14 : tier === 'pills' ? 9 : 4), 0, 100);
  p.clout += tier === 'hard' ? 6 : 3;
  p.skills.street = clamp(p.skills.street + (tier === 'hard' ? 3 : 2), 0, 100);

  // Heavy product pushed locally increases risk someone in your circle spirals
  if ((tier === 'hard' || tier === 'pills') && rng() < (tier === 'hard' ? 0.28 : 0.14)) {
    const candidates = next.npcs.filter(
      (n) => n.alive && !n.inPrison && !n.cutOff && n.age >= 15 && !n.spiral && (n.group === 'homie' || n.group === 'family' || n.group === 'crew')
    );
    if (candidates.length > 0) {
      const target = pick(candidates, rng);
      target.spiral = { kind: 'addiction', severity: 1, monthsActive: 1 };
      target.history.unshift({
        turn: next.turn,
        date: `${next.month}/${next.timeline_year}`,
        note: `Got hooked around local ${spec.shortName.toLowerCase()} circulation.`,
      });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'social',
        location: next.city.name,
        title: `${target.name} Caught on the Block Supply`,
        body: `Heavy ${spec.shortName.toLowerCase()} moving nearby started pulling ${target.name} into a bad habit.`,
        speakerName: target.name,
        speakerId: target.id,
        deltas: [{ label: 'spiral started', tone: 'neg' }],
      });
    }
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: tile?.label ?? 'Corner Strip',
    title: `${mode === 'bulk' ? 'Bulk' : 'Corner'} Flip: ${units}x ${spec.shortName}`,
    body: `Moved ${units} unit${units === 1 ? '' : 's'} of ${spec.name.toLowerCase()} off ${tile?.label ?? 'the strip'}.`,
    deltas: [
      { label: `+$${payout}`, tone: 'pos' },
      { label: `+${heatGain} heat`, tone: 'heat' },
    ],
  });

  return { ok: true, msg: `Flipped ${units}x ${spec.shortName} (+$${payout})`, state: next };
}

export function useFromDrugStash(
  prev: GameState,
  tier: DrugTierId
): { ok: boolean; msg: string; state: GameState } {
  if (prev.prison) return { ok: false, msg: 'No personal stash inside County.', state: prev };
  ensureHoodCultureFields(prev);
  if ((prev.player.drugStash?.[tier] ?? 0) <= 0) {
    return { ok: false, msg: `No ${DRUG_TIER_CATALOG[tier].shortName} in stash.`, state: prev };
  }
  if (!canUseTurnAction(prev, 'drug:use', 2)) {
    return { ok: false, msg: 'Body already maxed out on stash use this month.', state: prev };
  }

  const next = cloneGameState(prev);
  ensureHoodCultureFields(next);
  recordTurnAction(next, 'drug:use');

  const p = next.player;
  const rng = createLocalRng(next, 757);
  const spec = DRUG_TIER_CATALOG[tier];
  p.drugStash![tier] -= 1;

  const tol = p.drugTolerance ?? 0;
  const effectiveRelief = Math.max(8, Math.round(spec.useStressDrop * (1 - tol * 0.0045)));
  p.stress = clamp(p.stress - effectiveRelief, 0, 100);
  p.drugTolerance = clamp(tol + spec.toleranceGain, 0, 100);
  if (tier === 'hard') p.hp = clamp(p.hp - 5, 1, p.maxHp);
  if (tier !== 'herb') p.food = clamp(p.food - 5, 0, 100);

  const subMap: Record<DrugTierId, 'weed' | 'lean' | 'uppers'> = {
    herb: 'weed',
    pills: 'lean',
    hard: 'uppers',
  };
  const subRes = recordSubstanceUse(next, subMap[tier], { intensity: 1.0, sourceLabel: 'Personal Stash' });
  let hookedMsg = '';
  const hasAddiction = (p.conditions ?? []).some((c) => c.id === 'addiction');
  if (!hasAddiction && ((tier !== 'herb' && p.drugTolerance >= 32) || p.drugTolerance >= 58) && rng() < 0.48) {
    addHealthCondition(next, 'addiction');
    hookedMsg = ' Developed Vice Dependency!';
  } else if (subRes.newlyHooked) {
    hookedMsg = ' Developed Vice Dependency!';
  }

  const odChance = spec.odRiskBase + (p.drugTolerance >= 60 ? 0.09 : 0) + (hasAddiction ? 0.05 : 0);
  if (spec.odRiskBase > 0 && rng() < odChance) {
    const dmg = 26 + Math.floor(rng() * 14);
    p.hp = clamp(p.hp - dmg, 0, p.maxHp);
    p.stress = clamp(p.stress + 18, 0, 100);
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: 'Mercy ER',
      title: 'Overdose Scare From Stash',
      body: `A heavy ${spec.shortName.toLowerCase()} dose floored your breathing before paramedics hit you with Narcan.`,
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+18 stress', tone: 'heat' }],
    });
    next.banners.unshift({ id: uid('bn'), title: 'Overdose Scare!', detail: 'Pulled back from the edge at Mercy ER.', tone: 'brick' });
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Accidental overdose from personal ${spec.name.toLowerCase()} stash.`;
      recordDeath(next);
    }
    return { ok: true, msg: 'Overdose scare — rushed to ER!', state: next };
  }

  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Home',
    title: `Used From Stash (${spec.shortName})`,
    body: `Numbed the noise fast.${hookedMsg ? ' Dependency took root in your body.' : ' Tolerance crept higher.'}`,
    deltas: [
      { label: `-${effectiveRelief} stress`, tone: 'pos' },
      { label: `+${spec.toleranceGain} tol`, tone: 'heat' },
      ...(hookedMsg ? [{ label: 'addiction', tone: 'neg' as const }] : []),
    ],
  });
  return { ok: true, msg: `Used ${spec.shortName} (-${effectiveRelief} stress${hookedMsg})`, state: next };
}

export function tickDrugTrapRiskMonthly(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  ensureHoodCultureFields(state);
  const p = state.player;
  const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
  if (isJailed) return;

  const didFlip = getTurnActionCount(state, 'drug:corner') > 0 || getTurnActionCount(state, 'drug:bulk') > 0;
  if (!didFlip) {
    p.trapHeat = clamp((p.trapHeat ?? 0) - 8, 0, 100);
  }
  const didUse = getTurnActionCount(state, 'drug:use') > 0;
  if (!didUse) {
    p.drugTolerance = clamp((p.drugTolerance ?? 0) - 6, 0, 100);
  }

  const units = getTotalStashUnits(state);
  const frontCount = state.properties.filter((pr) => pr.isFront).length;
  const raidPressure = (p.trapHeat ?? 0) + p.heat * 0.45 - frontCount * 14;
  if (units >= 4 && raidPressure >= 65 && !state.pendingTrial && rng() < 0.2) {
    p.drugStash = { herb: 0, pills: 0, hard: 0 };
    p.trapHeat = 15;
    p.heat = clamp(p.heat + 16, 0, 100);
    recordPlayerCrime(p, 'drugs');
    const carryWep = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
    const built = buildTrialFromCrimes(state, rng, { idPrefix: 'tr_raid', sting: true, carryWep });
    state.pendingTrial = {
      id: built.id,
      charge: built.charge,
      severity: built.severity,
      evidence: built.evidence,
      bailAmount: built.bailAmount,
      baseMonths: built.baseMonths,
      weaponFoundName: built.weaponFoundName,
    };
    addBanner({ title: 'Stash Raided!', detail: `${units} units seized by taskforce.`, tone: 'brick' });
    addFeed({
      category: 'law',
      location: 'Home Stash',
      title: 'Narcotics Raid Cleared Your Stash',
      body: `Taskforce kicked the door on an informant tip and bagged all ${units} stash units.`,
      deltas: [{ label: `-${units} stash`, tone: 'neg' }, { label: 'court trial', tone: 'heat' }],
    });
  }
}

/* ============================================================================
   3. FAMILIES & HOMIES SPIRALING
   ============================================================================ */

export function getSpiralLabel(npc: Npc): string {
  const s = npc.spiral;
  if (!s) return '';
  const kindTxt = s.kind === 'addiction' ? 'Dependency' : s.kind === 'debt' ? 'Street Debt' : 'Crash Spiral';
  return s.inRehab
    ? `In Rehab (${s.rehabMonthsLeft ?? 1}m)`
    : `Spiraling · ${kindTxt} · Sev ${s.severity}`;
}

export function getRehabCost(state: GameState, npc: Npc): number {
  const sev = npc.spiral?.severity ?? 1;
  const base = sev === 1 ? 130 : sev === 2 ? 220 : 320;
  return getKarmaPrice(base, state.player.karma ?? 0, 'clean');
}

export function resolveNpcSpiralAction(
  prev: GameState,
  npcId: string,
  action: 'rehab' | 'intervene' | 'enable' | 'cut_off' | 'clinic_care'
): { ok: boolean; msg: string; state: GameState } {
  const target0 = prev.npcs.find((n) => n.id === npcId && n.alive);
  if (!target0) return { ok: false, msg: 'Contact not found.', state: prev };
  if (prev.prison && action !== 'cut_off') {
    return { ok: false, msg: 'Cannot handle outside aid while locked down.', state: prev };
  }

  const next = cloneGameState(prev);
  ensureHoodCultureFields(next);
  const p = next.player;
  const npc = next.npcs.find((n) => n.id === npcId)!;
  const rng = createLocalRng(next, 881);
  const dateStr = `${next.month}/${next.timeline_year}`;

  if (action === 'clinic_care') {
    const recentlyPressed = npc.lastPressedTurn !== undefined && prev.turn - npc.lastPressedTurn <= 3;
    if (npc.hp >= 100 && npc.bruises <= 0 && !recentlyPressed) {
      return { ok: false, msg: `${npc.name} is healthy and doesn't need clinic care.`, state: prev };
    }
    const fee = getKarmaPrice(75, p.karma ?? 0, 'clean');
    if (Math.max(0, p.cash) + Math.max(0, p.bank) < fee) return { ok: false, msg: `Need $${fee} for clinic bills.`, state: prev };
    if (!canUseTurnAction(prev, `npc:clinic:${npcId}`, 1)) {
      return { ok: false, msg: 'Already covered their clinic visit this month.', state: prev };
    }
    recordTurnAction(next, `npc:clinic:${npcId}`);
    const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), fee));
    p.bank -= fromBank;
    p.cash -= fee - fromBank;
    npc.hp = clamp(npc.hp + 38, 1, 100);
    npc.bruises = Math.max(0, npc.bruises - 1);
    npc.bond = clamp(npc.bond + 16, -100, 100);
    shiftNpcStats(npc, { stress: -12, mood: 15 });
    p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
    npc.history.unshift({ turn: next.turn, date: dateStr, note: `Covered clinic care (-$${fee}).` });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'social',
      location: 'Mercy Clinic',
      title: `Covered Clinic Bills for ${npc.name}`,
      body: `Paid $${fee} to get ${npc.name} stitched and medicated after getting pressed.`,
      speakerName: npc.name,
      speakerId: npc.id,
      deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '+16 bond', tone: 'pos' }],
    });
    return { ok: true, msg: `Covered ${npc.name}'s care (-$${fee})`, state: next };
  }

  if (!npc.spiral) return { ok: false, msg: 'Not currently spiraling.', state: prev };

  if (action === 'rehab') {
    const fee = getRehabCost(next, npc);
    if (Math.max(0, p.cash) + Math.max(0, p.bank) < fee) return { ok: false, msg: `Need $${fee} for treatment/bailout.`, state: prev };
    const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), fee));
    p.bank -= fromBank;
    p.cash -= fee - fromBank;
    if (npc.spiral.kind === 'debt') {
      npc.spiral = null;
      npc.bond = clamp(npc.bond + 24, -100, 100);
      shiftNpcStats(npc, { stress: -18, mood: 22 });
      p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
      npc.history.unshift({ turn: next.turn, date: dateStr, note: `Cleared street debt (-$${fee}).` });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'social',
        location: next.city.name,
        title: `Squared ${npc.name}'s Debt`,
        body: `Paid $${fee} straight to the collectors and got ${npc.name} out from under the hammer.`,
        speakerName: npc.name,
        speakerId: npc.id,
        deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '+24 bond', tone: 'pos' }],
      });
      return { ok: true, msg: `Cleared ${npc.name}'s debt (-$${fee})`, state: next };
    }

    npc.spiral.inRehab = true;
    npc.spiral.rehabMonthsLeft = Math.max(1, npc.spiral.severity);
    npc.bond = clamp(npc.bond + 18, -100, 100);
    shiftNpcStats(npc, { stress: -14, mood: 16 });
    p.karma = clamp((p.karma ?? 0) + 7, -100, 100);
    npc.history.unshift({ turn: next.turn, date: dateStr, note: `Checked into Mercy Rehab (-$${fee}).` });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'social',
      location: 'Mercy Recovery',
      title: `Funded Rehab for ${npc.name}`,
      body: `Dropped $${fee} on a real bed and intake check so ${npc.name} gets clean (${npc.spiral.rehabMonthsLeft}m program).`,
      speakerName: npc.name,
      speakerId: npc.id,
      deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '+18 bond', tone: 'pos' }],
    });
    return { ok: true, msg: `Funded rehab for ${npc.name} (-$${fee})`, state: next };
  }

  if (action === 'intervene') {
    if (!canUseTurnAction(prev, `npc:intervene:${npcId}`, 1)) {
      return { ok: false, msg: 'Already held an intervention this month.', state: prev };
    }
    recordTurnAction(next, `npc:intervene:${npcId}`);
    const chance = clamp(0.32 + npc.bond * 0.005 + ((p.skills?.street ?? 12) * 0.003) - npc.spiral.severity * 0.1, 0.15, 0.85);
    if (rng() < chance) {
      if (npc.spiral.severity > 1) {
        npc.spiral.severity = (npc.spiral.severity - 1) as 1 | 2 | 3;
        npc.bond = clamp(npc.bond + 10, -100, 100);
        shiftNpcStats(npc, { stress: -10, mood: 12 });
        npc.history.unshift({ turn: next.turn, date: dateStr, note: 'Real talk pulled them back a step.' });
        next.feed.unshift({
          id: uid('f'),
          turn: next.turn,
          month: next.month,
          year: next.timeline_year,
          category: 'social',
          location: 'Home',
          title: `Intervention Reached ${npc.name}`,
          body: `Hard conversation in the living room finally got through—${npc.name} agreed to slow down.`,
          speakerName: npc.name,
          speakerId: npc.id,
          deltas: [{ label: '+10 bond', tone: 'pos' }, { label: 'severity down', tone: 'pos' }],
        });
        return { ok: true, msg: `${npc.name} listened (severity dropped)`, state: next };
      }
      npc.spiral = null;
      npc.bond = clamp(npc.bond + 14, -100, 100);
      shiftNpcStats(npc, { stress: -16, mood: 18 });
      npc.history.unshift({ turn: next.turn, date: dateStr, note: 'Pulled out of spiral after real talk.' });
      return { ok: true, msg: `${npc.name} snapped out of it cleanly`, state: next };
    }

    npc.bond = clamp(npc.bond - 8, -100, 100);
    shiftNpcStats(npc, { stress: 6, mood: -6 });
    p.stress = clamp(p.stress + 8, 0, 100);
    return { ok: true, msg: `${npc.name} brushed off the talk (-8 bond)`, state: next };
  }

  if (action === 'enable') {
    if (!canUseTurnAction(prev, `npc:enable:${npcId}`, 1)) {
      return { ok: false, msg: `Already slipped ${npc.name} cash or supply this month.`, state: prev };
    }
    const canStashGive = (p.drugStash?.herb ?? 0) > 0 || (p.drugStash?.pills ?? 0) > 0;
    const useCash = p.cash >= 65 || !canStashGive;
    if (useCash && p.cash < 65) return { ok: false, msg: 'Need $65 cash or stash to cover them.', state: prev };
    let spentLabel = '$65 cash';
    if (useCash) {
      p.cash -= 65;
    } else if ((p.drugStash?.herb ?? 0) > 0) {
      p.drugStash!.herb -= 1;
      spentLabel = '1 herb';
    } else {
      p.drugStash!.pills -= 1;
      spentLabel = '1 pills';
    }

    recordTurnAction(next, `npc:enable:${npcId}`);
    npc.bond = clamp(npc.bond + 8, -100, 100);
    shiftNpcStats(npc, { stress: 8, mood: -8 });
    npc.spiral.enabledCount = (npc.spiral.enabledCount ?? 0) + 1;
    if (rng() < 0.45 && npc.spiral.severity < 3) {
      npc.spiral.severity = (npc.spiral.severity + 1) as 1 | 2 | 3;
    }
    p.karma = clamp((p.karma ?? 0) - 4, -100, 100);
    npc.history.unshift({ turn: next.turn, date: dateStr, note: `Slipped ${spentLabel} to keep things quiet.` });
    return { ok: true, msg: `Covered ${npc.name} with ${spentLabel} (spiral deepened)`, state: next };
  }

  // cut_off
  npc.cutOff = true;
  npc.bond = clamp(npc.bond - 30, -100, 100);
  shiftNpcStats(npc, { stress: 18, mood: -24 });
  npc.history.unshift({ turn: next.turn, date: dateStr, note: 'Cut off over ongoing spiral.' });
  return { ok: true, msg: `Cut ties with ${npc.name}`, state: next };
}

export function tickNpcSpiralsMonthly(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  ensureHoodCultureFields(state);
  const p = state.player;
  const dateStr = `${state.month}/${state.timeline_year}`;

  // 1. Progress existing spirals
  for (const npc of state.npcs) {
    if (!npc.alive || npc.inPrison || npc.cutOff || !npc.spiral) continue;
    const sp = npc.spiral;
    sp.monthsActive += 1;

    if (sp.inRehab) {
      sp.rehabMonthsLeft = Math.max(0, (sp.rehabMonthsLeft ?? 1) - 1);
      if (sp.rehabMonthsLeft <= 0) {
        npc.spiral = null;
        npc.bond = clamp(npc.bond + 12, -100, 100);
        npc.hp = clamp(npc.hp + 15, 1, 100);
        shiftNpcStats(npc, { stress: -24, mood: 26 });
        npc.history.unshift({ turn: state.turn, date: dateStr, note: 'Finished program clean.' });
        addFeed({
          category: 'milestone',
          location: 'Mercy Recovery',
          title: `${npc.name} Walked Out Clean`,
          body: `${npc.name} finished their recovery stay looking healthy and clear-eyed.`,
          speakerName: npc.name,
          speakerId: npc.id,
          deltas: [{ label: '+12 bond', tone: 'pos' }, { label: 'clean', tone: 'pos' }],
        });
      }
      continue;
    }

    // Untreated escalation
    const worsenChance = 0.18 + (sp.enabledCount ?? 0) * 0.14 + (p.trapHeat ?? 0) * 0.002;
    if (sp.severity < 3 && rng() < worsenChance) {
      sp.severity = (sp.severity + 1) as 1 | 2 | 3;
    }

    // Untreated consequences (skimming, debt beating, or OD scare / fatal)
    if (sp.kind === 'debt' && rng() < 0.34) {
      const dmg = 10 + sp.severity * 6;
      npc.hp = clamp(npc.hp - dmg, 1, 100);
      npc.bruises = Math.min(3, npc.bruises + 1);
      shiftNpcStats(npc, { stress: 18, mood: -20 });
      p.stress = clamp(p.stress + 6, 0, 100);
      addFeed({
        category: 'conflict',
        location: state.city.name,
        title: `Collectors Cornered ${npc.name}`,
        body: `Loan sharks caught ${npc.name} short on street debt and left bruises across their ribs.`,
        speakerName: npc.name,
        speakerId: npc.id,
        deltas: [{ label: 'spiral debt', tone: 'neg' }, { label: '+6 stress', tone: 'neutral' }],
      });
    } else if ((sp.kind === 'addiction' || sp.kind === 'crash') && rng() < 0.32) {
      // Skim stash/cash or OD scare
      const hasStash = getTotalStashUnits(state) > 0;
      if (hasStash && rng() < 0.55) {
        const tier: DrugTierId = (p.drugStash!.pills ?? 0) > 0 ? 'pills' : (p.drugStash!.hard ?? 0) > 0 ? 'hard' : 'herb';
        p.drugStash![tier] = Math.max(0, p.drugStash![tier] - 1);
        addFeed({
          category: 'social',
          location: 'Home Stash',
          title: `${npc.name} Dipped Into Your Stash`,
          body: `Count came up one ${DRUG_TIER_CATALOG[tier].shortName.toLowerCase()} unit light after ${npc.name} swung by stressed.`,
          speakerName: npc.name,
          speakerId: npc.id,
          deltas: [{ label: `-1 ${DRUG_TIER_CATALOG[tier].shortName}`, tone: 'neg' }],
        });
      } else if (sp.severity >= 2 && rng() < (sp.severity === 3 ? 0.35 : 0.16)) {
        const fatal = sp.severity === 3 && sp.monthsActive >= 4 && rng() < 0.32;
        if (fatal) {
          killNpc(
            state,
            npc,
            {
              cause: 'Fatal accidental overdose after untreated addiction spiral.',
              title: `Overdose Tragedy: ${npc.name}`,
              body: `Paramedics couldn't revive ${npc.name} in time after months of spiraling out of reach.`,
              category: 'life',
              deltaLabel: 'overdose',
              deltaTone: 'neg',
            },
            addFeed,
            addBanner
          );
        } else {
          npc.hp = clamp(npc.hp - 26, 8, 100);
          shiftNpcStats(npc, { stress: 22, mood: -22 });
          p.stress = clamp(p.stress + 12, 0, 100);
          addBanner({ title: `${npc.name} ER Scare`, detail: 'Bad batch sent them to Mercy ER.', tone: 'brick' });
          addFeed({
            category: 'life',
            location: 'Mercy ER',
            title: `${npc.name} Rushed to ER`,
            body: `An overdose scare put ${npc.name} on a gurney overnight—needs real help or rehab before the next batch hits.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [{ label: '+12 stress', tone: 'heat' }, { label: `sev ${sp.severity}`, tone: 'neg' }],
          });
        }
      }
    }
  }

  // 2. Spark new spirals on close family/homies (max 3 concurrent spiraling)
  const activeSpirals = state.npcs.filter((n) => n.alive && n.spiral && !n.cutOff).length;
  if (activeSpirals >= 3) return;

  const eligible = state.npcs.filter(
    (n) =>
      n.alive &&
      !n.inPrison &&
      !n.cutOff &&
      !n.spiral &&
      n.age >= 15 &&
      (n.group === 'family' || n.group === 'homie' || n.group === 'partner' || n.group === 'crew') &&
      !n.traits.includes('straight-edge')
  );
  if (eligible.length === 0) return;

  const hasHighStressCircle = eligible.some((n) => {
    const st = ensureTrackedNpcStats(n);
    return st.stress >= 68 || st.mood <= 28;
  });
  const hasHardStash = (p.drugStash?.hard ?? 0) > 0 || (p.drugStash?.pills ?? 0) > 0;
  const playerHasAddiction = (p.conditions ?? []).some((c) => c.id === 'addiction');
  const onsetChance = clamp(
    0.045 +
      (hasHardStash ? 0.04 : 0) +
      (playerHasAddiction ? 0.05 : 0) +
      ((p.evictionStrikes ?? 0) > 0 ? 0.04 : 0) +
      ((state.city.chaosScore ?? 15) >= 60 ? 0.03 : 0) +
      (hasHighStressCircle ? 0.05 : 0),
    0.04,
    0.26
  );
  if (rng() >= onsetChance) return;

  // Prefer distressed/grieving contacts over thriving contacts
  const distressed = eligible.filter((n) => {
    const st = ensureTrackedNpcStats(n);
    return st.stress >= 64 || st.mood <= 34 || (n.lastLossTurn !== undefined && state.turn - n.lastLossTurn <= 3);
  });
  const resilient = eligible.filter((n) => {
    const st = ensureTrackedNpcStats(n);
    return !(st.mood >= 72 && st.stress <= 28);
  });
  const pool = distressed.length > 0 && rng() < 0.72 ? distressed : resilient.length > 0 ? resilient : eligible;
  const target = pick(pool, rng);
  const pressedRecently = target.lastPressedTurn !== undefined && state.turn - target.lastPressedTurn <= 2;
  const tStats = ensureTrackedNpcStats(target);
  const kind: NpcSpiralKind = pressedRecently || (target.lastLossTurn !== undefined && state.turn - target.lastLossTurn <= 3) || tStats.stress >= 72
    ? 'crash'
    : target.traits.includes('greedy') || rng() < 0.42
      ? 'debt'
      : 'addiction';
  target.spiral = { kind, severity: 1, monthsActive: 1 };
  shiftNpcStats(target, { stress: 16, mood: -18 });
  target.history.unshift({
    turn: state.turn,
    date: dateStr,
    note: kind === 'debt' ? 'Fell behind on street/gambling debt.' : kind === 'crash' ? 'Started spiraling after street trauma.' : 'Started leaning hard on pills and bottles.',
  });

  addFeed({
    category: 'social',
    location: state.city.name,
    title: `${target.name} Started Spiraling`,
    body:
      kind === 'debt'
        ? `${target.name} got in deep at a backroom dice table and looks stressed ducking calls.`
        : kind === 'crash'
          ? `After getting pressed on the avenue, ${target.name} stopped sleeping and started chasing bad outlets.`
          : `${target.name} is burning money fast and disappearing for days—check their card in People.`,
    speakerName: target.name,
    speakerId: target.id,
    deltas: [{ label: kind, tone: 'neg' }],
  });
}

export function maybeRollSpiralEvent(state: GameState, rng: () => number): PendingEvent | null {
  if (state.prison) return null;
  const spiraling = state.npcs.filter((n) => n.alive && !n.inPrison && !n.cutOff && n.spiral && !n.spiral.inRehab);
  if (spiraling.length === 0 || rng() > 0.34) return null;

  const target = pick(spiraling, rng);
  if ((target.spiral?.lastIncidentTurn ?? -99) >= state.turn - 2) return null;

  if (target.spiral!.kind === 'debt') {
    return {
      id: `evt_spiral_debt_${state.turn}`,
      templateId: 'evt_spiral_debt',
      title: `${target.name} Owes $180 on the Strip`,
      location: 'Front Porch',
      category: 'conflict',
      body: `${target.name} shows up sweating at your door while two collectors wait inside an idling SUV down the block.`,
      quote: 'Just spot me till Friday, I swear I’m good for it.',
      speakerNpcId: target.id,
      speakerName: target.name,
      choices: [
        { id: 'pay', label: 'Cover the $140 Tab', preview: '-$140 · clears debt · +bond', risk: 'low' },
        { id: 'press', label: 'Step Out & Press Collectors', preview: '+8 clout · +10 heat · HP risk', risk: 'high' },
        { id: 'refuse', label: 'Shut the Door', preview: '-16 bond · spiral deepens', risk: 'med' },
      ],
    };
  }

  if (target.spiral!.severity >= 2 && rng() < 0.5) {
    return {
      id: `evt_spiral_od_${state.turn}`,
      templateId: 'evt_spiral_od',
      title: `2AM Call: ${target.name} in Mercy ER`,
      location: 'Mercy ER',
      category: 'life',
      body: `The hospital nurse says ${target.name} collapsed behind a strip mall from a bad batch. They need somebody to sign intake.`,
      quote: 'They barely caught a pulse in the ambulance.',
      speakerNpcId: target.id,
      speakerName: target.name,
      choices: [
        { id: 'rehab', label: 'Pay Intake & Rehab ($190)', preview: '-$190 · enters rehab · +bond', risk: 'low' },
        { id: 'visit', label: 'Show Up & Talk ($40)', preview: '-$40 · +12 bond · +stress', risk: 'med' },
        { id: 'skip', label: 'Stay Off Hospital Logs', preview: '-20 bond · severe risk', risk: 'high' },
      ],
    };
  }

  return {
    id: `evt_spiral_raid_${state.turn}`,
    templateId: 'evt_spiral_raid',
    title: `${target.name} Raided Your Dresser`,
    location: 'Your Room',
    category: 'social',
    body: `You catch ${target.name} backing out the hallway clutching folded cash from your dresser drawer.`,
    quote: 'I was gonna put it back tomorrow—my head is loud right now.',
    speakerNpcId: target.id,
    speakerName: target.name,
    choices: [
      { id: 'intervene', label: 'Take Keys & Talk Them Down', preview: 'Check spiral · +stress', risk: 'low' },
      { id: 'slide', label: 'Let Them Keep $65', preview: '-$65 · enables spiral', risk: 'med' },
      { id: 'cut', label: 'Kick Out & Cut Ties', preview: 'Cuts contact cleanly', risk: 'high' },
    ],
  };
}

export function resolveSpiralEventChoice(
  next: GameState,
  evt: PendingEvent,
  choiceId: string,
  rng: () => number,
  deltas: StatDelta[]
): string | null {
  const p = next.player;
  const spNpc = evt.speakerNpcId ? next.npcs.find((n) => n.id === evt.speakerNpcId) : undefined;
  if (spNpc?.spiral) spNpc.spiral.lastIncidentTurn = next.turn;

  switch (evt.templateId) {
    case 'evt_spiral_debt':
      if (choiceId === 'pay') {
        const availCash = Math.max(0, p.cash);
        const availBank = Math.max(0, p.bank);
        const pay = Math.min(availCash + availBank, 140);
        const fromCash = Math.min(availCash, pay);
        p.cash -= fromCash;
        p.bank -= pay - fromCash;
        if (spNpc) {
          spNpc.spiral = null;
          spNpc.bond = clamp(spNpc.bond + 20, -100, 100);
        }
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+20 bond', tone: 'pos' });
        return `Paid $${pay} straight into the SUV window and walked ${spNpc?.name ?? 'them'} back inside.`;
      }
      if (choiceId === 'press') {
        p.clout += 8;
        p.heat = clamp(p.heat + 10, 0, 100);
        if (rng() < 0.35) {
          p.hp = clamp(p.hp - 14, 1, p.maxHp);
          deltas.push({ label: '-14 hp', tone: 'neg' });
        } else if (spNpc) {
          spNpc.spiral = null;
        }
        deltas.push({ label: '+8 clout', tone: 'gold' }, { label: '+10 heat', tone: 'heat' });
        return 'Stepped down the porch steps with heavy weight until the SUV peeled out off your street.';
      }
      if (spNpc) {
        spNpc.bond = clamp(spNpc.bond - 16, -100, 100);
        if (spNpc.spiral && spNpc.spiral.severity < 3) spNpc.spiral.severity = (spNpc.spiral.severity + 1) as 1 | 2 | 3;
      }
      deltas.push({ label: '-16 bond', tone: 'neg' });
      return 'Locked the deadbolt and left them to face the headlights on the sidewalk.';

    case 'evt_spiral_od':
      if (choiceId === 'rehab') {
        const availCash = Math.max(0, p.cash);
        const availBank = Math.max(0, p.bank);
        const pay = Math.min(availCash + availBank, 190);
        const fromBank = Math.min(availBank, pay);
        p.bank -= fromBank;
        p.cash -= pay - fromBank;
        if (spNpc?.spiral) {
          spNpc.spiral.inRehab = true;
          spNpc.spiral.rehabMonthsLeft = Math.max(1, spNpc.spiral.severity);
          spNpc.bond = clamp(spNpc.bond + 22, -100, 100);
        }
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: 'in rehab', tone: 'pos' });
        return `Signed every release form under bright ER fluorescents and locked in a real rehab bed.`;
      }
      if (choiceId === 'visit') {
        const pay = Math.max(0, Math.min(Math.max(0, p.cash), 40));
        p.cash -= pay;
        p.stress = clamp(p.stress + 10, 0, 100);
        if (spNpc) spNpc.bond = clamp(spNpc.bond + 12, -100, 100);
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+12 bond', tone: 'pos' });
        return `Sat beside the bed till sunrise, even without enough paper for inpatient treatment.`;
      }
      if (spNpc) {
        spNpc.bond = clamp(spNpc.bond - 20, -100, 100);
        if (spNpc.spiral) spNpc.spiral.severity = 3;
      }
      deltas.push({ label: '-20 bond', tone: 'neg' });
      return 'Kept your phone on silent and let county intake handle it alone.';

    case 'evt_spiral_raid':
      if (choiceId === 'intervene') {
        p.stress = clamp(p.stress + 8, 0, 100);
        if (spNpc?.spiral) {
          if (spNpc.spiral.severity > 1 && rng() < 0.6) {
            spNpc.spiral.severity = (spNpc.spiral.severity - 1) as 1 | 2 | 3;
          }
          spNpc.bond = clamp(spNpc.bond + 6, -100, 100);
        }
        deltas.push({ label: 'cash kept', tone: 'pos' }, { label: '+8 stress', tone: 'neutral' });
        return 'Sat on the hallway floor and wouldn’t move until they handed every folded bill back.';
      }
      if (choiceId === 'slide') {
        const lost = Math.max(0, Math.min(Math.max(0, p.cash), 65));
        p.cash -= lost;
        if (spNpc?.spiral) {
          spNpc.spiral.enabledCount = (spNpc.spiral.enabledCount ?? 0) + 1;
          if (spNpc.spiral.severity < 3 && rng() < 0.45) spNpc.spiral.severity = (spNpc.spiral.severity + 1) as 1 | 2 | 3;
        }
        deltas.push({ label: `-$${lost}`, tone: 'neg' });
        return `Watched them slip out the door with $${lost}—knowing tomorrow won't look any cleaner.`;
      }
      if (spNpc) {
        spNpc.cutOff = true;
        spNpc.bond = clamp(spNpc.bond - 30, -100, 100);
      }
      deltas.push({ label: 'cut ties', tone: 'neg' });
      return 'Changed the lock code before sundown and cut off access completely.';

    default:
      return null;
  }
}

/* ============================================================================
   4. ESCALATING RIVAL RETALIATION ("OPPS DON'T ONLY LOOK FOR YOU")
   ============================================================================ */

export function tickEscalatingRetaliationMonthly(
  state: GameState,
  rng: () => number,
  addFeed: FeedAddFn,
  addBanner: BannerAddFn
): void {
  const p = state.player;
  if (p.dead) return;
  const pGang = p.gangId ? state.gangs.find((g) => g.id === p.gangId) : null;
  const gangsOn = (state.settings?.enabledPlugins?.gangs ?? true) !== false;
  const activeSectorKey = isRegionActive(state) ? getActiveSectorKey(state) : undefined;

  const beefGangs = !gangsOn
    ? []
    : pGang
      ? state.gangs.filter((g) => {
          if (!g.isActive || g.id === pGang.id) return false;
          const st = getPairTreaty(pGang, g.id).status;
          return st === 'beef';
        })
      : state.gangs.filter((g) => g.isActive && g.grudge === 'beef');
  const bloodGangs = !gangsOn
    ? []
    : pGang
      ? state.gangs.filter((g) => {
          if (!g.isActive || g.id === pGang.id) return false;
          const st = getPairTreaty(pGang, g.id).status;
          return st === 'blood';
        })
      : state.gangs.filter((g) => g.isActive && (g.grudge === 'blood' || (g.relation ?? 0) <= -45));

  const beefNpcs = state.npcs.filter(
    (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.grudge === 'beef'
  );
  const bloodNpcs = state.npcs.filter(
    (n) => n.alive && !n.inPrison && isNpcInActiveSector(state, n) && n.grudge === 'blood'
  );

  const hasBeef = beefGangs.length > 0 || beefNpcs.length > 0;
  const hasBlood = bloodGangs.length > 0 || bloodNpcs.length > 0;
  if (!hasBeef && !hasBlood) return;

  const homeTile = state.tiles.find((t) => t.id === p.homeTileId);
  const homeZone = homeTile?.zone ?? p.primaryHomeInfo?.zone;
  const homeSuburbsMod = homeZone === 'suburbs' ? 0.55 : homeZone === 'hood' || homeZone === 'projects' ? 1.15 : 1;
  const homeProp = p.homeTileId
    ? state.properties.find((pr) => pr.tileId === p.homeTileId && isRecordInActiveSector(state, pr.sectorKey))
    : undefined;
  const homeFortified = (homeProp?.fortifiedTurns ?? 0) > 0;

  // A. BEEF / BLOOD TIER: Vandalism against parked car & unfortified properties in the active city
  const vandalismChance = clamp(
    (beefGangs.length * 0.1 + beefNpcs.length * 0.08 + bloodGangs.length * 0.06) * homeSuburbsMod,
    0,
    0.42
  );
  if (rng() < vandalismChance) {
    const oppPool = [
      ...beefNpcs.map((n) => n.name),
      ...beefGangs.map((g) => g.name),
      ...bloodNpcs.map((n) => n.name),
      ...bloodGangs.map((g) => g.name),
    ];
    const oppName = oppPool.length > 0 ? pick(oppPool, rng) : 'Opps';
    const cars = p.vehicles.filter((v) => !v.impounded && v.condition > 15);
    const props = state.properties.filter(
      (pr) => isRecordInActiveSector(state, pr.sectorKey) && (pr.damagedMonths ?? 0) <= 0
    );

    if (cars.length > 0 && (props.length === 0 || rng() < 0.52)) {
      const car = pick(cars, rng);
      const dmg = 18 + Math.floor(rng() * 16);
      car.condition = clamp(car.condition - dmg, 5, 100);
      car.vandalized = true;
      p.stress = clamp(p.stress + 8, 0, 100);
      addFeed({
        category: 'conflict',
        sectorKey: activeSectorKey,
        location: homeTile?.label ?? `${state.city.name} Curbside`,
        title: `Opps Trashed Your ${car.name}`,
        body: `Found busted windshield glass and slashed rubber on your ${car.name}—${oppName} left a tag on the hood.`,
        deltas: [{ label: `-${dmg}% car cond`, tone: 'neg' }, { label: '+8 stress', tone: 'neutral' }],
      });
    } else if (props.length > 0) {
      const targetProp = pick(props, rng);
      if ((targetProp.fortifiedTurns ?? 0) > 0) {
        addFeed({
          category: 'conflict',
          sectorKey: activeSectorKey,
          location: targetProp.label,
          title: `Security Stopped Vandals at ${targetProp.label}`,
          body: `Crews tied to ${oppName} tried tagging and smashing locks overnight, but your reinforced cameras ran them off.`,
          deltas: [{ label: 'fortified held', tone: 'pos' }],
        });
      } else {
        targetProp.damagedMonths = 2;
        targetProp.damageReason = `Vandalized by ${oppName}`;
        p.stress = clamp(p.stress + 10, 0, 100);
        addBanner({ title: 'Property Vandalized', detail: `${targetProp.label} hit by ${oppName} (rent paused).`, tone: 'brick' });
        addFeed({
          category: 'conflict',
          sectorKey: activeSectorKey,
          location: targetProp.label,
          title: `Opps Brick-Tagged ${targetProp.label}`,
          body: `${oppName} shattered front glass and spray-painted warnings across ${targetProp.label}. Fortify or repair in Assets to restore rent.`,
          deltas: [{ label: 'rent paused', tone: 'neg' }, { label: '+10 stress', tone: 'heat' }],
        });
      }
    }
  }

  // B. BLOOD WAR TIER: Loved ones / partners / 15+ relatives in this city pressed & harmed on the block
  if (!hasBlood) return;
  const pressChance = clamp(
    (bloodGangs.length * 0.14 + bloodNpcs.length * 0.12) * homeSuburbsMod * (homeFortified ? 0.65 : 1),
    0.08,
    0.44
  );
  if (rng() >= pressChance) return;

  // Strictly protect kids under 15 and only target NPCs physically present in the active city
  const vulnerableCircle = state.npcs.filter(
    (n) =>
      n.alive &&
      !n.inPrison &&
      !n.cutOff &&
      n.age >= 15 &&
      isNpcInActiveSector(state, n) &&
      (n.group === 'family' || n.group === 'partner' || n.group === 'homie' || n.group === 'crew') &&
      n.grudge !== 'blood'
  );
  if (vulnerableCircle.length === 0) return;

  const victim = pick(vulnerableCircle, rng);
  const attackerLabel =
    bloodNpcs.length > 0 && (bloodGangs.length === 0 || rng() < 0.5)
      ? pick(bloodNpcs, rng).name
      : `${pick(bloodGangs, rng).name} shooters`;
  const dmg = 18 + Math.floor(rng() * 17);
  const nearDeath = victim.hp <= 22 && victim.lastPressedTurn !== undefined && state.turn - victim.lastPressedTurn <= 4;

  if (nearDeath && rng() < 0.28) {
    killNpc(
      state,
      victim,
      {
        cause: `Killed in escalating blood war retaliation (${attackerLabel}).`,
        title: `Blood War Tragedy: ${victim.name}`,
        body: `Caught unguarded on the avenue—${attackerLabel} sent a brutal message that never should have reached ${victim.name}.`,
        category: 'conflict',
        deltaLabel: 'blood war hit',
        deltaTone: 'neg',
      },
      addFeed,
      addBanner
    );
    p.stress = clamp(p.stress + 24, 0, 100);
    return;
  }

  victim.hp = clamp(victim.hp - dmg, 6, 100);
  victim.bruises = Math.min(3, victim.bruises + 2);
  if (victim.hp < 50 && victim.scars < 3) victim.scars += 1;
  victim.lastPressedTurn = state.turn;
  shiftNpcStats(victim, { stress: 28, mood: -26, forceTrack: true });
  victim.history.unshift({
    turn: state.turn,
    date: `${state.month}/${state.timeline_year}`,
    note: `Pressed and jumped by ${attackerLabel} over your blood war.`,
  });
  p.stress = clamp(p.stress + 14, 0, 100);

  if (rng() < 0.35 && (victim.group === 'family' || victim.group === 'partner')) {
    victim.bond = clamp(victim.bond - 8, -100, 100);
  }

  addBanner({
    title: `${victim.name} Pressed by Opps!`,
    detail: `${attackerLabel} caught them unguarded.`,
    tone: 'brick',
  });
  addFeed({
    category: 'conflict',
    sectorKey: activeSectorKey,
    location: state.city.name,
    title: `Opps Pressed ${victim.name} on the Block`,
    body: `${attackerLabel} boxed ${victim.name} near the corner store—left them battered (${victim.hp} HP). Check People for clinic care or end the war.`,
    speakerName: victim.name,
    speakerId: victim.id,
    deltas: [{ label: `-${dmg} npc hp`, tone: 'neg' }, { label: '+14 stress', tone: 'heat' }],
  });
}

function createLocalRng(state: GameState, salt: number): () => number {
  let s = (state.city.seed + state.turn * 97 + Math.floor(Math.random() * 997) + salt) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
