import React from 'react';
import { Gavel } from 'lucide-react';
import { PixelPortrait } from './PixelPortrait';
import { TypewriterText } from './TypewriterText';
import { getKarmaPrice } from '../game/engine';
import type { GangId, GameState, RelationshipActionId } from '../game/types';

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

interface OverlaysAndModalsProps {
  state: GameState;
  headingFont: string;
  confirmDanger: ConfirmDangerState | null;
  confirmDefectGang: ConfirmDefectGangState | null;
  onResolveTrial: (choice: 'private_lawyer' | 'public_defender' | 'bail' | 'plead_guilty') => void;
  onResolveEventChoice: (choiceId: string) => void;
  onResolveEncounter: (choiceId: string) => void;
  onConfirmDanger: (target: ConfirmDangerState) => void;
  onCancelDanger: () => void;
  onConfirmDefectGang: (target: ConfirmDefectGangState) => void;
  onCancelDefectGang: () => void;
}

export const OverlaysAndModals: React.FC<OverlaysAndModalsProps> = ({
  state,
  headingFont,
  confirmDanger,
  confirmDefectGang,
  onResolveTrial,
  onResolveEventChoice,
  onResolveEncounter,
  onConfirmDanger,
  onCancelDanger,
  onConfirmDefectGang,
  onCancelDefectGang,
}) => {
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
    </>
  );
};
