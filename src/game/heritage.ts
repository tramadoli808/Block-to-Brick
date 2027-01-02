import {
  GENDERS,
  HERITAGE_META,
  JOBS,
  NICKNAME_PREFIXES,
  SCAR_NICKNAMES,
  STREET_RANKS,
  TRAIT_QUOTES,
} from './data';
import { loadCustomPacks, resolveNamePool } from './customPacks';
import { clamp, pick } from './utils';
import type {
  GameState,
  Gender,
  GrudgeTag,
  HeritageCode,
  HeritageMixEntry,
  Npc,
} from './types';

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
  if (/(mother|mom|mama|sister|grandma|grandmother|aunty|aunt|wife|girlfriend|daughter|niece|female stripper|bottle girl|showgirl)/.test(r)) {
    return 'woman';
  }
  if (/(father|dad|pops|brother|grandpa|grandfather|uncle|husband|boyfriend|son|nephew|male stripper)/.test(r)) {
    return 'man';
  }
  const roll = rng();
  if (roll < 0.46) return 'man';
  if (roll < 0.92) return 'woman';
  return 'non-binary';
}

export function firstNameForGender(heritage: HeritageMixEntry[], gender: Gender, rng: () => number): string {
  const lead = heritage[0]?.code ?? 'blk_us';
  const meta = HERITAGE_META[lead] ?? HERITAGE_META.blk_us;
  const np = loadCustomPacks().namePools;
  if (gender === 'woman') {
    const pool = resolveNamePool(meta.femaleNames, np.femaleFirst, np.mode);
    return pick(pool, rng);
  }
  if (gender === 'non-binary') {
    const pool = resolveNamePool(meta.neutralNames, np.neutralFirst, np.mode);
    return pick(pool, rng);
  }
  const pool = resolveNamePool(meta.maleNames, np.maleFirst, np.mode);
  return pick(pool, rng);
}

export function nameFromHeritage(
  heritage: HeritageMixEntry[],
  rng: () => number,
  gender: Gender = 'man',
  forcedSurname?: string
): { name: string; skinTone: string } {
  const lead = heritage[0]?.code ?? 'blk_us';
  const meta = HERITAGE_META[lead] ?? HERITAGE_META.blk_us;
  const np = loadCustomPacks().namePools;
  const first = firstNameForGender(heritage, gender, rng);
  const lastPool = resolveNamePool(meta.lastNames, np.lastNames, np.mode);
  const last = forcedSurname?.trim() || pick(lastPool, rng);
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
  const np = loadCustomPacks().namePools;
  const basePool = isScar ? SCAR_NICKNAMES : NICKNAME_PREFIXES;
  const customList = isScar ? np.scarNicknames : np.nicknames;
  const pool = resolveNamePool(basePool, customList, np.mode);
  const fresh = pool.filter((nick) => !used.has(nick));
  const candidates = fresh.length > 0 ? fresh : pool;
  const chosen = pick(candidates, rng);
  if (!chosen) return currentName.split(' ')[0] ?? 'Runner';
  return chosen;
}

export function randomQuote(npc: Npc, rng: () => number): string {
  const dp = loadCustomPacks().dialoguePools;
  const trait = npc.traits[0] ?? 'loyal';
  const basePool = TRAIT_QUOTES[trait][npc.grudge] ?? TRAIT_QUOTES.loyal.none;
  let line: string;
  if (dp && dp.quotes.length > 0) {
    if (dp.mode === 'override') {
      line = pick(dp.quotes, rng);
    } else {
      line = rng() < 0.3 ? pick(dp.quotes, rng) : pick([...basePool, ...dp.quotes], rng);
    }
  } else {
    line = pick(basePool, rng);
  }
  // Safe fallback token expansion for standalone callers without GameState
  if (line.includes('{')) {
    const pickTok = (custom: string[] | undefined, fallback: string[]) =>
      dp?.mode === 'override' && custom && custom.length > 0
        ? pick(custom, rng)
        : pick(custom && custom.length > 0 ? [...fallback, ...custom] : fallback, rng);
    line = line
      .replace(/\{bro\}/gi, pickTok(dp?.slangBro, ['homie', 'fam', 'folks']))
      .replace(/\{money\}/gi, pickTok(dp?.slangMoney, ['paper', 'bread', 'cash']))
      .replace(/\{cops\}/gi, pickTok(dp?.slangCops, ['12', 'law', 'cruisers']))
      .replace(/\{block\}/gi, pickTok(dp?.slangBlock, ['block', 'strip', 'corner']))
      .replace(/\{fight\}/gi, pickTok(dp?.slangFight, ['fade', 'static', 'hands']))
      .replace(/\{respect\}/gi, pickTok(dp?.slangRespect, ['love', 'respect', 'props']))
      .replace(/\{npc\}/gi, npc.name.split(' ')[0] || npc.name);
  }
  return line;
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

