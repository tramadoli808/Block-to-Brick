import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Briefcase,
  Building2,
  Car,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Dices,
  Dna,
  Dumbbell,
  Flame,
  Footprints,
  Gavel,
  Heart,
  Landmark,
  Map as MapIcon,
  MapPin,
  Newspaper,
  Plus,
  RotateCcw,
  Scissors,
  ScrollText,
  Settings,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  User,
  UserPlus,
  Users,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { AchievementToastStack, type AchievementToastItem } from './components/AchievementToastStack';
import { ArmorySubTab, AssetsSubTab } from './components/ArmoryAssetsSubTabs';
import { CityTabPanel } from './components/CityTabPanel';
import { BorderCheckpointSheet, RegionCrossingSheet } from './components/RegionOverlay';
import { GangCustomizerPanel } from './components/GangCustomizerPanel';
import { IsoCityCanvas } from './components/IsoCityCanvas';
import { PixelStatIcon, getDynamicStatColors } from './components/PixelStatIcons';
import { OverlaysAndModals, type ConfirmDefectGangState, type NpcOutcomePopup } from './components/OverlaysAndModals';
import { PixelPortrait, resolvePortraitTraits } from './components/PixelPortrait';
import { PWAInstallButton, OfflineIndicator } from './components/PWAControls';
import { ensureTrackedNpcStats, getNpcStatusSummary, isTrackedNpc } from './game/npcStats';
import { RadioMiniBar } from './components/RadioMiniBar';
import { SelfGangTab } from './components/SelfGangTab';
import { SelfLifeTab } from './components/SelfLifeTab';
import type { SettingsModalTab } from './components/SettingsModal';
import { SplashScreen } from './components/SplashScreen';
import { SpotlightTutorial } from './components/SpotlightTutorial';
import { TypewriterText } from './components/TypewriterText';

const CityRagModal = lazy(() => import('./components/CityRagModal').then((m) => ({ default: m.CityRagModal })));
const DeathScreen = lazy(() => import('./components/DeathScreen').then((m) => ({ default: m.DeathScreen })));
const InterviewModal = lazy(() => import('./components/InterviewModal').then((m) => ({ default: m.InterviewModal })));
const IsoPrisonCanvas = lazy(() => import('./components/IsoPrisonCanvas').then((m) => ({ default: m.IsoPrisonCanvas })));
const PrisonConsole = lazy(() => import('./components/PrisonConsole').then((m) => ({ default: m.PrisonConsole })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })));
const TrophyDrawer = lazy(() => import('./components/TrophyDrawer').then((m) => ({ default: m.TrophyDrawer })));
import { ambientAudio } from './game/ambientAudio';
import { playSfx } from './game/audio';
import { DEFAULT_RADIO_SETTINGS, radioEngine } from './game/radioEngine';
import { applyCustomCityLabelsToState } from './game/cityGenerator';
import { getNpcParentIds, playerEntityId, resolveEntityName } from './game/lineage';
import {
  type CustomPacksBundle,
  buildPaletteFromColors,
  gangsToTemplates,
  getEffectiveCityNamePresets,
  hydrateTemplatesToGangs,
  loadCustomPacks,
  saveCustomPacks,
} from './game/customPacks';
import { customHairsForGender, loadCustomFacialHairs } from './game/customHairs';
import { getCustomOutfitLabel, loadCustomOutfits } from './game/customOutfits';
import {
  BROW_STYLE_OPTIONS,
  CITY_NAME_PRESETS,
  EYE_COLOR_OPTIONS,
  EYE_EXPR_OPTIONS,
  FACIAL_HAIRS,
  FEMALE_HAIR_STYLES,
  GANG_ACCESSORIES,
  GENDERS,
  MOUTH_EXPR_OPTIONS,
  getHairSwatchBackground,
  DRUG_TIER_CATALOG,
  HAIR_COLORS,
  hairPoolForGender,
  HERITAGE_META,
  INITIATION_LABELS,
  JOBS,
  MALE_HAIR_STYLES,
  MUSIC_RELEASE_CATALOG,
  MUSCLE_META,
  ORIGINS,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  SKIN_TONES,
  STORAGE_KEY,
  STREET_RANKS,
  UNISEX_HAIR_STYLES,
  VEHICLE_CATALOG,
  WEAPON_CATALOG,
  ZONE_META,
} from './game/data';
import {
  bodyActionState,
  buyAndTakeSteroids,
  computeBodyFrame,
  computeStrength,
  createInjury,
  defaultBodyState,
  frameLabel,
  generateStreetEncounter,
  getGearRiskLevel,
  getPerceptionBonus,
  introduceThroughNpc,
  MAX_GYM_SETS_PER_TURN,
  meetPersonAtVenue,
  resolveStreetEncounterState,
  STEROID_SOURCE_SPEC,
  trainMuscleState,
  triggerStreetEncounterState,
} from './game/bodyAndEncounters';
import {
  exportGangPoliticsJson,
  foundPlayerGang,
  getGangPoliticsSummary,
  getSetTransferRelation,
  type FoundGangOptions,
} from './game/gangPolitics';
import {
  advanceTurnState,
  attemptJoinGang,
  buyVehicle,
  buyWeapon,
  clamp,
  computeStreetPath,
  continueAsHeir,
  createNewGameState,
  createNpc,
  createRng,
  damageActiveVehicle,
  damageCarryWeapon,
  executeLifeActivity,
  executePodInmateAction,
  executePrisonAction,
  executeRelationshipAction,
  firstNameForGender,
  formatDate,
  formatPersonName,
  generateHeritage,
  generateInitialNpcs,
  getCarryWeapon,
  getDisplayRank,
  getDistrict,
  getFallbackHomeTileId,
  getKarmaPrice,
  getPoiTile,
  getRelationshipActionRule,
  keepHeadDownSkip,
  loadSavedGame,
  nameFromHeritage,
  playGambling,
  pronouns,
  reclaimImpound,
  replateVehicle,
  chopVehicle,
  scrubOpenCrimes,
  recordDeath,
  RELATIONSHIP_ACTIONS,
  reloadWeapon,
  borrowWeaponFromNpc,
  canShareWeaponWithNpc,
  retrieveWeaponFromNpc,
  repairVehicle,
  repairWeapon,
  resolveCourtTrial,
  resolveEventChoiceState,
  sameTimelineNewRun,
  saveGameNow,
  sellVehicle,
  sellWeapon,
  setCarryWeapon,
  stepDownFromGang,
  togglePropertyFront,
  tuneVehicle,
  getVehicleTuneCost,
  uid,
  CATACLYSMS_PLUGIN_ID,
  CRISIS_META,
  clearCataclysmIfDisabled,
  clearCityCrisis,
  getChaosScore,
  brokerRegionalPact,
  launchRegionalBorderRaid,
  reinforceSatelliteGang,
  triggerManualCrisis,
  ACHIEVEMENT_CATALOG,
  applyLifetimePerksToPlayer,
  evaluateAchievements,
  getEffectivePropertyPrice,
  getMealActionCost,
  loadLifetimeProfile,
  saveLifetimeProfile,
  syncStatsFromStateTransition,
  type AchievementCategory,
  type AchievementDefinition,
  type LifetimeProfile,
} from './game/engine';
import { logAssetManifestToConsole } from './game/assetRegistry';
import type { LifeActivityId, PodInmateActionId, PrisonActionId } from './game/engine';
import {
  dropRacket,
  ensureGangRoster,
  establishRacket,
  isClaimableOpenTile,
  isRacketEligibleTile,
  meetNewGangMember,
  runGangOperation,
  squeezeRacket,
  type GangOpId,
} from './game/gangOps';
import {
  checkJobEligibility,
  enrollProgram,
  expungeRecord,
  getResidentialLeaseQuote,
  launderCash,
  practiceSkill,
  quashFugitiveWarrant,
  rentResidentialProperty,
  sellProperty,
  setHousingOption,
  takeOrPayLoan,
  treatCondition,
} from './game/lifeSim';
import { computeReminders, isPluginActive, runTransitPlugins } from './game/plugins';
import {
  buyBoat,
  buyRegionCargo,
  consolidateRegionOnDisable,
  ensureRegionState,
  executeSeaAction,
  getActiveBoat,
  getActiveRegionExits,
  getActiveSectorKey,
  getBorderExitForTile,
  getCrossingOptions,
  getNpcSectorKey,
  getPlayerCargoCapacity,
  getPlayerCargoUsed,
  getSectorDisplayName,
  REGION_COMMODITIES,
  isAdjacentKeys,
  isNpcInActiveSector,
  isRecordInActiveSector,
  isWaterSector,
  moveNpcToSector,
  REGION_PLUGIN_ID,
  REGION_SLOTS,
  resolveRegionCheckpoint,
  sellBoat,
  sellRegionCargo,
  setActiveBoat,
  travelToNeighborSector,
  type CheckpointChoice,
} from './game/region';
import {
  bankTransferAction,
  barberCutAction,
  barPourAction,
  buyPropertyAction,
  dnaTestAction,
  dyeHairAction,
  gasStationAction,
  laborShiftAction,
  liquorScratchAction,
  moveHomeAction,
  pickupBallAction,
  resolveAmbushAction,
  stashCoolHeatAction,
  stripMallAction,
  taxCornerAction,
  toggleTattooAction,
  upgradePropertyAction,
} from './game/uiActions';
import {
  buyDrugWholesale,
  flipDrugStash,
  getDrugWholesalePrice,
  getRehabCost,
  getSpiralLabel,
  getTotalStashUnits,
  recordMusicRelease,
  resolveNpcSpiralAction,
  runStreetCypher,
  useFromDrugStash,
} from './game/hoodCulture';
import {
  claimBlockLead,
  estimateRouteRisk,
  generateMonthlyLeads,
  getActiveSectorKind,
  getFrontWashCap,
  getSaturationLabel,
  getSectorSaturation,
  getSectorUnlockInfo,
  isPlayerAtTile,
  signCityLabelDeal,
  washAtFrontProperty,
} from './game/presenceAndLeads';
import { setPlayerFocusSlot } from './game/focusSlots';
import {
  type InterviewSession,
  answerInterviewQuestion,
  getJobCooldownMonths,
  getJobRegionStatus,
  getJobTenureBonus,
  getJobTier,
  getJobWorkMode,
  quitCurrentJob,
  startJobInterview,
} from './game/interviews';
import { canUseTurnAction, getTurnActionCount, recordTurnAction } from './game/utils';
import type {
  BrowStyle,
  CityCrisisKind,
  DrugTierId,
  EducationLevel,
  FocusHabitId,
  RegionCommodityId,
  RegionCrossingMethod,
  RegionSeaAction,
  RegionSectorKey,
  EyeExpression,
  FacialHair,
  FeedCategory,
  FeedSubTab,
  GameSettings,
  GameState,
  Gang,
  GangAccessory,
  GeographyMode,
  GangId,
  Gender,
  HairStyle,
  HealthConditionId,
  HeritageMixEntry,
  IrisToneId,
  MonthlyLead,
  MouthExpression,
  MusicReleaseFormat,
  MuscleGroup,
  Npc,
  NpcGroup,
  OriginType,
  OutfitStyle,
  PendingAmbush,
  RelationshipActionId,
  SelfSubTab,
  SkillKey,
  StatDelta,
  TabId,
  Tile,
} from './game/types';

function deltaClass(tone: StatDelta['tone']): string {
  switch (tone) {
    case 'pos':
      return 'text-[#4fb477]';
    case 'neg':
    case 'heat':
      return 'text-[#d96363]';
    case 'purple':
      return 'text-[#a385e0]';
    case 'gold':
      return 'text-[#d6a754]';
    case 'blue':
      return 'text-[#6fa2d4]';
    case 'bone':
      return 'text-[#d8d4c8]';
    default:
      return 'text-[#9896a3]';
  }
}

const Meter: React.FC<{
  label: string;
  value: number;
  max?: number;
  color: string;
  icon: React.ReactNode;
  flash?: boolean;
}> = ({ label, value, max = 100, color, icon, flash = false }) => {
  const pct = clamp((value / max) * 100, 0, 100);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-center justify-between gap-1 text-[9px] leading-none sm:text-[10px]">
        <span className={`inline-flex items-center gap-1 truncate ${flash ? 'text-[#ff5967]' : 'text-[#9896a3]'}`}>
          {icon}
          <span className="hidden sm:inline">{label}</span>
        </span>
        <span className={`tabular-nums ${flash ? 'font-semibold text-[#ff5967] animate-pulse' : 'text-[#ecebe4]'}`}>
          {Math.round(value)}
        </span>
      </div>
      <div className="h-2 w-full border border-[#262632] bg-[#0e0e13]">
        <div
          className={`h-full transition-[width,background-color] duration-200 ${flash ? 'animate-pulse' : ''}`}
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};

export default function App() {
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [splashClosing, setSplashClosing] = useState<boolean>(false);
  const [devMode, setDevMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('btb_dev_mode_v1') === '1';
    } catch {
      return false;
    }
  });
  const handleToggleDevMode = useCallback((): boolean => {
    const next = !devMode;
    setDevMode(next);
    try {
      if (next) localStorage.setItem('btb_dev_mode_v1', '1');
      else localStorage.removeItem('btb_dev_mode_v1');
    } catch {
      // Ignore storage errors
    }
    return next;
  }, [devMode]);
  const [state, setState] = useState<GameState>(() => loadSavedGame());
  const [hasSavedRun, setHasSavedRun] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(STORAGE_KEY)) && Boolean(state.player.hasStarted);
    } catch {
      return false;
    }
  });

  // Setup draft customization state
  const [setupCityName, setSetupCityName] = useState(() => state.city.name);
  const [setupName, setSetupName] = useState(() => state.player.name);
  const [setupGender, setSetupGender] = useState<Gender>(state.player.gender ?? 'man');
  const [setupEarrings, setSetupEarrings] = useState<boolean>(state.player.earrings ?? false);
  const [setupGoldChain, setSetupGoldChain] = useState<boolean>(state.player.goldChain ?? false);
  const [setupGlasses, setSetupGlasses] = useState<boolean>(Boolean(state.player.glasses));
  const [setupHairColor, setSetupHairColor] = useState<string>(state.player.hairColor ?? '#141213');
  const [setupHairDyed, setSetupHairDyed] = useState<boolean>(Boolean(state.player.hairDyed));
  const [setupTattoo, setSetupTattoo] = useState<boolean>(Boolean(state.player.tattoo));
  const [setupOutfit, setSetupOutfit] = useState<OutfitStyle>(state.player.outfitStyle ?? 'tee');
  const [setupShirtColor, setSetupShirtColor] = useState<string>(state.player.shirtColor || '#2a2d34');
  const [setupGangAccessory, setSetupGangAccessory] = useState<GangAccessory>(state.player.gangAccessory ?? 'none');
  const [setupEyeColor, setSetupEyeColor] = useState<IrisToneId | undefined>(state.player.eyeColor);
  const [setupEyeExpr, setSetupEyeExpr] = useState<EyeExpression | undefined>(state.player.eyeExpr);
  const [setupBrowStyle, setSetupBrowStyle] = useState<BrowStyle | undefined>(state.player.browStyle);
  const [setupMouthExpr, setSetupMouthExpr] = useState<MouthExpression | undefined>(state.player.mouthExpr);
  const [setupOrigin, setSetupOrigin] = useState<OriginType>(state.player.origin);
  const [setupStartGang, setSetupStartGang] = useState<GangId | null>(null);
  const [setupHair, setSetupHair] = useState<HairStyle>(state.player.hairStyle);
  const [setupFacial, setSetupFacial] = useState<FacialHair>(state.player.facialHair);
  const [setupSkin, setSetupSkin] = useState<string>(state.player.skinTone);
  const [setupYear, setSetupYear] = useState<string>(() => String(state.timeline_year));
  const [setupGeoMode, setSetupGeoMode] = useState<GeographyMode>(state.city.geographyMode ?? 'auto');
  const [trainTriggerNonce, setTrainTriggerNonce] = useState(0);
  const [setupGangs, setSetupGangs] = useState<Gang[]>(() => state.gangs.map((g) => ({ ...g })));
  const [showGangEditor, setShowGangEditor] = useState(false);
  const [setupTab, setSetupTab] = useState<'face' | 'style' | 'identity'>('face');

  // Navigation & local UI overlays
  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [feedSubTab, setFeedSubTab] = useState<FeedSubTab>('life');
  const [selfSubTab, setSelfSubTab] = useState<SelfSubTab>('profile');
  const [gearSection, setGearSection] = useState<'armory' | 'assets'>('armory');
  const [selectedTileId, setSelectedTileId] = useState<string | null>(() => state.player.homeTileId || getFallbackHomeTileId(state));
  const [mobileTileExpanded, setMobileTileExpanded] = useState(false);
  const [mobileLandmarksOpen, setMobileLandmarksOpen] = useState(false);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<'all' | FeedCategory>('all');
  const [feedScope, setFeedScope] = useState<'all' | 'city'>('all');
  const [peopleFilter, setPeopleFilter] = useState<'all' | NpcGroup | 'prison'>('all');
  const [peopleCloseness, setPeopleCloseness] = useState<'all' | 'close' | 'not_close'>('all');
  const [peopleLocationFilter, setPeopleLocationFilter] = useState<'all' | 'here'>('all');
  const [dossierMoveDest, setDossierMoveDest] = useState<RegionSectorKey>('E');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsModalTab>('general');
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [ragOpen, setRagOpen] = useState(false);
  const [ragSeenTurn, setRagSeenTurn] = useState(-1);
  const [showTerritories, setShowTerritories] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ col: number; row: number; nonce: number } | null>(null);
  const [selectedRegionKey, setSelectedRegionKey] = useState<RegionSectorKey | null>(null);
  const [regionFade, setRegionFade] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDanger, setConfirmDanger] = useState<{ npcId: string; action: RelationshipActionId; label: string } | null>(null);
  const [confirmDefectGang, setConfirmDefectGang] = useState<ConfirmDefectGangState | null>(null);
  const [npcOutcome, setNpcOutcome] = useState<NpcOutcomePopup | null>(null);
  const [interviewSession, setInterviewSession] = useState<InterviewSession | null>(null);
  const [jobFilter, setJobFilter] = useState<'all' | 'eligible' | 'locked'>('all');
  const [wager, setWager] = useState<number>(25);
  const [actionCategory, setActionCategory] = useState<'all' | 'pulse' | 'hustles' | 'underworld' | 'crisis'>('all');
  const [studioFormat, setStudioFormat] = useState<MusicReleaseFormat>('single');
  const [studioTitle, setStudioTitle] = useState<string>('');
  const [studioFeature, setStudioFeature] = useState<boolean>(false);
  const [studioDissGangId, setStudioDissGangId] = useState<string>('');

  const [lifetimeProfile, setLifetimeProfile] = useState<LifetimeProfile>(() => loadLifetimeProfile());
  const [trophyDrawerOpen, setTrophyDrawerOpen] = useState(false);
  const [trophyCategory, setTrophyCategory] = useState<AchievementCategory | 'all'>('all');
  const [unseenAchievements, setUnseenAchievements] = useState(0);
  const [achievementToasts, setAchievementToasts] = useState<AchievementToastItem[]>([]);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialStepIndex, setTutorialStepIndex] = useState(0);

  const transitTimerRef = useRef<number | null>(null);
  const regionFadeTimersRef = useRef<number[]>([]);
  const saveTimerRef = useRef<number | null>(null);
  const saveDirtyRef = useRef<boolean>(false);
  const prevStateForAchRef = useRef<GameState | null>(null);
  const stateRef = useRef<GameState>(state);
  stateRef.current = state;

  const flushAutoSave = useCallback((target?: GameState) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const st = target ?? stateRef.current;
    try {
      const toSave: GameState = { ...st, lastSavedAt: st.lastSavedAt ?? new Date().toISOString() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      saveDirtyRef.current = false;
    } catch {
      // ignore quota errors
    }
  }, []);

  // Debounced auto-save to avoid synchronous JSON serialization stalls on every mobile tap
  useEffect(() => {
    if (showSplash) return;
    saveDirtyRef.current = true;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      flushAutoSave(stateRef.current);
    }, 450);
  }, [state, showSplash, flushAutoSave]);

  const showSplashRef = useRef<boolean>(showSplash);
  showSplashRef.current = showSplash;
  const wipeNewCityRef = useRef<() => void>(() => {});
  const lifetimeProfileRef = useRef<LifetimeProfile>(lifetimeProfile);
  lifetimeProfileRef.current = lifetimeProfile;
  const profileSaveTimerRef = useRef<number | null>(null);
  const profileDirtyRef = useRef<boolean>(false);

  const flushProfileSave = useCallback((target?: LifetimeProfile) => {
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = null;
    }
    const prof = target ?? lifetimeProfileRef.current;
    saveLifetimeProfile(prof);
    profileDirtyRef.current = false;
  }, []);

  // Always flush pending save & lifetime profile when app backgrounds, page hides, or unmounts
  useEffect(() => {
    const flushIfDirty = () => {
      if (saveDirtyRef.current && !showSplashRef.current) flushAutoSave(stateRef.current);
      if (profileDirtyRef.current) flushProfileSave(lifetimeProfileRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushIfDirty();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushIfDirty);
    window.addEventListener('beforeunload', flushIfDirty);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushIfDirty);
      window.removeEventListener('beforeunload', flushIfDirty);
      flushIfDirty();
    };
  }, [flushAutoSave, flushProfileSave]);

  // Sync lifetime stats & evaluate achievements only when relevant state slices change
  useEffect(() => {
    if (showSplash) return;
    const prev = prevStateForAchRef.current;
    prevStateForAchRef.current = state;
    if (!state.player.hasStarted) return;

    if (
      prev &&
      prev.player === state.player &&
      prev.properties === state.properties &&
      prev.npcs === state.npcs &&
      prev.prison === state.prison &&
      prev.monthlyLeads === state.monthlyLeads &&
      prev.rackets === state.rackets &&
      prev.region === state.region &&
      prev.turn === state.turn &&
      prev.turnActions === state.turnActions &&
      prev.feed[0]?.id === state.feed[0]?.id &&
      prev.settings.enabledPlugins === state.settings.enabledPlugins
    ) {
      return;
    }

    const currProfile = lifetimeProfileRef.current;
    const synced = syncStatsFromStateTransition(prev, state, currProfile);
    const { profile: nextProfile, newlyUnlocked } = evaluateAchievements(state, synced);
    const statsChanged = synced !== currProfile;
    const unlockedChanged = nextProfile !== synced;

    if (!statsChanged && !unlockedChanged) return;

    lifetimeProfileRef.current = nextProfile;
    setLifetimeProfile(nextProfile);

    if (unlockedChanged) {
      // Unlocks persist immediately so players never lose a trophy
      flushProfileSave(nextProfile);
      setUnseenAchievements((c) => c + newlyUnlocked.length);
      setAchievementToasts((prevToasts) => [
        ...prevToasts,
        ...newlyUnlocked.map((achievement) => ({
          instanceId: uid('ach_toast'),
          achievement,
        })),
      ]);
      playSfx('milestone', stateRef.current.settings.muted);
    } else {
      profileDirtyRef.current = true;
      if (profileSaveTimerRef.current !== null) window.clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = window.setTimeout(() => {
        flushProfileSave(lifetimeProfileRef.current);
      }, 600);
    }
  }, [state, showSplash, flushProfileSave]);

  // Auto-open spotlight tutorial on first run once player steps into the city
  useEffect(() => {
    if (
      !showSplash &&
      state.player.hasStarted &&
      !state.player.dead &&
      lifetimeProfile.tutorialStatus === 'pending' &&
      !tutorialOpen
    ) {
      setTutorialStepIndex(0);
      setTutorialOpen(true);
    }
  }, [showSplash, state.player.hasStarted, state.player.dead, lifetimeProfile.tutorialStatus, tutorialOpen]);

  // Dismiss toast after brief delay
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Dismiss NPC outcome card on Escape or Enter
  useEffect(() => {
    if (!npcOutcome) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setNpcOutcome(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [npcOutcome]);

  // Auto-dismiss milestone banners slowly
  useEffect(() => {
    if (state.banners.length === 0) return;
    const t = window.setTimeout(() => {
      setState((prev) => ({ ...prev, banners: prev.banners.slice(0, -1) }));
    }, 4500);
    return () => window.clearTimeout(t);
  }, [state.banners]);

  useEffect(() => {
    return () => {
      if (transitTimerRef.current !== null) window.clearTimeout(transitTimerRef.current);
      for (const id of regionFadeTimersRef.current) window.clearTimeout(id);
      regionFadeTimersRef.current = [];
    };
  }, []);

  // Ensure existing saves with a gang have a populated crew roster synced into People
  useEffect(() => {
    if (selfSubTab !== 'gang' || !state.player.gangId) return;
    const livingCrew = state.npcs.filter((n) => n.alive && n.gangId === state.player.gangId).length;
    if (livingCrew < 6) {
      setState((prev) => ensureGangRoster(prev, createNpc, 6));
    }
  }, [selfSubTab, state.player.gangId, state.npcs.length]);

  const headingFont = state.settings.fontStyle === 'pixel_mono' ? 'font-pixel' : 'font-semibold tracking-tight';
  const compact = state.settings.uiDensity === 'compact';

  const currentTile = useMemo(
    () => state.tiles.find((t) => t.col === state.player.tileCol && t.row === state.player.tileRow) ?? null,
    [state.tiles, state.player.tileCol, state.player.tileRow]
  );
  const selectedTile = useMemo(
    () => state.tiles.find((t) => t.id === selectedTileId) ?? null,
    [state.tiles, selectedTileId]
  );
  const selectedNpc = useMemo(
    () => state.npcs.find((n) => n.id === selectedNpcId) ?? null,
    [state.npcs, selectedNpcId]
  );
  const playerGang = useMemo(
    () => (state.player.gangId ? state.gangs.find((g) => g.id === state.player.gangId) ?? null : null),
    [state.gangs, state.player.gangId]
  );
  const playerJob = useMemo(
    () => (state.player.jobId ? JOBS.find((j) => j.id === state.player.jobId) ?? null : null),
    [state.player.jobId]
  );
  const carryWeapon = useMemo(() => getCarryWeapon(state), [state]);
  const activeVehicle = useMemo(
    () =>
      state.player.activeVehicleId
        ? state.player.vehicles.find((v) => v.id === state.player.activeVehicleId && !v.impounded) ?? null
        : null,
    [state.player.vehicles, state.player.activeVehicleId]
  );
  const reminders = useMemo(() => computeReminders(state), [state]);
  const totalMonthlyRent = useMemo(
    () =>
      state.properties.reduce((sum, prop) => {
        const recMod = state.city.activeModifier === 'recession' ? 0.88 : 1;
        const bizRentMod = 1 + Math.min(0.45, (state.player.skills?.business ?? 0) * 0.0045);
        const mult = prop.upgradeLevel === 0 ? 1 : prop.upgradeLevel === 1 ? 1.3 : prop.upgradeLevel === 2 ? 1.65 : 2.1;
        return sum + Math.round(prop.rent * mult * recMod * bizRentMod);
      }, 0),
    [state.properties, state.city.activeModifier, state.player.skills?.business]
  );
  const displayRank = useMemo(() => getDisplayRank(state), [state]);

  const stopTransit = useCallback(() => {
    if (transitTimerRef.current !== null) {
      window.clearTimeout(transitTimerRef.current);
      transitTimerRef.current = null;
    }
    setIsMoving(false);
  }, []);

  const jumpToTile = useCallback((col: number, row: number) => {
    setActiveTab('map');
    setSelectedTileId(`${col},${row}`);
    setFocusRequest({ col, row, nonce: Date.now() });
  }, []);

  const openSettingsModal = useCallback((tab: SettingsModalTab = 'general') => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  }, []);

  const handleApplyCityPools = useCallback((rollCityName: boolean) => {
    const updated = applyCustomCityLabelsToState(stateRef.current, rollCityName);
    setState(updated);
    if (rollCityName) setSetupCityName(updated.city.name);
    setToast(rollCityName ? `City renamed to ${updated.city.name}.` : 'Updated city & street labels.');
  }, []);

  const handleSyncCustomGangs = useCallback((panelGangs: Gang[]) => {
    const hydrated = panelGangs.map((g) => ({
      ...g,
      palette: buildPaletteFromColors(g.color, g.palette?.tagStyle ?? 'solid', g.palette?.accent),
    }));
    setSetupGangs(hydrated);
    setState((prev) => {
      const byId = new Map(hydrated.map((g) => [g.id, g]));
      const nextGangs = prev.gangs.map((existing) => {
        const match = byId.get(existing.id);
        if (!match) return existing;
        return {
          ...existing,
          name: match.name,
          tag: match.tag,
          vibe: match.vibe,
          color: match.color,
          pattern: match.pattern,
          initiationType: match.initiationType,
          aggression: match.aggression,
          leaderName: match.leaderName || existing.leaderName,
          palette: match.palette,
        };
      });
      return { ...prev, gangs: nextGangs };
    });
    setToast('Synced custom crew styles to city.');
  }, []);

  const handleCustomPacksChanged = useCallback((bundle: CustomPacksBundle) => {
    if (!stateRef.current.player.hasStarted && bundle.customGangs && bundle.customGangs.length > 0) {
      const rng = createRng(stateRef.current.city.seed + 511);
      const nextGangs = hydrateTemplatesToGangs(bundle.customGangs, rng, () =>
        nameFromHeritage(generateHeritage(rng), rng, rng() < 0.78 ? 'man' : 'woman').name
      );
      setSetupGangs(nextGangs);
    }
  }, []);

  /* ---------------- SETUP START ---------------- */

  const spawnNewLife = (cfg: {
    baseState: GameState;
    cleanCity: string;
    cleanYear: number;
    cleanName: string;
    gender: Gender;
    origin: OriginType;
    heritage: HeritageMixEntry[];
    skinTone: string;
    hairStyle: HairStyle;
    hairColor: string;
    hairDyed: boolean;
    facialHair: FacialHair;
    earrings: boolean;
    goldChain: boolean;
    glasses: boolean;
    tattoo: boolean;
    outfitStyle: OutfitStyle;
    shirtColor: string;
    gangAccessory: GangAccessory;
    eyeColor?: IrisToneId;
    eyeExpr?: EyeExpression;
    browStyle?: BrowStyle;
    mouthExpr?: MouthExpression;
    startGang: GangId | null;
    gangs: Gang[];
    rng: () => number;
  }) => {
    const originDef = ORIGINS.find((o) => o.id === cfg.origin) ?? ORIGINS[0];
    const nameParts = cfg.cleanName.split(/\s+/);
    const playerSurname = nameParts.length >= 2 ? nameParts[nameParts.length - 1] : undefined;
    const homeId = cfg.baseState.player.homeTileId || getFallbackHomeTileId(cfg.baseState);
    const homeTile = cfg.baseState.tiles.find((t) => t.id === homeId) ?? cfg.baseState.tiles[0];
    const npcs = generateInitialNpcs(cfg.origin, cfg.gangs, cfg.rng, playerSurname, cfg.baseState.tiles, homeId);
    const startGang = originDef.allowsStartCrew && cfg.gangs.some((g) => g.id === cfg.startGang) ? cfg.startGang : null;
    const startGangDef = startGang ? cfg.gangs.find((g) => g.id === startGang) : null;
    const validHairs = hairPoolForGender(cfg.gender);
    const safeHair: HairStyle =
      cfg.hairStyle.startsWith('custom_') || validHairs.includes(cfg.hairStyle)
        ? cfg.hairStyle
        : validHairs[0];
    const safeFacial: FacialHair = cfg.gender === 'man' ? cfg.facialHair : 'none';

    const perkedPlayer = applyLifetimePerksToPlayer(
      {
        ...cfg.baseState.player,
        name: cfg.cleanName,
        nickname: undefined,
        gender: cfg.gender,
        earrings: cfg.earrings,
        goldChain: cfg.goldChain,
        glasses: cfg.glasses,
        origin: cfg.origin,
        heritage: cfg.heritage,
        heritageRevealed: cfg.origin !== 'adopted/foster',
        dnaTestDone: false,
        skinTone: cfg.skinTone,
        hairStyle: safeHair,
        hairColor: cfg.hairColor,
        hairDyed: cfg.hairDyed,
        tattoo: cfg.tattoo,
        outfitStyle: cfg.outfitStyle,
        shirtColor: cfg.shirtColor,
        gangAccessory: cfg.gangAccessory,
        eyeColor: cfg.eyeColor,
        eyeExpr: cfg.eyeExpr,
        browStyle: cfg.browStyle,
        mouthExpr: cfg.mouthExpr,
        facialHair: safeFacial,
        karma: 0,
        body: defaultBodyState(),
        injuries: [],
        gangId: startGang,
        activeInitiation: null,
        streetRankIndex: startGang ? 1 : 0,
        cash: originDef.cash,
        bank: originDef.bank,
        peakCash: originDef.cash + originDef.bank,
        hp: originDef.hp,
        maxHp: 100,
        clout: originDef.clout + (startGang ? 14 : 0),
        heat: startGang ? 16 : 6,
        stress: originDef.stress,
        fresh: 82,
        tileCol: homeTile?.col ?? 1,
        tileRow: homeTile?.row ?? 1,
        homeTileId: homeId,
        hasStarted: true,
        dead: false,
      },
      lifetimeProfile
    );

    playSfx('milestone', state.settings.muted);
    setState(() => ({
      ...cfg.baseState,
      timeline_year: cfg.cleanYear,
      city: { ...cfg.baseState.city, name: cfg.cleanCity },
      gangs: cfg.gangs,
      npcs,
      newsWire: cfg.baseState.newsWire.map((n) => ({ ...n, year: cfg.cleanYear })),
      player: perkedPlayer,
      pendingEncounter: null,
      feed: [
        {
          id: uid('f'),
          turn: 1,
          month: cfg.baseState.month,
          year: cfg.cleanYear,
          category: 'milestone',
          title: `Day One in ${cfg.cleanCity} (${cfg.cleanYear})`,
          location: homeTile?.label ?? 'Home Block',
          body: `${cfg.cleanName} (${cfg.gender}) stepped out the front door at ${homeTile?.label ?? 'home'} (${originDef.label}).${startGangDef ? ` Already tied in with ${startGangDef.name} as a Runner.` : ' Unaffiliated and charting a path block by block.'}`,
          quote:
            cfg.origin === 'adopted/foster'
              ? 'Never really knew where my roots came from—clinic does ancestry tests.'
              : 'Keep your bread clean or keep your head down.',
          deltas: [
            { label: `+$${originDef.cash} cash`, tone: 'pos' },
            ...(originDef.bank > 0 ? [{ label: `+$${originDef.bank} bank`, tone: 'blue' as const }] : []),
            ...(startGangDef ? [{ label: startGangDef.tag, tone: 'purple' as const }] : []),
          ],
        },
      ],
      banners: [{ id: uid('bn'), title: cfg.cleanCity, detail: `${cfg.cleanName} · ${originDef.label}`, tone: 'bone' }],
      lastSavedAt: new Date().toISOString(),
    }));
    setActiveTab('map');
    setShowTerritories(false);
    setSelectedTileId(homeId);
    setFocusRequest({ col: homeTile?.col ?? 1, row: homeTile?.row ?? 1, nonce: Date.now() });
  };

  const handleStartNewLife = () => {
    const cityPresets = getEffectiveCityNamePresets();
    const cleanCity = setupCityName.trim() || cityPresets[0] || CITY_NAME_PRESETS[0];
    const cleanName = setupName.trim() || 'Devon Brooks';
    const parsedYear = parseInt(setupYear.trim(), 10);
    const cleanYear = Number.isFinite(parsedYear) ? clamp(parsedYear, 1920, 2100) : state.timeline_year;
    const rng = createRng(state.city.seed + 313);
    const heritage = generateHeritage(rng);
    const gangs: Gang[] = setupGangs.map((g) => ({
      ...g,
      palette:
        g.palette?.primary === g.color
          ? g.palette
          : buildPaletteFromColors(g.color, g.palette?.tagStyle ?? 'solid', g.palette?.accent),
    }));
    const currentIds = state.gangs.map((g) => g.id).join('|');
    const nextIds = gangs.map((g) => g.id).join('|');
    const needsGeoRebuild = (state.city.geographyMode ?? 'auto') !== setupGeoMode;
    const baseState =
      currentIds !== nextIds || needsGeoRebuild
        ? createNewGameState(state.city.seed, cleanCity, gangs, cleanYear, setupGeoMode)
        : state;

    spawnNewLife({
      baseState,
      cleanCity,
      cleanYear,
      cleanName,
      gender: setupGender,
      origin: setupOrigin,
      heritage,
      skinTone: setupSkin,
      hairStyle: setupHair,
      hairColor: setupHairColor,
      hairDyed: setupHairDyed,
      facialHair: setupFacial,
      earrings: setupEarrings,
      goldChain: setupGoldChain,
      glasses: setupGlasses,
      tattoo: setupTattoo,
      outfitStyle: setupOutfit,
      shirtColor: setupShirtColor,
      gangAccessory: setupGangAccessory,
      eyeColor: setupEyeColor,
      eyeExpr: setupEyeExpr,
      browStyle: setupBrowStyle,
      mouthExpr: setupMouthExpr,
      startGang: setupStartGang,
      gangs,
      rng,
    });
  };

  const handleSurpriseMe = () => {
    const freshSeed = Math.floor(100000 + Math.random() * 899999);
    const rng = createRng(freshSeed + Date.now() % 9973);
    const freshWorld = createNewGameState(freshSeed, undefined, undefined, undefined, setupGeoMode);

    const gRoll = rng();
    const gender: Gender = gRoll < 0.46 ? 'man' : gRoll < 0.92 ? 'woman' : 'non-binary';
    const heritage = generateHeritage(rng);
    const look = nameFromHeritage(heritage, rng, gender);

    const validHairs = hairPoolForGender(gender);
    const hairStyle = validHairs[Math.floor(rng() * validHairs.length)] ?? validHairs[0];

    const naturalColors = HAIR_COLORS.filter((c) => !c.dyed);
    const dyedColors = HAIR_COLORS.filter((c) => c.dyed);
    const isDyed = rng() < 0.16 && dyedColors.length > 0;
    const leadCode = heritage[0]?.code ?? 'blk_us';
    const darkNaturals = naturalColors.filter((c) => c.id === 'jet' || c.id === 'soft_black' || c.id === 'espresso' || c.id === 'dark_brown');
    const hairChoice = isDyed
      ? dyedColors[Math.floor(rng() * dyedColors.length)]
      : leadCode !== 'wht_us' && darkNaturals.length > 0 && rng() < 0.78
        ? darkNaturals[Math.floor(rng() * darkNaturals.length)]
        : naturalColors[Math.floor(rng() * naturalColors.length)] ?? HAIR_COLORS[0];

    const nonNoneFacials = FACIAL_HAIRS.filter((f) => f !== 'none');
    const facialHair: FacialHair =
      gender === 'man' && nonNoneFacials.length > 0 && rng() < 0.52
        ? nonNoneFacials[Math.floor(rng() * nonNoneFacials.length)]
        : 'none';

    const earrings = rng() < (gender === 'woman' ? 0.5 : 0.24);
    const goldChain = rng() < 0.28;
    const glasses = rng() < 0.16;
    const tattoo = rng() < 0.25;
    const outfitStyle = OUTFIT_STYLES[Math.floor(rng() * OUTFIT_STYLES.length)]?.id ?? 'tee';
    const shirtColor = OUTFIT_COLORS[Math.floor(rng() * OUTFIT_COLORS.length)]?.hex ?? '#2a2d34';
    const gangAccessory = GANG_ACCESSORIES[Math.floor(rng() * GANG_ACCESSORIES.length)]?.id ?? 'none';
    const eyeColor = EYE_COLOR_OPTIONS[Math.floor(rng() * EYE_COLOR_OPTIONS.length)]?.id;
    const eyeExpr = EYE_EXPR_OPTIONS[Math.floor(rng() * EYE_EXPR_OPTIONS.length)]?.id;
    const browStyle = BROW_STYLE_OPTIONS[Math.floor(rng() * BROW_STYLE_OPTIONS.length)]?.id;
    const mouthExpr = MOUTH_EXPR_OPTIONS[Math.floor(rng() * MOUTH_EXPR_OPTIONS.length)]?.id;

    const originDef = ORIGINS[Math.floor(rng() * ORIGINS.length)] ?? ORIGINS[0];
    const startGang =
      originDef.allowsStartCrew && freshWorld.gangs.length > 0 && rng() < 0.45
        ? freshWorld.gangs[Math.floor(rng() * freshWorld.gangs.length)].id
        : null;

    setSetupCityName(freshWorld.city.name);
    setSetupYear(String(freshWorld.timeline_year));
    setSetupName(look.name);
    setSetupGender(gender);
    setSetupSkin(look.skinTone);
    setSetupHair(hairStyle);
    setSetupHairColor(hairChoice.hex);
    setSetupHairDyed(hairChoice.dyed);
    setSetupFacial(facialHair);
    setSetupEarrings(earrings);
    setSetupGoldChain(goldChain);
    setSetupGlasses(glasses);
    setSetupTattoo(tattoo);
    setSetupOutfit(outfitStyle);
    setSetupShirtColor(shirtColor);
    setSetupGangAccessory(gangAccessory);
    setSetupEyeColor(eyeColor);
    setSetupEyeExpr(eyeExpr);
    setSetupBrowStyle(browStyle);
    setSetupMouthExpr(mouthExpr);
    setSetupOrigin(originDef.id);
    setSetupStartGang(startGang);
    setSetupGangs(freshWorld.gangs.map((g) => ({ ...g })));

    spawnNewLife({
      baseState: freshWorld,
      cleanCity: freshWorld.city.name,
      cleanYear: freshWorld.timeline_year,
      cleanName: look.name,
      gender,
      origin: originDef.id,
      heritage,
      skinTone: look.skinTone,
      hairStyle,
      hairColor: hairChoice.hex,
      hairDyed: hairChoice.dyed,
      facialHair,
      earrings,
      goldChain,
      glasses,
      tattoo,
      outfitStyle,
      shirtColor,
      gangAccessory,
      eyeColor,
      eyeExpr,
      browStyle,
      mouthExpr,
      startGang,
      gangs: freshWorld.gangs,
      rng,
    });
  };

  const handleWipeNewCity = () => {
    stopTransit();
    const fresh = createNewGameState(undefined, undefined, undefined, undefined, setupGeoMode);
    const freshHome = fresh.player.homeTileId || getFallbackHomeTileId(fresh);
    const freshTile = fresh.tiles.find((t) => t.id === freshHome);
    setState(fresh);
    setShowTerritories(false);
    setSetupCityName(fresh.city.name);
    setSetupName(fresh.player.name);
    setSetupGender(fresh.player.gender);
    setSetupEarrings(fresh.player.earrings);
    setSetupGoldChain(Boolean(fresh.player.goldChain));
    setSetupGlasses(Boolean(fresh.player.glasses));
    setSetupHairColor(fresh.player.hairColor ?? '#141213');
    setSetupHairDyed(Boolean(fresh.player.hairDyed));
    setSetupTattoo(Boolean(fresh.player.tattoo));
    setSetupOutfit(fresh.player.outfitStyle ?? 'tee');
    setSetupShirtColor(fresh.player.shirtColor || '#2a2d34');
    setSetupGangAccessory(fresh.player.gangAccessory ?? 'none');
    setSetupEyeColor(fresh.player.eyeColor);
    setSetupEyeExpr(fresh.player.eyeExpr);
    setSetupBrowStyle(fresh.player.browStyle);
    setSetupMouthExpr(fresh.player.mouthExpr);
    setSetupOrigin(fresh.player.origin);
    setSetupStartGang(null);
    setSetupHair(fresh.player.hairStyle);
    setSetupFacial(fresh.player.facialHair);
    setSetupSkin(fresh.player.skinTone);
    setSetupYear(String(fresh.timeline_year));
    setSetupGangs(fresh.gangs.map((g) => ({ ...g })));
    setSelectedTileId(freshHome);
    if (freshTile) setFocusRequest({ col: freshTile.col, row: freshTile.row, nonce: Date.now() });
    setSelectedNpcId(null);
    setActiveTab('map');
    playSfx('click', state.settings.muted);
  };

  /* ---------------- STREET TRAVEL + TRANSIT AMBUSH ---------------- */

  const walkAlongPath = useCallback((path: Array<{ col: number; row: number }>) => {
    if (path.length === 0) {
      setIsMoving(false);
      return;
    }
    setIsMoving(true);

    const step = (remaining: Array<{ col: number; row: number }>) => {
      if (remaining.length === 0) {
        setIsMoving(false);
        transitTimerRef.current = null;
        return;
      }
      const curr = stateRef.current;
      if (curr.player.dead || curr.pendingAmbush || curr.prison || curr.pendingTrial) {
        setIsMoving(false);
        transitTimerRef.current = null;
        return;
      }

      const [nextPos, ...rest] = remaining;
      const nextTile = curr.tiles.find((t) => t.col === nextPos.col && t.row === nextPos.row);
      const prevCol = curr.player.tileCol;
      const prevRow = curr.player.tileRow;

      let ambush: PendingAmbush | null = null;
      if (nextTile) {
        const rng = createRng(curr.city.seed + curr.turn * 97 + nextPos.col * 17 + nextPos.row * 31 + Math.floor(Math.random() * 9999));
        const hit = runTransitPlugins(
          { state: curr, rng, addFeed: () => {}, addBanner: () => {} },
          nextTile
        );
        if (hit) ambush = { ...hit, remainingPath: rest, prevCol, prevRow };
      }

      setState((prev) => {
        if (ambush) {
          return {
            ...prev,
            player: { ...prev.player, tileCol: nextPos.col, tileRow: nextPos.row, lastAmbushTurn: prev.turn },
            pendingAmbush: ambush,
            feed: [
              {
                id: uid('f'),
                turn: prev.turn,
                month: prev.month,
                year: prev.timeline_year,
                category: 'conflict' as FeedCategory,
                title: `Boxed In by ${ambush.gangName}`,
                location: ambush.location,
                body: `${ambush.attackerName} stepped off the stoop and cut across your lane. ${ambush.reason}`,
                quote: 'Hold up. Where you heading through our block like you own it?',
                speakerName: ambush.attackerName,
                speakerId: ambush.attackerNpcId,
                deltas: [{ label: 'ambush', tone: 'neg' as StatDelta['tone'] }],
              },
              ...prev.feed,
            ].slice(0, 120),
          };
        }
        return { ...prev, player: { ...prev.player, tileCol: nextPos.col, tileRow: nextPos.row } };
      });

      setSelectedTileId(`${nextPos.col},${nextPos.row}`);

      if (ambush) {
        playSfx('ambush', curr.settings.muted);
        setIsMoving(false);
        transitTimerRef.current = null;
        return;
      }

      playSfx('click', curr.settings.muted);
      if (rest.length === 0) {
        setIsMoving(false);
        transitTimerRef.current = null;
        if (!curr.pendingEncounter && !curr.pendingEvent && Math.random() < 0.24) {
          const enc = generateStreetEncounter(
            curr,
            nextTile?.label ?? 'Sidewalk',
            () => Math.random(),
            createNpc
          );
          if (enc) {
            setState((prev) =>
              prev.pendingEncounter ||
              prev.pendingAmbush ||
              prev.pendingTrial ||
              prev.pendingEvent ||
              prev.prison ||
              prev.player.dead
                ? prev
                : { ...prev, pendingEncounter: enc }
            );
            playSfx('click', curr.settings.muted);
            return;
          }
        }
        setToast(`Arrived · ${nextTile?.label ?? ''}`);
      } else {
        const activeVeh = curr.player.vehicles.find((v) => v.id === curr.player.activeVehicleId && !v.impounded);
        const vehSpeed = activeVeh?.speedBonus ?? 0;
        const delay = activeVeh || curr.player.hasCar ? Math.max(75, 130 - vehSpeed * 18) : 190;
        transitTimerRef.current = window.setTimeout(() => step(rest), delay);
      }
    };

    transitTimerRef.current = window.setTimeout(() => step(path), 110);
  }, []);

  const handleTravelTo = (tile: Tile) => {
    if (state.prison) {
      setToast('Locked in county — open Pod Console in Self.');
      return;
    }
    if (state.pendingTrial) {
      setToast('Resolve your court trial first.');
      return;
    }
    if (state.pendingAmbush || state.player.dead) return;
    if (!tile.isWalkable) {
      setToast('Waterway — cross via a bridge or pick walkable land.');
      return;
    }
    if (tile.col === state.player.tileCol && tile.row === state.player.tileRow) {
      setToast('Already on this block.');
      return;
    }
    stopTransit();
    const path = computeStreetPath(state.tiles, state.player.tileCol, state.player.tileRow, tile.col, tile.row);
    if (path.length === 0) {
      setToast('No walkable route to that tile.');
      return;
    }
    walkAlongPath(path);
  };

  /* ---------------- MID-TRANSIT AMBUSH (WEAPON + VEHICLE INTEGRATED) ---------------- */

  const resolveAmbush = (choice: 'fight' | 'dump' | 'flee' | 'backup' | 'talk') => {
    const a = state.pendingAmbush;
    if (!a) return;
    const res = resolveAmbushAction(state, choice);
    setState(res.state);

    playSfx(choice === 'fight' ? 'hit' : 'click', state.settings.muted);
    if (res.resumePath.length > 0 && res.state.player.hp > 0 && !res.state.player.dead) {
      if (transitTimerRef.current !== null) window.clearTimeout(transitTimerRef.current);
      transitTimerRef.current = window.setTimeout(() => {
        transitTimerRef.current = null;
        walkAlongPath(res.resumePath);
      }, 160);
    }
  };

  /* ---------------- CHOICE EVENT POP-UP ---------------- */

  const resolveEventChoice = (choiceId: string) => {
    const evt = state.pendingEvent;
    if (!evt) return;

    playSfx('click', state.settings.muted);
    setState((prev) => resolveEventChoiceState(prev, choiceId));
  };

  /* ---------------- PROPERTY, LANDMARK & SELF ACTIONS ---------------- */

  const handleBuyProperty = (tile: Tile) => {
    if (state.prison) return setToast('Locked in county.');
    const totalFunds = state.player.cash + state.player.bank;
    if (tile.owner === 'player' || tile.price <= 0 || tile.isRoad || tile.isWater || !tile.isWalkable) return;
    const { finalPrice } = getEffectivePropertyPrice(tile.price, state.player.nextPropDiscountPct ?? 0);
    if (totalFunds < finalPrice) {
      setToast(`Need $${finalPrice - totalFunds} more total funds.`);
      return;
    }
    playSfx('coin', state.settings.muted);
    setState((prev) => buyPropertyAction(prev, tile, { requirePresence: true }));
  };

  const handleUpgradeProperty = (tileId: string, sectorKey?: RegionSectorKey) => {
    if (state.prison) return setToast('Locked in county.');
    const targetKey = sectorKey ?? getActiveSectorKey(state);
    const prop =
      state.properties.find((p) => p.tileId === tileId && (p.sectorKey ?? 'C') === targetKey) ??
      state.properties.find((p) => p.tileId === tileId && isRecordInActiveSector(state, p.sectorKey)) ??
      state.properties.find((p) => p.tileId === tileId);
    if (!prop || prop.upgradeLevel >= 3) return;
    const cost = (prop.upgradeLevel + 1) * 180;
    if (state.player.cash + state.player.bank < cost) {
      setToast(`Upgrade costs $${cost}.`);
      return;
    }
    playSfx('milestone', state.settings.muted);
    setState((prev) => upgradePropertyAction(prev, tileId, cost, prop.sectorKey ?? targetKey));
  };

  const handleToggleFront = (tileId: string, sectorKey?: RegionSectorKey) => {
    const res = togglePropertyFront(state, tileId, sectorKey);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleSellProperty = (tileId: string, sectorKey?: RegionSectorKey) => {
    const res = sellProperty(state, tileId, sectorKey);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleRentTile = (tile: Tile) => {
    const res = rentResidentialProperty(state, tile.id);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleSetHousing = (
    mode: 'street' | 'shelter' | 'car' | 'motel' | 'couch_surf',
    hostNpcId?: string
  ) => {
    const res = setHousingOption(state, mode, hostNpcId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleSetFocusSlot = (slotIndex: number, habitId: FocusHabitId | null) => {
    setState((prev) => setPlayerFocusSlot(prev, slotIndex, habitId));
    playSfx(habitId ? 'milestone' : 'click', state.settings.muted);
    setToast(habitId ? 'Focus slot updated.' : 'Focus slot cleared (streak decays slowly).');
  };

  const handleLaunderCash = (amount: number, atLaundromatTile = false) => {
    const res = launderCash(state, amount, atLaundromatTile);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleTuneVehicle = (vehicleId: string, requirePresence = false) => {
    const res = tuneVehicle(state, vehicleId, requirePresence ? { requirePresence: true } : undefined);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleReclaimImpound = (vehicleId: string) => {
    const res = reclaimImpound(state, vehicleId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleMoveHome = (tile: Tile) => {
    if (state.prison) return setToast('Locked in county.');
    if (tile.owner !== 'player') return;
    playSfx('milestone', state.settings.muted);
    setState((prev) => moveHomeAction(prev, tile));
  };

  const handleDnaTest = () => {
    if (state.prison) return setToast('Locked in county.');
    if (state.player.dnaTestDone) {
      setToast('DNA report already unlocked.');
      return;
    }
    const cost = 160;
    if (state.player.cash + state.player.bank < cost) {
      setToast(`DNA Test costs $${cost}.`);
      return;
    }
    playSfx('milestone', state.settings.muted);
    setState((prev) => dnaTestAction(prev, cost, createNpc));
  };

  const handleBarberCut = (style: HairStyle, facial?: FacialHair, toggleEarrings?: boolean, toggleGoldChain?: boolean) => {
    if (state.prison) return setToast('No barbershop access in county.');
    const cost = 25;
    if (state.player.cash < cost) {
      setToast('Need $25 street cash.');
      return;
    }
    playSfx('cut', state.settings.muted);
    setState((prev) => barberCutAction(prev, cost, style, facial, toggleEarrings, toggleGoldChain));
  };

  const handleDyeHair = (hex: string, dyed: boolean) => {
    if (state.prison) return setToast('No dye kits inside county.');
    const cost = 35;
    if (state.player.cash < cost) {
      setToast('Need $35 street cash.');
      return;
    }
    const label = HAIR_COLORS.find((c) => c.hex === hex)?.label ?? 'Custom';
    playSfx('cut', state.settings.muted);
    setState((prev) => dyeHairAction(prev, cost, hex, dyed));
    setToast(`Hair dyed ${label}!`);
  };

  const handleSetOutfit = (style: OutfitStyle) => {
    setState((prev) => ({ ...prev, player: { ...prev.player, outfitStyle: style } }));
  };

  const handleSetShirtColor = (hex: string) => {
    setState((prev) => ({ ...prev, player: { ...prev.player, shirtColor: hex } }));
  };

  const handleSetGangAccessory = (acc: GangAccessory) => {
    setState((prev) => ({ ...prev, player: { ...prev.player, gangAccessory: acc } }));
  };

  const handleToggleTattoo = () => {
    if (state.prison) return setToast('No tattoo parlor access in county.');
    const removing = Boolean(state.player.tattoo);
    const cost = removing ? 90 : 55;
    if (state.player.cash < cost) {
      setToast(`Need $${cost} street cash.`);
      return;
    }
    playSfx('hit', state.settings.muted);
    setState((prev) => toggleTattooAction(prev, removing, cost));
  };

  const handleTrainMuscle = (muscle: MuscleGroup, intensity: 'cali' | 'form' | 'heavy' | 'ego') => {
    const res = trainMuscleState(state, muscle, intensity);
    const injuredNow = (res.state.player.injuries?.length ?? 0) > (state.player.injuries?.length ?? 0);
    setState(res.state);
    setToast(res.msg);
    playSfx(injuredNow ? 'hit' : res.state !== state ? 'milestone' : 'click', state.settings.muted);
  };

  const handleBodyAction = (
    action: 'protein' | 'creatine' | 'meal_prep' | 'rest' | 'rehab_clinic' | 'rehab_pt' | 'cardio_bag' | 'quick_meal'
  ) => {
    const res = bodyActionState(state, action);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleSteroidDeal = (source: 'locker' | 'plug') => {
    const res = buyAndTakeSteroids(state, source);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.outcome === 'er' || res.outcome === 'fatal' ? 'hit' : res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleTriggerEncounter = () => {
    if (state.prison) {
      setToast('Locked in county.');
      return;
    }
    if (state.pendingEncounter) return;
    if (!canUseTurnAction(state, 'encounter:walk', 1)) {
      setToast('Already walked the block this month.');
      return;
    }
    const loc = currentTile?.label ?? 'East Elm Avenue';
    const updated = triggerStreetEncounterState(state, loc, () => Math.random(), createNpc);
    if (updated === state || !updated.pendingEncounter) {
      setToast('Block is quiet right now.');
      return;
    }
    setState(updated);
    playSfx('ambush', state.settings.muted);
  };

  const handleResolveEncounter = (choiceId: string) => {
    const updated = resolveStreetEncounterState(state, choiceId, createNpc);
    setState(updated);
    playSfx('click', state.settings.muted);
  };

  const handleMeetAtTile = (tile: Tile | null) => {
    if (state.prison) {
      setToast('Locked in county.');
      return;
    }
    const res = meetPersonAtVenue(state, tile, createNpc);
    if (!res.npc) {
      setToast('Already met someone this month.');
      return;
    }
    setState(res.state);
    setToast(`Met ${res.npc.name} (${res.npc.role})`);
    playSfx('milestone', state.settings.muted);
  };

  const handleBankTransfer = (mode: 'deposit' | 'withdraw', amount: number) => {
    if (state.prison) return setToast('No bank counter access inside county.');
    if (amount <= 0) return;
    playSfx('coin', state.settings.muted);
    setState((prev) => bankTransferAction(prev, mode, amount));
  };

  const handleTaxCorner = (tile: Tile) => {
    if (state.prison) return setToast('Locked in county.');
    if (!tile.gangId) return;
    const g = state.gangs.find((x) => x.id === tile.gangId);
    if (!g) return;
    const isOwn = state.player.gangId === tile.gangId;
    const updated = taxCornerAction(state, tile, isOwn, g.name);
    if (updated === state) {
      setToast('Corner limit reached this month (max 2/mo).');
      return;
    }
    setState(updated);
    playSfx(isOwn ? 'coin' : 'hit', state.settings.muted);
  };

  const handleAttemptJoinGang = (gangId: GangId) => {
    const res = attemptJoinGang(state, gangId);
    if (res.needsConfirm) {
      const oldGang = state.player.gangId ? state.gangs.find((g) => g.id === state.player.gangId) : undefined;
      const targetGang = state.gangs.find((g) => g.id === gangId);
      if (oldGang && targetGang) {
        setConfirmDefectGang({
          targetGangId: targetGang.id,
          targetGangName: targetGang.name,
          targetGangTag: targetGang.tag,
          oldGangName: oldGang.name,
          oldGangTag: oldGang.tag,
          wasShotCaller: oldGang.leaderName === state.player.name || state.player.streetRankIndex >= 5,
          targetInitLabel: INITIATION_LABELS[targetGang.initiationType].name,
          isFriendlySetTransfer: res.transferMode === 'set_transfer',
          setRelationLabel: res.setRelationLabel,
        });
        playSfx('click', state.settings.muted);
        return;
      }
    }
    setState(res.state);
    setToast(res.msg);
    playSfx(res.beatdown ? 'hit' : res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleFoundGang = (opts: FoundGangOptions) => {
    const res = foundPlayerGang(state, opts, createNpc);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleGangOp = (op: GangOpId, targetGangId?: GangId, targetNpcId?: string, targetTileId?: string) => {
    const res = runGangOperation(state, op, targetGangId, targetNpcId, targetTileId);
    setState(res.state);
    setToast(res.msg);
    playSfx(
      res.ok
        ? op === 'hit_turf' ||
          op === 'claim_block' ||
          op === 'boss_hit' ||
          op === 'crew_boss_hit' ||
          op === 'squad_shakedown' ||
          op === 'execute_mission' ||
          op === 'challenge_leader' ||
          op === 'order_crew_hit' ||
          op === 'call_cavalry'
          ? 'hit'
          : 'coin'
        : 'click',
      state.settings.muted
    );
  };

  const handleEstablishRacket = (tileId: string) => {
    const res = establishRacket(state, tileId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleSqueezeRacket = (tileId: string, sectorKey?: RegionSectorKey) => {
    const res = squeezeRacket(state, tileId, sectorKey);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleDropRacket = (tileId: string, sectorKey?: RegionSectorKey) => {
    const res = dropRacket(state, tileId, sectorKey);
    setState(res.state);
    setToast(res.msg);
    playSfx('click', state.settings.muted);
  };

  const handleScrubTrail = () => {
    const res = scrubOpenCrimes(state);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleMeetCrew = () => {
    const res = meetNewGangMember(state, createNpc);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleSyncRoster = () => {
    const next = ensureGangRoster(state, createNpc, 6);
    setState(next);
    setToast(next === state ? 'Crew roster already full in People.' : 'Synced new crew members into People!');
    playSfx('click', state.settings.muted);
  };

  const handleOpenNpc = (npcId: string) => {
    setSelectedNpcId(npcId);
    setActiveTab('people');
    playSfx('click', state.settings.muted);
  };

  const handleReinforceSatellite = (sectorKey: RegionSectorKey, gangId: GangId) => {
    const res = reinforceSatelliteGang(state, sectorKey, gangId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleBrokerPact = (sectorKey: RegionSectorKey, gangId: GangId) => {
    const res = brokerRegionalPact(state, sectorKey, gangId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleBorderRaid = (sectorKey: RegionSectorKey, gangId: GangId) => {
    const res = launchRegionalBorderRaid(state, sectorKey, gangId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'hit' : 'click', state.settings.muted);
  };

  const handleOpenRegionSector = (sectorKey: RegionSectorKey) => {
    setSelectedRegionKey(sectorKey);
    setActiveTab('map');
    playSfx('click', state.settings.muted);
  };

  const handleEnroll = (prog: Exclude<EducationLevel, 'none'>) => {
    const res = enrollProgram(state, prog);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handlePracticeSkill = (key: SkillKey) => {
    const res = practiceSkill(state, key);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'click' : 'click', state.settings.muted);
  };

  const handleLoan = (mode: 'borrow' | 'repay', amount: number) => {
    const res = takeOrPayLoan(state, mode, amount);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleExpunge = () => {
    const res = expungeRecord(state);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'gavel' : 'click', state.settings.muted);
  };

  const handleQuashWarrant = () => {
    const res = quashFugitiveWarrant(state);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'gavel' : 'click', state.settings.muted);
  };

  const handleTreatCondition = (condId: HealthConditionId) => {
    const res = treatCondition(state, condId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const pickNpcActionSfx = (action: RelationshipActionId, category: string): Parameters<typeof playSfx>[0] => {
    if (category === 'conflict' || action === 'kill' || action === 'beat_up' || action === 'rob' || action === 'tax_npc' || action === 'contract_hit' || action === 'set_up') {
      return 'hit';
    }
    if (action === 'snitch' || action === 'divorce' || category === 'law') return 'gavel';
    if (action === 'gift' || action === 'wire_cash' || action === 'ask_cash' || action === 'hush_money' || action === 'post_bail') return 'coin';
    if (action === 'hang_out' || action === 'date' || action === 'make_love' || action === 'propose' || action === 'marry' || action === 'promote' || action === 'recruit' || action === 'job_plug' || action === 'breakout_npc') {
      return 'milestone';
    }
    return 'click';
  };

  const presentNpcOutcome = (prev: GameState, updated: GameState, action: RelationshipActionId) => {
    if (updated === prev) return;
    const entry = updated.feed[0];
    if (!entry || entry.id === prev.feed[0]?.id) {
      playSfx('click', updated.settings.muted);
      return;
    }
    playSfx(pickNpcActionSfx(action, entry.category), updated.settings.muted);
    if ((updated.settings.interactionPopups ?? true) && !updated.player.dead) {
      setNpcOutcome({
        id: entry.id,
        npcId: entry.speakerId,
        speakerName: entry.speakerName ?? 'Contact',
        title: entry.title,
        location: entry.location,
        body: entry.body,
        quote: entry.quote,
        category: entry.category,
        deltas: entry.deltas ?? [],
      });
    }
  };

  const handleNpcActionClick = (npc: Npc, action: RelationshipActionId) => {
    const rule = getRelationshipActionRule(state, npc, action);
    if (!rule.visible || !rule.enabled) {
      if (rule.reason) setToast(rule.reason);
      return;
    }
    if (action === 'intro' && npc.grudge !== 'beef' && npc.grudge !== 'blood') {
      const res = introduceThroughNpc(state, npc.id, createNpc);
      setState(res.state);
      playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
      if (res.ok && res.npc && (res.state.settings.interactionPopups ?? true)) {
        setNpcOutcome({
          id: `intro_${res.npc.id}_${Date.now()}`,
          npcId: res.npc.id,
          npcSnapshot: res.npc,
          speakerName: res.npc.name,
          title: `Met ${res.npc.name}`,
          location: res.state.city.name,
          body: res.msg,
          category: 'social',
          deltas: [{ label: res.npc.role, tone: 'blue' }, { label: `+${res.npc.bond} bond`, tone: 'pos' }],
        });
      } else {
        setToast(res.msg);
      }
      return;
    }
    const meta = RELATIONSHIP_ACTIONS.find((a) => a.id === action);
    const label = rule.label ?? meta?.label ?? action;
    if (meta?.dangerous && state.settings.confirmDangerous) {
      setConfirmDanger({ npcId: npc.id, action, label: `${label} ${npc.name}` });
      return;
    }
    const updated = executeRelationshipAction(state, npc.id, action);
    setState(updated);
    presentNpcOutcome(state, updated, action);
  };

  const handlePrisonAction = (action: PrisonActionId) => {
    const updated = executePrisonAction(state, action);
    if (updated === state) {
      setToast('Action unavailable or monthly limit reached.');
      return;
    }
    setState(updated);
    playSfx(
      action === 'craft_shank' || action === 'cellmate_fight'
        ? 'metal'
        : action === 'file_appeal'
          ? 'gavel'
          : action === 'attempt_escape'
            ? 'ambush'
            : action.startsWith('infirmary_') || action.startsWith('yard_')
              ? 'milestone'
              : 'click',
      state.settings.muted
    );
  };

  const handlePodInmateAction = (npcId: string, action: PodInmateActionId) => {
    const updated = executePodInmateAction(state, npcId, action);
    if (updated === state) {
      setToast('Action unavailable or monthly limit reached.');
      return;
    }
    setState(updated);
    playSfx(action === 'fight' ? 'metal' : action === 'love' || action === 'flirt' ? 'milestone' : 'click', state.settings.muted);
  };

  const handleKeepHeadDown = () => {
    const updated = keepHeadDownSkip(state, 6);
    if (updated === state) return;
    setState(updated);
    if (!updated.prison && !updated.player.dead) {
      setToast('Served your time cleanly — released!');
      playSfx('milestone', state.settings.muted);
    } else {
      const skipped = (state.prison?.monthsLeft ?? 0) - (updated.prison?.monthsLeft ?? 0);
      setToast(`Kept your head down (${skipped}m passed).`);
      playSfx('click', state.settings.muted);
    }
  };

  const handleLifeActivity = (act: LifeActivityId) => {
    const updated = executeLifeActivity(state, act);
    if (updated === state) {
      setToast('Action unavailable — check cash, requirements, or monthly limit.');
      return;
    }
    setState(updated);
    playSfx(
      act === 'burglary' ||
        act === 'boost_car' ||
        act === 'card_skimming' ||
        act === 'cut_power' ||
        act === 'loot_store' ||
        act === 'run_checkpoint'
        ? 'ambush'
        : act === 'delivery' ||
            act === 'mixtape' ||
            act === 'crypto_flip' ||
            act === 'front_skim' ||
            act === 'sneaker_resell' ||
            act === 'backyard_cuts' ||
            act === 'scrap_salvage' ||
            act === 'finder_tip' ||
            act === 'sell_generators' ||
            act === 'fence_goods' ||
            act === 'chop_shop'
          ? 'coin'
          : 'click',
      state.settings.muted
    );
  };

  const handleGambling = (game: 'dice' | 'blackjack' | 'lottery' | 'ceelo' | 'prop_bet', amt: number) => {
    if (state.prison) return setToast('Locked in county.');
    if (state.player.cash < amt) {
      setToast(`Need $${amt} street cash.`);
      return;
    }
    const updated = playGambling(state, game, amt);
    if (updated === state) {
      setToast(
        game === 'lottery'
          ? 'Already bought a Corner Lottery ticket this month.'
          : 'Back-room table limit reached (3 hands/month).'
      );
      return;
    }
    setState(updated);
    playSfx('coin', state.settings.muted);
  };

  const handleNextTurn = () => {
    if (state.player.dead) return;
    if (state.pendingTrial) {
      setToast('Resolve your court trial first.');
      playSfx('gavel', state.settings.muted);
      return;
    }
    if (state.pendingAmbush) {
      setActiveTab('map');
      setToast('Resolve the ambush first.');
      playSfx('ambush', state.settings.muted);
      return;
    }
    if (state.pendingCheckpoint) {
      setActiveTab('map');
      setToast('Resolve your border checkpoint first.');
      playSfx('ambush', state.settings.muted);
      return;
    }
    const next = advanceTurnState(state);
    setState(next);
    playSfx(
      next.player.dead
        ? 'dead'
        : next.pendingTrial
          ? 'gavel'
          : (next.prison?.monthsLeft ?? 0) > (state.prison?.monthsLeft ?? 0)
            ? 'prison'
            : 'turn',
      state.settings.muted
    );
  };

  const handleReminderClick = (r: ReturnType<typeof computeReminders>[number]) => {
    setRemindersOpen(false);
    if (r.targetTile) {
      jumpToTile(r.targetTile.col, r.targetTile.row);
      return;
    }
    setActiveTab(r.targetTab);
    if (r.targetSelfSubTab) setSelfSubTab(r.targetSelfSubTab);
    playSfx('click', state.settings.muted);
  };

  const handlePlotLead = (lead: MonthlyLead) => {
    playSfx('click', state.settings.muted);
    if (regionEnabled && state.region && lead.sectorKey !== getActiveSectorKey(state)) {
      setActiveTab('map');
      setSelectedRegionKey(lead.sectorKey);
      return;
    }
    setActiveTab('map');
    if (lead.tileId) setSelectedTileId(lead.tileId);
    if (lead.col !== undefined && lead.row !== undefined) {
      setFocusRequest({ col: lead.col, row: lead.row, nonce: Date.now() });
    }
  };

  const handleRideRailShortcut = (destStop: { tileId: string; col: number; row: number; label: string }) => {
    if (state.prison) return setToast('Locked in county.');
    if (state.player.cash < 5) return setToast('Rail fare is $5.');
    playSfx('milestone', state.settings.muted);
    setState((prev) => ({
      ...prev,
      player: {
        ...prev.player,
        cash: prev.player.cash - 5,
        tileCol: destStop.col,
        tileRow: destStop.row,
      },
    }));
    setSelectedTileId(destStop.tileId);
    setFocusRequest({ col: destStop.col, row: destStop.row, nonce: Date.now() });
    setToast(`Rode safe rail to ${destStop.label} ($5)`);
  };

  const updateSettings = (patch: Partial<GameSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
      ...(patch.alertPopupMode === 'off' ? { pendingAlerts: [] } : {}),
    }));
  };

  const handleCompleteTutorial = useCallback(() => {
    setTutorialOpen(false);
    setActiveTab('map');
    setLifetimeProfile((curr) => {
      const updated: LifetimeProfile = { ...curr, tutorialStatus: 'completed' };
      const { profile: evaluated, newlyUnlocked } = evaluateAchievements(stateRef.current, updated);
      saveLifetimeProfile(evaluated);
      if (newlyUnlocked.length > 0) {
        setUnseenAchievements((c) => c + newlyUnlocked.length);
        setAchievementToasts((prevToasts) => [
          ...prevToasts,
          ...newlyUnlocked.map((achievement) => ({
            instanceId: uid('ach_toast'),
            achievement,
          })),
        ]);
        playSfx('milestone', stateRef.current.settings.muted);
      } else {
        playSfx('click', stateRef.current.settings.muted);
      }
      return evaluated;
    });
  }, []);

  const handleSkipTutorial = useCallback(() => {
    setTutorialOpen(false);
    setLifetimeProfile((curr) => {
      const next: LifetimeProfile = {
        ...curr,
        tutorialStatus: curr.tutorialStatus === 'completed' ? 'completed' : 'skipped',
      };
      saveLifetimeProfile(next);
      return next;
    });
    playSfx('click', stateRef.current.settings.muted);
  }, []);

  const handleReplayTutorial = useCallback(() => {
    setTrophyDrawerOpen(false);
    setSettingsOpen(false);
    setActiveTab('map');
    setTutorialStepIndex(0);
    setTutorialOpen(true);
    playSfx('click', stateRef.current.settings.muted);
  }, []);

  const handleTogglePerks = useCallback((enabled: boolean) => {
    setLifetimeProfile((curr) => {
      const next: LifetimeProfile = { ...curr, perksEnabled: enabled };
      saveLifetimeProfile(next);
      return next;
    });
    setToast(enabled ? 'Lifetime run perks active on future runs.' : 'Lifetime run perks paused.');
    playSfx('click', stateRef.current.settings.muted);
  }, []);

  const handleDismissAchievementToast = useCallback((instanceId: string) => {
    setAchievementToasts((prev) => prev.filter((t) => t.instanceId !== instanceId));
  }, []);

  const handleOpenTrophyFromToast = useCallback((ach: AchievementDefinition) => {
    setTrophyCategory(ach.category);
    setTrophyDrawerOpen(true);
    setUnseenAchievements(0);
    playSfx('click', stateRef.current.settings.muted);
  }, []);

  const currentRadioSettings = useMemo(
    () => ({ ...DEFAULT_RADIO_SETTINGS, ...(state.settings.radio ?? {}) }),
    [state.settings.radio]
  );

  const handleUpdateRadio = useCallback((patch: Partial<typeof DEFAULT_RADIO_SETTINGS>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        radio: {
          ...DEFAULT_RADIO_SETTINGS,
          ...(prev.settings.radio ?? {}),
          ...patch,
        },
      },
    }));
  }, []);

  useEffect(() => {
    radioEngine.applySettings(state.settings.radio);
  }, [state.settings.radio]);

  const inBloodWar = useMemo(() => {
    if (!state.player.gangId) return false;
    const pg = state.gangs.find((g) => g.id === state.player.gangId && g.isActive !== false);
    if (!pg?.treaties) return false;
    return Object.entries(pg.treaties).some(([otherId, t]) => {
      if (t.status !== 'blood') return false;
      const other = state.gangs.find((g) => g.id === otherId);
      return Boolean(other && other.isActive !== false);
    });
  }, [state.gangs, state.player.gangId]);

  const hasCombat = Boolean(state.pendingAmbush || state.pendingEncounter);
  const hasTrial = Boolean(state.pendingTrial);
  const hasModal = Boolean(state.pendingEvent || settingsOpen);
  const inPrison = Boolean(state.prison);
  const isDead = Boolean(state.player.dead);

  const activeCrisisKind = state.city.activeCrisis?.kind ?? null;

  useEffect(() => {
    ambientAudio.applySettings({
      ambientEnabled: state.settings.ambientEnabled ?? true,
      ambientVolume: state.settings.ambientVolume ?? 0.38,
      sfxMuted: state.settings.muted,
    });
  }, [state.settings.ambientEnabled, state.settings.ambientVolume, state.settings.muted]);

  const isCanvasPaused = Boolean(
    settingsOpen ||
      trophyDrawerOpen ||
      ragOpen ||
      interviewSession ||
      confirmDanger ||
      confirmDefectGang ||
      npcOutcome ||
      selectedRegionKey ||
      state.pendingTrial ||
      state.pendingEvent ||
      state.pendingAmbush ||
      state.pendingEncounter ||
      state.pendingCheckpoint ||
      ((state.pendingAlerts?.length ?? 0) > 0 && (state.settings.alertPopupMode ?? 'important') !== 'off')
  );

  useEffect(() => {
    ambientAudio.updateScene({
      dead: isDead,
      inPrison,
      isMapVisible: activeTab === 'map' && !isCanvasPaused,
      crisisKind: activeCrisisKind,
    });
  }, [isDead, inPrison, activeTab, isCanvasPaused, activeCrisisKind]);

  useEffect(() => {
    radioEngine.setMoodState({
      dead: isDead,
      inPrison,
      hasCombat,
      hasTrial,
      hasModal,
      inBloodWar,
      crisisKind: activeCrisisKind,
      onAutoStationChange: (station) => {
        setState((prev) => {
          const prevRadio = { ...DEFAULT_RADIO_SETTINGS, ...(prev.settings.radio ?? {}) };
          if (prevRadio.activeStation === station) return prev;
          return {
            ...prev,
            settings: {
              ...prev.settings,
              radio: { ...prevRadio, activeStation: station },
            },
          };
        });
      },
    });
  }, [isDead, inPrison, hasCombat, hasTrial, hasModal, inBloodWar, activeCrisisKind]);

  const regionEnabled = isPluginActive(state, REGION_PLUGIN_ID);
  const EMPTY_LEADS = useMemo(() => [] as typeof state.monthlyLeads, []);
  const regionExits = useMemo(
    () => (regionEnabled && state.region ? getActiveRegionExits(state) : []),
    [regionEnabled, state.region, state.tiles, state.city.gridSize]
  );
  const activeSectorMemorials = useMemo(
    () => state.memorials.filter((m) => isRecordInActiveSector(state, m.sectorKey)),
    [state.memorials, state.region?.activeSectorKey, regionEnabled]
  );
  const handleToggleTerritories = useCallback(() => {
    setShowTerritories((v) => !v);
    playSfx('click', stateRef.current.settings.muted);
  }, []);
  const handleMapSelectTile = useCallback((id: string) => {
    setSelectedTileId(id);
    playSfx('click', stateRef.current.settings.muted);
  }, []);
  const handleMapSelectNeighbor = useCallback((key: RegionSectorKey) => {
    setSelectedRegionKey(key);
    playSfx('click', stateRef.current.settings.muted);
  }, []);

  const togglePlugin = (pluginId: string) => {
    setState((prev) => {
      const current = isPluginActive(prev, pluginId);
      const nextEnabled = !current;
      const next: GameState = {
        ...prev,
        settings: {
          ...prev.settings,
          enabledPlugins: { ...prev.settings.enabledPlugins, [pluginId]: nextEnabled },
        },
      };
      if (pluginId === REGION_PLUGIN_ID) {
        if (nextEnabled) {
          ensureRegionState(next);
        } else {
          setSelectedRegionKey(null);
          return consolidateRegionOnDisable(next, createNpc);
        }
      }
      if (pluginId === CATACLYSMS_PLUGIN_ID && !nextEnabled) {
        return clearCataclysmIfDisabled(next);
      }
      return next;
    });
  };

  // Intercept Android / browser back gestures so overlays/tabs close cleanly instead of exiting
  const lastRootBackRef = useRef<number>(0);
  const backStateRef = useRef({
    confirmDanger,
    confirmDefectGang,
    interviewSession,
    npcOutcome,
    tutorialOpen,
    settingsOpen,
    remindersOpen,
    ragOpen,
    trophyDrawerOpen,
    showGangEditor,
    mobileLandmarksOpen,
    showTerritories,
    selectedRegionKey,
    selectedNpcId,
    mobileTileExpanded,
    activeTab,
    hasStarted: state.player.hasStarted,
    showSplash,
    blockingEvent: Boolean(
      state.pendingEvent ||
        state.pendingEncounter ||
        state.pendingAmbush ||
        state.pendingTrial ||
        state.pendingCheckpoint
    ),
  });
  backStateRef.current = {
    confirmDanger,
    confirmDefectGang,
    interviewSession,
    npcOutcome,
    tutorialOpen,
    settingsOpen,
    remindersOpen,
    ragOpen,
    trophyDrawerOpen,
    showGangEditor,
    mobileLandmarksOpen,
    showTerritories,
    selectedRegionKey,
    selectedNpcId,
    mobileTileExpanded,
    activeTab,
    hasStarted: state.player.hasStarted,
    showSplash,
    blockingEvent: Boolean(
      state.pendingEvent ||
        state.pendingEncounter ||
        state.pendingAmbush ||
        state.pendingTrial ||
        state.pendingCheckpoint
    ),
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    if (!window.history.state?.b2bBackGuard) {
      window.history.pushState({ b2bBackGuard: true }, '', window.location.href);
    }
    const pushGuard = () => {
      try {
        window.history.pushState({ b2bBackGuard: true }, '', window.location.href);
      } catch {
        // Ignore restricted history environments
      }
    };
    const onPopState = () => {
      const s = backStateRef.current;
      if (s.confirmDanger) {
        setConfirmDanger(null);
        pushGuard();
        return;
      }
      if (s.confirmDefectGang) {
        setConfirmDefectGang(null);
        pushGuard();
        return;
      }
      if (s.interviewSession) {
        setInterviewSession(null);
        pushGuard();
        return;
      }
      if (s.npcOutcome) {
        setNpcOutcome(null);
        pushGuard();
        return;
      }
      if (s.tutorialOpen) {
        setTutorialOpen(false);
        pushGuard();
        return;
      }
      if (s.settingsOpen) {
        setSettingsOpen(false);
        pushGuard();
        return;
      }
      if (s.remindersOpen) {
        setRemindersOpen(false);
        pushGuard();
        return;
      }
      if (s.ragOpen) {
        setRagOpen(false);
        pushGuard();
        return;
      }
      if (s.trophyDrawerOpen) {
        setTrophyDrawerOpen(false);
        pushGuard();
        return;
      }
      if (s.showGangEditor) {
        setShowGangEditor(false);
        pushGuard();
        return;
      }
      if (s.mobileLandmarksOpen) {
        setMobileLandmarksOpen(false);
        pushGuard();
        return;
      }
      if (s.showTerritories) {
        setShowTerritories(false);
        pushGuard();
        return;
      }
      if (s.selectedRegionKey) {
        setSelectedRegionKey(null);
        pushGuard();
        return;
      }
      if (s.selectedNpcId) {
        setSelectedNpcId(null);
        pushGuard();
        return;
      }
      if (s.mobileTileExpanded) {
        setMobileTileExpanded(false);
        pushGuard();
        return;
      }
      if (s.hasStarted && !s.showSplash && s.activeTab !== 'map') {
        setActiveTab('map');
        pushGuard();
        return;
      }
      if (s.hasStarted && !s.showSplash && s.blockingEvent) {
        setToast('Resolve the active moment first.');
        pushGuard();
        return;
      }
      const now = Date.now();
      if (now - lastRootBackRef.current > 2000) {
        lastRootBackRef.current = now;
        setToast('Press back again to exit.');
        pushGuard();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleRegionTravel = (targetKey: RegionSectorKey, method: RegionCrossingMethod) => {
    if (regionFade) return;
    const res = travelToNeighborSector(state, targetKey, method, undefined, {
      interactiveCheckpoint: true,
      createNpcFn: createNpc,
    });
    if (!res.ok) {
      setToast(res.msg);
      playSfx('click', state.settings.muted);
      return;
    }
    if (res.checkpointPending) {
      setState(res.state);
      setSelectedRegionKey(null);
      setToast(res.msg);
      playSfx('ambush', state.settings.muted);
      return;
    }
    setRegionFade(true);
    const arrivalState = {
      ...res.state,
      monthlyLeads: generateMonthlyLeads(res.state, createRng(res.state.city.seed + res.state.turn * 97)),
    };
    const t1 = window.setTimeout(() => {
      setState(arrivalState);
      setSelectedRegionKey(null);
      if (res.arrivalTileId) setSelectedTileId(res.arrivalTileId);
      setFocusRequest({
        col: arrivalState.player.tileCol,
        row: arrivalState.player.tileRow,
        nonce: Date.now(),
      });
      if (method === 'rail') {
        setTrainTriggerNonce((n) => n + 1);
      }
      setToast(res.msg);
      playSfx(res.checkpointTriggered ? 'ambush' : 'coin', state.settings.muted);
      const t2 = window.setTimeout(() => setRegionFade(false), 140);
      regionFadeTimersRef.current.push(t2);
    }, 100);
    regionFadeTimersRef.current.push(t1);
  };

  const handleResolveCheckpoint = (choice: CheckpointChoice) => {
    if (regionFade) return;
    const chkMethod = state.pendingCheckpoint?.method;
    const res = resolveRegionCheckpoint(state, choice, undefined, createNpc);
    if (!res.ok) {
      setToast(res.msg);
      playSfx('click', state.settings.muted);
      return;
    }
    const movedSector =
      !res.state.prison && res.state.region?.activeSectorKey !== state.region?.activeSectorKey;
    if (movedSector) {
      setRegionFade(true);
      const arrivalState = {
        ...res.state,
        monthlyLeads: generateMonthlyLeads(res.state, createRng(res.state.city.seed + res.state.turn * 97)),
      };
      const t1 = window.setTimeout(() => {
        setState(arrivalState);
        if (res.arrivalTileId) setSelectedTileId(res.arrivalTileId);
        setFocusRequest({
          col: arrivalState.player.tileCol,
          row: arrivalState.player.tileRow,
          nonce: Date.now(),
        });
        if (chkMethod === 'rail') {
          setTrainTriggerNonce((n) => n + 1);
        }
        setToast(res.msg);
        playSfx('coin', state.settings.muted);
        const t2 = window.setTimeout(() => setRegionFade(false), 140);
        regionFadeTimersRef.current.push(t2);
      }, 100);
      regionFadeTimersRef.current.push(t1);
    } else {
      setState(res.state);
      setToast(res.msg);
      playSfx(res.state.prison ? 'prison' : 'ambush', state.settings.muted);
    }
  };

  const handleBuyCargo = (commodityId: RegionCommodityId, qty = 1) => {
    const res = buyRegionCargo(state, commodityId, qty);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleSellCargo = (commodityId: RegionCommodityId, qty = 1) => {
    const res = sellRegionCargo(state, commodityId, qty);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleBuyBoat = (boatDefId: string) => {
    const res = buyBoat(state, boatDefId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleSetActiveBoat = (boatId: string) => {
    setState((prev) => setActiveBoat(prev, boatId));
    playSfx('click', state.settings.muted);
  };

  const handleSellBoat = (boatId: string) => {
    const res = sellBoat(state, boatId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleMoveNpcToSector = (npcId: string, targetKey: RegionSectorKey, permanent: boolean) => {
    const res = moveNpcToSector(state, npcId, targetKey, {
      permanent,
      visitMonths: 2,
    });
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleRegionSeaAction = (
    waterKey: RegionSectorKey,
    action: RegionSeaAction,
    targetCoastalKey?: RegionSectorKey
  ) => {
    if (action === 'charter_around' && regionFade) return;
    const res = executeSeaAction(state, waterKey, action, targetCoastalKey);
    if (!res.ok) {
      setToast(res.msg);
      playSfx('click', state.settings.muted);
      return;
    }
    if (action === 'charter_around') {
      setRegionFade(true);
      const t1 = window.setTimeout(() => {
        setState(res.state);
        setSelectedRegionKey(null);
        if (res.arrivalTileId) setSelectedTileId(res.arrivalTileId);
        setFocusRequest({
          col: res.state.player.tileCol,
          row: res.state.player.tileRow,
          nonce: Date.now(),
        });
        setToast(res.msg);
        playSfx('coin', state.settings.muted);
        const t2 = window.setTimeout(() => setRegionFade(false), 140);
        regionFadeTimersRef.current.push(t2);
      }, 100);
      regionFadeTimersRef.current.push(t1);
    } else {
      setState(res.state);
      setSelectedRegionKey(null);
      setToast(res.msg);
      playSfx('click', state.settings.muted);
    }
  };

  wipeNewCityRef.current = handleWipeNewCity;

  const handleSplashContinue = () => {
    if (splashClosing) return;
    playSfx('click', stateRef.current.settings.muted);
    setHasSavedRun(true);
    setSplashClosing(true);
    window.setTimeout(() => {
      setShowSplash(false);
      setSplashClosing(false);
    }, 180);
  };

  const handleSplashNewRun = () => {
    if (splashClosing) return;
    playSfx('click', stateRef.current.settings.muted);
    setHasSavedRun(false);
    setSplashClosing(true);
    window.setTimeout(() => {
      wipeNewCityRef.current();
      setShowSplash(false);
      setSplashClosing(false);
    }, 180);
  };

  /* ---------------- SPLASH SCREEN ---------------- */

  if (showSplash) {
    return (
      <div
        className="h-[100dvh] w-screen bg-[#0a0a0c] transition-opacity duration-200 ease-out"
        style={{ opacity: splashClosing ? 0 : 1 }}
      >
        <SplashScreen
          hasSavedRun={hasSavedRun}
          devMode={devMode}
          onToggleDevMode={handleToggleDevMode}
          onContinue={handleSplashContinue}
          onNewRun={handleSplashNewRun}
        >
          <IsoCityCanvas
            tiles={state.tiles}
            districts={state.districts}
            roads={state.roads}
            gangs={state.gangs}
            player={state.player}
            memorials={state.memorials}
            selectedTileId={null}
            pendingAmbush={null}
            settings={state.settings}
            timeOfDay={state.city.timeOfDay}
            policeSweepActive={state.city.policeSweepActive}
            crisisKind={state.city.activeCrisis?.kind ?? null}
            chaosScore={getChaosScore(state)}
            showTerritories={false}
            onToggleTerritories={() => {}}
            focusRequest={null}
            citySeed={state.city.seed}
            cityBiome={state.city.biome}
            railLine={state.city.railLine ?? null}
            trainTriggerNonce={0}
            monthlyLeads={[]}
            onSelectTile={() => {}}
            regionEnabled={regionEnabled}
            region={state.region}
            regionExits={[]}
            showcaseMode
            paused={settingsOpen}
          />
        </SplashScreen>
      </div>
    );
  }

  /* ---------------- SETUP SCREEN ---------------- */

  if (!state.player.hasStarted) {
    const selectedOriginDef = ORIGINS.find((o) => o.id === setupOrigin) ?? ORIGINS[0];
    const resolvedFace = resolvePortraitTraits({
      seed: setupName || 'setup',
      gender: setupGender,
      eyeColor: setupEyeColor,
      eyeExpr: setupEyeExpr,
      browStyle: setupBrowStyle,
      mouthExpr: setupMouthExpr,
    });
    const randomizeLookOnly = () => {
      const rng = createRng(Date.now() + Math.floor(Math.random() * 9999));
      const pool = hairPoolForGender(setupGender);
      const hair = pool[Math.floor(rng() * pool.length)] ?? pool[0];
      const hc = HAIR_COLORS[Math.floor(rng() * HAIR_COLORS.length)] ?? HAIR_COLORS[0];
      const skin = SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)] ?? SKIN_TONES[0];
      const eye = EYE_COLOR_OPTIONS[Math.floor(rng() * EYE_COLOR_OPTIONS.length)] ?? EYE_COLOR_OPTIONS[0];
      const eyeE = EYE_EXPR_OPTIONS[Math.floor(rng() * EYE_EXPR_OPTIONS.length)] ?? EYE_EXPR_OPTIONS[0];
      const brow = BROW_STYLE_OPTIONS[Math.floor(rng() * BROW_STYLE_OPTIONS.length)] ?? BROW_STYLE_OPTIONS[0];
      const mouth = MOUTH_EXPR_OPTIONS[Math.floor(rng() * MOUTH_EXPR_OPTIONS.length)] ?? MOUTH_EXPR_OPTIONS[0];
      const outfit = OUTFIT_STYLES[Math.floor(rng() * OUTFIT_STYLES.length)] ?? OUTFIT_STYLES[0];
      const shirt = OUTFIT_COLORS[Math.floor(rng() * OUTFIT_COLORS.length)] ?? OUTFIT_COLORS[0];
      setSetupHair(hair);
      setSetupHairColor(hc.hex);
      setSetupHairDyed(hc.dyed);
      setSetupSkin(skin);
      setSetupEyeColor(eye.id);
      setSetupEyeExpr(eyeE.id);
      setSetupBrowStyle(brow.id);
      setSetupMouthExpr(mouth.id);
      setSetupOutfit(outfit.id);
      setSetupShirtColor(shirt.hex);
      if (setupGender === 'man') {
        setSetupFacial(FACIAL_HAIRS[Math.floor(rng() * FACIAL_HAIRS.length)] ?? 'none');
      } else {
        setSetupFacial('none');
      }
    };

    return (
      <div className="safe-screen flex h-full w-full flex-col overflow-hidden bg-[#0a0a0c]">
        <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden border-x border-[#262632] bg-[#111115] sm:my-4 sm:h-[calc(100%-2rem)] sm:border">
          {/* Header bar */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#262632] px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-pixel text-2xl leading-none text-[#ecebe4] sm:text-4xl">Block to Brick</h1>
                <PWAInstallButton />
              </div>
              <p className="mt-1 truncate text-[10px] text-[#9896a3] sm:text-[11px]">
                {state.city.gridSize ?? 24}×{state.city.gridSize ?? 24} city{state.city.geographyType ? ` · ${state.city.geographyType}` : ''} · seed {state.city.seed}
              </p>
            </div>
            <button
              type="button"
              onClick={randomizeLookOnly}
              className="flex h-8 shrink-0 items-center gap-1.5 border border-[#262632] bg-[#18181f] px-2.5 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
            >
              <Dices className="h-3.5 w-3.5 text-[#d6a754]" />
              Roll Look
            </button>
          </div>

          {/* Sticky Live Preview (top strip on mobile, left rail on desktop) + Scrollable Tab Content */}
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            {/* Live Preview Rail */}
            <div className="flex shrink-0 items-center gap-3 border-b border-[#262632] bg-[#0d0d11] px-4 py-2.5 sm:w-56 sm:flex-col sm:items-stretch sm:justify-between sm:border-b-0 sm:border-r sm:p-5">
              <div className="flex items-center gap-3 sm:flex-col sm:text-center">
                <div className="shrink-0">
                  <PixelPortrait
                    skinTone={setupSkin}
                    gender={setupGender}
                    hairStyle={setupHair}
                    hairColor={setupHairColor}
                    hairDyed={setupHairDyed}
                    tattoo={setupTattoo}
                    glasses={setupGlasses}
                    facialHair={setupGender === 'man' ? setupFacial : 'none'}
                    earrings={setupEarrings}
                    goldChain={setupGoldChain}
                    bandanaColor={
                      selectedOriginDef.allowsStartCrew && setupStartGang
                        ? setupGangs.find((g) => g.id === setupStartGang)?.color ?? null
                        : null
                    }
                    shirtColor={setupShirtColor}
                    outfitStyle={setupOutfit}
                    gangAccessory={setupGangAccessory}
                    eyeColor={setupEyeColor}
                    eyeExpr={setupEyeExpr}
                    browStyle={setupBrowStyle}
                    mouthExpr={setupMouthExpr}
                    size={92}
                    seed={setupName || 'setup'}
                  />
                </div>
                <div className="min-w-0 flex-1 sm:w-full">
                  <div className="truncate text-sm font-semibold text-[#ecebe4]">{setupName.trim() || 'Unnamed'}</div>
                  <div className="truncate text-[10px] text-[#9896a3]">
                    {setupCityName.trim() || 'City'} · {setupYear || '2000'}
                  </div>
                  <div className="mt-1 hidden text-[10px] text-[#6c6a76] sm:block">
                    {selectedOriginDef.label}
                    {selectedOriginDef.allowsStartCrew && setupStartGang
                      ? ` · ${setupGangs.find((g) => g.id === setupStartGang)?.tag ?? 'Crew'}`
                      : ' · Solo'}
                  </div>
                </div>
              </div>

              <div className="hidden space-y-1.5 sm:block">
                <button
                  type="button"
                  onClick={() => openSettingsModal('custom')}
                  className="flex h-8 w-full items-center justify-center gap-1.5 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#cfe4f7] hover:border-[#7fb1de]"
                >
                  <Sparkles className="h-3 w-3 text-[#c8963e]" />
                  Pools &amp; Packs
                </button>
              </div>
            </div>

            {/* Right / Main Panel with Compact Tabs */}
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="grid shrink-0 grid-cols-3 border-b border-[#262632] bg-[#0d0d11]">
                {([
                  { id: 'face', label: 'Face & Hair' },
                  { id: 'style', label: 'Style & Gear' },
                  { id: 'identity', label: 'Identity & City' },
                ] as const).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSetupTab(t.id)}
                    className={`h-10 border-b-2 text-[11px] font-semibold transition-colors ${
                      setupTab === t.id
                        ? 'border-[#d6a754] bg-[#18181f] text-[#ecebe4]'
                        : 'border-transparent text-[#9896a3] hover:text-[#ecebe4]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                {setupTab === 'face' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#9896a3]">Skin tone</span>
                      <div className="grid grid-cols-6 gap-1.5">
                        {SKIN_TONES.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSetupSkin(t)}
                            style={{ backgroundColor: t }}
                            className={`h-9 border ${setupSkin === t ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-80'}`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#9896a3]">Eye color</span>
                        <span className="text-[10px] text-[#d8d4c8]">
                          {EYE_COLOR_OPTIONS.find((ec) => ec.id === resolvedFace.iris.id)?.label ?? 'Espresso'}
                        </span>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {EYE_COLOR_OPTIONS.map((ec) => (
                          <button
                            key={ec.id}
                            type="button"
                            title={ec.label}
                            onClick={() => setSetupEyeColor(ec.id)}
                            style={{ backgroundColor: ec.hex }}
                            className={`h-9 border ${resolvedFace.iris.id === ec.id ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-85 hover:opacity-100'}`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <span className="text-[11px] text-[#9896a3]">Face &amp; expression</span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="space-y-1">
                          <div className="text-[9px] uppercase tracking-wider text-[#6c6a76]">Eyes</div>
                          <div className="grid grid-cols-5 gap-1">
                            {EYE_EXPR_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setSetupEyeExpr(opt.id)}
                                className={`h-8 border text-[9px] ${
                                  resolvedFace.eyeExpr === opt.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[9px] uppercase tracking-wider text-[#6c6a76]">Brows</div>
                          <div className="grid grid-cols-5 gap-1">
                            {BROW_STYLE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setSetupBrowStyle(opt.id)}
                                className={`h-8 border text-[9px] ${
                                  resolvedFace.browStyle === opt.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[9px] uppercase tracking-wider text-[#6c6a76]">Mouth</div>
                          <div className="grid grid-cols-5 gap-1">
                            {MOUTH_EXPR_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setSetupMouthExpr(opt.id)}
                                className={`h-8 border text-[9px] ${
                                  resolvedFace.mouthExpr === opt.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className={`space-y-1.5 ${setupGender === 'man' ? '' : 'sm:col-span-2'}`}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#9896a3]">Hair color</span>
                        <span className="text-[10px] text-[#d8d4c8]">
                          {HAIR_COLORS.find((c) => c.hex === setupHairColor)?.label ?? 'Jet Black'}
                        </span>
                      </div>
                      <div className="grid grid-cols-7 gap-1.5">
                        {HAIR_COLORS.map((hc) => (
                          <button
                            key={hc.id}
                            type="button"
                            title={hc.label}
                            onClick={() => {
                              setSetupHairColor(hc.hex);
                              setSetupHairDyed(hc.dyed);
                            }}
                            style={{ background: getHairSwatchBackground(hc) }}
                            className={`h-7 border ${setupHairColor === hc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-90 hover:opacity-100'}`}
                          />
                        ))}
                      </div>
                    </div>

                    {setupGender === 'man' && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] text-[#9896a3]">Facial hair</span>
                        <div className="grid grid-cols-5 gap-1">
                          {FACIAL_HAIRS.map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setSetupFacial(f)}
                              className={`h-8 border text-[10px] capitalize ${setupFacial === f ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                        {(() => {
                          const customFacials = loadCustomFacialHairs();
                          if (customFacials.length === 0) return null;
                          return (
                            <div className="grid grid-cols-3 gap-1 pt-0.5">
                              {customFacials.map((cf) => (
                                <button
                                  key={cf.id}
                                  type="button"
                                  onClick={() => setSetupFacial(cf.id)}
                                  className={`h-7 truncate border px-1.5 text-[10px] ${setupFacial === cf.id ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                >
                                  {cf.name}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    <div className="space-y-2 sm:col-span-2">
                      <span className="text-[11px] text-[#9896a3]">Hair style</span>
                      <div className="space-y-2">
                        {setupGender !== 'woman' && (
                          <div>
                            <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Masculine</div>
                            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5">
                              {MALE_HAIR_STYLES.map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => setSetupHair(h)}
                                  className={`h-8 border text-[10px] capitalize ${setupHair === h ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                >
                                  {h}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        <div>
                          <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Unisex</div>
                          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                            {UNISEX_HAIR_STYLES.map((h) => (
                              <button
                                key={h}
                                type="button"
                                onClick={() => setSetupHair(h)}
                                className={`h-8 border text-[10px] capitalize ${setupHair === h ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                              >
                                {h}
                              </button>
                            ))}
                          </div>
                        </div>
                        {setupGender !== 'man' && (
                          <div>
                            <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Feminine</div>
                            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                              {FEMALE_HAIR_STYLES.map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => setSetupHair(h)}
                                  className={`h-8 border text-[10px] capitalize ${setupHair === h ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                >
                                  {h}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {(() => {
                          const customList = customHairsForGender(setupGender);
                          if (customList.length === 0) return null;
                          return (
                            <div>
                              <div className="mb-1 text-[9px] uppercase tracking-wider text-[#d6a754]">Custom</div>
                              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                                {customList.map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => setSetupHair(c.id)}
                                    className={`h-8 truncate border px-1.5 text-[10px] ${setupHair === c.id ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                  >
                                    {c.name}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                )}

                {setupTab === 'style' && (
                  <div className="grid grid-cols-1 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#9896a3]">Outfit style</span>
                        <span className="text-[10px] text-[#6c6a76]">
                          {OUTFIT_COLORS.find((c) => c.hex === setupShirtColor)?.label ?? 'Charcoal'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                        {OUTFIT_STYLES.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => setSetupOutfit(o.id)}
                            className={`h-8 whitespace-nowrap border text-[10px] ${
                              setupOutfit === o.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                      {(() => {
                        const customOutfits = loadCustomOutfits();
                        if (customOutfits.length === 0) return null;
                        return (
                          <div className="flex flex-wrap gap-1.5">
                            {customOutfits.map((co) => (
                              <button
                                key={co.id}
                                type="button"
                                onClick={() => setSetupOutfit(co.id)}
                                className={`h-8 whitespace-nowrap border px-2.5 text-[10px] ${
                                  setupOutfit === co.id
                                    ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                                    : 'border-[#262632] bg-[#0a0a0c] text-[#d6a754] hover:border-[#d6a754]'
                                }`}
                              >
                                {co.name}
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                      <div className="grid grid-cols-8 gap-1.5">
                        {OUTFIT_COLORS.map((oc) => (
                          <button
                            key={oc.id}
                            type="button"
                            title={oc.label}
                            onClick={() => setSetupShirtColor(oc.hex)}
                            style={{ backgroundColor: oc.hex }}
                            className={`h-7 border ${setupShirtColor === oc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-85 hover:opacity-100'}`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#9896a3]">Accessories &amp; Ink</span>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        <button
                          type="button"
                          onClick={() => setSetupEarrings((v) => !v)}
                          className={`h-9 border text-[10px] ${
                            setupEarrings ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                          }`}
                        >
                          Ears: {setupEarrings ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSetupGoldChain((v) => !v)}
                          className={`h-9 border text-[10px] ${
                            setupGoldChain ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                          }`}
                        >
                          Chain: {setupGoldChain ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSetupGlasses((v) => !v)}
                          className={`h-9 border text-[10px] ${
                            setupGlasses ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                          }`}
                        >
                          Glasses: {setupGlasses ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSetupTattoo((v) => !v)}
                          className={`h-9 border text-[10px] ${
                            setupTattoo ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                          }`}
                        >
                          Ink: {setupTattoo ? 'On' : 'Off'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#9896a3]">Gang rep accessory</span>
                        <span className="text-[10px] text-[#6c6a76]">
                          {selectedOriginDef.allowsStartCrew && setupStartGang ? 'Live preview' : 'Shows when repping a gang'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                        {GANG_ACCESSORIES.map((ga) => (
                          <button
                            key={ga.id}
                            type="button"
                            onClick={() => setSetupGangAccessory(ga.id)}
                            className={`h-8 whitespace-nowrap border text-[10px] ${
                              setupGangAccessory === ga.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                            }`}
                          >
                            {ga.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {setupTab === 'identity' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-[11px] text-[#9896a3]">Your name</label>
                      <div className="flex gap-2">
                        <input
                          value={setupName}
                          onChange={(e) => setSetupName(e.target.value)}
                          maxLength={24}
                          className="h-10 min-w-0 flex-1 border border-[#262632] bg-[#0a0a0c] px-3 text-xs text-[#ecebe4]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const rng = createRng(Date.now());
                            const h = generateHeritage(rng);
                            const n = nameFromHeritage(h, rng, setupGender);
                            setSetupName(n.name);
                            setSetupSkin(n.skinTone);
                          }}
                          className="h-10 border border-[#262632] bg-[#18181f] px-3 text-[11px] text-[#d8d4c8]"
                        >
                          Roll
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#9896a3]">Gender &amp; pronouns</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {GENDERS.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => {
                              const nextG = g.id;
                              setSetupGender(nextG);
                              const valid = hairPoolForGender(nextG);
                              if (!valid.includes(setupHair)) setSetupHair(valid[0]);
                              if (nextG !== 'man') setSetupFacial('none');
                              const rng = createRng(Date.now() + nextG.length * 17);
                              const parts = setupName.trim().split(/\s+/);
                              const last = parts.length >= 2 ? parts.slice(1).join(' ') : '';
                              const nextFirst = firstNameForGender(state.player.heritage, nextG, rng);
                              setSetupName(last ? `${nextFirst} ${last}` : nextFirst);
                            }}
                            className={`h-10 border text-[11px] ${
                              setupGender === g.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                            }`}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] text-[#9896a3]">City name</label>
                      <div className="flex gap-2">
                        <input
                          value={setupCityName}
                          onChange={(e) => setSetupCityName(e.target.value)}
                          maxLength={22}
                          className="h-10 min-w-0 flex-1 border border-[#262632] bg-[#0a0a0c] px-3 text-xs text-[#ecebe4]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const presets = getEffectiveCityNamePresets();
                            setSetupCityName(presets[Math.floor(Math.random() * presets.length)] ?? CITY_NAME_PRESETS[0]);
                          }}
                          className="h-10 border border-[#262632] bg-[#18181f] px-3 text-[11px] text-[#d8d4c8]"
                        >
                          Roll
                        </button>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1">
                        {(['auto', 'landlocked', 'watered'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSetupGeoMode(m)}
                            className={`h-7 flex-1 border px-1.5 text-[10px] font-medium transition-colors ${
                              setupGeoMode === m
                                ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
                            }`}
                          >
                            {m === 'auto' ? 'Auto (~25% Dry)' : m === 'landlocked' ? 'Landlocked' : 'Watered'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] text-[#9896a3]">Starting year</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={1920}
                          max={2100}
                          value={setupYear}
                          onChange={(e) => setSetupYear(e.target.value)}
                          className="h-10 w-32 border border-[#262632] bg-[#0a0a0c] px-3 text-xs text-[#ecebe4] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => setSetupYear(String(1980 + Math.floor(Math.random() * 30)))}
                          className="h-10 flex-1 border border-[#262632] bg-[#18181f] px-3 text-[11px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                        >
                          Roll (80s–2000s)
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <span className="text-[11px] text-[#9896a3]">Household origin</span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {ORIGINS.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              setSetupOrigin(o.id);
                              if (!o.allowsStartCrew) setSetupStartGang(null);
                            }}
                            className={`flex flex-col items-start gap-0.5 border p-2.5 text-left ${setupOrigin === o.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                          >
                            <span className="text-xs font-semibold">{o.label}</span>
                            <span className="text-[10px] leading-snug text-[#9896a3]">{o.blurb}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedOriginDef.allowsStartCrew && (
                      <div className="space-y-1.5 sm:col-span-2">
                        <span className="text-[11px] text-[#9896a3]">Starting street tie (unlocked by {selectedOriginDef.label})</span>
                        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                          <button
                            type="button"
                            onClick={() => setSetupStartGang(null)}
                            className={`h-8 border text-[10px] ${setupStartGang === null ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                          >
                            Solo
                          </button>
                          {setupGangs.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => setSetupStartGang(g.id)}
                              className="flex h-8 items-center justify-center gap-1 border text-[10px]"
                              style={{
                                borderColor: setupStartGang === g.id ? g.color : '#262632',
                                backgroundColor: setupStartGang === g.id ? '#18181f' : '#0a0a0c',
                                color: setupStartGang === g.id ? '#ecebe4' : '#9896a3',
                              }}
                            >
                              <span className="h-2 w-2" style={{ backgroundColor: g.color }} /> {g.tag}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2 sm:col-span-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowGangEditor((v) => !v)}
                          className="h-9 border border-[#262632] bg-[#0a0a0c] px-3 text-[11px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                        >
                          {showGangEditor ? 'Hide Crew Customizer' : `Customize City Gangs (${setupGangs.length})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => openSettingsModal('custom')}
                          className="flex h-9 items-center gap-1.5 border border-[#4a7ba7] bg-[#141d26] px-3 text-[11px] text-[#cfe4f7] hover:border-[#7fb1de]"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#c8963e]" />
                          Name / City Pools &amp; Packs
                        </button>
                      </div>
                      {showGangEditor && (
                        <GangCustomizerPanel
                          gangs={setupGangs}
                          compact
                          onChange={setSetupGangs}
                          onSaveAsDefaultPack={(gangsToSave) => {
                            const currentPacks = loadCustomPacks();
                            saveCustomPacks({
                              ...currentPacks,
                              gangPools: { ...currentPacks.gangPools, rosterMode: 'fixed' },
                              customGangs: gangsToTemplates(gangsToSave),
                            });
                          }}
                          onOpenPackSettings={() => openSettingsModal('custom')}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#262632] bg-[#0d0d11] px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleWipeNewCity}
                className="h-10 border border-[#262632] bg-[#0a0a0c] px-3 text-[11px] text-[#9896a3] hover:text-[#ecebe4]"
              >
                Fresh Seed
              </button>
              <button
                type="button"
                onClick={handleSurpriseMe}
                className="flex h-10 items-center gap-1.5 border border-[#d6a754] bg-[#211a10] px-3 text-[11px] font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
              >
                <Dices className="h-3.5 w-3.5 text-[#d6a754]" />
                Surprise Me
              </button>
            </div>
            <button
              type="button"
              onClick={handleStartNewLife}
              className="h-10 flex-1 border border-[#d8d4c8] bg-[#d8d4c8] px-5 text-xs font-semibold text-[#0a0a0c] hover:bg-[#ecebe4] sm:flex-none sm:text-sm"
            >
              Enter {setupCityName.trim() || 'City'}
            </button>
          </div>
        </div>

        {settingsOpen && (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0c]/85 text-xs text-[#9896a3]">
                Loading settings...
              </div>
            }
          >
            <SettingsModal
              open={settingsOpen}
              initialTab={settingsInitialTab}
              state={state}
              onClose={() => setSettingsOpen(false)}
              onUpdateSettings={updateSettings}
              onTogglePlugin={togglePlugin}
              onManualSave={() => setState((prev) => saveGameNow(prev))}
              onImportState={(imported) => {
                setState(imported);
                setSetupCityName(imported.city.name);
                setSetupYear(String(imported.timeline_year));
                setSetupGangs(imported.gangs.map((g) => ({ ...g })));
                setSelectedTileId(imported.player.homeTileId || getFallbackHomeTileId(imported));
              }}
              onWipeNewCity={handleWipeNewCity}
              onApplyCityPools={handleApplyCityPools}
              onSyncCustomGangs={handleSyncCustomGangs}
              onCustomPacksChanged={handleCustomPacksChanged}
              onDevUpdateState={devMode ? (next) => setState(next) : undefined}
            />
          </Suspense>
        )}
        <OfflineIndicator />
      </div>
    );
  }

  /* ---------------- DEATH OBITUARY & INHERITANCE SCREEN ---------------- */

  if (state.player.dead) {
    return (
      <Suspense
        fallback={
          <div className="flex h-screen w-screen items-center justify-center bg-[#0a0a0c] text-xs text-[#9896a3]">
            Loading obituary...
          </div>
        }
      >
        <DeathScreen
          state={state}
          playerGang={playerGang}
          onContinueAsHeir={(heirId) => {
            const nextState = continueAsHeir(state, heirId);
            const nextHome = nextState.player.homeTileId || getFallbackHomeTileId(nextState);
            const homeTile = nextState.tiles.find((t) => t.id === nextHome);
            setState(nextState);
            setSelectedNpcId(null);
            setSelectedTileId(nextHome);
            if (homeTile) setFocusRequest({ col: homeTile.col, row: homeTile.row, nonce: Date.now() });
            setSelfSubTab('profile');
            setFeedFilter('all');
            setShowTerritories(false);
            setActiveTab('map');
            playSfx('milestone', state.settings.muted);
          }}
          onSameTimeline={() => {
            const nextState = sameTimelineNewRun(state);
            const nextHome = nextState.player.homeTileId || getFallbackHomeTileId(nextState);
            const homeTile = nextState.tiles.find((t) => t.id === nextHome);
            setState(nextState);
            setSelectedNpcId(null);
            setSelectedTileId(nextHome);
            if (homeTile) setFocusRequest({ col: homeTile.col, row: homeTile.row, nonce: Date.now() });
            setSelfSubTab('profile');
            setFeedFilter('all');
            setActiveTab('map');
            playSfx('turn', state.settings.muted);
          }}
          onWipeNewCity={handleWipeNewCity}
        />
      </Suspense>
    );
  }

  /* ---------------- FILTERED LISTS ---------------- */

  const activeSectorKey = getActiveSectorKey(state);
  const filteredFeed = state.feed.filter(
    (f) =>
      (feedFilter === 'all' || f.category === feedFilter) &&
      (!regionEnabled || feedScope === 'all' || !f.sectorKey || f.sectorKey === activeSectorKey)
  );
  const visibleNewsWire = regionEnabled
    ? state.newsWire
    : state.newsWire.filter((nw) => nw.scope !== 'regional');
  const isCloseNpc = (n: Npc) =>
    n.group === 'family' ||
    n.group === 'partner' ||
    n.group === 'crew' ||
    Boolean(n.isChild) ||
    Boolean(n.married) ||
    Boolean(n.engaged) ||
    n.role === 'Ex-Cellmate' ||
    n.role === 'Ex-Inmate' ||
    n.role === 'Cellmate' ||
    (n.alive && n.bond >= 25);

  const filteredNpcs = state.npcs.filter((n) => {
    if (regionEnabled && peopleLocationFilter === 'here' && !isNpcInActiveSector(state, n)) return false;
    if (peopleFilter === 'prison') return n.alive && n.inPrison;
    if (peopleFilter !== 'all' && n.group !== peopleFilter) return false;
    return true;
  });
  const closeNpcs = filteredNpcs.filter(isCloseNpc);
  const notCloseNpcs = filteredNpcs.filter((n) => !isCloseNpc(n));

  const renderTileInspector = (floating: boolean) => {
    if (!selectedTile) return null;
    const tGangId = selectedTile.turfOwnerId ?? selectedTile.gangId;
    const tGang = tGangId ? state.gangs.find((g) => g.id === tGangId) : null;
    const district = getDistrict(state, selectedTile.districtId);
    const activePoi = selectedTile.poiType ?? selectedTile.landmark;
    const isHere = isPlayerAtTile(state, selectedTile);
    const routeRisk =
      !isHere && !state.prison && selectedTile.isWalkable && !selectedTile.isWater
        ? estimateRouteRisk(state, selectedTile.col, selectedTile.row)
        : null;
    const tileLeads = (state.monthlyLeads ?? []).filter(
      (l) => !l.claimed && l.sectorKey === activeSectorKey && l.tileId === selectedTile.id
    );
    const isOwned = selectedTile.owner === 'player';
    const prop = state.properties.find(
      (p) => p.tileId === selectedTile.id && isRecordInActiveSector(state, p.sectorKey)
    );
    const canBuy =
      !selectedTile.isRoad &&
      !selectedTile.isWater &&
      selectedTile.isWalkable &&
      !isOwned &&
      selectedTile.price > 0 &&
      selectedTile.owner !== 'city';

    // Mobile collapsed slim bar: ~48px tall so nearly the whole map stays visible
    if (floating && !mobileTileExpanded) {
      const subLabel = selectedTile.bridgeOverWater
        ? 'Bridge'
        : selectedTile.isWater
          ? 'Waterway'
          : selectedTile.isRoad
            ? `${selectedTile.roadType ?? 'street'} road`
            : selectedTile.patchName && selectedTile.patchName !== selectedTile.label
              ? selectedTile.patchName
              : district?.name ?? ZONE_META[selectedTile.zone].label;
      return (
        <div className="absolute right-2 bottom-2 left-2 z-20 flex items-center gap-1.5 border border-[#262632] bg-[#111115]/95 px-2.5 py-2 backdrop-blur-sm lg:hidden">
          <button
            type="button"
            onClick={() => {
              setMobileLandmarksOpen(false);
              setMobileTileExpanded(true);
            }}
            className="min-w-0 flex-1 text-left"
          >
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-[#ecebe4]">{selectedTile.label}</span>
              {tGang ? (
                <span className="shrink-0 text-[9px] font-semibold" style={{ color: tGang.color }}>
                  {tGang.tag}
                </span>
              ) : isOwned ? (
                <span className="shrink-0 text-[9px] font-semibold text-[#4fb477]">L{selectedTile.upgradeLevel}</span>
              ) : null}
            </div>
            <div className="truncate text-[10px] text-[#9896a3] tabular-nums">
              {subLabel}
              {canBuy ? ` · $${selectedTile.price}` : ''}
            </div>
          </button>

          {!state.prison && (
            <button
              type="button"
              disabled={isHere || isMoving || !selectedTile.isWalkable || Boolean(state.pendingAmbush)}
              onClick={() => handleTravelTo(selectedTile)}
              className={`h-8 shrink-0 border px-2.5 text-[10px] font-semibold whitespace-nowrap ${
                isHere || !selectedTile.isWalkable
                  ? 'border-[#262632] bg-[#0a0a0c] text-[#6c6a76]'
                  : 'border-[#d8d4c8] bg-[#d8d4c8] text-[#0a0a0c] active:bg-[#ecebe4] disabled:opacity-50'
              }`}
            >
              {!selectedTile.isWalkable ? 'Water' : isHere ? 'Here' : isMoving ? '…' : 'Go'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileLandmarksOpen(false);
              setMobileTileExpanded(true);
            }}
            aria-label="Expand block options"
            className="flex h-8 shrink-0 items-center gap-0.5 border border-[#262632] bg-[#18181f] px-2 text-[10px] font-medium text-[#d8d4c8]"
          >
            <ChevronUp className="h-3.5 w-3.5" />
            <span>More</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedTileId(null)}
            aria-label="Close block bar"
            className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

    return (
      <div
        className={
          floating
            ? 'absolute right-2 bottom-2 left-2 z-20 max-h-[46vh] overflow-y-auto border border-[#262632] bg-[#111115]/96 px-3 pt-2.5 pb-3 backdrop-blur-sm lg:hidden'
            : 'flex flex-col gap-3 p-4'
        }
      >
        <div className={`flex items-start justify-between gap-2 ${floating ? 'sticky -top-2.5 z-10 -mx-3 -mt-2.5 mb-1 border-b border-[#262632] bg-[#111115]/98 px-3 py-2' : ''}`}>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[#ecebe4]">{selectedTile.label}</h3>
            <p className="mt-0.5 text-[10px] text-[#9896a3] tabular-nums">
              {selectedTile.bridgeOverWater
                ? 'River Bridge'
                : selectedTile.isWater
                  ? 'Waterway'
                  : selectedTile.isRoad
                    ? `${selectedTile.roadType ?? 'street'} road`
                    : ZONE_META[selectedTile.zone].label}
              {selectedTile.patchName &&
              selectedTile.patchName !== selectedTile.label &&
              selectedTile.patchName !== district?.name
                ? ` · ${selectedTile.patchName}`
                : ''}
              {district ? ` · ${district.name}` : ''} · ({selectedTile.col},{selectedTile.row})
            </p>
            <p className="mt-0.5 text-[9px] text-[#6c6a76] tabular-nums">
              heat {selectedTile.heatLevel ?? selectedTile.heat} · traffic {selectedTile.footTraffic ?? 0} · vis {selectedTile.visibility ?? 50}
              {selectedTile.lotWidth && selectedTile.lotHeight && (selectedTile.lotWidth > 1 || selectedTile.lotHeight > 1)
                ? ` · ${selectedTile.lotWidth}×${selectedTile.lotHeight} lot`
                : ''}
            </p>
            {!floating && (
              <p className="mt-0.5 truncate font-mono text-[9px] text-[#5c5a66]">{selectedTile.assetKey}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {tGang ? (
              <span className="text-[10px] font-semibold" style={{ color: tGang.color }}>
                {tGang.name}
              </span>
            ) : isOwned ? (
              <span className="text-[10px] font-semibold text-[#4fb477]">Owned L{selectedTile.upgradeLevel}</span>
            ) : selectedTile.id === state.player.rentedTileId ? (
              <span className="text-[10px] font-semibold text-[#6fa2d4]">Leased</span>
            ) : null}
            {floating && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileTileExpanded(false)}
                  aria-label="Collapse block options"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#18181f] text-[#d8d4c8]"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileTileExpanded(false);
                    setSelectedTileId(null);
                  }}
                  aria-label="Close block options"
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {state.prison ? (
            <button
              type="button"
              onClick={() => setActiveTab('self')}
              className="col-span-2 h-9 border border-[#b23a3a] bg-[#1f1313] px-2 text-[11px] font-semibold text-[#e08282]"
            >
              Locked in County ({state.prison.monthsLeft}m) — Open Pod &amp; Infirmary
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={isHere || isMoving || !selectedTile.isWalkable || Boolean(state.pendingAmbush)}
                onClick={() => handleTravelTo(selectedTile)}
                className={`h-9 border px-2 text-[11px] font-medium whitespace-nowrap ${
                  isHere || !selectedTile.isWalkable
                    ? 'border-[#262632] bg-[#0a0a0c] text-[#6c6a76]'
                    : 'border-[#d8d4c8] bg-[#d8d4c8] text-[#0a0a0c] hover:bg-[#ecebe4] disabled:opacity-50'
                }`}
              >
                {!selectedTile.isWalkable ? 'Waterway' : isHere ? 'Current Block' : isMoving ? 'Traveling…' : 'Travel Here'}
              </button>
              {routeRisk && (
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-1.5 border border-[#262632] bg-[#0a0a0c] px-2 py-1.5 text-[10px]">
                  <span className="flex items-center gap-1.5 tabular-nums">
                    <span
                      className={`font-semibold ${
                        routeRisk.level === 'HOT'
                          ? 'text-[#d96363]'
                          : routeRisk.level === 'TURF'
                            ? 'text-[#d6a754]'
                            : 'text-[#4fb477]'
                      }`}
                    >
                      {routeRisk.level}
                    </span>
                    <span className="text-[#9896a3]">{routeRisk.steps} blocks away</span>
                    {routeRisk.revealGangs && routeRisk.rivalGangTags.length > 0 && (
                      <span className="text-[#d6a754]">· {routeRisk.rivalGangTags.join(', ')}</span>
                    )}
                  </span>
                  {routeRisk.hasRailShortcut && routeRisk.destStop && (
                    <button
                      type="button"
                      disabled={state.player.cash < 5 || isMoving}
                      onClick={() => handleRideRailShortcut(routeRisk.destStop!)}
                      className="border border-[#4a7ba7] bg-[#121c26] px-1.5 py-0.5 text-[10px] font-medium text-[#6fa2d4] hover:border-[#6fa2d4] disabled:opacity-40"
                    >
                      Ride Rail $5
                    </button>
                  )}
                </div>
              )}

              {regionEnabled && state.region && (() => {
                const borderExit = getBorderExitForTile(state, selectedTile);
                if (!borderExit) return null;
                const isWaterDest = isWaterSector(borderExit.target);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRegionKey(borderExit.targetKey);
                      playSfx('click', state.settings.muted);
                    }}
                    className={`col-span-2 h-8 border px-2 text-[10px] font-medium whitespace-nowrap ${
                      isWaterDest
                        ? 'border-[#6fa2d4]/80 bg-[#101c28] text-[#9ecbf0] hover:border-[#6fa2d4]'
                        : 'border-[#d6a754]/80 bg-[#1e180f] text-[#e8c67a] hover:border-[#d6a754]'
                    }`}
                  >
                    {isWaterDest
                      ? `Ferry / Sea Ops → ${borderExit.target.name}`
                      : `Cross Border → ${borderExit.target.name} (${borderExit.target.kind})`}
                  </button>
                );
              })()}

              {!isHere ? (
                <div className="col-span-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-2 text-[10px] text-[#9896a3]">
                  Go to this block to unlock local actions, deals, and services.
                </div>
              ) : (
                <>
                  {tileLeads.map((ld) => (
                    <button
                      key={ld.id}
                      type="button"
                      onClick={() => {
                        const r = claimBlockLead(state, ld.id);
                        setState(r.state);
                        setToast(r.msg);
                        playSfx(r.ok ? 'milestone' : 'click', state.settings.muted);
                      }}
                      className="col-span-2 flex h-9 items-center justify-between gap-2 border border-[#d6a754] bg-[#211a10] px-2.5 text-[11px] font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
                    >
                      <span className="truncate">◆ Claim: {ld.title}</span>
                      <span className="shrink-0 text-[10px] text-[#d6a754]">{ld.rewardHint}</span>
                    </button>
                  ))}

              {canBuy ? (
                <button
                  type="button"
                  onClick={() => handleBuyProperty(selectedTile)}
                  className="h-9 border border-[#2e8b57] bg-[#14251c] px-2 text-[11px] font-medium text-[#d8d4c8] hover:bg-[#1b3326] tabular-nums"
                >
                  Buy ${getEffectivePropertyPrice(selectedTile.price, state.player.nextPropDiscountPct ?? 0).finalPrice}
                </button>
              ) : isOwned && prop && prop.upgradeLevel < 3 ? (
                <button
                  type="button"
                  onClick={() => handleUpgradeProperty(selectedTile.id)}
                  className="h-9 border border-[#c8963e] bg-[#211a10] px-2 text-[11px] font-medium text-[#d8d4c8] tabular-nums"
                >
                  Upgrade L{prop.upgradeLevel + 1} (${(prop.upgradeLevel + 1) * 180})
                </button>
              ) : (
                <button type="button" disabled className="h-9 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#6c6a76]">
                  {isOwned ? 'Maxed L3' : selectedTile.isWater ? 'Water' : 'City Tile'}
                </button>
              )}

              {!isOwned && (() => {
                const leaseQuote = getResidentialLeaseQuote(state, selectedTile);
                if (!leaseQuote.ok) return null;
                return (
                  <button
                    type="button"
                    onClick={() => handleRentTile(selectedTile)}
                    className="col-span-2 h-8 border border-[#6fa2d4] bg-[#141d26] px-2 text-[10px] font-medium text-[#ecebe4] tabular-nums"
                  >
                    Lease Unit (${leaseQuote.deposit} move-in · ${leaseQuote.monthlyRent}/mo)
                  </button>
                );
              })()}

              {isOwned && prop && (
                <>
                  <button
                    type="button"
                    disabled={prop.isFront}
                    onClick={() => handleToggleFront(selectedTile.id)}
                    className={`col-span-2 h-8 border px-2 text-[10px] font-medium ${
                      prop.isFront
                        ? 'border-[#4a7ba7]/60 bg-[#121c26] text-[#6fa2d4]'
                        : 'border-[#4a7ba7] bg-[#141d26] text-[#ecebe4] hover:border-[#6fa2d4]'
                    }`}
                  >
                    {prop.isFront ? 'Business Front Active (-3 heat/mo · 0% deposit fee)' : 'Convert to Business Front ($180)'}
                  </button>
                  {prop.isFront && (
                    <button
                      type="button"
                      disabled={prop.lastWashTurn === state.turn || state.player.cash <= 0}
                      onClick={() => {
                        const r = washAtFrontProperty(state, selectedTile.id);
                        setState(r.state);
                        setToast(r.msg);
                        playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                      }}
                      className="col-span-2 h-8 border border-[#4fb477] bg-[#132018] px-2 text-[10px] font-medium text-[#ecebe4] hover:border-[#ecebe4] disabled:opacity-40 tabular-nums"
                    >
                      {prop.lastWashTurn === state.turn
                        ? 'Front Register Washed (Done)'
                        : `Wash Cash at Front (0% fee · up to $${getFrontWashCap(state)})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSellProperty(selectedTile.id)}
                    className="col-span-2 h-8 border border-[#5a2828] bg-[#1a1111] px-2 text-[10px] font-medium text-[#e08282] hover:border-[#d96363] tabular-nums"
                  >
                    Sell Property (+$
                    {Math.round(
                      (prop.purchasePrice +
                        (prop.upgradeLevel === 1 ? 180 : prop.upgradeLevel === 2 ? 540 : prop.upgradeLevel === 3 ? 1080 : 0) +
                        (prop.isFront ? 120 : 0)) *
                        (0.8 + Math.min(0.2, (state.player.skills?.business ?? 8) * 0.0025))
                    )}
                    )
                  </button>
                </>
              )}

              {isOwned && !selectedTile.isHome && (
                <button
                  type="button"
                  onClick={() => handleMoveHome(selectedTile)}
                  className="col-span-2 h-9 border border-[#4fb477] bg-[#122118] text-[11px] text-[#ecebe4]"
                >
                  {selectedTile.zone === 'suburbs' ? 'Move Home to Suburbs' : 'Set as Home Tile'}
                </button>
              )}

              {tGang && (
                <button
                  type="button"
                  disabled={
                    Boolean(state.pendingAmbush) ||
                    !canUseTurnAction(state, `tile:tax:${selectedTile.id}`, 1) ||
                    !canUseTurnAction(state, 'tile:tax_total', 2)
                  }
                  onClick={() => handleTaxCorner(selectedTile)}
                  className="col-span-2 h-9 border border-[#262632] bg-[#18181f] text-[11px] text-[#ecebe4] hover:border-[#7c5cbf] disabled:opacity-40"
                >
                  {!canUseTurnAction(state, `tile:tax:${selectedTile.id}`, 1)
                    ? 'Corner Taxed (Done)'
                    : !canUseTurnAction(state, 'tile:tax_total', 2)
                      ? 'Corner Limit Reached (2/2)'
                      : state.player.gangId === tGang.id
                        ? 'Tax Corner (+cash / +clout)'
                        : 'Spin Block (+cash / +heat)'}
                </button>
              )}

              {!tGang && state.player.gangId && isClaimableOpenTile(selectedTile) && (() => {
                const pGang = state.gangs.find((g) => g.id === state.player.gangId);
                const canClaim = canUseTurnAction(state, 'gang:claim_block', 1);
                if (!pGang) return null;
                return (
                  <button
                    type="button"
                    disabled={!canClaim || state.player.cash + state.player.bank < 60}
                    onClick={() => handleGangOp('claim_block', undefined, undefined, selectedTile.id)}
                    className="col-span-2 h-9 border border-[#4fb477]/80 bg-[#132018] text-[11px] font-medium text-[#ecebe4] hover:border-[#ecebe4] disabled:opacity-40"
                  >
                    {canClaim ? `Claim Block for ${pGang.tag} ($60)` : 'Block Claimed (Done)'}
                  </button>
                );
              })()}

              {tGang && state.player.gangId && tGang.id !== state.player.gangId && (() => {
                const pGang = state.gangs.find((g) => g.id === state.player.gangId);
                const canHit = canUseTurnAction(state, 'gang:hit_turf', 1);
                if (!pGang) return null;
                return (
                  <button
                    type="button"
                    disabled={!canHit}
                    onClick={() => handleGangOp('hit_turf', tGang.id, undefined, selectedTile.id)}
                    className="col-span-2 h-9 border border-[#b23a3a] bg-[#1f1313] text-[11px] font-medium text-[#f0a3a3] hover:border-[#d96363] disabled:opacity-40"
                  >
                    {canHit ? `Hit Block for ${pGang.tag}` : 'Turf Hit (Done)'}
                  </button>
                );
              })()}

              {isRacketEligibleTile(selectedTile) && (!tGang || tGang.id === state.player.gangId) && (() => {
                const existingRacket = (state.rackets ?? []).find((r) => r.tileId === selectedTile.id);
                const estCut = clamp(Math.round(55 + (selectedTile.footTraffic ?? 45) * 0.85 + (selectedTile.zone === 'downtown' ? 28 : 0)), 65, 165);
                if (existingRacket) {
                  const canSq = canUseTurnAction(state, 'racket:squeeze', 1);
                  return (
                    <button
                      type="button"
                      disabled={!canSq}
                      onClick={() => handleSqueezeRacket(selectedTile.id)}
                      className="col-span-2 h-8 border border-[#d6a754] bg-[#211a10] text-[10px] font-medium text-[#d6a754] disabled:opacity-40"
                    >
                      {canSq ? `Squeeze Racket Early (~$${Math.round(existingRacket.monthlyCut * 1.45)})` : `Racket Active (+$${existingRacket.monthlyCut}/mo)`}
                    </button>
                  );
                }
                const canSet = canUseTurnAction(state, 'racket:setup', 1) && (state.rackets ?? []).length < 4;
                return (
                  <button
                    type="button"
                    disabled={!canSet}
                    onClick={() => handleEstablishRacket(selectedTile.id)}
                    className="col-span-2 h-8 border border-[#c8963e]/70 bg-[#1a150e] text-[10px] font-medium text-[#d6a754] hover:border-[#ecebe4] disabled:opacity-40"
                  >
                    {canSet ? `Run Protection Racket (+$${estCut}/mo)` : (state.rackets ?? []).length >= 4 ? 'Rackets Full (4/4)' : 'Racket Setup (Done)'}
                  </button>
                );
              })()}

              {tGang && state.player.gangId !== tGang.id && (() => {
                const curG = state.player.gangId ? state.gangs.find((g) => g.id === state.player.gangId) : undefined;
                const setRel = curG ? getSetTransferRelation(curG, tGang) : null;
                return (
                  <button
                    type="button"
                    onClick={() => handleAttemptJoinGang(tGang.id)}
                    className="col-span-2 flex h-9 items-center justify-center gap-1.5 border bg-[#16131f] px-2 text-[10px] text-[#ecebe4]"
                    style={{ borderColor: setRel?.isOnGoodTerms ? '#2e8b57' : tGang.color }}
                  >
                    {setRel?.isOnGoodTerms ? (
                      <>
                        <span className="text-[#4fb477]">Transfer to {tGang.tag}:</span>
                        <span className="text-[#d8d4c8]">{setRel.relationLabel} (Safe)</span>
                      </>
                    ) : (
                      <>
                        <span>Seek {tGang.tag} Initiation:</span>
                        <span className="text-[#d8d4c8]">{INITIATION_LABELS[tGang.initiationType].name}</span>
                      </>
                    )}
                  </button>
                );
              })()}

              {selectedTile.landmark === 'barber' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('self');
                    setSelfSubTab('profile');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#7c5cbf] bg-[#1e182b] text-[11px] text-[#ecebe4]"
                >
                  <Scissors className="h-3.5 w-3.5" /> Open Barber Chair ($25)
                </button>
              )}

              {selectedTile.landmark === 'pawn' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('self');
                    setSelfSubTab('gear');
                    setGearSection('armory');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#c8963e] bg-[#211a10] text-[11px] text-[#ecebe4]"
                >
                  <Swords className="h-3.5 w-3.5 text-[#d6a754]" /> Goldline Pawn / Armory
                </button>
              )}

              {selectedTile.landmark === 'warehouse' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('self');
                    setSelfSubTab('gear');
                    setGearSection('armory');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#b23a3a] bg-[#1f1313] text-[11px] text-[#e08282]"
                >
                  <Swords className="h-3.5 w-3.5" /> Back-Alley Plug (Illegal Iron)
                </button>
              )}

              {selectedTile.landmark === 'autoshop' && (() => {
                const impCar = state.player.vehicles.find((v) => v.impounded);
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('self');
                        setSelfSubTab('gear');
                        setGearSection('assets');
                      }}
                      className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#141d26] text-[11px] text-[#6fa2d4]"
                    >
                      <Car className="h-3.5 w-3.5" /> Garage &amp; Vehicles
                    </button>
                    {activeVehicle && (activeVehicle.tuneLevel ?? 0) < 2 && (
                      <button
                        type="button"
                        onClick={() => handleTuneVehicle(activeVehicle.id, true)}
                        className="col-span-2 h-8 border border-[#c8963e] bg-[#211a10] text-[10px] font-medium text-[#d6a754] tabular-nums"
                      >
                        Tune {activeVehicle.name} S{(activeVehicle.tuneLevel ?? 0) + 1} (${getVehicleTuneCost(state)})
                      </button>
                    )}
                    {activeVehicle && activeVehicle.hot && (
                      <button
                        type="button"
                        disabled={!canUseTurnAction(state, 'clean:replate', 1)}
                        onClick={() => {
                          const r = replateVehicle(state, activeVehicle.id, { requirePresence: true });
                          setState(r.state);
                          setToast(r.msg);
                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                        }}
                        className="col-span-2 h-8 border border-[#6fa2d4] bg-[#121c26] text-[10px] font-medium text-[#6fa2d4] disabled:opacity-40"
                      >
                        Re-Plate Hot {activeVehicle.name} ($110)
                      </button>
                    )}
                    {activeVehicle && (
                      <button
                        type="button"
                        disabled={!canUseTurnAction(state, 'clean:chop', 1)}
                        onClick={() => {
                          const r = chopVehicle(state, activeVehicle.id, { requirePresence: true });
                          setState(r.state);
                          setToast(r.msg);
                          playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                        }}
                        className="col-span-2 h-8 border border-[#c8963e]/70 bg-[#211a10] text-[10px] font-medium text-[#d6a754] disabled:opacity-40"
                      >
                        Chop {activeVehicle.name} (~${Math.max(40, Math.round(activeVehicle.value * 0.74 * (getActiveSectorKind(state) === 'town' ? 1.15 : 1) * clamp((activeVehicle.condition ?? 100) / 100, 0.45, 1)))})
                      </button>
                    )}
                    {impCar && (
                      <button
                        type="button"
                        onClick={() => handleReclaimImpound(impCar.id)}
                        className="col-span-2 h-8 border border-[#b23a3a] bg-[#1f1313] text-[10px] font-medium text-[#e08282]"
                      >
                        Reclaim Impounded {impCar.name} ($240)
                      </button>
                    )}
                  </>
                );
              })()}

              {selectedTile.landmark === 'laundromat' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'life:launder', 2)}
                  onClick={() => handleLaunderCash(120, true)}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#141d26] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#6fa2d4]" />
                  {canUseTurnAction(state, 'life:launder', 2)
                    ? `Launder Street Cash ($120 · ${2 - getTurnActionCount(state, 'life:launder')}/2)`
                    : 'Laundered 2/2 This Month'}
                </button>
              )}

              {(selectedTile.landmark === 'courthouse' || selectedTile.landmark === 'stash_house') && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'clean:fixer', 1)}
                  onClick={handleScrubTrail}
                  className="col-span-2 flex h-8 items-center justify-center gap-1 border border-[#6fa2d4] bg-[#121c26] text-[10px] font-medium text-[#6fa2d4] disabled:opacity-40"
                >
                  {canUseTurnAction(state, 'clean:fixer', 1) ? 'Scrub Open Trail — Fixer ($180)' : 'Fixer Used (Done)'}
                </button>
              )}

              {selectedTile.landmark === 'courthouse' && (
                <button
                  type="button"
                  disabled={(state.player.criminalRecord?.length ?? 0) === 0}
                  onClick={handleExpunge}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#d6a754] bg-[#211a10] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Gavel className="h-3.5 w-3.5 text-[#d6a754]" />
                  {(state.player.criminalRecord?.length ?? 0) > 0 ? 'Expunge Record ($650)' : 'Record Clean'}
                </button>
              )}

              {selectedTile.landmark === 'bank' && (
                <>
                  <button
                    type="button"
                    disabled={activeCrisisKind === 'solar_emp'}
                    onClick={() => handleBankTransfer('deposit', 100)}
                    className="h-8 border border-[#4a7ba7] bg-[#141d26] text-[10px] font-medium text-[#ecebe4] disabled:opacity-40"
                    title={activeCrisisKind === 'solar_emp' ? 'Electronic banking offline during Solar EMP' : undefined}
                  >
                    {activeCrisisKind === 'solar_emp' ? 'Grid Down' : 'Deposit $100'}
                  </button>
                  <button
                    type="button"
                    disabled={activeCrisisKind === 'solar_emp'}
                    onClick={() => handleLoan('borrow', 500)}
                    className="h-8 border border-[#6fa2d4] bg-[#141d26] text-[10px] font-medium text-[#6fa2d4] disabled:opacity-40"
                  >
                    Borrow $500
                  </button>
                </>
              )}

              {selectedTile.landmark === 'studio' && (() => {
                const relSpec = MUSIC_RELEASE_CATALOG[studioFormat];
                const relCost = relSpec.cost + (studioFeature ? 110 : 0);
                const canDrop = canUseTurnAction(state, 'music:release', 1);
                const canCypher = canUseTurnAction(state, 'music:cypher', 1);
                const rivalGangs = state.gangs.filter((g) => g.isActive && g.id !== state.player.gangId);
                return (
                  <div className="col-span-2 space-y-1.5 border border-[#7c5cbf]/50 bg-[#14111d] p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-[#d5c6f2]">Studio Release &amp; Booth</span>
                      <span className="text-[#9896a3] tabular-nums">Music {state.player.skills?.music ?? 8} · Streak {state.player.cypherStreak ?? 0}</span>
                    </div>
                    <div className="grid grid-cols-3 border border-[#262632] bg-[#0a0a0c]">
                      {(['single', 'mixtape', 'ep'] as MusicReleaseFormat[]).map((fmt, idx) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setStudioFormat(fmt)}
                          className={`h-7 text-[10px] font-medium ${idx > 0 ? 'border-l border-[#262632]' : ''} ${
                            studioFormat === fmt ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
                          }`}
                        >
                          {MUSIC_RELEASE_CATALOG[fmt].label} ${MUSIC_RELEASE_CATALOG[fmt].cost}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      maxLength={32}
                      value={studioTitle}
                      onChange={(e) => setStudioTitle(e.target.value)}
                      placeholder="Track / project title (optional)"
                      className="h-7 w-full border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#ecebe4] placeholder-[#6c6a76] focus:border-[#7c5cbf] focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStudioFeature((f) => !f)}
                        className={`h-7 border px-2 text-[10px] ${
                          studioFeature ? 'border-[#c8963e] bg-[#211a10] text-[#d6a754]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        {studioFeature ? 'Feature Added (+$110)' : 'Add Feature (+$110)'}
                      </button>
                      <select
                        aria-label="Diss target"
                        value={studioDissGangId}
                        onChange={(e) => setStudioDissGangId(e.target.value)}
                        className="h-7 border border-[#262632] bg-[#0a0a0c] px-1.5 text-[10px] text-[#ecebe4]"
                      >
                        <option value="">Clean Drop (No Diss)</option>
                        <option value="__local__">Diss Local Artist</option>
                        {rivalGangs.map((g) => (
                          <option key={g.id} value={g.id}>Diss {g.tag} ({g.name})</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={!canDrop}
                        onClick={() => {
                          const res = recordMusicRelease(state, {
                            format: studioFormat,
                            customTitle: studioTitle,
                            withFeature: studioFeature,
                            dissTargetGangId: studioDissGangId && studioDissGangId !== '__local__' ? studioDissGangId : null,
                            dissArtistName: studioDissGangId === '__local__' ? 'Local Camp' : null,
                          });
                          setState(res.state);
                          setToast(res.msg);
                          if (res.ok) setStudioTitle('');
                          playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
                        }}
                        className="col-span-2 h-8 border border-[#7c5cbf] bg-[#231b35] px-2 text-[10px] font-semibold text-[#ecebe4] disabled:opacity-40"
                      >
                        {canDrop ? `Drop ${relSpec.label} ($${relCost})` : 'Dropped (Done)'}
                      </button>
                      <button
                        type="button"
                        disabled={!canCypher}
                        onClick={() => {
                          const res = runStreetCypher(state, selectedTile.label);
                          setState(res.state);
                          setToast(res.msg);
                          playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                        }}
                        className="h-8 border border-[#4fb477]/70 bg-[#132018] px-1.5 text-[10px] text-[#4fb477] disabled:opacity-40"
                      >
                        {canCypher ? 'Cypher' : 'Done'}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={
                        !canUseTurnAction(state, 'skill:music', 1) ||
                        !canUseTurnAction(state, 'skill:practice', 2) ||
                        (state.player.skills?.music ?? 0) >= 100
                      }
                      onClick={() => handlePracticeSkill('music')}
                      className="h-7 w-full border border-[#4a7ba7] bg-[#141d26] text-[10px] font-medium text-[#6fa2d4] disabled:opacity-40"
                    >
                      {canUseTurnAction(state, 'skill:music', 1) ? 'Train Music ($35)' : 'Train Music (Done)'}
                    </button>
                    {getActiveSectorKind(state) === 'city' && !state.player.labelDealActive && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = signCityLabelDeal(state);
                          setState(r.state);
                          setToast(r.msg);
                          playSfx(r.ok ? 'milestone' : 'click', state.settings.muted);
                        }}
                        className="h-7 w-full border border-[#d6a754] bg-[#211a10] text-[10px] font-semibold text-[#d6a754] hover:border-[#ecebe4]"
                      >
                        City Unlock: Sign Label Deal (1.45× Royalties)
                      </button>
                    )}
                    {state.player.labelDealActive && (
                      <div className="border border-[#d6a754]/50 bg-[#18140e] px-2 py-1 text-center text-[10px] text-[#d6a754]">
                        Label Deal Active (1.45× Royalties)
                      </div>
                    )}
                  </div>
                );
              })()}

              {(selectedTile.landmark === 'court' ||
                selectedTile.landmark === 'park' ||
                (selectedTile.zone === 'park' && !selectedTile.isWater && !selectedTile.isRoad)) && (
                <div className="col-span-2 grid grid-cols-2 gap-1.5">
                  {selectedTile.landmark === 'court' && (
                    <button
                      type="button"
                      disabled={!canUseTurnAction(state, 'tile:ball', 1)}
                      onClick={() => {
                        const updated = pickupBallAction(state);
                        if (updated === state) return setToast('Already ran pickup ball this month.');
                        playSfx('click', state.settings.muted);
                        setState(updated);
                        setToast('Ran pickup ball (-10 stress)');
                      }}
                      className="flex h-9 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[10px] text-[#ecebe4] disabled:opacity-40"
                    >
                      <Flame className="h-3.5 w-3.5 text-[#4fb477]" />
                      {canUseTurnAction(state, 'tile:ball', 1) ? 'Pickup Ball' : 'Ball (Done)'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canUseTurnAction(state, 'music:cypher', 1)}
                    onClick={() => {
                      const res = runStreetCypher(state, selectedTile.label);
                      setState(res.state);
                      setToast(res.msg);
                      playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                    }}
                    className={`${selectedTile.landmark === 'court' ? '' : 'col-span-2'} flex h-9 items-center justify-center gap-1 border border-[#7c5cbf] bg-[#1e182b] text-[10px] text-[#d5c6f2] disabled:opacity-40`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#a385e0]" />
                    {canUseTurnAction(state, 'music:cypher', 1) ? 'Run Street Cypher (Free)' : 'Cypher (Done)'}
                  </button>
                </div>
              )}

              {selectedTile.landmark === 'precinct' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'life:bribe_heat', 1)}
                  onClick={() => handleLifeActivity('bribe_heat')}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#c8963e] bg-[#211a10] text-[11px] text-[#d6a754] disabled:opacity-40"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {canUseTurnAction(state, 'life:bribe_heat', 1) ? 'Bribe Desk Sergeant ($130)' : 'Desk Paid Off (Done)'}
                </button>
              )}

              {selectedTile.landmark === 'clinic' && (
                <>
                  {!state.player.dnaTestDone && (
                    <button type="button" onClick={handleDnaTest} className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#14202b] text-[11px] text-[#ecebe4]">
                      <Dna className="h-3.5 w-3.5" /> DNA Ancestry Test ($160)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canUseTurnAction(state, 'life:doctor', 1)}
                    onClick={() => handleLifeActivity('doctor')}
                    className="col-span-2 flex h-8 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[10px] text-[#ecebe4] disabled:opacity-40"
                  >
                    <Activity className="h-3.5 w-3.5 text-[#4fb477]" />
                    {canUseTurnAction(state, 'life:doctor', 1)
                      ? `Full Checkup & Meds ($${getKarmaPrice(65, state.player.karma ?? 0, 'clean')})`
                      : 'Checkup Done This Month'}
                  </button>
                  {(state.player.injuries?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      disabled={!canUseTurnAction(state, 'body:rehab', 1)}
                      onClick={() => handleBodyAction('rehab_pt')}
                      className="col-span-2 h-8 border border-[#4a7ba7] bg-[#141d26] text-[10px] text-[#6fa2d4] disabled:opacity-40"
                    >
                      {canUseTurnAction(state, 'body:rehab', 1) ? 'PT Injury Rehab ($140)' : 'Rehab Done This Month'}
                    </button>
                  )}
                </>
              )}

              {selectedTile.landmark === 'diner' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'body:quick_meal', 2) || (state.player.food >= 100 && state.player.hp >= state.player.maxHp)}
                  onClick={() => handleBodyAction('quick_meal')}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#d8d4c8] bg-[#18181f] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Utensils className="h-3.5 w-3.5" />
                  {getTurnActionCount(state, 'body:quick_meal') >= 2
                    ? 'Diner Plates (2/2 Done)'
                    : `Grab Diner Plate ($${getMealActionCost(15)} · ${2 - getTurnActionCount(state, 'body:quick_meal')}/2)`}
                </button>
              )}

              {selectedTile.landmark === 'gym' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('self');
                    setSelfSubTab('body');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[11px] text-[#ecebe4]"
                >
                  <Dumbbell className="h-3.5 w-3.5 text-[#4fb477]" /> Open Gym &amp; Body Lab
                </button>
              )}

              {activePoi === 'liquor' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'poi:liquor', 1)}
                  onClick={() => {
                    const res = liquorScratchAction(state);
                    setState(res.state);
                    setToast(res.msg);
                    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#7c5cbf] bg-[#1e182b] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#a385e0]" />
                  {canUseTurnAction(state, 'poi:liquor', 1) ? 'Liquor & Scratch-Off ($35)' : 'Scratcher Played (Done)'}
                </button>
              )}

              {activePoi === 'bar' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'poi:bar', 1)}
                  onClick={() => {
                    const res = barPourAction(state);
                    setState(res.state);
                    setToast(res.msg);
                    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#7c5cbf] bg-[#1e182b] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Flame className="h-3.5 w-3.5 text-[#a385e0]" />
                  {canUseTurnAction(state, 'poi:bar', 1) ? 'Midnight Lounge Pour ($45)' : 'Lounge Pour (Done)'}
                </button>
              )}

              {activePoi === 'gas_station' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'tile:gas', 1)}
                  onClick={() => {
                    if (state.player.cash < 45) return setToast('Need $45.');
                    const updated = gasStationAction(state);
                    if (updated === state) return setToast('Already fueled up this month.');
                    playSfx('coin', state.settings.muted);
                    setState(updated);
                    setToast('Fuel & corner snacks (+20 food)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Car className="h-3.5 w-3.5 text-[#4fb477]" />
                  {canUseTurnAction(state, 'tile:gas', 1) ? 'Quick Gas & Snacks ($45)' : 'Fueled Up (Done)'}
                </button>
              )}

              {activePoi === 'stash_house' && (() => {
                const st = state.player.drugStash ?? { herb: 0, pills: 0, hard: 0 };
                const buysLeft = Math.max(0, 3 - getTurnActionCount(state, 'drug:buy'));
                return (
                  <div className="col-span-2 space-y-1.5 border border-[#5a2828] bg-[#161012] p-2">
                    <div className="flex items-center justify-between text-[10px] tabular-nums">
                      <span className="font-semibold text-[#d6a754]">Back-Alley Stash Re-Up</span>
                      <span className="text-[#9896a3]">
                        Held {st.herb}L · {st.pills}P · {st.hard}H · {buysLeft}/3 left
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['herb', 'pills', 'hard'] as DrugTierId[]).map((tier) => {
                        const spec = DRUG_TIER_CATALOG[tier];
                        const cost = getDrugWholesalePrice(state, tier);
                        return (
                          <button
                            key={tier}
                            type="button"
                            disabled={buysLeft <= 0 || state.player.cash < cost}
                            onClick={() => {
                              const r = buyDrugWholesale(state, tier);
                              setState(r.state);
                              setToast(r.msg);
                              playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                            }}
                            className="h-8 border border-[#c8963e]/70 bg-[#211a10] px-1 text-[10px] text-[#ecebe4] tabular-nums disabled:opacity-40"
                          >
                            +{spec.packUnits} {spec.shortName} ${cost}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!canUseTurnAction(state, 'poi:stash_heat', 1)}
                        onClick={() => {
                          const res = stashCoolHeatAction(state);
                          setState(res.state);
                          setToast(res.msg);
                          playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                        }}
                        className="h-8 border border-[#b23a3a] bg-[#1f1313] text-[10px] text-[#e08282] disabled:opacity-40"
                      >
                        {canUseTurnAction(state, 'poi:stash_heat', 1) ? 'Cool Heat ($450)' : 'Heat Tucked (Done)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('self');
                          setSelfSubTab('ledger');
                        }}
                        className="h-8 border border-[#c8963e] bg-[#211a10] text-[10px] text-[#d6a754]"
                      >
                        Flip / Manage Stash
                      </button>
                    </div>
                  </div>
                );
              })()}

              {(activePoi === 'factory' || activePoi === 'dock') && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'tile:labor', 1)}
                  onClick={() => {
                    const kind = activePoi === 'dock' ? 'dock' : 'factory';
                    const pay = kind === 'dock' ? 580 : 490;
                    const updated = laborShiftAction(state, kind, selectedTile.label);
                    if (updated === state) return setToast('Already worked a labor shift this month.');
                    playSfx('coin', state.settings.muted);
                    setState(updated);
                    setToast(`${kind === 'dock' ? 'Pier gig' : 'Factory shift'} ~$${pay}`);
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#c8963e] bg-[#211a10] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Briefcase className="h-3.5 w-3.5 text-[#c8963e]" />
                  {!canUseTurnAction(state, 'tile:labor', 1)
                    ? 'Shift Worked (Done)'
                    : activePoi === 'dock'
                      ? 'Unload Harbor Cargo (~$580)'
                      : 'Work Foundry Shift (~$490)'}
                </button>
              )}

              {activePoi === 'dock' && regionEnabled && state.region && (() => {
                const waterNeighbor = REGION_SLOTS
                  .map((sl) => state.region!.sectors[sl.key])
                  .find((s) => s && isAdjacentKeys(activeSectorKey, s.key) && isWaterSector(s));
                if (!waterNeighbor) return null;
                return (
                  <div className="col-span-2 space-y-1.5 border border-[#4a7ba7]/60 bg-[#101822] p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-[#9ecbf0]">Harbor Slip &amp; Sea Ops</span>
                      <span className="text-[#9896a3]">{waterNeighbor.name}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRegionSeaAction(waterNeighbor.key, 'lay_low')}
                        className="h-8 border border-[#4a7ba7] bg-[#14202c] px-1.5 text-[10px] font-medium text-[#ecebe4] hover:border-[#6fa2d4]"
                      >
                        Lay Low Offshore
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegionSeaAction(waterNeighbor.key, 'dump_hot_evidence')}
                        className="h-8 border border-[#6fa2d4]/70 bg-[#121c26] px-1.5 text-[10px] font-medium text-[#9ecbf0] hover:border-[#ecebe4]"
                      >
                        Dump Evidence
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRegionKey(waterNeighbor.key)}
                      className="h-7 w-full border border-[#d6a754]/70 bg-[#1a150e] text-[10px] font-medium text-[#d6a754] hover:border-[#d6a754]"
                    >
                      Open Boat Slip &amp; Cargo Routes
                    </button>
                  </div>
                );
              })()}

              {activePoi === 'strip_mall' && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'poi:strip_mall', 1)}
                  onClick={() => {
                    const res = stripMallAction(state);
                    setState(res.state);
                    setToast(res.msg);
                    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#141d26] text-[11px] text-[#ecebe4] disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#6fa2d4]" />
                  {canUseTurnAction(state, 'poi:strip_mall', 1) ? 'Shop Avenue Gear ($180)' : 'Shopped Fit (Done)'}
                </button>
              )}

              {(activePoi === 'transit_hub' || activePoi === 'rail_stop') && (() => {
                const rail = state.city.railLine;
                const stops = rail?.stops ?? [];
                const otherStops = stops.filter((st) => st.tileId !== selectedTile.id);
                const legacyFallback =
                  otherStops.length === 0
                    ? state.pois.find(
                        (p) => (p.poiType === 'transit_hub' || p.poiType === 'rail_stop' || p.poiType === 'bank') && p.tileId !== selectedTile.id
                      ) ?? null
                    : null;
                const regionalDepartures =
                  regionEnabled && state.region
                    ? REGION_SLOTS.filter((sl) => isAdjacentKeys(state.region!.activeSectorKey, sl.key))
                        .map((sl) => {
                          const sec = state.region!.sectors[sl.key];
                          const quote = sec && !isWaterSector(sec)
                            ? getCrossingOptions(state, sl.key).find((o) => o.method === 'rail' && o.available)
                            : undefined;
                          return sec && quote ? { sec, quote } : null;
                        })
                        .filter((x): x is NonNullable<typeof x> => Boolean(x))
                    : [];
                const shapeLabel =
                  rail?.shape === 'l_bend'
                    ? 'L-Bend'
                    : rail?.shape === 's_curve'
                      ? 'S-Curve'
                      : 'Through-Line';

                return (
                  <div className="col-span-2 space-y-1.5 border border-[#4a7ba7]/60 bg-[#121922] p-2">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-semibold text-[#ecebe4] truncate">
                        {rail?.name ?? 'City Rail Transit'}
                      </span>
                      <span className="text-[#9896a3] whitespace-nowrap">
                        {rail ? `${rail.kind === 'commuter' ? 'Commuter' : 'Freight'} · ${shapeLabel}` : 'Platform'}
                      </span>
                    </div>

                    {otherStops.length > 0 && (
                      <div className="space-y-1">
                        {otherStops.map((stop) => (
                          <button
                            key={stop.tileId}
                            type="button"
                            onClick={() => {
                              if (state.player.cash < 5) return setToast('Rail fare is $5.');
                              playSfx('milestone', state.settings.muted);
                              setState((prev) => ({
                                ...prev,
                                player: {
                                  ...prev.player,
                                  cash: prev.player.cash - 5,
                                  tileCol: stop.col,
                                  tileRow: stop.row,
                                },
                              }));
                              setSelectedTileId(stop.tileId);
                              setFocusRequest({ col: stop.col, row: stop.row, nonce: Date.now() });
                              setToast(`Rode ${rail?.name ?? 'rail'} to ${stop.label} ($5)`);
                            }}
                            className="flex h-8 w-full items-center justify-between gap-2 border border-[#2d455e] bg-[#0d1218] px-2 text-[10px] text-[#ecebe4] hover:border-[#6fa2d4]"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <Crosshair className="h-3 w-3 shrink-0 text-[#6fa2d4]" />
                              <span className="truncate">Ride to {stop.label}</span>
                            </span>
                            <span className="shrink-0 font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">$5</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {otherStops.length === 0 && legacyFallback && (
                      <button
                        type="button"
                        onClick={() => {
                          if (state.player.cash < 5) return setToast('Metro fare is $5.');
                          playSfx('milestone', state.settings.muted);
                          setState((prev) => ({
                            ...prev,
                            player: {
                              ...prev.player,
                              cash: prev.player.cash - 5,
                              tileCol: legacyFallback.col,
                              tileRow: legacyFallback.row,
                            },
                          }));
                          setSelectedTileId(legacyFallback.tileId);
                          setFocusRequest({ col: legacyFallback.col, row: legacyFallback.row, nonce: Date.now() });
                          setToast(`Metro express to ${legacyFallback.label} ($5)`);
                        }}
                        className="flex h-8 w-full items-center justify-center gap-1 border border-[#6fa2d4] bg-[#141d26] text-[10px] text-[#ecebe4]"
                      >
                        <Crosshair className="h-3.5 w-3.5 text-[#6fa2d4]" /> Express Rail Transfer ($5)
                      </button>
                    )}

                    {regionalDepartures.length > 0 && (
                      <div className="space-y-1 border-t border-[#262632] pt-1.5">
                        <div className="text-[10px] text-[#9896a3]">Regional Rail Departures</div>
                        {regionalDepartures.map(({ sec, quote }) => (
                          <button
                            key={sec.key}
                            type="button"
                            disabled={Boolean(state.prison && state.prison.monthsLeft > 0) || state.player.cash < quote.cost}
                            onClick={() => handleRegionTravel(sec.key, 'rail')}
                            className="flex h-8 w-full items-center justify-between gap-2 border border-[#3a4a38] bg-[#101610] px-2 text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                          >
                            <span className="truncate">Train to {sec.name} ({sec.key})</span>
                            <span className="shrink-0 font-semibold text-[#d6a754] tabular-nums whitespace-nowrap">
                              ${quote.cost} · Risk {quote.riskPct}%
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {!selectedTile.isRoad && !selectedTile.isWater && selectedTile.isWalkable && (
                <button
                  type="button"
                  disabled={!canUseTurnAction(state, 'tile:meet', 1)}
                  onClick={() => handleMeetAtTile(selectedTile)}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#262632] bg-[#18181f] text-[11px] text-[#d8d4c8] hover:border-[#4fb477] disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#4fb477]" />
                  {canUseTurnAction(state, 'tile:meet', 1) ? 'Meet Someone Here' : 'Met Someone (Done)'}
                </button>
              )}
                </>
              )}
            </>
          )}
        </div>

        {(() => {
          const tileMemorials = state.memorials.filter((m) => m.tileId === selectedTile.id);
          if (tileMemorials.length === 0) return null;
          const canRespect = canUseTurnAction(state, 'tile:respects', 1);
          return (
            <div className="mt-2.5 border border-[#c8963e]/45 bg-[#16130f] p-2.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="flex items-center gap-1 font-semibold text-[#d6a754]">
                  <Flame className="h-3 w-3" /> Street Memorial Shrine
                </span>
                <span className="text-[#9896a3] tabular-nums">{tileMemorials.length} mural{tileMemorials.length === 1 ? '' : 's'}</span>
              </div>
              <div className="mt-1.5 space-y-1.5">
                {tileMemorials.slice(-2).map((mem) => (
                  <div key={mem.id} className="text-[10px] leading-snug">
                    <div className="font-semibold text-[#ecebe4]">
                      {mem.name} <span className="font-normal text-[#9896a3] tabular-nums">· {mem.yearDied}</span>
                    </div>
                    <div className="text-[#9896a3]">
                      {mem.rank}{mem.gangTag ? ` (${mem.gangTag})` : ''} · {mem.cause}
                    </div>
                  </div>
                ))}
              </div>
              {!state.prison && (
                <button
                  type="button"
                  disabled={!canRespect}
                  onClick={() => {
                    if (!canUseTurnAction(state, 'tile:respects', 1)) return;
                    playSfx('turn', state.settings.muted);
                    setState((prev) => {
                      if (!canUseTurnAction(prev, 'tile:respects', 1)) return prev;
                      const next = {
                        ...prev,
                        player: {
                          ...prev.player,
                          stress: clamp(prev.player.stress - 5, 0, 100),
                          clout: prev.player.clout + 1,
                        },
                        turnActions: { ...(prev.turnActions ?? {}) },
                      };
                      recordTurnAction(next, 'tile:respects');
                      return next;
                    });
                    setToast('Paused at the mural candles (-5 stress · +1 clout)');
                  }}
                  className="mt-2 flex h-8 w-full items-center justify-center gap-1 border border-[#c8963e]/60 bg-[#211a10] text-[10px] font-medium text-[#d6a754] hover:border-[#d6a754] disabled:opacity-40"
                >
                  {canRespect ? 'Pay Respects at Mural (-5 stress · +1 clout)' : 'Paid Respects This Month'}
                </button>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  /* ---------------- RENDER FULL APP SHELL ---------------- */

  return (
    <div className="flex h-full w-full flex-col bg-[#0a0a0c] text-[#ecebe4]">
      {/* TOP BAR */}
      <header className={`safe-header relative shrink-0 border-b border-[#262632] bg-[#111115] ${compact ? 'pb-1.5' : 'pb-2'}`}>
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-baseline gap-2 text-[11px] sm:text-xs">
                <span className={`${headingFont} text-lg leading-none text-[#ecebe4] sm:text-xl whitespace-nowrap`}>
                  Block to Brick
                </span>
                <span className="hidden text-[#6c6a76] sm:inline">·</span>
                <span className="hidden text-[#d8d4c8] tabular-nums whitespace-nowrap sm:inline">
                  {formatDate(state.month, state.timeline_year)}
                </span>
                <span className="hidden text-[#6c6a76] sm:inline">·</span>
                <span className="hidden font-semibold text-[#4fb477] tabular-nums whitespace-nowrap sm:inline">
                  ${state.player.cash}
                </span>
                <span className="hidden text-[#6c6a76] sm:inline">·</span>
                <span className="hidden text-[#6fa2d4] tabular-nums sm:inline">Bank ${state.player.bank}</span>
                <span className="hidden text-[#6c6a76] md:inline">·</span>
                <span className="hidden truncate text-[#9896a3] md:inline">{displayRank}</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <PWAInstallButton compact />
                <RadioMiniBar
                  radioSettings={currentRadioSettings}
                  sfxMuted={state.settings.muted}
                  ambientEnabled={state.settings.ambientEnabled ?? true}
                  ambientVolume={state.settings.ambientVolume ?? 0.38}
                  onUpdateRadio={(patch) => {
                    ambientAudio.wake();
                    handleUpdateRadio(patch);
                  }}
                  onUpdateAmbient={(patch) => {
                    ambientAudio.wake();
                    updateSettings(patch);
                  }}
                  onToggleSfxMute={() => updateSettings({ muted: !state.settings.muted })}
                  onOpenRadioSettings={() => openSettingsModal('radio')}
                />
                <button
                  type="button"
                  onClick={() => {
                    setRagOpen(true);
                    setRagSeenTurn(state.turn);
                    playSfx('click', state.settings.muted);
                  }}
                  aria-label="Open The City Rag newspaper"
                  title="The City Rag (Monthly Edition)"
                  className={`flex h-8 items-center gap-1 border px-2 text-[10px] ${
                    state.turn > ragSeenTurn
                      ? 'border-[#c8963e]/70 bg-[#211a10] text-[#d6a754] hover:border-[#d6a754]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]'
                  }`}
                >
                  <Newspaper className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Rag</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRemindersOpen((v) => !v)}
                  aria-label="Toggle reminders"
                  className={`relative flex h-8 items-center gap-1 border px-2 text-[10px] ${
                    reminders.some((r) => r.severity === 'urgent')
                      ? 'border-[#b23a3a] bg-[#211313] text-[#f0a3a3]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8]'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span className="tabular-nums">{reminders.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrophyCategory('all');
                    setTrophyDrawerOpen(true);
                    setUnseenAchievements(0);
                    playSfx('click', state.settings.muted);
                  }}
                  aria-label="Open trophies and perks"
                  title="Trophies & Perks"
                  className={`flex h-8 items-center gap-1 border px-2 text-[10px] tabular-nums ${
                    unseenAchievements > 0
                      ? 'border-[#c8963e]/80 bg-[#211a10] text-[#d6a754] hover:border-[#d6a754]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]'
                  }`}
                >
                  <Trophy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {Object.keys(lifetimeProfile.unlocked).length}/{ACHIEVEMENT_CATALOG.length}
                  </span>
                  <span className="sm:hidden">{Object.keys(lifetimeProfile.unlocked).length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSettingsModal('general')}
                  aria-label="Open settings"
                  className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Mobile Money, Date & Rank strip (always unblocked on narrow screens) */}
            <div className="flex items-center justify-between gap-2 text-[11px] sm:hidden">
              <div className="flex min-w-0 items-center gap-1.5 truncate tabular-nums">
                <span className="font-semibold text-[#4fb477]">Cash ${state.player.cash}</span>
                <span className="text-[#6c6a76]">·</span>
                <span className="text-[#6fa2d4]">Bank ${state.player.bank}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-[10px] tabular-nums">
                <span className="text-[#d8d4c8]">{formatDate(state.month, state.timeline_year)}</span>
                <span className="text-[#6c6a76]">·</span>
                <span className="max-w-[96px] truncate text-[#9896a3]">{displayRank}</span>
              </div>
            </div>
          </div>

          <div data-tour-id="tour-meters" className="grid w-full grid-cols-6 gap-2 lg:max-w-xl">
            {(() => {
              const gearStack = state.player.body?.gearStack ?? 0;
              const hpCol = getDynamicStatColors('hp', state.player.hp, state.player.maxHp, { gearStack });
              const foodCol = getDynamicStatColors('food', state.player.food, 100);
              const cloutCol = getDynamicStatColors('clout', state.player.clout, 260);
              const heatCol = getDynamicStatColors('heat', state.player.heat, 100);
              const stressCol = getDynamicStatColors('stress', state.player.stress, 100);
              const freshCol = getDynamicStatColors('fresh', state.player.fresh, 100);
              return (
                <>
                  <Meter
                    label="HP"
                    value={state.player.hp}
                    max={state.player.maxHp}
                    color={hpCol.barColor}
                    flash={hpCol.critical}
                    icon={<PixelStatIcon id="hp" color={hpCol.iconColor} size={13} flash={hpCol.critical} />}
                  />
                  <Meter
                    label="Food"
                    value={state.player.food}
                    color={foodCol.barColor}
                    icon={<PixelStatIcon id="food" color={foodCol.iconColor} size={13} />}
                  />
                  <Meter
                    label="Clout"
                    value={state.player.clout}
                    max={260}
                    color={cloutCol.barColor}
                    icon={<PixelStatIcon id="clout" color={cloutCol.iconColor} size={13} />}
                  />
                  <Meter
                    label="Heat"
                    value={state.player.heat}
                    color={heatCol.barColor}
                    icon={<PixelStatIcon id="heat" size={13} />}
                  />
                  <Meter
                    label="Stress"
                    value={state.player.stress}
                    color={stressCol.barColor}
                    icon={<PixelStatIcon id="stress" color={stressCol.iconColor} size={13} />}
                  />
                  <Meter
                    label="Fresh"
                    value={state.player.fresh}
                    color={freshCol.barColor}
                    icon={<PixelStatIcon id="fresh" color={freshCol.iconColor} size={13} />}
                  />
                </>
              );
            })()}
          </div>
        </div>

        {/* Actionable Reminders Dropdown */}
        {remindersOpen && (
          <div className="absolute top-full right-3 z-50 mt-1 w-72 max-w-[92vw] border border-[#d8d4c8] bg-[#111115] shadow-2xl sm:right-5">
            <div className="flex items-center justify-between border-b border-[#262632] px-3 py-2 text-[11px] font-semibold text-[#ecebe4]">
              <span>Live Reminders ({reminders.length})</span>
              <button type="button" onClick={() => setRemindersOpen(false)} className="text-[#9896a3] hover:text-[#ecebe4]">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {reminders.length === 0 ? (
              <p className="p-3 text-[11px] text-[#9896a3]">All clear this month.</p>
            ) : (
              <div className="max-h-64 divide-y divide-[#262632] overflow-y-auto">
                {reminders.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleReminderClick(r)}
                    className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-[#18181f]"
                  >
                    <span
                      className={`text-[11px] font-semibold ${
                        r.severity === 'urgent' ? 'text-[#e08282]' : r.severity === 'warn' ? 'text-[#d6a754]' : 'text-[#6fa2d4]'
                      }`}
                    >
                      {r.label}
                    </span>
                    <span className="text-[10px] text-[#9896a3]">{r.detail}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {/* COMPACT TOP CITY CRISIS ALERT STRIP */}
      {state.city.activeCrisis && (() => {
        const ac = state.city.activeCrisis;
        const meta = CRISIS_META[ac.kind];
        return (
          <div
            className="shrink-0 border-b bg-[#120e12] px-3 py-1.5 sm:px-5"
            style={{ borderColor: meta.accent }}
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 text-[11px]">
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-semibold tracking-wider uppercase shrink-0" style={{ color: meta.accent }}>
                  {meta.shortLabel}
                </span>
                <span className="truncate text-[#ecebe4]">{ac.title}</span>
                <span className="hidden text-[10px] text-[#9896a3] sm:inline tabular-nums">
                  · {ac.monthsLeft}m left · Chaos {getChaosScore(state)}%
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-[10px] text-[#9896a3] sm:hidden tabular-nums">
                  {ac.monthsLeft}m · {getChaosScore(state)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('self');
                    setSelfSubTab('ledger');
                    setActionCategory('crisis');
                    playSfx('click', state.settings.muted);
                  }}
                  className="border px-2 py-0.5 text-[10px] font-medium text-[#ecebe4] hover:bg-[#18181f]"
                  style={{ borderColor: meta.accent }}
                >
                  Crisis Ops
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* NON-BLOCKING MILESTONE TOAST BANNERS */}
      {state.banners.length > 0 && (
        <div className="pointer-events-none fixed top-[calc(env(safe-area-inset-top,0px)+5.5rem)] right-3 z-40 flex flex-col gap-1.5 sm:top-[78px] sm:right-5">
          {state.banners.slice(0, 2).map((b) => (
            <div
              key={b.id}
              className="border bg-[#111115]/95 px-3 py-2 text-xs backdrop-blur-sm"
              style={{
                borderColor:
                  b.tone === 'brick' ? '#b23a3a' : b.tone === 'emerald' ? '#2e8b57' : b.tone === 'gold' ? '#c8963e' : b.tone === 'purple' ? '#7c5cbf' : '#4a7ba7',
              }}
            >
              <div className="font-semibold text-[#ecebe4]">{b.title}</div>
              <div className="text-[10px] text-[#9896a3]">{b.detail}</div>
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed bottom-32 left-1/2 z-50 -translate-x-1/2 border border-[#d8d4c8] bg-[#111115] px-3 py-1.5 text-xs text-[#ecebe4]">
          {toast}
        </div>
      )}

      {/* MAIN STAGE */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {/* ---------------- TAB: FEED / WORLD NEWS ---------------- */}
        {activeTab === 'feed' && (
          <div className="touch-scroll h-full overflow-y-auto px-3 pt-3.5 pb-8 sm:px-5 sm:py-4">
            <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
              {/* Active Modifier Strip */}
              {state.city.activeModifierLabel && (
                <div className="flex items-center justify-between gap-2 border border-[#4a7ba7]/60 bg-[#121922] px-3 py-2 text-[11px]">
                  <span className="flex items-center gap-1.5 text-[#ecebe4] truncate">
                    <Newspaper className="h-3.5 w-3.5 shrink-0 text-[#6fa2d4]" />
                    <span className="truncate">{state.city.activeModifierLabel}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-[#6fa2d4] tabular-nums">APY {state.city.bankApyPct}%/mo</span>
                </div>
              )}

              {/* This Month's Leads */}
              {!state.prison && (state.monthlyLeads ?? []).some((l) => !l.claimed) && (
                <section className="border border-[#c8963e]/60 bg-[#16130f] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[10px]">
                    <span className="font-semibold tracking-wider text-[#d6a754] uppercase">
                      ◆ This Month&apos;s Leads
                    </span>
                    <span className="text-[#9896a3] tabular-nums">
                      {(state.monthlyLeads ?? []).filter((l) => !l.claimed).length} active
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {(state.monthlyLeads ?? [])
                      .filter((l) => !l.claimed)
                      .map((ld) => (
                        <div
                          key={ld.id}
                          className="flex flex-col justify-between gap-1.5 border border-[#262632] bg-[#0a0a0c] p-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{ld.title}</div>
                            <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#9896a3]">
                              {ld.subtext}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5 pt-0.5">
                            <span className="text-[10px] font-medium text-[#d6a754] tabular-nums">{ld.rewardHint}</span>
                            <button
                              type="button"
                              onClick={() => handlePlotLead(ld)}
                              className="border border-[#c8963e] bg-[#211a10] px-2 py-0.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
                            >
                              Plot
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </section>
              )}

              {/* 2-way Segmented Sub-Tab */}
              <div className="grid grid-cols-2 border border-[#262632] bg-[#0a0a0c]">
                <button
                  type="button"
                  onClick={() => setFeedSubTab('life')}
                  className={`h-9 text-xs font-medium ${feedSubTab === 'life' ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'}`}
                >
                  Life Feed ({state.feed.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFeedSubTab('news')}
                  className={`h-9 border-l border-[#262632] text-xs font-medium ${feedSubTab === 'news' ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'}`}
                >
                  World News ({visibleNewsWire.length})
                </button>
              </div>

              {feedSubTab === 'life' ? (
                <>
                  {state.pendingEvent &&
                    (!state.prison ||
                      state.pendingEvent.templateId.startsWith('auto_prison_') ||
                      state.pendingEvent.templateId.startsWith('auto_pregnancy_')) &&
                    state.settings.eventPopupMode === 'inline' && (
                    <section className="border border-[#d8d4c8] bg-[#111115] p-4">
                      <div className="text-[10px] text-[#c8963e]">{state.pendingEvent.location}</div>
                      <h2 className="mt-0.5 text-sm font-semibold text-[#ecebe4]">{state.pendingEvent.title}</h2>
                      <p className="mt-1 text-xs text-[#9896a3]">{state.pendingEvent.body}</p>
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {state.pendingEvent.choices.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => resolveEventChoice(c.id)}
                            className="flex min-h-[44px] flex-col items-start justify-center border border-[#262632] bg-[#18181f] px-3 py-1.5 text-left hover:border-[#d8d4c8]"
                          >
                            <span className="text-xs font-semibold text-[#ecebe4]">{c.label}</span>
                            <span className="text-[10px] text-[#9896a3]">{c.preview}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
                    <h2 className="text-xs font-semibold text-[#ecebe4]">
                      Timeline Feed · <span className="font-normal text-[#9896a3] tabular-nums">{filteredFeed.length} scenes</span>
                    </h2>
                    <div className="flex flex-wrap items-center gap-1">
                      {regionEnabled && (
                        <>
                          {(['all', 'city'] as const).map((sc) => (
                            <button
                              key={sc}
                              type="button"
                              onClick={() => setFeedScope(sc)}
                              className={`h-7 border px-2 text-[10px] font-semibold ${
                                feedScope === sc
                                  ? 'border-[#c8963e] bg-[#211a10] text-[#d6a754]'
                                  : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                              }`}
                            >
                              {sc === 'all' ? 'All Cities' : state.city.name}
                            </button>
                          ))}
                          <span className="mx-0.5 text-[#262632]">|</span>
                        </>
                      )}
                      {(['all', 'social', 'money', 'conflict', 'gang', 'law', 'news'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setFeedFilter(cat)}
                          className={`h-7 border px-2 text-[10px] capitalize ${feedFilter === cat ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col divide-y divide-[#262632] border border-[#262632] bg-[#111115]">
                    {filteredFeed.length === 0 ? (
                      <p className="p-5 text-xs text-[#9896a3]">No matching entries yet. Hit + Next Turn to advance the city.</p>
                    ) : (
                      filteredFeed.map((e) => {
                        const speaker = e.speakerId ? state.npcs.find((n) => n.id === e.speakerId) : undefined;
                        return (
                          <article key={e.id} className={compact ? 'p-2.5' : 'p-3.5'}>
                            <div className="flex items-start gap-3">
                              {speaker && (
                                <PixelPortrait
                                  skinTone={speaker.skinTone}
                                  gender={speaker.gender}
                                  hairStyle={speaker.hairStyle}
                                  hairColor={speaker.hairColor}
                                  facialHair={speaker.facialHair}
                                  earrings={speaker.earrings}
                                  goldChain={speaker.goldChain}
                                  bandanaColor={speaker.gangId ? state.gangs.find((g) => g.id === speaker.gangId)?.color ?? null : null}
                                  shirtColor={speaker.shirtColor}
                                  outfitStyle={speaker.outfitStyle}
                                  gangAccessory={speaker.gangAccessory}
                                  scars={speaker.scars}
                                  traits={speaker.traits}
                                  grudge={speaker.grudge}
                                  stress={speaker.stress}
                                  npcMood={speaker.mood}
                                  lowHp={speaker.hp <= 30}
                                  dead={!speaker.alive}
                                  inPrison={speaker.inPrison}
                                  size={36}
                                  seed={speaker.id}
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#ecebe4]">{e.title}</span>
                                  <span className="text-[10px] text-[#6c6a76] tabular-nums">
                                    {formatDate(e.month, e.year)}
                                    {regionEnabled && e.sectorKey ? ` · ${getSectorDisplayName(state, e.sectorKey)}` : ''} · {e.location}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-[#9896a3]">{e.body}</p>
                                {e.quote && (
                                  <p className="mt-1.5 text-xs italic text-[#d8d4c8]">
                                    “{e.quote}”{e.speakerName ? <span className="not-italic text-[#6c6a76]"> — {e.speakerName}</span> : null}
                                  </p>
                                )}
                                {e.deltas.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium tabular-nums">
                                    {e.deltas.map((d, i) => (
                                      <span key={`${e.id}_${i}`} className={deltaClass(d.tone)}>
                                        {d.label}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setRagOpen(true);
                      setRagSeenTurn(state.turn);
                      playSfx('click', state.settings.muted);
                    }}
                    className="flex w-full items-center justify-between border border-[#c8963e]/60 bg-[#1a150e] px-3.5 py-2.5 text-left hover:border-[#d6a754]"
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-[#d6a754]">
                      <Newspaper className="h-4 w-4" />
                      Read Today&apos;s Front Page — The {state.city.name} Rag
                    </span>
                    <span className="text-[10px] text-[#9896a3] tabular-nums">
                      Vol. {Math.max(1, state.timeline_year - 2005)} · #{state.turn + 1}
                    </span>
                  </button>
                  <div className="flex flex-col divide-y divide-[#262632] border border-[#262632] bg-[#111115]">
                    {visibleNewsWire.map((nw) => (
                      <article key={nw.id} className="p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <span
                            className={
                              nw.scope === 'local'
                                ? 'font-semibold text-[#d6a754] uppercase'
                                : nw.scope === 'regional'
                                  ? 'font-semibold text-[#4fb477] uppercase'
                                  : 'font-semibold text-[#6fa2d4] uppercase'
                            }
                          >
                            {nw.scope === 'local'
                              ? `${state.city.name} Wire`
                              : nw.scope === 'regional'
                                ? `Regional Wire${nw.sectorKey ? ` · ${getSectorDisplayName(state, nw.sectorKey)}` : ''}`
                                : 'World News'}
                          </span>
                          <span className="text-[#6c6a76] tabular-nums">{formatDate(nw.month, nw.year)}</span>
                        </div>
                        <h3 className="mt-1 text-sm font-semibold text-[#ecebe4]">{nw.headline}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#9896a3]">{nw.detail}</p>
                        <div className="mt-2 text-[10px] font-medium text-[#4fb477]">Active effect: {nw.effectTag}</div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ---------------- TAB: MAP ---------------- */}
        {activeTab === 'map' && (
          <div className="grid h-full w-full grid-cols-1 lg:grid-cols-[1fr_320px]">
            <div data-tour-id="tour-map" className="relative h-full min-h-0">
              {state.prison ? (
                <Suspense
                  fallback={
                    <div className="flex h-full w-full items-center justify-center bg-[#0a0a0c] text-xs text-[#9896a3]">
                      Loading county yard...
                    </div>
                  }
                >
                  <IsoPrisonCanvas
                    state={state}
                    timeOfDay={state.city.timeOfDay}
                    onAction={handlePrisonAction}
                    paused={isCanvasPaused}
                  />
                </Suspense>
              ) : (
                <IsoCityCanvas
                  tiles={state.tiles}
                  districts={state.districts}
                  roads={state.roads}
                  gangs={state.gangs}
                  player={state.player}
                  memorials={activeSectorMemorials}
                  selectedTileId={selectedTileId}
                  pendingAmbush={state.pendingAmbush}
                  settings={state.settings}
                  timeOfDay={state.city.timeOfDay}
                  policeSweepActive={state.city.policeSweepActive}
                  crisisKind={state.city.activeCrisis?.kind ?? null}
                  chaosScore={getChaosScore(state)}
                  showTerritories={showTerritories}
                  onToggleTerritories={handleToggleTerritories}
                  focusRequest={focusRequest}
                  citySeed={state.city.seed}
                  cityBiome={state.city.biome}
                  railLine={state.city.railLine ?? null}
                  trainTriggerNonce={trainTriggerNonce}
                  monthlyLeads={state.monthlyLeads ?? EMPTY_LEADS}
                  onSelectTile={handleMapSelectTile}
                  regionEnabled={regionEnabled}
                  region={state.region}
                  regionExits={regionExits}
                  onSelectNeighbor={handleMapSelectNeighbor}
                  paused={isCanvasPaused}
                />
              )}

              {!state.prison && !state.pendingAmbush && !selectedRegionKey && !state.pendingCheckpoint && (() => {
                const satVal = getSectorSaturation(state);
                const satMeta = getSaturationLabel(satVal);
                const secUnlock = getSectorUnlockInfo(getActiveSectorKind(state));
                const activeLeads = (state.monthlyLeads ?? []).filter((l) => !l.claimed);
                return (
                  <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-14 z-20 flex flex-wrap items-center gap-1 lg:right-auto lg:max-w-[calc(100%-160px)]">
                    <div
                      className="pointer-events-auto border border-[#262632] bg-[#111115]/90 px-2 py-0.5 text-[10px] backdrop-blur-sm tabular-nums whitespace-nowrap"
                      title={secUnlock.perks.join(' · ')}
                    >
                      <span className="font-semibold text-[#ecebe4]">{secUnlock.badge}</span>
                      <span className="mx-1 text-[#5c5a66]">·</span>
                      <span
                        className={
                          satMeta.tone === 'sat'
                            ? 'text-[#d96363]'
                            : satMeta.tone === 'warm'
                              ? 'text-[#d6a754]'
                              : 'text-[#4fb477]'
                        }
                      >
                        {satMeta.label} {satMeta.pct}%
                      </span>
                    </div>
                    {activeLeads.slice(0, 2).map((ld) => (
                      <button
                        key={ld.id}
                        type="button"
                        onClick={() => handlePlotLead(ld)}
                        className="pointer-events-auto flex items-center gap-1 border border-[#c8963e]/75 bg-[#16130f]/92 px-1.5 py-0.5 text-[10px] font-medium text-[#ecebe4] hover:border-[#ecebe4] whitespace-nowrap"
                      >
                        <span className="text-[#d6a754]">◆</span>
                        <span className="max-w-[116px] truncate">{ld.title}</span>
                      </button>
                    ))}
                  </div>
                );
              })()}

              {regionFade && (
                <div className="pointer-events-none absolute inset-0 z-40 bg-[#0a0a0c]/80 transition-opacity duration-150" />
              )}

              {regionEnabled && selectedRegionKey && state.region && !state.pendingAmbush && !state.pendingCheckpoint && (
                <RegionCrossingSheet
                  state={state}
                  targetKey={selectedRegionKey}
                  onClose={() => setSelectedRegionKey(null)}
                  onTravel={handleRegionTravel}
                  onSeaAction={handleRegionSeaAction}
                  onBuyCargo={handleBuyCargo}
                  onSellCargo={handleSellCargo}
                  onBuyBoat={handleBuyBoat}
                  onSetActiveBoat={handleSetActiveBoat}
                  onSellBoat={handleSellBoat}
                />
              )}

              {regionEnabled && state.pendingCheckpoint && !state.pendingAmbush && (
                <BorderCheckpointSheet
                  state={state}
                  checkpoint={state.pendingCheckpoint}
                  onResolve={handleResolveCheckpoint}
                />
              )}

              {state.prison && (
                <button
                  type="button"
                  onClick={() => setActiveTab('self')}
                  className="absolute top-[60px] left-2.5 z-20 flex items-center gap-1.5 border border-[#262632] bg-[#0a0a0c]/92 px-2.5 py-1.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#ff923c] lg:hidden whitespace-nowrap"
                >
                  Open Pod Console
                </button>
              )}

              {/* Mid-transit ambush pop-up */}
              {state.pendingAmbush && (
                <div className="absolute inset-x-3 bottom-3 z-30 border border-[#b23a3a] bg-[#111115]/98 p-4 backdrop-blur-sm lg:inset-x-auto lg:bottom-4 lg:left-4 lg:w-[460px]">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#d96363]">
                    <ShieldAlert className="h-4 w-4" />
                    Ambush · {state.pendingAmbush.location} ({state.pendingAmbush.gangName})
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#d8d4c8]">
                    <TypewriterText
                      text={`${state.pendingAmbush.attackerName} boxed your lane in. ${state.pendingAmbush.reason}`}
                      speed={state.settings.textSpeed}
                    />
                  </p>
                  <div className="mt-1 text-[10px] text-[#9896a3]">
                    Carry: {carryWeapon ? `${carryWeapon.name} (${carryWeapon.maxAmmo > 0 ? `${carryWeapon.ammo}/${carryWeapon.maxAmmo}` : 'melee'})` : 'Unarmed'}
                    {activeVehicle ? ` · Whip: ${activeVehicle.name}` : ''}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                    <button type="button" onClick={() => resolveAmbush('fight')} className="h-10 border border-[#b23a3a] bg-[#2c1515] text-[11px] font-semibold text-[#ecebe4] hover:bg-[#3d1c1c]">
                      Fight
                    </button>
                    <button type="button" onClick={() => resolveAmbush('dump')} className="h-10 border border-[#262632] bg-[#18181f] text-[11px] text-[#ecebe4] hover:border-[#c8963e]">
                      Dump Cash
                    </button>
                    <button type="button" onClick={() => resolveAmbush('flee')} className="h-10 border border-[#262632] bg-[#18181f] text-[11px] text-[#ecebe4]">
                      Flee
                    </button>
                    <button type="button" onClick={() => resolveAmbush('backup')} className="h-10 border border-[#7c5cbf] bg-[#1e182b] text-[11px] text-[#ecebe4]">
                      Backup
                    </button>
                    <button type="button" onClick={() => resolveAmbush('talk')} className="col-span-2 h-10 border border-[#d8d4c8] bg-[#18181f] text-[11px] text-[#d8d4c8] sm:col-span-1">
                      Talk Out
                    </button>
                  </div>
                </div>
              )}

              {!state.prison && !state.pendingAmbush && !mobileTileExpanded && !mobileLandmarksOpen && (
                <button
                  type="button"
                  onClick={() => setMobileLandmarksOpen(true)}
                  aria-label="Open city landmarks"
                  className={`absolute left-2 z-20 flex h-8 items-center gap-1.5 border border-[#262632] bg-[#111115]/95 px-2.5 text-[10px] font-semibold text-[#ecebe4] backdrop-blur-sm lg:hidden ${
                    selectedTile ? 'bottom-[68px]' : 'bottom-2'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5 text-[#c8963e]" />
                  <span>Landmarks</span>
                  <span className="text-[9px] text-[#9896a3] tabular-nums">{state.pois.length}</span>
                </button>
              )}

              {!state.pendingAmbush && mobileLandmarksOpen && (
                <div className="absolute right-2 bottom-2 left-2 z-30 flex max-h-[46vh] flex-col border border-[#262632] bg-[#111115]/96 backdrop-blur-sm lg:hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-[#262632] px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#c8963e]" />
                      <span className="text-xs font-semibold text-[#ecebe4]">City Landmarks</span>
                      <span className="text-[10px] text-[#6c6a76] tabular-nums">{state.pois.length} POIs</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileLandmarksOpen(false)}
                      aria-label="Close city landmarks"
                      className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 overflow-y-auto p-2.5 text-[10px]">
                    {state.pois.map((poi) => (
                      <button
                        key={poi.id}
                        type="button"
                        onClick={() => {
                          jumpToTile(poi.col, poi.row);
                          setMobileLandmarksOpen(false);
                          setMobileTileExpanded(false);
                          playSfx('click', state.settings.muted);
                        }}
                        className={`h-9 truncate border px-2 text-left ${
                          selectedTileId === poi.tileId
                            ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8]'
                        }`}
                      >
                        {poi.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!state.prison && !state.pendingAmbush && !mobileLandmarksOpen && renderTileInspector(true)}
            </div>

            <aside className="hidden h-full flex-col overflow-y-auto border-l border-[#262632] bg-[#111115] lg:flex">
              {state.prison ? (
                <div className="p-3">
                  <Suspense
                    fallback={
                      <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-6 text-center text-[11px] text-[#9896a3]">
                        Loading prison console...
                      </div>
                    }
                  >
                    <PrisonConsole
                      state={state}
                      onAction={handlePrisonAction}
                      onInmateAction={handlePodInmateAction}
                      onKeepHeadDown={handleKeepHeadDown}
                      onSetState={setState}
                      onToast={setToast}
                      headingFont={headingFont}
                    />
                  </Suspense>
                </div>
              ) : (
                <>
                  {renderTileInspector(false)}
                  <div className="border-t border-[#262632] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#ecebe4]">City Landmarks</span>
                      <span className="text-[10px] text-[#6c6a76] tabular-nums">{state.pois.length} POIs</span>
                    </div>
                    <div className="mt-2 grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 text-[10px]">
                      {state.pois.map((poi) => (
                        <button
                          key={poi.id}
                          type="button"
                          onClick={() => jumpToTile(poi.col, poi.row)}
                          title={`${poi.label} (${poi.col},${poi.row})`}
                          className={`h-8 truncate border px-1.5 text-left ${
                            selectedTileId === poi.tileId
                              ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                              : 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]'
                          }`}
                        >
                          {poi.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="border-t border-[#262632] px-4 py-3">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-[#9896a3]">{state.districts.length} districts · {state.roads.length} road tiles</span>
                      <button
                        type="button"
                        onClick={() => {
                          const manifest = logAssetManifestToConsole(state.tiles);
                          setToast(`Logged ${manifest.uniqueKeysUsed} assetKeys to console`);
                        }}
                        className="border border-[#262632] bg-[#0a0a0c] px-2 py-1 text-[10px] text-[#d8d4c8] hover:border-[#6fa2d4]"
                      >
                        Asset Manifest
                      </button>
                    </div>
                  </div>
                  <div className="mt-auto border-t border-[#262632] p-4 text-[10px] leading-relaxed text-[#6c6a76]">
                    Standing on <span className="text-[#d8d4c8]">{currentTile?.label ?? 'Road'}</span> · {activeVehicle ? activeVehicle.name : state.player.hasCar ? 'Borrowed car' : 'On foot'}
                  </div>
                </>
              )}
            </aside>
          </div>
        )}

        {/* ---------------- TAB: PEOPLE & SLIDE-UP DOSSIER DRAWER ---------------- */}
        {activeTab === 'people' && (
          <div className="relative flex h-full flex-col overflow-hidden">
            <div className="touch-scroll flex-1 overflow-y-auto px-3 pt-3.5 pb-8 sm:px-5 sm:py-4">
              <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 pb-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xs font-semibold text-[#ecebe4]">
                      People · <span className="font-normal text-[#9896a3] tabular-nums">{state.npcs.filter((n) => n.alive).length} alive</span>
                    </h2>
                    {!state.prison && (
                      <>
                        <button
                          type="button"
                          disabled={!canUseTurnAction(state, 'tile:meet', 1)}
                          onClick={() => handleMeetAtTile(currentTile)}
                          className="inline-flex h-7 items-center gap-1 border border-[#4fb477]/70 bg-[#132018] px-2 text-[10px] font-medium text-[#4fb477] hover:bg-[#1a2c21] disabled:opacity-40"
                        >
                          <UserPlus className="h-3 w-3" /> {canUseTurnAction(state, 'tile:meet', 1) ? 'Meet Local' : 'Meet Local (Done)'}
                        </button>
                        <button
                          type="button"
                          disabled={!canUseTurnAction(state, 'encounter:walk', 1)}
                          onClick={handleTriggerEncounter}
                          className="inline-flex h-7 items-center gap-1 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] font-medium text-[#d6a754] hover:bg-[#2a2114] disabled:opacity-40"
                        >
                          <Footprints className="h-3 w-3" /> {canUseTurnAction(state, 'encounter:walk', 1) ? 'Walk Block' : 'Walk Block (Done)'}
                        </button>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {regionEnabled && (
                      <>
                        {(['all', 'here'] as const).map((loc) => (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => setPeopleLocationFilter(loc)}
                            className={`h-7 border px-2 text-[10px] font-semibold ${
                              peopleLocationFilter === loc
                                ? 'border-[#c8963e] bg-[#211a10] text-[#d6a754]'
                                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                            }`}
                          >
                            {loc === 'all' ? 'All Cities' : state.city.name}
                          </button>
                        ))}
                        <span className="mx-0.5 text-[#262632]">|</span>
                      </>
                    )}
                    {(['all', 'family', 'homie', 'partner', 'crew', 'rival', 'prison'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setPeopleFilter(g)}
                        className={`h-7 border px-2 text-[10px] capitalize ${peopleFilter === g ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                      >
                        {g === 'prison' ? 'In County' : g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-b border-[#262632] pb-2">
                  {([
                    { id: 'all', label: `All (${filteredNpcs.length})` },
                    { id: 'close', label: `Close (${closeNpcs.length})` },
                    { id: 'not_close', label: `Not Close (${notCloseNpcs.length})` },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPeopleCloseness(tab.id)}
                      className={`h-7 border px-2.5 text-[10px] font-semibold ${
                        peopleCloseness === tab.id
                          ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                          : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const renderNpcCard = (npc: Npc) => {
                    const gColor = npc.gangId ? state.gangs.find((g) => g.id === npc.gangId)?.color ?? null : null;
                    return (
                      <button
                        key={npc.id}
                        type="button"
                        onClick={() => {
                          setSelectedNpcId(npc.id);
                          playSfx('click', state.settings.muted);
                        }}
                        className={`flex items-center gap-3 border bg-[#111115] p-3 text-left transition-colors hover:bg-[#18181f] ${
                          selectedNpcId === npc.id ? 'border-[#d8d4c8]' : 'border-[#262632]'
                        }`}
                      >
                        <PixelPortrait
                          skinTone={npc.skinTone}
                          gender={npc.gender}
                          hairStyle={npc.hairStyle}
                          hairColor={npc.hairColor}
                          facialHair={npc.facialHair}
                          earrings={npc.earrings}
                          goldChain={npc.goldChain}
                          bandanaColor={gColor}
                          shirtColor={npc.shirtColor}
                          outfitStyle={npc.outfitStyle}
                          gangAccessory={npc.gangAccessory}
                          scars={npc.scars}
                          bruises={npc.bruises}
                          age={npc.age}
                          inPrison={npc.inPrison}
                          suit={npc.suit}
                          glasses={npc.glasses}
                          traits={npc.traits}
                          grudge={npc.grudge}
                          stress={npc.stress}
                          npcMood={npc.mood}
                          lowHp={npc.hp <= 30}
                          dead={!npc.alive}
                          size={48}
                          seed={npc.id}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`truncate text-xs font-semibold ${npc.alive ? 'text-[#ecebe4]' : 'text-[#6c6a76] line-through'}`}>
                              {formatPersonName(npc)}
                            </span>
                            {npc.grudge !== 'none' && (
                              <span className={`text-[9px] font-semibold uppercase ${npc.grudge === 'blood' ? 'text-[#d96363]' : 'text-[#c8963e]'}`}>
                                {npc.grudge}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[10px] text-[#9896a3]">
                            {npc.role} · {npc.inPrison ? `County ${npc.prisonMonths}m` : npc.alive ? `${npc.age}y · ${npc.gender}` : 'Dead'}
                            {regionEnabled && npc.alive && !npc.inPrison ? (
                              <span
                                className={
                                  npc.travelState?.kind === 'fleeing'
                                    ? 'text-[#d96363]'
                                    : isNpcInActiveSector(state, npc)
                                      ? 'text-[#9896a3]'
                                      : 'text-[#6fa2d4]'
                                }
                              >
                                {' '}
                                · {npc.travelState?.kind === 'fleeing' ? 'Fled → ' : 'In '}
                                {getSectorDisplayName(state, getNpcSectorKey(npc))}
                                {npc.travelState
                                  ? ` (${Math.max(1, npc.travelState.returnTurn - state.turn)}m)`
                                  : ''}
                              </span>
                            ) : null}
                            {(() => {
                              const myId = playerEntityId(state.player.timelineGen);
                              const parNames = getNpcParentIds(npc)
                                .filter((id) => id !== myId)
                                .map((id) => resolveEntityName(state, id))
                                .filter((x): x is string => Boolean(x));
                              return parNames.length > 0 ? ` · of ${parNames[0].split(' ')[0]}` : '';
                            })()}
                          </p>
                          <p className="mt-0.5 text-[10px] tabular-nums">
                            <span className={npc.bond >= 0 ? 'text-[#4fb477]' : 'text-[#d96363]'}>Bond {npc.bond > 0 ? `+${npc.bond}` : npc.bond}</span>
                            {npc.romance > 0 && <span className="ml-2 text-[#a385e0]">Rom {npc.romance}</span>}
                            {npc.affairWithPlayer && <span className="ml-2 text-[#d96363]">Affair</span>}
                            {npc.cheatedOnPlayer && <span className="ml-2 text-[#e08282]">Cheated</span>}
                            {(npc.suspicion ?? 0) > 0 && <span className="ml-2 text-[#c8963e]">Susp {npc.suspicion}%</span>}
                            {npc.spiral && <span className="ml-2 text-[#d96363]">{getSpiralLabel(npc)}</span>}
                            {!npc.spiral && npc.lastPressedTurn !== undefined && state.turn - npc.lastPressedTurn <= 2 && (
                              <span className="ml-2 text-[#d96363]">Pressed</span>
                            )}
                            {npc.lastLossTurn !== undefined && state.turn - npc.lastLossTurn <= 3 && (
                              <span className="ml-2 text-[#d96363]">Grieving</span>
                            )}
                          </p>
                          {npc.alive && isTrackedNpc(npc) && (() => {
                            const nStats = ensureTrackedNpcStats(npc);
                            const hpCol = nStats.hp < 35 ? '#e04848' : nStats.hp < 65 ? '#c8963e' : '#4fb477';
                            const moodCol = nStats.mood <= 28 ? '#d96363' : nStats.mood >= 74 ? '#6fa2d4' : '#9896a3';
                            return (
                              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[9px] tabular-nums">
                                <div>
                                  <div className="flex justify-between text-[#7c7a86]">
                                    <span>HP</span>
                                    <span style={{ color: hpCol }}>{nStats.hp}</span>
                                  </div>
                                  <div className="mt-0.5 h-1 w-full bg-[#0e0e13]">
                                    <div className="h-full" style={{ width: `${nStats.hp}%`, backgroundColor: hpCol }} />
                                  </div>
                                </div>
                                <div>
                                  <div className="flex justify-between text-[#7c7a86]">
                                    <span>STR</span>
                                    <span className="text-[#f2f2f0]">{nStats.stress}</span>
                                  </div>
                                  <div className="mt-0.5 h-1 w-full bg-[#0e0e13]">
                                    <div className="h-full bg-[#f2f2f0]" style={{ width: `${nStats.stress}%` }} />
                                  </div>
                                </div>
                                <div>
                                  <div className="flex justify-between text-[#7c7a86]">
                                    <span>MOOD</span>
                                    <span style={{ color: moodCol }}>{nStats.mood}</span>
                                  </div>
                                  <div className="mt-0.5 h-1 w-full bg-[#0e0e13]">
                                    <div className="h-full" style={{ width: `${nStats.mood}%`, backgroundColor: moodCol }} />
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </button>
                    );
                  };

                  return (
                    <div className="space-y-4">
                      {(peopleCloseness === 'all' || peopleCloseness === 'close') && (
                        <section className="space-y-2">
                          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#4fb477]">
                            Close · {closeNpcs.length}
                          </h3>
                          {closeNpcs.length === 0 ? (
                            <p className="text-[11px] text-[#6c6a76]">No close contacts matching this filter.</p>
                          ) : (
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                              {closeNpcs.map(renderNpcCard)}
                            </div>
                          )}
                        </section>
                      )}
                      {(peopleCloseness === 'all' || peopleCloseness === 'not_close') && (
                        <section className="space-y-2">
                          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#9896a3]">
                            Not Close · {notCloseNpcs.length}
                          </h3>
                          {notCloseNpcs.length === 0 ? (
                            <p className="text-[11px] text-[#6c6a76]">No distant contacts or rivals matching this filter.</p>
                          ) : (
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                              {notCloseNpcs.map(renderNpcCard)}
                            </div>
                          )}
                        </section>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {selectedNpc && (() => {
              const nPr = pronouns(selectedNpc.gender);
              const nGang = selectedNpc.gangId ? state.gangs.find((g) => g.id === selectedNpc.gangId) : null;
              return (
                <div className="z-30 max-h-[65%] overflow-y-auto border-t border-[#d8d4c8] bg-[#111115] p-4 shadow-[0_-12px_40px_rgba(0,0,0,0.65)]">
                  <div className="mx-auto max-w-5xl">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <PixelPortrait
                          skinTone={selectedNpc.skinTone}
                          gender={selectedNpc.gender}
                          hairStyle={selectedNpc.hairStyle}
                          hairColor={selectedNpc.hairColor}
                          facialHair={selectedNpc.facialHair}
                          earrings={selectedNpc.earrings}
                          goldChain={selectedNpc.goldChain}
                          bandanaColor={nGang?.color ?? null}
                          shirtColor={selectedNpc.shirtColor}
                          outfitStyle={selectedNpc.outfitStyle}
                          gangAccessory={selectedNpc.gangAccessory}
                          scars={selectedNpc.scars}
                          bruises={selectedNpc.bruises}
                          age={selectedNpc.age}
                          inPrison={selectedNpc.inPrison}
                          suit={selectedNpc.suit}
                          glasses={selectedNpc.glasses}
                          traits={selectedNpc.traits}
                          grudge={selectedNpc.grudge}
                          stress={selectedNpc.stress}
                          npcMood={selectedNpc.mood}
                          lowHp={selectedNpc.hp <= 30}
                          dead={!selectedNpc.alive}
                          size={64}
                          seed={selectedNpc.id}
                        />
                        <div>
                          <h3 className="text-sm font-semibold text-[#ecebe4]">{formatPersonName(selectedNpc)}</h3>
                          <p className="text-[11px] text-[#9896a3]">
                            {selectedNpc.role} · {selectedNpc.gender} ({nPr.subj}/{nPr.obj}) · {selectedNpc.traits.join(', ')} · age {selectedNpc.age}
                            {regionEnabled && selectedNpc.alive && !selectedNpc.inPrison ? (
                              <span
                                className={
                                  selectedNpc.travelState?.kind === 'fleeing'
                                    ? 'text-[#d96363]'
                                    : isNpcInActiveSector(state, selectedNpc)
                                      ? 'text-[#c4c1b8]'
                                      : 'text-[#6fa2d4]'
                                }
                              >
                                {' '}
                                · {selectedNpc.travelState?.kind === 'fleeing' ? 'Fled → ' : 'In '}
                                {getSectorDisplayName(state, getNpcSectorKey(selectedNpc))}
                                {selectedNpc.travelState
                                  ? ` (${Math.max(1, selectedNpc.travelState.returnTurn - state.turn)}m${selectedNpc.travelState.reason ? ` · ${selectedNpc.travelState.reason}` : ''})`
                                  : ''}
                              </span>
                            ) : null}
                          </p>
                          {(() => {
                            const parentNames = getNpcParentIds(selectedNpc)
                              .map((id) => resolveEntityName(state, id))
                              .filter((x): x is string => Boolean(x));
                            const npcKids = state.npcs.filter((x) =>
                              getNpcParentIds(x).includes(selectedNpc.id)
                            );
                            if (parentNames.length === 0 && npcKids.length === 0) return null;
                            return (
                              <p className="mt-0.5 text-[10px] text-[#8c8a96]">
                                {parentNames.length > 0 && `Parents: ${parentNames.join(' & ')}`}
                                {parentNames.length > 0 && npcKids.length > 0 ? ' · ' : ''}
                                {npcKids.length > 0 && `Kids: ${npcKids.map((k) => `${k.name.split(' ')[0]} (${k.age}y)`).join(', ')}`}
                              </p>
                            );
                          })()}
                          <p className="mt-0.5 text-[10px] text-[#6c6a76]">
                            Grudge: {selectedNpc.grudge} ({selectedNpc.grudgeScore}/100) · HP {selectedNpc.hp}
                            {selectedNpc.inPrison ? ` · County (${selectedNpc.prisonMonths}m left)` : ''}
                            {(selectedNpc.suspicion ?? 0) > 0 ? ` · Suspicion ${selectedNpc.suspicion}%` : ''}
                            {selectedNpc.affairWithPlayer ? ' · Side Affair' : ''}
                            {selectedNpc.cheatedOnPlayer ? ' · Cheated' : ''}
                            {selectedNpc.spiral && <span className="text-[#d96363]"> · {getSpiralLabel(selectedNpc)}</span>}
                            {selectedNpc.lastPressedTurn !== undefined && state.turn - selectedNpc.lastPressedTurn <= 2 && (
                              <span className="text-[#d96363]"> · Pressed by Opps</span>
                            )}
                            {selectedNpc.lastLossTurn !== undefined && state.turn - selectedNpc.lastLossTurn <= 3 && (
                              <span className="text-[#d96363]"> · Grieving</span>
                            )}
                          </p>
                          {selectedNpc.alive && selectedNpc.age >= 6 && selectedNpc.rumor && (
                            <p className="mt-1 max-w-md border-l-2 border-[#d6a754]/50 pl-2 text-[10px] italic text-[#b5b3bf]">
                              Heard: “{selectedNpc.rumor}”
                            </p>
                          )}
                          {selectedNpc.alive && isTrackedNpc(selectedNpc) && (() => {
                            const sStats = ensureTrackedNpcStats(selectedNpc);
                            const sSummary = getNpcStatusSummary(selectedNpc, state.turn);
                            const summaryColor =
                              sSummary.tone === 'good'
                                ? '#4fb477'
                                : sSummary.tone === 'warn'
                                  ? '#c8963e'
                                  : sSummary.tone === 'bad'
                                    ? '#d96363'
                                    : '#9896a3';
                            const hpCol = sStats.hp < 35 ? '#e04848' : sStats.hp < 65 ? '#c8963e' : '#4fb477';
                            const moodCol = sStats.mood <= 28 ? '#d96363' : sStats.mood >= 74 ? '#6fa2d4' : '#9896a3';
                            return (
                              <div className="mt-2 space-y-1.5">
                                <div className="text-[10px]">
                                  <span className="text-[#6c6a76]">Condition: </span>
                                  <span className="font-medium" style={{ color: summaryColor }}>{sSummary.label}</span>
                                </div>
                                <div className="grid max-w-sm grid-cols-3 gap-2.5 text-[10px] tabular-nums">
                                  <div>
                                    <div className="flex justify-between text-[#8c8a96]">
                                      <span>Health</span>
                                      <span style={{ color: hpCol }}>{sStats.hp}</span>
                                    </div>
                                    <div className="mt-0.5 h-1.5 w-full bg-[#0a0a0c]">
                                      <div className="h-full" style={{ width: `${sStats.hp}%`, backgroundColor: hpCol }} />
                                    </div>
                                  </div>
                                  <div>
                                    <div className="flex justify-between text-[#8c8a96]">
                                      <span>Stress</span>
                                      <span className="text-[#f2f2f0]">{sStats.stress}</span>
                                    </div>
                                    <div className="mt-0.5 h-1.5 w-full bg-[#0a0a0c]">
                                      <div className="h-full bg-[#f2f2f0]" style={{ width: `${sStats.stress}%` }} />
                                    </div>
                                  </div>
                                  <div>
                                    <div className="flex justify-between text-[#8c8a96]">
                                      <span>Mood</span>
                                      <span style={{ color: moodCol }}>{sStats.mood}</span>
                                    </div>
                                    <div className="mt-0.5 h-1.5 w-full bg-[#0a0a0c]">
                                      <div className="h-full" style={{ width: `${sStats.mood}%`, backgroundColor: moodCol }} />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedNpcId(null)}
                        aria-label="Close dossier"
                        className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {nGang && selectedNpc.alive && state.player.gangId !== nGang.id && !state.prison && (() => {
                      const curG = state.player.gangId ? state.gangs.find((g) => g.id === state.player.gangId) : undefined;
                      const setRel = curG ? getSetTransferRelation(curG, nGang) : null;
                      return (
                        <button
                          type="button"
                          onClick={() => handleAttemptJoinGang(nGang.id)}
                          className="mt-2.5 flex h-9 w-full items-center justify-center gap-2 border text-[11px] font-semibold text-[#ecebe4]"
                          style={{
                            borderColor: setRel?.isOnGoodTerms ? '#2e8b57' : nGang.color,
                            backgroundColor: setRel?.isOnGoodTerms ? '#101c15' : '#16131f',
                          }}
                        >
                          {setRel?.isOnGoodTerms
                            ? `Transfer to ${nGang.name} (${setRel.relationLabel} · Safe)`
                            : `Ask to Vouch / Join ${nGang.name} (${INITIATION_LABELS[nGang.initiationType].name})`}
                        </button>
                      );
                    })()}

                    {regionEnabled &&
                      selectedNpc.alive &&
                      !selectedNpc.inPrison &&
                      !state.prison &&
                      !isNpcInActiveSector(state, selectedNpc) && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#4a7ba7]/50 bg-[#121821] px-2.5 py-1.5 text-[10px] text-[#9ec4e6]">
                          <span className="min-w-0">
                            {selectedNpc.travelState?.kind === 'fleeing' ? (
                              <span className="font-semibold text-[#f0a3a3]">Fled to </span>
                            ) : (
                              'Currently in '
                            )}
                            {getSectorDisplayName(state, getNpcSectorKey(selectedNpc))}
                            {selectedNpc.travelState
                              ? ` (${selectedNpc.travelState.kind} · ${Math.max(1, selectedNpc.travelState.returnTurn - state.turn)}m${selectedNpc.travelState.reason ? ` · ${selectedNpc.travelState.reason}` : ''})`
                              : ''}{' '}
                            — remote calls &amp; wires active; curb actions require traveling there.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenRegionSector(getNpcSectorKey(selectedNpc))}
                            className="shrink-0 border border-[#4a7ba7] bg-[#0e151d] px-2 py-1 text-[10px] font-medium text-[#dcebf9] hover:border-[#ecebe4] whitespace-nowrap"
                          >
                            View Sector
                          </button>
                        </div>
                      )}

                    {(state.prison || selectedNpc.inPrison || selectedNpc.age < 18) && (
                      <div className="mt-2.5 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-[10px] text-[#9896a3]">
                        {state.prison
                          ? state.prison.solitaryMonths > 0
                            ? 'Solitary lockdown — letters & status changes only.'
                            : selectedNpc.inPrison
                              ? 'In the same pod — talk, romance, fight, or tax commissary in person.'
                              : 'Locked in County — phone calls, letters, and commissary requests only.'
                          : selectedNpc.inPrison
                            ? `${selectedNpc.name} is inside County — visits, mail, books, bail, and breakout options.`
                            : selectedNpc.age < 6
                              ? 'Young child — family care actions only.'
                              : selectedNpc.age < 15
                                ? 'Minor — limited age-appropriate actions only.'
                                : 'Street teen (15–17) — gang & iron unlocked; adult romance locked.'}
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
                      {RELATIONSHIP_ACTIONS.map((a) => {
                        const rule = getRelationshipActionRule(state, selectedNpc, a.id);
                        if (!rule.visible) return null;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            disabled={!selectedNpc.alive || !rule.enabled}
                            title={rule.reason}
                            onClick={() => handleNpcActionClick(selectedNpc, a.id)}
                            className={`h-9 border px-2 text-[10px] font-medium transition-colors whitespace-nowrap disabled:opacity-35 ${
                              a.group === 'conflict'
                                ? 'border-[#5a2828] bg-[#211313] text-[#e8b0b0] hover:border-[#b23a3a]'
                                : a.group === 'romance'
                                  ? 'border-[#4a376e] bg-[#191424] text-[#d5c6f2] hover:border-[#7c5cbf]'
                                  : a.group === 'crew'
                                    ? 'border-[#333344] bg-[#16161d] text-[#d8d4c8] hover:border-[#c8963e]'
                                    : 'border-[#262632] bg-[#18181f] text-[#ecebe4] hover:border-[#d8d4c8]'
                            }`}
                          >
                            {rule.label ?? a.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Weapon Lending / Borrowing / Retrieval on Contact Profile */}
                    {selectedNpc.alive && (() => {
                      const heldFromPlayer = (selectedNpc.heldWeapons ?? []).filter((w) => w.ownerId === 'player');
                      const hasOwnHeld = (selectedNpc.heldWeapons ?? []).some((w) => w.ownerId === selectedNpc.id);
                      const alreadyHolding = state.player.weapons.some((w) => w.ownerId === selectedNpc.id);
                      const knownUnarmed = selectedNpc.hasOwnWeapon === false && !hasOwnHeld;
                      const shareCheck = canShareWeaponWithNpc(state, selectedNpc.id);
                      const canAskCd = canUseTurnAction(state, `borrow:npc:${selectedNpc.id}`, 1);
                      const canBorrow = shareCheck.ok && !alreadyHolding && !knownUnarmed && canAskCd;
                      const sameSpot =
                        Boolean(state.prison) === Boolean(selectedNpc.inPrison) &&
                        isNpcInActiveSector(state, selectedNpc);
                      if (!shareCheck.ok && heldFromPlayer.length === 0) return null;
                      return (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#262632] pt-2">
                          <span className="text-[9px] uppercase tracking-wider text-[#6c6a76]">Iron:</span>
                          {shareCheck.ok && (
                            <button
                              type="button"
                              disabled={!canBorrow}
                              onClick={() => {
                                const r = borrowWeaponFromNpc(state, selectedNpc.id);
                                setState(r.state);
                                setToast(r.msg);
                                playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                              }}
                              className="h-7 border border-[#4a7ba7]/70 bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                            >
                              {alreadyHolding
                                ? 'Holding Piece'
                                : knownUnarmed
                                  ? 'No Piece'
                                  : canAskCd
                                    ? 'Borrow Iron'
                                    : 'Borrowed (Done)'}
                            </button>
                          )}
                          {heldFromPlayer.map((hw) => (
                            <button
                              key={hw.id}
                              type="button"
                              disabled={!sameSpot}
                              onClick={() => {
                                const r = retrieveWeaponFromNpc(state, selectedNpc.id, hw.id);
                                setState(r.state);
                                setToast(r.msg);
                                playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                              }}
                              className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754] disabled:opacity-40"
                            >
                              Pick Up {hw.name}{hw.hot ? ` (${hw.coolMonthsLeft ?? 1}m)` : ' (Clean)'}
                            </button>
                          ))}
                        </div>
                      );
                    })()}

                    {/* City Mobility (Trips & Relocations when Neighboring Region is active) */}
                    {regionEnabled &&
                      state.region &&
                      selectedNpc.alive &&
                      !selectedNpc.inPrison &&
                      !state.prison &&
                      selectedNpc.age >= 16 &&
                      !selectedNpc.isChild &&
                      (() => {
                        const npcKey = getNpcSectorKey(selectedNpc);
                        const landOptions = REGION_SLOTS.map((sl) => state.region!.sectors[sl.key]).filter(
                          (sec) => sec && !isWaterSector(sec) && sec.key !== npcKey
                        );
                        if (landOptions.length === 0) return null;
                        const effectiveDest = landOptions.some((s) => s.key === dossierMoveDest)
                          ? dossierMoveDest
                          : landOptions[0].key;
                        return (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#262632] pt-2">
                            <span className="text-[9px] uppercase tracking-wider text-[#6c6a76]">City Mobility:</span>
                            <select
                              value={effectiveDest}
                              onChange={(e) => setDossierMoveDest(e.target.value as RegionSectorKey)}
                              aria-label="Destination city"
                              className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#ecebe4]"
                            >
                              {landOptions.map((sec) => (
                                <option key={sec.key} value={sec.key}>
                                  {sec.name} ({sec.key})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleMoveNpcToSector(selectedNpc.id, effectiveDest, false)}
                              className="h-7 border border-[#4a7ba7]/70 bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] hover:border-[#6fa2d4] whitespace-nowrap"
                            >
                              Send Visit (2m)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveNpcToSector(selectedNpc.id, effectiveDest, true)}
                              className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754] hover:border-[#d6a754] whitespace-nowrap"
                            >
                              Relocate Permanently
                            </button>
                          </div>
                        );
                      })()}

                    {/* NPC Spiral Interventions & Post-Attack Clinic Care */}
                    {selectedNpc.alive && !selectedNpc.inPrison && !state.prison && (selectedNpc.spiral || selectedNpc.hp < 85) && (() => {
                      const sp = selectedNpc.spiral;
                      const rehabCost = getRehabCost(state, selectedNpc);
                      const clinicFee = getKarmaPrice(75, state.player.karma ?? 0, 'clean');
                      const canTalk = canUseTurnAction(state, `npc:intervene:${selectedNpc.id}`, 1);
                      const canClinic = canUseTurnAction(state, `npc:clinic:${selectedNpc.id}`, 1);
                      return (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#262632] pt-2">
                          <span className="text-[9px] uppercase tracking-wider text-[#d96363]">Street Aid:</span>
                          {sp && !sp.inRehab && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const r = resolveNpcSpiralAction(state, selectedNpc.id, 'rehab');
                                  setState(r.state);
                                  setToast(r.msg);
                                  playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                                }}
                                className="h-7 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477]"
                              >
                                {sp.kind === 'debt' ? `Clear Debt ($${rehabCost})` : `Pay Rehab ($${rehabCost})`}
                              </button>
                              <button
                                type="button"
                                disabled={!canTalk}
                                onClick={() => {
                                  const r = resolveNpcSpiralAction(state, selectedNpc.id, 'intervene');
                                  setState(r.state);
                                  setToast(r.msg);
                                  playSfx(r.ok ? 'click' : 'click', state.settings.muted);
                                }}
                                className="h-7 border border-[#6fa2d4] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                              >
                                {canTalk ? 'Stage Intervention' : 'Talked (Done)'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const r = resolveNpcSpiralAction(state, selectedNpc.id, 'enable');
                                  setState(r.state);
                                  setToast(r.msg);
                                  playSfx('click', state.settings.muted);
                                }}
                                className="h-7 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] text-[#d6a754]"
                              >
                                Enable / Spot ($65)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const r = resolveNpcSpiralAction(state, selectedNpc.id, 'cut_off');
                                  setState(r.state);
                                  setToast(r.msg);
                                  playSfx('click', state.settings.muted);
                                }}
                                className="h-7 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
                              >
                                Cut Off
                              </button>
                            </>
                          )}
                          {selectedNpc.hp < 85 && (
                            <button
                              type="button"
                              disabled={!canClinic}
                              onClick={() => {
                                const r = resolveNpcSpiralAction(state, selectedNpc.id, 'clinic_care');
                                setState(r.state);
                                setToast(r.msg);
                                playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                              }}
                              className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#ecebe4] disabled:opacity-40"
                            >
                              {canClinic ? `Cover Clinic ($${clinicFee})` : 'Clinic Covered (Done)'}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {selectedNpc.history.length > 0 && (
                      <div className="mt-3 border-t border-[#262632] pt-2 text-[10px] text-[#6c6a76]">
                        Recent: {selectedNpc.history.slice(0, 2).map((h) => `${h.date} — ${h.note}`).join(' · ')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ---------------- TAB: SELF (PRISON CONSOLE OR 4 SUB-TABS) ---------------- */}
        {activeTab === 'self' && (
          <div className="touch-scroll h-full overflow-y-auto px-3 pt-3.5 pb-8 sm:px-5 sm:py-4">
            <div className="mx-auto w-full max-w-5xl space-y-4">
              {state.prison ? (
                <Suspense
                  fallback={
                    <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-6 text-center text-[11px] text-[#9896a3]">
                      Loading prison console...
                    </div>
                  }
                >
                  <PrisonConsole
                    state={state}
                    onAction={handlePrisonAction}
                    onInmateAction={handlePodInmateAction}
                    onKeepHeadDown={handleKeepHeadDown}
                    onSetState={setState}
                    onToast={setToast}
                    headingFont={headingFont}
                  />
                </Suspense>
              ) : (
                <>
                  {/* 5-way Consolidated Sub-Nav */}
                  <div className="flex overflow-x-auto border border-[#262632] bg-[#0a0a0c]">
                    {(['profile', 'gang', 'body', 'gear', 'ledger'] as const).map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => setSelfSubTab(sub)}
                        className={`h-9 min-w-[68px] flex-1 shrink-0 border-r last:border-r-0 border-[#262632] px-2 text-[11px] font-medium capitalize transition-colors duration-150 whitespace-nowrap sm:text-xs ${
                          selfSubTab === sub ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
                        }`}
                      >
                        {sub === 'gang' ? 'Crew' : sub}
                      </button>
                    ))}
                  </div>

                  {/* SUB-TAB 1: PROFILE, CREWS & INITIATION, BARBER, CAREERS */}
                  {selfSubTab === 'profile' && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <section className="flex flex-col gap-3 border border-[#262632] bg-[#111115] p-4">
                        <div className="flex items-start gap-4">
                          <PixelPortrait
                            skinTone={state.player.skinTone}
                            gender={state.player.gender}
                            hairStyle={state.player.hairStyle}
                            hairColor={state.player.hairColor}
                            hairDyed={state.player.hairDyed}
                            tattoo={state.player.tattoo}
                            facialHair={state.player.facialHair}
                            earrings={state.player.earrings}
                            goldChain={state.player.goldChain}
                            bandanaColor={playerGang?.color ?? null}
                            shirtColor={state.player.shirtColor}
                            outfitStyle={state.player.outfitStyle}
                            gangAccessory={state.player.gangAccessory}
                            scars={state.player.scars}
                            bruises={state.player.bruises}
                            age={state.player.ageYears}
                            suit={Boolean(playerJob?.suit)}
                            glasses={state.player.glasses || Boolean(playerJob?.glasses)}
                            eyeColor={state.player.eyeColor}
                            eyeExpr={state.player.eyeExpr}
                            browStyle={state.player.browStyle}
                            mouthExpr={state.player.mouthExpr}
                            stress={state.player.stress}
                            lowHp={state.player.hp <= Math.max(25, state.player.maxHp * 0.3)}
                            size={92}
                            seed={state.player.name}
                          />
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate text-lg font-semibold text-[#ecebe4]">{formatPersonName(state.player)}</h2>
                            <p className="text-xs text-[#9896a3] capitalize">
                              {state.player.gender} ({pronouns(state.player.gender).subj}/{pronouns(state.player.gender).obj}) · {state.player.origin} · {state.player.ageYears}y {state.player.ageMonths}m
                            </p>
                            <p className="mt-1 text-xs text-[#d8d4c8]">{displayRank}</p>
                            {(() => {
                              const b = state.player.body ?? defaultBodyState();
                              const injs = state.player.injuries ?? [];
                              const str = computeStrength(b, injs);
                              const frm = frameLabel(computeBodyFrame(b));
                              const perc = getPerceptionBonus(state.player);
                              const k = state.player.karma ?? 0;
                              return (
                                <>
                                  <p className="mt-1 text-[10px] text-[#9896a3] tabular-nums">
                                    STR <span className="text-[#4fb477] font-semibold">{str}</span> ({frm}) · Karma{' '}
                                    <span className={k >= 10 ? 'text-[#4fb477]' : k <= -10 ? 'text-[#d96363]' : 'text-[#d8d4c8]'}>
                                      {k > 0 ? `+${k}` : k}
                                    </span>
                                    {injs.length > 0 && <span className="text-[#d96363]"> · {injs.length} inj</span>}
                                  </p>
                                  <p className="mt-0.5 text-[10px] text-[#6c6a76] tabular-nums">
                                    Scars {state.player.scars} · Kills {state.player.kills} · Arrests {state.player.arrests}
                                  </p>
                                  {perc.reactionHint && (
                                    <p className="mt-1 text-[10px] italic text-[#c8963e]">{perc.reactionHint}</p>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="border-t border-[#262632] pt-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#d8d4c8]">Heritage / DNA</span>
                            {!state.player.dnaTestDone && (
                              <button
                                type="button"
                                onClick={handleDnaTest}
                                className="h-7 border border-[#4a7ba7] bg-[#131e28] px-2 text-[10px] text-[#ecebe4]"
                              >
                                Clinic Test ($160)
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-[#9896a3]">
                            {state.player.heritageRevealed
                              ? state.player.heritage.map((h) => `${HERITAGE_META[h.code].label} ${h.pct}%`).join(' · ')
                              : 'Hidden / Adopted record — pay for a DNA test at Mercy Clinic to unlock exact roots & possible bio-relatives.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 border-t border-[#262632] pt-3 text-[11px]">
                          {activeCrisisKind === 'solar_emp' && (
                            <p className="col-span-2 text-[10px] text-[#9b7ce8]">
                              Solar storm fried bank terminals — digital deposits &amp; withdrawals are offline until the storm passes.
                            </p>
                          )}
                          <button
                            type="button"
                            disabled={activeCrisisKind === 'solar_emp'}
                            onClick={() => handleBankTransfer('deposit', 100)}
                            className="flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#131e28] text-[#ecebe4] disabled:opacity-40"
                          >
                            <Landmark className="h-3.5 w-3.5" /> Deposit $100
                          </button>
                          <button
                            type="button"
                            disabled={activeCrisisKind === 'solar_emp'}
                            onClick={() => handleBankTransfer('withdraw', 100)}
                            className="h-9 border border-[#262632] bg-[#18181f] text-[#ecebe4] disabled:opacity-40"
                          >
                            Withdraw $100
                          </button>
                          <button
                            type="button"
                            disabled={!canUseTurnAction(state, 'body:quick_meal', 2) || (state.player.food >= 100 && state.player.hp >= state.player.maxHp)}
                            onClick={() => handleBodyAction('quick_meal')}
                            className="h-9 border border-[#d8d4c8] bg-[#18181f] text-[#ecebe4] disabled:opacity-40"
                          >
                            {getTurnActionCount(state, 'body:quick_meal') >= 2
                              ? 'Grab Food (2/2)'
                              : `Grab Food ($${getMealActionCost(15)} · ${2 - getTurnActionCount(state, 'body:quick_meal')}/2)`}
                          </button>
                          <button
                            type="button"
                            disabled={!canUseTurnAction(state, 'life:doctor', 1)}
                            onClick={() => handleLifeActivity('doctor')}
                            className="flex h-9 items-center justify-center gap-1 border border-[#262632] bg-[#18181f] text-[#ecebe4] disabled:opacity-40"
                          >
                            <Activity className="h-3.5 w-3.5" />
                            {canUseTurnAction(state, 'life:doctor', 1)
                              ? `Doctor ($${getKarmaPrice(65, state.player.karma ?? 0, 'clean')})`
                              : 'Doctor (Done)'}
                          </button>
                        </div>

                        {/* Crews & Gang HQ Link (Deduplicated) */}
                        <div className="border-t border-[#262632] pt-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#d8d4c8]">Street Crew Status</span>
                            {playerGang && (
                              <button
                                type="button"
                                onClick={() => {
                                  setState((p) => stepDownFromGang(p));
                                  playSfx('click', state.settings.muted);
                                }}
                                className="h-6 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
                              >
                                Step Down (-14 clout)
                              </button>
                            )}
                          </div>
                          {state.player.activeInitiation && (
                            <div className="border border-[#c8963e]/60 bg-[#1a1610] px-2.5 py-1.5 text-[10px] text-[#d8d4c8]">
                              Active lead: {state.player.activeInitiation.label}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#ecebe4]">
                                {playerGang ? `${playerGang.name} [${playerGang.tag}]` : 'Independent / No Flag'}
                              </div>
                              <div className="text-[10px] text-[#9896a3]">
                                {playerGang
                                  ? `${STREET_RANKS[state.player.streetRankIndex]?.title ?? 'Runner'} · Missions, roster & diplomacy`
                                  : 'Browse all 6 crews, initiation paths & vouches'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelfSubTab('gang')}
                              className="h-8 shrink-0 border border-[#7c5cbf] bg-[#1e182b] px-2.5 text-[11px] font-semibold text-[#ecebe4] hover:bg-[#2a223b]"
                            >
                              Open Gang HQ
                            </button>
                          </div>
                        </div>
                      </section>

                      <div className="flex flex-col gap-4">
                        <section className="border border-[#262632] bg-[#111115] p-4">
                          <div className="flex items-center justify-between">
                            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                              <Scissors className="h-4 w-4 text-[#a385e0]" /> Barber Chair ($25)
                            </h3>
                            <span className="text-[10px] text-[#6fa2d4] tabular-nums">Fresh {state.player.fresh}/100</span>
                          </div>
                          <div className="mt-2.5 space-y-2">
                            {state.player.gender !== 'woman' && (
                              <div>
                                <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Masculine</div>
                                <div className="grid grid-cols-5 gap-1">
                                  {MALE_HAIR_STYLES.map((style) => (
                                    <button
                                      key={style}
                                      type="button"
                                      onClick={() => handleBarberCut(style)}
                                      className={`h-7 border text-[10px] capitalize ${state.player.hairStyle === style ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                    >
                                      {style}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div>
                              <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Unisex</div>
                              <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
                                {UNISEX_HAIR_STYLES.map((style) => (
                                  <button
                                    key={style}
                                    type="button"
                                    onClick={() => handleBarberCut(style)}
                                    className={`h-7 border text-[10px] capitalize ${state.player.hairStyle === style ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                  >
                                    {style}
                                  </button>
                                ))}
                              </div>
                            </div>
                            {state.player.gender !== 'man' && (
                              <div>
                                <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Feminine</div>
                                <div className="grid grid-cols-4 gap-1">
                                  {FEMALE_HAIR_STYLES.map((style) => (
                                    <button
                                      key={style}
                                      type="button"
                                      onClick={() => handleBarberCut(style)}
                                      className={`h-7 border text-[10px] capitalize ${state.player.hairStyle === style ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                    >
                                      {style}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            {(() => {
                              const customList = customHairsForGender(state.player.gender);
                              if (customList.length === 0) return null;
                              return (
                                <div>
                                  <div className="mb-1 text-[9px] uppercase tracking-wider text-[#d6a754]">Custom</div>
                                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
                                    {customList.map((c) => (
                                      <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => handleBarberCut(c.id)}
                                        className={`h-7 truncate border px-1.5 text-[10px] ${state.player.hairStyle === c.id ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                      >
                                        {c.name}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                          {state.player.gender === 'man' && (
                            <div className="mt-2 space-y-1">
                              <div className="grid grid-cols-5 gap-1">
                                {FACIAL_HAIRS.map((f) => (
                                  <button
                                    key={f}
                                    type="button"
                                    onClick={() => handleBarberCut(state.player.hairStyle, f)}
                                    className={`h-7 border text-[9px] capitalize ${state.player.facialHair === f ? 'border-[#c8963e] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                  >
                                    {f}
                                  </button>
                                ))}
                              </div>
                              {(() => {
                                const customFacials = loadCustomFacialHairs();
                                if (customFacials.length === 0) return null;
                                return (
                                  <div className="grid grid-cols-3 gap-1">
                                    {customFacials.map((cf) => (
                                      <button
                                        key={cf.id}
                                        type="button"
                                        onClick={() => handleBarberCut(state.player.hairStyle, cf.id)}
                                        className={`h-7 truncate border px-1.5 text-[9px] ${state.player.facialHair === cf.id ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                                      >
                                        {cf.name}
                                      </button>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                          <div className="mt-2 grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleBarberCut(state.player.hairStyle, undefined, true)}
                              className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#d6a754]"
                            >
                              Ears ({state.player.earrings ? 'On' : 'Off'})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBarberCut(state.player.hairStyle, undefined, false, true)}
                              className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#d6a754]"
                            >
                              Chain ({state.player.goldChain ? 'On' : 'Off'})
                            </button>
                            <button
                              type="button"
                              onClick={handleToggleTattoo}
                              className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#ecebe4]"
                            >
                              Ink {state.player.tattoo ? 'Rm $90' : '$55'}
                            </button>
                          </div>
                          <div className="mt-2.5 border-t border-[#262632] pt-2">
                            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#6c6a76]">
                              <span>Hair Color Dye ($35)</span>
                              <span className="capitalize text-[#d8d4c8]">
                                {HAIR_COLORS.find((c) => c.hex === state.player.hairColor)?.label ?? 'Jet Black'}
                              </span>
                            </div>
                            <div className="grid grid-cols-7 gap-1">
                              {HAIR_COLORS.map((hc) => (
                                <button
                                  key={hc.id}
                                  type="button"
                                  title={`${hc.label} ($35)`}
                                  onClick={() => handleDyeHair(hc.hex, hc.dyed)}
                                  style={{ background: getHairSwatchBackground(hc) }}
                                  className={`h-6 border ${state.player.hairColor === hc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-90 hover:opacity-100'}`}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="mt-2.5 border-t border-[#262632] pt-2">
                            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#6c6a76]">
                              <span>Outfit (Free)</span>
                              <span className="capitalize text-[#d8d4c8]">
                                {OUTFIT_STYLES.find((o) => o.id === (state.player.outfitStyle ?? 'tee'))?.label ??
                                  getCustomOutfitLabel(state.player.outfitStyle ?? 'tee')}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
                              {OUTFIT_STYLES.map((o) => (
                                <button
                                  key={o.id}
                                  type="button"
                                  onClick={() => handleSetOutfit(o.id)}
                                  className={`h-7 whitespace-nowrap border text-[9px] ${
                                    (state.player.outfitStyle ?? 'tee') === o.id
                                      ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                                      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                  }`}
                                >
                                  {o.label}
                                </button>
                              ))}
                            </div>
                            {(() => {
                              const customOutfits = loadCustomOutfits();
                              if (customOutfits.length === 0) return null;
                              return (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {customOutfits.map((co) => (
                                    <button
                                      key={co.id}
                                      type="button"
                                      onClick={() => handleSetOutfit(co.id)}
                                      className={`h-7 whitespace-nowrap border px-2 text-[9px] ${
                                        state.player.outfitStyle === co.id
                                          ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                                          : 'border-[#262632] bg-[#0a0a0c] text-[#d6a754] hover:border-[#d6a754]'
                                      }`}
                                    >
                                      {co.name}
                                    </button>
                                  ))}
                                </div>
                              );
                            })()}
                            <div className="mt-1.5 grid grid-cols-8 gap-1">
                              {OUTFIT_COLORS.map((oc) => (
                                <button
                                  key={oc.id}
                                  type="button"
                                  title={oc.label}
                                  onClick={() => handleSetShirtColor(oc.hex)}
                                  style={{ backgroundColor: oc.hex }}
                                  className={`h-5 border ${state.player.shirtColor === oc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-85 hover:opacity-100'}`}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="mt-2.5 border-t border-[#262632] pt-2">
                            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#6c6a76]">
                              <span>Gang Rep Accessory</span>
                              <span className="text-[#9896a3]">
                                {playerGang ? playerGang.tag : 'When in a set'}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 sm:grid-cols-5">
                              {GANG_ACCESSORIES.map((ga) => (
                                <button
                                  key={ga.id}
                                  type="button"
                                  onClick={() => handleSetGangAccessory(ga.id)}
                                  className={`h-7 whitespace-nowrap border text-[9px] ${
                                    (state.player.gangAccessory ?? 'none') === ga.id
                                      ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                                      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                  }`}
                                >
                                  {ga.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </section>

                        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                              <Briefcase className="h-4 w-4 text-[#4fb477]" /> Legit Career Lane ({JOBS.length})
                            </h3>
                            {state.player.jobId && (() => {
                              const tenureM = state.player.jobTenureMonths ?? 0;
                              const tenureInfo = getJobTenureBonus(tenureM);
                              const activeJob = JOBS.find((x) => x.id === state.player.jobId);
                              const regStatus = getJobRegionStatus(state, activeJob);
                              return (
                                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                                  {regionEnabled && activeJob && (
                                    regStatus.paused ? (
                                      <span className="border border-[#d6a754]/60 bg-[#211a0f] px-1.5 py-0.5 font-semibold text-[#e6be72] tabular-nums">
                                        On Pause · {regStatus.awayMonths}/{regStatus.graceMonths}m · {regStatus.sectorName}
                                      </span>
                                    ) : regStatus.mode === 'portable' ? (
                                      <span className="border border-[#4a90b8]/60 bg-[#101c24] px-1.5 py-0.5 font-semibold text-[#7ec4ea]">
                                        Portable
                                      </span>
                                    ) : regStatus.sectorName ? (
                                      <span className="border border-[#2e313d] bg-[#141419] px-1.5 py-0.5 text-[#9896a3]">
                                        Home: {regStatus.sectorName}
                                      </span>
                                    ) : null
                                  )}
                                  <span className="text-[#4fb477] tabular-nums">
                                    {tenureM}m tenure{tenureInfo.label ? ` (${tenureInfo.label})` : ''}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setState((prev) => quitCurrentJob(prev));
                                      setToast('Quit your job.');
                                      playSfx('click', state.settings.muted);
                                    }}
                                    className="border border-[#b23a3a]/60 bg-[#221213] px-2 py-0.5 text-[10px] font-semibold text-[#e08282] hover:border-[#d96363]"
                                  >
                                    Quit Job
                                  </button>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {(['all', 'eligible', 'locked'] as const).map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => setJobFilter(f)}
                                className={`h-7 border text-[10px] font-semibold capitalize ${
                                  jobFilter === f
                                    ? 'border-[#d6a754] bg-[#1a160f] text-[#ecebe4]'
                                    : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                }`}
                              >
                                {f}
                              </button>
                            ))}
                          </div>

                          <div className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                            {JOBS.filter((j) => {
                              if (jobFilter === 'all') return true;
                              const ok = checkJobEligibility(state, j).ok && getJobCooldownMonths(state, j.id) === 0;
                              return jobFilter === 'eligible' ? ok || state.player.jobId === j.id : !ok && state.player.jobId !== j.id;
                            }).map((j) => {
                              const active = state.player.jobId === j.id;
                              const check = checkJobEligibility(state, j);
                              const cooldown = getJobCooldownMonths(state, j.id);
                              const tier = getJobTier(j);
                              const workMode = getJobWorkMode(j);
                              const rowRegStatus = active ? getJobRegionStatus(state, j) : null;
                              const qualified = check.ok && cooldown === 0;
                              const statusNote = active
                                ? rowRegStatus?.paused
                                  ? `On Pause ${rowRegStatus.awayMonths}/${rowRegStatus.graceMonths}m · T${tier}`
                                  : `Active · T${tier}`
                                : cooldown > 0
                                  ? `Retry in ${cooldown}m`
                                  : qualified
                                    ? tier === 1
                                      ? `T1 · Instant hire`
                                      : `T${tier} · Interview`
                                    : check.reason;
                              return (
                                <button
                                  key={j.id}
                                  type="button"
                                  onClick={() => {
                                    if (active) return;
                                    if (cooldown > 0) return setToast(`Re-apply in ${cooldown} month${cooldown === 1 ? '' : 's'}.`);
                                    if (!check.ok) return setToast(check.reason ?? 'Not qualified yet.');
                                    if (tier === 1) {
                                      playSfx('milestone', state.settings.muted);
                                      setState((prev) => ({
                                        ...prev,
                                        player: {
                                          ...prev.player,
                                          jobId: j.id,
                                          jobTenureMonths: 0,
                                          jobSectorKey: getActiveSectorKey(prev),
                                          jobAwayMonths: 0,
                                        },
                                        banners: [{ id: uid('bn'), title: 'Hired', detail: `${j.title} (+$${j.pay}/mo)`, tone: 'blue' }, ...prev.banners],
                                      }));
                                      setToast(`Hired as ${j.title}!`);
                                    } else {
                                      playSfx('click', state.settings.muted);
                                      setInterviewSession(startJobInterview(state, j));
                                    }
                                  }}
                                  className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-left text-[11px] ${
                                    active
                                      ? rowRegStatus?.paused
                                        ? 'border-[#d6a754]/70 bg-[#1c170f] text-[#ecebe4]'
                                        : 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                                      : qualified
                                        ? 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d6a754]'
                                        : 'border-[#262632] bg-[#0a0a0c] text-[#6c6a76]'
                                  }`}
                                >
                                  <span className="min-w-0">
                                    <span className="flex items-center gap-1.5 truncate font-medium">
                                      <span className="truncate">{j.title}</span>
                                      {regionEnabled && (
                                        <span
                                          className={`shrink-0 px-1 py-px text-[9px] font-semibold uppercase tracking-wide ${
                                            workMode === 'portable'
                                              ? 'border border-[#4a90b8]/50 bg-[#101c24] text-[#7ec4ea]'
                                              : 'border border-[#2e313d] bg-[#15151b] text-[#8d8b98]'
                                          }`}
                                        >
                                          {workMode === 'portable' ? 'Portable' : 'Local'}
                                        </span>
                                      )}
                                    </span>
                                    <span className={`block truncate text-[10px] ${active && rowRegStatus?.paused ? 'text-[#e6be72]' : cooldown > 0 ? 'text-[#e08282]' : qualified && tier > 1 ? 'text-[#d6a754]' : 'text-[#6c6a76]'}`}>
                                      {statusNote} · {j.vibe}
                                    </span>
                                  </span>
                                  <span className={`shrink-0 tabular-nums ${active && rowRegStatus?.paused ? 'text-[#e6be72]' : 'text-[#4fb477]'}`}>
                                    {active && rowRegStatus?.paused ? 'PAUSED' : `+$${j.pay}/mo`}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </section>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: GANG HQ & CREW ROSTER */}
                  {selfSubTab === 'gang' && (
                    <SelfGangTab
                      state={state}
                      onAttemptJoin={handleAttemptJoinGang}
                      onFoundGang={handleFoundGang}
                      onStepDown={() => {
                        setState((p) => stepDownFromGang(p));
                        setToast('Stepped down from crew.');
                        playSfx('click', state.settings.muted);
                      }}
                      onMeetCrew={handleMeetCrew}
                      onGangOp={handleGangOp}
                      onSqueezeRacket={handleSqueezeRacket}
                      onDropRacket={handleDropRacket}
                      onOpenNpc={handleOpenNpc}
                      onJumpToTile={jumpToTile}
                      onSyncRoster={handleSyncRoster}
                      onReinforceSatellite={handleReinforceSatellite}
                      onBrokerPact={handleBrokerPact}
                      onBorderRaid={handleBorderRaid}
                      onOpenRegionSector={handleOpenRegionSector}
                    />
                  )}

                  {/* SUB-TAB: LEDGER (LIFE, BILLS, EDUCATION, SKILLS, RECORD & QUICK MAP STOPS) */}
                  {selfSubTab === 'ledger' && (
                    <div className="space-y-4">
                      <SelfLifeTab
                        state={state}
                        onEnroll={handleEnroll}
                        onPracticeSkill={handlePracticeSkill}
                        onLoan={handleLoan}
                        onExpunge={handleExpunge}
                        onQuashWarrant={handleQuashWarrant}
                        onSetHousing={handleSetHousing}
                        onSetFocusSlot={handleSetFocusSlot}
                      />
                      <section className="border border-[#262632] bg-[#111115] p-3">
                        <div className="mb-2 flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#ecebe4]">Quick Map Stops</span>
                          <span className="text-[10px] text-[#9896a3]">Go on-block to transact</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              ['stash_house', 'Stash House'],
                              ['autoshop', 'Auto Shop'],
                              ['laundromat', 'Laundromat'],
                              ['studio', 'Studio'],
                              ['dock', 'Harbor Dock'],
                              ['courthouse', 'Courthouse'],
                              ['bank', 'Bank'],
                              ['court', 'Park / Court'],
                            ] as const
                          ).map(([lm, label]) => {
                            const t = state.tiles.find((x) => x.poiType === lm || x.landmark === lm);
                            if (!t) return null;
                            return (
                              <button
                                key={lm}
                                type="button"
                                onClick={() => jumpToTile(t.col, t.row)}
                                className="border border-[#262632] bg-[#0a0a0c] px-2.5 py-1 text-[10px] font-medium text-[#ecebe4] hover:border-[#d6a754]"
                              >
                                {label} →
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    </div>
                  )}

                  {/* SUB-TAB: BODY, WORKOUTS, NUTRITION, MEDICAL & INJURIES */}
                  {selfSubTab === 'body' && (() => {
                    const b = state.player.body ?? defaultBodyState();
                    const injs = state.player.injuries ?? [];
                    const conds = state.player.conditions ?? [];
                    const str = computeStrength(b, injs);
                    const frame = computeBodyFrame(b);
                    const perc = getPerceptionBonus(state.player);
                    const tankLow = state.player.food < 38;
                    const liftUsed = getTurnActionCount(state, 'body:train');
                    const liftCapped = liftUsed >= MAX_GYM_SETS_PER_TURN || b.fatigue >= 95;
                    const canBag = canUseTurnAction(state, 'body:cardio_bag', 1);
                    const mealLeft = Math.max(0, 2 - getTurnActionCount(state, 'body:quick_meal'));
                    const canMeal = mealLeft > 0 && !(state.player.food >= 100 && state.player.hp >= state.player.maxHp);
                    const canRest = canUseTurnAction(state, 'body:rest', 1);
                    const canProtein = canUseTurnAction(state, 'body:protein', 1);
                    const canCreatine = canUseTurnAction(state, 'body:creatine', 1);
                    const canMealPrep = canUseTurnAction(state, 'body:meal_prep', 1);
                    const canDoctor = canUseTurnAction(state, 'life:doctor', 1);
                    const canTherapy = canUseTurnAction(state, 'life:therapy', 1);
                    const canRehab = canUseTurnAction(state, 'body:rehab', 1);
                    return (
                      <div className="space-y-4">
                        <section className="border border-[#262632] bg-[#111115] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
                                <Dumbbell className="h-4 w-4 text-[#4fb477]" /> Ironhouse Body, Workouts &amp; Medical
                              </h3>
                              <p className="mt-0.5 text-[11px] text-[#9896a3]">
                                Frame: <span className="text-[#ecebe4] font-medium">{frameLabel(frame)}</span> · Strength{' '}
                                <span className="text-[#4fb477] font-semibold tabular-nums">{str}/100</span> · Intimidate{' '}
                                <span className="text-[#d6a754] tabular-nums">{perc.intimidateBonus >= 0 ? `+${perc.intimidateBonus}` : perc.intimidateBonus}</span>{' '}
                                · Gym sets left <span className="text-[#ecebe4] tabular-nums">{Math.max(0, MAX_GYM_SETS_PER_TURN - liftUsed)}/{MAX_GYM_SETS_PER_TURN}</span>
                              </p>
                              {perc.reactionHint && <p className="mt-1 text-[10px] italic text-[#c8963e]">{perc.reactionHint}</p>}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                              <button
                                type="button"
                                disabled={!canBag}
                                onClick={() => handleBodyAction('cardio_bag')}
                                className="border border-[#4fb477]/70 bg-[#132018] px-2.5 py-1.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                              >
                                <div className="text-[10px] font-semibold text-[#ecebe4]">
                                  Heavy Bag ($18){!canBag && ' · Done'}
                                </div>
                                <div className="text-[9px] text-[#4fb477]">+2 maxHP · -14 stress</div>
                              </button>
                              <div className="border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-center">
                                <div className="text-[9px] uppercase text-[#6c6a76]">Fatigue</div>
                                <div className={b.fatigue > 70 ? 'text-[#d96363] font-semibold' : 'text-[#ecebe4]'}>{b.fatigue}%</div>
                              </div>
                              <div className="border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-center">
                                <div className="text-[9px] uppercase text-[#6c6a76]">Food Tank</div>
                                <div className={tankLow ? 'text-[#d96363] font-semibold' : 'text-[#4fb477]'}>{Math.round(state.player.food)}%</div>
                              </div>
                            </div>
                          </div>
                          {tankLow && (
                            <div className="mt-2.5 border border-[#b23a3a]/60 bg-[#241313] px-3 py-1.5 text-[10px] text-[#e08282]">
                              Food below 38% — hypertrophy gains are blocked until you eat or meal prep.
                            </div>
                          )}
                          {(b.proteinBoost > 0 || b.creatineTurns > 0 || (b.gearTurns ?? 0) > 0 || (b.gearStack ?? 0) > 0) && (() => {
                            const risk = getGearRiskLevel(b);
                            return (
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                                {b.proteinBoost > 0 && <span className="text-[#4fb477]">Protein Active ({b.proteinBoost}m)</span>}
                                {b.creatineTurns > 0 && <span className="text-[#6fa2d4]">Creatine Loaded ({b.creatineTurns}m)</span>}
                                {(b.gearTurns ?? 0) > 0 && (
                                  <span className="inline-flex items-center gap-1 font-semibold text-[#e0457b]">
                                    <PixelStatIcon id="gear" color="#e0457b" size={12} />
                                    Gear Boost ({b.gearTurns}m · Stack {b.gearStack ?? 1} · {risk.toUpperCase()} OD)
                                  </span>
                                )}
                                {(b.gearTurns ?? 0) === 0 && (b.gearStack ?? 0) > 0 && (
                                  <span className="text-[#c8963e]">
                                    Heart Strain Cooling (Stack {b.gearStack})
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </section>

                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                          {MUSCLE_META.map((m) => {
                            const val = b[m.id];
                            const pend = b.pending[m.id] ?? 0;
                            return (
                              <section key={m.id} className="border border-[#262632] bg-[#111115] p-3 space-y-2">
                                <div className="flex items-baseline justify-between gap-2">
                                    <div>
                                      <div className="text-xs font-semibold text-[#ecebe4]">{m.label}</div>
                                      <div className="text-[10px] text-[#6c6a76]">{m.exercise} · {m.caliExercise}</div>
                                    </div>
                                    <div className="text-right tabular-nums">
                                      <div className="text-xs font-semibold text-[#4fb477]">{val.toFixed(1)}</div>
                                      {pend > 0 && <div className="text-[9px] text-[#d6a754]">+{pend.toFixed(1)} queued</div>}
                                    </div>
                                  </div>
                                  <div className="h-2 bg-[#0a0a0c] border border-[#262632]/70">
                                    <div className="h-full bg-[#4fb477]" style={{ width: `${Math.min(100, val)}%` }} />
                                  </div>
                                  <div className="grid grid-cols-4 gap-1">
                                    <button
                                      type="button"
                                      disabled={liftCapped}
                                      onClick={() => handleTrainMuscle(m.id, 'cali')}
                                      className="h-7 border border-[#2e8b57]/80 bg-[#132018] text-[10px] text-[#4fb477] hover:border-[#4fb477] disabled:opacity-40"
                                    >
                                      Cali $0
                                    </button>
                                    <button
                                      type="button"
                                      disabled={liftCapped}
                                      onClick={() => handleTrainMuscle(m.id, 'form')}
                                      className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#ecebe4] hover:border-[#4fb477] disabled:opacity-40"
                                    >
                                      Form $10
                                    </button>
                                    <button
                                      type="button"
                                      disabled={liftCapped}
                                      onClick={() => handleTrainMuscle(m.id, 'heavy')}
                                      className="h-7 border border-[#c8963e]/70 bg-[#1e1810] text-[10px] text-[#d6a754] hover:border-[#d6a754] disabled:opacity-40"
                                    >
                                      Heavy $15
                                    </button>
                                    <button
                                      type="button"
                                      disabled={liftCapped}
                                      onClick={() => handleTrainMuscle(m.id, 'ego')}
                                      className="h-7 border border-[#b23a3a]/70 bg-[#241313] text-[10px] text-[#e08282] hover:border-[#d96363] disabled:opacity-40"
                                    >
                                      Ego $15
                                    </button>
                                  </div>
                              </section>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                            <h3 className="text-xs font-semibold text-[#ecebe4]">Nutrition &amp; Recovery</h3>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={!canMeal}
                                onClick={() => handleBodyAction('quick_meal')}
                                className="border border-[#d8d4c8]/60 bg-[#0a0a0c] p-2.5 text-left hover:border-[#d8d4c8] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Hot Meal (${getMealActionCost(15)}) · {mealLeft}/2
                                </div>
                                <div className="text-[10px] text-[#9896a3]">+35 food · +6 HP</div>
                              </button>
                              <button
                                type="button"
                                disabled={!canRest}
                                onClick={() => handleBodyAction('rest')}
                                className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#d8d4c8] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Rest Day (Free){!canRest && ' · Done'}
                                </div>
                                <div className="text-[10px] text-[#9896a3]">-38 fatigue · -14 stress</div>
                              </button>
                              <button
                                type="button"
                                disabled={!canProtein}
                                onClick={() => handleBodyAction('protein')}
                                className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Protein Shake (${getMealActionCost(18)}){!canProtein && ' · Done'}
                                </div>
                                <div className="text-[10px] text-[#9896a3]">+16 food · 2m gain boost</div>
                              </button>
                              <button
                                type="button"
                                disabled={!canCreatine}
                                onClick={() => handleBodyAction('creatine')}
                                className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#6fa2d4] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Creatine (${getMealActionCost(35)}){!canCreatine && ' · Done'}
                                </div>
                                <div className="text-[10px] text-[#9896a3]">+25% hypertrophy (4m)</div>
                              </button>
                              <button
                                type="button"
                                disabled={!canMealPrep}
                                onClick={() => handleBodyAction('meal_prep')}
                                className="col-span-2 border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Full Meal Prep (${getMealActionCost(45)}){!canMealPrep && ' · Done'}
                                </div>
                                <div className="text-[10px] text-[#9896a3]">100 food · 3m protein boost · -6 stress</div>
                              </button>
                              <button
                                type="button"
                                disabled={!canUseTurnAction(state, 'body:gear', 2)}
                                onClick={() => handleSteroidDeal('locker')}
                                className="col-span-2 border border-[#b23a3a]/70 bg-[#1d1115] p-2.5 text-left hover:border-[#e0457b] disabled:opacity-40"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#f2a6ba]">
                                  <span className="inline-flex items-center gap-1.5">
                                    <PixelStatIcon id="gear" color="#e0457b" size={12} />
                                    Locker Deal Vial (${STEROID_SOURCE_SPEC.locker.cost})
                                  </span>
                                  <span className="text-[10px] text-[#d6a754] tabular-nums">
                                    Stack {b.gearStack ?? 0} · {getGearRiskLevel(b) === 'none' ? 'Shady' : `${getGearRiskLevel(b).toUpperCase()} OD`}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[10px] text-[#c995a3]">
                                  +STR &amp; 1.65× gains ({STEROID_SOURCE_SPEC.locker.durationMonths}m) · -8 HP, +10 stress · dirty vial / OD risk
                                </div>
                              </button>
                            </div>
                          </section>

                          <section className="border border-[#262632] bg-[#111115] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-xs font-semibold text-[#ecebe4]">Medical, Mind &amp; Injury Care</h3>
                              {(state.player.karma ?? 0) >= 25 && (
                                <span className="text-[10px] text-[#4fb477]">Good Karma: -20% Medical</span>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={!canDoctor}
                                onClick={() => handleLifeActivity('doctor')}
                                className="border border-[#4a7ba7]/70 bg-[#141d26] p-2 text-left hover:border-[#6fa2d4] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Doctor (${getKarmaPrice(65, state.player.karma ?? 0, 'clean')}){!canDoctor && ' · Done'}
                                </div>
                                <div className="text-[10px] text-[#9896a3]">Full HP · treats body &amp; -1m inj</div>
                              </button>
                              <button
                                type="button"
                                disabled={!canTherapy}
                                onClick={() => handleLifeActivity('therapy')}
                                className="border border-[#7c5cbf]/70 bg-[#181326] p-2 text-left hover:border-[#a385e0] disabled:opacity-40"
                              >
                                <div className="text-xs font-semibold text-[#ecebe4]">
                                  Therapy (${getKarmaPrice(80, state.player.karma ?? 0, 'clean')}){!canTherapy && ' · Done'}
                                </div>
                                <div className="text-[10px] text-[#9896a3]">Stress 0 · treats mind</div>
                              </button>
                            </div>

                            {((state.player.drugTolerance ?? 0) > 0 || conds.length > 0) && (
                              <div className="space-y-1.5 border-t border-[#262632] pt-2">
                                {(state.player.drugTolerance ?? 0) > 0 && (
                                  <div className="flex items-center justify-between text-[10px] text-[#c8963e] tabular-nums">
                                    <span>Substance Tolerance · {state.player.drugTolerance}%</span>
                                    <span>{getTotalStashUnits(state)}u in stash</span>
                                  </div>
                                )}
                                {conds.length > 0 && (
                                  <div className="text-[10px] uppercase tracking-wider text-[#d96363]">Health &amp; Mind Conditions ({conds.length})</div>
                                )}
                                {conds.map((c) => {
                                  const cost = c.kind === 'mental' ? 95 : 60;
                                  const canTreat = canUseTurnAction(state, `cond:treat:${c.id}`, 1);
                                  return (
                                    <div key={c.id} className="flex items-center justify-between gap-2 border border-[#5a2828] bg-[#1a1111] p-2 text-[11px]">
                                      <div className="min-w-0">
                                        <div className="font-semibold text-[#ecebe4]">
                                          {c.label} <span className="text-[9px] uppercase text-[#c8963e]">{c.kind}</span>
                                        </div>
                                        <div className="text-[10px] text-[#9896a3]">
                                          {c.effect} {c.treated ? '· Treated' : ''}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={!canTreat}
                                        onClick={() => handleTreatCondition(c.id)}
                                        className="h-7 shrink-0 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                                      >
                                        {canTreat ? `Care $${cost}` : 'Done'}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <div className="space-y-1.5 border-t border-[#262632] pt-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] uppercase tracking-wider text-[#d6a754]">Active Injuries ({injs.length})</span>
                                {injs.length > 0 && (
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={!canRehab}
                                      onClick={() => handleBodyAction('rehab_clinic')}
                                      className="h-6 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                                    >
                                      {canRehab ? 'Clinic $85' : 'Done'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!canRehab}
                                      onClick={() => handleBodyAction('rehab_pt')}
                                      className="h-6 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477] disabled:opacity-40"
                                    >
                                      {canRehab ? 'Full PT $140' : 'Done'}
                                    </button>
                                  </div>
                                )}
                              </div>
                              {injs.length === 0 ? (
                                <p className="text-[10px] text-[#6c6a76]">No active injuries. Don&apos;t ego lift on high fatigue.</p>
                              ) : (
                                injs.map((inj) => (
                                  <div key={inj.id} className="flex items-center justify-between border border-[#5a2828] bg-[#1a1111] px-2.5 py-1.5 text-[11px]">
                                    <div>
                                      <div className="font-semibold text-[#ecebe4]">{inj.label}</div>
                                      <div className="text-[10px] text-[#9896a3] capitalize">
                                        {inj.location} · {inj.severity} · from {inj.source}
                                      </div>
                                    </div>
                                    <div className="text-right text-[10px] tabular-nums">
                                      {inj.permanent ? (
                                        <span className="text-[#d96363] font-semibold">Permanent Wear</span>
                                      ) : (
                                        <span className={inj.rehabbed ? 'text-[#4fb477]' : 'text-[#c8963e]'}>
                                          {inj.monthsLeft}m {inj.rehabbed ? '(rehab)' : ''}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </section>
                        </div>
                      </div>
                    );
                  })()}

                  {/* STREET OPS, HUSTLES, UNDERWORLD, CRISIS & GAMBLING (folded cleanly inside Ledger) */}
                  {selfSubTab === 'ledger' && (() => {
                    const ck = state.city.activeCrisis?.kind ?? null;
                    const chaosPct = getChaosScore(state);
                    const pSkills = state.player.skills;
                    const canCutPower = (pSkills?.tech ?? 0) >= 15 || (pSkills?.street ?? 0) >= 22;
                    const canFence = (pSkills?.street ?? 0) >= 12 || Boolean(state.player.gangId);
                    const canExtort = Boolean(carryWeapon || state.player.gangId || getPerceptionBonus(state.player).intimidateBonus >= 10);
                    const canHeist = Boolean(
                      carryWeapon &&
                      carryWeapon.maxAmmo > 0 &&
                      (state.player.streetRankIndex >= 2 || state.player.clout >= 75 || (pSkills?.street ?? 0) >= 35)
                    );
                    const canBrokerCalm = Boolean(
                      ck && ck !== 'asteroid' && (state.player.clout >= 35 || (state.player.karma ?? 0) >= 15)
                    );
                    const canArmoredLoot =
                      ck === 'riot' || ck === 'blackout' || ck === 'armageddon' || ck === 'solar_emp' || ck === 'asteroid';
                    const canGenFlip = (ck === 'blackout' || ck === 'armageddon' || ck === 'solar_emp') && state.player.cash >= 70;
                    const canRunChk = ck === 'crackdown' || ck === 'armageddon';
                    const showSection = (cat: 'pulse' | 'hustles' | 'underworld' | 'crisis') =>
                      actionCategory === 'all' || actionCategory === cat;

                    return (
                      <details className="border border-[#262632] bg-[#111115]" open={actionCategory === 'crisis' && Boolean(ck)}>
                        <summary className="cursor-pointer px-3.5 py-2.5 text-xs font-semibold text-[#ecebe4] select-none hover:bg-[#18181f]">
                          Personal Ops, Crisis &amp; Gambling
                          <span className="ml-2 font-normal text-[#9896a3] tabular-nums">Chaos {chaosPct}%</span>
                        </summary>
                        <div className="space-y-4 border-t border-[#262632] p-3">
                        {/* Category Filter Bar + Chaos Status */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#111115] p-2.5">
                          <div className="grid grid-cols-5 border border-[#262632] bg-[#0a0a0c]">
                            {(
                              [
                                ['all', 'All'],
                                ['pulse', 'Pulse'],
                                ['hustles', 'Hustles'],
                                ['underworld', 'Underworld'],
                                ['crisis', 'Crisis'],
                              ] as const
                            ).map(([id, lbl], idx) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setActionCategory(id)}
                                className={`h-8 px-2.5 text-[11px] font-medium ${idx > 0 ? 'border-l border-[#262632]' : ''} ${
                                  actionCategory === id ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-3 text-[11px] tabular-nums">
                            <span className="text-[#9896a3]">
                              City Chaos:{' '}
                              <span className={chaosPct >= 70 ? 'font-semibold text-[#d96363]' : chaosPct >= 45 ? 'font-semibold text-[#d6a754]' : 'text-[#4fb477]'}>
                                {chaosPct}%
                              </span>
                            </span>
                            {(state.player.nextPropDiscountPct ?? 0) > 0 && (
                              <span className="text-[#4fb477]">Deed Tip: -{state.player.nextPropDiscountPct}%</span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          {/* PULSE & SELF-CARE */}
                          {showSection('pulse') && (
                            <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h3 className="text-xs font-semibold text-[#ecebe4]">Pulse, Crew &amp; Community</h3>
                                <button
                                  type="button"
                                  onClick={() => setSelfSubTab('body')}
                                  className="text-[10px] text-[#4fb477] underline"
                                >
                                  Workouts &amp; Doctor → Body
                                </button>
                              </div>
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {(
                                  [
                                    ['meditate', 'Meditate (Free)', '-22 stress · -4 heat · +karma', true],
                                    ['block_cookout', 'Block Cookout ($45)', '+35 food · +6 bond all · -4 chaos', state.player.cash >= 45],
                                    ['burner_swap', 'Burner Swap ($25)', '-10 heat · +2 tech · swap line', state.player.cash >= 25],
                                    ['soup_kitchen', 'Soup Kitchen Shift', '+10 karma · +14 food · -5 heat', true],
                                    ['spar_pit', 'Sparring Pit ($15)', '+4 combat · +4 maxHP · -6 hp', state.player.cash >= 15],
                                    ['club', 'Night Out ($40)', '-24 stress · +6 clout', state.player.cash >= 40],
                                    ['lay_low_clean', 'Lay Low Indoors ($35)', '-16 heat · -14 stress · +8 hp', state.player.cash >= 35],
                                    ['bribe_heat', 'Bribe Sergeant ($130)', '-28 heat · patrol eyes only', state.player.cash >= 130],
                                  ] as Array<[LifeActivityId, string, string, boolean]>
                                ).map(([id, title, sub, avail]) => {
                                  const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                                  const done = !canUseTurnAction(state, `life:${id}`, 1);
                                  return (
                                    <button
                                      key={id}
                                      type="button"
                                      disabled={!canDo}
                                      onClick={() => handleLifeActivity(id)}
                                      className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                                    >
                                      <span className="text-xs font-semibold text-[#ecebe4]">
                                        {title}{done && ' · Done'}
                                      </span>
                                      <span className="text-[10px] text-[#9896a3]">{sub}</span>
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  disabled={!canUseTurnAction(state, 'encounter:walk', 1)}
                                  onClick={handleTriggerEncounter}
                                  className="sm:col-span-2 flex flex-col items-start border border-[#c8963e]/70 bg-[#1e1810] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
                                >
                                  <span className="text-xs font-semibold text-[#d6a754]">
                                    Walk the Block{!canUseTurnAction(state, 'encounter:walk', 1) && ' · Done'}
                                  </span>
                                  <span className="text-[10px] text-[#9896a3]">Trigger live street encounter</span>
                                </button>
                              </div>
                            </section>
                          )}

                          {/* STREET HUSTLES */}
                          {showSection('hustles') && (
                            <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h3 className="text-xs font-semibold text-[#4fb477]">Street Hustles &amp; Flips</h3>
                                <span className="text-[10px] text-[#9896a3]">Legit &amp; gray-market paper</span>
                              </div>
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {(
                                  [
                                    ['delivery', 'Delivery Run', activeVehicle ? '+$95+ (car)' : '+$55 courier', true],
                                    ['mixtape', 'Sell Mixtape', 'Music skill · cash + 9 clout', true],
                                    ['sneaker_resell', 'Resell Sneakers ($80)', '+$55–120 net · +8 fresh (Biz)', state.player.cash >= 80],
                                    ['backyard_cuts', 'Porch Clippers & Cuts', '+$45+ · +5 clout · +4 fresh', true],
                                    ['scrap_salvage', 'Scrap Copper Haul', '+$48–110 · physical labor', true],
                                    ['finder_tip', 'Deed Bird-Dog Tip', '+$60–95 · 15% off next deed', true],
                                    ['street_race', 'Underground Race ($40)', activeVehicle ? 'Win $160+ · -12% car' : 'Requires active car', Boolean(activeVehicle) && state.player.cash >= 40],
                                    ['crypto_flip', 'Crypto Flip ($60)', 'Tech & Biz · volatile swing', state.player.cash + state.player.bank >= 60],
                                  ] as Array<[LifeActivityId, string, string, boolean]>
                                ).map(([id, title, sub, avail]) => {
                                  const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                                  const done = !canUseTurnAction(state, `life:${id}`, 1);
                                  return (
                                    <button
                                      key={id}
                                      type="button"
                                      disabled={!canDo}
                                      onClick={() => handleLifeActivity(id)}
                                      className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                                    >
                                      <span className="text-xs font-semibold text-[#ecebe4]">
                                        {title}{done && ' · Done'}
                                      </span>
                                      <span className="text-[10px] text-[#9896a3]">{sub}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </section>
                          )}

                          {/* UNDERWORLD OPS */}
                          {showSection('underworld') && (
                            <section className="border border-[#262632] bg-[#111115] p-4 space-y-3 md:col-span-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-xs font-semibold text-[#d6a754]">Underworld Ops, Stash &amp; Heavy Crime</h3>
                                {(state.player.karma ?? 0) <= -25 && (
                                  <span className="text-[10px] text-[#d96363]">Dark Karma: -15% Plug Guns</span>
                                )}
                              </div>
                              {/* Tiered Drug Stash Ledger */}
                              {(() => {
                                const st = state.player.drugStash ?? { herb: 0, pills: 0, hard: 0 };
                                const cornerLeft = Math.max(0, 2 - getTurnActionCount(state, 'drug:corner'));
                                const bulkReady = canUseTurnAction(state, 'drug:bulk', 1);
                                const useLeft = Math.max(0, 2 - getTurnActionCount(state, 'drug:use'));
                                return (
                                  <div className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] tabular-nums">
                                      <span className="font-semibold text-[#ecebe4]">
                                        Street Stash Ledger · Tol {state.player.drugTolerance ?? 0}% · Trap Heat {state.player.trapHeat ?? 0}%
                                      </span>
                                      <span className="text-[#9896a3]">
                                        Flips {cornerLeft}/2 · Bulk {bulkReady ? '1/1' : '0/1'} · Use {useLeft}/2
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                      {(['herb', 'pills', 'hard'] as DrugTierId[]).map((tier) => {
                                        const spec = DRUG_TIER_CATALOG[tier];
                                        const qty = st[tier] ?? 0;
                                        return (
                                          <div key={tier} className="space-y-1.5 border border-[#262632] bg-[#111115] p-2.5 text-[11px]">
                                            <div className="flex items-center justify-between gap-1">
                                              <span className="font-semibold text-[#ecebe4]">{spec.name}</span>
                                              <span className="font-semibold text-[#d6a754] tabular-nums">{qty}u</span>
                                            </div>
                                            <p className="text-[10px] text-[#9896a3] tabular-nums">
                                              ${spec.streetPriceMin}–${spec.streetPriceMax}/u · +{spec.flipHeat} heat
                                            </p>
                                            <div className="grid grid-cols-3 gap-1">
                                              <button
                                                type="button"
                                                disabled={qty < 1 || cornerLeft <= 0}
                                                onClick={() => {
                                                  const r = flipDrugStash(state, tier, 'corner');
                                                  setState(r.state);
                                                  setToast(r.msg);
                                                  playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                                                }}
                                                className="h-7 border border-[#c8963e] bg-[#211a10] text-[10px] text-[#ecebe4] disabled:opacity-40"
                                              >
                                                Flip 1
                                              </button>
                                              <button
                                                type="button"
                                                disabled={qty < 2 || !bulkReady}
                                                onClick={() => {
                                                  const r = flipDrugStash(state, tier, 'bulk');
                                                  setState(r.state);
                                                  setToast(r.msg);
                                                  playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                                                }}
                                                className="h-7 border border-[#b23a3a] bg-[#1f1313] text-[10px] text-[#e08282] disabled:opacity-40"
                                              >
                                                Bulk
                                              </button>
                                              <button
                                                type="button"
                                                disabled={qty < 1 || useLeft <= 0}
                                                onClick={() => {
                                                  const r = useFromDrugStash(state, tier);
                                                  setState(r.state);
                                                  setToast(r.msg);
                                                  playSfx(r.ok ? 'click' : 'click', state.settings.muted);
                                                }}
                                                className="h-7 border border-[#7c5cbf] bg-[#1e182b] text-[10px] text-[#d5c6f2] disabled:opacity-40"
                                              >
                                                Use
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                    <button
                                      type="button"
                                      disabled={!canUseTurnAction(state, 'body:gear', 2)}
                                      onClick={() => handleSteroidDeal('plug')}
                                      className="flex w-full items-center justify-between gap-2 border border-[#c8963e]/60 bg-[#1a1410] px-2.5 py-2 text-left hover:border-[#e5b84b] disabled:opacity-40"
                                    >
                                      <div>
                                        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#e5be73]">
                                          <PixelStatIcon id="gear" color="#e5be73" size={12} />
                                          Plug Grade Gear (${STEROID_SOURCE_SPEC.plug.cost})
                                        </div>
                                        <div className="text-[10px] text-[#9896a3]">
                                          Cleaner {STEROID_SOURCE_SPEC.plug.durationMonths}m boost · -4 HP, +6 stress, +5 heat · lower OD risk
                                        </div>
                                      </div>
                                      <span className="shrink-0 text-[10px] font-semibold text-[#d6a754] tabular-nums">
                                        Stack {state.player.body?.gearStack ?? 0}
                                      </span>
                                    </button>
                                    <p className="text-[10px] text-[#6c6a76]">
                                      Re-up wholesale at Alley Plug &amp; Stash on the Map. Heavy flipping can pull homies or family into spirals.
                                    </p>
                                  </div>
                                );
                              })()}
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                                {(
                                  [
                                    ['pickpocket', 'Pickpocket', 'Low risk · +8 heat', true],
                                    ['shoplift', 'Shoplift Merch', 'Quick flip · +6 heat', true],
                                    ['porch_pirate', 'Porch Pirate', 'Suburbs parcels · +10 heat', true],
                                    ['fence_goods', 'Fence Hot Tech', canFence ? '+$95–150 · +10 heat' : 'Need Street 12+ or gang', canFence],
                                    ['card_skimming', 'Clone ATM Cards', 'Tech skill · +$80+ · +12 heat', true],
                                    ['front_skim', 'Skim Front Books', state.properties.some((pr) => pr.isFront) || (pSkills?.business ?? 0) >= 25 ? '+$110+ · Business/Front' : 'Need Front or Biz 25+', state.properties.some((pr) => pr.isFront) || (pSkills?.business ?? 0) >= 25],
                                    ['drug_corner', 'Trap Corner', '$95+ · +Street Smarts', true],
                                    ['extortion', 'Shake Down Store', canExtort ? '$120+ · +18 heat' : 'Need weapon/crew/muscle', canExtort],
                                    ['burglary', 'Burglary', 'Tech & weapon help haul', true],
                                    ['boost_car', 'Boost a Whip', 'Tech helps · high heat', true],
                                    ['chop_shop', 'Strip Whip for Parts', activeVehicle ? '68% value cash · strips car' : 'Requires active whip', Boolean(activeVehicle)],
                                    ['scanner_sweep', 'Police Scanner ($40)', '-10 heat · ambush shield 1m', state.player.cash >= 40],
                                    ['frame_rival', 'Frame Rival ($50)', 'Sparks beef · +12 chaos', state.player.cash >= 50 && state.gangs.filter((g) => g.isActive && g.id !== state.player.gangId).length >= 2],
                                    ['cut_power', 'Cut Substation Power', canCutPower ? '+28 chaos · can ignite BLACKOUT' : 'Need Tech 15+ or Street 22+', canCutPower],
                                    ['armored_heist', 'Armored Van Score', canHeist ? '$460–$850 · extreme heat' : 'Need gun + R2/75 clout', canHeist],
                                  ] as Array<[LifeActivityId, string, string, boolean]>
                                ).map(([id, title, sub, avail]) => {
                                  const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                                  const done = !canUseTurnAction(state, `life:${id}`, 1);
                                  return (
                                    <button
                                      key={id}
                                      type="button"
                                      disabled={!canDo}
                                      onClick={() => handleLifeActivity(id)}
                                      className={`flex flex-col items-start border p-2.5 text-left disabled:opacity-40 ${
                                        id === 'scanner_sweep'
                                          ? 'border-[#4a7ba7]/60 bg-[#121922] hover:border-[#6fa2d4]'
                                          : 'border-[#5a2828] bg-[#1a1111] hover:border-[#b23a3a]'
                                      }`}
                                    >
                                      <span className="text-xs font-semibold text-[#ecebe4]">
                                        {title}{done && ' · Done'}
                                      </span>
                                      <span className="text-[10px] text-[#9896a3]">{sub}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </section>
                          )}

                          {/* CRISIS SURVIVAL OPS */}
                          {showSection('crisis') && (
                            <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5 md:col-span-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-xs font-semibold text-[#ecebe4]">
                                  Crisis Survival &amp; Block Defense
                                </h3>
                                <span
                                  className="text-[10px] font-medium tabular-nums"
                                  style={{ color: ck ? CRISIS_META[ck].accent : '#9896a3' }}
                                >
                                  {ck ? `${CRISIS_META[ck].title} · ${state.city.activeCrisis?.monthsLeft}m` : 'No active crisis'}
                                </span>
                              </div>
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                                  {(() => {
                                    const activeProps = state.properties.filter((pr) =>
                                      isRecordInActiveSector(state, pr.sectorKey)
                                    );
                                    const fortifyCost = Math.min(180, Math.max(65, activeProps.length * 65));
                                    const ops: Array<[LifeActivityId, string, string, boolean]> = [
                                      [
                                        'fortify_block',
                                        `Fortify Owned Blocks ($${fortifyCost})`,
                                        activeProps.length > 0
                                          ? '3m loot immunity across all blocks here'
                                          : 'Own at least 1 property in this city first',
                                        activeProps.length > 0 && state.player.cash + state.player.bank >= fortifyCost,
                                      ],
                                    ];
                                    if (ck !== 'asteroid') {
                                      ops.push([
                                        'broker_calm',
                                        'Broker Street Calm',
                                        canBrokerCalm ? '-22 chaos · -1m active crisis' : 'Active crisis + Clout 35/Karma 15',
                                        canBrokerCalm,
                                      ]);
                                    }
                                    if (ck === 'tsunami') {
                                      ops.push(
                                        ['sandbag_block', 'Sandbag Waterfront ($55)', 'Shields flooded blocks · +karma', state.player.cash >= 55],
                                        ['salvage_flood', 'Salvage Flooded Freight', 'Pull cargo & cash from surge', true],
                                        ['rescue_locals', 'Rescue Stranded Locals', '+karma · +clout · fatigue risk', true]
                                      );
                                    } else if (ck === 'zombie') {
                                      ops.push(
                                        ['clear_infected', 'Clear Infected Block', Boolean(carryWeapon) ? 'Armed sweep · cash & clout' : 'Risky unarmed · bring carry iron', true],
                                        ['scavenge_meds', 'Scavenge Med Supplies', 'Loot trauma kits & sell surplus', true]
                                      );
                                    } else if (ck === 'quake') {
                                      ops.push(
                                        ['excavate_shop', 'Excavate Collapsed Shop', 'Pull cash & gear from rubble', true],
                                        ['aid_rubble', 'Pull Survivors From Rubble', '+karma · +clout · strain risk', true]
                                      );
                                    } else if (ck === 'solar_emp') {
                                      ops.push(
                                        ['crack_atm', 'Crack Dead ATM', 'Pry cash from offline vault · +heat', true],
                                        ['flip_radios', 'Flip Hand-Crank Radios ($45)', 'High demand during blackout', state.player.cash >= 45],
                                        ['sell_generators', 'Flip Generators ($70)', canGenFlip ? '+$110–190 net profit' : 'Requires $70 cash', canGenFlip]
                                      );
                                    } else if (ck === 'asteroid') {
                                      ops.push(
                                        ['end_days_party', 'Throw Last-Night Block Party', 'Burn stress · max clout & karma', true],
                                        ['settle_scores', 'Settle Final Scores', 'Confront rivals before impact', true],
                                        ['loot_store', 'Loot Shuttered Store', 'Last-days haul · zero consequence', canArmoredLoot]
                                      );
                                    } else {
                                      ops.push(
                                        [
                                          'loot_store',
                                          'Loot Shuttered Store',
                                          canArmoredLoot ? '+$140–330 · +18 heat · +8 chaos' : 'Requires Blackout/Riot/Armageddon',
                                          canArmoredLoot,
                                        ],
                                        [
                                          'sell_generators',
                                          'Flip Generators ($70)',
                                          canGenFlip ? '+$110–190 net profit' : 'Requires Blackout/Armageddon + $70',
                                          canGenFlip,
                                        ],
                                        [
                                          'run_checkpoint',
                                          'Run Barricade Smuggle',
                                          canRunChk ? '+$210–400 · extreme heat' : 'Requires Crackdown/Armageddon',
                                          canRunChk,
                                        ]
                                      );
                                    }
                                    return ops;
                                  })().map(([id, title, sub, avail]) => {
                                    const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                                    const done = !canUseTurnAction(state, `life:${id}`, 1);
                                    return (
                                      <button
                                        key={id}
                                        type="button"
                                        disabled={!canDo}
                                        onClick={() => handleLifeActivity(id)}
                                        className="flex flex-col items-start border border-[#c8963e]/50 bg-[#1a1610] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
                                      >
                                        <span className="text-xs font-semibold text-[#ecebe4]">
                                          {title}{done && ' · Done'}
                                        </span>
                                        <span className="text-[10px] text-[#9896a3]">{sub}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </section>
                            )}

                          {/* GAMBLING & PROP ACTION */}
                          {(() => {
                            const tableUsed = getTurnActionCount(state, 'gamble:table');
                            const tableLeft = Math.max(0, 3 - tableUsed);
                            const canLotto = canUseTurnAction(state, 'gamble:lottery', 1);
                            return (
                              <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5 md:col-span-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h3 className="text-xs font-semibold text-[#ecebe4]">
                                    Backroom Gambling <span className="font-normal text-[#9896a3]">({tableLeft}/3 hands left)</span>
                                  </h3>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {[25, 50, 100, 250, 500].map((amt) => (
                                      <button
                                        key={amt}
                                        type="button"
                                        onClick={() => setWager(amt)}
                                        className={`h-7 border px-2 text-[10px] tabular-nums ${
                                          wager === amt ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                                        }`}
                                      >
                                        ${amt}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                                  <button
                                    type="button"
                                    disabled={tableLeft <= 0}
                                    onClick={() => handleGambling('dice', wager)}
                                    className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
                                  >
                                    <div className="text-xs font-semibold text-[#ecebe4]">
                                      Street Dice (${wager})
                                    </div>
                                    <div className="text-[10px] text-[#9896a3]">Roll 7/11 for 2×</div>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={tableLeft <= 0}
                                    onClick={() => handleGambling('ceelo', wager)}
                                    className="border border-[#c8963e]/60 bg-[#1c1710] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
                                  >
                                    <div className="text-xs font-semibold text-[#d6a754]">
                                      Cee-Lo Ring (${wager})
                                    </div>
                                    <div className="text-[10px] text-[#9896a3]">4-5-6 2.4× · Trips 3×</div>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={tableLeft <= 0}
                                    onClick={() => handleGambling('blackjack', wager)}
                                    className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
                                  >
                                    <div className="text-xs font-semibold text-[#ecebe4]">
                                      Blackjack (${wager})
                                    </div>
                                    <div className="text-[10px] text-[#9896a3]">Beat dealer (2×)</div>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={tableLeft <= 0}
                                    onClick={() => handleGambling('prop_bet', wager)}
                                    className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#6fa2d4] disabled:opacity-40"
                                  >
                                    <div className="text-xs font-semibold text-[#ecebe4]">
                                      Turf Prop Bet (${wager})
                                    </div>
                                    <div className="text-[10px] text-[#9896a3]">1.85× + 4 clout</div>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!canLotto}
                                    onClick={() => handleGambling('lottery', 10)}
                                    className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                                  >
                                    <div className="text-xs font-semibold text-[#ecebe4]">
                                      Lottery ($10){!canLotto && ' · Done'}
                                    </div>
                                    <div className="text-[10px] text-[#9896a3]">25× jackpot ($250)</div>
                                  </button>
                                </div>
                              </section>
                            );
                          })()}
                        </div>
                        </div>
                      </details>
                    );
                  })()}

                  {/* SUB-TAB: GEAR (MERGED ARMORY + VEHICLES & DEEDS) */}
                  {selfSubTab === 'gear' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 border border-[#262632] bg-[#0a0a0c]">
                        <button
                          type="button"
                          onClick={() => setGearSection('armory')}
                          className={`h-8 text-xs font-medium ${gearSection === 'armory' ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'}`}
                        >
                          Armory &amp; Loadout
                        </button>
                        <button
                          type="button"
                          onClick={() => setGearSection('assets')}
                          className={`h-8 border-l border-[#262632] text-xs font-medium ${gearSection === 'assets' ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'}`}
                        >
                          Vehicles &amp; Deeds
                        </button>
                      </div>
                      {regionEnabled && (() => {
                        const boat = getActiveBoat(state);
                        const used = getPlayerCargoUsed(state);
                        const cap = getPlayerCargoCapacity(state);
                        const heldItems = REGION_COMMODITIES.map((c) => ({
                          def: c,
                          qty: state.player.cargoManifest?.[c.id]?.qty ?? 0,
                        })).filter((x) => x.qty > 0);
                        const dockTile = state.tiles.find((x) => x.poiType === 'dock' || x.landmark === 'dock');
                        return (
                          <section className="border border-[#4a7ba7]/60 bg-[#101822] p-3 text-[11px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#9ecbf0]">Boats &amp; Cargo Hold</span>
                                <span className="ml-2 text-[10px] text-[#9896a3] tabular-nums">
                                  {boat ? `${boat.name} (+${boat.cargoBonus} cap)` : 'No boat owned'} · Hold {used}/{cap}
                                </span>
                              </div>
                              {dockTile && (
                                <button
                                  type="button"
                                  onClick={() => jumpToTile(dockTile.col, dockTile.row)}
                                  className="border border-[#6fa2d4] bg-[#121c26] px-2 py-0.5 text-[10px] font-medium text-[#ecebe4] hover:border-[#ecebe4]"
                                >
                                  Go to Dock →
                                </button>
                              )}
                            </div>
                            {heldItems.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-[#d6a754] tabular-nums">
                                {heldItems.map((it) => (
                                  <span key={it.def.id}>
                                    {it.def.shortName} ×{it.qty}
                                  </span>
                                ))}
                              </div>
                            )}
                          </section>
                        );
                      })()}
                      {gearSection === 'armory' ? (
                        <ArmorySubTab
                          state={state}
                          carryWeapon={carryWeapon}
                          onSetState={setState}
                          onToast={setToast}
                        />
                      ) : (
                        <AssetsSubTab
                          state={state}
                          totalMonthlyRent={totalMonthlyRent}
                          onSetState={setState}
                          onToast={setToast}
                          onReclaimImpound={handleReclaimImpound}
                          onTuneVehicle={handleTuneVehicle}
                          onLaunderCash={handleLaunderCash}
                          onToggleFront={handleToggleFront}
                          onMoveHome={handleMoveHome}
                          onUpgradeProperty={handleUpgradeProperty}
                          onSellProperty={handleSellProperty}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ---------------- TAB: CITY ---------------- */}
        {activeTab === 'city' && (
          <CityTabPanel
            state={state}
            totalMonthlyRent={totalMonthlyRent}
            onJumpToTile={jumpToTile}
            onToggleFront={handleToggleFront}
            onUpgradeProperty={handleUpgradeProperty}
            onToast={setToast}
            regionEnabled={regionEnabled}
            onSelectNeighbor={(key) => {
              setSelectedRegionKey(key);
              setActiveTab('map');
              playSfx('click', state.settings.muted);
            }}
          />
        )}
      </main>

      <OverlaysAndModals
        state={state}
        headingFont={headingFont}
        confirmDanger={confirmDanger}
        confirmDefectGang={confirmDefectGang}
        npcOutcome={npcOutcome}
        onResolveTrial={(choice) => {
          setState((prev) => resolveCourtTrial(prev, choice));
          playSfx(choice === 'bail' ? 'coin' : choice === 'plead_guilty' ? 'prison' : 'gavel', state.settings.muted);
        }}
        onResolveEventChoice={resolveEventChoice}
        onResolveEncounter={handleResolveEncounter}
        onConfirmDanger={(target) => {
          const updated = executeRelationshipAction(state, target.npcId, target.action);
          setState(updated);
          setConfirmDanger(null);
          presentNpcOutcome(state, updated, target.action);
        }}
        onCancelDanger={() => setConfirmDanger(null)}
        onConfirmDefectGang={(target) => {
          const res = attemptJoinGang(state, target.targetGangId, { confirmDefect: true });
          setConfirmDefectGang(null);
          setState(res.state);
          setToast(res.msg);
          playSfx(res.beatdown ? 'hit' : res.ok ? 'milestone' : 'click', state.settings.muted);
        }}
        onCancelDefectGang={() => {
          setConfirmDefectGang(null);
          playSfx('click', state.settings.muted);
        }}
        onDismissAlert={() => {
          setState((prev) => ({
            ...prev,
            pendingAlerts: (prev.pendingAlerts ?? []).slice(1),
          }));
          playSfx('click', state.settings.muted);
        }}
        onDismissAllAlerts={() => {
          setState((prev) => ({
            ...prev,
            pendingAlerts: [],
          }));
          playSfx('click', state.settings.muted);
        }}
        onDismissNpcOutcome={() => {
          setNpcOutcome(null);
          playSfx('click', state.settings.muted);
        }}
      />

      {interviewSession && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[56] flex items-center justify-center bg-[#0a0a0c]/85 text-xs text-[#9896a3]">
              Loading interview...
            </div>
          }
        >
          <InterviewModal
            session={interviewSession}
            state={state}
            headingFont={headingFont}
            onAnswer={(optionId) => {
              if (!interviewSession) return;
              const res = answerInterviewQuestion(state, interviewSession, optionId);
              setState(res.state);
              setInterviewSession(res.session);
              if (res.session.outcome === 'hired') playSfx('milestone', state.settings.muted);
              else if (res.session.outcome === 'rejected') playSfx('hit', state.settings.muted);
              else playSfx('click', state.settings.muted);
            }}
            onClose={() => {
              setInterviewSession(null);
              playSfx('click', state.settings.muted);
            }}
          />
        </Suspense>
      )}

      {/* THE CITY RAG NEWSPAPER READER */}
      {ragOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0c]/85 text-xs text-[#9896a3]">
              Loading newspaper...
            </div>
          }
        >
          <CityRagModal
            open={ragOpen}
            state={state}
            onClose={() => setRagOpen(false)}
            onJumpToTile={jumpToTile}
            onOpenWorldWire={() => {
              setActiveTab('feed');
              setFeedSubTab('news');
            }}
          />
        </Suspense>
      )}

      {/* SETTINGS & MODULES MODAL */}
      {settingsOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0c]/85 text-xs text-[#9896a3]">
              Loading settings...
            </div>
          }
        >
          <SettingsModal
            open={settingsOpen}
            initialTab={settingsInitialTab}
            state={state}
            selectedTileId={selectedTileId}
            onClose={() => setSettingsOpen(false)}
            onUpdateSettings={updateSettings}
            onTogglePlugin={togglePlugin}
            onManualSave={() => setState((prev) => saveGameNow(prev))}
            onImportState={(imported) => {
              setState(imported);
              setSelectedTileId(imported.player.homeTileId || getFallbackHomeTileId(imported));
            }}
            onWipeNewCity={handleWipeNewCity}
            onApplyCityPools={handleApplyCityPools}
            onSyncCustomGangs={handleSyncCustomGangs}
            onCustomPacksChanged={handleCustomPacksChanged}
            onTriggerCrisis={
              devMode
                ? (kind) => {
                    const isDry =
                      state.city.geographyType === 'inland_corridor' ||
                      state.city.geographyType === 'Inland Corridor' ||
                      Boolean(state.region?.isLandlocked);
                    setState((prev) => (kind ? triggerManualCrisis(prev, kind) : clearCityCrisis(prev)));
                    playSfx(kind ? 'ambush' : 'click', state.settings.muted);
                    setToast(
                      kind
                        ? kind === 'tsunami' && isDry
                          ? `${CRISIS_META[kind].title} manually forced (inland city override).`
                          : `${CRISIS_META[kind].title} triggered.`
                        : 'City crisis cleared.'
                    );
                  }
                : undefined
            }
            onDevUpdateState={devMode ? (next) => setState(next) : undefined}
            onDevFocusTile={
              devMode
                ? (col, row) => {
                    setSelectedTileId(`${col},${row}`);
                    setFocusRequest({ col, row, nonce: Date.now() });
                  }
                : undefined
            }
            onSendTrain={devMode ? () => setTrainTriggerNonce((n) => n + 1) : undefined}
            onReplayTutorial={handleReplayTutorial}
          />
        </Suspense>
      )}

      <AchievementToastStack
        items={achievementToasts}
        onDismiss={handleDismissAchievementToast}
        onOpenDrawer={handleOpenTrophyFromToast}
      />

      {trophyDrawerOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0c]/85 text-xs text-[#9896a3]">
              Loading trophies...
            </div>
          }
        >
          <TrophyDrawer
            open={trophyDrawerOpen}
            initialCategory={trophyCategory}
            profile={lifetimeProfile}
            state={state}
            onClose={() => setTrophyDrawerOpen(false)}
            onTogglePerks={handleTogglePerks}
            onReplayTutorial={handleReplayTutorial}
          />
        </Suspense>
      )}

      <SpotlightTutorial
        open={
          tutorialOpen &&
          !showSplash &&
          state.player.hasStarted &&
          !state.player.dead &&
          !state.prison &&
          !state.pendingTrial &&
          !state.pendingAmbush &&
          !state.pendingEncounter &&
          !state.pendingCheckpoint &&
          !state.pendingEvent &&
          !settingsOpen &&
          !trophyDrawerOpen &&
          !ragOpen
        }
        stepIndex={tutorialStepIndex}
        activeTab={activeTab}
        onRequestTab={(tab) => setActiveTab(tab)}
        onStepChange={(idx) => {
          setTutorialStepIndex(idx);
          playSfx('click', state.settings.muted);
        }}
        onComplete={handleCompleteTutorial}
        onSkip={handleSkipTutorial}
      />

      {/* PINNED + NEXT TURN & BOTTOM 5-TAB NAV */}
      <footer className="safe-footer shrink-0 border-t border-[#262632] bg-[#111115]">
        <div className="mx-auto w-full max-w-6xl">
          <div className={`flex items-center gap-2 border-b border-[#262632] px-3 ${compact ? 'py-1.5' : 'py-2'} sm:px-5`}>
            <button
              type="button"
              data-tour-id="tour-next-turn"
              onClick={handleNextTurn}
              className="flex h-10 flex-1 items-center justify-center gap-2 border border-[#2e8b57] bg-[#2e8b57] px-4 text-sm font-semibold text-[#0a0a0c] hover:bg-[#3aa568] active:scale-[0.99] transition-transform"
            >
              <Plus className="h-4 w-4" />
              Next Turn
              <span className="hidden text-xs font-normal text-[#0e2619] sm:inline tabular-nums">
                ({formatDate(state.month === 12 ? 1 : state.month + 1, state.month === 12 ? state.timeline_year + 1 : state.timeline_year)})
              </span>
            </button>
          </div>
          <nav className="grid grid-cols-5" aria-label="Main navigation">
            {(
              [
                { id: 'feed', label: 'Feed', Icon: ScrollText, dot: Boolean(state.pendingEvent) },
                { id: 'map', label: 'Map', Icon: MapIcon, dot: Boolean(state.pendingAmbush) },
                { id: 'people', label: 'People', Icon: Users, dot: false },
                { id: 'self', label: 'Self', Icon: User, dot: state.player.food <= 20 || Boolean(state.prison) },
                { id: 'city', label: 'City', Icon: Building2, dot: false },
              ] as const
            ).map(({ id, label, Icon, dot }) => (
              <button
                key={id}
                type="button"
                data-tour-id={`tour-${id}`}
                onClick={() => {
                  setActiveTab(id);
                  playSfx('click', state.settings.muted);
                }}
                className={`flex ${compact ? 'h-12' : 'h-14'} flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
                  activeTab === id ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>
                  {label}
                  {dot ? ' •' : ''}
                </span>
              </button>
            ))}
          </nav>
        </div>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
