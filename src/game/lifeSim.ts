import { getFallbackHomeTileId, isValidResidentialHomeTile } from './cityGenerator';
import { FULL_MONTHS, EDUCATION_ORDER, EDUCATION_PROGRAMS, SKILL_META, ZONE_LIVING_COST } from './data';
import type {
  EducationLevel,
  FeedEntry,
  GameState,
  HealthCondition,
  HealthConditionId,
  JobDef,
  MilestoneBanner,
  Npc,
  SkillKey,
} from './types';

import { getActiveSectorKey, isNpcInActiveSector, isRecordInActiveSector, isRegionActive } from './region';
import { computeEmpireOverhead, getLegalSpec } from './empire';
import { killNpc } from './mortality';
import { ensureHoodCultureFields } from './hoodCulture';
import { ensureAddictionState, tickNightlifeFrontsMonthly, tickPlayerAddiction } from './addictionAndNightlife';
import { nieceNephewRoleLabel, repairLineageState } from './lineage';
import {
  canUseTurnAction,
  clamp,
  cloneGameState,
  getZodiacSign,
  inferBirthMonthFromAge,
  normalizeBirthMonth,
  recordTurnAction,
  uid,
} from './utils';
import type { RegionSectorKey, Tile, ZoneType } from './types';

export type HousingStatus = NonNullable<GameState['player']['housingStatus']>;

export const MOTEL_MONTHLY_COST = 320;

const NON_RESIDENTIAL_POIS = new Set([
  'precinct',
  'courthouse',
  'bank',
  'clinic',
  'park',
  'court',
  'transit_hub',
  'dock',
  'factory',
  'warehouse',
  'strip_club',
  'nightclub',
]);

export function defaultSkills(): Record<SkillKey, number> {
  return { tech: 8, business: 8, music: 8, law: 5, street: 12 };
}

export function ensureLifeFields(state: GameState): void {
  const p = state.player;
  if (!p.education) p.education = 'none';
  if (!p.skills) p.skills = defaultSkills();
  if (p.enrolled === undefined) p.enrolled = null;
  if (!Array.isArray(p.criminalRecord)) p.criminalRecord = [];
  if (!Array.isArray(p.conditions)) p.conditions = [];
  ensureAddictionState(p);
  if (p.loanDebt === undefined) p.loanDebt = 0;
  if (p.debtMonths === undefined) p.debtMonths = 0;
  if (p.evictionStrikes === undefined) p.evictionStrikes = 0;
  if (p.rentedTileId === undefined) p.rentedTileId = null;
  if (p.rentedSectorKey === undefined) {
    p.rentedSectorKey = p.rentedTileId
      ? p.homeTileId === p.rentedTileId
        ? getActiveSectorKey(state)
        : 'C'
      : null;
  }
  if (p.homelessMonths === undefined) p.homelessMonths = 0;
  if (p.couchHostNpcId === undefined) p.couchHostNpcId = null;
  if (p.evictionHistory === undefined) p.evictionHistory = 0;
  const activeKey = getActiveSectorKey(state);
  const currentHomeTile = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
  if (
    currentHomeTile &&
    currentHomeTile.owner !== 'player' &&
    p.rentedTileId !== currentHomeTile.id &&
    !isValidResidentialHomeTile(currentHomeTile)
  ) {
    // Purge legacy bogus home entries (e.g. outskirt dirt strip from earlier region travel bug)
    currentHomeTile.isHome = false;
    p.homeTileId = '';
    if (p.sectorHomes?.[activeKey] === currentHomeTile.id) {
      const cleaned = { ...p.sectorHomes };
      delete cleaned[activeKey];
      p.sectorHomes = cleaned;
    }
  }
  for (const t of state.tiles) {
    const shouldBeHome = Boolean(p.homeTileId && t.id === p.homeTileId);
    if (t.isHome !== shouldBeHome) t.isHome = shouldBeHome;
  }
  if (!p.housingStatus) {
    const homeTile = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
    if (homeTile?.owner === 'player') p.housingStatus = 'owned';
    else if (p.rentedTileId && p.homeTileId === p.rentedTileId) p.housingStatus = 'leased';
    else if (homeTile) p.housingStatus = 'starter';
    else p.housingStatus = 'street';
  }
  if (p.cheatingCount === undefined) p.cheatingCount = 0;
  if (p.activeMission === undefined) p.activeMission = null;
  if (p.scannerActiveTurn === undefined) p.scannerActiveTurn = 0;
  if (p.nextPropDiscountPct === undefined) p.nextPropDiscountPct = 0;
  if (!p.sectorHomes) p.sectorHomes = {};
  if (!p.sectorLeases || typeof p.sectorLeases !== 'object') p.sectorLeases = {};
  if (p.securityDetailTier === undefined) p.securityDetailTier = 0;
  if (p.legalRetainerTier === undefined) p.legalRetainerTier = 0;
  if (p.penthouseLevel === undefined) p.penthouseLevel = 0;
  if (p.civicEndowment === undefined) p.civicEndowment = 0;
  if (p.retired === undefined) p.retired = false;
  if (p.retirementInfo === undefined) p.retirementInfo = null;
  if (p.jobPerformance === undefined) p.jobPerformance = 50;
  if (p.jobMovesCount === undefined) p.jobMovesCount = 0;
  if (p.musicToursCount === undefined) p.musicToursCount = 0;
  if (p.artistName === undefined) {
    p.artistName = p.nickname || p.name;
  }
  if (p.birthMonth === undefined || !Number.isFinite(p.birthMonth)) {
    p.birthMonth = inferBirthMonthFromAge(state.month ?? 1, p.ageMonths ?? 0);
  } else {
    p.birthMonth = normalizeBirthMonth(p.birthMonth);
  }
  state.npcs.forEach((n, idx) => {
    if (n.birthMonth === undefined || !Number.isFinite(n.birthMonth)) {
      n.birthMonth = ((Math.abs(state.city.seed ?? 1337) + idx * 7 + (n.name?.length ?? 0)) % 12) + 1;
    } else {
      n.birthMonth = normalizeBirthMonth(n.birthMonth);
    }
  });
  if (!p.musicLabel && p.labelDealActive) {
    p.musicLabel = {
      labelId: 'regional_syndicate',
      labelName: 'Metro Sound Collective',
      tier: 2,
      advanceTotal: 500,
      advanceRemaining: 0,
      royaltyPct: 70,
      promoBoostPct: 45,
      releasesRequired: 2,
      releasesDelivered: 0,
      signedTurn: p.labelDealAdvanceTurn ?? state.turn,
      expiryTurn: (p.labelDealAdvanceTurn ?? state.turn) + 18,
    };
  } else if (p.musicLabel === undefined) {
    p.musicLabel = null;
  }
  if (!p.boxerStats) {
    p.boxerStats = { wins: 0, losses: 0, kos: 0, beltRank: 'unranked', campReady: false };
  }
  if (!p.chefStats) {
    p.chefStats = {
      kitchenStars: 0,
      signatureDish: 'Blackened Ribeye & Grits',
      servicesRun: 0,
      cateringCount: 0,
      criticPassed: 0,
    };
  }
  if (p.rentedTileId && p.rentedSectorKey && !p.sectorLeases[p.rentedSectorKey]) {
    const rt = state.tiles.find((t) => t.id === p.rentedTileId);
    if (rt && isValidResidentialHomeTile(rt)) {
      p.sectorLeases[p.rentedSectorKey] = {
        tileId: rt.id,
        label: rt.label,
        zone: rt.zone,
        rent: rt.rent,
      };
    }
  }
  const validHome = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
  if (validHome && (p.housingStatus === 'owned' || p.housingStatus === 'leased' || p.housingStatus === 'starter')) {
    p.primaryHomeInfo = {
      sectorKey: activeKey,
      tileId: validHome.id,
      label: validHome.label,
      zone: validHome.zone,
      rent: validHome.rent,
    };
  } else if (p.primaryHomeInfo === undefined) {
    p.primaryHomeInfo = null;
  }
  if (!Array.isArray(p.boats)) p.boats = [];
  if (!p.cargoManifest || Array.isArray(p.cargoManifest)) p.cargoManifest = {};
  if (!Array.isArray(state.rackets)) state.rackets = [];
  if (!Array.isArray(state.pregnancies)) state.pregnancies = [];
  if (!Array.isArray(state.worldPregnancies)) state.worldPregnancies = [];
  if (state.city.chaosScore === undefined) state.city.chaosScore = 14;
  if (state.city.activeCrisis === undefined) state.city.activeCrisis = null;
  if (!state.settings.crisisFrequency) state.settings.crisisFrequency = 'standard';
  for (const pr of state.properties) {
    if (pr.fortifiedTurns === undefined) pr.fortifiedTurns = 0;
    if (pr.damagedMonths === undefined) pr.damagedMonths = 0;
  }
  ensureHoodCultureFields(state);
  repairLineageState(state);
}

export function meetsEducation(current: EducationLevel, req?: EducationLevel): boolean {
  if (!req || req === 'none') return true;
  return EDUCATION_ORDER.indexOf(current) >= EDUCATION_ORDER.indexOf(req);
}

export function checkJobEligibility(state: GameState, job: JobDef): { ok: boolean; reason?: string } {
  const p = state.player;
  if (p.wantedFugitive) return { ok: false, reason: 'Wanted fugitive' };
  if (p.heat > job.maxHeat) return { ok: false, reason: `Heat > ${job.maxHeat}` };
  if (p.clout < job.cloutReq) return { ok: false, reason: `Need ${job.cloutReq} clout` };
  if (job.cleanRecord && (p.criminalRecord?.length ?? 0) > 0) {
    return { ok: false, reason: 'Record must be expunged' };
  }
  if (!meetsEducation(p.education ?? 'none', job.reqEdu)) {
    const label = EDUCATION_PROGRAMS.find((e) => e.id === job.reqEdu)?.label ?? job.reqEdu;
    return { ok: false, reason: `Needs ${label}` };
  }
  if (job.genderPref && p.gender !== 'non-binary' && p.gender !== job.genderPref) {
    return { ok: false, reason: job.genderPref === 'man' ? 'Men / NB Revue Only' : 'Women / NB Stage Only' };
  }
  if (job.tileLandmark === 'strip_club' && p.ageYears < 21) {
    return { ok: false, reason: 'Must be 21+' };
  }
  if (job.reqSkill && (p.skills?.[job.reqSkill.key] ?? 0) < job.reqSkill.min) {
    const meta = SKILL_META.find((s) => s.key === job.reqSkill!.key);
    return { ok: false, reason: `${meta?.label ?? job.reqSkill.key} ${job.reqSkill.min}+` };
  }
  return { ok: true };
}

function hasAnySavedSectorHome(state: GameState): boolean {
  const p = state.player;
  if (p.primaryHomeInfo?.tileId) return true;
  if (p.sectorHomes && Object.values(p.sectorHomes).some((id) => Boolean(id))) return true;
  return false;
}

export function resolveHousingStatus(state: GameState): HousingStatus {
  const p = state.player;
  const homeTile = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
  if (homeTile?.owner === 'player') return 'owned';
  if (p.rentedTileId && p.homeTileId === p.rentedTileId && homeTile) return 'leased';
  if (homeTile) {
    if (p.housingStatus === 'leased') return 'leased';
    return 'starter';
  }
  const st = p.housingStatus;
  if (st === 'owned' && (state.properties.length > 0 || hasAnySavedSectorHome(state))) {
    return 'owned';
  }
  if (st === 'leased' && Boolean(p.rentedTileId)) {
    return 'leased';
  }
  if (st === 'starter' && (hasAnySavedSectorHome(state) || isRegionActive(state))) {
    return 'starter';
  }
  if (st === 'couch_surf' || st === 'car' || st === 'motel' || st === 'shelter' || st === 'street') {
    if (st === 'car' && !p.vehicles.some((v) => !v.impounded)) return 'street';
    return st;
  }
  return 'street';
}

export function hasPermanentHome(state: GameState): boolean {
  const st = resolveHousingStatus(state);
  return st === 'owned' || st === 'leased' || st === 'starter';
}

export function isUnhoused(state: GameState): boolean {
  const st = resolveHousingStatus(state);
  return st === 'street' || st === 'shelter' || st === 'car' || st === 'couch_surf';
}

export function getHousingLabel(state: GameState): string {
  const p = state.player;
  const st = resolveHousingStatus(state);
  const homeTile = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
  if (st === 'owned' || st === 'leased' || st === 'starter') {
    if (homeTile) return homeTile.label;
    if (st === 'owned') {
      const ownedHomeProp =
        state.properties.find((pr) => p.sectorHomes?.[pr.sectorKey ?? 'C'] === pr.tileId) ??
        state.properties[0];
      if (ownedHomeProp) {
        const secKey = ownedHomeProp.sectorKey ?? 'C';
        const secName = state.region?.sectors[secKey]?.name;
        return secName ? `${ownedHomeProp.label} (${secName})` : ownedHomeProp.label;
      }
    }
    if (p.primaryHomeInfo) {
      const secName = state.region?.sectors[p.primaryHomeInfo.sectorKey]?.name;
      return secName ? `${p.primaryHomeInfo.label} (${secName})` : p.primaryHomeInfo.label;
    }
    return 'Home (Other City)';
  }
  if (st === 'motel') return 'Budget Motel Room';
  if (st === 'shelter') return 'City Shelter';
  if (st === 'car') {
    const veh =
      p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) ??
      p.vehicles.find((v) => !v.impounded);
    return veh ? `Sleeping in ${veh.name}` : 'On the Streets';
  }
  if (st === 'couch_surf') {
    const host = p.couchHostNpcId ? state.npcs.find((n) => n.id === p.couchHostNpcId && n.alive) : undefined;
    return host ? `Crashing w/ ${host.name}` : 'Couch-Surfing';
  }
  return 'On the Streets';
}

export interface SectorHomeEntry {
  sectorKey: RegionSectorKey;
  cityName: string;
  tileId: string;
  label: string;
  zone: ZoneType;
  kind: 'owned' | 'leased' | 'starter';
  monthlyCost: number;
  isActive: boolean;
}

export function getSectorHomesList(state: GameState): SectorHomeEntry[] {
  const p = state.player;
  const activeKey = getActiveSectorKey(state);
  const homesMap = p.sectorHomes ?? {};
  const leasesMap = p.sectorLeases ?? {};
  const entries: SectorHomeEntry[] = [];

  for (const [rawKey, tileId] of Object.entries(homesMap)) {
    if (!tileId) continue;
    const secKey = rawKey as RegionSectorKey;
    const cityName = state.region?.sectors[secKey]?.name ?? (secKey === 'C' ? state.city.name : `Sector ${secKey}`);
    const ownedProp = state.properties.find((pr) => (pr.sectorKey ?? 'C') === secKey && pr.tileId === tileId);
    const lease = leasesMap[secKey];
    const activeTile = secKey === activeKey ? state.tiles.find((t) => t.id === tileId) : undefined;
    if (ownedProp) {
      const z = ownedProp.zone;
      entries.push({
        sectorKey: secKey,
        cityName,
        tileId,
        label: ownedProp.label,
        zone: z,
        kind: 'owned',
        monthlyCost: ZONE_LIVING_COST[z].propTax,
        isActive: secKey === activeKey,
      });
    } else if (lease && lease.tileId === tileId) {
      const z = lease.zone;
      entries.push({
        sectorKey: secKey,
        cityName,
        tileId,
        label: lease.label,
        zone: z,
        kind: 'leased',
        monthlyCost: ZONE_LIVING_COST[z].rent + Math.round(lease.rent * 0.45),
        isActive: secKey === activeKey,
      });
    } else if (activeTile && isValidResidentialHomeTile(activeTile)) {
      entries.push({
        sectorKey: secKey,
        cityName,
        tileId,
        label: activeTile.label,
        zone: activeTile.zone,
        kind: secKey === 'C' ? 'starter' : 'leased',
        monthlyCost: ZONE_LIVING_COST[activeTile.zone].rent,
        isActive: secKey === activeKey,
      });
    } else if (secKey === 'C' && p.primaryHomeInfo?.sectorKey === 'C' && p.primaryHomeInfo.tileId === tileId) {
      entries.push({
        sectorKey: secKey,
        cityName,
        tileId,
        label: p.primaryHomeInfo.label,
        zone: p.primaryHomeInfo.zone,
        kind: 'starter',
        monthlyCost: ZONE_LIVING_COST[p.primaryHomeInfo.zone].rent,
        isActive: secKey === activeKey,
      });
    }
  }
  return entries.sort((a, b) => (a.isActive === b.isActive ? a.cityName.localeCompare(b.cityName) : a.isActive ? -1 : 1));
}

export function getEligibleCouchHosts(state: GameState): Npc[] {
  return state.npcs
    .filter(
      (n) =>
        n.alive &&
        !n.inPrison &&
        !n.isChild &&
        isNpcInActiveSector(state, n) &&
        ((n.group === 'family' && n.bond >= 20) ||
          (n.group === 'partner' && n.bond >= 30) ||
          (n.bond >= 45 && n.grudge === 'none'))
    )
    .sort((a, b) => b.bond - a.bond);
}

export function getResidentialLeaseQuote(
  state: GameState,
  tile: Tile
): { ok: boolean; reason?: string; monthlyRent: number; deposit: number } {
  if (state.prison) return { ok: false, reason: 'Locked in county.', monthlyRent: 0, deposit: 0 };
  if (tile.isRoad || tile.isWater || !tile.isWalkable || tile.owner === 'player') {
    return { ok: false, reason: 'Cannot lease this tile.', monthlyRent: 0, deposit: 0 };
  }
  const activePoi = tile.poiType ?? tile.landmark;
  if (activePoi && NON_RESIDENTIAL_POIS.has(activePoi)) {
    return { ok: false, reason: 'Civic or industrial sites are not residential leases.', monthlyRent: 0, deposit: 0 };
  }
  if (!isValidResidentialHomeTile(tile)) {
    return { ok: false, reason: 'Open terrain and dirt strips cannot be leased as apartments.', monthlyRent: 0, deposit: 0 };
  }
  if (hasPermanentHome(state) && tile.id === state.player.homeTileId) {
    return { ok: false, reason: 'Already living here.', monthlyRent: 0, deposit: 0 };
  }
  const zoneBase = ZONE_LIVING_COST[tile.zone].rent;
  const addon = activePoi === 'home' ? 0 : Math.round(tile.rent * 0.45);
  const monthlyRent = zoneBase + addon;
  const baseDeposit = zoneBase + (activePoi === 'home' ? 0 : Math.round(tile.rent * 0.65));
  const evictSurcharge = (state.player.evictionHistory ?? 0) > 0 ? Math.round(baseDeposit * 0.25) : 0;
  return { ok: true, monthlyRent, deposit: baseDeposit + evictSurcharge };
}

export function computeMonthlyBills(state: GameState): {
  housing: number;
  awayLeases: number;
  utils: number;
  vehicles: number;
  children: number;
  loanMin: number;
  retainers: number;
  hoa: number;
  overhead: number;
  total: number;
  ownsHome: boolean;
  housingStatus: HousingStatus;
} {
  const p = state.player;
  const housingStatus = resolveHousingStatus(state);
  const activeKey = getActiveSectorKey(state);
  const homeTile = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
  const awayOwnedProp =
    !homeTile && housingStatus === 'owned'
      ? state.properties.find((pr) => p.sectorHomes?.[pr.sectorKey ?? 'C'] === pr.tileId) ?? state.properties[0]
      : undefined;
  const awayInfo = !homeTile ? p.primaryHomeInfo : null;
  const zone = homeTile?.zone ?? awayOwnedProp?.zone ?? awayInfo?.zone ?? 'hood';
  const base = ZONE_LIVING_COST[zone];
  const ownsHome = housingStatus === 'owned';
  const defaultHomeId = getFallbackHomeTileId(state);

  let housing = 0;
  let utils = 0;
  if (housingStatus === 'owned') {
    housing = base.propTax;
    utils = base.utils;
  } else if (housingStatus === 'leased' || housingStatus === 'starter') {
    const activeLeaseRent = homeTile
      ? p.rentedTileId && homeTile.id === p.rentedTileId && homeTile.id !== defaultHomeId
        ? Math.round(homeTile.rent * 0.45)
        : 0
      : p.rentedTileId && awayInfo && awayInfo.tileId === p.rentedTileId
        ? Math.round(awayInfo.rent * 0.45)
        : 0;
    housing = base.rent + activeLeaseRent;
    utils = base.utils;
  } else if (housingStatus === 'motel') {
    housing = MOTEL_MONTHLY_COST;
    utils = 0;
  } else {
    // street, shelter, car, couch_surf — no rent or utilities billed
    housing = 0;
    utils = 0;
  }

  // Upkeep on additional regional leases (keeping safehouses in other cities costs 65% base rent)
  let awayLeases = 0;
  if (p.sectorLeases) {
    for (const [secKey, lease] of Object.entries(p.sectorLeases)) {
      if (!lease || secKey === activeKey) continue;
      if (p.sectorHomes?.[secKey as RegionSectorKey] !== lease.tileId) continue;
      const ownedHere = state.properties.some((pr) => (pr.sectorKey ?? 'C') === secKey && pr.tileId === lease.tileId);
      if (ownedHere) continue;
      awayLeases += Math.round(ZONE_LIVING_COST[lease.zone].rent * 0.65);
    }
  }

  const vehicles = (p.vehicles?.length ?? 0) * 25;
  const dependentKids = state.npcs.filter((n) => n.alive && n.isChild && n.age < 18).length;
  const children = dependentKids * 40;
  const loanMin = (p.loanDebt ?? 0) > 0 ? Math.max(25, Math.round((p.loanDebt ?? 0) * 0.08)) : 0;
  const emp = computeEmpireOverhead(state);
  const retainers = emp.retainers;
  const hoa = emp.hoa;
  const overhead = emp.crewCut;
  return {
    housing,
    awayLeases,
    utils,
    vehicles,
    children,
    loanMin,
    retainers,
    hoa,
    overhead,
    total: housing + awayLeases + utils + vehicles + children + loanMin + retainers + hoa + overhead,
    ownsHome,
    housingStatus,
  };
}

export function getLoanCap(state: GameState): number {
  const felonies = state.player.criminalRecord?.length ?? 0;
  const businessBonus = Math.round((state.player.skills?.business ?? 0) * 15);
  return clamp(2500 - felonies * 350 + businessBonus, 600, 3600);
}

export function getPrimaryCommittedPartner(state: GameState): Npc | undefined {
  const p = state.player;
  return (
    state.npcs.find((n) => n.alive && n.married) ??
    state.npcs.find((n) => n.alive && n.engaged) ??
    (p.partnerNpcId ? state.npcs.find((n) => n.alive && n.id === p.partnerNpcId && n.group === 'partner') : undefined)
  );
}

const CONDITION_META: Record<
  HealthConditionId,
  { label: string; kind: 'physical' | 'mental'; severity: 'mild' | 'moderate' | 'severe'; effect: string }
> = {
  cold: { label: 'Bad Cold', kind: 'physical', severity: 'mild', effect: '-3 HP/mo · fatigue faster' },
  flu: { label: 'Street Flu', kind: 'physical', severity: 'moderate', effect: '-6 HP/mo · -5 food/mo' },
  migraine: { label: 'Chronic Migraine', kind: 'physical', severity: 'mild', effect: '+6 stress/mo' },
  depression: { label: 'Depression', kind: 'mental', severity: 'moderate', effect: '+8 stress/mo · -15% job pay' },
  ptsd: { label: 'Trauma / PTSD', kind: 'mental', severity: 'severe', effect: '+10 stress after violence' },
  addiction: { label: 'Vice Dependency', kind: 'mental', severity: 'severe', effect: '-$45/mo drain · +8 stress' },
  hypertension: { label: 'High Blood Pressure', kind: 'physical', severity: 'moderate', effect: '-5 HP/mo at high stress' },
};

export function addHealthCondition(state: GameState, id: HealthConditionId): HealthCondition | null {
  ensureLifeFields(state);
  const p = state.player;
  if (p.conditions!.some((c) => c.id === id)) return null;
  const meta = CONDITION_META[id];
  const rec: HealthCondition = {
    id,
    label: meta.label,
    kind: meta.kind,
    severity: meta.severity,
    monthsActive: 0,
    treated: false,
    effect: meta.effect,
  };
  p.conditions!.push(rec);
  return rec;
}

export function tickAgingBillsAndHealth(
  state: GameState,
  rng: () => number,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void,
  addBanner: (banner: Omit<MilestoneBanner, 'id'>) => void
): void {
  ensureLifeFields(state);
  const p = state.player;
  const isJailed = Boolean(state.prison && state.prison.monthsLeft > 0);
  const isPlayerBirthday = p.ageMonths === 0;

  // 1a. Individual per-NPC annual aging, kid growth & elder natural mortality on each NPC's own birth month
  for (const npc of state.npcs) {
    if (!npc.alive) continue;
    const npcBirthMonth = normalizeBirthMonth(npc.birthMonth ?? 1);
    if (state.month !== npcBirthMonth) continue;

    npc.age += 1;
    if (npc.isChild) {
      if (npc.age === 6 && npc.role.toLowerCase().includes('kid')) npc.role = 'Your Kid (School)';
      if (npc.age === 13) {
        npc.role = 'Your Teen';
        addFeed({
          category: 'milestone',
          location: 'Home',
          title: `${npc.name} Turned 13`,
          body: `Your kid just hit teenage years and started catching the block’s vibe.`,
          speakerName: npc.name,
          speakerId: npc.id,
          deltas: [{ label: 'age 13', tone: 'blue' }],
        });
      }
      if (npc.age === 18) {
        npc.role = 'Your Adult Child';
        addBanner({ title: `${npc.name} Turned 18`, detail: 'Grown & eligible heir.', tone: 'emerald' });
        addFeed({
          category: 'milestone',
          location: 'Home',
          title: `${npc.name} Came of Age`,
          body: `No longer a dependent — ${npc.name} stepped into adulthood cleanly.`,
          speakerName: npc.name,
          speakerId: npc.id,
          deltas: [{ label: 'age 18', tone: 'pos' }],
        });
      }
    } else if (npc.parentNpcId || npc.motherNpcId || npc.fatherNpcId) {
      if (npc.age === 1 && npc.role.endsWith("'s Baby")) {
        npc.role = npc.role.replace(/'s Baby$/, "'s Kid");
      } else if (npc.age === 1 && npc.role === "Sibling's Baby") {
        npc.role = "Sibling's Kid";
      } else if (npc.age === 15 && npc.role.endsWith("'s Kid")) {
        npc.role = npc.role.replace(/'s Kid$/, "'s Teen");
      } else if (npc.age === 18 && (npc.role.endsWith("'s Teen") || npc.role.endsWith("'s Kid"))) {
        npc.role = 'Young Local';
        if (npc.group === 'family' || npc.bond >= 25) {
          addFeed({
            category: 'social',
            location: state.city.name,
            title: `${npc.name} Turned 18`,
            body: `Grew up right on the block—${npc.name} stepped into adulthood.`,
            speakerName: npc.name,
            speakerId: npc.id,
            deltas: [{ label: 'age 18', tone: 'blue' }],
          });
        }
      } else if (npc.age === 18 && /\b(niece|nephew|sibling's kid)\b/i.test(npc.role)) {
        npc.role = nieceNephewRoleLabel(npc.gender, npc.age);
      }
    }

    // Elder natural mortality (68+)
    if (npc.age >= 68) {
      const deathChance = clamp((npc.age - 66) * 0.032, 0.04, 0.45);
      if (rng() < deathChance) {
        killNpc(
          state,
          npc,
          {
            cause: `Passed peacefully at age ${npc.age}.`,
            title: `${npc.name} Passed Away`,
            body: `${npc.role} passed peacefully at age ${npc.age}. People dropped flowers outside the stoop.`,
            location: 'Memorial',
            category: 'milestone',
            deltaLabel: `age ${npc.age}`,
            deltaTone: 'neutral',
          },
          addFeed,
          addBanner
        );
      }
    }
  }

  // 1b. Player natural wear, mortality & annual birthday recognition
  if (isPlayerBirthday) {
    if (p.ageYears >= 55) {
      p.maxHp = Math.max(55, p.maxHp - 1);
      if (p.ageYears >= 60 && rng() < 0.2 && !p.conditions!.some((c) => c.id === 'hypertension')) {
        const cond = addHealthCondition(state, 'hypertension');
        if (cond) {
          addFeed({
            category: 'life',
            location: 'Mercy Clinic',
            title: 'Age-Related Blood Pressure',
            body: 'Doctor flagged elevated blood pressure on your yearly checkup.',
            deltas: [{ label: cond.label, tone: 'neg' }],
          });
        }
      }
    }
    if (p.ageYears >= 72) {
      const mort = clamp((p.ageYears - 70) * 0.038, 0.05, 0.55);
      if (rng() < mort) {
        p.hp = 0;
        p.dead = true;
        p.causeOfDeath = `Passed peacefully of natural causes at age ${p.ageYears}.`;
        return;
      }
    }
    if (!p.dead && state.turn > 1) {
      const bm = normalizeBirthMonth(p.birthMonth ?? 1);
      const zodiac = getZodiacSign(bm);
      p.stress = clamp(p.stress - 4, 0, 100);
      p.fresh = clamp(p.fresh + 4, 0, 100);
      addFeed({
        category: 'milestone',
        location: isJailed ? 'County Pod' : state.city.name,
        title: `Turned ${p.ageYears}! (${FULL_MONTHS[bm - 1]})`,
        body: isJailed
          ? `Another year clicked over inside County—${zodiac.symbol} ${zodiac.name} season hits different behind the wall.`
          : `Celebrated turning ${p.ageYears} in ${FULL_MONTHS[bm - 1]} (${zodiac.symbol} ${zodiac.name}).`,
        deltas: [
          { label: `age ${p.ageYears}`, tone: 'blue' },
          { label: '-4 stress', tone: 'pos' },
        ],
      });
    }
  }

  // 2. Relationship decay if ignored for 6+ turns
  for (const npc of state.npcs) {
    if (!npc.alive || npc.grudge === 'blood') continue;
    if (state.turn - (npc.lastSeenTurn ?? 1) >= 6 && npc.bond > -30) {
      const drop = npc.group === 'family' ? 1 : npc.group === 'partner' ? 3 : 2;
      npc.bond = clamp(npc.bond - drop, -100, 100);
      if (npc.group === 'partner' && npc.romance > 0) npc.romance = clamp(npc.romance - 2, 0, 100);
    }
  }

  // 2b. Partner heat/felony reaction, Infidelity Suspicion & Cheating Blowback
  const committed = getPrimaryCommittedPartner(state);
  if (committed && !committed.inPrison) {
    const sideAffairs = state.npcs.filter(
      (n) => n.alive && n.id !== committed.id && (n.affairWithPlayer || (n.romance >= 35 && n.group === 'partner'))
    );
    if (sideAffairs.length > 0 && !isJailed) {
      const bump = 8 + sideAffairs.length * 7 + (p.fresh < 45 ? 4 : 0);
      committed.suspicion = clamp((committed.suspicion ?? 0) + bump, 0, 100);
    } else if ((committed.suspicion ?? 0) > 0 && sideAffairs.length === 0) {
      committed.suspicion = Math.max(0, (committed.suspicion ?? 0) - 4);
    }

    if (!isJailed && (p.heat >= 76 || p.wantedFugitive)) {
      committed.bond = clamp(committed.bond - 6, -100, 100);
      committed.romance = clamp(committed.romance - 4, 0, 100);
      if (committed.bond <= -30 && rng() < 0.35) {
        if (committed.married) {
          const bCut = Math.floor(p.bank * 0.3);
          const cCut = Math.floor(p.cash * 0.25);
          p.bank -= bCut;
          p.cash -= cCut;
          committed.married = false;
          committed.engaged = false;
          committed.romance = 0;
          committed.suspicion = 0;
          committed.affairWithPlayer = false;
          committed.group = 'homie';
          if (p.partnerNpcId === committed.id) p.partnerNpcId = null;
          addBanner({ title: 'Divorce Papers', detail: `${committed.name} walked over street heat.`, tone: 'brick' });
          addFeed({
            category: 'social',
            location: 'Home',
            title: `${committed.name} Filed Divorce`,
            body: `Constant raids and sirens pushed ${committed.name} past the edge (-$${bCut + cCut} split).`,
            speakerName: committed.name,
            speakerId: committed.id,
            deltas: [{ label: `-$${bCut + cCut}`, tone: 'neg' }, { label: 'divorced', tone: 'heat' }],
          });
        } else {
          committed.romance = 0;
          committed.engaged = false;
          committed.suspicion = 0;
          committed.affairWithPlayer = false;
          committed.group = 'homie';
          if (p.partnerNpcId === committed.id) p.partnerNpcId = null;
          addFeed({
            category: 'social',
            location: 'Home',
            title: `${committed.name} Walked Out`,
            body: `${committed.name} packed a bag while cruisers circled your avenue again.`,
            speakerName: committed.name,
            speakerId: committed.id,
            deltas: [{ label: 'single', tone: 'neg' }],
          });
        }
      }
    }

    if ((committed.suspicion ?? 0) >= 85 && !state.pendingEvent && sideAffairs.length > 0 && rng() < 0.45) {
      const namesLabel =
        sideAffairs.length === 1
          ? sideAffairs[0].name
          : `${sideAffairs[0].name} + ${sideAffairs.length - 1} more`;
      committed.bond = clamp(committed.bond - 45, -100, 100);
      committed.romance = clamp(committed.romance - 40, 0, 100);
      committed.suspicion = 15;
      for (const side of sideAffairs) {
        side.affairWithPlayer = false;
        if (side.group === 'partner' && !side.married && !side.engaged) {
          side.group = 'homie';
          side.romance = clamp(side.romance - 25, 0, 100);
        }
      }
      p.stress = clamp(p.stress + 22, 0, 100);
      addBanner({ title: 'Caught Cheating!', detail: `${committed.name} found out about ${namesLabel}.`, tone: 'brick' });
      addFeed({
        category: 'social',
        location: 'Home',
        title: `${committed.name} Caught Receipts (${namesLabel})`,
        body: `Late texts lit up the dresser screen—${committed.name} confronted you and shut down every side link.`,
        speakerName: committed.name,
        speakerId: committed.id,
        deltas: [{ label: '-45 bond', tone: 'neg' }, { label: '-40 romance', tone: 'neg' }],
      });
    }
  }

  // 2c. Kids ages 7–17 organic school / street updates
  const youthKids = state.npcs.filter(
    (n) => n.alive && n.isChild && n.age >= 7 && n.age < 18 && !n.inPrison && isNpcInActiveSector(state, n)
  );
  if (youthKids.length > 0 && !isJailed && rng() < 0.16) {
    const kid = youthKids[Math.floor(rng() * youthKids.length)];
    if (kid.age >= 13 && p.heat >= 45 && rng() < 0.45) {
      const fine = Math.max(0, Math.min(Math.max(0, p.cash) + Math.max(0, p.bank), 65));
      const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), fine));
      p.bank -= fromBank;
      p.cash -= fine - fromBank;
      p.stress = clamp(p.stress + 10, 0, 100);
      addFeed({
        category: 'law',
        location: 'Vice Principal Office',
        title: `${kid.name} Caught Drama at School`,
        body: `Picked up ${kid.name} (age ${kid.age}) early after a hallway scuffle tied to street noise.`,
        speakerName: kid.name,
        speakerId: kid.id,
        deltas: [...(fine > 0 ? [{ label: `-$${fine}`, tone: 'neg' as const }] : []), { label: '+10 stress', tone: 'neutral' }],
      });
    } else if (rng() < 0.55) {
      kid.bond = clamp(kid.bond + 6, -100, 100);
      p.stress = clamp(p.stress - 6, 0, 100);
      p.karma = clamp((p.karma ?? 0) + 2, -100, 100);
      addFeed({
        category: 'milestone',
        location: 'Home',
        title: `${kid.name} Made Honor List`,
        body: `Your kid (${kid.age}y) brought home bright report cards and cheered up the whole apartment.`,
        speakerName: kid.name,
        speakerId: kid.id,
        deltas: [{ label: '+6 bond', tone: 'pos' }, { label: '-6 stress', tone: 'pos' }],
      });
    }
  }

  // 3. Married spouse monthly support (keeps flowing at reduced rate while jailed)
  const spouse = state.npcs.find((n) => n.alive && n.married && !n.inPrison);
  if (spouse && spouse.bond >= -10) {
    const baseContrib = 110 + Math.floor(rng() * 90);
    const contrib = isJailed ? Math.round(baseContrib * 0.55) : baseContrib;
    p.bank += contrib;
    p.stress = clamp(p.stress - (isJailed ? 3 : 5), 0, 100);
    if (state.turn % 2 === 0) {
      addFeed({
        category: 'money',
        location: isJailed ? 'County Lockup' : 'Home',
        title: `Household Check (${spouse.name})`,
        body: isJailed
          ? `${spouse.name} kept the account afloat while you're locked up, depositing a reduced $${contrib}.`
          : `${spouse.name} dropped $${contrib} into the shared checking account.`,
        speakerName: spouse.name,
        speakerId: spouse.id,
        deltas: [{ label: `+$${contrib} bank`, tone: 'blue' }],
      });
    }
  }

  // 4. Education enrollment tick
  if (p.enrolled && !isJailed) {
    const en = p.enrolled;
    if (Math.max(0, p.cash) + Math.max(0, p.bank) >= en.tuitionPerMonth) {
      const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), en.tuitionPerMonth));
      p.bank -= fromBank;
      p.cash -= en.tuitionPerMonth - fromBank;
      en.monthsLeft -= 1;
      const prog = EDUCATION_PROGRAMS.find((x) => x.id === en.program);
      if (prog) {
        p.skills![prog.skillBoost.key] = clamp((p.skills![prog.skillBoost.key] ?? 0) + 3, 0, 100);
      }
      if (en.monthsLeft <= 0) {
        p.education = en.program;
        p.clout += 10;
        if (prog) {
          p.skills![prog.skillBoost.key] = clamp((p.skills![prog.skillBoost.key] ?? 0) + Math.round(prog.skillBoost.amount * 0.5), 0, 100);
        }
        const label = en.label;
        p.enrolled = null;
        addBanner({ title: `Graduated: ${label}`, detail: 'New careers unlocked!', tone: 'blue' });
        addFeed({
          category: 'milestone',
          location: 'Night Campus',
          title: `Completed ${label}`,
          body: `Walked out holding your stamped diploma. Better pay grades and clean doors just opened.`,
          deltas: [{ label: label, tone: 'blue' }, { label: '+10 clout', tone: 'gold' }],
        });
      }
    } else {
      addFeed({
        category: 'money',
        location: 'Night Campus',
        title: `Missed Tuition ($${en.tuitionPerMonth})`,
        body: `Progress paused on ${en.label} until you can cover this month’s tuition.`,
        deltas: [{ label: 'paused', tone: 'neg' }],
      });
    }
  }

  // 5. Living costs, bills, property tax, real eviction/homelessness sync & debt enforcement
  if (!isJailed) {
    // Guard car housing if all cars were sold/impounded outside monthly tick
    if (p.housingStatus === 'car' && !p.vehicles.some((v) => !v.impounded)) {
      p.housingStatus = 'street';
    }
    // Guard couch-surf host availability (alive, free, same sector, bond >= 20)
    if (p.housingStatus === 'couch_surf') {
      const host = p.couchHostNpcId
        ? state.npcs.find((n) => n.id === p.couchHostNpcId && n.alive && !n.inPrison && isNpcInActiveSector(state, n))
        : undefined;
      if (!host || host.bond < 20) {
        const hasCar = p.vehicles.some((v) => !v.impounded);
        p.housingStatus = hasCar ? 'car' : 'street';
        p.couchHostNpcId = null;
        addBanner({
          title: 'Lost Crash Spot',
          detail: hasCar ? 'Moved into your car.' : 'Back out on the street.',
          tone: 'brick',
        });
        addFeed({
          category: 'life',
          location: 'Housing',
          title: host ? `${host.name} Asked You to Leave` : 'Lost Your Couch Spot',
          body: hasCar
            ? 'Your temporary stay fell through. You packed your bag into your car for now.'
            : 'Your temporary stay fell through. You are sleeping rough until you lock down a spot.',
          deltas: [{ label: hasCar ? 'living in car' : 'on the streets', tone: 'neg' }],
        });
      }
    }

    const bills = computeMonthlyBills(state);
    if ((p.loanDebt ?? 0) > 0) {
      p.loanDebt = Math.round((p.loanDebt ?? 0) * 1.03);
      p.debtMonths = (p.debtMonths ?? 0) + 1;
    } else {
      p.debtMonths = 0;
    }

    // Legal retainer passive monthly heat bleed
    const legSpec = getLegalSpec(state);
    if ((legSpec.heatDecay ?? 0) > 0 && p.heat > 0) {
      p.heat = clamp(p.heat - (legSpec.heatDecay ?? 0), 0, 100);
    }

    const totalAvail = Math.max(0, p.cash) + Math.max(0, p.bank);
    if (totalAvail >= bills.total) {
      let rem = bills.total;
      const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), rem));
      p.bank -= fromBank;
      rem -= fromBank;
      p.cash -= rem;
      if (bills.loanMin > 0) p.loanDebt = Math.max(0, (p.loanDebt ?? 0) - bills.loanMin);
      p.evictionStrikes = Math.max(0, (p.evictionStrikes ?? 0) - 1);
      if (bills.total > 0 && (state.turn % 2 === 1 || bills.children > 0 || bills.loanMin > 0 || bills.retainers > 0)) {
        const housingTag =
          bills.housingStatus === 'owned'
            ? `Property tax $${bills.housing}`
            : bills.housingStatus === 'motel'
              ? `Motel $${bills.housing}`
              : bills.housing > 0
                ? `Rent $${bills.housing}`
                : 'No rent';
        addFeed({
          category: 'money',
          location: 'Monthly Bills',
          title: `Bills Paid (-$${bills.total})`,
          body: `${housingTag}${bills.awayLeases ? ` · Away Homes $${bills.awayLeases}` : ''}${bills.utils ? ` · Utils $${bills.utils}` : ''}${bills.vehicles ? ` · Cars $${bills.vehicles}` : ''}${bills.children ? ` · Kids $${bills.children}` : ''}${bills.retainers ? ` · Retainers $${bills.retainers}` : ''}${bills.hoa ? ` · HOA $${bills.hoa}` : ''}${bills.overhead ? ` · Overhead $${bills.overhead}` : ''}${bills.loanMin ? ` · Loan $${bills.loanMin}` : ''}.`,
          deltas: [{ label: `-$${bills.total}`, tone: 'neg' }],
        });
      }
    } else {
      // Gracefully pause active retainers instead of soft-locking player cashflow
      if ((p.securityDetailTier ?? 0) > 0 || (p.legalRetainerTier ?? 0) > 0) {
        p.securityDetailTier = 0;
        p.legalRetainerTier = 0;
        addFeed({
          category: 'money',
          location: 'Retainers Paused',
          title: 'Security & Legal Retainers Dropped',
          body: 'Missed monthly retainer invoices — your security detail and defense firm paused coverage until re-hired.',
          deltas: [{ label: 'retainers off', tone: 'neg' }],
        });
      }
      const shortfall = bills.total - totalAvail;
      p.bank = 0;
      p.cash = 0;
      p.loanDebt = (p.loanDebt ?? 0) + shortfall + 15;
      p.stress = clamp(p.stress + 14, 0, 100);

      if (bills.housingStatus === 'motel') {
        const hasCar = p.vehicles.some((v) => !v.impounded);
        p.housingStatus = hasCar ? 'car' : 'street';
        p.evictionStrikes = 0;
        addBanner({
          title: 'Locked Out of Motel',
          detail: hasCar ? 'Back in your car.' : 'Sleeping rough tonight.',
          tone: 'brick',
        });
        addFeed({
          category: 'money',
          location: 'Budget Motel',
          title: 'Motel Room Locked Out',
          body: `Missed the $${MOTEL_MONTHLY_COST} room balance (short $${shortfall}). Keycard deactivated — ${hasCar ? 'moved your bags into your car.' : 'out on the streets.'}`,
          deltas: [{ label: `+$${shortfall + 15} debt`, tone: 'neg' }, { label: hasCar ? 'car living' : 'homeless', tone: 'heat' }],
        });
      } else if (bills.housingStatus === 'owned' || bills.housingStatus === 'leased' || bills.housingStatus === 'starter') {
        p.evictionStrikes = (p.evictionStrikes ?? 0) + 1;
        addFeed({
          category: 'money',
          location: 'Collections Notice',
          title: `Missed Monthly Bills!`,
          body: `Short $${shortfall} — rolled onto debt (+$15 late fee). Eviction strike ${p.evictionStrikes}/3.`,
          deltas: [{ label: `+$${shortfall + 15} debt`, tone: 'neg' }, { label: `strike ${p.evictionStrikes}/3`, tone: 'heat' }],
        });
        if (p.evictionStrikes >= 3) {
          p.evictionStrikes = 0;
          if (bills.ownsHome) {
            p.clout = Math.max(0, p.clout - 5);
            p.stress = clamp(p.stress + 8, 0, 100);
            addBanner({ title: 'Tax Lien Notice', detail: 'Missed property taxes rolled to debt (home kept).', tone: 'gold' });
            addFeed({
              category: 'law',
              location: 'County Assessor',
              title: 'Property Tax Lien Filed',
              body: 'Because you own your home outright, the sheriff cannot evict you—unpaid taxes stayed on your loan debt balance instead.',
              deltas: [{ label: 'home kept', tone: 'pos' }, { label: '-5 clout', tone: 'neg' }],
            });
          } else {
            const evictedTile = p.homeTileId ? state.tiles.find((t) => t.id === p.homeTileId) : undefined;
            const evictedLabel = evictedTile?.label ?? p.primaryHomeInfo?.label ?? 'your apartment';
            const activeKey = getActiveSectorKey(state);
            const awayHomeKey = p.rentedSectorKey ?? p.primaryHomeInfo?.sectorKey;
            p.homeTileId = '';
            p.rentedTileId = null;
            p.rentedSectorKey = null;
            p.primaryHomeInfo = null;
            p.couchHostNpcId = null;
            p.evictionHistory = (p.evictionHistory ?? 0) + 1;
            p.homelessMonths = 0;
            const nextSectorHomes = { ...(p.sectorHomes ?? {}) };
            const nextSectorLeases = { ...(p.sectorLeases ?? {}) };
            delete nextSectorHomes[activeKey];
            delete nextSectorLeases[activeKey];
            if (awayHomeKey && awayHomeKey !== activeKey) {
              delete nextSectorHomes[awayHomeKey];
              delete nextSectorLeases[awayHomeKey];
              const awaySnap = state.region?.sectors[awayHomeKey]?.snapshot;
              if (awaySnap) delete awaySnap.homeTileId;
            }
            p.sectorHomes = nextSectorHomes;
            p.sectorLeases = nextSectorLeases;
            for (const t of state.tiles) {
              t.isHome = false;
            }
            const cleanCar =
              p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) ??
              p.vehicles.find((v) => !v.impounded);
            p.housingStatus = cleanCar ? 'car' : 'street';
            p.clout = Math.max(0, p.clout - 12);
            p.stress = clamp(p.stress + 22, 0, 100);
            p.hp = clamp(p.hp - 4, 1, p.maxHp);
            addBanner({
              title: 'Evicted!',
              detail: cleanCar
                ? `Put out of ${evictedLabel} — living in your ${cleanCar.name}.`
                : `Put out of ${evictedLabel} — on the streets.`,
              tone: 'brick',
            });
            addFeed({
              category: 'law',
              location: 'Housing Court',
              title: `Evicted From ${evictedLabel}`,
              body: cleanCar
                ? `Sheriff padlocked ${evictedLabel} after 3 missed months. You stuffed your boxes into your ${cleanCar.name} until you get back on your feet.`
                : `Sheriff padlocked ${evictedLabel} after 3 missed months. You are out on the street until you find a shelter, couch, motel, lease, or house.`,
              deltas: [
                { label: cleanCar ? 'living in car' : 'homeless', tone: 'neg' },
                { label: '-12 clout', tone: 'neg' },
                { label: '+22 stress', tone: 'neg' },
              ],
            });
          }
        }
      } else {
        // Already unhoused — arrears still roll to loan debt, no absurd eviction strike on a sidewalk
        addFeed({
          category: 'money',
          location: 'Collections Notice',
          title: 'Missed Remaining Bills',
          body: `Short $${shortfall} on ongoing obligations — rolled onto debt (+$15 late fee).`,
          deltas: [{ label: `+$${shortfall + 15} debt`, tone: 'neg' }],
        });
      }
    }

    // Monthly homelessness exposure & wear/tear
    const postStatus = resolveHousingStatus(state);
    if (postStatus === 'street' || postStatus === 'shelter' || postStatus === 'car' || postStatus === 'couch_surf') {
      p.homelessMonths = (p.homelessMonths ?? 0) + 1;
      if (postStatus === 'street') {
        p.stress = clamp(p.stress + 10, 0, 100);
        p.food = clamp(p.food - 8, 0, 100);
        p.hp = clamp(p.hp - 6, 1, p.maxHp);
        p.clout = Math.max(0, p.clout - 3);
        if (rng() < 0.24 && !p.conditions!.some((c) => c.id === 'cold' || c.id === 'flu')) {
          const cond = addHealthCondition(state, rng() < 0.65 ? 'cold' : 'flu');
          if (cond) {
            addFeed({
              category: 'life',
              location: 'Street Exposure',
              title: `Caught ${cond.label} Outside`,
              body: 'Sleeping rough without heat or shelter caught up to your immune system.',
              deltas: [{ label: cond.label, tone: 'neg' }],
            });
          }
        }
        if (p.homelessMonths === 1 || p.homelessMonths % 3 === 0) {
          addFeed({
            category: 'life',
            location: 'On the Streets',
            title: `Month ${p.homelessMonths} Unhoused`,
            body: 'No roof hurts your health, sleep, and street standing. Check Life tab for a shelter, couch, car, motel, or new lease.',
            deltas: [{ label: '-6 hp', tone: 'neg' }, { label: '+10 stress', tone: 'neg' }, { label: '-3 clout', tone: 'neg' }],
          });
        }
      } else if (postStatus === 'shelter') {
        p.stress = clamp(p.stress + 4, 0, 100);
        p.food = clamp(p.food - 3, 0, 100);
        p.hp = clamp(p.hp - 2, 1, p.maxHp);
        if (rng() < 0.1 && !p.conditions!.some((c) => c.id === 'cold')) {
          addHealthCondition(state, 'cold');
        }
      } else if (postStatus === 'car') {
        p.stress = clamp(p.stress + 6, 0, 100);
        p.food = clamp(p.food - 4, 0, 100);
        p.hp = clamp(p.hp - 2, 1, p.maxHp);
      } else if (postStatus === 'couch_surf') {
        p.stress = clamp(p.stress + 2, 0, 100);
        if (p.homelessMonths % 2 === 0 && p.couchHostNpcId) {
          const host = state.npcs.find((n) => n.id === p.couchHostNpcId && n.alive);
          if (host) {
            host.bond = clamp(host.bond - 3, -100, 100);
          }
        }
      }
    } else {
      p.homelessMonths = 0;
    }

    if ((p.loanDebt ?? 0) >= 1200 && (p.debtMonths ?? 0) >= 4 && rng() < 0.35) {
      const repoVeh = p.vehicles.find((v) => !v.impounded);
      if (repoVeh) {
        repoVeh.impounded = true;
        if (p.activeVehicleId === repoVeh.id) {
          const nextClean = p.vehicles.find((v) => !v.impounded && v.id !== repoVeh.id);
          p.activeVehicleId = nextClean?.id ?? null;
          p.hasCar = Boolean(p.activeVehicleId);
        }
        if (p.housingStatus === 'car' && !p.vehicles.some((v) => !v.impounded)) {
          p.housingStatus = 'street';
          addBanner({ title: 'Repo’d & Unhoused', detail: 'Lost your car — now on the streets.', tone: 'brick' });
        } else {
          addBanner({ title: 'Whip Repo’d!', detail: `${repoVeh.name} towed over debt.`, tone: 'brick' });
        }
        addFeed({
          category: 'money',
          location: 'Collections Tow',
          title: `Repo Man Hooked ${repoVeh.name}`,
          body: `Overdue debt triggered a repo tow. Reclaim it at Main St Auto / Impound ($240).`,
          deltas: [{ label: 'car impounded', tone: 'neg' }],
        });
      } else {
        const heavyDebt = (p.loanDebt ?? 0) >= 3000 || (p.debtMonths ?? 0) >= 8;
        const dmg = heavyDebt ? 28 : 14;
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + (heavyDebt ? 2 : 1));
        p.stress = clamp(p.stress + (heavyDebt ? 20 : 14), 0, 100);
        addFeed({
          category: 'conflict',
          location: hasPermanentHome(state) ? 'Sidewalk Outside Home' : 'Alleyway',
          title: heavyDebt ? 'Debt Collectors Hit Hard' : 'Debt Collectors Sent Muscle',
          body: heavyDebt
            ? `Enforcers cornered you over $${p.loanDebt} overdue debt and didn’t hold back.`
            : `Two heavies caught you over $${p.loanDebt} unpaid debt and roughed up your ribs.`,
          deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: heavyDebt ? 'lethal debt' : '+14 stress', tone: heavyDebt ? 'heat' : 'neutral' }],
        });
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Killed by debt collector muscle over unpaid loans.';
          return;
        }
      }
    }
  }

  // 6. Health & Mental conditions tick + onset
  for (const cond of [...(p.conditions ?? [])]) {
    cond.monthsActive += 1;
    if (cond.id === 'cold') {
      p.hp = clamp(p.hp - (cond.treated ? 1 : 3), 1, p.maxHp);
      if (cond.monthsActive >= (cond.treated ? 2 : 3)) {
        p.conditions = p.conditions!.filter((c) => c.id !== cond.id);
      }
    } else if (cond.id === 'flu') {
      const canTurnFatal = !cond.treated && (p.food < 30 || p.hp <= 15);
      p.hp = clamp(p.hp - (cond.treated ? 2 : canTurnFatal ? 9 : 6), canTurnFatal ? 0 : 1, p.maxHp);
      p.food = clamp(p.food - 4, 0, 100);
      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = 'Died of untreated pneumonia & exhaustion.';
        return;
      }
      if (cond.monthsActive >= (cond.treated ? 2 : 4)) {
        p.conditions = p.conditions!.filter((c) => c.id !== cond.id);
      }
    } else if (cond.id === 'migraine') {
      p.stress = clamp(p.stress + (cond.treated ? 2 : 6), 0, 100);
    } else if (cond.id === 'depression') {
      p.stress = clamp(p.stress + (cond.treated ? 2 : 8), 0, 100);
    } else if (cond.id === 'ptsd') {
      p.stress = clamp(p.stress + (cond.treated ? 2 : 5), 0, 100);
    } else if (cond.id === 'addiction') {
      const drain = Math.min(p.cash, cond.treated ? 15 : 45);
      p.cash -= drain;
      p.stress = clamp(p.stress + (cond.treated ? 2 : 8), 0, 100);
    } else if (cond.id === 'hypertension') {
      if (p.stress >= 55 && !cond.treated) {
        p.hp = clamp(p.hp - 7, 0, p.maxHp);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = 'Fatal heart attack from untreated high blood pressure.';
          return;
        }
      }
    }
  }

  // Random onset from lifestyle factors
  if (p.food < 25 && rng() < 0.2 && !p.conditions!.some((c) => c.id === 'cold' || c.id === 'flu')) {
    const cond = addHealthCondition(state, rng() < 0.5 ? 'cold' : 'flu');
    if (cond) {
      addFeed({
        category: 'life',
        location: 'Body Check',
        title: `Came Down With ${cond.label}`,
        body: `Skipping meals dropped your immune system. Visit the Clinic under Life or Body.`,
        deltas: [{ label: cond.label, tone: 'neg' }],
      });
    }
  }
  if (p.stress >= 82 && rng() < 0.22 && !p.conditions!.some((c) => c.id === 'depression')) {
    const cond = addHealthCondition(state, 'depression');
    if (cond) {
      addFeed({
        category: 'life',
        location: 'Mind Check',
        title: 'Heavy Weight Set In',
        body: 'Months of nonstop stress tipped into Depression. Counseling or rest helps.',
        deltas: [{ label: 'Depression', tone: 'neg' }],
      });
    }
  }
  if ((state.prison?.solitaryMonths ?? 0) > 0 && rng() < 0.18 && !p.conditions!.some((c) => c.id === 'ptsd')) {
    const cond = addHealthCondition(state, 'ptsd');
    if (cond) {
      addFeed({
        category: 'life',
        location: 'Solitary Box',
        title: 'Solitary Trauma',
        body: 'Weeks staring at steel left you wired with PTSD.',
        deltas: [{ label: 'PTSD', tone: 'neg' }],
      });
    }
  }

  // 7. Expanded Universal Addiction & Rehab Tick + Nightlife Front Audits
  tickPlayerAddiction(state, rng, addFeed);
  tickNightlifeFrontsMonthly(state, rng, addFeed);
}

export function enrollProgram(
  prev: GameState,
  programId: Exclude<EducationLevel, 'none'>
): { state: GameState; ok: boolean; msg: string } {
  const next = cloneGameState(prev);
  ensureLifeFields(next);
  const p = next.player;
  if (next.prison) return { state: prev, ok: false, msg: 'Cannot enroll while locked up.' };
  const prog = EDUCATION_PROGRAMS.find((e) => e.id === programId);
  if (!prog) return { state: prev, ok: false, msg: 'Program not found.' };
  if (meetsEducation(p.education ?? 'none', programId)) {
    return { state: prev, ok: false, msg: `Already hold ${prog.label} or higher.` };
  }
  if (p.enrolled) {
    return { state: prev, ok: false, msg: `Already enrolled in ${p.enrolled.label}.` };
  }
  if (p.cash + p.bank < prog.tuitionPerMonth) {
    return { state: prev, ok: false, msg: `Need $${prog.tuitionPerMonth} for first month tuition.` };
  }
  p.enrolled = {
    program: programId,
    label: prog.label,
    monthsLeft: prog.months,
    totalMonths: prog.months,
    tuitionPerMonth: prog.tuitionPerMonth,
  };
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'milestone',
    location: 'Night Campus',
    title: `Enrolled: ${prog.label}`,
    body: `${prog.months} months at $${prog.tuitionPerMonth}/mo. Graduate to unlock higher-paying careers.`,
    deltas: [{ label: `${prog.months}m`, tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `Enrolled in ${prog.label}!` };
}

export function practiceSkill(prev: GameState, key: SkillKey): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison && key !== 'law' && key !== 'street') {
    return { state: prev, ok: false, msg: 'Only Law & Street skills available inside.' };
  }
  if ((prev.player.skills?.[key] ?? 0) >= 100) {
    return { state: prev, ok: false, msg: 'Already mastered (100/100).' };
  }
  if (!canUseTurnAction(prev, `skill:${key}`, 1)) {
    return { state: prev, ok: false, msg: 'Already practiced this skill this month.' };
  }
  if (!canUseTurnAction(prev, 'skill:practice', 2)) {
    return { state: prev, ok: false, msg: 'Monthly study limit reached (2/mo).' };
  }
  const next = cloneGameState(prev);
  ensureLifeFields(next);
  const p = next.player;
  const meta = SKILL_META.find((s) => s.key === key);
  if (!meta) return { state: prev, ok: false, msg: 'Unknown skill.' };
  if (meta.practiceCost > 0 && p.cash < meta.practiceCost) {
    return { state: prev, ok: false, msg: `Need $${meta.practiceCost} cash.` };
  }
  recordTurnAction(next, `skill:${key}`);
  recordTurnAction(next, 'skill:practice');
  p.cash -= meta.practiceCost;
  const gain = 5 + Math.floor(Math.random() * 6);
  p.skills![key] = clamp((p.skills![key] ?? 0) + gain, 0, 100);
  p.stress = clamp(p.stress + 4, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Skill Study',
    title: `Practiced ${meta.label} (+${gain})`,
    body: `Put real hours into leveling up ${meta.label}. Now at ${p.skills![key]}/100.`,
    deltas: [
      ...(meta.practiceCost > 0 ? [{ label: `-$${meta.practiceCost}`, tone: 'neg' as const }] : []),
      { label: `${meta.label} ${p.skills![key]}`, tone: 'blue' as const },
    ],
  });
  return { state: next, ok: true, msg: `${meta.label} +${gain} (${p.skills![key]}/100)` };
}

export function takeOrPayLoan(
  prev: GameState,
  mode: 'borrow' | 'repay',
  amount: number
): { state: GameState; ok: boolean; msg: string } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { state: prev, ok: false, msg: 'Enter a positive loan amount.' };
  }
  const next = cloneGameState(prev);
  ensureLifeFields(next);
  const p = next.player;
  if (next.prison) return { state: prev, ok: false, msg: 'No bank loans inside county.' };
  const cap = getLoanCap(next);
  if (mode === 'borrow') {
    if ((p.criminalRecord?.length ?? 0) >= 3 && p.heat >= 45) {
      return { state: prev, ok: false, msg: 'Bank denied loan (3+ convictions & high heat).' };
    }
    if ((p.loanDebt ?? 0) + amount > cap) {
      return { state: prev, ok: false, msg: `Credit limit reached ($${cap} max with record/business).` };
    }
    p.loanDebt = (p.loanDebt ?? 0) + amount;
    p.bank += amount;
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'money',
      location: 'First Civic Bank',
      title: `Borrowed $${amount} Loan`,
      body: `Cash deposited to checking. 3% monthly interest applies until repaid.`,
      deltas: [{ label: `+$${amount} bank`, tone: 'blue' }, { label: `debt $${p.loanDebt}`, tone: 'neg' }],
    });
    return { state: next, ok: true, msg: `Borrowed $${amount} into bank.` };
  }
  const pay = Math.min(amount, p.loanDebt ?? 0, Math.max(0, p.cash) + Math.max(0, p.bank));
  if (pay <= 0) return { state: prev, ok: false, msg: 'Nothing owed or insufficient funds.' };
  const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), pay));
  p.bank -= fromBank;
  p.cash -= pay - fromBank;
  p.loanDebt = Math.max(0, (p.loanDebt ?? 0) - pay);
  if (p.loanDebt === 0) p.debtMonths = 0;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'First Civic Bank',
    title: `Paid Down Loan (-$${pay})`,
    body: `Remaining debt balance: $${p.loanDebt}.`,
    deltas: [{ label: `-$${pay}`, tone: 'neg' }, { label: `debt $${p.loanDebt}`, tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Paid $${pay} toward loan.` };
}

export function sellProperty(
  prev: GameState,
  tileId: string,
  sectorKey?: RegionSectorKey
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot sell deeds from county.' };
  const targetKey = sectorKey ?? getActiveSectorKey(prev);
  const prop =
    prev.properties.find((x) => x.tileId === tileId && (x.sectorKey ?? 'C') === targetKey) ??
    prev.properties.find((x) => x.tileId === tileId && isRecordInActiveSector(prev, x.sectorKey)) ??
    prev.properties.find((x) => x.tileId === tileId);
  if (!prop) return { state: prev, ok: false, msg: 'Property not owned.' };
  const propKey = prop.sectorKey ?? targetKey;
  const inActive = isRecordInActiveSector(prev, propKey);
  const next = cloneGameState(prev, inActive ? { tiles: true } : undefined);
  ensureLifeFields(next);
  const p = next.player;
  const bizBonus = clamp((p.skills?.business ?? 8) * 0.0015, 0, 0.14);
  const invest = prop.purchasePrice + (prop.upgradeLevel === 1 ? 180 : prop.upgradeLevel === 2 ? 540 : prop.upgradeLevel === 3 ? 1080 : 0) + (prop.isFront ? 120 : 0);
  const salePrice = Math.round(invest * (0.8 + bizBonus));

  next.properties = next.properties.filter((x) => !(x.tileId === tileId && (x.sectorKey ?? 'C') === propKey));
  if (inActive) {
    const tile = next.tiles.find((t) => t.id === tileId);
    if (tile) {
      tile.owner = null;
      tile.isFront = false;
      tile.upgradeLevel = 0;
      if (tile.isHome) {
        tile.isHome = false;
        const otherOwned = next.properties.find(
          (pr) => (pr.sectorKey ?? 'C') === propKey && next.tiles.some((t) => t.id === pr.tileId)
        );
        if (otherOwned) {
          p.homeTileId = otherOwned.tileId;
          p.rentedTileId = null;
          p.rentedSectorKey = null;
          p.housingStatus = 'owned';
          p.couchHostNpcId = null;
          p.homelessMonths = 0;
          p.sectorHomes = { ...(p.sectorHomes ?? {}), [propKey]: otherOwned.tileId };
          const nextHome = next.tiles.find((t) => t.id === otherOwned.tileId);
          if (nextHome) {
            nextHome.isHome = true;
            p.primaryHomeInfo = {
              sectorKey: propKey,
              tileId: nextHome.id,
              label: nextHome.label,
              zone: nextHome.zone,
              rent: nextHome.rent,
            };
          }
        } else {
          p.homeTileId = '';
          p.rentedTileId = null;
          p.rentedSectorKey = null;
          p.couchHostNpcId = null;
          p.evictionStrikes = 0;
          const nextHomes = { ...(p.sectorHomes ?? {}) };
          delete nextHomes[propKey];
          p.sectorHomes = nextHomes;
          const remoteOwnedHome = next.properties.find(
            (pr) => (pr.sectorKey ?? 'C') !== propKey && nextHomes[pr.sectorKey ?? 'C'] === pr.tileId
          );
          if (remoteOwnedHome) {
            p.housingStatus = 'owned';
            p.primaryHomeInfo = {
              sectorKey: remoteOwnedHome.sectorKey ?? 'C',
              tileId: remoteOwnedHome.tileId,
              label: remoteOwnedHome.label,
              zone: remoteOwnedHome.zone,
              rent: remoteOwnedHome.rent,
            };
          } else {
            p.primaryHomeInfo = null;
            const cleanCar = p.vehicles.find((v) => !v.impounded);
            p.housingStatus = cleanCar ? 'car' : 'street';
          }
        }
      }
    }
  } else if (next.region?.sectors[propKey]?.snapshot) {
    const snap = next.region.sectors[propKey].snapshot!;
    const patch = snap.tilePatches.find((pt) => pt.id === tileId);
    if (patch) {
      patch.owner = null;
      patch.isFront = false;
      patch.upgradeLevel = 0;
    }
    if (snap.homeTileId === tileId) {
      delete snap.homeTileId;
    }
    if (p.sectorHomes?.[propKey] === tileId) {
      delete p.sectorHomes[propKey];
    }
  }
  p.bank += salePrice;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    sectorKey: isRegionActive(next) ? propKey : undefined,
    location: prop.label,
    title: `Sold Property: ${prop.label} (+$${salePrice})`,
    body: `Closed escrow and wired $${salePrice} straight into First Civic Bank${bizBonus >= 0.08 ? ' (boosted by Business skill)' : ''}.`,
    deltas: [{ label: `+$${salePrice} bank`, tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `Sold ${prop.label} for $${salePrice}!` };
}

export function setHousingOption(
  prev: GameState,
  mode: 'street' | 'shelter' | 'car' | 'motel' | 'couch_surf',
  hostNpcId?: string
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot switch housing while locked inside County.' };
  const next = cloneGameState(prev, { tiles: true });
  ensureLifeFields(next);
  const p = next.player;

  const activeKey = getActiveSectorKey(next);
  const clearActiveHousingRefs = () => {
    const prevLeaseKey = p.rentedSectorKey ?? p.primaryHomeInfo?.sectorKey;
    p.homeTileId = '';
    p.rentedTileId = null;
    p.rentedSectorKey = null;
    p.primaryHomeInfo = null;
    const nextHomes = { ...(p.sectorHomes ?? {}) };
    delete nextHomes[activeKey];
    if (prevLeaseKey && prevLeaseKey !== activeKey) {
      const ownedElsewhere = next.properties.some(
        (pr) => (pr.sectorKey ?? 'C') === prevLeaseKey && pr.tileId === nextHomes[prevLeaseKey]
      );
      if (!ownedElsewhere) {
        delete nextHomes[prevLeaseKey];
        const snap = next.region?.sectors[prevLeaseKey]?.snapshot;
        if (snap) delete snap.homeTileId;
      }
    }
    p.sectorHomes = nextHomes;
    next.tiles.forEach((t) => { t.isHome = false; });
  };

  if (mode === 'car') {
    const cleanCar =
      p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) ??
      p.vehicles.find((v) => !v.impounded);
    if (!cleanCar) return { state: prev, ok: false, msg: 'No un-impounded vehicle available to sleep in.' };
    p.housingStatus = 'car';
    p.couchHostNpcId = null;
    p.evictionStrikes = 0;
    clearActiveHousingRefs();
    return { state: next, ok: true, msg: `Living out of your ${cleanCar.name} ($0 rent).` };
  }

  if (mode === 'motel') {
    if (Math.max(0, p.cash) + Math.max(0, p.bank) < MOTEL_MONTHLY_COST) {
      return { state: prev, ok: false, msg: `Need $${MOTEL_MONTHLY_COST} for a monthly budget motel room.` };
    }
    const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), MOTEL_MONTHLY_COST));
    p.bank -= fromBank;
    p.cash -= MOTEL_MONTHLY_COST - fromBank;
    p.housingStatus = 'motel';
    p.couchHostNpcId = null;
    p.evictionStrikes = 0;
    p.homelessMonths = 0;
    p.stress = clamp(p.stress - 12, 0, 100);
    clearActiveHousingRefs();
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'life',
      location: 'Budget Motel',
      title: 'Checked Into Budget Motel',
      body: `Paid $${MOTEL_MONTHLY_COST} for a lockable room and hot shower. Next month renews at $${MOTEL_MONTHLY_COST}.`,
      deltas: [{ label: `-$${MOTEL_MONTHLY_COST}`, tone: 'neg' }, { label: '-12 stress', tone: 'pos' }],
    });
    return { state: next, ok: true, msg: `Checked into budget motel (-$${MOTEL_MONTHLY_COST}).` };
  }

  if (mode === 'couch_surf') {
    const eligible = getEligibleCouchHosts(next);
    const host = hostNpcId ? eligible.find((n) => n.id === hostNpcId) : eligible[0];
    if (!host) {
      return { state: prev, ok: false, msg: 'No family, partner, or close contact willing to host you right now.' };
    }
    p.housingStatus = 'couch_surf';
    p.couchHostNpcId = host.id;
    p.evictionStrikes = 0;
    p.stress = clamp(p.stress - 6, 0, 100);
    clearActiveHousingRefs();
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'social',
      location: host.name,
      title: `Crashing on ${host.name}'s Couch`,
      body: `${host.name} let you stay temporarily ($0 rent). Stay too long and it may strain your bond.`,
      speakerName: host.name,
      speakerId: host.id,
      deltas: [{ label: '$0 rent', tone: 'pos' }, { label: '-6 stress', tone: 'pos' }],
    });
    return { state: next, ok: true, msg: `Crashing w/ ${host.name} for now.` };
  }

  if (mode === 'shelter') {
    p.housingStatus = 'shelter';
    p.couchHostNpcId = null;
    p.evictionStrikes = 0;
    clearActiveHousingRefs();
    return { state: next, ok: true, msg: 'Checked into the City Shelter ($0 rent).' };
  }

  p.housingStatus = 'street';
  p.couchHostNpcId = null;
  p.evictionStrikes = 0;
  clearActiveHousingRefs();
  return { state: next, ok: true, msg: 'Left your housing — currently on the streets.' };
}

export function rentResidentialProperty(prev: GameState, tileId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const tile = prev.tiles.find((t) => t.id === tileId);
  if (!tile) return { state: prev, ok: false, msg: 'Tile not found.' };
  const quote = getResidentialLeaseQuote(prev, tile);
  if (!quote.ok) return { state: prev, ok: false, msg: quote.reason ?? 'Cannot lease this tile.' };
  if (Math.max(0, prev.player.cash) + Math.max(0, prev.player.bank) < quote.deposit) {
    return { state: prev, ok: false, msg: `Need $${quote.deposit} lease move-in deposit.` };
  }
  const next = cloneGameState(prev, { tiles: true });
  ensureLifeFields(next);
  const p = next.player;
  const activeKey = getActiveSectorKey(next);
  const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), quote.deposit));
  p.bank -= fromBank;
  p.cash -= quote.deposit - fromBank;

  // Option A Multi-Home (max 9 homes, 1 per sector): keep residences in other sectors intact!
  const nextSectorHomes = { ...(p.sectorHomes ?? {}) };
  const nextSectorLeases = { ...(p.sectorLeases ?? {}) };
  const isStarterPoi = tile.poiType === 'home' || tile.landmark === 'home';
  p.rentedTileId = isStarterPoi ? null : tile.id;
  p.rentedSectorKey = isStarterPoi ? null : activeKey;
  p.homeTileId = tile.id;
  p.housingStatus = isStarterPoi ? 'starter' : 'leased';
  p.couchHostNpcId = null;
  p.evictionStrikes = 0;
  p.homelessMonths = 0;
  nextSectorHomes[activeKey] = tile.id;
  if (!isStarterPoi) {
    nextSectorLeases[activeKey] = {
      tileId: tile.id,
      label: tile.label,
      zone: tile.zone,
      rent: tile.rent,
    };
  }
  p.sectorHomes = nextSectorHomes;
  p.sectorLeases = nextSectorLeases;
  p.primaryHomeInfo = {
    sectorKey: activeKey,
    tileId: tile.id,
    label: tile.label,
    zone: tile.zone,
    rent: tile.rent,
  };
  p.tileCol = tile.col;
  p.tileRow = tile.row;
  p.stress = clamp(p.stress - 14, 0, 100);
  next.tiles.forEach((t) => {
    t.isHome = t.id === tile.id;
  });
  const cityLabel = next.region?.sectors[activeKey]?.name ?? next.city.name;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    sectorKey: isRegionActive(next) ? activeKey : undefined,
    location: tile.label,
    title: `Leased ${cityLabel} Home at ${tile.label}`,
    body: `Signed a monthly residential lease (-$${quote.deposit} move-in · $${quote.monthlyRent}/mo rent). Keep bills current to avoid eviction.`,
    deltas: [{ label: `-$${quote.deposit}`, tone: 'neg' }, { label: '-14 stress', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Leased ${tile.label} as your ${cityLabel} home!` };
}

export function launderCash(
  prev: GameState,
  amount: number,
  atLaundromatTile = false
): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  if (!Number.isFinite(amount) || amount <= 0) return { state: prev, ok: false, msg: 'Invalid amount.' };
  if (!canUseTurnAction(prev, 'life:launder', 2)) {
    return { state: prev, ok: false, msg: 'Monthly book-washing limit reached (2/mo) to avoid IRS flags.' };
  }
  const p = prev.player;
  const hasFront = prev.properties.some((pr) => pr.isFront);
  const curTile = prev.tiles.find((t) => t.col === p.tileCol && t.row === p.tileRow);
  const atLaundromat = atLaundromatTile || curTile?.landmark === 'laundromat';
  if (!hasFront && !atLaundromat) {
    return { state: prev, ok: false, msg: 'Own a Business Front or use Spin Cycle Laundromat to wash cash.' };
  }
  const wash = Math.min(amount, p.cash);
  if (wash < 40) return { state: prev, ok: false, msg: 'Need at least $40 street cash to wash.' };

  const next = cloneGameState(prev);
  ensureLifeFields(next);
  recordTurnAction(next, 'life:launder');
  const np = next.player;
  const bizCutReduction = Math.min(0.11, (np.skills?.business ?? 0) * 0.0014);
  const feeRate = clamp((hasFront ? 0.12 : 0.2) - bizCutReduction, 0.05, 0.22);
  const cleanOut = Math.round(wash * (1 - feeRate));
  const heatDrop = Math.max(5, Math.round(wash / 28) + (hasFront ? 4 : 0));

  np.cash -= wash;
  np.bank += cleanOut;
  np.heat = clamp(np.heat - heatDrop, 0, 100);
  if (np.skills && canUseTurnAction(next, 'life:launder_skill', 1)) {
    np.skills.business = clamp((np.skills.business ?? 8) + 2, 0, 100);
    recordTurnAction(next, 'life:launder_skill');
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: atLaundromat ? 'Spin Cycle Laundromat' : 'Business Front Books',
    title: `Washed $${wash} Into Clean Bank ($${cleanOut})`,
    body: `Ran crumpled street bills through receipt logs (${Math.round(feeRate * 100)}% cut) and cooled precinct scrutiny.`,
    deltas: [{ label: `+$${cleanOut} bank`, tone: 'blue' }, { label: `-${heatDrop} heat`, tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Laundered $${wash} -> $${cleanOut} bank (-${heatDrop} heat).` };
}

export function expungeRecord(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'File an appeal from County Pod first.' };
  const next = cloneGameState(prev);
  ensureLifeFields(next);
  const p = next.player;
  if ((p.criminalRecord?.length ?? 0) === 0) {
    return { state: prev, ok: false, msg: 'Record is already clean.' };
  }
  if (p.heat >= 30 || p.wantedFugitive) {
    return { state: prev, ok: false, msg: 'Heat must be under 30 (and not fugitive) to expunge.' };
  }
  const cost = 650;
  if (Math.max(0, p.cash) + Math.max(0, p.bank) < cost) {
    return { state: prev, ok: false, msg: 'Need $650 for attorney expungement.' };
  }
  const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), cost));
  p.bank -= fromBank;
  p.cash -= cost - fromBank;
  p.criminalRecord = [];
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'County Courthouse',
    title: 'Criminal Record Expunged',
    body: 'Defense lawyer got your old convictions sealed. Corporate background checks clear clean.',
    deltas: [{ label: '-$650', tone: 'neg' }, { label: 'clean record', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: 'Record sealed cleanly!' };
}

export function quashFugitiveWarrant(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot file warrant recall while locked inside County.' };
  const next = cloneGameState(prev);
  ensureLifeFields(next);
  const p = next.player;
  if (!p.wantedFugitive) {
    return { state: prev, ok: false, msg: 'No active fugitive escape warrant.' };
  }
  if (p.heat >= 35) {
    return { state: prev, ok: false, msg: 'Cool street heat below 35 before counsel can quash the warrant.' };
  }
  const cost = 750;
  if (Math.max(0, p.cash) + Math.max(0, p.bank) < cost) {
    return { state: prev, ok: false, msg: 'Need $750 for Courthouse Warrant Recall.' };
  }
  const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), cost));
  p.bank -= fromBank;
  p.cash -= cost - fromBank;
  p.wantedFugitive = false;
  p.heat = clamp(p.heat - 10, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'County Courthouse',
    title: 'Fugitive Warrant Recalled',
    body: 'Defense counsel negotiated a procedural recall on your County escape warrant.',
    deltas: [{ label: '-$750', tone: 'neg' }, { label: 'warrant cleared', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: 'Fugitive warrant cleared!' };
}

export function treatCondition(prev: GameState, condId: HealthConditionId): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Use County Infirmary inside Pod B.' };
  if (!canUseTurnAction(prev, `cond:treat:${condId}`, 1)) {
    return { state: prev, ok: false, msg: 'Already treated this condition this month. Give meds until next turn.' };
  }
  const next = cloneGameState(prev);
  ensureLifeFields(next);
  const p = next.player;
  const cond = p.conditions!.find((c) => c.id === condId);
  if (!cond) return { state: prev, ok: false, msg: 'Condition not found.' };
  const cost = cond.kind === 'mental' ? 95 : 60;
  if (Math.max(0, p.cash) + Math.max(0, p.bank) < cost) {
    return { state: prev, ok: false, msg: `Need $${cost} for treatment.` };
  }
  recordTurnAction(next, `cond:treat:${condId}`);
  const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), cost));
  p.bank -= fromBank;
  p.cash -= cost - fromBank;

  if (cond.id === 'cold' || cond.id === 'flu') {
    cond.treated = true;
    p.hp = clamp(p.hp + 15, 0, p.maxHp);
    return { state: next, ok: true, msg: `Treated ${cond.label} — clearing up faster.` };
  }
  if (cond.id === 'depression' || cond.id === 'ptsd' || cond.id === 'addiction') {
    if (cond.treated) {
      p.conditions = p.conditions!.filter((c) => c.id !== condId);
      p.stress = clamp(p.stress - 22, 0, 100);
      return { state: next, ok: true, msg: `Recovered from ${cond.label}!` };
    }
    cond.treated = true;
    p.stress = clamp(p.stress - 14, 0, 100);
    return { state: next, ok: true, msg: `Started care for ${cond.label}. One more session clears it.` };
  }
  cond.treated = true;
  p.stress = clamp(p.stress - 10, 0, 100);
  return { state: next, ok: true, msg: `Managed ${cond.label} with medication.` };
}

export function scrubOpenCrimes(prev: GameState): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot hire a street fixer from inside County.' };
  if (!canUseTurnAction(prev, 'clean:fixer', 1)) {
    return { state: prev, ok: false, msg: 'Already ran the fixer this month.' };
  }
  const fee = 180;
  if (prev.player.cash + prev.player.bank < fee) {
    return { state: prev, ok: false, msg: `Need $${fee} for the fixer fee.` };
  }
  const crimeEntries = Object.entries(prev.player.recentCrimes ?? {}).filter(([, v]) => (v ?? 0) > 0);
  if (crimeEntries.length === 0 && !prev.pendingTrial && prev.player.heat < 10) {
    return { state: prev, ok: false, msg: 'Your open street trail is already cold.' };
  }

  const next = cloneGameState(prev);
  recordTurnAction(next, 'clean:fixer');
  const p = next.player;
  const fromBank = Math.max(0, Math.min(Math.max(0, p.bank), fee));
  p.bank -= fromBank;
  p.cash -= fee - fromBank;

  let scrubbed = 0;
  if (p.recentCrimes) {
    const priority: Array<keyof NonNullable<typeof p.recentCrimes>> = [
      'misdemeanor',
      'fraud',
      'burglary',
      'drugs',
      'weapons',
      'gta',
      'assault',
      'robbery',
      'murder',
    ];
    for (const key of priority) {
      while (scrubbed < 2 && (p.recentCrimes[key] ?? 0) > 0) {
        p.recentCrimes[key] = (p.recentCrimes[key] ?? 1) - 1;
        if (p.recentCrimes[key] === 0) delete p.recentCrimes[key];
        scrubbed += 1;
      }
      if (scrubbed >= 2) break;
    }
  }
  if (next.pendingTrial) {
    next.pendingTrial.evidence = clamp(next.pendingTrial.evidence - 18, 12, 98);
  }
  p.heat = clamp(p.heat - 14, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'Backroom Fixer',
    title: 'Scrubbed Open Street Trail',
    body:
      scrubbed > 0
        ? `A quiet fixer leaned on witnesses and pulled ${scrubbed} open incident${scrubbed === 1 ? '' : 's'} out of the active binder.`
        : 'A quiet fixer buried loose camera leads and pushed your name down the precinct board.',
    deltas: [
      { label: `-$${fee}`, tone: 'neg' },
      { label: '-14 heat', tone: 'pos' },
      ...(scrubbed > 0 ? [{ label: `-${scrubbed} pending`, tone: 'pos' as const }] : []),
    ],
  });
  return {
    state: next,
    ok: true,
    msg: scrubbed > 0 ? `Scrubbed ${scrubbed} open lead${scrubbed === 1 ? '' : 's'} (-14 heat).` : 'Trail cooled (-14 heat).',
  };
}

