import { loadCustomPacks, type CustomDialoguePools } from './customPacks';
import { RUMOR_POOL, TRAIT_QUOTES } from './data';
import type { GameState, Npc, NpcTrait } from './types';
import { pick } from './utils';

const DEFAULT_SLANG = {
  bro: ['homie', 'fam', 'folks', 'cousin', 'twin'],
  money: ['paper', 'bread', 'bag', 'racks', 'cash'],
  cops: ['12', 'law', 'cruisers', 'taskforce', 'jakes'],
  block: ['block', 'strip', 'corner', 'ave', 'turf'],
  fight: ['fade', 'static', 'smoke', 'hands', 'issue'],
  respect: ['love', 'respect', 'props', 'word', 'juice'],
};

function getDialoguePools(): CustomDialoguePools {
  const dp = loadCustomPacks().dialoguePools;
  return {
    mode: dp?.mode === 'override' ? 'override' : 'merge',
    quotes: dp?.quotes ?? [],
    rumors: dp?.rumors ?? [],
    memories: dp?.memories ?? [],
    slangBro: dp?.slangBro ?? [],
    slangMoney: dp?.slangMoney ?? [],
    slangCops: dp?.slangCops ?? [],
    slangBlock: dp?.slangBlock ?? [],
    slangFight: dp?.slangFight ?? [],
    slangRespect: dp?.slangRespect ?? [],
  };
}

function pickSlang(custom: string[], defaults: string[], mode: 'merge' | 'override', rng: () => number): string {
  if (mode === 'override' && custom.length > 0) return pick(custom, rng);
  if (custom.length > 0) return pick([...defaults, ...custom], rng);
  return pick(defaults, rng);
}

function pickPoiLabel(state: GameState, landmark: string, fallback: string): string {
  return state.tiles.find((t) => t.landmark === landmark || t.poiType === landmark)?.label ?? fallback;
}

export function formatDialogueTemplate(
  template: string,
  state: GameState,
  npc: Npc,
  rng: () => number,
  extra?: { note?: string; date?: string }
): string {
  const dp = getDialoguePools();
  const npcGang = npc.gangId ? state.gangs.find((g) => g.id === npc.gangId) : undefined;
  const pGang = state.player.gangId ? state.gangs.find((g) => g.id === state.player.gangId) : undefined;
  const npcTile = state.tiles.find((t) => t.id === npc.tileId);
  const blockName = npcTile?.label ?? state.city.name;
  const crewName = npcGang?.name ?? pGang?.name ?? 'the streets';
  const dinerName = pickPoiLabel(state, 'diner', 'the diner');
  const pawnName = pickPoiLabel(state, 'pawn', 'the pawn shop');
  const clinicName = pickPoiLabel(state, 'clinic', 'the clinic');
  const courtName = pickPoiLabel(state, 'courthouse', 'the courthouse');

  return template
    .replace(/\{city\}/gi, state.city.name)
    .replace(/\{name\}/gi, state.player.name.split(' ')[0] || state.player.name)
    .replace(/\{npc\}/gi, npc.name.split(' ')[0] || npc.name)
    .replace(/\{block\}/gi, pickSlang(dp.slangBlock, [blockName, ...DEFAULT_SLANG.block], dp.mode, rng))
    .replace(/\{crew\}/gi, crewName)
    .replace(/\{diner\}/gi, dinerName)
    .replace(/\{pawn\}/gi, pawnName)
    .replace(/\{clinic\}/gi, clinicName)
    .replace(/\{courthouse\}/gi, courtName)
    .replace(/\{bro\}/gi, pickSlang(dp.slangBro, DEFAULT_SLANG.bro, dp.mode, rng))
    .replace(/\{money\}/gi, pickSlang(dp.slangMoney, DEFAULT_SLANG.money, dp.mode, rng))
    .replace(/\{cops\}/gi, pickSlang(dp.slangCops, DEFAULT_SLANG.cops, dp.mode, rng))
    .replace(/\{fight\}/gi, pickSlang(dp.slangFight, DEFAULT_SLANG.fight, dp.mode, rng))
    .replace(/\{respect\}/gi, pickSlang(dp.slangRespect, DEFAULT_SLANG.respect, dp.mode, rng))
    .replace(/\{note\}/gi, extra?.note ?? 'that day')
    .replace(/\{date\}/gi, extra?.date ?? 'a while back');
}

/**
 * Generates a first-person memory callback grounded in the NPC's actual recorded history.
 */
export function buildMemoryCallback(
  state: GameState,
  npc: Npc,
  rng: () => number
): string | null {
  if (npc.age < 10) return null;
  const meaningful = (npc.history ?? []).filter((h) => {
    const note = h.note.toLowerCase();
    return (
      note.length > 6 &&
      !note.startsWith('met around ') &&
      !note.startsWith('started around')
    );
  });
  if (meaningful.length === 0) return null;

  const dp = getDialoguePools();
  const entry = meaningful[Math.floor(rng() * Math.min(meaningful.length, 5))] ?? meaningful[0];
  const low = entry.note.toLowerCase();
  const dateLabel = entry.date || 'a while back';

  if (dp.memories.length > 0 && (dp.mode === 'override' || rng() < 0.35)) {
    return formatDialogueTemplate(pick(dp.memories, rng), state, npc, rng, {
      note: entry.note.replace(/\.$/, ''),
      date: dateLabel,
    });
  }

  if (/(gift|bought|slipped|cash|loan|paid|bail|rent|wire|help|treat|covered)/.test(low)) {
    return npc.bond >= 20
      ? formatDialogueTemplate(
          pick(
            [
              `Still remember back in ${dateLabel} when you looked out. I don’t forget real {respect}.`,
              `I ain’t forgot ${dateLabel} — you came through with {money} when it mattered.`,
              `Back in ${dateLabel}, you showed love without asking twice. Always got you, {bro}.`,
            ],
            rng
          ),
          state,
          npc,
          rng
        )
      : `Funny how you bring up ${dateLabel} like paper erases everything between us.`;
  }

  if (/(fight|fought|scrap|brawl|argued|fade|swing|punch|rob|shot|ambush|beef|betray|snitch|stole|press|threat|disrespect|jumped|attack)/.test(low)) {
    return npc.grudge === 'none'
      ? formatDialogueTemplate(`Crazy we actually made it past ${dateLabel}. Glad that {fight} stayed in the past.`, state, npc, rng)
      : formatDialogueTemplate(
          pick(
            [
              `Don’t act brand new after ${dateLabel}. I still remember that {fight}.`,
              `Everything shifted back in ${dateLabel}. Keep that in mind next time you slide past.`,
              `Since ${dateLabel}, I keep both eyes open whenever your name pops up.`,
            ],
            rng
          ),
          state,
          npc,
          rng
        );
  }

  if (/(squash|apolog|cool|peace|truce|made up|forgive)/.test(low)) {
    return formatDialogueTemplate(`Ever since we cleared the air in ${dateLabel}, things been smoother on the {block}.`, state, npc, rng);
  }

  if (/(prison|county|jail|visit|wrote|phone call|bail|sentence|locked)/.test(low)) {
    return npc.inPrison
      ? `Means something you kept checking in since ${dateLabel}. Time drags heavy in here.`
      : `Still appreciate how we stayed linked through that County stretch back in ${dateLabel}.`;
  }

  if (/(marri|wed|engag|date|romance|kiss|moved in|pregnant|baby|child|kid)/.test(low)) {
    return npc.bond >= 20
      ? `Think about ${dateLabel} all the time. Life moved fast after that.`
      : `Hard to look at you the same way knowing how things went back in ${dateLabel}.`;
  }

  if (/(break|divorc|cheat|affair|split|cut off)/.test(low)) {
    return `You really brought yourself back around after ${dateLabel}? Bold move.`;
  }

  if (/(promot|vouch|join|recruit|crew|leader|shot caller|rank|set)/.test(low)) {
    return formatDialogueTemplate(
      `Been putting in work together since ${dateLabel}. {crew} remembers who held it down.`,
      state,
      npc,
      rng
    );
  }

  if (/(hang|hoop|diner|studio|drink|chill|laugh|compliment|talk)/.test(low)) {
    return formatDialogueTemplate(`Last time we really chopped it up was ${dateLabel}. Good to breathe away from the {cops} for a minute.`, state, npc, rng);
  }

  if (/(fled|moved|raid|border|city)/.test(low)) {
    return formatDialogueTemplate(`Things got wild after ${dateLabel}. Never thought I’d be standing here in {city} talking to you.`, state, npc, rng);
  }

  return null;
}

/**
 * Generates a live rumor rooted in actual city state (wars, sweeps, crises, feed news,
 * imprisoned locals, player rep, regional whispers) plus Custom Pack rumors.
 */
export function generateWorldRumor(
  state: GameState,
  npc: Npc,
  rng: () => number
): string {
  const dp = getDialoguePools();
  if (dp.mode === 'override' && dp.rumors.length > 0) {
    return formatDialogueTemplate(pick(dp.rumors, rng), state, npc, rng);
  }

  const pool: string[] = [];
  const p = state.player;
  const activeGangs = state.gangs.filter((g) => g.isActive);
  const dinerName = pickPoiLabel(state, 'diner', 'the diner');
  const pawnName = pickPoiLabel(state, 'pawn', 'the pawn shop');
  const clinicName = pickPoiLabel(state, 'clinic', 'the clinic');
  const courtName = pickPoiLabel(state, 'courthouse', 'the courthouse');

  // 1. Active city crisis
  if (state.city.activeCrisis) {
    const ck = state.city.activeCrisis.kind;
    if (ck === 'riot') pool.push(`Whole strip around ${state.city.name} might pop off again before midnight — stay out the open.`);
    else if (ck === 'blackout' || ck === 'solar_emp') pool.push(`Grid engineers say power ain’t fully back yet. Cameras down on half the {block}.`);
    else if (ck === 'crackdown') pool.push(`Heard {cops} brought extra taskforce units into ${state.city.name} for the month.`);
    else if (ck === 'tsunami') pool.push(`Word is drains near the bridge and waterfront are flooded bad — half the cabs stopped running.`);
    else if (ck === 'quake') pool.push(`Crack crews checking overpasses all across ${state.city.name} after that tremor.`);
    else pool.push(`Folks are nervous about ${state.city.activeCrisis.title.toLowerCase()}. Keep extra water and cash handy.`);
  }

  // 2. Active gang wars / blood treaties / rivalries
  for (const g of activeGangs) {
    if (g.treaties) {
      for (const [otherId, rel] of Object.entries(g.treaties)) {
        const other = activeGangs.find((x) => x.id === otherId);
        if (!other || other.id <= g.id) continue;
        if (rel.status === 'blood' || rel.status === 'war') {
          pool.push(`Word is ${g.name} and ${other.name} are live on sight — stay off their border alleys.`);
          pool.push(`Heard ${g.tag} shooters been circling ${other.tag} turf after sundown.`);
        } else if (rel.status === 'beef') {
          pool.push(`Tension between ${g.name} and ${other.name} been boiling all week — one spark could kick it off.`);
        } else if (rel.status === 'truce' || rel.status === 'ceasefire' || rel.status === 'alliance' || rel.status === 'allied') {
          pool.push(`Crazy to see ${g.name} and ${other.name} holding peace. Everybody wonders how long it lasts.`);
        }
      }
    }
    if ((g.heat ?? 0) >= 65) {
      pool.push(`{cops} built a whole case board on ${g.name} down at ${courtName}.`);
    }
    if (g.leaderName && g.leaderName !== p.name && (g.leaderDeaths ?? 0) > 0) {
      pool.push(`Power vacuum in ${g.name} still got young runners testing each other for the top spot.`);
    } else if (g.leaderName && g.leaderName !== p.name) {
      pool.push(`Heard ${g.leaderName} been quiet lately — ${g.tag} moves different when the boss goes dark.`);
    }
  }

  // 3. Police sweep / high heat
  if (state.city.policeSweepActive) {
    pool.push(`Marked and unmarked {cops} running heavy sweeps across ${state.city.name}. Don’t carry dirty weight.`);
  }

  // 4. Player's own street reputation & heat
  if (p.wantedFugitive) {
    pool.push(`Your face is pinned behind the desk at ${courtName} — folks whispering you’re on the run.`);
  } else if (p.heat >= 55) {
    pool.push(`Word got around {cops} been asking questions about somebody matching your description near {block}.`);
  }
  if (p.clout >= 75) {
    pool.push(`Young heads down by ${dinerName} keep saying your name like you run half of ${state.city.name}.`);
  } else if (p.cash + p.bank >= 10000) {
    pool.push(`People notice when somebody starts stacking real {money} — watch who suddenly acts friendly.`);
  }

  // 5. Recent notable feed news
  const recentNews = (state.feed ?? []).slice(0, 12);
  for (const entry of recentNews) {
    if (entry.category === 'conflict' || entry.category === 'law' || entry.category === 'gang') {
      if (entry.title && entry.title.length <= 54 && !/met |talk|hang/i.test(entry.title)) {
        pool.push(`Still hearing talk about "${entry.title}" over by ${entry.location || state.city.name}.`);
      }
    }
  }

  // 6. Imprisoned locals
  const jailed = state.npcs.filter((n) => n.alive && n.inPrison && n.id !== npc.id);
  if (jailed.length > 0) {
    const j = pick(jailed, rng);
    pool.push(`Heard ${j.name} is still sitting in County (${Math.max(1, j.prisonMonths)}m left) waiting on word from outside.`);
  }

  // 7. Neighboring region whispers when active
  if (state.region && state.settings?.enabledPlugins?.neighbor_region) {
    const neighbors = Object.values(state.region.sectors).filter(
      (s) => s.key !== state.region!.activeSectorKey && s.kind !== 'ocean' && s.kind !== 'lake'
    );
    const hotSec = neighbors.find((s) => s.policeSweepActive || s.crisisHint);
    if (hotSec) {
      pool.push(
        hotSec.policeSweepActive
          ? `Drivers coming in from ${hotSec.name} say {cops} got checkpoints lighting up the highway.`
          : `Heard trouble spilled across ${hotSec.name} — freight prices might jump before next month.`
      );
    } else if (neighbors.length > 0) {
      const nSec = pick(neighbors, rng);
      pool.push(`Bus regulars say ${nSec.name} got different prices if you’re smart enough to move quiet.`);
    }
  }

  // 8. Dynamic city-grounded fallbacks (replaces hardcoded Violet Nine / Bone Crew lines)
  const gPick = activeGangs.length > 0 ? pick(activeGangs, rng) : null;
  if (gPick) {
    pool.push(`Heard ${gPick.name} is eyeing another corner past ${dinerName}.`);
  }
  pool.push(
    `{cops} doubled night patrols around ${state.city.name} after midnight.`,
    `Doctor over at ${clinicName} does quiet ancestry work, zero gossip.`,
    `${pawnName} pays fast cash for worn gear — no extra questions asked.`,
    `Docket at ${courtName} stays backed up months deep.`,
    `Quiet blocks stay quiet — unless somebody brings real {fight} to their front porch.`
  );

  // If custom pack has rumors in merge mode, blend them in with generous weight
  if (dp.rumors.length > 0) {
    for (const r of dp.rumors) pool.push(r);
    if (rng() < 0.35) {
      return formatDialogueTemplate(pick(dp.rumors, rng), state, npc, rng);
    }
  }

  // Guard against empty pool (fall back to RUMOR_POOL)
  const chosen = pool.length > 0 ? pick(pool, rng) : pick(RUMOR_POOL, rng);
  return formatDialogueTemplate(chosen, state, npc, rng);
}

/**
 * Context-aware NPC quote reflecting traits, grudge, bond, group, role, age, prison,
 * player heat/clout/cash/injuries, city crisis, time of day, memories, and custom packs.
 */
export function buildContextualQuote(
  state: GameState,
  npc: Npc,
  rng: () => number
): string {
  if (npc.age < 6) {
    return pick(['...peekaboo!', 'Look at this cool bug!', 'Carry me!', 'Wanna play?'], rng);
  }

  const dp = getDialoguePools();
  if (dp.mode === 'override' && dp.quotes.length > 0) {
    return formatDialogueTemplate(pick(dp.quotes, rng), state, npc, rng);
  }

  // ~28% chance to pull a genuine memory callback from Npc.history
  if (rng() < 0.28) {
    const mem = buildMemoryCallback(state, npc, rng);
    if (mem) return mem;
  }

  // ~25% chance in merge mode to use a custom pack quote
  if (dp.quotes.length > 0 && rng() < 0.25) {
    return formatDialogueTemplate(pick(dp.quotes, rng), state, npc, rng);
  }

  const p = state.player;
  const trait: NpcTrait = npc.traits[0] ?? 'loyal';
  const pool: string[] = [...(TRAIT_QUOTES[trait]?.[npc.grudge] ?? TRAIT_QUOTES.loyal.none)];

  // Prison / lockup lines
  if (npc.inPrison || state.prison) {
    if (npc.grudge === 'blood' || npc.grudge === 'beef') {
      pool.push('Bars won’t keep us separated forever.', 'Keep my name out your mouth on the tier.');
    } else if (npc.bond >= 25) {
      pool.push('Stay sharp on the yard and keep your chin up, {bro}.', 'Count the months down, not up.');
    } else {
      pool.push('Phone time costs too much to waste on small talk.', 'Everybody watching who sits next to who in here.');
    }
  } else {
    // Bond & group flavored lines
    if (npc.group === 'family') {
      if (npc.bond >= 50) {
        pool.push('You eating right lately? Stop running yourself thin out there.', 'Always a plate and a lock key here for you, {bro}.');
      } else if (npc.bond < 0) {
        pool.push('Only thing I ask is you stop bringing chaos to this porch.', 'Call me when you’re actually ready to talk straight.');
      }
    } else if (npc.group === 'partner') {
      if (npc.married || npc.engaged) {
        pool.push(
          npc.bond >= 40
            ? 'As long as you come home safe tonight, we straight.'
            : 'We living under one roof acting like two strangers lately.'
        );
      } else if (npc.romance >= 35) {
        pool.push('You always smell like trouble and cologne. Stop playing.', 'Next quiet night we get, phones stay off.');
      }
    } else if (npc.group === 'crew') {
      if (npc.bond >= 35) {
        pool.push('{crew} rides stronger when you stay visible on the {block}.', 'If opps test the line, just send the word.');
      } else {
        pool.push('Keep your stripes clean and your weight right.', 'Ranks move fast when people get sloppy.');
      }
    } else if (npc.group === 'coworker') {
      pool.push('Manager been hovering all shift — act busy if he walks out.', 'Double shift got me dreaming about Friday {money}.');
    } else if (npc.group === 'rival' && npc.grudge === 'none') {
      pool.push('We ain’t friends, {bro}, just keeping the day calm.', 'Stay on your side of {city} and we good.');
    }

    // Warm bond / close homie lines
    if (npc.bond >= 65 && npc.grudge === 'none') {
      pool.push(
        'Say the word and I’m pulling up, no questions asked.',
        'Real ones rare in {city}. Good to see you still breathing easy.'
      );
    }

    // Teen / youth voice
    if (npc.age >= 12 && npc.age <= 17 && npc.grudge === 'none') {
      pool.push('School dragged all week — what’s the move after dark?', 'Trying to stack {money} without getting grounded.');
    }

    // Player-reactive context hooks
    if (p.wantedFugitive) {
      pool.push(
        npc.bond >= 30
          ? 'Keep your hood low, {bro} — {cops} got flyers up near the corner.'
          : 'You really hot right now. Don’t linger on my stoop.'
      );
    } else if (p.heat >= 60) {
      pool.push('Sirens been humming all week whenever you slide through. Cool off a bit.');
    }

    if (p.bruises >= 2 || p.hp <= 45) {
      pool.push(
        npc.bond >= 20
          ? 'Damn, you look beat up. Slide by {clinic} before you pass out.'
          : 'Rough week? Looks like somebody caught you slipping.'
      );
    }

    if (p.clout >= 80 && npc.grudge === 'none') {
      pool.push('Whole {block} knows your face now — heavy crown out here.');
    }

    if (p.cash + p.bank >= 10000 && npc.grudge === 'none' && trait === 'greedy') {
      pool.push('Look at you shining. Don’t forget who talked to you before the {money} hit.');
    } else if (p.cash < 20 && p.bank < 20 && npc.bond >= 35) {
      pool.push('If pockets feel dry this month, just speak up instead of pulling dumb stunts.');
    }

    if (state.city.timeOfDay === 'night') {
      pool.push('{city} turns different after midnight. Watch every parked sedan.');
    }
    if (state.city.activeCrisis) {
      pool.push(`With ${state.city.activeCrisis.title.toLowerCase()} going on, nobody knows what tomorrow brings.`);
    }
  }

  return formatDialogueTemplate(pick(pool, rng), state, npc, rng);
}
