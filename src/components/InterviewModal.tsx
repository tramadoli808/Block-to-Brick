import React from 'react';
import { Briefcase, CheckCircle2, X, XCircle } from 'lucide-react';
import { PixelPortrait } from './PixelPortrait';
import type { InterviewSession } from '../game/interviews';
import { INTERVIEW_COOLDOWN_MONTHS } from '../game/interviews';
import type { GameState } from '../game/types';

interface InterviewModalProps {
  session: InterviewSession | null;
  state: GameState;
  headingFont: string;
  onAnswer: (optionId: string) => void;
  onClose: () => void;
}

export const InterviewModal: React.FC<InterviewModalProps> = ({
  session,
  state,
  headingFont,
  onAnswer,
  onClose,
}) => {
  if (!session) return null;

  const isDone = session.outcome !== 'in_progress';
  const currentQ = session.questions[session.currentIndex];
  const borderCls =
    session.outcome === 'hired'
      ? 'border-[#2e8b57]'
      : session.outcome === 'rejected'
        ? 'border-[#b23a3a]'
        : 'border-[#c8963e]';

  return (
    <div
      className="safe-modal fixed inset-0 z-[56] flex flex-col overflow-y-auto bg-black/75 backdrop-blur-[2px]"
      onClick={(e) => {
        if (isDone && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`mx-auto my-auto w-full max-w-md shrink-0 space-y-3 border ${borderCls} bg-[#111115] p-4 shadow-2xl sm:p-5`}>
        {/* Header */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="shrink-0 border border-[#262632] bg-[#0a0a0c] p-0.5">
              <PixelPortrait
                skinTone={session.interviewerSkin}
                gender={session.interviewerGender}
                hairStyle={session.interviewerHairStyle}
                hairColor={session.interviewerHairColor}
                shirtColor={session.interviewerShirtColor}
                size={52}
                seed={session.interviewerSeed}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#d6a754]">
                <Briefcase className="h-3 w-3" /> Tier {session.tier} Interview · ${session.jobPay}/mo
              </div>
              <h3 className={`${headingFont} mt-0.5 truncate text-lg leading-snug text-[#ecebe4]`}>
                {session.jobTitle}
              </h3>
              <p className="truncate text-[10px] text-[#9896a3]">
                {session.interviewerName} · {session.interviewerRole}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isDone ? 'Close' : 'Leave interview'}
            className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Progress & bonuses */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#262632] py-2 text-[10px]">
          <div className="flex items-center gap-1.5">
            {session.questions.map((q, idx) => (
              <span
                key={q.id}
                className={`h-2 w-6 border ${
                  isDone || idx < session.currentIndex
                    ? 'border-[#4fb477] bg-[#4fb477]'
                    : idx === session.currentIndex
                      ? 'border-[#d6a754] bg-[#d6a754]'
                      : 'border-[#262632] bg-[#0a0a0c]'
                }`}
              />
            ))}
            <span className="ml-1 text-[#9896a3] tabular-nums">
              {isDone ? 'Complete' : `Q${session.currentIndex + 1}/${session.questions.length}`}
            </span>
          </div>
          {session.bonusNotes.length > 0 && (
            <span className="text-[#4fb477]">{session.bonusNotes.join(' · ')}</span>
          )}
        </div>

        {session.lastFeedback && (
          <div className="border-l-2 border-[#6fa2d4]/70 bg-[#18181f] px-3 py-1.5 text-[11px] italic text-[#b5b3bf]">
            “{session.lastFeedback}”
          </div>
        )}

        {/* Active question */}
        {!isDone && currentQ && (
          <div className="space-y-2.5">
            <p className="text-xs leading-relaxed text-[#ecebe4]">{currentQ.prompt}</p>
            <div className="space-y-1.5">
              {currentQ.options.map((opt) => {
                const skillVal = opt.statCheck ? (state.player.skills?.[opt.statCheck.key] ?? 0) : 0;
                const meetsSkill = opt.statCheck
                  ? skillVal >= opt.statCheck.min || (opt.bluff && state.player.clout >= 40)
                  : false;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onAnswer(opt.id)}
                    className="flex w-full flex-col items-start gap-0.5 border border-[#262632] bg-[#0a0a0c] px-3 py-2.5 text-left text-[11px] text-[#d8d4c8] transition-colors hover:border-[#d6a754] hover:bg-[#18181f]"
                  >
                    <span>{opt.label}</span>
                    {opt.statCheck && (
                      <span className={`text-[9px] font-semibold uppercase ${meetsSkill ? 'text-[#4fb477]' : 'text-[#9896a3]'}`}>
                        {opt.bluff
                          ? `Bluff (${opt.statCheck.key} ${opt.statCheck.min}+ or clout 40+)`
                          : `${opt.statCheck.key} check ${opt.statCheck.min}+ (${meetsSkill ? 'Ready' : `have ${skillVal}`})`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Outcome screen */}
        {isDone && (
          <div className="space-y-3 pt-1">
            <div
              className={`flex items-start gap-2.5 border p-3 ${
                session.outcome === 'hired'
                  ? 'border-[#2e8b57]/60 bg-[#101914]'
                  : 'border-[#b23a3a]/60 bg-[#1a1113]'
              }`}
            >
              {session.outcome === 'hired' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4fb477]" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#e08282]" />
              )}
              <div className="text-xs">
                <div className="font-semibold text-[#ecebe4]">
                  {session.outcome === 'hired'
                    ? `You got the job — ${session.jobTitle}!`
                    : `Passed over for ${session.jobTitle}`}
                </div>
                <p className="mt-0.5 text-[11px] text-[#b5b3bf]">
                  {session.outcome === 'hired'
                    ? `Monthly paycheck ($${session.jobPay}/mo) hits your bank starting next month. Stay 6m/12m/24m for automatic raises.`
                    : `Score ${session.score}/${session.requiredScore}. Re-apply in ${INTERVIEW_COOLDOWN_MONTHS} months or level up matching skills.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`h-10 w-full border ${borderCls} bg-[#18181f] text-xs font-semibold text-[#ecebe4] hover:bg-[#23232e]`}
            >
              OK
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
