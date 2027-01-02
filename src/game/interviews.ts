import { hasMasteredFocus } from './focusSlots';
import { generateHeritage, nameFromHeritage } from './heritage';
import { JOBS, NATURAL_HAIR_COLORS, hairPoolForGender } from './data';
import { getActiveSectorKey, getSectorDisplayName, isRegionActive } from './region';
import type { FeedEntry, GameState, Gender, HairStyle, InterviewFamily, JobDef, JobTier, JobWorkMode, MilestoneBanner, RegionSectorKey, SkillKey } from './types';
import { clamp, createRng, pick, uid } from './utils';

export const INTERVIEW_COOLDOWN_MONTHS = 2;
export const JOB_AWAY_GRACE_MONTHS = 3;

export interface InterviewOption {
  id: string;
  label: string;
  /** Score delta if chosen (positive = strong, 0 = neutral/okay, negative = weak). */
  baseScore: number;
  /** Optional skill/stat boost tag displayed cleanly so players see why an answer is unlocked/stronger. */
  statCheck?: { key: SkillKey; min: number; bonusScore: number; failPenalty: number };
  /** Bluff option checked against street/clout. */
  bluff?: boolean;
  feedbackPass: string;
  feedbackFail?: string;
}

export interface InterviewQuestion {
  id: string;
  prompt: string;
  options: InterviewOption[];
}

export interface InterviewSession {
  jobId: string;
  jobTitle: string;
  jobPay: number;
  tier: JobTier;
  interviewerName: string;
  interviewerRole: string;
  interviewerGender: Gender;
  interviewerSkin: string;
  interviewerHairStyle: HairStyle;
  interviewerHairColor: string;
  interviewerShirtColor: string;
  interviewerSeed: string;
  questions: InterviewQuestion[];
  currentIndex: number;
  score: number;
  requiredScore: number;
  bonusNotes: string[];
  lastFeedback: string | null;
  outcome: 'in_progress' | 'hired' | 'rejected';
}

export function getJobTier(job: JobDef): JobTier {
  if (job.tier) return job.tier;
  if (job.pay >= 6800) return 4;
  if (job.pay >= 4200) return 3;
  if (job.pay >= 2900) return 2;
  return 1;
}

export function getInterviewFamily(job: JobDef): InterviewFamily {
  if (job.interviewFamily) return job.interviewFamily;
  if (job.id === 'dj' || job.id === 'producer' || job.id === 'club_promoter' || job.id === 'music_exec') return 'music';
  if (job.id === 'boxer' || job.id === 'security') return 'combat';
  if (job.id === 'head_chef' || job.id === 'line_cook' || job.id === 'dishwasher') return 'kitchen';
  if (job.id === 'it' || job.id === 'cyber_analyst') return 'tech';
  if (job.id === 'lawyer' || job.id === 'paralegal' || job.id === 'city_inspector') return 'law';
  if (job.id === 'mechanic' || job.id === 'driver' || job.id === 'warehouse' || job.id === 'dock_foreman') return 'trade';
  if (job.id === 'realtor' || job.id === 'accountant' || job.id === 'hospital_admin' || job.id === 'entrepreneur') return 'business';
  return 'general';
}

export function getJobCooldownMonths(state: GameState, jobId: string): number {
  const readyTurn = state.player.jobInterviews?.[jobId];
  if (!readyTurn || readyTurn <= state.turn) return 0;
  return readyTurn - state.turn;
}

export function getJobTenureBonus(tenureMonths: number | undefined): { mult: number; pct: number; label: string | null } {
  const m = tenureMonths ?? 0;
  if (m >= 24) return { mult: 1.2, pct: 20, label: '+20% tenure' };
  if (m >= 12) return { mult: 1.12, pct: 12, label: '+12% tenure' };
  if (m >= 6) return { mult: 1.05, pct: 5, label: '+5% tenure' };
  return { mult: 1, pct: 0, label: null };
}

export function getJobWorkMode(job: JobDef): JobWorkMode {
  return job.workMode ?? 'local';
}

export function getJobRegionStatus(
  state: GameState,
  job: JobDef | null | undefined
): {
  mode: JobWorkMode;
  paused: boolean;
  awayMonths: number;
  graceMonths: number;
  sectorKey: RegionSectorKey | null;
  sectorName: string | null;
} {
  if (!job) {
    return { mode: 'local', paused: false, awayMonths: 0, graceMonths: JOB_AWAY_GRACE_MONTHS, sectorKey: null, sectorName: null };
  }
  const mode = getJobWorkMode(job);
  if (!isRegionActive(state)) {
    return { mode, paused: false, awayMonths: 0, graceMonths: JOB_AWAY_GRACE_MONTHS, sectorKey: null, sectorName: null };
  }
  const activeKey = getActiveSectorKey(state);
  const sectorKey = state.player.jobSectorKey ?? activeKey;
  const sectorName = getSectorDisplayName(state, sectorKey);
  const paused = mode === 'local' && activeKey !== sectorKey;
  return {
    mode,
    paused,
    awayMonths: paused ? state.player.jobAwayMonths ?? 0 : 0,
    graceMonths: JOB_AWAY_GRACE_MONTHS,
    sectorKey,
    sectorName,
  };
}

const QUESTION_BANK: Record<InterviewFamily, InterviewQuestion[]> = {
  general: [
    {
      id: 'gen_rush',
      prompt: 'A customer starts shouting across the counter during the busiest hour of the night. What do you do?',
      options: [
        { id: 'a', label: 'Keep my voice calm, solve their issue, and keep the line moving.', baseScore: 2, feedbackPass: 'Solid composure. Hiring manager nodded.' },
        { id: 'b', label: 'Call the manager over right away and stay silent.', baseScore: 1, feedbackPass: 'Safe answer, shows you respect chain of command.' },
        { id: 'c', label: 'Match their energy until they leave the building.', baseScore: -1, feedbackPass: 'Bold, though HR looked uneasy.' },
      ],
    },
    {
      id: 'gen_short',
      prompt: 'The register or shift log is short $40 at close and nobody knows why.',
      options: [
        { id: 'a', label: 'Flag it honestly, recount the drawer, and leave a written note.', baseScore: 2, feedbackPass: 'They liked the straight honesty.' },
        { id: 'b', label: 'Ask coworkers privately if anyone made a mistake before reporting.', baseScore: 1, feedbackPass: 'Reasonable — shows team instincts.' },
        { id: 'c', label: 'Cover it out of pocket quietly so nobody notices.', baseScore: -1, feedbackPass: 'Too sketchy — managers hate hidden discrepancies.' },
      ],
    },
    {
      id: 'gen_shift',
      prompt: 'Why should we trust you to close up solo on weekends?',
      options: [
        { id: 'a', label: 'I show up early, double-check locks, and never miss a shift.', baseScore: 2, feedbackPass: 'Clean and dependable.' },
        { id: 'b', label: 'I need the extra hours, so I will definitely be here.', baseScore: 1, feedbackPass: 'Fair enough, honest motivation.' },
        { id: 'c', label: 'Weekends are easy — I can hang out with friends while locking up.', baseScore: -2, feedbackPass: 'Red flag on the clipboard.' },
      ],
    },
  ],
  trade: [
    {
      id: 'tr_rush',
      prompt: 'A rush order lands 30 minutes before close, and safety checklist says the lift needs inspection.',
      options: [
        { id: 'a', label: 'Run the safety check fast, then move the freight clean.', baseScore: 2, feedbackPass: 'Zero shortcuts — they respected that.' },
        { id: 'b', label: 'Skip the check once so the client stays happy.', baseScore: -2, feedbackPass: 'Liability nightmare. Interviewer frowned hard.' },
        { id: 'c', label: 'Push the load to morning and notify dispatch.', baseScore: 1, feedbackPass: 'By the book, even if slow.' },
      ],
    },
    {
      id: 'tr_diagnose',
      prompt: 'A rig stalls twice on the ramp with weird rattling. First call?',
      options: [
        { id: 'a', label: 'Kill the ignition, isolate the noise, and inspect mounts & fluids.', baseScore: 2, feedbackPass: 'Practical shop instinct.' },
        { id: 'b', label: 'Rev it harder to see if it clears out.', baseScore: -2, feedbackPass: 'Sounds like a blown engine waiting to happen.' },
        { id: 'c', label: 'Tag it out for the senior tech before guessing.', baseScore: 1, feedbackPass: 'Cautious — keeps parts intact.' },
      ],
    },
    {
      id: 'tr_crew',
      prompt: 'One veteran guy keeps cutting corners on the loading dock.',
      options: [
        { id: 'a', label: 'Pull him aside first; escalate if he risks someone’s hands.', baseScore: 2, feedbackPass: 'Balanced leadership energy.' },
        { id: 'b', label: 'Ignore it — not my problem yet.', baseScore: -1, feedbackPass: 'Not what a foreman wants to hear.' },
        { id: 'c', label: 'Report it straight to the yard boss on day one.', baseScore: 1, feedbackPass: 'Strict, though might stir locker-room drama.' },
      ],
    },
  ],
  music: [
    {
      id: 'mus_crowd',
      prompt: 'The dancefloor clears out at 12:45 AM after a dead set. How do you flip the room?',
      options: [
        {
          id: 'a',
          label: 'Read the crowd, drop a classic tempo switch, and bridge back up.',
          baseScore: 1,
          statCheck: { key: 'music', min: 20, bonusScore: 2, failPenalty: 0 },
          feedbackPass: 'Your ear for pacing impressed the booth lead.',
          feedbackFail: 'Good theory, though they wanted sharper instincts.',
        },
        { id: 'b', label: 'Redline the bass and yell on the mic until people jump.', baseScore: -1, feedbackPass: 'Corny energy — manager winced.' },
        { id: 'c', label: 'Ask the promoter which tracks are hitting local streams.', baseScore: 1, feedbackPass: 'Shows you listen to the business side.' },
      ],
    },
    {
      id: 'mus_artist',
      prompt: 'An artist shows up two hours late demanding a rough mix sent out tonight.',
      options: [
        { id: 'a', label: 'Lock in a clean bounce fast and hold the final master until paid.', baseScore: 2, feedbackPass: 'Smart studio discipline.' },
        { id: 'b', label: 'Tell them to reschedule and walk out the booth.', baseScore: 0, feedbackPass: 'Fair boundary, risky for big clients.' },
        { id: 'c', label: 'Hand over the raw stems immediately for free exposure.', baseScore: -2, feedbackPass: 'Never give away leverage for free.' },
      ],
    },
    {
      id: 'mus_deal',
      prompt: 'What matters more when pushing a local single across the city?',
      options: [
        { id: 'a', label: 'DJ spin consistency, tight split sheets, and repeatable shows.', baseScore: 2, feedbackPass: 'Executive-level thinking.' },
        { id: 'b', label: 'Buying fake streams to look big online.', baseScore: -2, feedbackPass: 'Labels spot bots a mile away.' },
        { id: 'c', label: 'Word of mouth on the block and one killer video.', baseScore: 1, feedbackPass: 'Strong street foundation.' },
      ],
    },
  ],
  combat: [
    {
      id: 'cmb_card',
      prompt: 'A heavier sparring partner starts throwing dirty shots after the bell. How do you handle it?',
      options: [
        {
          id: 'a',
          label: 'Keep my guard tight, stay disciplined, and make the ref call it.',
          baseScore: 1,
          statCheck: { key: 'street', min: 20, bonusScore: 2, failPenalty: 0 },
          feedbackPass: 'Trainer loved the cool chin under fire.',
          feedbackFail: 'Solid answer, though they wonder how you hold up in rounds 6–8.',
        },
        { id: 'b', label: 'Swing back even harder after the bell.', baseScore: -1, feedbackPass: 'Gets you disqualified fast — risky.' },
        { id: 'c', label: 'Step back and let my corner talk to the coach.', baseScore: 1, feedbackPass: 'Smart — saves energy for fight night.' },
      ],
    },
    {
      id: 'cmb_weight',
      prompt: 'You’re 4 pounds over fight weight two days before weigh-ins. Game plan?',
      options: [
        { id: 'a', label: 'Cut sodium, lock in hydration strategy, and hit roadwork controlled.', baseScore: 2, feedbackPass: 'Real camp discipline.' },
        { id: 'b', label: 'Stop drinking water completely and sleep in a garbage bag.', baseScore: -1, feedbackPass: 'Old-school, dangerous — coach shook his head.' },
        { id: 'c', label: 'Call the promoter and ask for a catchweight.', baseScore: 0, feedbackPass: 'Honest, though promoters hate late changes.' },
      ],
    },
  ],
  kitchen: [
    {
      id: 'kit_ticket',
      prompt: 'Twelve tickets hit the rail at once and the grill station is running 6 minutes behind.',
      options: [
        { id: 'a', label: 'Call all-day counts clearly, re-fire priority plates, and keep voices calm.', baseScore: 2, feedbackPass: 'Pure pass leadership.' },
        { id: 'b', label: 'Send half-cooked plates out just to clear the rail.', baseScore: -2, feedbackPass: 'Health hazard — instant red mark.' },
        { id: 'c', label: 'Stop taking new tickets until the board clears.', baseScore: 1, feedbackPass: 'Protects quality, even if front-of-house groans.' },
      ],
    },
    {
      id: 'kit_waste',
      prompt: 'Food cost jumped 8% this month across proteins and produce. First move?',
      options: [
        {
          id: 'a',
          label: 'Audit portion weights, waste logs, and vendor invoices line by line.',
          baseScore: 1,
          statCheck: { key: 'business', min: 15, bonusScore: 2, failPenalty: 0 },
          feedbackPass: 'Spoken like a real executive chef.',
          feedbackFail: 'Right direction — needs tighter numbers.',
        },
        { id: 'b', label: 'Slash portion sizes silently without telling staff.', baseScore: -1, feedbackPass: 'Regulars notice immediately.' },
        { id: 'c', label: 'Tighten prep lists for slow weekday nights.', baseScore: 1, feedbackPass: 'Smart practical adjustment.' },
      ],
    },
    {
      id: 'kit_health',
      prompt: 'A walk-in fridge crept up to 47°F overnight before opening.',
      options: [
        { id: 'a', label: 'Toss compromised stock, call maintenance, and run a limited safe menu.', baseScore: 2, feedbackPass: 'Zero hesitation on food safety.' },
        { id: 'b', label: 'Cook everything well-done so nobody notices.', baseScore: -2, feedbackPass: 'Instant closure risk.' },
        { id: 'c', label: 'Move items to ice bins and re-temp in an hour.', baseScore: 1, feedbackPass: 'Decent triage if caught early.' },
      ],
    },
  ],
  tech: [
    {
      id: 'tec_outage',
      prompt: 'Production login crashes during peak hours right after a minor deploy. First step?',
      options: [
        {
          id: 'a',
          label: 'Roll back the latest deploy, check error logs, and restore service first.',
          baseScore: 1,
          statCheck: { key: 'tech', min: 25, bonusScore: 2, failPenalty: 0 },
          feedbackPass: 'Clean incident discipline — panel leaned in.',
          feedbackFail: 'Sound instinct, though they probed deeper on root-cause.',
        },
        { id: 'b', label: 'Patch live straight on the production box.', baseScore: -2, feedbackPass: 'Senior engineers cringed hard.' },
        { id: 'c', label: 'Ping on-call lead and post a status note while reading traces.', baseScore: 1, feedbackPass: 'Good communication under pressure.' },
      ],
    },
    {
      id: 'tec_phish',
      prompt: 'An executive forwards a suspicious invoice zip asking you to open it fast.',
      options: [
        { id: 'a', label: 'Quarantine it, verify out-of-band, and inspect hashes in a sandbox.', baseScore: 2, feedbackPass: 'Textbook security instinct.' },
        { id: 'b', label: 'Open it on a secondary laptop just to check.', baseScore: -2, feedbackPass: 'Lateral movement nightmare.' },
        { id: 'c', label: 'Warn them it looks fake and delete the thread.', baseScore: 1, feedbackPass: 'Safe, though forensics likes keeping samples.' },
      ],
    },
  ],
  business: [
    {
      id: 'biz_client',
      prompt: 'A major buyer pushes for a 15% discount five minutes before signing.',
      options: [
        {
          id: 'a',
          label: 'Hold price and trade smaller terms (longer commitment or faster pay).',
          baseScore: 1,
          statCheck: { key: 'business', min: 25, bonusScore: 2, failPenalty: 0 },
          feedbackPass: 'Sharp margin control.',
          feedbackFail: 'Decent defense — could push harder on value.',
        },
        { id: 'b', label: 'Give the full 15% just to lock the logo in.', baseScore: -1, feedbackPass: 'Weak anchor — eats straight into profit.' },
        { id: 'c', label: 'Walk away politely until their budget opens up.', baseScore: 1, feedbackPass: 'Disciplined, though aggressive.' },
      ],
    },
    {
      id: 'biz_books',
      prompt: 'Quarterly numbers look great on paper, but cash in checking is suddenly tight.',
      options: [
        { id: 'a', label: 'Check receivables aging, late invoices, and hidden inventory bleed.', baseScore: 2, feedbackPass: 'Cash flow literacy nailed.' },
        { id: 'b', label: 'Take a high-interest loan immediately to hide the dip.', baseScore: -1, feedbackPass: 'Dangerous habit in a boardroom.' },
        { id: 'c', label: 'Freeze discretionary spend for 60 days while reviewing.', baseScore: 1, feedbackPass: 'Conservative and steady.' },
      ],
    },
    {
      id: 'biz_conflict',
      prompt: 'Two team leads blame each other for missing a launch deadline.',
      options: [
        { id: 'a', label: 'Map the timeline objectively, own the fix, and clarify handoffs.', baseScore: 2, feedbackPass: 'Leadership presence noted.' },
        { id: 'b', label: 'Side with whoever has higher tenure.', baseScore: -1, feedbackPass: 'Kills morale fast.' },
        { id: 'c', label: 'Extend the deadline quietly and check again next week.', baseScore: 0, feedbackPass: 'Buys time, solves nothing.' },
      ],
    },
  ],
  law: [
    {
      id: 'law_witness',
      prompt: 'A key witness changes their story two days before the hearing.',
      options: [
        {
          id: 'a',
          label: 'Lock down prior statements, re-check discovery, and adjust strategy.',
          baseScore: 1,
          statCheck: { key: 'law', min: 20, bonusScore: 2, failPenalty: 0 },
          feedbackPass: 'Partner smiled — sharp courtroom prep.',
          feedbackFail: 'Solid instinct under tight timelines.',
        },
        { id: 'b', label: 'Pressure them into repeating the old story anyway.', baseScore: -2, feedbackPass: 'Disbarment territory.' },
        { id: 'c', label: 'Request a brief continuance to review the record.', baseScore: 1, feedbackPass: 'Prudent procedural move.' },
      ],
    },
    {
      id: 'law_ethics',
      prompt: 'A wealthy contractor quietly hints they can make code issues "worth your while."',
      options: [
        { id: 'a', label: 'Refuse clearly, log the interaction, and enforce the code uniformly.', baseScore: 2, feedbackPass: 'Clean ethics check.' },
        { id: 'b', label: 'Take a small favor as long as nothing dangerous gets signed.', baseScore: -2, feedbackPass: 'Instant integrity failure.' },
        { id: 'c', label: 'Pass the file to another reviewer without comment.', baseScore: 0, feedbackPass: 'Avoids mess, but looks passive.' },
      ],
    },
    {
      id: 'law_doc',
      prompt: 'What separates a winning brief or permit review from a sloppy one?',
      options: [
        { id: 'a', label: 'Tight citations, zero missed deadlines, and clear plain-English risks.', baseScore: 2, feedbackPass: 'Exactly what they hire for.' },
        { id: 'b', label: 'Making it as long and intimidating as possible.', baseScore: -1, feedbackPass: 'Judges hate fluff.' },
        { id: 'c', label: 'Focusing mostly on the emotional hook.', baseScore: 0, feedbackPass: 'Helps juries, not filings.' },
      ],
    },
  ],
  nightlife: [
    {
      id: 'nl_crowd',
      prompt: 'A high-spending VIP booth gets loud and starts crossing house boundaries. How do you play it?',
      options: [
        {
          id: 'a',
          label: 'Keep poise, enforce house rules firmly, and signal the bouncer cleanly.',
          baseScore: 2,
          feedbackPass: 'Manager nodded—knows how to protect the bag and stay safe.',
        },
        { id: 'b', label: 'Swing a champagne bottle at their table.', baseScore: -2, feedbackPass: 'Way too much heat for the door.' },
        { id: 'c', label: 'Ignore it completely for bigger tips.', baseScore: 0, feedbackPass: 'Gets tips, risks house drama.' },
      ],
    },
    {
      id: 'nl_hustle',
      prompt: 'Friday night floor is dead at 11:30 PM. What brings money out to the stage?',
      options: [
        { id: 'a', label: 'Work the room, lock eye contact with big tables, and hype up bottle intros.', baseScore: 2, feedbackPass: 'Pure showrunner instinct.' },
        { id: 'b', label: 'Sit in the dressing room scrolling until 1 AM.', baseScore: -2, feedbackPass: 'Dead shift energy.' },
        { id: 'c', label: 'Ask the DJ to speed up the rotation.', baseScore: 1, feedbackPass: 'Helps tempo stay crisp.' },
      ],
    },
  ],
};

function makeHeatQuestion(state: GameState): InterviewQuestion {
  const hasRecord = (state.player.criminalRecord?.length ?? 0) > 0;
  return {
    id: 'curve_heat',
    prompt: hasRecord
      ? 'We noticed some older trouble on your background check. Explain that honestly.'
      : 'Word gets around this block fast — we heard your name popped up near police activity.',
    options: [
      {
        id: 'honest',
        label: 'Own it plainly, emphasize growth, and focus on staying clean going forward.',
        baseScore: 2,
        feedbackPass: 'They respected you owning it without excuses.',
      },
      {
        id: 'bluff',
        label: 'Brush it off smoothly like it was somebody else’s mess.',
        baseScore: 0,
        bluff: true,
        statCheck: { key: 'street', min: 25, bonusScore: 2, failPenalty: -1 },
        feedbackPass: 'Smooth delivery — they let it slide.',
        feedbackFail: 'They didn’t buy it. Awkward silence.',
      },
      {
        id: 'defensive',
        label: 'Tell them my past is none of their business.',
        baseScore: -2,
        feedbackPass: 'Cold tension across the desk.',
      },
    ],
  };
}

export function startJobInterview(state: GameState, job: JobDef): InterviewSession {
  const tier = getJobTier(job);
  const family = getInterviewFamily(job);
  const rng = createRng(state.city.seed + state.turn * 97 + job.id.length * 31 + state.player.clout);
  const heritage = generateHeritage(rng);
  const gender: Gender = rng() < 0.48 ? 'woman' : rng() < 0.94 ? 'man' : 'non-binary';
  const person = nameFromHeritage(heritage, rng, gender);

  const pool = [...(QUESTION_BANK[family] ?? QUESTION_BANK.general)];
  const generalPool = QUESTION_BANK.general;
  const targetCount = tier === 4 ? 3 : 2;
  const picked: InterviewQuestion[] = [];

  while (picked.length < targetCount && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  while (picked.length < targetCount && generalPool.length > 0) {
    const fallback = pick(generalPool, rng);
    if (!picked.some((q) => q.id === fallback.id)) picked.push(fallback);
    else break;
  }

  // Insert a curveball if the player carries noticeable heat or a record on a non-clean job
  if ((state.player.heat >= 30 || (state.player.criminalRecord?.length ?? 0) > 0) && !job.cleanRecord && tier >= 2) {
    picked[picked.length - 1] = makeHeatQuestion(state);
  }

  let bonusScore = 0;
  const bonusNotes: string[] = [];
  if (job.suit && state.player.bruises === 0 && (!state.player.gangAccessory || state.player.gangAccessory === 'none')) {
    bonusScore += 1;
    bonusNotes.push('Sharp presentation (+1)');
  }
  if ((job.id === 'driver' || job.id === 'realtor') && state.player.hasCar) {
    bonusScore += 1;
    bonusNotes.push('Own car (+1)');
  }
  if (job.reqSkill && hasMasteredFocus(state, job.reqSkill.key === 'music' ? 'studio_sessions' : job.reqSkill.key === 'tech' ? 'tech_grind' : job.reqSkill.key === 'business' ? 'business_study' : job.reqSkill.key === 'law' ? 'law_reading' : 'street_smarts')) {
    bonusScore += 1;
    bonusNotes.push('Mastered habit (+1)');
  }

  const requiredScore = tier === 4 ? 4 : 3;
  const interviewerRole =
    family === 'kitchen'
      ? 'Kitchen Director'
      : family === 'combat'
        ? 'Fight Promoter'
        : family === 'music'
          ? 'Booking Manager'
          : family === 'law'
            ? 'Managing Partner'
            : family === 'tech'
              ? 'Engineering Lead'
              : 'Hiring Manager';

  const interviewerHairStyle = pick(hairPoolForGender(gender), rng);
  const interviewerHairColor = pick(NATURAL_HAIR_COLORS, rng);
  const interviewerShirtColor = job.suit ? '#2b3040' : '#3a3a46';

  return {
    jobId: job.id,
    jobTitle: job.title,
    jobPay: job.pay,
    tier,
    interviewerName: person.name,
    interviewerRole,
    interviewerGender: gender,
    interviewerSkin: person.skinTone,
    interviewerHairStyle,
    interviewerHairColor,
    interviewerShirtColor,
    interviewerSeed: `${job.id}_${state.turn}_${person.name}`,
    questions: picked,
    currentIndex: 0,
    score: bonusScore,
    requiredScore,
    bonusNotes,
    lastFeedback: null,
    outcome: 'in_progress',
  };
}

export function answerInterviewQuestion(
  state: GameState,
  session: InterviewSession,
  optionId: string
): { state: GameState; session: InterviewSession } {
  if (session.outcome !== 'in_progress') return { state, session };
  const q = session.questions[session.currentIndex];
  const opt = q?.options.find((o) => o.id === optionId);
  if (!q || !opt) return { state, session };

  let delta = opt.baseScore;
  let feedback = opt.feedbackPass;

  if (opt.statCheck) {
    const val = state.player.skills?.[opt.statCheck.key] ?? 0;
    const bluffOk = opt.bluff && state.player.clout >= 40;
    if (val >= opt.statCheck.min || bluffOk) {
      delta += opt.statCheck.bonusScore;
      feedback = opt.feedbackPass;
    } else {
      delta += opt.statCheck.failPenalty;
      feedback = opt.feedbackFail ?? opt.feedbackPass;
    }
  }

  const nextScore = session.score + delta;
  const nextIndex = session.currentIndex + 1;
  const finished = nextIndex >= session.questions.length;

  if (!finished) {
    return {
      state,
      session: {
        ...session,
        score: nextScore,
        currentIndex: nextIndex,
        lastFeedback: feedback,
      },
    };
  }

  const job = JOBS.find((j) => j.id === session.jobId);
  const hired = nextScore >= session.requiredScore;
  const prevInterviews = { ...(state.player.jobInterviews ?? {}) };

  if (hired && job) {
    delete prevInterviews[job.id];
    const hiredBanner: MilestoneBanner = {
      id: uid('bn'),
      title: 'Hired!',
      detail: `${job.title} (+$${job.pay}/mo)`,
      tone: 'emerald',
    };
    const hiredEntry: FeedEntry = {
      id: uid('f'),
      turn: state.turn,
      month: state.month,
      year: state.timeline_year,
      category: 'life',
      title: `Hired as ${job.title}`,
      location: state.city.name,
      body: `Passed the interview with ${session.interviewerName} and locked in $${job.pay}/mo.`,
      deltas: [{ label: `+$${job.pay}/mo`, tone: 'pos' }],
    };
    const anchorSector = getActiveSectorKey(state);
    const nextState: GameState = {
      ...state,
      player: {
        ...state.player,
        jobId: job.id,
        jobTenureMonths: 0,
        jobPerformance: 50,
        jobSectorKey: anchorSector,
        jobAwayMonths: 0,
        jobInterviews: prevInterviews,
      },
      banners: [hiredBanner, ...state.banners].slice(0, 4),
      feed: [hiredEntry, ...state.feed].slice(0, 120),
    };
    return {
      state: nextState,
      session: {
        ...session,
        score: nextScore,
        lastFeedback: feedback,
        outcome: 'hired',
      },
    };
  }

  prevInterviews[session.jobId] = state.turn + INTERVIEW_COOLDOWN_MONTHS;
  const rejectedEntry: FeedEntry = {
    id: uid('f'),
    turn: state.turn,
    month: state.month,
    year: state.timeline_year,
    category: 'life',
    title: `Turned Down: ${session.jobTitle}`,
    location: state.city.name,
    body: `${session.interviewerName} passed after the interview. You can re-apply in ${INTERVIEW_COOLDOWN_MONTHS} months.`,
    deltas: [{ label: `retry ${INTERVIEW_COOLDOWN_MONTHS}m`, tone: 'neutral' }],
  };
  const nextState: GameState = {
    ...state,
    player: {
      ...state.player,
      jobInterviews: prevInterviews,
    },
    feed: [rejectedEntry, ...state.feed].slice(0, 120),
  };
  return {
    state: nextState,
    session: {
      ...session,
      score: nextScore,
      lastFeedback: feedback,
      outcome: 'rejected',
    },
  };
}

export function quitCurrentJob(state: GameState): GameState {
  const job = state.player.jobId ? JOBS.find((j) => j.id === state.player.jobId) : null;
  if (!job) return state;
  const quitEntry: FeedEntry = {
    id: uid('f'),
    turn: state.turn,
    month: state.month,
    year: state.timeline_year,
    category: 'life',
    title: `Quit ${job.title}`,
    location: state.city.name,
    body: `Handed in notice and stepped away from ${job.title}.`,
    deltas: [{ label: '-6 stress', tone: 'pos' }],
  };
  return {
    ...state,
    player: {
      ...state.player,
      jobId: null,
      jobTenureMonths: 0,
      jobPerformance: 50,
      jobSectorKey: null,
      jobAwayMonths: 0,
      stress: clamp(state.player.stress - 6, 0, 100),
    },
    feed: [quitEntry, ...state.feed].slice(0, 120),
  };
}
