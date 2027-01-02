/**
 * Dynamic "The City Rag" tabloid generator.
 * Synthesizes an authentic monthly street-paper front page, crime blotter,
 * memorial mural obituaries, gang turf power index, and POI-driven classifieds
 * directly from live GameState records.
 */

import { getMusicReduxRagBlurbs } from './musicRedux';
import type { GameState, MemorialRecord, PoiType } from './types';

export type RagPhotoTheme =
  | 'riot'
  | 'blackout'
  | 'crackdown'
  | 'armageddon'
  | 'tsunami'
  | 'zombie'
  | 'quake'
  | 'solar_emp'
  | 'asteroid'
  | 'memorial'
  | 'turf'
  | 'economy'
  | 'street';

export interface CityRagEdition {
  paperTitle: string;
  motto: string;
  issueLine: string;
  editionPrice: string;
  lead: {
    kicker: string;
    headline: string;
    subhead: string;
    dateline: string;
    paragraphs: string[];
    photoTheme: RagPhotoTheme;
    caption: string;
    effectNote?: string;
  };
  blotter: Array<{
    tag: string;
    text: string;
  }>;
  obituaries: Array<{
    memorial: MemorialRecord;
    tileLabel: string;
  }>;
  turfStandings: Array<{
    id: string;
    name: string;
    tag: string;
    color: string;
    blocks: number;
    strength: number;
    status: string;
  }>;
  classifieds: Array<{
    title: string;
    body: string;
  }>;
  marketTicker: {
    economy: number;
    heat: number;
    apyPct: number;
    modifierLabel: string | null;
  };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function buildCityRagEdition(state: GameState): CityRagEdition {
  const cityName = state.city.name || 'Brickport';
  const monthName = MONTH_NAMES[(state.month - 1) % 12] ?? 'January';
  const vol = Math.max(1, state.timeline_year - 2005);
  const issueNo = Math.max(1, state.turn + 1);
  const issueLine = `Vol. ${vol} · No. ${issueNo} · ${monthName} ${state.timeline_year}`;

  const topNews = state.newsWire[0];
  const crisis = state.city.activeCrisis;
  const recentFeed = state.feed.slice(0, 8);
  const recentViolence = recentFeed.find(
    (f) => f.turn >= state.turn - 1 && (f.category === 'conflict' || f.category === 'gang' || f.category === 'law')
  );
  const latestMemorial = state.memorials.length > 0 ? state.memorials[state.memorials.length - 1] : null;
  const recentMemorial =
    latestMemorial && latestMemorial.yearDied >= state.timeline_year && state.turn > 0 ? latestMemorial : null;

  // Build Lead Story from live city reality
  let kicker = 'METRO EDITION';
  let headline = topNews?.headline ?? `${cityName} Streets Hold Breath Ahead of Month End`;
  let subhead = topNews?.detail ?? `Merchants, crews, and patrol precincts brace for shifting corners across ${cityName}.`;
  let dateline = `${cityName.toUpperCase()} —`;
  let photoTheme: RagPhotoTheme = 'street';
  let caption = `View along ${cityName} avenues at ${state.city.timeOfDay}.`;
  const paragraphs: string[] = [];
  let effectNote = state.city.activeModifierLabel
    ? `${state.city.activeModifierLabel} · Bank APY ${state.city.bankApyPct}%/mo`
    : topNews?.effectTag
      ? `Street impact: ${topNews.effectTag}`
      : undefined;

  if (crisis) {
    const epiDist = crisis.epicenterDistrictId
      ? state.districts.find((d) => d.id === crisis.epicenterDistrictId)?.name
      : undefined;
    photoTheme = crisis.kind;
    if (crisis.kind === 'blackout') {
      kicker = 'SPECIAL BLACKOUT EXTRA';
      headline = 'GRID DARKENS ACROSS METRO BLOCKS';
      subhead = crisis.summary;
      caption = 'Unlit avenues and backup generators hum from the waterfront to Downtown.';
    } else if (crisis.kind === 'crackdown') {
      kicker = 'LAW & ORDER BULLETIN';
      headline = 'PRECINCT SWEEP LOCKS DOWN CORNERS';
      subhead = crisis.summary;
      caption = `Task force cruisers flood checkpoints near ${epiDist ?? 'Downtown'}.`;
    } else if (crisis.kind === 'riot') {
      kicker = 'BREAKING STREET DISPATCH';
      headline = `FIRES & LOOTING ERUPT${epiDist ? ` NEAR ${epiDist.toUpperCase()}` : ''}`;
      subhead = crisis.summary;
      caption = 'Smoke rises over shuttered storefronts while sirens echo past dusk.';
    } else if (crisis.kind === 'tsunami') {
      kicker = 'MEGA-FLOOD EXTRA';
      headline = 'WALL OF WATER BREACHES HARBOR SEAWALL';
      subhead = crisis.summary;
      caption = 'Surge crests over piers and low-lying industrial blocks as crews scramble inland.';
    } else if (crisis.kind === 'zombie') {
      kicker = 'BIO-QUARANTINE ALERT';
      headline = 'THE DEAD WALK: LOCK DOORS & LOAD IRON';
      subhead = crisis.summary;
      caption = 'Infected packs swarm barricaded alleys while pharmacy shutters fall.';
    } else if (crisis.kind === 'quake') {
      kicker = 'SEISMIC DISPATCH';
      headline = 'CITY SHATTERS AS MAJOR QUAKE STRIKES';
      subhead = crisis.summary;
      caption = `Rubble spills across avenues near ${epiDist ?? 'Downtown'} under persistent aftershocks.`;
    } else if (crisis.kind === 'solar_emp') {
      kicker = 'GRID COLLAPSE EDITION';
      headline = 'SOLAR FLARE FRIES BANKS, PHONES & CARS';
      subhead = crisis.summary;
      caption = 'Violet auroras crackle above a blacked-out skyline; cash rules the streets.';
    } else if (crisis.kind === 'asteroid') {
      kicker = 'FINAL EDITION · SKYFIRE';
      headline = crisis.monthsLeft <= 1 ? 'IMPACT IMMINENT: SAY YOUR GOODBYES' : 'COMET BOUND FOR DIRECT CITY IMPACT';
      subhead = crisis.summary;
      caption = 'The burning sky hangs overhead as every avenue turns into a last night alive.';
    } else {
      kicker = 'CITYWIDE EMERGENCY';
      headline = 'ARMAGEDDON WATCH: ALL SECTORS ON EDGE';
      subhead = crisis.summary;
      caption = 'Emergency dispatchers report nonstop alerts on every frequency.';
    }
    paragraphs.push(
      crisis.kind === 'asteroid'
        ? `Emergency sirens remain locked on full broadcast. Astronomers confirm zero chance of deflection — impact countdown reads ${crisis.monthsLeft} month${crisis.monthsLeft === 1 ? '' : 's'} remaining.`
        : `City officials confirmed the ${crisis.title.toLowerCase()} remains active for at least ${crisis.monthsLeft} more month${crisis.monthsLeft === 1 ? '' : 's'}, pushing district stress and patrol activity to extreme highs.`
    );
    paragraphs.push(
      topNews
        ? `Meanwhile, financial desks also reacted to "${topNews.headline}" (${topNews.effectTag}), leaving savings yields at ${state.city.bankApyPct}% monthly.`
        : `Local shopkeepers have boarded lower glass windows while corner traffic routes around police barricades.`
    );
  } else if (recentMemorial && (recentMemorial.deceasedRole === 'rival_boss' || recentMemorial.deceasedRole === 'legend')) {
    kicker = 'EXCLUSIVE STREET REPORT';
    headline = `CANDLES LIT FOR ${recentMemorial.name.toUpperCase()}`;
    subhead = `Brick mural and sidewalk shrine rise after ${recentMemorial.rank} falls in ${cityName}.`;
    photoTheme = 'memorial';
    caption = `Votive candles flicker outside (${recentMemorial.col},${recentMemorial.row}) following the fatal hit.`;
    paragraphs.push(
      `${dateline} Residents paused along (${recentMemorial.col},${recentMemorial.row}) where fresh paint and flowers mark the passing of ${recentMemorial.name} (${recentMemorial.rank}).`
    );
    paragraphs.push(
      `Witnesses offered few details beyond "${recentMemorial.cause}." Rival crews are already eyeing nearby blocks as citywide heat sits at ${Math.round(state.city.heatLevel)}%.`
    );
  } else if (recentViolence && recentViolence.turn === state.turn) {
    kicker = recentViolence.category === 'law' ? 'COURTHOUSE & PRECINCT' : 'STREET WIRE';
    headline = recentViolence.title.toUpperCase();
    subhead = `${recentViolence.location} — ${recentViolence.body}`;
    photoTheme = recentViolence.category === 'gang' ? 'turf' : 'street';
    caption = `Dispatchers logged calls near ${recentViolence.location}.`;
    paragraphs.push(`${dateline} ${recentViolence.body}`);
    if (recentViolence.quote) {
      paragraphs.push(`" ${recentViolence.quote} " a neighborhood source told The Rag before cutting out down the alley.`);
    }
    if (topNews) {
      paragraphs.push(`Elsewhere in the city: ${topNews.headline} — ${topNews.detail}`);
    }
  } else if (topNews) {
    kicker = topNews.scope === 'local' ? `${cityName.toUpperCase()} EXCLUSIVE` : 'NATIONAL & WIRE';
    headline = topNews.headline.toUpperCase();
    subhead = topNews.detail;
    photoTheme =
      topNews.modifier === 'studio_boom' ||
      topNews.modifier === 'recession' ||
      topNews.modifier === 'rate_hike' ||
      topNews.modifier === 'gas_spike'
        ? 'economy'
        : topNews.modifier === 'truce' || topNews.modifier === 'festival'
          ? 'memorial'
          : topNews.modifier === 'taskforce'
            ? 'crackdown'
            : 'street';
    caption = `Downtown exchanges and neighborhood corners adjust to this month's ${topNews.effectTag}.`;
    paragraphs.push(
      `${dateline} ${topNews.detail} Economists tracking the ${cityName} index currently peg street liquidity at ${Math.round(state.city.economy)}% with deposit yields hovering around ${state.city.bankApyPct}% per month.`
    );
    paragraphs.push(
      `On the ground, corner observers report police heat averaging ${Math.round(state.city.heatLevel)}% while crews continue jostling over prime storefronts and waterfront freight yards.`
    );
  } else {
    paragraphs.push(
      `${dateline} Another brisk month turns over in ${cityName}, with corner vendors, dockworkers, and streetball regulars keeping watch along the avenues.`
    );
  }

  // Police Blotter & Street Dispatches
  const blotter: CityRagEdition['blotter'] = [];
  blotter.push({
    tag: 'HEAT',
    text: `Citywide police pressure reads ${Math.round(state.city.heatLevel)}%${state.city.policeSweepActive ? ' — active patrol sweep underway.' : '.'}`,
  });

  const activeWars: string[] = [];
  const activeGangs = state.gangs.filter((g) => g.isActive);
  for (let i = 0; i < activeGangs.length; i++) {
    for (let j = i + 1; j < activeGangs.length; j++) {
      const a = activeGangs[i];
      const b = activeGangs[j];
      const treatyStatus = a.treaties?.[b.id]?.status;
      if (treatyStatus === 'blood' || treatyStatus === 'war') {
        activeWars.push(`${a.tag} vs ${b.tag}`);
      }
    }
  }
  if (activeWars.length > 0) {
    blotter.push({
      tag: 'TURF',
      text: `Hot border skirmishes reported between ${activeWars.slice(0, 2).join(' and ')}.`,
    });
  } else {
    blotter.push({
      tag: 'CORNER',
      text: `${activeGangs.length} active sets hold blocks across ${state.districts.length} districts; uneasy quiet holds.`,
    });
  }

  const topRelease = (state.player.musicReleases ?? []).find((r) => r.monthsLeft > 0);
  const topBeef = (state.player.musicBeefs ?? [])[0];
  const stageName = (state.player.artistName ?? '').trim() || state.player.nickname || state.player.name;
  if (topBeef) {
    blotter.push({
      tag: 'WAX',
      text: `Diss battle heating up between ${stageName} and ${topBeef.artistName}.`,
    });
  } else if (topRelease) {
    blotter.push({
      tag: 'SOUND',
      text: `${stageName}'s "${topRelease.title}" (${topRelease.format.toUpperCase()}) making noise on local speakers.`,
    });
  }
  for (const b of getMusicReduxRagBlurbs(state).slice(0, 2)) {
    blotter.push(b);
  }

  for (const f of recentFeed.slice(0, 2)) {
    if (f.title !== recentViolence?.title) {
      blotter.push({
        tag: f.category.toUpperCase(),
        text: `${f.location}: ${f.title}.`,
      });
    }
  }

  // Memorial Wall Obituaries
  const tileLookup = new Map(state.tiles.map((t) => [t.id, t]));
  const obituaries = state.memorials
    .slice(-4)
    .reverse()
    .map((m) => ({
      memorial: m,
      tileLabel: tileLookup.get(m.tileId)?.label ?? `Block (${m.col},${m.row})`,
    }));

  // Turf Power Rankings
  const counts = new Map<string, number>();
  for (const t of state.tiles) {
    if (!t.isRoad && !t.isWater && t.gangId) {
      counts.set(t.gangId, (counts.get(t.gangId) ?? 0) + 1);
    }
  }
  const turfStandings = state.gangs
    .filter((g) => g.isActive)
    .map((g) => ({
      id: g.id,
      name: g.name,
      tag: g.tag,
      color: g.color,
      blocks: counts.get(g.id) ?? 0,
      strength: Math.round(g.strength),
      status: g.cavalryActive ? 'Cavalry Active' : g.grudge === 'blood' ? 'On Sight' : 'Holding',
    }))
    .sort((a, b) => b.blocks - a.blocks || b.strength - a.strength)
    .slice(0, 4);

  // Local POI-aware Classifieds
  const hasPoi = (kind: PoiType) => state.pois.some((p) => p.poiType === kind);
  const classifieds: CityRagEdition['classifieds'] = [
    hasPoi('pawn')
      ? {
          title: 'GOLDLINE PAWN — FAST IRON & CHAINS',
          body: 'No questions on serials before noon. Bring brass, gold, or steel.',
        }
      : {
          title: 'NIGHT OWL LOAN CO.',
          body: 'Short on rent? Same-day notes at street interest.',
        },
    hasPoi('autoshop')
      ? {
          title: 'CHOP & TUNE BAY #4',
          body: 'Fresh plates, matte paint, and stage-2 blowers while you wait.',
        }
      : {
          title: 'TRANSIT TOKEN EXPRESS',
          body: 'Skip the corner toll with monthly metro passes.',
        },
    hasPoi('diner')
      ? {
          title: '24HR CORNER DINER SPECIAL',
          body: 'Hot skillet plates & black coffee $15. Keep beef outside.',
        }
      : {
          title: 'LAUNDROMAT COIN DROP',
          body: 'Heavy-duty spin cycles open past midnight. Cash only.',
        },
  ];

  return {
    paperTitle: `THE ${cityName.toUpperCase()} RAG`,
    motto: 'ALL THE HEAT FIT TO PRINT',
    issueLine,
    editionPrice: '25¢',
    lead: {
      kicker,
      headline,
      subhead,
      dateline,
      paragraphs,
      photoTheme,
      caption,
      effectNote,
    },
    blotter: blotter.slice(0, 4),
    obituaries,
    turfStandings,
    classifieds,
    marketTicker: {
      economy: Math.round(state.city.economy),
      heat: Math.round(state.city.heatLevel),
      apyPct: state.city.bankApyPct,
      modifierLabel: state.city.activeModifierLabel,
    },
  };
}
