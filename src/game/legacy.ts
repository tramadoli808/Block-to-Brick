import {
  JOBS,
  NATURAL_HAIR_COLORS,
  ORIGINS,
  hairPoolForGender,
} from './data';
import { applyLifetimePerksToPlayer } from './achievements';
import { defaultBodyState } from './bodyAndEncounters';
import { getFallbackHomeTileId, getTile } from './cityGenerator';
import {
  getCustomFacialHairById,
  getCustomHairStyleById,
  isCustomFacialHairId,
  isCustomHairStyleId,
} from './customHairs';
import {
  formatPersonName,
  generateHeritage,
  getDisplayRank,
  nameFromHeritage,
} from './heritage';
import { archiveMusicReduxOnHeir, archiveMusicReduxOnNewStranger } from './musicRedux';
import { defaultSkills } from './lifeSim';
import {
  deriveOriginForHeir,
  getNpcParentIds,
  isBiologicalKin,
  isChildRoleLabel,
  isFatherRole,
  isMotherRole,
  isSiblingRole,
  nieceNephewRoleLabel,
  playerEntityId,
  repairLineageState,
  siblingRoleLabel,
  stampInitialFamilyLineage,
} from './lineage';
import { eliminateGangLeader, getPairTreaty, setPairTreaty } from './gangPolitics';
import { getActiveSectorKey } from './region';
import { clamp, cloneGameState, computeAgeMonths, createRng, getBirthYear, normalizeBirthMonth, pick, uid } from './utils';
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
  const pEntityId = playerEntityId(p.timelineGen);
  if (
    state.graveyard.some(
      (g) =>
        (g.playerEntityId && g.playerEntityId === pEntityId) ||
        (g.timelineGen === p.timelineGen && g.name === p.name && g.yearDied === state.timeline_year)
    )
  ) {
    return;
  }
  const band = p.gangId ? state.gangs.find((g) => g.id === p.gangId)?.color ?? null : null;
  const lastTileId = `${p.tileCol},${p.tileRow}`;
  const entry: GraveyardEntry = {
    id: uid('grave'),
    playerEntityId: pEntityId,
    name: p.name,
    gender: p.gender,
    ageYears: p.ageYears,
    ageMonths: p.ageMonths,
    birthMonth: normalizeBirthMonth(p.birthMonth ?? 1),
    yearBorn: getBirthYear(state.timeline_year, state.month, p.ageYears, p.birthMonth ?? 1),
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
    eyeColor: p.eyeColor,
    eyeExpr: p.eyeExpr,
    browStyle: p.browStyle,
    mouthExpr: p.mouthExpr,
    scars: p.scars,
    heritage: p.heritage,
    timelineGen: p.timelineGen,
    lastTileId,
    sectorKey: getActiveSectorKey(state),
  };
  state.graveyard.unshift(entry);
  state.memorials.push({
    id: uid('mur'),
    name: p.name,
    tileId: lastTileId,
    col: p.tileCol,
    row: p.tileRow,
    sectorKey: getActiveSectorKey(state),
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

function resolveBestOwnedHomeTileId(state: GameState, preferredTileId: string): string {
  const preferred = state.tiles.find((t) => t.id === preferredTileId && t.owner === 'player');
  if (preferred) return preferred.id;
  const ownedProps = [...state.properties]
    .filter((pr) => {
      const tile = state.tiles.find((t) => t.id === pr.tileId);
      return Boolean(tile && tile.owner === 'player' && !tile.isRoad && !tile.isWater);
    })
    .sort((a, b) => b.purchasePrice - a.purchasePrice);
  if (ownedProps.length > 0) return ownedProps[0].tileId;
  return getFallbackHomeTileId(state);
}

function matureWorldRoleForAge(npc: Npc): string {
  const r = npc.role;
  if (npc.age >= 18) {
    if (r.endsWith("'s Teen") || r.endsWith("'s Kid") || r.endsWith("'s Baby")) return 'Young Local';
    if (/\b(niece|nephew|sibling's baby|sibling's kid)\b/i.test(r)) {
      return nieceNephewRoleLabel(npc.gender, npc.age);
    }
  } else if (npc.age >= 15) {
    if (r.endsWith("'s Kid") || r.endsWith("'s Baby")) return r.replace(/'s (Kid|Baby)$/, "'s Teen");
    if (r === "Sibling's Baby") return "Sibling's Kid";
  } else if (npc.age >= 1) {
    if (r.endsWith("'s Baby")) return r.replace(/'s Baby$/, "'s Kid");
    if (r === "Sibling's Baby") return "Sibling's Kid";
  }
  return r;
}

function coolCityHeatAndSweep(state: GameState): void {
  state.city.heatLevel = clamp(Math.round((state.city.heatLevel ?? 16) * 0.35), 10, 35);
  const crisisKind = state.city.activeCrisis?.kind ?? null;
  state.city.policeSweepActive =
    state.city.activeModifier === 'taskforce' ||
    crisisKind === 'crackdown' ||
    crisisKind === 'armageddon';
}

function scrubRegionForNewGen(
  state: GameState,
  prevPlayerName: string,
  mode: 'stranger' | 'heir',
  keepHeirGangBeef: boolean
): void {
  const region = state.region;
  if (!region?.sectors) return;
  const activeKey = region.activeSectorKey;
  const prevNameLow = prevPlayerName.trim().toLowerCase();
  const isStranger = mode === 'stranger';

  for (const key of Object.keys(region.sectors) as Array<keyof typeof region.sectors>) {
    const sec = region.sectors[key];
    if (!sec) continue;
    const isActive = key === activeKey;

    if (isStranger) {
      sec.playerHeat = isActive ? 4 : 0;
      sec.saturation = 0;
      sec.policeSweepActive = false;
      sec.heatLevel = Math.min(sec.heatLevel ?? 16, 28);
    } else {
      sec.playerHeat = isActive ? 6 : clamp(Math.round((sec.playerHeat ?? 0) * 0.25), 0, 12);
      sec.heatLevel = isActive
        ? state.city.heatLevel
        : Math.min(sec.heatLevel ?? 16, 40);
      sec.policeSweepActive = isActive ? state.city.policeSweepActive : false;
    }

    const snap = sec.snapshot;
    if (!snap) continue;

    snap.playerHeat = sec.playerHeat;

    if (isStranger) {
      delete snap.homeTileId;
      snap.tilePatches = (snap.tilePatches ?? []).map((patch) =>
        patch.owner === 'player'
          ? {
              ...patch,
              owner: patch.gangId ?? null,
              upgradeLevel: 0,
              isFront: false,
              heat: 0,
            }
          : patch
      );
    }

    if (snap.localGangs && snap.localGangs.length > 0) {
      snap.localGangs = snap.localGangs.map((lg) => {
        const nextLg = { ...lg };
        if (prevNameLow && nextLg.leaderName && nextLg.leaderName.trim().toLowerCase() === prevNameLow) {
          nextLg.leaderName = '';
          nextLg.leaderVacancyUntilTurn = Math.max(nextLg.leaderVacancyUntilTurn ?? 0, state.turn + 1);
          nextLg.lastMove = `${prevPlayerName} left the seat vacant.`;
        }
        if (isStranger || !keepHeirGangBeef) {
          nextLg.grudge = 'none';
          nextLg.relation = clamp(Math.round((nextLg.relation ?? 0) * 0.25), -18, 16);
          nextLg.cavalryActive = false;
        }
        return nextLg;
      });
    }
  }
}

export function continueAsHeirWithFactories(prev: GameState, heirNpcId: string, factories: LegacyRunFactories): GameState {
  const next = cloneGameState(prev, { tiles: true });
  const heir = next.npcs.find((n) => n.id === heirNpcId && n.alive);
  if (!heir) return sameTimelineNewRunWithFactories(prev, factories);

  // Guarantee deceased player is recorded in graveyard before remapping generation
  if (!prev.player.dead) {
    next.player.dead = true;
    next.player.causeOfDeath = prev.player.causeOfDeath || 'Passed the torch.';
  }
  recordDeath(next);

  const deceasedEntityId = playerEntityId(prev.player.timelineGen);
  const newGen = prev.player.timelineGen + 1;
  const newEntityId = playerEntityId(newGen);
  const rng = createRng(next.city.seed + next.timeline_year * 41 + newGen * 73);

  const inherited = Math.round(prev.player.bank * 0.8 + prev.player.cash * 0.45);
  const ageJump = heir.age < 18 ? 18 - heir.age : 1;
  const newHeirAge = Math.max(18, heir.age + (heir.age >= 18 ? 1 : 0));

  // Determine exact heir relationship to deceased player
  const heirParentIds = getNpcParentIds(heir);
  const isChildHeir = Boolean(heir.isChild || heirParentIds.includes(deceasedEntityId));
  const isSpouseHeir =
    !isChildHeir &&
    Boolean(heir.married || heir.engaged || heir.id === prev.player.partnerNpcId);
  const isSiblingHeir =
    !isChildHeir &&
    !isSpouseHeir &&
    (isSiblingRole(heir.role) ||
      Boolean(heir.isSecretBio) ||
      Boolean(prev.player.bioMotherId && heirParentIds.includes(prev.player.bioMotherId)) ||
      Boolean(prev.player.bioFatherId && heirParentIds.includes(prev.player.bioFatherId)));
  const isParentHeir =
    !isChildHeir &&
    !isSpouseHeir &&
    !isSiblingHeir &&
    (isMotherRole(heir.role) ||
      isFatherRole(heir.role) ||
      heir.id === prev.player.bioMotherId ||
      heir.id === prev.player.bioFatherId);

  const heirKind: 'child' | 'spouse' | 'sibling' | 'parent' | 'homie' = isChildHeir
    ? 'child'
    : isSpouseHeir
      ? 'spouse'
      : isSiblingHeir
        ? 'sibling'
        : isParentHeir
          ? 'parent'
          : 'homie';

  // Resolve the heir's true biological parents BEFORE modifying NPC roles
  let heirBioMomId: string | null = heir.motherNpcId ?? null;
  let heirBioDadId: string | null = heir.fatherNpcId ?? null;
  if (heirKind === 'child') {
    if (!heirBioMomId && !heirBioDadId) {
      // Fallback for pre-patch saves where child did not store motherNpcId/fatherNpcId
      if (prev.player.gender === 'woman') {
        heirBioMomId = deceasedEntityId;
        heirBioDadId =
          heirParentIds.find((id) => id !== deceasedEntityId) ??
          prev.player.partnerNpcId ??
          null;
      } else {
        heirBioDadId = deceasedEntityId;
        heirBioMomId =
          heirParentIds.find((id) => id !== deceasedEntityId) ??
          prev.player.partnerNpcId ??
          null;
      }
    } else {
      if (prev.player.gender === 'man' && !heirBioDadId) heirBioDadId = deceasedEntityId;
      if (prev.player.gender === 'woman' && !heirBioMomId) heirBioMomId = deceasedEntityId;
    }
  } else if (heirKind === 'sibling') {
    heirBioMomId = heirBioMomId ?? prev.player.bioMotherId ?? null;
    heirBioDadId = heirBioDadId ?? (heir.isSecretBio ? null : prev.player.bioFatherId ?? null);
  } else if (heirKind === 'parent') {
    if (!heirBioMomId) {
      const gMom = next.npcs.find((n) => n.group === 'family' && /\b(grandma|grandmother)\b/i.test(n.role));
      if (gMom) heirBioMomId = gMom.id;
    }
    if (!heirBioDadId) {
      const gDad = next.npcs.find((n) => n.group === 'family' && /\b(grandpa|grandfather)\b/i.test(n.role));
      if (gDad) heirBioDadId = gDad.id;
    }
  }

  // Subtle surname hyphenation option for children raised by a second parent
  const coParent =
    heirKind === 'child'
      ? next.npcs.find((n) => n.id === (heirBioMomId === deceasedEntityId ? heirBioDadId : heirBioMomId))
      : undefined;
  const pLast = prev.player.name.trim().split(/\s+/).slice(-1)[0];
  let heirName = heir.name;
  if (heirKind === 'child' && coParent && !heir.name.includes('-') && rng() < 0.2) {
    const partLast = coParent.name.trim().split(/\s+/).slice(-1)[0];
    const first = heir.name.trim().split(/\s+/)[0];
    if (partLast && pLast && partLast !== pLast && !heir.name.includes(partLast)) {
      heirName = `${first} ${pLast}-${partLast}`;
    }
  }

  const validHairs = hairPoolForGender(heir.gender);
  const keepCustom = isCustomHairStyleId(heir.hairStyle) && Boolean(getCustomHairStyleById(heir.hairStyle));
  const safeHair: HairStyle = keepCustom || validHairs.includes(heir.hairStyle) ? heir.hairStyle : pick(validHairs, rng);
  const keepCustomFacial =
    isCustomFacialHairId(heir.facialHair) && Boolean(getCustomFacialHairById(heir.facialHair));
  const safeFacial: FacialHair =
    heir.gender === 'man'
      ? keepCustomFacial || !isCustomFacialHairId(heir.facialHair)
        ? heir.facialHair
        : 'none'
      : 'none';

  // Advance timeline by exact ageJump so surviving parents, siblings & world stay age-consistent
  next.timeline_year += ageJump;
  next.turn += 1;
  next.month = 1;
  next.prison = null;
  next.pendingTrial = null;

  // Unconditionally vacate dead previous player from any Shot Caller seat (prevents Jr. name collision bug!)
  const prevGangObj = prev.player.gangId ? next.gangs.find((g) => g.id === prev.player.gangId) : null;
  for (const g of next.gangs) {
    if (g.isActive && g.leaderName === prev.player.name) {
      eliminateGangLeader(next, g, prev.player.name, prev.player.causeOfDeath || 'Passed away', {
        skipWipeCheck: true,
        vacancyTurns: 1,
        strengthPenalty: 4,
        cohesionPenalty: 0.08,
      });
    }
    // Soften deceased parent's extreme personal turf war heat unless heir actively reps a rival gang
    if (!heir.gangId || heir.gangId !== prev.player.gangId) {
      g.grudge = 'none';
      g.relation = clamp(Math.round((g.relation ?? 0) * 0.25), -20, 20);
      g.cavalryActive = false;
      if (prevGangObj && g.id !== prevGangObj.id) {
        const treaty = getPairTreaty(prevGangObj, g.id);
        if (treaty.status === 'blood') {
          setPairTreaty(prevGangObj, g, 'beef', next.turn, {
            score: -28,
            disrespect: 40,
            reason: 'Cooldown after leadership passing',
          });
        } else if (treaty.status === 'beef') {
          setPairTreaty(prevGangObj, g, 'neutral', next.turn, {
            score: 0,
            disrespect: 15,
            reason: 'Faded after leadership passing',
          });
        }
      }
    }
  }

  // Birth any carried pregnancy left behind by deceased player (both NPC carriers and female player carriers)
  const halfSiblingsBorn: Npc[] = [];
  for (const pr of next.pregnancies ?? []) {
    const monthsRemaining = Math.max(1, 9 - pr.monthsElapsed);
    if (ageJump * 12 < monthsRemaining) continue;

    if (pr.carrier === 'npc' && pr.motherNpcId) {
      const mom = next.npcs.find((n) => n.id === pr.motherNpcId && n.alive);
      if (!mom) continue;
      const babyAge = Math.max(0, ageJump - 1);
      const babyGender: Gender = rng() < 0.48 ? 'woman' : 'man';
      const momLast = mom.name.trim().split(/\s+/).slice(-1)[0];
      const babyRole =
        heirKind === 'child'
          ? siblingRoleLabel(babyGender, babyAge, newHeirAge)
          : heirKind === 'spouse'
            ? babyAge >= 18
              ? 'Your Adult Child'
              : 'Your Kid'
            : heirKind === 'sibling'
              ? babyGender === 'woman'
                ? 'Niece'
                : 'Nephew'
              : heirKind === 'parent'
                ? babyGender === 'woman'
                  ? 'Granddaughter'
                  : 'Grandson'
                : 'Late Homie’s Kid';
      const newborn = factories.createNpc(
        uid('hsib'),
        babyRole,
        heirKind === 'homie' ? 'homie' : 'family',
        null,
        mom.tileId,
        babyAge,
        heirKind === 'homie' ? 28 : 64,
        rng,
        {
          gender: babyGender,
          heritage: prev.player.heritage,
          skinTone: rng() < 0.5 ? mom.skinTone : prev.player.skinTone,
          isChild: heirKind === 'spouse' && babyAge < 18,
          motherNpcId: mom.id,
          fatherNpcId: deceasedEntityId,
          parentNpcId: mom.id,
          otherParentNpcId: deceasedEntityId,
          sectorKey: mom.sectorKey ?? getActiveSectorKey(next),
          homeSectorKey: mom.homeSectorKey ?? mom.sectorKey ?? getActiveSectorKey(next),
        },
        pLast || momLast
      );
      halfSiblingsBorn.push(newborn);
    } else if (pr.carrier === 'player') {
      // Pregnant female player died; deliver if near-term or survived into delivery before passing
      if (pr.monthsElapsed < 7 && rng() < 0.5) continue;
      const dad = pr.fatherNpcId ? next.npcs.find((n) => n.id === pr.fatherNpcId && n.alive) : undefined;
      const babyAge = Math.max(0, ageJump - 1);
      const babyGender: Gender = rng() < 0.48 ? 'woman' : 'man';
      const babyRole =
        heirKind === 'child'
          ? siblingRoleLabel(babyGender, babyAge, newHeirAge)
          : heirKind === 'spouse'
            ? babyAge >= 18
              ? 'Your Adult Child'
              : 'Your Kid'
            : heirKind === 'sibling'
              ? babyGender === 'woman'
                ? 'Niece'
                : 'Nephew'
              : heirKind === 'parent'
                ? babyGender === 'woman'
                  ? 'Granddaughter'
                  : 'Grandson'
                : 'Late Homie’s Kid';
      const newborn = factories.createNpc(
        uid('hsib'),
        babyRole,
        heirKind === 'homie' ? 'homie' : 'family',
        null,
        dad?.tileId ?? heir.tileId,
        babyAge,
        heirKind === 'homie' ? 28 : 64,
        rng,
        {
          gender: babyGender,
          heritage: prev.player.heritage,
          skinTone: dad ? (rng() < 0.5 ? dad.skinTone : prev.player.skinTone) : prev.player.skinTone,
          isChild: heirKind === 'spouse' && babyAge < 18,
          motherNpcId: deceasedEntityId,
          fatherNpcId: dad?.id ?? null,
          parentNpcId: deceasedEntityId,
          otherParentNpcId: dad?.id,
          sectorKey: dad?.sectorKey ?? heir.sectorKey ?? getActiveSectorKey(next),
          homeSectorKey: dad?.homeSectorKey ?? dad?.sectorKey ?? heir.homeSectorKey ?? heir.sectorKey ?? getActiveSectorKey(next),
        },
        pLast
      );
      halfSiblingsBorn.push(newborn);
    }
  }

  // Pre-resolve parent-heir identity & AT MOST ONE co-parent before iterating NPCs
  // so two NPCs can never both get matched/promoted as spouses and non-binary parents resolve cleanly.
  const isMomHeir =
    heirKind === 'parent' &&
    (heir.id === prev.player.bioMotherId ||
      (!prev.player.bioFatherId && heir.id !== prev.player.bioFatherId && isMotherRole(heir.role)));
  const isDadHeir =
    heirKind === 'parent' &&
    !isMomHeir &&
    (heir.id === prev.player.bioFatherId || isFatherRole(heir.role));

  let matchedCoParentId: string | null = null;
  let coParentStatus: 'married' | 'dating' | 'separated' | 'none' = 'none';
  if (heirKind === 'parent') {
    const candidates = next.npcs.filter((n) => n.id !== heir.id && n.alive);
    const directPartner = heir.partnerNpcId
      ? candidates.find((n) => n.id === heir.partnerNpcId)
      : undefined;
    const expectedOtherBioId = isMomHeir
      ? prev.player.bioFatherId
      : isDadHeir
        ? prev.player.bioMotherId
        : null;
    const bioOther = expectedOtherBioId ? candidates.find((n) => n.id === expectedOtherBioId) : undefined;
    const roleOther =
      !heir.partnerNpcId && !expectedOtherBioId
        ? candidates.find((n) =>
            isMomHeir ? isFatherRole(n.role) : isDadHeir ? isMotherRole(n.role) : false
          )
        : undefined;
    const foundOther = directPartner ?? bioOther ?? roleOther;
    if (foundOther) {
      matchedCoParentId = foundOther.id;
      coParentStatus =
        heir.partnerStatus && heir.partnerStatus !== 'none'
          ? heir.partnerStatus
          : foundOther.partnerStatus && foundOther.partnerStatus !== 'none'
            ? foundOther.partnerStatus
            : 'separated';
    }
  }

  // Advance surviving NPCs by ageJump, resolve prison sentences, natural elder passings & generational role remapping
  const survivingNpcs: Npc[] = [];
  let parentPartnerNpcId: string | null = null;
  for (const raw of next.npcs) {
    if (raw.id === heir.id) continue;

    // Preserve dead NPC memorials intact without aging them
    if (!raw.alive) {
      survivingNpcs.push({
        ...raw,
        isChild: false,
        married: false,
        engaged: false,
        romance: 0,
        affairWithPlayer: false,
        cheatedOnPlayer: false,
        suspicion: 0,
      });
      continue;
    }

    const wasDeceasedChild = Boolean(raw.isChild || getNpcParentIds(raw).includes(deceasedEntityId));
    const aged = raw.age + ageJump;

    // Elderly natural passing across big generational skips (ages 84+ with multi-year skip)
    if (ageJump >= 3 && aged >= 84 && rng() < clamp((aged - 82) * 0.16, 0.25, 0.92)) {
      const deadElder: Npc = {
        ...raw,
        age: Math.min(92, aged - 1),
        alive: false,
        hp: 0,
        inPrison: false,
        prisonMonths: 0,
        isChild: false,
        married: false,
        engaged: false,
        romance: 0,
        affairWithPlayer: false,
        cheatedOnPlayer: false,
        suspicion: 0,
      };
      survivingNpcs.push(deadElder);
      continue;
    }

    // Countdown prison terms during time skip & prune forgotten jail acquaintances
    let inPrison = raw.inPrison;
    let prisonMonths = raw.prisonMonths;
    let role = raw.role;
    if (inPrison) {
      prisonMonths = Math.max(0, prisonMonths - ageJump * 12);
      if (prisonMonths <= 0) {
        inPrison = false;
        prisonMonths = 0;
        if (raw.podMet && raw.bond < 25 && !wasDeceasedChild && raw.group !== 'family') {
          continue; // walked out without trading numbers
        }
        if (role === 'Cellmate') role = 'Ex-Cellmate';
        else if (raw.podMet && role !== 'Ex-Cellmate') role = 'Ex-Inmate';
      }
    }

    // Base clean slate for all romance/affair bleed across generations
    let group: Npc['group'] = raw.group === 'partner' ? 'homie' : raw.group;
    let bond = raw.bond;
    let cutOff = raw.cutOff;
    let isChild = false;
    let motherNpcId = raw.motherNpcId;
    let fatherNpcId = raw.fatherNpcId;

    if (heirKind === 'child') {
      if (raw.id === heirBioMomId) {
        group = 'family';
        role = 'Mother';
        bond = Math.max(bond, 55);
        cutOff = false;
      } else if (raw.id === heirBioDadId) {
        group = 'family';
        role = 'Father';
        bond = Math.max(bond, 55);
        cutOff = false;
      } else if (wasDeceasedChild) {
        group = 'family';
        role = siblingRoleLabel(raw.gender, aged, newHeirAge);
        bond = Math.max(bond, 45);
      } else if (raw.id === prev.player.bioMotherId || (raw.group === 'family' && isMotherRole(raw.role))) {
        group = 'family';
        role = 'Grandma';
      } else if (raw.id === prev.player.bioFatherId || (raw.group === 'family' && isFatherRole(raw.role))) {
        group = 'family';
        role = 'Grandpa';
      } else if (raw.group === 'family' && /\b(grandma|grandmother|grandpa|grandfather)\b/i.test(raw.role)) {
        role = raw.gender === 'woman' ? 'Great-Grandma' : 'Great-Grandpa';
      } else if (raw.group === 'family' && (isSiblingRole(raw.role) || raw.isSecretBio)) {
        group = 'family';
        role = raw.gender === 'woman' ? 'Aunt' : raw.gender === 'man' ? 'Uncle' : 'Relative';
      } else if (raw.group === 'family' && /\b(aunt|aunty|uncle)\b/i.test(raw.role)) {
        role = raw.gender === 'woman' ? 'Great-Aunt' : 'Great-Uncle';
      } else if (raw.group === 'family' && /\b(niece|nephew|sibling's)\b/i.test(raw.role)) {
        role = 'Cousin';
      } else {
        role = matureWorldRoleForAge({ ...raw, age: aged, role });
      }
    } else if (heirKind === 'sibling') {
      if (wasDeceasedChild) {
        group = 'family';
        role = nieceNephewRoleLabel(raw.gender, aged);
      } else if (raw.group === 'family' && isSiblingRole(raw.role)) {
        role = siblingRoleLabel(raw.gender, aged, newHeirAge);
      } else {
        role = matureWorldRoleForAge({ ...raw, age: aged, role });
      }
    } else if (heirKind === 'spouse') {
      if (wasDeceasedChild) {
        group = 'family';
        const isBioWithSpouse = raw.motherNpcId === heir.id || raw.fatherNpcId === heir.id;
        isChild = true;
        role = aged >= 18 ? 'Your Adult Child' : aged >= 13 ? 'Your Teen' : 'Your Kid';
        if (isBioWithSpouse) {
          if (raw.motherNpcId === heir.id) motherNpcId = newEntityId;
          if (raw.fatherNpcId === heir.id) fatherNpcId = newEntityId;
        }
      } else if (raw.group === 'family' && isMotherRole(raw.role)) {
        role = 'Mother-in-Law';
      } else if (raw.group === 'family' && isFatherRole(raw.role)) {
        role = 'Father-in-Law';
      } else {
        role = matureWorldRoleForAge({ ...raw, age: aged, role });
      }
    } else if (heirKind === 'parent') {
      const isOtherParent = Boolean(matchedCoParentId && raw.id === matchedCoParentId);

      if (isOtherParent) {
        isChild = false;
        if (coParentStatus === 'married') {
          group = 'partner';
          role = raw.gender === 'woman' ? 'Wife' : raw.gender === 'man' ? 'Husband' : 'Spouse';
          bond = Math.max(bond, 55);
          parentPartnerNpcId = raw.id;
        } else if (coParentStatus === 'dating') {
          group = 'partner';
          role = raw.gender === 'woman' ? 'Girlfriend' : raw.gender === 'man' ? 'Boyfriend' : 'Partner';
          bond = Math.max(bond, 35);
          parentPartnerNpcId = raw.id;
        } else {
          // Separated co-parents stay non-romantic with existing bond intact
          group = 'family';
          role = 'Co-Parent';
        }
      } else if (wasDeceasedChild) {
        group = 'family';
        role = raw.gender === 'woman' ? 'Granddaughter' : 'Grandson';
      } else if (raw.group === 'family' && (isSiblingRole(raw.role) || raw.isSecretBio)) {
        group = 'family';
        isChild = aged < 18;
        role = aged >= 18
          ? (raw.gender === 'woman' ? 'Your Adult Daughter' : raw.gender === 'man' ? 'Your Adult Son' : 'Your Adult Child')
          : (raw.gender === 'woman' ? 'Your Daughter' : raw.gender === 'man' ? 'Your Son' : 'Your Kid');
        // Never overwrite parentage on secret half-siblings or NPCs already linked to a different bio parent
        if (!raw.isSecretBio) {
          if (isMomHeir && (!motherNpcId || motherNpcId === heir.id)) motherNpcId = newEntityId;
          if (isDadHeir && (!fatherNpcId || fatherNpcId === heir.id)) fatherNpcId = newEntityId;
        }
      } else if (raw.group === 'family' && /\b(grandma|grandmother|grandpa|grandfather)\b/i.test(raw.role)) {
        group = 'family';
        role = raw.gender === 'woman' ? 'Mother' : 'Father';
        if (raw.gender === 'woman' && !heirBioMomId) heirBioMomId = raw.id;
        if (raw.gender === 'man' && !heirBioDadId) heirBioDadId = raw.id;
      } else if (raw.group === 'family' && /\b(aunt|aunty|uncle)\b/i.test(raw.role)) {
        group = 'family';
        role = siblingRoleLabel(raw.gender, aged, newHeirAge);
      } else if (raw.group === 'family' && /\b(niece|nephew)\b/i.test(raw.role)) {
        group = 'family';
        role = raw.gender === 'woman' ? 'Granddaughter' : 'Grandson';
      } else {
        role = matureWorldRoleForAge({ ...raw, age: aged, role });
      }
    } else {
      // Fallback homie heir: deceased's kids aren't yours
      if (wasDeceasedChild) {
        group = 'homie';
        role = aged >= 18 ? 'Late Homie’s Kid' : 'Godchild';
      } else {
        role = matureWorldRoleForAge({ ...raw, age: aged, role });
      }
    }

    const isParentPartner = Boolean(heirKind === 'parent' && matchedCoParentId === raw.id);
    const isParentMarriedSpouse = isParentPartner && coParentStatus === 'married';
    const isParentDatingPartner = isParentPartner && coParentStatus === 'dating';
    survivingNpcs.push({
      ...raw,
      age: aged,
      role,
      group,
      bond,
      cutOff,
      isChild,
      inPrison,
      prisonMonths,
      motherNpcId,
      fatherNpcId,
      partnerNpcId: isParentPartner ? null : raw.partnerNpcId,
      partnerStatus: isParentPartner ? coParentStatus : raw.partnerStatus,
      married: isParentMarriedSpouse,
      engaged: false,
      romance: isParentMarriedSpouse
        ? Math.max(raw.romance ?? 0, 82)
        : isParentDatingPartner
          ? Math.max(raw.romance ?? 0, 58)
          : 0,
      affairWithPlayer: false,
      cheatedOnPlayer: false,
      suspicion: 0,
    });
  }

  // Birth any carried world pregnancies that finish across the time skip
  const remainingWorldPregnancies = [];
  for (const wp of next.worldPregnancies ?? []) {
    const monthsRemaining = Math.max(1, 9 - wp.monthsElapsed);
    if (ageJump * 12 < monthsRemaining) {
      remainingWorldPregnancies.push({
        ...wp,
        monthsElapsed: wp.monthsElapsed + ageJump * 12,
      });
      continue;
    }
    const mom = wp.motherNpcId ? survivingNpcs.find((n) => n.id === wp.motherNpcId && n.alive) : undefined;
    const dad = wp.fatherNpcId ? survivingNpcs.find((n) => n.id === wp.fatherNpcId && n.alive) : undefined;
    // If a mother was explicitly tracked and died during the skip, do not birth an orphaned mid-term pregnancy
    if (wp.motherNpcId && !mom && wp.monthsElapsed < 8) continue;
    const anchor = mom ?? dad;
    if (!anchor) continue;
    const babyAge = Math.max(0, ageJump - 1);
    const babyGender: Gender = rng() < 0.48 ? 'woman' : 'man';
    const isSibAnchor = anchor.group === 'family' && isSiblingRole(anchor.role);
    const isParentAnchor = anchor.group === 'family' && (isMotherRole(anchor.role) || isFatherRole(anchor.role));
    const isGrandAnchor = anchor.group === 'family' && /\b(grandma|grandmother|grandpa|grandfather)\b/i.test(anchor.role);
    const anchorFirst = anchor.name.trim().split(/\s+/)[0];
    const babyRole = isSibAnchor
      ? nieceNephewRoleLabel(babyGender, babyAge)
      : isParentAnchor
        ? siblingRoleLabel(babyGender, babyAge, newHeirAge)
        : isGrandAnchor
          ? babyGender === 'woman'
            ? 'Aunt'
            : babyGender === 'man'
              ? 'Uncle'
              : 'Relative'
          : babyAge >= 18
            ? 'Young Local'
            : babyAge >= 15
              ? `${anchorFirst}'s Teen`
              : `${anchorFirst}'s Kid`;
    const baby = factories.createNpc(
      uid('wpkid'),
      babyRole,
      anchor.group === 'family' ? 'family' : 'homie',
      null,
      anchor.tileId,
      babyAge,
      anchor.group === 'family' ? clamp(Math.round(anchor.bond * 0.7), 20, 68) : 14,
      rng,
      {
        gender: babyGender,
        heritage: anchor.heritage,
        skinTone: anchor.skinTone,
        isChild: false,
        parentNpcId: anchor.id,
        otherParentNpcId: mom && dad ? (anchor.id === mom.id ? dad.id : mom.id) : undefined,
        motherNpcId: mom?.id ?? null,
        fatherNpcId: dad?.id ?? null,
        sectorKey: anchor.sectorKey ?? getActiveSectorKey(next),
        homeSectorKey: anchor.homeSectorKey ?? anchor.sectorKey ?? getActiveSectorKey(next),
      },
      anchor.name.trim().split(/\s+/).slice(-1)[0]
    );
    survivingNpcs.push(baby);
  }

  next.npcs = [...halfSiblingsBorn, ...survivingNpcs];

  // Inherit real estate, best owned home residence, and garage vehicles (clean of hot warrants)
  const homeTileId = resolveBestOwnedHomeTileId(next, prev.player.homeTileId);
  const [hColStr, hRowStr] = homeTileId.split(',');
  const homeTile = getTile(next.tiles, Number(hColStr), Number(hRowStr));
  next.tiles.forEach((t) => {
    t.isHome = t.id === homeTileId;
  });

  const inheritedVehicles = (prev.player.vehicles ?? [])
    .filter((v) => !v.impounded)
    .map((v) => ({ ...v, hot: false, impounded: false }));
  const activeVehId = inheritedVehicles[0]?.id ?? null;

  const heirOrigin = deriveOriginForHeir(next.npcs);
  const heirRankIndex = heir.gangId
    ? clamp(heir.crewRank >= 5 ? 4 : Math.max(1, heir.crewRank || 1), 1, 4)
    : 0;

  next.player = {
    ...next.player,
    name: heirName,
    nickname: heir.nickname,
    gender: heir.gender,
    origin: heirOrigin,
    heritage: heir.heritage,
    heritageRevealed: true,
    dnaTestDone: false,
    skinTone: heir.skinTone,
    hairStyle: safeHair,
    hairColor: heir.hairColor ?? '#171414',
    hairDyed: false,
    tattoo: false,
    facialHair: safeFacial,
    earrings: heir.earrings,
    goldChain: Boolean(heir.goldChain),
    glasses: Boolean(heir.glasses),
    shirtColor: '#2d3240',
    outfitStyle: undefined,
    gangAccessory: undefined,
    eyeColor: undefined,
    eyeExpr: undefined,
    browStyle: undefined,
    mouthExpr: undefined,
    gangId: heir.gangId,
    activeInitiation: null,
    streetRankIndex: heirRankIndex,
    jobId: null,
    jobTenureMonths: 0,
    jobPerformance: 50,
    jobMovesCount: 0,
    jobSectorKey: null,
    jobAwayMonths: 0,
    scars: 0,
    bruises: 0,
    karma: 0,
    body: defaultBodyState(),
    injuries: [],
    ageYears: newHeirAge,
    ageMonths: computeAgeMonths(next.month, heir.birthMonth ?? 1),
    birthMonth: normalizeBirthMonth(heir.birthMonth ?? 1),
    cash: Math.max(180, Math.round(inherited * 0.5)),
    bank: Math.max(0, Math.round(inherited * 0.5)),
    peakCash: Math.max(180, inherited),
    hp: 100,
    maxHp: 100,
    food: 85,
    clout: Math.max(8, heir.gangId ? 14 : 8),
    heat: 6,
    stress: 12,
    fresh: 78,
    kills: 0,
    arrests: 0,
    prisonMonths: 0,
    wantedFugitive: false,
    carLoanNpcId: null,
    carryWeaponId: null,
    weapons: [],
    vehicles: inheritedVehicles,
    activeVehicleId: activeVehId,
    hasCar: Boolean(activeVehId),
    partnerNpcId: heirKind === 'parent' ? parentPartnerNpcId : null,
    bioMotherId: heirBioMomId,
    bioFatherId: heirBioDadId,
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
    rentedSectorKey: null,
    primaryHomeInfo: null,
    housingStatus: homeTile?.owner === 'player' ? 'owned' : 'starter',
    homelessMonths: 0,
    couchHostNpcId: null,
    evictionHistory: 0,
    cheatingCount: 0,
    activeMission: null,
    scannerActiveTurn: 0,
    lastAmbushTurn: undefined,
    nextPropDiscountPct: 0,
    musicReleases: [],
    musicBeefs: [],
    cypherStreak: 0,
    drugStash: { herb: 0, pills: 0, hard: 0 },
    drugTolerance: 0,
    trapHeat: 0,
    labelDealActive: false,
    labelDealAdvanceTurn: undefined,
    artistName: heirName,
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
    focus: undefined,
    jobInterviews: {},
    tileCol: homeTile?.col ?? 1,
    tileRow: homeTile?.row ?? 1,
    homeTileId,
    sectorHomes: { [getActiveSectorKey(next)]: homeTileId },
    sectorLeases: {},
    securityDetailTier: 0,
    legalRetainerTier: 0,
    cargoManifest: {},
    hasStarted: true,
    dead: false,
    retired: false,
    retirementInfo: null,
    worldExtinct: false,
    causeOfDeath: '',
    timelineGen: newGen,
  };

  next.pendingAmbush = null;
  next.pendingCheckpoint = null;
  next.pendingEvent = null;
  next.pendingEncounter = null;
  next.eventCooldowns = {};
  next.turnActions = {};
  next.rackets = [];
  next.pregnancies = [];
  next.worldPregnancies = remainingWorldPregnancies;
  next.pendingAlerts = [];
  next.monthlyLeads = [];
  coolCityHeatAndSweep(next);
  archiveMusicReduxOnHeir(
    next,
    prev.player,
    prev.player.artistName || prev.player.nickname || prev.player.name,
    prev.player.timelineGen
  );
  scrubRegionForNewGen(next, prev.player.name, 'heir', Boolean(heir.gangId && heir.gangId === prev.player.gangId));

  repairLineageState(next);

  const prevGang = prev.player.gangId ? next.gangs.find((g) => g.id === prev.player.gangId) : null;
  const assetNotes: string[] = [];
  if (inherited > 0) assetNotes.push(`$${inherited} estate`);
  if (next.properties.length > 0) assetNotes.push(`${next.properties.length} prop${next.properties.length === 1 ? '' : 's'}`);
  if (inheritedVehicles.length > 0) assetNotes.push(`${inheritedVehicles.length} car${inheritedVehicles.length === 1 ? '' : 's'}`);
  if (prevGang && !heir.gangId) assetNotes.push(`${prevGang.tag} family name`);

  next.feed = [
    {
      id: uid('f_heir'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'milestone',
      location: homeTile?.label ?? next.city.name,
      title: `${heirName} Steps Into Gen ${newGen} (${next.timeline_year})`,
      body: `${ageJump > 1 ? `Skipped +${ageJump} years to age ${newHeirAge}. ` : ''}Inherited ${assetNotes.join(', ') || 'a clean slate'} while keeping your own personal beefs and heat wiped clean.`,
      deltas: [
        { label: `+$${inherited}`, tone: 'gold' },
        ...(ageJump > 1 ? [{ label: `+${ageJump} yrs`, tone: 'blue' as const }] : []),
        ...(inheritedVehicles.length > 0 ? [{ label: `${inheritedVehicles.length} car`, tone: 'pos' as const }] : []),
      ],
    },
  ];
  next.banners = [
    {
      id: uid('bn_heir'),
      title: `Gen ${newGen} · ${heirName}`,
      detail: `${ageJump > 1 ? `+${ageJump} yrs · ` : ''}${next.timeline_year}`,
      tone: 'gold',
    },
  ];

  // Ensure no biological kin leaked through any check
  for (const n of next.npcs) {
    if (isBiologicalKin(next, n)) {
      n.romance = 0;
      n.affairWithPlayer = false;
    }
  }

  return factories.seedAllGangNpcs(next, factories.createNpc, 3);
}


export function sameTimelineNewRunWithFactories(prev: GameState, factories: LegacyRunFactories): GameState {
  const next = cloneGameState(prev, { tiles: true });
  const jump = 5 + Math.floor(Math.random() * 6);
  const newGen = prev.player.timelineGen + 1;
  const rng = createRng(next.city.seed + next.timeline_year * 17 + newGen * 97);
  if (!prev.player.dead) {
    next.player.dead = true;
    next.player.causeOfDeath = prev.player.causeOfDeath || 'End of the road.';
  }
  recordDeath(next);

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

  const agedGangNpcs: Npc[] = next.npcs
    .filter((n) => n.alive && n.gangId && n.group !== 'family' && n.group !== 'partner' && !n.isChild)
    .map((n) => ({
      ...n,
      age: n.age + jump,
      bond: 0,
      romance: 0,
      engaged: false,
      married: false,
      affairWithPlayer: false,
      cheatedOnPlayer: false,
      suspicion: 0,
      cutOff: false,
      grudge: 'none' as GrudgeTag,
      grudgeScore: 0,
      group: 'homie' as const,
      history: [],
    }))
    .filter((n) => n.age < 74);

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

  const newBirthMonth = 1 + Math.floor(rng() * 12);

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
    jobTenureMonths: 0,
    jobPerformance: 50,
    jobMovesCount: 0,
    jobSectorKey: null,
    jobAwayMonths: 0,
    scars: 0,
    bruises: 0,
    karma: 0,
    body: defaultBodyState(),
    injuries: [],
    ageYears: 18,
    ageMonths: computeAgeMonths(next.month, newBirthMonth),
    birthMonth: newBirthMonth,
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
    sectorHomes: {},
    sectorLeases: {},
    securityDetailTier: 0,
    legalRetainerTier: 0,
    penthouseLevel: 0,
    civicEndowment: 0,
    boats: [],
    activeBoatId: null,
    cargoManifest: {},
    hasStarted: true,
    dead: false,
    retired: false,
    retirementInfo: null,
    worldExtinct: false,
    causeOfDeath: '',
    timelineGen: newGen,
    partnerNpcId: null,
    bioMotherId: null,
    bioFatherId: null,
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
    musicReleases: [],
    musicBeefs: [],
    cypherStreak: 0,
    drugStash: { herb: 0, pills: 0, hard: 0 },
    drugTolerance: 0,
    trapHeat: 0,
    labelDealActive: false,
    labelDealAdvanceTurn: undefined,
    artistName: look.name,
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
  };

  next.player = applyLifetimePerksToPlayer(next.player);
  archiveMusicReduxOnNewStranger(
    next,
    prev.player,
    prev.player.artistName || prev.player.nickname || prev.player.name,
    prev.player.timelineGen
  );

  next.pendingAmbush = null;
  next.pendingCheckpoint = null;
  next.pendingEvent = null;
  next.pendingEncounter = null;
  next.eventCooldowns = {};
  next.turnActions = {};
  next.pregnancies = [];
  next.worldPregnancies = [];
  next.pendingAlerts = [];
  next.monthlyLeads = [];
  coolCityHeatAndSweep(next);
  scrubRegionForNewGen(next, prev.player.name, 'stranger', false);
  stampInitialFamilyLineage(next);
  repairLineageState(next);

  next.feed = [
    {
      id: uid('f_new'),
      turn: next.turn,
      month: next.month,
      year: next.timeline_year,
      category: 'milestone',
      location: next.city.name,
      title: `${look.name} Turns 18 (${next.timeline_year})`,
      body: `A new stranger starts fresh in ${next.city.name}. Old legends remain in the city graveyard, while turf and crews have shifted.`,
      deltas: [{ label: 'fresh stranger', tone: 'gold' }, { label: `${next.timeline_year}`, tone: 'blue' }],
    },
  ];
  next.banners = [{ id: uid('bn_tl'), title: `New Life · ${next.timeline_year}`, detail: `${look.name} hits the block.`, tone: 'gold' }];
  return factories.seedAllGangNpcs(next, factories.createNpc, 3);
}
