import {
  CITY_NAME_PRESETS,
  DEFAULT_GANGS,
  FACIAL_HAIRS,
  GRID_SIZE,
  INITIATION_LABELS,
  JOBS,
  NATURAL_HAIR_COLORS,
  NPC_TRAITS,
  ORIGINS,
  PRISON_GANGS,
  PRISON_JOBS,
  RUMOR_POOL,
  STREET_RANKS,
  VEHICLE_CATALOG,
  WEAPON_CATALOG,
  WORLD_NEWS_POOL,
  ZONE_META,
  hairPoolForGender,
} from './data';
import {
  computeStrength,
  createInjury,
  defaultBodyState,
  getPerceptionBonus,
  tickBodyRecovery,
} from './bodyAndEncounters';
import {
  buildPaletteFromColors,
  generateProceduralGangs,
  getEffectiveCityNamePresets,
  hydrateTemplatesToGangs,
  loadCustomPacks,
} from './customPacks';
import {
  applyMonthlyFocusSlots,
  getFocusHeistBonus,
  getFocusStudioMult,
  getFocusTechBonus,
} from './focusSlots';
import { ensureGangRoster } from './gangOps';
import {
  generateProceduralCity,
  getAdjacentGangs,
  getBorderTiles,
  getContestedBorderTiles,
  getDistrict,
  getFallbackHomeTileId,
  getGangBorderTiles,
  getGangTurfTiles,
  getNeighbors,
  getPoiTile,
  getTile,
  getTurfValueScore,
} from './cityGenerator';
import {
  buildBasePalette,
  exportGangPoliticsJson,
  getGangPoliticsSummary,
  getPairTreaty,
  getSetTransferRelation,
  hydrateGangPolitics,
  normalizeTreatyStatus,
  promoteSuccessorFromMembers,
  setPairTreaty,
} from './gangPolitics';
import { addHealthCondition, defaultSkills, ensureLifeFields, getPrimaryCommittedPartner, scrubOpenCrimes, tickAgingBillsAndHealth } from './lifeSim';
import { tickTrackedNpcStatsMonthly } from './npcStats';
import {
  ensureHoodCultureFields,
  resolveSpiralEventChoice,
  tickDrugTrapRiskMonthly,
  tickEscalatingRetaliationMonthly,
  tickMusicCatalogMonthly,
  tickNpcSpiralsMonthly,
} from './hoodCulture';
import { resolvePregnancyEvent, tickPregnancies, tickWorldNpcPregnancies } from './pregnancy';
import { ALL_PLUGINS, isPluginActive, runTurnPlugins } from './plugins';
import { tickNpcMortality, tickPlayerLethalRisks } from './mortality';
import { resolveWorldDramaChoice, seedAllGangNpcs, setGangTreaty, tickLivingGangWars } from './worldDrama';
import { recordSubstanceUse, resolveInterventionChoice } from './addictionAndNightlife';
import {
  CATACLYSM_KINDS,
  CATACLYSMS_PLUGIN_ID,
  CRISIS_META,
  adjustCityChaos,
  clearCataclysmIfDisabled,
  clearCityCrisis,
  fortifyAllPropertiesState,
  fortifySinglePropertyState,
  getActiveCrisis,
  getChaosScore,
  isCataclysmKind,
  isCataclysmsEnabled,
  makeCrisisState,
  triggerManualCrisis,
} from './cityCrises';
import {
  canUseTurnAction,
  clamp,
  cloneGameState,
  computeAgeMonths,
  createRng,
  formatBirthMonth,
  formatDate,
  getBirthYear,
  getZodiacSign,
  inferBirthMonthFromAge,
  normalizeBirthMonth,
  pick,
  pronouns,
  recordTurnAction,
  uid,
} from './utils';
import {
  assignStreetNickname,
  blendSkinFromHeritage,
  computeStreetRankIndex,
  firstNameForGender,
  formatPersonName,
  generateHeritage,
  getDisplayRank,
  inferGenderFromRole,
  nameFromHeritage,
  randomQuote,
  upgradeGrudge,
} from './heritage';
import { stampInitialFamilyLineage } from './lineage';
import { buildMonthlyAlertPopups, compactAlertQueue, getAlertPopupMode } from './alerts';
import {
  borrowWeaponFromNpc,
  buyVehicle,
  buyWeapon,
  canShareWeaponWithNpc,
  chopVehicle,
  createWeaponInstance,
  damageActiveVehicle,
  damageCarryWeapon,
  depositWeaponToGangStash,
  dumpWeapon,
  generateAutoLot,
  getCarryWeapon,
  getCurrentAutoLot,
  getKarmaPrice,
  getWeaponTier,
  giveOrLendWeaponToNpc,
  markActiveVehicleHot,
  markCarryWeaponHot,
  reclaimImpound,
  refreshAutoLot,
  reloadWeapon,
  repairVehicle,
  repairWeapon,
  replateVehicle,
  retrieveWeaponFromNpc,
  returnBorrowedWeapon,
  rollConflictLethality,
  sellVehicle,
  sellWeapon,
  setCarryWeapon,
  getVehicleRepairCost,
  getVehicleTuneCost,
  togglePropertyFront,
  tuneVehicle,
  wipeWeaponSerial,
  withdrawWeaponFromGangStash,
} from './economy';
import {
  CONTRABAND_STASH_CAP,
  FORGET_JAIL_BOND_THRESHOLD,
  buyPodContraband,
  createPrisonState,
  ensurePodContraband,
  ensurePodInmates,
  executePodHustle,
  executePodInmateAction,
  executePrisonAction,
  finalizePrisonRelease,
  getContrabandCount,
  getPodInmates,
  recordPlayerCrime,
  resolveCourtTrial,
  sellPodContraband,
  stashPodContraband,
  tradeContrabandToInmate,
  unstashPodContraband,
  useSmuggledBladeAsWeapon,
  type PodHustleId,
  type PodInmateActionId,
  type PrisonActionId,
} from './prisonAndCourt';
import {
  RELATIONSHIP_ACTIONS,
  executeRelationshipActionWithFactory,
  getRelationshipActionRule,
  type NpcActionMeta,
} from './relationships';
import {
  continueAsHeirWithFactories,
  recordDeath,
  sameTimelineNewRunWithFactories,
} from './legacy';
import {
  clearSaveOverwriteBlock,
  consumeSaveRecoveryNotice,
  hydrateParsedGameStateWithFactory,
  isSaveOverwriteBlocked,
  loadSavedGameWithFactory,
  saveGameNow,
  saveGameResult,
} from './storage';
import {
  REGION_BOAT_CATALOG,
  REGION_COMMODITIES,
  brokerRegionalPact,
  buyBoat,
  buyRegionCargo,
  ensureRegionState,
  getActiveBoat,
  getActiveSectorKey,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getRegionalGangLinks,
  getSectorCommodityQuote,
  getSectorCommodityQuotes,
  getSectorDisplayName,
  isNpcInActiveSector,
  isRecordInActiveSector,
  isRegionActive,
  launchRegionalBorderRaid,
  moveNpcToSector,
  reinforceSatelliteGang,
  resolveRegionCheckpoint,
  sellBoat,
  sellRegionCargo,
  setActiveBoat,
  type RegionalGangNode,
} from './region';
import {
  claimBlockLead,
  estimateRouteRisk,
  generateMonthlyLeads,
  getActiveSectorKind,
  getFrontWashCap,
  getSaturationLabel,
  getSaturationMultiplier,
  getSectorSaturation,
  getSectorUnlockInfo,
  isPlayerAtTile,
  signCityLabelDeal,
  tickSaturationMonthly,
  washAtFrontProperty,
} from './presenceAndLeads';
import type {
  FeedCategory,
  FeedEntry,
  FacialHair,
  GameSettings,
  GameState,
  Gang,
  GangId,
  Gender,
  GeographyMode,
  HairStyle,
  MilestoneBanner,
  Npc,
  NpcTrait,
  OriginType,
  RelationshipActionId,
  StatDelta,
  Tile,
  ZoneType,
} from './types';

export * from './achievements';
export * from './careers';

export {
  claimBlockLead,
  estimateRouteRisk,
  generateMonthlyLeads,
  getActiveSectorKind,
  getFrontWashCap,
  getSaturationLabel,
  getSaturationMultiplier,
  getSectorSaturation,
  getSectorUnlockInfo,
  isPlayerAtTile,
  signCityLabelDeal,
  tickSaturationMonthly,
  washAtFrontProperty,
  clamp,
  createRng,
  pick,
  formatDate,
  formatBirthMonth,
  normalizeBirthMonth,
  computeAgeMonths,
  inferBirthMonthFromAge,
  getBirthYear,
  getZodiacSign,
  uid,
  pronouns,
  getTile,
  getNeighbors,
  getDistrict,
  getBorderTiles,
  getPoiTile,
  getFallbackHomeTileId,
  getGangTurfTiles,
  getGangBorderTiles,
  getContestedBorderTiles,
  getAdjacentGangs,
  getTurfValueScore,
  getGangPoliticsSummary,
  exportGangPoliticsJson,
  generateHeritage,
  blendSkinFromHeritage,
  inferGenderFromRole,
  firstNameForGender,
  nameFromHeritage,
  formatPersonName,
  assignStreetNickname,
  randomQuote,
  upgradeGrudge,
  computeStreetRankIndex,
  getDisplayRank,
  createWeaponInstance,
  getCarryWeapon,
  getKarmaPrice,
  getWeaponTier,
  canShareWeaponWithNpc,
  giveOrLendWeaponToNpc,
  retrieveWeaponFromNpc,
  borrowWeaponFromNpc,
  returnBorrowedWeapon,
  depositWeaponToGangStash,
  withdrawWeaponFromGangStash,
  rollConflictLethality,
  damageCarryWeapon,
  damageActiveVehicle,
  buyWeapon,
  repairWeapon,
  sellWeapon,
  wipeWeaponSerial,
  dumpWeapon,
  reloadWeapon,
  setCarryWeapon,
  buyVehicle,
  generateAutoLot,
  getCurrentAutoLot,
  refreshAutoLot,
  getVehicleRepairCost,
  getVehicleTuneCost,
  repairVehicle,
  tuneVehicle,
  reclaimImpound,
  sellVehicle,
  replateVehicle,
  chopVehicle,
  markCarryWeaponHot,
  markActiveVehicleHot,
  scrubOpenCrimes,
  togglePropertyFront,
  CONTRABAND_STASH_CAP,
  FORGET_JAIL_BOND_THRESHOLD,
  createPrisonState,
  ensurePodContraband,
  ensurePodInmates,
  getContrabandCount,
  buyPodContraband,
  sellPodContraband,
  stashPodContraband,
  unstashPodContraband,
  useSmuggledBladeAsWeapon,
  tradeContrabandToInmate,
  executePodHustle,
  resolveCourtTrial,
  executePrisonAction,
  executePodInmateAction,
  finalizePrisonRelease,
  getPodInmates,
  RELATIONSHIP_ACTIONS,
  getRelationshipActionRule,
  recordDeath,
  clearSaveOverwriteBlock,
  consumeSaveRecoveryNotice,
  isSaveOverwriteBlocked,
  saveGameNow,
  saveGameResult,
  CATACLYSM_KINDS,
  CATACLYSMS_PLUGIN_ID,
  CRISIS_META,
  adjustCityChaos,
  clearCataclysmIfDisabled,
  clearCityCrisis,
  fortifyAllPropertiesState,
  fortifySinglePropertyState,
  getActiveCrisis,
  getChaosScore,
  isCataclysmKind,
  isCataclysmsEnabled,
  triggerManualCrisis,
  REGION_BOAT_CATALOG,
  REGION_COMMODITIES,
  brokerRegionalPact,
  buyBoat,
  buyRegionCargo,
  getActiveBoat,
  getActiveSectorKey,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getRegionalGangLinks,
  getSectorCommodityQuote,
  getSectorCommodityQuotes,
  getSectorDisplayName,
  isNpcInActiveSector,
  isRecordInActiveSector,
  isRegionActive,
  launchRegionalBorderRaid,
  moveNpcToSector,
  reinforceSatelliteGang,
  resolveRegionCheckpoint,
  sellBoat,
  sellRegionCargo,
  setActiveBoat,
};
export type { PrisonActionId, PodInmateActionId, PodHustleId, NpcActionMeta, RegionalGangNode };

export function defaultSettings(): GameSettings {
  const enabledPlugins: Record<string, boolean> = {};
  for (const p of ALL_PLUGINS) enabledPlugins[p.id] = p.defaultEnabled;
  return {
    textSpeed: 'snappy',
    autoFollowCamera: true,
    eventPopupMode: 'full',
    alertPopupMode: 'important',
    ambientTraffic: 'normal',
    confirmDangerous: true,
    interactionPopups: true,
    fontStyle: 'pixel_mono',
    uiDensity: 'comfortable',
    colorBlindPatterns: false,
    pixelArtRoads: true,
    pixelLightingAo: true,
    pixelWindowGlow: true,
    pixelColorGradePreset: 'auto',
    pixelColorGradeStrength: 35,
    muted: false,
    ambientEnabled: true,
    ambientVolume: 0.38,
    crisisFrequency: 'standard',
    enabledPlugins,
    radio: {
      musicVolume: 0.45,
      musicMuted: false,
      activeStation: 'street',
      autoSwitchStation: true,
      includeBuiltInBeats: true,
      crossfadeSeconds: 1.8,
      shuffle: false,
      repeatMode: 'station',
      autoSortUploads: true,
      autoFetchOnlineMeta: false,
    },
  };
}


/* ============================================================================
   MODULAR PROCEDURAL CITY ADAPTER
   ============================================================================ */

export function buildCityTiles(rng: () => number, seed?: number): Tile[] {
  const s = seed ?? Math.floor(rng() * 900000 + 100000);
  return generateProceduralCity(s, GRID_SIZE).tiles;
}

export function createNpc(
  id: string,
  role: string,
  group: Npc['group'],
  gangId: GangId | null,
  tileId: string,
  age: number,
  bond: number,
  rng: () => number,
  overrides: Partial<Npc> = {},
  forcedSurname?: string
): Npc {
  const heritage = overrides.heritage ?? generateHeritage(rng);
  const roleImplied = inferGenderFromRole(role, rng);
  const isStrictRole =
    /(mother|mom|mama|sister|grandma|grandmother|aunty|aunt|father|dad|pops|brother|grandpa|grandfather|uncle)/i.test(role);
  const gender: Gender = isStrictRole ? roleImplied : overrides.gender ?? roleImplied;

  const { name: genName, skinTone: genSkin } = nameFromHeritage(heritage, rng, gender, forcedSurname);
  const validHairs = hairPoolForGender(gender);
  const hairStyle: HairStyle =
    overrides.hairStyle && (gender === 'non-binary' || validHairs.includes(overrides.hairStyle))
      ? overrides.hairStyle
      : pick(validHairs, rng);
  const facialHair: FacialHair =
    gender === 'man' && age >= 16
      ? (overrides.facialHair ?? (rng() < 0.45 ? pick(FACIAL_HAIRS, rng) : 'none'))
      : 'none';
  const earrings =
    overrides.earrings ?? (age < 6 ? false : gender === 'woman' ? rng() < 0.72 : gender === 'non-binary' ? rng() < 0.4 : rng() < 0.16);
  const goldChain = overrides.goldChain ?? (age >= 15 && gangId ? rng() < 0.22 : false);
  const effectiveGangId = age < 15 ? null : gangId;

  const traits: NpcTrait[] = [pick(NPC_TRAITS, rng)];
  if (rng() < 0.45) {
    traits.push(pick(NPC_TRAITS.filter((t) => t !== traits[0]), rng));
  }

  return {
    id,
    name: overrides.name ?? genName,
    nickname: overrides.nickname,
    role,
    group,
    gangId: effectiveGangId,
    crewRank: effectiveGangId ? 1 + Math.floor(rng() * 2) : 0,
    skinTone: overrides.skinTone ?? genSkin,
    heritage,
    traits,
    scars: overrides.scars ?? (age >= 15 && group === 'rival' && rng() < 0.5 ? 1 : 0),
    bruises: 0,
    bond,
    romance: 0,
    engaged: false,
    grudge: age < 15 ? 'none' : overrides.grudge ?? (group === 'rival' ? 'tension' : 'none'),
    grudgeScore: age < 15 ? 0 : overrides.grudgeScore ?? (group === 'rival' ? 28 : 0),
    alive: true,
    inPrison: false,
    prisonMonths: 0,
    hp: 100,
    tileId,
    rumor: pick(RUMOR_POOL, rng),
    age,
    shirtColor: group === 'family' ? '#293a32' : group === 'rival' ? '#382222' : group === 'coworker' ? '#222b38' : '#302e2a',
    glasses: overrides.glasses ?? (age >= 6 && (group === 'coworker' || rng() < 0.16)),
    suit: overrides.suit ?? false,
    history: [{ turn: 1, date: 'Jan 2026', note: `Met around ${role}.` }],
    lastSeenTurn: 1,
    cutOff: false,
    isSecretBio: false,
    isChild: false,
    sectorKey: overrides.sectorKey ?? 'C',
    homeSectorKey: overrides.homeSectorKey ?? overrides.sectorKey ?? 'C',
    ...overrides,
    // Enforce gender & age invariants after spread so overrides can never put a beard on a woman or young child
    gender,
    birthMonth:
      overrides.birthMonth !== undefined
        ? normalizeBirthMonth(overrides.birthMonth)
        : 1 + Math.floor(rng() * 12),
    hairStyle,
    hairColor: overrides.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
    facialHair,
    earrings,
    goldChain,
  };
}

export function generateInitialNpcs(
  origin: OriginType,
  gangs: Gang[],
  rng: () => number,
  playerSurname?: string,
  cityTiles?: Tile[],
  homeTileFallback = '1,1'
): Npc[] {
  const originDef = ORIGINS.find((o) => o.id === origin) ?? ORIGINS[0];
  const npcs: Npc[] = [];
  const shareFamilySurname = origin !== 'adopted/foster' && Boolean(playerSurname?.trim());
  const famSurname = shareFamilySurname ? playerSurname!.trim() : undefined;

  const findPoi = (poi: string, fallback: string) =>
    cityTiles?.find((t) => t.poiType === poi || t.landmark === poi)?.id ?? fallback;
  const findGangTile = (gid: GangId, fallback: string) =>
    cityTiles?.find((t) => !t.isRoad && !t.isWater && (t.turfOwnerId ?? t.gangId) === gid)?.id ?? fallback;

  const homeId = findPoi('home', homeTileFallback);
  const dinerId = findPoi('diner', homeId);
  const barberId = findPoi('barber', homeId);
  const laundryId = findPoi('laundromat', homeId);
  const autoId = findPoi('autoshop', homeId);
  const studioId = findPoi('studio', homeId);
  const stripClubId = findPoi('strip_club', studioId);
  const nightclubId = findPoi('nightclub', studioId);
  const pickGang = (idx: number) => (gangs.length > 0 ? gangs[idx % gangs.length] : undefined);
  const gA = pickGang(0);
  const gB = pickGang(1);
  const gC = pickGang(2);
  const gD = pickGang(3);
  const gDTile = findGangTile(gD?.id ?? 'g1', homeId);
  const gATile = findGangTile(gA?.id ?? 'g1', homeId);

  originDef.familyRoles.forEach((role, i) => {
    const famGender = inferGenderFromRole(role, rng);
    npcs.push(
      createNpc(
        `npc_fam_${i + 1}`,
        role,
        'family',
        origin === 'older sibling only' && i === 0 ? gC?.id ?? null : null,
        homeId,
        role === 'Grandma' ? 66 : role === 'Younger Sibling' ? 16 : role === 'Older Sister' || role === 'Older Brother' ? 23 : 42 - i * 2,
        clamp(originDef.bond - i * 5, 20, 90),
        rng,
        { gender: famGender, glasses: role === 'Grandma' },
        famSurname
      )
    );
  });

  // Link starting Mother & Father mutually so two-parent households carry real relationship state from turn 1
  const initMom = npcs.find((n) => n.group === 'family' && /\b(mother|mom|mama)\b/i.test(n.role));
  const initDad = npcs.find((n) => n.group === 'family' && /\b(father|dad|pops)\b/i.test(n.role));
  if (initMom && initDad) {
    const roll = rng();
    const status: 'married' | 'dating' | 'separated' =
      roll < 0.45 ? 'married' : roll < 0.7 ? 'dating' : 'separated';
    initMom.partnerNpcId = initDad.id;
    initDad.partnerNpcId = initMom.id;
    initMom.partnerStatus = status;
    initDad.partnerStatus = status;
    if (status === 'separated') {
      initMom.bond = Math.max(20, initMom.bond - 5);
      initDad.bond = Math.max(20, initDad.bond - 5);
    }
  }

  npcs.push(createNpc('npc_homie_1', 'Day-One Homie', 'homie', null, dinerId, rng() < 0.40 ? 16 + Math.floor(rng() * 2) : 18 + Math.floor(rng() * 3), 34, rng));
  npcs.push(createNpc('npc_homie_2', 'Barber Regular', 'homie', gC?.id ?? null, barberId, rng() < 0.25 ? 16 + Math.floor(rng() * 2) : 19 + Math.floor(rng() * 5), 28, rng));
  npcs.push(createNpc('npc_crew_contact', `${gB?.name ?? 'Crew'} Scout`, 'homie', gB?.id ?? null, laundryId, 24, 24, rng));
  npcs.push(createNpc('npc_coworker_1', 'Shop Contact', 'coworker', null, autoId, 28, 16, rng, { glasses: true }));
  npcs.push(createNpc('npc_partner_pot', 'Local Singer', 'homie', null, studioId, 20, 28, rng));
  npcs.push(createNpc('npc_nightlife_1', 'Female Stripper', 'homie', null, stripClubId, 23 + Math.floor(rng() * 5), 22, rng, { gender: 'woman' }));
  npcs.push(createNpc('npc_nightlife_2', rng() < 0.55 ? 'Male Stripper' : 'Club Bouncer', 'homie', null, rng() < 0.55 ? stripClubId : nightclubId, 24 + Math.floor(rng() * 6), 18, rng, { gender: 'man' }));
  npcs.push(createNpc('npc_nightlife_3', 'Nightclub Promoter', 'coworker', null, nightclubId, 25 + Math.floor(rng() * 6), 20, rng));
  npcs.push(
    createNpc('npc_rival_1', `${gD?.name ?? 'Rival'} Enforcer`, 'rival', gD?.id ?? null, gDTile, 23, -34, rng, {
      grudge: 'beef',
      grudgeScore: 48,
      scars: 1,
    })
  );
  npcs.push(
    createNpc('npc_rival_2', `${gA?.name ?? 'Street'} Lookout`, 'rival', gA?.id ?? null, gATile, rng() < 0.45 ? 15 + Math.floor(rng() * 3) : 18 + Math.floor(rng() * 4), -20, rng, {
      grudge: 'tension',
      grudgeScore: 26,
    })
  );

  // Seed existing children for other city residents (siblings, coworkers, homies, rivals)
  const siblingParent = npcs.find(
    (n) => n.group === 'family' && n.age >= 21 && /(sister|brother|sibling|cousin)/i.test(n.role)
  );
  const townParentPool = npcs.filter(
    (n) => n.group !== 'family' && n.age >= 22 && n.age <= 44
  );
  const worldParents: Npc[] = [];
  if (siblingParent) worldParents.push(siblingParent);
  for (const cand of townParentPool) {
    if (worldParents.length >= 2) break;
    if (!worldParents.some((p) => p.id === cand.id) && (cand.id === 'npc_coworker_1' || cand.id === 'npc_crew_contact' || cand.id === 'npc_rival_1')) {
      worldParents.push(cand);
    }
  }
  worldParents.forEach((parent, idx) => {
    const childGender: Gender = rng() < 0.48 ? 'woman' : rng() < 0.96 ? 'man' : 'non-binary';
    const isSib = parent.group === 'family' && /(sister|brother|sibling)/i.test(parent.role);
    const pFirst = parent.name.trim().split(/\s+/)[0];
    const pLast = parent.name.trim().split(/\s+/).slice(-1)[0];
    const role = isSib
      ? childGender === 'woman'
        ? 'Niece'
        : childGender === 'man'
          ? 'Nephew'
          : "Sibling's Kid"
      : `${pFirst}'s Kid`;
    const kidAge = 2 + Math.floor(rng() * 9);
    const kidBond = parent.group === 'family' ? clamp(Math.round(parent.bond * 0.72), 20, 70) : clamp(Math.round(parent.bond * 0.45), 4, 34);
    npcs.push(
      createNpc(
        `npc_wkid_${idx + 1}`,
        role,
        parent.group === 'family' ? 'family' : 'homie',
        null,
        parent.tileId,
        kidAge,
        kidBond,
        rng,
        {
          gender: childGender,
          heritage: parent.heritage,
          skinTone: parent.skinTone,
          facialHair: 'none',
          goldChain: false,
          scars: 0,
          grudge: 'none',
          grudgeScore: 0,
          isChild: false,
          parentNpcId: parent.id,
        },
        pLast
      )
    );
  });

  return npcs;
}

export function createNewGameState(
  seed?: number,
  customCityName?: string,
  customGangs?: Gang[],
  customStartYear?: number,
  geographyMode: GeographyMode = 'auto',
  customBirthMonth?: number
): GameState {
  const worldSeed = seed ?? Math.floor(Math.random() * 900000 + 100000);
  const rng = createRng(worldSeed);
  const packs = loadCustomPacks();
  const startBirthMonth = customBirthMonth !== undefined ? normalizeBirthMonth(customBirthMonth) : 1;
  const startYear =
    typeof customStartYear === 'number' && Number.isFinite(customStartYear)
      ? clamp(Math.round(customStartYear), 1920, 2100)
      : 2026;
  const rollLeader = () =>
    nameFromHeritage(generateHeritage(rng), rng, rng() < 0.78 ? 'man' : 'woman').name;

  const gangs: Gang[] = customGangs && customGangs.length > 0
    ? customGangs.map((g, idx) => ({
        ...g,
        treasury: g.treasury ?? 8500 + Math.floor(rng() * 9500),
        aggression: g.aggression ?? Number((0.4 + rng() * 0.4).toFixed(2)),
        cohesion: g.cohesion ?? Number((0.65 + rng() * 0.3).toFixed(2)),
        relations: g.relations ?? {},
        shotCallerTurnsDown: g.shotCallerTurnsDown ?? 0,
        leaderName: g.leaderName?.trim() || rollLeader(),
        palette:
          g.palette?.primary === g.color
            ? g.palette
            : buildBasePalette(g.color, g.palette?.tagStyle ?? 'solid', g.palette?.accent),
        isActive: g.isActive !== false,
        strength: g.strength ?? 44 + Math.floor(rng() * 30),
        heat: g.heat ?? 10 + Math.floor(rng() * 20),
        relation: g.relation ?? (idx === 2 ? 12 : idx === 3 ? -16 : 0),
        grudge: g.grudge ?? (idx === 3 ? 'beef' : 'none'),
        lastMove: g.lastMove || 'Holding blocks steady.',
      }))
    : packs.gangPools.rosterMode === 'fixed' && packs.customGangs && packs.customGangs.length > 0
      ? hydrateTemplatesToGangs(packs.customGangs, rng, rollLeader)
      : generateProceduralGangs(rng, rollLeader, packs);

  const activeGangIds = gangs.filter((g) => g.isActive !== false).map((g) => g.id);
  const wateredArchPool = ['horizontal_river', 'vertical_river', 'diagonal_river', 'coastal_bay', 'split_confluence', 'central_lake'] as const;
  const preferredWatered = geographyMode === 'watered' ? pick([...wateredArchPool], rng) : undefined;
  const generated = generateProceduralCity(worldSeed, GRID_SIZE, activeGangIds, {
    forceDry: geographyMode === 'landlocked',
    preferredGeography: preferredWatered,
  });
  const { tiles, districts, pois, roads, homeTileId } = generated;
  const homeTile = tiles.find((t) => t.id === homeTileId) ?? tiles[0];
  const heritage = generateHeritage(rng);
  const startGender: Gender = 'man';
  const look = nameFromHeritage(heritage, rng, startGender);
  const playerSurname = look.name.split(/\s+/).slice(-1)[0];
  const npcs = generateInitialNpcs('two-parent', gangs, rng, playerSurname, tiles, homeTileId);
  const openerNews = pick(WORLD_NEWS_POOL, rng);
  const cityNamePool = getEffectiveCityNamePresets(packs);

  const initial: GameState = {
    version: 4,
    city: {
      name: customCityName?.trim() || generated.cityName || pick(cityNamePool.length > 0 ? cityNamePool : CITY_NAME_PRESETS, rng),
      seed: worldSeed,
      gridSize: generated.gridSize,
      geographyType: generated.geographyLabel,
      geographyMode,
      biome: generated.biome,
      waterName: generated.waterName,
      railLine: generated.railLine ?? null,
      economy: 58,
      heatLevel: 20,
      bankApyPct: openerNews.modifier === 'rate_hike' ? 3 : 1,
      timeOfDay: 'night',
      policeSweepActive: openerNews.modifier === 'taskforce',
      activeModifier: openerNews.modifier,
      activeModifierLabel: `${openerNews.headline} (${openerNews.effectTag})`,
      chaosScore: 14,
      activeCrisis: null,
      autoLot: generateAutoLot(worldSeed, 1, startYear, 0),
      autoLotTurn: 1,
      autoLotRerolls: 0,
    },
    tiles,
    districts,
    pois,
    roads,
    gangs,
    npcs,
    properties: [],
    rackets: [],
    pregnancies: [],
    worldPregnancies: [],
    player: {
      name: look.name,
      gender: startGender,
      origin: 'two-parent',
      heritage,
      heritageRevealed: true,
      dnaTestDone: false,
      skinTone: look.skinTone,
      hairStyle: pick(hairPoolForGender(startGender), rng),
      hairColor: '#141213',
      hairDyed: false,
      tattoo: false,
      facialHair: 'none',
      earrings: false,
      goldChain: false,
      glasses: false,
      shirtColor: '#2d3240',
      gangId: null,
      activeInitiation: null,
      streetRankIndex: 0,
      jobId: null,
      scars: 0,
      bruises: 0,
      karma: 0,
      body: defaultBodyState(),
      injuries: [],
      ageYears: 18,
      ageMonths: computeAgeMonths(1, startBirthMonth),
      birthMonth: startBirthMonth,
      cash: 340,
      bank: 120,
      peakCash: 460,
      hp: 100,
      maxHp: 100,
      food: 86,
      clout: 6,
      heat: 8,
      stress: 10,
      fresh: 78,
      kills: 0,
      arrests: 0,
      prisonMonths: 0,
      wantedFugitive: false,
      hasCar: false,
      carLoanNpcId: null,
      carryWeaponId: null,
      weapons: [],
      vehicles: [],
      activeVehicleId: null,
      tileCol: homeTile?.col ?? 1,
      tileRow: homeTile?.row ?? 1,
      homeTileId,
      hasStarted: false,
      dead: false,
      causeOfDeath: '',
      timelineGen: 1,
      partnerNpcId: null,
      education: 'none',
      skills: defaultSkills(),
      enrolled: null,
      criminalRecord: [],
      recentCrimes: {},
      conditions: [],
      loanDebt: 0,
      debtMonths: 0,
      evictionStrikes: 0,
      rentedTileId: null,
      housingStatus: 'starter',
      homelessMonths: 0,
      couchHostNpcId: null,
      evictionHistory: 0,
      cheatingCount: 0,
      activeMission: null,
      scannerActiveTurn: 0,
      nextPropDiscountPct: 0,
      jobPerformance: 50,
      jobMovesCount: 0,
      artistName: undefined,
      musicLabel: null,
      musicToursCount: 0,
      boxerStats: { wins: 0, losses: 0, kos: 0, beltRank: 'unranked', campReady: false },
      chefStats: {
        kitchenStars: 0,
        signatureDish: 'Blackened Ribeye & Grits',
        servicesRun: 0,
        cateringCount: 0,
        criticPassed: 0,
      },
    },
    prison: null,
    pendingTrial: null,
    newsWire: [
      {
        id: uid('nw'),
        turn: 1,
        month: 1,
        year: startYear,
        scope: openerNews.scope,
        headline: openerNews.headline,
        detail: openerNews.detail,
        effectTag: openerNews.effectTag,
        modifier: openerNews.modifier,
      },
    ],
    feed: [],
    graveyard: [],
    memorials: [],
    settings: defaultSettings(),
    turn: 1,
    timeline_year: startYear,
    month: 1,
    pendingEvent: null,
    pendingAmbush: null,
    pendingEncounter: null,
    eventCooldowns: {},
    turnActions: {},
    gangPoliticsLog: [],
    banners: [],
    pendingAlerts: [],
    lastSavedAt: null,
  };
  const seeded = seedAllGangNpcs(initial, createNpc, 3);
  ensureHoodCultureFields(seeded);
  stampInitialFamilyLineage(seeded);
  const hydrated = hydrateGangPolitics(seeded, rng);
  if (isRegionActive(hydrated)) {
    ensureRegionState(hydrated);
  }
  hydrated.monthlyLeads = generateMonthlyLeads(hydrated, rng);
  return hydrated;
}


/* ============================================================================
   REALISTIC MULTI-PATH GANG INITIATION ENGINE
   ============================================================================ */

export interface AttemptJoinGangResult {
  state: GameState;
  ok: boolean;
  msg: string;
  needsConfirm?: boolean;
  transferMode?: 'betrayal' | 'set_transfer';
  setRelationLabel?: string;
  blockedReason?: 'blood_war' | 'blood_grudge' | 'cooldown';
  beatdown?: boolean;
}

export function attemptJoinGang(
  prev: GameState,
  gangId: GangId,
  opts?: { confirmDefect?: boolean }
): AttemptJoinGangResult {
  if (prev.player.gangId === gangId) return { state: prev, ok: false, msg: 'Already flagged with this crew.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Handle prison gang politics inside.' };

  const targetPrev = prev.gangs.find((x) => x.id === gangId);
  if (!targetPrev || !targetPrev.isActive) return { state: prev, ok: false, msg: 'Crew not found.' };

  const rng = createRng(prev.city.seed + prev.turn * 89 + prev.player.clout);
  const oldPrev = prev.player.gangId ? prev.gangs.find((x) => x.id === prev.player.gangId) : undefined;
  const pairTreaty = oldPrev ? getPairTreaty(oldPrev, targetPrev.id) : null;
  const setRel = oldPrev ? getSetTransferRelation(oldPrev, targetPrev) : null;
  const inBloodWar = pairTreaty?.status === 'blood';
  const hasBloodGrudge = targetPrev.grudge === 'blood';

  // Hard block + beatdown when seeking entry with Blood War enemy or Blood grudge crew
  if (inBloodWar || hasBloodGrudge) {
    const next = cloneGameState(prev);
    const p = next.player;
    const g = next.gangs.find((x) => x.id === gangId)!;
    const oldG = p.gangId ? next.gangs.find((x) => x.id === p.gangId) : undefined;
    const dmg = 16 + Math.floor(rng() * 14);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 2);
    p.stress = clamp(p.stress + 14, 0, 100);
    if (p.hp < 55 && p.scars < 3) p.scars += 1;
    if (rng() < 0.45) {
      if (!p.injuries) p.injuries = [];
      p.injuries.push(createInjury('street', rng));
    }
    g.relation = clamp(g.relation - 18, -100, 100);
    g.grudge = 'blood';

    const title = inBloodWar ? `Jumped by ${g.tag} Mid-Blood War!` : `${g.tag} Beat You Off the Block`;
    const body = inBloodWar
      ? `Showed up to ${g.name} turf trying to flip your ${oldG?.tag ?? ''} colors during an active Blood War. They jumped you in the alley and sent you limping back.`
      : `Stepped onto ${g.name} turf with an active Blood grudge. Nobody heard you out—two enforcers stomped you off the curb.`;
    next.banners.unshift({ id: uid('bn'), title, detail: `-${dmg} HP · Entry blocked`, tone: 'brick' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'conflict',
      location: `${g.name} Block`,
      title,
      body,
      quote: 'Think we shaking hands after bodies dropped?! Get off our corner!',
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+2 bruises', tone: 'neg' }, { label: 'BLOCKED', tone: 'heat' }],
    });
    return {
      state: next,
      ok: false,
      blockedReason: inBloodWar ? 'blood_war' : 'blood_grudge',
      beatdown: true,
      msg: inBloodWar
        ? `No switching in a Blood War! ${g.tag} jumped you (-${dmg} HP).`
        : `${g.tag} holds a Blood grudge and beat you off the block (-${dmg} HP).`,
    };
  }

  // Rejoin cooldown after past defection, step-down, or recent set transfer
  if (targetPrev.defectedBlockedUntil && prev.turn < targetPrev.defectedBlockedUntil) {
    const wait = targetPrev.defectedBlockedUntil - prev.turn;
    return {
      state: prev,
      ok: false,
      blockedReason: 'cooldown',
      msg: `${targetPrev.name} says hold tight — wait ${wait} more month${wait === 1 ? '' : 's'} before transferring back.`,
    };
  }

  // Friendly same-umbrella set transfer vs strict Blood Betrayal confirmation gate
  if (oldPrev && !opts?.confirmDefect) {
    if (setRel?.isOnGoodTerms) {
      return {
        state: prev,
        ok: false,
        needsConfirm: true,
        transferMode: 'set_transfer',
        setRelationLabel: setRel.relationLabel ?? 'Connected Set',
        msg: `Transfer from ${oldPrev.name} to ${targetPrev.name} (${setRel.relationLabel}). Confirm move?`,
      };
    }
    return {
      state: prev,
      ok: false,
      needsConfirm: true,
      transferMode: 'betrayal',
      msg: `Already flagged with ${oldPrev.name}. Confirm defection (Blood Betrayal) or Step Down first.`,
    };
  }

  const next = cloneGameState(prev);
  const p = next.player;
  const g = next.gangs.find((x) => x.id === gangId)!;
  const oldG = p.gangId ? next.gangs.find((x) => x.id === p.gangId) : undefined;
  const isFriendlySetTransfer = Boolean(oldG && opts?.confirmDefect && setRel?.isOnGoodTerms);

  // Clean, safe transfer between sets under the same umbrella when still on good terms
  if (oldG && isFriendlySetTransfer) {
    const wasBoss = oldG.leaderName === p.name || p.streetRankIndex >= 5;
    oldG.relation = clamp(oldG.relation - 4, -100, 100);
    oldG.defectedBlockedUntil = Math.max(oldG.defectedBlockedUntil ?? 0, next.turn + 2);
    oldG.leaders = (oldG.leaders ?? []).filter((l) => l.name !== p.name && l.npcId !== 'player');
    if (wasBoss || oldG.leaderName === p.name) {
      const successor = promoteSuccessorFromMembers(next, oldG, rng);
      if (!successor) {
        oldG.leaderName = '';
        oldG.leaderVacancyUntilTurn = next.turn + 2;
      }
    }
    for (const npc of next.npcs) {
      if (npc.alive && npc.gangId === oldG.id) {
        npc.bond = clamp(npc.bond - 4, -100, 100);
      }
    }

    const keptRank = Math.max(1, Math.min(p.streetRankIndex, 3));
    p.gangId = g.id;
    p.streetRankIndex = keptRank;
    p.activeInitiation = null;

    const relLabel = setRel?.relationLabel ?? 'Sister Set';
    next.banners.unshift({
      id: uid('bn'),
      title: `Transferred to ${g.name}`,
      detail: `Clean move from ${oldG.tag} · ${relLabel}`,
      tone: 'emerald',
    });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${g.name} Block`,
      title: `Set Transfer: ${oldG.tag} → ${g.tag}`,
      body: `Shifted corners cleanly from ${oldG.name} to ${g.name} (${relLabel})${wasBoss ? ', handing your top seat to a successor' : ''}. Both crews remain on good terms.`,
      quote: 'Same flag under the hood. Keep the corner tight.',
      deltas: [
        { label: `${g.tag} TRANSFER`, tone: 'pos' },
        { label: `Rank ${keptRank}`, tone: 'gold' },
        { label: 'No Blood', tone: 'neutral' },
      ],
    });
    return {
      state: ensureGangRoster(next, createNpc, 6),
      ok: true,
      transferMode: 'set_transfer',
      setRelationLabel: relLabel,
      msg: `Transferred cleanly from ${oldG.tag} to ${g.name}! No bad blood.`,
    };
  }

  const isDefecting = Boolean(oldG && opts?.confirmDefect);
  const info = INITIATION_LABELS[g.initiationType];

  // Validate prerequisites BEFORE flipping flags or burning old gang bridges
  let sponsor: Npc | undefined;
  let hasCar = false;
  if (g.initiationType === 'vouch') {
    sponsor = next.npcs.find((n) => n.alive && n.gangId === g.id && n.bond >= 40);
    if (!sponsor) {
      if (!isDefecting) {
        p.activeInitiation = { gangId: g.id, type: 'vouch', progress: 0, target: 40, label: `Build +40 bond with a ${g.name} member` };
      }
      return { state: isDefecting ? prev : next, ok: false, msg: `Need a ${g.name} sponsor at +40 bond before defecting.` };
    }
  } else if (g.initiationType === 'clout') {
    if (p.clout < 40) {
      if (!isDefecting) {
        p.activeInitiation = { gangId: g.id, type: 'clout', progress: p.clout, target: 40, label: `Reach 40 clout for ${g.name}` };
      }
      return { state: isDefecting ? prev : next, ok: false, msg: `${info.name}: reach 40 clout first (${p.clout}/40).` };
    }
  } else if (g.initiationType === 'tax_run') {
    hasCar = p.vehicles.length > 0;
    const buyInFee = Math.round(1200 * (1 - Math.min(0.2, (p.skills?.music ?? 0) * 0.002)));
    if (!hasCar && p.cash < buyInFee) {
      if (!isDefecting) {
        p.activeInitiation = { gangId: g.id, type: 'tax_run', progress: p.cash, target: buyInFee, label: `Bring $${buyInFee} cut or own a whip for ${g.name}` };
      }
      return { state: isDefecting ? prev : next, ok: false, msg: `Need $${buyInFee} buy-in cash or an owned vehicle.` };
    }
  }

  // Apply Blood Betrayal fallout to old gang BEFORE awarding new crew membership
  if (oldG && isDefecting) {
    const wasBoss = oldG.leaderName === p.name || p.streetRankIndex >= 5;
    oldG.grudge = 'blood';
    oldG.relation = clamp(oldG.relation - 55, -100, 100);
    oldG.defectedBlockedUntil = next.turn + 12;
    oldG.cohesion = clamp((oldG.cohesion ?? 0.7) - 0.14, 0.15, 1);

    // Poaching treaty escalation between oldG and g
    const curPair = getPairTreaty(oldG, g.id);
    const nextScore = clamp(curPair.score - 42, -100, 100);
    const nextStatus = normalizeTreatyStatus(nextScore <= -72 ? 'blood' : 'beef');
    setPairTreaty(oldG, g, nextStatus, next.turn, { score: nextScore, reason: `Flag betrayal (${p.name})` });

    // Former crewmates take it personally
    for (const npc of next.npcs) {
      if (npc.alive && npc.gangId === oldG.id) {
        npc.bond = clamp(npc.bond - 45, -100, 100);
        upgradeGrudge(npc, 55);
      }
    }

    // Vacate leadership cleanly if player was Shot Caller / officer
    oldG.leaders = (oldG.leaders ?? []).filter((l) => l.name !== p.name && l.npcId !== 'player');
    if (wasBoss || oldG.leaderName === p.name) {
      const successor = promoteSuccessorFromMembers(next, oldG, rng);
      if (!successor) {
        oldG.leaderName = '';
        oldG.leaderVacancyUntilTurn = next.turn + 2;
      }
    }

    p.clout = Math.max(0, p.clout - 22);
    p.karma = clamp((p.karma ?? 0) - 15, -100, 100);
    p.stress = clamp(p.stress + 12, 0, 100);

    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${oldG.name} Block`,
      title: `Blood Betrayal: Flipped on ${oldG.tag}`,
      body: `Walked out on ${oldG.name}${wasBoss ? ' (forfeiting the top seat)' : ''} straight into ${g.tag} colors. Old homies marked you on sight.`,
      deltas: [
        { label: `${oldG.tag} BLOOD`, tone: 'heat' },
        { label: '-22 clout', tone: 'neg' },
        { label: '-15 karma', tone: 'neg' },
      ],
    });
  }

  if (g.initiationType === 'jump_in') {
    const dmg = 18 + Math.floor(rng() * 18);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 2);
    if (p.hp < 55 && p.scars < 3) p.scars += 1;
    p.gangId = g.id;
    p.streetRankIndex = 1;
    p.clout += isDefecting ? 6 : 18;
    p.heat = clamp(p.heat + 12, 0, 100);
    p.activeInitiation = null;
    next.banners.unshift({ id: uid('bn'), title: isDefecting ? `Betrayed ${oldG?.tag ?? ''} -> ${g.tag}` : `Jumped Into ${g.name}`, detail: 'Earned colors on concrete.', tone: 'brick' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${g.name} Block`,
      title: `Jumped Into ${g.name}`,
      body: `Two members swung for sixty straight seconds behind the brick alley. You never hit the pavement—they handed you the ${g.tag} bandana right after.`,
      quote: 'You stood tall. Welcome home.',
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: `+${isDefecting ? 6 : 18} clout`, tone: 'gold' }, { label: g.tag, tone: 'purple' }],
    });
    return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: isDefecting ? `Blood Betrayal complete! Survived ${g.name} jump-in.` : `Survived the jump-in! Joined ${g.name}.` };
  }

  if (g.initiationType === 'vouch' && sponsor) {
    p.gangId = g.id;
    p.streetRankIndex = 1;
    p.clout += isDefecting ? 4 : 12;
    p.activeInitiation = null;
    next.banners.unshift({ id: uid('bn'), title: isDefecting ? `Defected to ${g.name}` : `Vouched Into ${g.name}`, detail: `Sponsored by ${sponsor.name}.`, tone: isDefecting ? 'brick' : 'emerald' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${g.name} Stoop`,
      title: `${sponsor.name} Vouched You In`,
      body: `${sponsor.name} put ${pronouns(sponsor.gender).poss} word on the table before the seniors. You walked out wearing the ${g.tag} colors.`,
      quote: 'My word covers yours. Don’t make me regret it.',
      speakerName: sponsor.name,
      speakerId: sponsor.id,
      deltas: [{ label: g.tag, tone: 'pos' }, { label: `+${isDefecting ? 4 : 12} clout`, tone: 'gold' }],
    });
    return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: `${sponsor.name} vouched you into ${g.name}!` };
  }

  if (g.initiationType === 'clout') {
    p.gangId = g.id;
    p.streetRankIndex = 1;
    p.clout += isDefecting ? 4 : 10;
    p.activeInitiation = null;
    next.banners.unshift({ id: uid('bn'), title: isDefecting ? `Defected to ${g.name}` : `Inducted: ${g.name}`, detail: 'Rep spoke loud enough.', tone: isDefecting ? 'brick' : 'purple' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${g.name} Corner`,
      title: `Earned Colors With ${g.name}`,
      body: 'Your name already echoed across Commercial. Seniors skipped the jumping and passed you a clean bandana.',
      deltas: [{ label: g.tag, tone: 'purple' }, { label: `+${isDefecting ? 4 : 10} clout`, tone: 'gold' }],
    });
    return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: isDefecting ? `Defected into ${g.name}!` : `Inducted into ${g.name}!` };
  }

  // tax_run
  const buyInFee = Math.round(1200 * (1 - Math.min(0.2, (p.skills?.music ?? 0) * 0.002)));
  if (!hasCar) p.cash -= buyInFee;
  p.gangId = g.id;
  p.streetRankIndex = 1;
  p.clout += isDefecting ? 4 : 12;
  p.activeInitiation = null;
  next.banners.unshift({ id: uid('bn'), title: isDefecting ? `Defected to ${g.name}` : `Joined ${g.name}`, detail: hasCar ? 'Whip earned your seat.' : `Dropped $${buyInFee} tribute.`, tone: isDefecting ? 'brick' : 'gold' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    location: `${g.name} Lot`,
    title: `Bought Into ${g.name}`,
    body: hasCar ? 'Pulling up with your own keys convinced the crew you move smart.' : `Dropped $${buyInFee} cleanly on the hood and earned runner status.`,
    deltas: [{ label: g.tag, tone: 'gold' }, ...(hasCar ? [] : [{ label: `-$${buyInFee}`, tone: 'neg' as const }])],
  });
  return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: isDefecting ? `Defected into ${g.name}!` : `Joined ${g.name}!` };
}

export function stepDownFromGang(prev: GameState): GameState {
  if (!prev.player.gangId) return prev;
  const next = cloneGameState(prev);
  const p = next.player;
  const g = next.gangs.find((x) => x.id === p.gangId);
  const rng = createRng(next.city.seed + next.turn * 71 + p.clout);
  if (g) {
    const wasBoss = g.leaderName === p.name || p.streetRankIndex >= 5;
    g.grudge = 'tension';
    g.relation = clamp(g.relation - 24, -100, 100);
    g.defectedBlockedUntil = Math.max(g.defectedBlockedUntil ?? 0, next.turn + 4);
    g.leaders = (g.leaders ?? []).filter((l) => l.name !== p.name && l.npcId !== 'player');
    if (wasBoss) {
      const successor = promoteSuccessorFromMembers(next, g, rng);
      if (!successor) {
        g.leaderName = '';
        g.leaderVacancyUntilTurn = next.turn + 2;
      }
    }
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${g.name} Block`,
      title: `Stepped Down From ${g.name}`,
      body: 'Folded your bandana on the counter and walked away. Some heads respected it; others stayed quiet.',
      deltas: [{ label: 'solo', tone: 'neutral' }, { label: '-14 clout', tone: 'neg' }],
    });
  }
  p.gangId = null;
  p.streetRankIndex = 0;
  p.clout = Math.max(0, p.clout - 14);
  return next;
}


/* ============================================================================
   BITLIFE-STYLE LIFE ACTIVITIES (MIND, HEALTH, CRIME, SIDE HUSTLES & GAMBLING)
   ============================================================================ */

export type LifeActivityId =
  | 'meditate'
  | 'doctor'
  | 'therapy'
  | 'gym'
  | 'club'
  | 'delivery'
  | 'mixtape'
  | 'pickpocket'
  | 'shoplift'
  | 'porch_pirate'
  | 'burglary'
  | 'boost_car'
  | 'drug_corner'
  | 'extortion'
  | 'street_race'
  | 'armored_heist'
  | 'card_skimming'
  | 'crypto_flip'
  | 'front_skim'
  | 'bribe_heat'
  | 'lay_low_clean'
  // Pulse & Self-Care
  | 'block_cookout'
  | 'burner_swap'
  | 'soup_kitchen'
  | 'spar_pit'
  // Street Hustles
  | 'sneaker_resell'
  | 'backyard_cuts'
  | 'scrap_salvage'
  | 'finder_tip'
  // Underworld Ops
  | 'chop_shop'
  | 'fence_goods'
  | 'scanner_sweep'
  | 'frame_rival'
  | 'cut_power'
  // Crisis Survival
  | 'loot_store'
  | 'sell_generators'
  | 'run_checkpoint'
  | 'fortify_block'
  | 'broker_calm'
  | 'sandbag_block'
  | 'salvage_flood'
  | 'rescue_locals'
  | 'clear_infected'
  | 'scavenge_meds'
  | 'excavate_shop'
  | 'aid_rubble'
  | 'crack_atm'
  | 'flip_radios'
  | 'end_days_party'
  | 'settle_scores';

export function executeLifeActivity(prev: GameState, act: LifeActivityId): GameState {
  if (prev.prison) return prev;
  if (act === 'fortify_block') {
    const res = fortifyAllPropertiesState(prev);
    return res.ok ? res.state : prev;
  }
  if (!canUseTurnAction(prev, `life:${act}`, 1)) return prev;
  const next = cloneGameState(prev);
  recordTurnAction(next, `life:${act}`);
  const p = next.player;
  const rng = createRng(next.city.seed + next.turn * 47 + Math.floor(Math.random() * 999));
  const carry = getCarryWeapon(next);
  const wepBonus = carry ? carry.damage * 0.004 : 0;
  const studioMod = next.city.activeModifier === 'studio_boom' ? 1.4 : 1;
  const perc = getPerceptionBonus(p);
  const k = p.karma ?? 0;
  const streetBonus = (p.skills?.street ?? 0) * 0.003;
  const techBonus = (p.skills?.tech ?? 0) * 0.0032;
  const bizBonus = (p.skills?.business ?? 0) * 0.0032;

  let title = '';
  let body = '';
  let category: FeedCategory = 'life';
  const deltas: StatDelta[] = [];

  switch (act) {
    case 'meditate':
      p.stress = clamp(p.stress - 22, 0, 100);
      p.heat = clamp(p.heat - 4, 0, 100);
      p.karma = clamp(k + 2, -100, 100);
      title = 'Quiet Hour & Breathing';
      body = 'Turned your phone facedown and cleared your head away from street noise.';
      deltas.push({ label: '-22 stress', tone: 'pos' }, { label: '-4 heat', tone: 'pos' });
      break;
    case 'doctor': {
      const fee = getKarmaPrice(65, k, 'clean');
      if (p.cash + p.bank < fee) return prev;
      const fromCash = Math.min(p.cash, fee);
      p.cash -= fromCash;
      p.bank -= fee - fromCash;
      p.hp = p.maxHp;
      p.bruises = 0;
      const cleared: string[] = [];
      for (const c of [...(p.conditions ?? [])]) {
        if (c.kind === 'physical') {
          if (c.treated && (c.id === 'cold' || c.id === 'flu')) {
            p.conditions = (p.conditions ?? []).filter((x) => x.id !== c.id);
            cleared.push(`${c.label} cleared`);
          } else {
            c.treated = true;
            cleared.push(`${c.label} treated`);
          }
        }
      }
      if (p.injuries && p.injuries.length > 0) {
        for (const inj of p.injuries) {
          if (inj.monthsLeft > 0) {
            inj.monthsLeft = Math.max(0, inj.monthsLeft - 1);
            inj.rehabbed = true;
          }
        }
        p.injuries = p.injuries.filter((i) => i.monthsLeft > 0 || i.permanent);
      }
      if (p.body && (p.body.gearStack ?? 0) > 0) {
        p.body.gearStack = Math.max(0, (p.body.gearStack ?? 0) - 1);
        if (p.body.gearStack === 0) p.body.gearSource = null;
        cleared.push('heart strain eased');
      }
      title = 'Full Mercy Clinic Checkup';
      body =
        cleared.length > 0
          ? `Doctor ran full labs, patched bruises, and treated ${cleared.join(', ')}.`
          : fee < 65
            ? 'Nurse applied your community discount, checked vitals, and patched you clean.'
            : 'Stitches checked, blood pressure solid, walked out restored.';
      deltas.push({ label: `-$${fee}`, tone: 'neg' }, { label: 'full HP', tone: 'pos' });
      if (cleared.length > 0) deltas.push({ label: 'meds given', tone: 'blue' });
      break;
    }
    case 'therapy': {
      const fee = getKarmaPrice(80, k, 'clean');
      if (p.cash + p.bank < fee) return prev;
      const fromCash = Math.min(p.cash, fee);
      p.cash -= fromCash;
      p.bank -= fee - fromCash;
      p.stress = 0;
      p.karma = clamp(k + 3, -100, 100);
      for (const c of [...(p.conditions ?? [])]) {
        if (c.kind === 'mental') {
          if (c.treated) {
            p.conditions = (p.conditions ?? []).filter((x) => x.id !== c.id);
          } else {
            c.treated = true;
          }
        }
      }
      title = 'Talked With a Counselor';
      body = 'Dropped heavy noise off your chest and reset stress to zero.';
      deltas.push({ label: `-$${fee}`, tone: 'neg' }, { label: 'stress 0', tone: 'pos' });
      break;
    }
    case 'gym':
      if (p.cash < 20) return prev;
      p.cash -= 20;
      p.maxHp = Math.min(140, p.maxHp + 3);
      p.hp = clamp(p.hp + 8, 0, p.maxHp);
      p.food = clamp(p.food - 8, 0, 100);
      p.stress = clamp(p.stress - 12, 0, 100);
      title = 'Ironhouse Boxing Session';
      body = 'Hit the heavy bag six rounds and raised your toughness ceiling.';
      deltas.push({ label: '-$20', tone: 'neg' }, { label: '+3 maxHP', tone: 'pos' }, { label: '-12 stress', tone: 'pos' });
      break;
    case 'club':
      if (p.cash < 40) return prev;
      p.cash -= 40;
      p.stress = clamp(p.stress - 24, 0, 100);
      p.clout += 6;
      recordSubstanceUse(next, 'alcohol', { intensity: 0.75, sourceLabel: 'Night Out Downtown' });
      title = 'Night Out Downtown';
      body = 'Loud bass, warm lights, and fresh faces across the lounge.';
      deltas.push({ label: '-$40', tone: 'neg' }, { label: '-24 stress', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
      break;
    case 'delivery': {
      category = 'money';
      const pay = p.hasCar ? 95 : 55;
      p.cash += pay;
      p.food = clamp(p.food - 8, 0, 100);
      p.stress = clamp(p.stress + 5, 0, 100);
      p.karma = clamp(k + 2, -100, 100);
      title = p.hasCar ? 'Late-Night Delivery Route' : 'Bike Courier Run';
      body = 'Ran bags across Commercial and Suburbs without catching heat.';
      deltas.push({ label: `+$${pay}`, tone: 'pos' });
      break;
    }
    case 'mixtape': {
      category = 'money';
      const sales = Math.round((45 + Math.floor(rng() * 90) + (p.skills?.music ?? 0) * 1.4) * studioMod * getFocusStudioMult(next));
      p.cash += sales;
      p.clout += 9;
      title = 'Sold Mixtape Copies';
      body = 'Handed out burned USBs outside the barbershop and recording studio.';
      deltas.push({ label: `+$${sales}`, tone: 'pos' }, { label: '+9 clout', tone: 'gold' });
      break;
    }
    case 'pickpocket':
      category = 'conflict';
      p.karma = clamp(k - 4, -100, 100);
      recordPlayerCrime(p, 'misdemeanor');
      if (rng() < 0.62 + streetBonus) {
        const take = 35 + Math.floor(rng() * 75);
        p.cash += take;
        p.heat = clamp(p.heat + 8, 0, 100);
        title = 'Lifted a Wallet';
        body = 'Bumped shoulders cleanly near the bus stop.';
        deltas.push({ label: `+$${take}`, tone: 'pos' }, { label: '+8 heat', tone: 'heat' });
      } else {
        p.heat = clamp(p.heat + 16, 0, 100);
        title = 'Caught Reaching';
        body = 'Mark yelled loud across the intersection; you sprinted away empty-handed.';
        deltas.push({ label: '+16 heat', tone: 'heat' });
      }
      break;
    case 'shoplift':
      category = 'conflict';
      p.karma = clamp(k - 4, -100, 100);
      recordPlayerCrime(p, 'misdemeanor');
      if (rng() < 0.68 + streetBonus) {
        const take = 45 + Math.floor(rng() * 65);
        p.cash += take;
        p.heat = clamp(p.heat + 6, 0, 100);
        title = 'Flipped Store Merch';
        body = 'Walked past security calm and moved the haul on the block.';
        deltas.push({ label: `+$${take}`, tone: 'pos' }, { label: '+6 heat', tone: 'heat' });
      } else {
        p.heat = clamp(p.heat + 18, 0, 100);
        title = 'LP Chased You Out';
        body = 'Dropped the bag by the curb as sirens rolled up.';
        deltas.push({ label: '+18 heat', tone: 'heat' });
      }
      break;
    case 'porch_pirate':
      category = 'conflict';
      p.karma = clamp(k - 6, -100, 100);
      recordPlayerCrime(p, 'misdemeanor');
      if (rng() < 0.66 + streetBonus) {
        const haul = 60 + Math.floor(rng() * 110);
        p.cash += haul;
        p.heat = clamp(p.heat + 10, 0, 100);
        title = 'Grabbed Suburbs Delivery';
        body = 'Snatched an Amazon box before the ring cam caught plates.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+10 heat', tone: 'heat' });
      } else {
        p.heat = clamp(p.heat + 20, 0, 100);
        title = 'Caught on Doorbell Cam';
        body = 'Homeowner shouted from the upstairs window; dipped fast.';
        deltas.push({ label: '+20 heat', tone: 'heat' });
      }
      break;
    case 'burglary':
      category = 'conflict';
      p.karma = clamp(k - 10, -100, 100);
      recordPlayerCrime(p, 'burglary');
      if (rng() < 0.46 + wepBonus + streetBonus + techBonus * 0.75) {
        const haul = Math.round((220 + Math.floor(rng() * 280)) * getFocusHeistBonus(next));
        p.cash += haul;
        p.heat = clamp(p.heat + 22, 0, 100);
        p.clout += 14;
        title = 'Hit a Vacant Duplex';
        body = (p.skills?.tech ?? 0) >= 20 ? 'Looped the keypad sensor cleanly and cleared jewelry + cash.' : 'Pried the back screen quietly and cleared jewelry + cash.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+22 heat', tone: 'heat' }, { label: '+14 clout', tone: 'gold' });
      } else {
        p.hp = clamp(p.hp - 18, 1, p.maxHp);
        p.heat = clamp(p.heat + 28, 0, 100);
        title = 'Alarm Tripped!';
        body = 'Broke out the side window scraping glass with blue lights closing in.';
        deltas.push({ label: '-18 hp', tone: 'neg' }, { label: '+28 heat', tone: 'heat' });
      }
      break;
    case 'boost_car':
      category = 'conflict';
      p.karma = clamp(k - 12, -100, 100);
      recordPlayerCrime(p, 'gta');
      if (rng() < 0.4 + (p.hasCar ? 0.1 : 0) + streetBonus + techBonus) {
        const haul = Math.round((340 + Math.floor(rng() * 380)) * getFocusHeistBonus(next));
        p.cash += haul;
        p.heat = clamp(p.heat + 26, 0, 100);
        p.clout += 16;
        markActiveVehicleHot(next);
        if (p.skills) p.skills.tech = clamp((p.skills.tech ?? 8) + 2, 0, 100);
        title = 'Boosted & Chopped a Whip';
        body = 'Bypassed the key fob signal and moved plates through a back bay off Main St.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+26 heat', tone: 'heat' });
      } else {
        p.heat = clamp(p.heat + 32, 0, 100);
        title = 'Tracker Pinged!';
        body = 'Bailed two blocks before patrol boxed in the ramp.';
        deltas.push({ label: '+32 heat', tone: 'heat' });
      }
      break;
    case 'drug_corner':
      category = 'conflict';
      p.karma = clamp(k - 8, -100, 100);
      recordPlayerCrime(p, 'drugs');
      if (rng() < 0.7 + streetBonus) {
        const haul = 95 + Math.floor(rng() * 95) + (p.gangId ? 30 : 0);
        p.cash += haul;
        p.heat = clamp(p.heat + 14, 0, 100);
        p.clout += 6;
        if (!p.skills) p.skills = defaultSkills();
        p.skills.street = clamp(p.skills.street + 2, 0, 100);
        title = 'Worked the Trap Corner';
        body = 'Moved hand-to-hands cleanly near the laundromat vents until dusk.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+14 heat', tone: 'heat' }, { label: '+6 clout', tone: 'gold' });
      } else {
        p.heat = clamp(p.heat + 24, 0, 100);
        p.stress = clamp(p.stress + 12, 0, 100);
        title = 'Undercover Spooked the Block';
        body = 'Tossed the stash over a chain-link fence when an unmarked Crown Vic slowed down.';
        deltas.push({ label: '+24 heat', tone: 'heat' });
      }
      break;
    case 'extortion':
      category = 'conflict';
      if (!carry && perc.intimidateBonus < 10 && !p.gangId) return prev;
      p.karma = clamp(k - 12, -100, 100);
      recordPlayerCrime(p, 'robbery');
      if (rng() < 0.62 + perc.fightBonus + wepBonus) {
        const haul = 120 + Math.floor(rng() * 110);
        p.cash += haul;
        p.clout += 11;
        p.heat = clamp(p.heat + 18, 0, 100);
        title = 'Collected Protection Envelope';
        body = 'Walked out the back door of the storefront with folded twenties.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+11 clout', tone: 'gold' }, { label: '+18 heat', tone: 'heat' });
      } else {
        p.heat = clamp(p.heat + 26, 0, 100);
        p.hp = clamp(p.hp - 12, 1, p.maxHp);
        title = 'Clerk Pulled a Bat';
        body = 'Shop owner slammed the panic button and swung straight across the counter.';
        deltas.push({ label: '-12 hp', tone: 'neg' }, { label: '+26 heat', tone: 'heat' });
      }
      break;
    case 'street_race': {
      const veh = p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded);
      if (!veh || p.cash < 40) return prev;
      category = 'money';
      p.cash -= 40;
      damageActiveVehicle(next, 12);
      const crashed = veh.condition <= 0 || (veh.condition <= 20 && rng() < 0.28);
      if (crashed) {
        const wreckedName = veh.name;
        p.vehicles = p.vehicles.filter((x) => x.id !== veh.id);
        const backup = p.vehicles.find((x) => !x.impounded);
        p.activeVehicleId = backup?.id ?? null;
        p.hasCar = Boolean(p.activeVehicleId);
        p.hp = clamp(p.hp - 24, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 2);
        p.heat = clamp(p.heat + 18, 0, 100);
        if (!p.injuries) p.injuries = [];
        p.injuries.push(createInjury('ambush', rng));
        next.banners.unshift({ id: uid('bn'), title: 'Whip Totaled!', detail: `${wreckedName} wrapped around a light pole.`, tone: 'brick' });
        title = `Totaled ${wreckedName} in Race Crash!`;
        body = 'Clipped a wet curb at 95 MPH and rolled sparks across Commercial. Walked away busted before sirens arrived.';
        deltas.push({ label: `${wreckedName} totaled`, tone: 'neg' }, { label: '-24 hp', tone: 'neg' }, { label: '+18 heat', tone: 'heat' });
        break;
      }
      const winChance = clamp(0.42 + veh.speedBonus * 0.14 + (veh.condition < 40 ? -0.15 : 0), 0.2, 0.9);
      if (rng() < winChance) {
        const pot = 160 + veh.speedBonus * 48;
        p.cash += pot;
        p.clout += 14;
        p.heat = clamp(p.heat + 12, 0, 100);
        title = `Won Underground Race (${veh.name})`;
        body = `Pulled three car lengths down Commercial under sodium streetlights (+$${pot - 40} net).`;
        deltas.push({ label: `+$${pot - 40}`, tone: 'pos' }, { label: '+14 clout', tone: 'gold' }, { label: '-12% car', tone: 'neutral' });
      } else {
        p.heat = clamp(p.heat + 10, 0, 100);
        title = `Lost Sprint (${veh.name})`;
        body = 'Spun tires off the line and watched taillights disappear down the avenue.';
        deltas.push({ label: '-$40', tone: 'neg' }, { label: '-12% car', tone: 'neutral' });
      }
      break;
    }
    case 'armored_heist': {
      if (!carry || carry.maxAmmo <= 0 || (p.streetRankIndex < 2 && p.clout < 75 && (p.skills?.street ?? 0) < 35)) {
        return prev;
      }
      category = 'conflict';
      p.karma = clamp(k - 22, -100, 100);
      recordPlayerCrime(p, 'robbery');
      if (carry.ammo > 0) carry.ammo = Math.max(0, carry.ammo - Math.min(3, carry.ammo));
      markCarryWeaponHot(next, 1);
      markActiveVehicleHot(next);
      const wear = damageCarryWeapon(next, 14, rng);
      const odds = clamp(0.38 + wepBonus + streetBonus + techBonus * 0.6 + (p.hasCar ? 0.1 : 0) - (wear.jammed ? 0.2 : 0), 0.15, 0.86);
      if (!wear.jammed && rng() < odds) {
        const haul = 460 + Math.floor(rng() * 390);
        p.cash += haul;
        p.clout += 28;
        p.heat = clamp(p.heat + 36, 0, 100);
        next.banners.unshift({ id: uid('bn'), title: 'Armored Score!', detail: `+$${haul} cash`, tone: 'gold' });
        title = `Hit Armored Courier (${carry.name})`;
        body = 'Boxed the van near the freight ramp, cracked two dye-free bags, and vanished.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+28 clout', tone: 'gold' }, { label: '+36 heat', tone: 'heat' });
      } else {
        p.hp = clamp(p.hp - 28, 0, p.maxHp);
        p.heat = clamp(p.heat + 42, 0, 100);
        p.bruises = Math.min(3, p.bruises + 2);
        title = wear.jammed ? `${wear.name ?? 'Weapon'} Jammed on the Score!` : 'Heist Went Sideways!';
        body = 'Guards returned fire immediately off the loading dock. Limped away empty-handed.';
        deltas.push({ label: '-28 hp', tone: 'neg' }, { label: '+42 heat', tone: 'heat' });
      }
      break;
    }
    case 'card_skimming': {
      category = 'conflict';
      p.karma = clamp(k - 8, -100, 100);
      recordPlayerCrime(p, 'fraud');
      if (!p.skills) p.skills = defaultSkills();
      if (rng() < 0.56 + techBonus) {
        const take = Math.round((80 + (p.skills.tech ?? 8) * 2.4 + rng() * 65) * getFocusTechBonus(next));
        p.cash += take;
        p.heat = clamp(p.heat + 12, 0, 100);
        p.skills.tech = clamp((p.skills.tech ?? 8) + 3, 0, 100);
        title = 'Swiped & Cloned ATM Cards';
        body = 'Pulled mag-stripe dumps off a Commercial pump and cashed out before dawn.';
        deltas.push({ label: `+$${take}`, tone: 'pos' }, { label: '+3 tech', tone: 'blue' }, { label: '+12 heat', tone: 'heat' });
      } else {
        p.heat = clamp(p.heat + 20, 0, 100);
        p.stress = clamp(p.stress + 8, 0, 100);
        title = 'Skimmer Hardware Flagged';
        body = 'Bank camera zoomed right past the hood. Burned the reader and walked off.';
        deltas.push({ label: '+20 heat', tone: 'heat' });
      }
      break;
    }
    case 'crypto_flip': {
      if (p.cash + p.bank < 60) return prev;
      category = 'money';
      const fromBank = Math.min(p.bank, 60);
      p.bank -= fromBank;
      p.cash -= 60 - fromBank;
      if (!p.skills) p.skills = defaultSkills();
      const winOdds = clamp(0.42 + techBonus * 0.7 + bizBonus * 0.7, 0.35, 0.78);
      if (rng() < winOdds) {
        const gain = 115 + Math.round((p.skills.tech + p.skills.business) * 1.1 + rng() * 80);
        p.bank += gain;
        p.skills.tech = clamp((p.skills.tech ?? 8) + 2, 0, 100);
        p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
        title = 'Clean On-Chain Token Flip';
        body = `Entered early liquidity and cashed out +$${gain - 60} net profit straight to First Civic Bank.`;
        deltas.push({ label: `+$${gain - 60} net`, tone: 'blue' }, { label: '+tech/biz', tone: 'pos' });
      } else {
        p.stress = clamp(p.stress + 10, 0, 100);
        title = 'Dev Rugged the Liquidity Pool';
        body = 'Watched charts candle straight to zero while coffee got cold (-$60).';
        deltas.push({ label: '-$60', tone: 'neg' }, { label: '+10 stress', tone: 'neutral' });
      }
      break;
    }
    case 'front_skim': {
      const hasFront = next.properties.some((pr) => pr.isFront);
      if (!hasFront && (p.skills?.business ?? 0) < 25) return prev;
      category = 'money';
      recordPlayerCrime(p, 'fraud');
      if (!p.skills) p.skills = defaultSkills();
      const cut = 110 + Math.round((p.skills.business ?? 8) * 2.1 + (hasFront ? 45 : 0));
      p.cash += cut;
      p.heat = clamp(p.heat + 10, 0, 100);
      p.skills.business = clamp((p.skills.business ?? 8) + 3, 0, 100);
      title = hasFront ? 'Skimmed Off-Book Invoices' : 'Ghost Consulting Billing';
      body = 'Padded clean vendor invoices and pocketed unrecorded surplus off the books.';
      deltas.push({ label: `+$${cut}`, tone: 'pos' }, { label: '+3 business', tone: 'blue' }, { label: '+10 heat', tone: 'heat' });
      break;
    }
    case 'bribe_heat': {
      if (p.cash < 130) return prev;
      category = 'law';
      p.cash -= 130;
      p.heat = clamp(p.heat - 28, 0, 100);
      p.karma = clamp(k - 4, -100, 100);
      title = 'Greased Precinct Sergeant';
      body = p.wantedFugitive
        ? 'Paid off patrol eyes to cool heat, though your County escape warrant stays active downtown.'
        : 'Dropped a thick white envelope beside the diner booth. Certain files vanished off the clipboard.';
      deltas.push({ label: '-$130', tone: 'neg' }, { label: '-28 heat', tone: 'pos' });
      break;
    }
    case 'lay_low_clean': {
      if (p.cash < 35) return prev;
      p.cash -= 35;
      p.heat = clamp(p.heat - 16, 0, 100);
      p.stress = clamp(p.stress - 14, 0, 100);
      p.hp = clamp(p.hp + 8, 0, p.maxHp);
      title = 'Stayed Indoors Off Radar';
      body = 'Stocked groceries, killed porch lights, and let patrol rotations move elsewhere.';
      deltas.push({ label: '-$35', tone: 'neg' }, { label: '-16 heat', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
      break;
    }

    /* ---------------- NEW PULSE & SELF-CARE ---------------- */
    case 'block_cookout': {
      if (p.cash < 45) return prev;
      p.cash -= 45;
      p.food = clamp(p.food + 35, 0, 100);
      p.stress = clamp(p.stress - 22, 0, 100);
      p.clout += 10;
      p.karma = clamp(k + 5, -100, 100);
      adjustCityChaos(next, -4);
      let boosted = 0;
      for (const npc of next.npcs) {
        if (npc.alive && !npc.inPrison && !npc.cutOff && (npc.group === 'family' || npc.group === 'homie')) {
          npc.bond = clamp(npc.bond + 6, -100, 100);
          boosted++;
        }
      }
      title = 'Hosted Block Cookout';
      body = `Lit charcoal beside the curb and fed ${Math.max(4, boosted + 3)} neighbors hot ribs and cold sodas.`;
      deltas.push({ label: '-$45', tone: 'neg' }, { label: '+10 clout', tone: 'gold' }, { label: '+6 bond all', tone: 'pos' }, { label: '-4 chaos', tone: 'pos' });
      break;
    }
    case 'burner_swap': {
      if (p.cash < 25) return prev;
      category = 'law';
      p.cash -= 25;
      p.heat = clamp(p.heat - 10, 0, 100);
      p.stress = clamp(p.stress - 6, 0, 100);
      if (p.skills) p.skills.tech = clamp((p.skills.tech ?? 8) + 2, 0, 100);
      title = 'Swapped Prepaid Burner';
      body = 'Snapped the old SIM card in half over a storm drain and spun up a clean flip line.';
      deltas.push({ label: '-$25', tone: 'neg' }, { label: '-10 heat', tone: 'pos' }, { label: '+2 tech', tone: 'blue' });
      break;
    }
    case 'soup_kitchen': {
      category = 'life';
      p.food = clamp(p.food + 14, 0, 100);
      p.karma = clamp(k + 10, -100, 100);
      p.clout += 4;
      p.heat = clamp(p.heat - 5, 0, 100);
      adjustCityChaos(next, -2);
      title = 'Volunteered at Food Line';
      body = 'Served hot trays beside church elders and earned real goodwill across the block.';
      deltas.push({ label: '+10 karma', tone: 'pos' }, { label: '+14 food', tone: 'pos' }, { label: '-5 heat', tone: 'pos' });
      break;
    }
    case 'spar_pit': {
      if (p.cash < 15) return prev;
      p.cash -= 15;
      p.hp = clamp(p.hp - 6, 1, p.maxHp);
      p.maxHp = Math.min(145, p.maxHp + 4);
      p.clout += 7;
      if (!p.skills) p.skills = defaultSkills();
      p.skills.street = clamp((p.skills.street ?? 10) + 4, 0, 100);
      title = 'Back-Alley Sparring Pit';
      body = 'Went three bare-knuckle rounds behind the auto bay. Took a lip split but sharpened your hands.';
      deltas.push({ label: '-$15', tone: 'neg' }, { label: '+4 street', tone: 'gold' }, { label: '+4 maxHP', tone: 'pos' });
      break;
    }

    /* ---------------- NEW STREET HUSTLES ---------------- */
    case 'sneaker_resell': {
      if (p.cash < 80) return prev;
      category = 'money';
      p.cash -= 80;
      if (!p.skills) p.skills = defaultSkills();
      const hit = rng() < clamp(0.62 + bizBonus, 0.45, 0.9);
      if (hit) {
        const profit = 135 + Math.round((p.skills.business ?? 8) * 1.4 + rng() * 65);
        p.cash += profit;
        p.fresh = clamp(p.fresh + 8, 0, 100);
        p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
        title = 'Flipped Limited Sneaker Drop';
        body = `Scored two deadstock pairs early and moved them on the avenue for +$${profit - 80} net.`;
        deltas.push({ label: `+$${profit - 80} net`, tone: 'pos' }, { label: '+8 fresh', tone: 'gold' });
      } else {
        const salvage = 55;
        p.cash += salvage;
        p.stress = clamp(p.stress + 8, 0, 100);
        title = 'Brick Pair Resell';
        body = 'Hype cooled overnight and you had to dump both boxes under retail (-$25 net).';
        deltas.push({ label: '-$25 net', tone: 'neg' });
      }
      break;
    }
    case 'backyard_cuts': {
      category = 'money';
      const cutPay = 45 + Math.round((p.skills?.street ?? 8) * 0.8 + (p.fresh ?? 50) * 0.3);
      p.cash += cutPay;
      p.clout += 5;
      p.fresh = clamp(p.fresh + 4, 0, 100);
      title = 'Porch Clippers & Fades';
      body = 'Set a folding chair under the awning and lined up half the block till sunset.';
      deltas.push({ label: `+$${cutPay}`, tone: 'pos' }, { label: '+5 clout', tone: 'gold' });
      break;
    }
    case 'scrap_salvage': {
      category = 'money';
      const scrapPay = 48 + Math.floor(rng() * 62);
      p.cash += scrapPay;
      p.food = clamp(p.food - 8, 0, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      title = 'Hauled Copper & Scrap';
      body = 'Pulled clean wire and cast iron out of condemned lots and cashed out at the weigh bridge.';
      deltas.push({ label: `+$${scrapPay}`, tone: 'pos' }, { label: '-8 food', tone: 'neutral' });
      break;
    }
    case 'finder_tip': {
      category = 'money';
      const tipPay = 60 + Math.floor(rng() * 36);
      p.cash += tipPay;
      p.nextPropDiscountPct = 15;
      if (!p.skills) p.skills = defaultSkills();
      p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
      title = 'Real Estate Bird-Dog Tip';
      body = `Delivered a distress lead to an investor (+$${tipPay}) and locked a 15% discount on your next deed.`;
      deltas.push({ label: `+$${tipPay}`, tone: 'pos' }, { label: '15% off next property', tone: 'gold' });
      break;
    }

    /* ---------------- NEW UNDERWORLD OPS ---------------- */
    case 'chop_shop': {
      const targetVeh = p.vehicles.find((v) => v.id === p.activeVehicleId && !v.impounded) ?? p.vehicles.find((v) => !v.impounded);
      if (!targetVeh) return prev;
      category = 'conflict';
      const cashOut = Math.max(120, Math.round(targetVeh.value * 0.68 + (p.skills?.tech ?? 8) * 3));
      const vName = targetVeh.name;
      p.vehicles = p.vehicles.filter((v) => v.id !== targetVeh.id);
      if (p.activeVehicleId === targetVeh.id) {
        const nextVeh = p.vehicles.find((v) => !v.impounded) ?? null;
        p.activeVehicleId = nextVeh?.id ?? null;
        p.hasCar = Boolean(p.activeVehicleId);
      }
      p.cash += cashOut;
      p.heat = clamp(p.heat + 12, 0, 100);
      p.karma = clamp(k - 8, -100, 100);
      recordPlayerCrime(p, 'gta');
      title = `Stripped ${vName} for Parts`;
      body = `Rolled ${vName} into a dark garage bay and parted engine, rims, and stereo before midnight.`;
      deltas.push({ label: `+$${cashOut}`, tone: 'pos' }, { label: '+12 heat', tone: 'heat' });
      break;
    }
    case 'fence_goods': {
      if ((p.skills?.street ?? 0) < 12 && !p.gangId) return prev;
      category = 'conflict';
      p.karma = clamp(k - 6, -100, 100);
      recordPlayerCrime(p, 'misdemeanor');
      const take = 95 + Math.round((p.skills?.street ?? 10) * 1.9 + rng() * 55);
      p.cash += take;
      p.heat = clamp(p.heat + 10, 0, 100);
      p.clout += 6;
      title = 'Fenced Hot Electronics';
      body = 'Moved boxed tablets and studio mics out of a storage unit for quick street paper.';
      deltas.push({ label: `+$${take}`, tone: 'pos' }, { label: '+10 heat', tone: 'heat' }, { label: '+6 clout', tone: 'gold' });
      break;
    }
    case 'scanner_sweep': {
      if (p.cash < 40) return prev;
      category = 'law';
      p.cash -= 40;
      p.scannerActiveTurn = next.turn;
      p.heat = clamp(p.heat - 10, 0, 100);
      if (!p.skills) p.skills = defaultSkills();
      p.skills.tech = clamp((p.skills.tech ?? 8) + 2, 0, 100);
      title = 'Intercepted Precinct Channels';
      body = 'Tuned a trunk police scanner to dodge unmarked taskforce patrols and ambushes this month.';
      deltas.push({ label: '-$40', tone: 'neg' }, { label: '-10 heat', tone: 'pos' }, { label: 'ambush shield 1m', tone: 'blue' });
      break;
    }
    case 'frame_rival': {
      const gangs = next.gangs.filter((g) => g.isActive && g.id !== p.gangId);
      if (p.cash < 50 || gangs.length < 2) return prev;
      category = 'gang';
      p.cash -= 50;
      const g1 = gangs[0];
      const g2 = gangs[1];
      setGangTreaty(g1, g2, 'beef', next.turn);
      p.heat = clamp(p.heat + 12, 0, 100);
      p.clout += 8;
      p.karma = clamp(k - 12, -100, 100);
      adjustCityChaos(next, 12);
      title = `Staged False-Flag on ${g1.tag}`;
      body = `Paid a tagger and dropped stray shells pinning a corner shot on ${g1.name} vs ${g2.name}.`;
      deltas.push({ label: '-$50', tone: 'neg' }, { label: `${g1.tag}×${g2.tag} beef`, tone: 'heat' }, { label: '+12 chaos', tone: 'heat' });
      break;
    }
    case 'cut_power': {
      if ((p.skills?.tech ?? 0) < 15 && (p.skills?.street ?? 0) < 22) return prev;
      category = 'conflict';
      p.karma = clamp(k - 16, -100, 100);
      p.heat = clamp(p.heat + 22, 0, 100);
      p.clout += 14;
      recordPlayerCrime(p, 'burglary');
      const chaosNow = adjustCityChaos(next, 28);
      if (!next.city.activeCrisis && next.settings.crisisFrequency !== 'off' && (rng() < 0.72 || chaosNow >= 50)) {
        const blk = makeCrisisState('blackout', next, rng, 2);
        next.city.activeCrisis = blk;
        next.banners.unshift({ id: uid('bn'), title: CRISIS_META.blackout.title, detail: 'Substation sabotage dropped blocks dark!', tone: 'gold' });
      }
      title = 'Sabotaged District Substation';
      body = 'Cut transformer locks behind the rail yard. Streetlamps snapped black from Commercial to the Projects.';
      deltas.push({ label: '+28 chaos', tone: 'heat' }, { label: '+22 heat', tone: 'heat' }, { label: '+14 clout', tone: 'gold' });
      break;
    }

    /* ---------------- CRISIS SURVIVAL ---------------- */
    case 'loot_store': {
      const ck = next.city.activeCrisis?.kind;
      if (ck !== 'riot' && ck !== 'blackout' && ck !== 'armageddon' && ck !== 'asteroid' && ck !== 'solar_emp') return prev;
      category = 'conflict';
      p.karma = clamp(k - 14, -100, 100);
      recordPlayerCrime(p, 'burglary');
      adjustCityChaos(next, 8);
      const odds = clamp(0.66 + streetBonus + (ck === 'blackout' || ck === 'solar_emp' ? 0.1 : 0) - (ck === 'armageddon' ? 0.08 : 0), 0.35, 0.9);
      if (rng() < odds) {
        const haul = 140 + Math.floor(rng() * 190);
        p.cash += haul;
        p.heat = clamp(p.heat + 18, 0, 100);
        p.clout += 9;
        title = 'Cleared Shuttered Commercial Store';
        body = `Ducked beneath rolled steel in the ${ck.replace('_', ' ')} chaos and hauled cash drawer + boxed gear.`;
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+18 heat', tone: 'heat' }, { label: '+8 chaos', tone: 'heat' });
      } else {
        p.hp = clamp(p.hp - 16, 1, p.maxHp);
        p.heat = clamp(p.heat + 26, 0, 100);
        title = 'Caught by Armed Shop Crew';
        body = 'Buckshot cracked the awning as you sprinted empty-handed back down the alley.';
        deltas.push({ label: '-16 hp', tone: 'neg' }, { label: '+26 heat', tone: 'heat' });
      }
      break;
    }
    case 'sell_generators': {
      const ck = next.city.activeCrisis?.kind;
      if ((ck !== 'blackout' && ck !== 'armageddon' && ck !== 'solar_emp') || p.cash < 70) return prev;
      category = 'money';
      p.cash -= 70;
      const rev = 180 + Math.round((p.skills?.business ?? 10) * 1.9 + rng() * 75 + (ck === 'solar_emp' ? 40 : 0));
      p.cash += rev;
      p.karma = clamp(k + 3, -100, 100);
      if (!p.skills) p.skills = defaultSkills();
      p.skills.business = clamp((p.skills.business ?? 8) + 2, 0, 100);
      title = 'Flipped Portable Generators';
      body = `Delivered gas-powered inverters to dark corners and cleared +$${rev - 70} net profit.`;
      deltas.push({ label: `+$${rev - 70} net`, tone: 'pos' }, { label: '+2 business', tone: 'blue' });
      break;
    }
    case 'run_checkpoint': {
      const ck = next.city.activeCrisis?.kind;
      if (ck !== 'crackdown' && ck !== 'armageddon') return prev;
      category = 'conflict';
      p.karma = clamp(k - 10, -100, 100);
      recordPlayerCrime(p, 'drugs');
      const odds = clamp(0.48 + (p.hasCar ? 0.14 : 0) + streetBonus + (p.scannerActiveTurn === next.turn ? 0.15 : 0), 0.25, 0.88);
      if (rng() < odds) {
        const pay = 210 + Math.floor(rng() * 190);
        p.cash += pay;
        p.heat = clamp(p.heat + 22, 0, 100);
        p.clout += 14;
        title = 'Smuggled Past Taskforce Barricade';
        body = 'Threaded back service lanes around flares and moved sealed supply right to buyers.';
        deltas.push({ label: `+$${pay}`, tone: 'pos' }, { label: '+22 heat', tone: 'heat' }, { label: '+14 clout', tone: 'gold' });
      } else {
        p.hp = clamp(p.hp - 18, 1, p.maxHp);
        p.heat = clamp(p.heat + 32, 0, 100);
        title = 'Spike Strip Clip at Checkpoint!';
        body = 'Swung hard off the ramp with siren beams on your bumper and tore out empty-handed.';
        deltas.push({ label: '-18 hp', tone: 'neg' }, { label: '+32 heat', tone: 'heat' });
      }
      break;
    }
    case 'broker_calm': {
      if (!next.city.activeCrisis || (p.clout < 35 && k < 15)) return prev;
      if (next.city.activeCrisis.kind === 'asteroid') return prev;
      category = 'life';
      adjustCityChaos(next, -22);
      p.karma = clamp(k + 12, -100, 100);
      p.clout += 10;
      p.stress = clamp(p.stress - 8, 0, 100);
      if (next.city.activeCrisis.monthsLeft > 1) {
        next.city.activeCrisis.monthsLeft -= 1;
      } else {
        next.city.activeCrisis = null;
      }
      title = 'Brokered Community Stand-Down';
      body = 'Walked between angry crews and shopkeepers with respected elders and cooled the avenue down.';
      deltas.push({ label: '-22 chaos', tone: 'pos' }, { label: '-1m crisis', tone: 'gold' }, { label: '+12 karma', tone: 'pos' });
      break;
    }
    case 'sandbag_block': {
      if (next.city.activeCrisis?.kind !== 'tsunami' || p.cash < 45) return prev;
      category = 'life';
      p.cash -= 45;
      p.karma = clamp(k + 10, -100, 100);
      p.clout += 10;
      adjustCityChaos(next, -10);
      for (const pr of next.properties) {
        if (!isRecordInActiveSector(next, pr.sectorKey)) continue;
        pr.fortifiedTurns = Math.max(pr.fortifiedTurns ?? 0, 2);
        pr.damagedMonths = 0;
        pr.damageReason = undefined;
      }
      title = 'Sandbagged Curbside Seawalls';
      body = 'Stacked gravel sacks across cellar vents and shop thresholds, keeping floodwaters back for 2 months.';
      deltas.push({ label: '-$45', tone: 'neg' }, { label: '+10 karma', tone: 'pos' }, { label: '+10 clout', tone: 'gold' });
      break;
    }
    case 'salvage_flood': {
      if (next.city.activeCrisis?.kind !== 'tsunami') return prev;
      category = 'money';
      const hasBoat = (p.boats ?? []).length > 0;
      const odds = clamp(0.62 + (hasBoat ? 0.2 : 0) + streetBonus, 0.35, 0.92);
      if (rng() < odds) {
        const haul = 155 + Math.floor(rng() * 145) + (hasBoat ? 75 : 0);
        p.cash += haul;
        p.clout += 8;
        title = 'Dredged Harbor Shipping Crates';
        body = 'Hooked floating freight cases along the flooded pier wall before tide pulled them back out.';
        deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+8 clout', tone: 'gold' });
      } else {
        p.hp = clamp(p.hp - 14, 1, p.maxHp);
        p.stress = clamp(p.stress + 8, 0, 100);
        title = 'Submerged Timber Clip';
        body = 'Caught a drifting pier beam in chest-deep current and hauled back up empty-handed.';
        deltas.push({ label: '-14 hp', tone: 'neg' }, { label: '+8 stress', tone: 'neg' });
      }
      break;
    }
    case 'rescue_locals': {
      if (next.city.activeCrisis?.kind !== 'tsunami') return prev;
      category = 'social';
      p.karma = clamp(k + 16, -100, 100);
      p.clout += 14;
      p.stress = clamp(p.stress - 6, 0, 100);
      adjustCityChaos(next, -8);
      for (const n of next.npcs) {
        if (n.alive && !n.inPrison && isNpcInActiveSector(next, n) && n.group !== 'rival') {
          n.bond = clamp(n.bond + 4, -100, 100);
        }
      }
      title = 'Ferrying Flooded Residents Clear';
      body = 'Guided families and elders from first-floor stoops to dry high school bleachers.';
      deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '+14 clout', tone: 'gold' }, { label: '+4 block bond', tone: 'blue' });
      break;
    }
    case 'clear_infected': {
      if (next.city.activeCrisis?.kind !== 'zombie') return prev;
      category = 'conflict';
      const loaded = Boolean(carry && (carry.maxAmmo === 0 || carry.ammo > 0));
      if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
      if (carry) damageCarryWeapon(next, 6, rng);
      const odds = clamp((loaded ? 0.62 : 0.28) + wepBonus + streetBonus + perc.fightBonus, 0.2, 0.92);
      if (rng() < odds) {
        const loot = 135 + Math.floor(rng() * 140);
        p.cash += loot;
        p.clout += 18;
        p.karma = clamp(k + 8, -100, 100);
        adjustCityChaos(next, -10);
        title = `Cleared Infected Alley (${carry?.name ?? 'Fists'})`;
        body = 'Dropped a pack of sprinters pinning two storefronts shut and swept cash left behind the counter.';
        deltas.push({ label: `+$${loot}`, tone: 'pos' }, { label: '+18 clout', tone: 'gold' }, { label: '-10 chaos', tone: 'pos' });
      } else {
        const dmg = loaded ? 15 : 24;
        p.hp = clamp(p.hp - dmg, 1, p.maxHp);
        p.stress = clamp(p.stress + 12, 0, 100);
        title = 'Swarm Forced Retreat';
        body = loaded ? 'Clip ran dry halfway down the stairwell—fought back out bruised.' : 'Walkers closed fast with no loaded gun—escaped with gashes.';
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: '+12 stress', tone: 'neg' });
      }
      break;
    }
    case 'scavenge_meds': {
      if (next.city.activeCrisis?.kind !== 'zombie') return prev;
      category = 'life';
      if (rng() < 0.72 + techBonus) {
        p.hp = clamp(p.hp + 18, 1, p.maxHp);
        p.food = clamp(p.food + 16, 0, 100);
        p.stress = clamp(p.stress - 8, 0, 100);
        title = 'Raided Shuttered Urgent-Care Shelf';
        body = 'Slipped past hazard tape for sealed antibiotics, gauze packs, and emergency MRE rations.';
        deltas.push({ label: '+18 hp', tone: 'pos' }, { label: '+16 food', tone: 'pos' });
      } else {
        p.hp = clamp(p.hp - 12, 1, p.maxHp);
        p.stress = clamp(p.stress + 10, 0, 100);
        title = 'Alley Alarm Drew Walkers';
        body = 'Security glass tripped an alarm bell and brought footsteps sprinting down the hall.';
        deltas.push({ label: '-12 hp', tone: 'neg' });
      }
      break;
    }
    case 'excavate_shop': {
      if (next.city.activeCrisis?.kind !== 'quake') return prev;
      category = 'money';
      const odds = clamp(0.64 + streetBonus + bizBonus, 0.35, 0.9);
      if (rng() < odds) {
        const take = 145 + Math.floor(rng() * 155);
        p.cash += take;
        p.clout += 10;
        for (const pr of next.properties) {
          if (isRecordInActiveSector(next, pr.sectorKey) && (pr.damagedMonths ?? 0) > 0) {
            pr.damagedMonths = 0;
            pr.damageReason = undefined;
          }
        }
        title = 'Dug Out Cracked Storefronts';
        body = 'Jacked twisted shutters back up, cleared fractured brick off your leases, and pulled loose safes from dust.';
        deltas.push({ label: `+$${take}`, tone: 'pos' }, { label: 'repairs cleared', tone: 'gold' });
      } else {
        p.hp = clamp(p.hp - 14, 1, p.maxHp);
        title = 'Aftershock Dropped Lintels';
        body = 'A sharp jolt shook plaster and rebar down across the counter right as you crouched inside.';
        deltas.push({ label: '-14 hp', tone: 'neg' });
      }
      break;
    }
    case 'aid_rubble': {
      if (next.city.activeCrisis?.kind !== 'quake') return prev;
      category = 'social';
      p.karma = clamp(k + 16, -100, 100);
      p.clout += 14;
      p.stress = clamp(p.stress - 6, 0, 100);
      adjustCityChaos(next, -10);
      title = 'Pulled Neighbors From Rubble';
      body = 'Cleared collapsed porch beams with crowbars and got families out ahead of the gas leak.';
      deltas.push({ label: '+16 karma', tone: 'pos' }, { label: '+14 clout', tone: 'gold' }, { label: '-10 chaos', tone: 'pos' });
      break;
    }
    case 'crack_atm': {
      if (next.city.activeCrisis?.kind !== 'solar_emp') return prev;
      category = 'conflict';
      p.karma = clamp(k - 10, -100, 100);
      recordPlayerCrime(p, 'burglary');
      const odds = clamp(0.58 + streetBonus + techBonus, 0.3, 0.88);
      if (rng() < odds) {
        const cash = 165 + Math.floor(rng() * 145);
        p.cash += cash;
        p.heat = clamp(p.heat + 12, 0, 100);
        title = 'Popped Dead Street ATM Cassette';
        body = 'Cameras and silent alarms were fried stone-dead by the solar storm—took clean twenties with zero digital trace.';
        deltas.push({ label: `+$${cash} cash`, tone: 'pos' }, { label: '+12 heat', tone: 'heat' });
      } else {
        p.hp = clamp(p.hp - 12, 1, p.maxHp);
        p.heat = clamp(p.heat + 18, 0, 100);
        title = 'Night Watchman Spotted Prybar';
        body = 'An armored courier guard with a flashlight caught sparks flying off the ATM shroud.';
        deltas.push({ label: '-12 hp', tone: 'neg' }, { label: '+18 heat', tone: 'heat' });
      }
      break;
    }
    case 'flip_radios': {
      if (next.city.activeCrisis?.kind !== 'solar_emp' || p.cash < 50) return prev;
      category = 'money';
      p.cash -= 50;
      const rev = 155 + Math.round((p.skills?.tech ?? 8) * 2.1 + rng() * 65);
      p.cash += rev;
      if (!p.skills) p.skills = defaultSkills();
      p.skills.tech = clamp((p.skills.tech ?? 8) + 3, 0, 100);
      title = 'Flipped Hand-Crank Radios & Cash';
      body = `With cell towers dead across town, corners lined up for analog walkies (+$${rev - 50} net).`;
      deltas.push({ label: `+$${rev - 50} net`, tone: 'pos' }, { label: '+3 tech', tone: 'blue' });
      break;
    }
    case 'end_days_party': {
      if (next.city.activeCrisis?.kind !== 'asteroid') return prev;
      category = 'social';
      const spend = Math.min(p.cash, 90);
      p.cash -= spend;
      p.stress = clamp(p.stress - 32, 0, 100);
      p.clout += 18;
      p.karma = clamp(k + 8, -100, 100);
      for (const n of next.npcs) {
        if (n.alive && !n.inPrison) n.bond = clamp(n.bond + 10, -100, 100);
      }
      title = 'Rooftop Skyfire Block Party';
      body = 'Put every crate of drinks on ice while orange comet-light lit the skyline and everybody danced out the clock.';
      deltas.push({ label: '-32 stress', tone: 'pos' }, { label: '+18 clout', tone: 'gold' }, { label: '+10 city bond', tone: 'blue' });
      break;
    }
    case 'settle_scores': {
      if (next.city.activeCrisis?.kind !== 'asteroid') return prev;
      category = 'conflict';
      const haul = 280 + Math.floor(rng() * 240);
      p.cash += haul;
      p.clout += 24;
      p.heat = clamp(p.heat + 20, 0, 100);
      title = 'Cleared Abandoned Vaults Before Impact';
      body = 'While cruisers deserted downtown, you kicked in abandoned office doors and stacked loose bills nobody left behind.';
      deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+24 clout', tone: 'gold' });
      break;
    }
  }

  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  if (p.hp <= 0) {
    p.dead = true;
    p.causeOfDeath = `Fatally injured during ${title || 'street activity'}`;
    recordDeath(next);
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category,
    location: next.city.name,
    title,
    body,
    deltas,
  });
  return next;
}

export function playGambling(
  prev: GameState,
  game: 'dice' | 'blackjack' | 'lottery' | 'ceelo' | 'prop_bet',
  wager: number
): GameState {
  if (prev.prison) return prev;
  if (!Number.isFinite(wager) || prev.player.cash < wager || wager <= 0) return prev;
  const gKey = game === 'lottery' ? 'gamble:lottery' : 'gamble:table';
  const gMax = game === 'lottery' ? 1 : 3;
  if (!canUseTurnAction(prev, gKey, gMax)) return prev;
  const next = cloneGameState(prev);
  recordTurnAction(next, gKey);
  const p = next.player;
  p.cash -= wager;

  let won = 0;
  let title = '';
  let body = '';

  if (game === 'dice') {
    const r = 2 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6);
    if (r === 7 || r === 11) {
      won = wager * 2;
      title = `Street Dice — Rolled ${r} (WIN)`;
      body = `Double bills snatched off concrete (+$${won}).`;
    } else {
      title = `Street Dice — Rolled ${r} (LOSS)`;
      body = `Lost $${wager} behind the laundromat.`;
    }
  } else if (game === 'ceelo') {
    const roll3 = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)].sort((a, b) => a - b);
    let dice = roll3();
    for (let tries = 0; tries < 6; tries++) {
      const [a, b, c] = dice;
      if ((a === 4 && b === 5 && c === 6) || (a === b && b === c) || (a === 1 && b === 2 && c === 3) || a === b || b === c) break;
      dice = roll3();
    }
    const [a, b, c] = dice;
    if (a === 4 && b === 5 && c === 6) {
      won = Math.round(wager * 2.4);
      p.clout += 6;
      title = `High-Roller Cee-Lo — 4-5-6! (+$${won - wager})`;
      body = `Slammed three bones clean on the cardboard and swept the pot!`;
    } else if (a === b && b === c) {
      won = wager * 3;
      p.clout += 10;
      title = `High-Roller Cee-Lo — Trips ${a}-${a}-${a}! (+$${won - wager})`;
      body = `Hit trips in front of the whole stoop and doubled down the whole circle.`;
    } else if (a === 1 && b === 2 && c === 3) {
      title = `High-Roller Cee-Lo — 1-2-3 Bust`;
      body = `Crapped out cold on 1-2-3 in front of the circle (-$${wager}).`;
    } else {
      const pt = a === b ? c : b === c ? a : 3;
      const opp = 1 + Math.floor(Math.random() * 6);
      if (pt > opp || (pt === opp && Math.random() < 0.45)) {
        won = wager * 2;
        p.clout += 3;
        title = `Cee-Lo — Point ${pt} Beat ${opp} (WIN)`;
        body = `Shot point ${pt} clean and pocketed $${won}.`;
      } else {
        title = `Cee-Lo — Point ${pt} Lost to ${opp}`;
        body = `House rolled ${opp} over your ${pt} point (-$${wager}).`;
      }
    }
  } else if (game === 'prop_bet') {
    const winOdds = clamp(0.5 + ((p.skills?.street ?? 8) * 0.002), 0.48, 0.62);
    if (Math.random() < winOdds) {
      won = Math.round(wager * 1.85);
      p.clout += 4;
      title = 'Turf Prop Action — Cashed!';
      body = `Called the corner beef and weekend turnout dead right (+$${won - wager} net).`;
    } else {
      p.stress = clamp(p.stress + 6, 0, 100);
      title = 'Turf Prop Action — Burned';
      body = `Rumor went left at midnight and the bookie pocketed your $${wager}.`;
    }
  } else if (game === 'blackjack') {
    if (Math.random() < 0.48) {
      won = Math.round(wager * 2);
      title = 'Blackjack Hand — WIN';
      body = `Dealer busted over 21. Collected $${won}.`;
    } else {
      title = 'Blackjack Hand — BUST';
      body = `House flipped 20 and swept $${wager}.`;
    }
  } else {
    if (Math.random() < 0.04) {
      won = wager * 25;
      title = 'JACKPOT SCRATCHER!';
      body = `Hit big at the 24/7 corner counter for $${won}!`;
      next.banners.unshift({ id: uid('bn'), title: 'Lottery Hit!', detail: `+$${won}`, tone: 'gold' });
    } else {
      title = 'Lottery Ticket — Miss';
      body = `Tossed the losing slip in the bodega bin (-$${wager}).`;
    }
  }

  p.cash += won;
  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: game === 'lottery' ? '24/7 Corner Store' : game === 'ceelo' ? 'Alley Cardboard Ring' : 'Back Room Table',
    title,
    body,
    deltas: [{ label: won > 0 ? `+$${won - wager}` : `-$${wager}`, tone: won > 0 ? 'pos' : 'neg' }],
  });
  return next;
}

/* ============================================================================
   PATHFINDING & TURN LOOP
   ============================================================================ */

export function computeStreetPath(
  tiles: Tile[],
  startCol: number,
  startRow: number,
  endCol: number,
  endRow: number
): Array<{ col: number; row: number }> {
  if (startCol === endCol && startRow === endRow) return [];
  const gridSize = Math.max(1, Math.round(Math.sqrt(tiles.length)) || GRID_SIZE);
  const targetTile = getTile(tiles, endCol, endRow, gridSize);
  if (!targetTile || !targetTile.isWalkable) return [];

  const startKey = `${startCol},${startRow}`;
  const endKey = `${endCol},${endRow}`;
  const dist = new Map<string, number>([[startKey, 0]]);
  const prev = new Map<string, string>();
  const queue: Array<{ col: number; row: number; cost: number }> = [{ col: startCol, row: startRow, cost: 0 }];
  const visited = new Set<string>();
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    const key = `${cur.col},${cur.row}`;
    if (visited.has(key)) continue;
    visited.add(key);
    if (key === endKey) break;

    for (const [dc, dr] of dirs) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (nc < 0 || nc >= gridSize || nr < 0 || nr >= gridSize) continue;
      const nKey = `${nc},${nr}`;
      if (visited.has(nKey)) continue;
      const nTile = getTile(tiles, nc, nr, gridSize);
      if (!nTile || !nTile.isWalkable) continue;
      const stepCost =
        nKey === endKey
          ? 1
          : nTile.roadType === 'arterial' || nTile.roadType === 'bridge'
            ? 0.85
            : nTile.roadType === 'street'
              ? 1
              : nTile.roadType === 'alley' || nTile.roadType === 'footpath'
                ? 1.2
                : 2.3;
      const alt = cur.cost + stepCost;
      if (alt < (dist.get(nKey) ?? Infinity)) {
        dist.set(nKey, alt);
        prev.set(nKey, key);
        queue.push({ col: nc, row: nr, cost: alt });
      }
    }
  }

  const out: Array<{ col: number; row: number }> = [];
  let cursor: string | undefined = endKey;
  while (cursor && cursor !== startKey) {
    const [cs, rs] = cursor.split(',').map(Number);
    out.unshift({ col: cs, row: rs });
    cursor = prev.get(cursor);
  }
  return out;
}

export function advanceTurnState(prev: GameState): GameState {
  const next: GameState = cloneGameState(prev);
  next.turnActions = {};
  next.turn += 1;
  next.month += 1;
  if (next.month > 12) {
    next.month = 1;
    next.timeline_year += 1;
  }

  const cycle = next.month % 3;
  next.city.timeOfDay = cycle === 0 ? 'dusk' : cycle === 1 ? 'night' : 'day';
  next.city.autoLotTurn = next.turn;
  next.city.autoLot = generateAutoLot(next.city.seed, next.turn, next.timeline_year, next.city.autoLotRerolls ?? 0);
  next.player.ageMonths += 1;
  if (next.player.ageMonths >= 12) {
    next.player.ageMonths = 0;
    next.player.ageYears += 1;
  }
  const returnedLoanNpcId = next.player.carLoanNpcId ?? null;
  if (next.player.carLoanNpcId) {
    next.player.carLoanNpcId = null;
    next.player.hasCar = Boolean(next.player.activeVehicleId);
  }

  const rng = createRng(next.city.seed + next.turn * 1013);
  const newBanners: MilestoneBanner[] = [];
  const newEntries: FeedEntry[] = [];

  const addFeed = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => {
    newEntries.push({
      sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
      ...entry,
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
    });
  };
  const addBanner = (banner: Omit<MilestoneBanner, 'id'>) => {
    newBanners.push({ ...banner, id: uid('bn') });
  };

  if (returnedLoanNpcId) {
    const lender = next.npcs.find((n) => n.id === returnedLoanNpcId);
    const lenderName = lender?.name ?? 'Your contact';
    addFeed({
      category: 'life',
      location: next.prison ? 'County Lockup' : next.city.name,
      title: `Borrowed Car Returned (${lenderName})`,
      body: next.prison
        ? `${lenderName} picked their borrowed keys back up while you were inside.`
        : `${lenderName} took their borrowed ride back at month end.`,
      deltas: [{ label: 'loan ended', tone: 'neutral' }],
    });
  }

  const prevRank = next.player.streetRankIndex;
  ensureLifeFields(next);
  if (isPluginActive(next, 'gangs')) {
    tickLivingGangWars(next, rng, createNpc, addFeed, addBanner);
  }
  runTurnPlugins({ state: next, rng, addFeed, addBanner });
  if (!next.player.dead) {
    tickBodyRecovery(next, rng, addFeed);
    tickAgingBillsAndHealth(next, rng, addFeed, addBanner);
    tickPregnancies(next, rng, createNpc, addFeed, addBanner);
    if (isPluginActive(next, 'world_pregnancies')) {
      tickWorldNpcPregnancies(next, rng, createNpc, addFeed);
    }
    if (isPluginActive(next, 'music')) {
      tickMusicCatalogMonthly(next, rng, addFeed, addBanner);
    }
    if (isPluginActive(next, 'drug_trap')) {
      tickDrugTrapRiskMonthly(next, rng, addFeed, addBanner);
    }
    if (isPluginActive(next, 'npc_spirals')) {
      tickNpcSpiralsMonthly(next, rng, addFeed, addBanner);
    }
    if (isPluginActive(next, 'nemesis')) {
      tickEscalatingRetaliationMonthly(next, rng, addFeed, addBanner);
    }
  }
  if (!next.player.dead) {
    tickNpcMortality(next, rng, addFeed, addBanner);
    tickTrackedNpcStatsMonthly(next, rng);
    tickPlayerLethalRisks(next, rng, addFeed, addBanner);
  }

  if (next.player.gangId && !next.player.dead && !next.prison) {
    const newRank = computeStreetRankIndex(next.player.clout);
    if (newRank > prevRank) {
      next.player.streetRankIndex = newRank;
      const rTitle = STREET_RANKS[newRank].title;
      let nickMsg = '';
      if (newRank >= 1 && !next.player.nickname) {
        next.player.nickname = assignStreetNickname(next.player.name, next.npcs, rng, false);
        nickMsg = ` The block started calling you "${next.player.nickname}".`;
      }
      addBanner({ title: `Rank Up: ${rTitle}`, detail: 'Street weight climbed.', tone: 'gold' });
      addFeed({
        category: 'milestone',
        location: next.city.name,
        title: `Promoted to ${rTitle}`,
        body: `Seniors bumped your cut up to $${STREET_RANKS[newRank].taxBonus}/mo.${nickMsg}`,
        deltas: [{ label: rTitle, tone: 'gold' }],
      });
    }
  }

  if (!next.player.dead) {
    applyMonthlyFocusSlots(next, rng, addFeed, addBanner);
  }
  if (next.player.hp <= 0 && !next.player.dead) {
    next.player.dead = true;
    next.player.causeOfDeath = 'Worn down by the streets.';
  }
  if (next.player.dead) recordDeath(next);

  if (newEntries.length === 0 && !next.player.dead) {
    addFeed({
      category: 'life',
      location: next.prison ? 'County Pod B' : 'Home Block',
      title: `${formatDate(next.month, next.timeline_year)} — Quiet Month`,
      body: next.prison ? 'Another cold stretch ticking slowly off the calendar.' : 'Rain swept the curb drains early and kept corners calm.',
      deltas: [{ label: next.prison ? '-1m time' : '-10 food', tone: 'neutral' }],
    });
  }

  next.feed = [...newEntries, ...next.feed].slice(0, 120);
  next.banners = [...newBanners, ...next.banners].slice(0, 4);
  if (next.player.dead) {
    next.pendingAlerts = [];
  } else {
    const mode = getAlertPopupMode(next);
    const turnAlerts = buildMonthlyAlertPopups(newEntries, mode, next.month, next.timeline_year);
    if (mode === 'off') {
      next.pendingAlerts = [];
    } else if (turnAlerts.length > 0) {
      next.pendingAlerts = [...(next.pendingAlerts ?? []), ...turnAlerts].slice(0, 12);
    }
  }
  tickSaturationMonthly(next);
  if (!next.player.dead && !next.prison) {
    next.monthlyLeads = generateMonthlyLeads(next, rng);
  } else {
    next.monthlyLeads = [];
  }
  next.lastSavedAt = new Date().toISOString();
  return next;
}

export function keepHeadDownSkip(prev: GameState, months = 6): GameState {
  if (!prev.prison || prev.player.dead || prev.prison.monthsLeft <= 0) return prev;
  const targetSteps = Math.max(1, Math.min(months, prev.prison.monthsLeft));
  const startMonths = prev.prison.monthsLeft;
  const startComm = prev.prison.commissaryBalance;
  const startBeh = prev.prison.goodBehavior;
  let cur = prev;
  let elapsed = 0;

  for (let i = 0; i < targetSteps; i++) {
    if (!cur.prison || cur.player.dead) break;
    const pre: GameState = {
      ...cur,
      pendingEvent: null,
      player: {
        ...cur.player,
        food: Math.max(cur.player.food, 40),
      },
    };
    cur = advanceTurnState(pre);
    if (cur.pendingEvent?.templateId.startsWith('auto_pregnancy_')) {
      elapsed += 1;
      break;
    }
    cur.pendingEvent = null;
    elapsed += 1;
    if (cur.prison && !cur.player.dead && cur.prison.solitaryMonths === 0) {
      cur.prison.goodBehavior = clamp(cur.prison.goodBehavior + 2, 0, 100);
    }
    if (!cur.prison || cur.player.dead) break;
  }

  const endMonths = cur.prison?.monthsLeft ?? 0;
  const commDiff = (cur.prison?.commissaryBalance ?? startComm) - startComm;
  const behDiff = (cur.prison?.goodBehavior ?? startBeh) - startBeh;
  const released = !cur.prison && !cur.player.dead;
  const servedMonths = Math.max(elapsed, startMonths - endMonths);

  if (!cur.player.dead) {
    cur.feed.unshift({
      id: uid('f'),
      turn: cur.turn,
      month: cur.month,
      year: cur.timeline_year,
      category: 'law',
      location: released ? 'County Release Gate' : 'County Pod B',
      title: released
        ? `Kept Head Down — Served Out (${elapsed}m)`
        : `Kept Head Down — ${elapsed} Month${elapsed === 1 ? '' : 's'} Passed`,
      body: released
        ? `Stayed out of pod politics for ${elapsed} month${elapsed === 1 ? '' : 's'} and walked straight out through the gate.`
        : `Eyes on your tray and calendar for ${elapsed} quiet month${elapsed === 1 ? '' : 's'}. County time ticked down (${servedMonths}m off the bid).`,
      deltas: [
        { label: `-${servedMonths}m bid`, tone: 'pos' },
        ...(commDiff > 0 ? [{ label: `+$${commDiff} comm`, tone: 'pos' as const }] : []),
        ...(behDiff > 0 && cur.prison ? [{ label: `+${behDiff} beh`, tone: 'blue' as const }] : []),
        ...(released ? [{ label: 'released', tone: 'gold' as const }] : []),
      ],
    });
    if (getAlertPopupMode(cur) !== 'off' && (cur.pendingAlerts?.length ?? 0) > 0) {
      cur.pendingAlerts = compactAlertQueue(
        cur.pendingAlerts ?? [],
        cur.month,
        cur.timeline_year,
        `While Locked Down (${elapsed}m)`
      );
    }
  }
  return cur;
}


export function executeRelationshipAction(
  prev: GameState,
  npcId: string,
  action: RelationshipActionId
): GameState {
  return executeRelationshipActionWithFactory(prev, npcId, action, createNpc);
}

export function resolveEventChoiceState(prev: GameState, choiceId: string): GameState {
  const evt = prev.pendingEvent;
  if (!evt) return prev;
  const next = cloneGameState(prev);
  const p = next.player;
  const rng = createRng(next.city.seed + next.turn * 131 + Math.floor(Math.random() * 999));
  const deltas: StatDelta[] = [];
  let body = '';
  const sp = evt.speakerNpcId ? next.npcs.find((n) => n.id === evt.speakerNpcId) : undefined;
  const famList = next.npcs.filter((n) => n.alive && n.group === 'family');

  switch (evt.templateId) {
    case 'evt_corner_squeeze':
      if (choiceId === 'eat') {
        const pay = Math.min(p.cash, 120);
        p.cash -= pay;
        p.stress = clamp(p.stress + 8, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 16, -100, 100);
        body = `Covered the $${pay} gap out of your own pocket so nobody took heat.`;
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+16 bond', tone: 'pos' });
      } else if (choiceId === 'press') {
        p.clout += 8;
        p.heat = clamp(p.heat + 6, 0, 100);
        if (sp) upgradeGrudge(sp, 28);
        body = 'Pressed the runner hard against the shutter gate until everybody went quiet.';
        deltas.push({ label: '+8 clout', tone: 'gold' }, { label: '+6 heat', tone: 'heat' });
      } else {
        p.clout = Math.max(0, p.clout - 4);
        body = 'Checked the corner store tape first and kept your temper cool.';
        deltas.push({ label: '-4 clout', tone: 'neutral' });
      }
      break;
    case 'evt_witness_corner':
      if (choiceId === 'pay') {
        const pay = Math.min(p.cash, 80);
        p.cash -= pay;
        p.heat = clamp(p.heat - 14, 0, 100);
        body = `Walked up to the landing with $${pay} folded clean. Blinds clicked shut right away.`;
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-14 heat', tone: 'pos' });
      } else if (choiceId === 'intimidate') {
        p.clout += 6;
        p.heat = clamp(p.heat + 12, 0, 100);
        body = 'Locked eyes up at the third-floor glass until the screen dimmed—neighborhood remembered.';
        deltas.push({ label: '+6 clout', tone: 'gold' }, { label: '+12 heat', tone: 'heat' });
      } else {
        p.stress = clamp(p.stress + 8, 0, 100);
        p.heat = clamp(p.heat - 6, 0, 100);
        body = 'Dipped out the side alley before faces showed clearly on zoom.';
        deltas.push({ label: '-6 heat', tone: 'pos' }, { label: '+8 stress', tone: 'neutral' });
      }
      break;
    case 'evt_lieutenant_whisper':
      if (choiceId === 'verify') {
        p.cash += 95;
        p.heat = clamp(p.heat + 6, 0, 100);
        body = 'Matched crumpled receipts in the back room and recovered $95 quietly.';
        deltas.push({ label: '+$95', tone: 'pos' }, { label: '+6 heat', tone: 'heat' });
      } else if (choiceId === 'confront') {
        p.clout += 14;
        if (sp) upgradeGrudge(sp, 38);
        body = 'Called it out in front of the whole stoop. Respect climbed, tension spiked.';
        deltas.push({ label: '+14 clout', tone: 'gold' }, { label: 'beef grudge', tone: 'neg' });
      } else {
        p.clout += 18;
        if (rng() < 0.35) {
          p.hp = clamp(p.hp - 16, 1, p.maxHp);
          p.bruises = Math.min(3, p.bruises + 1);
          deltas.push({ label: '-16 hp', tone: 'neg' });
        }
        body = 'Marked the bills before Friday drop and caught the hand straight inside the jar.';
        deltas.push({ label: '+18 clout', tone: 'gold' });
      }
      break;
    case 'evt_bad_batch':
      if (choiceId === 'cut') {
        p.heat = clamp(p.heat - 10, 0, 100);
        body = 'Sent the supplier back down the highway and cooled off your block.';
        deltas.push({ label: '-10 heat', tone: 'pos' });
      } else if (choiceId === 'move') {
        p.cash += 160;
        p.heat = clamp(p.heat + 20, 0, 100);
        body = 'Flipped the drop before sundown. Fast money pulled extra cruisers down the strip.';
        deltas.push({ label: '+$160', tone: 'pos' }, { label: '+20 heat', tone: 'heat' });
      } else {
        const pay = Math.min(p.cash, 60);
        p.cash -= pay;
        p.heat = clamp(p.heat - 18, 0, 100);
        body = 'Torched the pack behind the fence and scrubbed the corner clean.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-18 heat', tone: 'pos' });
      }
      break;
    case 'nem_suburb_knock':
      if (choiceId === 'fortify') {
        p.clout = Math.max(0, p.clout - 10);
        p.stress = clamp(p.stress + 8, 0, 100);
        body = 'Killed the porch lights and filed a report. Patrol camped your cul-de-sac till dawn.';
        deltas.push({ label: '-10 clout', tone: 'neutral' }, { label: 'safe tonight', tone: 'pos' });
      } else if (choiceId === 'handle') {
        const dmg = 14 + Math.floor(rng() * 14);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        if (p.hp < 55 && p.scars < 3) p.scars += 1;
        p.clout += 22;
        p.heat = clamp(p.heat + 24, 0, 100);
        if (!p.nickname && rng() < 0.35) {
          p.nickname = assignStreetNickname(p.name, next.npcs, rng, true);
        }
        body = 'Stepped right off the manicured lawn and met headlights head-on.';
        deltas.push({ label: '+22 clout', tone: 'gold' }, { label: `-${dmg} hp`, tone: 'neg' }, { label: '+24 heat', tone: 'heat' });
      } else {
        const pay = Math.min(p.cash, 90);
        p.cash -= pay;
        p.stress = clamp(p.stress - 10, 0, 100);
        body = 'Checked into a highway motel under a fake name until morning.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-10 stress', tone: 'pos' });
      }
      break;
    case 'fam_two_parent_curfew':
      if (choiceId === 'apologize') {
        p.stress = clamp(p.stress + 6, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 16, -100, 100);
        body = 'Sat on the porch step and owned up cleanly before locking the front door.';
        deltas.push({ label: '+16 bond', tone: 'pos' });
      } else if (choiceId === 'lie') {
        p.clout += 4;
        p.heat = clamp(p.heat + 4, 0, 100);
        body = 'Spun a smooth story about helping a coworker push a stalled sedan.';
        deltas.push({ label: '+4 clout', tone: 'bone' });
      } else {
        if (sp) sp.bond = clamp(sp.bond - 14, -100, 100);
        p.clout += 8;
        body = 'Turned back down the driveway without saying another word.';
        deltas.push({ label: '-14 bond', tone: 'neg' }, { label: '+8 clout', tone: 'gold' });
      }
      break;
    case 'fam_single_parent_bill':
      if (choiceId === 'bank') {
        const pay = Math.min(p.bank, 95);
        p.bank -= pay;
        p.stress = clamp(p.stress - 12, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 26, -100, 100);
        body = `Covered the utility notice cleanly online (-$${pay} bank). She cried quietly by the sink.`;
        deltas.push({ label: `-$${pay} bank`, tone: 'blue' }, { label: '+26 bond', tone: 'pos' });
      } else if (choiceId === 'street') {
        const pay = Math.min(p.cash, 95);
        p.cash -= pay;
        p.heat = clamp(p.heat + 6, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 18, -100, 100);
        body = `Paid the notice with folded twenties at the check-cashing booth (-$${pay} cash).`;
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+18 bond', tone: 'pos' });
      } else {
        p.stress = clamp(p.stress + 10, 0, 100);
        if (sp) sp.bond = clamp(sp.bond - 18, -100, 100);
        body = 'Stared past the fridge and slipped straight out to the corner.';
        deltas.push({ label: '-18 bond', tone: 'neg' }, { label: '+10 stress', tone: 'neutral' });
      }
      break;
    case 'fam_aunty_gossip':
      if (choiceId === 'listen') {
        p.food = clamp(p.food + 28, 0, 100);
        p.stress = clamp(p.stress - 12, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 12, -100, 100);
        body = 'Ate a full hot plate while absorbing twenty years of neighborhood receipts.';
        deltas.push({ label: '+28 food', tone: 'pos' }, { label: '-12 stress', tone: 'pos' });
      } else if (choiceId === 'deflect') {
        if (sp) sp.bond = clamp(sp.bond - 8, -100, 100);
        body = 'Changed the subject quickly and dipped up to your room.';
        deltas.push({ label: '-8 bond', tone: 'neg' });
      } else {
        p.clout += 10;
        p.heat = clamp(p.heat - 6, 0, 100);
        body = 'Listened to old-head advice on who actually watches the corner store.';
        deltas.push({ label: '+10 clout', tone: 'gold' }, { label: '-6 heat', tone: 'pos' });
      }
      break;
    case 'fam_sibling_pull':
      if (choiceId === 'hold') {
        p.heat = clamp(p.heat + 12, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 20, -100, 100);
        body = 'Tucked the duffel under your frame until headlights cleared the avenue.';
        deltas.push({ label: '+20 bond', tone: 'pos' }, { label: '+12 heat', tone: 'heat' });
      } else if (choiceId === 'refuse') {
        if (sp) sp.bond = clamp(sp.bond - 12, -100, 100);
        body = 'Shook your head and pushed the strap back toward the door.';
        deltas.push({ label: '-12 bond', tone: 'neg' });
      } else {
        p.cash += 180;
        if (sp) upgradeGrudge(sp, 55);
        body = 'Unzipped it once the footsteps faded and pulled $180 clean out the side pocket.';
        deltas.push({ label: '+$180', tone: 'pos' }, { label: 'blood tension', tone: 'neg' });
      }
      break;
    case 'fam_giant_house_clash':
      if (choiceId === 'slide') {
        p.stress = clamp(p.stress + 8, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 6, -100, 100);
        body = 'Bit your tongue and grabbed your backup pair from the closet.';
        deltas.push({ label: '+6 bond', tone: 'pos' }, { label: '+8 stress', tone: 'neutral' });
      } else if (choiceId === 'argue') {
        if (sp) sp.bond = clamp(sp.bond - 12, -100, 100);
        body = 'Loud voices bounced down the hall before everybody slammed bedroom doors.';
        deltas.push({ label: '-12 bond', tone: 'neg' });
      } else {
        for (const f of famList) f.bond = clamp(f.bond - 16, -100, 100);
        body = 'Flipped out over the shoes, dishes, and noise—whole house went dead silent.';
        deltas.push({ label: '-16 house bond', tone: 'neg' });
      }
      break;
    case 'fam_foster_file':
      if (choiceId === 'open') {
        p.stress = clamp(p.stress + 10, 0, 100);
        p.clout += 6;
        body = 'Read every typed line twice under the hallway bulb. Half your roots live across town.';
        deltas.push({ label: '+6 clout', tone: 'bone' }, { label: '+10 stress', tone: 'neutral' });
      } else if (choiceId === 'dna') {
        const pay = Math.min(p.cash + p.bank, 160);
        const fromBank = Math.min(p.bank, pay);
        p.bank -= fromBank;
        p.cash -= pay - fromBank;
        p.dnaTestDone = true;
        p.heritageRevealed = true;
        const bioGender: Gender = rng() < 0.5 ? 'woman' : 'man';
        const clinicTileId = getPoiTile(next, 'clinic')?.id ?? getFallbackHomeTileId(next);
        const bio = createNpc(uid('bio'), 'Secret Bio-Sibling', 'family', null, clinicTileId, p.ageYears + 2, 48, rng, {
          gender: bioGender,
          heritage: p.heritage,
          skinTone: p.skinTone,
          isSecretBio: true,
          motherNpcId: p.bioMotherId ?? undefined,
          sectorKey: getActiveSectorKey(next),
          homeSectorKey: getActiveSectorKey(next),
        });
        next.npcs.unshift(bio);
        body = `Booked the clinic kit immediately. Full ancestry unlocked—matched with ${bio.name}.`;
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: 'roots unlocked', tone: 'blue' });
      } else {
        p.stress = clamp(p.stress - 14, 0, 100);
        body = 'Lit the corner in a metal ashtray and let old paper stay ash.';
        deltas.push({ label: '-14 stress', tone: 'pos' });
      }
      break;
    case 'legit_promotion_offer':
      if (choiceId === 'grind') {
        p.bank += 140;
        p.stress = clamp(p.stress + 8, 0, 100);
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        body = 'Pulled double shifts all week, raised your review score, and banked $140.';
        deltas.push({ label: '+$140 bank', tone: 'blue' }, { label: '+10 perf', tone: 'blue' }, { label: '+8 stress', tone: 'neutral' });
      } else {
        p.stress = clamp(p.stress - 6, 0, 100);
        body = 'Kept regular hours and protected your energy.';
        deltas.push({ label: '-6 stress', tone: 'pos' });
      }
      break;
    case 'job_kitchen_critic': {
      if (!p.chefStats) {
        p.chefStats = { kitchenStars: 0, signatureDish: 'Blackened Ribeye & Grits', servicesRun: 0, cateringCount: 0, criticPassed: 0 };
      }
      const biz = p.skills?.business ?? 8;
      if (choiceId === 'signature') {
        const won = biz + (p.jobPerformance ?? 50) * 0.4 + rng() * 35 >= 48;
        if (won) {
          p.bank += 260;
          p.clout += 8;
          p.jobPerformance = clamp((p.jobPerformance ?? 50) + 12, 0, 100);
          p.chefStats.criticPassed += 1;
          if (p.chefStats.kitchenStars < 3) p.chefStats.kitchenStars = (p.chefStats.kitchenStars + 1) as 0 | 1 | 2 | 3;
          body = `The critic cleaned the entire plate of ${p.chefStats.signatureDish}. Rave column doubled weekend tables (+$${260}).`;
          deltas.push({ label: '+$260 bank', tone: 'pos' }, { label: `${p.chefStats.kitchenStars}★ Kitchen`, tone: 'gold' }, { label: '+12 perf', tone: 'blue' });
        } else {
          p.stress = clamp(p.stress + 10, 0, 100);
          p.jobPerformance = clamp((p.jobPerformance ?? 50) - 5, 0, 100);
          body = 'Pass backed up mid-plate and the sauce broke slightly. Rough write-up stung.';
          deltas.push({ label: '-5 perf', tone: 'neg' }, { label: '+10 stress', tone: 'neutral' });
        }
      } else if (choiceId === 'comp') {
        const pay = Math.min(Math.max(0, p.cash) + Math.max(0, p.bank), 45);
        const fromBank = Math.min(Math.max(0, p.bank), pay);
        p.bank -= fromBank;
        p.cash -= pay - fromBank;
        p.karma = clamp(p.karma + 6, 0, 100);
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 8, 0, 100);
        body = 'Sent complimentary pairing pours with a calm smile—won steady goodwill.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+6 karma', tone: 'pos' }, { label: '+8 perf', tone: 'blue' });
      } else {
        p.bank += 80;
        body = 'Served clean standard tickets without shaking up the rail.';
        deltas.push({ label: '+$80 bank', tone: 'pos' });
      }
      break;
    }
    case 'job_kitchen_walkout':
      if (choiceId === 'double_station') {
        p.bank += 190;
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        p.stress = clamp(p.stress + 12, 0, 100);
        body = 'Worked saute and dish solo through midnight. Management noticed every ticket cleared.';
        deltas.push({ label: '+$190 bank', tone: 'pos' }, { label: '+10 perf', tone: 'blue' }, { label: '+12 stress', tone: 'neutral' });
      } else {
        const pay = Math.min(Math.max(0, p.cash), 70);
        p.cash -= pay;
        p.clout += 6;
        p.stress = clamp(p.stress - 4, 0, 100);
        body = 'Pulled a reliable cousin off the couch to knock out pans cleanly.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+6 clout', tone: 'gold' }, { label: '-4 stress', tone: 'pos' });
      }
      break;
    case 'job_boxer_shortnotice': {
      if (!p.boxerStats) p.boxerStats = { wins: 0, losses: 0, kos: 0, beltRank: 'unranked', campReady: false };
      if (!p.skills) p.skills = defaultSkills();
      if (choiceId === 'take_fight') {
        const str = computeStrength(p.body, p.injuries ?? []);
        const score = str * 0.45 + (p.skills.street ?? 12) * 0.45 + (p.boxerStats.campReady ? 12 : 0) + rng() * 24;
        if (score >= 46) {
          const purse = 720 + p.boxerStats.wins * 140;
          p.boxerStats.wins += 1;
          p.boxerStats.kos += 1;
          p.boxerStats.campReady = false;
          p.bank += purse;
          p.clout += 12;
          p.hp = clamp(p.hp - 10, 15, p.maxHp);
          p.jobPerformance = clamp((p.jobPerformance ?? 50) + 12, 0, 100);
          body = `Stopped the undefeated visitor in round three! Took $${purse} home on live local feed.`;
          deltas.push({ label: `+$${purse} bank`, tone: 'pos' }, { label: '+12 clout', tone: 'gold' }, { label: '-10 HP', tone: 'neg' });
        } else {
          p.boxerStats.losses += 1;
          p.bank += 240;
          p.hp = clamp(p.hp - 18, 10, p.maxHp);
          p.stress = clamp(p.stress + 12, 0, 100);
          body = 'Fought tough on short notice but dropped a split decision. Pocketed $240 show money.';
          deltas.push({ label: '+$240 bank', tone: 'bone' }, { label: '-18 HP', tone: 'neg' });
        }
      } else {
        p.body.arms = clamp((p.body.arms ?? 22) + 3, 0, 100);
        p.body.chest = clamp((p.body.chest ?? 22) + 2, 0, 100);
        p.boxerStats.campReady = true;
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 6, 0, 100);
        body = 'Passed the trap booking and stayed sharp in camp (+strength, ready for purse card).';
        deltas.push({ label: '+str camp', tone: 'gold' }, { label: 'camp ready', tone: 'blue' });
      }
      break;
    }
    case 'job_security_vip':
      if (choiceId === 'bounce') {
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        p.clout += 6;
        p.heat = clamp(p.heat - 6, 0, 100);
        body = 'Checked IDs calmly and walked the heavyweights straight back down the curb.';
        deltas.push({ label: '+10 perf', tone: 'blue' }, { label: '+6 clout', tone: 'gold' }, { label: '-6 heat', tone: 'pos' });
      } else {
        p.cash += 160;
        p.heat = clamp(p.heat + 10, 0, 100);
        body = 'Slid the folded twenties into your vest pocket and unhooked the velvet rope.';
        deltas.push({ label: '+$160', tone: 'pos' }, { label: '+10 heat', tone: 'heat' });
      }
      break;
    case 'job_tech_ransom':
      if (!p.skills) p.skills = defaultSkills();
      if (choiceId === 'patch_clean') {
        p.bank += 320;
        p.skills.tech = clamp((p.skills.tech ?? 8) + 3, 0, 100);
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        p.stress = clamp(p.stress + 10, 0, 100);
        body = 'Traced the leaked token, patched the gateway by 4AM, and scored a spot bonus.';
        deltas.push({ label: '+$320 bank', tone: 'pos' }, { label: '+3 tech', tone: 'blue' }, { label: '+10 perf', tone: 'blue' });
      } else {
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 6, 0, 100);
        p.heat = clamp(p.heat - 4, 0, 100);
        body = 'Rotated every cluster secret cleanly with zero downtime.';
        deltas.push({ label: '+6 perf', tone: 'blue' }, { label: '-4 heat', tone: 'pos' });
      }
      break;
    case 'job_law_witness':
      if (!p.skills) p.skills = defaultSkills();
      if (choiceId === 'motion_suppress') {
        p.skills.law = clamp((p.skills.law ?? 8) + 3, 0, 100);
        p.bank += 340;
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        body = 'Built a bulletproof suppression brief overnight and carried the morning hearing.';
        deltas.push({ label: '+$340 bank', tone: 'pos' }, { label: '+3 law', tone: 'blue' }, { label: '+10 perf', tone: 'blue' });
      } else {
        p.heat = clamp(p.heat - 6, 0, 100);
        p.karma = clamp(p.karma + 5, 0, 100);
        p.bank += 150;
        body = 'Brokered a clean civil settlement before anyone took the stand.';
        deltas.push({ label: '-6 heat', tone: 'pos' }, { label: '+$150 bank', tone: 'pos' });
      }
      break;
    case 'job_trade_contraband':
      if (choiceId === 'refuse_log') {
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        p.heat = clamp(p.heat - 6, 0, 100);
        p.karma = clamp(p.karma + 6, 0, 100);
        body = 'Put the rig back on the ramp with a clean log—inspectors praised your bay.';
        deltas.push({ label: '+10 perf', tone: 'blue' }, { label: '-6 heat', tone: 'pos' }, { label: '+6 karma', tone: 'pos' });
      } else {
        p.cash += 280;
        p.heat = clamp(p.heat + 12, 0, 100);
        p.clout += 6;
        body = 'Stashed the unmarked crate behind yard tarps and pocketed $280 folded under tape.';
        deltas.push({ label: '+$280', tone: 'pos' }, { label: '+12 heat', tone: 'heat' }, { label: '+6 clout', tone: 'gold' });
      }
      break;
    case 'job_biz_insider':
      if (choiceId === 'buy_note') {
        const totalLiq = Math.max(0, p.cash) + Math.max(0, p.bank);
        const cost = Math.min(totalLiq, 180);
        const fromBank = Math.min(Math.max(0, p.bank), cost);
        p.bank -= fromBank;
        p.cash -= cost - fromBank;
        if (cost >= 180) {
          p.bank += 430;
          p.clout += 8;
          p.heat = clamp(p.heat + 8, 0, 100);
          body = 'Snapped up the parcel note ahead of the city release and flipped it for $430 bank (+$250 net).';
          deltas.push({ label: '+$250 net', tone: 'pos' }, { label: '+8 clout', tone: 'gold' }, { label: '+8 heat', tone: 'heat' });
        } else {
          p.stress = clamp(p.stress + 6, 0, 100);
          body = 'Came up short on liquid funds before the option window closed.';
          deltas.push({ label: '+6 stress', tone: 'neutral' });
        }
      } else {
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        p.karma = clamp(p.karma + 8, 0, 100);
        p.heat = clamp(p.heat - 6, 0, 100);
        body = 'Flagged the conflict cleanly and kept your executive name bulletproof.';
        deltas.push({ label: '+10 perf', tone: 'blue' }, { label: '+8 karma', tone: 'pos' }, { label: '-6 heat', tone: 'pos' });
      }
      break;
    case 'job_general_regular':
      if (choiceId === 'return_it') {
        p.karma = clamp(p.karma + 12, 0, 100);
        p.jobPerformance = clamp((p.jobPerformance ?? 50) + 10, 0, 100);
        p.cash += 65;
        body = 'Locked the envelope in the drop safe—the grateful regular pressed $65 into your palm next morning.';
        deltas.push({ label: '+$65', tone: 'pos' }, { label: '+12 karma', tone: 'pos' }, { label: '+10 perf', tone: 'blue' });
      } else {
        p.cash += 220;
        p.karma = clamp(p.karma - 8, 0, 100);
        p.heat = clamp(p.heat + 6, 0, 100);
        body = 'Tucked the $220 envelope under your jacket before locking the front shutter.';
        deltas.push({ label: '+$220', tone: 'pos' }, { label: '-8 karma', tone: 'neg' }, { label: '+6 heat', tone: 'heat' });
      }
      break;
    case 'job_music_sample':
      if (!p.skills) p.skills = defaultSkills();
      if (choiceId === 'clear_fee') {
        const pay = Math.min(Math.max(0, p.cash) + Math.max(0, p.bank), 160);
        const fromBank = Math.min(Math.max(0, p.bank), pay);
        p.bank -= fromBank;
        p.cash -= pay - fromBank;
        p.skills.music = clamp((p.skills.music ?? 8) + 5, 0, 100);
        for (const rel of p.musicReleases ?? []) {
          if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 18, 0, 100);
        }
        body = `Cleared the master rights cleanly (-$${pay}) and watched DJs spin it twice as heavy.`;
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+18 buzz', tone: 'purple' }, { label: '+5 music', tone: 'purple' });
      } else if (choiceId === 're_record') {
        p.skills.music = clamp((p.skills.music ?? 8) + 4, 0, 100);
        p.stress = clamp(p.stress + 8, 0, 100);
        body = 'Replaced the sample with live studio synth and kept 100% of your publishing.';
        deltas.push({ label: '+4 music', tone: 'purple' }, { label: '+8 stress', tone: 'neutral' });
      } else {
        p.clout += 10;
        p.heat = clamp(p.heat + 10, 0, 100);
        for (const rel of p.musicReleases ?? []) {
          if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + (rng() < 0.55 ? 20 : -10), 0, 100);
        }
        body = 'Dropped a street SoundCloud link laughing off the cease-and-desist.';
        deltas.push({ label: '+10 clout', tone: 'gold' }, { label: '+10 heat', tone: 'heat' });
      }
      break;
    case 'job_music_festival':
      if (!p.skills) p.skills = defaultSkills();
      if (choiceId === 'headline_set') {
        const mus = p.skills.music ?? 8;
        const ok = mus + (p.clout ?? 0) * 0.2 + rng() * 30 >= 32;
        if (ok) {
          const pay = 340 + mus * 5;
          p.bank += pay;
          p.clout += 10;
          for (const rel of p.musicReleases ?? []) {
            if (rel.monthsLeft > 0) rel.buzz = clamp(rel.buzz + 16, 0, 100);
          }
          body = `Controlled the whole amphitheater for twenty minutes straight (+$${pay} bank, +16 buzz).`;
          deltas.push({ label: `+$${pay} bank`, tone: 'pos' }, { label: '+10 clout', tone: 'gold' }, { label: '+16 buzz', tone: 'purple' });
        } else {
          p.stress = clamp(p.stress + 9, 0, 100);
          p.skills.music = clamp(mus + 2, 0, 100);
          body = 'Sound tech botched the monitors mid-verse, though you gained stage reps (+2 music).';
          deltas.push({ label: '+2 music', tone: 'purple' }, { label: '+9 stress', tone: 'neutral' });
        }
      } else {
        p.stress = clamp(p.stress - 8, 0, 100);
        body = 'Turned down the rush slot and protected your voice for studio sessions.';
        deltas.push({ label: '-8 stress', tone: 'pos' });
      }
      break;
    case 'prop_tenant_short':
      if (choiceId === 'plan') {
        p.cash += 45;
        p.stress = clamp(p.stress - 6, 0, 100);
        body = 'Agreed on a split schedule and collected $45 down on the spot.';
        deltas.push({ label: '+$45', tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
      } else if (choiceId === 'crew') {
        p.cash += 130;
        p.heat = clamp(p.heat + 12, 0, 100);
        body = p.gangId
          ? 'Crew knocked loudly once at dusk. Full rent arrived inside an envelope.'
          : 'The debt collector pushed hard at dusk. Full rent arrived inside an envelope.';
        deltas.push({ label: '+$130', tone: 'pos' }, { label: '+12 heat', tone: 'heat' });
      } else {
        p.cash += 80;
        p.stress = clamp(p.stress + 10, 0, 100);
        body = 'Served a three-day notice and reclaimed the unit deposit.';
        deltas.push({ label: '+$80', tone: 'pos' }, { label: '+10 stress', tone: 'neutral' });
      }
      break;
    case 'biz_supplier_deal':
      if (choiceId === 'buy') {
        const pay = Math.min(p.cash, 120);
        p.cash -= pay;
        p.bank += 215;
        p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
        body = `Flipped the discounted pallets fast—banked $215 net profit after laying out $${pay}.`;
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+$215 bank', tone: 'blue' });
      } else if (choiceId === 'negotiate') {
        const goodTalk = (p.skills?.business ?? 0) >= 12 || p.clout >= 25 || rng() < 0.62;
        if (goodTalk) {
          p.cash += 110;
          p.clout += 4;
          p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
          body = 'Trimmed the wholesale invoice cleanly and pocketed $110 extra margin.';
          deltas.push({ label: '+$110', tone: 'pos' }, { label: '+4 clout', tone: 'gold' });
        } else {
          p.stress = clamp(p.stress + 5, 0, 100);
          body = 'Vendor held firm and rolled out before closing.';
          deltas.push({ label: '+5 stress', tone: 'neutral' });
        }
      } else {
        p.stress = clamp(p.stress - 4, 0, 100);
        p.karma = clamp(p.karma + 4, 0, 100);
        body = 'Kept faith with your longtime distributor and saved yourself a headache.';
        deltas.push({ label: '-4 stress', tone: 'pos' }, { label: '+4 karma', tone: 'pos' });
      }
      break;
    case 'biz_customer_buzz':
      if (choiceId === 'feature') {
        p.bank += 165;
        p.clout += 8;
        p.karma = clamp(p.karma + 4, 0, 100);
        p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
        body = 'The weekend write-up brought fresh foot traffic straight through your door.';
        deltas.push({ label: '+$165 bank', tone: 'blue' }, { label: '+8 clout', tone: 'gold' });
      } else if (choiceId === 'discount') {
        p.cash += 95;
        p.karma = clamp(p.karma + 14, 0, 100);
        p.stress = clamp(p.stress - 6, 0, 100);
        p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
        body = 'Regulars packed the block all Saturday and kept your name glowing.';
        deltas.push({ label: '+$95', tone: 'pos' }, { label: '+14 karma', tone: 'pos' });
      } else {
        p.heat = clamp(p.heat - 10, 0, 100);
        p.stress = clamp(p.stress - 6, 0, 100);
        body = 'Politely declined the camera crew and kept the business running quietly.';
        deltas.push({ label: '-10 heat', tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
      }
      break;
    case 'barber_botched_lineup':
      if (choiceId === 'hat') {
        p.fresh = clamp(p.fresh - 16, 0, 100);
        p.cash += 20;
        body = 'Kept your cap low for two weeks and pocketed the $20 comp.';
        deltas.push({ label: '+$20', tone: 'pos' }, { label: '-16 fresh', tone: 'neg' });
      } else if (choiceId === 'bald') {
        p.hairStyle = 'bald';
        p.fresh = 85;
        p.clout += 4;
        body = 'Told him take it all off clean. Ended up looking sharp anyway.';
        deltas.push({ label: 'fresh 85', tone: 'blue' }, { label: '+4 clout', tone: 'gold' });
      } else {
        p.cash += 30;
        p.stress = clamp(p.stress + 6, 0, 100);
        body = 'Got your money back loud enough for the whole waiting bench to hear.';
        deltas.push({ label: '+$30', tone: 'pos' });
      }
      break;
    case 'dice':
      if (choiceId === 'play_big' || choiceId === 'play_small') {
        const bet = Math.min(p.cash, choiceId === 'play_big' ? 80 : 30);
        if (rng() < 0.5) {
          p.cash += bet;
          p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
          p.clout += choiceId === 'play_big' ? 8 : 3;
          body = `Hit seven on the third bounce behind the dryer vents and walked out +$${bet} richer.`;
          deltas.push({ label: `+$${bet}`, tone: 'pos' }, { label: '+clout', tone: 'gold' });
        } else {
          p.cash -= bet;
          body = `Snake eyes kissed concrete. Handed over $${bet} without making a scene.`;
          deltas.push({ label: `-$${bet}`, tone: 'neg' });
        }
      } else {
        p.clout += 2;
        body = 'Watched faces, kept cash folded, slid home.';
        deltas.push({ label: '+2 clout', tone: 'bone' });
      }
      break;
    case 'family_table':
      if (choiceId === 'help') {
        const pay = Math.min(p.cash, 60);
        p.cash -= pay;
        p.stress = clamp(p.stress - 14, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 18, -100, 100);
        body = 'Slid bill money under the fruit bowl before the tea kettle whistled.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+18 bond', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
      } else if (choiceId === 'eat') {
        p.food = clamp(p.food + 32, 0, 100);
        if (sp) sp.bond = clamp(sp.bond + 10, -100, 100);
        body = 'Ate slow by the kitchen window while the city buzzed below.';
        deltas.push({ label: '+32 food', tone: 'pos' }, { label: '+10 bond', tone: 'pos' });
      } else {
        if (sp) sp.bond = clamp(sp.bond - 8, -100, 100);
        p.clout += 4;
        body = 'Grabbed your jacket off the knob and dipped back to the corner.';
        deltas.push({ label: '-8 bond', tone: 'neg' }, { label: '+4 clout', tone: 'gold' });
      }
      break;
    case 'drop':
      if (choiceId === 'grab') {
        if (rng() < 0.56) {
          const haul = 140 + Math.floor(rng() * 140);
          p.cash += haul;
          p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
          p.heat = clamp(p.heat + 16, 0, 100);
          body = 'Unzipped stacked bands wrapped in rubber inside. Ghosted straight home.';
          deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+16 heat', tone: 'heat' });
        } else {
          p.hp = clamp(p.hp - 20, 0, p.maxHp);
          p.bruises = Math.min(3, p.bruises + 1);
          p.heat = clamp(p.heat + 12, 0, 100);
          body = 'Watchers sprinted out from behind the freight door. Escaped bleeding.';
          deltas.push({ label: '-20 hp', tone: 'neg' }, { label: '+12 heat', tone: 'heat' });
        }
      } else if (choiceId === 'sell_info') {
        p.cash += 95;
        p.clout += 6;
        body = 'Passed the alley coordinates to an older head for clean finder paper.';
        deltas.push({ label: '+$95', tone: 'pos' }, { label: '+6 clout', tone: 'gold' });
      } else {
        p.heat = clamp(p.heat - 8, 0, 100);
        p.stress = clamp(p.stress - 8, 0, 100);
        body = 'Left the duffel untouched. Not every trap wears a label.';
        deltas.push({ label: '-8 heat', tone: 'pos' });
      }
      break;
    case 'rival_press':
      if (choiceId === 'swing') {
        p.clout += 16;
        p.heat = clamp(p.heat + 14, 0, 100);
        p.hp = clamp(p.hp - 14, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        if (sp) upgradeGrudge(sp, 24);
        body = 'Swung first under the shop awning. Clip hit social feeds within ten minutes.';
        deltas.push({ label: '+16 clout', tone: 'gold' }, { label: '-14 hp', tone: 'neg' }, { label: '+14 heat', tone: 'heat' });
      } else if (choiceId === 'talk') {
        p.clout += 6;
        body = 'Held eyes without raising your voice until onlookers lost interest.';
        deltas.push({ label: '+6 clout', tone: 'bone' });
      } else {
        p.clout = Math.max(0, p.clout - 4);
        body = 'Stepped into the side lot and avoided free heat.';
        deltas.push({ label: '-4 clout', tone: 'neutral' });
      }
      break;
    case 'sweep':
      if (choiceId === 'diner') {
        const pay = Math.min(p.cash, 15);
        p.cash -= pay;
        p.heat = clamp(p.heat - 16, 0, 100);
        p.food = clamp(p.food + 16, 0, 100);
        body = 'Ordered coffee and eggs by the back booth until blue beams faded.';
        deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '-16 heat', tone: 'pos' }, { label: '+16 food', tone: 'pos' });
      } else if (choiceId === 'alley') {
        p.clout += 6;
        p.heat = clamp(p.heat - 6, 0, 100);
        body = 'Ducked through the service gate cleanly behind the laundromat.';
        deltas.push({ label: '+6 clout', tone: 'gold' });
      } else if (p.heat < 35 && !getCarryWeapon(next)?.illegal) {
        p.heat = clamp(p.heat - 8, 0, 100);
        body = 'Kept pace calm with clean pockets; cruisers rolled right past.';
        deltas.push({ label: '-8 heat', tone: 'pos' });
      } else {
        const fine = Math.min(p.cash, 75);
        p.cash -= fine;
        p.heat = clamp(p.heat + 10, 0, 100);
        body = 'Ran your name off the hood and hit you with a hefty ticket.';
        deltas.push({ label: `-$${fine}`, tone: 'neg' }, { label: '+10 heat', tone: 'heat' });
      }
      break;
    default: {
      const pregBody = resolvePregnancyEvent(next, evt, choiceId, rng, deltas);
      if (pregBody !== null) {
        body = pregBody;
        break;
      }
      const spiralBody = resolveSpiralEventChoice(next, evt, choiceId, rng, deltas);
      if (spiralBody !== null) {
        body = spiralBody;
        break;
      }
      const intervBody = resolveInterventionChoice(next, evt, choiceId, rng, deltas);
      if (intervBody !== null) {
        body = intervBody;
        break;
      }
      const autoBody = resolveWorldDramaChoice(next, evt, choiceId, rng, deltas);
      if (autoBody !== null) {
        body = autoBody;
        break;
      }
      if (choiceId === 'work') {
        p.bank += 110;
        p.food = clamp(p.food - 10, 0, 100);
        body = 'Locked the booth till 3 AM and cleared $110 clean in your checking account.';
        deltas.push({ label: '+$110 bank', tone: 'blue' }, { label: '-10 food', tone: 'neutral' });
      } else if (choiceId === 'network') {
        p.cash += 65;
        p.clout += 12;
        body = 'Passed contacts across the mixing desk while keeping doors tight.';
        deltas.push({ label: '+$65', tone: 'pos' }, { label: '+12 clout', tone: 'gold' });
      } else {
        p.stress = clamp(p.stress - 10, 0, 100);
        body = 'Took the night off and slept eight solid hours.';
        deltas.push({ label: '-10 stress', tone: 'pos' });
      }
      break;
    }
  }

  p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
  if (p.hp <= 0 || p.dead) {
    p.hp = 0;
    p.dead = true;
    if (!p.causeOfDeath) p.causeOfDeath = `Succumbed during ${evt.title}`;
    recordDeath(next);
  }

  next.pendingEvent = null;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: evt.category,
    sectorKey: isRegionActive(next) ? getActiveSectorKey(next) : undefined,
    title: evt.title,
    location: evt.location,
    body,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return next;
}


export function continueAsHeir(prev: GameState, heirNpcId: string): GameState {
  return continueAsHeirWithFactories(prev, heirNpcId, {
    generateInitialNpcs,
    createNpc,
    seedAllGangNpcs,
    defaultSettings,
  });
}

export function sameTimelineNewRun(prev: GameState): GameState {
  return sameTimelineNewRunWithFactories(prev, {
    generateInitialNpcs,
    createNpc,
    seedAllGangNpcs,
    defaultSettings,
  });
}

export function loadSavedGame(): GameState {
  return loadSavedGameWithFactory(createNewGameState, defaultSettings, createNpc);
}

export function hydrateImportedGameState(rawParsed: unknown): GameState {
  return hydrateParsedGameStateWithFactory(rawParsed, createNewGameState, defaultSettings, createNpc);
}

export function getZoneLabel(zone: ZoneType): string {
  return ZONE_META[zone]?.label ?? zone;
}

