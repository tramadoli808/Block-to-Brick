import { defaultSkills } from './lifeSim';
import { getNightlifeFrontMetrics } from './addictionAndNightlife';
import { getActiveBoat, getActiveSectorKey, getSectorCommodityQuote, isRegionActive, isWaterSector, REGION_COMMODITIES, REGION_SLOTS } from './region';
import { canUseTurnAction, clamp, cloneGameState, recordTurnAction, uid } from './utils';
import type {
  GameState,
  MonthlyLead,
  PropertyRecord,
  RegionSector,
  RegionSectorKey,
  RegionSectorKind,
  Tile,
} from './types';

/* ============================================================================
   1. STRICT PHYSICAL PRESENCE & ROUTE RISK HELPERS
   ============================================================================ */

export function isPlayerAtTile(
  state: GameState,
  tile: Pick<Tile, 'col' | 'row'> | null | undefined
): boolean {
  if (!tile) return false;
  return state.player.tileCol === tile.col && state.player.tileRow === tile.row;
}

export interface RouteRiskSummary {
  steps: number;
  level: 'SAFE' | 'TURF' | 'HOT';
  rivalGangTags: string[];
  revealGangs: boolean;
  hasRailShortcut: boolean;
  destStop: { tileId: string; col: number; row: number; label: string } | null;
  playerNearStop: boolean;
}

export function getRailStopsList(state: GameState): Array<{ tileId: string; col: number; row: number; label: string }> {
  const stops = state.city.railLine?.stops ?? [];
  if (stops.length > 0) {
    return stops.map((s) => ({ tileId: s.tileId, col: s.col, row: s.row, label: s.label }));
  }
  return state.pois
    .filter((p) => p.poiType === 'transit_hub' || p.poiType === 'rail_stop')
    .map((p) => ({ tileId: p.tileId, col: p.col, row: p.row, label: p.label }));
}

export function estimateRouteRisk(
  state: GameState,
  targetCol: number,
  targetRow: number
): RouteRiskSummary {
  const pc = state.player.tileCol;
  const pr = state.player.tileRow;
  const steps = Math.abs(targetCol - pc) + Math.abs(targetRow - pr);
  const gridSize = state.city.gridSize || 24;
  const byCoord = new Map<string, Tile>();
  for (const t of state.tiles) byCoord.set(`${t.col},${t.row}`, t);

  const rivalTags = new Set<string>();
  let hostileHits = 0;
  let c = pc;
  let r = pr;
  let guard = 0;
  while ((c !== targetCol || r !== targetRow) && guard < gridSize * 2) {
    guard++;
    if (c !== targetCol) c += c < targetCol ? 1 : -1;
    else if (r !== targetRow) r += r < targetRow ? 1 : -1;
    const t = byCoord.get(`${c},${r}`);
    if (!t) continue;
    const owner = t.turfOwnerId ?? t.gangId;
    if (owner && owner !== state.player.gangId) {
      hostileHits++;
      const g = state.gangs.find((x) => x.id === owner);
      if (g) rivalTags.add(g.tag);
    }
  }

  const streetSkill = state.player.skills?.street ?? 0;
  const revealGangs = streetSkill >= 20;
  const level: RouteRiskSummary['level'] =
    hostileHits >= 4 || (hostileHits >= 2 && state.city.policeSweepActive)
      ? 'HOT'
      : hostileHits >= 1
        ? 'TURF'
        : 'SAFE';

  const stops = getRailStopsList(state);
  let playerNearStop = false;
  let destStop: RouteRiskSummary['destStop'] = null;
  let bestDestDist = Infinity;

  for (const st of stops) {
    const dp = Math.abs(st.col - pc) + Math.abs(st.row - pr);
    if (dp <= 2) playerNearStop = true;
    const dd = Math.abs(st.col - targetCol) + Math.abs(st.row - targetRow);
    if (dd < bestDestDist) {
      bestDestDist = dd;
      destStop = st;
    }
  }

  const hasRailShortcut =
    Boolean(destStop) &&
    stops.length >= 2 &&
    bestDestDist <= 5 &&
    steps >= 5 &&
    (Math.abs((destStop!.col ?? 0) - pc) + Math.abs((destStop!.row ?? 0) - pr) > 2);

  return {
    steps,
    level,
    rivalGangTags: Array.from(rivalTags).slice(0, 3),
    revealGangs,
    hasRailShortcut,
    destStop: hasRailShortcut ? destStop : null,
    playerNearStop,
  };
}

/* ============================================================================
   2. LOCAL SATURATION (DIMINISHING RETURNS) & SECTOR-EXCLUSIVE UNLOCKS
   ============================================================================ */

export function getSectorSaturation(state: GameState, sectorKey?: RegionSectorKey): number {
  const key = sectorKey ?? getActiveSectorKey(state);
  if (state.region?.sectors[key]) {
    return clamp(Math.round(state.region.sectors[key].saturation ?? 0), 0, 100);
  }
  return clamp(Math.round((state.city as { saturation?: number }).saturation ?? 0), 0, 100);
}

export function getSaturationMultiplier(saturation: number): number {
  const s = clamp(saturation, 0, 100);
  if (s <= 20) return 1;
  // Smooth drop from 1.0 at 20 saturation down to 0.68 at 100 saturation
  const ratio = (s - 20) / 80;
  return Number((1 - ratio * 0.32).toFixed(2));
}

export function getSaturationLabel(saturation: number): { label: string; pct: number; tone: 'fresh' | 'warm' | 'sat' } {
  const pct = Math.round(getSaturationMultiplier(saturation) * 100);
  if (saturation >= 60) return { label: 'Saturated', pct, tone: 'sat' };
  if (saturation >= 25) return { label: 'Warm', pct, tone: 'warm' };
  return { label: 'Fresh', pct, tone: 'fresh' };
}

export function bumpSectorSaturation(state: GameState, amount: number, sectorKey?: RegionSectorKey): void {
  const key = sectorKey ?? getActiveSectorKey(state);
  if (state.region?.sectors[key]) {
    state.region.sectors[key].saturation = clamp(
      Math.round((state.region.sectors[key].saturation ?? 0) + amount),
      0,
      100
    );
  }
}

export function tickSaturationMonthly(state: GameState): void {
  if (!state.region) return;
  const activeKey = state.region.activeSectorKey;
  for (const slot of REGION_SLOTS) {
    const sec = state.region.sectors[slot.key];
    if (!sec || isWaterSector(sec)) continue;
    const cur = sec.saturation ?? 0;
    if (cur <= 0) continue;
    const decay = slot.key === activeKey ? 4 : sec.kind === 'town' ? 18 : 14;
    sec.saturation = clamp(cur - decay, 0, 100);
  }
}

export interface SectorUnlockInfo {
  kind: RegionSectorKind;
  badge: string;
  perks: string[];
  stashDiscountPct: number;
  chopBonusPct: number;
  heatCoolBonus: number;
}

export function getSectorUnlockInfo(kind: RegionSectorKind): SectorUnlockInfo {
  if (kind === 'town') {
    return {
      kind,
      badge: 'County Turf',
      perks: [
        '18% cheaper wholesale stash & cartons',
        'Faster heat cooldown & quiet safehouses',
        '+15% chop payouts on hot cars',
      ],
      stashDiscountPct: 18,
      chopBonusPct: 15,
      heatCoolBonus: 6,
    };
  }
  if (kind === 'city') {
    return {
      kind,
      badge: 'Metro Hub',
      perks: [
        'Record Label Studio Deals (passive royalties)',
        'High-ceiling fences & luxury buyer margins',
        'Satellite crew expansion hooks',
      ],
      stashDiscountPct: 0,
      chopBonusPct: 0,
      heatCoolBonus: 0,
    };
  }
  return {
    kind,
    badge: 'Open Water',
    perks: ['Smuggling routes, offshore drops & salvage'],
    stashDiscountPct: 0,
    chopBonusPct: 0,
    heatCoolBonus: 4,
  };
}

export function getActiveSectorKind(state: GameState): RegionSectorKind {
  if (!state.region) return 'city';
  return state.region.sectors[state.region.activeSectorKey]?.kind ?? 'city';
}

/* ============================================================================
   3. FRONT PROPERTY ON-BLOCK WASH & CITY LABEL DEAL
   ============================================================================ */

export function getFrontWashCap(state: GameState): number {
  const biz = state.player.skills?.business ?? 8;
  return clamp(Math.round(180 + biz * 6), 180, 750);
}

export function washAtFrontProperty(
  prev: GameState,
  tileId: string
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const activeKey = getActiveSectorKey(prev);
  const pr: PropertyRecord | undefined = prev.properties.find(
    (x) => x.tileId === tileId && (x.sectorKey ?? 'C') === activeKey
  );
  if (!pr || !pr.isFront) return { state: prev, ok: false, msg: 'No active Business Front on this block.' };
  if (pr.lastWashTurn === prev.turn) {
    return { state: prev, ok: false, msg: 'Front register already washed cash this month.' };
  }
  const tile = prev.tiles.find((t) => t.id === tileId);
  if (!isPlayerAtTile(prev, tile)) {
    return { state: prev, ok: false, msg: 'Go to this Front block first to run the register.' };
  }
  const nl = getNightlifeFrontMetrics(prev, pr, tile);
  const isNightlifeFront = nl.frontType === 'strip_club' || nl.frontType === 'nightclub';
  const cap = isNightlifeFront ? nl.washCap : getFrontWashCap(prev);
  const amount = Math.min(prev.player.cash, cap);
  if (amount <= 0) return { state: prev, ok: false, msg: 'No street cash on hand to wash.' };

  const next = cloneGameState(prev);
  const nPr = next.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === activeKey)!;
  nPr.lastWashTurn = next.turn;
  if (isNightlifeFront) {
    nPr.frontType = nl.frontType;
    const riskAdd = Math.max(3, Math.round((nl.washRatePct - 10) * 0.35 * (nl.bouncer ? 0.78 : 1)));
    nPr.viceAuditRisk = clamp((nPr.viceAuditRisk ?? 0) + riskAdd, 0, 100);
  }
  next.player.cash -= amount;
  next.player.bank += amount;
  const heatDrop = Math.min(12, Math.max(3, Math.round(amount / (isNightlifeFront ? 65 : 45))));
  next.player.heat = clamp(next.player.heat - heatDrop, 0, 100);
  if (!next.player.skills) next.player.skills = defaultSkills();
  next.player.skills.business = clamp((next.player.skills.business ?? 8) + 1, 0, 100);
  claimMatchingLeads(next, 'front_wash', tileId);
  next.feed.unshift({
    id: uid('fw'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: isRegionActive(next) ? activeKey : undefined,
    location: nPr.label,
    title: `Washed $${amount} at ${nPr.label}`,
    body: `Ran clean receipts through your front register with 0% fee and dropped local suspicion.`,
    deltas: [
      { label: `+$${amount} bank`, tone: 'pos' },
      { label: `-${heatDrop} heat`, tone: 'pos' },
      { label: '+1 biz', tone: 'blue' },
    ],
  });
  return { state: next, ok: true, msg: `Washed $${amount} clean into bank (-${heatDrop} heat).` };
}

export function signCityLabelDeal(
  prev: GameState
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot sign label deals from County.' };
  if (prev.player.labelDealActive || prev.player.musicLabel) {
    return { state: prev, ok: false, msg: 'Distribution deal already active.' };
  }
  if (getActiveSectorKind(prev) !== 'city') {
    return { state: prev, ok: false, msg: 'Major Label Deals are only available in full City hubs.' };
  }
  const musicSkill = prev.player.skills?.music ?? 0;
  const releases = prev.player.musicReleases?.length ?? 0;
  if (musicSkill < 25 && releases < 1) {
    return { state: prev, ok: false, msg: 'Need Music Lv 25 or 1 dropped release first.' };
  }
  const next = cloneGameState(prev);
  const advance = Math.round(350 + musicSkill * 8 + releases * 140);
  next.player.labelDealActive = true;
  next.player.labelDealAdvanceTurn = next.turn;
  next.player.musicLabel = {
    labelId: 'metro_major',
    labelName: 'Metro Gold Label Group',
    tier: 3,
    advanceTotal: advance,
    advanceRemaining: 0,
    royaltyPct: 90,
    promoBoostPct: 60,
    releasesRequired: 3,
    releasesDelivered: 0,
    signedTurn: next.turn,
    expiryTurn: next.turn + 20,
  };
  next.player.bank += advance;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  next.player.clout += 18;
  next.banners.unshift({
    id: uid('bn_lbl'),
    title: 'Label Deal Signed',
    detail: `$${advance} advance + ongoing monthly royalties`,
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
    title: `Signed Metro Distribution Deal`,
    body: `Inked a city distribution agreement in ${next.city.name}. Banked $${advance} advance; every release now earns stronger royalties.`,
    deltas: [{ label: `+$${advance} bank`, tone: 'gold' }, { label: '+18 clout', tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Signed Label Deal! +$${advance} advance deposited.` };
}

/* ============================================================================
   4. "THIS MONTH'S LEADS" — CONTEXTUAL ON-MAP HOOKS
   ============================================================================ */

export function generateMonthlyLeads(state: GameState, rng: () => number): MonthlyLead[] {
  if (state.prison || state.player.dead) return [];
  const leads: MonthlyLead[] = [];
  const activeKey = getActiveSectorKey(state);
  const regionOn = isRegionActive(state) && Boolean(state.region);
  const usedKinds = new Set<string>();
  const usedTiles = new Set<string>();

  const findPoi = (match: (t: Tile) => boolean): Tile | undefined =>
    state.tiles.find((t) => t.isWalkable && !t.isWater && match(t));

  // Lead A: Hot Car reminder -> pins Auto Shop
  const hotVeh = state.player.vehicles.find((v) => v.hot && !v.impounded);
  if (hotVeh && leads.length < 3) {
    const shop = findPoi((t) => t.landmark === 'autoshop');
    if (shop) {
      leads.push({
        id: uid('lead'),
        kind: 'hot_car',
        title: `Hot Plate: ${hotVeh.name}`,
        subtext: `Re-plate or chop before a border stop flags you.`,
        rewardHint: 'Clear heat / Chop $',
        sectorKey: activeKey,
        tileId: shop.id,
        col: shop.col,
        row: shop.row,
        expiresTurn: state.turn,
      });
      usedKinds.add('hot_car');
      usedTiles.add(shop.id);
    }
  }

  // Lead B: Crisis Arbitrage across neighboring sector (highest pull to travel!)
  if (regionOn && state.region && leads.length < 3) {
    const crisisNeighbors = REGION_SLOTS
      .map((sl) => state.region!.sectors[sl.key])
      .filter((s): s is RegionSector => Boolean(s && s.key !== activeKey && !isWaterSector(s) && (s.crisisHint || s.policeSweepActive)));
    if (crisisNeighbors.length > 0) {
      const targetSec = crisisNeighbors[Math.floor(rng() * crisisNeighbors.length)];
      let bestCommodity = REGION_COMMODITIES[0];
      let bestRatio = 0;
      for (const c of REGION_COMMODITIES) {
        const localQ = getSectorCommodityQuote(state, activeKey, c.id);
        const destQ = getSectorCommodityQuote(state, targetSec.key, c.id);
        const ratio = destQ.sellPrice / Math.max(1, localQ.buyPrice);
        if (ratio > bestRatio) {
          bestRatio = ratio;
          bestCommodity = c;
        }
      }
      if (bestRatio >= 1.25) {
        const tag = targetSec.crisisHint ? targetSec.crisisHint.toUpperCase() : 'SWEEP';
        leads.push({
          id: uid('lead'),
          kind: 'crisis_arb',
          title: `${targetSec.name} ${tag}: ${bestCommodity.shortName}`,
          subtext: `Broker paying ${bestRatio.toFixed(1)}× local buy price right now.`,
          rewardHint: `${bestRatio.toFixed(1)}× spread`,
          sectorKey: targetSec.key,
          commodityId: bestCommodity.id,
          multiplier: Number(bestRatio.toFixed(2)),
          expiresTurn: state.turn,
        });
        usedKinds.add('crisis_arb');
      }
    }
  }

  // Lead C: Local Saturation / Heat Relief pull toward a quiet Town neighbor
  if (regionOn && state.region && leads.length < 3 && !usedKinds.has('crisis_arb')) {
    const sat = getSectorSaturation(state, activeKey);
    if (state.player.heat >= 45 || sat >= 38) {
      const coolTown = REGION_SLOTS
        .map((sl) => state.region!.sectors[sl.key])
        .find((s) => s && s.key !== activeKey && s.kind === 'town' && (s.playerHeat ?? 0) < 30);
      if (coolTown) {
        leads.push({
          id: uid('lead'),
          kind: 'heat_cool',
          title: `Cool Off in ${coolTown.name}`,
          subtext: `Fresh county market · 18% cheaper wholesale & fast heat drop.`,
          rewardHint: '100% Fresh',
          sectorKey: coolTown.key,
          expiresTurn: state.turn,
        });
        usedKinds.add('heat_cool');
      }
    }
  }

  // Lead D: Front business wash opportunity
  const readyFront = state.properties.find(
    (pr) => pr.isFront && (pr.sectorKey ?? 'C') === activeKey && pr.lastWashTurn !== state.turn
  );
  if (readyFront && state.player.cash >= 100 && leads.length < 3) {
    const ft = findPoi((t) => t.id === readyFront.tileId);
    if (ft && !usedTiles.has(ft.id)) {
      leads.push({
        id: uid('lead'),
        kind: 'front_wash',
        title: `Front Wash: ${readyFront.label}`,
        subtext: `Clean up to $${getFrontWashCap(state)} street cash with 0% fee.`,
        rewardHint: '0% fee + -heat',
        sectorKey: activeKey,
        tileId: ft.id,
        col: ft.col,
        row: ft.row,
        expiresTurn: state.turn,
      });
      usedKinds.add('front_wash');
      usedTiles.add(ft.id);
    }
  }

  // Lead E: Harbor / Dock smuggling drop when dock exists
  const dockTile = findPoi((t) => t.poiType === 'dock' || t.landmark === 'dock');
  if (dockTile && regionOn && leads.length < 3 && !usedTiles.has(dockTile.id) && (getActiveBoat(state) || rng() < 0.45)) {
    const hasBoat = Boolean(getActiveBoat(state));
    leads.push({
      id: uid('lead'),
      kind: 'dock_drop',
      title: hasBoat ? 'Harbor Salvage Run' : 'Pier Cargo Lead',
      subtext: hasBoat ? 'Take your boat out to scoop drifted salvage.' : 'Visit the dock to check harbor contracts & boats.',
      rewardHint: hasBoat ? '+$180–$320' : 'Unlock Sea',
      sectorKey: activeKey,
      tileId: dockTile.id,
      col: dockTile.col,
      row: dockTile.row,
      expiresTurn: state.turn,
    });
    usedKinds.add('dock_drop');
    usedTiles.add(dockTile.id);
  }

  // Lead F: Street Cypher Night (nudges Music skill / Park usage)
  if (leads.length < 3 && ((state.player.skills?.music ?? 0) < 40 || rng() < 0.35)) {
    const spot = findPoi((t) => (t.landmark === 'park' || t.landmark === 'court' || t.landmark === 'studio') && !usedTiles.has(t.id));
    if (spot) {
      leads.push({
        id: uid('lead'),
        kind: 'cypher_night',
        title: `Cypher Night at ${spot.label}`,
        subtext: `Step onto the block for free clout, Music XP, and bonus tips.`,
        rewardHint: '+Clout +Music',
        sectorKey: activeKey,
        tileId: spot.id,
        col: spot.col,
        row: spot.row,
        expiresTurn: state.turn,
      });
      usedKinds.add('cypher_night');
      usedTiles.add(spot.id);
    }
  }

  // Lead G: Guaranteed live local Block Bonus (always gives a fun on-map pickup!)
  if (leads.length < 3) {
    const walkable = state.tiles.filter(
      (t) =>
        t.isWalkable &&
        !t.isWater &&
        !t.isRoad &&
        !usedTiles.has(t.id) &&
        (t.col !== state.player.tileCol || t.row !== state.player.tileRow)
    );
    if (walkable.length > 0) {
      const targetTile = walkable[Math.floor(rng() * walkable.length)];
      const hooks = [
        { title: 'Abandoned Evidence Drop', sub: 'Unmarked duffel left behind a dumpster.', reward: '+$140–$260' },
        { title: 'Flash Street Dice Game', sub: 'High-energy corner rolling hot cash.', reward: '+$120 / +Clout' },
        { title: 'Undercut Runner Surplus', sub: 'Grab discounted street stock before rival scouts.', reward: '+$160 value' },
      ];
      const h = hooks[Math.floor(rng() * hooks.length)];
      leads.push({
        id: uid('lead'),
        kind: 'block_bonus',
        title: h.title,
        subtext: `${targetTile.label}: ${h.sub}`,
        rewardHint: h.reward,
        sectorKey: activeKey,
        tileId: targetTile.id,
        col: targetTile.col,
        row: targetTile.row,
        expiresTurn: state.turn,
      });
    }
  }

  return leads.slice(0, 3);
}

export function claimMatchingLeads(state: GameState, kind: MonthlyLead['kind'], tileId?: string): number {
  if (!state.monthlyLeads || state.monthlyLeads.length === 0) return 0;
  let claimed = 0;
  for (const lead of state.monthlyLeads) {
    if (lead.claimed) continue;
    if (lead.kind === kind && (!tileId || !lead.tileId || lead.tileId === tileId)) {
      lead.claimed = true;
      claimed++;
    }
  }
  return claimed;
}

export function claimBlockLead(
  prev: GameState,
  leadId: string
): { state: GameState; ok: boolean; msg: string } {
  const lead = (prev.monthlyLeads ?? []).find((l) => l.id === leadId && !l.claimed);
  if (!lead) return { state: prev, ok: false, msg: 'Lead expired or already claimed.' };
  if (lead.sectorKey !== getActiveSectorKey(prev)) {
    return { state: prev, ok: false, msg: 'Travel to that sector to pursue this lead.' };
  }
  if (!lead.tileId) return { state: prev, ok: false, msg: 'No target block assigned.' };
  const tile = prev.tiles.find((t) => t.id === lead.tileId);
  if (!isPlayerAtTile(prev, tile)) {
    return { state: prev, ok: false, msg: 'Step onto the marked block first.' };
  }
  if (!canUseTurnAction(prev, `lead:${lead.id}`, 1)) {
    return { state: prev, ok: false, msg: 'Already claimed this lead.' };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, `lead:${lead.id}`);
  const nl = (next.monthlyLeads ?? []).find((l) => l.id === lead.id);
  if (nl) nl.claimed = true;

  let payout = 0;
  let msg = '';
  if (lead.kind === 'block_bonus') {
    payout = 135 + ((next.city.seed + next.turn * 37) % 145);
    next.player.cash += payout;
    next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
    next.player.clout += 6;
    next.player.heat = clamp(next.player.heat + 4, 0, 100);
    msg = `Claimed ${lead.title}: +$${payout}, +6 clout.`;
  } else if (lead.kind === 'dock_drop') {
    const hasBoat = Boolean(getActiveBoat(next));
    payout = hasBoat ? 220 + ((next.city.seed + next.turn * 29) % 110) : 95;
    next.player.cash += payout;
    next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
    msg = hasBoat
      ? `Salvaged offshore crates: +$${payout}.`
      : `Loaded quick pier crate: +$${payout}. Own a boat for bigger runs.`;
  } else if (lead.kind === 'cypher_night') {
    if (!next.player.skills) next.player.skills = defaultSkills();
    next.player.skills.music = clamp((next.player.skills.music ?? 8) + 4, 0, 100);
    next.player.clout += 12;
    payout = 45;
    next.player.cash += payout;
    msg = `Killed the cypher: +4 Music, +12 clout, +$45 tips.`;
  } else {
    msg = `Checked in on ${lead.title}.`;
  }

  next.feed.unshift({
    id: uid('ld'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
    location: tile?.label ?? next.city.name,
    title: `Lead Claimed: ${lead.title}`,
    body: msg,
    deltas: [
      ...(payout > 0 ? [{ label: `+$${payout}`, tone: 'gold' as const }] : []),
      ...(lead.kind === 'cypher_night' ? [{ label: '+4 music', tone: 'blue' as const }] : []),
    ],
  });
  return { state: next, ok: true, msg };
}
