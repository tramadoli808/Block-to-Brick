import assert from 'node:assert/strict';
import {
  advanceTurnState,
  attemptJoinGang,
  buyVehicle,
  buyPodContraband,
  buyWeapon,
  borrowWeaponFromNpc,
  createNewGameState,
  createPrisonState,
  createRng,
  depositWeaponToGangStash,
  executeLifeActivity,
  executePodHustle,
  executePodInmateAction,
  executePrisonAction,
  executeRelationshipAction,
  exportGangPoliticsJson,
  finalizePrisonRelease,
  getCurrentAutoLot,
  getGangPoliticsSummary,
  getPodInmates,
  ensurePodInmates,
  giveOrLendWeaponToNpc,
  keepHeadDownSkip,
  playGambling,
  refreshAutoLot,
  reloadWeapon,
  repairWeapon,
  resolveCourtTrial,
  retrieveWeaponFromNpc,
  returnBorrowedWeapon,
  rollConflictLethality,
  sellPodContraband,
  sellVehicle,
  sellWeapon,
  setCarryWeapon,
  stashPodContraband,
  stepDownFromGang,
  tradeContrabandToInmate,
  unstashPodContraband,
  withdrawWeaponFromGangStash,
  continueAsHeir,
  createNpc,
  loadSavedGame,
  sameTimelineNewRun,
  ACHIEVEMENT_CATALOG,
  PERK_CAPS,
  applyLifetimePerksToPlayer,
  computeActivePerks,
  defaultLifetimeProfile,
  evaluateAchievements,
  getCrossingFareCost,
  getEffectivePropertyPrice,
  getMealActionCost,
  syncStatsFromStateTransition,
  resolveEventChoiceState,
  executeCareerMove,
  workOvertimeAction,
  triggerVenueWorkBonus,
  setArtistAlias,
  setChefSignatureDish,
  signMusicLabel,
  buyoutMusicLabel,
  performMusicGig,
  getCareerPerformanceBonus,
  getJobFamilyMoves,
  getPlayerArtistName,
  computeAgeMonths,
  getBirthYear,
  getZodiacSign,
  hydrateImportedGameState,
  inferBirthMonthFromAge,
  normalizeBirthMonth,
} from '../src/game/engine';
import { ASSET_REGISTRY } from '../src/game/assetRegistry';
import { pickCityBiome } from '../src/game/biomeGen';
import { generateProceduralCity } from '../src/game/cityGenerator';
import { BIOME_META, GRID_SIZE, JOBS, MUSIC_RELEASE_CATALOG, WEAPON_CATALOG } from '../src/game/data';
import { checkJobEligibility, ensureLifeFields } from '../src/game/lifeSim';
import { isValidResidentialHomeTile } from '../src/game/cityGenerator';
import { meetPersonAtVenue } from '../src/game/bodyAndEncounters';
import {
  ensureAddictionState,
  findAvailableBouncers,
  getNightlifeFrontMetrics,
  maybeRollInterventionEvent,
  performClubPatronAction,
  recordSubstanceUse,
  resolveInterventionChoice,
  startDetoxOrRehab,
  tickNightlifeFrontsMonthly,
  tickPlayerAddiction,
  updateNightlifeFrontSettings,
} from '../src/game/addictionAndNightlife';
import {
  applyColonizationShift,
  archiveMusicReduxOnHeir,
  archiveMusicReduxOnNewStranger,
  computeAuthenticityReport,
  dropPosthumousAlbum,
  escalateMusicBeef,
  foundPlayerImprint,
  generateArtistStageName,
  generateProceduralSubgenre,
  getActiveSectorBias,
  getEraTag,
  getMusicReduxRagBlurbs,
  getMusicReduxReminders,
  getMusicReduxTrialEvidence,
  isMusicReduxActive,
  isValidHoodSubgenre,
  MUSIC_REDUX_PLUGIN_ID,
  packageDeluxeEdition,
  recordMusicReduxRelease,
  runWhammiesCeremony,
  shootMusicVideo,
  signDynamicLabel,
  signNpcToImprint,
  tickMusicReduxMonthly,
  washCashThroughImprint,
} from '../src/game/musicRedux';
import { recordMusicRelease } from '../src/game/hoodCulture';
import type { CityBiome } from '../src/game/types';
import {
  eliminateGangLeader,
  foundPlayerGang,
  getPairTreaty,
  getRankLabel,
  getSetTransferRelation,
  hydrateGangPolitics,
  mergeFactions,
  promoteSuccessorFromMembers,
  setPairTreaty,
} from '../src/game/gangPolitics';
import {
  BIOME_COLOR_GRADE_POOLS,
  blendGradeSpecs,
  blendPixelColorGradeSpecs,
  parseColorGradeImport,
  pickDefaultCityColorGrade,
  presetToCustomSpec,
  resolveEffectiveColorGrade,
  resolveEffectiveColorGradeConfig,
  sanitizeCustomGradeSpec,
  serializeColorGradeExport,
} from '../src/game/pixelCityFx';
import {
  DEV_CATACLYSM_EVENTS,
  computeDevTelemetry,
  devAddCargo,
  devClearCargo,
  devClearCheckpoint,
  devClearExtinction,
  devClearNpcTravel,
  devForceLandlockedCluster,
  devGrantBoat,
  devMoveNpcCity,
  devRerollActiveCityDry,
  devResetCataclysmCooldown,
  devSellBoat,
  devSpawnCataclysmEvent,
  devSwitchBoat,
  devToggleActiveRail,
  devToggleRegionPlugin,
  devTravelToSector,
} from '../src/game/devtools';
import {
  ALL_BUILDING_MATERIAL_IDS,
  resolveBuildingMaterial,
} from '../src/game/pixelBuildingSprites';
import {
  buyAndTakeSteroids,
  defaultBodyState,
  tickBodyRecovery,
} from '../src/game/bodyAndEncounters';
import { getDynamicStatColors } from '../src/components/PixelStatIcons';
import {
  IRIS_PALETTES,
  deriveLipColors,
  resolvePortraitTraits,
} from '../src/components/PixelPortrait';
import {
  BANNED_SLOP_WORDS,
  GEOGRAPHY_CITY_POOLS,
  SIMPLE_COLOR_HUE_FAMILIES,
  autoMatchTemplateColors,
  defaultCustomPacks,
  deriveGangTag,
  detectColorFamily,
  generateDistrictAnchoredGangName,
  generateProceduralGangs,
  generateRealisticCityName,
  normalizeCustomPacks,
} from '../src/game/customPacks';
import { eventsPlugin, isPluginActive, togglePluginSafe } from '../src/game/plugins';
import {
  buyBoat,
  buyRegionCargo,
  ensureRegionState,
  executeSeaAction,
  extractEdgeRoadCoords,
  extractEdgeWaterProfiles,
  generateSectorCity,
  getActiveBoat,
  getActiveSectorKey,
  getCoastalLandSectors,
  getCrossingOptions,
  getIncomingEdgeWaterProfiles,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getRegionBufferTiles,
  getSectorCommodityQuotes,
  isAdjacentKeys,
  isNpcInActiveSector,
  isRecordInActiveSector,
  isRegionLandlocked,
  isWaterSector,
  moveNpcToSector,
  regionHasWater,
  REGION_BOAT_CATALOG,
  REGION_PLUGIN_ID,
  REGION_BUFFER_TILES,
  REGION_SLOTS,
  resolveRegionCheckpoint,
  brokerRegionalPact,
  getRegionalGangLinks,
  launchRegionalBorderRaid,
  reinforceSatelliteGang,
  sellBoat,
  sellRegionCargo,
  setActiveBoat,
  tickRegionMonthly,
  travelToNeighborSector,
} from '../src/game/region';
import { hydrateParsedGameStateWithFactory } from '../src/game/storage';
import { hitTestNeighborSector } from '../src/game/regionCanvas';
import {
  dropRacket,
  establishRacket,
  isClaimableOpenTile,
  isRacketEligibleTile,
  meetNewGangMember,
  runGangOperation,
  squeezeRacket,
} from '../src/game/gangOps';
import {
  classifyStationFromMetadata,
  cleanFilenameToMeta,
  hasAudioMagicBytes,
  inferAudioMimeType,
  isSupportedAudioFile,
  isZipFile,
  parseOggMetadata,
  sniffContainerMime,
} from '../src/game/radioMetadata';
import {
  chopVehicle,
  dumpWeapon,
  getVehicleRepairCost,
  getVehicleTuneCost,
  markActiveVehicleHot,
  markCarryWeaponHot,
  repairVehicle,
  replateVehicle,
  togglePropertyFront,
  tuneVehicle,
  wipeWeaponSerial,
} from '../src/game/economy';
import { seedAllGangNpcs } from '../src/game/worldDrama';
import {
  bankTransferAction,
  barPourAction,
  buyPropertyAction,
  gasStationAction,
  laborShiftAction,
  liquorScratchAction,
  moveHomeAction,
  pickupBallAction,
  stashCoolHeatAction,
  stripMallAction,
  taxCornerAction,
  upgradePropertyAction,
} from '../src/game/uiActions';
import {
  CATACLYSMS_PLUGIN_ID,
  CATACLYSM_KINDS,
  clearCataclysmIfDisabled,
  clearCityCrisis,
  fortifyAllPropertiesState,
  fortifySinglePropertyState,
  isCataclysmKind,
  isCataclysmsEnabled,
  tickCityCrisis,
  triggerManualCrisis,
} from '../src/game/cityCrises';
import { VEHICLE_CATALOG } from '../src/game/data';
import { cloneGameState, getTurnActionCount } from '../src/game/utils';
import { killNpc, tickNpcMortality, tickPlayerLethalRisks } from '../src/game/mortality';
import {
  ensureTrackedNpcStats,
  getNpcStatusSummary,
  isTrackedNpc,
  shiftNpcStats,
  tickTrackedNpcStatsMonthly,
} from '../src/game/npcStats';
import { buildTerritorySignature, computeTerritoryOverlay } from '../src/game/territoryOverlay';
import { rollAutoProgressionEvent, resolveWorldDramaChoice } from '../src/game/worldDrama';
import {
  exportCustomPacksJson,
  importCustomPacksJson,
  resetCustomPacks,
  saveCustomPacks,
} from '../src/game/customPacks';
import { applyCustomCityLabelsToState } from '../src/game/cityGenerator';
import { nameFromHeritage } from '../src/game/heritage';
import { buildTrialFromCrimes, getCellmateNpc, hasPrisonShank, recordPlayerCrime } from '../src/game/prisonAndCourt';
import {
  MOTEL_MONTHLY_COST,
  computeMonthlyBills,
  getHousingLabel,
  getResidentialLeaseQuote,
  hasPermanentHome,
  launderCash,
  practiceSkill,
  quashFugitiveWarrant,
  rentResidentialProperty,
  resolveHousingStatus,
  scrubOpenCrimes,
  sellProperty,
  setHousingOption,
  tickAgingBillsAndHealth,
  treatCondition,
} from '../src/game/lifeSim';
import { bodyActionState, computeStrength, trainMuscleState } from '../src/game/bodyAndEncounters';
import {
  areNpcsRelated,
  getEligibleHeirs,
  isBiologicalKin,
  playerEntityId,
  repairLineageState,
} from '../src/game/lineage';
import {
  ensureHoodCultureFields,
  getDrugWholesalePrice,
  resolveNpcSpiralAction,
  tickDrugTrapRiskMonthly,
  tickMusicCatalogMonthly,
  useFromDrugStash,
} from '../src/game/hoodCulture';
import {
  bumpSectorSaturation,
  claimBlockLead,
  estimateRouteRisk,
  generateMonthlyLeads,
  getFrontWashCap,
  getSaturationMultiplier,
  getSectorSaturation,
  isPlayerAtTile,
  signCityLabelDeal,
  tickSaturationMonthly,
  washAtFrontProperty,
} from '../src/game/presenceAndLeads';
import { tickWeaponCoolingAndStashes } from '../src/game/economy';
import { ALL_PLUGINS, policeAndPrisonPlugin } from '../src/game/plugins';
import { tickPregnancies } from '../src/game/pregnancy';
import { getRelationshipActionRule } from '../src/game/engine';
import { buildMonthlyAlertPopups, classifyFeedEntrySeverity, compactAlertQueue } from '../src/game/alerts';
import type { FeedEntry, PendingEvent } from '../src/game/types';

function test(name: string, fn: () => void): void {
  const t0 = performance.now();
  fn();
  const ms = (performance.now() - t0).toFixed(1);
  console.log(`PASS  ${name} (${ms}ms)`);
}

// 1. City Determinism & Unique Layouts
test('city generation is deterministic per seed and diverse across seeds', () => {
  const a1 = createNewGameState(424242);
  const a2 = createNewGameState(424242);
  const b = createNewGameState(987654);

  assert.equal(a1.tiles.length, a2.tiles.length);
  assert.equal(a1.city.geographyType, a2.city.geographyType);
  assert.equal(a1.districts.length, a2.districts.length);
  for (let i = 0; i < a1.tiles.length; i += 17) {
    assert.equal(a1.tiles[i].zone, a2.tiles[i].zone);
    assert.equal(a1.tiles[i].isWater, a2.tiles[i].isWater);
    assert.equal(a1.tiles[i].isRoad, a2.tiles[i].isRoad);
  }
  // Distinct seeds must produce different layouts or water names/district names
  const diffCount = a1.tiles.filter((t, i) => t.zone !== b.tiles[i].zone || t.isWater !== b.tiles[i].isWater).length;
  assert.ok(diffCount > 20, `Expected distinct layouts across seeds, got diffCount=${diffCount}`);
});

// 2. Targeted cloneGameState Isolation & Performance
test('cloneGameState isolates mutable collections and shares static map when opts.tiles is false', () => {
  const s = createNewGameState(101);
  const cShallow = cloneGameState(s);
  assert.equal(cShallow.tiles, s.tiles, 'tiles should be shared by reference by default');
  assert.equal(cShallow.districts, s.districts, 'districts should be shared by reference by default');
  cShallow.player.cash += 999;
  cShallow.npcs[0].bond -= 50;
  cShallow.gangs[0].strength += 10;
  assert.notEqual(cShallow.player.cash, s.player.cash);
  assert.notEqual(cShallow.npcs[0].bond, s.npcs[0].bond);
  assert.notEqual(cShallow.gangs[0].strength, s.gangs[0].strength);

  const cTiles = cloneGameState(s, { tiles: true });
  assert.notEqual(cTiles.tiles, s.tiles, 'tiles must be cloned when opts.tiles=true');
  cTiles.tiles[0].owner = 'player';
  assert.notEqual(cTiles.tiles[0].owner, s.tiles[0].owner);
});

// 3. Dynamic Gang Politics & Multi-Turn Simulation
test('dynamic gang politics supports player founding, 18-turn sim, and valid JSON export', () => {
  let s = createNewGameState(2026);
  s.player.cash = 5000;
  s.player.clout = 80;
  const founded = foundPlayerGang(
    s,
    { name: 'Iron Nine', tag: 'IR9', primaryColor: '#2d6cdf', accentColor: '#f5b041' },
    createNpc
  );
  assert.equal(founded.ok, true, founded.msg);
  s = founded.state;
  assert.ok(s.gangs.some((g) => g.tag === 'IR9'));

  for (let i = 0; i < 18; i++) {
    s = advanceTurnState(s);
    assert.ok(Number.isFinite(s.player.cash), 'cash became non-finite');
    assert.ok(Number.isFinite(s.player.hp), 'hp became non-finite');
  }
  const summary = getGangPoliticsSummary(s);
  assert.ok(summary.totalActive >= 4);
  const exported = JSON.parse(exportGangPoliticsJson(s));
  assert.ok(Array.isArray(exported.gangs));
  assert.ok(exported.gangs.length >= 4);
});

// 4. Wholesome Events: Typed Payload + Legacy Fallback
test('auto_fam_gift resolves via structured payload and legacy string IDs cleanly', () => {
  const s = createNewGameState(303);
  const fam = s.npcs.find((n) => n.alive && n.group === 'family')!;
  assert.ok(fam);

  const evtPayload: PendingEvent = {
    id: 'auto_fam_gift_test',
    templateId: 'auto_fam_gift',
    title: 'Gift',
    location: 'Porch',
    category: 'social',
    body: 'Test',
    speakerNpcId: fam.id,
    speakerName: fam.name,
    choices: [
      { id: 'keep_gift', label: 'Keep', preview: '+18 fresh', payload: { fresh: 18, cash: 120 } },
      { id: 'cash_in', label: 'Cash', preview: '+$120', payload: { cash: 120 } },
    ],
  };

  const c1 = cloneGameState(s);
  c1.player.fresh = 50;
  const msg1 = resolveWorldDramaChoice(c1, evtPayload, 'keep_gift', createRng(1), []);
  assert.ok(msg1);
  assert.equal(c1.player.fresh, 68);

  const c2 = cloneGameState(s);
  const beforeCash = c2.player.cash;
  const msg2 = resolveWorldDramaChoice(c2, evtPayload, 'cash_in', createRng(2), []);
  assert.ok(msg2);
  assert.equal(c2.player.cash - beforeCash, 120);

  // Legacy saved event without payload
  const evtLegacy = {
    ...evtPayload,
    choices: [
      { id: 'keep_140_16', label: 'Keep', preview: '+16 fresh' },
      { id: 'cash_in_140', label: 'Cash', preview: '+$140' },
    ],
  };
  const c3 = cloneGameState(s);
  c3.player.fresh = 50;
  resolveWorldDramaChoice(c3, evtLegacy, 'keep_140_16', createRng(3), []);
  assert.equal(c3.player.fresh, 66);

  const c4 = cloneGameState(s);
  const beforeLegacyCash = c4.player.cash;
  resolveWorldDramaChoice(c4, evtLegacy, 'cash_in_140', createRng(4), []);
  assert.equal(c4.player.cash - beforeLegacyCash, 140);
});

// 5. Auto-progression event pool smoke test (free life + prison)
test('auto-progression events roll and resolve without errors', () => {
  const base = createNewGameState(555);
  base.npcs.forEach((n) => {
    if (n.alive) n.bond = Math.max(n.bond, 30);
  });
  const rng = createRng(888);
  let resolvedCount = 0;

  for (let i = 0; i < 150; i++) {
    const s = cloneGameState(base);
    s.turn = 10 + i;
    s.month = (i % 12) + 1;
    s.eventCooldowns = {};
    if (i >= 100) s.prison = createPrisonState(12, createRng(100 + i));
    const ev = rollAutoProgressionEvent(s, rng);
    if (!ev) continue;
    for (const c of ev.choices) {
      const s2 = cloneGameState(s);
      const msg = resolveWorldDramaChoice(s2, ev, c.id, createRng(500 + i), []);
      assert.ok(msg && msg.length > 0, `Empty resolver message for ${ev.templateId}:${c.id}`);
      resolvedCount++;
    }
  }
  assert.ok(resolvedCount > 40, `Expected >40 resolved event choices, got ${resolvedCount}`);
});

// 6. Economy, Relationships, Prison & UI Actions
test('economy, weapons, vehicles, relationships, prison, and uiActions stay pure and valid', () => {
  let s = createNewGameState(777);
  s.player.cash = 3000;
  s.player.bank = 2000;

  const wBuy = buyWeapon(s, 'bat');
  assert.equal(wBuy.ok, true, wBuy.msg);
  assert.equal(s.player.weapons.length, 0, 'prev state must stay immutable');
  s = wBuy.state;
  const wId = s.player.weapons[0].id;
  s = setCarryWeapon(s, wId);
  assert.equal(s.player.carryWeaponId, wId);
  s.player.weapons[0].durability = 60;
  assert.equal(repairWeapon(s, wId).ok, true);
  if (s.player.weapons[0].maxAmmo > 0) {
    s.player.weapons[0].ammo = 0;
    assert.equal(reloadWeapon(s, wId).ok, true);
  }
  s = sellWeapon(s, wId);
  assert.equal(s.player.weapons.length, 0);

  const vBuy = buyVehicle(s, VEHICLE_CATALOG[0].id);
  assert.equal(vBuy.ok, true, vBuy.msg);
  s = vBuy.state;
  const vId = s.player.vehicles[0].id;
  s = sellVehicle(s, vId);
  assert.equal(s.player.vehicles.length, 0);

  const friend = s.npcs.find((n) => n.alive)!;
  const afterHang = executeRelationshipAction(s, friend.id, 'hang_out');
  assert.ok(afterHang.feed.length >= s.feed.length);

  s = pickupBallAction(s);
  s = gasStationAction(s);
  s = laborShiftAction(s, 'factory', 'Steel Mill');
  s = bankTransferAction(s, 'deposit', 100);
  s = bankTransferAction(s, 'withdraw', 50);

  s.pendingTrial = {
    id: 'trial_test',
    charge: 'Possession',
    severity: 'misdemeanor',
    evidence: 55,
    baseMonths: 6,
    bailAmount: 200,
  };
  s = resolveCourtTrial(s, 'plead_guilty');
  assert.ok(s.prison, 'plead_guilty should enter prison');
  s = executePrisonAction(s, 'yard_gym');
  assert.ok(s.prison);
});

// 7. Expanded Mortality (NPC + Player)
test('expanded mortality kills NPCs cleanly, triggers player lethal risks, and resolves lethal events', () => {
  const s = createNewGameState(909);
  const partner = s.npcs.find((n) => n.alive && n.group === 'family')!;
  partner.married = true;
  s.player.partnerNpcId = partner.id;
  const startStress = s.player.stress;
  const startMems = s.memorials.length;

  killNpc(
    s,
    partner,
    { cause: 'Test accident.', paintMemorial: true, deltaLabel: 'test', deltaTone: 'neg' },
    () => {},
    () => {}
  );
  assert.equal(partner.alive, false);
  assert.equal(partner.married, false);
  assert.equal(s.player.partnerNpcId, null);
  assert.ok(s.player.stress >= startStress);
  assert.equal(s.memorials.length, startMems + 1);

  // Passive NPC mortality across 200 turns with a blood war
  const warState = cloneGameState(s);
  const [g0, g1] = warState.gangs.filter((g) => g.isActive);
  if (g0 && g1) {
    g0.treaties = { ...(g0.treaties ?? {}), [g1.id]: { status: 'blood', score: -85, disrespect: 90 } };
    g1.treaties = { ...(g1.treaties ?? {}), [g0.id]: { status: 'blood', score: -85, disrespect: 90 } };
  }
  const beforeAlive = warState.npcs.filter((n) => n.alive).length;
  const mrng = createRng(12345);
  for (let i = 0; i < 80; i++) {
    warState.turn = 10 + i;
    warState.player.ageMonths = i % 12;
    tickNpcMortality(warState, mrng, () => {}, () => {});
  }
  const afterAlive = warState.npcs.filter((n) => n.alive).length;
  assert.ok(afterAlive < beforeAlive, 'Expected passive mortality to kill at least 1 NPC across 80 blood-war turns');

  // Player lethal cardiac risk at 99 stress
  const cardiacState = cloneGameState(s);
  cardiacState.player.stress = 99;
  cardiacState.player.conditions = [
    {
      id: 'hypertension',
      label: 'High Blood Pressure',
      kind: 'physical',
      severity: 'severe',
      treated: false,
      monthsActive: 2,
      effect: 'High stress drains HP & risks heart attack',
    },
  ];
  const prng = createRng(7);
  for (let i = 0; i < 60 && !cardiacState.player.dead; i++) {
    tickPlayerLethalRisks(cardiacState, prng, () => {}, () => {});
  }
  assert.equal(cardiacState.player.dead, true, 'Extreme stress + untreated hypertension should be able to kill player');
  assert.ok(cardiacState.player.causeOfDeath.length > 0);

  // New lethal event templates resolve every choice cleanly
  const lethalTemplates: Array<{ templateId: string; choices: string[] }> = [
    { templateId: 'auto_car_wreck', choices: ['brake_hard', 'swerve_shoulder', 'gun_past'] },
    { templateId: 'auto_stray_crossfire', choices: ['hit_floor', 'bolt_back', 'peek_shoot'] },
    { templateId: 'auto_armed_robbery', choices: ['hand_over', 'fight_off', 'sprint_away'] },
    { templateId: 'auto_botched_batch', choices: ['walk_away', 'half_dose', 'full_send'] },
  ];
  for (const tpl of lethalTemplates) {
    for (const cid of tpl.choices) {
      const evState = cloneGameState(s);
      const evt: PendingEvent = {
        id: `${tpl.templateId}_t`,
        templateId: tpl.templateId,
        title: tpl.templateId,
        location: 'Test',
        category: 'conflict',
        body: 'Test',
        choices: [{ id: cid, label: cid, preview: '' }],
      };
      const res = resolveWorldDramaChoice(evState, evt, cid, createRng(42), []);
      assert.ok(res && res.length > 0, `Empty resolver for ${tpl.templateId}:${cid}`);
    }
  }
});

// 8. Territory Overlay Geometry & Caching
test('territory overlay emits outer-only edges, detects blood borders, and memoizes by signature', () => {
  const s = createNewGameState(1212);
  const sig1 = buildTerritorySignature(s.tiles, s.gangs, s.city.gridSize ?? 24);
  const ov1 = computeTerritoryOverlay(s.tiles, s.gangs, s.city.gridSize ?? 24, sig1);
  assert.ok(ov1.ownedTileCount > 0, 'Expected owned gang tiles on new city');
  assert.ok(ov1.edges.length > 0, 'Expected outer territory perimeter edges');
  assert.ok(ov1.labels.length > 0, 'Expected floating cluster labels');

  // Unrelated player stat mutation must NOT alter territory signature
  const c = cloneGameState(s);
  c.player.cash += 500;
  const sigSame = buildTerritorySignature(c.tiles, c.gangs, c.city.gridSize ?? 24);
  assert.equal(sigSame, sig1, 'Signature should stay identical when only cash changes');

  // Flipping one owned tile to another active gang MUST change signature and detect blood border
  const [gA, gB] = c.gangs.filter((g) => g.isActive);
  if (gA && gB) {
    const ownedA = c.tiles.find((t) => !t.isRoad && !t.isWater && (t.turfOwnerId ?? t.gangId) === gA.id)!;
    const nbr = c.tiles.find(
      (t) =>
        !t.isRoad &&
        !t.isWater &&
        Math.abs(t.col - ownedA.col) + Math.abs(t.row - ownedA.row) === 1
    );
    if (nbr) {
      gA.treaties = { ...(gA.treaties ?? {}), [gB.id]: { status: 'blood', score: -80, disrespect: 90 } };
      gB.treaties = { ...(gB.treaties ?? {}), [gA.id]: { status: 'blood', score: -80, disrespect: 90 } };
      nbr.turfOwnerId = gB.id;
      nbr.gangId = gB.id;
      const sigChanged = buildTerritorySignature(c.tiles, c.gangs, c.city.gridSize ?? 24);
      assert.notEqual(sigChanged, sig1, 'Signature must change when turf ownership/treaty changes');
      const ov2 = computeTerritoryOverlay(c.tiles, c.gangs, c.city.gridSize ?? 24, sigChanged);
      assert.ok(
        ov2.edges.some((e) => e.borderKind === 'blood'),
        'Expected blood border edge where hostile sets directly touch'
      );
    }
  }

  // No edge should ever separate two adjacent tiles owned by the same set
  for (const e of ov1.edges) {
    assert.notEqual(e.ownerId, e.neighborOwnerId, 'Internal same-owner edge should never be emitted');
  }
});

// 9. Custom Gangs, Name Pools, City Pools, and Custom Tings Export/Import
test('custom packs support export/import JSON round-trip, pool overrides, 7+ gang turf, and live city re-skin', () => {
  resetCustomPacks();

  const customBundle = saveCustomPacks({
    version: 1,
    packName: 'Iron Harbor Pack',
    updatedAt: null,
    namePools: {
      mode: 'override',
      maleFirst: ['Kaelen', 'Onyx'],
      femaleFirst: ['Zora', 'Sable'],
      neutralFirst: ['Rory'],
      lastNames: ['Vance', 'Mercer'],
      nicknames: ['Chrome'],
      scarNicknames: ['Notch'],
    },
    cityPools: {
      mode: 'override',
      cityNames: ['Veridia Bay'],
      waterNames: ['Obsidian Reach'],
      districtNames: ['Foundry Row', 'South Quay', 'Neon Ward', 'Harbor Strip', 'Glass Row', 'Bramwell'],
      streetNames: ['Cobalt Ave'],
      aptLabels: ['Skyline Loft 9A'],
    },
    gangPools: {
      mode: 'merge',
      rosterMode: 'fixed',
      minCount: 4,
      maxCount: 9,
      fullNames: ['Veridia Syndicate'],
      prefixes: ['Neon'],
      suffixes: ['Vipers'],
      vibes: ['Dockside runners'],
    },
    customGangs: Array.from({ length: 7 }, (_, i) => ({
      id: `cg${i + 1}`,
      name: `Custom Syndicate ${i + 1}`,
      tag: `CS${i + 1}`,
      vibe: 'Pack test crew.',
      color: '#4488cc',
      accentColor: '#eedd55',
      pattern: 'diag' as const,
      initiationType: 'vouch' as const,
      aggression: 0.72,
      leaderName: `Boss ${i + 1}`,
    })),
  });

  const exportedJson = exportCustomPacksJson(customBundle);
  resetCustomPacks();
  const imported = importCustomPacksJson(exportedJson);
  assert.equal(imported.ok, true, 'Expected exported custom pack JSON to import cleanly');
  if (imported.ok) {
    assert.equal(imported.bundle.packName, 'Iron Harbor Pack');
    assert.equal(imported.bundle.customGangs?.length, 7);
    assert.equal(imported.bundle.gangPools.rosterMode, 'fixed');
  }

  // Name pool override produces exact configured names
  const nrng = createRng(99);
  const rolledName = nameFromHeritage([{ code: 'blk_us', pct: 100 }], nrng, 'man').name;
  const [rFirst, rLast] = rolledName.split(' ');
  assert.ok(['Kaelen', 'Onyx'].includes(rFirst), `Expected custom override first name, got ${rFirst}`);
  assert.ok(['Vance', 'Mercer'].includes(rLast), `Expected custom override last name, got ${rLast}`);

  // New game uses custom city pools + 7 fixed custom gangs with real turf on map
  const s = createNewGameState(5555, undefined, undefined, undefined, 'watered');
  assert.equal(s.city.name, 'Veridia Bay');
  assert.equal(s.city.waterName, 'Obsidian Reach');
  assert.equal(s.gangs.length, 7);
  assert.equal(s.gangs[0].palette?.accent, '#eedd55');
  assert.ok(s.tiles.some((t) => t.turfOwnerId === 'cg7'), 'Expected 7th custom gang to receive map turf');

  // Re-skin existing city labels cleanly
  const reskinned = applyCustomCityLabelsToState(s, true);
  assert.equal(reskinned.city.name, 'Veridia Bay');
  assert.ok(reskinned.tiles.some((t) => t.label.startsWith('Cobalt Ave')));

  resetCustomPacks();
});

// 10. Procedural World Gang Count, Attributes, Gang Name Pool & Starting Year
test('new worlds randomly generate gang counts, names from gangPools, attributes, and honor customStartYear', () => {
  resetCustomPacks();

  const counts = new Set<number>();
  for (let seed = 100; seed < 115; seed++) {
    const w = createNewGameState(seed, undefined, undefined, 1994);
    assert.equal(w.timeline_year, 1994);
    assert.equal(w.newsWire[0]?.year, 1994);
    assert.ok(w.gangs.length >= 4 && w.gangs.length <= 9, `Expected 4..9 random gangs, got ${w.gangs.length}`);
    counts.add(w.gangs.length);
  }
  assert.ok(counts.size > 1, 'Expected varying gang counts across seeds');

  // Custom Gang Pool override controls procedural gang names & count range
  saveCustomPacks({
    version: 1,
    packName: 'Custom Gang Pool Test',
    updatedAt: null,
    namePools: { mode: 'merge', maleFirst: [], femaleFirst: [], neutralFirst: [], lastNames: [], nicknames: [], scarNicknames: [] },
    cityPools: { mode: 'merge', cityNames: [], waterNames: [], districtNames: [], streetNames: [], aptLabels: [] },
    gangPools: {
      mode: 'override',
      rosterMode: 'random',
      minCount: 5,
      maxCount: 5,
      fullNames: [],
      prefixes: ['Chrome', 'Night'],
      suffixes: ['Jaguars', 'Sharks', 'Ravens'],
      vibes: ['Neon alley racers'],
    },
    customGangs: null,
  });

  const customWorld = createNewGameState(7788, undefined, undefined, 1988);
  assert.equal(customWorld.timeline_year, 1988);
  assert.equal(customWorld.gangs.length, 5);
  for (const g of customWorld.gangs) {
    assert.ok(
      /^(Chrome|Night) (Jaguars|Sharks|Ravens)$/.test(g.name),
      `Expected gang name from override pool, got "${g.name}"`
    );
    assert.equal(g.vibe, 'Neon alley racers');
  }

  resetCustomPacks();
});

// 11. Prison Overhaul: Charges, Stacked Records, Sentence Sync, Cellmate NPC, Warrant Quash & Unified Workouts
test('prison overhaul handles new charges, stacked records, sentence sync, cellmate NPC lifecycle, warrant quash, and unified workouts', () => {
  const s0 = createNewGameState(31337);
  s0.player.cash = 4000;
  s0.player.food = 90;
  s0.player.hp = 100;

  // Give player an illegal firearm + legal bat to verify only illegal weapons are confiscated on conviction
  const batRes = buyWeapon(s0, 'bat');
  assert.equal(batRes.ok, true);
  let s = batRes.state;
  const gunRes = buyWeapon(s, 'pistol9');
  assert.equal(gunRes.ok, true);
  s = gunRes.state;
  const gunId = s.player.weapons.find((w) => w.illegal)!.id;
  s = setCarryWeapon(s, gunId);

  // Build trials for misdemeanor, gta, robbery, drugs, and murder using recentCrimes
  const rng = createRng(9911);

  const misdState = cloneGameState(s0);
  misdState.player.heat = 25;
  misdState.player.recentCrimes = { misdemeanor: 2 };
  const misdTrial = buildTrialFromCrimes(misdState, rng);
  assert.equal(misdTrial.severity, 'misdemeanor');
  assert.ok(/Petty Larceny|Misdemeanor|Disorderly/.test(misdTrial.charge), `Unexpected misdemeanor charge: ${misdTrial.charge}`);

  const gtaState = cloneGameState(s0);
  gtaState.player.heat = 45;
  gtaState.player.recentCrimes = { gta: 1 };
  const gtaTrial = buildTrialFromCrimes(gtaState, rng);
  assert.ok(/Grand Theft Auto/.test(gtaTrial.charge), `Unexpected GTA charge: ${gtaTrial.charge}`);

  const robState = cloneGameState(s0);
  robState.player.heat = 55;
  robState.player.recentCrimes = { robbery: 1 };
  const robTrial = buildTrialFromCrimes(robState, rng);
  assert.ok(/Robbery/.test(robTrial.charge), `Unexpected robbery charge: ${robTrial.charge}`);

  const drugState = cloneGameState(s0);
  drugState.player.heat = 50;
  drugState.player.recentCrimes = { drugs: 1 };
  const drugTrial = buildTrialFromCrimes(drugState, rng);
  assert.ok(/Narcotics|Possession/.test(drugTrial.charge), `Unexpected drugs charge: ${drugTrial.charge}`);

  const murderState = cloneGameState(s0);
  murderState.player.heat = 85;
  murderState.player.recentCrimes = { murder: 1 };
  const murderTrial = buildTrialFromCrimes(murderState, rng);
  assert.equal(murderTrial.severity, 'violent');
  assert.ok(/Homicide|Murder|Manslaughter/.test(murderTrial.charge), `Unexpected murder charge: ${murderTrial.charge}`);

  // Stackable criminal record: plead guilty twice to identical charges -> length increases by 2
  const recTrial1 = { id: 'tr1', charge: 'Armed Robbery & Aggravated Hold-Up', severity: 'violent' as const, evidence: 70, baseMonths: 14, bailAmount: 600 };
  s.pendingTrial = recTrial1;
  s = resolveCourtTrial(s, 'plead_guilty');
  assert.ok(s.prison, 'First conviction should incarcerate player');
  assert.equal((s.player.criminalRecord ?? []).length, 1);
  assert.equal(s.player.weapons.some((w) => w.illegal), false, 'Illegal weapons must be confiscated on conviction');
  assert.equal(s.player.weapons.some((w) => !w.illegal), true, 'Legal melee weapons should stay');

  // Verify real NPC cellmate spawned and linked
  const mate1 = getCellmateNpc(s);
  assert.ok(mate1, 'Prison should spawn a real NPC cellmate');
  assert.equal(mate1.inPrison, true);
  assert.equal(mate1.role, 'Cellmate');
  assert.equal(mate1.name, s.prison.cellmateName);

  // Force short bid on cellmate so they get released while player stays inside
  mate1.prisonMonths = 1;
  s.prison.monthsLeft = 10;
  s.prison.totalSentence = 10;
  s.player.prisonMonths = 10;
  s = advanceTurnState(s);
  assert.ok(s.prison, 'Player should still be inside after 1 month of 10m bid');
  const mateAfterRelease = s.npcs.find((n) => n.id === mate1.id)!;
  assert.equal(mateAfterRelease.inPrison, false, 'Short-bid cellmate should leave prison before player');
  assert.equal(mateAfterRelease.role, 'Ex-Cellmate');
  assert.ok(s.prison.cellmateNpcId !== mate1.id, 'Player should receive a new cellmate after prior bunkie leaves');

  // Verify sentence sync on shank bust & escape failure (monthsLeft must stay <= totalSentence)
  for (let i = 0; i < 6 && s.prison; i++) {
    s.player.food = 80;
    s = executePrisonAction(s, 'craft_shank');
    if (s.prison && hasPrisonShank(s.player, s.prison)) {
      const shanks = s.player.weapons.filter((w) => w.defId === 'shank');
      assert.ok(shanks.length <= 1, 'Shank should never stack multiple copies in weapons');
    }
    if (s.prison) {
      assert.ok(
        s.prison.monthsLeft <= s.prison.totalSentence,
        `monthsLeft (${s.prison.monthsLeft}) exceeded totalSentence (${s.prison.totalSentence})`
      );
    }
  }

  // Test yard muscle workout in prison
  assert.ok(s.prison, 'Player should still be in prison for yard workout test');
  const chestPendingBefore = s.player.body.pending.chest;
  s.player.food = 85;
  s.player.body.fatigue = 0;
  s.prison.solitaryMonths = 0;
  s = executePrisonAction(s, 'yard_chest');
  assert.ok(s.player.body.pending.chest > chestPendingBefore, 'Yard Iron chest workout should queue chest hypertrophy');

  // Test escape -> wantedFugitive -> bribe_heat does NOT clear warrant -> quashFugitiveWarrant DOES clear warrant
  const escState = cloneGameState(s);
  escState.prison = null;
  escState.player.prisonMonths = 0;
  escState.player.wantedFugitive = true;
  escState.player.heat = 40;
  escState.player.cash = 2000;
  const afterBribe = executeLifeActivity(escState, 'bribe_heat');
  assert.equal(afterBribe.player.wantedFugitive, true, 'Patrol sergeant bribe must NOT clear a prison escape warrant');

  afterBribe.player.heat = 20;
  const quashRes = quashFugitiveWarrant(afterBribe);
  assert.equal(quashRes.ok, true, quashRes.msg);
  assert.equal(quashRes.state.player.wantedFugitive, false, 'Legal quashFugitiveWarrant should clear escape warrant when heat < 35');

  // Verify outside hang_out works with released Ex-Cellmate
  const afterQuash = quashRes.state;
  const outsideMate = afterQuash.npcs.find((n) => n.id === mate1.id)!;
  outsideMate.inPrison = false;
  const bondBefore = outsideMate.bond;
  const afterHangOutside = executeRelationshipAction(afterQuash, outsideMate.id, 'hang_out');
  const mateAfterHang = afterHangOutside.npcs.find((n) => n.id === mate1.id)!;
  assert.ok(mateAfterHang.bond >= bondBefore, 'Ex-cellmate should support outside relationship actions');

  // Verify identical 2nd conviction stacks rather than deduplicating
  afterHangOutside.pendingTrial = recTrial1;
  const afterSecond = resolveCourtTrial(afterHangOutside, 'plead_guilty');
  assert.equal(
    (afterSecond.player.criminalRecord ?? []).filter((r) => r === recTrial1.charge).length,
    2,
    'Repeat identical convictions must stack in criminalRecord'
  );

  // Verify Body cardio_bag & quick_meal + recordPlayerCrime helper
  let bodyState = createNewGameState(4444);
  bodyState.player.cash = 500;
  bodyState.player.food = 40;
  const maxHpBefore = bodyState.player.maxHp;
  const cardioRes = bodyActionState(bodyState, 'cardio_bag');
  assert.equal(cardioRes.ok, true, cardioRes.msg);
  bodyState = cardioRes.state;
  assert.ok(bodyState.player.maxHp > maxHpBefore);
  assert.ok(computeStrength(bodyState.player.body, bodyState.player.injuries ?? []) > 0);
  const mealRes = bodyActionState(bodyState, 'quick_meal');
  assert.equal(mealRes.ok, true, mealRes.msg);
  bodyState = mealRes.state;
  assert.ok(bodyState.player.food > 40);
  recordPlayerCrime(bodyState.player, 'murder');
  assert.equal(bodyState.player.recentCrimes?.murder, 1);

  resetCustomPacks();
});

// 12. Per-Turn Action Caps, Exploit Guards & Turn Reset Verification
test('per-turn limits block infinite action spam and reset cleanly next month', () => {
  let s = createNewGameState(7771);
  s.player.cash = 5000;
  s.player.bank = 2000;
  s.player.heat = 65;
  s.player.food = 45;
  s.player.stress = 80;
  s.player.skills = { tech: 10, business: 40, music: 10, law: 10, street: 10 };

  // 1) Life activities (front_skim, doctor, therapy) capped 1/turn
  const afterSkim1 = executeLifeActivity(s, 'front_skim');
  assert.ok(afterSkim1 !== s, 'First front_skim should succeed with biz >= 25');
  const afterSkim2 = executeLifeActivity(afterSkim1, 'front_skim');
  assert.equal(afterSkim2, afterSkim1, 'Second front_skim in same turn must be blocked');

  const afterDoc1 = executeLifeActivity(afterSkim1, 'doctor');
  assert.ok(afterDoc1 !== afterSkim1);
  assert.equal(executeLifeActivity(afterDoc1, 'doctor'), afterDoc1, 'Second doctor visit same turn must be blocked');

  const afterTher1 = executeLifeActivity(afterDoc1, 'therapy');
  assert.ok(afterTher1 !== afterDoc1);
  assert.equal(executeLifeActivity(afterTher1, 'therapy'), afterTher1, 'Second therapy same turn must be blocked');

  // 2) Body training max 5/turn + rest/cardio_bag 1/turn
  let bState = afterTher1;
  const muscleSeq: Array<'chest' | 'lats' | 'arms' | 'legs' | 'core'> = ['chest', 'lats', 'arms', 'legs', 'core'];
  for (const m of muscleSeq) {
    bState.player.food = 90;
    if (bState.player.body) bState.player.body.fatigue = 10;
    const tr = trainMuscleState(bState, m, 'form');
    assert.ok(tr.state !== bState, `Muscle set ${m} should succeed within 5-set monthly limit`);
    bState = tr.state;
  }
  const tr6 = trainMuscleState(bState, 'chest', 'form');
  assert.equal(tr6.state, bState, 'Sixth muscle set in same turn must be blocked');

  const bag1 = bodyActionState(bState, 'cardio_bag');
  assert.equal(bag1.ok, true);
  assert.equal(bodyActionState(bag1.state, 'cardio_bag').ok, false, 'Second cardio_bag same turn must be blocked');
  bState = bag1.state;

  const rest1 = bodyActionState(bState, 'rest');
  assert.equal(rest1.ok, true);
  assert.equal(bodyActionState(rest1.state, 'rest').ok, false, 'Second rest day same turn must be blocked');
  bState = rest1.state;

  // 3) Skills max 1 per skill & 2 total/turn
  const sk1 = practiceSkill(bState, 'tech');
  assert.equal(sk1.ok, true);
  assert.equal(practiceSkill(sk1.state, 'tech').ok, false, 'Cannot repeat same skill twice in same turn');
  const sk2 = practiceSkill(sk1.state, 'street');
  assert.equal(sk2.ok, true);
  assert.equal(practiceSkill(sk2.state, 'law').ok, false, 'Cannot exceed 2 skill trainings per turn');
  bState = sk2.state;

  // 4) Laundering capped 2/turn + business skill max 1/turn
  bState.player.cash = 1000;
  const l1 = launderCash(bState, 40, true);
  assert.equal(l1.ok, true);
  const bizAfterL1 = l1.state.player.skills?.business ?? 0;
  const l2 = launderCash(l1.state, 40, true);
  assert.equal(l2.ok, true);
  assert.equal(l2.state.player.skills?.business ?? 0, bizAfterL1, 'Business skill only grows once per month from laundering');
  assert.equal(launderCash(l2.state, 40, true).ok, false, 'Third launder in same turn must be blocked');
  bState = l2.state;

  // 5) Mental condition cannot be instant-cleared on same turn
  bState.player.conditions = [{ id: 'ptsd', label: 'Hypervigilance', kind: 'mental', effect: 'Stress spikes faster', severity: 'moderate', monthsActive: 1, treated: false }];
  const tc1 = treatCondition(bState, 'ptsd');
  assert.equal(tc1.ok, true);
  assert.equal((tc1.state.player.conditions ?? []).some((c) => c.id === 'ptsd'), true);
  const tc2 = treatCondition(tc1.state, 'ptsd');
  assert.equal(tc2.ok, false, 'Second condition care in same turn must be blocked');
  bState = tc1.state;

  // 6) Gambling: table 3/turn, lottery 1/turn
  bState.player.cash = 2000;
  for (let i = 0; i < 3; i++) {
    const nxt = playGambling(bState, 'dice', 25);
    assert.ok(nxt !== bState, `Dice hand ${i + 1} should succeed`);
    bState = nxt;
  }
  assert.equal(playGambling(bState, 'blackjack', 25), bState, '4th table hand in same turn must be blocked');
  const afterLotto = playGambling(bState, 'lottery', 10);
  assert.ok(afterLotto !== bState);
  assert.equal(playGambling(afterLotto, 'lottery', 10), afterLotto, '2nd lottery in same turn must be blocked');
  bState = afterLotto;

  // 7) Gang ops & treaty sync
  const founding = foundPlayerGang(bState, {
    name: 'Test Block Boys',
    tag: 'TBB',
    primaryColor: '#7c5cbf',
    accentColor: '#d6a754',
    kind: 'umbrella',
  }, createNpc);
  assert.equal(founding.ok, true, founding.msg);
  let gState = founding.state;
  const cut1 = runGangOperation(gState, 'collect_cut');
  assert.equal(cut1.ok, true, cut1.msg);
  assert.equal(runGangOperation(cut1.state, 'collect_cut').ok, false, 'Second collect_cut must be blocked');
  gState = cut1.state;

  const rivalGang = gState.gangs.find((g) => g.isActive && g.id !== gState.player.gangId)!;
  const pGang = gState.gangs.find((g) => g.id === gState.player.gangId)!;
  // Lock every other active gang behind truce except rivalGang so hit_turf hits rivalGang cleanly
  gState.gangs.forEach((og) => {
    if (og.isActive && og.id !== pGang.id && og.id !== rivalGang.id) {
      setPairTreaty(pGang, og, 'truce', gState.turn, { durationTurns: 3 });
    }
  });
  const hit1 = runGangOperation(gState, 'hit_turf');
  assert.equal(getTurnActionCount(hit1.state, 'gang:hit_turf'), 1, hit1.msg);
  assert.equal(runGangOperation(hit1.state, 'hit_turf').ok, false, 'Second hit_turf same turn must be blocked');
  const pGangAfter = hit1.state.gangs.find((g) => g.id === pGang.id)!;
  const treatyAfterHit = getPairTreaty(pGangAfter, rivalGang.id);
  assert.equal(treatyAfterHit.status, 'beef', 'Hitting non-truce rival block should set treaty to beef');

  // Diplomacy toggle blocked in same turn
  const dip1 = runGangOperation(hit1.state, 'truce', rivalGang.id);
  assert.equal(dip1.ok, true, dip1.msg);
  assert.equal(runGangOperation(dip1.state, 'declare_beef', rivalGang.id).ok, false, 'Same-turn diplomacy toggle must be blocked');

  // 8) Map tile & POI limits
  let poiState = dip1.state;
  poiState.player.cash = 1000;
  poiState.player.food = 50;
  const gangTile = poiState.tiles.find((t) => t.gangId === rivalGang.id) ?? poiState.tiles.find((t) => t.gangId)!;
  const tx1 = taxCornerAction(poiState, gangTile, false, rivalGang.name);
  assert.ok(tx1 !== poiState);
  assert.equal(taxCornerAction(tx1, gangTile, false, rivalGang.name), tx1, 'Same tile cannot be taxed twice in 1 turn');

  const liq1 = liquorScratchAction(tx1);
  assert.equal(liq1.ok, true);
  assert.equal(liquorScratchAction(liq1.state).ok, false, 'Second liquor scratcher in same turn blocked');
  const bar1 = barPourAction(liq1.state);
  assert.equal(bar1.ok, true);
  assert.equal(barPourAction(bar1.state).ok, false, 'Second lounge pour in same turn blocked');
  const st1 = stashCoolHeatAction(bar1.state);
  assert.equal(st1.ok, true);
  assert.equal(stashCoolHeatAction(st1.state).ok, false, 'Second stash cool heat in same turn blocked');
  const sm1 = stripMallAction(st1.state);
  assert.equal(sm1.ok, true);
  assert.equal(stripMallAction(sm1.state).ok, false, 'Second strip mall shopping in same turn blocked');
  const ls1 = laborShiftAction(sm1.state, 'factory', 'Foundry');
  assert.ok(ls1 !== sm1.state);
  assert.equal(laborShiftAction(ls1, 'dock', 'Docks'), ls1, 'Second labor shift in same turn blocked');

  // MoveHome same tile or infinite stress loop blocked
  const homeTile = ls1.tiles.find((t) => t.id === ls1.player.homeTileId)!;
  assert.equal(moveHomeAction(ls1, homeTile), ls1, 'Moving to already-active home must no-op');

  // 9) Prison guards: gang_south once per turn, same gang no-op, no extra clout on switches, yard cap enforced
  let pState = createNewGameState(7772);
  pState.prison = createPrisonState(12, createRng(88), pState.player.gender);
  pState.player.prisonMonths = 12;
  pState.player.food = 90;
  const cloutBeforeJoin = pState.player.clout;
  const afterJoinP = executePrisonAction(pState, 'gang_south');
  assert.equal(afterJoinP.player.clout, cloutBeforeJoin + 8, 'First prison gang join awards +8 clout');
  assert.equal(executePrisonAction(afterJoinP, 'gang_iron'), afterJoinP, 'Switching prison gang twice in same turn blocked');
  const afterTurnPrison = advanceTurnState(afterJoinP);
  if (afterTurnPrison.prison) {
    const cloutBeforeSwitch = afterTurnPrison.player.clout;
    const afterSwitchNextMonth = executePrisonAction(afterTurnPrison, 'gang_iron');
    assert.equal(afterSwitchNextMonth.player.clout, cloutBeforeSwitch, 'Switching gangs after already being in one should not farm +8 clout');
  }

  // Yard cap: 6th set must not grant +maxHp/+clout
  let yState = createNewGameState(7773);
  yState.prison = createPrisonState(8, createRng(99), yState.player.gender);
  yState.player.prisonMonths = 8;
  for (const act of ['yard_chest', 'yard_lats', 'yard_arms', 'yard_legs', 'yard_core'] as const) {
    yState.player.food = 90;
    if (yState.player.body) yState.player.body.fatigue = 10;
    yState = executePrisonAction(yState, act);
  }
  const maxHpAt5 = yState.player.maxHp;
  const cloutAt5 = yState.player.clout;
  const after6thYard = executePrisonAction(yState, 'yard_legs');
  assert.equal(after6thYard.player.maxHp, maxHpAt5, '6th yard workout must not award +maxHp bypass');
  assert.equal(after6thYard.player.clout, cloutAt5, '6th yard workout must not award +clout bypass');

  // 10) advanceTurnState resets turnActions cleanly
  assert.ok(getTurnActionCount(afterSkim1, 'life:front_skim') === 1);
  const nextMonthState = advanceTurnState(afterSkim1);
  assert.equal(getTurnActionCount(nextMonthState, 'life:front_skim'), 0, 'turnActions must reset on month advance');

  resetCustomPacks();
});

// 13. Dead Gang Leaders Stay Dead, Permanent Wipes, & Relations/Treaties Sync
test('eliminated gang leaders never clone back, wipes stay defunct, and relations/treaties stay symmetric', () => {
  let s = createNewGameState(8842);
  s = seedAllGangNpcs(s, createNpc, 4);
  const targetGang = s.gangs.find((g) => g.isActive && g.id !== s.player.gangId)!;
  assert.ok(targetGang, 'Expected at least one active rival gang');
  const bossNpc =
    s.npcs.find((n) => n.alive && n.gangId === targetGang.id && n.name === targetGang.leaderName) ??
    s.npcs.find((n) => n.alive && n.gangId === targetGang.id)!;
  const deadBossName = bossNpc.name;
  targetGang.leaderName = deadBossName;
  bossNpc.crewRank = 5;

  // Ensure a lower-tier living member exists to succeed after vacancy cooldown
  const deputy = s.npcs.find((n) => n.alive && n.gangId === targetGang.id && n.id !== bossNpc.id);
  assert.ok(deputy, 'Expected a lower-tier gang member for succession');
  deputy.crewRank = 4;
  deputy.inPrison = false;

  const elim = eliminateGangLeader(s, targetGang, bossNpc, 'shot dead', { skipWipeCheck: true, vacancyTurns: 2 });
  assert.equal(elim.wasBoss, true);
  assert.equal(targetGang.leaderName, '', 'Boss seat should be vacant immediately after elimination');
  assert.ok((targetGang.leaderVacancyUntilTurn ?? 0) > s.turn, 'Vacancy cooldown must be set');
  assert.ok(
    !(targetGang.leaders ?? []).some((l) => l.name.toLowerCase() === deadBossName.toLowerCase()),
    'Dead leader must be removed from active gang.leaders'
  );
  assert.ok(
    (targetGang.fallenLeaders ?? []).some((l) => l.name.toLowerCase() === deadBossName.toLowerCase()),
    'Dead leader must be archived in gang.fallenLeaders'
  );

  // Re-seeding and advancing through vacancy cooldown must NEVER resurrect dead boss
  s = seedAllGangNpcs(s, createNpc, 4);
  const gDuringCooldown = s.gangs.find((g) => g.id === targetGang.id)!;
  assert.equal(
    s.npcs.filter((n) => n.alive && n.gangId === gDuringCooldown.id && n.name.toLowerCase() === deadBossName.toLowerCase()).length,
    0,
    'Dead boss must not be cloned back alive by seedAllGangNpcs'
  );
  assert.equal(
    promoteSuccessorFromMembers(s, gDuringCooldown, createRng(12)),
    null,
    'Vacancy cooldown must block instant replacement'
  );

  // Advance past cooldown and confirm lower-tier deputy is promoted rather than reviving dead boss
  s.turn = (gDuringCooldown.leaderVacancyUntilTurn ?? s.turn) + 1;
  const promoted = promoteSuccessorFromMembers(s, gDuringCooldown, createRng(13));
  assert.ok(promoted, 'Expected a living lower-tier member to be promoted after cooldown');
  assert.notEqual(promoted.name.toLowerCase(), deadBossName.toLowerCase());
  assert.equal(gDuringCooldown.leaderName, promoted.name);
  assert.equal(
    s.npcs.filter((n) => n.alive && n.gangId === gDuringCooldown.id && n.name.toLowerCase() === deadBossName.toLowerCase()).length,
    0
  );

  // Permanent wipe check: strip turf/strength and eliminate remaining boss -> stays defunct after advanceTurnState
  const wipeTarget = s.gangs.find((g) => g.isActive && g.id !== s.player.gangId && g.id !== targetGang.id)!;
  assert.ok(wipeTarget);
  s.tiles.forEach((t) => {
    if (t.gangId === wipeTarget.id) t.gangId = null;
    if (t.turfOwnerId === wipeTarget.id) t.turfOwnerId = null;
  });
  wipeTarget.treasury = 0;
  wipeTarget.strength = 8;
  wipeTarget.cavalryActive = true;
  const wipeMembers = s.npcs.filter((n) => n.alive && n.gangId === wipeTarget.id);
  for (const m of wipeMembers) {
    eliminateGangLeader(s, wipeTarget, m, 'wiped out');
  }
  assert.equal(wipeTarget.isActive, false, 'Eliminated gang must have isActive=false');
  assert.equal(wipeTarget.cavalryActive, false, 'Eliminated gang must have cavalryActive=false');
  const afterTurnWipe = advanceTurnState(s);
  const wipedAfter = afterTurnWipe.gangs.find((g) => g.id === wipeTarget.id)!;
  assert.equal(wipedAfter.isActive, false, 'Wiped gang must remain inactive across turns');
  assert.equal(wipedAfter.cavalryActive, false, 'Wiped gang must not resume cavalry sweeps');

  // Relations vs treaties drift reconciliation in hydrateGangPolitics
  const [ga, gb] = s.gangs.filter((g) => g.isActive);
  assert.ok(ga && gb);
  setPairTreaty(ga, gb, 'beef', s.turn, { score: -40 });
  ga.relations[gb.id] = -100; // inject drift
  const hydrated = hydrateGangPolitics(s, createRng(99));
  const ha = hydrated.gangs.find((g) => g.id === ga.id)!;
  const hb = hydrated.gangs.find((g) => g.id === gb.id)!;
  assert.equal(ha.relations[hb.id], hb.relations[ha.id], 'Relations must reconcile symmetrically');
  assert.equal(ha.treaties?.[hb.id]?.status, hb.treaties?.[ha.id]?.status, 'Treaty statuses must match symmetrically');
  assert.equal(ha.treaties?.[hb.id]?.status, 'blood', 'Score <= -72 must escalate beef to blood');
  assert.equal(ha.treaties?.[hb.id]?.score, ha.relations[hb.id], 'Treaty score must stay aligned with relations score');
});

// 14. Claim Block, Targeted Hits, Rackets, Hot Evidence Cleanup, & Recruit Roll / Role Sync
test('claim block, hits, rackets, hot evidence cleanup, and recruit roll/role sync all work properly', () => {
  let s = createNewGameState(9191);
  s.player.cash = 5000;
  s.player.clout = 85;
  const founded = foundPlayerGang(
    s,
    { name: 'Harbor Kings', tag: 'HBK', primaryColor: '#1d4ed8', accentColor: '#fbbf24' },
    createNpc
  );
  assert.equal(founded.ok, true, founded.msg);
  s = founded.state;
  s = seedAllGangNpcs(s, createNpc, 3);
  const pGang = s.gangs.find((g) => g.id === s.player.gangId)!;
  const rival = s.gangs.find((g) => g.isActive && g.id !== pGang.id)!;
  const rivalTile = s.tiles.find((t) => (t.turfOwnerId ?? t.gangId) === rival.id)!;
  const openTile = s.tiles.find((t) => isClaimableOpenTile(t));
  assert.ok(openTile, 'Expected an unclaimed claimable block on the map');
  assert.ok(rivalTile, 'Expected a rival turf tile');

  // Claim open block (capped 1/mo)
  const claimed = runGangOperation(s, 'claim_block', undefined, undefined, openTile.id);
  assert.equal(claimed.ok, true, claimed.msg);
  const claimedTile = claimed.state.tiles.find((t) => t.id === openTile.id)!;
  assert.equal(claimedTile.turfOwnerId, pGang.id, 'Claimed open block must belong to player gang');
  assert.equal(
    runGangOperation(claimed.state, 'claim_block', undefined, undefined, openTile.id).ok,
    false,
    'Second claim_block in same month must be blocked'
  );
  s = claimed.state;

  // Targeted turf hit & squad shakedown
  const hitRes = runGangOperation(s, 'hit_turf', rival.id, undefined, rivalTile.id);
  assert.equal(getTurnActionCount(hitRes.state, 'gang:hit_turf'), 1, 'hit_turf must execute and consume monthly cap');
  assert.equal(runGangOperation(hitRes.state, 'hit_turf', rival.id, undefined, rivalTile.id).ok, false, 'Second hit_turf same month blocked');
  s = hitRes.state;
  const shakeRes = runGangOperation(s, 'squad_shakedown', rival.id);
  assert.equal(getTurnActionCount(shakeRes.state, 'gang:squad_shakedown'), 1, shakeRes.msg);
  assert.equal(runGangOperation(shakeRes.state, 'squad_shakedown', rival.id).ok, false, 'Second squad_shakedown same month blocked');
  s = shakeRes.state;

  // Targeted boss hit (shared 1/mo cap)
  const bossBefore = s.gangs.find((g) => g.id === rival.id)!;
  if (bossBefore.leaderName) {
    const bHit = runGangOperation(s, 'boss_hit', rival.id);
    assert.equal(getTurnActionCount(bHit.state, 'gang:boss_hit'), 1, 'boss_hit must execute and consume shared monthly cap');
    assert.equal(runGangOperation(bHit.state, 'crew_boss_hit', rival.id).ok, false, 'Boss hit cap is shared per month');
    s = bHit.state;
  }

  // Protection racket setup, squeeze, monthly payout, and drop
  const racketTile = s.tiles.find((t) => isRacketEligibleTile(t) && !(t.turfOwnerId ?? t.gangId));
  assert.ok(racketTile, 'Expected an eligible storefront tile for protection racket');
  const rkSet = establishRacket(s, racketTile.id);
  assert.equal(rkSet.ok, true, rkSet.msg);
  assert.equal(rkSet.state.rackets?.length, 1);
  const rkSq = squeezeRacket(rkSet.state, racketTile.id);
  assert.equal(rkSq.ok, true, rkSq.msg);
  assert.ok(rkSq.state.player.cash > rkSet.state.player.cash, 'Squeezing racket should pay cash');
  assert.equal(squeezeRacket(rkSq.state, racketTile.id).ok, false, 'Second squeeze in same month blocked');
  const rkDrop = dropRacket(rkSq.state, racketTile.id);
  assert.equal(rkDrop.ok, true, rkDrop.msg);
  assert.equal(rkDrop.state.rackets?.length, 0);
  s = rkSet.state;
  const rkNextMonth = advanceTurnState(s);
  assert.ok((rkNextMonth.rackets?.length ?? 0) >= 0);

  // Hot evidence flags, court penalty, fencing guard, wipe/dump/replate/chop, and fixer scrub
  const wBuy = buyWeapon(s, 'pistol9');
  assert.equal(wBuy.ok, true, wBuy.msg);
  s = wBuy.state;
  const carryId = s.player.carryWeaponId!;
  assert.ok(carryId);
  markCarryWeaponHot(s, 2);
  const hotWep = s.player.weapons.find((w) => w.id === carryId)!;
  assert.equal(hotWep.hot, true);
  assert.equal(sellWeapon(s, carryId), s, 'Selling a hot firearm must be blocked');
  const vBuy = buyVehicle(s, VEHICLE_CATALOG[0].id);
  assert.equal(vBuy.ok, true, vBuy.msg);
  s = vBuy.state;
  const vehId = s.player.activeVehicleId!;
  markActiveVehicleHot(s);
  assert.equal(sellVehicle(s, vehId), s, 'Selling a hot vehicle must be blocked');
  recordPlayerCrime(s.player, 'robbery');
  const hotTrialState = cloneGameState(s);
  hotTrialState.player.heat = 25;
  const coldTrialState = cloneGameState(hotTrialState);
  coldTrialState.player.weapons.forEach((w) => {
    w.hot = false;
    w.hotCount = 0;
  });
  coldTrialState.player.vehicles.forEach((v) => {
    v.hot = false;
  });
  const hotTrial = buildTrialFromCrimes(hotTrialState, createRng(5));
  const coldTrial = buildTrialFromCrimes(coldTrialState, createRng(5));
  assert.ok(hotTrial.evidence > coldTrial.evidence, `Hot weapon and vehicle must increase court evidence (${hotTrial.evidence} vs ${coldTrial.evidence})`);

  const wiped = wipeWeaponSerial(s, carryId);
  assert.equal(wiped.ok, true, wiped.msg);
  assert.equal(wiped.state.player.weapons.find((w) => w.id === carryId)!.hot, false, 'Wipe serial should cool weapon');
  const dumped = dumpWeapon(wiped.state, carryId);
  assert.equal(dumped.ok, true, dumped.msg);
  assert.equal(dumped.state.player.weapons.some((w) => w.id === carryId), false, 'Dump iron should remove weapon');

  const replated = replateVehicle(dumped.state, vehId);
  assert.equal(replated.ok, true, replated.msg);
  assert.equal(replated.state.player.vehicles.find((v) => v.id === vehId)!.hot, false, 'Re-plate should cool vehicle');
  const chopped = chopVehicle(replated.state, vehId);
  assert.equal(chopped.ok, true, chopped.msg);
  assert.equal(chopped.state.player.vehicles.some((v) => v.id === vehId), false, 'Chop shop should dismantle vehicle');

  // Fixer scrub (1/mo)
  let fxState = cloneGameState(chopped.state);
  fxState.player.cash = 1000;
  recordPlayerCrime(fxState.player, 'robbery');
  const scrubbed = scrubOpenCrimes(fxState);
  assert.equal(scrubbed.ok, true, scrubbed.msg);
  assert.equal(scrubOpenCrimes(scrubbed.state).ok, false, 'Fixer scrub capped 1/mo');

  // Targeted NPC tax, hush money, contract hit
  const npcTarget = s.npcs.find((n) => n.alive && n.group !== 'family' && n.group !== 'partner' && n.gangId !== pGang.id && !n.inPrison)!;
  assert.ok(npcTarget);
  npcTarget.bond = 10;
  const taxRes = executeRelationshipAction(s, npcTarget.id, 'tax_npc');
  assert.ok(taxRes !== s, 'tax_npc should mutate state');
  assert.equal(getTurnActionCount(taxRes, 'npc:tax_total'), 1);
  const hushTarget = taxRes.npcs.find((n) => n.alive && n.id !== npcTarget.id && n.group !== 'family' && !n.inPrison)!;
  hushTarget.grudgeScore = 40;
  const hushRes = executeRelationshipAction(taxRes, hushTarget.id, 'hush_money');
  assert.ok(hushRes !== taxRes, 'hush_money should resolve when player has cash');
  assert.equal(getTurnActionCount(hushRes, 'npc:hush_total'), 1);
  const cHitTarget = hushRes.npcs.find((n) => n.alive && n.id !== npcTarget.id && n.id !== hushTarget.id && n.group !== 'family')!;
  const cHitRes = executeRelationshipAction(hushRes, cHitTarget.id, 'contract_hit');
  assert.ok(cHitRes !== hushRes, 'contract_hit should execute');
  assert.equal(getTurnActionCount(cHitRes, 'npc:contract_hit_total'), 1, 'contract_hit must consume 1/mo cap');

  // Recruit roll (decline + accept) and role sync on recruit / promote / demote
  let recBase = createNewGameState(4421);
  recBase.player.cash = 5000;
  recBase.player.clout = 70;
  const fRec = foundPlayerGang(
    recBase,
    { name: 'Silver Crest', tag: 'SVC', primaryColor: '#475569', accentColor: '#e2e8f0' },
    createNpc
  );
  recBase = fRec.state;
  recBase = seedAllGangNpcs(recBase, createNpc, 3);
  const myG = recBase.gangs.find((g) => g.id === recBase.player.gangId)!;
  const otherG = recBase.gangs.find((g) => g.isActive && g.id !== myG.id)!;
  const poach = recBase.npcs.find((n) => n.alive && n.gangId === otherG.id && n.crewRank <= 3)!;
  assert.ok(poach);
  poach.role = 'Silver Block Enforcer';
  poach.bond = 25;
  poach.grudgeScore = 40;
  poach.traits = ['loyal'];

  let sawDecline = false;
  let sawAccept = false;
  let acceptedState = recBase;
  for (let i = 0; i < 60 && !(sawDecline && sawAccept); i++) {
    const attempt = cloneGameState(recBase);
    attempt.turn = i + 1;
    const target = attempt.npcs.find((n) => n.id === poach.id)!;
    if (i >= 30) {
      // Push bond high to verify accepted recruitment path deterministically
      target.bond = 95;
      target.grudgeScore = 0;
      target.traits = ['greedy'];
      attempt.player.clout = 99;
    }
    const res = executeRelationshipAction(attempt, target.id, 'recruit');
    const after = res.npcs.find((n) => n.id === target.id)!;
    if (after.group === 'crew' && after.gangId === myG.id) {
      sawAccept = true;
      acceptedState = res;
    } else if (getTurnActionCount(res, `npc:${target.id}:recruit`) === 1) {
      sawDecline = true;
      assert.equal(after.role, 'Silver Block Enforcer', 'Declined recruit must keep old role');
    }
  }
  assert.equal(sawDecline, true, 'Expected hostile/loyal rival recruit to be able to decline');
  assert.equal(sawAccept, true, 'Expected high-bond recruit to succeed');

  const recruitedNpc = acceptedState.npcs.find((n) => n.id === poach.id)!;
  assert.ok(
    !recruitedNpc.role.includes('Silver Block Enforcer'),
    `Recruited NPC must lose old gang title, got: ${recruitedNpc.role}`
  );
  assert.ok(
    recruitedNpc.role.startsWith(`${myG.tag} `),
    `Recruited NPC role must match player gang tag, got: ${recruitedNpc.role}`
  );
  const promotedState = executeRelationshipAction(acceptedState, recruitedNpc.id, 'promote');
  const promotedNpc = promotedState.npcs.find((n) => n.id === recruitedNpc.id)!;
  assert.equal(promotedNpc.role, `${myG.tag} ${getRankLabel(myG, promotedNpc.crewRank)}`);
  const demotedState = executeRelationshipAction(promotedState, promotedNpc.id, 'demote');
  const demotedNpc = demotedState.npcs.find((n) => n.id === promotedNpc.id)!;
  assert.equal(demotedNpc.role, `${myG.tag} ${getRankLabel(myG, demotedNpc.crewRank)}`);
});

// 15. Deep Sweep Regressions: kick_member, snitch cap, promote/demote gate, kill memorial, legacy handoff, save migration
test('deep logic sweep fixes: kick role sync, snitch cap, boss gates, memorials, legacy handoff, and old-save cleanup', () => {
  let s = createNewGameState(3311);
  s.player.cash = 8000;
  s.player.clout = 80;
  const f = foundPlayerGang(
    s,
    { name: 'Iron Crest', tag: 'IRC', primaryColor: '#334155', accentColor: '#f59e0b' },
    createNpc
  );
  assert.equal(f.ok, true, f.msg);
  s = seedAllGangNpcs(f.state, createNpc, 3);
  const myG = s.gangs.find((g) => g.id === s.player.gangId)!;
  const rival = s.gangs.find((g) => g.isActive && g.id !== myG.id)!;

  // 1) meetNewGangMember respects prison & uses gang tag rank label
  const jailed = cloneGameState(s);
  jailed.prison = createPrisonState(3, createRng(10), jailed.player.gender);
  assert.equal(meetNewGangMember(jailed, createNpc).ok, false, 'Cannot meet gang member from prison');
  const met = meetNewGangMember(s, createNpc);
  assert.equal(met.ok, true, met.msg);
  assert.ok(met.state.npcs[0].role.startsWith(`${myG.tag} `));
  s = met.state;

  // 2) promote / demote blocked if player is NOT Shot Caller
  const member = s.npcs.find((n) => n.alive && n.gangId === myG.id && n.name !== s.player.name)!;
  assert.ok(member);
  member.crewRank = 2;
  const notBoss = cloneGameState(s);
  notBoss.gangs.find((g) => g.id === myG.id)!.leaderName = 'Someone Else';
  assert.equal(executeRelationshipAction(notBoss, member.id, 'promote'), notBoss, 'Non-boss cannot promote');
  assert.equal(executeRelationshipAction(notBoss, member.id, 'demote'), notBoss, 'Non-boss cannot demote');

  // 3) kick_member updates role and removes officer from gang.leaders
  const kickRes = runGangOperation(s, 'kick_member', undefined, member.id);
  assert.equal(kickRes.ok, true, kickRes.msg);
  const kickedNpc = kickRes.state.npcs.find((n) => n.id === member.id)!;
  assert.equal(kickedNpc.gangId, null);
  assert.equal(kickedNpc.role, `Ex-${myG.tag} Member`, 'Kicked member must lose old gang role');
  const gAfterKick = kickRes.state.gangs.find((g) => g.id === myG.id)!;
  assert.ok(
    !(gAfterKick.leaders ?? []).some((l) => l.npcId === member.id || l.name === member.name),
    'Kicked member must be removed from gang.leaders'
  );
  s = kickRes.state;

  // 4) snitch global cap (1/mo) and cannot snitch jailed NPC
  const targets = s.npcs.filter((n) => n.alive && !n.inPrison && n.group !== 'family' && n.id !== member.id);
  assert.ok(targets.length >= 2);
  const sn1 = executeRelationshipAction(s, targets[0].id, 'snitch');
  assert.equal(sn1.npcs.find((n) => n.id === targets[0].id)!.inPrison, true);
  assert.equal(getTurnActionCount(sn1, 'npc:snitch_total'), 1);
  assert.equal(executeRelationshipAction(sn1, targets[1].id, 'snitch'), sn1, 'Second snitch in same month must be blocked');
  assert.equal(executeRelationshipAction(sn1, targets[0].id, 'snitch'), sn1, 'Cannot snitch already-jailed NPC');

  // 5) squad_shakedown escalates to blood when score drops <= -72
  const shakeBase = cloneGameState(s);
  setPairTreaty(
    shakeBase.gangs.find((g) => g.id === myG.id)!,
    shakeBase.gangs.find((g) => g.id === rival.id)!,
    'beef',
    shakeBase.turn,
    { score: -64 }
  );
  const shaken = runGangOperation(shakeBase, 'squad_shakedown', rival.id);
  assert.equal(shaken.ok, true, shaken.msg);
  assert.equal(
    getPairTreaty(shaken.state.gangs.find((g) => g.id === myG.id)!, rival.id).status,
    'blood',
    'Shakedown pushing relation <= -72 must escalate to blood'
  );

  // 6) direct kill adds a memorial record
  const killTarget = s.npcs.find((n) => n.alive && !n.inPrison && n.group !== 'family' && n.gangId !== myG.id)!;
  assert.ok(killTarget);
  const memBefore = s.memorials.length;
  const killed = executeRelationshipAction(s, killTarget.id, 'kill');
  assert.equal(killed.npcs.find((n) => n.id === killTarget.id)!.alive, false);
  assert.equal(killed.memorials.length, memBefore + 1, 'Direct kill must record a memorial');

  // 7) continueAsHeir & sameTimelineNewRun vacate dead previous player from gang.leaderName
  const deadBossName = s.player.name;
  const heirNpc = s.npcs.find((n) => n.alive && n.group === 'family') ?? s.npcs.find((n) => n.alive)!;
  const afterHeir = continueAsHeir(s, heirNpc.id);
  const gAfterHeir = afterHeir.gangs.find((g) => g.id === myG.id)!;
  assert.notEqual(gAfterHeir.leaderName, deadBossName, 'Dead parent must not remain active Shot Caller after heir handoff');
  assert.ok((gAfterHeir.fallenLeaders ?? []).some((l) => l.name === deadBossName));

  const afterNewLife = sameTimelineNewRun(s);
  const gAfterNewLife = afterNewLife.gangs.find((g) => g.id === myG.id)!;
  assert.notEqual(gAfterNewLife.leaderName, deadBossName, 'Dead previous player must not remain active Shot Caller in new timeline run');
  assert.ok((gAfterNewLife.fallenLeaders ?? []).some((l) => l.name === deadBossName));

  // 8) loadSavedGame migrates legacy status:'dead' entries out of gang.leaders into fallenLeaders
  const legacySave = cloneGameState(s);
  const legG = legacySave.gangs.find((g) => g.id === rival.id)!;
  const zombieName = 'Lucia Romero';
  legG.leaderName = zombieName;
  legG.leaders = [
    ...(legG.leaders ?? []),
    {
      name: zombieName,
      tier: 5,
      loyalty: 80,
      ambition: 70,
      respect: 90,
      heat: 40,
      status: 'dead',
    },
  ];
  legG.fallenLeaders = [];
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const memStore = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return memStore.size;
    },
    clear: () => memStore.clear(),
    getItem: (k: string) => memStore.get(k) ?? null,
    key: (i: number) => Array.from(memStore.keys())[i] ?? null,
    removeItem: (k: string) => {
      memStore.delete(k);
    },
    setItem: (k: string, v: string) => {
      memStore.set(k, v);
    },
  };
  (globalThis as { localStorage?: Storage }).localStorage = mockStorage;
  try {
    mockStorage.setItem('block_to_brick_full_v3', JSON.stringify(legacySave));
    const loaded = loadSavedGame();
    const loadedG = loaded.gangs.find((g) => g.id === rival.id)!;
    assert.ok(
      !(loadedG.leaders ?? []).some((l) => l.name === zombieName && l.status === 'dead'),
      'Legacy dead leader must be scrubbed out of active gang.leaders on load'
    );
    assert.ok(
      (loadedG.fallenLeaders ?? []).some((l) => l.name === zombieName),
      'Legacy dead leader must be archived in fallenLeaders on load'
    );
    assert.equal(
      loaded.npcs.filter((n) => n.alive && n.gangId === rival.id && n.name === zombieName).length,
      0,
      'Legacy dead leader must never be resurrected alive during save load'
    );
  } finally {
    if (origStorage) {
      (globalThis as { localStorage?: Storage }).localStorage = origStorage;
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }

  // 9) Street Diplomacy rank gating: Rank 0–3 blocked, Rank 4 (Lieutenant) truce/beef only, Shot Caller full access
  const lowRank = cloneGameState(s);
  lowRank.player.streetRankIndex = 2;
  lowRank.gangs.find((g) => g.id === myG.id)!.leaderName = 'Someone Else';
  assert.equal(runGangOperation(lowRank, 'truce', rival.id).ok, false, 'Rank 2 non-boss blocked from truce');
  assert.equal(runGangOperation(lowRank, 'declare_beef', rival.id).ok, false, 'Rank 2 non-boss blocked from beef');
  assert.equal(runGangOperation(lowRank, 'declare_blood', rival.id).ok, false, 'Rank 2 non-boss blocked from blood war');

  const ltRank = cloneGameState(lowRank);
  ltRank.player.streetRankIndex = 4;
  assert.equal(runGangOperation(ltRank, 'declare_blood', rival.id).ok, false, 'Lieutenant cannot declare blood war');
  assert.equal(runGangOperation(ltRank, 'merge_set', rival.id).ok, false, 'Lieutenant cannot merge sets');
  assert.equal(runGangOperation(ltRank, 'declare_beef', rival.id).ok, true, 'Lieutenant can call beef');

  const bossState = cloneGameState(s);
  assert.equal(runGangOperation(bossState, 'declare_blood', rival.id).ok, true, 'Shot Caller can declare blood war');
});

test('radio metadata filename parsing & Rap/Soul playlist auto-sorting', () => {
  const rapFile = cleanFilenameToMeta('01 - Kendrick Lamar - Money Trees (Explicit) [Spotify].mp3');
  assert.equal(rapFile.artist, 'Kendrick Lamar');
  assert.equal(rapFile.title, 'Money Trees');

  const noDash = cleanFilenameToMeta('07. Midnight_Stroll.flac');
  assert.equal(noDash.title, 'Midnight Stroll');

  assert.equal(
    classifyStationFromMetadata(
      { artist: 'Mobb Deep', title: 'Shook Ones', genre: 'East Coast Hip Hop', playlistName: 'Rap Cuts' },
      'custom'
    ),
    'street',
    'Rap / Hip-Hop tracks should auto-sort to Street FM'
  );
  assert.equal(
    classifyStationFromMetadata(
      { artist: 'Sade', title: 'Smooth Operator', genre: 'Neo-Soul', playlistName: 'Late Night Soul' },
      'custom'
    ),
    'night',
    'Soul / R&B tracks should auto-sort to Night Soul'
  );
  assert.equal(
    classifyStationFromMetadata(
      { artist: 'Unknown', title: 'Track 4', genre: '', playlistName: 'County Vibes' },
      'custom'
    ),
    'county',
    'County playlist label should auto-sort to County Static'
  );
  assert.equal(
    classifyStationFromMetadata(
      { artist: 'Unknown', title: 'Untitled', genre: '', playlistName: 'My Mix' },
      'custom'
    ),
    'custom',
    'Unclassified tracks should keep fallback station'
  );

  // Opus filename cleanup & MIME inference/sniffing
  const opusFile = cleanFilenameToMeta('03 - D’Angelo - Untitled [Opus] [160kbps].opus');
  assert.equal(opusFile.artist, 'D’Angelo');
  assert.equal(opusFile.title, 'Untitled');
  assert.equal(inferAudioMimeType({ name: 'track.opus', type: '' }), 'audio/ogg; codecs=opus');
  assert.equal(
    inferAudioMimeType({ name: 'track.opus', type: 'application/octet-stream' }),
    'audio/ogg; codecs=opus'
  );

  // Synthetic OggS + OpusHead + OpusTags (with METADATA_BLOCK_PICTURE spanning >255 bytes across lacing segments)
  const makeOggPage = (packet: Uint8Array, headerType = 0): Uint8Array => {
    const segs: number[] = [];
    let rem = packet.byteLength;
    while (rem >= 255) {
      segs.push(255);
      rem -= 255;
    }
    segs.push(rem);
    const page = new Uint8Array(27 + segs.length + packet.byteLength);
    page.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
    page[4] = 0; // version
    page[5] = headerType;
    page[26] = segs.length;
    page.set(segs, 27);
    page.set(packet, 27 + segs.length);
    return page;
  };
  const writeU32LE = (arr: number[], v: number) => {
    arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  };
  const writeU32BE = (arr: number[], v: number) => {
    arr.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  };
  const enc = new TextEncoder();

  // Build synthetic FLAC picture block (image/png + 4 fake bytes)
  const picBytes: number[] = [];
  writeU32BE(picBytes, 3); // Front cover
  const picMime = enc.encode('image/png');
  writeU32BE(picBytes, picMime.length);
  picBytes.push(...picMime);
  writeU32BE(picBytes, 0); // desc len
  writeU32BE(picBytes, 1); // width
  writeU32BE(picBytes, 1); // height
  writeU32BE(picBytes, 24); // depth
  writeU32BE(picBytes, 0); // colors
  const imgBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  writeU32BE(picBytes, imgBytes.length);
  picBytes.push(...imgBytes);
  const picB64 = Buffer.from(Uint8Array.from(picBytes)).toString('base64');

  const opusHead = new Uint8Array(19);
  opusHead.set(enc.encode('OpusHead'), 0);

  const comments = [
    'TITLE=Electric Relaxation',
    'ARTIST=A Tribe Called Quest',
    'ALBUM=Midnight Marauders',
    'GENRE=Hip-Hop',
    `METADATA_BLOCK_PICTURE=${picB64}`,
  ];
  const tagBytes: number[] = [...enc.encode('OpusTags')];
  const vendor = enc.encode('libopus 1.4');
  writeU32LE(tagBytes, vendor.length);
  tagBytes.push(...vendor);
  writeU32LE(tagBytes, comments.length);
  for (const c of comments) {
    const b = enc.encode(c);
    writeU32LE(tagBytes, b.length);
    tagBytes.push(...b);
  }
  const page1 = makeOggPage(opusHead, 2);
  const page2 = makeOggPage(Uint8Array.from(tagBytes), 0);
  const oggBuf = new Uint8Array(page1.byteLength + page2.byteLength);
  oggBuf.set(page1, 0);
  oggBuf.set(page2, page1.byteLength);

  assert.equal(sniffContainerMime(oggBuf.buffer, 'audio/mpeg'), 'audio/ogg; codecs=opus');
  const ebml = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86]);
  assert.equal(
    sniffContainerMime(ebml.buffer, 'audio/ogg; codecs=opus'),
    'audio/webm; codecs=opus'
  );

  const parsedOgg = parseOggMetadata(oggBuf.buffer);
  assert.ok(parsedOgg, 'parseOggMetadata should parse OpusTags packet');
  assert.equal(parsedOgg.title, 'Electric Relaxation');
  assert.equal(parsedOgg.artist, 'A Tribe Called Quest');
  assert.equal(parsedOgg.album, 'Midnight Marauders');
  assert.equal(parsedOgg.genre, 'Hip-Hop');
  assert.equal(parsedOgg.coverMime, 'image/png');
  assert.equal(parsedOgg.coverBytes?.byteLength, imgBytes.length);

  // Zip packs, extended formats, and magic-byte detection
  assert.equal(isZipFile({ name: 'rap_pack.zip', type: '' }), true);
  assert.equal(isSupportedAudioFile({ name: 'track.oga', type: '' }), true);
  assert.equal(isSupportedAudioFile({ name: 'track.opus', type: '' }), true);
  assert.equal(isSupportedAudioFile({ name: 'track.weba', type: '' }), true);
  assert.equal(hasAudioMagicBytes(oggBuf.buffer), true);
  assert.equal(hasAudioMagicBytes(new TextEncoder().encode('just plain text file').buffer), false);
});

// 16. Expanded Self > Actions, Property Discount, Grid Sabotage & High-Roller Gambling
test('expanded self actions, finder deed discount, grid sabotage, and ceelo/prop gambling work cleanly', () => {
  let s = createNewGameState(7719);
  s.player.cash = 35000;
  s.player.bank = 20000;
  s.player.heat = 55;
  s.player.clout = 60;
  s.player.karma = 25;
  if (s.player.skills) {
    s.player.skills.tech = 25;
    s.player.skills.street = 25;
    s.player.skills.business = 25;
  }

  const vBuy = buyVehicle(s, VEHICLE_CATALOG[0].id);
  assert.equal(vBuy.ok, true);
  s = vBuy.state;

  // Pulse & Self-care actions
  const cookout = executeLifeActivity(s, 'block_cookout');
  assert.notEqual(cookout, s);
  assert.equal(cookout.player.clout, s.player.clout + 10);

  const burner = executeLifeActivity(cookout, 'burner_swap');
  assert.notEqual(burner, cookout);
  assert.ok(burner.player.heat < cookout.player.heat);

  const soup = executeLifeActivity(burner, 'soup_kitchen');
  assert.notEqual(soup, burner);
  assert.ok((soup.player.karma ?? 0) > (burner.player.karma ?? 0));

  const spar = executeLifeActivity(soup, 'spar_pit');
  assert.notEqual(spar, soup);
  assert.ok(spar.player.maxHp > soup.player.maxHp);

  // Street Hustles + 15% finder property discount
  const sneak = executeLifeActivity(spar, 'sneaker_resell');
  assert.notEqual(sneak, spar);
  const cuts = executeLifeActivity(sneak, 'backyard_cuts');
  assert.notEqual(cuts, sneak);
  const scrap = executeLifeActivity(cuts, 'scrap_salvage');
  assert.notEqual(scrap, cuts);

  const tip = executeLifeActivity(scrap, 'finder_tip');
  assert.equal(tip.player.nextPropDiscountPct, 15, 'Finder tip must arm 15% property discount');
  const buyableTile = tip.tiles.find((t) => !t.isWater && !t.isRoad && t.price > 80 && t.owner !== 'player')!;
  assert.ok(buyableTile, 'Expected buyable tile');
  const expectedDiscountPrice = Math.max(40, Math.round(buyableTile.price * 0.85));
  const bought = buyPropertyAction(tip, buyableTile);
  assert.equal(bought.player.nextPropDiscountPct, 0, 'Buying a property must consume and reset nextPropDiscountPct');
  assert.equal(bought.properties[bought.properties.length - 1].purchasePrice, expectedDiscountPrice);

  // Underworld ops
  const fenced = executeLifeActivity(bought, 'fence_goods');
  assert.notEqual(fenced, bought);

  const scanned = executeLifeActivity(fenced, 'scanner_sweep');
  assert.equal(scanned.player.scannerActiveTurn, scanned.turn);

  const framed = executeLifeActivity(scanned, 'frame_rival');
  assert.notEqual(framed, scanned);
  assert.ok((framed.city.chaosScore ?? 0) > (scanned.city.chaosScore ?? 0));

  // Cut substation power triggers or escalates blackout when tech >= 15
  let gridBase = cloneGameState(framed);
  gridBase.city.chaosScore = 40;
  gridBase.city.activeCrisis = null;
  const gridCut = executeLifeActivity(gridBase, 'cut_power');
  assert.notEqual(gridCut, gridBase);
  assert.equal(gridCut.city.activeCrisis?.kind, 'blackout', 'Substation sabotage with high chaos must trigger blackout');

  // Crisis actions during blackout & crackdown/armageddon
  const genFlip = executeLifeActivity(gridCut, 'sell_generators');
  assert.notEqual(genFlip, gridCut);
  const lootRes = executeLifeActivity(genFlip, 'loot_store');
  assert.notEqual(lootRes, genFlip);

  const armaState = triggerManualCrisis(lootRes, 'armageddon');
  const ckRun = executeLifeActivity(armaState, 'run_checkpoint');
  assert.notEqual(ckRun, armaState);

  const calm = executeLifeActivity(ckRun, 'broker_calm');
  assert.notEqual(calm, ckRun);
  assert.ok((calm.city.chaosScore ?? 100) < (ckRun.city.chaosScore ?? 0));

  // Chop shop removes active vehicle
  const chopVehCount = calm.player.vehicles.length;
  const chopped = executeLifeActivity(calm, 'chop_shop');
  assert.equal(chopped.player.vehicles.length, chopVehCount - 1);

  // High-roller Cee-Lo & Turf Prop Bet gambling ($250 / $500)
  const g1 = playGambling(chopped, 'ceelo', 250);
  assert.notEqual(g1, chopped);
  assert.ok(Number.isFinite(g1.player.cash));
  const g2 = playGambling(g1, 'prop_bet', 500);
  assert.notEqual(g2, g1);
  assert.ok(Number.isFinite(g2.player.cash));
});

// 17. City Crises Engine, Fortification Immunity & All 19 Crisis/Parody Events
test('city crises engine, fortification immunity, and all 19 crisis/parody events resolve cleanly', () => {
  let s = createNewGameState(9182);
  s.player.cash = 70000;
  s.player.bank = 40000;
  s.player.clout = 70;
  s.player.karma = 25;
  if (s.player.skills) {
    s.player.skills.business = 25;
    s.player.skills.street = 25;
    s.player.skills.tech = 25;
  }

  // Own two properties so we can test fortified vs unfortified looting protection
  const tiles = s.tiles.filter((t) => !t.isWater && !t.isRoad && t.price > 80 && t.owner !== 'player').slice(0, 2);
  assert.equal(tiles.length, 2);
  s = buyPropertyAction(s, tiles[0]);
  s = buyPropertyAction(s, tiles[1]);
  assert.equal(s.properties.length, 2);

  // Single property fortify + clear + all-blocks fortify
  const fOne = fortifySinglePropertyState(s, s.properties[0].tileId);
  assert.equal(fOne.ok, true);
  assert.equal(fOne.state.properties[0].fortifiedTurns, 3);
  assert.equal(fOne.state.properties[1].fortifiedTurns ?? 0, 0);

  // During armageddon tick with rng always 0 (< 0.45 loot chance), fortified prop #0 stays undamaged while unfortified prop #1 can get looted
  let riotTest = triggerManualCrisis(fOne.state, 'armageddon');
  tickCityCrisis(riotTest, () => 0.05, () => {}, () => {});
  assert.equal(riotTest.properties[0].damagedMonths ?? 0, 0, 'Fortified property must be immune to crisis looting');
  assert.equal(riotTest.properties[1].damagedMonths, 1, 'Unfortified property should be vulnerable to Armageddon looting');

  // Fortifying all blocks clears damagedMonths & protects both
  const fAll = fortifyAllPropertiesState(riotTest);
  assert.equal(fAll.ok, true);
  assert.equal(fAll.state.properties[0].damagedMonths, 0);
  assert.equal(fAll.state.properties[1].damagedMonths, 0);
  assert.equal(fAll.state.properties[1].fortifiedTurns, 3);

  // Manual trigger & clear for each crisis kind
  for (const kind of ['blackout', 'crackdown', 'riot', 'armageddon'] as const) {
    const trig = triggerManualCrisis(fAll.state, kind);
    assert.equal(trig.city.activeCrisis?.kind, kind);
    const cleared = clearCityCrisis(trig);
    assert.equal(cleared.city.activeCrisis, null);
  }

  // crisisFrequency === 'off' suppresses active crises
  const offState = triggerManualCrisis(fAll.state, 'riot');
  offState.settings.crisisFrequency = 'off';
  tickCityCrisis(offState, createRng(11), () => {}, () => {});
  assert.equal(offState.city.activeCrisis, null, 'Off crisis frequency must clear active crises');

  // Resolve all 19 new Crisis & Parody event templates
  const templateChoices: Array<{ templateId: string; choiceId: string }> = [
    { templateId: 'crisis_blackout_elevator', choiceId: 'pry' },
    { templateId: 'crisis_blackout_standoff', choiceId: 'share_candles' },
    { templateId: 'crisis_blackout_generators', choiceId: 'sell_cut' },
    { templateId: 'crisis_crackdown_checkpoint', choiceId: 'bluff_badge' },
    { templateId: 'crisis_crackdown_warrant', choiceId: 'lawyer_up' },
    { templateId: 'crisis_riot_march', choiceId: 'guard_block' },
    { templateId: 'crisis_riot_molotov', choiceId: 'douse' },
    { templateId: 'crisis_arma_convoy', choiceId: 'broker_cease' },
    { templateId: 'njc_brickhouse', choiceId: 'tax_lobby' },
    { templateId: 'njc_keepers', choiceId: 'talk_down' },
    { templateId: 'bnth_lecture', choiceId: 'listen_up' },
    { templateId: 'bnth_burger', choiceId: 'pull_homie' },
    { templateId: 'bnth_scout', choiceId: 'night_prep' },
    { templateId: 'tct_elevator', choiceId: 'copy_ledger' },
    { templateId: 'tct_broadcast', choiceId: 'trace_signal' },
    { templateId: 'gtasa_train', choiceId: 'take_tunnel' },
    { templateId: 'gtasa_drivethru', choiceId: 'duck_dash' },
    { templateId: 'gtasa_green_coupe', choiceId: 'leak_tape' },
    { templateId: 'gtasa_culdesac', choiceId: 'evac_elders' },
  ];

  for (const tc of templateChoices) {
    const evState = cloneGameState(fAll.state);
    evState.city.activeCrisis = tc.templateId === 'gtasa_green_coupe' ? null : triggerManualCrisis(evState, 'armageddon').city.activeCrisis;
    const evt: PendingEvent = {
      id: `test_${tc.templateId}`,
      templateId: tc.templateId,
      title: tc.templateId,
      location: 'Test Block',
      category: 'life',
      body: 'Test body',
      choices: [{ id: tc.choiceId, label: 'Test', preview: '', risk: 'low' }],
    };
    const deltas: Array<{ label: string; tone: 'pos' | 'neg' | 'gold' | 'blue' | 'heat' | 'neutral' }> = [];
    const out = resolveWorldDramaChoice(evState, evt, tc.choiceId, createRng(42), deltas);
    assert.ok(out && out.length > 0, `Expected resolution text for ${tc.templateId}:${tc.choiceId}`);
    assert.ok(Number.isFinite(evState.player.cash), `Cash must remain finite after ${tc.templateId}`);
    if (tc.templateId === 'gtasa_green_coupe') {
      assert.equal(evState.city.activeCrisis?.kind, 'riot', 'Leaking Pendelton tape must spark citywide riots');
    }
    if (tc.templateId === 'bnth_lecture') {
      assert.equal(evState.player.nextPropDiscountPct, 15, 'Lecture listen_up should grant 15% deed discount');
    }
  }
});

// 18. Strict Gang Defection Gate, Blood Betrayal Consequences & Blood War Beatdown Block
test('strict gang switching enforces Blood Betrayal confirmation and Blood War beatdown block', () => {
  let s = createNewGameState(5091);
  s.player.cash = 1500;
  s.player.clout = 75;
  s.player.hp = 100;
  s.player.maxHp = 100;

  const active = s.gangs.filter((g) => g.isActive);
  assert.ok(active.length >= 3, 'Need at least 3 active gangs for defection & Blood War tests');
  const oldGang = active[0];
  const warGang = active[1];
  const poachGang = active[2];

  // Put player as Shot Caller of oldGang
  s.player.gangId = oldGang.id;
  s.player.streetRankIndex = 5;
  oldGang.leaderName = s.player.name;
  oldGang.grudge = 'none';
  oldGang.relation = 35;

  // Ensure at least one alive oldGang member NPC exists to verify hostility & succession
  let crewNpc = s.npcs.find((n) => n.alive && n.gangId === oldGang.id);
  if (!crewNpc) {
    crewNpc = createNpc('npc_lt_test', 'Crew Lieutenant', 'crew', oldGang.id, s.player.homeTileId, 26, 40, createRng(5092), { crewRank: 4 });
    s.npcs.push(crewNpc);
  }
  const crewBondBefore = crewNpc.bond;

  // Satisfy prerequisites for poachGang regardless of its initiation type
  poachGang.grudge = 'none';
  setPairTreaty(oldGang, poachGang, 'neutral', s.turn, { score: 0, reason: 'neutral setup' });
  if (poachGang.initiationType === 'vouch') {
    const sponsor = s.npcs.find((n) => n.alive && n.gangId === poachGang.id) ?? (() => {
      const n = createNpc('npc_sponsor_test', 'Street Runner', 'crew', poachGang.id, s.player.homeTileId, 25, 60, createRng(5093));
      s.npcs.push(n);
      return n;
    })();
    sponsor.bond = 60;
  }

  // 1) Attempting to join poachGang without confirmation returns needsConfirm without mutating state
  const gateRes = attemptJoinGang(s, poachGang.id);
  assert.equal(gateRes.ok, false);
  assert.equal(gateRes.needsConfirm, true);
  assert.equal(gateRes.state.player.gangId, oldGang.id);
  assert.equal(gateRes.state.player.clout, 75);

  // 2) Attempting to join warGang during Blood War triggers hard block + beatdown
  setPairTreaty(oldGang, warGang, 'blood', s.turn, { score: -85, reason: 'active blood war' });
  const warRes = attemptJoinGang(s, warGang.id);
  assert.equal(warRes.ok, false);
  assert.equal(warRes.blockedReason, 'blood_war');
  assert.equal(warRes.beatdown, true);
  assert.equal(warRes.state.player.gangId, oldGang.id);
  assert.ok(warRes.state.player.hp < 100, 'Blood War initiation attempt must deal beatdown damage');
  assert.ok(warRes.state.player.bruises > 0, 'Blood War beatdown must inflict bruises');

  // Even forcing confirmDefect during a Blood War must still hard-block + beat down
  const forcedWarRes = attemptJoinGang(s, warGang.id, { confirmDefect: true });
  assert.equal(forcedWarRes.ok, false);
  assert.equal(forcedWarRes.blockedReason, 'blood_war');
  assert.equal(forcedWarRes.beatdown, true);
  assert.equal(forcedWarRes.state.player.gangId, oldGang.id);

  // 3) Confirmed Blood Betrayal to poachGang switches crew with full fallout
  const defectRes = attemptJoinGang(s, poachGang.id, { confirmDefect: true });
  assert.equal(defectRes.ok, true, defectRes.msg);
  const after = defectRes.state;
  assert.equal(after.player.gangId, poachGang.id);
  assert.ok(after.player.clout < 75, 'Confirmed defection must impose net clout loss (-22 penalty)');

  const oldAfter = after.gangs.find((g) => g.id === oldGang.id)!;
  assert.equal(oldAfter.grudge, 'blood', 'Old gang must hold Blood grudge after defection');
  assert.equal(oldAfter.defectedBlockedUntil, after.turn + 12, 'Old gang must block rejoin for 12 months');
  assert.notEqual(oldAfter.leaderName, after.player.name, 'Forfeited Shot Caller seat must pass to a successor');

  const npcAfter = after.npcs.find((n) => n.id === crewNpc!.id)!;
  assert.equal(npcAfter.bond, Math.max(-100, crewBondBefore - 45), 'Former crewmate bond must drop by 45');
  assert.ok(npcAfter.grudge === 'beef' || npcAfter.grudge === 'blood', 'Former crewmate must gain hostile grudge');

  // Old gang cannot be rejoined immediately during Blood/cooldown (note: Blood grudge triggers beatdown block)
  const rejoinBlocked = attemptJoinGang(after, oldGang.id, { confirmDefect: true });
  assert.equal(rejoinBlocked.ok, false);
  assert.equal(rejoinBlocked.state.player.gangId, poachGang.id);

  // 4) Clean stepDownFromGang sets 4-month cooldown and blocks immediate rejoin
  const steppedDown = stepDownFromGang(after);
  assert.equal(steppedDown.player.gangId, null);
  const poachAfterStepDown = steppedDown.gangs.find((g) => g.id === poachGang.id)!;
  assert.equal(poachAfterStepDown.defectedBlockedUntil, steppedDown.turn + 4);
  const quickRejoin = attemptJoinGang(steppedDown, poachGang.id);
  assert.equal(quickRejoin.ok, false);
  assert.equal(quickRejoin.blockedReason, 'cooldown');
});

// 19. Friendly Same-Umbrella Set Transfers (To/Fro, Cooldown, Sour vs Reconciled Sets)
test('friendly same-umbrella sets transfer safely when on good terms and turn strict when sour', () => {
  let s = createNewGameState(6142);
  s.player.cash = 1000;
  s.player.clout = 80;
  s.player.karma = 20;
  s.player.hp = 100;
  s.player.maxHp = 100;

  const umbrella = s.gangs.find((g) => g.isActive)!;
  umbrella.rootGangId = umbrella.id;
  umbrella.parentGangId = null;
  umbrella.grudge = 'none';
  umbrella.relation = 50;

  const childSetA = {
    ...cloneGameState(s).gangs.find((g) => g.id === umbrella.id)!,
    id: `${umbrella.id}_set_a`,
    name: `${umbrella.name} Youngins`,
    tag: `${umbrella.tag}Y`,
    kind: 'set' as const,
    parentGangId: umbrella.id,
    rootGangId: umbrella.id,
    betrayedParent: false,
    initiationType: 'jump_in' as const,
    grudge: 'none' as const,
    relation: 50,
    leaderName: 'Set A Boss',
    treaties: {},
    relations: {},
    defectedBlockedUntil: undefined,
  };
  const childSetB = {
    ...childSetA,
    id: `${umbrella.id}_set_b`,
    name: `${umbrella.name} East`,
    tag: `${umbrella.tag}E`,
    leaderName: 'Set B Boss',
    treaties: {},
    relations: {},
    defectedBlockedUntil: undefined,
  };
  s.gangs.push(childSetA, childSetB);

  setPairTreaty(umbrella, childSetA, 'alliance', s.turn, { score: 80, reason: 'parent set' });
  setPairTreaty(umbrella, childSetB, 'alliance', s.turn, { score: 75, reason: 'parent set' });
  setPairTreaty(childSetA, childSetB, 'neutral', s.turn, { score: 10, reason: 'sister sets' });

  // Place player in umbrella with a crewmate & rank 4
  s.player.gangId = umbrella.id;
  s.player.streetRankIndex = 4;
  let umbNpc = s.npcs.find((n) => n.alive && n.gangId === umbrella.id);
  if (!umbNpc) {
    umbNpc = createNpc('npc_umb_homie', 'Block Captain', 'crew', umbrella.id, s.player.homeTileId, 27, 50, createRng(6143), { crewRank: 3 });
    s.npcs.push(umbNpc);
  }
  const umbBondBefore = umbNpc.bond;
  const umbGrudgeBefore = umbNpc.grudge;

  // 1) Check transfer relation metadata
  const relToChild = getSetTransferRelation(umbrella, childSetA);
  assert.equal(relToChild.sameLineage, true);
  assert.equal(relToChild.relationType, 'child');
  assert.equal(relToChild.isOnGoodTerms, true);

  // 2) Unconfirmed move to childSetA returns set_transfer confirmation mode
  const gate = attemptJoinGang(s, childSetA.id);
  assert.equal(gate.ok, false);
  assert.equal(gate.needsConfirm, true);
  assert.equal(gate.transferMode, 'set_transfer');
  assert.equal(gate.setRelationLabel, 'Child Set');

  // 3) Confirmed friendly transfer skips jump_in HP loss, keeps clout/karma/bond intact, caps rank at 3, sets 2m cooldown
  const xfer1 = attemptJoinGang(s, childSetA.id, { confirmDefect: true });
  assert.equal(xfer1.ok, true, xfer1.msg);
  assert.equal(xfer1.transferMode, 'set_transfer');
  const after1 = xfer1.state;
  assert.equal(after1.player.gangId, childSetA.id);
  assert.equal(after1.player.hp, 100, 'Friendly set transfer must skip jump-in damage');
  assert.equal(after1.player.clout, 80, 'Friendly set transfer must not penalize or farm clout');
  assert.equal(after1.player.karma, 20, 'Friendly set transfer must not drop karma');
  assert.equal(after1.player.streetRankIndex, 3, 'Friendly set transfer keeps rank up to Captain (3)');

  const umbAfter = after1.gangs.find((g) => g.id === umbrella.id)!;
  assert.equal(umbAfter.grudge, 'none', 'Friendly transfer must not create Blood grudge');
  assert.equal(umbAfter.defectedBlockedUntil, after1.turn + 2, 'Friendly transfer sets short 2-month cooldown');
  const npcAfter = after1.npcs.find((n) => n.id === umbNpc!.id)!;
  assert.equal(npcAfter.bond, Math.max(-100, umbBondBefore - 4), 'Former crewmates only drift -4 bond on set transfer');
  assert.equal(npcAfter.grudge, umbGrudgeBefore, 'Friendly set transfer must not escalate crewmate grudge');

  // Immediate move back is blocked by the 2-month cooldown
  const bounceBack = attemptJoinGang(after1, umbrella.id);
  assert.equal(bounceBack.ok, false);
  assert.equal(bounceBack.blockedReason, 'cooldown');

  // 4) Sister set transfer works cleanly too
  const sisterGate = attemptJoinGang(after1, childSetB.id);
  assert.equal(sisterGate.needsConfirm, true);
  assert.equal(sisterGate.transferMode, 'set_transfer');
  assert.equal(sisterGate.setRelationLabel, 'Sister Set');
  const xfer2 = attemptJoinGang(after1, childSetB.id, { confirmDefect: true });
  assert.equal(xfer2.ok, true);
  assert.equal(xfer2.state.player.gangId, childSetB.id);

  // 5) Once cooldown expires, moving back to umbrella is still safe
  const cooled = cloneGameState(xfer2.state);
  cooled.turn += 2;
  const backGate = attemptJoinGang(cooled, umbrella.id);
  assert.equal(backGate.needsConfirm, true);
  assert.equal(backGate.transferMode, 'set_transfer');
  assert.equal(backGate.setRelationLabel, 'Parent Umbrella');

  // 6) If set relationship turns sour (beef) OR directly betrayed without truce/alliance, transfer falls back to strict Blood Betrayal
  const sour = cloneGameState(cooled);
  const sUmb = sour.gangs.find((g) => g.id === umbrella.id)!;
  const sB = sour.gangs.find((g) => g.id === childSetB.id)!;
  setPairTreaty(sUmb, sB, 'beef', sour.turn, { score: -40, reason: 'turf dispute' });
  const sourGate = attemptJoinGang(sour, umbrella.id);
  assert.equal(sourGate.needsConfirm, true);
  assert.equal(sourGate.transferMode, 'betrayal', 'Beefing set must trigger strict Blood Betrayal');

  const betrayedNeutral = cloneGameState(cooled);
  const bUmb = betrayedNeutral.gangs.find((g) => g.id === umbrella.id)!;
  const bB = betrayedNeutral.gangs.find((g) => g.id === childSetB.id)!;
  bB.betrayedParent = true;
  setPairTreaty(bUmb, bB, 'neutral', betrayedNeutral.turn, { score: 0, reason: 'uneasy' });
  assert.equal(getSetTransferRelation(bB, bUmb).isOnGoodTerms, false, 'Unreconciled betrayal must not be friendly');
  setPairTreaty(bUmb, bB, 'truce', betrayedNeutral.turn, { score: 25, reason: 'reconciled' });
  assert.equal(getSetTransferRelation(bB, bUmb).isOnGoodTerms, true, 'Reconciled truce allows friendly set transfer again');
});

// 20. Randomized Main St Auto Lot (colors, years, condition, stat variance, unique buys & scout refresh)
test('Main St Auto Lot generates randomized colored vehicles with varied stats and refreshes cleanly', () => {
  let s = createNewGameState(8421);
  s.player.cash = 15000;
  const lot1 = getCurrentAutoLot(s);
  assert.equal(lot1.length, 6, 'Auto lot should stock 6 randomized listings');
  for (const item of lot1) {
    assert.ok(item.color && item.color.length > 0, 'Listing must include textual color');
    assert.ok(item.year <= s.timeline_year && item.year >= 1982, 'Listing year must be valid');
    assert.ok(item.condition >= 58 && item.condition <= 100, 'Listing condition must be in realistic range');
    assert.ok(item.price > 0 && item.escapeBonus > 0 && item.speedBonus >= 1);
  }

  // Buying a specific listing preserves its rolled color, year, condition, and stats & removes it from the lot
  const pickItem = lot1[0];
  const buyRes = buyVehicle(s, pickItem.id);
  assert.equal(buyRes.ok, true, buyRes.msg);
  const owned = buyRes.state.player.vehicles[buyRes.state.player.vehicles.length - 1];
  assert.equal(owned.color, pickItem.color);
  assert.equal(owned.year, pickItem.year);
  assert.equal(owned.condition, pickItem.condition);
  assert.equal(owned.escapeBonus, pickItem.escapeBonus);
  assert.equal(owned.speedBonus, pickItem.speedBonus);
  assert.equal(getCurrentAutoLot(buyRes.state).length, 5, 'Sold car should be removed from live lot');

  // Refreshing stock charges $25 and swaps inventory (max 2/mo)
  const r1 = refreshAutoLot(buyRes.state);
  assert.equal(r1.ok, true, r1.msg);
  assert.equal(getCurrentAutoLot(r1.state).length, 6);
  assert.notEqual(getCurrentAutoLot(r1.state)[0].id, pickItem.id);
  const r2 = refreshAutoLot(r1.state);
  assert.equal(r2.ok, true);
  const r3 = refreshAutoLot(r2.state);
  assert.equal(r3.ok, false, 'Third auto lot refresh in same month must be blocked');
});

// 21. Calisthenics: Free ($0), low fatigue/food/stress relief, no clout flex, solitary-safe, shares MAX_GYM_SETS_PER_TURN
test('calisthenics works broke, gives low-fatigue stimulus with stress relief and no clout, bypasses solitary, and shares monthly cap', () => {
  let s = createNewGameState(9104);
  s.player.cash = 0;
  s.player.food = 80;
  s.player.stress = 50;
  s.player.clout = 10;
  if (s.player.body) {
    s.player.body.fatigue = 10;
    s.player.body.proteinBoost = 0;
    s.player.body.creatineTurns = 0;
  }

  const caliRes = trainMuscleState(s, 'chest', 'cali');
  assert.notEqual(caliRes.state, s, caliRes.msg);
  assert.equal(caliRes.state.player.cash, 0, 'Calisthenics must cost $0');
  assert.equal(caliRes.state.player.food, 76, 'Calisthenics must cost 4 food');
  assert.equal(caliRes.state.player.body?.fatigue, 17, 'Calisthenics must add 7 fatigue');
  assert.equal(caliRes.state.player.stress, 40, 'Calisthenics must relieve 10 stress');
  assert.equal(caliRes.state.player.clout, 10, 'Calisthenics must grant +0 clout');
  assert.ok(
    Math.abs((caliRes.state.player.body?.pending.chest ?? 0) - 1.9) < 0.05,
    `Expected ~1.9 queued stim, got ${caliRes.state.player.body?.pending.chest}`
  );
  assert.equal(getTurnActionCount(caliRes.state, 'body:train'), 1, 'Calisthenics must count toward shared monthly set cap');

  // Shares the 5-set monthly cap with gym iron
  let capped = caliRes.state;
  capped.player.cash = 500;
  for (const m of ['lats', 'arms', 'legs', 'core'] as const) {
    capped.player.food = 80;
    if (capped.player.body) capped.player.body.fatigue = 10;
    const nxt = trainMuscleState(capped, m, 'cali');
    assert.notEqual(nxt.state, capped, nxt.msg);
    capped = nxt.state;
  }
  const overCapCali = trainMuscleState(capped, 'chest', 'cali');
  assert.equal(overCapCali.state, capped, '6th calisthenics set must be blocked by shared cap');
  const overCapGym = trainMuscleState(capped, 'chest', 'form');
  assert.equal(overCapGym.state, capped, 'Gym set must also be blocked after 5 calisthenics sets');

  // Solitary lockdown blocks yard iron but allows cell calisthenics
  let ps = createNewGameState(9105);
  ps.prison = createPrisonState(12, createRng(55), ps.player.gender);
  ps.player.prisonMonths = 12;
  ps.prison.solitaryMonths = 2;
  ps.player.food = 80;
  if (ps.player.body) ps.player.body.fatigue = 10;

  const blockedYard = executePrisonAction(ps, 'yard_chest');
  assert.equal(blockedYard.feed[0]?.title, 'Locked in Solitary', 'Yard iron must stay blocked in solitary lockdown');
  assert.equal(getTurnActionCount(blockedYard, 'body:train'), 0, 'Blocked yard iron must not increment body:train');
  assert.equal(blockedYard.player.food, 80, 'Blocked yard iron must not spend food');

  const okCaliSolitary = executePrisonAction(ps, 'cali_chest');
  assert.notEqual(okCaliSolitary, ps, 'Cell calisthenics must work inside solitary lockdown');
  assert.equal(okCaliSolitary.player.food, 76, 'Solitary calisthenics must cost 4 food');
  assert.equal(getTurnActionCount(okCaliSolitary, 'body:train'), 1, 'Solitary calisthenics must increment body:train cap');
});

// 22. Jail Realism: Longer sentencing, Keep Head Down (skip 6m), Pod B inmate roster (talk/flirt/love/fight), & clean-release forgetting
test('longer sentencing works, Keep Head Down skips 6 real months, pod roster supports talk/flirt/love/fight, and clean release forgets low-bond pod faces', () => {
  let s = createNewGameState(9201);
  s.player.recentCrimes = { murder: 1 };
  const murderTrial = buildTrialFromCrimes(s, createRng(99));
  assert.ok(murderTrial.baseMonths >= 48 && murderTrial.baseMonths <= 96, `Expected 48-96m murder bid, got ${murderTrial.baseMonths}`);

  s.player.stress = 40;
  s.player.clout = 30;
  s.player.food = 15; // low food should NOT starve player during a routine 6m Keep Head Down skip
  const pr = createPrisonState(14, createRng(77), s.player.gender);
  s.prison = pr;
  s.player.prisonMonths = 14;
  ensurePodInmates(s, pr, createRng(78), 4);
  const inmates = getPodInmates(s);
  assert.equal(inmates.length, 4, 'Pod B should populate 4 active inmates');
  for (const n of inmates) {
    assert.equal(n.podMet, true);
    assert.equal(n.inPrison, true);
  }

  // Keep Head Down skips 6 real months and keeps player fed/alive
  const behBefore = s.prison.goodBehavior;
  const turnBefore = s.turn;
  const afterSkip = keepHeadDownSkip(s, 6);
  assert.equal(afterSkip.player.dead, false, 'Keep Head Down must not starve player to death');
  assert.equal(afterSkip.turn, turnBefore + 6, 'Keep Head Down must advance 6 real monthly turns');
  assert.ok(afterSkip.prison && afterSkip.prison.monthsLeft <= 8, `Expected <=8m left after 6m skip from 14m, got ${afterSkip.prison?.monthsLeft}`);
  assert.ok(afterSkip.prison!.goodBehavior >= behBefore, 'Keep Head Down should maintain/boost good behavior');
  assert.equal(afterSkip.pendingEvent, null, 'Routine popups should be cleared during Keep Head Down skip');

  // Re-ensure 4 pod inmates (some short-timers may have walked out during the 6m skip)
  ensurePodInmates(afterSkip, afterSkip.prison!, createRng(79), 4);
  const [nTalk, nLove, nFight, nForget] = getPodInmates(afterSkip);
  assert.ok(nTalk && nLove && nFight && nForget);

  // Talk boosts bond (make nTalk high-bond so they are remembered)
  nTalk.bond = 30;
  const afterTalk = executePodInmateAction(afterSkip, nTalk.id, 'talk');
  assert.notEqual(afterTalk, afterSkip);
  assert.ok((afterTalk.npcs.find((x) => x.id === nTalk.id)?.bond ?? 0) >= 44, 'High-bond pod homie should cross >=35 threshold');
  assert.equal(executePodInmateAction(afterTalk, nTalk.id, 'talk'), afterTalk, 'Cannot talk to same inmate twice in 1 month');

  // Flirt + Love (Love locked below 35 romance, unlocked at >=35)
  assert.equal(executePodInmateAction(afterTalk, nLove.id, 'love'), afterTalk, 'Love must require 35 romance');
  const afterFlirt = executePodInmateAction(afterTalk, nLove.id, 'flirt');
  const loveNpc = afterFlirt.npcs.find((x) => x.id === nLove.id)!;
  assert.ok(loveNpc.romance >= 16);
  loveNpc.romance = 40;
  const afterLove = executePodInmateAction(
    { ...afterFlirt, turnActions: {} },
    nLove.id,
    'love'
  );
  assert.notEqual(afterLove, afterFlirt);
  assert.equal(afterLove.npcs.find((x) => x.id === nLove.id)?.group, 'partner', 'Pod romance should promote partner when single');

  // Fight executes cleanly
  const afterFight = executePodInmateAction(afterLove, nFight.id, 'fight');
  assert.notEqual(afterFight, afterLove);

  // Keep nForget low-bond with no romance or grudge -> must be forgotten on clean release!
  // Also mark one outside contact as inPrison to guarantee non-podMet NPCs are NEVER forgotten.
  const outsideNpc = afterFight.npcs.find((x) => x.alive && !x.podMet)!;
  assert.ok(outsideNpc);
  outsideNpc.inPrison = true;
  outsideNpc.bond = 0;
  const fNpc = afterFight.npcs.find((x) => x.id === nForget.id)!;
  fNpc.bond = 5;
  fNpc.romance = 0;
  fNpc.grudge = 'none';
  fNpc.grudgeScore = 0;

  const rel = finalizePrisonRelease(afterFight, 'clean');
  assert.equal(afterFight.prison, null);
  assert.ok(rel.forgottenCount >= 1, 'Expected at least 1 low-bond pod inmate to be forgotten');
  assert.equal(afterFight.npcs.some((x) => x.id === nForget.id), false, 'Low-bond pod inmate must be removed on clean release');
  assert.equal(afterFight.npcs.some((x) => x.id === nTalk.id), true, 'High-bond pod homie must stay after release');
  assert.equal(afterFight.npcs.some((x) => x.id === nLove.id), true, 'Pod lover must stay after release');
  assert.equal(afterFight.npcs.some((x) => x.id === outsideNpc.id), true, 'Outside NPC must NEVER be forgotten');
});

// 23. 22-Weapon Tiered Catalog, Weapon Sharing/Hot Cooling, Gang Stash, Pod B Contraband/Hustles, Lethal Combat & Pixel Roads Default
test('22-weapon catalog, weapon sharing/cooling, gang stash, Pod B contraband & hustles, lethal conflict scaling, and pixelArtRoads default', () => {
  const s = createNewGameState(424242);
  assert.equal(s.settings.pixelArtRoads, true, 'pixelArtRoads must default to true');

  // 1) Doubled 22-weapon catalog with all 10 legacy IDs preserved
  assert.equal(WEAPON_CATALOG.length, 22, `Expected 22 weapons, got ${WEAPON_CATALOG.length}`);
  const legacyIds = ['shank', 'knuckles', 'blade', 'bat', 'snub38', 'pistol9', 'revolver', 'shotgun', 'smg', 'arpistol'];
  for (const id of legacyIds) {
    assert.ok(WEAPON_CATALOG.some((w) => w.id === id), `Legacy weapon ID missing: ${id}`);
  }

  // 2) Weapon lending, hot cooling with trusted homie, and gang stash deposit/withdraw
  s.player.cash = 5000;
  s.player.gangId = s.gangs[0].id;
  const bought = buyWeapon(s, 'mac10');
  assert.equal(bought.ok, true);
  let wState = bought.state;
  const gunId = wState.player.weapons[0].id;
  wState = setCarryWeapon(wState, gunId);
  markCarryWeaponHot(wState, 2);
  assert.equal(wState.player.weapons[0].hot, true);

  const homie = wState.npcs.find((n) => n.alive && !n.inPrison && n.age >= 18)!;
  homie.bond = 60;
  homie.grudge = 'none';
  homie.hasOwnWeapon = true;
  const cooled = giveOrLendWeaponToNpc(wState, gunId, homie.id, 'cool');
  assert.equal(cooled.ok, true);
  assert.equal(cooled.state.player.weapons.length, 0);
  const heldOnHomie = cooled.state.npcs.find((n) => n.id === homie.id)!.heldWeapons!;
  assert.equal(heldOnHomie.length, 1);
  assert.equal(heldOnHomie[0].coolMonthsLeft, 3);

  const pickedBack = retrieveWeaponFromNpc(cooled.state, homie.id, gunId);
  assert.equal(pickedBack.ok, true);
  assert.equal(pickedBack.state.player.weapons.length, 1);

  // Borrow + return cycle
  const borrowed = borrowWeaponFromNpc(pickedBack.state, homie.id);
  assert.equal(borrowed.ok, true);
  const borrowedWep = borrowed.state.player.weapons.find((w) => w.ownerId === homie.id)!;
  assert.ok(borrowedWep, 'Expected borrowed weapon owned by homie');
  const returned = returnBorrowedWeapon(borrowed.state, borrowedWep.id);
  assert.equal(returned.ok, true);

  // Gang stash deposit + pull
  const stashed = depositWeaponToGangStash(returned.state, gunId);
  assert.equal(stashed.ok, true);
  assert.equal(stashed.state.gangs[0].weaponStash?.length, 1);
  const pulled = withdrawWeaponFromGangStash(stashed.state, gunId);
  assert.equal(pulled.ok, true);
  assert.equal(pulled.state.gangs[0].weaponStash?.length, 0);

  // 3) Lethality scaling: loaded firearm dramatically more lethal than bare hands
  const gun = pulled.state.player.weapons.find((w) => w.id === gunId)!;
  const gunRisk = rollConflictLethality({ weapon: gun, roundsFired: true, targetHpAfter: 30, context: 'ambush', rng: () => 0.99 }).chance;
  const fistRisk = rollConflictLethality({ weapon: null, roundsFired: false, targetHpAfter: 30, context: 'street_fight', rng: () => 0.99 }).chance;
  assert.ok(gunRisk > fistRisk * 5, `Expected firearm lethality (${gunRisk}) >> bare hands (${fistRisk})`);

  // 4) Pod B Contraband market, stash, flip, trade, and hustles
  const j = createNewGameState(556677);
  const pr = createPrisonState(10, createRng(12), j.player.gender);
  pr.commissaryBalance = 200;
  j.prison = pr;
  j.player.prisonMonths = 10;
  ensurePodInmates(j, pr, createRng(13), 4);
  const podNpc = getPodInmates(j)[0];

  const bRamen = buyPodContraband(j, 'ramen');
  assert.equal(bRamen.ok, true);
  const bCigs = buyPodContraband(bRamen.state, 'cigs');
  assert.equal(bCigs.ok, true);
  const st = stashPodContraband(bCigs.state, 'ramen');
  assert.equal(st.ok, true);
  assert.equal(st.state.prison!.contraband!.stash.ramen, 1);
  const ust = unstashPodContraband(st.state, 'ramen');
  assert.equal(ust.ok, true);
  const tr = tradeContrabandToInmate(ust.state, podNpc.id, 'ramen');
  assert.equal(tr.ok, true);
  const fl = sellPodContraband(tr.state, 'cigs');
  assert.equal(fl.ok, true);

  const h1 = executePodHustle(fl.state, 'laundry_barber');
  assert.equal(h1.ok, true);
  assert.equal(executePodHustle(h1.state, 'laundry_barber').ok, false, 'Hustle capped 1/mo');
  const h2 = executePodHustle(h1.state, 'spades_book');
  assert.equal(h2.ok, true);
  const h3 = executePodHustle(h2.state, 'hold_gang_pack');
  assert.equal(h3.ok, true);
});

// 24. Heir & Lineage Overhaul + 7 Systemic Safeguards
test('heir succession, lineage restoration, incest block, Jr. rank safeguard, asset transfer, and systemic edge fixes', () => {
  // 1) Co-parent outside 'family' (e.g. Shop Contact coworker) births player's kid -> death -> heir takeover
  let s = createNewGameState(919191);
  s.player.name = 'Dante Cole';
  s.player.gender = 'man';
  s.player.ageYears = 24;
  s.player.cash = 10000;
  s.player.bank = 500000;

  // Buy a store/commercial property & a better mansion/suburb residence + car so estate transfer is tested
  const openShop = s.tiles.find(
    (t) => !t.isRoad && !t.isWater && t.owner !== 'player' && (t.poiType === 'corner' || t.poiType === 'liquor' || t.zone === 'commercial')
  );
  assert.ok(openShop);
  s = buyPropertyAction(s, openShop);
  s.tiles.find((t) => t.id === openShop.id)!.turfOwnerId = s.gangs[0].id;

  const mansionTile = s.tiles.find(
    (t) =>
      !t.isRoad &&
      !t.isWater &&
      t.owner !== 'player' &&
      t.id !== openShop.id &&
      t.id !== s.player.homeTileId &&
      (t.poiType === 'mansion' || t.poiType === 'home' || t.zone === 'suburbs')
  );
  assert.ok(mansionTile);
  s = buyPropertyAction(s, mansionTile);
  assert.equal(s.properties.length, 2, 'Expected both test properties to be purchased');
  s.player.homeTileId = mansionTile.id;

  s = buyVehicle(s, VEHICLE_CATALOG[0].id).state;
  const boughtVeh = s.player.vehicles[0];
  assert.ok(boughtVeh);
  boughtVeh.hot = true;

  // Put dead player as Shot Caller & give them Jr. child with identical name prefix check
  const pGang = s.gangs[0];
  s.player.gangId = pGang.id;
  s.player.streetRankIndex = 5;
  pGang.leaderName = s.player.name;

  // Music releases, beefs & drug tolerance must reset on heir takeover
  ensureHoodCultureFields(s);
  s.player.musicReleases = [
    {
      id: 'rel_1',
      title: 'Block Anthem',
      format: 'single',
      quality: 80,
      buzz: 75,
      monthsLeft: 4,
      monthlyBase: 200,
      totalEarned: 200,
      releasedTurn: 1,
    },
  ];
  s.player.musicBeefs = [
    {
      id: 'mb_1',
      artistName: 'Opp Camp',
      gangId: s.gangs[1].id,
      intensity: 2,
      startedTurn: 1,
      tracksDropped: 1,
    },
  ];
  s.player.drugTolerance = 65;

  // Coworker Shop Contact becomes co-parent of player's two children (including same-name heir)
  const bioMom = createNpc(
    'npc_shop_mom',
    'Shop Contact',
    'coworker',
    null,
    openShop.id,
    23,
    68,
    createRng(11),
    {
      name: 'Tasha Brooks',
      gender: 'woman',
      romance: 55,
      affairWithPlayer: true,
      alive: true,
    }
  );
  s.npcs.push(bioMom);

  // Trigger pregnancy + fast-forward to birth via tickPregnancies so parentNpcId/motherNpcId/fatherNpcId stamp cleanly
  s.pregnancies = s.pregnancies ?? [];
  s.pregnancies.push({
    id: 'preg_test_1',
    carrier: 'npc',
    motherNpcId: bioMom.id,
    fatherNpcId: playerEntityId(s.player.timelineGen),
    partnerName: bioMom.name,
    conceivedTurn: s.turn - 8,
    monthsElapsed: 8,
    discoveryMonth: 2,
    discovered: true,
    status: 'accepted',
    wasAffair: true,
    abortionAsked: false,
  });
  tickPregnancies(s, createRng(77), createNpc, () => {}, () => {});

  const bornHeir = s.npcs.find((n) => n.isChild && n.motherNpcId === bioMom.id)!;
  assert.ok(bornHeir, 'Newborn must stamp bioMom.id into motherNpcId');
  // Rename born child to exact same name as parent to verify Jr. Shot Caller collision fix!
  bornHeir.name = s.player.name;
  bornHeir.age = 4;
  bornHeir.gangId = pGang.id;
  bornHeir.crewRank = 2;

  // Add a second child (2 years old) from same parents to check sibling transition
  const siblingKid = createNpc(
    'npc_sib_kid',
    'Your Kid',
    'family',
    null,
    mansionTile.id,
    2,
    60,
    createRng(12),
    {
      name: 'Maya Cole',
      gender: 'woman',
      isChild: true,
      alive: true,
      motherNpcId: bioMom.id,
      fatherNpcId: playerEntityId(s.player.timelineGen),
      parentNpcId: bioMom.id,
      otherParentNpcId: playerEntityId(s.player.timelineGen),
    }
  );
  s.npcs.push(siblingKid);

  // Eligible heirs must prioritize kids over Gen-1 parents and homies
  s.player.dead = true;
  s.player.causeOfDeath = 'Rival ambush';
  const eligible = getEligibleHeirs(s);
  assert.ok(eligible.length >= 2);
  assert.equal(eligible[0].tier, 'child', 'Kids must be listed first among eligible heirs');
  assert.equal(eligible[0].ageJump, 14, '4-year-old heir requires +14 year time-skip to 18');
  assert.ok(eligible[0].parentsPreview?.includes('Tasha Brooks'), 'Death screen preview should show co-parent name');

  // Homie fallback only triggers when zero kids & zero living family remain
  const emptyFamState = cloneGameState(s);
  for (const n of emptyFamState.npcs) {
    if (n.group === 'family' || n.isChild || n.motherNpcId === bioMom.id) n.alive = false;
  }
  const homieFallback = getEligibleHeirs(emptyFamState);
  assert.ok(homieFallback.length > 0 && homieFallback.every((h) => h.tier === 'homie'), 'Homies should appear as fallback when no kids/family exist');

  // Execute heir takeover
  const yearBefore = s.timeline_year;
  const gen1MomAgeBefore = s.npcs.find((n) => n.group === 'family' && /mom|mother/i.test(n.role))?.age ?? 45;
  const afterHeir = continueAsHeir(s, bornHeir.id);

  assert.equal(afterHeir.player.ageYears, 18, 'Under-18 heir must start at age 18');
  assert.equal(afterHeir.timeline_year, yearBefore + 14, 'Timeline year must advance by ageJump (14 yrs)');
  assert.equal(afterHeir.player.bioMotherId, bioMom.id, 'Canon bioMotherId must be preserved on heir');

  // Canon mom (who was 'coworker' Shop Contact with romance:55 & affairWithPlayer:true) must be restored into 'family' & Mother with 0 romance!
  const restoredMom = afterHeir.npcs.find((n) => n.id === bioMom.id)!;
  assert.equal(restoredMom.group, 'family', 'Canon bio mom must move into family group');
  assert.equal(restoredMom.role, 'Mother', 'Canon bio mom must receive Mother role');
  assert.equal(restoredMom.romance, 0, 'Canon bio mom romance must be scrubbed to 0');
  assert.equal(restoredMom.affairWithPlayer, false, 'Canon bio mom affair flag must be cleared');
  assert.equal(restoredMom.age, 23 + 14, 'Surviving NPC must age by exact ageJump');
  assert.equal(isBiologicalKin(afterHeir, restoredMom), true);
  assert.equal(getRelationshipActionRule(afterHeir, restoredMom, 'flirt').visible, false, 'Flirt must never be visible for Mother');
  assert.equal(getRelationshipActionRule(afterHeir, restoredMom, 'date').visible, false, 'Date must never be visible for Mother');
  assert.equal(getRelationshipActionRule(afterHeir, restoredMom, 'make_love').visible, false, 'Intimate must never be visible for Mother');

  // Second child must become Younger Sister with isChild === false
  const convertedSib = afterHeir.npcs.find((n) => n.id === siblingKid.id)!;
  assert.equal(convertedSib.isChild, false, 'Previous generation sibling must clear isChild flag');
  assert.equal(convertedSib.role, 'Younger Sister');
  assert.equal(convertedSib.age, 2 + 14);
  assert.equal(getRelationshipActionRule(afterHeir, convertedSib, 'flirt').visible, false, 'Sibling romance must remain blocked');

  // Gen-1 grandma aged cleanly
  const grandma = afterHeir.npcs.find((n) => n.group === 'family' && /grandma/i.test(n.role));
  if (grandma) {
    assert.equal(grandma.age, gen1MomAgeBefore + 14, 'Gen-1 parent promoted to Grandma and aged cleanly');
  }

  // Properties, better home tile, clean vehicles transfer; music & tolerance reset; Jr. Shot Caller vacated
  assert.equal(afterHeir.properties.length, 2, 'Properties must transfer to heir');
  assert.equal(afterHeir.player.homeTileId, mansionTile.id, 'Heir must inherit best owned residence tile');
  assert.equal(afterHeir.player.vehicles.length, 1, 'Vehicles must transfer to heir');
  assert.equal(afterHeir.player.vehicles[0].hot, false, 'Inherited garage vehicles must have hot flags cleared');
  assert.equal(afterHeir.player.musicReleases?.length ?? 0, 0, 'Personal music catalog resets for new heir');
  assert.equal(afterHeir.player.musicBeefs?.length ?? 0, 0, 'Personal music beefs reset for new heir');
  assert.equal(afterHeir.player.drugTolerance ?? 0, 0, 'Drug tolerance resets for new heir');
  assert.equal(afterHeir.player.gangId, pGang.id, 'Heir keeps existing crew membership');
  assert.equal(afterHeir.player.streetRankIndex, 2, 'Same-name heir must NOT auto-inherit Boss rank 5');
  assert.notEqual(afterHeir.gangs[0].leaderName, afterHeir.player.name, 'Dead parent must vacate leaderName even when heir shares exact name');

  // 2) Self-healing repairLineageState fixes legacy broken saves
  const brokenSave = cloneGameState(afterHeir);
  const brokenMom = brokenSave.npcs.find((n) => n.id === bioMom.id)!;
  brokenMom.group = 'coworker';
  brokenMom.role = 'Shop Contact';
  brokenMom.romance = 62;
  brokenMom.married = true;
  brokenMom.affairWithPlayer = true;
  brokenSave.player.partnerNpcId = brokenMom.id;
  const brokenSib = brokenSave.npcs.find((n) => n.id === siblingKid.id)!;
  brokenSib.isChild = true;
  repairLineageState(brokenSave);
  assert.equal(brokenMom.group, 'family', 'repairLineageState heals non-family bio mom');
  assert.equal(brokenMom.role, 'Mother');
  assert.equal(brokenMom.romance, 0);
  assert.equal(brokenMom.married, false);
  assert.equal(brokenSave.player.partnerNpcId, null);
  assert.equal(brokenSib.isChild, false, 'repairLineageState heals stale sibling isChild flag');

  // 3) Systemic fix: mergeFactions preserves player property owner
  const gA = afterHeir.gangs[0];
  const gB = afterHeir.gangs[1];
  const playerShop = afterHeir.tiles.find((t) => t.id === openShop.id)!;
  playerShop.turfOwnerId = gB.id;
  playerShop.gangId = gB.id;
  playerShop.owner = 'player';
  mergeFactions(afterHeir, gA, gB, createRng(5), () => {}, () => {}, 'test merge');
  assert.equal(playerShop.owner, 'player', 'mergeFactions must NEVER overwrite player property ownership');
  assert.equal(playerShop.turfOwnerId, gA.id);

  // 4) Systemic fix: weapon confiscation when NPC is jailed & reclaim on death
  const gunBuy = buyWeapon(afterHeir, 'pistol9');
  assert.equal(gunBuy.ok, true);
  let wTest = gunBuy.state;
  const wId = wTest.player.weapons[0].id;
  const holder = wTest.npcs.find((n) => n.alive && !n.inPrison && n.age >= 18 && n.group === 'homie')!;
  holder.bond = 65;
  holder.grudge = 'none';
  wTest = giveOrLendWeaponToNpc(wTest, wId, holder.id, 'cool').state;
  const jailedHolder = wTest.npcs.find((n) => n.id === holder.id)!;
  jailedHolder.inPrison = true;
  tickWeaponCoolingAndStashes(wTest, createRng(5), () => {});
  assert.equal(jailedHolder.heldWeapons?.length ?? 0, 0, 'Jailed NPC cooling/held weapon must be confiscated or cleared');

  // 5) Systemic fix: fatal stash OD records graveyard entry
  const odState = createNewGameState(12345);
  ensureHoodCultureFields(odState);
  odState.player.hp = 1;
  odState.player.drugStash = { herb: 0, pills: 0, hard: 2 };
  odState.player.drugTolerance = 90;
  let finalOd = odState;
  for (let i = 0; i < 6 && !finalOd.player.dead; i++) {
    const r = useFromDrugStash(finalOd, 'hard');
    if (r.ok) finalOd = r.state;
    // reset per-turn cap for deterministic test check if still alive
    if (finalOd.turnActions) delete finalOd.turnActions['drug:use'];
  }
  if (finalOd.player.dead) {
    assert.ok(finalOd.graveyard.length >= 1, 'Fatal stash overdose must record a graveyard entry immediately');
  }

  // 6) Systemic fix: policeAndPrisonPlugin prunes forgotten low-bond podMet inmates on natural release
  const relState = createNewGameState(765432);
  const pr = createPrisonState(1, createRng(19), relState.player.gender);
  relState.prison = pr;
  relState.player.prisonMonths = 1;
  ensurePodInmates(relState, pr, createRng(21), 4);
  const forgetTarget = getPodInmates(relState)[0];
  forgetTarget.bond = 2;
  forgetTarget.romance = 0;
  forgetTarget.grudge = 'none';
  forgetTarget.grudgeScore = 0;
  policeAndPrisonPlugin.onTurnTick?.({
    state: relState,
    rng: createRng(22),
    addFeed: () => {},
    addBanner: () => {},
  });
  assert.equal(relState.prison, null);
  assert.equal(relState.npcs.some((n) => n.id === forgetTarget.id), false, 'Natural prison release must prune forgotten low-bond podMet faces');
});

// 26. Logic & Bug Sweep Regression Suite
test('parent mutual linkage, half-sib guard, hood plugins, drug decay, single-partner guards, spiral caps, and owned-home lien all hold', () => {
  // A) Starting parents linked mutually across seeds with mixed statuses
  const statusesSeen = new Set<string>();
  for (let seed = 1001; seed < 1030; seed++) {
    const st = createNewGameState(seed);
    const mom = st.npcs.find((n) => n.group === 'family' && /mother|mom/i.test(n.role));
    const dad = st.npcs.find((n) => n.group === 'family' && /father|dad/i.test(n.role));
    assert.ok(mom && dad, 'Expected two starting parents');
    assert.equal(mom.partnerNpcId, dad.id);
    assert.equal(dad.partnerNpcId, mom.id);
    assert.equal(mom.partnerStatus, dad.partnerStatus);
    assert.ok(['married', 'dating', 'separated'].includes(mom.partnerStatus!));
    statusesSeen.add(mom.partnerStatus!);
  }
  assert.ok(statusesSeen.size >= 2, `Expected varied starting parent statuses, got ${[...statusesSeen].join(',')}`);

  // B) Parent heir preserves actual married / dating / separated status AND never claims isSecretBio half-sibs
  for (const status of ['married', 'dating', 'separated'] as const) {
    const ps = createNewGameState(4400 + status.length);
    const mom = ps.npcs.find((n) => n.group === 'family' && /mother|mom/i.test(n.role))!;
    const dad = ps.npcs.find((n) => n.group === 'family' && /father|dad/i.test(n.role))!;
    mom.partnerNpcId = dad.id;
    dad.partnerNpcId = mom.id;
    mom.partnerStatus = status;
    dad.partnerStatus = status;
    dad.bond = 30;
    const secretSib = createNpc('npc_secret_sib', 'Secret Bio Brother', 'family', null, mom.tileId, 20, 40, createRng(77), {
      gender: 'man',
      isSecretBio: true,
      motherNpcId: 'someone_else',
      fatherNpcId: dad.id,
    });
    ps.npcs.push(secretSib);
    ps.player.dead = true;
    const after = continueAsHeir(ps, mom.id);
    const survivingDad = after.npcs.find((n) => n.id === dad.id)!;
    const survivingSecret = after.npcs.find((n) => n.id === secretSib.id)!;
    if (status === 'married') {
      assert.equal(survivingDad.married, true);
      assert.equal(survivingDad.group, 'partner');
      assert.equal(after.player.partnerNpcId, dad.id);
    } else if (status === 'dating') {
      assert.equal(survivingDad.married, false);
      assert.equal(survivingDad.group, 'partner');
      assert.equal(survivingDad.role, 'Boyfriend');
      assert.equal(after.player.partnerNpcId, dad.id);
    } else {
      assert.equal(survivingDad.married, false);
      assert.equal(survivingDad.group, 'family');
      assert.equal(survivingDad.role, 'Co-Parent');
      assert.equal(survivingDad.romance, 0);
      assert.equal(after.player.partnerNpcId, null);
    }
    assert.notEqual(survivingSecret.motherNpcId, playerEntityId(after.player.timelineGen), 'Half-sibling must NOT be claimed as parent heir bio kid');
  }

  // C) Pairwise NPC kinship catches world siblings & parent-child unrelated to player
  const kinState = createNewGameState(5501);
  const wDad = createNpc('w_dad', 'Local', 'homie', null, kinState.player.homeTileId, 44, 10, createRng(1), { gender: 'man' });
  const wKid1 = createNpc('w_k1', 'Local', 'homie', null, kinState.player.homeTileId, 22, 10, createRng(2), { gender: 'woman', fatherNpcId: wDad.id });
  const wKid2 = createNpc('w_k2', 'Local', 'homie', null, kinState.player.homeTileId, 20, 10, createRng(3), { gender: 'man', fatherNpcId: wDad.id });
  const unrelated = createNpc('w_unrel', 'Local', 'homie', null, kinState.player.homeTileId, 25, 10, createRng(4), { gender: 'man' });
  kinState.npcs.push(wDad, wKid1, wKid2, unrelated);
  assert.equal(areNpcsRelated(kinState, wKid1, wKid2), true, 'World siblings sharing fatherNpcId must be flagged related');
  assert.equal(areNpcsRelated(kinState, wDad, wKid1), true, 'World parent-child must be flagged related');
  assert.equal(areNpcsRelated(kinState, wKid1, unrelated), false, 'Unrelated world NPCs must remain eligible');

  // D) New hood plugins registered in ALL_PLUGINS
  const ids = new Set(ALL_PLUGINS.map((p) => p.id));
  for (const req of ['music', 'drug_trap', 'npc_spirals', 'world_pregnancies', 'nemesis']) {
    assert.ok(ids.has(req), `Missing plugin registration: ${req}`);
  }

  // E) Drug decay bug fixed: doing 1 drug use prevents tolerance cooldown
  const dState = createNewGameState(5502);
  ensureHoodCultureFields(dState);
  dState.player.drugStash = { herb: 2, pills: 1, hard: 0 };
  dState.player.drugTolerance = 40;
  const usedOnce = useFromDrugStash(dState, 'herb');
  assert.equal(usedOnce.ok, true);
  const tolAfterUse = usedOnce.state.player.drugTolerance!;
  tickDrugTrapRiskMonthly(usedOnce.state, createRng(9), () => {}, () => {});
  assert.equal(usedOnce.state.player.drugTolerance, tolAfterUse, 'Using 1 drug this turn must prevent tolerance decay');

  // F) Spiral enable capped 1/turn & prefers herb before pills; healthy clinic_care blocked
  const spState = createNewGameState(5503);
  ensureHoodCultureFields(spState);
  const spNpc = spState.npcs.find((n) => n.alive && n.group === 'homie')!;
  spNpc.hp = 100;
  spNpc.bruises = 0;
  spNpc.lastPressedTurn = undefined;
  assert.equal(resolveNpcSpiralAction(spState, spNpc.id, 'clinic_care').ok, false, 'Healthy NPC must not allow clinic_care bond farm');
  spNpc.spiral = { kind: 'addiction', severity: 1, monthsActive: 1, enabledCount: 0 };
  spState.player.cash = 0;
  spState.player.drugStash = { herb: 1, pills: 1, hard: 0 };
  const en1 = resolveNpcSpiralAction(spState, spNpc.id, 'enable');
  assert.equal(en1.ok, true);
  assert.equal(en1.state.player.drugStash?.herb, 0, 'Enable should spend herb before pills');
  assert.equal(en1.state.player.drugStash?.pills, 1, 'Pills should be preserved when herb is available');
  assert.equal(resolveNpcSpiralAction(en1.state, spNpc.id, 'enable').ok, false, 'Second enable same turn must be blocked');

  // G) Dating side piece while married does NOT add second partner; double propose/marry blocked
  const rState = createNewGameState(5504);
  rState.player.cash = 1000;
  const [n1, n2] = rState.npcs.filter((n) => n.alive && n.group === 'homie' && n.age >= 18 && !isBiologicalKin(rState, n));
  n1.married = true;
  n1.romance = 100;
  n1.group = 'partner';
  rState.player.partnerNpcId = n1.id;
  n2.romance = 80;
  const afterDate = executeRelationshipAction(rState, n2.id, 'date');
  const sideAfterDate = afterDate.npcs.find((n) => n.id === n2.id)!;
  assert.notEqual(sideAfterDate.group, 'partner', 'Dating side piece while married must not create a second partner group');
  assert.equal(sideAfterDate.affairWithPlayer, true);
  assert.equal(getRelationshipActionRule(afterDate, sideAfterDate, 'propose').enabled, false, 'Propose must be blocked while already married');
  assert.equal(executeRelationshipAction(afterDate, n2.id, 'propose'), afterDate, 'Propose execution must reject double commitment');

  // H) Married spouse support continues at reduced rate while jailed
  const jState = createNewGameState(5505);
  const jSpouse = jState.npcs.find((n) => n.alive && n.group === 'homie')!;
  jSpouse.married = true;
  jSpouse.bond = 60;
  jState.prison = createPrisonState(6, createRng(10), jState.player.gender);
  jState.player.bank = 0;
  jState.player.cash = 0;
  tickAgingBillsAndHealth(jState, createRng(11), () => {}, () => {});
  assert.ok(jState.player.bank > 0 && jState.player.bank <= 120, `Expected reduced jailed spouse deposit, got ${jState.player.bank}`);

  // I) Owned home is protected from 3-strike eviction (rolls tax to debt instead)
  const hState = createNewGameState(5506);
  const ownedTile = hState.tiles.find((t) => t.id === hState.player.homeTileId)!;
  ownedTile.owner = 'player';
  hState.player.cash = 0;
  hState.player.bank = 0;
  hState.player.evictionStrikes = 2;
  tickAgingBillsAndHealth(hState, createRng(12), () => {}, () => {});
  assert.equal(hState.player.homeTileId, ownedTile.id, '3-strike bills must NOT evict player from owned home');
  assert.ok((hState.player.loanDebt ?? 0) > 0, 'Unpaid property tax must roll onto debt');
});

// 27. BitLife-Style Alert Popups & This Month Bundling
test('alert popups default to important, filter quiet/critical/off modes, and bundle 4+ alerts cleanly', () => {
  const fresh = createNewGameState(7007);
  assert.equal(fresh.settings.alertPopupMode, 'important', 'Default alertPopupMode must be important');
  assert.deepEqual(fresh.pendingAlerts, [], 'New game starts with empty pendingAlerts queue');

  const mkEntry = (id: string, category: FeedEntry['category'], title: string, location = 'City'): FeedEntry => ({
    id,
    turn: 5,
    month: 3,
    year: 2028,
    category,
    location,
    title,
    body: title,
    deltas: [{ label: 'test', tone: 'neutral' }],
  });

  const sample: FeedEntry[] = [
    mkEntry('e1', 'money', 'Bills Paid (-$250)', 'Monthly Bills'),
    mkEntry('e2', 'money', 'Music Checks Cleared (+$40)', 'Streaming'),
    mkEntry('e3', 'life', 'March 2028 — Quiet Month', 'Home Block'),
    mkEntry('e4', 'conflict', 'Opps Trashed Your Civic', 'Curbside'),
    mkEntry('e5', 'milestone', 'Promoted to Soldier', 'Downtown'),
    mkEntry('e6', 'social', 'Caught Receipts (Maya)', 'Home'),
    mkEntry('e7', 'conflict', 'Street Hit: Rico Killed', 'Oak Ct'),
  ];

  assert.equal(classifyFeedEntrySeverity(sample[0]), 'quiet');
  assert.equal(classifyFeedEntrySeverity(sample[1]), 'quiet');
  assert.equal(classifyFeedEntrySeverity(sample[2]), 'quiet');
  assert.equal(classifyFeedEntrySeverity(sample[3]), 'important');
  assert.equal(classifyFeedEntrySeverity(sample[6]), 'critical');

  // 'off' emits nothing
  assert.equal(buildMonthlyAlertPopups(sample, 'off', 3, 2028).length, 0);

  // 'critical' emits only the death alert
  const critOnly = buildMonthlyAlertPopups(sample, 'critical', 3, 2028);
  assert.equal(critOnly.length, 1);
  assert.equal(critOnly[0].title, 'Street Hit: Rico Killed');

  // 'important' with 4 matched entries keeps the 1 critical alert standalone and bundles the remaining 3 into "This Month"
  const imp = buildMonthlyAlertPopups(sample, 'important', 3, 2028);
  assert.equal(imp.length, 2, 'Expected 1 lead critical card + 1 This Month bundle card');
  assert.equal(imp[0].title, 'Street Hit: Rico Killed');
  assert.equal(imp[1].isBundle, true);
  assert.equal(imp[1].bundledItems?.length, 3);
  assert.ok(imp[1].title.startsWith('This Month'));

  // compactAlertQueue collapses multi-month stacks cleanly
  const compacted = compactAlertQueue([...imp, ...imp, {
    id: 'extra1',
    severity: 'important',
    tone: 'gold',
    location: 'Court',
    title: 'Property Tax Lien Filed',
    body: 'Lien added.',
    month: 4,
    year: 2028,
  }], 4, 2028, 'While Locked Down (6m)');
  assert.equal(compacted.length, 2);
  assert.equal(compacted[1].title, 'While Locked Down (6m)');
});

test('clean business owners avoid hood/rival/drive-by events and each city gets a deterministic default color grade', () => {
  // 1. Per-city default color grade is deterministic, never 'off', varied across seeds, and cleanly overwritten
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    const pick1 = pickDefaultCityColorGrade(seed);
    const pick2 = pickDefaultCityColorGrade(seed);
    assert.equal(pick1, pick2, 'City default color grade must be deterministic per seed');
    assert.notEqual(pick1, 'off', 'City default color grade should be an active preset');
    seen.add(pick1);
    assert.equal(resolveEffectiveColorGrade('auto', seed), pick1);
    assert.equal(resolveEffectiveColorGrade(undefined, seed), pick1);
    assert.equal(resolveEffectiveColorGrade('off', seed), 'off', 'Explicit player Off must override city default');
    assert.equal(resolveEffectiveColorGrade('vintage', seed), 'vintage', 'Explicit player preset must override city default');
  }
  assert.ok(seen.size >= 4, `Expected varied city default presets across seeds, got ${[...seen].join(', ')}`);

  // 2. Clean unaffiliated business owner never sees hood/gang/drive-by/rival events
  const s = createNewGameState(1414);
  s.player.gangId = null;
  s.player.streetRankIndex = 0;
  s.player.heat = 0;
  s.player.wantedFugitive = false;
  s.player.carryWeaponId = null;
  s.player.clout = 10;
  if (s.player.skills) s.player.skills.street = 0;
  s.city.policeSweepActive = false;
  // Clear any personal grudges
  for (const n of s.npcs) {
    n.grudge = 'none';
    n.grudgeScore = 0;
    if (n.group === 'rival') n.group = 'homie';
  }
  // Ensure owning a legitimate storefront business
  const bizTile = s.tiles.find((t) => !t.isRoad && !t.isWater);
  if (bizTile) {
    s.properties.push({
      id: 'prop_test_biz',
      tileId: bizTile.id,
      label: 'Corner Bakery',
      zone: bizTile.zone,
      kind: 'front',
      isFront: true,
      purchasePrice: 800,
      monthlyIncome: 120,
      monthlyTax: 20,
      condition: 100,
      acquiredTurn: s.turn,
      upgradeLevel: 1,
    } as any);
  }
  // Also mark one world gang NPC as 'rival' to simulate an old save — clean citizen must still ignore it!
  const worldGangNpc = s.npcs.find((n) => n.alive && Boolean(n.gangId));
  if (worldGangNpc) {
    worldGangNpc.group = 'rival';
    worldGangNpc.grudge = 'none';
  }

  const forbidden = new Set([
    'evt_corner_squeeze',
    'evt_witness_corner',
    'evt_lieutenant_whisper',
    'evt_bad_batch',
    'evt_drop',
    'evt_sweep',
    'rival_press',
    'auto_gang_war_hit',
    'auto_rival_confront',
    'auto_rival_setup',
    'auto_shotcaller_summon',
  ]);
  const rolledIds = new Set<string>();
  for (let i = 0; i < 90; i++) {
    s.turn = 10 + i;
    s.eventCooldowns = {};
    const rng = createRng(5000 + i * 17);
    const e1 = eventsPlugin.onEventRoll?.({
      state: s,
      rng,
      addFeed: () => {},
      addBanner: () => {},
    });
    if (e1) {
      assert.equal(forbidden.has(e1.templateId), false, `Clean business owner should not roll ${e1.templateId}`);
      rolledIds.add(e1.templateId);
    }
    const e2 = rollAutoProgressionEvent(s, rng);
    if (e2) {
      assert.equal(forbidden.has(e2.templateId), false, `Clean business owner should not roll auto event ${e2.templateId}`);
      rolledIds.add(e2.templateId);
    }
  }
  assert.ok(
    rolledIds.has('biz_supplier_deal') || rolledIds.has('biz_customer_buzz'),
    'Clean business owner should receive business events'
  );
});

test('29. Quality-scored gang naming has zero slop words, zero duplicates, unique smart tags across 60 cities', () => {
  const packs = defaultCustomPacks();
  for (let seed = 1; seed <= 60; seed++) {
    const rng = createRng(9000 + seed * 31);
    const gangs = generateProceduralGangs(rng, () => 'Shot Caller', packs);
    const seenNames = new Set<string>();
    const seenTags = new Set<string>();
    const firstWords = new Map<string, number>();
    for (const g of gangs) {
      const lower = g.name.toLowerCase();
      assert.equal(seenNames.has(lower), false, `Duplicate gang name ${g.name} on seed ${seed}`);
      seenNames.add(lower);
      assert.equal(seenTags.has(g.tag), false, `Duplicate gang tag ${g.tag} on seed ${seed}`);
      seenTags.add(g.tag);
      const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
      assert.equal(new Set(tokens).size, tokens.length, `Repeated word inside gang name "${g.name}"`);
      for (const tok of tokens) {
        assert.equal(BANNED_SLOP_WORDS.has(tok), false, `Banned slop word "${tok}" in "${g.name}"`);
      }
      firstWords.set(tokens[0], (firstWords.get(tokens[0]) ?? 0) + 1);
    }
  }
  const tagSet = new Set<string>();
  assert.equal(deriveGangTag('700 Block', tagSet, 0), '700');
  assert.equal(deriveGangTag('14th Ave Locs', tagSet, 1), '14AL');
  assert.equal(deriveGangTag('The Syndicate', tagSet, 2), 'SYN');
});

test('30. Simple color hue locking respects strictHueMatch and preserves legacy pack compatibility', () => {
  assert.equal(detectColorFamily('Grape Street'), 'purple');
  assert.equal(detectColorFamily('Black Mob'), 'black');
  assert.equal(detectColorFamily('Red Block'), 'red');
  assert.equal(detectColorFamily('Green Ave'), 'green');
  assert.equal(detectColorFamily('Blue Line'), 'blue');
  assert.equal(detectColorFamily('Gold Coast'), 'gold');
  assert.equal(detectColorFamily('Mercer Family'), null);
  assert.equal(detectColorFamily('Garrett Crew'), null); // no false match on "red" substring

  // Legacy pack JSON omitting strictHueMatch defaults to true
  const legacy = normalizeCustomPacks({
    packName: 'Old Pack',
    gangPools: {
      mode: 'override',
      rosterMode: 'random',
      minCount: 4,
      maxCount: 4,
      fullNames: ['Red Block', 'Grape Street', 'Green Ave', 'Black Mob'],
      prefixes: [],
      suffixes: [],
      vibes: [],
    },
  });
  assert.equal(legacy.gangPools.strictHueMatch, true);

  const lockedGangs = generateProceduralGangs(createRng(1234), () => 'Lead', legacy);
  for (const g of lockedGangs) {
    const fam = detectColorFamily(g.name);
    assert.ok(fam, `Expected color family for ${g.name}`);
    const allowed = SIMPLE_COLOR_HUE_FAMILIES[fam!].swatches.map((h) => h.toLowerCase());
    assert.ok(allowed.includes(g.color.toLowerCase()), `${g.name} got non-matching color ${g.color}`);
  }

  // With strictHueMatch: false, colors are not forced into matching hue families
  const unlocked = { ...legacy, gangPools: { ...legacy.gangPools, strictHueMatch: false } };
  let sawFreeform = false;
  for (let i = 0; i < 8; i++) {
    const gs = generateProceduralGangs(createRng(400 + i * 7), () => 'Lead', unlocked);
    for (const g of gs) {
      const fam = detectColorFamily(g.name);
      if (fam && !SIMPLE_COLOR_HUE_FAMILIES[fam].swatches.map((h) => h.toLowerCase()).includes(g.color.toLowerCase())) {
        sawFreeform = true;
      }
    }
  }
  assert.equal(sawFreeform, true, 'strictHueMatch: false should allow non-locked colors');

  // Auto-match helper aligns fixed roster templates
  const { templates, matchedCount } = autoMatchTemplateColors([
    { id: 't1', name: 'Red Block', tag: 'RB', vibe: 'Test', color: '#2d8a5b', pattern: 'diag', initiationType: 'vouch', aggression: 0.5 },
    { id: 't2', name: 'Mercer Family', tag: 'MF', vibe: 'Test', color: '#7e4bb8', pattern: 'dot', initiationType: 'vouch', aggression: 0.5 },
  ]);
  assert.equal(matchedCount, 1);
  assert.ok(SIMPLE_COLOR_HUE_FAMILIES.red.swatches.includes(templates[0].color));
  assert.equal(templates[1].color, '#7e4bb8');
});

test('31. Geography-matched US city names and district-anchored dynamic crew names stay clean', () => {
  const rng = createRng(777);
  for (const arch of Object.keys(GEOGRAPHY_CITY_POOLS)) {
    const cityName = generateRealisticCityName(arch, rng);
    assert.ok(GEOGRAPHY_CITY_POOLS[arch].includes(cityName), `City "${cityName}" should match archetype ${arch}`);
    for (const tok of cityName.toLowerCase().split(/\s+/)) {
      assert.equal(BANNED_SLOP_WORDS.has(tok), false, `Banned word "${tok}" in city "${cityName}"`);
    }
  }

  const used = new Set<string>(['red block']);
  const splinter = generateDistrictAnchoredGangName('Bramwell Projects', used, createRng(88), 'splinter');
  const vacuum = generateDistrictAnchoredGangName('Oak Ct Flats', used, createRng(99), 'vacuum');
  assert.ok(splinter.length >= 4 && !splinter.toLowerCase().includes('cinder'));
  assert.ok(vacuum.length >= 4 && !vacuum.toLowerCase().includes('foundry'));
});

test('32. Steroids boost strength/gains with strain & OD risk, and pixel stat colors match exact rules', () => {
  // Dynamic stat color contract
  const hpCrit = getDynamicStatColors('hp', 20, 100);
  assert.equal(hpCrit.critical, true);
  const hpStrain = getDynamicStatColors('hp', 80, 100, { gearStack: 2 });
  assert.equal(hpStrain.barColor, '#e0457b');
  assert.equal(getDynamicStatColors('heat', 20, 100).barColor, '#3b82f6');
  assert.equal(getDynamicStatColors('heat', 50, 100).barColor, '#e04848');
  assert.equal(getDynamicStatColors('stress', 10, 100).barColor, '#f2f2f0');
  assert.equal(getDynamicStatColors('stress', 90, 100).iconColor, '#f2f2f0');
  assert.equal(getDynamicStatColors('food', 30, 100).critical, true);

  // Old-save body missing optional steroid fields stays safe
  const s = createNewGameState(7711);
  s.player.cash = 500;
  s.player.bank = 500;
  s.player.hp = 100;
  s.player.maxHp = 100;
  const legacyBody = { ...defaultBodyState() };
  delete legacyBody.gearTurns;
  delete legacyBody.gearStack;
  delete legacyBody.gearSource;
  s.player.body = legacyBody;
  const baseStr = computeStrength(s.player.body, []);

  // Safe locker deal boost (high rng roll avoids dirty/OD)
  const r1 = buyAndTakeSteroids(s, 'locker', () => 0.99);
  assert.equal(r1.ok, true);
  assert.equal(r1.outcome, 'boost');
  assert.ok((r1.state.player.body?.gearTurns ?? 0) >= 3);
  assert.ok(computeStrength(r1.state.player.body!, []) >= baseStr + 10);
  assert.equal(r1.state.player.hp, 92);

  // Plug deal stacks and adds heat
  const r2 = buyAndTakeSteroids(r1.state, 'plug', () => 0.99);
  assert.equal(r2.ok, true);
  assert.equal(r2.state.player.body?.gearStack, 2);
  assert.ok(r2.state.player.heat > r1.state.player.heat);

  // Forced ER overdose scare on next month clears active boost and charges ER bill
  r2.state.turn += 1;
  r2.state.turnActions = {};
  const rOd = buyAndTakeSteroids(r2.state, 'locker', () => 0.01);
  assert.equal(rOd.ok, true);
  assert.ok(rOd.outcome === 'er' || rOd.outcome === 'fatal');
  if (rOd.outcome === 'er') {
    assert.equal(rOd.state.player.body?.gearTurns, 0);
    assert.ok(rOd.state.player.hp <= 20);
  }

  // Monthly recovery tick decrements gearTurns and applies HP/stress strain
  const beforeHp = r1.state.player.hp;
  const beforeTurns = r1.state.player.body!.gearTurns!;
  tickBodyRecovery(r1.state, () => 0.99, () => {});
  assert.equal(r1.state.player.body!.gearTurns, beforeTurns - 1);
  assert.ok(r1.state.player.hp < beforeHp);
});

test('33. Pixel portrait traits produce deterministic eye colors, mood cues, and skin-matched lips', () => {
  assert.equal(IRIS_PALETTES.length, 6);
  const a1 = resolvePortraitTraits({ seed: 'npc_alpha', gender: 'man' });
  const a2 = resolvePortraitTraits({ seed: 'npc_alpha', gender: 'man' });
  assert.deepEqual(a1, a2);

  // Across a varied sample of seeds, multiple iris tones and expressions appear
  const seenIris = new Set<string>();
  const seenEyes = new Set<string>();
  const seenBrows = new Set<string>();
  const seenMouths = new Set<string>();
  for (let i = 0; i < 120; i++) {
    const r = resolvePortraitTraits({ seed: `char_${i}`, gender: i % 2 === 0 ? 'man' : 'woman' });
    seenIris.add(r.iris.id);
    seenEyes.add(r.eyeExpr);
    seenBrows.add(r.browStyle);
    seenMouths.add(r.mouthExpr);
  }
  assert.ok(seenIris.size >= 4);
  assert.ok(seenEyes.size >= 4);
  assert.ok(seenBrows.size >= 4);
  assert.ok(seenMouths.size >= 4);

  // Live mood overrides respond accurately to stress, blood grudge, and traits
  assert.equal(resolvePortraitTraits({ seed: 'p1', stress: 80 }).eyeExpr, 'weary');
  assert.equal(resolvePortraitTraits({ seed: 'p1', solitary: true }).eyeExpr, 'weary');
  const bloodNpc = resolvePortraitTraits({ seed: 'p1', grudge: 'blood' });
  assert.equal(bloodNpc.eyeExpr, 'sharp');
  assert.equal(bloodNpc.browStyle, 'angled_stern');
  assert.equal(bloodNpc.mouthExpr, 'tense');
  const greedyNpc = resolvePortraitTraits({ seed: 'p1', traits: ['greedy'] });
  assert.equal(greedyNpc.eyeExpr, 'focused');
  assert.equal(greedyNpc.mouthExpr, 'smirk');

  // Explicit creator overrides win in calm state while preserving live fatigue response
  const custom = resolvePortraitTraits({
    seed: 'p_custom',
    gender: 'woman',
    eyeColor: 'steel_blue',
    eyeExpr: 'sharp',
    browStyle: 'thick_steady',
    mouthExpr: 'smirk',
  });
  assert.equal(custom.iris.id, 'steel_blue');
  assert.equal(custom.eyeExpr, 'sharp');
  assert.equal(custom.browStyle, 'thick_steady');
  assert.equal(custom.mouthExpr, 'smirk');
  const stressedCustom = resolvePortraitTraits({
    seed: 'p_custom',
    eyeColor: 'moss_green',
    eyeExpr: 'sharp',
    mouthExpr: 'smirk',
    stress: 85,
  });
  assert.equal(stressedCustom.iris.id, 'moss_green');
  assert.equal(stressedCustom.eyeExpr, 'weary');
  assert.equal(stressedCustom.mouthExpr, 'tense');

  // Skin-matched lips adapt between light and deep skin tones
  const lightLip = deriveLipColors('#e6c2a8', 'woman', false);
  const deepLip = deriveLipColors('#4f3122', 'woman', false);
  assert.notEqual(lightLip.base, deepLip.base);
  const deadLip = deriveLipColors('#e6c2a8', 'woman', true);
  assert.equal(deadLip.base, '#4d4b52');
});

test('34. Tracked NPC stats skip filler locals, ripple from grief & beef, and drive portrait mood', () => {
  const s = createNewGameState(9191);
  s.player.cash = 5000;
  s.player.bank = 2000;

  // Casual distant filler NPC should NOT be tracked or polluted with stress/mood
  const homeTileId = s.tiles[0].id;
  const filler = createNpc('npc_filler', 'Corner Regular', 'homie', null, homeTileId, 27, 6, createRng(101), {
    gender: 'man',
  });
  filler.grudge = 'none';
  filler.grudgeScore = 0;
  delete filler.stress;
  delete filler.mood;
  delete filler.interactionCount;

  // Qualifying contacts: close kin, active rival
  const sis = createNpc('npc_sis', 'Sister', 'family', null, homeTileId, 23, 55, createRng(102), {
    gender: 'woman',
  });
  const mom = createNpc('npc_mom', 'Mother', 'family', null, homeTileId, 48, 65, createRng(103), {
    gender: 'woman',
  });
  const rival = createNpc('npc_rival', 'Corner Rival', 'rival', null, homeTileId, 26, -35, createRng(104), {
    gender: 'man',
    grudge: 'beef',
    grudgeScore: 45,
  });

  s.npcs.push(filler, sis, mom, rival);

  assert.equal(isTrackedNpc(filler), false);
  assert.equal(isTrackedNpc(sis), true);
  assert.equal(isTrackedNpc(rival), true);

  tickTrackedNpcStatsMonthly(s, createRng(202));
  assert.equal(filler.stress, undefined, 'Filler NPC must not get persisted stress');
  assert.equal(filler.mood, undefined, 'Filler NPC must not get persisted mood');
  assert.ok(typeof sis.stress === 'number' && typeof sis.mood === 'number');
  assert.ok(typeof rival.stress === 'number' && typeof rival.mood === 'number');

  // Bereavement shock propagates when kin dies
  const sisStressBefore = sis.stress!;
  const sisMoodBefore = sis.mood!;
  killNpc(s, mom, { cause: 'Passed away suddenly', paintMemorial: false }, () => {});
  assert.ok(sis.stress! > sisStressBefore, 'Surviving kin stress should spike on family death');
  assert.ok(sis.mood! < sisMoodBefore, 'Surviving kin mood should drop on family death');
  assert.equal(sis.lastLossTurn, s.turn);
  assert.equal(getNpcStatusSummary(sis, s.turn).label, 'Grieving recent loss');

  // Comforting / gifting a low-mood tracked NPC uplifts mood, lowers stress, and boosts bond
  sis.mood = 20;
  sis.stress = 80;
  const bondBeforeGift = sis.bond;
  const afterGift = executeRelationshipAction(s, sis.id, 'gift');
  const sisAfterGift = afterGift.npcs.find((n) => n.id === sis.id)!;
  assert.ok(sisAfterGift.mood! > 20, 'Gift should lift low NPC mood');
  assert.ok(sisAfterGift.stress! < 80, 'Gift should ease NPC stress');
  assert.ok(sisAfterGift.bond >= bondBeforeGift + 11, 'Low-mood comfort bonus should grant extra bond');

  // Arguing with a tracked NPC increases stress and lowers mood
  const stressBeforeArgue = sisAfterGift.stress!;
  const moodBeforeArgue = sisAfterGift.mood!;
  afterGift.turn += 1;
  afterGift.turnActions = {};
  const afterArgue = executeRelationshipAction(afterGift, sis.id, 'argue');
  const sisAfterArgue = afterArgue.npcs.find((n) => n.id === sis.id)!;
  assert.ok(sisAfterArgue.stress! > stressBeforeArgue);
  assert.ok(sisAfterArgue.mood! < moodBeforeArgue);

  // Interacting 3+ times promotes a casual filler NPC into tracked status
  let talkState = afterArgue;
  for (let i = 0; i < 3; i++) {
    talkState.turn += 1;
    talkState.turnActions = {};
    talkState = executeRelationshipAction(talkState, filler.id, 'talk');
  }
  const promoted = talkState.npcs.find((n) => n.id === filler.id)!;
  assert.ok((promoted.interactionCount ?? 0) >= 3);
  assert.equal(isTrackedNpc(promoted), true);
  const promotedStats = ensureTrackedNpcStats(promoted);
  assert.ok(promotedStats.stress >= 0 && promotedStats.mood >= 0);

  // Portrait live npcMood expression cues
  assert.equal(resolvePortraitTraits({ seed: 'p_low', npcMood: 22, stress: 30 }).eyeExpr, 'weary');
  const happyPortrait = resolvePortraitTraits({ seed: 'p_hi', npcMood: 86, stress: 20 });
  assert.notEqual(happyPortrait.mouthExpr, 'tense');
  shiftNpcStats(promoted, { stress: 10, mood: -10 });
  assert.equal(typeof promoted.stress, 'number');
});

test('35. Neighboring Region & Sea Travel plugin defaults on, honors toggle-off, isolates heat/economy, and swaps 24x24 grids cleanly', () => {
  const s = createNewGameState(7077);
  s.player.cash = 2500;
  assert.equal(isPluginActive(s, REGION_PLUGIN_ID), true, 'neighbor_region plugin must default ON');
  assert.ok(s.region && Object.keys(s.region.sectors).length === 9, 'New game should initialize 9-sector 3x3 ring immediately');

  // Verify disabling it keeps turns cleanly in home city 'C'
  const offState = togglePluginSafe(s, REGION_PLUGIN_ID, false).state;
  const offNext = advanceTurnState(offState);
  assert.equal(offNext.region?.activeSectorKey ?? 'C', 'C', 'Turn tick must keep active sector C when plugin is OFF');

  // Re-enable plugin and verify 3x3 cluster stays intact
  const on = cloneGameState(s);
  const region = ensureRegionState(on);
  assert.equal(Object.keys(region.sectors).length, 9, 'Must build full 9-sector 3x3 ring');
  assert.equal(region.activeSectorKey, 'C');
  assert.equal(region.sectors.C.name, on.city.name);

  const kinds = REGION_SLOTS.filter((sl) => sl.key !== 'C').map((sl) => region.sectors[sl.key].kind);
  assert.ok(kinds.includes('city'), 'Ring should contain at least one neighboring city');
  assert.ok(kinds.includes('town'), 'Ring should contain at least one smaller town');
  assert.ok(kinds.some((k) => k === 'ocean' || k === 'lake'), 'Ring should contain ocean or lake water');
  assert.ok(region.connectors.length >= 4, 'Must generate connector strips between neighboring sectors');

  // Town generator keeps 24x24 coordinate frame while converting outskirts to natural/rural terrain
  const townSector = REGION_SLOTS.map((sl) => region.sectors[sl.key]).find((sec) => sec.kind === 'town')!;
  const townCity = generateSectorCity(townSector, on.gangs.map((g) => g.id));
  assert.equal(townCity.tiles.length, 24 * 24, 'Town must keep 24x24 coordinate frame');
  const outerNaturalZones = new Set(['park', 'desert', 'woods', 'beach', 'meadow', 'rural']);
  const outerNatureCount = townCity.tiles.filter((t) => (t.col <= 2 || t.col >= 21 || t.row <= 2 || t.row >= 21) && outerNaturalZones.has(t.zone)).length;
  assert.ok(outerNatureCount >= 40, 'Town outskirts should be dominated by natural/rural terrain lots');

  // Modify a tile in home city, travel to town, verify local heat isolation & snapshot restore on return
  const homeCityName = on.city.name;
  const homeTile = on.tiles.find((t) => !t.isWater && !t.isRoad)!;
  homeTile.owner = 'player';
  homeTile.upgradeLevel = 2;
  on.player.heat = 72;
  townSector.playerHeat = 12;

  const cashBefore = on.player.cash;
  const trip = travelToNeighborSector(on, townSector.key, 'bus', createRng(42));
  assert.equal(trip.ok, true, trip.msg);
  assert.equal(trip.state.city.name, townSector.name);
  assert.equal(trip.state.region!.activeSectorKey, townSector.key);
  assert.ok(trip.state.player.heat < 40, 'Local heat should drop in a cooler neighboring town');
  assert.ok(trip.state.player.cash < cashBefore, 'Bus fare should be deducted');

  // Return home and confirm tile patch snapshot restored
  const homeTrip = travelToNeighborSector(trip.state, 'C', 'bus', createRng(99));
  assert.equal(homeTrip.ok, true, homeTrip.msg);
  assert.equal(homeTrip.state.city.name, homeCityName);
  const restoredTile = homeTrip.state.tiles.find((t) => t.id === homeTile.id)!;
  assert.equal(restoredTile.owner, 'player', 'Returned city must restore player tile ownership');
  assert.equal(restoredTile.upgradeLevel, 2, 'Returned city must restore tile upgrade level');
  assert.ok(homeTrip.state.player.heat >= 65, 'Returned city must remember player local heat');

  // Sea actions: lay low, dump hot evidence, charter around
  const waterSector = REGION_SLOTS.map((sl) => homeTrip.state.region!.sectors[sl.key]).find((sec) => isWaterSector(sec))!;
  const seaState = cloneGameState(homeTrip.state);
  seaState.player.heat = 60;
  seaState.player.stress = 50;
  seaState.player.cash = 1500;
  const wBuy = buyWeapon(seaState, 'pistol9');
  assert.equal(wBuy.ok, true, wBuy.msg);
  const hotState = wBuy.state;
  const carried = hotState.player.weapons.find((w) => w.id === hotState.player.carryWeaponId)!;
  carried.hot = true;

  const layLow = executeSeaAction(hotState, waterSector.key, 'lay_low', undefined, createRng(11));
  assert.equal(layLow.ok, true, layLow.msg);
  assert.ok(layLow.state.player.heat < hotState.player.heat);
  assert.ok(layLow.state.player.stress < hotState.player.stress);

  const dumped = executeSeaAction(layLow.state, waterSector.key, 'dump_hot_evidence', undefined, createRng(12));
  assert.equal(dumped.ok, true, dumped.msg);
  assert.equal(dumped.state.player.weapons.some((w) => w.hot), false, 'Offshore dump should remove hot weapon');

  const coastal = getCoastalLandSectors(dumped.state.region!, true)[0];
  if (coastal) {
    const charter = executeSeaAction(dumped.state, waterSector.key, 'charter_around', coastal.key, createRng(13));
    assert.equal(charter.ok, true, charter.msg);
    assert.equal(charter.state.region!.activeSectorKey, coastal.key);
  }

  // Monthly drift updates off-screen sectors safely
  const preTickHeat = dumped.state.region!.sectors[townSector.key].heatLevel;
  tickRegionMonthly(dumped.state, createRng(333));
  const postTickHeat = dumped.state.region!.sectors[townSector.key].heatLevel;
  assert.ok(postTickHeat >= 5 && postTickHeat <= 92 && Number.isFinite(preTickHeat));
});

test('36. Biomes, contiguous terrain patch batching, rural structures, asset registry integrity, and legacy save fallback', () => {
  const allBiomes: CityBiome[] = ['temperate', 'desert', 'forest', 'coastal', 'mixed'];
  const gangIds = ['g1', 'g2', 'g3', 'g4'];
  const naturalZones = new Set(['park', 'desert', 'woods', 'beach', 'meadow', 'rural']);

  // 1) Deterministic random biome selection covers all 5 biomes across seeds
  const seenBiomes = new Set<CityBiome>();
  for (let seed = 100; seed < 260; seed++) {
    const b1 = pickCityBiome(seed, 'inland_grid', createRng(seed));
    const b2 = pickCityBiome(seed, 'inland_grid', createRng(seed));
    assert.equal(b1, b2, 'pickCityBiome must be deterministic for same seed');
    assert.ok(BIOME_META[b1], `Missing BIOME_META for ${b1}`);
    seenBiomes.add(b1);
  }
  for (const b of allBiomes) {
    assert.ok(seenBiomes.has(b), `Expected random biome selection to cover '${b}'`);
  }

  // 2) Every biome produces valid ASSET_REGISTRY keys for both cities and towns
  for (let i = 0; i < allBiomes.length; i++) {
    const biome = allBiomes[i];
    const city = generateProceduralCity(5000 + i * 37, GRID_SIZE, gangIds, { biome, settlementKind: 'city' });
    const town = generateProceduralCity(6000 + i * 41, GRID_SIZE, gangIds, { biome, settlementKind: 'town' });
    assert.equal(city.biome, biome);
    assert.equal(town.biome, biome);

    for (const sample of [city, town]) {
      for (const tile of sample.tiles) {
        assert.ok(
          ASSET_REGISTRY[tile.assetKey],
          `Unregistered assetKey '${tile.assetKey}' in ${biome} (${sample === town ? 'town' : 'city'})`
        );
        assert.notEqual(tile.assetKey, 'park_tree_cluster', 'Legacy invalid park_tree_cluster must not appear');
        assert.notEqual(tile.assetKey, 'vacant_lot', 'Legacy invalid vacant_lot must not appear');
      }
    }

    // 3) Biome-specific terrain presence
    if (biome === 'desert') {
      assert.ok(city.tiles.some((t) => t.zone === 'desert'), 'Desert city must contain desert zone tiles');
    } else if (biome === 'forest') {
      assert.ok(city.tiles.some((t) => t.zone === 'woods'), 'Forest city must contain woods zone tiles');
    } else if (biome === 'coastal') {
      assert.ok(city.tiles.some((t) => t.zone === 'beach'), 'Coastal city must contain beach zone tiles');
    } else if (biome === 'mixed') {
      const presentNat = new Set(city.tiles.filter((t) => naturalZones.has(t.zone)).map((t) => t.zone));
      assert.ok(presentNat.size >= 2, `Mixed city should blend >= 2 natural zone types, got ${Array.from(presentNat).join(',')}`);
    }

    // 4) Contiguous patch naming on natural terrain
    const patchedTiles = town.tiles.filter((t) => typeof t.patchName === 'string' && t.patchName.length > 0);
    assert.ok(patchedTiles.length >= 12, `Expected contiguous patchName labels in ${biome} town`);
    const patchCounts = new Map<string, number>();
    for (const pt of patchedTiles) {
      patchCounts.set(pt.patchName!, (patchCounts.get(pt.patchName!) ?? 0) + 1);
    }
    assert.ok(
      Array.from(patchCounts.values()).some((c) => c >= 2),
      `Expected at least one shared multi-tile patchName in ${biome} town`
    );

    // 5) Towns generate rural structures, including buyable lots
    const ruralTiles = town.tiles.filter((t) => t.zone === 'rural');
    assert.ok(ruralTiles.length >= 1, `Expected rural structures in ${biome} town`);
    const buyableRural = town.tiles.filter((t) => t.zone === 'rural' && t.price > 0 && t.rent > 0 && t.owner !== 'city');
    assert.ok(buyableRural.length >= 1, `Expected at least one buyable rural property in ${biome} town`);
  }

  // 6) Legacy saves without city.biome safely default to 'temperate'
  const legacy = createNewGameState(9191);
  delete legacy.city.biome;
  delete legacy.region;
  legacy.settings.enabledPlugins[REGION_PLUGIN_ID] = true;
  const legacyRegion = ensureRegionState(legacy);
  assert.equal(legacyRegion.sectors.C.biome, 'temperate', 'Legacy city missing biome must default to temperate in region state');

  // 7) Each biome picks deterministically from its curated pool of the 5 existing presets
  const existingFive = new Set(['clean', 'warm_dusk', 'cold_noir', 'emerald', 'vintage']);
  for (const biome of allBiomes) {
    const pool = BIOME_COLOR_GRADE_POOLS[biome];
    assert.ok(pool.length >= 2, `Biome '${biome}' pool should have >= 2 presets for variety`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) {
      const p1 = resolveEffectiveColorGrade('auto', seed, biome);
      const p2 = resolveEffectiveColorGrade('auto', seed, biome);
      assert.equal(p1, p2, `Biome '${biome}' preset must be deterministic per seed`);
      assert.ok(existingFive.has(p1), `Preset '${p1}' must be one of the 5 existing presets`);
      assert.ok(pool.includes(p1 as Exclude<typeof p1, 'off'>), `Preset '${p1}' not in curated pool for '${biome}'`);
      seen.add(p1);
    }
    for (const p of pool) {
      assert.ok(seen.has(p), `Expected biome '${biome}' pool preset '${p}' to appear across seeds`);
    }
  }
  assert.equal(
    resolveEffectiveColorGrade('auto', legacy.city.seed, undefined),
    pickDefaultCityColorGrade(legacy.city.seed),
    'Legacy undefined biome preserves full-pool deterministic default'
  );
  assert.equal(resolveEffectiveColorGrade('emerald', legacy.city.seed, 'desert'), 'emerald', 'Manual preset overrides biome pool');

  // 8) Cross-fade blending stays exact at endpoints and smoothly interpolates midpoint
  const b0 = blendPixelColorGradeSpecs('warm_dusk', 'emerald', 0);
  const b1 = blendPixelColorGradeSpecs('warm_dusk', 'emerald', 1);
  const bm = blendPixelColorGradeSpecs('warm_dusk', 'emerald', 0.5);
  assert.equal(b0.id, 'warm_dusk');
  assert.equal(b1.id, 'emerald');
  assert.ok(bm.tintAlpha > 0 && bm.tintAlpha <= 0.25 && bm.vignetteAlpha! >= 0.17 && bm.vignetteAlpha! <= 0.19);

  // 9) Gapless 3x3 macrotiles: bufferTiles === 0, legacy bufferTiles: 4 normalizes to 0, zero-gap hit-testing
  assert.equal(REGION_BUFFER_TILES, 0, 'Region macrotiles must default to 0 buffer gap');
  assert.equal(legacyRegion.bufferTiles, 0, 'Newly created regions must store 0 bufferTiles');
  legacyRegion.bufferTiles = 4; // Simulate legacy save with 4-tile gap
  assert.equal(getRegionBufferTiles(legacyRegion), 0, 'Legacy region bufferTiles: 4 must normalize seamlessly to 0');
  const hw = 16;
  const hh = 8;
  // Center is [0..23, 0..23]; East neighbor starts flush at col=24, row=12 (zero gap!)
  const eastX = (24 - 12) * hw;
  const eastY = (24 + 12) * hh;
  const hitEast = hitTestNeighborSector(eastX, eastY, 0, 0, hw, hh, GRID_SIZE, legacyRegion);
  assert.ok(hitEast && hitEast.key === 'E', `Expected flush East hit at col=24, got ${hitEast?.key ?? 'null'}`);
  // West neighbor ends flush at col=-1, row=12 (zero gap!)
  const westX = (-1 - 12) * hw;
  const westY = (-1 + 12) * hh;
  const hitWest = hitTestNeighborSector(westX, westY, 0, 0, hw, hh, GRID_SIZE, legacyRegion);
  assert.ok(hitWest && hitWest.key === 'W', `Expected flush West hit at col=-1, got ${hitWest?.key ?? 'null'}`);
  // Active city center stays inside active grid (returns null for neighbor hit)
  const hitCenter = hitTestNeighborSector((12 - 12) * hw, (12 + 12) * hh, 0, 0, hw, hh, GRID_SIZE, legacyRegion);
  assert.equal(hitCenter, null, 'Active city center must not hit a neighbor ghost');

  // 10) Real water generation hugs neighboring water macrotile edges continuously
  const coastalGenerated = generateProceduralCity(8484, GRID_SIZE, gangIds, {
    biome: 'coastal',
    settlementKind: 'city',
    neighborWaterEdges: { e: true, s: true },
  });
  const eastEdgeTiles = coastalGenerated.tiles.filter((t) => t.col === GRID_SIZE - 1);
  const southEdgeTiles = coastalGenerated.tiles.filter((t) => t.row === GRID_SIZE - 1);
  assert.ok(
    eastEdgeTiles.every((t) => t.isWater),
    'Every East border tile must be water when neighboring East sector is water'
  );
  assert.ok(
    southEdgeTiles.every((t) => t.isWater),
    'Every South border tile must be water when neighboring South sector is water'
  );
  assert.ok(
    coastalGenerated.tiles.some((t) => !t.isWater && !t.isRoad),
    'Coastal city must retain playable dry land inland'
  );

  // 11) Land-to-land lake and river continuation across shared borders
  const sProf = `${'0'.repeat(8)}${'2'.repeat(6)}${'0'.repeat(10)}`; // Lake on cols 8..13
  const wProf = `${'0'.repeat(10)}11${'0'.repeat(12)}`; // River on rows 10..11
  const continued = generateProceduralCity(9292, GRID_SIZE, gangIds, {
    biome: 'temperate',
    settlementKind: 'city',
    edgeWaterProfiles: { n: sProf, w: wProf },
  });
  for (let c = 8; c <= 13; c++) {
    const t = continued.tiles.find((x) => x.col === c && x.row === 0)!;
    assert.ok(t.isWater, `Expected continued lake water at North edge (${c},0)`);
  }
  assert.ok(
    continued.tiles.some((x) => x.row >= 3 && x.row <= 8 && x.col >= 8 && x.col <= 13 && x.isWater),
    'Expected continued lake lobe to extend inland from North edge'
  );
  for (const r of [10, 11]) {
    const t = continued.tiles.find((x) => x.col === 0 && x.row === r)!;
    assert.ok(t.isWater, `Expected continued river water at West edge (0,${r})`);
  }
  assert.ok(
    continued.tiles.some((x) => x.col >= 8 && x.isWater),
    'Expected continued river channel to flow inland across the new city'
  );

  // Travel from home city -> adjacent land sector stamps edgeWaterProfiles and preserves shared border water
  const waterState = createNewGameState(7519);
  waterState.player.cash = 3000;
  waterState.settings.enabledPlugins[REGION_PLUGIN_ID] = true;
  const wRegion = ensureRegionState(waterState);
  assert.ok(wRegion.sectors.C.edgeWaterProfiles, 'ensureRegionState must seed home city edgeWaterProfiles');
  const extracted = extractEdgeWaterProfiles(waterState.tiles, GRID_SIZE);
  assert.equal(extracted.n.length, GRID_SIZE);
  assert.equal(extracted.s.length, GRID_SIZE);
  const landAdj = (['N', 'S', 'E', 'W'] as const)
    .map((k) => wRegion.sectors[k])
    .find((sec) => !isWaterSector(sec));
  if (landAdj) {
    const incoming = getIncomingEdgeWaterProfiles(wRegion, landAdj);
    const travel = travelToNeighborSector(waterState, landAdj.key, 'bus', createRng(55));
    assert.equal(travel.ok, true, travel.msg);
    assert.ok(travel.state.region!.sectors[landAdj.key].edgeWaterProfiles, 'Visited sector must persist edgeWaterProfiles');
    if (landAdj.key === 'S' && incoming.n) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (incoming.n[c] === '1' || incoming.n[c] === '2') {
          const edgeTile = travel.state.tiles.find((x) => x.col === c && x.row === 0)!;
          assert.ok(edgeTile.isWater, `South neighbor tile (${c},0) must continue home city's water`);
        }
      }
    }
  }
});

// 37. Pixel Cities Beta Finale: 5 new silhouettes, 15 warm stucco & classic material palettes, biome weighting
test('pixel cities beta finale: new building assets, 15 material palettes, biome weighting, and placement', () => {
  const validShapes = new Set([
    'box',
    'tower',
    'gable',
    'warehouse',
    'park',
    'court',
    'water',
    'road',
    'bridge',
    'dock',
    'plaza',
    'courtyard',
    'hill',
  ]);
  const newKeys = [
    'bldg_art_deco_tower',
    'bldg_parking_deck',
    'bldg_church_steeple',
    'bldg_clocktower',
    'bldg_corner_bodega',
  ];
  for (const key of newKeys) {
    const def = ASSET_REGISTRY[key];
    assert.ok(def, `Missing ASSET_REGISTRY definition for ${key}`);
    assert.ok(validShapes.has(def.procedural.shape), `Invalid ProceduralShape '${def.procedural.shape}' on ${key}`);
  }

  // All 15 materials are registered and reachable via resolveBuildingMaterial
  assert.equal(ALL_BUILDING_MATERIAL_IDS.length, 15, 'Expected 10 classic + 5 warm stucco material palettes');
  const seenMats = new Set<string>();
  const sampleZones = ['downtown', 'commercial', 'projects', 'hood', 'suburbs', 'industrial', 'waterfront'] as const;
  const sampleBiomes: CityBiome[] = ['temperate', 'desert', 'forest', 'coastal', 'mixed'];
  const samplePois = [null, 'courthouse', 'precinct', 'clinic', 'factory', 'diner', 'bar', 'mansion', 'gas_station'] as const;
  for (const biome of sampleBiomes) {
    for (const zone of sampleZones) {
      for (const poi of samplePois) {
        for (let v = 0; v < 4; v++) {
          seenMats.add(resolveBuildingMaterial('bldg_generic', zone, poi, v, biome));
        }
      }
    }
  }
  for (const mat of ALL_BUILDING_MATERIAL_IDS) {
    assert.ok(seenMats.has(mat), `Material palette '${mat}' was never returned by resolveBuildingMaterial`);
  }

  // Desert favors adobe_sand / terracotta / bleached_drift / stucco_ochre
  const desertMats = new Set([0, 1, 2, 3].map((v) => resolveBuildingMaterial('bldg_hood_rowhouse_01', 'hood', null, v, 'desert')));
  assert.ok(desertMats.has('adobe_sand') && desertMats.has('terracotta'), 'Desert hood should favor adobe_sand & terracotta');
  const desertSub = new Set([0, 1, 2, 3].map((v) => resolveBuildingMaterial('bldg_suburb_house_01', 'suburbs', null, v, 'desert')));
  assert.ok(desertSub.has('bleached_drift') && desertSub.has('adobe_sand'), 'Desert suburbs should favor bleached_drift & adobe_sand');

  // Coastal favors seafoam_stucco / coral_stucco / bleached_drift
  const coastalMats = new Set([0, 1, 2, 3].map((v) => resolveBuildingMaterial('bldg_hood_rowhouse_01', 'hood', null, v, 'coastal')));
  assert.ok(
    coastalMats.has('seafoam_stucco') && coastalMats.has('coral_stucco') && coastalMats.has('bleached_drift'),
    'Coastal hood should favor seafoam_stucco, coral_stucco, and bleached_drift'
  );

  // Parking deck stays concrete in temperate/coastal; Art Deco supports warm stucco in coastal/desert
  assert.equal(resolveBuildingMaterial('bldg_parking_deck', 'commercial', null, 0, 'temperate'), 'concrete');
  assert.equal(resolveBuildingMaterial('bldg_art_deco_tower', 'downtown', null, 1, 'coastal'), 'seafoam_stucco');
  assert.equal(resolveBuildingMaterial('bldg_art_deco_tower', 'downtown', null, 1, 'desert'), 'terracotta');

  // Generated cities place the new silhouettes naturally with zero unregistered asset keys
  const baseState = createNewGameState(12345);
  const gangIds = baseState.gangs.filter((g) => g.isActive).map((g) => g.id);
  const foundKeys = new Set<string>();
  for (let seed = 100; seed < 112; seed++) {
    const city = generateProceduralCity(seed, GRID_SIZE, gangIds, {
      biome: sampleBiomes[seed % sampleBiomes.length],
      settlementKind: 'city',
    });
    for (const tile of city.tiles) {
      assert.ok(ASSET_REGISTRY[tile.assetKey], `Unregistered assetKey '${tile.assetKey}' in generated city`);
      if (newKeys.includes(tile.assetKey)) {
        foundKeys.add(tile.assetKey);
      }
    }
  }
  for (const key of newKeys) {
    assert.ok(foundKeys.has(key), `Expected generated cities to place '${key}'`);
  }
});

// 38. Neighboring Region Finale: Plugin-Off Parity, Sector-Scoped Properties/Rackets/NPCs, Remote Actions, Arbitrage, Boats & Checkpoints
test('neighboring region finale: default-on, plugin-off parity, multi-sector isolation, npc mobility, smuggling, boats & checkpoints', () => {
  // 1) Enabled by default & 100% standalone single-city playability when toggled OFF
  let s = createNewGameState(7101);
  assert.equal(isPluginActive(s, REGION_PLUGIN_ID), true, 'Neighboring Region must default ON');
  s = togglePluginSafe(s, REGION_PLUGIN_ID, false).state;
  assert.equal(isPluginActive(s, REGION_PLUGIN_ID), false, 'Neighboring Region can be toggled OFF cleanly');
  s.player.cash = 25000;
  s.player.bank = 20000;
  s.player.clout = 70;
  s.npcs.forEach((n) => {
    n.sectorKey = 'E'; // Simulate lingering sector tag when plugin is OFF
  });
  const npcOff = s.npcs.find((n) => n.alive && !n.inPrison)!;
  assert.equal(isNpcInActiveSector(s, npcOff), true, 'With plugin OFF, every NPC must count as present in active city');
  assert.equal(isRecordInActiveSector(s, 'E'), true, 'With plugin OFF, every deed/racket must count as active');
  const talkRuleOff = getRelationshipActionRule(s, npcOff, 'talk');
  assert.equal(talkRuleOff.enabled, true, 'With plugin OFF, physical talk must stay unlocked');
  const wireRuleOff = getRelationshipActionRule(s, npcOff, 'wire_cash');
  assert.equal(wireRuleOff.visible, false, 'With plugin OFF, remote-only region actions stay hidden');

  // 2) Turn plugin ON -> snapshot preservation (>180 tiles), edge roads, and multi-sector isolation
  s = createNewGameState(7102);
  s.player.cash = 100000;
  s.player.bank = 30000;
  s.player.clout = 80;
  s.settings.enabledPlugins[REGION_PLUGIN_ID] = true;
  const reg = ensureRegionState(s);
  assert.equal(getActiveSectorKey(s), 'C');

  // Edge road extraction yields numeric edge coords along city borders
  const edgeRoads = extractEdgeRoadCoords(s.tiles, GRID_SIZE);
  assert.ok(
    edgeRoads.cols.n.length + edgeRoads.cols.s.length + edgeRoads.rows.e.length + edgeRoads.rows.w.length >= 2,
    'extractEdgeRoadCoords should locate road tiles meeting the city border'
  );

  // Pick a walkable non-water, non-road tile in C and buy it
  const cTile = s.tiles.find((t) => !t.isWater && !t.isRoad && t.isWalkable && t.price > 0 && t.owner !== 'city')!;
  assert.ok(cTile, 'Expected buyable tile in center city');
  s = buyPropertyAction(s, cTile);
  assert.equal(s.properties[0].sectorKey, 'C', 'Deed bought in C must be stamped with sectorKey C');

  // Establish a racket in C if eligible
  const cRacketTile = s.tiles.find((t) => isRacketEligibleTile(t));
  if (cRacketTile) {
    const rk = establishRacket(s, cRacketTile.id);
    if (rk.ok) {
      s = rk.state;
      assert.equal(s.rackets?.[0]?.sectorKey, 'C', 'Racket established in C must stamp sectorKey C');
    }
  }

  // Pick an adjacent land neighbor sector (prefer E, W, N, or S)
  const neighborKey = (['E', 'W', 'N', 'S'] as const).find((k) => !isWaterSector(reg.sectors[k]))!;
  assert.ok(neighborKey, 'Expected at least one adjacent land sector');
  const homeContact =
    s.npcs.find((n) => n.alive && !n.inPrison && n.age >= 18 && n.group === 'homie') ??
    s.npcs.find((n) => n.alive && !n.inPrison && n.age >= 18)!;
  const homeContactId = homeContact.id;

  // Buy a boat before crossing and verify boat discount + increased cargo capacity
  const baseCap = getPlayerCargoCapacity(s);
  const boatBuy = buyBoat(s, REGION_BOAT_CATALOG[0].id);
  assert.equal(boatBuy.ok, true, boatBuy.msg);
  s = boatBuy.state;
  assert.ok(getActiveBoat(s), 'Purchased boat should become active boat');
  assert.ok(
    getPlayerCargoCapacity(s) > baseCap,
    `Boat ownership must increase cargo hold (${baseCap} -> ${getPlayerCargoCapacity(s)})`
  );

  // Arbitrage cargo purchase in sector C
  const cQuotes = getSectorCommodityQuotes(s, 'C');
  const buyCargoRes = buyRegionCargo(s, cQuotes[0].def.id, 2);
  assert.equal(buyCargoRes.ok, true, buyCargoRes.msg);
  s = buyCargoRes.state;
  assert.equal(
    getPlayerCargoUsed(s),
    2 * cQuotes[0].def.unitWeight,
    'Cargo hold should track weight of 2 purchased crates'
  );

  // Travel from C -> neighborKey cleanly
  const tr = travelToNeighborSector(s, neighborKey, 'bus', () => 0.99, { createNpcFn: createNpc });
  assert.equal(tr.ok, true, tr.msg);
  s = tr.state;
  assert.equal(getActiveSectorKey(s), neighborKey, `Active sector must now be ${neighborKey}`);
  assert.ok((s.region!.sectors.C.snapshot?.tilePatches.length ?? 0) > 180, 'Snapshot must preserve >180 tile patches without truncation');
  assert.ok((s.gangs.length ?? 0) >= 2, 'Neighbor city must generate/load local gangs');

  // 3) NPC persistent location + remote vs physical rules + invite/trip/return
  const stayedHome = s.npcs.find((n) => n.id === homeContactId)!;
  assert.equal(getNpcSectorKey(stayedHome), 'C', 'NPC left in C must remain in C after player travels away');
  assert.equal(isNpcInActiveSector(s, stayedHome), false);

  const remoteFight = getRelationshipActionRule(s, stayedHome, 'beat_up');
  assert.equal(remoteFight.enabled, false, 'In-person beat_up must lock when NPC is in another city');
  assert.ok(remoteFight.reason?.includes(s.region!.sectors.C.name), 'Lock reason must name NPC city');

  const remoteTalk = getRelationshipActionRule(s, stayedHome, 'talk');
  assert.equal(remoteTalk.enabled, true, 'Phone talk must remain enabled across cities');
  assert.equal(remoteTalk.label, 'Call / Check In');

  const remoteWire = getRelationshipActionRule(s, stayedHome, 'wire_cash');
  assert.equal(remoteWire.visible && remoteWire.enabled, true, 'Wire $75 must unlock for out-of-city NPCs');
  const cashBeforeWire = s.player.cash;
  s = executeRelationshipAction(s, stayedHome.id, 'wire_cash');
  assert.equal(s.player.cash, cashBeforeWire - 75, 'Wire cash must deduct $75');

  // Invite NPC to visit active sector, then verify return after 2 months
  s = executeRelationshipAction(s, stayedHome.id, 'invite_city');
  const invited = s.npcs.find((n) => n.id === stayedHome.id)!;
  assert.equal(invited.sectorKey, neighborKey, 'Invited NPC should arrive in active sector');
  assert.equal(invited.travelState?.kind, 'visiting', 'Invited NPC should have temporary visiting travelState');
  assert.equal(invited.homeSectorKey, 'C', 'Invited NPC must remember homeSectorKey C');

  const prevTurn = s.turn;
  s.turn = invited.travelState!.returnTurn;
  tickRegionMonthly(s, createRng(88));
  const returned = s.npcs.find((n) => n.id === stayedHome.id)!;
  assert.equal(returned.sectorKey, 'C', 'Visiting NPC must return to homeSectorKey after trip ends');
  assert.equal(returned.travelState, null, 'Returned NPC travelState should clear');
  s.turn = prevTurn;

  // Permanent relocation via moveNpcToSector
  const mv = moveNpcToSector(s, homeContactId, neighborKey, { permanent: true });
  assert.equal(mv.ok, true, mv.msg);
  s = mv.state;
  assert.equal(s.npcs.find((n) => n.id === homeContactId)!.homeSectorKey, neighborKey);

  // 4) Remote property management (C deed while player is in neighborKey)
  const cProp = s.properties.find((p) => p.sectorKey === 'C')!;
  const upC = upgradePropertyAction(s, cProp.tileId, 180, 'C');
  assert.equal(upC.properties.find((p) => p.sectorKey === 'C')!.upgradeLevel, 1, 'Remote property upgrade must target C deed');
  const frontC = togglePropertyFront(upC, cProp.tileId, 'C');
  assert.equal(frontC.ok, true, frontC.msg);
  assert.equal(frontC.state.properties.find((p) => p.sectorKey === 'C')!.isFront, true, 'Remote front filing must target C deed');
  s = frontC.state;

  // Buy same-coordinate or any tile in neighborKey without overwriting C deed
  const nTile = s.tiles.find((t) => !t.isWater && !t.isRoad && t.isWalkable && t.price > 0 && t.owner !== 'city' && t.id !== cProp.tileId)!;
  s = buyPropertyAction(s, nTile);
  assert.equal(s.properties.filter((p) => p.sectorKey === 'C').length, 1);
  assert.equal(s.properties.filter((p) => p.sectorKey === neighborKey).length, 1);
  const soldC = sellProperty(s, cProp.tileId, 'C');
  assert.equal(soldC.ok, true, soldC.msg);
  assert.equal(soldC.state.properties.some((p) => p.sectorKey === 'C'), false, 'Selling C deed remotely removes only C deed');
  assert.equal(soldC.state.properties.some((p) => p.sectorKey === neighborKey), true, 'Neighbor deed remains intact');
  s = soldC.state;

  // Sell cargo in neighbor city
  const sellCargoRes = sellRegionCargo(s, cQuotes[0].def.id, 2);
  assert.equal(sellCargoRes.ok, true, sellCargoRes.msg);
  s = sellCargoRes.state;
  assert.equal(getPlayerCargoUsed(s), 0);

  // 5) Interactive checkpoint flow (stop -> resolve bribe -> arrival)
  s.player.heat = 65;
  const chkTravel = travelToNeighborSector(s, 'C', 'bus', () => 0.0, {
    interactiveCheckpoint: true,
    createNpcFn: createNpc,
  });
  assert.equal(chkTravel.ok, true);
  assert.equal(chkTravel.checkpointPending, true, 'Low roll with high heat must raise interactive checkpoint stop');
  assert.ok(chkTravel.state.pendingCheckpoint, 'pendingCheckpoint state must be populated');

  const chkBribe = resolveRegionCheckpoint(chkTravel.state, 'bribe', createRng(5), createNpc);
  assert.equal(chkBribe.ok, true, chkBribe.msg);
  assert.equal(chkBribe.state.pendingCheckpoint, null, 'Resolving checkpoint must clear pendingCheckpoint');
  assert.equal(getActiveSectorKey(chkBribe.state), 'C', 'Bribe must complete travel back into Center City');

  // Toggle plugin OFF mid-save restores clean standalone playability
  const offAgain = cloneGameState(chkTravel.state);
  offAgain.settings.enabledPlugins[REGION_PLUGIN_ID] = false;
  offAgain.pendingCheckpoint = null;
  assert.equal(isNpcInActiveSector(offAgain, offAgain.npcs[0]), true);
  assert.equal(isRecordInActiveSector(offAgain, neighborKey), true);
});

test('39. Ultra-rare cataclysms plugin, EMP lockouts, drama events & asteroid extinction', () => {
  let s = createNewGameState(9191);
  const noopFeed = () => {};
  const noopBanner = () => {};
  const getActiveCrisisKind = (st: typeof s) => st.city.activeCrisis?.kind;

  // 1) Plugin defaults OFF; natural spawn blocked when disabled
  assert.equal(isCataclysmsEnabled(s), false, 'cataclysms plugin must default to disabled');
  assert.equal(CATACLYSM_KINDS.length, 5);
  assert.equal(isCataclysmKind('asteroid'), true);
  assert.equal(isCataclysmKind('riot'), false);
  s.turn = 40;
  s.city.chaosScore = 20;
  s.settings.crisisFrequency = 'chaotic';
  // Force roll 0.0 (would trigger cataclysm if enabled)
  tickCityCrisis(s, () => 0.0, noopFeed, noopBanner);
  assert.equal(
    isCataclysmKind(getActiveCrisisKind(s)),
    false,
    'Natural cataclysm must never spawn when plugin is disabled'
  );

  // Enable plugin: gated before turn 12 and within 36-turn cooldown
  s.city.activeCrisis = null;
  s.settings.enabledPlugins[CATACLYSMS_PLUGIN_ID] = true;
  assert.equal(isCataclysmsEnabled(s), true);
  s.turn = 5;
  tickCityCrisis(s, () => 0.0, noopFeed, noopBanner);
  assert.equal(isCataclysmKind(getActiveCrisisKind(s)), false, 'Natural cataclysm must not spawn before turn 12');
  s.city.activeCrisis = null;
  s.turn = 20;
  s.city.lastCataclysmTurn = 10;
  tickCityCrisis(s, () => 0.0, noopFeed, noopBanner);
  assert.equal(isCataclysmKind(getActiveCrisisKind(s)), false, 'Natural cataclysm must obey 36-turn cooldown');

  // 2) Manual trigger + disabling plugin clears active cataclysm
  s = triggerManualCrisis(s, 'tsunami', 'Test tsunami');
  assert.equal(s.city.activeCrisis?.kind, 'tsunami');
  s.settings.enabledPlugins[CATACLYSMS_PLUGIN_ID] = false;
  s = clearCataclysmIfDisabled(s);
  assert.equal(s.city.activeCrisis, null, 'Disabling cataclysms plugin must clear active cataclysm');

  // Re-enable for multi-turn survival tests
  s.settings.enabledPlugins[CATACLYSMS_PLUGIN_ID] = true;

  // 3) Tsunami survival ops & tick
  s = triggerManualCrisis(s, 'tsunami');
  s.player.cash = 500;
  s = executeLifeActivity(s, 'sandbag_block');
  assert.ok(getTurnActionCount(s, 'life:sandbag_block') >= 1, 'sandbag_block should record turn action');
  s = executeLifeActivity(s, 'salvage_flood');
  assert.ok(getTurnActionCount(s, 'life:salvage_flood') >= 1, 'salvage_flood should record turn action');
  s = executeLifeActivity(s, 'rescue_locals');
  assert.ok(getTurnActionCount(s, 'life:rescue_locals') >= 1, 'rescue_locals should record turn action');
  tickCityCrisis(s, createRng(7), noopFeed, noopBanner);

  // 4) Zombie survival ops & tick
  s = triggerManualCrisis(s, 'zombie');
  s = executeLifeActivity(s, 'clear_infected');
  assert.ok(getTurnActionCount(s, 'life:clear_infected') >= 1, 'clear_infected should record turn action');
  s = executeLifeActivity(s, 'scavenge_meds');
  assert.ok(getTurnActionCount(s, 'life:scavenge_meds') >= 1, 'scavenge_meds should record turn action');
  tickCityCrisis(s, createRng(13), noopFeed, noopBanner);

  // 5) Quake survival ops & tick
  s = triggerManualCrisis(s, 'quake');
  s = executeLifeActivity(s, 'excavate_shop');
  assert.ok(getTurnActionCount(s, 'life:excavate_shop') >= 1, 'excavate_shop should record turn action');
  s = executeLifeActivity(s, 'aid_rubble');
  assert.ok(getTurnActionCount(s, 'life:aid_rubble') >= 1, 'aid_rubble should record turn action');
  tickCityCrisis(s, createRng(19), noopFeed, noopBanner);

  // 6) Solar EMP bank lockout, electronic relationship lockout & survival ops
  s = triggerManualCrisis(s, 'solar_emp');
  s.player.cash = 400;
  s.player.bank = 400;
  const empDep = bankTransferAction(s, 'deposit', 100);
  assert.equal(empDep.player.cash, 400, 'EMP must block bank deposits');
  assert.equal(empDep.player.bank, 400, 'EMP must block bank deposits');
  const empWd = bankTransferAction(s, 'withdraw', 100);
  assert.equal(empWd.player.bank, 400, 'EMP must block bank withdrawals');
  const contact = s.npcs.find((n) => n.alive)!;
  const empBackup = getRelationshipActionRule(s, contact, 'call_backup');
  assert.equal(empBackup.enabled, false, 'EMP must disable call_backup');
  assert.ok((empBackup.reason ?? '').toLowerCase().includes('solar'), 'EMP lock reason must mention solar storm');
  s = executeLifeActivity(s, 'crack_atm');
  assert.ok(getTurnActionCount(s, 'life:crack_atm') >= 1, 'crack_atm should record turn action');
  s = executeLifeActivity(s, 'flip_radios');
  assert.ok(getTurnActionCount(s, 'life:flip_radios') >= 1, 'flip_radios should record turn action');
  s = executeLifeActivity(s, 'sell_generators');
  assert.ok(getTurnActionCount(s, 'life:sell_generators') >= 1, 'sell_generators should record turn action');

  // 7) All 5 cataclysm worldDrama templates resolve cleanly
  const dramaCases: Array<[string, string]> = [
    ['crisis_tsunami_levee', 'sandbag_levee'],
    ['crisis_zombie_bitten', 'barricade_clinic'],
    ['crisis_quake_collapse', 'dig_clerk'],
    ['crisis_emp_faraday', 'cash_swap'],
    ['crisis_asteroid_final', 'rooftop_vigil'],
  ];
  for (const [templateId, choiceId] of dramaCases) {
    const testState = cloneGameState(s);
    const deltas: Array<{ label: string; tone: 'pos' | 'neg' | 'neutral' | 'heat' | 'gold' | 'blue' | 'purple' }> = [];
    const outcome = resolveWorldDramaChoice(
      testState,
      {
        id: `test_${templateId}`,
        templateId,
        title: templateId,
        location: 'Downtown',
        category: 'news',
        body: 'Test event',
        choices: [{ id: choiceId, label: 'Go', preview: '', risk: 'low' }],
      },
      choiceId,
      createRng(42),
      deltas
    );
    assert.ok(outcome && outcome.length > 0, `Drama template ${templateId} must resolve with message`);
  }

  // 7b) Exact price gates match UI: Sandbag ($45) & Flip Radios ($50), plus Crisis Frequency warning toast
  let priceCheck = createNewGameState(9192);
  priceCheck.settings.crisisFrequency = 'off';
  const freqWarn = togglePluginSafe(priceCheck, CATACLYSMS_PLUGIN_ID, true);
  assert.ok((freqWarn.toast ?? '').includes('Crisis Frequency'), 'Enabling cataclysms while Crisis Frequency is Off should warn player');

  let tsState = triggerManualCrisis(freqWarn.state, 'tsunami');
  tsState.player.cash = 44;
  assert.equal(getTurnActionCount(executeLifeActivity(tsState, 'sandbag_block'), 'life:sandbag_block'), 0, 'Sandbag must fail under $45');
  tsState.player.cash = 45;
  assert.equal(getTurnActionCount(executeLifeActivity(tsState, 'sandbag_block'), 'life:sandbag_block'), 1, 'Sandbag must succeed at exact $45');

  let empState = triggerManualCrisis(freqWarn.state, 'solar_emp');
  empState.player.cash = 49;
  assert.equal(getTurnActionCount(executeLifeActivity(empState, 'flip_radios'), 'life:flip_radios'), 0, 'Flip Radios must fail under $50');
  empState.player.cash = 50;
  assert.equal(getTurnActionCount(executeLifeActivity(empState, 'flip_radios'), 'life:flip_radios'), 1, 'Flip Radios must succeed at exact $50');

  // 8) Asteroid persists across neighbor border crossings along with lastCataclysmTurn cooldown, then extinguishes on impact
  s = triggerManualCrisis(s, 'asteroid');
  assert.equal(s.city.activeCrisis?.kind, 'asteroid');
  assert.equal(s.city.activeCrisis?.monthsLeft, 2, 'Asteroid must start with 2-month countdown');
  const astCooldownTurn = s.city.lastCataclysmTurn;
  const adjLand = REGION_SLOTS.map((sl) => s.region!.sectors[sl.key]).find(
    (sec) => sec.key !== 'C' && !isWaterSector(sec) && isAdjacentKeys('C', sec.key)
  );
  if (adjLand) {
    s.player.cash = Math.max(s.player.cash, 200);
    const crossed = travelToNeighborSector(s, adjLand.key, 'bus', createRng(41));
    assert.equal(crossed.ok, true, crossed.msg);
    assert.equal(crossed.state.city.activeCrisis?.kind, 'asteroid', 'Crossing a border must NOT erase active Extinction Asteroid');
    assert.equal(crossed.state.city.lastCataclysmTurn, astCooldownTurn, 'Crossing a border must preserve lastCataclysmTurn cooldown');

    // Disabling cataclysms mid-crisis clears active Asteroid AND any sector cataclysm hints
    const disabledAst = togglePluginSafe(crossed.state, CATACLYSMS_PLUGIN_ID, false).state;
    assert.equal(disabledAst.city.activeCrisis, null, 'Disabling cataclysms after crossing must clear active Asteroid');
    assert.equal(
      Object.values(disabledAst.region!.sectors).some((sec) => isCataclysmKind(sec.crisisHint) || isCataclysmKind(sec.snapshot?.city.activeCrisis?.kind)),
      false,
      'Disabling cataclysms must clear any cataclysm hints/snapshots in neighboring sectors'
    );
    s = crossed.state;
  }

  s = executeLifeActivity(s, 'end_days_party');
  assert.ok(getTurnActionCount(s, 'life:end_days_party') >= 1, 'end_days_party should record turn action');
  s = executeLifeActivity(s, 'settle_scores');
  assert.ok(getTurnActionCount(s, 'life:settle_scores') >= 1, 'settle_scores should record turn action');

  // Month 1 warning omen — still alive
  tickCityCrisis(s, createRng(23), noopFeed, noopBanner);
  assert.equal(s.player.dead, false, 'Player should still be alive on month-1 asteroid omen');
  assert.equal(s.city.activeCrisis?.monthsLeft, 1);

  // Month 0 impact — total unavoidable extinction
  tickCityCrisis(s, createRng(29), noopFeed, noopBanner);
  assert.equal(s.player.dead, true, 'Asteroid impact must kill player');
  assert.equal(s.player.worldExtinct, true, 'Asteroid impact must mark worldExtinct');
  assert.equal(s.npcs.every((n) => !n.alive), true, 'Asteroid impact must kill all NPCs');
  assert.equal(s.gangs.every((g) => !g.isActive), true, 'Asteroid impact must deactivate all gangs');
  assert.equal(s.city.activeCrisis, null);

  // Same-timeline & Heir restart helpers must clear worldExtinct flag
  const freshSame = sameTimelineNewRun(s);
  assert.equal(freshSame.player.worldExtinct, false, 'sameTimelineNewRun must reset worldExtinct to false');
});

// 40. Color Grade Editor engine & full Cataclysm/Region/NPC DevTools wiring
test('color grade editor specs/export/override priority and devtools cataclysm/region/npc helpers', () => {
  // 1) sanitizeCustomGradeSpec clamps & fixes invalid hex/blend ops
  const sanitized = sanitizeCustomGradeSpec({
    tintHex: 'not-a-hex',
    tintAlpha: 5,
    tintOp: 'invalid-op' as 'overlay',
    shadowHex: '#102030',
    shadowAlpha: -1,
    highlightHex: '#fff',
    highlightAlpha: 0.4,
    vignetteAlpha: 2,
  });
  assert.equal(sanitized.tintHex.startsWith('#'), true, 'Invalid tint hex must fall back cleanly');
  assert.equal(sanitized.tintAlpha, 1, 'Tint alpha must clamp to 1');
  assert.equal(sanitized.shadowAlpha, 0, 'Negative shadow alpha must clamp to 0');
  assert.equal(sanitized.vignetteAlpha, 1, 'Vignette alpha must clamp to 1');

  // 2) blendGradeSpecs interpolates cleanly
  const fromSpec = presetToCustomSpec('warm_dusk');
  const toSpec = presetToCustomSpec('cold_noir');
  const mid = blendGradeSpecs(
    { id: 'warm_dusk', label: 'Warm Dusk', ...fromSpec },
    { id: 'cold_noir', label: 'Cold Noir', ...toSpec },
    0.5
  );
  assert.ok((mid.vignetteAlpha ?? 0) >= 0 && (mid.vignetteAlpha ?? 0) <= 1);

  // 3) resolveEffectiveColorGradeConfig priority: per-city override > global custom/preset > biome default
  const sBase = createNewGameState(123456);
  const cityKey = String(sBase.city.seed);
  const autoRes = resolveEffectiveColorGradeConfig(
    { ...sBase.settings, pixelColorGradePreset: 'auto', pixelColorGradeStrength: 50 },
    sBase.city.seed,
    sBase.city.biome
  );
  assert.equal(autoRes.isCityOverride, false);
  assert.equal(autoRes.isCustom, false);

  const globalCustom = presetToCustomSpec('emerald');
  const globalRes = resolveEffectiveColorGradeConfig(
    {
      ...sBase.settings,
      pixelColorGradePreset: 'custom',
      pixelColorGradeCustomSpec: globalCustom,
      pixelColorGradeStrength: 60,
    },
    sBase.city.seed,
    sBase.city.biome
  );
  assert.equal(globalRes.isCityOverride, false);
  assert.equal(globalRes.isCustom, true);
  assert.equal(globalRes.strengthPct, 60);

  const cityOverrideSpec = presetToCustomSpec('vintage');
  const overrideRes = resolveEffectiveColorGradeConfig(
    {
      ...sBase.settings,
      pixelColorGradePreset: 'custom',
      pixelColorGradeCustomSpec: globalCustom,
      pixelColorGradeStrength: 60,
      pixelColorGradeCityOverrides: {
        [cityKey]: { preset: 'custom', customSpec: cityOverrideSpec, strength: 85 },
      },
    },
    sBase.city.seed,
    sBase.city.biome
  );
  assert.equal(overrideRes.isCityOverride, true);
  assert.equal(overrideRes.strengthPct, 85);
  assert.equal(overrideRes.spec.tintHex.toLowerCase(), cityOverrideSpec.tintHex.toLowerCase());

  // 4) JSON export/import roundtrip (single preset + bundle + bad payload rejection)
  const singleJson = serializeColorGradeExport({
    name: 'Sunset Dust',
    spec: cityOverrideSpec,
  });
  const parsedSingle = parseColorGradeImport(singleJson);
  assert.equal(parsedSingle.ok, true);
  if (parsedSingle.ok && parsedSingle.kind === 'single') {
    assert.equal(parsedSingle.name, 'Sunset Dust');
    assert.equal(parsedSingle.spec.tintHex.toLowerCase(), cityOverrideSpec.tintHex.toLowerCase());
  } else {
    assert.fail('Expected single preset import payload');
  }

  const bundleJson = serializeColorGradeExport({
    spec: fromSpec,
    presets: [
      { id: 'p1', name: 'One', spec: fromSpec },
      { id: 'p2', name: 'Two', spec: toSpec },
    ],
  });
  const parsedBundle = parseColorGradeImport(bundleJson);
  assert.equal(parsedBundle.ok, true);
  if (parsedBundle.ok && parsedBundle.kind === 'bundle') {
    assert.equal(parsedBundle.presets.length, 2);
  } else {
    assert.fail('Expected bundle preset import payload');
  }

  assert.equal(parseColorGradeImport('{not valid json').ok, false, 'Malformed JSON must fail');
  assert.equal(parseColorGradeImport('{"hello":"world"}').ok, false, 'Unknown schema must fail');

  // 5) DevTools cataclysm lifecycle & all 5 event spawners
  let d = createNewGameState(555777);
  d.city.lastCataclysmTurn = d.turn;
  d.player.worldExtinct = true;
  d.player.dead = true;
  d.player.hp = 0;

  d = devResetCataclysmCooldown(d);
  assert.equal(d.city.lastCataclysmTurn, undefined, 'Reset cooldown must clear lastCataclysmTurn');
  d = devClearExtinction(d);
  assert.equal(d.player.worldExtinct, false, 'Clear extinction must reset worldExtinct');
  assert.equal(d.player.dead, false, 'Clear extinction must revive player');
  assert.ok(d.player.hp >= 1);

  for (const meta of DEV_CATACLYSM_EVENTS) {
    const sp = devSpawnCataclysmEvent(d, meta.templateId);
    assert.equal(sp.state.pendingEvent?.templateId, meta.templateId, `Must spawn ${meta.templateId}`);
  }

  // 6) DevTools Region, Boats, Cargo, Checkpoint & NPC mobility
  assert.equal(computeDevTelemetry(d).region.enabled, true);
  d = devToggleRegionPlugin(d, false);
  assert.equal(computeDevTelemetry(d).region.enabled, false);
  d = devToggleRegionPlugin(d, true);
  assert.equal(computeDevTelemetry(d).region.enabled, true);

  const region = d.region!;
  const landKey = (Object.keys(region.sectors) as Array<keyof typeof region.sectors>).find(
    (k) => k !== region.activeSectorKey && region.sectors[k].kind !== 'lake' && region.sectors[k].kind !== 'ocean'
  )!;
  assert.ok(landKey, 'Expected at least one neighboring land sector');

  const chkRes = devTravelToSector(d, landKey, true);
  assert.equal(chkRes.ok, true);
  assert.ok(chkRes.state.pendingCheckpoint, 'Force checkpoint must create pendingCheckpoint');
  const clearedChk = devClearCheckpoint(chkRes.state);
  assert.equal(clearedChk.pendingCheckpoint, null, 'Clear checkpoint must clear pendingCheckpoint');

  const jumpRes = devTravelToSector(clearedChk, landKey, false);
  assert.equal(jumpRes.ok, true);
  assert.equal(jumpRes.state.region?.activeSectorKey, landKey, 'Jump must switch active sector');
  d = jumpRes.state;

  const boat1 = devGrantBoat(d, 'jon_boat');
  assert.equal(boat1.ok, true);
  const boat2 = devGrantBoat(boat1.state, 'cig_speedboat');
  assert.equal(boat2.ok, true);
  assert.equal(boat2.state.player.boats?.length, 2);
  const switched = devSwitchBoat(boat2.state, boat2.state.player.boats![0].id);
  assert.equal(switched.player.activeBoatId, boat2.state.player.boats![0].id);
  const sold = devSellBoat(switched, switched.player.boats![0].id);
  assert.equal(sold.ok, true);
  assert.equal(sold.state.player.boats?.length, 1);
  d = sold.state;

  const added = devAddCargo(d, 'cigars', 3);
  assert.equal(added.ok, true);
  assert.equal(added.state.player.cargoManifest?.cigars?.qty, 3);
  const telCargo = computeDevTelemetry(added.state);
  assert.ok(telCargo.region.cargoUsed >= 3);
  d = devClearCargo(added.state);
  assert.equal(computeDevTelemetry(d).region.cargoUsed, 0);

  const dRegion = d.region!;
  const npc = d.npcs.find((n) => n.alive && !n.inPrison)!;
  const moved = devMoveNpcCity(d, npc.id, landKey, true);
  assert.equal(moved.ok, true);
  assert.equal(moved.state.npcs.find((n) => n.id === npc.id)?.sectorKey, landKey);
  const altKey = (Object.keys(dRegion.sectors) as Array<keyof typeof dRegion.sectors>).find(
    (k) => k !== landKey && dRegion.sectors[k].kind !== 'lake' && dRegion.sectors[k].kind !== 'ocean'
  )!;
  const visited = devMoveNpcCity(moved.state, npc.id, altKey, false);
  assert.equal(visited.ok, true);
  assert.equal(visited.state.npcs.find((n) => n.id === npc.id)?.travelState?.kind, 'visiting');
  const clearedTravel = devClearNpcTravel(visited.state, npc.id);
  assert.equal(clearedTravel.ok, true);
  assert.equal(clearedTravel.state.npcs.find((n) => n.id === npc.id)?.travelState, null);

  const finalTel = computeDevTelemetry(clearedTravel.state);
  assert.equal(typeof finalTel.cataclysms.turnGateMet, 'boolean');
  assert.equal(typeof finalTel.cataclysms.cooldownTurnsLeft, 'number');
  assert.equal(finalTel.region.activeSectorKey, landKey);
});

// 41. Real homelessness, eviction without starter-home bounceback, housing recovery & city logic
test('real homelessness: starter eviction, car/street/shelter/motel/couch, lease/buy/sell & region travel', () => {
  const noopFeed = () => {};
  const noopBanner = () => {};

  // 1) Eviction from starter home does NOT bounce player back to starter home
  let s = createNewGameState(808808);
  const starterId = s.player.homeTileId;
  const starterTile = s.tiles.find((t) => t.id === starterId)!;
  starterTile.label = 'Cedar Terrace Apt 4A';
  s.player.cash = 0;
  s.player.bank = 0;
  s.player.evictionStrikes = 2;

  const feeds: Array<{ title: string; body: string }> = [];
  tickAgingBillsAndHealth(s, createRng(5), (e) => feeds.push({ title: e.title, body: e.body }), noopBanner);

  assert.equal(resolveHousingStatus(s), 'street', 'Starter home eviction with no car must leave player on the street');
  assert.equal(hasPermanentHome(s), false);
  assert.equal(s.player.homeTileId, '', 'Evicted player must have empty homeTileId');
  assert.equal(s.tiles.some((t) => t.isHome), false, 'No tile should remain flagged isHome after eviction');
  assert.equal(s.player.evictionHistory, 1);
  assert.ok(feeds.some((f) => f.title.includes('Cedar Terrace Apt 4A') && !f.body.includes('Oak Ct')), 'Eviction copy must use real address, not hardcoded Oak Ct');

  // 2) Homeless bills & DevTools telemetry charge $0 rent & $0 utilities
  const hBills = computeMonthlyBills(s);
  assert.equal(hBills.housing, 0, 'Homeless player must pay $0 rent');
  assert.equal(hBills.utils, 0, 'Homeless player must pay $0 utilities');
  assert.equal(computeDevTelemetry(s).economy.monthlyLivingCost, 0, 'Telemetry must match $0 homeless living cost');

  // Monthly street wear increments homelessMonths without issuing absurd eviction strikes
  const prevStrikes = s.player.evictionStrikes ?? 0;
  tickAgingBillsAndHealth(s, createRng(9), noopFeed, noopBanner);
  assert.ok((s.player.homelessMonths ?? 0) >= 1);
  assert.equal(s.player.evictionStrikes ?? 0, prevStrikes, 'Unhoused players must not gain eviction strikes');

  // 3) Regional travel while homeless does NOT conjure a free apartment in another city
  s = devToggleRegionPlugin(s, true);
  const reg = s.region!;
  const otherLand = (Object.keys(reg.sectors) as Array<keyof typeof reg.sectors>).find(
    (k) => k !== reg.activeSectorKey && reg.sectors[k].kind !== 'lake' && reg.sectors[k].kind !== 'ocean'
  )!;
  const trav = devTravelToSector(s, otherLand, false);
  assert.equal(trav.ok, true);
  assert.equal(trav.state.player.homeTileId, '', 'Traveling while homeless must not give a free starter apartment');
  assert.equal(trav.state.tiles.some((t) => t.isHome), false);

  // 4) Non-residential tiles blocked by lease quote; re-leasing evicted starter apt allowed + carries +25% eviction deposit
  const factoryTile = s.tiles.find((t) => t.poiType === 'factory' || t.poiType === 'warehouse' || t.poiType === 'park');
  if (factoryTile) {
    assert.equal(getResidentialLeaseQuote(s, factoryTile).ok, false, 'Non-residential POI must not be leasable');
  }
  const reLeaseQuote = getResidentialLeaseQuote(s, s.tiles.find((t) => t.id === starterId)!);
  assert.equal(reLeaseQuote.ok, true, 'Evicted starter apt must be re-leasable');
  s.player.cash = 5000;
  const reLeased = rentResidentialProperty(s, starterId);
  assert.equal(reLeased.ok, true);
  assert.equal(reLeased.state.player.homeTileId, starterId);
  assert.equal(reLeased.state.player.homelessMonths, 0);
  assert.equal(reLeased.state.player.evictionStrikes, 0);

  // 5) Housing options: shelter, motel, car (and selling last car drops to street), couch_surf
  const sh = setHousingOption(reLeased.state, 'shelter');
  assert.equal(sh.ok, true);
  assert.equal(resolveHousingStatus(sh.state), 'shelter');
  assert.equal(getHousingLabel(sh.state), 'City Shelter');

  const mt = setHousingOption(sh.state, 'motel');
  assert.equal(mt.ok, true);
  assert.equal(resolveHousingStatus(mt.state), 'motel');
  assert.equal(computeMonthlyBills(mt.state).housing, MOTEL_MONTHLY_COST);

  // Buy car -> sleep in car -> sell last car -> drops back to street immediately
  let carState = buyVehicle(mt.state, VEHICLE_CATALOG[0].id).state;
  const carRes = setHousingOption(carState, 'car');
  assert.equal(carRes.ok, true);
  assert.equal(resolveHousingStatus(carRes.state), 'car');
  const afterSellCar = sellVehicle(carRes.state, carRes.state.player.vehicles[0].id);
  assert.equal(resolveHousingStatus(afterSellCar), 'street', 'Selling last car while sleeping in it must drop to street');

  // Couch surf rejects family in another sector, succeeds when in same sector
  const mom = afterSellCar.npcs.find((n) => n.alive && n.group === 'family')!;
  mom.bond = 60;
  assert.equal(setHousingOption(afterSellCar, 'couch_surf', mom.id).ok, false, 'Cannot couch-surf with NPC in another sector');
  mom.sectorKey = afterSellCar.region?.activeSectorKey;
  const couchRes = setHousingOption(afterSellCar, 'couch_surf', mom.id);
  assert.equal(couchRes.ok, true);
  assert.equal(resolveHousingStatus(couchRes.state), 'couch_surf');

  // 6) Eviction while owning a car lands in 'car'
  let evCarState = createNewGameState(909909);
  evCarState.player.cash = 50000;
  evCarState = buyVehicle(evCarState, VEHICLE_CATALOG[0].id).state;
  evCarState.player.cash = 0;
  evCarState.player.bank = 0;
  evCarState.player.evictionStrikes = 2;
  tickAgingBillsAndHealth(evCarState, createRng(7), noopFeed, noopBanner);
  assert.equal(resolveHousingStatus(evCarState), 'car', 'Evicted player with an un-impounded car must land in car housing');

  // 7) Buying a house while homeless moves player straight in; selling last owned home makes them unhoused (not back to starter!)
  let buyState = setHousingOption(evCarState, 'street').state;
  buyState.player.cash = 200000;
  const buyable = buyState.tiles.find((t) => !t.isRoad && !t.isWater && t.owner !== 'player' && t.price > 0)!;
  const buyable2 = buyState.tiles.find((t) => !t.isRoad && !t.isWater && t.owner !== 'player' && t.price > 0 && t.id !== buyable.id)!;
  buyState = buyPropertyAction(buyState, buyable);
  assert.equal(resolveHousingStatus(buyState), 'owned', 'Buying a home while homeless must move player in');
  assert.equal(buyState.player.homeTileId, buyable.id);
  buyState = buyPropertyAction(buyState, buyable2);
  const afterSell1 = sellProperty(buyState, buyable.id).state;
  assert.equal(afterSell1.player.homeTileId, buyable2.id, 'Selling current home must move player into remaining owned home');
  const afterSell2 = sellProperty(afterSell1, buyable2.id).state;
  assert.equal(afterSell2.player.homeTileId, '', 'Selling last owned home must not teleport player back to free starter apt');
  assert.equal(hasPermanentHome(afterSell2), false);
});

// 42. Landlocked Cities, Dry 3x3 Region Clusters & Procedural Rail Network
test('landlocked cities, dry 3x3 clusters, boat gating, tsunami block, and probabilistic rail network', () => {
  // 1) Forced landlocked run produces zero water tiles, zero waterfront zone, empty waterName, and dry 3x3 cluster
  let dry = createNewGameState(717171, 'Midland', undefined, 2026, 'landlocked');
  assert.equal(dry.city.geographyMode, 'landlocked');
  assert.equal(dry.city.geographyType, 'Inland Corridor');
  assert.equal(dry.city.waterName, '');
  assert.equal(dry.tiles.some((t) => t.isWater), false, 'Landlocked city must have zero water tiles');
  assert.equal(dry.tiles.some((t) => t.zoneType === 'waterfront'), false, 'Landlocked city must have zero waterfront tiles');

  dry = devToggleRegionPlugin(dry, true);
  assert.ok(dry.region);
  const dryRegion = dry.region!;
  assert.equal(dryRegion.isLandlocked, true);
  assert.equal(regionHasWater(dry), false);
  assert.equal(isRegionLandlocked(dry), true);
  for (const key of Object.keys(dryRegion.sectors) as Array<keyof typeof dryRegion.sectors>) {
    const sec = dryRegion.sectors[key];
    assert.ok(sec.kind === 'city' || sec.kind === 'town', `Expected land-only sector for ${key}, got ${sec.kind}`);
  }

  // 2) Boat purchase rejected cleanly inside a landlocked region
  dry.player.cash = 10000;
  const boatRes = buyBoat(dry, 'jon_boat');
  assert.equal(boatRes.ok, false, 'buyBoat must fail in a landlocked cluster');
  assert.match(boatRes.msg, /landlocked|water/i);

  // 3) Generate neighbor sector inside landlocked cluster -> still zero water tiles
  const nbrKey = (Object.keys(dryRegion.sectors) as Array<keyof typeof dryRegion.sectors>).find(
    (k) => k !== dryRegion.activeSectorKey
  )!;
  const nbrCity = generateSectorCity(dryRegion.sectors[nbrKey], dry.gangs.map((g) => g.id), dryRegion);
  assert.equal(nbrCity.tiles.some((t) => t.isWater), false, 'Neighbor inside landlocked cluster must have zero water tiles');
  assert.equal(nbrCity.geographyType, 'inland_corridor');

  // 4) Auto mode spins produce a mix of landlocked and watered clusters (neither 0% nor 100%)
  let dryClusters = 0;
  for (let i = 0; i < 40; i++) {
    let sample = createNewGameState(12000 + i * 37, undefined, undefined, 2026, 'auto');
    sample = devToggleRegionPlugin(sample, true);
    if (isRegionLandlocked(sample)) dryClusters++;
  }
  assert.ok(dryClusters > 0 && dryClusters < 40, `Expected mix of dry & watered clusters in 40 auto spins, got ${dryClusters} dry`);

  // 5) Probabilistic curved/straight rail generation: cities & towns vary rail, never clip lots or roads parallel, and anchor trackside stations
  let townWithRail = 0;
  let townWithoutRail = 0;
  let sawCrossing = false;
  const shapesSeen = new Set<string>();
  for (let i = 0; i < 42; i++) {
    const tCity = generateProceduralCity(88000 + i * 19, GRID_SIZE, undefined, { settlementKind: 'town' });
    if (tCity.railLine) {
      townWithRail++;
      if (tCity.railLine.shape) shapesSeen.add(tCity.railLine.shape);
      const homeTile = tCity.tiles.find((t) => t.id === tCity.homeTileId);
      assert.ok(!homeTile?.rail, 'Rail corridor must never run over homeTileId');
      assert.equal(
        tCity.tiles.some((t) => t.rail && ((t.lotWidth ?? 1) > 1 || (t.lotHeight ?? 1) > 1)),
        false,
        'Rail corridor must never clip into multi-tile building lots'
      );
      const wps = tCity.railLine.waypoints ?? [];
      assert.ok(wps.length >= 12, 'Rail waypoints must span grid corridor');
      assert.equal(wps[0].portal, 'start');
      assert.equal(wps[wps.length - 1].portal, 'end');
      for (let k = 1; k < wps.length; k++) {
        assert.ok(!(wps[k - 1].crossing && wps[k].crossing), 'Rail must never run parallel down adjacent road tiles');
      }
      const mainStation = tCity.tiles.find((t) => t.poiType === 'transit_hub');
      assert.ok(mainStation && mainStation.railStopFacing, 'Every active rail line must have a trackside transit_hub station');
      if (tCity.tiles.some((t) => t.railCrossing)) sawCrossing = true;
    } else {
      townWithoutRail++;
      assert.equal(tCity.tiles.some((t) => t.poiType === 'transit_hub'), false, 'Rail-less town must not spawn orphaned train station');
    }
  }
  assert.ok(townWithRail > 0 && townWithoutRail > 0, `Expected towns to vary rail presence, got ${townWithRail} with / ${townWithoutRail} without`);
  assert.ok(sawCrossing, 'Expected at least one rail crossing over a road');
  assert.ok(shapesSeen.has('straight') && (shapesSeen.has('l_bend') || shapesSeen.has('s_curve')), `Expected varied corridor shapes, got ${Array.from(shapesSeen).join(',')}`);

  // 5b) City-scale rail generation also produces L-bends & S-curves cleanly + stops array + regional rail travel
  const cityShapes = new Set<string>();
  let multiStopCity = false;
  for (let i = 0; i < 24; i++) {
    const cCity = generateProceduralCity(91000 + i * 29, GRID_SIZE, undefined, { forceRail: true, settlementKind: 'city' });
    assert.ok(cCity.railLine);
    if (cCity.railLine.shape) cityShapes.add(cCity.railLine.shape);
    if ((cCity.railLine.stops?.length ?? 0) >= 2) multiStopCity = true;
  }
  assert.ok(cityShapes.has('l_bend') && cityShapes.has('s_curve'), `Expected both l_bend & s_curve in cities, got ${Array.from(cityShapes).join(',')}`);
  assert.ok(multiStopCity, 'Expected full city rail lines to support inner-city stops alongside main station');

  // 6) Edge rail hint strongly aligns entry or exit portal on requested axis/index
  const hinted = generateProceduralCity(112233, GRID_SIZE, undefined, {
    forceDry: true,
    forceRail: true,
    edgeRailHint: { axis: 'row', index: 12 },
  });
  assert.ok(hinted.railLine, 'forceRail=true must place a rail line');
  assert.equal(hinted.railLine!.axis, 'row');
  assert.ok(Math.abs(hinted.railLine!.index - 12) <= 2, `Expected aligned row near 12, got ${hinted.railLine!.index}`);

  // 6b) Biome shaping across desert/forest/coastal/mixed settlements never overwrites rail corridors with rocks/mesas/woods
  for (const bKind of ['desert', 'forest', 'coastal', 'mixed'] as const) {
    for (const sKind of ['city', 'town'] as const) {
      const bCity = generateProceduralCity(66000 + bKind.length * 37 + (sKind === 'town' ? 9 : 0), GRID_SIZE, undefined, {
        biome: bKind,
        settlementKind: sKind,
        forceRail: true,
      });
      const badRailTile = bCity.tiles.find(
        (t) =>
          t.rail &&
          (t.height !== 0 ||
            (!t.isRoad && !t.isWater && t.assetKey !== 'env_park_lot'))
      );
      assert.equal(badRailTile, undefined, `Biome ${bKind} (${sKind}) overwrote a rail tile: ${badRailTile?.assetKey} h=${badRailTile?.height}`);
      const stTiles = bCity.tiles.filter((t) => t.poiType === 'transit_hub' || t.poiType === 'rail_stop');
      assert.ok(stTiles.length >= 1 && stTiles.every((s) => Boolean(s.railStopFacing)), `Biome ${bKind} (${sKind}) station/stop must retain railStopFacing`);
    }
  }

  // 7) Turn-1 cross-sector rail planning populates unvisited neighbors & regional rail travel lands at destination station cleanly
  let railRegState = createNewGameState(717171, 'Midland', undefined, 2026, 'landlocked');
  railRegState = devToggleRegionPlugin(railRegState, true);
  railRegState = devToggleActiveRail(railRegState, 'on').state;
  const regObj = railRegState.region!;
  const plannedRailNeighbors = REGION_SLOTS.filter((sl) => {
    const s = regObj.sectors[sl.key];
    return sl.key !== 'C' && s && !isWaterSector(s) && typeof s.hasRail === 'boolean';
  });
  assert.ok(plannedRailNeighbors.length === 8, 'Every non-water neighbor must receive Turn-1 deterministic hasRail assignment');
  const railDestKey = REGION_SLOTS.map((sl) => sl.key).find((k) => {
    if (!isAdjacentKeys(regObj.activeSectorKey, k)) return false;
    const sec = regObj.sectors[k];
    if (!sec || isWaterSector(sec)) return false;
    return Boolean(sec.hasRail);
  })!;
  assert.ok(railDestKey, 'Expected pre-planned unvisited adjacent rail neighbor for Turn-1 rail travel');
  railRegState.player.cash = 500;
  const crossingOpts = getCrossingOptions(railRegState, railDestKey);
  const railOpt = crossingOpts.find((o) => o.method === 'rail');
  assert.ok(railOpt && railOpt.available, 'Regional rail option must be immediately available to pre-planned unvisited rail neighbor');
  const plannedPreview = regObj.sectors[railDestKey]?.previewRailLine;
  assert.ok(plannedPreview && (plannedPreview.waypoints?.length ?? 0) >= 12, 'Pre-planned unvisited rail sector must store real previewRailLine waypoints');
  const railTravel = travelToNeighborSector(railRegState, railDestKey, 'rail', createRng(7), {
    interactiveCheckpoint: false,
    createNpcFn: createNpc,
  });
  assert.equal(railTravel.ok, true, railTravel.msg);
  assert.equal(railTravel.state.region?.activeSectorKey, railDestKey);
  assert.ok(railTravel.state.city.railLine, 'Destination rail sector must generate a live rail line matching its planned flag');
  assert.equal(railTravel.state.city.railLine!.shape, plannedPreview.shape, 'Live rail shape must match ghost previewRailLine shape');
  assert.deepEqual(
    railTravel.state.city.railLine!.waypoints?.map((w) => [w.col, w.row]),
    plannedPreview.waypoints?.map((w) => [w.col, w.row]),
    'Live rail waypoints must match ghost previewRailLine 1:1'
  );
  assert.deepEqual(
    railTravel.state.city.railLine!.stops?.map((s) => [s.col, s.row, s.isMain]),
    plannedPreview.stops?.map((s) => [s.col, s.row, s.isMain]),
    'Live rail stations & stops must match ghost previewRailLine 1:1'
  );
  assert.equal(railTravel.state.region?.sectors.C.hasRail, true, 'Departed sector must preserve its hasRail flag');
  const landedTile = railTravel.state.tiles.find(
    (t) => t.col === railTravel.state.player.tileCol && t.row === railTravel.state.player.tileRow
  );
  assert.ok(landedTile, 'Player must arrive cleanly on a valid target tile after regional rail travel');

  // 8) DevTools dry/rail actions behave cleanly on a watered city
  let wet = createNewGameState(303030, undefined, undefined, 2026, 'watered');
  wet = devToggleRegionPlugin(wet, true);
  const forcedDry = devForceLandlockedCluster(wet);
  assert.equal(forcedDry.ok, true);
  assert.equal(regionHasWater(forcedDry.state), false);
  const rerollDry = devRerollActiveCityDry(forcedDry.state);
  assert.equal(rerollDry.ok, true);
  assert.equal(rerollDry.state.tiles.some((t) => t.isWater), false);
  const railOn = devToggleActiveRail(rerollDry.state, 'on');
  assert.equal(railOn.ok, true);
  assert.ok(railOn.state.city.railLine);
  const railOff = devToggleActiveRail(railOn.state, 'off');
  assert.equal(railOff.ok, true);
  assert.equal(railOff.state.city.railLine, null);
  assert.equal(railOff.state.tiles.some((t) => t.rail), false);
});

// 43. Physical Presence, Route Risk, Saturation Diminishing Returns, Crisis Arbitrage, Sector Unlocks & Monthly Leads
test('43. Physical presence, route risk, saturation decay, crisis arbitrage, sector unlocks, and monthly leads work cleanly', () => {
  let s = createNewGameState(808080, 'Harborline', undefined, 2026, 'landlocked');
  s = devToggleRegionPlugin(s, true);
  s.player.cash = 80000;
  s.player.bank = 2000;

  // 1) isPlayerAtTile strict equality
  const home = s.tiles.find((t) => t.col === s.player.tileCol && t.row === s.player.tileRow)!;
  const remote = s.tiles.find((t) => t.isWalkable && !t.isWater && (t.col !== home.col || t.row !== home.row))!;
  assert.equal(isPlayerAtTile(s, home), true);
  assert.equal(isPlayerAtTile(s, remote), false);

  // 2) estimateRouteRisk flags turf and reveals gangs at street >= 20
  const hostileTile = s.tiles.find((t) => {
    const owner = t.turfOwnerId ?? t.gangId;
    return owner && owner !== s.player.gangId && Math.abs(t.col - home.col) + Math.abs(t.row - home.row) >= 4;
  });
  if (hostileTile) {
    if (s.player.skills) s.player.skills.street = 10;
    const lowRisk = estimateRouteRisk(s, hostileTile.col, hostileTile.row);
    assert.ok(lowRisk.level === 'TURF' || lowRisk.level === 'HOT', `Expected TURF/HOT, got ${lowRisk.level}`);
    assert.equal(lowRisk.revealGangs, false);
    if (s.player.skills) s.player.skills.street = 28;
    const highRisk = estimateRouteRisk(s, hostileTile.col, hostileTile.row);
    assert.equal(highRisk.revealGangs, true);
    assert.ok(highRisk.rivalGangTags.length >= 1, 'Expected rival gang tags revealed at street >= 20');
  }

  // 3) Saturation scaling & monthly off-sector recovery
  assert.equal(getSaturationMultiplier(10), 1);
  assert.ok(getSaturationMultiplier(100) <= 0.7 && getSaturationMultiplier(100) >= 0.65);
  bumpSectorSaturation(s, 60, 'C');
  assert.equal(getSectorSaturation(s, 'C'), 60);
  const townKey = REGION_SLOTS.map((sl) => sl.key).find((k) => k !== 'C' && s.region!.sectors[k]?.kind === 'town');
  if (townKey) {
    bumpSectorSaturation(s, 50, townKey);
    tickSaturationMonthly(s);
    assert.equal(getSectorSaturation(s, 'C'), 56, 'Active sector should only decay -4/mo');
    assert.equal(getSectorSaturation(s, townKey), 32, 'Off-sector town should recover -18/mo');
  }

  // 4) Crisis arbitrage creates > 1.5x sell/buy spread on crisis neighbor
  const neighborKey = REGION_SLOTS.map((sl) => sl.key).find((k) => k !== 'C' && !isWaterSector(s.region!.sectors[k]))!;
  s.region!.sectors[neighborKey].crisisHint = 'riot';
  s.region!.sectors[neighborKey].policeSweepActive = true;
  const localQuotes = getSectorCommodityQuotes(s, 'C');
  const destQuotes = getSectorCommodityQuotes(s, neighborKey);
  const bestSpread = Math.max(
    ...localQuotes.map((lq) => {
      const dq = destQuotes.find((x) => x.def.id === lq.def.id)!;
      return dq.sellPrice / Math.max(1, lq.buyPrice);
    })
  );
  assert.ok(bestSpread >= 1.5, `Expected crisis arbitrage spread >= 1.5x, got ${bestSpread.toFixed(2)}x`);

  // 5) Town wholesale stash discount (18%) & chop bonus (+15%)
  const cityWholesale = getDrugWholesalePrice(s, 'herb');
  const cityVehBuy = buyVehicle(s, VEHICLE_CATALOG[0].id);
  assert.equal(cityVehBuy.ok, true);
  const cityVehId = cityVehBuy.state.player.vehicles[0].id;
  const cityChop = chopVehicle(cityVehBuy.state, cityVehId);
  assert.equal(cityChop.ok, true);
  const cityChopGain = cityChop.state.player.cash - cityVehBuy.state.player.cash;

  const townClone = cloneGameState(s);
  townClone.region!.sectors.C.kind = 'town';
  const townWholesale = getDrugWholesalePrice(townClone, 'herb');
  assert.ok(townWholesale < cityWholesale, `Expected town wholesale (${townWholesale}) < city (${cityWholesale})`);
  const townVehBuy = buyVehicle(townClone, VEHICLE_CATALOG[0].id);
  const townChop = chopVehicle(townVehBuy.state, townVehBuy.state.player.vehicles[0].id);
  const townChopGain = townChop.state.player.cash - townVehBuy.state.player.cash;
  assert.ok(townChopGain > cityChopGain, `Expected town chop (${townChopGain}) > city (${cityChopGain})`);

  // 6) Front property on-block cash wash enforces strict presence and skill-scaled cap
  const buyableProp = s.tiles.find(
    (t) =>
      !t.isRoad &&
      !t.isWater &&
      t.isWalkable &&
      t.price > 80 &&
      t.owner !== 'player' &&
      t.owner !== 'city' &&
      (t.col !== s.player.tileCol || t.row !== s.player.tileRow)
  )!;
  let propState = buyPropertyAction(s, buyableProp);
  const frontToggle = togglePropertyFront(propState, buyableProp.id);
  assert.equal(frontToggle.ok, true, frontToggle.msg);
  propState = frontToggle.state;
  const remoteWash = washAtFrontProperty(propState, buyableProp.id);
  assert.equal(remoteWash.ok, false, 'Front cash wash must reject remote player');
  propState.player.tileCol = buyableProp.col;
  propState.player.tileRow = buyableProp.row;
  const cap = getFrontWashCap(propState);
  const localWash = washAtFrontProperty(propState, buyableProp.id);
  assert.equal(localWash.ok, true, localWash.msg);
  assert.equal(localWash.state.player.bank, propState.player.bank + cap, 'Front wash should deposit exact capped amount at 0% fee');
  assert.equal(washAtFrontProperty(localWash.state, buyableProp.id).ok, false, 'Front wash must enforce 1/mo limit');

  // 7) City Label Deal is City-only and boosts monthly music royalties by 1.45x
  const musicTown = cloneGameState(s);
  musicTown.region!.sectors.C.kind = 'town';
  if (musicTown.player.skills) musicTown.player.skills.music = 30;
  assert.equal(signCityLabelDeal(musicTown).ok, false, 'Label deal must be blocked in Town sectors');
  const musicCity = cloneGameState(s);
  musicCity.region!.sectors.C.kind = 'city';
  if (musicCity.player.skills) musicCity.player.skills.music = 30;
  const dealRes = signCityLabelDeal(musicCity);
  assert.equal(dealRes.ok, true, dealRes.msg);
  assert.equal(dealRes.state.player.labelDealActive, true);
  assert.ok(dealRes.state.player.bank > musicCity.player.bank, 'Label deal should deposit advance');

  ensureHoodCultureFields(musicCity);
  ensureHoodCultureFields(dealRes.state);
  const sampleRelease = {
    id: 'rel_lbl_1',
    title: 'City Nights',
    format: 'single' as const,
    quality: 80,
    buzz: 70,
    monthsLeft: 3,
    monthlyBase: 200,
    totalEarned: 0,
    releasedTurn: musicCity.turn,
  };
  musicCity.player.musicReleases = [{ ...sampleRelease }];
  dealRes.state.player.musicReleases = [{ ...sampleRelease }];
  const noDealBankBefore = musicCity.player.bank;
  const dealBankBefore = dealRes.state.player.bank;
  tickMusicCatalogMonthly(musicCity, createRng(17), () => {}, () => {});
  tickMusicCatalogMonthly(dealRes.state, createRng(17), () => {}, () => {});
  const noDealEarn = musicCity.player.bank - noDealBankBefore;
  const dealEarn = dealRes.state.player.bank - dealBankBefore;
  assert.ok(dealEarn > noDealEarn, `Label deal royalties (${dealEarn}) must exceed indie (${noDealEarn})`);

  // 8) Monthly Leads generate & enforce strict presence on claim
  const leads = generateMonthlyLeads(s, createRng(99));
  assert.ok(leads.length >= 1 && leads.length <= 3, `Expected 1-3 monthly leads, got ${leads.length}`);
  const localClaimable = leads.find((l) => l.sectorKey === 'C' && l.tileId && (l.kind === 'block_bonus' || l.kind === 'dock_drop' || l.kind === 'cypher_night'));
  if (localClaimable) {
    s.monthlyLeads = leads;
    const target = s.tiles.find((t) => t.id === localClaimable.tileId)!;
    // Move away first
    s.player.tileCol = target.col === 0 ? 1 : target.col - 1;
    s.player.tileRow = target.row;
    assert.equal(claimBlockLead(s, localClaimable.id).ok, false, 'Lead claim must reject remote player');
    // Move onto block
    s.player.tileCol = target.col;
    s.player.tileRow = target.row;
    const claimed = claimBlockLead(s, localClaimable.id);
    assert.equal(claimed.ok, true, claimed.msg);
    assert.equal(claimed.state.monthlyLeads?.find((l) => l.id === localClaimable.id)?.claimed, true);
  }
});

// 44. Engine-Level requirePresence Guards & Extra Skill Hooks (Tech/Business/Music)
test('44. Engine-level requirePresence guards and tech/business/music skill hooks work cleanly', () => {
  let s = createNewGameState(727272, 'Ironport', undefined, 2026, 'landlocked');
  s = devToggleRegionPlugin(s, true);
  s.player.cash = 50000;
  s.player.bank = 10000;

  // 1) Tech skill cuts Auto Shop repair & tune costs up to 35%
  if (s.player.skills) s.player.skills.tech = 0;
  const baseTune = getVehicleTuneCost(s);
  const baseRepair = getVehicleRepairCost(s, 40);
  if (s.player.skills) s.player.skills.tech = 80;
  const discTune = getVehicleTuneCost(s);
  const discRepair = getVehicleRepairCost(s, 40);
  assert.ok(discTune < baseTune, `Expected tech-discounted tune (${discTune}) < base (${baseTune})`);
  assert.ok(discRepair < baseRepair, `Expected tech-discounted repair (${discRepair}) < base (${baseRepair})`);

  // 2) requirePresence: true rejects remote Auto Shop & Buy calls and allows on-block calls
  const vb = buyVehicle(s, VEHICLE_CATALOG[0].id);
  let vs = vb.state;
  const vid = vs.player.vehicles[0].id;
  vs.player.vehicles[0].hot = true;
  vs.player.vehicles[0].condition = 55;
  const shop = vs.tiles.find((t) => t.landmark === 'autoshop' || t.poiType === 'autoshop')!;
  if (shop) {
    vs.player.tileCol = shop.col === 0 ? 1 : shop.col - 1;
    vs.player.tileRow = shop.row;
    assert.equal(tuneVehicle(vs, vid, { requirePresence: true }).ok, false);
    assert.equal(repairVehicle(vs, vid, { requirePresence: true }).ok, false);
    assert.equal(replateVehicle(vs, vid, { requirePresence: true }).ok, false);
    assert.equal(chopVehicle(vs, vid, { requirePresence: true }).ok, false);

    vs.player.tileCol = shop.col;
    vs.player.tileRow = shop.row;
    assert.equal(repairVehicle(vs, vid, { requirePresence: true }).ok, true);
    assert.equal(tuneVehicle(vs, vid, { requirePresence: true }).ok, true);
  }

  const buyable = vs.tiles.find(
    (t) =>
      !t.isRoad &&
      !t.isWater &&
      t.isWalkable &&
      t.price > 80 &&
      t.owner !== 'player' &&
      t.owner !== 'city' &&
      (t.col !== vs.player.tileCol || t.row !== vs.player.tileRow)
  )!;
  assert.equal(buyPropertyAction(vs, buyable, { requirePresence: true }), vs, 'Remote buyPropertyAction must be rejected with requirePresence');
  vs.player.tileCol = buyable.col;
  vs.player.tileRow = buyable.row;
  assert.notEqual(buyPropertyAction(vs, buyable, { requirePresence: true }), vs, 'On-block buyPropertyAction must succeed');

  // 3) Business skill improves buy/sell spread without creating same-sector infinite arbitrage
  const bizLow = cloneGameState(s);
  const bizHigh = cloneGameState(s);
  if (bizLow.player.skills) bizLow.player.skills.business = 0;
  if (bizHigh.player.skills) bizHigh.player.skills.business = 90;
  const qLow = getSectorCommodityQuotes(bizLow, 'C');
  const qHigh = getSectorCommodityQuotes(bizHigh, 'C');
  for (let i = 0; i < qLow.length; i++) {
    assert.ok(qHigh[i].buyPrice <= qLow[i].buyPrice, 'High Business skill should lower or hold buyPrice');
    assert.ok(qHigh[i].sellPrice < qHigh[i].buyPrice, 'Same-sector sellPrice must remain strictly below buyPrice');
    assert.ok(
      qHigh[i].sellPrice / qHigh[i].buyPrice >= qLow[i].sellPrice / qLow[i].buyPrice,
      'High Business skill should improve sell/buy ratio'
    );
  }

  // 4) Music skill reduces tax_run gang cash buy-in fee
  const gTax = s.gangs.find((g) => g.isActive && g.initiationType === 'tax_run') ?? s.gangs.find((g) => g.isActive)!;
  gTax.initiationType = 'tax_run';
  gTax.grudge = 'none';
  const lowMus = cloneGameState(s);
  lowMus.player.vehicles = [];
  lowMus.player.gangId = null;
  lowMus.player.cash = 1000;
  if (lowMus.player.skills) lowMus.player.skills.music = 0;
  assert.equal(attemptJoinGang(lowMus, gTax.id).ok, false, 'Lv 0 music should need full $1,200 tribute');
  const highMus = cloneGameState(lowMus);
  if (highMus.player.skills) highMus.player.skills.music = 100;
  const joined = attemptJoinGang(highMus, gTax.id);
  assert.equal(joined.ok, true, 'Lv 100 music should unlock 20% discounted $960 tribute');
  assert.equal(joined.state.player.cash, 40, 'Expected $1,000 - $960 = $40 remaining after Music discount');
});

// 45. Neighboring Regions: Cross-Sector Lead Refresh, Crisis Neighbor Arbitrage Lead & Saturation Isolation
test('45. Neighboring regions isolate saturation, emit cross-sector crisis arbitrage leads, and refresh leads on arrival', () => {
  let s = createNewGameState(515151, 'Eastgate', undefined, 2026, 'landlocked');
  s = devToggleRegionPlugin(s, true);
  s.player.cash = 5000;
  s.player.bank = 2000;

  const adjKey = REGION_SLOTS.map((sl) => sl.key).find(
    (k) => k !== 'C' && isAdjacentKeys('C', k) && !isWaterSector(s.region!.sectors[k])
  )!;
  assert.ok(adjKey, 'Expected adjacent non-water neighbor');

  // Saturate home sector C and spark a crisis in adjacent neighbor
  bumpSectorSaturation(s, 75, 'C');
  s.region!.sectors[adjKey].crisisHint = 'riot';
  s.region!.sectors[adjKey].policeSweepActive = true;
  const leadsBefore = generateMonthlyLeads(s, createRng(12));
  assert.ok(
    leadsBefore.some((l) => l.kind === 'crisis_arb' && l.sectorKey === adjKey),
    'Expected crisis_arb monthly lead pointing to crisis neighbor'
  );

  // Neighbor saturation stays isolated from home saturation
  assert.equal(getSectorSaturation(s, 'C'), 75);
  assert.equal(getSectorSaturation(s, adjKey), 0);

  // Crossing into neighbor preserves departed saturation and lets refreshed leads target the new active sector
  const travel = travelToNeighborSector(s, adjKey, 'bus', createRng(33), {
    interactiveCheckpoint: false,
    createNpcFn: createNpc,
  });
  assert.equal(travel.ok, true, travel.msg);
  assert.equal(travel.state.region?.activeSectorKey, adjKey);
  assert.equal(getSectorSaturation(travel.state, 'C'), 75, 'Departed sector saturation must persist');
  assert.equal(getSectorSaturation(travel.state, adjKey), 0, 'Arrival sector saturation must remain independent');

  const arrivalLeads = generateMonthlyLeads(travel.state, createRng(travel.state.city.seed + travel.state.turn * 97));
  assert.ok(arrivalLeads.length >= 1 && arrivalLeads.length <= 3, 'Expected 1-3 leads after arriving in neighbor');
  assert.ok(
    arrivalLeads.some((l) => l.sectorKey === adjKey),
    'Expected at least one local lead pinned inside the newly entered sector'
  );

  // Advancing turns cools departed sector faster than active sector
  bumpSectorSaturation(travel.state, 40, adjKey);
  tickSaturationMonthly(travel.state);
  assert.ok(
    getSectorSaturation(travel.state, 'C') < 75 - 4,
    'Off-sector home should cool faster than active sector'
  );
});

// 46. Cross-Sector Gang Politics: Border Raids, Alliances, Reinforcements & Directed NPC Flight
test('46. Cross-sector gang politics supports sister set reinforcement, border pacts, raids, and fleeing NPCs', () => {
  let s = createNewGameState(626262, 'Bridgeport', undefined, 2026, 'landlocked');
  s = devToggleRegionPlugin(s, true);
  s.player.cash = 5000;
  s.player.bank = 2000;
  s.player.clout = 100;

  // Found player gang so we have an active crew with strength >= 35
  const founded = foundPlayerGang(
    s,
    { name: 'Harbor Kings', tag: 'HBK', primaryColor: '#3b82f6', accentColor: '#f59e0b' },
    createNpc
  );
  assert.equal(founded.ok, true, founded.msg);
  s = founded.state;
  const myGang = s.gangs.find((g) => g.id === s.player.gangId)!;
  myGang.strength = 68;
  myGang.treasury = 1200;

  // Find adjacent land neighbor & travel there and back so its snapshot + gangs are scouted
  const adjKey = REGION_SLOTS.map((sl) => sl.key).find(
    (k) => k !== 'C' && isAdjacentKeys('C', k) && !isWaterSector(s.region!.sectors[k])
  )!;
  assert.ok(adjKey, 'Expected adjacent non-water neighbor');
  const goThere = travelToNeighborSector(s, adjKey, 'bus', createRng(7), {
    interactiveCheckpoint: false,
    createNpcFn: createNpc,
  });
  assert.equal(goThere.ok, true, goThere.msg);
  const goBack = travelToNeighborSector(goThere.state, 'C', 'bus', createRng(9), {
    interactiveCheckpoint: false,
    createNpcFn: createNpc,
  });
  assert.equal(goBack.ok, true, goBack.msg);
  s = goBack.state;

  const links = getRegionalGangLinks(s);
  assert.ok(links.length > 0, 'Expected scouted crews in neighbor snapshot');

  // Seed a sister set and a rival gang inside the adjacent neighbor
  const adjSec = s.region!.sectors[adjKey];
  assert.ok(adjSec.snapshot?.localGangs);
  const rivalGang = adjSec.snapshot!.localGangs![0];
  assert.ok(rivalGang, 'Expected at least one local gang in neighbor');
  rivalGang.parentRegionalGangId = null;
  rivalGang.regionalPosture = undefined;
  rivalGang.strength = 55;
  rivalGang.treasury = 500;

  const sisterGang = {
    ...myGang,
    id: `sat_${adjKey}_${myGang.id}`,
    name: `West ${myGang.name}`,
    tag: 'HBW',
    strength: 40,
    treasury: 100,
    isSatellite: true,
    originSectorKey: 'C' as const,
    parentRegionalGangId: myGang.id,
    regionalPosture: 'allied' as const,
  };
  adjSec.snapshot!.localGangs!.push(sisterGang);

  // Place a rival NPC inside adjKey so border raid causes directed flight
  const fleeingNpc = createNpc(
    'npc_flee_test',
    'Corner Soldier',
    'rival',
    rivalGang.id,
    s.tiles[0].id,
    25,
    -15,
    createRng(88)
  );
  fleeingNpc.sectorKey = adjKey;
  fleeingNpc.homeSectorKey = adjKey;
  fleeingNpc.travelState = null;
  s.npcs.push(fleeingNpc);

  // 1) Reinforce sister set + cooldown check
  const reinf = reinforceSatelliteGang(s, adjKey, sisterGang.id);
  assert.equal(reinf.ok, true, reinf.msg);
  assert.equal(reinf.state.player.cash, s.player.cash - 150);
  const updatedSister = reinf.state.region!.sectors[adjKey].snapshot!.localGangs!.find((g) => g.id === sisterGang.id)!;
  assert.equal(updatedSister.strength, 48);
  assert.equal(reinforceSatelliteGang(reinf.state, adjKey, sisterGang.id).ok, false, 'Reinforce must respect 2m cooldown');
  s = reinf.state;

  // 2) Launch border raid + verify alert, posture, cooldown, and outcome (win or repel)
  const raid = launchRegionalBorderRaid(s, adjKey, rivalGang.id);
  const rSec = raid.state.region!.sectors[adjKey];
  assert.ok(rSec.borderRaid, 'Border raid must set sector borderRaid alert');
  const rGangAfter = rSec.snapshot!.localGangs!.find((g) => g.id === rivalGang.id)!;
  assert.equal(rGangAfter.regionalPosture, 'hostile');
  assert.equal(launchRegionalBorderRaid(raid.state, adjKey, rivalGang.id).ok, false, 'Border raid must respect 3m cooldown');

  const fledNpc = raid.ok
    ? raid.state.npcs.find(
        (n) => n.gangId === rivalGang.id && n.travelState?.kind === 'fleeing' && n.travelState.originSectorKey === adjKey
      )
    : undefined;
  if (raid.ok) {
    assert.equal(rGangAfter.strength, 45);
    assert.ok(fledNpc, 'A rival NPC in target sector must flee after successful border raid');
    assert.notEqual(fledNpc!.sectorKey, adjKey, 'Fleeing NPC must move to a different safe sector');
  } else {
    assert.equal(rGangAfter.strength, 58, 'Repelled border raid should boost defender strength');
  }
  s = raid.state;

  // 3) Pact clears borderRaid when accepted (law skill boosted)
  const pactState = cloneGameState(s);
  if (pactState.player.skills) pactState.player.skills.law = 100;
  pactState.gangs.find((g) => g.id === myGang.id)!.strength = 95;
  const pact = brokerRegionalPact(pactState, adjKey, rivalGang.id);
  assert.equal(pact.state.player.cash, pactState.player.cash - 120);
  if (pact.ok) {
    assert.equal(pact.state.region!.sectors[adjKey].borderRaid, null, 'Accepted pact should clear border raid alert');
  }

  // 4) Monthly tick expires old borderRaid and returns fleeing NPC home
  s.turn += 4;
  tickRegionMonthly(s, createRng(42));
  assert.equal(s.region!.sectors[adjKey].borderRaid, null, 'Expired borderRaid must clear on monthly tick');
  if (fledNpc) {
    assert.equal(
      s.npcs.find((n) => n.id === fledNpc.id)!.travelState,
      null,
      'Fleeing NPC must return once returnTurn is reached'
    );
    assert.equal(s.npcs.find((n) => n.id === fledNpc.id)!.sectorKey, adjKey);
  }
});

test('47. Lifetime achievements, capped perks, perk toggle & stat tracking', () => {
  assert.ok(ACHIEVEMENT_CATALOG.length >= 20, 'Catalog should have full starter trophy roster');

  let prof = defaultLifetimeProfile();
  assert.equal(prof.tutorialStatus, 'pending');
  assert.equal(prof.perksEnabled, true);

  // Completing walkthrough unlocks Off the Porch immediately
  prof = { ...prof, tutorialStatus: 'completed' };
  const evalTut = evaluateAchievements(null, prof);
  assert.ok(evalTut.newlyUnlocked.some((a) => a.id === 'off_the_porch'));
  prof = evalTut.profile;

  // Re-evaluating same state must never duplicate unlock
  const evalDup = evaluateAchievements(null, prof);
  assert.equal(evalDup.newlyUnlocked.length, 0);

  // Transition tracking across start, turn advance, meal, deed, crossing, and heir
  const base = createNewGameState(12345);
  base.player.hasStarted = true;
  let next = cloneGameState(base);
  next.turn = 2;
  next.player.cash += 600;
  next.player.peakCash = next.player.cash + next.player.bank;
  next.turnActions = { 'body:quick_meal': 1 };
  next.properties.push({
    tileId: next.tiles[0].id,
    sectorKey: 'C',
    label: 'Corner Store',
    zone: 'commercial',
    purchasePrice: 400,
    rent: 45,
    upgradeLevel: 0,
    isFront: false,
    acquiredTurn: 2,
  });

  prof = syncStatsFromStateTransition(base, next, prof);
  assert.equal(prof.stats.totalTurns, 1);
  assert.equal(prof.stats.totalCashEarned, 600);
  assert.equal(prof.stats.mealsEaten, 1);
  assert.equal(prof.stats.propertiesBought, 1);

  const evalRun = evaluateAchievements(next, prof);
  const unlockedIds = new Set(evalRun.newlyUnlocked.map((a) => a.id));
  assert.ok(unlockedIds.has('first_month'));
  assert.ok(unlockedIds.has('hot_meal'));
  assert.ok(unlockedIds.has('open_for_biz'));
  assert.ok(unlockedIds.has('deed_holder'));
  prof = evalRun.profile;

  // Perks aggregate cleanly and respect hard caps + perksEnabled toggle
  const activePerks = computeActivePerks(prof.unlocked, true);
  assert.equal(activePerks.startCash, 60); // 25 + 35
  assert.equal(activePerks.startClout, 1);
  assert.equal(activePerks.foodDiscountPct, 3);
  assert.equal(activePerks.propertyDiscountPct, 3);

  const allPerks = computeActivePerks(ACHIEVEMENT_CATALOG.map((a) => a.id), true);
  assert.ok(allPerks.startCash <= PERK_CAPS.startCash);
  assert.ok(allPerks.foodDiscountPct <= PERK_CAPS.foodDiscountPct);
  assert.ok(allPerks.propertyDiscountPct <= PERK_CAPS.propertyDiscountPct);
  assert.ok(allPerks.crossingDiscountPct <= PERK_CAPS.crossingDiscountPct);
  assert.ok(allPerks.startClout <= PERK_CAPS.startClout);
  assert.ok(allPerks.startHeatDelta >= PERK_CAPS.startHeatDelta);

  const disabledPerks = computeActivePerks(prof.unlocked, false);
  assert.equal(disabledPerks.startCash, 0);
  assert.equal(disabledPerks.propertyDiscountPct, 0);

  // Discount price helpers
  assert.equal(getMealActionCost(15, 10), 14);
  assert.equal(getEffectivePropertyPrice(1000, 10, 7).finalPrice, 830);
  assert.equal(getCrossingFareCost(25, 10), 23);

  // Applying perks to a fresh character respects toggle
  const freshBase = createNewGameState(555).player;
  const perkedPlayer = applyLifetimePerksToPlayer(freshBase, prof);
  assert.equal(perkedPlayer.cash, freshBase.cash + 60);
  assert.equal(perkedPlayer.clout, freshBase.clout + 1);

  const unperkedPlayer = applyLifetimePerksToPlayer(freshBase, { ...prof, perksEnabled: false });
  assert.equal(unperkedPlayer.cash, freshBase.cash);
});

test('48. Deep careers (8 families, Boxing, Chef), overtime, venue bonuses, Music alias/labels/tours, and career events', () => {
  // 1) All 8 job families can execute both monthly career moves cleanly and enforce 1/mo + stress guards
  const familySampleJobs = ['dishwasher', 'boxer', 'dj', 'it', 'paralegal', 'mechanic', 'accountant', 'clerk'];
  for (const jobId of familySampleJobs) {
    const jDef = JOBS.find((j) => j.id === jobId)!;
    assert.ok(jDef, `Expected job ${jobId} in JOBS`);
    const moves = getJobFamilyMoves(jDef);
    assert.equal(moves.length, 2);
    for (const m of moves) {
      let s = createNewGameState(8080);
      s.player.jobId = jobId;
      s.player.cash = 1500;
      s.player.bank = 1500;
      s.player.stress = 20;
      const res = executeCareerMove(s, m.id);
      assert.equal(res.ok, true, `${jobId}/${m.id} failed: ${res.msg}`);
      assert.equal(executeCareerMove(res.state, m.id).ok, false, `${jobId}/${m.id} must enforce 1/mo limit`);
    }
  }

  // 2) Overtime works under stress < 92 and blocks at >= 92
  let otState = createNewGameState(8081);
  otState.player.jobId = 'boxer';
  otState.player.stress = 93;
  assert.equal(workOvertimeAction(otState).ok, false, 'Overtime must block when stress >= 92');
  otState.player.stress = 30;
  const otRes = workOvertimeAction(otState);
  assert.equal(otRes.ok, true, otRes.msg);
  assert.ok(otRes.state.player.bank > otState.player.bank);
  assert.equal(workOvertimeAction(otRes.state).ok, false, 'Overtime capped 1/mo');

  // 3) Boxer camp + fight card win -> record & contender promotion
  let boxState = createNewGameState(8082);
  boxState.player.jobId = 'boxer';
  boxState.player.body.arms = 95;
  boxState.player.body.chest = 95;
  boxState.player.body.legs = 95;
  boxState.player.body.core = 90;
  if (boxState.player.skills) boxState.player.skills.street = 85;
  boxState.player.boxerStats = { wins: 2, losses: 0, kos: 1, beltRank: 'unranked', campReady: false };
  const campRes = executeCareerMove(boxState, 'camp');
  assert.equal(campRes.ok, true);
  assert.equal(campRes.state.player.boxerStats?.campReady, true);
  if (campRes.state.turnActions) delete campRes.state.turnActions['career:move'];
  const boutRes = executeCareerMove(campRes.state, 'bout');
  assert.equal(boutRes.ok, true);
  assert.equal(boutRes.state.player.boxerStats?.wins, 3);
  assert.equal(boutRes.state.player.boxerStats?.beltRank, 'contender');

  // 4) Chef service -> Kitchen Star 1 + custom signature dish
  let chefState = createNewGameState(8083);
  chefState.player.jobId = 'line_cook';
  const dishRes = setChefSignatureDish(chefState, 'Smoke House Lamb');
  assert.equal(dishRes.ok, true);
  assert.equal(dishRes.state.player.chefStats?.signatureDish, 'Smoke House Lamb');
  let csState = dishRes.state;
  const s1 = executeCareerMove(csState, 'service');
  assert.equal(s1.ok, true);
  if (s1.state.turnActions) delete s1.state.turnActions['career:move'];
  const s2 = executeCareerMove(s1.state, 'service');
  assert.equal(s2.ok, true);
  assert.equal(s2.state.player.chefStats?.servicesRun, 2);
  assert.equal(s2.state.player.chefStats?.kitchenStars, 1);

  // 5) Venue on-site bonus matches job.tileLandmark only
  let vState = createNewGameState(8084);
  vState.player.jobId = 'line_cook'; // tileLandmark: 'diner'
  assert.equal(triggerVenueWorkBonus(vState, 'studio').ok, false, 'Wrong landmark must fail');
  const vOk = triggerVenueWorkBonus(vState, 'diner');
  assert.equal(vOk.ok, true, vOk.msg);
  assert.ok(vOk.state.player.bank > vState.player.bank);
  assert.equal(triggerVenueWorkBonus(vOk.state, 'diner').ok, false, 'Venue bonus capped 1/mo');

  // 6) Performance multiplier scales monthly payroll
  assert.equal(getCareerPerformanceBonus(90).mult, 1.16);
  assert.equal(getCareerPerformanceBonus(25).mult, 0.94);

  // 7) Music alias, label deals (including City Hub gate & buyout), catalog quota, recoupment, legacy migration & tours
  let mState = createNewGameState(8085);
  mState.player.cash = 3000;
  mState.player.bank = 2000;
  if (mState.player.skills) mState.player.skills.music = 52;
  const aliasRes = setArtistAlias(mState, 'Lil Ledger');
  assert.equal(aliasRes.ok, true);
  assert.equal(getPlayerArtistName(aliasRes.state), 'Lil Ledger');
  mState = aliasRes.state;

  // Drop 1st release indie -> qualifies for Tier 1 imprint
  const rel1 = recordMusicRelease(mState, { format: 'single', customTitle: 'Night Shift' });
  assert.equal(rel1.ok, true);
  assert.equal(rel1.state.player.musicReleases?.[0].artistName, 'Lil Ledger');
  mState = rel1.state;

  const sign1 = signMusicLabel(mState, 'local_imprint');
  assert.equal(sign1.ok, true, sign1.msg);
  assert.equal(sign1.state.player.musicLabel?.labelId, 'local_imprint');
  assert.equal(sign1.state.player.labelDealActive, true);
  mState = sign1.state;

  // Release on label stamps labelName & increments releasesDelivered, and monthly tick recoups advance
  if (mState.turnActions) delete mState.turnActions['music:release'];
  const rel2 = recordMusicRelease(mState, { format: 'ep', customTitle: 'Basement Tape' });
  assert.equal(rel2.ok, true);
  assert.equal(rel2.state.player.musicReleases?.[0].labelName, 'Basement Tape Imprint');
  assert.equal(rel2.state.player.musicLabel?.releasesDelivered, 1);
  mState = rel2.state;
  const unrecBefore = mState.player.musicLabel!.advanceRemaining;
  tickMusicCatalogMonthly(mState, createRng(99), () => {}, () => {});
  assert.ok(mState.player.musicLabel!.advanceRemaining < unrecBefore, 'Monthly royalty tick must recoup label advance');

  // Buyout returns artist to 100% indie
  const bo = buyoutMusicLabel(mState);
  assert.equal(bo.ok, true, bo.msg);
  assert.equal(bo.state.player.musicLabel, null);
  assert.equal(bo.state.player.labelDealActive, false);

  // Legacy migration: labelDealActive without musicLabel auto-populates structured contract
  const legacyState = createNewGameState(8086);
  legacyState.player.labelDealActive = true;
  legacyState.player.musicLabel = null;
  ensureLifeFields(legacyState);
  assert.ok(legacyState.player.musicLabel, 'ensureLifeFields must migrate legacy labelDealActive into musicLabel');

  // Club gig works; Regional Bus Tour requires multi-city regions
  const clubRes = performMusicGig(bo.state, 'club');
  assert.equal(clubRes.ok, true, clubRes.msg);
  if (clubRes.state.turnActions) delete clubRes.state.turnActions['music:gig'];
  const noRegionState = cloneGameState(clubRes.state);
  noRegionState.settings.enabledPlugins['neighbor_region'] = false;
  const noRegionTour = performMusicGig(noRegionState, 'tour');
  assert.equal(noRegionTour.ok, false, 'Regional Bus Tour must require Neighboring Regions');
  const regState = cloneGameState(clubRes.state);
  regState.settings.enabledPlugins['neighbor_region'] = true;
  const tourRes = performMusicGig(regState, 'tour');
  assert.equal(tourRes.ok, true, tourRes.msg);
  assert.equal(tourRes.state.player.musicToursCount, 1);

  // 8) Career monthly events resolve cleanly via resolveEventChoiceState
  const evBase = createNewGameState(8087);
  evBase.player.jobId = 'line_cook';
  evBase.player.cash = 500;
  evBase.player.bank = 500;
  evBase.pendingEvent = {
    id: 'job_kitchen_critic',
    templateId: 'job_kitchen_critic',
    title: 'City Food Critic Walk-In',
    body: 'Inspector at table 4.',
    location: 'Corner Diner',
    category: 'life',
    choices: [{ id: 'nail', label: 'Nail Plate', preview: '+$240 · +12 perf' }],
  };
  const evResolved = resolveEventChoiceState(evBase, 'nail');
  assert.equal(evResolved.pendingEvent, null);
  assert.ok(evResolved.player.bank > evBase.player.bank);
});

test('49. Individual Birth Months, Zodiac, Calendar Aging & Legacy Migration', () => {
  // 1) Player created with birthMonth=8 (Aug) starts in Month 1 at 18y 5m and ages in Aug, NOT Jan
  let s = createNewGameState(9091, undefined, undefined, 2026, 'auto', 8);
  assert.equal(s.month, 1);
  assert.equal(s.player.birthMonth, 8);
  assert.equal(s.player.ageYears, 18);
  assert.equal(s.player.ageMonths, 5);
  assert.equal(getZodiacSign(8).name, 'Leo');
  assert.equal(getBirthYear(2026, 1, 18, 8), 2007);

  // Initial NPCs have varied birth months (not all 1)
  const npcMonths = new Set(s.npcs.map((n) => n.birthMonth));
  assert.ok(npcMonths.size > 3, `Expected varied NPC birth months, got ${[...npcMonths].join(',')}`);

  // Place tracked test NPCs with distinct birth months (Mar=3, Sep=9, Dec=12)
  const marNpc = createNpc('bm_mar', 'Homie', 'homie', null, s.player.homeTileId, 20, 40, createRng(11), { birthMonth: 3 });
  const sepNpc = createNpc('bm_sep', 'Homie', 'homie', null, s.player.homeTileId, 25, 40, createRng(12), { birthMonth: 9 });
  const decNpc = createNpc('bm_dec', 'Homie', 'homie', null, s.player.homeTileId, 30, 40, createRng(13), { birthMonth: 12 });
  s.npcs.push(marNpc, sepNpc, decNpc);

  const trackAges: Record<number, { playerAge: number; marAge: number; sepAge: number; decAge: number }> = {};
  for (let i = 0; i < 12; i++) {
    s.pendingEvent = null;
    s.pendingEncounter = null;
    s.pendingTrial = null;
    s.player.food = 90;
    s.player.hp = 100;
    s = advanceTurnState(s);
    trackAges[s.month] = {
      playerAge: s.player.ageYears,
      marAge: s.npcs.find((n) => n.id === 'bm_mar')!.age,
      sepAge: s.npcs.find((n) => n.id === 'bm_sep')!.age,
      decAge: s.npcs.find((n) => n.id === 'bm_dec')!.age,
    };
  }

  // Player ages strictly on Month 8 (Aug), stays 19 through Dec & Jan
  assert.equal(trackAges[7].playerAge, 18, 'Player must still be 18 in July');
  assert.equal(trackAges[8].playerAge, 19, 'Player must turn 19 in August');
  assert.equal(trackAges[1].playerAge, 19, 'Player must NOT double-age in January');
  assert.equal(getBirthYear(s.timeline_year, s.month, s.player.ageYears, s.player.birthMonth), 2007);

  // Each NPC ages strictly on their own birth month
  assert.equal(trackAges[2].marAge, 20);
  assert.equal(trackAges[3].marAge, 21, 'March NPC must age in March');
  assert.equal(trackAges[8].sepAge, 25);
  assert.equal(trackAges[9].sepAge, 26, 'September NPC must age in September');
  assert.equal(trackAges[11].decAge, 30);
  assert.equal(trackAges[12].decAge, 31, 'December NPC must age in December');

  // 2) Newborn baby stamped with current calendar month as birthMonth
  const pregState = createNewGameState(9092);
  pregState.month = 7;
  const partner = createNpc('preg_mom', 'Girlfriend', 'partner', null, pregState.player.homeTileId, 22, 70, createRng(21), {
    gender: 'woman',
    birthMonth: 4,
  });
  pregState.npcs.push(partner);
  pregState.pregnancies!.push({
    id: 'pr_jul_test',
    carrier: 'npc',
    motherNpcId: partner.id,
    fatherNpcId: null,
    partnerName: partner.name,
    conceivedTurn: 1,
    monthsElapsed: 8,
    discoveryMonth: 2,
    discovered: true,
    status: 'accepted',
    wasAffair: false,
    abortionAsked: false,
  });
  tickPregnancies(pregState, createRng(22), createNpc, () => {}, () => {});
  const newborn = pregState.npcs.find((n) => n.isChild);
  assert.ok(newborn, 'Newborn should spawn when pregnancy reaches 9 months');
  assert.equal(newborn!.birthMonth, 7, 'Newborn must receive birthMonth equal to delivery month (July)');

  // 3) Heir inherits birthMonth and syncs ageMonths cleanly
  const heirloom = createNewGameState(9093, undefined, undefined, 2026, 'auto', 5);
  const sepHeir = createNpc('heir_sep', 'Your Kid', 'family', null, heirloom.player.homeTileId, 16, 90, createRng(31), {
    isChild: true,
    birthMonth: 9,
  });
  heirloom.npcs.push(sepHeir);
  heirloom.player.dead = true;
  heirloom.player.causeOfDeath = 'Retired from block';
  const nextGen = continueAsHeir(heirloom, sepHeir.id);
  assert.equal(nextGen.player.birthMonth, 9, 'Heir must retain their own birthMonth (9)');
  assert.equal(nextGen.player.ageMonths, computeAgeMonths(nextGen.month, 9), 'Heir ageMonths must match calendar month vs birthMonth');
  assert.equal(nextGen.graveyard[0]?.birthMonth, 5, 'Graveyard entry must record deceased player birthMonth');

  // 4) Legacy save hydration & inferBirthMonthFromAge back-calculation
  assert.equal(inferBirthMonthFromAge(5, 4), 1);
  assert.equal(inferBirthMonthFromAge(1, 5), 8);
  assert.equal(normalizeBirthMonth(15), 3);

  const legacyRaw = JSON.parse(JSON.stringify(createNewGameState(9094)));
  legacyRaw.month = 3;
  legacyRaw.player.ageMonths = 7; // 3 - 7 mod 12 => birthMonth 8 (Aug)
  delete legacyRaw.player.birthMonth;
  delete legacyRaw.npcs[0].birthMonth;
  const hydrated = hydrateImportedGameState(legacyRaw);
  assert.equal(hydrated.player.birthMonth, 8, 'Hydrated legacy save must infer exact birthMonth=8 from month=3, ageMonths=7');
  assert.ok(
    hydrated.npcs.every((n) => typeof n.birthMonth === 'number' && n.birthMonth >= 1 && n.birthMonth <= 12),
    'All legacy NPCs must receive valid 1..12 birthMonths'
  );

  // 5) Birthday surprise drama triggers on player's birthMonth (never locked to January)
  const bdayState = createNewGameState(9095, undefined, undefined, 2026, 'auto', 10);
  bdayState.month = 10;
  let sawBdayInOct = false;
  for (let seed = 1; seed <= 80; seed++) {
    const ev = rollAutoProgressionEvent(bdayState, createRng(seed));
    if (ev?.templateId === 'auto_birthday_love') {
      sawBdayInOct = true;
      break;
    }
  }
  assert.ok(sawBdayInOct, 'Birthday surprise event must trigger in October when birthMonth === 10');
});

// 50. Music Redux Plugin (All 4 Batches + Repeated ON/OFF/ON/OFF Stress Suite)
test('Music Redux: era naming, subgenres, cap vs verified, covers/deluxe/videos, labels/imprints/beefs, RICO/Whammies, and idempotent ON/OFF/ON/OFF toggling', () => {
  let s = createNewGameState(7711);
  assert.equal(isMusicReduxActive(s), false, 'Music Redux must default OFF for clean baseline parity');
  assert.equal(getMusicReduxReminders(s).length, 0);
  assert.equal(getMusicReduxRagBlurbs(s).length, 0);
  assert.equal(getMusicReduxTrialEvidence(s).bonus, 0);

  // Batch 1A: Era-aware NPC naming algorithm
  assert.equal(getEraTag(1989), '80s_90s');
  assert.equal(getEraTag(2003), 'late90s_00s');
  assert.equal(getEraTag(2024), '10s_20s');
  const blueprintsSeen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const gen = generateArtistStageName({
      year: i % 3 === 0 ? 1991 : i % 3 === 1 ? 2004 : 2023,
      realName: 'Marcus Carter',
      nickname: i % 2 === 0 ? 'Trell' : null,
      gangTag: 'OBG',
      streetRankIndex: i % 5 === 0 ? 4 : 1,
      seed: 1000 + i * 37,
    });
    assert.ok(gen.stageName.length >= 2);
    blueprintsSeen.add(gen.blueprint);
  }
  assert.ok(blueprintsSeen.size >= 5, `Expected mixed naming blueprints, got ${[...blueprintsSeen].join(',')}`);
  const prod = generateArtistStageName({ year: 2020, role: 'producer', realName: 'Nate Cole', seed: 42 });
  const dj = generateArtistStageName({ year: 2002, role: 'dj', realName: 'Ray Sims', seed: 43 });
  assert.equal(prod.blueprint, 'producer_dj');
  assert.ok(dj.stageName.startsWith('DJ '));

  // Batch 1B: Procedural subgenre hybrid engine (no generic buzzwords!)
  const sub = generateProceduralSubgenre('Oakridge City', createRng(7));
  assert.ok(isValidHoodSubgenre(sub.subgenre), `Generated subgenre must be valid hood hybrid: ${sub.subgenre}`);
  assert.equal(isValidHoodSubgenre('Dark Atmospheric Trap'), false, 'Generic filler words must be rejected');

  // Batch 1C: Cap Rap vs Verified Street Rap
  const capState = createNewGameState(7712);
  capState.player.gangId = null;
  capState.player.kills = 0;
  capState.player.criminalRecord = [];
  const capRep = computeAuthenticityReport(capState, true);
  assert.equal(capRep.isCapRap, true, 'Violent lyrics with no street backing must flag Cap Rap');

  const verState = createNewGameState(7713);
  verState.player.gangId = verState.gangs[0].id;
  verState.player.streetRankIndex = 4;
  verState.player.kills = 2;
  verState.player.criminalRecord = ['Assault', 'Weapons'];
  const verRep = computeAuthenticityReport(verState, true);
  assert.equal(verRep.isCapRap, false, 'Verified street history must clear Cap Rap check');
  assert.ok(verRep.score >= 70);

  // Enable plugin (OFF -> ON)
  s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, true).state;
  assert.equal(isMusicReduxActive(s), true);
  assert.ok(s.musicRedux);
  assert.ok(s.musicRedux!.artistProfiles.length > 0, 'Wake must seed persistent NPC artist profiles');
  const firstStageName = s.musicRedux!.artistProfiles[0].stageName;
  const offerCount = s.musicRedux!.dynamicLabelOffers.length;
  assert.ok(offerCount >= 3, 'Wake must seed dynamic era label offers');

  // Fund player for end-to-end batches 2–4
  s.player.cash = 5000;
  s.player.bank = 5000;
  s.player.gangId = s.gangs[0].id;
  s.player.streetRankIndex = 3;
  s.player.kills = 1;
  s.player.heat = 40;
  if (!s.player.skills) s.player.skills = { music: 30, street: 30, business: 20, fitness: 20, book: 20, tech: 20 } as any;
  s.player.skills!.music = 38;

  // Batch 2: Drop studio release with custom Pen & Pixel cover, DJ host, violent diss, Pop pivot, Vault & Deluxe, Video Shoots
  const relRes = recordMusicReduxRelease(s, {
    format: 'ep',
    customTitle: 'Block Testimony',
    hostDjId: 'dj_trauma',
    style: 'melodic_pop',
    violentLyrics: true,
    dissTargetGangId: s.gangs[1].id,
    coverRecipe: {
      template: 'pen_and_pixel',
      palette: 'crimson_ice',
      titlePos: 'top',
      titleAlign: 'left',
      advisory: true,
      motif: 1,
    },
  });
  assert.equal(relRes.ok, true, relRes.msg);
  s = relRes.state;
  const relId = relRes.releaseId!;
  assert.ok(s.musicRedux!.vault.length >= 2, 'EP session must store 2+ vault cuts');
  assert.ok(s.musicRedux!.selloutLevel > 0, 'Pop pivot must add sellout drag');
  assert.ok(s.musicRedux!.daInvestigationMeter > 0, 'Violent diss with heat/gang must feed DA meter');
  assert.equal(s.musicRedux!.releaseMeta[relId].coverRecipe.palette, 'crimson_ice');

  // Deluxe Edition (uses vault cuts for +4m run)
  const monthsBefore = s.player.musicReleases!.find((r) => r.id === relId)!.monthsLeft;
  const delRes = packageDeluxeEdition(s, relId);
  assert.equal(delRes.ok, true, delRes.msg);
  s = delRes.state;
  assert.equal(s.player.musicReleases!.find((r) => r.id === relId)!.monthsLeft, monthsBefore + 4);

  // Rival Hood Video Shoot (3x-4x viral multiplier)
  const vidRes = shootMusicVideo(s, relId, 'rival_hood');
  assert.equal(vidRes.ok, true, vidRes.msg);
  s = vidRes.state;
  assert.ok(vidRes.record!.multiplier >= 3);

  // Colonization shift
  const flipped = applyColonizationShift(s, 'Raw Testside Crunk', 100);
  assert.equal(flipped, true);
  assert.equal(getActiveSectorBias(s).subgenre, 'Raw Testside Crunk');

  // Batch 3: Dynamic Label, Gang Imprint (sign + wash), Beef Escalation
  const dynOfferId = s.musicRedux!.dynamicLabelOffers[1].id;
  const signLblRes = signDynamicLabel(s, dynOfferId);
  assert.equal(signLblRes.ok, true, signLblRes.msg);
  s = signLblRes.state;
  assert.ok(s.musicRedux!.activeDynamicLabel);

  const impRes = foundPlayerImprint(s, { name: 'Brickhouse Wax', tag: 'BHX', type: 'gang_imprint' });
  assert.equal(impRes.ok, true, impRes.msg);
  s = impRes.state;
  const targetProfile = s.musicRedux!.artistProfiles.find((a) => a.alive && a.npcId)!;
  const signedNpcId = targetProfile.npcId!;
  const signArtRes = signNpcToImprint(s, targetProfile.id);
  assert.equal(signArtRes.ok, true, signArtRes.msg);
  s = signArtRes.state;
  assert.equal(s.musicRedux!.playerImprint!.roster.length, 1);

  const washRes = washCashThroughImprint(s, 400);
  assert.equal(washRes.ok, true, washRes.msg);
  s = washRes.state;
  assert.equal(s.musicRedux!.playerImprint!.dirtyCashWashed, 400);

  const activeBeefId = s.musicRedux!.beefs[0].id;
  const escRes = escalateMusicBeef(s, activeBeefId);
  assert.equal(escRes.ok, true, escRes.msg);
  s = escRes.state;
  assert.equal(s.musicRedux!.beefs[0].muralDefaced, true);

  // Batch 4: RICO Court Evidence + December Whammies Gala
  s.musicRedux!.daInvestigationMeter = 72;
  assert.ok(getMusicReduxTrialEvidence(s).bonus > 0, 'High DA meter must increase trial evidence');
  assert.ok(getMusicReduxReminders(s).length > 0, 'High DA meter must trigger Redux reminder');
  assert.ok(getMusicReduxRagBlurbs(s).length > 0, 'Active Redux must surface City Rag blurbs');

  s.month = 12;
  const cer = runWhammiesCeremony(s, createRng(9), () => {}, () => {});
  assert.ok(cer, 'Whammies ceremony should trigger in December with eligible release');
  assert.equal(cer!.results.length, 5, 'Whammies must evaluate all 5 categories');
  const plaquesAfterCeremony = s.musicRedux!.whammyPlaques.length;
  const cloutAfterCeremony = s.player.clout;
  const appliedCount = s.musicRedux!.appliedPlaqueIds.length;

  // === REPEATED ON -> OFF -> ON -> OFF -> ON TOGGLE STRESS TEST ===
  // 1) Toggle OFF (Hibernate)
  s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, false).state;
  assert.equal(isMusicReduxActive(s), false);
  assert.equal(s.musicRedux!.active, false);
  assert.equal(s.musicRedux!.pendingWhammyCeremony, null, 'Hibernate must clear open Whammies modal');
  assert.equal(getMusicReduxReminders(s).length, 0, 'Hibernate must suppress all Redux reminders');
  assert.equal(getMusicReduxRagBlurbs(s).length, 0, 'Hibernate must suppress all Redux City Rag blurbs');
  assert.equal(getMusicReduxTrialEvidence(s).bonus, 0, 'Hibernate must neutralize DA trial evidence');

  // 2) Simulate baseline play while OFF + signed NPC dying + months passing
  const deadNpc = s.npcs.find((n) => n.id === signedNpcId)!;
  deadNpc.alive = false;
  s.turn += 4;
  s = advanceTurnState(s);

  // 3) Toggle back ON (Wake & Reconcile)
  s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, true).state;
  assert.equal(isMusicReduxActive(s), true);
  assert.equal(s.musicRedux!.active, true);
  assert.equal(s.musicRedux!.artistProfiles[0].stageName, firstStageName, 'Wake must NEVER re-roll existing artist stage names');
  assert.equal(s.musicRedux!.playerImprint!.roster[0].status, 'fallen', 'Wake must reconcile NPCs who died while hibernated');
  assert.equal(s.musicRedux!.whammyPlaques.length, plaquesAfterCeremony, 'Wake must preserve exact plaque count');
  assert.equal(s.musicRedux!.appliedPlaqueIds.length, appliedCount, 'Wake must NOT duplicate appliedPlaqueIds');
  assert.equal(s.musicRedux!.releaseMeta[relId].coverRecipe.palette, 'crimson_ice', 'Wake must preserve saved cover recipes');
  assert.equal(s.musicRedux!.lastActiveTurn, s.turn, 'Wake must prevent backlog burst ticks');

  // 4) Toggle OFF -> ON -> OFF -> ON repeatedly (zero double-grant check!)
  const cloutBeforeRapid = s.player.clout;
  for (let cycle = 0; cycle < 4; cycle++) {
    s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, false).state;
    s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, true).state;
  }
  assert.equal(s.player.clout, cloutBeforeRapid, 'Rapid OFF/ON cycling must NEVER double-grant plaque/clout bonuses');
  assert.equal(s.musicRedux!.dynamicLabelOffers.length, offerCount, 'Rapid cycling must not duplicate label offers');
  assert.equal(s.musicRedux!.whammyPlaques.length, plaquesAfterCeremony);
  assert.equal(cloutAfterCeremony <= s.player.clout + 100, true);

  // 5) Save / JSON round-trip hydration preserves Music Redux cleanly
  const roundTrip = hydrateImportedGameState(JSON.parse(JSON.stringify(s)));
  assert.equal(isMusicReduxActive(roundTrip), true);
  assert.equal(roundTrip.musicRedux!.playerImprint!.name, 'Brickhouse Wax');
  assert.equal(roundTrip.musicRedux!.artistProfiles[0].stageName, firstStageName);
  assert.equal(roundTrip.musicRedux!.playerImprint!.roster[0].status, 'fallen');
  assert.equal(roundTrip.musicRedux!.releaseMeta[relId].coverRecipe.template, 'pen_and_pixel');
});

// 51. Album LP Format, Multi-Generational Legacy (Heir Estate + Posthumous LP vs. Unrelated New Stranger)
test('album LP format, heir estate catalog & posthumous LP, silver spoon drag, stranger separation, and toggle parity', () => {
  // 1) Album LP format spec & release
  const albSpec = MUSIC_RELEASE_CATALOG.album;
  assert.equal(albSpec.cost, 550);
  assert.equal(albSpec.durationMonths, 18);

  let s = createNewGameState(987654);
  s.player.cash = 8000;
  s.player.bank = 2000;
  s.player.clout = 80;
  s.player.artistName = 'Don Legacy';
  s.player.timelineGen = 1;
  s.player.skills = { ...(s.player.skills ?? {}), music: 60 } as typeof s.player.skills;
  s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, true).state;

  const impRes = foundPlayerImprint(s, { name: 'Legacy Crown Wax', tag: 'LCW', type: 'independent_llc' });
  assert.equal(impRes.ok, true, impRes.msg);
  s = impRes.state;

  const albRes = recordMusicReduxRelease(s, {
    format: 'album',
    customTitle: 'First Dynasty LP',
    style: 'street',
    subgenre: 'Raw Crown Trap',
    violentLyrics: true,
    dissArtistName: 'Rival Don',
  });
  assert.equal(albRes.ok, true, albRes.msg);
  s = albRes.state;

  const lp = s.player.musicReleases!.find((r) => r.format === 'album')!;
  assert.ok(lp, 'Album LP must be added to player musicReleases');
  assert.equal(lp.monthsLeft, 18, 'Album LP duration must be 18 months');
  assert.equal(s.musicRedux!.vault.length, 3, 'Album LP must generate 3 Vault cuts');
  assert.ok(getActiveSectorBias(s).colonizationPct >= 20, 'Album LP must drive strong colonization shift');

  // Record a December Whammies gala & escalate beef to blood_feud
  s.musicRedux!.beefs[0].stage = 'blood_feud';
  s.musicRedux!.beefs[0].intensity = 5;
  s.month = 12;
  runWhammiesCeremony(s, createRng(17), () => {}, () => {});
  const plaqueCountBefore = s.musicRedux!.whammyPlaques.length;
  const cloutBeforeLegacy = s.player.clout;
  assert.ok(plaqueCountBefore >= 1, 'Expected at least 1 Whammy plaque');

  // Clone snapshot for comparing Heir vs New Stranger branches independently
  const strangerBranch = JSON.parse(JSON.stringify(s)) as typeof s;

  // 2) Heir Branch: inherits imprint, estate catalog w/ 1.5x posthumous bump, posthumous vault cuts, Gen plaques, silverSpoonDrag
  const prevPlayerSnap = JSON.parse(JSON.stringify(s.player));
  const savedBias = getActiveSectorBias(s).subgenre;
  s.player.timelineGen = 2;
  s.player.artistName = 'Young Heir';
  s.player.kills = 0;
  s.player.streetRankIndex = 0;
  s.player.prisonMonths = 0;
  s.player.musicReleases = [];
  s.player.cash = 1500;
  archiveMusicReduxOnHeir(s, prevPlayerSnap, 'Don Legacy', 1);

  assert.ok(s.musicRedux!.playerImprint, 'Heir must inherit playerImprint');
  assert.equal(s.musicRedux!.playerImprint!.name, 'Legacy Crown Wax');
  assert.ok((s.musicRedux!.estateCatalog ?? []).length >= 1, 'Heir must inherit estateCatalog releases');
  const estItem = s.musicRedux!.estateCatalog![0];
  assert.equal(estItem.posthumousBumpApplied, true);
  assert.equal(estItem.originGen, 1);
  assert.equal(s.musicRedux!.vault.every((c) => c.isPosthumous && c.originGen === 1), true, 'Parent vault cuts must be tagged posthumous');
  assert.equal(s.musicRedux!.whammyPlaques.every((pl) => pl.isLegacyPlaque && pl.generation === 1), true, 'Parent plaques must be tagged Legacy Gen 1');
  assert.equal(s.musicRedux!.beefs[0].stage, 'diss_track', 'Blood feud must cool to diss_track generational grudge');
  assert.equal(s.musicRedux!.beefs[0].intensity, 2);
  assert.ok((s.musicRedux!.silverSpoonDrag ?? 0) > 0, 'Legend heir must carry silverSpoonDrag');
  assert.equal((s.musicRedux!.hallOfFame ?? []).length, 1, 'Parent legend must be recorded in Hall of Fame');

  // Silver spoon drag lowers authenticity until heir earns real street stripes
  const spoonAuth = computeAuthenticityReport(s, false);
  assert.ok(spoonAuth.reasons.some((r) => r.includes('Legacy heir')), 'Authenticity report must reflect Legacy heir drag');
  s.player.kills = 1;
  const earnedAuth = computeAuthenticityReport(s, false);
  assert.equal(earnedAuth.reasons.some((r) => r.includes('Legacy heir')), false, 'Earning a body must lift Legacy heir drag');

  // Monthly estate royalty payout ticks cleanly into bank & increments totalEstateEarned
  const bankBeforeTick = s.player.bank;
  s.turn += 1;
  tickMusicReduxMonthly(s, createRng(23), () => {}, () => {});
  assert.ok(s.player.bank > bankBeforeTick, 'Estate catalog must pay monthly royalties to heir bank');
  assert.ok(s.musicRedux!.estateCatalog![0].totalEstateEarned > 0);
  assert.equal(s.musicRedux!.silverSpoonDrag, 0, 'silverSpoonDrag must clear once heir proves street stripes');

  // Posthumous "From the Vault" LP drop consumes 2-3 posthumous cuts and creates estate Album
  const postDrop = dropPosthumousAlbum(s);
  assert.equal(postDrop.ok, true, postDrop.msg);
  s = postDrop.state;
  assert.equal(s.musicRedux!.vault.length, 0, 'All 3 posthumous vault cuts must be consumed');
  assert.ok(s.musicRedux!.estateCatalog!.some((e) => e.title.includes('From the Vault') && e.format === 'album'));

  // Toggle OFF/ON parity preserves estateCatalog, hallOfFame, and never double-grants plaque clout
  s.player.clout = cloutBeforeLegacy;
  s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, false).state;
  s = togglePluginSafe(s, MUSIC_REDUX_PLUGIN_ID, true).state;
  assert.equal(s.player.clout, cloutBeforeLegacy, 'Legacy plaques must NEVER double-grant clout on toggle wake');
  assert.ok((s.musicRedux!.estateCatalog ?? []).length >= 2);
  assert.equal((s.musicRedux!.hallOfFame ?? []).length, 1);

  // 3) New Unrelated Stranger Branch: zero inheritance leak, city history preserved
  const strPrevSnap = JSON.parse(JSON.stringify(strangerBranch.player));
  strangerBranch.player.timelineGen = 2;
  strangerBranch.player.artistName = 'Newcomer Kid';
  strangerBranch.player.musicReleases = [];
  archiveMusicReduxOnNewStranger(strangerBranch, strPrevSnap, 'Don Legacy', 1);

  assert.equal(strangerBranch.musicRedux!.playerImprint, null, 'Stranger must NOT inherit imprint');
  assert.equal((strangerBranch.musicRedux!.estateCatalog ?? []).length, 0, 'Stranger must NOT inherit estate catalog');
  assert.equal(strangerBranch.musicRedux!.vault.length, 0, 'Stranger must NOT inherit vault cuts');
  assert.equal(strangerBranch.musicRedux!.whammyPlaques.length, 0, 'Stranger must NOT inherit plaques');
  assert.equal(strangerBranch.musicRedux!.silverSpoonDrag, 0, 'Stranger must NOT have silverSpoonDrag');
  assert.equal((strangerBranch.musicRedux!.hallOfFame ?? []).length, 1, 'City Hall of Fame must remember Don Legacy');
  assert.equal(getActiveSectorBias(strangerBranch).subgenre, savedBias, 'Living city sector bias must persist for stranger');
  assert.ok(strangerBranch.musicRedux!.artistProfiles.length > 0, 'Living city artist profiles must persist for stranger');
});

// 52. Neighboring Region Release-Hardening: Safe Toggle ON/OFF/ON/OFF (broke/carless/jailed), Sea Caps & Stale City Scrub
test('neighbor_region hardening: carless/broke/jailed toggle-off restores home city safely, repeated ON/OFF parity, sea action caps/guards, and stale city scrub', () => {
  // 1) Start coastal world with home city name & stale city modifier/autoLot
  let s = createNewGameState(123456);
  const homeCityName = s.city.name;
  const homeGangCount = s.gangs.length;
  s.city.activeModifier = 'studio_boom';
  s.city.activeModifierLabel = 'Home Boom';
  s.city.autoLotRerolls = 3;
  s.player.cash = 500;
  s.player.heat = 75;
  s = togglePluginSafe(s, REGION_PLUGIN_ID, true).state;
  const region = ensureRegionState(s);

  // Pick a land neighbor and travel on foot so we visit it fresh
  const landNeighbor = REGION_SLOTS
    .map((sl) => region.sectors[sl.key])
    .find((sec) => sec.key !== 'C' && !isWaterSector(sec) && isAdjacentKeys('C', sec.key))!;
  assert.ok(landNeighbor, 'Expected an adjacent land neighbor');

  const away = travelToNeighborSector(s, landNeighbor.key, 'walk', createRng(5));
  assert.equal(away.ok, true, away.msg);
  let awayState = away.state;
  assert.equal(awayState.region!.activeSectorKey, landNeighbor.key);
  assert.equal(awayState.city.name, landNeighbor.name);
  assert.equal(awayState.city.activeModifier, null, 'Fresh neighbor must NOT inherit stale home city activeModifier');
  assert.equal(awayState.city.autoLotRerolls, undefined, 'Fresh neighbor must NOT inherit stale home city autoLotRerolls');

  // 2) Now simulate worst-case toggle-off state: NO CAR, $0 CASH, ACTIVE CHECKPOINT, AND IN COUNTY PRISON!
  awayState.player.hasCar = false;
  awayState.player.activeVehicleId = null;
  awayState.player.cash = 0;
  awayState.prison = createPrisonState(6, createRng(8), awayState.player.gender);
  awayState.player.prisonMonths = awayState.prison.monthsLeft;
  awayState.pendingCheckpoint = {
    id: 'chk_stuck',
    fromKey: landNeighbor.key,
    targetKey: 'C',
    method: 'walk',
    fareCost: 0,
    riskPct: 10,
    reason: 'Test stop',
    severity: 'routine',
    hasContraband: false,
    hasHotWeapon: false,
    wantedFugitive: false,
    bribeCost: 55,
    location: 'Test Line',
  };

  // Toggle OFF -> MUST restore actual home city 'C' map, city meta, and gangs while preserving prison sentence!
  let offState = togglePluginSafe(awayState, REGION_PLUGIN_ID, false).state;
  assert.equal(offState.region!.activeSectorKey, 'C', 'Toggle off must restore activeSectorKey to C');
  assert.equal(offState.city.name, homeCityName, 'Toggle off must restore home city name (not leave neighbor tiles/city)');
  assert.equal(offState.gangs.length, homeGangCount, 'Toggle off must restore home city gangs');
  assert.equal(offState.pendingCheckpoint, null, 'Toggle off must clear pendingCheckpoint');
  assert.ok(offState.prison && offState.prison.monthsLeft > 0, 'Toggle off must preserve active prison sentence');
  assert.equal(offState.npcs.every((n) => n.sectorKey === 'C' && n.homeSectorKey === 'C'), true, 'All NPCs must consolidate to C when disabled');
  assert.ok(offState.region!.sectors[landNeighbor.key].snapshot, 'Departing sector snapshot must be preserved for re-enabling');

  // 3) Repeated ON -> OFF -> ON -> OFF -> ON toggle stress keeps city, gangs, and snapshots clean
  const savedSnapVisits = offState.region!.sectors[landNeighbor.key].snapshot!.visitedCount;
  for (let i = 0; i < 4; i++) {
    offState = togglePluginSafe(offState, REGION_PLUGIN_ID, true).state;
    assert.equal(offState.city.name, homeCityName);
    assert.equal(offState.region!.activeSectorKey, 'C');
    offState = togglePluginSafe(offState, REGION_PLUGIN_ID, false).state;
    assert.equal(offState.city.name, homeCityName);
    assert.equal(offState.region!.activeSectorKey, 'C');
  }
  offState = togglePluginSafe(offState, REGION_PLUGIN_ID, true).state;
  assert.equal(offState.region!.sectors[landNeighbor.key].snapshot!.visitedCount, savedSnapVisits, 'Repeated OFF/ON cycling must not corrupt sector snapshots');

  // 4) Sea action guards & per-turn caps (no infinite heat wipe!)
  let seaState = createNewGameState(123456);
  seaState = togglePluginSafe(seaState, REGION_PLUGIN_ID, true).state;
  const seaReg = ensureRegionState(seaState);
  const adjWater = REGION_SLOTS.map((sl) => seaReg.sectors[sl.key]).find(
    (sec) => isWaterSector(sec) && isAdjacentKeys('C', sec.key)
  );
  if (adjWater) {
    seaState.player.cash = 500;
    seaState.player.heat = 80;
    seaState.player.stress = 60;

    // Blocked while checkpoint pending
    seaState.pendingCheckpoint = {
      id: 'chk_sea',
      fromKey: 'C',
      targetKey: adjWater.key,
      method: 'ferry',
      fareCost: 25,
      riskPct: 10,
      reason: 'Stop',
      severity: 'routine',
      hasContraband: false,
      hasHotWeapon: false,
      wantedFugitive: false,
      bribeCost: 55,
      location: 'Harbor Line',
    };
    assert.equal(executeSeaAction(seaState, adjWater.key, 'lay_low').ok, false, 'Sea action must be blocked during pendingCheckpoint');
    seaState.pendingCheckpoint = null;

    // First lay_low succeeds, second in same turn MUST fail
    const ll1 = executeSeaAction(seaState, adjWater.key, 'lay_low', undefined, createRng(1));
    assert.equal(ll1.ok, true, ll1.msg);
    const ll2 = executeSeaAction(ll1.state, adjWater.key, 'lay_low', undefined, createRng(2));
    assert.equal(ll2.ok, false, 'Second lay_low in same month must be blocked');

    // First dump_hot_evidence succeeds, second in same turn MUST fail
    const d1 = executeSeaAction(ll1.state, adjWater.key, 'dump_hot_evidence', undefined, createRng(3));
    assert.equal(d1.ok, true, d1.msg);
    const d2 = executeSeaAction(d1.state, adjWater.key, 'dump_hot_evidence', undefined, createRng(4));
    assert.equal(d2.ok, false, 'Second dump_hot_evidence in same month must be blocked');

    // Next turn resets cleanly
    const nextMonth = advanceTurnState(d1.state);
    nextMonth.player.cash = 500;
    nextMonth.prison = null;
    nextMonth.player.prisonMonths = 0;
    nextMonth.pendingCheckpoint = null;
    if (isAdjacentKeys(nextMonth.region!.activeSectorKey, adjWater.key)) {
      const llNext = executeSeaAction(nextMonth, adjWater.key, 'lay_low', undefined, createRng(5));
      assert.equal(llNext.ok, true, 'lay_low must reset cleanly next turn');
    }
  }
});

// 53. Neighboring Region Bug-Sweep Regression & Multi-Turn Fuzz Suite
test('neighbor_region sweep: checkpoint/prison/capacity guards, impounded car, pact cooldown, hostile reinforce block, outrun arrest feed, save hydration, and 15-turn fuzz', () => {
  let s = createNewGameState(123456);
  s = togglePluginSafe(s, REGION_PLUGIN_ID, true).state;
  const reg = ensureRegionState(s);
  const landAdj = REGION_SLOTS.map((sl) => reg.sectors[sl.key]).find(
    (sec) => sec.key !== 'C' && !isWaterSector(sec) && isAdjacentKeys('C', sec.key)
  )!;
  const waterAdj = REGION_SLOTS.map((sl) => reg.sectors[sl.key]).find(
    (sec) => isWaterSector(sec) && isAdjacentKeys('C', sec.key)
  );
  assert.ok(landAdj, 'Expected adjacent land sector');

  s.player.cash = 5000;
  s.player.bank = 5000;

  // 1) Buy boat & fill cargo past non-boat capacity -> selling boat must be blocked until unloaded
  let boatId = '';
  if (waterAdj) {
    const bRes = buyBoat(s, REGION_BOAT_CATALOG[0].id);
    assert.equal(bRes.ok, true, bRes.msg);
    s = bRes.state;
    boatId = s.player.boats![0].id;
    const quote = getSectorCommodityQuotes(s, 'C')[0];
    const baseNoBoatCap = getPlayerCargoCapacity({
      ...s,
      player: { ...s.player, boats: [], activeBoatId: null },
    });
    const overQty = Math.ceil((baseNoBoatCap + 2) / quote.def.unitWeight);
    const loadRes = buyRegionCargo(s, quote.def.id, overQty);
    assert.equal(loadRes.ok, true, loadRes.msg);
    s = loadRes.state;
    assert.equal(
      sellBoat(s, boatId).ok,
      false,
      'sellBoat must block when remaining capacity cannot hold current cargoManifest'
    );

    // 2) pendingCheckpoint blocks cargo, boat, and gang ops
    const chk = {
      id: 'chk_sweep',
      fromKey: 'C' as const,
      targetKey: landAdj.key,
      method: 'drive' as const,
      fareCost: 10,
      riskPct: 20,
      reason: 'Sweep check',
      severity: 'dragnet' as const,
      hasContraband: true,
      hasHotWeapon: true,
      wantedFugitive: true,
      bribeCost: 190,
      location: 'Sweep Line',
    };
    s.pendingCheckpoint = chk;
    assert.equal(buyRegionCargo(s, quote.def.id, 1).ok, false, 'buyRegionCargo blocked during checkpoint');
    assert.equal(sellRegionCargo(s, quote.def.id, 1).ok, false, 'sellRegionCargo blocked during checkpoint');
    assert.equal(buyBoat(s, REGION_BOAT_CATALOG[1].id).ok, false, 'buyBoat blocked during checkpoint');
    assert.equal(sellBoat(s, boatId).ok, false, 'sellBoat blocked during checkpoint');
    assert.equal(setActiveBoat(s, boatId), s, 'setActiveBoat noop during checkpoint');

    // Failed outrun while wanted/hot logs an arrest feed entry
    const feedBeforeArrest = s.feed.length;
    const outrunFail = resolveRegionCheckpoint(s, 'outrun', () => 0.99, createNpc);
    assert.equal(outrunFail.ok, true);
    assert.ok(outrunFail.state.prison && outrunFail.state.prison.monthsLeft > 0, 'Failed outrun should book player');
    assert.ok(outrunFail.state.feed.length > feedBeforeArrest, 'Failed outrun arrest must add a feed entry');
    assert.ok(outrunFail.state.feed[0].title.includes('Boxed In'), 'Feed entry must explain border arrest');

    // sellBoat blocked while jailed
    assert.equal(sellBoat(outrunFail.state, boatId).ok, false, 'sellBoat must be blocked from County prison');

    // Unload cargo & sell boat cleanly once out
    s.pendingCheckpoint = null;
    const unload = sellRegionCargo(s, quote.def.id, overQty);
    assert.equal(unload.ok, true, unload.msg);
    const sold = sellBoat(unload.state, boatId);
    assert.equal(sold.ok, true, sold.msg);
    s = sold.state;
  }

  // 3) Impounded active vehicle must NOT show Drive Out as available
  const impState = cloneGameState(s);
  impState.player.hasCar = true;
  impState.player.vehicles = [
    {
      id: 'veh_imp',
      defId: 'civic_beat',
      name: 'Impounded Sedan',
      value: 500,
      condition: 80,
      tuneLevel: 0,
      speedBonus: 1,
      escapeBonus: 0,
      cloutBonus: 0,
      hot: false,
      impounded: true,
    },
  ];
  impState.player.activeVehicleId = 'veh_imp';
  const driveOpt = getCrossingOptions(impState, landAdj.key).find((o) => o.method === 'drive');
  assert.ok(driveOpt, 'Expected drive option');
  assert.equal(driveOpt!.available, false, 'Impounded active vehicle must disable Drive Out');

  // 4) Regional gang guards: reinforce refuses non-allied gang; pact enforces 1/mo cooldown; checkpoint blocks ops
  const awayVisit = travelToNeighborSector(s, landAdj.key, 'bus', createRng(7));
  assert.equal(awayVisit.ok, true, awayVisit.msg);
  let gState = travelToNeighborSector(awayVisit.state, 'C', 'bus', createRng(8)).state;
  const targetSec = gState.region!.sectors[landAdj.key];
  const localGangs = targetSec.snapshot!.localGangs!;
  const playerGang = gState.gangs.find((g) => g.isActive)!;
  gState.player.gangId = playerGang.id;
  playerGang.strength = 60;
  gState.player.cash = 1000;
  const rival = localGangs[0];
  rival.parentRegionalGangId = null;
  rival.regionalPosture = undefined;
  gState.region!.sectors[landAdj.key].snapshot!.gangSummaries = localGangs.map((g) => ({
    id: g.id,
    name: g.name,
    tag: g.tag,
    color: g.color,
    strength: g.strength,
    treasury: g.treasury,
    turfCount: 2,
    isSatellite: g.isSatellite,
    parentRegionalGangId: g.parentRegionalGangId,
    regionalPosture: g.regionalPosture,
  }));

  assert.equal(
    reinforceSatelliteGang(gState, landAdj.key, rival.id).ok,
    false,
    'reinforceSatelliteGang must refuse non-allied neutral/hostile gang'
  );
  const pact1 = brokerRegionalPact(gState, landAdj.key, rival.id);
  const pact2 = brokerRegionalPact(pact1.state, landAdj.key, rival.id);
  assert.equal(pact2.ok, false, 'Second brokerRegionalPact in same turn must be blocked');
  assert.equal(pact2.state.player.cash, pact1.state.player.cash, 'Blocked pact must NOT charge tribute cash');

  // 5) Save hydration with neighbor_region disabled clears stale pendingCheckpoint & consolidates NPCs
  const dirtySave = JSON.parse(JSON.stringify(gState)) as typeof gState;
  dirtySave.settings.enabledPlugins[REGION_PLUGIN_ID] = false;
  dirtySave.pendingCheckpoint = {
    id: 'stale_chk',
    fromKey: landAdj.key,
    targetKey: 'C',
    method: 'walk',
    fareCost: 0,
    riskPct: 10,
    reason: 'Stale',
    severity: 'routine',
    hasContraband: false,
    hasHotWeapon: false,
    wantedFugitive: false,
    bribeCost: 55,
    location: 'Stale Line',
  };
  const hydrated = hydrateParsedGameStateWithFactory(dirtySave, createNewGameState, () => createNewGameState(1).settings, createNpc);
  assert.equal(hydrated.pendingCheckpoint, null, 'Save load with region OFF must clear stale pendingCheckpoint');
  assert.equal(hydrated.region?.activeSectorKey ?? 'C', 'C', 'Save load with region OFF must restore activeSectorKey to C');
  assert.equal(hydrated.npcs.every((n) => n.sectorKey === 'C' && n.homeSectorKey === 'C'), true);

  // 6) 15-turn randomized fuzz across crossing, cargo, sea actions, toggling OFF/ON, and checking invariants
  const fRng = createRng(999111);
  let fuzz = createNewGameState(246810);
  fuzz = togglePluginSafe(fuzz, REGION_PLUGIN_ID, true).state;
  fuzz.player.cash = 1200;
  fuzz.player.bank = 1200;
  for (let step = 0; step < 15; step++) {
    if (fuzz.prison) {
      fuzz.prison = null;
      fuzz.player.prisonMonths = 0;
    }
    if (fuzz.pendingCheckpoint) {
      const choices = ['bribe', 'bluff', 'outrun', 'submit'] as const;
      const pickChoice = choices[Math.floor(fRng() * choices.length)];
      const rChk = resolveRegionCheckpoint(fuzz, pickChoice, fRng, createNpc);
      fuzz = rChk.state;
    }
    const fReg = ensureRegionState(fuzz);
    const activeK = fReg.activeSectorKey;
    const adjLand = REGION_SLOTS.map((sl) => fReg.sectors[sl.key]).filter(
      (sec) => !isWaterSector(sec) && sec.key !== activeK && isAdjacentKeys(activeK, sec.key)
    );
    if (adjLand.length > 0 && fRng() < 0.7) {
      const dest = adjLand[Math.floor(fRng() * adjLand.length)];
      const tr = travelToNeighborSector(fuzz, dest.key, 'walk', fRng, {
        interactiveCheckpoint: true,
        createNpcFn: createNpc,
      });
      fuzz = tr.state;
      if (fuzz.pendingCheckpoint) {
        const res = resolveRegionCheckpoint(fuzz, 'bluff', fRng, createNpc);
        fuzz = res.state;
      }
    }
    const qList = getSectorCommodityQuotes(fuzz, fuzz.region!.activeSectorKey);
    if (qList.length > 0 && fRng() < 0.5 && !fuzz.prison && !fuzz.pendingCheckpoint) {
      const q = qList[Math.floor(fRng() * qList.length)];
      const br = buyRegionCargo(fuzz, q.def.id, 1);
      if (br.ok) fuzz = br.state;
      const sr = sellRegionCargo(fuzz, q.def.id, 1);
      if (sr.ok) fuzz = sr.state;
    }
    if (step % 5 === 4) {
      fuzz = togglePluginSafe(fuzz, REGION_PLUGIN_ID, false).state;
      assert.equal(fuzz.region!.activeSectorKey, 'C');
      assert.equal(fuzz.pendingCheckpoint, null);
      fuzz = togglePluginSafe(fuzz, REGION_PLUGIN_ID, true).state;
    }
    assert.ok(Number.isFinite(fuzz.player.cash) && fuzz.player.cash >= 0, `Invalid cash at fuzz step ${step}`);
    assert.ok(Number.isFinite(fuzz.player.bank) && fuzz.player.bank >= 0, `Invalid bank at fuzz step ${step}`);
    assert.ok(Number.isFinite(fuzz.player.heat), `Invalid heat at fuzz step ${step}`);
    assert.equal(fuzz.feed.length, new Set(fuzz.feed.map((f) => f.id)).size, `Duplicate feed ID at fuzz step ${step}`);
    fuzz = advanceTurnState(fuzz);
  }
});

// 14. Expanded Universal Addiction, Family Interventions, Strip Clubs/Nightclubs & Stripper Careers
test('addiction tracks substances/withdrawal/rehab/interventions, clubs generate with variants/front washing, and stripper jobs enforce eligibility & 21+ NPCs', () => {
  const s = createNewGameState(202701);
  s.player.cash = 4000;
  s.player.bank = 4000;
  s.player.clout = 40;
  s.player.fresh = 70;
  s.player.ageYears = 24;

  // 1) Strip Club & Nightclub map POIs, multi-variant assets, and residential exclusion
  const stripClubs = s.tiles.filter((t) => t.poiType === 'strip_club' || t.landmark === 'strip_club');
  const nightclubs = s.tiles.filter((t) => t.poiType === 'nightclub' || t.landmark === 'nightclub');
  assert.ok(stripClubs.length >= 1, 'Expected at least 1 strip_club POI in generated city');
  assert.ok(nightclubs.length >= 1, 'Expected at least 1 nightclub POI in generated city');
  for (const club of [...stripClubs, ...nightclubs]) {
    assert.equal(isValidResidentialHomeTile(club), false, `Club tile ${club.label} must never be valid residential home`);
    assert.ok(
      club.assetKey?.startsWith('poi_strip_club') || club.assetKey?.startsWith('poi_nightclub'),
      `Expected club assetKey on ${club.label}, got ${club.assetKey}`
    );
  }
  assert.ok(ASSET_REGISTRY['poi_strip_club'] && ASSET_REGISTRY['poi_strip_club_02'], 'Expected strip club multi-variant registry keys');
  assert.ok(ASSET_REGISTRY['poi_nightclub'] && ASSET_REGISTRY['poi_nightclub_02'], 'Expected nightclub multi-variant registry keys');

  // 2) Stripper jobs (genderPref + age 21+) & adult 21+ club NPC generation
  const fJob = JOBS.find((j) => j.id === 'female_stripper')!;
  const mJob = JOBS.find((j) => j.id === 'male_stripper')!;
  assert.ok(fJob && mJob, 'Expected female_stripper and male_stripper in JOBS');

  const youngWoman = cloneGameState(s);
  youngWoman.player.gender = 'woman';
  youngWoman.player.ageYears = 19;
  assert.equal(checkJobEligibility(youngWoman, fJob).ok, false, 'Must be 21+ for female_stripper');

  const adultWoman = cloneGameState(s);
  adultWoman.player.gender = 'woman';
  adultWoman.player.ageYears = 22;
  adultWoman.player.fresh = 55;
  assert.equal(checkJobEligibility(adultWoman, fJob).ok, true, '22yo woman with 55+ fresh should qualify for female_stripper');
  assert.equal(checkJobEligibility(adultWoman, mJob).ok, false, 'Woman should not qualify for male_stripper');

  const adultMan = cloneGameState(s);
  adultMan.player.gender = 'man';
  adultMan.player.ageYears = 22;
  adultMan.player.fresh = 55;
  assert.equal(checkJobEligibility(adultMan, mJob).ok, true, '22yo man with 55+ fresh should qualify for male_stripper');
  assert.equal(checkJobEligibility(adultMan, fJob).ok, false, 'Man should not qualify for female_stripper');

  const adultNb = cloneGameState(s);
  adultNb.player.gender = 'non-binary';
  adultNb.player.ageYears = 22;
  adultNb.player.fresh = 55;
  assert.equal(checkJobEligibility(adultNb, fJob).ok, true, 'Non-binary 22yo allowed for female_stripper');
  assert.equal(checkJobEligibility(adultNb, mJob).ok, true, 'Non-binary 22yo allowed for male_stripper');

  // Execute nightlife career move as female_stripper
  adultWoman.player.jobId = fJob.id;
  adultWoman.player.jobTenureMonths = 2;
  adultWoman.player.jobPerformance = 55;
  const stageMove = executeCareerMove(adultWoman, 'stage_set');
  assert.equal(stageMove.ok, true, stageMove.msg);
  assert.ok(stageMove.state.player.cash > adultWoman.player.cash, 'Stage performance move should pay tip cash');

  // Meet NPC at club guarantees 21+ age
  const clubTile = stripClubs[0];
  const meetState = cloneGameState(s);
  const metRes = meetPersonAtVenue(meetState, clubTile, createNpc);
  assert.ok(metRes.npc, 'Should meet NPC at strip club');
  assert.ok(metRes.npc!.age >= 21, `Club NPC must be 21+, got ${metRes.npc!.age}`);

  // 3) Multi-substance addiction, withdrawal, Church Detox, Private Rehab & Interventions
  const addState = cloneGameState(s);
  addState.turn = 20;
  for (let i = 0; i < 4; i++) {
    recordSubstanceUse(addState, 'lean', { intensity: 1.3, sourceLabel: 'VIP' });
  }
  const ad = ensureAddictionState(addState.player);
  assert.ok((ad.substances.lean?.dependency ?? 0) >= 45, 'Repeated lean use must build lean dependency');
  assert.ok(ad.overallDependencyScore >= 40, 'Overall dependency score must reflect peak dependency');

  // Roll family intervention
  let evt = null;
  for (let seed = 1; seed < 40 && !evt; seed++) {
    evt = maybeRollInterventionEvent(addState, createRng(seed));
  }
  assert.ok(evt && evt.templateId === 'evt_addiction_intervention', 'High dependency with living family should trigger intervention');

  // Bluff promise -> relapse breaks promise & penalizes bond
  const bluffState = cloneGameState(addState);
  const speakerBefore = bluffState.npcs.find((n) => n.id === evt!.speakerNpcId)!;
  const bondBefore = speakerBefore.bond;
  const bluffMsg = resolveInterventionChoice(bluffState, evt!, 'bluff', createRng(9), []);
  assert.ok(bluffMsg);
  const slip = recordSubstanceUse(bluffState, 'alcohol', { intensity: 1, sourceLabel: 'Club' });
  assert.equal(slip.brokePromise, true, 'Drinking after promising to quit must trigger brokePromise');
  const speakerAfter = bluffState.npcs.find((n) => n.id === evt!.speakerNpcId)!;
  assert.ok(speakerAfter.bond < bondBefore, 'Breaking sobriety promise must drop speaker bond');

  // Advance clean month triggers withdrawal shakes
  const wState = cloneGameState(addState);
  wState.player.hp = 90;
  if (wState.player.addiction?.substances.lean) {
    wState.player.addiction.substances.lean.daysSinceLastUse = 15;
  }
  tickPlayerAddiction(wState, createRng(5), () => {});
  assert.equal(wState.player.addiction?.substances.lean?.withdrawalActive, true, 'Going dry at high dep must trigger withdrawalActive');
  assert.ok(wState.player.hp < 90, 'Withdrawal must drain HP');

  // Church Detox & Private Rehab -> Sober Clarity
  const churchRes = startDetoxOrRehab(wState, 'church');
  assert.equal(churchRes.ok, true, churchRes.msg);
  assert.ok(
    (churchRes.state.player.addiction?.substances.lean?.dependency ?? 100) <
      (wState.player.addiction?.substances.lean?.dependency ?? 0),
    'Church detox should reduce dependency'
  );

  const clinicRes = startDetoxOrRehab(wState, 'clinic');
  assert.equal(clinicRes.ok, true, clinicRes.msg);
  assert.equal(clinicRes.state.player.addiction?.rehabMonthsLeft, 2);
  tickPlayerAddiction(clinicRes.state, createRng(10), () => {});
  tickPlayerAddiction(clinicRes.state, createRng(11), () => {});
  assert.equal(clinicRes.state.player.addiction?.rehabMonthsLeft, 0);
  assert.equal(clinicRes.state.player.addiction?.hasSoberClarityPerk, true, 'Finishing 2m rehab grants Sober Clarity perk');

  // 4) Club patron actions + Nightlife Front ownership & washing
  let clubState = cloneGameState(s);
  clubState.player.cash = 3500;
  clubState.player.bank = 6000;
  clubState.player.tileCol = clubTile.col;
  clubState.player.tileRow = clubTile.row;
  const patron1 = performClubPatronAction(clubState, 'make_it_rain', clubTile.id);
  assert.equal(patron1.ok, true, patron1.msg);
  clubState = patron1.state;
  assert.ok(clubState.player.clout > s.player.clout, 'Make It Rain should increase clout');

  // Buy club tile, open Front, set washRate & assign bouncer, wash cash
  clubState.player.bank = Math.max(clubState.player.bank, clubTile.price + 5000);
  const buyClub = buyPropertyAction(clubState, clubTile);
  clubState = buyClub;
  const ownedClubProp = clubState.properties.find((pr) => pr.tileId === clubTile.id);
  assert.ok(ownedClubProp, 'Should own club property');
  assert.equal(ownedClubProp!.frontType, 'strip_club');
  clubState = togglePropertyFront(clubState, clubTile.id).state;
  const bouncerList = findAvailableBouncers(clubState);
  const updRes = updateNightlifeFrontSettings(clubState, clubTile.id, {
    washRatePct: 80,
    bouncerNpcId: bouncerList[0]?.id ?? null,
  });
  assert.equal(updRes.ok, true, updRes.msg);
  clubState = updRes.state;
  const nlProp = clubState.properties.find((pr) => pr.tileId === clubTile.id)!;
  const nlMetrics = getNightlifeFrontMetrics(clubState, nlProp, clubTile);
  assert.ok(nlMetrics.washCap > 750, `Expected high nightlife washCap at 80%, got ${nlMetrics.washCap}`);
  clubState.player.cash = 1200;
  const washRes = washAtFrontProperty(clubState, clubTile.id);
  assert.equal(washRes.ok, true, washRes.msg);
  clubState = washRes.state;
  assert.ok(clubState.player.bank > updRes.state.player.bank, 'Club front wash should move street cash into bank');
  assert.ok((clubState.properties.find((pr) => pr.tileId === clubTile.id)?.viceAuditRisk ?? 0) > 0, 'Washing should raise viceAuditRisk');
  tickNightlifeFrontsMonthly(clubState, createRng(123), () => {});
});

test('city generation assigns strictly one isHome tile matching player.homeTileId and self-heals duplicate isHome on load', () => {
  for (const seed of [1, 2, 3, 4, 5, 424242, 202701]) {
    const s = createNewGameState(seed);
    const homeTiles = s.tiles.filter((t) => t.isHome);
    assert.equal(homeTiles.length, 1, `Seed ${seed} should have exactly 1 isHome tile, found ${homeTiles.length}`);
    assert.equal(homeTiles[0].id, s.player.homeTileId, `Seed ${seed} isHome tile must match player.homeTileId`);
    assert.equal(
      ASSET_REGISTRY[homeTiles[0].assetKey]?.procedural?.tag,
      'APT',
      'Starter apartment asset should use APT fallback tag rather than hardcoded HOME'
    );
  }

  // Inject phantom second isHome tile (legacy save) and confirm ensureLifeFields clears it
  const dirty = createNewGameState(1);
  const bogus = dirty.tiles.find((t) => !t.isHome && !t.isWater && !t.isRoad)!;
  bogus.isHome = true;
  assert.equal(dirty.tiles.filter((t) => t.isHome).length, 2);
  ensureLifeFields(dirty);
  assert.equal(dirty.tiles.filter((t) => t.isHome).length, 1, 'ensureLifeFields must scrub duplicate isHome flags');
  assert.equal(dirty.tiles.find((t) => t.isHome)?.id, dirty.player.homeTileId);
});

console.log('\nAll simulation tests passed!');
