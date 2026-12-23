import {
  DEFAULT_GANGS,
  GRID_SIZE,
  JOBS,
  NATURAL_HAIR_COLORS,
  ORIGINS,
  ZONE_META,
  hairPoolForGender,
} from './data';
import { defaultBodyState } from './bodyAndEncounters';
import { getFallbackHomeTileId, getTile } from './cityGenerator';
import {
  formatPersonName,
  generateHeritage,
  getDisplayRank,
  nameFromHeritage,
} from './heritage';
import { defaultSkills } from './lifeSim';
import { eliminateGangLeader } from './gangPolitics';
import { clamp, cloneGameState, createRng, pick, uid } from './utils';
import type { CreateNpcFn } from './gangOps';
import type {
  FacialHair,
  GameState,
  Gang,
  Gender,
  GraveyardEntry,
  GrudgeTag,
  HairStyle,
  Npc,
  OriginType,
  Tile,
} from './types';

export function recordDeath(state: GameState): void {
  const p = state.player;
  if (state.graveyard.some((g) => g.timelineGen === p.timelineGen && g.name === p.name && g.yearDied === state.timeline_year)) return;
  const band = p.gangId ? state.gangs.find((g) => g.id === p.gangId)?.color ?? null : null;
  const lastTileId = `${p.tileCol},${p.tileRow}`;
  const entry: GraveyardEntry = {
    id: uid('grave'),
    name: p.name,
    gender: p.gender,
    ageYears: p.ageYears,
    ageMonths: p.ageMonths,
    yearBorn: state.timeline_year - p.ageYears,
    yearDied: state.timeline_year,
    rank: getDisplayRank(state),
    job: p.jobId ? JOBS.find((j) => j.id === p.jobId)?.title ?? 'Street' : 'Street',
    origin: p.origin,
    peakCash: p.peakCash,
    bank: p.bank,
    kills: p.kills,
    propertiesOwned: state.properties.length,
    causeOfDeath: p.causeOfDeath || 'Gone too early.',
    skinTone: p.skinTone,
    hairStyle: p.hairStyle,
    hairColor: p.hairColor,
    facialHair: p.facialHair,
    earrings: p.earrings,
    bandanaColor: band,
    shirtColor: p.shirtColor,
    outfitStyle: p.outfitStyle,
    gangAccessory: p.gangAccessory,
    scars: p.scars,
    heritage: p.heritage,
    timelineGen: p.timelineGen,
    lastTileId,
  };
  state.graveyard.unshift(entry);
  state.memorials.push({
    id: uid('mur'),
    name: p.name,
    tileId: lastTileId,
    col: p.tileCol,
    row: p.tileRow,
    yearDied: state.timeline_year,
    cause: entry.causeOfDeath,
    rank: entry.rank,
    gangColor: band ?? '#d6a754',
    gangTag: p.gangId ? state.gangs.find((g) => g.id === p.gangId)?.tag ?? null : null,
    deceasedRole: 'legend',
  });
}

export interface LegacyRunFactories {
  generateInitialNpcs: (
    origin: OriginType,
    gangs: Gang[],
    rng: () => number,
    playerSurname: string,
    tiles: Tile[],
    homeTileId: string
  ) => Npc[];
  createNpc: CreateNpcFn;
  seedAllGangNpcs: (state: GameState, createNpcFn: CreateNpcFn, minPerGang?: number) => GameState;
  defaultSettings: () => GameState['settings'];
}

export function continueAsHeirWithFactories(prev: GameState, heirNpcId: string, factories: LegacyRunFactories): GameState {
  const next = cloneGameState(prev, { tiles: true });
  const heir = next.npcs.find((n) => n.id === heirNpcId);
  if (!heir) return sameTimelineNewRunWithFactories(prev, factories);
  const inherited = Math.round(prev.player.bank * 0.8 + prev.player.cash * 0.45);
  const rng = createRng(next.city.seed + next.timeline_year * 41);
  const partner = prev.player.partnerNpcId ? next.npcs.find((n) => n.id === prev.player.partnerNpcId) : null;
  const pLast = prev.player.name.trim().split(/\s+/).slice(-1)[0];
  let heirName = heir.name;
  if (heir.isChild && partner && rng() < 0.25) {
    const partLast = partner.name.trim().split(/\s+/).slice(-1)[0];
    const first = heir.name.trim().split(/\s+/)[0];
    if (partLast && partLast !== pLast) heirName = `${first} ${pLast}-${partLast}`;
  }
  const validHairs = hairPoolForGender(heir.gender);
  const safeHair: HairStyle = validHairs.includes(heir.hairStyle) ? heir.hairStyle : pick(validHairs, rng);
  const safeFacial: FacialHair = heir.gender === 'man' ? heir.facialHair : 'none';

  next.timeline_year += 1;
  next.turn += 1;
  next.prison = null;
  next.pendingTrial = null;
  for (const g of next.gangs) {
    if (g.isActive && g.leaderName === prev.player.name && prev.player.name !== heirName) {
      eliminateGangLeader(next, g, prev.player.name, prev.player.causeOfDeath || 'Passed away', {
        skipWipeCheck: true,
        vacancyTurns: 1,
        strengthPenalty: 4,
        cohesionPenalty: 0.08,
      });
    }
  }
  next.player = {
    ...next.player,
    name: heirName,
    nickname: heir.nickname,
    gender: heir.gender,
    heritage: heir.heritage,
    skinTone: heir.skinTone,
    hairStyle: safeHair,
    hairColor: heir.hairColor ?? '#171414',
    hairDyed: false,
    tattoo: false,
    facialHair: safeFacial,
    earrings: heir.earrings,
    goldChain: Boolean(heir.goldChain),
    gangId: heir.gangId,
    activeInitiation: null,
    streetRankIndex: 0,
    jobId: null,
    scars: 0,
    bruises: 0,
    karma: 0,
    body: defaultBodyState(),
    injuries: [],
    ageYears: Math.max(18, heir.age),
    ageMonths: 0,
    cash: Math.max(180, Math.round(inherited * 0.5)),
    bank: Math.max(0, Math.round(inherited * 0.5)),
    peakCash: Math.max(180, inherited),
    hp: 100,
    maxHp: 100,
    food: 85,
    clout: 8,
    heat: 8,
    stress: 14,
    fresh: 78,
    kills: 0,
    arrests: 0,
    prisonMonths: 0,
    wantedFugitive: false,
    carLoanNpcId: null,
    carryWeaponId: null,
    weapons: [],
    vehicles: [],
    activeVehicleId: null,
    hasCar: false,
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
    cheatingCount: 0,
    activeMission: null,
    tileCol: getTile(next.tiles, Number(getFallbackHomeTileId(next).split(',')[0]), Number(getFallbackHomeTileId(next).split(',')[1]))?.col ?? 1,
    tileRow: getTile(next.tiles, Number(getFallbackHomeTileId(next).split(',')[0]), Number(getFallbackHomeTileId(next).split(',')[1]))?.row ?? 1,
    homeTileId: getFallbackHomeTileId(next),
    hasStarted: true,
    dead: false,
    causeOfDeath: '',
    timelineGen: prev.player.timelineGen + 1,
  };
  next.tiles.forEach((t) => {
    t.isHome = t.id === next.player.homeTileId;
  });
  next.npcs = next.npcs
    .filter((n) => n.id !== heir.id)
    .map((n) => {
      if (n.group === 'partner' || n.married || n.engaged) {
        return {
          ...n,
          group: heir.isChild ? 'family' : 'homie',
          role: heir.isChild ? 'Parent' : n.role,
          married: false,
          engaged: false,
          romance: 0,
        };
      }
      return n;
    });
  next.pendingAmbush = null;
  next.pendingEvent = null;
  next.pendingEncounter = null;
  next.eventCooldowns = {};
  next.turnActions = {};
  next.rackets = [];
  next.pregnancies = [];
  next.feed = [
    {
      id: uid('f_heir'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'milestone',
      location: next.city.name,
      title: `${heirName} Steps Into the Legacy`,
      body: `Picked up $${inherited} left behind while keeping your own clean sheet and name.`,
      deltas: [{ label: `+$${inherited}`, tone: 'gold' }, { label: 'new chapter', tone: 'blue' }],
    },
  ];
  return factories.seedAllGangNpcs(next, factories.createNpc, 3);
}


export function sameTimelineNewRunWithFactories(prev: GameState, factories: LegacyRunFactories): GameState {
  const next = cloneGameState(prev, { tiles: true });
  const jump = 5 + Math.floor(Math.random() * 6);
  const newGen = prev.player.timelineGen + 1;
  const rng = createRng(next.city.seed + next.timeline_year * 17 + newGen * 97);
  next.timeline_year += jump;
  next.turn += 1;
  next.month = 1;
  next.prison = null;
  next.pendingTrial = null;
  next.properties = [];
  next.rackets = [];
  next.tiles.forEach((t) => {
    if (t.owner === 'player') {
      t.owner = t.gangId ?? null;
      t.upgradeLevel = 0;
      t.isFront = false;
    }
  });
  // Fast-forward background gang simulation across the time skip & reset player-specific hostility
  for (let i = 0; i < 12; i++) {
    for (const g of next.gangs) {
      if (!g.isActive) continue;
      const blocks = next.tiles.filter((t) => !t.isRoad && t.gangId === g.id).length;
      g.treasury = Math.max(500, (g.treasury ?? 1800) + blocks * 90);
      g.heat = clamp(Math.round(g.heat - 3), 0, 100);
      g.strength = clamp(g.strength + Math.round((rng() - 0.48) * 6), 15, 100);
    }
  }
  for (const g of next.gangs) {
    if (g.isActive && g.leaderName === prev.player.name) {
      eliminateGangLeader(next, g, prev.player.name, prev.player.causeOfDeath || 'Former legend gone', {
        skipWipeCheck: true,
        vacancyTurns: 1,
        strengthPenalty: 4,
        cohesionPenalty: 0.06,
      });
    }
    g.grudge = 'none';
    g.relation = clamp(Math.round((g.relation ?? 0) * 0.25), -18, 16);
    g.cavalryActive = false;
  }

  const newGender: Gender = rng() < 0.48 ? 'man' : rng() < 0.96 ? 'woman' : 'non-binary';
  const newOrigin = pick(ORIGINS, rng).id;
  const heritage = generateHeritage(rng);
  const look = nameFromHeritage(heritage, rng, newGender);
  const playerSurname = look.name.split(/\s+/).slice(-1)[0];

  // Keep ONLY living gang-affiliated city NPCs (aged up, with personal ties to the previous player wiped!)
  const agedGangNpcs: Npc[] = next.npcs
    .filter((n) => n.alive && n.gangId && n.group !== 'family' && n.group !== 'partner' && !n.isChild)
    .map((n) => ({
      ...n,
      age: n.age + jump,
      bond: clamp(Math.round((n.bond ?? 0) * 0.1), -12, 12),
      romance: 0,
      engaged: false,
      married: false,
      cutOff: false,
      grudge: 'none' as GrudgeTag,
      grudgeScore: 0,
      group: 'homie' as const,
      history: [],
    }))
    .filter((n) => n.age < 74);

  // Fresh family + fresh local homies/rivals for this brand new character (no bleed from old character!)
  const tlHomeId = getFallbackHomeTileId(next);
  const freshPersonalNpcs = factories.generateInitialNpcs(newOrigin, next.gangs, rng, playerSurname, next.tiles, tlHomeId).map((n) => ({
    ...n,
    id: `tl${newGen}_${n.id}`,
  }));

  next.npcs = [...freshPersonalNpcs, ...agedGangNpcs];

  const [tlHomeCol, tlHomeRow] = tlHomeId.split(',').map(Number);
  next.tiles.forEach((t) => {
    t.isHome = t.id === tlHomeId;
  });

  next.player = {
    name: look.name,
    nickname: undefined,
    gender: newGender,
    origin: newOrigin,
    heritage,
    heritageRevealed: true,
    dnaTestDone: false,
    skinTone: look.skinTone,
    hairStyle: pick(hairPoolForGender(newGender), rng),
    hairColor: pick(NATURAL_HAIR_COLORS, rng),
    hairDyed: false,
    tattoo: false,
    facialHair: 'none',
    earrings: newGender === 'woman' ? rng() < 0.72 : false,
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
    ageMonths: 0,
    cash: 260,
    bank: 80,
    peakCash: 340,
    hp: 100,
    maxHp: 100,
    food: 86,
    clout: 6,
    heat: 4,
    stress: 12,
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
    tileCol: Number.isFinite(tlHomeCol) ? tlHomeCol : 1,
    tileRow: Number.isFinite(tlHomeRow) ? tlHomeRow : 1,
    homeTileId: tlHomeId,
    hasStarted: true,
    dead: false,
    causeOfDeath: '',
    timelineGen: newGen,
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
    cheatingCount: 0,
    activeMission: null,
  };

  next.pendingAmbush = null;
  next.pendingEvent = null;
  next.pendingEncounter = null;
  next.eventCooldowns = {};
  next.turnActions = {};
  next.pregnancies = [];
  next.feed = [
    {
      id: uid('f_new'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'milestone',
      location: next.city.name,
      title: `${look.name} Turns 18 (${next.timeline_year})`,
      body: `A new generation begins in ${next.city.name}. Old legends still echo in the city graveyard, while turf and crews have shifted.`,
      deltas: [{ label: 'fresh start', tone: 'gold' }, { label: `${next.timeline_year}`, tone: 'blue' }],
    },
  ];
  next.banners = [{ id: uid('bn_tl'), title: `New Life · ${next.timeline_year}`, detail: `${look.name} hits the block.`, tone: 'gold' }];
  return factories.seedAllGangNpcs(next, factories.createNpc, 3);
}

