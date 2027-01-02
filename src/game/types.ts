export type CityBiome = 'temperate' | 'desert' | 'forest' | 'coastal' | 'mixed';

export type ZoneType =
  | 'downtown'
  | 'commercial'
  | 'projects'
  | 'hood'
  | 'suburbs'
  | 'industrial'
  | 'waterfront'
  | 'park'
  | 'desert'
  | 'woods'
  | 'beach'
  | 'meadow'
  | 'rural';

export type RoadType = 'arterial' | 'street' | 'alley' | 'footpath' | 'bridge';

export type LandmarkType =
  | 'barber'
  | 'diner'
  | 'laundromat'
  | 'autoshop'
  | 'pawn'
  | 'clinic'
  | 'gym'
  | 'precinct'
  | 'bank'
  | 'studio'
  | 'courthouse'
  | 'court'
  | 'warehouse'
  | 'corner'
  | 'mansion'
  | 'park'
  | 'home'
  | 'liquor'
  | 'bar'
  | 'gas_station'
  | 'stash_house'
  | 'factory'
  | 'dock'
  | 'strip_mall'
  | 'strip_club'
  | 'nightclub'
  | 'transit_hub'
  | 'rail_stop'
  | null;

export type PoiType = Exclude<LandmarkType, null>;

export type Gender = 'man' | 'woman' | 'non-binary';
export type HairStyle =
  | 'waves'
  | 'fade'
  | 'taper'
  | 'hightop'
  | 'braids'
  | 'cornrows'
  | 'bald'
  | 'afro'
  | 'locs'
  | 'buzz'
  | 'slick'
  | 'bob'
  | 'ponytail'
  | 'long'
  | 'puff'
  | 'mohawk'
  | 'mullet'
  | 'edgar'
  | 'twists'
  | 'shag'
  | 'buns'
  | 'pixie'
  | 'curly'
  | `custom_${string}`;
export type FacialHair = 'none' | 'stubble' | 'goatee' | 'beard' | 'mustache' | `customFacial_${string}`;
export type OutfitStyle = 'tee' | 'tank' | 'flannel' | 'bomber' | 'track' | 'hoodie' | `customOutfit_${string}`;
export type GangAccessory = 'none' | 'cap' | 'durag' | 'head_bandana' | 'neck_bandana';
export type EyeExpression = 'steady' | 'focused' | 'sharp' | 'wide' | 'weary';
export type BrowStyle = 'flat' | 'arched' | 'angled_stern' | 'thick_steady' | 'raised_skeptic';
export type MouthExpression = 'calm' | 'firm_set' | 'smirk' | 'slight_smile' | 'tense';
export type IrisToneId = 'espresso' | 'warm_brown' | 'hazel' | 'amber' | 'steel_blue' | 'moss_green';

export type OriginType =
  | 'two-parent'
  | 'single parent'
  | 'aunty/grandma'
  | 'older sibling only'
  | 'giant household'
  | 'adopted/foster';

export type HeritageCode = 'blk_us' | 'lat_mx' | 'lat_cb' | 'wht_us' | 'asn' | 'sa' | 'afr' | 'mix';
export type NpcTrait = 'hothead' | 'loyal' | 'paranoid' | 'greedy' | 'straight-edge';
export type GrudgeTag = 'none' | 'tension' | 'beef' | 'blood';
export type NpcGroup = 'family' | 'homie' | 'partner' | 'rival' | 'coworker' | 'crew';

export type FeedCategory = 'life' | 'social' | 'money' | 'conflict' | 'gang' | 'law' | 'milestone' | 'news';
export type TabId = 'feed' | 'map' | 'people' | 'self' | 'city';
export type SelfSubTab = 'profile' | 'activities' | 'gang' | 'body' | 'gear' | 'ledger';
export type FeedSubTab = 'life' | 'news';

export type MuscleGroup = 'chest' | 'lats' | 'arms' | 'legs' | 'core';
export type InjuryLocation = 'shoulder' | 'knee' | 'ribs' | 'wrist' | 'back' | 'ankle' | 'jaw';
export type InjurySeverity = 'mild' | 'moderate' | 'severe';
export type BodyFrame = 'lean' | 'average' | 'solid' | 'built' | 'unit' | 'hulking';

export interface InjuryRecord {
  id: string;
  location: InjuryLocation;
  severity: InjurySeverity;
  label: string;
  monthsLeft: number;
  rehabbed: boolean;
  permanent: boolean;
  source: 'gym' | 'fight' | 'ambush' | 'street';
}

export interface BodyState {
  chest: number;
  lats: number;
  arms: number;
  legs: number;
  core: number;
  pending: Record<MuscleGroup, number>;
  fatigue: number; // 0..100
  proteinBoost: number; // remaining turns
  creatineTurns: number; // remaining turns
  gearTurns?: number; // remaining months of steroid boost
  gearStack?: number; // consecutive/stacked dose count for OD & strain risk
  gearSource?: 'locker' | 'plug' | null;
  lastTrainedTurn: number;
}

export interface StreetEncounterChoice {
  id: string;
  label: string;
  preview: string;
  risk: 'low' | 'med' | 'high';
}

export interface StreetEncounter {
  id: string;
  kind:
    | 'fiend'
    | 'gang_check'
    | 'granny'
    | 'cat_rescue'
    | 'hustler'
    | 'lost_outsider'
    | 'busker'
    | 'stray_dog'
    | 'godman_freeman'
    | 'late_night_ufo'
    | 'bootleg_opus_plug'
    | 'calisthenics_prophet'
    | 'calaveras_vampire'
    | 'corner_store_bigfoot'
    | 'parked_car_philosophers'
    | 'invisible_designer';
  title: string;
  location: string;
  body: string;
  quote: string;
  speakerName: string;
  speakerGender: Gender;
  speakerSkin: string;
  speakerHair: HairStyle;
  speakerHairColor: string;
  speakerBandana?: string | null;
  perceptionNote?: string;
  gangId?: GangId;
  choices: StreetEncounterChoice[];
}

export type GangId = string;
export type GangInitiationType = 'jump_in' | 'vouch' | 'clout' | 'tax_run';
export type PrisonGangId = 'none' | 'south_yard' | 'iron_block' | 'east_pod';
export type PrisonJobId = 'none' | 'kitchen' | 'laundry' | 'library';

export type RelationshipActionId =
  | 'talk'
  | 'hang_out'
  | 'compliment'
  | 'gift'
  | 'ask_cash'
  | 'crash_couch'
  | 'job_plug'
  | 'borrow_car'
  | 'lay_low'
  | 'flirt'
  | 'date'
  | 'make_love'
  | 'propose'
  | 'argue'
  | 'intimidate'
  | 'beat_up'
  | 'rob'
  | 'set_up'
  | 'kill'
  | 'recruit'
  | 'promote'
  | 'demote'
  | 'call_backup'
  | 'snitch'
  | 'cut_off'
  | 'intro'
  | 'marry'
  | 'divorce'
  | 'break_up'
  | 'post_bail'
  | 'breakout_npc'
  | 'tax_npc'
  | 'contract_hit'
  | 'hush_money'
  | 'wire_cash'
  | 'invite_city'
  | 'dispatch_city';

export type EducationLevel = 'none' | 'ged' | 'trade' | 'college' | 'law';
export type SkillKey = 'tech' | 'business' | 'music' | 'law' | 'street';
export type FocusHabitId =
  | 'street_smarts'
  | 'tech_grind'
  | 'business_study'
  | 'studio_sessions'
  | 'law_reading'
  | 'conditioning'
  | 'mind_rest'
  | 'side_hustle'
  | 'networking'
  | 'heist_prep';

export interface FocusHabitProgress {
  /** Consecutive active streak months; decays by -1/mo when unslotted. */
  streak: number;
  /** Lifetime total months trained in this habit. */
  totalMonths: number;
  /** Highest streak ever reached in this habit. */
  bestStreak: number;
}

export interface PlayerFocusState {
  /** Up to 4 unique active habit slots. */
  slots: Array<FocusHabitId | null>;
  /** Persistent streak & lifetime counters per habit. */
  progress: Partial<Record<FocusHabitId, FocusHabitProgress>>;
  /** Total habit-months completed across all habits (for legacy stats). */
  totalGrindMonths: number;
}
export type HealthConditionId =
  | 'cold'
  | 'flu'
  | 'migraine'
  | 'depression'
  | 'ptsd'
  | 'addiction'
  | 'hypertension';

export type SubstanceType = 'alcohol' | 'lean' | 'painkillers' | 'weed' | 'uppers';

export interface SubstanceStatus {
  tolerance: number; // 0..100
  dependency: number; // 0..100
  daysSinceLastUse: number;
  withdrawalActive: boolean;
}

export interface PlayerAddictionState {
  substances: Partial<Record<SubstanceType, SubstanceStatus>>;
  overallDependencyScore: number; // 0..100
  lastInterventionTurn?: number;
  interventionsCount?: number;
  soberStreakTurns: number;
  hasSoberClarityPerk?: boolean;
  rehabMonthsLeft?: number;
  rehabKind?: 'clinic' | 'church';
  promisedQuitUntilTurn?: number;
  promisedNpcId?: string | null;
}

export interface HealthCondition {
  id: HealthConditionId;
  label: string;
  kind: 'physical' | 'mental';
  severity: 'mild' | 'moderate' | 'severe';
  monthsActive: number;
  treated: boolean;
  effect: string;
}

export interface EnrollmentState {
  program: Exclude<EducationLevel, 'none'>;
  label: string;
  monthsLeft: number;
  totalMonths: number;
  tuitionPerMonth: number;
}

export interface GangMission {
  id: string;
  kind: 'turf_hit' | 'tribute' | 'stash_run' | 'recruit' | 'cool_heat';
  title: string;
  detail: string;
  rewardCash: number;
  rewardClout: number;
  rewardTreasury: number;
  targetTileId?: string;
  targetGangId?: GangId;
  expiresTurn: number;
}

export interface HeritageMixEntry {
  code: HeritageCode;
  pct: number;
}

export interface StatDelta {
  label: string;
  tone: 'pos' | 'neg' | 'neutral' | 'heat' | 'purple' | 'bone' | 'gold' | 'blue';
}

export type WeaponTier = 0 | 1 | 2 | 3 | 4;

export interface WeaponDef {
  id: string;
  name: string;
  kind: 'melee' | 'handgun' | 'smg' | 'shotgun' | 'rifle';
  tier?: WeaponTier;
  damage: number;
  maxAmmo: number;
  ammoCost: number;
  price: number;
  resale: number;
  heatPenalty: number;
  illegal: boolean;
  source: 'pawn' | 'plug' | 'prison';
  blurb: string;
}

export interface WeaponInstance {
  id: string;
  defId: string;
  name: string;
  kind: WeaponDef['kind'];
  tier?: WeaponTier;
  damage: number;
  ammo: number;
  maxAmmo: number;
  ammoCost: number;
  heatPenalty: number;
  illegal: boolean;
  durability: number;
  resale: number;
  origin: 'pawn' | 'plug' | 'crafted' | 'loot';
  hot?: boolean;
  hotCount?: number;
  ownerId?: 'player' | string; // tracks borrowed weapons owned by an NPC or gang
  custody?: 'player' | 'npc' | 'gang_stash';
  custodyNpcId?: string;
  coolMonthsLeft?: number; // ticks down each month when hot piece sits off-body
}

export interface VehicleDef {
  id: string;
  name: string;
  price: number;
  resale: number;
  speedBonus: number;
  escapeBonus: number;
  cloutBonus: number;
  blurb: string;
}

export interface VehicleRecord {
  id: string;
  defId: string;
  name: string;
  color?: string;
  year?: number;
  value: number;
  speedBonus: number;
  escapeBonus: number;
  cloutBonus: number;
  condition: number;
  tuneLevel?: number;
  impounded?: boolean;
  hot?: boolean;
  vandalized?: boolean;
}

export interface AutoLotListing {
  id: string;
  defId: string;
  name: string;
  color: string;
  year: number;
  condition: number;
  price: number;
  resale: number;
  speedBonus: number;
  escapeBonus: number;
  cloutBonus: number;
  blurb: string;
  tag?: 'Mint' | 'Beater' | 'Sleeper' | 'Clean' | 'Showroom';
}

export interface ActiveInitiation {
  gangId: GangId;
  type: GangInitiationType;
  progress: number;
  target: number;
  label: string;
  sponsorNpcId?: string;
}

export interface PendingTrial {
  id: string;
  charge: string;
  severity: 'misdemeanor' | 'felony' | 'weapons' | 'violent';
  evidence: number; // 0..100
  bailAmount: number;
  baseMonths: number;
  weaponFoundName?: string;
}

export type CrimeType =
  | 'murder'
  | 'robbery'
  | 'gta'
  | 'drugs'
  | 'weapons'
  | 'burglary'
  | 'fraud'
  | 'assault'
  | 'misdemeanor';

export type ContrabandId = 'ramen' | 'cigs' | 'pruno' | 'pills' | 'burner' | 'blade';

export type ContrabandTrend = 'LOW' | 'AVG' | 'HOT';

export interface ContrabandDef {
  id: ContrabandId;
  name: string;
  shortName: string;
  basePrice: number;
  heatWeight: number; // shakedown risk contribution per unit in pocket
  blurb: string;
}

export interface PrisonContrabandState {
  pocket: Partial<Record<ContrabandId, number>>;
  stash: Partial<Record<ContrabandId, number>>;
  marketPrices: Record<ContrabandId, number>;
  marketTrend: Record<ContrabandId, ContrabandTrend>;
  hustleHeat: number; // 0..100
  lastMarketTurn?: number;
}

export interface PrisonState {
  monthsLeft: number;
  totalSentence: number;
  goodBehavior: number; // 0..100
  gangId: PrisonGangId;
  jobId: PrisonJobId;
  solitaryMonths: number;
  hasShank: boolean;
  cellmateNpcId?: string;
  cellmateName: string;
  cellmateGender: Gender;
  cellmateBond: number;
  cellmateSkin: string;
  cellmateHair: HairStyle;
  cellmateHairColor?: string;
  appealUsed: boolean;
  commissaryBalance: number;
  podNpcIds?: string[];
  contraband?: PrisonContrabandState;
}

export interface WorldNewsItem {
  id: string;
  turn: number;
  month: number;
  year: number;
  scope: 'local' | 'world' | 'regional';
  sectorKey?: RegionSectorKey;
  headline: string;
  detail: string;
  effectTag: string;
  modifier?: 'heatwave' | 'rate_hike' | 'taskforce' | 'studio_boom' | 'gas_spike' | 'festival' | 'recession' | 'truce';
}

export interface ReminderItem {
  id: string;
  label: string;
  detail: string;
  severity: 'info' | 'warn' | 'urgent';
  targetTab: TabId;
  targetSelfSubTab?: SelfSubTab;
  targetTile?: { col: number; row: number };
}

export interface District {
  id: string;
  name: string;
  zoneType: ZoneType;
  seedCol: number;
  seedRow: number;
  tileCount: number;
  avgHeat: number;
  avgFootTraffic: number;
  dominantGangId: GangId | null;
  bounds: { minCol: number; maxCol: number; minRow: number; maxRow: number };
}

export interface PoiRecord {
  id: string;
  tileId: string;
  col: number;
  row: number;
  poiType: PoiType;
  label: string;
  districtId: string;
  zoneType: ZoneType;
  assetKey: string;
}

export interface RoadRecord {
  tileId: string;
  col: number;
  row: number;
  roadType: RoadType;
  districtId: string;
  bridgeOverWater: boolean;
}

export interface Tile {
  id: string;
  col: number;
  row: number;
  zone: ZoneType;
  zoneType: ZoneType;
  districtId: string;
  isRoad: boolean;
  roadType: RoadType | null;
  bridgeOverWater?: boolean;
  isCulDeSac?: boolean;
  isWater: boolean;
  rail?: boolean;
  railAxis?: 'row' | 'col';
  railEntry?: 'n' | 's' | 'e' | 'w';
  railExit?: 'n' | 's' | 'e' | 'w';
  railPortal?: 'start' | 'end';
  railStopFacing?: 'n' | 's' | 'e' | 'w';
  railCrossing?: boolean;
  railTrestle?: boolean;
  isWalkable: boolean;
  isIndoor: boolean;
  footTraffic: number;
  visibility: number;
  heatLevel: number;
  turfOwnerId: GangId | null;
  poiType: PoiType | null;
  landmark: LandmarkType;
  assetKey: string;
  propKeys?: string[];
  rotation?: 0 | 1 | 2 | 3;
  tint?: string;
  lotId?: string;
  lotWidth?: number;
  lotHeight?: number;
  isLotAnchor?: boolean;
  elevation?: number;
  label: string;
  patchName?: string;
  owner: 'player' | 'city' | GangId | null;
  gangId: GangId | null;
  price: number;
  rent: number;
  heat: number;
  rep: number;
  height: number;
  upgradeLevel: 0 | 1 | 2 | 3;
  isFront: boolean;
  hasGraffiti: boolean;
  isHome: boolean;
  variant: number;
}

export type GangTreatyStatus =
  | 'neutral'
  | 'truce'
  | 'alliance'
  | 'beef'
  | 'blood'
  // Legacy aliases retained for safe saved-game compatibility
  | 'ceasefire'
  | 'war'
  | 'allied';

export type CanonicalTreatyStatus = 'neutral' | 'truce' | 'alliance' | 'beef' | 'blood';

export interface GangTreaty {
  status: GangTreatyStatus;
  score?: number; // -100..100 relationship weight
  disrespect?: number; // 0..100 escalating disrespect/tension meter
  untilTurn?: number;
  lastChangeTurn?: number;
  reason?: string;
}

export type GangKind = 'umbrella' | 'set';
export type GangRankTier = 1 | 2 | 3 | 4 | 5;
export type GangLeaderStatus = 'active' | 'jailed' | 'dead' | 'missing';

export interface GangPalette {
  primary: string;
  secondary: string;
  accent: string;
  tagStyle: 'solid' | 'split' | 'outline' | 'flipped' | 'slash' | 'ring';
}

export interface GangLeaderRecord {
  npcId?: string;
  name: string;
  tier: GangRankTier;
  loyalty: number; // 0..100
  ambition: number; // 0..100
  respect: number; // 0..100
  heat: number; // 0..100
  status: GangLeaderStatus;
  assignedDistrictId?: string;
  diedTurn?: number;
  cause?: string;
}

export interface GangPoliticsEvent {
  id: string;
  turn: number;
  month: number;
  year: number;
  kind:
    | 'creation'
    | 'splinter'
    | 'succession'
    | 'beef'
    | 'blood'
    | 'truce'
    | 'alliance'
    | 'merge'
    | 'wipeout'
    | 'turf_flip';
  title: string;
  detail: string;
  primaryGangId: GangId;
  secondaryGangId?: GangId;
  districtId?: string;
  tileId?: string;
}

export interface Gang {
  id: GangId;
  name: string;
  tag: string;
  vibe: string;
  color: string;
  pattern: 'diag' | 'dot' | 'cross' | 'grid' | 'slash' | 'ring';
  initiationType: GangInitiationType;
  strength: number;
  treasury: number;
  aggression: number;
  cohesion: number;
  relations: Record<string, number>;
  treaties?: Record<string, GangTreaty>;
  cavalryActive?: boolean;
  heat: number;
  relation: number;
  grudge: GrudgeTag;
  lastMove: string;
  leaderName: string;
  shotCallerTurnsDown: number;
  isActive: boolean;
  // Dynamic uncapped gang system fields
  kind?: GangKind;
  parentGangId?: GangId | null;
  rootGangId?: GangId | null;
  anchorDistrictId?: string | null;
  anchorTileId?: string | null;
  palette?: GangPalette;
  rankLabels?: Record<GangRankTier, string>;
  leaders?: GangLeaderRecord[];
  fallenLeaders?: GangLeaderRecord[];
  leaderVacancyUntilTurn?: number;
  leaderDeaths?: number;
  splinterCount?: number;
  foundedTurn?: number;
  foundedReason?: 'origin' | 'vacuum' | 'splinter' | 'player' | 'merge';
  mergedIntoId?: GangId | null;
  legacyAccents?: string[];
  betrayedParent?: boolean;
  defectedBlockedUntil?: number;
  weaponStash?: WeaponInstance[];
  stashHeat?: number;
  originSectorKey?: RegionSectorKey;
  isSatellite?: boolean;
  parentRegionalGangId?: GangId | null;
  regionalPosture?: 'allied' | 'strained' | 'hostile';
  lastReinforceTurn?: number;
  lastBorderRaidTurn?: number;
}

export interface NpcHistoryEntry {
  turn: number;
  date: string;
  note: string;
}

export interface Npc {
  id: string;
  name: string;
  nickname?: string;
  gender: Gender;
  role: string;
  group: NpcGroup;
  gangId: GangId | null;
  crewRank: number;
  skinTone: string;
  hairStyle: HairStyle;
  hairColor?: string;
  facialHair: FacialHair;
  earrings: boolean;
  goldChain?: boolean;
  heritage: HeritageMixEntry[];
  traits: NpcTrait[];
  scars: number;
  bruises: number;
  bond: number;
  romance: number;
  engaged: boolean;
  married?: boolean;
  grudge: GrudgeTag;
  grudgeScore: number;
  alive: boolean;
  inPrison: boolean;
  prisonMonths: number;
  hp: number;
  tileId: string;
  rumor: string;
  age: number;
  birthMonth?: number;
  shirtColor: string;
  outfitStyle?: OutfitStyle;
  gangAccessory?: GangAccessory;
  glasses: boolean;
  suit: boolean;
  history: NpcHistoryEntry[];
  lastSeenTurn: number;
  cutOff: boolean;
  isSecretBio: boolean;
  isChild: boolean;
  parentNpcId?: string;
  otherParentNpcId?: string;
  motherNpcId?: string | null;
  fatherNpcId?: string | null;
  partnerNpcId?: string | null;
  partnerStatus?: 'married' | 'dating' | 'separated' | 'none';
  suspicion?: number; // 0..100 infidelity suspicion on committed partner
  affairWithPlayer?: boolean;
  cheatedOnPlayer?: boolean;
  podMet?: boolean;
  heldWeapons?: WeaponInstance[];
  hasOwnWeapon?: boolean;
  spiral?: NpcSpiralState | null;
  lastPressedTurn?: number;
  stress?: number;
  mood?: number;
  interactionCount?: number;
  lastLossTurn?: number;
  sectorKey?: RegionSectorKey;
  homeSectorKey?: RegionSectorKey;
  travelState?: {
    kind: 'visiting' | 'fleeing';
    returnTurn: number;
    originSectorKey: RegionSectorKey;
    reason?: string;
  } | null;
}

export type MusicReleaseFormat = 'single' | 'mixtape' | 'ep' | 'album';
export type MusicLabelId = 'local_imprint' | 'regional_syndicate' | 'metro_major';
export type MusicGigTier = 'club' | 'venue' | 'tour';

export interface MusicLabelContract {
  labelId: MusicLabelId;
  labelName: string;
  tier: 1 | 2 | 3;
  advanceTotal: number;
  advanceRemaining: number;
  royaltyPct: number;
  promoBoostPct: number;
  releasesRequired: number;
  releasesDelivered: number;
  signedTurn: number;
  expiryTurn: number;
}

export interface BoxerStats {
  wins: number;
  losses: number;
  kos: number;
  beltRank: 'unranked' | 'contender' | 'city_champ';
  campReady: boolean;
  lastBoutTurn?: number;
}

export interface ChefStats {
  kitchenStars: 0 | 1 | 2 | 3;
  signatureDish: string;
  servicesRun: number;
  cateringCount: number;
  criticPassed: number;
}

export interface MusicRelease {
  id: string;
  title: string;
  artistName?: string;
  labelName?: string;
  format: MusicReleaseFormat;
  quality: number; // 1..100
  buzz: number; // 0..100
  monthsLeft: number;
  monthlyBase: number;
  totalEarned: number;
  featuredName?: string;
  dissTargetId?: string;
  dissTargetName?: string;
  releasedTurn: number;
}

export interface MusicBeef {
  id: string;
  artistName: string;
  gangId?: GangId | null;
  intensity: 1 | 2 | 3;
  startedTurn: number;
  tracksDropped: number;
  lastReplyTurn?: number;
}

/* ---------- Music Redux Plugin Types (Strictly Namespaced) ---------- */

export type MusicCoverTemplate = 'pen_and_pixel' | 'abstract';
export type MusicCoverPaletteId =
  | 'gold_chrome'
  | 'crimson_ice'
  | 'emerald_cash'
  | 'purple_haze'
  | 'midnight_matte'
  | 'bone_oxide';
export type MusicCoverTitlePos = 'top' | 'center' | 'bottom';
export type MusicCoverTitleAlign = 'left' | 'center' | 'right';

export interface MusicCoverRecipe {
  template: MusicCoverTemplate;
  palette: MusicCoverPaletteId;
  titlePos: MusicCoverTitlePos;
  titleAlign: MusicCoverTitleAlign;
  advisory: boolean;
  motif: number; // 0..3 visual overlay/accent index
}

export type MusicSubgenreStyle = 'raw_roots' | 'street' | 'melodic_pop' | 'regional_wave';

export type MusicArtistBlueprint =
  | 'mononym'
  | 'prefix_root'
  | 'name_flip'
  | 'moniker_suffix'
  | 'crew_tag'
  | 'producer_dj';

export type MusicArtistRole = 'rapper' | 'producer' | 'dj';

export interface MusicArtistProfile {
  id: string;
  npcId: string | null;
  stageName: string;
  role: MusicArtistRole;
  blueprint: MusicArtistBlueprint;
  eraTag: '80s_90s' | 'late90s_00s' | '10s_20s';
  homeSectorKey: string;
  subgenre: string;
  clout: number;
  labelId?: string | null;
  alive: boolean;
}

export interface MusicHostDj {
  id: string;
  name: string;
  dropLine: string;
  cost: number;
  buzzBoost: number;
  streetBonus: number;
  eraMinYear?: number;
}

export interface MusicSectorSceneBias {
  sectorKey: string;
  cityRoot: string;
  modifier: string;
  suffix: string;
  subgenre: string;
  colonizationPct: number; // 0..100 toward player's outsider sound
  colonizedBySubgenre?: string | null;
  lastShiftTurn?: number;
}

export interface MusicVaultTrack {
  id: string;
  title: string;
  subgenre: string;
  quality: number;
  violent: boolean;
  recordedTurn: number;
  producerName?: string;
  isPosthumous?: boolean;
  originArtistName?: string;
  originGen?: number;
}

export type MusicVideoLocation = 'home_turf' | 'rival_hood';

export interface MusicVideoShootRecord {
  id: string;
  releaseId: string;
  releaseTitle: string;
  location: MusicVideoLocation;
  multiplier: number;
  buzzGain: number;
  cloutGain: number;
  outcome: 'viral_clean' | 'block_love' | 'ambushed' | 'police_sweep' | 'chaotic_viral';
  summary: string;
  shotTurn: number;
}

export type MusicLabelBossArchetype = 'corporate_vulture' | 'hood_mogul' | 'indie_backer';

export interface MusicDynamicLabel {
  id: string;
  name: string;
  bossName: string;
  bossNpcId?: string | null;
  archetype: MusicLabelBossArchetype;
  tier: 1 | 2 | 3;
  isPredatory360: boolean;
  advanceTotal: number;
  advanceRemaining: number;
  royaltyPct: number;
  promoBoostPct: number;
  releasesRequired: number;
  releasesDelivered: number;
  buyoutCost: number;
  shakedownRiskPct: number;
  signedTurn?: number;
  expiryTurn?: number;
  monthsDuration: number;
  activeShakedownAmount?: number;
  shelvedAlert?: boolean;
  eraTag: string;
}

export type MusicImprintType = 'independent_llc' | 'gang_imprint';

export interface MusicImprintRosterMember {
  id: string;
  npcId: string | null;
  artistName: string;
  role: MusicArtistRole;
  subgenre: string;
  cutPct: number; // artist's share; player keeps (100 - cutPct)
  buzz: number;
  quality: number;
  releasesCount: number;
  loyalty: number; // 0..100
  status: 'active' | 'beefing' | 'retired' | 'fallen';
  signedTurn: number;
  totalGenerated: number;
}

export interface MusicImprintState {
  id: string;
  name: string;
  tag: string;
  type: MusicImprintType;
  linkedGangId: GangId | null;
  foundedTurn: number;
  treasury: number;
  dirtyCashWashed: number;
  lastWashTurn?: number;
  roster: MusicImprintRosterMember[];
  totalEarned: number;
  reputation: number; // 0..100
}

export type MusicBeefStage =
  | 'subliminals'
  | 'diss_track'
  | 'defaced_mural'
  | 'party_shooting'
  | 'blood_feud'
  | 'label_war';

export interface MusicReduxBeef {
  id: string;
  targetName: string;
  targetNpcId: string | null;
  rivalLabelId?: string | null;
  rivalLabelName?: string | null;
  gangId?: GangId | null;
  stage: MusicBeefStage;
  intensity: 1 | 2 | 3 | 4 | 5;
  startedTurn: number;
  tracksDropped: number;
  muralDefaced: boolean;
  shootingOccurred: boolean;
  casualties: number;
  lastActionTurn: number;
  resolved: boolean;
}

export type MusicWhammyCategory =
  | 'street_tape'
  | 'diss_of_year'
  | 'rookie'
  | 'producer'
  | 'mogul';

export interface MusicWhammyPlaque {
  id: string; // stable id: `${year}_${category}` for zero double-grant
  year: number;
  category: MusicWhammyCategory;
  categoryLabel: string;
  winnerName: string;
  workTitle: string;
  isPlayerWinner: boolean;
  cloutBonus: number;
  charismaBonus: number;
  generation?: number;
  isLegacyPlaque?: boolean;
}

export interface MusicEstateRelease {
  id: string;
  title: string;
  artistName: string;
  format: MusicReleaseFormat;
  subgenre: string;
  coverRecipe: MusicCoverRecipe;
  quality: number;
  monthsLeft: number;
  monthlyEstateRoyalty: number;
  totalEstateEarned: number;
  originGen: number;
  posthumousBumpApplied: boolean;
}

export interface MusicHallOfFameEntry {
  id: string;
  artistName: string;
  generation: number;
  year: number;
  plaquesCount: number;
  imprintName?: string | null;
  signatureSubgenre?: string | null;
  totalEarned: number;
  topReleaseTitle?: string | null;
}

export interface MusicWhammyNominee {
  name: string;
  workTitle: string;
  score: number;
  isPlayer: boolean;
}

export interface MusicWhammyCeremony {
  year: number;
  turn: number;
  results: Array<{
    category: MusicWhammyCategory;
    categoryLabel: string;
    winner: MusicWhammyNominee;
    nominees: MusicWhammyNominee[];
    isPlayerWinner: boolean;
  }>;
  plaquesWonCount: number;
}

export interface MusicReduxReleaseMeta {
  releaseId: string;
  subgenre: string;
  style: MusicSubgenreStyle;
  hostDjId?: string | null;
  hostDjName?: string | null;
  producerName?: string | null;
  coverRecipe: MusicCoverRecipe;
  authenticityScore: number; // 0..100
  isCapRap: boolean;
  violentLyrics: boolean;
  deluxeCount: number;
  deluxeBoostedMonthsLeft: number;
  videoShoot?: MusicVideoShootRecord | null;
  lyricalHeatAdded: number;
  yearReleased: number;
  sceneMatchBonus: number; // -20..+25
  sectorKey: string;
}

export interface MusicReduxState {
  version: 1;
  active: boolean;
  initializedTurn: number;
  lastActiveTurn: number;
  lastReconciledTurn: number;
  sectorBiases: Record<string, MusicSectorSceneBias>;
  artistProfiles: MusicArtistProfile[];
  vault: MusicVaultTrack[];
  releaseMeta: Record<string, MusicReduxReleaseMeta>;
  dynamicLabelOffers: MusicDynamicLabel[];
  activeDynamicLabel: MusicDynamicLabel | null;
  playerImprint: MusicImprintState | null;
  beefs: MusicReduxBeef[];
  selloutLevel: number; // 0..100
  rootsCleansedCount: number;
  daInvestigationMeter: number; // 0..100
  daRaidsCount: number;
  daIndictmentsCount: number;
  daLyricsEvidenceLog: string[];
  whammyPlaques: MusicWhammyPlaque[];
  appliedPlaqueIds: string[];
  pendingWhammyCeremony: MusicWhammyCeremony | null;
  lastWhammyYear: number;
  totalVideoShoots: number;
  lastVideoResult: MusicVideoShootRecord | null;
  lastReleaseCoverDraft?: MusicCoverRecipe;
  lastPressingTurn?: number;
  lastLabelOfferTurn?: number;
  estateCatalog?: MusicEstateRelease[];
  silverSpoonDrag?: number; // 0..25 authenticity drag on a famous legend's heir until they build their own record
  hallOfFame?: MusicHallOfFameEntry[];
  lastLegacyHandoffNote?: string | null;
}

export type DrugTierId = 'herb' | 'pills' | 'hard';
export type DrugStashMap = Record<DrugTierId, number>;

export type NpcSpiralKind = 'addiction' | 'debt' | 'crash';

export interface NpcSpiralState {
  kind: NpcSpiralKind;
  severity: 1 | 2 | 3;
  monthsActive: number;
  inRehab?: boolean;
  rehabMonthsLeft?: number;
  enabledCount?: number;
  lastIncidentTurn?: number;
}

export type PregnancyStatus = 'hidden' | 'accepted' | 'denied' | 'solo';

export interface PregnancyRecord {
  id: string;
  carrier: 'player' | 'npc';
  motherNpcId: string | null;
  fatherNpcId: string | null;
  partnerName: string;
  conceivedTurn: number;
  monthsElapsed: number;
  discoveryMonth: number;
  discovered: boolean;
  status: PregnancyStatus;
  wasAffair: boolean;
  abortionAsked: boolean;
  childSupportOnBirth?: boolean;
  partnerReaction?: 'supportive' | 'hurt' | 'furious' | 'distant';
}

export interface WorldNpcPregnancy {
  id: string;
  motherNpcId?: string | null;
  fatherNpcId?: string | null;
  monthsElapsed: number;
  announced?: boolean;
}

export interface PropertyRecord {
  tileId: string;
  sectorKey?: RegionSectorKey;
  label: string;
  zone: ZoneType;
  purchasePrice: number;
  rent: number;
  upgradeLevel: 0 | 1 | 2 | 3;
  isFront: boolean;
  acquiredTurn: number;
  fortifiedTurns?: number;
  damagedMonths?: number;
  damageReason?: string;
  /** Last turn dirty street cash was washed on-block at this Front. */
  lastWashTurn?: number;
  /** Optional nightlife front classification when strip_club or nightclub. */
  frontType?: 'standard' | 'strip_club' | 'nightclub';
  /** Configured dirty-cash wash aggressiveness percentage (15..85). */
  washRatePct?: number;
  /** Vice/IRS audit risk gauge (0..100) for nightlife fronts. */
  viceAuditRisk?: number;
  /** Crew/contact NPC assigned as head bouncer at this venue. */
  bouncerNpcId?: string | null;
}

export interface RacketRecord {
  tileId: string;
  sectorKey?: RegionSectorKey;
  label: string;
  zone: ZoneType;
  gangId: GangId | null;
  monthlyCut: number;
  heatPerTurn: number;
  heat: number;
  monthsActive: number;
  establishedTurn: number;
}

export interface FeedEntry {
  id: string;
  turn: number;
  month: number;
  year: number;
  category: FeedCategory;
  sectorKey?: RegionSectorKey;
  title: string;
  location: string;
  body: string;
  quote?: string;
  speakerName?: string;
  speakerId?: string;
  deltas: StatDelta[];
}

export type EventChoicePayload = Record<string, string | number | boolean>;

export interface EventChoice {
  id: string;
  label: string;
  preview: string;
  risk?: 'low' | 'med' | 'high';
  /** Structured metadata consumed by event resolvers instead of encoding values into choice IDs. */
  payload?: EventChoicePayload;
}

export interface PendingEvent {
  id: string;
  templateId: string;
  title: string;
  location: string;
  body: string;
  quote?: string;
  speakerNpcId?: string;
  speakerName?: string;
  category: FeedCategory;
  choices: EventChoice[];
}

export interface PendingAmbush {
  tileId: string;
  col: number;
  row: number;
  location: string;
  gangId: GangId;
  gangName: string;
  gangColor: string;
  attackerNpcId?: string;
  attackerName: string;
  reason: string;
  tollCost: number;
  remainingPath: Array<{ col: number; row: number }>;
  prevCol: number;
  prevRow: number;
  source?: 'transit' | 'nemesis' | 'gangs';
}

export interface MemorialRecord {
  id: string;
  name: string;
  tileId: string;
  sectorKey?: RegionSectorKey;
  col: number;
  row: number;
  yearDied: number;
  cause: string;
  rank: string;
  gangColor?: string | null;
  gangTag?: string | null;
  deceasedRole?: 'player_family' | 'crew' | 'rival_boss' | 'legend';
}

export interface GraveyardEntry {
  id: string;
  name: string;
  gender: Gender;
  ageYears: number;
  ageMonths: number;
  birthMonth?: number;
  yearBorn: number;
  yearDied: number;
  rank: string;
  job: string;
  origin: OriginType;
  peakCash: number;
  bank: number;
  kills: number;
  propertiesOwned: number;
  causeOfDeath: string;
  skinTone: string;
  hairStyle: HairStyle;
  hairColor?: string;
  facialHair: FacialHair;
  earrings: boolean;
  bandanaColor: string | null;
  shirtColor?: string;
  outfitStyle?: OutfitStyle;
  gangAccessory?: GangAccessory;
  eyeColor?: IrisToneId;
  eyeExpr?: EyeExpression;
  browStyle?: BrowStyle;
  mouthExpr?: MouthExpression;
  scars: number;
  heritage: HeritageMixEntry[];
  timelineGen: number;
  lastTileId: string;
  sectorKey?: RegionSectorKey;
  playerEntityId?: string;
}

export interface MilestoneBanner {
  id: string;
  title: string;
  detail: string;
  tone: 'emerald' | 'purple' | 'brick' | 'gold' | 'blue' | 'bone';
}

export type AlertPopupMode = 'important' | 'critical' | 'off';

export interface AlertPopupBundleRow {
  id: string;
  title: string;
  location: string;
  tone: MilestoneBanner['tone'];
  deltas?: StatDelta[];
}

export interface AlertPopupItem {
  id: string;
  severity: 'critical' | 'important';
  tone: MilestoneBanner['tone'];
  location: string;
  title: string;
  body: string;
  month: number;
  year: number;
  speakerId?: string;
  speakerName?: string;
  deltas?: StatDelta[];
  isBundle?: boolean;
  bundledItems?: AlertPopupBundleRow[];
}

export type JobTier = 1 | 2 | 3 | 4;
export type JobWorkMode = 'local' | 'portable';
export type InterviewFamily = 'general' | 'trade' | 'tech' | 'business' | 'music' | 'law' | 'combat' | 'kitchen' | 'nightlife';

export interface JobDef {
  id: string;
  title: string;
  pay: number;
  cloutReq: number;
  maxHeat: number;
  suit: boolean;
  glasses: boolean;
  tileLandmark: LandmarkType;
  vibe: string;
  reqEdu?: EducationLevel;
  reqSkill?: { key: SkillKey; min: number };
  cleanRecord?: boolean;
  tier?: JobTier;
  interviewFamily?: InterviewFamily;
  workMode?: JobWorkMode;
  genderPref?: 'man' | 'woman';
}

export interface PlayerState {
  name: string;
  nickname?: string;
  gender: Gender;
  origin: OriginType;
  heritage: HeritageMixEntry[];
  heritageRevealed: boolean;
  dnaTestDone: boolean;
  skinTone: string;
  hairStyle: HairStyle;
  hairColor?: string;
  hairDyed?: boolean;
  facialHair: FacialHair;
  earrings: boolean;
  goldChain?: boolean;
  tattoo?: boolean;
  glasses: boolean;
  shirtColor: string;
  outfitStyle?: OutfitStyle;
  gangAccessory?: GangAccessory;
  eyeColor?: IrisToneId;
  eyeExpr?: EyeExpression;
  browStyle?: BrowStyle;
  mouthExpr?: MouthExpression;
  gangId: GangId | null;
  activeInitiation: ActiveInitiation | null;
  streetRankIndex: number;
  jobId: string | null;
  scars: number;
  bruises: number;
  ageYears: number;
  ageMonths: number;
  birthMonth?: number;
  cash: number;
  bank: number;
  peakCash: number;
  hp: number;
  maxHp: number;
  food: number;
  clout: number;
  heat: number;
  stress: number;
  fresh: number;
  karma: number;
  body: BodyState;
  injuries: InjuryRecord[];
  kills: number;
  arrests: number;
  prisonMonths: number; // mirrored from prison.monthsLeft for fast checks
  wantedFugitive: boolean;
  hasCar: boolean;
  carLoanNpcId: string | null;
  carryWeaponId: string | null;
  weapons: WeaponInstance[];
  vehicles: VehicleRecord[];
  activeVehicleId: string | null;
  tileCol: number;
  tileRow: number;
  homeTileId: string;
  hasStarted: boolean;
  dead: boolean;
  worldExtinct?: boolean;
  causeOfDeath: string;
  timelineGen: number;
  partnerNpcId: string | null;
  bioMotherId?: string | null;
  bioFatherId?: string | null;
  education?: EducationLevel;
  skills?: Record<SkillKey, number>;
  enrolled?: EnrollmentState | null;
  criminalRecord?: string[];
  recentCrimes?: Partial<Record<CrimeType, number>>;
  conditions?: HealthCondition[];
  loanDebt?: number;
  debtMonths?: number;
  evictionStrikes?: number;
  rentedTileId?: string | null;
  rentedSectorKey?: RegionSectorKey | null;
  primaryHomeInfo?: {
    sectorKey: RegionSectorKey;
    tileId: string;
    label: string;
    zone: ZoneType;
    rent: number;
  } | null;
  housingStatus?: 'owned' | 'leased' | 'starter' | 'couch_surf' | 'car' | 'motel' | 'shelter' | 'street';
  homelessMonths?: number;
  couchHostNpcId?: string | null;
  evictionHistory?: number;
  cheatingCount?: number;
  activeMission?: GangMission | null;
  scannerActiveTurn?: number;
  lastAmbushTurn?: number;
  nextPropDiscountPct?: number;
  musicReleases?: MusicRelease[];
  musicBeefs?: MusicBeef[];
  cypherStreak?: number;
  drugStash?: DrugStashMap;
  drugTolerance?: number;
  trapHeat?: number;
  sectorHomes?: Partial<Record<RegionSectorKey, string>>;
  sectorLeases?: Partial<Record<RegionSectorKey, SectorLeaseRecord>>;
  securityDetailTier?: 0 | 1 | 2 | 3;
  legalRetainerTier?: 0 | 1 | 2 | 3;
  penthouseLevel?: 0 | 1 | 2 | 3;
  civicEndowment?: number;
  retired?: boolean;
  retirementInfo?: RetirementInfo | null;
  boats?: BoatRecord[];
  activeBoatId?: string | null;
  cargoManifest?: Partial<Record<RegionCommodityId, RegionCargoLot>>;
  /** City-exclusive label distribution deal paying monthly royalties. */
  labelDealActive?: boolean;
  labelDealAdvanceTurn?: number;
  /** Custom artist/stage alias used for music drops, City Rag & label contracts. */
  artistName?: string;
  /** Active record label deal (null = Independent 100% royalties). */
  musicLabel?: MusicLabelContract | null;
  musicToursCount?: number;
  /** Boxing division & bout progression. */
  boxerStats?: BoxerStats;
  /** Culinary specialization stars & signature menu. */
  chefStats?: ChefStats;
  /** Up to 4 automatic monthly focus / grind slots (working-memory cap). */
  focus?: PlayerFocusState;
  /** Per-job turn number when the player can re-apply after failing an interview. */
  jobInterviews?: Record<string, number>;
  /** Consecutive months worked at the current job (drives automatic tenure raises). */
  jobTenureMonths?: number;
  /** Job performance/mastery rating (0..100) boosted by career moves & overtime. */
  jobPerformance?: number;
  /** Total career moves executed across runs. */
  jobMovesCount?: number;
  /** Region sector where a local job is anchored (null/undefined lazily binds to active sector). */
  jobSectorKey?: RegionSectorKey | null;
  /** Consecutive months spent outside jobSectorKey while holding a local job (3m safe pause). */
  jobAwayMonths?: number;
  /** Expanded universal substance addiction & recovery tracking. */
  addiction?: PlayerAddictionState;
}

export interface SectorLeaseRecord {
  tileId: string;
  label: string;
  zone: ZoneType;
  rent: number;
}

export type VictoryPathId = 'mogul' | 'sovereign' | 'kingmaker';

export interface RetirementInfo {
  pathId: VictoryPathId;
  title: string;
  summary: string;
  year: number;
  month: number;
  netWorth: number;
  legacyScore: number;
  sectorCount: number;
  homeCount: number;
  propertiesCount: number;
  clout: number;
  kills: number;
}

export type RadioStationId = 'street' | 'night' | 'county' | 'custom';

export interface RadioSettings {
  musicVolume: number;
  musicMuted: boolean;
  activeStation: RadioStationId;
  autoSwitchStation: boolean;
  includeBuiltInBeats: boolean;
  crossfadeSeconds: number;
  shuffle: boolean;
  repeatMode: 'station' | 'one';
  autoSortUploads: boolean;
  autoFetchOnlineMeta: boolean;
}

export type CityCrisisKind =
  | 'blackout'
  | 'crackdown'
  | 'riot'
  | 'armageddon'
  | 'tsunami'
  | 'zombie'
  | 'quake'
  | 'solar_emp'
  | 'asteroid';

export interface CityCrisisState {
  kind: CityCrisisKind;
  title: string;
  summary: string;
  monthsLeft: number;
  epicenterDistrictId?: string;
  intensity: 1 | 2 | 3;
  startedTurn: number;
  isCataclysm?: boolean;
}

export type CrisisFrequencySetting = 'standard' | 'chaotic' | 'off';
export type AmbientTrafficSetting = 'off' | 'light' | 'normal' | 'busy';

export interface GameSettings {
  textSpeed: 'instant' | 'snappy' | 'typewriter';
  autoFollowCamera: boolean;
  eventPopupMode: 'full' | 'inline';
  alertPopupMode?: AlertPopupMode;
  ambientTraffic: AmbientTrafficSetting;
  confirmDangerous: boolean;
  interactionPopups?: boolean;
  fontStyle: 'pixel_mono' | 'clean_mono';
  uiDensity: 'comfortable' | 'compact';
  colorBlindPatterns: boolean;
  pixelArtRoads?: boolean;
  pixelLightingAo?: boolean;
  pixelWindowGlow?: boolean;
  pixelColorGradePreset?: 'auto' | 'off' | 'clean' | 'warm_dusk' | 'cold_noir' | 'emerald' | 'vintage' | 'custom' | string;
  pixelColorGradeStrength?: number;
  pixelColorGradeCustomSpec?: CustomColorGradeSpec;
  pixelColorGradePresets?: SavedColorGradePreset[];
  pixelColorGradeCityOverrides?: Record<string, CityColorGradeOverride>;
  muted: boolean;
  ambientEnabled?: boolean;
  ambientVolume?: number;
  crisisFrequency?: CrisisFrequencySetting;
  enabledPlugins: Record<string, boolean>;
  radio?: RadioSettings;
}

export type ColorGradeBlendOp =
  | 'soft-light'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'color'
  | 'source-over';

export interface CustomColorGradeSpec {
  tintHex: string;
  tintAlpha: number;
  tintOp: ColorGradeBlendOp;
  shadowHex: string;
  shadowAlpha: number;
  shadowOp: ColorGradeBlendOp;
  highlightHex: string;
  highlightAlpha: number;
  highlightOp: ColorGradeBlendOp;
  vignetteAlpha: number;
}

export interface SavedColorGradePreset {
  id: string;
  name: string;
  spec: CustomColorGradeSpec;
}

export interface CityColorGradeOverride {
  preset: 'auto' | 'off' | 'clean' | 'warm_dusk' | 'cold_noir' | 'emerald' | 'vintage' | 'custom' | string;
  strength?: number;
  customSpec?: CustomColorGradeSpec;
}

export type GeographyMode = 'auto' | 'landlocked' | 'watered';

export type RailEdge = 'n' | 's' | 'e' | 'w';
export type RailCorridorShape = 'straight' | 'l_bend' | 's_curve';

export interface RailWaypoint {
  col: number;
  row: number;
  entry: RailEdge;
  exit: RailEdge;
  curve?: boolean;
  crossing?: boolean;
  trestle?: boolean;
  portal?: 'start' | 'end';
}

export interface RailStopRef {
  tileId: string;
  col: number;
  row: number;
  label: string;
  isMain: boolean;
  sPos: number;
}

export interface CityRailLine {
  axis: 'row' | 'col';
  index: number;
  kind: 'freight' | 'commuter';
  name?: string;
  shape?: RailCorridorShape;
  entryEdge?: RailEdge;
  entryCoord?: number;
  exitEdge?: RailEdge;
  exitCoord?: number;
  waypoints?: RailWaypoint[];
  stationStopPos?: number;
  stops?: RailStopRef[];
}

export interface CityMeta {
  name: string;
  seed: number;
  gridSize: number;
  geographyType?: string;
  geographyMode?: GeographyMode;
  biome?: CityBiome;
  waterName?: string;
  railLine?: CityRailLine | null;
  economy: number;
  heatLevel: number;
  bankApyPct: number; // monthly % basis scaled from news
  timeOfDay: 'day' | 'dusk' | 'night';
  policeSweepActive: boolean;
  activeModifier: WorldNewsItem['modifier'] | null;
  activeModifierLabel: string | null;
  chaosScore?: number;
  activeCrisis?: CityCrisisState | null;
  lastCataclysmTurn?: number;
  autoLot?: AutoLotListing[];
  autoLotTurn?: number;
  autoLotRerolls?: number;
}

export type RegionSectorKey = 'NW' | 'N' | 'NE' | 'W' | 'C' | 'E' | 'SW' | 'S' | 'SE';
export type RegionSectorKind = 'city' | 'town' | 'ocean' | 'lake';
export type RegionConnectorKind = 'highway' | 'bridge' | 'ferry' | 'boat_lane' | 'woods' | 'shore';
export type RegionCrossingMethod = 'drive' | 'bus' | 'rail' | 'walk' | 'ferry' | 'charter_boat';
export type RegionSeaAction = 'lay_low' | 'dump_hot_evidence' | 'charter_around';

export interface RegionTilePatch {
  id: string;
  owner: Tile['owner'];
  gangId: GangId | null;
  turfOwnerId: GangId | null;
  upgradeLevel: Tile['upgradeLevel'];
  isFront: boolean;
  hasGraffiti: boolean;
  heat: number;
  rep: number;
}

export type RegionCommodityId =
  | 'cigars'
  | 'auto_parts'
  | 'electronics'
  | 'med_supplies'
  | 'spices'
  | 'bootleg_media';

export interface RegionCargoLot {
  commodityId: RegionCommodityId;
  qty: number;
  avgBuyPrice: number;
  originSectorKey: RegionSectorKey;
}

export interface BoatDef {
  id: string;
  name: string;
  price: number;
  resale: number;
  cargoBonus: number;
  riskReduction: number;
  speedBonus: number;
  blurb: string;
}

export interface BoatRecord {
  id: string;
  defId: string;
  name: string;
  value: number;
  condition: number;
  cargoBonus: number;
  riskReduction: number;
  speedBonus: number;
  dockedSectorKey: RegionSectorKey;
}

export interface PendingCheckpoint {
  id: string;
  fromKey: RegionSectorKey;
  targetKey: RegionSectorKey;
  method: RegionCrossingMethod;
  fareCost: number;
  riskPct: number;
  reason: string;
  severity: 'routine' | 'targeted' | 'dragnet';
  hasContraband: boolean;
  hasHotWeapon: boolean;
  wantedFugitive: boolean;
  bribeCost: number;
  location: string;
}

export interface RegionSectorSnapshot {
  city: CityMeta;
  playerHeat: number;
  lastVisitedTurn: number;
  homeTileId?: string;
  tilePatches: RegionTilePatch[];
  localGangs?: Gang[];
  gangSummaries: Array<{
    id: GangId;
    name: string;
    tag: string;
    color: string;
    strength: number;
    treasury?: number;
    turfCount: number;
    isSatellite?: boolean;
    originSectorKey?: RegionSectorKey;
    parentRegionalGangId?: GangId | null;
    regionalPosture?: 'allied' | 'strained' | 'hostile';
  }>;
  visitedCount: number;
}

export interface RegionSector {
  id: string;
  key: RegionSectorKey;
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
  name: string;
  kind: RegionSectorKind;
  seed: number;
  geographyType?: string;
  biome?: CityBiome;
  waterName?: string;
  economy: number; // 0..100
  heatLevel: number; // 0..100
  policeSweepActive: boolean;
  crisisHint?: CityCrisisKind | null;
  /** Active cross-sector border raid alert shown on neighbor ghosts, compass, and crossing sheet. */
  borderRaid?: {
    fromKey: RegionSectorKey;
    aggressorTag: string;
    targetTag?: string;
    turn: number;
    expiresTurn: number;
    summary: string;
  } | null;
  playerHeat: number; // player's local heat tracked per sector
  /** 0..100 local diminishing returns from repeated hustling/rackets/labor in this sector. */
  saturation?: number;
  populationLabel: string;
  vibe: string;
  lastVisitedTurn?: number;
  /** Compact per-edge water profile ('0'=land, '1'=river, '2'=lake) for seamless border continuations. */
  edgeWaterProfiles?: {
    n?: string;
    s?: string;
    e?: string;
    w?: string;
  };
  /** Edge road coordinates along each outer border so highway/bridge connectors snap cleanly. */
  edgeRoadCols?: { n?: number[]; s?: number[] };
  edgeRoadRows?: { w?: number[]; e?: number[] };
  /** Edge rail coordinates along each outer border so rail lines align between neighbors. */
  hasRail?: boolean;
  edgeRailCols?: { n?: number[]; s?: number[] };
  edgeRailRows?: { w?: number[]; e?: number[] };
  previewRailLine?: CityRailLine | null;
  snapshot?: RegionSectorSnapshot | null;
}

export interface RegionConnector {
  fromKey: RegionSectorKey;
  toKey: RegionSectorKey;
  kind: RegionConnectorKind;
  label: string;
}

export interface RegionState {
  version: 1;
  clusterSeed: number;
  activeSectorKey: RegionSectorKey;
  bufferTiles: number;
  isLandlocked?: boolean;
  sectors: Record<RegionSectorKey, RegionSector>;
  connectors: RegionConnector[];
  lastTravelTurn?: number;
  travelCount: number;
}

export interface GameState {
  version: number;
  city: CityMeta;
  tiles: Tile[];
  districts: District[];
  pois: PoiRecord[];
  roads: RoadRecord[];
  gangs: Gang[];
  gangPoliticsLog?: GangPoliticsEvent[];
  npcs: Npc[];
  pregnancies?: PregnancyRecord[];
  worldPregnancies?: WorldNpcPregnancy[];
  properties: PropertyRecord[];
  rackets?: RacketRecord[];
  player: PlayerState;
  prison: PrisonState | null;
  pendingTrial: PendingTrial | null;
  newsWire: WorldNewsItem[];
  feed: FeedEntry[];
  graveyard: GraveyardEntry[];
  memorials: MemorialRecord[];
  settings: GameSettings;
  turn: number;
  timeline_year: number;
  month: number;
  pendingEvent: PendingEvent | null;
  pendingAmbush: PendingAmbush | null;
  pendingEncounter: StreetEncounter | null;
  pendingCheckpoint?: PendingCheckpoint | null;
  eventCooldowns: Record<string, number>;
  turnActions?: Record<string, number>;
  banners: MilestoneBanner[];
  pendingAlerts?: AlertPopupItem[];
  monthlyLeads?: MonthlyLead[];
  lastSavedAt: string | null;
  region?: RegionState;
  musicRedux?: MusicReduxState;
}

export type MonthlyLeadKind =
  | 'block_bonus'
  | 'hot_car'
  | 'cypher_night'
  | 'front_wash'
  | 'crisis_arb'
  | 'dock_drop'
  | 'heat_cool'
  | 'sector_unlock';

export interface MonthlyLead {
  id: string;
  kind: MonthlyLeadKind;
  title: string;
  subtext: string;
  rewardHint: string;
  sectorKey: RegionSectorKey;
  tileId?: string;
  col?: number;
  row?: number;
  commodityId?: RegionCommodityId;
  multiplier?: number;
  expiresTurn: number;
  claimed?: boolean;
}

export interface PluginContext {
  state: GameState;
  rng: () => number;
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void;
  addBanner: (banner: Omit<MilestoneBanner, 'id'>) => void;
}

export interface PluginToggleHelpers {
  createNpc?: (
    id: string,
    role: string,
    group: NpcGroup,
    gangId: GangId | null,
    tileId: string,
    age: number,
    bond: number,
    rng: () => number,
    overrides?: Partial<Npc>
  ) => Npc;
}

export interface GamePlugin {
  id: string;
  name: string;
  description: string;
  defaultEnabled: boolean;
  disableNote?: string;
  onTurnTick?: (ctx: PluginContext) => void;
  onGangTick?: (ctx: PluginContext) => void;
  onEventRoll?: (ctx: PluginContext) => PendingEvent | null;
  onTransitCheck?: (ctx: PluginContext, tile: Tile) => PendingAmbush | null;
  onEnable?: (state: GameState, helpers?: PluginToggleHelpers) => GameState;
  onDisable?: (state: GameState, helpers?: PluginToggleHelpers) => GameState;
}
