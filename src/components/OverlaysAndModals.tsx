import React from 'react';
import { Bell, Gavel, X } from 'lucide-react';
import { PixelPortrait } from './PixelPortrait';
import { TypewriterText } from './TypewriterText';
import { getKarmaPrice } from '../game/engine';
import { formatDate } from '../game/utils';
import type { FeedCategory, GangId, GameState, MilestoneBanner, Npc, RelationshipActionId, StatDelta } from '../game/types';

const ALERT_TONE_STYLE: Record<MilestoneBanner['tone'], { border: string; accent: string; dot: string; bg: string }> = {
  brick: { border: 'border-[#b23a3a]', accent: 'text-[#e08282]', dot: 'bg-[#d96363]', bg: 'bg-[#1a1113]' },
  emerald: { border: 'border-[#2e8b57]', accent: 'text-[#4fb477]', dot: 'bg-[#4fb477]', bg: 'bg-[#101914]' },
  gold: { border: 'border-[#c8963e]', accent: 'text-[#d6a754]', dot: 'bg-[#d6a754]', bg: 'bg-[#1a160f]' },
  purple: { border: 'border-[#7c5cbf]', accent: 'text-[#b79ee6]', dot: 'bg-[#9b7ede]', bg: 'bg-[#16121e]' },
  blue: { border: 'border-[#4a7ba7]', accent: 'text-[#6fa2d4]', dot: 'bg-[#6fa2d4]', bg: 'bg-[#111820]' },
  bone: { border: 'border-[#d8d4c8]', accent: 'text-[#d8d4c8]', dot: 'bg-[#d8d4c8]', bg: 'bg-[#15151a]' },
};

function deltaToneClass(tone: StatDelta['tone']): string {
  if (tone === 'pos') return 'border-[#2e8b57]/50 bg-[#122017] text-[#4fb477]';
  if (tone === 'neg') return 'border-[#b23a3a]/50 bg-[#221213] text-[#e08282]';
  if (tone === 'gold') return 'border-[#c8963e]/50 bg-[#211b10] text-[#d6a754]';
  if (tone === 'blue') return 'border-[#4a7ba7]/50 bg-[#121c26] text-[#6fa2d4]';
  if (tone === 'purple') return 'border-[#7c5cbf]/50 bg-[#1b1526] text-[#b79ee6]';
  if (tone === 'heat') return 'border-[#c25b2a]/50 bg-[#231510] text-[#eb8a5a]';
  return 'border-[#2c2c38] bg-[#18181f] text-[#9896a3]';
}

export interface ConfirmDangerState {
  npcId: string;
  action: RelationshipActionId;
  label: string;
}

export interface ConfirmDefectGangState {
  targetGangId: GangId;
  targetGangName: string;
  targetGangTag: string;
  oldGangName: string;
  oldGangTag: string;
  wasShotCaller: boolean;
  targetInitLabel: string;
  isFriendlySetTransfer?: boolean;
  setRelationLabel?: string;
}

export interface NpcOutcomePopup {
  id: string;
  npcId?: string;
  speakerName: string;
  title: string;
  location: string;
  body: string;
  quote?: string;
  category: FeedCategory;
  deltas: StatDelta[];
  /** Optional NPC snapshot if newly created (e.g., intro) */
  npcSnapshot?: Npc;
}

interface OverlaysAndModalsProps {
  state: GameState;
  headingFont: string;
  confirmDanger: ConfirmDangerState | null;
  confirmDefectGang: ConfirmDefectGangState | null;
  npcOutcome?: NpcOutcomePopup | null;
  onResolveTrial: (choice: 'private_lawyer' | 'public_defender' | 'bail' | 'plead_guilty') => void;
  onResolveEventChoice: (choiceId: string) => void;
  onResolveEncounter: (choiceId: string) => void;
  onConfirmDanger: (target: ConfirmDangerState) => void;
  onCancelDanger: () => void;
  onConfirmDefectGang: (target: ConfirmDefectGangState) => void;
  onCancelDefectGang: () => void;
  onDismissAlert: () => void;
  onDismissAllAlerts: () => void;
  onDismissNpcOutcome?: () => void;
}

export const OverlaysAndModals: React.FC<OverlaysAndModalsProps> = ({
  state,
  headingFont,
  confirmDanger,
  confirmDefectGang,
  npcOutcome,
  onResolveTrial,
  onResolveEventChoice,
  onResolveEncounter,
  onConfirmDanger,
  onCancelDanger,
  onConfirmDefectGang,
  onCancelDefectGang,
  onDismissAlert,
  onDismissAllAlerts,
  onDismissNpcOutcome,
}) => {
  const alertQueue = state.pendingAlerts ?? [];
  const activeAlert = alertQueue[0] ?? null;
  const showEventModal = Boolean(
    state.pendingEvent &&
      !state.pendingTrial &&
      (!state.prison ||
        state.pendingEvent.templateId.startsWith('auto_prison_') ||
        state.pendingEvent.templateId.startsWith('auto_pregnancy_')) &&
      state.settings.eventPopupMode === 'full'
  );
  const showAlertModal = Boolean(
    activeAlert &&
      (state.settings.alertPopupMode ?? 'important') !== 'off' &&
      !state.player.dead &&
      !state.pendingTrial &&
      !state.pendingAmbush &&
      !state.pendingEncounter &&
      !showEventModal &&
      !confirmDanger &&
      !confirmDefectGang &&
      !npcOutcome
  );
  const showNpcOutcome = Boolean(
    npcOutcome &&
      onDismissNpcOutcome &&
      !state.player.dead &&
      !state.pendingTrial &&
      !state.pendingAmbush &&
      !state.pendingEncounter &&
      !showEventModal &&
      !confirmDanger &&
      !confirmDefectGang
  );

  return (
    <>
      {state.pendingTrial && (
        <div className="safe-modal fixed inset-0 z-50 flex flex-col overflow-y-auto bg-black/75 backdrop-blur-sm">
          <div className="mx-auto my-auto w-full max-w-md shrink-0 space-y-3 border border-[#b23a3a] bg-[#111115] p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#d96363]">
              <Gavel className="h-4 w-4" /> County Courthouse · Hearing
            </div>
            <h2 className={`${headingFont} text-2xl leading-tight text-[#ecebe4]`}>{state.pendingTrial.charge}</h2>
            <p className="text-xs text-[#9896a3]">
              Severity: <span className="capitalize text-[#ecebe4]">{state.pendingTrial.severity}</span> · Evidence{' '}
              <span className="text-[#d96363] tabular-nums">{state.pendingTrial.evidence}%</span> · Facing ~
              {state.pendingTrial.baseMonths}m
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
                onClick={() => onResolveTrial('private_lawyer')}
                className="flex h-11 items-center justify-between border border-[#4a7ba7] bg-[#141d26] px-3 text-xs font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                <span>Private Defense Lawyer</span>
                <span className="text-[#6fa2d4] tabular-nums">${getKarmaPrice(260, state.player.karma ?? 0, 'clean')}</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveTrial('public_defender')}
                className="flex h-11 items-center justify-between border border-[#262632] bg-[#18181f] px-3 text-xs text-[#ecebe4]"
              >
                <span>Public Defender</span>
                <span className="text-[#9896a3]">Free · low odds</span>
              </button>
              <button
                type="button"
                disabled={state.player.cash + state.player.bank < state.pendingTrial.bailAmount}
                onClick={() => onResolveTrial('bail')}
                className="flex h-11 items-center justify-between border border-[#2e8b57] bg-[#132118] px-3 text-xs font-semibold text-[#ecebe4] disabled:opacity-40"
              >
                <span>Post Bail &amp; Walk Out</span>
                <span className="text-[#4fb477] tabular-nums">${state.pendingTrial.bailAmount}</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveTrial('plead_guilty')}
                className="flex h-10 items-center justify-between border border-[#5a2828] bg-[#1f1313] px-3 text-xs text-[#e08282]"
              >
                <span>Plead Guilty</span>
                <span className="text-[10px]">Shorter sentence</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {state.pendingEvent &&
        !state.pendingTrial &&
        (!state.prison ||
          state.pendingEvent.templateId.startsWith('auto_prison_') ||
          state.pendingEvent.templateId.startsWith('auto_pregnancy_')) &&
        state.settings.eventPopupMode === 'full' && (
          <div className="safe-modal fixed inset-0 z-40 flex flex-col overflow-y-auto bg-black/70 backdrop-blur-sm">
            <div className="mx-auto my-auto w-full max-w-lg shrink-0 border border-[#d8d4c8] bg-[#111115] p-4 sm:p-5">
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
                      shirtColor={sp.shirtColor}
                      outfitStyle={sp.outfitStyle}
                      gangAccessory={sp.gangAccessory}
                      traits={sp.traits}
                      grudge={sp.grudge}
                      stress={sp.stress}
                      npcMood={sp.mood}
                      lowHp={sp.hp <= 30}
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
                    onClick={() => onResolveEventChoice(c.id)}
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

      {state.pendingEncounter && !state.pendingTrial && !state.pendingAmbush && !state.prison && (
        <div className="safe-modal fixed inset-0 z-40 flex flex-col overflow-y-auto bg-black/75 backdrop-blur-sm">
          <div className="mx-auto my-auto w-full max-w-lg shrink-0 border border-[#c8963e] bg-[#111115] p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <PixelPortrait
                skinTone={state.pendingEncounter.speakerSkin}
                gender={state.pendingEncounter.speakerGender}
                hairStyle={state.pendingEncounter.speakerHair}
                hairColor={state.pendingEncounter.speakerHairColor}
                bandanaColor={state.pendingEncounter.speakerBandana ?? null}
                mood={state.pendingEncounter.speakerBandana ? 'sharp' : undefined}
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
                  onClick={() => onResolveEncounter(c.id)}
                  className="flex min-h-[44px] items-center justify-between gap-2 border border-[#262632] bg-[#18181f] px-3 py-2 text-left hover:border-[#c8963e]"
                >
                  <span className="text-xs font-semibold text-[#ecebe4]">{c.label}</span>
                  <span className={`shrink-0 text-[10px] ${c.risk === 'high' ? 'text-[#d96363]' : c.risk === 'med' ? 'text-[#c8963e]' : 'text-[#4fb477]'}`}>
                    {c.preview}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmDanger && (
        <div className="safe-modal fixed inset-0 z-50 flex flex-col overflow-y-auto bg-black/75 backdrop-blur-sm">
          <div className="mx-auto my-auto w-full max-w-sm shrink-0 border border-[#b23a3a] bg-[#111115] p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-[#ecebe4]">Confirm Action</h3>
            <p className="mt-1.5 text-xs text-[#9896a3]">
              Execute <span className="text-[#f0a3a3]">{confirmDanger.label}</span>? This creates lasting grudge/heat consequences.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => onConfirmDanger(confirmDanger)}
                className="h-10 flex-1 border border-[#b23a3a] bg-[#b23a3a] text-xs font-semibold text-[#ecebe4]"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={onCancelDanger}
                className="h-10 flex-1 border border-[#262632] bg-[#0a0a0c] text-xs text-[#9896a3]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDefectGang && (
        <div className="safe-modal fixed inset-0 z-50 flex flex-col overflow-y-auto bg-black/80 backdrop-blur-sm">
          {confirmDefectGang.isFriendlySetTransfer ? (
            <div className="mx-auto my-auto w-full max-w-md shrink-0 space-y-3 border border-[#2e8b57] bg-[#111115] p-4 sm:p-5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#4fb477]">
                Friendly Set Transfer · {confirmDefectGang.setRelationLabel ?? 'Connected Set'}
              </div>
              <h3 className={`${headingFont} text-xl leading-tight text-[#ecebe4]`}>
                Transfer From {confirmDefectGang.oldGangTag} to {confirmDefectGang.targetGangName}
              </h3>
              <p className="text-xs leading-relaxed text-[#9896a3]">
                <span className="font-semibold text-[#ecebe4]">{confirmDefectGang.oldGangName}</span> [{confirmDefectGang.oldGangTag}] and{' '}
                <span className="font-semibold text-[#ecebe4]">{confirmDefectGang.targetGangName}</span> [{confirmDefectGang.targetGangTag}] are on good terms under the same umbrella.
              </p>
              <div className="space-y-1 border border-[#24593c] bg-[#101c15] p-2.5 text-[11px] text-[#a7dec0]">
                <div>• Safe move — no Blood enemy, no clout or karma penalty</div>
                <div>• Skips initiation test (already vetted under the umbrella)</div>
                <div>• Former {confirmDefectGang.oldGangTag} crewmates stay cool (-4 bond drift only)</div>
                <div>• Keeps rank up to Captain (Rank 3) · 2m cooldown before moving back</div>
                {confirmDefectGang.wasShotCaller && (
                  <div>• Passes your {confirmDefectGang.oldGangTag} Shot Caller seat to a successor</div>
                )}
              </div>
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  onClick={onCancelDefectGang}
                  className="h-10 flex-1 border border-[#262632] bg-[#18181f] text-xs font-semibold text-[#ecebe4] hover:border-[#d8d4c8]"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => onConfirmDefectGang(confirmDefectGang)}
                  className="h-10 flex-[1.5] border border-[#2e8b57] bg-[#2e8b57] px-3 text-xs font-semibold text-[#ecebe4] hover:bg-[#389f65]"
                >
                  Go Ahead (Transfer Set)
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto my-auto w-full max-w-md shrink-0 space-y-3 border border-[#b23a3a] bg-[#111115] p-4 sm:p-5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#d96363]">
                Blood Betrayal Warning
              </div>
              <h3 className={`${headingFont} text-xl leading-tight text-[#ecebe4]`}>
                Already Flagged With {confirmDefectGang.oldGangName}
              </h3>
              <p className="text-xs leading-relaxed text-[#9896a3]">
                You&apos;re already in <span className="font-semibold text-[#ecebe4]">{confirmDefectGang.oldGangName}</span> [{confirmDefectGang.oldGangTag}].
                Seeking <span className="text-[#d8d4c8]">{confirmDefectGang.targetInitLabel}</span> with{' '}
                <span className="font-semibold text-[#ecebe4]">{confirmDefectGang.targetGangName}</span> [{confirmDefectGang.targetGangTag}] counts as{' '}
                <span className="font-semibold text-[#f0a3a3]">Blood Betrayal</span>.
              </p>
              <div className="space-y-1 border border-[#5a2828] bg-[#1b1113] p-2.5 text-[11px] text-[#e0a2a2]">
                <div>• {confirmDefectGang.oldGangTag} marks you Blood enemy &amp; bars rejoin for 12m</div>
                <div>• Former {confirmDefectGang.oldGangTag} crewmates turn hostile rivals (-45 bond)</div>
                <div>• -22 Clout · -15 Karma · {confirmDefectGang.oldGangTag} vs {confirmDefectGang.targetGangTag} treaty drops toward war</div>
                {confirmDefectGang.wasShotCaller && (
                  <div>• Forfeits your Shot Caller crown — crew promotes a successor</div>
                )}
              </div>
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  onClick={onCancelDefectGang}
                  className="h-10 flex-1 border border-[#262632] bg-[#18181f] text-xs font-semibold text-[#ecebe4] hover:border-[#d8d4c8]"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => onConfirmDefectGang(confirmDefectGang)}
                  className="h-10 flex-[1.5] border border-[#b23a3a] bg-[#b23a3a] px-3 text-xs font-semibold text-[#ecebe4] hover:bg-[#c94444]"
                >
                  Go Ahead (Defect · Blood Betrayal)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {showAlertModal && activeAlert && (() => {
        const tone = ALERT_TONE_STYLE[activeAlert.tone] ?? ALERT_TONE_STYLE.bone;
        const speaker = activeAlert.speakerId
          ? state.npcs.find((n) => n.id === activeAlert.speakerId)
          : undefined;
        return (
          <div className="safe-modal fixed inset-0 z-40 flex flex-col overflow-y-auto bg-black/68 backdrop-blur-sm">
            <div className={`mx-auto my-auto w-full max-w-md shrink-0 space-y-3 border ${tone.border} bg-[#111115] p-4 sm:p-5`}>
              <div className="flex items-start justify-between gap-2">
                <div className={`flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider ${tone.accent}`}>
                  <Bell className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {activeAlert.location} · {formatDate(activeAlert.month, activeAlert.year)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {alertQueue.length > 1 && (
                    <span className="border border-[#2c2c38] bg-[#18181f] px-1.5 py-0.5 text-[10px] font-semibold text-[#d8d4c8] tabular-nums">
                      1 / {alertQueue.length}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Close alert"
                    onClick={onDismissAlert}
                    className="flex h-6 w-6 items-center justify-center border border-[#262632] bg-[#18181f] text-[#9896a3] hover:border-[#d8d4c8] hover:text-[#ecebe4]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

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
                    shirtColor={speaker.shirtColor}
                    outfitStyle={speaker.outfitStyle}
                    gangAccessory={speaker.gangAccessory}
                    traits={speaker.traits}
                    grudge={speaker.grudge}
                    stress={speaker.stress}
                    npcMood={speaker.mood}
                    lowHp={speaker.hp <= 30}
                    size={54}
                    seed={speaker.id}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className={`${headingFont} text-xl leading-tight text-[#ecebe4] sm:text-2xl`}>
                    {activeAlert.title}
                  </h2>
                  {activeAlert.body && (
                    <p className="mt-1.5 text-xs leading-relaxed text-[#b2b0bc]">
                      {activeAlert.body}
                    </p>
                  )}
                </div>
              </div>

              {activeAlert.isBundle && activeAlert.bundledItems && activeAlert.bundledItems.length > 0 && (
                <div className="max-h-56 space-y-1.5 overflow-y-auto border-y border-[#262632] py-2.5">
                  {activeAlert.bundledItems.map((row) => {
                    const rowTone = ALERT_TONE_STYLE[row.tone] ?? ALERT_TONE_STYLE.bone;
                    return (
                      <div key={row.id} className={`border border-[#22222d] ${rowTone.bg} px-2.5 py-2`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className={`h-1.5 w-1.5 shrink-0 ${rowTone.dot}`} />
                            <span className="truncate text-[11px] font-semibold text-[#ecebe4]">{row.title}</span>
                          </div>
                          <span className="shrink-0 text-[10px] text-[#7e7c8a]">{row.location}</span>
                        </div>
                        {row.deltas && row.deltas.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1 pl-3.5">
                            {row.deltas.slice(0, 3).map((d, idx) => (
                              <span
                                key={`${row.id}_d_${idx}`}
                                className={`border px-1.5 py-0.5 text-[9px] tabular-nums ${deltaToneClass(d.tone)}`}
                              >
                                {d.label}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {!activeAlert.isBundle && activeAlert.deltas && activeAlert.deltas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeAlert.deltas.map((d, idx) => (
                    <span
                      key={`${activeAlert.id}_d_${idx}`}
                      className={`border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${deltaToneClass(d.tone)}`}
                    >
                      {d.label}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                {alertQueue.length > 1 && (
                  <button
                    type="button"
                    onClick={onDismissAllAlerts}
                    className="h-10 border border-[#262632] bg-[#18181f] px-3 text-xs text-[#9896a3] hover:border-[#d8d4c8] hover:text-[#ecebe4]"
                  >
                    Dismiss All ({alertQueue.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDismissAlert}
                  className={`h-10 flex-1 border ${tone.border} bg-[#18181f] text-xs font-semibold text-[#ecebe4] hover:bg-[#23232e]`}
                >
                  {alertQueue.length > 1 ? 'Next' : 'Got It'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {showNpcOutcome && npcOutcome && onDismissNpcOutcome && (() => {
        const speaker =
          npcOutcome.npcSnapshot ??
          (npcOutcome.npcId ? state.npcs.find((n) => n.id === npcOutcome.npcId) : undefined);
        const isConflict = npcOutcome.category === 'conflict';
        const isLaw = npcOutcome.category === 'law';
        const borderCls = isConflict
          ? 'border-[#b23a3a]'
          : isLaw
            ? 'border-[#4a7ba7]'
            : 'border-[#c8963e]';
        const accentCls = isConflict
          ? 'text-[#e08282]'
          : isLaw
            ? 'text-[#6fa2d4]'
            : 'text-[#d6a754]';
        const quoteBorderCls = isConflict
          ? 'border-[#b23a3a]/70'
          : isLaw
            ? 'border-[#4a7ba7]/70'
            : 'border-[#d6a754]/70';
        return (
          <div
            className="safe-modal fixed inset-0 z-[55] flex flex-col overflow-y-auto bg-black/70 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) onDismissNpcOutcome();
            }}
          >
            <div className={`mx-auto my-auto w-full max-w-sm shrink-0 space-y-3 border ${borderCls} bg-[#111115] p-4 shadow-2xl`}>
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  {speaker && (
                    <div className="shrink-0 border border-[#262632] bg-[#0a0a0c] p-0.5">
                      <PixelPortrait
                        skinTone={speaker.skinTone}
                        gender={speaker.gender}
                        hairStyle={speaker.hairStyle}
                        hairColor={speaker.hairColor}
                        facialHair={speaker.facialHair}
                        earrings={speaker.earrings}
                        goldChain={speaker.goldChain}
                        bandanaColor={speaker.gangId ? state.gangs.find((g) => g.id === speaker.gangId)?.color ?? null : null}
                        shirtColor={speaker.shirtColor}
                        outfitStyle={speaker.outfitStyle}
                        gangAccessory={speaker.gangAccessory}
                        traits={speaker.traits}
                        grudge={speaker.grudge}
                        stress={speaker.stress}
                        npcMood={speaker.mood}
                        lowHp={speaker.hp <= 30}
                        size={52}
                        seed={speaker.id}
                      />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className={`text-[10px] font-semibold uppercase tracking-wider ${accentCls}`}>
                      {npcOutcome.speakerName} · {npcOutcome.location}
                    </div>
                    <h3 className={`${headingFont} mt-0.5 text-lg leading-snug text-[#ecebe4]`}>
                      {npcOutcome.title}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDismissNpcOutcome}
                  aria-label="Close"
                  className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="text-xs leading-relaxed text-[#d8d4c8]">{npcOutcome.body}</p>

              {npcOutcome.quote && npcOutcome.quote.trim() && (
                <div className={`border-l-2 ${quoteBorderCls} bg-[#18181f] px-3 py-2 text-[11px] italic text-[#ecebe4]`}>
                  “{npcOutcome.quote}”
                </div>
              )}

              {npcOutcome.deltas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {npcOutcome.deltas.map((d, idx) => (
                    <span
                      key={`${npcOutcome.id}_d_${idx}`}
                      className={`border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${deltaToneClass(d.tone)}`}
                    >
                      {d.label}
                    </span>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={onDismissNpcOutcome}
                className={`h-10 w-full border ${borderCls} bg-[#18181f] text-xs font-semibold text-[#ecebe4] hover:bg-[#23232e]`}
              >
                OK
              </button>
            </div>
          </div>
        );
      })()}
    </>
  );
};
