import type { CreateNpcFn } from './gangOps';
import { upgradeGrudge } from './heritage';
import { getPrimaryCommittedPartner } from './lifeSim';
import { areNpcsRelated, isBiologicalKin, playerEntityId } from './lineage';
import { getActiveSectorKey } from './region';
import type {
  FeedEntry,
  GameState,
  Gender,
  HeritageMixEntry,
  MilestoneBanner,
  Npc,
  PendingEvent,
  PregnancyRecord,
  StatDelta,
  WorldNpcPregnancy,
} from './types';
import { clamp, pick, uid } from './utils';

export const PREGNANCY_MONTHS = 9;
export const MAX_KIDS_AND_PREGNANCIES = 4;
const PAY_QUIET_COST = 450;
const CLINIC_ABORT_MAX_COST = 350;
const PATERNITY_SETTLEMENT_COST = 350;

export function canPairConceive(
  playerGender: Gender,
  playerAge: number,
  npcGender: Gender,
  npcAge: number
): { ok: boolean; carrier: 'player' | 'npc' | null; carrierAge: number } {
  if (playerGender === 'man' && npcGender === 'woman') {
    const ok = playerAge >= 18 && npcAge >= 18 && npcAge <= 46;
    return { ok, carrier: ok ? 'npc' : null, carrierAge: npcAge };
  }
  if (playerGender === 'woman' && npcGender === 'man') {
    const ok = playerAge >= 18 && npcAge >= 18 && playerAge <= 46;
    return { ok, carrier: ok ? 'player' : null, carrierAge: playerAge };
  }
  return { ok: false, carrier: null, carrierAge: 0 };
}

export function getConceptionChance(
  existingCount: number,
  carrierAge: number
): number {
  const base = existingCount === 0 ? 0.30 : 0.20;
  return carrierAge >= 38 ? base * 0.65 : base;
}

export function rollDiscoveryMonth(rng: () => number, isCasual: boolean): number {
  const r = rng();
  if (r < (isCasual ? 0.30 : 0.45)) return 2;
  if (r < (isCasual ? 0.62 : 0.80)) return 3;
  if (r < (isCasual ? 0.82 : 0.93)) return rng() < 0.55 ? 4 : 5;
  return PREGNANCY_MONTHS; // rare surprise — find out at birth
}

export function maybeStartPregnancy(
  state: GameState,
  npc: Npc,
  wasAffair: boolean,
  bothJailed: boolean,
  rng: () => number
): PregnancyRecord | null {
  if (bothJailed) return null;
  const p = state.player;
  const elig = canPairConceive(p.gender, p.ageYears, npc.gender, npc.age);
  if (!elig.ok || !elig.carrier) return null;

  if (!Array.isArray(state.pregnancies)) state.pregnancies = [];

  const alreadyPregnant = state.pregnancies.some((pr) =>
    elig.carrier === 'player'
      ? pr.carrier === 'player'
      : pr.carrier === 'npc' && pr.motherNpcId === npc.id
  );
  if (alreadyPregnant) return null;

  const kidCount = state.npcs.filter((x) => x.isChild).length;
  const totalCount = kidCount + state.pregnancies.length;
  if (totalCount >= MAX_KIDS_AND_PREGNANCIES) return null;

  const chance = getConceptionChance(totalCount, elig.carrierAge);
  if (rng() >= chance) return null;

  const isCasual = !npc.married && !npc.engaged && npc.bond < 45;
  const record: PregnancyRecord = {
    id: uid('preg'),
    carrier: elig.carrier,
    motherNpcId: elig.carrier === 'npc' ? npc.id : null,
    fatherNpcId: elig.carrier === 'player' ? npc.id : null,
    partnerName: npc.name,
    conceivedTurn: state.turn,
    monthsElapsed: 0,
    discoveryMonth: rollDiscoveryMonth(rng, isCasual),
    discovered: false,
    status: 'hidden',
    wasAffair,
    abortionAsked: false,
  };
  state.pregnancies.push(record);
  return record;
}

function blendHeritage(
  a: HeritageMixEntry[],
  b: HeritageMixEntry[] | undefined
): HeritageMixEntry[] {
  if (!b || b.length === 0) return a.map((h) => ({ ...h }));
  const map = new Map<HeritageMixEntry['code'], number>();
  for (const h of a) map.set(h.code, (map.get(h.code) ?? 0) + h.pct * 0.5);
  for (const h of b) map.set(h.code, (map.get(h.code) ?? 0) + h.pct * 0.5);
  return Array.from(map.entries())
    .map(([code, pct]) => ({ code, pct: Math.round(pct) }))
    .filter((x) => x.pct > 0)
    .sort((x, y) => y.pct - x.pct);
}

function surnameOf(fullName: string): string | undefined {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 0 ? parts[parts.length - 1] : undefined;
}

function chargeFunds(state: GameState, amount: number): number {
  const p = state.player;
  const pay = Math.min(amount, p.cash + p.bank);
  if (pay <= 0) return 0;
  const fromCash = Math.min(p.cash, pay);
  p.cash -= fromCash;
  p.bank -= pay - fromCash;
  return pay;
}

function computeAbortionAgreeChance(
  state: GameState,
  pr: PregnancyRecord,
  mother: Npc,
  paidQuiet: boolean
): number {
  let chance = 0.42;
  if (paidQuiet) chance += 0.18;
  if (mother.bond >= 35) chance += 0.14;
  if (mother.bond < 0) chance -= 0.10;
  if (pr.wasAffair) chance += 0.10;
  if (mother.inPrison || Boolean(state.prison)) chance += 0.10;
  if (mother.married || mother.engaged) chance -= 0.18;
  if (pr.monthsElapsed >= 5) chance -= 0.15;
  if (mother.traits.includes('straight-edge') || mother.traits.includes('loyal')) chance -= 0.12;
  if (mother.traits.includes('greedy') && paidQuiet) chance += 0.10;
  if (mother.traits.includes('paranoid')) chance += 0.06;
  return clamp(chance, 0.12, 0.85);
}

function buildDiscoveryEvent(state: GameState, pr: PregnancyRecord, other: Npc | undefined): PendingEvent {
  const p = state.player;
  const remaining = Math.max(1, PREGNANCY_MONTHS - pr.monthsElapsed);
  const committed = getPrimaryCommittedPartner(state);
  const totalFunds = p.cash + p.bank;
  const inPrison = Boolean(state.prison);

  if (pr.carrier === 'npc' && other) {
    const lateLine =
      pr.monthsElapsed >= 4
        ? `${other.name} waited until ${pr.monthsElapsed} months in to finally bring it up.`
        : `${other.name} missed the last ${pr.monthsElapsed === 2 ? 'two cycles' : `${pr.monthsElapsed} months`} and took two tests.`;
    const affairLine =
      pr.wasAffair && committed && committed.id !== other.id
        ? ` If ${committed.name} catches wind of this, home is going to explode.`
        : '';
    const choices: PendingEvent['choices'] = [
      {
        id: 'accept',
        label: 'Step up & keep it',
        preview: `Support her · due in ${remaining}m`,
        risk: 'low',
        payload: { pregId: pr.id },
      },
      {
        id: 'ask_abort',
        label: 'Ask her to abort',
        preview: 'Roll on whether she agrees',
        risk: 'med',
        payload: { pregId: pr.id },
      },
    ];
    if (totalFunds >= PAY_QUIET_COST) {
      choices.push({
        id: 'pay_quiet',
        label: `Offer $${PAY_QUIET_COST} to handle quietly`,
        preview: 'Higher odds she agrees · charged only if yes',
        risk: 'med',
        payload: { pregId: pr.id },
      });
    }
    choices.push({
      id: 'deny',
      label: "Deny it's mine",
      preview: 'Huge bond hit · she may still keep it',
      risk: 'high',
      payload: { pregId: pr.id },
    });

    return {
      id: uid('ev_preg'),
      templateId: 'auto_pregnancy_notice',
      title: `${other.name} Is Pregnant`,
      location: inPrison ? 'County Visitation Phone' : 'Front Door & Texts',
      body: `${lateLine}${affairLine}`,
      quote: `I'm ${pr.monthsElapsed} months along. It's yours. Tell me what you're gonna do.`,
      speakerNpcId: other.id,
      speakerName: other.name,
      category: 'social',
      choices,
    };
  }

  // Player is the carrier (woman)
  const dad = other;
  const clinicCost = Math.min(totalFunds, CLINIC_ABORT_MAX_COST);
  const clinicPreview =
    inPrison
      ? 'Infirmary procedure · +stress'
      : clinicCost > 0
        ? `Clinic ($${clinicCost}) · +stress`
        : 'Free clinic scale · +stress';
  const choices: PendingEvent['choices'] = [];
  if (dad && dad.alive) {
    choices.push({
      id: 'tell_keep',
      label: `Tell ${dad.name} & keep it`,
      preview: `Due in ${remaining}m · roll reaction`,
      risk: 'low',
      payload: { pregId: pr.id },
    });
  }
  choices.push({
    id: 'keep_quiet',
    label: dad && dad.alive ? 'Keep it on your own' : 'Carry to term solo',
    preview: `Solo pregnancy · due in ${remaining}m`,
    risk: 'med',
    payload: { pregId: pr.id },
  });
  choices.push({
    id: 'abort_clinic',
    label: 'End the pregnancy',
    preview: clinicPreview,
    risk: 'med',
    payload: { pregId: pr.id },
  });

  return {
    id: uid('ev_preg_self'),
    templateId: 'auto_pregnancy_self_notice',
    title: "You're Pregnant",
    location: inPrison ? 'County Infirmary' : 'Clinic & Home',
    body: `Test came back positive — you're ${pr.monthsElapsed} months along${dad ? `. ${dad.name} is the father.` : '.'}`,
    speakerNpcId: dad?.alive ? dad.id : undefined,
    speakerName: dad?.alive ? dad.name : undefined,
    category: 'life',
    choices,
  };
}

export function tickPregnancies(
  state: GameState,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void,
  addBanner: (banner: Omit<MilestoneBanner, 'id'>) => void
): void {
  if (!Array.isArray(state.pregnancies) || state.pregnancies.length === 0) return;
  const p = state.player;
  const committed = getPrimaryCommittedPartner(state);
  const survivors: PregnancyRecord[] = [];

  for (const pr of state.pregnancies) {
    pr.monthsElapsed += 1;
    const otherId = pr.carrier === 'npc' ? pr.motherNpcId : pr.fatherNpcId;
    const other = otherId ? state.npcs.find((n) => n.id === otherId) : undefined;

    // If NPC carrier passed away before giving birth, pregnancy ends silently if hidden or sadly if known.
    if (pr.carrier === 'npc' && (!other || !other.alive)) {
      if (pr.discovered) {
        addFeed({
          category: 'milestone',
          location: 'Memorial',
          title: 'Pregnancy Lost',
          body: `With ${pr.partnerName} gone, the pregnancy never reached term.`,
          deltas: [{ label: 'loss', tone: 'neg' }],
        });
      }
      continue;
    }

    // Due-next-month subtle reminder for discovered pregnancies
    if (pr.discovered && pr.monthsElapsed === PREGNANCY_MONTHS - 1 && pr.status !== 'denied') {
      addFeed({
        category: 'life',
        location: pr.carrier === 'player' ? 'Home' : pr.partnerName,
        title: pr.carrier === 'player' ? 'Final Month' : `${pr.partnerName} Is Due Next Month`,
        body:
          pr.carrier === 'player'
            ? 'Eight months in. Bags packed by the door — baby could arrive any week now.'
            : `${pr.partnerName} hit 8 months. Baby is due next month.`,
        speakerName: other?.name,
        speakerId: other?.id,
        deltas: [{ label: '8/9 mo', tone: 'gold' }],
      });
    }

    // Discovery notice (waits if another modal event/trial is currently blocking)
    if (
      !pr.discovered &&
      pr.monthsElapsed >= pr.discoveryMonth &&
      pr.monthsElapsed < PREGNANCY_MONTHS &&
      !state.pendingEvent &&
      !state.pendingTrial &&
      !p.dead
    ) {
      pr.discovered = true;
      state.pendingEvent = buildDiscoveryEvent(state, pr, other);
    }

    // Birth at 9 months
    if (pr.monthsElapsed >= PREGNANCY_MONTHS) {
      const wasSurprise = !pr.discovered;
      const isDeniedNpcBirth = pr.carrier === 'npc' && pr.status === 'denied';
      const useMotherSurname = isDeniedNpcBirth && other ? surnameOf(other.name) : surnameOf(p.name);
      const role = isDeniedNpcBirth
        ? 'Estranged Kid'
        : pr.wasAffair
          ? 'Outside Child'
          : 'Your Kid';

      const childHeritage = blendHeritage(p.heritage, other?.heritage);
      const childSkin = other && rng() < 0.5 ? other.skinTone : p.skinTone;
      const myGenId = playerEntityId(p.timelineGen);
      const bioMotherId = pr.carrier === 'npc' ? (other?.id ?? null) : myGenId;
      const bioFatherId = pr.carrier === 'player' ? (other?.id ?? null) : myGenId;
      const child = createNpcFn(
        uid('child'),
        role,
        'family',
        null,
        p.homeTileId,
        0,
        isDeniedNpcBirth ? 45 : 92,
        rng,
        {
          heritage: childHeritage,
          birthMonth: state.month,
          isChild: true,
          skinTone: childSkin,
          motherNpcId: bioMotherId,
          fatherNpcId: bioFatherId,
          parentNpcId: other?.id ?? myGenId,
          otherParentNpcId: other?.id ? myGenId : undefined,
          sectorKey: other?.sectorKey ?? getActiveSectorKey(state),
          homeSectorKey: other?.homeSectorKey ?? other?.sectorKey ?? getActiveSectorKey(state),
        },
        useMotherSurname
      );
      state.npcs.unshift(child);

      if (pr.wasAffair && committed && (!other || committed.id !== other.id)) {
        committed.suspicion = clamp((committed.suspicion ?? 0) + 55, 0, 100);
      }

      const inCounty = Boolean(state.prison) || Boolean(other?.inPrison);
      if (isDeniedNpcBirth && other && !state.pendingEvent && !state.pendingTrial && !p.dead) {
        addBanner({
          title: 'Paternity Claim',
          detail: `${other.name} had ${child.name}.`,
          tone: 'brick',
        });
        state.pendingEvent = {
          id: uid('ev_pat'),
          templateId: 'auto_pregnancy_paternity',
          title: `${other.name} Gave Birth`,
          location: state.prison ? 'County Mailroom' : 'Hospital & Family Court',
          body: `You denied it months back, but ${child.name} just arrived after 9 months. ${other.name} put you on notice.`,
          quote: "The baby's here. Either claim your kid or handle it through court.",
          speakerNpcId: other.id,
          speakerName: other.name,
          category: 'social',
          choices: [
            {
              id: 'step_up',
              label: 'Claim the baby & step up',
              preview: 'Give your name · recover bond',
              risk: 'low',
              payload: { childId: child.id },
            },
            {
              id: 'pay_distance',
              label: `Pay $${PATERNITY_SETTLEMENT_COST} & keep distance`,
              preview: 'Cool court heat · estranged',
              risk: 'med',
              payload: { childId: child.id },
            },
            {
              id: 'refuse',
              label: 'Still refuse to claim',
              preview: 'Big grudge & karma hit · support still billed',
              risk: 'high',
              payload: { childId: child.id },
            },
          ],
        };
      } else if (wasSurprise) {
        addBanner({
          title: 'Surprise Baby!',
          detail: `${child.name} arrived — you didn't even know.`,
          tone: 'gold',
        });
        addFeed({
          category: 'milestone',
          location: inCounty ? 'County Medical Wing' : 'Mercy Hospital',
          title: `Surprise Arrival: ${child.name}`,
          body:
            pr.carrier === 'player'
              ? `You somehow missed every sign for 9 months — ${child.name} just arrived out of nowhere.`
              : `${pr.partnerName} never told you until labor started. ${child.name} is yours.`,
          speakerName: other?.name,
          speakerId: other?.id,
          deltas: [
            { label: '+baby', tone: 'gold' },
            ...(pr.wasAffair ? [{ label: 'affair child!', tone: 'heat' as const }] : []),
          ],
        });
      } else {
        addBanner({
          title: 'New Baby Born',
          detail: `${child.name} arrived after 9 months.`,
          tone: 'emerald',
        });
        addFeed({
          category: 'milestone',
          location: inCounty ? 'County Medical Wing' : 'Mercy Hospital',
          title: `Baby Born — ${child.name}`,
          body:
            pr.status === 'solo'
              ? `After 9 months on your own, ${child.name} arrived healthy.`
              : inCounty
                ? `${child.name} arrived healthy despite the bars. Family sent word right away.`
                : `After 9 long months, ${child.name} arrived healthy and joined the household.`,
          speakerName: other?.name,
          speakerId: other?.id,
          deltas: [
            { label: '+baby', tone: 'pos' },
            ...(pr.wasAffair ? [{ label: 'affair child!', tone: 'heat' as const }] : []),
          ],
        });
      }
      continue; // born, remove from active pregnancies
    }

    survivors.push(pr);
  }

  state.pregnancies = survivors;
}

export function resolvePregnancyEvent(
  state: GameState,
  evt: PendingEvent,
  choiceId: string,
  rng: () => number,
  deltas: StatDelta[]
): string | null {
  const p = state.player;
  const choice = evt.choices.find((c) => c.id === choiceId);
  const pregId = typeof choice?.payload?.pregId === 'string' ? choice.payload.pregId : undefined;
  const childId = typeof choice?.payload?.childId === 'string' ? choice.payload.childId : undefined;
  const committed = getPrimaryCommittedPartner(state);

  if (evt.templateId === 'auto_pregnancy_notice') {
    if (!Array.isArray(state.pregnancies)) state.pregnancies = [];
    const pr = state.pregnancies.find((x) => x.id === pregId);
    const mother =
      (pr?.motherNpcId ? state.npcs.find((n) => n.id === pr.motherNpcId) : undefined) ??
      (evt.speakerNpcId ? state.npcs.find((n) => n.id === evt.speakerNpcId) : undefined);

    if (!pr || !mother) {
      return 'The conversation faded out without a clear answer.';
    }

    const remaining = Math.max(1, PREGNANCY_MONTHS - pr.monthsElapsed);

    if (choiceId === 'accept') {
      pr.status = 'accepted';
      pr.partnerReaction = 'supportive';
      mother.bond = clamp(mother.bond + 18, -100, 100);
      mother.romance = clamp(mother.romance + 12, 0, 100);
      p.karma = clamp((p.karma ?? 0) + 5, -100, 100);
      p.stress = clamp(p.stress + 6, 0, 100);
      if (pr.wasAffair && committed && committed.id !== mother.id) {
        committed.suspicion = clamp((committed.suspicion ?? 0) + 25, 0, 100);
        deltas.push({ label: '+25 suspicion', tone: 'heat' });
      }
      deltas.push(
        { label: '+18 bond', tone: 'pos' },
        { label: `due ${remaining}m`, tone: 'gold' }
      );
      return `You told ${mother.name} you're stepping up. She exhaled for the first time in weeks — baby is due in ${remaining} month${remaining === 1 ? '' : 's'}.`;
    }

    if (choiceId === 'ask_abort' || choiceId === 'pay_quiet') {
      const paidQuiet = choiceId === 'pay_quiet';
      pr.abortionAsked = true;
      const agreeChance = computeAbortionAgreeChance(state, pr, mother, paidQuiet);
      const agreed = rng() < agreeChance;
      const pct = Math.round(agreeChance * 100);

      if (agreed) {
        const paid = paidQuiet ? chargeFunds(state, PAY_QUIET_COST) : 0;
        state.pregnancies = state.pregnancies.filter((x) => x.id !== pr.id);
        mother.bond = clamp(mother.bond - (paidQuiet ? 10 : 18), -100, 100);
        mother.romance = clamp(mother.romance - (paidQuiet ? 12 : 20), 0, 100);
        p.stress = clamp(p.stress + 12, 0, 100);
        p.karma = clamp((p.karma ?? 0) - 4, -100, 100);
        if (paid > 0) deltas.push({ label: `-$${paid}`, tone: 'neg' });
        deltas.push(
          { label: `-${paidQuiet ? 10 : 18} bond`, tone: 'neg' },
          { label: 'agreed', tone: 'neutral' }
        );
        return paidQuiet
          ? `${mother.name} took the $${paid} quietly and agreed to end the pregnancy (${pct}% odds). Neither of you said much on the way out.`
          : `${mother.name} sat with it for a long night, then agreed to end the pregnancy (${pct}% odds). Things feel heavy between you two.`;
      }

      // Refused
      if (mother.bond >= 50 && !paidQuiet) {
        pr.status = 'accepted';
        pr.partnerReaction = 'hurt';
        mother.bond = clamp(mother.bond - 22, -100, 100);
        mother.romance = clamp(mother.romance - 25, 0, 100);
        p.stress = clamp(p.stress + 14, 0, 100);
        deltas.push({ label: '-22 bond', tone: 'neg' }, { label: 'keeping it', tone: 'gold' });
        return `${mother.name} shut that down immediately (${pct}% odds). She's hurt you asked, and she's keeping the baby — due in ${remaining}m.`;
      }

      pr.status = 'denied';
      pr.partnerReaction = 'furious';
      pr.childSupportOnBirth = true;
      mother.bond = clamp(mother.bond - 38, -100, 100);
      mother.romance = clamp(mother.romance - 40, 0, 100);
      upgradeGrudge(mother, 25);
      p.stress = clamp(p.stress + 16, 0, 100);
      deltas.push(
        { label: '-38 bond', tone: 'neg' },
        { label: 'keeping it', tone: 'heat' }
      );
      return paidQuiet
        ? `${mother.name} pushed the envelope straight back across the table (${pct}% odds). "Keep your money." She's keeping the baby.`
        : `${mother.name} refused cold (${pct}% odds). She's keeping the baby and isn't forgetting you asked.`;
    }

    if (choiceId === 'deny') {
      pr.status = 'denied';
      pr.partnerReaction = 'furious';
      pr.childSupportOnBirth = true;
      mother.bond = clamp(mother.bond - 45, -100, 100);
      mother.romance = clamp(mother.romance - 50, 0, 100);
      if (mother.traits.includes('hothead') || mother.bond < 10) upgradeGrudge(mother, 35);
      else upgradeGrudge(mother, 18);
      p.karma = clamp((p.karma ?? 0) - 10, -100, 100);
      p.clout = Math.max(0, p.clout - 4);
      p.stress = clamp(p.stress + 8, 0, 100);
      deltas.push(
        { label: '-45 bond', tone: 'neg' },
        { label: '-4 clout', tone: 'neg' },
        { label: 'denied', tone: 'heat' }
      );
      return `You looked ${mother.name} dead in the eye and denied it. She slammed the door — expect to hear from her in ${remaining}m when the baby arrives.`;
    }
  }

  if (evt.templateId === 'auto_pregnancy_self_notice') {
    if (!Array.isArray(state.pregnancies)) state.pregnancies = [];
    const pr = state.pregnancies.find((x) => x.id === pregId);
    const father =
      (pr?.fatherNpcId ? state.npcs.find((n) => n.id === pr.fatherNpcId) : undefined) ??
      (evt.speakerNpcId ? state.npcs.find((n) => n.id === evt.speakerNpcId) : undefined);

    if (!pr) {
      return 'You closed the test box and took a quiet breath.';
    }

    const remaining = Math.max(1, PREGNANCY_MONTHS - pr.monthsElapsed);

    if (choiceId === 'tell_keep' && father && father.alive) {
      let supportChance = 0.52;
      if (father.married || father.engaged) supportChance += 0.30;
      if (father.bond >= 40) supportChance += 0.16;
      if (father.traits.includes('loyal') || father.traits.includes('straight-edge')) supportChance += 0.12;
      if (father.traits.includes('hothead')) supportChance -= 0.12;
      if (pr.wasAffair) supportChance -= 0.22;
      supportChance = clamp(supportChance, 0.15, 0.94);

      if (rng() < supportChance) {
        pr.status = 'accepted';
        pr.partnerReaction = 'supportive';
        father.bond = clamp(father.bond + 18, -100, 100);
        father.romance = clamp(father.romance + 12, 0, 100);
        p.karma = clamp((p.karma ?? 0) + 4, -100, 100);
        deltas.push(
          { label: '+18 bond', tone: 'pos' },
          { label: `due ${remaining}m`, tone: 'gold' }
        );
        return `You told ${father.name}. He didn't blink — said he's riding with you through all ${remaining} months left.`;
      }

      pr.status = 'solo';
      pr.partnerReaction = 'distant';
      father.bond = clamp(father.bond - 25, -100, 100);
      father.romance = clamp(father.romance - 30, 0, 100);
      p.stress = clamp(p.stress + 16, 0, 100);
      deltas.push(
        { label: '-25 bond', tone: 'neg' },
        { label: 'solo', tone: 'heat' }
      );
      return `${father.name} froze up and backed out. Looks like you're carrying the next ${remaining}m on your own.`;
    }

    if (choiceId === 'keep_quiet') {
      pr.status = 'solo';
      p.stress = clamp(p.stress + 8, 0, 100);
      deltas.push(
        { label: 'solo', tone: 'gold' },
        { label: `due ${remaining}m`, tone: 'neutral' }
      );
      return `You kept it to yourself and started planning ahead. Due in ${remaining} month${remaining === 1 ? '' : 's'}.`;
    }

    if (choiceId === 'abort_clinic') {
      const paid = state.prison ? 0 : chargeFunds(state, CLINIC_ABORT_MAX_COST);
      state.pregnancies = state.pregnancies.filter((x) => x.id !== pr.id);
      p.stress = clamp(p.stress + 12, 0, 100);
      p.hp = clamp(p.hp - 4, 1, p.maxHp);
      if (paid > 0) deltas.push({ label: `-$${paid}`, tone: 'neg' });
      deltas.push({ label: '+12 stress', tone: 'neutral' }, { label: 'ended', tone: 'neutral' });
      return state.prison
        ? 'County Infirmary handled the procedure quietly. A heavy week, then back to routine.'
        : `Handled it quietly at the clinic${paid > 0 ? ` (-$${paid})` : ''}. Took a couple days off to recover.`;
    }
  }

  if (evt.templateId === 'auto_pregnancy_paternity') {
    const child = childId ? state.npcs.find((n) => n.id === childId) : undefined;
    const mother = evt.speakerNpcId ? state.npcs.find((n) => n.id === evt.speakerNpcId) : undefined;

    if (choiceId === 'step_up') {
      if (child) {
        const last = surnameOf(p.name);
        if (last) {
          const first = child.name.trim().split(/\s+/)[0];
          child.name = `${first} ${last}`;
        }
        child.role = 'Your Kid';
        child.bond = 88;
      }
      if (mother) {
        mother.bond = clamp(mother.bond + 24, -100, 100);
        if (mother.grudge === 'tension') mother.grudge = 'none';
      }
      p.karma = clamp((p.karma ?? 0) + 6, -100, 100);
      deltas.push({ label: 'claimed kid', tone: 'pos' }, { label: '+24 bond', tone: 'pos' });
      return `You swallowed your pride and signed the birth certificate. Late, yeah — but ${child?.name ?? 'your kid'} has your name.`;
    }

    if (choiceId === 'pay_distance') {
      const paid = chargeFunds(state, PATERNITY_SETTLEMENT_COST);
      if (mother) mother.bond = clamp(mother.bond - 8, -100, 100);
      deltas.push({ label: `-$${paid}`, tone: 'neg' }, { label: 'estranged', tone: 'neutral' });
      return `Wired $${paid} toward hospital bills and stayed out of the house. Monthly child care still hits the ledger.`;
    }

    if (choiceId === 'refuse') {
      if (mother) {
        mother.bond = clamp(mother.bond - 30, -100, 100);
        upgradeGrudge(mother, 30);
      }
      p.karma = clamp((p.karma ?? 0) - 10, -100, 100);
      p.clout = Math.max(0, p.clout - 6);
      deltas.push({ label: '-6 clout', tone: 'neg' }, { label: 'court bill', tone: 'heat' });
      return 'You still refused to claim the baby. Family court clocked it anyway and word hit the block.';
    }
  }

  return null;
}

const MAX_WORLD_NPC_PREGNANCIES = 2;
const MAX_WORLD_MINOR_KIDS = 7;

function isNonChildParentRoleEligible(npc: Npc): boolean {
  if (!npc.alive || npc.inPrison || npc.cutOff || npc.isChild || npc.married || npc.engaged) return false;
  if (npc.group === 'partner') return false;
  if (/(mother|mom|mama|grandma|grandmother|aunty|aunt|grandpa|grandfather)/i.test(npc.role)) return false;
  return true;
}

/**
 * Autonomous NPC pregnancies & births across the city so other families,
 * siblings, homies, coworkers, and rivals also have babies over time.
 * Strictly isolated from player `pregnancies` and `isChild` dependents.
 */
export function tickWorldNpcPregnancies(
  state: GameState,
  rng: () => number,
  createNpcFn: CreateNpcFn,
  addFeed: (entry: Omit<FeedEntry, 'id' | 'turn' | 'month' | 'year'>) => void
): void {
  if (!Array.isArray(state.worldPregnancies)) state.worldPregnancies = [];
  const p = state.player;
  const survivors: WorldNpcPregnancy[] = [];

  for (const wp of state.worldPregnancies) {
    wp.monthsElapsed += 1;
    const mother = wp.motherNpcId ? state.npcs.find((n) => n.id === wp.motherNpcId) : undefined;
    const father = wp.fatherNpcId ? state.npcs.find((n) => n.id === wp.fatherNpcId) : undefined;
    const primaryParent =
      (mother && mother.alive ? mother : undefined) ??
      (father && father.alive ? father : undefined);

    if (!primaryParent || (wp.motherNpcId && (!mother || !mother.alive))) {
      continue;
    }

    if (wp.monthsElapsed === 3 && !wp.announced) {
      wp.announced = true;
      if (primaryParent.group === 'family' || primaryParent.bond >= 20) {
        addFeed({
          category: 'social',
          location: state.tiles.find((t) => t.id === primaryParent.tileId)?.label ?? state.city.name,
          title:
            primaryParent.gender === 'woman'
              ? `${primaryParent.name} Is Expecting`
              : `${primaryParent.name} Got One on the Way`,
          body:
            mother && father
              ? `${mother.name} (${mother.role}) and ${father.name} shared news around the block that a baby is due in 6 months.`
              : `${primaryParent.name} (${primaryParent.role}) told the circle a baby is on the way.`,
          speakerName: primaryParent.name,
          speakerId: primaryParent.id,
          deltas: [{ label: 'baby on way', tone: 'blue' }],
        });
      }
    }

    if (wp.monthsElapsed >= PREGNANCY_MONTHS) {
      const parentA = mother && mother.alive ? mother : primaryParent;
      const parentB = father && father.alive && father.id !== parentA.id ? father : undefined;
      const anchor =
        parentA.group === 'family'
          ? parentA
          : parentB && parentB.group === 'family'
            ? parentB
            : parentA;
      const coParent = anchor.id === parentA.id ? parentB : parentA;
      const childGender: Gender = rng() < 0.48 ? 'woman' : rng() < 0.96 ? 'man' : 'non-binary';
      const isSiblingParent =
        anchor.group === 'family' && /(sister|brother|sibling)/i.test(anchor.role);
      const anchorFirst = anchor.name.trim().split(/\s+/)[0];
      const role = isSiblingParent
        ? childGender === 'woman'
          ? 'Niece'
          : childGender === 'man'
            ? 'Nephew'
            : "Sibling's Baby"
        : `${anchorFirst}'s Baby`;
      const group: Npc['group'] = anchor.group === 'family' ? 'family' : 'homie';
      const childHeritage = blendHeritage(anchor.heritage, coParent?.heritage);
      const childSkin = coParent && rng() < 0.5 ? coParent.skinTone : anchor.skinTone;
      const childSurname =
        (coParent && coParent.gender === 'man' ? surnameOf(coParent.name) : undefined) ??
        surnameOf(anchor.name);
      const childBond =
        group === 'family'
          ? clamp(Math.round(anchor.bond * 0.7), 20, 72)
          : clamp(Math.round(anchor.bond * 0.5), 4, 42);

      const child = createNpcFn(
        uid('wpkid'),
        role,
        group,
        null,
        anchor.tileId || p.homeTileId,
        0,
        childBond,
        rng,
        {
          gender: childGender,
          birthMonth: state.month,
          heritage: childHeritage,
          skinTone: childSkin,
          facialHair: 'none',
          goldChain: false,
          glasses: false,
          scars: 0,
          grudge: 'none',
          grudgeScore: 0,
          isChild: false,
          parentNpcId: anchor.id,
          otherParentNpcId: coParent?.id,
          motherNpcId: mother?.id ?? (anchor.gender === 'woman' ? anchor.id : coParent?.id ?? null),
          fatherNpcId: father?.id ?? (anchor.gender === 'man' ? anchor.id : coParent?.id ?? null),
          sectorKey: anchor.sectorKey ?? getActiveSectorKey(state),
          homeSectorKey: anchor.homeSectorKey ?? anchor.sectorKey ?? getActiveSectorKey(state),
        },
        childSurname
      );
      child.history = [
        {
          turn: state.turn,
          date: `${state.month}/${state.timeline_year}`,
          note: `Born to ${anchor.name}${coParent ? ` & ${coParent.name}` : ''}.`,
        },
      ];
      state.npcs.push(child);

      anchor.history.unshift({
        turn: state.turn,
        date: `${state.month}/${state.timeline_year}`,
        note: `Had a baby (${child.name}).`,
      });
      if (coParent) {
        coParent.history.unshift({
          turn: state.turn,
          date: `${state.month}/${state.timeline_year}`,
          note: `Had a baby (${child.name}) with ${anchor.name}.`,
        });
      }

      addFeed({
        category: group === 'family' ? 'milestone' : 'social',
        location: state.tiles.find((t) => t.id === anchor.tileId)?.label ?? 'Mercy Hospital',
        title: `${anchor.name} Had a Baby (${child.name})`,
        body:
          group === 'family'
            ? `Family showed up at Mercy Hospital to meet ${child.name}, your new ${role.toLowerCase()}.`
            : `${anchor.name}${coParent ? ` and ${coParent.name}` : ''} welcomed baby ${child.name} into ${state.city.name}.`,
        speakerName: anchor.name,
        speakerId: anchor.id,
        deltas: [{ label: '+town baby', tone: group === 'family' ? 'pos' : 'blue' }],
      });
      continue;
    }

    survivors.push(wp);
  }

  state.worldPregnancies = survivors;

  // Roll for a new autonomous city conception if below caps (count all minors under 18)
  const worldMinorCount = state.npcs.filter((n) => n.alive && !n.isChild && Boolean(n.parentNpcId) && n.age < 18).length;
  if (state.worldPregnancies.length >= MAX_WORLD_NPC_PREGNANCIES || worldMinorCount >= MAX_WORLD_MINOR_KIDS) {
    return;
  }

  if (rng() >= 0.055) return;

  const activeMotherIds = new Set<string>([
    ...(state.pregnancies ?? []).map((pr) => pr.motherNpcId).filter((x): x is string => Boolean(x)),
    ...state.worldPregnancies.map((wp) => wp.motherNpcId).filter((x): x is string => Boolean(x)),
  ]);
  const activeFatherIds = new Set<string>([
    ...(state.pregnancies ?? []).map((pr) => pr.fatherNpcId).filter((x): x is string => Boolean(x)),
    ...state.worldPregnancies.map((wp) => wp.fatherNpcId).filter((x): x is string => Boolean(x)),
  ]);

  const countKidsOf = (npcId: string) =>
    state.npcs.filter((n) => n.alive && !n.isChild && (n.parentNpcId === npcId || n.otherParentNpcId === npcId) && n.age < 18).length;

  const eligibleWomen = state.npcs.filter(
    (n) =>
      isNonChildParentRoleEligible(n) &&
      n.gender === 'woman' &&
      n.age >= 19 &&
      n.age <= 39 &&
      !activeMotherIds.has(n.id) &&
      countKidsOf(n.id) < 2
  );
  const eligibleMen = state.npcs.filter(
    (n) =>
      isNonChildParentRoleEligible(n) &&
      n.gender === 'man' &&
      n.age >= 20 &&
      n.age <= 42 &&
      !activeFatherIds.has(n.id) &&
      countKidsOf(n.id) < 2
  );

  if (eligibleWomen.length > 0 && (eligibleMen.length === 0 || rng() < 0.72)) {
    const mother = pick(eligibleWomen, rng);
    const nonFamMen = eligibleMen.filter((m) => !areNpcsRelated(state, mother, m));
    const father = nonFamMen.length > 0 && rng() < 0.55 ? pick(nonFamMen, rng) : null;
    state.worldPregnancies.push({
      id: uid('wpreg'),
      motherNpcId: mother.id,
      fatherNpcId: father?.id ?? null,
      monthsElapsed: 0,
      announced: false,
    });
  } else if (eligibleMen.length > 0) {
    const father = pick(eligibleMen, rng);
    const nonFamWomen = eligibleWomen.filter((w) => !areNpcsRelated(state, father, w));
    const mother = nonFamWomen.length > 0 && rng() < 0.45 ? pick(nonFamWomen, rng) : null;
    state.worldPregnancies.push({
      id: uid('wpreg'),
      motherNpcId: mother?.id ?? null,
      fatherNpcId: father.id,
      monthsElapsed: 0,
      announced: false,
    });
  }
}
