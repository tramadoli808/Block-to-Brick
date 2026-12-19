import {
  CITY_NAME_PRESETS,
  DEFAULT_GANGS,
  FACIAL_HAIRS,
  GENDERS,
  GRID_SIZE,
  hairPoolForGender,
  HERITAGE_META,
  INITIATION_LABELS,
  JOBS,
  MONTHS,
  NATURAL_HAIR_COLORS,
  NICKNAME_PREFIXES,
  NPC_TRAITS,
  ORIGINS,
  PRISON_GANGS,
  PRISON_JOBS,
  RUMOR_POOL,
  SCAR_NICKNAMES,
  STORAGE_KEY,
  STREET_RANKS,
  TRAIT_QUOTES,
  VEHICLE_CATALOG,
  WEAPON_CATALOG,
  WORLD_NEWS_POOL,
  ZONE_META,
} from './data';
import {
  createInjury,
  defaultBodyState,
  getPerceptionBonus,
  introduceThroughNpc,
  tickBodyRecovery,
} from './bodyAndEncounters';
import { ensureGangRoster } from './gangOps';
import { addHealthCondition, defaultSkills, ensureLifeFields, getPrimaryCommittedPartner, tickAgingBillsAndHealth } from './lifeSim';
import { ALL_PLUGINS, isPluginActive, runTurnPlugins } from './plugins';
import { resolveWorldDramaChoice, seedAllGangNpcs, tickLivingGangWars } from './worldDrama';
import type {
  FacialHair,
  FeedCategory,
  FeedEntry,
  GameSettings,
  GameState,
  Gang,
  GangId,
  Gender,
  GraveyardEntry,
  GrudgeTag,
  HairStyle,
  HeritageCode,
  HeritageMixEntry,
  MilestoneBanner,
  Npc,
  NpcTrait,
  OriginType,
  PrisonGangId,
  PrisonJobId,
  PrisonState,
  RelationshipActionId,
  StatDelta,
  Tile,
  WeaponInstance,
  ZoneType,
} from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createRng(seed: number): () => number {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function formatDate(month: number, year: number): string {
  return `${MONTHS[(month - 1) % 12]} ${year}`;
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

export function pronouns(gender: Gender): { subj: string; obj: string; poss: string } {
  const g = GENDERS.find((x) => x.id === gender);
  return g ? { subj: g.subj, obj: g.obj, poss: g.poss } : { subj: 'they', obj: 'them', poss: 'their' };
}

export function defaultSettings(): GameSettings {
  const enabledPlugins: Record<string, boolean> = {};
  for (const p of ALL_PLUGINS) enabledPlugins[p.id] = p.defaultEnabled;
  return {
    textSpeed: 'snappy',
    autoFollowCamera: true,
    eventPopupMode: 'full',
    ambientTraffic: 'on',
    confirmDangerous: true,
    fontStyle: 'pixel_mono',
    uiDensity: 'comfortable',
    colorBlindPatterns: false,
    muted: false,
    enabledPlugins,
  };
}

export function generateHeritage(rng: () => number): HeritageMixEntry[] {
  const codes: HeritageCode[] = ['blk_us', 'lat_mx', 'lat_cb', 'wht_us', 'asn', 'sa', 'afr', 'mix'];
  const primary = pick(codes, rng);
  if (rng() < 0.45) return [{ code: primary, pct: 100 }];
  const second = pick(codes.filter((c) => c !== primary), rng);
  const pPct = 55 + Math.floor(rng() * 30);
  if (rng() < 0.65) {
    return [
      { code: primary, pct: pPct },
      { code: second, pct: 100 - pPct },
    ];
  }
  const third = pick(codes.filter((c) => c !== primary && c !== second), rng);
  const sPct = Math.max(8, Math.floor((100 - pPct) * 0.6));
  return [
    { code: primary, pct: pPct },
    { code: second, pct: sPct },
    { code: third, pct: 100 - pPct - sPct },
  ];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = clamp(Math.round(r), 0, 255);
  const cg = clamp(Math.round(g), 0, 255);
  const cb = clamp(Math.round(b), 0, 255);
  return `#${((1 << 24) + (cr << 16) + (cg << 8) + cb).toString(16).slice(1)}`;
}

export function blendSkinFromHeritage(heritage: HeritageMixEntry[], rng: () => number): string {
  if (!heritage || heritage.length === 0) return '#9c6f44';
  let totalWeight = 0;
  let accR = 0;
  let accG = 0;
  let accB = 0;
  for (const h of heritage) {
    const meta = HERITAGE_META[h.code] ?? HERITAGE_META.blk_us;
    const t = rng();
    const [r0, g0, b0] = hexToRgb(meta.skinRange[0]);
    const [r1, g1, b1] = hexToRgb(meta.skinRange[1]);
    const w = Math.max(1, h.pct);
    accR += (r0 + (r1 - r0) * t) * w;
    accG += (g0 + (g1 - g0) * t) * w;
    accB += (b0 + (b1 - b0) * t) * w;
    totalWeight += w;
  }
  const jitter = 0.92 + rng() * 0.16; // +/- 8% luminance variation
  return rgbToHex((accR / totalWeight) * jitter, (accG / totalWeight) * jitter, (accB / totalWeight) * jitter);
}

export function inferGenderFromRole(role: string, rng: () => number): Gender {
  const r = role.toLowerCase();
  if (/(mother|mom|mama|sister|grandma|grandmother|aunty|aunt|wife|girlfriend|daughter|niece)/.test(r)) {
    return 'woman';
  }
  if (/(father|dad|pops|brother|grandpa|grandfather|uncle|husband|boyfriend|son|nephew)/.test(r)) {
    return 'man';
  }
  const roll = rng();
  if (roll < 0.46) return 'man';
  if (roll < 0.92) return 'woman';
  return 'non-binary';
}

export function firstNameForGender(heritage: HeritageMixEntry[], gender: Gender, rng: () => number): string {
  const lead = heritage[0]?.code ?? 'blk_us';
  const pool = HERITAGE_META[lead] ?? HERITAGE_META.blk_us;
  if (gender === 'woman') return pick(pool.femaleNames, rng);
  if (gender === 'non-binary') return pick(pool.neutralNames, rng);
  return pick(pool.maleNames, rng);
}

export function nameFromHeritage(
  heritage: HeritageMixEntry[],
  rng: () => number,
  gender: Gender = 'man',
  forcedSurname?: string
): { name: string; skinTone: string } {
  const lead = heritage[0]?.code ?? 'blk_us';
  const pool = HERITAGE_META[lead] ?? HERITAGE_META.blk_us;
  const first = firstNameForGender(heritage, gender, rng);
  const last = forcedSurname?.trim() || pick(pool.lastNames, rng);
  return {
    name: `${first} ${last}`,
    skinTone: blendSkinFromHeritage(heritage, rng),
  };
}

export function formatPersonName(person: { name: string; nickname?: string }): string {
  if (!person.nickname) return person.name;
  const parts = person.name.trim().split(/\s+/);
  if (parts.length < 2) return `${person.name} "${person.nickname}"`;
  return `${parts[0]} "${person.nickname}" ${parts.slice(1).join(' ')}`;
}

export function assignStreetNickname(
  currentName: string,
  existingNpcs: Npc[],
  rng: () => number,
  isScar = false
): string {
  const used = new Set(existingNpcs.map((n) => n.nickname).filter(Boolean));
  const pool = isScar ? SCAR_NICKNAMES : NICKNAME_PREFIXES;
  const fresh = pool.filter((nick) => !used.has(nick));
  const candidates = fresh.length > 0 ? fresh : pool;
  const chosen = pick(candidates, rng);
  if (!chosen) return currentName.split(' ')[0] ?? 'Runner';
  return chosen;
}

export function randomQuote(npc: Npc, rng: () => number): string {
  const trait = npc.traits[0] ?? 'loyal';
  return pick(TRAIT_QUOTES[trait][npc.grudge] ?? TRAIT_QUOTES.loyal.none, rng);
}

export function upgradeGrudge(npc: Npc, delta: number): GrudgeTag {
  npc.grudgeScore = clamp(npc.grudgeScore + delta, 0, 100);
  if (npc.grudgeScore >= 75) npc.grudge = 'blood';
  else if (npc.grudgeScore >= 42) npc.grudge = 'beef';
  else if (npc.grudgeScore >= 16) npc.grudge = 'tension';
  else npc.grudge = 'none';
  return npc.grudge;
}

export function computeStreetRankIndex(clout: number): number {
  let idx = 0;
  for (const r of STREET_RANKS) {
    if (clout >= r.cloutReq) idx = r.index;
  }
  return idx;
}

export function getDisplayRank(state: GameState): string {
  if (state.prison) return `Inmate (${state.prison.monthsLeft}m)`;
  if (state.pendingTrial) return 'Awaiting Trial';
  const job = state.player.jobId ? JOBS.find((j) => j.id === state.player.jobId) : null;
  const sRank = STREET_RANKS[state.player.streetRankIndex]?.title ?? 'Nobody';
  if (job && state.player.gangId) return `${sRank} · ${job.title}`;
  if (job) return job.title;
  return state.player.wantedFugitive ? `Fugitive · ${sRank}` : sRank;
}

/* ============================================================================
   12x12 CITY & WORLD GENERATOR
   ============================================================================ */

export function isRoadCoord(col: number, row: number): boolean {
  return col === 3 || col === 7 || row === 3 || row === 7;
}

function zoneForCoord(col: number, row: number): ZoneType {
  if (col < 7 && row < 4) return 'hood';
  if (col >= 7 && row < 7) return 'downtown';
  if (col < 7 && row >= 4 && row < 8) return 'commercial';
  if (col < 4 && row >= 8) return 'hood';
  if (col >= 4 && col < 8 && row >= 8) return 'commercial';
  return 'suburbs';
}

export function buildCityTiles(rng: () => number): Tile[] {
  const tiles: Tile[] = [];
  const hoodNames = ['Oak Ct Projects', 'Brick Row Flats', 'Ash Walk', 'Lowline Ct', 'Marrow St', '4th Ave Stoops'];
  const commNames = ['Market Strip', 'Canal Plaza', 'Main Ave Shop', 'West Depot', 'Strip Mall'];
  const dtNames = ['Steel Tower', 'Glass Exchange', 'Civic Plaza', 'Metro Center', 'Harbor Spire'];
  const subNames = ['Elm Dr House', 'Maple Duplex', 'Cedar Lawn', 'Birch Cul-de-Sac', 'Quiet Oak'];

  const landmarks = new Map<string, { landmark: Tile['landmark']; label: string; price: number; rent: number; height: number; owner: Tile['owner'] }>([
    ['1,1', { landmark: 'home', label: 'Oak Ct Apt 2B', price: 0, rent: 0, height: 18, owner: 'city' }],
    ['2,1', { landmark: 'corner', label: '24/7 Corner Store', price: 240, rent: 42, height: 13, owner: null }],
    ['1,2', { landmark: 'court', label: 'East Elm Court', price: 0, rent: 0, height: 3, owner: 'city' }],
    ['5,1', { landmark: 'warehouse', label: 'Old Freight Warehouse', price: 320, rent: 56, height: 15, owner: null }],
    ['1,5', { landmark: 'barber', label: 'Fade Lab Barbershop', price: 360, rent: 64, height: 16, owner: 'city' }],
    ['2,5', { landmark: 'diner', label: '4th St Diner', price: 420, rent: 76, height: 15, owner: 'city' }],
    ['4,5', { landmark: 'laundromat', label: 'Spin Cycle Laundromat', price: 310, rent: 54, height: 14, owner: null }],
    ['5,5', { landmark: 'autoshop', label: 'Main St Auto Shop', price: 440, rent: 82, height: 16, owner: null }],
    ['5,6', { landmark: 'pawn', label: 'Goldline Pawn Shop', price: 380, rent: 70, height: 15, owner: null }],
    ['4,9', { landmark: 'clinic', label: 'Mercy Clinic & DNA Lab', price: 0, rent: 0, height: 19, owner: 'city' }],
    ['5,9', { landmark: 'gym', label: 'Ironhouse Boxing Gym', price: 350, rent: 58, height: 17, owner: null }],
    ['8,1', { landmark: 'precinct', label: 'Central Precinct', price: 0, rent: 0, height: 26, owner: 'city' }],
    ['9,2', { landmark: 'bank', label: 'First Civic Bank', price: 0, rent: 0, height: 36, owner: 'city' }],
    ['10,4', { landmark: 'studio', label: 'Midnight Sound Studio', price: 680, rent: 132, height: 28, owner: null }],
    ['8,5', { landmark: 'courthouse', label: 'County Courthouse', price: 0, rent: 0, height: 32, owner: 'city' }],
    ['9,9', { landmark: 'mansion', label: 'Ridgecrest Mansion', price: 1450, rent: 245, height: 20, owner: null }],
    ['10,8', { landmark: 'park', label: 'Willow Park', price: 0, rent: 0, height: 3, owner: 'city' }],
  ]);

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const id = `${col},${row}`;
      const road = isRoadCoord(col, row);
      const zone = zoneForCoord(col, row);
      const preset = landmarks.get(id);

      if (road) {
        tiles.push({
          id,
          col,
          row,
          zone,
          isRoad: true,
          landmark: null,
          label: col === row ? `Intersection ${col},${row}` : col === 3 || col === 7 ? 'North-South Ave' : 'Cross Street',
          owner: 'city',
          gangId: null,
          price: 0,
          rent: 0,
          heat: 10,
          rep: 0,
          height: 0,
          upgradeLevel: 0,
          isFront: false,
          hasGraffiti: false,
          isHome: false,
          variant: 0,
        });
        continue;
      }

      let label = '';
      let price = 260;
      let rent = 44;
      let height = 14;
      let heat = 12;
      let rep = 10;

      if (zone === 'hood') {
        label = `${pick(hoodNames, rng)}`;
        price = 180 + Math.floor(rng() * 140);
        rent = 34 + Math.floor(rng() * 24);
        height = 12 + Math.floor(rng() * 10);
        heat = 28 + Math.floor(rng() * 26);
        rep = 20 + Math.floor(rng() * 20);
      } else if (zone === 'commercial') {
        label = `${pick(commNames, rng)}`;
        price = 340 + Math.floor(rng() * 180);
        rent = 62 + Math.floor(rng() * 34);
        height = 14 + Math.floor(rng() * 12);
        heat = 16 + Math.floor(rng() * 16);
        rep = 14 + Math.floor(rng() * 16);
      } else if (zone === 'downtown') {
        label = `${pick(dtNames, rng)}`;
        price = 620 + Math.floor(rng() * 340);
        rent = 115 + Math.floor(rng() * 58);
        height = 30 + Math.floor(rng() * 30);
        heat = 16 + Math.floor(rng() * 20);
        rep = 18 + Math.floor(rng() * 16);
      } else {
        label = `${pick(subNames, rng)}`;
        price = 500 + Math.floor(rng() * 260);
        rent = 84 + Math.floor(rng() * 42);
        height = 10 + Math.floor(rng() * 8);
        heat = 4 + Math.floor(rng() * 8);
        rep = 6 + Math.floor(rng() * 10);
      }

      let gangId: GangId | null = null;
      if (!preset || (preset.owner !== 'city' && preset.landmark !== 'home')) {
        if (col <= 2 && row <= 2 && id !== '1,1') gangId = 'g4';
        else if (col >= 4 && col <= 6 && row <= 2) gangId = 'g1';
        else if (col <= 2 && row >= 4 && row <= 6) gangId = 'g3';
        else if (col >= 4 && col <= 6 && row >= 4 && row <= 6) gangId = 'g2';
        else if (col >= 8 && col <= 11 && row >= 4 && row <= 6) gangId = 'g5';
        else if (col >= 4 && col <= 6 && row >= 8 && row <= 10) gangId = 'g6';
      }

      tiles.push({
        id,
        col,
        row,
        zone,
        isRoad: false,
        landmark: preset?.landmark ?? null,
        label: preset?.label ?? `${label} ${col}${row}`,
        owner: preset?.owner ?? (gangId ?? null),
        gangId,
        price: preset ? preset.price : price,
        rent: preset ? preset.rent : rent,
        heat,
        rep,
        height: preset ? preset.height : height,
        upgradeLevel: 0,
        isFront: false,
        hasGraffiti: Boolean(gangId && rng() < 0.65),
        isHome: id === '1,1',
        variant: Math.floor(rng() * 4),
      });
    }
  }
  return tiles;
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
    gender === 'man'
      ? (overrides.facialHair ?? (rng() < 0.45 ? pick(FACIAL_HAIRS, rng) : 'none'))
      : 'none';
  const earrings =
    overrides.earrings ?? (gender === 'woman' ? rng() < 0.72 : gender === 'non-binary' ? rng() < 0.4 : rng() < 0.16);
  const goldChain = overrides.goldChain ?? (gangId ? rng() < 0.22 : false);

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
    gangId,
    crewRank: gangId ? 1 + Math.floor(rng() * 2) : 0,
    skinTone: overrides.skinTone ?? genSkin,
    heritage,
    traits,
    scars: overrides.scars ?? (group === 'rival' && rng() < 0.5 ? 1 : 0),
    bruises: 0,
    bond,
    romance: 0,
    engaged: false,
    grudge: overrides.grudge ?? (group === 'rival' ? 'tension' : 'none'),
    grudgeScore: overrides.grudgeScore ?? (group === 'rival' ? 28 : 0),
    alive: true,
    inPrison: false,
    prisonMonths: 0,
    hp: 100,
    tileId,
    rumor: pick(RUMOR_POOL, rng),
    age,
    shirtColor: group === 'family' ? '#293a32' : group === 'rival' ? '#382222' : group === 'coworker' ? '#222b38' : '#302e2a',
    glasses: overrides.glasses ?? (group === 'coworker' || rng() < 0.16),
    suit: overrides.suit ?? false,
    history: [{ turn: 1, date: 'Jan 2026', note: `Met around ${role}.` }],
    lastSeenTurn: 1,
    cutOff: false,
    isSecretBio: false,
    isChild: false,
    ...overrides,
    // Enforce gender invariants after spread so overrides can never put a beard on a woman
    gender,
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
  playerSurname?: string
): Npc[] {
  const originDef = ORIGINS.find((o) => o.id === origin) ?? ORIGINS[0];
  const npcs: Npc[] = [];
  const shareFamilySurname = origin !== 'adopted/foster' && Boolean(playerSurname?.trim());
  const famSurname = shareFamilySurname ? playerSurname!.trim() : undefined;

  originDef.familyRoles.forEach((role, i) => {
    const famGender = inferGenderFromRole(role, rng);
    npcs.push(
      createNpc(
        `npc_fam_${i + 1}`,
        role,
        'family',
        origin === 'older sibling only' && i === 0 ? gangs[2]?.id ?? null : null,
        '1,1',
        role === 'Grandma' ? 66 : role === 'Younger Sibling' ? 16 : role === 'Older Sister' || role === 'Older Brother' ? 23 : 42 - i * 2,
        clamp(originDef.bond - i * 5, 20, 90),
        rng,
        { gender: famGender, glasses: role === 'Grandma' },
        famSurname
      )
    );
  });

  npcs.push(createNpc('npc_homie_1', 'Day-One Homie', 'homie', null, '2,5', 19, 34, rng));
  npcs.push(createNpc('npc_homie_2', 'Barber Regular', 'homie', gangs[2]?.id ?? null, '1,5', 22, 28, rng));
  npcs.push(createNpc('npc_crew_contact', 'Bone Crew Scout', 'homie', gangs[1]?.id ?? null, '4,5', 24, 24, rng));
  npcs.push(createNpc('npc_coworker_1', 'Shop Contact', 'coworker', null, '5,5', 28, 16, rng, { glasses: true }));
  npcs.push(createNpc('npc_partner_pot', 'Local Singer', 'homie', null, '10,4', 20, 28, rng));
  npcs.push(
    createNpc('npc_rival_1', `${gangs[3]?.name ?? 'Brick Row'} Enforcer`, 'rival', gangs[3]?.id ?? 'g4', '0,2', 23, -34, rng, {
      grudge: 'beef',
      grudgeScore: 48,
      scars: 1,
    })
  );
  npcs.push(
    createNpc('npc_rival_2', `${gangs[0]?.name ?? 'Violet Nine'} Lookout`, 'rival', gangs[0]?.id ?? 'g1', '4,1', 21, -20, rng, {
      grudge: 'tension',
      grudgeScore: 26,
    })
  );

  return npcs;
}

export function createNewGameState(seed?: number, customCityName?: string, customGangs?: Gang[]): GameState {
  const worldSeed = seed ?? Math.floor(Math.random() * 900000 + 100000);
  const rng = createRng(worldSeed);
  const gangs: Gang[] = customGangs
    ? customGangs.map((g) => ({
        ...g,
        treasury: g.treasury ?? 1800 + Math.floor(rng() * 1800),
        aggression: g.aggression ?? Number((0.4 + rng() * 0.4).toFixed(2)),
        cohesion: g.cohesion ?? Number((0.65 + rng() * 0.3).toFixed(2)),
        relations: g.relations ?? {},
        shotCallerTurnsDown: g.shotCallerTurnsDown ?? 0,
      }))
    : DEFAULT_GANGS.map((g, i) => ({
        ...g,
        strength: 40 + Math.floor(rng() * 34),
        treasury: 1800 + Math.floor(rng() * 1800),
        aggression: Number((0.4 + rng() * 0.4).toFixed(2)),
        cohesion: Number((0.65 + rng() * 0.3).toFixed(2)),
        relations: {},
        heat: 10 + Math.floor(rng() * 20),
        relation: i === 2 ? 14 : i === 3 ? -18 : -2,
        grudge: i === 3 ? 'beef' : 'none',
        lastMove: 'Holding blocks steady.',
        leaderName: nameFromHeritage(generateHeritage(rng), rng, rng() < 0.78 ? 'man' : 'woman').name,
        shotCallerTurnsDown: 0,
        isActive: true,
      }));

  const tiles = buildCityTiles(rng);
  const heritage = generateHeritage(rng);
  const startGender: Gender = 'man';
  const look = nameFromHeritage(heritage, rng, startGender);
  const playerSurname = look.name.split(/\s+/).slice(-1)[0];
  const npcs = generateInitialNpcs('two-parent', gangs, rng, playerSurname);
  const openerNews = pick(WORLD_NEWS_POOL, rng);

  const initial: GameState = {
    version: 3,
    city: {
      name: customCityName?.trim() || pick(CITY_NAME_PRESETS, rng),
      seed: worldSeed,
      economy: 58,
      heatLevel: 20,
      bankApyPct: openerNews.modifier === 'rate_hike' ? 3 : 1,
      timeOfDay: 'night',
      policeSweepActive: openerNews.modifier === 'taskforce',
      activeModifier: openerNews.modifier,
      activeModifierLabel: `${openerNews.headline} (${openerNews.effectTag})`,
    },
    tiles,
    gangs,
    npcs,
    properties: [],
    player: {
      name: look.name,
      gender: startGender,
      origin: 'two-parent',
      heritage,
      heritageRevealed: true,
      dnaTestDone: false,
      skinTone: look.skinTone,
      hairStyle: pick(hairPoolForGender(startGender), rng),
      hairColor: '#171414',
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
      ageMonths: 0,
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
      tileCol: 1,
      tileRow: 1,
      homeTileId: '1,1',
      hasStarted: false,
      dead: false,
      causeOfDeath: '',
      timelineGen: 1,
      partnerNpcId: null,
      education: 'none',
      skills: defaultSkills(),
      enrolled: null,
      criminalRecord: [],
      conditions: [],
      loanDebt: 0,
      debtMonths: 0,
      evictionStrikes: 0,
      rentedTileId: null,
      cheatingCount: 0,
      activeMission: null,
    },
    prison: null,
    pendingTrial: null,
    newsWire: [
      {
        id: uid('nw'),
        turn: 1,
        month: 1,
        year: 2026,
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
    timeline_year: 2026,
    month: 1,
    pendingEvent: null,
    pendingAmbush: null,
    pendingEncounter: null,
    eventCooldowns: {},
    banners: [],
    lastSavedAt: null,
  };
  return seedAllGangNpcs(initial, createNpc, 3);
}

/* ============================================================================
   ARMORY & WEAPON ENGINE (Carry vs Home Stash + Ammo + Resale + Crafting)
   ============================================================================ */

export function createWeaponInstance(defId: string, origin: WeaponInstance['origin'] = 'pawn'): WeaponInstance | null {
  const def = WEAPON_CATALOG.find((w) => w.id === defId);
  if (!def) return null;
  return {
    id: uid('wep'),
    defId: def.id,
    name: def.name,
    kind: def.kind,
    damage: def.damage,
    ammo: def.maxAmmo,
    maxAmmo: def.maxAmmo,
    ammoCost: def.ammoCost,
    heatPenalty: def.heatPenalty,
    illegal: def.illegal,
    durability: 100,
    resale: def.resale,
    origin,
  };
}

export function getCarryWeapon(state: GameState): WeaponInstance | null {
  if (!state.player.carryWeaponId) return null;
  return state.player.weapons.find((w) => w.id === state.player.carryWeaponId) ?? null;
}

export function getKarmaPrice(base: number, karma: number, kind: 'clean' | 'plug'): number {
  if (kind === 'clean' && karma >= 25) return Math.max(10, Math.round(base * 0.8));
  if (kind === 'plug' && karma <= -25) return Math.max(20, Math.round(base * 0.85));
  return base;
}

export function damageCarryWeapon(
  state: GameState,
  wear: number,
  rng: () => number
): { jammed: boolean; broke: boolean; name?: string } {
  const w = getCarryWeapon(state);
  if (!w) return { jammed: false, broke: false };
  w.durability = clamp((w.durability ?? 100) - wear, 0, 100);
  const jammed = w.durability < 30 && rng() < 0.35;
  if (w.durability <= 0) {
    const brokenName = w.name;
    state.player.weapons = state.player.weapons.filter((x) => x.id !== w.id);
    state.player.carryWeaponId = null;
    return { jammed: true, broke: true, name: brokenName };
  }
  return { jammed, broke: false, name: w.name };
}

export function damageActiveVehicle(state: GameState, wear: number): void {
  const v = state.player.vehicles.find((x) => x.id === state.player.activeVehicleId && !x.impounded);
  if (!v) return;
  v.condition = clamp((v.condition ?? 100) - wear, 0, 100);
}

export function buyWeapon(prev: GameState, defId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No street armory access while locked up.' };
  const def = WEAPON_CATALOG.find((w) => w.id === defId);
  if (!def || def.source === 'prison') return { state: prev, ok: false, msg: 'Unavailable.' };
  const price = getKarmaPrice(def.price, prev.player.karma ?? 0, def.source === 'plug' ? 'plug' : 'clean');
  if (prev.player.cash < price) return { state: prev, ok: false, msg: `Need $${price} street cash.` };
  const next = structuredClone(prev);
  const inst = createWeaponInstance(defId, def.source === 'plug' ? 'plug' : 'pawn');
  if (!inst) return { state: prev, ok: false, msg: 'Error creating item.' };
  next.player.cash -= price;
  next.player.weapons.push(inst);
  if (!next.player.carryWeaponId) next.player.carryWeaponId = inst.id;
  if (def.illegal) next.player.heat = clamp(next.player.heat + 6, 0, 100);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: def.source === 'plug' ? 'Back-Alley Plug' : 'Goldline Pawn Shop',
    title: `Picked Up ${def.name}`,
    body: def.illegal
      ? `Wrapped in a dark rag behind the freight door${price < def.price ? ' (street rep discount)' : ''}. Careful keeping it in Carry during sweeps.`
      : `Bought over the glass counter at Goldline Pawn.`,
    deltas: [{ label: `-$${price}`, tone: 'neg' }, { label: `dmg ${def.damage}`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Acquired ${def.name}.` };
}

export function repairWeapon(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No armory bench inside county.' };
  const w = prev.player.weapons.find((x) => x.id === weaponId);
  if (!w) return { state: prev, ok: false, msg: 'Weapon not found.' };
  const dur = w.durability ?? 100;
  if (dur >= 100) return { state: prev, ok: false, msg: 'Already at 100% condition.' };
  const baseFee = Math.max(15, Math.round((100 - dur) * 0.45));
  const fee = getKarmaPrice(baseFee, prev.player.karma ?? 0, 'clean');
  if (prev.player.cash < fee) return { state: prev, ok: false, msg: `Need $${fee} cash to clean & repair.` };
  const next = structuredClone(prev);
  const nw = next.player.weapons.find((x) => x.id === weaponId)!;
  next.player.cash -= fee;
  nw.durability = 100;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Goldline Pawn Bench',
    title: `Serviced ${nw.name}`,
    body: 'Cleaned barrel, oiled springs, and restored reliability to 100%.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '100% cond', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nw.name} restored to 100%.` };
}

export function sellWeapon(prev: GameState, weaponId: string): GameState {
  if (prev.prison) return prev;
  const next = structuredClone(prev);
  const w = next.player.weapons.find((x) => x.id === weaponId);
  if (!w) return prev;
  const payout = Math.max(10, Math.round(w.resale * clamp((w.durability ?? 100) / 100, 0.35, 1)));
  next.player.weapons = next.player.weapons.filter((x) => x.id !== weaponId);
  if (next.player.carryWeaponId === weaponId) next.player.carryWeaponId = null;
  next.player.cash += payout;
  next.player.peakCash = Math.max(next.player.peakCash, next.player.cash + next.player.bank);
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Goldline Pawn Shop',
    title: `Sold ${w.name}`,
    body: 'Counter clerk slid bills under the tray, no ID asked.',
    deltas: [{ label: `+$${payout}`, tone: 'pos' }],
  });
  return next;
}

export function reloadWeapon(prev: GameState, weaponId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'No ammo reloading while locked up.' };
  const next = structuredClone(prev);
  const w = next.player.weapons.find((x) => x.id === weaponId);
  if (!w || w.maxAmmo <= 0) return { state: prev, ok: false, msg: 'No ammo needed.' };
  if (w.ammo >= w.maxAmmo) return { state: prev, ok: false, msg: 'Already loaded.' };
  if (next.player.cash < w.ammoCost) return { state: prev, ok: false, msg: `Need $${w.ammoCost} for shells.` };
  next.player.cash -= w.ammoCost;
  w.ammo = w.maxAmmo;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Back Room',
    title: `Reloaded ${w.name}`,
    body: `Loaded ${w.maxAmmo} fresh rounds.`,
    deltas: [{ label: `-$${w.ammoCost}`, tone: 'neg' }, { label: `${w.ammo}/${w.maxAmmo} ammo`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: 'Reloaded.' };
}

export function setCarryWeapon(prev: GameState, weaponId: string | null): GameState {
  if (prev.prison) return prev;
  const next = structuredClone(prev);
  next.player.carryWeaponId = weaponId;
  return next;
}

/* ============================================================================
   VEHICLES GARAGE & BUSINESS FRONTS ENGINE
   ============================================================================ */

export function buyVehicle(prev: GameState, defId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot buy vehicles while locked up.' };
  const def = VEHICLE_CATALOG.find((v) => v.id === defId);
  if (!def) return { state: prev, ok: false, msg: 'Unknown vehicle.' };
  const funds = prev.player.cash + prev.player.bank;
  if (funds < def.price) return { state: prev, ok: false, msg: `Need $${def.price - funds} more.` };
  const next = structuredClone(prev);
  const fromBank = Math.min(next.player.bank, def.price);
  next.player.bank -= fromBank;
  next.player.cash -= def.price - fromBank;
  const vRec = {
    id: uid('veh'),
    defId: def.id,
    name: def.name,
    value: def.resale,
    speedBonus: def.speedBonus,
    escapeBonus: def.escapeBonus,
    cloutBonus: def.cloutBonus,
    condition: 100,
    tuneLevel: 0,
    impounded: false,
  };
  next.player.vehicles.push(vRec);
  next.player.activeVehicleId = vRec.id;
  next.player.hasCar = true;
  next.player.clout += def.cloutBonus;
  next.banners.unshift({ id: uid('bn'), title: 'New Whip', detail: def.name, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'Main St Auto Shop',
    title: `Bought ${def.name}`,
    body: 'Picked up keys and fresh plates. Faster transit and stronger ambush escapes.',
    deltas: [{ label: `-$${def.price}`, tone: 'neg' }, { label: `+${def.cloutBonus} clout`, tone: 'gold' }],
  });
  return { state: next, ok: true, msg: `Bought ${def.name}.` };
}

export function repairVehicle(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first ($240).' };
  const cond = v.condition ?? 100;
  if (cond >= 100) return { state: prev, ok: false, msg: 'Vehicle already mint.' };
  const fee = Math.max(25, Math.round((100 - cond) * 0.95));
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} for auto bay repair.` };
  const next = structuredClone(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.condition = 100;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Main St Auto Shop',
    title: `Repaired ${nv.name}`,
    body: 'Pulled dents, swapped fresh tires, and restored the frame cleanly.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '100% cond', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nv.name} fixed to 100%.` };
}

export function tuneVehicle(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { state: prev, ok: false, msg: 'Vehicle not found.' };
  if (v.impounded) return { state: prev, ok: false, msg: 'Reclaim vehicle from Impound first.' };
  const lvl = v.tuneLevel ?? 0;
  if (lvl >= 2) return { state: prev, ok: false, msg: 'Engine & exhaust already maxed (Stage 2).' };
  const fee = 220;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} for Stage ${lvl + 1} tune.` };
  const next = structuredClone(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.tuneLevel = (nv.tuneLevel ?? 0) + 1;
  nv.speedBonus += 1;
  nv.escapeBonus += 7;
  nv.cloutBonus += 8;
  nv.value += 95;
  next.player.clout += 8;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'life',
    location: 'Main St Auto Shop',
    title: `Tuned ${nv.name} (Stage ${nv.tuneLevel})`,
    body: 'Bolted intake, fresh injectors, and staggered rubber. Faster corner exits and race odds.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: '+1 speed', tone: 'blue' }, { label: '+7% esc', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `${nv.name} tuned to Stage ${nv.tuneLevel}!` };
}

export function reclaimImpound(prev: GameState, vehicleId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Cannot clear impound while locked up.' };
  const v = prev.player.vehicles.find((x) => x.id === vehicleId);
  if (!v || !v.impounded) return { state: prev, ok: false, msg: 'Vehicle not impounded.' };
  const fee = 240;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} tow & lot release fee.` };
  const next = structuredClone(prev);
  const nv = next.player.vehicles.find((x) => x.id === vehicleId)!;
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  nv.impounded = false;
  next.player.activeVehicleId = nv.id;
  next.player.hasCar = true;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: 'City Impound / Main St Auto',
    title: `Reclaimed ${nv.name} From Impound`,
    body: 'Paid off the tow boot and drove back onto Commercial.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'keys restored', tone: 'pos' }],
  });
  return { state: next, ok: true, msg: `Reclaimed ${nv.name}!` };
}

export function sellVehicle(prev: GameState, vehicleId: string): GameState {
  if (prev.prison) return prev;
  const next = structuredClone(prev);
  const v = next.player.vehicles.find((x) => x.id === vehicleId);
  if (!v || v.impounded) return prev;
  const payout = Math.max(50, Math.round(v.value * clamp((v.condition ?? 100) / 100, 0.4, 1)));
  next.player.vehicles = next.player.vehicles.filter((x) => x.id !== vehicleId);
  next.player.cash += payout;
  if (next.player.activeVehicleId === vehicleId) {
    const validNext = next.player.vehicles.find((x) => !x.impounded);
    next.player.activeVehicleId = validNext?.id ?? null;
    next.player.hasCar = Boolean(next.player.activeVehicleId);
  }
  return next;
}

export function togglePropertyFront(prev: GameState, tileId: string): { state: GameState; ok: boolean; msg: string } {
  if (prev.prison) return { state: prev, ok: false, msg: 'Locked in county.' };
  const pr = prev.properties.find((x) => x.tileId === tileId);
  if (!pr) return { state: prev, ok: false, msg: 'Property not owned.' };
  if (pr.isFront) return { state: prev, ok: false, msg: 'Already operating as a Business Front.' };
  const fee = 180;
  if (prev.player.cash + prev.player.bank < fee) return { state: prev, ok: false, msg: `Need $${fee} setup filing fee.` };
  const next = structuredClone(prev);
  const fromBank = Math.min(next.player.bank, fee);
  next.player.bank -= fromBank;
  next.player.cash -= fee - fromBank;
  const nPr = next.properties.find((x) => x.tileId === tileId)!;
  const nTile = next.tiles.find((t) => t.id === tileId);
  nPr.isFront = true;
  if (nTile) nTile.isFront = true;
  next.banners.unshift({ id: uid('bn'), title: 'Business Front Live', detail: `${nPr.label}: clean bank deposits unlocked`, tone: 'blue' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'money',
    location: nPr.label,
    title: `Opened Front: ${nPr.label}`,
    body: 'Registered an LLC and cash register receipts. Bank deposits waive the 12% clean fee and shave -3 heat/mo.',
    deltas: [{ label: `-$${fee}`, tone: 'neg' }, { label: 'clean deposits', tone: 'blue' }],
  });
  return { state: next, ok: true, msg: `${nPr.label} is now an active Business Front!` };
}

/* ============================================================================
   REALISTIC MULTI-PATH GANG INITIATION ENGINE
   ============================================================================ */

export function attemptJoinGang(prev: GameState, gangId: GangId): { state: GameState; ok: boolean; msg: string } {
  if (prev.player.gangId === gangId) return { state: prev, ok: false, msg: 'Already flagged with this crew.' };
  if (prev.prison) return { state: prev, ok: false, msg: 'Handle prison gang politics inside.' };

  const next = structuredClone(prev);
  const p = next.player;
  const g = next.gangs.find((x) => x.id === gangId);
  if (!g) return { state: prev, ok: false, msg: 'Crew not found.' };
  const rng = createRng(next.city.seed + next.turn * 89 + p.clout);

  const info = INITIATION_LABELS[g.initiationType];

  // If leaving an existing gang first, apply consequence
  if (p.gangId) {
    const oldG = next.gangs.find((x) => x.id === p.gangId);
    if (oldG) {
      oldG.grudge = 'beef';
      oldG.relation = clamp(oldG.relation - 30, -100, 100);
    }
  }

  if (g.initiationType === 'jump_in') {
    const dmg = 18 + Math.floor(rng() * 18);
    p.hp = clamp(p.hp - dmg, 1, p.maxHp);
    p.bruises = Math.min(3, p.bruises + 2);
    if (p.hp < 55 && p.scars < 3) p.scars += 1;
    p.gangId = g.id;
    p.streetRankIndex = 1;
    p.clout += 18;
    p.heat = clamp(p.heat + 12, 0, 100);
    p.activeInitiation = null;
    next.banners.unshift({ id: uid('bn'), title: `Jumped Into ${g.name}`, detail: 'Earned colors on concrete.', tone: 'brick' });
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
      deltas: [{ label: `-${dmg} hp`, tone: 'neg' }, { label: '+18 clout', tone: 'gold' }, { label: g.tag, tone: 'purple' }],
    });
    return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: `Survived the jump-in! Joined ${g.name}.` };
  }

  if (g.initiationType === 'vouch') {
    const sponsor = next.npcs.find((n) => n.alive && n.gangId === g.id && n.bond >= 40);
    if (!sponsor) {
      p.activeInitiation = { gangId: g.id, type: 'vouch', progress: 0, target: 40, label: `Build +40 bond with a ${g.name} member` };
      return { state: next, ok: false, msg: `Need a ${g.name} sponsor at +40 bond first.` };
    }
    p.gangId = g.id;
    p.streetRankIndex = 1;
    p.clout += 12;
    p.activeInitiation = null;
    next.banners.unshift({ id: uid('bn'), title: `Vouched Into ${g.name}`, detail: `Sponsored by ${sponsor.name}.`, tone: 'emerald' });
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
      deltas: [{ label: g.tag, tone: 'pos' }, { label: '+12 clout', tone: 'gold' }],
    });
    return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: `${sponsor.name} vouched you into ${g.name}!` };
  }

  if (g.initiationType === 'clout') {
    if (p.clout < 40) {
      p.activeInitiation = { gangId: g.id, type: 'clout', progress: p.clout, target: 40, label: `Reach 40 clout for ${g.name}` };
      return { state: next, ok: false, msg: `${info.name}: reach 40 clout first (${p.clout}/40).` };
    }
    p.gangId = g.id;
    p.streetRankIndex = 1;
    p.clout += 10;
    p.activeInitiation = null;
    next.banners.unshift({ id: uid('bn'), title: `Inducted: ${g.name}`, detail: 'Rep spoke loud enough.', tone: 'purple' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'gang',
      location: `${g.name} Corner`,
      title: `Earned Colors With ${g.name}`,
      body: 'Your name already echoed across Commercial. Seniors skipped the jumping and passed you a clean bandana.',
      deltas: [{ label: g.tag, tone: 'purple' }, { label: '+10 clout', tone: 'gold' }],
    });
    return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: `Inducted into ${g.name}!` };
  }

  // tax_run
  const hasCar = p.vehicles.length > 0;
  if (!hasCar && p.cash < 180) {
    p.activeInitiation = { gangId: g.id, type: 'tax_run', progress: p.cash, target: 180, label: `Bring $180 cut or own a whip for ${g.name}` };
    return { state: next, ok: false, msg: 'Need $180 buy-in cash or an owned vehicle.' };
  }
  if (!hasCar) p.cash -= 180;
  p.gangId = g.id;
  p.streetRankIndex = 1;
  p.clout += 12;
  p.activeInitiation = null;
  next.banners.unshift({ id: uid('bn'), title: `Joined ${g.name}`, detail: hasCar ? 'Whip earned your seat.' : 'Dropped $180 tribute.', tone: 'gold' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'gang',
    location: `${g.name} Lot`,
    title: `Bought Into ${g.name}`,
    body: hasCar ? 'Pulling up with your own keys convinced the crew you move smart.' : 'Dropped $180 cleanly on the hood and earned runner status.',
    deltas: [{ label: g.tag, tone: 'gold' }, ...(hasCar ? [] : [{ label: '-$180', tone: 'neg' as const }])],
  });
  return { state: ensureGangRoster(next, createNpc, 6), ok: true, msg: `Joined ${g.name}!` };
}

export function stepDownFromGang(prev: GameState): GameState {
  if (!prev.player.gangId) return prev;
  const next = structuredClone(prev);
  const g = next.gangs.find((x) => x.id === next.player.gangId);
  if (g) {
    g.grudge = 'tension';
    g.relation = clamp(g.relation - 24, -100, 100);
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
  next.player.gangId = null;
  next.player.streetRankIndex = 0;
  next.player.clout = Math.max(0, next.player.clout - 14);
  return next;
}

/* ============================================================================
   COURT TRIAL & FULL PRISON CONSOLE ENGINE
   ============================================================================ */

export function createPrisonState(months: number, rng: () => number, playerGender: Gender = 'man'): PrisonState {
  const cellmateGender: Gender = playerGender === 'woman' ? 'woman' : 'man';
  const h = generateHeritage(rng);
  const mate = nameFromHeritage(h, rng, cellmateGender);
  return {
    monthsLeft: Math.max(1, months),
    totalSentence: Math.max(1, months),
    goodBehavior: 50,
    gangId: 'none',
    jobId: 'none',
    solitaryMonths: 0,
    hasShank: false,
    cellmateName: mate.name,
    cellmateGender,
    cellmateBond: 22,
    cellmateSkin: mate.skinTone,
    cellmateHair: pick(hairPoolForGender(cellmateGender), rng),
    cellmateHairColor: pick(NATURAL_HAIR_COLORS, rng),
    appealUsed: false,
    commissaryBalance: 35,
  };
}

export function resolveCourtTrial(
  prev: GameState,
  choice: 'public_defender' | 'private_lawyer' | 'bail' | 'plead_guilty'
): GameState {
  const trial = prev.pendingTrial;
  if (!trial) return prev;
  const next = structuredClone(prev);
  const p = next.player;
  const rng = createRng(next.city.seed + next.turn * 179);

  if (choice === 'bail') {
    if (p.cash + p.bank < trial.bailAmount) return prev;
    const fromBank = Math.min(p.bank, trial.bailAmount);
    p.bank -= fromBank;
    p.cash -= trial.bailAmount - fromBank;
    p.heat = clamp(p.heat - 18, 0, 100);
    next.pendingTrial = null;
    next.banners.unshift({ id: uid('bn'), title: 'Posted Bail', detail: 'Walked out pending review.', tone: 'emerald' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'County Courthouse',
      title: 'Posted Bond',
      body: `Paid $${trial.bailAmount} bail and stepped down the marble steps free.`,
      deltas: [{ label: `-$${trial.bailAmount}`, tone: 'neg' }, { label: '-18 heat', tone: 'pos' }],
    });
    return next;
  }

  let months = trial.baseMonths;
  let beatCase = false;
  let fee = 0;
  const lawSkillBonus = (p.skills?.law ?? 0) * 0.0045;
  const karmaLawMod = (p.karma ?? 0) >= 25 ? 0.08 : (p.karma ?? 0) <= -30 ? -0.06 : 0;
  const recordPenalty = Math.min(0.2, (p.criminalRecord?.length ?? 0) * 0.04);

  if (choice === 'private_lawyer') {
    fee = getKarmaPrice(260, p.karma ?? 0, 'clean');
    if (p.cash + p.bank >= fee) {
      const fromBank = Math.min(p.bank, fee);
      p.bank -= fromBank;
      p.cash -= fee - fromBank;
      beatCase = rng() < clamp(0.75 - trial.evidence * 0.005 + lawSkillBonus + karmaLawMod - recordPenalty, 0.2, 0.86);
      months = Math.max(1, Math.round(months * 0.5));
    }
  } else if (choice === 'public_defender') {
    beatCase = rng() < clamp(0.32 - trial.evidence * 0.003 + lawSkillBonus * 0.8 + karmaLawMod - recordPenalty * 0.5, 0.08, 0.45);
  } else {
    months = Math.max(1, Math.round(months * 0.7));
  }

  next.pendingTrial = null;
  if (beatCase) {
    p.heat = clamp(p.heat - 24, 0, 100);
    next.banners.unshift({ id: uid('bn'), title: 'Case Dismissed', detail: 'Beat the charge!', tone: 'emerald' });
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'Courtroom 4B',
      title: 'Case Dismissed',
      body: choice === 'private_lawyer' ? 'Defense tore holes in the affidavit and the judge struck it out.' : 'Key witness never showed up. Charges dropped.',
      deltas: [...(fee ? [{ label: `-$${fee}`, tone: 'neg' as const }] : []), { label: 'free', tone: 'pos' }],
    });
    return next;
  }

  p.arrests += 1;
  p.prisonMonths = months;
  if (!Array.isArray(p.criminalRecord)) p.criminalRecord = [];
  if (!p.criminalRecord.includes(trial.charge)) p.criminalRecord.push(trial.charge);
  next.prison = createPrisonState(months, rng, p.gender);
  next.banners.unshift({ id: uid('bn'), title: 'Sentenced', detail: `${months} months County Pod B`, tone: 'brick' });
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: 'Courtroom 4B',
    title: `Gavel Dropped — ${months} Months`,
    body: `Judge stamped ${months} months on ${trial.charge}. Orange jumpsuit issued downstairs.`,
    deltas: [{ label: `${months}m county`, tone: 'heat' }, ...(fee ? [{ label: `-$${fee}`, tone: 'neg' as const }] : [])],
  });
  return next;
}

export type PrisonActionId =
  | 'yard_gym'
  | 'commissary_food'
  | 'commissary_fresh'
  | 'infirmary_visit'
  | 'infirmary_psych'
  | 'infirmary_rehab'
  | 'craft_shank'
  | 'cellmate_talk'
  | 'cellmate_fight'
  | 'file_appeal'
  | 'attempt_escape'
  | 'job_kitchen'
  | 'job_laundry'
  | 'job_library'
  | 'gang_south'
  | 'gang_iron'
  | 'gang_east';

export function executePrisonAction(prev: GameState, action: PrisonActionId): GameState {
  if (!prev.prison) return prev;
  const next = structuredClone(prev);
  const pr = next.prison!;
  const p = next.player;
  const rng = createRng(next.city.seed + next.turn * 61 + Math.floor(Math.random() * 999));
  const emergencyTriage = action === 'infirmary_visit' && p.hp <= 30;

  if (pr.solitaryMonths > 0 && action !== 'attempt_escape' && !emergencyTriage) {
    next.feed.unshift({
      id: uid('f'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'law',
      location: 'Solitary Box',
      title: 'Locked in Solitary',
      body: `Steel slot stays shut for ${pr.solitaryMonths} more month(s). Advance turns, wait for emergency medical triage (HP ≤ 30), or risk a fence run.`,
      deltas: [{ label: 'restricted', tone: 'heat' }],
    });
    return next;
  }

  let title = '';
  let body = '';
  const deltas: StatDelta[] = [];
  const isSouth = pr.gangId === 'south_yard';
  const isIron = pr.gangId === 'iron_block';
  const isEast = pr.gangId === 'east_pod';

  if (action === 'yard_gym') {
    if (!p.body) p.body = defaultBodyState();
    const mGroup = pick(['chest', 'lats', 'arms', 'legs', 'core'] as const, rng);
    const stim = isSouth ? 3.4 : 2.4;
    p.body.pending[mGroup] = Number(((p.body.pending[mGroup] ?? 0) + stim).toFixed(1));
    p.body.fatigue = clamp(p.body.fatigue + 12, 0, 100);
    p.maxHp = Math.min(130, p.maxHp + 1);
    p.hp = clamp(p.hp + 4, 0, p.maxHp);
    p.clout += 4;
    p.food = clamp(p.food - 8, 0, 100);
    title = 'Pushed Iron on the Yard';
    body = `Worked ${mGroup} on dip bars in the cold drizzle${isSouth ? ' with South Yard heavyweights spotting' : ''} until guards blew the whistle.`;
    deltas.push({ label: `+${mGroup} stim`, tone: 'pos' }, { label: '+4 clout', tone: 'gold' });
  } else if (action === 'commissary_food') {
    const cost = isIron ? 11 : 15;
    if (pr.commissaryBalance < cost) return prev;
    pr.commissaryBalance -= cost;
    p.food = clamp(p.food + 35, 0, 100);
    p.stress = clamp(p.stress - 10, 0, 100);
    title = 'Commissary Ramen & Honeybuns';
    body = `Hot water cup inside the cell eased the night hunger${isIron ? ' (Iron Block discount)' : ''}.`;
    deltas.push({ label: `-$${cost} comm`, tone: 'neg' }, { label: '+35 food', tone: 'pos' });
  } else if (action === 'commissary_fresh') {
    const cost = isIron ? 8 : 12;
    if (pr.commissaryBalance < cost) return prev;
    pr.commissaryBalance -= cost;
    p.fresh = 85;
    title = 'Soap & Deodorant Pack';
    body = `Kept yourself sharp inside Pod B${isIron ? ' (Iron Block discount)' : ''}.`;
    deltas.push({ label: `-$${cost} comm`, tone: 'neg' }, { label: 'fresh 85', tone: 'blue' });
  } else if (action === 'infirmary_visit') {
    const isEmergency = p.hp <= 45;
    const fee = isEmergency ? 0 : 15;
    if (!isEmergency && pr.commissaryBalance < fee) return prev;
    pr.commissaryBalance -= fee;
    const heal = isEmergency ? 34 : 26;
    p.hp = clamp(p.hp + heal, 0, p.maxHp);
    p.bruises = Math.max(0, p.bruises - 2);
    const phys = (p.conditions ?? []).filter((c) => c.kind === 'physical');
    let treatedNames: string[] = [];
    if (phys.length > 0) {
      for (const c of phys) {
        if (c.treated && (c.id === 'cold' || c.id === 'flu')) {
          p.conditions = (p.conditions ?? []).filter((x) => x.id !== c.id);
          treatedNames.push(`${c.label} cleared`);
        } else {
          c.treated = true;
          treatedNames.push(`${c.label} medicated`);
        }
      }
    }
    title = isEmergency ? 'Emergency Triage at County Infirmary' : 'Sick Call — County Infirmary';
    body = treatedNames.length > 0
      ? `Nurse checked vitals, patched cuts, and dispensed meds (${treatedNames.join(', ')}).`
      : 'Infirmary nurse cleaned bruises, ran vitals, and handed over painkillers and gauze.';
    deltas.push(
      ...(fee > 0 ? [{ label: `-$${fee} comm`, tone: 'neg' as const }] : [{ label: 'emergency free', tone: 'blue' as const }]),
      { label: `+${heal} hp`, tone: 'pos' }
    );
    if (treatedNames.length > 0) deltas.push({ label: 'meds given', tone: 'blue' });
  } else if (action === 'infirmary_psych') {
    const fee = p.stress >= 70 ? 0 : 10;
    if (fee > 0 && pr.commissaryBalance < fee) return prev;
    pr.commissaryBalance -= fee;
    p.stress = clamp(p.stress - 24, 0, 100);
    if (isEast) pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
    const mental = (p.conditions ?? []).find((c) => c.kind === 'mental');
    let note = 'Talked through the bid with the county pod counselor.';
    if (mental) {
      if (mental.treated) {
        p.conditions = (p.conditions ?? []).filter((c) => c.id !== mental.id);
        note = `Follow-up psych session helped you clear ${mental.label}.`;
        deltas.push({ label: `${mental.label} cleared`, tone: 'pos' });
      } else {
        mental.treated = true;
        note = `Counselor started a care plan for ${mental.label}. One more visit clears it.`;
        deltas.push({ label: `${mental.label} treated`, tone: 'blue' });
      }
    }
    title = 'County Psych / Counselor Check-In';
    body = note;
    deltas.unshift(
      ...(fee > 0 ? [{ label: `-$${fee} comm`, tone: 'neg' as const }] : [{ label: 'crisis free', tone: 'blue' as const }]),
      { label: '-24 stress', tone: 'pos' }
    );
  } else if (action === 'infirmary_rehab') {
    if (!p.injuries) p.injuries = [];
    const active = p.injuries.filter((i) => i.monthsLeft > 0);
    if (active.length === 0) return prev;
    const fee = isIron ? 16 : 20;
    if (pr.commissaryBalance < fee) return prev;
    pr.commissaryBalance -= fee;
    for (const inj of active) {
      inj.rehabbed = true;
      inj.monthsLeft = Math.max(0, inj.monthsLeft - 2);
    }
    p.injuries = p.injuries.filter((i) => i.monthsLeft > 0 || i.permanent);
    title = 'Infirmary Brace & Injury Rehab';
    body = 'County medic braced active injuries and issued ice packs (-2m healing time, prevents permanent wear).';
    deltas.push({ label: `-$${fee} comm`, tone: 'neg' }, { label: '-2m injury recovery', tone: 'pos' });
  } else if (action === 'craft_shank') {
    if (rng() < (isIron ? 0.16 : 0.34)) {
      pr.solitaryMonths = 2;
      pr.monthsLeft += 2;
      pr.goodBehavior = clamp(pr.goodBehavior - 22, 0, 100);
      title = 'Caught During Shakedown!';
      body = 'COs tossed the bunk and found sharpened metal under the mattress. Sent straight to Solitary (+2m).';
      deltas.push({ label: '2m solitary', tone: 'neg' }, { label: '+2m sentence', tone: 'heat' });
    } else {
      pr.hasShank = true;
      const shank = createWeaponInstance('shank', 'crafted');
      if (shank) {
        p.weapons.push(shank);
        p.carryWeaponId = shank.id;
      }
      title = 'Crafted Prison Shank';
      body = `Filed scrap metal down inside a rolled towel${isIron ? ' with Iron Block lookout cover' : ''} and tucked it tight.`;
      deltas.push({ label: '+Prison Shank', tone: 'gold' });
    }
  } else if (action === 'cellmate_talk') {
    pr.cellmateBond = clamp(pr.cellmateBond + 16, -100, 100);
    p.stress = clamp(p.stress - 8, 0, 100);
    if (isEast) pr.goodBehavior = clamp(pr.goodBehavior + 4, 0, 100);
    title = `Talked With ${pr.cellmateName}`;
    body = 'Traded stories about outside neighborhoods while lights buzzed low.';
    deltas.push({ label: '+16 bond', tone: 'pos' });
  } else if (action === 'cellmate_fight') {
    const win = rng() < 0.55 + (pr.hasShank ? 0.25 : 0) + (isSouth ? 0.18 : 0);
    p.hp = clamp(p.hp - (win ? 10 : 22), 0, p.maxHp);
    if (!win && rng() < 0.4) {
      if (!p.injuries) p.injuries = [];
      const inj = createInjury('fight', rng);
      p.injuries.push(inj);
      deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
    }
    pr.cellmateBond = -60;
    p.clout += win ? 14 : 2;
    pr.solitaryMonths = win && rng() < 0.5 ? 1 : 0;
    title = win ? `Dropped ${pr.cellmateName}` : 'Brawl on Pod Floor';
    body = 'COs broke it up fast with pepper spray hanging in the air.';
    deltas.push({ label: win ? '+14 clout' : '-22 hp', tone: win ? 'gold' : 'neg' });
    if (p.hp <= 0) {
      p.dead = true;
      p.causeOfDeath = `Killed in a County pod brawl with ${pr.cellmateName}`;
      recordDeath(next);
    }
  } else if (action === 'file_appeal') {
    if (pr.appealUsed) return prev;
    pr.appealUsed = true;
    const lawBonus = (p.skills?.law ?? 0) * 0.004;
    const karmaBonus = (p.karma ?? 0) >= 25 ? 0.08 : 0;
    const ok = rng() < clamp((pr.goodBehavior >= 60 ? 0.46 : 0.24) + lawBonus + karmaBonus, 0.15, 0.78);
    if (ok) {
      next.prison = null;
      p.prisonMonths = 0;
      p.heat = clamp(p.heat - 20, 0, 100);
      const cw = p.carryWeaponId ? p.weapons.find((w) => w.id === p.carryWeaponId) : undefined;
      if (cw && cw.defId === 'shank' && cw.origin === 'crafted') p.carryWeaponId = null;
      p.weapons = p.weapons.filter((w) => !(w.defId === 'shank' && w.origin === 'crafted'));
      next.banners.unshift({ id: uid('bn'), title: 'Appeal Won', detail: 'Walked free early!', tone: 'emerald' });
      title = 'Appeal Granted!';
      body = 'Appellate court tossed the sentencing enhancement and cleared you out through property gate.';
      deltas.push({ label: 'free', tone: 'pos' });
    } else {
      title = 'Appeal Denied';
      body = 'Stamped DENIED without a hearing. Finish out the bid.';
      deltas.push({ label: 'denied', tone: 'neg' });
    }
  } else if (action === 'attempt_escape') {
    const escOdds = 0.26 + (pr.hasShank ? 0.08 : 0) + (isSouth ? 0.12 : 0) + (isIron ? 0.1 : 0);
    if (rng() < escOdds) {
      next.prison = null;
      p.prisonMonths = 0;
      p.wantedFugitive = true;
      p.heat = 90;
      p.clout += 35;
      next.banners.unshift({ id: uid('bn'), title: 'ESCAPED!', detail: 'Wanted fugitive across the city!', tone: 'brick' });
      title = 'Slipped the Fence!';
      body = 'Ducked inside the morning laundry truck and rolled out past the south tower. Every cruiser knows your face now.';
      deltas.push({ label: 'escaped', tone: 'gold' }, { label: 'wanted', tone: 'heat' });
    } else {
      pr.solitaryMonths = 3;
      pr.monthsLeft += 5;
      p.hp = clamp(p.hp - 18, 1, p.maxHp);
      title = 'Escape Blown!';
      body = 'Tower light caught you halfway over razor wire. Dragged straight into Solitary (+5m sentence).';
      deltas.push({ label: '+5m sentence', tone: 'neg' }, { label: '3m solitary', tone: 'heat' });
    }
  } else if (action.startsWith('job_')) {
    const jid = action.replace('job_', '') as PrisonJobId;
    pr.jobId = jid;
    const def = PRISON_JOBS.find((j) => j.id === jid);
    title = `Took ${def?.label ?? jid} Job`;
    body = `Pays +$${def?.pay ?? 20}/mo commissary & boosts good behavior.`;
    deltas.push({ label: def?.label ?? jid, tone: 'blue' });
  } else if (action.startsWith('gang_')) {
    const gid: PrisonGangId = action === 'gang_south' ? 'south_yard' : action === 'gang_iron' ? 'iron_block' : 'east_pod';
    pr.gangId = gid;
    const gDef = PRISON_GANGS.find((x) => x.id === gid);
    p.clout += 8;
    title = `Ran With ${gDef?.name ?? gid}`;
    body = gDef?.perk ?? 'Yard protection active.';
    deltas.push({ label: gDef?.name ?? gid, tone: 'purple' });
  }

  p.prisonMonths = next.prison?.monthsLeft ?? 0;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: 'law',
    location: action.startsWith('infirmary_') ? 'County Infirmary' : 'County Pod B',
    title,
    body,
    deltas,
  });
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
  | 'lay_low_clean';

export function executeLifeActivity(prev: GameState, act: LifeActivityId): GameState {
  if (prev.prison) return prev;
  const next = structuredClone(prev);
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
      p.cash >= fee ? (p.cash -= fee) : (p.bank -= fee);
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
      p.cash >= fee ? (p.cash -= fee) : (p.bank -= fee);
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
      const sales = Math.round((45 + Math.floor(rng() * 90) + (p.skills?.music ?? 0) * 1.4) * studioMod);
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
      if (rng() < 0.46 + wepBonus + streetBonus + techBonus * 0.75) {
        const haul = 220 + Math.floor(rng() * 280);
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
      if (rng() < 0.4 + (p.hasCar ? 0.1 : 0) + streetBonus + techBonus) {
        const haul = 340 + Math.floor(rng() * 380);
        p.cash += haul;
        p.heat = clamp(p.heat + 26, 0, 100);
        p.clout += 16;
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
      if (carry.ammo > 0) carry.ammo = Math.max(0, carry.ammo - Math.min(3, carry.ammo));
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
      if (!p.skills) p.skills = defaultSkills();
      if (rng() < 0.56 + techBonus) {
        const take = 80 + Math.round((p.skills.tech ?? 8) * 2.4 + rng() * 65);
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
      if (p.wantedFugitive && p.heat < 48) p.wantedFugitive = false;
      title = 'Greased Precinct Sergeant';
      body = 'Dropped a thick white envelope beside the diner booth. Certain files vanished off the clipboard.';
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

export function playGambling(prev: GameState, game: 'dice' | 'blackjack' | 'lottery', wager: number): GameState {
  if (prev.prison) return prev;
  if (prev.player.cash < wager || wager <= 0) return prev;
  const next = structuredClone(prev);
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
    location: game === 'lottery' ? '24/7 Corner Store' : 'Back Room Table',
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
  const startKey = `${startCol},${startRow}`;
  const endKey = `${endCol},${endRow}`;
  const tileMap = new Map(tiles.map((t) => [t.id, t]));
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
      if (nc < 0 || nc >= GRID_SIZE || nr < 0 || nr >= GRID_SIZE) continue;
      const nKey = `${nc},${nr}`;
      if (visited.has(nKey)) continue;
      const nTile = tileMap.get(nKey);
      const stepCost = nKey === endKey ? 1 : nTile?.isRoad ? 1 : 2.3;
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
  const next: GameState = structuredClone(prev);
  next.turn += 1;
  next.month += 1;
  if (next.month > 12) {
    next.month = 1;
    next.timeline_year += 1;
  }

  const cycle = next.month % 3;
  next.city.timeOfDay = cycle === 0 ? 'dusk' : cycle === 1 ? 'night' : 'day';
  next.player.ageMonths += 1;
  if (next.player.ageMonths >= 12) {
    next.player.ageMonths = 0;
    next.player.ageYears += 1;
  }
  if (next.player.carLoanNpcId) {
    next.player.carLoanNpcId = null;
    next.player.hasCar = Boolean(next.player.activeVehicleId);
  }

  const rng = createRng(next.city.seed + next.turn * 1013);
  const newBanners: MilestoneBanner[] = [];
  const newEntries: FeedEntry[] = [];

  const addFeed = (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => {
    newEntries.push({ ...entry, id: uid('f'), turn: next.turn, month: next.month, year: next.timeline_year });
  };
  const addBanner = (banner: Omit<MilestoneBanner, 'id'>) => {
    newBanners.push({ ...banner, id: uid('bn') });
  };

  const prevRank = next.player.streetRankIndex;
  ensureLifeFields(next);
  if (isPluginActive(next, 'gangs')) {
    tickLivingGangWars(next, rng, createNpc, addFeed, addBanner);
  }
  runTurnPlugins({ state: next, rng, addFeed, addBanner });
  if (!next.player.dead) {
    tickBodyRecovery(next, rng, addFeed);
    tickAgingBillsAndHealth(next, rng, addFeed, addBanner);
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
  next.lastSavedAt = new Date().toISOString();
  return next;
}

/* ============================================================================
   UNIFIED 25-ACTION RELATIONSHIP ENGINE
   ============================================================================ */

export interface NpcActionMeta {
  id: RelationshipActionId;
  label: string;
  group: 'social' | 'support' | 'romance' | 'conflict' | 'crew';
  dangerous?: boolean;
}

export const RELATIONSHIP_ACTIONS: NpcActionMeta[] = [
  { id: 'talk', label: 'Talk', group: 'social' },
  { id: 'hang_out', label: 'Hang Out', group: 'social' },
  { id: 'compliment', label: 'Compliment', group: 'social' },
  { id: 'intro', label: 'Ask Intro', group: 'social' },
  { id: 'gift', label: 'Gift ($35)', group: 'support' },
  { id: 'ask_cash', label: 'Ask Cash', group: 'support' },
  { id: 'crash_couch', label: 'Crash Couch', group: 'support' },
  { id: 'job_plug', label: 'Job Plug', group: 'support' },
  { id: 'borrow_car', label: 'Borrow Car', group: 'support' },
  { id: 'lay_low', label: 'Lay Low', group: 'support' },
  { id: 'post_bail', label: 'Post Bail', group: 'support' },
  { id: 'breakout_npc', label: 'Break Out', group: 'crew', dangerous: true },
  { id: 'flirt', label: 'Flirt', group: 'romance' },
  { id: 'date', label: 'Date ($45)', group: 'romance' },
  { id: 'make_love', label: 'Intimate', group: 'romance' },
  { id: 'propose', label: 'Propose', group: 'romance' },
  { id: 'marry', label: 'Marry', group: 'romance' },
  { id: 'break_up', label: 'Break Up', group: 'romance' },
  { id: 'divorce', label: 'Divorce', group: 'romance', dangerous: true },
  { id: 'argue', label: 'Argue', group: 'conflict' },
  { id: 'intimidate', label: 'Intimidate', group: 'conflict' },
  { id: 'beat_up', label: 'Beat Up', group: 'conflict' },
  { id: 'rob', label: 'Rob', group: 'conflict' },
  { id: 'set_up', label: 'Set Up', group: 'conflict', dangerous: true },
  { id: 'kill', label: 'Kill', group: 'conflict', dangerous: true },
  { id: 'recruit', label: 'Recruit', group: 'crew' },
  { id: 'promote', label: 'Promote', group: 'crew' },
  { id: 'demote', label: 'Demote', group: 'crew' },
  { id: 'call_backup', label: 'Call Backup', group: 'crew' },
  { id: 'snitch', label: 'Snitch', group: 'crew', dangerous: true },
  { id: 'cut_off', label: 'Cut Off', group: 'crew' },
];

export function getRelationshipActionRule(
  state: GameState,
  npc: Npc,
  action: RelationshipActionId
): { visible: boolean; enabled: boolean; label?: string; reason?: string } {
  const meta = RELATIONSHIP_ACTIONS.find((a) => a.id === action);
  const baseLabel = meta?.label ?? action;
  if (!npc.alive) return { visible: false, enabled: false, reason: 'Deceased' };

  const p = state.player;
  const isJailed = Boolean(state.prison);
  const inSolitary = Boolean(state.prison && state.prison.solitaryMonths > 0);
  const npcJailed = Boolean(npc.inPrison);
  const isBaby = npc.age < 6;
  const isMinor = npc.age < 18;
  const isPartner = npc.group === 'partner';
  const isFamily = npc.group === 'family';

  // Player locked in County Pod: phone / letters / commissary / status only
  if (isJailed) {
    if (inSolitary && action !== 'cut_off') {
      const solAllowed: RelationshipActionId[] = ['compliment', 'break_up', 'divorce'];
      if (!solAllowed.includes(action)) {
        return { visible: false, enabled: false, reason: 'No phone in solitary' };
      }
    }
    if (action === 'talk') return { visible: true, enabled: true, label: npcJailed ? 'Pod Letter' : 'Phone Call' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Write Letter' };
    if (action === 'ask_cash') {
      if (isMinor || npcJailed) return { visible: false, enabled: false, reason: isMinor ? 'Too young' : 'Also locked up' };
      return { visible: true, enabled: npc.bond >= 20, label: 'Ask Commissary', reason: npc.bond < 20 ? 'Need +20 bond' : undefined };
    }
    if (action === 'argue') {
      if (isBaby) return { visible: false, enabled: false, reason: 'Too young' };
      return { visible: true, enabled: true, label: npcJailed ? 'Angry Letter' : 'Argue (Phone)' };
    }
    if (action === 'break_up') {
      return isPartner && !npc.married && !isMinor
        ? { visible: true, enabled: true, label: 'Break Up (Phone)' }
        : { visible: false, enabled: false };
    }
    if (action === 'divorce') {
      return npc.married ? { visible: true, enabled: true, label: 'File Divorce' } : { visible: false, enabled: false };
    }
    if (action === 'cut_off') {
      if (isMinor && isFamily) return { visible: false, enabled: false };
      return { visible: true, enabled: true, label: 'Cut Off' };
    }
    return { visible: false, enabled: false, reason: 'Locked in county' };
  }

  // NPC locked in County (player is free)
  if (npcJailed) {
    if (action === 'talk') return { visible: true, enabled: true, label: 'Jail Visit' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Send Letter' };
    if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: 'Put $35 on Books', reason: p.cash < 35 ? 'Need $35 cash' : undefined };
    if (action === 'post_bail' && !isMinor) {
      const bailCost = Math.max(200, (npc.prisonMonths || 3) * 90);
      return {
        visible: true,
        enabled: p.cash + p.bank >= bailCost,
        label: `Bail ($${bailCost})`,
        reason: p.cash + p.bank < bailCost ? `Need $${bailCost} funds` : undefined,
      };
    }
    if (action === 'breakout_npc' && !isMinor) {
      const canBreak = (p.skills?.street ?? 0) >= 25 || Boolean(p.gangId) || Boolean(getCarryWeapon(state));
      return {
        visible: true,
        enabled: canBreak,
        label: 'Break Out',
        reason: !canBreak ? 'Need Street 25+, crew, or carry' : undefined,
      };
    }
    if (action === 'argue') return !isBaby ? { visible: true, enabled: true, label: 'Argue (Visit)' } : { visible: false, enabled: false };
    if (action === 'break_up') return isPartner && !npc.married && !isMinor ? { visible: true, enabled: true } : { visible: false, enabled: false };
    if (action === 'divorce') return npc.married ? { visible: true, enabled: true } : { visible: false, enabled: false };
    if (action === 'cut_off') return !(isMinor && isFamily) ? { visible: true, enabled: true } : { visible: false, enabled: false };
    return { visible: false, enabled: false, reason: 'They are in county' };
  }

  // Age gates for babies, toddlers & minors
  if (isBaby) {
    if (action === 'talk') return { visible: true, enabled: true, label: 'Play / Check In' };
    if (action === 'hang_out') return { visible: true, enabled: true, label: 'Spend Time' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Encourage' };
    if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: 'Buy Toys ($35)', reason: p.cash < 35 ? 'Need $35 cash' : undefined };
    return { visible: false, enabled: false, reason: 'Too young' };
  }

  if (isMinor) {
    if (action === 'talk') return { visible: true, enabled: true, label: 'Check In' };
    if (action === 'hang_out') return { visible: true, enabled: true, label: 'Take Out' };
    if (action === 'compliment') return { visible: true, enabled: true, label: 'Encourage' };
    if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: 'Gift ($35)', reason: p.cash < 35 ? 'Need $35 cash' : undefined };
    if (action === 'argue' && npc.age >= 13) return { visible: true, enabled: true, label: 'Lecture / Argue' };
    return { visible: false, enabled: false, reason: 'Minor' };
  }

  if (action === 'post_bail' || action === 'breakout_npc') {
    return { visible: false, enabled: false };
  }

  // Romance state gates
  if (action === 'flirt' || action === 'date') {
    if (isFamily) return { visible: false, enabled: false };
    return { visible: true, enabled: action !== 'date' || p.cash >= 0, label: baseLabel };
  }
  if (action === 'make_love') {
    if (isFamily) return { visible: false, enabled: false };
    return { visible: true, enabled: npc.romance >= 35, label: baseLabel, reason: npc.romance < 35 ? 'Need 35 romance' : undefined };
  }
  if (action === 'propose') {
    if (isFamily || npc.engaged || npc.married) return { visible: false, enabled: false };
    return { visible: true, enabled: npc.romance >= 70, label: baseLabel, reason: npc.romance < 70 ? 'Need 70 romance' : undefined };
  }
  if (action === 'marry') {
    if (!npc.engaged || npc.married) return { visible: false, enabled: false };
    const alreadyMarried = state.npcs.some((x) => x.alive && x.married && x.id !== npc.id);
    if (alreadyMarried) return { visible: true, enabled: false, label: 'Marry', reason: 'Divorce current spouse first' };
    return { visible: true, enabled: true, label: 'Marry' };
  }
  if (action === 'break_up') {
    if (!isPartner || npc.married) return { visible: false, enabled: false };
    return { visible: true, enabled: true, label: 'Break Up' };
  }
  if (action === 'divorce') {
    if (!npc.married) return { visible: false, enabled: false };
    return { visible: true, enabled: true, label: 'Divorce' };
  }

  // Adult support & trust gates (locked under Blood grudge)
  const isBloodGrudge = npc.grudge === 'blood';
  if (action === 'gift') return { visible: true, enabled: p.cash >= 35, label: baseLabel, reason: p.cash < 35 ? 'Need $35 cash' : undefined };
  if (action === 'crash_couch') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 15, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 15 ? 'Need +15 bond' : undefined };
  if (action === 'job_plug') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 20, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined };
  if (action === 'borrow_car') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 25, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 25 ? 'Need +25 bond' : undefined };
  if (action === 'intro') return { visible: true, enabled: !isBloodGrudge && npc.bond >= 20, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined };

  // Crew gates
  if (action === 'recruit') {
    if (!p.gangId || isFamily || npc.gangId === p.gangId) return { visible: false, enabled: false };
    return { visible: true, enabled: !isBloodGrudge && npc.bond >= 20, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 20 ? 'Need +20 bond' : undefined };
  }
  if (action === 'promote') {
    if (!p.gangId || npc.gangId !== p.gangId || npc.crewRank >= 4) return { visible: false, enabled: false };
    return { visible: true, enabled: true, label: baseLabel };
  }
  if (action === 'demote') {
    if (!p.gangId || npc.gangId !== p.gangId || npc.crewRank <= 1) return { visible: false, enabled: false };
    return { visible: true, enabled: true, label: baseLabel };
  }
  if (action === 'call_backup') {
    return { visible: true, enabled: !isBloodGrudge && npc.bond >= 18, label: baseLabel, reason: isBloodGrudge ? 'Blood grudge' : npc.bond < 18 ? 'Need +18 bond' : undefined };
  }

  return { visible: true, enabled: true, label: baseLabel };
}

export function executeRelationshipAction(prev: GameState, npcId: string, action: RelationshipActionId): GameState {
  const next: GameState = structuredClone(prev);
  const p = next.player;
  const npc = next.npcs.find((n) => n.id === npcId);
  if (!npc || !npc.alive) return prev;

  const rule = getRelationshipActionRule(prev, npc, action);
  if (!rule.visible || !rule.enabled) return prev;

  const isJailed = Boolean(next.prison);
  const npcJailed = Boolean(npc.inPrison);
  const rng = createRng(next.city.seed + next.turn * 71 + npc.bond + npc.name.length * 13);
  const spot = isJailed
    ? 'County Pod Phone'
    : npcJailed
      ? 'County Visiting Glass'
      : next.tiles.find((t) => t.id === npc.tileId)?.label ?? '4th St Diner';
  const gang = npc.gangId ? next.gangs.find((g) => g.id === npc.gangId) : null;
  const dStr = formatDate(next.month, next.timeline_year);
  const carry = getCarryWeapon(next);
  const pr = pronouns(npc.gender);

  const deltas: StatDelta[] = [];
  let title = '';
  let body = '';
  let quote = npc.age < 6 ? '...' : randomQuote(npc, rng);
  let category: FeedCategory = 'social';
  let handledByGrudge = false;

  const grudgeFriendlyActions: RelationshipActionId[] = [
    'talk',
    'hang_out',
    'compliment',
    'gift',
    'ask_cash',
    'lay_low',
    'flirt',
    'date',
    'intro',
    'recruit',
  ];

  // Prison pod confrontation if both locked up with beef/blood
  if (isJailed && npcJailed && grudgeFriendlyActions.includes(action) && (npc.grudge === 'beef' || npc.grudge === 'blood')) {
    const blowChance = npc.grudge === 'blood' ? 0.65 : 0.45;
    if (rng() < blowChance) {
      handledByGrudge = true;
      category = 'conflict';
      const dmg = (npc.grudge === 'blood' ? 18 : 12) + Math.floor(rng() * 10);
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      p.bruises = Math.min(3, p.bruises + 2);
      if (next.prison && rng() < 0.35) {
        next.prison.solitaryMonths = Math.max(next.prison.solitaryMonths, 1);
        deltas.push({ label: '1m solitary', tone: 'heat' });
      }
      title = `Pod Scrap With ${npc.name}`;
      body = `Tried talking to ${npc.name} by the tier phone—${pr.subj} swung straight off the wall instead.`;
      quote = npc.grudge === 'blood' ? 'Even behind bars it’s on sight.' : 'Keep my name out your mouth on this tier.';
      deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: npc.grudge, tone: 'heat' });
    }
  }

  // Free-world grudge cointoss: beef / blood / tension makes walking up genuinely risky
  if (!handledByGrudge && !isJailed && !npcJailed && npc.age >= 15 && grudgeFriendlyActions.includes(action)) {
    const perc = getPerceptionBonus(p);
    if (npc.grudge === 'blood') {
      handledByGrudge = true;
      let giftCost = 0;
      if (action === 'gift') {
        if (p.cash < 35) return prev;
        p.cash -= 35;
        giftCost = 35;
      }
      const fadeChance = clamp(
        (action === 'gift' ? 0.48 : 0.64) - Math.min(0.14, p.clout * 0.0012) + (perc.limp ? 0.08 : 0),
        0.32,
        0.78
      );
      if (rng() < fadeChance) {
        category = 'conflict';
        const playerOffense = clamp(0.32 + perc.fightBonus + (carry ? Math.min(0.24, carry.damage * 0.004) : 0), 0.15, 0.8);
        if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
        if (carry) damageCarryWeapon(next, 6, rng);
        if (rng() < playerOffense) {
          const dmg = 10 + Math.floor(rng() * 10);
          p.hp = clamp(p.hp - dmg, 0, p.maxHp);
          p.clout += 10;
          p.heat = clamp(p.heat + 14, 0, 100);
          npc.bruises = Math.min(3, npc.bruises + 2);
          npc.bond = clamp(npc.bond - 6, -100, 100);
          title = `${npc.name} Swung — Scrap Outside ${spot}`;
          body = `You walked up to ${npc.name} despite blood beef. Hands flew immediately—you held your ground and clipped ${pr.obj} hard.`;
          quote = 'Don’t ever step within arms reach again!';
          deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: '+10 clout', tone: 'gold' }, { label: '+14 heat', tone: 'heat' });
        } else {
          const dmg = 20 + Math.floor(rng() * 16);
          const stolen = Math.min(p.cash, 25 + Math.floor(rng() * 55));
          p.cash -= stolen;
          p.hp = clamp(p.hp - dmg, 0, p.maxHp);
          p.bruises = Math.min(3, p.bruises + 2);
          if (p.hp < 65 && p.scars < 3) p.scars += 1;
          p.heat = clamp(p.heat + 10, 0, 100);
          npc.bond = clamp(npc.bond - 10, -100, 100);
          if (!p.injuries) p.injuries = [];
          if (rng() < 0.5) {
            const inj = createInjury('fight', rng);
            p.injuries.push(inj);
            deltas.push({ label: inj.label, tone: 'neg' });
          }
          title = `${npc.name} Ran the Fade on Sight`;
          body = `${npc.name} didn’t let you finish a syllable outside ${spot}—caught you slipping and stomped you out.`;
          quote = 'You knew what time it was walking over here!';
          deltas.push(
            { label: `-${dmg} hp`, tone: 'neg' },
            ...(stolen > 0 ? [{ label: `-$${stolen}`, tone: 'neg' as const }] : []),
            ...(giftCost > 0 ? [{ label: '-$35 gift lost', tone: 'neg' as const }] : [])
          );
        }
      } else {
        upgradeGrudge(npc, action === 'gift' ? -10 : -4);
        npc.bond = clamp(npc.bond + (action === 'gift' ? 4 : 1), -100, 100);
        p.stress = clamp(p.stress + 8, 0, 100);
        title = `Ice-Cold Standoff With ${npc.name}`;
        body = `${npc.name} kept one hand inside ${pr.poss} jacket the whole thirty seconds outside ${spot}. Nobody swung, barely.`;
        quote = action === 'gift' ? 'Keep your peace offering cheap—I still ain’t forgot.' : 'Say what you gotta say from across the hood.';
        deltas.push(
          ...(giftCost > 0 ? [{ label: `-$${giftCost}`, tone: 'neg' as const }] : []),
          { label: '+8 stress', tone: 'neutral' },
          { label: 'barely held peace', tone: 'bone' }
        );
      }
    } else if (npc.grudge === 'beef') {
      handledByGrudge = true;
      let giftCost = 0;
      if (action === 'gift') {
        if (p.cash < 35) return prev;
        p.cash -= 35;
        giftCost = 35;
      }
      const roll = rng() + (action === 'gift' ? 0.14 : 0) + (p.clout >= 50 ? 0.06 : 0);
      if (roll < 0.38) {
        category = 'conflict';
        const dmg = 12 + Math.floor(rng() * 14);
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.bruises = Math.min(3, p.bruises + 1);
        p.heat = clamp(p.heat + 10, 0, 100);
        npc.bond = clamp(npc.bond - 6, -100, 100);
        if (!p.injuries) p.injuries = [];
        if (rng() < 0.32) {
          const inj = createInjury('fight', rng);
          p.injuries.push(inj);
          deltas.push({ label: inj.label, tone: 'neg' });
        }
        title = `Beef Erupted With ${npc.name}`;
        body = `Tried squashing words outside ${spot}, but ${npc.name} snapped and ran the fade right by the curb.`;
        quote = 'Wrong day to step up like everything sweet.';
        deltas.push(
          { label: `-${dmg} hp`, tone: 'neg' },
          { label: '-6 bond', tone: 'neg' },
          { label: '+10 heat', tone: 'heat' },
          ...(giftCost > 0 ? [{ label: '-$35', tone: 'neg' as const }] : [])
        );
      } else if (roll < 0.64) {
        npc.bond = clamp(npc.bond - 3, -100, 100);
        p.stress = clamp(p.stress + 6, 0, 100);
        title = `${npc.name} Shut You Down`;
        body = `${npc.name} mugged you off hard outside ${spot} and turned ${pr.poss} back.`;
        quote = 'Save the fake love—we got real static.';
        deltas.push(
          { label: '-3 bond', tone: 'neg' },
          { label: '+6 stress', tone: 'neutral' },
          ...(giftCost > 0 ? [{ label: '-$35', tone: 'neg' as const }] : [])
        );
      } else {
        const gain = action === 'gift' ? 10 : 4;
        npc.bond = clamp(npc.bond + gain, -100, 100);
        upgradeGrudge(npc, action === 'gift' ? -14 : -7);
        title = `Tense Talk With ${npc.name}`;
        body = `Kept your tone steady outside ${spot}. ${npc.name} cooled down a notch, though the beef isn’t gone.`;
        quote = 'Alright. Keep moving smart and maybe we squash this later.';
        deltas.push(
          ...(giftCost > 0 ? [{ label: `-$${giftCost}`, tone: 'neg' as const }] : []),
          { label: `+${gain} bond`, tone: 'pos' },
          { label: 'beef cooled', tone: 'blue' }
        );
      }
    } else if ((npc.grudge === 'tension' || npc.bond <= -20) && action !== 'gift' && rng() < 0.34) {
      handledByGrudge = true;
      npc.bond = clamp(npc.bond - 2, -100, 100);
      p.stress = clamp(p.stress + 4, 0, 100);
      title = `${npc.name} Brushed You Off`;
      body = `Stepped up outside ${spot}, but ${npc.name} kept responses one-word cold.`;
      quote = 'Not really in the mood right now.';
      deltas.push({ label: '-2 bond', tone: 'neg' }, { label: '+4 stress', tone: 'neutral' });
    }
  }

  if (!handledByGrudge) switch (action) {
    case 'talk': {
      const rum = pick(RUMOR_POOL, rng);
      npc.rumor = rum;
      npc.bond = clamp(npc.bond + 8, -100, 100);
      p.clout += isJailed || npc.age < 18 ? 0 : 1;
      if (isJailed) {
        title = npcJailed ? `Wrote ${npc.name}` : `Phone Call With ${npc.name}`;
        body = npc.age < 6
          ? `${npc.name} babbled happily through the handset while family held it up.`
          : `Checked in on the pod line while ${pr.subj} passed word: "${rum}"`;
        p.stress = clamp(p.stress - 6, 0, 100);
        deltas.push({ label: '+8 bond', tone: 'pos' }, { label: '-6 stress', tone: 'pos' });
      } else if (npcJailed) {
        title = `Visited ${npc.name} at County`;
        body = `Sat across scratched plexiglass trading updates on the outside block.`;
        deltas.push({ label: '+8 bond', tone: 'pos' });
      } else if (npc.age < 6) {
        title = `Played With ${npc.name}`;
        body = `Spent quiet time at home making ${npc.name} laugh.`;
        p.stress = clamp(p.stress - 8, 0, 100);
        deltas.push({ label: '+8 bond', tone: 'pos' }, { label: '-8 stress', tone: 'pos' });
      } else {
        title = `Checked In With ${npc.name}`;
        body = `Leaned against the rail outside ${spot} while ${pr.subj} passed word: "${rum}"`;
        deltas.push({ label: '+8 bond', tone: 'pos' }, { label: 'rumor learned', tone: 'blue' });
      }
      break;
    }
    case 'hang_out': {
      const cost = Math.min(p.cash, npc.age < 18 ? 12 : 18);
      p.cash -= cost;
      p.stress = clamp(p.stress - 14, 0, 100);
      p.food = clamp(p.food + (npc.age < 6 ? 6 : 16), 0, 100);
      npc.bond = clamp(npc.bond + 12, -100, 100);
      title = npc.age < 6 ? `Quality Time With ${npc.name}` : `Hung Out at ${spot}`;
      body =
        npc.age < 6
          ? `Read stories, fed snacks, and watched ${npc.name} crash out early.`
          : npc.group === 'family'
            ? `Brought groceries up to the apartment and sat across the kitchen table while the game played muted.`
            : `Met ${npc.name} behind ${spot} and split a warm box of wings watching taillights pass.`;
      deltas.push({ label: '+12 bond', tone: 'pos' }, { label: '-14 stress', tone: 'pos' });
      if (cost > 0) deltas.push({ label: `-$${cost}`, tone: 'neg' });
      break;
    }
    case 'compliment':
      npc.bond = clamp(npc.bond + 9, -100, 100);
      if (isJailed) {
        title = `Wrote a Letter to ${npc.name}`;
        body = `Folded lined notebook paper cleanly and dropped it into Pod B mail.`;
      } else if (npcJailed) {
        title = `Sent Mail to ${npc.name}`;
        body = `Told ${pr.obj} to keep ${pr.poss} head up inside County.`;
      } else if (npc.age < 18) {
        title = `Encouraged ${npc.name}`;
        body = `Hype talk and proud parent energy made ${npc.name} smile big.`;
      } else {
        title = `Gave ${npc.name} Props`;
        body = `Backed ${npc.name}'s name openly near ${spot}.`;
      }
      deltas.push({ label: '+9 bond', tone: 'pos' });
      break;
    case 'gift': {
      if (p.cash < 35) return prev;
      p.cash -= 35;
      npc.bond = clamp(npc.bond + 22, -100, 100);
      if (npc.grudge !== 'blood') upgradeGrudge(npc, -18);
      if (npcJailed) {
        title = `Put $35 on ${npc.name}'s Books`;
        body = `Dropped commissary credit through the county kiosk.`;
      } else if (npc.age < 6) {
        title = `Bought Toys & Supplies for ${npc.name}`;
        body = `Picked up fresh clothes, snacks, and a new toy from the strip.`;
      } else {
        title = `Gifted ${npc.name}`;
        body = `Dropped off a clean gift bag outside ${spot}.`;
      }
      deltas.push({ label: '-$35', tone: 'neg' }, { label: '+22 bond', tone: 'pos' });
      break;
    }
    case 'ask_cash':
      if (isJailed && next.prison) {
        if (npc.bond >= 20 && !npcJailed && npc.age >= 18) {
          const give = 25 + Math.floor(rng() * 35);
          next.prison.commissaryBalance += give;
          npc.bond = clamp(npc.bond - 6, -100, 100);
          title = `${npc.name} Loaded $${give} Commissary`;
          body = `Dropped money onto your County books for ramen, soap, and sick call.`;
          deltas.push({ label: `+$${give} comm`, tone: 'pos' }, { label: '-6 bond', tone: 'neutral' });
        } else {
          title = `${npc.name} Passed`;
          body = `Said ${pr.subj} is tight on cash right now.`;
        }
      } else if (npc.bond >= 28 && !npcJailed && npc.age >= 18) {
        const give = 40 + Math.floor(rng() * 55);
        p.cash += give;
        npc.bond = clamp(npc.bond - 8, -100, 100);
        title = `${npc.name} Fronted $${give}`;
        body = `Slid folded bills cleanly into your hand outside ${spot}.`;
        deltas.push({ label: `+$${give}`, tone: 'pos' }, { label: '-8 bond', tone: 'neutral' });
      } else {
        title = `${npc.name} Passed`;
        body = `Said ${pr.subj} is tight on bills too.`;
      }
      break;
    case 'crash_couch':
      if (npc.bond < 15 || npc.age < 18 || isJailed || npcJailed) return prev;
      p.hp = clamp(p.hp + 14, 0, p.maxHp);
      p.heat = clamp(p.heat - 10, 0, 100);
      p.stress = clamp(p.stress - 12, 0, 100);
      title = `Crashed at ${npc.name}'s`;
      body = `Slept off the grid near ${spot}.`;
      deltas.push({ label: '+14 hp', tone: 'pos' }, { label: '-10 heat', tone: 'pos' });
      break;
    case 'job_plug':
      if (npc.bond < 20) return prev;
      const offer = JOBS.filter((j) => j.cloutReq <= p.clout + 18 && p.heat <= j.maxHeat + 10).pop() ?? JOBS[0];
      p.jobId = offer.id;
      title = `Vouched Into ${offer.title}`;
      body = `${npc.name} called their lead outside ${spot}.`;
      deltas.push({ label: offer.title, tone: 'blue' });
      break;
    case 'borrow_car':
      if (npc.bond < 25) return prev;
      p.hasCar = true;
      p.carLoanNpcId = npc.id;
      title = `Borrowed ${npc.name}'s Whip`;
      body = `Keys tossed across the table at ${spot}.`;
      deltas.push({ label: '+car (1 mo)', tone: 'blue' });
      break;
    case 'lay_low':
      p.heat = clamp(p.heat - 18, 0, 100);
      p.stress = clamp(p.stress - 14, 0, 100);
      title = `Laid Low With ${npc.name}`;
      body = `Phones off behind the blinds at ${spot}.`;
      deltas.push({ label: '-18 heat', tone: 'pos' });
      break;
    case 'post_bail': {
      const bailCost = Math.max(200, (npc.prisonMonths || 3) * 90);
      if (p.cash + p.bank < bailCost) return prev;
      const fromBank = Math.min(p.bank, bailCost);
      p.bank -= fromBank;
      p.cash -= bailCost - fromBank;
      npc.inPrison = false;
      npc.prisonMonths = 0;
      npc.bond = clamp(npc.bond + 28, -100, 100);
      upgradeGrudge(npc, -20);
      p.clout += 10;
      title = `Bailed Out ${npc.name} ($${bailCost})`;
      body = `Signed the bond desk slip at County Courthouse and picked up ${npc.name} outside Gate B.`;
      quote = 'You came through when nobody else answered the phone.';
      deltas.push({ label: `-$${bailCost}`, tone: 'neg' }, { label: '+28 bond', tone: 'pos' }, { label: 'released', tone: 'blue' });
      break;
    }
    case 'breakout_npc': {
      category = 'conflict';
      const odds = clamp(0.38 + (p.skills?.street ?? 0) * 0.004 + (p.gangId ? 0.14 : 0) + (carry ? 0.12 : 0), 0.25, 0.85);
      if (rng() < odds) {
        npc.inPrison = false;
        npc.prisonMonths = 0;
        npc.bond = clamp(npc.bond + 40, -100, 100);
        p.heat = clamp(p.heat + 34, 0, 100);
        p.clout += 26;
        p.wantedFugitive = true;
        title = `Broke ${npc.name} Out of Transfer Van!`;
        body = `Boxed the county transport van on Oak & 5th and pulled ${npc.name} into the back seat.`;
        quote = 'Drive! Don’t slow down till the highway!';
        deltas.push({ label: 'jailbreak!', tone: 'gold' }, { label: '+34 heat', tone: 'heat' }, { label: '+40 bond', tone: 'pos' });
      } else {
        const dmg = 20;
        p.hp = clamp(p.hp - dmg, 0, p.maxHp);
        p.heat = clamp(p.heat + 36, 0, 100);
        p.bruises = Math.min(3, p.bruises + 2);
        title = `Jailbreak Attempt Blown (${npc.name})`;
        body = 'Escort deputies fired warning shots over the bumper; peeled out under sirens.';
        deltas.push({ label: `-${dmg} hp`, tone: 'neg' }, { label: '+36 heat', tone: 'heat' });
      }
      break;
    }
    case 'flirt': {
      if (npc.group === 'family') return prev;
      const committed = getPrimaryCommittedPartner(next);
      npc.romance = clamp(npc.romance + 16, 0, 100);
      if (committed && committed.id !== npc.id) {
        npc.affairWithPlayer = true;
        committed.suspicion = clamp((committed.suspicion ?? 0) + 12, 0, 100);
        p.cheatingCount = (p.cheatingCount ?? 0) + 1;
        deltas.push({ label: 'side flirt', tone: 'heat' });
      }
      title = `Flirted With ${npc.name}`;
      body = `Shared quiet laughs under the warm awning outside ${spot}.`;
      deltas.push({ label: '+16 romance', tone: 'purple' });
      break;
    }
    case 'date': {
      if (npc.group === 'family') return prev;
      const committed = getPrimaryCommittedPartner(next);
      const pay = Math.min(p.cash, 45);
      p.cash -= pay;
      npc.romance = clamp(npc.romance + 22, 0, 100);
      npc.bond = clamp(npc.bond + 14, -100, 100);
      if (committed && committed.id !== npc.id) {
        npc.affairWithPlayer = true;
        committed.suspicion = clamp((committed.suspicion ?? 0) + 20, 0, 100);
        p.cheatingCount = (p.cheatingCount ?? 0) + 1;
        if (npc.romance >= 40) npc.group = 'partner';
        deltas.push({ label: 'affair secret', tone: 'heat' });
      } else if (npc.romance >= 40) {
        npc.group = 'partner';
        p.partnerNpcId = npc.id;
      }
      title = `Date Night With ${npc.name}`;
      body = `Corner booth by rain-slick glass at ${spot}.`;
      deltas.push({ label: `-$${pay}`, tone: 'neg' }, { label: '+22 romance', tone: 'purple' });
      break;
    }
    case 'make_love': {
      if (npc.group === 'family' || npc.romance < 35) return prev;
      const committed = getPrimaryCommittedPartner(next);
      npc.romance = clamp(npc.romance + 15, 0, 100);
      p.stress = clamp(p.stress - 24, 0, 100);
      if (committed && committed.id !== npc.id) {
        npc.affairWithPlayer = true;
        committed.suspicion = clamp((committed.suspicion ?? 0) + 28, 0, 100);
        p.cheatingCount = (p.cheatingCount ?? 0) + 1;
        deltas.push({ label: 'cheated', tone: 'heat' });
      }
      title = `Night With ${npc.name}`;
      body = `Locked the door early while city hummed below.`;
      deltas.push({ label: '-24 stress', tone: 'pos' });
      const kidCount = next.npcs.filter((x) => x.isChild).length;
      if (kidCount < 4 && rng() < (kidCount === 0 ? 0.34 : 0.22)) {
        const pLast = p.name.trim().split(/\s+/).slice(-1)[0];
        const child = createNpc(
          uid('child'),
          committed && committed.id !== npc.id ? 'Outside Child' : 'Your Kid',
          'family',
          null,
          p.homeTileId,
          1,
          90,
          rng,
          {
            heritage: p.heritage,
            isChild: true,
            skinTone: p.skinTone,
          },
          pLast
        );
        next.npcs.unshift(child);
        if (committed && committed.id !== npc.id) {
          committed.suspicion = 95;
          deltas.push({ label: 'affair child!', tone: 'heat' });
        } else {
          deltas.push({ label: '+child', tone: 'gold' });
        }
        next.banners.unshift({ id: uid('bn'), title: 'New Child', detail: `${child.name} joined the family.`, tone: 'emerald' });
      }
      break;
    }
    case 'propose': {
      if (npc.group === 'family' || npc.romance < 70) return prev;
      const committed = getPrimaryCommittedPartner(next);
      if (committed && committed.id !== npc.id) {
        committed.suspicion = clamp((committed.suspicion ?? 0) + 35, 0, 100);
      }
      npc.engaged = true;
      npc.affairWithPlayer = false;
      npc.group = 'partner';
      p.partnerNpcId = npc.id;
      title = `Engaged to ${npc.name}`;
      body = `${npc.name} said yes under the streetlights outside ${spot}.`;
      deltas.push({ label: 'engaged', tone: 'gold' });
      break;
    }
    case 'marry': {
      if (!npc.engaged || npc.married) return prev;
      const cost = Math.min(p.cash, 180);
      p.cash -= cost;
      npc.married = true;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.group = 'partner';
      npc.bond = clamp(npc.bond + 24, -100, 100);
      npc.romance = 100;
      p.partnerNpcId = npc.id;
      p.clout += 12;
      p.stress = clamp(p.stress - 20, 0, 100);
      title = `Married ${npc.name}!`;
      body = `Family pulled up, music played late, and you locked it in officially. Shared household income starts next month.`;
      next.banners.unshift({ id: uid('bn'), title: 'Married!', detail: `${p.name} & ${npc.name}`, tone: 'gold' });
      deltas.push({ label: 'married', tone: 'gold' }, { label: '+$110+/mo', tone: 'blue' });
      break;
    }
    case 'break_up':
      if (npc.group !== 'partner' || npc.married) return prev;
      npc.romance = 0;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.suspicion = 0;
      npc.group = 'homie';
      npc.bond = clamp(npc.bond - 32, -100, 100);
      if (p.partnerNpcId === npc.id) {
        const nextMain = next.npcs.find((x) => x.alive && x.id !== npc.id && x.group === 'partner');
        p.partnerNpcId = nextMain?.id ?? null;
      }
      p.stress = clamp(p.stress + 12, 0, 100);
      title = `Broke Up With ${npc.name}`;
      body = `Packed the extra hoodie by the door and called it quits.`;
      deltas.push({ label: 'single', tone: 'neutral' }, { label: '-32 bond', tone: 'neg' });
      break;
    case 'divorce': {
      if (!npc.married) return prev;
      const splitCash = Math.floor(p.cash * 0.35);
      const splitBank = Math.floor(p.bank * 0.35);
      p.cash -= splitCash;
      p.bank -= splitBank;
      npc.married = false;
      npc.engaged = false;
      npc.affairWithPlayer = false;
      npc.suspicion = 0;
      npc.romance = 0;
      npc.group = 'homie';
      npc.bond = clamp(npc.bond - 55, -100, 100);
      upgradeGrudge(npc, 30);
      if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
      p.stress = clamp(p.stress + 26, 0, 100);
      title = `Divorced ${npc.name}`;
      body = `Signed papers downtown. Split -$${splitCash + splitBank} across cash and checking.`;
      deltas.push({ label: `-$${splitCash + splitBank}`, tone: 'neg' }, { label: 'divorced', tone: 'heat' });
      break;
    }
    case 'argue':
      category = 'conflict';
      npc.bond = clamp(npc.bond - 22, -100, 100);
      upgradeGrudge(npc, 18);
      title = `Heated Words With ${npc.name}`;
      body = `Voices echoed hard across ${spot}.`;
      deltas.push({ label: '-22 bond', tone: 'neg' }, { label: `grudge: ${npc.grudge}`, tone: 'heat' });
      break;
    case 'intimidate': {
      category = 'conflict';
      const perc = getPerceptionBonus(p);
      if (p.clout + perc.intimidateBonus + (carry ? 22 : 0) >= 24 + rng() * 35) {
        p.clout += 10;
        p.heat = clamp(p.heat + 7, 0, 100);
        upgradeGrudge(npc, 20);
        title = `Backed ${npc.name} Down`;
        body = `${carry ? `Flashed your ${carry.name} under your coat at ${spot}.` : perc.frame === 'hulking' || perc.frame === 'unit' ? `Towered over ${pr.obj} at ${spot}.` : `Stepped into ${pr.poss} space at ${spot}.`} ${pr.subj} blinked first.`;
        deltas.push({ label: '+10 clout', tone: 'gold' });
      } else {
        p.clout = Math.max(0, p.clout - 4);
        title = `${npc.name} Held Ground`;
        body = perc.limp
          ? `${npc.name} clocked your limp and laughed you off.`
          : 'Stood square on concrete and laughed you off.';
        deltas.push({ label: '-4 clout', tone: 'neg' });
      }
      break;
    }
    case 'beat_up': {
      category = 'conflict';
      const perc = getPerceptionBonus(p);
      const wepBoost = carry ? Math.round(carry.damage * 0.45) : 0;
      const dmg = Math.max(2, (npc.group === 'rival' ? 14 : 6) - Math.round(wepBoost * 0.25) - Math.round(perc.intimidateBonus * 0.12));
      p.hp = clamp(p.hp - dmg, 0, p.maxHp);
      p.bruises = Math.min(3, p.bruises + 1);
      if (p.hp < 55 && p.scars < 3) p.scars += 1;
      p.clout += 14;
      p.heat = clamp(p.heat + 16, 0, 100);
      p.karma = clamp((p.karma ?? 0) - 8, -100, 100);
      npc.hp = clamp(npc.hp - (36 + wepBoost + Math.max(0, Math.round(perc.intimidateBonus * 0.8))), 10, 100);
      npc.bruises = Math.min(3, npc.bruises + 2);
      upgradeGrudge(npc, 36);
      if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
      const wear = damageCarryWeapon(next, 6, rng);
      if (wear.broke && wear.name) deltas.push({ label: `${wear.name} broke`, tone: 'neg' });
      if (dmg >= 10 && rng() < 0.35) {
        if (!p.injuries) p.injuries = [];
        const inj = createInjury('fight', rng);
        p.injuries.push(inj);
        deltas.push({ label: `injured: ${inj.label}`, tone: 'neg' });
      }
      title = carry ? `Attacked ${npc.name} (${carry.name})` : `Beat Down ${npc.name}`;
      body = `Caught ${npc.name} outside ${spot}.`;
      deltas.push({ label: '+14 clout', tone: 'gold' }, { label: `-${dmg} hp`, tone: 'neg' }, { label: `grudge: ${npc.grudge}`, tone: 'neg' });
      break;
    }
    case 'rob': {
      category = 'conflict';
      const haul = 55 + Math.floor(rng() * 115) + (carry ? 40 : 0);
      p.cash += haul;
      p.peakCash = Math.max(p.peakCash, p.cash + p.bank);
      p.heat = clamp(p.heat + 20, 0, 100);
      upgradeGrudge(npc, 44);
      title = `Ran ${npc.name}'s Pockets`;
      body = `Stripped $${haul} behind ${spot}.`;
      deltas.push({ label: `+$${haul}`, tone: 'pos' }, { label: '+20 heat', tone: 'heat' });
      break;
    }
    case 'set_up':
      category = 'law';
      npc.inPrison = true;
      npc.prisonMonths = 4 + Math.floor(rng() * 6);
      upgradeGrudge(npc, 65);
      title = `Set Up ${npc.name}`;
      body = `Tipped off the right plates outside ${spot}.`;
      quote = 'When I walk out of county, remember this.';
      deltas.push({ label: `${npc.prisonMonths}m county`, tone: 'blue' }, { label: 'blood grudge', tone: 'neg' });
      break;
    case 'kill': {
      category = 'conflict';
      if (carry && carry.maxAmmo > 0 && carry.ammo > 0) carry.ammo -= 1;
      damageCarryWeapon(next, 9, rng);
      npc.alive = false;
      npc.hp = 0;
      npc.married = false;
      npc.engaged = false;
      if (p.partnerNpcId === npc.id) p.partnerNpcId = null;
      npc.grudge = 'blood';
      npc.grudgeScore = 100;
      p.kills += 1;
      p.clout += 28;
      p.heat = clamp(p.heat + 38, 0, 100);
      if (gang) {
        gang.grudge = 'blood';
        gang.relation = clamp(gang.relation - 50, -100, 100);
        for (const o of next.npcs) {
          if (o.alive && o.gangId === gang.id) {
            o.grudge = 'blood';
            o.grudgeScore = 95;
          }
        }
      }
      if (rng() < 0.25) {
        addHealthCondition(next, 'ptsd');
      }
      title = `${npc.name} Dead`;
      body = `Cold silence swept ${spot} after taillights vanished.`;
      quote = '…';
      deltas.push({ label: '+1 kill', tone: 'neg' }, { label: '+38 heat', tone: 'heat' }, { label: 'crew: blood', tone: 'neg' });
      break;
    }
    case 'recruit':
      if (!p.gangId || npc.bond < 20 || npc.group === 'family') return prev;
      npc.group = 'crew';
      npc.gangId = p.gangId;
      p.clout += 12;
      title = `Recruited ${npc.name}`;
      body = `Tied the bandana around ${pr.poss} collar behind ${spot}.`;
      deltas.push({ label: '+1 crew', tone: 'purple' });
      break;
    case 'promote':
      if (npc.gangId !== p.gangId || !p.gangId || npc.crewRank >= 4) return prev;
      npc.crewRank += 1;
      npc.bond = clamp(npc.bond + 18, -100, 100);
      title = `Promoted ${npc.name}`;
      body = `Bumped ${pr.obj} up a stripe.`;
      deltas.push({ label: `rank ${npc.crewRank}`, tone: 'gold' });
      break;
    case 'demote':
      if (npc.gangId !== p.gangId || !p.gangId || npc.crewRank <= 1) return prev;
      npc.crewRank -= 1;
      npc.bond = clamp(npc.bond - 24, -100, 100);
      upgradeGrudge(npc, 26);
      title = `Demoted ${npc.name}`;
      body = `Pulled ${pr.poss} corner keys.`;
      deltas.push({ label: `rank ${npc.crewRank}`, tone: 'neg' });
      break;
    case 'call_backup':
      if (npc.bond < 18) return prev;
      p.clout += 8;
      p.stress = clamp(p.stress - 10, 0, 100);
      title = `${npc.name} Rolled Through`;
      body = `Stepped out beside you outside ${spot}.`;
      deltas.push({ label: '+8 clout', tone: 'gold' });
      break;
    case 'snitch':
      category = 'law';
      npc.inPrison = true;
      npc.prisonMonths = 6 + Math.floor(rng() * 6);
      upgradeGrudge(npc, 80);
      p.heat = clamp(p.heat - 30, 0, 100);
      p.clout = Math.max(0, p.clout - 18);
      title = `Snitched on ${npc.name}`;
      body = `Dropped names at Central Precinct to shave heat.`;
      deltas.push({ label: '-30 heat', tone: 'pos' }, { label: '-18 clout', tone: 'neg' });
      break;
    case 'intro': {
      const res = introduceThroughNpc(prev, npcId, createNpc);
      return res.state;
    }
    case 'cut_off':
      npc.cutOff = true;
      title = `Cut Off ${npc.name}`;
      body = `Blocked ${pr.poss} number.`;
      deltas.push({ label: 'cut off', tone: 'neutral' });
      break;
  }

  npc.lastSeenTurn = next.turn;
  npc.history.unshift({ turn: next.turn, date: dStr, note: title });
  npc.history = npc.history.slice(0, 10);
  if (p.hp <= 0) {
    p.dead = true;
    p.causeOfDeath = `Fatally injured in conflict with ${npc.name}`;
    recordDeath(next);
  }
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category,
    title,
    location: spot,
    body,
    quote,
    speakerName: npc.name,
    speakerId: npc.id,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return next;
}

/* ============================================================================
   DEATH, GRAVEYARD & INHERITANCE
   ============================================================================ */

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
  });
}

export function resolveEventChoiceState(prev: GameState, choiceId: string): GameState {
  const evt = prev.pendingEvent;
  if (!evt) return prev;
  const next = structuredClone(prev);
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
        const bio = createNpc(uid('bio'), 'Secret Bio-Sibling', 'family', null, '4,9', p.ageYears + 2, 48, rng, {
          gender: bioGender,
          heritage: p.heritage,
          skinTone: p.skinTone,
          isSecretBio: true,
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
        body = 'Pulled double shifts all week and banked a clean $140 bonus.';
        deltas.push({ label: '+$140 bank', tone: 'blue' }, { label: '+8 stress', tone: 'neutral' });
      } else {
        p.stress = clamp(p.stress - 6, 0, 100);
        body = 'Kept regular hours and protected your energy.';
        deltas.push({ label: '-6 stress', tone: 'pos' });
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
        body = 'Crew knocked loudly once at dusk. Full rent arrived inside an envelope.';
        deltas.push({ label: '+$130', tone: 'pos' }, { label: '+12 heat', tone: 'heat' });
      } else {
        p.cash += 80;
        p.stress = clamp(p.stress + 10, 0, 100);
        body = 'Served a three-day notice and reclaimed the unit deposit.';
        deltas.push({ label: '+$80', tone: 'pos' }, { label: '+10 stress', tone: 'neutral' });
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
  if (p.hp <= 0) {
    p.dead = true;
    p.causeOfDeath = `Succumbed during ${evt.title}`;
    recordDeath(next);
  }

  next.pendingEvent = null;
  next.feed.unshift({
    id: uid('f'),
    turn: next.turn,
    month: next.month,
    year: next.timeline_year,
    category: evt.category,
    title: evt.title,
    location: evt.location,
    body,
    deltas,
  });
  next.feed = next.feed.slice(0, 120);
  return next;
}

export function continueAsHeir(prev: GameState, heirNpcId: string): GameState {
  const next = structuredClone(prev);
  const heir = next.npcs.find((n) => n.id === heirNpcId);
  if (!heir) return sameTimelineNewRun(prev);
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
    conditions: [],
    loanDebt: 0,
    debtMonths: 0,
    evictionStrikes: 0,
    rentedTileId: null,
    cheatingCount: 0,
    activeMission: null,
    tileCol: 1,
    tileRow: 1,
    homeTileId: '1,1',
    hasStarted: true,
    dead: false,
    causeOfDeath: '',
    timelineGen: prev.player.timelineGen + 1,
  };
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
  return seedAllGangNpcs(next, createNpc, 3);
}

export function sameTimelineNewRun(prev: GameState): GameState {
  const next = structuredClone(prev);
  const jump = 5 + Math.floor(Math.random() * 6);
  const newGen = prev.player.timelineGen + 1;
  const rng = createRng(next.city.seed + next.timeline_year * 17 + newGen * 97);
  next.timeline_year += jump;
  next.turn += 1;
  next.month = 1;
  next.prison = null;
  next.pendingTrial = null;
  next.properties = [];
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
  const freshPersonalNpcs = generateInitialNpcs(newOrigin, next.gangs, rng, playerSurname).map((n) => ({
    ...n,
    id: `tl${newGen}_${n.id}`,
  }));

  next.npcs = [...freshPersonalNpcs, ...agedGangNpcs];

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
    tileCol: 1,
    tileRow: 1,
    homeTileId: '1,1',
    hasStarted: true,
    dead: false,
    causeOfDeath: '',
    timelineGen: newGen,
    partnerNpcId: null,
    education: 'none',
    skills: defaultSkills(),
    enrolled: null,
    criminalRecord: [],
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
  return seedAllGangNpcs(next, createNpc, 3);
}

/* ============================================================================
   LOAD / SAVE (BACKWARDS COMPATIBLE MIGRATION + GENDER REPAIR)
   ============================================================================ */

const ALL_MALE_FIRST = new Set(Object.values(HERITAGE_META).flatMap((m) => m.maleNames));
const ALL_FEMALE_FIRST = new Set(Object.values(HERITAGE_META).flatMap((m) => m.femaleNames));
const ALL_NEUTRAL_FIRST = new Set(Object.values(HERITAGE_META).flatMap((m) => m.neutralNames));

function repairSavedNpc(n: Npc, seed: number, idx: number): Npc {
  const rng = createRng(seed + idx * 53 + n.name.length);
  const roleLow = (n.role || '').toLowerCase();
  let gender: Gender = n.gender ?? inferGenderFromRole(n.role, rng);
  if (/(mother|mom|mama|sister|grandma|grandmother|aunty|aunt)/.test(roleLow)) gender = 'woman';
  if (/(father|dad|pops|brother|grandpa|grandfather|uncle)/.test(roleLow)) gender = 'man';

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
  const hairStyle: HairStyle = validHairs.includes(n.hairStyle) ? n.hairStyle : pick(validHairs, rng);
  const facialHair: FacialHair = gender === 'man' ? (n.facialHair ?? 'none') : 'none';

  return {
    ...n,
    name: fixedName,
    gender,
    heritage,
    hairStyle,
    hairColor: n.hairColor ?? pick(NATURAL_HAIR_COLORS, rng),
    facialHair,
    earrings: n.earrings ?? (gender === 'woman' ? true : false),
    goldChain: n.goldChain ?? false,
  };
}

export function loadSavedGame(): GameState {
  try {
    localStorage.removeItem('block_to_brick_full_v1');
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createNewGameState();
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || !Array.isArray(parsed.tiles) || parsed.tiles.length !== GRID_SIZE * GRID_SIZE || !parsed.player) {
      return createNewGameState();
    }
    const base = createNewGameState(parsed.city?.seed);
    const seed = parsed.city?.seed ?? base.city.seed;
    const pGender: Gender = parsed.player.gender ?? 'man';
    const pValidHairs = hairPoolForGender(pGender);
    const pHair: HairStyle = pValidHairs.includes(parsed.player.hairStyle)
      ? parsed.player.hairStyle
      : pValidHairs[0];
    const pFacial: FacialHair = pGender === 'man' ? (parsed.player.facialHair ?? 'none') : 'none';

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

    const assembled: GameState = {
      ...base,
      ...parsed,
      city: { ...base.city, ...(parsed.city ?? {}) },
      settings: { ...defaultSettings(), ...(parsed.settings ?? {}) },
      gangs: (parsed.gangs ?? base.gangs).map((g, i) => ({
        ...DEFAULT_GANGS[i % DEFAULT_GANGS.length],
        ...g,
        initiationType: g.initiationType ?? DEFAULT_GANGS[i % DEFAULT_GANGS.length].initiationType,
        treasury: g.treasury ?? 1800,
        aggression: g.aggression ?? 0.55,
        cohesion: g.cohesion ?? 0.8,
        relations: g.relations ?? {},
        treaties: g.treaties ?? {},
        shotCallerTurnsDown: g.shotCallerTurnsDown ?? 0,
      })),
      player: {
        ...base.player,
        ...parsed.player,
        gender: pGender,
        hairStyle: pHair,
        hairColor: parsed.player.hairColor ?? '#171414',
        hairDyed: parsed.player.hairDyed ?? false,
        tattoo: parsed.player.tattoo ?? false,
        facialHair: pFacial,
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
        weapons: (parsed.player.weapons ?? []).map((w) => ({ ...w, durability: w.durability ?? 100 })),
        vehicles: (parsed.player.vehicles ?? []).map((v) => ({
          ...v,
          condition: v.condition ?? 100,
          tuneLevel: v.tuneLevel ?? 0,
          impounded: v.impounded ?? false,
        })),
        carryWeaponId: parsed.player.carryWeaponId ?? null,
        activeVehicleId: parsed.player.activeVehicleId ?? null,
        activeInitiation: parsed.player.activeInitiation ?? null,
        wantedFugitive: parsed.player.wantedFugitive ?? false,
        education: parsed.player.education ?? 'none',
        skills: parsed.player.skills ? { ...defaultSkills(), ...parsed.player.skills } : defaultSkills(),
        enrolled: parsed.player.enrolled ?? null,
        criminalRecord: Array.isArray(parsed.player.criminalRecord) ? parsed.player.criminalRecord : [],
        conditions: Array.isArray(parsed.player.conditions) ? parsed.player.conditions : [],
        loanDebt: parsed.player.loanDebt ?? 0,
        debtMonths: parsed.player.debtMonths ?? 0,
        evictionStrikes: parsed.player.evictionStrikes ?? 0,
        rentedTileId: parsed.player.rentedTileId ?? null,
        cheatingCount: parsed.player.cheatingCount ?? 0,
        activeMission: parsed.player.activeMission ?? null,
      },
      npcs: (parsed.npcs ?? base.npcs).map((n, idx) => repairSavedNpc(n, seed, idx)),
      prison: repairedPrison,
      pendingTrial: parsed.pendingTrial ?? null,
      pendingEncounter: parsed.pendingEncounter ?? null,
      newsWire: parsed.newsWire ?? base.newsWire,
      graveyard: parsed.graveyard ?? [],
      memorials: parsed.memorials ?? [],
      properties: parsed.properties ?? [],
      eventCooldowns: parsed.eventCooldowns ?? {},
      banners: [],
    };
    ensureLifeFields(assembled);
    return seedAllGangNpcs(assembled, createNpc, 3);
  } catch {
    return createNewGameState();
  }
}

export function saveGameNow(state: GameState): GameState {
  const stamped: GameState = { ...state, lastSavedAt: new Date().toISOString() };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stamped));
  } catch {
    // ignore quota
  }
  return stamped;
}

export function getZoneLabel(zone: ZoneType): string {
  return ZONE_META[zone]?.label ?? zone;
}
