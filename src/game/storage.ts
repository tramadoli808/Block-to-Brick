import {
  DEFAULT_GANGS,
  GRID_SIZE,
  HERITAGE_META,
  NATURAL_HAIR_COLORS,
  STORAGE_KEY,
  hairPoolForGender,
} from './data';
import { defaultBodyState } from './bodyAndEncounters';
import { getFallbackHomeTileId } from './cityGenerator';
import {
  getCustomFacialHairById,
  getCustomHairStyleById,
  isCustomFacialHairId,
  isCustomHairStyleId,
} from './customHairs';
import { getCustomOutfitById, isCustomOutfitId } from './customOutfits';
import { hydrateGangPolitics } from './gangPolitics';
import { firstNameForGender, generateHeritage, inferGenderFromRole, nameFromHeritage } from './heritage';
import { defaultSkills, ensureLifeFields } from './lifeSim';
import { repairLineageState } from './lineage';
import { ALL_PLUGINS } from './plugins';
import { ensureMusicReduxState, isMusicReduxActive, wakeAndReconcileMusicRedux } from './musicRedux';
import { consolidateRegionOnDisable, ensureRegionState, isRegionActive } from './region';
import { seedAllGangNpcs } from './worldDrama';
import { createRng, inferBirthMonthFromAge, normalizeBirthMonth, pick } from './utils';
import type { CreateNpcFn } from './gangOps';
import type {
  FacialHair,
  GameState,
  Gender,
  HairStyle,
  Npc,
  PrisonState,
  Tile,
} from './types';

export const CURRENT_SAVE_VERSION = 2;

const ALL_MALE_FIRST = new Set(Object.values(HERITAGE_META).flatMap((m) => m.maleNames));
const ALL_FEMALE_FIRST = new Set(Object.values(HERITAGE_META).flatMap((m) => m.femaleNames));
const ALL_NEUTRAL_FIRST = new Set(Object.values(HERITAGE_META).flatMap((m) => m.neutralNames));

function migrateGameState(state: GameState): GameState {
  const fromVer = typeof state.version === 'number' && Number.isFinite(state.version) ? state.version : 0;
  if (fromVer < CURRENT_SAVE_VERSION) {
    const p = state.player;
    if (!p.sectorHomes || typeof p.sectorHomes !== 'object') p.sectorHomes = {};
    if (!p.sectorLeases || typeof p.sectorLeases !== 'object') p.sectorLeases = {};
    // Backfill legacy single rentedTileId into sectorLeases so multi-home (max 9) stays consistent
    if (p.rentedTileId && p.rentedSectorKey && !p.sectorLeases[p.rentedSectorKey]) {
      const matchTile = state.tiles.find((t) => t.id === p.rentedTileId);
      const info = p.primaryHomeInfo?.tileId === p.rentedTileId ? p.primaryHomeInfo : null;
      if (matchTile) {
        p.sectorLeases[p.rentedSectorKey] = {
          tileId: matchTile.id,
          label: matchTile.label,
          zone: matchTile.zone,
          rent: matchTile.rent,
        };
      } else if (info) {
        p.sectorLeases[p.rentedSectorKey] = {
          tileId: info.tileId,
          label: info.label,
          zone: info.zone,
          rent: info.rent,
        };
      }
    }
    if (p.securityDetailTier === undefined) p.securityDetailTier = 0;
    if (p.legalRetainerTier === undefined) p.legalRetainerTier = 0;
    if (p.penthouseLevel === undefined) p.penthouseLevel = 0;
    if (p.civicEndowment === undefined) p.civicEndowment = 0;
    if (p.retired === undefined) p.retired = false;
    if (p.retirementInfo === undefined) p.retirementInfo = null;
    state.version = CURRENT_SAVE_VERSION;
  }
  return state;
}

function repairSavedNpc(n: Npc, seed: number, idx: number): Npc {
  // Never rewrite names/genders on dead NPCs so memorials and graveyard records stay intact
  if (!n.alive) return n;
  const rng = createRng(seed + idx * 53 + n.name.length);
  const roleLow = (n.role || '').toLowerCase();
  let gender: Gender = n.gender ?? inferGenderFromRole(n.role, rng);
  if (/\b(mother|mom|mama|sister|grandma|grandmother|aunty|aunt|niece|daughter|mother-in-law)\b/.test(roleLow)) gender = 'woman';
  if (/\b(father|dad|pops|brother|grandpa|grandfather|uncle|nephew|son|father-in-law)\b/.test(roleLow)) gender = 'man';

  const parts = (n.name || '').trim().split(/\s+/);
  let fixedName = n.name;
  const first = parts[0] ?? '';
  const last = parts.slice(1).join(' ');
  const heritage = n.heritage && n.heritage.length > 0 ? n.heritage : generateHeritage(rng);
  if (gender === 'woman' && ALL_MALE_FIRST.has(first) && !ALL_FEMALE_FIRST.has(first) && !ALL_NEUTRAL_FIRST.has(first)) {
    fixedName = `${firstNameForGender(heritage, 'woman', rng)}${last ? ` ${last}` : ''}`;
  } else if (gender === 'man' && ALL_FEMALE_FIRST.has(first) && !ALL_MALE_FIRST.has(first) && !ALL_NEUTRAL_FIRST.has(first)) {
    fixedName = `${firstNameForGender(heritage, 'man', rng)}${last ? ` ${last}` : ''}`;
  }

  const validHairs = hairPoolForGender(gender);
  const keepCustom = isCustomHairStyleId(n.hairStyle) && Boolean(getCustomHairStyleById(n.hairStyle));
  const hairStyle: HairStyle = keepCustom || validHairs.includes(n.hairStyle) ? n.hairStyle : pick(validHairs, rng);
  const keepCustomFacial =
    isCustomFacialHairId(n.facialHair) && Boolean(getCustomFacialHairById(n.facialHair));
  const facialHair: FacialHair =
    gender === 'man'
      ? keepCustomFacial || !isCustomFacialHairId(n.facialHair)
        ? (n.facialHair ?? 'none')
        : 'none'
      : 'none';

  const keepCustomOutfit =
    isCustomOutfitId(n.outfitStyle) && Boolean(getCustomOutfitById(n.outfitStyle));

  return {
    ...n,
    name: fixedName,
    gender,
    birthMonth:
      n.birthMonth !== undefined && Number.isFinite(n.birthMonth)
        ? normalizeBirthMonth(n.birthMonth)
        : ((Math.abs(seed) + idx * 7 + (n.name?.length ?? 0)) % 12) + 1,
    heritage,
    hairStyle,
    hairColor: n.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
    facialHair,
    outfitStyle: isCustomOutfitId(n.outfitStyle) ? (keepCustomOutfit ? n.outfitStyle : undefined) : n.outfitStyle,
    earrings: n.earrings ?? (gender === 'woman' ? true : false),
    goldChain: n.goldChain ?? false,
  };
}

export const LOAD_RECOVERY_STORAGE_KEY = 'btb_corrupt_save_backup_v1';
let pendingSaveRecoveryNotice: string | null = null;
let saveLoadFailedDuringBoot = false;

export function consumeSaveRecoveryNotice(): string | null {
  const msg = pendingSaveRecoveryNotice;
  pendingSaveRecoveryNotice = null;
  return msg;
}

export function isSaveOverwriteBlocked(): boolean {
  return saveLoadFailedDuringBoot;
}

export function clearSaveOverwriteBlock(): void {
  saveLoadFailedDuringBoot = false;
}

export function hydrateParsedGameStateWithFactory(
  rawParsed: unknown,
  createNewGameState: (seed?: number) => GameState,
  defaultSettings: () => GameState['settings'],
  createNpcFn: CreateNpcFn
): GameState {
  const parsed = rawParsed as Partial<GameState>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tiles) || parsed.tiles.length !== GRID_SIZE * GRID_SIZE || !parsed.player) {
    throw new Error('Invalid saved state shape.');
  }
  const base = createNewGameState(parsed.city?.seed);
  const seed = parsed.city?.seed ?? base.city.seed;
  const hydratedTiles: Tile[] = parsed.tiles.map((t, i) => ({
    ...base.tiles[i],
    ...t,
    zoneType: t.zoneType ?? t.zone,
    turfOwnerId: t.turfOwnerId ?? t.gangId ?? null,
    heatLevel: t.heatLevel ?? t.heat ?? 12,
    poiType: t.poiType ?? t.landmark ?? null,
    isWater: t.isWater ?? false,
    isWalkable: t.isWalkable ?? !(t.isWater ?? false),
    isIndoor: t.isIndoor ?? (!t.isRoad && !(t.isWater ?? false)),
    footTraffic: t.footTraffic ?? 45,
    visibility: t.visibility ?? 60,
    roadType: t.roadType ?? (t.isRoad ? 'street' : null),
    assetKey: t.assetKey ?? base.tiles[i]?.assetKey ?? 'bldg_hood_rowhouse_01',
  }));
  const pGender: Gender = parsed.player.gender ?? 'man';
  const pValidHairs = hairPoolForGender(pGender);
  const keepPlayerCustom =
    isCustomHairStyleId(parsed.player.hairStyle) && Boolean(getCustomHairStyleById(parsed.player.hairStyle));
  const pHair: HairStyle =
    keepPlayerCustom || pValidHairs.includes(parsed.player.hairStyle)
      ? parsed.player.hairStyle
      : pValidHairs[0];
  const keepPlayerCustomFacial =
    isCustomFacialHairId(parsed.player.facialHair) && Boolean(getCustomFacialHairById(parsed.player.facialHair));
  const pFacial: FacialHair =
    pGender === 'man'
      ? keepPlayerCustomFacial || !isCustomFacialHairId(parsed.player.facialHair)
        ? (parsed.player.facialHair ?? 'none')
        : 'none'
      : 'none';
  const keepPlayerCustomOutfit =
    isCustomOutfitId(parsed.player.outfitStyle) && Boolean(getCustomOutfitById(parsed.player.outfitStyle));
  const pOutfit =
    isCustomOutfitId(parsed.player.outfitStyle) && !keepPlayerCustomOutfit
      ? 'tee'
      : parsed.player.outfitStyle;

  let repairedPrison: PrisonState | null = parsed.prison ?? null;
  if (repairedPrison) {
    const cGender: Gender = repairedPrison.cellmateGender ?? (pGender === 'woman' ? 'woman' : 'man');
    const cValidHairs = hairPoolForGender(cGender);
    const cRng = createRng(seed + 777);
    const cHair = cValidHairs.includes(repairedPrison.cellmateHair) ? repairedPrison.cellmateHair : cValidHairs[0];
    const parts = (repairedPrison.cellmateName || '').trim().split(/\s+/);
    let cName = repairedPrison.cellmateName;
    if (cGender === 'woman' && ALL_MALE_FIRST.has(parts[0]) && !ALL_FEMALE_FIRST.has(parts[0])) {
      cName = nameFromHeritage(generateHeritage(cRng), cRng, 'woman', parts.slice(1).join(' ') || undefined).name;
    }
    repairedPrison = {
      ...repairedPrison,
      cellmateGender: cGender,
      cellmateHair: cHair,
      cellmateHairColor: repairedPrison.cellmateHairColor ?? pick(NATURAL_HAIR_COLORS, cRng),
      cellmateName: cName,
    };
  }

  const rawGangs = Array.isArray(parsed.gangs) && parsed.gangs.length > 0 ? parsed.gangs : base.gangs;
  const rawWeapons = Array.isArray(parsed.player.weapons) ? parsed.player.weapons : [];
  const rawVehicles = Array.isArray(parsed.player.vehicles) ? parsed.player.vehicles : [];
  const rawNpcs = Array.isArray(parsed.npcs) ? parsed.npcs : base.npcs;

  const assembled: GameState = {
    ...base,
    ...parsed,
    tiles: hydratedTiles,
    districts: Array.isArray(parsed.districts) && parsed.districts.length > 0 ? parsed.districts : base.districts,
    pois: Array.isArray(parsed.pois) && parsed.pois.length > 0 ? parsed.pois : base.pois,
    roads: Array.isArray(parsed.roads) && parsed.roads.length > 0 ? parsed.roads : base.roads,
    city: { ...base.city, ...(parsed.city ?? {}), gridSize: parsed.city?.gridSize ?? GRID_SIZE },
    settings: {
      ...defaultSettings(),
      ...(parsed.settings ?? {}),
      ambientTraffic: (() => {
        const rawTraffic = (parsed.settings as { ambientTraffic?: unknown } | undefined)?.ambientTraffic;
        if (rawTraffic === 'off' || rawTraffic === 'light' || rawTraffic === 'normal' || rawTraffic === 'busy') return rawTraffic;
        if (rawTraffic === 'low') return 'light';
        if (rawTraffic === 'on') return 'normal';
        return 'normal';
      })(),
      radio: {
        ...defaultSettings().radio!,
        ...(parsed.settings?.radio ?? {}),
      },
    },
    gangs: rawGangs
      .filter((g): g is NonNullable<typeof g> => Boolean(g && typeof g === 'object'))
      .map((g, i) => {
        const rawLeaders = Array.isArray(g.leaders) ? g.leaders : [];
        const rawFallen = Array.isArray(g.fallenLeaders) ? [...g.fallenLeaders] : [];
        const fallenKeys = new Set(rawFallen.map((l) => (l?.name ?? '').trim().toLowerCase()));
        const activeLeaders = rawLeaders.filter((l) => {
          if (!l || typeof l !== 'object') return false;
          if (l.status === 'dead') {
            const k = (l.name ?? '').trim().toLowerCase();
            if (k && !fallenKeys.has(k)) {
              rawFallen.push(l);
              fallenKeys.add(k);
            }
            return false;
          }
          return true;
        });
        const cleanLeaderName =
          g.leaderName && fallenKeys.has(g.leaderName.trim().toLowerCase()) ? '' : g.leaderName;
        return {
          ...DEFAULT_GANGS[i % DEFAULT_GANGS.length],
          ...g,
          leaderName: cleanLeaderName,
          leaders: activeLeaders,
          initiationType: g.initiationType ?? DEFAULT_GANGS[i % DEFAULT_GANGS.length].initiationType,
          treasury: g.treasury ?? 1800,
          aggression: g.aggression ?? 0.55,
          cohesion: g.cohesion ?? 0.8,
          relations: g.relations ?? {},
          treaties: g.treaties ?? {},
          shotCallerTurnsDown: g.shotCallerTurnsDown ?? 0,
          fallenLeaders: rawFallen,
          leaderVacancyUntilTurn: g.leaderVacancyUntilTurn ?? 0,
          leaderDeaths: g.leaderDeaths ?? 0,
        };
      }),
    player: {
      ...base.player,
      ...parsed.player,
      gender: pGender,
      birthMonth:
        parsed.player.birthMonth !== undefined && Number.isFinite(parsed.player.birthMonth)
          ? normalizeBirthMonth(parsed.player.birthMonth)
          : inferBirthMonthFromAge(parsed.month ?? 1, parsed.player.ageMonths ?? 0),
      hairStyle: pHair,
      hairColor: parsed.player.hairColor ?? '#171414',
      hairDyed: parsed.player.hairDyed ?? false,
      tattoo: parsed.player.tattoo ?? false,
      facialHair: pFacial,
      outfitStyle: pOutfit,
      earrings: parsed.player.earrings ?? false,
      goldChain: parsed.player.goldChain ?? false,
      karma: parsed.player.karma ?? 0,
      body: parsed.player.body
        ? {
            ...defaultBodyState(),
            ...parsed.player.body,
            pending: { ...defaultBodyState().pending, ...(parsed.player.body.pending ?? {}) },
          }
        : defaultBodyState(),
      injuries: Array.isArray(parsed.player.injuries) ? parsed.player.injuries : [],
      weapons: rawWeapons
        .filter((w): w is NonNullable<typeof w> => Boolean(w && typeof w === 'object'))
        .map((w) => ({
          ...w,
          durability: w.durability ?? 100,
          hot: Boolean(w.hot),
          hotCount: w.hotCount ?? 0,
        })),
      vehicles: rawVehicles
        .filter((v): v is NonNullable<typeof v> => Boolean(v && typeof v === 'object'))
        .map((v) => ({
          ...v,
          condition: v.condition ?? 100,
          tuneLevel: v.tuneLevel ?? 0,
          impounded: v.impounded ?? false,
          hot: Boolean(v.hot),
        })),
      carryWeaponId: parsed.player.carryWeaponId ?? null,
      activeVehicleId: parsed.player.activeVehicleId ?? null,
      activeInitiation: parsed.player.activeInitiation ?? null,
      wantedFugitive: parsed.player.wantedFugitive ?? false,
      worldExtinct: parsed.player.worldExtinct ?? false,
      education: parsed.player.education ?? 'none',
      skills: parsed.player.skills ? { ...defaultSkills(), ...parsed.player.skills } : defaultSkills(),
      enrolled: parsed.player.enrolled ?? null,
      criminalRecord: Array.isArray(parsed.player.criminalRecord) ? parsed.player.criminalRecord : [],
      recentCrimes: parsed.player.recentCrimes ? { ...parsed.player.recentCrimes } : {},
      conditions: Array.isArray(parsed.player.conditions) ? parsed.player.conditions : [],
      loanDebt: parsed.player.loanDebt ?? 0,
      debtMonths: parsed.player.debtMonths ?? 0,
      evictionStrikes: parsed.player.evictionStrikes ?? 0,
      rentedTileId: parsed.player.rentedTileId ?? null,
      rentedSectorKey: parsed.player.rentedSectorKey ?? null,
      primaryHomeInfo: parsed.player.primaryHomeInfo ?? null,
      housingStatus: parsed.player.housingStatus,
      homelessMonths: parsed.player.homelessMonths ?? 0,
      couchHostNpcId: parsed.player.couchHostNpcId ?? null,
      evictionHistory: parsed.player.evictionHistory ?? 0,
      cheatingCount: parsed.player.cheatingCount ?? 0,
      activeMission: parsed.player.activeMission ?? null,
      sectorHomes: parsed.player.sectorHomes ? { ...parsed.player.sectorHomes } : {},
      sectorLeases:
        parsed.player.sectorLeases && typeof parsed.player.sectorLeases === 'object'
          ? { ...parsed.player.sectorLeases }
          : {},
      securityDetailTier: (parsed.player.securityDetailTier ?? 0) as 0 | 1 | 2 | 3,
      legalRetainerTier: (parsed.player.legalRetainerTier ?? 0) as 0 | 1 | 2 | 3,
      penthouseLevel: (parsed.player.penthouseLevel ?? 0) as 0 | 1 | 2 | 3,
      civicEndowment: parsed.player.civicEndowment ?? 0,
      retired: Boolean(parsed.player.retired),
      retirementInfo: parsed.player.retirementInfo ?? null,
      jobPerformance: parsed.player.jobPerformance ?? 50,
      jobMovesCount: parsed.player.jobMovesCount ?? 0,
      artistName: parsed.player.artistName ?? (parsed.player.nickname || parsed.player.name),
      musicLabel: parsed.player.musicLabel,
      musicToursCount: parsed.player.musicToursCount ?? 0,
      boxerStats: parsed.player.boxerStats ? { ...parsed.player.boxerStats } : undefined,
      chefStats: parsed.player.chefStats ? { ...parsed.player.chefStats } : undefined,
      boats: Array.isArray(parsed.player.boats) ? parsed.player.boats : [],
      activeBoatId: parsed.player.activeBoatId ?? null,
      cargoManifest:
        parsed.player.cargoManifest &&
        typeof parsed.player.cargoManifest === 'object' &&
        !Array.isArray(parsed.player.cargoManifest)
          ? { ...parsed.player.cargoManifest }
          : {},
    },
    npcs: rawNpcs
      .filter((n): n is NonNullable<typeof n> => Boolean(n && typeof n === 'object'))
      .map((n, idx) => repairSavedNpc(n, seed, idx)),
    prison: repairedPrison,
    pendingTrial: parsed.pendingTrial ?? null,
    pendingEncounter: parsed.pendingEncounter ?? null,
    pendingCheckpoint: parsed.pendingCheckpoint ?? null,
    newsWire: Array.isArray(parsed.newsWire) ? parsed.newsWire : base.newsWire,
    graveyard: Array.isArray(parsed.graveyard) ? parsed.graveyard : [],
    memorials: Array.isArray(parsed.memorials) ? parsed.memorials : [],
    properties: Array.isArray(parsed.properties) ? parsed.properties : [],
    rackets: Array.isArray(parsed.rackets) ? parsed.rackets : [],
    pregnancies: Array.isArray(parsed.pregnancies) ? parsed.pregnancies : [],
    worldPregnancies: Array.isArray(parsed.worldPregnancies)
      ? parsed.worldPregnancies.filter(
          (wp) =>
            wp &&
            typeof wp === 'object' &&
            typeof wp.id === 'string' &&
            typeof wp.monthsElapsed === 'number' &&
            Number.isFinite(wp.monthsElapsed)
        )
      : [],
    gangPoliticsLog: Array.isArray(parsed.gangPoliticsLog) ? parsed.gangPoliticsLog : [],
    eventCooldowns: parsed.eventCooldowns ?? {},
    turnActions: parsed.turnActions ? { ...parsed.turnActions } : {},
    banners: [],
    pendingAlerts: Array.isArray(parsed.pendingAlerts)
      ? parsed.pendingAlerts.filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && typeof a.title === 'string')
      : [],
    monthlyLeads: Array.isArray(parsed.monthlyLeads)
      ? parsed.monthlyLeads.filter((l) => l && typeof l === 'object' && typeof l.id === 'string')
      : [],
    musicRedux: parsed.musicRedux && typeof parsed.musicRedux === 'object' ? parsed.musicRedux : undefined,
  };
  ensureLifeFields(assembled);
  migrateGameState(assembled);
  const seeded = seedAllGangNpcs(assembled, createNpcFn, 3);
  repairLineageState(seeded);
  const politicsReady = hydrateGangPolitics(seeded, createRng(seed + 421));
  if (Array.isArray(politicsReady.feed) && politicsReady.feed.length > 0) {
    const seenIds = new Set<string>();
    politicsReady.feed = politicsReady.feed.map((entry, idx) => {
      if (!entry || typeof entry.id !== 'string' || !entry.id || seenIds.has(entry.id)) {
        const repairedId = `${entry?.id || 'f_legacy'}_d${idx}`;
        seenIds.add(repairedId);
        return { ...entry, id: repairedId };
      }
      seenIds.add(entry.id);
      return entry;
    });
  }
  if (isMusicReduxActive(politicsReady)) {
    wakeAndReconcileMusicRedux(politicsReady);
  } else if (politicsReady.musicRedux) {
    ensureMusicReduxState(politicsReady);
    politicsReady.musicRedux.active = false;
    politicsReady.musicRedux.pendingWhammyCeremony = null;
  }
  if (!isRegionActive(politicsReady)) {
    return consolidateRegionOnDisable(politicsReady, createNpcFn);
  }
  ensureRegionState(politicsReady);
  return politicsReady;
}

export function loadSavedGameWithFactory(
  createNewGameState: (seed?: number) => GameState,
  defaultSettings: () => GameState['settings'],
  createNpcFn: CreateNpcFn
): GameState {
  let raw: string | null = null;
  try {
    try {
      localStorage.removeItem('block_to_brick_full_v1');
    } catch {
      // ignore legacy key cleanup failure
    }
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createNewGameState();
    const parsed = JSON.parse(raw) as unknown;
    const hydrated = hydrateParsedGameStateWithFactory(parsed, createNewGameState, defaultSettings, createNpcFn);
    saveLoadFailedDuringBoot = false;
    return hydrated;
  } catch {
    if (raw) {
      try {
        localStorage.setItem(LOAD_RECOVERY_STORAGE_KEY, raw);
      } catch {
        // ignore backup failure
      }
      saveLoadFailedDuringBoot = true;
      pendingSaveRecoveryNotice = 'Saved run failed to load and was backed up. Auto-save paused until you start or import a run.';
    }
    return createNewGameState();
  }
}

export function saveGameResult(state: GameState): { state: GameState; ok: boolean; error?: string } {
  const stamped: GameState = {
    ...state,
    version: CURRENT_SAVE_VERSION,
    lastSavedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stamped));
    saveLoadFailedDuringBoot = false;
    return { state: stamped, ok: true };
  } catch (err) {
    return {
      state,
      ok: false,
      error: err instanceof Error ? err.message : 'Browser storage quota exceeded.',
    };
  }
}

export function saveGameNow(state: GameState): GameState {
  return saveGameResult(state).state;
}

