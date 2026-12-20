import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Briefcase,
  Building2,
  Car,
  Crosshair,
  Dna,
  Dumbbell,
  Flame,
  Footprints,
  Gavel,
  Heart,
  Landmark,
  Map as MapIcon,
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
  User,
  UserPlus,
  Users,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { IsoCityCanvas } from './components/IsoCityCanvas';
import { PixelPortrait } from './components/PixelPortrait';
import { PrisonConsole } from './components/PrisonConsole';
import { SelfGangTab } from './components/SelfGangTab';
import { SelfLifeTab } from './components/SelfLifeTab';
import { SettingsModal } from './components/SettingsModal';
import { TypewriterText } from './components/TypewriterText';
import { playSfx } from './game/audio';
import {
  CITY_NAME_PRESETS,
  FACIAL_HAIRS,
  FEMALE_HAIR_STYLES,
  GENDERS,
  HAIR_COLORS,
  hairPoolForGender,
  HERITAGE_META,
  INITIATION_LABELS,
  JOBS,
  MALE_HAIR_STYLES,
  MUSCLE_META,
  ORIGINS,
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
  computeBodyFrame,
  computeStrength,
  createInjury,
  defaultBodyState,
  frameLabel,
  generateStreetEncounter,
  getPerceptionBonus,
  introduceThroughNpc,
  meetPersonAtVenue,
  resolveStreetEncounterState,
  trainMuscleState,
} from './game/bodyAndEncounters';
import {
  exportGangPoliticsJson,
  foundPlayerGang,
  getGangPoliticsSummary,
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
  loadSavedGame,
  nameFromHeritage,
  playGambling,
  pronouns,
  reclaimImpound,
  recordDeath,
  RELATIONSHIP_ACTIONS,
  reloadWeapon,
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
  uid,
} from './game/engine';
import { logAssetManifestToConsole } from './game/assetRegistry';
import type { LifeActivityId, PrisonActionId } from './game/engine';
import { ensureGangRoster, meetNewGangMember, runGangOperation, type GangOpId } from './game/gangOps';
import {
  checkJobEligibility,
  enrollProgram,
  expungeRecord,
  launderCash,
  practiceSkill,
  rentResidentialProperty,
  sellProperty,
  takeOrPayLoan,
  treatCondition,
} from './game/lifeSim';
import { computeReminders, runTransitPlugins } from './game/plugins';
import type {
  EducationLevel,
  FacialHair,
  FeedCategory,
  FeedSubTab,
  GameSettings,
  GameState,
  Gang,
  GangId,
  Gender,
  HairStyle,
  HealthConditionId,
  MuscleGroup,
  Npc,
  NpcGroup,
  OriginType,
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
}> = ({ label, value, max = 100, color, icon }) => {
  const pct = clamp((value / max) * 100, 0, 100);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-center justify-between gap-1 text-[9px] leading-none sm:text-[10px]">
        <span className="inline-flex items-center gap-0.5 text-[#9896a3] truncate">
          {icon}
          <span className="hidden sm:inline">{label}</span>
        </span>
        <span className="text-[#ecebe4] tabular-nums">{Math.round(value)}</span>
      </div>
      <div className="h-1.5 w-full bg-[#18181f]">
        <div className="h-full transition-[width] duration-200" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
};

export default function App() {
  const [state, setState] = useState<GameState>(() => loadSavedGame());

  // Setup draft customization state
  const [setupCityName, setSetupCityName] = useState(() => state.city.name);
  const [setupName, setSetupName] = useState(() => state.player.name);
  const [setupGender, setSetupGender] = useState<Gender>(state.player.gender ?? 'man');
  const [setupEarrings, setSetupEarrings] = useState<boolean>(state.player.earrings ?? false);
  const [setupGoldChain, setSetupGoldChain] = useState<boolean>(state.player.goldChain ?? false);
  const [setupHairColor, setSetupHairColor] = useState<string>(state.player.hairColor ?? '#171414');
  const [setupHairDyed, setSetupHairDyed] = useState<boolean>(Boolean(state.player.hairDyed));
  const [setupTattoo, setSetupTattoo] = useState<boolean>(Boolean(state.player.tattoo));
  const [setupOrigin, setSetupOrigin] = useState<OriginType>(state.player.origin);
  const [setupStartGang, setSetupStartGang] = useState<GangId | null>(null);
  const [setupHair, setSetupHair] = useState<HairStyle>(state.player.hairStyle);
  const [setupFacial, setSetupFacial] = useState<FacialHair>(state.player.facialHair);
  const [setupSkin, setSetupSkin] = useState<string>(state.player.skinTone);
  const [setupGangs, setSetupGangs] = useState<Gang[]>(() => state.gangs.map((g) => ({ ...g })));
  const [showGangEditor, setShowGangEditor] = useState(false);

  // Navigation & local UI overlays
  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [feedSubTab, setFeedSubTab] = useState<FeedSubTab>('life');
  const [selfSubTab, setSelfSubTab] = useState<SelfSubTab>('profile');
  const [selectedTileId, setSelectedTileId] = useState<string | null>(() => state.player.homeTileId || getFallbackHomeTileId(state));
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<'all' | FeedCategory>('all');
  const [peopleFilter, setPeopleFilter] = useState<'all' | NpcGroup | 'prison'>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ col: number; row: number; nonce: number } | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDanger, setConfirmDanger] = useState<{ npcId: string; action: RelationshipActionId; label: string } | null>(null);
  const [wager, setWager] = useState<number>(25);

  const transitTimerRef = useRef<number | null>(null);
  const stateRef = useRef<GameState>(state);
  stateRef.current = state;

  // Auto-save single clean serializable state to localStorage
  useEffect(() => {
    try {
      const toSave: GameState = { ...state, lastSavedAt: state.lastSavedAt ?? new Date().toISOString() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Dismiss toast after brief delay
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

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

  /* ---------------- SETUP START ---------------- */

  const handleStartNewLife = () => {
    const cleanCity = setupCityName.trim() || CITY_NAME_PRESETS[0];
    const cleanName = setupName.trim() || 'Devon Brooks';
    const originDef = ORIGINS.find((o) => o.id === setupOrigin) ?? ORIGINS[0];
    const rng = createRng(state.city.seed + 313);
    const heritage = generateHeritage(rng);
    const gangs = setupGangs.map((g) => ({ ...g }));
    const nameParts = cleanName.split(/\s+/);
    const playerSurname = nameParts.length >= 2 ? nameParts[nameParts.length - 1] : undefined;
    const homeId = state.player.homeTileId || getFallbackHomeTileId(state);
    const homeTile = state.tiles.find((t) => t.id === homeId) ?? state.tiles[0];
    const npcs = generateInitialNpcs(setupOrigin, gangs, rng, playerSurname, state.tiles, homeId);
    const startGang = originDef.allowsStartCrew ? setupStartGang : null;
    const startGangDef = startGang ? gangs.find((g) => g.id === startGang) : null;
    const validHairs = hairPoolForGender(setupGender);
    const safeHair: HairStyle = validHairs.includes(setupHair) ? setupHair : validHairs[0];
    const safeFacial: FacialHair = setupGender === 'man' ? setupFacial : 'none';

    playSfx('milestone', state.settings.muted);
    setState((prev) => ({
      ...prev,
      city: { ...prev.city, name: cleanCity },
      gangs,
      npcs,
      player: {
        ...prev.player,
        name: cleanName,
        nickname: undefined,
        gender: setupGender,
        earrings: setupEarrings,
        goldChain: setupGoldChain,
        origin: setupOrigin,
        heritage,
        heritageRevealed: setupOrigin !== 'adopted/foster',
        dnaTestDone: false,
        skinTone: setupSkin,
        hairStyle: safeHair,
        hairColor: setupHairColor,
        hairDyed: setupHairDyed,
        tattoo: setupTattoo,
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
      pendingEncounter: null,
      feed: [
        {
          id: uid('f'),
          turn: 1,
          month: prev.month,
          year: prev.timeline_year,
          category: 'milestone',
          title: `Day One in ${cleanCity}`,
          location: homeTile?.label ?? 'Home Block',
          body: `${cleanName} (${setupGender}) stepped out the front door at ${homeTile?.label ?? 'home'} (${originDef.label}).${startGangDef ? ` Already tied in with ${startGangDef.name} as a Runner.` : ' Unaffiliated and charting a path block by block.'}`,
          quote:
            setupOrigin === 'adopted/foster'
              ? 'Never really knew where my roots came from—clinic does ancestry tests.'
              : 'Keep your bread clean or keep your head down.',
          deltas: [
            { label: `+$${originDef.cash} cash`, tone: 'pos' },
            ...(originDef.bank > 0 ? [{ label: `+$${originDef.bank} bank`, tone: 'blue' as const }] : []),
            ...(startGangDef ? [{ label: startGangDef.tag, tone: 'purple' as const }] : []),
          ],
        },
      ],
      banners: [{ id: uid('bn'), title: cleanCity, detail: `${cleanName} · ${originDef.label}`, tone: 'bone' }],
      lastSavedAt: new Date().toISOString(),
    }));
    setActiveTab('map');
    setSelectedTileId(homeId);
    setFocusRequest({ col: homeTile?.col ?? 1, row: homeTile?.row ?? 1, nonce: Date.now() });
  };

  const handleWipeNewCity = () => {
    stopTransit();
    const fresh = createNewGameState();
    const freshHome = fresh.player.homeTileId || getFallbackHomeTileId(fresh);
    const freshTile = fresh.tiles.find((t) => t.id === freshHome);
    setState(fresh);
    setSetupCityName(fresh.city.name);
    setSetupName(fresh.player.name);
    setSetupGender(fresh.player.gender);
    setSetupEarrings(fresh.player.earrings);
    setSetupGoldChain(Boolean(fresh.player.goldChain));
    setSetupHairColor(fresh.player.hairColor ?? '#171414');
    setSetupHairDyed(Boolean(fresh.player.hairDyed));
    setSetupTattoo(Boolean(fresh.player.tattoo));
    setSetupOrigin(fresh.player.origin);
    setSetupStartGang(null);
    setSetupHair(fresh.player.hairStyle);
    setSetupFacial(fresh.player.facialHair);
    setSetupSkin(fresh.player.skinTone);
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
            player: { ...prev.player, tileCol: nextPos.col, tileRow: nextPos.row },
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
            setState((prev) => (prev.pendingEncounter || prev.pendingAmbush ? prev : { ...prev, pendingEncounter: enc }));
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
    let resumePath: Array<{ col: number; row: number }> = [];

    setState((prev) => {
      const next = structuredClone(prev);
      const p = next.player;
      const g = next.gangs.find((x) => x.id === a.gangId);
      const w = getCarryWeapon(next);
      const v = next.player.vehicles.find((x) => x.id === p.activeVehicleId && !x.impounded) ?? null;
      const deltas: StatDelta[] = [];
      let title = '';
      let body = '';
      let quote = '';

      if (choice === 'fight') {
        const perc = getPerceptionBonus(p);
        const hasLoaded = w && (w.maxAmmo === 0 || w.ammo > 0);
        const wepBonus = hasLoaded ? Math.min(0.32, w.damage * 0.0055) : 0;
        if (w && w.maxAmmo > 0 && w.ammo > 0) w.ammo -= 1;
        const wear = damageCarryWeapon(next, 7, () => Math.random());

        const win = !wear.jammed && Math.random() < clamp(0.42 + p.clout * 0.003 + wepBonus + perc.fightBonus + (v ? 0.06 : 0), 0.25, 0.92);
        const dmg = win ? Math.max(3, 10 + Math.floor(Math.random() * 12) - (hasLoaded ? 5 : 0)) : 22 + Math.floor(Math.random() * 18);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        if (p.hp < 55 && p.scars < 3) p.scars += 1;
        p.heat = clamp(p.heat + 16 + (w?.illegal ? 8 : 0), 0, 100);
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: `+${16 + (w?.illegal ? 8 : 0)} heat`, tone: 'heat' });
        if (wear.broke && wear.name) deltas.push({ label: `${wear.name} broke`, tone: 'neg' });
        if (win) {
          const cash = 55 + Math.floor(Math.random() * 65);
          p.cash += cash;
          p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
          p.clout += 18;
          title = hasLoaded ? `Cleared ${a.gangName} (${w?.name})` : `Broke Through ${a.gangName}`;
          body = `You cleared the curb at ${a.location} before backup rounded the corner.`;
          deltas.push({ label: `+$${cash}`, tone: 'pos' }, { label: '+18 clout', tone: 'gold' });
          resumePath = a.remainingPath;
        } else {
          p.tileCol = a.prevCol;
          p.tileRow = a.prevRow;
          if (Math.random() < 0.45) {
            if (!p.injuries) p.injuries = [];
            const inj = createInjury('ambush', () => Math.random());
            p.injuries.push(inj);
            deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
          }
          title = wear.jammed ? `${wear.name ?? 'Weapon'} Jammed on ${a.location}` : `Dropped on ${a.location}`;
          body = wear.jammed
            ? `Your ${wear.name ?? 'piece'} locked up mid-draw and ${a.attackerName}'s crew shoved you back a block.`
            : `${a.attackerName}'s crew overwhelmed you fast and sent you stumbling back a block.`;
          deltas.push({ label: 'retreated', tone: 'neg' });
        }
        if (g) {
          g.grudge = 'beef';
          g.relation = clamp(g.relation - 18, -100, 100);
        }
      } else if (choice === 'dump') {
        const esc = v ? v.escapeBonus : 0;
        const tossed = Math.min(p.cash, Math.round(p.cash * clamp(0.22 - esc * 0.004, 0.08, 0.22)));
        p.cash -= tossed;
        p.heat = clamp(p.heat - 10, 0, 100);
        p.clout = Math.max(0, p.clout - 2);
        title = 'Dumped Heat & Skated';
        body = `Tossed loose cash out toward the gutter at ${a.location}${v ? ` and punched the ${v.name}` : ''} while they scooped bills.`;
        deltas.push({ label: `-$${tossed}`, tone: 'neg' }, { label: '-10 heat', tone: 'pos' });
        resumePath = a.remainingPath;
      } else if (choice === 'flee') {
        const perc = getPerceptionBonus(p);
        p.tileCol = a.prevCol;
        p.tileRow = a.prevRow;
        p.food = clamp(p.food - 8, 0, 100);
        if (v) damageActiveVehicle(next, 6);
        const scrapeChance = clamp(0.42 + perc.fleePenalty - (v ? v.escapeBonus * 0.012 : 0), 0.08, 0.85);
        const scrape = Math.random() < scrapeChance ? 9 : 0;
        p.hp = clamp(p.hp - scrape, 0, p.maxHp);
        title = v ? `Reversed Out in ${v.name}` : perc.limp ? 'Limped Back Down the Alley' : 'Cut Back Down the Alley';
        body = scrape > 0 ? 'Cleared the chain-link fence with a torn sleeve and scraped ribs.' : 'Outran lookouts straight back to the avenue light.';
        deltas.push({ label: '-8 food', tone: 'neutral' });
        if (scrape > 0) deltas.push({ label: `-${scrape} hp`, tone: 'neg' });
      } else if (choice === 'backup') {
        const ally = next.npcs.find((n) => n.alive && !n.inPrison && (n.group === 'crew' || (n.group === 'homie' && n.bond >= 20)));
        if (ally) {
          p.clout += 14;
          p.stress = clamp(p.stress - 8, 0, 100);
          title = `${ally.name} Pulled Up`;
          body = `${ally.name} slammed a sedan sideways into ${a.location}, forcing ${a.attackerName} to back down fast.`;
          quote = 'Touch one hair and the whole avenue lights up.';
          deltas.push({ label: '+14 clout', tone: 'gold' }, { label: 'backed up', tone: 'pos' });
          resumePath = a.remainingPath;
        } else {
          const hit = 14;
          p.hp = clamp(p.hp - hit, 0, p.maxHp);
          title = 'Nobody Picked Up';
          body = 'Your phone rang straight to voicemail. You took a hard shove before breaking free.';
          deltas.push({ label: `-${hit} hp`, tone: 'neg' });
          p.tileCol = a.prevCol;
          p.tileRow = a.prevRow;
        }
      } else {
        const smooth = p.fresh >= 50 || p.clout >= 45;
        if (smooth && Math.random() < 0.68) {
          title = 'Talked Your Way Clear';
          body = `Kept your voice steady at ${a.location}, dropped the right street names, and walked past clean.`;
          quote = 'Alright—keep moving then. Don’t linger.';
          deltas.push({ label: '+4 clout', tone: 'bone' });
          resumePath = a.remainingPath;
        } else {
          const paid = Math.min(p.cash, a.tollCost);
          p.cash -= paid;
          title = 'Paid Off the Corner';
          body = `Talking stalled out, so you handed over $${paid} to pass without throwing hands.`;
          deltas.push({ label: `-$${paid}`, tone: 'neg' });
          resumePath = a.remainingPath;
        }
      }

      if (p.hp <= 0) {
        p.dead = true;
        p.causeOfDeath = `Killed in an ambush by ${a.gangName} at ${a.location}`;
        recordDeath(next);
      }

      next.pendingAmbush = null;
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'conflict',
        title,
        location: a.location,
        body,
        quote: quote || undefined,
        deltas,
      });
      next.feed = next.feed.slice(0, 120);
      return next;
    });

    playSfx(choice === 'fight' ? 'hit' : 'click', state.settings.muted);
    if (resumePath.length > 0 && stateRef.current.player.hp > 0) {
      window.setTimeout(() => walkAlongPath(resumePath), 160);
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
    if (totalFunds < tile.price) {
      setToast(`Need $${tile.price - totalFunds} more total funds.`);
      return;
    }
    playSfx('coin', state.settings.muted);
    setState((prev) => {
      const next = structuredClone(prev);
      const fromBank = Math.min(next.player.bank, tile.price);
      next.player.bank -= fromBank;
      next.player.cash -= tile.price - fromBank;
      next.player.clout += 10;

      const t = next.tiles.find((x) => x.id === tile.id);
      if (t) t.owner = 'player';
      next.properties.push({
        tileId: tile.id,
        label: tile.label,
        zone: tile.zone,
        purchasePrice: tile.price,
        rent: tile.rent,
        upgradeLevel: 0,
        isFront: false,
        acquiredTurn: next.turn,
      });
      next.banners.unshift({ id: uid('bn'), title: 'Property Bought', detail: `${tile.label} (+$${tile.rent}/mo)`, tone: 'emerald' });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'money',
        title: `Closed Deed: ${tile.label}`,
        location: tile.label,
        body: `You signed keys to ${tile.label} in ${ZONE_META[tile.zone].label}. Passive rent lands every month.`,
        deltas: [
          { label: `-$${tile.price}`, tone: 'neg' },
          { label: `+$${tile.rent}/mo`, tone: 'pos' },
          { label: '+10 clout', tone: 'gold' },
        ],
      });
      return next;
    });
  };

  const handleUpgradeProperty = (tileId: string) => {
    if (state.prison) return setToast('Locked in county.');
    const prop = state.properties.find((p) => p.tileId === tileId);
    if (!prop || prop.upgradeLevel >= 3) return;
    const cost = (prop.upgradeLevel + 1) * 180;
    if (state.player.cash + state.player.bank < cost) {
      setToast(`Upgrade costs $${cost}.`);
      return;
    }
    playSfx('milestone', state.settings.muted);
    setState((prev) => {
      const next = structuredClone(prev);
      const fromBank = Math.min(next.player.bank, cost);
      next.player.bank -= fromBank;
      next.player.cash -= cost - fromBank;
      const pr = next.properties.find((p) => p.tileId === tileId);
      const t = next.tiles.find((x) => x.id === tileId);
      if (pr && t) {
        pr.upgradeLevel = (pr.upgradeLevel + 1) as 1 | 2 | 3;
        t.upgradeLevel = pr.upgradeLevel;
        next.player.clout += 6;
        const label = pr.upgradeLevel === 1 ? 'Steel Doors' : pr.upgradeLevel === 2 ? 'Security Cameras' : 'Iron Fence & Facade';
        next.banners.unshift({ id: uid('bn'), title: `Upgraded Lvl ${pr.upgradeLevel}`, detail: `${t.label}: ${label}`, tone: 'gold' });
        next.feed.unshift({
          id: uid('f'),
          turn: next.turn,
          month: next.month,
          year: next.timeline_year,
          category: 'money',
          title: `Upgraded ${t.label} (Lvl ${pr.upgradeLevel})`,
          location: t.label,
          body: `Installed ${label}. Rent yield jumped and the facade now stands out on the isometric map.`,
          deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label, tone: 'gold' }],
        });
      }
      return next;
    });
  };

  const handleToggleFront = (tileId: string) => {
    const res = togglePropertyFront(state, tileId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleSellProperty = (tileId: string) => {
    const res = sellProperty(state, tileId);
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

  const handleLaunderCash = (amount: number, atLaundromatTile = false) => {
    const res = launderCash(state, amount, atLaundromatTile);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleTuneVehicle = (vehicleId: string) => {
    const res = tuneVehicle(state, vehicleId);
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
    setState((prev) => {
      const next = structuredClone(prev);
      next.tiles.forEach((t) => (t.isHome = t.id === tile.id));
      next.player.homeTileId = tile.id;
      next.player.tileCol = tile.col;
      next.player.tileRow = tile.row;
      next.player.stress = clamp(next.player.stress - 15, 0, 100);
      next.banners.unshift({
        id: uid('bn'),
        title: tile.zone === 'suburbs' ? 'Made It Out' : 'Moved Home',
        detail: `Living at ${tile.label}.`,
        tone: 'emerald',
      });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'milestone',
        title: `Moved Home to ${tile.label}`,
        location: tile.label,
        body:
          tile.zone === 'suburbs'
            ? 'Unpacked quiet boxes beneath green trees and porch lights. Just remember—blood rivals still own cars.'
            : `Shifted your primary address to ${tile.label}.`,
        deltas: [{ label: '-15 stress', tone: 'pos' }],
      });
      return next;
    });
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
    setState((prev) => {
      const next = structuredClone(prev);
      const fromBank = Math.min(next.player.bank, cost);
      next.player.bank -= fromBank;
      next.player.cash -= cost - fromBank;
      next.player.dnaTestDone = true;
      next.player.heritageRevealed = true;
      const rng = createRng(next.city.seed + 909);
      const bioGender: Gender = rng() < 0.5 ? 'woman' : 'man';
      const clinicTileId = getPoiTile(next, 'clinic')?.id ?? getFallbackHomeTileId(next);
      const bio = createNpc(
        uid('bio'),
        'Secret Bio-Sibling',
        'family',
        null,
        clinicTileId,
        next.player.ageYears + 2,
        48,
        rng,
        {
          gender: bioGender,
          heritage: next.player.heritage,
          skinTone: next.player.skinTone,
          isSecretBio: true,
        }
      );
      next.npcs.unshift(bio);
      next.banners.unshift({ id: uid('bn'), title: 'DNA Results Ready', detail: `Found match: ${bio.name}.`, tone: 'blue' });
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'milestone',
        title: 'Clinic DNA Report Unlocked',
        location: 'Mercy Clinic & DNA Lab',
        body: `Your full ancestry mix unlocked—and a close biological match popped up: ${bio.name} lives right inside ${next.city.name}.`,
        deltas: [{ label: `-$${cost}`, tone: 'neg' }, { label: 'relative found', tone: 'blue' }],
      });
      return next;
    });
  };

  const handleBarberCut = (style: HairStyle, facial?: FacialHair, toggleEarrings?: boolean, toggleGoldChain?: boolean) => {
    if (state.prison) return setToast('No barbershop access in county.');
    const cost = 25;
    if (state.player.cash < cost) {
      setToast('Need $25 street cash.');
      return;
    }
    playSfx('cut', state.settings.muted);
    setState((prev) => {
      const next = structuredClone(prev);
      next.player.cash -= cost;
      next.player.hairStyle = style;
      if (facial && next.player.gender === 'man') next.player.facialHair = facial;
      if (toggleEarrings) next.player.earrings = !next.player.earrings;
      if (toggleGoldChain) next.player.goldChain = !next.player.goldChain;
      next.player.fresh = 100;
      next.player.stress = clamp(next.player.stress - 6, 0, 100);
      next.player.clout += 2;
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'life',
        title: 'Fresh Out the Chair',
        location: 'Fade Lab Barbershop',
        body: `Spinning red-white-blue pole outside while you walked out sharp (${style}${facial && next.player.gender === 'man' ? ` & ${facial}` : ''}${toggleEarrings ? ', studs updated' : ''}${toggleGoldChain ? ', chain updated' : ''}).`,
        deltas: [{ label: '-$25', tone: 'neg' }, { label: 'fresh 100', tone: 'pos' }],
      });
      return next;
    });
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
    setState((prev) => {
      const next = structuredClone(prev);
      next.player.cash -= cost;
      next.player.hairColor = hex;
      next.player.hairDyed = dyed;
      next.player.fresh = 100;
      next.player.clout += dyed ? 4 : 2;
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'life',
        title: `Dyed Hair ${label}`,
        location: 'Fade Lab Barbershop',
        body: `Sat under the cape for a ${label.toLowerCase()} color job. Heads turned on the walk out.`,
        deltas: [{ label: '-$35', tone: 'neg' }, { label: 'fresh 100', tone: 'pos' }],
      });
      return next;
    });
    setToast(`Hair dyed ${label}!`);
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
    setState((prev) => {
      const next = structuredClone(prev);
      next.player.cash -= cost;
      next.player.tattoo = !removing;
      next.player.clout += removing ? 0 : 6;
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'life',
        title: removing ? 'Lasered Off Street Ink' : 'Fresh Neck & Cheek Ink',
        location: 'East Side Ink Parlor',
        body: removing ? 'Stung through three passes under the laser.' : 'Sat through the buzz for permanent ink that talks before you do.',
        deltas: [{ label: `-$${cost}`, tone: 'neg' }, ...(!removing ? [{ label: '+6 clout', tone: 'gold' as const }] : [])],
      });
      return next;
    });
  };

  const handleTrainMuscle = (muscle: MuscleGroup, intensity: 'form' | 'heavy' | 'ego') => {
    const res = trainMuscleState(state, muscle, intensity);
    const injuredNow = (res.state.player.injuries?.length ?? 0) > (state.player.injuries?.length ?? 0);
    setState(res.state);
    setToast(res.msg);
    playSfx(injuredNow ? 'hit' : res.state !== state ? 'milestone' : 'click', state.settings.muted);
  };

  const handleBodyAction = (action: 'protein' | 'creatine' | 'meal_prep' | 'rest' | 'rehab_clinic' | 'rehab_pt') => {
    const res = bodyActionState(state, action);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'coin' : 'click', state.settings.muted);
  };

  const handleTriggerEncounter = () => {
    if (state.prison) {
      setToast('Locked in county.');
      return;
    }
    if (state.pendingEncounter) return;
    const loc = currentTile?.label ?? 'East Elm Avenue';
    const enc = generateStreetEncounter(state, loc, () => Math.random(), createNpc);
    if (!enc) {
      setToast('Block is quiet right now.');
      return;
    }
    setState((prev) => ({ ...prev, pendingEncounter: enc }));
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
    if (!res.npc) return;
    setState(res.state);
    setToast(`Met ${res.npc.name} (${res.npc.role})`);
    playSfx('milestone', state.settings.muted);
  };

  const handleBankTransfer = (mode: 'deposit' | 'withdraw', amount: number) => {
    if (state.prison) return setToast('No bank counter access inside county.');
    if (amount <= 0) return;
    playSfx('coin', state.settings.muted);
    setState((prev) => {
      const next = structuredClone(prev);
      if (mode === 'deposit') {
        const amt = Math.min(next.player.cash, amount);
        if (amt <= 0) return prev;
        const hasFront = next.properties.some((pr) => pr.isFront);
        const fee = !hasFront && next.player.heat > 40 ? Math.round(amt * 0.12) : 0;
        next.player.cash -= amt;
        next.player.bank += amt - fee;
        next.feed.unshift({
          id: uid('f'),
          turn: next.turn,
          month: next.month,
          year: next.timeline_year,
          category: 'money',
          title: hasFront ? 'Cleaned Deposit via Business Front' : fee > 0 ? 'Cleaned & Deposited Cash' : 'Deposited at First Civic Bank',
          location: 'First Civic Bank',
          body: hasFront
            ? `Deposited $${amt} smoothly under your Business Front receipts — $0 laundering fee.`
            : fee > 0
              ? `Ran $${amt} quietly through side receipts (-$${fee} cut).`
              : `Moved $${amt} safely into checking.`,
          deltas: [{ label: `+$${amt - fee} bank`, tone: 'blue' }],
        });
      } else {
        const amt = Math.min(next.player.bank, amount);
        if (amt <= 0) return prev;
        next.player.bank -= amt;
        next.player.cash += amt;
        next.feed.unshift({
          id: uid('f'),
          turn: next.turn,
          month: next.month,
          year: next.timeline_year,
          category: 'money',
          title: 'Withdrew Street Cash',
          location: 'First Civic Bank',
          body: `Pulled $${amt} fresh twenties out of the teller slot.`,
          deltas: [{ label: `+$${amt} cash`, tone: 'pos' }],
        });
      }
      return next;
    });
  };

  const handleTaxCorner = (tile: Tile) => {
    if (state.prison) return setToast('Locked in county.');
    if (!tile.gangId) return;
    const g = state.gangs.find((x) => x.id === tile.gangId);
    if (!g) return;
    const isOwn = state.player.gangId === tile.gangId;
    playSfx(isOwn ? 'coin' : 'hit', state.settings.muted);
    setState((prev) => {
      const next = structuredClone(prev);
      const p = next.player;
      const gang = next.gangs.find((x) => x.id === tile.gangId);
      const cash = 35 + Math.floor(Math.random() * 55) + (isOwn ? STREET_RANKS[p.streetRankIndex].taxBonus * 0.4 : 0);
      p.cash += Math.round(cash);
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.heat = clamp(p.heat + (isOwn ? 8 : 16), 0, 100);
      p.clout += isOwn ? 8 : 14;
      if (!isOwn && gang) {
        gang.grudge = 'beef';
        gang.relation = clamp(gang.relation - 16, -100, 100);
        const dmg = Math.random() < 0.45 ? 12 : 0;
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        if (dmg > 0) p.bruises = Math.min(3, p.bruises + 1);
        if (p.hp <= 0) {
          p.dead = true;
          p.causeOfDeath = `Killed spinning ${gang.name} turf on ${tile.label}`;
          recordDeath(next);
        }
      }
      next.feed.unshift({
        id: uid('f'),
        turn: next.turn,
        month: next.month,
        year: next.timeline_year,
        category: 'gang',
        title: isOwn ? `Taxed Corner on ${tile.label}` : `Spun ${g.name} on ${tile.label}`,
        location: tile.label,
        body: isOwn ? 'Collected envelopes off the stoop and checked lookouts.' : 'Hit their corner hard, grabbed street paper, and peeled out.',
        deltas: [{ label: `+$${Math.round(cash)}`, tone: 'pos' }, { label: `+${isOwn ? 8 : 16} heat`, tone: 'heat' }],
      });
      return next;
    });
  };

  const handleAttemptJoinGang = (gangId: GangId) => {
    const res = attemptJoinGang(state, gangId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleFoundGang = (opts: FoundGangOptions) => {
    const res = foundPlayerGang(state, opts, createNpc);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
  };

  const handleGangOp = (op: GangOpId, targetGangId?: GangId, targetNpcId?: string) => {
    const res = runGangOperation(state, op, targetGangId, targetNpcId);
    setState(res.state);
    setToast(res.msg);
    playSfx(
      res.ok
        ? op === 'hit_turf' ||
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

  const handleTreatCondition = (condId: HealthConditionId) => {
    const res = treatCondition(state, condId);
    setState(res.state);
    setToast(res.msg);
    playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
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
      setToast(res.msg);
      playSfx(res.ok ? 'milestone' : 'click', state.settings.muted);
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
    playSfx(action === 'kill' || action === 'beat_up' || action === 'rob' ? 'hit' : 'click', state.settings.muted);
  };

  const handlePrisonAction = (action: PrisonActionId) => {
    const updated = executePrisonAction(state, action);
    setState(updated);
    playSfx(
      action === 'craft_shank' || action === 'cellmate_fight'
        ? 'metal'
        : action === 'file_appeal'
          ? 'gavel'
          : action === 'attempt_escape'
            ? 'ambush'
            : action.startsWith('infirmary_')
              ? 'milestone'
              : 'click',
      state.settings.muted
    );
  };

  const handleLifeActivity = (act: LifeActivityId) => {
    const updated = executeLifeActivity(state, act);
    if (updated === state) {
      setToast('Action unavailable — check cash, crew/front status, or skill needs.');
      return;
    }
    setState(updated);
    playSfx(
      act === 'burglary' || act === 'boost_car' || act === 'card_skimming'
        ? 'ambush'
        : act === 'delivery' || act === 'mixtape' || act === 'crypto_flip' || act === 'front_skim'
          ? 'coin'
          : 'click',
      state.settings.muted
    );
  };

  const handleGambling = (game: 'dice' | 'blackjack' | 'lottery', amt: number) => {
    if (state.player.cash < amt) {
      setToast(`Need $${amt} street cash.`);
      return;
    }
    const updated = playGambling(state, game, amt);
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

  const updateSettings = (patch: Partial<GameSettings>) => {
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  };

  const togglePlugin = (pluginId: string) => {
    setState((prev) => {
      const current = prev.settings.enabledPlugins[pluginId] ?? true;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          enabledPlugins: { ...prev.settings.enabledPlugins, [pluginId]: !current },
        },
      };
    });
  };

  /* ---------------- SETUP SCREEN ---------------- */

  if (!state.player.hasStarted) {
    const selectedOriginDef = ORIGINS.find((o) => o.id === setupOrigin) ?? ORIGINS[0];
    return (
      <div className="flex h-full w-full items-center justify-center overflow-y-auto bg-[#0a0a0c] p-4">
        <div className="w-full max-w-3xl border border-[#262632] bg-[#111115] p-5 sm:p-7">
          <div className="flex flex-col gap-4 border-b border-[#262632] pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="font-pixel text-4xl leading-none text-[#ecebe4] sm:text-5xl">Block to Brick</h1>
              <p className="mt-1.5 text-xs text-[#9896a3]">
                {state.city.gridSize ?? 24}×{state.city.gridSize ?? 24} living isometric city{state.city.geographyType ? ` · ${state.city.geographyType}` : ''} · persistent nemesis grudges · seed {state.city.seed}
              </p>
            </div>
            <PixelPortrait
              skinTone={setupSkin}
              gender={setupGender}
              hairStyle={setupHair}
              hairColor={setupHairColor}
              hairDyed={setupHairDyed}
              tattoo={setupTattoo}
              facialHair={setupGender === 'man' ? setupFacial : 'none'}
              earrings={setupEarrings}
              goldChain={setupGoldChain}
              bandanaColor={
                selectedOriginDef.allowsStartCrew && setupStartGang
                  ? setupGangs.find((g) => g.id === setupStartGang)?.color ?? null
                  : null
              }
              size={84}
              seed={setupName || 'setup'}
            />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                  onClick={() => setSetupCityName(CITY_NAME_PRESETS[Math.floor(Math.random() * CITY_NAME_PRESETS.length)])}
                  className="h-10 border border-[#262632] bg-[#18181f] px-3 text-[11px] text-[#d8d4c8]"
                >
                  Roll
                </button>
              </div>
            </div>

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
                    className={`h-9 border text-[11px] ${
                      setupGender === g.id ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-[#9896a3]">Accessories &amp; Ink</span>
              <div className="grid grid-cols-3 gap-1.5">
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
              <span className="text-[11px] text-[#9896a3]">Skin tone</span>
              <div className="grid grid-cols-6 gap-1.5">
                {SKIN_TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSetupSkin(t)}
                    style={{ backgroundColor: t }}
                    className={`h-9 border ${setupSkin === t ? 'border-[#ecebe4]' : 'border-[#262632] opacity-80'}`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-[#9896a3]">Hair color</span>
              <div className="grid grid-cols-6 gap-1.5">
                {HAIR_COLORS.map((hc) => (
                  <button
                    key={hc.id}
                    type="button"
                    title={hc.label}
                    onClick={() => {
                      setSetupHairColor(hc.hex);
                      setSetupHairDyed(hc.dyed);
                    }}
                    style={{ backgroundColor: hc.hex }}
                    className={`h-7 border ${setupHairColor === hc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-85'}`}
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
                      className={`h-9 border text-[10px] capitalize ${setupFacial === f ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 sm:col-span-2">
              <span className="text-[11px] text-[#9896a3]">Hair style</span>
              <div className="space-y-2">
                {setupGender !== 'woman' && (
                  <div>
                    <div className="mb-1 text-[9px] uppercase tracking-wider text-[#6c6a76]">Masculine</div>
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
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
                  <div className="grid grid-cols-4 gap-1.5">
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
                    <div className="grid grid-cols-4 gap-1.5">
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

            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={() => setShowGangEditor((v) => !v)}
                className="h-9 border border-[#262632] bg-[#0a0a0c] px-3 text-[11px] text-[#d8d4c8] hover:border-[#d8d4c8]"
              >
                {showGangEditor ? 'Hide Crew Customizer' : 'Customize City Gangs (Optional)'}
              </button>
              {showGangEditor && (
                <div className="mt-2 grid grid-cols-1 gap-2 border border-[#262632] bg-[#0a0a0c] p-3 sm:grid-cols-2">
                  {setupGangs.map((g, idx) => (
                    <div key={g.id} className="flex items-center gap-2 text-xs">
                      <span className="h-5 w-5 shrink-0 border border-[#262632]" style={{ backgroundColor: g.color }} />
                      <input
                        value={g.name}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSetupGangs((list) => list.map((x, i) => (i === idx ? { ...x, name: v } : x)));
                        }}
                        className="h-8 min-w-0 flex-1 border border-[#262632] bg-[#111115] px-2 text-[11px] text-[#ecebe4]"
                      />
                      <input
                        value={g.tag}
                        maxLength={3}
                        onChange={(e) => {
                          const v = e.target.value.toUpperCase();
                          setSetupGangs((list) => list.map((x, i) => (i === idx ? { ...x, tag: v } : x)));
                        }}
                        className="h-8 w-12 border border-[#262632] bg-[#111115] px-1.5 text-center text-[11px] text-[#d8d4c8]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#262632] pt-4">
            <button
              type="button"
              onClick={handleWipeNewCity}
              className="h-11 border border-[#262632] bg-[#0a0a0c] px-4 text-xs text-[#9896a3] hover:text-[#ecebe4]"
            >
              Fresh Seed
            </button>
            <button
              type="button"
              onClick={handleStartNewLife}
              className="h-11 flex-1 border border-[#d8d4c8] bg-[#d8d4c8] px-6 text-sm font-semibold text-[#0a0a0c] hover:bg-[#ecebe4] sm:flex-none"
            >
              Enter {setupCityName.trim() || 'City'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- DEATH OBITUARY & INHERITANCE SCREEN ---------------- */

  if (state.player.dead) {
    const potentialHeirs = state.npcs.filter((n) => n.alive && (n.isChild || n.group === 'family' || n.group === 'homie')).slice(0, 3);
    return (
      <div className="flex h-full w-full items-center justify-center overflow-y-auto bg-[#0a0a0c] p-4">
        <div className="w-full max-w-xl border border-[#262632] bg-[#111115] p-6 text-center">
          <div className="mx-auto mb-3 flex justify-center">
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
              scars={state.player.scars}
              dead
              size={96}
              seed={state.player.name}
            />
          </div>
          <p className="text-[11px] text-[#b23a3a]">Memorial Mural Painted · {state.city.name}</p>
          <h1 className="font-pixel mt-1 text-4xl text-[#ecebe4]">{formatPersonName(state.player)}</h1>
          <p className="mt-1 text-xs text-[#9896a3]">
            {state.timeline_year - state.player.ageYears}–{state.timeline_year} · Gen {state.player.timelineGen}
          </p>
          <p className="mt-3 border-y border-[#262632] py-3 text-sm text-[#d8d4c8]">{state.player.causeOfDeath}</p>

          <div className="mt-4 grid grid-cols-3 gap-px bg-[#262632] text-left text-xs tabular-nums">
            <div className="bg-[#0a0a0c] p-2.5">
              <div className="text-[10px] text-[#9896a3]">Age</div>
              <div className="font-semibold text-[#ecebe4]">{state.player.ageYears}y {state.player.ageMonths}m</div>
            </div>
            <div className="bg-[#0a0a0c] p-2.5">
              <div className="text-[10px] text-[#9896a3]">Peak Worth</div>
              <div className="font-semibold text-[#4fb477]">${state.player.peakCash}</div>
            </div>
            <div className="bg-[#0a0a0c] p-2.5">
              <div className="text-[10px] text-[#9896a3]">Kills</div>
              <div className="font-semibold text-[#d96363]">{state.player.kills}</div>
            </div>
          </div>

          {potentialHeirs.length > 0 && (
            <div className="mt-5 text-left">
              <div className="mb-2 text-[11px] font-semibold text-[#d8d4c8]">Continue as heir / close contact</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {potentialHeirs.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      const nextState = continueAsHeir(state, h.id);
                      const nextHome = nextState.player.homeTileId || getFallbackHomeTileId(nextState);
                      const homeTile = nextState.tiles.find((t) => t.id === nextHome);
                      setState(nextState);
                      setSelectedNpcId(null);
                      setSelectedTileId(nextHome);
                      if (homeTile) setFocusRequest({ col: homeTile.col, row: homeTile.row, nonce: Date.now() });
                      setSelfSubTab('profile');
                      setFeedFilter('all');
                      setActiveTab('map');
                      playSfx('milestone', state.settings.muted);
                    }}
                    className="flex flex-col items-start border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#c8963e]"
                  >
                    <span className="truncate text-xs font-semibold text-[#ecebe4]">{h.name}</span>
                    <span className="text-[10px] text-[#9896a3]">{h.role} · {h.age}y</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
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
              className="h-11 border border-[#c8963e] bg-[#211a10] text-xs font-semibold text-[#d8d4c8] hover:bg-[#2d2316]"
            >
              Same Timeline (+5–10 yrs)
            </button>
            <button
              type="button"
              onClick={handleWipeNewCity}
              className="flex h-11 items-center justify-center gap-1.5 border border-[#d8d4c8] bg-[#d8d4c8] text-xs font-semibold text-[#0a0a0c] hover:bg-[#ecebe4]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Timeline (Fresh Seed)
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- FILTERED LISTS ---------------- */

  const filteredFeed = state.feed.filter((f) => feedFilter === 'all' || f.category === feedFilter);
  const filteredNpcs = state.npcs.filter((n) => {
    if (peopleFilter === 'all') return true;
    if (peopleFilter === 'prison') return n.alive && n.inPrison;
    return n.group === peopleFilter;
  });

  const renderTileInspector = (floating: boolean) => {
    if (!selectedTile) return null;
    const tGangId = selectedTile.turfOwnerId ?? selectedTile.gangId;
    const tGang = tGangId ? state.gangs.find((g) => g.id === tGangId) : null;
    const district = getDistrict(state, selectedTile.districtId);
    const activePoi = selectedTile.poiType ?? selectedTile.landmark;
    const isHere = selectedTile.col === state.player.tileCol && selectedTile.row === state.player.tileRow;
    const isOwned = selectedTile.owner === 'player';
    const prop = state.properties.find((p) => p.tileId === selectedTile.id);
    const canBuy =
      !selectedTile.isRoad &&
      !selectedTile.isWater &&
      selectedTile.isWalkable &&
      !isOwned &&
      selectedTile.price > 0 &&
      selectedTile.owner !== 'city';

    return (
      <div
        className={
          floating
            ? 'absolute right-2.5 bottom-2.5 left-2.5 z-20 border border-[#262632] bg-[#111115]/96 p-3 lg:hidden'
            : 'flex flex-col gap-3 p-4'
        }
      >
        <div className="flex items-start justify-between gap-2">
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
              {district ? ` · ${district.name}` : ''} · ({selectedTile.col},{selectedTile.row})
            </p>
            <p className="mt-0.5 text-[9px] text-[#6c6a76] tabular-nums">
              heat {selectedTile.heatLevel ?? selectedTile.heat} · traffic {selectedTile.footTraffic ?? 0} · vis {selectedTile.visibility ?? 50}
              {selectedTile.lotWidth && selectedTile.lotHeight && (selectedTile.lotWidth > 1 || selectedTile.lotHeight > 1)
                ? ` · ${selectedTile.lotWidth}×${selectedTile.lotHeight} lot`
                : ''}
            </p>
            <p className="mt-0.5 truncate font-mono text-[9px] text-[#5c5a66]">{selectedTile.assetKey}</p>
          </div>
          {tGang ? (
            <span className="shrink-0 text-[10px] font-semibold" style={{ color: tGang.color }}>
              {tGang.name}
            </span>
          ) : isOwned ? (
            <span className="shrink-0 text-[10px] font-semibold text-[#4fb477]">Owned L{selectedTile.upgradeLevel}</span>
          ) : selectedTile.id === state.player.rentedTileId ? (
            <span className="shrink-0 text-[10px] font-semibold text-[#6fa2d4]">Leased</span>
          ) : null}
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

              {canBuy ? (
                <button
                  type="button"
                  onClick={() => handleBuyProperty(selectedTile)}
                  className="h-9 border border-[#2e8b57] bg-[#14251c] px-2 text-[11px] font-medium text-[#d8d4c8] hover:bg-[#1b3326] tabular-nums"
                >
                  Buy ${selectedTile.price}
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

              {!isOwned &&
                !selectedTile.isRoad &&
                !selectedTile.isWater &&
                selectedTile.isWalkable &&
                selectedTile.rent > 0 &&
                selectedTile.id !== state.player.homeTileId &&
                selectedTile.id !== state.player.rentedTileId &&
                !['precinct', 'courthouse', 'bank', 'clinic', 'park', 'court', 'transit_hub', 'dock'].includes(activePoi ?? '') && (
                  <button
                    type="button"
                    onClick={() => handleRentTile(selectedTile)}
                    className="col-span-2 h-8 border border-[#6fa2d4] bg-[#141d26] px-2 text-[10px] font-medium text-[#ecebe4] tabular-nums"
                  >
                    Lease Unit (${Math.max(95, Math.round(selectedTile.rent * 1.45))}/mo)
                  </button>
                )}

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
                  disabled={Boolean(state.pendingAmbush)}
                  onClick={() => handleTaxCorner(selectedTile)}
                  className="col-span-2 h-9 border border-[#262632] bg-[#18181f] text-[11px] text-[#ecebe4] hover:border-[#7c5cbf]"
                >
                  {state.player.gangId === tGang.id ? 'Tax Corner (+cash / +clout)' : 'Spin Block (+cash / +heat)'}
                </button>
              )}

              {tGang && state.player.gangId !== tGang.id && (
                <button
                  type="button"
                  onClick={() => handleAttemptJoinGang(tGang.id)}
                  className="col-span-2 flex h-9 items-center justify-center gap-1.5 border bg-[#16131f] px-2 text-[10px] text-[#ecebe4]"
                  style={{ borderColor: tGang.color }}
                >
                  <span>Seek {tGang.tag} Initiation:</span>
                  <span className="text-[#d8d4c8]">{INITIATION_LABELS[tGang.initiationType].name}</span>
                </button>
              )}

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
                    setSelfSubTab('armory');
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
                    setSelfSubTab('armory');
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
                        setSelfSubTab('assets');
                      }}
                      className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#141d26] text-[11px] text-[#6fa2d4]"
                    >
                      <Car className="h-3.5 w-3.5" /> Garage &amp; Vehicles
                    </button>
                    {activeVehicle && (activeVehicle.tuneLevel ?? 0) < 2 && (
                      <button
                        type="button"
                        onClick={() => handleTuneVehicle(activeVehicle.id)}
                        className="col-span-2 h-8 border border-[#c8963e] bg-[#211a10] text-[10px] font-medium text-[#d6a754]"
                      >
                        Tune {activeVehicle.name} S{(activeVehicle.tuneLevel ?? 0) + 1} ($220)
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
                  onClick={() => handleLaunderCash(120, true)}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#141d26] text-[11px] text-[#ecebe4]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#6fa2d4]" /> Launder Street Cash ($120)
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
                    onClick={() => handleBankTransfer('deposit', 100)}
                    className="h-8 border border-[#4a7ba7] bg-[#141d26] text-[10px] font-medium text-[#ecebe4]"
                  >
                    Deposit $100
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoan('borrow', 500)}
                    className="h-8 border border-[#6fa2d4] bg-[#141d26] text-[10px] font-medium text-[#6fa2d4]"
                  >
                    Borrow $500
                  </button>
                </>
              )}

              {selectedTile.landmark === 'studio' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleLifeActivity('mixtape')}
                    className="h-8 border border-[#7c5cbf] bg-[#1e182b] text-[10px] font-medium text-[#ecebe4]"
                  >
                    Cut Track / Mixtape
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePracticeSkill('music')}
                    className="h-8 border border-[#4a7ba7] bg-[#141d26] text-[10px] font-medium text-[#6fa2d4]"
                  >
                    Train Music ($35)
                  </button>
                </>
              )}

              {selectedTile.landmark === 'court' && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click', state.settings.muted);
                    setState((prev) => {
                      const next = structuredClone(prev);
                      if (!next.player.body) next.player.body = defaultBodyState();
                      next.player.body.pending.arms = Number(((next.player.body.pending.arms ?? 0) + 0.6).toFixed(1));
                      next.player.stress = clamp(next.player.stress - 10, 0, 100);
                      next.player.food = clamp(next.player.food - 4, 0, 100);
                      next.feed.unshift({
                        id: uid('f'),
                        turn: next.turn,
                        month: next.month,
                        year: next.timeline_year,
                        category: 'life',
                        title: 'Ran Full-Court at East Elm',
                        location: 'East Elm Court',
                        body: 'Played 3s on hot asphalt until streetlights hummed on.',
                        deltas: [{ label: '-10 stress', tone: 'pos' }, { label: '+0.6 arms stim', tone: 'pos' }],
                      });
                      return next;
                    });
                    setToast('Ran pickup ball (-10 stress)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[11px] text-[#ecebe4]"
                >
                  <Flame className="h-3.5 w-3.5 text-[#4fb477]" /> Shoot Pickup Ball (Free)
                </button>
              )}

              {selectedTile.landmark === 'precinct' && (
                <button
                  type="button"
                  onClick={() => handleLifeActivity('bribe_heat')}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#c8963e] bg-[#211a10] text-[11px] text-[#d6a754]"
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Bribe Desk Sergeant ($130)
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
                    onClick={() => handleLifeActivity('doctor')}
                    className="col-span-2 flex h-8 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[10px] text-[#ecebe4]"
                  >
                    <Activity className="h-3.5 w-3.5 text-[#4fb477]" /> Full Checkup &amp; Meds (${getKarmaPrice(65, state.player.karma ?? 0, 'clean')})
                  </button>
                  {(state.player.injuries?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => handleBodyAction('rehab_pt')}
                      className="col-span-2 h-8 border border-[#4a7ba7] bg-[#141d26] text-[10px] text-[#6fa2d4]"
                    >
                      PT Injury Rehab ($140)
                    </button>
                  )}
                </>
              )}

              {selectedTile.landmark === 'diner' && (
                <button
                  type="button"
                  onClick={() => {
                    if (state.player.cash < 15) return setToast('Need $15.');
                    playSfx('coin', state.settings.muted);
                    setState((prev) => ({
                      ...prev,
                      player: { ...prev.player, cash: prev.player.cash - 15, food: clamp(prev.player.food + 35, 0, 100), hp: clamp(prev.player.hp + 8, 0, prev.player.maxHp) },
                    }));
                    setToast('Ate hot plate (+35 food)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#d8d4c8] bg-[#18181f] text-[11px] text-[#ecebe4]"
                >
                  <Utensils className="h-3.5 w-3.5" /> Grab Diner Plate ($15)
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
                  onClick={() => {
                    if (state.player.cash < 14) return setToast('Need $14.');
                    const lotto = Math.random() < 0.2 ? 35 : 0;
                    playSfx('coin', state.settings.muted);
                    setState((prev) => ({
                      ...prev,
                      player: {
                        ...prev.player,
                        cash: prev.player.cash - 14 + lotto,
                        stress: clamp(prev.player.stress - 12, 0, 100),
                        food: clamp(prev.player.food + 8, 0, 100),
                      },
                    }));
                    setToast(lotto > 0 ? `Scratch-off hit +$${lotto}! (-12 stress)` : 'Bottle & snack (-12 stress)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#7c5cbf] bg-[#1e182b] text-[11px] text-[#ecebe4]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#a385e0]" /> Liquor &amp; Scratch-Off ($14)
                </button>
              )}

              {activePoi === 'bar' && (
                <button
                  type="button"
                  onClick={() => {
                    if (state.player.cash < 18) return setToast('Need $18.');
                    playSfx('coin', state.settings.muted);
                    setState((prev) => ({
                      ...prev,
                      player: {
                        ...prev.player,
                        cash: prev.player.cash - 18,
                        stress: clamp(prev.player.stress - 16, 0, 100),
                        clout: prev.player.clout + 3,
                      },
                    }));
                    setToast('Lounge pour (-16 stress, +3 clout)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#7c5cbf] bg-[#1e182b] text-[11px] text-[#ecebe4]"
                >
                  <Flame className="h-3.5 w-3.5 text-[#a385e0]" /> Midnight Lounge Pour ($18)
                </button>
              )}

              {activePoi === 'gas_station' && (
                <button
                  type="button"
                  onClick={() => {
                    if (state.player.cash < 12) return setToast('Need $12.');
                    playSfx('coin', state.settings.muted);
                    setState((prev) => {
                      const next = structuredClone(prev);
                      next.player.cash -= 12;
                      next.player.food = clamp(next.player.food + 20, 0, 100);
                      const v = next.player.vehicles.find((x) => x.id === next.player.activeVehicleId && !x.impounded);
                      if (v) v.condition = clamp(v.condition + 8, 0, 100);
                      return next;
                    });
                    setToast('Fuel & corner snacks (+20 food)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4fb477] bg-[#132018] text-[11px] text-[#ecebe4]"
                >
                  <Car className="h-3.5 w-3.5 text-[#4fb477]" /> Quick Gas &amp; Snacks ($12)
                </button>
              )}

              {activePoi === 'stash_house' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (state.player.cash < 85) return setToast('Need $85.');
                      playSfx('coin', state.settings.muted);
                      setState((prev) => ({
                        ...prev,
                        player: {
                          ...prev.player,
                          cash: prev.player.cash - 85,
                          heat: clamp(prev.player.heat - 18, 0, 100),
                        },
                      }));
                      setToast('Stashed heat cleanly (-18 heat)');
                    }}
                    className="h-8 border border-[#b23a3a] bg-[#1f1313] text-[10px] text-[#e08282]"
                  >
                    Cool Heat ($85)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('self');
                      setSelfSubTab('armory');
                    }}
                    className="h-8 border border-[#c8963e] bg-[#211a10] text-[10px] text-[#d6a754]"
                  >
                    Stash Plug Armory
                  </button>
                </>
              )}

              {(activePoi === 'factory' || activePoi === 'dock') && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('coin', state.settings.muted);
                    const pay = activePoi === 'dock' ? 96 : 82;
                    const heatGain = activePoi === 'dock' ? 9 : 2;
                    setState((prev) => {
                      const next = structuredClone(prev);
                      next.player.cash += pay;
                      next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
                      next.player.food = clamp(next.player.food - 10, 0, 100);
                      next.player.stress = clamp(next.player.stress + 6, 0, 100);
                      next.player.heat = clamp(next.player.heat + heatGain, 0, 100);
                      next.feed.unshift({
                        id: uid('f'),
                        turn: next.turn,
                        month: next.month,
                        year: next.timeline_year,
                        category: 'money',
                        title: activePoi === 'dock' ? 'Harbor Cargo Shift' : 'Foundry Floor Shift',
                        location: selectedTile.label,
                        body:
                          activePoi === 'dock'
                            ? 'Unloaded unmarked shipping crates down at the pier before dawn patrol rolled past.'
                            : 'Worked double pallets along the steel line and walked out with cash.',
                        deltas: [{ label: `+$${pay}`, tone: 'pos' }, ...(heatGain > 4 ? [{ label: `+${heatGain} heat`, tone: 'heat' as const }] : [])],
                      });
                      return next;
                    });
                    setToast(`${activePoi === 'dock' ? 'Pier gig' : 'Factory shift'} +$${pay}`);
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#c8963e] bg-[#211a10] text-[11px] text-[#ecebe4]"
                >
                  <Briefcase className="h-3.5 w-3.5 text-[#c8963e]" />
                  {activePoi === 'dock' ? 'Unload Harbor Cargo (+$96)' : 'Work Foundry Shift (+$82)'}
                </button>
              )}

              {activePoi === 'strip_mall' && (
                <button
                  type="button"
                  onClick={() => {
                    if (state.player.cash < 40) return setToast('Need $40.');
                    playSfx('coin', state.settings.muted);
                    setState((prev) => ({
                      ...prev,
                      player: {
                        ...prev.player,
                        cash: prev.player.cash - 40,
                        fresh: clamp(prev.player.fresh + 16, 0, 100),
                        stress: clamp(prev.player.stress - 8, 0, 100),
                      },
                    }));
                    setToast('Fresh strip mall fit (+16 fresh)');
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#141d26] text-[11px] text-[#ecebe4]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#6fa2d4]" /> Shop Avenue Gear ($40)
                </button>
              )}

              {activePoi === 'transit_hub' && (
                <button
                  type="button"
                  onClick={() => {
                    if (state.player.cash < 5) return setToast('Metro fare is $5.');
                    const otherHub =
                      state.pois.find((p) => (p.poiType === 'transit_hub' || p.poiType === 'bank') && p.tileId !== selectedTile.id) ??
                      state.pois[0];
                    if (!otherHub) return;
                    playSfx('milestone', state.settings.muted);
                    setState((prev) => ({
                      ...prev,
                      player: {
                        ...prev.player,
                        cash: prev.player.cash - 5,
                        tileCol: otherHub.col,
                        tileRow: otherHub.row,
                      },
                    }));
                    setSelectedTileId(otherHub.tileId);
                    setFocusRequest({ col: otherHub.col, row: otherHub.row, nonce: Date.now() });
                    setToast(`Metro express to ${otherHub.label} ($5)`);
                  }}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#6fa2d4] bg-[#141d26] text-[11px] text-[#ecebe4]"
                >
                  <Crosshair className="h-3.5 w-3.5 text-[#6fa2d4]" /> Express Rail Transfer ($5)
                </button>
              )}

              {!selectedTile.isRoad && !selectedTile.isWater && selectedTile.isWalkable && (
                <button
                  type="button"
                  onClick={() => handleMeetAtTile(selectedTile)}
                  className="col-span-2 flex h-9 items-center justify-center gap-1 border border-[#262632] bg-[#18181f] text-[11px] text-[#d8d4c8] hover:border-[#4fb477]"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#4fb477]" /> Meet Someone Here
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  /* ---------------- RENDER FULL APP SHELL ---------------- */

  return (
    <div className="flex h-full w-full flex-col bg-[#0a0a0c] text-[#ecebe4]">
      {/* TOP BAR */}
      <header className={`relative shrink-0 border-b border-[#262632] bg-[#111115] px-3 ${compact ? 'py-1.5' : 'py-2'} sm:px-5`}>
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2 text-[11px] sm:text-xs">
              <span className={`${headingFont} text-lg leading-none text-[#ecebe4] sm:text-xl whitespace-nowrap`}>
                Block to Brick
              </span>
              <span className="text-[#6c6a76]">·</span>
              <span className="text-[#d8d4c8] tabular-nums whitespace-nowrap">{formatDate(state.month, state.timeline_year)}</span>
              <span className="text-[#6c6a76]">·</span>
              <span className="font-semibold text-[#4fb477] tabular-nums whitespace-nowrap">${state.player.cash}</span>
              <span className="hidden text-[#6c6a76] sm:inline">·</span>
              <span className="hidden text-[#6fa2d4] tabular-nums sm:inline">Bank ${state.player.bank}</span>
              <span className="hidden text-[#6c6a76] md:inline">·</span>
              <span className="hidden truncate text-[#9896a3] md:inline">{displayRank}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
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
                onClick={() => setSettingsOpen(true)}
                aria-label="Open settings"
                className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid w-full grid-cols-6 gap-2 lg:max-w-xl">
            <Meter label="HP" value={state.player.hp} max={state.player.maxHp} color="#b23a3a" icon={<Heart className="h-2.5 w-2.5 text-[#b23a3a]" />} />
            <Meter label="Food" value={state.player.food} color="#d8d4c8" icon={<Utensils className="h-2.5 w-2.5 text-[#d8d4c8]" />} />
            <Meter label="Clout" value={state.player.clout} max={260} color="#2e8b57" icon={<Sparkles className="h-2.5 w-2.5 text-[#4fb477]" />} />
            <Meter label="Heat" value={state.player.heat} color="#7c5cbf" icon={<Flame className="h-2.5 w-2.5 text-[#a385e0]" />} />
            <Meter label="Stress" value={state.player.stress} color="#c8963e" icon={<Zap className="h-2.5 w-2.5 text-[#c8963e]" />} />
            <Meter label="Fresh" value={state.player.fresh} color="#4a7ba7" icon={<Scissors className="h-2.5 w-2.5 text-[#6fa2d4]" />} />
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

      {/* NON-BLOCKING MILESTONE TOAST BANNERS */}
      {state.banners.length > 0 && (
        <div className="pointer-events-none fixed top-[74px] right-3 z-40 flex flex-col gap-1.5 sm:right-5">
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
          <div className="h-full overflow-y-auto px-3 py-4 sm:px-5">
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
                  World News ({state.newsWire.length})
                </button>
              </div>

              {feedSubTab === 'life' ? (
                <>
                  {state.pendingEvent && (!state.prison || state.pendingEvent.templateId.startsWith('auto_prison_')) && state.settings.eventPopupMode === 'inline' && (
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
                    <div className="flex flex-wrap gap-1">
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
                                  scars={speaker.scars}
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
                                    {formatDate(e.month, e.year)} · {e.location}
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
                <div className="flex flex-col divide-y divide-[#262632] border border-[#262632] bg-[#111115]">
                  {state.newsWire.map((nw) => (
                    <article key={nw.id} className="p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <span className={nw.scope === 'local' ? 'font-semibold text-[#d6a754] uppercase' : 'font-semibold text-[#6fa2d4] uppercase'}>
                          {nw.scope === 'local' ? `${state.city.name} Wire` : 'World News'}
                        </span>
                        <span className="text-[#6c6a76] tabular-nums">{formatDate(nw.month, nw.year)}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#ecebe4]">{nw.headline}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#9896a3]">{nw.detail}</p>
                      <div className="mt-2 text-[10px] font-medium text-[#4fb477]">Active effect: {nw.effectTag}</div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ---------------- TAB: MAP ---------------- */}
        {activeTab === 'map' && (
          <div className="grid h-full w-full grid-cols-1 lg:grid-cols-[1fr_320px]">
            <div className="relative h-full min-h-0">
              <IsoCityCanvas
                tiles={state.tiles}
                districts={state.districts}
                roads={state.roads}
                gangs={state.gangs}
                player={state.player}
                memorials={state.memorials}
                selectedTileId={selectedTileId}
                pendingAmbush={state.pendingAmbush}
                settings={state.settings}
                timeOfDay={state.city.timeOfDay}
                policeSweepActive={state.city.policeSweepActive}
                focusRequest={focusRequest}
                onSelectTile={(id) => {
                  setSelectedTileId(id);
                  playSfx('click', state.settings.muted);
                }}
              />

              {state.prison && (
                <button
                  type="button"
                  onClick={() => setActiveTab('self')}
                  className="absolute top-3 left-3 z-20 flex items-center gap-2 border border-[#b23a3a] bg-[#1b1111]/95 px-3 py-2 text-xs font-semibold text-[#ecebe4]"
                >
                  Locked in County ({state.prison.monthsLeft}m) · Open Pod Console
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

              {!state.pendingAmbush && renderTileInspector(true)}
            </div>

            <aside className="hidden h-full flex-col overflow-y-auto border-l border-[#262632] bg-[#111115] lg:flex">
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
            </aside>
          </div>
        )}

        {/* ---------------- TAB: PEOPLE & SLIDE-UP DOSSIER DRAWER ---------------- */}
        {activeTab === 'people' && (
          <div className="relative flex h-full flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5">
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
                          onClick={() => handleMeetAtTile(currentTile)}
                          className="inline-flex h-7 items-center gap-1 border border-[#4fb477]/70 bg-[#132018] px-2 text-[10px] font-medium text-[#4fb477] hover:bg-[#1a2c21]"
                        >
                          <UserPlus className="h-3 w-3" /> Meet Local
                        </button>
                        <button
                          type="button"
                          onClick={handleTriggerEncounter}
                          className="inline-flex h-7 items-center gap-1 border border-[#c8963e]/70 bg-[#211a10] px-2 text-[10px] font-medium text-[#d6a754] hover:bg-[#2a2114]"
                        >
                          <Footprints className="h-3 w-3" /> Walk Block
                        </button>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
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

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredNpcs.map((npc) => {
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
                          scars={npc.scars}
                          bruises={npc.bruises}
                          age={npc.age}
                          inPrison={npc.inPrison}
                          suit={npc.suit}
                          glasses={npc.glasses}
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
                          </p>
                          <p className="mt-0.5 text-[10px] tabular-nums">
                            <span className={npc.bond >= 0 ? 'text-[#4fb477]' : 'text-[#d96363]'}>Bond {npc.bond > 0 ? `+${npc.bond}` : npc.bond}</span>
                            {npc.romance > 0 && <span className="ml-2 text-[#a385e0]">Rom {npc.romance}</span>}
                            {npc.affairWithPlayer && <span className="ml-2 text-[#d96363]">Affair</span>}
                            {npc.cheatedOnPlayer && <span className="ml-2 text-[#e08282]">Cheated</span>}
                            {(npc.suspicion ?? 0) > 0 && <span className="ml-2 text-[#c8963e]">Susp {npc.suspicion}%</span>}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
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
                          scars={selectedNpc.scars}
                          bruises={selectedNpc.bruises}
                          age={selectedNpc.age}
                          inPrison={selectedNpc.inPrison}
                          suit={selectedNpc.suit}
                          glasses={selectedNpc.glasses}
                          dead={!selectedNpc.alive}
                          size={64}
                          seed={selectedNpc.id}
                        />
                        <div>
                          <h3 className="text-sm font-semibold text-[#ecebe4]">{formatPersonName(selectedNpc)}</h3>
                          <p className="text-[11px] text-[#9896a3]">
                            {selectedNpc.role} · {selectedNpc.gender} ({nPr.subj}/{nPr.obj}) · {selectedNpc.traits.join(', ')} · age {selectedNpc.age}
                          </p>
                          <p className="mt-0.5 text-[10px] text-[#6c6a76]">
                            Grudge: {selectedNpc.grudge} ({selectedNpc.grudgeScore}/100) · HP {selectedNpc.hp}
                            {selectedNpc.inPrison ? ` · County (${selectedNpc.prisonMonths}m left)` : ''}
                            {(selectedNpc.suspicion ?? 0) > 0 ? ` · Suspicion ${selectedNpc.suspicion}%` : ''}
                            {selectedNpc.affairWithPlayer ? ' · Side Affair' : ''}
                            {selectedNpc.cheatedOnPlayer ? ' · Cheated' : ''}
                          </p>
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

                    {nGang && selectedNpc.alive && state.player.gangId !== nGang.id && !state.prison && (
                      <button
                        type="button"
                        onClick={() => handleAttemptJoinGang(nGang.id)}
                        className="mt-2.5 flex h-9 w-full items-center justify-center gap-2 border text-[11px] font-semibold text-[#ecebe4]"
                        style={{ borderColor: nGang.color, backgroundColor: '#16131f' }}
                      >
                        Ask to Vouch / Join {nGang.name} ({INITIATION_LABELS[nGang.initiationType].name})
                      </button>
                    )}

                    {(state.prison || selectedNpc.inPrison || selectedNpc.age < 18) && (
                      <div className="mt-2.5 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-[10px] text-[#9896a3]">
                        {state.prison
                          ? state.prison.solitaryMonths > 0
                            ? 'Solitary lockdown — letters & status changes only.'
                            : 'Locked in County — phone calls, letters, and commissary requests only.'
                          : selectedNpc.inPrison
                            ? `${selectedNpc.name} is inside County — visits, mail, books, bail, and breakout options.`
                            : selectedNpc.age < 6
                              ? 'Young child — family care actions only.'
                              : 'Minor — limited age-appropriate actions only.'}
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
          <div className="h-full overflow-y-auto px-3 py-4 sm:px-5">
            <div className="mx-auto w-full max-w-5xl space-y-4">
              {state.prison ? (
                <PrisonConsole state={state} onAction={handlePrisonAction} headingFont={headingFont} />
              ) : (
                <>
                  {/* 7-way Segmented Sub-Nav */}
                  <div className="flex overflow-x-auto border border-[#262632] bg-[#0a0a0c]">
                    {(['profile', 'gang', 'life', 'body', 'actions', 'armory', 'assets'] as const).map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => setSelfSubTab(sub)}
                        className={`h-9 min-w-[68px] flex-1 shrink-0 border-r last:border-r-0 border-[#262632] px-2 text-[11px] font-medium capitalize sm:text-xs ${
                          selfSubTab === sub ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'
                        }`}
                      >
                        {sub === 'gang' && state.player.gangId ? 'Gang *' : sub}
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
                            scars={state.player.scars}
                            bruises={state.player.bruises}
                            age={state.player.ageYears}
                            suit={Boolean(playerJob?.suit)}
                            glasses={state.player.glasses || Boolean(playerJob?.glasses)}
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
                          <button
                            type="button"
                            onClick={() => handleBankTransfer('deposit', 100)}
                            className="flex h-9 items-center justify-center gap-1 border border-[#4a7ba7] bg-[#131e28] text-[#ecebe4]"
                          >
                            <Landmark className="h-3.5 w-3.5" /> Deposit $100
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBankTransfer('withdraw', 100)}
                            className="h-9 border border-[#262632] bg-[#18181f] text-[#ecebe4]"
                          >
                            Withdraw $100
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (state.player.cash < 15) return setToast('Need $15.');
                              playSfx('coin', state.settings.muted);
                              setState((p) => ({ ...p, player: { ...p.player, cash: p.player.cash - 15, food: clamp(p.player.food + 35, 0, 100), hp: clamp(p.player.hp + 6, 0, p.player.maxHp) } }));
                              setToast('+35 food');
                            }}
                            className="h-9 border border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]"
                          >
                            Grab Food ($15)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const fee = getKarmaPrice(40, state.player.karma ?? 0, 'clean');
                              if (state.player.cash < fee) return setToast(`Need $${fee}.`);
                              playSfx('click', state.settings.muted);
                              setState((p) => ({ ...p, player: { ...p.player, cash: p.player.cash - fee, hp: clamp(p.player.hp + 30, 0, p.player.maxHp), bruises: 0 } }));
                              setToast(`Clinic patch up (+30 HP)`);
                            }}
                            className="flex h-9 items-center justify-center gap-1 border border-[#262632] bg-[#18181f] text-[#ecebe4]"
                          >
                            <Activity className="h-3.5 w-3.5" /> Clinic (${getKarmaPrice(40, state.player.karma ?? 0, 'clean')})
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
                                <div className="grid grid-cols-4 gap-1">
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
                              <div className="grid grid-cols-4 gap-1">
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
                          </div>
                          {state.player.gender === 'man' && (
                            <div className="mt-2 grid grid-cols-5 gap-1">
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
                            <div className="grid grid-cols-6 gap-1">
                              {HAIR_COLORS.map((hc) => (
                                <button
                                  key={hc.id}
                                  type="button"
                                  title={`${hc.label} ($35)`}
                                  onClick={() => handleDyeHair(hc.hex, hc.dyed)}
                                  style={{ backgroundColor: hc.hex }}
                                  className={`h-6 border ${state.player.hairColor === hc.hex ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]' : 'border-[#262632] opacity-85 hover:opacity-100'}`}
                                />
                              ))}
                            </div>
                          </div>
                        </section>

                        <section className="border border-[#262632] bg-[#111115] p-4">
                          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                            <Briefcase className="h-4 w-4 text-[#4fb477]" /> Legit Career Lane
                          </h3>
                          <div className="mt-2 grid max-h-60 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                            {JOBS.map((j) => {
                              const active = state.player.jobId === j.id;
                              const check = checkJobEligibility(state, j);
                              const qualified = check.ok;
                              return (
                                <button
                                  key={j.id}
                                  type="button"
                                  onClick={() => {
                                    if (!qualified) return setToast(check.reason ?? 'Not qualified yet.');
                                    playSfx('milestone', state.settings.muted);
                                    setState((prev) => ({
                                      ...prev,
                                      player: { ...prev.player, jobId: j.id },
                                      banners: [{ id: uid('bn'), title: 'Hired', detail: `${j.title} (+$${j.pay}/mo)`, tone: 'blue' }, ...prev.banners],
                                    }));
                                  }}
                                  className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-left text-[11px] ${
                                    active
                                      ? 'border-[#4fb477] bg-[#132118] text-[#ecebe4]'
                                      : qualified
                                        ? 'border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d8d4c8]'
                                        : 'border-[#262632] bg-[#0a0a0c] text-[#6c6a76]'
                                  }`}
                                >
                                  <span className="min-w-0 truncate">
                                    {j.title}{' '}
                                    <span className="text-[10px] text-[#6c6a76]">
                                      · {qualified ? `clout ${j.cloutReq}` : check.reason}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-[#4fb477] tabular-nums">+${j.pay}/mo</span>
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
                      onOpenNpc={handleOpenNpc}
                      onJumpToTile={jumpToTile}
                      onSyncRoster={handleSyncRoster}
                    />
                  )}

                  {/* SUB-TAB: LIFE, BILLS, EDUCATION, SKILLS & HEALTH */}
                  {selfSubTab === 'life' && (
                    <SelfLifeTab
                      state={state}
                      onEnroll={handleEnroll}
                      onPracticeSkill={handlePracticeSkill}
                      onLoan={handleLoan}
                      onExpunge={handleExpunge}
                      onTreatCondition={handleTreatCondition}
                    />
                  )}

                  {/* SUB-TAB: BODY, MUSCLES & INJURIES */}
                  {selfSubTab === 'body' && (() => {
                    const b = state.player.body ?? defaultBodyState();
                    const injs = state.player.injuries ?? [];
                    const str = computeStrength(b, injs);
                    const frame = computeBodyFrame(b);
                    const perc = getPerceptionBonus(state.player);
                    const tankLow = state.player.food < 38;
                    return (
                      <div className="space-y-4">
                        <section className="border border-[#262632] bg-[#111115] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
                                <Dumbbell className="h-4 w-4 text-[#4fb477]" /> Ironhouse Body &amp; Hypertrophy
                              </h3>
                              <p className="mt-0.5 text-[11px] text-[#9896a3]">
                                Frame: <span className="text-[#ecebe4] font-medium">{frameLabel(frame)}</span> · Strength{' '}
                                <span className="text-[#4fb477] font-semibold tabular-nums">{str}/100</span> · Intimidate{' '}
                                <span className="text-[#d6a754] tabular-nums">{perc.intimidateBonus >= 0 ? `+${perc.intimidateBonus}` : perc.intimidateBonus}</span>
                              </p>
                              {perc.reactionHint && <p className="mt-1 text-[10px] italic text-[#c8963e]">{perc.reactionHint}</p>}
                            </div>
                            <div className="flex gap-3 text-[11px] tabular-nums">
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
                          {(b.proteinBoost > 0 || b.creatineTurns > 0) && (
                            <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
                              {b.proteinBoost > 0 && <span className="text-[#4fb477]">Protein Active ({b.proteinBoost}m)</span>}
                              {b.creatineTurns > 0 && <span className="text-[#6fa2d4]">Creatine Loaded ({b.creatineTurns}m)</span>}
                            </div>
                          )}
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
                                    <div className="text-[10px] text-[#6c6a76]">{m.exercise}</div>
                                  </div>
                                  <div className="text-right tabular-nums">
                                    <div className="text-xs font-semibold text-[#4fb477]">{val.toFixed(1)}</div>
                                    {pend > 0 && <div className="text-[9px] text-[#d6a754]">+{pend.toFixed(1)} queued</div>}
                                  </div>
                                </div>
                                <div className="h-2 bg-[#0a0a0c] border border-[#262632]/70">
                                  <div className="h-full bg-[#4fb477]" style={{ width: `${Math.min(100, val)}%` }} />
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleTrainMuscle(m.id, 'form')}
                                    className="h-7 border border-[#262632] bg-[#0a0a0c] text-[10px] text-[#ecebe4] hover:border-[#4fb477]"
                                  >
                                    Form $10
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTrainMuscle(m.id, 'heavy')}
                                    className="h-7 border border-[#c8963e]/70 bg-[#1e1810] text-[10px] text-[#d6a754] hover:border-[#d6a754]"
                                  >
                                    Heavy $15
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTrainMuscle(m.id, 'ego')}
                                    className="h-7 border border-[#b23a3a]/70 bg-[#241313] text-[10px] text-[#e08282] hover:border-[#d96363]"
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
                              <button type="button" onClick={() => handleBodyAction('protein')} className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477]">
                                <div className="text-xs font-semibold text-[#ecebe4]">Protein Shake ($18)</div>
                                <div className="text-[10px] text-[#9896a3]">+22 food · 2m gain boost</div>
                              </button>
                              <button type="button" onClick={() => handleBodyAction('creatine')} className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#6fa2d4]">
                                <div className="text-xs font-semibold text-[#ecebe4]">Creatine ($35)</div>
                                <div className="text-[10px] text-[#9896a3]">+15% hypertrophy (4m)</div>
                              </button>
                              <button type="button" onClick={() => handleBodyAction('meal_prep')} className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477]">
                                <div className="text-xs font-semibold text-[#ecebe4]">Meal Prep ($45)</div>
                                <div className="text-[10px] text-[#9896a3]">+50 food · -12 fatigue</div>
                              </button>
                              <button type="button" onClick={() => handleBodyAction('rest')} className="border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#d8d4c8]">
                                <div className="text-xs font-semibold text-[#ecebe4]">Rest Day (Free)</div>
                                <div className="text-[10px] text-[#9896a3]">-28 fatigue · -14 stress</div>
                              </button>
                            </div>
                          </section>

                          <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <h3 className="text-xs font-semibold text-[#d96363]">Active Injuries ({injs.length})</h3>
                              {injs.length > 0 && (
                                <div className="flex gap-1.5">
                                  <button type="button" onClick={() => handleBodyAction('rehab_clinic')} className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]">
                                    Clinic $85
                                  </button>
                                  <button type="button" onClick={() => handleBodyAction('rehab_pt')} className="h-7 border border-[#4fb477] bg-[#132018] px-2 text-[10px] text-[#4fb477]">
                                    Full PT $140
                                  </button>
                                </div>
                              )}
                            </div>
                            {injs.length === 0 ? (
                              <p className="text-[11px] text-[#6c6a76]">No active injuries. Don&apos;t ego lift on high fatigue.</p>
                            ) : (
                              <div className="space-y-1.5">
                                {injs.map((inj) => (
                                  <div key={inj.id} className="flex items-center justify-between border border-[#5a2828] bg-[#1a1111] px-2.5 py-2 text-[11px]">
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
                                ))}
                              </div>
                            )}
                          </section>
                        </div>
                      </div>
                    );
                  })()}

                  {/* SUB-TAB 2: BITLIFE-STYLE ACTIONS, HUSTLES, CRIME & GAMBLING */}
                  {selfSubTab === 'actions' && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-[#ecebe4]">Mind, Health &amp; Heat Relief</h3>
                          {(state.player.karma ?? 0) >= 25 && (
                            <span className="text-[10px] text-[#4fb477]">Good Karma: -20% Medical/Legal</span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {(
                            [
                              ['meditate', 'Meditate (Free)', '-22 stress · -4 heat · +karma'],
                              ['doctor', `Doctor ($${getKarmaPrice(65, state.player.karma ?? 0, 'clean')})`, 'Full HP · treats sickness & -1m injury'],
                              ['therapy', `Therapy ($${getKarmaPrice(80, state.player.karma ?? 0, 'clean')})`, 'Reset stress to 0 · treats mind'],
                              ['gym', 'Ironhouse Gym ($20)', '+3 maxHP · -12 stress'],
                              ['club', 'Night Out ($40)', '-24 stress · +6 clout'],
                              ['lay_low_clean', 'Lay Low Indoors ($35)', '-16 heat · -14 stress'],
                              ['bribe_heat', 'Bribe Sergeant ($130)', '-28 heat · clear heat fast'],
                            ] as Array<[LifeActivityId, string, string]>
                          ).map(([id, title, sub]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleLifeActivity(id)}
                              className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477]"
                            >
                              <span className="text-xs font-semibold text-[#ecebe4]">{title}</span>
                              <span className="text-[10px] text-[#9896a3]">{sub}</span>
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={handleTriggerEncounter}
                            className="flex flex-col items-start border border-[#c8963e]/70 bg-[#1e1810] p-2.5 text-left hover:border-[#d6a754]"
                          >
                            <span className="text-xs font-semibold text-[#d6a754]">Walk the Block</span>
                            <span className="text-[10px] text-[#9896a3]">Trigger street encounter</span>
                          </button>
                        </div>
                      </section>

                      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-[#d6a754]">Side Hustles &amp; Street Crime</h3>
                          {(state.player.karma ?? 0) <= -25 && (
                            <span className="text-[10px] text-[#d96363]">Dark Karma: -15% Plug Guns</span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {(
                            [
                              ['delivery', 'Delivery Run', activeVehicle ? '+$95+ (car)' : '+$55 courier', true],
                              ['mixtape', 'Sell Mixtape', 'Music skill · cash + 9 clout', true],
                              ['street_race', 'Underground Race ($40)', activeVehicle ? 'Win $160+ · -10% car' : 'Requires active non-impounded car', Boolean(activeVehicle)],
                              ['crypto_flip', 'Crypto Flip ($60)', 'Tech & Biz · volatile swing', state.player.cash >= 60],
                              ['card_skimming', 'Clone ATM Cards', 'Tech skill · +$95+ · +14 heat', true],
                              ['front_skim', 'Skim Front Books', state.properties.some((pr) => pr.isFront) || (state.player.skills?.business ?? 0) >= 25 ? '+$120+ · Business/Front' : 'Need Business Front or Biz 25+', state.properties.some((pr) => pr.isFront) || (state.player.skills?.business ?? 0) >= 25],
                              ['pickpocket', 'Pickpocket', 'Low risk · +8 heat', true],
                              ['shoplift', 'Shoplift Merch', 'Quick flip · +6 heat', true],
                              ['porch_pirate', 'Porch Pirate', 'Suburbs parcels', true],
                              ['drug_corner', 'Trap Corner', '$95+ · +Street Smarts', true],
                              ['extortion', 'Shake Down Store', Boolean(carryWeapon || state.player.gangId || getPerceptionBonus(state.player).intimidateBonus >= 10) ? '$120+ · +18 heat' : 'Need weapon/crew/muscle', Boolean(carryWeapon || state.player.gangId || getPerceptionBonus(state.player).intimidateBonus >= 10)],
                              ['burglary', 'Burglary', 'Tech & weapon help haul', true],
                              ['boost_car', 'Boost a Whip', 'Tech helps · high heat', true],
                              ['armored_heist', 'Armored Van Score', carryWeapon && carryWeapon.maxAmmo > 0 && (state.player.streetRankIndex >= 2 || state.player.clout >= 75 || (state.player.skills?.street ?? 0) >= 35) ? '$460–$850 · extreme heat' : 'Need gun + R2/75 clout', Boolean(carryWeapon && carryWeapon.maxAmmo > 0 && (state.player.streetRankIndex >= 2 || state.player.clout >= 75 || (state.player.skills?.street ?? 0) >= 35))],
                            ] as Array<[LifeActivityId, string, string, boolean]>
                          ).map(([id, title, sub, avail]) => (
                            <button
                              key={id}
                              type="button"
                              disabled={!avail}
                              onClick={() => handleLifeActivity(id)}
                              className={`flex flex-col items-start border p-2.5 text-left disabled:opacity-40 ${
                                id === 'delivery' || id === 'mixtape' || id === 'street_race' || id === 'crypto_flip'
                                  ? 'border-[#262632] bg-[#0a0a0c] hover:border-[#4fb477]'
                                  : 'border-[#5a2828] bg-[#1a1111] hover:border-[#b23a3a]'
                              }`}
                            >
                              <span className="text-xs font-semibold text-[#ecebe4]">{title}</span>
                              <span className="text-[10px] text-[#9896a3]">{sub}</span>
                            </button>
                          ))}
                        </div>
                      </section>

                      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5 md:col-span-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold text-[#ecebe4]">Gambling</h3>
                          <div className="flex items-center gap-1">
                            {[25, 50, 100].map((amt) => (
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
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <button
                            type="button"
                            onClick={() => handleGambling('dice', wager)}
                            className="border border-[#262632] bg-[#18181f] p-3 text-left hover:border-[#d6a754]"
                          >
                            <div className="text-xs font-semibold text-[#ecebe4]">Street Dice (${wager})</div>
                            <div className="text-[10px] text-[#9896a3]">Roll 7 or 11 for 2× payout</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleGambling('blackjack', wager)}
                            className="border border-[#262632] bg-[#18181f] p-3 text-left hover:border-[#d6a754]"
                          >
                            <div className="text-xs font-semibold text-[#ecebe4]">Blackjack (${wager})</div>
                            <div className="text-[10px] text-[#9896a3]">Beat the back-room dealer (2×)</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleGambling('lottery', 10)}
                            className="border border-[#262632] bg-[#18181f] p-3 text-left hover:border-[#4fb477]"
                          >
                            <div className="text-xs font-semibold text-[#ecebe4]">Corner Lottery ($10)</div>
                            <div className="text-[10px] text-[#9896a3]">Low odds · 25× jackpot ($250)</div>
                          </button>
                        </div>
                      </section>
                    </div>
                  )}

                  {/* SUB-TAB 3: ARMORY (CARRY VS HOME STASH + PAWN + PLUG) */}
                  {selfSubTab === 'armory' && (
                    <div className="space-y-4">
                      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold text-[#ecebe4]">Active Carry Slot vs Home Stash</h3>
                          <span className="text-[10px] text-[#d96363]">
                            {carryWeapon?.illegal ? 'Warning: illegal item in Carry — seized on police sweep!' : 'Carry slot clean'}
                          </span>
                        </div>
                        {state.player.weapons.length === 0 ? (
                          <p className="text-xs text-[#9896a3]">No weapons owned yet. Browse Goldline Pawn or the Back-Alley Plug below.</p>
                        ) : (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {state.player.weapons.map((w) => {
                              const carried = state.player.carryWeaponId === w.id;
                              const dur = w.durability ?? 100;
                              const repFee = getKarmaPrice(Math.max(15, Math.round((100 - dur) * 0.45)), state.player.karma ?? 0, 'clean');
                              return (
                                <div key={w.id} className={`border p-3 text-xs ${carried ? 'border-[#d6a754] bg-[#1d1810]' : 'border-[#262632] bg-[#0a0a0c]'}`}>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-[#ecebe4]">{w.name}</span>
                                    <span className="text-[10px] uppercase text-[#d6a754]">{carried ? 'CARRY' : 'STASH'}</span>
                                  </div>
                                  <p className="mt-0.5 text-[10px] text-[#9896a3] tabular-nums">
                                    DMG {w.damage} · {w.maxAmmo > 0 ? `Ammo ${w.ammo}/${w.maxAmmo}` : 'Melee'} · Cond{' '}
                                    <span className={dur < 30 ? 'text-[#d96363] font-semibold' : dur < 65 ? 'text-[#c8963e]' : 'text-[#4fb477]'}>
                                      {dur}%{dur < 30 ? ' (Jam risk)' : ''}
                                    </span>
                                  </p>
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setState((p) => setCarryWeapon(p, carried ? null : w.id));
                                        playSfx('metal', state.settings.muted);
                                      }}
                                      className="h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#ecebe4]"
                                    >
                                      {carried ? 'Move to Stash' : 'Equip Carry'}
                                    </button>
                                    {w.maxAmmo > 0 && w.ammo < w.maxAmmo && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const r = reloadWeapon(state, w.id);
                                          setState(r.state);
                                          setToast(r.msg);
                                          playSfx(r.ok ? 'reload' : 'click', state.settings.muted);
                                        }}
                                        className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]"
                                      >
                                        Reload (${w.ammoCost})
                                      </button>
                                    )}
                                    {dur < 100 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const r = repairWeapon(state, w.id);
                                          setState(r.state);
                                          setToast(r.msg);
                                          playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                                        }}
                                        className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d6a754]"
                                      >
                                        Repair (${repFee})
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setState((p) => sellWeapon(p, w.id));
                                        playSfx('coin', state.settings.muted);
                                      }}
                                      className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]"
                                    >
                                      Sell (${Math.max(10, Math.round(w.resale * clamp(dur / 100, 0.35, 1)))})
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {(['pawn', 'plug'] as const).map((src) => (
                          <section key={src} className="border border-[#262632] bg-[#111115] p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className={`text-xs font-semibold ${src === 'plug' ? 'text-[#d96363]' : 'text-[#d6a754]'}`}>
                                {src === 'plug' ? 'Back-Alley Plug (Illegal Firearms)' : 'Goldline Pawn Shop (Counter Melee)'}
                              </h3>
                              {src === 'plug' && (state.player.karma ?? 0) <= -25 && (
                                <span className="text-[10px] text-[#4fb477]">-15% Rep</span>
                              )}
                            </div>
                            <div className="space-y-1.5">
                              {WEAPON_CATALOG.filter((w) => w.source === src).map((def) => {
                                const price = getKarmaPrice(def.price, state.player.karma ?? 0, src === 'plug' ? 'plug' : 'clean');
                                return (
                                  <div key={def.id} className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2.5 text-xs">
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[#ecebe4]">{def.name}</div>
                                      <div className="text-[10px] text-[#9896a3] truncate">
                                        DMG {def.damage}{def.maxAmmo > 0 ? ` · ${def.maxAmmo}rd` : ''} · {def.blurb}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const r = buyWeapon(state, def.id);
                                        setState(r.state);
                                        setToast(r.msg);
                                        playSfx(r.ok ? 'metal' : 'click', state.settings.muted);
                                      }}
                                      className="h-8 shrink-0 border border-[#d8d4c8] bg-[#18181f] px-2.5 text-[11px] font-semibold text-[#ecebe4] tabular-nums"
                                    >
                                      ${price}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB 4: ASSETS (VEHICLES, PROPERTIES, BANK SUMMARY) */}
                  {selfSubTab === 'assets' && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <section className="border border-[#262632] bg-[#111115] p-4 space-y-2.5">
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
                          <Car className="h-4 w-4 text-[#6fa2d4]" /> Owned Vehicles
                        </h3>
                        {state.player.vehicles.length === 0 ? (
                          <p className="text-xs text-[#9896a3]">No whips parked yet. Buy one from Main St Auto below.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {state.player.vehicles.map((v) => {
                              const active = state.player.activeVehicleId === v.id && !v.impounded;
                              const cond = v.condition ?? 100;
                              const tune = v.tuneLevel ?? 0;
                              const repCost = Math.max(25, Math.round((100 - cond) * 0.95));
                              return (
                                <div key={v.id} className={`flex flex-wrap items-center justify-between gap-2 border p-2.5 text-xs ${v.impounded ? 'border-[#b23a3a] bg-[#1b1111]' : active ? 'border-[#6fa2d4] bg-[#141d26]' : 'border-[#262632] bg-[#0a0a0c]'}`}>
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ecebe4]">
                                      <span>{v.name}</span>
                                      {tune > 0 && <span className="text-[10px] text-[#d6a754]">[Stage {tune}]</span>}
                                      {v.impounded && <span className="text-[10px] font-semibold text-[#d96363]">[IMPOUNDED]</span>}
                                    </div>
                                    <div className="text-[10px] text-[#9896a3] tabular-nums">
                                      +{v.escapeBonus}% escape · +{v.cloutBonus} clout · Cond{' '}
                                      <span className={cond <= 20 ? 'text-[#d96363] font-semibold' : cond < 45 ? 'text-[#d96363]' : 'text-[#4fb477]'}>
                                        {cond}%{cond <= 20 && !v.impounded ? ' (Crash risk!)' : ''}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {v.impounded ? (
                                      <button
                                        type="button"
                                        onClick={() => handleReclaimImpound(v.id)}
                                        className="h-7 border border-[#d96363] bg-[#2a1515] px-2 text-[10px] font-semibold text-[#ecebe4]"
                                      >
                                        Reclaim $240
                                      </button>
                                    ) : (
                                      <>
                                        {!active && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setState((p) => ({
                                                ...p,
                                                player: { ...p.player, activeVehicleId: v.id, hasCar: true },
                                              }))
                                            }
                                            className="h-7 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#ecebe4]"
                                          >
                                            Drive
                                          </button>
                                        )}
                                        {cond < 100 && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const r = repairVehicle(state, v.id);
                                              setState(r.state);
                                              setToast(r.msg);
                                              playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                                            }}
                                            className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d6a754]"
                                          >
                                            Fix ${repCost}
                                          </button>
                                        )}
                                        {tune < 2 && (
                                          <button
                                            type="button"
                                            onClick={() => handleTuneVehicle(v.id)}
                                            className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]"
                                          >
                                            Tune S{tune + 1} ($220)
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setState((p) => sellVehicle(p, v.id));
                                            playSfx('coin', state.settings.muted);
                                          }}
                                          className="h-7 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]"
                                        >
                                          Sell ${Math.max(50, Math.round(v.value * clamp(cond / 100, 0.4, 1)))}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="border-t border-[#262632] pt-3 space-y-1.5">
                          <div className="text-[11px] font-semibold text-[#d8d4c8]">Main St Auto Lot</div>
                          {VEHICLE_CATALOG.map((def) => (
                            <div key={def.id} className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] p-2 text-xs">
                              <div className="min-w-0">
                                <div className="font-semibold text-[#ecebe4]">{def.name}</div>
                                <div className="text-[10px] text-[#9896a3] truncate">{def.blurb}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const r = buyVehicle(state, def.id);
                                  setState(r.state);
                                  setToast(r.msg);
                                  playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                                }}
                                className="h-8 shrink-0 border border-[#6fa2d4] bg-[#141d26] px-2.5 text-[11px] text-[#ecebe4] tabular-nums"
                              >
                                ${def.price}
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>

                      <div className="flex flex-col gap-4">
                        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold text-[#ecebe4]">Bank &amp; Cash Summary</h3>
                            <span className="text-[10px] text-[#6fa2d4] tabular-nums">
                              APY {state.city.bankApyPct}%/mo
                              {state.properties.some((pr) => pr.isFront) && ' · Clean Fronts Active'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                            <div className="border border-[#262632] bg-[#0a0a0c] p-2.5">
                              <div className="text-[10px] text-[#9896a3]">Street Cash</div>
                              <div className="font-semibold text-[#4fb477]">${state.player.cash}</div>
                            </div>
                            <div className="border border-[#262632] bg-[#0a0a0c] p-2.5">
                              <div className="text-[10px] text-[#9896a3]">First Civic Bank</div>
                              <div className="font-semibold text-[#6fa2d4]">${state.player.bank}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleLaunderCash(150)}
                            className="h-8 w-full border border-[#4a7ba7] bg-[#141d26] text-[10px] font-medium text-[#ecebe4]"
                          >
                            Launder $150 Street Cash (Laundromat / Business Front)
                          </button>
                        </section>

                        <section className="border border-[#262632] bg-[#111115] p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold text-[#ecebe4]">Properties &amp; Business Fronts</h3>
                            <span className="text-xs text-[#4fb477] tabular-nums">+${totalMonthlyRent}/mo</span>
                          </div>
                          {state.properties.length === 0 ? (
                            <p className="text-xs text-[#9896a3]">Buy affordable blocks on the Map tab to build passive income.</p>
                          ) : (
                            <div className="divide-y divide-[#262632]">
                              {state.properties.map((pr) => {
                                const tile = state.tiles.find((t) => t.id === pr.tileId);
                                return (
                                  <div key={pr.tileId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                                    <span className="text-[#ecebe4]">
                                      {pr.label} <span className="text-[10px] text-[#c8963e]">L{pr.upgradeLevel}</span>
                                      {pr.isFront && <span className="ml-1.5 text-[10px] text-[#6fa2d4]">[Front]</span>}
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {!pr.isFront && (
                                        <button type="button" onClick={() => handleToggleFront(pr.tileId)} className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4]">
                                          Front $180
                                        </button>
                                      )}
                                      {tile && !tile.isHome && (
                                        <button type="button" onClick={() => handleMoveHome(tile)} className="h-7 border border-[#4fb477] bg-[#132118] px-2 text-[10px] text-[#ecebe4]">
                                          Move Home
                                        </button>
                                      )}
                                      {pr.upgradeLevel < 3 && (
                                        <button type="button" onClick={() => handleUpgradeProperty(pr.tileId)} className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d8d4c8]">
                                          +L{pr.upgradeLevel + 1} (${(pr.upgradeLevel + 1) * 180})
                                        </button>
                                      )}
                                      <button type="button" onClick={() => handleSellProperty(pr.tileId)} className="h-7 border border-[#5a2828] bg-[#1a1111] px-2 text-[10px] text-[#e08282]">
                                        Sell
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </section>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ---------------- TAB: CITY ---------------- */}
        {activeTab === 'city' && (
          <div className="h-full overflow-y-auto px-3 py-4 sm:px-5">
            <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 md:grid-cols-2">
              <section className="border border-[#262632] bg-[#111115] p-4">
                <div className="flex items-center justify-between border-b border-[#262632] pb-2">
                  <h2 className="text-sm font-semibold text-[#ecebe4]">{state.city.name} Crews</h2>
                  <span className="text-[10px] text-[#6c6a76] tabular-nums">
                    Heat {state.city.heatLevel} · {state.city.policeSweepActive ? 'Sweep Active' : 'Calm'}
                  </span>
                </div>
                {state.city.activeModifierLabel && (
                  <p className="mt-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-[10px] text-[#6fa2d4]">
                    {state.city.activeModifierLabel}
                  </p>
                )}
                <div className="mt-2 divide-y divide-[#262632]">
                  {state.gangs.map((g) => {
                    const turf = state.tiles.filter((t) => t.gangId === g.id).length;
                    const activeCrew = state.npcs.filter((n) => n.alive && n.gangId === g.id).length;
                    const wars = state.gangs
                      .filter((o) => o.id !== g.id && g.treaties?.[o.id]?.status === 'war')
                      .map((o) => o.tag);
                    const truces = state.gangs
                      .filter((o) => o.id !== g.id && g.treaties?.[o.id]?.status === 'ceasefire')
                      .map((o) => o.tag);
                    return (
                      <div key={g.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex flex-wrap items-center gap-1.5 font-semibold text-[#ecebe4]">
                            <span className="h-2.5 w-2.5" style={{ backgroundColor: g.color }} />
                            {g.name} <span className="text-[10px] font-normal text-[#6c6a76]">[{g.tag}]</span>
                            {g.cavalryActive && (
                              <span className="border border-[#b23a3a] bg-[#211313] px-1 text-[9px] text-[#f0a3a3]">CAVALRY</span>
                            )}
                          </span>
                          <span className="text-[10px] text-[#9896a3] tabular-nums">
                            {turf} blk · {activeCrew} mbr · str {g.strength} · ${g.treasury ?? 0}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-[#9896a3]">
                          Lead: {g.leaderName} · {INITIATION_LABELS[g.initiationType].name} · {g.lastMove}
                        </p>
                        {(wars.length > 0 || truces.length > 0) && (
                          <div className="mt-1 flex flex-wrap gap-2 text-[9px]">
                            {wars.length > 0 && <span className="text-[#d96363]">War: {wars.join(', ')}</span>}
                            {truces.length > 0 && <span className="text-[#4fb477]">Cease-Fire: {truces.join(', ')}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <div className="flex flex-col gap-4">
                <section className="border border-[#262632] bg-[#111115] p-4">
                  <div className="flex items-center justify-between border-b border-[#262632] pb-2">
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#ecebe4]">
                      <Building2 className="h-4 w-4 text-[#4fb477]" /> Properties &amp; Fronts
                    </h2>
                    <span className="text-xs font-semibold text-[#4fb477] tabular-nums">+${totalMonthlyRent}/mo</span>
                  </div>
                  {state.properties.length === 0 ? (
                    <p className="mt-3 text-xs text-[#9896a3]">Buy affordable blocks on the Map tab to build passive income and upgrade facades.</p>
                  ) : (
                    <div className="mt-2 divide-y divide-[#262632]">
                      {state.properties.map((pr) => {
                        const [c, r] = pr.tileId.split(',').map(Number);
                        return (
                          <div key={pr.tileId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                            <button type="button" onClick={() => jumpToTile(c, r)} className="flex items-center gap-1.5 text-left text-[#ecebe4] hover:text-[#4fb477]">
                              <Crosshair className="h-3 w-3 text-[#6c6a76]" />
                              {pr.label} <span className="text-[10px] text-[#c8963e]">L{pr.upgradeLevel}</span>
                              {pr.isFront && <span className="text-[10px] text-[#6fa2d4]">[Front]</span>}
                            </button>
                            <div className="flex gap-1.5">
                              {!pr.isFront && (
                                <button
                                  type="button"
                                  disabled={Boolean(state.prison)}
                                  onClick={() => handleToggleFront(pr.tileId)}
                                  className="h-7 border border-[#4a7ba7] bg-[#141d26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
                                >
                                  Front $180
                                </button>
                              )}
                              {pr.upgradeLevel < 3 && (
                                <button
                                  type="button"
                                  disabled={Boolean(state.prison)}
                                  onClick={() => handleUpgradeProperty(pr.tileId)}
                                  className="h-7 border border-[#c8963e] bg-[#211a10] px-2 text-[10px] text-[#d8d4c8] tabular-nums disabled:opacity-40"
                                >
                                  +L{pr.upgradeLevel + 1} (${(pr.upgradeLevel + 1) * 180})
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="border border-[#262632] bg-[#111115] p-4">
                  <div className="flex items-center justify-between border-b border-[#262632] pb-2">
                    <h2 className="text-sm font-semibold text-[#ecebe4]">City Districts ({state.districts.length})</h2>
                    <span className="text-[10px] text-[#6c6a76] tabular-nums">
                      Seed #{state.city.seed} · {state.city.geographyType ? `${state.city.geographyType} · ` : ''}{state.city.gridSize ?? 24}×{state.city.gridSize ?? 24}
                    </span>
                  </div>
                  <div className="mt-2 divide-y divide-[#262632]">
                    {state.districts.map((d) => {
                      const domGang = d.dominantGangId ? state.gangs.find((g) => g.id === d.dominantGangId) : null;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => jumpToTile(d.seedCol, d.seedRow)}
                          className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:bg-[#18181f]/60"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#ecebe4]">{d.name}</div>
                            <div className="text-[10px] text-[#9896a3] tabular-nums">
                              {ZONE_META[d.zoneType].label} · {d.tileCount} tiles · heat {d.avgHeat}
                            </div>
                          </div>
                          {domGang ? (
                            <span className="shrink-0 text-[10px] font-semibold" style={{ color: domGang.color }}>
                              {domGang.tag}
                            </span>
                          ) : (
                            <span className="shrink-0 text-[10px] text-[#6c6a76]">Neutral</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="border border-[#262632] bg-[#111115] p-4 space-y-3">
                  {(() => {
                    const summary = getGangPoliticsSummary(state);
                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
                          <h2 className="text-sm font-semibold text-[#ecebe4]">
                            Street Politics &amp; Lineages ({summary.totalActive})
                          </h2>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                navigator.clipboard?.writeText(exportGangPoliticsJson(state));
                                setToast('Copied gang politics JSON!');
                              } catch {
                                setToast('Ready via exportGangPoliticsJson().');
                              }
                            }}
                            className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]"
                          >
                            Copy JSON
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[10px] tabular-nums sm:grid-cols-5">
                          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                            <div className="text-[#6c6a76]">Umbrellas</div>
                            <div className="font-semibold text-[#ecebe4]">{summary.umbrellas}</div>
                          </div>
                          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                            <div className="text-[#6c6a76]">Sets</div>
                            <div className="font-semibold text-[#a385e0]">{summary.sets}</div>
                          </div>
                          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                            <div className="text-[#6c6a76]">Blood Wars</div>
                            <div className="font-semibold text-[#d96363]">{summary.bloodWars.length}</div>
                          </div>
                          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                            <div className="text-[#6c6a76]">Active Beefs</div>
                            <div className="font-semibold text-[#c8963e]">{summary.activeBeefs.length}</div>
                          </div>
                          <div className="border border-[#262632] bg-[#0a0a0c] p-2">
                            <div className="text-[#6c6a76]">Alliances</div>
                            <div className="font-semibold text-[#6fa2d4]">{summary.alliances.length}</div>
                          </div>
                        </div>
                        <div className="divide-y divide-[#262632]">
                          {summary.colorLineages.map((l) => (
                            <div key={l.id} className={`flex items-center justify-between gap-2 py-1.5 text-[11px] ${l.parentGangId ? 'pl-4' : ''}`}>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="inline-flex h-3 w-3 shrink-0 overflow-hidden border border-[#0a0a0c]">
                                  <span className="h-full w-2/3" style={{ backgroundColor: l.palette.primary }} />
                                  <span className="h-full w-1/3" style={{ backgroundColor: l.palette.accent }} />
                                </span>
                                <span className="truncate font-semibold text-[#ecebe4]">{l.name}</span>
                                <span className="text-[10px] text-[#6c6a76]">[{l.tag}]</span>
                                {l.kind === 'set' && (
                                  <span className={`text-[9px] uppercase ${l.betrayedParent ? 'text-[#d96363]' : 'text-[#9896a3]'}`}>
                                    {l.betrayedParent ? 'betrayed' : 'set'}
                                  </span>
                                )}
                              </div>
                              <span className="shrink-0 text-[10px] text-[#9896a3] tabular-nums">{l.turfCount} blks</span>
                            </div>
                          ))}
                        </div>
                        {summary.eventsLog.length > 0 && (
                          <div className="border-t border-[#262632] pt-2 space-y-1">
                            <div className="text-[10px] uppercase text-[#6c6a76]">Recent Politics Log</div>
                            {summary.eventsLog.slice(0, 5).map((ev) => (
                              <div key={ev.id} className="text-[11px] text-[#9896a3]">
                                <span className="text-[#ecebe4] font-medium">{ev.title}</span> · T{ev.turn}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </section>

                <section className="border border-[#262632] bg-[#111115] p-4">
                  <h2 className="flex items-center gap-1.5 border-b border-[#262632] pb-2 text-sm font-semibold text-[#ecebe4]">
                    <Skull className="h-4 w-4 text-[#c8963e]" /> Graveyard / Memorial Wall
                  </h2>
                  {state.graveyard.length === 0 ? (
                    <p className="mt-3 text-xs text-[#9896a3]">No fallen legends yet. Past runs paint glowing murals right on the city walls.</p>
                  ) : (
                    <div className="mt-2 divide-y divide-[#262632]">
                      {state.graveyard.map((g) => (
                        <div key={g.id} className="flex items-center gap-3 py-2 text-xs">
                          <PixelPortrait skinTone={g.skinTone} gender={g.gender} hairStyle={g.hairStyle} hairColor={g.hairColor} facialHair={g.facialHair} earrings={g.earrings} bandanaColor={g.bandanaColor} dead size={36} seed={g.id} />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[#ecebe4]">{g.name} ({g.yearBorn}–{g.yearDied})</div>
                            <div className="truncate text-[10px] text-[#9896a3]">{g.rank} · Peak ${g.peakCash} · {g.causeOfDeath}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* COURT TRIAL POP-UP MODAL */}
      {state.pendingTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md border border-[#b23a3a] bg-[#111115] p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#d96363]">
              <Gavel className="h-4 w-4" /> County Courthouse · Hearing
            </div>
            <h2 className={`${headingFont} text-2xl leading-tight text-[#ecebe4]`}>{state.pendingTrial.charge}</h2>
            <p className="text-xs text-[#9896a3]">
              Severity: <span className="capitalize text-[#ecebe4]">{state.pendingTrial.severity}</span> · Evidence{' '}
              <span className="text-[#d96363] tabular-nums">{state.pendingTrial.evidence}%</span> · Facing ~{state.pendingTrial.baseMonths}m
            </p>
            {state.pendingTrial.weaponFoundName && (
              <p className="border border-[#b23a3a]/60 bg-[#211313] px-2.5 py-1.5 text-[11px] text-[#f0a3a3]">
                Confiscated from Carry slot: {state.pendingTrial.weaponFoundName}
              </p>
            )}
            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                disabled={state.player.cash + state.player.bank < getKarmaPrice(260, state.player.karma ?? 0, 'clean')}
                onClick={() => {
                  setState((prev) => resolveCourtTrial(prev, 'private_lawyer'));
                  playSfx('gavel', state.settings.muted);
                }}
                className="flex h-11 items-center justify-between border border-[#4a7ba7] bg-[#141d26] px-3 text-xs font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                <span>Private Defense Lawyer</span>
                <span className="text-[#6fa2d4] tabular-nums">${getKarmaPrice(260, state.player.karma ?? 0, 'clean')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setState((prev) => resolveCourtTrial(prev, 'public_defender'));
                  playSfx('gavel', state.settings.muted);
                }}
                className="flex h-11 items-center justify-between border border-[#262632] bg-[#18181f] px-3 text-xs text-[#ecebe4]"
              >
                <span>Public Defender</span>
                <span className="text-[#9896a3]">Free · low odds</span>
              </button>
              <button
                type="button"
                disabled={state.player.cash + state.player.bank < state.pendingTrial.bailAmount}
                onClick={() => {
                  setState((prev) => resolveCourtTrial(prev, 'bail'));
                  playSfx('coin', state.settings.muted);
                }}
                className="flex h-11 items-center justify-between border border-[#2e8b57] bg-[#132118] px-3 text-xs font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                <span>Post Bail &amp; Walk Out</span>
                <span className="text-[#4fb477] tabular-nums">${state.pendingTrial.bailAmount}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setState((prev) => resolveCourtTrial(prev, 'plead_guilty'));
                  playSfx('prison', state.settings.muted);
                }}
                className="flex h-10 items-center justify-between border border-[#5a2828] bg-[#1f1313] px-3 text-xs text-[#e08282]"
              >
                <span>Plead Guilty</span>
                <span className="text-[10px]">Shorter sentence</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CHOICE EVENT FULL POP-UP MODAL */}
      {state.pendingEvent && !state.pendingTrial && (!state.prison || state.pendingEvent.templateId.startsWith('auto_prison_')) && state.settings.eventPopupMode === 'full' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg border border-[#d8d4c8] bg-[#111115] p-5">
            <div className="flex items-start gap-3">
              {state.pendingEvent.speakerNpcId && (() => {
                const sp = state.npcs.find((n) => n.id === state.pendingEvent?.speakerNpcId);
                return sp ? (
                  <PixelPortrait
                    skinTone={sp.skinTone}
                    gender={sp.gender}
                    hairStyle={sp.hairStyle}
                    hairColor={sp.hairColor}
                    facialHair={sp.facialHair}
                    earrings={sp.earrings}
                    goldChain={sp.goldChain}
                    bandanaColor={sp.gangId ? state.gangs.find((g) => g.id === sp.gangId)?.color ?? null : null}
                    size={56}
                    seed={sp.id}
                  />
                ) : null;
              })()}
              <div>
                <p className="text-[10px] text-[#c8963e]">{state.pendingEvent.location}</p>
                <h2 className={`${headingFont} text-2xl leading-tight text-[#ecebe4]`}>{state.pendingEvent.title}</h2>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#9896a3]">
              <TypewriterText text={state.pendingEvent.body} speed={state.settings.textSpeed} />
            </p>
            {state.pendingEvent.quote && (
              <p className="mt-2 border-y border-[#262632] py-2 text-xs italic text-[#d8d4c8]">
                “{state.pendingEvent.quote}”
              </p>
            )}
            <div className="mt-4 flex flex-col gap-2">
              {state.pendingEvent.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => resolveEventChoice(c.id)}
                  className="flex min-h-[46px] items-center justify-between gap-2 border border-[#262632] bg-[#18181f] px-3 py-2 text-left hover:border-[#d8d4c8]"
                >
                  <span className="text-xs font-semibold text-[#ecebe4]">{c.label}</span>
                  <span className={`text-[10px] ${c.risk === 'high' ? 'text-[#d96363]' : c.risk === 'med' ? 'text-[#c8963e]' : 'text-[#4fb477]'}`}>
                    {c.preview}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PROCEDURAL STREET ENCOUNTER MODAL */}
      {state.pendingEncounter && !state.pendingTrial && !state.pendingAmbush && !state.prison && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg border border-[#c8963e] bg-[#111115] p-5">
            <div className="flex items-start gap-3">
              <PixelPortrait
                skinTone={state.pendingEncounter.speakerSkin}
                gender={state.pendingEncounter.speakerGender}
                hairStyle={state.pendingEncounter.speakerHair}
                hairColor={state.pendingEncounter.speakerHairColor}
                bandanaColor={state.pendingEncounter.speakerBandana ?? null}
                size={60}
                seed={state.pendingEncounter.id}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider text-[#c8963e]">{state.pendingEncounter.location}</p>
                <h2 className={`${headingFont} text-2xl leading-tight text-[#ecebe4]`}>{state.pendingEncounter.title}</h2>
                <p className="text-[10px] text-[#9896a3]">{state.pendingEncounter.speakerName}</p>
              </div>
            </div>
            {state.pendingEncounter.perceptionNote && (
              <div className="mt-2.5 border border-[#c8963e]/40 bg-[#1e1810] px-2.5 py-1.5 text-[10px] italic text-[#d6a754]">
                {state.pendingEncounter.perceptionNote}
              </div>
            )}
            <p className="mt-3 text-xs leading-relaxed text-[#d8d4c8]">
              <TypewriterText text={state.pendingEncounter.body} speed={state.settings.textSpeed} />
            </p>
            <p className="mt-2 border-y border-[#262632] py-2 text-xs italic text-[#9896a3]">
              “{state.pendingEncounter.quote}”
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {state.pendingEncounter.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleResolveEncounter(c.id)}
                  className="flex min-h-[44px] items-center justify-between gap-2 border border-[#262632] bg-[#18181f] px-3 py-2 text-left hover:border-[#c8963e]"
                >
                  <span className="text-xs font-semibold text-[#ecebe4]">{c.label}</span>
                  <span className={`text-[10px] shrink-0 ${c.risk === 'high' ? 'text-[#d96363]' : c.risk === 'med' ? 'text-[#c8963e]' : 'text-[#4fb477]'}`}>
                    {c.preview}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* DANGEROUS ACTION CONFIRMATION */}
      {confirmDanger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm border border-[#b23a3a] bg-[#111115] p-5">
            <h3 className="text-sm font-semibold text-[#ecebe4]">Confirm Action</h3>
            <p className="mt-1.5 text-xs text-[#9896a3]">
              Execute <span className="text-[#f0a3a3]">{confirmDanger.label}</span>? This creates lasting grudge/heat consequences.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const updated = executeRelationshipAction(state, confirmDanger.npcId, confirmDanger.action);
                  setState(updated);
                  playSfx('hit', state.settings.muted);
                  setConfirmDanger(null);
                }}
                className="h-10 flex-1 border border-[#b23a3a] bg-[#b23a3a] text-xs font-semibold text-[#ecebe4]"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDanger(null)}
                className="h-10 flex-1 border border-[#262632] bg-[#0a0a0c] text-xs text-[#9896a3]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & MODULES MODAL */}
      <SettingsModal
        open={settingsOpen}
        state={state}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={updateSettings}
        onTogglePlugin={togglePlugin}
        onManualSave={() => setState((prev) => saveGameNow(prev))}
        onImportState={(imported) => {
          setState(imported);
          setSelectedTileId(imported.player.homeTileId || getFallbackHomeTileId(imported));
        }}
        onWipeNewCity={handleWipeNewCity}
      />

      {/* PINNED + NEXT TURN & BOTTOM 5-TAB NAV */}
      <footer className="shrink-0 border-t border-[#262632] bg-[#111115]">
        <div className="mx-auto w-full max-w-6xl">
          <div className={`flex items-center gap-2 border-b border-[#262632] px-3 ${compact ? 'py-1.5' : 'py-2'} sm:px-5`}>
            <button
              type="button"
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
    </div>
  );
}
